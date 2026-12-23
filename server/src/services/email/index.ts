import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';

export interface OutgoingEmail { to: string; subject: string; text: string; fromName: string; replyTo?: string; unsubscribeUrl: string }

export const emailProviderConfigured = (): boolean =>
  !!env.EMAIL_FROM_ADDRESS && ((env.EMAIL_PROVIDER === 'brevo' && !!env.BREVO_API_KEY) || (env.EMAIL_PROVIDER === 'smtp' && !!env.SMTP_HOST && !!env.SMTP_USER && !!env.SMTP_PASS));

/** Returns the provider's message id. Throws on failure so the caller can record it. */
export async function sendEmail(m: OutgoingEmail): Promise<string> {
  if (!emailProviderConfigured()) throw new Error('Email provider is not configured');
  const headers = { 'List-Unsubscribe': `<${m.unsubscribeUrl}>` };

  if (env.EMAIL_PROVIDER === 'brevo') {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY!, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: m.fromName, email: env.EMAIL_FROM_ADDRESS }, to: [{ email: m.to }], subject: m.subject, textContent: m.text,
        ...(m.replyTo ? { replyTo: { email: m.replyTo } } : {}), headers,
      }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Brevo returned ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return ((await res.json()) as { messageId?: string }).messageId ?? 'brevo';
  }

  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST, port: env.SMTP_PORT ?? 587, secure: (env.SMTP_PORT ?? 587) === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
  const info = await transport.sendMail({ from: `"${m.fromName.replace(/"/g, '')}" <${env.EMAIL_FROM_ADDRESS}>`, to: m.to, replyTo: m.replyTo, subject: m.subject, text: m.text, headers });
  return info.messageId;
}

export function emailFooter(opts: { senderName: string; senderBusiness?: string | null; address: string; unsubscribeUrl: string }): string {
  return `\n\n--\n${opts.senderName}${opts.senderBusiness ? `, ${opts.senderBusiness}` : ''}\n${opts.address}\nIf you’d rather not receive emails from me, click here and I won’t contact you again: ${opts.unsubscribeUrl}\n`;
}
