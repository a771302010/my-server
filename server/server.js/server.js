'use strict';

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;
const PUBLIC_DIR = fs.existsSync(path.join(ROOT_DIR, "public"))
  ? path.join(ROOT_DIR, "public")
  : ROOT_DIR;
const RADIO_DIR = path.join(PUBLIC_DIR, "radio");
const RADIO_CLIENT_DIR = path.join(PUBLIC_DIR, "client");
const ADMIN_DIR = path.join(ROOT_DIR, "admin");
const DATA_DIR = path.join(ROOT_DIR, "data");
const DATA_FILE = path.join(DATA_DIR, "sanad-store.json");

const OTP_LENGTH = 6;
const OTP_MIN = 100000;
const OTP_MAX = 1000000;
const PRESENCE_TTL_MS = 90000;
const MAX_STORED_MESSAGES = 500;
const MAX_WEBHOOK_EVENTS = 150;
const MAX_AUDIT_LOGS = 200;

const ADMIN_ACCESS_KEY = String(
  process.env.SANAD_ADMIN_KEY || process.env.SANAD_ADMIN_RESET_KEY || "SANAD-ADMIN-2026"
).trim();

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
  ".m4a": "audio/mp4",
  ".webm": "audio/webm",
  ".pdf": "application/pdf",
  ".csv": "text/csv; charset=utf-8",
  ".vcf": "text/vcard; charset=utf-8",
  ".ico": "image/x-icon"
};

const TIER_CODES = {
  TIER_1: "S1",
  TIER_2: "S2",
  TIER_2_5: "SB",
  TIER_5: "SP",
  TIER_10_VIP: "SV"
};

// مخطط الفئات الرقمية الموحّد الذي يبدأ بـ 88
const TIER_88_SCHEMES = {
  TIER_1: { prefix: "881", width: 8, roomCap: 50 },
  TIER_2: { prefix: "882", width: 8, roomCap: 150 },
  TIER_2_5: { prefix: "885", width: 8, roomCap: 250 },
  TIER_5: { prefix: "887", width: 8, roomCap: 500 },
  TIER_10_VIP: { prefix: "889", width: 8, roomCap: 1000 }
};

const store = {
  otps: new Map(),
  cards: new Map(),
  contacts: new Map(),
  userIdentities: new Map(),
  peerPresence: new Map(),
  pushTokens: new Map(),
  messages: [],
  webhookEvents: [],
  callSessions: new Map(),
  activeRooms: new Map(),
  connectedClients: new Map(),
  adminAuditLogs: [],
  preferences: {
    language: "ar",
    preferredTab: "messages",
    customTabsOrder: ["messages", "contacts", "closed_rooms", "business", "settings"],
    servicesEnabled: {
      messaging: true,
      calls: true,
      rooms: true,
      business: true,
      ai: true,
      radio: true
    }
  },
  radioState: {
    live: false,
    activeIndex: 0,
    updatedAt: null
  },
  waDeliveryStatuses: new Map(),
  waMessageIdByLocalId: new Map(),
  localIdByWaMessageId: new Map()
};

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function ensureStorageDirs() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(ADMIN_DIR)) fs.mkdirSync(ADMIN_DIR, { recursive: true });
  } catch (err) {
    console.error("Failed to create storage directories:", err.message);
  }
}

function serializeIdentitiesMap() {
  return Array.from(store.userIdentities.entries()).map(([k, v]) => [
    k,
    {
      activeCode: v?.activeCode || null,
      codes: Array.isArray(v?.codes) ? v.codes : []
    }
  ]);
}

function deserializeIdentitiesMap(entries) {
  const map = new Map();
  if (!Array.isArray(entries)) return map;
  for (const [k, v] of entries) {
    if (!k || !v || typeof v !== "object") continue;
    map.set(String(k), {
      activeCode: v.activeCode ? String(v.activeCode) : null,
      codes: Array.isArray(v.codes) ? v.codes.map(String) : []
    });
  }
  return map;
}

function saveStoreToDisk() {
  try {
    ensureStorageDirs();
    const snapshot = {
      savedAt: new Date().toISOString(),
      cards: Array.from(store.cards.entries()),
      contacts: Array.from(store.contacts.entries()),
      userIdentities: serializeIdentitiesMap(),
      pushTokens: Array.from(store.pushTokens.entries()),
      messages: store.messages.slice(-MAX_STORED_MESSAGES),
      webhookEvents: store.webhookEvents.slice(-MAX_WEBHOOK_EVENTS),
      adminAuditLogs: store.adminAuditLogs.slice(-MAX_AUDIT_LOGS),
      preferences: store.preferences,
      radioState: store.radioState,
      waDeliveryStatuses: Array.from(store.waDeliveryStatuses.entries()),
      waMessageIdByLocalId: Array.from(store.waMessageIdByLocalId.entries()),
      localIdByWaMessageId: Array.from(store.localIdByWaMessageId.entries())
    };
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(snapshot, null, 2), "utf8");
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error("Failed to save store snapshot:", err.message);
  }
}

function loadStoreFromDisk() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (!raw || typeof raw !== "object") return;
    if (Array.isArray(raw.cards)) store.cards = new Map(raw.cards);
    if (Array.isArray(raw.contacts)) store.contacts = new Map(raw.contacts);
    if (Array.isArray(raw.userIdentities)) {
      store.userIdentities = deserializeIdentitiesMap(raw.userIdentities);
    }
    if (Array.isArray(raw.pushTokens)) store.pushTokens = new Map(raw.pushTokens);
    if (Array.isArray(raw.messages)) store.messages = raw.messages.slice(-MAX_STORED_MESSAGES);
    if (Array.isArray(raw.webhookEvents)) store.webhookEvents = raw.webhookEvents.slice(-MAX_WEBHOOK_EVENTS);
    if (Array.isArray(raw.adminAuditLogs)) store.adminAuditLogs = raw.adminAuditLogs.slice(-MAX_AUDIT_LOGS);
    if (raw.radioState && typeof raw.radioState === "object") {
      store.radioState = {
        ...store.radioState,
        live: Boolean(raw.radioState.live),
        activeIndex: Math.max(0, Number(raw.radioState.activeIndex) || 0),
        updatedAt: raw.radioState.updatedAt || null
      };
    }
    if (raw.preferences && typeof raw.preferences === "object") {
      store.preferences = {
        ...store.preferences,
        ...raw.preferences,
        servicesEnabled: {
          ...store.preferences.servicesEnabled,
          ...(raw.preferences.servicesEnabled || {})
        }
      };
    }
    if (Array.isArray(raw.waDeliveryStatuses)) store.waDeliveryStatuses = new Map(raw.waDeliveryStatuses);
    if (Array.isArray(raw.waMessageIdByLocalId)) store.waMessageIdByLocalId = new Map(raw.waMessageIdByLocalId);
    if (Array.isArray(raw.localIdByWaMessageId)) store.localIdByWaMessageId = new Map(raw.localIdByWaMessageId);
  } catch (err) {
    console.error("Failed to load store snapshot:", err.message);
  }
}

