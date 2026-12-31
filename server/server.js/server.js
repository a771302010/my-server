"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";
const ALLOW_DEV_VOUCHERS = process.env.ALLOW_DEV_VOUCHERS === "1";

const SERVER_DIR = __dirname;
const APP_ROOT = fs.existsSync(path.join(SERVER_DIR, "public"))
  ? SERVER_DIR
  : path.resolve(SERVER_DIR, "..");
const PUBLIC_DIR = path.join(APP_ROOT, "public");
const PREVIEW_DIR = path.join(PUBLIC_DIR, "sanad-v136-preview");
const DATA_FILE = path.join(APP_ROOT, "sanad-server-data.json");
const UPLOADS_DIR = path.join(APP_ROOT, "uploads");

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".zip": "application/zip",
  ".txt": "text/plain; charset=utf-8",
  ".webm": "audio/webm",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg"
};

const TIERS = {
  T1:  { id: "T1",  prefix: "881",  priceUsd: 1 },
  T2:  { id: "T2",  prefix: "882",  priceUsd: 2 },
  T3:  { id: "T3",  prefix: "883",  priceUsd: 3 },
  T5:  { id: "T5",  prefix: "8885", priceUsd: 5 },
  T10: { id: "T10", prefix: "8888", priceUsd: 10 }
};

const CLOUD_PLANS = {
  CLOUD_5G:   { id: "CLOUD_5G",   quotaMb: 5 * 1024 },
  CLOUD_25G:  { id: "CLOUD_25G",  quotaMb: 25 * 1024 },
  CLOUD_100G: { id: "CLOUD_100G", quotaMb: 100 * 1024 }
};

const DEFAULT_DB = {
  usedVouchers: [],
  sessions: {},
  numbers: {}
};

function loadDB() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
      return {
        usedVouchers: Array.isArray(parsed.usedVouchers) ? parsed.usedVouchers : [],
        sessions: parsed.sessions && typeof parsed.sessions === "object" ? parsed.sessions : {},
        numbers: parsed.numbers && typeof parsed.numbers === "object" ? parsed.numbers : {}
      };
    }
  } catch (_) {}
  return structuredClone(DEFAULT_DB);
}

let db = loadDB();
let saveTimer = null;

function flushDBNow() {
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    const tmpFile = `${DATA_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), "utf8");
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error("خطأ في حفظ قاعدة البيانات:", err.message);
  }
}

function persistDB() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushDBNow, 150);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "X-Content-Type-Options": "nosniff",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-File-Name"
  });
  res.end(body);
}

function readBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on("data", (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error("حجم الملف يتجاوز الحد المسموح"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function getBearerToken(req) {
  const auth = String(req.headers.authorization || "");
  if (auth.toLowerCase().startsWith("bearer ")) return auth.slice(7).trim();
  return "";
}

function getSafeOrigin(req) {
  const proto = String(req.headers["x-forwarded-proto"] || "http").toLowerCase() === "https"
    ? "https"
    : "http";
  const hostHeader = String(req.headers.host || `localhost:${PORT}`).replace(/[^a-zA-Z0-9.:-]/g, "");
  return `${proto}://${hostHeader || `localhost:${PORT}`}`;
}

function generateUniqueNumber(prefix) {
  const cleanPrefix = String(prefix || "881").replace(/\D/g, "") || "881";
  for (let i = 0; i < 80; i++) {
    const suffix = String(crypto.randomInt(100000, 999999));
    const candidate = `${cleanPrefix}${suffix}`.slice(0, 8);
    if (!db.numbers[candidate]) return candidate;
  }
  return `${cleanPrefix}${Date.now().toString().slice(-5)}`.slice(0, 8);
}

function isCloudVoucherValid(code, planId) {
  const normalized = String(code || "").trim().toUpperCase();
  if (!normalized) return ALLOW_DEV_VOUCHERS;
  if (ALLOW_DEV_VOUCHERS) return true;
  if (normalized.startsWith("SND-CLD")) return true;
  if (planId === "CLOUD_5G" && normalized.includes("5")) return true;
  if (planId === "CLOUD_25G" && normalized.includes("25")) return true;
  if (planId === "CLOUD_100G" && normalized.includes("100")) return true;
  return false;
}

