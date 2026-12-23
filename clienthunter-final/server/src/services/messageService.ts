import type {
  BusinessRow, CampaignRow, Channel, ContactRow, GateResult, MessageRow, PermissionRow, ResearchReportRow, ServiceOffered, SettingsRow, SuppressionRow,
} from '@clienthunter/shared';
import { env } from '../config/env.js';
import { AppError } from '../middleware/error.js';
import { generateMessage } from './ai/index.js';
import { buildFollowUp } from './ai/ruleBased.js';
import { evaluateSend, suppressionCandidates } from './compliance.js';
import { check, logActivity, type Ctx } from './db.js';
import { emailFooter, emailProviderConfigured, sendEmail } from './email/index.js';

const DAY = 86_400_000;
const uid = (c: Ctx) => c.user!.id;

export async function loadSettings(ctx: Ctx): Promise<SettingsRow | null> {
  const { data, error } = await ctx.db!.from('user_settings').select('*').eq('user_id', uid(ctx)).maybeSingle();
  check(error);
  return (data as SettingsRow | null) ?? null;
}

type GateMsg = Pick<MessageRow, 'id' | 'channel' | 'contact_id' | 'campaign_id' | 'is_follow_up'> & { follow_up_of?: string | null };

/**
 * Gathers everything the compliance gate needs for one message and evaluates it at `now`.
 * Every query is filtered by user_id, so it is also safe with the RLS-bypassing service client the scheduler uses.
 */
export async function gateFor(ctx: Ctx, msg: GateMsg, mode: 'auto_email' | 'manual', businessId: string, now = new Date()) {
  const db = ctx.db!, user = uid(ctx);
  const since = new Date(Date.now() - DAY).toISOString();
  const sentStatuses = ['sent', 'delivered', 'replied'];
  const none = Promise.resolve({ data: null, error: null });

  const [contactR, settings, campaignR, businessR, totalR, parentR] = await Promise.all([
    msg.contact_id ? db.from('contacts').select('*').eq('id', msg.contact_id).eq('user_id', user).maybeSingle() : none,
    loadSettings(ctx),
    msg.campaign_id ? db.from('campaigns').select('*').eq('id', msg.campaign_id).eq('user_id', user).maybeSingle() : none,
    db.from('businesses').select('country').eq('id', businessId).eq('user_id', user).maybeSingle(),
    db.from('messages').select('id', { count: 'exact', head: true }).eq('user_id', user).in('status', sentStatuses).gte('sent_at', since),
    msg.follow_up_of ? db.from('messages').select('status').eq('id', msg.follow_up_of).eq('user_id', user).maybeSingle() : none,
  ]);
  check(contactR.error); check(campaignR.error); check(businessR.error); check(totalR.error); check(parentR.error);
  const contact = (contactR.data as ContactRow | null) ?? null;
  const cands = suppressionCandidates(contact);

  const [permR, suppR, campCountR, lastR] = await Promise.all([
    msg.contact_id ? db.from('outreach_permissions').select('*').eq('user_id', user).eq('contact_id', msg.contact_id).eq('channel', msg.channel).maybeSingle() : none,
    cands.length ? db.from('suppressions').select('*').eq('user_id', user).in('value', cands) : Promise.resolve({ data: [], error: null }),
    msg.campaign_id ? db.from('messages').select('id', { count: 'exact', head: true }).eq('user_id', user).eq('campaign_id', msg.campaign_id).in('status', sentStatuses).gte('sent_at', since) : Promise.resolve({ count: 0, error: null }),
    msg.contact_id ? db.from('messages').select('sent_at').eq('user_id', user).eq('contact_id', msg.contact_id).eq('is_follow_up', false).in('status', sentStatuses).neq('id', msg.id || '00000000-0000-0000-0000-000000000000').order('sent_at', { ascending: false }).limit(1) : Promise.resolve({ data: [], error: null }),
  ]);
  check(permR.error); check(suppR.error); check(campCountR.error); check(lastR.error);
  const lastSent = (lastR.data?.[0] as { sent_at: string } | undefined)?.sent_at;

  const result: GateResult = evaluateSend({
    mode, now, message: msg, contact,
    permission: (permR.data as PermissionRow | null) ?? null,
    suppressions: (suppR.data ?? []) as SuppressionRow[],
    settings, campaign: (campaignR.data as CampaignRow | null) ?? null,
    businessCountry: (businessR.data as { country: string | null } | null)?.country ?? null,
    sentLast24hTotal: totalR.count ?? 0,
    sentLast24hCampaign: campCountR.count ?? 0,
    lastInitialSentToContact: lastSent ? new Date(lastSent) : null,
    emailProviderConfigured: emailProviderConfigured(),
    globalDailyCap: env.GLOBAL_DAILY_SEND_CAP,
    parentStatus: msg.is_follow_up ? ((parentR.data as { status: string } | null)?.status ?? 'missing') : null,
  });
  return { result, contact, settings };
}

