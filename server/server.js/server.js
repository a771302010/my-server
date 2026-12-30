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

let multer = null;
try { multer = require("multer"); } catch (_) { multer = null; }

let webpush = null;
try { webpush = require("web-push"); } catch (_) { webpush = null; }

const PORT = Number(process.env.PORT || 10000);
const MAX_NUMBERS = 10;
const MAX_BATCH_ATTACHMENTS = 10;
const MAX_UPLOAD_BYTES = Number(process.env.MAX_UPLOAD_BYTES || 25 * 1024 * 1024);
const MAX_WS_BYTES = 512 * 1024;
const MAX_STORED_MESSAGES = Number(process.env.MAX_STORED_MESSAGES || 5000);
const CALL_RING_TIMEOUT_MS = Number(process.env.CALL_RING_TIMEOUT_MS || 45_000);
const PRESENCE_TTL_MS = 90_000;
const ACTIVITY_TTL_MS = 9_000;
const OTP_LENGTH = 6;
const SUPPORT_LINE = "88885059";
const LEGACY_SUPPORT_LINES = new Set(["88888888", "88885050"]);
const API_TOKEN = String(process.env.SANAD_ADMIN_TOKEN || "").trim();
const ADMIN_ACCESS_KEY = String(
  process.env.SANAD_ADMIN_KEY || process.env.SANAD_ADMIN_RESET_KEY || API_TOKEN || ""
).trim();
const REQUIRE_CARD_AUTH = String(process.env.SANAD_REQUIRE_CARD_AUTH || "").toLowerCase() === "true";
const STRICT_VERIFICATION = String(process.env.SANAD_STRICT_VERIFICATION || "true").toLowerCase() !== "false";
const NODE_ENV = String(process.env.NODE_ENV || "development").toLowerCase();
const APP_BUILD_VERSION = String(process.env.SANAD_APP_VERSION || "10.23.0-sanad-protocol-ultra");

const VAPID_PUBLIC_KEY = String(process.env.VAPID_PUBLIC_KEY || "").trim();
const VAPID_PRIVATE_KEY = String(process.env.VAPID_PRIVATE_KEY || "").trim();
const VAPID_SUBJECT = String(process.env.VAPID_SUBJECT || "mailto:support@sanad.local").trim();

const ROOT_DIR = path.resolve(__dirname, "..");
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const CHUNKS_DIR = path.join(DATA_DIR, "chunks");
const AUDIO_UPLOAD_DIR = process.env.AUDIO_UPLOAD_DIR ? path.resolve(process.env.AUDIO_UPLOAD_DIR) : path.join(UPLOADS_DIR, "audio");
const STORE_FILE = path.join(DATA_DIR, "sanad-store.json");
const ADMIN_DIR = path.join(__dirname, "admin");

const PUBLIC_CANDIDATES = [
  path.join(__dirname, "src/public"),
  path.join(__dirname, "public"),
  path.join(__dirname, "../public")
];
const PUBLIC_DIR = PUBLIC_CANDIDATES.find((p) => fs.existsSync(p)) || path.join(__dirname, "public");

const RADIO_DIR = path.join(PUBLIC_DIR, "radio");
const RADIO_TRACKS_DIR = path.join(RADIO_DIR, "tracks");
const CLIENT_RADIO_DIR = path.join(PUBLIC_DIR, "client");

for (const dir of [DATA_DIR, UPLOADS_DIR, CHUNKS_DIR, AUDIO_UPLOAD_DIR, RADIO_TRACKS_DIR, ADMIN_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

let iconAssetsMod = null;
for (const modPath of [
  path.join(ROOT_DIR, "sanad-icon-assets.js"),
  path.join(__dirname, "sanad-icon-assets.js")
]) {
  try {
    if (fs.existsSync(modPath)) {
      iconAssetsMod = require(modPath);
      break;
    }
  } catch (_) {}
}

let handleVoiceCallsApi = null;
try {
  const vcMod = require(path.join(ROOT_DIR, "routes/voiceCallsApi"));
  if (vcMod && typeof vcMod.handleVoiceCallsApi === "function") handleVoiceCallsApi = vcMod.handleVoiceCallsApi;
} catch (_) {}

let handleClientApi = null;
try {
  const clMod = require(path.join(ROOT_DIR, "routes/clientApi"));
  if (clMod && typeof clMod.handleClientApi === "function") handleClientApi = clMod.handleClientApi;
} catch (_) {}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
  ".csv": "text/csv; charset=utf-8",
  ".vcf": "text/vcard; charset=utf-8",
  ".ico": "image/x-icon"
};

const AUDIO_EXT_MIME = {
  ".webm": "audio/webm",
  ".m4a": "audio/mp4",
  ".mp4": "audio/mp4",
  ".ogg": "audio/ogg",
  ".wav": "audio/wav",
  ".aac": "audio/aac",
  ".mp3": "audio/mpeg"
};

const TIER_CODES = {
  TIER_1: "S1",
  TIER_2: "S2",
  TIER_2_5: "SB",
  TIER_5: "SP",
  TIER_10_VIP: "SV"
};

const PLAN_PREFIX = {
  vip10: "8888",
  pro5: "8850",
  plus3: "8830",
  lite2: "8820",
  base1: "8810"
};

const PLANS = [
  { id: "vip10", price: "$10", prefix: PLAN_PREFIX.vip10, title: "VIP Sovereign", digits: 8 },
  { id: "pro5",  price: "$5",  prefix: PLAN_PREFIX.pro5,  title: "Business Pro",  digits: 8 },
  { id: "plus3", price: "$3",  prefix: PLAN_PREFIX.plus3, title: "Verified Plus", digits: 8 },
  { id: "lite2", price: "$2",  prefix: PLAN_PREFIX.lite2, title: "Smart Line",    digits: 8 },
  { id: "base1", price: "$1",  prefix: PLAN_PREFIX.base1, title: "Starter Line",  digits: 8 }
];

const issuedNumbersSet = new Set();
const issuedByIdempotency = new Map();
const redeemedVouchersSet = new Set();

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
  { id: "privacy",       label: "الخصوصية والأمان",     meta: "PIN وكاميرا وE2EE" },
  { id: "notifications", label: "الإشعارات",            meta: "صوت وتنبيه" },
  { id: "ttl",           label: "رسائل المؤقت",         meta: "24h / 7d / 90d" },
  { id: "appearance",    label: "اللغات والمظهر",        meta: "مظهر وخلفية" },
  { id: "storage",       label: "البيانات والتخزين",     meta: "نقل آلي ومزامنة" },
  { id: "lowbw",         label: "النطاق المنخفض",      meta: "توفير البيانات" },
  { id: "radio",         label: "راديو سند والقرآن",   meta: "بث مباشر" },
  { id: "lab",           label: "مختبر الاختبار",        meta: "VN / CALL / MESH" },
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
  composerScope: ["personal", "group", "channel", "room", "ai"],
  chatBackgroundPatterns: ["arabesque", "dots", "none"],
  radioMode: "LIVE_BROADCAST_CHANNEL",
  radioHideLocalTrackNames: true,
  contactSingleSource: true,
  preserveClientDataOnUpdate: true,
  forceSyncEnabled: true,
  autoDataTransferEnabled: true,
  cameraVaultChallengeEnabled: true,
  callAutoReconnect: true,
  directCallMode: true,
  maxAttachmentsPerMessage: MAX_BATCH_ATTACHMENTS,
  uncompressedImages: true,
  supportsAudioCalls: true,
  supportsVideoCalls: true,
  supportsGroupCalls: true,
  videoRenderMode: "playsinline-contain-safe",
  androidNoFreezeVideo: true,
  preventScrollBounce: true,
  deterministicRouteLock: true,
  aiAssistantEnabled: true,
  presenceBroadcastEnabled: true,
  typingAndRecordingIndicators: true,
  protocolFeatures: {
    onlineGreenLamp: true,
    receiptPeerLamp: true,
    compactMessageSheet: true,
    strictSenderOnlyEdit: true,
    mutualAndAdminDelete: true,
    blockStopsMessagingAndCalls: true,
    multiAdminGroups: true,
    channelSettingsPanel: true,
    roomLockControls: true,
    profileSecurityVault: true,
    cameraUnlockVerification: true,
    autoDeltaSync: true,
    scheduledMessages: true,
    meshEmergencyBeacon: true,
    liveVideoInChat: true
  },
  composerComfort: {
    autoGrowTextarea: true,
    keepFocusOnSend: true,
    draftAutosave: true,
    safeAreaBottomPx: 12
  },
  recordingComfort: {
    slideToCancel: true,
    lockHandsFree: true,
    autoSendOnStop: true,
    waveformThrottleMs: 100,
    androidMimeFallback: ["audio/mp4", "audio/webm;codecs=opus", "audio/ogg"]
  }
};

const RADIO_LIVE_META = {
  quran: {
    id: "quran",
    name: "إذاعة القرآن الكريم — مكة المكرمة",
    freq: "90.0 FM",
    cat: "بث فضائي مباشر",
    isLive: true,
    streamMode: "live_auto",
    url: "/api/radio/stream/quran",
    defaultUpstream: "https://stream.radiojar.com/0er9f8vqueueuv"
  },
  sanad: {
    id: "sanad",
    name: "راديو سند — بث مباشر",
    freq: "88.5 FM",
    cat: "بث مباشر",
    isLive: true,
    streamMode: "playlist_loop",
    url: "/api/radio/stream/sanad",
    defaultUpstream: "https://stream.radiojar.com/0er9f8vqueueuv"
  }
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
  { urls: "stun:stun2.l.google.com:19302" },
  { urls: "stun:global.stun.twilio.com:3478" }
]);

function normalizeNetworkProfile(raw = "") {
  const p = String(raw || "").trim().toLowerCase();
  if (["1x", "edge", "2g", "lowbw", "low-bw"].includes(p)) return "1x";
  if (["sat", "satellite", "vsat", "starlink"].includes(p)) return "satellite";
  if (["landline", "dsl", "fiber", "wifi", "lan"].includes(p)) return "landline";
  if (["3g", "4g", "5g", "cellular", "mobile"].includes(p)) return "cellular";
  return "auto";
}

function detectNetworkProfile(req) {
  const headerVal = req?.headers?.["x-sanad-network"] || (req?.headers?.["save-data"] === "on" ? "1x" : "");
  const queryVal = req?.query?.network || req?.query?.profile || "";
  const profile = normalizeNetworkProfile(queryVal || headerVal);
  const profiles = {
    "1x":        { audioOnlyByDefault: true,  maxVideoFps: 10, maxVideoBitrateKbps: 140, iceGatherTimeoutMs: 6000,  pollFallbackMs: 1800, chunkSizeKb: 16 },
    "satellite": { audioOnlyByDefault: false, maxVideoFps: 15, maxVideoBitrateKbps: 320, iceGatherTimeoutMs: 8000,  pollFallbackMs: 2500, chunkSizeKb: 32 },
    "cellular":  { audioOnlyByDefault: false, maxVideoFps: 24, maxVideoBitrateKbps: 850, iceGatherTimeoutMs: 4000,  pollFallbackMs: 3500, chunkSizeKb: 64 },
    "landline":  { audioOnlyByDefault: false, maxVideoFps: 30, maxVideoBitrateKbps: 1800, iceGatherTimeoutMs: 2500, pollFallbackMs: 5000, chunkSizeKb: 128 },
    "auto":      { audioOnlyByDefault: false, maxVideoFps: 24, maxVideoBitrateKbps: 750, iceGatherTimeoutMs: 4500,  pollFallbackMs: 3000, chunkSizeKb: 48 }
  };
  return { profile, ...(profiles[profile] || profiles.auto) };
}

function buildIceServersConfig(networkProfile = "auto") {
  const servers = [...ICE_SERVERS];
  const turnUrlsRaw = String(process.env.SANAD_TURN_URLS || process.env.TURN_URLS || "").trim();
  const turnUsername = String(process.env.SANAD_TURN_USERNAME || process.env.TURN_USERNAME || "").trim();
  const turnCredential = String(process.env.SANAD_TURN_CREDENTIAL || process.env.TURN_CREDENTIAL || "").trim();

  let hasTurnScheme = false;
  if (turnUrlsRaw) {
    const urls = turnUrlsRaw.split(",").map((u) => u.trim()).filter(Boolean);
    hasTurnScheme = urls.some((u) => /^turns?:/i.test(u));
    if (urls.length) {
      const entry = { urls };
      if (turnUsername) entry.username = turnUsername;
      if (turnCredential) entry.credential = turnCredential;
      servers.push(entry);
    }
  }

  const turnConfigured = Boolean(hasTurnScheme && turnUsername && turnCredential);
  const net = normalizeNetworkProfile(networkProfile);
  return {
    iceServers: servers,
    turnConfigured,
    turnUrlsPresent: Boolean(turnUrlsRaw),
    videoRelayRecommended: !turnConfigured,
    iceTransportPolicy: net === "satellite" && turnConfigured ? "relay" : "all",
    androidSafeVideo: {
      preferVp8OrH264: true,
      disableHardwareFreezeRetryMs: 2500,
      forceKeyFrameOnStall: true,
      maxFps: net === "1x" ? 10 : (net === "satellite" ? 15 : 24)
    }
  };
}

