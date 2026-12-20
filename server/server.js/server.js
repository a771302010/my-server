"use strict";

const path = require("path");
const fs = require("fs");
const http = require("http");
const https = require("https");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const { WebSocketServer } = require("ws");

let webpush = null;
try {
  webpush = require("web-push");
} catch (_) {
  webpush = null;
}

const PORT = Number(process.env.PORT || 10000);
const MAX_NUMBERS = 10;
const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES || 25 * 1024 * 1024);
const MAX_WS_BYTES = 512 * 1024;
const MAX_STORED_MESSAGES = Number(process.env.MAX_STORED_MESSAGES || 5000);
const CALL_RING_TIMEOUT_MS = Number(process.env.CALL_RING_TIMEOUT_MS || 45_000);
const SUPPORT_LINE = "88885059";
const LEGACY_SUPPORT_LINES = new Set(["88888888", "88885050"]);
const API_TOKEN = String(process.env.SANAD_ADMIN_TOKEN || "").trim();
const REQUIRE_CARD_AUTH = String(process.env.SANAD_REQUIRE_CARD_AUTH || "").toLowerCase() === "true";
const NODE_ENV = String(process.env.NODE_ENV || "development").toLowerCase();

const VAPID_PUBLIC_KEY = String(process.env.VAPID_PUBLIC_KEY || "").trim();
const VAPID_PRIVATE_KEY = String(process.env.VAPID_PRIVATE_KEY || "").trim();
const VAPID_SUBJECT = String(process.env.VAPID_SUBJECT || "mailto:support@sanad.local").trim();

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const STORE_FILE = path.join(DATA_DIR, "sanad-store.json");

const PUBLIC_CANDIDATES = [
  path.join(__dirname, "src/public"),
  path.join(__dirname, "public"),
  path.join(__dirname, "../public")
];
const PUBLIC_DIR = PUBLIC_CANDIDATES.find(p => fs.existsSync(p)) || path.join(__dirname, "public");

const RADIO_DIR = path.join(PUBLIC_DIR, "radio");
const RADIO_TRACKS_DIR = path.join(RADIO_DIR, "tracks");
const CLIENT_RADIO_DIR = path.join(PUBLIC_DIR, "client");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(RADIO_TRACKS_DIR, { recursive: true });

const PLANS = [
  { id: "vip10", price: "$10", prefix: "8888", title: "VIP Sovereign", digits: 8 },
  { id: "pro5",  price: "$5",  prefix: "8850", title: "Business Pro",  digits: 8 },
  { id: "plus3", price: "$3",  prefix: "8830", title: "Verified Plus", digits: 8 },
  { id: "lite2", price: "$2",  prefix: "8820", title: "Smart Line",    digits: 8 },
  { id: "base1", price: "$1",  prefix: "8810", title: "Starter Line",  digits: 8 }
];

const TABS_CONFIG = [
  { id: "chats",    label: "الدردشات",  order: 1, enabled: true },
  { id: "contacts", label: "الجهات",    order: 2, enabled: true },
  { id: "calls",    label: "المكالمات", order: 3, enabled: true },
  { id: "radio",    label: "الراديو",   order: 4, enabled: true },
  { id: "ai",       label: "سند AI",    order: 5, enabled: true },
  { id: "settings", label: "الإعدادات", order: 6, enabled: true }
];

const SETTINGS_INDEX = [
  { id: "account",       label: "حسابي",               meta: "الأرقام والتوثيق" },
  { id: "cards",         label: "البطائق والاشتراكات", meta: "$1–$10" },
  { id: "chats",         label: "رسائل المؤقت",         meta: "24h / 7d / 90d" },
  { id: "privacy",       label: "الخصوصية والأمان",     meta: "PIN وE2EE" },
  { id: "notifications", label: "الإشعارات",            meta: "صوت وتنبيه" },
  { id: "storage",       label: "البيانات والتخزين",     meta: "مزامنة وتحديث" },
  { id: "appearance",    label: "اللغات والمظهر",        meta: "17 لغة وخلفية" },
  { id: "lowbw",         label: "النطاق المنخفض",      meta: "توفير البيانات" },
  { id: "support",       label: "الدعم وسنترال سند",    meta: SUPPORT_LINE },
  { id: "faq",           label: "دليل العميل والأسئلة", meta: "3" },
  { id: "lab",           label: "مختبر الاختبار",        meta: "VN / CALL" }
];

const LAYOUT_SAFE_CONFIG = {
  dockClearancePx: 0,
  composerAboveDock: true,
  composerFlushAboveKeyboard: true,
  hideDockOnKeyboard: true,
  hideDockInThreadAndProfile: true,
  lockViewportOnComposer: true,
  lockViewportOnRecording: true,
  lockViewportOnDialpad: true,
  preventBlurOnRecord: true,
  androidVisualViewportFix: true,
  iosKeyboardPinFix: true,
  composerScope: ["personal", "group", "channel", "ai"],
  chatBackgroundPatterns: ["arabesque", "dots", "none"],
  radioMode: "LIVE_BROADCAST_WITH_LOCAL_FALLBACK",
  contactSingleSource: true,
  aiPresentation: "cards_stream",
  preserveClientDataOnUpdate: true,
  bubbleShape: "rounded-rect",
  voiceBubbleShape: "pill-rect",
  palette: {
    brand: "#1E3A5F",
    accent: "#2B6CB0",
    outgoingLight: "#E8F0FE",
    outgoingDark: "#1B365D",
    incomingLight: "#F4F6F9",
    incomingDark: "#16202E"
  },
  androidSmoothScroll: true,
  callAutoReconnect: true
};

const RADIO_LIVE_META = {
  sanad: {
    id: "sanad",
    name: "راديو سند — بث مباشر",
    freq: "88.5 FM",
    cat: "بث مباشر",
    isLive: true,
    url: "/api/radio/stream/sanad"
  },
  quran: {
    id: "quran",
    name: "إذاعة القرآن الكريم",
    freq: "90.0 FM",
    cat: "بث مباشر",
    isLive: true,
    url: "/api/radio/stream/quran"
  }
};

function parseJsonEnv(name, fallback) {
  const raw = process.env[name];
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch (_) {
    return fallback;
  }
}

const FEDERATION_SERVERS = parseJsonEnv("FEDERATION_SERVERS_JSON", [
  { id: "primary", name: "خادم سند الرئيسي", role: "primary", region: "auto", active: true }
]);

const RECEIVER_ENDPOINTS = parseJsonEnv("RECEIVER_ENDPOINTS_JSON", []);

const ICE_SERVERS = parseJsonEnv("ICE_SERVERS_JSON", [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" }
]);

const defaultStore = {
  users: {},
  contacts: {
    [SUPPORT_LINE]: {
      code: SUPPORT_LINE,
      name: "دعم سند المباشر",
      role: "support",
      plan: "VIP Sovereign",
      planPrice: "Free",
      savedInPhonebook: true,
      updatedAt: new Date().toISOString()
    }
  },
  cards: {},
  messages: [],
  offlineInbox: {},
  offlineNotifications: {},
  pushSubscriptions: {},
  supportTickets: [],
  groups: [
    { id: "grp-8801", name: "مجموعة سند الرئيسية", kind: "group", owner: SUPPORT_LINE, admins: [SUPPORT_LINE], members: [SUPPORT_LINE] },
    { id: "chn-8802", name: "قناة إعلانات سند الرسمية", kind: "channel", owner: SUPPORT_LINE, admins: [SUPPORT_LINE], members: [SUPPORT_LINE] }
  ],
  rooms: [
    { code: "ROOM-8801", name: "غرفة العمليات المغلقة 8801", host: SUPPORT_LINE, members: [SUPPORT_LINE] }
  ],
  calls: [],
  stations: Object.values(RADIO_LIVE_META),
  otps: {}
};

function cloneData(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function cleanDigits(val) {
  return String(val || "")
    .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776))
    .replace(/\D/g, "");
}

function isGroupOrRoomId(val) {
  return /^(grp-|chn-|ROOM-)[A-Za-z0-9_-]{1,28}$/.test(String(val || "").trim());
}

function normalizePeerId(val) {
  const s = String(val || "").trim();
  if (!s) return "";
  if (isGroupOrRoomId(s)) return s.slice(0, 32);
  const d = cleanDigits(s);
  if (!d) return "";
  if (d === SUPPORT_LINE || LEGACY_SUPPORT_LINES.has(d)) return SUPPORT_LINE;
  if (d.length === 8 && d.startsWith("88")) return d;
  return d.slice(0, 8);
}

function scrubContactsMap(rawContacts, fallbackBase) {
  const out = { ...(fallbackBase || {}) };
  if (!rawContacts || typeof rawContacts !== "object") return out;

  for (const [k, v] of Object.entries(rawContacts)) {
    if (!v || typeof v !== "object") continue;
    const normCode = normalizePeerId(v.code || k);
    if (!normCode || isGroupOrRoomId(normCode)) continue;
    const prev = out[normCode] || {};
    out[normCode] = {
      ...prev,
      ...v,
      code: normCode,
      name: normCode === SUPPORT_LINE ? "دعم سند المباشر" : String(v.name || prev.name || normCode).trim().slice(0, 120),
      savedInPhonebook: v.savedInPhonebook !== undefined ? Boolean(v.savedInPhonebook) : true
    };
  }

  for (const legacy of LEGACY_SUPPORT_LINES) {
    if (legacy !== SUPPORT_LINE) delete out[legacy];
  }
  return out;
}

function scrubStoreData(candidate) {
  const base = cloneData(defaultStore);
  const src = candidate && typeof candidate === "object" ? candidate : {};

  const contacts = scrubContactsMap(src.contacts, base.contacts);

  const users = {};
  if (src.users && typeof src.users === "object") {
    for (const [k, u] of Object.entries(src.users)) {
      if (!u || typeof u !== "object") continue;
      const code = normalizePeerId(u.sanadCode || k) || k;
      const book = {};
      if (u.addressBook && typeof u.addressBook === "object") {
        for (const [bk, bv] of Object.entries(u.addressBook)) {
          const bCode = normalizePeerId(bv?.code || bk);
          if (bCode && !isGroupOrRoomId(bCode)) {
            book[bCode] = { ...bv, code: bCode };
          }
        }
      }
      const nums = Array.isArray(u.numbers)
        ? u.numbers
            .map(n => ({ ...n, code: normalizePeerId(n?.code) }))
            .filter(n => n.code)
            .slice(0, MAX_NUMBERS)
        : [];
      users[code] = {
        ...u,
        sanadCode: code,
        activeCode: normalizePeerId(u.activeCode || code) || code,
        addressBook: book,
        numbers: nums
      };
    }
  }

  const messages = Array.isArray(src.messages)
    ? src.messages
        .filter(m => m && typeof m === "object" && m.id && !m.deletedForBoth)
        .map(m => {
          const to = normalizePeerId(m.to || m.threadId || "");
          const from = normalizePeerId(m.from || m.senderId || "");
          const isGrp = isGroupOrRoomId(to) || isGroupOrRoomId(m.threadId);
          return {
            ...m,
            from,
            senderId: from,
            to,
            threadId: isGrp ? (isGroupOrRoomId(m.threadId) ? m.threadId : to) : to,
            scope: isGrp ? "group" : "personal"
          };
        })
        .slice(-MAX_STORED_MESSAGES)
    : [];

  return {
    ...base,
    ...src,
    users,
    contacts,
    cards: src.cards && typeof src.cards === "object" ? src.cards : {},
    offlineInbox: src.offlineInbox && typeof src.offlineInbox === "object" ? src.offlineInbox : {},
    offlineNotifications: src.offlineNotifications && typeof src.offlineNotifications === "object" ? src.offlineNotifications : {},
    pushSubscriptions: src.pushSubscriptions && typeof src.pushSubscriptions === "object" ? src.pushSubscriptions : {},
    supportTickets: Array.isArray(src.supportTickets) ? src.supportTickets.slice(-500) : [],
    messages,
    groups: Array.isArray(src.groups) && src.groups.length ? src.groups : base.groups,
    rooms: Array.isArray(src.rooms) && src.rooms.length ? src.rooms : base.rooms,
    calls: Array.isArray(src.calls) ? src.calls.slice(-400) : [],
    stations: Object.values(RADIO_LIVE_META),
    otps: src.otps && typeof src.otps === "object" ? src.otps : {}
  };
}

