// File: routes/clientApi.js
"use strict";

const crypto = require("crypto");
const path = require("path");

const MODULE_VERSION = "20.1.0-sanad";
const MAX_CARD_GENERATION_ATTEMPTS = 50;
const MAX_PAID_ORDERS = 500;
const MAX_STORED_MESSAGES = 200;
const WORKSPACE_MESSAGES_LIMIT = 30;
const MAX_AUDIO_DATA_CHARS = 2600000;
const MAX_ATTACHMENT_DATA_CHARS = 3600000;
const SESSION_LOOKUP_TIMEOUT_MS = 2500;
const SUPPORT_LINE = "88885059";
const LEGACY_SUPPORT_LINES = new Set(["88888888", "88885050"]);
const CARD_NUMBER_REGEX = /^88\d{6}$/;

const OTP_INITIAL_TTL_MS = 5 * 60 * 1000;
const OTP_EXTENSION_TTL_MS = 5 * 60 * 1000;

function safeRequire(candidates) {
  for (const modPath of candidates) {
    try {
      const loaded = require(modPath);
      if (loaded) return loaded;
    } catch (err) {
      if (!err || err.code !== "MODULE_NOT_FOUND") {
        throw err;
      }
    }
  }
  return null;
}

const storeMod = safeRequire([
  "../core/store",
  path.join(__dirname, "..", "core", "store.js"),
  path.join(process.cwd(), "core", "store.js")
]) || {
  state: {
    cards: {},
    messages: [],
    sessions: {},
    paidOrders: [],
    freeClaimsByEmail: {},
    freeClaimsByPhone: {},
    freeClaimsByDevice: {},
    protocolConfig: {
      callingEnabled: true,
      messagingEnabled: true,
      freeCodeNumberGenerationEnabled: true
    }
  },
  saveState: null,
  TIER_CATALOG: null
};

const validators = safeRequire([
  "../core/validators",
  path.join(__dirname, "..", "core", "validators.js"),
  path.join(process.cwd(), "core", "validators.js")
]);

const pbxService = safeRequire([
  "../services/pbxService",
  path.join(__dirname, "..", "services", "pbxService.js"),
  path.join(process.cwd(), "services", "pbxService.js")
]);

const sessionService = safeRequire([
  "../services/sessionService",
  path.join(__dirname, "..", "services", "sessionService.js"),
  path.join(process.cwd(), "services", "sessionService.js")
]);

const state = storeMod.state || {};
const saveState = storeMod.saveState;
const TIER_CATALOG = storeMod.TIER_CATALOG;
const sendAutoPbxWelcome = pbxService && typeof pbxService.sendAutoPbxWelcome === "function"
  ? pbxService.sendAutoPbxWelcome
  : null;

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? "" : value)
    .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1776));
}

function normalizeCardNumber(rawCard) {
  const digits = toAsciiDigits(rawCard).replace(/\D/g, "").trim().slice(0, 16);
  if (!digits) return "";
  if (digits === SUPPORT_LINE || LEGACY_SUPPORT_LINES.has(digits)) return SUPPORT_LINE;
  return digits.slice(0, 8);
}

function saveStateSafe() {
  if (typeof saveState !== "function") return;
  try {
    saveState();
  } catch (_) {}
}

