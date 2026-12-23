export interface AnalyticsInput {
  now: Date; days: number;
  businesses: { created_at: string }[];
  leads: { status: string; priority: string; created_at: string }[];
  messages: { status: string; channel: string; campaign_id: string | null; is_follow_up: boolean; sent_at: string | null; reply_sentiment: string | null }[];
  campaigns: { id: string; name: string }[];
}
export interface Analytics {
  days: number;
  totals: { discovered: number; qualified: number; sent: number; delivered: number; failed: number; replies: number; positiveReplies: number; followUpsSent: number; converted: number };
  /** share of confirmed-delivery outcomes that were deliveries; null when no provider confirmations exist yet */
  deliveryRate: number | null;
  replyRate: number | null;
  series: { date: string; sent: number }[];
  funnel: { label: string; value: number }[];
  campaigns: { id: string; name: string; sent: number; replies: number; positive: number; replyRate: number | null }[];
}

const SENT = new Set(['sent', 'delivered', 'replied']);
const pct = (n: number, d: number): number | null => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);
const day = (iso: string) => iso.slice(0, 10);

/** Pure aggregation: easy to test, no database access. Every figure is a count of real rows. */
export function buildAnalytics(i: AnalyticsInput): Analytics {
  const since = new Date(i.now.getTime() - i.days * 86_400_000);
  const inRange = (iso: string | null) => !!iso && new Date(iso) >= since;

  const sentMsgs = i.messages.filter((m) => SENT.has(m.status) && inRange(m.sent_at));
  const replies = sentMsgs.filter((m) => m.status === 'replied');
  const delivered = sentMsgs.filter((m) => m.status === 'delivered' || m.status === 'replied').length;
  const failed = i.messages.filter((m) => m.status === 'failed' && m.channel === 'email' && inRange(m.sent_at)).length;
  const initialSent = sentMsgs.filter((m) => !m.is_follow_up);

  const perDay = new Map<string, number>();
  for (let d = 0; d < i.days; d++) perDay.set(day(new Date(i.now.getTime() - (i.days - 1 - d) * 86_400_000).toISOString()), 0);
  sentMsgs.forEach((m) => { const k = day(m.sent_at!); if (perDay.has(k)) perDay.set(k, (perDay.get(k) ?? 0) + 1); });

  const leadsAll = i.leads;
  const qualified = leadsAll.filter((l) => ['qualified', 'contacted', 'replied', 'converted'].includes(l.status)).length;
  const converted = leadsAll.filter((l) => l.status === 'converted').length;
  const discovered = i.businesses.filter((b) => inRange(b.created_at)).length;

  return {
    days: i.days,
    totals: { discovered, qualified, sent: sentMsgs.length, delivered, failed, replies: replies.length, positiveReplies: replies.filter((m) => m.reply_sentiment === 'positive').length, followUpsSent: sentMsgs.filter((m) => m.is_follow_up).length, converted },
    deliveryRate: pct(delivered, delivered + failed),
    replyRate: pct(replies.length, initialSent.length),
    series: [...perDay].map(([date, sent]) => ({ date, sent })),
    funnel: [
      { label: 'Businesses', value: i.businesses.length },
      { label: 'Qualified leads', value: qualified },
      { label: 'Contacted', value: initialSent.length },
      { label: 'Replied', value: replies.length },
      { label: 'Converted', value: converted },
    ],
    campaigns: i.campaigns.map((c) => {
      const mine = sentMsgs.filter((m) => m.campaign_id === c.id);
      const rep = mine.filter((m) => m.status === 'replied');
      return { id: c.id, name: c.name, sent: mine.length, replies: rep.length, positive: rep.filter((m) => m.reply_sentiment === 'positive').length, replyRate: pct(rep.length, mine.filter((m) => !m.is_follow_up).length) };
    }),
  };
}
