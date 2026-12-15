const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_DIR = __dirname;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".ico": "image/x-icon"
};

const store = {
  otps: new Map(), // key -> { code, target, channel, tier, countryCode, subscriberName, expiresAt }
  cards: new Map(), // targetOrId -> cardObj
  messages: [],
  preferences: {
    language: "ar",
    preferredTab: "messages",
    customTabsOrder: ["messages", "contacts", "closed_rooms", "business", "settings"]
  },
  waDeliveryStatuses: new Map(), // whatsappMessageId -> statusRecord
  waMessageIdByLocalId: new Map(), // localMessageId -> whatsappMessageId
  localIdByWaMessageId: new Map() // whatsappMessageId -> localMessageId
};

const TIER_PREFIXES = {
  TIER_1: "SN1",
  TIER_2: "SN2",
  TIER_2_5: "SN25",
  TIER_5: "SN50",
  TIER_10_VIP: "SNVIP"
};

function normalizeTargetKey(raw = "") {
  return String(raw || "").trim().toLowerCase();
}

function normalizePhoneDigits(rawTarget = "") {
  const digits = String(rawTarget || "").replace(/[^\d]/g, "");
  return digits.length >= 7 ? digits : "";
}

function formatE164Phone(rawTarget = "") {
  const digits = normalizePhoneDigits(rawTarget);
  return digits ? `+${digits}` : "";
}

function linkWhatsAppMessageId(localId, waMessageId) {
  if (!localId || !waMessageId) return;
  store.waMessageIdByLocalId.set(String(localId), String(waMessageId));
  store.localIdByWaMessageId.set(String(waMessageId), String(localId));
}

function broadcastPacket(wss, payload) {
  if (!wss || !wss.clients) return;
  const raw = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      try {
        client.send(raw);
      } catch (_) {}
    }
  }
}

function updateStoredMessageStatus(wss, { waMessageId, status, timestamp, errorInfo }) {
  const mappedLocalId = store.localIdByWaMessageId.get(waMessageId) || waMessageId;
  const record = {
    whatsappMessageId: waMessageId,
    messageId: mappedLocalId,
    status,
    updatedAt: timestamp ? new Date(Number(timestamp) * 1000).toISOString() : new Date().toISOString(),
    error: errorInfo || null
  };
  store.waDeliveryStatuses.set(waMessageId, record);

  const targetMsg = store.messages.find(
    (m) => String(m.id) === String(mappedLocalId) || String(m.whatsappMessageId) === String(waMessageId)
  );
  if (targetMsg) {
    targetMsg.deliveryStatus = status;
    targetMsg.deliveryUpdatedAt = record.updatedAt;
    if (errorInfo) targetMsg.deliveryError = errorInfo;
  }

  broadcastPacket(wss, {
    type: "message_status",
    ...record
  });

  return record;
}

async function sendEmailOtp({ to, code, subscriberName, tier }) {
  const cleanEmail = String(to || "").trim();
  if (!cleanEmail || !cleanEmail.includes("@")) {
    return { delivered: false, reason: "invalid_email" };
  }

  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL || "SANAD <noreply@sanad.local>";

  if (resendKey) {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [cleanEmail],
        subject: `رمز التحقق لمنظومة سَنَد (SANAD): ${code}`,
        html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.7"><h3>منظومة سَنَد (SANAD)</h3><p>رمز التحقق الخاص بك هو: <strong style="font-size:20px">${code}</strong></p>${subscriberName ? `<p>المستفيد: ${subscriberName}</p>` : ""}${tier ? `<p>الفئة: ${tier}</p>` : ""}</div>`
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { delivered: false, reason: data?.message || `resend_http_${resp.status}` };
    }
    return { delivered: true, channel: "resend_email", id: data?.id || null };
  }

  const emailWebhook = process.env.SANAD_EMAIL_WEBHOOK_URL || process.env.SANAD_OTP_WEBHOOK_URL;
  if (emailWebhook) {
    const resp = await fetch(emailWebhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: cleanEmail, code, subscriberName, tier })
    });
    if (resp.ok) return { delivered: true, channel: "email_webhook" };
    return { delivered: false, reason: `email_webhook_http_${resp.status}` };
  }

  return { delivered: false, reason: "missing_email_provider" };
}

