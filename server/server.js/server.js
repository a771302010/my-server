/**
 * SANAD Server — منظومة سَنَد (Node.js + Express + WebSocket)
 * يدعم: التحقق بالبريد (OTP)، البطاقات والأرقام (88...)، الرسائل والغرف، إشارات المكالمات، الراديو، والذكاء الاصطناعي.
 */

const fs = require("fs");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const express = require("express");
const WebSocket = require("ws");

let nodemailer = null;
try {
  nodemailer = require("nodemailer");
} catch (_) {
  nodemailer = null;
}

const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = path.join(__dirname, "sanad-store.json");
const SUPPORT_NUMBER = "88888888";

const DEFAULT_RADIO = {
  live: true,
  activeIndex: 0,
  tracks: [
    { id: "t1", title: "راديو سَنَد — البث المباشر", url: "/radio/track-01.mp3" },
    { id: "t2", title: "راديو سَنَد — البث المباشر", url: "/radio/track-02.mp3" },
    { id: "t3", title: "راديو سَنَد — البث المباشر", url: "/radio/track-03.mp3" },
    { id: "t4", title: "راديو سَنَد — البث المباشر", url: "/radio/track-04.mp3" }
  ]
};

function createInitialStore() {
  return {
    contacts: [
      {
        sanadCode: SUPPORT_NUMBER,
        name: "الدعم والسنترال SANAD",
        tier: "TIER_10_VIP",
        source: "system",
        updatedAt: new Date().toISOString()
      }
    ],
    messages: [],
    radio: { ...DEFAULT_RADIO },
    otpChallenges: {}
  };
}

function loadStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      const init = createInitialStore();
      saveStore(init);
      return init;
    }
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    const init = createInitialStore();
    return {
      contacts: Array.isArray(raw?.contacts) && raw.contacts.length ? raw.contacts : init.contacts,
      messages: Array.isArray(raw?.messages) ? raw.messages : [],
      radio: raw?.radio && Array.isArray(raw.radio.tracks) && raw.radio.tracks.length ? raw.radio : init.radio,
      otpChallenges: raw?.otpChallenges && typeof raw.otpChallenges === "object" ? raw.otpChallenges : {}
    };
  } catch (_) {
    return createInitialStore();
  }
}

function saveStore(store) {
  try {
    const safeCopy = {
      contacts: Array.isArray(store.contacts) ? store.contacts.slice(-500) : [],
      messages: Array.isArray(store.messages) ? store.messages.slice(-1000) : [],
      radio: store.radio || DEFAULT_RADIO,
      otpChallenges: store.otpChallenges || {}
    };
    fs.writeFileSync(DATA_FILE, JSON.stringify(safeCopy, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to save store:", err.message);
  }
}

function cleanSanadCode(raw = "") {
  return String(raw || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[^\d]/g, "");
}

function isValid88Format(num) {
  return /^88\d{4,12}$/.test(cleanSanadCode(num));
}

function hashCode(code, salt) {
  return crypto.createHash("sha256").update(`${salt}:${String(code).trim()}`).digest("hex");
}

function getMailTransport() {
  if (!nodemailer) return null;
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const port = Number(process.env.SMTP_PORT || 587);
  if (!host || !user || !pass) return null;
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass }
  });
}

