"use strict";

const path = require("path");
const fs = require("fs");
const http = require("http");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 10000);
const APP_BUILD_VERSION = process.env.APP_BUILD_VERSION || "sanad-v180-unified";
const DATA_DIR = process.env.SANAD_DATA_DIR || path.join(__dirname, "data");
const STORE_FILE = path.join(DATA_DIR, "sanad_store.json");

const SUPPORT_LINE = String(process.env.SANAD_SUPPORT_LINE || "88885059");
const ADMIN_LINE = String(process.env.SANAD_ADMIN_LINE || "88888888");
const ADMIN_ACCESS_KEY = String(process.env.SANAD_ADMIN_KEY || process.env.SANAD_ADMIN_TOKEN || process.env.SANAD_ADMIN_PIN || "8888");
const API_TOKEN = String(process.env.SANAD_API_TOKEN || "");
const STRICT_VERIFICATION = String(process.env.SANAD_STRICT_VERIFICATION || "false").toLowerCase() === "true";

const RADIO_STREAMS = Object.freeze({
  quran: process.env.SANAD_RADIO_QURAN_URL || "https://stream.radiojar.com/8s5u5tpdtwzuv",
  sanad: process.env.SANAD_RADIO_SANAD_URL || "https://stream.radiojar.com/8s5u5tpdtwzuv"
});

fs.mkdirSync(DATA_DIR, { recursive: true });

const defaultStore = () => ({
  messages: [],
  presence: {},
  redeemedVouchers: [],
  treasurySettlements: [],
  auditLogs: [],
  sessions: {}
});

let store = defaultStore();
try {
  if (fs.existsSync(STORE_FILE)) {
    const parsed = JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
    store = { ...defaultStore(), ...(parsed && typeof parsed === "object" ? parsed : {}) };
  }
} catch (_) {
  store = defaultStore();
}

const redeemedVouchersSet = new Set(Array.isArray(store.redeemedVouchers) ? store.redeemedVouchers : []);
const clientsByPeer = new Map(); // peerId -> Set<ws>
const rateBuckets = new Map();

