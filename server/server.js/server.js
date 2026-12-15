'use strict';

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;
const BASE_DIR = fs.existsSync(path.join(ROOT_DIR, "public"))
  ? ROOT_DIR
  : path.resolve(ROOT_DIR, "..");
const PUBLIC_DIR = fs.existsSync(path.join(BASE_DIR, "public"))
  ? path.join(BASE_DIR, "public")
  : BASE_DIR;
const RADIO_DIR = path.join(PUBLIC_DIR, "radio");
const DATA_DIR = path.join(BASE_DIR, "data");
const DATA_FILE = path.join(DATA_DIR, "sanad-store.json");
const PRESENCE_TTL_MS = 60000;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".webm": "audio/webm",
  ".ico": "image/x-icon"
};

const TIER_88 = {
  TIER_1: "881",
  TIER_2: "882",
  TIER_2_5: "885",
  TIER_5: "887",
  TIER_10_VIP: "889"
};

const store = {
  otps: new Map(),
  contacts: new Map(),
  presence: new Map(),
  messages: [],
  radio: { live: false, activeIndex: 0, updatedAt: null },
  clients: new Map()
};

let wssRef = null;

function ensureDirs() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  } catch (err) {
    console.error("ensureDirs error:", err.message);
  }
}

function saveStore() {
  try {
    ensureDirs();
    const snap = {
      savedAt: new Date().toISOString(),
      contacts: Array.from(store.contacts.entries()),
      messages: store.messages.slice(-300),
      radio: store.radio
    };
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(snap, null, 2), "utf8");
    fs.renameSync(tmp, DATA_FILE);
  } catch (err) {
    console.error("saveStore error:", err.message);
  }
}

function loadStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (Array.isArray(raw.contacts)) store.contacts = new Map(raw.contacts);
    if (Array.isArray(raw.messages)) store.messages = raw.messages.slice(-300);
    if (raw.radio && typeof raw.radio === "object") {
      store.radio = {
        live: Boolean(raw.radio.live),
        activeIndex: Math.max(0, Number(raw.radio.activeIndex) || 0),
        updatedAt: raw.radio.updatedAt || null
      };
    }
  } catch (err) {
    console.error("loadStore error:", err.message);
  }
}

function normKey(v = "") {
  return String(v || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .trim()
    .toLowerCase();
}

function next88Code(tier = "TIER_2_5") {
  const prefix = TIER_88[tier] || "885";
  const count = Array.from(store.contacts.values()).filter((c) => c.tier === tier).length;
  for (let i = 1; i <= 50; i++) {
    const code = `${prefix}${String(count + i).padStart(5, "0")}`;
    if (!store.contacts.has(code)) return code;
  }
  return `${prefix}${String(Date.now()).slice(-5)}`;
}

function upsertContact({ sanadCode, name, phone = "", email = "", tier = "TIER_2_5" }) {
  const code = String(sanadCode || "").trim();
  if (!code) return null;
  const prev = store.contacts.get(code) || {};
  const item = {
    sanadCode: code,
    cardNumber: code,
    name: String(name || prev.name || code).trim(),
    phone: String(phone || prev.phone || "").trim(),
    email: String(email || prev.email || "").trim(),
    tier: TIER_88[tier] ? tier : (prev.tier || "TIER_2_5"),
    status: "active",
    updatedAt: new Date().toISOString()
  };
  store.contacts.set(code, item);
  saveStore();
  return item;
}

function setPresence(sanadId, mode = "online", platform = "mobile") {
  const id = String(sanadId || "").trim();
  if (!id) return null;
  const rec = {
    sanadId: id,
    mode: mode === "offline" || mode === "stealth" ? mode : "online",
    platform,
    lastSeen: Date.now()
  };
  store.presence.set(normKey(id), rec);
  return rec;
}

function listPresence() {
  const now = Date.now();
  const out = [];
  for (const rec of store.presence.values()) {
    const activeSocket = Array.from(store.clients.values()).some(
      (c) => c.ws?.readyState === 1 && normKey(c.sanadId) === normKey(rec.sanadId)
    );
    const fresh = now - (rec.lastSeen || 0) < PRESENCE_TTL_MS;
    const mode =
      rec.mode === "stealth"
        ? "stealth"
        : (activeSocket || fresh) && rec.mode === "online"
          ? "online"
          : "offline";
    out.push({ ...rec, mode });
  }
  return out;
}

function readRadio() {
  let tracks = [];
  if (fs.existsSync(RADIO_DIR)) {
    try {
      tracks = fs
        .readdirSync(RADIO_DIR)
        .filter((f) => /\.(mp3|wav|ogg|m4a|webm)$/i.test(f))
        .sort()
        .map((f, idx) => ({
          id: `tr-${idx + 1}`,
          title: f.replace(/\.[^.]+$/, ""),
          url: `/radio/${encodeURIComponent(f)}`
        }));
    } catch (_) {}
  }
  const activeIndex = tracks.length ? (Number(store.radio.activeIndex) || 0) % tracks.length : 0;
  return {
    live: Boolean(store.radio.live),
    activeIndex,
    updatedAt: store.radio.updatedAt,
    tracks
  };
}

function broadcast(payload, filterFn = null) {
  if (!wssRef?.clients) return;
  const raw = JSON.stringify(payload);
  for (const ws of wssRef.clients) {
    if (ws.readyState !== 1) continue;
    const meta = store.clients.get(ws._sid) || { ws };
    if (!filterFn || filterFn(meta)) {
      try { ws.send(raw); } catch (_) {}
    }
  }
}

function sendDirect(targetId, payload) {
  if (!targetId || !wssRef?.clients) return false;
  const targetNorm = normKey(targetId);
  const raw = JSON.stringify(payload);
  let sent = 0;
  for (const ws of wssRef.clients) {
    const meta = store.clients.get(ws._sid);
    if (ws.readyState === 1 && meta?.sanadId && normKey(meta.sanadId) === targetNorm) {
      try {
        ws.send(raw);
        sent += 1;
      } catch (_) {}
    }
  }
  return sent > 0;
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 10 * 1024 * 1024) {
        reject(new Error("payload_too_large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body.trim()) return resolve({});
      try { resolve(JSON.parse(body)); } catch (err) { reject(err); }
    });
    req.on("error", reject);
  });
}