function loadStore() {
  try {
    if (!fs.existsSync(STORE_FILE)) {
      const fresh = cloneData(defaultStore);
      fs.writeFileSync(STORE_FILE, JSON.stringify(fresh, null, 2), "utf8");
      return fresh;
    }
    const parsed = JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
    return scrubStoreData(parsed);
  } catch (err) {
    console.error("Failed to load store, falling back to default:", err?.message || err);
    return cloneData(defaultStore);
  }
}

let store = loadStore();
const messagesById = new Map();

function rebuildMessageIndex() {
  messagesById.clear();
  for (const m of store.messages) {
    if (m && m.id) messagesById.set(m.id, m);
  }
}
rebuildMessageIndex();

let saveTimer = null;
let isPersisting = false;
let pendingPersist = false;
const reservedCodes = new Set();
let issuanceLock = Promise.resolve();
const startedAt = Date.now();

function writeStoreAtomicAsync(done = null) {
  if (isPersisting) {
    pendingPersist = true;
    if (done) done();
    return;
  }
  isPersisting = true;
  store.updatedAt = Date.now();
  const tmp = `${STORE_FILE}.${process.pid}.tmp`;
  const payload = JSON.stringify(store, null, 2);

  fs.writeFile(tmp, payload, "utf8", (writeErr) => {
    if (writeErr) {
      console.error("Persist store write error:", writeErr?.message || writeErr);
      isPersisting = false;
      if (done) done();
      return;
    }
    fs.rename(tmp, STORE_FILE, (renameErr) => {
      if (renameErr) {
        console.error("Persist store rename error:", renameErr?.message || renameErr);
      }
      isPersisting = false;
      if (done) done();
      if (pendingPersist) {
        pendingPersist = false;
        setImmediate(() => writeStoreAtomicAsync());
      }
    });
  });
}

function flushStoreSync() {
  clearTimeout(saveTimer);
  pendingPersist = false;
  try {
    store.updatedAt = Date.now();
    const tmp = `${STORE_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, STORE_FILE);
  } catch (err) {
    console.error("Flush store sync error:", err?.message || err);
  }
}

function persistStore() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => writeStoreAtomicAsync(), 120);
}

function runExclusiveIssuance(fn) {
  const next = issuanceLock.then(fn, fn);
  issuanceLock = next.catch(() => {});
  return next;
}

const pushEnabled = Boolean(webpush && VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY);
if (pushEnabled) {
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  } catch (err) {
    console.error("Invalid VAPID configuration:", err?.message || err);
  }
}

const rateBuckets = new Map();
function rateLimit({ windowMs = 60_000, max = 30, keyPrefix = "rl" } = {}) {
  return (req, res, next) => {
    const ip = String(req.ip || req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown")
      .split(",")[0]
      .trim();
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    let bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      rateBuckets.set(key, bucket);
    }
    bucket.count++;
    const remaining = Math.max(0, max - bucket.count);
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    if (bucket.count > max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      return res.status(429).json({ ok: false, error: "rate_limited", retryAfter });
    }
    next();
  };
}

function requireAdminToken(req, res, next) {
  if (!API_TOKEN) {
    if (NODE_ENV === "production") {
      return res.status(503).json({ ok: false, error: "admin_token_not_configured" });
    }
    return next();
  }
  const provided = String(req.headers["x-sanad-token"] || req.headers.authorization || "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  if (!provided) return res.status(401).json({ ok: false, error: "unauthorized" });

  const a = Buffer.from(provided);
  const b = Buffer.from(API_TOKEN);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ ok: false, error: "unauthorized" });
  }
  next();
}

function requireCardAuthIfEnabled(req, res, next) {
  if (!REQUIRE_CARD_AUTH || !API_TOKEN) return next();
  return requireAdminToken(req, res, next);
}

function getVerifiedWsSender(boundId, rawFrom) {
  const bound = normalizePeerId(boundId);
  const supplied = normalizePeerId(rawFrom);
  if (bound) return bound;
  return supplied;
}

function normalizePresence(val) {
  return ["online", "stealth", "invisible"].includes(val) ? val : "online";
}

function normalizeThemeMode(val) {
  return ["auto", "dark", "light"].includes(val) ? val : "auto";
}

function normalizeChatBgPattern(val) {
  return ["arabesque", "dots", "none"].includes(val) ? val : "arabesque";
}

function safeFileName(name, fallbackExt = ".bin") {
  const base = path.basename(String(name || "attachment")).replace(/[^a-zA-Z0-9._\-\u0600-\u06FF]/g, "_");
  const rawExt = path.extname(base).toLowerCase();
  const ext = /^\.[a-z0-9]{1,10}$/.test(rawExt) ? rawExt : fallbackExt;
  return `${Date.now()}_${crypto.randomBytes(4).toString("hex")}${ext}`;
}

function sniffBufferMime(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return "";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return "image/png";
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return "image/jpeg";
  if (buf.slice(0, 6).toString("ascii") === "GIF87a" || buf.slice(0, 6).toString("ascii") === "GIF89a") return "image/gif";
  if (buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") return "image/webp";
  if (buf.slice(0, 4).toString("ascii") === "%PDF") return "application/pdf";
  if (buf[0] === 0x50 && buf[1] === 0x4B && (buf[2] === 0x03 || buf[2] === 0x05)) return "application/zip";
  if (buf.slice(0, 3).toString("ascii") === "ID3" || (buf[0] === 0xFF && (buf[1] & 0xE0) === 0xE0)) return "audio/mpeg";
  return "";
}

function detectMime(fileName, kind, explicitMime, buf = null) {
  const sniffed = sniffBufferMime(buf);
  if (sniffed) return sniffed;
  if (explicitMime && /^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(explicitMime)) return explicitMime;
  const ext = path.extname(String(fileName || "")).toLowerCase();
  const map = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif",
    ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".wav": "audio/wav", ".ogg": "audio/ogg", ".aac": "audio/aac", ".webm": "audio/webm",
    ".mp4": "video/mp4", ".mov": "video/quicktime",
    ".pdf": "application/pdf", ".vcf": "text/vcard; charset=utf-8",
    ".txt": "text/plain; charset=utf-8", ".csv": "text/csv; charset=utf-8",
    ".zip": "application/zip", ".json": "application/json"
  };
  if (map[ext]) return map[ext];
  if (kind === "image") return "image/jpeg";
  if (kind === "audio") return "audio/webm";
  if (kind === "video") return "video/mp4";
  if (kind === "folder") return "application/zip";
  return "application/octet-stream";
}

const recentSpamTracker = new Map();
const pendingCallSignals = new Map();
const activeCalls = new Map();

function pruneExpiredMessages() {
  const now = Date.now();
  const before = store.messages.length;
  store.messages = store.messages.filter(m => !m.expiresAt || Number(m.expiresAt) > now);
  let changed = store.messages.length !== before;
  if (changed) rebuildMessageIndex();

  for (const [k, v] of Object.entries(store.otps || {})) {
    if (!v || Number(v.expiresAt || 0) <= now) {
      delete store.otps[k];
      changed = true;
    }
  }
  for (const [k, bucket] of rateBuckets.entries()) {
    if (!bucket || now > bucket.resetAt + 60_000) rateBuckets.delete(k);
  }
  for (const [k, arr] of recentSpamTracker.entries()) {
    const filtered = (arr || []).filter(t => now - t < 15_000);
    if (!filtered.length) recentSpamTracker.delete(k);
    else recentSpamTracker.set(k, filtered);
  }
  if (changed) persistStore();
}

function isCodeUsed(code) {
  const norm = normalizePeerId(code);
  if (!norm) return true;
  if (reservedCodes.has(norm)) return true;
  if (norm === SUPPORT_LINE || LEGACY_SUPPORT_LINES.has(norm)) return true;
  if (store.users[norm] || store.contacts[norm]) return true;
  for (const u of Object.values(store.users || {})) {
    if (Array.isArray(u?.numbers) && u.numbers.some(n => normalizePeerId(n?.code) === norm)) return true;
  }
  for (const c of Object.values(store.cards || {})) {
    if (c && normalizePeerId(c.sanadNumber) === norm) return true;
  }
  return false;
}

function buildTieredSuffix(planId) {
  const plan = PLANS.find(p => p.id === planId) || PLANS[4];
  const prefix2 = String(plan.prefix || "88").slice(0, 2);
  const need = Math.max(1, (plan.digits || 8) - prefix2.length);
  if (planId === "vip10") {
    const vipPool = ["201020", "202026", "100088", "777788", "808088", "909088", "505088"];
    return { prefix: prefix2, suffix: vipPool[crypto.randomInt(0, vipPool.length)].slice(0, need) };
  }
  const max = 10 ** need;
  const min = 10 ** (need - 1);
  return { prefix: prefix2, suffix: String(crypto.randomInt(min, max)) };
}

function generateUniqueNumber(planId) {
  const plan = PLANS.find(p => p.id === planId) || PLANS[4];
  let guard = 0;
  while (guard < 1200) {
    const { prefix, suffix } = buildTieredSuffix(plan.id);
    const code = `${prefix}${suffix}`.slice(0, 8);
    if (/^88\d{6}$/.test(code) && !isCodeUsed(code)) {
      reservedCodes.add(code);
      return { code, plan };
    }
    guard++;
  }
  for (let n = 100000; n <= 999999; n++) {
    const code = `88${n}`;
    if (!isCodeUsed(code)) {
      reservedCodes.add(code);
      return { code, plan };
    }
  }
  throw new Error("number_pool_exhausted");
}

function syncContactEverywhere(rawContact, { attachToGroupId = "", attachToRoomCode = "" } = {}) {
  const code = normalizePeerId(rawContact.code || rawContact.sanadCode);
  if (!code || isGroupOrRoomId(code)) return null;

  const prev = store.contacts[code] || {};
  const contact = {
    code,
    name: code === SUPPORT_LINE ? "دعم سند المباشر" : String(rawContact.name || prev.name || code).trim().slice(0, 120),
    email: String(rawContact.email ?? prev.email ?? "").trim().slice(0, 160),
    phone: String(rawContact.phone ?? prev.phone ?? "").trim().slice(0, 40),
    plan: String(rawContact.plan ?? prev.plan ?? "Sanad").slice(0, 60),
    planPrice: String(rawContact.planPrice ?? prev.planPrice ?? "").slice(0, 20),
    savedInPhonebook: rawContact.savedInPhonebook !== undefined ? Boolean(rawContact.savedInPhonebook) : true,
    updatedAt: new Date().toISOString()
  };
  store.contacts[code] = contact;

  if (attachToGroupId) {
    const grp = store.groups.find(g => g.id === attachToGroupId);
    if (grp && !grp.members.includes(code)) grp.members.push(code);
  }
  if (attachToRoomCode) {
    const room = store.rooms.find(r => r.code === attachToRoomCode);
    if (room) {
      room.members = Array.isArray(room.members) ? room.members : [];
      if (!room.members.includes(code)) room.members.push(code);
    }
  }

  return contact;
}

function resolveDisplayName(peerId, ownerCode = "") {
  const norm = normalizePeerId(peerId);
  if (!norm) return "";
  if (norm === SUPPORT_LINE) return "دعم سند المباشر";
  const ownerBook = ownerCode ? store.users[normalizePeerId(ownerCode)]?.addressBook : null;
  if (ownerBook && ownerBook[norm]?.name) return ownerBook[norm].name;
  const c = store.contacts[norm];
  if (c && c.savedInPhonebook !== false && c.name) return c.name;
  return norm;
}

function isSavedInContacts(peerId, ownerCode = "") {
  const norm = normalizePeerId(peerId);
  if (!norm) return false;
  if (norm === SUPPORT_LINE) return true;
  const ownerBook = ownerCode ? store.users[normalizePeerId(ownerCode)]?.addressBook : null;
  if (ownerBook && ownerBook[norm]) return true;
  const c = store.contacts[norm];
  return Boolean(c && c.savedInPhonebook !== false);
}

function buildVCard(contact) {
  const safeName = String(contact.name || contact.code).replace(/[\r\n;]/g, " ");
  return [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${safeName}`,
    "ORG:Sanad Digital Network",
    `TEL;TYPE=CELL,VOICE:${contact.code}`,
    contact.email ? `EMAIL;TYPE=INTERNET:${contact.email}` : "",
    `NOTE:Sanad ID ${contact.code} (${contact.plan || "Sanad"})`,
    "END:VCARD"
  ].filter(Boolean).join("\r\n");
}

