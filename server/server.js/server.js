"use strict";

const path = require("path");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 10000);
const MAX_NUMBERS = 10;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const STORE_FILE = path.join(DATA_DIR, "sanad-store.json");

const PUBLIC_DIR = fs.existsSync(path.join(__dirname, "src/public"))
  ? path.join(__dirname, "src/public")
  : path.join(__dirname, "public");

const RADIO_TRACKS_DIR = path.join(PUBLIC_DIR, "radio", "tracks");

fs.mkdirSync(DATA_DIR, { recursive: true });

const PLANS = [
  { id: "vip10", price: "$10", prefix: "8888", title: "باقة VIP السيادية" },
  { id: "pro5",  price: "$5",  prefix: "8850", title: "باقة الأعمال المتقدمة" },
  { id: "plus3", price: "$3",  prefix: "8830", title: "باقة التواصل الموثّق" },
  { id: "lite2", price: "$2",  prefix: "8820", title: "باقة الاتصال الذكي" },
  { id: "base1", price: "$1",  prefix: "8810", title: "الباقة التأسيسية" }
];

const TABS_CONFIG = [
  { id: "chats",    label: "الدردشات",  order: 1, enabled: true },
  { id: "contacts", label: "الجهات",    order: 2, enabled: true },
  { id: "calls",    label: "المكالمات", order: 3, enabled: true },
  { id: "radio",    label: "الراديو",   order: 4, enabled: true },
  { id: "ai",       label: "سند AI",    order: 5, enabled: true },
  { id: "settings", label: "الإعدادات", order: 6, enabled: true }
];

const defaultStore = {
  users: {},       // code -> profile + numbers + presence
  contacts: {},    // code -> contact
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
    { id: "tr-1", name: "موجة سند — بث مباشر", freq: "FM 98.4", cat: "رسمي", url: "/radio/tracks/01.mp3", fallbackUrl: "https://ice1.somafm.com/groovesalad-128-mp3" },
    { id: "tr-2", name: "موجة سند — بث مباشر", freq: "FM 98.4", cat: "إذاعة", url: "/radio/tracks/02.mp3", fallbackUrl: "https://ice1.somafm.com/groovesalad-128-mp3" },
    { id: "tr-3", name: "موجة سند — بث مباشر", freq: "FM 98.4", cat: "مختارات", url: "/radio/tracks/03.mp3", fallbackUrl: "https://ice1.somafm.com/groovesalad-128-mp3" }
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
    return {
      ...structuredClone(defaultStore),
      ...parsed,
      groups: Array.isArray(parsed?.groups) && parsed.groups.length ? parsed.groups : defaultStore.groups,
      rooms: Array.isArray(parsed?.rooms) && parsed.rooms.length ? parsed.rooms : defaultStore.rooms,
      stations: Array.isArray(parsed?.stations) && parsed.stations.length ? parsed.stations : defaultStore.stations
    };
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
  }, 100);
}

function cleanDigits(val) {
  return String(val || "").replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632)).replace(/\D/g, "");
}

function normalizePresence(val) {
  return ["online", "stealth", "invisible"].includes(val) ? val : "online";
}

function pruneExpiredMessages() {
  const now = Date.now();
  const before = store.messages.length;
  store.messages = store.messages.filter(m => !m.expiresAt || Number(m.expiresAt) > now);
  if (store.messages.length !== before) persistStore();
}

function isCodeUsed(code) {
  if (store.users[code] || store.contacts[code]) return true;
  for (const u of Object.values(store.users)) {
    if (Array.isArray(u.numbers) && u.numbers.some(n => n.code === code)) return true;
  }
  return false;
}

function generateDeterministicNumber(planId) {
  const plan = PLANS.find(p => p.id === planId) || PLANS[0];
  let seq = 1001;
  while (seq < 999999) {
    const code = `${plan.prefix}${seq}`;
    if (!isCodeUsed(code)) return { code, plan };
    seq++;
  }
  return { code: `${plan.prefix}${crypto.randomInt(1000, 9999)}`, plan };
}

const app = express();
app.disable("x-powered-by");
app.use(cors());
app.use(express.json({ limit: "25mb" }));

// ضغط استجابة خفيف بدون تبعيات خارجية
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  next();
});

if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR, { maxAge: "1h", etag: true }));
}

