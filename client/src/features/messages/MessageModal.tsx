import { useCallback, useEffect, useState } from 'react';
import type { Channel, ContactRow, GateResult, MessageRow, PermissionRow } from '@clienthunter/shared';
import { api, del, errorMessage, patch, post } from '../../services/api';
import { Chip, ErrorBox, Modal, Skeleton, btn, btnDanger, btnGhost, input } from '../../components/ui';

interface Detail {
  message: MessageRow; business: { id: string; name: string; country: string | null } | null; contact: ContactRow | null;
  permission: PermissionRow | null; gate: { auto: GateResult; manual: GateResult }; emailConfigured: boolean; schedulerEnabled: boolean; aiProvider: string;
}

function GateList({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  if (!items.length) return null;
  return (
    <div className={`rounded-xl p-3 text-sm ${tone}`}>
      <p className="mb-1 font-semibold">{title}</p>
      <ul className="list-disc space-y-0.5 pl-5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}

const link = (channel: Channel, c: ContactRow | null, subject: string, body: string) =>
  channel === 'email' && c?.email ? `mailto:${c.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    : channel === 'whatsapp' && c?.phone ? `https://wa.me/${c.phone.replace(/\D/g, '')}?text=${encodeURIComponent(body)}` : null;

export function MessageModal({ id, onClose, onChanged }: { id: string; onClose: () => void; onChanged: () => void }) {
  const [d, setD] = useState<Detail | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [basis, setBasis] = useState<'legitimate_interest_b2b' | 'consent' | 'existing_relationship'>('legitimate_interest_b2b');
  const [evidence, setEvidence] = useState('');
  const [when, setWhen] = useState('');
  const [days, setDays] = useState(5);
  const [sentiment, setSentiment] = useState('neutral');
  const [stop, setStop] = useState(false);
  const [replying, setReplying] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api<Detail>(`/messages/${id}`);
      setD(r); setSubject(r.message.subject ?? ''); setBody(r.message.body);
    } catch (e) { setError(errorMessage(e)); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  async function run(label: string, fn: () => Promise<unknown>, done?: string) {
    setBusy(label); setError(null); setNotice(null);
    try { await fn(); if (done) setNotice(done); await load(); onChanged(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(null); }
  }

  if (!d) return <Modal title="Message" onClose={onClose}>{error ? <ErrorBox message={error} /> : <Skeleton rows={4} />}</Modal>;
  const m = d.message;
  const editable = ['draft', 'review'].includes(m.status);
  const dirty = subject !== (m.subject ?? '') || body !== m.body;
  const manualOk = d.gate.manual.allowed, autoOk = d.gate.auto.allowed;
  const open = link(m.channel, d.contact, subject, body);
  const canFollowUp = m.channel === 'email' && ['sent', 'delivered'].includes(m.status) && d.schedulerEnabled;
  const fmt = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <Modal title={`${m.channel === 'email' ? 'Email' : m.channel === 'whatsapp' ? 'WhatsApp' : 'LinkedIn'} to ${d.business?.name ?? 'business'}`} onClose={onClose} wide>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <Chip kind={m.status === 'review' ? 'medium' : m.status === 'sent' ? 'ok' : m.status === 'replied' ? 'replied' : m.status === 'draft' ? 'info' : 'low'}>{m.status}</Chip>
        <span className="text-slate-500">{d.contact ? [d.contact.name, d.contact.email, d.contact.phone].filter(Boolean).join(' · ') : 'No contact (manual LinkedIn)'}</span>
        <span className="text-xs text-slate-400">Written by {m.generated_by.replace('_', ' ')}{m.is_follow_up ? ' · follow-up' : ''}</span>
        {m.status === 'scheduled' && m.scheduled_for && <span className="text-xs font-semibold text-teal-700">Sends {fmt(m.scheduled_for)} (your device time)</span>}
      </div>

      {editable && <GateList title="Needs attention before this can go out" items={(m.channel === 'email' && d.emailConfigured ? d.gate.auto : d.gate.manual).blockers} tone="bg-amber-50 text-amber-900" />}
      {editable && <div className="mt-2"><GateList title="Worth knowing" items={d.gate.manual.warnings} tone="bg-sky-50 text-sky-900" /></div>}

      {editable && d.contact && m.channel !== 'linkedin_manual' && (
        <div className="mt-3 rounded-xl border border-slate-200 p-3 text-sm">
          <p className="mb-2 font-semibold">Legal basis for contacting this person by {m.channel}</p>
          {d.permission && !d.permission.revoked_at ? <p className="text-slate-600">Recorded: {d.permission.legal_basis.replace(/_/g, ' ')}{d.permission.consent_evidence ? ` (${d.permission.consent_evidence})` : ''}</p> : (
            <div className="grid gap-2 sm:grid-cols-2">
              <select className={input} aria-label="Legal basis" value={basis} onChange={(e) => setBasis(e.target.value as typeof basis)}>
                <option value="legitimate_interest_b2b">Legitimate interest: public business contact (B2B)</option>
                <option value="consent">Consent / opt-in</option>
                <option value="existing_relationship">Existing relationship</option>
              </select>
              <input className={input} aria-label="Evidence" placeholder={basis === 'consent' ? 'Evidence of consent (required for WhatsApp)' : 'Evidence or note (optional)'} value={evidence} onChange={(e) => setEvidence(e.target.value)} />
              <button className={btnGhost + ' sm:col-span-2'} disabled={busy === 'perm'} onClick={() => run('perm', () => post(`/messages/${id}/permission`, { legal_basis: basis, consent_evidence: evidence }), 'Legal basis recorded.')}>Record legal basis</button>
              <p className="text-xs text-slate-500 sm:col-span-2">You are responsible for deciding that you may lawfully contact this person. This is a record, not legal advice.</p>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 space-y-2">
        {m.channel === 'email' && <input className={input} aria-label="Subject" value={subject} disabled={!editable} onChange={(e) => setSubject(e.target.value)} />}
        <textarea className={input + ' min-h-[240px] leading-relaxed'} aria-label="Message body" value={body} disabled={!editable} onChange={(e) => setBody(e.target.value)} />
        {m.channel === 'email' && editable && <p className="text-xs text-slate-400">When sent by the app, your name, postal address and an unsubscribe link are added at the bottom automatically.</p>}
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{notice}</p>}

      {editable && m.channel === 'email' && (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm">
          <span className="font-semibold">Schedule</span>
          <input type="datetime-local" aria-label="Send at" className="rounded-lg border border-slate-200 px-2 py-1" value={when} onChange={(e) => setWhen(e.target.value)} />
          <button className={btnGhost} disabled={!when || dirty || busy === 'sched' || !d.schedulerEnabled} onClick={() => run('sched', () => post(`/messages/${id}/schedule`, { scheduled_for: new Date(when).toISOString() }), 'Scheduled. It is re-checked in full when it is due.')}>Schedule send</button>
          {!d.schedulerEnabled && <span className="text-xs text-slate-500">Needs SUPABASE_SERVICE_ROLE_KEY on the server.</span>}
        </div>
      )}
      {canFollowUp && (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-3 text-sm">
          <span className="font-semibold">Follow up in</span>
          <select aria-label="Days" className="rounded-lg border border-slate-200 px-2 py-1" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[3, 5, 7, 14].map((n) => <option key={n} value={n}>{n} days</option>)}</select>
          <button className={btnGhost} disabled={busy === 'fu'} onClick={() => run('fu', () => post(`/messages/${id}/follow-up`, { days }), 'Follow-up scheduled. It is cancelled automatically if they reply.')}>Schedule follow-up</button>
          <span className="text-xs text-slate-500">Maximum 2 per conversation.</span>
        </div>
      )}
      {replying && (
        <div className="mt-4 space-y-2 rounded-xl border border-slate-200 p-3 text-sm">
          <p className="font-semibold">How did they reply?</p>
          <select aria-label="Reply type" className="rounded-lg border border-slate-200 px-2 py-1" value={sentiment} onChange={(e) => setSentiment(e.target.value)}><option value="positive">Positive (interested)</option><option value="neutral">Neutral</option><option value="negative">Negative</option></select>
          <label className="flex items-center gap-2"><input type="checkbox" checked={stop} onChange={(e) => setStop(e.target.checked)} /> They asked me to stop contacting them (adds them to your do-not-contact list)</label>
          <button className={btn} disabled={busy === 'reply'} onClick={() => run('reply', () => post(`/messages/${id}/mark-replied`, { sentiment, asked_to_stop: stop }), 'Reply recorded. Pending follow-ups were cancelled.').then(() => setReplying(false))}>Save reply</button>
        </div>
      )}

      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {editable && dirty && <button className={btnGhost} disabled={busy === 'save'} onClick={() => run('save', () => patch(`/messages/${id}`, { subject, body }), 'Saved.')}>Save changes</button>}
        {editable && m.channel === 'email' && <button className={btn} disabled={!autoOk || dirty || busy === 'send'} title={autoOk ? '' : 'Resolve the items above first'}
          onClick={() => { if (confirm('Send this email now?')) void run('send', () => post(`/messages/${id}/send`, {}), 'Email sent.'); }}>{busy === 'send' ? 'Sending…' : 'Send email'}</button>}
        {editable && open && <a className={btnGhost + (manualOk && !dirty ? '' : ' pointer-events-none opacity-50')} href={open} target="_blank" rel="noreferrer noopener">{m.channel === 'email' ? 'Open in mail app' : 'Open in WhatsApp'}</a>}
        {editable && <button className={btnGhost} disabled={!manualOk || dirty || busy === 'mark'} onClick={() => run('mark', () => post(`/messages/${id}/mark-sent`, {}), 'Marked as sent.')}>I sent it myself</button>}
        {['sent', 'delivered'].includes(m.status) && <button className={btn} onClick={() => setReplying(!replying)}>They replied</button>}
        {m.status === 'scheduled' && <button className={btnGhost} onClick={() => run('unsched', () => post(`/messages/${id}/unschedule`, {}), 'Back to draft.')}>Unschedule</button>}
        {(editable || m.status === 'scheduled') && <button className={btnDanger} onClick={() => run('cancel', () => post(`/messages/${id}/cancel`, {}))}>Cancel</button>}
        {['cancelled', 'failed', 'draft', 'review'].includes(m.status) && <button className="text-sm text-red-700 hover:underline" onClick={() => { if (confirm('Delete this message?')) void run('del', async () => { await del(`/messages/${id}`); onClose(); }); }}>Delete</button>}
      </div>
      {!d.emailConfigured && m.channel === 'email' && editable && <p className="mt-3 text-xs text-slate-500">Automatic email sending isn’t set up on the server yet, so use “Open in mail app” or send it yourself, then click “I sent it myself”.</p>}
    </Modal>
  );
}
