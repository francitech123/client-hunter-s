import { env } from '../../config/env.js';
import type { GeneratedMessage, GenerationContext, MessageProvider } from './types.js';
import { pickFacts } from './ruleBased.js';

/** Works with any OpenAI-compatible endpoint: local Ollama (http://localhost:11434/v1), Groq or OpenRouter free tiers, etc. */
export class OpenAiCompatibleProvider implements MessageProvider {
  name = 'openai_compatible';

  async generate(ctx: GenerationContext): Promise<GeneratedMessage> {
    if (!env.AI_BASE_URL || !env.AI_MODEL) throw new Error('AI_BASE_URL and AI_MODEL must be set');
    const facts = pickFacts(ctx, 3);
    const system = [
      'You write short, natural, professional outreach messages from a freelance web developer to a business owner.',
      'Use ONLY the facts provided. Do not invent problems, statistics, awards, clients or results.',
      'If no facts are provided, make no claims about the business beyond its name and industry.',
      'No flattery, no pressure, no spam phrases. Plain text, no markdown.',
      'End with a soft call to action. Respond with JSON only: {"subject": string|null, "body": string}.',
      ctx.channel === 'email' ? 'Email: 90 to 140 words. Do not add an unsubscribe line (the system adds it).' : 'Chat message: under 70 words, and end with: (If you’d rather not hear from me, just reply STOP.)',
    ].join(' ');
    const user = JSON.stringify({
      business: ctx.business.name, industry: ctx.business.industry, city: ctx.business.city, hasWebsiteOnRecord: Boolean(ctx.business.website),
      verifiedFacts: facts, recipientFirstName: ctx.contact?.name?.split(/\s+/)[0] ?? null, service: ctx.service,
      sender: { name: ctx.sender.name, business: ctx.sender.business, portfolio: ctx.sender.portfolioUrl },
    });

    const res = await fetch(`${env.AI_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(env.AI_API_KEY ? { Authorization: `Bearer ${env.AI_API_KEY}` } : {}) },
      body: JSON.stringify({ model: env.AI_MODEL, temperature: 0.4, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`AI provider returned ${res.status}`);
    const json = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = json.choices?.[0]?.message?.content ?? '';
    const match = /\{[\s\S]*\}/.exec(text);
    if (!match) throw new Error('AI provider did not return JSON');
    const parsed = JSON.parse(match[0]) as { subject?: string | null; body?: string };
    if (!parsed.body || parsed.body.length < 40 || parsed.body.length > 1500) throw new Error('AI message had an unusable length');
    return { subject: ctx.channel === 'email' ? (parsed.subject ?? null) : null, body: parsed.body.trim(), generatedBy: this.name, specific: facts.length > 0 || !ctx.business.website };
  }
}