function readPlaylistJson() {
  const playlistPath = path.join(RADIO_DIR, "playlist.json");
  if (!fs.existsSync(playlistPath)) return [];
  try {
    const raw = JSON.parse(fs.readFileSync(playlistPath, "utf8"));
    if (Array.isArray(raw)) return raw;
    if (Array.isArray(raw?.tracks)) return raw.tracks;
    if (Array.isArray(raw?.items)) return raw.items;
    return [];
  } catch (_) {
    return [];
  }
}

function getLocalRadioTrackPaths() {
  const dirs = [RADIO_TRACKS_DIR, RADIO_DIR];
  const seen = new Set();
  const list = [];

  for (const item of readPlaylistJson()) {
    const rawFile = typeof item === "string" ? item : (item?.file || item?.url || item?.src || "");
    const cleanName = path.basename(String(rawFile || "").split("?")[0]);
    if (!cleanName || !/\.(mp3|ogg|aac|m4a|wav)$/i.test(cleanName)) continue;
    for (const dir of dirs) {
      const candidate = path.join(dir, cleanName);
      if (fs.existsSync(candidate) && !seen.has(candidate)) {
        seen.add(candidate);
        list.push(candidate);
        break;
      }
    }
  }

  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    let files = [];
    try {
      files = fs.readdirSync(dir)
        .filter(f => /\.(mp3|ogg|aac|m4a|wav)$/i.test(f))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    } catch (_) {
      continue;
    }
    for (const f of files) {
      const full = path.join(dir, f);
      if (!seen.has(full)) {
        seen.add(full);
        list.push(full);
      }
    }
  }
  return list;
}

function readRadioFrequencies() {
  const freqPath = path.join(CLIENT_RADIO_DIR, "sanad-radio-frequencies.json");
  if (!fs.existsSync(freqPath)) return [];
  try {
    const data = JSON.parse(fs.readFileSync(freqPath, "utf8"));
    return Array.isArray(data) ? data : (Array.isArray(data?.frequencies) ? data.frequencies : []);
  } catch (_) {
    return [];
  }
}

function isValidHttpUrl(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "::1" ||
      host === "0.0.0.0" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      /^169\.254\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch (_) {
    return false;
  }
}

async function trySendEmailBestEffort({ to, subject, text }) {
  const email = String(to || "").trim();
  if (!email.includes("@")) return { sent: false, reason: "no_email" };
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM || "Sanad <no-reply@sanad.local>";
  if (!apiKey || typeof fetch !== "function") {
    return { sent: false, reason: "mail_provider_not_configured" };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [email], subject, text }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!resp.ok) return { sent: false, reason: `provider_status_${resp.status}` };
    return { sent: true };
  } catch (_) {
    return { sent: false, reason: "mail_delivery_skipped" };
  }
}

async function sendWebPushToPeer(targetId, notif) {
  const norm = normalizePeerId(targetId);
  if (!norm || isGroupOrRoomId(norm) || !pushEnabled) return { sent: 0, pruned: 0 };

  const subs = Array.isArray(store.pushSubscriptions[norm]) ? store.pushSubscriptions[norm] : [];
  if (!subs.length) return { sent: 0, pruned: 0 };

  const peer = notif.threadId || notif.from || "";
  const payload = JSON.stringify({
    title: notif.title || "منظومة سند",
    body: notif.body || "وصلك تحديث جديد في منظومة سند",
    kind: notif.kind || "message",
    callKind: notif.callKind || "",
    callId: notif.callId || "",
    ring: Boolean(notif.ring),
    from: notif.from || "",
    fromName: notif.fromName || "",
    peer,
    threadId: notif.threadId || peer,
    url: peer ? `./?peer=${encodeURIComponent(peer)}` : "./",
    tag: notif.kind === "call" ? `sanad-call-${notif.from || peer || "peer"}` : `sanad-msg-${peer || "general"}`,
    ts: notif.ts || Date.now()
  });

  const alive = [];
  let sent = 0;
  let pruned = 0;

  for (const sub of subs) {
    if (!sub || !sub.endpoint) continue;
    try {
      await webpush.sendNotification(sub, payload, {
        TTL: notif.kind === "call" ? 35 : 300,
        urgency: notif.kind === "call" ? "high" : "normal"
      });
      alive.push(sub);
      sent++;
    } catch (err) {
      const status = Number(err?.statusCode || 0);
      if (status === 404 || status === 410) {
        pruned++;
      } else {
        alive.push(sub);
      }
    }
  }

  if (alive.length) store.pushSubscriptions[norm] = alive.slice(-10);
  else delete store.pushSubscriptions[norm];
  if (pruned > 0) persistStore();

  return { sent, pruned };
}

function parseMultipartSingleFile(req) {
  return new Promise((resolve, reject) => {
    const ct = String(req.headers["content-type"] || "");
    const m = ct.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
    if (!m) return reject(new Error("invalid_multipart_boundary"));
    const boundary = Buffer.from(`--${m[1] || m[2]}`);
    const chunks = [];
    let total = 0;
    let aborted = false;

    req.on("data", (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > MAX_UPLOAD_BYTES + 1024 * 1024) {
        aborted = true;
        req.destroy();
        return reject(new Error("file_too_large"));
      }
      chunks.push(chunk);
    });
    req.on("error", (e) => { if (!aborted) reject(e); });
    req.on("end", () => {
      if (aborted) return;
      const buf = Buffer.concat(chunks);
      const fields = {};
      let file = null;
      let pos = buf.indexOf(boundary);
      while (pos !== -1) {
        const start = pos + boundary.length;
        if (buf.slice(start, start + 2).equals(Buffer.from("--"))) break;
        const headerEnd = buf.indexOf(Buffer.from("\r\n\r\n"), start);
        if (headerEnd === -1) break;
        const rawHeaders = buf.slice(start, headerEnd).toString("utf8");
        const bodyStart = headerEnd + 4;
        const nextBoundary = buf.indexOf(boundary, bodyStart);
        if (nextBoundary === -1) break;
        let partBody = buf.slice(bodyStart, nextBoundary);
        if (partBody.slice(-2).equals(Buffer.from("\r\n"))) partBody = partBody.slice(0, -2);

        const nameMatch = rawHeaders.match(/name="([^"]+)"/i);
        const fileMatch = rawHeaders.match(/filename="([^"]*)"/i);
        const typeMatch = rawHeaders.match(/Content-Type:\s*([^\r\n]+)/i);
        const fieldName = nameMatch ? nameMatch[1] : "";

        if (fileMatch && fileMatch[1]) {
          file = {
            fieldName,
            fileName: fileMatch[1],
            mimeType: typeMatch ? typeMatch[1].trim() : "",
            buffer: partBody
          };
        } else if (fieldName) {
          fields[fieldName] = partBody.toString("utf8");
        }
        pos = nextBoundary;
      }
      resolve({ fields, file });
    });
  });
}

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

const allowedOrigins = String(process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map(s => s.trim())
  .filter(Boolean);

function isOriginAllowed(origin) {
  if (!origin) return true;
  if (!allowedOrigins.length) return true;
  return allowedOrigins.includes(origin);
}

app.use(cors({
  origin: (origin, cb) => (isOriginAllowed(origin) ? cb(null, true) : cb(new Error("cors_blocked")))
}));
app.use(express.json({ limit: "35mb" }));

app.use((req, res, next) => {
  const reqId = crypto.randomBytes(6).toString("hex");
  req.requestId = reqId;
  res.setHeader("X-Request-Id", reqId);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.path === "/sw.js" || req.path === "/SW.js" || req.path === "/sanad-hotfix.js") {
    res.setHeader("Cache-Control", "no-store, must-revalidate");
  }
  next();
});

/* PWA Manifest */
app.get("/manifest.json", (_req, res) => {
  const customManifest = path.join(PUBLIC_DIR, "manifest.json");
  if (fs.existsSync(customManifest)) {
    return res.type("application/manifest+json").sendFile(customManifest);
  }
  res.type("application/manifest+json").json({
    name: "Sanad — منظومة الاتصال الرقمية",
    short_name: "Sanad",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "fullscreen"],
    orientation: "portrait",
    background_color: "#0b131f",
    theme_color: "#0b131f",
    lang: "ar",
    dir: "rtl",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" }
    ]
  });
});

if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR, { maxAge: "1h", etag: true }));
}

app.use("/uploads", express.static(UPLOADS_DIR, {
  maxAge: "7d",
  etag: true,
  setHeaders(res, filePath) {
    const ext = path.extname(filePath).toLowerCase();
    if (![".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp3", ".m4a", ".wav", ".ogg", ".aac", ".webm", ".mp4", ".pdf", ".vcf"].includes(ext)) {
      res.setHeader("Content-Disposition", `attachment; filename="${path.basename(filePath)}"`);
    }
  }
}));

const onlineClients = new Map();
const lastActivityMap = new Map();

function markPeerActivity(peerId) {
  const norm = normalizePeerId(peerId);
  if (norm) lastActivityMap.set(norm, Date.now());
}

function isPeerOnline(peerId) {
  const norm = normalizePeerId(peerId);
  const set = onlineClients.get(norm);
  if (set && set.size) return true;
  const lastAct = lastActivityMap.get(norm) || 0;
  return (Date.now() - lastAct) < 60_000;
}

function getClientPresence(sanadId) {
  const norm = normalizePeerId(sanadId);
  const set = onlineClients.get(norm);
  if (set && set.size) {
    const p = normalizePresence(set.values().next().value?.presence);
    return p === "invisible" ? "online" : p;
  }
  const lastAct = lastActivityMap.get(norm) || 0;
  if ((Date.now() - lastAct) < 60_000) return "online";
  return "invisible";
}

function broadcast(payload, targetIds = null, { skipInvisible = false } = {}) {
  const raw = JSON.stringify(payload);
  const targets = targetIds && targetIds.length
    ? [...new Set(targetIds.map(id => normalizePeerId(id)).filter(Boolean))]
    : Array.from(onlineClients.keys());

  let deliveredCount = 0;
  for (const id of targets) {
    const set = onlineClients.get(id);
    if (!set) continue;
    for (const entry of set) {
      if (skipInvisible && entry.presence === "invisible") continue;
      if (entry.ws.readyState === 1) {
        try { entry.ws.send(raw); deliveredCount++; } catch (_) {}
      }
    }
  }
  return deliveredCount;
}

function getGroupOrRoomMembers(targetId) {
  const grp = store.groups.find(g => g.id === targetId);
  if (grp && Array.isArray(grp.members)) return grp.members;
  const room = store.rooms.find(r => r.code === targetId);
  if (room && Array.isArray(room.members)) return room.members;
  return [];
}

function queueOfflineMessage(targetId, msg) {
  const norm = normalizePeerId(targetId);
  if (!norm || isGroupOrRoomId(norm)) return;
  if (!Array.isArray(store.offlineInbox[norm])) store.offlineInbox[norm] = [];
  if (!store.offlineInbox[norm].some(m => m.id === msg.id)) {
    store.offlineInbox[norm].push(msg);
    store.offlineInbox[norm] = store.offlineInbox[norm].slice(-150);
    persistStore();
  }
}

function buildAppNotification({ kind, from, to, threadId, title, body, callKind = "", callId = "", ring = false, msgId = "" }) {
  const fromNorm = normalizePeerId(from);
  const toNorm = normalizePeerId(to);
  const inContacts = isSavedInContacts(fromNorm, toNorm);
  const displayFromName = resolveDisplayName(fromNorm, toNorm);
  const callLabel = callKind === "video" ? "مكالمة فيديو" : "مكالمة صوتية";

  return {
    id: "notif_" + crypto.randomUUID(),
    source: "peer",
    kind,
    callKind: kind === "call" ? (callKind || "audio") : "",
    callId: kind === "call" ? callId : "",
    ring: Boolean(ring),
    from: fromNorm,
    fromName: displayFromName,
    inContacts,
    to: toNorm,
    threadId: threadId || fromNorm,
    msgId,
    title: title || (kind === "call" ? `${callLabel} — ${displayFromName}` : displayFromName),
    body: body || (kind === "call" ? (ring ? "رنين وارد..." : callLabel) : "رسالة جديدة"),
    ts: Date.now()
  };
}

function deliverNotificationToPeer(targetId, notif) {
  const norm = normalizePeerId(targetId);
  if (!norm || isGroupOrRoomId(norm)) return false;
  const delivered = broadcast({ type: "app_notification", notification: notif }, [norm]) > 0;
  if (!delivered) {
    if (!Array.isArray(store.offlineNotifications[norm])) store.offlineNotifications[norm] = [];
    store.offlineNotifications[norm].push(notif);
    store.offlineNotifications[norm] = store.offlineNotifications[norm].slice(-100);
    persistStore();
  }
  sendWebPushToPeer(norm, notif).catch(() => {});
  return delivered;
}

