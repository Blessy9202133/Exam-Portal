const nodemailer = require('nodemailer');

const EMAIL_USER = process.env.EMAIL_USERNAME || process.env.SMTP_USER || 'itgpuri@hbl.in';
const EMAIL_PASS = process.env.EMAIL_PASSWORD || process.env.SMTP_PASS || 'Strong#2026';
const SMTP_HOST = process.env.SMTP_HOST || 'smtp.hbl.in';
const SMTP_PORT = parseInt(process.env.SMTP_PORT || '587', 10);
const FROM_EMAIL = process.env.FROM_EMAIL || `"HBL Assessment Portal" <${EMAIL_USER}>`;

// Nodemailer Transporter instance
let transporter = null;
try {
  transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: {
      user: EMAIL_USER,
      pass: EMAIL_PASS,
    },
    tls: {
      rejectUnauthorized: false,
    },
    connectionTimeout: 10000,
  });
  console.log(`[Email Service] Initialized SMTP Transporter -> ${SMTP_HOST}:${SMTP_PORT} (${EMAIL_USER})`);
} catch (err) {
  console.error('[Email Service] Failed to initialize SMTP transporter:', err.message);
}

// In-Memory Background Email Queue Service (Matching WFMS 1:1)
const emailQueue = [];
let isProcessingQueue = false;

const processEmailQueue = async () => {
  if (isProcessingQueue || emailQueue.length === 0) return;
  isProcessingQueue = true;

  while (emailQueue.length > 0) {
    const job = emailQueue.shift();
    let success = false;
    let attempts = 0;
    const maxAttempts = 3;

    while (!success && attempts < maxAttempts) {
      attempts++;
      try {
        if (!transporter) {
          throw new Error('SMTP transporter is not initialized');
        }
        await transporter.sendMail(job.mailOptions);
        console.log(`[Email Queue Worker] 📧 Email successfully dispatched to ${job.mailOptions.to} (Attempt ${attempts})`);
        success = true;
      } catch (err) {
        console.warn(`[Email Queue Worker] ⚠️ Attempt ${attempts}/${maxAttempts} failed for ${job.mailOptions.to}: ${err.message}`);
        if (attempts < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 2000 * attempts));
        } else {
          console.error(`[Email Queue Worker] ❌ Email delivery failed permanently for ${job.mailOptions.to}. Fallback Link: ${job.fallbackLink || 'N/A'}`);
        }
      }
    }
  }

  isProcessingQueue = false;
};

// Enqueue email job into background queue service
const enqueueEmail = (mailOptions, fallbackLink = null) => {
  emailQueue.push({ mailOptions, fallbackLink });
  console.log(`[Email Queue Service] 📥 Job enqueued for ${mailOptions.to}. Current queue size: ${emailQueue.length}`);
  setImmediate(processEmailQueue);
};

/**
 * Sends a password reset email via the Background Email Queue Service
 */
async function sendPasswordResetEmail({ to, employeeName, resetToken, origin }) {
  const appOrigin = origin || process.env.APP_URL || 'http://localhost:4200';
  const resetLink = `${appOrigin}/login?token=${encodeURIComponent(resetToken)}`;

  const subject = 'Password Reset Request - HBL Assessment Portal';
  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background: #f8fafc; margin: 0; padding: 24px; color: #1e293b; }
        .container { max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); }
        .header { background: #1e3a8a; padding: 24px; text-align: center; }
        .header h1 { color: #ffffff; margin: 0; font-size: 20px; font-weight: 700; letter-spacing: 0.5px; }
        .body { padding: 32px 24px; }
        .greeting { font-size: 16px; font-weight: 600; margin-bottom: 16px; color: #0f172a; }
        .btn { display: inline-block; background: #2563eb; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 15px; margin: 20px 0; }
        .token-box { background: #f1f5f9; border: 1px dashed #cbd5e1; border-radius: 6px; padding: 12px; font-family: monospace; font-size: 16px; font-weight: 700; color: #0f172a; text-align: center; margin: 16px 0; }
        .footer { background: #f8fafc; padding: 16px 24px; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; text-align: center; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <h1>HBL ASSESSMENT PORTAL</h1>
        </div>
        <div class="body">
          <div class="greeting">Hello ${employeeName || 'Colleague'},</div>
          <p>We received a request to reset your password for the HBL Employee Assessment Portal.</p>
          <p>Click the button below to choose a new password. This link is valid for <strong>1 hour</strong>:</p>
          <div style="text-align: center;">
            <a href="${resetLink}" class="btn" target="_blank">Reset My Password</a>
          </div>
          <p style="font-size: 13px; color: #64748b;">Or paste this link into your browser:</p>
          <div style="word-break: break-all; font-size: 12px; color: #2563eb;">${resetLink}</div>
          <div style="margin-top: 24px;">
            <p style="font-size: 13px; color: #64748b; margin-bottom: 4px;">Alternatively, enter this Reset Code directly on the portal:</p>
            <div class="token-box">${resetToken}</div>
          </div>
          <p style="font-size: 12px; color: #94a3b8; margin-top: 24px;">If you did not request this reset, you can safely ignore this email. Your current password remains secure.</p>
        </div>
        <div class="footer">
          © HBL Power Systems Ltd. • Automated Notification System
        </div>
      </div>
    </body>
    </html>
  `;

  const mailOptions = {
    from: FROM_EMAIL,
    to,
    subject,
    html,
  };

  enqueueEmail(mailOptions, resetLink);

  console.log(`\n=============================================================`);
  console.log(`📧 [PASSWORD RESET ENQUEUED] For ${to} (${employeeName})`);
  console.log(`👉 Reset Link: ${resetLink}`);
  console.log(`👉 Reset Token: ${resetToken}`);
  console.log(`=============================================================\n`);

  return { success: true, queued: true, resetLink, resetToken };
}

module.exports = { sendPasswordResetEmail, enqueueEmail };
