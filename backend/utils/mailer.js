const nodemailer = require('nodemailer');

let transporter = null;

function isSmtpConfigured() {
  return (
    process.env.SMTP_HOST &&
    process.env.SMTP_HOST !== 'smtp.example.com' &&
    process.env.SMTP_USER &&
    process.env.SMTP_PASS
  );
}

function getTransporter() {
  if (!transporter && isSmtpConfigured()) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT) || 587,
      secure: Number(process.env.SMTP_PORT) === 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
    });
  }
  return transporter;
}

/**
 * Sends an email if SMTP is configured; otherwise logs it to the server
 * console so the flow (e.g. OTP login) is still testable in dev without
 * real credentials. Never throws - a failed/unconfigured send should not
 * break the calling request.
 */
async function sendMail({ to, subject, text }) {
  const client = getTransporter();
  if (!client) {
    console.log(`[mailer] SMTP not configured - would send to ${to}: "${subject}"\n${text}`);
    return;
  }
  try {
    const info = await client.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to,
      subject,
      text
    });
    console.log(`[mailer] Sent "${subject}" to ${to} (messageId: ${info.messageId})`);
  } catch (err) {
    console.error(`[mailer] Failed to send email to ${to}:`, err.message);
  }
}

module.exports = { sendMail };
