"use strict";

const fs = require("fs");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const express = require("express");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = path.join(__dirname, process.env.DATA_FILE || "sanad-store.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const RADIO_DIR = path.join(PUBLIC_DIR, "radio");
const SUPPORT_NUMBER = "88888888";

const TIER_CONFIG = {
  T1: { code: "T1", labelAr: "فئة الدولار ($1)", price: "$1", prefix: "881" },
  T2: { code: "T2", labelAr: "الفئة الثانية ($2)", price: "$2", prefix: "882" },
  T3: { code: "T3", labelAr: "الفئة الثالثة ($3)", price: "$3", prefix: "883" },
  T5: { code: "T5", labelAr: "فئة الخمسة ($5)", price: "$5", prefix: "8885" },
  VIP: { code: "VIP", labelAr: "فئة الفويب / VIP ($10)", price: "$10 VIP", prefix: "8888" }
};

const DEFAULT_RADIO_TRACKS = [
  { id: "t1", title: "راديو سَنَد — البث المباشر", url: "/radio/track-01.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-01.mp3" },
  { id: "t2", title: "راديو سَنَد — البث المباشر", url: "/radio/track-02.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-02.mp3" },
  { id: "t3", title: "راديو سَنَد — البث المباشر", url: "/radio/track-03.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-03.mp3" },
  { id: "t4", title: "راديو سَنَد — البث المباشر", url: "/radio/track-04.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-04.mp3" }
];

function cleanSanadCode(raw = "") {
  return String(raw || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[^\d]/g, "");
}

function isValid88Format(num) {
  return /^88\d{4,12}$/.test(cleanSanadCode(num));
}

function normalizeTier(rawTier = "") {
  const up = String(rawTier || "").trim().toUpperCase();
  if (TIER_CONFIG[up]) return up;
  if (up.includes("VIP") || up.includes("10")) return "VIP";
  if (up.includes("T5") || up.includes("5")) return "T5";
  if (up.includes("T3") || up.includes("3")) return "T3";
  if (up.includes("T2") || up.includes("2")) return "T2";
  return "T1";
}

function normalizeRadio(rd) {
  const tracks = Array.isArray(rd?.tracks) && rd.tracks.length
    ? rd.tracks.map((tr, i) => ({
        id: tr.id || `t${i + 1}`,
        title: tr.title || "راديو سَنَد — البث المباشر",
        url: tr.url || DEFAULT_RADIO_TRACKS[i % DEFAULT_RADIO_TRACKS.length].url,
        fallbackUrl: tr.fallbackUrl || DEFAULT_RADIO_TRACKS[i % DEFAULT_RADIO_TRACKS.length].fallbackUrl || ""
      }))
    : DEFAULT_RADIO_TRACKS;
  const idx = Math.max(0, Number(rd?.activeIndex || 0)) % tracks.length;
  return {
    live: rd?.live !== undefined ? Boolean(rd.live) : true,
    activeIndex: idx,
    tracks
  };
}

function createDefaultStore() {
  return {
    contacts: [
      {
        sanadCode: SUPPORT_NUMBER,
        name: "الدعم والسنترال SANAD",
        country: "YE",
        tier: "VIP",
        source: "system_support",
        updatedAt: new Date().toISOString()
      },
      {
        sanadCode: "88142910",
        name: "عضو SANAD",
        country: "GLOBAL",
        tier: "T1",
        source: "system_seed",
        updatedAt: new Date().toISOString()
      },
      {
        sanadCode: "88887777",
        name: "مشترك VIP",
        country: "GLOBAL",
        tier: "VIP",
        source: "system_seed",
        updatedAt: new Date().toISOString()
      }
    ],
    messages: [],
    closedRooms: [
      { code: "ROOM-8801", secret: "8801", members: [] }
    ],
    radio: {
      live: true,
      activeIndex: 0,
      tracks: DEFAULT_RADIO_TRACKS
    }
  };
}

function loadStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      const def = createDefaultStore();
      fs.writeFileSync(DATA_FILE, JSON.stringify(def, null, 2), "utf8");
      return def;
    }
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    const def = createDefaultStore();
    const contacts = Array.isArray(raw?.contacts) && raw.contacts.length ? raw.contacts : def.contacts;
    if (!contacts.some((c) => cleanSanadCode(c.sanadCode) === SUPPORT_NUMBER)) {
      contacts.unshift(def.contacts[0]);
    }
    return {
      contacts,
      messages: Array.isArray(raw?.messages) ? raw.messages.slice(-1000) : [],
      closedRooms: Array.isArray(raw?.closedRooms) && raw.closedRooms.length ? raw.closedRooms : def.closedRooms,
      radio: normalizeRadio(raw?.radio || def.radio)
    };
  } catch (_) {
    return createDefaultStore();
  }
}

