// File: server/server.js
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
const PUBLIC_DIR = PUBLIC_CANDIDATES.find((p) => fs.existsSync(p)) || path.join(__dirname, "public");

const RADIO_DIR = path.join(PUBLIC_DIR, "radio");
const RADIO_TRACKS_DIR = path.join(RADIO_DIR, "tracks");
const CLIENT_RADIO_DIR = path.join(PUBLIC_DIR, "client");

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(RADIO_TRACKS_DIR, { recursive: true });

const PLANS = [
  { id: "vip10", price: "$10", prefix: "8888", title: "VIP Sovereign", digits: 8 },
  { id: "pro5",  price: "$5",  prefix: "8885", title: "Business Pro",  digits: 8 },
  { id: "plus3", price: "$3",  prefix: "8830", title: "Verified Plus", digits: 8 },
  { id: "lite2", price: "$2",  prefix: "8820", title: "Smart Line",    digits: 8 },
  { id: "base1", price: "$1",  prefix: "8810", title: "Starter Line",  digits: 8 }
];

const TABS_CONFIG = [
  { id: "chats",    label: "الدردشات",  order: 1, enabled: true },
  { id: "contacts", label: "الجهات",    order: 2, enabled: true },
  { id: "calls",    label: "المكالمات", order: 3, enabled: true },
  { id: "business", label: "الأعمال",   order: 4, enabled: true },
  { id: "settings", label: "الإعدادات", order: 5, enabled: true }
];

const SETTINGS_INDEX = [
  { id: "ai",            label: "SANAD AI",            meta: "مساعد ذكي" },
  { id: "account",       label: "حسابي",               meta: "الأرقام والتوثيق" },
  { id: "cards",         label: "البطائق والاشتراكات", meta: "$1–$10" },
  { id: "privacy",       label: "الخصوصية والأمان",     meta: "PIN وE2EE" },
  { id: "notifications", label: "الإشعارات",            meta: "صوت وتنبيه" },
  { id: "ttl",           label: "رسائل المؤقت",         meta: "24h / 7d / 90d" },
  { id: "appearance",    label: "اللغات والمظهر",        meta: "مظهر وخلفية" },
  { id: "storage",       label: "البيانات والتخزين",     meta: "مزامنة وتحديث" },
  { id: "lowbw",         label: "النطاق المنخفض",      meta: "توفير البيانات" },
  { id: "radio",         label: "راديو سند (اختياري)", meta: "بث مباشر" },
  { id: "lab",           label: "مختبر الاختبار",        meta: "VN / CALL" },
  { id: "support",       label: "الدعم وسنترال سند",    meta: SUPPORT_LINE },
  { id: "faq",           label: "الأسئلة الشائعة",     meta: "2" }
];

const LAYOUT_SAFE_CONFIG = {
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
  preserveClientDataOnUpdate: true,
  callAutoReconnect: true,
  supportsAudioCalls: true,
  supportsVideoCalls: true,
  videoRenderMode: "playsinline-contain-safe",
  preventScrollBounce: true
};

const RADIO_LIVE_META = {
  sanad: { id: "sanad", name: "راديو سند — بث مباشر", freq: "88.5 FM", cat: "بث مباشر", isLive: true, url: "/api/radio/stream/sanad" },
  quran: { id: "quran", name: "إذاعة القرآن الكريم", freq: "90.0 FM", cat: "بث مباشر", isLive: true, url: "/api/radio/stream/quran" }
};

function parseJsonEnv(name, fallback) {
  const raw = process.env[name];
  if (!raw) return fallback;
  try { return JSON.parse(raw) ?? fallback; } catch (_) { return fallback; }
}

const FEDERATION_SERVERS = parseJsonEnv("FEDERATION_SERVERS_JSON", [
  { id: "primary", name: "خادم سند الرئيسي", role: "primary", region: "auto", active: true }
]);
const RECEIVER_ENDPOINTS = parseJsonEnv("RECEIVER_ENDPOINTS_JSON", []);
const ICE_SERVERS = parseJsonEnv("ICE_SERVERS_JSON", [
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" }
]);

const defaultStore = {
  users: {},
  contacts: {
    [SUPPORT_LINE]: {
      code: SUPPORT_LINE, name: "دعم سند المباشر", role: "support",
      plan: "VIP Sovereign", planPrice: "Free", savedInPhonebook: true,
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

const cloneData = (obj) => JSON.parse(JSON.stringify(obj));
const cleanDigits = (val) => String(val || "")
  .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
  .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
  .replace(/\D/g, "");
const isGroupOrRoomId = (val) => /^(grp-|chn-|ROOM-)[A-Za-z0-9_-]{1,28}$/.test(String(val || "").trim());

function normalizePeerId(val) {
  const s = String(val || "").trim();
  if (!s) return "";
  if (isGroupOrRoomId(s)) return s.slice(0, 32);
  const d = cleanDigits(s);
  if (!d) return "";
  if (d === SUPPORT_LINE || LEGACY_SUPPORT_LINES.has(d)) return SUPPORT_LINE;
  return d.slice(0, 16);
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
      ...prev, ...v, code: normCode,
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
          if (bCode && !isGroupOrRoomId(bCode)) book[bCode] = { ...bv, code: bCode };
        }
      }
      const nums = Array.isArray(u.numbers)
        ? u.numbers.map((n) => ({ ...n, code: normalizePeerId(n?.code) })).filter((n) => n.code).slice(0, MAX_NUMBERS)
        : [];
      users[code] = { ...u, sanadCode: code, activeCode: normalizePeerId(u.activeCode || code) || code, addressBook: book, numbers: nums };
    }
  }

  const messages = Array.isArray(src.messages)
    ? src.messages
        .filter((m) => m && typeof m === "object" && m.id && !m.deletedForBoth)
        .map((m) => {
          const to = normalizePeerId(m.to || m.threadId || "");
          const from = normalizePeerId(m.from || m.senderId || "");
          const isGrp = isGroupOrRoomId(to) || isGroupOrRoomId(m.threadId);
          return { ...m, from, senderId: from, to, threadId: isGrp ? (isGroupOrRoomId(m.threadId) ? m.threadId : to) : to, scope: isGrp ? "group" : "personal" };
        })
        .slice(-MAX_STORED_MESSAGES)
    : [];

  return {
    ...base, ...src, users, contacts,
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
    return scrubStoreData(JSON.parse(fs.readFileSync(STORE_FILE, "utf8")));
  } catch (err) {
    console.error("Failed to load store:", err?.message || err);
    return cloneData(defaultStore);
  }
}

let store = loadStore();
const messagesById = new Map();
function rebuildMessageIndex() {
  messagesById.clear();
  for (const m of store.messages) { if (m && m.id) messagesById.set(m.id, m); }
}
rebuildMessageIndex();

let saveTimer = null, isPersisting = false, pendingPersist = false;
const reservedCodes = new Set();
let issuanceLock = Promise.resolve();
const startedAt = Date.now();

function writeStoreAtomicAsync(done = null) {
  if (isPersisting) { pendingPersist = true; if (done) done(); return; }
  isPersisting = true;
  store.updatedAt = Date.now();
  const tmp = `${STORE_FILE}.${process.pid}.tmp`;
  fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8", (writeErr) => {
    if (writeErr) { isPersisting = false; if (done) done(); return; }
    fs.rename(tmp, STORE_FILE, () => {
      isPersisting = false;
      if (done) done();
      if (pendingPersist) { pendingPersist = false; setImmediate(() => writeStoreAtomicAsync()); }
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
  try { webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY); }
  catch (err) { console.error("Invalid VAPID config:", err?.message || err); }
}

const rateBuckets = new Map();
function rateLimit({ windowMs = 60_000, max = 30, keyPrefix = "rl" } = {}) {
  return (req, res, next) => {
    if (rateBuckets.size > 10_000) {
      const nowCleanup = Date.now();
      for (const [k, b] of rateBuckets.entries()) {
        if (!b || nowCleanup > b.resetAt) rateBuckets.delete(k);
      }
    }
    const ip = String(req.ip || req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim();
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    let bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) { bucket = { count: 0, resetAt: now + windowMs }; rateBuckets.set(key, bucket); }
    bucket.count++;
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - bucket.count)));
    if (bucket.count > max) {
      const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      return res.status(429).json({ ok: false, error: "rate_limited", retryAfter });
    }
    next();
  };
}

