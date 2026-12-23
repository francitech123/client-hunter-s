// Social profiles and link pages identify a platform, not a business, so they cannot be used to detect duplicates.
const PLATFORM_DOMAINS = new Set([
  'facebook.com', 'instagram.com', 'linkedin.com', 'x.com', 'twitter.com', 'tiktok.com',
  'youtube.com', 'linktr.ee', 'wa.me', 'g.page', 'maps.google.com', 'google.com', 'goo.gl',
]);

export function domainOf(website?: string | null): string | null {
  if (!website) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(website) ? website : `https://${website}`);
    return url.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return null;
  }
}

export const isPlatformDomain = (website?: string | null): boolean => {
  const d = domainOf(website);
  return d !== null && (PLATFORM_DOMAINS.has(d) || [...PLATFORM_DOMAINS].some((p) => d.endsWith(`.${p}`)));
};

const norm = (s?: string | null) => (s ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');

/** Stable identity for a business: its own domain when it has one, otherwise name + city + country. */
export function dedupeKey(b: { name: string; city?: string | null; country?: string | null; website?: string | null }): string {
  const d = domainOf(b.website);
  if (d && !isPlatformDomain(b.website)) return `d:${d}`;
  return `n:${norm(b.name)}|${norm(b.city)}|${norm(b.country)}`;
}
