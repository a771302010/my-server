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

const TIER_CODES = {
  TIER_1: "S1",
  TIER_2: "S2",
  TIER_2_5: "SB",
  TIER_5: "SP",
  TIER_10_VIP: "SV"
};

const store = {
  otps: new Map(),
  cards: new Map(),
  contacts: new Map(),
  messages: [],
  webhookEvents: [],
  callSessions: new Map(),
  activeRooms: new Map(),
  connectedClients: new Map(),
  preferences: {
    language: "ar",
    preferredTab: "messages",
    customTabsOrder: ["messages", "contacts", "closed_rooms", "business", "settings"]
  },
  waDeliveryStatuses: new Map(),
  waMessageIdByLocalId: new Map(),
  localIdByWaMessageId: new Map()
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

function generateSecureOtp() {
  return String(crypto.randomInt(100000, 999999));
}

function buildSanadProtocolCode(tier = "TIER_1", countryCode = "YE") {
  const cleanTier = TIER_CODES[tier] ? tier : "TIER_1";
  const tag = TIER_CODES[cleanTier];
  const cc = String(countryCode || "YE").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 2) || "YE";

  if (cleanTier === "TIER_10_VIP") {
    const vipSeq = ["77777", "88888", "99999", "70707", "80808", "90909"];
    const picked = vipSeq[crypto.randomInt(0, vipSeq.length)];
    return `SND-${tag}-${cc}-${picked}`;
  }
  if (cleanTier === "TIER_5" || cleanTier === "TIER_2_5" || cleanTier === "TIER_2") {
    const seq = String(crypto.randomInt(100000, 999999));
    return `SND-${tag}-${cc}-${seq}`;
  }
  const basicNum = String(crypto.randomInt(10000000, 99999999));
  return `SND-${tag}-${cc}-${basicNum}`;
}

function upsertUnifiedContact({ sanadCode, name, phone, email, tier, countryCode, source = "card_issued" }) {
  const cleanCode = String(sanadCode || "").trim();
  if (!cleanCode) return null;

  const existing = store.contacts.get(cleanCode) || {
    sanadCode: cleanCode,
    cardNumber: cleanCode,
    name: cleanCode,
    phone: "",
    email: "",
    tier: tier || "TIER_1",
    countryCode: countryCode || "YE",
    source,
    createdAt: new Date().toISOString()
  };

  const updated = {
    ...existing,
    sanadCode: cleanCode,
    cardNumber: cleanCode,
    name: name ? String(name).trim() : existing.name,
    phone: phone ? String(phone).trim() : existing.phone,
    email: email ? String(email).trim() : existing.email,
    tier: tier || existing.tier,
    countryCode: countryCode || existing.countryCode,
    updatedAt: new Date().toISOString()
  };

  store.contacts.set(cleanCode, updated);
  return updated;
}

function getOrCreateRoom(roomId = "SANAD-MAIN") {
  const cleanId = String(roomId || "SANAD-MAIN").trim();
  if (!store.activeRooms.has(cleanId)) {
    store.activeRooms.set(cleanId, {
      roomId: cleanId,
      title: cleanId,
      broadcasterSanadId: null,
      active: false,
      peers: new Set()
    });
  }
  return store.activeRooms.get(cleanId);
}

function linkMessageId(localId, externalId) {
  if (!localId || !externalId) return;
  store.waMessageIdByLocalId.set(String(localId), String(externalId));
  store.localIdByWaMessageId.set(String(externalId), String(localId));
}

let wssRef = null;

function broadcastPacket(wss, payload, filterFn = null) {
  const targetWss = wss || wssRef;
  if (!targetWss || !targetWss.clients) return;
  const raw = JSON.stringify(payload);
  for (const client of targetWss.clients) {
    if (client.readyState === 1) {
      const meta = store.connectedClients.get(client._sanadSocketId);
      if (!filterFn || filterFn(meta || { ws: client })) {
        try {
          client.send(raw);
        } catch (_) {}
      }
    }
  }
}

