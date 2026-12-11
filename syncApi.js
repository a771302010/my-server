'use strict';
const fs = require('fs');
);
const crypto = require('crconst path = require('path
'ypto');
const { config } = require('../config/env');
const { db } = require('../storage/db');
stant } = require('../ai/supportAgent');
const { normPeerId } = require('./wsHuconst { saveBase64Media, resolveMediaPath } = require('../storage/mediaStore');
const { runAss
ib');

const API_VERSION = '20.0.0';
const OTP_TTL_MS = 5 * 60 * 1000;

// مخزن احتياطي خفيف للعمليات والمردودات عند عدم توفر دالة مخصصة في db
const fallbackLedger = [];
const otpSessionStore = new Map();

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.ch
arCodeAt(0) - 1776));
}

function resolveVersion() {
  return (config && config.version) || API_VERSION;
}

const MEDIA_MIME_MAP = {
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
arset=utf-8'
};

fu  wav: 'audio/wav',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8',
  json: 'application/json; c
hnction sendJson(res, statusCode, bodyObj) {
  if (!res || res.headersSent) return false;
  const payload = JSON.stringify(bodyObj);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
 const chunks = [];
    let settled = false    'X-Sanad-Api-Version': resolveVersion()
  });
  res.end(payload);
  return true;
}

