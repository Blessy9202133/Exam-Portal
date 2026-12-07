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

// In-Memory Background Email Queue Service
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
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
      <div style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
        <div style="background-color: #1e3a8a; padding: 24px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 700; letter-spacing: 0.5px;">HBL ASSESSMENT PORTAL</h1>
        </div>
        <div style="padding: 32px 24px;">
          <div style="font-size: 16px; font-weight: 600; margin-bottom: 16px; color: #0f172a;">Hello ${employeeName || 'Colleague'},</div>
          <p style="font-size: 15px; line-height: 1.5; color: #334155; margin-bottom: 12px;">We received a request to reset your password for the HBL Employee Assessment Portal.</p>
          <p style="font-size: 15px; line-height: 1.5; color: #334155; margin-bottom: 24px;">Click the button below to choose a new password. This link is valid for <strong>1 hour</strong>:</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${resetLink}" target="_blank" style="display: inline-block; background-color: #2563eb; color: #ffffff !important; text-decoration: none; padding: 12px 30px; border-radius: 8px; font-weight: 700; font-size: 15px;">Reset My Password</a>
          </div>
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

/**
 * Queues an email notifying an employee that their exam link (or re-attempt) has been enabled.
 */
function sendExamEnabledEmail({ to, employeeName, employeeId, department, origin, isReattempt = false, reason = '' }) {
  if (!to || !String(to).includes('@')) return;
  const { fromEmail } = getMailConfig();
  const appOrigin = (process.env.APP_URL || origin || 'http://localhost:4200').replace(/\/$/, '');
  const portalLink = `${appOrigin}/login`;

  const subject = isReattempt
    ? `Exam Re-attempt Authorized (${department || 'Assessment'}) - HBL Assessment Portal`
    : `Exam Link Activated (${department || 'Assessment'}) - HBL Assessment Portal`;

  const headline = isReattempt
    ? `A re-attempt for your <strong>${department || ''}</strong> online assessment has been authorized by your Reporting Manager / Administrator.`
    : `Your online assessment link for <strong>${department || ''}</strong> has been enabled by your Reporting Manager / Administrator (<strong>1 attempt</strong> available).`;

  const reasonBlock = isReattempt && reason
    ? `<p style="font-size: 14px; color: #475569; margin-bottom: 16px;"><strong>Reason:</strong> ${reason}</p>`
    : '';

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
      <div style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
        <div style="background-color: #1e3a8a; padding: 24px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 700; letter-spacing: 0.5px;">HBL ASSESSMENT PORTAL</h1>
        </div>
        <div style="padding: 32px 24px;">
          <div style="font-size: 16px; font-weight: 600; margin-bottom: 16px; color: #0f172a;">Hello ${employeeName || 'Colleague'} (${employeeId || ''}),</div>
          <p style="font-size: 15px; line-height: 1.5; color: #334155; margin-bottom: 16px;">${headline}</p>
          ${reasonBlock}
          <p style="font-size: 14px; line-height: 1.5; color: #475569; margin-bottom: 24px;">Click the button below to sign in and begin your assessment:</p>
          <div style="text-align: center; margin: 28px 0;">
            <a href="${portalLink}" target="_blank" style="display: inline-block; background-color: #16a34a; color: #ffffff !important; text-decoration: none; padding: 12px 30px; border-radius: 8px; font-weight: 700; font-size: 15px;">Open Assessment Portal</a>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;

  enqueueEmail({ from: fromEmail, to, subject, html }, portalLink);
}

/**
 * Sends a one-time summary email to a Reporting Manager when reportees complete 3 months
 * and become eligible for Phase II or Phase III.
 */
function sendNextPhaseDueEmail({ to, managerName, employees = [] }) {
  if (!to || !String(to).includes('@') || employees.length === 0) return;
  const { fromEmail } = getMailConfig();
  const appOrigin = (process.env.APP_URL || 'http://localhost:4200').replace(/\/$/, '');
  const adminLink = `${appOrigin}/admin`;

  const subject = `Next Phase Exam Eligibility (${employees.length} Team Member${employees.length > 1 ? 's' : ''}) - HBL Assessment Portal`;

  const rowsHtml = employees
    .map(
      (e) => `
        <tr>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; font-weight: 600;">${e.employeeName} (${e.employeeId})</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0;">${e.department}</td>
          <td style="padding: 8px 10px; border-bottom: 1px solid #e2e8f0; color: #1d4ed8; font-weight: 700;">${e.nextPhaseLabel}</td>
        </tr>
      `
    )
    .join('');

  const html = `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 24px; color: #1e293b;">
      <div style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05);">
        <div style="background-color: #1e3a8a; padding: 24px; text-align: center;">
          <h1 style="color: #ffffff; margin: 0; font-size: 20px; font-weight: 700;">HBL ASSESSMENT PORTAL</h1>
        </div>
        <div style="padding: 28px 24px;">
          <div style="font-size: 16px; font-weight: 600; margin-bottom: 12px; color: #0f172a;">Hello ${managerName || 'Reporting Manager'},</div>
          <p style="font-size: 14px; line-height: 1.5; color: #334155; margin-bottom: 18px;">
            The following team member(s) have completed <strong>3 months</strong> since their previous assessment and are now eligible for their next phase exam:
          </p>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; margin-bottom: 22px;">
            <thead>
              <tr style="background-color: #f1f5f9; text-align: left;">
                <th style="padding: 8px 10px; border-bottom: 2px solid #cbd5e1;">Employee</th>
                <th style="padding: 8px 10px; border-bottom: 2px solid #cbd5e1;">Department</th>
                <th style="padding: 8px 10px; border-bottom: 2px solid #cbd5e1;">Eligible For</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <div style="text-align: center; margin: 24px 0;">
            <a href="${adminLink}" target="_blank" style="display: inline-block; background-color: #2563eb; color: #ffffff !important; text-decoration: none; padding: 12px 28px; border-radius: 8px; font-weight: 700; font-size: 14px;">Open Reporting Manager Portal</a>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;

  enqueueEmail({ from: fromEmail, to, subject, html }, adminLink);
}

module.exports = {
  sendPasswordResetEmail,
  sendExamEnabledEmail,
  sendNextPhaseDueEmail,
  enqueueEmail,
  enqueueEmailAndWait,
  getMailConfig,
};