function appendCallLog({ callId = "", from, to, direction = "outgoing", kind = "audio", status = "completed", durationSec = 0 }) {
  const fromNorm = normalizePeerId(from);
  const toNorm = normalizePeerId(to);
  const entry = {
    id: callId || ("c_" + Date.now() + "_" + crypto.randomBytes(2).toString("hex")),
    by: fromNorm,
    from: fromNorm,
    to: toNorm,
    peer: direction === "incoming" ? fromNorm : toNorm,
    peerName: resolveDisplayName(direction === "incoming" ? fromNorm : toNorm, direction === "incoming" ? toNorm : fromNorm),
    direction,
    kind: kind === "video" ? "video" : "audio",
    status,
    durationSec: Math.max(0, Number(durationSec || 0)),
    inContacts: isSavedInContacts(fromNorm, toNorm),
    at: new Date().toISOString()
  };
  store.calls.unshift(entry);
  store.calls = store.calls.slice(-400);
  persistStore();
  return entry;
}

function clearCallSession(callId) {
  const session = activeCalls.get(callId);
  if (!session) return;
  if (session.ringTimer) clearTimeout(session.ringTimer);
  activeCalls.delete(callId);
}

function isSpamBurst(from, to) {
  const key = `${from}->${to}`;
  const now = Date.now();
  const list = (recentSpamTracker.get(key) || []).filter(t => now - t < 5000);
  list.push(now);
  recentSpamTracker.set(key, list);
  return list.length > 12;
}

function storeAndDeliverMessage(rawBody, senderWs = null) {
  pruneExpiredMessages();
  const body = rawBody || {};
  const msgId = String(body.id || "m_" + crypto.randomUUID());
  const existing = messagesById.get(msgId);
  if (existing) return { message: existing, deduped: true, delivered: true };

  const from = normalizePeerId(body.from || body.senderId || "");
  const to = normalizePeerId(body.to || body.toNumber || body.threadId || "");
  if (!from || !to) return { ok: false, error: "invalid_parties" };
  markPeerActivity(from);

  if (isSpamBurst(from, to)) {
    return { ok: false, error: "anti_spam_throttled" };
  }

  const hasContent = Boolean(
    String(body.text || "").trim() ||
    String(body.audioUrl || "").trim() ||
    String(body.mediaUrl || "").trim() ||
    (body.enc && typeof body.enc === "object")
  );
  if (!hasContent) return { ok: false, error: "empty_message" };

  const isGroup = isGroupOrRoomId(to);
  if (isGroup) {
    const ch = store.groups.find(g => g.id === to);
    if (ch && ch.kind === "channel") {
      const allowed = new Set([...(ch.admins || []), ch.owner, SUPPORT_LINE].filter(Boolean));
      if (!allowed.has(from)) {
        return { ok: false, error: "channel_read_only" };
      }
    }
    const members = getGroupOrRoomMembers(to);
    if (!members.includes(from) && from !== SUPPORT_LINE) {
      const grp = store.groups.find(g => g.id === to);
      if (grp) grp.members.push(from);
      else {
        const room = store.rooms.find(r => r.code === to);
        if (room) {
          room.members = Array.isArray(room.members) ? room.members : [];
          room.members.push(from);
        }
      }
    }
  }

  const threadId = isGroup ? to : normalizePeerId(body.threadId || to);
  const ttlSec = Math.max(0, Math.min(Number(body.ttlSec || 0), 90 * 24 * 3600));
  const ts = Number(body.ts || Date.now());
  const senderContact = store.contacts[from];
  const inContacts = isSavedInContacts(from, to);

  const msg = {
    id: msgId,
    threadId,
    scope: isGroup ? "group" : "personal",
    from,
    senderId: from,
    fromName: resolveDisplayName(from, to),
    inContacts,
    to,
    kind: String(body.kind || (body.audioUrl ? "audio" : body.mediaUrl ? "media" : "text")),
    text: String(body.text || "").slice(0, 8000),
    enc: body.enc && typeof body.enc === "object" ? body.enc : null,
    encrypted: Boolean(body.encrypted || body.enc),
    edited: Boolean(body.edited),
    reactions: body.reactions && typeof body.reactions === "object" ? body.reactions : {},
    replyTo: body.replyTo && typeof body.replyTo === "object" ? {
      id: String(body.replyTo.id || ""),
      text: String(body.replyTo.text || "").slice(0, 300),
      from: normalizePeerId(body.replyTo.from || "")
    } : null,
    audioUrl: String(body.audioUrl || ""),
    audioDur: String(body.audioDur || ""),
    mediaName: String(body.mediaName || "").slice(0, 260),
    mediaUrl: String(body.mediaUrl || ""),
    mediaType: String(body.mediaType || ""),
    mediaSize: Number(body.mediaSize || 0),
    folderEntries: Array.isArray(body.folderEntries) ? body.folderEntries.slice(0, 200) : [],
    viewOnce: Boolean(body.viewOnce),
    openedOnce: Boolean(body.openedOnce),
    silent: Boolean(body.silent),
    status: String(body.status || "✓"),
    ttlSec,
    expiresAt: ttlSec > 0 ? Number(body.expiresAt || ts + ttlSec * 1000) : 0,
    ts,
    time: body.time || new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  };

  store.messages.push(msg);
  messagesById.set(msg.id, msg);
  if (store.messages.length > MAX_STORED_MESSAGES) {
    const evicted = store.messages.splice(0, store.messages.length - MAX_STORED_MESSAGES);
    for (const old of evicted) {
      if (old?.id) messagesById.delete(old.id);
    }
  }

  let delivered = false;
  if (isGroup) {
    const members = getGroupOrRoomMembers(to);
    const recipients = members.filter(m => m !== from);
    delivered = broadcast({ type: "new_message", message: msg }, recipients) > 0;
    if (!msg.silent) {
      for (const r of recipients) {
        const notif = buildAppNotification({
          kind: "message",
          from,
          to: r,
          threadId: to,
          title: `${resolveDisplayName(from, r)} (${senderContact?.name || to})`,
          body: msg.viewOnce ? "رسالة لمرة واحدة" : msg.kind === "audio" ? "رسالة صوتية" : msg.kind === "media" ? (msg.mediaName || "مرفق") : (msg.text || "رسالة جديدة"),
          msgId: msg.id
        });
        deliverNotificationToPeer(r, notif);
      }
    }
  } else {
    delivered = broadcast({ type: "new_message", message: msg }, [to]) > 0;
    if (!delivered) queueOfflineMessage(to, msg);
    if (!msg.silent) {
      const notif = buildAppNotification({
        kind: "message",
        from,
        to,
        threadId: from,
        title: resolveDisplayName(from, to),
        body: msg.viewOnce ? "رسالة لمرة واحدة" : msg.kind === "audio" ? "رسالة صوتية" : msg.kind === "media" ? (msg.mediaName || "مرفق") : (msg.text || "رسالة جديدة"),
        msgId: msg.id
      });
      deliverNotificationToPeer(to, notif);
    }
  }
  if (delivered && msg.status === "✓") msg.status = "✓✓";
  persistStore();

  if (senderWs && senderWs.readyState === 1) {
    try { senderWs.send(JSON.stringify({ type: "message_ack", id: msg.id, to, delivered, status: msg.status })); } catch (_) {}
  }

  return { message: msg, deduped: false, delivered };
}

/* Web Push Endpoints */
app.get("/api/push/vapid-public-key", (_req, res) => {
  res.json({
    ok: true,
    enabled: pushEnabled,
    libraryInstalled: Boolean(webpush),
    publicKey: pushEnabled ? VAPID_PUBLIC_KEY : ""
  });
});

app.post("/api/push/subscribe", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "push_sub" }), (req, res) => {
  const sanadId = normalizePeerId(req.body?.sanadId || req.body?.sanadCode || "");
  const sub = req.body?.subscription;
  if (!sanadId || isGroupOrRoomId(sanadId) || !sub?.endpoint) {
    return res.status(400).json({ ok: false, error: "invalid_subscription" });
  }

  const list = Array.isArray(store.pushSubscriptions[sanadId]) ? store.pushSubscriptions[sanadId] : [];
  const idx = list.findIndex(x => x && x.endpoint === sub.endpoint);
  const record = {
    endpoint: String(sub.endpoint),
    expirationTime: sub.expirationTime ?? null,
    keys: sub.keys && typeof sub.keys === "object" ? {
      p256dh: String(sub.keys.p256dh || ""),
      auth: String(sub.keys.auth || "")
    } : {},
    updatedAt: new Date().toISOString()
  };

  if (idx >= 0) list[idx] = record;
  else list.push(record);

  store.pushSubscriptions[sanadId] = list.slice(-10);
  persistStore();
  res.json({ ok: true, count: store.pushSubscriptions[sanadId].length, pushEnabled });
});

app.post("/api/push/unsubscribe", (req, res) => {
  const sanadId = normalizePeerId(req.body?.sanadId || req.body?.sanadCode || "");
  const endpoint = String(req.body?.endpoint || "").trim();
  if (sanadId && Array.isArray(store.pushSubscriptions[sanadId])) {
    store.pushSubscriptions[sanadId] = endpoint
      ? store.pushSubscriptions[sanadId].filter(x => x && x.endpoint !== endpoint)
      : [];
    if (!store.pushSubscriptions[sanadId].length) delete store.pushSubscriptions[sanadId];
    persistStore();
  }
  res.json({ ok: true });
});

app.post("/api/push/call-alert", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "push_call" }), async (req, res) => {
  const to = normalizePeerId(req.body?.to || "");
  const from = normalizePeerId(req.body?.from || "");
  const callKind = req.body?.kind === "video" ? "video" : "audio";
  const callId = String(req.body?.callId || "");
  if (!to || isGroupOrRoomId(to)) return res.status(400).json({ ok: false, error: "invalid_target" });

  const notif = buildAppNotification({
    kind: "call",
    from,
    to,
    threadId: from,
    callKind,
    callId,
    ring: true
  });
  const wsDelivered = deliverNotificationToPeer(to, notif);
  const pushRes = await sendWebPushToPeer(to, notif);
  res.json({ ok: true, wsDelivered, push: pushRes });
});

/* Health & Metrics */
app.get("/health", (_req, res) => {
  pruneExpiredMessages();
  res.json({
    ok: true,
    service: "SANAD Unified Server",
    version: "9.8.0",
    uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    supportLine: SUPPORT_LINE,
    pushEnabled,
    onlineUsers: onlineClients.size,
    activeCalls: activeCalls.size,
    contacts: Object.keys(store.contacts).length,
    messages: store.messages.length,
    cards: Object.keys(store.cards).length,
    calls: store.calls.length,
    tickets: store.supportTickets.length,
    profiles: Object.keys(store.users).length,
    tabs: TABS_CONFIG,
    settingsIndex: SETTINGS_INDEX,
    layout: LAYOUT_SAFE_CONFIG,
    iceServers: ICE_SERVERS
  });
});

app.get("/api/metrics", requireAdminToken, (_req, res) => {
  const mem = process.memoryUsage();
  res.json({
    ok: true,
    uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    pushEnabled,
    pushSubscribers: Object.keys(store.pushSubscriptions || {}).length,
    onlineUsers: onlineClients.size,
    activeCalls: activeCalls.size,
    pendingCallQueues: pendingCallSignals.size,
    spamKeys: recentSpamTracker.size,
    memoryMB: {
      rss: Math.round(mem.rss / 1024 / 1024),
      heapUsed: Math.round(mem.heapUsed / 1024 / 1024)
    }
  });
});

app.get("/api/tabs/config", (_req, res) => {
  res.json({
    ok: true,
    supportLine: SUPPORT_LINE,
    pushEnabled,
    tabs: TABS_CONFIG,
    settingsIndex: SETTINGS_INDEX,
    layout: LAYOUT_SAFE_CONFIG,
    iceServers: ICE_SERVERS,
    plans: PLANS,
    maxNumbers: MAX_NUMBERS,
    maxUploadBytes: MAX_UPLOAD_BYTES
  });
});

/* Federation & Receivers Bridge */
app.get("/api/federation/servers", (_req, res) => {
  res.json({
    ok: true,
    servers: FEDERATION_SERVERS,
    receiversCount: RECEIVER_ENDPOINTS.length,
    iceServers: ICE_SERVERS
  });
});

