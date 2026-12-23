import type { Finding } from '@clienthunter/shared';
import type { GeneratedMessage, GenerationContext, MessageProvider } from './types.js';

const ORDER = { high: 0, medium: 1, low: 2, info: 3 } as const;
// Checks that are one-off measurements or could be temporary are never used as talking points.
const EXCLUDED = new Set(['reachability', 'response_time', 'html_size']);

const PHRASES: Record<string, (f: Finding) => string> = {
  viewport: () => 'the homepage doesn’t seem to include a mobile viewport setting, which usually means it won’t adapt well to phone screens',
  https: () => 'the site loads over plain HTTP, so some browsers may show visitors a “not secure” warning',
  call_to_action: () => 'I couldn’t find a clear contact, booking or order button on the homepage',
  broken_links: () => 'a few of the internal links I tested returned errors',
  copyright_year: (f) => `the footer still shows ${f.evidence ?? 'an older copyright year'}`,
  deprecated_markup: () => 'the page uses some very old HTML tags, which usually points to an older build',
  title: () => 'the page title is missing or very short, which weakens how the site appears in search results',
  meta_description: () => 'there’s no search description set, so Google picks an arbitrary snippet',
  headings: () => 'the homepage has no clear main heading',
  navigation: () => 'I couldn’t find much navigation in the header',
  content_length: () => 'the homepage has very little text on it',
  image_alt: () => 'many images have no alt text',
};

export function pickFacts(ctx: GenerationContext, max = 2): string[] {
  const findings = (ctx.report?.findings ?? [])
    .filter((f) => !EXCLUDED.has(f.check) && PHRASES[f.check] && (f.severity === 'high' || f.severity === 'medium'))
    .sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  return findings.slice(0, max).map((f) => PHRASES[f.check]!(f));
}

const PITCH = {
  new_website: 'I build fast, mobile-friendly websites for local businesses, and I’d be glad to put together a simple plan for yours.',
  redesign: 'I redesign existing websites so they look current, work well on phones and make it easy for customers to get in touch.',
  landing_page: 'I build focused landing pages that turn visitors into enquiries or bookings.',
} as const;

export class RuleBasedProvider implements MessageProvider {
  name = 'rule_based';

  async generate(ctx: GenerationContext): Promise<GeneratedMessage> {
    const { business: b, contact, sender, channel, service } = ctx;
    const first = contact?.name?.trim().split(/\s+/)[0];
    const facts = pickFacts(ctx);
    const place = [b.industry, b.city].filter(Boolean).join(' in ');

    let observation: string;
    if (facts.length) {
      observation = `I took a look at the ${b.name} website and noticed ${facts.join(', and ')}.`;
    } else if (!b.website) {
      observation = `I came across ${b.name} on a public listing${place ? ` while looking at ${place}` : ''}, but I didn’t see a website linked there (I may well have missed one).`;
    } else {
      observation = `I came across ${b.name}${place ? ` while looking at ${place}` : ''} and thought I’d reach out.`;
    }

    const who = `I’m ${sender.name}${sender.business ? ` from ${sender.business}` : ''}, a web developer.`;
    const portfolio = sender.portfolioUrl ? `\nSome of my work: ${sender.portfolioUrl}` : '';
    const cta = 'Would you be open to a short chat this week? Happy to share a few ideas, no obligation.';
    const sign = sender.signature?.trim() || sender.name;

    let subject: string | null = null, body: string;
    if (channel === 'email') {
      subject = !b.website ? `A website for ${b.name}?` : facts.length ? `A few quick wins for ${b.name}’s website` : `Quick idea for ${b.name}`;
      body = `Hi ${first ?? 'there'},\n\n${observation}\n\n${who} ${PITCH[service]}\n\n${cta}${portfolio}\n\n${sign}`;
    } else {
      const optOut = '\n\n(If you’d rather not hear from me, just reply STOP.)';
      body = `Hi ${first ?? 'there'}, ${observation} ${who} ${PITCH[service]} ${cta}${portfolio}${optOut}`;
    }
    return { subject, body, generatedBy: this.name, specific: facts.length > 0 || !b.website };
  }
}

/** A short, honest nudge. It adds no new claims about the business. */
export function buildFollowUp(opts: { contactName?: string | null; originalSubject?: string | null; senderName: string; signature?: string | null; service: keyof typeof PITCH }): { subject: string; body: string } {
  const first = opts.contactName?.trim().split(/\s+/)[0];
  const what = { new_website: 'a new website', redesign: 'a website refresh', landing_page: 'a landing page' }[opts.service];
  return {
    subject: `Re: ${opts.originalSubject ?? 'my earlier note'}`,
    body: `Hi ${first ?? 'there'},\n\nJust following up on my earlier note in case it got buried. If a quick chat about ${what} would be useful, I’m happy to work around your schedule. If not, no problem at all.\n\n${opts.signature?.trim() || opts.senderName}`,
  };
}
