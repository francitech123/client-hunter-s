import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { check } from '../services/db.js';
import { buildAnalytics } from '../services/analytics.js';

export const analyticsRouter = Router();
analyticsRouter.use(requireAuth);

analyticsRouter.get('/', async (req, res) => {
  const { days } = z.object({ days: z.coerce.number().int().refine((d) => [7, 30, 90].includes(d)).default(30) }).parse(req.query);
  const db = req.db!;
  const [b, l, m, c] = await Promise.all([
    db.from('businesses').select('created_at').order('created_at', { ascending: false }).limit(5000),
    db.from('leads').select('status,priority,created_at').limit(5000),
    db.from('messages').select('status,channel,campaign_id,is_follow_up,sent_at,reply_sentiment').in('status', ['sent', 'delivered', 'replied', 'failed']).order('sent_at', { ascending: false }).limit(5000),
    db.from('campaigns').select('id,name'),
  ]);
  check(b.error); check(l.error); check(m.error); check(c.error);
  res.json(buildAnalytics({ now: new Date(), days, businesses: b.data ?? [], leads: l.data ?? [], messages: m.data ?? [], campaigns: c.data ?? [] }));
});
