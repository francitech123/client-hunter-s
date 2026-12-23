import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { BusinessRow, ContactRow, LeadRow, ResearchReportRow, VerificationStatus } from '@clienthunter/shared';
import { api, del, errorMessage, patch, post } from '../services/api';
import { BusinessForm } from '../features/businesses/BusinessForm';
import { Chip, ErrorBox, ScoreBar, Skeleton, btn, btnDanger, btnGhost, domain, fmtDate, input } from '../components/ui';

interface Detail { business: BusinessRow; contacts: ContactRow[]; report: ResearchReportRow | null; lead: LeadRow | null }
const statuses: VerificationStatus[] = ['unverified', 'verified', 'invalid', 'bounced'];

export function BusinessDetailPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [contact, setContact] = useState({ name: '', email: '', phone: '' });
  const [channel, setChannel] = useState('email');

  const load = useCallback(() => {
    setError(null);
    api<Detail>(`/businesses/${id}`).then(setD).catch((e) => setError(errorMessage(e)));
  }, [id]);
  useEffect(load, [load]);

  async function run(label: string, fn: () => Promise<void>) {
    setBusy(label); setError(null); setNotice(null);
    try { await fn(); load(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  }

  if (error && !d) return <ErrorBox message={error} onRetry={load} />;
  if (!d) return <Skeleton rows={6} />;
  const { business: b, contacts, report, lead } = d;

  const addContact = (e: FormEvent) => { e.preventDefault(); void run('contact', async () => { await post(`/businesses/${b.id}/contacts`, contact); setContact({ name: '', email: '', phone: '' }); }); };

  return (
    <div className="space-y-6">
      <Link to="/businesses" className="text-sm text-slate-500 hover:text-ink">← Businesses</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-extrabold tracking-tight md:text-4xl">{b.name}</h1>
          <p className="mt-1 capitalize text-slate-500">{[b.industry, b.city, b.country].filter(Boolean).join(' · ') || 'No details yet'}</p>
          <p className="mt-1 text-sm">{b.website ? <a className="text-brand hover:underline" href={b.website} target="_blank" rel="noreferrer noopener">{domain(b.website)}</a> : <span className="text-slate-400">No website listed in our data</span>}
            <span className="ml-3 text-slate-400">Source: {b.source} · Added {fmtDate(b.created_at)}</span></p>
        </div>
        <div className="flex gap-2">
          <button className={btnGhost} onClick={() => setEditing(true)}>Edit</button>
          <button className={btnDanger} onClick={() => { if (confirm(`Delete ${b.name}? This also removes its contacts, research and lead.`)) void run('delete', async () => { await del(`/businesses/${b.id}`); nav('/businesses'); }); }}>Delete</button>
        </div>
      </div>
      {error && <ErrorBox message={error} />}
      {notice && <p role="status" className="rounded-2xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
      {b.description && <p className="rounded-2xl bg-white p-4 text-sm shadow-sm ring-1 ring-black/5">{b.description}</p>}

      {/* Contacts */}
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
        <h2 className="mb-3 font-display text-xl font-extrabold">Contacts</h2>
        {contacts.length === 0 && <p className="mb-3 text-sm text-slate-500">No public contact details yet. Website research adds any mailto/tel links it finds, or add one manually.</p>}
        <ul className="divide-y">
          {contacts.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
              <div>
                <p className="font-medium">{c.name ?? 'Business contact'} <span className="font-normal text-slate-500">{[c.email, c.phone].filter(Boolean).join(' · ')}</span></p>
                <p className="text-xs text-slate-400">{c.source_url ? <>Source: <a className="hover:underline" href={c.source_url} target="_blank" rel="noreferrer noopener">{domain(c.source_url)}</a></> : 'Added manually'}{c.verified_at && ` · verified ${fmtDate(c.verified_at)}`}</p>
              </div>
              <div className="flex items-center gap-2">
                <Chip kind={c.verification_status} />
                <select aria-label="Verification status" className="rounded-lg border border-slate-200 px-2 py-1 text-xs" value={c.verification_status}
                  onChange={(e) => void run('verify', () => patch(`/contacts/${c.id}`, { verification_status: e.target.value }).then(() => undefined))}>
                  {statuses.map((s) => <option key={s}>{s}</option>)}
                </select>
                <button className="text-xs text-red-700 hover:underline" onClick={() => void run('rm', () => del(`/contacts/${c.id}`))}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
        <form onSubmit={addContact} className="mt-3 grid gap-2 sm:grid-cols-4">
          <input className={input} placeholder="Name (optional)" aria-label="Contact name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} />
          <input className={input} placeholder="Email" aria-label="Contact email" type="email" value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} />
          <input className={input} placeholder="Phone" aria-label="Contact phone" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
          <button className={btnGhost} disabled={busy === 'contact' || (!contact.email && !contact.phone)}>Add contact</button>
        </form>
      </section>

      {/* Research */}
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-extrabold">Website research</h2>
          <button className={btn} disabled={busy === 'research'} onClick={() => void run('research', async () => {
            const r = await post<{ contactsAdded: number }>(`/businesses/${b.id}/research`, {});
            setNotice(r.contactsAdded ? `Research complete. Added ${r.contactsAdded} public contact(s) found on the site.` : 'Research complete.');
          })}>{busy === 'research' ? 'Analysing… (up to 30s)' : report ? 'Re-run research' : 'Run research'}</button>
        </div>
        {!report && <p className="text-sm text-slate-500">No research yet. This fetches the homepage and runs real checks (HTTPS, mobile tag, calls to action, broken links and more). Nothing is guessed.</p>}
        {report && (
          <div className="space-y-4">
            <p className="text-sm">{report.summary} <span className="text-slate-400">Confidence {Math.round(report.confidence * 100)}% · {fmtDate(report.created_at)}</span></p>
            {report.findings.length === 0 ? <p className="text-sm text-emerald-700">No problems were found by the checks that ran.</p> : (
              <ul className="space-y-2">
                {report.findings.map((f, i) => (
                  <li key={i} className="rounded-xl bg-slate-50 p-3 text-sm"><Chip kind={f.severity} /> <span className="ml-1">{f.message}</span>
                    {f.evidence && <pre className="mt-1 overflow-x-auto whitespace-pre-wrap text-xs text-slate-500">{f.evidence}</pre>}</li>
                ))}
              </ul>
            )}
            <details className="text-sm">
              <summary className="cursor-pointer font-medium text-slate-600">Checks run ({report.tests_performed.length})</summary>
              <ul className="mt-2 space-y-1 text-xs text-slate-600">
                {report.tests_performed.map((t, i) => <li key={i}><span className="font-semibold">{t.check}</span> [{t.status}]: {t.detail}</li>)}
              </ul>
            </details>
          </div>
        )}
      </section>

      {/* Qualification */}
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-xl font-extrabold">Lead score</h2>
          <button className={btn} disabled={busy === 'score'} onClick={() => void run('score', async () => { await post(`/businesses/${b.id}/qualify`, {}); })}>{lead ? 'Re-score' : 'Score this lead'}</button>
        </div>
        {!lead ? <p className="text-sm text-slate-500">Not scored yet. Run research and add contacts first for a more reliable score.</p> : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3"><ScoreBar score={lead.score} /><Chip kind={lead.priority}>{lead.priority} priority</Chip><Chip kind={lead.status} /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              {Object.entries(lead.score_breakdown).map(([k, v]) => (
                <div key={k} className="rounded-xl bg-slate-50 p-3 text-sm">
                  <p className="font-semibold capitalize">{k} <span className="font-normal text-slate-500">{v.points}/{v.max}</span></p>
                  <p className="text-xs text-slate-600">{v.detail}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Outreach */}
      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
        <h2 className="mb-1 font-display text-xl font-extrabold">Outreach</h2>
        <p className="mb-3 text-sm text-slate-500">Creates a draft from your real research findings. Nothing is sent until you review it and it passes the compliance checks.</p>
        {!lead ? <p className="text-sm text-amber-700">Score this business as a lead first.</p> : (
          <div className="flex flex-wrap items-center gap-2">
            <select className="rounded-xl border border-slate-200 px-3 py-2 text-sm" aria-label="Channel" value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="email">Email</option><option value="whatsapp">WhatsApp (manual)</option><option value="linkedin_manual">LinkedIn (manual)</option>
            </select>
            <button className={btn} disabled={busy === 'draft'} onClick={() => void run('draft', async () => { const m = await post<{ id: string }>('/messages/generate', { business_id: b.id, channel }); nav(`/messages?open=${m.id}`); })}>{busy === 'draft' ? 'Drafting…' : 'Draft message'}</button>
          </div>
        )}
      </section>

      {editing && <BusinessForm initial={b} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); }} />}
    </div>
  );
}
