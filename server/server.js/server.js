const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 10000;
const STORE_PATH = path.join(__dirname, "sanad-store.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const RADIO_DIR = path.join(__dirname, "radio");

const app = express();
app.use(express.json({ limit: "25mb" }));

// CORS & headers for Render + Web clients
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Sanad-Id");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// Serve static frontend (supports both ./public and root index.html)
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
}
if (fs.existsSync(path.join(__dirname, "index.html"))) {
  app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));
}
if (fs.existsSync(RADIO_DIR)) {
  app.use("/radio", express.static(RADIO_DIR));
}

const DEFAULT_RADIO = {
  live: true,
  activeIndex: 0,
  tracks: [
    { id: "t1", title: "راديو سَنَد الرسمي — البث المباشر", url: "/radio/track-01.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-01.mp3" },
    { id: "t2", title: "راديو سَنَد الرسمي — البث المباشر", url: "/radio/track-02.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-02.mp3" },
    { id: "t3", title: "راديو سَنَد الرسمي — البث المباشر", url: "/radio/track-03.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-03.mp3" },
    { id: "t4", title: "راديو سَنَد الرسمي — البث المباشر", url: "/radio/track-04.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-04.mp3" }
  ]
};

function loadStore() {
  const initial = {
    otpChallenges: {},
    contacts: {
      "88888888": {
        sanadCode: "88888888",
        name: "الدعم والسنترال الرسمي — سَنَد",
        tier: "TIER_1_VIP_10",
        country: "YE",
        source: "sanad_official_support"
      }
    },
    messages: [],
    auditLogs: [],
    rooms: { "ROOM-8801": { code: "ROOM-8801", name: "غرفة العمليات المغلقة 8801", createdAt: Date.now() } },
    radio: DEFAULT_RADIO
  };

  try {
    if (!fs.existsSync(STORE_PATH)) {
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), "utf8");
      return initial;
    }
    const parsed = JSON.parse(fs.readFileSync(STORE_PATH, "utf8") || "{}");
    return {
      ...initial,
      ...parsed,
      contacts: { ...initial.contacts, ...(parsed.contacts || {}) },
      radio: parsed.radio && Array.isArray(parsed.radio.tracks) && parsed.radio.tracks.length ? parsed.radio : DEFAULT_RADIO
    };
  } catch (_) {
    return initial;
  }
}

let store = loadStore();

function saveStore() {
  try {
    const tmp = STORE_PATH + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, STORE_PATH);
  } catch (err) {
    console.error("Store save error:", err.message);
  }
}

function appendAudit(type, actor, meta = {}) {
  store.auditLogs.push({
    id: "aud_" + crypto.randomBytes(6).toString("hex"),
    type,
    actor: String(actor || "system"),
    meta,
    at: new Date().toISOString()
  });
  if (store.auditLogs.length > 1000) store.auditLogs = store.auditLogs.slice(-1000);
}

const cleanDigits = (v) =>
  String(v || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[^\d]/g, "");

// Health check
app.get("/health", (req, res) => {
  res.json({
    ok: true,
    platform: "Sanad Official Backend",
    version: "20.0.0",
    uptimeSec: Math.floor(process.uptime()),
    contactsCount: Object.keys(store.contacts).length,
    messagesCount: store.messages.length,
    capabilities: {
      resendConfigured: Boolean(process.env.RESEND_API_KEY),
      smtpConfigured: Boolean(process.env.SMTP_HOST),
      whatsappConfigured: Boolean(process.env.WHATSAPP_TOKEN),
      twilioConfigured: Boolean(process.env.TWILIO_ACCOUNT_SID),
      openaiConfigured: Boolean(process.env.OPENAI_API_KEY)
    }
  });
});

// Unified state endpoint expected by index.html -> GET /api/state
app.get("/api/state", (req, res) => {
  const sanadId = cleanDigits(req.query.sanadId || "");
  const messages = sanadId
    ? store.messages.filter(
        (m) =>
          !m.to ||
          cleanDigits(m.from) === sanadId ||
          cleanDigits(m.to) === sanadId ||
          String(m.threadId || "").startsWith("group:") ||
          String(m.threadId || "").startsWith("channel:") ||
          String(m.threadId || "") === "closed_rooms"
      ).slice(-200)
    : store.messages.slice(-100);

  res.json({
    ok: true,
    messages,
    rooms: Object.values(store.rooms || {}),
    radio: store.radio
  });
});

// OTP Request (matches index.html -> POST /api/otp/request)
app.post("/api/otp/request", (req, res) => {
  const { channel = "email", email = "", phone = "", sanadId = "", name = "", tier = "TIER_1_VIP_10" } = req.body || {};
  const isPhone = channel === "whatsapp" || channel === "sms" || channel === "voice";
  const target = isPhone ? cleanDigits(phone) : String(email || "").trim().toLowerCase();
  if (!target) return res.status(400).json({ ok: false, error: "MISSING_TARGET" });

  const challengeId = "otp_" + crypto.randomBytes(8).toString("hex");
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = Date.now() + 10 * 60 * 1000;

  store.otpChallenges[challengeId] = {
    challengeId,
    channel,
    target,
    sanadId: cleanDigits(sanadId),
    name,
    tier,
    code,
    expiresAt,
    verified: false
  };

  appendAudit("otp_requested", target, { channel, tier });
  saveStore();

  // Connect real Resend / SMTP / WhatsApp / Twilio gateway here when env keys are set
  const delivered = false;
  res.json({
    ok: true,
    challengeId,
    channel,
    delivered,
    expiresInSec: 600,
    ...(process.env.NODE_ENV !== "production" || !delivered ? { devCode: code } : {})
  });
});

