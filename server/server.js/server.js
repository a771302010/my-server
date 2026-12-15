'use strict';

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = __dirname;
const PUBLIC_DIR = fs.existsSync(path.join(ROOT_DIR, "public"))
  ? path.join(ROOT_DIR, "public")
  : ROOT_DIR;
const RADIO_DIR = path.join(PUBLIC_DIR, "radio");
const DATA_DIR = path.join(ROOT_DIR, "data");
const DATA_FILE = path.join(DATA_DIR, "sanad-store.json");

const MAX_STORED_MESSAGES = 500;
const PRESENCE_TTL_MS = 90000;
const SUPPORT_CODE = "88888888";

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
  ".vcf": "text/vcard; charset=utf-8",
  ".ico": "image/x-icon"
};

const TIER_88_SCHEMES = {
  TIER_10_VIP: { prefix: "8888", width: 8 },
  TIER_5: { prefix: "888", width: 6 },
  TIER_2_5: { prefix: "885", width: 8 },
  TIER_2: { prefix: "882", width: 8 },
  TIER_1: { prefix: "881", width: 8 }
};

const store = {
  contacts: new Map(),
  peerPresence: new Map(),
  messages: [],
  emailOtps: new Map(),
  activeRooms: new Map(),
  connectedClients: new Map(),
  radioState: {
    live: true,
    activeIndex: 0,
    updatedAt: null
  }
};

let wssRef = null;

function ensureDirs() {
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
    if (!fs.existsSync(RADIO_DIR)) fs.mkdirSync(RADIO_DIR, { recursive: true });

    const playlistPath = path.join(RADIO_DIR, "playlist.json");
    if (!fs.existsSync(playlistPath)) {
      const existingAudio = fs
        .readdirSync(RADIO_DIR)
        .filter((f) => /\.(mp3|wav|ogg|m4a|webm)$/i.test(f))
        .sort()
        .map((f, idx) => ({
          id: `sanad-track-${idx + 1}`,
          title: "راديو سَنَد — البث المباشر",
          url: `/radio/${encodeURIComponent(f)}`
        }));

      fs.writeFileSync(
        playlistPath,
        JSON.stringify({ tracks: existingAudio }, null, 2),
        "utf8"
      );
    }

    if (!store.contacts.has(SUPPORT_CODE)) {
      store.contacts.set(SUPPORT_CODE, {
        sanadCode: SUPPORT_CODE,
        cardNumber: SUPPORT_CODE,
        name: "خدمة العملاء والسنترال — SANAD",
        tier: "TIER_10_VIP",
        status: "active",
        source: "admin_issued",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
    }
  } catch (err) {
    console.error("Directory init error:", err.message);
  }
}

function saveStore() {
  try {
    ensureDirs();
    const snapshot = {
      savedAt: new Date().toISOString(),
      contacts: Array.from(store.contacts.entries()),
      messages: store.messages.slice(-MAX_STORED_MESSAGES),
      radioState: store.radioState
    };
    const tmp = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(snapshot, null, 2), "utf8");
    fs.renameSync(tmp, DATA_FILE);
  } catch (err) {
    console.error("Save store error:", err.message);
  }
}

function loadStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (!raw || typeof raw !== "object") return;
    if (Array.isArray(raw.contacts)) store.contacts = new Map(raw.contacts);
    if (Array.isArray(raw.messages)) store.messages = raw.messages.slice(-MAX_STORED_MESSAGES);
    if (raw.radioState && typeof raw.radioState === "object") {
      store.radioState = {
        live: raw.radioState.live !== undefined ? Boolean(raw.radioState.live) : true,
        activeIndex: Math.max(0, Number(raw.radioState.activeIndex) || 0),
        updatedAt: raw.radioState.updatedAt || null
      };
    }
  } catch (err) {
    console.error("Load store error:", err.message);
  }
}

function normalizeDigits(v = "") {
  return String(v || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[^\d]/g, "");
}

function isValidSanad88(rawCode = "") {
  const clean = normalizeDigits(rawCode);
  if (!/^88\d{4,12}$/.test(clean)) return false;
  const entry = store.contacts.get(clean);
  if (entry && entry.status === "suspended") return false;
  return true;
}

