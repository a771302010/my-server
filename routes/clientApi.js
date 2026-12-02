const crypto = require('crypto');
const { state, saveState, TIER_CATALOG } = require('../core/store');
const validators = require('../core/validators');
const { sendAutoPbxWelcome } = require('../services/pbxService');
const { createPermanentSession, findSession } = require('../services/sessionService');

function fallbackValidateContact({ email, phone }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPhone = String(phone || '').trim();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
  const digits = cleanPhone.replace(/\D/g, '');
  const phoneValid = digits.length >= 7 && digits.length <= 15;

  if (!emailValid && !phoneValid) {
    return {
      ok: false,
      code: 'CONTACT_REQUIRED',
      message: 'يجب إدخال بريد إلكتروني صحيح أو رقم جوال صحيح.'
    };
  }

  return {
    ok: true,
    email: emailValid ? cleanEmail : '',
    phone: phoneValid ? cleanPhone : '',
    primaryChannel: emailValid ? 'email' : 'phone',
    targetAddress: emailValid ? cleanEmail : cleanPhone
  };
}

function safeNormalizeEmail(email) {
  if (typeof validators.normalizeEmail === 'function') {
    return validators.normalizeEmail(email);
  }
  return String(email || '').trim().toLowerCase();
}

function safeNormalizePhone(phone) {
  if (typeof validators.normalizePhone === 'function') {
    return validators.normalizePhone(phone);
  }
  return String(phone || '').trim();
}

function safeValidateContact(input) {
  if (typeof validators.validateContactRule === 'function') {
    return validators.validateContactRule(input);
  }
  return fallbackValidateContact(input);
}

function generateUniqueCardNumber(cardsObj) {
  for (let i = 0; i < 50; i += 1) {
    const suffix = String(crypto.randomInt(100000, 1000000));
    const cardNumber = `88${suffix}`;
    if (!cardsObj || !cardsObj[cardNumber]) {
      return cardNumber;
    }
  }
  return `88${String(Date.now()).slice(-6)}`;
}

function generateFourDigitCode() {
  return String(crypto.randomInt(1000, 10000));
}

