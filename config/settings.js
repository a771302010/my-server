'use strict';

const path = require('path');

const DEFAULT_PORT = 3000;
const DEFAULT_ADMIN_SECRET = 'SANAD-ADMIN-2026';
const DEFAULT_SYSTEM_NAME = 'منظومة سند للتقنية والاتصالات والأنظمة الذكية';
const DEFAULT_RELEASE_CODE = 'SND-VER-100';

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function parsePort(rawPort, fallback = DEFAULT_PORT) {
  const cleaned = toAsciiDigits(rawPort).trim();
  if (!cleaned) return fallback;
  const portNum = Number(cleaned);
  if (Number.isInteger(portNum) && portNum > 0 && portNum <= 65535) {
    return portNum;
  }
  return fallback;
}

function parseWebhookUrl(rawUrl) {
  const cleaned = String(rawUrl || '').trim();
  if (!cleaned) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return '';
  } catch (_) {
    return '';
  }
}

function resolveDir(envValue, fallbackDir, rootDir) {
  const cleaned = String(envValue || '').trim();
  if (!cleaned) return fallbackDir;
  return path.isAbsolute(cleaned) ? path.resolve(cleaned) : path.resolve(rootDir, cleaned);
}

const NODE_ENV = String(process.env.NODE_ENV || 'development').trim() || 'development';
const PORT = parsePort(process.env.PORT, DEFAULT_PORT);
const RELEASE_CODE =
  toAsciiDigits(process.env.RELEASE_CODE || '').trim() || DEFAULT_RELEASE_CODE;

const rawAdminSecret = String(process.env.ADMIN_SECRET || '').trim();
const HAS_CUSTOM_ADMIN_SECRET = Boolean(rawAdminSecret);
const ADMIN_SECRET = rawAdminSecret || DEFAULT_ADMIN_SECRET;

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = resolveDir(process.env.DATA_DIR, path.join(ROOT_DIR, 'data'), ROOT_DIR);
const STATE_FILE = resolveDir(
  process.env.STATE_FILE,
  path.join(DATA_DIR, 'sanad-state.json'),
  ROOT_DIR
);
const PUBLIC_DIR = resolveDir(process.env.PUBLIC_DIR, path.join(ROOT_DIR, 'public'), ROOT_DIR);
const ROUTES_DIR = path.join(ROOT_DIR, 'routes');
const SERVICES_DIR = path.join(ROOT_DIR, 'services');

const EMAIL_WEBHOOK_URL = parseWebhookUrl(process.env.EMAIL_WEBHOOK_URL);
const SMS_WHATSAPP_WEBHOOK_URL = parseWebhookUrl(process.env.SMS_WHATSAPP_WEBHOOK_URL);
const CALLS_GROUPS_WEBHOOK_URL = parseWebhookUrl(process.env.CALLS_GROUPS_WEBHOOK_URL);

module.exports = Object.freeze({
  NODE_ENV,
  SYSTEM_NAME: DEFAULT_SYSTEM_NAME,
  RELEASE_CODE,
  PORT,
  ADMIN_SECRET,
  HAS_CUSTOM_ADMIN_SECRET,
  ROOT_DIR,
  DATA_DIR,
  STATE_FILE,
  PUBLIC_DIR,
  ROUTES_DIR,
  SERVICES_DIR,
  EMAIL_WEBHOOK_URL,
  SMS_WHATSAPP_WEBHOOK_URL,
  CALLS_GROUPS_WEBHOOK_URL
});