function sendJson(res, code, data) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(data));
}

function safePublicFile(urlPath) {
  const rel = urlPath === "/" ? "/index.html" : urlPath;
  const full = path.resolve(PUBLIC_DIR, "." + rel);
  const rootReal = fs.realpathSync(PUBLIC_DIR);
  const rootSep = rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep;
  if (!full.startsWith(rootSep) && full !== rootReal) return null;
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  const realFile = fs.realpathSync(full);
  if (!realFile.startsWith(rootSep) && realFile !== rootReal) return null;
  return realFile;
}

const server = http.createServer(async (req, res) => {
  try {
    const parsed = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = parsed.pathname;

    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type"
      });
      return res.end();
    }

    if (req.method === "GET" && (pathname === "/api/health" || pathname === "/api/state")) {
      return sendJson(res, 200, {
        ok: true,
        service: "SANAD_CORE_SERVER",
        connections: store.clients.size,
        presence: listPresence(),
        radio: readRadio(),
        messages: store.messages.slice(-150)
      });
    }

    if (req.method === "GET" && pathname === "/api/contacts") {
      return sendJson(res, 200, { ok: true, contacts: Array.from(store.contacts.values()) });
    }

    if (req.method === "POST" && pathname === "/api/contacts/upsert") {
      const body = await readJson(req);
      const tier = TIER_88[body.tier] ? body.tier : "TIER_2_5";
      const code = String(body.sanadCode || body.cardNumber || "").trim() || next88Code(tier);
      const contact = upsertContact({
        sanadCode: code,
        name: body.name || code,
        phone: body.phone || "",
        email: body.email || "",
        tier
      });
      broadcast({ type: "contact_updated", contact });
      return sendJson(res, 200, { ok: true, contact });
    }

    if (req.method === "POST" && pathname === "/api/messages/send") {
      const body = await readJson(req);
      const msg = {
        id: String(body.id || `msg-${Date.now()}-${crypto.randomInt(100, 999)}`),
        threadId: String(body.threadId || "general"),
        sender: String(body.senderName || body.sender || "سَنَد"),
        senderId: String(body.senderId || ""),
        to: String(body.to || body.recipientPhone || "").trim(),
        text: String(body.text || ""),
        deliveryStatus: "sent",
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      };

      store.messages.push(msg);
      if (store.messages.length > 300) store.messages = store.messages.slice(-300);
      saveStore();

      let delivered = false;
      if (msg.to) {
        delivered = sendDirect(msg.to, { type: "new_message", message: msg });
        if (msg.senderId) sendDirect(msg.senderId, { type: "new_message", message: msg });
      } else {
        broadcast({ type: "new_message", message: msg });
        delivered = store.clients.size > 0;
      }

      if (delivered) {
        msg.deliveryStatus = "delivered";
        saveStore();
      }

      return sendJson(res, 200, { ok: true, deliveredRealtime: delivered, message: msg });
    }

    if (req.method === "POST" && pathname === "/api/calls/signal") {
      const body = await readJson(req);
      const packet = {
        action: body.action || "start",
        callKind: body.callKind || "audio",
        from: body.from || null,
        to: body.to || null,
        sessionId: body.sessionId || `call-${Date.now()}`,
        sdp: body.sdp || null,
        candidate: body.candidate || null,
        at: new Date().toISOString()
      };
      if (packet.to) {
        sendDirect(packet.to, { type: "call_signal", ...packet });
      } else {
        broadcast({ type: "call_signal", ...packet }, (c) => !packet.from || normKey(c.sanadId) !== normKey(packet.from));
      }
      return sendJson(res, 200, { ok: true, signal: packet });
    }

    if (req.method === "GET" && pathname === "/api/radio/state") {
      return sendJson(res, 200, { ok: true, radio: readRadio() });
    }

    if (req.method === "POST" && pathname === "/api/radio/state") {
      const body = await readJson(req);
      if (typeof body.live === "boolean") store.radio.live = body.live;
      if (typeof body.activeIndex === "number" && body.activeIndex >= 0) {
        store.radio.activeIndex = Math.floor(body.activeIndex);
      }
      store.radio.updatedAt = new Date().toISOString();
      saveStore();
      const radio = readRadio();
      broadcast({ type: "radio_state", radio });
      return sendJson(res, 200, { ok: true, radio });
    }

    if (pathname.startsWith("/api/")) {
      return sendJson(res, 404, { ok: false, error: "not_found" });
    }

    if (req.method === "GET") {
      const file = safePublicFile(pathname);
      if (file) {
        const ext = path.extname(file).toLowerCase();
        res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
        return fs.createReadStream(file).pipe(res);
      }
      const indexFile = safePublicFile("/index.html");
      if (indexFile) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        return fs.createReadStream(indexFile).pipe(res);
      }
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  } catch (err) {
    console.error("HTTP error:", err.message);
    if (!res.headersSent) sendJson(res, 500, { ok: false, error: "server_error" });
  }
});

