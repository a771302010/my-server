"use strict";

const fs = require("fs");
const path = require("path");
const http = require("http");
const crypto = require("crypto");

function tryRequire(name) {
  try {
    return { mod: require(name), error: null };
  } catch (err) {
    return { mod: null, error: err };
  }
}

const expressPkg = tryRequire("express");
const wsPkg = tryRequire("ws");

if (!expressPkg.mod || !wsPkg.mod) {
  console.error(
    "تعذر تشغيل سيرفر استوديو سند: تأكد من وجود express و ws في package.json الخاص بالخدمة أو في الجذر.",
    {
      expressError: expressPkg.error?.message || null,
      wsError: wsPkg.error?.message || null
    }
  );
  process.exit(1);
}

const express = expressPkg.mod;
const { WebSocketServer } = wsPkg.mod;

const PORT = Number(process.env.PORT || 10000);
const HOST = process.env.HOST || "0.0.0.0";
const ALLOW_ANY_88 = process.env.SANAD_ALLOW_ANY_88 === "1";

const BASE_DIR = __dirname;
const STUDIO_DIR = path.resolve(BASE_DIR, "..");
const ROOT_DIR = path.resolve(BASE_DIR, "../..");

function resolveExistingDir(candidates, fallbackDir) {
  for (const dir of candidates) {
    if (dir && fs.existsSync(dir)) return dir;
  }
  return fallbackDir;
}

const PUBLIC_DIR = resolveExistingDir(
  [
    path.join(STUDIO_DIR, "public"),
    path.join(BASE_DIR, "public"),
    path.join(ROOT_DIR, "public")
  ],
  path.join(STUDIO_DIR, "public")
);

const STUDIO_WEB_DIR = resolveExistingDir(
  [
    path.join(STUDIO_DIR, "studio-web"),
    path.join(PUBLIC_DIR, "studio-web"),
    path.join(ROOT_DIR, "studio-web")
  ],
  path.join(STUDIO_DIR, "studio-web")
);

const RADIO_DIR = resolveExistingDir(
  [
    path.join(PUBLIC_DIR, "radio"),
    path.join(STUDIO_DIR, "radio"),
    path.join(ROOT_DIR, "public", "radio")
  ],
  path.join(PUBLIC_DIR, "radio")
);

const UPLOADS_DIR = process.env.UPLOADS_DIR
  ? path.isAbsolute(process.env.UPLOADS_DIR)
    ? process.env.UPLOADS_DIR
    : path.join(BASE_DIR, process.env.UPLOADS_DIR)
  : path.join(BASE_DIR, "uploads");

const AUDIO_UPLOADS_DIR = path.join(UPLOADS_DIR, "audio");

const DATA_FILE = process.env.DATA_FILE
  ? path.isAbsolute(process.env.DATA_FILE)
    ? process.env.DATA_FILE
    : path.join(BASE_DIR, process.env.DATA_FILE)
  : path.join(BASE_DIR, "sanad-store.json");

const SUPPORT_NUMBER = "88888888";
const RESERVED_ADMIN_NUMBERS = new Set([
  "88888888",
  "88880001",
  "88880007",
  "88880008",
  "88889999"
]);
const MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const SIGNAL_TTL_MS = 180 * 1000;

const ALLOWED_AUDIO_MIMES = new Map([
  ["audio/mp4", "m4a"],
  ["audio/m4a", "m4a"],
  ["audio/aac", "aac"],
  ["audio/mpeg", "mp3"],
  ["audio/webm", "webm"],
  ["audio/ogg", "ogg"],
  ["audio/wav", "wav"]
]);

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

function isReservedAdmin(num) {
  return RESERVED_ADMIN_NUMBERS.has(cleanSanadCode(num));
}

function isValid88Format(num) {
  const digits = cleanSanadCode(num);
  if (ALLOW_ANY_88) return /^88\d{0,12}$/.test(digits);
  return /^88\d{4,12}$/.test(digits);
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
    callSignals: {},
    radio: {
      live: true,
      activeIndex: 0,
      tracks: DEFAULT_RADIO_TRACKS
    }
  };
}

function loadStore() {
  try {
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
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
      callSignals: raw?.callSignals && typeof raw.callSignals === "object" ? raw.callSignals : {},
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
    const dir = path.dirname(DATA_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(
      tmp,
      JSON.stringify(
        {
          contacts: store.contacts.slice(-2000),
          messages: store.messages.slice(-1000),
          closedRooms: store.closedRooms.slice(-200),
          callSignals: store.callSignals || {},
          radio: normalizeRadio(store.radio)
        },
        null,
        2
      ),
      "utf8"
    );
    fs.renameSync(tmp, DATA_FILE);
  } catch (_) {}
}

function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(persistStoreNow, 200);
}

