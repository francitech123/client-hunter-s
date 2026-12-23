// Single-timezone countries only. Multi-timezone countries (US, Canada, Australia, Brazil, ...) are deliberately
// absent: we cannot know a business's local time from the country alone, so automated sending stays blocked.
const COUNTRY_TZ: Record<string, string> = {
  nigeria: 'Africa/Lagos', ghana: 'Africa/Accra', kenya: 'Africa/Nairobi', 'south africa': 'Africa/Johannesburg',
  egypt: 'Africa/Cairo', uganda: 'Africa/Kampala', tanzania: 'Africa/Dar_es_Salaam', rwanda: 'Africa/Kigali',
  senegal: 'Africa/Dakar', 'united kingdom': 'Europe/London', uk: 'Europe/London', ireland: 'Europe/Dublin',
  germany: 'Europe/Berlin', france: 'Europe/Paris', spain: 'Europe/Madrid', italy: 'Europe/Rome',
  netherlands: 'Europe/Amsterdam', 'united arab emirates': 'Asia/Dubai', uae: 'Asia/Dubai', india: 'Asia/Kolkata',
  singapore: 'Asia/Singapore', pakistan: 'Asia/Karachi', bangladesh: 'Asia/Dhaka',
};

export const timezoneForCountry = (country?: string | null): string | null =>
  country ? COUNTRY_TZ[country.trim().toLowerCase()] ?? null : null;

export function localHour(tz: string, now: Date): number {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).format(now));
  return h % 24;
}
