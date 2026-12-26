/** Waitlist emails: what they say and how each provider is called. Pure and tested; nothing is sent here. */

type Sender = { email: string; name: string };
export type HttpMailer = { provider: 'resend' | 'brevo'; key: string; from: Sender };
export type GmailMailer = { provider: 'gmail'; key: string; from: Sender };
export type MailerConfig = HttpMailer | GmailMailer;
export type Mail = { to: string; subject: string; text: string; unsubscribeUrl: string; idempotencyKey?: string };
export type MailRequest = { url: string; headers: Record<string, string>; body: string };

/** "PBOS <hello@example.com>" or a bare address. Null when there is no usable address. */
export function parseSender(raw: string | undefined): { email: string; name: string } | null {
  const value = (raw ?? '').trim();
  const match = /^(.*?)<([^<>]+)>$/.exec(value);
  const email = (match ? match[2] : value).trim();
  if (!/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(email)) return null;
  return { email, name: (match ? match[1].replace(/["\r\n]/g, '').trim() : '') || 'PBOS' };
}

/**
 * Which email service is set up: Resend or Brevo (with EMAIL_FROM), otherwise a Gmail account with an app password, which
 * needs no domain. Never log the result: it holds the key.
 */
export function mailerFrom(env: Record<string, string | undefined>): MailerConfig | null {
  const from = parseSender(env.EMAIL_FROM);
  if (from && env.RESEND_API_KEY) return { provider: 'resend', key: env.RESEND_API_KEY, from };
  if (from && env.BREVO_API_KEY) return { provider: 'brevo', key: env.BREVO_API_KEY, from };
  const gmail = parseSender(env.GMAIL_USER);
  // Google shows app passwords in groups of four; the spaces are not part of the password.
  const password = (env.GMAIL_APP_PASSWORD ?? '').replace(/\s+/g, '');
  // Gmail always sends as the signed-in account, so the address is GMAIL_USER; EMAIL_FROM may only set the name.
  if (gmail && password) return { provider: 'gmail', key: password, from: { email: gmail.email, name: from?.name ?? gmail.name } };
  return null;
}

const unsubscribeHeaders = (url: string) => ({ 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' });

export function gmailMessage(config: GmailMailer, mail: Mail) {
  return { from: { name: config.from.name, address: config.from.email }, to: mail.to, subject: mail.subject, text: mail.text, headers: unsubscribeHeaders(mail.unsubscribeUrl) };
}

export function mailRequest(config: HttpMailer, mail: Mail): MailRequest {
  const headers = unsubscribeHeaders(mail.unsubscribeUrl);
  if (config.provider === 'resend') {
    return {
      url: 'https://api.resend.com/emails',
      headers: { Authorization: `Bearer ${config.key}`, 'Content-Type': 'application/json', ...(mail.idempotencyKey ? { 'Idempotency-Key': mail.idempotencyKey } : {}) },
      body: JSON.stringify({ from: `${config.from.name} <${config.from.email}>`, to: [mail.to], subject: mail.subject, text: mail.text, headers }),
    };
  }
  return {
    url: 'https://api.brevo.com/v3/smtp/email',
    headers: { 'api-key': config.key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ sender: config.from, to: [{ email: mail.to }], subject: mail.subject, textContent: mail.text, headers }),
  };
}

export function leaveLinks(siteUrl: string, token: string): { page: string; oneClick: string } {
  const q = `token=${encodeURIComponent(token)}`;
  return { page: `${siteUrl}/waitlist/leave?${q}`, oneClick: `${siteUrl}/api/waitlist/leave?${q}` };
}

const footer = (leaveUrl: string) => `\n\n--\nYou get this because this address was entered on the PBOS waitlist.\nLeave the list: ${leaveUrl}\n`;

export function joinedMail(leaveUrl: string, links: { confirm: string; invite: string; status: string }): { subject: string; text: string } {
  return {
    subject: 'You’re on the PBOS waitlist',
    text: `Hi,\n\nThank you for joining. You’re on the list, and we’ll email you when PBOS is open.\n\nConfirm your email:\n${links.confirm}\n\nMove up: each friend who joins with your link and confirms moves you up 10 spots.\n${links.invite}\n\nSee your place:\n${links.status}\n\nIf this wasn’t you, you can ignore this email or use the link below.${footer(leaveUrl)}`,
  };
}

export function openMail(siteUrl: string, leaveUrl: string): { subject: string; text: string } {
  return { subject: 'PBOS is open', text: `Hi,\n\nThank you for waiting. PBOS is open, and you can create your account here:\n${siteUrl}/signup\n\nUse this email address when you sign up.${footer(leaveUrl)}` };
}
