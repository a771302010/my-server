'use strict';

const DEFAULT_REPORT_EMAIL = 'sanad.app.yemen@gmail.com';
const DEFAULT_REPORT_INTERVAL_HOURS = 24;
const MS_PER_HOUR = 60 * 60 * 1000;
const DEFAULT_REPORT_INTERVAL_MS = DEFAULT_REPORT_INTERVAL_HOURS * MS_PER_HOUR;
const DEFAULT_SMTP_PORT = 465;
const SUBMISSION_PORT = 587;

function parsePort(rawPort, fallback = DEFAULT_SMTP_PORT) {
  const num = Number(rawPort);
  if (Number.isInteger(num) && num > 0 && num <= 65535) {
    return num;
  }
  return fallback;
}

function parseBoolean(rawValue, fallback = true) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return fallback;
  }
  const normalized = String(rawValue).trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function parseIntervalMs(rawHours) {
  const hours = Number(rawHours);
  if (Number.isFinite(hours) && hours > 0) {
    return Math.round(hours * MS_PER_HOUR);
  }
  return DEFAULT_REPORT_INTERVAL_MS;
}

function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

function getReportsConfig(env = process.env) {
  const sourceEnv = env && typeof env === 'object' ? env : process.env;

  const rawRecipient = String(
    sourceEnv.REPORT_EMAIL ||
      sourceEnv.ADMIN_REPORT_EMAIL ||
      DEFAULT_REPORT_EMAIL
  ).trim();

  const recipient = isValidEmail(rawRecipient) ? rawRecipient : DEFAULT_REPORT_EMAIL;

  const intervalMs = parseIntervalMs(
    sourceEnv.REPORT_INTERVAL_HOURS ?? DEFAULT_REPORT_INTERVAL_HOURS
  );

  const smtpHost = String(sourceEnv.SMTP_HOST || '').trim();
  const smtpUser = String(sourceEnv.SMTP_USER || '').trim();
  const smtpPass = String(sourceEnv.SMTP_PASS || '').trim();

  const rawFrom = String(sourceEnv.SMTP_FROM || smtpUser || recipient).trim();
  const smtpFrom = isValidEmail(rawFrom) ? rawFrom : recipient;

  const smtpPort = parsePort(sourceEnv.SMTP_PORT, DEFAULT_SMTP_PORT);
  const defaultSecure = smtpPort === SUBMISSION_PORT ? false : true;
  const smtpSecure = parseBoolean(sourceEnv.SMTP_SECURE, defaultSecure);

  return {
    recipient,
    intervalMs,
    includeSubscribers: parseBoolean(sourceEnv.REPORT_INCLUDE_SUBSCRIBERS, true),
    includeIssuedCodes: parseBoolean(sourceEnv.REPORT_INCLUDE_ISSUED_CODES, true),
    includeErrors: parseBoolean(sourceEnv.REPORT_INCLUDE_ERRORS, true),
    includeAuditLog: parseBoolean(sourceEnv.REPORT_INCLUDE_AUDIT_LOG, true),
    smtp: {
      enabled: Boolean(smtpHost && smtpFrom),
      authConfigured: Boolean(smtpUser && smtpPass),
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      user: smtpUser,
      pass: smtpPass,
      from: smtpFrom
    }
  };
}

module.exports = {
  DEFAULT_REPORT_EMAIL,
  DEFAULT_REPORT_INTERVAL_MS,
  getReportsConfig
};
