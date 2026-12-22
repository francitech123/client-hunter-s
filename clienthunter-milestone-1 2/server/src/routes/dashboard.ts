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

  const [businesses, leadsTotal, leadsNew, leadsQualified, converted, drafted, sent, replies] = await Promise.all([
    count(db.from('businesses').select('id', head)),
    count(db.from('leads').select('id', head)),
    count(db.from('leads').select('id', head).eq('status', 'new')),
    count(db.from('leads').select('id', head).eq('status', 'qualified')),
    count(db.from('leads').select('id', head).eq('status', 'converted')),
    count(db.from('messages').select('id', head).in('status', ['draft', 'review'])),
    count(db.from('messages').select('id', head).in('status', ['sent', 'delivered', 'replied'])),
    count(db.from('messages').select('id', head).eq('status', 'replied')),
  ]);

  const summary: DashboardSummary = {
    businesses,
    leads: { total: leadsTotal, new: leadsNew, qualified: leadsQualified, converted },
    messages: { drafted, sent, replies },
    conversionRate: leadsTotal > 0 ? Math.round((converted / leadsTotal) * 1000) / 10 : 0,
  };
  res.json(summary);
});
