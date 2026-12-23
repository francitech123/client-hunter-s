import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { discoverySaveSchema, discoverySearchSchema, type DiscoveryCandidate } from '@clienthunter/shared';
import { requireAuth } from '../middleware/auth.js';
import { check, chunks, logActivity } from '../services/db.js';
import { dedupeKey } from '../services/dedupe.js';
import { importBusinesses } from '../services/businessImport.js';
import { searchOsm } from '../services/discovery/osm.js';

export const discoveryRouter = Router();
discoveryRouter.use(requireAuth);
const searchLimit = rateLimit({ windowMs: 60_000, limit: 6, standardHeaders: true, legacyHeaders: false });

// Preview: nothing is saved until the user selects candidates.
discoveryRouter.post('/search', searchLimit, async (req, res) => {
  const q = discoverySearchSchema.parse(req.body);
  const raw = await searchOsm(q);
  const candidates = raw.map((r) => ({
    key: r.osmId, name: r.name, industry: q.industry.replace('_', ' '), country: q.country, city: r.city ?? q.city,
    website: r.website, phone: r.phone, email: r.email, source_url: r.sourceUrl,
  }));
  const keys = candidates.map((c) => dedupeKey({ name: c.name, city: c.city, country: c.country, website: c.website }));
  const existing = new Set<string>();
  for (const group of chunks(keys, 80)) {
    const { data, error } = await req.db!.from('businesses').select('dedupe_key').in('dedupe_key', group);
    check(error);
    (data ?? []).forEach((r: { dedupe_key: string }) => existing.add(r.dedupe_key));
  }
  const out: DiscoveryCandidate[] = candidates.map((c, i) => ({ ...c, exists: existing.has(keys[i] ?? '') }));
  await logActivity(req, 'discovery', 'discovery_search', null, { ...q, found: out.length });
  res.json({ candidates: out, attribution: 'Data © OpenStreetMap contributors (ODbL). Coverage varies by country; missing details mean "not listed", not "does not exist".' });
});

discoveryRouter.post('/save', async (req, res) => {
  const { candidates } = discoverySaveSchema.parse(req.body);
  const items = candidates.map((c) => ({
    business: { name: c.name, industry: c.industry, country: c.country, city: c.city, website: c.website },
    contact: { email: c.email, phone: c.phone, source_url: c.source_url },
  }));
  const result = await importBusinesses(req.db!, req.user!.id, items, 'osm');
  await logActivity(req, 'discovery', 'discovery_saved', null, { inserted: result.inserted, duplicates: result.duplicates });
  res.json({ inserted: result.inserted, duplicates: result.duplicates });
});
