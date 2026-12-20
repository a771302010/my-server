// SANAD Unified Backend Server (Express + WebSocket + Call Signaling Fallback + Radio Stream Proxy + Uploads)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 10000);
const DATA_DIR = path.join(process.cwd(), "data");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const STORE_FILE = path.join(DATA_DIR, "sanad-store.json");

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const defaultStore = {
  contacts: [
    { code: "88885059", name: "دعم سند المباشر", plan: "VIP", online: true }
  ],
  messages: [],
  calls: [],
  tickets: []
};

let store = { ...defaultStore };
try {
  if (fs.existsSync(STORE_FILE)) {
    const parsed = JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
    store = { ...defaultStore, ...parsed };
  }
} catch (_) {}

function persistStore() {
  try {
    fs.writeFileSync(STORE_FILE, JSON.stringify({
      contacts: store.contacts.slice(-500),
      messages: store.messages.slice(-2000),
      calls: store.calls.slice(-500),
      tickets: store.tickets.slice(-300)
    }));
  } catch (_) {}
}

const clientsBySanad = new Map(); // sanadId -> Set<ws>
const pendingSignals = new Map(); // sanadId -> Array<signal>

function pushSignal(to, signal) {
  const target = String(to || "").trim();
  if (!target) return false;
  const sig = { ...signal, id: signal.id || `sig_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, ts: Date.now() };
  const sockets = clientsBySanad.get(target);
  let deliveredWs = false;
  if (sockets && sockets.size) {
    for (const sock of sockets) {
      if (sock.readyState === 1) {
        try { sock.send(JSON.stringify({ type: "call_signal", signal: sig })); deliveredWs = true; } catch (_) {}
      }
    }
  }
  const queue = pendingSignals.get(target) || [];
  queue.push(sig);
  pendingSignals.set(target, queue.slice(-40));
  return deliveredWs;
}

function broadcastPresence(sanadId, presence) {
  const payload = JSON.stringify({ type: "presence_update", sanadId, presence });
  for (const sockets of clientsBySanad.values()) {
    for (const sock of sockets) {
      if (sock.readyState === 1) { try { sock.send(payload); } catch (_) {} }
    }
  }
}

function setCors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
}

function readJson(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; if (body.length > 55 * 1024 * 1024) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(body || "{}")); } catch (_) { resolve({}); } });
    req.on("error", () => resolve({}));
  });
}

const RADIO_STREAMS = {
  sanad: [
    process.env.SANAD_RADIO_URL || "https://stream.zeno.fm/0r0xa792kwzuv",
    "https://ice1.somafm.com/groovesalad-128-mp3"
  ],
  quran: [
    process.env.QURAN_RADIO_URL || "https://backup.qurankareem.info:8443/stream",
    "https://n0e.radiojar.com/8s5u5tpdtwzuv"
  ]
};

function proxyAudioStream(station, res) {
  const list = RADIO_STREAMS[station] || RADIO_STREAMS.sanad;
  let idx = 0;
  const attempt = () => {
    if (idx >= list.length) {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "radio_unavailable" }));
      return;
    }
    const url = list[idx++];
    const client = url.startsWith("https") ? require("node:https") : http;
    const req = client.get(url, (upstream) => {
      if (upstream.statusCode >= 300 && upstream.statusCode < 400 && upstream.headers.location) {
        upstream.resume();
        return attempt();
      }
      if (upstream.statusCode !== 200) {
        upstream.resume();
        return attempt();
      }
      res.writeHead(200, {
        "Content-Type": upstream.headers["content-type"] || "audio/mpeg",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive"
      });
      upstream.pipe(res);
      res.on("close", () => upstream.destroy());
    });
    req.on("error", attempt);
    req.setTimeout(5000, () => { req.destroy(); attempt(); });
  };
  attempt();
}

const server = http.createServer(async (req, res) => {
  setCors(res);
  if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }

  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const p = url.pathname;

  if (p === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, service: "SANAD", wsClients: clientsBySanad.size, ts: Date.now() }));
  }

  if (p === "/api/radio/stream/sanad") return proxyAudioStream("sanad", res);
  if (p === "/api/radio/stream/quran") return proxyAudioStream("quran", res);

  if (p === "/api/contacts/directory" && req.method === "GET") {
    const onlineSet = new Set(clientsBySanad.keys());
    const contacts = store.contacts.map((c) => ({ ...c, online: onlineSet.has(c.code) || !!c.online }));
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, contacts }));
  }

  if (p === "/api/contacts/upsert" && req.method === "POST") {
    const body = await readJson(req);
    const code = String(body.sanadCode || "").trim();
    if (code) {
      const idx = store.contacts.findIndex((c) => c.code === code);
      const entry = { code, name: String(body.name || code).trim(), plan: String(body.plan || "SANAD"), online: clientsBySanad.has(code) };
      if (idx >= 0) store.contacts[idx] = { ...store.contacts[idx], ...entry };
      else store.contacts.push(entry);
      persistStore();
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (p === "/api/messages/sync" && req.method === "GET") {
    const sanadId = String(url.searchParams.get("sanadId") || "").trim();
    const since = Number(url.searchParams.get("since") || 0);
    const messages = store.messages.filter((m) => {
      if (since && Number(m.ts || 0) <= since) return false;
      if (!sanadId) return false;
      return m.from === sanadId || m.to === sanadId || (Array.isArray(m.members) && m.members.includes(sanadId));
    });
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, messages }));
  }

  if (p === "/api/messages/send" && req.method === "POST") {
    const msg = await readJson(req);
    if (msg?.id) {
      msg.ts = Number(msg.ts || Date.now());
      const idx = store.messages.findIndex((x) => x.id === msg.id);
      if (idx >= 0) store.messages[idx] = { ...store.messages[idx], ...msg };
      else store.messages.push(msg);
      persistStore();

      const targets = Array.isArray(msg.members) && msg.members.length ? msg.members : [msg.to];
      let delivered = false;
      for (const t of targets) {
        const sockets = clientsBySanad.get(String(t || ""));
        if (sockets && sockets.size) {
          for (const s of sockets) {
            if (s.readyState === 1) { try { s.send(JSON.stringify({ type: "new_message", message: msg })); delivered = true; } catch (_) {} }
          }
        }
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ok: true, delivered }));
    }
    res.writeHead(400, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: false }));
  }

  if (p === "/api/messages/edit" && req.method === "POST") {
    const body = await readJson(req);
    const m = store.messages.find((x) => x.id === body.id);
    if (m) { m.text = String(body.text || m.text); m.edited = true; persistStore(); }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (p === "/api/messages/delete" && req.method === "POST") {
    const body = await readJson(req);
    const m = store.messages.find((x) => x.id === body.id);
    if (m && body.scope === "both") { m.deletedForBoth = true; persistStore(); }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (p === "/api/calls/signal" && req.method === "POST") {
    const sig = await readJson(req);
    const deliveredWs = pushSignal(sig.to, sig);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, deliveredWs }));
  }

  if (p === "/api/calls/signals" && req.method === "GET") {
    const sanadId = String(url.searchParams.get("sanadId") || "").trim();
    const signals = pendingSignals.get(sanadId) || [];
    pendingSignals.delete(sanadId);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, signals }));
  }

  if (p === "/api/calls/log" && req.method === "POST") {
    const body = await readJson(req);
    store.calls.unshift({ id: "c_" + Date.now(), ...body, ts: Date.now() });
    persistStore();
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (p === "/api/calls" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, calls: store.calls.slice(0, 100) }));
  }

  if (p === "/api/uploads" && req.method === "POST") {
    const body = await readJson(req);
    const safeName = `${Date.now()}_${String(body.name || "file").replace(/[^a-zA-Z0-9._-]/g, "_")}`;
    const dataUrl = String(body.dataUrl || "");
    const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      fs.writeFileSync(path.join(UPLOAD_DIR, safeName), Buffer.from(match[2], "base64"));
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ok: true, url: `/uploads/${safeName}` }));
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, url: "" }));
  }

  if (p.startsWith("/uploads/")) {
    const filePath = path.join(UPLOAD_DIR, path.basename(p));
    if (fs.existsSync(filePath)) {
      res.writeHead(200);
      return fs.createReadStream(filePath).pipe(res);
    }
  }

  if (p === "/api/support/ticket" && req.method === "POST") {
    const body = await readJson(req);
    store.tickets.unshift({ ...body, ts: Date.now() });
    persistStore();
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (p === "/api/ai/chat" && req.method === "POST") {
    const body = await readJson(req);
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ ok: true, reply: `SANAD AI: تم استلام طلبك (${String(body.prompt || "").slice(0, 120)}).` }));
  }

  // Serve index.html if present
  const indexPath = path.join(process.cwd(), "public", "index.html");
  if (fs.existsSync(indexPath) && (p === "/" || p === "/index.html")) {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return fs.createReadStream(indexPath).pipe(res);
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: false, error: "not_found" }));
});

const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws) => {
  let registeredId = "";
  ws.on("message", (raw) => {
    let msg = null;
    try { msg = JSON.parse(String(raw || "{}")); } catch (_) { return; }
    if (!msg || !msg.type) return;

    if (msg.type === "ping") {
      try { ws.send(JSON.stringify({ type: "pong", ts: Date.now() })); } catch (_) {}
      return;
    }

    if (msg.type === "register_sanad") {
      registeredId = String(msg.sanadId || "").trim();
      if (registeredId) {
        if (!clientsBySanad.has(registeredId)) clientsBySanad.set(registeredId, new Set());
        clientsBySanad.get(registeredId).add(ws);
        broadcastPresence(registeredId, msg.presence || "online");
        const queued = pendingSignals.get(registeredId) || [];
        if (queued.length) {
          for (const sig of queued) { try { ws.send(JSON.stringify({ type: "call_signal", signal: sig })); } catch (_) {} }
          pendingSignals.delete(registeredId);
        }
      }
      return;
    }

    if (msg.type === "presence_update" && msg.sanadId) {
      broadcastPresence(String(msg.sanadId), String(msg.presence || "online"));
      return;
    }

    if (msg.type === "call_signal" && msg.signal) {
      pushSignal(msg.signal.to, msg.signal);
      return;
    }

    if (msg.type === "new_message" && msg.message?.id) {
      const m = { ...msg.message, ts: Number(msg.message.ts || Date.now()) };
      store.messages.push(m);
      persistStore();
      const targets = Array.isArray(m.members) && m.members.length ? m.members : [m.to];
      for (const t of targets) {
        const sockets = clientsBySanad.get(String(t || ""));
        if (sockets) for (const s of sockets) if (s !== ws && s.readyState === 1) { try { s.send(JSON.stringify({ type: "new_message", message: m })); } catch (_) {} }
      }
      return;
    }

    if ((msg.type === "typing" || msg.type === "read_receipt" || msg.type === "key_exchange" || msg.type === "delete_message") && msg.to) {
      const sockets = clientsBySanad.get(String(msg.to));
      if (sockets) for (const s of sockets) if (s.readyState === 1) { try { s.send(JSON.stringify(msg)); } catch (_) {} }
    }
  });

  ws.on("close", () => {
    if (registeredId && clientsBySanad.has(registeredId)) {
      const set = clientsBySanad.get(registeredId);
      set.delete(ws);
      if (set.size === 0) {
        clientsBySanad.delete(registeredId);
        broadcastPresence(registeredId, "offline");
      }
    }
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD server listening on :${PORT}`);
});
