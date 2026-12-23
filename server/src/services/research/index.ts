import type { Finding, TestPerformed } from '@clienthunter/shared';
import { analyzeHtml } from './analyzer.js';
import { safeFetch } from './safeFetch.js';
import { isPlatformDomain } from '../dedupe.js';

export interface ResearchResult {
  summary: string; findings: Finding[]; tests: TestPerformed[]; confidence: number;
  emails: string[]; phones: string[]; finalUrl: string | null;
}

export function noWebsiteResult(website: string | null): ResearchResult {
  const social = website !== null && isPlatformDomain(website);
  return {
    summary: social
      ? 'The only web address on file is a social or link page, so no website analysis was run.'
      : 'No website is listed in our data, so no website analysis was run. This does not prove the business has no website.',
    findings: [],
    tests: [{ check: 'website_fetch', status: 'skipped', detail: social ? 'Address is a social profile, not a business website.' : 'No website address on record.' }],
    confidence: 0.1, emails: [], phones: [], finalUrl: null,
  };
}

async function checkLinks(urls: string[]) {
  const broken: { url: string; status: number }[] = [];
  let checked = 0, unchecked = 0;
  for (const url of urls.slice(0, 10)) {
    try {
      const r = await safeFetch(url, { method: 'HEAD', timeoutMs: 6000 });
      if ([403, 405, 501].includes(r.status)) unchecked++;
      else { checked++; if (r.status === 404 || r.status === 410 || r.status >= 500) broken.push({ url, status: r.status }); }
    } catch { unchecked++; }
  }
  return { checked, unchecked, broken, total: Math.min(urls.length, 10) };
}

export async function researchWebsite(website: string): Promise<ResearchResult> {
  let fetched;
  try {
    fetched = await safeFetch(website);
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'unknown error';
    return {
      summary: 'The website could not be loaded during our check.',
      findings: [{ check: 'reachability', severity: 'medium', message: `The site did not load during our check (${reason}). This may be temporary, so verify manually before contacting.` }],
      tests: [{ check: 'reachability', status: 'failed', detail: reason }],
      confidence: 0.15, emails: [], phones: [], finalUrl: null,
    };
  }
  if (fetched.status >= 400) {
    return {
      summary: `The website returned HTTP ${fetched.status} during our check.`,
      findings: [{ check: 'reachability', severity: 'medium', message: `The homepage returned HTTP ${fetched.status}. This may be temporary, so verify manually.` }],
      tests: [{ check: 'reachability', status: 'failed', detail: `HTTP ${fetched.status}` }],
      confidence: 0.2, emails: [], phones: [], finalUrl: fetched.finalUrl,
    };
  }
  if (!fetched.html) {
    return {
      summary: 'The address responded but did not serve an HTML page, so it could not be analysed.',
      findings: [], tests: [{ check: 'reachability', status: 'performed', detail: `HTTP ${fetched.status}, content type "${fetched.contentType}", no HTML.` }],
      confidence: 0.2, emails: [], phones: [], finalUrl: fetched.finalUrl,
    };
  }

  const a = analyzeHtml(fetched.html, fetched);
  const links = await checkLinks(a.internalLinks);
  if (links.total === 0) {
    a.tests.push({ check: 'broken_links', status: 'skipped', detail: 'No internal links were found to test.' });
  } else {
    a.tests.push({ check: 'broken_links', status: 'performed', detail: `Tested ${links.checked} of ${links.total} internal link(s); ${links.unchecked} could not be checked.` });
    if (links.broken.length) a.findings.push({ check: 'broken_links', severity: 'medium', message: `${links.broken.length} of ${links.checked} tested internal links returned an error.`, evidence: links.broken.map((b) => `${b.status} ${b.url}`).join('\n') });
  }
  a.tests.push({ check: 'javascript_rendering', status: 'skipped', detail: 'Pages are analysed as served. JavaScript is not executed and no visual rendering is done.' });

  const done = a.tests.filter((t) => t.status === 'performed').length;
  const total = a.tests.length;
  const confidence = Math.round(Math.min(0.95, 0.4 + 0.5 * (done / total) - (a.textLength < 300 ? 0.1 : 0)) * 100) / 100;
  const sev = (s: string) => a.findings.filter((f) => f.severity === s).length;
  return {
    summary: `Analysed the homepage: ${a.findings.length} finding(s) (${sev('high')} high, ${sev('medium')} medium, ${sev('low')} low). ${done} of ${total} checks ran.`,
    findings: a.findings, tests: a.tests, confidence, emails: a.emails, phones: a.phones, finalUrl: fetched.finalUrl,
  };
}
