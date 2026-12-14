"use strict";

const http = require("http");
const https = require("https");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const HOST = String(process.env.HOST || "0.0.0.0").trim();
const ROOT_DIR = process.cwd();
const STUDIO_PUBLIC_DIR = path.join(ROOT_DIR, "sanad-unified-studio", "public");
const CORE_PUBLIC_DIR = path.join(ROOT_DIR, "public");
const SANAD_CORE_DIR = path.join(ROOT_DIR, "sanad-core");
const STORE_PATH = path.join(ROOT_DIR, "sanad-store.json");

const RESERVED_SUPPORT_NUMBER = "8888";
const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const SAVE_DEBOUNCE_MS = 250;
const WS_HEARTBEAT_MS = 30 * 1000;
const OTP_SWEEP_MS = 60 * 1000;

const SUPPORTED_TABS = [
  "messages",
  "contacts",
  "business",
  "accounting_docs",
  "consultations",
  "education",
  "calls",
  "groups",
  "closed_rooms",
  "sanad_ai",
  "subscription",
  "instructions",
  "settings"
];

const SUPPORTED_NAV_MODES = [
  "user_choice",
  "touch_swipe_dock",
  "settings_selector",
  "compact_bar"
];

const BLOCKED_STATIC_FILES = new Set([
  ".env",
  ".env.local",
  ".env.production",
  "sanad-store.json",
  "package.json",
  "package-lock.json",
  "server.js"
]);

const PRIMARY_SERVER_URL = String(
  process.env.SANAD_PRIMARY_URL || "https://my-server-t0s5.onrender.com"
)
  .trim()
  .replace(/\/+$/, "");

const SELF_PUBLIC_URL = String(process.env.SANAD_SELF_URL || "")
  .trim()
  .replace(/\/+$/, "");

const PEER_NODES = Array.from(
  new Set(
    String(process.env.SANAD_PEER_NODES || PRIMARY_SERVER_URL)
      .split(",")
      .map((u) => u.trim().replace(/\/+$/, ""))
      .filter((u) => /^https?:\/\//i.test(u))
  )
);

const OTP_WEBHOOK_URL = String(process.env.SANAD_OTP_WEBHOOK_URL || "").trim();
const OTP_SMS_WEBHOOK_URL = String(process.env.SANAD_SMS_WEBHOOK_URL || "").trim();
const OTP_EMAIL_WEBHOOK_URL = String(process.env.SANAD_EMAIL_WEBHOOK_URL || "").trim();
const OTP_VOICE_WEBHOOK_URL = String(process.env.SANAD_VOICE_WEBHOOK_URL || "").trim();

const RADIO_PLAYLIST = {
  module: "sanad-radio-playlist",
  scope: "client-isolated",
  version: "2.6",
  basePath: "/radio/",
  continuousLoop: true,
  channelOwner: "sanad-main-wave",
  items: [
    {
      id: "track-01",
      title: "راديو سند -- المقطع الصوتي الأول (track-01.mp3)",
      type: "audio",
      src: "/radio/track-01.mp3"
    },
    {
      id: "track-02",
      title: "راديو سند -- المقطع الصوتي الثاني (track-02.mp3)",
      type: "audio",
      src: "/radio/track-02.mp3"
    },
    {
      id: "track-03",
      title: "راديو سند -- المقطع الصوتي الثالث (track-03.mp3)",
      type: "audio",
      src: "/radio/track-03.mp3"
    },
    {
      id: "track-04",
      title: "راديو سند -- المقطع الصوتي الرابع (track-04.mp3)",
      type: "audio",
      src: "/radio/track-04.mp3"
    }
  ]
};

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
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8"
};

const TIER_CONFIG = {
  TIER_1: {
    key: "TIER_1",
    priceUsd: 1,
    labelAr: "الفئة 1 ($1)",
    prefix: "SN1",
    roomCapacity: 0,
    cloudEnabled: false,
    encryptedCalls: true,
    groupVideoCalls: false
  },
  TIER_2: {
    key: "TIER_2",
    priceUsd: 2,
    labelAr: "الفئة 2 ($2)",
    prefix: "SN2",
    roomCapacity: 150,
    cloudEnabled: true,
    encryptedCalls: true,
    groupVideoCalls: true
  },
  TIER_2_5: {
    key: "TIER_2_5",
    priceUsd: 2.5,
    labelAr: "الفئة 2.5 ($2.5)",
    prefix: "SN25",
    roomCapacity: 250,
    cloudEnabled: true,
    encryptedCalls: true,
    groupVideoCalls: true
  },
  TIER_5: {
    key: "TIER_5",
    priceUsd: 5,
    labelAr: "الفئة 5 ($5)",
    prefix: "SN50",
    roomCapacity: 500,
    cloudEnabled: true,
    encryptedCalls: true,
    groupVideoCalls: true
  },
  TIER_10_VIP: {
    key: "TIER_10_VIP",
    priceUsd: 10,
    labelAr: "الفئة 10 VIP ($10)",
    prefix: "SNVIP",
    roomCapacity: 1000,
    cloudEnabled: true,
    encryptedCalls: true,
    groupVideoCalls: true
  }
};

function toAsciiDigits(input) {
  return String(input || "").replace(/[٠-٩]/g, (d) =>
    String(d.charCodeAt(0) - 1632)
  );
}

function normalizeCode(code) {
  return toAsciiDigits(code).replace(/\D/g, "").slice(0, 8).trim();
}

function normalizeCardNumber(cardNumber) {
  return String(cardNumber || "").trim();
}

function resolveTierKey(rawTier) {
  const input = String(rawTier || "").trim().toUpperCase();
  if (TIER_CONFIG[input]) return input;
  if (input === "1" || input === "$1" || input === "1$" || input === "POP") return "TIER_1";
  if (input === "2" || input === "$2" || input === "2$") return "TIER_2";
  if (input === "2.5" || input === "$2.5" || input === "2.5$" || input === "BET") return "TIER_2_5";
  if (input === "5" || input === "$5" || input === "5$" || input === "T3") return "TIER_5";
  if (input === "10" || input === "$10" || input === "10$" || input === "10_VIP" || input === "VIP") {
    return "TIER_10_VIP";
  }
  return "TIER_1";
}

function normalizeTabKey(rawTab) {
  const tab = String(rawTab || "").trim().toLowerCase();
  if (tab === "accounts") return "accounting_docs";
  if (tab === "mobility") return "business";
  if (tab === "groups_channels") return "groups";
  if (tab === "tiers") return "subscription";
  return SUPPORTED_TABS.includes(tab) ? tab : "messages";
}

function normalizeNavMode(rawMode) {
  const mode = String(rawMode || "").trim().toLowerCase();
  return SUPPORTED_NAV_MODES.includes(mode) ? mode : "user_choice";
}

function isForbiddenGeneratedNumber(numStr) {
  const s = String(numStr || "").trim();
  if (!s) return true;
  if (s === RESERVED_SUPPORT_NUMBER) return true;
  if (/10{5,}1/.test(s)) return true;
  return false;
}

function safeStatFile(filePath) {
  try {
    if (!filePath) return null;
    const st = fs.statSync(filePath);
    return st.isFile() ? st : null;
  } catch (_) {
    return null;
  }
}

function createInitialStore() {
  return {
    cards: [],
    contacts: [],
    ledgerDocs: [],
    inventoryItems: [],
    marketplaceProducts: [],
    familyRequests: [],
    secretariatDrafts: [],
    otps: {},
    dispatches: [],
    syncEvents: [],
    deletedForMe: {},
    messages: [
      {
        id: "msg-init-1",
        threadId: "general",
        senderId: RESERVED_SUPPORT_NUMBER,
        senderName: "SANAD",
        countryCode: "YE",
        text: "مرحباً بك في منظومة SANAD — جميع رسائلك وبياناتك محفوظة على جهازك ويمكنك تصفحها حتى بدون إنترنت.",
        recordingPolicy: "sender_only",
        deliveryStatus: "delivered",
        createdAt: new Date().toISOString()
      }
    ],
    closedRooms: [],
    activeCalls: {},
    docFaxes: [],
    mobilityBookings: [],
    medicalConsultations: [],
    aiSupportLogs: [],
    preferences: {
      language: "ar",
      preferredTab: "messages",
      navMode: "user_choice",
      showTopStatusDetails: false,
      autoPlayRadio: false,
      customTabsOrder: SUPPORTED_TABS.slice(),
      userTabChoices: {}
    },
    presence: {}
  };
}

