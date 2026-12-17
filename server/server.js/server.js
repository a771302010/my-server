const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const { WebSocketServer } = require("ws");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "sanad-store.json");

// إعدادات الذكاء الاصطناعي (قابلة للضبط عبر متغيرات البيئة)
const LLM_API_URL = String(process.env.LLM_API_URL || "https://api.openai.com/v1/chat/completions").trim();
const LLM_API_KEY = String(process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || "").trim();
const LLM_MODEL = String(process.env.LLM_MODEL || "gpt-4o-mini").trim();
const LLM_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 15000);

app.use(express.json({ limit: "15mb" }));
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const SUPPORT_NUMBER = "88888888";

function clean88(raw = "") {
  return String(raw || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[^\d]/g, "");
}

function isValid88(raw = "") {
  return /^88\d{4,12}$/.test(clean88(raw));
}

function defaultStore() {
  return {
    contacts: [
      { sanadCode: SUPPORT_NUMBER, name: "الدعم والسنترال SANAD", tier: "TIER_10_VIP", source: "system" }
    ],
    messages: [],
    challenges: {},
    aiHistories: {},
    radio: {
      live: true,
      activeIndex: 0,
      tracks: [
        { id: "t1", title: "راديو سَنَد — البث المباشر", url: "/radio/track-01.mp3" },
        { id: "t2", title: "راديو سَنَد — البث المباشر", url: "/radio/track-02.mp3" },
        { id: "t3", title: "راديو سَنَد — البث المباشر", url: "/radio/track-03.mp3" },
        { id: "t4", title: "راديو سَنَد — البث المباشر", url: "/radio/track-04.mp3" }
      ]
    }
  };
}

let store = defaultStore();

function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
      if (parsed && typeof parsed === "object") {
        store = {
          ...defaultStore(),
          ...parsed,
          contacts: Array.isArray(parsed.contacts) && parsed.contacts.length
            ? parsed.contacts
            : defaultStore().contacts,
          messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-500) : [],
          challenges: parsed.challenges && typeof parsed.challenges === "object" ? parsed.challenges : {},
          aiHistories: parsed.aiHistories && typeof parsed.aiHistories === "object" ? parsed.aiHistories : {}
        };
      }
    }
  } catch (err) {
    console.error("Failed to load store:", err.message);
  }
}

function saveStore() {
  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to save store:", err.message);
  }
}

function ensureUnique88(preferredCode, tier = "TIER_2_5") {
  const used = new Set(store.contacts.map((c) => clean88(c.sanadCode)));
  used.add(SUPPORT_NUMBER);

  let candidate = clean88(preferredCode);
  if (isValid88(candidate) && !used.has(candidate)) {
    return candidate;
  }

  for (let i = 0; i < 50; i += 1) {
    if (tier === "TIER_10_VIP") {
      const d = String(Math.floor(10 + Math.random() * 89));
      candidate = `8888${d}${d}`;
    } else if (tier === "TIER_5") {
      candidate = `888${String(Math.floor(100 + Math.random() * 899))}`;
    } else {
      candidate = `88${String(Math.floor(100000 + Math.random() * 899999))}`;
    }
    if (isValid88(candidate) && !used.has(candidate)) return candidate;
  }
  return `88${Date.now().toString().slice(-8)}`;
}

