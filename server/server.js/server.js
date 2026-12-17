const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const { WebSocketServer } = require("ws");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "sanad-store.json");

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
          challenges: parsed.challenges && typeof parsed.challenges === "object" ? parsed.challenges : {}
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
  res.json({ ok: true, service: "SANAD", time: new Date().toISOString() });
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

  // في بيئة التطوير أو عند غياب بوابة SMS/SMTP خارجية يُعاد devCode لتسهيل التحقق الفوري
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

app.post("/api/ai/chat", (req, res) => {
  const prompt = String(req.body?.prompt || req.body?.question || "").trim();
  if (!prompt) return res.status(400).json({ ok: false, error: "Empty prompt" });
  const reply = `مساعد سَنَد استلم استفسارك: "${prompt}". لتفعيل نموذج ذكاء اصطناعي خارجي متكامل، اربط متغير البيئة LLM_API_URL وLLM_API_KEY في الخادم.`;
  res.json({ ok: true, reply });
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
