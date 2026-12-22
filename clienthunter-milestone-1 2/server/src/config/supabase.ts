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
