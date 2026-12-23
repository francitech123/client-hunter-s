import { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../services/api';
import { ErrorBox, PageHeader, Skeleton, input } from '../components/ui';

interface Analytics {
  days: number;
  totals: { discovered: number; qualified: number; sent: number; delivered: number; failed: number; replies: number; positiveReplies: number; followUpsSent: number; converted: number };
  deliveryRate: number | null; replyRate: number | null;
  series: { date: string; sent: number }[];
  funnel: { label: string; value: number }[];
  campaigns: { id: string; name: string; sent: number; replies: number; positive: number; replyRate: number | null }[];
}

const pct = (v: number | null) => (v === null ? '—' : `${v}%`);

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 font-display text-3xl font-extrabold tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

export function AnalyticsPage() {
  const [days, setDays] = useState(30);
  const [d, setD] = useState<Analytics | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => { setError(null); setD(null); api<Analytics>(`/analytics?days=${days}`).then(setD).catch((e) => setError(errorMessage(e))); }, [days]);
  useEffect(load, [load]);

  const maxDay = Math.max(1, ...(d?.series.map((p) => p.sent) ?? [1]));
  const maxFunnel = Math.max(1, ...(d?.funnel.map((f) => f.value) ?? [1]));

  return (
    <div>
      <PageHeader title="Analytics" subtitle="What your outreach is actually producing. Every number is counted from your records."
        actions={<select className={input} aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Last 7 days</option><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option></select>} />
      {error && <ErrorBox message={error} onRetry={load} />}
      {!d && !error && <Skeleton rows={6} />}
      {d && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Businesses discovered" value={d.totals.discovered} />
            <Stat label="Qualified prospects" value={d.totals.qualified} hint="all time" />
            <Stat label="Messages sent" value={d.totals.sent} hint={`${d.totals.followUpsSent} were follow-ups`} />
            <Stat label="Delivery rate" value={pct(d.deliveryRate)} hint={d.deliveryRate === null ? 'needs delivery tracking (see Settings)' : `${d.totals.failed} failed`} />
            <Stat label="Replies" value={d.totals.replies} hint={`${d.totals.positiveReplies} positive`} />
            <Stat label="Reply rate" value={pct(d.replyRate)} hint="replies ÷ first-contact emails" />
            <Stat label="Converted clients" value={d.totals.converted} hint="all time" />
            <Stat label="Positive replies" value={d.totals.positiveReplies} />
          </div>

          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
            <h2 className="mb-4 font-display text-xl font-extrabold">Messages sent per day</h2>
            {d.totals.sent === 0 ? <p className="text-sm text-slate-500">Nothing sent in this period yet.</p> : (
              <div className="flex h-40 items-end gap-1" role="img" aria-label="Bar chart of messages sent per day">
                {d.series.map((p) => (
                  <div key={p.date} className="group relative flex-1" title={`${p.date}: ${p.sent}`}>
                    <div className="rounded-t bg-brand/80 transition group-hover:bg-brand" style={{ height: `${(p.sent / maxDay) * 100}%`, minHeight: p.sent ? 4 : 0 }} />
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
            <h2 className="mb-4 font-display text-xl font-extrabold">Funnel</h2>
            <ul className="space-y-3">
              {d.funnel.map((f) => (
                <li key={f.label}>
                  <div className="mb-1 flex justify-between text-sm"><span>{f.label}</span><span className="font-semibold tabular-nums">{f.value}</span></div>
                  <div className="h-3 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-brand to-accent" style={{ width: `${(f.value / maxFunnel) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
            <h2 className="mb-3 font-display text-xl font-extrabold">Campaign performance</h2>
            {d.campaigns.length === 0 ? <p className="text-sm text-slate-500">No campaigns yet.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-left text-sm">
                  <thead className="border-b text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-2">Campaign</th><th>Sent</th><th>Replies</th><th>Positive</th><th>Reply rate</th></tr></thead>
                  <tbody>{d.campaigns.map((c) => <tr key={c.id} className="border-b last:border-0"><td className="py-2 font-medium">{c.name}</td><td>{c.sent}</td><td>{c.replies}</td><td>{c.positive}</td><td>{pct(c.replyRate)}</td></tr>)}</tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
