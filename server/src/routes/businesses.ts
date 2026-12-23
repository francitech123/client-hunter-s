import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import {
  businessInputSchema, businessUpdateSchema, contactInputSchema, importRequestSchema, importRowSchema,
  type BusinessRow, type ContactRow, type LeadRow, type ResearchReportRow,
} from '@clienthunter/shared';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { check, chunks, cleanFilter, logActivity } from '../services/db.js';
import { dedupeKey } from '../services/dedupe.js';
import { importBusinesses, type ImportItem } from '../services/businessImport.js';
import { toCsv } from '../services/csv.js';
import { noWebsiteResult, researchWebsite } from '../services/research/index.js';
import { scoreLead } from '../services/qualification.js';

export const businessesRouter = Router();
businessesRouter.use(requireAuth);

const heavy = rateLimit({ windowMs: 60_000, limit: 15, standardHeaders: true, legacyHeaders: false });
const idParams = z.object({ id: z.string().uuid() });

const listSchema = z.object({
  search: z.string().trim().max(100).optional(),
  industry: z.string().trim().max(100).optional(),
  country: z.string().trim().max(100).optional(),
  source: z.string().trim().max(50).optional(),
  sort: z.enum(['created_at', 'name', 'industry', 'city']).default('created_at'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

// ---- list ----
businessesRouter.get('/', async (req, res) => {
  const q = listSchema.parse(req.query);
  let query = req.db!.from('businesses').select('*', { count: 'exact' });
  if (q.search) {
    const s = cleanFilter(q.search);
    if (s) query = query.or(`name.ilike.%${s}%,industry.ilike.%${s}%,city.ilike.%${s}%,website.ilike.%${s}%`);
  }
  if (q.industry) query = query.ilike('industry', cleanFilter(q.industry));
  if (q.country) query = query.ilike('country', cleanFilter(q.country));
  if (q.source) query = query.eq('source', q.source);
  const from = (q.page - 1) * q.pageSize;
  const { data, error, count } = await query.order(q.sort, { ascending: q.dir === 'asc' }).range(from, from + q.pageSize - 1);
  check(error);

  const items = (data ?? []) as BusinessRow[];
  const leadMap = new Map<string, Pick<LeadRow, 'score' | 'priority' | 'status'>>();
  if (items.length) {
    const r = await req.db!.from('leads').select('business_id,score,priority,status').in('business_id', items.map((b) => b.id));
    check(r.error);
    (r.data ?? []).forEach((l: { business_id: string; score: number; priority: LeadRow['priority']; status: LeadRow['status'] }) => leadMap.set(l.business_id, l));
  }
  res.json({ items: items.map((b) => ({ ...b, lead: leadMap.get(b.id) ?? null })), total: count ?? 0, page: q.page, pageSize: q.pageSize });
});

// ---- facets for filter dropdowns ----
businessesRouter.get('/facets', async (req, res) => {
  const { data, error } = await req.db!.from('businesses').select('industry,country,source').limit(5000);
  check(error);
  const rows = (data ?? []) as Record<string, string | null>[];
  const uniq = (k: 'industry' | 'country' | 'source'): string[] => {
    const values = new Set<string>();
    for (const r of rows) { const v = r[k]; if (v) values.add(v); }
    return [...values].sort();
  };
  res.json({ industries: uniq('industry'), countries: uniq('country'), sources: uniq('source') });
});

// ---- CSV export ----
businessesRouter.get('/export', async (req, res) => {
  const rows: BusinessRow[] = [];
  for (let from = 0; from < 5000; from += 1000) {
    const { data, error } = await req.db!.from('businesses').select('*').order('created_at', { ascending: false }).range(from, from + 999);
    check(error);
    rows.push(...((data ?? []) as BusinessRow[]));
    if ((data ?? []).length < 1000) break;
  }
  const { data: leads, error: le } = await req.db!.from('leads').select('business_id,score,priority,status').limit(5000);
  check(le);
  const lead = new Map<string, { score: number; priority: string; status: string }>((leads ?? []).map((l: { business_id: string; score: number; priority: string; status: string }) => [l.business_id, l]));
  const csv = toCsv(
    ['name', 'industry', 'country', 'city', 'website', 'description', 'source', 'discovered_at', 'lead_score', 'lead_priority', 'lead_status'],
    rows.map((b) => [b.name, b.industry, b.country, b.city, b.website, b.description, b.source, b.discovered_at, lead.get(b.id)?.score, lead.get(b.id)?.priority, lead.get(b.id)?.status]),
  );
  await logActivity(req, 'business', 'businesses_exported', null, { count: rows.length });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="clienthunter-businesses.csv"');
  res.send(csv);
});

// ---- CSV import (rows parsed in the browser, validated here) ----
businessesRouter.post('/import', async (req, res) => {
  const { rows } = importRequestSchema.parse(req.body);
  const items: ImportItem[] = [];
  const invalid: { row: number; message: string }[] = [];
  rows.forEach((raw, i) => {
    const parsed = importRowSchema.safeParse(raw);
    if (!parsed.success) {
      invalid.push({ row: i + 1, message: parsed.error.issues.map((x) => `${x.path.join('.') || 'row'}: ${x.message}`).join('; ') });
      return;
    }
    const { contact_name, email, phone, ...business } = parsed.data;
    items.push({ business, contact: { name: contact_name, email, phone } });
  });
  const result = items.length ? await importBusinesses(req.db!, req.user!.id, items, 'csv_import') : { inserted: 0, duplicates: 0 };
  await logActivity(req, 'business', 'businesses_imported', null, { inserted: result.inserted, duplicates: result.duplicates, invalid: invalid.length });
  res.json({ inserted: result.inserted, duplicates: result.duplicates, invalid });
});

// ---- create ----
businessesRouter.post('/', async (req, res) => {
  const input = businessInputSchema.parse(req.body);
  const { data, error } = await req.db!.from('businesses')
    .insert({
      user_id: req.user!.id, name: input.name, industry: input.industry ?? null, country: input.country ?? null,
      city: input.city ?? null, website: input.website ?? null, description: input.description ?? null,
      dedupe_key: dedupeKey(input), source: 'manual',
    }).select().single();
  if (error?.code === '23505') throw new AppError(409, 'DUPLICATE', 'This business is already in your list.');
  check(error);
  await logActivity(req, 'business', 'business_created', data.id, { name: input.name });
  res.status(201).json(data);
});

async function loadBusiness(req: Express.Request, id: string): Promise<BusinessRow> {
  const { data, error } = await req.db!.from('businesses').select('*').eq('id', id).maybeSingle();
  check(error);
  if (!data) throw new AppError(404, 'NOT_FOUND', 'Business not found');
  return data as BusinessRow;
}

// ---- detail ----
businessesRouter.get('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const business = await loadBusiness(req, id);
  const [contacts, report, lead] = await Promise.all([
    req.db!.from('contacts').select('*').eq('business_id', id).order('created_at'),
    req.db!.from('research_reports').select('*').eq('business_id', id).order('created_at', { ascending: false }).limit(1),
    req.db!.from('leads').select('*').eq('business_id', id).maybeSingle(),
  ]);
  check(contacts.error); check(report.error); check(lead.error);
  res.json({ business, contacts: contacts.data ?? [], report: report.data?.[0] ?? null, lead: lead.data ?? null });
});

// ---- update ----
businessesRouter.patch('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const parsed = businessUpdateSchema.parse(req.body);
  const existing = await loadBusiness(req, id);
  const body = req.body as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  if (body.name !== undefined && parsed.name) patch.name = parsed.name;
  for (const k of ['industry', 'country', 'city', 'website', 'description'] as const) {
    if (k in body) patch[k] = parsed[k] ?? null; // sending an empty value clears the field
  }
  const merged = { ...existing, ...patch } as BusinessRow;
  patch.dedupe_key = dedupeKey(merged);
  const { data, error } = await req.db!.from('businesses').update(patch).eq('id', id).select().single();
  if (error?.code === '23505') throw new AppError(409, 'DUPLICATE', 'Another business in your list has the same identity.');
  check(error);
  await logActivity(req, 'business', 'business_updated', id, { fields: Object.keys(patch) });
  res.json(data);
});

// ---- delete ----
businessesRouter.delete('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const b = await loadBusiness(req, id);
  const { error } = await req.db!.from('businesses').delete().eq('id', id);
  check(error);
  await logActivity(req, 'business', 'business_deleted', id, { name: b.name });
  res.status(204).end();
});