function persistStore() {
  try {
    store.redeemedVouchers = Array.from(redeemedVouchersSet);
    const tmp = `${STORE_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, STORE_FILE);
  } catch (err) {
    console.error("persistStore error:", err.message);
  }
}

function normalizePeerId(raw) {
  return String(raw || "").trim().replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32);
}

function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (!ba.length || ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function issueSessionToken(peerId, level = "otp") {
  const token = crypto.randomBytes(24).toString("hex");
  store.sessions[token] = { id: peerId, level, createdAt: Date.now() };
  persistStore();
  return token;
}

function resolveActor(req) {
  const auth = String(req.headers.authorization || "");
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const hdrId = normalizePeerId(req.headers["x-sanad-num"] || req.headers["x-sanad-id"] || "");

  if (bearer && store.sessions[bearer]) {
    return { ok: true, id: store.sessions[bearer].id, level: store.sessions[bearer].level };
  }
  if (API_TOKEN && bearer && timingSafeEqualStr(bearer, API_TOKEN)) {
    return { ok: true, id: hdrId || ADMIN_LINE, level: "kyc_admin" };
  }
  if (!STRICT_VERIFICATION && hdrId) {
    return { ok: true, id: hdrId, level: "otp" };
  }
  return { ok: false, id: hdrId || "", level: "guest" };
}

function requireVerifiedClient(opts = {}) {
  const minLevel = opts.minLevel || "otp";
  return (req, res, next) => {
    const actor = resolveActor(req);
    if (!actor.ok) {
      return res.status(401).json({ ok: false, error: "mandatory_verification_required" });
    }
    if (minLevel === "kyc_admin" && actor.level !== "kyc_admin") {
      return res.status(403).json({ ok: false, error: "admin_required" });
    }
    req.verifiedActor = actor;
    next();
  };
}

function rateLimit({ windowMs = 60_000, max = 60, keyPrefix = "rl" }) {
  return (req, res, next) => {
    const ip = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "ip").split(",")[0].trim();
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const b = rateBuckets.get(key);
    if (!b || now - b.start > windowMs) {
      rateBuckets.set(key, { start: now, count: 1 });
      return next();
    }
    b.count += 1;
    if (b.count > max) return res.status(429).json({ ok: false, error: "rate_limited" });
    next();
  };
}

function markPeerActivity(peerId) {
  const id = normalizePeerId(peerId);
  if (!id) return;
  store.presence[id] = { online: true, lastSeen: Date.now() };
}

function logAdminAction(action, meta) {
  store.auditLogs.unshift({ action, meta, at: Date.now() });
  if (store.auditLogs.length > 500) store.auditLogs.length = 500;
  persistStore();
}

function sendWs(ws, payload) {
  if (ws && ws.readyState === 1) {
    try { ws.send(JSON.stringify(payload)); } catch (_) {}
  }
}

function broadcastToPeer(peerId, payload) {
  const id = normalizePeerId(peerId);
  const set = clientsByPeer.get(id);
  if (!set) return;
  for (const ws of set) sendWs(ws, payload);
}

function storeAndDeliverMessage(rawMsg, senderWs = null) {
  const from = normalizePeerId(rawMsg?.from) || SUPPORT_LINE;
  const to = normalizePeerId(rawMsg?.to) || SUPPORT_LINE;
  const text = String(rawMsg?.text || "").trim();
  if (!text && !rawMsg?.mediaUrl && !rawMsg?.audioUrl) {
    return { error: "empty_message" };
  }

  const msg = {
    id: String(rawMsg?.id || `m_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`),
    from,
    to,
    text: text.slice(0, 8000),
    time: String(rawMsg?.time || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })),
    status: "SENT",
    meta: String(rawMsg?.meta || "E2EE").slice(0, 64),
    kind: rawMsg?.kind || "text",
    mediaUrl: rawMsg?.mediaUrl || "",
    audioUrl: rawMsg?.audioUrl || "",
    replyTo: rawMsg?.replyTo || null,
    expiresAt: Number(rawMsg?.expiresAt || 0),
    createdAt: Date.now()
  };

  if (!store.messages.some((m) => m.id === msg.id)) {
    store.messages.push(msg);
    if (store.messages.length > 2000) store.messages = store.messages.slice(-2000);
    persistStore();
  }

  markPeerActivity(from);
  broadcastToPeer(to, { type: "new_message", message: msg });
  if (to !== from) broadcastToPeer(from, { type: "new_message", message: msg });
  if (senderWs) sendWs(senderWs, { type: "ack", id: msg.id, status: "SENT" });

  return { ok: true, id: msg.id, message: msg };
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "15mb" }));

// تقديم الملفات الثابتة (index.html, manifest, icons)
const publicDir = fs.existsSync(path.join(__dirname, "public"))
  ? path.join(__dirname, "public")
  : path.join(__dirname, "..");
app.use(express.static(publicDir));

// Health
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    version: APP_BUILD_VERSION,
    ts: Date.now(),
    strictVerification: STRICT_VERIFICATION,
    connectedPeers: clientsByPeer.size
  });
});

// Sync (متوافق مع الواجهة الجديدة)
app.post("/api/sync", (req, res) => {
  const from = normalizePeerId(req.body?.from || req.headers["x-sanad-num"] || "");
  if (from) markPeerActivity(from);
  res.json({ ok: true, ts: Date.now(), version: APP_BUILD_VERSION });
});

app.post("/api/sync/force", (req, res) => {
  const since = Number(req.body?.since || 0);
  const items = store.messages.filter((m) => Number(m.createdAt || 0) >= since).slice(-200);
  res.json({ ok: true, ts: Date.now(), messages: items });
});

// Messages (متوافق مع الواجهة الجديدة + المسارات القديمة)
app.get("/api/messages", (req, res) => {
  const peer = normalizePeerId(req.query?.peer || "");
  const since = Number(req.query?.since || 0);
  const list = store.messages.filter((m) => {
    if (since && Number(m.createdAt || 0) < since) return false;
    if (!peer) return true;
    return m.from === peer || m.to === peer;
  }).slice(-200);
  res.json({ ok: true, messages: list });
});

app.post("/api/messages", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const raw = req.body?.message || req.body || {};
  const out = storeAndDeliverMessage({ ...raw, from: req.verifiedActor.id || raw.from }, null);
  if (out.error) return res.status(400).json({ ok: false, error: out.error });
  res.json(out);
});

app.post("/api/messages/send", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const raw = req.body?.message || req.body || {};
  const out = storeAndDeliverMessage({ ...raw, from: req.verifiedActor.id || raw.from }, null);
  if (out.error) return res.status(400).json({ ok: false, error: out.error });
  res.json(out);
});

app.post("/api/messages/sync", (req, res) => {
  const since = Number(req.body?.since || 0);
  const list = store.messages.filter((m) => Number(m.createdAt || 0) >= since).slice(-200);
  res.json({ ok: true, messages: list });
});

// Call signaling via HTTP fallback
app.post("/api/calls/signal", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const signal = req.body?.signal || req.body || {};
  const to = normalizePeerId(signal.to);
  if (!to) return res.status(400).json({ ok: false, error: "target_required" });
  broadcastToPeer(to, { type: "call_signal", signal: { ...signal, from: req.verifiedActor.id || signal.from } });
  res.json({ ok: true });
});

// Admin verify
app.post("/api/admin/verify", rateLimit({ windowMs: 60_000, max: 20, keyPrefix: "adm_verify" }), (req, res) => {
  const pin = String(req.body?.pin || "").trim();
  const valid = Boolean(ADMIN_ACCESS_KEY && pin && timingSafeEqualStr(pin, ADMIN_ACCESS_KEY));
  if (!valid) return res.status(401).json({ ok: false, valid: false, error: "unauthorized" });
  const sub = normalizePeerId(req.body?.subscriberNum || SUPPORT_LINE) || SUPPORT_LINE;
  const adminToken = issueSessionToken(sub, "kyc_admin");
  logAdminAction("admin_verify", { subscriberNum: sub });
  res.json({ ok: true, valid: true, adminToken });
});

// Vouchers redeem
app.post("/api/vouchers/redeem", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const code = String(req.body?.code || "").trim().toUpperCase();
  if (!code) return res.status(400).json({ ok: false, error: "code_required" });
  if (redeemedVouchersSet.has(code)) {
    return res.status(409).json({ ok: false, error: "voucher_already_redeemed" });
  }
  redeemedVouchersSet.add(code);
  logAdminAction("voucher_redeem", { code, by: req.verifiedActor.id, type: req.body?.type || "VOUCHER" });
  persistStore();
  res.json({ ok: true, code, redeemedAt: Date.now() });
});

// Treasury settle
app.post("/api/treasury/settle", requireVerifiedClient({ minLevel: "otp" }), (req, res) => {
  const entry = req.body?.entry || {};
  const record = {
    id: entry.id || `TX-${Date.now()}`,
    item: String(entry.item || ""),
    amountUsd: Number(entry.amountUsd || 0),
    mode: String(entry.mode || "SETTLE"),
    by: req.verifiedActor.id,
    settledAt: Date.now()
  };
  store.treasurySettlements.unshift(record);
  if (store.treasurySettlements.length > 1000) store.treasurySettlements.length = 1000;
  persistStore();
  res.json({ ok: true, settlement: record });
});

// Radio proxy / redirect streams
app.get("/api/radio/stream/:station", (req, res) => {
  const st = String(req.params.station || "quran").toLowerCase();
  const target = RADIO_STREAMS[st] || RADIO_STREAMS.quran;
  res.redirect(302, target);
});

// Fallback SPA
app.get("*", (req, res) => {
  const indexPath = path.join(publicDir, "index.html");
  if (fs.existsSync(indexPath)) return res.sendFile(indexPath);
  res.status(404).json({ ok: false, error: "not_found" });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws, req) => {
  let registeredId = "";
  try {
    const u = new URL(req.url || "/ws", `http://${req.headers.host || "localhost"}`);
    const qNum = normalizePeerId(u.searchParams.get("num") || u.searchParams.get("sanadId") || "");
    const qTok = String(u.searchParams.get("token") || "").trim();
    if (qTok && store.sessions[qTok]) {
      registeredId = store.sessions[qTok].id;
    } else if (!STRICT_VERIFICATION && qNum) {
      registeredId = qNum;
    }
  } catch (_) {}

  if (registeredId) {
    if (!clientsByPeer.has(registeredId)) clientsByPeer.set(registeredId, new Set());
    clientsByPeer.get(registeredId).add(ws);
    markPeerActivity(registeredId);
  }

  ws.on("message", (raw) => {
    let pkt = null;
    try { pkt = JSON.parse(String(raw || "{}")); } catch (_) { return; }
    if (!pkt || typeof pkt !== "object") return;

    if (pkt.type === "register_sanad") {
      const tok = String(pkt.sessionToken || "").trim();
      const requestedId = normalizePeerId(pkt.sanadId || pkt.num || "");
      let verifiedId = "";
      if (tok && store.sessions[tok]) verifiedId = store.sessions[tok].id;
      else if (!STRICT_VERIFICATION && requestedId) verifiedId = requestedId;

      if (!verifiedId) {
        return sendWs(ws, { type: "error", error: "mandatory_verification_required" });
      }

      if (registeredId && clientsByPeer.has(registeredId)) {
        clientsByPeer.get(registeredId).delete(ws);
      }
      registeredId = verifiedId;
      if (!clientsByPeer.has(registeredId)) clientsByPeer.set(registeredId, new Set());
      clientsByPeer.get(registeredId).add(ws);
      markPeerActivity(registeredId);
      return sendWs(ws, { type: "registered", sanadId: registeredId, ts: Date.now() });
    }

    if (pkt.type === "message" || pkt.type === "new_message") {
      const msg = pkt.message || pkt;
      const from = registeredId || normalizePeerId(msg.from);
      if (STRICT_VERIFICATION && !registeredId) {
        return sendWs(ws, { type: "error", error: "mandatory_verification_required" });
      }
      storeAndDeliverMessage({ ...msg, from }, ws);
      return;
    }

    if (pkt.type === "delete_message") {
      const delId = String(pkt.msgId || pkt.id || "").trim();
      if (!delId) return;
      const targetMsg = store.messages.find((m) => m.id === delId);
      store.messages = store.messages.filter((m) => m.id !== delId);
      persistStore();
      if (targetMsg) {
        broadcastToPeer(targetMsg.to, { type: "delete_message", msgId: delId });
        broadcastToPeer(targetMsg.from, { type: "delete_message", msgId: delId });
      }
      return;
    }

    if (pkt.type === "call_signal" && pkt.signal) {
      const sig = pkt.signal;
      const to = normalizePeerId(sig.to);
      if (to) {
        broadcastToPeer(to, { type: "call_signal", signal: { ...sig, from: registeredId || sig.from } });
      }
    }
  });

  ws.on("close", () => {
    if (registeredId && clientsByPeer.has(registeredId)) {
      clientsByPeer.get(registeredId).delete(ws);
      if (clientsByPeer.get(registeredId).size === 0) {
        clientsByPeer.delete(registeredId);
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`SANAD server listening on :${PORT} (${APP_BUILD_VERSION})`);
});
