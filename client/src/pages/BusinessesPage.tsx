import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { BusinessRow, LeadRow, Paged } from '@clienthunter/shared';
import { api, apiDownload, errorMessage } from '../services/api';
import { useDebounce } from '../hooks/useDebounce';
import { BusinessForm } from '../features/businesses/BusinessForm';
import { ImportModal } from '../features/businesses/ImportModal';
import { Chip, EmptyState, ErrorBox, PageHeader, Pagination, ScoreBar, Skeleton, btn, btnGhost, domain, fmtDate, input } from '../components/ui';

type Row = BusinessRow & { lead: Pick<LeadRow, 'score' | 'priority' | 'status'> | null };
interface Facets { industries: string[]; countries: string[]; sources: string[] }

export function BusinessesPage() {
  const [search, setSearch] = useState('');
  const [industry, setIndustry] = useState('');
  const [country, setCountry] = useState('');
  const [source, setSource] = useState('');
  const [sort, setSort] = useState('created_at');
  const [dir, setDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paged<Row> | null>(null);
  const [facets, setFacets] = useState<Facets>({ industries: [], countries: [], sources: [] });
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [exporting, setExporting] = useState(false);
  const q = useDebounce(search);

  const load = useCallback(() => {
    setError(null);
    const params = new URLSearchParams({ sort, dir, page: String(page) });
    if (q) params.set('search', q);
    if (industry) params.set('industry', industry);
    if (country) params.set('country', country);
    if (source) params.set('source', source);
    api<Paged<Row>>(`/businesses?${params}`).then(setData).catch((e) => setError(errorMessage(e)));
    api<Facets>('/businesses/facets').then(setFacets).catch(() => undefined);
  }, [q, industry, country, source, sort, dir, page]);

  useEffect(load, [load]);
  useEffect(() => setPage(1), [q, industry, country, source]);

  async function exportCsv() {
    setExporting(true);
    try { await apiDownload('/businesses/export', 'clienthunter-businesses.csv'); } catch (e) { setError(errorMessage(e)); } finally { setExporting(false); }
  }
  const sortBy = (col: string) => { if (sort === col) setDir(dir === 'asc' ? 'desc' : 'asc'); else { setSort(col); setDir('asc'); } };
  const arrow = (col: string) => (sort === col ? (dir === 'asc' ? ' ↑' : ' ↓') : '');
  const filtered = Boolean(q || industry || country || source);

  return (
    <div>
      <PageHeader title="Businesses" subtitle="Every business you have added, imported or discovered."
        actions={<>
          <button className={btnGhost} onClick={exportCsv} disabled={exporting}>{exporting ? 'Exporting…' : 'Export CSV'}</button>
          <button className={btnGhost} onClick={() => setImporting(true)}>Import CSV</button>
          <button className={btn} onClick={() => setAdding(true)}>Add business</button>
        </>} />

      <div className="mb-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <input className={input} placeholder="Search name, industry, city, website" aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className={input} aria-label="Industry" value={industry} onChange={(e) => setIndustry(e.target.value)}><option value="">All industries</option>{facets.industries.map((i) => <option key={i}>{i}</option>)}</select>
        <select className={input} aria-label="Country" value={country} onChange={(e) => setCountry(e.target.value)}><option value="">All countries</option>{facets.countries.map((i) => <option key={i}>{i}</option>)}</select>
        <select className={input} aria-label="Source" value={source} onChange={(e) => setSource(e.target.value)}><option value="">All sources</option>{facets.sources.map((i) => <option key={i}>{i}</option>)}</select>
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!data && !error && <Skeleton />}
      {data && data.items.length === 0 && (
        <EmptyState title={filtered ? 'No matches' : 'No businesses yet'} text={filtered ? 'Try different filters.' : 'Add one, import a CSV, or use Discover to find businesses in a city.'}
          action={!filtered && <button className={btn} onClick={() => setAdding(true)}>Add your first business</button>} />
      )}
      {data && data.items.length > 0 && (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm ring-1 ring-black/5">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="cursor-pointer px-4 py-3" onClick={() => sortBy('name')}>Name{arrow('name')}</th>
                <th className="cursor-pointer px-4 py-3" onClick={() => sortBy('industry')}>Industry{arrow('industry')}</th>
                <th className="cursor-pointer px-4 py-3" onClick={() => sortBy('city')}>Location{arrow('city')}</th>
                <th className="px-4 py-3">Website</th><th className="px-4 py-3">Lead</th>
                <th className="cursor-pointer px-4 py-3" onClick={() => sortBy('created_at')}>Added{arrow('created_at')}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((b) => (
                <tr key={b.id} className="border-b last:border-0 hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium"><Link className="hover:text-brand" to={`/businesses/${b.id}`}>{b.name}</Link></td>
                  <td className="px-4 py-3 capitalize text-slate-600">{b.industry ?? '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{[b.city, b.country].filter(Boolean).join(', ') || '—'}</td>
                  <td className="px-4 py-3">{b.website ? <a className="text-brand hover:underline" href={b.website} target="_blank" rel="noreferrer noopener">{domain(b.website)}</a> : <span className="text-slate-400">not listed</span>}</td>
                  <td className="px-4 py-3">{b.lead ? <div className="flex items-center gap-2"><ScoreBar score={b.lead.score} /><Chip kind={b.lead.priority} /></div> : <span className="text-slate-400">not scored</span>}</td>
                  <td className="px-4 py-3 text-slate-500">{fmtDate(b.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onPage={setPage} />}

      {adding && <BusinessForm onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
      {importing && <ImportModal onClose={() => setImporting(false)} onDone={load} />}
    </div>
  );
}
