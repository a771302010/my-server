'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

let envConfig = {};
try {
  const loaded = require('../config/env');
  envConfig = loaded && loaded.config ? loaded.config : loaded || {};
} catch (_) {
  envConfig = {};
}

const DEFAULT_MEDIA_DIR = path.resolve(process.cwd(), 'data', 'media');
const DEFAULT_MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

function getMediaDir() {
  const rawDir = envConfig.mediaDir || process.env.SANAD_MEDIA_DIR || DEFAULT_MEDIA_DIR;
  return path.resolve(String(rawDir));
}

function getMaxUploadBytes() {
  const rawMax = Number(envConfig.maxUploadBytes || process.env.SANAD_MAX_UPLOAD_BYTES);
  return Number.isFinite(rawMax) && rawMax > 0 ? rawMax : DEFAULT_MAX_UPLOAD_BYTES;
}

const MIME_EXT = Object.freeze({
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/mp4': '.m4a',
  'audio/wav': '.wav',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'application/pdf': '.pdf',
  'text/plain': '.txt'
});

function sanitizeName(name = 'file') {
  return (
    String(name || 'file')
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .slice(0, 80) || 'file'
  );
}

function sanitizeExtension(rawExt, resolvedMime) {
  const cleanedExt = String(rawExt || '')
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '');
  if (/^\.[a-z0-9]{1,8}$/.test(cleanedExt)) {
    return cleanedExt;
  }
  return MIME_EXT[resolvedMime] || '.bin';
}

function saveBase64Media({ dataUrl, fileName = 'attachment', mimeType = 'application/octet-stream' } = {}) {
  if (!dataUrl || typeof dataUrl !== 'string') {
    throw new Error('بيانات الملف غير صالحة');
  }
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  const resolvedMime = String((match && match[1]) || mimeType || 'application/octet-stream').trim();
  const base64Payload = (match ? match[2] : dataUrl).replace(/\s+/g, '');
  const buffer = Buffer.from(base64Payload, 'base64');

  if (!buffer.length) {
    throw new Error('الملف فارغ');
  }
  const maxBytes = getMaxUploadBytes();
  if (buffer.length > maxBytes) {
    throw new Error('حجم الملف يتجاوز الحد المسموح');
  }

  const mediaDir = getMediaDir();
  fs.mkdirSync(mediaDir, { recursive: true });

  const ext = sanitizeExtension(path.extname(String(fileName || '')), resolvedMime);
  const id = crypto.randomBytes(10).toString('hex');
  const safeBase = sanitizeName(path.basename(String(fileName || 'attachment'), path.extname(String(fileName || ''))));
  const diskName = `${Date.now()}-${id}-${safeBase}${ext}`;
  const fullPath = path.resolve(mediaDir, diskName);

  if (!fullPath.startsWith(mediaDir + path.sep)) {
    throw new Error('مسار حفظ الملف غير مسموح');
  }

  fs.writeFileSync(fullPath, buffer);

  return {
    id,
    diskName,
    mediaUrl: `/api/media/${encodeURIComponent(diskName)}`,
    mediaName: sanitizeName(fileName),
    mediaType: resolvedMime,
    mediaSize: buffer.length
  };
}

function resolveMediaPath(diskName) {
  const rawName = String(diskName || '').trim();
  if (!rawName || rawName.includes('..') || rawName.includes('/') || rawName.includes('\\')) {
    return null;
  }
  const clean = path.basename(rawName);
  if (!clean) return null;

  const mediaDir = getMediaDir();
  const full = path.resolve(mediaDir, clean);
  if (!full.startsWith(mediaDir + path.sep)) {
    return null;
  }
  if (!fs.existsSync(full)) {
    return null;
  }
  return full;
}

module.exports = { saveBase64Media, resolveMediaPath };