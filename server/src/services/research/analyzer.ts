import * as cheerio from 'cheerio';
import type { Finding, TestPerformed } from '@clienthunter/shared';

export interface FetchMeta { finalUrl: string; status: number; elapsedMs: number; bytes: number }
export interface Analysis {
  findings: Finding[]; tests: TestPerformed[]; emails: string[]; phones: string[]; internalLinks: string[]; textLength: number;
}

const CTA_PATTERN = /(contact|book|order|call|quote|get started|buy|shop|reserve|enquire|inquire|whatsapp|subscribe|sign up|appointment)/i;
const stripWww = (h: string) => h.replace(/^www\./, '').toLowerCase();

/**
 * Analyses HTML exactly as served. Every finding comes from something observed in the page,
 * and every check that ran (or could not run) is listed in `tests`.
 */
export function analyzeHtml(html: string, meta: FetchMeta, now = new Date()): Analysis {
  const $ = cheerio.load(html);
  const findings: Finding[] = [];
  const tests: TestPerformed[] = [];
  const add = (f: Finding) => findings.push(f);
  const ran = (check: string, detail: string) => tests.push({ check, status: 'performed', detail });

  // transport + speed
  const https = meta.finalUrl.startsWith('https://');
  ran('https', https ? 'Site is served over HTTPS.' : 'Site is served over plain HTTP.');
  if (!https) add({ check: 'https', severity: 'high', message: 'The site is served over plain HTTP, so browsers may warn visitors it is not secure.', evidence: meta.finalUrl });

  ran('response_time', `Homepage responded in ${meta.elapsedMs} ms (single measurement from our server).`);
  if (meta.elapsedMs > 3000) add({ check: 'response_time', severity: 'medium', message: `The homepage took ${(meta.elapsedMs / 1000).toFixed(1)}s to respond in our test (single measurement).` });

  ran('html_size', `HTML document is ${Math.round(meta.bytes / 1024)} KB.`);
  if (meta.bytes > 500_000) add({ check: 'html_size', severity: 'low', message: `The HTML document alone is ${Math.round(meta.bytes / 1024)} KB, which can slow loading on mobile data.` });

  // mobile
  const viewport = $('meta[name="viewport"]').attr('content');
  ran('viewport', viewport ? 'Viewport meta tag present.' : 'No viewport meta tag.');
  if (!viewport) add({ check: 'viewport', severity: 'high', message: 'No viewport meta tag found. Pages without it usually do not adapt to phone screens (heuristic check, not a device test).' });

  // search + structure
  const title = $('title').first().text().trim();
  ran('title', title ? `Title: "${title.slice(0, 80)}"` : 'No title tag.');
  if (!title) add({ check: 'title', severity: 'medium', message: 'The page has no title tag.' });
  else if (title.length < 10) add({ check: 'title', severity: 'low', message: 'The page title is very short.', evidence: title });

  const desc = $('meta[name="description"]').attr('content')?.trim();
  ran('meta_description', desc ? 'Meta description present.' : 'No meta description.');
  if (!desc) add({ check: 'meta_description', severity: 'low', message: 'No meta description, so search results show an arbitrary snippet.' });

  const h1 = $('h1').length;
  ran('headings', `Found ${h1} h1 heading(s).`);
  if (h1 === 0) add({ check: 'headings', severity: 'medium', message: 'The homepage has no main heading (h1).' });
  else if (h1 > 1) add({ check: 'headings', severity: 'low', message: `The homepage has ${h1} h1 headings; one is the usual structure.` });

  const navLinks = $('nav a, header a').length;
  ran('navigation', `Found ${navLinks} link(s) in nav/header.`);
  if (navLinks < 3) add({ check: 'navigation', severity: 'low', message: 'Little or no navigation was found in the header or nav area.' });

  const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
  ran('content_length', `Homepage text is ${bodyText.length} characters (JavaScript is not executed).`);
  if (bodyText.length < 300) add({ check: 'content_length', severity: 'medium', message: 'Very little text content was found on the homepage. It may be image-only or rendered by JavaScript, which we do not execute.', evidence: `${bodyText.length} characters` });

  // calls to action
  const hasDirect = $('a[href^="tel:"], a[href^="mailto:"], a[href*="wa.me"], a[href*="whatsapp"]').length > 0;
  const hasForm = $('form').length > 0;
  const ctaText = $('a, button').toArray().some((el) => CTA_PATTERN.test($(el).text()));
  ran('call_to_action', `Direct contact link: ${hasDirect}; form: ${hasForm}; action wording: ${ctaText}.`);
  if (!hasDirect && !hasForm && !ctaText) add({ check: 'call_to_action', severity: 'high', message: 'No clear call to action (contact link, form, booking or order button) was found on the homepage.' });

  // images
  const imgs = $('img').toArray();
  const noAlt = imgs.filter((el) => !($(el).attr('alt') ?? '').trim()).length;
  ran('image_alt', `${imgs.length} image(s), ${noAlt} without alt text.`);
  if (imgs.length >= 4 && noAlt / imgs.length > 0.5) add({ check: 'image_alt', severity: 'low', message: `${noAlt} of ${imgs.length} images have no alt text.` });

  // staleness + dated markup
  const year = /(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/i.exec(bodyText)?.[1];
  ran('copyright_year', year ? `Footer shows year ${year}.` : 'No copyright year found.');
  if (year && Number(year) <= now.getFullYear() - 2) add({ check: 'copyright_year', severity: 'medium', message: `The footer shows a copyright year of ${year}, which suggests the site has not been updated recently.`, evidence: `© ${year}` });

  const dated = $('font, center, marquee, blink').length;
  ran('deprecated_markup', `${dated} deprecated tag(s) (font, center, marquee, blink).`);
  if (dated > 0) add({ check: 'deprecated_markup', severity: 'medium', message: 'The page uses deprecated HTML tags (font, center, marquee or blink), a sign of an old build.', evidence: `${dated} found` });

  // contacts and links (observed, public)
  const emails = new Set<string>(), phones = new Set<string>(), links = new Set<string>();
  const host = stripWww(new URL(meta.finalUrl).hostname);
  $('a[href]').each((_, el) => {
    const href = ($(el).attr('href') ?? '').trim();
    if (/^mailto:/i.test(href)) { const m = decodeURIComponent(href.slice(7).split('?')[0] ?? '').trim().toLowerCase(); if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) emails.add(m); return; }
    if (/^tel:/i.test(href)) { const t = decodeURIComponent(href.slice(4)).trim(); if (t.replace(/\D/g, '').length >= 7) phones.add(t); return; }
    try {
      const u = new URL(href, meta.finalUrl);
      if (!['http:', 'https:'].includes(u.protocol) || stripWww(u.hostname) !== host) return;
      u.hash = '';
      if (u.toString() !== meta.finalUrl) links.add(u.toString());
    } catch { /* ignore malformed hrefs */ }
  });

  return { findings, tests, emails: [...emails], phones: [...phones], internalLinks: [...links], textLength: bodyText.length };
}
