'use strict';

/**
 * ============================================================================
 * SANAD NUMBERING & VERIFICATION BRIDGE (v1.2 - HTTP + Express Compatible)
 * يربط بروتوكول الترقيم المستقل بخادم التشغيل (server.js) مع التصفير والتهيئة
 * ============================================================================
 */

const crypto = require('crypto');
const protocol = require('./sanad-numbering-protocol');

const MAX_BODY_BYTES = 2 * 1024 * 1024;
const OTP_MAX_ATTEMPTS = 5;
const MAX_NAME_LENGTH = 120;

function toWesternDigits(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function hashOtp(code) {
  const salt = String(process.env.SANAD_OTP_SALT || 'sanad-v19-otp-salt').trim();
  return crypto
    .createHash('sha256')
    .update(`${salt}:${String(code || '').trim()}`)
    .digest('hex');
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ''), 'utf8');
  const bufB = Buffer.from(String(b || ''), 'utf8');
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizePathname(rawPathname, reqUrl) {
  let target =
    typeof rawPathname === 'string' && rawPathname.trim()
      ? rawPathname.trim()
      : String(reqUrl || '/').split('?')[0];
  if (!target.startsWith('/')) {
    target = `/${target}`;
  }
  return target.replace(/\/+$/, '') || '/';
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let bytes = 0;
    let done = false;

    const finishReject = (err) => {
      if (done) return;
      done = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (done) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
      bytes += buf.length;
      if (bytes > MAX_BODY_BYTES) {
        try {
          req.destroy();
        } catch (_) {}
        finishReject(new Error('PAYLOAD_TOO_LARGE'));
        return;
      }
      raw += buf.toString('utf8');
    });

    req.on('end', () => {
      if (done) return;
      done = true;
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        finishReject(new Error('INVALID_JSON'));
      }
    });

    req.on('error', (err) => {
      finishReject(err);
    });
  });
}

function sendJsonResponse(res, statusCode, payload) {
  if (!res || res.headersSent || res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Content-Length': Buffer.byteLength(body, 'utf8')
  });
  res.end(body);
}

class SanadRegistryStore {
  constructor() {
    this.resetAndSeedSovereign();
  }

  pruneExpiredOtps(now = Date.now()) {
    for (const [phone, rec] of this.activeOtps.entries()) {
      if (!rec || now > rec.expiresAt) {
        this.activeOtps.delete(phone);
      }
    }
  }

  // تصفير الأرقام التجريبية وتثبيت الحزمة السيادية لرئيس مجلس الإدارة والعائلة
  resetAndSeedSovereign() {
    this.accountsBySanadNumber = new Map();
    this.sanadNumberByPhone = new Map();
    this.activeOtps = new Map();

    const adminCodes = (protocol && protocol.SOVEREIGN_ADMIN_CODES) || {};
    Object.values(adminCodes).forEach((item) => {
      if (!item || !item.publicNumber) return;
      this.accountsBySanadNumber.set(item.publicNumber, {
        sanadNumber: item.publicNumber,
        ownerName: item.title,
        role: item.role,
        tier: 'SOVEREIGN_CROWN',
        isGift: false,
        protected: true,
        status: item.status || 'ACTIVE',
        issuedAt: new Date().toISOString()
      });
    });

    const ttlSec =
      (protocol && protocol.PROTOCOL_CONFIG && protocol.PROTOCOL_CONFIG.OTP_EXPIRY_SECONDS) || 300;

    return {
      reset: true,
      sovereignCount: this.accountsBySanadNumber.size,
      chairmanNumber: '88888888',
      otpExpirySeconds: ttlSec
    };
  }

  // منح رقم هدية قياسي واحد فقط (بعد توثيق الاسم ورقم الجوال)
  issueGiftAccount({ fullName, countryCode, rawPhone } = {}) {
    const cleanName = String(fullName || '').trim().slice(0, MAX_NAME_LENGTH);
    if (!cleanName || cleanName.length < 2) {
      return { ok: false, error: 'NAME_REQUIRED', message: 'يرجى إدخال الاسم الكامل بشكل صحيح.' };
    }

    const phoneE164 = protocol.normalizePhoneNumber(countryCode, rawPhone);
    const digitsOnly = toWesternDigits(phoneE164 || '').replace(/\D/g, '');
    if (!phoneE164 || digitsOnly.length < 8) {
      return { ok: false, error: 'INVALID_PHONE', message: 'يرجى إدخال رقم جوال صحيح مع مفتاح الدولة.' };
    }

    if (this.sanadNumberByPhone.has(phoneE164)) {
      const existingNum = this.sanadNumberByPhone.get(phoneE164);
      return {
        ok: true,
        alreadyIssued: true,
        account: this.accountsBySanadNumber.get(existingNum),
        message: 'تم استيفاء حصة الهوية التأسيسية المجانية لهذا الحساب، ويمكن طلب ترقية أو رقم إضافي برسوم.'
      };
    }

    const existingSet = new Set(this.accountsBySanadNumber.keys());
    const generated = protocol.generateStandardGiftNumber(existingSet);

    const accountRecord = {
      sanadNumber: generated.sanadNumber,
      ownerName: cleanName,
      phoneE164,
      role: 'STANDARD_USER',
      tier: generated.tier,
      isGift: true,
      protected: false,
      status: 'ACTIVE',
      issuedAt: generated.issuedAt
    };

    this.accountsBySanadNumber.set(generated.sanadNumber, accountRecord);
    this.sanadNumberByPhone.set(phoneE164, generated.sanadNumber);

    return {
      ok: true,
      alreadyIssued: false,
      account: accountRecord,
      officialWelcome:
        `منظومة سند للاتصالات والهوية الرقمية: أهلاً بكم [${cleanName}]. ` +
        `تم اعتماد هويتكم الرقمية الرسمية بنجاح. رقمكم المعتمد في الشبكة هو: [${generated.sanadNumber}]. ` +
        `يرجى الحفاظ على هذا المعرّف بصفته هويتكم الرسمية الدائمة داخل المنظومة.`
    };
  }