function requireAdminToken(req, res, next) {
  if (!API_TOKEN) return NODE_ENV === "production" ? res.status(503).json({ ok: false, error: "admin_token_not_configured" }) : next();
  const provided = String(req.headers["x-sanad-token"] || req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  if (!provided) return res.status(401).json({ ok: false, error: "unauthorized" });
  const a = Buffer.from(provided), b = Buffer.from(API_TOKEN);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ ok: false, error: "unauthorized" });
  next();
}

const requireCardAuthIfEnabled = (req, res, next) => (!REQUIRE_CARD_AUTH || !API_TOKEN ? next() : requireAdminToken(req, res, next));
const getVerifiedWsSender = (boundId, rawFrom) => normalizePeerId(boundId) || normalizePeerId(rawFrom);
const normalizePresence = (val) => (["online", "stealth", "invisible"].includes(val) ? val : "online");

function safeFileName(name, fallbackExt = ".bin") {
  const base = path.basename(String(name || "attachment")).replace(/[^a-zA-Z0-9._\-؀-ۿ]/g, "_");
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
    ".mp4": "video/mp4", ".mov": "video/quicktime", ".pdf": "application/pdf", ".vcf": "text/vcard; charset=utf-8",
    ".txt": "text/plain; charset=utf-8", ".csv": "text/csv; charset=utf-8", ".zip": "application/zip", ".json": "application/json"
  };
  return map[ext] || (kind === "image" ? "image/jpeg" : kind === "audio" ? "audio/webm" : kind === "video" ? "video/mp4" : kind === "folder" ? "application/zip" : "application/octet-stream");
}

const recentSpamTracker = new Map();
const pendingCallSignals = new Map();
const activeCalls = new Map();
const pendingIceByCall = new Map();

function queueIceCandidate(callId, to, candidate) {
  if (!callId || !to || !candidate) return;
  const key = `${callId}:${normalizePeerId(to)}`;
  const list = pendingIceByCall.get(key) || [];
  list.push(candidate);
  pendingIceByCall.set(key, list.slice(-60));
  setTimeout(() => {
    const cur = pendingIceByCall.get(key);
    if (cur && cur.length === list.length) pendingIceByCall.delete(key);
  }, CALL_RING_TIMEOUT_MS + 15000);
}

function flushIceCandidates(callId, peerId, targetIds) {
  const key = `${callId}:${normalizePeerId(peerId)}`;
  const list = pendingIceByCall.get(key);
  if (!list || !list.length) return;
  pendingIceByCall.delete(key);
  const targets = Array.isArray(targetIds) ? targetIds.filter(Boolean) : [];
  if (!targets.length) return;
  for (const candidate of list) {
    broadcast({
      type: "call_signal",
      signal: { action: "candidate", callId, from: peerId, to: targets[0], candidate }
    }, targets);
  }
}

function queueCallSignalForPeer(targetId, sig) {
  const norm = normalizePeerId(targetId);
  if (!norm || isGroupOrRoomId(norm)) return;
  const item = { ...sig, id: sig.id || ("sig_" + crypto.randomUUID()), ts: sig.ts || Date.now() };
  const list = pendingCallSignals.get(norm) || [];
  list.push(item);
  pendingCallSignals.set(norm, list.slice(-20));
  setTimeout(() => {
    const cur = pendingCallSignals.get(norm) || [];
    const next = cur.filter((x) => x.id !== item.id);
    if (next.length) pendingCallSignals.set(norm, next);
    else pendingCallSignals.delete(norm);
  }, CALL_RING_TIMEOUT_MS);
}

function pruneExpiredMessages() {
  const now = Date.now();
  const before = store.messages.length;
  store.messages = store.messages.filter((m) => !m.expiresAt || Number(m.expiresAt) > now);
  let changed = store.messages.length !== before;
  if (changed) rebuildMessageIndex();

  for (const [k, v] of Object.entries(store.otps || {})) {
    if (!v || Number(v.expiresAt || 0) <= now) { delete store.otps[k]; changed = true; }
  }
  for (const [k, bucket] of rateBuckets.entries()) {
    if (!bucket || now > bucket.resetAt + 60_000) rateBuckets.delete(k);
  }
  for (const [k, arr] of recentSpamTracker.entries()) {
    const filtered = (arr || []).filter((t) => now - t < 15_000);
    if (!filtered.length) recentSpamTracker.delete(k);
    else recentSpamTracker.set(k, filtered);
  }
  if (changed) persistStore();
}

function isCodeUsed(code) {
  const norm = normalizePeerId(code);
  if (!norm || reservedCodes.has(norm) || norm === SUPPORT_LINE || LEGACY_SUPPORT_LINES.has(norm)) return true;
  if (store.users[norm] || store.contacts[norm]) return true;
  for (const u of Object.values(store.users || {})) {
    if (Array.isArray(u?.numbers) && u.numbers.some((n) => normalizePeerId(n?.code) === norm)) return true;
  }
  for (const c of Object.values(store.cards || {})) {
    if (c && normalizePeerId(c.sanadNumber) === norm) return true;
  }
  return false;
}

function buildTieredSuffix(planId) {
  const plan = PLANS.find((p) => p.id === planId) || PLANS[4];
  const prefix4 = String(plan.prefix || "8810").slice(0, 4);
  const need = Math.max(1, (plan.digits || 8) - prefix4.length);
  if (planId === "vip10") {
    const pool = ["2020", "5050", "8080", "1010", "7777", "9999", "1212", "2026"];
    return { prefix: prefix4, suffix: pool[crypto.randomInt(0, pool.length)].slice(0, need) };
  }
  if (planId === "pro5") {
    const pool = ["1000", "2000", "5000", "7700", "8800", "1234", "2468"];
    return { prefix: prefix4, suffix: pool[crypto.randomInt(0, pool.length)].slice(0, need) };
  }
  const max = 10 ** need, min = 10 ** (need - 1);
  return { prefix: prefix4, suffix: String(crypto.randomInt(min, max)) };
}

function generateUniqueNumber(planId) {
  const plan = PLANS.find((p) => p.id === planId) || PLANS[4];
  for (let guard = 0; guard < 1200; guard++) {
    const { prefix, suffix } = buildTieredSuffix(plan.id);
    const code = `${prefix}${suffix}`.slice(0, 8);
    if (/^88\d{6}$/.test(code) && !isCodeUsed(code)) { reservedCodes.add(code); return { code, plan }; }
  }
  for (let n = 100000; n <= 999999; n++) {
    const code = `88${n}`;
    if (!isCodeUsed(code)) { reservedCodes.add(code); return { code, plan }; }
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
  if (attachToGroupId) { const grp = store.groups.find((g) => g.id === attachToGroupId); if (grp && !grp.members.includes(code)) grp.members.push(code); }
  if (attachToRoomCode) { const room = store.rooms.find((r) => r.code === attachToRoomCode); if (room) { room.members = Array.isArray(room.members) ? room.members : []; if (!room.members.includes(code)) room.members.push(code); } }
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
  return Boolean(store.contacts[norm] && store.contacts[norm].savedInPhonebook !== false);
}

function buildVCard(contact) {
  const safeName = String(contact.name || contact.code).replace(/[\r\n;]/g, " ");
  return ["BEGIN:VCARD", "VERSION:3.0", `FN:${safeName}`, "ORG:Sanad Digital Network", `TEL;TYPE=CELL,VOICE:${contact.code}`, contact.email ? `EMAIL;TYPE=INTERNET:${contact.email}` : "", `NOTE:Sanad ID ${contact.code} (${contact.plan || "Sanad"})`, "END:VCARD"].filter(Boolean).join("\r\n");
}

function getLocalRadioTrackPaths() {
  const dirs = [RADIO_TRACKS_DIR, RADIO_DIR];
  const seen = new Set(), list = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    let files = [];
    try { files = fs.readdirSync(dir).filter((f) => /\.(mp3|ogg|aac|m4a|wav)$/i.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })); } catch (_) { continue; }
    for (const f of files) { const full = path.join(dir, f); if (!seen.has(full)) { seen.add(full); list.push(full); } }
  }
  return list;
}