function timingSafeCodeMatch(expected, provided) {
  const a = Buffer.from(String(expected || "").trim(), "utf8");
  const b = Buffer.from(String(provided || "").trim(), "utf8");
  if (!a.length || a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function hasCardMismatch(session, rawCard) {
  const sessionCard = normalizeCardNumber(session && session.cardNumber);
  const requestedCard = normalizeCardNumber(rawCard);
  return Boolean(sessionCard && requestedCard && sessionCard !== requestedCard);
}

const DEFAULT_TIER_CATALOG = {
  ESS: { code: "ESS", cardPrefix: "88", seriesCode: "SIM-ESS", label: "القياسية الأساسية", priceUsd: 0, freeEligible: true },
  POP: { code: "POP", cardPrefix: "881", seriesCode: "SIM-POP", label: "الفئة الأولى (الأساسية)", priceUsd: 1, freeEligible: false },
  SLV: { code: "SLV", cardPrefix: "88", seriesCode: "SIM-SLV", label: "الفضية", priceUsd: 2.5, freeEligible: false },
  BET: { code: "BET", cardPrefix: "882", seriesCode: "SIM-BET", label: "الفئة الثانية (الأفضل)", priceUsd: 2.5, freeEligible: false },
  GLD: { code: "GLD", cardPrefix: "88", seriesCode: "SIM-GLD", label: "الذهبية", priceUsd: 5, freeEligible: false },
  T3:  { code: "T3",  cardPrefix: "885", seriesCode: "SIM-T3",  label: "الفئة الثالثة (الأعمال)", priceUsd: 5, freeEligible: false },
  DMD: { code: "DMD", cardPrefix: "88", seriesCode: "SIM-DMD", label: "الماسية والخاصة VIP", priceUsd: 10, freeEligible: false },
  VIP: { code: "VIP", cardPrefix: "888", seriesCode: "SIM-VIP", label: "الفئة الرابعة (السيادية السهلة)", priceUsd: 10, freeEligible: false }
};

const COUNTRY_PRICING_RULES = {
  YE: { countryCode: "YE", countryName: "اليمن", freeBasicInCountry: true, priceMultiplier: 1.0, currency: "USD" },
  SA: { countryCode: "SA", countryName: "السعودية", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  AE: { countryCode: "AE", countryName: "الإمارات", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  QA: { countryCode: "QA", countryName: "قطر", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  KW: { countryCode: "KW", countryName: "الكويت", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  BH: { countryCode: "BH", countryName: "البحرين", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  OM: { countryCode: "OM", countryName: "عُمان", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  EG: { countryCode: "EG", countryName: "مصر", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  JO: { countryCode: "JO", countryName: "الأردن", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  TR: { countryCode: "TR", countryName: "تركيا", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  US: { countryCode: "US", countryName: "الولايات المتحدة", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  GB: { countryCode: "GB", countryName: "المملكة المتحدة", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  DE: { countryCode: "DE", countryName: "ألمانيا", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  FR: { countryCode: "FR", countryName: "فرنسا", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" },
  CN: { countryCode: "CN", countryName: "الصين", freeBasicInCountry: false, priceMultiplier: 1.0, currency: "USD" }
};

function resolveCountryPricing(rawCountry) {
  const code = String(rawCountry || "YE").trim().toUpperCase().slice(0, 4) || "YE";
  const cfg = state && state.protocolConfig && typeof state.protocolConfig === "object"
    ? state.protocolConfig
    : null;
  const exemptList = cfg && Array.isArray(cfg.exemptBasicTierCountries)
    ? cfg.exemptBasicTierCountries.map((c) => String(c || "").trim().toUpperCase())
    : null;

  if (COUNTRY_PRICING_RULES[code]) {
    const rule = Object.assign({}, COUNTRY_PRICING_RULES[code]);
    if (exemptList) rule.freeBasicInCountry = exemptList.includes(code);
    return rule;
  }
  return {
    countryCode: code,
    countryName: code,
    freeBasicInCountry: exemptList ? exemptList.includes(code) : false,
    priceMultiplier: 1.0,
    currency: "USD"
  };
}

function calculateTierPriceByCountry(tierInfo, countryRule) {
  const basePrice = Number(tierInfo && tierInfo.priceUsd ? tierInfo.priceUsd : 0);
  const mult = Number(countryRule && countryRule.priceMultiplier ? countryRule.priceMultiplier : 1);
  return Math.round(basePrice * mult * 100) / 100;
}

function normalizeSegment(rawSegment) {
  const clean = String(rawSegment || "STANDARD").trim().toUpperCase();
  if (clean === "LADY_BIZ" || clean === "EXEC_VIP") return clean;
  return "STANDARD";
}

function normalizeFallbackSession(candidate) {
  if (!candidate || typeof candidate !== "object") return null;
  return candidate;
}

async function fallbackResolveSession(store, lookupKey) {
  if (!lookupKey) return null;
  if (store && typeof store.findSession === "function") return normalizeFallbackSession(await store.findSession(lookupKey));
  if (store && typeof store.getSession === "function") return normalizeFallbackSession(await store.getSession(lookupKey));
  if (store && typeof store.findById === "function") return normalizeFallbackSession(await store.findById(lookupKey));
  if (store instanceof Map) return normalizeFallbackSession(store.get(lookupKey));
  if (store && typeof store === "object" && Object.prototype.hasOwnProperty.call(store, lookupKey)) {
    return normalizeFallbackSession(store[lookupKey]);
  }
  return null;
}

function loadSafeSessionHelper() {
  const candidates = [
    "../services/safeSessionHelper",
    "../../services/safeSessionHelper",
    path.join(__dirname, "..", "services", "safeSessionHelper.js"),
    path.join(process.cwd(), "services", "safeSessionHelper.js")
  ];
  const loaded = safeRequire(candidates);
  if (loaded && typeof loaded.resolveSession === "function") return loaded;
  return { resolveSession: fallbackResolveSession, normalizeCandidate: normalizeFallbackSession };
}

function loadMessageFolderService() {
  const candidates = [
    "../services/messageFolderService",
    "../../services/messageFolderService",
    path.join(__dirname, "..", "services", "messageFolderService.js"),
    path.join(process.cwd(), "services", "messageFolderService.js")
  ];
  const loaded = safeRequire(candidates);
  if (loaded && typeof loaded.listMessagesByFolder === "function") return loaded;

  const allowed = ["inbox", "alerts", "sent", "starred", "archive"];
  return {
    DEFAULT_FOLDERS: allowed,
    normalizeFolder: (f) => {
      const clean = String(f || "").trim().toLowerCase();
      return allowed.includes(clean) ? clean : "inbox";
    },
    classifyMessage: (item = {}) => {
      const explicit = String(item.folder || "").trim().toLowerCase();
      if (allowed.includes(explicit)) return explicit;
      if (item.archived) return "archive";
      if (item.starred) return "starred";
      if (item.direction === "outgoing" || item.sentBySubscriber) return "sent";
      if (item.type === "alert" || item.priority === "urgent" || item.isAlert) return "alerts";
      return "inbox";
    },
    listMessagesByFolder: (messages = [], folder = "inbox") => {
      const target = allowed.includes(String(folder || "").trim().toLowerCase())
        ? String(folder || "").trim().toLowerCase()
        : "inbox";
      return (Array.isArray(messages) ? messages : [])
        .filter((m) => m && typeof m === "object" && (m.folder || "inbox") === target)
        .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    },
    countByFolder: (messages = []) => {
      const counts = { inbox: 0, alerts: 0, sent: 0, starred: 0, archive: 0 };
      for (const m of Array.isArray(messages) ? messages : []) {
        if (!m || typeof m !== "object") continue;
        const f = counts[m.folder] !== undefined ? m.folder : "inbox";
        counts[f] += 1;
      }
      return counts;
    }
  };
}

const safeSessionHelper = loadSafeSessionHelper();
const messageFolderService = loadMessageFolderService();

function fallbackValidateContact({ email, phone }) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanPhone = toAsciiDigits(phone).trim();
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
  const digits = cleanPhone.replace(/\D/g, "");
  const phoneValid = digits.length >= 7 && digits.length <= 15;

  if (!emailValid && !phoneValid) {
    return { ok: false, code: "CONTACT_REQUIRED", message: "يجب إدخال بريد إلكتروني صحيح أو رقم جوال صحيح." };
  }
  return {
    ok: true,
    email: emailValid ? cleanEmail : "",
    phone: phoneValid ? cleanPhone : "",
    primaryChannel: emailValid ? "email" : "phone",
    targetAddress: emailValid ? cleanEmail : cleanPhone
  };
}

function safeNormalizeEmail(email) {
  return validators && typeof validators.normalizeEmail === "function"
    ? validators.normalizeEmail(email)
    : String(email || "").trim().toLowerCase();
}

function safeNormalizePhone(phone) {
  return validators && typeof validators.normalizePhone === "function"
    ? validators.normalizePhone(toAsciiDigits(phone))
    : toAsciiDigits(phone).trim();
}

function safeValidateContact(input) {
  if (validators && typeof validators.validateContactRule === "function") {
    return validators.validateContactRule({
      email: input && input.email,
      phone: input && input.phone ? toAsciiDigits(input.phone) : ""
    });
  }
  return fallbackValidateContact(input || {});
}

function ensureClientState() {
  state.freeClaimsByEmail = state.freeClaimsByEmail || {};
  state.freeClaimsByPhone = state.freeClaimsByPhone || {};
  state.freeClaimsByDevice = state.freeClaimsByDevice || {};
  state.paidOrders = Array.isArray(state.paidOrders) ? state.paidOrders : [];
  state.cards = state.cards && typeof state.cards === "object" ? state.cards : {};
  state.messages = Array.isArray(state.messages) ? state.messages : [];
}

function getTierCatalog() {
  return TIER_CATALOG && typeof TIER_CATALOG === "object" ? TIER_CATALOG : DEFAULT_TIER_CATALOG;
}

function generateUniqueCardNumber(cardsObj) {
  for (let i = 0; i < MAX_CARD_GENERATION_ATTEMPTS; i += 1) {
    const suffix = String(crypto.randomInt(100000, 1000000));
    const cardNumber = `88${suffix}`;
    if (!cardsObj || !cardsObj[cardNumber]) return cardNumber;
  }
  return `88${String(Date.now()).slice(-6)}`;
}

function generateFourDigitCode() {
  return String(crypto.randomInt(1000, 10000));
}

function buildOtpMeta(card, nowMs = Date.now()) {
  const expiresAtMs = Number(card && card.codeExpiresAt) || (nowMs + OTP_INITIAL_TTL_MS);
  const remainingSeconds = Math.max(0, Math.floor((expiresAtMs - nowMs) / 1000));
  return {
    initialSeconds: Math.floor(OTP_INITIAL_TTL_MS / 1000),
    extensionSeconds: Math.floor(OTP_EXTENSION_TTL_MS / 1000),
    extensionsCount: Number(card && card.codeExtensionsCount) || 0,
    expiresAt: new Date(expiresAtMs).toISOString(),
    remainingSeconds,
    autoExtendOnExpiry: true
  };
}

function ensureCardOtpWindow(card, nowMs = Date.now()) {
  if (!card || typeof card !== "object") return false;
  let changed = false;
  if (!Number.isFinite(Number(card.codeExpiresAt)) || Number(card.codeExpiresAt) <= 0) {
    card.codeIssuedAt = card.codeIssuedAt || new Date(nowMs).toISOString();
    card.codeExpiresAt = nowMs + OTP_INITIAL_TTL_MS;
    card.codeExtensionsCount = Number(card.codeExtensionsCount) || 0;
    changed = true;
  }
  if (!card.activated && Number(card.codeExpiresAt) < nowMs) {
    card.codeExpiresAt = nowMs + OTP_EXTENSION_TTL_MS;
    card.codeExtensionsCount = Number(card.codeExtensionsCount || 0) + 1;
    card.codeExtendedAt = new Date(nowMs).toISOString();
    changed = true;
  }
  return changed;
}

function cleanDeviceId(rawId) {
  const v = toAsciiDigits(rawId).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return v.length >= 8 ? v : "";
}

function readQueryParam(query, key) {
  if (!query) return "";
  if (typeof query.get === "function") return String(query.get(key) || "").trim();
  return String(query[key] || "").trim();
}

function extractRequestToken(req, source, body) {
  const fromSource = readQueryParam(source, "token") || String((body && body.token) || "").trim();
  if (fromSource) return fromSource;
  const headers = (req && req.headers) || {};
  const custom = headers["x-sanad-token"] || headers["X-Sanad-Token"];
  if (typeof custom === "string" && custom.trim()) return custom.trim();
  const auth = headers.authorization || headers.Authorization;
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return "";
}

function filterMessagesForSubscriber(messages, subscriberCard) {
  const list = Array.isArray(messages) ? messages : [];
  const cleanCard = normalizeCardNumber(subscriberCard);
  if (!cleanCard) return list;

  return list.filter((m) => {
    if (!m || typeof m !== "object") return false;
    const senderCard = normalizeCardNumber(m.senderCardNumber || m.senderCard || "");
    const recipientCard = normalizeCardNumber(m.recipientCardNumber || m.targetCardNumber || m.calleeCard || "");
    if (!senderCard && !recipientCard) return true;
    return senderCard === cleanCard || recipientCard === cleanCard;
  });
}

function sanitizeAudioData(rawAudio) {
  const str = String(rawAudio || "").trim();
  if (!str) return "";
  if (str.length > MAX_AUDIO_DATA_CHARS) return null;
  if (!/^data:audio\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(str)) return "";
  return str;
}

function sanitizeAttachmentData(rawData) {
  const str = String(rawData || "").trim();
  if (!str) return "";
  if (str.length > MAX_ATTACHMENT_DATA_CHARS) return null;
  if (!/^data:[a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i.test(str)) return "";
  return str;
}

function sanitizeFileName(rawName) {
  const clean = String(rawName || "").replace(/[^\w\u0600-\u06FF.\- ()]/g, "_").trim();
  return clean.slice(0, 120);
}

function sanitizeAudioUrl(rawUrl) {
  const str = String(rawUrl || "").trim();
  if (!str) return "";
  if (/^https?:\/\//i.test(str)) return str.slice(0, 500);
  if (str.startsWith("/") && !str.startsWith("//")) return str.slice(0, 500);
  return "";
}

function withTimeout(fn, timeoutMs = SESSION_LOOKUP_TIMEOUT_MS) {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);
    timer.unref?.();

    Promise.resolve()
      .then(() => fn())
      .then((val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val || null);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      });
  });
}

async function resolveActiveSession({ token, cardNumber, injectedHelper }) {
  const helper = injectedHelper && typeof injectedHelper.resolveSession === "function"
    ? injectedHelper
    : safeSessionHelper;

  const cleanToken = String(token || "").trim();
  const cleanCard = normalizeCardNumber(cardNumber);
  if (!cleanToken && !cleanCard) return null;

  const lookupObj = { token: cleanToken, cardNumber: cleanCard };

  if (helper && typeof helper.resolveSession === "function") {
    const attempts = [
      () => helper.resolveSession(sessionService, lookupObj),
      () => (cleanToken ? helper.resolveSession(sessionService, cleanToken) : null),
      () => (cleanCard ? helper.resolveSession(sessionService, cleanCard) : null),
      () => (state && state.sessions ? helper.resolveSession(state.sessions, lookupObj) : null)
    ];
    for (const run of attempts) {
      const res = await withTimeout(run);
      if (res) return res;
    }
  }

  if (sessionService && typeof sessionService.findSession === "function") {
    return withTimeout(() => sessionService.findSession(lookupObj));
  }

  return null;
}

async function handleClientApi({
  req,
  pathname,
  method,
  query,
  body,
  sendJson,
  safeSessionHelper: injectedHelper
}) {
  let responded = false;
  const reply = (status, payload) => {
    if (responded || typeof sendJson !== "function") return;
    responded = true;
    return sendJson(status, payload);
  };

  if (pathname === "/api/client/protocol-status" && method === "GET") {
    return reply(200, {
      ok: true,
      version: MODULE_VERSION,
      protocol: "session-v4",
      numberLength: 8,
      numberPrefix: "88",
      activationCodeLength: 4,
      otpInitialSeconds: Math.floor(OTP_INITIAL_TTL_MS / 1000),
      otpExtensionSeconds: Math.floor(OTP_EXTENSION_TTL_MS / 1000),
      tiers: getTierCatalog(),
      countries: COUNTRY_PRICING_RULES,
      folders: messageFolderService.DEFAULT_FOLDERS,
      mediaLimits: {
        maxAudioBytesApprox: MAX_AUDIO_DATA_CHARS,
        maxAttachmentBytesApprox: MAX_ATTACHMENT_DATA_CHARS
      }
    });
  }

  if (pathname === "/api/client/otp/status" && method === "GET") {
    ensureClientState();
    const cleanCard = normalizeCardNumber(readQueryParam(query, "cardNumber"));
    const forceExtend = ["1", "true", "yes"].includes(readQueryParam(query, "extend").toLowerCase());
    if (!cleanCard || !CARD_NUMBER_REGEX.test(cleanCard)) {
      return reply(400, { ok: false, message: "رقم البطاقة غير صحيح." });
    }
    const card = state.cards[cleanCard];
    if (!card) {
      return reply(404, { ok: false, message: "البطاقة غير موجودة." });
    }
    const nowMs = Date.now();
    let changed = ensureCardOtpWindow(card, nowMs);
    if (forceExtend && !card.activated) {
      card.codeExpiresAt = nowMs + OTP_EXTENSION_TTL_MS;
      card.codeExtensionsCount = Number(card.codeExtensionsCount || 0) + 1;
      card.codeExtendedAt = new Date(nowMs).toISOString();
      changed = true;
    }
    if (changed) saveStateSafe();
    return reply(200, {
      ok: true,
      cardNumber: cleanCard,
      activated: Boolean(card.activated),
      otpPolicy: buildOtpMeta(card, nowMs)
    });
  }

  if (pathname === "/api/client/request-number" && method === "POST") {
    try {
      const freeGenAllowed =
        state && state.protocolConfig && state.protocolConfig.freeCodeNumberGenerationEnabled !== undefined
          ? Boolean(state.protocolConfig.freeCodeNumberGenerationEnabled)
          : true;

      if (!freeGenAllowed) {
        return reply(403, {
          ok: false,
          code: "FREE_GEN_DISABLED_BY_ADMIN",
          message: "تم إيقاف إنتاج الأرقام المجانية مؤقتاً بقرار من الإدارة."
        });
      }

      const catalog = getTierCatalog();
      const requestedTier = String((body && body.tier) || "ESS").trim().toUpperCase();
      const tierInfo = catalog[requestedTier] || catalog.ESS;
      const segment = normalizeSegment(body && body.segment);
      const countryRule = resolveCountryPricing(
        (body && (body.country || body.countryCode || body.region)) || "YE"
      );

      const contactCheck = safeValidateContact({
        email: body && body.email,
        phone: body && body.phone
      });
      if (!contactCheck.ok) {
        return reply(400, {
          ok: false,
          code: contactCheck.code || "CONTACT_REQUIRED",
          message: contactCheck.message || "يرجى إدخال بريد إلكتروني أو رقم جوال صحيح."
        });
      }

      const normEmail = contactCheck.email ? safeNormalizeEmail(contactCheck.email) : "";
      const normPhone = contactCheck.phone
        ? safeNormalizePhone(contactCheck.phone).replace(/\D/g, "")
        : "";
      const deviceId = cleanDeviceId(body && body.deviceId);
      const subscriberName = body && body.subscriberName ? String(body.subscriberName).trim().slice(0, 120) : "";

      ensureClientState();

      const alreadyClaimedFree =
        Boolean(normEmail && state.freeClaimsByEmail[normEmail]) ||
        Boolean(normPhone && state.freeClaimsByPhone[normPhone]) ||
        Boolean(deviceId && state.freeClaimsByDevice[deviceId]);

      const canIssueFree =
        Boolean(tierInfo.freeEligible) &&
        Boolean(countryRule.freeBasicInCountry) &&
        !alreadyClaimedFree;

      const computedPriceUsd = calculateTierPriceByCountry(tierInfo, countryRule);

      if (!canIssueFree) {
        const paidAmount = computedPriceUsd > 0 ? computedPriceUsd : 2.5;
        const reason = !tierInfo.freeEligible
          ? `فئة الرقم (${tierInfo.label} - ${tierInfo.code}) فئة مدفوعة بسعر $${paidAmount} في (${countryRule.countryName}).`
          : !countryRule.freeBasicInCountry
            ? `إصدار الأرقام في (${countryRule.countryName}) يخضع لتسعيرة الفئة (${tierInfo.label}) بقيمة $${paidAmount}.`
            : "تم استخدام حصة الرقم القياسي المجاني (رقم واحد فقط) مسبقاً؛ أي رقم إضافي يكون بمقابل مالي.";

        const order = {
          orderId: "ORD-" + crypto.randomBytes(4).toString("hex").toUpperCase(),
          tier: tierInfo.code,
          tierLabel: tierInfo.label,
          segment,
          countryCode: countryRule.countryCode,
          countryName: countryRule.countryName,
          priceUsd: paidAmount,
          currency: countryRule.currency,
          subscriberName,
          email: normEmail || null,
          phone: contactCheck.phone || null,
          deviceId: deviceId || null,
          status: "pending_payment",
          reason,
          version: MODULE_VERSION,
          createdAt: new Date().toISOString()
        };

        state.paidOrders.unshift(order);
        if (state.paidOrders.length > MAX_PAID_ORDERS) {
          state.paidOrders = state.paidOrders.slice(0, MAX_PAID_ORDERS);
        }
        saveStateSafe();

        return reply(402, {
          ok: false,
          requiresPayment: true,
          code: !tierInfo.freeEligible
            ? "PAID_TIER_REQUIRED"
            : !countryRule.freeBasicInCountry
              ? "COUNTRY_PAID_RULE"
              : "FREE_QUOTA_EXCEEDED",
          message: `${reason} تم تسجيل طلبك برقم مرجعي (${order.orderId}) بانتظار إتمام الدفع.`,
          country: countryRule,
          order
        });
      }

      const nowMs = Date.now();
      const cardNumber = generateUniqueCardNumber(state.cards);
      const code = generateFourDigitCode();
      const essInfo = catalog.ESS || DEFAULT_TIER_CATALOG.ESS;

      const cardRecord = {
        cardNumber,
        code,
        tier: "ESS",
        tierLabel: essInfo.label,
        segment,
        countryCode: countryRule.countryCode,
        countryName: countryRule.countryName,
        priceUsd: 0,
        currency: countryRule.currency,
        freeIssued: true,
        activated: false,
        status: "pending",
        subscriberName,
        email: normEmail || null,
        phone: contactCheck.phone || null,
        primaryChannel: contactCheck.primaryChannel,
        targetAddress: contactCheck.targetAddress,
        version: MODULE_VERSION,
        codeIssuedAt: new Date(nowMs).toISOString(),
        codeExpiresAt: nowMs + OTP_INITIAL_TTL_MS,
        codeExtensionsCount: 0,
        createdAt: new Date(nowMs).toISOString()
      };

      state.cards[cardNumber] = cardRecord;
      if (normEmail) state.freeClaimsByEmail[normEmail] = cardNumber;
      if (normPhone) state.freeClaimsByPhone[normPhone] = cardNumber;
      if (deviceId) state.freeClaimsByDevice[deviceId] = cardNumber;

      let dispatchInfo = null;
      if (sendAutoPbxWelcome) {
        try {
          dispatchInfo = await sendAutoPbxWelcome({
            cardNumber,
            code,
            subscriberName,
            segment,
            email: normEmail,
            phone: contactCheck.phone,
            primaryChannel: contactCheck.primaryChannel,
            targetAddress: contactCheck.targetAddress,
            eventType: "CODE_ISSUED"
          });
        } catch (_) {}
      }

      saveStateSafe();

      return reply(200, {
        ok: true,
        freeIssued: true,
        tier: "ESS",
        segment,
        country: countryRule,
        otpPolicy: buildOtpMeta(cardRecord, nowMs),
        dispatchInfo,
        message: "تم إصدار رقمك (8 أرقام) وكود التفعيل (4 أرقام) وصلاحية 5 دقائق مع تمديد تلقائي 5 دقائق إضافية.",
        card: {
          cardNumber,
          code,
          tier: "ESS",
          tierLabel: essInfo.label,
          segment,
          countryCode: countryRule.countryCode,
          countryName: countryRule.countryName,
          priceUsd: 0,
          currency: countryRule.currency,
          codeExpiresAt: cardRecord.codeExpiresAt
        }
      });
    } catch (err) {
      console.error("[CLIENT-API] request-number error:", err && err.stack ? err.stack : err);
      return reply(500, {
        ok: false,
        code: "REQUEST_NUMBER_FAILED",
        message: "تعذر معالجة طلب الرقم حالياً، يرجى المحاولة مرة أخرى."
      });
    }
  }

  if (pathname === "/api/session/activate" && method === "POST") {
    try {
      const cleanCard = normalizeCardNumber(body && body.cardNumber);
      const cleanCode = toAsciiDigits((body && body.code) || "").replace(/\D/g, "").trim().slice(0, 4);

      if (!cleanCard || !cleanCode) {
        return reply(400, { ok: false, code: "MISSING_CARD_OR_CODE", message: "يرجى إدخال الرقم (8 أرقام) وكود التفعيل (4 أرقام)." });
      }
      if (!CARD_NUMBER_REGEX.test(cleanCard) || !/^\d{4}$/.test(cleanCode)) {
        return reply(400, { ok: false, code: "INVALID_PROTOCOL_FORMAT", message: "رقم البطاقة يجب أن يكون 8 أرقام يبدأ بـ 88 وكود التفعيل 4 أرقام." });
      }

      ensureClientState();
      const card = state.cards[cleanCard];
      if (!card || !timingSafeCodeMatch(toAsciiDigits(card.code || ""), cleanCode)) {
        return reply(401, { ok: false, code: "INVALID_CARD_OR_CODE", message: "الرقم أو كود التفعيل غير صحيح." });
      }

      if (card.status === "revoked" || card.status === "suspended") {
        return reply(403, { ok: false, code: "CARD_INACTIVE", message: "هذا الرقم موقوف أو ملغى حالياً." });
      }

      ensureCardOtpWindow(card, Date.now());

      const contactCheck = safeValidateContact({ email: body && body.email, phone: body && body.phone });
      if (!contactCheck.ok) {
        return reply(400, { ok: false, code: contactCheck.code, message: contactCheck.message });
      }

      const resolvedName = String((body && body.subscriberName) || card.subscriberName || "").trim().slice(0, 120);
      const resolvedSegment = normalizeSegment((body && body.segment) || card.segment);

      card.activated = true;
      card.permanent = true;
      card.status = "active";
      card.activatedAt = card.activatedAt || new Date().toISOString();
      card.subscriberName = resolvedName;
      card.segment = resolvedSegment;
      card.email = contactCheck.email;
      card.phone = contactCheck.phone;
      card.primaryChannel = contactCheck.primaryChannel;
      card.targetAddress = contactCheck.targetAddress;
      state.cards[cleanCard] = card;

      const welcomeDispatch = sendAutoPbxWelcome
        ? await sendAutoPbxWelcome({
            cardNumber: cleanCard,
            subscriberName: resolvedName,
            segment: resolvedSegment,
            email: contactCheck.email,
            phone: contactCheck.phone,
            primaryChannel: contactCheck.primaryChannel,
            targetAddress: contactCheck.targetAddress
          })
        : null;

      const session = sessionService && typeof sessionService.createPermanentSession === "function"
        ? await sessionService.createPermanentSession({
            cardNumber: cleanCard,
            code: cleanCode,
            contactCheck,
            subscriberName: resolvedName,
            segment: resolvedSegment
          })
        : null;

      saveStateSafe();

      return reply(200, {
        ok: true,
        activated: true,
        permanent: true,
        hideOnboarding: true,
        message: "مبروك، تم تفعيل الخدمة بنجاح وتثبيتها بشكل دائم.",
        welcomeDispatch,
        session
      });
    } catch (err) {
      console.error("[CLIENT-API] session/activate error:", err && err.stack ? err.stack : err);
      return reply(500, { ok: false, code: "ACTIVATE_SESSION_FAILED", message: "تعذر إتمام التفعيل حالياً، يرجى المحاولة مرة أخرى." });
    }
  }

  if (pathname === "/api/session/status" && method === "GET") {
    const token = extractRequestToken(req, query, body);
    const cardNumber = normalizeCardNumber(readQueryParam(query, "cardNumber"));
    const session = await resolveActiveSession({ token, cardNumber, injectedHelper });

    if (!session || !session.activated) {
      return reply(200, { ok: true, activated: false, hideOnboarding: false, session: null });
    }
    if (hasCardMismatch(session, cardNumber)) {
      return reply(403, { ok: false, message: "رقم البطاقة لا يطابق الجلسة النشطة." });
    }

    return reply(200, {
      ok: true,
      activated: true,
      permanent: true,
      hideOnboarding: true,
      session: {
        token: session.token,
        cardNumber: session.cardNumber,
        subscriberName: session.subscriberName,
        segment: session.segment || "STANDARD",
        primaryChannel: session.primaryChannel,
        targetAddress: session.targetAddress,
        activated: true,
        permanent: true,
        hideOnboarding: true
      }
    });
  }

  if (pathname === "/api/client/workspace" && method === "GET") {
    const token = extractRequestToken(req, query, body);
    const cardNumber = normalizeCardNumber(readQueryParam(query, "cardNumber"));
    const folder = messageFolderService.normalizeFolder(readQueryParam(query, "folder"));
    const session = await resolveActiveSession({ token, cardNumber, injectedHelper });

    if (!session || !session.activated) return reply(401, { ok: false, message: "الحساب غير مفعّل بعد." });
    if (hasCardMismatch(session, cardNumber)) return reply(403, { ok: false, message: "رقم البطاقة لا يطابق الجلسة النشطة." });

    const activeCard = normalizeCardNumber(session.cardNumber || cardNumber);
    const allMessages = filterMessagesForSubscriber(Array.isArray(state.messages) ? state.messages : [], activeCard);
    const folderCounts = messageFolderService.countByFolder(allMessages);
    const messagesList = messageFolderService.listMessagesByFolder(allMessages, folder).slice(0, WORKSPACE_MESSAGES_LIMIT);

    return reply(200, {
      ok: true,
      version: MODULE_VERSION,
      session,
      radio: state.radio || {},
      marketAndWeather: state.marketAndWeather || {},
      folder,
      folders: messageFolderService.DEFAULT_FOLDERS,
      folderCounts,
      messages: messagesList
    });
  }

  if (pathname === "/api/client/messages" && method === "POST") {
    const messagingAllowed =
      state && state.protocolConfig && state.protocolConfig.messagingEnabled !== undefined
        ? Boolean(state.protocolConfig.messagingEnabled)
        : true;
    if (!messagingAllowed) {
      return reply(403, { ok: false, code: "MESSAGING_DISABLED_BY_ADMIN", message: "خدمة المراسلة موقوفة حالياً بقرار من الإدارة." });
    }

    const token = extractRequestToken(req, query, body);
    const cardNumber = normalizeCardNumber(body && body.cardNumber);
    const rawText = String((body && body.text) || "").trim();
    const cleanAudioData = sanitizeAudioData(body && body.audioData);
    const cleanAttachmentData = sanitizeAttachmentData(body && body.attachmentData);
    const fileName = sanitizeFileName(body && body.fileName);
    const mimeType = String((body && body.mimeType) || "").replace(/[^\w./+-]/g, "").slice(0, 100);
    const cleanAudioUrl = sanitizeAudioUrl(body && body.audioUrl);

    const session = await resolveActiveSession({ token, cardNumber, injectedHelper });
    if (!session || !session.activated) return reply(401, { ok: false, message: "غير مصرح بإرسال الرسائل قبل التفعيل." });
    if (hasCardMismatch(session, cardNumber)) return reply(403, { ok: false, message: "رقم البطاقة لا يطابق الجلسة النشطة." });
    if (cleanAudioData === null || cleanAttachmentData === null) return reply(400, { ok: false, message: "حجم الملف أو المقطع أكبر من الحد المسموح." });

    const hasAudio = Boolean(cleanAudioData || cleanAudioUrl);
    const hasAttachment = Boolean(cleanAttachmentData || fileName);
    const text = rawText || (hasAttachment ? `📎 ${fileName}` : "");
    if (!text && !hasAudio && !hasAttachment) return reply(400, { ok: false, message: "نص الرسالة أو مرفق أو مقطع صوتي مطلوب." });

    ensureClientState();

    const senderCard = normalizeCardNumber(session.cardNumber || cardNumber);
    const recipientCard = normalizeCardNumber((body && (body.recipientCardNumber || body.targetCardNumber || body.calleeCard)) || "");
    const requestedFolder = body && body.folder ? String(body.folder).trim().toLowerCase() : "";
    const direction = body && body.direction === "incoming"
      ? "incoming"
      : requestedFolder && requestedFolder !== "sent"
        ? "incoming"
        : "outgoing";
    const durationSec = Math.max(0, Math.min(3600, Number(toAsciiDigits((body && body.durationSec) || 0)) || 0));

    const msg = {
      id: "MSG-" + crypto.randomBytes(3).toString("hex").toUpperCase(),
      sender: session.subscriberName || (senderCard ? `بطاقة ${senderCard}` : "مشترك سند"),
      senderCardNumber: senderCard || "",
      recipientCardNumber: recipientCard || "",
      senderChannel: session.primaryChannel || "",
      type: hasAudio ? "voice" : hasAttachment ? "file" : "text",
      text: text.slice(0, 2000),
      audioData: cleanAudioData || "",
      audioUrl: cleanAudioUrl || "",
      attachmentData: cleanAttachmentData || "",
      fileName: fileName || "",
      mimeType: mimeType || "",
      durationSec,
      direction,
      sentBySubscriber: direction === "outgoing",
      starred: Boolean(body && body.starred) || requestedFolder === "starred",
      archived: Boolean(body && body.archived) || requestedFolder === "archive",
      isAlert: Boolean(body && body.isAlert) || requestedFolder === "alerts",
      folder: messageFolderService.normalizeFolder(requestedFolder || (direction === "outgoing" ? "sent" : "inbox")),
      createdAt: new Date().toISOString()
    };

    state.messages.push(msg);
    if (state.messages.length > MAX_STORED_MESSAGES) state.messages = state.messages.slice(-MAX_STORED_MESSAGES);
    saveStateSafe();

    const scopedMessages = filterMessagesForSubscriber(state.messages, senderCard);
    return reply(200, { ok: true, messageItem: msg, folderCounts: messageFolderService.countByFolder(scopedMessages) });
  }

  if (pathname === "/api/client/messages/folder" && method === "POST") {
    const token = extractRequestToken(req, query, body);
    const cardNumber = normalizeCardNumber(body && body.cardNumber);
    const messageId = String((body && body.messageId) || "").trim();
    const targetFolder = messageFolderService.normalizeFolder(body && body.folder);

    const session = await resolveActiveSession({ token, cardNumber, injectedHelper });
    if (!session || !session.activated) return reply(401, { ok: false, message: "غير مصرح بتعديل الرسائل قبل التفعيل." });
    if (hasCardMismatch(session, cardNumber)) return reply(403, { ok: false, message: "رقم البطاقة لا يطابق الجلسة النشطة." });
    if (!messageId) return reply(400, { ok: false, message: "معرف الرسالة مطلوب." });

    ensureClientState();
    const activeCard = normalizeCardNumber(session.cardNumber || cardNumber);
    const scopedMessages = filterMessagesForSubscriber(state.messages, activeCard);
    const msg = scopedMessages.find((m) => m && m.id === messageId);
    if (!msg) return reply(404, { ok: false, message: "الرسالة غير موجودة." });

    msg.folder = targetFolder;
    msg.archived = targetFolder === "archive";
    msg.starred = targetFolder === "starred";
    msg.isAlert = targetFolder === "alerts";
    msg.updatedAt = new Date().toISOString();
    saveStateSafe();

    return reply(200, { ok: true, messageItem: msg, folderCounts: messageFolderService.countByFolder(scopedMessages) });
  }

  return false;
}

module.exports = { handleClientApi, MODULE_VERSION };
