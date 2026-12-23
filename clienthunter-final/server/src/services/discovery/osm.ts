import type { DiscoverySearch } from '@clienthunter/shared';
import { AppError } from '../../middleware/error.js';

const UA = 'ClientHunter/0.1 (business discovery for web-development outreach)';

export const INDUSTRY_FILTERS: Record<DiscoverySearch['industry'], string[]> = {
  restaurant: ['"amenity"="restaurant"'], cafe: ['"amenity"="cafe"'], hotel: ['"tourism"="hotel"', '"tourism"="guest_house"'],
  salon: ['"shop"="hairdresser"', '"shop"="beauty"'], pharmacy: ['"amenity"="pharmacy"'],
  clinic: ['"amenity"="clinic"', '"amenity"="dentist"', '"amenity"="doctors"'], school: ['"amenity"="school"'],
  gym: ['"leisure"="fitness_centre"'], bakery: ['"shop"="bakery"'], lawyer: ['"office"="lawyer"'],
  real_estate: ['"office"="estate_agent"'], fashion: ['"shop"="clothes"', '"shop"="boutique"'],
  supermarket: ['"shop"="supermarket"'], car_repair: ['"shop"="car_repair"'],
};

export interface RawCandidate {
  osmId: string; name: string; website?: string; phone?: string; email?: string; city?: string; sourceUrl: string;
}

async function geocode(city: string, country: string): Promise<[number, number, number, number]> {
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(`${city}, ${country}`)}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new AppError(502, 'GEOCODER_ERROR', 'The location lookup service is unavailable. Try again shortly.');
  const data = (await res.json()) as { boundingbox?: string[] }[];
  const b = data[0]?.boundingbox;
  if (!b || b.length < 4) throw new AppError(404, 'LOCATION_NOT_FOUND', `Could not find "${city}, ${country}". Check the spelling.`);
  const [s, n, w, e] = b.map(Number) as [number, number, number, number];
  return [s, w, n, e];
}

/** Public OpenStreetMap data (ODbL). Coverage varies by country, so absent fields mean "not listed", never "does not exist". */
export async function searchOsm(q: DiscoverySearch): Promise<RawCandidate[]> {
  const [s, w, n, e] = await geocode(q.city, q.country);
  const filters = INDUSTRY_FILTERS[q.industry] ?? [];
  if (filters.length === 0) throw new AppError(400, 'UNSUPPORTED_INDUSTRY', 'That industry is not supported for discovery yet.');
  const body = `[out:json][timeout:25];(${filters.map((f) => `nwr[${f}][name](${s},${w},${n},${e});`).join('')});out tags center ${q.limit};`;
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(body)}`,
  });
  if (!res.ok) throw new AppError(502, 'DISCOVERY_ERROR', 'The business data service is busy. Try again in a minute.');
  const data = (await res.json()) as { elements?: { type: string; id: number; tags?: Record<string, string> }[] };
  return (data.elements ?? []).flatMap((el) => {
    const t = el.tags ?? {};
    if (!t.name) return [];
    return [{
      osmId: `${el.type}/${el.id}`, name: t.name,
      website: t.website ?? t['contact:website'] ?? t.url,
      phone: t.phone ?? t['contact:phone'] ?? t['contact:mobile'],
      email: t.email ?? t['contact:email'],
      city: t['addr:city'], sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    }];
  });
}
