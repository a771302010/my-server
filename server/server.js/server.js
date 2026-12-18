"use strict";
const path = require("path");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 10000);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const STORE_FILE = path.join(DATA_DIR, "sanad-store.json");
const PUBLIC_DIR = fs.existsSync(path.join(__dirname, "src/public"))
  ? path.join(__dirname, "src/public")
  : path.join(__dirname, "public");

fs.mkdirSync(DATA_DIR, { recursive: true });

const defaultStore = {
  users: {},
  contacts: {},
  messages: [],
  groups: [
    { id: "grp-8801", name: "مجموعة سند الرئيسية", kind: "group", members: ["88885059"] },
    { id: "chn-8802", name: "قناة إعلانات سند الرسمية", kind: "channel", members: [] }
  ],
  rooms: [
    { code: "ROOM-8801", name: "غرفة العمليات المغلقة 8801", host: "88885059" }
  ],
  calls: [],
  stations: [
    { id: "st-news", name: "راديو الأخبار الدولية", freq: "FM 98.4", cat: "أخبار", url: "https://stream.live.vc.bbcmedia.co.uk/bbc_world_service" },
    { id: "st-lofi", name: "موجة الهدوء والتركيز", freq: "FM 102.0", cat: "هدوء", url: "https://ice1.somafm.com/groovesalad-128-mp3" }
  ],
  otps: {}
};

function loadStore() {
  try {
    if (!fs.existsSync(STORE_FILE)) {
      fs.writeFileSync(STORE_FILE, JSON.stringify(defaultStore, null, 2), "utf8");
      return structuredClone(defaultStore);
    }
    const parsed = JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
    return { ...structuredClone(defaultStore), ...parsed };
  } catch (_) {
    return structuredClone(defaultStore);
  }
}

let store = loadStore();
let saveTimer = null;
function persistStore() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), "utf8");
    } catch (_) {}
  }, 120);
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "25mb" }));

if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
}

const onlineClients = new Map();

function broadcast(payload, targetIds = null) {
  const raw = JSON.stringify(payload);
  if (!targetIds || !targetIds.length) {
    for (const set of onlineClients.values()) {
      for (const ws of set) {
        if (ws.readyState === 1) ws.send(raw);
      }
    }
    return;
  }
  for (const id of targetIds) {
    const set = onlineClients.get(String(id));
    if (!set) continue;
    for (const ws of set) {
      if (ws.readyState === 1) ws.send(raw);
    }
  }
}

app.get("/health", (_req, res) => {
  res.json({ ok: true, service: "SANAD Unified Server", onlineUsers: onlineClients.size, messages: store.messages.length });
});

/* OTP / SMS / Voice Code Dispatch */
function handleOtp(req, res) {
  const channel = String(req.body?.channel || "email").toLowerCase();
  const target = String(req.body?.target || req.body?.phone || req.body?.email || "").trim();
  if (!target) return res.status(400).json({ ok: false, error: "target required" });
  const code = String(req.body?.code || Math.floor(100000 + Math.random() * 900000));
  store.otps[target.toLowerCase()] = { code, channel, expiresAt: Date.now() + 10 * 60 * 1000 };
  persistStore();
  res.json({
    ok: true,
    channel,
    deliveredVia: channel === "call" ? "server-voice-queue" : channel === "sms" ? "server-sms-queue" : "server-mail-queue",
    devOtp: code
  });
}
app.post("/api/auth/otp", handleOtp);
app.post("/api/auth/request-otp", handleOtp);

app.post("/api/auth/verify-otp", (req, res) => {
  const target = String(req.body?.target || "").trim().toLowerCase();
  const code = String(req.body?.code || "").trim();
  const rec = store.otps[target];
  if (!rec || Date.now() > rec.expiresAt) return res.status(400).json({ ok: false, error: "expired_or_missing" });
  if (rec.code !== code) return res.status(400).json({ ok: false, error: "invalid_code" });
  res.json({ ok: true, verified: true });
});

/* Profile & Contacts */
app.post("/api/profile/upsert", (req, res) => {
  const code = String(req.body?.sanadCode || "").replace(/\D/g, "") || "pending";
  store.users[code] = {
    sanadCode: code,
    fullName: String(req.body?.fullName || "").trim(),
    country: String(req.body?.country || "").trim(),
    email: String(req.body?.email || "").trim(),
    phone: String(req.body?.phone || "").trim(),
    securityMode: String(req.body?.securityMode || "general"),
    updatedAt: new Date().toISOString()
  };
  persistStore();
  res.json({ ok: true, profile: store.users[code] });
});

app.get("/api/contacts", (_req, res) => res.json({ ok: true, contacts: Object.values(store.contacts) }));
app.post("/api/contacts/upsert", (req, res) => {
  const code = String(req.body?.sanadCode || "").replace(/\D/g, "");
  if (!code) return res.status(400).json({ ok: false, error: "sanadCode required" });
  store.contacts[code] = {
    code,
    name: String(req.body?.name || code),
    email: String(req.body?.email || ""),
    plan: String(req.body?.plan || "Sanad"),
    updatedAt: new Date().toISOString()
  };
  persistStore();
  res.json({ ok: true, contact: store.contacts[code] });
});

