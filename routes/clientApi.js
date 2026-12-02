const crypto = require('crypto');
const { state, saveState } = require('../core/store');
const { validateContactRule } = require('../core/validators');
const { sendAutoPbxWelcome } = require('../services/pbxService');
const {
  createPermanentSession,
  resolvePermanentSession,
  toClientSafeSession
} = require('../services/sessionService');

async function handleClientApi({ pathname, method, query, body, sendJson }) {
  // تفعيل دائم للعميل
  if (pathname === '/api/session/activate' && method === 'POST') {
    const cleanCard = String(body.cardNumber || '').trim();
    const cleanCode = String(body.code || '').trim();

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

    const contactCheck = validateContactRule({ email: body.email, phone: body.phone });
    if (!contactCheck.ok) {
      return sendJson(400, {
        ok: false,
        code: contactCheck.code,
        message: contactCheck.message
      });
    }

    const resolvedName = String(body.subscriberName || card.subscriberName || '').trim();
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
      welcomeChannel: welcomeDispatch.channel,
      welcomeTarget: welcomeDispatch.target,
      session: toClientSafeSession(session)
    });
  }

  // فحص حالة البقاء مفعّلاً دائماً
  if (pathname === '/api/session/status' && method === 'GET') {
    const session = resolvePermanentSession({
      token: query.get('token'),
      cardNumber: query.get('cardNumber')
    });

    if (!session) {
      return sendJson(200, {
        ok: true,
        activated: false,
        hideOnboarding: false,
        session: null
      });
    }

    return sendJson(200, {
      ok: true,
      activated: true,
      permanent: true,
      hideOnboarding: true,
      session: toClientSafeSession(session)
    });
  }

  // قراءة ملخص الخدمات المفعلة للعميل (الرسائل، الراديو، الطقس والأسواق)
  if (pathname === '/api/client/workspace' && method === 'GET') {
    const session = resolvePermanentSession({
      token: query.get('token'),
      cardNumber: query.get('cardNumber')
    });
    if (!session) {
      return sendJson(401, {
        ok: false,
        code: 'ACTIVATION_REQUIRED',
        message: 'يرجى تفعيل الحساب أولاً للوصول إلى مساحة المشترك.'
      });
    }

    return sendJson(200, {
      ok: true,
      session: toClientSafeSession(session),
      messages: state.messages.slice(-40),
      radio: state.radio,
      marketAndWeather: state.marketAndWeather
    });
  }

  // إرسال رسالة داخل مساحة المشترك المفعّل
  if (pathname === '/api/client/messages' && method === 'POST') {
    const session = resolvePermanentSession({
      token: body.token,
      cardNumber: body.cardNumber
    });
    if (!session) {
      return sendJson(401, {
        ok: false,
        code: 'ACTIVATION_REQUIRED',
        message: 'الحساب غير مفعّل.'
      });
    }

    const text = String(body.text || '').trim();
    if (!text) {
      return sendJson(400, { ok: false, message: 'نص الرسالة مطلوب.' });
    }

    const msg = {
      id: 'MSG-' + crypto.randomBytes(4).toString('hex').toUpperCase(),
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
