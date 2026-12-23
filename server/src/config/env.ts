import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  CLIENT_ORIGIN: z.string().url().default('http://localhost:5173'),
  SUPABASE_URL: z.string().url(),
  SUPABASE_ANON_KEY: z.string().min(10),
  LOG_LEVEL: z.string().default('info'),
  // Public address of this app, used for unsubscribe links. Render provides RENDER_EXTERNAL_URL automatically.
  PUBLIC_BASE_URL: z.string().url().optional(),
  RENDER_EXTERNAL_URL: z.string().url().optional(),
  // AI drafting: "rule_based" (free, default) or "openai_compatible" (Ollama, Groq free tier, OpenRouter, ...)
  AI_PROVIDER: z.enum(['rule_based', 'openai_compatible']).default('rule_based'),
  AI_BASE_URL: z.string().url().optional(),
  AI_API_KEY: z.string().optional(),
  AI_MODEL: z.string().optional(),
  // Email sending: off by default. Messages can always be sent manually.
  EMAIL_PROVIDER: z.enum(['none', 'brevo', 'smtp']).default('none'),
  EMAIL_FROM_ADDRESS: z.string().email().optional(),
  BREVO_API_KEY: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  // Server-only. Enables the background scheduler and delivery webhooks. NEVER put this in the client.
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SCHEDULER_ENABLED: z.enum(['true', 'false']).default('true'),
  CRON_SECRET: z.string().min(16).optional(),
  BREVO_WEBHOOK_SECRET: z.string().min(16).optional(),
  GLOBAL_DAILY_SEND_CAP: z.coerce.number().int().positive().default(100),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  console.error('Copy server/.env.example to server/.env and fill in the values.');
  process.exit(1);
}

export const env = {
  ...parsed.data,
  publicBaseUrl: parsed.data.PUBLIC_BASE_URL ?? parsed.data.RENDER_EXTERNAL_URL ?? null,
};
