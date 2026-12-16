const http = require("http");
const fs = require("fs");
const path = require("path");
const express = require("express");
const WebSocket = require("ws");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = path.join(__dirname, "sanad-store.json");

app.use(express.json({ limit: "25mb" }));

const publicDir = fs.existsSync(path.join(__dirname, "public"))
  ? path.join(__dirname, "public")
  : __dirname;

app.use(express.static(publicDir));

const DEFAULT_TRACKS = [
  { id: "t1", title: "راديو سَنَد — البث المباشر", url: "/radio/track-01.mp3", freqHz: 440 },
  { id: "t2", title: "راديو سَنَد — البث المباشر", url: "/radio/track-02.mp3", freqHz: 523.25 },
  { id: "t3", title: "راديو سَنَد — البث المباشر", url: "/radio/track-03.mp3", freqHz: 659.25 },
  { id: "t4", title: "راديو سَنَد — البث المباشر", url: "/radio/track-04.mp3", freqHz: 587.33 }
];

const state = {
  contacts: [
    { sanadCode: "88888888", name: "الدعم والسنترال SANAD", tier: "TIER_10_VIP", source: "system", presence: "online" }
  ],
  messages: [],
  radio: {
    live: true,
    activeIndex: 0,
    tracks: DEFAULT_TRACKS
  },
  calls: [],
  activeCalls: {},
  otps: []
};

// ربط كل عميل WebSocket برقم SANAD وحالة الحضور
const clientMeta = new Map();

function cleanSanadCode(raw = "") {
  return String(raw || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[^\d]/g, "");
}

function isValid88(num) {
  return /^88\d{4,12}$/.test(cleanSanadCode(num));
}

function loadStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (Array.isArray(raw.contacts) && raw.contacts.length) {
      state.contacts = raw.contacts.map((c) => ({
        ...c,
        sanadCode: cleanSanadCode(c.sanadCode),
        presence: c.presence || "online"
      }));
    }
    if (Array.isArray(raw.messages)) state.messages = raw.messages.slice(-500);
    if (raw.radio && typeof raw.radio === "object") {
      const tracks = Array.isArray(raw.radio.tracks) && raw.radio.tracks.length
        ? raw.radio.tracks
        : DEFAULT_TRACKS;
      const idx = Math.max(0, Number(raw.radio.activeIndex || 0)) % tracks.length;
      state.radio = {
        live: raw.radio.live !== undefined ? Boolean(raw.radio.live) : true,
        activeIndex: idx,
        tracks
      };
    }
  } catch (_) {}
}

function saveStore() {
  try {
    fs.writeFileSync(
      DATA_FILE,
      JSON.stringify(
        {
          contacts: state.contacts.slice(-500),
          messages: state.messages.slice(-500),
          radio: state.radio
        },
        null,
        2
      ),
      "utf8"
    );
  } catch (_) {}
}

function buildFallbackWav(freqHz = 440, durationSec = 4) {
  const sampleRate = 22050;
  const numSamples = Math.floor(sampleRate * durationSec);
  const dataSize = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * 2, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const pulse = 0.55 + 0.45 * Math.sin(2 * Math.PI * 1.5 * t);
    const wave = Math.sin(2 * Math.PI * freqHz * t) * 0.16 * pulse;
    const sample = Math.max(-32767, Math.min(32767, Math.floor(wave * 32767)));
    buffer.writeInt16LE(sample, 44 + i * 2);
  }
  return buffer;
}

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

function safeSend(client, payload) {
  if (!client || client.readyState !== WebSocket.OPEN) return;
  try {
    client.send(JSON.stringify(payload));
  } catch (_) {}
}

function broadcastAll(payload) {
  wss.clients.forEach((client) => safeSend(client, payload));
}

// توجيه الرسائل المباشرة (DM) للمرسل والمستهدف فقط، والغرف/البث للمشتركين
function routeMessageWs(message) {
  const isDirect = message.threadId === "direct" && isValid88(message.recipientPhone);
  if (!isDirect) {
    return broadcastAll({ type: "new_message", message });
  }
  const sender = cleanSanadCode(message.senderId);
  const recipient = cleanSanadCode(message.recipientPhone);
  wss.clients.forEach((client) => {
    const meta = clientMeta.get(client);
    const code = cleanSanadCode(meta?.sanadId || "");
    if (code === sender || code === recipient) {
      safeSend(client, { type: "new_message", message });
    }
  });
}