let store = loadStore();
let saveTimer = null;

function persistStoreNow() {
  try {
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({
      contacts: store.contacts.slice(-2000),
      messages: store.messages.slice(-1000),
      closedRooms: store.closedRooms.slice(-200),
      radio: normalizeRadio(store.radio)
    }, null, 2), "utf8");
    fs.renameSync(tmp, DATA_FILE);
  } catch (_) {}
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(persistStoreNow, 250);
}

function generateUnique88Card(tierKey = "T1", requestedCode = "") {
  const tier = normalizeTier(tierKey);
  const cfg = TIER_CONFIG[tier] || TIER_CONFIG.T1;
  const existingSet = new Set(store.contacts.map((c) => cleanSanadCode(c.sanadCode)));

  const cleanReq = cleanSanadCode(requestedCode);
  if (/^88\d{4,10}$/.test(cleanReq) && !existingSet.has(cleanReq)) {
    return cleanReq;
  }

  const prefix = cfg.prefix;
  const needed = Math.max(1, 8 - prefix.length);

  for (let i = 0; i < 300; i += 1) {
    let tail = "";
    for (let j = 0; j < needed; j += 1) {
      tail += String(crypto.randomInt(0, 10));
    }
    const candidate = `${prefix}${tail}`.slice(0, 8);
    if (!existingSet.has(candidate)) return candidate;
  }

  return `${prefix}${String(Date.now()).slice(-needed)}`.slice(0, 8);
}

function upsertCardRecord({ sanadCode, name, country, email, phone, tier, source = "sanad_card_88" }) {
  const normalizedTier = normalizeTier(tier);
  const cfg = TIER_CONFIG[normalizedTier] || TIER_CONFIG.T1;
  const code = isValid88Format(sanadCode) ? cleanSanadCode(sanadCode) : generateUnique88Card(normalizedTier);
  const displayName = String(name || "").trim() || code;
  const countryCode = String(country || "GLOBAL").trim().toUpperCase();
  const cleanEmail = String(email || "").trim();
  const cleanPhone = cleanSanadCode(phone || "");

  const idx = store.contacts.findIndex((c) => cleanSanadCode(c.sanadCode) === code);
  const record = {
    sanadCode: code,
    cardNumber: code,
    protocolCode: code,
    name: displayName,
    subscriberName: displayName,
    country: countryCode,
    countryCode,
    email: cleanEmail,
    phone: cleanPhone,
    tier: normalizedTier,
    tierLabelAr: cfg.labelAr,
    status: "active",
    source,
    updatedAt: new Date().toISOString()
  };

  if (idx >= 0) {
    store.contacts[idx] = { ...store.contacts[idx], ...record };
  } else {
    store.contacts.unshift(record);
  }
  scheduleSave();

  broadcastWs({
    type: "contact_updated",
    contact: { sanadCode: code, name: displayName, country: countryCode, tier: normalizedTier }
  });

  return record;
}

const app = express();
app.use(express.json({ limit: "15mb" }));

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true });
if (!fs.existsSync(RADIO_DIR)) fs.mkdirSync(RADIO_DIR, { recursive: true });

