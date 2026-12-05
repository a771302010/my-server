'use strict';

/**
 * ============================================================================
 * SANAD TELECOM & DIGITAL IDENTITY PROTOCOL (v1.1 - Enterprise Edition)
 * الوحدة المستقلة لإدارة الترقيم، الحزم السيادية، وبروتوكول التحقق
 * ============================================================================
 */

const crypto = require('crypto');

// 1. النطاق الإداري السري المعزول (1 - 100) - محمي ولا يظهر في الواجهات العامة
const SOVEREIGN_ADMIN_CODES = Object.freeze({
  '001': { role: 'CHAIRMAN_OWNER', title: 'رئيس مجلس الإدارة والمؤسس', publicNumber: '88888888', status: 'ACTIVE_PERMANENT' },
  '002': { role: 'EXECUTIVE_OFFICE', title: 'المكتب التنفيذي للرئيس', publicNumber: '88888880', status: 'ACTIVE_PERMANENT' },
  '003': { role: 'ROYAL_FAMILY_1', title: 'الحزمة السيادية العائلية (1)', publicNumber: '88888881', status: 'ACTIVE_PERMANENT' },
  '004': { role: 'ROYAL_FAMILY_2', title: 'الحزمة السيادية العائلية (2)', publicNumber: '88888882', status: 'ACTIVE_PERMANENT' },
  '005': { role: 'ROYAL_FAMILY_3', title: 'الحزمة السيادية العائلية (3)', publicNumber: '88888883', status: 'ACTIVE_PERMANENT' },
  '006': { role: 'ROYAL_FAMILY_4', title: 'الحزمة السيادية العائلية (4)', publicNumber: '88888884', status: 'ACTIVE_PERMANENT' },
  '007': { role: 'ROYAL_FAMILY_5', title: 'الحزمة السيادية العائلية (5)', publicNumber: '88888885', status: 'ACTIVE_PERMANENT' },
  '008': { role: 'ROYAL_FAMILY_6', title: 'الحزمة السيادية العائلية (6)', publicNumber: '88888886', status: 'ACTIVE_PERMANENT' },
});

// 2. ثوابت البروتوكول الاتصالي
const PROTOCOL_CONFIG = Object.freeze({
  NETWORK_PREFIX: '88',
  TOTAL_DIGITS: 8,
  OTP_EXPIRY_SECONDS: 300, // 5 دقائق كاملة للتفعيل المريح
  MAX_FREE_GIFT_NUMBERS: 1, // رقم واحد هدية تأسيسية لكل مستخدم
  RESERVED_ADMIN_RANGE_MAX: 100,
});

const SOVEREIGN_PUBLIC_NUMBERS = new Set(
  Object.values(SOVEREIGN_ADMIN_CODES)
    .map((entry) => entry && entry.publicNumber)
    .filter(Boolean)
);

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function isSovereignProtectedNumber(cleanNumber) {
  return SOVEREIGN_PUBLIC_NUMBERS.has(cleanNumber) || /^8888888\d$/.test(cleanNumber);
}

// 3. حساب خانة التحقق القياسية (Check Digit - Luhn Mod 10) لضمان صحة الرقم دولياً
function calculateCheckDigit(sevenDigits) {
  const digits = toAsciiDigits(sevenDigits).replace(/\D/g, '');
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = parseInt(digits[digits.length - 1 - i], 10);
    if (i % 2 === 0) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return ((10 - (sum % 10)) % 10).toString();
}

// 4. التحقق من صحة تنسيق رقم سند (8 خانات + خانة تحقق صحيحة)
function validateSanadNumber(numberStr) {
  const clean = toAsciiDigits(numberStr).trim();
  if (!/^88\d{6}$/.test(clean)) {
    return { valid: false, reason: 'INVALID_FORMAT' };
  }
  if (isSovereignProtectedNumber(clean)) {
    return { valid: true, tier: 'SOVEREIGN_VIP', protected: true, reason: 'OK' };
  }

  const body = clean.slice(0, 7);
  const check = clean.slice(7);
  const isValidCheck = calculateCheckDigit(body) === check;
  return {
    valid: isValidCheck,
    tier: classifyNumberTier(clean),
    protected: false,
    reason: isValidCheck ? 'OK' : 'CHECKSUM_MISMATCH',
  };
}