function sendToSanadId(targetSanadId, payload) {
  if (!targetSanadId || !wssRef || !wssRef.clients) return;
  const raw = JSON.stringify(payload);
  for (const client of wssRef.clients) {
    const meta = store.connectedClients.get(client._sanadSocketId);
    if (client.readyState === 1 && meta && meta.sanadId === String(targetSanadId)) {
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

function recordWebhookEvent(source, payload) {
  const entry = {
    id: `wh-${Date.now()}-${crypto.randomInt(100, 999)}`,
    source,
    receivedAt: new Date().toISOString(),
    payload
  };
  store.webhookEvents.unshift(entry);
  if (store.webhookEvents.length > 100) {
    store.webhookEvents = store.webhookEvents.slice(0, 100);
  }
  return entry;
}

async function sendEmailOtp({ to, code, subscriberName, tier }) {
  const cleanEmail = String(to || "").trim();
  if (!cleanEmail || !cleanEmail.includes("@")) {
    return { delivered: false, reason: "invalid_email" };
  }

  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL || process.env.MAIL_FROM || "SANAD <noreply@sanad.local>";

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
        html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.7"><h3>منظومة سَنَد الذكية الرقمية</h3><p>رمز التحقق الخاص بك هو: <strong style="font-size:20px">${code}</strong></p>${subscriberName ? `<p>المستفيد: ${subscriberName}</p>` : ""}${tier ? `<p>الفئة: ${tier}</p>` : ""}</div>`
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { delivered: false, reason: data?.message || `resend_http_${resp.status}` };
    }
    return { delivered: true, channel: "email", id: data?.id || null };
  }

  const emailWebhook = process.env.SANAD_EMAIL_WEBHOOK_URL || process.env.SANAD_OTP_WEBHOOK_URL;
  if (emailWebhook) {
    const resp = await fetch(emailWebhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: cleanEmail, code, subscriberName, tier })
    });
    if (resp.ok) return { delivered: true, channel: "email" };
    return { delivered: false, reason: `email_webhook_http_${resp.status}` };
  }

  return { delivered: false, reason: "email_gateway_not_configured" };
}

async function sendSocialOtp({ to, code, subscriberName, tier }) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const apiVersion = process.env.WHATSAPP_API_VERSION || "v26.0";
  const templateName = process.env.WHATSAPP_OTP_TEMPLATE_NAME || "";
  const templateLang = process.env.WHATSAPP_OTP_TEMPLATE_LANG || "ar";
  const cleanRecipient = normalizePhoneDigits(to);

  if (!token || !phoneNumberId || !cleanRecipient) {
    return { delivered: false, reason: "social_gateway_not_configured" };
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
          body: `رمز التحقق الخاص بمنظومة سَنَد الذكية الرقمية: ${code}${subscriberName ? ` | المستفيد: ${subscriberName}` : ""}${tier ? ` | الفئة: ${tier}` : ""}`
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
    return { delivered: false, reason: data?.error?.message || `social_http_${resp.status}` };
  }

  return {
    delivered: true,
    channel: "social",
    externalMessageId: data?.messages?.[0]?.id || null
  };
}

async function sendSocialTextMessage({ to, text, senderName }) {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const apiVersion = process.env.WHATSAPP_API_VERSION || "v26.0";
  const cleanRecipient = normalizePhoneDigits(to);

  if (!token || !phoneNumberId || !cleanRecipient || !text) {
    return { delivered: false, reason: "social_gateway_not_configured" };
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
    return { delivered: false, reason: data?.error?.message || `social_http_${resp.status}` };
  }

  return {
    delivered: true,
    channel: "social",
    externalMessageId: data?.messages?.[0]?.id || null
  };
}

async function sendSmsOtp({ to, code, subscriberName }) {
  const e164To = formatE164Phone(to);
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_FROM;
  const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID;

  const messageBody = `رمز التحقق لمنظومة سَنَد الذكية الرقمية: ${code}${subscriberName ? ` - ${subscriberName}` : ""}`;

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
      return { delivered: false, reason: data?.message || `sms_http_${resp.status}` };
    }

    return {
      delivered: true,
      channel: "sms",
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
    if (resp.ok) return { delivered: true, channel: "sms" };
    return { delivered: false, reason: `sms_webhook_http_${resp.status}` };
  }

  return { delivered: false, reason: "sms_gateway_not_configured" };
}

