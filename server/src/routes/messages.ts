import { Router } from 'express';
import { z } from 'zod';
import { followUpSchema, generateMessageSchema, markRepliedSchema, messageEditSchema, permissionInputSchema, messageStatusSchema, scheduleSchema, type MessageRow } from '@clienthunter/shared';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { serviceClient } from '../config/supabase.js';
import { normalizeSuppressionValue } from '../services/compliance.js';
import { check, logActivity } from '../services/db.js';
import { emailProviderConfigured } from '../services/email/index.js';
import { aiProviderName } from '../services/ai/index.js';
import { createDraft, createFollowUp, deliverEmail, gateFor, recheckStatus, unsubscribeUrl } from '../services/messageService.js';

export const messagesRouter = Router();
messagesRouter.use(requireAuth);
const idParams = z.object({ id: z.string().uuid() });

async function load(req: Express.Request, id: string): Promise<{ msg: MessageRow & { opt_out_token: string }; businessId: string }> {
  const { data, error } = await req.db!.from('messages').select('*').eq('id', id).maybeSingle();
  check(error);
  if (!data) throw new AppError(404, 'NOT_FOUND', 'Message not found');
  const { data: lead, error: le } = await req.db!.from('leads').select('business_id').eq('id', data.lead_id).maybeSingle();
  check(le);
  return { msg: data, businessId: lead!.business_id };
}

messagesRouter.get('/', async (req, res) => {
  const q = z.object({
    status: messageStatusSchema.optional(), campaign_id: z.string().uuid().optional(),
    page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25),
  }).parse(req.query);
  let query = req.db!.from('messages').select('*', { count: 'exact' });
  if (q.status) query = query.eq('status', q.status);
  if (q.campaign_id) query = query.eq('campaign_id', q.campaign_id);
  const from = (q.page - 1) * q.pageSize;
  const { data, error, count } = await query.order('created_at', { ascending: false }).range(from, from + q.pageSize - 1);
  check(error);
  const msgs = (data ?? []) as MessageRow[];
  const leadIds = [...new Set(msgs.map((m) => m.lead_id))], contactIds = [...new Set(msgs.map((m) => m.contact_id).filter(Boolean))] as string[];
  const [leads, contacts] = await Promise.all([
    leadIds.length ? req.db!.from('leads').select('id,business_id').in('id', leadIds) : Promise.resolve({ data: [], error: null }),
    contactIds.length ? req.db!.from('contacts').select('id,name,email,phone').in('id', contactIds) : Promise.resolve({ data: [], error: null }),
  ]);
  check(leads.error); check(contacts.error);
  const bizIds = [...new Set((leads.data ?? []).map((l: { business_id: string }) => l.business_id))];
  const biz = bizIds.length ? await req.db!.from('businesses').select('id,name').in('id', bizIds) : { data: [], error: null };
  check(biz.error);
  const bizName = new Map<string, string>((biz.data ?? []).map((b: { id: string; name: string }): [string, string] => [b.id, b.name]));
  const leadBiz = new Map<string, string>((leads.data ?? []).map((l: { id: string; business_id: string }): [string, string] => [l.id, l.business_id]));
  type Slim = { id: string; name: string | null; email: string | null; phone: string | null };
  const contactMap = new Map<string, Slim>((contacts.data ?? []).map((c: Slim): [string, Slim] => [c.id, c]));
  res.json({
    items: msgs.map((m) => ({ ...m, business: { id: leadBiz.get(m.lead_id) ?? null, name: bizName.get(leadBiz.get(m.lead_id) ?? '') ?? 'Unknown' }, contact: m.contact_id ? contactMap.get(m.contact_id) ?? null : null })),
    total: count ?? 0, page: q.page, pageSize: q.pageSize,
  });
});

messagesRouter.post('/generate', async (req, res) => {
  const b = generateMessageSchema.parse(req.body);
  const msg = await createDraft(req, { businessId: b.business_id, contactId: b.contact_id, campaignId: b.campaign_id, channel: b.channel, service: b.service });
  res.status(201).json(msg);
});

messagesRouter.get('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { msg, businessId } = await load(req, id);
  const [biz, auto, manual] = await Promise.all([
    req.db!.from('businesses').select('id,name,country').eq('id', businessId).maybeSingle(),
    gateFor(req, msg, 'auto_email', businessId),
    gateFor(req, msg, 'manual', businessId),
  ]);
  const permission = msg.contact_id ? (await req.db!.from('outreach_permissions').select('*').eq('contact_id', msg.contact_id).eq('channel', msg.channel).maybeSingle()).data : null;
  res.json({
    message: { ...msg, opt_out_token: undefined }, business: biz.data, contact: auto.contact, permission,
    gate: { auto: auto.result, manual: manual.result }, emailConfigured: emailProviderConfigured(), schedulerEnabled: Boolean(serviceClient), aiProvider: aiProviderName,
  });
});

