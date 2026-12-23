import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from './env.js';

const options = { auth: { persistSession: false, autoRefreshToken: false } } as const;

/** Used only to verify access tokens. */
export const authClient: SupabaseClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, options);

/**
 * A client that acts as the signed-in user. Because it sends the user's JWT,
 * Postgres Row Level Security applies to every query it makes.
 */
export function createUserClient(accessToken: string): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
    ...options,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

/**
 * Bypasses Row Level Security, so it is used ONLY by the background scheduler and delivery webhooks,
 * and every query made with it must filter by user_id explicitly. Null when the key is not configured.
 */
export const serviceClient: SupabaseClient | null = env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, options)
  : null;
