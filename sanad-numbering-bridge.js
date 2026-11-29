/**
 * ============================================================================
 * SANAD NUMBERING & VERIFICATION BRIDGE (v1.0)
 * يربط بروتوكول الترقيم المستقل بخادم التشغيل (server.js) مع التصفير والتهيئة
 * ============================================================================
 */

const protocol = require('./sanad-numbering-protocol');

class SanadRegistryStore {
  constructor() {
    this.resetAndSeedSovereign();
  }

  // تصفير الأرقام التجريبية وتثبيت الحزمة السيادية لرئيس مجلس الإدارة والعائلة
  resetAndSeedSovereign() {
    this.accountsBySanadNumber = new Map();
    this.sanadNumberByPhone = new Map();
    this.activeOtps = new Map();

    Object.values(protocol.SOVEREIGN_ADMIN_CODES).forEach((item) => {
      this.accountsBySanadNumber.set(item.publicNumber, {
        sanadNumber: item.publicNumber,
        ownerName: item.title,
        role: item.role,
        tier: 'SOVEREIGN_CROWN',
        isGift: false,
        protected: true,
        status: item.status,
        issuedAt: new Date().toISOString(),
      });
    });

    return {
      reset: true,
      sovereignCount: this.accountsBySanadNumber.size,
      chairmanNumber: '88888888',
      otpExpirySeconds: protocol.PROTOCOL_CONFIG.OTP_EXPIRY_SECONDS,
    };
  }

  // منح رقم هدية قياسي واحد فقط (بعد توثيق الاسم ورقم الجوال)
  issueGiftAccount({ fullName, countryCode, rawPhone }) {
    const cleanName = String(fullName || '').trim();
    if (!cleanName || cleanName.length < 2) {
      return { ok: false, error: 'NAME_REQUIRED', message: 'يرجى إدخال الاسم الكامل بشكل صحيح.' };
    }

    const phoneE164 = protocol.normalizePhoneNumber(countryCode, rawPhone);
    if (!phoneE164 || phoneE164.length < 8) {
      return { ok: false, error: 'INVALID_PHONE', message: 'يرجى إدخال رقم جوال صحيح مع مفتاح الدولة.' };
    }

    if (this.sanadNumberByPhone.has(phoneE164)) {
      const existingNum = this.sanadNumberByPhone.get(phoneE164);
      return {
        ok: true,
        alreadyIssued: true,
        account: this.accountsBySanadNumber.get(existingNum),
        message: 'تم استيفاء حصة الهوية التأسيسية المجانية لهذا الحساب، ويمكن طلب ترقية أو رقم إضافي برسوم.',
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
      issuedAt: generated.issuedAt,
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
        `يرجى الحفاظ على هذا المعرّف بصفته هويتكم الرسمية الدائمة داخل المنظومة.`,
    };
  }

  // إصدار رمز تفعيل بصلاحية 5 دقائق (300 ثانية)
  issueOtp({ userName, countryCode, rawPhone, channelName }) {
    const phoneE164 = protocol.normalizePhoneNumber(countryCode, rawPhone);
    const payload = protocol.createVerificationPayload({
      userName: userName || 'عميل منظومة سند',
      phoneE164,
      channelName: channelName || 'رسالة نصية رسمية',
    });

    this.activeOtps.set(phoneE164, {
      code: payload.otpCode,
      expiresAt: payload.expiresAt,
      channelName: payload.channelName,
    });

    return {
      ok: true,
      phoneE164,
      channelName: payload.channelName,
      expiresInSeconds: payload.expiresInSeconds,
      officialMessage: payload.officialMessage,
    };
  }

  // التحقق الإداري بالشفرة السرية (001 - 100) مع مفتاح السيرفر
  verifyAdminSecret(adminCode, masterKey) {
    const expectedKey = process.env.SANAD_MASTER_KEY || 'SANAD_SOVEREIGN_2026';
    if (!masterKey || masterKey !== expectedKey) {
      return { ok: false, error: 'UNAUTHORIZED_ADMIN_KEY' };
    }
    const codeStr = String(adminCode || '').padStart(3, '0');
    const entry = protocol.SOVEREIGN_ADMIN_CODES[codeStr];
    if (!entry) {
      return { ok: false, error: 'ADMIN_CODE_NOT_FOUND' };
    }
    return { ok: true, admin: entry };
  }
}

function attachSanadNumberingRoutes(app, store = new SanadRegistryStore()) {
  if (!app || typeof app.post !== 'function') {
    throw new Error('EXPRESS_APP_REQUIRED');
  }

  app.post('/api/sanad/issue-gift', (req, res) => {
    const result = store.issueGiftAccount(req.body || {});
    return res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/sanad/send-otp', (req, res) => {
    const result = store.issueOtp(req.body || {});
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
  attachSanadNumberingRoutes,
};
