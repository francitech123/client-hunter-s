import { describe, expect, it } from 'vitest';
import type { BusinessRow, ResearchReportRow } from '@clienthunter/shared';
import { RuleBasedProvider } from '../services/ai/ruleBased.js';

const business: BusinessRow = { id: 'b', name: 'Mama Put', dedupe_key: 'k', industry: 'restaurant', country: 'Nigeria', city: 'Lagos', website: 'https://mamaput.ng', description: null, source: 'manual', discovered_at: '', created_at: '', updated_at: '' };
const sender = { name: 'Francis', business: 'FrancisTech', portfolioUrl: 'https://francis.dev' };
const report = (findings: ResearchReportRow['findings']): ResearchReportRow => ({ id: 'r', business_id: 'b', summary: null, findings, tests_performed: [], confidence: 0.8, created_at: '' });
const gen = (over = {}) => new RuleBasedProvider().generate({ business, contact: null, report: null, channel: 'email', service: 'redesign', sender, ...over });

describe('RuleBasedProvider', () => {
  it('only cites findings that exist in the research report', async () => {
    const m = await gen({ report: report([{ check: 'viewport', severity: 'high', message: 'x' }, { check: 'copyright_year', severity: 'medium', message: 'x', evidence: '© 2015' }]) });
    expect(m.body).toContain('mobile viewport');
    expect(m.body).toContain('© 2015');
    expect(m.specific).toBe(true);
  });
  it('never uses one-off or possibly temporary measurements', async () => {
    const m = await gen({ report: report([{ check: 'response_time', severity: 'medium', message: 'slow' }, { check: 'reachability', severity: 'medium', message: 'down' }]) });
    expect(m.body).not.toMatch(/slow|down|respond/i);
    expect(m.specific).toBe(false);
  });
  it('makes no claims without research and says a website may simply have been missed', async () => {
    const m = await gen({ business: { ...business, website: null } });
    expect(m.body).toContain('may well have missed one');
    expect(m.body).not.toContain('noticed');
  });
  it('adds an opt-out line to chat channels and a subject only for email', async () => {
    const w = await gen({ channel: 'whatsapp' });
    expect(w.subject).toBeNull();
    expect(w.body).toContain('reply STOP');
    expect((await gen()).subject).toBeTruthy();
  });
});
