'use strict';

const MIN_PHONE_DIGITS = 7;
const MAX_PHONE_DIGITS = 15;
const MAX_EMAIL_LENGTH = 254;
const SUBSCRIBER_NUMBER_LENGTH = 8;
const SUBSCRIBER_NUMBER_PREFIX = '88';
const CHAIRMAN_CARD_NUMBER = '88888888';
const ACTIVATION_CODE_LENGTH = 4;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function normalizeEmail(email) {
  return toAsciiDigits(email).trim().toLowerCase();
}

function isValidEmail(email) {
  const v = normalizeEmail(email);
  if (!v || v.length > MAX_EMAIL_LENGTH || v.includes('..')) return false;
  return EMAIL_REGEX.test(v);
}

function normalizePhone(phone) {
  const ascii = toAsciiDigits(phone).trim();
  if (!ascii) return '';
  const hasLeadingPlus = ascii.startsWith('+');
  const digitsOnly = ascii.replace(/\D/g, '');
  if (!digitsOnly) return '';
  return hasLeadingPlus ? `+${digitsOnly}` : digitsOnly;
}

function isValidPhone(phone) {
  const digits = normalizePhone(phone).replace(/\D/g, '');
  return digits.length >= MIN_PHONE_DIGITS && digits.length <= MAX_PHONE_DIGITS;
}

// الرقم من 8 أرقام يبدأ بـ 88
function normalizeSubscriberNumber(rawNumber) {
  return toAsciiDigits(rawNumber).replace(/\D/g, '').slice(0, SUBSCRIBER_NUMBER_LENGTH);
}

function isValidSubscriberNumber(rawNumber) {
  const normalized = normalizeSubscriberNumber(rawNumber);
  return (
    normalized.length === SUBSCRIBER_NUMBER_LENGTH &&
    normalized.startsWith(SUBSCRIBER_NUMBER_PREFIX)
  );
}

function isChairmanCard(rawNumber) {
  return normalizeSubscriberNumber(rawNumber) === CHAIRMAN_CARD_NUMBER;
}

// كود التفعيل من 4 أرقام
function normalizeActivationCode(rawCode) {
  return toAsciiDigits(rawCode).replace(/\D/g, '').slice(0, ACTIVATION_CODE_LENGTH);
}

function isValidActivationCode(rawCode) {
  const normalized = normalizeActivationCode(rawCode);
  return /^\d{4}$/.test(normalized);
}

/**
 * القاعدة النظامية للاتصال:
 * - إذا وُجد بريد إلكتروني صحيح: الجوال اختياري.
 * - إذا لم يوجد بريد إلكتروني: رقم الجوال ضروري وإجباري.
 */
function validateContactRule({ email, phone } = {}) {
  const cleanEmail = normalizeEmail(email);
  const cleanPhone = normalizePhone(phone);
  const hasEmail = Boolean(cleanEmail);
  const hasPhone = Boolean(cleanPhone);

  if (!hasEmail && !hasPhone) {
    return {
      ok: false,
      code: 'CONTACT_REQUIRED',
      message: 'يرجى إدخال البريد الإلكتروني، أو إدخال رقم الجوال إذا لم يوجد بريد إلكتروني.'
    };
  }

  if (hasEmail && !isValidEmail(cleanEmail)) {
    return {
      ok: false,
      code: 'INVALID_EMAIL',
      message: 'صيغة البريد الإلكتروني غير صحيحة.'
    };
  }

  if (!hasEmail && !isValidPhone(cleanPhone)) {
    return {
      ok: false,
      code: 'PHONE_REQUIRED_WHEN_NO_EMAIL',
      message: 'رقم الجوال ضروري وصحيح عند عدم إدخال بريد إلكتروني.'
    };
  }

  if (hasPhone && !isValidPhone(cleanPhone)) {
    return {
      ok: false,
      code: 'INVALID_PHONE',
      message: 'رقم الجوال المدخل غير صحيح.'
    };
  }

  const validEmail = hasEmail ? cleanEmail : null;
  const validPhone = hasPhone ? cleanPhone : null;

  return {
    ok: true,
    email: validEmail,
    phone: validPhone,
    primaryChannel: validEmail ? 'email' : 'phone',
    targetAddress: validEmail || validPhone
  };
}

module.exports = {
  CHAIRMAN_CARD_NUMBER,
  normalizeEmail,
  isValidEmail,
  normalizePhone,
  isValidPhone,
  normalizeSubscriberNumber,
  isValidSubscriberNumber,
  isChairmanCard,
  normalizeActivationCode,
  isValidActivationCode,
  validateContactRule
};