async function dispatchOtpEmail(toEmail, code, name) {
  const transport = getMailTransport();
  const fromAddr = process.env.SMTP_FROM || process.env.SMTP_USER || "no-reply@sanad.local";

  if (!transport) {
    // في حال عدم ضبط متغيرات SMTP على الخادم بعد: نُرجع إشعاراً واضحاً دون ادعاء إرسال بريد حقيقي
    return {
      sent: false,
      reason: "SMTP_NOT_CONFIGURED",
      devHint: process.env.ALLOW_DEV_OTP_LOG === "true" ? code : undefined
    };
  }

  await transport.sendMail({
    from: `"منظومة سَنَد | SANAD" <${fromAddr}>`,
    to: toEmail,
    subject: "كود تفعيل بطاقة منظومة سَنَد (SANAD)",
    text: `مرحباً ${name || "مشترك سَنَد"}،\n\nكود التحقق الخاص بك لتفعيل بطاقتك في منظومة سَنَد هو: ${code}\nصالح لمدة 10 دقائق.\n\nإذا لم تطلب هذا الكود، يمكنك تجاهل الرسالة.`,
    html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.7">
      <h3>منظومة سَنَد | SANAD</h3>
      <p>مرحباً <strong>${name || "مشترك سَنَد"}</strong>،</p>
      <p>كود التحقق الخاص بك لتفعيل البطاقة هو:</p>
      <div style="font-size:24px;font-weight:bold;letter-spacing:4px;padding:10px 16px;background:#eef2f7;display:inline-block;border-radius:8px;">${code}</div>
      <p style="color:#555;font-size:13px;">الكود صالح لمدة 10 دقائق.</p>
    </div>`
  });

  return { sent: true };
}

const store = loadStore();
const app = express();
app.use(express.json({ limit: "8mb" }));

// السماح بـ CORS عند استخدام خادم احتياطي خارجي
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// خدمة الملفات الثابتة (مثل index.html ومقاطع /radio/*.mp3)
app.use(express.static(__dirname));
app.get("/", (req, res) => {
  const indexPath = path.join(__dirname, "index.html");
  if (fs.existsSync(indexPath)) return res.sendFile(indexPath);
  res.status(200).send("SANAD Server is running.");
});

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

function broadcastWs(payload) {
  const raw = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      try { client.send(raw); } catch (_) {}
    }
  });
}

wss.on("connection", (ws) => {
  ws.sanadId = "";
  ws.on("message", (buf) => {
    let msg = null;
    try { msg = JSON.parse(String(buf)); } catch (_) { return; }
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "ping") {
      try { ws.send(JSON.stringify({ type: "pong", ts: Date.now() })); } catch (_) {}
      return;
    }

    if (msg.type === "register_sanad") {
      ws.sanadId = cleanSanadCode(msg.sanadId || "");
      return;
    }

    if (["webrtc_offer", "webrtc_answer", "webrtc_ice", "call_signal"].includes(msg.type)) {
      const targetCode = cleanSanadCode(msg.to || "");
      wss.clients.forEach((client) => {
        if (client !== ws && client.readyState === WebSocket.OPEN) {
          if (!targetCode || !client.sanadId || client.sanadId === targetCode) {
            try { client.send(JSON.stringify(msg)); } catch (_) {}
          }
        }
      });
    }
  });
});

// 1) طلب إرسال كود تحقق إلى البريد الإلكتروني
app.post("/api/otp/request", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const name = String(req.body?.name || "").trim();
  if (!email || !email.includes("@") || !email.includes(".")) {
    return res.status(400).json({ ok: false, error: "INVALID_EMAIL" });
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const challengeId = "otp_" + crypto.randomBytes(8).toString("hex");
  const salt = crypto.randomBytes(8).toString("hex");
  const expiresAt = Date.now() + 10 * 60 * 1000;

  store.otpChallenges[challengeId] = {
    email,
    salt,
    hash: hashCode(code, salt),
    expiresAt,
    verified: false
  };
  saveStore(store);

  try {
    const mailResult = await dispatchOtpEmail(email, code, name);
    if (!mailResult.sent) {
      return res.status(503).json({
        ok: false,
        error: mailResult.reason,
        message: "خدمة البريد الإلكتروني غير مفعّلة على الخادم بعد (SMTP_HOST / SMTP_USER / SMTP_PASS)."
      });
    }
    return res.json({ ok: true, challengeId, expiresAt });
  } catch (err) {
    console.error("OTP send error:", err.message);
    return res.status(500).json({ ok: false, error: "MAIL_DISPATCH_FAILED" });
  }
});

// 2) التحقق من الكود الذي أدخله المستخدم من بريده
app.post("/api/otp/verify", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const code = String(req.body?.code || "").trim();
  const challengeId = String(req.body?.challengeId || "").trim();

  if (!email || !code) {
    return res.status(400).json({ ok: false, verified: false, error: "MISSING_FIELDS" });
  }

  const entry = challengeId ? store.otpChallenges[challengeId] : null;
  if (!entry || entry.email !== email || Date.now() > Number(entry.expiresAt || 0)) {
    return res.status(400).json({ ok: false, verified: false, error: "INVALID_OR_EXPIRED_OTP" });
  }

  const valid = hashCode(code, entry.salt) === entry.hash;
  if (!valid) {
    return res.status(400).json({ ok: false, verified: false, error: "WRONG_CODE" });
  }

  entry.verified = true;
  saveStore(store);
  return res.json({ ok: true, verified: true });
});

// 3) جهات الاتصال والبطاقات الموثّقة (88...)
app.get("/api/contacts", (req, res) => {
  res.json({ ok: true, contacts: store.contacts });
});

app.post("/api/contacts/verify", (req, res) => {
  const code = cleanSanadCode(req.body?.sanadCode || "");
  if (!isValid88Format(code)) {
    return res.json({ ok: true, verified: false });
  }
  const exists = store.contacts.some((c) => cleanSanadCode(c.sanadCode) === code);
  res.json({ ok: true, verified: exists || code === SUPPORT_NUMBER });
});

app.post("/api/contacts/upsert", (req, res) => {
  const code = cleanSanadCode(req.body?.sanadCode || "");
  if (!isValid88Format(code)) {
    return res.status(400).json({ ok: false, error: "INVALID_88_CODE" });
  }

  const name = String(req.body?.name || code).trim();
  const tier = String(req.body?.tier || "TIER_2_5").trim();
  const source = String(req.body?.source || "sanad_88").trim();

  const idx = store.contacts.findIndex((c) => cleanSanadCode(c.sanadCode) === code);
  const contactObj = {
    sanadCode: code,
    name,
    tier,
    source,
    updatedAt: new Date().toISOString()
  };

  if (idx >= 0) store.contacts[idx] = { ...store.contacts[idx], ...contactObj };
  else store.contacts.unshift(contactObj);

  saveStore(store);
  broadcastWs({ type: "contact_updated", contact: contactObj });
  res.json({ ok: true, contact: contactObj });
});

// 4) الحالة والرسائل
app.get("/api/state", (req, res) => {
  const viewer = cleanSanadCode(req.query?.sanadId || "");
  const visibleMessages = store.messages.filter((m) => {
    if (m.threadId === "direct") {
      if (!viewer) return false;
      return cleanSanadCode(m.senderId) === viewer || cleanSanadCode(m.recipientPhone) === viewer;
    }
    return true;
  });
  res.json({
    ok: true,
    messages: visibleMessages.slice(-250),
    radio: store.radio
  });
});

app.post("/api/messages/send", (req, res) => {
  const b = req.body || {};
  const msg = {
    id: String(b.id || ("m-" + Date.now())),
    threadId: String(b.threadId || "direct"),
    roomCode: String(b.roomCode || ""),
    senderId: cleanSanadCode(b.senderId || ""),
    senderName: String(b.senderName || b.senderId || ""),
    recipientPhone: b.recipientPhone ? cleanSanadCode(b.recipientPhone) : "",
    text: String(b.text || ""),
    audioUrl: String(b.audioUrl || ""),
    attachName: String(b.attachName || ""),
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  };

  store.messages.push(msg);
  saveStore(store);
  broadcastWs({ type: "new_message", message: msg });
  res.json({ ok: true, message: msg });
});

// 5) إشارات المكالمات
app.post("/api/calls/signal", (req, res) => {
  const signal = req.body || {};
  broadcastWs({ type: "call_signal", signal });
  res.json({ ok: true });
});

// 6) حالة الراديو
app.get("/api/radio/state", (req, res) => {
  res.json({ ok: true, radio: store.radio });
});

app.post("/api/radio/state", (req, res) => {
  const live = typeof req.body?.live === "boolean" ? req.body.live : store.radio.live;
  const activeIndex = Number.isFinite(Number(req.body?.activeIndex))
    ? Number(req.body.activeIndex)
    : store.radio.activeIndex;

  store.radio = {
    ...store.radio,
    live,
    activeIndex
  };
  saveStore(store);
  broadcastWs({ type: "radio_state", radio: store.radio });
  res.json({ ok: true, radio: store.radio });
});

// 7) مساعد الذكاء الاصطناعي (عبر Gemini API عند ضبط GEMINI_API_KEY)
app.post("/api/ai/chat", async (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  if (!prompt) {
    return res.status(400).json({ ok: false, error: "EMPTY_PROMPT" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || typeof fetch !== "function") {
    return res.json({
      ok: true,
      reply: "تم استلام سؤالك. لضبط الردود الفورية من الذكاء الاصطناعي، أضف المتغير GEMINI_API_KEY في إعدادات بيئة الخادم."
    });
  }

  try {
    const modelName = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const r = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: `أنت مساعد منظومة سَنَد (SANAD). أجب بوضوح ودقة وباللغة نفسها للسؤال:\n${prompt}` }]
          }
        ]
      })
    });

    const data = await r.json().catch(() => null);
    const replyText =
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
      "تعذر استخراج رد نصي من نموذج الذكاء الاصطناعي حالياً.";

    return res.json({ ok: true, reply: replyText });
  } catch (err) {
    console.error("AI chat error:", err.message);
    return res.json({
      ok: true,
      reply: "حدث تعثر مؤقت أثناء الاتصال بخدمة الذكاء الاصطناعي؛ يرجى المحاولة مرة أخرى."
    });
  }
});

server.listen(PORT, () => {
  console.log(`SANAD server listening on port ${PORT}`);
});
