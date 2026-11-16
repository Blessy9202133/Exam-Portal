const nodemailer = require('nodemailer');

const getMailConfig = () => {
  const emailUser = (process.env.EMAIL_USERNAME || process.env.SMTP_USER || '').trim();
  const emailPass = process.env.EMAIL_PASSWORD || process.env.SMTP_PASS || '';
  const smtpHost = (process.env.SMTP_HOST || 'smtp.hbl.in').trim();
  const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10);
  const fromEmail = process.env.FROM_EMAIL || `"HBL Assessment Portal" <${emailUser}>`;
  return { emailUser, emailPass, smtpHost, smtpPort, fromEmail };
};

let cachedConfigKey = null;
let transporter = null;

const getTransporter = () => {
  const cfg = getMailConfig();
  if (!cfg.emailUser || !cfg.emailPass) {
    throw new Error('SMTP credentials (EMAIL_USERNAME / EMAIL_PASSWORD) are not configured in backend/.env');
  }

  const configKey = `${cfg.smtpHost}:${cfg.smtpPort}:${cfg.emailUser}:${cfg.emailPass}`;
  if (transporter && cachedConfigKey === configKey) {
    return transporter;
  }

  transporter = nodemailer.createTransport({
    host: cfg.smtpHost,
    port: cfg.smtpPort,
    secure: cfg.smtpPort === 465,
    auth: {
      user: cfg.emailUser,
      pass: cfg.emailPass,
    },
    tls: {
      rejectUnauthorized: false,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
  cachedConfigKey = configKey;
  console.log(`[Email Service] Initialized SMTP Transporter -> ${cfg.smtpHost}:${cfg.smtpPort} (${cfg.emailUser})`);
  return transporter;
};

// In-Memory Background Email Queue Service (Matching WFMS architecture)
const emailQueue = [];
let isProcessingQueue = false;

const isPermanentSmtpFailure = (err) => {
  const code = err?.code;
  const responseCode = err?.responseCode;
  return (
    code === 'EAUTH' ||
    responseCode === 535 ||
    responseCode === 530 ||
    responseCode === 550 ||
    responseCode === 553
  );
};

const processEmailQueue = async () => {
  if (isProcessingQueue || emailQueue.length === 0) return;
  isProcessingQueue = true;

  try {
    while (emailQueue.length > 0) {
      const job = emailQueue.shift();
      let success = false;
      let attempts = 0;
      const maxAttempts = 3;
      let lastError = null;

      while (!success && attempts < maxAttempts) {
        attempts++;
        try {
          const activeTransporter = getTransporter();
          const info = await activeTransporter.sendMail(job.mailOptions);
          console.log(
            `[Email Queue Worker] Email successfully dispatched to ${job.mailOptions.to} (Attempt ${attempts}, MessageId: ${info.messageId})`
          );
          success = true;
          job.resolve(info);
        } catch (err) {
          lastError = err;
          console.warn(
            `[Email Queue Worker] Attempt ${attempts}/${maxAttempts} failed for ${job.mailOptions.to}: ${err.message}`
          );

          if (isPermanentSmtpFailure(err) || attempts >= maxAttempts) {
            console.error(
              `[Email Queue Worker] Email delivery failed for ${job.mailOptions.to}: ${err.message}`
            );
            break;
          }

          await new Promise((resolve) => setTimeout(resolve, 2000 * attempts));
        }
      }

      if (!success) {
        job.reject(lastError || new Error('Email delivery failed'));
      }
    }
  } finally {
    isProcessingQueue = false;
    if (emailQueue.length > 0) {
      setImmediate(processEmailQueue);
    }
  }
};

// Enqueue email job and await worker completion
const enqueueEmailAndWait = (mailOptions, fallbackLink = null) => {
  return new Promise((resolve, reject) => {
    emailQueue.push({ mailOptions, fallbackLink, resolve, reject });
    console.log(
      `[Email Queue Service] Job enqueued for ${mailOptions.to}. Current queue size: ${emailQueue.length}`
    );
    setImmediate(processEmailQueue);
  });
};

// Fire-and-forget enqueue helper
const enqueueEmail = (mailOptions, fallbackLink = null) => {
  enqueueEmailAndWait(mailOptions, fallbackLink).catch((err) => {
    console.error(`[Email Queue Service] Background job failed for ${mailOptions.to}:`, err.message);
  });
};

/**
 * Sends a password reset email via the Background Email Queue Service
 */
async function sendPasswordResetEmail({ to, employeeName, resetToken, origin }) {
  const { fromEmail } = getMailConfig();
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
    from: fromEmail,
    to,
    subject,
    html,
  };

  console.log(`[Email Service] Dispatching password reset email to ${to} (${employeeName || 'Employee'})`);
  const info = await enqueueEmailAndWait(mailOptions, resetLink);

  return { success: true, queued: true, messageId: info.messageId };
}

module.exports = { sendPasswordResetEmail, enqueueEmail, enqueueEmailAndWait, getMailConfig };
