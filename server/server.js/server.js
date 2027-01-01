"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";
const ALLOW_DEV_VOUCHERS = process.env.ALLOW_DEV_VOUCHERS === "1";
const RESET_ON_BOOT = process.env.SANAD_RESET_ON_BOOT === "1";
const ADMIN_KEY = String(process.env.SANAD_ADMIN_KEY || "").trim();
const CORS_ORIGIN = String(process.env.SANAD_CORS_ORIGIN || "*").trim() || "*";
const ALLOWED_WS_ORIGINS = String(process.env.SANAD_ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const MAX_BODY_BYTES = Number(process.env.SANAD_MAX_BODY_BYTES || 25 * 1024 * 1024);
const MAX_UPLOAD_BYTES = Number(process.env.SANAD_MAX_UPLOAD_BYTES || 20 * 1024 * 1024);

/* إعدادات سند AI (المساعد الذكي الصناعي) */
const AI_API_URL = String(process.env.SANAD_AI_API_URL || "").trim().replace(/\/+$/, "");
const AI_API_KEY = String(process.env.SANAD_AI_API_KEY || "").trim();
const AI_MODEL = String(process.env.SANAD_AI_MODEL || "gemini-2.5-flash").trim();
const AI_COST_PER_1K_TOKENS_USD = Number(process.env.SANAD_AI_COST_PER_1K_USD || 0.0005);

const SERVER_DIR = __dirname;

function hasIndexHtml(dir) {
  return fs.existsSync(path.join(dir, "index.html"));
}

function resolveAppRoot() {
  const candidates = [
    SERVER_DIR,
    path.resolve(SERVER_DIR, ".."),
    path.resolve(SERVER_DIR, "../.."),
    path.resolve(SERVER_DIR, "../../.."),
    path.resolve(SERVER_DIR, "../../../..")
  ];

  for (const dir of candidates) {
    const pub = path.join(dir, "public");
    if (
      hasIndexHtml(path.join(pub, "sanad-v136-preview")) ||
      hasIndexHtml(pub) ||
      hasIndexHtml(path.join(pub, "admin"))
    ) {
      return dir;
    }
  }

  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, "package.json")) || hasIndexHtml(dir)) {
      return dir;
    }
  }
  return SERVER_DIR;
}

const APP_ROOT = resolveAppRoot();
const PUBLIC_DIR = path.join(APP_ROOT, "public");

function resolveClientDir() {
  if (process.env.SANAD_CLIENT_DIR) {
    const custom = path.isAbsolute(process.env.SANAD_CLIENT_DIR)
      ? process.env.SANAD_CLIENT_DIR
      : path.join(APP_ROOT, process.env.SANAD_CLIENT_DIR);
    if (fs.existsSync(custom)) return custom;
  }
  const v136Dir = path.join(PUBLIC_DIR, "sanad-v136-preview");
  if (hasIndexHtml(v136Dir)) return v136Dir;
  if (hasIndexHtml(PUBLIC_DIR)) return PUBLIC_DIR;
  return v136Dir;
}

const CLIENT_DIR = resolveClientDir();
const ADMIN_DIR = path.join(PUBLIC_DIR, "admin");
const SANAD_DIR = path.join(PUBLIC_DIR, "sanad");
const STUDIO_DIR = path.join(PUBLIC_DIR, "studio");

const DATA_FILE = process.env.SANAD_CORE_DATA_FILE
  ? path.isAbsolute(process.env.SANAD_CORE_DATA_FILE)
    ? process.env.SANAD_CORE_DATA_FILE
    : path.join(APP_ROOT, process.env.SANAD_CORE_DATA_FILE)
  : path.join(APP_ROOT, "sanad-server-data.json");

const UPLOADS_DIR = process.env.SANAD_CORE_UPLOADS_DIR
  ? path.isAbsolute(process.env.SANAD_CORE_UPLOADS_DIR)
    ? process.env.SANAD_CORE_UPLOADS_DIR
    : path.join(APP_ROOT, process.env.SANAD_CORE_UPLOADS_DIR)
  : path.join(APP_ROOT, "uploads");

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

/* أرقام إدارة وسيادة محجوزة: لا تُولد للعملاء ولا تُفعل ولا تظهر في القوائم */
const RESERVED_ADMIN_NUMBERS = new Set([
  "88888888",
  "88880001",
  "88880007",
  "88880008",
  "88889999",
  ...String(process.env.SANAD_ADMIN_NUMBERS || "")
    .split(",")
    .map((n) => n.replace(/\D/g, ""))
    .filter(Boolean)
]);

const SIGNAL_TTL_MS = 180 * 1000;
const ACTIVITY_TTL_MS = 12 * 1000;
const TAB_TTL_MS = 24 * 60 * 60 * 1000;
const STORY_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_OFFLINE_PER_PEER = 200;
const MAX_CALL_SIGNALS_PER_PEER = 100;
const MAX_SOCKETS_PER_PEER = 6;
const VALID_MODES = new Set(["online", "stealth", "offline"]);
const VALID_ACTIVITIES = new Set(["idle", "typing", "recording", "playing"]);

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8",
  ".webm": "audio/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg"
};

const TIERS = {
  T1:  { id: "T1",  prefix: "881",  priceUsd: 1,  aiDailyLimit: 15 },
  T2:  { id: "T2",  prefix: "882",  priceUsd: 2,  aiDailyLimit: 35 },
  T3:  { id: "T3",  prefix: "883",  priceUsd: 3,  aiDailyLimit: 60 },
  T5:  { id: "T5",  prefix: "8885", priceUsd: 5,  aiDailyLimit: 120 },
  T10: { id: "T10", prefix: "8888", priceUsd: 10, aiDailyLimit: 300 }
};

const CLOUD_PLANS = {
  CLOUD_5G:   { id: "CLOUD_5G",   quotaMb: 5 * 1024,   priceUsd: 5 },
  CLOUD_25G:  { id: "CLOUD_25G",  quotaMb: 25 * 1024,  priceUsd: 10 },
  CLOUD_100G: { id: "CLOUD_100G", quotaMb: 100 * 1024, priceUsd: 20 }
};

const AI_PACKS = {
  AI_BOOST_100:  { id: "AI_BOOST_100",  bonusRequests: 100,  priceUsd: 2 },
  AI_BOOST_500:  { id: "AI_BOOST_500",  bonusRequests: 500,  priceUsd: 7 },
  AI_BOOST_1500: { id: "AI_BOOST_1500", bonusRequests: 1500, priceUsd: 15 }
};

const ALLOWED_HEADERS_LIST = "Content-Type,Authorization,X-File-Name,X-Admin-Key,X-Sanad-Device,X-Sanad-Client,X-Sanad-Source";

function escapeHtml(str) {
  return String(str || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function createFreshDB() {
  return {
    meta: { epoch: new Date().toISOString(), resetCount: 1 },
    usedVouchers: [],
    issuedVouchers: {},
    orders: [],
    sessions: {},
    numbers: {},
    devices: {},
    offlineInbox: {},
    callSignals: {},
    callHistory: {},
    presencePrefs: {},
    contactsBook: {},
    storiesBook: [],
    aiUsage: {},
    aiTelemetry: { requests: 0, tokensEstimated: 0, providerCostUsd: 0 },
    rooms: [
      { id: "room_general", code: "ROOM-8801", title: "المجلس العام", type: "group", description: "غرفة النقاش الرئيسية", createdAt: new Date().toISOString() },
      { id: "room_alerts", code: "ROOM-8802", title: "قناة التنبيهات", type: "channel", description: "بث الإعلانات", createdAt: new Date().toISOString() }
    ],
    roomMessages: {
      room_general: [],
      room_alerts: []
    },
    callRooms: {},
    deletedMessageIds: []
  };
}

function loadDB() {
  if (RESET_ON_BOOT) {
    const fresh = createFreshDB();
    try {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
      fs.writeFileSync(DATA_FILE, JSON.stringify(fresh, null, 2), "utf8");
    } catch (_) {}
    return fresh;
  }

  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
      const fresh = createFreshDB();
      return {
        meta: parsed.meta && typeof parsed.meta === "object" ? parsed.meta : fresh.meta,
        usedVouchers: Array.isArray(parsed.usedVouchers) ? parsed.usedVouchers : [],
        issuedVouchers: parsed.issuedVouchers && typeof parsed.issuedVouchers === "object" ? parsed.issuedVouchers : {},
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        sessions: parsed.sessions && typeof parsed.sessions === "object" ? parsed.sessions : {},
        numbers: parsed.numbers && typeof parsed.numbers === "object" ? parsed.numbers : {},
        devices: parsed.devices && typeof parsed.devices === "object" ? parsed.devices : {},
        offlineInbox: parsed.offlineInbox && typeof parsed.offlineInbox === "object" ? parsed.offlineInbox : {},
        callSignals: parsed.callSignals && typeof parsed.callSignals === "object" ? parsed.callSignals : {},
        callHistory: parsed.callHistory && typeof parsed.callHistory === "object" ? parsed.callHistory : {},
        presencePrefs: parsed.presencePrefs && typeof parsed.presencePrefs === "object" ? parsed.presencePrefs : {},
        contactsBook: parsed.contactsBook && typeof parsed.contactsBook === "object" ? parsed.contactsBook : {},
        storiesBook: Array.isArray(parsed.storiesBook) ? parsed.storiesBook.slice(-200) : [],
        aiUsage: parsed.aiUsage && typeof parsed.aiUsage === "object" ? parsed.aiUsage : {},
        aiTelemetry: parsed.aiTelemetry && typeof parsed.aiTelemetry === "object" ? { ...fresh.aiTelemetry, ...parsed.aiTelemetry } : fresh.aiTelemetry,
        rooms: Array.isArray(parsed.rooms) && parsed.rooms.length ? parsed.rooms : fresh.rooms,
        roomMessages: parsed.roomMessages && typeof parsed.roomMessages === "object" ? parsed.roomMessages : fresh.roomMessages,
        callRooms: parsed.callRooms && typeof parsed.callRooms === "object" ? parsed.callRooms : {},
        deletedMessageIds: Array.isArray(parsed.deletedMessageIds) ? parsed.deletedMessageIds.slice(-1000) : []
      };
    }
  } catch (_) {}
  return createFreshDB();
}

let db = loadDB();
let saveTimer = null;

function flushDBNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), "utf8");
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error("خطأ في حفظ قاعدة البيانات:", err.message);
  }
}

function persistDB() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushDBNow, 150);
}

