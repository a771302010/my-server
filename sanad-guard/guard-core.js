'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 90;
const MAX_AUTH_FAILURES = 6;
const AUTH_BLOCK_MS = 15 * 60 * 1000;

const sessionsMap = new Map();
const rateLimitMap = new Map();
const authFailuresMap = new Map();

function createGuardCore({
  baseDir = path.resolve(__dirname, '..'),
  adminPin = process.env.SANAD_ADMIN_PIN || 'SANAD-ADMIN-0088',
  studioStatePath = process.env.SANAD_STUDIO_STATE_FILE || path.join(path.resolve(__dirname, '..'), 'sanad-studio-state.json'),
  threatFeedPath = process.env.SANAD_THREAT_FEED_FILE || path.join(path.resolve(__dirname, '..'), 'sanad-threat-feed.json'),
  verifyAdminPinFn = null,
  normIdFn = null
} = {}) {
  const normalizeId = typeof normIdFn === 'function'
    ? normIdFn
    : (v) => String(v === undefined || v === null ? '' : v).trim().toLowerCase();

  const verifyPin = typeof verifyAdminPinFn === 'function'
    ? verifyAdminPinFn
    : (pin) => {
        const sub = String(pin || '').trim();
        const expected = String(adminPin || '').trim();
        if (!sub || !expected) return false;
        const a = Buffer.from(sub, 'utf8');
        const b = Buffer.from(expected, 'utf8');
        if (a.length !== b.length) return false;
        return crypto.timingSafeEqual(a, b);
      };

  let studioState = {
    liveMode: 'auto-sequence',
    activeStationId: 'sanad_main',
    activeTrackIndex: 0,
    updatedAt: new Date().toISOString(),
    notes: ''
  };

  let threatFeed = {
    version: 1,
    updatedAt: new Date().toISOString(),
    blockedIps: [],
    blockedPatterns: [
      '(?:<script|javascript:|onerror=|onload=)',
      '(?:\\.\\./|\\.\\.\\\\)',
      '(?:union\\s+select|drop\\s+table|<iframe)'
    ],
    aiGuardAlerts: []
  };

  function safeWriteJsonAtomic(targetFile, dataObj) {
    const dir = path.dirname(targetFile);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${targetFile}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(dataObj, null, 2), 'utf8');
    fs.renameSync(tmp, targetFile);
  }

  function loadStudioState() {
    try {
      if (fs.existsSync(studioStatePath)) {
        const raw = fs.readFileSync(studioStatePath, 'utf8');
        const parsed = JSON.parse(raw || '{}');
        if (parsed && typeof parsed === 'object') {
          studioState = Object.assign({}, studioState, parsed);
        }
      }
    } catch (e) {
      console.warn('Guard studio state load warning:', e && e.message ? e.message : e);
    }
  }

  function saveStudioState(nextPatch = {}) {
    studioState = Object.assign({}, studioState, nextPatch, {
      updatedAt: new Date().toISOString()
    });
    try {
      safeWriteJsonAtomic(studioStatePath, studioState);
    } catch (e) {
      console.warn('Guard studio state save warning:', e && e.message ? e.message : e);
    }
    return Object.assign({}, studioState);
  }

  function loadThreatFeed() {
    try {
      if (fs.existsSync(threatFeedPath)) {
        const raw = fs.readFileSync(threatFeedPath, 'utf8');
        const parsed = JSON.parse(raw || '{}');
        if (parsed && typeof parsed === 'object') {
          threatFeed = Object.assign({}, threatFeed, parsed);
          if (!Array.isArray(threatFeed.blockedIps)) threatFeed.blockedIps = [];
          if (!Array.isArray(threatFeed.blockedPatterns)) threatFeed.blockedPatterns = [];
          if (!Array.isArray(threatFeed.aiGuardAlerts)) threatFeed.aiGuardAlerts = [];
        }
      } else {
        safeWriteJsonAtomic(threatFeedPath, threatFeed);
      }
    } catch (e) {
      console.warn('Guard threat feed load warning:', e && e.message ? e.message : e);
    }
  }

  function syncThreatDefinitions(newPatterns = [], newBlockedIps = []) {
    const patternSet = new Set(threatFeed.blockedPatterns);
    for (const pat of Array.isArray(newPatterns) ? newPatterns : []) {
      const s = String(pat || '').trim();
      if (s && s.length <= 160) {
        try {
          new RegExp(s, 'i');
          patternSet.add(s);
        } catch (_) {}
      }
    }

    const ipSet = new Set(threatFeed.blockedIps);
    for (const ip of Array.isArray(newBlockedIps) ? newBlockedIps : []) {
      const cleanIp = String(ip || '').trim().slice(0, 64);
      if (cleanIp) ipSet.add(cleanIp);
    }

    threatFeed.blockedPatterns = Array.from(patternSet).slice(-120);
    threatFeed.blockedIps = Array.from(ipSet).slice(-500);
    threatFeed.version = Number(threatFeed.version || 1) + 1;
    threatFeed.updatedAt = new Date().toISOString();

    try {
      safeWriteJsonAtomic(threatFeedPath, threatFeed);
    } catch (e) {
      console.warn('Guard threat feed save warning:', e && e.message ? e.message : e);
    }
    return {
      version: threatFeed.version,
      updatedAt: threatFeed.updatedAt,
      blockedPatternsCount: threatFeed.blockedPatterns.length,
      blockedIpsCount: threatFeed.blockedIps.length
    };
  }

  function recordAiGuardAlert(category, summary, metadata = {}) {
    const alertItem = {
      id: crypto.randomBytes(6).toString('hex'),
      category: String(category || 'anomaly').slice(0, 40),
      summary: String(summary || '').slice(0, 240),
      meta: metadata,
      at: new Date().toISOString()
    };
    threatFeed.aiGuardAlerts = [alertItem, ...threatFeed.aiGuardAlerts].slice(0, 100);
    try {
      safeWriteJsonAtomic(threatFeedPath, threatFeed);
    } catch (_) {}
    return alertItem;
  }

  loadStudioState();
  loadThreatFeed();

  // تحديث تلقائي دوري لقواعد الحماية الأساسية وتنظيف الجلسات المنتهية
  const maintenanceTimer = setInterval(() => {
    const now = Date.now();
    for (const [token, sess] of sessionsMap.entries()) {
      if (!sess || sess.expiresAt <= now) sessionsMap.delete(token);
    }
    for (const [key, entry] of rateLimitMap.entries()) {
      if (!entry || now - entry.windowStart > RATE_WINDOW_MS * 2) rateLimitMap.delete(key);
    }
    for (const [key, fail] of authFailuresMap.entries()) {
      if (!fail || (fail.blockedUntil && fail.blockedUntil <= now)) authFailuresMap.delete(key);
    }
    syncThreatDefinitions([], []);
  }, 15 * 60 * 1000);
  if (typeof maintenanceTimer.unref === 'function') maintenanceTimer.unref();

  function getClientKey(req) {
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    const remote = (req.socket && req.socket.remoteAddress) || 'unknown';
    return fwd || remote;
  }

  function checkRequestSecurity(req, pathname = '/') {
    const clientKey = getClientKey(req);
    const now = Date.now();

    if (threatFeed.blockedIps.includes(clientKey)) {
      return { ok: false, status: 403, reason: 'Blocked IP by Sanad Guard' };
    }

    const failRecord = authFailuresMap.get(clientKey);
    if (failRecord && failRecord.blockedUntil && failRecord.blockedUntil > now) {
      return { ok: false, status: 429, reason: 'Temporary security lockout after repeated invalid attempts' };
    }

    const limitEntry = rateLimitMap.get(clientKey) || { count: 0, windowStart: now };
    if (now - limitEntry.windowStart > RATE_WINDOW_MS) {
      limitEntry.count = 0;
      limitEntry.windowStart = now;
    }
    limitEntry.count += 1;
    rateLimitMap.set(clientKey, limitEntry);

    if (limitEntry.count > MAX_REQUESTS_PER_WINDOW) {
      recordAiGuardAlert('rate-limit', `تجاوز معدل الطلبات من ${clientKey} عند ${pathname}`, { clientKey, pathname });
      return { ok: false, status: 429, reason: 'Rate limit exceeded' };
    }

    for (const pat of threatFeed.blockedPatterns) {
      try {
        const rx = new RegExp(pat, 'i');
        if (rx.test(pathname)) {
          recordAiGuardAlert('payload-probe', `محاولة مسار مشبوه: ${pathname}`, { clientKey, pathname });
          return { ok: false, status: 400, reason: 'Suspicious request pattern blocked' };
        }
      } catch (_) {}
    }

    return { ok: true, status: 200, clientKey };
  }

  function inspectPayloadSafety(payloadText = '') {
    const str = String(payloadText || '');
    for (const pat of threatFeed.blockedPatterns) {
      try {
        const rx = new RegExp(pat, 'i');
        if (rx.test(str)) {
          recordAiGuardAlert('payload-injection', 'تم رصد نمط حقن أو محتوى غير آمن في الحمولة', { pattern: pat });
          return { safe: false, reason: 'Unsafe payload pattern detected' };
        }
      } catch (_) {}
    }
    return { safe: true };
  }

  function getRouteRole(pathname) {
    if (pathname === '/' || pathname === '/client') return 'client';
    if (pathname === '/preview/client') return 'preview';
    if (pathname === '/admin') return 'admin';
    if (pathname === '/studio') return 'studio';
    return 'public';
  }

  function createSession(pin, requestedRole = 'admin', clientKey = 'default') {
    const now = Date.now();
    const failRecord = authFailuresMap.get(clientKey) || { failures: 0, blockedUntil: 0 };
    if (failRecord.blockedUntil && failRecord.blockedUntil > now) {
      return null;
    }

    if (!verifyPin(pin)) {
      failRecord.failures += 1;
      if (failRecord.failures >= MAX_AUTH_FAILURES) {
        failRecord.blockedUntil = now + AUTH_BLOCK_MS;
        recordAiGuardAlert('auth-brute-force', `حظر مؤقت لمحاولات دخول فاشلة متكررة من ${clientKey}`, { clientKey });
      }
      authFailuresMap.set(clientKey, failRecord);
      return null;
    }

    authFailuresMap.delete(clientKey);
    const role = requestedRole === 'studio' ? 'studio' : 'admin';
    const token = crypto.randomBytes(24).toString('hex');
    sessionsMap.set(token, {
      role,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS
    });
    return { token, role, expiresAt: now + SESSION_TTL_MS };
  }

  function resolveAuthRole(req, bodyObj = null) {
    const authHeader = String(req.headers['authorization'] || '').trim();
    const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
    const token = String(req.headers['x-sanad-admin-token'] || '').trim() || bearer;

    if (token && sessionsMap.has(token)) {
      const sess = sessionsMap.get(token);
      if (sess && sess.expiresAt > Date.now()) {
        return sess.role;
      }
      sessionsMap.delete(token);
    }

    const pin =
      String(req.headers['x-sanad-admin-pin'] || '').trim() ||
      (bodyObj && bodyObj.adminPin ? String(bodyObj.adminPin).trim() : '');

    if (pin && verifyPin(pin)) {
      return 'admin';
    }

    return null;
  }

  function authorize(req, bodyObj = null, allowedRoles = ['admin']) {
    const role = resolveAuthRole(req, bodyObj);
    if (!role || !allowedRoles.includes(role)) {
      return { ok: false, status: 403, role: null };
    }
    return { ok: true, status: 200, role };
  }

  function validateSpecialBindingInput({ targetNumber, specialCode, ownerAcct, deviceHint } = {}) {
    const cleanNum = String(targetNumber || '').trim();
    const cleanCode = String(specialCode || '').trim();
    if (!cleanNum && !cleanCode) {
      return { ok: false, message: 'الرقم أو الكود التعريفي مطلوب للربط الخاص.' };
    }
    return {
      ok: true,
      normalized: {
        targetNumber: cleanNum,
        specialCode: cleanCode,
        ownerAcct: String(ownerAcct || 'سند خاص').trim() || 'سند خاص',
        deviceHint: String(deviceHint || '').slice(0, 120)
      }
    };
  }

  function attachSocketRole(wsClient, role = 'client') {
    const safeRole = ['client', 'admin', 'studio', 'preview'].includes(role) ? role : 'client';
    wsClient._sanadRole = safeRole;
    return safeRole;
  }

  function canDeliverPacketToSocket(wsClient, packet = {}) {
    if (!wsClient || wsClient.readyState !== 1) return false;
    const role = wsClient._sanadRole || 'client';
    const channel = packet.channel || 'client';

    if (channel === 'admin_only') return role === 'admin';
    if (channel === 'studio_only') return role === 'studio' || role === 'admin';
    if (role === 'preview') return false;
    if (role === 'client') return channel === 'client';
    return true;
  }

  function isSafeClientBroadcast(packet = {}) {
    return Boolean(packet && packet.broadcast === true && packet.allowClientBroadcast === true);
  }

  return {
    baseDir,
    normalizeId,
    checkRequestSecurity,
    inspectPayloadSafety,
    syncThreatDefinitions,
    recordAiGuardAlert,
    getSecuritySummary: () => ({
      version: threatFeed.version,
      updatedAt: threatFeed.updatedAt,
      blockedPatternsCount: threatFeed.blockedPatterns.length,
      blockedIpsCount: threatFeed.blockedIps.length,
      recentAlerts: threatFeed.aiGuardAlerts.slice(0, 15)
    }),
    getRouteRole,
    createSession,
    resolveAuthRole,
    authorize,
    validateSpecialBindingInput,
    attachSocketRole,
    canDeliverPacketToSocket,
    isSafeClientBroadcast,
    getStudioState: () => Object.assign({}, studioState),
    updateStudioState: saveStudioState
  };
}

module.exports = { createGuardCore };
