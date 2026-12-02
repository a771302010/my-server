function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

function isValidEmail(email) {
  const v = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function normalizePhone(phone) {
  return String(phone || '').replace(/[^\d+]/g, '').trim();
}

function isValidPhone(phone) {
  const digits = normalizePhone(phone).replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

/**
 * القاعدة النظامية للاتصال:
 * - إذا وُجد بريد إلكتروني صحيح: الجوال اختياري.
 * - إذا لم يوجد بريد إلكتروني: رقم الجوال ضروري وإجباري.
 */
function validateContactRule({ email, phone }) {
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

  return {
    ok: true,
    email: cleanEmail || null,
    phone: cleanPhone || null,
    primaryChannel: hasEmail ? 'email' : 'phone',
    targetAddress: hasEmail ? cleanEmail : cleanPhone
  };
}

module.exports = {
  normalizeEmail,
  isValidEmail,
  normalizePhone,
  isValidPhone,
  validateContactRule
};