const wss = new WebSocketServer({ server });
wssRef = wss;

wss.on("connection", (ws) => {
  const sid = "s-" + crypto.randomBytes(6).toString("hex");
  ws._sid = sid;
  store.clients.set(sid, { sid, ws, sanadId: null, platform: "mobile" });

  ws.send(JSON.stringify({
    type: "connected",
    sid,
    presence: listPresence(),
    radio: readRadio()
  }));

  ws.on("message", (raw) => {
    let pkt = null;
    try { pkt = JSON.parse(String(raw || "{}")); } catch (_) { return; }
    if (!pkt || typeof pkt !== "object") return;

    const meta = store.clients.get(sid);
    if (!meta) return;

    if (pkt.type === "ping") {
      if (meta.sanadId) setPresence(meta.sanadId, "online", meta.platform);
      try { ws.send(JSON.stringify({ type: "pong", ts: Date.now() })); } catch (_) {}
      return;
    }

    if (pkt.type === "register_sanad") {
      meta.sanadId = pkt.sanadId ? String(pkt.sanadId).trim() : null;
      meta.platform = pkt.platform ? String(pkt.platform).trim() : meta.platform;
      if (meta.sanadId) {
        const pres = setPresence(meta.sanadId, pkt.mode || "online", meta.platform);
        broadcast({ type: "presence_ping", ...pres }, (c) => c.ws !== ws);
      }
      ws.send(JSON.stringify({ type: "registered", sid, sanadId: meta.sanadId, presence: listPresence() }));
      return;
    }

    if (pkt.type === "presence_ping") {
      const targetId = pkt.sanadId || pkt.from || meta.sanadId;
      if (targetId) {
        if (!meta.sanadId) meta.sanadId = String(targetId).trim();
        const pres = setPresence(targetId, pkt.mode || "online", pkt.platform || meta.platform);
        broadcast({ type: "presence_ping", ...pres }, (c) => c.ws !== ws);
      }
      return;
    }

    if (pkt.type === "typing") {
      const out = {
        type: "typing",
        from: meta.sanadId || pkt.from || sid,
        senderName: pkt.senderName || meta.sanadId || "سَنَد",
        to: pkt.to || null,
        ts: Date.now()
      };
      if (out.to) sendDirect(out.to, out);
      else broadcast(out, (c) => c.ws !== ws);
      return;
    }

    if (pkt.type === "webrtc_offer" || pkt.type === "webrtc_answer" || pkt.type === "ice_candidate") {
      const out = { ...pkt, from: meta.sanadId || pkt.from || sid };
      if (out.to) sendDirect(out.to, out);
      else broadcast(out, (c) => c.ws !== ws);
    }
  });

  ws.on("close", () => {
    const meta = store.clients.get(sid);
    if (meta?.sanadId) {
      const stillConnected = Array.from(store.clients.values()).some(
        (c) => c.sid !== sid && c.ws?.readyState === 1 && normKey(c.sanadId) === normKey(meta.sanadId)
      );
      if (!stillConnected) {
        const pres = setPresence(meta.sanadId, "offline", meta.platform);
        broadcast({ type: "presence_ping", ...pres });
      }
    }
    store.clients.delete(sid);
  });
});

ensureDirs();
loadStore();

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD Core Server listening on ${PORT}`);
});