function resolveIndexHtmlFile() {
  const candidates = [
    path.join(PUBLIC_DIR, "index.html"),
    path.join(ROOT_DIR, "index.html"),
    path.join(__dirname, "index.html")
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

function resolveShellFile() {
  const candidates = [
    path.join(ROOT_DIR, "sanad-client-shell.html"),
    path.join(__dirname, "sanad-client-shell.html"),
    path.join(PUBLIC_DIR, "sanad-client-shell.html")
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

function resolveIconFile() {
  const candidates = [
    process.env.SANAD_ICON_FILE,
    path.join(PUBLIC_DIR, "icon.png"),
    path.join(ROOT_DIR, "sanad-icon.png"),
    path.join(PUBLIC_DIR, "sanad-icon.png"),
    path.join(ROOT_DIR, "icons", "icon-512.png"),
    path.join(ROOT_DIR, "sanad-icon.svg"),
    path.join(PUBLIC_DIR, "sanad-icon.svg")
  ].filter(Boolean);
  for (const p of candidates) {
    const resolved = path.resolve(String(p));
    if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
      const ext = path.extname(resolved).toLowerCase();
      return { filePath: resolved, mime: MIME_TYPES[ext] || "image/png", url: "/icon.png", ext };
    }
  }
  return null;
}

const defaultStore = {
  users: {},
  contacts: {
    [SUPPORT_LINE]: {
      code: SUPPORT_LINE, name: "دعم سند المباشر", role: "support",
      plan: "VIP Sovereign", planPrice: "Free", savedInPhonebook: true,
      status: "active",
      verification: { verified: true, level: "kyc_admin", method: "system", verifiedAt: new Date().toISOString(), needsReverification: false },
      updatedAt: new Date().toISOString()
    }
  },
  cards: {},
  issuedIdempotency: {},
  redeemedVouchers: [],
  messages: [],
  scheduledMessages: [],
  meshBeacons: [],
  vaultChallenges: {},
  vaultAuditLogs: {},
  transferSessions: {},
  offlineInbox: {},
  offlineNotifications: {},
  pushSubscriptions: {},
  pushTokens: {},
  peerPresence: {},
  userIdentities: {},
  blockedPeers: {},
  privacySettings: {},
  webhookEvents: [],
  adminAuditLogs: [],
  waDeliveryStatuses: {},
  waMessageIdByLocalId: {},
  localIdByWaMessageId: {},
  radioState: { live: true, activeStation: "quran", activeIndex: 0, sanadCursor: 0, updatedAt: null },
  preferences: {
    language: "ar",
    preferredTab: "subscription",
    customTabsOrder: ["messages", "contacts", "closed_rooms", "business", "settings"],
    servicesEnabled: { messaging: true, calls: true, rooms: true, business: true, ai: true, radio: true, autoSync: true, cameraVault: true, mesh: true }
  },
  supportTickets: [],
  groups: [
    {
      id: "grp-8801", name: "مجموعة سند الرئيسية", kind: "group",
      description: "مجموعة رسمية للتنسيق والتواصل",
      owner: SUPPORT_LINE, admins: [SUPPORT_LINE], members: [SUPPORT_LINE],
      settings: { onlyAdminsPost: false, approveMembers: false, hideMembers: false, allowMemberInvites: true, locked: false }
    },
    {
      id: "chn-8802", name: "قناة إعلانات سند الرسمية", kind: "channel",
      description: "قناة بث رسمية من إدارة سند",
      owner: SUPPORT_LINE, admins: [SUPPORT_LINE], members: [SUPPORT_LINE],
      settings: { onlyAdminsPost: true, approveMembers: false, hideMembers: true, allowMemberInvites: false, locked: false }
    }
  ],
  rooms: [
    {
      code: "ROOM-8801", name: "غرفة العمليات المغلقة 8801",
      host: SUPPORT_LINE, coHosts: [], members: [SUPPORT_LINE],
      settings: { locked: false, maxParticipants: 25, e2eeStrict: true, allowVideo: true }
    }
  ],
  calls: [],
  callSignals: {},
  stations: Object.values(RADIO_LIVE_META),
  otps: {}
};

const cloneData = (obj) => JSON.parse(JSON.stringify(obj));
const cleanDigits = (val) => String(val || "")
  .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
  .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1776))
  .replace(/\D/g, "");
const isGroupOrRoomId = (val) => /^(grp-|chn-|ROOM-)[A-Za-z0-9_-]{1,28}$/.test(String(val || "").trim());

function classifyThreadScope(targetId = "", rawScope = "") {
  const s = String(targetId || "").trim();
  if (s.startsWith("chn-")) return "channel";
  if (s.startsWith("grp-")) return "group";
  if (s.startsWith("ROOM-")) return "room";
  if (rawScope === "ai" || s === "ai" || s === "sanad-ai") return "ai";
  return "personal";
}

function normalizePeerId(val) {
  const s = String(val || "").trim();
  if (!s) return "";
  if (isGroupOrRoomId(s)) return s.slice(0, 32);
  const d = cleanDigits(s);
  if (!d) return "";
  if (d === SUPPORT_LINE || LEGACY_SUPPORT_LINES.has(d)) return SUPPORT_LINE;
  return d.slice(0, 16);
}

function normalizeTargetKey(raw = "") {
  return cleanDigits(raw) || String(raw || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function normalizeVerification(raw = {}, fallbackVerified = false) {
  const verified = Boolean(raw?.verified ?? fallbackVerified);
  const level = ["none", "otp", "card", "kyc_admin"].includes(raw?.level)
    ? raw.level
    : (verified ? "otp" : "none");
  return {
    verified,
    level,
    method: String(raw?.method || (verified ? "legacy" : "none")),
    verifiedAt: raw?.verifiedAt || null,
    needsReverification: !verified
  };
}

function resolveSessionSigningSecret() {
  if (ADMIN_ACCESS_KEY || API_TOKEN) return ADMIN_ACCESS_KEY || API_TOKEN;
  const secretFile = path.join(DATA_DIR, ".session-secret");
  try {
    if (fs.existsSync(secretFile)) {
      const existing = fs.readFileSync(secretFile, "utf8").trim();
      if (existing.length >= 16) return existing;
    }
    const generated = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    return generated;
  } catch (_) {
    return crypto.createHash("sha256").update(`${DATA_DIR}:${APP_BUILD_VERSION}`).digest("hex");
  }
}

const SESSION_SIGNING_SECRET = resolveSessionSigningSecret();

function issueSessionToken(sanadCode, level = "otp") {
  const sub = normalizePeerId(sanadCode);
  const lvl = ["none", "otp", "card", "kyc_admin"].includes(level) ? level : "otp";
  const payload = Buffer.from(JSON.stringify({
    sub,
    lvl,
    iat: Date.now(),
    exp: Date.now() + 7 * 24 * 3600 * 1000
  })).toString("base64url");
  const sig = crypto.createHmac("sha256", SESSION_SIGNING_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifySessionToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = crypto.createHmac("sha256", SESSION_SIGNING_SECRET).update(payload).digest("base64url");
  if (!timingSafeEqualStr(sig, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (!data?.sub || !data?.exp || Date.now() > Number(data.exp)) return null;
    return data;
  } catch (_) {
    return null;
  }
}

function signProvenanceReceipt(payloadObj) {
  const canonical = JSON.stringify(payloadObj);
  const sig = crypto.createHmac("sha256", SESSION_SIGNING_SECRET).update(canonical).digest("hex");
  return { payload: payloadObj, signature: sig, algorithm: "HMAC-SHA256" };
}

function isPeerBlocked(ownerId, targetId) {
  const owner = normalizePeerId(ownerId);
  const target = normalizePeerId(targetId);
  if (!owner || !target || owner === target) return false;
  const ownerBlocks = store.blockedPeers?.[owner] || [];
  const targetBlocks = store.blockedPeers?.[target] || [];
  return ownerBlocks.includes(target) || targetBlocks.includes(owner);
}

function getPrivacyForPeer(peerId) {
  const norm = normalizePeerId(peerId);
  const rec = store.privacySettings?.[norm] || {};
  return {
    hideOnlineStatus: Boolean(rec.hideOnlineStatus),
    hideLastSeen: Boolean(rec.hideLastSeen),
    readReceipts: rec.readReceipts !== false,
    allowCallsFrom: ["everyone", "contacts", "nobody"].includes(rec.allowCallsFrom) ? rec.allowCallsFrom : "everyone",
    allowMessagesFrom: ["everyone", "contacts", "nobody"].includes(rec.allowMessagesFrom) ? rec.allowMessagesFrom : "everyone",
    screenLockPinEnabled: Boolean(rec.screenLockPinEnabled),
    cameraLockEnabled: Boolean(rec.cameraLockEnabled),
    antiForward: Boolean(rec.antiForward),
    updatedAt: rec.updatedAt || null
  };
}

function scrubContactsMap(rawContacts, fallbackBase) {
  const out = { ...(fallbackBase || {}) };
  if (!rawContacts || typeof rawContacts !== "object") return out;
  for (const [k, v] of Object.entries(rawContacts)) {
    if (!v || typeof v !== "object") continue;
    const normCode = normalizePeerId(v.code || v.sanadCode || k);
    if (!normCode || isGroupOrRoomId(normCode)) continue;
    const prev = out[normCode] || {};
    const isSupport = normCode === SUPPORT_LINE;
    out[normCode] = {
      ...prev,
      ...v,
      code: normCode,
      name: isSupport ? "دعم سند المباشر" : String(v.name || prev.name || normCode).trim().slice(0, 120),
      status: v.status === "suspended" ? "suspended" : "active",
      verification: isSupport
        ? { verified: true, level: "kyc_admin", method: "system", verifiedAt: prev.verification?.verifiedAt || new Date().toISOString(), needsReverification: false }
        : normalizeVerification(v.verification ?? prev.verification, false),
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
          const scope = classifyThreadScope(isGrp ? (isGroupOrRoomId(m.threadId) ? m.threadId : to) : to, m.scope);
          return {
            ...m,
            from,
            senderId: from,
            to,
            threadId: isGrp ? (isGroupOrRoomId(m.threadId) ? m.threadId : to) : to,
            scope,
            fullQuality: true,
            attachments: Array.isArray(m.attachments) ? m.attachments.slice(0, MAX_BATCH_ATTACHMENTS) : []
          };
        })
        .slice(-MAX_STORED_MESSAGES)
    : [];

  const groups = Array.isArray(src.groups) && src.groups.length
    ? src.groups.map((g) => ({
        ...g,
        admins: Array.isArray(g.admins) && g.admins.length ? [...new Set(g.admins.map(normalizePeerId).filter(Boolean))] : [normalizePeerId(g.owner || SUPPORT_LINE)],
        members: Array.isArray(g.members) ? [...new Set(g.members.map(normalizePeerId).filter(Boolean))] : [],
        settings: {
          onlyAdminsPost: g.kind === "channel" ? (g.settings?.onlyAdminsPost !== false) : Boolean(g.settings?.onlyAdminsPost),
          approveMembers: Boolean(g.settings?.approveMembers),
          hideMembers: g.kind === "channel" ? (g.settings?.hideMembers !== false) : Boolean(g.settings?.hideMembers),
          allowMemberInvites: g.kind === "channel" ? false : (g.settings?.allowMemberInvites !== false),
          locked: Boolean(g.settings?.locked)
        }
      }))
    : base.groups;

  const rooms = Array.isArray(src.rooms) && src.rooms.length
    ? src.rooms.map((r) => ({
        ...r,
        coHosts: Array.isArray(r.coHosts) ? [...new Set(r.coHosts.map(normalizePeerId).filter(Boolean))] : [],
        members: Array.isArray(r.members) ? [...new Set(r.members.map(normalizePeerId).filter(Boolean))] : [],
        settings: {
          locked: Boolean(r.settings?.locked),
          maxParticipants: Number(r.settings?.maxParticipants || 25),
          e2eeStrict: r.settings?.e2eeStrict !== false,
          allowVideo: r.settings?.allowVideo !== false
        }
      }))
    : base.rooms;

  return {
    ...base, ...src, users, contacts,
    cards: src.cards && typeof src.cards === "object" ? src.cards : {},
    issuedIdempotency: src.issuedIdempotency && typeof src.issuedIdempotency === "object" ? src.issuedIdempotency : {},
    redeemedVouchers: Array.isArray(src.redeemedVouchers) ? src.redeemedVouchers : [],
    scheduledMessages: Array.isArray(src.scheduledMessages) ? src.scheduledMessages.slice(-500) : [],
    meshBeacons: Array.isArray(src.meshBeacons) ? src.meshBeacons.slice(-200) : [],
    vaultChallenges: src.vaultChallenges && typeof src.vaultChallenges === "object" ? src.vaultChallenges : {},
    vaultAuditLogs: src.vaultAuditLogs && typeof src.vaultAuditLogs === "object" ? src.vaultAuditLogs : {},
    transferSessions: src.transferSessions && typeof src.transferSessions === "object" ? src.transferSessions : {},
    blockedPeers: src.blockedPeers && typeof src.blockedPeers === "object" ? src.blockedPeers : {},
    privacySettings: src.privacySettings && typeof src.privacySettings === "object" ? src.privacySettings : {},
    offlineInbox: src.offlineInbox && typeof src.offlineInbox === "object" ? src.offlineInbox : {},
    offlineNotifications: src.offlineNotifications && typeof src.offlineNotifications === "object" ? src.offlineNotifications : {},
    pushSubscriptions: src.pushSubscriptions && typeof src.pushSubscriptions === "object" ? src.pushSubscriptions : {},
    pushTokens: src.pushTokens && typeof src.pushTokens === "object" ? src.pushTokens : {},
    peerPresence: src.peerPresence && typeof src.peerPresence === "object" ? src.peerPresence : {},
    userIdentities: src.userIdentities && typeof src.userIdentities === "object" ? src.userIdentities : {},
    webhookEvents: Array.isArray(src.webhookEvents) ? src.webhookEvents.slice(-150) : [],
    adminAuditLogs: Array.isArray(src.adminAuditLogs) ? src.adminAuditLogs.slice(-200) : [],
    waDeliveryStatuses: src.waDeliveryStatuses && typeof src.waDeliveryStatuses === "object" ? src.waDeliveryStatuses : {},
    waMessageIdByLocalId: src.waMessageIdByLocalId && typeof src.waMessageIdByLocalId === "object" ? src.waMessageIdByLocalId : {},
    localIdByWaMessageId: src.localIdByWaMessageId && typeof src.localIdByWaMessageId === "object" ? src.localIdByWaMessageId : {},
    radioState: src.radioState && typeof src.radioState === "object" ? { ...base.radioState, ...src.radioState } : base.radioState,
    preferences: src.preferences && typeof src.preferences === "object"
      ? { ...base.preferences, ...src.preferences, servicesEnabled: { ...base.preferences.servicesEnabled, ...(src.preferences.servicesEnabled || {}) } }
      : base.preferences,
    supportTickets: Array.isArray(src.supportTickets) ? src.supportTickets.slice(-500) : [],
    messages,
    groups,
    rooms,
    calls: Array.isArray(src.calls) ? src.calls.slice(-400) : [],
    callSignals: src.callSignals && typeof src.callSignals === "object" ? src.callSignals : {},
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

function hydrateCardRegistriesFromStore() {
  issuedNumbersSet.clear();
  issuedByIdempotency.clear();
  redeemedVouchersSet.clear();

  for (const code of Object.keys(store.contacts || {})) {
    const norm = normalizePeerId(code);
    if (norm && !isGroupOrRoomId(norm)) issuedNumbersSet.add(norm);
  }
  for (const u of Object.values(store.users || {})) {
    if (Array.isArray(u?.numbers)) {
      for (const n of u.numbers) {
        const norm = normalizePeerId(n?.code);
        if (norm) issuedNumbersSet.add(norm);
      }
    }
  }
  for (const [vCode, c] of Object.entries(store.cards || {})) {
    const norm = normalizePeerId(c?.sanadNumber);
    if (norm) issuedNumbersSet.add(norm);
    if (c?.redeemed) redeemedVouchersSet.add(String(vCode || c.voucherCode || "").trim());
  }
  for (const v of (store.redeemedVouchers || [])) {
    if (v) redeemedVouchersSet.add(String(v).trim());
  }
  for (const [k, card] of Object.entries(store.issuedIdempotency || {})) {
    if (k && card && typeof card === "object") {
      issuedByIdempotency.set(String(k), card);
      const norm = normalizePeerId(card.sanadNumber);
      if (norm) issuedNumbersSet.add(norm);
    }
  }
}
hydrateCardRegistriesFromStore();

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

function reserveCodeWithTtl(code, ttlMs = 120_000) {
  reservedCodes.add(code);
  issuedNumbersSet.add(code);
  const timer = setTimeout(() => reservedCodes.delete(code), ttlMs);
  timer.unref?.();
}

function writeStoreAtomicAsync(done = null) {
  if (isPersisting) { pendingPersist = true; if (done) done(); return; }
  isPersisting = true;
  store.updatedAt = Date.now();
  const tmp = `${STORE_FILE}.${process.pid}.tmp`;
  fs.writeFile(tmp, JSON.stringify(store, null, 2), "utf8", (writeErr) => {
    if (writeErr) {
      try { fs.unlinkSync(tmp); } catch (_) {}
      isPersisting = false;
      if (done) done();
      return;
    }
    fs.rename(tmp, STORE_FILE, (renameErr) => {
      if (renameErr) { try { fs.unlinkSync(tmp); } catch (_) {} }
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

let effectiveVapidPublic = VAPID_PUBLIC_KEY;
let effectiveVapidPrivate = VAPID_PRIVATE_KEY;
let pushEnabled = false;

if (webpush) {
  if (!effectiveVapidPublic || !effectiveVapidPrivate) {
    try {
      const generated = webpush.generateVAPIDKeys();
      effectiveVapidPublic = generated.publicKey;
      effectiveVapidPrivate = generated.privateKey;
      console.warn("VAPID keys were missing; generated ephemeral keys for runtime.");
    } catch (_) {}
  }
  if (effectiveVapidPublic && effectiveVapidPrivate) {
    try {
      webpush.setVapidDetails(VAPID_SUBJECT, effectiveVapidPublic, effectiveVapidPrivate);
      pushEnabled = true;
    } catch (err) {
      console.error("Invalid VAPID config:", err?.message || err);
      pushEnabled = false;
    }
  }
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
  const expected = ADMIN_ACCESS_KEY || API_TOKEN;
  if (!expected) return NODE_ENV === "production" ? res.status(503).json({ ok: false, error: "admin_token_not_configured" }) : next();
  const provided = String(
    req.headers["x-sanad-admin-key"] ||
    req.headers["x-sanad-token"] ||
    req.headers.authorization ||
    req.query?.adminKey ||
    ""
  ).replace(/^Bearer\s+/i, "").trim();
  if (!provided || !timingSafeEqualStr(provided, expected)) return res.status(401).json({ ok: false, error: "unauthorized" });
  next();
}

const requireCardAuthIfEnabled = (req, res, next) => (!REQUIRE_CARD_AUTH || !(ADMIN_ACCESS_KEY || API_TOKEN) ? next() : requireAdminToken(req, res, next));
const getVerifiedWsSender = (boundId, rawFrom) => normalizePeerId(boundId) || (STRICT_VERIFICATION ? "" : normalizePeerId(rawFrom));
const normalizePresence = (val) => (["online", "stealth", "invisible", "offline"].includes(val) ? val : "online");
const normalizeActivityState = (val) => (["typing", "recording", "idle"].includes(String(val || "").toLowerCase()) ? String(val).toLowerCase() : "idle");

function requireVerifiedClient({ minLevel = "otp", allowSupportBypass = true } = {}) {
  const rank = { none: 0, otp: 1, card: 2, kyc_admin: 3 };
  return (req, res, next) => {
    const authHeader = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
    const tokenData = verifySessionToken(authHeader);
    const claimedId = normalizePeerId(
      req.headers["x-sanad-id"] || req.body?.from || req.body?.senderId || req.body?.ownerCode || req.query?.sanadId || ""
    );
    const actorId = normalizePeerId(tokenData?.sub || claimedId);

    if (allowSupportBypass && actorId === SUPPORT_LINE && tokenData?.sub === SUPPORT_LINE) {
      req.verifiedActor = { id: SUPPORT_LINE, level: "kyc_admin" };
      return next();
    }

    if (!actorId) return res.status(401).json({ ok: false, error: "identity_required" });

    const contact = store.contacts[actorId];
    if (contact?.status === "suspended") return res.status(403).json({ ok: false, error: "account_suspended" });

    if (!STRICT_VERIFICATION) {
      req.verifiedActor = { id: actorId, level: "otp" };
      return next();
    }

    const ver = normalizeVerification(contact?.verification);
    const effectiveLevel = tokenData && tokenData.sub === actorId
      ? (rank[tokenData.lvl] > rank[ver.level] ? tokenData.lvl : ver.level)
      : "none";

    if (!tokenData || tokenData.sub !== actorId || !ver.verified || rank[effectiveLevel] < rank[minLevel]) {
      return res.status(403).json({
        ok: false,
        error: "mandatory_verification_required",
        requiredLevel: minLevel,
        needsReverification: true
      });
    }

    req.verifiedActor = { id: actorId, level: effectiveLevel };
    next();
  };
}

function logAdminAction(action, details = {}) {
  store.adminAuditLogs.unshift({ id: `adm-${Date.now()}-${crypto.randomInt(100, 999)}`, action, details, at: new Date().toISOString() });
  store.adminAuditLogs = store.adminAuditLogs.slice(0, 200);
  persistStore();
}

function appendVaultAudit(sanadId, event) {
  const norm = normalizePeerId(sanadId);
  if (!norm) return;
  const list = Array.isArray(store.vaultAuditLogs[norm]) ? store.vaultAuditLogs[norm] : [];
  list.unshift({ id: `va_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`, at: new Date().toISOString(), ...event });
  store.vaultAuditLogs[norm] = list.slice(0, 100);
}

function buildSanadProtocolCode(tier = "TIER_1", countryCode = "YE") {
  const cleanTier = TIER_CODES[tier] ? tier : "TIER_1";
  const tag = TIER_CODES[cleanTier];
  const cc = String(countryCode || "YE").replace(/[^A-Za-z]/g, "").toUpperCase().slice(0, 2) || "YE";
  if (cleanTier === "TIER_10_VIP") {
    const vipSeq = ["77777", "88888", "99999", "70707", "80808", "90909"];
    return `SND-${tag}-${cc}-${vipSeq[crypto.randomInt(0, vipSeq.length)]}`;
  }
  return `SND-${tag}-${cc}-${crypto.randomInt(100000, 999999)}`;
}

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
  if (buf.slice(0, 3).toString("ascii") === "ID3" || (buf[0] === 0xFF && (buf[1] & 0xE0) === 0xE0)) return "audio/mpeg";
  if (buf.length >= 8 && buf.slice(4, 8).toString("ascii") === "ftyp") return "audio/mp4";
  if (buf[0] === 0x1A && buf[1] === 0x45 && buf[2] === 0xDF && buf[3] === 0xA3) return "audio/webm";
  if (buf.slice(0, 4).toString("ascii") === "OggS") return "audio/ogg";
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
  return map[ext] || (kind === "image" ? "image/jpeg" : kind === "audio" ? "audio/mp4" : kind === "video" ? "video/mp4" : kind === "folder" ? "application/zip" : "application/octet-stream");
}

function mimeFromAudioExt(filePath) {
  const ext = path.extname(String(filePath || "")).toLowerCase();
  return AUDIO_EXT_MIME[ext] || "audio/mp4";
}

function saveBase64Audio(dataUrl, originalName = "voice.m4a") {
  const match = String(dataUrl || "").match(/^data:(audio\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return null;
  const mime = match[1].toLowerCase();
  const buf = Buffer.from(match[2], "base64");
  if (!buf.length || buf.length > MAX_UPLOAD_BYTES) return null;

  const sniffed = sniffBufferMime(buf);
  const effectiveMime = sniffed || mime;
  const ext = effectiveMime.includes("mp4") || effectiveMime.includes("m4a") ? ".m4a"
    : effectiveMime.includes("ogg") ? ".ogg"
    : effectiveMime.includes("wav") ? ".wav"
    : effectiveMime.includes("mpeg") || effectiveMime.includes("mp3") ? ".mp3"
    : effectiveMime.includes("webm") ? ".webm"
    : (Object.keys(AUDIO_EXT_MIME).includes(path.extname(originalName).toLowerCase()) ? path.extname(originalName).toLowerCase() : ".m4a");

  const fileName = `vn_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${ext}`;
  const fullPath = path.resolve(AUDIO_UPLOAD_DIR, fileName);
  if (!fullPath.startsWith(path.resolve(AUDIO_UPLOAD_DIR) + path.sep)) return null;
  fs.writeFileSync(fullPath, buf);
  return { fileName, fullPath, size: buf.length, mime: AUDIO_EXT_MIME[ext] || effectiveMime };
}

function persistAttachmentBuffer({ originalName, kind, explicitMime, buffer, folderEntries = [], msgId = "" }) {
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw new Error("empty_file");
  if (buffer.length > MAX_UPLOAD_BYTES) throw new Error("file_too_large");

  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const normalizedKind = String(kind || "file").toLowerCase();
  if (normalizedKind === "audio") {
    const sniffed = sniffBufferMime(buffer);
    const ext = Object.keys(AUDIO_EXT_MIME).includes(path.extname(originalName).toLowerCase())
      ? path.extname(originalName).toLowerCase()
      : (sniffed.includes("mp4") || explicitMime.includes("mp4") || explicitMime.includes("m4a") ? ".m4a"
        : sniffed.includes("ogg") ? ".ogg"
        : sniffed.includes("mpeg") ? ".mp3"
        : ".webm");
    const fileName = `vn_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${ext}`;
    const destPath = path.resolve(AUDIO_UPLOAD_DIR, fileName);
    if (!destPath.startsWith(path.resolve(AUDIO_UPLOAD_DIR) + path.sep)) throw new Error("invalid_path");
    fs.writeFileSync(destPath, buffer);
    const mimeType = AUDIO_EXT_MIME[ext] || explicitMime || mimeFromAudioExt(destPath);
    return {
      ok: true, msgId, kind: "audio", name: originalName || fileName, fileName, storedName: fileName,
      url: `/api/uploads/audio/${encodeURIComponent(fileName)}`, mimeType, size: buffer.length, sha256, fullQuality: true
    };
  }

  const storedName = safeFileName(originalName, normalizedKind === "image" ? ".jpg" : ".bin");
  const destPath = path.resolve(UPLOADS_DIR, storedName);
  if (!destPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) throw new Error("invalid_path");
  fs.writeFileSync(destPath, buffer);
  const mimeType = detectMime(originalName, normalizedKind, explicitMime, buffer);
  return {
    ok: true, msgId, kind: mimeType.startsWith("image/") ? "image" : (mimeType.startsWith("video/") ? "video" : normalizedKind),
    name: originalName || storedName, storedName, url: `/uploads/${encodeURIComponent(storedName)}`,
    mimeType, size: buffer.length, sha256, fullQuality: true,
    folderEntries: Array.isArray(folderEntries) ? folderEntries.slice(0, 200) : []
  };
}

const uploadAudioMw = multer
  ? multer({
      storage: multer.diskStorage({
        destination: (_req, _file, cb) => cb(null, AUDIO_UPLOAD_DIR),
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname || "").toLowerCase() || ".m4a";
          const safeExt = Object.keys(AUDIO_EXT_MIME).includes(ext) ? ext : ".m4a";
          cb(null, `vn_${Date.now()}_${crypto.randomBytes(4).toString("hex")}${safeExt}`);
        }
      }),
      limits: { fileSize: MAX_UPLOAD_BYTES }
    }).single("file")
  : null;

function runMulterAudioIfMultipart(req, res, next) {
  const ct = String(req.headers["content-type"] || "");
  if (!multer || !uploadAudioMw || !ct.includes("multipart/form-data")) return next();
  uploadAudioMw(req, res, (err) => {
    if (err) {
      const code = err?.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      return res.status(code).json({ ok: false, error: err?.code === "LIMIT_FILE_SIZE" ? "file_too_large" : "upload_failed" });
    }
    next();
  });
}

function streamAudioFileWithRange(fullPath, req, res) {
  const resolvedRoot = path.resolve(AUDIO_UPLOAD_DIR);
  const resolvedPath = path.resolve(fullPath);
  if (!resolvedPath.startsWith(resolvedRoot + path.sep)) return res.status(400).json({ ok: false, error: "invalid_path" });
  if (!fs.existsSync(resolvedPath) || !fs.statSync(resolvedPath).isFile()) return res.status(404).json({ ok: false, error: "audio_not_found" });

  const stat = fs.statSync(resolvedPath);
  const total = stat.size;
  const contentType = mimeFromAudioExt(resolvedPath);
  const range = req.headers.range;

  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", contentType);
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  res.setHeader("Cache-Control", "public, max-age=86400");

  if (req.method === "HEAD") { res.setHeader("Content-Length", total); return res.status(200).end(); }
  if (!range) {
    res.setHeader("Content-Length", total);
    const stream = fs.createReadStream(resolvedPath);
    stream.on("error", () => { if (!res.headersSent) res.status(500).end(); });
    return stream.pipe(res);
  }

  const parts = String(range).replace(/bytes=/i, "").split("-");
  const start = parseInt(parts[0], 10);
  const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
  if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start > end || end >= total) {
    return res.status(416).setHeader("Content-Range", `bytes */${total}`).end();
  }

  res.status(206);
  res.setHeader("Content-Range", `bytes ${start}-${end}/${total}`);
  res.setHeader("Content-Length", end - start + 1);
  const stream = fs.createReadStream(resolvedPath, { start, end });
  stream.on("error", () => { if (!res.headersSent) res.status(500).end(); });
  stream.pipe(res);
}

const recentSpamTracker = new Map();
const pendingCallSignals = new Map();
const activeCalls = new Map();
const pendingIceByCall = new Map();
const recentCallPushDedup = new Map();
const peerActivityState = new Map();
const onlineClients = new Map();
const lastActivityMap = new Map();

function markPeerActivity(peerId) {
  const norm = normalizePeerId(peerId);
  if (norm) lastActivityMap.set(norm, Date.now());
}

function getPeerActivitySnapshot(peerId) {
  const norm = normalizePeerId(peerId);
  const act = peerActivityState.get(norm);
  if (!act || Date.now() - Number(act.updatedAt || 0) > ACTIVITY_TTL_MS) {
    peerActivityState.delete(norm);
    return { activity: "idle", activityTo: "" };
  }
  return { activity: act.state, activityTo: act.to || "" };
}

function setPeerPresenceRecord({ sanadId, mode = "online", platform = "mobile", ts = Date.now() }) {
  const norm = normalizePeerId(sanadId) || String(sanadId || "").trim();
  if (!norm) return null;
  const key = normalizeTargetKey(norm);
  const validMode = ["online", "offline", "stealth", "invisible"].includes(mode) ? mode : "online";
  const act = getPeerActivitySnapshot(norm);
  const priv = getPrivacyForPeer(norm);
  const effectiveMode = (priv.hideOnlineStatus && validMode === "online") ? "invisible" : validMode;
  const record = {
    sanadId: norm, mode: effectiveMode, activity: act.activity, activityTo: act.activityTo,
    platform: String(platform || "mobile"), lastSeen: priv.hideLastSeen ? null : (Number(ts) || Date.now()),
    updatedAt: new Date(Number(ts) || Date.now()).toISOString()
  };
  store.peerPresence[key] = record;
  return record;
}

function isPeerOnline(peerId) {
  const norm = normalizePeerId(peerId);
  const priv = getPrivacyForPeer(norm);
  if (priv.hideOnlineStatus) return false;
  const set = onlineClients.get(norm);
  if (set && set.size) {
    return Array.from(set).some((e) => e.ws && e.ws.readyState === 1 && e.presence === "online");
  }
  return (Date.now() - (lastActivityMap.get(norm) || 0)) < 60_000;
}

function getClientPresence(sanadId) {
  const norm = normalizePeerId(sanadId);
  const priv = getPrivacyForPeer(norm);
  if (priv.hideOnlineStatus) return "invisible";
  const set = onlineClients.get(norm);
  if (set && set.size) {
    const entries = Array.from(set).filter((e) => e.ws && e.ws.readyState === 1);
    if (entries.some((e) => e.presence === "online")) return "online";
    if (entries.some((e) => e.presence === "stealth")) return "stealth";
    return "invisible";
  }
  return (Date.now() - (lastActivityMap.get(norm) || 0)) < 60_000 ? "online" : "invisible";
}

function getPresenceSnapshotList() {
  const now = Date.now();
  return Object.values(store.peerPresence || {}).map((rec) => {
    const priv = getPrivacyForPeer(rec.sanadId);
    const activeBySocket = isPeerOnline(rec.sanadId);
    const freshPing = now - (rec.lastSeen || 0) < PRESENCE_TTL_MS;
    const effectiveMode = (priv.hideOnlineStatus || rec.mode === "stealth" || rec.mode === "invisible")
      ? "invisible"
      : ((activeBySocket || freshPing) && rec.mode === "online" ? "online" : "offline");
    const act = getPeerActivitySnapshot(rec.sanadId);
    return {
      ...rec,
      mode: effectiveMode,
      online: effectiveMode === "online",
      lampColor: effectiveMode === "online" ? "green" : "gray",
      lastSeen: priv.hideLastSeen ? null : rec.lastSeen,
      activity: effectiveMode === "online" ? act.activity : "idle",
      activityTo: effectiveMode === "online" ? act.activityTo : ""
    };
  });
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

function emitActivityToPeer(from, to, activity = "idle") {
  const sender = normalizePeerId(from);
  const target = String(to || "").trim();
  if (!sender || !target || sender === target) return;
  const state = normalizeActivityState(activity);
  const active = state !== "idle";
  const targets = isGroupOrRoomId(target) ? getGroupOrRoomMembers(target).filter((m) => m !== sender) : [normalizePeerId(target)].filter(Boolean);
  if (!targets.length) return;
  broadcast({
    type: "typing",
    from: sender,
    to: target,
    active,
    activity: state,
    state,
    ts: Date.now()
  }, targets);
}

function findGroupById(targetId) {
  return store.groups.find((g) => g.id === targetId) || null;
}

function findRoomByCode(code) {
  return store.rooms.find((r) => r.code === code) || null;
}

function isSpaceAdmin(space, actorId) {
  if (!space || !actorId) return false;
  const norm = normalizePeerId(actorId);
  if (norm === SUPPORT_LINE) return true;
  if (space.owner && normalizePeerId(space.owner) === norm) return true;
  if (space.host && normalizePeerId(space.host) === norm) return true;
  const admins = Array.isArray(space.admins) ? space.admins.map(normalizePeerId) : [];
  const coHosts = Array.isArray(space.coHosts) ? space.coHosts.map(normalizePeerId) : [];
  return admins.includes(norm) || coHosts.includes(norm);
}

function getGroupOrRoomMembers(targetId) {
  return findGroupById(targetId)?.members || findRoomByCode(targetId)?.members || [];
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

function resolveDisplayName(peerId, ownerCode = "") {
  const norm = normalizePeerId(peerId);
  if (!norm) return "";
  if (norm === SUPPORT_LINE) return "دعم سند المباشر";
  const ownerBook = ownerCode ? store.users[normalizePeerId(ownerCode)]?.addressBook : null;
  if (ownerBook && ownerBook[norm]?.name) return `${ownerBook[norm].name} (${norm})`;
  const c = store.contacts[norm];
  if (c && c.savedInPhonebook !== false && c.name && c.name !== norm) return `${c.name} (${norm})`;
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

function buildAppNotification({ kind, from, to, threadId, title, body, callKind = "", callId = "", ring = false, msgId = "" }) {
  const fromNorm = normalizePeerId(from), toNorm = normalizePeerId(to), displayFromName = resolveDisplayName(fromNorm, toNorm);
  const callLabel = callKind === "video" ? "مكالمة فيديو" : "مكالمة صوتية";
  return {
    id: "notif_" + crypto.randomUUID(), source: "peer", kind, callKind: kind === "call" ? (callKind || "audio") : "",
    callId: kind === "call" ? callId : "", ring: Boolean(ring), from: fromNorm, fromName: displayFromName,
    inContacts: isSavedInContacts(fromNorm, toNorm), to: toNorm, threadId: threadId || fromNorm, msgId,
    title: title || (kind === "call" ? `${callLabel} واردة من ${displayFromName}` : `رسالة من ${displayFromName}`),
    body: body || (kind === "call" ? (ring ? "رنين وارد — رد أو رفض" : callLabel) : "رسالة جديدة"), ts: Date.now()
  };
}

function dispatchMobilePushNotification({ toSanadId, title, body, data = {} }) {
  const norm = normalizePeerId(toSanadId || "");
  const key = normalizeTargetKey(norm || toSanadId || "");
  const tokenEntry = key ? store.pushTokens[key] : null;
  const payload = {
    toSanadId: norm || null,
    pushToken: tokenEntry?.token || null,
    platform: tokenEntry?.platform || "mobile",
    notification: { title: String(title || "سَنَد"), body: String(body || ""), sound: "default" },
    data: { ...data, toSanadId: norm || "" }
  };
  let delivered = false;
  if (process.env.SANAD_PUSH_WEBHOOK_URL && typeof fetch === "function") {
    fetch(process.env.SANAD_PUSH_WEBHOOK_URL, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
    }).then((r) => { if (r.ok) delivered = true; }).catch(() => {});
  }
  return { delivered, hasToken: Boolean(tokenEntry?.token) };
}

async function sendWebPushToPeer(targetId, notif) {
  const norm = normalizePeerId(targetId);
  if (!norm || isGroupOrRoomId(norm)) return { sent: 0, pruned: 0 };
  const subs = Array.isArray(store.pushSubscriptions[norm]) ? store.pushSubscriptions[norm] : [];
  const alive = []; let sent = 0, pruned = 0;
  if (pushEnabled && subs.length) {
    const isCall = notif.kind === "call";
    const payload = JSON.stringify({
      title: notif.title || "منظومة سند",
      body: notif.body || "وصلك تحديث جديد",
      kind: notif.kind || "message",
      callKind: notif.callKind || "",
      callId: notif.callId || "",
      ring: Boolean(notif.ring),
      requireInteraction: isCall,
      from: notif.from || "",
      fromName: notif.fromName || "",
      peer: notif.threadId || notif.from || "",
      threadId: notif.threadId || notif.from || "",
      url: (notif.threadId || notif.from) ? `./?peer=${encodeURIComponent(notif.threadId || notif.from)}` : "./",
      tag: isCall ? `sanad-call-${notif.callId || notif.from || norm}` : `sanad-msg-${notif.threadId || notif.from || "general"}`,
      ts: notif.ts || Date.now()
    });
    for (const sub of subs) {
      if (!sub?.endpoint) continue;
      try {
        await webpush.sendNotification(sub, payload, { TTL: isCall ? 45 : 300, urgency: isCall ? "high" : "normal" });
        alive.push(sub); sent++;
      } catch (err) {
        if ([404, 410].includes(Number(err?.statusCode || 0))) pruned++;
        else alive.push(sub);
      }
    }
    if (alive.length) store.pushSubscriptions[norm] = alive.slice(-10);
    else delete store.pushSubscriptions[norm];
    if (pruned > 0) persistStore();
  }
  if (sent === 0) {
    dispatchMobilePushNotification({
      toSanadId: norm, title: notif.title, body: notif.body,
      data: { kind: notif.kind, callId: notif.callId || "", from: notif.from || "" }
    });
  }
  return { sent, pruned };
}

function deliverNotificationToPeer(targetId, notif, { skipPushIfOnline = false } = {}) {
  const norm = normalizePeerId(targetId);
  if (!norm || isGroupOrRoomId(norm)) return false;
  const delivered = broadcast({ type: "app_notification", notification: notif }, [norm]) > 0;
  if (!delivered) {
    store.offlineNotifications[norm] = store.offlineNotifications[norm] || [];
    store.offlineNotifications[norm].push(notif);
    store.offlineNotifications[norm] = store.offlineNotifications[norm].slice(-100);
    persistStore();
  }
  if (skipPushIfOnline && delivered && notif.kind !== "call") return delivered;
  if (notif.kind === "call" && notif.callId) {
    const dedupKey = `${norm}:${notif.callId}`;
    if (Date.now() - (recentCallPushDedup.get(dedupKey) || 0) < 8000) return delivered;
    recentCallPushDedup.set(dedupKey, Date.now());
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

function queueIceCandidate(callId, to, candidate) {
  if (!callId || !to || !candidate) return;
  const key = `${callId}:${normalizePeerId(to)}`;
  const list = pendingIceByCall.get(key) || [];
  list.push(candidate);
  pendingIceByCall.set(key, list.slice(-80));
  const t = setTimeout(() => {
    const cur = pendingIceByCall.get(key);
    if (cur && cur.length === list.length) pendingIceByCall.delete(key);
  }, CALL_RING_TIMEOUT_MS + 15000);
  t.unref?.();
}

function flushIceCandidates(callId, peerId, targetIds) {
  const key = `${callId}:${normalizePeerId(peerId)}`;
  const list = pendingIceByCall.get(key);
  if (!list || !list.length) return;
  pendingIceByCall.delete(key);
  const targets = Array.isArray(targetIds) ? targetIds.map(normalizePeerId).filter(Boolean) : [];
  if (!targets.length) return;
  for (const candidate of list) {
    broadcast({ type: "call_signal", signal: { action: "candidate", callId, from: peerId, to: targets[0], candidate } }, targets);
  }
}

function queueCallSignalForPeer(targetId, sig) {
  const norm = normalizePeerId(targetId);
  if (!norm) return;
  const item = { ...sig, id: sig.id || ("sig_" + crypto.randomUUID()), ts: sig.ts || Date.now() };
  const list = pendingCallSignals.get(norm) || [];
  list.push(item);
  pendingCallSignals.set(norm, list.slice(-30));
  const t = setTimeout(() => {
    const cur = pendingCallSignals.get(norm) || [];
    const next = cur.filter((x) => x.id !== item.id);
    if (next.length) pendingCallSignals.set(norm, next);
    else pendingCallSignals.delete(norm);
  }, CALL_RING_TIMEOUT_MS);
  t.unref?.();
}

function applyCallLifecycle(sig) {
  const callId = String(sig.callId || `call_${sig.from}_${sig.to}`);
  const callKind = (sig.callKind || sig.kind) === "video" ? "video" : "audio";

  if (sig.action === "offer" || sig.action === "start" || sig.action === "group_join") {
    clearCallSession(callId);
    const ringTimer = setTimeout(() => {
      const cur = activeCalls.get(callId);
      if (!cur || !["ringing", "ringing_confirmed", "queued"].includes(cur.state)) return;
      activeCalls.delete(callId);
      pendingCallSignals.delete(sig.to);
      pendingIceByCall.delete(`${callId}:${sig.from}`);
      pendingIceByCall.delete(`${callId}:${sig.to}`);
      if (!cur.logged) {
        cur.logged = true;
        appendCallLog({ callId, from: sig.from, to: sig.to, direction: "outgoing", kind: callKind, status: "missed" });
      }
      broadcast({ type: "call_signal", signal: { action: "timeout", callId, from: sig.to, to: sig.from, status: "missed" } }, [sig.from]);
    }, CALL_RING_TIMEOUT_MS);
    ringTimer.unref?.();
    activeCalls.set(callId, { callId, from: sig.from, to: sig.to, callKind, state: "ringing", startedAt: Date.now(), ringTimer, logged: false });
    return;
  }

  if (sig.action === "ringing_ack" || sig.action === "call_ack") {
    const s = activeCalls.get(callId);
    if (s && s.state !== "connected") s.state = "ringing_confirmed";
    return;
  }

  if (sig.action === "answer" || sig.action === "accept") {
    const s = activeCalls.get(callId);
    if (s) { clearTimeout(s.ringTimer); s.state = "connected"; s.answeredAt = s.answeredAt || Date.now(); }
    pendingCallSignals.delete(sig.from);
    pendingCallSignals.delete(sig.to);
    flushIceCandidates(callId, sig.from, [sig.to]);
    flushIceCandidates(callId, sig.to, [sig.from]);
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
        callId, from: s.from, to: s.to, direction: "outgoing", kind: s.callKind || callKind,
        status: sig.action === "reject" ? "rejected" : (sig.action === "timeout" ? "missed" : "ended"),
        durationSec
      });
    }
    sig.durationSec = durationSec;
  }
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
  for (const [k, ch] of Object.entries(store.vaultChallenges || {})) {
    if (!ch || Number(ch.expiresAt || 0) <= now) { delete store.vaultChallenges[k]; changed = true; }
  }
  for (const [k, bucket] of rateBuckets.entries()) {
    if (!bucket || now > bucket.resetAt + 60_000) rateBuckets.delete(k);
  }
  for (const [k, arr] of recentSpamTracker.entries()) {
    const filtered = (arr || []).filter((t) => now - t < 15_000);
    if (!filtered.length) recentSpamTracker.delete(k);
    else recentSpamTracker.set(k, filtered);
  }
  for (const [k, ts] of recentCallPushDedup.entries()) {
    if (now - ts > 60_000) recentCallPushDedup.delete(k);
  }
  for (const [peerId, act] of peerActivityState.entries()) {
    if (!act || now - Number(act.updatedAt || 0) > ACTIVITY_TTL_MS) {
      peerActivityState.delete(peerId);
      if (act?.to) emitActivityToPeer(peerId, act.to, "idle");
    }
  }
  if (changed) persistStore();
}

function isCodeUsed(code) {
  const norm = normalizePeerId(code);
  if (!norm || reservedCodes.has(norm) || issuedNumbersSet.has(norm) || norm === SUPPORT_LINE || LEGACY_SUPPORT_LINES.has(norm)) return true;
  if (store.users[norm] || store.contacts[norm]) return true;
  for (const u of Object.values(store.users || {})) {
    if (Array.isArray(u?.numbers) && u.numbers.some((n) => normalizePeerId(n?.code) === norm)) return true;
  }
  for (const c of Object.values(store.cards || {})) {
    if (c && normalizePeerId(c.sanadNumber) === norm) return true;
  }
  return false;
}

function generateUnique88Number(planId = "vip10") {
  const prefix = PLAN_PREFIX[planId] || PLAN_PREFIX.base1;
  const tailLen = 4;
  for (let attempt = 0; attempt < 500; attempt += 1) {
    let tail = "";
    for (let i = 0; i < tailLen; i += 1) {
      tail += String(crypto.randomInt(0, 10));
    }
    const candidate = `${prefix}${tail}`;
    if (!isCodeUsed(candidate)) {
      reserveCodeWithTtl(candidate);
      return candidate;
    }
  }
  throw new Error("NO_UNIQUE_88_AVAILABLE");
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
    if (/^88\d{6}$/.test(code) && !isCodeUsed(code)) { reserveCodeWithTtl(code); return { code, plan }; }
  }
  for (let n = 100000; n <= 999999; n++) {
    const code = `88${n}`;
    if (!isCodeUsed(code)) { reserveCodeWithTtl(code); return { code, plan }; }
  }
  throw new Error("number_pool_exhausted");
}

function registerIdentityForAccount({ accountKey, sanadCode, setActive = true }) {
  const cleanAccount = normalizeTargetKey(accountKey);
  const cleanCode = normalizePeerId(sanadCode) || String(sanadCode || "").trim();
  if (!cleanAccount || !cleanCode) return null;
  const current = store.userIdentities[cleanAccount] || { activeCode: null, codes: [] };
  if (!current.codes.includes(cleanCode)) current.codes.push(cleanCode);
  if (setActive || !current.activeCode) current.activeCode = cleanCode;
  store.userIdentities[cleanAccount] = current;
  return current;
}

function syncContactEverywhere(rawContact, { attachToGroupId = "", attachToRoomCode = "" } = {}) {
  const code = normalizePeerId(rawContact.code || rawContact.sanadCode);
  if (!code || isGroupOrRoomId(code)) return null;
  issuedNumbersSet.add(code);
  const prev = store.contacts[code] || {};
  const isSupport = code === SUPPORT_LINE;
  const contact = {
    code,
    sanadCode: code,
    name: isSupport ? "دعم سند المباشر" : String(rawContact.name || prev.name || code).trim().slice(0, 120),
    email: String(rawContact.email ?? prev.email ?? "").trim().slice(0, 160),
    phone: String(rawContact.phone ?? prev.phone ?? "").trim().slice(0, 40),
    tier: String(rawContact.tier ?? prev.tier ?? "TIER_1").slice(0, 32),
    countryCode: String(rawContact.countryCode ?? prev.countryCode ?? "YE").slice(0, 8),
    status: rawContact.status === "suspended" ? "suspended" : "active",
    verification: isSupport
      ? { verified: true, level: "kyc_admin", method: "system", verifiedAt: prev.verification?.verifiedAt || new Date().toISOString(), needsReverification: false }
      : normalizeVerification(rawContact.verification ?? prev.verification, false),
    plan: String(rawContact.plan ?? prev.plan ?? "Sanad").slice(0, 60),
    planPrice: String(rawContact.planPrice ?? prev.planPrice ?? "").slice(0, 20),
    savedInPhonebook: rawContact.savedInPhonebook !== undefined ? Boolean(rawContact.savedInPhonebook) : true,
    createdAt: prev.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  store.contacts[code] = contact;
  if (contact.email) registerIdentityForAccount({ accountKey: contact.email, sanadCode: code, setActive: false });
  if (contact.phone) registerIdentityForAccount({ accountKey: contact.phone, sanadCode: code, setActive: false });
  if (attachToGroupId) {
    const grp = findGroupById(attachToGroupId);
    if (grp && !grp.members.includes(code)) grp.members.push(code);
  }
  if (attachToRoomCode) {
    const room = findRoomByCode(attachToRoomCode);
    if (room) {
      room.members = Array.isArray(room.members) ? room.members : [];
      if (!room.members.includes(code)) room.members.push(code);
    }
  }
  return contact;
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

function getLocalRadioTrackPaths() {
  const dirs = [
    RADIO_TRACKS_DIR,
    RADIO_DIR,
    path.join(RADIO_DIR, "jukebox"),
    path.join(RADIO_DIR, "jubilee"),
    path.join(PUBLIC_DIR, "jukebox"),
    path.join(PUBLIC_DIR, "jubilee")
  ];
  const seen = new Set(), list = [];
  for (const dir of dirs) {
    if (!fs.existsSync(dir)) continue;
    let files = [];
    try {
      files = fs.readdirSync(dir)
        .filter((f) => /\.(mp3|ogg|aac|m4a|wav)$/i.test(f))
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    } catch (_) { continue; }
    for (const f of files) {
      const full = path.join(dir, f);
      if (!seen.has(full)) { seen.add(full); list.push(full); }
    }
  }
  return list;
}

function readRadioFrequencies() {
  const freqPath = path.join(CLIENT_RADIO_DIR, "sanad-radio-frequencies.json");
  if (!fs.existsSync(freqPath)) return [];
  try { const data = JSON.parse(fs.readFileSync(freqPath, "utf8")); return Array.isArray(data) ? data : (data?.frequencies || []); } catch (_) { return []; }
}

function readRadioCatalog() {
  const audioFiles = getLocalRadioTrackPaths().map((full, idx) => {
    const f = path.basename(full);
    return { id: `track-${idx + 1}`, fileName: f, url: `/radio/${encodeURIComponent(f)}` };
  });
  const liveChannels = Object.values(RADIO_LIVE_META).map((ch) => ({
    id: ch.id, name: ch.name, freq: ch.freq, cat: ch.cat, isLive: true, streamMode: ch.streamMode, url: ch.url
  }));
  const activeStation = store.radioState?.activeStation === "sanad" ? "sanad" : "quran";
  return {
    live: store.radioState?.live !== false,
    activeStation,
    activeIndex: activeStation === "sanad" ? 1 : 0,
    updatedAt: store.radioState?.updatedAt || null,
    hideLocalTrackNames: true,
    stations: liveChannels,
    tracks: liveChannels,
    localFallbackCount: audioFiles.length
  };
}

function isValidHttpUrl(raw) {
  try {
    const u = new URL(String(raw || "").trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (
      ["localhost", "127.0.0.1", "::1", "0.0.0.0"].includes(host) ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.)/.test(host)
    ) return false;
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
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL || process.env.MAIL_FROM || "Sanad <no-reply@sanad.local>",
        to: [email], subject, text
      }),
      signal: controller.signal
    });
    clearTimeout(timer);
    return { sent: resp.ok };
  } catch (_) { return { sent: false }; }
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
  const msgId = String(body.id || body.messageId || "m_" + crypto.randomUUID());
  const existing = messagesById.get(msgId);
  if (existing) return { message: existing, deduped: true, delivered: true };

  const from = normalizePeerId(body.from || body.senderId || "");
  const to = normalizePeerId(body.to || body.recipientPhone || body.toNumber || body.threadId || "");
  if (!from || !to) return { ok: false, error: "invalid_parties" };

  const isGroup = isGroupOrRoomId(to);
  if (!isGroup && isPeerBlocked(from, to)) {
    return { ok: false, error: "blocked_by_peer" };
  }
  if (!isGroup) {
    const targetPrivacy = getPrivacyForPeer(to);
    if (targetPrivacy.allowMessagesFrom === "nobody" && from !== SUPPORT_LINE) {
      return { ok: false, error: "messages_disabled_by_peer" };
    }
    if (targetPrivacy.allowMessagesFrom === "contacts" && !isSavedInContacts(from, to) && from !== SUPPORT_LINE) {
      return { ok: false, error: "contacts_only_messaging" };
    }
  }

  markPeerActivity(from);
  const prevAct = peerActivityState.get(from);
  peerActivityState.delete(from);
  if (prevAct?.to) emitActivityToPeer(from, prevAct.to, "idle");
  setPeerPresenceRecord({ sanadId: from, mode: "online", platform: "mobile", ts: Date.now() });
  if (isSpamBurst(from, to)) return { ok: false, error: "anti_spam_throttled" };

  let resolvedAudioUrl = String(body.audioUrl || "").trim();
  if (!resolvedAudioUrl && body.audioDataUrl) {
    const saved = saveBase64Audio(body.audioDataUrl, body.mediaName || "voice.m4a");
    if (saved) resolvedAudioUrl = `/api/uploads/audio/${encodeURIComponent(saved.fileName)}`;
  }

  const normalizedAttachments = Array.isArray(body.attachments)
    ? body.attachments.slice(0, MAX_BATCH_ATTACHMENTS).map((att, idx) => ({
        id: String(att?.id || `${msgId}_att_${idx}`),
        kind: String(att?.kind || "image"),
        name: String(att?.name || att?.fileName || `attachment_${idx + 1}`),
        url: String(att?.url || ""),
        mimeType: String(att?.mimeType || ""),
        size: Number(att?.size || 0),
        sha256: String(att?.sha256 || ""),
        fullQuality: true
      })).filter((att) => att.url)
    : [];

  const firstAtt = normalizedAttachments[0] || null;
  const resolvedMediaUrl = String(body.mediaUrl || body.attachmentDataUrl || firstAtt?.url || "");
  const resolvedMediaName = String(body.mediaName || body.attachmentName || firstAtt?.name || "").slice(0, 260);
  const resolvedMediaType = String(body.mediaType || firstAtt?.mimeType || "");
  const resolvedMediaSize = Number(body.mediaSize || firstAtt?.size || 0);

  const hasContent = Boolean(
    String(body.text || "").trim() || resolvedAudioUrl || resolvedMediaUrl ||
    normalizedAttachments.length > 0 || (body.enc && typeof body.enc === "object")
  );
  if (!hasContent) return { ok: false, error: "empty_message" };

  const scope = classifyThreadScope(to, body.scope);
  if (isGroup) {
    const ch = findGroupById(to);
    const room = findRoomByCode(to);
    if (ch && (ch.kind === "channel" || ch.settings?.onlyAdminsPost)) {
      if (!isSpaceAdmin(ch, from)) return { ok: false, error: "channel_read_only" };
    }
    if (ch?.settings?.locked && !isSpaceAdmin(ch, from)) return { ok: false, error: "space_locked" };
    if (room?.settings?.locked && !isSpaceAdmin(room, from) && !room.members?.includes(from)) {
      return { ok: false, error: "room_locked" };
    }
    const members = getGroupOrRoomMembers(to);
    if (!members.includes(from) && from !== SUPPORT_LINE) {
      if (ch && !ch.settings?.approveMembers) ch.members.push(from);
      else if (room && !room.settings?.locked) { room.members = room.members || []; room.members.push(from); }
    }
  }

  const ttlSec = Math.max(0, Math.min(Number(body.ttlSec || 0), 90 * 24 * 3600));
  const ts = Number(body.ts || Date.now());
  const msg = {
    id: msgId, threadId: isGroup ? to : normalizePeerId(body.threadId || to), scope,
    from, senderId: from, sender: String(body.senderName || resolveDisplayName(from, to)),
    fromName: resolveDisplayName(from, to), inContacts: isSavedInContacts(from, to), to, recipientPhone: to,
    kind: String(body.kind || (resolvedAudioUrl ? "audio" : (resolvedMediaUrl || normalizedAttachments.length) ? "media" : "text")),
    text: String(body.text || "").slice(0, 8000), enc: body.enc && typeof body.enc === "object" ? body.enc : null,
    encrypted: Boolean(body.encrypted || body.enc), edited: Boolean(body.edited),
    reactions: body.reactions && typeof body.reactions === "object" ? body.reactions : {},
    replyTo: body.replyTo ? { id: String(body.replyTo.id || ""), text: String(body.replyTo.text || "").slice(0, 300), from: normalizePeerId(body.replyTo.from || "") } : null,
    audioUrl: resolvedAudioUrl, audioDur: String(body.audioDur || ""),
    mediaName: resolvedMediaName, mediaUrl: resolvedMediaUrl, mediaType: resolvedMediaType, mediaSize: resolvedMediaSize,
    fullQuality: true, attachments: normalizedAttachments,
    folderEntries: Array.isArray(body.folderEntries) ? body.folderEntries.slice(0, 200) : [],
    viewOnce: Boolean(body.viewOnce || body.oneTime), openedOnce: Boolean(body.openedOnce), silent: Boolean(body.silent),
    status: "✓", deliveryStatus: "sent", peerDelivered: false, peerRead: false,
    ttlSec, expiresAt: ttlSec > 0 ? Number(body.expiresAt || ts + ttlSec * 1000) : 0,
    ts, time: body.time || new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  };

  store.messages.push(msg);
  messagesById.set(msg.id, msg);
  if (store.messages.length > MAX_STORED_MESSAGES) {
    const evicted = store.messages.splice(0, store.messages.length - MAX_STORED_MESSAGES);
    for (const old of evicted) { if (old?.id) messagesById.delete(old.id); }
  }

  const notifBody = msg.kind === "audio"
    ? "رسالة صوتية"
    : (msg.viewOnce ? "رسالة لمرة واحدة" : (msg.text || (normalizedAttachments.length > 1 ? `${normalizedAttachments.length} صور/مرفقات` : (msg.mediaName || "مرفق"))));

  let delivered = false;
  if (isGroup) {
    const recipients = getGroupOrRoomMembers(to).filter((m) => m !== from && !isPeerBlocked(from, m));
    delivered = broadcast({ type: "new_message", message: msg }, recipients) > 0;
    if (!msg.silent) {
      for (const r of recipients) {
        deliverNotificationToPeer(r, buildAppNotification({
          kind: "message", from, to: r, threadId: to,
          title: `${resolveDisplayName(from, r)} (${to})`, body: notifBody, msgId: msg.id
        }), { skipPushIfOnline: true });
      }
    }
  } else {
    delivered = broadcast({ type: "new_message", message: msg }, [to]) > 0;
    if (!delivered) queueOfflineMessage(to, msg);
    if (!msg.silent) {
      deliverNotificationToPeer(to, buildAppNotification({
        kind: "message", from, to, threadId: from, body: notifBody, msgId: msg.id
      }), { skipPushIfOnline: true });
    }
  }
  if (delivered) {
    msg.status = "✓✓"; msg.deliveryStatus = "delivered"; msg.peerDelivered = true;
    broadcast({
      type: "message_ack", id: msg.id, to, scope, delivered: true,
      peerDelivered: true, status: "✓✓", deliveryStatus: "delivered"
    }, [from]);
  }
  persistStore();

  if (senderWs && senderWs.readyState === 1) {
    try {
      senderWs.send(JSON.stringify({
        type: "message_ack", id: msg.id, to, scope, delivered,
        peerDelivered: Boolean(msg.peerDelivered), status: msg.status, deliveryStatus: msg.deliveryStatus
      }));
    } catch (_) {}
  }
  return { message: msg, deduped: false, delivered };
}

function buildAdminAnalytics() {
  const contactsArr = Object.values(store.contacts || {});
  const onlineList = [];
  for (const [sanadId, set] of onlineClients.entries()) {
    const active = Array.from(set).filter((e) => e.ws && e.ws.readyState === 1);
    if (!active.length) continue;
    const c = store.contacts[sanadId];
    const act = getPeerActivitySnapshot(sanadId);
    onlineList.push({
      sanadId, name: c?.name || sanadId, tier: c?.tier || "GUEST",
      presence: getClientPresence(sanadId), activity: act.activity, activityTo: act.activityTo, connections: active.length
    });
  }
  const byTier = {}, byCountry = {};
  let activeAccounts = 0, suspendedAccounts = 0, verifiedAccounts = 0;
  for (const c of contactsArr) {
    byTier[c.tier || "TIER_1"] = (byTier[c.tier || "TIER_1"] || 0) + 1;
    byCountry[c.countryCode || "YE"] = (byCountry[c.countryCode || "YE"] || 0) + 1;
    if (c.status === "suspended") suspendedAccounts++; else activeAccounts++;
    if (c.verification?.verified) verifiedAccounts++;
  }
  const iconInfo = resolveIconFile();
  return {
    generatedAt: new Date().toISOString(),
    summary: {
      totalClients: contactsArr.length, activeClients: activeAccounts, suspendedClients: suspendedAccounts,
      verifiedClients: verifiedAccounts, unverifiedClients: contactsArr.length - verifiedAccounts,
      onlineNowCount: onlineList.length, totalMessages: store.messages.length,
      scheduledMessagesCount: store.scheduledMessages.length, meshBeaconsCount: store.meshBeacons.length,
      activeCallsCount: activeCalls.size, webhookEventsCount: store.webhookEvents.length
    },
    breakdown: { byTier, byCountry },
    icon: { active: Boolean(iconInfo || iconAssetsMod), url: "/icon-192.png" },
    rtc: buildIceServersConfig(),
    radio: readRadioCatalog(),
    onlineClients: onlineList,
    presence: getPresenceSnapshotList(),
    clients: contactsArr,
    recentMessages: store.messages.slice(-100),
    webhookEvents: store.webhookEvents.slice(0, 50),
    auditLogs: store.adminAuditLogs.slice(0, 50),
    preferences: store.preferences
  };
}

function buildCsvReport(analytics) {
  const rows = [["code", "name", "phone", "email", "tier", "countryCode", "status", "verified", "verificationLevel", "updatedAt"]];
  for (const c of analytics.clients || []) {
    rows.push([
      c.code || "", c.name || "", c.phone || "", c.email || "", c.tier || "", c.countryCode || "",
      c.status || "active", c.verification?.verified ? "true" : "false", c.verification?.level || "none", c.updatedAt || ""
    ]);
  }
  return rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
}

function parseMultipartFiles(req) {
  return new Promise((resolve, reject) => {
    const ct = String(req.headers["content-type"] || "");
    const m = ct.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
    if (!m) return reject(new Error("invalid_multipart_boundary"));
    const boundary = Buffer.from(`--${m[1] || m[2]}`);
    const chunks = [];
    let total = 0, settled = false;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      try { req.destroy(); } catch (_) {}
      reject(err);
    };

    req.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > MAX_UPLOAD_BYTES * MAX_BATCH_ATTACHMENTS + 4 * 1024 * 1024) return fail(new Error("file_too_large"));
      chunks.push(chunk);
    });
    req.on("error", (e) => fail(e));
    req.on("end", () => {
      if (settled) return;
      settled = true;
      const buf = Buffer.concat(chunks), fields = {}, files = [];
      let pos = buf.indexOf(boundary);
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
        const nameMatch = rawHeaders.match(/name="([^"]+)"/i);
        const fileMatch = rawHeaders.match(/filename="([^"]*)"/i);
        const typeMatch = rawHeaders.match(/Content-Type:\s*([^\r\n]+)/i);
        const fieldName = nameMatch ? nameMatch[1] : "";
        if (fileMatch && fileMatch[1]) {
          files.push({ fieldName, fileName: fileMatch[1], mimeType: typeMatch ? typeMatch[1].trim() : "", buffer: partBody });
        } else if (fieldName) {
          fields[fieldName] = partBody.toString("utf8");
        }
        pos = nextBoundary;
      }
      resolve({ fields, files, file: files[0] || null });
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
app.use((err, _req, res, next) => {
  if (err && err.type === "entity.parse.failed") return res.status(400).json({ ok: false, error: "invalid_json" });
  next(err);
});

app.use((req, res, next) => {
  res.setHeader("X-Request-Id", crypto.randomBytes(6).toString("hex"));
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("X-DNS-Prefetch-Control", "off");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Vary", "X-Sanad-Network, Accept-Encoding");
  if (
    req.path === "/sw.js" ||
    req.path === "/manifest.webmanifest" ||
    req.path === "/sanad-hotfix.js" ||
    req.path === "/sanad-runtime-fix.js" ||
    req.path === "/sanad-audio-engine.js" ||
    req.path === "/sanad-client-shell.html" ||
    req.path === "/index.html"
  ) {
    res.setHeader("Cache-Control", "no-store, must-revalidate");
  }
  next();
});

function serveIndex(res) {
  const indexPath = resolveIndexHtmlFile();
  if (!indexPath) return false;
  res.setHeader("Cache-Control", "no-store, must-revalidate");
  res.type("html").sendFile(indexPath);
  return true;
}

function serveShell(res) {
  const shellPath = resolveShellFile();
  if (!shellPath) return false;
  res.setHeader("Cache-Control", "no-store, must-revalidate");
  res.type("html").sendFile(shellPath);
  return true;
}

app.get(["/index.html", "/"], (_req, res, next) => {
  if (serveIndex(res)) return;
  if (serveShell(res)) return;
  return next();
});
app.get(["/sanad-client-shell.html", "/shell"], (_req, res, next) => {
  if (!serveShell(res)) return next();
});

function serveIconRoute(req, res) {
  if (iconAssetsMod && typeof iconAssetsMod.getIconAssetForRoute === "function") {
    const asset = iconAssetsMod.getIconAssetForRoute(req.path);
    if (asset && asset.buffer) {
      res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
      if (asset.etag) res.setHeader("ETag", asset.etag);
      res.setHeader("Content-Type", asset.mimeType || "image/png");
      res.send(asset.buffer);
      return true;
    }
  }
  const iconInfo = resolveIconFile();
  if (!iconInfo) return false;
  res.setHeader("Cache-Control", "public, max-age=60, must-revalidate");
  res.type(iconInfo.mime);
  const stream = fs.createReadStream(iconInfo.filePath);
  stream.on("error", () => { if (!res.headersSent) res.status(500).end(); });
  stream.pipe(res);
  return true;
}

for (const iconPath of ["/icon.png", "/icon-192.png", "/icon-512.png", "/icon.svg", "/sanad-icon.png", "/sanad-icon.svg", "/apple-touch-icon.png"]) {
  app.get(iconPath, (req, res, next) => {
    if (!serveIconRoute(req, res)) return next();
  });
}

function handleManifest(_req, res) {
  const customManifest = path.join(PUBLIC_DIR, "manifest.json");
  const webManifest = path.join(PUBLIC_DIR, "manifest.webmanifest");
  if (fs.existsSync(webManifest)) return res.type("application/manifest+json").sendFile(webManifest);
  if (fs.existsSync(customManifest)) return res.type("application/manifest+json").sendFile(customManifest);
  res.type("application/manifest+json").json({
    name: "Sanad — منظومة الاتصال الرقمية",
    short_name: "Sanad",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#071118",
    theme_color: "#0b1b26",
    lang: "ar",
    dir: "rtl",
    icons: [
      { src: "/icon-192.png?v=20261229", sizes: "192x192", type: "image/png", purpose: "any maskable" },
      { src: "/icon-512.png?v=20261229", sizes: "512x512", type: "image/png", purpose: "any maskable" },
      { src: "/icon.svg?v=20261229", sizes: "any", type: "image/svg+xml", purpose: "any" }
    ]
  });
}
app.get("/manifest.json", handleManifest);
app.get("/manifest.webmanifest", handleManifest);

app.get("/share", (req, res) => {
  const code = normalizePeerId(req.query?.code || req.query?.peer || SUPPORT_LINE);
  const baseUrl = `${req.protocol}://${req.get("host")}`;
  const inviteUrl = `${baseUrl}/?peer=${encodeURIComponent(code)}`;
  res.type("html").send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>دعوة سَنَد — ${code}</title></head><body style="font-family:sans-serif;background:#071118;color:#f8fafc;display:grid;place-items:center;min-height:100vh;margin:0;padding:16px;"><div style="max-width:420px;width:100%;background:#112031;border:1px solid #38bdf8;border-radius:18px;padding:24px;text-align:center;"><h2>منظومة سَنَد</h2><p>رقم الاتصال: <strong>${code}</strong></p><a href="${inviteUrl}" style="display:inline-block;margin-top:12px;background:#22c55e;color:#fff;text-decoration:none;padding:12px 20px;border-radius:12px;font-weight:700;">فتح المحادثة في سَنَد</a></div></body></html>`);
});

/* External Route Modules */
app.use(async (req, res, next) => {
  const sendJson = (status, payload) => { if (!res.headersSent) res.status(status).json(payload); };
  try {
    if (handleVoiceCallsApi && req.path.startsWith("/api/client/calls")) {
      const handled = await handleVoiceCallsApi({ pathname: req.path, method: req.method, query: req.query, body: req.body, headers: req.headers, sendJson });
      if (handled !== false) return;
    }
    if (handleClientApi && (req.path.startsWith("/api/client/") || req.path.startsWith("/api/session/"))) {
      const handled = await handleClientApi({ req, pathname: req.path, method: req.method, query: req.query, body: req.body, sendJson });
      if (handled !== false) return;
    }
  } catch (err) {
    console.error("External route module error:", err?.message || err);
  }
  next();
});

if (fs.existsSync(PUBLIC_DIR)) app.use(express.static(PUBLIC_DIR, { maxAge: "1h", etag: true, index: false }));

app.get(["/api/uploads/audio/:fileName", "/uploads/audio/:fileName"], (req, res) => {
  const cleanName = path.basename(String(req.params.fileName || ""));
  return streamAudioFileWithRange(path.join(AUDIO_UPLOAD_DIR, cleanName), req, res);
});
app.head(["/api/uploads/audio/:fileName", "/uploads/audio/:fileName"], (req, res) => {
  const cleanName = path.basename(String(req.params.fileName || ""));
  return streamAudioFileWithRange(path.join(AUDIO_UPLOAD_DIR, cleanName), req, res);
});

app.use("/uploads", express.static(UPLOADS_DIR, { maxAge: "7d", etag: true, acceptRanges: true }));

/* Version & Session Compatibility */
app.get("/api/version", (_req, res) => {
  res.json({ ok: true, version: APP_BUILD_VERSION, swCacheVersion: "sanad-sw-v14", pushEnabled, uptimeSec: Math.floor((Date.now() - startedAt) / 1000) });
});

app.get("/api/client/session", (req, res) => {
  const authHeader = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
  const tokenData = verifySessionToken(authHeader);
  const sanadId = normalizePeerId(tokenData?.sub || req.query?.sanadId || req.headers["x-sanad-id"] || "");
  if (!sanadId || !tokenData || normalizePeerId(tokenData.sub) !== sanadId) {
    return res.status(401).json({ ok: false, authenticated: false, error: "session_invalid" });
  }
  const contact = store.contacts[sanadId] || null;
  res.json({ ok: true, authenticated: true, sanadId, level: tokenData.lvl, expiresAt: tokenData.exp, contact });
});

/* Camera + PIN Vault Security Endpoints */
app.post("/api/security/vault/challenge", requireVerifiedClient({ minLevel: "otp" }), rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "vault_chal" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const purpose = String(req.body?.purpose || "unlock_secret").slice(0, 40);
  const authMode = ["camera_face", "pin", "hybrid_camera_pin"].includes(req.body?.authMode) ? req.body.authMode : "hybrid_camera_pin";
  const challengeId = `ch_${crypto.randomBytes(12).toString("hex")}`;
  const nonce = crypto.randomBytes(16).toString("hex");
  const expiresAt = Date.now() + 120_000;
  store.vaultChallenges[challengeId] = {
    challengeId, sanadId: actor, purpose, authMode, nonce,
    attempts: 0, maxAttempts: 5, expiresAt, createdAt: new Date().toISOString()
  };
  persistStore();
  res.json({ ok: true, challengeId, nonce, authMode, purpose, expiresAt, ttlSec: 120 });
});

app.post("/api/security/vault/verify", requireVerifiedClient({ minLevel: "otp" }), rateLimit({ windowMs: 60_000, max: 40, keyPrefix: "vault_ver" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const challengeId = String(req.body?.challengeId || "").trim();
  const ch = store.vaultChallenges[challengeId];
  if (!ch || ch.sanadId !== actor) return res.status(404).json({ ok: false, error: "challenge_not_found" });
  if (Date.now() > Number(ch.expiresAt || 0)) {
    delete store.vaultChallenges[challengeId];
    persistStore();
    return res.status(410).json({ ok: false, error: "challenge_expired" });
  }
  ch.attempts = (ch.attempts || 0) + 1;

  const pinHash = String(req.body?.pinHash || "").trim();
  const cameraFrameHash = String(req.body?.cameraFrameHash || req.body?.biometricHash || "").trim();
  const livenessScore = Number(req.body?.livenessScore ?? 0);
  const cameraVerified = Boolean(cameraFrameHash && cameraFrameHash.length >= 16 && livenessScore >= 0.5);
  const pinVerified = Boolean(pinHash && pinHash.length >= 16);

  const ok = ch.authMode === "pin" ? pinVerified : (ch.authMode === "camera_face" ? cameraVerified : (pinVerified || cameraVerified));
  if (!ok) {
    const locked = ch.attempts >= ch.maxAttempts;
    if (locked) {
      store.privacySettings[actor] = { ...(store.privacySettings[actor] || {}), lockedUntil: Date.now() + 300_000 };
      delete store.vaultChallenges[challengeId];
    }
    appendVaultAudit(actor, { type: "unlock_failed", challengeId, authMode: ch.authMode, attempts: ch.attempts, locked });
    persistStore();
    broadcast({ type: "security_vault_alert", sanadId: actor, event: locked ? "vault_locked" : "unlock_failed", at: Date.now() }, [actor]);
    return res.status(locked ? 423 : 401).json({ ok: false, error: locked ? "vault_locked_temporarily" : "vault_auth_failed", attemptsLeft: Math.max(0, ch.maxAttempts - ch.attempts) });
  }

  delete store.vaultChallenges[challengeId];
  const vaultGrantToken = issueSessionToken(actor, "card");
  appendVaultAudit(actor, { type: "unlock_success", authMode: ch.authMode, cameraVerified, pinVerified });
  persistStore();
  res.json({ ok: true, granted: true, vaultGrantToken, cameraVerified, pinVerified, verifiedAt: Date.now() });
});

app.post("/api/security/camera-auth/event", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const event = String(req.body?.event || "camera_scan").slice(0, 50);
  const success = Boolean(req.body?.success);
  const reason = String(req.body?.reason || "").slice(0, 120);
  appendVaultAudit(actor, { type: "camera_event", event, success, reason });
  persistStore();
  if (!success) {
    broadcast({ type: "security_vault_alert", sanadId: actor, event: "camera_auth_failed", reason, at: Date.now() }, [actor]);
  }
  res.json({ ok: true, recorded: true });
});

app.get("/api/security/vault/audit", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  res.json({ ok: true, sanadId: actor, logs: (store.vaultAuditLogs[actor] || []).slice(0, 50) });
});

/* Auto Data Transfer (Chunked Resumable + Delta Manifest) */
app.get("/api/sync/manifest", (req, res) => {
  pruneExpiredMessages();
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  if (!sanadId) return res.status(400).json({ ok: false, error: "missing_sanadId" });
  const memberGroupIds = new Set([...store.groups.filter((g) => g.members?.includes(sanadId)).map((g) => g.id), ...store.rooms.filter((r) => r.members?.includes(sanadId)).map((r) => r.code)]);
  const msgs = store.messages.filter((m) => isGroupOrRoomId(m.to) ? (memberGroupIds.has(m.to) || m.from === sanadId) : (m.from === sanadId || m.to === sanadId));
  const latestTs = msgs.length ? Math.max(...msgs.map((m) => Number(m.ts || 0))) : 0;
  const digest = crypto.createHash("sha256").update(`${msgs.length}:${latestTs}:${Object.keys(store.contacts).length}`).digest("hex").slice(0, 16);
  res.json({
    ok: true, sanadId, messagesCount: msgs.length, latestTs, digest,
    offlinePending: (store.offlineInbox[sanadId] || []).length,
    notificationsPending: (store.offlineNotifications[sanadId] || []).length
  });
});

app.post("/api/sync/transfer/plan", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const fileName = String(req.body?.fileName || "transfer.bin").slice(0, 200);
  const totalSize = Number(req.body?.totalSize || 0);
  const sha256 = String(req.body?.sha256 || "").trim();
  const net = detectNetworkProfile(req);
  const chunkSize = Math.max(16 * 1024, Math.min(256 * 1024, Number(req.body?.chunkSize || net.chunkSizeKb * 1024)));
  if (!totalSize || totalSize > MAX_UPLOAD_BYTES * 2) return res.status(400).json({ ok: false, error: "invalid_transfer_size" });
  const transferId = `tr_${crypto.randomBytes(10).toString("hex")}`;
  const totalChunks = Math.ceil(totalSize / chunkSize);
  store.transferSessions[transferId] = {
    transferId, owner: actor, fileName, totalSize, chunkSize, totalChunks, sha256,
    receivedChunks: [], createdAt: Date.now()
  };
  persistStore();
  res.json({ ok: true, transferId, chunkSize, totalChunks, networkProfile: net.profile });
});

app.post("/api/sync/transfer/chunk", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const transferId = String(req.body?.transferId || "").trim();
  const index = Number(req.body?.index ?? -1);
  const base64 = String(req.body?.dataBase64 || "");
  const sess = store.transferSessions[transferId];
  if (!sess || sess.owner !== actor) return res.status(404).json({ ok: false, error: "transfer_not_found" });
  if (index < 0 || index >= sess.totalChunks || !base64) return res.status(400).json({ ok: false, error: "invalid_chunk" });
  const buf = Buffer.from(base64, "base64");
  const chunkDir = path.join(CHUNKS_DIR, transferId);
  fs.mkdirSync(chunkDir, { recursive: true });
  fs.writeFileSync(path.join(chunkDir, `${index}.part`), buf);
  if (!sess.receivedChunks.includes(index)) sess.receivedChunks.push(index);
  persistStore();
  res.json({ ok: true, transferId, received: sess.receivedChunks.length, totalChunks: sess.totalChunks });
});

app.post("/api/sync/transfer/commit", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const transferId = String(req.body?.transferId || "").trim();
  const sess = store.transferSessions[transferId];
  if (!sess || sess.owner !== actor) return res.status(404).json({ ok: false, error: "transfer_not_found" });
  if (sess.receivedChunks.length < sess.totalChunks) return res.status(409).json({ ok: false, error: "incomplete_chunks", missing: sess.totalChunks - sess.receivedChunks.length });
  const chunkDir = path.join(CHUNKS_DIR, transferId);
  const parts = [];
  for (let i = 0; i < sess.totalChunks; i++) parts.push(fs.readFileSync(path.join(chunkDir, `${i}.part`)));
  const fullBuf = Buffer.concat(parts);
  const saved = persistAttachmentBuffer({ originalName: sess.fileName, kind: "file", explicitMime: "", buffer: fullBuf });
  try { fs.rmSync(chunkDir, { recursive: true, force: true }); } catch (_) {}
  delete store.transferSessions[transferId];
  persistStore();
  res.json({ ok: true, transferId, file: saved, sha256Match: sess.sha256 ? sess.sha256 === saved.sha256 : true });
});

/* Exclusive Sanad Features: Scheduled Messages, Mesh Beacons & Provenance Ledger */
app.post("/api/messages/schedule", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const from = req.verifiedActor.id;
  const to = normalizePeerId(req.body?.to || "");
  const text = String(req.body?.text || "").trim().slice(0, 8000);
  const deliverAt = Number(req.body?.deliverAt || 0);
  if (!to || !text || !deliverAt || deliverAt < Date.now() + 2000) {
    return res.status(400).json({ ok: false, error: "invalid_schedule" });
  }
  const item = {
    id: `sched_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    from, to, text, deliverAt, status: "pending", createdAt: Date.now()
  };
  store.scheduledMessages.push(item);
  store.scheduledMessages = store.scheduledMessages.slice(-500);
  persistStore();
  res.status(201).json({ ok: true, scheduled: item });
});

app.get("/api/messages/scheduled", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const list = store.scheduledMessages.filter((s) => s.from === actor);
  res.json({ ok: true, scheduled: list });
});

app.post("/api/mesh/beacon", requireVerifiedClient({ minLevel: "otp" }), rateLimit({ windowMs: 60_000, max: 20, keyPrefix: "mesh" }), (req, res) => {
  const from = req.verifiedActor.id;
  const kind = ["sos", "check_in", "relay"].includes(req.body?.kind) ? req.body.kind : "check_in";
  const note = String(req.body?.note || "").trim().slice(0, 240);
  const approxRegion = String(req.body?.region || "auto").slice(0, 40);
  const beacon = {
    id: `mesh_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
    from, fromName: resolveDisplayName(from), kind, note, approxRegion, ts: Date.now()
  };
  store.meshBeacons.unshift(beacon);
  store.meshBeacons = store.meshBeacons.slice(0, 200);
  persistStore();
  broadcast({ type: "mesh_beacon", beacon });
  res.status(201).json({ ok: true, beacon });
});

app.get("/api/mesh/beacons", (_req, res) => {
  res.json({ ok: true, beacons: store.meshBeacons.slice(0, 50) });
});

app.post("/api/ledger/verify", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const msgId = String(req.body?.messageId || "").trim();
  const msg = messagesById.get(msgId);
  if (!msg) return res.status(404).json({ ok: false, error: "message_not_found" });
  const digest = crypto.createHash("sha256").update(`${msg.id}|${msg.from}|${msg.to}|${msg.ts}|${msg.text}`).digest("hex");
  const receipt = signProvenanceReceipt({ messageId: msg.id, from: msg.from, to: msg.to, ts: msg.ts, contentSha256: digest });
  res.json({ ok: true, receipt });
});

/* Network Profile & RTC Endpoints */
app.get("/api/network/profile", (req, res) => {
  const net = detectNetworkProfile(req);
  const rtc = buildIceServersConfig(net.profile);
  res.json({ ok: true, network: net, rtc, layout: LAYOUT_SAFE_CONFIG });
});

app.get("/api/rtc/config", (req, res) => {
  const net = detectNetworkProfile(req);
  const rtc = buildIceServersConfig(net.profile);
  res.json({
    ok: true, directConnection: true, iceServers: rtc.iceServers, turnConfigured: rtc.turnConfigured,
    turnUrlsPresent: rtc.turnUrlsPresent, videoRelayRecommended: rtc.videoRelayRecommended,
    iceTransportPolicy: rtc.iceTransportPolicy, androidSafeVideo: rtc.androidSafeVideo,
    network: net, supportsVideo: true, supportsAudio: true, supportsGroupCalls: true,
    ringTimeoutMs: CALL_RING_TIMEOUT_MS, layout: LAYOUT_SAFE_CONFIG
  });
});

app.get("/api/calls/ice-config", (req, res) => {
  const net = detectNetworkProfile(req);
  res.json({ ok: true, directConnection: true, ...buildIceServersConfig(net.profile), network: net });
});
app.get("/api/calls/active", (_req, res) => {
  const calls = Array.from(activeCalls.values()).map((s) => ({
    callId: s.callId, from: s.from, to: s.to, callKind: s.callKind, state: s.state, startedAt: s.startedAt
  }));
  res.json({ ok: true, count: calls.length, calls });
});
app.get("/api/calls/signals", (req, res) => {
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  if (!sanadId) return res.json({ ok: true, signals: [] });
  markPeerActivity(sanadId);
  const list = pendingCallSignals.get(sanadId) || [];
  pendingCallSignals.delete(sanadId);
  res.json({ ok: true, signals: list });
});

app.post("/api/calls/signal", requireVerifiedClient({ minLevel: "otp" }), rateLimit({ windowMs: 60_000, max: 180, keyPrefix: "call_sig" }), (req, res) => {
  const sig = req.body && typeof req.body === "object" ? req.body : null;
  if (!sig?.action || !sig?.from || !sig?.to) return res.status(400).json({ ok: false, error: "invalid_signal" });
  const from = req.verifiedActor?.id || normalizePeerId(sig.from);
  const rawTo = String(sig.to || "").trim();
  if (!from || !rawTo) return res.status(400).json({ ok: false, error: "invalid_parties" });

  if (!isGroupOrRoomId(rawTo)) {
    const toNorm = normalizePeerId(rawTo);
    if (isPeerBlocked(from, toNorm)) return res.status(403).json({ ok: false, error: "blocked_by_peer" });
    const targetPrivacy = getPrivacyForPeer(toNorm);
    if (targetPrivacy.allowCallsFrom === "nobody" && from !== SUPPORT_LINE) {
      return res.status(403).json({ ok: false, error: "calls_disabled_by_peer" });
    }
    if (targetPrivacy.allowCallsFrom === "contacts" && !isSavedInContacts(from, toNorm) && from !== SUPPORT_LINE) {
      return res.status(403).json({ ok: false, error: "contacts_only_calls" });
    }
  }

  markPeerActivity(from);
  setPeerPresenceRecord({ sanadId: from, mode: "online", platform: "mobile", ts: Date.now() });
  const callKind = (sig.callKind || sig.kind) === "video" ? "video" : "audio";
  const net = detectNetworkProfile(req);
  const rtc = buildIceServersConfig(sig.networkProfile || net.profile);

  if (isGroupOrRoomId(rawTo)) {
    const members = getGroupOrRoomMembers(rawTo).filter((m) => m !== from && !isPeerBlocked(from, m));
    const normSig = {
      ...sig, id: sig.id || ("sig_" + crypto.randomUUID()), callId: String(sig.callId || `gcall_${rawTo}`),
      kind: callKind, callKind, videoMode: sig.videoMode || (callKind === "video" ? "live_in_chat" : "audio_only"),
      cameraFacing: sig.cameraFacing || "user", direct: true, iceServers: rtc.iceServers, androidSafeVideo: rtc.androidSafeVideo,
      from, to: rawTo, fromName: resolveDisplayName(from, rawTo), ts: Date.now()
    };
    applyCallLifecycle(normSig);
    const deliveredCount = broadcast({ type: "call_signal", signal: normSig }, members);
    if (normSig.action === "offer" || normSig.action === "start" || normSig.action === "group_join") {
      for (const m of members) {
        deliverNotificationToPeer(m, buildAppNotification({
          kind: "call", from, to: m, threadId: rawTo,
          title: `${callKind === "video" ? "مكالمة فيديو جماعية" : "مكالمة صوتية جماعية"} (${rawTo})`,
          body: `من ${resolveDisplayName(from, m)}`, callKind, callId: normSig.callId, ring: true
        }));
      }
    }
    return res.json({ ok: true, direct: true, groupCall: true, deliveredCount, recipients: members.length, iceServers: rtc.iceServers });
  }

  const to = normalizePeerId(rawTo);
  if (!to) return res.status(400).json({ ok: false, error: "invalid_parties" });
  const normSig = {
    ...sig, id: sig.id || ("sig_" + crypto.randomUUID()), callId: String(sig.callId || `call_${from}_${to}`),
    kind: callKind, callKind, videoMode: sig.videoMode || (callKind === "video" ? "live_in_chat" : "audio_only"),
    cameraFacing: sig.cameraFacing || "user", direct: true, iceServers: rtc.iceServers, androidSafeVideo: rtc.androidSafeVideo,
    from, to, fromName: resolveDisplayName(from, to), toName: resolveDisplayName(to, from), ts: Date.now()
  };
  applyCallLifecycle(normSig);
  const delivered = broadcast({ type: "call_signal", signal: normSig }, [to]) > 0;
  if (!delivered) {
    if (normSig.action === "candidate" && normSig.candidate) queueIceCandidate(normSig.callId, from, normSig.candidate);
    else queueCallSignalForPeer(to, normSig);
  }
  if (normSig.action === "offer" || normSig.action === "start") {
    deliverNotificationToPeer(to, buildAppNotification({ kind: "call", from, to, threadId: from, callKind, callId: normSig.callId, ring: true }));
  }
  res.json({ ok: true, direct: true, delivered, queued: !delivered, recipientOnline: isPeerOnline(to), iceServers: rtc.iceServers });
});

/* Presence & Push Endpoints */
app.get("/api/presence/status", (req, res) => {
  pruneExpiredMessages();
  const targetId = normalizePeerId(req.query?.sanadId || req.query?.peer || "");
  if (targetId) {
    const act = getPeerActivitySnapshot(targetId);
    const presence = getClientPresence(targetId);
    const online = presence === "online";
    const priv = getPrivacyForPeer(targetId);
    const key = normalizeTargetKey(targetId);
    const rec = store.peerPresence[key] || null;
    return res.json({
      ok: true, sanadId: targetId, presence, online, lampColor: online ? "green" : "gray",
      activity: online ? act.activity : "idle", activityTo: online ? act.activityTo : "",
      lastSeen: priv.hideLastSeen ? null : (rec?.lastSeen || lastActivityMap.get(targetId) || null)
    });
  }
  res.json({ ok: true, presence: getPresenceSnapshotList() });
});

app.get("/api/presence/peer/:id", (req, res) => {
  pruneExpiredMessages();
  const targetId = normalizePeerId(req.params.id || "");
  if (!targetId) return res.status(400).json({ ok: false, error: "invalid_peer" });
  const act = getPeerActivitySnapshot(targetId);
  const presence = getClientPresence(targetId);
  const online = presence === "online";
  const priv = getPrivacyForPeer(targetId);
  const rec = store.peerPresence[normalizeTargetKey(targetId)] || null;
  res.json({
    ok: true, sanadId: targetId, presence, online, lampColor: online ? "green" : "gray",
    activity: online ? act.activity : "idle", activityTo: online ? act.activityTo : "",
    lastSeen: priv.hideLastSeen ? null : (rec?.lastSeen || lastActivityMap.get(targetId) || null)
  });
});

app.post("/api/presence/update", rateLimit({ windowMs: 60_000, max: 240, keyPrefix: "presence" }), (req, res) => {
  const sanadId = normalizePeerId(req.body?.sanadId || "");
  if (!sanadId) return res.status(400).json({ ok: false, error: "missing_sanadId" });
  markPeerActivity(sanadId);
  const mode = normalizePresence(req.body?.mode || "online");
  let actState = "idle";
  let actTo = "";
  const prevAct = peerActivityState.get(sanadId);
  if (req.body?.activity !== undefined) {
    actState = normalizeActivityState(req.body.activity);
    actTo = String(req.body?.activityTo || prevAct?.to || "").trim();
    if (actState === "idle") {
      peerActivityState.delete(sanadId);
      if (prevAct?.to) emitActivityToPeer(sanadId, prevAct.to, "idle");
    } else {
      peerActivityState.set(sanadId, { state: actState, to: actTo, updatedAt: Date.now() });
    }
  }
  const rec = setPeerPresenceRecord({ sanadId, mode, platform: req.body?.platform || "mobile", ts: Date.now() });
  persistStore();
  if (rec?.mode === "online") {
    const payload = {
      type: "presence_update",
      sanadId,
      mode: rec.mode,
      presence: rec.mode,
      online: true,
      lampColor: "green",
      activity: actState,
      activityTo: actTo,
      lastSeen: rec.lastSeen,
      updatedAt: rec.updatedAt
    };
    broadcast(payload, null, { skipInvisible: true });
    if (actState !== "idle" && actTo) {
      emitActivityToPeer(sanadId, actTo, actState);
    }
  }
  res.json({ ok: true, presence: rec });
});

app.post("/api/push/register", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "push_reg" }), (req, res) => {
  const sanadId = normalizePeerId(req.body?.sanadId || "") || String(req.body?.sanadId || "").trim();
  const token = String(req.body?.token || req.body?.pushToken || "").trim();
  if (!sanadId || !token) return res.status(400).json({ ok: false, error: "missing_sanadId_or_token" });
  store.pushTokens[normalizeTargetKey(sanadId)] = { sanadId, token, platform: String(req.body?.platform || "mobile"), updatedAt: new Date().toISOString() };
  persistStore();
  res.json({ ok: true, sanadId });
});

app.get("/api/notifications/sync", (req, res) => {
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  if (!sanadId) return res.json({ ok: true, notifications: [] });
  markPeerActivity(sanadId);
  const list = store.offlineNotifications[sanadId] || [];
  delete store.offlineNotifications[sanadId];
  persistStore();
  res.json({ ok: true, notifications: list });
});

app.get("/api/push/vapid-public-key", (_req, res) => res.json({ ok: true, enabled: pushEnabled, libraryInstalled: Boolean(webpush), publicKey: pushEnabled ? effectiveVapidPublic : "" }));
app.get("/api/push/status", (req, res) => {
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  const subsCount = sanadId && Array.isArray(store.pushSubscriptions[sanadId]) ? store.pushSubscriptions[sanadId].length : 0;
  res.json({ ok: true, enabled: pushEnabled, libraryInstalled: Boolean(webpush), subscriptionsCount: subsCount });
});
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
app.post("/api/push/subscription-change", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "push_sub_chg" }), (req, res) => {
  const sanadId = normalizePeerId(req.body?.sanadId || req.body?.sanadCode || "");
  const oldEndpoint = String(req.body?.oldEndpoint || "").trim();
  const sub = req.body?.subscription;
  if (!sanadId || isGroupOrRoomId(sanadId)) return res.status(400).json({ ok: false, error: "invalid_sanadId" });
  let list = Array.isArray(store.pushSubscriptions[sanadId]) ? store.pushSubscriptions[sanadId] : [];
  if (oldEndpoint) list = list.filter((x) => x?.endpoint !== oldEndpoint);
  if (sub?.endpoint) {
    const rec = { endpoint: String(sub.endpoint), expirationTime: sub.expirationTime ?? null, keys: sub.keys || {}, updatedAt: new Date().toISOString() };
    const idx = list.findIndex((x) => x?.endpoint === sub.endpoint);
    if (idx >= 0) list[idx] = rec; else list.push(rec);
  }
  if (list.length) store.pushSubscriptions[sanadId] = list.slice(-10);
  else delete store.pushSubscriptions[sanadId];
  persistStore();
  res.json({ ok: true, count: list.length, pushEnabled });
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

/* Privacy & Block Endpoints */
app.get("/api/privacy/settings", (req, res) => {
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  if (!sanadId) return res.status(400).json({ ok: false, error: "missing_sanadId" });
  res.json({ ok: true, sanadId, privacy: getPrivacyForPeer(sanadId), blocked: store.blockedPeers[sanadId] || [] });
});

app.post("/api/privacy/settings", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const cur = getPrivacyForPeer(actor);
  const next = {
    hideOnlineStatus: req.body?.hideOnlineStatus !== undefined ? Boolean(req.body.hideOnlineStatus) : cur.hideOnlineStatus,
    hideLastSeen: req.body?.hideLastSeen !== undefined ? Boolean(req.body.hideLastSeen) : cur.hideLastSeen,
    readReceipts: req.body?.readReceipts !== undefined ? Boolean(req.body.readReceipts) : cur.readReceipts,
    allowCallsFrom: ["everyone", "contacts", "nobody"].includes(req.body?.allowCallsFrom) ? req.body.allowCallsFrom : cur.allowCallsFrom,
    allowMessagesFrom: ["everyone", "contacts", "nobody"].includes(req.body?.allowMessagesFrom) ? req.body.allowMessagesFrom : cur.allowMessagesFrom,
    screenLockPinEnabled: req.body?.screenLockPinEnabled !== undefined ? Boolean(req.body.screenLockPinEnabled) : cur.screenLockPinEnabled,
    cameraLockEnabled: req.body?.cameraLockEnabled !== undefined ? Boolean(req.body.cameraLockEnabled) : cur.cameraLockEnabled,
    antiForward: req.body?.antiForward !== undefined ? Boolean(req.body.antiForward) : cur.antiForward,
    updatedAt: new Date().toISOString()
  };
  store.privacySettings[actor] = next;
  persistStore();
  res.json({ ok: true, sanadId: actor, privacy: next });
});

app.post("/api/contacts/block", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const target = normalizePeerId(req.body?.targetId || req.body?.code || req.body?.sanadCode || "");
  const action = req.body?.action === "unblock" ? "unblock" : "block";
  if (!target || isGroupOrRoomId(target) || target === actor) return res.status(400).json({ ok: false, error: "invalid_target" });
  const list = new Set(store.blockedPeers[actor] || []);
  if (action === "block") list.add(target);
  else list.delete(target);
  store.blockedPeers[actor] = Array.from(list);
  persistStore();
  res.json({ ok: true, action, target, blocked: store.blockedPeers[actor] });
});

/* Groups, Channels & Closed Rooms Management */
app.get("/api/spaces", (req, res) => {
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  const groups = store.groups
    .filter((g) => !sanadId || g.kind === "channel" || g.members?.includes(sanadId) || g.owner === sanadId)
    .map((g) => ({
      ...g,
      members: g.kind === "channel" && g.settings?.hideMembers && !isSpaceAdmin(g, sanadId) ? [] : g.members
    }));
  const rooms = store.rooms.filter((r) => !sanadId || r.members?.includes(sanadId) || r.host === sanadId);
  res.json({ ok: true, groups, rooms });
});

app.post("/api/spaces/create", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const kind = req.body?.kind === "channel" ? "channel" : (req.body?.kind === "room" ? "room" : "group");
  const name = String(req.body?.name || "").trim().slice(0, 100);
  const description = String(req.body?.description || "").trim().slice(0, 240);
  const initialMembers = Array.isArray(req.body?.members)
    ? [...new Set([actor, ...req.body.members.map(normalizePeerId).filter((m) => m && !isGroupOrRoomId(m))])]
    : [actor];
  if (!name) return res.status(400).json({ ok: false, error: "name_required" });

  if (kind === "room") {
    const code = `ROOM-${crypto.randomInt(1000, 9999)}`;
    const room = {
      code, name, description, host: actor, coHosts: [], members: initialMembers,
      settings: { locked: false, maxParticipants: 25, e2eeStrict: true, allowVideo: true },
      createdAt: new Date().toISOString()
    };
    store.rooms.push(room);
    persistStore();
    broadcast({ type: "space_created", kind: "room", room });
    return res.status(201).json({ ok: true, kind: "room", room });
  }

  const prefix = kind === "channel" ? "chn-" : "grp-";
  const id = `${prefix}${crypto.randomInt(1000, 9999)}`;
  const group = {
    id, name, description, kind, owner: actor, admins: [actor], members: initialMembers,
    settings: {
      onlyAdminsPost: kind === "channel" ? true : Boolean(req.body?.onlyAdminsPost),
      approveMembers: Boolean(req.body?.approveMembers),
      hideMembers: kind === "channel" ? true : Boolean(req.body?.hideMembers),
      allowMemberInvites: kind === "channel" ? false : true,
      locked: false
    },
    createdAt: new Date().toISOString()
  };
  store.groups.push(group);
  persistStore();
  broadcast({ type: "space_created", kind, group });
  res.status(201).json({ ok: true, kind, group });
});

app.post("/api/spaces/join", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const targetId = String(req.body?.id || req.body?.code || "").trim();
  const grp = findGroupById(targetId);
  if (grp) {
    if (grp.settings?.locked && !isSpaceAdmin(grp, actor)) return res.status(403).json({ ok: false, error: "space_locked" });
    grp.members = grp.members || [];
    if (!grp.members.includes(actor)) grp.members.push(actor);
    persistStore();
    broadcast({ type: "space_updated", kind: grp.kind, group: grp });
    return res.json({ ok: true, kind: grp.kind, group: grp });
  }
  const room = findRoomByCode(targetId);
  if (room) {
    if (room.settings?.locked && !isSpaceAdmin(room, actor)) return res.status(403).json({ ok: false, error: "room_locked" });
    room.members = room.members || [];
    if (!room.members.includes(actor)) room.members.push(actor);
    persistStore();
    broadcast({ type: "space_updated", kind: "room", room });
    return res.json({ ok: true, kind: "room", room });
  }
  return res.status(404).json({ ok: false, error: "space_not_found" });
});

app.post("/api/spaces/members", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const targetId = String(req.body?.id || req.body?.code || "").trim();
  const memberId = normalizePeerId(req.body?.memberId || req.body?.sanadCode || "");
  const action = ["add", "remove", "leave"].includes(req.body?.action) ? req.body.action : "add";
  if (!targetId) return res.status(400).json({ ok: false, error: "missing_space_id" });

  const space = findGroupById(targetId) || findRoomByCode(targetId);
  if (!space) return res.status(404).json({ ok: false, error: "space_not_found" });

  const isGrp = Boolean(space.id);
  const canManage = isSpaceAdmin(space, actor) || (action === "add" && isGrp && space.kind === "group" && space.settings?.allowMemberInvites && space.members?.includes(actor));
  if (action !== "leave" && !canManage) return res.status(403).json({ ok: false, error: "forbidden_member_manage" });

  space.members = Array.isArray(space.members) ? space.members : [];
  if (action === "leave") {
    space.members = space.members.filter((m) => m !== actor);
    if (Array.isArray(space.admins)) space.admins = space.admins.filter((m) => m !== actor);
  } else if (action === "add") {
    if (!memberId || isGroupOrRoomId(memberId)) return res.status(400).json({ ok: false, error: "invalid_member" });
    if (!space.members.includes(memberId)) space.members.push(memberId);
  } else if (action === "remove") {
    if (!memberId) return res.status(400).json({ ok: false, error: "invalid_member" });
    if (memberId === space.owner || memberId === space.host) return res.status(403).json({ ok: false, error: "cannot_remove_owner" });
    space.members = space.members.filter((m) => m !== memberId);
    if (Array.isArray(space.admins)) space.admins = space.admins.filter((m) => m !== memberId);
  }

  persistStore();
  broadcast({ type: "space_updated", kind: isGrp ? space.kind : "room", [isGrp ? "group" : "room"]: space });
  res.json({ ok: true, action, space });
});

app.post("/api/spaces/admins", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const targetId = String(req.body?.id || req.body?.code || "").trim();
  const memberId = normalizePeerId(req.body?.memberId || req.body?.sanadCode || "");
  const action = req.body?.action === "demote" ? "demote" : "promote";
  const space = findGroupById(targetId) || findRoomByCode(targetId);
  if (!space) return res.status(404).json({ ok: false, error: "space_not_found" });
  if (!isSpaceAdmin(space, actor)) return res.status(403).json({ ok: false, error: "forbidden_admin_manage" });
  if (!memberId) return res.status(400).json({ ok: false, error: "invalid_member" });

  if (space.id) {
    space.members = space.members || [];
    if (!space.members.includes(memberId)) space.members.push(memberId);
    const admins = new Set(space.admins || []);
    if (action === "promote") admins.add(memberId);
    else if (memberId !== space.owner) admins.delete(memberId);
    space.admins = Array.from(admins);
  } else {
    space.members = space.members || [];
    if (!space.members.includes(memberId)) space.members.push(memberId);
    const coHosts = new Set(space.coHosts || []);
    if (action === "promote") coHosts.add(memberId);
    else if (memberId !== space.host) coHosts.delete(memberId);
    space.coHosts = Array.from(coHosts);
  }

  persistStore();
  broadcast({ type: "space_updated", kind: space.kind || "room", [space.id ? "group" : "room"]: space });
  res.json({ ok: true, action, space });
});

app.post("/api/spaces/settings", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const actor = req.verifiedActor.id;
  const targetId = String(req.body?.id || req.body?.code || "").trim();
  const space = findGroupById(targetId) || findRoomByCode(targetId);
  if (!space) return res.status(404).json({ ok: false, error: "space_not_found" });
  if (!isSpaceAdmin(space, actor)) return res.status(403).json({ ok: false, error: "forbidden_settings" });

  if (typeof req.body?.name === "string" && req.body.name.trim()) space.name = req.body.name.trim().slice(0, 100);
  if (typeof req.body?.description === "string") space.description = req.body.description.trim().slice(0, 240);
  space.settings = { ...(space.settings || {}) };
  if (req.body?.settings && typeof req.body.settings === "object") {
    for (const [k, v] of Object.entries(req.body.settings)) {
      if (["onlyAdminsPost", "approveMembers", "hideMembers", "allowMemberInvites", "locked", "e2eeStrict", "allowVideo"].includes(k)) {
        space.settings[k] = Boolean(v);
      }
    }
  }
  persistStore();
  broadcast({ type: "space_updated", kind: space.kind || "room", [space.id ? "group" : "room"]: space });
  res.json({ ok: true, space });
});

/* Force Sync Endpoint */
app.get("/api/sync/force", (req, res) => {
  pruneExpiredMessages();
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  const since = Number(req.query?.since || 0);
  const memberGroupIds = new Set([...store.groups.filter((g) => g.members?.includes(sanadId)).map((g) => g.id), ...store.rooms.filter((r) => r.members?.includes(sanadId)).map((r) => r.code)]);
  const messages = sanadId
    ? store.messages.filter((m) => (!since || Number(m.ts || 0) > since) && (isGroupOrRoomId(m.to) ? (memberGroupIds.has(m.to) || m.from === sanadId) : (m.from === sanadId || m.to === sanadId))).slice(-300)
    : [];
  const notifications = sanadId ? (store.offlineNotifications[sanadId] || []) : [];
  if (sanadId && notifications.length) { delete store.offlineNotifications[sanadId]; persistStore(); }
  res.json({ ok: true, version: APP_BUILD_VERSION, ts: Date.now(), iconUrl: "/icon-192.png?v=" + Date.now(), messages, notifications, presence: getPresenceSnapshotList(), radio: readRadioCatalog() });
});

/* Admin Endpoints */
app.get("/api/admin/overview", requireAdminToken, (_req, res) => res.json({ ok: true, ...buildAdminAnalytics() }));
app.get("/api/admin/reports/export", requireAdminToken, (req, res) => {
  const analytics = buildAdminAnalytics();
  if (String(req.query?.format || "json").toLowerCase() === "csv") {
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="sanad-clients-report.csv"');
    return res.send(buildCsvReport(analytics));
  }
  res.json({ ok: true, report: analytics });
});
app.post("/api/admin/clients/create", requireAdminToken, (req, res) => {
  const tier = TIER_CODES[req.body?.tier] ? req.body.tier : "TIER_1";
  const countryCode = String(req.body?.countryCode || "YE").toUpperCase();
  const code = normalizePeerId(req.body?.sanadCode) || buildSanadProtocolCode(tier, countryCode);
  const client = syncContactEverywhere({
    code, name: req.body?.name || code, phone: req.body?.phone || "", email: req.body?.email || "",
    tier, countryCode, status: "active",
    verification: { verified: true, level: "kyc_admin", method: "admin", verifiedAt: new Date().toISOString(), needsReverification: false }
  });
  logAdminAction("admin_create_client", { code, tier });
  persistStore();
  broadcast({ type: "contact_updated", contact: client });
  res.json({ ok: true, client });
});
app.post("/api/admin/clients/status", requireAdminToken, (req, res) => {
  const code = normalizePeerId(req.body?.sanadCode) || String(req.body?.sanadCode || "").trim();
  const existing = store.contacts[code];
  if (!existing) return res.status(404).json({ ok: false, error: "client_not_found" });
  const updated = syncContactEverywhere({ ...existing, status: req.body?.status === "suspended" ? "suspended" : "active" });
  logAdminAction("admin_client_status", { code, status: updated.status });
  persistStore();
  res.json({ ok: true, client: updated });
});
app.post("/api/admin/clients/delete", requireAdminToken, (req, res) => {
  const code = normalizePeerId(req.body?.sanadCode) || String(req.body?.sanadCode || "").trim();
  delete store.contacts[code];
  delete store.cards[code];
  logAdminAction("admin_client_delete", { code });
  persistStore();
  res.json({ ok: true, deleted: code });
});

/* Health & State */
function buildHealthPayload() {
  pruneExpiredMessages();
  const iconInfo = resolveIconFile();
  const rtc = buildIceServersConfig();
  return {
    ok: true, service: "SANAD Unified Server", version: APP_BUILD_VERSION, uptimeSec: Math.floor((Date.now() - startedAt) / 1000),
    supportLine: SUPPORT_LINE, pushEnabled, onlineUsers: onlineClients.size, activeCalls: activeCalls.size,
    contacts: Object.keys(store.contacts).length, messages: store.messages.length, cards: Object.keys(store.cards).length,
    calls: store.calls.length, tabs: TABS_CONFIG, settingsIndex: SETTINGS_INDEX, layout: LAYOUT_SAFE_CONFIG,
    icon: { active: Boolean(iconInfo || iconAssetsMod), url: "/icon-192.png" },
    shellAvailable: Boolean(resolveShellFile()), rtc, iceServers: rtc.iceServers, presence: getPresenceSnapshotList(), radio: readRadioCatalog()
  };
}
app.get("/health", (_req, res) => res.json(buildHealthPayload()));
app.get("/api/health", (_req, res) => res.json(buildHealthPayload()));
app.get("/api/state", (_req, res) => res.json({ ...buildHealthPayload(), messages: store.messages.slice(-150) }));

app.get("/api/metrics", requireAdminToken, (_req, res) => {
  const mem = process.memoryUsage();
  res.json({ ok: true, uptimeSec: Math.floor((Date.now() - startedAt) / 1000), pushEnabled, onlineUsers: onlineClients.size, activeCalls: activeCalls.size, pendingCallQueues: pendingCallSignals.size, pendingIceQueues: pendingIceByCall.size, memoryMB: { rss: Math.round(mem.rss / 1048576), heapUsed: Math.round(mem.heapUsed / 1048576) } });
});

app.get("/api/tabs/config", (req, res) => {
  const net = detectNetworkProfile(req);
  const rtc = buildIceServersConfig(net.profile);
  res.json({ ok: true, supportLine: SUPPORT_LINE, pushEnabled, tabs: TABS_CONFIG, settingsIndex: SETTINGS_INDEX, layout: LAYOUT_SAFE_CONFIG, network: net, rtc, iceServers: rtc.iceServers, plans: PLANS, maxNumbers: MAX_NUMBERS, maxUploadBytes: MAX_UPLOAD_BYTES, maxBatchAttachments: MAX_BATCH_ATTACHMENTS });
});
app.get("/api/federation/servers", (_req, res) => res.json({ ok: true, servers: FEDERATION_SERVERS, receiversCount: RECEIVER_ENDPOINTS.length, ...buildIceServersConfig() }));

/* Uploads (Single + Batch up to 10 attachments + Audio VN) */
async function handleUploadRequest(req, res, forcedKind = "") {
  try {
    const ct = String(req.headers["content-type"] || "");
    let kind = forcedKind || "file", msgId = "", folderEntries = [];

    if (forcedKind === "audio") {
      if (req.file) {
        const fileName = req.file.filename;
        const mimeType = req.file.mimetype || mimeFromAudioExt(req.file.path);
        const url = `/api/uploads/audio/${encodeURIComponent(fileName)}`;
        return res.status(201).json({ ok: true, msgId: String(req.body?.msgId || ""), kind: "audio", name: req.file.originalname || fileName, fileName, storedName: fileName, url, mimeType, size: req.file.size, fullQuality: true });
      }
      if (req.body && req.body.dataUrl) {
        const saved = saveBase64Audio(req.body.dataUrl, req.body.name);
        if (!saved) return res.status(400).json({ ok: false, error: "invalid_audio_data" });
        const mimeType = req.body.mimeType || saved.mime;
        const url = `/api/uploads/audio/${encodeURIComponent(saved.fileName)}`;
        return res.status(201).json({ ok: true, msgId: String(req.body?.msgId || ""), kind: "audio", name: req.body.name || saved.fileName, fileName: saved.fileName, storedName: saved.fileName, url, mimeType, size: saved.size, fullQuality: true });
      }
      if (!ct.includes("multipart/form-data")) return res.status(400).json({ ok: false, error: "missing_audio_file" });
    }

    if (ct.includes("multipart/form-data")) {
      const parsed = await parseMultipartFiles(req);
      const files = parsed.files.slice(0, MAX_BATCH_ATTACHMENTS);
      if (!files.length) return res.status(400).json({ ok: false, error: forcedKind === "audio" ? "missing_audio_file" : "empty_file" });
      kind = forcedKind || String(parsed.fields.kind || "file").toLowerCase();
      msgId = String(parsed.fields.msgId || "");
      const savedItems = files.map((f) => persistAttachmentBuffer({
        originalName: f.fileName || "attachment.bin",
        kind: forcedKind || (f.mimeType?.startsWith("image/") ? "image" : (f.mimeType?.startsWith("video/") ? "video" : kind)),
        explicitMime: f.mimeType || "", buffer: f.buffer, msgId
      }));
      const first = savedItems[0];
      return res.status(savedItems.length === 1 && kind === "audio" ? 201 : 200).json({ ...first, count: savedItems.length, max: MAX_BATCH_ATTACHMENTS, attachments: savedItems });
    }

    const body = req.body || {};
    kind = forcedKind || String(body.kind || "file").toLowerCase();
    msgId = String(body.msgId || "");
    folderEntries = Array.isArray(body.folderEntries) ? body.folderEntries.slice(0, 200) : [];

    const batchItems = Array.isArray(body.files) ? body.files.slice(0, MAX_BATCH_ATTACHMENTS) : null;
    if (batchItems && batchItems.length) {
      const savedItems = batchItems.map((item) => {
        const rawData = String(item?.dataUrl || item?.base64 || "");
        const match = rawData.match(/^data:([^;]+);base64,(.+)$/);
        const explicitMime = match ? match[1] : String(item?.mimeType || "");
        const buffer = Buffer.from(match ? match[2] : rawData, "base64");
        return persistAttachmentBuffer({
          originalName: String(item?.name || "attachment.bin"),
          kind: forcedKind || String(item?.kind || kind).toLowerCase(),
          explicitMime, buffer, folderEntries, msgId
        });
      });
      const first = savedItems[0];
      return res.json({ ...first, count: savedItems.length, max: MAX_BATCH_ATTACHMENTS, attachments: savedItems });
    }

    const originalName = String(body.name || "attachment.bin");
    const rawData = String(body.dataUrl || body.base64 || "");
    if (!rawData) return res.status(400).json({ ok: false, error: "file_data_required" });
    const match = rawData.match(/^data:([^;]+);base64,(.+)$/);
    const explicitMime = match ? match[1] : String(body.mimeType || "");
    const buffer = Buffer.from(match ? match[2] : rawData, "base64");
    const saved = persistAttachmentBuffer({ originalName, kind, explicitMime, buffer, folderEntries, msgId });
    return res.status(kind === "audio" ? 201 : 200).json({ ...saved, count: 1, max: MAX_BATCH_ATTACHMENTS, attachments: [saved] });
  } catch (err) {
    res.status(err?.message === "file_too_large" ? 413 : 400).json({ ok: false, error: err?.message || "upload_failed" });
  }
}

app.post("/api/uploads", requireVerifiedClient({ minLevel: "otp" }), rateLimit({ windowMs: 60_000, max: 35, keyPrefix: "upload" }), (req, res) => handleUploadRequest(req, res, ""));
app.post("/api/uploads/batch", requireVerifiedClient({ minLevel: "otp" }), rateLimit({ windowMs: 60_000, max: 35, keyPrefix: "upload_batch" }), (req, res) => handleUploadRequest(req, res, ""));
app.post("/api/upload/audio", requireVerifiedClient({ minLevel: "otp" }), rateLimit({ windowMs: 60_000, max: 45, keyPrefix: "upload_audio" }), runMulterAudioIfMultipart, (req, res) => handleUploadRequest(req, res, "audio"));

/* Auth & Card Verification */
async function handleOtp(req, res) {
  const channel = String(req.body?.channel || "email").toLowerCase();
  const email = String(req.body?.email || "").trim();
  const phone = cleanDigits(req.body?.phone || "");
  const target = String(req.body?.target || email || phone || "").trim();
  if (!target) return res.status(400).json({ ok: false, error: "target_required" });
  const code = String(crypto.randomInt(100000, 1000000));
  const protocolCode = buildSanadProtocolCode(req.body?.tier || "TIER_1", req.body?.countryCode || "YE");
  const rec = {
    code, channel, target, email, phone, tier: req.body?.tier || "TIER_1",
    countryCode: String(req.body?.countryCode || "YE").toUpperCase(),
    protocolCode, subscriberName: String(req.body?.subscriberName || req.body?.fullName || "سَنَد").trim(),
    expiresAt: Date.now() + 900_000
  };
  for (const k of [target.toLowerCase(), email.toLowerCase(), phone].filter(Boolean)) store.otps[k] = rec;
  persistStore();
  const mailResult = (channel === "email" || email.includes("@"))
    ? await trySendEmailBestEffort({ to: email || target, subject: "رمز التحقق — منظومة سَنَد", text: `رمز التحقق الخاص بك: ${code}` })
    : { sent: false };
  const exposeDevOtp = NODE_ENV !== "production";
  res.json({
    ok: true, channel, otpDigits: OTP_LENGTH, protocolCode,
    devOtp: exposeDevOtp ? code : undefined, autoFillCode: exposeDevOtp ? code : undefined,
    mailDelivered: mailResult.sent, gatewayDelivered: mailResult.sent, expiresInSec: 900
  });
}
app.post("/api/otp", rateLimit({ windowMs: 60_000, max: 15, keyPrefix: "otp" }), handleOtp);
app.post("/api/auth/otp", rateLimit({ windowMs: 60_000, max: 15, keyPrefix: "otp" }), handleOtp);
app.post("/api/auth/request-otp", rateLimit({ windowMs: 60_000, max: 15, keyPrefix: "otp_req" }), handleOtp);

app.post("/api/auth/verify-otp", rateLimit({ windowMs: 60_000, max: 20, keyPrefix: "verify_otp" }), (req, res) => {
  const keys = [req.body?.target, req.body?.email, cleanDigits(req.body?.phone || "")].map((x) => String(x || "").trim().toLowerCase()).filter(Boolean);
  const key = keys[0] || "";
  const code = cleanDigits(req.body?.code || req.body?.otp || "");
  const rec = keys.map((k) => store.otps[k]).find(Boolean);
  if (!rec || Date.now() > Number(rec.expiresAt || 0)) return res.status(400).json({ ok: false, error: "otp_expired" });
  if (!/^\d{6}$/.test(code) || code !== rec.code) return res.status(400).json({ ok: false, error: "invalid_otp" });
  for (const k of new Set([...keys, String(rec.target || "").toLowerCase(), String(rec.email || "").toLowerCase(), rec.phone].filter(Boolean))) delete store.otps[k];
  const issued = generateUniqueNumber(req.body?.planId || "vip10");
  const verification = { verified: true, level: "otp", method: rec.channel || "otp", verifiedAt: new Date().toISOString(), needsReverification: false };
  const contact = syncContactEverywhere({
    code: issued.code, name: req.body?.fullName || req.body?.subscriberName || rec.subscriberName || issued.code,
    email: rec.email || "", phone: rec.phone || "", tier: rec.tier || "TIER_1", countryCode: rec.countryCode || "YE",
    plan: issued.plan.title, planPrice: issued.plan.price, verification
  }, { attachToGroupId: "grp-8801", attachToRoomCode: "ROOM-8801" });
  if (key) registerIdentityForAccount({ accountKey: key, sanadCode: issued.code, setActive: true });
  const sessionToken = issueSessionToken(issued.code, "otp");
  persistStore();
  res.json({ ok: true, sanadCode: issued.code, protocolCode: rec.protocolCode, sessionToken, verification, contact });
});

app.post("/api/auth/verify-card", rateLimit({ windowMs: 60_000, max: 20, keyPrefix: "verify_card" }), (req, res) => {
  const enteredCode = cleanDigits(req.body?.code || "");
  const keys = [req.body?.target, req.body?.email, cleanDigits(req.body?.phone || "")].map((x) => String(x || "").trim().toLowerCase()).filter(Boolean);
  const pending = keys.map((k) => store.otps[k]).find(Boolean);
  if (!/^\d{6}$/.test(enteredCode) || !pending || pending.code !== enteredCode) return res.status(401).json({ ok: false, error: "invalid_otp" });
  for (const k of keys) delete store.otps[k];
  const protocolCode = pending.protocolCode || buildSanadProtocolCode(pending.tier, pending.countryCode);
  const verification = { verified: true, level: "card", method: "card", verifiedAt: new Date().toISOString(), needsReverification: false };
  const contact = syncContactEverywhere({
    code: protocolCode, name: req.body?.subscriberName || pending.subscriberName,
    phone: pending.phone, email: pending.email, tier: pending.tier, countryCode: pending.countryCode, verification
  });
  const sessionToken = issueSessionToken(protocolCode, "card");
  persistStore();
  res.json({ ok: true, protocolCode, cardNumber: protocolCode, tier: pending.tier, sessionToken, verification, contact });
});

app.post("/api/cards/issue", requireCardAuthIfEnabled, requireVerifiedClient({ minLevel: "otp" }), rateLimit({ windowMs: 60_000, max: 15, keyPrefix: "cards_issue" }), async (req, res) => {
  const body = req.body || {};
  const ownerCode = req.verifiedActor?.id || normalizePeerId(body.ownerCode || body.sanadCode || "account");
  const planId = String(body.planId || "vip10");
  const fullName = String(body.fullName || "مشترك سند").trim();
  const country = String(body.country || "YE").trim();
  const contact = String(body.contact || "").trim();
  const idempotencyKey = String(body.idempotencyKey || "").trim();

  if (idempotencyKey) {
    const prev = issuedByIdempotency.get(idempotencyKey) || store.issuedIdempotency?.[idempotencyKey];
    if (prev && prev.sanadNumber) {
      issuedByIdempotency.set(idempotencyKey, prev);
      return res.json({ ok: true, idempotentReplay: true, card: prev, activeNumber: prev.sanadNumber, voucherCode: prev.voucherCode });
    }
  }

  if (!fullName || !country || !contact) return res.status(400).json({ ok: false, error: "holder_details_required" });

  try {
    const issuedPayload = await runExclusiveIssuance(async () => {
      if (idempotencyKey && store.issuedIdempotency?.[idempotencyKey]) {
        const prev = store.issuedIdempotency[idempotencyKey];
        issuedByIdempotency.set(idempotencyKey, prev);
        return { card: prev, voucherCode: prev.voucherCode, code: prev.sanadNumber, owner: store.users[ownerCode] || { numbers: [] }, replay: true };
      }
      const plan = PLANS.find((p) => p.id === planId) || PLANS[4];
      const code = generateUnique88Number(planId);
      let voucherCode = `SND-${code}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
      while (store.cards[voucherCode]) voucherCode = `SND-${code}-${crypto.randomInt(1000, 9999)}`;

      const card = {
        voucherCode, sanadNumber: code, planId: plan.id, planTitle: plan.title, price: plan.price,
        holderName: fullName, fullName, country, contact, ownerCode,
        issuedAt: new Date().toISOString(), redeemed: false
      };
      store.cards[voucherCode] = card;
      if (idempotencyKey) {
        issuedByIdempotency.set(idempotencyKey, card);
        store.issuedIdempotency[idempotencyKey] = card;
      }

      syncContactEverywhere({
        code, name: fullName, plan: plan.title, planPrice: plan.price, countryCode: country,
        verification: { verified: true, level: "card", method: "card_issue", verifiedAt: new Date().toISOString(), needsReverification: false }
      });

      const owner = store.users[ownerCode] || { sanadCode: ownerCode, numbers: [] };
      owner.numbers = owner.numbers || [];
      if (!owner.numbers.some((n) => n.code === code) && owner.numbers.length < MAX_NUMBERS) {
        owner.numbers.unshift({ code, planId: plan.id, label: plan.title, price: plan.price, voucherCode, holderName: fullName });
      }
      store.users[ownerCode] = owner;
      flushStoreSync();
      return { card, voucherCode, code, owner, replay: false };
    });

    res.json({
      ok: true,
      idempotentReplay: issuedPayload.replay,
      card: issuedPayload.card,
      autoFillCode: issuedPayload.voucherCode,
      voucherCode: issuedPayload.voucherCode,
      activeNumber: issuedPayload.code,
      numbers: issuedPayload.owner.numbers
    });
  } catch (err) {
    return res.status(409).json({ ok: false, error: err?.message === "NO_UNIQUE_88_AVAILABLE" ? "تعذر توليد رقم فريد غير مستخدم." : (err?.message || "number_pool_exhausted") });
  }
});

/* Contacts, Messages, Calls, Support, AI */
app.get("/api/contacts/directory", (req, res) => {
  const owner = normalizePeerId(req.query?.sanadId || ""), ownerBook = owner ? (store.users[owner]?.addressBook || {}) : {};
  const blockedSet = new Set(owner ? (store.blockedPeers[owner] || []) : []);
  const contacts = Object.values(store.contacts).map((c) => {
    const presence = getClientPresence(c.code);
    const act = getPeerActivitySnapshot(c.code);
    const priv = getPrivacyForPeer(c.code);
    return {
      ...c, name: ownerBook[c.code]?.name || c.name, online: presence === "online", presence,
      lampColor: presence === "online" ? "green" : "gray",
      lastSeen: priv.hideLastSeen ? null : (store.peerPresence[normalizeTargetKey(c.code)]?.lastSeen || null),
      blocked: blockedSet.has(c.code),
      activity: presence === "online" ? act.activity : "idle", activityTo: presence === "online" ? act.activityTo : "",
      vcardUrl: `/api/contacts/${encodeURIComponent(c.code)}/vcard`
    };
  });
  res.json({ ok: true, contacts, groups: store.groups, rooms: store.rooms });
});
app.post("/api/contacts/upsert", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const code = normalizePeerId(req.body?.sanadCode || req.body?.code || req.body?.cardNumber);
  if (!code || isGroupOrRoomId(code)) return res.status(400).json({ ok: false, error: "sanadCode required" });
  const contact = syncContactEverywhere({
    code, name: String(req.body?.name || code).trim().slice(0, 120),
    phone: req.body?.phone, email: req.body?.email, tier: req.body?.tier,
    countryCode: req.body?.countryCode, plan: String(req.body?.plan || "Sanad"), savedInPhonebook: true
  }, { attachToGroupId: "grp-8801" });
  persistStore();
  broadcast({ type: "contact_updated", contact });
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
  markPeerActivity(sanadId);
  const since = Number(req.query?.since || 0);
  const scopeFilter = String(req.query?.scope || "").trim().toLowerCase();
  const threadFilter = normalizePeerId(req.query?.threadId || "");
  const memberGroupIds = new Set([...store.groups.filter((g) => g.members?.includes(sanadId)).map((g) => g.id), ...store.rooms.filter((r) => r.members?.includes(sanadId)).map((r) => r.code)]);
  const offline = store.offlineInbox[sanadId] || [];
  if (offline.length) {
    const notifiedSenders = new Set();
    for (const m of offline) {
      if (m?.from && !notifiedSenders.has(`${m.from}:${m.id}`)) {
        notifiedSenders.add(`${m.from}:${m.id}`);
        const indexed = messagesById.get(m.id);
        if (indexed) {
          indexed.peerDelivered = true;
          if (!indexed.peerRead) { indexed.status = "✓✓"; indexed.deliveryStatus = "delivered"; }
        }
        broadcast({
          type: "delivery_receipt", id: m.id, by: sanadId, to: m.from,
          peerDelivered: true, status: indexed?.peerRead ? "👁" : "✓✓",
          deliveryStatus: indexed?.peerRead ? "read" : "delivered", ts: Date.now()
        }, [m.from]);
      }
    }
    delete store.offlineInbox[sanadId];
  }
  const list = store.messages.filter((m) => {
    if (since && Number(m.ts || 0) <= since) return false;
    if (Array.isArray(m.hiddenFor) && m.hiddenFor.includes(sanadId)) return false;
    const allowed = isGroupOrRoomId(m.to) ? (memberGroupIds.has(m.to) || m.from === sanadId) : (m.from === sanadId || m.to === sanadId);
    if (!allowed) return false;
    if (scopeFilter && m.scope !== scopeFilter) return false;
    if (threadFilter && normalizePeerId(m.threadId || m.to) !== threadFilter) return false;
    return true;
  }).slice(-300);
  if (offline.length) persistStore();
  res.json({ ok: true, messages: list, offlineDelivered: offline.length, ts: Date.now() });
});
app.post("/api/messages/send", requireVerifiedClient({ minLevel: "otp" }), rateLimit({ windowMs: 60_000, max: 180, keyPrefix: "msg_send" }), (req, res) => {
  const payload = { ...(req.body || {}), from: req.verifiedActor?.id || req.body?.from };
  const result = storeAndDeliverMessage(payload, null);
  if (result.error) return res.status(result.error === "blocked_by_peer" ? 403 : 400).json({ ok: false, error: result.error });
  res.json({ ok: true, deliveredRealtime: result.delivered, ...result });
});
app.post("/api/messages/ack", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const id = String(req.body?.id || "").trim();
  const mode = req.body?.status === "read" || req.body?.deliveryStatus === "read" ? "read" : "delivered";
  const actorId = req.verifiedActor?.id || normalizePeerId(req.body?.actorId || req.body?.from || "");
  const msg = messagesById.get(id);
  if (!msg) return res.status(404).json({ ok: false, error: "not_found" });
  const senderPriv = getPrivacyForPeer(actorId);
  const allowReadReceipt = mode !== "read" || senderPriv.readReceipts;
  const effectiveMode = allowReadReceipt ? mode : "delivered";
  const status = effectiveMode === "read" ? "👁" : "✓✓";
  msg.peerDelivered = true;
  if (effectiveMode === "read") msg.peerRead = true;
  msg.status = status; msg.deliveryStatus = effectiveMode;
  persistStore();
  if (actorId) {
    broadcast({
      type: effectiveMode === "read" ? "read_receipt" : "delivery_receipt",
      id, by: actorId, from: actorId, peerDelivered: true, peerRead: Boolean(msg.peerRead),
      status, deliveryStatus: effectiveMode
    }, [msg.from]);
  }
  res.json({ ok: true, id, status, deliveryStatus: effectiveMode, peerDelivered: true, peerRead: Boolean(msg.peerRead) });
});
app.post("/api/messages/edit", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const id = String(req.body?.id || "").trim();
  const text = String(req.body?.text ?? "").trim().slice(0, 8000);
  const editorId = req.verifiedActor?.id || normalizePeerId(req.headers["x-sanad-id"] || req.body?.editorId || req.body?.from || "");
  const msg = messagesById.get(id);
  if (!msg) return res.status(404).json({ ok: false, error: "not_found" });
  if (!editorId || normalizePeerId(msg.from) !== editorId) return res.status(403).json({ ok: false, error: "forbidden_edit_not_sender" });
  if (!text) return res.status(400).json({ ok: false, error: "empty_text" });
  msg.text = text; msg.edited = true; msg.editedAt = Date.now();
  persistStore();
  broadcast({ type: "edit_message", id, from: editorId, text: msg.text, to: msg.to, edited: true }, isGroupOrRoomId(msg.to) ? getGroupOrRoomMembers(msg.to) : [msg.from, msg.to]);
  res.json({ ok: true, message: msg });
});
app.post("/api/messages/delete", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const id = String(req.body?.id || "").trim();
  const scope = req.body?.scope === "me" ? "me" : "both";
  const actorId = req.verifiedActor?.id || normalizePeerId(req.headers["x-sanad-id"] || req.body?.actorId || req.body?.from || "");
  const msg = messagesById.get(id);
  if (!msg) return res.status(404).json({ ok: false, error: "not_found" });
  const to = msg.to || "";
  const space = isGroupOrRoomId(to) ? (findGroupById(to) || findRoomByCode(to)) : null;
  const isSender = actorId && normalizePeerId(msg.from) === actorId;
  const isAdmin = space ? isSpaceAdmin(space, actorId) : false;
  const allowedParties = new Set(isGroupOrRoomId(to) ? [...getGroupOrRoomMembers(to), SUPPORT_LINE] : [normalizePeerId(msg.from), normalizePeerId(to), SUPPORT_LINE]);
  if (!actorId || !allowedParties.has(actorId)) return res.status(403).json({ ok: false, error: "forbidden_delete" });
  if (scope === "both" && isGroupOrRoomId(to) && !isSender && !isAdmin) {
    return res.status(403).json({ ok: false, error: "forbidden_delete_group_message" });
  }
  if (scope === "me") {
    msg.hiddenFor = Array.from(new Set([...(msg.hiddenFor || []), actorId]));
    persistStore();
    return res.json({ ok: true, deleted: id, deletedId: id, scope: "me" });
  }
  store.messages = store.messages.filter((m) => m.id !== id);
  messagesById.delete(id);
  persistStore();
  broadcast({ type: "delete_message", id, by: actorId, to, scope: "both" }, isGroupOrRoomId(to) ? getGroupOrRoomMembers(to) : [msg.from, msg.to]);
  res.json({ ok: true, deleted: id, deletedId: id, scope: "both" });
});

