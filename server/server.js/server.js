const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const cors = require("cors");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, "sanad-db.json");
const PUBLIC_DIR = path.join(__dirname, "public");

const app = express();
app.use(cors({ origin: "*", methods: ["GET", "POST", "OPTIONS"] }));
app.use(express.json({ limit: "25mb" }));

// تقديم ملفات الواجهة (ضع index.html داخل مجلد public)
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
}

// قاعدة بيانات محلية خفيفة مع حفظ آمن
const defaultDb = {
  contacts: {},
  messages: [],
  otps: {},
  callLogs: []
};

function loadDb() {
  try {
    if (!fs.existsSync(DB_FILE)) {
      fs.writeFileSync(DB_FILE, JSON.stringify(defaultDb, null, 2), "utf8");
      return structuredClone(defaultDb);
    }
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    return { ...structuredClone(defaultDb), ...parsed };
  } catch {
    return structuredClone(defaultDb);
  }
}

let db = loadDb();
let saveTimer = null;

function persistDb() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
    } catch (err) {
      console.error("DB write error:", err.message);
    }
  }, 150);
}

const cleanCode = (v) => String(v || "").replace(/[^\d]/g, "");

// تتبع الاتصالات النشطة حسب رقم سند
// Map<sanadId, Set<WebSocket>>
const clientsBySanad = new Map();

function registerClient(ws, sanadId) {
  const id = cleanCode(sanadId);
  if (ws.sanadId && clientsBySanad.has(ws.sanadId)) {
    clientsBySanad.get(ws.sanadId).delete(ws);
  }
  ws.sanadId = id || null;
  if (id) {
    if (!clientsBySanad.has(id)) clientsBySanad.set(id, new Set());
    clientsBySanad.get(id).add(ws);
  }
}

function sendToSanad(sanadId, payload) {
  const id = cleanCode(sanadId);
  const set = clientsBySanad.get(id);
  if (!set || !set.size) return false;
  const raw = JSON.stringify(payload);
  let delivered = false;
  for (const client of set) {
    if (client.readyState === 1) {
      client.send(raw);
      delivered = true;
    }
  }
  return delivered;
}

function broadcastAll(payload, excludeWs = null) {
  const raw = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client !== excludeWs && client.readyState === 1) {
      client.send(raw);
    }
  });
}

// 1) فحص الصحة والتحديث
app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    platform: "Sanad Global",
    version: "5.5.0",
    onlineClients: clientsBySanad.size,
    timestamp: new Date().toISOString()
  });
});

// مسار احتياطي لراديو سند لتجنب 404 إذا لم يوجد ملف صوتي
app.get("/radio/track-01.mp3", (_req, res) => {
  const localTrack = path.join(PUBLIC_DIR, "radio", "track-01.mp3");
  if (fs.existsSync(localTrack)) return res.sendFile(localTrack);
  res.status(204).end();
});

// 2) إرسال / التحقق من رمز OTP
app.post("/api/auth/otp", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const code = String(req.body?.code || "").trim();
  if (!email || !email.includes("@")) {
    return res.status(400).json({ ok: false, error: "Invalid email" });
  }

  const finalCode = code || String(Math.floor(1000 + Math.random() * 9000));
  db.otps[email] = {
    code: finalCode,
    expiresAt: Date.now() + 10 * 60 * 1000
  };
  persistDb();

  // في الإنتاج: اربط مزود بريد (SMTP / Resend) هنا
  return res.json({
    ok: true,
    sent: true,
    expiresInSeconds: 600
  });
});

// 3) حفظ / تحديث جهة اتصال أو رقم سند
app.post("/api/contacts/upsert", (req, res) => {
  const sanadCode = cleanCode(req.body?.sanadCode);
  if (!sanadCode) {
    return res.status(400).json({ ok: false, error: "sanadCode is required" });
  }

  const prev = db.contacts[sanadCode] || {};
  db.contacts[sanadCode] = {
    ...prev,
    sanadCode,
    name: String(req.body?.name || prev.name || sanadCode).trim(),
    email: String(req.body?.email || prev.email || "").trim(),
    plan: String(req.body?.plan || prev.plan || "Sanad Global").trim(),
    source: String(req.body?.source || prev.source || "api").trim(),
    updatedAt: new Date().toISOString()
  };
  persistDb();

  return res.json({ ok: true, contact: db.contacts[sanadCode] });
});

// جلب سجل رسائل طرف (اختياري للمزامنة)
app.get("/api/messages/:sanadId", (req, res) => {
  const id = cleanCode(req.params.sanadId);
  const items = db.messages.filter(
    (m) => cleanCode(m.senderId) === id || cleanCode(m.recipientPhone) === id || m.threadId === req.params.sanadId
  );
  res.json({ ok: true, messages: items.slice(-200) });
});