app.get("/api/receivers/status", (_req, res) => {
  const safeReceivers = (Array.isArray(RECEIVER_ENDPOINTS) ? RECEIVER_ENDPOINTS : []).map((r, idx) => ({
    id: r?.id || `rx-${idx + 1}`,
    name: r?.name || `Receiver ${idx + 1}`,
    protocol: r?.protocol || "rtmp/hls/ws",
    enabled: r?.enabled !== false
  }));
  res.json({ ok: true, receivers: safeReceivers });
});

/* Backup & Restore */
app.get("/api/backup/export", requireAdminToken, (req, res) => {
  const owner = normalizePeerId(req.query?.sanadCode || "");
  if (!owner) {
    return res.json({ ok: true, exportedAt: new Date().toISOString(), store });
  }
  const userProfile = store.users[owner] || null;
  const userMessages = store.messages.filter(m => m.from === owner || m.to === owner);
  const userCalls = store.calls.filter(c => c.from === owner || c.to === owner || c.peer === owner || c.by === owner);
  res.json({
    ok: true,
    exportedAt: new Date().toISOString(),
    sanadCode: owner,
    profile: userProfile,
    contacts: store.contacts,
    messages: userMessages,
    calls: userCalls
  });
});

app.post("/api/backup/restore", requireAdminToken, (req, res) => {
  const data = req.body && typeof req.body === "object" ? req.body : {};
  const scrubbed = scrubStoreData(data);

  if (data.profile && data.profile.sanadCode) {
    const code = normalizePeerId(data.profile.sanadCode);
    if (code && scrubbed.users[code]) {
      store.users[code] = { ...store.users[code], ...scrubbed.users[code], sanadCode: code };
    }
  }
  store.contacts = scrubContactsMap(data.contacts, store.contacts);

  if (Array.isArray(scrubbed.messages)) {
    for (const m of scrubbed.messages) {
      if (m && m.id && !messagesById.has(m.id)) {
        store.messages.push(m);
        messagesById.set(m.id, m);
      }
    }
    store.messages = store.messages.slice(-MAX_STORED_MESSAGES);
    rebuildMessageIndex();
  }
  if (Array.isArray(scrubbed.calls)) {
    const existingIds = new Set(store.calls.map(c => c.id));
    for (const c of scrubbed.calls) {
      if (c && c.id && !existingIds.has(c.id)) {
        store.calls.unshift(c);
        existingIds.add(c.id);
      }
    }
    store.calls = store.calls.slice(-400);
  }
  flushStoreSync();
  res.json({ ok: true, restoredAt: new Date().toISOString() });
});

/* Share Link & Contact vCard */
app.get("/api/share/link", (req, res) => {
  const code = normalizePeerId(req.query?.code || SUPPORT_LINE) || SUPPORT_LINE;
  const contact = store.contacts[code] || { code, name: `Sanad ${code}` };
  const origin = `${req.protocol}://${req.get("host")}`;
  const shareUrl = `${origin}/?sanad=${encodeURIComponent(code)}`;
  const shareText = `تواصل معي عبر منظومة سند (${contact.name}) على الرقم ${code}: ${shareUrl}`;
  res.json({
    ok: true,
    code,
    name: contact.name,
    shareUrl,
    shareText,
    vcardUrl: `/api/contacts/${encodeURIComponent(code)}/vcard`
  });
});

