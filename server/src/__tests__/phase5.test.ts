import { describe, expect, it } from 'vitest';
import type { ContactRow, PermissionRow } from '@clienthunter/shared';
import { buildFollowUp } from '../services/ai/ruleBased.js';
import { buildAnalytics } from '../services/analytics.js';
import { mapBrevoEvent } from '../services/brevoEvents.js';
import { evaluateSend, isTransient, type GateInput } from '../services/compliance.js';

const contact: ContactRow = { id: 'c', business_id: 'b', name: 'Ada', email: 'ada@shop.ng', phone: null, source_url: 'https://shop.ng', verification_status: 'verified', verified_at: null, created_at: '' };
const permission: PermissionRow = { id: 'p', contact_id: 'c', channel: 'email', legal_basis: 'legitimate_interest_b2b', consent_evidence: null, granted_at: '', revoked_at: null };
const gate = (over: Partial<GateInput> = {}): GateInput => ({
  mode: 'auto_email', now: new Date('2026-12-23T10:00:00Z'), message: { channel: 'email', campaign_id: null, is_follow_up: true }, contact, permission, suppressions: [],
  settings: { emergency_stop: false, sender_address: '1 Main St', sender_name: 'Francis' }, campaign: null, businessCountry: 'Nigeria',
  sentLast24hTotal: 0, sentLast24hCampaign: 0, lastInitialSentToContact: null, emailProviderConfigured: true, globalDailyCap: 100, parentStatus: 'sent', ...over,
});

describe('follow-ups', () => {
  it('are allowed only while the original was sent and unanswered', () => {
    expect(evaluateSend(gate()).allowed).toBe(true);
    for (const parentStatus of ['replied', 'cancelled', 'draft', null]) {
      const r = evaluateSend(gate({ parentStatus }));
      expect(r.allowed).toBe(false);
      expect(r.codes).toContain('parent_not_sent');
    }
  });
  it('are not blocked by the 30-day rule that protects first contact', () => {
    expect(evaluateSend(gate({ lastInitialSentToContact: new Date('2026-12-20T00:00:00Z') })).allowed).toBe(true);
  });
  it('still respect an opt-out recorded after the original was sent', () => {
    const r = evaluateSend(gate({ suppressions: [{ id: 's', channel: 'all', value: 'ada@shop.ng', reason: 'opt_out_link', created_at: '' }] }));
    expect(r.allowed).toBe(false);
    expect(r.codes).toContain('suppressed');
  });
  it('writes a short nudge with no new claims', () => {
    const f = buildFollowUp({ originalSubject: 'A few quick wins for Mama Put', senderName: 'Francis', service: 'redesign' });
    expect(f.subject).toBe('Re: A few quick wins for Mama Put');
    expect(f.body).toContain('following up');
    expect(f.body).not.toMatch(/noticed|found|saw/i);
  });
});

describe('scheduler retry rules', () => {
  it('retries only blocks that clear with time', () => {
    expect(isTransient(['hours'])).toBe(true);
    expect(isTransient(['hours', 'daily_limit'])).toBe(true);
    expect(isTransient(['hours', 'suppressed'])).toBe(false);
    expect(isTransient(['emergency_stop'])).toBe(false);
    expect(isTransient([])).toBe(false);
  });
  it('at the moment of sending, a night-time schedule is held back (transient) rather than sent', () => {
    const r = evaluateSend(gate({ now: new Date('2026-12-23T23:00:00Z') }));
    expect(r.codes).toEqual(['hours']);
    expect(isTransient(r.codes)).toBe(true);
  });
});

describe('delivery events', () => {
  it('records deliveries and treats hard bounces and spam reports as do-not-contact', () => {
    expect(mapBrevoEvent('delivered')).toEqual({ message: 'delivered' });
    expect(mapBrevoEvent('hard_bounce')).toMatchObject({ message: 'failed', contact: 'bounced', suppress: 'bounce' });
    expect(mapBrevoEvent('spam').suppress).toBe('spam');
    expect(mapBrevoEvent('unsubscribed').suppress).toBe('unsubscribed');
  });
  it('ignores events that need no action', () => {
    for (const e of ['opened', 'click', 'soft_bounce', 'deferred', 'whatever']) expect(mapBrevoEvent(e)).toEqual({});
  });
});

describe('buildAnalytics', () => {
  const now = new Date('2026-12-23T12:00:00Z');
  const msg = (o: Partial<Parameters<typeof buildAnalytics>[0]['messages'][number]>) => ({ status: 'sent', channel: 'email', campaign_id: 'c1', is_follow_up: false, sent_at: '2026-12-22T09:00:00Z', reply_sentiment: null, ...o });
  const data = buildAnalytics({
    now, days: 7,
    businesses: [{ created_at: '2026-12-22T00:00:00Z' }, { created_at: '2026-01-01T00:00:00Z' }],
    leads: [{ status: 'qualified', priority: 'high', created_at: '' }, { status: 'converted', priority: 'high', created_at: '' }, { status: 'new', priority: 'low', created_at: '' }],
    messages: [msg({}), msg({ status: 'replied', reply_sentiment: 'positive' }), msg({ status: 'delivered', is_follow_up: true }), msg({ status: 'failed' }), msg({ sent_at: '2026-10-01T00:00:00Z' })],
    campaigns: [{ id: 'c1', name: 'Lagos restaurants' }],
  });
  it('counts only what happened in the window', () => {
    expect(data.totals.discovered).toBe(1);
    expect(data.totals.sent).toBe(3);
    expect(data.totals.replies).toBe(1);
    expect(data.totals.positiveReplies).toBe(1);
    expect(data.totals.followUpsSent).toBe(1);
    expect(data.totals.converted).toBe(1);
    expect(data.totals.qualified).toBe(2);
  });
  it('computes rates from real counts and never divides by zero', () => {
    expect(data.replyRate).toBe(50); // 1 reply of 2 first-contact emails
    expect(data.deliveryRate).toBe(66.7); // 2 delivered or replied, 1 failed
    const empty = buildAnalytics({ now, days: 7, businesses: [], leads: [], messages: [], campaigns: [] });
    expect(empty.replyRate).toBeNull();
    expect(empty.deliveryRate).toBeNull();
  });
  it('returns one point per day for the chart', () => {
    expect(data.series).toHaveLength(7);
    expect(data.series.find((p) => p.date === '2026-12-22')?.sent).toBe(3);
  });
  it('breaks results down by campaign', () => {
    expect(data.campaigns[0]).toMatchObject({ name: 'Lagos restaurants', sent: 3, replies: 1, positive: 1 });
  });
});
