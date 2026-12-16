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
    { sanadCode: "88888888", name: "الدعم والسنترال SANAD", tier: "TIER_10_VIP", source: "system" }
  ],
  messages: [],
  radio: {
    live: true,
    activeIndex: 0,
    tracks: DEFAULT_TRACKS
  },
  calls: [],
  otps: []
};

function loadStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (Array.isArray(raw.contacts) && raw.contacts.length) state.contacts = raw.contacts;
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

function cleanSanadCode(raw = "") {
  return String(raw || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[^\d]/g, "");
}

function isValid88(num) {
  return /^88\d{4,12}$/.test(cleanSanadCode(num));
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
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(1, 22); // Mono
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

function broadcastWs(payload) {
  const msg = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      try {
        client.send(msg);
      } catch (_) {}
    }
  });
}

wss.on("connection", (ws) => {
  ws.on("message", (raw) => {
    let data = null;
    try {
      data = JSON.parse(String(raw || "{}"));
    } catch (_) {
      return;
    }
    if (data?.type === "register_sanad" && data.sanadId) {
      const code = cleanSanadCode(data.sanadId);
      if (isValid88(code) && !state.contacts.some((c) => c.sanadCode === code)) {
        state.contacts.unshift({
          sanadCode: code,
          name: code,
          tier: "TIER_2_5",
          source: "ws_register"
        });
        saveStore();
      }
    }
  });
});

// خدمة مقاطع الراديو من مجلد radio إن وجدت أو توليد مقطع WAV متوافق كبديل مباشر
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
  res.json({ ok: true, service: "SANAD", time: new Date().toISOString() });
});

app.get("/api/state", (req, res) => {
  res.json({
    ok: true,
    contacts: state.contacts,
    messages: state.messages.slice(-200),
    radio: state.radio
  });
});

app.get("/api/contacts", (req, res) => {
  res.json({ ok: true, contacts: state.contacts });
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
    source: String(req.body?.source || "api").trim()
  };
  const existingIdx = state.contacts.findIndex((c) => c.sanadCode === code);
  if (existingIdx >= 0) {
    state.contacts[existingIdx] = { ...state.contacts[existingIdx], ...contact };
  } else {
    state.contacts.unshift(contact);
  }
  saveStore();
  broadcastWs({ type: "contact_updated", contact });
  return res.json({ ok: true, contact });
});

app.post("/api/contacts/verify", (req, res) => {
  const code = cleanSanadCode(req.body?.sanadCode);
  if (!isValid88(code)) {
    return res.json({ ok: false, verified: false });
  }
  const verified = state.contacts.some((c) => c.sanadCode === code);
  return res.json({ ok: true, verified, sanadCode: code });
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
  const recipientPhone = req.body?.recipientPhone ? cleanSanadCode(req.body.recipientPhone) : "";
  const message = {
    id: String(req.body?.id || `m-${Date.now()}`),
    threadId: String(req.body?.threadId || "general"),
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
  broadcastWs({ type: "new_message", message });
  return res.json({ ok: true, message });
});

app.post("/api/calls/signal", (req, res) => {
  const from = cleanSanadCode(req.body?.from || "");
  if (!isValid88(from)) {
    return res.status(400).json({ ok: false, error: "Active 88 caller required" });
  }
  const signal = {
    action: String(req.body?.action || "start"),
    mode: String(req.body?.mode || "direct"),
    callKind: String(req.body?.callKind || "audio"),
    from,
    to: String(req.body?.to || ""),
    roomCode: String(req.body?.roomCode || ""),
    at: new Date().toISOString()
  };
  state.calls.unshift(signal);
  state.calls = state.calls.slice(0, 100);
  broadcastWs({ type: "call_signal", signal });
  return res.json({ ok: true, signal });
});

app.get("/api/radio/state", (req, res) => {
  res.json({ ok: true, radio: state.radio });
});

app.post("/api/radio/state", (req, res) => {
  const tracks = Array.isArray(state.radio.tracks) && state.radio.tracks.length
    ? state.radio.tracks
    : DEFAULT_RADIO_TRACKS;
  const rawIdx = Number(req.body?.activeIndex ?? state.radio.activeIndex ?? 0);
  const activeIndex = Number.isFinite(rawIdx)
    ? ((rawIdx % tracks.length) + tracks.length) % tracks.length
    : 0;
  const live = req.body?.live !== undefined ? Boolean(req.body.live) : state.radio.live;

  state.radio = { live, activeIndex, tracks };
  saveStore();
  broadcastWs({ type: "radio_state", radio: state.radio });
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