function serveFromDir(baseDir, relPath, res) {
  const resolved = path.resolve(baseDir, relPath);
  const rootResolved = path.resolve(baseDir);
  if (!resolved.startsWith(rootResolved + path.sep) && resolved !== rootResolved) {
    sendJson(res, 403, { error: "وصول غير مسموح" });
    return true;
  }
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    return false;
  }
  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, {
    "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
    "X-Content-Type-Options": "nosniff"
  });
  fs.createReadStream(resolved).pipe(res);
  return true;
}

function serveStaticFile(relPath, res) {
  const cleanRel = relPath.replace(/^\/+/, "");
  if (serveFromDir(PUBLIC_DIR, cleanRel, res)) return true;
  if (fs.existsSync(PREVIEW_DIR) && serveFromDir(PREVIEW_DIR, cleanRel, res)) return true;
  return false;
}

/* خريطة اتصالات WebSocket: number -> Set<socket> */
const peersSocketMap = new Map();

function registerSocket(num, socket) {
  if (!peersSocketMap.has(num)) peersSocketMap.set(num, new Set());
  peersSocketMap.get(num).add(socket);
}

function unregisterSocket(num, socket) {
  const set = peersSocketMap.get(num);
  if (!set) return;
  set.delete(socket);
  if (set.size === 0) peersSocketMap.delete(num);
}

function encodeWsFrame(payloadText, opcode = 0x81) {
  const payload = Buffer.from(payloadText, "utf8");
  const len = payload.length;
  if (len < 126) {
    return Buffer.concat([Buffer.from([opcode, len]), payload]);
  }
  if (len < 65536) {
    const header = Buffer.alloc(4);
    header[0] = opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
    return Buffer.concat([header, payload]);
  }
  const header = Buffer.alloc(10);
  header[0] = opcode;
  header[1] = 127;
  header.writeBigUInt64BE(BigInt(len), 2);
  return Buffer.concat([header, payload]);
}

function sendWsJson(socket, obj) {
  if (socket.destroyed || !socket.writable) return;
  try {
    socket.write(encodeWsFrame(JSON.stringify(obj), 0x81));
  } catch (_) {}
}

function routeWsPacket(fromNum, fromSocket, pkt) {
  if (!pkt || typeof pkt !== "object") return;
  const targetNum = String(pkt.to || "").trim();
  if (!targetNum) return;
  const targets = peersSocketMap.get(targetNum);
  if (!targets || targets.size === 0) {
    sendWsJson(fromSocket, { type: "offline_peer", to: targetNum, id: pkt.msg && pkt.msg.id });
    return;
  }

  const outgoing = { ...pkt, from: fromNum };
  if (outgoing.msg && typeof outgoing.msg === "object") {
    outgoing.msg = { ...outgoing.msg, from: fromNum, to: targetNum, status: "delivered" };
  }
  for (const sock of targets) {
    sendWsJson(sock, outgoing);
  }
}

