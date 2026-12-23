import type { BusinessRow, ContactRow, LeadPriority, ResearchReportRow, ScoreBreakdown } from '@clienthunter/shared';

export interface ScoreResult { score: number; priority: LeadPriority; breakdown: ScoreBreakdown; reasoning: string }

const WEIGHT = { high: 9, medium: 5, low: 2, info: 0 } as const;

/** Transparent 100-point score: need (35) + relevance (20) + contact availability (25) + research confidence (20). */
export function scoreLead(business: BusinessRow, contacts: ContactRow[], report: ResearchReportRow | null): ScoreResult {
  const breakdown: ScoreBreakdown = {};

  // 1. Need for development / website quality
  let need = 0, needDetail: string;
  if (!report) {
    need = 0; needDetail = 'No research has been run yet, so website need is unknown.';
  } else if (report.tests_performed.some((t) => t.check === 'website_fetch' && t.status === 'skipped')) {
    need = 20; needDetail = 'No website is listed in our data. That is a possible opportunity but is unverified.';
  } else if (report.tests_performed.some((t) => t.check === 'reachability' && t.status === 'failed')) {
    need = 22; needDetail = 'The site did not load during our check. This may be temporary, so verify before contacting.';
  } else {
    const raw = report.findings.reduce((sum, f) => sum + WEIGHT[f.severity], 0);
    need = Math.min(35, raw);
    const n = (s: string) => report.findings.filter((f) => f.severity === s).length;
    needDetail = `${report.findings.length} finding(s) from real checks: ${n('high')} high, ${n('medium')} medium, ${n('low')} low.`;
  }
  breakdown.need = { points: need, max: 35, detail: needDetail };

  // 2. Business relevance
  const rel = (business.industry ? 8 : 0) + (business.city ? 6 : 0) + (business.country ? 6 : 0);
  breakdown.relevance = {
    points: rel, max: 20,
    detail: `Known: ${[business.industry && 'industry', business.city && 'city', business.country && 'country'].filter(Boolean).join(', ') || 'nothing about industry or location'}.`,
  };

  // 3. Contact availability
  const emails = contacts.filter((c) => c.email), phones = contacts.filter((c) => c.phone);
  const verifiedEmail = emails.some((c) => c.verification_status === 'verified');
  const contactPts = Math.min(25, (emails.length ? 15 : 0) + (verifiedEmail ? 5 : 0) + (phones.length ? 10 : 0));
  breakdown.contacts = {
    points: contactPts, max: 25,
    detail: contacts.length ? `${emails.length} public email(s)${verifiedEmail ? ' (one verified)' : ' (unverified)'}, ${phones.length} phone number(s).` : 'No contact details on file.',
  };

  // 4. Research confidence
  const conf = report ? Math.round(report.confidence * 20) : 0;
  breakdown.confidence = {
    points: conf, max: 20,
    detail: report ? `Research confidence ${Math.round(report.confidence * 100)}% (more completed checks raise it).` : 'No research report.',
  };

  const score = Math.min(100, need + rel + contactPts + conf);
  const priority: LeadPriority = score >= 65 ? 'high' : score >= 40 ? 'medium' : 'low';
  const reasoning = (Object.entries(breakdown) as [string, { points: number; max: number; detail: string }][]).map(([k, v]) => `${k} ${v.points}/${v.max}: ${v.detail}`).join('\n');
  return { score, priority, breakdown, reasoning };
}