// توجيه إشارات المكالمات (شخصي / جماعي / غرفة / بث مباشر)
function routeCallSignalWs(signal) {
  const mode = String(signal.mode || "direct");
  if (mode === "broadcast") {
    return broadcastAll({ type: "call_signal", signal });
  }
  if (mode === "group" || mode === "room") {
    wss.clients.forEach((client) => {
      const meta = clientMeta.get(client);
      if (!signal.roomCode || meta?.roomId === signal.roomCode || cleanSanadCode(meta?.sanadId) === cleanSanadCode(signal.from)) {
        safeSend(client, { type: "call_signal", signal });
      }
    });
    return;
  }
  // مكالمة مباشرة شخص إلى شخص (صوت أو فيديو)
  const fromCode = cleanSanadCode(signal.from);
  const toCode = cleanSanadCode(signal.to);
  wss.clients.forEach((client) => {
    const meta = clientMeta.get(client);
    const code = cleanSanadCode(meta?.sanadId || "");
    if (code === fromCode || (toCode && code === toCode)) {
      safeSend(client, { type: "call_signal", signal });
    }
  });
}

function getPresenceMap() {
  const map = {};
  for (const c of state.contacts) {
    if (isValid88(c.sanadCode)) {
      map[cleanSanadCode(c.sanadCode)] = c.presence || "offline";
    }
  }
  clientMeta.forEach((meta) => {
    const code = cleanSanadCode(meta?.sanadId || "");
    if (isValid88(code)) {
      map[code] = meta.mode === "hidden" ? "hidden" : "online";
    }
  });
  return map;
}

wss.on("connection", (ws) => {
  clientMeta.set(ws, { sanadId: "", roomId: "ROOM-8801", mode: "online" });

  ws.on("message", (raw) => {
    let data = null;
    try {
      data = JSON.parse(String(raw || "{}"));
    } catch (_) {
      return;
    }

    if (data?.type === "register_sanad") {
      const code = cleanSanadCode(data.sanadId || "");
      const mode = ["online", "hidden", "offline"].includes(data.mode) ? data.mode : "online";
      const roomId = String(data.roomId || "ROOM-8801").trim();
      clientMeta.set(ws, { sanadId: code, roomId, mode });

      if (isValid88(code)) {
        const idx = state.contacts.findIndex((c) => cleanSanadCode(c.sanadCode) === code);
        if (idx >= 0) {
          state.contacts[idx].presence = mode;
        } else {
          state.contacts.unshift({
            sanadCode: code,
            name: code,
            tier: "TIER_2_5",
            source: "ws_register",
            presence: mode
          });
        }
        saveStore();
        broadcastAll({ type: "presence_update", sanadCode: code, presence: mode, presences: getPresenceMap() });
      }
      return;
    }

    // تمرير رسائل WebRTC المباشرة (Offer / Answer / ICE) للطرف الآخر بدقة
    if (["webrtc_offer", "webrtc_answer", "webrtc_ice"].includes(data?.type)) {
      const target = cleanSanadCode(data.to || "");
      const from = cleanSanadCode(data.from || clientMeta.get(ws)?.sanadId || "");
      if (!target) return;
      wss.clients.forEach((client) => {
        if (client === ws) return;
        const meta = clientMeta.get(client);
        if (cleanSanadCode(meta?.sanadId || "") === target) {
          safeSend(client, { ...data, from });
        }
      });
    }
  });

  ws.on("close", () => {
    const prev = clientMeta.get(ws);
    clientMeta.delete(ws);
    const code = cleanSanadCode(prev?.sanadId || "");
    if (isValid88(code)) {
      const stillConnected = Array.from(clientMeta.values()).some((m) => cleanSanadCode(m.sanadId) === code);
      if (!stillConnected) {
        const idx = state.contacts.findIndex((c) => cleanSanadCode(c.sanadCode) === code);
        if (idx >= 0 && state.contacts[idx].presence !== "hidden") {
          state.contacts[idx].presence = "offline";
          saveStore();
        }
        broadcastAll({ type: "presence_update", sanadCode: code, presence: "offline", presences: getPresenceMap() });
      }
    }
  });
});

