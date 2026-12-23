import { env } from '../config/env.js';
import { serviceClient } from '../config/supabase.js';
import { isTransient } from '../services/compliance.js';
import { logActivity } from '../services/db.js';
import { logger } from '../services/logger.js';
import { deliverEmail } from '../services/messageService.js';
import type { MessageRow } from '@clienthunter/shared';

export interface TickResult { due: number; sent: number; retryLater: number; held: number; cancelled: number }
const HOUR = 3_600_000;
let running = false;

export const schedulerEnabled = (): boolean => Boolean(serviceClient) && env.SCHEDULER_ENABLED === 'true';

/**
 * Sends scheduled emails that are due. Runs on a timer and can also be triggered by an external cron ping.
 * Uses the service client (bypasses RLS), so every query below filters by the message's own user_id.
 */
export async function tick(now = new Date()): Promise<TickResult> {
  const out: TickResult = { due: 0, sent: 0, retryLater: 0, held: 0, cancelled: 0 };
  if (!serviceClient || running) return out;
  running = true;
  try {
    const { data, error } = await serviceClient.from('messages').select('id').eq('status', 'scheduled').lte('scheduled_for', now.toISOString()).order('scheduled_for').limit(20);
    if (error) { logger.error({ error }, 'Scheduler could not list due messages'); return out; }

    for (const { id } of data ?? []) {
      // Claim: push scheduled_for 10 minutes ahead so an overlapping run cannot pick the same message.
      const { data: claimed } = await serviceClient.from('messages').update({ scheduled_for: new Date(now.getTime() + 10 * 60_000).toISOString() })
        .eq('id', id).eq('status', 'scheduled').lte('scheduled_for', now.toISOString()).select('*').maybeSingle();
      if (!claimed) continue;
      out.due++;
      const m = claimed as MessageRow & { opt_out_token: string; user_id: string };
      const ctx = { db: serviceClient, user: { id: m.user_id } };
      const hold = async (reason: string, status: 'review' | 'cancelled') => {
        await serviceClient!.from('messages').update({ status, review_reason: reason, scheduled_for: null }).eq('id', m.id).eq('user_id', m.user_id);
        await logActivity(ctx, 'message', status === 'cancelled' ? 'scheduled_message_cancelled' : 'scheduled_message_held', m.id, { reason: reason.slice(0, 200) });
        status === 'cancelled' ? out.cancelled++ : out.held++;
      };
      try {
        const { data: lead } = await serviceClient.from('leads').select('business_id').eq('id', m.lead_id).eq('user_id', m.user_id).maybeSingle();
        if (!lead) { await hold('The lead no longer exists.', 'cancelled'); continue; }

        const r = await deliverEmail(ctx, m, lead.business_id, now);
        if (r.ok) { out.sent++; continue; }
        if (r.kind === 'provider') { out.held++; continue; } // deliverEmail already marked it failed

        const codes = r.result.codes;
        if (codes.includes('parent_not_sent') || codes.includes('suppressed')) await hold(r.result.blockers.join(' '), 'cancelled');
        else if (isTransient(codes) && now.getTime() - new Date(m.created_at).getTime() < 14 * 24 * HOUR) {
          await serviceClient.from('messages').update({ scheduled_for: new Date(now.getTime() + HOUR).toISOString() }).eq('id', m.id).eq('user_id', m.user_id);
          out.retryLater++;
        } else await hold(r.result.blockers.join(' '), 'review');
      } catch (err) {
        logger.error({ err, messageId: m.id }, 'Scheduler failed on a message');
        await serviceClient.from('messages').update({ scheduled_for: new Date(now.getTime() + HOUR).toISOString() }).eq('id', m.id).eq('user_id', m.user_id);
        out.retryLater++;
      }
    }
    if (out.due) logger.info(out, 'Scheduler tick finished');
    return out;
  } finally {
    running = false;
  }
}

let timer: NodeJS.Timeout | null = null;
export function startScheduler(): void {
  if (!schedulerEnabled() || timer) return;
  timer = setInterval(() => void tick().catch((err) => logger.error({ err }, 'Scheduler tick crashed')), 60_000);
  logger.info('Scheduler started (checks every 60 seconds)');
}
export function stopScheduler(): void { if (timer) clearInterval(timer); timer = null; }