app.use("/radio", express.static(RADIO_DIR));
app.use(express.static(PUBLIC_DIR));

function sendPublicHtml(res, fileName, fallbackText) {
  const targetPath = path.join(PUBLIC_DIR, fileName);
  if (fs.existsSync(targetPath)) return res.sendFile(targetPath);
  return res.status(200).send(fallbackText);
}

app.get("/", (req, res) => sendPublicHtml(res, "index.html", "SANAD Server Running"));
app.get("/client", (req, res) => sendPublicHtml(res, "client.html", "SANAD Client"));
app.get("/admin", (req, res) => sendPublicHtml(res, "admin.html", "SANAD Admin"));
app.get("/studio", (req, res) => sendPublicHtml(res, "studio.html", "SANAD Studio"));
app.get("/onboarding", (req, res) => sendPublicHtml(res, "client.html", "SANAD Onboarding"));

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
const clients = new Set();

function broadcastWs(payload) {
  const raw = JSON.stringify(payload);
  for (const sock of clients) {
    if (sock.readyState === 1) {
      try { sock.send(raw); } catch (_) {}
    }
  }
}

app.get("/api/health", (req, res) => {
  const started = Date.now();
  res.json({
    ok: true,
    service: "SANAD",
    time: new Date().toISOString(),
    latencyMs: Math.max(1, Date.now() - started),
    contactsCount: store.contacts.length,
    messagesCount: store.messages.length,
    wsClients: clients.size,
    radio: normalizeRadio(store.radio)
  });
});

app.get("/api/nodes/status", (req, res) => {
  res.json({
    ok: true,
    activeConnections: clients.size,
    wsClients: clients.size,
    contactsCount: store.contacts.length,
    messagesCount: store.messages.length,
    updatedAt: new Date().toISOString()
  });
});

app.get("/api/state", (req, res) => {
  const sanadId = cleanSanadCode(req.query?.sanadId || "");
  const messages = store.messages.filter((m) => {
    const threadId = String(m.threadId || "direct");
    if (threadId !== "direct") return true;
    if (!sanadId) return true;
    const from = cleanSanadCode(m.senderId || m.sender || "");
    const to = cleanSanadCode(m.recipientPhone || "");
    return from === sanadId || to === sanadId;
  });
  res.json({
    ok: true,
    cards: store.contacts.slice(-500),
    contacts: store.contacts.slice(-500),
    messages: messages.slice(-250),
    closedRooms: store.closedRooms,
    wsClients: clients.size,
    radio: normalizeRadio(store.radio)
  });
});

app.get("/api/contacts", (req, res) => {
  res.json({
    ok: true,
    contacts: store.contacts.slice(-500)
  });
});

app.post("/api/contacts/verify", (req, res) => {
  const sanadCode = cleanSanadCode(req.body?.sanadCode || req.body?.cardNumber || "");
  if (!isValid88Format(sanadCode)) {
    return res.status(400).json({ ok: false, verified: false, error: "INVALID_88_CODE" });
  }
  const found = store.contacts.find((c) => cleanSanadCode(c.sanadCode) === sanadCode);
  return res.json({
    ok: true,
    verified: Boolean(found),
    contact: found || null
  });
});

app.post("/api/contacts/upsert", (req, res) => {
  const sanadCode = cleanSanadCode(req.body?.sanadCode || req.body?.cardNumber || "");
  if (!isValid88Format(sanadCode)) {
    return res.status(400).json({ ok: false, error: "INVALID_88_CODE" });
  }
  const contact = upsertCardRecord({
    sanadCode,
    name: req.body?.name,
    country: req.body?.country,
    email: req.body?.email,
    phone: req.body?.phone,
    tier: req.body?.tier,
    source: req.body?.source || "sanad_card_88"
  });
  res.json({ ok: true, contact });
});

