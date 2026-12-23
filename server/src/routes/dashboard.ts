import { Router } from 'express';
import type { DashboardSummary } from '@clienthunter/shared';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';

export const dashboardRouter = Router();

type CountResult = PromiseLike<{ count: number | null; error: { message: string } | null }>;

async function count(query: CountResult): Promise<number> {
  const { count: n, error } = await query;
  if (error) throw new AppError(500, 'DB_ERROR', error.message);
  return n ?? 0;
}

// Every number here comes from the database, filtered to the signed-in user by RLS.
dashboardRouter.get('/dashboard/summary', requireAuth, async (req, res) => {
  const db = req.db!;
  const head = { count: 'exact', head: true } as const;

  const [businesses, leadsTotal, leadsNew, leadsQualified, converted, leadsHigh, drafted, sent, replies, activity] = await Promise.all([
    count(db.from('businesses').select('id', head)),
    count(db.from('leads').select('id', head)),
    count(db.from('leads').select('id', head).eq('status', 'new')),
    count(db.from('leads').select('id', head).eq('status', 'qualified')),
    count(db.from('leads').select('id', head).eq('status', 'converted')),
    count(db.from('leads').select('id', head).eq('priority', 'high')),
    count(db.from('messages').select('id', head).in('status', ['draft', 'review'])),
    count(db.from('messages').select('id', head).in('status', ['sent', 'delivered', 'replied'])),
    count(db.from('messages').select('id', head).eq('status', 'replied')),
    db.from('activity_logs').select('id,action,entity_type,created_at,metadata').order('created_at', { ascending: false }).limit(8),
  ]);
  if (activity.error) throw new AppError(500, 'DB_ERROR', activity.error.message);

  const summary: DashboardSummary = {
    businesses,
    leads: { total: leadsTotal, new: leadsNew, qualified: leadsQualified, converted, high: leadsHigh },
    messages: { drafted, sent, replies },
    conversionRate: leadsTotal > 0 ? Math.round((converted / leadsTotal) * 1000) / 10 : 0,
    recentActivity: activity.data ?? [],
  };
  res.json(summary);
});