function ensureRegistered88(rawCode = "", name = "") {
  const clean = normalizeDigits(rawCode);
  if (!/^88\d{4,12}$/.test(clean)) return null;
  if (!store.contacts.has(clean)) {
    return upsertIssued88Contact({
      sanadCode: clean,
      name: name || clean,
      tier: clean.startsWith("8888") ? "TIER_10_VIP" : "TIER_2_5",
      source: "server_issued_88"
    });
  }
  return store.contacts.get(clean);
}

function build88Code(tier = "TIER_10_VIP") {
  const scheme = TIER_88_SCHEMES[tier] || TIER_88_SCHEMES.TIER_2_5;
  if (tier === "TIER_10_VIP") {
    for (let i = 0; i < 40; i++) {
      const d = String(crypto.randomInt(10, 100));
      const candidate = `8888${d}${d}`;
      if (!store.contacts.has(candidate)) return candidate;
    }
  }
  const prefix = scheme.prefix;
  const tailLen = Math.max(3, scheme.width - prefix.length);

  for (let i = 0; i < 40; i++) {
    const min = Math.pow(10, tailLen - 1);
    const max = Math.pow(10, tailLen) - 1;
    const tail = String(crypto.randomInt(min, max + 1));
    const candidate = `${prefix}${tail}`;
    if (!store.contacts.has(candidate)) {
      return candidate;
    }
  }
  return `${prefix}${String(Date.now()).slice(-tailLen)}`;
}

function upsertIssued88Contact({ sanadCode, name, tier = "TIER_10_VIP", source = "server_issued_88" }) {
  const cleanRequested = normalizeDigits(sanadCode);
  const existing = cleanRequested ? store.contacts.get(cleanRequested) : null;
  const finalCode = existing
    ? cleanRequested
    : (/^88\d{4,12}$/.test(cleanRequested) ? cleanRequested : build88Code(tier));

  const record = {
    ...(existing || {}),
    sanadCode: finalCode,
    cardNumber: finalCode,
    name: String(name || existing?.name || finalCode).trim() || finalCode,
    tier: TIER_88_SCHEMES[tier] ? tier : (existing?.tier || "TIER_2_5"),
    status: existing?.status || "active",
    source: existing?.source || source,
    createdAt: existing?.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  store.contacts.set(finalCode, record);
  saveStore();
  return record;
}

function readRadioCatalog() {
  let tracks = [];
  const playlistPath = path.join(RADIO_DIR, "playlist.json");

  if (fs.existsSync(playlistPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(playlistPath, "utf8"));
      const rawList = Array.isArray(parsed)
        ? parsed
        : (Array.isArray(parsed?.tracks) ? parsed.tracks : (Array.isArray(parsed?.items) ? parsed.items : []));

      tracks = rawList
        .map((item, idx) => {
          if (typeof item === "string") {
            const u = item.startsWith("/") ? item : `/radio/${item.replace(/^\/+/, "")}`;
            return { id: `pl-${idx + 1}`, title: "راديو سَنَد — البث المباشر", url: u };
          }
          const rawUrl = String(item.url || item.src || item.file || "");
          const u = rawUrl ? (rawUrl.startsWith("/") ? rawUrl : `/radio/${rawUrl.replace(/^\/+/, "")}`) : "";
          return {
            id: item.id || `pl-${idx + 1}`,
            title: "راديو سَنَد — البث المباشر",
            url: u
          };
        })
        .filter((x) => Boolean(x.url));
    } catch (_) {}
  }

  if (fs.existsSync(RADIO_DIR)) {
    try {
      const diskTracks = fs
        .readdirSync(RADIO_DIR)
        .filter((f) => /\.(mp3|wav|ogg|m4a|webm)$/i.test(f))
        .sort()
        .map((f, idx) => ({
          id: `tr-${idx + 1}`,
          title: "راديو سَنَد — البث المباشر",
          url: `/radio/${encodeURIComponent(f)}`
        }));

      const seenUrls = new Set(tracks.map((x) => x.url));
      for (const dt of diskTracks) {
        if (!seenUrls.has(dt.url)) {
          tracks.push(dt);
          seenUrls.add(dt.url);
        }
      }
    } catch (_) {}
  }

  const safeIdx = tracks.length
    ? Math.max(0, Number(store.radioState.activeIndex || 0)) % tracks.length
    : 0;

  return {
    live: Boolean(store.radioState.live),
    activeIndex: safeIdx,
    updatedAt: store.radioState.updatedAt,
    tracks
  };
}

