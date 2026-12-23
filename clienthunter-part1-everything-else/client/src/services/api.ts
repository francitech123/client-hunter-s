import { supabase } from './supabase';

export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public details?: { fieldErrors?: Record<string, string[]> }) {
    super(message);
  }
  /** First field-level validation message, if the server sent one. */
  get firstFieldError(): string | null {
    const fe = this.details?.fieldErrors;
    if (!fe) return null;
    const first = Object.entries(fe)[0];
    return first ? `${first[0]}: ${first[1]?.[0] ?? 'invalid'}` : null;
  }
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  const base = (import.meta.env.VITE_API_URL as string | undefined) ?? '';
  const res = await fetch(`${base}/api${path}`, {
    ...init,
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string; code?: string; details?: { fieldErrors?: Record<string, string[]> } } } | null;
    throw new ApiError(body?.error?.message ?? `Request failed (${res.status})`, res.status, body?.error?.code, body?.error?.details);
  }
  return res;
}

/** Calls the ClientHunter API with the signed-in user's access token. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await request(path, init);
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export const post = <T,>(path: string, body: unknown) => api<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PATCH', body: JSON.stringify(body) });
export const put = <T,>(path: string, body: unknown) => api<T>(path, { method: 'PUT', body: JSON.stringify(body) });
export const del = (path: string) => api<void>(path, { method: 'DELETE' });

export async function apiDownload(path: string, filename: string): Promise<void> {
  const blob = await (await request(path)).blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export const errorMessage = (e: unknown) => (e instanceof ApiError ? e.firstFieldError ?? e.message : e instanceof Error ? e.message : 'Something went wrong');
