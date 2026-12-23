import type { PostgrestError, SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '../middleware/error.js';
import { logger } from './logger.js';

/** Throws a clean AppError for a Supabase error (or does nothing when there is none). */
export function check(error: PostgrestError | null): void {
  if (!error) return;
  if (error.code === '23505') throw new AppError(409, 'DUPLICATE', 'A matching record already exists.');
  if (error.code === '23503') throw new AppError(400, 'INVALID_REFERENCE', 'That record references something that does not exist.');
  logger.error({ error }, 'Database error');
  throw new AppError(500, 'DB_ERROR', error.message);
}

export function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** What services need to act for a user: an Express request satisfies this, and so does the scheduler. */
export interface Ctx { db?: SupabaseClient; user?: { id: string } }

/** Strips characters that have special meaning inside PostgREST filter strings. */
export const cleanFilter = (s: string) => s.replace(/[%_,()*\\]/g, ' ').trim();

/** Appends to the audit trail. Failures are logged, never swallowed silently. */
export async function logActivity(
  req: Ctx, entityType: string, action: string, entityId: string | null, metadata: Record<string, unknown> = {},
): Promise<void> {
  const { error } = await req.db!.from('activity_logs').insert({
    user_id: req.user!.id, entity_type: entityType, entity_id: entityId, action, metadata,
  });
  if (error) logger.error({ error, action }, 'Failed to write activity log');
}