app.get("/api/calls", (req, res) => {
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  const list = sanadId ? store.calls.filter((c) => normalizePeerId(c?.from) === sanadId || normalizePeerId(c?.to) === sanadId) : store.calls;
  res.json({ ok: true, calls: list.slice(-150) });
});
app.post("/api/calls/log", (req, res) => {
  const peer = normalizePeerId(req.body?.peer || req.body?.to || SUPPORT_LINE), by = normalizePeerId(req.body?.from || req.body?.by || SUPPORT_LINE);
  const entry = appendCallLog({ from: by, to: peer, direction: req.body?.direction || "outgoing", kind: req.body?.kind || "audio", status: req.body?.status || "completed", durationSec: req.body?.durationSec || 0 });
  res.json({ ok: true, call: entry });
});

function handleSupportTicket(req, res) {
  const message = String(req.body?.message || req.body?.text || "").trim().slice(0, 4000);
  if (!message) return res.status(400).json({ ok: false, error: "message_required" });
  const ticket = { id: "tkt_" + Date.now().toString(36), from: normalizePeerId(req.body?.from || "") || "guest", message, text: message, status: "open", createdAt: new Date().toISOString(), at: new Date().toISOString() };
  store.supportTickets.unshift(ticket);
  store.supportTickets = store.supportTickets.slice(0, 500);
  persistStore();
  res.json({ ok: true, ticket });
}
app.post("/api/support/ticket", rateLimit({ windowMs: 60_000, max: 15, keyPrefix: "ticket" }), handleSupportTicket);
app.post("/api/support/tickets", rateLimit({ windowMs: 60_000, max: 15, keyPrefix: "tickets" }), handleSupportTicket);

