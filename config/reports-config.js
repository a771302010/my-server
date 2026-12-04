'use strict';

const DEFAULT_REPORT_EMAIL = 'sanad.app.yemen@gmail.com';
const DEFAULT_REPORT_INTERVAL_HOURS = 24;
const MS_PER_MINUTE = 60 * 1000;
const MS_PER_HOUR = 60 * MS_PER_MINUTE;
const DEFAULT_REPORT_INTERVAL_MS = DEFAULT_REPORT_INTERVAL_HOURS * MS_PER_HOUR;
const DEFAULT_SMTP_PORT = 465;
const SUBMISSION_PORT = 587;
const DEFAULT_SMTP_TIMEOUT_MS = 15000;

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function parsePort(rawPort, fallback = DEFAULT_SMTP_PORT) {
  const cleaned = toAsciiDigits(rawPort).trim();
  const num = Number(cleaned);
  if (Number.isInteger(num) && num > 0 && num <= 65535) {
    return num;
  }
  return fallback;
}

function parseBoolean(rawValue, fallback = true) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return fallback;
  }
  const normalized = toAsciiDigits(rawValue).trim().toLowerCase();
  if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
  if (['false', '0', 'no', 'off'].includes(normalized)) return false;
  return fallback;
}

function isValidEmail(email) {
  const clean = toAsciiDigits(email).trim();
  if (!clean || clean.length > 254 || clean.includes('..')) return false;
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(clean);
}

function extractEmailAddress(rawValue) {
  const str = String(rawValue || '').trim();
  const angleMatch = str.match(/<([^<>]+)>/);
  const candidate = angleMatch ? angleMatch[1].trim() : str;
  return isValidEmail(candidate) ? candidate : '';
}

function parseRecipientsList(sourceEnv) {
  const rawCombined = [
    sourceEnv.REPORT_EMAILS,
    sourceEnv.REPORT_EMAIL,
    sourceEnv.ADMIN_REPORT_EMAIL
  ]
    .filter((v) => v !== undefined && v !== null && String(v).trim() !== '')
    .join(',');

  const entries = rawCombined
    .split(/[;,]+/)
    .map((item) => extractEmailAddress(item))
    .filter(Boolean);

  const unique = [];
  const seen = new Set();

  for (const addr of entries) {
    const key = addr.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(addr);
    }
  }

  return unique.length > 0 ? unique : [DEFAULT_REPORT_EMAIL];
}

function parseIntervalMs(sourceEnv) {
  const rawMinutes = sourceEnv.REPORT_INTERVAL_MINUTES;
  if (rawMinutes !== undefined && rawMinutes !== null && String(rawMinutes).trim() !== '') {
    const mins = Number(toAsciiDigits(rawMinutes).trim());
    if (Number.isFinite(mins) && mins > 0) {
      return Math.round(mins * MS_PER_MINUTE);
    }
  }

  const rawHours = sourceEnv.REPORT_INTERVAL_HOURS;
  if (rawHours !== undefined && rawHours !== null && String(rawHours).trim() !== '') {
    const hours = Number(toAsciiDigits(rawHours).trim());
    if (Number.isFinite(hours) && hours > 0) {
      return Math.round(hours * MS_PER_HOUR);
    }
  }

  return DEFAULT_REPORT_INTERVAL_MS;
}

function parseTimeoutMs(rawTimeout, fallback = DEFAULT_SMTP_TIMEOUT_MS) {
  const val = Number(toAsciiDigits(rawTimeout).trim());
  if (Number.isFinite(val) && val >= 1000 && val <= 120000) {
    return Math.round(val);
  }
  return fallback;
}

function getReportsConfig(env = process.env) {
  const sourceEnv = env && typeof env === 'object' ? env : process.env;

  const recipients = parseRecipientsList(sourceEnv);
  const recipient = recipients[0] || DEFAULT_REPORT_EMAIL;
  const intervalMs = parseIntervalMs(sourceEnv);
  const intervalMinutes = Math.max(1, Math.round(intervalMs / MS_PER_MINUTE));

  const smtpHost = String(sourceEnv.SMTP_HOST || '').trim();
  const smtpUser = String(sourceEnv.SMTP_USER || '').trim();
  const smtpPass = String(sourceEnv.SMTP_PASS || '').trim();

  const rawFrom = String(sourceEnv.SMTP_FROM || '').trim();
  const validFromAddr = extractEmailAddress(rawFrom) || extractEmailAddress(smtpUser) || recipient;
  const smtpFrom = rawFrom && extractEmailAddress(rawFrom) ? rawFrom : validFromAddr;

  const smtpPort = parsePort(sourceEnv.SMTP_PORT, DEFAULT_SMTP_PORT);
  const defaultSecure = smtpPort === SUBMISSION_PORT ? false : true;
  const smtpSecure = parseBoolean(sourceEnv.SMTP_SECURE, defaultSecure);
  const timeoutMs = parseTimeoutMs(sourceEnv.SMTP_TIMEOUT_MS, DEFAULT_SMTP_TIMEOUT_MS);

  const enabled = Boolean(smtpHost && smtpFrom);
  const authConfigured = Boolean(smtpUser && smtpPass);

  return {
    recipient,
    recipients,
    intervalMs,
    intervalMinutes,
    includeSubscribers: parseBoolean(sourceEnv.REPORT_INCLUDE_SUBSCRIBERS, true),
    includeIssuedCodes: parseBoolean(sourceEnv.REPORT_INCLUDE_ISSUED_CODES, true),
    includeErrors: parseBoolean(sourceEnv.REPORT_INCLUDE_ERRORS, true),
    includeAuditLog: parseBoolean(sourceEnv.REPORT_INCLUDE_AUDIT_LOG, true),
    smtp: {
      enabled,
      authConfigured,
      ready: enabled && authConfigured,
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      requireTls: !smtpSecure && smtpPort === SUBMISSION_PORT,
      timeoutMs,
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