  // إصدار رمز تفعيل بصلاحية 5 دقائق (300 ثانية)
  issueOtp({ userName, countryCode, rawPhone, channelName } = {}) {
    this.pruneExpiredOtps();
    const phoneE164 = protocol.normalizePhoneNumber(countryCode, rawPhone);
    const digitsOnly = toWesternDigits(phoneE164 || '').replace(/\D/g, '');
    if (!phoneE164 || digitsOnly.length < 8) {
      return { ok: false, error: 'INVALID_PHONE', message: 'يرجى إدخال رقم جوال صحيح مع مفتاح الدولة.' };
    }

    const payload = protocol.createVerificationPayload({
      userName: String(userName || 'عميل منظومة سند').trim().slice(0, MAX_NAME_LENGTH) || 'عميل منظومة سند',
      phoneE164,
      channelName: String(channelName || 'رسالة نصية رسمية').trim().slice(0, 60) || 'رسالة نصية رسمية'
    });

    this.activeOtps.set(phoneE164, {
      codeHash: hashOtp(payload.otpCode),
      expiresAt: payload.expiresAt,
      channelName: payload.channelName,
      attempts: 0
    });

    return {
      ok: true,
      phoneE164,
      channelName: payload.channelName,
      expiresInSeconds: payload.expiresInSeconds,
      officialMessage: payload.officialMessage
    };
  }

  // التحقق من رمز التفعيل
  verifyOtp({ countryCode, rawPhone, code } = {}) {
    this.pruneExpiredOtps();
    const phoneE164 = protocol.normalizePhoneNumber(countryCode, rawPhone);
    const cleanCode = toWesternDigits(code || '').trim();
    if (!phoneE164 || !cleanCode) {
      return { ok: false, error: 'MISSING_FIELDS', message: 'يرجى إدخال رقم الجوال ورمز التفعيل.' };
    }

    const rec = this.activeOtps.get(phoneE164);
    if (!rec) {
      return { ok: false, error: 'OTP_NOT_FOUND', message: 'لا يوجد رمز تحقق نشط لهذا الرقم.' };
    }
    if (Date.now() > rec.expiresAt) {
      this.activeOtps.delete(phoneE164);
      return { ok: false, error: 'OTP_EXPIRED', message: 'انتهت صلاحية رمز التحقق (5 دقائق). يرجى طلب رمز جديد.' };
    }
    if (rec.attempts >= OTP_MAX_ATTEMPTS) {
      this.activeOtps.delete(phoneE164);
      return { ok: false, error: 'TOO_MANY_ATTEMPTS', message: 'تم تجاوز الحد الأقصى لمحاولات التحقق.' };
    }

    rec.attempts += 1;
    if (!timingSafeEqualStr(hashOtp(cleanCode), rec.codeHash)) {
      return { ok: false, error: 'INVALID_OTP', message: 'رمز التحقق غير صحيح.' };
    }

    this.activeOtps.delete(phoneE164);
    return { ok: true, phoneE164, verified: true, message: 'تم التحقق من رقم الجوال بنجاح.' };
  }

  // التحقق الإداري بالشفرة السرية (001 - 100) مع مفتاح السيرفر
  verifyAdminSecret(adminCode, masterKey) {
    const expectedKey = String(process.env.SANAD_MASTER_KEY || '').trim();
    if (!expectedKey || !timingSafeEqualStr(masterKey, expectedKey)) {
      return { ok: false, error: 'UNAUTHORIZED_ADMIN_KEY', message: 'مفتاح الإدارة غير مضبوط أو غير صحيح.' };
    }
    const rawDigits = toWesternDigits(adminCode || '').replace(/\D/g, '');
    if (!rawDigits || rawDigits.length > 3) {
      return { ok: false, error: 'ADMIN_CODE_NOT_FOUND', message: 'الشفرة الإدارية غير موجودة.' };
    }
    const cleanAdminCode = rawDigits.padStart(3, '0');
    const adminCodes = (protocol && protocol.SOVEREIGN_ADMIN_CODES) || {};
    const entry = adminCodes[cleanAdminCode];
    if (!entry) {
      return { ok: false, error: 'ADMIN_CODE_NOT_FOUND', message: 'الشفرة الإدارية غير موجودة.' };
    }
    return { ok: true, admin: entry };
  }