// ---- contacts ----
businessesRouter.post('/:id/contacts', async (req, res) => {
  const { id } = idParams.parse(req.params);
  await loadBusiness(req, id);
  const c = contactInputSchema.parse(req.body);
  const { data, error } = await req.db!.from('contacts')
    .insert({ user_id: req.user!.id, business_id: id, name: c.name ?? null, email: c.email ?? null, phone: c.phone ?? null, source_url: c.source_url ?? null })
    .select().single();
  check(error);
  await logActivity(req, 'contact', 'contact_added', data.id, { business_id: id });
  res.status(201).json(data);
});

// ---- website research ----
businessesRouter.post('/:id/research', heavy, async (req, res) => {
  const { id } = idParams.parse(req.params);
  const business = await loadBusiness(req, id);
  const result = business.website ? await researchWebsite(business.website) : noWebsiteResult(business.website);

  const { data: report, error } = await req.db!.from('research_reports')
    .insert({ user_id: req.user!.id, business_id: id, summary: result.summary, findings: result.findings, tests_performed: result.tests, confidence: result.confidence })
    .select().single();
  check(error);

  // Contacts found on the business's own page (mailto/tel links) are saved as unverified, with the page as source.
  let contactsAdded = 0;
  if (result.finalUrl && (result.emails.length || result.phones.length)) {
    const { data: existing } = await req.db!.from('contacts').select('email,phone').eq('business_id', id);
    const haveEmail = new Set<string | undefined>((existing ?? []).map((c: { email: string | null }) => c.email?.toLowerCase()));
    const havePhone = new Set<string | null>((existing ?? []).map((c: { phone: string | null }) => c.phone));
    const rows = [
      ...result.emails.filter((e) => !haveEmail.has(e)).map((email) => ({ email, phone: null as string | null })),
      ...result.phones.filter((p) => !havePhone.has(p)).map((phone) => ({ email: null as string | null, phone })),
    ].slice(0, 6).map((c) => ({ user_id: req.user!.id, business_id: id, ...c, source_url: result.finalUrl }));
    if (rows.length) { check((await req.db!.from('contacts').insert(rows)).error); contactsAdded = rows.length; }
  }
  await logActivity(req, 'research_report', 'research_run', report.id, { business_id: id, findings: result.findings.length, contactsAdded });
  res.status(201).json({ report: report as ResearchReportRow, contactsAdded });
});

