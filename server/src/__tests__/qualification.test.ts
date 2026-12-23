import { describe, expect, it } from 'vitest';
import type { BusinessRow, ContactRow, ResearchReportRow } from '@clienthunter/shared';
import { scoreLead } from '../services/qualification.js';

const business = (over: Partial<BusinessRow> = {}): BusinessRow => ({
  id: 'b', name: 'Test Cafe', dedupe_key: 'k', industry: 'cafe', country: 'Nigeria', city: 'Lagos', website: 'https://x.com',
  description: null, source: 'manual', discovered_at: '', created_at: '', updated_at: '', ...over,
});
const contact = (over: Partial<ContactRow> = {}): ContactRow => ({
  id: 'c', business_id: 'b', name: null, email: 'hi@x.com', phone: '+2348000000000', source_url: null,
  verification_status: 'unverified', verified_at: null, created_at: '', ...over,
});
const report = (over: Partial<ResearchReportRow> = {}): ResearchReportRow => ({
  id: 'r', business_id: 'b', summary: null, findings: [], tests_performed: [], confidence: 0.8, created_at: '', ...over,
});

describe('scoreLead', () => {
  it('scores a business with real problems and contacts as high priority', () => {
    const r = report({ findings: [
      { check: 'viewport', severity: 'high', message: 'x' }, { check: 'call_to_action', severity: 'high', message: 'x' },
      { check: 'copyright_year', severity: 'medium', message: 'x' }, { check: 'title', severity: 'low', message: 'x' },
    ] });
    const s = scoreLead(business(), [contact()], r);
    expect(s.priority).toBe('high');
    expect(s.breakdown.need?.points).toBe(9 + 9 + 5 + 2);
    expect(s.reasoning).toContain('need');
  });

  it('never invents need when no research exists', () => {
    const s = scoreLead(business(), [], null);
    expect(s.breakdown.need?.points).toBe(0);
    expect(s.priority).toBe('low');
  });

  it('treats a missing website as unverified, not as proof', () => {
    const r = report({ confidence: 0.1, tests_performed: [{ check: 'website_fetch', status: 'skipped', detail: 'none' }] });
    const s = scoreLead(business({ website: null }), [contact()], r);
    expect(s.breakdown.need?.detail).toContain('unverified');
  });

  it('caps the total at 100 and explains every component', () => {
    const many = Array.from({ length: 20 }, () => ({ check: 'x', severity: 'high' as const, message: 'x' }));
    const s = scoreLead(business(), [contact({ verification_status: 'verified' })], report({ findings: many, confidence: 1 }));
    expect(s.score).toBeLessThanOrEqual(100);
    expect(Object.keys(s.breakdown)).toEqual(['need', 'relevance', 'contacts', 'confidence']);
  });
});