function readRadioFrequencies() {
  const freqPath = path.join(CLIENT_RADIO_DIR, "sanad-radio-frequencies.json");
  if (!fs.existsSync(freqPath)) return [];
  try { const data = JSON.parse(fs.readFileSync(freqPath, "utf8")); return Array.isArray(data) ? data : (data?.frequencies || []); } catch (_) { return []; }
}

function isValidHttpUrl(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (["localhost", "127.0.0.1", "::1", "0.0.0.0"].includes(host) || host.endsWith(".local") || host.endsWith(".internal") || /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(host)) return false;
    return true;
  } catch (_) { return false; }
}

async function trySendEmailBestEffort({ to, subject, text }) {
  const email = String(to || "").trim();
  const apiKey = process.env.RESEND_API_KEY;
  if (!email.includes("@") || !apiKey || typeof fetch !== "function") return { sent: false };
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM || "Sanad <no-reply@sanad.local>", to: [email], subject, text }),
      signal: controller.signal
    });
    clearTimeout(timer);
    return { sent: resp.ok };
  } catch (_) { return { sent: false }; }
}

async function sendWebPushToPeer(targetId, notif) {
  const norm = normalizePeerId(targetId);
  if (!norm || isGroupOrRoomId(norm) || !pushEnabled) return { sent: 0, pruned: 0 };
  const subs = Array.isArray(store.pushSubscriptions[norm]) ? store.pushSubscriptions[norm] : [];
  if (!subs.length) return { sent: 0, pruned: 0 };
  const peer = notif.threadId || notif.from || "";
  const payload = JSON.stringify({
    title: notif.title || "منظومة سند", body: notif.body || "وصلك تحديث جديد", kind: notif.kind || "message",
    callKind: notif.callKind || "", callId: notif.callId || "", ring: Boolean(notif.ring),
    from: notif.from || "", fromName: notif.fromName || "", peer, threadId: peer,
    url: peer ? `./?peer=${encodeURIComponent(peer)}` : "./",
    tag: notif.kind === "call" ? `sanad-call-${notif.from || peer}` : `sanad-msg-${peer || "general"}`,
    ts: notif.ts || Date.now()
  });
  const alive = []; let sent = 0, pruned = 0;
  for (const sub of subs) {
    if (!sub?.endpoint) continue;
    try { await webpush.sendNotification(sub, payload, { TTL: notif.kind === "call" ? 35 : 300, urgency: notif.kind === "call" ? "high" : "normal" }); alive.push(sub); sent++; }
    catch (err) { if ([404, 410].includes(Number(err?.statusCode || 0))) pruned++; else alive.push(sub); }
  }
  if (alive.length) store.pushSubscriptions[norm] = alive.slice(-10); else delete store.pushSubscriptions[norm];
  if (pruned > 0) persistStore();
  return { sent, pruned };
}

function parseMultipartSingleFile(req) {
  return new Promise((resolve, reject) => {
    const ct = String(req.headers["content-type"] || "");
    const m = ct.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
    if (!m) return reject(new Error("invalid_multipart_boundary"));
    const boundary = Buffer.from(`--${m[1] || m[2]}`);
    const chunks = []; let total = 0, aborted = false;
    req.on("data", (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > MAX_UPLOAD_BYTES + 1024 * 1024) { aborted = true; req.destroy(); return reject(new Error("file_too_large")); }
      chunks.push(chunk);
    });
    req.on("error", (e) => { if (!aborted) reject(e); });
    req.on("end", () => {
      if (aborted) return;
      const buf = Buffer.concat(chunks), fields = {}; let file = null, pos = buf.indexOf(boundary);
      while (pos !== -1) {
        const start = pos + boundary.length;
        if (buf.slice(start, start + 2).equals(Buffer.from("--"))) break;
        const headerEnd = buf.indexOf(Buffer.from("\r\n\r\n"), start);
        if (headerEnd === -1) break;
        const rawHeaders = buf.slice(start, headerEnd).toString("utf8");
        const bodyStart = headerEnd + 4, nextBoundary = buf.indexOf(boundary, bodyStart);
        if (nextBoundary === -1) break;
        let partBody = buf.slice(bodyStart, nextBoundary);
        if (partBody.slice(-2).equals(Buffer.from("\r\n"))) partBody = partBody.slice(0, -2);
        const nameMatch = rawHeaders.match(/name="([^"]+)"/i), fileMatch = rawHeaders.match(/filename="([^"]*)"/i), typeMatch = rawHeaders.match(/Content-Type:\s*([^\r\n]+)/i);
        const fieldName = nameMatch ? nameMatch[1] : "";
        if (fileMatch && fileMatch[1]) file = { fieldName, fileName: fileMatch[1], mimeType: typeMatch ? typeMatch[1].trim() : "", buffer: partBody };
        else if (fieldName) fields[fieldName] = partBody.toString("utf8");
        pos = nextBoundary;
      }
      resolve({ fields, file });
    });
  });
}

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

