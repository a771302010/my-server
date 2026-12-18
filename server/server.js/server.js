const express = require("express");
const http = require("http");
const path = require("path");
const fs = require("fs");
const cors = require("cors");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const VERSION = "Sanad 3.0.0";
const DB_FILE = path.join(__dirname, "sanad_db.json");

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

// Middlewares
app.use(cors());
app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: true, limit: "25mb" }));

// خدمة الملفات الثابتة (index.html وملف الراديو إن وجد)
app.use(express.static(__dirname));
app.use("/radio", express.static(path.join(__dirname, "radio")));

// ==========================================
// قاعدة بيانات خفيفة (JSON) في الذاكرة + القرص
// ==========================================
let DB = {
  contacts: {},   // sanadCode -> { sanadCode, name, email, plan, source, updatedAt }
  messages: [],   // آخر الرسائل المتبادلة
  otps: {}        // email -> { code, expiresAt }
};

function loadDB() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
      DB = {
        contacts: raw.contacts || {},
        messages: Array.isArray(raw.messages) ? raw.messages.slice(-500) : [],
        otps: raw.otps || {}
      };
    }
  } catch (err) {
    console.error("Error loading DB:", err.message);
  }
}

function saveDB() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify({
      contacts: DB.contacts,
      messages: DB.messages.slice(-500),
      otps: DB.otps
    }, null, 2));
  } catch (err) {
    console.error("Error saving DB:", err.message);
  }
}

loadDB();

// أدوات مساعدة
const cleanNum = (v) => String(v || "").replace(/[^\d]/g, "");
const isRoomOrGroup = (id) => {
  const s = String(id || "");
  return s.startsWith("grp-") || s.startsWith("chn-") || s.startsWith("ROOM-");
};

// ==========================================
// إدارة اتصالات WebSocket (/ws)
// ==========================================
// Map<string, Set<WebSocket>>
const clients = new Map();

function registerClient(sanadId, ws) {
  const id = cleanNum(sanadId);
  if (!id) return;
  if (ws.sanadId && ws.sanadId !== id) {
    unregisterClient(ws);
  }
  ws.sanadId = id;
  if (!clients.has(id)) clients.set(id, new Set());
  clients.get(id).add(ws);
}

function unregisterClient(ws) {
  const id = ws.sanadId;
  if (!id || !clients.has(id)) return;
  const set = clients.get(id);
  set.delete(ws);
  if (set.size === 0) clients.delete(id);
}

function sendToUser(targetId, payload) {
  const id = cleanNum(targetId);
  const set = clients.get(id);
  if (!set) return false;
  const data = JSON.stringify(payload);
  let sent = false;
  for (const sock of set) {
    if (sock.readyState === 1) {
      sock.send(data);
      sent = true;
    }
  }
  return sent;
}

function broadcastAll(payload, excludeSocket = null) {
  const data = JSON.stringify(payload);
  for (const sock of wss.clients) {
    if (sock.readyState === 1 && sock !== excludeSocket) {
      sock.send(data);
    }
  }
}

wss.on("connection", (ws) => {
  ws.isAlive = true;
  ws.on("pong", () => { ws.isAlive = true; });

  ws.on("message", (raw) => {
    let p = null;
    try {
      p = JSON.parse(String(raw || "null"));
    } catch (_) {
      return;
    }
    if (!p || !p.type) return;

    // 1. تسجيل رقم سند على الـ Socket
    if (p.type === "register_sanad") {
      if (p.sanadId) {
        registerClient(p.sanadId, ws);
        ws.send(JSON.stringify({ type: "registered", ok: true, sanadId: cleanNum(p.sanadId) }));
      }
      return;
    }

    // 2. تمرير رسالة جديدة (فوري)
    if (p.type === "new_message" && p.message) {
      const msg = p.message;
      if (msg.id && !DB.messages.some((m) => m.id === msg.id)) {
        DB.messages.push(msg);
        if (DB.messages.length > 500) DB.messages = DB.messages.slice(-500);
        saveDB();
      }

      if (isRoomOrGroup(msg.to)) {
        // بث للمجموعات والقنوات والغرف المغلقة
        broadcastAll({ type: "new_message", message: msg }, ws);
      } else {
        // إرسال مباشر للطرف الآخر
        sendToUser(msg.to, { type: "new_message", message: msg });
      }
      return;
    }

    // 3. إشارات المكالمات الصوتية والمرئية (WebRTC)
    if (p.type === "call_signal" && p.signal) {
      const sig = p.signal;
      if (sig.to) {
        const delivered = sendToUser(sig.to, { type: "call_signal", signal: sig });
        if (!delivered && sig.action === "start" && ws.readyState === 1) {
          ws.send(JSON.stringify({
            type: "call_signal",
            signal: { action: "offline", from: sig.to, to: sig.from }
          }));
        }
      }
    }
  });

  ws.on("close", () => {
    unregisterClient(ws);
  });

  ws.on("error", () => {
    unregisterClient(ws);
  });
});