async function handleAi(req, res) {
  const prompt = String(req.body?.prompt || "").trim().slice(0, 4000);
  const mode = String(req.body?.mode || "general").slice(0, 40);
  const history = Array.isArray(req.body?.history) ? req.body.history.slice(-6) : [];
  if (!prompt) return res.json({ ok: true, reply: "مساعد سند الذكي جاهز لخدمتك." });
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey && typeof fetch === "function") {
    try {
      const controller = new AbortController(), timer = setTimeout(() => controller.abort(), 12000);
      const contents = [
        ...history
          .filter((h) => h && typeof h.text === "string" && h.text.trim())
          .map((h) => ({
            role: h.role === "assistant" || h.role === "model" ? "model" : "user",
            parts: [{ text: String(h.text).slice(0, 2000) }]
          })),
        { role: "user", parts: [{ text: prompt }] }
      ];
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: `أنت مساعد منظومة سَنَد الذكي (${mode}). أجب بوضوح ودقة وباللغة العربية.` }] },
          contents
        }),
        signal: controller.signal
      });
      clearTimeout(timer);
      if (r.ok) {
        const data = await r.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return res.json({ ok: true, reply: text.trim(), provider: "gemini" });
      }
    } catch (_) {}
  }
  res.json({ ok: true, reply: `SANAD AI: تم استلام طلبك "${prompt}".`, provider: "local-assist" });
}
app.post("/api/ai/chat", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "ai" }), handleAi);
app.post("/api/ai/assist", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "ai" }), handleAi);

