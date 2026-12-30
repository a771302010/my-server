"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 10000);
const ADMIN_PIN = String(process.env.ADMIN_PIN || "8888");
const AUTH_TOKEN = String(process.env.SANAD_AUTH_TOKEN || "");
const DATA_FILE = path.join(__dirname, "sanad-server-store.json");

const app = express();
app.use(cors());
app.use(express.json({ limit: "15mb" }));

// مخزن خفيف قابل للترقية إلى قاعدة بيانات
const store = {
  messages: [],
  treasury: [],
  syncEvents: [],
  redeemedVouchers: {}
};

const VOUCHER_RULES = {
  "SND-VIP-10": { type: "TIER_VIP", priceUsd: 10, label: "ترقية فئة سيادية" },
  "SND-MID-5": { type: "TIER_MID", priceUsd: 5, label: "ترقية فئة أعمال" },
  "SND-VAULT-9": { type: "CLOUD_VAULT", priceUsd: 9, label: "خزنة السيرفر المدفوعة" },
  "SND-VERIFY-15": { type: "VERIFY_BIZ", priceUsd: 15, label: "توثيق منشأة تجارية" },
  "SND-ROOM-6": { type: "ROOM_CREDIT", priceUsd: 6, label: "غرفة مغلقة إضافية" }
};

function loadStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (raw && typeof raw === "object") {
      if (Array.isArray(raw.messages)) store.messages = raw.messages.slice(-2000);
      if (Array.isArray(raw.treasury)) store.treasury = raw.treasury.slice(-2000);
      if (Array.isArray(raw.syncEvents)) store.syncEvents = raw.syncEvents.slice(-2000);
      if (raw.redeemedVouchers && typeof raw.redeemedVouchers === "object") {
        store.redeemedVouchers = raw.redeemedVouchers;
      }
    }
  } catch (_) {}
}

function saveStore() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), "utf8");
  } catch (_) {}
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ""), "utf8");
  const bb = Buffer.from(String(b || ""), "utf8");
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function optionalAuth(req, res, next) {
  if (!AUTH_TOKEN) return next();
  const hdr = String(req.headers.authorization || "");
  const token = hdr.startsWith("Bearer ") ? hdr.slice(7).trim() : "";
  if (!safeEqual(token, AUTH_TOKEN)) {
    return res.status(401).json({ ok: false, error: "UNAUTHORIZED" });
  }
  return next();
}

loadStore();

// فحص صحة الخادم
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "sanad-gateway",
    status: "online",
    timestamp: new Date().toISOString()
  });
});

// التحقق الإداري من جهة الخادم
app.post("/api/admin/verify", optionalAuth, (req, res) => {
  const pin = String(req.body?.pin || "").trim();
  const subscriberNum = String(req.body?.subscriberNum || "").trim();
  const valid = safeEqual(pin, ADMIN_PIN);
  res.json({
    ok: true,
    valid,
    subscriberNum,
    role: valid ? "ADMIN" : "GUEST"
  });
});

// تفعيل القسائم مع منع إعادة الاستخدام
app.post("/api/vouchers/redeem", optionalAuth, (req, res) => {
  const code = String(req.body?.code || "").trim().toUpperCase();
  const subscriberNum = String(req.body?.subscriberNum || "").trim();
  if (!code) return res.status(400).json({ ok: false, error: "MISSING_CODE" });

  if (store.redeemedVouchers[code]) {
    return res.status(409).json({ ok: false, error: "VOUCHER_ALREADY_REDEEMED" });
  }

  const rule = VOUCHER_RULES[code] || {
    type: "TIER_MID",
    priceUsd: 5,
    label: "قسيمة معتمدة"
  };

  store.redeemedVouchers[code] = {
    code,
    subscriberNum,
    redeemedAt: new Date().toISOString(),
    ...rule
  };
  saveStore();

  res.json({
    ok: true,
    code,
    ...rule
  });
});

// استقبال الرسائل من الطابور
app.post("/api/messages", optionalAuth, (req, res) => {
  const msgId = String(req.body?.msgId || req.body?.message?.id || "").trim();
  const message = req.body?.message;
  if (!message) return res.status(400).json({ ok: false, error: "MISSING_MESSAGE" });

  if (!store.messages.some((m) => m.id === (msgId || message.id))) {
    store.messages.push({ ...message, receivedAt: new Date().toISOString() });
    if (store.messages.length > 2000) store.messages.shift();
    saveStore();
  }

  broadcastToPeer(message.to, { type: "message", message }, message.from);
  res.json({ ok: true, id: msgId || message.id });
});