// فحص دوري لإبقاء الاتصالات نشطة على Render
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) {
      unregisterClient(ws);
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    ws.ping();
  }
}, 30000);

wss.on("close", () => clearInterval(heartbeat));

// ==========================================
// مسارات REST API المتوافقة مع index.html
// ==========================================

// 1. فحص حالة الخادم والتحديثات
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    version: VERSION,
    onlineUsers: clients.size,
    contactsCount: Object.keys(DB.contacts).length,
    messagesCount: DB.messages.length,
    time: new Date().toISOString()
  });
});

// 2. إرسال / تسجيل رمز التحقق OTP
app.post("/api/auth/otp", (req, res) => {
  const { email, code, platform } = req.body || {};
  if (!email || !String(email).includes("@")) {
    return res.status(400).json({ ok: false, error: "بريد إلكتروني غير صالح" });
  }
  const otp = String(code || Math.floor(1000 + Math.random() * 9000));
  DB.otps[String(email).toLowerCase()] = {
    code: otp,
    platform: platform || "Sanad",
    expiresAt: Date.now() + 10 * 60 * 1000
  };
  saveDB();

  console.log(`[OTP] ${email} -> ${otp} (${platform || "Sanad"})`);
  res.json({ ok: true, sent: true, email, code: otp });
});

// 3. حفظ أو تحديث رقم/جهة اتصال سند
app.post("/api/contacts/upsert", (req, res) => {
  const { sanadCode, name, email, plan, source } = req.body || {};
  const code = cleanNum(sanadCode);
  if (!code) {
    return res.status(400).json({ ok: false, error: "رقم سند مطلوب" });
  }

  const prev = DB.contacts[code] || {};
  const record = {
    sanadCode: code,
    name: name || prev.name || code,
    email: email || prev.email || "",
    plan: plan || prev.plan || "غير مشترك",
    source: source || prev.source || "sanad",
    updatedAt: new Date().toISOString()
  };

  DB.contacts[code] = record;
  saveDB();
  res.json({ ok: true, contact: record });
});

// 4. إرسال رسالة وحفظها وتمريرها عبر WebSocket
app.post("/api/messages/send", (req, res) => {
  const { id, threadId, senderId, recipientPhone, text, audioUrl, attachName } = req.body || {};
  if (!id || !senderId || (!recipientPhone && !threadId)) {
    return res.status(400).json({ ok: false, error: "بيانات الرسالة ناقصة" });
  }

  const to = String(recipientPhone || threadId);
  const from = cleanNum(senderId);

  const msg = {
    id,
    from,
    to,
    text: text || "",
    audioUrl: audioUrl || "",
    mediaName: attachName || "",
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    synced: true,
    createdAt: new Date().toISOString()
  };

  if (!DB.messages.some((m) => m.id === msg.id)) {
    DB.messages.push(msg);
    if (DB.messages.length > 500) DB.messages = DB.messages.slice(-500);
    saveDB();
  }

  if (isRoomOrGroup(to)) {
    broadcastAll({ type: "new_message", message: msg });
  } else {
    sendToUser(to, { type: "new_message", message: msg });
  }

  res.json({ ok: true, messageId: msg.id, synced: true });
});

// 5. مساعد سند الذكي (AI Chat)
app.post("/api/ai/chat", async (req, res) => {
  const { prompt, sanadId } = req.body || {};
  const q = String(prompt || "").trim();
  if (!q) {
    return res.status(400).json({ ok: false, error: "النص فارغ" });
  }

  // ردود ذكية فورية ومنظمة باللغة العربية (يمكن ربطها بمفتاح Gemini/OpenAI لاحقاً عبر process.env)
  let reply = `تم استلام طلبك بنجاح (${sanadId || "سند"}).\n\n` +
    `صياغة مقترحة:\n«${q}»\n\n` +
    `يمكنك تعديل الصياغة أو نسخها وإرسالها مباشرةً في المحادثة المشفرة.`;

  if (q.includes("تلخيص") || q.includes("لخص")) {
    reply = `ملخص سريع لنصك:\n• النقطة الأساسية: ${q.slice(0, 120)}${q.length > 120 ? "..." : ""}\n• التوصية: مراجعة التفاصيل وإرسالها عبر الغرفة المغلقة عند الحاجة.`;
  } else if (q.includes("رسمي") || q.includes("رسالة") || q.includes("إيميل")) {
    reply = `تحية طيبة وبعد،\n\nبالإشارة إلى موضوع: «${q}».\nنود إحاطتكم بأن منظومة سند جاهزة للمتابعة والتنفيذ وفق الخطة المعتمدة.\n\nوتفضلوا بقبول فائق الاحترام.`;
  }

  res.json({ ok: true, reply });
});

// توجيه أي مسار غير معروف إلى index.html
app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

server.listen(PORT, () => {
  console.log(`✅ ${VERSION} server running on port ${PORT}`);
});