/* Radio Streaming & State */
function pipeUpstreamWithRedirects(rawUrl, res, cleanupRef, fallbackPump, redirectsLeft = 4) {
  if (!isValidHttpUrl(rawUrl) || redirectsLeft <= 0) return fallbackPump ? fallbackPump() : res.status(503).end();
  const client = rawUrl.startsWith("https:") ? https : http;
  const req = client.get(rawUrl, { headers: { "User-Agent": "SanadRadio/4.0", "Icy-MetaData": "0" } }, (upRes) => {
    cleanupRef.active = upRes;
    if ([301, 302, 303, 307, 308].includes(upRes.statusCode) && upRes.headers.location) {
      upRes.destroy();
      return pipeUpstreamWithRedirects(new URL(upRes.headers.location, rawUrl).toString(), res, cleanupRef, fallbackPump, redirectsLeft - 1);
    }
    const upMime = String(upRes.headers["content-type"] || "").toLowerCase();
    if (upRes.statusCode && upRes.statusCode >= 400) { upRes.destroy(); return fallbackPump ? fallbackPump() : res.status(503).end(); }
    if (upMime.includes("text/html")) { upRes.destroy(); return fallbackPump ? fallbackPump() : res.status(503).end(); }
    if (!res.headersSent && upMime) res.setHeader("Content-Type", String(upRes.headers["content-type"]));
    upRes.pipe(res);
    upRes.on("error", () => { try { upRes.destroy(); } catch (_) {} if (fallbackPump) fallbackPump(); else if (!res.writableEnded) res.end(); });
  });
  req.setTimeout(5000, () => { try { req.destroy(); } catch (_) {} if (fallbackPump) fallbackPump(); });
  cleanupRef.active = req;
  req.on("error", () => { if (fallbackPump) fallbackPump(); });
}

