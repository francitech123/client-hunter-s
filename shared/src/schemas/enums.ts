import { z } from 'zod';

export const channelSchema = z.enum(['email', 'whatsapp', 'linkedin_manual']);
export type Channel = z.infer<typeof channelSchema>;

export const leadPrioritySchema = z.enum(['high', 'medium', 'low']);
export type LeadPriority = z.infer<typeof leadPrioritySchema>;

export const leadStatusSchema = z.enum(['new', 'qualified', 'contacted', 'replied', 'converted', 'lost']);
export type LeadStatus = z.infer<typeof leadStatusSchema>;

export const messageStatusSchema = z.enum(['draft', 'review', 'scheduled', 'sent', 'delivered', 'failed', 'replied', 'cancelled']);
export type MessageStatus = z.infer<typeof messageStatusSchema>;

export const campaignStatusSchema = z.enum(['draft', 'active', 'paused', 'stopped']);
export type CampaignStatus = z.infer<typeof campaignStatusSchema>;

export const serviceOfferedSchema = z.enum(['new_website', 'redesign', 'landing_page']);
export type ServiceOffered = z.infer<typeof serviceOfferedSchema>;

export const verificationStatusSchema = z.enum(['unverified', 'verified', 'invalid', 'bounced']);
export type VerificationStatus = z.infer<typeof verificationStatusSchema>;