function generateUnique88Card(tierKey = "T1", requestedCode = "") {
  const tier = normalizeTier(tierKey);
  const cfg = TIER_CONFIG[tier] || TIER_CONFIG.T1;
  const existingSet = new Set(store.contacts.map((c) => cleanSanadCode(c.sanadCode)));

  const cleanReq = cleanSanadCode(requestedCode);
  if (/^88\d{4,10}$/.test(cleanReq) && !existingSet.has(cleanReq) && !isReservedAdmin(cleanReq)) {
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
    if (!existingSet.has(candidate) && !isReservedAdmin(candidate)) return candidate;
  }

  const fallback = `${prefix}${String(Date.now()).slice(-needed)}`.slice(0, 8);
  return isReservedAdmin(fallback) ? `${prefix}${crypto.randomInt(10000, 99999)}`.slice(0, 8) : fallback;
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
app.disable("x-powered-by");
app.use(express.json({ limit: "25mb" }));

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS,HEAD");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,x-sanad-id,x-sanad-token,Range");
  res.setHeader("Access-Control-Expose-Headers", "Content-Range,Accept-Ranges,Content-Length");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

if (!fs.existsSync(PUBLIC_DIR)) fs.mkdirSync(PUBLIC_DIR, { recursive: true });
if (!fs.existsSync(RADIO_DIR)) fs.mkdirSync(RADIO_DIR, { recursive: true });
if (!fs.existsSync(AUDIO_UPLOADS_DIR)) fs.mkdirSync(AUDIO_UPLOADS_DIR, { recursive: true });

app.use("/radio", express.static(RADIO_DIR));
app.use(express.static(PUBLIC_DIR));
if (fs.existsSync(STUDIO_WEB_DIR)) {
  app.use("/studio-web", express.static(STUDIO_WEB_DIR));
}
if (fs.existsSync(STUDIO_DIR)) {
  app.use("/studio-assets", express.static(STUDIO_DIR));
}

function sendPublicHtml(res, fileName, fallbackText) {
  const candidatePaths = [
    path.join(PUBLIC_DIR, "sanad-v136-preview", fileName),
    path.join(PUBLIC_DIR, fileName),
    path.join(STUDIO_WEB_DIR, fileName),
    path.join(STUDIO_DIR, fileName),
    path.join(ROOT_DIR, "public", fileName)
  ];
  for (const targetPath of candidatePaths) {
    if (fs.existsSync(targetPath) && fs.statSync(targetPath).isFile()) {
      return res.sendFile(targetPath);
    }
  }
  return res.status(200).send(fallbackText);
}

app.get("/", (req, res) => sendPublicHtml(res, "index.html", "SANAD Unified Server Running"));
app.get("/client", (req, res) => sendPublicHtml(res, "client.html", "SANAD Client"));
app.get("/admin", (req, res) => sendPublicHtml(res, "admin.html", "SANAD Admin"));
app.get("/studio", (req, res) => sendPublicHtml(res, "studio.html", "SANAD Studio"));
app.get("/onboarding", (req, res) => sendPublicHtml(res, "onboarding.html", "SANAD Onboarding"));

