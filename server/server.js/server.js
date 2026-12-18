const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = process.env.DATA_DIR || __dirname;
const STORE_PATH = path.join(DATA_DIR, "sanad-store.json");
const PUBLIC_DIR = path.join(__dirname, "public");
const RADIO_DIR = path.join(__dirname, "radio");

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: "25mb" }));

if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
}

// بث ملفات الراديو مع دعم Range requests
app.get("/radio/:file", (req, res) => {
  const safeName = path.basename(req.params.file || "");
  const filePath = path.join(RADIO_DIR, safeName);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ ok: false, error: "Audio track not found" });
  }
  const stat = fs.statSync(filePath);
  const range = req.headers.range;
  res.setHeader("Content-Type", "audio/mpeg");
  if (!range) {
    res.setHeader("Content-Length", stat.size);
    return fs.createReadStream(filePath).pipe(res);
  }
  const parts = range.replace(/bytes=/, "").split("-");
  const start = parseInt(parts[0], 10);
  const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
  res.writeHead(206, {
    "Content-Range": `bytes ${start}-${end}/${stat.size}`,
    "Accept-Ranges": "bytes",
    "Content-Length": end - start + 1
  });
  fs.createReadStream(filePath, { start, end }).pipe(res);
});

const defaultStore = () => ({
  contacts: {},
  messages: [],
  offlineQueue: {},
  otps: {}
});

function loadStore() {
  try {
    if (!fs.existsSync(STORE_PATH)) return defaultStore();
    const raw = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
    return { ...defaultStore(), ...raw };
  } catch (_) {
    return defaultStore();
  }
}

let store = loadStore();
let saveTimer = null;

function persistStore() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true });
      const tmp = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(store, null, 2), "utf8");
      fs.renameSync(tmp, STORE_PATH);
    } catch (err) {
      console.error("Store persist error:", err.message);
    }
  }, 120);
}

const cleanDigits = (v) =>
  String(v || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[^\d]/g, "");

const socketsById = new Map(); // sanadId -> Set<WebSocket>

function addSocket(id, ws) {
  if (!id) return;
  if (!socketsById.has(id)) socketsById.set(id, new Set());
  socketsById.get(id).add(ws);
}

function removeSocket(ws) {
  for (const [id, set] of socketsById.entries()) {
    set.delete(ws);
    if (set.size === 0) socketsById.delete(id);
  }
}

function sendToId(targetId, payload) {
  const set = socketsById.get(String(targetId));
  if (!set || set.size === 0) return false;
  const data = JSON.stringify(payload);
  let delivered = false;
  for (const client of set) {
    if (client.readyState === 1) {
      client.send(data);
      delivered = true;
    }
  }
  return delivered;
}

function deliverOfflineQueue(sanadId) {
  const queue = store.offlineQueue[sanadId];
  if (!Array.isArray(queue) || queue.length === 0) return;
  const remaining = [];
  for (const item of queue) {
    if (!sendToId(sanadId, item)) remaining.push(item);
  }
  if (remaining.length) store.offlineQueue[sanadId] = remaining;
  else delete store.offlineQueue[sanadId];
  persistStore();
}

// الصحة والتحديث
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "sanad-server",
    version: "Sanad 3.0.0",
    onlineClients: socketsById.size,
    timestamp: new Date().toISOString()
  });
});

// OTP من 4 أرقام
app.post("/api/auth/otp", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!email || !email.includes("@")) {
    return res.status(400).json({ ok: false, error: "Invalid email" });
  }
  const code = /^\d{4}$/.test(String(req.body?.code || ""))
    ? String(req.body.code)
    : String(crypto.randomInt(1000, 9999));
  store.otps[email] = { code, expiresAt: Date.now() + 10 * 60 * 1000 };
  persistStore();
  res.json({ ok: true, email, code, expiresInSec: 600 });
});

// تسجيل وتحديث جهات الاتصال والأرقام 88
app.post("/api/contacts/upsert", (req, res) => {
  const code = cleanDigits(req.body?.sanadCode);
  if (!/^88\d{4,12}$/.test(code)) {
    return res.status(400).json({ ok: false, error: "Invalid Sanad code" });
  }
  store.contacts[code] = {
    sanadCode: code,
    name: String(req.body?.name || `Sanad ${code}`).trim(),
    email: String(req.body?.email || "").trim(),
    plan: String(req.body?.plan || "غير مشترك").trim(),
    source: String(req.body?.source || "client").trim(),
    updatedAt: new Date().toISOString()
  };
  persistStore();
  res.json({ ok: true, contact: store.contacts[code] });
});