const allowedOrigins = String(process.env.ALLOWED_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
const isOriginAllowed = (origin) => (!origin || !allowedOrigins.length || allowedOrigins.includes(origin));

app.use(cors({ origin: (origin, cb) => (isOriginAllowed(origin) ? cb(null, true) : cb(new Error("cors_blocked"))) }));
app.use(express.json({ limit: "35mb" }));
app.use((req, res, next) => {
  res.setHeader("X-Request-Id", crypto.randomBytes(6).toString("hex"));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (req.path === "/sw.js" || req.path === "/sanad-hotfix.js") res.setHeader("Cache-Control", "no-store, must-revalidate");
  next();
});

app.get("/manifest.json", (_req, res) => {
  const customManifest = path.join(PUBLIC_DIR, "manifest.json");
  if (fs.existsSync(customManifest)) return res.type("application/manifest+json").sendFile(customManifest);
  res.type("application/manifest+json").json({
    name: "Sanad — منظومة الاتصال الرقمية", short_name: "Sanad", start_url: "/", scope: "/",
    display: "standalone", orientation: "portrait", background_color: "#0b1117", theme_color: "#0b1117", lang: "ar", dir: "rtl"
  });
});

if (fs.existsSync(PUBLIC_DIR)) app.use(express.static(PUBLIC_DIR, { maxAge: "1h", etag: true }));
app.use("/uploads", express.static(UPLOADS_DIR, { maxAge: "7d", etag: true }));

const onlineClients = new Map();
const lastActivityMap = new Map();

function markPeerActivity(peerId) { const norm = normalizePeerId(peerId); if (norm) lastActivityMap.set(norm, Date.now()); }

function isPeerOnline(peerId) {
  const norm = normalizePeerId(peerId);
  const set = onlineClients.get(norm);
  if (set && set.size) {
    return Array.from(set).some((e) => e.ws && e.ws.readyState === 1 && e.presence === "online");
  }
  return (Date.now() - (lastActivityMap.get(norm) || 0)) < 60_000;
}

function getClientPresence(sanadId) {
  const norm = normalizePeerId(sanadId);
  const set = onlineClients.get(norm);
  if (set && set.size) {
    const entries = Array.from(set).filter((e) => e.ws && e.ws.readyState === 1);
    if (entries.some((e) => e.presence === "online")) return "online";
    if (entries.some((e) => e.presence === "stealth")) return "stealth";
    return "invisible";
  }
  return (Date.now() - (lastActivityMap.get(norm) || 0)) < 60_000 ? "online" : "invisible";
}

function broadcast(payload, targetIds = null, { skipInvisible = false } = {}) {
  const raw = JSON.stringify(payload);
  const targets = targetIds?.length ? [...new Set(targetIds.map(normalizePeerId).filter(Boolean))] : Array.from(onlineClients.keys());
  let deliveredCount = 0;
  for (const id of targets) {
    const set = onlineClients.get(id);
    if (!set) continue;
    for (const entry of set) {
      if (skipInvisible && entry.presence !== "online") continue;
      if (entry.ws.readyState === 1) { try { entry.ws.send(raw); deliveredCount++; } catch (_) {} }
    }
  }
  return deliveredCount;
}

function getGroupOrRoomMembers(targetId) {
  return store.groups.find((g) => g.id === targetId)?.members || store.rooms.find((r) => r.code === targetId)?.members || [];
}

function queueOfflineMessage(targetId, msg) {
  const norm = normalizePeerId(targetId);
  if (!norm || isGroupOrRoomId(norm)) return;
  store.offlineInbox[norm] = store.offlineInbox[norm] || [];
  if (!store.offlineInbox[norm].some((m) => m.id === msg.id)) {
    store.offlineInbox[norm].push(msg);
    store.offlineInbox[norm] = store.offlineInbox[norm].slice(-150);
    persistStore();
  }
}

function buildAppNotification({ kind, from, to, threadId, title, body, callKind = "", callId = "", ring = false, msgId = "" }) {
  const fromNorm = normalizePeerId(from), toNorm = normalizePeerId(to), displayFromName = resolveDisplayName(fromNorm, toNorm);
  const callLabel = callKind === "video" ? "مكالمة فيديو" : "مكالمة صوتية";
  return {
    id: "notif_" + crypto.randomUUID(), source: "peer", kind, callKind: kind === "call" ? (callKind || "audio") : "",
    callId: kind === "call" ? callId : "", ring: Boolean(ring), from: fromNorm, fromName: displayFromName,
    inContacts: isSavedInContacts(fromNorm, toNorm), to: toNorm, threadId: threadId || fromNorm, msgId,
    title: title || (kind === "call" ? `${callLabel} — ${displayFromName}` : displayFromName),
    body: body || (kind === "call" ? (ring ? "رنين وارد..." : callLabel) : "رسالة جديدة"), ts: Date.now()
  };
}

function deliverNotificationToPeer(targetId, notif) {
  const norm = normalizePeerId(targetId);
  if (!norm || isGroupOrRoomId(norm)) return false;
  const delivered = broadcast({ type: "app_notification", notification: notif }, [norm]) > 0;
  if (!delivered) {
    store.offlineNotifications[norm] = store.offlineNotifications[norm] || [];
    store.offlineNotifications[norm].push(notif);
    store.offlineNotifications[norm] = store.offlineNotifications[norm].slice(-100);
    persistStore();
  }
  sendWebPushToPeer(norm, notif).catch(() => {});
  return delivered;
}

function appendCallLog({ callId = "", from, to, direction = "outgoing", kind = "audio", status = "completed", durationSec = 0 }) {
  const fromNorm = normalizePeerId(from), toNorm = normalizePeerId(to);
  const entry = {
    id: callId || ("c_" + Date.now() + "_" + crypto.randomBytes(2).toString("hex")),
    by: fromNorm, from: fromNorm, to: toNorm, peer: direction === "incoming" ? fromNorm : toNorm,
    peerName: resolveDisplayName(direction === "incoming" ? fromNorm : toNorm, direction === "incoming" ? toNorm : fromNorm),
    direction, kind: kind === "video" ? "video" : "audio", status, durationSec: Math.max(0, Number(durationSec || 0)),
    inContacts: isSavedInContacts(fromNorm, toNorm), at: new Date().toISOString()
  };
  store.calls.unshift(entry);
  store.calls = store.calls.slice(-400);
  persistStore();
  return entry;
}

function clearCallSession(callId) {
  const s = activeCalls.get(callId);
  if (!s) return;
  if (s.ringTimer) clearTimeout(s.ringTimer);
  activeCalls.delete(callId);
}

function applyCallLifecycle(sig) {
  const callId = String(sig.callId || `call_${sig.from}_${sig.to}`);
  const callKind = (sig.callKind || sig.kind) === "video" ? "video" : "audio";

  if (sig.action === "offer") {
    clearCallSession(callId);
    const ringTimer = setTimeout(() => {
      const cur = activeCalls.get(callId);
      if (!cur || (cur.state !== "ringing" && cur.state !== "ringing_confirmed" && cur.state !== "queued")) return;
      activeCalls.delete(callId);
      if (!cur.logged) {
        cur.logged = true;
        appendCallLog({ callId, from: sig.from, to: sig.to, direction: "outgoing", kind: callKind, status: "missed" });
      }
      broadcast({ type: "call_signal", signal: { action: "timeout", callId, from: sig.to, to: sig.from, status: "missed" } }, [sig.from]);
    }, CALL_RING_TIMEOUT_MS);
    activeCalls.set(callId, { callId, from: sig.from, to: sig.to, callKind, state: "ringing", startedAt: Date.now(), ringTimer, logged: false });
    return;
  }

  if (sig.action === "ringing_ack") {
    const s = activeCalls.get(callId);
    if (s && s.state !== "connected") s.state = "ringing_confirmed";
    return;
  }

  if (sig.action === "answer" || sig.action === "accept") {
    const s = activeCalls.get(callId);
    if (s) {
      clearTimeout(s.ringTimer);
      s.state = "connected";
      s.answeredAt = s.answeredAt || Date.now();
    }
    pendingCallSignals.delete(sig.from);
    pendingCallSignals.delete(sig.to);
    flushIceCandidates(callId, sig.from, [sig.to]);
    return;
  }

  if (sig.action === "end" || sig.action === "reject" || sig.action === "timeout") {
    const s = activeCalls.get(callId);
    const durationSec = s?.answeredAt ? Math.max(1, Math.floor((Date.now() - s.answeredAt) / 1000)) : 0;
    clearCallSession(callId);
    pendingCallSignals.delete(sig.from);
    pendingCallSignals.delete(sig.to);
    pendingIceByCall.delete(`${callId}:${sig.from}`);
    pendingIceByCall.delete(`${callId}:${sig.to}`);
    if (s && !s.logged) {
      s.logged = true;
      appendCallLog({
        callId,
        from: s.from,
        to: s.to,
        direction: "outgoing",
        kind: s.callKind || callKind,
        status: sig.action === "reject" ? "rejected" : (sig.action === "timeout" ? "missed" : "ended"),
        durationSec
      });
    }
    sig.durationSec = durationSec;
  }
}

function isSpamBurst(from, to) {
  const key = `${from}->${to}`, now = Date.now();
  const list = (recentSpamTracker.get(key) || []).filter((t) => now - t < 5000);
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
  if (isSpamBurst(from, to)) return { ok: false, error: "anti_spam_throttled" };

  const hasContent = Boolean(String(body.text || "").trim() || String(body.audioUrl || "").trim() || String(body.mediaUrl || "").trim() || (body.enc && typeof body.enc === "object"));
  if (!hasContent) return { ok: false, error: "empty_message" };

  const isGroup = isGroupOrRoomId(to);
  if (isGroup) {
    const ch = store.groups.find((g) => g.id === to);
    if (ch && ch.kind === "channel") {
      const allowed = new Set([...(ch.admins || []), ch.owner, SUPPORT_LINE].filter(Boolean));
      if (!allowed.has(from)) return { ok: false, error: "channel_read_only" };
    }
    const members = getGroupOrRoomMembers(to);
    if (!members.includes(from) && from !== SUPPORT_LINE) {
      const grp = store.groups.find((g) => g.id === to);
      if (grp) grp.members.push(from);
      else { const room = store.rooms.find((r) => r.code === to); if (room) { room.members = room.members || []; room.members.push(from); } }
    }
  }

  const ttlSec = Math.max(0, Math.min(Number(body.ttlSec || 0), 90 * 24 * 3600));
  const ts = Number(body.ts || Date.now());
  const msg = {
    id: msgId, threadId: isGroup ? to : normalizePeerId(body.threadId || to), scope: isGroup ? "group" : "personal",
    from, senderId: from, fromName: resolveDisplayName(from, to), inContacts: isSavedInContacts(from, to), to,
    kind: String(body.kind || (body.audioUrl ? "audio" : body.mediaUrl ? "media" : "text")),
    text: String(body.text || "").slice(0, 8000), enc: body.enc && typeof body.enc === "object" ? body.enc : null,
    encrypted: Boolean(body.encrypted || body.enc), edited: Boolean(body.edited),
    reactions: body.reactions && typeof body.reactions === "object" ? body.reactions : {},
    replyTo: body.replyTo ? { id: String(body.replyTo.id || ""), text: String(body.replyTo.text || "").slice(0, 300), from: normalizePeerId(body.replyTo.from || "") } : null,
    audioUrl: String(body.audioUrl || ""), audioDur: String(body.audioDur || ""), mediaName: String(body.mediaName || "").slice(0, 260),
    mediaUrl: String(body.mediaUrl || ""), mediaType: String(body.mediaType || ""), mediaSize: Number(body.mediaSize || 0),
    folderEntries: Array.isArray(body.folderEntries) ? body.folderEntries.slice(0, 200) : [],
    viewOnce: Boolean(body.viewOnce), openedOnce: Boolean(body.openedOnce), silent: Boolean(body.silent),
    status: String(body.status || "✓"), ttlSec, expiresAt: ttlSec > 0 ? Number(body.expiresAt || ts + ttlSec * 1000) : 0,
    ts, time: body.time || new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  };

  store.messages.push(msg);
  messagesById.set(msg.id, msg);
  if (store.messages.length > MAX_STORED_MESSAGES) {
    const evicted = store.messages.splice(0, store.messages.length - MAX_STORED_MESSAGES);
    for (const old of evicted) { if (old?.id) messagesById.delete(old.id); }
  }

  let delivered = false;
  if (isGroup) {
    const recipients = getGroupOrRoomMembers(to).filter((m) => m !== from);
    delivered = broadcast({ type: "new_message", message: msg }, recipients) > 0;
    if (!msg.silent) {
      for (const r of recipients) {
        deliverNotificationToPeer(r, buildAppNotification({
          kind: "message", from, to: r, threadId: to,
          title: `${resolveDisplayName(from, r)} (${to})`,
          body: msg.viewOnce ? "رسالة لمرة واحدة" : (msg.text || msg.mediaName || "مرفق"), msgId: msg.id
        }));
      }
    }
  } else {
    delivered = broadcast({ type: "new_message", message: msg }, [to]) > 0;
    if (!delivered) queueOfflineMessage(to, msg);
    if (!msg.silent) {
      deliverNotificationToPeer(to, buildAppNotification({
        kind: "message", from, to, threadId: from,
        body: msg.viewOnce ? "رسالة لمرة واحدة" : (msg.text || msg.mediaName || "مرفق"), msgId: msg.id
      }));
    }
  }
  if (delivered && msg.status === "✓") msg.status = "✓✓";
  persistStore();
  if (senderWs && senderWs.readyState === 1) {
    try { senderWs.send(JSON.stringify({ type: "message_ack", id: msg.id, to, delivered, status: msg.status })); } catch (_) {}
  }
  return { message: msg, deduped: false, delivered };
}

/* RTC & Call Signaling Endpoints */
app.get("/api/rtc/config", (_req, res) => {
  res.json({
    ok: true,
    iceServers: ICE_SERVERS,
    supportsVideo: true,
    supportsAudio: true,
    ringTimeoutMs: CALL_RING_TIMEOUT_MS,
    layout: LAYOUT_SAFE_CONFIG
  });
});

app.get("/api/calls/signals", (req, res) => {
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  if (!sanadId) return res.json({ ok: true, signals: [] });
  const list = pendingCallSignals.get(sanadId) || [];
  pendingCallSignals.delete(sanadId);
  res.json({ ok: true, signals: list });
});

app.post("/api/calls/signal", rateLimit({ windowMs: 60_000, max: 180, keyPrefix: "call_sig" }), (req, res) => {
  const sig = req.body && typeof req.body === "object" ? req.body : null;
  if (!sig?.action || !sig?.from || !sig?.to) return res.status(400).json({ ok: false, error: "invalid_signal" });
  const from = normalizePeerId(sig.from), to = normalizePeerId(sig.to);
  if (!from || !to) return res.status(400).json({ ok: false, error: "invalid_parties" });
  const callKind = (sig.callKind || sig.kind) === "video" ? "video" : "audio";
  const normSig = {
    ...sig,
    id: sig.id || ("sig_" + crypto.randomUUID()),
    callId: String(sig.callId || `call_${from}_${to}`),
    kind: callKind,
    callKind,
    iceServers: ICE_SERVERS,
    from,
    to,
    ts: Date.now()
  };
  applyCallLifecycle(normSig);
  const delivered = broadcast({ type: "call_signal", signal: normSig }, [to]) > 0;
  if (!delivered) {
    if (normSig.action === "candidate" && normSig.candidate) {
      queueIceCandidate(normSig.callId, from, normSig.candidate);
    } else {
      queueCallSignalForPeer(to, normSig);
    }
  }
  if (normSig.action === "offer") {
    deliverNotificationToPeer(to, buildAppNotification({
      kind: "call", from, to, threadId: from, callKind, callId: normSig.callId, ring: true
    }));
  }
  res.json({ ok: true, delivered, queued: !delivered });
});

app.get("/api/notifications/sync", (req, res) => {
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  if (!sanadId) return res.json({ ok: true, notifications: [] });
  const list = store.offlineNotifications[sanadId] || [];
  delete store.offlineNotifications[sanadId];
  persistStore();
  res.json({ ok: true, notifications: list });
});

/* Push, Health, Metrics, Contacts, Messages, Calls, Support, AI, Radio */
app.get("/api/push/vapid-public-key", (_req, res) => res.json({ ok: true, enabled: pushEnabled, libraryInstalled: Boolean(webpush), publicKey: pushEnabled ? VAPID_PUBLIC_KEY : "" }));
app.post("/api/push/subscribe", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "push_sub" }), (req, res) => {
  const sanadId = normalizePeerId(req.body?.sanadId || req.body?.sanadCode || ""), sub = req.body?.subscription;
  if (!sanadId || isGroupOrRoomId(sanadId) || !sub?.endpoint) return res.status(400).json({ ok: false, error: "invalid_subscription" });
  const list = store.pushSubscriptions[sanadId] || [];
  const rec = { endpoint: String(sub.endpoint), expirationTime: sub.expirationTime ?? null, keys: sub.keys || {}, updatedAt: new Date().toISOString() };
  const idx = list.findIndex((x) => x?.endpoint === sub.endpoint);
  if (idx >= 0) list[idx] = rec; else list.push(rec);
  store.pushSubscriptions[sanadId] = list.slice(-10);
  persistStore();
  res.json({ ok: true, count: store.pushSubscriptions[sanadId].length, pushEnabled });
});
app.post("/api/push/unsubscribe", (req, res) => {
  const sanadId = normalizePeerId(req.body?.sanadId || ""), endpoint = String(req.body?.endpoint || "").trim();
  if (sanadId && Array.isArray(store.pushSubscriptions[sanadId])) {
    store.pushSubscriptions[sanadId] = endpoint ? store.pushSubscriptions[sanadId].filter((x) => x?.endpoint !== endpoint) : [];
    if (!store.pushSubscriptions[sanadId].length) delete store.pushSubscriptions[sanadId];
    persistStore();
  }
  res.json({ ok: true });
});