function setPresence(sanadId, mode = "online", platform = "web") {
  const code = normalizeDigits(sanadId);
  if (!code) return null;
  const rec = {
    sanadId: code,
    mode: ["online", "hidden", "offline"].includes(mode) ? mode : "online",
    platform: String(platform || "web"),
    lastSeen: Date.now()
  };
  store.peerPresence.set(code, rec);
  return rec;
}

function isOnlineNow(sanadId) {
  const code = normalizeDigits(sanadId);
  if (!code) return false;
  const rec = store.peerPresence.get(code);
  const fresh = rec && rec.mode === "online" && (Date.now() - rec.lastSeen < PRESENCE_TTL_MS);
  if (fresh) return true;
  if (!wssRef?.clients) return false;
  for (const cl of wssRef.clients) {
    const meta = store.connectedClients.get(cl._sanadSocketId);
    if (cl.readyState === 1 && normalizeDigits(meta?.sanadId) === code) return true;
  }
  return false;
}

function broadcastAll(payload, excludeSocketId = null) {
  if (!wssRef?.clients) return;
  const raw = JSON.stringify(payload);
  for (const cl of wssRef.clients) {
    if (cl.readyState === 1 && cl._sanadSocketId !== excludeSocketId) {
      try { cl.send(raw); } catch (_) {}
    }
  }
}

function sendDirect(targetCode, payload) {
  const code = normalizeDigits(targetCode);
  if (!code || !wssRef?.clients) return false;
  const raw = JSON.stringify(payload);
  let sent = 0;
  for (const cl of wssRef.clients) {
    const meta = store.connectedClients.get(cl._sanadSocketId);
    if (cl.readyState === 1 && normalizeDigits(meta?.sanadId) === code) {
      try {
        cl.send(raw);
        sent += 1;
      } catch (_) {}
    }
  }
  return sent > 0;
}