const rateBuckets = new Map();
function isRateLimited(ip, bucket = "api", limit = 120, windowMs = 60000) {
  const now = Date.now();
  const key = `${bucket}:${ip}`;
  const entry = rateBuckets.get(key);
  if (!entry || now - entry.start > windowMs) {
    rateBuckets.set(key, { start: now, count: 1 });
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}

function sendJson(res, status, payload, isHead = false) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Access-Control-Allow-Origin": CORS_ORIGIN,
    "Access-Control-Allow-Methods": "GET,HEAD,POST,PATCH,OPTIONS",
    "Access-Control-Allow-Headers": ALLOWED_HEADERS_LIST
  });
  if (isHead) return res.end();
  res.end(body);
}

function sendHtmlFallback(res, title, message, backHref = "/", backLabel = "العودة", status = 200, isHead = false) {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const safeHref = escapeHtml(backHref);
  const safeLabel = escapeHtml(backLabel);
  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${safeTitle}</title>
  <style>
    body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#050b18;color:#f6f2e9;font-family:system-ui,-apple-system,sans-serif;padding:24px}
    .box{max-width:520px;width:100%;background:#0d1b36;border:1px solid rgba(212,166,74,.4);border-radius:16px;padding:24px}
    h1{margin:0 0 8px;color:#f0c978;font-size:1.35rem}
    p{margin:0 0 14px;color:#b7c2d6;line-height:1.6}
    a{display:inline-block;padding:10px 16px;border-radius:10px;background:#9e1b2c;color:#fff;text-decoration:none;font-weight:700}
  </style>
</head>
<body>
  <div class="box">
    <h1>${safeTitle}</h1>
    <p>${safeMessage}</p>
    <a href="${safeHref}">${safeLabel}</a>
  </div>
</body>
</html>`;
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Length": Buffer.byteLength(html),
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Cache-Control": "no-store"
  });
  if (isHead) return res.end();
  res.end(html);
}

function readBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on("data", (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(new Error("حجم البيانات يتجاوز الحد المسموح"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!settled) {
        settled = true;
        resolve(Buffer.concat(chunks));
      }
    });
    req.on("error", (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });
  });
}

function parseJsonBody(rawBuf) {
  const text = rawBuf.toString("utf8").trim();
  if (!text) return {};
  return JSON.parse(text);
}

function getBearerToken(req) {
  const auth = String(req.headers.authorization || "");
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return "";
}

function getSafeOrigin(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "http").toLowerCase() === "https"
    ? "https"
    : "http";
  const forwardedHost = String(req.headers["x-forwarded-host"] || "").split(",")[0].trim();
  const hostHeader = String(forwardedHost || req.headers.host || `localhost:${PORT}`).replace(/[^a-zA-Z0-9.:-]/g, "");
  return `${proto}://${hostHeader || `localhost:${PORT}`}`;
}

function cleanNumber(raw) {
  return String(raw || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[^\d]/g, "");
}

function isReservedAdminNumber(num) {
  return RESERVED_ADMIN_NUMBERS.has(cleanNumber(num));
}

function buildTierCandidate(prefix, tierId) {
  const p = String(prefix || "881").replace(/\D/g, "") || "881";
  const need = Math.max(1, 8 - p.length);

  if (tierId === "T10") {
    const patterns = [
      () => `${p}${crypto.randomInt(1, 9)}${String(crypto.randomInt(1, 9)).repeat(3)}`,
      () => `${p}${String(crypto.randomInt(10, 99)).repeat(2)}`
    ];
    const raw = patterns[crypto.randomInt(0, patterns.length)]();
    return `${p}${raw.slice(p.length)}`.slice(0, 8);
  }

  if (tierId === "T5") {
    const d = String(crypto.randomInt(1, 9));
    return `${p}${d}${d}${crypto.randomInt(10, 99)}`.slice(0, 8);
  }

  const min = 10 ** (need - 1);
  const max = (10 ** need) - 1;
  return `${p}${crypto.randomInt(min, max + 1)}`.slice(0, 8);
}

function generateUniqueNumber(prefix, tierId = "T1") {
  const cleanPrefix = String(prefix || "881").replace(/\D/g, "") || "881";
  for (let i = 0; i < 250; i++) {
    const candidate = buildTierCandidate(cleanPrefix, tierId);
    if (candidate.length === 8 && !db.numbers[candidate] && !isReservedAdminNumber(candidate)) {
      return candidate;
    }
  }
  const fallback = `${cleanPrefix}${Date.now().toString().slice(-5)}`.slice(0, 8);
  return isReservedAdminNumber(fallback) ? `${cleanPrefix}${crypto.randomInt(10000, 99999)}`.slice(0, 8) : fallback;
}

function normalizeSessionNumbers(session) {
  if (!session || typeof session !== "object") return [];
  const set = new Set();
  if (Array.isArray(session.numbers)) {
    for (const n of session.numbers) {
      const c = cleanNumber(n);
      if (c && !isReservedAdminNumber(c)) set.add(c);
    }
  }
  const active = cleanNumber(session.number);
  if (active && !isReservedAdminNumber(active)) set.add(active);
  session.numbers = Array.from(set);
  session.number = session.numbers.includes(active) ? active : (session.numbers[0] || "");
  return session.numbers;
}

function getTodayKey() {
  return new Date().toISOString().slice(0, 10);
}

function getAiQuotaForSession(session) {
  const num = cleanNumber(session?.number);
  const tier = TIERS[session?.tierId] || TIERS.T1;
  const day = getTodayKey();
  const usage = db.aiUsage[num] || { day, count: 0, bonusRequests: 0 };
  const countToday = usage.day === day ? Number(usage.count || 0) : 0;
  const bonusRequests = Math.max(0, Number(usage.bonusRequests || 0));
  const dailyLimit = Number(tier.aiDailyLimit || 15) + bonusRequests;
  const remaining = Math.max(0, dailyLimit - countToday);
  return { number: num, tierId: tier.id, day, usedToday: countToday, bonusRequests, dailyLimit, remaining };
}

function consumeAiQuota(session) {
  const num = cleanNumber(session?.number);
  const quota = getAiQuotaForSession(session);
  if (quota.remaining <= 0) return { ok: false, quota };
  db.aiUsage[num] = { day: quota.day, count: quota.usedToday + 1, bonusRequests: quota.bonusRequests };
  persistDB();
  return { ok: true, quota: getAiQuotaForSession(session) };
}

async function generateSanadAiReply(prompt, history = []) {
  const safeMessages = Array.isArray(history)
    ? history.slice(-6).map((m) => ({
        role: m?.role === "assistant" ? "assistant" : "user",
        content: String(m?.content || "").slice(0, 1500)
      }))
    : [];

  if (AI_API_URL && AI_API_KEY) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 18000);
    try {
      const resp = await fetch(`${AI_API_URL}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${AI_API_KEY}`
        },
        body: JSON.stringify({
          model: AI_MODEL,
          temperature: 0.4,
          messages: [
            { role: "system", content: "أنت مساعد سند الذكي (Sanad AI). أجب باختصار ودقة وباللغة العربية." },
            ...safeMessages,
            { role: "user", content: prompt }
          ]
        }),
        signal: controller.signal
      });
      if (resp.ok) {
        const data = await resp.json();
        const reply = String(data?.choices?.[0]?.message?.content || "").trim();
        if (reply) {
          const estTokens = Math.max(20, Math.ceil((prompt.length + reply.length) / 3));
          return { reply, provider: "external", model: AI_MODEL, estTokens };
        }
      }
    } catch (_) {}
    finally { clearTimeout(timer); }
  }

  const reply = `سند AI: تم استلام طلبك (${prompt.slice(0, 180)}). لربط النموذج السحابي الفعلي اضبط SANAD_AI_API_URL و SANAD_AI_API_KEY في متغيرات البيئة.`;
  const estTokens = Math.max(20, Math.ceil((prompt.length + reply.length) / 3));
  return { reply, provider: "sanad-local-fallback", model: AI_MODEL, estTokens };
}

function isCloudVoucherValid(code, planId) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) return ALLOW_DEV_VOUCHERS;
  const issued = db.issuedVouchers[normalized];
  if (issued) return !issued.used && issued.itemType === "cloud" && (!issued.itemId || issued.itemId === planId);
  if (ALLOW_DEV_VOUCHERS) return true;
  if (normalized.startsWith("SND-CLD")) return true;
  if (planId === "CLOUD_5G" && normalized.includes("5")) return true;
  if (planId === "CLOUD_25G" && normalized.includes("25")) return true;
  if (planId === "CLOUD_100G" && normalized.includes("100")) return true;
  return false;
}

function isAiVoucherValid(code, packId) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) return ALLOW_DEV_VOUCHERS;
  const issued = db.issuedVouchers[normalized];
  if (issued) return !issued.used && issued.itemType === "ai" && (!issued.itemId || issued.itemId === packId);
  if (ALLOW_DEV_VOUCHERS) return true;
  return normalized.startsWith("SND-AI");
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

function serveFromDir(baseDir, relPath, res, isHead = false) {
  if (!fs.existsSync(baseDir)) return false;
  let cleanRel = String(relPath || "index.html").replace(/^\/+/, "");
  if (!cleanRel || cleanRel.endsWith("/")) cleanRel = path.join(cleanRel, "index.html");
  const resolved = path.resolve(baseDir, cleanRel);
  const rootResolved = path.resolve(baseDir);
  if (!resolved.startsWith(rootResolved + path.sep) && resolved !== rootResolved) {
    sendJson(res, 403, { error: "وصول غير مسموح" }, isHead);
    return true;
  }
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) return false;
  const ext = path.extname(resolved).toLowerCase();
  const stat = fs.statSync(resolved);
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "Content-Length": stat.size,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "SAMEORIGIN",
    "Cache-Control": ext === ".html" ? "no-cache" : "public, max-age=300"
  });
  if (isHead) { res.end(); return true; }
  fs.createReadStream(resolved).pipe(res);
  return true;
}

function serveClientFile(relPath, res, isHead = false) {
  const cleanRel = String(relPath || "index.html").replace(/^\/+/, "");
  if (serveFromDir(CLIENT_DIR, cleanRel, res, isHead)) return true;
  if (cleanRel === "index.html") {
    if (serveFromDir(PUBLIC_DIR, "index.html", res, isHead)) return true;
    if (serveFromDir(PUBLIC_DIR, "client.html", res, isHead)) return true;
  }
  if (serveFromDir(PUBLIC_DIR, cleanRel, res, isHead)) return true;
  return false;
}

function serveAdminFile(relPath, res, isHead = false) {
  const cleanRel = String(relPath || "index.html").replace(/^\/+/, "");
  if (serveFromDir(ADMIN_DIR, cleanRel, res, isHead)) return true;
  if (cleanRel === "index.html" && serveFromDir(PUBLIC_DIR, "admin.html", res, isHead)) return true;
  return false;
}

function serveStudioFile(relPath, res, isHead = false) {
  const cleanRel = String(relPath || "index.html").replace(/^\/+/, "");
  if (serveFromDir(STUDIO_DIR, cleanRel, res, isHead)) return true;
  if (serveFromDir(SANAD_DIR, cleanRel, res, isHead)) return true;
  return false;
}