app.get("/api/contacts/:code/vcard", (req, res) => {
  const code = normalizePeerId(req.params.code);
  const contact = store.contacts[code] || { code, name: `Sanad ${code}` };
  const vcf = buildVCard(contact);
  res.setHeader("Content-Type", "text/vcard; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="sanad-${code}.vcf"`);
  res.send(vcf);
});

/* Support Tickets */
app.get("/api/support/tickets", requireAdminToken, (_req, res) => {
  res.json({ ok: true, tickets: store.supportTickets.slice(-100) });
});

app.post("/api/support/ticket", rateLimit({ windowMs: 60_000, max: 15, keyPrefix: "ticket" }), (req, res) => {
  const body = req.body || {};
  const message = String(body.message || "").trim().slice(0, 4000);
  if (!message) return res.status(400).json({ ok: false, error: "message_required" });

  const from = normalizePeerId(body.from || body.sanadCode || "") || String(body.from || "guest").slice(0, 64);
  const ticket = {
    id: "tkt_" + Date.now().toString(36) + "_" + crypto.randomBytes(2).toString("hex"),
    from,
    message,
    status: "open",
    createdAt: new Date().toISOString()
  };

  store.supportTickets.unshift(ticket);
  store.supportTickets = store.supportTickets.slice(-500);
  persistStore();
  res.json({ ok: true, ticket });
});

/* Uploads */
app.post("/api/uploads", rateLimit({ windowMs: 60_000, max: 25, keyPrefix: "upload" }), async (req, res) => {
  try {
    const ct = String(req.headers["content-type"] || "");
    let kind = "file";
    let originalName = "attachment.bin";
    let explicitMime = "";
    let buffer = null;
    let folderEntries = [];

    if (ct.includes("multipart/form-data")) {
      const parsed = await parseMultipartSingleFile(req);
      if (!parsed.file || !parsed.file.buffer?.length) {
        return res.status(400).json({ ok: false, error: "empty_file" });
      }
      kind = String(parsed.fields.kind || "file").toLowerCase();
      originalName = parsed.file.fileName || originalName;
      explicitMime = parsed.file.mimeType || "";
      buffer = parsed.file.buffer;
    } else {
      const body = req.body || {};
      kind = String(body.kind || "file").toLowerCase();
      originalName = String(body.name || (kind === "audio" ? "voice.webm" : kind === "folder" ? "folder.zip" : "attachment.bin"));
      const rawData = String(body.dataUrl || body.base64 || "");
      if (!rawData) return res.status(400).json({ ok: false, error: "file_data_required" });
      const match = rawData.match(/^data:([^;]+);base64,(.+)$/);
      explicitMime = match ? match[1] : String(body.mimeType || "");
      buffer = Buffer.from(match ? match[2] : rawData, "base64");
      folderEntries = Array.isArray(body.folderEntries) ? body.folderEntries.slice(0, 200) : [];
    }

    if (!buffer || !buffer.length) return res.status(400).json({ ok: false, error: "empty_file" });
    if (buffer.length > MAX_UPLOAD_BYTES) {
      return res.status(413).json({ ok: false, error: "file_too_large", maxBytes: MAX_UPLOAD_BYTES });
    }

    const fallbackExt = kind === "audio" ? ".webm" : kind === "image" ? ".jpg" : kind === "video" ? ".mp4" : kind === "folder" ? ".zip" : ".bin";
    const storedName = safeFileName(originalName, fallbackExt);
    const destPath = path.resolve(UPLOADS_DIR, storedName);
    if (!destPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) {
      return res.status(400).json({ ok: false, error: "invalid_path" });
    }
    fs.writeFileSync(destPath, buffer);

    res.json({
      ok: true,
      kind,
      name: originalName,
      storedName,
      url: `/uploads/${encodeURIComponent(storedName)}`,
      mimeType: detectMime(originalName, kind, explicitMime, buffer),
      size: buffer.length,
      folderEntries
    });
  } catch (err) {
    const code = err?.message === "file_too_large" ? 413 : 400;
    res.status(code).json({ ok: false, error: err?.message || "upload_failed" });
  }
});

/* OTP */
async function handleOtp(req, res) {
  const channel = String(req.body?.channel || "email").toLowerCase();
  const target = String(req.body?.target || req.body?.phone || req.body?.email || req.body?.socialHandle || "").trim();
  if (!target) return res.status(400).json({ ok: false, error: "target_required" });

  const code = String(crypto.randomInt(100000, 1000000));
  store.otps[target.toLowerCase()] = { code, channel, expiresAt: Date.now() + 10 * 60 * 1000 };
  persistStore();

  const mailResult = channel === "email"
    ? await trySendEmailBestEffort({ to: target, subject: "كود تفعيل سَنَد | Sanad OTP", text: `كود التفعيل الخاص بك: ${code}` })
    : { sent: false, reason: "channel_local" };

  const exposeDevOtp = NODE_ENV !== "production";
  res.json({
    ok: true,
    channel,
    devOtp: exposeDevOtp ? code : undefined,
    autoFillCode: exposeDevOtp ? code : undefined,
    mailDelivered: mailResult.sent,
    delivery: mailResult.sent ? `تم الإرسال إلى ${target}` : "تم توليد الكود"
  });
}
app.post("/api/auth/otp", rateLimit({ windowMs: 60_000, max: 10, keyPrefix: "otp" }), handleOtp);
app.post("/api/auth/request-otp", rateLimit({ windowMs: 60_000, max: 10, keyPrefix: "otp" }), handleOtp);

app.post("/api/auth/verify-otp", rateLimit({ windowMs: 60_000, max: 20, keyPrefix: "otp_verify" }), (req, res) => {
  const target = String(req.body?.target || req.body?.email || req.body?.phone || req.body?.socialHandle || "").trim().toLowerCase();
  const code = String(req.body?.code || "").trim();
  const rec = store.otps[target];
  if (!rec || Date.now() > rec.expiresAt) return res.status(400).json({ ok: false, error: "expired_or_missing" });
  if (rec.code !== code) return res.status(400).json({ ok: false, error: "invalid_code" });
  delete store.otps[target];
  persistStore();
  res.json({ ok: true, verified: true });
});

/* Cards & Numbers */
app.get("/api/cards", requireAdminToken, (_req, res) => {
  res.json({ ok: true, cards: Object.values(store.cards).slice(-100) });
});

app.post("/api/cards/issue", requireCardAuthIfEnabled, rateLimit({ windowMs: 60_000, max: 15, keyPrefix: "cards_issue" }), async (req, res) => {
  const body = req.body || {};
  const ownerCode = normalizePeerId(body.ownerCode || body.sanadCode || "account");
  const planId = String(body.planId || "vip10");
  const fullName = String(body.fullName || "").trim();
  const country = String(body.country || "").trim();
  const contact = String(body.contact || body.email || body.phone || "").trim();

  if (!fullName || !country || !contact) {
    return res.status(400).json({ ok: false, error: "holder_details_required" });
  }

  try {
    const issuedPayload = await runExclusiveIssuance(async () => {
      const ownerExisting = store.users[ownerCode];
      if (ownerExisting && Array.isArray(ownerExisting.numbers) && ownerExisting.numbers.length >= MAX_NUMBERS) {
        return { conflict: true, error: "max_numbers_reached" };
      }

      const { code, plan } = generateUniqueNumber(planId);
      let voucherCode = `SND-${plan.prefix.slice(0, 2)}-${crypto.randomInt(1000, 9999)}`;
      while (store.cards[voucherCode]) voucherCode = `SND-${plan.prefix.slice(0, 2)}-${crypto.randomInt(1000, 9999)}`;

      const card = {
        voucherCode,
        sanadNumber: code,
        planId: plan.id,
        planTitle: plan.title,
        price: plan.price,
        holderName: fullName,
        country,
        contact,
        ownerCode,
        issuedAt: new Date().toISOString(),
        redeemed: false
      };
      store.cards[voucherCode] = card;

      store.users[code] = {
        sanadCode: code,
        activeCode: code,
        fullName,
        country,
        email: contact.includes("@") ? contact : "",
        phone: contact.includes("@") ? "" : contact,
        plan: plan.title,
        addressBook: {},
        numbers: [{ code, planId: plan.id, label: plan.title, price: plan.price, voucherCode }]
      };

      syncContactEverywhere({
        code,
        name: fullName,
        email: contact.includes("@") ? contact : "",
        phone: contact.includes("@") ? "" : contact,
        plan: plan.title,
        planPrice: plan.price
      });

      const owner = store.users[ownerCode] || { sanadCode: ownerCode, numbers: [] };
      owner.numbers = Array.isArray(owner.numbers) ? owner.numbers : [];
      if (!owner.numbers.some(n => n.code === code) && owner.numbers.length < MAX_NUMBERS) {
        owner.numbers.unshift({ code, planId: plan.id, label: plan.title, price: plan.price, voucherCode, holderName: fullName });
      }
      store.users[ownerCode] = owner;
      flushStoreSync();

      return { card, voucherCode, code, owner };
    });

    if (issuedPayload.conflict) {
      return res.status(409).json({ ok: false, error: issuedPayload.error });
    }

    const mailResult = await trySendEmailBestEffort({
      to: contact,
      subject: "بطاقة رقم سَنَد | Sanad Card",
      text: `الرقم: ${issuedPayload.code}\nكود التفعيل: ${issuedPayload.voucherCode}`
    });

    res.json({
      ok: true,
      card: issuedPayload.card,
      autoFillCode: issuedPayload.voucherCode,
      activeNumber: issuedPayload.code,
      mailDelivered: mailResult.sent,
      numbers: issuedPayload.owner.numbers
    });
  } catch (err) {
    return res.status(409).json({ ok: false, error: err?.message || "number_pool_exhausted" });
  }
});

app.post("/api/cards/redeem", rateLimit({ windowMs: 60_000, max: 20, keyPrefix: "cards_redeem" }), (req, res) => {
  const voucherCode = String(req.body?.voucherCode || "").trim().toUpperCase();
  const ownerCode = normalizePeerId(req.body?.ownerCode || req.body?.sanadCode || "account");
  const card = store.cards[voucherCode];
  if (!card) return res.status(404).json({ ok: false, error: "card_not_found" });
  if (card.redeemed && card.redeemedBy && card.redeemedBy !== ownerCode) {
    return res.status(409).json({ ok: false, error: "card_already_redeemed" });
  }

  card.redeemed = true;
  card.redeemedBy = ownerCode;
  card.redeemedAt = new Date().toISOString();

  const user = store.users[ownerCode] || { sanadCode: ownerCode, numbers: [] };
  user.numbers = Array.isArray(user.numbers) ? user.numbers : [];
  if (!user.numbers.some(n => n.code === card.sanadNumber) && user.numbers.length < MAX_NUMBERS) {
    user.numbers.unshift({
      code: card.sanadNumber,
      planId: card.planId,
      label: card.planTitle,
      price: card.price,
      voucherCode,
      holderName: card.holderName || ""
    });
  }
  user.activeCode = card.sanadNumber;
  store.users[ownerCode] = user;
  persistStore();

  res.json({ ok: true, card, activeCode: card.sanadNumber, numbers: user.numbers });
});

/* Profile & Contacts */
app.get("/api/profile/:code", (req, res) => {
  const code = normalizePeerId(req.params.code) || "pending";
  const profile = store.users[code];
  if (!profile) return res.status(404).json({ ok: false, error: "not_found" });
  res.json({ ok: true, profile, presence: getClientPresence(code), online: isPeerOnline(code) });
});

app.post("/api/profile/upsert", (req, res) => {
  const code = normalizePeerId(req.body?.sanadCode) || "pending";
  const prev = store.users[code] || {};
  const numbers = Array.isArray(req.body?.numbers) ? req.body.numbers.slice(0, MAX_NUMBERS) : (prev.numbers || []);
  store.users[code] = {
    ...prev,
    sanadCode: code,
    activeCode: normalizePeerId(req.body?.activeCode || code) || code,
    fullName: String(req.body?.fullName ?? prev.fullName ?? "").trim().slice(0, 120),
    country: String(req.body?.country ?? prev.country ?? "").trim().slice(0, 80),
    email: String(req.body?.email ?? prev.email ?? "").trim().slice(0, 160),
    phone: String(req.body?.phone ?? prev.phone ?? "").trim().slice(0, 40),
    socialHandle: String(req.body?.socialHandle ?? prev.socialHandle ?? "").trim().slice(0, 80),
    plan: String(req.body?.plan ?? prev.plan ?? "VIP Sovereign").slice(0, 60),
    securityMode: String(req.body?.securityMode ?? prev.securityMode ?? "general").slice(0, 40),
    presence: normalizePresence(req.body?.presence ?? prev.presence ?? "online"),
    themeMode: normalizeThemeMode(req.body?.themeMode ?? prev.themeMode ?? "auto"),
    chatBgPattern: normalizeChatBgPattern(req.body?.chatBgPattern ?? prev.chatBgPattern ?? "arabesque"),
    language: String(req.body?.language ?? prev.language ?? "ar").trim().slice(0, 10) || "ar",
    addressBook: prev.addressBook && typeof prev.addressBook === "object" ? prev.addressBook : {},
    numbers,
    updatedAt: new Date().toISOString()
  };
  if (code && store.users[code].fullName) {
    syncContactEverywhere({
      code,
      name: store.users[code].fullName,
      email: store.users[code].email,
      phone: store.users[code].phone,
      plan: store.users[code].plan
    });
  }
  persistStore();
  res.json({ ok: true, profile: store.users[code] });
});

app.get("/api/contacts", (_req, res) => {
  store.contacts = scrubContactsMap(store.contacts, defaultStore.contacts);
  res.json({ ok: true, contacts: Object.values(store.contacts) });
});

app.get("/api/contacts/search", (req, res) => {
  const q = String(req.query?.q || "").trim().toLowerCase();
  const list = Object.values(store.contacts).filter(c => {
    if (!q) return true;
    return String(c.code || "").toLowerCase().includes(q) ||
      String(c.name || "").toLowerCase().includes(q) ||
      String(c.phone || "").toLowerCase().includes(q);
  });
  res.json({ ok: true, contacts: list.slice(0, 100) });
});

app.get("/api/contacts/directory", (req, res) => {
  const owner = normalizePeerId(req.query?.sanadId || "");
  const ownerBook = owner ? (store.users[owner]?.addressBook || {}) : {};
  const contacts = Object.values(store.contacts).map(c => {
    const custom = ownerBook[c.code];
    return {
      ...c,
      name: custom?.name || c.name,
      online: isPeerOnline(c.code),
      presence: getClientPresence(c.code),
      vcardUrl: `/api/contacts/${encodeURIComponent(c.code)}/vcard`
    };
  });
  res.json({ ok: true, contacts, groups: store.groups, rooms: store.rooms });
});

app.post("/api/contacts/upsert", (req, res) => {
  const code = normalizePeerId(req.body?.sanadCode || req.body?.code);
  const owner = normalizePeerId(req.body?.ownerCode || req.body?.sanadId || "");
  if (!code || isGroupOrRoomId(code)) return res.status(400).json({ ok: false, error: "sanadCode required" });
  const name = String(req.body?.name || code).trim().slice(0, 120);

  if (owner) {
    store.users[owner] = store.users[owner] || { sanadCode: owner, addressBook: {}, numbers: [] };
    store.users[owner].addressBook = store.users[owner].addressBook || {};
    store.users[owner].addressBook[code] = { code, name, updatedAt: new Date().toISOString() };
  }

  const contact = syncContactEverywhere(
    {
      code,
      name,
      email: String(req.body?.email || ""),
      phone: String(req.body?.phone || ""),
      plan: String(req.body?.plan || "Sanad"),
      planPrice: String(req.body?.planPrice || ""),
      savedInPhonebook: true
    },
    {
      attachToGroupId: String(req.body?.groupId || ""),
      attachToRoomCode: String(req.body?.roomCode || "")
    }
  );
  persistStore();
  res.json({ ok: true, contact, vcardUrl: `/api/contacts/${encodeURIComponent(code)}/vcard` });
});

app.post("/api/contacts/delete", (req, res) => {
  const code = normalizePeerId(req.body?.sanadCode || req.body?.code);
  const owner = normalizePeerId(req.body?.ownerCode || req.body?.sanadId || "");
  if (!code || code === SUPPORT_LINE) {
    return res.status(400).json({ ok: false, error: "cannot_delete_contact" });
  }
  if (owner && store.users[owner]?.addressBook) {
    delete store.users[owner].addressBook[code];
  }
  if (store.contacts[code]) {
    store.contacts[code].savedInPhonebook = false;
    delete store.contacts[code];
  }
  for (const grp of store.groups) {
    if (Array.isArray(grp.members)) grp.members = grp.members.filter(m => m !== code);
  }
  for (const room of store.rooms) {
    if (Array.isArray(room.members)) room.members = room.members.filter(m => m !== code);
  }
  persistStore();
  res.json({ ok: true, deletedCode: code });
});

/* Messages */
app.get("/api/messages", (req, res) => {
  pruneExpiredMessages();
  const threadId = normalizePeerId(req.query?.threadId || "");
  const viewer = normalizePeerId(req.query?.sanadId || "");
  if (!threadId || !viewer) return res.json({ ok: true, messages: [] });

  const isGrpThread = isGroupOrRoomId(threadId);
  const list = store.messages.filter(m => {
    if (isGrpThread) {
      if (m.to !== threadId && m.threadId !== threadId) return false;
      return getGroupOrRoomMembers(threadId).includes(viewer) || m.from === viewer;
    }
    if (isGroupOrRoomId(m.to) || isGroupOrRoomId(m.threadId) || isGroupOrRoomId(m.from)) return false;
    return (m.from === viewer && m.to === threadId) || (m.from === threadId && m.to === viewer);
  }).map(m => ({
    ...m,
    fromName: resolveDisplayName(m.from, viewer),
    inContacts: isSavedInContacts(m.from, viewer)
  }));
  res.json({ ok: true, messages: list.slice(-200) });
});

app.get("/api/messages/sync", (req, res) => {
  pruneExpiredMessages();
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  if (!sanadId) return res.json({ ok: true, messages: [] });
  const since = Number(req.query?.since || 0);

  const memberGroupIds = new Set([
    ...store.groups.filter(g => Array.isArray(g.members) && g.members.includes(sanadId)).map(g => g.id),
    ...store.rooms.filter(r => Array.isArray(r.members) && r.members.includes(sanadId)).map(r => r.code)
  ]);

  const list = store.messages.filter(m => {
    if (since && Number(m.ts || 0) <= since) return false;
    if (isGroupOrRoomId(m.to)) {
      return memberGroupIds.has(m.to) || m.from === sanadId;
    }
    return m.from === sanadId || m.to === sanadId;
  }).slice(-300).map(m => ({
    ...m,
    fromName: resolveDisplayName(m.from, sanadId),
    inContacts: isSavedInContacts(m.from, sanadId)
  }));
  res.json({ ok: true, messages: list });
});

app.post("/api/messages/send", rateLimit({ windowMs: 60_000, max: 120, keyPrefix: "msg_send" }), (req, res) => {
  const result = storeAndDeliverMessage(req.body || {}, null);
  if (result.error) return res.status(400).json({ ok: false, error: result.error });
  res.json({ ok: true, ...result });
});

app.post("/api/messages/read", (req, res) => {
  const id = String(req.body?.id || "").trim();
  const reader = normalizePeerId(req.body?.reader || req.body?.sanadId || "");
  if (!id) return res.status(400).json({ ok: false, error: "id_required" });
  const msg = messagesById.get(id);
  if (!msg) return res.status(404).json({ ok: false, error: "not_found" });
  msg.status = "👁";
  msg.readAt = Date.now();
  persistStore();
  broadcast({ type: "read_receipt", from: reader || msg.to, to: msg.from, id, messageId: id }, [msg.from]);
  res.json({ ok: true, message: msg });
});

app.post("/api/messages/edit", (req, res) => {
  const id = String(req.body?.id || "").trim();
  const text = String(req.body?.text || "").trim().slice(0, 8000);
  const actor = normalizePeerId(req.body?.actor || req.body?.from || "");
  if (!id || !text) return res.status(400).json({ ok: false, error: "invalid_edit" });
  const msg = messagesById.get(id);
  if (!msg) return res.status(404).json({ ok: false, error: "not_found" });
  if (actor && msg.from !== actor) return res.status(403).json({ ok: false, error: "forbidden" });
  msg.text = text;
  msg.edited = true;
  persistStore();
  const targets = isGroupOrRoomId(msg.to) ? getGroupOrRoomMembers(msg.to) : [msg.from, msg.to];
  broadcast({ type: "message_edited", id, text, edited: true }, targets);
  res.json({ ok: true, message: msg });
});

app.post("/api/messages/delete", (req, res) => {
  const id = String(req.body?.id || "").trim();
  const actor = normalizePeerId(req.body?.actor || req.body?.from || "");
  if (!id) return res.status(400).json({ ok: false, error: "id_required" });
  const msg = messagesById.get(id);
  if (!msg) return res.status(404).json({ ok: false, error: "not_found" });
  if (actor && msg.from !== actor) return res.status(403).json({ ok: false, error: "forbidden" });
  store.messages = store.messages.filter(m => m.id !== id);
  messagesById.delete(id);
  persistStore();
  const targets = isGroupOrRoomId(msg.to) ? getGroupOrRoomMembers(msg.to) : [msg.from, msg.to];
  broadcast({ type: "delete_message", id }, targets);
  broadcast({ type: "message_deleted", id }, targets);
  res.json({ ok: true, deletedId: id });
});

/* Groups & Rooms */
app.get("/api/groups", (req, res) => {
  const member = normalizePeerId(req.query?.sanadId || "");
  const groups = member
    ? store.groups.filter(g => Array.isArray(g.members) && g.members.includes(member))
    : store.groups;
  const rooms = member
    ? store.rooms.filter(r => Array.isArray(r.members) && r.members.includes(member))
    : store.rooms;
  res.json({ ok: true, groups, rooms });
});

app.post("/api/groups/create", (req, res) => {
  const name = String(req.body?.name || "").trim().slice(0, 120);
  if (!name) return res.status(400).json({ ok: false, error: "name required" });
  const creator = normalizePeerId(req.body?.creator || "") || SUPPORT_LINE;
  const rawMembers = Array.isArray(req.body?.members) ? req.body.members : [];
  const members = [...new Set([creator, ...rawMembers].map(normalizePeerId).filter(Boolean))];
  if (!members.length) return res.status(400).json({ ok: false, error: "members required" });
  const kind = req.body?.kind === "channel" ? "channel" : "group";
  const rawAdmins = Array.isArray(req.body?.admins) ? req.body.admins : [];
  const admins = [...new Set([creator, SUPPORT_LINE, ...rawAdmins].map(normalizePeerId).filter(Boolean))];
  const grp = {
    id: (kind === "channel" ? "chn-" : "grp-") + Date.now().toString().slice(-6),
    name,
    kind,
    owner: creator,
    admins,
    members
  };
  store.groups.unshift(grp);
  persistStore();
  res.json({ ok: true, group: grp });
});

app.post("/api/groups/members", (req, res) => {
  const groupId = String(req.body?.groupId || "").trim();
  const member = normalizePeerId(req.body?.member || "");
  const action = req.body?.action === "remove" ? "remove" : "add";
  if (!groupId || !member) return res.status(400).json({ ok: false, error: "groupId_and_member_required" });
  const grp = store.groups.find(g => g.id === groupId);
  if (!grp) return res.status(404).json({ ok: false, error: "group_not_found" });
  grp.members = Array.isArray(grp.members) ? grp.members : [];
  if (action === "add" && !grp.members.includes(member)) grp.members.push(member);
  if (action === "remove") grp.members = grp.members.filter(m => m !== member);
  persistStore();
  res.json({ ok: true, group: grp });
});

/* Calls */
app.get("/api/calls", (req, res) => {
  const peer = normalizePeerId(req.query?.sanadId || "");
  const list = peer ? store.calls.filter(c => c.peer === peer || c.by === peer || c.from === peer || c.to === peer) : store.calls;
  res.json({ ok: true, calls: list.slice(-100) });
});

app.get("/api/calls/search", (req, res) => {
  const q = String(req.query?.q || "").trim().toLowerCase();
  const viewer = normalizePeerId(req.query?.sanadId || "");
  const kind = String(req.query?.kind || "").trim().toLowerCase();
  const list = store.calls.filter(c => {
    if (viewer && c.from !== viewer && c.to !== viewer && c.peer !== viewer && c.by !== viewer) return false;
    if (kind && c.kind !== kind) return false;
    if (!q) return true;
    return String(c.peer || "").toLowerCase().includes(q) ||
      String(c.peerName || "").toLowerCase().includes(q) ||
      String(c.status || "").toLowerCase().includes(q);
  });
  res.json({ ok: true, calls: list.slice(0, 100) });
});

app.post("/api/calls/log", (req, res) => {
  const peer = normalizePeerId(req.body?.peer || req.body?.to || "");
  const by = normalizePeerId(req.body?.from || req.body?.by || "");
  const direction = String(req.body?.direction || "outgoing").slice(0, 20);
  const entry = appendCallLog({
    from: direction === "incoming" ? peer : by,
    to: direction === "incoming" ? by : peer,
    direction,
    kind: req.body?.kind || "audio",
    status: String(req.body?.status || "completed").slice(0, 24),
    durationSec: Math.max(0, Number(req.body?.durationSec || 0))
  });
  res.json({ ok: true, call: entry });
});

/* Radio */
app.get("/api/radio/stations", (_req, res) => {
  const localTracks = getLocalRadioTrackPaths();
  res.json({
    ok: true,
    mode: "LIVE_BROADCAST_WITH_LOCAL_FALLBACK",
    status: "on_air",
    localTracksCount: localTracks.length,
    stations: Object.values(RADIO_LIVE_META)
  });
});

app.get("/api/radio/playlist", (_req, res) => {
  const tracks = getLocalRadioTrackPaths().map((fullPath, idx) => ({
    index: idx,
    name: path.basename(fullPath),
    url: `/radio/${path.basename(fullPath)}`
  }));
  res.json({ ok: true, count: tracks.length, tracks });
});

app.get("/api/radio/frequencies", (_req, res) => {
  res.json({ ok: true, frequencies: readRadioFrequencies() });
});

app.get("/api/radio/status", (_req, res) => {
  const localTracks = getLocalRadioTrackPaths();
  res.json({
    ok: true,
    mode: "LIVE_BROADCAST_WITH_LOCAL_FALLBACK",
    localTracksCount: localTracks.length,
    hasQuranUpstream: isValidHttpUrl(process.env.RADIO_QURAN_URL),
    hasSanadUpstream: isValidHttpUrl(process.env.RADIO_UPSTREAM_URL),
    federationCount: FEDERATION_SERVERS.length
  });
});

function pipeUpstreamWithRedirects(rawUrl, res, cleanupRef, fallbackPump, redirectsLeft = 4) {
  if (!isValidHttpUrl(rawUrl) || redirectsLeft <= 0) {
    if (typeof fallbackPump === "function") return fallbackPump();
    if (!res.headersSent) res.status(503).end();
    else if (!res.writableEnded) res.end();
    return;
  }
  const client = rawUrl.startsWith("https:") ? https : http;
  const req = client.get(rawUrl, {
    headers: { "User-Agent": "SanadRadio/3.0", "Icy-MetaData": "0" }
  }, (upRes) => {
    cleanupRef.active = upRes;
    if ([301, 302, 303, 307, 308].includes(upRes.statusCode) && upRes.headers.location) {
      upRes.destroy();
      const nextUrl = new URL(upRes.headers.location, rawUrl).toString();
      return pipeUpstreamWithRedirects(nextUrl, res, cleanupRef, fallbackPump, redirectsLeft - 1);
    }
    if (upRes.statusCode && upRes.statusCode >= 400) {
      upRes.destroy();
      if (typeof fallbackPump === "function") return fallbackPump();
      if (!res.headersSent) res.status(503).end();
      else if (!res.writableEnded) res.end();
      return;
    }
    upRes.pipe(res);
    upRes.on("error", () => {
      if (typeof fallbackPump === "function") fallbackPump();
      else if (!res.writableEnded) res.end();
    });
  });
  req.setTimeout(8000, () => {
    try { req.destroy(); } catch (_) {}
    if (typeof fallbackPump === "function") fallbackPump();
    else if (!res.writableEnded) res.end();
  });
  cleanupRef.active = req;
  req.on("error", () => {
    if (typeof fallbackPump === "function") fallbackPump();
    else if (!res.writableEnded) res.end();
  });
}

function handleRadioStream(stationKey, req, res) {
  const key = stationKey === "quran" ? "quran" : "sanad";
  const meta = RADIO_LIVE_META[key];

  try { req.socket?.setNoDelay?.(true); } catch (_) {}

  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires", "0");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("Accept-Ranges", "none");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("icy-name", meta.name);
  res.setHeader("icy-genre", "Live Broadcast");
  res.setHeader("icy-pub", "1");

  if (req.method === "HEAD") return res.status(200).end();

  const broadcastSources = getLocalRadioTrackPaths();
  const cleanupRef = { active: null };
  let closed = false;
  let idx = broadcastSources.length
    ? Math.floor(Date.now() / 60000) % broadcastSources.length
    : 0;

  const cleanup = () => {
    closed = true;
    if (cleanupRef.active) {
      try {
        if (typeof cleanupRef.active.unpipe === "function") cleanupRef.active.unpipe(res);
        if (typeof cleanupRef.active.destroy === "function") cleanupRef.active.destroy();
        if (typeof cleanupRef.active.abort === "function") cleanupRef.active.abort();
      } catch (_) {}
      cleanupRef.active = null;
    }
  };
  req.on("close", cleanup);
  req.on("aborted", cleanup);
  res.on("close", cleanup);

  const pumpLocal = () => {
    if (closed || res.writableEnded) return;
    if (!broadcastSources.length) {
      if (!res.headersSent) res.status(503).end();
      else if (!res.writableEnded) res.end();
      return;
    }
    const sourcePath = broadcastSources[idx % broadcastSources.length];
    idx++;
    const rs = fs.createReadStream(sourcePath, { highWaterMark: 32 * 1024 });
    cleanupRef.active = rs;
    rs.pipe(res, { end: false });
    rs.on("end", () => { if (!closed && !res.writableEnded) setImmediate(pumpLocal); });
    rs.on("error", () => { if (!closed && !res.writableEnded) setTimeout(pumpLocal, 500); });
  };

  if (key === "sanad" && broadcastSources.length) {
    pumpLocal();
    return;
  }

  const candidateUpstream = key === "quran"
    ? (process.env.RADIO_QURAN_URL || process.env.RADIO_UPSTREAM_URL || "")
    : (process.env.RADIO_UPSTREAM_URL || "");

  if (candidateUpstream && isValidHttpUrl(candidateUpstream)) {
    pipeUpstreamWithRedirects(candidateUpstream, res, cleanupRef, pumpLocal);
  } else {
    pumpLocal();
  }
}

app.all("/api/radio/stream", (req, res) => handleRadioStream("sanad", req, res));
app.all("/api/radio/stream/:station", (req, res) => handleRadioStream(String(req.params.station || "sanad"), req, res));
app.all(["/radio/live.m3u8", "/radio/stream.mp3", "/radio/broadcast.mp4"], (req, res) => handleRadioStream("sanad", req, res));

/* AI Assist */
async function handleAi(req, res) {
  const prompt = String(req.body?.prompt || "").trim();
  const mode = String(req.body?.mode || "general");
  if (!prompt) {
    return res.json({
      ok: true,
      reply: "مساعد سند جاهز.",
      cards: [{ title: "سند AI", body: "اكتب سؤالك أو اطلب تلخيصاً أو صياغة رسالة." }]
    });
  }
  const prefix = mode === "sovereign" ? "إفادة سيادية" : mode === "family_safe" ? "إرشاد آمن" : "مساعد سند";

  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey && typeof fetch === "function") {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: `أنت مساعد منظومة سند. أسلوبك: ${prefix}. أجب بوضوح ودقة.` }] },
            contents: [{ parts: [{ text: prompt }] }]
          }),
          signal: controller.signal
        }
      );
      clearTimeout(timer);
      if (r.ok) {
        const data = await r.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) {
          return res.json({
            ok: true,
            reply: text.trim(),
            cards: [{ title: prefix, body: text.trim() }],
            provider: "gemini"
          });
        }
      }
    } catch (_) {}
  }

  const fallbackReply = `${prefix}:\n• ${prompt}`;
  res.json({
    ok: true,
    reply: fallbackReply,
    cards: [{ title: prefix, body: prompt }],
    provider: "local-assist"
  });
}
app.post("/api/ai/chat", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "ai" }), handleAi);
app.post("/api/ai/assist", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "ai" }), handleAi);