export interface DraftOptions { businessId: string; contactId?: string; campaignId?: string; channel: Channel; service?: ServiceOffered }

export async function createDraft(ctx: Ctx, o: DraftOptions): Promise<MessageRow> {
  const db = ctx.db!, user = uid(ctx);
  const settings = await loadSettings(ctx);
  if (!settings?.sender_name) throw new AppError(400, 'SETTINGS_REQUIRED', 'Complete your sender profile in Settings before drafting messages.');

  const { data: business, error: be } = await db.from('businesses').select('*').eq('id', o.businessId).eq('user_id', user).maybeSingle();
  check(be);
  if (!business) throw new AppError(404, 'NOT_FOUND', 'Business not found');

  const { data: contacts, error: ce } = await db.from('contacts').select('*').eq('business_id', o.businessId).eq('user_id', user).order('created_at');
  check(ce);
  const list = (contacts ?? []) as ContactRow[];
  const usable = (c: ContactRow) => (o.channel === 'email' ? !!c.email : o.channel === 'whatsapp' ? !!c.phone : true) && !['invalid', 'bounced'].includes(c.verification_status);
  const contact = o.contactId ? list.find((c) => c.id === o.contactId) ?? null : list.find(usable) ?? null;
  if (o.contactId && !contact) throw new AppError(404, 'NOT_FOUND', 'Contact not found for this business');
  if (o.channel !== 'linkedin_manual' && !contact) throw new AppError(400, 'NO_CONTACT', `This business has no ${o.channel === 'email' ? 'email address' : 'phone number'} on file. Add a contact first.`);

  const [reportR, leadR, campaignR] = await Promise.all([
    db.from('research_reports').select('*').eq('business_id', o.businessId).eq('user_id', user).order('created_at', { ascending: false }).limit(1),
    db.from('leads').select('id').eq('business_id', o.businessId).eq('user_id', user).maybeSingle(),
    o.campaignId ? db.from('campaigns').select('*').eq('id', o.campaignId).eq('user_id', user).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  check(reportR.error); check(leadR.error); check(campaignR.error);
  if (!leadR.data) throw new AppError(400, 'NO_LEAD', 'Score this business as a lead first (open it and click “Score this lead”).');
  if (o.campaignId && !campaignR.data) throw new AppError(404, 'NOT_FOUND', 'Campaign not found');

  const service = o.service ?? (campaignR.data as CampaignRow | null)?.service_offered ?? (business.website ? 'redesign' : 'new_website');
  const generated = await generateMessage({
    business: business as BusinessRow, contact, report: ((reportR.data ?? [])[0] ?? null) as ResearchReportRow | null, channel: o.channel, service,
    sender: { name: settings.sender_name, business: settings.sender_business, portfolioUrl: settings.portfolio_url, signature: settings.signature },
  });

  const probe = { id: '', channel: o.channel, contact_id: contact?.id ?? null, campaign_id: o.campaignId ?? null, is_follow_up: false };
  const { result } = await gateFor(ctx, probe, o.channel === 'email' ? 'auto_email' : 'manual', o.businessId);
  const reasons = [...(generated.specific ? [] : ['No specific research findings were available, so this message is general. Run website research for a sharper one.']),
    ...(generated.note ? [generated.note] : []), ...result.blockers];
  const needsReview = reasons.length > 0;

  const { data, error } = await db.from('messages').insert({
    user_id: user, lead_id: leadR.data.id, contact_id: contact?.id ?? null, campaign_id: o.campaignId ?? null,
    channel: o.channel, subject: generated.subject, body: generated.body, status: needsReview ? 'review' : 'draft',
    review_reason: needsReview ? reasons.join(' ') : null, generated_by: generated.generatedBy,
  }).select().single();
  if (error?.code === '23505') throw new AppError(409, 'DUPLICATE', 'A message to this contact already exists in this campaign.');
  check(error);
  await logActivity(ctx, 'message', 'message_drafted', data.id, { business_id: o.businessId, channel: o.channel, generated_by: generated.generatedBy });
  return data as MessageRow;
}

/** After an edit or a new permission: move between draft and review depending on whether anything blocks sending. */
export async function recheckStatus(ctx: Ctx, messageId: string): Promise<MessageRow> {
  const db = ctx.db!, user = uid(ctx);
  const { data: m, error } = await db.from('messages').select('*').eq('id', messageId).eq('user_id', user).maybeSingle();
  check(error);
  if (!m) throw new AppError(404, 'NOT_FOUND', 'Message not found');
  if (!['draft', 'review'].includes(m.status)) return m as MessageRow;
  const { data: lead } = await db.from('leads').select('business_id').eq('id', m.lead_id).eq('user_id', user).maybeSingle();
  const { result } = await gateFor(ctx, m, m.channel === 'email' ? 'auto_email' : 'manual', lead!.business_id);
  const status = result.blockers.length ? 'review' : 'draft';
  const { data: updated, error: ue } = await db.from('messages').update({ status, review_reason: result.blockers.length ? result.blockers.join(' ') : null }).eq('id', messageId).eq('user_id', user).select().single();
  check(ue);
  return updated as MessageRow;
}

export const unsubscribeUrl = (token: string): string => {
  if (!env.publicBaseUrl) throw new AppError(400, 'NO_PUBLIC_URL', 'Set PUBLIC_BASE_URL so unsubscribe links work.');
  return `${env.publicBaseUrl.replace(/\/$/, '')}/unsubscribe/${token}`;
};

export type DeliverResult = { ok: true } | { ok: false; kind: 'blocked'; result: GateResult } | { ok: false; kind: 'provider'; error: string };

/**
 * The only code path that sends an email. It re-runs the full compliance gate at send time,
 * adds the legally required footer, sends, and records the outcome and an audit entry.
 */
export async function deliverEmail(ctx: Ctx, msg: MessageRow & { opt_out_token: string }, businessId: string, now = new Date()): Promise<DeliverResult> {
  const db = ctx.db!, user = uid(ctx);
  const { result, contact, settings } = await gateFor(ctx, msg, 'auto_email', businessId, now);
  if (!result.allowed) return { ok: false, kind: 'blocked', result };

  const url = unsubscribeUrl(msg.opt_out_token);
  const text = msg.body + emailFooter({ senderName: settings!.sender_name!, senderBusiness: settings!.sender_business, address: settings!.sender_address!, unsubscribeUrl: url });
  try {
    const providerId = await sendEmail({ to: contact!.email!, subject: msg.subject ?? '(no subject)', text, fromName: settings!.sender_name!, unsubscribeUrl: url });
    const { error } = await db.from('messages').update({ status: 'sent', sent_at: new Date().toISOString(), provider_message_id: providerId.replace(/[<>]/g, ''), review_reason: null }).eq('id', msg.id).eq('user_id', user);
    check(error);
    await logActivity(ctx, 'message', 'message_sent', msg.id, { channel: 'email', to_domain: contact!.email!.split('@')[1], follow_up: msg.is_follow_up });
    return { ok: true };
  } catch (err) {
    const error = err instanceof Error ? err.message.slice(0, 300) : 'Send failed';
    await db.from('messages').update({ status: 'failed', review_reason: error }).eq('id', msg.id).eq('user_id', user);
    await logActivity(ctx, 'message', 'message_send_failed', msg.id, { error: error.slice(0, 200) });
    return { ok: false, kind: 'provider', error };
  }
}

/** Creates a scheduled follow-up for a sent email. At most 2 per original message; cancelled automatically if they reply. */
export async function createFollowUp(ctx: Ctx, parentId: string, days: number): Promise<MessageRow> {
  const db = ctx.db!, user = uid(ctx);
  const { data: parent, error } = await db.from('messages').select('*').eq('id', parentId).eq('user_id', user).maybeSingle();
  check(error);
  if (!parent) throw new AppError(404, 'NOT_FOUND', 'Message not found');
  if (parent.channel !== 'email') throw new AppError(400, 'NOT_EMAIL', 'Follow-ups are scheduled for email. For other channels, draft a new message.');
  if (!['sent', 'delivered'].includes(parent.status)) throw new AppError(409, 'NOT_SENT', 'You can only follow up on a message that was sent and has had no reply.');
  const rootId = parent.follow_up_of ?? parent.id;
  const { count, error: ce } = await db.from('messages').select('id', { count: 'exact', head: true }).eq('user_id', user).eq('follow_up_of', rootId).neq('status', 'cancelled');
  check(ce);
  if ((count ?? 0) >= 2) throw new AppError(409, 'FOLLOW_UP_LIMIT', 'You already have 2 follow-ups for this conversation. That is the maximum.');

  const settings = await loadSettings(ctx);
  if (!settings?.sender_name) throw new AppError(400, 'SETTINGS_REQUIRED', 'Complete your sender profile in Settings first.');
  const { data: camp } = parent.campaign_id ? await db.from('campaigns').select('service_offered').eq('id', parent.campaign_id).eq('user_id', user).maybeSingle() : { data: null };
  const text = buildFollowUp({ contactName: null, originalSubject: parent.subject?.replace(/^Re:\s*/i, ''), senderName: settings.sender_name, signature: settings.signature, service: (camp?.service_offered as ServiceOffered | undefined) ?? 'redesign' });
  const { data: contact } = parent.contact_id ? await db.from('contacts').select('name').eq('id', parent.contact_id).eq('user_id', user).maybeSingle() : { data: null };
  const first = contact?.name?.trim().split(/\s+/)[0];
  const body = first ? text.body.replace('Hi there,', `Hi ${first},`) : text.body;

  const base = new Date(parent.sent_at ?? Date.now()).getTime();
  const when = new Date(Math.max(Date.now() + 60_000, base + days * DAY));
  const { data: lead } = await db.from('leads').select('business_id').eq('id', parent.lead_id).eq('user_id', user).maybeSingle();

  const probe = { id: '', channel: parent.channel as Channel, contact_id: parent.contact_id, campaign_id: parent.campaign_id, is_follow_up: true, follow_up_of: parent.id };
  const { result } = await gateFor(ctx, probe, 'auto_email', lead!.business_id, when);
  const hardBlocks = result.codes.map((c, i) => [c, result.blockers[i]] as const).filter(([c]) => !['daily_limit', 'global_cap'].includes(c));
  if (hardBlocks.length) throw new AppError(422, 'BLOCKED', hardBlocks.map(([, t]) => t).join(' '));

  const { data: row, error: ie } = await db.from('messages').insert({
    user_id: user, lead_id: parent.lead_id, contact_id: parent.contact_id, campaign_id: parent.campaign_id, channel: 'email',
    subject: text.subject, body, status: 'scheduled', scheduled_for: when.toISOString(), is_follow_up: true, follow_up_of: rootId, generated_by: 'rule_based',
  }).select().single();
  check(ie);
  await logActivity(ctx, 'message', 'follow_up_scheduled', row.id, { parent: parent.id, days });
  return row as MessageRow;
}