// OTP Verify (matches index.html -> POST /api/otp/verify)
app.post("/api/otp/verify", (req, res) => {
  const { challengeId = "", channel = "", code = "" } = req.body || {};
  const rec = store.otpChallenges[String(challengeId || "")];
  const cleanCode = cleanDigits(code);

  if (!rec || Date.now() > rec.expiresAt) {
    return res.status(400).json({ ok: false, error: "OTP_EXPIRED_OR_NOT_FOUND" });
  }
  if (channel && rec.channel !== channel) {
    return res.status(400).json({ ok: false, error: "CHANNEL_MISMATCH" });
  }
  if (rec.code !== cleanCode) {
    return res.status(401).json({ ok: false, error: "OTP_INVALID" });
  }

  rec.verified = true;
  appendAudit("otp_verified", rec.target, { channel: rec.channel });
  saveStore();

  res.json({
    ok: true,
    verified: true,
    token: crypto.randomBytes(16).toString("hex")
  });
});

// Upsert Contact / Issued 88 Number (matches index.html -> POST /api/contacts/upsert)
app.post("/api/contacts/upsert", (req, res) => {
  const { sanadCode, name, email, country, tier, source } = req.body || {};
  const code = cleanDigits(sanadCode);
  if (!/^88\d{4,12}$/.test(code)) {
    return res.status(400).json({ ok: false, error: "INVALID_SANAD_CODE" });
  }

  const existing = store.contacts[code] || {};
  store.contacts[code] = {
    ...existing,
    sanadCode: code,
    name: name || existing.name || code,
    email: email || existing.email || "",
    country: country || existing.country || "YE",
    tier: tier || existing.tier || "TIER_2_5",
    source: source || existing.source || "sanad_88",
    updatedAt: new Date().toISOString()
  };

  appendAudit("contact_upsert", code, { tier: store.contacts[code].tier });
  saveStore();
  res.json({ ok: true, contact: store.contacts[code] });
});

app.get("/api/contacts", (req, res) => {
  res.json({ ok: true, contacts: Object.values(store.contacts) });
});

// Send / Sync Message (matches index.html -> POST /api/messages/send)
app.post("/api/messages/send", (req, res) => {
  const { id, threadId = "direct", senderId, recipientPhone = "", text = "", audioUrl = "", attachName = "", silent = false } = req.body || {};
  const from = cleanDigits(senderId) || "88888888";
  const to = cleanDigits(recipientPhone);

  const msgId = id || "m_" + Date.now() + "_" + crypto.randomBytes(3).toString("hex");
  const existingIdx = store.messages.findIndex((m) => m.id === msgId);
  const time = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  const record = {
    id: msgId,
    threadId: String(threadId || "direct"),
    senderId: from,
    recipientPhone: to,
    text,
    audioUrl: audioUrl ? "[audio_payload]" : "",
    attachName,
    silent: Boolean(silent),
    time,
    syncedAt: new Date().toISOString()
  };

  if (existingIdx >= 0) store.messages[existingIdx] = record;
  else store.messages.push(record);

  if (store.messages.length > 5000) store.messages = store.messages.slice(-5000);
  saveStore();

  const wsPayload = {
    type: "new_message",
    silent: Boolean(silent),
    message: {
      id: msgId,
      threadId: record.threadId,
      senderId: from,
      recipientPhone: to,
      text,
      audioUrl: audioUrl || "",
      attachName,
      time,
      synced: true
    }
  };

  if (to && !sendToSanadId(to, wsPayload)) {
    broadcastWs(wsPayload);
  } else {
    broadcastWs(wsPayload);
  }

  res.json({ ok: true, id: msgId, synced: true });
});

// Radio state & control (matches index.html -> GET /api/radio/state)
app.get("/api/radio/state", (req, res) => {
  res.json({ ok: true, radio: store.radio });
});

app.post("/api/radio/state", (req, res) => {
  const { live, activeIndex } = req.body || {};
  if (typeof live === "boolean") store.radio.live = live;
  if (typeof activeIndex === "number" && Number.isFinite(activeIndex)) {
    store.radio.activeIndex = Math.max(0, Math.floor(activeIndex)) % store.radio.tracks.length;
  }
  saveStore();
  broadcastWs({ type: "radio_state", radio: store.radio });
  res.json({ ok: true, radio: store.radio });
});