/* UI Theme & Call Reconnect Config */
app.get("/api/ui/theme", (_req, res) => {
  res.json({
    ok: true,
    version: "9.8.0",
    layout: LAYOUT_SAFE_CONFIG,
    tabs: TABS_CONFIG,
    settingsIndex: SETTINGS_INDEX,
    iceServers: ICE_SERVERS
  });
});

app.get("/api/calls/reconnect-config", (_req, res) => {
  res.json({
    ok: true,
    ringTimeoutMs: CALL_RING_TIMEOUT_MS,
    heartbeatIntervalMs: 25000,
    reconnectBackoffMs: [800, 1600, 3200, 6000],
    iceServers: ICE_SERVERS
  });
});

/* SPA Fallback */
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/uploads/") || req.path === "/health") return next();
  if (path.extname(req.path)) return res.status(404).end();
  const indexHtml = path.join(PUBLIC_DIR, "index.html");
  if (fs.existsSync(indexHtml)) return res.sendFile(indexHtml);
  return next();
});

const server = http.createServer(app);
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_BYTES });

server.on("upgrade", (req, socket, head) => {
  const origin = String(req.headers.origin || "");
  if (!isOriginAllowed(origin)) {
    socket.destroy();
    return;
  }
  const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (reqUrl.pathname !== "/ws") {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    wss.emit("connection", ws, req);
  });
});

