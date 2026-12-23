import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { CampaignRow, CampaignStatus } from '@clienthunter/shared';
import { api, del, errorMessage, patch, post } from '../services/api';
import { Chip, EmptyState, ErrorBox, Modal, PageHeader, Skeleton, btn, btnDanger, btnGhost, input } from '../components/ui';

type Row = CampaignRow & { stats: Record<string, number> };
const empty = { name: '', target_country: '', target_industry: '', service_offered: 'redesign', daily_limit: 10, min_priority: 'medium', send_window_start: 9, send_window_end: 17 };
const SERVICES = [['new_website', 'New website'], ['redesign', 'Website redesign'], ['landing_page', 'Landing page']];

export function CampaignsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [form, setForm] = useState<typeof empty | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(() => { api<Row[]>('/campaigns').then(setRows).catch((e) => setError(errorMessage(e))); }, []);
  useEffect(load, [load]);

  async function create(e: FormEvent) {
    e.preventDefault(); setFormError(null);
    try { await post('/campaigns', form); setForm(null); load(); } catch (err) { setFormError(errorMessage(err)); }
  }
  async function act(id: string, label: string, fn: () => Promise<unknown>, done?: (r: never) => string) {
    setBusy(id + label); setError(null); setNotice(null);
    try { const r = await fn(); if (done) setNotice(done(r as never)); load(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  }
  const setStatus = (c: Row, status: CampaignStatus) => act(c.id, 'st', () => patch(`/campaigns/${c.id}`, { status }));

  return (
    <div>
      <PageHeader title="Campaigns" subtitle="Group your outreach by country, industry and service. Drafts are generated for you to review, never auto-sent."
        actions={<button className={btn} onClick={() => setForm({ ...empty })}>New campaign</button>} />
      {error && <ErrorBox message={error} onRetry={load} />}
      {notice && <p role="status" className="mb-4 rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {!rows && !error && <Skeleton rows={3} />}
      {rows && rows.length === 0 && <EmptyState title="No campaigns yet" text="Create one, then generate drafts for the leads that match it." action={<button className={btn} onClick={() => setForm({ ...empty })}>Create your first campaign</button>} />}
      <div className="grid gap-4 lg:grid-cols-2">
        {rows?.map((c) => (
          <div key={c.id} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
            <div className="flex items-start justify-between gap-2">
              <div><h2 className="font-display text-xl font-extrabold">{c.name}</h2>
                <p className="text-sm capitalize text-slate-500">{SERVICES.find((s) => s[0] === c.service_offered)?.[1]} · {[c.target_industry, c.target_country].filter(Boolean).join(' · ') || 'Any industry or country'}</p></div>
              <Chip kind={c.status === 'active' ? 'ok' : c.status === 'paused' ? 'medium' : c.status === 'stopped' ? 'high' : 'low'}>{c.status}</Chip>
            </div>
            <p className="mt-2 text-xs text-slate-500">Up to {c.daily_limit}/day · sends {c.send_window_start}:00 to {c.send_window_end}:00 recipient time · leads {c.criteria?.min_priority ?? 'medium'}+ priority</p>
            <p className="mt-2 text-sm">Drafts {(c.stats.draft ?? 0) + (c.stats.review ?? 0)} · Sent {(c.stats.sent ?? 0) + (c.stats.delivered ?? 0)} · Replies {c.stats.replied ?? 0}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className={btnGhost} disabled={busy === c.id + 'gen'} onClick={() => act(c.id, 'gen', () => post(`/campaigns/${c.id}/generate-drafts`, {}), (r: { created: number; skipped: unknown[]; note?: string }) => r.note ?? `Created ${r.created} draft(s), skipped ${r.skipped.length}. Review them in Messages.`)}>{busy === c.id + 'gen' ? 'Generating…' : 'Generate drafts'}</button>
              <Link to="/messages" className={btnGhost}>View messages</Link>
              {c.status !== 'active' && c.status !== 'stopped' && <button className={btn} onClick={() => setStatus(c, 'active')}>Activate</button>}
              {c.status === 'active' && <button className={btnGhost} onClick={() => setStatus(c, 'paused')}>Pause</button>}
              {c.status !== 'stopped' && <button className={btnDanger} onClick={() => { if (confirm('Stop this campaign? Nothing more will be sent from it.')) void setStatus(c, 'stopped'); }}>Stop</button>}
              <button className="text-xs text-red-700 hover:underline" onClick={() => { if (confirm('Delete this campaign and its unsent drafts?')) void act(c.id, 'del', () => del(`/campaigns/${c.id}`)); }}>Delete</button>
            </div>
          </div>
        ))}
      </div>

      {form && (
        <Modal title="New campaign" onClose={() => setForm(null)}>
          <form onSubmit={create} className="space-y-3">
            <div><label className="mb-1 block text-sm font-medium" htmlFor="cn">Name *</label><input id="cn" className={input} required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="mb-1 block text-sm font-medium" htmlFor="cc">Target country</label><input id="cc" className={input} placeholder="Nigeria" value={form.target_country} onChange={(e) => setForm({ ...form, target_country: e.target.value })} /></div>
              <div><label className="mb-1 block text-sm font-medium" htmlFor="ci">Target industry</label><input id="ci" className={input} placeholder="restaurant" value={form.target_industry} onChange={(e) => setForm({ ...form, target_industry: e.target.value })} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="mb-1 block text-sm font-medium" htmlFor="cs">Service offered</label><select id="cs" className={input} value={form.service_offered} onChange={(e) => setForm({ ...form, service_offered: e.target.value })}>{SERVICES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
              <div><label className="mb-1 block text-sm font-medium" htmlFor="cp">Minimum lead priority</label><select id="cp" className={input} value={form.min_priority} onChange={(e) => setForm({ ...form, min_priority: e.target.value })}><option>high</option><option>medium</option><option>low</option></select></div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div><label className="mb-1 block text-sm font-medium" htmlFor="cd">Daily limit</label><input id="cd" type="number" min={1} max={100} className={input} value={form.daily_limit} onChange={(e) => setForm({ ...form, daily_limit: Number(e.target.value) })} /></div>
              <div><label className="mb-1 block text-sm font-medium" htmlFor="c1">Send from (hour)</label><input id="c1" type="number" min={0} max={23} className={input} value={form.send_window_start} onChange={(e) => setForm({ ...form, send_window_start: Number(e.target.value) })} /></div>
              <div><label className="mb-1 block text-sm font-medium" htmlFor="c2">Until (hour)</label><input id="c2" type="number" min={1} max={24} className={input} value={form.send_window_end} onChange={(e) => setForm({ ...form, send_window_end: Number(e.target.value) })} /></div>
            </div>
            <p className="text-xs text-slate-500">Sending hours are the recipient’s local time. The daily limit is a rolling 24 hours.</p>
            {formError && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</p>}
            <div className="flex justify-end gap-2"><button type="button" className={btnGhost} onClick={() => setForm(null)}>Cancel</button><button className={btn}>Create campaign</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
