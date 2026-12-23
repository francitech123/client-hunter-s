import dns from 'node:dns/promises';
import net from 'node:net';

export class UnsafeUrlError extends Error {}

export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const p = ip.split('.').map(Number);
    const a = p[0] ?? 0, b = p[1] ?? 0;
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return isPrivateIp(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

/** Blocks non-http(s) URLs and anything that resolves to a private or internal address (SSRF protection). */
export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new UnsafeUrlError('Invalid URL'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new UnsafeUrlError('Only http and https URLs are allowed');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
    throw new UnsafeUrlError('Internal hostnames are not allowed');
  }
  if (url.port && !['80', '443', '8080', '8443'].includes(url.port)) throw new UnsafeUrlError('Port not allowed');
  const addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) throw new UnsafeUrlError('Address is not publicly routable');
  return url;
}

export interface FetchResult {
  finalUrl: string; status: number; contentType: string; html: string; elapsedMs: number; bytes: number;
}

export async function safeFetch(
  raw: string, opts: { method?: 'GET' | 'HEAD'; timeoutMs?: number; maxBytes?: number } = {},
): Promise<FetchResult> {
  const { method = 'GET', timeoutMs = 10_000, maxBytes = 1_500_000 } = opts;
  const started = Date.now();
  let current = raw;
  for (let hop = 0; hop <= 4; hop++) {
    const url = await assertPublicUrl(current);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, {
        method, redirect: 'manual', signal: ctrl.signal,
        headers: { 'User-Agent': 'ClientHunterBot/0.1 (website research; respects public pages only)', Accept: 'text/html,*/*;q=0.5' },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        current = new URL(res.headers.get('location')!, url).toString();
        continue;
      }
      const contentType = res.headers.get('content-type') ?? '';
      let html = '', bytes = 0;
      if (method === 'GET' && res.body && /text\/html|application\/xhtml/i.test(contentType)) {
        const reader = res.body.getReader();
        const parts: Uint8Array[] = [];
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          parts.push(value);
          if (bytes >= maxBytes) { await reader.cancel(); break; }
        }
        html = Buffer.concat(parts).toString('utf8');
      } else {
        await res.body?.cancel();
      }
      return { finalUrl: url.toString(), status: res.status, contentType, html, elapsedMs: Date.now() - started, bytes };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error('Too many redirects');
}
