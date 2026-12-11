'use strict';
const crypto = require('crypto');

function createClientCardsAndRepl
yService({ dataFilePath, fs, path }) {
    pendingOtps  let store = {
    cardsByNumber: {},
: {}
  };

  function ensureParent() {
dirSync(dir, { recursive: true });
  }

  f    const dir = path.dirname(dataFilePath);
    if (!fs.existsSync(dir)) fs.m
kunction loadStore() {
    try {
      if (fs.existsSync(dataFilePath)) {
        const parsed = JSON.parse(fs.readFileSync(dataFilePath, 'utf8') || '{}');
Otps || {};
        }
      }
    } catch (_) {}
          if (parsed && typeof parsed === 'object') {
          store.cardsByNumber = parsed.cardsByNumber || {};
          store.pendingOtps = parsed.pendin
g}

  function saveStore() {
    try {
      ensureParent();
      const tmp = `${dataFilePath}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
      fs.renameSync(tmp, dataFilePath);
+) {
      const s    } catch (_) {}
  }

  loadStore();

  function hashSecret(val) {
    return crypto.createHash('sha256').update(String(val || '')).digest('hex');
  }

  function generateSubscriberNumber88() {
    for (let i = 0; i < 50; i
+uffix = String(crypto.randomInt(100000, 999999));
      const num = `88${suffix}`;
      if (!store.cardsByNumber[num]) return num;
    }
    return `88${Date.now().toString().slice(-6)}`;
  }

  function generateOtpCode() {
    return String(crypto.randomInt(1000, 9999));
ber  }

  function generateRecoverySecret() {
    return `SND-REC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }

  function issueCardRequest({ fullName = '', contact = '', tier = 'standard', lang = 'ar' } = {}) {
    const subscriberNumber = generateSubscriberNu
m88();
    const otpCode = generateOtpCode();
    const recoverySecret = generateRecoverySecret();
    const expiresAt = Date.now() + 5 * 60 * 1000;

    const cardRecord = {
      subscriberNumber,
      fullName: String(fullName || 'عضو سند').trim().slice(0, 100),
      contact: String(contact || '').trim().slice(0, 120),
erifiedAt: null
    };

    store.cardsByNumber[subscriberNumber] = cardRecord;
          tier: ['free', 'standard', 'plus', 'vip'].includes(String(tier).toLowerCase())
        ? String(tier).toLowerCase()
        : 'standard',
      lang: String(lang || 'ar').slice(0, 8),
      status: 'pending_verification',
      recoveryHash: hashSecret(recoverySecret),
      createdAt: new Date().toISOString(),
      
vstore.pendingOtps[subscriberNumber] = {
      codeHash: hashSecret(otpCode),
      expiresAt,
      attempts: 0
    };
    saveStore();

    return {
      ok: true,
      subscriberNumber,
      otpCode,
      otpExpiresInSeconds: 300,
      recoverySecret,
      card: {
        subscriberNumber: cardRecord.subscriberNumber,
        fullName: cardRecord.fullName,
        tier: cardRecord.tier,
        status: cardRecord.status,
() > otp.expiresAt) {
      delete stor        createdAt: cardRecord.createdAt
      }
    };
  }

  function verifySubscriberOtp({ subscriberNumber, code } = {}) {
    const num = String(subscriberNumber || '').trim();
    const cleanCode = String(code || '').trim();
    const card = store.cardsByNumber[num];
    const otp = store.pendingOtps[num];

    if (!card) {
      return { ok: false, status: 404, error: 'رقم الاشتراك غير مسجل' };
    }
    if (!otp || Date.no
we.pendingOtps[num];
      saveStore();
      return { ok: false, status: 400, error: 'انتهت صلاحية رمز التفعيل (5 دقائق)، اطلب رمزاً جديداً' };
    }
    if (otp.attempts >= 5) {
      return { ok: false, status: 429, error: 'تم تجاوز الحد المسموح لمحاولات التحقق' };
    }

    otp.attempts += 1;
    if (hashSecret(cleanCode) !== otp.codeHash) {
      saveStore();
      return { ok: false, status: 400, error: 'رمز التفعيل غير صحيح' };
    }

    delete store.pendingOtps[num];
t num = String(subscriberNu    card.status = 'active';
    card.verifiedAt = new Date().toISOString();
    saveStore();

    return {
      ok: true,
      status: 200,
      message: 'تم تفعيل بطاقة العضوية بنجاح',
      card: {
        subscriberNumber: card.subscriberNumber,
        fullName: card.fullName,
        tier: card.tier,
        status: card.status,
        verifiedAt: card.verifiedAt
      }
    };
  }

  function recoverAccountBySecret({ subscriberNumber, recoverySecret } = {}) {
    con
smber || '').trim();
    const secret = String(recoverySecret || '').trim();
    const card = store.cardsByNumber[num];
    if (!card || !secret || hashSecret(secret) !== card.recoveryHash) {
      return { ok: false, status: 403, error: 'تعذر التحقق من بيانات الاسترجاع السرية' };
    }
    const newOtp = generateOtpCode();
    store.pendingOtps[num] = {
      codeHash: hashSecret(newOtp),
      expiresAt: Date.now() + 5 * 60 * 1000,
      attempts: 0
    };
    saveStore();

    return {
      ok: true,
يل|otp|code/i.test      status: 200,
      message: 'تم التحقق من كود الاسترجاع السري وإصدار رمز دخول مؤقت',
      subscriberNumber: card.subscriberNumber,
      otpCode: newOtp,
      otpExpiresInSeconds: 300
    };
  }

  function buildOfficialAssistantReply({ code = '', message = '', lang = 'ar' } = {}) {
    const isEn = String(lang || 'ar').toLowerCase().startsWith('en');
    const normCode = String(code || '').trim().toUpperCase();
    const text = String(message || '').trim();

    if (normCode === 'OTP' || /رمز|تف
ع(text)) {
      return isEn
        ? 'SANAD Official Support: Verification codes are valid for 5 minutes. Enter the 4-digit code to activate your 88-series subscriber card immediately.'
        : 'الدعم الرسمي لمنظومة سند: رمز التحقق صالح لمدة 5 دقائق؛ أدخل الرمز المكون من 4 أرقام لتفعيل بطاقة اشتراكك (88...) فوراً.';
    }

    if (normCode === 'REC' || /استرجاع|فقدان|recover|lost/i.test(text)) {
      return isEn
        ? 'SANAD Official Support: Use your 88-series subscriber number together with your private recovery code to restore access securely.'
ficially. Please specify your subscriber number or inquiry code (OTP / REC / VIP) for immediate processing.'
      : 'مساعد منظومة        : 'الدعم الرسمي لمنظومة سند: استخدم رقم اشتراكك (88...) مع كود الاسترجاع السري الخاص بك لاستعادة الحساب بشكل نظامي وآمن.';
    }

    if (normCode === 'VIP' || /vip|ترقية|باقة/i.test(text)) {
      return isEn
        ? 'SANAD VIP Desk: Priority support and enhanced channels are active for VIP accounts. Share your subscriber number for direct routing.'
        : 'مكتب الدعم VIP لمنظومة سند: الأولوية مفعّلة لحسابات VIP والطلبات المعتمدة؛ أدرج رقم اشتراكك لتوجيه طلبك مباشرة.';
    }

    return isEn
      ? 'SANAD System Assistant: Request received o
f سند الرسمي: تم استلام طلبك نظامياً. يرجى تحديد رقم الاشتراك أو رمز الخدمة (OTP / REC / VIP) للمعالجة الفورية.';
  }

  return {
    issueCardRequest,
    verifySubscriberOtp,
    recoverAccountBySecret,
    buildOfficialAssistantReply
  };
}

module.exports = { createClientCardsAndReplyService };