async function sendWhatsAppOtp({ to, code, subscriberName, tier }) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const apiVersion = process.env.WHATSAPP_API_VERSION || "v26.0";
  const templateName = process.env.WHATSAPP_OTP_TEMPLATE_NAME || "";
  const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || "ar";
  const cleanRecipient = normalizePhoneDigits(to);

  if (!token || !phoneNumberId || !cleanRecipient) {
    return { delivered: false, reason: "missing_whatsapp_config_or_phone" };
  }

  const endpoint = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;
  const bodyPayload = templateName
    ? {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanRecipient,
        type: "template",
        template: {
          name: templateName,
          language: { code: templateLang },
          components: [
            {
              type: "body",
              parameters: [{ type: "text", text: String(code) }]
            }
          ]
        }
      }
    : {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanRecipient,
        type: "text",
        text: {
          preview_url: false,
          body: `رمز التحقق الخاص بمنظومة سَنَد (SANAD): ${code}${subscriberName ? ` | المستفيد: ${subscriberName}` : ""}${tier ? ` | الفئة: ${tier}` : ""}`
        }
      };

  const resp = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(bodyPayload)
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return { delivered: false, reason: data?.error?.message || `whatsapp_http_${resp.status}` };
  }

  return {
    delivered: true,
    channel: "whatsapp_cloud_api",
    whatsappMessageId: data?.messages?.[0]?.id || null
  };
}

async function sendWhatsAppTextMessage({ to, text, senderName }) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const apiVersion = process.env.WHATSAPP_API_VERSION || "v26.0";
  const cleanRecipient = normalizePhoneDigits(to);

  if (!token || !phoneNumberId || !cleanRecipient || !text) {
    return { delivered: false, reason: "missing_whatsapp_config_phone_or_text" };
  }

  const endpoint = `https://graph.facebook.com/${encodeURIComponent(apiVersion)}/${encodeURIComponent(phoneNumberId)}/messages`;
  const bodyPayload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: cleanRecipient,
    type: "text",
    text: {
      preview_url: false,
      body: senderName ? `${senderName}: ${text}` : String(text)
    }
  };

  const resp = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(bodyPayload)
  });

  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return { delivered: false, reason: data?.error?.message || `whatsapp_http_${resp.status}` };
  }

  return {
    delivered: true,
    channel: "whatsapp_cloud_api",
    whatsappMessageId: data?.messages?.[0]?.id || null
  };
}

async function sendSmsOtp({ to, code, subscriberName }) {
  const e164To = formatE164Phone(to);
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER;
  const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID;

  const messageBody = `رمز التحقق لمنظومة سَنَد (SANAD): ${code}${subscriberName ? ` - ${subscriberName}` : ""}`;

  if (accountSid && authToken && e164To && (fromNumber || messagingServiceSid)) {
    const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;
    const params = new URLSearchParams({
      To: e164To,
      Body: messageBody
    });
    if (messagingServiceSid) params.set("MessagingServiceSid", messagingServiceSid);
    else params.set("From", fromNumber);

    const basicAuth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
    const resp = await fetch(twilioUrl, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basicAuth}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: params.toString()
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { delivered: false, reason: data?.message || `twilio_http_${resp.status}` };
    }

    return {
      delivered: true,
      channel: "twilio_sms",
      sid: data?.sid || null
    };
  }

  const fallbackWebhook = process.env.SANAD_SMS_WEBHOOK_URL || process.env.SANAD_OTP_WEBHOOK_URL;
  if (fallbackWebhook && e164To) {
    const resp = await fetch(fallbackWebhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: e164To, code, subscriberName, text: messageBody })
    });
    if (resp.ok) return { delivered: true, channel: "sms_webhook" };
    return { delivered: false, reason: `sms_webhook_http_${resp.status}` };
  }

  return { delivered: false, reason: "missing_sms_config_or_phone" };
}