// 4) إرسال رسالة ومزامنتها عبر WebSocket
app.post("/api/messages/send", (req, res) => {
  const body = req.body || {};
  const id = String(body.id || "m_" + crypto.randomUUID());
  const senderId = cleanCode(body.senderId);
  const recipientPhone = String(body.recipientPhone || "").trim();
  const threadId = String(body.threadId || recipientPhone || "").trim();

  if (!senderId || !recipientPhone) {
    return res.status(400).json({ ok: false, error: "senderId and recipientPhone are required" });
  }

  const record = {
    id,
    threadId,
    senderId,
    recipientPhone,
    text: String(body.text || ""),
    audioUrl: String(body.audioUrl || ""),
    attachName: String(body.attachName || ""),
    silent: Boolean(body.silent),
    createdAt: new Date().toISOString()
  };

  if (!db.messages.some((m) => m.id === id)) {
    db.messages.push(record);
    if (db.messages.length > 5000) db.messages = db.messages.slice(-5000);
    persistDb();
  }

  const wsPayload = {
    type: "new_message",
    silent: record.silent,
    message: {
      id: record.id,
      from: record.senderId,
      to: record.recipientPhone,
      text: record.text,
      audioUrl: record.audioUrl,
      mediaName: record.attachName,
      silent: record.silent,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      synced: true
    }
  };

  const targetClean = cleanCode(recipientPhone);
  const delivered = targetClean ? sendToSanad(targetClean, wsPayload) : false;
  if (!delivered && (recipientPhone.startsWith("grp-") || recipientPhone.startsWith("chn-") || recipientPhone.startsWith("ROOM-"))) {
    broadcastAll(wsPayload);
  }

  return res.json({ ok: true, id: record.id, delivered });
});

// 5) مساعد سند العالمي الذكي
app.post("/api/ai/chat", async (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  if (!prompt) {
    return res.status(400).json({ ok: false, error: "Prompt is required" });
  }

  // ربط اختياري بواجهة OpenAI إذا تم ضبط المفتاح في البيئة
  if (process.env.OPENAI_API_KEY && typeof fetch === "function") {
    try {
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          messages: [
            { role: "system", content: "أنت مساعد منظومة سند العالمي (Sanad Global). أجب بوضوح واحترافية بنفس لغة المستخدم." },
            { role: "user", content: prompt }
          ]
        })
      });
      if (r.ok) {
        const data = await r.json();
        const reply = data?.choices?.[0]?.message?.content?.trim();
        if (reply) return res.json({ ok: true, reply });
      }
    } catch (err) {
      console.error("AI provider error:", err.message);
    }
  }

  return res.json({
    ok: true,
    reply: `تم استلام طلبك في مساعد سند العالمي: «${prompt}». يمكنك صياغة الرد أو نسخه مباشرة إلى المحادثة المشفرة.`
  });
});

// إنشاء خادم HTTP + WebSocket على /ws
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });

  ws.on("message", (raw) => {
    let data = null;
    try {
      data = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!data || typeof data !== "object") return;

    if (data.type === "register_sanad") {
      registerClient(ws, data.sanadId);
      ws.send(JSON.stringify({ type: "registered", sanadId: ws.sanadId, ok: true }));
      return;
    }

    if (data.type === "new_message" && data.message) {
      const to = String(data.message.to || "");
      const cleanTo = cleanCode(to);
      const outgoing = {
        type: "new_message",
        silent: Boolean(data.silent || data.message.silent),
        message: { ...data.message, synced: true }
      };
      const delivered = cleanTo ? sendToSanad(cleanTo, outgoing) : false;
      if (!delivered) {
        broadcastAll(outgoing, ws);
      }
      return;
    }

    if (data.type === "call_signal" && data.signal) {
      const sig = data.signal;
      const to = cleanCode(sig.to);
      if (sig.action === "start") {
        db.callLogs.unshift({
          from: cleanCode(sig.from),
          to,
          kind: sig.callKind || "audio",
          at: new Date().toISOString()
        });
        db.callLogs = db.callLogs.slice(0, 500);
        persistDb();
      }
      sendToSanad(to, { type: "call_signal", signal: sig });
    }
  });

  ws.on("close", () => {
    if (ws.sanadId && clientsBySanad.has(ws.sanadId)) {
      clientsBySanad.get(ws.sanadId).delete(ws);
    }
  });
});

// نبض حياة لحماية اتصالات WebSocket على Render وغيرها
const heartbeat = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 25000);

server.on("close", () => clearInterval(heartbeat));

server.listen(PORT, () => {
  console.log(`Sanad Global server running on http://localhost:${PORT} (WS: /ws)`);
});