function isAuthorizedAdmin(req) {
  if (!ADMIN_KEY) return false;
  const headerKey = String(req.headers["x-admin-key"] || "").trim();
  if (!headerKey) return false;
  const a = Buffer.from(headerKey, "utf8");
  const b = Buffer.from(ADMIN_KEY, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

const peersSocketMap = new Map();
const activeSockets = new Set();
const lastSeenMap = new Map();
const activityMap = new Map();
const tabRegistry = new Map();

function getPresenceMode(num) {
  const key = cleanNumber(num);
  const pref = db.presencePrefs[key];
  const mode = pref && VALID_MODES.has(pref.mode) ? pref.mode : "online";
  const shareReceipts = pref && typeof pref.shareReceipts === "boolean" ? pref.shareReceipts : true;
  return { mode, shareReceipts };
}

function setPresenceMode(num, mode, shareReceipts) {
  const key = cleanNumber(num);
  if (!key || isReservedAdminNumber(key)) return null;
  const current = getPresenceMode(key);
  const nextMode = VALID_MODES.has(mode) ? mode : current.mode;
  const nextReceipts = typeof shareReceipts === "boolean" ? shareReceipts : current.shareReceipts;
  db.presencePrefs[key] = { mode: nextMode, shareReceipts: nextReceipts, updatedAt: Date.now() };
  persistDB();
  return { mode: nextMode, shareReceipts: nextReceipts };
}

function markSeen(num, ts = Date.now()) {
  const clean = cleanNumber(num);
  if (clean && !isReservedAdminNumber(clean)) lastSeenMap.set(clean, ts);
}

function recordCallLog(num, entry) {
  const key = cleanNumber(num);
  if (!key || isReservedAdminNumber(key)) return;
  const list = Array.isArray(db.callHistory[key]) ? db.callHistory[key] : [];
  list.unshift({ ...entry, ts: Date.now() });
  db.callHistory[key] = list.slice(0, 100);
  persistDB();
}

function getPeerPresenceSnapshot(targetNum, viewerNum = "") {
  const clean = cleanNumber(targetNum);
  if (isReservedAdminNumber(clean)) {
    return { number: clean, state: "offline", mode: "offline", online: false, callReady: false, lastSeen: null, activity: null };
  }
  const pref = getPresenceMode(clean);
  const hasSocket = peersSocketMap.has(clean);
  const isStealth = pref.mode === "stealth";
  const isForcedOffline = pref.mode === "offline";
  let state = "offline";
  if (!isForcedOffline && hasSocket) state = isStealth ? "stealth" : "online";

  let activeActivity = null;
  if (viewerNum && !isStealth && !isForcedOffline) {
    const entry = activityMap.get(`${clean}:${cleanNumber(viewerNum)}`);
    if (entry && Date.now() - entry.updatedAt <= ACTIVITY_TTL_MS && entry.activity !== "idle") {
      activeActivity = { activity: entry.activity, mediaId: entry.mediaId || "", updatedAt: entry.updatedAt };
    }
  }
  const callReady = !isForcedOffline && hasSocket;
  return {
    number: clean, state, mode: pref.mode, online: state === "online",
    callReady, supportsAudio: callReady, supportsVideo: callReady,
    lastSeen: isStealth || isForcedOffline ? null : (lastSeenMap.get(clean) || null),
    activity: activeActivity
  };
}

function registerSocket(num, socket) {
  try { socket.setKeepAlive(true, 20000); } catch (_) {}
  activeSockets.add(socket);
  if (!peersSocketMap.has(num)) peersSocketMap.set(num, new Set());
  const set = peersSocketMap.get(num);
  if (set.size >= MAX_SOCKETS_PER_PEER) {
    const oldest = set.values().next().value;
    set.delete(oldest);
    try { oldest.destroy(); } catch (_) {}
  }
  set.add(socket);
  markSeen(num);
}

function unregisterSocket(num, socket) {
  activeSockets.delete(socket);
  const set = peersSocketMap.get(num);
  if (!set) return;
  set.delete(socket);
  markSeen(num);
  if (set.size === 0) peersSocketMap.delete(num);
}

function encodeWsFrame(payloadText, opcode = 0x81) {
  const payload = Buffer.from(payloadText, "utf8");
  const len = payload.length;
  if (len < 126) return Buffer.concat([Buffer.from([opcode, len]), payload]);
  if (len < 65536) {
    const header = Buffer.alloc(4);
    header[0] = opcode; header[1] = 126; header.writeUInt16BE(len, 2);
    return Buffer.concat([header, payload]);
  }
  const header = Buffer.alloc(10);
  header[0] = opcode; header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2);
  return Buffer.concat([header, payload]);
}

function sendWsJson(socket, obj) {
  if (!socket || socket.destroyed || !socket.writable) return;
  try { socket.write(encodeWsFrame(JSON.stringify(obj), 0x81)); } catch (_) {}
}

function broadcastWs(obj) {
  for (const [, set] of peersSocketMap.entries()) {
    for (const sock of set) sendWsJson(sock, obj);
  }
}

function enqueueOfflineMessage(targetNum, packet) {
  const key = cleanNumber(targetNum);
  if (!key || isReservedAdminNumber(key)) return;
  if (!Array.isArray(db.offlineInbox[key])) db.offlineInbox[key] = [];
  db.offlineInbox[key].push({
    id: packet.msg?.id || `m-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
    packet,
    ts: Date.now()
  });
  db.offlineInbox[key] = db.offlineInbox[key].slice(-MAX_OFFLINE_PER_PEER);
  persistDB();
}

function enqueueCallSignal(targetNum, signal) {
  const key = cleanNumber(targetNum);
  if (!key || isReservedAdminNumber(key)) return;
  const now = Date.now();
  const current = Array.isArray(db.callSignals[key])
    ? db.callSignals[key].filter((s) => s && now - Number(s.ts || 0) <= SIGNAL_TTL_MS)
    : [];
  current.push({ ...signal, ts: now });
  db.callSignals[key] = current.slice(-MAX_CALL_SIGNALS_PER_PEER);
  persistDB();
}

function flushOfflineInboxToSocket(num, socket) {
  const key = cleanNumber(num);
  const queue = Array.isArray(db.offlineInbox[key]) ? db.offlineInbox[key] : [];
  if (!queue.length) return;
  for (const item of queue) sendWsJson(socket, { ...item.packet, queuedDelivery: true });
  db.offlineInbox[key] = [];
  persistDB();
}

function handleActivityPacket(fromNum, fromSocket, pkt) {
  const targetNum = cleanNumber(pkt.to);
  if (!targetNum || isReservedAdminNumber(targetNum)) return;
  const activity = VALID_ACTIVITIES.has(pkt.activity) ? pkt.activity : "idle";
  const pref = getPresenceMode(fromNum);
  const key = `${fromNum}:${targetNum}`;
  if (pref.mode !== "online" || activity === "idle") activityMap.delete(key);
  else activityMap.set(key, { activity, mediaId: String(pkt.mediaId || "").slice(0, 120), updatedAt: Date.now() });

  const targets = peersSocketMap.get(targetNum);
  if (!targets || targets.size === 0) return;
  const payload = { type: "activity", from: fromNum, to: targetNum, activity: pref.mode === "online" ? activity : "idle", mediaId: String(pkt.mediaId || "").slice(0, 120), ts: Date.now() };
  for (const sock of targets) sendWsJson(sock, payload);
  if (fromSocket && pref.mode !== "online") sendWsJson(fromSocket, { type: "presence_mode", mode: pref.mode, note: "activities_suppressed_in_stealth" });
}

function routeWsPacket(fromNum, fromSocket, pkt) {
  if (!pkt || typeof pkt !== "object") return;
  if (pkt.type === "activity") return handleActivityPacket(fromNum, fromSocket, pkt);

  if (pkt.type === "typing") {
    const roomId = String(pkt.roomId || "room_general");
    const sender = Object.values(db.devices || {}).find((d) => d.number === fromNum);
    broadcastWs({
      type: "typing",
      roomId,
      userName: sender?.displayName || fromNum,
      isTyping: Boolean(pkt.isTyping)
    });
    return;
  }

  if (pkt.type === "webrtc:signal" || pkt.type === "call:event") {
    const targetId = String(pkt.targetUserId || "");
    const targetDevice = Object.values(db.devices || {}).find((d) => d.id === targetId || d.number === cleanNumber(targetId));
    const targetNum = cleanNumber(targetDevice?.number || targetId);
    const fromDevice = Object.values(db.devices || {}).find((d) => d.number === fromNum);
    if (targetNum && peersSocketMap.has(targetNum)) {
      for (const sock of peersSocketMap.get(targetNum)) {
        sendWsJson(sock, {
          ...pkt,
          fromUserId: fromDevice?.id || fromNum,
          fromName: fromDevice?.displayName || fromNum
        });
      }
    }
    return;
  }

  const targetNum = cleanNumber(pkt.to);
  if (!targetNum || isReservedAdminNumber(targetNum)) return;
  if (pkt.type === "read_receipt" && !getPresenceMode(fromNum).shareReceipts) return;

  const outgoing = { ...pkt, from: fromNum, ts: Date.now() };
  if (outgoing.msg && typeof outgoing.msg === "object") {
    outgoing.msg = { ...outgoing.msg, from: fromNum, to: targetNum, status: "delivered" };
  }

  const targets = peersSocketMap.get(targetNum);
  if (!targets || targets.size === 0) {
    if (pkt.type === "msg") {
      enqueueOfflineMessage(targetNum, outgoing);
      sendWsJson(fromSocket, { type: "queued_peer", to: targetNum, id: pkt.msg?.id });
    } else if (pkt.type === "webrtc" || pkt.type === "call_signal") {
      enqueueCallSignal(targetNum, outgoing);
      sendWsJson(fromSocket, { type: "offline_peer", to: targetNum, id: pkt.callId || "" });
    } else {
      sendWsJson(fromSocket, { type: "offline_peer", to: targetNum });
    }
    return;
  }

  for (const sock of targets) sendWsJson(sock, outgoing);
  if (pkt.type === "msg") sendWsJson(fromSocket, { type: "delivery_receipt", to: targetNum, id: pkt.msg?.id, status: "delivered" });
}

function parseWsFrames(buffer, onMessage, onPing) {
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b0 = buffer[offset], b1 = buffer[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f, headerLen = 2;
    if (payloadLen === 126) { if (offset + 4 > buffer.length) break; payloadLen = buffer.readUInt16BE(offset + 2); headerLen = 4; }
    else if (payloadLen === 127) { if (offset + 10 > buffer.length) break; payloadLen = Number(buffer.readBigUInt64BE(offset + 2)); headerLen = 10; }
    if (!Number.isFinite(payloadLen) || payloadLen < 0 || payloadLen > 4 * 1024 * 1024) return { close: true, rest: Buffer.alloc(0) };
    const maskLen = masked ? 4 : 0;
    const frameEnd = offset + headerLen + maskLen + payloadLen;
    if (frameEnd > buffer.length) break;
    let data = buffer.subarray(offset + headerLen + maskLen, frameEnd);
    if (masked) {
      const maskKey = buffer.subarray(offset + headerLen, offset + headerLen + 4);
      const unmasked = Buffer.alloc(data.length);
      for (let i = 0; i < data.length; i++) unmasked[i] = data[i] ^ maskKey[i % 4];
      data = unmasked;
    }
    if (opcode === 0x8) return { close: true, rest: Buffer.alloc(0) };
    if (opcode === 0x9 && onPing) onPing(data);
    if (opcode === 0x1 || opcode === 0x2) onMessage(data.toString("utf8"));
    offset = frameEnd;
  }
  return { close: false, rest: buffer.subarray(offset) };
}

function getSessionFromReq(req) {
  const token = getBearerToken(req);
  if (token && db.sessions[token]) return { token, session: db.sessions[token] };
  const devId = String(req.headers["x-sanad-device"] || "").trim();
  if (devId && db.devices[devId]) {
    const dev = db.devices[devId];
    const s = db.sessions[dev.token];
    if (s) return { token: dev.token, session: s, device: dev };
  }
  return null;
}

function resolveDeviceForSession(auth) {
  return auth.device
    || Object.values(db.devices || {}).find((d) => d.token === auth.token)
    || {
      id: `u_${auth.session.number}`,
      displayName: auth.session.number,
      handle: `sanad_${auth.session.number}`,
      bio: "",
      number: auth.session.number
    };
}

function getDeviceMemberCount() {
  return Object.keys(db.devices || {}).length || 1;
}

function ensureRoomMessagesBucket(roomId) {
  if (!Array.isArray(db.roomMessages[roomId])) {
    db.roomMessages[roomId] = [];
  }
  return db.roomMessages[roomId];
}

function listUsersSnapshot() {
  return Object.values(db.devices || {}).map((d) => ({
    id: d.id,
    displayName: d.displayName || d.number,
    handle: d.handle || `sanad_${d.number}`,
    bio: d.bio || "",
    number: d.number,
    online: peersSocketMap.has(d.number) && getPresenceMode(d.number).mode === "online"
  }));
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of activityMap.entries()) if (now - v.updatedAt > ACTIVITY_TTL_MS * 2) activityMap.delete(k);
  for (const [k, v] of tabRegistry.entries()) if (now - v.updatedAt > TAB_TTL_MS) tabRegistry.delete(k);
  for (const [k, v] of rateBuckets.entries()) if (now - v.start > 120000) rateBuckets.delete(k);
  const beforeStories = db.storiesBook.length;
  db.storiesBook = db.storiesBook.filter((s) => s && now - Number(s.createdAt || 0) <= STORY_TTL_MS);
  if (db.storiesBook.length !== beforeStories) persistDB();
}, 60000).unref();

const server = http.createServer(async (req, res) => {
  const clientIp = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
  const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(urlObj.pathname);
  const isHead = req.method === "HEAD";

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Vary": "Origin",
      "Access-Control-Allow-Origin": CORS_ORIGIN,
      "Access-Control-Allow-Methods": "GET,HEAD,POST,PATCH,OPTIONS",
      "Access-Control-Allow-Headers": ALLOWED_HEADERS_LIST
    });
    return res.end();
  }

  if ((req.method === "POST" || req.method === "PATCH") && isRateLimited(clientIp, "post", 120, 60000)) {
    return sendJson(res, 429, { error: "تم تجاوز حد الطلبات المؤقت" }, isHead);
  }

  /* ==================== مسارات التوافق مع واجهة /api/* ==================== */
  if ((req.method === "GET" || isHead) && pathname === "/api/health") {
    return sendJson(res, 200, { ok: true, service: "sanad-core-backend", epoch: db.meta?.epoch || "", onlinePeers: peersSocketMap.size }, isHead);
  }

  if (req.method === "POST" && pathname === "/api/auth/register") {
    try {
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const deviceId = String(body.deviceId || `dev_${crypto.randomBytes(4).toString("hex")}`).slice(0, 80);
      let dev = db.devices[deviceId];
      let token = dev?.token;
      let session = token ? db.sessions[token] : null;

      if (!session) {
        const requestedNum = cleanNumber(body.number || "");
        const canAdoptRequested = requestedNum.length === 8
          && !isReservedAdminNumber(requestedNum)
          && !db.numbers[requestedNum];
        const number = canAdoptRequested ? requestedNum : generateUniqueNumber(TIERS.T1.prefix, "T1");
        token = crypto.randomBytes(24).toString("hex");
        session = {
          number,
          numbers: [number],
          tierId: "T1",
          cloudPlan: "",
          cloudExpiry: "",
          cloudUsedMb: 0,
          createdAt: new Date().toISOString()
        };
        db.sessions[token] = session;
        db.numbers[number] = { token, tierId: "T1" };
      }

      const displayName = String(body.displayName || dev?.displayName || `مستخدم_${session.number.slice(-4)}`).slice(0, 80);
      const handle = String(body.handle || dev?.handle || `sanad_${session.number}`).slice(0, 60);
      const bio = String(body.bio || dev?.bio || "متصل عبر مسار سند").slice(0, 200);

      dev = {
        id: deviceId,
        token,
        number: session.number,
        displayName,
        handle,
        bio,
        updatedAt: Date.now()
      };
      db.devices[deviceId] = dev;
      persistDB();

      return sendJson(res, 200, {
        ok: true,
        token,
        user: { id: dev.id, displayName: dev.displayName, handle: dev.handle, bio: dev.bio, number: session.number },
        rooms: db.rooms.map((r) => ({ ...r, memberCount: getDeviceMemberCount() }))
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "تعذر تسجيل الجلسة" });
    }
  }

  if (req.method === "GET" && pathname === "/api/session") {
    const auth = getSessionFromReq(req);
    if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
    const dev = resolveDeviceForSession(auth);
    const memberCount = getDeviceMemberCount();
    return sendJson(res, 200, {
      ok: true,
      user: { id: dev.id, displayName: dev.displayName, handle: dev.handle, bio: dev.bio, number: auth.session.number },
      users: listUsersSnapshot(),
      rooms: db.rooms.map((r) => ({
        ...r,
        memberCount,
        lastMessage: ensureRoomMessagesBucket(r.id).slice(-1)[0] || null
      })),
      callLogs: (db.callHistory[auth.session.number] || []).slice(0, 50).map((c) => ({
        callerName: c.peer || "مكالمة",
        mode: c.kind || "audio",
        durationSec: c.durationSec || 0,
        outcome: c.outcome || "مكتملة"
      }))
    });
  }

  if (req.method === "PATCH" && pathname === "/api/profile") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const dev = auth.device || Object.values(db.devices || {}).find((d) => d.token === auth.token);
      if (dev) {
        if (body.displayName !== undefined) dev.displayName = String(body.displayName).trim().slice(0, 80);
        if (body.bio !== undefined) dev.bio = String(body.bio).trim().slice(0, 200);
        persistDB();
      }
      const profileDev = resolveDeviceForSession(auth);
      return sendJson(res, 200, {
        ok: true,
        user: {
          id: profileDev.id,
          displayName: profileDev.displayName,
          handle: profileDev.handle,
          bio: profileDev.bio,
          number: auth.session.number
        }
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "تعذر تحديث الملف" });
    }
  }

  if (req.method === "POST" && pathname === "/api/rooms") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const id = `room_${crypto.randomBytes(4).toString("hex")}`;
      const room = {
        id,
        code: `ROOM-${crypto.randomInt(1000, 9999)}`,
        title: String(body.title || "غرفة جديدة").trim().slice(0, 80),
        type: body.type === "channel" ? "channel" : "group",
        description: String(body.description || "").trim().slice(0, 160),
        owner: auth.session.number,
        createdAt: new Date().toISOString()
      };
      db.rooms.push(room);
      ensureRoomMessagesBucket(id);
      persistDB();
      broadcastWs({ type: "room:created", room });
      return sendJson(res, 200, { ok: true, room });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "تعذر إنشاء الغرفة" });
    }
  }

  if (req.method === "POST" && pathname === "/api/dm") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const targetId = String(body.targetUserId || "");
      const targetDev = Object.values(db.devices || {}).find((d) => d.id === targetId || d.number === cleanNumber(targetId));
      const roomId = `dm_${[auth.session.number, targetDev?.number || targetId].sort().join("_")}`;
      let room = db.rooms.find((r) => r.id === roomId);
      if (!room) {
        room = {
          id: roomId,
          code: roomId.toUpperCase(),
          title: targetDev?.displayName || "محادثة مباشرة",
          type: "dm",
          description: "محادثة مباشرة",
          createdAt: new Date().toISOString()
        };
        db.rooms.push(room);
        ensureRoomMessagesBucket(roomId);
        persistDB();
      }
      return sendJson(res, 200, { ok: true, room });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "تعذر فتح المحادثة" });
    }
  }

  if (req.method === "GET" && /^\/api\/rooms\/[^/]+\/messages$/.test(pathname)) {
    const auth = getSessionFromReq(req);
    if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
    const roomId = pathname.split("/")[3];
    if (!db.rooms.some((r) => r.id === roomId)) return sendJson(res, 404, { error: "الغرفة غير موجودة" });
    const after = Number(urlObj.searchParams.get("after") || 0);
    const list = ensureRoomMessagesBucket(roomId);
    return sendJson(res, 200, { ok: true, messages: list.filter((m) => (m.seq || 0) > after) });
  }

  if (req.method === "POST" && /^\/api\/rooms\/[^/]+\/messages$/.test(pathname)) {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const roomId = pathname.split("/")[3];
      if (!db.rooms.some((r) => r.id === roomId)) return sendJson(res, 404, { error: "الغرفة غير موجودة" });
      const body = parseJsonBody(await readBody(req, 2 * 1024 * 1024));
      const dev = resolveDeviceForSession(auth);
      const list = ensureRoomMessagesBucket(roomId);
      const seq = (list.slice(-1)[0]?.seq || 0) + 1;
      const message = {
        id: `msg_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`,
        roomId,
        senderId: dev.id || auth.session.number,
        senderName: dev.displayName || auth.session.number,
        kind: body.kind === "voice" ? "voice" : "text",
        text: String(body.text || "").slice(0, 4000),
        audioData: body.audioData || null,
        audioMime: body.audioMime || null,
        audioDuration: Number(body.audioDuration || 0),
        replyToId: body.replyToId || null,
        seq,
        createdAt: Date.now(),
        status: "sent"
      };
      list.push(message);
      db.roomMessages[roomId] = list.slice(-500);
      persistDB();
      broadcastWs({ type: "message:new", roomId, message });
      return sendJson(res, 200, { ok: true, message });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "تعذر إرسال الرسالة" });
    }
  }

  if (req.method === "POST" && pathname === "/api/messages/receipt") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const roomId = String(body.roomId || "room_general");
      const ids = new Set(Array.isArray(body.messageIds) ? body.messageIds.map(String) : []);
      const status = body.receiptType === "read" ? "read" : "delivered";
      const list = ensureRoomMessagesBucket(roomId);
      const items = [];
      for (const m of list) {
        if (ids.has(String(m.id))) {
          m.status = status;
          items.push({ id: m.id, status });
        }
      }
      persistDB();
      if (items.length) broadcastWs({ type: "message:receipt", roomId, items });
      return sendJson(res, 200, { ok: true, items });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "تعذر تحديث الحالة" });
    }
  }

  if (req.method === "POST" && pathname === "/api/calls/log") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      recordCallLog(auth.session.number, {
        peer: String(body.roomId || "غرفة"),
        kind: body.mode === "video" ? "video" : "audio",
        durationSec: Number(body.durationSec || 0),
        outcome: String(body.outcome || "completed")
      });
      return sendJson(res, 200, { ok: true });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "تعذر تسجيل المكالمة" });
    }
  }

  /* ==================== المسارات الأساسية للسيرفر ==================== */
  if ((req.method === "GET" || isHead) && pathname === "/health") {
    const rtc = buildIceServers();
    return sendJson(res, 200, {
      ok: true, service: "sanad-core-backend", epoch: db.meta?.epoch || "", resetCount: db.meta?.resetCount || 0,
      reservedAdminCount: RESERVED_ADMIN_NUMBERS.size, appRoot: APP_ROOT, clientDir: CLIENT_DIR,
      clientDirExists: fs.existsSync(CLIENT_DIR), adminDirExists: fs.existsSync(ADMIN_DIR),
      studioDirExists: fs.existsSync(STUDIO_DIR), sanadDirExists: fs.existsSync(SANAD_DIR),
      uploadsDirExists: fs.existsSync(UPLOADS_DIR), devVouchers: ALLOW_DEV_VOUCHERS, adminConfigured: Boolean(ADMIN_KEY),
      aiConfigured: Boolean(AI_API_URL && AI_API_KEY), onlinePeers: peersSocketMap.size, activeSockets: activeSockets.size,
      turnConfigured: rtc.turnConfigured, roomsCount: db.rooms.length, callRoomsCount: Object.keys(db.callRooms || {}).length,
      storiesCount: db.storiesBook.length, ordersCount: db.orders.length
    }, isHead);
  }

  if ((req.method === "GET" || isHead) && pathname === "/rtc/config") return sendJson(res, 200, { ok: true, ...buildIceServers() }, isHead);
  if ((req.method === "GET" || isHead) && pathname === "/radio/meta") return sendJson(res, 200, { ok: true, brand: "Sanad", lighting: "royal-gold-soft", supportsExternalStream: true }, isHead);

  if (req.method === "GET" && pathname === "/stories") {
    const auth = getSessionFromReq(req);
    if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
    const now = Date.now();
    const stories = db.storiesBook.filter((s) => now - Number(s.createdAt || 0) <= STORY_TTL_MS).slice(-50);
    return sendJson(res, 200, { ok: true, stories });
  }

  if (req.method === "POST" && pathname === "/stories") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth || !auth.session.number) return sendJson(res, 401, { error: "يلزم رقم عميل مفعّل" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const text = String(body.text || "").trim().slice(0, 280);
      if (!text) return sendJson(res, 400, { error: "نص الحالة مطلوب" });
      const story = {
        id: `st_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
        author: String(body.author || auth.session.number).trim().slice(0, 60),
        number: auth.session.number,
        text,
        createdAt: Date.now()
      };
      db.storiesBook.push(story);
      db.storiesBook = db.storiesBook.slice(-200);
      persistDB();
      return sendJson(res, 200, { ok: true, story });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر نشر الحالة" }); }
  }

  if (req.method === "GET" && pathname === "/contacts") {
    const auth = getSessionFromReq(req);
    if (!auth || !auth.session.number) return sendJson(res, 401, { error: "جلسة غير صالحة" });
    return sendJson(res, 200, { ok: true, contacts: db.contactsBook[auth.session.number] || [] });
  }

  if (req.method === "POST" && pathname === "/contacts/sync") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth || !auth.session.number) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 256 * 1024));
      const list = Array.isArray(body.contacts) ? body.contacts.slice(0, 500) : [];
      const sanitized = list
        .map((c) => ({
          id: String(c?.id || `cnt_${crypto.randomBytes(3).toString("hex")}`).slice(0, 40),
          name: String(c?.name || "جهة اتصال").trim().slice(0, 80),
          number: cleanNumber(c?.number || ""),
          favorite: Boolean(c?.favorite)
        }))
        .filter((c) => c.number && !isReservedAdminNumber(c.number));
      db.contactsBook[auth.session.number] = sanitized;
      persistDB();
      return sendJson(res, 200, { ok: true, contacts: sanitized });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر مزامنة جهات الاتصال" }); }
  }

  if (req.method === "GET" && pathname === "/ai/quota") {
    const auth = getSessionFromReq(req);
    if (!auth || !auth.session.number || isReservedAdminNumber(auth.session.number)) return sendJson(res, 401, { ok: false, error: "يلزم رقم عميل مفعّل" });
    return sendJson(res, 200, { ok: true, quota: getAiQuotaForSession(auth.session), model: AI_MODEL });
  }

  if (req.method === "POST" && pathname === "/ai/chat") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth || !auth.session.number || isReservedAdminNumber(auth.session.number)) return sendJson(res, 401, { ok: false, error: "يلزم رقم عميل مفعّل لاستخدام سند AI" });
      const body = parseJsonBody(await readBody(req, 128 * 1024));
      const prompt = String(body.prompt || body.message || "").trim();
      if (!prompt || prompt.length > 4000) return sendJson(res, 400, { ok: false, error: "أدخل نصاً صالحاً للمساعد الذكي" });
      const quotaCheck = consumeAiQuota(auth.session);
      if (!quotaCheck.ok) return sendJson(res, 429, { ok: false, error: "تم استنفاد الحصة اليومية لسند AI لهذا الرقم", quota: quotaCheck.quota });
      const aiResult = await generateSanadAiReply(prompt, body.history);
      const costUsd = Number(((aiResult.estTokens / 1000) * AI_COST_PER_1K_TOKENS_USD).toFixed(6));
      db.aiTelemetry.requests = Number(db.aiTelemetry.requests || 0) + 1;
      db.aiTelemetry.tokensEstimated = Number(db.aiTelemetry.tokensEstimated || 0) + aiResult.estTokens;
      db.aiTelemetry.providerCostUsd = Number((Number(db.aiTelemetry.providerCostUsd || 0) + costUsd).toFixed(6));
      persistDB();
      return sendJson(res, 200, { ok: true, reply: aiResult.reply, provider: aiResult.provider, model: aiResult.model, quota: quotaCheck.quota });
    } catch (err) { return sendJson(res, 400, { ok: false, error: err.message || "تعذر معالجة طلب الذكاء الاصطناعي" }); }
  }

  if (req.method === "POST" && pathname === "/ai/topup") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth || !auth.session.number || isReservedAdminNumber(auth.session.number)) return sendJson(res, 401, { error: "يلزم رقم عميل مفعّل" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const packId = String(body.packId || "AI_BOOST_100").trim().toUpperCase();
      const voucherCode = String(body.voucherCode || "").trim().toUpperCase();
      const pack = AI_PACKS[packId];
      if (!pack) return sendJson(res, 400, { error: "باقة AI غير معروفة" });
      const issuedMeta = voucherCode ? db.issuedVouchers[voucherCode] : null;
      if (issuedMeta && issuedMeta.used) return sendJson(res, 409, { error: "تم استخدام هذه القسيمة مسبقاً" });
      if (!ALLOW_DEV_VOUCHERS && !issuedMeta && voucherCode && db.usedVouchers.includes(voucherCode)) return sendJson(res, 409, { error: "تم استخدام هذه القسيمة مسبقاً" });
      if (!isAiVoucherValid(voucherCode, packId)) return sendJson(res, 400, { error: "رمز قسيمة AI غير مطابق" });

      const num = cleanNumber(auth.session.number);
      const day = getTodayKey();
      const prev = db.aiUsage[num] || { day, count: 0, bonusRequests: 0 };
      db.aiUsage[num] = { day, count: prev.day === day ? Number(prev.count || 0) : 0, bonusRequests: Number(prev.bonusRequests || 0) + pack.bonusRequests };
      if (issuedMeta) issuedMeta.used = true;
      if (voucherCode) db.usedVouchers.push(ALLOW_DEV_VOUCHERS && !issuedMeta ? `${voucherCode}_${Date.now()}` : voucherCode);
      persistDB();
      return sendJson(res, 200, { ok: true, packId, quota: getAiQuotaForSession(auth.session) });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر ترقية حصة AI" }); }
  }

  if (req.method === "GET" && pathname === "/call-rooms") {
    const auth = getSessionFromReq(req);
    if (!auth || !auth.session.number) return sendJson(res, 401, { error: "جلسة غير صالحة" });
    return sendJson(res, 200, { ok: true, rooms: Object.values(db.callRooms || {}).filter((r) => r && r.active !== false) });
  }

  if (req.method === "POST" && pathname === "/call-rooms/create") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth || !auth.session.number || isReservedAdminNumber(auth.session.number)) return sendJson(res, 401, { error: "يلزم رقم عميل مفعّل" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const roomId = `CALL-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const room = {
        roomId, title: String(body.title || "مجموعة مكالمات سند").trim().slice(0, 80),
        kind: body.kind === "video" ? "video" : "audio", owner: auth.session.number,
        locked: false, active: true, participants: [auth.session.number], mutedNumbers: [], createdAt: new Date().toISOString()
      };
      db.callRooms[roomId] = room;
      persistDB();
      return sendJson(res, 200, { ok: true, room });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر إنشاء غرفة المكالمة" }); }
  }

  if (req.method === "POST" && pathname === "/call-rooms/join") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth || !auth.session.number || isReservedAdminNumber(auth.session.number)) return sendJson(res, 401, { error: "يلزم رقم عميل مفعّل" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const roomId = String(body.roomId || "").trim().toUpperCase();
      const room = db.callRooms[roomId];
      if (!room || room.active === false) return sendJson(res, 404, { error: "الغرفة غير نشطة" });
      if (room.locked && !room.participants.includes(auth.session.number) && room.owner !== auth.session.number) return sendJson(res, 403, { error: "الغرفة مغلقة إدارياً" });
      if (!room.participants.includes(auth.session.number)) { room.participants.push(auth.session.number); persistDB(); }
      return sendJson(res, 200, { ok: true, room });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر الانضمام للغرفة" }); }
  }

  if (req.method === "POST" && pathname === "/call-rooms/moderate") {
    try {
      const auth = getSessionFromReq(req);
      const adminOk = isAuthorizedAdmin(req);
      if (!adminOk && (!auth || !auth.session.number)) return sendJson(res, 401, { error: "غير مصرح" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const roomId = String(body.roomId || "").trim().toUpperCase();
      const room = db.callRooms[roomId];
      if (!room) return sendJson(res, 404, { error: "الغرفة غير موجودة" });
      const actor = auth?.session?.number || "ADMIN";
      if (!adminOk && room.owner !== actor) return sendJson(res, 403, { error: "الإدارة متاحة لمضيف الغرفة أو المشرف فقط" });

      const action = String(body.action || "");
      const target = cleanNumber(body.target || "");
      if (action === "lock") room.locked = true;
      else if (action === "unlock") room.locked = false;
      else if (action === "end") room.active = false;
      else if (action === "invite" && target && !isReservedAdminNumber(target)) { if (!room.participants.includes(target)) room.participants.push(target); }
      else if (action === "kick" && target) room.participants = room.participants.filter((n) => n !== target);
      else if (action === "mute" && target) { if (!room.mutedNumbers.includes(target)) room.mutedNumbers.push(target); }
      else if (action === "unmute" && target) room.mutedNumbers = room.mutedNumbers.filter((n) => n !== target);
      else return sendJson(res, 400, { error: "إجراء إداري غير صالح" });

      persistDB();
      for (const member of room.participants || []) {
        if (peersSocketMap.has(member)) for (const sock of peersSocketMap.get(member)) sendWsJson(sock, { type: "call_room_state", roomId, action, target, room });
      }
      return sendJson(res, 200, { ok: true, room });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر تنفيذ الإجراء الإداري" }); }
  }

  if (req.method === "POST" && pathname === "/call-rooms/signal") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth || !auth.session.number || isReservedAdminNumber(auth.session.number)) return sendJson(res, 401, { error: "يلزم رقم عميل مفعّل" });
      const body = parseJsonBody(await readBody(req, 512 * 1024));
      const roomId = String(body.roomId || "").trim().toUpperCase();
      const room = db.callRooms[roomId];
      if (!room || room.active === false) return sendJson(res, 404, { error: "الغرفة غير نشطة" });
      if (!room.participants.includes(auth.session.number) && room.owner !== auth.session.number) return sendJson(res, 403, { error: "لست عضواً في هذه الغرفة" });
      if (room.locked && !room.participants.includes(auth.session.number) && room.owner !== auth.session.number) return sendJson(res, 403, { error: "الغرفة مغلقة إدارياً" });
      const isMuted = (room.mutedNumbers || []).includes(auth.session.number);
      const payload = { type: "call_room_signal", roomId, from: auth.session.number, muted: isMuted, action: String(body.action || "signal"), sdp: isMuted ? null : (body.sdp || null), candidate: body.candidate || null, ts: Date.now() };
      let deliveredCount = 0;
      for (const member of room.participants) {
        if (member === auth.session.number || !peersSocketMap.has(member)) continue;
        for (const sock of peersSocketMap.get(member)) { sendWsJson(sock, payload); deliveredCount += 1; }
      }
      return sendJson(res, 200, { ok: true, deliveredCount, muted: isMuted });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر إرسال إشارة الغرفة" }); }
  }

  if (req.method === "GET" && pathname === "/admin/revenue") {
    if (!isAuthorizedAdmin(req)) return sendJson(res, 403, { error: "غير مصرح" });
    const paidOrders = db.orders.filter((o) => o.status === "paid");
    const sanadRevenueUsd = Number(paidOrders.reduce((sum, o) => sum + Number(o.priceUsd || 0), 0).toFixed(2));
    const providerCostUsd = Number(db.aiTelemetry?.providerCostUsd || 0);
    return sendJson(res, 200, {
      ok: true, currency: "USD", paidOrdersCount: paidOrders.length, sanadRevenueUsd,
      aiRequests: Number(db.aiTelemetry?.requests || 0), aiEstimatedTokens: Number(db.aiTelemetry?.tokensEstimated || 0),
      providerCostUsd, netMarginUsd: Number((sanadRevenueUsd - providerCostUsd).toFixed(2))
    });
  }

  if (req.method === "GET" && pathname === "/admin/stats") {
    if (!isAuthorizedAdmin(req)) return sendJson(res, 403, { error: "غير مصرح" });
    return sendJson(res, 200, {
      ok: true,
      epoch: db.meta?.epoch || "",
      sessionsCount: Object.keys(db.sessions || {}).length,
      numbersCount: Object.keys(db.numbers || {}).length,
      roomsCount: db.rooms.length,
      ordersCount: db.orders.length,
      onlinePeers: peersSocketMap.size,
      activeSockets: activeSockets.size
    });
  }

  if (req.method === "POST" && pathname === "/admin/reset-system") {
    if (!isAuthorizedAdmin(req)) return sendJson(res, 403, { error: "غير مصرح" });
    const prevCount = Number(db.meta?.resetCount || 0);
    db = createFreshDB();
    db.meta.resetCount = prevCount + 1;
    peersSocketMap.clear(); lastSeenMap.clear(); activityMap.clear(); tabRegistry.clear();
    flushDBNow();
    return sendJson(res, 200, { ok: true, reset: true, meta: db.meta });
  }

  if (req.method === "GET" && pathname === "/session/me") {
    const auth = getSessionFromReq(req);
    if (!auth) return sendJson(res, 401, { ok: false, error: "جلسة غير صالحة" });
    const session = auth.session;
    const numbers = normalizeSessionNumbers(session);
    if (!session.number) return sendJson(res, 403, { ok: false, error: "لا يوجد رقم عميل نشط" });
    const pref = getPresenceMode(session.number);
    return sendJson(res, 200, {
      ok: true, number: session.number, numbers, tierId: session.tierId,
      cloudPlan: session.cloudPlan || "", cloudExpiry: session.cloudExpiry || "", cloudUsedMb: session.cloudUsedMb || 0,
      aiQuota: getAiQuotaForSession(session), presenceMode: pref.mode, shareReceipts: pref.shareReceipts,
      online: peersSocketMap.has(session.number) && pref.mode === "online",
      callReady: peersSocketMap.has(session.number) && pref.mode !== "offline",
      lastSeen: pref.mode === "online" ? (lastSeenMap.get(session.number) || null) : null,
      pendingInbox: (db.offlineInbox[session.number] || []).length,
      callHistory: (db.callHistory[session.number] || []).slice(0, 30)
    });
  }

  if (req.method === "GET" && pathname === "/session/summary") {
    const auth = getSessionFromReq(req);
    if (!auth || !auth.session.number) return sendJson(res, 401, { ok: false, error: "جلسة غير صالحة" });
    const session = auth.session;
    const pref = getPresenceMode(session.number);
    const tabs = Array.from(tabRegistry.entries())
      .filter(([k]) => k.startsWith(`${session.number}:`))
      .map(([, v]) => v);
    return sendJson(res, 200, {
      ok: true, number: session.number, presence: pref,
      aiQuota: getAiQuotaForSession(session), pendingInbox: (db.offlineInbox[session.number] || []).length,
      storiesCount: db.storiesBook.length, tabs
    });
  }

  if (req.method === "POST" && pathname === "/session/switch-number") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const target = cleanNumber(body.number);
      if (!target || isReservedAdminNumber(target)) return sendJson(res, 403, { error: "الرقم محجوز للإدارة ولا يمكن التبديل إليه" });
      const numbers = normalizeSessionNumbers(auth.session);
      if (!numbers.includes(target)) return sendJson(res, 400, { error: "الرقم غير مرتبط بهذه الجلسة" });
      auth.session.number = target;
      persistDB();
      return sendJson(res, 200, { ok: true, number: auth.session.number, numbers });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر تبديل الرقم" }); }
  }

  if (req.method === "POST" && pathname === "/presence/mode") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const mode = String(body.mode || "online");
      if (!VALID_MODES.has(mode)) return sendJson(res, 400, { error: "وضع الحضور غير صالح" });
      const pref = setPresenceMode(auth.session.number, mode, body.shareReceipts);
      return sendJson(res, 200, { ok: true, number: auth.session.number, ...pref });
    } catch (err) { return sendJson(res, 400, { error: err.message || "طلب غير صالح" }); }
  }

  if (req.method === "POST" && pathname === "/presence/activity") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth || !auth.session.number) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 32 * 1024));
      handleActivityPacket(auth.session.number, null, body);
      return sendJson(res, 200, { ok: true });
    } catch (err) { return sendJson(res, 400, { error: err.message || "طلب غير صالح" }); }
  }

  if (req.method === "GET" && (pathname === "/presence" || pathname.startsWith("/presence/"))) {
    const auth = getSessionFromReq(req);
    if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
    const targetNum = cleanNumber(pathname === "/presence" ? (urlObj.searchParams.get("number") || "") : pathname.slice("/presence/".length));
    if (!targetNum) return sendJson(res, 400, { error: "رقم غير صالح" });
    if (isReservedAdminNumber(targetNum)) return sendJson(res, 404, { error: "الرقم غير متاح للعرض العام" });
    return sendJson(res, 200, { ok: true, ...getPeerPresenceSnapshot(targetNum, auth.session.number) });
  }

  if (req.method === "GET" && pathname === "/messages/inbox") {
    const auth = getSessionFromReq(req);
    if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
    return sendJson(res, 200, { ok: true, items: Array.isArray(db.offlineInbox[auth.session.number]) ? db.offlineInbox[auth.session.number] : [] });
  }

  if (req.method === "POST" && pathname === "/messages/ack") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 1024 * 1024));
      const ids = Array.isArray(body.ids) ? new Set(body.ids.map(String)) : null;
      const current = Array.isArray(db.offlineInbox[auth.session.number]) ? db.offlineInbox[auth.session.number] : [];
      db.offlineInbox[auth.session.number] = ids ? current.filter((x) => !ids.has(String(x.id))) : [];
      persistDB();
      return sendJson(res, 200, { ok: true, remaining: db.offlineInbox[auth.session.number].length });
    } catch (err) { return sendJson(res, 400, { error: err.message || "طلب غير صالح" }); }
  }

  if (req.method === "POST" && pathname === "/messages/read") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      if (!getPresenceMode(auth.session.number).shareReceipts) return sendJson(res, 200, { ok: true, suppressed: true });
      const body = parseJsonBody(await readBody(req, 1024 * 1024));
      const to = cleanNumber(body.to);
      const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
      if (to && !isReservedAdminNumber(to) && peersSocketMap.has(to)) {
        for (const sock of peersSocketMap.get(to)) sendWsJson(sock, { type: "read_receipt", from: auth.session.number, to, ids, ts: Date.now() });
      }
      return sendJson(res, 200, { ok: true });
    } catch (err) { return sendJson(res, 400, { error: err.message || "طلب غير صالح" }); }
  }

  if (req.method === "POST" && pathname === "/messages/delete") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 1024 * 1024));
      const msgId = String(body.msgId || body.id || "").trim();
      const to = cleanNumber(body.to);
      const scope = body.scope === "both" ? "both" : "me";
      if (!msgId) return sendJson(res, 400, { error: "معرف الرسالة مطلوب" });
      if (!db.deletedMessageIds.includes(msgId)) {
        db.deletedMessageIds.push(msgId);
        db.deletedMessageIds = db.deletedMessageIds.slice(-1000);
        persistDB();
      }
      if (scope === "both" && to && !isReservedAdminNumber(to) && peersSocketMap.has(to)) {
        for (const sock of peersSocketMap.get(to)) sendWsJson(sock, { type: "delete_msg", from: auth.session.number, to, msgId, scope, ts: Date.now() });
      }
      return sendJson(res, 200, { ok: true, msgId, scope });
    } catch (err) { return sendJson(res, 400, { error: err.message || "طلب غير صالح" }); }
  }

  if (req.method === "POST" && pathname === "/calls/signal") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 1024 * 1024));
      const to = cleanNumber(body.to);
      if (!to || isReservedAdminNumber(to)) return sendJson(res, 403, { error: "لا يمكن إرسال إشارة اتصال لهذا الرقم" });
      const signal = {
        action: String(body.action || "start"), callKind: body.callKind === "video" ? "video" : "audio",
        callId: String(body.callId || ""), from: auth.session.number, to, sdp: body.sdp || null, candidate: body.candidate || null, ts: Date.now()
      };
      if (signal.action === "start") {
        recordCallLog(auth.session.number, { dir: "out", peer: to, kind: signal.callKind, callId: signal.callId });
        recordCallLog(to, { dir: "in", peer: auth.session.number, kind: signal.callKind, callId: signal.callId });
      }
      let delivered = false;
      if (peersSocketMap.has(to)) {
        for (const sock of peersSocketMap.get(to)) { sendWsJson(sock, { type: "call_signal", signal }); delivered = true; }
      } else enqueueCallSignal(to, signal);
      return sendJson(res, 200, { ok: true, delivered, queued: !delivered, signal });
    } catch (err) { return sendJson(res, 400, { error: err.message || "طلب غير صالح" }); }
  }

  if (req.method === "GET" && pathname === "/calls/signals") {
    const auth = getSessionFromReq(req);
    if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
    const now = Date.now();
    const list = Array.isArray(db.callSignals[auth.session.number]) ? db.callSignals[auth.session.number].filter((s) => s && now - Number(s.ts || 0) <= SIGNAL_TTL_MS) : [];
    db.callSignals[auth.session.number] = [];
    persistDB();
    return sendJson(res, 200, { ok: true, signals: list });
  }

  if ((req.method === "GET" || isHead) && pathname === "/rooms") {
    return sendJson(res, 200, { ok: true, rooms: db.rooms }, isHead);
  }

  if (req.method === "GET" && pathname === "/tabs/sync") {
    const auth = getSessionFromReq(req);
    if (!auth || !auth.session.number) return sendJson(res, 401, { error: "جلسة غير صالحة" });
    const tabs = Array.from(tabRegistry.entries())
      .filter(([k]) => k.startsWith(`${auth.session.number}:`))
      .map(([, v]) => v);
    return sendJson(res, 200, { ok: true, tabs });
  }

  if (req.method === "POST" && pathname === "/tabs/sync") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة" });
      const body = parseJsonBody(await readBody(req, 1024 * 1024));
      const tabId = String(body.tabId || "main").slice(0, 64);
      tabRegistry.set(`${auth.session.number}:${tabId}`, { tabId, route: String(body.route || "/").slice(0, 120), updatedAt: Date.now() });
      return sendJson(res, 200, { ok: true, tabId });
    } catch (err) { return sendJson(res, 400, { error: err.message || "طلب غير صالح" }); }
  }

  if (req.method === "POST" && pathname === "/orders/create") {
    try {
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const rawType = String(body.itemType || "number").toLowerCase();
      const itemType = rawType === "cloud" ? "cloud" : rawType === "ai" ? "ai" : "number";
      const itemId = String(body.itemId || (itemType === "cloud" ? "CLOUD_5G" : itemType === "ai" ? "AI_BOOST_100" : "T1")).trim().toUpperCase();
      const priceUsd = itemType === "number" ? (TIERS[itemId]?.priceUsd || 1) : itemType === "ai" ? (AI_PACKS[itemId]?.priceUsd || 2) : (CLOUD_PLANS[itemId]?.priceUsd || 5);
      const orderId = `ORD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
      const order = {
        orderId, itemType, itemId, priceUsd, buyerName: String(body.buyerName || "").trim().slice(0, 80),
        country: String(body.country || "").trim().slice(0, 40), contactEmail: String(body.contactEmail || "").trim().slice(0, 120),
        status: "pending_payment", proofRef: "", voucherCode: "", createdAt: new Date().toISOString()
      };
      db.orders.unshift(order);
      db.orders = db.orders.slice(-2000);
      persistDB();
      return sendJson(res, 200, { ok: true, order });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر إنشاء الطلب" }); }
  }

  if (req.method === "POST" && pathname === "/orders/submit-proof") {
    try {
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const orderId = String(body.orderId || "").trim().toUpperCase();
      const proofRef = String(body.proofRef || "").trim().slice(0, 120);
      if (!orderId || !proofRef) return sendJson(res, 400, { error: "رقم الطلب ورقم المرجع/الحوالة مطلوبان" });
      const order = db.orders.find((o) => o.orderId === orderId);
      if (!order) return sendJson(res, 404, { error: "الطلب غير موجود" });
      if (order.status !== "paid") { order.proofRef = proofRef; order.status = "pending_verification"; order.proofSubmittedAt = new Date().toISOString(); persistDB(); }
      return sendJson(res, 200, { ok: true, order });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر إرسال الإشعار" }); }
  }

  if (req.method === "GET" && pathname.startsWith("/orders/status/")) {
    const orderId = decodeURIComponent(pathname.slice("/orders/status/".length)).trim().toUpperCase();
    const order = db.orders.find((o) => o.orderId === orderId);
    if (!order) return sendJson(res, 404, { error: "الطلب غير موجود" });
    return sendJson(res, 200, { ok: true, orderId: order.orderId, status: order.status, itemType: order.itemType, itemId: order.itemId, priceUsd: order.priceUsd, voucherCode: order.status === "paid" ? order.voucherCode : "" });
  }

  if (req.method === "GET" && pathname === "/admin/orders") {
    if (!isAuthorizedAdmin(req)) return sendJson(res, 403, { error: "غير مصرح" });
    return sendJson(res, 200, { ok: true, orders: db.orders.slice(0, 200) });
  }

  if (req.method === "POST" && pathname === "/admin/orders/approve") {
    try {
      if (!isAuthorizedAdmin(req)) return sendJson(res, 403, { error: "غير مصرح" });
      const body = parseJsonBody(await readBody(req, 64 * 1024));
      const orderId = String(body.orderId || "").trim().toUpperCase();
      const order = db.orders.find((o) => o.orderId === orderId);
      if (!order) return sendJson(res, 404, { error: "الطلب غير موجود" });
      if (order.status !== "paid") {
        const prefix = order.itemType === "cloud" ? "SND-CLD" : order.itemType === "ai" ? "SND-AI" : "SND-NUM";
        const code = `${prefix}-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
        order.status = "paid"; order.voucherCode = code; order.approvedAt = new Date().toISOString();
        db.issuedVouchers[code] = { orderId: order.orderId, itemType: order.itemType, itemId: order.itemId, used: false, createdAt: order.approvedAt };
        persistDB();
      }
      return sendJson(res, 200, { ok: true, order });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر اعتماد الطلب" }); }
  }

  if ((req.method === "GET" || isHead) && pathname.startsWith("/uploads/")) {
    const safeName = path.basename(pathname);
    const fullPath = path.resolve(UPLOADS_DIR, safeName);
    const rootUploads = path.resolve(UPLOADS_DIR);
    if (!fullPath.startsWith(rootUploads + path.sep) || !fs.existsSync(fullPath)) {
      return sendJson(res, 404, { error: "الملف غير موجود" }, isHead);
    }
    const ext = path.extname(safeName).toLowerCase();
    const stat = fs.statSync(fullPath);
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "Content-Length": stat.size,
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="${encodeURIComponent(safeName)}"`
    });
    if (isHead) return res.end();
    return fs.createReadStream(fullPath).pipe(res);
  }

  if (req.method === "POST" && pathname === "/vouchers/redeem") {
    try {
      const body = parseJsonBody(await readBody(req, 1024 * 1024));
      const rawCode = String(body.code || "").trim().toUpperCase();
      if (rawCode && isReservedAdminNumber(rawCode)) return sendJson(res, 403, { error: "هذا الرمز/الرقم محجوز للإدارة ولا يُفعل للعملاء" });
      const code = rawCode || (ALLOW_DEV_VOUCHERS ? `AUTO-${crypto.randomBytes(3).toString("hex").toUpperCase()}` : "");
      const issuedMeta = code ? db.issuedVouchers[code] : null;
      const tierId = issuedMeta && TIERS[issuedMeta.itemId] ? issuedMeta.itemId : body.tierId;
      const tier = TIERS[tierId] || TIERS.T1;

      if (!ALLOW_DEV_VOUCHERS && !issuedMeta && (!code || code.length < 4 || code.length > 64)) return sendJson(res, 400, { error: "أدخل رمز قسيمة صحيح" });
      if (issuedMeta && issuedMeta.used) return sendJson(res, 409, { error: "تم استخدام هذه القسيمة مسبقاً" });
      if (!ALLOW_DEV_VOUCHERS && !issuedMeta && db.usedVouchers.includes(code)) return sendJson(res, 409, { error: "تم استخدام هذه القسيمة مسبقاً" });

      const number = generateUniqueNumber(tier.prefix, tier.id);
      const auth = getSessionFromReq(req);
      const existingSession = auth?.session || null;
      const token = auth?.token || crypto.randomBytes(24).toString("hex");

      const usageKey = ALLOW_DEV_VOUCHERS && !issuedMeta ? `${code || "DEV"}_${Date.now()}` : code;
      if (usageKey && !db.usedVouchers.includes(usageKey)) db.usedVouchers.push(usageKey);
      if (issuedMeta) issuedMeta.used = true;

      if (existingSession) {
        const nums = normalizeSessionNumbers(existingSession);
        if (!nums.includes(number)) nums.push(number);
        existingSession.number = number; existingSession.tierId = tier.id;
      } else {
        db.sessions[token] = { number, numbers: [number], tierId: tier.id, cloudPlan: "", cloudExpiry: "", cloudUsedMb: 0, createdAt: new Date().toISOString() };
      }
      db.numbers[number] = { token, tierId: tier.id };
      persistDB();

      return sendJson(res, 200, {
        ok: true, number, numbers: db.sessions[token].numbers, token, tierId: tier.id,
        priceUsd: tier.priceUsd, aiQuota: getAiQuotaForSession(db.sessions[token])
      });
    } catch (err) { return sendJson(res, 400, { error: err.message || "طلب غير صالح" }); }
  }

  if (req.method === "POST" && pathname === "/subscriptions/cloud") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "جلسة غير صالحة، فعّل رقمك أولاً" });
      const session = auth.session;
      const body = parseJsonBody(await readBody(req, 1024 * 1024));
      const planId = String(body.planId || "CLOUD_5G").trim().toUpperCase();
      const voucherCode = String(body.voucherCode || "").trim().toUpperCase();
      if (!CLOUD_PLANS[planId]) return sendJson(res, 400, { error: "باقة سحابة غير معروفة" });
      const issuedMeta = voucherCode ? db.issuedVouchers[voucherCode] : null;
      if (issuedMeta && issuedMeta.used) return sendJson(res, 409, { error: "تم استخدام رمز القسيمة مسبقاً" });
      if (!ALLOW_DEV_VOUCHERS && !issuedMeta && voucherCode && db.usedVouchers.includes(voucherCode)) return sendJson(res, 409, { error: "تم استخدام رمز القسيمة مسبقاً" });
      if (!isCloudVoucherValid(voucherCode, planId)) return sendJson(res, 400, { error: "رمز قسيمة السحابة غير مطابق للباقة" });

      const expiry = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
      session.cloudPlan = planId; session.cloudExpiry = expiry;
      if (issuedMeta) issuedMeta.used = true;
      if (voucherCode) db.usedVouchers.push(ALLOW_DEV_VOUCHERS && !issuedMeta ? `${voucherCode}_${Date.now()}` : voucherCode);
      persistDB();
      return sendJson(res, 200, { ok: true, cloudPlan: planId, cloudExpiry: expiry, cloudUsedMb: session.cloudUsedMb || 0 });
    } catch (err) { return sendJson(res, 400, { error: err.message || "تعذر تفعيل السحابة" }); }
  }

  if (req.method === "POST" && pathname === "/cloud/upload") {
    try {
      const auth = getSessionFromReq(req);
      if (!auth) return sendJson(res, 401, { error: "يلزم تسجيل الدخول برقم Sanad مفعل" });
      const session = auth.session;
      const fileBuf = await readBody(req, MAX_UPLOAD_BYTES);
      if (!fileBuf.length) return sendJson(res, 400, { error: "الملف فارغ" });
      const sizeMb = Number((fileBuf.length / (1024 * 1024)).toFixed(2));
      const plan = CLOUD_PLANS[session.cloudPlan];
      const activeExpiry = session.cloudExpiry ? new Date(session.cloudExpiry).getTime() : 0;
      const hasPaidCloud = Boolean(plan && activeExpiry > Date.now());
      const nextUsedMb = Number(((session.cloudUsedMb || 0) + sizeMb).toFixed(2));
      if (hasPaidCloud && nextUsedMb > plan.quotaMb) return sendJson(res, 413, { error: "تم تجاوز سعة الباقة السحابية السنوية" });

      const rawName = decodeURIComponent(String(req.headers["x-file-name"] || "attachment.bin"));
      const cleanName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, "_") || "attachment.bin";
      const storedName = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}_${cleanName}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, storedName), fileBuf);

      session.cloudUsedMb = nextUsedMb;
      persistDB();
      return sendJson(res, 200, { ok: true, url: `${getSafeOrigin(req)}/uploads/${storedName}`, cloudUsedMb: nextUsedMb, cloudActive: hasPaidCloud });
    } catch (err) { return sendJson(res, 400, { error: err.message || "فشل رفع الملف" }); }
  }

  /* فصل المسارات المستقلة: الإدارة / استوديو سند / العملاء */
  if (req.method === "GET" || isHead) {
    if (pathname === "/admin" || pathname === "/admin/") {
      if (serveAdminFile("index.html", res, isHead)) return;
      return sendHtmlFallback(res, "بوابة الإدارة المستقلة", "أضف ملف public/admin/index.html أو public/admin.html لتفعيل واجهة الإدارة المستقلة.", "/admin", "تحديث", 200, isHead);
    }
    if (pathname.startsWith("/admin/")) {
      if (serveAdminFile(pathname.slice("/admin/".length), res, isHead)) return;
      return sendJson(res, 404, { error: "ملف الإدارة غير موجود" }, isHead);
    }

    if (pathname === "/studio" || pathname === "/studio/" || pathname === "/sanad" || pathname === "/sanad/") {
      if (serveStudioFile("index.html", res, isHead)) return;
      return sendHtmlFallback(res, "استوديو سند المستقل", "أضف ملفات الاستوديو داخل public/studio/ أو public/sanad/ لفصلها بالكامل عن واجهة العملاء.", "/studio", "تحديث", 200, isHead);
    }
    if (pathname.startsWith("/studio/")) {
      if (serveStudioFile(pathname.slice("/studio/".length), res, isHead)) return;
      return sendJson(res, 404, { error: "ملف الاستوديو غير موجود" }, isHead);
    }
    if (pathname.startsWith("/sanad/")) {
      if (serveStudioFile(pathname.slice("/sanad/".length), res, isHead)) return;
      return sendJson(res, 404, { error: "ملف سند غير موجود" }, isHead);
    }

    if (pathname === "/" || pathname === "/index.html" || pathname === "/client" || pathname === "/client/") {
      if (serveClientFile("index.html", res, isHead)) return;
      return sendHtmlFallback(res, "شاشة العملاء — Sanad", "تعذر العثور على index.html داخل public/sanad-v136-preview أو public/index.html.", "/", "تحديث", 200, isHead);
    }

    if (pathname.startsWith("/sanad-v136-preview/")) {
      if (serveClientFile(pathname.slice("/sanad-v136-preview/".length), res, isHead)) return;
    }

    if (pathname.endsWith("/")) {
      if (serveClientFile(path.join(pathname, "index.html"), res, isHead)) return;
    }
    if (serveClientFile(pathname, res, isHead)) return;
  }

  console.warn(`404 مسار غير موجود: ${req.method} ${pathname}`);
  return sendJson(res, 404, { error: "المسار غير موجود", path: pathname }, isHead);
});

