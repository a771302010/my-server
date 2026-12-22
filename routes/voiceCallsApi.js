// File: routes/voiceCallsApi.js
"use strict";

const path = require("path");

const MODULE_VERSION = "20.4.0-sanad";
const DEFAULT_CALLS_LIMIT = 50;
const MAX_CALLS_LIMIT = 200;
const SIGNAL_TTL_MS = 180_000;
const MAX_SIGNALS_PER_KEY = 100;
const SESSION_LOOKUP_TIMEOUT_MS = 2500;
const SUPPORT_LINE = "88885059";
const LEGACY_SUPPORT_LINES = new Set(["88888888", "88885050"]);
const CARD_NUMBER_REGEX = /^88\d{6}$/;
const ROOM_OR_GROUP_REGEX = /^(grp-|chn-|ROOM-)[A-Za-z0-9_-]{1,28}$/;
const ALLOWED_CALL_STATUSES = new Set([
  "ringing",
  "ringing_confirmed",
  "connected",
  "answered",
  "missed",
  "rejected",
  "ended",
  "busy",
  "failed"
]);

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
  state: { calls: [], sessions: {}, callSignals: {}, protocolConfig: { callingEnabled: true } },
  saveState: null
};

const sessionService = safeRequire([
  "../services/sessionService",
  path.join(__dirname, "..", "services", "sessionService.js"),
  path.join(process.cwd(), "services", "sessionService.js")
]);

function loadVoiceCallService() {
  const candidates = [
    "../services/voiceCallsService",
    "../services/voiceCallService",
    path.join(__dirname, "..", "services", "voiceCallsService.js"),
    path.join(__dirname, "..", "services", "voiceCallService.js"),
    "../../services/voiceCallsService",
    "../../services/voiceCallService",
    path.join(process.cwd(), "services", "voiceCallsService.js"),
    path.join(process.cwd(), "services", "voiceCallService.js")
  ];

  const loaded = safeRequire(candidates);
  if (loaded && typeof loaded.startVoiceCall === "function") {
    return loaded;
  }
  return null;
}

const voiceCallService = loadVoiceCallService();
const state = storeMod.state || {};
if (!state.callSignals || typeof state.callSignals !== "object") {
  state.callSignals = {};
}
const saveState = storeMod.saveState;

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? "" : value)
    .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1776));
}

function persistStateSafe() {
  if (typeof saveState !== "function") return;
  try {
    saveState();
  } catch (_) {}
}

function pickParam(source, key) {
  if (!source) return "";
  if (typeof source.get === "function") {
    return String(source.get(key) || "").trim();
  }
  return String(source[key] || "").trim();
}

function extractToken(source, headers) {
  const direct = pickParam(source, "token");
  if (direct) return direct;
  const h = headers || {};
  const customToken = h["x-sanad-token"] || h["X-Sanad-Token"];
  if (typeof customToken === "string" && customToken.trim()) {
    return customToken.trim();
  }
  const auth = h.authorization || h.Authorization;
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return "";
}

function normalizeCard(card) {
  const digits = toAsciiDigits(card).replace(/\D/g, "").trim().slice(0, 16);
  if (!digits) return "";
  if (digits === SUPPORT_LINE || LEGACY_SUPPORT_LINES.has(digits)) return SUPPORT_LINE;
  return digits.slice(0, 8);
}

function normalizeSignalKey(rawTarget) {
  const trimmed = String(rawTarget || "").trim();
  if (!trimmed) return "";
  if (ROOM_OR_GROUP_REGEX.test(trimmed)) return trimmed;
  return normalizeCard(trimmed) || trimmed;
}

function isValidSanadCard(cardNumber) {
  const norm = normalizeCard(cardNumber);
  return CARD_NUMBER_REGEX.test(norm) || norm === SUPPORT_LINE;
}

function isValidRoomOrGroup(target) {
  return ROOM_OR_GROUP_REGEX.test(String(target || "").trim());
}

function resolveActorCard(session, rawCard) {
  const sessionCard = normalizeCard(session && session.cardNumber);
  const requestedCard = normalizeCard(rawCard);
  return sessionCard || requestedCard;
}

function hasCardMismatch(session, rawCard) {
  const sessionCard = normalizeCard(session && session.cardNumber);
  const requestedCard = normalizeCard(rawCard);
  return Boolean(sessionCard && requestedCard && sessionCard !== requestedCard);
}

function parseLimit(rawLimit) {
  const num = Number(toAsciiDigits(rawLimit));
  if (!Number.isFinite(num) || num <= 0) return DEFAULT_CALLS_LIMIT;
  return Math.min(MAX_CALLS_LIMIT, Math.max(1, Math.floor(num)));
}