async function sendVoiceCallOtp({ to, code }) {
  const e164To = formatE164Phone(to);
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const fromNumber = process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_FROM;

  if (accountSid && authToken && e164To && fromNumber) {
    const spokenDigits = String(code).split("").join(" ");
    const twiml = `<Response><Say language="ar" voice="Polly.Zeina">مرحباً بك في منظومة سَنَد. رمز التحقق الخاص بك هو: ${spokenDigits}. أكرر: ${spokenDigits}.</Say></Response>`;
    const callUrl = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Calls.json`;
    const params = new URLSearchParams({
      To: e164To,
      From: fromNumber,
      Twiml: twiml
    });
    const basicAuth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
    const resp = await fetch(callUrl, {
      method: "POST",
      headers: {
        Authorization: `Basic ${basicAuth}`,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: params.toString()
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { delivered: false, reason: data?.message || `voice_http_${resp.status}` };
    }
    return { delivered: true, channel: "voice", callSid: data?.sid || null };
  }

  const voiceWebhook = process.env.SANAD_VOICE_WEBHOOK_URL || process.env.SANAD_OTP_WEBHOOK_URL;
  if (voiceWebhook && e164To) {
    const resp = await fetch(voiceWebhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: e164To, code, channel: "voice" })
    });
    if (resp.ok) return { delivered: true, channel: "voice" };
    return { delivered: false, reason: `voice_webhook_http_${resp.status}` };
  }

  return { delivered: false, reason: "voice_gateway_not_configured" };
}

async function sendOtpAcrossChannels({ channel, target, phone, email, code, subscriberName, tier }) {
  const recipientEmail = email || (String(target || "").includes("@") ? String(target).trim() : "");
  const recipientPhone = phone || (!String(target || "").includes("@") ? String(target || "").trim() : "");
  const normalizedChannel = String(channel || "").toLowerCase();

  if (normalizedChannel === "email") {
    return sendEmailOtp({ to: recipientEmail, code, subscriberName, tier });
  }

  if (normalizedChannel === "social" || normalizedChannel === "whatsapp") {
    const socialRes = await sendSocialOtp({ to: recipientPhone || target, code, subscriberName, tier });
    if (socialRes.delivered) return socialRes;
    if (recipientEmail) {
      const mailRes = await sendEmailOtp({ to: recipientEmail, code, subscriberName, tier });
      if (mailRes.delivered) return mailRes;
    }
    return socialRes;
  }

  if (normalizedChannel === "sms") {
    return sendSmsOtp({ to: recipientPhone || target, code, subscriberName });
  }

  if (normalizedChannel === "voice_call" || normalizedChannel === "voice") {
    const voiceRes = await sendVoiceCallOtp({ to: recipientPhone || target, code });
    if (voiceRes.delivered) return voiceRes;
    return sendSmsOtp({ to: recipientPhone || target, code, subscriberName });
  }

  if (recipientEmail) {
    return sendEmailOtp({ to: recipientEmail, code, subscriberName, tier });
  }
  if (recipientPhone) {
    return sendSocialOtp({ to: recipientPhone, code, subscriberName, tier });
  }

  return { delivered: false, reason: "no_valid_channel_or_target" };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 10 * 1024 * 1024) {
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
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Sanad-Admin-Key"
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

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = parsedUrl.pathname;

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Sanad-Admin-Key"
    });
    return res.end();
  }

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

  if (req.method === "POST" && pathname === "/api/webhooks/whatsapp") {
    try {
      const body = await readJsonBody(req);
      recordWebhookEvent("whatsapp", body);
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
            const status = st?.status;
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
            const senderLabel = contactObj?.profile?.name || fromPhone || "SANAD";
            const textBody =
              m?.text?.body ||
              m?.button?.text ||
              m?.interactive?.button_reply?.title ||
              m?.interactive?.list_reply?.title ||
              `[${m?.type || "media"}]`;

            const incoming = {
              id: m?.id || `in-${Date.now()}`,
              whatsappMessageId: m?.id || null,
              threadId: "general",
              senderName: senderLabel,
              fromPhone,
              text: textBody,
              direction: "inbound",
              channel: "social",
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

  if (req.method === "POST" && pathname === "/api/webhooks/events") {
    try {
      const body = await readJsonBody(req);
      const saved = recordWebhookEvent(body.source || "external_gateway", body);
      if (body.message && body.message.text) {
        const msg = {
          id: body.message.id || saved.id,
          threadId: body.message.threadId || "general",
          sender: body.message.sender || body.source || "SANAD",
          text: String(body.message.text),
          deliveryStatus: "delivered",
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        };
        store.messages.push(msg);
        broadcastPacket(wssRef, { type: "new_message", message: msg });
      }
      return sendJson(res, 200, { ok: true, eventId: saved.id });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || "invalid_webhook_event" });
    }
  }

  if (req.method === "GET" && pathname === "/api/webhooks/events") {
    return sendJson(res, 200, { ok: true, events: store.webhookEvents.slice(0, 30) });
  }

  if (req.method === "GET" && pathname.startsWith("/api/webhooks/whatsapp/status/")) {
    const id = decodeURIComponent(pathname.replace("/api/webhooks/whatsapp/status/", ""));
    const mappedWaId = store.localIdByWaMessageId.get(id) || id;
    return sendJson(res, 200, { ok: true, status: store.waDeliveryStatuses.get(mappedWaId) || null });
  }

  if (req.method === "GET" && (pathname === "/api/state" || pathname === "/api/health")) {
    return sendJson(res, 200, {
      ok: true,
      service: "SANAD_UNIFIED_SERVER",
      timestamp: new Date().toISOString(),
      connections: store.connectedClients.size,
      contacts: Array.from(store.contacts.values()),
      activeRooms: Array.from(store.activeRooms.values()).map((r) => ({
        roomId: r.roomId,
        title: r.title,
        active: r.active,
        broadcasterSanadId: r.broadcasterSanadId,
        peerCount: r.peers.size
      })),
      gateways: {
        social: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
        email: Boolean(process.env.RESEND_API_KEY || process.env.SANAD_EMAIL_WEBHOOK_URL || process.env.SANAD_OTP_WEBHOOK_URL),
        sms: Boolean((process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && (process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_FROM || process.env.TWILIO_MESSAGING_SERVICE_SID)) || process.env.SANAD_SMS_WEBHOOK_URL || process.env.SANAD_OTP_WEBHOOK_URL),
        voice: Boolean((process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && (process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_FROM)) || process.env.SANAD_VOICE_WEBHOOK_URL || process.env.SANAD_OTP_WEBHOOK_URL)
      },
      preferences: store.preferences,
      messages: store.messages.slice(-150)
    });
  }

  if (req.method === "GET" && pathname === "/api/contacts") {
    return sendJson(res, 200, {
      ok: true,
      contacts: Array.from(store.contacts.values())
    });
  }

  if (req.method === "POST" && pathname === "/api/contacts/upsert") {
    try {
      const body = await readJsonBody(req);
      const code = String(body.sanadCode || body.cardNumber || "").trim();
      if (!code) {
        return sendJson(res, 400, { ok: false, error: "missing_sanad_code" });
      }
      const contact = upsertUnifiedContact({
        sanadCode: code,
        name: body.name || code,
        phone: body.phone || "",
        email: body.email || "",
        tier: body.tier || "TIER_1",
        countryCode: body.countryCode || "YE",
        source: body.source || "manual_or_phone_import"
      });
      broadcastPacket(wssRef, { type: "contact_updated", contact });
      return sendJson(res, 200, { ok: true, contact });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || "contact_save_failed" });
    }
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

  if (req.method === "POST" && pathname === "/api/auth/request-otp") {
    try {
      const body = await readJsonBody(req);
      const target = String(body.target || body.email || body.phone || "").trim();
      if (!target) {
        return sendJson(res, 400, { ok: false, error: "missing_target" });
      }

      const code = generateSecureOtp();
      const key = normalizeTargetKey(target);
      const tier = body.tier || "TIER_1";
      const countryCode = String(body.countryCode || "YE").toUpperCase();
      const protocolCode = buildSanadProtocolCode(tier, countryCode);

      store.otps.set(key, {
        code,
        target,
        channel: body.channel || "email",
        tier,
        countryCode,
        protocolCode,
        subscriberName: body.subscriberName || "سَنَد",
        attempts: 0,
        expiresAt: Date.now() + 15 * 60 * 1000
      });

      const delivery = await sendOtpAcrossChannels({
        channel: body.channel,
        target,
        phone: body.phone,
        email: body.email,
        code,
        subscriberName: body.subscriberName,
        tier
      });

      return sendJson(res, 200, {
        ok: true,
        code: delivery.delivered ? undefined : code,
        protocolCode,
        delivered: Boolean(delivery.delivered),
        gatewayDelivered: Boolean(delivery.delivered),
        channelUsed: delivery.channel || body.channel || "email",
        deliveryDetail: delivery.delivered ? "dispatched" : delivery.reason,
        expiresInSec: 900
      });
    } catch (err) {
      return sendJson(res, 500, { ok: false, error: err.message || "otp_dispatch_failed" });
    }
  }

  if (req.method === "POST" && pathname === "/api/auth/verify-card") {
    try {
      const body = await readJsonBody(req);
      const target = String(body.target || body.email || body.phone || "").trim();
      const enteredCode = String(body.code || "").trim();
      const key = normalizeTargetKey(target);
      const pending = store.otps.get(key);

      if (!pending) {
        return sendJson(res, 400, { ok: false, error: "otp_not_found_or_request_new_code" });
      }
      if (pending.expiresAt < Date.now()) {
        store.otps.delete(key);
        return sendJson(res, 400, { ok: false, error: "expired_otp" });
      }
      if (pending.attempts >= 5) {
        store.otps.delete(key);
        return sendJson(res, 429, { ok: false, error: "too_many_attempts" });
      }

      pending.attempts += 1;
      if (!enteredCode || pending.code !== enteredCode) {
        return sendJson(res, 401, { ok: false, error: "invalid_otp" });
      }

      store.otps.delete(key);

      const tier = body.tier || pending.tier || "TIER_1";
      const countryCode = String(body.countryCode || pending.countryCode || "YE").toUpperCase();
      const protocolCode = pending.protocolCode || buildSanadProtocolCode(tier, countryCode);
      const codeTag = TIER_CODES[tier] || "S1";
      const holderName = body.subscriberName || pending.subscriberName || "سَنَد";

      const card = {
        protocolCode,
        cardNumber: protocolCode,
        fullCardId: protocolCode,
        codeTag,
        tier,
        countryCode,
        holderName,
        welcomeMessage: "مرحباً بكم في سَنَد — بطاقة رقمية موثّقة بكود سَنَد النظامي",
        issuedAt: new Date().toISOString()
      };

      store.cards.set(key, card);
      store.cards.set(protocolCode, card);

      const autoSavedContact = upsertUnifiedContact({
        sanadCode: protocolCode,
        name: holderName,
        phone: !target.includes("@") ? target : "",
        email: target.includes("@") ? target : "",
        tier,
        countryCode,
        source: "card_verified_auto"
      });

      broadcastPacket(wssRef, { type: "contact_updated", contact: autoSavedContact });

      return sendJson(res, 200, {
        ok: true,
        protocolCode,
        cardNumber: protocolCode,
        fullCardId: protocolCode,
        welcomeMessage: card.welcomeMessage,
        card,
        contact: autoSavedContact
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || "verify_failed" });
    }
  }

  if (req.method === "POST" && pathname === "/api/messages/send") {
    try {
      const body = await readJsonBody(req);
      const msgId = String(body.id || body.messageId || `msg-${Date.now()}`);
      const threadId = String(body.threadId || "general");
      const senderName = String(body.senderName || "سَنَد");
      const text = String(body.text || "");
      const phoneCandidate = String(body.recipientPhone || "").trim();

      let externalResult = null;
      if (phoneCandidate && normalizePhoneDigits(phoneCandidate) && text) {
        externalResult = await sendSocialTextMessage({
          to: phoneCandidate,
          text,
          senderName
        });
        if (externalResult.delivered && externalResult.externalMessageId) {
          linkMessageId(msgId, externalResult.externalMessageId);
        }
      }

      const msgRecord = {
        id: msgId,
        whatsappMessageId: externalResult?.externalMessageId || null,
        threadId,
        senderId: body.senderId || "guest",
        senderName,
        recipientPhone: phoneCandidate || undefined,
        text,
        audioDataUrl: body.audioDataUrl || undefined,
        attachmentName: body.attachmentName || undefined,
        attachmentDataUrl: body.attachmentDataUrl || undefined,
        oneTime: Boolean(body.oneTime),
        deliveryStatus: externalResult
          ? (externalResult.delivered ? "sent" : "delivered")
          : "delivered",
        deliveryError: externalResult && !externalResult.delivered ? externalResult.reason : null,
        channelNotice: externalResult && externalResult.delivered ? "external_channel_sent" : null,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      };

      store.messages.push(msgRecord);
      if (store.messages.length > 300) {
        store.messages = store.messages.slice(-300);
      }

      if (phoneCandidate) {
        sendToSanadId(phoneCandidate, { type: "new_message", message: msgRecord });
        broadcastPacket(wssRef, { type: "new_message", message: msgRecord }, (c) => c.sanadId === body.senderId);
      } else {
        broadcastPacket(wssRef, { type: "new_message", message: msgRecord });
      }

      return sendJson(res, 200, {
        ok: true,
        message: msgRecord,
        external: externalResult
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || "message_send_failed" });
    }
  }

  if (req.method === "POST" && pathname === "/api/messages/action") {
    try {
      const body = await readJsonBody(req);
      const msgId = String(body.messageId || "");
      const action = String(body.action || "");
      if (!msgId || !action) {
        return sendJson(res, 400, { ok: false, error: "missing_action_or_id" });
      }

      const idx = store.messages.findIndex((m) => String(m.id) === msgId);
      if (action === "delete_both") {
        if (idx !== -1) store.messages.splice(idx, 1);
      } else if (idx !== -1) {
        if (action === "star") store.messages[idx].starred = !store.messages[idx].starred;
        if (action === "pin") store.messages[idx].pinned = !store.messages[idx].pinned;
      }

      broadcastPacket(wssRef, {
        type: "message_action",
        messageId: msgId,
        action,
        starred: idx !== -1 ? Boolean(store.messages[idx].starred) : false,
        pinned: idx !== -1 ? Boolean(store.messages[idx].pinned) : false
      });

      return sendJson(res, 200, { ok: true, messageId: msgId, action });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message || "action_failed" });
    }
  }

  if (req.method === "POST" && pathname === "/api/calls/signal") {
    try {
      const body = await readJsonBody(req);
      const action = body.action || "start";
      const mode = body.mode || "direct";
      const callKind = body.callKind || "audio";
      const sessionId = String(body.sessionId || body.roomCode || body.to || "sanad-call");
      const targetRoom = getOrCreateRoom(body.roomCode || body.to || "SANAD-MAIN");

      if (action === "broadcast_start") {
        targetRoom.active = true;
        targetRoom.title = body.title || targetRoom.roomId;
        targetRoom.broadcasterSanadId = body.from || null;
      } else if (action === "broadcast_stop") {
        targetRoom.active = false;
        targetRoom.broadcasterSanadId = null;
      }

      const signalPacket = {
        action,
        mode,
        callKind,
        from: body.from || null,
        to: body.to || "SANAD",
        roomCode: targetRoom.roomId,
        title: targetRoom.title,
        broadcastActive: targetRoom.active,
        sdp: body.sdp || null,
        candidate: body.candidate || null,
        sessionId,
        at: new Date().toISOString()
      };

      if (action === "end") {
        store.callSessions.delete(sessionId);
      } else {
        store.callSessions.set(sessionId, signalPacket);
      }

      if (body.to && mode === "direct") {
        sendToSanadId(body.to, { type: "call_signal", signal: signalPacket, ...signalPacket });
      } else {
        broadcastPacket(wssRef, { type: "call_signal", signal: signalPacket, ...signalPacket }, (c) => !body.from || c.sanadId !== body.from);
      }

      return sendJson(res, 200, {
        ok: true,
        signal: signalPacket,
        room: { roomId: targetRoom.roomId, active: targetRoom.active, title: targetRoom.title }
      });
    } catch (err) {
      return sendJson(res, 400, { ok: false, error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/cards/reset") {
    const adminKey = String(req.headers["x-sanad-admin-key"] || "");
    const expectedAdminKey = String(process.env.SANAD_ADMIN_RESET_KEY || "");
    if (!expectedAdminKey || adminKey !== expectedAdminKey) {
      return sendJson(res, 403, {
        ok: false,
        error: "global_reset_disabled_for_clients"
      });
    }
    store.otps.clear();
    store.cards.clear();
    store.contacts.clear();
    store.messages = [];
    store.waDeliveryStatuses.clear();
    store.waMessageIdByLocalId.clear();
    store.localIdByWaMessageId.clear();
    return sendJson(res, 200, { ok: true, resetByAdmin: true });
  }

  if (pathname.startsWith("/api/")) {
    return sendJson(res, 404, { ok: false, error: "api_route_not_found" });
  }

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
  const socketId = "sock-" + crypto.randomBytes(6).toString("hex");
  ws._sanadSocketId = socketId;
  store.connectedClients.set(socketId, { ws, sanadId: null, roomId: null, role: "member" });
  ws.send(JSON.stringify({ type: "connected", service: "SANAD_UNIFIED_SERVER", socketId }));

  ws.on("message", (rawData) => {
    let pkt = null;
    try {
      pkt = JSON.parse(String(rawData || "{}"));
    } catch (_) {
      return;
    }
    if (!pkt || typeof pkt !== "object") return;

    const client = store.connectedClients.get(socketId);
    if (!client) return;

    if (pkt.type === "register_sanad") {
      client.sanadId = pkt.sanadId ? String(pkt.sanadId).trim() : null;
      if (pkt.roomId) {
        client.roomId = String(pkt.roomId).trim();
        const room = getOrCreateRoom(client.roomId);
        if (client.sanadId) room.peers.add(client.sanadId);
      }
      ws.send(JSON.stringify({ type: "registered", socketId, sanadId: client.sanadId }));
      return;
    }

    if (pkt.type === "join_room") {
      const roomId = String(pkt.roomId || "SANAD-MAIN").trim();
      client.roomId = roomId;
      const room = getOrCreateRoom(roomId);
      if (client.sanadId) room.peers.add(client.sanadId);
      broadcastPacket(wssRef, {
        type: "room_peer_joined",
        roomId,
        sanadId: client.sanadId,
        peerCount: room.peers.size,
        broadcastActive: room.active,
        title: room.title
      });
      return;
    }

    if (pkt.type === "webrtc_offer" || pkt.type === "webrtc_answer" || pkt.type === "ice_candidate") {
      const forwardPayload = {
        ...pkt,
        from: client.sanadId || pkt.from || socketId
      };
      if (pkt.to) {
        sendToSanadId(pkt.to, forwardPayload);
      } else if (pkt.roomId || client.roomId) {
        const rid = String(pkt.roomId || client.roomId);
        broadcastPacket(wssRef, forwardPayload, (c) => c.ws !== ws && (!c.roomId || c.roomId === rid));
      } else {
        broadcastPacket(wssRef, forwardPayload, (c) => c.ws !== ws);
      }
      return;
    }

    if (pkt.type === "broadcast_state") {
      const roomId = String(pkt.roomId || client.roomId || "SANAD-MAIN").trim();
      const room = getOrCreateRoom(roomId);
      room.active = Boolean(pkt.active);
      room.title = pkt.title || room.title;
      room.broadcasterSanadId = room.active ? (client.sanadId || pkt.from || socketId) : null;
      broadcastPacket(wssRef, {
        type: "broadcast_state",
        roomId,
        active: room.active,
        title: room.title,
        broadcasterSanadId: room.broadcasterSanadId
      });
    }
  });

  ws.on("close", () => {
    const client = store.connectedClients.get(socketId);
    if (client && client.roomId && store.activeRooms.has(client.roomId)) {
      const room = store.activeRooms.get(client.roomId);
      if (client.sanadId) room.peers.delete(client.sanadId);
      if (room.broadcasterSanadId && room.broadcasterSanadId === client.sanadId) {
        room.active = false;
        room.broadcasterSanadId = null;
        broadcastPacket(wssRef, { type: "broadcast_state", roomId: room.roomId, active: false, title: room.title });
      }
    }
    store.connectedClients.delete(socketId);
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD Unified Server listening on port ${PORT}`);
});
