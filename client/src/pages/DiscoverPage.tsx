import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { INDUSTRY_OPTIONS, type DiscoveryCandidate } from '@clienthunter/shared';
import { errorMessage, post } from '../services/api';
import { EmptyState, ErrorBox, PageHeader, Skeleton, btn, domain, input } from '../components/ui';

export function DiscoverPage() {
  const [form, setForm] = useState({ industry: 'restaurant', country: 'Nigeria', city: 'Lagos', limit: 25 });
  const [results, setResults] = useState<DiscoveryCandidate[] | null>(null);
  const [attribution, setAttribution] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ inserted: number; duplicates: number } | null>(null);

  async function search(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null); setSaved(null); setResults(null);
    try {
      const r = await post<{ candidates: DiscoveryCandidate[]; attribution: string }>('/discovery/search', form);
      setResults(r.candidates); setAttribution(r.attribution);
      setPicked(new Set(r.candidates.filter((c) => !c.exists).map((c) => c.key)));
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  }

  async function save() {
    if (!results) return;
    setSaving(true); setError(null);
    try {
      const chosen = results.filter((c) => picked.has(c.key));
      setSaved(await post('/discovery/save', { candidates: chosen }));
      setResults(results.map((c) => (picked.has(c.key) ? { ...c, exists: true } : c)));
      setPicked(new Set());
    } catch (err) { setError(errorMessage(err)); } finally { setSaving(false); }
  }

  const toggle = (k: string) => setPicked((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  return (
    <div>
      <PageHeader title="Discover" subtitle="Find businesses in a city from public OpenStreetMap listings, then choose which to save." />
      <form onSubmit={search} className="mb-6 grid gap-2 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5 sm:grid-cols-2 lg:grid-cols-5">
        <select className={input} aria-label="Industry" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })}>
          {INDUSTRY_OPTIONS.map((i) => <option key={i} value={i}>{i.replace('_', ' ')}</option>)}
        </select>
        <input className={input} aria-label="City" placeholder="City" required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        <input className={input} aria-label="Country" placeholder="Country" required value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
        <select className={input} aria-label="How many" value={form.limit} onChange={(e) => setForm({ ...form, limit: Number(e.target.value) })}>{[10, 25, 50].map((n) => <option key={n} value={n}>Up to {n}</option>)}</select>
        <button className={btn} disabled={busy}>{busy ? 'Searching…' : 'Search'}</button>
      </form>

      {error && <ErrorBox message={error} />}
      {busy && <Skeleton />}
      {saved && (
        <p role="status" className="mb-4 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-800">
          Saved {saved.inserted} business(es), skipped {saved.duplicates} duplicate(s). <Link to="/businesses" className="font-semibold underline">View businesses</Link>
        </p>
      )}
      {results && results.length === 0 && <EmptyState title="Nothing found" text="OpenStreetMap coverage varies by city and category. Try another category or a larger nearby city, or import your own CSV." />}
      {results && results.length > 0 && (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-600">{results.length} found · {picked.size} selected</p>
            <button className={btn} disabled={picked.size === 0 || saving} onClick={save}>{saving ? 'Saving…' : `Save ${picked.size} selected`}</button>
          </div>
          <ul className="space-y-2">
            {results.map((c) => (
              <li key={c.key} className="flex items-start gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-black/5">
                <input type="checkbox" className="mt-1.5 h-4 w-4" aria-label={`Select ${c.name}`} disabled={c.exists} checked={picked.has(c.key)} onChange={() => toggle(c.key)} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{c.name} {c.exists && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">already in your list</span>}</p>
                  <p className="text-xs capitalize text-slate-500">{[c.industry, c.city, c.country].filter(Boolean).join(' · ')}</p>
                  <p className="mt-1 text-xs text-slate-600">
                    {c.website ? <a className="text-brand hover:underline" href={c.website} target="_blank" rel="noreferrer noopener">{domain(c.website)}</a> : 'No website listed'}
                    {c.phone && ` · ${c.phone}`}{c.email && ` · ${c.email}`}
                    <a className="ml-2 text-slate-400 hover:underline" href={c.source_url} target="_blank" rel="noreferrer noopener">source</a>
                  </p>
                </div>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-slate-400">{attribution}</p>
        </>
      )}
    </div>
  );
}
