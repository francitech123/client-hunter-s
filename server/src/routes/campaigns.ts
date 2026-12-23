import { Router } from 'express';
import { z } from 'zod';
import { campaignInputSchema, campaignUpdateSchema, type CampaignRow, type ContactRow } from '@clienthunter/shared';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { check, cleanFilter, logActivity } from '../services/db.js';
import { createDraft } from '../services/messageService.js';
import { isSuppressed, suppressionCandidates } from '../services/compliance.js';

export const campaignsRouter = Router();
campaignsRouter.use(requireAuth);
const idParams = z.object({ id: z.string().uuid() });

const toRow = (c: Record<string, unknown>) => {
  const { min_priority, ...rest } = c as { min_priority?: string };
  return { ...rest, ...(min_priority ? { criteria: { min_priority } } : {}) };
};

campaignsRouter.get('/', async (req, res) => {
  const { data, error } = await req.db!.from('campaigns').select('*').order('created_at', { ascending: false });
  check(error);
  const camps = (data ?? []) as CampaignRow[];
  const stats = new Map<string, Record<string, number>>();
  if (camps.length) {
    const m = await req.db!.from('messages').select('campaign_id,status').in('campaign_id', camps.map((c) => c.id));
    check(m.error);
    (m.data ?? []).forEach((r: { campaign_id: string; status: string }) => {
      const s = stats.get(r.campaign_id) ?? {};
      s[r.status] = (s[r.status] ?? 0) + 1;
      stats.set(r.campaign_id, s);
    });
  }
  res.json(camps.map((c) => ({ ...c, stats: stats.get(c.id) ?? {} })));
});

campaignsRouter.post('/', async (req, res) => {
  const c = campaignInputSchema.parse(req.body);
  const { data, error } = await req.db!.from('campaigns').insert({ user_id: req.user!.id, ...toRow(c), target_country: c.target_country ?? null, target_industry: c.target_industry ?? null }).select().single();
  check(error);
  await logActivity(req, 'campaign', 'campaign_created', data.id, { name: c.name });
  res.status(201).json(data);
});

campaignsRouter.patch('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const c = campaignUpdateSchema.parse(req.body);
  const body = req.body as Record<string, unknown>;
  const patch: Record<string, unknown> = { ...toRow(c) };
  for (const k of ['target_country', 'target_industry'] as const) if (k in body) patch[k] = c[k] ?? null;
  const { data, error } = await req.db!.from('campaigns').update(patch).eq('id', id).select().maybeSingle();
  check(error);
  if (!data) throw new AppError(404, 'NOT_FOUND', 'Campaign not found');
  await logActivity(req, 'campaign', c.status ? 'campaign_status_changed' : 'campaign_updated', id, { status: c.status });
  res.json(data);
});

campaignsRouter.delete('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { count, error } = await req.db!.from('messages').select('id', { count: 'exact', head: true }).eq('campaign_id', id).in('status', ['sent', 'delivered', 'replied']);
  check(error);
  if ((count ?? 0) > 0) throw new AppError(409, 'HAS_SENT_MESSAGES', 'This campaign has sent messages, which are kept for your records. Set it to stopped instead.');
  check((await req.db!.from('messages').delete().eq('campaign_id', id)).error);
  check((await req.db!.from('campaigns').delete().eq('id', id)).error);
  await logActivity(req, 'campaign', 'campaign_deleted', id);
  res.status(204).end();
});

// Creates DRAFTS only (never sends) for leads that match the campaign, up to 25 per run.
campaignsRouter.post('/:id/generate-drafts', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { data: camp, error } = await req.db!.from('campaigns').select('*').eq('id', id).maybeSingle();
  check(error);
  if (!camp) throw new AppError(404, 'NOT_FOUND', 'Campaign not found');
  const c = camp as CampaignRow;

  let bq = req.db!.from('businesses').select('id,name');
  if (c.target_country) bq = bq.ilike('country', cleanFilter(c.target_country));
  if (c.target_industry) bq = bq.ilike('industry', `%${cleanFilter(c.target_industry)}%`);
  const { data: bizs, error: be } = await bq.limit(500);
  check(be);
  const names = new Map<string, string>((bizs ?? []).map((b: { id: string; name: string }): [string, string] => [b.id, b.name]));
  if (names.size === 0) return res.json({ created: 0, skipped: [], note: 'No businesses match this campaign’s country and industry.' });

  const prio = c.criteria?.min_priority ?? 'medium';
  const allowed = prio === 'high' ? ['high'] : prio === 'medium' ? ['high', 'medium'] : ['high', 'medium', 'low'];
  const { data: leads, error: le } = await req.db!.from('leads').select('id,business_id,score').in('business_id', [...names.keys()]).in('priority', allowed).in('status', ['new', 'qualified']).order('score', { ascending: false }).limit(100);
  check(le);

  let created = 0;
  const skipped: { business: string; reason: string }[] = [];
  for (const lead of leads ?? []) {
    if (created >= 25) break;
    const name = names.get(lead.business_id) ?? 'Unknown';
    const { data: contacts } = await req.db!.from('contacts').select('*').eq('business_id', lead.business_id);
    const withEmail = ((contacts ?? []) as ContactRow[]).filter((x) => x.email && !['invalid', 'bounced'].includes(x.verification_status));
    const cand = withEmail[0];
    if (!cand) { skipped.push({ business: name, reason: 'No usable email contact' }); continue; }
    const { data: sup } = await req.db!.from('suppressions').select('*').in('value', suppressionCandidates(cand));
    if (isSuppressed(cand, (sup ?? []) as never[], 'email')) { skipped.push({ business: name, reason: 'Contact is on your suppression list' }); continue; }
    try {
      await createDraft(req, { businessId: lead.business_id, contactId: cand.id, campaignId: id, channel: 'email', service: c.service_offered });
      created++;
    } catch (e) {
      skipped.push({ business: name, reason: e instanceof AppError ? e.message : 'Could not create a draft' });
    }
  }
  await logActivity(req, 'campaign', 'campaign_drafts_generated', id, { created, skipped: skipped.length });
  res.json({ created, skipped });
});
