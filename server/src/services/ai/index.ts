import { env } from '../../config/env.js';
import { logger } from '../logger.js';
import { OpenAiCompatibleProvider } from './openaiCompatible.js';
import { RuleBasedProvider } from './ruleBased.js';
import type { GeneratedMessage, GenerationContext } from './types.js';

const fallback = new RuleBasedProvider();
const primary = env.AI_PROVIDER === 'openai_compatible' ? new OpenAiCompatibleProvider() : fallback;

export const aiProviderName = primary.name;

/** Uses the configured provider; if it fails, falls back to the free rule-based writer (and says so). */
export async function generateMessage(ctx: GenerationContext): Promise<GeneratedMessage & { note?: string }> {
  if (primary === fallback) return fallback.generate(ctx);
  try {
    return await primary.generate(ctx);
  } catch (err) {
    logger.warn({ err }, 'AI provider failed, using rule-based fallback');
    return { ...(await fallback.generate(ctx)), note: 'The AI provider was unavailable, so the free rule-based writer was used.' };
  }
}