/* Messages */
app.get("/api/messages", (req, res) => {
  const threadId = String(req.query?.threadId || "");
  const list = threadId
    ? store.messages.filter(m => m.threadId === threadId || m.to === threadId || m.from === threadId)
    : store.messages.slice(-200);
  res.json({ ok: true, messages: list });
});

app.post("/api/messages/send", (req, res) => {
  const body = req.body || {};
  const msg = {
    id: String(body.id || "m_" + crypto.randomUUID()),
    threadId: String(body.threadId || body.toNumber || body.recipientPhone || ""),
    from: String(body.senderId || body.from || ""),
    to: String(body.toNumber || body.recipientPhone || body.threadId || ""),
    text: String(body.text || ""),
    audioUrl: String(body.audioUrl || ""),
    mediaName: String(body.mediaName || ""),
    mediaUrl: String(body.mediaUrl || ""),
    mediaType: String(body.mediaType || ""),
    viewOnce: Boolean(body.viewOnce),
    silent: Boolean(body.silent),
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  };
  store.messages.push(msg);
  if (store.messages.length > 2000) store.messages = store.messages.slice(-2000);
  persistStore();
  broadcast({ type: "new_message", message: msg }, [msg.to, msg.from]);
  res.json({ ok: true, message: msg });
});

/* Groups & Rooms */
app.get("/api/groups", (_req, res) => res.json({ ok: true, groups: store.groups, rooms: store.rooms }));
app.post("/api/groups/create", (req, res) => {
  const name = String(req.body?.name || "").trim();
  if (!name) return res.status(400).json({ ok: false, error: "name required" });
  const grp = {
    id: "grp-" + Date.now().toString().slice(-6),
    name,
    kind: req.body?.kind === "channel" ? "channel" : "group",
    members: Array.isArray(req.body?.members) ? req.body.members : []
  };
  store.groups.unshift(grp);
  persistStore();
  res.json({ ok: true, group: grp });
});

/* Calls */
app.post("/api/calls/log", (req, res) => {
  const entry = { id: "c_" + Date.now(), ...req.body, at: new Date().toISOString() };
  store.calls.unshift(entry);
  store.calls = store.calls.slice(-300);
  persistStore();
  res.json({ ok: true, call: entry });
});

/* Radio Stations */
app.get("/api/radio/stations", (_req, res) => res.json({ ok: true, stations: store.stations }));
app.post("/api/radio/stations", (req, res) => {
  const { name, url, freq, cat } = req.body || {};
  if (!name || !url) return res.status(400).json({ ok: false, error: "name and url required" });
  const st = { id: "st-" + Date.now(), name: String(name), url: String(url), freq: String(freq || "FM"), cat: String(cat || "مخصص") };
  store.stations.unshift(st);
  persistStore();
  res.json({ ok: true, station: st });
});

/* AI Assist */
function handleAi(req, res) {
  const prompt = String(req.body?.prompt || "").trim();
  const mode = String(req.body?.mode || "general");
  const prefix = mode === "doctors" ? "ملخص طبي منظم" : mode === "patients" ? "توضيح مبسّط" : mode === "leadership" ? "إفادة تنفيذية" : "مساعد سند";
  res.json({ ok: true, reply: `${prefix}:\n• ${prompt || "جاهز للمساعدة"}` });
}
app.post("/api/ai/chat", handleAi);
app.post("/api/ai/assist", handleAi);

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws) => {
  let boundId = "";
  ws.on("message", (raw) => {
    let data = null;
    try { data = JSON.parse(String(raw)); } catch (_) { return; }
    if (!data || !data.type) return;

    if (data.type === "register_sanad") {
      if (boundId && onlineClients.has(boundId)) onlineClients.get(boundId).delete(ws);
      boundId = String(data.sanadId || "").replace(/\D/g, "");
      if (boundId) {
        if (!onlineClients.has(boundId)) onlineClients.set(boundId, new Set());
        onlineClients.get(boundId).add(ws);
      }
      ws.send(JSON.stringify({ type: "registered", sanadId: boundId, online: true }));
      return;
    }

    if (data.type === "new_message" && data.message) {
      const msg = data.message;
      store.messages.push(msg);
      persistStore();
      broadcast({ type: "new_message", message: msg }, [msg.to, msg.from]);
      return;
    }

    if (data.type === "group_call_signal" && data.signal) {
      const members = Array.isArray(data.signal.members) ? data.signal.members : [];
      broadcast({ type: "group_call_signal", signal: data.signal }, members.length ? members : null);
      return;
    }

    if (data.type === "call_signal" && data.signal) {
      const to = String(data.signal.to || "").replace(/\D/g, "");
      broadcast({ type: "call_signal", signal: data.signal }, to ? [to] : null);
    }
  });

  ws.on("close", () => {
    if (boundId && onlineClients.has(boundId)) {
      onlineClients.get(boundId).delete(ws);
      if (!onlineClients.get(boundId).size) onlineClients.delete(boundId);
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD Unified Server listening on port ${PORT}`);
  console.log(`Public dir: ${PUBLIC_DIR}`);
  console.log(`Data file: ${STORE_FILE}`);
});