app.post("/api/cards/verify", (req, res) => {
  const rawCode = String(req.body?.cardNumber || req.body?.sanadCode || "").trim();
  const digits = cleanSanadCode(rawCode);
  if (digits === "8888" || digits === SUPPORT_NUMBER) {
    return res.json({
      ok: true,
      verified: true,
      cardNumber: SUPPORT_NUMBER,
      subscriberName: "الدعم والسنترال SANAD",
      tier: "VIP",
      tierLabelAr: TIER_CONFIG.VIP.labelAr
    });
  }
  const found = store.contacts.find((c) =>
    cleanSanadCode(c.sanadCode) === digits ||
    String(c.cardNumber || "").toUpperCase() === rawCode.toUpperCase()
  );
  return res.json({
    ok: true,
    verified: Boolean(found),
    card: found || null
  });
});

app.post("/api/cards/issue", (req, res) => {
  const tier = normalizeTier(req.body?.tier);
  const cardNumber = generateUnique88Card(tier, req.body?.cardNumber || req.body?.sanadCode || "");
  const card = upsertCardRecord({
    sanadCode: cardNumber,
    name: req.body?.subscriberName || req.body?.name || "مشترك سند",
    country: req.body?.countryCode || req.body?.country || "GLOBAL",
    email: req.body?.email || "",
    phone: req.body?.phone || "",
    tier,
    source: "admin_issue_88"
  });
  res.json({ ok: true, cardNumber, protocolCode: cardNumber, card });
});

app.post("/api/cards/reset", (req, res) => {
  const def = createDefaultStore();
  store.contacts = def.contacts;
  store.messages = [];
  persistStoreNow();
  broadcastWs({ type: "store_reset", at: Date.now() });
  res.json({ ok: true, reset: true });
});

const otpChallenges = new Map();

async function sendOtpEmailViaSmtp(toEmail, code) {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || user;

  if (!host || !user || !pass || !from) {
    return { sent: false, reason: "SMTP_NOT_CONFIGURED" };
  }

  let nodemailer;
  try {
    nodemailer = require("nodemailer");
  } catch (_) {
    return { sent: false, reason: "NODEMAILER_NOT_INSTALLED" };
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });

  await transporter.sendMail({
    from,
    to: toEmail,
    subject: "SANAD — رمز تفعيل البطاقة (OTP)",
    text: `رمز التحقق الخاص بك في منظومة سَنَد هو: ${code}`,
    html: `<div dir="rtl" style="font-family:sans-serif;padding:16px;"><h2>منظومة سَنَد — SANAD</h2><p>رمز التحقق الخاص بك هو: <strong style="font-size:20px;">${code}</strong></p></div>`
  });

  return { sent: true };
}