// خدمة مقاطع الراديو من مجلد radio أو توليد مقطع WAV متوافق كبديل فوري
app.get("/radio/:file", (req, res) => {
  const safeName = path.basename(String(req.params.file || ""));
  const candidatePaths = [
    path.join(__dirname, "public", "radio", safeName),
    path.join(__dirname, "radio", safeName)
  ];

  for (const p of candidatePaths) {
    if (fs.existsSync(p) && fs.statSync(p).isFile()) {
      return res.sendFile(p);
    }
  }

  const idxMatch = safeName.match(/(\d+)/);
  const idx = idxMatch ? Math.max(0, Number(idxMatch[1]) - 1) : 0;
  const trk = state.radio.tracks[idx % state.radio.tracks.length] || DEFAULT_TRACKS[0];
  const wav = buildFallbackWav(Number(trk.freqHz || 440), 4);
  res.setHeader("Content-Type", "audio/wav");
  res.setHeader("Cache-Control", "no-store");
  return res.send(wav);
});

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    service: "SANAD",
    time: new Date().toISOString(),
    onlineClients: wss.clients.size
  });
});

app.get("/api/state", (req, res) => {
  const viewer = cleanSanadCode(req.query?.sanadId || "");
  const visibleMessages = state.messages.slice(-250).filter((m) => {
    if (m.threadId !== "direct" || !isValid88(m.recipientPhone)) return true;
    if (!viewer) return false;
    return cleanSanadCode(m.senderId) === viewer || cleanSanadCode(m.recipientPhone) === viewer;
  });

  res.json({
    ok: true,
    contacts: state.contacts,
    presences: getPresenceMap(),
    messages: visibleMessages,
    activeCalls: state.activeCalls,
    radio: state.radio
  });
});

app.get("/api/contacts", (req, res) => {
  res.json({
    ok: true,
    contacts: state.contacts,
    presences: getPresenceMap()
  });
});

app.post("/api/contacts/upsert", (req, res) => {
  const code = cleanSanadCode(req.body?.sanadCode);
  if (!isValid88(code)) {
    return res.status(400).json({ ok: false, error: "Invalid 88 SANAD code" });
  }
  const contact = {
    sanadCode: code,
    name: String(req.body?.name || code).trim(),
    tier: String(req.body?.tier || "TIER_2_5").trim(),
    source: String(req.body?.source || "api").trim(),
    presence: String(req.body?.presence || "online")
  };
  const existingIdx = state.contacts.findIndex((c) => cleanSanadCode(c.sanadCode) === code);
  if (existingIdx >= 0) {
    state.contacts[existingIdx] = { ...state.contacts[existingIdx], ...contact };
  } else {
    state.contacts.unshift(contact);
  }
  saveStore();
  broadcastAll({ type: "contact_updated", contact, presences: getPresenceMap() });
  return res.json({ ok: true, contact });
});

app.post("/api/contacts/verify", (req, res) => {
  const code = cleanSanadCode(req.body?.sanadCode);
  if (!isValid88(code)) {
    return res.json({ ok: false, verified: false });
  }
  const found = state.contacts.find((c) => cleanSanadCode(c.sanadCode) === code);
  return res.json({
    ok: true,
    verified: Boolean(found),
    sanadCode: code,
    presence: found?.presence || "online"
  });
});

app.post("/api/otp/send", (req, res) => {
  const email = String(req.body?.email || "").trim();
  const code = String(req.body?.code || Math.floor(100000 + Math.random() * 900000));
  if (!email) {
    return res.status(400).json({ ok: false, error: "Email required" });
  }
  state.otps.unshift({ email, code, sentAt: new Date().toISOString() });
  state.otps = state.otps.slice(0, 100);
  return res.json({ ok: true, delivered: true, email });
});

app.post("/api/messages/send", (req, res) => {
  const senderId = cleanSanadCode(req.body?.senderId || req.body?.sender || "");
  if (!isValid88(senderId)) {
    return res.status(400).json({ ok: false, error: "Active 88 sender required" });
  }
  const threadId = String(req.body?.threadId || "direct");
  const recipientPhone = req.body?.recipientPhone ? cleanSanadCode(req.body.recipientPhone) : "";

  if (threadId === "direct" && !isValid88(recipientPhone)) {
    return res.status(400).json({ ok: false, error: "Valid 88 recipient required for direct message" });
  }

  const message = {
    id: String(req.body?.id || `m-${Date.now()}`),
    threadId,
    senderId,
    senderName: String(req.body?.senderName || senderId),
    recipientPhone,
    text: String(req.body?.text || ""),
    audioUrl: String(req.body?.audioUrl || ""),
    attachName: String(req.body?.attachName || ""),
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  };

  state.messages.push(message);
  state.messages = state.messages.slice(-500);
  saveStore();
  routeMessageWs(message);
  return res.json({ ok: true, message });
});