function appendMessage(msg) {
  if (!msg?.id) return;
  if (store.messages.some((m) => String(m.id) === String(msg.id))) return;
  store.messages.push(msg);
  if (store.messages.length > MAX_STORED_MESSAGES) {
    store.messages = store.messages.slice(-MAX_STORED_MESSAGES);
  }
  saveStore();
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (ch) => {
      raw += ch;
      if (raw.length > 10 * 1024 * 1024) {
        reject(new Error("payload_too_large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

function baseHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function jsonRes(res, status, data) {
  baseHeaders(res);
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.writeHead(status);
  res.end(JSON.stringify(data));
}

function resolvePublicFile(reqPath) {
  const clean = reqPath === "/" ? "/index.html" : reqPath;
  const full = path.resolve(PUBLIC_DIR, "." + clean);
  const rootReal = fs.realpathSync(PUBLIC_DIR);
  const rootSep = rootReal.endsWith(path.sep) ? rootReal : rootReal + path.sep;
  if (!full.startsWith(rootSep) && full !== rootReal) return null;
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return null;
  const fileReal = fs.realpathSync(full);
  if (!fileReal.startsWith(rootSep) && fileReal !== rootReal) return null;
  return fileReal;
}

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, buf) => {
    if (err) {
      baseHeaders(res);
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("Not Found");
    }
    const ext = path.extname(filePath).toLowerCase();
    baseHeaders(res);
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const pathname = decodeURIComponent(url.pathname);

    if (req.method === "OPTIONS") {
      baseHeaders(res);
      res.writeHead(204);
      return res.end();
    }

    if (req.method === "GET" && (pathname === "/api/state" || pathname === "/api/health")) {
      return jsonRes(res, 200, {
        ok: true,
        supportCode: SUPPORT_CODE,
        timestamp: new Date().toISOString(),
        radio: readRadioCatalog(),
        messages: store.messages.slice(-150)
      });
    }

    if (req.method === "GET" && pathname === "/api/contacts") {
      const list = Array.from(store.contacts.values()).filter((c) => c.status !== "suspended");
      return jsonRes(res, 200, { ok: true, contacts: list });
    }

    if (req.method === "POST" && pathname === "/api/contacts/verify") {
      const body = await readJson(req);
      const code = normalizeDigits(body.sanadCode || "");
      if (!isValidSanad88(code)) {
        return jsonRes(res, 400, { ok: false, verified: false, error: "invalid_88_format" });
      }
      const contact = ensureRegistered88(code);
      return jsonRes(res, 200, { ok: true, verified: true, contact });
    }

    if (req.method === "POST" && pathname === "/api/otp/send") {
      const body = await readJson(req);
      const email = String(body.email || "").trim().toLowerCase();
      const code = String(body.code || crypto.randomInt(100000, 999999));
      if (!email || !email.includes("@")) {
        return jsonRes(res, 400, { ok: false, error: "invalid_email" });
      }
      store.emailOtps.set(email, { code, at: Date.now() });
      return jsonRes(res, 200, { ok: true, email, code });
    }

    if (req.method === "POST" && pathname === "/api/contacts/upsert") {
      const body = await readJson(req);
      const tier = TIER_88_SCHEMES[body.tier] ? body.tier : "TIER_10_VIP";
      const requested = normalizeDigits(body.sanadCode || "");
      const codeToUse = requested || build88Code(tier);
      const contact = upsertIssued88Contact({
        sanadCode: codeToUse,
        name: body.name || codeToUse,
        tier,
        source: body.source || "server_issued_88"
      });
      broadcastAll({ type: "contact_updated", contact });
      return jsonRes(res, 200, { ok: true, contact });
    }

    if (req.method === "GET" && pathname === "/api/radio/state") {
      return jsonRes(res, 200, { ok: true, radio: readRadioCatalog() });
    }

    if (req.method === "POST" && pathname === "/api/radio/state") {
      const body = await readJson(req);
      if (typeof body.live === "boolean") store.radioState.live = body.live;
      if (body.activeIndex !== undefined) {
        const idx = Number(body.activeIndex);
        if (Number.isFinite(idx) && idx >= 0) {
          store.radioState.activeIndex = Math.floor(idx);
        }
      }
      store.radioState.updatedAt = new Date().toISOString();
      saveStore();
      const radio = readRadioCatalog();
      broadcastAll({ type: "radio_state", radio });
      return jsonRes(res, 200, { ok: true, radio });
    }

    if (req.method === "POST" && pathname === "/api/messages/send") {
      const body = await readJson(req);
      const senderId = normalizeDigits(body.senderId || body.senderName || "");
      const threadId = String(body.threadId || "general");
      const text = String(body.text || "").trim();
      const rawTo = String(body.recipientPhone || "").trim();
      const toCode = normalizeDigits(rawTo);

      if (!senderId || !isValidSanad88(senderId)) {
        return jsonRes(res, 403, { ok: false, error: "sender_not_valid_88" });
      }
      ensureRegistered88(senderId);

      if (!text) {
        return jsonRes(res, 400, { ok: false, error: "empty_message" });
      }
      if (threadId === "general") {
        if (!toCode || !isValidSanad88(toCode)) {
          return jsonRes(res, 403, { ok: false, error: "recipient_not_valid_88" });
        }
        ensureRegistered88(toCode);
      }

      const msg = {
        id: String(body.id || `msg-${Date.now()}-${crypto.randomInt(100, 999)}`),
        threadId,
        senderId,
        senderName: senderId,
        recipientPhone: threadId === "general" ? toCode : undefined,
        text,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      };

      appendMessage(msg);

      if (threadId === "general") {
        sendDirect(toCode, { type: "new_message", message: msg });
        sendDirect(senderId, { type: "new_message", message: msg });
      } else {
        broadcastAll({ type: "new_message", message: msg });
      }

      return jsonRes(res, 200, {
        ok: true,
        recipientOnline: toCode ? isOnlineNow(toCode) : false,
        message: msg
      });
    }

    if (req.method === "POST" && pathname === "/api/calls/signal") {
      const body = await readJson(req);
      const action = String(body.action || "start");
      const mode = String(body.mode || "direct");
      const fromCode = normalizeDigits(body.from || "");
      const toCode = normalizeDigits(body.to || "");
      const roomCode = String(body.roomCode || "ROOM-8801").trim() || "ROOM-8801";

      if (!fromCode || !isValidSanad88(fromCode)) {
        return jsonRes(res, 403, { ok: false, error: "caller_not_valid_88" });
      }
      ensureRegistered88(fromCode);

      if (mode === "direct") {
        if (!toCode || !isValidSanad88(toCode)) {
          return jsonRes(res, 403, { ok: false, error: "target_not_valid_88" });
        }
        ensureRegistered88(toCode);
      }

      if (action === "broadcast_start") {
        store.radioState.live = true;
        store.radioState.updatedAt = new Date().toISOString();
        saveStore();
        broadcastAll({ type: "radio_state", radio: readRadioCatalog() });
      } else if (action === "broadcast_stop") {
        store.radioState.live = false;
        store.radioState.updatedAt = new Date().toISOString();
        saveStore();
        broadcastAll({ type: "radio_state", radio: readRadioCatalog() });
      }

      const packet = {
        type: "call_signal",
        action,
        mode,
        callKind: String(body.callKind || "audio"),
        from: fromCode,
        to: mode === "direct" ? toCode : roomCode,
        roomCode,
        at: new Date().toISOString()
      };

      if (mode === "direct") {
        sendDirect(toCode, packet);
      } else {
        broadcastAll(packet);
      }

      return jsonRes(res, 200, { ok: true, signal: packet });
    }

    if (pathname.startsWith("/api/")) {
      return jsonRes(res, 404, { ok: false, error: "api_not_found" });
    }

    if (req.method === "GET") {
      const file = resolvePublicFile(pathname);
      if (file) return serveFile(res, file);
      const fallback = resolvePublicFile("/index.html");
      if (fallback) return serveFile(res, fallback);
    }

    baseHeaders(res);
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not Found");
  } catch (err) {
    console.error("Server error:", err.message);
    if (!res.headersSent) jsonRes(res, 500, { ok: false, error: "internal_server_error" });
  }
});

const wss = new WebSocketServer({ server });
wssRef = wss;

wss.on("connection", (ws) => {
  const socketId = "sock-" + crypto.randomBytes(6).toString("hex");
  ws._sanadSocketId = socketId;
  store.connectedClients.set(socketId, {
    socketId,
    ws,
    sanadId: null,
    roomId: "ROOM-8801",
    connectedAt: new Date().toISOString()
  });

  ws.send(JSON.stringify({
    type: "connected",
    socketId,
    radio: readRadioCatalog()
  }));

  ws.on("message", (raw) => {
    let pkt = null;
    try { pkt = JSON.parse(String(raw || "{}")); } catch (_) { return; }
    if (!pkt || typeof pkt !== "object") return;

    const meta = store.connectedClients.get(socketId);
    if (!meta) return;

    if (pkt.type === "register_sanad") {
      const code = normalizeDigits(pkt.sanadId || "");
      if (code && isValidSanad88(code)) {
        ensureRegistered88(code);
        meta.sanadId = code;
        setPresence(code, pkt.mode || "online", pkt.platform || "web");
      }
      if (pkt.roomId) meta.roomId = String(pkt.roomId).trim();
      ws.send(JSON.stringify({ type: "registered", sanadId: meta.sanadId }));
      return;
    }

    if (pkt.type === "ping") {
      if (meta.sanadId) setPresence(meta.sanadId, "online", "web");
      try { ws.send(JSON.stringify({ type: "pong", ts: Date.now() })); } catch (_) {}
    }
  });

  ws.on("close", () => {
    const meta = store.connectedClients.get(socketId);
    if (meta?.sanadId) {
      setPresence(meta.sanadId, "offline", "web");
    }
    store.connectedClients.delete(socketId);
  });
});

ensureDirs();
loadStore();

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD 88 Server running on port ${PORT}`);
});