// مسار تحقق من توفر ملفات الراديو المحلية
app.get("/api/radio/tracks-status", (_req, res) => {
  const files = fs.existsSync(RADIO_TRACKS_DIR)
    ? fs.readdirSync(RADIO_TRACKS_DIR).filter(f => /\.(mp3|ogg|aac|m3u8)$/i.test(f))
    : [];
  res.json({ ok: true, dir: RADIO_TRACKS_DIR, files });
});

const onlineClients = new Map(); // sanadId -> Set<{ ws, presence }>

function getClientPresence(sanadId) {
  const set = onlineClients.get(sanadId);
  if (!set || !set.size) return "invisible";
  const first = set.values().next().value;
  return normalizePresence(first?.presence);
}

function broadcast(payload, targetIds = null, { skipInvisible = false } = {}) {
  const raw = JSON.stringify(payload);
  const targets = targetIds && targetIds.length
    ? targetIds.map(id => cleanDigits(id) || String(id))
    : Array.from(onlineClients.keys());

  for (const id of targets) {
    const set = onlineClients.get(id);
    if (!set) continue;
    for (const entry of set) {
      if (skipInvisible && entry.presence === "invisible") continue;
      if (entry.ws.readyState === 1) {
        try { entry.ws.send(raw); } catch (_) {}
      }
    }
  }
}

app.get("/health", (_req, res) => {
  pruneExpiredMessages();
  res.json({
    ok: true,
    service: "SANAD Unified Server",
    onlineUsers: onlineClients.size,
    messages: store.messages.length,
    calls: store.calls.length,
    profiles: Object.keys(store.users).length,
    tabs: TABS_CONFIG
  });
});

app.get("/api/tabs/config", (_req, res) => {
  res.json({
    ok: true,
    tabs: TABS_CONFIG,
    plans: PLANS,
    maxNumbers: MAX_NUMBERS
  });
});

/* OTP / SMS / Voice / Social Code Dispatch */
function handleOtp(req, res) {
  const channel = String(req.body?.channel || "email").toLowerCase();
  const target = String(req.body?.target || req.body?.phone || req.body?.email || req.body?.socialHandle || "").trim();
  if (!target) return res.status(400).json({ ok: false, error: "target_required" });

  const code = String(req.body?.code || crypto.randomInt(100000, 1000000));
  const key = target.toLowerCase();
  store.otps[key] = {
    code,
    channel,
    expiresAt: Date.now() + 10 * 60 * 1000
  };
  persistStore();

  res.json({
    ok: true,
    channel,
    deliveredVia:
      channel === "call"
        ? "server-voice-queue"
        : channel === "sms"
          ? "server-sms-queue"
          : channel === "social"
            ? "server-social-queue"
            : "server-mail-queue",
    devOtp: code
  });
}
app.post("/api/auth/otp", handleOtp);
app.post("/api/auth/request-otp", handleOtp);

app.post("/api/auth/verify-otp", (req, res) => {
  const target = String(req.body?.target || req.body?.email || req.body?.phone || req.body?.socialHandle || "").trim().toLowerCase();
  const code = String(req.body?.code || "").trim();
  const rec = store.otps[target];
  if (!rec || Date.now() > rec.expiresAt) {
    return res.status(400).json({ ok: false, error: "expired_or_missing" });
  }
  if (rec.code !== code) {
    return res.status(400).json({ ok: false, error: "invalid_code" });
  }
  delete store.otps[target];
  persistStore();
  res.json({ ok: true, verified: true });
});

/* Numbers Wallet (Up to 10 numbers per account) */
app.post("/api/numbers/issue", (req, res) => {
  const ownerCode = cleanDigits(req.body?.ownerCode || req.body?.sanadCode || "account");
  const planId = String(req.body?.planId || "vip10");
  const user = store.users[ownerCode] || { sanadCode: ownerCode, numbers: [] };
  user.numbers = Array.isArray(user.numbers) ? user.numbers : [];

  if (user.numbers.length >= MAX_NUMBERS) {
    return res.status(400).json({ ok: false, error: "max_numbers_reached", max: MAX_NUMBERS });
  }

  const { code, plan } = generateDeterministicNumber(planId);
  const entry = { code, planId: plan.id, label: plan.title, price: plan.price, createdAt: new Date().toISOString() };
  user.numbers.unshift(entry);
  user.activeCode = code;
  user.plan = plan.title;
  store.users[ownerCode] = user;
  store.users[code] = { ...user, sanadCode: code };
  persistStore();

  res.json({ ok: true, number: entry, numbers: user.numbers });
});