function normalizeDigits(raw = "") {
  return String(raw || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .trim();
}

function normalizeTargetKey(raw = "") {
  return normalizeDigits(raw).toLowerCase().replace(/\s+/g, " ");
}

function normalizePhoneDigits(rawTarget = "") {
  const digits = normalizeDigits(rawTarget).replace(/[^\d]/g, "");
  return digits.length >= 7 ? digits : "";
}

function formatE164Phone(rawTarget = "") {
  const digits = normalizePhoneDigits(rawTarget);
  return digits ? `+${digits}` : "";
}

function resolveCanonicalSanadId(rawId = "") {
  const clean = String(rawId || "").trim();
  if (!clean) return "";
  const norm = normalizeTargetKey(clean);

  if (store.contacts.has(clean)) {
    return store.contacts.get(clean).sanadCode || clean;
  }

  for (const c of store.contacts.values()) {
    const cCodeNorm = normalizeTargetKey(c.sanadCode || "");
    const cPhoneNorm = normalizeTargetKey(c.phone || "");
    const cEmailNorm = normalizeTargetKey(c.email || "");
    if (
      norm &&
      (norm === cCodeNorm ||
        (cPhoneNorm && norm === cPhoneNorm) ||
        (cEmailNorm && norm === cEmailNorm))
    ) {
      return c.sanadCode || clean;
    }
  }

  return clean;
}

function hasActiveWebSocketForId(rawId) {
  const canonical = resolveCanonicalSanadId(rawId);
  const normCanonical = normalizeTargetKey(canonical);
  const normRaw = normalizeTargetKey(rawId);

  for (const meta of store.connectedClients.values()) {
    if (!meta || meta.ws?.readyState !== 1 || !meta.sanadId) continue;
    const metaCanonical = resolveCanonicalSanadId(meta.sanadId);
    const metaNorm = normalizeTargetKey(meta.sanadId);
    const metaCanonNorm = normalizeTargetKey(metaCanonical);
    if (
      (normCanonical && (metaCanonNorm === normCanonical || metaNorm === normCanonical)) ||
      (normRaw && (metaNorm === normRaw || metaCanonNorm === normRaw))
    ) {
      return true;
    }
  }
  return false;
}

function setPeerPresenceRecord({ sanadId, mode = "online", platform = "mobile", ts = Date.now() }) {
  const canonicalId = resolveCanonicalSanadId(sanadId);
  if (!canonicalId) return null;
  const key = normalizeTargetKey(canonicalId);
  const validMode = mode === "offline" || mode === "stealth" ? mode : "online";
  const tsNum = Number(ts) || Date.now();
  const record = {
    sanadId: canonicalId,
    mode: validMode,
    platform: String(platform || "mobile"),
    lastSeen: tsNum,
    updatedAt: new Date(tsNum).toISOString()
  };
  store.peerPresence.set(key, record);
  return record;
}

function getPresenceSnapshotList() {
  const now = Date.now();
  const list = [];
  for (const rec of store.peerPresence.values()) {
    const activeBySocket = hasActiveWebSocketForId(rec.sanadId);
    const freshPing = now - (rec.lastSeen || 0) < PRESENCE_TTL_MS;
    const effectiveMode =
      rec.mode === "stealth"
        ? "stealth"
        : (activeBySocket || freshPing) && rec.mode === "online"
          ? "online"
          : "offline";
    list.push({
      sanadId: rec.sanadId,
      mode: effectiveMode,
      platform: rec.platform,
      lastSeen: rec.lastSeen,
      updatedAt: rec.updatedAt
    });
  }
  return list;
}

function isPeerOnlineNow(sanadId) {
  if (!sanadId) return false;
  const canonical = resolveCanonicalSanadId(sanadId);
  const key = normalizeTargetKey(canonical);
  const rec = store.peerPresence.get(key);
  if (rec && rec.mode === "stealth") return false;
  const activeSocket = hasActiveWebSocketForId(canonical);
  const freshPing = rec && rec.mode === "online" && (Date.now() - (rec.lastSeen || 0) < PRESENCE_TTL_MS);
  return Boolean(activeSocket || freshPing);
}

async function dispatchMobilePushNotification({ toSanadId, title, body, data = {} }) {
  const canonical = resolveCanonicalSanadId(toSanadId || "");
  const cleanTarget = normalizeTargetKey(canonical);
  const tokenEntry = cleanTarget ? store.pushTokens.get(cleanTarget) : null;

  const payload = {
    toSanadId: canonical || null,
    pushToken: tokenEntry?.token || null,
    platform: tokenEntry?.platform || "mobile",
    notification: {
      title: String(title || "سَنَد"),
      body: String(body || ""),
      sound: "default"
    },
    data: {
      ...data,
      toSanadId: canonical || ""
    }
  };

  let delivered = false;

  if (process.env.SANAD_PUSH_WEBHOOK_URL) {
    try {
      const resp = await fetch(process.env.SANAD_PUSH_WEBHOOK_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (resp.ok) delivered = true;
    } catch (_) {}
  }

  if (!delivered && process.env.FCM_SERVER_KEY && tokenEntry?.token) {
    try {
      const resp = await fetch("https://fcm.googleapis.com/fcm/send", {
        method: "POST",
        headers: {
          Authorization: `key=${process.env.FCM_SERVER_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          to: tokenEntry.token,
          priority: "high",
          notification: payload.notification,
          data: payload.data
        })
      });
      if (resp.ok) delivered = true;
    } catch (_) {}
  }

  return { delivered, hasToken: Boolean(tokenEntry?.token) };
}

function registerIdentityForAccount({ accountKey, sanadCode, setActive = true }) {
  const cleanAccount = normalizeTargetKey(accountKey);
  const cleanCode = String(sanadCode || "").trim();
  if (!cleanAccount || !cleanCode) return null;

  const current = store.userIdentities.get(cleanAccount) || {
    activeCode: null,
    codes: []
  };
  if (!current.codes.includes(cleanCode)) {
    current.codes.push(cleanCode);
  }
  if (setActive || !current.activeCode) {
    current.activeCode = cleanCode;
  }
  store.userIdentities.set(cleanAccount, current);
  saveStoreToDisk();
  return current;
}

function readRadioCatalog() {
  let playlist = [];
  const playlistPath = path.join(RADIO_DIR, "playlist.json");
  if (fs.existsSync(playlistPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(playlistPath, "utf8"));
      if (Array.isArray(parsed)) playlist = parsed;
      else if (Array.isArray(parsed?.tracks)) playlist = parsed.tracks;
      else if (Array.isArray(parsed?.items)) playlist = parsed.items;
    } catch (_) {}
  }

  let audioFiles = [];
  if (fs.existsSync(RADIO_DIR)) {
    try {
      audioFiles = fs
        .readdirSync(RADIO_DIR)
        .filter((f) => /\.(mp3|wav|ogg|m4a|webm)$/i.test(f))
        .sort()
        .map((f, idx) => ({
          id: `track-${idx + 1}`,
          title: f.replace(/\.[^.]+$/, ""),
          fileName: f,
          url: `/radio/${encodeURIComponent(f)}`
        }));
    } catch (_) {}
  }

  let clientFiles = [];
  if (fs.existsSync(RADIO_CLIENT_DIR)) {
    try {
      clientFiles = fs
        .readdirSync(RADIO_CLIENT_DIR)
        .filter((f) => /radio/i.test(f))
        .map((f) => `/client/${encodeURIComponent(f)}`);
    } catch (_) {}
  }

  const tracks = playlist.length > 0
    ? playlist.map((item, idx) => {
        if (typeof item === "string") {
          const cleanUrl = item.startsWith("/") ? item : `/radio/${item.replace(/^\/+/, "")}`;
          return {
            id: `pl-${idx + 1}`,
            title: cleanUrl.split("/").pop() || `مقطع ${idx + 1}`,
            url: cleanUrl
          };
        }
        const rawUrl = String(item.url || item.src || item.file || "");
        const resolvedUrl = rawUrl
          ? (rawUrl.startsWith("/") ? rawUrl : `/radio/${rawUrl.replace(/^\/+/, "")}`)
          : (audioFiles[idx]?.url || "");
        return {
          id: item.id || `pl-${idx + 1}`,
          title: item.title || item.name || item.file || `مقطع ${idx + 1}`,
          url: resolvedUrl
        };
      })
    : audioFiles;

  const safeActiveIndex = tracks.length > 0
    ? Math.max(0, Number(store.radioState.activeIndex || 0)) % tracks.length
    : 0;

  return {
    live: Boolean(store.radioState.live),
    activeIndex: safeActiveIndex,
    updatedAt: store.radioState.updatedAt,
    playlistUrl: fs.existsSync(playlistPath) ? "/radio/playlist.json" : null,
    tracks,
    audioFiles,
    clientFiles
  };
}

function logAdminAction(action, details = {}) {
  store.adminAuditLogs.unshift({
    id: `adm-${Date.now()}-${crypto.randomInt(100, 999)}`,
    action,
    details,
    at: new Date().toISOString()
  });
  if (store.adminAuditLogs.length > MAX_AUDIT_LOGS) {
    store.adminAuditLogs = store.adminAuditLogs.slice(0, MAX_AUDIT_LOGS);
  }
  saveStoreToDisk();
}

function generateSecureOtp() {
  return String(crypto.randomInt(OTP_MIN, OTP_MAX));
}

// توليد رقم سَنَد منظم يبدأ بـ 88 حسب الفئة والمخطط الموحّد
function buildSanadProtocolCode(tier = "TIER_2_5", countryCode = "YE") {
  const cleanTier = TIER_88_SCHEMES[tier] ? tier : "TIER_2_5";
  const scheme = TIER_88_SCHEMES[cleanTier];
  const prefix = scheme.prefix;
  const remainingDigits = Math.max(4, scheme.width - prefix.length);

  const existingCountForTier = Array.from(store.contacts.values()).filter((c) => c.tier === cleanTier).length;
  let candidate = "";

  for (let attempt = 0; attempt < 25; attempt++) {
    const seqNum = existingCountForTier + attempt + 1;
    if (cleanTier === "TIER_10_VIP") {
      const vipPatterns = ["88", "77", "99", "55", "11"];
      const pat = vipPatterns[(seqNum - 1) % vipPatterns.length];
      const tail = String(seqNum).padStart(Math.max(1, remainingDigits - pat.length), "0");
      candidate = `${prefix}${pat}${tail}`.slice(0, scheme.width);
    } else {
      const tail = String(seqNum).padStart(remainingDigits, "0");
      candidate = `${prefix}${tail}`.slice(0, scheme.width);
    }

    if (!store.contacts.has(candidate) && !store.cards.has(candidate)) {
      return candidate;
    }
  }

  return `${prefix}${String(Date.now()).slice(-remainingDigits)}`;
}

function upsertUnifiedContact({
  sanadCode,
  name,
  phone,
  email,
  tier,
  countryCode,
  status = "active",
  source = "card_issued"
}) {
  const cleanCode = String(sanadCode || "").trim();
  if (!cleanCode) return null;

  const existing = store.contacts.get(cleanCode) || {
    sanadCode: cleanCode,
    cardNumber: cleanCode,
    name: cleanCode,
    phone: "",
    email: "",
    tier: tier || "TIER_2_5",
    countryCode: countryCode || "YE",
    status: "active",
    source,
    createdAt: new Date().toISOString()
  };

  const updated = {
    ...existing,
    sanadCode: cleanCode,
    cardNumber: cleanCode,
    name: name ? String(name).trim() : existing.name,
    phone: phone !== undefined ? String(phone).trim() : existing.phone,
    email: email !== undefined ? String(email).trim() : existing.email,
    tier: tier || existing.tier,
    countryCode: countryCode || existing.countryCode,
    status: status || existing.status || "active",
    updatedAt: new Date().toISOString()
  };

  store.contacts.set(cleanCode, updated);
  if (updated.email) {
    registerIdentityForAccount({ accountKey: updated.email, sanadCode: cleanCode, setActive: false });
  }
  if (updated.phone) {
    registerIdentityForAccount({ accountKey: updated.phone, sanadCode: cleanCode, setActive: false });
  }
  saveStoreToDisk();
  return updated;
}

function buildVCardString(contactOrCode) {
  const cleanCode = typeof contactOrCode === "string"
    ? contactOrCode.trim()
    : String(contactOrCode?.sanadCode || contactOrCode?.cardNumber || "").trim();
  const c = (typeof contactOrCode === "object" && contactOrCode)
    ? contactOrCode
    : store.contacts.get(cleanCode) || {
        sanadCode: cleanCode || "88000001",
        name: cleanCode || "سَنَد",
        phone: "",
        email: ""
      };

  const escapeVCard = (val) =>
    String(val || "")
      .replace(/\\/g, "\\\\")
      .replace(/\n/g, "\\n")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");

  const fullName = escapeVCard(c.name || c.sanadCode || "سَنَد");
  const codeVal = escapeVCard(c.sanadCode || c.cardNumber || "");
  const phoneVal = escapeVCard(c.phone || codeVal);
  const emailVal = escapeVCard(c.email || "");

  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${fullName}`,
    `N:${fullName};;;;`,
    `ORG:سَنَد (${codeVal})`,
    `NOTE:SANAD ID: ${codeVal}`
  ];
  if (phoneVal) lines.push(`TEL;TYPE=CELL:${phoneVal}`);
  if (emailVal) lines.push(`EMAIL;TYPE=INTERNET:${emailVal}`);
  lines.push("END:VCARD");
  return lines.join("\r\n");
}

function getOrCreateRoom(roomId = "SANAD-MAIN") {
  const cleanId = String(roomId || "SANAD-MAIN").trim() || "SANAD-MAIN";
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
  if (!targetSanadId || !wssRef || !wssRef.clients) return false;
  const canonicalTarget = resolveCanonicalSanadId(targetSanadId);
  const targetNorm = normalizeTargetKey(targetSanadId);
  const canonNorm = normalizeTargetKey(canonicalTarget);

  const contactObj = store.contacts.get(canonicalTarget) || store.contacts.get(String(targetSanadId).trim());
  const matchKeys = new Set([
    targetNorm,
    canonNorm,
    contactObj?.sanadCode ? normalizeTargetKey(contactObj.sanadCode) : "",
    contactObj?.phone ? normalizeTargetKey(contactObj.phone) : "",
    contactObj?.email ? normalizeTargetKey(contactObj.email) : ""
  ].filter(Boolean));

  const raw = JSON.stringify(payload);
  let deliveredCount = 0;
  for (const client of wssRef.clients) {
    const meta = store.connectedClients.get(client._sanadSocketId);
    if (client.readyState !== 1 || !meta?.sanadId) continue;
    const clientNorm = normalizeTargetKey(meta.sanadId);
    const clientCanonNorm = normalizeTargetKey(resolveCanonicalSanadId(meta.sanadId));
    if (matchKeys.has(clientNorm) || matchKeys.has(clientCanonNorm)) {
      try {
        client.send(raw);
        deliveredCount += 1;
      } catch (_) {}
    }
  }
  return deliveredCount > 0;
}

function appendMessageRecord(msgRecord) {
  if (!msgRecord || !msgRecord.id) return;
  const exists = store.messages.some(
    (m) =>
      String(m.id) === String(msgRecord.id) ||
      (msgRecord.whatsappMessageId && String(m.whatsappMessageId) === String(msgRecord.whatsappMessageId))
  );
  if (!exists) {
    store.messages.push(msgRecord);
    if (store.messages.length > MAX_STORED_MESSAGES) {
      store.messages = store.messages.slice(-MAX_STORED_MESSAGES);
    }
    saveStoreToDisk();
  }
}

function updateStoredMessageStatus(wss, { messageId, waMessageId, status, timestamp, errorInfo }) {
  const rawKey = String(messageId || waMessageId || "").trim();
  const mappedLocalId =
    store.localIdByWaMessageId.get(rawKey) ||
    (store.waMessageIdByLocalId.has(rawKey) ? rawKey : rawKey);

  const validStatuses = new Set(["sending", "sent", "delivered", "read", "failed"]);
  const cleanStatus = validStatuses.has(String(status || "").toLowerCase())
    ? String(status).toLowerCase()
    : "delivered";

  const updatedAt = timestamp
    ? new Date(Number(timestamp) * 1000).toISOString()
    : new Date().toISOString();

  const record = {
    whatsappMessageId: waMessageId || store.waMessageIdByLocalId.get(mappedLocalId) || null,
    messageId: mappedLocalId,
    status: cleanStatus,
    updatedAt,
    error: errorInfo || null
  };

  if (record.whatsappMessageId) {
    store.waDeliveryStatuses.set(record.whatsappMessageId, record);
  }
  store.waDeliveryStatuses.set(mappedLocalId, record);

  const targetMsg = store.messages.find(
    (m) =>
      String(m.id) === String(mappedLocalId) ||
      (record.whatsappMessageId && String(m.whatsappMessageId) === String(record.whatsappMessageId))
  );
  if (targetMsg) {
    targetMsg.deliveryStatus = cleanStatus;
    targetMsg.deliveryUpdatedAt = updatedAt;
    if (errorInfo) targetMsg.deliveryError = errorInfo;
  }

  saveStoreToDisk();
  broadcastPacket(wss, { type: "message_status", ...record });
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
  if (store.webhookEvents.length > MAX_WEBHOOK_EVENTS) {
    store.webhookEvents = store.webhookEvents.slice(0, MAX_WEBHOOK_EVENTS);
  }
  saveStoreToDisk();
  return entry;
}

function isAuthorizedAdmin(req, parsedUrl) {
  const headerKey = String(req.headers["x-sanad-admin-key"] || "").trim();
  const authHeader = String(req.headers["authorization"] || "").replace(/^Bearer\s+/i, "").trim();
  const queryKey = String(parsedUrl.searchParams.get("adminKey") || "").trim();
  const candidate = headerKey || authHeader || queryKey;
  return Boolean(candidate && ADMIN_ACCESS_KEY && timingSafeEqualStr(candidate, ADMIN_ACCESS_KEY));
}

function buildAdminAnalytics() {
  const contactsArr = Array.from(store.contacts.values());
  const onlineList = [];
  const seenOnlineIds = new Set();

  for (const meta of store.connectedClients.values()) {
    const id = meta.sanadId || meta.socketId;
    if (!seenOnlineIds.has(id)) {
      seenOnlineIds.add(id);
      const contactInfo = meta.sanadId ? store.contacts.get(resolveCanonicalSanadId(meta.sanadId)) : null;
      onlineList.push({
        socketId: meta.socketId,
        sanadId: meta.sanadId || null,
        name: contactInfo?.name || meta.sanadId || "زائر غير مسجل",
        tier: contactInfo?.tier || "GUEST",
        platform: meta.platform || "mobile",
        roomId: meta.roomId || null,
        role: meta.role || "member",
        connectedAt: meta.connectedAt
      });
    }
  }

  const byTier = {};
  const byCountry = {};
  let activeAccounts = 0;
  let suspendedAccounts = 0;

  for (const c of contactsArr) {
    const t = c.tier || "TIER_2_5";
    const cc = c.countryCode || "YE";
    byTier[t] = (byTier[t] || 0) + 1;
    byCountry[cc] = (byCountry[cc] || 0) + 1;
    if (c.status === "suspended") suspendedAccounts += 1;
    else activeAccounts += 1;
  }

  const deliveryBreakdown = { sent: 0, delivered: 0, read: 0, failed: 0 };
  for (const m of store.messages) {
    const st = String(m.deliveryStatus || "delivered").toLowerCase();
    if (deliveryBreakdown[st] !== undefined) deliveryBreakdown[st] += 1;
  }

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      totalClients: contactsArr.length,
      activeClients: activeAccounts,
      suspendedClients: suspendedAccounts,
      onlineNowCount: onlineList.length,
      totalMessages: store.messages.length,
      activeRoomsCount: Array.from(store.activeRooms.values()).filter((r) => r.active).length,
      activeCallsCount: store.callSessions.size,
      webhookEventsCount: store.webhookEvents.length
    },
    breakdown: {
      byTier,
      byCountry,
      deliveryBreakdown
    },
    radio: readRadioCatalog(),
    onlineClients: onlineList,
    presence: getPresenceSnapshotList(),
    clients: contactsArr,
    rooms: Array.from(store.activeRooms.values()).map((r) => ({
      roomId: r.roomId,
      title: r.title,
      active: r.active,
      broadcasterSanadId: r.broadcasterSanadId,
      peerCount: r.peers.size
    })),
    activeCalls: Array.from(store.callSessions.values()),
    recentMessages: store.messages.slice(-100),
    webhookEvents: store.webhookEvents.slice(0, 50),
    auditLogs: store.adminAuditLogs.slice(0, 50),
    preferences: store.preferences,
    gateways: {
      email: Boolean(process.env.RESEND_API_KEY || process.env.SANAD_EMAIL_WEBHOOK_URL || process.env.SANAD_OTP_WEBHOOK_URL),
      social: Boolean(process.env.WHATSAPP_ACCESS_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID),
      sms: Boolean(
        (process.env.TWILIO_ACCOUNT_SID &&
          process.env.TWILIO_AUTH_TOKEN &&
          (process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_FROM || process.env.TWILIO_MESSAGING_SERVICE_SID)) ||
          process.env.SANAD_SMS_WEBHOOK_URL ||
          process.env.SANAD_OTP_WEBHOOK_URL
      ),
      voice: Boolean(
        (process.env.TWILIO_ACCOUNT_SID &&
          process.env.TWILIO_AUTH_TOKEN &&
          (process.env.TWILIO_FROM_NUMBER || process.env.TWILIO_FROM)) ||
          process.env.SANAD_VOICE_WEBHOOK_URL ||
          process.env.SANAD_OTP_WEBHOOK_URL
      ),
      push: Boolean(process.env.SANAD_PUSH_WEBHOOK_URL || process.env.FCM_SERVER_KEY),
      ai: Boolean(process.env.OPENAI_API_KEY || process.env.GEMINI_API_KEY || process.env.SANAD_AI_WEBHOOK_URL)
    }
  };
}

function buildCsvReport(analytics) {
  const rows = [
    ["sanadCode", "name", "phone", "email", "tier", "countryCode", "status", "source", "createdAt"]
  ];
  for (const c of analytics.clients) {
    rows.push([
      c.sanadCode || "",
      c.name || "",
      c.phone || "",
      c.email || "",
      c.tier || "",
      c.countryCode || "",
      c.status || "active",
      c.source || "",
      c.createdAt || ""
    ]);
  }
  return rows
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
    .join("\n");
}

function renderBuiltInAdminHtml() {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>SANAD • لوحة الإدارة والرقابة والراديو</title>
  <style>
    body{margin:0;background:#07121a;color:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;line-height:1.5}
    .wrap{max-width:1200px;margin:0 auto;padding:16px}
    .top{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;background:#0c1d28;border:1px solid rgba(45,212,191,.25);padding:14px;border-radius:14px;margin-bottom:14px}
    .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:10px;margin-bottom:14px}
    .kpi{background:#0c1d28;border:1px solid rgba(148,163,184,.2);border-radius:12px;padding:12px}
    .kpi .v{font-size:20px;font-weight:800;color:#2dd4bf;margin-top:4px}
    .card{background:#0c1d28;border:1px solid rgba(148,163,184,.2);border-radius:14px;padding:14px;margin-bottom:14px}
    input,select,button{font-family:inherit;border-radius:9px;border:1px solid rgba(148,163,184,.3);background:#07121a;color:#f1f5f9;padding:8px 11px;font-size:13px}
    button{cursor:pointer;background:#0f766e;border-color:#2dd4bf;font-weight:700}
    button.sec{background:#102634;border-color:rgba(148,163,184,.35)}
    button.warn{background:#b45309;border-color:#fbbf24}
    button.err{background:#991b1b;border-color:#f87171}
    table{width:100%;border-collapse:collapse;font-size:12.5px}
    th,td{padding:8px;border-bottom:1px solid rgba(148,163,184,.16);text-align:right}
    .preview-frame{width:100%;height:560px;border:1px solid rgba(45,212,191,.35);border-radius:12px;background:#07121a}
    .row{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
    audio{width:100%;margin-top:10px}
  </style>
</head>
<body>
  <div class="wrap">
    <div class="top">
      <div>
        <strong>منظومة سَنَد • شاشة الإدارة المركزية المستقلة</strong>
        <div style="font-size:12px;color:#94a3b8">إدارة الحسابات والعملاء والراديو والتقارير والمعاينة الفورية لشاشة العملاء</div>
      </div>
      <div class="row">
        <input id="adminKeyInp" type="password" placeholder="مفتاح الإدارة (Admin Key)" />
        <button id="loginBtn" type="button">دخول وتحديث</button>
        <button class="sec" id="exportJsonBtn" type="button">تقرير JSON</button>
        <button class="sec" id="exportCsvBtn" type="button">تقرير CSV</button>
      </div>
    </div>

    <div class="grid" id="kpiGrid"></div>

    <div class="card">
      <div class="row" style="justify-content:space-between;margin-bottom:8px">
        <strong>مراقبة وتشغيل راديو سَنَد من مجلد public/radio</strong>
        <div class="row">
          <button id="radioStartBtn" type="button">بدء بث الراديو</button>
          <button class="warn" id="radioStopBtn" type="button">إيقاف البث</button>
          <a class="sec" href="/client/sanad-radio-widget.html" target="_blank" rel="noopener noreferrer" style="padding:8px 11px;border-radius:9px;text-decoration:none;color:#f1f5f9">فتح ودجت الراديو</a>
        </div>
      </div>
      <div id="radioStatusInfo" style="font-size:12.5px;color:#cbd5e1"></div>
      <audio id="adminRadioPlayer" controls preload="metadata"></audio>
    </div>

    <div class="card">
      <div class="row" style="justify-content:space-between;margin-bottom:10px">
        <strong>إدارة الحسابات والبطاقات والعملاء</strong>
        <input id="searchClientInp" type="search" placeholder="بحث بالاسم أو الكود أو الرقم..." style="max-width:260px" />
      </div>
      <div class="row" style="margin-bottom:10px">
        <input id="newNameInp" placeholder="اسم العميل / الحساب" />
        <input id="newPhoneInp" placeholder="رقم الجوال" />
        <input id="newEmailInp" placeholder="البريد الإلكتروني" />
        <select id="newTierSel">
          <option value="TIER_1">TIER_1 (881)</option>
          <option value="TIER_2">TIER_2 (882)</option>
          <option value="TIER_2_5" selected>TIER_2_5 (885)</option>
          <option value="TIER_5">TIER_5 (887)</option>
          <option value="TIER_10_VIP">TIER_10_VIP (889)</option>
        </select>
        <button id="issueCardBtn" type="button">إصدار وتفعيل حساب</button>
      </div>
      <div style="overflow:auto">
        <table>
          <thead>
            <tr>
              <th>رقم / كود سَنَد</th>
              <th>الاسم</th>
              <th>الرقم / البريد</th>
              <th>الفئة</th>
              <th>الحالة</th>
              <th>إجراءات ومعاينة</th>
            </tr>
          </thead>
          <tbody id="clientsTbody"></tbody>
        </table>
      </div>
    </div>

    <div class="card">
      <div class="row" style="justify-content:space-between;margin-bottom:10px">
        <strong>المعاينة والدخول التلقائي إلى شاشة العملاء</strong>
        <div class="row">
          <button class="sec" id="openClientTabBtn" type="button">فتح شاشة العميل في تبويب جديد</button>
          <button class="sec" id="reloadPreviewBtn" type="button">تحديث المعاينة</button>
        </div>
      </div>
      <iframe id="clientPreviewFrame" class="preview-frame" src="/"></iframe>
    </div>

    <div class="card">
      <strong>المتواجدون حالياً وسجل العمليات والتقارير</strong>
      <div id="liveSummaryBox" style="font-size:12.5px;color:#cbd5e1;margin-top:8px"></div>
    </div>
  </div>

  <script>
    const keyInp = document.getElementById("adminKeyInp");
    keyInp.value = sessionStorage.getItem("sanad_admin_key") || "SANAD-ADMIN-2026";
    let lastData = null;

    function adminHeaders() {
      return {
        "Content-Type": "application/json",
        "X-Sanad-Admin-Key": keyInp.value.trim()
      };
    }

    function makeCell(text) {
      const td = document.createElement("td");
      td.textContent = text == null ? "" : String(text);
      return td;
    }

    function renderRadioBox(radio) {
      const tracks = (radio && radio.tracks) || [];
      const idx = tracks.length
        ? Math.max(0, Number(radio?.activeIndex || 0)) % tracks.length
        : 0;
      const current = tracks[idx] || null;
      const infoEl = document.getElementById("radioStatusInfo");
      infoEl.textContent =
        "الحالة: " + (radio?.live ? "بث مباشر نشط" : "جاهز للبث") +
        " | عدد المقاطع في public/radio: " + tracks.length +
        " | المقطع الحالي: " + (current ? current.title + " (" + current.url + ")" : "لا يوجد مقطع");

      const audioEl = document.getElementById("adminRadioPlayer");
      if (current && current.url && audioEl.getAttribute("src") !== current.url) {
        audioEl.src = current.url;
      }
      if (radio?.live && current?.url) {
        audioEl.play().catch(() => {});
      } else if (!radio?.live) {
        audioEl.pause();
      }
    }

    async function setRadioLive(live, activeIndex) {
      const payload = { live: Boolean(live) };
      if (typeof activeIndex === "number") payload.activeIndex = activeIndex;
      await fetch("/api/radio/state", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify(payload)
      });
      await loadAdminDashboard();
    }

    async function loadAdminDashboard() {
      sessionStorage.setItem("sanad_admin_key", keyInp.value.trim());
      const res = await fetch("/api/admin/overview", { headers: adminHeaders() });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        alert("تحقق من مفتاح الإدارة");
        return;
      }
      lastData = data;
      renderRadioBox(data.radio);

      const s = data.summary || {};
      const kpiGrid = document.getElementById("kpiGrid");
      kpiGrid.textContent = "";
      [
        ["إجمالي العملاء", s.totalClients || 0],
        ["المتواجدون الآن", s.onlineNowCount || 0],
        ["الحسابات النشطة", s.activeClients || 0],
        ["الحسابات الموقوفة", s.suspendedClients || 0],
        ["إجمالي الرسائل", s.totalMessages || 0],
        ["الغرف النشطة", s.activeRoomsCount || 0],
        ["المكالمات الجارية", s.activeCallsCount || 0],
        ["أحداث Webhook", s.webhookEventsCount || 0]
      ].forEach(([k, v]) => {
        const card = document.createElement("div");
        card.className = "kpi";
        const lbl = document.createElement("div");
        lbl.textContent = k;
        const val = document.createElement("div");
        val.className = "v";
        val.textContent = String(v);
        card.append(lbl, val);
        kpiGrid.appendChild(card);
      });

      const q = (document.getElementById("searchClientInp").value || "").trim().toLowerCase();
      const rows = (data.clients || []).filter((c) =>
        !q || [c.sanadCode, c.name, c.phone, c.email, c.tier].some((x) => String(x || "").toLowerCase().includes(q))
      );

      const tbody = document.getElementById("clientsTbody");
      tbody.textContent = "";
      if (!rows.length) {
        const tr = document.createElement("tr");
        const td = makeCell("لا توجد حسابات مسجلة بعد");
        td.colSpan = 6;
        tr.appendChild(td);
        tbody.appendChild(tr);
      } else {
        rows.forEach((c) => {
          const tr = document.createElement("tr");
          const codeTd = makeCell(c.sanadCode);
          codeTd.style.fontWeight = "700";
          const contactLabel = [c.phone || "", c.email || ""].filter(Boolean).join(" • ");
          tr.append(
            codeTd,
            makeCell(c.name || ""),
            makeCell(contactLabel),
            makeCell(c.tier || ""),
            makeCell(c.status || "active")
          );

          const actTd = document.createElement("td");
          const previewBtn = document.createElement("button");
          previewBtn.type = "button";
          previewBtn.className = "sec";
          previewBtn.textContent = "معاينة ودخول";
          previewBtn.onclick = () => {
            document.getElementById("clientPreviewFrame").src =
              "/?previewClient=" + encodeURIComponent(c.sanadCode) + "&adminPreview=1";
          };

          const statusBtn = document.createElement("button");
          statusBtn.type = "button";
          statusBtn.className = "warn";
          const isSuspended = c.status === "suspended";
          statusBtn.textContent = isSuspended ? "تفعيل" : "إيقاف";
          statusBtn.onclick = async () => {
            await fetch("/api/admin/clients/status", {
              method: "POST",
              headers: adminHeaders(),
              body: JSON.stringify({ sanadCode: c.sanadCode, status: isSuspended ? "active" : "suspended" })
            });
            await loadAdminDashboard();
          };

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "err";
          delBtn.textContent = "حذف";
          delBtn.onclick = async () => {
            await fetch("/api/admin/clients/delete", {
              method: "POST",
              headers: adminHeaders(),
              body: JSON.stringify({ sanadCode: c.sanadCode })
            });
            await loadAdminDashboard();
          };

          actTd.append(previewBtn, " ", statusBtn, " ", delBtn);
          tr.appendChild(actTd);
          tbody.appendChild(tr);
        });
      }

      const summaryBox = document.getElementById("liveSummaryBox");
      summaryBox.textContent = "";
      const onlineLine = document.createElement("div");
      onlineLine.textContent =
        "المتواجدون الآن: " +
        ((data.onlineClients || []).map((o) => (o.name || o.socketId) + " [" + o.role + "]").join(" ، ") || "لا يوجد متصلون حالياً");
      const gwLine = document.createElement("div");
      gwLine.style.marginTop = "6px";
      gwLine.textContent = "البوابات: " + JSON.stringify(data.gateways || {});
      const auditLine = document.createElement("div");
      auditLine.style.marginTop = "6px";
      auditLine.textContent =
        "آخر العمليات الإدارية: " +
        ((data.auditLogs || []).slice(0, 5).map((a) => a.action + " (" + new Date(a.at).toLocaleTimeString() + ")").join(" | ") || "لا يوجد");
      summaryBox.append(onlineLine, gwLine, auditLine);
    }

    document.getElementById("radioStartBtn").addEventListener("click", () => setRadioLive(true));
    document.getElementById("radioStopBtn").addEventListener("click", () => setRadioLive(false));

    document.getElementById("adminRadioPlayer").addEventListener("ended", async () => {
      const tracks = lastData?.radio?.tracks || [];
      if (!tracks.length) return;
      const nextIdx = ((Number(lastData?.radio?.activeIndex || 0)) + 1) % tracks.length;
      await setRadioLive(Boolean(lastData?.radio?.live), nextIdx);
    });

    document.getElementById("issueCardBtn").addEventListener("click", async () => {
      const name = document.getElementById("newNameInp").value.trim();
      const phone = document.getElementById("newPhoneInp").value.trim();
      const email = document.getElementById("newEmailInp").value.trim();
      const tier = document.getElementById("newTierSel").value;
      const res = await fetch("/api/admin/clients/create", {
        method: "POST",
        headers: adminHeaders(),
        body: JSON.stringify({ name, phone, email, tier })
      });
      const out = await res.json().catch(() => ({}));
      if (out.ok && out.client) {
        document.getElementById("newNameInp").value = "";
        document.getElementById("newPhoneInp").value = "";
        document.getElementById("newEmailInp").value = "";
        document.getElementById("clientPreviewFrame").src =
          "/?previewClient=" + encodeURIComponent(out.client.sanadCode) + "&adminPreview=1";
      }
      await loadAdminDashboard();
    });

    document.getElementById("loginBtn").addEventListener("click", loadAdminDashboard);
    document.getElementById("searchClientInp").addEventListener("input", loadAdminDashboard);
    document.getElementById("reloadPreviewBtn").addEventListener("click", () => {
      const f = document.getElementById("clientPreviewFrame");
      f.src = f.src;
    });
    document.getElementById("openClientTabBtn").addEventListener("click", () => {
      window.open("/", "_blank", "noopener,noreferrer");
    });
    document.getElementById("exportJsonBtn").addEventListener("click", () => {
      if (!lastData) return;
      const blob = new Blob([JSON.stringify(lastData, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "sanad-admin-report.json";
      a.click();
    });
    document.getElementById("exportCsvBtn").addEventListener("click", async () => {
      const res = await fetch("/api/admin/reports/export?format=csv", { headers: adminHeaders() });
      const txt = await res.text();
      const blob = new Blob([txt], { type: "text/csv;charset=utf-8;" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "sanad-clients-report.csv";
      a.click();
    });

    loadAdminDashboard();
    setInterval(loadAdminDashboard, 10000);
  </script>
</body>
</html>`;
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
        html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.7"><h3>منظومة سَنَد الذكية الرقمية</h3><p>رمز التحقق الخاص بك (المكوّن من 6 أرقام) هو: <strong style="font-size:22px;letter-spacing:3px">${code}</strong></p>${subscriberName ? `<p>المستفيد: ${subscriberName}</p>` : ""}${tier ? `<p>الفئة: ${tier}</p>` : ""}</div>`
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
  const recipientEmail = String(email || (String(target || "").includes("@") ? String(target).trim() : "")).trim();
  const recipientPhone = String(phone || (!String(target || "").includes("@") ? String(target || "").trim() : "")).trim();
  const normalizedChannel = String(channel || "").toLowerCase();

  if (normalizedChannel === "email" || (!normalizedChannel && recipientEmail)) {
    return sendEmailOtp({ to: recipientEmail, code, subscriberName, tier });
  }

  if (recipientEmail && (normalizedChannel === "sms" || normalizedChannel === "voice_call" || normalizedChannel === "voice")) {
    const mailPrimary = await sendEmailOtp({ to: recipientEmail, code, subscriberName, tier });
    if (mailPrimary.delivered) return mailPrimary;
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

async function runSmartAssistant({ prompt, context }) {
  const cleanPrompt = String(prompt || "").trim();
  if (!cleanPrompt) {
    return { ok: false, error: "empty_prompt" };
  }

  if (process.env.SANAD_AI_WEBHOOK_URL) {
    const resp = await fetch(process.env.SANAD_AI_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: cleanPrompt, context: context || {} })
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok) {
      return {
        ok: true,
        provider: "webhook",
        reply: String(data?.reply || data?.answer || data?.text || "")
      };
    }
  }

  if (process.env.OPENAI_API_KEY) {
    const resp = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: "أنت مساعد ذكي لمنظومة سَنَد. أجب بوضوح ودقة وباللغة العربية."
          },
          { role: "user", content: cleanPrompt }
        ]
      })
    });
    const data = await resp.json().catch(() => ({}));
    const text = data?.choices?.[0]?.message?.content;
    if (resp.ok && text) {
      return { ok: true, provider: "openai", reply: String(text).trim() };
    }
  }

  return {
    ok: true,
    provider: "sanad_local_engine",
    reply: `تم استلام طلبك في سَنَد: "${cleanPrompt}". النظام نشط وجاهز لإدارة أرقام 88 حسب الفئات، رموز التحقق، بطاقات vCard، والاتصال الفوري.`
  };
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 25 * 1024 * 1024) {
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

function applyBaseHeaders(res, allowAllOrigins = true) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Sanad-Admin-Key");
  if (allowAllOrigins) {
    res.setHeader("Access-Control-Allow-Origin", "*");
  }
}

function sendJson(res, statusCode, payload, allowAllOrigins = true) {
  applyBaseHeaders(res, allowAllOrigins);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.writeHead(statusCode);
  res.end(JSON.stringify(payload));
}

function serveStaticFile(res, filePath) {
  fs.readFile(filePath, (err, content) => {
    if (err) {
      applyBaseHeaders(res, true);
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    applyBaseHeaders(res, true);
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(content);
  });
}

function resolveSafePublicPath(requestPathname) {
  const safePath = requestPathname === "/" ? "/index.html" : requestPathname;
  const resolved = path.resolve(PUBLIC_DIR, "." + safePath);
  const rootReal = fs.realpathSync(PUBLIC_DIR);
  const rootWithSep = rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep;
  if (!resolved.startsWith(rootWithSep) && resolved !== rootReal) {
    return null;
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    return null;
  }
  const realFile = fs.realpathSync(resolved);
  if (!realFile.startsWith(rootWithSep) && realFile !== rootReal) {
    return null;
  }
  return realFile;
}

const server = http.createServer(async (req, res) => {
  const startedAt = Date.now();
  try {
    const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = parsedUrl.pathname;

    if (req.method === "OPTIONS") {
      applyBaseHeaders(res, true);
      res.writeHead(204);
      return res.end();
    }

    if (req.method === "GET" && pathname === "/api/radio/state") {
      return sendJson(res, 200, { ok: true, radio: readRadioCatalog() });
    }

    if (req.method === "POST" && pathname === "/api/radio/state") {
      if (!isAuthorizedAdmin(req, parsedUrl)) {
        return sendJson(res, 401, { ok: false, error: "unauthorized_admin_access" }, false);
      }
      try {
        const body = await readJsonBody(req);
        if (typeof body.live === "boolean") store.radioState.live = body.live;
        if (body.activeIndex !== undefined) {
          const idxNum = Number(normalizeDigits(body.activeIndex));
          if (Number.isFinite(idxNum) && idxNum >= 0) {
            store.radioState.activeIndex = Math.floor(idxNum);
          }
        }
        store.radioState.updatedAt = new Date().toISOString();
        logAdminAction("admin_radio_state", {
          live: store.radioState.live,
          activeIndex: store.radioState.activeIndex
        });
        const radio = readRadioCatalog();
        broadcastPacket(wssRef, { type: "radio_state", radio });
        return sendJson(res, 200, { ok: true, radio }, false);
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message || "radio_update_failed" }, false);
      }
    }

    if (req.method === "POST" && pathname === "/api/push/register") {
      try {
        const body = await readJsonBody(req);
        const sanadId = resolveCanonicalSanadId(body.sanadId || "");
        const token = String(body.token || body.pushToken || "").trim();
        const platform = String(body.platform || "mobile").trim();
        if (!sanadId || !token) {
          return sendJson(res, 400, { ok: false, error: "missing_sanadId_or_token" });
        }
        store.pushTokens.set(normalizeTargetKey(sanadId), {
          sanadId,
          token,
          platform,
          updatedAt: new Date().toISOString()
        });
        saveStoreToDisk();
        return sendJson(res, 200, { ok: true, sanadId, platform });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message || "push_register_failed" });
      }
    }

    if (req.method === "POST" && pathname === "/api/presence/update") {
      try {
        const body = await readJsonBody(req);
        const sanadId = String(body.sanadId || "").trim();
        if (!sanadId) {
          return sendJson(res, 400, { ok: false, error: "missing_sanadId" });
        }
        const rec = setPeerPresenceRecord({
          sanadId,
          mode: body.mode || "online",
          platform: body.platform || "mobile",
          ts: Date.now()
        });
        broadcastPacket(wssRef, { type: "presence_ping", ...rec });
        return sendJson(res, 200, { ok: true, presence: rec });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message || "presence_update_failed" });
      }
    }

    if (pathname.startsWith("/api/admin/")) {
      if (!isAuthorizedAdmin(req, parsedUrl)) {
        return sendJson(res, 401, { ok: false, error: "unauthorized_admin_access" }, false);
      }

      if (req.method === "GET" && pathname === "/api/admin/overview") {
        return sendJson(res, 200, { ok: true, ...buildAdminAnalytics() }, false);
      }

      if (req.method === "GET" && pathname === "/api/admin/reports/export") {
        const analytics = buildAdminAnalytics();
        const fmt = String(parsedUrl.searchParams.get("format") || "json").toLowerCase();
        if (fmt === "csv") {
          const csv = buildCsvReport(analytics);
          applyBaseHeaders(res, false);
          res.writeHead(200, {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="sanad-clients-report.csv"'
          });
          return res.end(csv);
        }
        return sendJson(res, 200, { ok: true, report: analytics }, false);
      }

      if (req.method === "POST" && pathname === "/api/admin/clients/create") {
        try {
          const body = await readJsonBody(req);
          const tier = TIER_88_SCHEMES[body.tier] ? body.tier : "TIER_2_5";
          const countryCode = String(body.countryCode || "YE").toUpperCase();
          const code = String(body.sanadCode || "").trim() || buildSanadProtocolCode(tier, countryCode);
          const client = upsertUnifiedContact({
            sanadCode: code,
            name: body.name || code,
            phone: body.phone || "",
            email: body.email || "",
            tier,
            countryCode,
            status: "active",
            source: "admin_issued"
          });
          logAdminAction("admin_create_client", { sanadCode: code, tier });
          broadcastPacket(wssRef, { type: "contact_updated", contact: client });
          return sendJson(res, 200, { ok: true, client }, false);
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message }, false);
        }
      }

      if (req.method === "POST" && pathname === "/api/admin/clients/status") {
        try {
          const body = await readJsonBody(req);
          const code = String(body.sanadCode || "").trim();
          const status = body.status === "suspended" ? "suspended" : "active";
          const existing = store.contacts.get(code);
          if (!existing) return sendJson(res, 404, { ok: false, error: "client_not_found" }, false);
          const updated = upsertUnifiedContact({ ...existing, status });
          logAdminAction("admin_client_status", { sanadCode: code, status });
          return sendJson(res, 200, { ok: true, client: updated }, false);
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message }, false);
        }
      }

      if (req.method === "POST" && pathname === "/api/admin/clients/delete") {
        try {
          const body = await readJsonBody(req);
          const code = String(body.sanadCode || "").trim();
          store.contacts.delete(code);
          store.cards.delete(code);
          saveStoreToDisk();
          logAdminAction("admin_delete_client", { sanadCode: code });
          return sendJson(res, 200, { ok: true, deleted: code }, false);
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message }, false);
        }
      }

      if (req.method === "POST" && pathname === "/api/admin/services/toggle") {
        try {
          const body = await readJsonBody(req);
          if (body.servicesEnabled && typeof body.servicesEnabled === "object") {
            store.preferences.servicesEnabled = {
              ...store.preferences.servicesEnabled,
              ...body.servicesEnabled
            };
          }
          if (body.language) store.preferences.language = String(body.language);
          saveStoreToDisk();
          logAdminAction("admin_update_services", { servicesEnabled: store.preferences.servicesEnabled });
          broadcastPacket(wssRef, { type: "preferences_updated", preferences: store.preferences });
          return sendJson(res, 200, { ok: true, preferences: store.preferences }, false);
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message }, false);
        }
      }

      if (req.method === "POST" && pathname === "/api/admin/preview/session") {
        try {
          const body = await readJsonBody(req);
          const code = String(body.sanadCode || "").trim();
          const client = store.contacts.get(code) || null;
          logAdminAction("admin_preview_client", { sanadCode: code || "guest" });
          return sendJson(res, 200, {
            ok: true,
            previewUrl: `/?previewClient=${encodeURIComponent(code)}&adminPreview=1`,
            client
          }, false);
        } catch (err) {
          return sendJson(res, 400, { ok: false, error: err.message }, false);
        }
      }

      return sendJson(res, 404, { ok: false, error: "admin_route_not_found" }, false);
    }

    if (req.method === "GET" && pathname === "/api/webhooks/whatsapp") {
      const mode = parsedUrl.searchParams.get("hub.mode");
      const token = parsedUrl.searchParams.get("hub.verify_token");
      const challenge = parsedUrl.searchParams.get("hub.challenge");
      const expectedToken = process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN || "sanad_wa_verify_token";

      if (mode === "subscribe" && token === expectedToken && challenge) {
        applyBaseHeaders(res, true);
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
                id: m?.id || `in-${Date.now()}-${crypto.randomInt(100, 999)}`,
                whatsappMessageId: m?.id || null,
                threadId: "general",
                sender: senderLabel,
                senderName: senderLabel,
                fromPhone,
                text: textBody,
                direction: "inbound",
                channel: "social",
                deliveryStatus: "delivered",
                time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
              };

              appendMessageRecord(incoming);
              incomingMessages.push(incoming);
              broadcastPacket(wssRef, { type: "new_message", message: incoming });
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
          appendMessageRecord(msg);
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
      const previewCode = String(parsedUrl.searchParams.get("previewClient") || "").trim();
      const previewClient = previewCode ? store.contacts.get(resolveCanonicalSanadId(previewCode)) || null : null;
      const accountKey = normalizeTargetKey(parsedUrl.searchParams.get("account") || "");
      const identityState = accountKey ? store.userIdentities.get(accountKey) || null : null;

      return sendJson(res, 200, {
        ok: true,
        service: "SANAD_UNIFIED_SERVER",
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
        connections: store.connectedClients.size,
        previewClient,
        identities: identityState,
        presence: getPresenceSnapshotList(),
        radio: readRadioCatalog(),
        activeRooms: Array.from(store.activeRooms.values()).map((r) => ({
          roomId: r.roomId,
          title: r.title,
          active: r.active,
          broadcasterSanadId: r.broadcasterSanadId,
          peerCount: r.peers.size
        })),
        preferences: {
          language: store.preferences.language,
          preferredTab: store.preferences.preferredTab,
          customTabsOrder: store.preferences.customTabsOrder,
          servicesEnabled: store.preferences.servicesEnabled
        },
        messages: store.messages.slice(-150)
      });
    }

    if (req.method === "GET" && pathname === "/api/identities") {
      const accountKey = normalizeTargetKey(parsedUrl.searchParams.get("account") || "");
      if (!accountKey) {
        return sendJson(res, 400, { ok: false, error: "missing_account" });
      }
      const entry = store.userIdentities.get(accountKey) || { activeCode: null, codes: [] };
      const detailedCodes = entry.codes.map((code) => ({
        sanadCode: code,
        active: code === entry.activeCode,
        contact: store.contacts.get(code) || null
      }));
      return sendJson(res, 200, {
        ok: true,
        account: accountKey,
        activeCode: entry.activeCode,
        codes: entry.codes,
        identities: detailedCodes
      });
    }

    if (req.method === "POST" && pathname === "/api/identities/switch") {
      try {
        const body = await readJsonBody(req);
        const accountKey = normalizeTargetKey(body.account || body.email || body.phone || "");
        const targetCode = String(body.sanadCode || body.code || "").trim();
        if (!accountKey || !targetCode) {
          return sendJson(res, 400, { ok: false, error: "missing_account_or_code" });
        }
        const updatedEntry = registerIdentityForAccount({
          accountKey,
          sanadCode: targetCode,
          setActive: true
        });
        const activeContact = store.contacts.get(targetCode) || null;
        return sendJson(res, 200, {
          ok: true,
          account: accountKey,
          activeCode: updatedEntry?.activeCode || targetCode,
          codes: updatedEntry?.codes || [targetCode],
          contact: activeContact
        });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message || "switch_identity_failed" });
      }
    }

    if (req.method === "GET" && pathname === "/api/contacts") {
      return sendJson(res, 200, {
        ok: true,
        contacts: Array.from(store.contacts.values()).filter((c) => c.status !== "suspended")
      });
    }

    if (req.method === "GET" && pathname.startsWith("/api/contacts/vcard/")) {
      const rawCode = decodeURIComponent(pathname.replace("/api/contacts/vcard/", "")).replace(/\.vcf$/i, "").trim();
      if (!rawCode) {
        return sendJson(res, 400, { ok: false, error: "missing_contact_code" });
      }
      const canonicalCode = resolveCanonicalSanadId(rawCode);
      const contact = store.contacts.get(canonicalCode) || store.contacts.get(rawCode) || {
        sanadCode: rawCode,
        name: parsedUrl.searchParams.get("name") || rawCode,
        phone: parsedUrl.searchParams.get("phone") || "",
        email: parsedUrl.searchParams.get("email") || ""
      };
      const vcardBody = buildVCardString(contact);
      applyBaseHeaders(res, true);
      res.writeHead(200, {
        "Content-Type": "text/vcard; charset=utf-8",
        "Content-Disposition": `inline; filename="${encodeURIComponent(rawCode)}.vcf"`
      });
      return res.end(vcardBody);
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
          tier: body.tier || "TIER_2_5",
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
        const safePatch = {};
        if (body.language) safePatch.language = String(body.language);
        if (body.preferredTab) safePatch.preferredTab = String(body.preferredTab);
        if (Array.isArray(body.customTabsOrder)) safePatch.customTabsOrder = body.customTabsOrder;
        store.preferences = { ...store.preferences, ...safePatch };
        saveStoreToDisk();
        return sendJson(res, 200, { ok: true, preferences: store.preferences });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (req.method === "POST" && pathname === "/api/auth/request-otp") {
      try {
        const body = await readJsonBody(req);
        const email = String(body.email || "").trim();
        const phone = normalizeDigits(body.phone || "");
        const target = String(body.target || email || phone || "").trim();

        if (!target) {
          return sendJson(res, 400, { ok: false, error: "missing_target" });
        }

        const code = generateSecureOtp();
        const tier = TIER_88_SCHEMES[body.tier] ? body.tier : "TIER_2_5";
        const countryCode = String(body.countryCode || "YE").toUpperCase();
        const protocolCode = buildSanadProtocolCode(tier, countryCode);
        const subscriberName = String(body.subscriberName || "سَنَد").trim() || "سَنَد";
        const requestedChannel = String(body.channel || (email ? "email" : "sms")).trim();

        const otpPayload = {
          code,
          target,
          email,
          phone,
          channel: requestedChannel,
          tier,
          countryCode,
          protocolCode,
          subscriberName,
          attempts: 0,
          expiresAt: Date.now() + 15 * 60 * 1000
        };

        const keys = new Set([normalizeTargetKey(target)]);
        if (email) keys.add(normalizeTargetKey(email));
        if (phone) keys.add(normalizeTargetKey(phone));
        for (const k of keys) {
          if (k) store.otps.set(k, otpPayload);
        }

        const delivery = await sendOtpAcrossChannels({
          channel: requestedChannel,
          target,
          phone,
          email,
          code,
          subscriberName,
          tier
        });

        return sendJson(res, 200, {
          ok: true,
          otpDigits: OTP_LENGTH,
          protocolCode,
          delivered: Boolean(delivery.delivered),
          gatewayDelivered: Boolean(delivery.delivered),
          channelUsed: delivery.channel || requestedChannel,
          deliveryDetail: delivery.delivered ? "dispatched" : delivery.reason,
          message: delivery.delivered
            ? `تم إرسال رمز التحقق المكوّن من ${OTP_LENGTH} أرقام إلى بريدك/قناتك بنجاح.`
            : `تم إنشاء رمز التحقق المكوّن من ${OTP_LENGTH} أرقام وفق مخطط سَنَد (${protocolCode}).`,
          expiresInSec: 900
        });
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message || "otp_dispatch_failed" });
      }
    }

    if (req.method === "POST" && pathname === "/api/auth/verify-card") {
      try {
        const body = await readJsonBody(req);
        const email = String(body.email || "").trim();
        const phone = normalizeDigits(body.phone || "");
        const target = String(body.target || email || phone || "").trim();
        const enteredCode = normalizeDigits(body.code || "");

        if (!/^\d{6}$/.test(enteredCode)) {
          return sendJson(res, 400, { ok: false, error: "invalid_otp_format_6_digits" });
        }

        const candidateKeys = [
          normalizeTargetKey(target),
          normalizeTargetKey(email),
          normalizeTargetKey(phone)
        ].filter(Boolean);

        let matchedKey = null;
        let pending = null;
        for (const k of candidateKeys) {
          if (store.otps.has(k)) {
            matchedKey = k;
            pending = store.otps.get(k);
            break;
          }
        }

        if (!pending) {
          return sendJson(res, 400, { ok: false, error: "otp_not_found_or_request_new_code" });
        }
        if (pending.expiresAt < Date.now()) {
          for (const k of candidateKeys) store.otps.delete(k);
          return sendJson(res, 400, { ok: false, error: "expired_otp" });
        }
        if (pending.attempts >= 5) {
          for (const k of candidateKeys) store.otps.delete(k);
          return sendJson(res, 429, { ok: false, error: "too_many_attempts" });
        }

        pending.attempts += 1;
        if (pending.code !== enteredCode) {
          return sendJson(res, 401, { ok: false, error: "invalid_otp" });
        }

        for (const k of candidateKeys) store.otps.delete(k);
        if (matchedKey) store.otps.delete(matchedKey);

        const tier = TIER_88_SCHEMES[body.tier] ? body.tier : (pending.tier || "TIER_2_5");
        const countryCode = String(body.countryCode || pending.countryCode || "YE").toUpperCase();
        const protocolCode = pending.protocolCode || buildSanadProtocolCode(tier, countryCode);
        const codeTag = TIER_CODES[tier] || "SB";
        const holderName = String(body.subscriberName || pending.subscriberName || "سَنَد").trim() || "سَنَد";
        const finalEmail = email || pending.email || "";
        const finalPhone = phone || pending.phone || "";

        const card = {
          protocolCode,
          cardNumber: protocolCode,
          fullCardId: protocolCode,
          codeTag,
          tier,
          countryCode,
          holderName,
          subscriberName: holderName,
          email: finalEmail,
          phone: finalPhone,
          welcomeMessage: "مرحباً بكم في سَنَد — بطاقة رقمية موثّقة برقم سَنَد 88 النظامي",
          issuedAt: new Date().toISOString()
        };

        for (const k of candidateKeys) store.cards.set(k, card);
        store.cards.set(protocolCode, card);

        const autoSavedContact = upsertUnifiedContact({
          sanadCode: protocolCode,
          name: holderName,
          phone: finalPhone,
          email: finalEmail,
          tier,
          countryCode,
          status: "active",
          source: "card_verified_auto"
        });

        for (const k of candidateKeys) {
          if (k) registerIdentityForAccount({ accountKey: k, sanadCode: protocolCode, setActive: true });
        }

        broadcastPacket(wssRef, { type: "contact_updated", contact: autoSavedContact });

        return sendJson(res, 200, {
          ok: true,
          protocolCode,
          cardNumber: protocolCode,
          fullCardId: protocolCode,
          tier,
          welcomeMessage: card.welcomeMessage,
          card,
          contact: autoSavedContact
        });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message || "verify_failed" });
      }
    }

    if (req.method === "POST" && pathname === "/api/ai/assist") {
      try {
        const body = await readJsonBody(req);
        const result = await runSmartAssistant({ prompt: body.prompt, context: body.context });
        if (!result.ok) {
          return sendJson(res, 400, result);
        }
        return sendJson(res, 200, result);
      } catch (err) {
        return sendJson(res, 500, { ok: false, error: err.message || "ai_assist_failed" });
      }
    }

    if (req.method === "POST" && pathname === "/api/messages/status") {
      try {
        const body = await readJsonBody(req);
        const messageId = String(body.messageId || body.id || "").trim();
        const status = String(body.status || "delivered").trim().toLowerCase();
        if (!messageId) {
          return sendJson(res, 400, { ok: false, error: "missing_messageId" });
        }
        const updated = updateStoredMessageStatus(wssRef, {
          messageId,
          waMessageId: body.whatsappMessageId || null,
          status,
          timestamp: body.timestamp || Math.floor(Date.now() / 1000)
        });
        return sendJson(res, 200, { ok: true, status: updated });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message || "message_status_failed" });
      }
    }

    if (req.method === "POST" && pathname === "/api/messages/send") {
      try {
        const body = await readJsonBody(req);
        const msgId = String(body.id || body.messageId || `msg-${Date.now()}-${crypto.randomInt(100, 999)}`);
        const threadId = String(body.threadId || "general");
        const senderName = String(body.senderName || "سَنَد");
        const senderId = String(body.senderId || "").trim();
        const text = String(body.text || "");
        const rawRecipient = String(body.recipientPhone || body.to || "").trim();
        const canonicalRecipient = rawRecipient ? resolveCanonicalSanadId(rawRecipient) : "";

        let externalResult = null;
        if (rawRecipient && normalizePhoneDigits(rawRecipient) && !rawRecipient.startsWith("88") && text) {
          externalResult = await sendSocialTextMessage({
            to: rawRecipient,
            text,
            senderName
          });
          if (externalResult.delivered && externalResult.externalMessageId) {
            linkMessageId(msgId, externalResult.externalMessageId);
          }
        }

        const recipientOnlineNow = canonicalRecipient ? isPeerOnlineNow(canonicalRecipient) : false;

        const msgRecord = {
          id: msgId,
          whatsappMessageId: externalResult?.externalMessageId || null,
          threadId,
          sender: senderName,
          senderId: senderId || "88500001",
          senderName,
          recipientPhone: canonicalRecipient || rawRecipient || undefined,
          replyTo: body.replyTo || null,
          text,
          audioDataUrl: body.audioDataUrl || undefined,
          attachmentName: body.attachmentName || undefined,
          attachmentType: body.attachmentType || undefined,
          attachmentDataUrl: body.attachmentDataUrl || undefined,
          oneTime: Boolean(body.oneTime),
          deliveryStatus: externalResult
            ? (externalResult.delivered ? "sent" : "delivered")
            : (recipientOnlineNow ? "delivered" : "sent"),
          deliveryError: externalResult && !externalResult.delivered ? externalResult.reason : null,
          channelNotice: externalResult && externalResult.delivered ? "external_channel_sent" : null,
          time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
        };

        appendMessageRecord(msgRecord);

        let deliveredRealtime = false;
        if (canonicalRecipient) {
          deliveredRealtime = sendToSanadId(canonicalRecipient, { type: "new_message", message: msgRecord });
          if (deliveredRealtime && msgRecord.deliveryStatus === "sent") {
            msgRecord.deliveryStatus = "delivered";
            saveStoreToDisk();
          }
          if (senderId) {
            sendToSanadId(senderId, { type: "new_message", message: msgRecord });
          }
        } else {
          broadcastPacket(wssRef, { type: "new_message", message: msgRecord });
          deliveredRealtime = store.connectedClients.size > 0;
        }

        let pushInfo = { delivered: false, hasToken: false };
        if (canonicalRecipient && !deliveredRealtime) {
          pushInfo = await dispatchMobilePushNotification({
            toSanadId: canonicalRecipient,
            title: `رسالة جديدة من ${senderName}`,
            body: text || "مرفق جديد في سَنَد",
            data: { kind: "message", messageId: msgId, from: senderId }
          });
        }

        return sendJson(res, 200, {
          ok: true,
          deliveredRealtime,
          recipientOnline: recipientOnlineNow,
          message: msgRecord,
          external: externalResult,
          push: pushInfo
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
        saveStoreToDisk();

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
        const fromId = body.from ? resolveCanonicalSanadId(body.from) : null;
        const toId = body.to ? resolveCanonicalSanadId(body.to) : "SANAD";
        const sessionId = String(body.sessionId || body.roomCode || toId || "sanad-call");
        const targetRoom = getOrCreateRoom(body.roomCode || toId || "SANAD-MAIN");

        if (action === "broadcast_start") {
          targetRoom.active = true;
          targetRoom.title = body.title || targetRoom.roomId;
          targetRoom.broadcasterSanadId = fromId || null;
          store.radioState.live = true;
          store.radioState.updatedAt = new Date().toISOString();
          saveStoreToDisk();
        } else if (action === "broadcast_stop") {
          targetRoom.active = false;
          targetRoom.broadcasterSanadId = null;
          store.radioState.live = false;
          store.radioState.updatedAt = new Date().toISOString();
          saveStoreToDisk();
        }

        const signalPacket = {
          action,
          mode,
          callKind,
          from: fromId,
          to: toId,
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

        let directSent = false;
        const targetOnline = toId && toId !== "SANAD" ? isPeerOnlineNow(toId) : false;

        if (toId && mode === "direct") {
          directSent = sendToSanadId(toId, { type: "call_signal", signal: signalPacket, ...signalPacket });
        } else {
          broadcastPacket(
            wssRef,
            { type: "call_signal", signal: signalPacket, ...signalPacket },
            (c) => !fromId || resolveCanonicalSanadId(c.sanadId) !== fromId
          );
        }

        let pushInfo = { delivered: false, hasToken: false };
        if (action === "start" && toId && mode === "direct" && !directSent) {
          pushInfo = await dispatchMobilePushNotification({
            toSanadId: toId,
            title: callKind === "video" ? "مكالمة فيديو واردة عبر سَنَد" : "مكالمة صوتية واردة عبر سَنَد",
            body: `من ${fromId || "سَنَد"}`,
            data: { kind: "incoming_call", callKind, from: fromId || "", sessionId }
          });
        }

        return sendJson(res, 200, {
          ok: true,
          deliveredRealtime: directSent,
          recipientOnline: targetOnline,
          signal: signalPacket,
          push: pushInfo,
          room: { roomId: targetRoom.roomId, active: targetRoom.active, title: targetRoom.title }
        });
      } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
      }
    }

    if (req.method === "POST" && pathname === "/api/cards/reset") {
      if (!isAuthorizedAdmin(req, parsedUrl)) {
        return sendJson(res, 403, { ok: false, error: "global_reset_disabled_for_clients" }, false);
      }
      store.otps.clear();
      store.cards.clear();
      store.contacts.clear();
      store.userIdentities.clear();
      store.peerPresence.clear();
      store.messages = [];
      store.waDeliveryStatuses.clear();
      store.waMessageIdByLocalId.clear();
      store.localIdByWaMessageId.clear();
      saveStoreToDisk();
      logAdminAction("admin_global_reset", {});
      return sendJson(res, 200, { ok: true, resetByAdmin: true }, false);
    }

    if (pathname.startsWith("/api/")) {
      return sendJson(res, 404, { ok: false, error: "api_route_not_found" });
    }

    if (req.method === "GET" && (pathname === "/admin" || pathname === "/admin/")) {
      const customAdminHtml = path.join(ADMIN_DIR, "admin.html");
      if (fs.existsSync(customAdminHtml)) {
        return serveStaticFile(res, customAdminHtml);
      }
      applyBaseHeaders(res, true);
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(renderBuiltInAdminHtml());
    }

    if (req.method === "GET") {
      if (pathname === "/onboarding" || pathname === "/onboarding/") {
        const onboardingFile = resolveSafePublicPath("/onboarding.html");
        if (onboardingFile) return serveStaticFile(res, onboardingFile);
      }
      if (pathname === "/client" || pathname === "/client/") {
        const clientFile = resolveSafePublicPath("/client.html");
        if (clientFile) return serveStaticFile(res, clientFile);
      }

      const resolvedStatic = resolveSafePublicPath(pathname);
      if (resolvedStatic) {
        return serveStaticFile(res, resolvedStatic);
      }

      const fallbackIndex = resolveSafePublicPath("/index.html");
      if (fallbackIndex) {
        return serveStaticFile(res, fallbackIndex);
      }
    }

    applyBaseHeaders(res, true);
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  } catch (err) {
    console.error("HTTP request error:", err.message);
    if (!res.headersSent) {
      sendJson(res, 500, { ok: false, error: "internal_server_error" });
    }
  }
});