async function sendOtpAcrossChannels({ channel, target, phone, email, code, subscriberName, tier }) {
  const recipientEmail = email || (String(target || "").includes("@") ? String(target).trim() : "");
  const recipientPhone = phone || (!String(target || "").includes("@") ? String(target || "").trim() : "");
  const normalizedChannel = String(channel || "").toLowerCase();

  if (normalizedChannel === "email") {
    const emailRes = await sendEmailOtp({ to: recipientEmail, code, subscriberName, tier });
    if (emailRes.delivered) return emailRes;
    if (recipientPhone) {
      return sendWhatsAppOtp({ to: recipientPhone, code, subscriberName, tier });
    }
    return emailRes;
  }

  if (normalizedChannel === "whatsapp" || normalizedChannel === "social") {
    const waRes = await sendWhatsAppOtp({ to: recipientPhone || target, code, subscriberName, tier });
    if (waRes.delivered) return waRes;
    if (recipientPhone) {
      const smsFallback = await sendSmsOtp({ to: recipientPhone, code, subscriberName });
      if (smsFallback.delivered) return smsFallback;
    }
    return waRes;
  }

  if (normalizedChannel === "sms" || normalizedChannel === "voice_call" || normalizedChannel === "voice") {
    const smsRes = await sendSmsOtp({ to: recipientPhone || target, code, subscriberName });
    if (smsRes.delivered) return smsRes;
    if (recipientPhone) {
      const waFallback = await sendWhatsAppOtp({ to: recipientPhone, code, subscriberName, tier });
      if (waFallback.delivered) return waFallback;
    }
    return smsRes;
  }

  if (recipientEmail) {
    const emailRes = await sendEmailOtp({ to: recipientEmail, code, subscriberName, tier });
    if (emailRes.delivered) return emailRes;
  }
  if (recipientPhone) {
    const waRes = await sendWhatsAppOtp({ to: recipientPhone, code, subscriberName, tier });
    if (waRes.delivered) return waRes;
    return sendSmsOtp({ to: recipientPhone, code, subscriberName });
  }

  return { delivered: false, reason: "no_valid_channel_or_target" };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 5 * 1024 * 1024) {
        reject(new Error("payload_too_large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization"
  });
  res.end(JSON.stringify(payload));
}

function serveStaticFile(res, filePath) {
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(content);
  });
}