/* Profile & Contacts */
app.get("/api/profile/:code", (req, res) => {
  const code = cleanDigits(req.params.code) || "pending";
  const profile = store.users[code];
  if (!profile) return res.status(404).json({ ok: false, error: "not_found" });
  res.json({ ok: true, profile, presence: getClientPresence(code) });
});

app.post("/api/profile/upsert", (req, res) => {
  const code = cleanDigits(req.body?.sanadCode) || "pending";
  const prev = store.users[code] || {};
  const numbers = Array.isArray(req.body?.numbers) ? req.body.numbers.slice(0, MAX_NUMBERS) : (prev.numbers || []);
  store.users[code] = {
    ...prev,
    sanadCode: code,
    activeCode: cleanDigits(req.body?.activeCode || code) || code,
    fullName: String(req.body?.fullName ?? prev.fullName ?? "").trim(),
    country: String(req.body?.country ?? prev.country ?? "").trim(),
    email: String(req.body?.email ?? prev.email ?? "").trim(),
    phone: String(req.body?.phone ?? prev.phone ?? "").trim(),
    socialHandle: String(req.body?.socialHandle ?? prev.socialHandle ?? "").trim(),
    plan: String(req.body?.plan ?? prev.plan ?? "باقة VIP السيادية"),
    securityMode: String(req.body?.securityMode ?? prev.securityMode ?? "general"),
    presence: normalizePresence(req.body?.presence ?? prev.presence ?? "online"),
    numbers,
    updatedAt: new Date().toISOString()
  };
  persistStore();
  res.json({ ok: true, profile: store.users[code] });
});

app.get("/api/contacts", (_req, res) => res.json({ ok: true, contacts: Object.values(store.contacts) }));
app.post("/api/contacts/upsert", (req, res) => {
  const code = cleanDigits(req.body?.sanadCode);
  if (!code) return res.status(400).json({ ok: false, error: "sanadCode required" });
  store.contacts[code] = {
    code,
    name: String(req.body?.name || code),
    email: String(req.body?.email || ""),
    plan: String(req.body?.plan || "Sanad"),
    planPrice: String(req.body?.planPrice || ""),
    updatedAt: new Date().toISOString()
  };
  persistStore();
  res.json({ ok: true, contact: store.contacts[code] });
});

/* Messages */
app.get("/api/messages", (req, res) => {
  pruneExpiredMessages();
  const threadId = String(req.query?.threadId || "");
  const list = threadId
    ? store.messages.filter(m => m.threadId === threadId || m.to === threadId || m.from === threadId)
    : store.messages.slice(-200);
  res.json({ ok: true, messages: list });
});

app.post("/api/messages/send", (req, res) => {
  pruneExpiredMessages();
  const body = req.body || {};
  const msgId = String(body.id || "m_" + crypto.randomUUID());
  const existing = store.messages.find(m => m.id === msgId);
  if (existing) return res.json({ ok: true, message: existing, deduped: true });

  const ttlSec = Math.max(0, Number(body.ttlSec || 0));
  const msg = {
    id: msgId,
    threadId: String(body.threadId || body.to || ""),
    from: cleanDigits(body.from || ""),
    to: String(body.to || body.threadId || ""),
    text: String(body.text || ""),
    audioUrl: String(body.audioUrl || ""),
    mediaName: String(body.mediaName || ""),
    mediaUrl: String(body.mediaUrl || ""),
    mediaType: String(body.mediaType || ""),
    viewOnce: Boolean(body.viewOnce),
    silent: Boolean(body.silent),
    ttlSec,
    expiresAt: ttlSec > 0 ? Number(body.expiresAt || Date.now() + ttlSec * 1000) : 0,
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  };

  store.messages.push(msg);
  if (store.messages.length > 2500) store.messages = store.messages.slice(-2500);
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
app.get("/api/calls", (_req, res) => res.json({ ok: true, calls: store.calls.slice(-100) }));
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
  const { name, url, freq, cat, fallbackUrl } = req.body || {};
  if (!name || !url) return res.status(400).json({ ok: false, error: "name and url required" });
  const st = {
    id: "st-" + Date.now(),
    name: String(name),
    url: String(url),
    fallbackUrl: String(fallbackUrl || "https://ice1.somafm.com/groovesalad-128-mp3"),
    freq: String(freq || "FM"),
    cat: String(cat || "مخصص")
  };
  store.stations.unshift(st);
  persistStore();
  res.json({ ok: true, station: st });
});