server.on("upgrade", (req, socket) => {
  const origin = String(req.headers.origin || "").trim();
  if (ALLOWED_WS_ORIGINS.length && origin && !ALLOWED_WS_ORIGINS.includes(origin)) {
    socket.write("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
    return socket.destroy();
  }

  const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const token = String(urlObj.searchParams.get("token") || "").trim();
  const devId = String(urlObj.searchParams.get("dev") || req.headers["x-sanad-device"] || "").trim();
  const devEntry = devId ? db.devices[devId] : null;
  const session = db.sessions[token] || (devEntry ? db.sessions[devEntry.token] : null);
  const sessionNumbers = session ? normalizeSessionNumbers(session) : [];
  const num = cleanNumber(urlObj.searchParams.get("num") || devEntry?.number || session?.number || "");
  const key = String(req.headers["sec-websocket-key"] || "");

  if (!key || !num || isReservedAdminNumber(num) || !session || !sessionNumbers.includes(num)) {
    socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n");
    return socket.destroy();
  }

  const accept = crypto.createHash("sha1").update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
  socket.write(["HTTP/1.1 101 Switching Protocols", "Upgrade: websocket", "Connection: Upgrade", `Sec-WebSocket-Accept: ${accept}`, "\r\n"].join("\r\n"));

  registerSocket(num, socket);
  flushOfflineInboxToSocket(num, socket);

  const now = Date.now();
  const pendingCalls = Array.isArray(db.callSignals[num]) ? db.callSignals[num].filter((s) => s && now - Number(s.ts || 0) <= SIGNAL_TTL_MS) : [];
  if (pendingCalls.length) {
    for (const sig of pendingCalls) sendWsJson(socket, { type: "call_signal", signal: sig, queuedDelivery: true });
    db.callSignals[num] = [];
    persistDB();
  }

  let rxBuf = Buffer.alloc(0);
  socket.on("data", (chunk) => {
    rxBuf = Buffer.concat([rxBuf, chunk]);
    const parsed = parseWsFrames(rxBuf, (text) => {
      try {
        const pkt = JSON.parse(text);
        if (pkt.type === "ping") { markSeen(num); sendWsJson(socket, { type: "pong", ts: Date.now() }); return; }
        if (pkt.type === "presence_mode" && VALID_MODES.has(pkt.mode)) {
          const pref = setPresenceMode(num, pkt.mode, pkt.shareReceipts);
          sendWsJson(socket, { type: "presence_mode", ...pref });
          return;
        }
        if (["msg", "activity", "presence", "webrtc", "call_signal", "read_receipt", "delete_msg", "typing", "webrtc:signal", "call:event"].includes(pkt.type)) {
          routeWsPacket(num, socket, pkt);
        }
      } catch (_) {}
    }, (pingData) => {
      if (!socket.destroyed && socket.writable) socket.write(encodeWsFrame(pingData.toString("utf8"), 0x8a));
    });
    rxBuf = parsed.rest;
    if (parsed.close) socket.destroy();
  });

  const cleanup = () => unregisterSocket(num, socket);
  socket.on("close", cleanup);
  socket.on("end", cleanup);
  socket.on("error", cleanup);
});

let shuttingDown = false;
function shutdown(sig) {
  if (shuttingDown) return;
  shuttingDown = true;
  flushDBNow();
  for (const sock of activeSockets) { try { sock.destroy(); } catch (_) {} }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 4000).unref();
}
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => shutdown(sig));
process.on("uncaughtException", (err) => { console.error("خطأ غير متوقع:", err.message); flushDBNow(); });
process.on("unhandledRejection", (reason) => { console.error("وعد مرفوض:", reason); });

server.listen(PORT, HOST, () => {
  console.log(`سيرفر سند الشامل يعمل على http://${HOST}:${PORT}`);
  console.log(`جذر التطبيق: ${APP_ROOT} | العملاء: ${CLIENT_DIR} | الإدارة: ${ADMIN_DIR} | الاستوديو: ${STUDIO_DIR}`);
});