function readJsonBody(req, maxBytes = (config?.maxUploadBytes || 8 * 1024 * 1024) + 512 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
  
 ;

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
 return;
      settled = t      if (settled) return;
      settled = true;
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (_) {
        reject(new Error('صيغة JSON غير صالحة'));
      }
    });

    req.on('error', (err) => {
      if (settled
)rue;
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

function generate88CardNumber(tier = 'POP') {
  const prefixMap = {
    POP: '881',
    BET: '882',
edger({ cardNu    T3: '888',
    VIP: '8888'
  };
  const prefix = prefixMap[String(tier || 'POP').toUpperCase()] || '881';
  const needed = Math.max(1, 8 - prefix.length);
  let suffix = '';
  for (let i = 0; i < needed; i += 1) {
    suffix += String(crypto.randomInt(0, 10));
  }
  return `${prefix}${suffix}`.slice(0, 8);
}

function listBusiness
Lmber = '', limit = 100 } = {}) {
  const cleanCard = toAsciiDigits(cardNumber).replace(/\D/g, '');
  let items = [];
  if (typeof db?.queryBusinessOperations === 'function') {
    items = db.queryBusinessOperations({ cardNumber: cleanCard, limit });
  } else {
    items = cleanCard
      ? fallbackLedger.filter((x) => x.cardNumber === cleanCard)
      : fallbackLedger.slice();
teg  }
  return items.slice(0, Math.min(250, Math.max(1, Number(limit) || 100)));
}

function saveBusinessOperation(op) {
  const cleanCard = toAsciiDigits(op?.cardNumber || '88142910').replace(/\D/g, '') || '88142910';
  const entry = {
    id: String(op?.id || `op-${Date.now()}-${crypto.randomInt(100, 999)}`),
    cardNumber: cleanCard,
    tier: String(op?.tier || 'POP'),
    c
aory: String(op?.category || 'service'),
    title: String(op?.title || 'خدمة أعمال').slice(0, 140),
    routeText: String(op?.routeText || '').slice(0, 220),
    yieldUsd: Number.isFinite(Number(op?.yieldUsd)) ? Number(Number(op.yieldUsd).toFixed(2)) : 0,
    statusText: String(op?.statusText || 'مسجّل ومرتبط بالرقم').slice(0, 100),
    createdAt: Number(op?.createdAt || Date.now()),
st(req, res, parsedUrl) {
  if (!req || !res || !parsedUrl) return false;
  const pathname = parsedUrl.pathna    timeStr: String(op?.timeStr || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))
  };

  if (typeof db?.saveBusinessOperation === 'function') {
    db.saveBusinessOperation(entry);
  } else {
    fallbackLedger.unshift(entry);
    if (fallbackLedger.length > 500) {
      fallbackLedger.length = 500;
    }
  }
  return entry;
}

async function handleApiRequ
eme || '/';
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
ption(body.subscription);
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
        db.addPushSubscr
i     }
      return sendJson(res, 200, { ok: true, version: ver });
    } catch (err) {
      return sendJson(400, { ok: false, error: err?.message || 'خطأ في الاشتراك' });
    }
  }

  if (pathname === '/api/auth/request-otp' && method === 'POST') {
    try {
      const body = await readJsonBody(req);
      const email = String(body?.email || '').trim().toLowerCase();
      const phone = toAsciiDigits(body?.phone || '').trim();
      const channel = String(body?.channel || 'email').trim();
      const key = email || phone || `anon-${crypto.randomUUID()}`;
onBody(req);
      const email = String(body?.email || ''      const code = String(crypto.randomInt(1000, 10000));
      const expiresAt = Date.now() + OTP_TTL_MS;

      otpSessionStore.set(key, { code, expiresAt, channel });

      return sendJson(res, 200, {
        ok: true,
        version: ver,
        channel,
        expiresAt,
        ttlSec: Math.floor(OTP_TTL_MS / 1000)
      });
    } catch (err) {
      return sendJson(400, { ok: false, error: err?.message || 'تعذر طلب رمز التحقق' });
    }
  }

  if (pathname === '/api/auth/verify-card' && method === 'POST') {
    try {
      const body = await readJ
s).trim().toLowerCase();
      const phone = toAsciiDigits(body?.phone || '').trim();
      const code = toAsciiDigits(body?.code || '').replace(/\D/g, '');
      const tier = String(body?.tier || 'POP').toUpperCase();

      if (!/^\d{4}$/.test(code)) {
        return sendJson(400, { ok: false, error: 'رمز التحقق غير صحيح (4 أرقام)' });
      }

      const key = email || phone;
      const session = key ? otpSessionStore.get(key) : null;
      if (session) {
        if (Date.now() > session.expiresAt) {
          otpSessionStore.delete(key);
          return sendJson(400, { ok: false, error: 'انتهت صلاحية رمز التحقق' });
message |        }
        if (session.code !== code) {
          return sendJson(400, { ok: false, error: 'رمز التحقق غير مطابق' });
        }
        otpSessionStore.delete(key);
      }

      const cardNumber = generate88CardNumber(tier);
      if (typeof db?.upsertUser === 'function') {
        db.upsertUser({
          id: cardNumber,
          name: cardNumber,
          phone: phone || cardNumber,
          role: tier
        });
      }

      return sendJson(res, 200, {
        ok: true,
        version: ver,
        cardNumber,
        tier
      });
    } catch (err) {
      return sendJson(400, { ok: false, error: err?
.| 'تعذر إصدار البطاقة' });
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
on/octet-stream',
          'Content-Length': stat.      if (!fileParam || fileParam.includes('\0')) {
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
      const ext = (path.extname(fullPath).slice(1) || '').toLowerCase();
      if (!res.headersSent) {
        res.writeHead(200, {
          'Content-Type': MEDIA_MIME_MAP[ext] || 'applicat
isize,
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

  if (pathname === '/api/business/ledger') {
    if (method === 'GET') {
      const cardNumber = parsedUrl.searchParams.get('cardNumber') || '';
ndJson(400, { ok: false, error: err?.message || 'تعذر تسجيل العملية' });
      }
    }
  }

  i      const limit = Number(toAsciiDigits(parsedUrl.searchParams.get('limit') || '100')) || 100;
      const operations = listBusinessLedger({ cardNumber, limit });
      const totalYieldUsd = Number(
        operations.reduce((acc, item) => acc + Number(item.yieldUsd || 0), 0).toFixed(2)
      );
      return sendJson(res, 200, {
        ok: true,
        version: ver,
        operations,
        totalYieldUsd
      });
    }

    if (method === 'POST') {
      try {
        const body = await readJsonBody(req);
        const savedOp = saveBusinessOperation(body || {});
        return sendJson(res, 200, {
          ok: true,
          version: ver,
          operation: savedOp
        });
      } catch (err) {
        return s
ef (pathname === '/api/sync' && method === 'GET') {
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
veMessage === 'f        presence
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

      if (Array.isArray(body?.messages) && typeof db?.s
aunction') {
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