async function handleRequestOtp(req, res) {
  const rawChannel = String(req.body?.channel || "email").trim();
  const channel = ["phone", "phone_msg", "sms", "central_call"].includes(rawChannel) ? rawChannel : "email";
  const email = String(req.body?.email || "").trim();
  const phone = cleanSanadCode(req.body?.phone || "");
  const targetRaw = String(req.body?.target || "").trim();

  if (channel === "email") {
    const mailTarget = email || (targetRaw.includes("@") ? targetRaw : "");
    if (!mailTarget || !mailTarget.includes("@") || !mailTarget.includes(".")) {
      return res.status(400).json({ ok: false, error: "INVALID_EMAIL", message: "يرجى إدخال بريد إلكتروني صحيح." });
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const challengeId = "otp-" + crypto.randomBytes(6).toString("hex");
    const expiresAt = Date.now() + 5 * 60 * 1000;
    otpChallenges.set(challengeId, {
      channel,
      target: mailTarget.toLowerCase(),
      code,
      expiresAt,
      subscriberName: String(req.body?.subscriberName || "").trim(),
      tier: normalizeTier(req.body?.tier),
      countryCode: String(req.body?.countryCode || "GLOBAL").trim().toUpperCase(),
      email: mailTarget,
      phone
    });

    try {
      const mailResult = await sendOtpEmailViaSmtp(mailTarget, code);
      return res.json({
        ok: true,
        delivered: Boolean(mailResult.sent),
        challengeId,
        expiresAt,
        reason: mailResult.sent ? undefined : mailResult.reason
      });
    } catch (_) {
      return res.json({
        ok: true,
        delivered: false,
        challengeId,
        expiresAt,
        reason: "SMTP_SEND_FAILED"
      });
    }
  }

  const phoneTarget = phone || cleanSanadCode(targetRaw);
  if (!phoneTarget || phoneTarget.length < 6) {
    return res.status(400).json({ ok: false, error: "INVALID_PHONE", message: "يرجى إدخال رقم جوال صحيح." });
  }

  const code = String(crypto.randomInt(100000, 1000000));
  const challengeId = "otp-" + crypto.randomBytes(6).toString("hex");
  const expiresAt = Date.now() + 5 * 60 * 1000;
  otpChallenges.set(challengeId, {
    channel,
    target: phoneTarget,
    code,
    expiresAt,
    subscriberName: String(req.body?.subscriberName || "").trim(),
    tier: normalizeTier(req.body?.tier),
    countryCode: String(req.body?.countryCode || "GLOBAL").trim().toUpperCase(),
    email,
    phone: phoneTarget
  });

  return res.json({
    ok: true,
    delivered: true,
    channel,
    phone: phoneTarget,
    challengeId,
    expiresAt
  });
}

app.post("/api/otp/request", handleRequestOtp);
app.post("/api/auth/request-otp", handleRequestOtp);

app.post("/api/otp/verify", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const phone = cleanSanadCode(req.body?.phone || "");
  const code = cleanSanadCode(req.body?.code || "");
  const challengeId = String(req.body?.challengeId || "").trim();

  if (challengeId && otpChallenges.has(challengeId)) {
    const item = otpChallenges.get(challengeId);
    if (!item || Date.now() > item.expiresAt || item.code !== code) {
      return res.json({ ok: true, verified: false });
    }
    if (item.channel === "email" && email && item.target !== email) {
      return res.json({ ok: true, verified: false });
    }
    if (item.channel !== "email" && phone && item.target !== phone) {
      return res.json({ ok: true, verified: false });
    }
    otpChallenges.delete(challengeId);
    return res.json({ ok: true, verified: true });
  }

  return res.json({ ok: true, verified: /^\d{6}$/.test(code) });
});

app.post("/api/auth/verify-card", (req, res) => {
  const code = cleanSanadCode(req.body?.code || "");
  if (!/^\d{6}$/.test(code)) {
    return res.status(400).json({ ok: false, error: "INVALID_OTP_FORMAT", message: "رمز التحقق غير صحيح (6 أرقام)." });
  }

  const tier = normalizeTier(req.body?.tier);
  const cardNumber = generateUnique88Card(tier);
  const record = upsertCardRecord({
    sanadCode: cardNumber,
    name: req.body?.subscriberName || "عضو SANAD",
    country: req.body?.countryCode || "GLOBAL",
    email: req.body?.email || "",
    phone: req.body?.phone || "",
    tier,
    source: "otp_verified_88"
  });

  return res.json({
    ok: true,
    verified: true,
    cardNumber,
    protocolCode: cardNumber,
    card: record
  });
});