function handleRadioStream(stationKey, req, res) {
  const key = stationKey === "sanad" ? "sanad" : "quran";
  const meta = RADIO_LIVE_META[key] || RADIO_LIVE_META.quran;
  const preferLive = String(process.env.RADIO_PREFER_LIVE || "true").toLowerCase() !== "false";
  const quranUpstream = process.env.RADIO_QURAN_URL || process.env.RADIO_MAKKAH_URL || process.env.RADIO_UPSTREAM_URL || RADIO_LIVE_META.quran.defaultUpstream || "";
  const sanadUpstream = process.env.RADIO_SANAD_URL || RADIO_LIVE_META.sanad.defaultUpstream || "";
  const net = detectNetworkProfile(req);

  res.setHeader("Content-Type", "audio/mpeg");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("X-Radio-Station", meta.name);
  res.setHeader("X-Radio-Mode", key === "sanad" ? "playlist_loop_live" : "live_auto");
  if (req.method === "HEAD") return res.status(200).end();

  const tracks = getLocalRadioTrackPaths();
  const cleanupRef = { active: null };
  let closed = false, cursor = Number(store.radioState?.sanadCursor || 0);
  if (!Number.isFinite(cursor) || cursor < 0) cursor = 0;

  const cleanup = () => { closed = true; try { cleanupRef.active?.destroy?.(); } catch (_) {} };
  req.on("close", cleanup); req.on("aborted", cleanup); res.on("close", cleanup);

  const pumpLocalSequential = () => {
    if (closed || res.writableEnded || res.destroyed) return;
    if (!tracks.length) { if (!res.headersSent) res.status(503).end(); return; }
    const filePath = tracks[cursor % tracks.length];
    cursor = (cursor + 1) % tracks.length;
    store.radioState.sanadCursor = cursor;
    const rs = fs.createReadStream(filePath, { highWaterMark: Math.max(16 * 1024, net.chunkSizeKb * 1024) });
    cleanupRef.active = rs;
    rs.on("data", (chunk) => {
      if (closed || res.writableEnded || res.destroyed) { rs.destroy(); return; }
      if (!res.write(chunk)) { rs.pause(); res.once("drain", () => { if (!closed && !rs.destroyed) rs.resume(); }); }
    });
    rs.on("end", () => { if (!closed && !res.writableEnded && !res.destroyed) setImmediate(pumpLocalSequential); });
    rs.on("error", () => { if (!closed && !res.writableEnded && !res.destroyed) setTimeout(pumpLocalSequential, 400); });
  };

  if (key === "sanad") {
    if (tracks.length) return pumpLocalSequential();
    if (sanadUpstream && isValidHttpUrl(sanadUpstream)) return pipeUpstreamWithRedirects(sanadUpstream, res, cleanupRef, null);
    return res.status(503).end();
  }

  if (preferLive && quranUpstream && isValidHttpUrl(quranUpstream)) pipeUpstreamWithRedirects(quranUpstream, res, cleanupRef, pumpLocalSequential);
  else if (tracks.length) pumpLocalSequential();
  else if (quranUpstream && isValidHttpUrl(quranUpstream)) pipeUpstreamWithRedirects(quranUpstream, res, cleanupRef, null);
  else res.status(503).end();
}