app.get("/health", (_req, res) => {
  pruneExpiredMessages();
  res.json({
    ok: true, service: "SANAD Unified Server", version: "10.3.0", uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    supportLine: SUPPORT_LINE, pushEnabled, onlineUsers: onlineClients.size, activeCalls: activeCalls.size,
    contacts: Object.keys(store.contacts).length, messages: store.messages.length, cards: Object.keys(store.cards).length,
    calls: store.calls.length, tabs: TABS_CONFIG, settingsIndex: SETTINGS_INDEX, layout: LAYOUT_SAFE_CONFIG, iceServers: ICE_SERVERS
  });
});

app.get("/api/metrics", requireAdminToken, (_req, res) => {
  const mem = process.memoryUsage();
  res.json({ ok: true, uptimeSec: Math.floor((Date.now() - startedAt) / 1000), pushEnabled, onlineUsers: onlineClients.size, activeCalls: activeCalls.size, pendingCallQueues: pendingCallSignals.size, pendingIceQueues: pendingIceByCall.size, memoryMB: { rss: Math.round(mem.rss / 1048576), heapUsed: Math.round(mem.heapUsed / 1048576) } });
});

app.get("/api/tabs/config", (_req, res) => res.json({ ok: true, supportLine: SUPPORT_LINE, pushEnabled, tabs: TABS_CONFIG, settingsIndex: SETTINGS_INDEX, layout: LAYOUT_SAFE_CONFIG, iceServers: ICE_SERVERS, plans: PLANS, maxNumbers: MAX_NUMBERS, maxUploadBytes: MAX_UPLOAD_BYTES }));
app.get("/api/federation/servers", (_req, res) => res.json({ ok: true, servers: FEDERATION_SERVERS, receiversCount: RECEIVER_ENDPOINTS.length, iceServers: ICE_SERVERS }));

