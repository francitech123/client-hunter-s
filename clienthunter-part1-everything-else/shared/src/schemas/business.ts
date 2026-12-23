import { z } from 'zod';
import { normalizeWebsite } from '../utils/url.js';
import { campaignStatusSchema, channelSchema, serviceOfferedSchema } from './enums.js';

const emptyToUndef = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
export const optText = (max: number) => z.preprocess(emptyToUndef, z.string().trim().max(max).optional());

export const websiteSchema = z
  .preprocess(emptyToUndef, z.string().trim().max(300).optional())
  .transform((v, ctx) => {
    if (v === undefined) return undefined;
    const n = normalizeWebsite(v);
    if (!n) {
      ctx.addIssue({ code: 'custom', message: 'Enter a valid website address' });
      return z.NEVER;
    }
    return n;
  });

export const businessInputSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(200),
  industry: optText(100),
  country: optText(100),
  city: optText(100),
  website: websiteSchema,
  description: optText(2000),
});
export type BusinessInput = z.infer<typeof businessInputSchema>;

export const businessUpdateSchema = businessInputSchema.partial();

const emailSchema = z.preprocess(emptyToUndef, z.string().trim().toLowerCase().email('Enter a valid email').max(200).optional());
const phoneSchema = z.preprocess(emptyToUndef, z.string().trim().min(5, 'Phone is too short').max(30).optional());

export const contactInputSchema = z
  .object({
    name: optText(150),
    email: emailSchema,
    phone: phoneSchema,
    source_url: optText(500),
  })
  .refine((c) => c.email || c.phone, { message: 'Provide an email or a phone number' });
export type ContactInput = z.infer<typeof contactInputSchema>;

export const importRowSchema = businessInputSchema.extend({
  contact_name: optText(150),
  email: emailSchema,
  phone: phoneSchema,
});
export type ImportRow = z.infer<typeof importRowSchema>;

export const importRequestSchema = z.object({ rows: z.array(z.unknown()).min(1).max(1000) });

export const leadUpdateSchema = z.object({ status: z.enum(['new', 'qualified', 'contacted', 'replied', 'converted', 'lost']) });

export const INDUSTRY_OPTIONS = [
  'restaurant', 'cafe', 'hotel', 'salon', 'pharmacy', 'clinic', 'school', 'gym',
  'bakery', 'lawyer', 'real_estate', 'fashion', 'supermarket', 'car_repair',
] as const;
export const discoverySearchSchema = z.object({
  industry: z.enum(INDUSTRY_OPTIONS),
  country: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  limit: z.coerce.number().int().min(5).max(50).default(25),
});
export type DiscoverySearch = z.infer<typeof discoverySearchSchema>;

export const discoverySaveSchema = z.object({
  candidates: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        industry: optText(100),
        country: optText(100),
        city: optText(100),
        website: websiteSchema,
        phone: phoneSchema,
        email: emailSchema,
        source_url: optText(500),
      }),
    )
    .min(1)
    .max(50),
});

// ---------- Milestone 4: outreach ----------
export const settingsSchema = z.object({
  sender_name: optText(100),
  sender_business: optText(150),
  portfolio_url: websiteSchema,
  sender_address: optText(300),
  signature: optText(500),
});
export type SettingsInput = z.infer<typeof settingsSchema>;
export const emergencyStopSchema = z.object({ enabled: z.boolean() });

const campaignBase = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  target_country: optText(100),
  target_industry: optText(100),
  service_offered: serviceOfferedSchema,
  daily_limit: z.coerce.number().int().min(1).max(100).default(10),
  status: campaignStatusSchema.default('draft'),
  min_priority: z.enum(['high', 'medium', 'low']).default('medium'),
  send_window_start: z.coerce.number().int().min(0).max(23).default(9),
  send_window_end: z.coerce.number().int().min(1).max(24).default(17),
});
export const campaignInputSchema = campaignBase.refine((c) => c.send_window_end > c.send_window_start, { message: 'Sending window must end after it starts' });
export const campaignUpdateSchema = campaignBase.partial();
export type CampaignInput = z.infer<typeof campaignInputSchema>;

export const generateMessageSchema = z.object({
  business_id: z.string().uuid(),
  campaign_id: z.string().uuid().optional(),
  contact_id: z.string().uuid().optional(),
  channel: channelSchema.default('email'),
  service: serviceOfferedSchema.optional(),
});
export const messageEditSchema = z.object({
  subject: z.string().trim().max(200).optional(),
  body: z.string().trim().min(1, 'Message cannot be empty').max(5000).optional(),
});
export const permissionInputSchema = z.object({
  legal_basis: z.enum(['legitimate_interest_b2b', 'consent', 'existing_relationship']),
  consent_evidence: optText(1000),
});
export const suppressionInputSchema = z.object({
  channel: z.enum(['email', 'whatsapp', 'linkedin_manual', 'all']).default('all'),
  value: z.string().trim().min(3, 'Enter an email, phone number or domain').max(200),
  reason: optText(200),
});

// ---------- Milestone 5: scheduling, follow-ups, replies ----------
export const scheduleSchema = z.object({ scheduled_for: z.string().datetime({ offset: true }) });
export const followUpSchema = z.object({ days: z.coerce.number().int().refine((d) => [3, 5, 7, 14].includes(d), 'Choose 3, 5, 7 or 14 days') });
export const markRepliedSchema = z.object({
  sentiment: z.enum(['positive', 'neutral', 'negative']).default('neutral'),
  asked_to_stop: z.boolean().default(false),
});