// دوال الذكاء الاصطناعي (AI Engine)
function buildSystemPrompt(mode = "chat", lang = "ar", sanadId = "") {
  const langRule = lang === "en"
    ? "Reply clearly in English unless the user writes in Arabic."
    : "أجب بلغة عربية واضحة ومباشرة ومهنية، واحتفظ بالمصطلحات التقنية بدقة.";

  const identityNote = sanadId
    ? `المستخدم الحالي يحمل رقم سَنَد: ${sanadId}.`
    : "المستخدم يتصفح منظومة سَنَد.";

  if (mode === "summarize") {
    return `أنت مساعد ذكي داخل منظومة سَنَد الرقمية (SANAD). مهمتك تلخيص النصوص أو المحادثات بدقة وبنقاط مختصرة وواضحة دون إضافة معلومات غير موجودة. ${identityNote} ${langRule}`;
  }
  if (mode === "draft") {
    return `أنت مساعد صياغة ذكي داخل منظومة سَنَد الرقمية (SANAD). مهمتك صياغة رسائل وإعلانات وردود منظمة وواضحة بحسب المطلوب. ${identityNote} ${langRule}`;
  }
  if (mode === "smart_reply") {
    return `أنت مساعد ردود ذكية داخل منظومة سَنَد الرقمية (SANAD). اقترح ردوداً عملية ومناسبة للرسالة أو السياق المعطى. ${identityNote} ${langRule}`;
  }
  return `أنت المساعد الذكي الرسمي لمنظومة سَنَد الرقمية (SANAD) — منصة التواصل والبطاقات الرقمية 88، الغرف المغلقة، والمكالمات الصوتية والمرئية. ساعد المستخدم بإجابات دقيقة وعملية. ${identityNote} ${langRule}`;
}

function buildLocalFallbackReply(prompt, mode = "chat", lang = "ar") {
  const clean = String(prompt || "").trim();
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  if (mode === "summarize") {
    const keyPoints = lines.slice(0, 5).map((l, idx) => `${idx + 1}. ${l.slice(0, 140)}`);
    if (lang === "en") {
      return `Summary (local mode):\n${keyPoints.join("\n") || clean.slice(0, 240)}`;
    }
    return `ملخص سريع (الوضع المحلي — فعّل LLM_API_KEY للتحليل العميق):\n${keyPoints.join("\n") || clean.slice(0, 240)}`;
  }

  if (mode === "draft") {
    if (lang === "en") {
      return `Draft message:\n${clean}\n\n— Sent via SANAD`;
    }
    return `مسودة مقترحة:\n${clean}\n\n— منظومة سَنَد (SANAD)`;
  }

  if (mode === "smart_reply") {
    if (lang === "en") {
      return `Suggested replies:\n1) Got it, thank you.\n2) Let's review this and follow up shortly.\n3) Please share more details.`;
    }
    return `ردود مقترحة:\n1) تم الاستلام، يعطيك العافية.\n2) واضح، سنراجع التفاصيل ونتابع معك قريباً.\n3) يرجى تزويدي بتفاصيل إضافية لإتمام اللازم.`;
  }

  if (lang === "en") {
    return `SANAD AI received: "${clean.slice(0, 240)}". Connect LLM_API_URL and LLM_API_KEY on the server for full cloud AI responses.`;
  }
  return `مساعد سَنَد الذكي استلم طلبك: "${clean.slice(0, 240)}".\nللحصول على ردود نموذج ذكاء اصطناعي سحابي متكامل، اضبط متغيري البيئة LLM_API_URL وLLM_API_KEY في إعدادات الخادم.`;
}