function cleanDeviceId(rawId) {
  const v = String(rawId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return v.length >= 8 ? v : '';
}

async function handleClientApi({ req, pathname, method, query, body, sendJson }) {
  if (pathname === '/api/client/request-number' && method === 'POST') {
    try {
      const catalog = TIER_CATALOG && typeof TIER_CATALOG === 'object' ? TIER_CATALOG : {
        ESS: { code: 'ESS', cardPrefix: 'SIM-ESS', label: 'القياسية الأساسية', priceUsd: 0, freeEligible: true },
        SLV: { code: 'SLV', cardPrefix: 'SIM-SLV', label: 'الفضية', priceUsd: 2.5, freeEligible: false },
        GLD: { code: 'GLD', cardPrefix: 'SIM-GLD', label: 'الذهبية', priceUsd: 5, freeEligible: false },
        DMD: { code: 'DMD', cardPrefix: 'SIM-DMD', label: 'الماسية والخاصة VIP', priceUsd: 10, freeEligible: false }
      };

      const requestedTier = String((body && body.tier) || 'ESS').trim().toUpperCase();
      const tierInfo = catalog[requestedTier] || catalog.ESS;

      const contactCheck = safeValidateContact({
        email: body && body.email,
        phone: body && body.phone
      });
      if (!contactCheck.ok) {
        return sendJson(400, {
          ok: false,
          code: contactCheck.code || 'CONTACT_REQUIRED',
          message: contactCheck.message || 'يرجى إدخال بريد إلكتروني أو رقم جوال صحيح.'
        });
      }

      const normEmail = contactCheck.email ? safeNormalizeEmail(contactCheck.email) : '';
      const normPhone = contactCheck.phone ? safeNormalizePhone(contactCheck.phone).replace(/\D/g, '') : '';
      const deviceId = cleanDeviceId(body && body.deviceId);
      const subscriberName = body && body.subscriberName ? String(body.subscriberName).trim() : '';

      state.freeClaimsByEmail = state.freeClaimsByEmail || {};
      state.freeClaimsByPhone = state.freeClaimsByPhone || {};
      state.freeClaimsByDevice = state.freeClaimsByDevice || {};
      state.paidOrders = Array.isArray(state.paidOrders) ? state.paidOrders : [];
      state.cards = state.cards && typeof state.cards === 'object' ? state.cards : {};

      const alreadyClaimedFree =
        Boolean(normEmail && state.freeClaimsByEmail[normEmail]) ||
        Boolean(normPhone && state.freeClaimsByPhone[normPhone]) ||
        Boolean(deviceId && state.freeClaimsByDevice[deviceId]);

      if (!tierInfo.freeEligible || alreadyClaimedFree) {
        const reason = !tierInfo.freeEligible
          ? `فئة (${tierInfo.label} - ${tierInfo.code}) فئة مدفوعة بسعر $${tierInfo.priceUsd}.`
          : 'تم استخدام حصة الرقم القياسي المجاني (رقم واحد فقط) مسبقاً؛ أي رقم إضافي يكون بمقابل مالي.';

        const order = {
          orderId: 'ORD-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
          tier: tierInfo.code,
          tierLabel: tierInfo.label,
          priceUsd: tierInfo.priceUsd > 0 ? tierInfo.priceUsd : 2.5,
          subscriberName,
          email: normEmail || null,
          phone: contactCheck.phone || null,
          deviceId: deviceId || null,
          status: 'pending_payment',
          reason,
          createdAt: new Date().toISOString()
        };

        state.paidOrders.unshift(order);
        if (state.paidOrders.length > 500) {
          state.paidOrders = state.paidOrders.slice(0, 500);
        }
        saveState();

        return sendJson(402, {
          ok: false,
          requiresPayment: true,
          code: !tierInfo.freeEligible ? 'PAID_TIER_REQUIRED' : 'FREE_QUOTA_EXCEEDED',
          message: `${reason} تم تسجيل طلبك برقم مرجعي (${order.orderId}) بانتظار إتمام الدفع.`,
          order
        });
      }

      const cardNumber = generateUniqueCardNumber(state.cards);
      const code = generateFourDigitCode();

      state.cards[cardNumber] = {
        cardNumber,
        code,
        tier: 'ESS',
        tierLabel: catalog.ESS.label,
        priceUsd: 0,
        freeIssued: true,
        subscriberName,
        email: normEmail || null,
        phone: contactCheck.phone || null,
        createdAt: new Date().toISOString()
      };

      if (normEmail) state.freeClaimsByEmail[normEmail] = cardNumber;
      if (normPhone) state.freeClaimsByPhone[normPhone] = cardNumber;
      if (deviceId) state.freeClaimsByDevice[deviceId] = cardNumber;

      saveState();

      return sendJson(200, {
        ok: true,
        freeIssued: true,
        tier: 'ESS',
        message: 'تم إصدار رقمك القياسي المجاني (رقم واحد فقط) مع رمز تفعيل من 4 أرقام.',
        card: {
          cardNumber,
          code,
          tier: 'ESS',
          tierLabel: catalog.ESS.label,
          priceUsd: 0
        }
      });
    } catch (err) {
      console.error('[CLIENT-API] request-number error:', err && err.stack ? err.stack : err);
      return sendJson(500, {
        ok: false,
        code: 'REQUEST_NUMBER_FAILED',
        message: 'تعذر معالجة طلب الرقم حالياً، يرجى المحاولة مرة أخرى.'
      });
    }
  }

  if (pathname === '/api/session/activate' && method === 'POST') {
    const cleanCard = String((body && body.cardNumber) || '').trim();
    const cleanCode = String((body && body.code) || '').trim();

    if (!cleanCard || !cleanCode) {
      return sendJson(400, {
        ok: false,
        code: 'MISSING_CARD_OR_CODE',
        message: 'يرجى إدخال رقم البطاقة ورمز التفعيل.'
      });
    }

    const card = state.cards[cleanCard];
    if (!card || String(card.code || '').trim() !== cleanCode) {
      return sendJson(401, {
        ok: false,
        code: 'INVALID_CARD_OR_CODE',
        message: 'رقم البطاقة أو رمز التفعيل غير صحيح.'
      });
    }

    const contactCheck = safeValidateContact({
      email: body && body.email,
      phone: body && body.phone
    });
    if (!contactCheck.ok) {
      return sendJson(400, {
        ok: false,
        code: contactCheck.code,
        message: contactCheck.message
      });
    }

    const resolvedName = String((body && body.subscriberName) || card.subscriberName || '').trim();
    card.activated = true;
    card.permanent = true;
    card.activatedAt = card.activatedAt || new Date().toISOString();
    card.subscriberName = resolvedName;
    card.email = contactCheck.email;
    card.phone = contactCheck.phone;
    card.primaryChannel = contactCheck.primaryChannel;
    card.targetAddress = contactCheck.targetAddress;

    const welcomeDispatch = await sendAutoPbxWelcome({
      cardNumber: cleanCard,
      subscriberName: resolvedName,
      email: contactCheck.email,
      phone: contactCheck.phone,
      primaryChannel: contactCheck.primaryChannel,
      targetAddress: contactCheck.targetAddress
    });

    const session = createPermanentSession({
      cardNumber: cleanCard,
      code: cleanCode,
      contactCheck,
      subscriberName: resolvedName
    });

    return sendJson(200, {
      ok: true,
      activated: true,
      permanent: true,
      hideOnboarding: true,
      message: 'مبروك، تم تفعيل الخدمة بنجاح وتثبيتها بشكل دائم.',
      welcomeDispatch,
      session
    });
  }

  if (pathname === '/api/session/status' && method === 'GET') {
    const token = String(query.get('token') || '').trim();
    const cardNumber = String(query.get('cardNumber') || '').trim();
    const session = findSession({ token, cardNumber });

    if (!session || !session.activated) {
      return sendJson(200, {
        ok: true,
        activated: false,
        hideOnboarding: false,
        session: null
      });
    }

    session.activated = true;
    session.permanent = true;
    session.hideOnboarding = true;
    session.lastSeenAt = new Date().toISOString();
    saveState();

    return sendJson(200, {
      ok: true,
      activated: true,
      permanent: true,
      hideOnboarding: true,
      session: {
        token: session.token,
        cardNumber: session.cardNumber,
        subscriberName: session.subscriberName,
        primaryChannel: session.primaryChannel,
        targetAddress: session.targetAddress,
        activated: true,
        permanent: true,
        hideOnboarding: true
      }
    });
  }

  if (pathname === '/api/client/workspace' && method === 'GET') {
    const token = String(query.get('token') || '').trim();
    const cardNumber = String(query.get('cardNumber') || '').trim();
    const session = findSession({ token, cardNumber });

    if (!session || !session.activated) {
      return sendJson(401, {
        ok: false,
        message: 'الحساب غير مفعّل بعد.'
      });
    }

    return sendJson(200, {
      ok: true,
      session,
      radio: state.radio,
      marketAndWeather: state.marketAndWeather,
      messages: state.messages.slice(-30)
    });
  }

  if (pathname === '/api/client/messages' && method === 'POST') {
    const token = String((body && body.token) || '').trim();
    const cardNumber = String((body && body.cardNumber) || '').trim();
    const text = String((body && body.text) || '').trim();
    const session = findSession({ token, cardNumber });

    if (!session || !session.activated) {
      return sendJson(401, { ok: false, message: 'غير مصرح بإرسال الرسائل قبل التفعيل.' });
    }
    if (!text) {
      return sendJson(400, { ok: false, message: 'نص الرسالة مطلوب.' });
    }

    const msg = {
      id: 'MSG-' + crypto.randomBytes(3).toString('hex').toUpperCase(),
      sender: session.subscriberName || `بطاقة ${session.cardNumber}`,
      text,
      createdAt: new Date().toISOString()
    };
    state.messages.push(msg);
    if (state.messages.length > 200) {
      state.messages = state.messages.slice(-200);
    }
    saveState();

    return sendJson(200, { ok: true, messageItem: msg });
  }

  return false;
}

module.exports = { handleClientApi };
