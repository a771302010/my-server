const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 10000;
const STORE_PATH = path.join(__dirname, "sanad-store.json");
const RADIO_DIR = path.join(__dirname, "radio");

const app = express();
app.use(express.json({ limit: "25mb" }));

// CORS & Security headers for Render + Web clients
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization,X-Sanad-Id");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// Serve static frontend if present
if (fs.existsSync(path.join(__dirname, "public"))) {
  app.use(express.static(path.join(__dirname, "public")));
}
if (fs.existsSync(RADIO_DIR)) {
  app.use("/radio", express.static(RADIO_DIR));
}

function loadStore() {
  const initial = {
    otpCodes: {},
    contacts: {},
    messages: [],
    auditLogs: [],
    rooms: { "ROOM-8801": { code: "ROOM-8801", name: "غرفة العمليات المغلقة 8801", createdAt: Date.now() } }
  };
  try {
    if (!fs.existsSync(STORE_PATH)) {
      fs.writeFileSync(STORE_PATH, JSON.stringify(initial, null, 2), "utf8");
      return initial;
    }
    const parsed = JSON.parse(fs.readFileSync(STORE_PATH, "utf8") || "{}");
    return { ...initial, ...parsed };
  } catch (_) {
    return initial;
  }
}

let store = loadStore();

function saveStore() {
  try {
    const tmp = STORE_PATH + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmp, STORE_PATH);
  } catch (err) {
    console.error("Store save error:", err.message);
  }
}

function appendAudit(type, actor, meta = {}) {
  store.auditLogs.push({
    id: "aud_" + crypto.randomBytes(6).toString("hex"),
    type,
    actor: String(actor || "system"),
    meta,
    at: new Date().toISOString()
  });
  if (store.auditLogs.length > 1000) store.auditLogs = store.auditLogs.slice(-1000);
}

const cleanDigits = (v) => String(v || "").replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632)).replace(/[^\d]/g, "");

// Health check
app.get("/health", (req, res) => {
  res.json({
    ok: true,
    platform: "Sanad Sovereign Backend",
    version: "7.5.0",
    uptimeSec: Math.floor(process.uptime()),
    contactsCount: Object.keys(store.contacts).length,
    messagesCount: store.messages.length
  });
});

// OTP Request (matches index.html -> POST /api/auth/otp)
app.post("/api/auth/otp", (req, res) => {
  const { channel = "email", target = "", name = "", country = "YE", platform = "Sanad" } = req.body || {};
  const normalizedTarget = String(target || "").trim().toLowerCase();
  if (!normalizedTarget) return res.status(400).json({ ok: false, error: "MISSING_TARGET" });

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = Date.now() + 10 * 60 * 1000;

  store.otpCodes[normalizedTarget] = {
    code,
    channel,
    name,
    country,
    platform,
    expiresAt,
    verified: false
  };
  appendAudit("otp_requested", normalizedTarget, { channel, country });
  saveStore();

  // In production, connect SMTP / SMS / SIP gateway here
  res.json({
    ok: true,
    channel,
    expiresInSec: 600,
    // Keep devHint optional only in non-production if needed
    ...(process.env.NODE_ENV !== "production" ? { devCode: code } : {})
  });
});

// OTP Verify (matches index.html -> POST /api/auth/otp/verify)
app.post("/api/auth/otp/verify", (req, res) => {
  const { target = "", code = "" } = req.body || {};
  const normalizedTarget = String(target || "").trim().toLowerCase();
  const cleanCode = cleanDigits(code);
  const rec = store.otpCodes[normalizedTarget];

  if (!rec || Date.now() > rec.expiresAt) {
    return res.status(400).json({ ok: false, error: "OTP_EXPIRED_OR_NOT_FOUND" });
  }
  if (rec.code !== cleanCode) {
    return res.status(401).json({ ok: false, error: "OTP_INVALID" });
  }

  rec.verified = true;
  appendAudit("otp_verified", normalizedTarget, { channel: rec.channel });
  saveStore();
  res.json({ ok: true, verified: true, token: crypto.randomBytes(16).toString("hex") });
});

// Upsert Contact / Issued 88 Card (matches index.html -> POST /api/contacts/upsert)
app.post("/api/contacts/upsert", (req, res) => {
  const { sanadCode, name, email, country, plan, price } = req.body || {};
  const code = cleanDigits(sanadCode);
  if (!code) return res.status(400).json({ ok: false, error: "INVALID_SANAD_CODE" });

  const existing = store.contacts[code] || {};
  store.contacts[code] = {
    ...existing,
    sanadCode: code,
    name: name || existing.name || code,
    email: email || existing.email || "",
    country: country || existing.country || "YE",
    plan: plan || existing.plan || "شريحة Sanad",
    price: price || existing.price || "",
    updatedAt: new Date().toISOString()
  };
  appendAudit("contact_upsert", code, { plan: store.contacts[code].plan });
  saveStore();
  res.json({ ok: true, contact: store.contacts[code] });
});

app.get("/api/contacts", (req, res) => {
  res.json({ ok: true, contacts: Object.values(store.contacts) });
});