messagesRouter.patch('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const edit = messageEditSchema.parse(req.body);
  const { msg } = await load(req, id);
  if (!['draft', 'review'].includes(msg.status)) throw new AppError(409, 'NOT_EDITABLE', 'Only drafts can be edited.');
  const patch: Record<string, unknown> = {};
  if (edit.body !== undefined) patch.body = edit.body;
  if (edit.subject !== undefined) patch.subject = edit.subject || null;
  check((await req.db!.from('messages').update(patch).eq('id', id)).error);
  await logActivity(req, 'message', 'message_edited', id);
  res.json(await recheckStatus(req, id));
});

// Record (or replace) the legal basis for contacting this contact on this channel.
messagesRouter.post('/:id/permission', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const p = permissionInputSchema.parse(req.body);
  const { msg } = await load(req, id);
  if (!msg.contact_id) throw new AppError(400, 'NO_CONTACT', 'This message has no contact.');
  if (msg.channel === 'whatsapp' && (p.legal_basis !== 'consent' || !p.consent_evidence)) throw new AppError(400, 'CONSENT_REQUIRED', 'WhatsApp needs recorded consent with evidence.');
  const { error } = await req.db!.from('outreach_permissions').upsert(
    { user_id: req.user!.id, contact_id: msg.contact_id, channel: msg.channel, legal_basis: p.legal_basis, consent_evidence: p.consent_evidence ?? null, granted_at: new Date().toISOString(), revoked_at: null },
    { onConflict: 'user_id,contact_id,channel' },
  );
  check(error);
  await logActivity(req, 'contact', 'permission_recorded', msg.contact_id, { channel: msg.channel, legal_basis: p.legal_basis });
  res.json(await recheckStatus(req, id));
});

// Automated email: every gate must pass, and it is checked again inside deliverEmail.
messagesRouter.post('/:id/send', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { msg, businessId } = await load(req, id);
  if (!['draft', 'review'].includes(msg.status)) throw new AppError(409, 'NOT_SENDABLE', `This message is already ${msg.status}.`);
  if (msg.channel !== 'email') throw new AppError(400, 'NOT_EMAIL', 'Only email can be sent automatically.');
  const out = await deliverEmail(req, msg as never, businessId);
  if (!out.ok && out.kind === 'blocked') throw new AppError(422, 'BLOCKED', out.result.blockers.join(' '));
  if (!out.ok) throw new AppError(502, 'SEND_FAILED', 'The email provider rejected or failed to send this message. It has been marked failed.');
  const { data } = await req.db!.from('messages').select('*').eq('id', id).single();
  res.json({ ...data, opt_out_token: undefined });
});

// Schedule an email for a specific time. It is re-checked in full at the moment it is due.
messagesRouter.post('/:id/schedule', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { scheduled_for } = scheduleSchema.parse(req.body);
  const when = new Date(scheduled_for);
  const now = Date.now();
  if (when.getTime() < now + 60_000) throw new AppError(400, 'PAST_TIME', 'Choose a time in the future.');
  if (when.getTime() > now + 30 * 86_400_000) throw new AppError(400, 'TOO_FAR', 'You can schedule up to 30 days ahead.');
  if (!serviceClient) throw new AppError(400, 'SCHEDULER_OFF', 'Scheduling needs SUPABASE_SERVICE_ROLE_KEY on the server (see docs/DEPLOYMENT.md).');
  const { msg, businessId } = await load(req, id);
  if (!['draft', 'review'].includes(msg.status)) throw new AppError(409, 'NOT_SCHEDULABLE', `This message is already ${msg.status}.`);
  if (msg.channel !== 'email') throw new AppError(400, 'NOT_EMAIL', 'Only email can be scheduled. Other channels are sent by you.');
  unsubscribeUrl(msg.opt_out_token); // fails early if the public address is not configured
  const { result } = await gateFor(req, msg, 'auto_email', businessId, when);
  const hard = result.codes.map((c, i) => [c, result.blockers[i]] as const).filter(([c]) => !['daily_limit', 'global_cap'].includes(c));
  if (hard.length) throw new AppError(422, 'BLOCKED', hard.map(([, t]) => t).join(' '));
  const { data, error } = await req.db!.from('messages').update({ status: 'scheduled', scheduled_for: when.toISOString(), review_reason: null }).eq('id', id).select().single();
  check(error);
  await logActivity(req, 'message', 'message_scheduled', id, { scheduled_for: when.toISOString() });
  res.json({ ...data, opt_out_token: undefined });
});