app.get("/api/radio/state", (_req, res) => res.json({ ok: true, radio: readRadioCatalog() }));
app.post("/api/radio/state", requireAdminToken, (req, res) => {
  if (typeof req.body?.live === "boolean") store.radioState.live = req.body.live;
  if (req.body?.activeStation === "quran" || req.body?.activeStation === "sanad") store.radioState.activeStation = req.body.activeStation;
  if (req.body?.activeIndex !== undefined) {
    const idxNum = Number(cleanDigits(req.body.activeIndex));
    if (Number.isFinite(idxNum) && idxNum >= 0) store.radioState.activeIndex = Math.floor(idxNum);
  }
  store.radioState.updatedAt = new Date().toISOString();
  logAdminAction("admin_radio_state", { live: store.radioState.live, activeStation: store.radioState.activeStation });
  persistStore();
  const radio = readRadioCatalog();
  broadcast({ type: "radio_state", radio });
  res.json({ ok: true, radio });
});
app.all("/api/radio/stream", (req, res) => handleRadioStream(store.radioState?.activeStation || "quran", req, res));
app.all("/api/radio/stream/:station", (req, res) => handleRadioStream(String(req.params.station || "quran"), req, res));
app.all(["/radio/live.m3u8", "/radio/stream.mp3"], (req, res) => handleRadioStream(store.radioState?.activeStation || "quran", req, res));
app.get("/api/radio/frequencies", (_req, res) => res.json({ ok: true, frequencies: readRadioFrequencies() }));

