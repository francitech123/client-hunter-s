import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { BusinessRow, LeadRow, LeadStatus, Paged } from '@clienthunter/shared';
import { api, del, errorMessage, patch } from '../services/api';
import { Chip, EmptyState, ErrorBox, PageHeader, Pagination, ScoreBar, Skeleton, btnGhost, input } from '../components/ui';

type Row = LeadRow & { business: Pick<BusinessRow, 'id' | 'name' | 'industry' | 'city' | 'country' | 'website'> | null };
const STATUSES: LeadStatus[] = ['new', 'qualified', 'contacted', 'replied', 'converted', 'lost'];

export function LeadsPage() {
  const [priority, setPriority] = useState('');
  const [status, setStatus] = useState('');
  const [sort, setSort] = useState('score');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<Row> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    const p = new URLSearchParams({ sort, page: String(page) });
    if (priority) p.set('priority', priority);
    if (status) p.set('status', status);
    api<Paged<Row>>(`/leads?${p}`).then(setData).catch((e) => setError(errorMessage(e)));
  }, [priority, status, sort, page]);
  useEffect(load, [load]);
  useEffect(() => setPage(1), [priority, status, sort]);

  async function setLeadStatus(id: string, s: string) {
    try { await patch(`/leads/${id}`, { status: s }); load(); } catch (e) { setError(errorMessage(e)); }
  }
  async function remove(id: string) {
    if (!confirm('Remove this lead? The business stays in your list.')) return;
    try { await del(`/leads/${id}`); load(); } catch (e) { setError(errorMessage(e)); }
  }

  return (
    <div>
      <PageHeader title="Leads" subtitle="Scored businesses, best opportunities first. Every score is explained." />
      <div className="mb-4 grid gap-2 sm:grid-cols-3">
        <select className={input} aria-label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)}><option value="">All priorities</option><option>high</option><option>medium</option><option>low</option></select>
        <select className={input} aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <select className={input} aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}><option value="score">Highest score</option><option value="created_at">Newest</option></select>
      </div>
      {error && <ErrorBox message={error} onRetry={load} />}
      {!data && !error && <Skeleton />}
      {data && data.items.length === 0 && (
        <EmptyState title="No leads yet" text="Open a business and click “Score this lead” (run website research first for a reliable score)."
          action={<Link to="/businesses" className="inline-block rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white">Go to businesses</Link>} />
      )}
      {data && data.items.length > 0 && (
        <div className="space-y-3">
          {data.items.map((l) => (
            <div key={l.id} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <Link to={`/businesses/${l.business_id}`} className="font-semibold hover:text-brand">{l.business?.name ?? 'Unknown business'}</Link>
                  <p className="text-xs capitalize text-slate-500">{[l.business?.industry, l.business?.city, l.business?.country].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <ScoreBar score={l.score} /><Chip kind={l.priority} />
                  <select aria-label="Lead status" className="rounded-lg border border-slate-200 px-2 py-1 text-xs" value={l.status} onChange={(e) => void setLeadStatus(l.id, e.target.value)}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
                  <button className={btnGhost + ' !px-3 !py-1 text-xs'} onClick={() => setOpen(open === l.id ? null : l.id)}>{open === l.id ? 'Hide why' : 'Why this score?'}</button>
                  <button className="text-xs text-red-700 hover:underline" onClick={() => void remove(l.id)}>Remove</button>
                </div>
              </div>
              {open === l.id && <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs text-slate-700">{l.reasoning}</pre>}
            </div>
          ))}
        </div>
      )}
      {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
    </div>
  );
}