// AI Studio endpoint (matches index.html -> POST /api/ai/chat)
app.post("/api/ai/chat", async (req, res) => {
  const { prompt = "", mode = "chat", sanadId = "", lang = "ar" } = req.body || {};
  const cleanPrompt = String(prompt || "").trim();
  if (!cleanPrompt) return res.status(400).json({ ok: false, error: "EMPTY_PROMPT" });

  if (process.env.OPENAI_API_KEY) {
    try {
      const systemMsg =
        lang === "en"
          ? `You are the official Sanad AI assistant (mode: ${mode}). Be concise, structured, and helpful.`
          : `أنت المساعد الذكي الرسمي لمنظومة سَنَد (الوضع: ${mode}). أجب بوضوح واحترافية واختصار.`;

      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          messages: [
            { role: "system", content: systemMsg },
            { role: "user", content: cleanPrompt }
          ]
        })
      });
      if (r.ok) {
        const data = await r.json();
        const reply = data?.choices?.[0]?.message?.content?.trim();
        if (reply) return res.json({ ok: true, reply, provider: "openai" });
      }
    } catch (_) {}
  }

  const fallbackReply =
    mode === "summarize"
      ? `ملخص سريع (${sanadId || "سَنَد"}):\n• ${cleanPrompt.slice(0, 260)}${cleanPrompt.length > 260 ? "..." : ""}`
      : mode === "draft"
      ? `مسودة رسمية — منظومة سَنَد:\nالموضوع: ${cleanPrompt}\nنأمل الإحاطة والاعتماد وفق الإجراءات المعتمدة.`
      : mode === "smart_reply"
      ? `اقتراحات رد فورية:\n1) تم الاستلام وجارٍ المتابعة.\n2) نرجو تزويدنا بالتفاصيل النهائية للتأكيد.`
      : `تم استلام طلبك ضمن منظومة سَنَد (${sanadId || "وضع المعاينة"}). اربط OPENAI_API_KEY في متغيرات Render لتفعيل التوليد السحابي المباشر.`;

  res.json({ ok: true, reply: fallbackReply, provider: "local_fallback" });
});

// HTTP + WebSocket Server (supports /ws and root upgrade fallback)
const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
const clientsBySanadId = new Map();

function registerClient(ws, sanadId) {
  const id = cleanDigits(sanadId);
  if (ws._sanadId && clientsBySanadId.has(ws._sanadId)) {
    clientsBySanadId.get(ws._sanadId).delete(ws);
  }
  ws._sanadId = id || "";
  if (id) {
    if (!clientsBySanadId.has(id)) clientsBySanadId.set(id, new Set());
    clientsBySanadId.get(id).add(ws);
  }
}

function sendToSanadId(targetId, payload) {
  const id = cleanDigits(targetId);
  const set = clientsBySanadId.get(id);
  if (!set || !set.size) return false;
  const raw = JSON.stringify(payload);
  for (const client of set) {
    if (client.readyState === 1) {
      try { client.send(raw); } catch (_) {}
    }
  }
  return true;
}

function broadcastWs(payload, excludeWs = null) {
  const raw = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client !== excludeWs && client.readyState === 1) {
      try { client.send(raw); } catch (_) {}
    }
  });
}

server.on("upgrade", (req, socket, head) => {
  const urlPath = (req.url || "").split("?")[0];
  if (urlPath === "/ws" || urlPath === "/") {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  } else {
    socket.destroy();
  }
});

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });

  ws.on("message", (raw) => {
    let payload = null;
    try { payload = JSON.parse(String(raw || "")); } catch (_) { return; }
    if (!payload || !payload.type) return;

    switch (payload.type) {
      case "ping":
        ws.send(JSON.stringify({ type: "pong" }));
        break;
      case "register_sanad":
        registerClient(ws, payload.sanadId);
        ws.send(JSON.stringify({ type: "registered", sanadId: ws._sanadId, ok: true }));
        break;
      case "new_message": {
        const msg = payload.message;
        if (msg?.id && !store.messages.some((m) => m.id === msg.id)) {
          store.messages.push({
            id: msg.id,
            threadId: String(msg.threadId || "direct"),
            senderId: cleanDigits(msg.from || msg.senderId),
            recipientPhone: cleanDigits(msg.to || msg.recipientPhone),
            text: msg.text || "",
            attachName: msg.attachName || "",
            time: msg.time || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            syncedAt: new Date().toISOString()
          });
          if (store.messages.length > 5000) store.messages = store.messages.slice(-5000);
          saveStore();
        }
        const target = cleanDigits(msg?.to || msg?.recipientPhone);
        if (target && !sendToSanadId(target, payload)) {
          broadcastWs(payload, ws);
        }
        break;
      }
      case "call_signal": {
        const target = cleanDigits(payload.signal?.to);
        if (target && !sendToSanadId(target, payload)) {
          broadcastWs(payload, ws);
        }
        break;
      }
      default:
        break;
    }
  });

  ws.on("close", () => {
    if (ws._sanadId && clientsBySanadId.has(ws._sanadId)) {
      clientsBySanadId.get(ws._sanadId).delete(ws);
    }
  });
});

const heartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    try { ws.ping(); } catch (_) {}
  });
}, 25000);

wss.on("close", () => clearInterval(heartbeat));

server.listen(PORT, () => {
  console.log(`Sanad Official Server running on port ${PORT}`);
});
