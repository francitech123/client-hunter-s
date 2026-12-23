import type { CampaignStatus, Channel, LeadPriority, LeadStatus, MessageStatus, ServiceOffered, VerificationStatus } from './enums.js';

export interface BusinessRow {
  id: string; name: string; dedupe_key: string;
  industry: string | null; country: string | null; city: string | null;
  website: string | null; description: string | null; source: string;
  discovered_at: string; created_at: string; updated_at: string;
}
export interface ContactRow {
  id: string; business_id: string; name: string | null; email: string | null; phone: string | null;
  source_url: string | null; verification_status: VerificationStatus; verified_at: string | null; created_at: string;
}
export interface Finding { check: string; severity: 'high' | 'medium' | 'low' | 'info'; message: string; evidence?: string }
export interface TestPerformed { check: string; status: 'performed' | 'skipped' | 'failed'; detail: string }
export interface ResearchReportRow {
  id: string; business_id: string; summary: string | null; findings: Finding[];
  tests_performed: TestPerformed[]; confidence: number; created_at: string;
}
export type ScoreBreakdown = Record<string, { points: number; max: number; detail: string }>;
export interface LeadRow {
  id: string; business_id: string; score: number; priority: LeadPriority;
  score_breakdown: ScoreBreakdown; reasoning: string | null; status: LeadStatus; created_at: string; updated_at: string;
}
export interface Paged<T> { items: T[]; total: number; page: number; pageSize: number }
export interface DiscoveryCandidate {
  key: string; name: string; industry: string; country: string; city: string;
  website?: string; phone?: string; email?: string; source_url: string; exists: boolean;
}

export interface SettingsRow {
  user_id: string; sender_name: string | null; sender_business: string | null; portfolio_url: string | null;
  sender_address: string | null; signature: string | null; emergency_stop: boolean;
}
export interface CampaignRow {
  id: string; name: string; target_country: string | null; target_industry: string | null; service_offered: ServiceOffered;
  criteria: { min_priority?: LeadPriority }; daily_limit: number; status: CampaignStatus;
  send_window_start: number; send_window_end: number; created_at: string;
}
export interface MessageRow {
  id: string; lead_id: string; contact_id: string | null; campaign_id: string | null; channel: Channel;
  subject: string | null; body: string; status: MessageStatus; is_follow_up: boolean; review_reason: string | null;
  generated_by: string; sent_at: string | null; replied_at: string | null; created_at: string; updated_at: string;
  scheduled_for: string | null; follow_up_of: string | null; reply_sentiment: 'positive' | 'neutral' | 'negative' | null; delivered_at: string | null;
}
export interface PermissionRow {
  id: string; contact_id: string; channel: Channel; legal_basis: string; consent_evidence: string | null;
  granted_at: string; revoked_at: string | null;
}
export interface SuppressionRow {
  id: string; channel: Channel | 'all'; value: string; reason: string; created_at: string;
}
export interface GateResult { allowed: boolean; blockers: string[]; warnings: string[]; codes: string[] }