function parseWsFrames(buffer, onMessage, onPing) {
  let offset = 0;
  while (offset + 2 <= buffer.length) {
    const b0 = buffer[offset];
    const b1 = buffer[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let payloadLen = b1 & 0x7f;
    let headerLen = 2;

    if (payloadLen === 126) {
      if (offset + 4 > buffer.length) break;
      payloadLen = buffer.readUInt16BE(offset + 2);
      headerLen = 4;
    } else if (payloadLen === 127) {
      if (offset + 10 > buffer.length) break;
      payloadLen = Number(buffer.readBigUInt64BE(offset + 2));
      headerLen = 10;
    }

    const maskLen = masked ? 4 : 0;
    const frameEnd = offset + headerLen + maskLen + payloadLen;
    if (frameEnd > buffer.length) break;

    let data = buffer.subarray(offset + headerLen + maskLen, frameEnd);
    if (masked) {
      const maskKey = buffer.subarray(offset + headerLen, offset + headerLen + 4);
      const unmasked = Buffer.alloc(data.length);
      for (let i = 0; i < data.length; i++) {
        unmasked[i] = data[i] ^ maskKey[i % 4];
      }
      data = unmasked;
    }

    if (opcode === 0x8) return { close: true, rest: Buffer.alloc(0) };
    if (opcode === 0x9 && onPing) onPing(data);
    if (opcode === 0x1 || opcode === 0x2) onMessage(data.toString("utf8"));
    offset = frameEnd;
  }
  return { close: false, rest: buffer.subarray(offset) };
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(urlObj.pathname);

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type,Authorization,X-File-Name"
    });
    return res.end();
  }

  if (req.method === "GET" && pathname === "/health") {
    return sendJson(res, 200, {
      ok: true,
      service: "sanad-backend",
      devVouchers: ALLOW_DEV_VOUCHERS,
      onlinePeers: peersSocketMap.size
    });
  }

  if (req.method === "GET" && pathname.startsWith("/uploads/")) {
    const safeName = path.basename(pathname);
    const fullPath = path.join(UPLOADS_DIR, safeName);
    if (!fs.existsSync(fullPath)) return sendJson(res, 404, { error: "الملف غير موجود" });
    const ext = path.extname(safeName).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": `inline; filename="${encodeURIComponent(safeName)}"`
    });
    return fs.createReadStream(fullPath).pipe(res);
  }

  if (req.method === "GET") {
    if (pathname === "/" || pathname === "/index.html") {
      if (serveStaticFile("index.html", res)) return;
    }
    if (pathname.endsWith("/")) {
      if (serveStaticFile(path.join(pathname, "index.html"), res)) return;
    }
    if (serveStaticFile(pathname, res)) return;
  }

  if (req.method === "POST" && pathname === "/vouchers/redeem") {
    try {
      const raw = await readBody(req, 1024 * 1024);
      const body = JSON.parse(raw.toString("utf8") || "{}");
      const rawCode = String(body.code || "").trim().toUpperCase();
      const code = rawCode || (ALLOW_DEV_VOUCHERS ? `AUTO-${crypto.randomBytes(3).toString("hex").toUpperCase()}` : "");
      const tier = TIERS[body.tierId] || TIERS.T1;

      if (!ALLOW_DEV_VOUCHERS && (!code || code.length < 4 || code.length > 64)) {
        return sendJson(res, 400, { error: "أدخل رمز قسيمة صحيح" });
      }
      if (!ALLOW_DEV_VOUCHERS && db.usedVouchers.includes(code)) {
        return sendJson(res, 409, { error: "تم استخدام هذه القسيمة مسبقاً" });
      }

      const customPrefix = ALLOW_DEV_VOUCHERS && /^\d{2,4}$/.test(code) ? code : tier.prefix;
      const number = generateUniqueNumber(customPrefix);
      const token = crypto.randomBytes(24).toString("hex");

      const usageKey = ALLOW_DEV_VOUCHERS ? `${code || "DEV"}_${Date.now()}` : code;
      db.usedVouchers.push(usageKey);
      db.sessions[token] = {
        number,
        tierId: tier.id,
        cloudPlan: "",
        cloudExpiry: "",
        cloudUsedMb: 0,
        createdAt: new Date().toISOString()
      };
      db.numbers[number] = { token, tierId: tier.id };
      persistDB();

      return sendJson(res, 200, { ok: true, number, token, tierId: tier.id, priceUsd: tier.priceUsd });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "طلب غير صالح" });
    }
  }

  if (req.method === "POST" && pathname === "/subscriptions/cloud") {
    try {
      const token = getBearerToken(req);
      const session = db.sessions[token];
      if (!session) return sendJson(res, 401, { error: "جلسة غير صالحة، فعّل رقمك أولاً" });

      const raw = await readBody(req, 1024 * 1024);
      const body = JSON.parse(raw.toString("utf8") || "{}");
      const planId = String(body.planId || "CLOUD_5G");
      const voucherCode = String(body.voucherCode || "").trim().toUpperCase();

      if (!CLOUD_PLANS[planId]) return sendJson(res, 400, { error: "باقة سحابة غير معروفة" });
      if (!ALLOW_DEV_VOUCHERS && voucherCode && db.usedVouchers.includes(voucherCode)) {
        return sendJson(res, 409, { error: "تم استخدام رمز القسيمة مسبقاً" });
      }
      if (!isCloudVoucherValid(voucherCode, planId)) {
        return sendJson(res, 400, { error: "رمز قسيمة السحابة غير مطابق للباقة" });
      }

      const expiry = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
      session.cloudPlan = planId;
      session.cloudExpiry = expiry;
      if (voucherCode) {
        db.usedVouchers.push(ALLOW_DEV_VOUCHERS ? `${voucherCode}_${Date.now()}` : voucherCode);
      }
      persistDB();

      return sendJson(res, 200, {
        ok: true,
        cloudPlan: planId,
        cloudExpiry: expiry,
        cloudUsedMb: session.cloudUsedMb || 0
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "تعذر تفعيل السحابة" });
    }
  }

  if (req.method === "POST" && pathname === "/cloud/upload") {
    try {
      const token = getBearerToken(req);
      const session = db.sessions[token];
      if (!session) return sendJson(res, 401, { error: "يلزم تسجيل الدخول برقم سند مفعل" });

      const plan = CLOUD_PLANS[session.cloudPlan];
      const activeExpiry = session.cloudExpiry ? new Date(session.cloudExpiry).getTime() : 0;
      if (!plan || activeExpiry <= Date.now()) {
        return sendJson(res, 403, { error: "الرفع السحابي يتطلب اشتراكاً سنوياً نشطاً" });
      }

      const fileBuf = await readBody(req, 20 * 1024 * 1024);
      const sizeMb = Number((fileBuf.length / (1024 * 1024)).toFixed(2));
      const nextUsedMb = Number(((session.cloudUsedMb || 0) + sizeMb).toFixed(2));
      if (nextUsedMb > plan.quotaMb) return sendJson(res, 413, { error: "تم تجاوز سعة الباقة السحابية السنوية" });

      const rawName = decodeURIComponent(String(req.headers["x-file-name"] || "attachment.bin"));
      const cleanName = path.basename(rawName).replace(/[^a-zA-Z0-9._-]/g, "_");
      const storedName = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}_${cleanName}`;
      fs.writeFileSync(path.join(UPLOADS_DIR, storedName), fileBuf);

      session.cloudUsedMb = nextUsedMb;
      persistDB();

      return sendJson(res, 200, {
        ok: true,
        url: `${getSafeOrigin(req)}/uploads/${storedName}`,
        cloudUsedMb: nextUsedMb
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message || "فشل رفع الملف" });
    }
  }

  return sendJson(res, 404, { error: "المسار غير موجود" });
});

server.on("upgrade", (req, socket) => {
  const urlObj = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const num = String(urlObj.searchParams.get("num") || "").trim();
  const token = String(urlObj.searchParams.get("token") || "").trim();
  const key = String(req.headers["sec-websocket-key"] || "");

  const session = db.sessions[token];
  if (!key || !num || !session || session.number !== num) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }

  const accept = crypto
    .createHash("sha1")
    .update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
    .digest("base64");

  socket.write(
    [
      "HTTP/1.1 101 Switching Protocols",
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Accept: ${accept}`,
      "\r\n"
    ].join("\r\n")
  );

  registerSocket(num, socket);
  let rxBuf = Buffer.alloc(0);

  socket.on("data", (chunk) => {
    rxBuf = Buffer.concat([rxBuf, chunk]);
    const parsed = parseWsFrames(
      rxBuf,
      (text) => {
        try {
          const pkt = JSON.parse(text);
          if (pkt.type === "msg" || pkt.type === "presence" || pkt.type === "webrtc") {
            routeWsPacket(num, socket, pkt);
          }
        } catch (_) {}
      },
      (pingData) => {
        if (!socket.destroyed && socket.writable) {
          socket.write(encodeWsFrame(pingData.toString("utf8"), 0x8a));
        }
      }
    );
    rxBuf = parsed.rest;
    if (parsed.close) socket.destroy();
  });

  const cleanup = () => unregisterSocket(num, socket);
  socket.on("close", cleanup);
  socket.on("end", cleanup);
  socket.on("error", cleanup);
});

for (const sig of ["SIGINT", "SIGTERM"]) {
  process.on(sig, () => {
    flushDBNow();
    server.close(() => process.exit(0));
  });
}

server.listen(PORT, HOST, () => {
  console.log(`سيرفر سند يعمل على http://${HOST}:${PORT}`);
});
