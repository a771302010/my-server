/**
 * SANAD Server — منظومة سَنَد (خادم منضبط ومفصول المسارات)
 * - واجهة العملاء: / و /client (معزولة عن واجهة الاستوديو والإدارة)
 * - استوديو سَنَد: /studio (مفصول مسارياً)
 * - الإدارة: /admin (مسار مستقل)
 * - إرسال OTP حقيقي عبر SMTP + مزامنة فورية عبر WebSocket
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
const APP_DIR = __dirname;

// تحديد جذر المستودع بدقة سواء كان السيرفر داخل /server أو /sanad-unified-studio/server
const REPO_ROOT = fs.existsSync(path.join(APP_DIR, "public"))
  ? APP_DIR
  : fs.existsSync(path.join(APP_DIR, "../public"))
  ? path.resolve(APP_DIR, "..")
  : path.resolve(APP_DIR, "../..");

const CLIENT_PUBLIC_DIR = path.join(REPO_ROOT, "public");
const STUDIO_WEB_DIR = fs.existsSync(path.join(REPO_ROOT, "sanad-unified-studio", "studio-web"))
  ? path.join(REPO_ROOT, "sanad-unified-studio", "studio-web")
  : path.resolve(APP_DIR, "../studio-web");

const STORE_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : APP_DIR;
const DATA_FILE = path.join(STORE_DIR, "sanad-store.json");
const SUPPORT_NUMBER = "88888888";

const DEFAULT_RADIO = {
  live: true,
  activeIndex: 0,
  tracks: [
    { id: "t1", title: "راديو سَنَد — البث المباشر", url: "/radio/track-01.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-01.mp3" },
    { id: "t2", title: "راديو سَنَد — البث المباشر", url: "/radio/track-02.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-02.mp3" },
    { id: "t3", title: "راديو سَنَد — البث المباشر", url: "/radio/track-03.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-03.mp3" },
    { id: "t4", title: "راديو سَنَد — البث المباشر", url: "/radio/track-04.mp3", fallbackUrl: "https://my-server-t0s5.onrender.com/radio/track-04.mp3" }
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
    radio: {
      live: DEFAULT_RADIO.live,
      activeIndex: DEFAULT_RADIO.activeIndex,
      tracks: DEFAULT_RADIO.tracks.map((t) => ({ ...t }))
    },
    otpChallenges: {}
  };
}

function loadStore() {
  const init = createInitialStore();
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true });
    if (!fs.existsSync(DATA_FILE)) {
      saveStore(init);
      return init;
    }
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    return {
      contacts: Array.isArray(raw?.contacts) && raw.contacts.length ? raw.contacts : init.contacts,
      messages: Array.isArray(raw?.messages) ? raw.messages : [],
      radio:
        raw?.radio && Array.isArray(raw.radio.tracks) && raw.radio.tracks.length
          ? {
              live: typeof raw.radio.live === "boolean" ? raw.radio.live : true,
              activeIndex: Number.isFinite(Number(raw.radio.activeIndex)) ? Number(raw.radio.activeIndex) : 0,
              tracks: raw.radio.tracks.map((t, i) => ({
                id: String(t.id || `t${i + 1}`),
                title: String(t.title || "راديو سَنَد — البث المباشر"),
                url: String(t.url || DEFAULT_RADIO.tracks[i % DEFAULT_RADIO.tracks.length].url),
                fallbackUrl: String(t.fallbackUrl || DEFAULT_RADIO.tracks[i % DEFAULT_RADIO.tracks.length].fallbackUrl || "")
              }))
            }
          : init.radio,
      otpChallenges: raw?.otpChallenges && typeof raw.otpChallenges === "object" ? raw.otpChallenges : {}
    };
  } catch (_) {
    return init;
  }
}

function saveStore(store) {
  try {
    fs.mkdirSync(STORE_DIR, { recursive: true });
    const safeCopy = {
      contacts: Array.isArray(store.contacts) ? store.contacts.slice(-500) : [],
      messages: Array.isArray(store.messages) ? store.messages.slice(-1000) : [],
      radio: store.radio || createInitialStore().radio,
      otpChallenges: store.otpChallenges || {}
    };
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(safeCopy, null, 2), "utf8");
    fs.renameSync(tmpFile, DATA_FILE);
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
  const host = String(process.env.SMTP_HOST || "").trim();
  const user = String(process.env.SMTP_USER || "").trim();
  const pass = String(process.env.SMTP_PASS || "").trim();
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
  const fromAddr = String(process.env.SMTP_FROM || process.env.SMTP_USER || "").trim();

  if (!transport || !fromAddr) {
    return { sent: false, reason: "SMTP_NOT_CONFIGURED" };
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

function resolveClientHtml() {
  const candidates = [
    path.join(CLIENT_PUBLIC_DIR, "index.html"),
    path.join(CLIENT_PUBLIC_DIR, "client.html"),
    path.join(APP_DIR, "index.html"),
    path.join(APP_DIR, "client.html"),
    path.join(REPO_ROOT, "index.html"),
    path.join(REPO_ROOT, "client.html")
  ];
  return candidates.find((p) => fs.existsSync(p)) || "";
}

function resolveStudioHtml() {
  const candidates = [
    path.join(STUDIO_WEB_DIR, "studio.html"),
    path.join(STUDIO_WEB_DIR, "studio-v28-index.html"),
    path.join(STUDIO_WEB_DIR, "index.html"),
    path.join(APP_DIR, "studio.html")
  ];
  return candidates.find((p) => fs.existsSync(p)) || "";
}

const store = loadStore();
const app = express();
app.use(express.json({ limit: "10mb" }));

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(204);

  const p = req.path.toLowerCase();
  if ((p.includes("admin.html") || p.includes("sanad-studio.html") || p.includes("studio-v28")) && !p.startsWith("/studio")) {
    return res.status(403).json({ ok: false, error: "FORBIDDEN_PATH" });
  }
  next();
});

// 1) مسار استوديو سَنَد المعزول (/studio)
if (fs.existsSync(STUDIO_WEB_DIR)) {
  app.use("/studio", express.static(STUDIO_WEB_DIR, { index: false }));
}
app.get(["/studio", "/studio/"], (req, res) => {
  const studioHtml = resolveStudioHtml();
  if (studioHtml) return res.sendFile(studioHtml);
  res.status(404).send("SANAD Studio interface not found.");
});

// 2) مسار الإدارة المستقل (/admin)
app.get(["/admin", "/admin.html"], (req, res) => {
  const adminFile = path.join(CLIENT_PUBLIC_DIR, "admin.html");
  if (!fs.existsSync(adminFile)) return res.status(404).send("Admin page not found.");
  return res.sendFile(adminFile);
});

// 3) ملفات العملاء والراديو فقط
if (fs.existsSync(path.join(CLIENT_PUBLIC_DIR, "radio"))) {
  app.use("/radio", express.static(path.join(CLIENT_PUBLIC_DIR, "radio")));
}
if (fs.existsSync(path.join(CLIENT_PUBLIC_DIR, "client"))) {
  app.use("/client-assets", express.static(path.join(CLIENT_PUBLIC_DIR, "client")));
}
if (fs.existsSync(CLIENT_PUBLIC_DIR)) {
  app.use(express.static(CLIENT_PUBLIC_DIR, { index: false }));
}
app.use(express.static(APP_DIR, { index: false }));

// 4) واجهة العملاء الرئيسية (/ و /client)
app.get(["/", "/client", "/client.html", "/index.html"], (req, res) => {
  const htmlPath = resolveClientHtml();
  if (htmlPath) return res.sendFile(htmlPath);
  res.status(200).send("SANAD Client Server is running.");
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
  ws.presenceMode = "online";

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
      ws.presenceMode = ["online", "hidden", "offline"].includes(msg.mode) ? msg.mode : "online";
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

// 1) طلب إرسال كود تحقق عبر البريد الإلكتروني
app.post("/api/otp/request", async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const name = String(req.body?.name || "").trim();
  const tier = String(req.body?.tier || "TIER_10_VIP").trim();

  if (!email || !email.includes("@") || !email.includes(".")) {
    return res.status(400).json({ ok: false, error: "INVALID_EMAIL" });
  }

  const code = String(Math.floor(100000 + Math.random() * 900000));
  const challengeId = "otp_" + crypto.randomBytes(8).toString("hex");
  const salt = crypto.randomBytes(8).toString("hex");
  const expiresAt = Date.now() + 10 * 60 * 1000;

  Object.keys(store.otpChallenges).forEach((k) => {
    if (Number(store.otpChallenges[k]?.expiresAt || 0) < Date.now()) {
      delete store.otpChallenges[k];
    }
  });

  store.otpChallenges[challengeId] = {
    email,
    name,
    tier,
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
        message: "SMTP mail service is not configured on the server."
      });
    }
    return res.json({ ok: true, challengeId, expiresAt });
  } catch (err) {
    console.error("OTP dispatch error:", err.message);
    return res.status(500).json({ ok: false, error: "MAIL_DISPATCH_FAILED" });
  }
});

// 2) تأكيد كود التحقق المرسل للبريد
app.post("/api/otp/verify", (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const code = String(req.body?.code || "").trim();
  const challengeId = String(req.body?.challengeId || "").trim();

  if (!email || !code || !challengeId) {
    return res.status(400).json({ ok: false, verified: false, error: "MISSING_FIELDS" });
  }

  const entry = store.otpChallenges[challengeId];
  if (!entry || entry.email !== email || Date.now() > Number(entry.expiresAt || 0)) {
    return res.status(400).json({ ok: false, verified: false, error: "INVALID_OR_EXPIRED_OTP" });
  }

  const verified = hashCode(code, entry.salt) === entry.hash;
  if (!verified) {
    return res.status(400).json({ ok: false, verified: false, error: "WRONG_CODE" });
  }

  entry.verified = true;
  saveStore(store);
  return res.json({ ok: true, verified: true });
});

// 3) البطاقات وجهات الاتصال (88...)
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
  const country = String(req.body?.country || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const tier = String(req.body?.tier || "TIER_2_5").trim();
  const source = String(req.body?.source || "sanad_card_88").trim();

  const idx = store.contacts.findIndex((c) => cleanSanadCode(c.sanadCode) === code);
  const contactObj = {
    sanadCode: code,
    name,
    country,
    email,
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
    id: String(b.id || ("m-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6))),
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

// 5) إشارات المكالمات والبث المباشر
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

// 7) مساعد الذكاء الاصطناعي
app.post("/api/ai/chat", async (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  const lang = req.body?.lang === "en" ? "en" : "ar";

  if (!prompt) {
    return res.status(400).json({ ok: false, error: "EMPTY_PROMPT" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || typeof fetch !== "function") {
    return res.json({
      ok: true,
      reply:
        lang === "en"
          ? "Request received. Set GEMINI_API_KEY on the server environment to enable live AI replies."
          : "تم استلام سؤالك. لضبط الردود الفورية من الذكاء الاصطناعي، أضف المتغير GEMINI_API_KEY في إعدادات بيئة الخادم."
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
            parts: [
              {
                text:
                  lang === "en"
                    ? `You are the SANAD (منظومة سَنَد) assistant. Reply clearly and concisely:\n${prompt}`
                    : `أنت مساعد منظومة سَنَد (SANAD). أجب بوضوح ودقة:\n${prompt}`
              }
            ]
          }
        ]
      })
    });

    const data = await r.json().catch(() => null);
    const replyText =
      data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() ||
      (lang === "en"
        ? "Could not extract a response from the AI model right now."
        : "تعذر استخراج رد نصي من نموذج الذكاء الاصطناعي حالياً.");

    return res.json({ ok: true, reply: replyText });
  } catch (err) {
    console.error("AI chat error:", err.message);
    return res.json({
      ok: true,
      reply:
        lang === "en"
          ? "Temporary error connecting to the AI service; please try again."
          : "حدث تعثر مؤقت أثناء الاتصال بخدمة الذكاء الاصطناعي؛ يرجى المحاولة مرة أخرى."
    });
  }
});

server.listen(PORT, () => {
  console.log(`SANAD server listening on port ${PORT}`);
});