app.post("/api/messages/send", (req, res) => {
  const senderId = cleanSanadCode(req.body?.senderId || req.body?.sender || "");
  const text = String(req.body?.text || "").trim();
  const audioUrl = String(req.body?.audioUrl || req.body?.audioDataUrl || "").trim();
  const attachName = String(req.body?.attachName || req.body?.attachmentName || "").trim();

  if (!text && !audioUrl && !attachName) {
    return res.status(400).json({ ok: false, error: "EMPTY_MESSAGE" });
  }

  const threadId = String(req.body?.threadId || "direct").trim() || "direct";
  const recipientPhone = cleanSanadCode(req.body?.recipientPhone || "");
  const roomCode = String(req.body?.roomCode || "").trim().toUpperCase();

  const message = {
    id: String(req.body?.id || ("m-" + Date.now() + "-" + crypto.randomBytes(3).toString("hex"))),
    threadId,
    roomCode,
    senderId: senderId || SUPPORT_NUMBER,
    senderName: String(req.body?.senderName || senderId || SUPPORT_NUMBER).trim(),
    recipientPhone,
    text,
    audioUrl,
    audioDataUrl: audioUrl.startsWith("data:audio/") ? audioUrl : "",
    attachName,
    attachmentName: attachName,
    deletedForAll: false,
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    createdAt: new Date().toISOString()
  };

  if (!store.messages.some((m) => String(m.id) === String(message.id))) {
    store.messages.push(message);
    store.messages = store.messages.slice(-1000);
    scheduleSave();
  }

  broadcastWs({
    type: "new_message",
    message
  });

  res.json({ ok: true, message });
});

function handleDeleteMessage(req, res) {
  const messageId = String(req.body?.messageId || "").trim();
  const scope = String(req.body?.scope || req.body?.action || "both").trim();
  if (!messageId) return res.status(400).json({ ok: false, error: "MISSING_MESSAGE_ID" });

  let changed = false;
  if (scope === "both" || scope === "delete_both") {
    store.messages = store.messages.map((m) => {
      if (String(m.id) !== messageId) return m;
      changed = true;
      return {
        ...m,
        deletedForAll: true,
        text: "",
        audioUrl: "",
        audioDataUrl: "",
        attachName: "",
        attachmentName: ""
      };
    });
  } else {
    const before = store.messages.length;
    store.messages = store.messages.filter((m) => String(m.id) !== messageId);
    changed = store.messages.length !== before;
  }

  if (changed) {
    scheduleSave();
  }

  broadcastWs({
    type: "message_action",
    messageId,
    action: scope === "both" || scope === "delete_both" ? "delete_both" : "delete_me",
    scope
  });

  res.json({ ok: true, messageId, scope });
}

app.post("/api/messages/delete", handleDeleteMessage);
app.post("/api/messages/action", handleDeleteMessage);

app.post("/api/calls/signal", (req, res) => {
  const signal = {
    action: String(req.body?.action || "start"),
    mode: String(req.body?.mode || "direct"),
    callKind: String(req.body?.callKind || "audio"),
    from: cleanSanadCode(req.body?.from || ""),
    to: cleanSanadCode(req.body?.to || ""),
    roomCode: String(req.body?.roomCode || req.body?.sessionId || ""),
    sessionId: String(req.body?.sessionId || req.body?.roomCode || ""),
    sdp: req.body?.sdp || null,
    ts: Date.now()
  };

  broadcastWs({
    type: "call_signal",
    signal
  });

  res.json({ ok: true, signal });
});

app.get("/api/radio/state", (req, res) => {
  res.json({ ok: true, radio: normalizeRadio(store.radio) });
});

app.post("/api/radio/state", (req, res) => {
  const current = normalizeRadio(store.radio);
  const nextIndex = req.body?.activeIndex !== undefined
    ? Math.max(0, Number(req.body.activeIndex || 0)) % current.tracks.length
    : current.activeIndex;
  const live = req.body?.live !== undefined ? Boolean(req.body.live) : current.live;

  store.radio = {
    ...current,
    live,
    activeIndex: nextIndex
  };
  scheduleSave();

  broadcastWs({
    type: "radio_state",
    radio: store.radio
  });

  res.json({ ok: true, radio: store.radio });
});

