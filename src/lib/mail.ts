import nodemailer from 'nodemailer';

export function mailConfigured() {
  return !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM) || !!(process.env.SMTP_EMAIL && process.env.SMTP_PASSWORD);
}
export async function sendTransactionalMail(to: string, subject: string, text: string) {
  if (!mailConfigured()) throw new Error('Transactional email is not configured');
  if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
    const response = await fetch('https://api.resend.com/emails', { method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM, to: [to], subject, text }),
    });
    if (!response.ok) throw new Error(`Email provider rejected delivery (${response.status})`);
    return;
  }
  const transport = nodemailer.createTransport({ host: process.env.SMTP_HOST || 'smtp.gmail.com', port: Number(process.env.SMTP_PORT || 465),
    secure: (process.env.SMTP_PORT || '465') === '465', auth: { user: process.env.SMTP_EMAIL, pass: process.env.SMTP_PASSWORD },
    connectionTimeout: 10000, socketTimeout: 15000, disableFileAccess: true, disableUrlAccess: true,
  });
  await transport.sendMail({ from: process.env.EMAIL_FROM || process.env.SMTP_EMAIL, to, subject, text });
}