// التسوية والتوريد المالي
app.post("/api/treasury/settle", optionalAuth, (req, res) => {
  const entry = req.body?.entry;
  const subscriberNum = String(req.body?.subscriberNum || "").trim();
  if (!entry) return res.status(400).json({ ok: false, error: "MISSING_ENTRY" });

  store.treasury.unshift({
    ...entry,
    subscriberNum,
    settledAt: new Date().toISOString()
  });
  if (store.treasury.length > 2000) store.treasury.pop();
  saveStore();

  res.json({ ok: true, settlementRef: entry.settlementRef || "SANAD-ADMIN-TREASURY" });
});

// مزامنة الأحداث والمكالمات
app.post("/api/sync", optionalAuth, (req, res) => {
  store.syncEvents.unshift({
    payload: req.body || {},
    at: new Date().toISOString()
  });
  if (store.syncEvents.length > 2000) store.syncEvents.pop();
  saveStore();
  res.json({ ok: true });
});

// إشارات المكالمات عبر REST كبديل احتياطي
app.post("/api/calls/signal", optionalAuth, (req, res) => {
  const signal = req.body?.signal;
  if (!signal?.to) return res.status(400).json({ ok: false, error: "MISSING_SIGNAL" });
  broadcastToPeer(signal.to, { type: "call_signal", signal }, signal.from);
  res.json({ ok: true });
});

// مسار احتياطي لراديو سند
app.get("/api/radio/stream/:station", (req, res) => {
  const station = String(req.params.station || "quran").toLowerCase();
  const target =
    station === "sanad"
      ? "https://stream.radiojar.com/8s5u5tpdtwzuv"
      : "https://qurango.net/radio/tarateel";
  res.redirect(302, target);
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

// خريطة الاتصالات النشطة حسب رقم سند
const clientsByNum = new Map();

function registerClient(num, ws) {
  if (!num) return;
  if (!clientsByNum.has(num)) clientsByNum.set(num, new Set());
  clientsByNum.get(num).add(ws);
}

function unregisterClient(num, ws) {
  const set = clientsByNum.get(num);
  if (!set) return;
  set.delete(ws);
  if (!set.size) clientsByNum.delete(num);
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToPeer(targetNum, payload, senderNum = "") {
  const targets = clientsByNum.get(String(targetNum || ""));
  if (targets) {
    for (const sock of targets) sendJson(sock, payload);
  }
  if (senderNum && String(senderNum) !== String(targetNum)) {
    const senderSockets = clientsByNum.get(String(senderNum));
    if (senderSockets) {
      for (const sock of senderSockets) sendJson(sock, payload);
    }
  }
}

wss.on("connection", (ws, req) => {
  const url = new URL(req.url || "/ws", `http://${req.headers.host || "localhost"}`);
  const num = String(url.searchParams.get("num") || "").trim();
  registerClient(num, ws);

  sendJson(ws, { type: "hello", num, ok: true });

  ws.on("message", (raw) => {
    let pkt = null;
    try {
      pkt = JSON.parse(String(raw || "{}"));
    } catch (_) {
      return;
    }

    if (pkt.type === "message" && pkt.message) {
      const msg = pkt.message;
      if (!store.messages.some((m) => m.id === msg.id)) {
        store.messages.push({ ...msg, receivedAt: new Date().toISOString() });
        if (store.messages.length > 2000) store.messages.shift();
        saveStore();
      }
      broadcastToPeer(msg.to, { type: "message", message: msg }, msg.from || num);
    } else if (pkt.type === "delete_message" && pkt.msgId) {
      store.messages = store.messages.filter((m) => m.id !== pkt.msgId);
      saveStore();
      for (const set of clientsByNum.values()) {
        for (const sock of set) sendJson(sock, { type: "delete_message", msgId: pkt.msgId });
      }
    } else if (pkt.type === "call_signal" && pkt.signal) {
      broadcastToPeer(pkt.signal.to, { type: "call_signal", signal: pkt.signal }, pkt.signal.from || num);
    }
  });

  ws.on("close", () => unregisterClient(num, ws));
});

server.listen(PORT, () => {
  console.log(`Sanad backend running on port ${PORT}`);
});