// إرسال الرسائل والمزامنة
app.post("/api/messages/send", (req, res) => {
  const body = req.body || {};
  const id = String(body.id || `m_${Date.now()}_${crypto.randomBytes(3).toString("hex")}`);
  const senderId = cleanDigits(body.senderId);
  const recipient = String(body.recipientPhone || body.threadId || "").trim();
  if (!recipient) {
    return res.status(400).json({ ok: false, error: "Missing recipient" });
  }

  const record = {
    id,
    threadId: String(body.threadId || recipient),
    senderId,
    recipientPhone: recipient,
    text: String(body.text || ""),
    audioUrl: String(body.audioUrl || ""),
    attachName: String(body.attachName || ""),
    createdAt: new Date().toISOString()
  };

  if (!store.messages.some((m) => m.id === id)) {
    store.messages.push(record);
    if (store.messages.length > 5000) store.messages = store.messages.slice(-5000);
  }

  const wsPayload = {
    type: "new_message",
    message: {
      id: record.id,
      from: record.senderId,
      to: record.recipientPhone,
      text: record.text,
      audioUrl: record.audioUrl,
      mediaName: record.attachName,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      synced: true
    }
  };

  const targetDigits = cleanDigits(recipient);
  const delivered = sendToId(targetDigits || recipient, wsPayload);
  if (!delivered && targetDigits) {
    const key = targetDigits;
    store.offlineQueue[key] = store.offlineQueue[key] || [];
    if (!store.offlineQueue[key].some((q) => q.message?.id === id)) {
      store.offlineQueue[key].push(wsPayload);
      store.offlineQueue[key] = store.offlineQueue[key].slice(-200);
    }
  }

  persistStore();
  res.json({ ok: true, id, delivered });
});

// مساعد Sanad AI
app.post("/api/ai/chat", async (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  if (!prompt) return res.status(400).json({ ok: false, error: "Empty prompt" });

  const apiKey = process.env.OPENAI_API_KEY;
  if (apiKey && typeof fetch === "function") {
    try {
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          messages: [
            { role: "system", content: "أنت مساعد منظومة سند الرقمية (Sanad). أجب بوضوح واحترافية وباللغة العربية." },
            { role: "user", content: prompt }
          ],
          temperature: 0.4
        })
      });
      if (r.ok) {
        const data = await r.json();
        const reply = data?.choices?.[0]?.message?.content?.trim();
        if (reply) return res.json({ ok: true, reply });
      }
    } catch (_) {}
  }

  res.json({
    ok: true,
    reply: `صياغة مقترحة عبر Sanad AI:\n${prompt}`
  });
});

// fallback للواجهة
app.get("*", (_req, res) => {
  const idx = path.join(PUBLIC_DIR, "index.html");
  if (fs.existsSync(idx)) return res.sendFile(idx);
  res.status(200).send("Sanad Server 3.0.0 is running.");
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws.on("pong", () => {
    ws.isAlive = true;
  });

  ws.on("message", (raw) => {
    let payload = null;
    try {
      payload = JSON.parse(String(raw || ""));
    } catch (_) {
      return;
    }
    if (!payload || typeof payload !== "object") return;

    if (payload.type === "register_sanad") {
      const id = cleanDigits(payload.sanadId);
      if (id) {
        addSocket(id, ws);
        deliverOfflineQueue(id);
      }
      return;
    }

    if (payload.type === "new_message" && payload.message) {
      const msg = payload.message;
      const to = String(msg.to || "").trim();
      const targetDigits = cleanDigits(to);
      const delivered = sendToId(targetDigits || to, { type: "new_message", message: msg });
      if (!delivered && targetDigits && msg.id) {
        store.offlineQueue[targetDigits] = store.offlineQueue[targetDigits] || [];
        if (!store.offlineQueue[targetDigits].some((q) => q.message?.id === msg.id)) {
          store.offlineQueue[targetDigits].push({ type: "new_message", message: msg });
          persistStore();
        }
      }
      return;
    }

    if (payload.type === "call_signal" && payload.signal) {
      const sig = payload.signal;
      const to = cleanDigits(sig.to);
      if (to) {
        sendToId(to, { type: "call_signal", signal: sig });
      }
    }
  });

  ws.on("close", () => removeSocket(ws));
  ws.on("error", () => removeSocket(ws));
});

// نبض حي للحفاظ على اتصالات Render / Proxies مفتوحة
const heartbeat = setInterval(() => {
  for (const client of wss.clients) {
    if (!client.isAlive) {
      client.terminate();
      continue;
    }
    client.isAlive = false;
    client.ping();
  }
}, 25000);

wss.on("close", () => clearInterval(heartbeat));

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Sanad Server 3.0.0 listening on :${PORT}`);
});
