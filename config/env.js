'use strict';

const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

function parsePositiveInt(rawValue, fallback, min = 1, max = Number.MAX_SAFE_INTEGER) {
  const num = Number(rawValue);
  if (Number.isFinite(num) && Number.isInteger(num) && num >= min && num <= max) {
    return num;
  }
  return fallback;
}

const config = {
  port: parsePositiveInt(process.env.PORT, 3000, 1, 65535),
  nodeEnv: String(process.env.NODE_ENV || 'development').trim() || 'development',
  version: '9.0.0',
  rootDir: ROOT_DIR,
  publicDir: process.env.PUBLIC_DIR
    ? path.resolve(ROOT_DIR, process.env.PUBLIC_DIR)
    : path.join(ROOT_DIR, 'public'),
  dataDir: path.resolve(ROOT_DIR, process.env.DATA_DIR || 'storage/data'),
  mediaDir: path.resolve(ROOT_DIR, process.env.MEDIA_DIR || 'storage/media'),
  maxUploadBytes: parsePositiveInt(
    process.env.MAX_UPLOAD_BYTES,
    DEFAULT_MAX_UPLOAD_BYTES,
    1024,
    250 * 1024 * 1024
  ),
  openaiApiKey: String(process.env.OPENAI_API_KEY || '').trim(),
  openaiModel: String(process.env.OPENAI_MODEL || 'gpt-4o-mini').trim(),
  vapidPublicKey: String(process.env.VAPID_PUBLIC_KEY || '').trim(),
  vapidPrivateKey: String(process.env.VAPID_PRIVATE_KEY || '').trim(),
  vapidSubject: String(process.env.VAPID_SUBJECT || 'mailto:sanad.app.yemen@gmail.com').trim(),
  heartbeatIntervalMs: parsePositiveInt(process.env.HEARTBEAT_INTERVAL_MS, 25000, 3000, 120000),
  presenceTtlMs: parsePositiveInt(process.env.PRESENCE_TTL_MS, 75000, 15000, 300000),
  maxBackoffMs: parsePositiveInt(process.env.MAX_BACKOFF_MS, 15000, 1000, 120000),
  maxGroupMembers: parsePositiveInt(process.env.MAX_GROUP_MEMBERS, 500, 2, 10000),
  callTimeoutMs: parsePositiveInt(process.env.CALL_TIMEOUT_MS, 45000, 5000, 300000)
};

function computeBackoffMs(attempt = 1) {
  const safeAttempt = Math.min(20, Math.max(1, Number(attempt) || 1));
  const base = Math.min(config.maxBackoffMs, 600 * Math.pow(1.65, safeAttempt - 1));
  const jitter = Math.floor(Math.random() * 250);
  return Math.min(config.maxBackoffMs, Math.round(base + jitter));
}

module.exports = { config, computeBackoffMs };