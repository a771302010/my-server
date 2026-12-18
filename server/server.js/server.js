const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");

const PORT = process.env.PORT || 3000;
const VERSION = "Sanad Server 2.5.0";
const STORE_PATH = path.join(__dirname, "sanad-store.json");

const defaultStore = {
  contacts: {},
  messages: [],
  otps: {},
  callLogs: []
};

function loadStore() {
  try {
    if (!fs.existsSync(STORE_PATH)) {
      fs.writeFileSync(STORE_PATH, JSON.stringify(defaultStore, null, 2), "utf8");
      return structuredClone(defaultStore);
    }
    const raw = JSON.parse(fs.readFileSync(STORE_PATH, "utf8") || "{}");
    return {
      contacts: raw.contacts || {},
      messages: Array.isArray(raw.messages) ? raw.messages.slice(-1000) : [],
      otps: raw.otps || {},
      callLogs: Array.isArray(raw.callLogs) ? raw.callLogs.slice(-500) : []
    };
  } catch (_) {
    return structuredClone(defaultStore);
  }
}

let store = loadStore();
let saveTimer = null;

function persistStore() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
    } catch (_) {}
  }, 250);
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization"
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve) => {
    let chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      try {
        const str = Buffer.concat(chunks).toString("utf8");
        resolve(str ? JSON.parse(str) : {});
      } catch (_) {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

function serveStatic(req, res, urlPath) {
  const cleanPath = urlPath === "/" ? "/index.html" : urlPath;
  const fullPath = path.normalize(path.join(__dirname, cleanPath));
  if (!fullPath.startsWith(__dirname)) return sendJson(res, 403, { ok: false, error: "Forbidden" });
  if (!fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) return false;

  const ext = path.extname(fullPath).toLowerCase();
  const mime = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".svg": "image/svg+xml"
  }[ext] || "application/octet-stream";

  res.writeHead(200, { "Content-Type": mime });
  fs.createReadStream(fullPath).pipe(res);
  return true;
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = urlObj.pathname;

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type,Authorization"
    });
    return res.end();
  }

  if (req.method === "GET" && pathname === "/api/version") {
    return sendJson(res, 200, { ok: true, version: VERSION, ts: Date.now() });
  }

  if (req.method === "GET" && pathname === "/api/health") {
    return sendJson(res, 200, { ok: true, status: "healthy", contacts: Object.keys(store.contacts).length });
  }

  if (req.method === "POST" && pathname === "/api/auth/otp") {
    const body = await readBody(req);
    const email = String(body.email || "").trim().toLowerCase();
    const code = String(body.code || Math.floor(1000 + Math.random() * 9000));
    if (!email.includes("@")) return sendJson(res, 400, { ok: false, error: "Invalid email" });
    store.otps[email] = { code, expiresAt: Date.now() + 10 * 60 * 1000 };
    persistStore();
    return sendJson(res, 200, { ok: true, sent: true });
  }

  if (req.method === "POST" && pathname === "/api/contacts/upsert") {
    const body = await readBody(req);
    const code = String(body.sanadCode || "").replace(/[^\d]/g, "");
    if (!code) return sendJson(res, 400, { ok: false, error: "Missing sanadCode" });
    store.contacts[code] = {
      sanadCode: code,
      name: String(body.name || `Sanad ${code}`),
      email: String(body.email || ""),
      plan: String(body.plan || "Standard"),
      source: String(body.source || "app"),
      updatedAt: new Date().toISOString()
    };
    persistStore();
    return sendJson(res, 200, { ok: true, contact: store.contacts[code] });
  }

  if (req.method === "POST" && pathname === "/api/messages/send") {
    const body = await readBody(req);
    const msg = {
      id: String(body.id || "m_" + Date.now()),
      threadId: String(body.threadId || "direct"),
      senderId: String(body.senderId || ""),
      recipientPhone: String(body.recipientPhone || ""),
      text: String(body.text || ""),
      audioUrl: String(body.audioUrl || ""),
      attachName: String(body.attachName || ""),
      ts: new Date().toISOString()
    };
    store.messages.push(msg);
    if (store.messages.length > 1000) store.messages = store.messages.slice(-1000);
    persistStore();

    broadcastToSanad(msg.recipientPhone, {
      type: "new_message",
      message: {
        id: msg.id,
        from: msg.senderId,
        to: msg.recipientPhone,
        text: msg.text,
        audioUrl: msg.audioUrl,
        mediaName: msg.attachName,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        synced: true
      }
    });

    return sendJson(res, 200, { ok: true, id: msg.id });
  }

  if (req.method === "POST" && pathname === "/api/ai/chat") {
    const body = await readBody(req);
    const prompt = String(body.prompt || "").trim();
    if (!prompt) return sendJson(res, 400, { ok: false, error: "Empty prompt" });
    return sendJson(res, 200, {
      ok: true,
      reply: `مساعد Sanad: استلمت طلبك (${prompt.slice(0, 120)}). يمكنك اعتماد هذه الصياغة أو إرسالها مباشرة عبر القناة المشفرة.`
    });
  }

  if (req.method === "GET" && serveStatic(req, res, pathname)) return;

  sendJson(res, 404, { ok: false, error: "Not found" });
});

const wss = new WebSocketServer({ server, path: "/ws" });
const clientsBySanad = new Map();

function registerClient(ws, sanadId) {
  const id = String(sanadId || "").replace(/[^\d]/g, "");
  if (ws._sanadId && clientsBySanad.has(ws._sanadId)) {
    clientsBySanad.get(ws._sanadId).delete(ws);
  }
  ws._sanadId = id;
  if (!id) return;
  if (!clientsBySanad.has(id)) clientsBySanad.set(id, new Set());
  clientsBySanad.get(id).add(ws);
}

function broadcastToSanad(targetId, payload) {
  const id = String(targetId || "").replace(/[^\d]/g, "");
  const set = clientsBySanad.get(id);
  if (!set || !set.size) return;
  const raw = JSON.stringify(payload);
  for (const client of set) {
    if (client.readyState === 1) {
      try { client.send(raw); } catch (_) {}
    }
  }
}

wss.on("connection", (ws) => {
  ws.on("message", (buf) => {
    let data = null;
    try { data = JSON.parse(String(buf || "{}")); } catch (_) { return; }
    if (!data || !data.type) return;

    if (data.type === "register_sanad") {
      registerClient(ws, data.sanadId);
      ws.send(JSON.stringify({ type: "registered", sanadId: ws._sanadId || "" }));
      return;
    }

    if (data.type === "new_message" && data.message) {
      const to = String(data.message.to || "").replace(/[^\d]/g, "");
      store.messages.push({ ...data.message, ts: new Date().toISOString() });
      persistStore();
      broadcastToSanad(to, { type: "new_message", message: data.message });
      return;
    }

    if (data.type === "call_signal" && data.signal) {
      const sig = data.signal;
      const to = String(sig.to || "").replace(/[^\d]/g, "");
      if (sig.action === "start") {
        store.callLogs.unshift({
          from: String(sig.from || ""),
          to,
          kind: String(sig.callKind || "audio"),
          ts: new Date().toISOString()
        });
        store.callLogs = store.callLogs.slice(-500);
        persistStore();
      }
      broadcastToSanad(to, { type: "call_signal", signal: sig });
    }
  });

  ws.on("close", () => {
    if (ws._sanadId && clientsBySanad.has(ws._sanadId)) {
      clientsBySanad.get(ws._sanadId).delete(ws);
    }
  });
});

server.listen(PORT, () => {
  console.log(`${VERSION} listening on port ${PORT}`);
});
