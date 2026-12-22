import { z } from 'zod';

export const dashboardSummarySchema = z.object({
  businesses: z.number().int().nonnegative(),
  leads: z.object({
    total: z.number().int().nonnegative(),
    new: z.number().int().nonnegative(),
    qualified: z.number().int().nonnegative(),
    converted: z.number().int().nonnegative(),
  }),
  messages: z.object({
    drafted: z.number().int().nonnegative(),
    sent: z.number().int().nonnegative(),
    replies: z.number().int().nonnegative(),
  }),
  /** converted leads / total leads, as a percentage with one decimal */
  conversionRate: z.number().nonnegative(),
});
export type DashboardSummary = z.infer<typeof dashboardSummarySchema>;
