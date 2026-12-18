const http = require("http");
const path = require("path");
const fs = require("fs");
const express = require("express");
const cors = require("cors");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const app = express();

// الإعدادات الأساسية
app.use(cors());
app.use(express.json({ limit: "25mb" })); // لدعم الصور والرسائل الصوتية بصيغة Base64

// تخزين مؤقت في الذاكرة (يمكن استبداله لاحقاً بقاعدة بيانات مثل MongoDB أو PostgreSQL)
const otpStore = new Map();      // { target => { code, channel, expiresAt } }
const contacts = new Map();      // { sanadCode => contactObj }
const messages = [];             // سجل الرسائل
const clients = new Map();       // { sanadId => Set<WebSocket> }

const clean = (v) => String(v || "").replace(/[^\d]/g, "");

// تقديم ملفات الواجهة الأمامية (index.html)
const publicDir = path.join(__dirname, "public");
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
}
app.use(express.static(__dirname));

// --------------------------------------------------
// 1. فحص حالة السيرفر (تستخدمه دالة checkUpdates)
// --------------------------------------------------
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    version: "Sanad 7.0.0",
    onlineUsers: clients.size,
    timestamp: new Date().toISOString()
  });
});

// --------------------------------------------------
// 2. إرسال رمز التحقق (OTP)
// --------------------------------------------------
app.post("/api/auth/otp", (req, res) => {
  const { channel, target, name, country } = req.body || {};
  if (!target) {
    return res.status(400).json({ ok: false, error: "target is required" });
  }

  // توليد رمز من 6 أرقام
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const expiresAt = Date.now() + 5 * 60 * 1000; // صالح لمدة 5 دقائق

  otpStore.set(String(target).trim(), { code, channel, name, country, expiresAt });

  // يظهر الرمز في سجل السيرفر (Logs) للتجربة، ويمكنك هنا ربط مزود SMS أو البريد الإلكتروني
  console.log(`[OTP] Channel: ${channel} | Target: ${target} | Code: ${code}`);

  res.json({ ok: true, message: "OTP sent" });
});

// --------------------------------------------------
// 3. التحقق من رمز (OTP)
// --------------------------------------------------
app.post("/api/auth/otp/verify", (req, res) => {
  const { target, code } = req.body || {};
  const record = otpStore.get(String(target || "").trim());

  if (!record) {
    return res.status(400).json({ ok: false, error: "No OTP requested for this target" });
  }
  if (Date.now() > record.expiresAt) {
    otpStore.delete(String(target).trim());
    return res.status(400).json({ ok: false, error: "OTP expired" });
  }
  if (String(record.code) !== String(code || "").trim()) {
    return res.status(400).json({ ok: false, error: "Invalid OTP" });
  }

  otpStore.delete(String(target).trim());
  res.json({ ok: true, verified: true });
});

// --------------------------------------------------
// 4. حفظ / تحديث جهة اتصال أو إصدار بطاقة رقم
// --------------------------------------------------
app.post("/api/contacts/upsert", (req, res) => {
  const body = req.body || {};
  const code = clean(body.sanadCode);
  if (!code) {
    return res.status(400).json({ ok: false, error: "Invalid sanadCode" });
  }

  const existing = contacts.get(code) || {};
  const updated = { ...existing, ...body, sanadCode: code, updatedAt: new Date().toISOString() };
  contacts.set(code, updated);

  res.json({ ok: true, contact: updated });
});

// --------------------------------------------------
// 5. إرسال رسالة عبر REST API مع تمريرها عبر WebSocket
// --------------------------------------------------
app.post("/api/messages/send", (req, res) => {
  const msg = req.body || {};
  if (!msg.id) msg.id = "m_" + Date.now();
  messages.push(msg);
  if (messages.length > 2000) messages.shift();

  // إرسال الرسالة فوراً للمستلم إذا كان متصلاً عبر WebSocket
  const to = clean(msg.recipientPhone || msg.threadId);
  if (to) {
    sendToUser(to, {
      type: "new_message",
      message: {
        id: msg.id,
        from: clean(msg.senderId),
        to: msg.recipientPhone || msg.threadId,
        text: msg.text,
        audioUrl: msg.audioUrl || "",
        mediaName: msg.attachName || "",
        silent: !!msg.silent,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      }
    });
  }

  res.json({ ok: true, id: msg.id });
});

// --------------------------------------------------
// 6. مساعد Sanad الذكي
// --------------------------------------------------
app.post("/api/ai/chat", (req, res) => {
  const { prompt } = req.body || {};
  const text = String(prompt || "").trim();

  // رد افتراضي ذكي (يمكنك ربطه لاحقاً بـ Gemini API)
  const reply = text
    ? `تم استلام طلبك بنجاح ضمن مساعد Sanad الذكي:\n\n"${text}"\n\nيمكنك ربط هذا المسار بمفتاح Gemini API لتوليد ردود وصياغات متقدمة.`
    : "أهلاً بك في مساعد Sanad الذكي. كيف يمكنني مساعدتك اليوم؟";

  res.json({ ok: true, reply });
});

// مسار افتراضي للراديو إذا لم يتوفر ملف صوتي
app.get("/radio/track-01.mp3", (req, res) => {
  res.status(204).end();
});

// --------------------------------------------------
// تشغيل خادم HTTP + WebSocket على المسار /ws
// --------------------------------------------------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

function sendToUser(sanadId, payload) {
  const targetSockets = clients.get(clean(sanadId));
  if (!targetSockets) return;
  const data = JSON.stringify(payload);
  for (const ws of targetSockets) {
    if (ws.readyState === 1) {
      ws.send(data);
    }
  }
}

wss.on("connection", (ws) => {
  let registeredId = "";

  ws.on("message", (raw) => {
    let data;
    try {
      data = JSON.parse(raw.toString());
    } catch (_) {
      return;
    }

    // تسجيل رقم المستخدم في الخادم
    if (data.type === "register_sanad") {
      const id = clean(data.sanadId);
      if (registeredId && clients.has(registeredId)) {
        clients.get(registeredId).delete(ws);
        if (clients.get(registeredId).size === 0) clients.delete(registeredId);
      }
      if (id) {
        registeredId = id;
        if (!clients.has(id)) clients.set(id, new Set());
        clients.get(id).add(ws);
        console.log(`[WS] Connected: ${id}`);
      }
      return;
    }

    // توجيه الرسائل الفورية
    if (data.type === "new_message" && data.message) {
      const to = clean(data.message.to);
      if (to) {
        sendToUser(to, data);
      }
      return;
    }

    // توجيه إشارات المكالمات (WebRTC Signaling: start / offer / answer / ice / end)
    if (data.type === "call_signal" && data.signal) {
      const to = clean(data.signal.to);
      if (to) {
        sendToUser(to, data);
      }
      return;
    }
  });

  ws.on("close", () => {
    if (registeredId && clients.has(registeredId)) {
      clients.get(registeredId).delete(ws);
      if (clients.get(registeredId).size === 0) clients.delete(registeredId);
      console.log(`[WS] Disconnected: ${registeredId}`);
    }
  });
});

server.listen(PORT, () => {
  console.log(`Sanad Server running on port ${PORT}`);
});
