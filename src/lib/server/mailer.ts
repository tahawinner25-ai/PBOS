import 'server-only';
import nodemailer from 'nodemailer';
import { gmailMessage, mailerFrom, mailRequest, type GmailMailer, type Mail, type MailerConfig } from '@/lib/waitlist-mail';

export function mailer(): MailerConfig | null {
  return mailerFrom(process.env);
}

export type SendResult = { ok: true } | { ok: false; status: number };

/** One email, one attempt, 8 second limit. Logs the status only: never the address, the text or the key. */
export async function sendMail(config: MailerConfig, mail: Mail): Promise<SendResult> {
  if (config.provider === 'gmail') return sendWithGmail(config, mail);
  const request = mailRequest(config, mail);
  try {
    const res = await fetch(request.url, { method: 'POST', headers: request.headers, body: request.body, signal: AbortSignal.timeout(8_000), cache: 'no-store' });
    if (res.ok) return { ok: true };
    console.error('[mailer]', config.provider, 'status', res.status);
    return { ok: false, status: res.status };
  } catch {
    console.error('[mailer]', config.provider, 'no answer');
    return { ok: false, status: 0 };
  }
}

async function sendWithGmail(config: GmailMailer, mail: Mail): Promise<SendResult> {
  const transport = nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: config.from.email, pass: config.key },
    connectionTimeout: 8_000, greetingTimeout: 8_000, socketTimeout: 8_000,
  });
  try {
    await transport.sendMail(gmailMessage(config, mail));
    return { ok: true };
  } catch (error) {
    // The SMTP reply text can contain addresses, so only its number is logged.
    const status = (error as { responseCode?: number }).responseCode ?? 0;
    console.error('[mailer] gmail status', status);
    return { ok: false, status };
  } finally {
    transport.close();
  }
}
