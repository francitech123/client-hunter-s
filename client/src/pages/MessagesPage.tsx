import { useCallback, useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import type { MessageRow, Paged } from '@clienthunter/shared';
import { api, errorMessage } from '../services/api';
import { MessageModal } from '../features/messages/MessageModal';
import { Chip, EmptyState, ErrorBox, PageHeader, Pagination, Skeleton, fmtDate, input } from '../components/ui';

type Row = MessageRow & { business: { id: string | null; name: string }; contact: { name: string | null; email: string | null; phone: string | null } | null };
const STATUSES = ['draft', 'review', 'scheduled', 'sent', 'delivered', 'replied', 'failed', 'cancelled'];

export function MessagesPage() {
  const [params, setParams] = useSearchParams();
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<Row> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = params.get('open');

  const load = useCallback(() => {
    setError(null);
    const p = new URLSearchParams({ page: String(page) });
    if (status) p.set('status', status);
    api<Paged<Row>>(`/messages?${p}`).then(setData).catch((e) => setError(errorMessage(e)));
  }, [status, page]);
  useEffect(load, [load]);
  useEffect(() => setPage(1), [status]);

  return (
    <div>
      <PageHeader title="Messages" subtitle="Every draft needs your review. Nothing is sent without passing the compliance checks and your click." />
      <div className="mb-4 max-w-xs">
        <select className={input} aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      {error && <ErrorBox message={error} onRetry={load} />}
      {!data && !error && <Skeleton />}
      {data && data.items.length === 0 && (
        <EmptyState title="No messages yet" text="Open a scored business and click “Draft message”, or generate drafts for a campaign."
          action={<Link to="/campaigns" className="inline-block rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-white">Go to campaigns</Link>} />
      )}
      {data && data.items.length > 0 && (
        <ul className="space-y-2">
          {data.items.map((m) => (
            <li key={m.id}>
              <button onClick={() => setParams({ open: m.id })} className="flex w-full flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-4 text-left shadow-sm ring-1 ring-black/5 transition hover:ring-brand/40">
                <div className="min-w-0">
                  <p className="font-semibold">{m.business.name}</p>
                  <p className="truncate text-sm text-slate-500">{m.subject ?? m.body.slice(0, 80)}</p>
                  {m.review_reason && ['review', 'failed'].includes(m.status) && <p className="mt-1 line-clamp-2 text-xs text-amber-700">{m.review_reason}</p>}
                </div>
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="capitalize">{m.channel.replace('_', ' ')}</span>
                  <Chip kind={m.status === 'review' ? 'medium' : ['sent', 'delivered'].includes(m.status) ? 'ok' : m.status === 'replied' ? 'replied' : m.status === 'draft' ? 'info' : 'low'}>{m.status}</Chip>
                  <span>{m.status === 'scheduled' && m.scheduled_for ? new Date(m.scheduled_for).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : fmtDate(m.created_at)}</span>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}
      {open && <MessageModal id={open} onClose={() => setParams({})} onChanged={load} />}
    </div>
  );
}