app.post("/api/uploads", rateLimit({ windowMs: 60_000, max: 25, keyPrefix: "upload" }), async (req, res) => {
  try {
    const ct = String(req.headers["content-type"] || "");
    let kind = "file", originalName = "attachment.bin", explicitMime = "", buffer = null, folderEntries = [];
    if (ct.includes("multipart/form-data")) {
      const parsed = await parseMultipartSingleFile(req);
      if (!parsed.file?.buffer?.length) return res.status(400).json({ ok: false, error: "empty_file" });
      kind = String(parsed.fields.kind || "file").toLowerCase(); originalName = parsed.file.fileName || originalName; explicitMime = parsed.file.mimeType || ""; buffer = parsed.file.buffer;
    } else {
      const body = req.body || {};
      kind = String(body.kind || "file").toLowerCase(); originalName = String(body.name || "attachment.bin");
      const rawData = String(body.dataUrl || body.base64 || "");
      if (!rawData) return res.status(400).json({ ok: false, error: "file_data_required" });
      const match = rawData.match(/^data:([^;]+);base64,(.+)$/);
      explicitMime = match ? match[1] : String(body.mimeType || "");
      buffer = Buffer.from(match ? match[2] : rawData, "base64");
      folderEntries = Array.isArray(body.folderEntries) ? body.folderEntries.slice(0, 200) : [];
    }
    if (!buffer?.length) return res.status(400).json({ ok: false, error: "empty_file" });
    if (buffer.length > MAX_UPLOAD_BYTES) return res.status(413).json({ ok: false, error: "file_too_large" });
    const storedName = safeFileName(originalName, kind === "audio" ? ".webm" : kind === "image" ? ".jpg" : ".bin");
    const destPath = path.resolve(UPLOADS_DIR, storedName);
    if (!destPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) return res.status(400).json({ ok: false, error: "invalid_path" });
    fs.writeFileSync(destPath, buffer);
    res.json({ ok: true, kind, name: originalName, storedName, url: `/uploads/${encodeURIComponent(storedName)}`, mimeType: detectMime(originalName, kind, explicitMime, buffer), size: buffer.length, folderEntries });
  } catch (err) { res.status(err?.message === "file_too_large" ? 413 : 400).json({ ok: false, error: err?.message || "upload_failed" }); }
});

async function handleOtp(req, res) {
  const channel = String(req.body?.channel || "email").toLowerCase();
  const target = String(req.body?.target || req.body?.phone || req.body?.email || "").trim();
  if (!target) return res.status(400).json({ ok: false, error: "target_required" });
  const code = String(crypto.randomInt(100000, 1000000));
  store.otps[target.toLowerCase()] = { code, channel, expiresAt: Date.now() + 600_000 };
  persistStore();
  const mailResult = channel === "email" ? await trySendEmailBestEffort({ to: target, subject: "كود تفعيل سَنَد", text: `كود التفعيل: ${code}` }) : { sent: false };
  const exposeDevOtp = NODE_ENV !== "production";
  res.json({ ok: true, channel, devOtp: exposeDevOtp ? code : undefined, autoFillCode: exposeDevOtp ? code : undefined, mailDelivered: mailResult.sent });
}
app.post("/api/auth/otp", rateLimit({ windowMs: 60_000, max: 10, keyPrefix: "otp" }), handleOtp);
app.post("/api/auth/request-otp", rateLimit({ windowMs: 60_000, max: 10, keyPrefix: "otp" }), handleOtp);

app.post("/api/cards/issue", requireCardAuthIfEnabled, rateLimit({ windowMs: 60_000, max: 15, keyPrefix: "cards_issue" }), async (req, res) => {
  const body = req.body || {}, ownerCode = normalizePeerId(body.ownerCode || body.sanadCode || "account"), planId = String(body.planId || "vip10");
  const fullName = String(body.fullName || "").trim(), country = String(body.country || "").trim(), contact = String(body.contact || "").trim();
  if (!fullName || !country || !contact) return res.status(400).json({ ok: false, error: "holder_details_required" });
  try {
    const issuedPayload = await runExclusiveIssuance(async () => {
      const { code, plan } = generateUniqueNumber(planId);
      let voucherCode = `SND-${plan.prefix.slice(0, 2)}-${crypto.randomInt(1000, 9999)}`;
      while (store.cards[voucherCode]) voucherCode = `SND-${plan.prefix.slice(0, 2)}-${crypto.randomInt(1000, 9999)}`;
      const card = { voucherCode, sanadNumber: code, planId: plan.id, planTitle: plan.title, price: plan.price, holderName: fullName, country, contact, ownerCode, issuedAt: new Date().toISOString(), redeemed: false };
      store.cards[voucherCode] = card;
      syncContactEverywhere({ code, name: fullName, plan: plan.title, planPrice: plan.price });
      const owner = store.users[ownerCode] || { sanadCode: ownerCode, numbers: [] };
      owner.numbers = owner.numbers || [];
      if (!owner.numbers.some((n) => n.code === code) && owner.numbers.length < MAX_NUMBERS) owner.numbers.unshift({ code, planId: plan.id, label: plan.title, price: plan.price, voucherCode, holderName: fullName });
      store.users[ownerCode] = owner;
      flushStoreSync();
      return { card, voucherCode, code, owner };
    });
    res.json({ ok: true, card: issuedPayload.card, autoFillCode: issuedPayload.voucherCode, activeNumber: issuedPayload.code, numbers: issuedPayload.owner.numbers });
  } catch (err) { res.status(409).json({ ok: false, error: err?.message || "number_pool_exhausted" }); }
});