messagesRouter.post('/:id/unschedule', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { msg } = await load(req, id);
  if (msg.status !== 'scheduled') throw new AppError(409, 'NOT_SCHEDULED', 'This message is not scheduled.');
  const { data, error } = await req.db!.from('messages').update({ status: 'draft', scheduled_for: null }).eq('id', id).select().single();
  check(error);
  await logActivity(req, 'message', 'message_unscheduled', id);
  res.json({ ...data, opt_out_token: undefined });
});

messagesRouter.post('/:id/follow-up', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { days } = followUpSchema.parse(req.body);
  if (!serviceClient) throw new AppError(400, 'SCHEDULER_OFF', 'Follow-ups need SUPABASE_SERVICE_ROLE_KEY on the server (see docs/DEPLOYMENT.md).');
  const row = await createFollowUp(req, id, days);
  res.status(201).json({ ...row, opt_out_token: undefined });
});

// Manual channels (or email you sent yourself): same compliance checks, except automated-only rules.
messagesRouter.post('/:id/mark-sent', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { msg, businessId } = await load(req, id);
  if (!['draft', 'review', 'failed'].includes(msg.status)) throw new AppError(409, 'NOT_SENDABLE', `This message is already ${msg.status}.`);
  const { result } = await gateFor(req, msg, 'manual', businessId);
  if (!result.allowed) throw new AppError(422, 'BLOCKED', result.blockers.join(' '));
  const { data, error } = await req.db!.from('messages').update({ status: 'sent', sent_at: new Date().toISOString(), review_reason: null }).eq('id', id).select().single();
  check(error);
  await logActivity(req, 'message', 'message_marked_sent', id, { channel: msg.channel });
  res.json({ ...data, opt_out_token: undefined });
});

messagesRouter.post('/:id/mark-replied', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { sentiment, asked_to_stop } = markRepliedSchema.parse(req.body ?? {});
  const { msg } = await load(req, id);
  if (!['sent', 'delivered'].includes(msg.status)) throw new AppError(409, 'NOT_SENT', 'Only sent messages can be marked as replied.');
  const { data, error } = await req.db!.from('messages').update({ status: 'replied', replied_at: new Date().toISOString(), reply_sentiment: sentiment }).eq('id', id).select().single();
  check(error);
  await req.db!.from('leads').update({ status: 'replied' }).eq('id', msg.lead_id).in('status', ['new', 'qualified', 'contacted']);
  // anything still waiting for this person (including follow-ups) stops now
  if (msg.contact_id) {
    await req.db!.from('messages').update({ status: 'cancelled', review_reason: 'Recipient replied' }).eq('contact_id', msg.contact_id).in('status', ['draft', 'review', 'scheduled']);
    if (asked_to_stop) {
      const { data: c } = await req.db!.from('contacts').select('email,phone').eq('id', msg.contact_id).maybeSingle();
      const values = [c?.email, c?.phone].filter(Boolean).map((v: string) => normalizeSuppressionValue(v));
      if (values.length) check((await req.db!.from('suppressions').upsert(values.map((value: string) => ({ user_id: req.user!.id, channel: 'all', value, reason: 'asked_to_stop' })), { onConflict: 'user_id,channel,value' })).error);
    }
  }
  await logActivity(req, 'message', 'message_replied', id, { sentiment, asked_to_stop });
  res.json({ ...data, opt_out_token: undefined });
});

messagesRouter.post('/:id/cancel', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { msg } = await load(req, id);
  if (!['draft', 'review', 'scheduled'].includes(msg.status)) throw new AppError(409, 'NOT_CANCELLABLE', `This message is already ${msg.status}.`);
  check((await req.db!.from('messages').update({ status: 'cancelled', review_reason: 'Cancelled by you' }).eq('id', id)).error);
  await logActivity(req, 'message', 'message_cancelled', id);
  res.status(204).end();
});

messagesRouter.delete('/:id', async (req, res) => {
  const { id } = idParams.parse(req.params);
  const { msg } = await load(req, id);
  if (!['draft', 'review', 'cancelled', 'failed'].includes(msg.status)) throw new AppError(409, 'NOT_DELETABLE', 'Sent messages are kept for your records.');
  check((await req.db!.from('messages').delete().eq('id', id)).error);
  await logActivity(req, 'message', 'message_deleted', id);
  res.status(204).end();
});