// ---- qualification / scoring ----
businessesRouter.post('/:id/qualify', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const business = await loadBusiness(req, id);
  const [contacts, report, existing] = await Promise.all([
    req.db!.from('contacts').select('*').eq('business_id', id),
    req.db!.from('research_reports').select('*').eq('business_id', id).order('created_at', { ascending: false }).limit(1),
    req.db!.from('leads').select('*').eq('business_id', id).maybeSingle(),
  ]);
  check(contacts.error); check(report.error); check(existing.error);

  const result = scoreLead(business, (contacts.data ?? []) as ContactRow[], ((report.data ?? [])[0] ?? null) as ResearchReportRow | null);
  const fields = { score: result.score, priority: result.priority, score_breakdown: result.breakdown, reasoning: result.reasoning };

  let lead;
  if (existing.data) {
    const status = existing.data.status === 'new' && result.priority !== 'low' ? 'qualified' : existing.data.status;
    const r = await req.db!.from('leads').update({ ...fields, status }).eq('id', existing.data.id).select().single();
    check(r.error); lead = r.data;
  } else {
    const r = await req.db!.from('leads').insert({ user_id: req.user!.id, business_id: id, ...fields, status: result.priority === 'low' ? 'new' : 'qualified' }).select().single();
    check(r.error); lead = r.data;
  }
  await logActivity(req, 'lead', 'lead_scored', lead.id, { business_id: id, score: result.score, priority: result.priority });
  res.json(lead);
});