function sanitizeStoreData(raw) {
  const base = createInitialStore();
  if (!raw || typeof raw !== "object") return base;

  const filteredCards = Array.isArray(raw.cards)
    ? raw.cards
        .filter((c) => c && !isForbiddenGeneratedNumber(c.cardNumber))
        .slice(-500)
    : base.cards;

  const mergedPrefs =
    raw.preferences && typeof raw.preferences === "object"
      ? { ...base.preferences, ...raw.preferences }
      : base.preferences;
  mergedPrefs.preferredTab = normalizeTabKey(mergedPrefs.preferredTab);
  mergedPrefs.navMode = normalizeNavMode(mergedPrefs.navMode);
  mergedPrefs.showTopStatusDetails = Boolean(mergedPrefs.showTopStatusDetails);
  mergedPrefs.autoPlayRadio = Boolean(mergedPrefs.autoPlayRadio);
  mergedPrefs.customTabsOrder = Array.isArray(mergedPrefs.customTabsOrder)
    ? mergedPrefs.customTabsOrder
        .map(normalizeTabKey)
        .filter((v, i, a) => a.indexOf(v) === i)
    : SUPPORTED_TABS.slice();
  mergedPrefs.userTabChoices =
    raw.preferences &&
    raw.preferences.userTabChoices &&
    typeof raw.preferences.userTabChoices === "object"
      ? raw.preferences.userTabChoices
      : {};

  return {
    cards: filteredCards,
    contacts: Array.isArray(raw.contacts) ? raw.contacts.slice(-1000) : [],
    ledgerDocs: Array.isArray(raw.ledgerDocs) ? raw.ledgerDocs.slice(-1000) : [],
    inventoryItems: Array.isArray(raw.inventoryItems)
      ? raw.inventoryItems.slice(-500)
      : [],
    marketplaceProducts: Array.isArray(raw.marketplaceProducts)
      ? raw.marketplaceProducts.slice(-500)
      : [],
    familyRequests: Array.isArray(raw.familyRequests)
      ? raw.familyRequests.slice(-500)
      : [],
    secretariatDrafts: Array.isArray(raw.secretariatDrafts)
      ? raw.secretariatDrafts.slice(-500)
      : [],
    otps: raw.otps && typeof raw.otps === "object" ? raw.otps : {},
    dispatches: Array.isArray(raw.dispatches) ? raw.dispatches.slice(-500) : [],
    syncEvents: Array.isArray(raw.syncEvents) ? raw.syncEvents.slice(-300) : [],
    deletedForMe:
      raw.deletedForMe && typeof raw.deletedForMe === "object"
        ? raw.deletedForMe
        : {},
    messages: Array.isArray(raw.messages) ? raw.messages.slice(-500) : base.messages,
    closedRooms: Array.isArray(raw.closedRooms)
      ? raw.closedRooms.slice(-300)
      : [],
    activeCalls:
      raw.activeCalls && typeof raw.activeCalls === "object"
        ? raw.activeCalls
        : {},
    docFaxes: Array.isArray(raw.docFaxes) ? raw.docFaxes.slice(-300) : [],
    mobilityBookings: Array.isArray(raw.mobilityBookings)
      ? raw.mobilityBookings.slice(-300)
      : [],
    medicalConsultations: Array.isArray(raw.medicalConsultations)
      ? raw.medicalConsultations.slice(-300)
      : [],
    aiSupportLogs: Array.isArray(raw.aiSupportLogs)
      ? raw.aiSupportLogs.slice(-300)
      : [],
    preferences: mergedPrefs,
    presence: raw.presence && typeof raw.presence === "object" ? raw.presence : {}
  };
}