async function callExternalLlm({ prompt, mode, lang, sanadId, history }) {
  if (!LLM_API_KEY || !LLM_API_URL) {
    return { text: buildLocalFallbackReply(prompt, mode, lang), provider: "local_fallback" };
  }

  const systemPrompt = buildSystemPrompt(mode, lang, sanadId);
  const safeHistory = Array.isArray(history)
    ? history
        .slice(-8)
        .filter((m) => m && typeof m.text === "string" && m.text.trim())
        .map((m) => ({
          role: m.role === "user" ? "user" : "assistant",
          content: String(m.text).slice(0, 2000)
        }))
    : [];

  const userContent = mode === "summarize"
    ? `لخّص النص التالي بدقة:\n\n${prompt}`
    : mode === "draft"
      ? `صِغ رسالة واضحة بناءً على هذا الطلب:\n\n${prompt}`
      : mode === "smart_reply"
        ? `اقترح 3 ردود مناسبة ومختصرة لهذا المحتوى:\n\n${prompt}`
        : prompt;

  const messages = [
    { role: "system", content: systemPrompt },
    ...safeHistory,
    { role: "user", content: String(userContent).slice(0, 4000) }
  ];

  try {
    const res = await fetch(LLM_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LLM_API_KEY}`
      },
      body: JSON.stringify({
        model: LLM_MODEL,
        messages,
        temperature: 0.4,
        max_tokens: 900
      }),
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS)
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => "");
      console.error("LLM API HTTP error:", res.status, errBody.slice(0, 200));
      return { text: buildLocalFallbackReply(prompt, mode, lang), provider: "local_fallback" };
    }

    const data = await res.json().catch(() => null);
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === "string" && content.trim()) {
      return { text: content.trim(), provider: LLM_MODEL };
    }
    return { text: buildLocalFallbackReply(prompt, mode, lang), provider: "local_fallback" };
  } catch (err) {
    console.error("LLM request failed:", err.message);
    return { text: buildLocalFallbackReply(prompt, mode, lang), provider: "local_fallback" };
  }
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const socketMeta = new Map();

function broadcastWs(payload, predicate = null) {
  const raw = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState !== 1) return;
    if (typeof predicate === "function") {
      const meta = socketMeta.get(client) || {};
      if (!predicate(meta)) return;
    }
    try { client.send(raw); } catch (_) {}
  });
}

function getOnlineSanadIds() {
  const ids = new Set([SUPPORT_NUMBER]);
  wss.clients.forEach((client) => {
    if (client.readyState !== 1) return;
    const meta = socketMeta.get(client);
    if (meta && isValid88(meta.sanadId) && meta.mode !== "hidden" && meta.mode !== "offline") {
      ids.add(clean88(meta.sanadId));
    }
  });
  return Array.from(ids);
}

wss.on("connection", (ws) => {
  socketMeta.set(ws, { sanadId: "", mode: "online" });

  ws.on("message", (rawData) => {
    let msg = null;
    try { msg = JSON.parse(String(rawData || "")); } catch (_) { return; }
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "ping") {
      try { ws.send(JSON.stringify({ type: "pong", ts: Date.now() })); } catch (_) {}
      return;
    }

    if (msg.type === "register_sanad") {
      const sid = clean88(msg.sanadId || "");
      const mode = ["online", "hidden", "offline"].includes(msg.mode) ? msg.mode : "online";
      socketMeta.set(ws, { sanadId: sid, mode });
      if (isValid88(sid)) {
        broadcastWs({
          type: "peer_presence",
          sanadId: sid,
          online: mode === "online"
        });
      }
      return;
    }

    if (["webrtc_offer", "webrtc_answer", "webrtc_ice", "call_signal"].includes(msg.type)) {
      const target = clean88(msg.to || msg.signal?.to || "");
      broadcastWs(msg, (meta) => !target || clean88(meta.sanadId) === target);
    }
  });

  ws.on("close", () => {
    const meta = socketMeta.get(ws);
    socketMeta.delete(ws);
    if (meta && isValid88(meta.sanadId)) {
      const stillOnline = getOnlineSanadIds().includes(clean88(meta.sanadId));
      if (!stillOnline) {
        broadcastWs({ type: "peer_presence", sanadId: clean88(meta.sanadId), online: false });
      }
    }
  });
});

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    service: "SANAD",
    aiConfigured: Boolean(LLM_API_KEY && LLM_API_URL),
    time: new Date().toISOString()
  });
});

app.get("/api/state", (req, res) => {
  const sanadId = clean88(req.query.sanadId || "");
  const visibleMessages = store.messages.filter((m) => {
    if (!sanadId) return true;
    const threadId = String(m.threadId || "direct");
    if (threadId !== "direct") return true;
    return clean88(m.senderId) === sanadId || clean88(m.recipientPhone) === sanadId;
  });
  res.json({
    ok: true,
    messages: visibleMessages.slice(-200),
    onlineIds: getOnlineSanadIds(),
    radio: store.radio
  });
});

app.get("/api/contacts", (req, res) => {
  res.json({ ok: true, contacts: store.contacts });
});

app.post("/api/contacts/verify", (req, res) => {
  const code = clean88(req.body?.sanadCode || "");
  if (!isValid88(code)) {
    return res.status(400).json({ ok: false, verified: false, error: "Invalid 88 number" });
  }
  const found = store.contacts.find((c) => clean88(c.sanadCode) === code);
  res.json({ ok: true, verified: Boolean(found), contact: found || null });
});

app.post("/api/contacts/upsert", (req, res) => {
  const body = req.body || {};
  const tier = String(body.tier || "TIER_2_5");
  const code = ensureUnique88(body.sanadCode, tier);
  const name = String(body.name || code).trim() || code;

  const existingIdx = store.contacts.findIndex((c) => clean88(c.sanadCode) === code);
  const contactObj = {
    sanadCode: code,
    name,
    country: String(body.country || "YE").trim().toUpperCase(),
    email: String(body.email || "").trim(),
    phone: clean88(body.phone || ""),
    tier,
    source: String(body.source || "sanad_88"),
    updatedAt: new Date().toISOString()
  };

  if (existingIdx >= 0) {
    store.contacts[existingIdx] = { ...store.contacts[existingIdx], ...contactObj };
  } else {
    store.contacts.unshift(contactObj);
  }
  saveStore();
  broadcastWs({ type: "contact_updated", contact: contactObj });
  res.json({ ok: true, contact: contactObj });
});

app.post("/api/otp/request", (req, res) => {
  const body = req.body || {};
  const channel = body.channel === "phone" ? "phone" : "email";
  const target = channel === "phone"
    ? clean88(body.phone || "")
    : String(body.email || "").trim();

  if (!target) {
    return res.status(400).json({ ok: false, error: "Missing OTP target" });
  }

  const challengeId = "otp_" + crypto.randomBytes(6).toString("hex");
  const code = String(Math.floor(100000 + Math.random() * 900000));
  store.challenges[challengeId] = {
    channel,
    target,
    code,
    expiresAt: Date.now() + 10 * 60 * 1000
  };
  saveStore();

  const exposeDevCode = process.env.EXPOSE_DEV_OTP !== "false";
  res.json({
    ok: true,
    delivered: true,
    challengeId,
    ...(exposeDevCode ? { devCode: code } : {})
  });
});

app.post("/api/otp/verify", (req, res) => {
  const body = req.body || {};
  const challengeId = String(body.challengeId || "");
  const code = String(body.code || "").trim();
  const channel = body.channel === "phone" ? "phone" : "email";
  const target = channel === "phone"
    ? clean88(body.phone || "")
    : String(body.email || "").trim();

  const ch = store.challenges[challengeId];
  if (!ch || Date.now() > ch.expiresAt) {
    return res.status(400).json({ ok: false, verified: false, error: "OTP expired or not found" });
  }
  const targetMatches = !target || ch.target === target;
  if (ch.code !== code || !targetMatches) {
    return res.status(400).json({ ok: false, verified: false, error: "Invalid OTP code" });
  }

  delete store.challenges[challengeId];
  saveStore();
  res.json({ ok: true, verified: true });
});

app.post("/api/messages/send", (req, res) => {
  const body = req.body || {};
  const senderId = clean88(body.senderId || body.senderName || "");
  const recipientPhone = clean88(body.recipientPhone || "");
  const text = String(body.text || "").trim();
  const audioUrl = String(body.audioUrl || "");
  const attachName = String(body.attachName || "");

  if (!text && !audioUrl && !attachName) {
    return res.status(400).json({ ok: false, error: "Empty message" });
  }

  const record = {
    id: String(body.id || ("m-" + Date.now() + "-" + crypto.randomBytes(3).toString("hex"))),
    threadId: String(body.threadId || "direct"),
    roomCode: String(body.roomCode || ""),
    senderId,
    recipientPhone,
    text,
    audioUrl,
    attachName,
    createdAt: new Date().toISOString(),
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  };

  store.messages.push(record);
  store.messages = store.messages.slice(-500);
  saveStore();

  broadcastWs({ type: "new_message", message: record }, (meta) => {
    if (record.threadId === "direct") {
      const sid = clean88(meta.sanadId);
      return !sid || sid === senderId || sid === recipientPhone;
    }
    return true;
  });

  res.json({ ok: true, message: record });
});

app.post("/api/messages/delete", (req, res) => {
  const messageId = String(req.body?.messageId || "");
  if (!messageId) return res.status(400).json({ ok: false, error: "Missing messageId" });
  store.messages = store.messages.filter((m) => String(m.id) !== messageId);
  saveStore();
  broadcastWs({ type: "message_deleted", messageId });
  res.json({ ok: true, deletedId: messageId });
});

app.post("/api/calls/signal", (req, res) => {
  const signal = req.body || {};
  const target = clean88(signal.to || "");
  broadcastWs({ type: "call_signal", signal }, (meta) => !target || clean88(meta.sanadId) === target);
  res.json({ ok: true });
});

app.get("/api/radio/state", (req, res) => {
  res.json({ ok: true, radio: store.radio });
});

app.post("/api/radio/state", (req, res) => {
  const body = req.body || {};
  if (typeof body.live === "boolean") store.radio.live = body.live;
  if (typeof body.activeIndex === "number" && body.activeIndex >= 0) {
    store.radio.activeIndex = Math.floor(body.activeIndex);
  }
  saveStore();
  broadcastWs({ type: "radio_state", radio: store.radio });
  res.json({ ok: true, radio: store.radio });
});

app.post("/api/ai/chat", async (req, res) => {
  const body = req.body || {};
  const prompt = String(body.prompt || body.question || "").trim();
  if (!prompt) {
    return res.status(400).json({ ok: false, error: "Empty prompt" });
  }

  const mode = ["chat", "summarize", "draft", "smart_reply"].includes(body.mode)
    ? body.mode
    : "chat";
  const lang = body.lang === "en" ? "en" : "ar";
  const sanadId = clean88(body.sanadId || "") || "guest";

  if (body.clearHistory) {
    delete store.aiHistories[sanadId];
    saveStore();
    return res.json({ ok: true, cleared: true, reply: lang === "en" ? "AI history cleared." : "تم مسح سجل المحادثة الذكية." });
  }

  const prevStored = Array.isArray(store.aiHistories[sanadId]) ? store.aiHistories[sanadId] : [];
  const historyToUse = Array.isArray(body.history) && body.history.length ? body.history : prevStored;

  const result = await callExternalLlm({
    prompt,
    mode,
    lang,
    sanadId,
    history: historyToUse
  });

  if (mode === "chat") {
    const updated = [
      ...prevStored,
      { role: "user", text: prompt.slice(0, 1500), at: new Date().toISOString() },
      { role: "assistant", text: result.text.slice(0, 3000), at: new Date().toISOString() }
    ].slice(-24);
    store.aiHistories[sanadId] = updated;
    saveStore();
  }

  res.json({
    ok: true,
    reply: result.text,
    text: result.text,
    mode,
    provider: result.provider
  });
});

app.post("/api/ai/reset", (req, res) => {
  const sanadId = clean88(req.body?.sanadId || "") || "guest";
  delete store.aiHistories[sanadId];
  saveStore();
  res.json({ ok: true, sanadId });
});

app.get("/client.html", (req, res) => {
  const candidate = path.join(__dirname, "client.html");
  if (fs.existsSync(candidate)) return res.sendFile(candidate);
  res.sendFile(path.join(__dirname, "index.html"));
});

app.use(express.static(__dirname));

app.get("*", (req, res) => {
  const indexPath = path.join(__dirname, "index.html");
  if (fs.existsSync(indexPath)) return res.sendFile(indexPath);
  res.status(404).send("index.html not found");
});

loadStore();
server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD server running on port ${PORT}`);
});
