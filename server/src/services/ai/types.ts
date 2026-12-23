import type { BusinessRow, Channel, ContactRow, ResearchReportRow, ServiceOffered } from '@clienthunter/shared';

export interface GenerationContext {
  business: BusinessRow;
  contact: ContactRow | null;
  report: ResearchReportRow | null;
  channel: Channel;
  service: ServiceOffered;
  sender: { name: string; business?: string | null; portfolioUrl?: string | null; signature?: string | null };
}
export interface GeneratedMessage {
  subject: string | null;
  body: string;
  generatedBy: string;
  /** true when the text rests on a real, specific finding about this business */
  specific: boolean;
}
export interface MessageProvider {
  name: string;
  generate(ctx: GenerationContext): Promise<GeneratedMessage>;
}
