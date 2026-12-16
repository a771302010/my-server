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

function normalizeRadio(rd) {
  const tracks = Array.isArray(rd?.tracks) && rd.tracks.length
    ? rd.tracks.map((t, i) => ({
        id: t.id || `t${i + 1}`,
        title: t.title || "راديو سَنَد — البث المباشر",
        url: t.url || DEFAULT_RADIO_TRACKS[i % DEFAULT_RADIO_TRACKS.length].url,
        fallbackUrl: t.fallbackUrl || DEFAULT_RADIO_TRACKS[i % DEFAULT_RADIO_TRACKS.length].fallbackUrl || ""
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
        tier: "TIER_10_VIP",
        source: "system_support",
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

app.get("/", (req, res) => {
  const indexPath = path.join(PUBLIC_DIR, "index.html");
  if (fs.existsSync(indexPath)) return res.sendFile(indexPath);
  res.status(200).send("SANAD Server Running");
});

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    service: "SANAD",
    time: new Date().toISOString(),
    contactsCount: store.contacts.length,
    messagesCount: store.messages.length,
    radio: normalizeRadio(store.radio)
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
    messages: messages.slice(-250),
    closedRooms: store.closedRooms,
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
  const sanadCode = cleanSanadCode(req.body?.sanadCode || "");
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
  const sanadCode = cleanSanadCode(req.body?.sanadCode || "");
  if (!isValid88Format(sanadCode)) {
    return res.status(400).json({ ok: false, error: "INVALID_88_CODE" });
  }
  const name = String(req.body?.name || sanadCode).trim() || sanadCode;
  const country = String(req.body?.country || "YE").trim().toUpperCase();
  const email = String(req.body?.email || "").trim();
  const phone = cleanSanadCode(req.body?.phone || "");
  const tier = String(req.body?.tier || "TIER_2_5").trim();
  const source = String(req.body?.source || "sanad_card_88").trim();

  const existingIdx = store.contacts.findIndex((c) => cleanSanadCode(c.sanadCode) === sanadCode);
  const contact = {
    sanadCode,
    name,
    country,
    email,
    phone,
    tier,
    source,
    updatedAt: new Date().toISOString()
  };

  if (existingIdx >= 0) {
    store.contacts[existingIdx] = { ...store.contacts[existingIdx], ...contact };
  } else {
    store.contacts.unshift(contact);
  }
  scheduleSave();

  broadcastWs({
    type: "contact_updated",
    contact: { sanadCode, name, country, tier }
  });

  res.json({ ok: true, contact });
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

app.post("/api/otp/request", async (req, res) => {
  const channel = req.body?.channel === "phone" ? "phone" : "email";
  const email = String(req.body?.email || "").trim();
  const phone = cleanSanadCode(req.body?.phone || "");

  if (channel === "email") {
    if (!email || !email.includes("@") || !email.includes(".")) {
      return res.status(400).json({ ok: false, error: "INVALID_EMAIL" });
    }
  } else if (!phone || phone.length < 7) {
    return res.status(400).json({ ok: false, error: "INVALID_PHONE" });
  }

  const targetKey = channel === "email" ? email.toLowerCase() : phone;
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const challengeId = "otp-" + crypto.randomBytes(6).toString("hex");
  otpChallenges.set(challengeId, {
    channel,
    target: targetKey,
    code,
    expiresAt: Date.now() + 10 * 60 * 1000
  });

  if (channel === "phone") {
    return res.json({
      ok: true,
      delivered: false,
      challengeId,
      reason: "SMS_GATEWAY_NOT_CONFIGURED"
    });
  }

  try {
    const mailResult = await sendOtpEmailViaSmtp(email, code);
    if (!mailResult.sent) {
      return res.json({
        ok: true,
        delivered: false,
        challengeId,
        reason: mailResult.reason
      });
    }
    return res.json({
      ok: true,
      delivered: true,
      challengeId
    });
  } catch (_) {
    return res.json({
      ok: true,
      delivered: false,
      challengeId,
      reason: "SMTP_SEND_FAILED"
    });
  }
});

app.post("/api/otp/verify", (req, res) => {
  const channel = req.body?.channel === "phone" ? "phone" : "email";
  const email = String(req.body?.email || "").trim().toLowerCase();
  const phone = cleanSanadCode(req.body?.phone || "");
  const targetKey = channel === "email" ? email : phone;
  const code = String(req.body?.code || "").trim();
  const challengeId = String(req.body?.challengeId || "").trim();

  const item = otpChallenges.get(challengeId);
  if (!item || Date.now() > item.expiresAt || item.target !== targetKey || item.code !== code) {
    return res.json({ ok: true, verified: false });
  }

  otpChallenges.delete(challengeId);
  return res.json({ ok: true, verified: true });
});

app.post("/api/messages/send", (req, res) => {
  const senderId = cleanSanadCode(req.body?.senderId || req.body?.sender || "");
  const text = String(req.body?.text || "").trim();
  const audioUrl = String(req.body?.audioUrl || "").trim();
  const attachName = String(req.body?.attachName || "").trim();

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
    attachName,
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

app.post("/api/messages/delete", (req, res) => {
  const messageId = String(req.body?.messageId || "").trim();
  if (!messageId) return res.status(400).json({ ok: false, error: "MISSING_MESSAGE_ID" });

  const before = store.messages.length;
  store.messages = store.messages.filter((m) => String(m.id) !== messageId);
  if (store.messages.length !== before) {
    scheduleSave();
  }

  broadcastWs({
    type: "message_deleted",
    messageId
  });

  res.json({ ok: true, messageId });
});

app.post("/api/calls/signal", (req, res) => {
  const signal = {
    action: String(req.body?.action || "start"),
    mode: String(req.body?.mode || "direct"),
    callKind: String(req.body?.callKind || "audio"),
    from: cleanSanadCode(req.body?.from || ""),
    to: cleanSanadCode(req.body?.to || ""),
    roomCode: String(req.body?.roomCode || ""),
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

app.post("/api/ai/chat", async (req, res) => {
  const prompt = String(req.body?.prompt || req.body?.question || "").trim();
  const lang = req.body?.lang === "en" ? "en" : "ar";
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
});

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
      const isOnline = nextId && msg.mode === "online";

      if (prevId && prevId !== nextId) {
        broadcastWs({ type: "peer_presence", sanadId: prevId, online: false });
      }
      ws.sanadId = isOnline ? nextId : "";
      if (nextId) {
        broadcastWs({ type: "peer_presence", sanadId: nextId, online: Boolean(isOnline) });
      }
      return;
    }

    if (msg.type === "webrtc_offer" || msg.type === "webrtc_answer" || msg.type === "webrtc_ice") {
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
