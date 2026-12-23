import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SettingsRow, SuppressionRow } from '@clienthunter/shared';
import { api, del, errorMessage, post } from '../services/api';
import { useSettings } from '../features/settings/SettingsContext';
import { Chip, ErrorBox, PageHeader, btn, btnDanger, btnGhost, fmtDate, input } from '../components/ui';
import { put } from '../services/api';

const FIELDS: [keyof SettingsRow, string, string][] = [
  ['sender_name', 'Your name *', 'Francis Bobola'], ['sender_business', 'Your business', 'FrancisTech'],
  ['portfolio_url', 'Portfolio link', 'https://yourportfolio.com'], ['sender_address', 'Postal address (shown in every email footer)', '14 Example Street, Lagos, Nigeria'],
];

export function SettingsPage() {
  const { settings, integrations, reload } = useSettings();
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [supp, setSupp] = useState<SuppressionRow[] | null>(null);
  const [newSupp, setNewSupp] = useState('');

  useEffect(() => { if (settings) setValues({ sender_name: settings.sender_name ?? '', sender_business: settings.sender_business ?? '', portfolio_url: settings.portfolio_url ?? '', sender_address: settings.sender_address ?? '', signature: settings.signature ?? '' }); }, [settings]);
  const loadSupp = useCallback(() => { api<SuppressionRow[]>('/suppressions').then(setSupp).catch((e) => setError(errorMessage(e))); }, []);
  useEffect(loadSupp, [loadSupp]);

  async function save(e: FormEvent) {
    e.preventDefault(); setError(null); setSaved(false);
    try { await put('/settings', values); await reload(); setSaved(true); } catch (err) { setError(errorMessage(err)); }
  }
  async function toggleStop() {
    const on = !settings?.emergency_stop;
    if (on && !confirm('Turn ON emergency stop? All sending will be blocked immediately.')) return;
    try { await post('/settings/emergency-stop', { enabled: on }); await reload(); } catch (err) { setError(errorMessage(err)); }
  }
  async function addSupp(e: FormEvent) {
    e.preventDefault(); setError(null);
    try { await post('/suppressions', { value: newSupp, channel: 'all', reason: 'manual' }); setNewSupp(''); loadSupp(); } catch (err) { setError(errorMessage(err)); }
  }

  return (
    <div className="max-w-3xl space-y-8">
      <PageHeader title="Settings" subtitle="Your sender profile, safety controls and do-not-contact list." />
      {error && <ErrorBox message={error} />}

      <section className={`rounded-2xl p-5 shadow-sm ring-1 ${settings?.emergency_stop ? 'bg-red-50 ring-red-200' : 'bg-white ring-black/5'}`}>
        <h2 className="font-display text-xl font-extrabold">Emergency stop</h2>
        <p className="mt-1 text-sm text-slate-600">{settings?.emergency_stop ? 'ALL sending is blocked right now.' : 'Instantly blocks every send and “mark as sent” across all campaigns.'}</p>
        <button className={(settings?.emergency_stop ? btn : btnDanger) + ' mt-3'} onClick={toggleStop}>{settings?.emergency_stop ? 'Turn off and resume' : 'Turn on emergency stop'}</button>
      </section>

      <form onSubmit={save} className="space-y-3 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
        <h2 className="font-display text-xl font-extrabold">Sender profile</h2>
        {FIELDS.map(([k, label, ph]) => (
          <div key={k}><label className="mb-1 block text-sm font-medium" htmlFor={k}>{label}</label><input id={k} className={input} placeholder={ph} value={values[k] ?? ''} onChange={(e) => setValues({ ...values, [k]: e.target.value })} /></div>
        ))}
        <div><label className="mb-1 block text-sm font-medium" htmlFor="sig">Signature (optional)</label><textarea id="sig" rows={2} className={input} value={values.signature ?? ''} onChange={(e) => setValues({ ...values, signature: e.target.value })} /></div>
        <div className="flex items-center gap-3"><button className={btn}>Save profile</button>{saved && <span role="status" className="text-sm text-emerald-700">Saved</span>}</div>
      </form>

      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
        <h2 className="mb-2 font-display text-xl font-extrabold">Connections</h2>
        <ul className="space-y-1 text-sm">
          <li>Message writer: <Chip kind="info">{integrations?.ai.replace('_', ' ') ?? '…'}</Chip> <span className="text-slate-500">{integrations?.ai === 'rule_based' ? 'free, built in' : 'with free fallback'}</span></li>
          <li>Automatic email: {integrations?.email === 'not configured' ? <><Chip kind="low">not configured</Chip> <span className="text-slate-500">you can still send manually</span></> : <Chip kind="ok">{integrations?.email}</Chip>}</li>
          <li>Unsubscribe links: {integrations?.unsubscribeUrlReady ? <Chip kind="ok">ready</Chip> : <Chip kind="high">PUBLIC_BASE_URL missing</Chip>}</li>
          <li>Scheduler (scheduled sends and follow-ups): {integrations?.scheduler ? <Chip kind="ok">running</Chip> : <><Chip kind="low">off</Chip> <span className="text-slate-500">needs SUPABASE_SERVICE_ROLE_KEY</span></>}</li>
          <li>Delivery tracking (bounces, unsubscribes): {integrations?.deliveryWebhook ? <Chip kind="ok">webhook ready</Chip> : <Chip kind="low">not set up</Chip>}</li>
          <li>Account-wide cap: {integrations?.globalDailyCap} sends per 24h</li>
        </ul>
      </section>

      <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-black/5">
        <h2 className="font-display text-xl font-extrabold">Do-not-contact list</h2>
        <p className="mb-3 text-sm text-slate-500">Anyone here is blocked on every channel. Recipients who click unsubscribe are added automatically. Add an email, phone number or a whole domain (for example shop.ng).</p>
        <form onSubmit={addSupp} className="mb-3 flex gap-2"><input className={input} aria-label="Email, phone or domain" placeholder="email, phone or domain" value={newSupp} onChange={(e) => setNewSupp(e.target.value)} /><button className={btnGhost} disabled={newSupp.trim().length < 3}>Add</button></form>
        {supp && supp.length === 0 && <p className="text-sm text-slate-400">Nobody on the list yet.</p>}
        <ul className="divide-y text-sm">{supp?.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-2 py-2"><span><span className="font-medium">{s.value}</span> <span className="text-xs text-slate-400">{s.reason.replace(/_/g, ' ')} · {fmtDate(s.created_at)}</span></span>
            <button className="text-xs text-red-700 hover:underline" onClick={() => { if (confirm('Remove from the do-not-contact list? Only do this if they asked to be contacted again.')) void del(`/suppressions/${s.id}`).then(loadSupp).catch((e) => setError(errorMessage(e))); }}>Remove</button></li>
        ))}</ul>
      </section>
    </div>
  );
}