app.get("/api/contacts/directory", (req, res) => {
  const owner = normalizePeerId(req.query?.sanadId || ""), ownerBook = owner ? (store.users[owner]?.addressBook || {}) : {};
  const contacts = Object.values(store.contacts).map((c) => ({ ...c, name: ownerBook[c.code]?.name || c.name, online: isPeerOnline(c.code), presence: getClientPresence(c.code), vcardUrl: `/api/contacts/${encodeURIComponent(c.code)}/vcard` }));
  res.json({ ok: true, contacts, groups: store.groups, rooms: store.rooms });
});
app.post("/api/contacts/upsert", (req, res) => {
  const code = normalizePeerId(req.body?.sanadCode || req.body?.code);
  if (!code || isGroupOrRoomId(code)) return res.status(400).json({ ok: false, error: "sanadCode required" });
  const contact = syncContactEverywhere({ code, name: String(req.body?.name || code).trim().slice(0, 120), plan: String(req.body?.plan || "Sanad"), savedInPhonebook: true });
  persistStore();
  res.json({ ok: true, contact });
});
app.get("/api/contacts/:code/vcard", (req, res) => {
  const code = normalizePeerId(req.params.code), contact = store.contacts[code] || { code, name: `Sanad ${code}` };
  res.setHeader("Content-Type", "text/vcard; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="sanad-${code}.vcf"`);
  res.send(buildVCard(contact));
});

app.get("/api/messages/sync", (req, res) => {
  pruneExpiredMessages();
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  if (!sanadId) return res.json({ ok: true, messages: [] });
  const since = Number(req.query?.since || 0);
  const memberGroupIds = new Set([...store.groups.filter((g) => g.members?.includes(sanadId)).map((g) => g.id), ...store.rooms.filter((r) => r.members?.includes(sanadId)).map((r) => r.code)]);
  const list = store.messages.filter((m) => (!since || Number(m.ts || 0) > since) && (isGroupOrRoomId(m.to) ? (memberGroupIds.has(m.to) || m.from === sanadId) : (m.from === sanadId || m.to === sanadId))).slice(-300);
  res.json({ ok: true, messages: list });
});
app.post("/api/messages/send", rateLimit({ windowMs: 60_000, max: 120, keyPrefix: "msg_send" }), (req, res) => {
  const result = storeAndDeliverMessage(req.body || {}, null);
  if (result.error) return res.status(400).json({ ok: false, error: result.error });
  res.json({ ok: true, ...result });
});
app.post("/api/messages/edit", (req, res) => {
  const id = String(req.body?.id || "").trim();
  const text = String(req.body?.text || "").trim().slice(0, 8000);
  const editorId = normalizePeerId(
    req.headers["x-sanad-id"] || req.body?.editorId || req.body?.from || ""
  );
  const msg = messagesById.get(id);
  if (!msg || !text) return res.status(404).json({ ok: false, error: "not_found" });

  if (!editorId || normalizePeerId(msg.from) !== editorId) {
    return res.status(403).json({ ok: false, error: "forbidden_edit_not_sender" });
  }

  msg.text = text;
  msg.edited = true;
  msg.editedAt = Date.now();
  persistStore();

  broadcast(
    { type: "message_edited", id, text, edited: true, editedBy: editorId },
    isGroupOrRoomId(msg.to) ? getGroupOrRoomMembers(msg.to) : [msg.from, msg.to]
  );
  res.json({ ok: true, message: msg });
});
app.post("/api/messages/delete", (req, res) => {
  const id = String(req.body?.id || "").trim();
  const actorId = normalizePeerId(req.headers["x-sanad-id"] || req.body?.actorId || req.body?.from || "");
  const msg = messagesById.get(id);
  if (!msg) return res.status(404).json({ ok: false, error: "not_found" });

  const allowedParties = new Set(
    isGroupOrRoomId(msg.to)
      ? [...getGroupOrRoomMembers(msg.to), SUPPORT_LINE]
      : [normalizePeerId(msg.from), normalizePeerId(msg.to), SUPPORT_LINE]
  );
  if (actorId && !allowedParties.has(actorId)) {
    return res.status(403).json({ ok: false, error: "forbidden_delete" });
  }

  store.messages = store.messages.filter((m) => m.id !== id);
  messagesById.delete(id);
  persistStore();
  broadcast({ type: "delete_message", id }, isGroupOrRoomId(msg.to) ? getGroupOrRoomMembers(msg.to) : [msg.from, msg.to]);
  res.json({ ok: true, deletedId: id });
});

app.get("/api/calls", (req, res) => {
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  const list = sanadId
    ? store.calls.filter((c) => normalizePeerId(c?.from) === sanadId || normalizePeerId(c?.to) === sanadId)
    : store.calls;
  res.json({ ok: true, calls: list.slice(-100) });
});
app.post("/api/calls/log", (req, res) => {
  const peer = normalizePeerId(req.body?.peer || req.body?.to || ""), by = normalizePeerId(req.body?.from || req.body?.by || "");
  const entry = appendCallLog({ from: by, to: peer, direction: req.body?.direction || "outgoing", kind: req.body?.kind || "audio", status: req.body?.status || "completed", durationSec: req.body?.durationSec || 0 });
  res.json({ ok: true, call: entry });
});

app.post("/api/support/ticket", rateLimit({ windowMs: 60_000, max: 15, keyPrefix: "ticket" }), (req, res) => {
  const message = String(req.body?.message || "").trim().slice(0, 4000);
  if (!message) return res.status(400).json({ ok: false, error: "message_required" });
  const ticket = { id: "tkt_" + Date.now().toString(36), from: normalizePeerId(req.body?.from || "") || "guest", message, status: "open", createdAt: new Date().toISOString() };
  store.supportTickets.unshift(ticket); persistStore();
  res.json({ ok: true, ticket });
});

async function handleAi(req, res) {
  const prompt = String(req.body?.prompt || "").trim(), mode = String(req.body?.mode || "general");
  if (!prompt) return res.json({ ok: true, reply: "مساعد سند جاهز." });
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey && typeof fetch === "function") {
    try {
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 12000);
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: `أنت مساعد منظومة سند (${mode}).` }] }, contents: [{ parts: [{ text: prompt }] }] }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (r.ok) { const data = await r.json(), text = data?.candidates?.[0]?.content?.parts?.[0]?.text; if (text) return res.json({ ok: true, reply: text.trim(), provider: "gemini" }); }
    } catch (_) {}
  }
  res.json({ ok: true, reply: `• ${prompt}`, provider: "local-assist" });
}
app.post("/api/ai/chat", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "ai" }), handleAi);
app.post("/api/ai/assist", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "ai" }), handleAi);

function pipeUpstreamWithRedirects(rawUrl, res, cleanupRef, fallbackPump, redirectsLeft = 4) {
  if (!isValidHttpUrl(rawUrl) || redirectsLeft <= 0) return fallbackPump ? fallbackPump() : res.status(503).end();
  const client = rawUrl.startsWith("https:") ? https : http;
  const req = client.get(rawUrl, { headers: { "User-Agent": "SanadRadio/3.0", "Icy-MetaData": "0" } }, (upRes) => {
    cleanupRef.active = upRes;
    if ([301, 302, 303, 307, 308].includes(upRes.statusCode) && upRes.headers.location) {
      upRes.destroy();
      return pipeUpstreamWithRedirects(new URL(upRes.headers.location, rawUrl).toString(), res, cleanupRef, fallbackPump, redirectsLeft - 1);
    }
    if (upRes.statusCode && upRes.statusCode >= 400) { upRes.destroy(); return fallbackPump ? fallbackPump() : res.status(503).end(); }
    upRes.pipe(res);
    upRes.on("error", () => (fallbackPump ? fallbackPump() : res.end()));
  });
  req.setTimeout(8000, () => { try { req.destroy(); } catch (_) {} if (fallbackPump) fallbackPump(); });
  cleanupRef.active = req;
  req.on("error", () => { if (fallbackPump) fallbackPump(); });
}

function handleRadioStream(stationKey, req, res) {
  const key = stationKey === "quran" ? "quran" : "sanad";
  const meta = RADIO_LIVE_META[key] || RADIO_LIVE_META.sanad;
  const preferLive = String(process.env.RADIO_PREFER_LIVE || "true").toLowerCase() !== "false";
  const upstream =
    key === "quran"
      ? (process.env.RADIO_QURAN_URL || process.env.RADIO_UPSTREAM_URL || "")
      : (process.env.RADIO_SANAD_URL || process.env.RADIO_UPSTREAM_URL || "");

  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("X-Radio-Station", meta.name);
  if (req.method === "HEAD") return res.status(200).end();

  const tracks = getLocalRadioTrackPaths();
  const cleanupRef = { active: null };
  let closed = false;
  let idx = tracks.length ? Math.floor(Date.now() / 60000) % tracks.length : 0;

  const cleanup = () => {
    closed = true;
    try { cleanupRef.active?.destroy?.(); } catch (_) {}
  };
  req.on("close", cleanup);
  req.on("aborted", cleanup);
  res.on("close", cleanup);

  const pumpLocal = () => {
    if (closed || res.writableEnded || res.destroyed) return;
    if (!tracks.length) {
      if (!res.headersSent) res.status(503).end();
      return;
    }
    const filePath = tracks[idx++ % tracks.length];
    const rs = fs.createReadStream(filePath, { highWaterMark: 32 * 1024 });
    cleanupRef.active = rs;
    rs.on("data", (chunk) => {
      if (closed || res.writableEnded || res.destroyed) { rs.destroy(); return; }
      if (!res.write(chunk)) {
        rs.pause();
        res.once("drain", () => { if (!closed && !rs.destroyed) rs.resume(); });
      }
    });
    rs.on("end", () => {
      if (!closed && !res.writableEnded && !res.destroyed) setImmediate(pumpLocal);
    });
    rs.on("error", () => {
      if (!closed && !res.writableEnded && !res.destroyed) setTimeout(pumpLocal, 400);
    });
  };

  if (preferLive && upstream && isValidHttpUrl(upstream)) {
    pipeUpstreamWithRedirects(upstream, res, cleanupRef, pumpLocal);
  } else if (tracks.length) {
    pumpLocal();
  } else if (upstream && isValidHttpUrl(upstream)) {
    pipeUpstreamWithRedirects(upstream, res, cleanupRef, null);
  } else {
    res.status(503).end();
  }
}

