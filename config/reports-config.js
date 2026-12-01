'use strict';

const DEFAULT_REPORT_EMAIL = 'sanad.app.yemen@gmail.com';
const DEFAULT_REPORT_INTERVAL_MS = 24 * 60 * 60 * 1000;

function getReportsConfig(env = process.env) {
  const recipient = String(
    env.REPORT_EMAIL ||
    env.ADMIN_REPORT_EMAIL ||
    DEFAULT_REPORT_EMAIL
  ).trim() || DEFAULT_REPORT_EMAIL;

  const intervalHours = Number(env.REPORT_INTERVAL_HOURS || 24);
  const intervalMs = Number.isFinite(intervalHours) && intervalHours > 0
    ? Math.round(intervalHours * 60 * 60 * 1000)
    : DEFAULT_REPORT_INTERVAL_MS;

  return {
    recipient,
    intervalMs,
    includeSubscribers: true,
    includeIssuedCodes: true,
    includeErrors: true,
    includeAuditLog: true,
    smtp: {
      host: String(env.SMTP_HOST || '').trim(),
      port: Number(env.SMTP_PORT || 465),
      secure: String(env.SMTP_SECURE || 'true') === 'true',
      user: String(env.SMTP_USER || '').trim(),
      pass: String(env.SMTP_PASS || '').trim(),
      from: String(env.SMTP_FROM || env.SMTP_USER || recipient).trim()
    }
  };
}

module.exports = {
  DEFAULT_REPORT_EMAIL,
  DEFAULT_REPORT_INTERVAL_MS,
  getReportsConfig
};
