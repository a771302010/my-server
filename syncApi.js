'use strict';

const fs = require('fs');
const { config } = require('../config/env');
const { db } = require('../storage/db');
const { saveBase64Media, resolveMediaPath } = require('../storage/mediaStore');
const { runAssistant } = require('../ai/supportAgent');
const { normPeerId } = require('./wsHub');

const API_VERSION = '19.9.0';

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function resolveVersion() {
  return (config && config.version) || API_VERSION;
}

const MEDIA_MIME_MAP = {
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8'
};

function sendJson(res, statusCode, bodyObj) {
  if (res.headersSent) return;
  const payload = JSON.stringify(bodyObj);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Sanad-Api-Version': resolveVersion()
  });
  res.end(payload);
}

function readJsonBody(req, maxBytes = (config?.maxUploadBytes || 8 * 1024 * 1024) + 512 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        settled = true;
        reject(new Error('حجم الطلب كبير جداً'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(new Error('صيغة JSON غير صالحة'));
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function getSafeGroupsList() {
  if (!db || !db.state || !db.state.groups || typeof db.state.groups !== 'object') {
    return [];
  }
  return Object.values(db.state.groups).filter(Boolean);
}

async function handleApiRequest(req, res, parsedUrl) {
  if (!req || !res || !parsedUrl) return false;
  const pathname = parsedUrl.pathname || '/';
  const method = (req.method || 'GET').toUpperCase();
  const ver = resolveVersion();

  if (pathname === '/healthz' || pathname === '/api/health') {
    if (method !== 'GET' && method !== 'HEAD') {
      return sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    }
    return sendJson(res, 200, {
      ok: true,
      service: 'sanad-ai',
      version: ver,
      uptimeSec: Math.floor(process.uptime()),
      timestamp: Date.now()
    });
  }

  if (pathname === '/api/push/config') {
    if (method !== 'GET') {
      return sendJson(res, 405, { ok: false, error: 'Method Not Allowed' });
    }
    return sendJson(res, 200, {
      ok: true,
      version: ver,
      enabled: Boolean(config?.vapidPublicKey),
      publicKey: config?.vapidPublicKey || ''
    });
  }

  if (pathname === '/api/push/subscribe' && method === 'POST') {
    try {
      const body = await readJsonBody(req);
      if (body && body.subscription && typeof db?.addPushSubscription === 'function') {
        db.addPushSubscription(body.subscription);
      }
      return sendJson(res, 200, { ok: true, version: ver });
    } catch (err) {
      return sendJson(400, { ok: false, error: err?.message || 'خطأ في الاشتراك' });
    }
  }

  if (pathname === '/api/upload' && method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const saved = saveBase64Media({
        dataUrl: body?.dataUrl,
        fileName: body?.fileName,
        mimeType: body?.mimeType
      });
      return sendJson(res, 200, { ok: true, version: ver, ...saved });
    } catch (err) {
      return sendJson(400, { ok: false, error: err?.message || 'فشل رفع الملف' });
    }
  }

  if (pathname.startsWith('/api/media/') && method === 'GET') {
    try {
      const rawParam = pathname.slice('/api/media/'.length);
      const fileParam = decodeURIComponent(rawParam);
      if (!fileParam || fileParam.includes('\0')) {
        return sendJson(res, 400, { ok: false, error: 'اسم الملف غير صالح' });
      }
      const fullPath = resolveMediaPath(fileParam);
      if (!fullPath || !fs.existsSync(fullPath)) {
        return sendJson(res, 404, { ok: false, error: 'الملف غير موجود' });
      }
      const stat = fs.statSync(fullPath);
      if (!stat.isFile()) {
        return sendJson(res, 404, { ok: false, error: 'الملف غير موجود' });
      }
      const ext = (fullPath.split('.').pop() || '').toLowerCase();
      if (!res.headersSent) {
        res.writeHead(200, {
          'Content-Type': MEDIA_MIME_MAP[ext] || 'application/octet-stream',
          'Content-Length': stat.size,
          'Cache-Control': 'public, max-age=86400'
        });
      }
      fs.createReadStream(fullPath).pipe(res);
      return true;
    } catch (err) {
      return sendJson(400, { ok: false, error: err?.message || 'تعذر قراءة الملف' });
    }
  }

  if (pathname === '/api/ai/assistant' && method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const result = await runAssistant(body || {});
      return sendJson(res, 200, result);
    } catch (err) {
      return sendJson(400, { ok: false, error: err?.message || 'تعذر تشغيل المساعد' });
    }
  }

  if (pathname === '/api/sync' && method === 'GET') {
    try {
      const peerId = normPeerId(toAsciiDigits(parsedUrl.searchParams.get('peerId') || ''));
      const groupId = toAsciiDigits(parsedUrl.searchParams.get('groupId') || '').trim();
      const since = Number(toAsciiDigits(parsedUrl.searchParams.get('since') || '0')) || 0;
      if (peerId && typeof db?.updatePresence === 'function') {
        db.updatePresence(peerId, true);
      }
      const messages =
        typeof db?.queryMessages === 'function'
          ? db.queryMessages({ peerId, groupId, since, limit: 250 })
          : [];
      const presence = typeof db?.getPresenceMap === 'function' ? db.getPresenceMap() : {};
      return sendJson(res, 200, {
        ok: true,
        serverTime: Date.now(),
        version: ver,
        messages,
        groups: getSafeGroupsList(),
        presence
      });
    } catch (err) {
      return sendJson(500, { ok: false, error: err?.message || 'خطأ في المزامنة' });
    }
  }

  if (pathname === '/api/sync' && method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const peerId = normPeerId(toAsciiDigits(body?.peerId || body?.account?.id || ''));
      if (peerId) {
        if (typeof db?.upsertUser === 'function') {
          db.upsertUser({
            id: peerId,
            name: body?.account?.name || peerId,
            phone: toAsciiDigits(body?.account?.phone || peerId),
            role: body?.account?.role || 'مستخدم'
          });
        }
        if (typeof db?.updatePresence === 'function') {
          db.updatePresence(peerId, true, body?.account?.name || peerId);
        }
      }

      if (Array.isArray(body?.messages) && typeof db?.saveMessage === 'function') {
        for (const m of body.messages) {
          if (m && m.id) {
            db.saveMessage({
              ...m,
              from: normPeerId(toAsciiDigits(m.from)) || peerId,
              to: normPeerId(toAsciiDigits(m.to))
            });
          }
        }
      }

      if (Array.isArray(body?.groups) && typeof db?.upsertGroup === 'function') {
        for (const g of body.groups) {
          if (g && g.id) {
            db.upsertGroup(g);
          }
        }
      }

      const since = Number(toAsciiDigits(body?.since || '0')) || 0;
      const filterPeerId = body?.filterPeerId
        ? normPeerId(toAsciiDigits(body.filterPeerId))
        : '';
      const filterGroupId = toAsciiDigits(body?.filterGroupId || '').trim();
      const messages =
        typeof db?.queryMessages === 'function'
          ? db.queryMessages({ peerId: filterPeerId, groupId: filterGroupId, since, limit: 250 })
          : [];
      const presence = typeof db?.getPresenceMap === 'function' ? db.getPresenceMap() : {};

      return sendJson(res, 200, {
        ok: true,
        serverTime: Date.now(),
        version: ver,
        messages,
        groups: getSafeGroupsList(),
        presence
      });
    } catch (err) {
      return sendJson(400, { ok: false, error: err?.message || 'فشل مزامنة البيانات' });
    }
  }

  return false;
}

module.exports = { handleApiRequest };