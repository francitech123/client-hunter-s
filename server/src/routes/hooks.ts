import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { serviceClient } from '../config/supabase.js';
import { suppressionCandidates } from '../services/compliance.js';
import { logActivity } from '../services/db.js';
import { logger } from '../services/logger.js';
import { mapBrevoEvent } from '../services/brevoEvents.js';
import { schedulerEnabled, tick } from '../scheduler/index.js';

export const hooksRouter = Router();
hooksRouter.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));

const same = (a: string | undefined, b: string | undefined): boolean => {
  if (!a || !b) return false;
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Lets an external cron service (and wakes a sleeping free-plan instance) trigger the scheduler. */
hooksRouter.all('/internal/tick', async (req, res) => {
  if (!env.CRON_SECRET) return void res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Not found' } });
  if (!same(req.header('x-cron-secret') ?? (typeof req.query.secret === 'string' ? req.query.secret : undefined), env.CRON_SECRET)) return void res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Invalid secret' } });
  res.json({ enabled: schedulerEnabled(), ...(await tick()) });
});

/** Brevo transactional webhook: delivery, bounce, spam and unsubscribe events. Configure it with ?secret=... */
hooksRouter.post('/webhooks/brevo', async (req, res) => {
  if (!env.BREVO_WEBHOOK_SECRET || !serviceClient) return void res.status(404).end();
  if (!same(typeof req.query.secret === 'string' ? req.query.secret : undefined, env.BREVO_WEBHOOK_SECRET)) return void res.status(401).end();
  const body = req.body as { event?: string; 'message-id'?: string };
  const providerId = (body['message-id'] ?? '').replace(/[<>]/g, '');
  const effect = mapBrevoEvent(body.event ?? '');
  res.status(200).json({ ok: true }); // answer fast; Brevo retries on errors
  if (!providerId || (!effect.message && !effect.suppress)) return;

  try {
    const { data: m } = await serviceClient.from('messages').select('id,user_id,status,contact_id').eq('provider_message_id', providerId).maybeSingle();
    if (!m) return;
    const ctx = { db: serviceClient, user: { id: m.user_id as string } };
    if (effect.message === 'delivered' && m.status === 'sent') await serviceClient.from('messages').update({ status: 'delivered', delivered_at: new Date().toISOString() }).eq('id', m.id).eq('user_id', m.user_id);
    if (effect.message === 'failed' && ['sent', 'delivered'].includes(m.status)) await serviceClient.from('messages').update({ status: 'failed', review_reason: `Delivery failed (${body.event})` }).eq('id', m.id).eq('user_id', m.user_id);
    if (m.contact_id) {
      const { data: c } = await serviceClient.from('contacts').select('email,phone').eq('id', m.contact_id).eq('user_id', m.user_id).maybeSingle();
      if (effect.contact) await serviceClient.from('contacts').update({ verification_status: effect.contact }).eq('id', m.contact_id).eq('user_id', m.user_id);
      if (effect.suppress && c) {
        await serviceClient.from('suppressions').upsert(suppressionCandidates({ email: c.email, phone: null }).slice(0, 1).map((value: string) => ({ user_id: m.user_id, channel: 'all', value, reason: `email_${effect.suppress}` })), { onConflict: 'user_id,channel,value' });
        await serviceClient.from('messages').update({ status: 'cancelled', review_reason: 'Recipient unsubscribed or reported' }).eq('user_id', m.user_id).eq('contact_id', m.contact_id).in('status', ['draft', 'review', 'scheduled']);
      }
    }
    await logActivity(ctx, 'message', `email_${body.event}`, m.id);
  } catch (err) {
    logger.error({ err }, 'Brevo webhook handling failed');
  }
});