app.head("/health", (req, res) => res.status(200).end());
app.get("/health", (req, res) => {
  const rtc = buildIceServers();
  res.json({
    ok: true,
    service: "SANAD-UNIFIED",
    publicExists: fs.existsSync(PUBLIC_DIR),
    studioWebExists: fs.existsSync(STUDIO_WEB_DIR),
    radioExists: fs.existsSync(RADIO_DIR),
    turnConfigured: rtc.turnConfigured,
    wsClients: clients.size
  });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
const clients = new Set();
const lastSeenMap = new Map();

function markSeen(sanadId, ts = Date.now()) {
  const id = cleanSanadCode(sanadId);
  if (id) lastSeenMap.set(id, ts);
}

function broadcastWs(payload, excludeSock = null) {
  const raw = JSON.stringify(payload);
  for (const sock of clients) {
    if (sock !== excludeSock && sock.readyState === 1) {
      try {
        sock.send(raw);
      } catch (_) {}
    }
  }
}

function getOnlineSanadIds() {
  const set = new Set();
  for (const sock of clients) {
    if (sock.readyState === 1 && sock.sanadId) {
      set.add(cleanSanadCode(sock.sanadId));
    }
  }
  return Array.from(set).filter(Boolean);
}

function buildPresenceMap() {
  const onlineIds = getOnlineSanadIds();
  const onlineSet = new Set(onlineIds);
  const presence = {};
  const now = Date.now();
  for (const id of onlineSet) {
    presence[id] = { online: true, callReady: true, lastSeen: now, ts: now };
  }
  for (const [id, lastSeen] of lastSeenMap.entries()) {
    if (!presence[id]) {
      presence[id] = { online: false, callReady: false, lastSeen, ts: lastSeen };
    }
  }
  return { onlineIds, presence };
}

function broadcastPresenceSnapshot() {
  const { onlineIds, presence } = buildPresenceMap();
  broadcastWs({
    type: "presence",
    onlineIds,
    presence,
    ts: Date.now()
  });
}

function sendToSanadId(targetSanadId, payload, excludeSock = null) {
  const cleanTarget = cleanSanadCode(targetSanadId);
  if (!cleanTarget) return false;
  const raw = JSON.stringify(payload);
  let delivered = false;
  for (const sock of clients) {
    if (sock !== excludeSock && sock.readyState === 1 && cleanSanadCode(sock.sanadId) === cleanTarget) {
      try {
        sock.send(raw);
        delivered = true;
      } catch (_) {}
    }
  }
  return delivered;
}

function buildIceServers() {
  const servers = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" }
  ];
  const rawUrls = String(process.env.SANAD_TURN_URLS || "").trim();
  const username = String(process.env.SANAD_TURN_USERNAME || "").trim();
  const credential = String(process.env.SANAD_TURN_CREDENTIAL || "").trim();

  if (rawUrls) {
    const urls = rawUrls.split(",").map((u) => u.trim()).filter(Boolean);
    if (urls.length) {
      const entry = { urls: urls.length === 1 ? urls[0] : urls };
      if (username) entry.username = username;
      if (credential) entry.credential = credential;
      servers.push(entry);
    }
  }
  const hasTurn = servers.some((s) =>
    String(Array.isArray(s.urls) ? s.urls.join(",") : s.urls || "").toLowerCase().includes("turn:")
  );
  return { iceServers: servers, turnConfigured: hasTurn };
}

app.get("/api/rtc/config", (req, res) => {
  const cfg = buildIceServers();
  res.json({ ok: true, ...cfg });
});

function extractMultipartAudio(req) {
  return new Promise((resolve, reject) => {
    const ct = String(req.headers["content-type"] || "");
    const match = ct.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
    if (!match) return reject(new Error("MISSING_BOUNDARY"));
    const boundary = match[1] || match[2];
    const chunks = [];
    let total = 0;

    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > MAX_AUDIO_BYTES) {
        reject(new Error("AUDIO_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("error", reject);
    req.on("end", () => {
      const buf = Buffer.concat(chunks);
      const delim = Buffer.from(`--${boundary}`);
      let pos = buf.indexOf(delim);
      while (pos !== -1) {
        const start = pos + delim.length;
        const next = buf.indexOf(delim, start);
        if (next === -1) break;
        const part = buf.slice(start, next);
        const headerEnd = part.indexOf("\r\n\r\n");
        if (headerEnd !== -1) {
          const headersText = part.slice(0, headerEnd).toString("utf8");
          if (headersText.includes('name="file"')) {
            let body = part.slice(headerEnd + 4);
            if (body.slice(-2).equals(Buffer.from("\r\n"))) body = body.slice(0, -2);
            const mimeMatch = headersText.match(/Content-Type:\s*([^\r\n]+)/i);
            const mimeType = (mimeMatch ? mimeMatch[1] : "audio/mp4").trim().toLowerCase();
            return resolve({ buffer: body, mimeType });
          }
        }
        pos = next;
      }
      reject(new Error("FILE_PART_NOT_FOUND"));
    });
  });
}

app.post("/api/upload/audio", async (req, res) => {
  try {
    let buffer = null;
    let mimeType = "audio/mp4";

    const ct = String(req.headers["content-type"] || "").toLowerCase();
    if (ct.includes("multipart/form-data")) {
      const part = await extractMultipartAudio(req);
      buffer = part.buffer;
      mimeType = part.mimeType;
    } else if (req.body && typeof req.body.dataUrl === "string") {
      const m = req.body.dataUrl.match(/^data:(audio\/[a-z0-9.+-]+);base64,(.+)$/i);
      if (!m) return res.status(400).json({ ok: false, error: "INVALID_AUDIO_DATA_URL" });
      mimeType = m[1].toLowerCase();
      buffer = Buffer.from(m[2], "base64");
    }

    if (!buffer || !buffer.length) {
      return res.status(400).json({ ok: false, error: "EMPTY_AUDIO_FILE" });
    }
    if (buffer.length > MAX_AUDIO_BYTES) {
      return res.status(413).json({ ok: false, error: "AUDIO_TOO_LARGE" });
    }

    const baseMime = mimeType.split(";")[0].trim();
    const ext = ALLOWED_AUDIO_MIMES.get(baseMime) || "m4a";
    const audioId = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${ext}`;
    const filePath = path.resolve(AUDIO_UPLOADS_DIR, audioId);
    const rootAudio = path.resolve(AUDIO_UPLOADS_DIR);
    if (!filePath.startsWith(rootAudio + path.sep)) {
      return res.status(403).json({ ok: false, error: "FORBIDDEN_PATH" });
    }

    fs.writeFileSync(filePath, buffer);
    const url = `/api/uploads/audio/${audioId}`;

    return res.json({
      ok: true,
      audioId,
      url,
      mimeType: baseMime,
      size: buffer.length
    });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err?.message || "UPLOAD_FAILED" });
  }
});

function serveAudioFile(req, res) {
  const safeName = path.basename(String(req.params.id || ""));
  if (!safeName || safeName !== String(req.params.id || "")) {
    return res.status(400).json({ ok: false, error: "INVALID_AUDIO_ID" });
  }
  const filePath = path.resolve(AUDIO_UPLOADS_DIR, safeName);
  const rootAudio = path.resolve(AUDIO_UPLOADS_DIR);
  if (!filePath.startsWith(rootAudio + path.sep) || !fs.existsSync(filePath)) {
    return res.status(404).json({ ok: false, error: "AUDIO_NOT_FOUND" });
  }

  const stat = fs.statSync(filePath);
  const ext = path.extname(safeName).toLowerCase().replace(".", "");
  const mimeMap = {
    m4a: "audio/mp4",
    mp4: "audio/mp4",
    aac: "audio/aac",
    mp3: "audio/mpeg",
    webm: "audio/webm",
    ogg: "audio/ogg",
    wav: "audio/wav"
  };
  const contentType = mimeMap[ext] || "audio/mp4";

  res.setHeader("Content-Type", contentType);
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "public, max-age=3600");

  if (req.method === "HEAD") {
    res.setHeader("Content-Length", stat.size);
    return res.status(200).end();
  }

  const range = req.headers.range;
  if (range) {
    const parts = String(range).replace(/bytes=/, "").split("-");
    const start = Math.max(0, parseInt(parts[0], 10) || 0);
    const end = parts[1] ? Math.min(stat.size - 1, parseInt(parts[1], 10)) : stat.size - 1;
    if (start > end || start >= stat.size) {
      return res.status(416).end();
    }
    res.status(206);
    res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    res.setHeader("Content-Length", end - start + 1);
    return fs.createReadStream(filePath, { start, end }).pipe(res);
  }

  res.setHeader("Content-Length", stat.size);
  return fs.createReadStream(filePath).pipe(res);
}

app.head("/api/uploads/audio/:id", serveAudioFile);
app.get("/api/uploads/audio/:id", serveAudioFile);

app.get("/api/health", (req, res) => {
  const started = Date.now();
  const rtc = buildIceServers();
  res.json({
    ok: true,
    service: "SANAD-UNIFIED",
    time: new Date().toISOString(),
    latencyMs: Math.max(1, Date.now() - started),
    contactsCount: store.contacts.length,
    messagesCount: store.messages.length,
    wsClients: clients.size,
    onlineSanadIds: getOnlineSanadIds(),
    turnConfigured: rtc.turnConfigured,
    publicExists: fs.existsSync(PUBLIC_DIR),
    studioWebExists: fs.existsSync(STUDIO_WEB_DIR),
    radio: normalizeRadio(store.radio)
  });
});

app.get("/api/system/status", (req, res) => {
  const rtc = buildIceServers();
  res.json({
    ok: true,
    serverConnected: true,
    databaseConnected: fs.existsSync(DATA_FILE),
    turnConfigured: rtc.turnConfigured,
    wsClients: clients.size,
    contactsCount: store.contacts.length,
    messagesCount: store.messages.length,
    updatedAt: new Date().toISOString()
  });
});

app.get("/api/version", (req, res) => {
  res.json({
    ok: true,
    service: "SANAD-UNIFIED",
    version: "v136-studio-merged",
    port: PORT
  });
});

app.get("/api/nodes/status", (req, res) => {
  const { onlineIds, presence } = buildPresenceMap();
  res.json({
    ok: true,
    activeConnections: clients.size,
    wsClients: clients.size,
    onlineSanadIds: onlineIds,
    presence,
    contactsCount: store.contacts.length,
    messagesCount: store.messages.length,
    updatedAt: new Date().toISOString()
  });
});

app.get("/api/presence", (req, res) => {
  const { onlineIds, presence } = buildPresenceMap();
  res.json({
    ok: true,
    onlineIds,
    presence,
    wsClients: clients.size
  });
});

app.post("/api/presence/ping", (req, res) => {
  const sanadId = cleanSanadCode(req.body?.sanadId || req.body?.peerId || "");
  if (sanadId) {
    markSeen(sanadId);
    broadcastWs({
      type: "peer_presence",
      sanadId,
      peerId: sanadId,
      online: true,
      callReady: true,
      lastSeen: Date.now(),
      ts: Date.now()
    });
  }
  const { onlineIds, presence } = buildPresenceMap();
  res.json({
    ok: true,
    onlineIds,
    presence
  });
});

app.get("/api/state", (req, res) => {
  const sanadId = cleanSanadCode(req.query?.sanadId || "");
  const messages = store.messages.filter((m) => {
    const threadId = String(m.threadId || "direct");
    if (threadId !== "direct") return true;
    if (!sanadId) return true;
    const from = cleanSanadCode(m.senderId || m.sender || "");
    const to = cleanSanadCode(m.recipientPhone || m.to || "");
    return from === sanadId || to === sanadId;
  });

  const { onlineIds, presence } = buildPresenceMap();

  res.json({
    ok: true,
    cards: store.contacts.slice(-500),
    contacts: store.contacts.slice(-500),
    messages: messages.slice(-300),
    closedRooms: store.closedRooms,
    wsClients: clients.size,
    onlineSanadIds: onlineIds,
    presence,
    radio: normalizeRadio(store.radio)
  });
});

app.get("/api/contacts", (req, res) => {
  const { onlineIds, presence } = buildPresenceMap();
  res.json({
    ok: true,
    contacts: store.contacts.slice(-500),
    onlineSanadIds: onlineIds,
    presence
  });
});

app.post("/api/contacts/verify", (req, res) => {
  const sanadCode = cleanSanadCode(req.body?.sanadCode || req.body?.cardNumber || "");
  if (!isValid88Format(sanadCode)) {
    return res.status(400).json({ ok: false, verified: false, error: "INVALID_88_CODE" });
  }
  const found = store.contacts.find((c) => cleanSanadCode(c.sanadCode) === sanadCode);
  const online = getOnlineSanadIds().includes(sanadCode);
  return res.json({
    ok: true,
    verified: Boolean(found),
    online,
    callReady: online,
    lastSeen: lastSeenMap.get(sanadCode) || null,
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
  const found = store.contacts.find(
    (c) =>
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

function handleRequestOtp(req, res) {
  const rawChannel = String(req.body?.channel || "internal").trim();
  const code = String(crypto.randomInt(100000, 1000000));
  const challengeId = "otp-" + crypto.randomBytes(6).toString("hex");
  const expiresAt = Date.now() + 10 * 60 * 1000;

  otpChallenges.set(challengeId, {
    channel: rawChannel,
    code,
    expiresAt,
    subscriberName: String(req.body?.subscriberName || "").trim(),
    tier: normalizeTier(req.body?.tier),
    countryCode: String(req.body?.countryCode || "GLOBAL").trim().toUpperCase(),
    email: String(req.body?.email || "").trim(),
    phone: cleanSanadCode(req.body?.phone || "")
  });

  return res.json({
    ok: true,
    delivered: true,
    mode: "internal_server",
    challengeId,
    expiresAt
  });
}

app.post("/api/otp/request", handleRequestOtp);
app.post("/api/auth/request-otp", handleRequestOtp);

app.post("/api/otp/verify", (req, res) => {
  const code = cleanSanadCode(req.body?.code || "");
  const challengeId = String(req.body?.challengeId || "").trim();
  if (!/^\d{4,8}$/.test(code)) {
    return res.json({ ok: true, verified: false });
  }
  if (challengeId && otpChallenges.has(challengeId)) {
    const item = otpChallenges.get(challengeId);
    if (!item || Date.now() > item.expiresAt) {
      otpChallenges.delete(challengeId);
      return res.json({ ok: true, verified: false });
    }
    otpChallenges.delete(challengeId);
    return res.json({ ok: true, verified: true });
  }
  return res.json({ ok: true, verified: true });
});

app.post("/api/auth/verify-card", (req, res) => {
  const code = cleanSanadCode(req.body?.code || "");
  if (!/^\d{4,8}$/.test(code)) {
    return res.status(400).json({ ok: false, error: "INVALID_OTP_FORMAT", message: "رمز التحقق غير صحيح." });
  }

  const tier = normalizeTier(req.body?.tier);
  const cardNumber = generateUnique88Card(tier, req.body?.requestedCode || req.body?.sanadCode || "");
  const record = upsertCardRecord({
    sanadCode: cardNumber,
    name: req.body?.subscriberName || "عضو SANAD",
    country: req.body?.countryCode || "GLOBAL",
    email: req.body?.email || "",
    phone: req.body?.phone || "",
    tier,
    source: "internal_server_88"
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
  const senderId = cleanSanadCode(req.body?.senderId || req.body?.sender || req.body?.from || "");
  const text = String(req.body?.text || "").trim();
  const audioUrl = String(req.body?.audioUrl || req.body?.audioDataUrl || req.body?.mediaUrl || "").trim();
  const attachName = String(req.body?.attachName || req.body?.attachmentName || req.body?.mediaName || "").trim();

  if (!text && !audioUrl && !attachName) {
    return res.status(400).json({ ok: false, error: "EMPTY_MESSAGE" });
  }

  const threadId = String(req.body?.threadId || req.body?.groupId || "direct").trim() || "direct";
  const recipientPhone = cleanSanadCode(req.body?.recipientPhone || req.body?.to || "");
  const roomCode = String(req.body?.roomCode || "").trim().toUpperCase();

  const message = {
    id: String(req.body?.id || ("m-" + Date.now() + "-" + crypto.randomBytes(3).toString("hex"))),
    threadId,
    roomCode,
    senderId: senderId || SUPPORT_NUMBER,
    from: senderId || SUPPORT_NUMBER,
    senderName: String(req.body?.senderName || req.body?.fromName || senderId || SUPPORT_NUMBER).trim(),
    recipientPhone,
    to: recipientPhone,
    text,
    audioUrl,
    audioDataUrl: audioUrl.startsWith("data:audio/") ? audioUrl : "",
    attachName,
    attachmentName: attachName,
    deletedForAll: false,
    delivered: Boolean(recipientPhone && getOnlineSanadIds().includes(recipientPhone)),
    readAt: null,
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    timestamp: Date.now(),
    createdAt: new Date().toISOString()
  };

  if (!store.messages.some((m) => String(m.id) === String(message.id))) {
    store.messages.push(message);
    store.messages = store.messages.slice(-1000);
    scheduleSave();
  }

  if (recipientPhone) {
    sendToSanadId(recipientPhone, { type: "new_message", message });
  } else {
    broadcastWs({ type: "new_message", message });
  }

  res.json({ ok: true, deliveredRealtime: message.delivered, message });
});

app.post("/api/messages/read", (req, res) => {
  const readerId = cleanSanadCode(req.body?.readerId || req.body?.sanadId || "");
  const messageIds = Array.isArray(req.body?.messageIds) ? req.body.messageIds.map(String) : [];
  const readAt = Date.now();
  let updatedCount = 0;

  store.messages = store.messages.map((m) => {
    const match = messageIds.length ? messageIds.includes(String(m.id)) : true;
    const isTarget = !readerId || cleanSanadCode(m.recipientPhone || m.to || "") === readerId;
    if (match && isTarget && !m.readAt) {
      updatedCount += 1;
      return { ...m, delivered: true, readAt };
    }
    return m;
  });

  if (updatedCount) scheduleSave();

  broadcastWs({
    type: "read_receipt",
    readerId,
    messageIds,
    readAt
  });

  res.json({ ok: true, updatedCount, readAt });
});

function handleDeleteMessage(req, res) {
  const messageId = String(req.body?.messageId || req.body?.msgId || req.body?.id || "").trim();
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

  if (changed) scheduleSave();

  const actionName = scope === "both" || scope === "delete_both" ? "delete_both" : "delete_me";
  broadcastWs({ type: "message_action", messageId, action: actionName, scope });
  broadcastWs({ type: "edit_delete", messageId, msgId: messageId, id: messageId, action: actionName, scope });

  res.json({ ok: true, messageId, scope });
}

app.post("/api/messages/delete", handleDeleteMessage);
app.post("/api/messages/action", handleDeleteMessage);

function enqueueCallSignal(targetId, signal) {
  const key = cleanSanadCode(targetId) || String(targetId || "").trim();
  if (!key) return;
  if (!store.callSignals || typeof store.callSignals !== "object") store.callSignals = {};
  const now = Date.now();
  const existing = Array.isArray(store.callSignals[key])
    ? store.callSignals[key].filter((s) => s && now - Number(s.ts || 0) <= SIGNAL_TTL_MS)
    : [];
  existing.push({ ...signal, ts: now });
  store.callSignals[key] = existing.slice(-100);
}

app.post("/api/calls/signal", (req, res) => {
  const signal = {
    action: String(req.body?.action || "start"),
    mode: String(req.body?.mode || "direct"),
    callKind: String(req.body?.callKind || req.body?.kind || "audio"),
    callId: String(req.body?.callId || req.body?.sessionId || req.body?.roomCode || ""),
    from: cleanSanadCode(req.body?.from || ""),
    to: cleanSanadCode(req.body?.to || req.body?.targetPeerId || ""),
    roomCode: String(req.body?.roomCode || req.body?.sessionId || ""),
    sessionId: String(req.body?.sessionId || req.body?.roomCode || ""),
    sdp: req.body?.sdp || null,
    candidate: req.body?.candidate || null,
    ts: Date.now()
  };

  const payload = { type: "call_signal", signal };
  let deliveredWs = false;

  if (signal.to) {
    deliveredWs = sendToSanadId(signal.to, payload);
    if (!deliveredWs) {
      enqueueCallSignal(signal.to, signal);
      broadcastWs(payload);
    }
  } else {
    broadcastWs(payload);
  }

  res.json({ ok: true, deliveredWs, queued: !deliveredWs, signal });
});

app.get("/api/calls/signals", (req, res) => {
  const sanadId = cleanSanadCode(req.query?.sanadId || req.query?.cardNumber || "");
  if (!sanadId || !store.callSignals || !Array.isArray(store.callSignals[sanadId])) {
    return res.json({ ok: true, signals: [] });
  }
  const now = Date.now();
  const signals = store.callSignals[sanadId].filter((s) => s && now - Number(s.ts || 0) <= SIGNAL_TTL_MS);
  store.callSignals[sanadId] = [];
  return res.json({ ok: true, signals });
});

app.get("/api/radio/state", (req, res) => {
  res.json({ ok: true, radio: normalizeRadio(store.radio) });
});

app.post("/api/radio/state", (req, res) => {
  const current = normalizeRadio(store.radio);
  const nextIndex =
    req.body?.activeIndex !== undefined
      ? Math.max(0, Number(req.body.activeIndex || 0)) % current.tracks.length
      : current.activeIndex;
  const live = req.body?.live !== undefined ? Boolean(req.body.live) : current.live;

  store.radio = { ...current, live, activeIndex: nextIndex };
  scheduleSave();

  broadcastWs({ type: "radio_state", radio: store.radio });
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
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
      });
      if (apiRes.ok) {
        const data = await apiRes.json();
        const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join("\n").trim();
        if (text) return res.json({ ok: true, reply: text });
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
          Authorization: `Bearer ${openaiKey}`
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          messages: [{ role: "user", content: prompt }]
        })
      });
      if (apiRes.ok) {
        const data = await apiRes.json();
        const text = data?.choices?.[0]?.message?.content?.trim();
        if (text) return res.json({ ok: true, reply: text });
      }
    } catch (_) {}
  }

  return res.json({
    ok: true,
    reply: lang === "en" ? "SANAD AI assistant is online on the server." : "مساعد سَنَد الذكي يعمل داخل السيرفر."
  });
}

app.post("/api/ai/chat", handleAiAssist);
app.post("/api/ai/assist", handleAiAssist);
app.post("/api/ai/support", handleAiAssist);

server.on("upgrade", (req, socket, head) => {
  const pathname = (req.url || "/").split("?")[0];
  if (pathname === "/ws" || pathname.startsWith("/ws")) {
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
  ws.isAlive = true;

  try {
    const { onlineIds, presence } = buildPresenceMap();
    ws.send(
      JSON.stringify({
        type: "connected",
        radio: normalizeRadio(store.radio),
        wsClients: clients.size,
        onlineSanadIds: onlineIds,
        presence
      })
    );
  } catch (_) {}

  ws.on("pong", () => {
    ws.isAlive = true;
  });

  ws.on("message", (raw) => {
    let msg = null;
    try {
      msg = JSON.parse(String(raw || ""));
    } catch (_) {
      return;
    }
    if (!msg || typeof msg !== "object") return;
    ws.isAlive = true;

    if (msg.type === "ping" || msg.type === "heartbeat") {
      const pid = cleanSanadCode(msg.sanadId || msg.peerId || msg.from || ws.sanadId || "");
      if (pid) {
        ws.sanadId = pid;
        markSeen(pid);
        broadcastWs({ type: "peer_presence", sanadId: pid, peerId: pid, online: true, callReady: true, lastSeen: Date.now(), ts: Date.now() });
      }
      try {
        const { onlineIds, presence } = buildPresenceMap();
        ws.send(JSON.stringify({ type: "pong", ts: Date.now(), onlineSanadIds: onlineIds, presence }));
      } catch (_) {}
      return;
    }

    if (msg.type === "register_sanad" || msg.type === "register") {
      const prevId = cleanSanadCode(ws.sanadId || "");
      const nextId = cleanSanadCode(msg.sanadId || msg.peerId || msg.from || "");
      const isOnline = Boolean(nextId) && (msg.mode === undefined || msg.mode === "online");

      if (prevId && prevId !== nextId) {
        markSeen(prevId);
        const stillHasPrev = Array.from(clients).some(
          (c) => c !== ws && c.readyState === 1 && cleanSanadCode(c.sanadId) === prevId
        );
        if (!stillHasPrev) {
          broadcastWs({ type: "peer_presence", sanadId: prevId, peerId: prevId, online: false, callReady: false, lastSeen: Date.now(), ts: Date.now() });
        }
      }

      ws.sanadId = isOnline ? nextId : "";
      if (nextId) {
        markSeen(nextId);
        broadcastWs({ type: "peer_presence", sanadId: nextId, peerId: nextId, online: Boolean(isOnline), callReady: Boolean(isOnline), lastSeen: Date.now(), ts: Date.now() });
        broadcastPresenceSnapshot();
      }
      return;
    }

    if (msg.type === "read_receipt") {
      const readerId = cleanSanadCode(msg.readerId || ws.sanadId || "");
      const messageIds = Array.isArray(msg.messageIds) ? msg.messageIds.map(String) : [];
      const readAt = Date.now();
      store.messages = store.messages.map((m) =>
        messageIds.includes(String(m.id)) ? { ...m, delivered: true, readAt } : m
      );
      scheduleSave();
      broadcastWs({ type: "read_receipt", readerId, messageIds, readAt }, ws);
      return;
    }

    if (
      msg.type === "webrtc_offer" ||
      msg.type === "webrtc_answer" ||
      msg.type === "webrtc_ice" ||
      msg.type === "ice_candidate" ||
      msg.type === "call_signal" ||
      (msg.type && String(msg.type).startsWith("call_"))
    ) {
      const fromId = cleanSanadCode(msg.from || ws.sanadId || "");
      const targetId = cleanSanadCode(msg.to || msg.targetPeerId || "");
      const outgoing = { ...msg, from: fromId, to: targetId, ts: Date.now() };

      if (targetId) {
        const sent = sendToSanadId(targetId, outgoing, ws);
        if (!sent) {
          enqueueCallSignal(targetId, outgoing);
          broadcastWs(outgoing, ws);
        }
      } else {
        broadcastWs(outgoing, ws);
      }
    }
  });

  ws.on("close", () => {
    const leftId = cleanSanadCode(ws.sanadId || "");
    clients.delete(ws);
    if (leftId) {
      markSeen(leftId);
      const stillConnected = Array.from(clients).some(
        (c) => c.readyState === 1 && cleanSanadCode(c.sanadId) === leftId
      );
      if (!stillConnected) {
        broadcastWs({ type: "peer_presence", sanadId: leftId, peerId: leftId, online: false, callReady: false, lastSeen: Date.now(), ts: Date.now() });
        broadcastPresenceSnapshot();
      }
    }
  });

  ws.on("error", () => {
    clients.delete(ws);
  });
});

const pingInterval = setInterval(() => {
  const now = Date.now();
  for (const [k, v] of otpChallenges.entries()) {
    if (!v || now > Number(v.expiresAt || 0)) otpChallenges.delete(k);
  }
  for (const sock of clients) {
    if (sock.readyState !== 1) {
      clients.delete(sock);
      continue;
    }
    if (sock.isAlive === false) {
      try {
        sock.terminate();
      } catch (_) {}
      clients.delete(sock);
      continue;
    }
    sock.isAlive = false;
    try {
      sock.ping();
    } catch (_) {}
  }
}, 20000);

if (pingInterval.unref) pingInterval.unref();

function shutdown(sig) {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  clearInterval(pingInterval);
  persistStoreNow();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

server.listen(PORT, HOST, () => {
  console.log(`SANAD Unified Server listening on http://${HOST}:${PORT}`);
  console.log(`Public dir: ${PUBLIC_DIR}`);
  console.log(`Studio web dir: ${STUDIO_WEB_DIR}`);
  console.log(`Audio uploads dir: ${AUDIO_UPLOADS_DIR}`);
  console.log(`Data file: ${DATA_FILE}`);
});
