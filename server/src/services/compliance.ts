import type { CampaignRow, Channel, ContactRow, GateResult, PermissionRow, SettingsRow, SuppressionRow } from '@clienthunter/shared';
import { localHour, timezoneForCountry } from './timezone.js';

export interface GateInput {
  /** auto_email = we send it through the email provider; manual = a human sends it and we record it. */
  mode: 'auto_email' | 'manual';
  now: Date;
  message: { channel: Channel; campaign_id: string | null; is_follow_up: boolean };
  contact: ContactRow | null;
  permission: PermissionRow | null;
  suppressions: SuppressionRow[];
  settings: Pick<SettingsRow, 'emergency_stop' | 'sender_address' | 'sender_name'> | null;
  campaign: Pick<CampaignRow, 'status' | 'daily_limit' | 'send_window_start' | 'send_window_end'> | null;
  businessCountry: string | null;
  sentLast24hTotal: number;
  sentLast24hCampaign: number;
  lastInitialSentToContact: Date | null;
  emailProviderConfigured: boolean;
  globalDailyCap: number;
  /** For follow-ups: status of the original message (null when this is not a follow-up). */
  parentStatus?: string | null;
}

/** Blocks that clear by themselves with time. The scheduler retries these instead of giving up. */
export const TRANSIENT_CODES = new Set(['hours', 'daily_limit', 'global_cap']);
export const isTransient = (codes: string[]): boolean => codes.length > 0 && codes.every((c) => TRANSIENT_CODES.has(c));

export const normalizeSuppressionValue = (raw: string): string => {
  const v = raw.trim().toLowerCase();
  if (v.includes('@')) return v.startsWith('@') ? v.slice(1) : v; // "@example.com" means the whole domain
  if (/^[+\d\s()-]+$/.test(v)) return v.replace(/\D/g, '');
  return v.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');
};

/** Values to look up in the suppression list for this contact. */
export function suppressionCandidates(c: Pick<ContactRow, 'email' | 'phone'> | null): string[] {
  if (!c) return [];
  const out: string[] = [];
  if (c.email) { const e = c.email.toLowerCase(); out.push(e, e.split('@')[1] ?? ''); }
  if (c.phone) out.push(c.phone.replace(/\D/g, ''));
  return out.filter(Boolean);
}

export function isSuppressed(contact: ContactRow | null, list: SuppressionRow[], channel: Channel): SuppressionRow | null {
  const values = new Set(suppressionCandidates(contact));
  return list.find((s) => (s.channel === 'all' || s.channel === channel) && values.has(s.value)) ?? null;
}

/**
 * The single place that decides whether a message may go out. Hard problems are `blockers`;
 * things worth knowing are `warnings`. Nothing is sent while any blocker exists.
 * It runs again at the moment a scheduled message is due, so a later opt-out or emergency stop always wins.
 */
export function evaluateSend(i: GateInput): GateResult {
  const blockers: string[] = [], warnings: string[] = [], codes: string[] = [];
  const block = (code: string, text: string) => { codes.push(code); blockers.push(text); };
  const { channel } = i.message;

  if (i.settings?.emergency_stop) block('emergency_stop', 'Emergency stop is ON. All sending is paused (turn it off in Settings).');
  if (!i.settings?.sender_name) block('no_profile', 'Complete your sender profile in Settings first.');

  if (channel !== 'linkedin_manual') {
    if (!i.contact) block('no_contact', 'Choose a contact for this message.');
    else if (channel === 'email' && !i.contact.email) block('no_email', 'This contact has no email address.');
    else if (channel === 'whatsapp' && !i.contact.phone) block('no_phone', 'This contact has no phone number.');
  }

  const hit = isSuppressed(i.contact, i.suppressions, channel);
  if (hit) block('suppressed', `Recipient is on your suppression list (${hit.reason.replace(/_/g, ' ')}). Do not contact them.`);

  if (i.contact) {
    if (['invalid', 'bounced'].includes(i.contact.verification_status)) block('contact_invalid', `This contact is marked ${i.contact.verification_status}.`);
    else if (i.contact.verification_status === 'unverified') warnings.push('This contact has not been verified yet.');
  }

  // Permission / legal basis (LinkedIn is manual tracking only)
  if (channel === 'email' || channel === 'whatsapp') {
    const p = i.permission && !i.permission.revoked_at ? i.permission : null;
    if (!p) block('no_permission', `No recorded legal basis for ${channel} outreach to this contact. Record one before sending.`);
    else if (channel === 'whatsapp' && (p.legal_basis !== 'consent' || !p.consent_evidence?.trim())) {
      block('whatsapp_consent', 'WhatsApp needs recorded opt-in consent with evidence. A publicly listed number is not permission.');
    } else if (p.legal_basis === 'legitimate_interest_b2b' && !i.contact?.source_url) {
      warnings.push('Relying on legitimate interest, but this contact has no source URL recorded.');
    }
  }

  if (i.message.campaign_id) {
    if (!i.campaign) block('campaign_missing', 'The campaign for this message no longer exists.');
    else if (i.campaign.status !== 'active') block('campaign_inactive', `The campaign is ${i.campaign.status}. Set it to active to send.`);
    else if (i.sentLast24hCampaign >= i.campaign.daily_limit) block('daily_limit', `Campaign daily limit reached (${i.campaign.daily_limit} in 24h).`);
  }
  if (i.sentLast24hTotal >= i.globalDailyCap) block('global_cap', `Account-wide daily cap reached (${i.globalDailyCap} in 24h).`);

  if (i.message.is_follow_up) {
    if (!['sent', 'delivered'].includes(i.parentStatus ?? '')) block('parent_not_sent', 'The original message was not sent, or the recipient has replied. No follow-up is needed.');
  } else if (i.lastInitialSentToContact && i.now.getTime() - i.lastInitialSentToContact.getTime() < 30 * 86_400_000) {
    block('recent_contact', 'This contact was already messaged in the last 30 days.');
  }

  if (i.mode === 'auto_email') {
    if (channel !== 'email') block('not_auto_channel', 'Only email can be sent automatically. Send other channels yourself, then mark them as sent.');
    if (!i.emailProviderConfigured) block('provider_missing', 'Email sending is not configured on the server. Send manually and mark as sent.');
    if (!i.settings?.sender_address) block('no_address', 'Add your postal address in Settings. It is required in the email footer.');
    const tz = timezoneForCountry(i.businessCountry);
    if (!tz) block('tz_unknown', 'The recipient’s local time is unknown for this country, so automated sending is blocked. Send manually if appropriate.');
    else {
      const start = i.campaign?.send_window_start ?? 9, end = i.campaign?.send_window_end ?? 17, h = localHour(tz, i.now);
      if (h < start || h >= end) block('hours', `Outside the recipient’s local sending hours (${start}:00 to ${end}:00, now ${h}:00 in ${tz}).`);
    }
  }
  return { allowed: blockers.length === 0, blockers, warnings, codes };
}