function parseDurationSec(rawDuration) {
  const num = Number(toAsciiDigits(rawDuration));
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(86400, Math.round(num));
}

function normalizeCallType(rawType) {
  const t = String(rawType || "voice").trim().toLowerCase();
  if (t === "audio" || t === "voice") return "voice";
  if (t === "video") return "video";
  if (t === "conference" || t === "group") return "conference";
  return "voice";
}

function normalizeCallStatus(rawStatus, fallback = "ended") {
  const s = String(rawStatus || "").trim().toLowerCase();
  if (s === "accept" || s === "accepted") return "connected";
  if (s === "hangup" || s === "cancel" || s === "cancelled") return "ended";
  if (ALLOWED_CALL_STATUSES.has(s)) return s;
  return fallback;
}

function normalizeSignalAction(rawAction) {
  const a = String(rawAction || "candidate").trim().toLowerCase();
  if (a === "ice") return "candidate";
  if (a === "hold_on") return "hold";
  if (a === "hold_off") return "unhold";
  if (a === "mute_on") return "mute";
  if (a === "mute_off") return "unmute";
  return a || "candidate";
}

function pruneExpiredSignals(list, now = Date.now()) {
  if (!Array.isArray(list)) return [];
  return list.filter((item) => item && now - Number(item.ts || 0) <= SIGNAL_TTL_MS);
}

function pruneAllCallSignals(now = Date.now()) {
  if (!state.callSignals || typeof state.callSignals !== "object") return;
  for (const key of Object.keys(state.callSignals)) {
    const pruned = pruneExpiredSignals(state.callSignals[key], now);
    if (pruned.length === 0) {
      delete state.callSignals[key];
    } else {
      state.callSignals[key] = pruned.slice(-MAX_SIGNALS_PER_KEY);
    }
  }
}