  // فحص حالة الهوية السيادية العامة (دون كشف أسرار أو أرقام محمية حساسة)
  getSovereignCheck() {
    this.pruneExpiredOtps();
    const chairman = this.accountsBySanadNumber.get('88888888');
    return {
      ok: true,
      sovereignActive: Boolean(chairman),
      chairmanNumber: chairman ? chairman.sanadNumber : '88888888',
      totalAccounts: this.accountsBySanadNumber.size,
      activeOtpCount: this.activeOtps.size,
      otpExpirySeconds:
        (protocol && protocol.PROTOCOL_CONFIG && protocol.PROTOCOL_CONFIG.OTP_EXPIRY_SECONDS) || 300
    };
  }
}

const defaultRegistryStore = new SanadRegistryStore();

// معالج مباشر لخادم Node.js HTTP (http.createServer)
async function handleSanadNumberingRequest(req, res, pathname, method, store) {
  const registry = store || defaultRegistryStore;
  const upperMethod = String(method || (req && req.method) || 'GET').toUpperCase();
  const cleanPath = normalizePathname(pathname, req && req.url);

  if (upperMethod === 'GET' && cleanPath === '/api/sanad/sovereign-check') {
    sendJsonResponse(res, 200, registry.getSovereignCheck());
    return true;
  }

  if (upperMethod === 'POST' && cleanPath === '/api/sanad/issue-gift') {
    try {
      const body = await readJsonBody(req);
      const result = registry.issueGiftAccount(body || {});
      sendJsonResponse(res, result.ok ? 200 : 400, result);
    } catch (_) {
      sendJsonResponse(res, 400, { ok: false, error: 'BAD_REQUEST', message: 'تعذر معالجة طلب الهدية.' });
    }
    return true;
  }

  if (upperMethod === 'POST' && cleanPath === '/api/sanad/send-otp') {
    try {
      const body = await readJsonBody(req);
      const result = registry.issueOtp(body || {});
      sendJsonResponse(res, result.ok ? 200 : 400, result);
    } catch (_) {
      sendJsonResponse(res, 400, { ok: false, error: 'BAD_REQUEST', message: 'تعذر إرسال رمز التحقق.' });
    }
    return true;
  }

  if (upperMethod === 'POST' && cleanPath === '/api/sanad/verify-otp') {
    try {
      const body = await readJsonBody(req);
      const result = registry.verifyOtp(body || {});
      sendJsonResponse(res, result.ok ? 200 : 400, result);
    } catch (_) {
      sendJsonResponse(res, 400, { ok: false, error: 'BAD_REQUEST', message: 'تعذر التحقق من الرمز.' });
    }
    return true;
  }

  if (upperMethod === 'POST' && cleanPath === '/api/sanad/admin/reset') {
    try {
      const body = await readJsonBody(req);
      const { adminCode, masterKey } = body || {};
      const auth = registry.verifyAdminSecret(adminCode, masterKey);
      if (!auth.ok) {
        sendJsonResponse(res, 403, auth);
        return true;
      }
      sendJsonResponse(res, 200, {
        ok: true,
        admin: auth.admin,
        resetInfo: registry.resetAndSeedSovereign()
      });
    } catch (_) {
      sendJsonResponse(res, 400, { ok: false, error: 'BAD_REQUEST', message: 'تعذر تنفيذ التصفير الإداري.' });
    }
    return true;
  }

  return false;
}

// متوافق أيضاً مع Express إذا تم تمرير app يدعم .get و .post
function attachSanadNumberingRoutes(app, store = defaultRegistryStore) {
  if (!app || typeof app.post !== 'function') {
    throw new Error('EXPRESS_APP_REQUIRED');
  }

  if (typeof app.get === 'function') {
    app.get('/api/sanad/sovereign-check', (req, res) => {
      return res.json(store.getSovereignCheck());
    });
  }

  app.post('/api/sanad/issue-gift', (req, res) => {
    const result = store.issueGiftAccount(req.body || {});
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/sanad/send-otp', (req, res) => {
    const result = store.issueOtp(req.body || {});
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/sanad/verify-otp', (req, res) => {
    const result = store.verifyOtp(req.body || {});
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/sanad/admin/reset', (req, res) => {
    const { adminCode, masterKey } = req.body || {};
    const auth = store.verifyAdminSecret(adminCode, masterKey);
    if (!auth.ok) return res.status(403).json(auth);
    return res.json({ ok: true, admin: auth.admin, resetInfo: store.resetAndSeedSovereign() });
  });

  return store;
}

module.exports = {
  SanadRegistryStore,
  defaultRegistryStore,
  handleSanadNumberingRequest,
  attachSanadNumberingRoutes
};