// 5. تصنيف فئة الرقم تلقائياً (سيادي / ذهبي / فضي / قياسي)
function classifyNumberTier(numberStr) {
  const clean = toAsciiDigits(numberStr).trim();
  if (isSovereignProtectedNumber(clean)) return 'SOVEREIGN_CROWN';
  if (clean.startsWith('888')) return 'GOLD_VIP';
  if (clean.startsWith('887') || clean.startsWith('889')) return 'SILVER_BUSINESS';
  return 'STANDARD_GIFT';
}

// 6. توليد رقم هدية تأسيسي منضبط (يمنع العشوائية والأرقام المحجوزة)
function generateStandardGiftNumber(existingNumbersSet = new Set()) {
  const reservedSet = existingNumbersSet instanceof Set ? existingNumbersSet : new Set(existingNumbersSet || []);
  const standardSubPrefixes = ['1', '2', '3', '4', '5', '6']; // النطاق القياسي 881 إلى 886
  let attempts = 0;

  while (attempts < 500) {
    attempts++;
    const sub = standardSubPrefixes[crypto.randomInt(0, standardSubPrefixes.length)];
    const middleFour = String(crypto.randomInt(1000, 9999));
    const sevenDigits = `${PROTOCOL_CONFIG.NETWORK_PREFIX}${sub}${middleFour}`;
    const checkDigit = calculateCheckDigit(sevenDigits);
    const fullNumber = `${sevenDigits}${checkDigit}`;

    if (!reservedSet.has(fullNumber) && !isSovereignProtectedNumber(fullNumber)) {
      return {
        sanadNumber: fullNumber,
        tier: 'STANDARD_GIFT',
        isGift: true,
        issuedAt: new Date().toISOString(),
      };
    }
  }
  throw new Error('NUMBER_POOL_BUSY');
}

// 7. تطبيع أرقام الجوال الدولية والمحلية (GSM + CDMA + E.164)
function normalizePhoneNumber(countryCode, rawPhone) {
  const cleanCode = toAsciiDigits(countryCode).replace(/[^\d]/g, '');
  let cleanPhone = toAsciiDigits(rawPhone).replace(/[^\d]/g, '');
  if (!cleanPhone) return '';
  if (cleanPhone.startsWith('0')) cleanPhone = cleanPhone.slice(1);
  if (!cleanCode && cleanPhone.length < 8) return '';
  return cleanCode ? `+${cleanCode}${cleanPhone}` : `+${cleanPhone}`;
}

// 8. إصدار رمز تفعيل رسمي بصلاحية 5 دقائق وصياغة مؤسسية دولية
function createVerificationPayload({ userName, phoneE164, channelName } = {}) {
  const otpCode = String(crypto.randomInt(100000, 999999));
  const expiresAt = Date.now() + PROTOCOL_CONFIG.OTP_EXPIRY_SECONDS * 1000;
  const safeChannel = String(channelName || 'رسالة نصية رسمية').trim() || 'رسالة نصية رسمية';
  const safeUser = String(userName || '').trim();

  const recipientPart = safeUser ? ` [${safeUser}]` : '';
  const officialMessage =
    `منظومة سند للاتصالات والهوية الرقمية${recipientPart}: رمز التحقق الآلي الخاص بكم هو [${otpCode}]، ` +
    `وهو صالح لمدة 5 دقائق (300 ثانية). تم توجيه الإشعار عبر [${safeChannel}]. ` +
    `يُرجى عدم مشاركة هذا الرمز مع أي طرف حفاظاً على أمن حسابكم.`;

  return {
    otpCode,
    phoneE164: String(phoneE164 || '').trim(),
    channelName: safeChannel,
    expiresInSeconds: PROTOCOL_CONFIG.OTP_EXPIRY_SECONDS,
    expiresAt,
    officialMessage,
  };
}

module.exports = {
  SOVEREIGN_ADMIN_CODES,
  PROTOCOL_CONFIG,
  calculateCheckDigit,
  validateSanadNumber,
  classifyNumberTier,
  generateStandardGiftNumber,
  normalizePhoneNumber,
  createVerificationPayload,
};