function withTimeout(promiseOrValue, timeoutMs = SESSION_LOOKUP_TIMEOUT_MS) {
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
      .then(() => (typeof promiseOrValue === "function" ? promiseOrValue() : promiseOrValue))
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

async function resolveSession({ token, cardNumber, injectedHelper }) {
  const cleanToken = String(token || "").trim();
  const cleanCard = normalizeCard(cardNumber);
  if (!cleanToken && !cleanCard) return null;

  const lookupObj = { token: cleanToken, cardNumber: cleanCard };

  if (injectedHelper && typeof injectedHelper.resolveSession === "function") {
    const attempts = [
      () => injectedHelper.resolveSession(sessionService, lookupObj),
      () => (cleanToken ? injectedHelper.resolveSession(sessionService, cleanToken) : null),
      () => (cleanCard ? injectedHelper.resolveSession(sessionService, cleanCard) : null),
      () => (state && state.sessions ? injectedHelper.resolveSession(state.sessions, lookupObj) : null)
    ];
    for (const run of attempts) {
      const res = await withTimeout(run);
      if (res) return res;
    }
  }

  if (sessionService && typeof sessionService.resolveSession === "function") {
    const resolved = await withTimeout(() => sessionService.resolveSession(lookupObj));
    if (resolved) return resolved;
  }

  if (sessionService && typeof sessionService.findSession === "function") {
    return withTimeout(() => sessionService.findSession(lookupObj));
  }

  return null;
}

async function authorizeCallRequest({ source, headers, injectedHelper, unactivatedMessage }) {
  const token = extractToken(source, headers);
  const cardNumber = pickParam(source, "cardNumber") || pickParam(source, "sanadId");
  const session = await resolveSession({ token, cardNumber, injectedHelper });

  if (!session || !session.activated) {
    return { ok: false, status: 401, payload: { ok: false, message: unactivatedMessage } };
  }

  if (hasCardMismatch(session, cardNumber)) {
    return {
      ok: false,
      status: 403,
      payload: { ok: false, message: "رقم البطاقة لا يطابق الجلسة النشطة." }
    };
  }

  const actorCard = resolveActorCard(session, cardNumber);
  return { ok: true, session, actorCard };
}

function enqueueCallSignal(targetCard, signal) {
  const key = normalizeSignalKey(targetCard);
  if (!key) return;
  const now = Date.now();
  pruneAllCallSignals(now);
  const existing = pruneExpiredSignals(state.callSignals[key], now);
  existing.push({
    ...signal,
    ts: now
  });
  state.callSignals[key] = existing.slice(-MAX_SIGNALS_PER_KEY);
}

function dequeueCallSignals(targetCard, now = Date.now()) {
  const key = normalizeSignalKey(targetCard);
  if (!key) return [];
  pruneAllCallSignals(now);
  const current = pruneExpiredSignals(state.callSignals[key], now);
  delete state.callSignals[key];
  return current;
}

function buildTurnCapabilitySummary(headers) {
  const rawUrls = String(process.env.SANAD_TURN_URLS || process.env.TURN_URLS || "").trim();
  const urls = rawUrls
    ? rawUrls
        .split(",")
        .map((u) => u.trim())
        .filter(Boolean)
    : [];
  const hasTurn = urls.some((u) => /^turns?:/i.test(u));
  const hasCreds = Boolean(
    String(process.env.SANAD_TURN_USERNAME || process.env.TURN_USERNAME || "").trim() &&
      String(process.env.SANAD_TURN_CREDENTIAL || process.env.TURN_CREDENTIAL || "").trim()
  );
  const netHeader = String((headers && (headers["x-sanad-network"] || headers["X-Sanad-Network"])) || "auto")
    .trim()
    .toLowerCase();
  return {
    turnConfigured: hasTurn && hasCreds,
    urlsCount: urls.length,
    hasStunFallback: true,
    networkProfile: netHeader || "auto"
  };
}

async function handleVoiceCallsApi({
  pathname,
  method,
  query,
  body,
  headers,
  sendJson,
  safeSessionHelper: injectedHelper
}) {
  if (!pathname || !pathname.startsWith("/api/client/calls")) {
    return false;
  }

  let responded = false;
  const reply = (status, payload) => {
    if (responded || typeof sendJson !== "function") return;
    responded = true;
    return sendJson(status, payload);
  };

  try {
    if (pathname === "/api/client/calls/ice-config" && method === "GET") {
      const auth = await authorizeCallRequest({
        source: query,
        headers,
        injectedHelper,
        unactivatedMessage: "الحساب غير مفعّل بعد."
      });
      if (!auth.ok) return reply(auth.status, auth.payload);
      const summary = buildTurnCapabilitySummary(headers);
      return reply(200, {
        ok: true,
        version: MODULE_VERSION,
        serverTime: Date.now(),
        ...summary
      });
    }

    if (pathname === "/api/client/calls/signal" && method === "POST") {
      const auth = await authorizeCallRequest({
        source: body,
        headers,
        injectedHelper,
        unactivatedMessage: "غير مصرح بإرسال إشارة المكالمة قبل التفعيل."
      });
      if (!auth.ok) return reply(auth.status, auth.payload);

      const rawTarget =
        (body && (body.to || body.calleeCard || body.peerId || body.target)) || "";
      const target = normalizeSignalKey(rawTarget);
      if (!target) {
        return reply(400, { ok: false, message: "هدف الإشارة مطلوب." });
      }

      const action = normalizeSignalAction(body && body.action);
      const callKind =
        String((body && (body.callKind || body.callType)) || "audio").toLowerCase() === "video"
          ? "video"
          : "audio";
      const callId = String((body && body.callId) || "").trim();

      enqueueCallSignal(target, {
        callId,
        from: auth.actorCard,
        to: target,
        action,
        callKind,
        sdp: (body && body.sdp) || null,
        candidate: (body && (body.candidate || body.ice)) || null
      });

      if (
        action === "offer" ||
        action === "answer" ||
        action === "accept" ||
        action === "end" ||
        action === "reject" ||
        action === "ringing_ack" ||
        action === "timeout" ||
        action === "group_join"
      ) {
        persistStateSafe();
      }

      return reply(200, {
        ok: true,
        queued: true,
        action,
        callId,
        serverTime: Date.now(),
        version: MODULE_VERSION
      });
    }

    if (pathname === "/api/client/calls/signals" && method === "GET") {
      const auth = await authorizeCallRequest({
        source: query,
        headers,
        injectedHelper,
        unactivatedMessage: "الحساب غير مفعّل بعد."
      });
      if (!auth.ok) return reply(auth.status, auth.payload);

      const now = Date.now();
      const current = dequeueCallSignals(auth.actorCard, now);
      return reply(200, {
        ok: true,
        signals: current,
        serverTime: now,
        version: MODULE_VERSION
      });
    }

    if (!voiceCallService) {
      return reply(503, {
        ok: false,
        code: "VOICE_CALL_SERVICE_UNAVAILABLE",
        message: "خدمة المكالمات الصوتية غير متاحة حالياً."
      });
    }

    if (pathname === "/api/client/calls" && method === "GET") {
      const auth = await authorizeCallRequest({
        source: query,
        headers,
        injectedHelper,
        unactivatedMessage: "الحساب غير مفعّل بعد."
      });
      if (!auth.ok) return reply(auth.status, auth.payload);

      const limit = parseLimit(pickParam(query, "limit"));
      const listFn =
        typeof voiceCallService.listVoiceCallsForCard === "function"
          ? voiceCallService.listVoiceCallsForCard.bind(voiceCallService)
          : () => [];

      const calls = await listFn(state, auth.actorCard, limit);

      return reply(200, {
        ok: true,
        version: MODULE_VERSION,
        calls: Array.isArray(calls) ? calls : []
      });
    }

    if (pathname === "/api/client/calls/start" && method === "POST") {
      const callingAllowed =
        state && state.protocolConfig && state.protocolConfig.callingEnabled !== undefined
          ? Boolean(state.protocolConfig.callingEnabled)
          : true;

      if (!callingAllowed) {
        return reply(403, {
          ok: false,
          code: "CALLING_DISABLED_BY_ADMIN",
          message: "خدمة المكالمات موقوفة حالياً بقرار من الإدارة."
        });
      }

      const auth = await authorizeCallRequest({
        source: body,
        headers,
        injectedHelper,
        unactivatedMessage: "غير مصرح ببدء مكالمة قبل التفعيل."
      });
      if (!auth.ok) return reply(auth.status, auth.payload);

      const callerCard = auth.actorCard;
      if (!isValidSanadCard(callerCard)) {
        return reply(400, {
          ok: false,
          message: "رقم بطاقة المتصل يجب أن يكون من 8 أرقام ويبدأ بـ 88."
        });
      }

      const calleeTarget = String((body && body.calleeTarget) || "").trim();
      const rawCalleeCard = normalizeCard((body && body.calleeCard) || calleeTarget);
      const calleeCard = isValidSanadCard(rawCalleeCard) ? rawCalleeCard : "";
      const channel = String((body && body.channel) || "").trim();

      if (calleeCard && calleeCard === callerCard) {
        return reply(400, {
          ok: false,
          message: "لا يمكن بدء مكالمة مع نفس بطاقة المتصل."
        });
      }

      if (!calleeCard && !calleeTarget && !channel && !isValidRoomOrGroup(calleeTarget)) {
        return reply(400, {
          ok: false,
          message: "يجب تحديد رقم بطاقة المستلم أو هدف المكالمة."
        });
      }

      const callType = normalizeCallType(body && (body.callType || body.mediaType || body.mode));

      const result = await voiceCallService.startVoiceCall(state, {
        callerCard,
        callerName: (auth.session && auth.session.subscriberName) || "",
        calleeCard,
        calleeTarget,
        channel,
        callType
      });

      if (!result || !result.ok) {
        return reply(400, result || { ok: false, message: "تعذر بدء المكالمة." });
      }

      if (result.call && !result.call.callType) {
        result.call.callType = callType;
      }

      persistStateSafe();
      return reply(200, {
        ok: true,
        version: MODULE_VERSION,
        call: result.call
      });
    }

    if (
      pathname === "/api/client/calls/status" ||
      pathname === "/api/client/calls/end" ||
      pathname === "/api/client/calls/reject"
    ) {
      if (method !== "POST") {
        return reply(405, { ok: false, message: "الطريقة غير مسموحة لهذا المسار." });
      }

      const auth = await authorizeCallRequest({
        source: body,
        headers,
        injectedHelper,
        unactivatedMessage: "غير مصرح بتحديث حالة المكالمة قبل التفعيل."
      });
      if (!auth.ok) return reply(auth.status, auth.payload);

      const callId = String((body && body.callId) || "").trim();
      if (!callId) {
        return reply(400, { ok: false, message: "معرّف المكالمة مطلوب." });
      }

      if (typeof voiceCallService.updateVoiceCallStatus !== "function") {
        return reply(501, { ok: false, message: "خدمة تحديث حالة المكالمة غير متاحة." });
      }

      const forcedStatus =
        pathname === "/api/client/calls/end"
          ? "ended"
          : pathname === "/api/client/calls/reject"
          ? "rejected"
          : normalizeCallStatus(body && body.status, "ended");

      const result = await voiceCallService.updateVoiceCallStatus(state, {
        callId,
        status: forcedStatus,
        durationSec: parseDurationSec(body && body.durationSec),
        actorCard: auth.actorCard
      });

      if (!result || !result.ok) {
        return reply(400, result || { ok: false, message: "تعذر تحديث حالة المكالمة." });
      }

      persistStateSafe();
      return reply(200, {
        ok: true,
        version: MODULE_VERSION,
        call: result.call
      });
    }

    return reply(404, { ok: false, message: "مسار المكالمات غير موجود." });
  } catch (err) {
    console.error("[VOICE-CALLS-API] Error:", err && err.stack ? err.stack : err);
    return reply(500, { ok: false, message: "حدث خطأ داخلي في خدمة المكالمات." });
  }
}

module.exports = { handleVoiceCallsApi, MODULE_VERSION };
