import { Router } from 'express';
import { z } from 'zod';
import { leadUpdateSchema, leadPrioritySchema, leadStatusSchema, type BusinessRow, type LeadRow } from '@clienthunter/shared';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { check, logActivity } from '../services/db.js';

export const leadsRouter = Router();
leadsRouter.use(requireAuth);
const idParams = z.object({ id: z.string().uuid() });
const listSchema = z.object({
  priority: leadPrioritySchema.optional(),
  status: leadStatusSchema.optional(),
  sort: z.enum(['score', 'created_at']).default('score'),
  dir: z.enum(['asc', 'desc']).default('desc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

leadsRouter.get('/', async (req, res) => {
  const q = listSchema.parse(req.query);
  let query = req.db!.from('leads').select('*', { count: 'exact' });
  if (q.priority) query = query.eq('priority', q.priority);
  if (q.status) query = query.eq('status', q.status);
  const from = (q.page - 1) * q.pageSize;
  const { data, error, count } = await query.order(q.sort, { ascending: q.dir === 'asc' }).range(from, from + q.pageSize - 1);
  check(error);
  const leads = (data ?? []) as LeadRow[];
  const names = new Map<string, Pick<BusinessRow, 'id' | 'name' | 'industry' | 'city' | 'country' | 'website'>>();
  if (leads.length) {
    const r = await req.db!.from('businesses').select('id,name,industry,city,country,website').in('id', leads.map((l) => l.business_id));
    check(r.error);
    (r.data ?? []).forEach((b: { id: string; name: string; industry: string | null; city: string | null; country: string | null; website: string | null }) => names.set(b.id, b));
  }
  res.json({ items: leads.map((l) => ({ ...l, business: names.get(l.business_id) ?? null })), total: count ?? 0, page: q.page, pageSize: q.pageSize });
});

leadsRouter.patch('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { status } = leadUpdateSchema.parse(req.body);
  const { data, error } = await req.db!.from('leads').update({ status }).eq('id', id).select().maybeSingle();
  check(error);
  if (!data) throw new AppError(404, 'NOT_FOUND', 'Lead not found');
  await logActivity(req, 'lead', 'lead_status_changed', id, { status });
  res.json(data);
});

leadsRouter.delete('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  check((await req.db!.from('leads').delete().eq('id', id)).error);
  await logActivity(req, 'lead', 'lead_deleted', id);
  res.status(204).end();
});
