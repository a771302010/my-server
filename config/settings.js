'use strict';

const path = require('path');

const DEFAULT_PORT = 3000;
const DEFAULT_ADMIN_SECRET = 'SANAD-ADMIN-2026';

function parsePort(rawPort, fallback = DEFAULT_PORT) {
  const portNum = Number(rawPort);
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
      return cleaned;
    }
    return '';
  } catch (_) {
    return '';
  }
}

const PORT = parsePort(process.env.PORT, DEFAULT_PORT);
const ADMIN_SECRET = String(process.env.ADMIN_SECRET || DEFAULT_ADMIN_SECRET).trim();
const HAS_CUSTOM_ADMIN_SECRET = Boolean(
  process.env.ADMIN_SECRET && String(process.env.ADMIN_SECRET).trim()
);

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const STATE_FILE = path.join(DATA_DIR, 'sanad-state.json');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const ROUTES_DIR = path.join(ROOT_DIR, 'routes');
const SERVICES_DIR = path.join(ROOT_DIR, 'services');

const EMAIL_WEBHOOK_URL = parseWebhookUrl(process.env.EMAIL_WEBHOOK_URL);
const SMS_WHATSAPP_WEBHOOK_URL = parseWebhookUrl(process.env.SMS_WHATSAPP_WEBHOOK_URL);
const CALLS_GROUPS_WEBHOOK_URL = parseWebhookUrl(process.env.CALLS_GROUPS_WEBHOOK_URL);

module.exports = Object.freeze({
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