const wss = new WebSocketServer({ server });
wssRef = wss;

wss.on("connection", (ws) => {
  const socketId = "sock-" + crypto.randomBytes(6).toString("hex");
  ws._sanadSocketId = socketId;
  store.connectedClients.set(socketId, {
    socketId,
    ws,
    sanadId: null,
    platform: "mobile",
    roomId: null,
    role: "member",
    connectedAt: new Date().toISOString()
  });
  ws.send(JSON.stringify({
    type: "connected",
    service: "SANAD_UNIFIED_SERVER",
    socketId,
    presence: getPresenceSnapshotList(),
    radio: readRadioCatalog()
  }));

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

    if (pkt.type === "ping") {
      if (client.sanadId) {
        setPeerPresenceRecord({
          sanadId: client.sanadId,
          mode: "online",
          platform: client.platform,
          ts: Date.now()
        });
      }
      try { ws.send(JSON.stringify({ type: "pong", ts: Date.now() })); } catch (_) {}
      return;
    }

    if (pkt.type === "register_sanad") {
      const canonicalId = pkt.sanadId ? resolveCanonicalSanadId(pkt.sanadId) : null;
      client.sanadId = canonicalId || null;
      client.platform = pkt.platform ? String(pkt.platform).trim() : client.platform;
      if (pkt.role === "admin" && pkt.adminKey && timingSafeEqualStr(pkt.adminKey, ADMIN_ACCESS_KEY)) {
        client.role = "admin";
      }
      if (pkt.roomId) {
        client.roomId = String(pkt.roomId).trim();
        const room = getOrCreateRoom(client.roomId);
        if (client.sanadId) room.peers.add(client.sanadId);
      }
      if (client.sanadId) {
        const pres = setPeerPresenceRecord({
          sanadId: client.sanadId,
          mode: pkt.mode || "online",
          platform: client.platform,
          ts: Date.now()
        });
        broadcastPacket(wssRef, { type: "presence_ping", ...pres }, (c) => c.ws !== ws);
      }
      ws.send(JSON.stringify({
        type: "registered",
        socketId,
        sanadId: client.sanadId,
        role: client.role,
        presence: getPresenceSnapshotList()
      }));
      return;
    }

    if (pkt.type === "presence_ping") {
      const targetId = pkt.sanadId || pkt.from || client.sanadId;
      if (targetId) {
        const canonicalId = resolveCanonicalSanadId(targetId);
        if (!client.sanadId) client.sanadId = canonicalId;
        const pres = setPeerPresenceRecord({
          sanadId: canonicalId,
          mode: pkt.mode || "online",
          platform: pkt.platform || client.platform || "mobile",
          ts: pkt.ts || Date.now()
        });
        broadcastPacket(wssRef, { type: "presence_ping", ...pres }, (c) => c.ws !== ws);
      }
      return;
    }

    if (pkt.type === "typing") {
      const forwardTyping = {
        type: "typing",
        from: client.sanadId || resolveCanonicalSanadId(pkt.from) || socketId,
        senderName: pkt.senderName || client.sanadId || "سَنَد",
        to: pkt.to ? resolveCanonicalSanadId(pkt.to) : null,
        ts: Date.now()
      };
      if (forwardTyping.to) {
        sendToSanadId(forwardTyping.to, forwardTyping);
      } else {
        broadcastPacket(wssRef, forwardTyping, (c) => c.ws !== ws);
      }
      return;
    }

    if (pkt.type === "message_ack") {
      const messageId = String(pkt.messageId || pkt.id || "").trim();
      const status = String(pkt.status || "delivered").trim().toLowerCase();
      if (messageId) {
        updateStoredMessageStatus(wssRef, {
          messageId,
          status,
          timestamp: Math.floor(Date.now() / 1000)
        });
      }
      return;
    }

    if (pkt.type === "switch_identity") {
      const nextCode = pkt.sanadCode ? resolveCanonicalSanadId(pkt.sanadCode) : null;
      client.sanadId = nextCode;
      if (pkt.account) {
        const accKey = normalizeTargetKey(pkt.account);
        if (accKey && nextCode) {
          registerIdentityForAccount({ accountKey: accKey, sanadCode: nextCode, setActive: true });
        }
      }
      if (nextCode) {
        const pres = setPeerPresenceRecord({
          sanadId: nextCode,
          mode: "online",
          platform: client.platform,
          ts: Date.now()
        });
        broadcastPacket(wssRef, { type: "presence_ping", ...pres }, (c) => c.ws !== ws);
      }
      ws.send(JSON.stringify({ type: "identity_switched", socketId, sanadId: client.sanadId }));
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
        from: client.sanadId || resolveCanonicalSanadId(pkt.from) || socketId,
        to: pkt.to ? resolveCanonicalSanadId(pkt.to) : null
      };
      if (forwardPayload.to) {
        sendToSanadId(forwardPayload.to, forwardPayload);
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
      store.radioState.live = room.active;
      store.radioState.updatedAt = new Date().toISOString();
      saveStoreToDisk();
      broadcastPacket(wssRef, {
        type: "broadcast_state",
        roomId,
        active: room.active,
        title: room.title,
        broadcasterSanadId: room.broadcasterSanadId,
        radio: readRadioCatalog()
      });
    }
  });

  ws.on("close", () => {
    const client = store.connectedClients.get(socketId);
    if (client) {
      if (client.sanadId) {
        const stillHasSocket = hasActiveWebSocketForId(client.sanadId);
        if (!stillHasSocket) {
          const pres = setPeerPresenceRecord({
            sanadId: client.sanadId,
            mode: "offline",
            platform: client.platform,
            ts: Date.now()
          });
          broadcastPacket(wssRef, { type: "presence_ping", ...pres });
        }
      }
      if (client.roomId && store.activeRooms.has(client.roomId)) {
        const room = store.activeRooms.get(client.roomId);
        if (client.sanadId) room.peers.delete(client.sanadId);
        if (room.broadcasterSanadId && room.broadcasterSanadId === client.sanadId) {
          room.active = false;
          room.broadcasterSanadId = null;
          broadcastPacket(wssRef, { type: "broadcast_state", roomId: room.roomId, active: false, title: room.title });
        }
      }
    }
    store.connectedClients.delete(socketId);
  });
});

process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
});

process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
});

ensureStorageDirs();
loadStoreFromDisk();

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD Unified Server listening on port ${PORT}`);
});