/* AI Assist (خفي مع دعم المزود الخارجي عند توفره) */
async function handleAi(req, res) {
  const prompt = String(req.body?.prompt || "").trim();
  const mode = String(req.body?.mode || "general");
  if (!prompt) return res.json({ ok: true, reply: "مساعد سند جاهز." });

  const prefix =
    mode === "doctors"
      ? "ملخص طبي منظم"
      : mode === "patients"
        ? "توضيح مبسّط"
        : mode === "leadership"
          ? "إفادة تنفيذية"
          : mode === "military"
            ? "تقرير عملياتي مختصر"
            : "مساعد سند";

  // ربط اختياري بـ Gemini API إن وُجد مفتاح في البيئة
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey && typeof fetch === "function") {
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: `[${prefix}] ${prompt}` }] }]
          })
        }
      );
      if (r.ok) {
        const data = await r.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return res.json({ ok: true, reply: text.trim(), provider: "gemini" });
      }
    } catch (_) {}
  }

  res.json({ ok: true, reply: `${prefix}:\n• ${prompt}`, provider: "local-assist" });
}
app.post("/api/ai/chat", handleAi);
app.post("/api/ai/assist", handleAi);

const server = http.createServer(app);
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws) => {
  let boundId = "";
  let clientEntry = null;

  ws.on("message", (raw) => {
    let data = null;
    try { data = JSON.parse(String(raw)); } catch (_) { return; }
    if (!data || !data.type) return;

    if (data.type === "register_sanad") {
      if (boundId && onlineClients.has(boundId) && clientEntry) {
        onlineClients.get(boundId).delete(clientEntry);
      }
      boundId = cleanDigits(data.sanadId);
      const presence = normalizePresence(data.presence);
      clientEntry = { ws, presence };
      if (boundId) {
        if (!onlineClients.has(boundId)) onlineClients.set(boundId, new Set());
        onlineClients.get(boundId).add(clientEntry);
        if (store.users[boundId]) {
          store.users[boundId].presence = presence;
          persistStore();
        }
      }
      ws.send(JSON.stringify({ type: "registered", sanadId: boundId, presence, online: presence === "online" }));
      return;
    }

    if (data.type === "presence_update") {
      const presence = normalizePresence(data.presence);
      if (clientEntry) clientEntry.presence = presence;
      if (boundId && store.users[boundId]) {
        store.users[boundId].presence = presence;
        persistStore();
      }
      if (boundId && presence !== "invisible") {
        broadcast({ type: "presence_update", sanadId: boundId, presence }, null, { skipInvisible: true });
      }
      return;
    }

    if (data.type === "typing") {
      const to = cleanDigits(data.to);
      if (to && clientEntry?.presence === "online") {
        broadcast({ type: "typing", from: boundId, to, active: Boolean(data.active) }, [to]);
      }
      return;
    }

    if (data.type === "new_message" && data.message) {
      pruneExpiredMessages();
      const msgId = String(data.message.id || "m_" + crypto.randomUUID());
      if (store.messages.some(m => m.id === msgId)) return;
      const ttlSec = Math.max(0, Number(data.message.ttlSec || 0));
      const msg = {
        ...data.message,
        id: msgId,
        from: cleanDigits(data.message.from || boundId),
        to: String(data.message.to || data.message.threadId || ""),
        ttlSec,
        expiresAt: ttlSec > 0 ? Number(data.message.expiresAt || Date.now() + ttlSec * 1000) : 0,
        time: data.message.time || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      };
      store.messages.push(msg);
      if (store.messages.length > 2500) store.messages = store.messages.slice(-2500);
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
      const to = cleanDigits(data.signal.to);
      broadcast({ type: "call_signal", signal: data.signal }, to ? [to] : null);
    }
  });

  ws.on("close", () => {
    if (boundId && onlineClients.has(boundId) && clientEntry) {
      onlineClients.get(boundId).delete(clientEntry);
      if (!onlineClients.get(boundId).size) onlineClients.delete(boundId);
    }
  });
});

setInterval(pruneExpiredMessages, 60000);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD Unified Server listening on port ${PORT}`);
  console.log(`Public dir: ${PUBLIC_DIR}`);
  console.log(`Data file: ${STORE_FILE}`);
});