let wssRef = null;

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = parsedUrl.pathname;

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    });
    return res.end();
  }

  // 1) التحقق من ملكية Webhook لـ WhatsApp Cloud API
  if (req.method === "GET" && pathname === "/api/webhooks/whatsapp") {
    const mode = parsedUrl.searchParams.get("hub.mode");
    const token = parsedUrl.searchParams.get("hub.verify_token");
    const challenge = parsedUrl.searchParams.get("hub.challenge");
    const expectedToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || "sanad_wa_verify_token";

    if (mode === "subscribe" && token === expectedToken && challenge) {
      res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end(String(challenge));
    }
    return sendJson(res, 403, { ok: false, error: "invalid_webhook_verify_token" });
  }

  // 2) استقبال إشعارات الحالة والرسائل الواردة من WhatsApp Cloud API
  if (req.method === "POST" && pathname === "/api/webhooks/whatsapp") {
    try {
      const body = await readJsonBody(req);
      const entries = Array.isArray(body.entry) ? body.entry : [];
      const updatedStatuses = [];
      const incomingMessages = [];

      for (const entry of entries) {
        const changes = Array.isArray(entry.changes) ? entry.changes : [];
        for (const change of changes) {
          const value = change?.value || {};

          const statuses = Array.isArray(value.statuses) ? value.statuses : [];
          for (const st of statuses) {
            const waId = st?.id;
            const status = st?.status; // sent | delivered | read | failed
            if (!waId || !status) continue;

            const firstErr = Array.isArray(st.errors) && st.errors[0]
              ? `${st.errors[0].code || ""}: ${st.errors[0].title || st.errors[0].message || "failed"}`
              : null;

            const updated = updateStoredMessageStatus(wssRef, {
              waMessageId: waId,
              status,
              timestamp: st.timestamp,
              errorInfo: firstErr
            });
            updatedStatuses.push(updated);
          }

          const msgs = Array.isArray(value.messages) ? value.messages : [];
          const contactsList = Array.isArray(value.contacts) ? value.contacts : [];
          for (const m of msgs) {
            const fromPhone = m?.from || "";
            const contactObj = contactsList.find((c) => c?.wa_id === fromPhone);
            const senderLabel = contactObj?.profile?.name || fromPhone || "WhatsApp";
            const textBody =
              m?.text?.body ||
              m?.button?.text ||
              m?.interactive?.button_reply?.title ||
              m?.interactive?.list_reply?.title ||
              `[${m?.type || "media"}]`;

            const incoming = {
              id: m?.id || `wa-in-${Date.now()}`,
              whatsappMessageId: m?.id || null,
              threadId: "general",
              senderName: senderLabel,
              fromPhone,
              text: textBody,
              direction: "inbound",
              channel: "whatsapp",
              deliveryStatus: "delivered",
              time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
            };

            if (!store.messages.some((x) => String(x.id) === String(incoming.id))) {
              store.messages.push(incoming);
            }

            incomingMessages.push(incoming);
            broadcastPacket(wssRef, {
              type: "new_message",
              message: incoming
            });
          }
        }
      }

      return sendJson(res, 200, {
        ok: true,
        updatedStatusesCount: updatedStatuses.length,
        incomingMessagesCount: incomingMessages.length
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || "invalid_webhook_payload" });
    }
  }

  // 3) استعلام حالة رسالة واتساب بالمعرف
  if (req.method === "GET" && pathname.startsWith("/api/webhooks/whatsapp/status/")) {
    const id = decodeURIComponent(pathname.replace("/api/webhooks/whatsapp/status/", ""));
    const mappedWaId = store.localIdByWaMessageId.get(id) || id;
    return sendJson(res, 200, { ok: true, status: store.waDeliveryStatuses.get(mappedWaId) || null });
  }

  // 4) حالة السيرفر والرسائل والتفضيلات
  if (req.method === "GET" && (pathname === "/api/state" || pathname === "/api/health")) {
    return sendJson(res, 200, {
      ok: true,
      service: "SANAD_RECEIVER",
      timestamp: new Date().toISOString(),
      preferences: store.preferences,
      messages: store.messages.slice(-150)
    });
  }

  if (req.method === "POST" && pathname === "/api/preferences") {
    try {
      const body = await readJsonBody(req);
      store.preferences = {
        ...store.preferences,
        ...body
      };
      return sendJson(res, 200, { ok: true, preferences: store.preferences });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  // 5) طلب رمز التحقق OTP عبر البريد / واتساب / SMS / صوت
  if (req.method === "POST" && pathname === "/api/auth/request-otp") {
    try {
      const body = await readJsonBody(req);
      const target = String(body.target || body.email || body.phone || "").trim();
      if (!target) {
        return sendJson(res, 400, { ok: false, error: "missing_target" });
      }

      const code = body.otpCode && /^\d{4,8}$/.test(String(body.otpCode))
        ? String(body.otpCode)
        : String(crypto.randomInt(100000, 999999));

      const key = normalizeTargetKey(target);
      store.otps.set(key, {
        code,
        target,
        channel: body.channel || "email",
        tier: body.tier || "TIER_1",
        countryCode: body.countryCode || "YE",
        subscriberName: body.subscriberName || "SANAD",
        expiresAt: Date.now() + 10 * 60 * 1000
      });

      const delivery = await sendOtpAcrossChannels({
        channel: body.channel,
        target,
        phone: body.phone,
        email: body.email,
        code,
        subscriberName: body.subscriberName,
        tier: body.tier
      });

      return sendJson(res, 200, {
        ok: true,
        delivered: Boolean(delivery.delivered),
        gatewayDelivered: Boolean(delivery.delivered),
        channelUsed: delivery.channel || body.channel || "otp",
        deliveryDetail: delivery.delivered ? null : delivery.reason
      });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message || "otp_dispatch_failed" });
    }
  }

  // 6) تأكيد الكود وإصدار البطاقة الرقمية (8 أرقام + معرف كامل)
  if (req.method === "POST" && pathname === "/api/auth/verify-card") {
    try {
      const body = await readJsonBody(req);
      const target = String(body.target || body.email || body.phone || "").trim();
      const enteredCode = String(body.code || "").trim();
      const key = normalizeTargetKey(target);
      const pending = store.otps.get(key);

      if (!pending || pending.expiresAt < Date.now() || pending.code !== enteredCode) {
        return sendJson(res, 400, { ok: false, error: "invalid_or_expired_otp" });
      }

      store.otps.delete(key);

      const tier = body.tier || pending.tier || "TIER_1";
      const countryCode = String(body.countryCode || pending.countryCode || "YE").toUpperCase();
      const prefix = TIER_PREFIXES[tier] || "SN1";
      const digits8 = String(crypto.randomInt(10000000, 99999999));
      const fullCardId = `${prefix}-${countryCode}-${digits8}`;

      const card = {
        digits8,
        fullCardId,
        cardNumber: fullCardId,
        tier,
        countryCode,
        holderName: body.subscriberName || pending.subscriberName || "SANAD",
        verifiedTarget: target,
        issuedAt: new Date().toISOString()
      };

      store.cards.set(key, card);
      store.cards.set(fullCardId, card);

      return sendJson(res, 200, {
        ok: true,
        digits8,
        fullCardId,
        cardNumber: fullCardId,
        card
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || "verify_failed" });
    }
  }

  // 7) إرسال الرسائل (داخلي + بث WebSocket + إرسال WhatsApp Cloud API عند وجود رقم هاتف)
  if (req.method === "POST" && pathname === "/api/messages/send") {
    try {
      const body = await readJsonBody(req);
      const msgId = String(body.id || body.messageId || `msg-${Date.now()}`);
      const threadId = String(body.threadId || "general");
      const senderName = String(body.senderName || "SANAD");
      const text = String(body.text || "");
      const phoneCandidate = String(body.recipientPhone || "").trim();

      let whatsappResult = null;
      if (phoneCandidate && normalizePhoneDigits(phoneCandidate) && text) {
        whatsappResult = await sendWhatsAppTextMessage({
          to: phoneCandidate,
          text,
          senderName
        });
        if (whatsappResult.delivered && whatsappResult.whatsappMessageId) {
          linkWhatsAppMessageId(msgId, whatsappResult.whatsappMessageId);
        }
      }

      const msgRecord = {
        id: msgId,
        whatsappMessageId: whatsappResult?.whatsappMessageId || null,
        threadId,
        senderId: body.senderId || "guest",
        senderName,
        text,
        audioDataUrl: body.audioDataUrl || undefined,
        attachmentName: body.attachmentName || undefined,
        attachmentDataUrl: body.attachmentDataUrl || undefined,
        oneTime: Boolean(body.oneTime),
        deliveryStatus: whatsappResult
          ? (whatsappResult.delivered ? "sent" : "failed")
          : "delivered",
        deliveryError: whatsappResult && !whatsappResult.delivered ? whatsappResult.reason : null,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      };

      store.messages.push(msgRecord);
      if (store.messages.length > 300) {
        store.messages = store.messages.slice(-300);
      }

      broadcastPacket(wssRef, {
        type: "new_message",
        message: msgRecord
      });

      return sendJson(res, 200, {
        ok: true,
        message: msgRecord,
        whatsapp: whatsappResult
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || "message_send_failed" });
    }
  }

  // 8) إشارات الاتصال وتصفير البيانات
  if (req.method === "POST" && pathname === "/api/calls/signal") {
    try {
      const body = await readJsonBody(req);
      broadcastPacket(wssRef, { type: "call_signal", signal: body });
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/cards/reset") {
    store.otps.clear();
    store.cards.clear();
    store.messages = [];
    store.waDeliveryStatuses.clear();
    store.waMessageIdByLocalId.clear();
    store.localIdByWaMessageId.clear();
    return sendJson(res, 200, { ok: true });
  }

  // 9) تقديم الملفات الثابتة و index.html
  if (req.method === "GET") {
    const safePath = pathname === "/" ? "/index.html" : pathname;
    const resolved = path.resolve(PUBLIC_DIR, "." + safePath);
    if (resolved.startsWith(PUBLIC_DIR) && fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      return serveStaticFile(res, resolved);
    }
    const fallbackIndex = path.join(PUBLIC_DIR, "index.html");
    if (fs.existsSync(fallbackIndex)) {
      return serveStaticFile(res, fallbackIndex);
    }
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

const wss = new WebSocketServer({ server });
wssRef = wss;

wss.on("connection", (ws) => {
  ws.send(JSON.stringify({ type: "connected", service: "SANAD_RECEIVER" }));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD Receiver listening on port ${PORT}`);
});