app.all("/api/radio/stream", (req, res) => handleRadioStream("sanad", req, res));
app.all("/api/radio/stream/:station", (req, res) => handleRadioStream(String(req.params.station || "sanad"), req, res));
app.all(["/radio/live.m3u8", "/radio/stream.mp3"], (req, res) => handleRadioStream("sanad", req, res));
app.get("/api/radio/frequencies", (_req, res) => res.json({ ok: true, frequencies: readRadioFrequencies() }));

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/uploads/") || req.path === "/health") return next();
  if (path.extname(req.path)) return res.status(404).end();
  const indexHtml = path.join(PUBLIC_DIR, "index.html");
  if (fs.existsSync(indexHtml)) return res.sendFile(indexHtml);
  return next();
});

app.use((err, _req, res, _next) => {
  console.error("Express error:", err?.message || err);
  if (res.headersSent) return;
  res.status(err?.status || 500).json({ ok: false, error: err?.message === "cors_blocked" ? "cors_blocked" : "internal_error" });
});

const server = http.createServer(app);
server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_BYTES });
server.on("upgrade", (req, socket, head) => {
  if (!isOriginAllowed(String(req.headers.origin || ""))) return socket.destroy();
  const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (reqUrl.pathname !== "/ws") return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

wss.on("connection", (ws) => {
  let boundId = "", clientEntry = null;
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });
  ws.on("error", () => {});

  ws.on("message", (raw) => {
    let data = null;
    try { data = JSON.parse(String(raw)); } catch (_) { return; }
    if (!data?.type) return;

    if (data.type === "ping") { if (boundId) markPeerActivity(boundId); try { ws.send(JSON.stringify({ type: "pong", ts: Date.now() })); } catch (_) {} return; }

    if (data.type === "register_sanad") {
      if (boundId && onlineClients.has(boundId) && clientEntry) onlineClients.get(boundId).delete(clientEntry);
      boundId = normalizePeerId(data.sanadId);
      const presence = normalizePresence(data.presence);
      clientEntry = { ws, presence };
      if (boundId) {
        markPeerActivity(boundId);
        if (!onlineClients.has(boundId)) onlineClients.set(boundId, new Set());
        onlineClients.get(boundId).add(clientEntry);
        for (const msg of (store.offlineInbox[boundId] || [])) { try { ws.send(JSON.stringify({ type: "new_message", message: msg })); } catch (_) {} }
        delete store.offlineInbox[boundId];
        for (const notif of (store.offlineNotifications[boundId] || [])) { try { ws.send(JSON.stringify({ type: "app_notification", notification: notif })); } catch (_) {} }
        delete store.offlineNotifications[boundId];
        for (const sig of (pendingCallSignals.get(boundId) || [])) { try { ws.send(JSON.stringify({ type: "call_signal", signal: sig })); } catch (_) {} }
        pendingCallSignals.delete(boundId);
        persistStore();
        if (presence === "online") {
          broadcast({ type: "presence_update", sanadId: boundId, presence: "online", online: true }, null, { skipInvisible: true });
        }
      }
      ws.send(JSON.stringify({ type: "registered", sanadId: boundId, presence, online: presence === "online", iceServers: ICE_SERVERS, layout: LAYOUT_SAFE_CONFIG }));
      return;
    }

    if (data.type === "presence_update") {
      const presence = normalizePresence(data.presence);
      if (clientEntry) clientEntry.presence = presence;
      if (boundId) { markPeerActivity(boundId); if (presence === "online") broadcast({ type: "presence_update", sanadId: boundId, presence }, null, { skipInvisible: true }); }
      return;
    }

    if (data.type === "key_exchange") { const from = getVerifiedWsSender(boundId, data.from), to = normalizePeerId(data.to); if (from && to && data.pubKey) broadcast({ type: "key_exchange", from, to, pubKey: data.pubKey }, [to]); return; }
    if (data.type === "typing") { const from = getVerifiedWsSender(boundId, data.from), to = normalizePeerId(data.to); if (from && to && from !== to && clientEntry?.presence === "online") broadcast({ type: "typing", from, to, active: Boolean(data.active) }, [to]); return; }
    if (data.type === "read_receipt") { const from = getVerifiedWsSender(boundId, data.from), to = normalizePeerId(data.to), msgId = String(data.id || ""); if (msgId && messagesById.get(msgId)) { messagesById.get(msgId).status = "👁"; persistStore(); } if (from && to) broadcast({ type: "read_receipt", from, to, id: msgId }, [to]); return; }
    if (data.type === "delete_message") {
      const id = String(data.id || "").trim(), msg = messagesById.get(id);
      if (msg) {
        const actor = getVerifiedWsSender(boundId, data.from);
        const allowed = new Set(isGroupOrRoomId(msg.to) ? [...getGroupOrRoomMembers(msg.to), SUPPORT_LINE] : [msg.from, msg.to, SUPPORT_LINE]);
        if (actor && !allowed.has(actor)) return;
        store.messages = store.messages.filter((m) => m.id !== id);
        messagesById.delete(id);
        persistStore();
        broadcast({ type: "delete_message", id }, isGroupOrRoomId(msg.to) ? getGroupOrRoomMembers(msg.to) : [msg.from, msg.to]);
      }
      return;
    }
    if (data.type === "new_message" && data.message) { const verifiedFrom = getVerifiedWsSender(boundId, data.message.from); if (verifiedFrom) storeAndDeliverMessage({ ...data.message, from: verifiedFrom }, ws); return; }

    if (data.type === "call_signal" && data.signal) {
      const rawTo = String(data.signal.to || "").trim(), from = getVerifiedWsSender(boundId, data.signal.from);
      if (!from || !rawTo) return;
      const callKind = (data.signal.callKind || data.signal.kind) === "video" ? "video" : "audio";
      if (data.signal.action === "group_join" && isGroupOrRoomId(rawTo)) {
        broadcast({ type: "call_signal", signal: { ...data.signal, from, to: rawTo, kind: callKind, callKind, iceServers: ICE_SERVERS } }, getGroupOrRoomMembers(rawTo).filter((m) => m !== from));
        return;
      }
      const to = normalizePeerId(rawTo);
      if (!to || isGroupOrRoomId(to)) return;
      const callId = String(data.signal.callId || `call_${from}_${to}`);
      const sig = {
        ...data.signal,
        callId,
        kind: callKind,
        callKind,
        iceServers: ICE_SERVERS,
        from,
        to,
        fromName: resolveDisplayName(from, to),
        toName: resolveDisplayName(to, from)
      };

      applyCallLifecycle(sig);

      if (sig.action === "offer") {
        deliverNotificationToPeer(to, buildAppNotification({ kind: "call", from, to, threadId: from, callKind, callId, ring: true }));
        const delivered = broadcast({ type: "call_signal", signal: sig }, [to]) > 0;
        if (!delivered) {
          queueCallSignalForPeer(to, sig);
          const sess = activeCalls.get(callId);
          if (sess) sess.state = "queued";
          try { ws.send(JSON.stringify({ type: "call_signal", signal: { action: "queued_push", callId, from: to, to: from, status: "queued" } })); } catch (_) {}
        }
        return;
      }

      if (sig.action === "candidate" && sig.candidate) {
        const delivered = broadcast({ type: "call_signal", signal: sig }, [to]) > 0;
        if (!delivered) queueIceCandidate(callId, from, sig.candidate);
        return;
      }

      const delivered = broadcast({ type: "call_signal", signal: sig }, [to]) > 0;
      if (!delivered && (sig.action === "answer" || sig.action === "accept" || sig.action === "ringing_ack" || sig.action === "end" || sig.action === "reject")) {
        queueCallSignalForPeer(to, sig);
      }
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
  wss.clients.forEach((client) => { if (client.isAlive === false) return client.terminate(); client.isAlive = false; try { client.ping(); } catch (_) {} });
}, 25000);
wsHeartbeat.unref?.();

const pruneTimer = setInterval(pruneExpiredMessages, 60000);
pruneTimer.unref?.();

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down...`);
  clearInterval(wsHeartbeat); clearInterval(pruneTimer);
  for (const s of activeCalls.values()) { if (s.ringTimer) clearTimeout(s.ringTimer); }
  activeCalls.clear(); flushStoreSync(); wss.close(() => {}); server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref?.();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => { console.error("Unhandled Rejection:", reason); });
process.on("uncaughtException", (err) => { console.error("Uncaught Exception:", err?.message || err); flushStoreSync(); });

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD Unified Server v10.3.0 listening on port ${PORT}`);
});