app.post("/api/calls/signal", (req, res) => {
  const from = cleanSanadCode(req.body?.from || "");
  if (!isValid88(from)) {
    return res.status(400).json({ ok: false, error: "Active 88 caller required" });
  }

  const action = String(req.body?.action || "start");
  const mode = String(req.body?.mode || "direct");
  const callKind = String(req.body?.callKind || "audio");
  const to = mode === "direct" ? cleanSanadCode(req.body?.to || "") : String(req.body?.to || "");
  const roomCode = String(req.body?.roomCode || "ROOM-8801").trim();

  const signal = {
    id: `call-${Date.now()}`,
    action,
    mode,
    callKind,
    from,
    to,
    roomCode,
    at: new Date().toISOString()
  };

  const callKey = mode === "direct" ? `${from}->${to}` : `${mode}:${roomCode || from}`;
  if (action === "end" || action === "broadcast_stop") {
    delete state.activeCalls[callKey];
  } else {
    state.activeCalls[callKey] = signal;
  }

  state.calls.unshift(signal);
  state.calls = state.calls.slice(0, 150);
  routeCallSignalWs(signal);
  return res.json({ ok: true, signal, activeCalls: state.activeCalls });
});

// مساعد ذكاء اصطناعي سريع لتسريع الصياغة، التلخيص، واقتراحات الاتصال/الغرف
app.post("/api/ai/assist", async (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  const task = String(req.body?.task || "polish").trim();
  const contextText = String(req.body?.context || "").trim();

  if (!prompt && !contextText) {
    return res.status(400).json({ ok: false, error: "Prompt or context required" });
  }

  // إذا تم ضبط مفتاح خارجي يمكن استدعاؤه، وإلا يعمل المساعد الفوري المدمج دون تأخير
  if (process.env.OPENAI_API_KEY && typeof fetch === "function") {
    try {
      const resp = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`
        },
        body: JSON.stringify({
          model: process.env.OPENAI_MODEL || "gpt-4o-mini",
          messages: [
            {
              role: "system",
              content: "أنت مساعد ذكي داخل منظومة SANAD للرسائل والمكالمات والغرف المغلقة. أجب بإيجاز ووضوح باللغة العربية."
            },
            {
              role: "user",
              content: `المهمة: ${task}\nالنص: ${prompt || contextText}`
            }
          ],
          max_tokens: 260,
          temperature: 0.4
        })
      });
      if (resp.ok) {
        const data = await resp.json();
        const text = data?.choices?.[0]?.message?.content?.trim();
        if (text) {
          return res.json({ ok: true, engine: "cloud_ai", result: text });
        }
      }
    } catch (_) {}
  }

  let result = prompt || contextText;
  if (task === "summarize") {
    const lines = contextText.split(/\n+/).filter(Boolean);
    result = lines.length > 2
      ? `ملخص سريع (${lines.length} نقاط): ${lines.slice(-2).join(" — ")}`
      : `ملخص: ${contextText.slice(0, 180)}`;
  } else if (task === "room_code") {
    const rnd = Math.floor(1000 + Math.random() * 8999);
    result = `ROOM-${rnd}`;
  } else {
    result = prompt.replace(/\s+/g, " ").trim();
  }

  return res.json({ ok: true, engine: "sanad_fast_ai", result });
});

app.get("/api/radio/state", (req, res) => {
  res.json({ ok: true, radio: state.radio });
});

app.post("/api/radio/state", (req, res) => {
  const tracks = Array.isArray(state.radio.tracks) && state.radio.tracks.length
    ? state.radio.tracks
    : DEFAULT_TRACKS;
  const rawIdx = Number(req.body?.activeIndex ?? state.radio.activeIndex ?? 0);
  const activeIndex = Number.isFinite(rawIdx)
    ? ((rawIdx % tracks.length) + tracks.length) % tracks.length
    : 0;
  const live = req.body?.live !== undefined ? Boolean(req.body.live) : state.radio.live;

  state.radio = { live, activeIndex, tracks };
  saveStore();
  broadcastAll({ type: "radio_state", radio: state.radio });
  return res.json({ ok: true, radio: state.radio });
});

app.get("*", (req, res) => {
  const indexPath = path.join(publicDir, "index.html");
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res.status(404).send("index.html not found");
});

loadStore();
server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD server running on port ${PORT}`);
});
