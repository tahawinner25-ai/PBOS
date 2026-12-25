import 'server-only';
import { mailerFrom, mailRequest, type Mail, type MailerConfig } from '@/lib/waitlist-mail';

export function mailer(): MailerConfig | null {
  return mailerFrom(process.env);
}

export type SendResult = { ok: true } | { ok: false; status: number };

/** One email, one attempt, 8 second limit. Logs the status only: never the address, the text or the key. */
export async function sendMail(config: MailerConfig, mail: Mail): Promise<SendResult> {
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