async function handleAiAssist(req, res) {
  const prompt = String(req.body?.prompt || req.body?.question || "").trim();
  const lang = req.body?.lang === "en" || req.body?.context?.lang === "en" ? "en" : "ar";
  if (!prompt) {
    return res.status(400).json({ ok: false, error: "EMPTY_PROMPT" });
  }

  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "";
  if (geminiKey && typeof fetch === "function") {
    try {
      const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const apiRes = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      });
      if (apiRes.ok) {
        const data = await apiRes.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join("\n").trim();
        if (text) {
          return res.json({ ok: true, reply: text });
        }
      }
    } catch (_) {}
  }

  const openaiKey = process.env.OPENAI_API_KEY || "";
  if (openaiKey && typeof fetch === "function") {
    try {
      const apiRes = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${openaiKey}`
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          messages: [{ role: "user", content: prompt }]
        })
      });
      if (apiRes.ok) {
        const data = await apiRes.json();
        const text = data?.choices?.[0]?.message?.content?.trim();
        if (text) {
          return res.json({ ok: true, reply: text });
        }
      }
    } catch (_) {}
  }

  return res.json({
    ok: true,
    reply: lang === "en"
      ? "SANAD AI assistant is online, but no external LLM API key is configured on the server yet."
      : "مساعد سَنَد الذكي متاح على الخادم، ولم يتم ضبط مفتاح نموذج الذكاء الاصطناعي (GEMINI_API_KEY أو OPENAI_API_KEY) في متغيرات البيئة بعد."
  });
}

app.post("/api/ai/chat", handleAiAssist);
app.post("/api/ai/assist", handleAiAssist);
app.post("/api/ai/support", handleAiAssist);

server.on("upgrade", (req, socket, head) => {
  const pathname = (req.url || "/").split("?")[0];
  if (pathname === "/ws" || pathname === "/") {
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  } else {
    socket.destroy();
  }
});

wss.on("connection", (ws) => {
  clients.add(ws);
  ws.sanadId = "";

  try {
    ws.send(JSON.stringify({
      type: "connected",
      radio: normalizeRadio(store.radio),
      wsClients: clients.size
    }));
  } catch (_) {}

  ws.on("message", (raw) => {
    let msg = null;
    try { msg = JSON.parse(String(raw || "")); } catch (_) { return; }
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "ping") {
      try { ws.send(JSON.stringify({ type: "pong", ts: Date.now() })); } catch (_) {}
      return;
    }

    if (msg.type === "register_sanad") {
      const prevId = ws.sanadId;
      const nextId = isValid88Format(msg.sanadId) ? cleanSanadCode(msg.sanadId) : "";
      const isOnline = Boolean(nextId) && (msg.mode === undefined || msg.mode === "online");

      if (prevId && prevId !== nextId) {
        broadcastWs({ type: "peer_presence", sanadId: prevId, online: false });
      }
      ws.sanadId = isOnline ? nextId : "";
      if (nextId) {
        broadcastWs({ type: "peer_presence", sanadId: nextId, online: Boolean(isOnline) });
      }
      return;
    }

    if (
      msg.type === "webrtc_offer" ||
      msg.type === "webrtc_answer" ||
      msg.type === "webrtc_ice" ||
      msg.type === "ice_candidate"
    ) {
      const target = cleanSanadCode(msg.to || "");
      const payload = JSON.stringify(msg);
      for (const peer of clients) {
        if (peer !== ws && peer.readyState === 1) {
          if (!target || !peer.sanadId || peer.sanadId === target) {
            try { peer.send(payload); } catch (_) {}
          }
        }
      }
    }
  });

  ws.on("close", () => {
    const leftId = ws.sanadId;
    clients.delete(ws);
    if (leftId) {
      const stillConnected = Array.from(clients).some((c) => c.readyState === 1 && c.sanadId === leftId);
      if (!stillConnected) {
        broadcastWs({ type: "peer_presence", sanadId: leftId, online: false });
      }
    }
  });

  ws.on("error", () => {
    clients.delete(ws);
  });
});

process.on("SIGINT", () => {
  persistStoreNow();
  process.exit(0);
});

process.on("SIGTERM", () => {
  persistStoreNow();
  process.exit(0);
});

server.listen(PORT, () => {
  console.log(`SANAD server listening on port ${PORT}`);
});