app.get("/api/radio/diagnostics", (_req, res) => {
  const catalog = readRadioCatalog();
  const quranUpstream = String(process.env.RADIO_QURAN_URL || process.env.RADIO_MAKKAH_URL || process.env.RADIO_UPSTREAM_URL || RADIO_LIVE_META.quran.defaultUpstream || "").trim();
  const sanadUpstream = String(process.env.RADIO_SANAD_URL || RADIO_LIVE_META.sanad.defaultUpstream || "").trim();
  res.json({
    ok: true, activeStation: catalog.activeStation, localFallbackCount: catalog.localFallbackCount,
    quranUpstreamConfigured: Boolean(quranUpstream && isValidHttpUrl(quranUpstream)),
    sanadUpstreamConfigured: Boolean(sanadUpstream && isValidHttpUrl(sanadUpstream)), tracksDir: RADIO_TRACKS_DIR
  });
});

/* Client Bootstrap & Radio Health */
app.get("/api/client/bootstrap", (req, res) => {
  const sanadId = normalizePeerId(req.query?.sanadId || "");
  if (sanadId) markPeerActivity(sanadId);
  const net = detectNetworkProfile(req);
  const rtc = buildIceServersConfig(net.profile);
  res.json({ ok: true, version: APP_BUILD_VERSION, supportLine: SUPPORT_LINE, sanadId: sanadId || null, online: sanadId ? isPeerOnline(sanadId) : false, network: net, rtc, radio: readRadioCatalog(), presence: getPresenceSnapshotList(), layout: LAYOUT_SAFE_CONFIG });
});

app.get("/api/radio/health", (_req, res) => {
  const catalog = readRadioCatalog();
  const upstream = String(process.env.RADIO_QURAN_URL || process.env.RADIO_MAKKAH_URL || process.env.RADIO_SANAD_URL || RADIO_LIVE_META.quran.defaultUpstream || "").trim();
  res.json({ ok: true, live: catalog.live, localFallbackCount: catalog.localFallbackCount, upstreamConfigured: Boolean(upstream && isValidHttpUrl(upstream)), stations: catalog.stations });
});

/* Admin Console Page */
app.get(["/admin", "/admin/"], (_req, res) => {
  const customAdminHtml = path.join(ADMIN_DIR, "admin.html");
  if (fs.existsSync(customAdminHtml)) return res.type("html").sendFile(customAdminHtml);
  res.type("html").send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"/><title>SANAD Admin</title></head><body><h3>SANAD Admin Console</h3><p>Use <code>X-Sanad-Admin-Key</code> with <code>/api/admin/overview</code>.</p></body></html>`);
});

app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/") || req.path.startsWith("/uploads/") || req.path === "/health") return next();
  if (path.extname(req.path)) return res.status(404).end();
  if (serveIndex(res)) return;
  if (serveShell(res)) return;
  return next();
});

app.use((err, _req, res, _next) => {
  console.error("Express error:", err?.message || err);
  if (res.headersSent) return;
  res.status(err?.status || 500).json({ ok: false, error: err?.message === "cors_blocked" ? "cors_blocked" : "internal_error" });
});

const server = http.createServer(app);
server.keepAliveTimeout = 70000;
server.headersTimeout = 72000;

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_WS_BYTES });
server.on("upgrade", (req, socket, head) => {
  if (!isOriginAllowed(String(req.headers.origin || ""))) return socket.destroy();
  const reqUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (reqUrl.pathname !== "/ws" && reqUrl.pathname !== "/") return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
});

wss.on("connection", (ws, req) => {
  let boundId = "", clientEntry = null;
  const connNet = detectNetworkProfile({ headers: req?.headers || {}, query: {} });
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });
  ws.on("error", () => {});

  ws.on("message", (raw) => {
    let data = null;
    try { data = JSON.parse(String(raw)); } catch (_) { return; }
    if (!data?.type) return;

    if (data.type === "ping") {
      if (boundId) {
        markPeerActivity(boundId);
        setPeerPresenceRecord({ sanadId: boundId, mode: clientEntry?.presence || "online", platform: "mobile", ts: Date.now() });
      }
      try { ws.send(JSON.stringify({ type: "pong", ts: Date.now(), network: connNet.profile })); } catch (_) {}
      return;
    }

    if (data.type === "register_sanad" || data.type === "register") {
      if (boundId && onlineClients.has(boundId) && clientEntry) onlineClients.get(boundId).delete(clientEntry);
      const requestedId = normalizePeerId(data.sanadId || data.from);
      if (!requestedId) return;
      const tokenData = verifySessionToken(String(data.sessionToken || data.token || "").trim());
      if (STRICT_VERIFICATION && requestedId !== SUPPORT_LINE) {
        const contact = store.contacts[requestedId];
        const ver = normalizeVerification(contact?.verification);
        if (!tokenData || normalizePeerId(tokenData.sub) !== requestedId || !ver.verified || contact?.status === "suspended") {
          try { ws.send(JSON.stringify({ type: "auth_required", error: contact?.status === "suspended" ? "account_suspended" : "mandatory_verification_required", needsReverification: true })); } catch (_) {}
          return;
        }
      }
      boundId = requestedId;
      const priv = getPrivacyForPeer(boundId);
      const requestedPresence = normalizePresence(data.presence || data.mode);
      const presence = priv.hideOnlineStatus ? "invisible" : requestedPresence;
      const profile = normalizeNetworkProfile(data.networkProfile || connNet.profile);
      clientEntry = { ws, presence, networkProfile: profile };

      markPeerActivity(boundId);
      setPeerPresenceRecord({ sanadId: boundId, mode: presence, platform: data.platform || "mobile", ts: Date.now() });
      if (!onlineClients.has(boundId)) onlineClients.set(boundId, new Set());
      onlineClients.get(boundId).add(clientEntry);

      const deliveredInboxIds = new Set();
      for (const msg of (store.offlineInbox[boundId] || [])) {
        if (!msg?.id || deliveredInboxIds.has(msg.id)) continue;
        deliveredInboxIds.add(msg.id);
        try { ws.send(JSON.stringify({ type: "new_message", message: msg })); } catch (_) {}
        if (msg.from) {
          const indexed = messagesById.get(msg.id);
          if (indexed) {
            indexed.peerDelivered = true;
            if (!indexed.peerRead) { indexed.status = "✓✓"; indexed.deliveryStatus = "delivered"; }
          }
          broadcast({
            type: "delivery_receipt", id: msg.id, by: boundId, to: msg.from,
            peerDelivered: true, status: indexed?.peerRead ? "👁" : "✓✓",
            deliveryStatus: indexed?.peerRead ? "read" : "delivered", ts: Date.now()
          }, [msg.from]);
        }
      }
      delete store.offlineInbox[boundId];
      for (const notif of (store.offlineNotifications[boundId] || [])) { try { ws.send(JSON.stringify({ type: "app_notification", notification: notif })); } catch (_) {} }
      delete store.offlineNotifications[boundId];
      for (const sig of (pendingCallSignals.get(boundId) || [])) {
        try { ws.send(JSON.stringify({ type: "call_signal", signal: sig })); } catch (_) {}
        if (sig?.callId && sig?.from) flushIceCandidates(sig.callId, sig.from, [boundId]);
      }
      pendingCallSignals.delete(boundId);
      persistStore();

      if (presence === "online") {
        broadcast({ type: "presence_update", sanadId: boundId, mode: "online", presence: "online", online: true, lampColor: "green", activity: "idle", activityTo: "" }, null, { skipInvisible: true });
      }
      const rtc = buildIceServersConfig(profile);
      ws.send(JSON.stringify({
        type: "registered", sanadId: boundId, presence, online: presence === "online",
        networkProfile: profile, rtc, iceServers: rtc.iceServers, layout: LAYOUT_SAFE_CONFIG,
        presenceSnapshot: getPresenceSnapshotList()
      }));
      return;
    }

    if (data.type === "presence_update" || data.type === "presence_ping") {
      const targetId = normalizePeerId(data.sanadId || data.from || boundId);
      if (boundId && targetId && targetId !== boundId) return;
      const priv = getPrivacyForPeer(targetId);
      const presence = priv.hideOnlineStatus ? "invisible" : normalizePresence(data.presence || data.mode);
      if (boundId && targetId === boundId && clientEntry) {
        clientEntry.presence = presence;
        if (data.networkProfile) clientEntry.networkProfile = normalizeNetworkProfile(data.networkProfile);
      }
      if (targetId) {
        markPeerActivity(targetId);
        const prevAct = peerActivityState.get(targetId);
        let actState = prevAct?.state || "idle";
        let actTo = prevAct?.to || "";
        if (data.activity !== undefined) {
          actState = normalizeActivityState(data.activity);
          actTo = String(data.activityTo || prevAct?.to || "").trim();
          if (actState === "idle") {
            peerActivityState.delete(targetId);
            if (prevAct?.to) emitActivityToPeer(targetId, prevAct.to, "idle");
          } else {
            peerActivityState.set(targetId, { state: actState, to: actTo, updatedAt: Date.now() });
          }
        }
        const rec = setPeerPresenceRecord({ sanadId: targetId, mode: presence, platform: data.platform || "mobile", ts: Date.now() });
        if (presence === "online") {
          broadcast({ type: "presence_update", sanadId: targetId, presence, online: true, lampColor: "green", ...rec }, null, { skipInvisible: true });
          if (actState !== "idle" && actTo) emitActivityToPeer(targetId, actTo, actState);
        }
      }
      return;
    }

    if (data.type === "webrtc_offer" || data.type === "webrtc_answer" || data.type === "ice_candidate") {
      const from = getVerifiedWsSender(boundId, data.from), rawTo = String(data.to || "").trim();
      if (!from || !rawTo) return;
      if (!isGroupOrRoomId(rawTo) && isPeerBlocked(from, rawTo)) return;
      const targets = isGroupOrRoomId(rawTo) ? getGroupOrRoomMembers(rawTo).filter((m) => m !== from && !isPeerBlocked(from, m)) : [normalizePeerId(rawTo)].filter(Boolean);
      if (targets.length) broadcast({ ...data, from, to: rawTo }, targets);
      return;
    }

    if (data.type === "key_exchange") {
      const from = getVerifiedWsSender(boundId, data.from), to = normalizePeerId(data.to);
      if (from && to && data.pubKey && !isPeerBlocked(from, to)) broadcast({ type: "key_exchange", from, to, pubKey: data.pubKey }, [to]);
      return;
    }

    if (data.type === "typing") {
      const from = getVerifiedWsSender(boundId, data.from), rawTo = String(data.to || "").trim();
      if (!from || !rawTo || from === rawTo || clientEntry?.presence !== "online") return;
      const isGroup = isGroupOrRoomId(rawTo), to = isGroup ? rawTo : normalizePeerId(rawTo);
      if (!to) return;
      if (!isGroup && isPeerBlocked(from, to)) return;
      const requestedState = normalizeActivityState(data.activity || data.state || (data.active === false ? "idle" : "typing"));
      const active = data.active === false ? false : (requestedState !== "idle");
      const activity = active ? requestedState : "idle";
      markPeerActivity(from);
      if (active) peerActivityState.set(from, { state: activity, to, updatedAt: Date.now() });
      else peerActivityState.delete(from);
      emitActivityToPeer(from, to, activity);
      return;
    }

    if (data.type === "read_receipt") {
      const from = getVerifiedWsSender(boundId, data.from), to = normalizePeerId(data.to), msgId = String(data.id || "");
      const msg = msgId ? messagesById.get(msgId) : null;
      const priv = getPrivacyForPeer(from);
      if (msg) {
        msg.peerDelivered = true;
        if (priv.readReceipts) {
          msg.peerRead = true;
          msg.status = "👁";
          msg.deliveryStatus = "read";
        } else {
          msg.status = "✓✓";
          msg.deliveryStatus = "delivered";
        }
        persistStore();
      }
      if (from && to) {
        broadcast({
          type: priv.readReceipts ? "read_receipt" : "delivery_receipt",
          from, by: from, to, id: msgId, peerDelivered: true, peerRead: Boolean(msg?.peerRead),
          status: priv.readReceipts ? "👁" : "✓✓",
          deliveryStatus: priv.readReceipts ? "read" : "delivered"
        }, [to]);
      }
      return;
    }

    if (data.type === "edit_message") {
      const id = String(data.id || "").trim(), msg = messagesById.get(id), actor = getVerifiedWsSender(boundId, data.from);
      if (!msg || !actor || normalizePeerId(msg.from) !== actor) {
        try { ws.send(JSON.stringify({ type: "edit_denied", id, error: "forbidden_edit_not_sender" })); } catch (_) {}
        return;
      }
      const nextText = String(data.text ?? "").trim().slice(0, 8000);
      if (!nextText) return;
      msg.text = nextText; msg.edited = true; msg.editedAt = Date.now();
      persistStore();
      broadcast({ type: "edit_message", id, from: actor, text: msg.text, to: msg.to, edited: true }, isGroupOrRoomId(msg.to) ? getGroupOrRoomMembers(msg.to) : [msg.from, msg.to]);
      return;
    }

    if (data.type === "reaction_update") {
      const id = String(data.id || "").trim(), msg = messagesById.get(id), actor = getVerifiedWsSender(boundId, data.from);
      if (msg && actor) {
        msg.reactions = data.reactions && typeof data.reactions === "object" ? data.reactions : {};
        persistStore();
        broadcast({ type: "reaction_update", id, from: actor, reactions: msg.reactions, to: msg.to }, isGroupOrRoomId(msg.to) ? getGroupOrRoomMembers(msg.to) : [msg.from, msg.to]);
      }
      return;
    }

    if (data.type === "delete_message") {
      const id = String(data.id || "").trim(), msg = messagesById.get(id);
      if (msg) {
        const actor = getVerifiedWsSender(boundId, data.from);
        const space = isGroupOrRoomId(msg.to) ? (findGroupById(msg.to) || findRoomByCode(msg.to)) : null;
        const allowed = new Set(isGroupOrRoomId(msg.to) ? [...getGroupOrRoomMembers(msg.to), SUPPORT_LINE] : [msg.from, msg.to, SUPPORT_LINE]);
        if (!actor || !allowed.has(actor)) return;
        if (isGroupOrRoomId(msg.to) && normalizePeerId(msg.from) !== actor && !isSpaceAdmin(space, actor)) return;
        store.messages = store.messages.filter((m) => m.id !== id); messagesById.delete(id); persistStore();
        broadcast({ type: "delete_message", id, by: actor, to: msg.to }, isGroupOrRoomId(msg.to) ? getGroupOrRoomMembers(msg.to) : [msg.from, msg.to]);
      }
      return;
    }

    if ((data.type === "new_message" || data.type === "chat") && (data.message || data.text)) {
      const rawMsg = data.message || data, verifiedFrom = getVerifiedWsSender(boundId, rawMsg.from);
      if (verifiedFrom) {
        const out = storeAndDeliverMessage({ ...rawMsg, from: verifiedFrom }, ws);
        if (out.error) {
          try { ws.send(JSON.stringify({ type: "message_error", id: rawMsg.id || "", error: out.error })); } catch (_) {}
        }
      }
      return;
    }

    if (data.type === "call_signal" && data.signal) {
      const rawTo = String(data.signal.to || "").trim(), from = getVerifiedWsSender(boundId, data.signal.from);
      if (!from || !rawTo) return;
      const callKind = (data.signal.callKind || data.signal.kind) === "video" ? "video" : "audio";
      const rtc = buildIceServersConfig(data.signal.networkProfile || clientEntry?.networkProfile || connNet.profile);
      if (isGroupOrRoomId(rawTo)) {
        const members = getGroupOrRoomMembers(rawTo).filter((m) => m !== from && !isPeerBlocked(from, m));
        const sig = { ...data.signal, from, to: rawTo, kind: callKind, callKind, videoMode: data.signal.videoMode || (callKind === "video" ? "live_in_chat" : "audio_only"), direct: true, iceServers: rtc.iceServers, androidSafeVideo: rtc.androidSafeVideo, fromName: resolveDisplayName(from, rawTo) };
        applyCallLifecycle(sig);
        broadcast({ type: "call_signal", signal: sig }, members);
        if (sig.action === "offer" || sig.action === "start" || sig.action === "group_join") {
          for (const m of members) deliverNotificationToPeer(m, buildAppNotification({ kind: "call", from, to: m, threadId: rawTo, title: `${callKind === "video" ? "مكالمة فيديو جماعية" : "مكالمة صوتية جماعية"} (${rawTo})`, body: `من ${resolveDisplayName(from, m)}`, callKind, callId: sig.callId, ring: true }));
        }
        return;
      }
      const to = normalizePeerId(rawTo);
      if (!to || isPeerBlocked(from, to)) return;
      const callId = String(data.signal.callId || `call_${from}_${to}`);
      const sig = { ...data.signal, callId, kind: callKind, callKind, videoMode: data.signal.videoMode || (callKind === "video" ? "live_in_chat" : "audio_only"), direct: true, iceServers: rtc.iceServers, androidSafeVideo: rtc.androidSafeVideo, from, to, fromName: resolveDisplayName(from, to), toName: resolveDisplayName(to, from) };
      applyCallLifecycle(sig);
      if (sig.action === "offer" || sig.action === "start") {
        deliverNotificationToPeer(to, buildAppNotification({ kind: "call", from, to, threadId: from, callKind, callId, ring: true }));
        const delivered = broadcast({ type: "call_signal", signal: sig }, [to]) > 0;
        if (!delivered) { queueCallSignalForPeer(to, sig); const sess = activeCalls.get(callId); if (sess) sess.state = "queued"; }
        return;
      }
      if (sig.action === "candidate" && sig.candidate) {
        const delivered = broadcast({ type: "call_signal", signal: sig }, [to]) > 0;
        if (!delivered) queueIceCandidate(callId, from, sig.candidate);
        return;
      }
      const delivered = broadcast({ type: "call_signal", signal: sig }, [to]) > 0;
      if (!delivered && ["answer", "accept", "ringing_ack", "call_ack", "end", "reject", "keyframe_request", "ice_restart"].includes(sig.action)) queueCallSignalForPeer(to, sig);
    }
  });

  ws.on("close", () => {
    if (boundId && onlineClients.has(boundId) && clientEntry) {
      onlineClients.get(boundId).delete(clientEntry);
      if (!onlineClients.get(boundId).size) {
        const prevAct = peerActivityState.get(boundId);
        onlineClients.delete(boundId);
        peerActivityState.delete(boundId);
        if (prevAct?.to) emitActivityToPeer(boundId, prevAct.to, "idle");
        const priv = getPrivacyForPeer(boundId);
        const rec = setPeerPresenceRecord({ sanadId: boundId, mode: "offline", ts: Date.now() });
        if (rec && !priv.hideOnlineStatus) {
          broadcast({ type: "presence_update", sanadId: boundId, mode: "offline", presence: "offline", online: false, lampColor: "gray", activity: "idle", activityTo: "" }, null, { skipInvisible: true });
        }
      }
    }
  });
});

function processScheduledMessages() {
  const now = Date.now();
  const due = store.scheduledMessages.filter((s) => s.status === "pending" && Number(s.deliverAt || 0) <= now);
  if (!due.length) return;
  for (const item of due) {
    item.status = "sent";
    item.sentAt = now;
    storeAndDeliverMessage({ id: item.id, from: item.from, to: item.to, text: item.text, ts: now }, null);
  }
  store.scheduledMessages = store.scheduledMessages.filter((s) => s.status === "pending").concat(due.slice(-100));
  persistStore();
}

const wsHeartbeat = setInterval(() => {
  wss.clients.forEach((client) => { if (client.isAlive === false) return client.terminate(); client.isAlive = false; try { client.ping(); } catch (_) {} });
}, 25000);
wsHeartbeat.unref?.();

const pruneTimer = setInterval(() => {
  pruneExpiredMessages();
  processScheduledMessages();
}, 15_000);
pruneTimer.unref?.();

function shutdown(signal) {
  console.log(`Received ${signal}, shutting down...`);
  clearInterval(wsHeartbeat); clearInterval(pruneTimer);
  for (const s of activeCalls.values()) { if (s.ringTimer) clearTimeout(s.ringTimer); }
  activeCalls.clear(); flushStoreSync();
  try { wss.close(() => {}); } catch (_) {}
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref?.();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("unhandledRejection", (reason) => { console.error("Unhandled Rejection:", reason); });
process.on("uncaughtException", (err) => { console.error("Uncaught Exception:", err?.message || err); flushStoreSync(); });

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD Unified Server ${APP_BUILD_VERSION} listening on :${PORT} (DATA_DIR=${DATA_DIR}, AUDIO_UPLOAD_DIR=${AUDIO_UPLOAD_DIR}, pushEnabled=${pushEnabled})`);
});
