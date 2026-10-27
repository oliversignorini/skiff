import nodemailer from 'nodemailer'

export type Mail = { to: string; subject: string; text: string; html?: string }

export type MailAdapter = { name: 'resend' | 'smtp'; send: (mail: Mail) => Promise<void> }

const DEFAULT_FROM = 'App <no-reply@localhost>'

/** Resend when RESEND_API_KEY is set (production); otherwise SMTP, which is
 * Mailpit in docker-compose.yml. */
export function createMailAdapter(
  env: Record<string, string | undefined> = process.env
): MailAdapter {
  const from = env.MAIL_FROM || DEFAULT_FROM

  if (env.RESEND_API_KEY) {
    const key = env.RESEND_API_KEY
    return {
      name: 'resend',
      async send(mail) {
        const res = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { Authorization: `Bearer ${key}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            from,
            to: [mail.to],
            subject: mail.subject,
            text: mail.text,
            ...(mail.html ? { html: mail.html } : {}),
          }),
        })
        if (!res.ok) throw new Error(`Resend rejected the email (${res.status})`)
      },
    }
  }

  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST || '127.0.0.1',
    port: Number(env.SMTP_PORT || 1025),
    secure: false,
    ignoreTLS: true,
  })
  return {
    name: 'smtp',
    async send(mail) {
      await transport.sendMail({ from, ...mail })
    },
  }
}

export async function sendMail(mail: Mail): Promise<void> {
  await createMailAdapter().send(mail)
}