wss.on("connection", (ws) => {
  let boundId = "";
  let clientEntry = null;
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });

  ws.on("message", (raw) => {
    let data = null;
    try { data = JSON.parse(String(raw)); } catch (_) { return; }
    if (!data || !data.type) return;

    if (data.type === "ping") {
      if (boundId) markPeerActivity(boundId);
      try { ws.send(JSON.stringify({ type: "pong", ts: Date.now() })); } catch (_) {}
      return;
    }

    if (data.type === "register_sanad") {
      if (boundId && onlineClients.has(boundId) && clientEntry) onlineClients.get(boundId).delete(clientEntry);
      boundId = normalizePeerId(data.sanadId);
      const presence = normalizePresence(data.presence);
      clientEntry = { ws, presence };

      if (boundId) {
        markPeerActivity(boundId);
        if (!onlineClients.has(boundId)) onlineClients.set(boundId, new Set());
        onlineClients.get(boundId).add(clientEntry);
        if (store.users[boundId]) { store.users[boundId].presence = presence; persistStore(); }

        const pending = store.offlineInbox[boundId];
        if (Array.isArray(pending) && pending.length) {
          for (const msg of pending) { try { ws.send(JSON.stringify({ type: "new_message", message: msg })); } catch (_) {} }
          delete store.offlineInbox[boundId];
          persistStore();
        }

        const pendingNotifs = store.offlineNotifications[boundId];
        if (Array.isArray(pendingNotifs) && pendingNotifs.length) {
          for (const notif of pendingNotifs) { try { ws.send(JSON.stringify({ type: "app_notification", notification: notif })); } catch (_) {} }
          delete store.offlineNotifications[boundId];
          persistStore();
        }

        const queuedSig = pendingCallSignals.get(boundId);
        if (Array.isArray(queuedSig) && queuedSig.length) {
          for (const sig of queuedSig) { try { ws.send(JSON.stringify({ type: "call_signal", signal: sig })); } catch (_) {} }
          pendingCallSignals.delete(boundId);
        }
      }
      ws.send(JSON.stringify({ type: "registered", sanadId: boundId, presence, online: presence !== "invisible" }));
      return;
    }

    if (data.type === "presence_update") {
      const presence = normalizePresence(data.presence);
      if (clientEntry) clientEntry.presence = presence;
      if (boundId) {
        markPeerActivity(boundId);
        if (store.users[boundId]) { store.users[boundId].presence = presence; persistStore(); }
        if (presence !== "invisible") broadcast({ type: "presence_update", sanadId: boundId, presence }, null, { skipInvisible: true });
      }
      return;
    }

    if (data.type === "key_exchange") {
      const from = getVerifiedWsSender(boundId, data.from);
      const to = normalizePeerId(data.to);
      if (from && to && data.pubKey) broadcast({ type: "key_exchange", from, to, pubKey: data.pubKey }, [to]);
      return;
    }

    if (data.type === "typing") {
      const from = getVerifiedWsSender(boundId, data.from);
      const to = normalizePeerId(data.to);
      if (from) markPeerActivity(from);
      if (from && to && clientEntry?.presence !== "invisible") broadcast({ type: "typing", from, to, active: Boolean(data.active) }, [to]);
      return;
    }

    if (data.type === "read_receipt") {
      const from = getVerifiedWsSender(boundId, data.from);
      const to = normalizePeerId(data.to);
      const msgId = String(data.id || data.messageId || "");
      if (msgId) {
        const storedMsg = messagesById.get(msgId);
        if (storedMsg) { storedMsg.status = "👁"; persistStore(); }
      }
      if (from && to) broadcast({ type: "read_receipt", from, to, id: msgId, messageId: msgId }, [to]);
      return;
    }

    if (data.type === "message_reaction") {
      const id = String(data.id || "").trim();
      const emoji = String(data.emoji || "").slice(0, 16);
      const from = getVerifiedWsSender(boundId, data.from);
      const msg = messagesById.get(id);
      if (msg && emoji && from) {
        msg.reactions = msg.reactions && typeof msg.reactions === "object" ? msg.reactions : {};
        msg.reactions[from] = emoji;
        persistStore();
        const targets = isGroupOrRoomId(msg.to) ? getGroupOrRoomMembers(msg.to) : [msg.from, msg.to];
        broadcast({ type: "message_reaction", id, emoji, from, reactions: msg.reactions }, targets);
      }
      return;
    }

    if (data.type === "delete_message") {
      const id = String(data.id || "").trim();
      if (!id) return;
      const msg = messagesById.get(id);
      const sender = getVerifiedWsSender(boundId, data.from);
      if (msg && sender && msg.from !== sender) return;
      if (msg) {
        store.messages = store.messages.filter(m => m.id !== id);
        messagesById.delete(id);
        persistStore();
        const targets = isGroupOrRoomId(msg.to) ? getGroupOrRoomMembers(msg.to) : [msg.from, msg.to];
        broadcast({ type: "delete_message", id }, targets);
      } else {
        const to = normalizePeerId(data.to);
        if (to) broadcast({ type: "delete_message", id }, [to]);
      }
      return;
    }

    if (data.type === "new_message" && data.message) {
      const verifiedFrom = getVerifiedWsSender(boundId, data.message.from);
      if (!verifiedFrom) return;
      storeAndDeliverMessage({ ...data.message, from: verifiedFrom }, ws);
      return;
    }

    if (data.type === "group_call_signal" && data.signal) {
      const roomOrGroupId = String(data.signal.roomId || data.signal.groupId || "").trim();
      const members = roomOrGroupId ? getGroupOrRoomMembers(roomOrGroupId) : [];
      if (!members.length) return;
      const sender = getVerifiedWsSender(boundId, data.signal.from);
      if (!sender) return;
      const recipients = members.filter(m => m !== sender);
      broadcast({ type: "group_call_signal", signal: { ...data.signal, from: sender } }, recipients);
      for (const r of recipients) {
        deliverNotificationToPeer(r, buildAppNotification({
          kind: "call",
          from: sender,
          to: r,
          threadId: roomOrGroupId,
          callKind: data.signal.callKind || data.signal.kind || "audio",
          ring: data.signal.action === "offer"
        }));
      }
      return;
    }

    if (data.type === "call_signal" && data.signal) {
      const rawTo = String(data.signal.to || "").trim();
      const from = getVerifiedWsSender(boundId, data.signal.from);
      if (!from || !rawTo) return;
      markPeerActivity(from);

      const callKind = (data.signal.callKind || data.signal.kind) === "video" ? "video" : "audio";

      if (data.signal.action === "group_join" && isGroupOrRoomId(rawTo)) {
        const members = getGroupOrRoomMembers(rawTo).filter(m => m !== from);
        broadcast({
          type: "call_signal",
          signal: { ...data.signal, from, to: rawTo, kind: callKind, callKind }
        }, members);
        return;
      }

      const to = normalizePeerId(rawTo);
      if (!to || isGroupOrRoomId(to)) return;

      const callId = String(data.signal.callId || ("call_" + from + "_" + to));
      const sig = {
        ...data.signal,
        callId,
        kind: callKind,
        callKind,
        from,
        to,
        fromName: resolveDisplayName(from, to),
        toName: resolveDisplayName(to, from),
        inContacts: isSavedInContacts(from, to)
      };

      if (sig.action === "offer") {
        clearCallSession(callId);
        const ringTimer = setTimeout(() => {
          const cur = activeCalls.get(callId);
          if (!cur || cur.state !== "ringing") return;
          activeCalls.delete(callId);
          appendCallLog({ callId, from, to, direction: "outgoing", kind: callKind, status: "missed" });
          broadcast({ type: "call_signal", signal: { action: "timeout", callId, kind: callKind, callKind, from: to, to: from, status: "missed" } }, [from]);
          broadcast({ type: "call_signal", signal: { action: "missed", callId, kind: callKind, callKind, from, to, status: "missed" } }, [to]);
        }, CALL_RING_TIMEOUT_MS);
        activeCalls.set(callId, { callId, from, to, callKind, state: "ringing", startedAt: Date.now(), ringTimer });

        deliverNotificationToPeer(to, buildAppNotification({
          kind: "call",
          from,
          to,
          threadId: from,
          callKind,
          callId,
          ring: true
        }));

        if (!isPeerOnline(to)) {
          const list = pendingCallSignals.get(to) || [];
          list.push(sig);
          pendingCallSignals.set(to, list.slice(-5));
          setTimeout(() => {
            const cur = pendingCallSignals.get(to) || [];
            const next = cur.filter(x => x !== sig);
            if (next.length) pendingCallSignals.set(to, next);
            else pendingCallSignals.delete(to);
          }, 30000);
          clearCallSession(callId);
          appendCallLog({ callId, from, to, direction: "outgoing", kind: callKind, status: "offline" });
          try {
            ws.send(JSON.stringify({
              type: "call_signal",
              signal: { action: "peer_offline", callId, kind: callKind, callKind, from: to, to: from, status: "offline" }
            }));
          } catch (_) {}
          return;
        }

        try {
          ws.send(JSON.stringify({
            type: "call_signal",
            signal: { action: "ringing", callId, kind: callKind, callKind, from: to, to: from, toName: resolveDisplayName(to, from) }
          }));
        } catch (_) {}
        broadcast({ type: "call_signal", signal: sig }, [to]);
        return;
      }

      if (sig.action === "accept" || sig.action === "answer") {
        const session = activeCalls.get(callId);
        if (session) {
          if (session.ringTimer) clearTimeout(session.ringTimer);
          session.state = "connected";
          session.answeredAt = Date.now();
        }
        pendingCallSignals.delete(from);
        pendingCallSignals.delete(to);
        broadcast({ type: "call_signal", signal: sig }, [to]);
        return;
      }

      if (sig.action === "reject") {
        const session = activeCalls.get(callId);
        clearCallSession(callId);
        appendCallLog({ callId, from: session?.from || to, to: session?.to || from, direction: "outgoing", kind: callKind, status: "rejected" });
        pendingCallSignals.delete(from);
        pendingCallSignals.delete(to);
        broadcast({ type: "call_signal", signal: sig }, [to]);
        return;
      }

      if (sig.action === "end") {
        const session = activeCalls.get(callId);
        const durationSec = session?.answeredAt ? Math.max(1, Math.floor((Date.now() - session.answeredAt) / 1000)) : 0;
        const status = session?.state === "ringing" ? "missed" : "ended";
        clearCallSession(callId);
        appendCallLog({
          callId,
          from: session?.from || from,
          to: session?.to || to,
          direction: "outgoing",
          kind: callKind,
          status,
          durationSec
        });
        pendingCallSignals.delete(from);
        pendingCallSignals.delete(to);
        broadcast({ type: "call_signal", signal: { ...sig, status, durationSec } }, [to]);
        return;
      }

      broadcast({ type: "call_signal", signal: sig }, [to]);
    }
  });

  ws.on("close", () => {
    if (boundId && onlineClients.has(boundId) && clientEntry) {
      onlineClients.get(boundId).delete(clientEntry);
      if (!onlineClients.get(boundId).size) onlineClients.delete(boundId);
    }
  });
});

const wsHeartbeat = setInterval(() => {
  wss.clients.forEach((client) => {
    if (client.isAlive === false) return client.terminate();
    client.isAlive = false;
    try { client.ping(); } catch (_) {}
  });
}, 25000);
wsHeartbeat.unref?.();

const pruneTimer = setInterval(pruneExpiredMessages, 60000);
pruneTimer.unref?.();

process.on("unhandledRejection", (err) => {
  console.error("Unhandled Rejection:", err);
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught Exception:", err);
});

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  clearInterval(wsHeartbeat);
  clearInterval(pruneTimer);
  for (const session of activeCalls.values()) {
    if (session.ringTimer) clearTimeout(session.ringTimer);
  }
  activeCalls.clear();
  flushStoreSync();
  wss.close(() => {});
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref?.();
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD Unified Server listening on port ${PORT}`);
  console.log(`Support line: ${SUPPORT_LINE}`);
  console.log(`Web Push enabled: ${pushEnabled}`);
  console.log(`Public dir: ${PUBLIC_DIR}`);
  console.log(`Uploads dir: ${UPLOADS_DIR}`);
  console.log(`Radio dir: ${RADIO_DIR}`);
  console.log(`Radio tracks dir: ${RADIO_TRACKS_DIR}`);
  console.log(`Data file: ${STORE_FILE}`);
});
