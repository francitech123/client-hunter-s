import { describe, expect, it } from 'vitest';
import type { ContactRow, PermissionRow } from '@clienthunter/shared';
import { evaluateSend, normalizeSuppressionValue, type GateInput } from '../services/compliance.js';
import { timezoneForCountry } from '../services/timezone.js';

const contact: ContactRow = { id: 'c', business_id: 'b', name: 'Ada', email: 'ada@shop.ng', phone: '+234 803 000 0000', source_url: 'https://shop.ng', verification_status: 'unverified', verified_at: null, created_at: '' };
const permission: PermissionRow = { id: 'p', contact_id: 'c', channel: 'email', legal_basis: 'legitimate_interest_b2b', consent_evidence: null, granted_at: '', revoked_at: null };
// 2026-12-23 10:00 UTC is 11:00 in Lagos
const base = (over: Partial<GateInput> = {}): GateInput => ({
  mode: 'auto_email', now: new Date('2026-12-23T10:00:00Z'), message: { channel: 'email', campaign_id: 'camp', is_follow_up: false },
  contact, permission, suppressions: [], settings: { emergency_stop: false, sender_address: '1 Main St, Lagos', sender_name: 'Francis' },
  campaign: { status: 'active', daily_limit: 10, send_window_start: 9, send_window_end: 17 }, businessCountry: 'Nigeria',
  sentLast24hTotal: 0, sentLast24hCampaign: 0, lastInitialSentToContact: null, emailProviderConfigured: true, globalDailyCap: 100, ...over,
});

describe('evaluateSend', () => {
  it('allows a fully compliant email', () => {
    const r = evaluateSend(base());
    expect(r.blockers).toEqual([]);
    expect(r.allowed).toBe(true);
  });
  it('blocks everything when emergency stop is on', () => {
    expect(evaluateSend(base({ settings: { emergency_stop: true, sender_address: 'x', sender_name: 'F' } })).allowed).toBe(false);
  });
  it('blocks suppressed recipients by email, domain or phone', () => {
    const s = (value: string) => [{ id: 's', channel: 'all' as const, value, reason: 'opt_out_link', created_at: '' }];
    expect(evaluateSend(base({ suppressions: s('ada@shop.ng') })).allowed).toBe(false);
    expect(evaluateSend(base({ suppressions: s('shop.ng') })).allowed).toBe(false);
    expect(evaluateSend(base({ suppressions: s('2348030000000'), mode: 'manual' })).allowed).toBe(false);
  });
  it('requires a recorded legal basis', () => {
    expect(evaluateSend(base({ permission: null })).blockers.join(' ')).toContain('legal basis');
    expect(evaluateSend(base({ permission: { ...permission, revoked_at: '2026-01-01' } })).allowed).toBe(false);
  });
  it('never treats a public phone number as WhatsApp permission', () => {
    const wa = base({ mode: 'manual', message: { channel: 'whatsapp', campaign_id: null, is_follow_up: false }, permission: { ...permission, channel: 'whatsapp' }, campaign: null });
    expect(evaluateSend(wa).blockers.join(' ')).toContain('opt-in consent');
    const ok = { ...wa, permission: { ...permission, channel: 'whatsapp' as const, legal_basis: 'consent', consent_evidence: 'Replied YES on 2026-12-01' } };
    expect(evaluateSend(ok).allowed).toBe(true);
  });
  it('enforces campaign status and daily limits', () => {
    expect(evaluateSend(base({ campaign: { status: 'paused', daily_limit: 10, send_window_start: 9, send_window_end: 17 } })).allowed).toBe(false);
    expect(evaluateSend(base({ sentLast24hCampaign: 10 })).blockers.join(' ')).toContain('daily limit');
    expect(evaluateSend(base({ sentLast24hTotal: 100 })).blockers.join(' ')).toContain('daily cap');
  });
  it('enforces recipient-local sending hours for automated email only', () => {
    const night = new Date('2026-12-23T23:00:00Z'); // midnight in Lagos
    expect(evaluateSend(base({ now: night })).blockers.join(' ')).toContain('local sending hours');
    expect(evaluateSend(base({ now: night, mode: 'manual' })).allowed).toBe(true);
  });
  it('blocks automation when the recipient timezone is unknown', () => {
    expect(evaluateSend(base({ businessCountry: 'United States' })).blockers.join(' ')).toContain('local time is unknown');
  });
  it('prevents re-contacting within 30 days', () => {
    expect(evaluateSend(base({ lastInitialSentToContact: new Date('2026-12-10T00:00:00Z') })).allowed).toBe(false);
    expect(evaluateSend(base({ lastInitialSentToContact: new Date('2026-10-01T00:00:00Z') })).allowed).toBe(true);
  });
  it('blocks bounced or invalid contacts', () => {
    expect(evaluateSend(base({ contact: { ...contact, verification_status: 'bounced' } })).allowed).toBe(false);
  });
});

describe('helpers', () => {
  it('normalises suppression values', () => {
    expect(normalizeSuppressionValue(' Ada@Shop.NG ')).toBe('ada@shop.ng');
    expect(normalizeSuppressionValue('+234 (803) 000-0000')).toBe('2348030000000');
    expect(normalizeSuppressionValue('https://www.Shop.ng/menu')).toBe('shop.ng');
    expect(normalizeSuppressionValue('@shop.ng')).toBe('shop.ng');
  });
  it('knows single-timezone countries only', () => {
    expect(timezoneForCountry('Nigeria')).toBe('Africa/Lagos');
    expect(timezoneForCountry('united states')).toBeNull();
  });
});
