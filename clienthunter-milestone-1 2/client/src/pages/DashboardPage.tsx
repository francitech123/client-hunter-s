import { useCallback, useEffect, useState } from 'react';
import type { DashboardSummary } from '@clienthunter/shared';
import { api } from '../services/api';

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 font-display text-3xl font-extrabold tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

export function DashboardPage() {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    setData(null);
    api<DashboardSummary>('/dashboard/summary').then(setData).catch((e: Error) => setError(e.message));
  }, []);

  useEffect(load, [load]);

  return (
    <div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight md:text-4xl">Dashboard</h1>
      <p className="mb-8 mt-1 text-slate-500">Live numbers from your ClientHunter database.</p>

      {error && (
        <div role="alert" className="rounded-2xl bg-red-50 p-5 text-sm text-red-700">
          Could not load the dashboard: {error}
          <button onClick={load} className="ml-3 font-semibold underline">Retry</button>
        </div>
      )}

      {!data && !error && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-busy="true">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/70" />
          ))}
        </div>
      )}

      {data && (
        <>
          {data.businesses === 0 && (
            <p className="mb-6 rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
              No businesses yet. Everything below will fill in once you import or discover some (Milestone 2 and 3).
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Businesses discovered" value={data.businesses} />
            <Stat label="New prospects" value={data.leads.new} />
            <Stat label="Qualified leads" value={data.leads.qualified} />
            <Stat label="Converted clients" value={data.leads.converted} />
            <Stat label="Messages drafted" value={data.messages.drafted} />
            <Stat label="Messages sent" value={data.messages.sent} />
            <Stat label="Replies received" value={data.messages.replies} />
            <Stat label="Conversion rate" value={`${data.conversionRate}%`} hint="converted ÷ total leads" />
          </div>
        </>
      )}
    </div>
  );
}