// Send / Sync Encrypted Message (matches index.html -> POST /api/messages/send)
app.post("/api/messages/send", (req, res) => {
  const { id, threadId, senderId, recipientPhone, text = "", audioUrl = "", attachName = "", silent = false } = req.body || {};
  const from = cleanDigits(senderId) || "880000";
  const to = String(recipientPhone || threadId || "").trim();
  if (!to) return res.status(400).json({ ok: false, error: "MISSING_RECIPIENT" });

  const msgId = id || "m_" + Date.now() + "_" + crypto.randomBytes(3).toString("hex");
  const existingIdx = store.messages.findIndex(m => m.id === msgId);
  const record = {
    id: msgId,
    threadId: String(threadId || to),
    from,
    to,
    text,
    audioUrl: audioUrl ? "[audio_payload]" : "",
    attachName,
    silent: !!silent,
    syncedAt: new Date().toISOString()
  };

  if (existingIdx >= 0) store.messages[existingIdx] = record;
  else store.messages.push(record);

  if (store.messages.length > 5000) store.messages = store.messages.slice(-5000);
  saveStore();

  // Broadcast over WS to connected peers
  broadcastWs({
    type: "new_message",
    silent: !!silent,
    message: {
      id: msgId,
      from,
      to,
      text,
      audioUrl: audioUrl || "",
      mediaName: attachName,
      silent: !!silent,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      synced: true
    }
  });

  res.json({ ok: true, id: msgId, synced: true });
});

app.get("/api/messages", (req, res) => {
  const peer = String(req.query.peer || "").trim();
  const list = peer
    ? store.messages.filter(m => m.threadId === peer || m.to === peer || cleanDigits(m.from) === cleanDigits(peer))
    : store.messages.slice(-200);
  res.json({ ok: true, messages: list });
});

// WebSocket Server (/ws)
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });
const clientsBySanadId = new Map(); // sanadId -> Set<WebSocket>

function registerClient(ws, sanadId) {
  const id = cleanDigits(sanadId);
  if (ws._sanadId && clientsBySanadId.has(ws._sanadId)) {
    clientsBySanadId.get(ws._sanadId).delete(ws);
  }
  ws._sanadId = id || "";
  if (id) {
    if (!clientsBySanadId.has(id)) clientsBySanadId.set(id, new Set());
    clientsBySanadId.get(id).add(ws);
  }
}

function sendToSanadId(targetId, payload) {
  const id = cleanDigits(targetId);
  const set = clientsBySanadId.get(id);
  if (!set || !set.size) return false;
  const raw = JSON.stringify(payload);
  for (const client of set) {
    if (client.readyState === 1) {
      try { client.send(raw); } catch (_) {}
    }
  }
  return true;
}

function broadcastWs(payload, excludeWs = null) {
  const raw = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client !== excludeWs && client.readyState === 1) {
      try { client.send(raw); } catch (_) {}
    }
  });
}

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });

  ws.on("message", (raw) => {
    let payload = null;
    try { payload = JSON.parse(String(raw || "")); } catch (_) { return; }
    if (!payload || !payload.type) return;

    switch (payload.type) {
      case "register_sanad": {
        registerClient(ws, payload.sanadId);
        ws.send(JSON.stringify({ type: "registered", sanadId: ws._sanadId, ok: true }));
        break;
      }
      case "typing": {
        const target = payload.to;
        if (target && !sendToSanadId(target, payload)) {
          broadcastWs(payload, ws);
        }
        break;
      }
      case "new_message": {
        const msg = payload.message;
        if (msg?.id) {
          store.messages.push({
            id: msg.id,
            threadId: String(msg.to || ""),
            from: cleanDigits(msg.from),
            to: String(msg.to || ""),
            text: msg.text || "",
            attachName: msg.mediaName || "",
            silent: !!payload.silent,
            syncedAt: new Date().toISOString()
          });
          if (store.messages.length > 5000) store.messages = store.messages.slice(-5000);
          saveStore();
        }
        if (msg?.to && !sendToSanadId(msg.to, payload)) {
          broadcastWs(payload, ws);
        }
        break;
      }
      case "delete_message": {
        if (payload.id) {
          store.messages = store.messages.filter(m => m.id !== payload.id);
          saveStore();
        }
        if (payload.to && !sendToSanadId(payload.to, payload)) {
          broadcastWs(payload, ws);
        }
        break;
      }
      case "call_signal": {
        const target = payload.signal?.to;
        if (target && !sendToSanadId(target, payload)) {
          broadcastWs(payload, ws);
        }
        break;
      }
      default:
        break;
    }
  });

  ws.on("close", () => {
    if (ws._sanadId && clientsBySanadId.has(ws._sanadId)) {
      clientsBySanadId.get(ws._sanadId).delete(ws);
    }
  });
});

// Keep-alive heartbeat for Render proxies
const heartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    try { ws.ping(); } catch (_) {}
  });
}, 25000);

wss.on("close", () => clearInterval(heartbeat));

server.listen(PORT, () => {
  console.log(`Sanad Server running on port ${PORT}`);
});
