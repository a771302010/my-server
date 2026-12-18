const http = require("http");
const fs = require("fs");
const path = require("path");
const express = require("express");
const WebSocket = require("ws");

const PORT = process.env.PORT || 3000;
const STORE_PATH = path.join(__dirname, "sanad-store.json");

const app = express();
app.use(express.json({ limit: "15mb" }));

function loadStore() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      return JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
    }
  } catch (_) {}
  return { contacts: {}, messages: [], otps: {} };
}

function saveStore(store) {
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
  } catch (_) {}
}

let store = loadStore();

// خدمة الواجهة الرئيسية
app.get("/", (req, res) => {
  const candidates = ["sanad_suite_v2.html", "index.html", "studio.html"];
  for (const name of candidates) {
    const full = path.join(__dirname, name);
    if (fs.existsSync(full)) return res.sendFile(full);
  }
  res.status(200).send("Sanad Server is running");
});

app.get("/api/version", (req, res) => {
  res.json({ ok: true, service: "Sanad", version: "2.4.1" });
});

app.post("/api/auth/otp", (req, res) => {
  const { email, code, platform } = req.body || {};
  if (!email || !code) return res.status(400).json({ ok: false, error: "email and code required" });
  store.otps[String(email).toLowerCase()] = {
    code: String(code),
    platform: platform || "Sanad",
    createdAt: Date.now()
  };
  saveStore(store);
  res.json({ ok: true, delivered: true });
});

app.post("/api/contacts/upsert", (req, res) => {
  const { sanadCode, name, email, plan, source } = req.body || {};
  if (!sanadCode) return res.status(400).json({ ok: false, error: "sanadCode required" });
  store.contacts[String(sanadCode)] = {
    sanadCode: String(sanadCode),
    name: name || String(sanadCode),
    email: email || "",
    plan: plan || "88",
    source: source || "sanad",
    updatedAt: new Date().toISOString()
  };
  saveStore(store);
  res.json({ ok: true, contact: store.contacts[String(sanadCode)] });
});

app.post("/api/messages/send", (req, res) => {
  const body = req.body || {};
  const record = {
    id: body.id || "m_" + Date.now(),
    threadId: body.threadId || "direct",
    senderId: body.senderId || "",
    recipientPhone: body.recipientPhone || "",
    text: body.text || "",
    audioUrl: body.audioUrl || "",
    attachName: body.attachName || "",
    createdAt: new Date().toISOString()
  };
  store.messages.push(record);
  if (store.messages.length > 2000) store.messages = store.messages.slice(-2000);
  saveStore(store);
  res.json({ ok: true, id: record.id });
});

app.post("/api/ai/chat", (req, res) => {
  const { prompt } = req.body || {};
  const q = String(prompt || "").trim();
  res.json({
    ok: true,
    reply: q
      ? `تم استلام طلبك في Sanad AI: "${q}". يمكنك تعديل الصياغة أو إرسالها مباشرة في المحادثة.`
      : "مساعد Sanad AI جاهز."
  });
});

// ملفات ثابتة (إن وُجدت)
app.use(express.static(__dirname));

const server = http.createServer(app);
const wss = new WebSocket.Server({ server, path: "/ws" });

wss.on("connection", (ws) => {
  ws.sanadId = "";
  ws.on("message", (raw) => {
    let payload = null;
    try { payload = JSON.parse(String(raw)); } catch (_) { return; }
    if (!payload || typeof payload !== "object") return;

    if (payload.type === "register_sanad") {
      ws.sanadId = String(payload.sanadId || "");
      return;
    }

    wss.clients.forEach((client) => {
      if (client !== ws && client.readyState === WebSocket.OPEN) {
        try { client.send(JSON.stringify(payload)); } catch (_) {}
      }
    });
  });
});

server.listen(PORT, () => {
  console.log(`Sanad server listening on port ${PORT}`);
});
