import { Router } from 'express';
import { z } from 'zod';
import { emergencyStopSchema, settingsSchema, suppressionInputSchema } from '@clienthunter/shared';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/error.js';
import { env } from '../config/env.js';
import { check, logActivity } from '../services/db.js';
import { normalizeSuppressionValue } from '../services/compliance.js';
import { aiProviderName } from '../services/ai/index.js';
import { emailProviderConfigured } from '../services/email/index.js';
import { loadSettings } from '../services/messageService.js';
import { schedulerEnabled } from '../scheduler/index.js';

export const settingsRouter = Router();
settingsRouter.use(requireAuth);

settingsRouter.get('/', async (req, res) => {
  const settings = (await loadSettings(req)) ?? { sender_name: null, sender_business: null, portfolio_url: null, sender_address: null, signature: null, emergency_stop: false };
  res.json({
    settings,
    integrations: { email: emailProviderConfigured() ? env.EMAIL_PROVIDER : 'not configured', ai: aiProviderName, unsubscribeUrlReady: Boolean(env.publicBaseUrl), scheduler: schedulerEnabled(), deliveryWebhook: Boolean(env.BREVO_WEBHOOK_SECRET && env.EMAIL_PROVIDER === 'brevo'), globalDailyCap: env.GLOBAL_DAILY_SEND_CAP },
  });
});

settingsRouter.put('/', async (req, res) => {
  const s = settingsSchema.parse(req.body);
  const { error } = await req.db!.from('user_settings').upsert({
    user_id: req.user!.id, sender_name: s.sender_name ?? null, sender_business: s.sender_business ?? null, portfolio_url: s.portfolio_url ?? null,
    sender_address: s.sender_address ?? null, signature: s.signature ?? null,
  }, { onConflict: 'user_id' });
  check(error);
  await logActivity(req, 'settings', 'settings_updated', null);
  res.json({ ok: true });
});

settingsRouter.post('/emergency-stop', async (req, res) => {
  const { enabled } = emergencyStopSchema.parse(req.body);
  const { error } = await req.db!.from('user_settings').upsert({ user_id: req.user!.id, emergency_stop: enabled }, { onConflict: 'user_id' });
  check(error);
  await logActivity(req, 'settings', enabled ? 'emergency_stop_on' : 'emergency_stop_off', null);
  res.json({ emergency_stop: enabled });
});

export const suppressionsRouter = Router();
suppressionsRouter.use(requireAuth);

suppressionsRouter.get('/', async (req, res) => {
  const { data, error } = await req.db!.from('suppressions').select('*').order('created_at', { ascending: false }).limit(500);
  check(error);
  res.json(data ?? []);
});

suppressionsRouter.post('/', async (req, res) => {
  const s = suppressionInputSchema.parse(req.body);
  const value = normalizeSuppressionValue(s.value);
  if (value.length < 3) throw new AppError(400, 'INVALID_VALUE', 'Enter a valid email, phone number or domain.');
  const { data, error } = await req.db!.from('suppressions').upsert({ user_id: req.user!.id, channel: s.channel, value, reason: s.reason ?? 'manual' }, { onConflict: 'user_id,channel,value' }).select().single();
  check(error);
  // anything still waiting for this recipient is cancelled
  await logActivity(req, 'suppression', 'suppression_added', data.id, { channel: s.channel });
  res.status(201).json(data);
});

suppressionsRouter.delete('/:id', async (req, res) => {
  const { id } = z.object({ id: z.string().uuid() }).parse(req.params);
  check((await req.db!.from('suppressions').delete().eq('id', id)).error);
  await logActivity(req, 'suppression', 'suppression_removed', id);
  res.status(204).end();
});