function loadStore() {
  try {
    if (safeStatFile(STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
      return sanitizeStoreData(parsed);
    }
  } catch (_) {}
  const initial = createInitialStore();
  saveStoreNow(initial);
  return initial;
}

function saveStoreNow(targetStore) {
  try {
    const tmpPath = `${STORE_PATH}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmpPath, JSON.stringify(targetStore, null, 2), "utf8");
    fs.renameSync(tmpPath, STORE_PATH);
  } catch (_) {
    try {
      fs.writeFileSync(STORE_PATH, JSON.stringify(targetStore, null, 2), "utf8");
    } catch (_) {}
  }
}

const store = loadStore();
let saveTimer = null;

function scheduleSaveStore() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveStoreNow(store);
  }, SAVE_DEBOUNCE_MS);
}

function flushStore() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  saveStoreNow(store);
}

// تنظيف دوري لرموز التحقق المنتهية الصلاحية لمنع تضخم ملف التخزين
function sweepExpiredOtps() {
  if (!store.otps || typeof store.otps !== "object") return;
  const now = Date.now();
  let removed = 0;
  for (const key of Object.keys(store.otps)) {
    const entry = store.otps[key];
    if (!entry || now > Number(entry.expiresAt || 0)) {
      delete store.otps[key];
      removed += 1;
    }
  }
  if (removed > 0) {
    scheduleSaveStore();
  }
}

const otpSweepInterval = setInterval(sweepExpiredOtps, OTP_SWEEP_MS);
if (otpSweepInterval.unref) otpSweepInterval.unref();

const seenRelayIds = new Set();
function markRelaySeen(relayId) {
  if (!relayId) return false;
  if (seenRelayIds.has(relayId)) return true;
  seenRelayIds.add(relayId);
  if (seenRelayIds.size > 1000) {
    const first = seenRelayIds.values().next().value;
    seenRelayIds.delete(first);
  }
  return false;
}

// عداد تسلسل تصاعدي صارم لا يتراجع أبداً لضمان دقة المزامنة
let lastSyncSeq = Math.max(
  Date.now(),
  ...(store.syncEvents || []).map((e) => Number(e && e.seq ? e.seq : 0))
);

function nextMonotonicSeq() {
  const now = Date.now();
  lastSyncSeq = now > lastSyncSeq ? now : lastSyncSeq + 1;
  return lastSyncSeq;
}

function recordSyncEvent(ev) {
  if (!ev || typeof ev !== "object") return;
  const entry = Object.assign(
    {
      seq: nextMonotonicSeq(),
      at: new Date().toISOString()
    },
    ev
  );
  store.syncEvents.push(entry);
  if (store.syncEvents.length > 300) {
    store.syncEvents = store.syncEvents.slice(-300);
  }
}

function setSecurityAndCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Sanad-Relay, X-Sanad-Relay-Id, X-Sanad-Client"
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
}

function sendJson(res, statusCode, payload) {
  if (res.headersSent) return;
  setSecurityAndCorsHeaders(res);
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function serveFile(req, res, filePath) {
  const stat = safeStatFile(filePath);
  if (!stat) return false;

  const baseName = path.basename(filePath).toLowerCase();
  if (BLOCKED_STATIC_FILES.has(baseName)) {
    return false;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const range = req && req.headers && req.headers.range;

  setSecurityAndCorsHeaders(res);

  if (range && /^bytes=\d*-\d*$/.test(range)) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parts[0] ? parseInt(parts[0], 10) : 0;
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end && end < stat.size) {
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
        "Content-Type": contentType
      });
      const stream = fs.createReadStream(filePath, { start, end });
      stream.on("error", () => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      stream.pipe(res);
      return true;
    }
  }

  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": stat.size,
    "Accept-Ranges": "bytes"
  });
  const stream = fs.createReadStream(filePath);
  stream.on("error", () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
  return true;
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    let totalBytes = 0;
    let tooLarge = false;

    req.on("data", (chunk) => {
      if (tooLarge) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        tooLarge = true;
        chunks.length = 0;
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (tooLarge) return resolve({ __payloadTooLarge: true });
      if (!chunks.length) return resolve({});
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(JSON.parse(raw));
      } catch (_) {
        resolve({});
      }
    });

    req.on("error", () => resolve({}));
  });
}

function postJsonWebhook(targetUrl, bodyObj, timeoutMs = 3500) {
  return new Promise((resolve) => {
    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) return resolve(false);
    try {
      const parsed = new URL(targetUrl);
      const client = parsed.protocol === "https:" ? https : http;
      const rawData = JSON.stringify(bodyObj);
      const req = client.request(
        {
          hostname: parsed.hostname,
          port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
          path: `${parsed.pathname}${parsed.search}`,
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Content-Length": Buffer.byteLength(rawData)
          },
          timeout: timeoutMs
        },
        (res) => {
          res.resume();
          resolve(res.statusCode >= 200 && res.statusCode < 300);
        }
      );
      req.on("timeout", () => {
        req.destroy();
        resolve(false);
      });
      req.on("error", () => resolve(false));
      req.write(rawData);
      req.end();
    } catch (_) {
      resolve(false);
    }
  });
}

async function dispatchOtpToGateway({
  target,
  channel,
  code,
  tier,
  countryCode,
  subscriberName,
  clientCode
}) {
  const payload = {
    platform: "SANAD",
    target,
    channel,
    otpCode: code,
    clientCode: clientCode || "",
    tier,
    countryCode,
    subscriberName,
    sentAt: new Date().toISOString()
  };

  if (channel === "email" && OTP_EMAIL_WEBHOOK_URL) {
    return postJsonWebhook(OTP_EMAIL_WEBHOOK_URL, payload);
  }
  if (channel === "sms" && OTP_SMS_WEBHOOK_URL) {
    return postJsonWebhook(OTP_SMS_WEBHOOK_URL, payload);
  }
  if (
    (channel === "voice_call" || channel === "server_call" || channel === "call") &&
    OTP_VOICE_WEBHOOK_URL
  ) {
    return postJsonWebhook(OTP_VOICE_WEBHOOK_URL, payload);
  }
  if (OTP_WEBHOOK_URL) {
    return postJsonWebhook(OTP_WEBHOOK_URL, payload);
  }
  return false;
}

function resolveClientHtml() {
  const candidates = [
    path.join(CORE_PUBLIC_DIR, "client.html"),
    path.join(SANAD_CORE_DIR, "client.html"),
    path.join(STUDIO_PUBLIC_DIR, "client.html"),
    path.join(ROOT_DIR, "client.html"),
    path.join(ROOT_DIR, "index.html")
  ];
  return candidates.find((p) => Boolean(safeStatFile(p))) || null;
}

function resolveClientRootHtml() {
  const candidates = [
    path.join(CORE_PUBLIC_DIR, "index.html"),
    path.join(ROOT_DIR, "index.html"),
    path.join(SANAD_CORE_DIR, "client.html"),
    path.join(CORE_PUBLIC_DIR, "client.html"),
    path.join(ROOT_DIR, "client.html")
  ];
  return candidates.find((p) => Boolean(safeStatFile(p))) || null;
}

function resolveStudioHtml() {
  const candidates = [
    path.join(STUDIO_PUBLIC_DIR, "studio-v28-index.html"),
    path.join(STUDIO_PUBLIC_DIR, "index.html"),
    path.join(ROOT_DIR, "studio-v28-index.html")
  ];
  return candidates.find((p) => Boolean(safeStatFile(p))) || null;
}

function resolveRadioTrackFile(trackFileName) {
  const safeName = path
    .basename(String(trackFileName || ""))
    .replace(/[^a-zA-Z0-9._-]/g, "");
  if (!safeName) return null;
  const candidates = [
    path.join(CORE_PUBLIC_DIR, "radio", safeName),
    path.join(ROOT_DIR, "radio", safeName),
    path.join(SANAD_CORE_DIR, "radio", safeName),
    path.join(STUDIO_PUBLIC_DIR, "radio", safeName)
  ];
  return candidates.find((p) => Boolean(safeStatFile(p))) || null;
}

function normalizeCountryCode(rawCode) {
  const code = String(rawCode || "YE").trim().toUpperCase();
  return /^[A-Z]{2,3}$/.test(code) ? code : "YE";
}

function generateSystemCardNumber(tierKey, countryCode, preferredNumber = "") {
  const cfg = TIER_CONFIG[tierKey] || TIER_CONFIG.TIER_1;
  const cc = normalizeCountryCode(countryCode);
  const existing = new Set((store.cards || []).map((c) => String(c.cardNumber)));

  const cleanPref = String(preferredNumber || "").trim();
  if (cleanPref && !isForbiddenGeneratedNumber(cleanPref) && !existing.has(cleanPref)) {
    return cleanPref;
  }

  for (let i = 0; i < 400; i += 1) {
    const seq = String(crypto.randomInt(20000001, 99999999));
    const candidate = `${cfg.prefix}-${cc}-${seq}`;
    if (!isForbiddenGeneratedNumber(candidate) && !existing.has(candidate)) {
      return candidate;
    }
  }
  return `${cfg.prefix}-${cc}-${String(crypto.randomInt(20000001, 99999999))}`;
}

function createRadioToneWavBuffer(durationSec = 2, sampleRate = 8000) {
  const numSamples = Math.max(1600, Math.floor(durationSec * sampleRate));
  const dataSize = numSamples;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i += 1) {
    const t = i / sampleRate;
    const sample = Math.round(
      128 + 18 * Math.sin(2 * Math.PI * 440 * t) * Math.sin(Math.PI * (t / durationSec))
    );
    buf[44 + i] = Math.max(0, Math.min(255, sample));
  }
  return buf;
}

function maskRecipientTarget(target) {
  const s = String(target || "").trim();
  if (!s) return "client-channel";
  if (s.includes("@")) {
    const [user, domain] = s.split("@");
    return `${(user || "").slice(0, 2)}***@${domain || "mail"}`;
  }
  return `${s.slice(0, 4)}***${s.slice(-2)}`;
}

function isSelfPeerUrl(urlStr) {
  try {
    const target = new URL(urlStr);
    if (SELF_PUBLIC_URL) {
      const selfUrl = new URL(SELF_PUBLIC_URL);
      if (target.origin === selfUrl.origin) return true;
    }
    if (target.hostname === "localhost" || target.hostname === "127.0.0.1") {
      return Number(target.port || 80) === PORT;
    }
    return false;
  } catch (_) {
    return false;
  }
}

async function relayToPeerNodes(relPath, payload) {
  if (!PEER_NODES.length || typeof fetch !== "function") return;
  const cleanPath = relPath.startsWith("/") ? relPath : `/${relPath}`;
  const relayId =
    payload && payload.relayId
      ? String(payload.relayId)
      : `rel-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
  const bodyToSend = Object.assign({}, payload, { relayId, relayed: true });

  await Promise.allSettled(
    PEER_NODES.filter((baseUrl) => !isSelfPeerUrl(baseUrl)).map(async (baseUrl) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2500);
      try {
        await fetch(`${baseUrl}${cleanPath}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Sanad-Relay": "1",
            "X-Sanad-Relay-Id": relayId
          },
          body: JSON.stringify(bodyToSend),
          signal: ctrl.signal
        });
      } catch (_) {
      } finally {
        clearTimeout(timer);
      }
    })
  );
}

function buildAiTechnicalSupportReply({ question, section, networkMode }) {
  const cleanQ = String(question || "").trim();
  const secLabel = section || "general";
  const netLabel = networkMode || "standard";
  const steps = [
    `1. الفئة والبطاقة (${secLabel}): يختار العميل الفئة المناسبة ثم يصدر البطاقة والرمز، مع حفظ البيانات محلياً على جهاز العميل وتفعيل الرفع السحابي للباقات السحابية ($2 فأعلى).`,
    `2. الرسائل والمرفقات (${netLabel}): يدعم نظام المراسلة إرسال النصوص والملفات والتسجيلات الصوتية والرسائل لمرة واحدة (1x) وحذف الرسائل لدى المرسل أو من الطرفين.`,
    "3. الأقسام والتخصيص: يدعم النظام إعادة ترتيب التبويبات وتبديل المظهر واللغة مع الحفاظ على جميع البيانات والمستندات والطلبات المنزلية."
  ];
  return `المساعد الذكي والتقني لمنظومة SANAD:\n${cleanQ ? `الاستفسار: ${cleanQ}\n` : ""}${steps.join("\n")}`;
}

function issueTierCard({
  tier,
  countryCode,
  subscriberName,
  email,
  phone,
  segment,
  code,
  cardNumber: preferredNumber
}) {
  const tierKey = resolveTierKey(tier);
  const cfg = TIER_CONFIG[tierKey] || TIER_CONFIG.TIER_1;
  const cc = normalizeCountryCode(countryCode);
  const cardNumber = generateSystemCardNumber(tierKey, cc, preferredNumber);
  const card = {
    cardNumber,
    code: normalizeCode(code || ""),
    tier: tierKey,
    segment: String(segment || "").trim(),
    priceUsd: cfg.priceUsd,
    tierLabelAr: cfg.labelAr,
    roomCapacity: cfg.roomCapacity,
    cloudEnabled: cfg.cloudEnabled,
    encryptedCalls: cfg.encryptedCalls,
    groupVideoCalls: cfg.groupVideoCalls,
    countryCode: cc,
    subscriberName: String(subscriberName || "مستخدم سَنَد").trim(),
    email: String(email || "").trim(),
    phone: String(phone || "").trim(),
    contact: String(phone || email || "").trim(),
    activationMode: "trial_system_active",
    status: "active",
    issuedAt: new Date().toISOString()
  };
  store.cards.unshift(card);
  if (store.cards.length > 500) store.cards = store.cards.slice(0, 500);
  flushStore();
  return card;
}

function filterMessagesForUser(messagesList, viewerId) {
  const hiddenSet = new Set(
    viewerId && Array.isArray(store.deletedForMe[viewerId])
      ? store.deletedForMe[viewerId].map(String)
      : []
  );
  return (messagesList || []).filter((m) => m && !hiddenSet.has(String(m.id)));
}

function performMessageDeletion({ messageId, scope = "both", userId = "" }) {
  const cleanId = String(messageId || "").trim();
  if (!cleanId) return { ok: false, message: "معرّف الرسالة مطلوب." };

  const cleanScope = scope === "me" || scope === "sender_only" ? "me" : "both";

  if (cleanScope === "me" && userId) {
    if (!Array.isArray(store.deletedForMe[userId])) {
      store.deletedForMe[userId] = [];
    }
    if (!store.deletedForMe[userId].includes(cleanId)) {
      store.deletedForMe[userId].push(cleanId);
      if (store.deletedForMe[userId].length > 1000) {
        store.deletedForMe[userId] = store.deletedForMe[userId].slice(-1000);
      }
    }
    scheduleSaveStore();
    return { ok: true, deleted: true, scope: "me", messageId: cleanId };
  }

  const beforeLen = store.messages.length;
  store.messages = store.messages.filter((m) => String(m.id) !== cleanId);
  const removed = store.messages.length !== beforeLen;

  recordSyncEvent({ type: "message_deleted", messageId: cleanId, scope: "both" });
  scheduleSaveStore();
  broadcastEvent({ type: "message_deleted", messageId: cleanId, scope: "both" });

  return {
    ok: true,
    deleted: true,
    removedFromStore: removed,
    scope: "both",
    messageId: cleanId
  };
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(
    req.url || "/",
    `http://${req.headers.host || "localhost"}`
  );
  let pathname = parsedUrl.pathname;
  try {
    pathname = decodeURIComponent(pathname);
  } catch (_) {}

  if (req.method === "OPTIONS") {
    setSecurityAndCorsHeaders(res);
    res.writeHead(204);
    return res.end();
  }

  if (pathname === "/api/health" && req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      service: "SANAD Unified Server",
      primaryServer: PRIMARY_SERVER_URL,
      reservedSupportNumber: RESERVED_SUPPORT_NUMBER,
      supportedTabs: SUPPORTED_TABS,
      supportedNavModes: SUPPORTED_NAV_MODES,
      uptimeSec: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      peerNodes: PEER_NODES,
      clientReady: Boolean(resolveClientHtml()),
      rootClientReady: Boolean(resolveClientRootHtml()),
      studioReady: Boolean(resolveStudioHtml()),
      radioPlaylistModule: RADIO_PLAYLIST.module
    });
  }

  if (pathname === "/api/nodes/status" && req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      primaryServer: PRIMARY_SERVER_URL,
      peerNodes: PEER_NODES,
      activeConnections: wss.clients.size,
      activeCallsCount: Object.keys(store.activeCalls || {}).length,
      checkedAt: new Date().toISOString()
    });
  }

  if (pathname === "/api/sync/events" && req.method === "GET") {
    const sinceRaw = String(parsedUrl.searchParams.get("since") || "").trim();
    const viewerId = String(parsedUrl.searchParams.get("viewerId") || "").trim();
    const sinceNum = sinceRaw && /^\d+$/.test(sinceRaw) ? Number(sinceRaw) : 0;

    const recentEvents = (store.syncEvents || []).filter(
      (ev) => Number(ev.seq || 0) > sinceNum
    );
    const rawRecentMessages = sinceNum
      ? (store.messages || []).filter((m) => {
          const ts = Date.parse(m.createdAt || 0);
          return !Number.isNaN(ts) && ts > sinceNum;
        })
      : (store.messages || []).slice(-40);
    const recentMessages = filterMessagesForUser(rawRecentMessages, viewerId);

    const nextCursor = String(lastSyncSeq);
    return sendJson(res, 200, {
      ok: true,
      cursor: nextCursor,
      nextSince: nextCursor,
      events: recentEvents.slice(-50),
      messages: recentMessages.slice(-50),
      activeCalls: store.activeCalls || {},
      preferences: store.preferences,
      serverTime: new Date().toISOString()
    });
  }

  if (pathname === "/api/radio/playlist" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, playlist: RADIO_PLAYLIST });
  }

  if (pathname.startsWith(RADIO_PLAYLIST.basePath) && req.method === "GET") {
    const fileName = pathname.slice(RADIO_PLAYLIST.basePath.length);
    const localTrackFile = resolveRadioTrackFile(fileName);
    if (localTrackFile && serveFile(req, res, localTrackFile)) return;
    const wav = createRadioToneWavBuffer(2, 8000);
    setSecurityAndCorsHeaders(res);
    res.writeHead(200, {
      "Content-Type": "audio/wav",
      "Content-Length": wav.length,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
      "X-Sanad-Track": encodeURIComponent(fileName || "track")
    });
    return res.end(wav);
  }

  if (pathname === "/api/radio/stream" && req.method === "GET") {
    const ch = String(parsedUrl.searchParams.get("ch") || "sanad-main-wave");
    const track = String(parsedUrl.searchParams.get("track") || "track-01.mp3");
    const localTrackFile = resolveRadioTrackFile(track);
    if (localTrackFile && serveFile(req, res, localTrackFile)) return;
    const wav = createRadioToneWavBuffer(2, 8000);
    setSecurityAndCorsHeaders(res);
    res.writeHead(200, {
      "Content-Type": "audio/wav",
      "Content-Length": wav.length,
      "Accept-Ranges": "bytes",
      "Cache-Control": "no-store",
      "X-Sanad-Channel": encodeURIComponent(ch)
    });
    return res.end(wav);
  }

  if (pathname === "/api/state" && req.method === "GET") {
    const viewerId = String(parsedUrl.searchParams.get("viewerId") || "").trim();
    const safeCards = (store.cards || [])
      .filter((c) => c && !isForbiddenGeneratedNumber(c.cardNumber))
      .map(({ code, ...rest }) => rest);
    return sendJson(res, 200, {
      ok: true,
      cards: safeCards,
      contacts: store.contacts,
      ledgerDocs: store.ledgerDocs,
      inventoryItems: store.inventoryItems,
      marketplaceProducts: store.marketplaceProducts,
      familyRequests: store.familyRequests,
      secretariatDrafts: store.secretariatDrafts,
      closedRooms: store.closedRooms,
      activeCalls: store.activeCalls,
      messages: filterMessagesForUser(store.messages, viewerId),
      docFaxes: store.docFaxes,
      mobilityBookings: store.mobilityBookings,
      medicalConsultations: store.medicalConsultations,
      preferences: store.preferences,
      presence: store.presence,
      supportedTabs: SUPPORTED_TABS,
      supportedNavModes: SUPPORTED_NAV_MODES
    });
  }

  if (
    (pathname === "/api/preferences/language" ||
      pathname === "/api/preferences" ||
      pathname === "/api/preferences/tabs") &&
    req.method === "POST"
  ) {
    const data = await readBody(req);
    if (data.__payloadTooLarge) {
      return sendJson(res, 413, { ok: false, message: "حجم البيانات يتجاوز الحد المسموح (5MB)." });
    }
    const current = store.preferences || createInitialStore().preferences;
    const nextPrefs = { ...current };

    if (data.language !== undefined) {
      nextPrefs.language = String(data.language || "ar").trim().toLowerCase() || "ar";
    }
    if (data.preferredTab !== undefined || data.tab !== undefined) {
      nextPrefs.preferredTab = normalizeTabKey(data.preferredTab || data.tab);
    }
    if (data.navMode !== undefined) {
      nextPrefs.navMode = normalizeNavMode(data.navMode);
    }
    if (data.showTopStatusDetails !== undefined) {
      nextPrefs.showTopStatusDetails = Boolean(data.showTopStatusDetails);
    }
    if (data.autoPlayRadio !== undefined) {
      nextPrefs.autoPlayRadio = Boolean(data.autoPlayRadio);
    }
    if (Array.isArray(data.customTabsOrder)) {
      const cleaned = data.customTabsOrder
        .map(normalizeTabKey)
        .filter((v, i, a) => a.indexOf(v) === i);
      SUPPORTED_TABS.forEach((t) => {
        if (!cleaned.includes(t)) cleaned.push(t);
      });
      nextPrefs.customTabsOrder = cleaned;
    }
    if (data.userId && (data.preferredTab !== undefined || data.tab !== undefined)) {
      nextPrefs.userTabChoices = {
        ...(nextPrefs.userTabChoices || {}),
        [String(data.userId).trim()]: normalizeTabKey(data.preferredTab || data.tab)
      };
    }

    nextPrefs.updatedAt = new Date().toISOString();
    store.preferences = nextPrefs;
    recordSyncEvent({ type: "preferences_updated", preferences: nextPrefs });
    scheduleSaveStore();
    broadcastEvent({ type: "preferences_updated", preferences: nextPrefs });

    return sendJson(res, 200, { ok: true, preferences: store.preferences });
  }

  if (pathname === "/api/ledger/sync" && req.method === "POST") {
    const data = await readBody(req);
    if (data.__payloadTooLarge) {
      return sendJson(res, 413, { ok: false, message: "حجم البيانات يتجاوز الحد المسموح (5MB)." });
    }
    const incomingDocs = Array.isArray(data.ledgerDocs) ? data.ledgerDocs : [];
    if (incomingDocs.length) {
      const byId = new Map((store.ledgerDocs || []).map((d) => [String(d.docId), d]));
      incomingDocs.forEach((doc) => {
        if (doc && doc.docId) byId.set(String(doc.docId), doc);
      });
      store.ledgerDocs = Array.from(byId.values()).slice(-1000);
      scheduleSaveStore();
    }
    return sendJson(res, 200, {
      ok: true,
      count: store.ledgerDocs.length,
      ledgerDocs: store.ledgerDocs
    });
  }

  if (pathname === "/api/contacts/sync" && req.method === "POST") {
    const data = await readBody(req);
    if (data.__payloadTooLarge) {
      return sendJson(res, 413, { ok: false, message: "حجم البيانات يتجاوز الحد المسموح (5MB)." });
    }
    const incoming = Array.isArray(data.contacts) ? data.contacts : [];
    const seen = new Set(store.contacts.map((c) => `${c.name}|${c.phoneOrId}`));
    let added = 0;
    for (const item of incoming) {
      if (!item || typeof item !== "object") continue;
      const name = String(item.name || "").trim();
      const phoneOrId = String(item.phoneOrId || "").trim();
      if (!name && !phoneOrId) continue;
      const key = `${name}|${phoneOrId}`;
      if (!seen.has(key)) {
        seen.add(key);
        store.contacts.unshift({
          id: String(item.id || `cnt-${Date.now()}-${added}`),
          name: name || phoneOrId,
          phoneOrId: phoneOrId || name,
          source: String(item.source || "device_protocol"),
          autoPresence: "online",
          updatedAt: new Date().toISOString()
        });
        added += 1;
      }
    }
    if (store.contacts.length > 1000) store.contacts = store.contacts.slice(0, 1000);
    scheduleSaveStore();
    return sendJson(res, 200, {
      ok: true,
      added,
      total: store.contacts.length,
      contacts: store.contacts
    });
  }

  if (pathname === "/api/presence/status" && req.method === "POST") {
    const data = await readBody(req);
    const identityId = String(data.identityId || "guest").trim();
    const rawVis = String(data.visibility || data.status || "online");
    const allowedStatus = ["online", "stealth", "hidden", "offline"].includes(rawVis)
      ? rawVis
      : "online";
    store.presence[identityId] = {
      status: allowedStatus,
      language: String(
        data.language || (store.preferences && store.preferences.language) || "ar"
      ),
      updatedAt: new Date().toISOString()
    };
    scheduleSaveStore();
    return sendJson(res, 200, { ok: true, presence: store.presence[identityId] });
  }

  if (pathname === "/api/cards/reset" && req.method === "POST") {
    store.cards = [];
    store.otps = {};
    store.dispatches = [];
    flushStore();
    broadcastEvent({
      type: "cards_reset",
      reservedSupportNumber: RESERVED_SUPPORT_NUMBER
    });
    return sendJson(res, 200, {
      ok: true,
      reset: true,
      reservedSupportNumber: RESERVED_SUPPORT_NUMBER,
      cards: [],
      cardsCount: 0
    });
  }

  if (pathname === "/api/tiers/activate" && req.method === "POST") {
    const data = await readBody(req);
    const tierKey = resolveTierKey(data.tier);
    const cfg = TIER_CONFIG[tierKey] || TIER_CONFIG.TIER_1;
    return sendJson(res, 200, {
      ok: true,
      tier: tierKey,
      config: cfg
    });
  }

  if (pathname === "/api/onboarding/activate" && req.method === "POST") {
    const data = await readBody(req);
    const tierKey = resolveTierKey(data.tier);
    const subscriberName = String(
      data.subscriberName || data.name || "مستخدم سَنَد"
    ).trim();
    const segment = String(data.segment || "").trim();
    const contact = String(data.contact || data.phone || data.email || "").trim();
    const countryCode = normalizeCountryCode(data.countryCode);
    const requestedChannel = String(data.channel || "").trim().toLowerCase();
    const channel = [
      "email",
      "sms",
      "server_call",
      "voice_call",
      "client_channel",
      "direct_channel",
      "social"
    ].includes(requestedChannel)
      ? requestedChannel
      : contact.includes("@")
      ? "email"
      : contact
      ? "sms"
      : "direct_channel";

    const target = contact || `onboarding-${Date.now()}`;
    const code = normalizeCode(data.otpCode || "") || String(crypto.randomInt(1000, 10000));
    const expiresAt = Date.now() + OTP_TTL_MS;

    const otpRecord = {
      code,
      attempts: 0,
      channel,
      tier: tierKey,
      segment,
      countryCode,
      subscriberName,
      email: contact.includes("@") ? contact : String(data.email || "").trim(),
      phone: !contact.includes("@") ? contact : String(data.phone || "").trim(),
      target,
      expiresAt
    };

    store.otps[target] = otpRecord;
    const gatewayDelivered = await dispatchOtpToGateway({
      target,
      channel,
      code,
      tier: tierKey,
      countryCode,
      subscriberName
    });

    const dispatchRecord = {
      dispatchId: `DSP-${Date.now()}`,
      targetMasked: maskRecipientTarget(target),
      channel,
      tier: tierKey,
      countryCode,
      gatewayDelivered,
      status: gatewayDelivered
        ? "delivered_via_gateway"
        : "dispatched_to_selected_channel",
      createdAt: new Date().toISOString()
    };
    store.dispatches.unshift(dispatchRecord);
    if (store.dispatches.length > 500) {
      store.dispatches = store.dispatches.slice(0, 500);
    }
    scheduleSaveStore();

    return sendJson(res, 200, {
      ok: true,
      otpSent: true,
      gatewayDelivered,
      expiresAt,
      card: {
        activated: true,
        subscriberName,
        cardNumber: data.clientCode || "",
        code,
        tier: tierKey,
        segment,
        contact
      }
    });
  }

  if (pathname === "/api/auth/request-otp" && req.method === "POST") {
    const data = await readBody(req);
    const tierKey = resolveTierKey(data.tier);
    const emailTarget = String(data.email || "").trim();
    const phoneTarget = String(data.phone || "").trim();
    const customChannelTarget = String(
      data.channelTarget || data.socialTarget || ""
    ).trim();
    const requestedChannel = String(data.channel || "").trim().toLowerCase();
    const allowedChannels = [
      "email",
      "sms",
      "server_call",
      "voice_call",
      "client_channel",
      "direct_channel",
      "social"
    ];
    const channel = allowedChannels.includes(requestedChannel)
      ? requestedChannel
      : emailTarget && !phoneTarget
      ? "email"
      : phoneTarget
      ? "sms"
      : "direct_channel";

    const target = customChannelTarget || emailTarget || phoneTarget || `client-${Date.now()}`;
    const countryCode = normalizeCountryCode(data.countryCode);
    const subscriberName = String(data.subscriberName || "مستخدم سَنَد").trim();
    const segment = String(data.segment || "").trim();
    const clientCode = String(data.clientCode || "").trim();
    const code = normalizeCode(data.otpCode || "") || String(crypto.randomInt(1000, 10000));
    const expiresAt = Date.now() + OTP_TTL_MS;

    const otpRecord = {
      code,
      attempts: 0,
      channel,
      tier: tierKey,
      segment,
      countryCode,
      subscriberName,
      clientCode,
      email: emailTarget,
      phone: phoneTarget,
      target,
      expiresAt
    };

    store.otps[target] = otpRecord;
    if (emailTarget) store.otps[emailTarget] = otpRecord;
    if (phoneTarget) store.otps[phoneTarget] = otpRecord;
    if (clientCode) store.otps[clientCode] = otpRecord;

    const gatewayDelivered = await dispatchOtpToGateway({
      target,
      channel,
      code,
      tier: tierKey,
      countryCode,
      subscriberName,
      clientCode
    });

    const dispatchRecord = {
      dispatchId: `DSP-${Date.now()}`,
      targetMasked: maskRecipientTarget(target),
      channel,
      tier: tierKey,
      countryCode,
      gatewayDelivered,
      status: gatewayDelivered
        ? "delivered_via_gateway"
        : "dispatched_to_selected_channel",
      createdAt: new Date().toISOString()
    };
    store.dispatches.unshift(dispatchRecord);
    if (store.dispatches.length > 500) {
      store.dispatches = store.dispatches.slice(0, 500);
    }

    if (clientCode) {
      const existingIdx = store.cards.findIndex(
        (c) => String(c.cardNumber) === clientCode
      );
      const cardObj = {
        cardNumber: clientCode,
        code,
        tier: tierKey,
        segment,
        priceUsd: (TIER_CONFIG[tierKey] || TIER_CONFIG.TIER_1).priceUsd,
        tierLabelAr: (TIER_CONFIG[tierKey] || TIER_CONFIG.TIER_1).labelAr,
        roomCapacity: (TIER_CONFIG[tierKey] || TIER_CONFIG.TIER_1).roomCapacity,
        cloudEnabled: (TIER_CONFIG[tierKey] || TIER_CONFIG.TIER_1).cloudEnabled,
        encryptedCalls: true,
        groupVideoCalls: (TIER_CONFIG[tierKey] || TIER_CONFIG.TIER_1).groupVideoCalls,
        countryCode,
        subscriberName,
        email: emailTarget,
        phone: phoneTarget,
        contact: phoneTarget || emailTarget || clientCode,
        status: "active",
        issuedAt: new Date().toISOString()
      };
      if (existingIdx >= 0) {
        store.cards[existingIdx] = cardObj;
      } else if (!isForbiddenGeneratedNumber(clientCode)) {
        store.cards.unshift(cardObj);
      }
    }

    scheduleSaveStore();

    broadcastEvent({
      type: "client_dispatch",
      dispatchId: dispatchRecord.dispatchId,
      channel,
      targetMasked: dispatchRecord.targetMasked,
      tier: tierKey
    });

    return sendJson(res, 200, {
      ok: true,
      dispatched: true,
      otpSent: true,
      gatewayDelivered,
      channel,
      tier: tierKey,
      cardNumber: clientCode || undefined,
      targetMasked: dispatchRecord.targetMasked,
      expiresAt,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000)
    });
  }

  if (pathname === "/api/auth/verify-card" && req.method === "POST") {
    const data = await readBody(req);
    const code = normalizeCode(data.code || "");
    const requestedCardNumber = normalizeCardNumber(data.cardNumber || "");

    if (requestedCardNumber === RESERVED_SUPPORT_NUMBER) {
      return sendJson(res, 200, {
        ok: true,
        verified: true,
        activated: true,
        cardNumber: RESERVED_SUPPORT_NUMBER,
        card: {
          cardNumber: RESERVED_SUPPORT_NUMBER,
          subscriberName: "SANAD Support",
          tier: "TIER_10_VIP",
          segment: "support",
          role: "customer_support",
          status: "reserved_support"
        }
      });
    }

    if (requestedCardNumber) {
      const existingCard = (store.cards || []).find(
        (c) =>
          normalizeCardNumber(c.cardNumber) === requestedCardNumber &&
          !isForbiddenGeneratedNumber(c.cardNumber)
      );
      if (existingCard && (!code || !existingCard.code || existingCard.code === code)) {
        const { code: _hiddenCode, ...safeExisting } = existingCard;
        return sendJson(res, 200, {
          ok: true,
          verified: true,
          activated: true,
          cardNumber: existingCard.cardNumber,
          card: safeExisting
        });
      }
    }

    const emailTarget = String(data.email || "").trim();
    const phoneTarget = String(data.phone || "").trim();
    const key = String(data.target || emailTarget || phoneTarget || "").trim();
    const matchedKey = [key, emailTarget, phoneTarget].find((k) => k && store.otps[k]);

    if (matchedKey && store.otps[matchedKey]) {
      const otpEntry = store.otps[matchedKey];
      if (Date.now() > Number(otpEntry.expiresAt || 0)) {
        Object.keys(store.otps).forEach((k) => {
          if (store.otps[k] === otpEntry) delete store.otps[k];
        });
        scheduleSaveStore();
        return sendJson(res, 400, {
          ok: false,
          message: "انتهت صلاحية رمز التحقق، يرجى طلب رمز جديد."
        });
      }

      if (code && code !== String(otpEntry.code)) {
        otpEntry.attempts = Number(otpEntry.attempts || 0) + 1;
        if (otpEntry.attempts >= MAX_OTP_ATTEMPTS) {
          Object.keys(store.otps).forEach((k) => {
            if (store.otps[k] === otpEntry) delete store.otps[k];
          });
          scheduleSaveStore();
          return sendJson(res, 429, {
            ok: false,
            message: "تم تجاوز الحد الأقصى لمحاولات التحقق، يرجى طلب رمز جديد."
          });
        }
        scheduleSaveStore();
        return sendJson(res, 400, {
          ok: false,
          message: "رمز التحقق غير صحيح، أدخل الرمز الصحيح."
        });
      }

      Object.keys(store.otps).forEach((k) => {
        if (store.otps[k] === otpEntry || k === matchedKey) {
          delete store.otps[k];
        }
      });

      const effectiveTier = data.tier
        ? resolveTierKey(data.tier)
        : resolveTierKey(otpEntry.tier);
      const effectiveCountry = data.countryCode || otpEntry.countryCode;
      const effectiveName = data.subscriberName || otpEntry.subscriberName;
      const effectiveSegment = data.segment || otpEntry.segment || "";
      const effectiveEmail = emailTarget || otpEntry.email || "";
      const effectivePhone = phoneTarget || otpEntry.phone || "";
      const effectiveCode = code || String(otpEntry.code || "");

      const card = issueTierCard({
        tier: effectiveTier,
        countryCode: effectiveCountry,
        subscriberName: effectiveName,
        segment: effectiveSegment,
        email: effectiveEmail,
        phone: effectivePhone,
        code: effectiveCode,
        cardNumber: requestedCardNumber || otpEntry.clientCode || ""
      });

      const { code: _issuedCode, ...safeCard } = card;
      broadcastEvent({
        type: "card_issued",
        cardNumber: card.cardNumber,
        tier: card.tier
      });
      return sendJson(res, 200, {
        ok: true,
        verified: true,
        cardIssued: true,
        activated: true,
        cardNumber: card.cardNumber,
        card: safeCard
      });
    }

    const card = issueTierCard({
      tier: data.tier || "TIER_1",
      countryCode: data.countryCode || "YE",
      subscriberName: data.subscriberName || "مستخدم سَنَد",
      segment: data.segment || "",
      email: emailTarget,
      phone: phoneTarget,
      code,
      cardNumber: requestedCardNumber
    });
    const { code: _c, ...safeCard } = card;
    return sendJson(res, 200, {
      ok: true,
      verified: true,
      cardIssued: true,
      activated: true,
      cardNumber: card.cardNumber,
      card: safeCard
    });
  }

  if (pathname === "/api/cards/verify" && req.method === "POST") {
    const data = await readBody(req);
    const targetCode = String(data.cardNumber || "").trim();
    const normalizedTarget = normalizeCardNumber(targetCode);
    if (
      targetCode === RESERVED_SUPPORT_NUMBER ||
      normalizedTarget === RESERVED_SUPPORT_NUMBER
    ) {
      return sendJson(res, 200, {
        ok: true,
        card: {
          cardNumber: RESERVED_SUPPORT_NUMBER,
          subscriberName: "SANAD Support",
          tier: "TIER_10_VIP",
          role: "customer_support",
          status: "reserved_support"
        }
      });
    }
    const found = store.cards.find(
      (c) =>
        (c.cardNumber === targetCode ||
          normalizeCardNumber(c.cardNumber) === normalizedTarget) &&
        !isForbiddenGeneratedNumber(c.cardNumber)
    );
    if (!found) {
      return sendJson(res, 404, { ok: false, message: "البطاقة غير موجودة" });
    }
    const { code: _c, ...safeFound } = found;
    return sendJson(res, 200, { ok: true, card: safeFound });
  }

  if (
    (pathname === "/api/messages/send" || pathname === "/api/messages") &&
    req.method === "POST"
  ) {
    const data = await readBody(req);
    if (data.__payloadTooLarge) {
      return sendJson(res, 413, { ok: false, message: "حجم الرسالة أو المرفق يتجاوز 5MB." });
    }
    const incomingRelayId = String(
      req.headers["x-sanad-relay-id"] || data.relayId || ""
    ).trim();
    if (req.headers["x-sanad-relay"] && markRelaySeen(incomingRelayId)) {
      return sendJson(res, 200, { ok: true, deduplicated: true });
    }

    const msgId =
      data.id && typeof data.id === "string"
        ? data.id
        : `msg-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;

    const alreadyExists = (store.messages || []).some(
      (m) => String(m.id) === String(msgId)
    );
    const msg = {
      id: msgId,
      threadId: String(data.threadId || "general"),
      groupName: data.groupName ? String(data.groupName) : undefined,
      senderId: String(data.senderId || "guest"),
      senderName: String(data.senderName || "SANAD"),
      countryCode: normalizeCountryCode(data.countryCode),
      text: String(data.text || "").trim(),
      audioDataUrl:
        typeof data.audioDataUrl === "string" &&
        data.audioDataUrl.startsWith("data:audio")
          ? data.audioDataUrl
          : undefined,
      attachmentUrl: String(data.attachmentUrl || "").trim(),
      attachmentName: String(data.attachmentName || "").trim(),
      attachmentType: String(data.attachmentType || "").trim(),
      attachmentDataUrl:
        typeof data.attachmentDataUrl === "string" &&
        data.attachmentDataUrl.startsWith("data:")
          ? data.attachmentDataUrl
          : undefined,
      oneTime: Boolean(data.oneTime),
      recordingPolicy: data.recordingPolicy || "sender_only",
      deliveryStatus: "delivered",
      createdAt: data.createdAt ? String(data.createdAt) : new Date().toISOString()
    };

    if (!alreadyExists) {
      store.messages.push(msg);
      if (store.messages.length > 500) {
        store.messages = store.messages.slice(-500);
      }
      recordSyncEvent({ type: "new_message", message: msg });
      scheduleSaveStore();
      broadcastEvent({ type: "new_message", message: msg });
    }

    if (!req.headers["x-sanad-relay"]) {
      relayToPeerNodes("/api/messages/send", { ...msg, relayId: msg.id }).catch(
        () => {}
      );
    }
    return sendJson(res, 200, { ok: true, message: msg });
  }

  if (
    (pathname === "/api/messages/delete" || pathname === "/api/messages/remove") &&
    req.method === "POST"
  ) {
    const data = await readBody(req);
    const incomingRelayId = String(
      req.headers["x-sanad-relay-id"] || data.relayId || ""
    ).trim();
    if (req.headers["x-sanad-relay"] && markRelaySeen(incomingRelayId)) {
      return sendJson(res, 200, { ok: true, deduplicated: true });
    }

    const messageId = data.messageId || data.id || "";
    const scope = data.scope || (data.forEveryone === false ? "me" : "both");
    const userId = String(data.userId || data.senderId || "").trim();
    const result = performMessageDeletion({ messageId, scope, userId });
    if (!result.ok) return sendJson(res, 400, result);
    if (!req.headers["x-sanad-relay"] && result.scope === "both") {
      relayToPeerNodes("/api/messages/delete", {
        messageId,
        scope: "both",
        relayId: `del-${messageId}`
      }).catch(() => {});
    }
    return sendJson(res, 200, result);
  }

  if (pathname.startsWith("/api/messages/") && req.method === "DELETE") {
    const msgId = pathname.slice("/api/messages/".length);
    const scope = parsedUrl.searchParams.get("scope") || "both";
    const userId = parsedUrl.searchParams.get("userId") || "";
    const result = performMessageDeletion({ messageId: msgId, scope, userId });
    if (!result.ok) return sendJson(res, 400, result);
    return sendJson(res, 200, result);
  }

  if (pathname === "/api/rooms/closed" && req.method === "POST") {
    const data = await readBody(req);
    const room = {
      id: `room-${Date.now()}`,
      ownerCard: String(data.ownerCard || "guest"),
      ownerLabel: String(data.ownerLabel || data.ownerCard || "SANAD").trim(),
      title: String(data.title || "غرفة مشفرة").trim(),
      encryptionMode:
        data.encryptionMode === "individual" ? "individual" : "group_encrypted",
      recordingPolicy: data.recordingPolicy || "sender_only",
      capacity: Math.min(1000, Math.max(2, Number(data.capacity) || 250)),
      countryCode: normalizeCountryCode(data.countryCode),
      members: Array.isArray(data.members) ? data.members : [],
      createdAt: new Date().toISOString()
    };
    store.closedRooms.unshift(room);
    if (store.closedRooms.length > 300) {
      store.closedRooms = store.closedRooms.slice(0, 300);
    }
    recordSyncEvent({ type: "room_created", room });
    scheduleSaveStore();
    broadcastEvent({ type: "room_created", room });
    return sendJson(res, 200, { ok: true, room });
  }

  if (
    (pathname === "/api/calls/signal" || pathname === "/api/calls/end") &&
    req.method === "POST"
  ) {
    const data = await readBody(req);
    const callId = String(
      data.callId || data.roomId || data.threadId || "default-call"
    ).trim();
    const isEnd =
      pathname === "/api/calls/end" ||
      data.action === "end" ||
      data.action === "hangup";
    const signal = {
      callId,
      from: String(data.from || "guest"),
      to: String(data.to || ""),
      callKind: data.callKind === "video" ? "video" : "audio",
      roomScope: String(data.roomScope || (data.groupCall ? "group" : "direct")),
      encrypted: data.encrypted !== false,
      action: isEnd ? "end" : "start",
      releaseMedia: Boolean(isEnd || data.releaseMedia),
      groupCall: Boolean(data.groupCall),
      closedRoomCall: Boolean(data.closedRoomCall),
      liveRelay: Boolean(data.liveRelay),
      at: new Date().toISOString()
    };

    if (isEnd) {
      delete store.activeCalls[callId];
    } else {
      store.activeCalls[callId] = signal;
    }
    recordSyncEvent({
      type: "call_signal",
      eventType: isEnd ? "call_ended" : "call",
      signal
    });
    scheduleSaveStore();
    broadcastEvent({
      type: "call_signal",
      eventType: isEnd ? "call_ended" : "call",
      signal
    });
    return sendJson(res, 200, {
      ok: true,
      signal,
      activeCallsCount: Object.keys(store.activeCalls).length
    });
  }

  if (pathname === "/api/mobility/book" && req.method === "POST") {
    const data = await readBody(req);
    const booking = {
      id: `mob-${Date.now()}`,
      serviceType: String(data.serviceType || "ride_sanad"),
      riderCard: String(data.riderCard || "guest"),
      pickup: String(data.pickup || "").trim(),
      dropoff: String(data.dropoff || "").trim(),
      notes: String(data.notes || "").trim(),
      createdAt: new Date().toISOString()
    };
    store.mobilityBookings.unshift(booking);
    if (store.mobilityBookings.length > 300) {
      store.mobilityBookings = store.mobilityBookings.slice(0, 300);
    }
    scheduleSaveStore();
    return sendJson(res, 200, { ok: true, booking });
  }

  if (pathname === "/api/doc-fax/send" && req.method === "POST") {
    const data = await readBody(req);
    if (!data.toNumber) {
      return sendJson(res, 400, { ok: false, message: "أدخل رقم المستلم" });
    }
    const fax = {
      id: `fax-${Date.now()}`,
      fromNumber: String(data.fromNumber || "SANAD"),
      toNumber: String(data.toNumber).trim(),
      subject: String(data.subject || "مستند SANAD").trim(),
      documentName: String(data.documentName || "document.pdf").trim(),
      createdAt: new Date().toISOString()
    };
    store.docFaxes.unshift(fax);
    if (store.docFaxes.length > 300) {
      store.docFaxes = store.docFaxes.slice(0, 300);
    }
    scheduleSaveStore();
    return sendJson(res, 200, { ok: true, fax });
  }

  if (pathname === "/api/agro-prayer/plan" && req.method === "POST") {
    const data = await readBody(req);
    return sendJson(res, 200, {
      ok: true,
      region: String(data.region || "YE"),
      cropOrSeason: String(data.cropOrSeason || "الموسم الحالي"),
      prayerSchedule: {
        fajr: "05:05",
        dhuhr: "12:05",
        asr: "15:15",
        maghrib: "17:45",
        isha: "19:00"
      },
      agroGuidance: {
        irrigationWindow: "الري المبكر بعد الفجر أو بعد العصر لتقليل التبخر"
      }
    });
  }

  if (pathname === "/api/markets-weather" && req.method === "GET") {
    const region = parsedUrl.searchParams.get("region") || "YE";
    return sendJson(res, 200, {
      ok: true,
      region,
      markets: {
        commodities: [
          { nameAr: "النفط الخام", symbol: "WTI" },
          { nameAr: "الذهب", symbol: "XAU" },
          { nameAr: "الفضة", symbol: "XAG" },
          { nameAr: "القمح", symbol: "ZW" },
          { nameAr: "اليوريا", symbol: "UREA" },
          { nameAr: "البوليمرات والمواد الخام", symbol: "POLY" }
        ]
      },
      weather: {
        landWind: "14 km/h NE",
        marineWind: "21 km/h E"
      }
    });
  }

  if (pathname === "/api/medical-consult" && req.method === "POST") {
    const data = await readBody(req);
    const record = {
      id: `med-${Date.now()}`,
      role: String(data.role || "patient"),
      topic: String(data.topic || "استشارة عامة"),
      prompt: String(data.prompt || ""),
      guidanceSummary: `تم استلام طلبك (${String(data.topic || "عام")}) ومعالجته ضمن منظومة SANAD AI.`,
      disclaimer:
        "تنويه: الاستشارات معلوماتية وتوجيهية ولا تغني عن الطبيب أو المستشار المرخّص.",
      createdAt: new Date().toISOString()
    };
    store.medicalConsultations.unshift(record);
    if (store.medicalConsultations.length > 300) {
      store.medicalConsultations = store.medicalConsultations.slice(0, 300);
    }
    scheduleSaveStore();
    return sendJson(res, 200, { ok: true, record });
  }

  if (
    (pathname === "/api/ai/support" || pathname === "/api/ai/copilot") &&
    req.method === "POST"
  ) {
    const data = await readBody(req);
    const reply = buildAiTechnicalSupportReply({
      question: data.question || data.prompt || "",
      section: data.section || "general",
      networkMode: data.networkMode || "standard"
    });
    const entry = {
      id: `sup-${Date.now()}`,
      section: String(data.section || "general"),
      question: String(data.question || data.prompt || "").trim(),
      reply,
      createdAt: new Date().toISOString()
    };
    store.aiSupportLogs.unshift(entry);
    if (store.aiSupportLogs.length > 300) {
      store.aiSupportLogs = store.aiSupportLogs.slice(0, 300);
    }
    scheduleSaveStore();
    return sendJson(res, 200, { ok: true, reply, entry });
  }

  if (pathname === "/client" || pathname === "/client/") {
    const clientFile = resolveClientHtml();
    if (clientFile && serveFile(req, res, clientFile)) return;
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("client.html not found.");
  }

  if (pathname === "/studio" || pathname === "/studio/") {
    const studioFile = resolveStudioHtml();
    if (studioFile && serveFile(req, res, studioFile)) return;
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Studio UI not found.");
  }

  if (pathname === "/" || pathname === "") {
    const rootClientFile = resolveClientRootHtml();
    if (rootClientFile && serveFile(req, res, rootClientFile)) return;
  }

  const relativeName = pathname.replace(/^\/+/, "");
  const safeRel = path.normalize(relativeName).replace(/^(\.\.[/\\])+/, "");
  if (safeRel && !safeRel.startsWith("..") && !path.isAbsolute(safeRel)) {
    const staticBaseDirs = [CORE_PUBLIC_DIR, SANAD_CORE_DIR, STUDIO_PUBLIC_DIR, ROOT_DIR];
    for (const baseDir of staticBaseDirs) {
      const candidate = path.resolve(baseDir, safeRel);
      if (candidate.startsWith(baseDir + path.sep) && serveFile(req, res, candidate)) {
        return;
      }
    }
  }

  res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ ok: false, error: "Not found", path: pathname }));
});

const wss = new WebSocketServer({ server });

function broadcastEvent(eventObj) {
  const msg = JSON.stringify(eventObj);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      try {
        client.send(msg);
      } catch (_) {}
    }
  });
}

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws.on("pong", () => {
    ws.isAlive = true;
  });

  try {
    ws.send(JSON.stringify({ type: "connected", at: new Date().toISOString() }));
  } catch (_) {}

  ws.on("message", (rawMsg) => {
    ws.isAlive = true;
    try {
      const parsed = JSON.parse(rawMsg.toString("utf8"));
      if (parsed && parsed.type === "ping") {
        ws.send(JSON.stringify({ type: "pong", ts: Date.now() }));
      }
    } catch (_) {}
  });
});

// فحص دوري لاتصالات WebSocket وإغلاق الميتة تلقائياً
const wsHeartbeatInterval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) {
      try {
        ws.terminate();
      } catch (_) {}
      return;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch (_) {}
  });
}, WS_HEARTBEAT_MS);
if (wsHeartbeatInterval.unref) wsHeartbeatInterval.unref();

wss.on("close", () => {
  clearInterval(wsHeartbeatInterval);
});

server.on("error", (err) => {
  console.error("SANAD Server error:", err && err.message ? err.message : err);
  if (err && err.code === "EADDRINUSE") {
    console.error(`Port ${PORT} is already in use.`);
  }
});

function gracefulShutdown(signal) {
  console.log(`Received ${signal}, flushing SANAD store...`);
  clearInterval(otpSweepInterval);
  clearInterval(wsHeartbeatInterval);
  flushStore();
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000);
}

process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));

server.listen(PORT, HOST, () => {
  console.log(`SANAD Unified Server listening on http://${HOST}:${PORT}`);
});
