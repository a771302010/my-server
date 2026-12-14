const http = require("http");
const fs = require("fs");
const path = require("path");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const ROOT_DIR = process.cwd();
const STUDIO_PUBLIC_DIR = path.join(ROOT_DIR, "sanad-unified-studio", "public");
const CORE_PUBLIC_DIR = path.join(ROOT_DIR, "public");
const SANAD_CORE_DIR = path.join(ROOT_DIR, "sanad-core");
const STORE_PATH = path.join(ROOT_DIR, "sanad-store.json");

const RADIO_PLAYLIST = {
  module: "sanad-radio-playlist",
  scope: "client-isolated",
  version: "1.1",
  basePath: "/radio/",
  continuousLoop: true,
  channelOwner: "sanad-main-wave",
  items: [
    {
      id: "track-01",
      title: "راديو سند -- المقطع الصوتي الأول (track-01.mp3)",
      type: "audio",
      src: "/radio/track-01.mp3"
    },
    {
      id: "track-02",
      title: "راديو سند -- المقطع الصوتي الثاني (track-02.mp3)",
      type: "audio",
      src: "/radio/track-02.mp3"
    },
    {
      id: "track-03",
      title: "راديو سند -- المقطع الصوتي الثالث (track-03.mp3)",
      type: "audio",
      src: "/radio/track-03.mp3"
    },
    {
      id: "track-04",
      title: "راديو سند -- المقطع الصوتي الرابع (track-04.mp3)",
      type: "audio",
      src: "/radio/track-04.mp3"
    }
  ]
};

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
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ogg": "audio/ogg",
  ".mp4": "video/mp4"
};

function loadStore() {
  const initial = {
    cards: [
      { cardNumber: "88142910", tier: "POP", subscriberName: "SANAD Pop User", status: "active" },
      { cardNumber: "88881234", tier: "VIP", subscriberName: "SANAD VIP User", status: "active" }
    ],
    otps: {},
    messages: [
      {
        id: "msg-init-1",
        threadId: "general",
        senderId: "88881234",
        senderName: "SANAD System",
        text: "مرحباً بك في منظومة SANAD الرسمية — خدمة العملاء جاهزة.",
        recordingPolicy: "mutual",
        deliveryStatus: "delivered",
        createdAt: new Date().toISOString()
      }
    ],
    closedRooms: [],
    docFaxes: [],
    mobilityBookings: [],
    medicalConsultations: [],
    presence: {}
  };

  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = JSON.parse(fs.readFileSync(STORE_PATH, "utf8"));
      return {
        ...initial,
        ...raw,
        cards: Array.isArray(raw.cards) ? raw.cards : initial.cards,
        otps: raw.otps && typeof raw.otps === "object" ? raw.otps : {},
        messages: Array.isArray(raw.messages) ? raw.messages : initial.messages,
        closedRooms: Array.isArray(raw.closedRooms) ? raw.closedRooms : [],
        docFaxes: Array.isArray(raw.docFaxes) ? raw.docFaxes : [],
        mobilityBookings: Array.isArray(raw.mobilityBookings) ? raw.mobilityBookings : [],
        medicalConsultations: Array.isArray(raw.medicalConsultations) ? raw.medicalConsultations : [],
        presence: raw.presence && typeof raw.presence === "object" ? raw.presence : {}
      };
    }
  } catch (_) {}

  saveStore(initial);
  return initial;
}

function saveStore(store) {
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), "utf8");
  } catch (_) {}
}

const store = loadStore();

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization"
  });
  res.end(JSON.stringify(payload));
}

function serveFile(req, res, filePath) {
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return false;
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  const stat = fs.statSync(filePath);
  const range = req && req.headers && req.headers.range;

  if (range && /^bytes=\d*-\d*$/.test(range)) {
    const parts = range.replace(/bytes=/, "").split("-");
    const start = parts[0] ? parseInt(parts[0], 10) : 0;
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    if (start <= end && end < stat.size) {
      res.writeHead(206, {
        "Content-Range": `bytes ${start}-${end}/${stat.size}`,
        "Accept-Ranges": "bytes",
        "Content-Length": end - start + 1,
        "Content-Type": contentType
      });
      fs.createReadStream(filePath, { start, end }).pipe(res);
      return true;
    }
  }

  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": stat.size,
    "Accept-Ranges": "bytes"
  });
  fs.createReadStream(filePath).pipe(res);
  return true;
}

function readBody(req) {
  return new Promise((resolve) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString("utf8");
      if (body.length > 2 * 1024 * 1024) req.destroy();
    });
    req.on("end", () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (_) {
        resolve({});
      }
    });
    req.on("error", () => resolve({}));
  });
}

function resolveClientHtml() {
  const candidates = [
    path.join(SANAD_CORE_DIR, "client.html"),
    path.join(CORE_PUBLIC_DIR, "client.html"),
    path.join(STUDIO_PUBLIC_DIR, "client.html"),
    path.join(ROOT_DIR, "client.html"),
    path.join(ROOT_DIR, "index.html")
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

function resolveClientRootHtml() {
  const candidates = [
    path.join(ROOT_DIR, "index.html"),
    path.join(CORE_PUBLIC_DIR, "index.html"),
    path.join(SANAD_CORE_DIR, "client.html"),
    path.join(CORE_PUBLIC_DIR, "client.html"),
    path.join(ROOT_DIR, "client.html")
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

function resolveStudioHtml() {
  const candidates = [
    path.join(STUDIO_PUBLIC_DIR, "studio-v28-index.html"),
    path.join(STUDIO_PUBLIC_DIR, "index.html"),
    path.join(ROOT_DIR, "studio-v28-index.html")
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

function resolveRadioTrackFile(trackFileName) {
  const safeName = path.basename(String(trackFileName || "")).replace(/[^a-zA-Z0-9._-]/g, "");
  if (!safeName) return null;
  const candidates = [
    path.join(ROOT_DIR, "radio", safeName),
    path.join(CORE_PUBLIC_DIR, "radio", safeName),
    path.join(SANAD_CORE_DIR, "radio", safeName),
    path.join(STUDIO_PUBLIC_DIR, "radio", safeName)
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

function generateUnique88Card(tier) {
  const prefixes = { POP: "881", BET: "882", T3: "888", VIP: "8888" };
  const prefix = prefixes[tier] || "881";
  const suffixLen = Math.max(1, 8 - prefix.length);
  const existing = new Set((store.cards || []).map((c) => String(c.cardNumber)));

  for (let i = 0; i < 200; i += 1) {
    const randomPart = String(Math.floor(Math.random() * Math.pow(10, suffixLen))).padStart(suffixLen, "0");
    const candidate = `${prefix}${randomPart}`.slice(0, 8);
    if (/^88\d{6}$/.test(candidate) && !existing.has(candidate)) {
      return candidate;
    }
  }
  return `${prefix}${String(Date.now()).slice(-suffixLen)}`.slice(0, 8);
}

function createSilentWavBuffer(durationSec = 1, sampleRate = 8000) {
  const numSamples = Math.max(800, Math.floor(durationSec * sampleRate));
  const dataSize = numSamples;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate, 28);
  buf.writeUInt16LE(1, 32);
  buf.writeUInt16LE(8, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  buf.fill(128, 44);
  return buf;
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = decodeURIComponent(parsedUrl.pathname);

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization"
    });
    return res.end();
  }

  if (pathname === "/api/health" && req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      service: "SANAD Server",
      timestamp: new Date().toISOString(),
      clientReady: Boolean(resolveClientHtml()),
      rootClientReady: Boolean(resolveClientRootHtml()),
      studioReady: Boolean(resolveStudioHtml()),
      radioPlaylistModule: RADIO_PLAYLIST.module
    });
  }

  if (pathname === "/api/radio/playlist" && req.method === "GET") {
    return sendJson(res, 200, { ok: true, playlist: RADIO_PLAYLIST });
  }

  if (pathname.startsWith(RADIO_PLAYLIST.basePath) && req.method === "GET") {
    const fileName = pathname.slice(RADIO_PLAYLIST.basePath.length);
    const localTrackFile = resolveRadioTrackFile(fileName);
    if (localTrackFile && serveFile(req, res, localTrackFile)) return;
    const wav = createSilentWavBuffer(1, 8000);
    res.writeHead(200, {
      "Content-Type": "audio/wav",
      "Cache-Control": "no-store",
      "X-Sanad-Track": encodeURIComponent(fileName || "track")
    });
    return res.end(wav);
  }

  if (pathname === "/api/radio/stream" && req.method === "GET") {
    const ch = String(parsedUrl.searchParams.get("ch") || "sanad-main-wave");
    const track = String(parsedUrl.searchParams.get("track") || "");
    if (track) {
      const localTrackFile = resolveRadioTrackFile(track);
      if (localTrackFile && serveFile(req, res, localTrackFile)) return;
    }
    const wav = createSilentWavBuffer(1, 8000);
    res.writeHead(200, {
      "Content-Type": "audio/wav",
      "Cache-Control": "no-store",
      "X-Sanad-Channel": encodeURIComponent(ch)
    });
    return res.end(wav);
  }

  if (pathname === "/api/state" && req.method === "GET") {
    return sendJson(res, 200, {
      ok: true,
      closedRooms: store.closedRooms,
      messages: store.messages,
      docFaxes: store.docFaxes,
      mobilityBookings: store.mobilityBookings,
      medicalConsultations: store.medicalConsultations,
      presence: store.presence
    });
  }

  if (pathname === "/api/presence/status" && req.method === "POST") {
    const data = await readBody(req);
    const identityId = String(data.identityId || "guest");
    const allowedStatus = ["online", "hidden", "offline"].includes(data.status) ? data.status : "online";
    store.presence[identityId] = {
      status: allowedStatus,
      language: data.language || "ar",
      updatedAt: new Date().toISOString()
    };
    saveStore(store);
    return sendJson(res, 200, { ok: true, presence: store.presence[identityId] });
  }

  if (pathname === "/api/auth/request-otp" && req.method === "POST") {
    const data = await readBody(req);
    const key = String(data.email || data.phone || "default").trim();
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const expiresAt = Date.now() + 5 * 60 * 1000;
    store.otps[key] = {
      code,
      channel: data.channel || "email",
      expiresAt
    };
    saveStore(store);
    return sendJson(res, 200, {
      ok: true,
      channel: data.channel || "email",
      expiresAt,
      expiresInSeconds: 300
    });
  }

  if (pathname === "/api/auth/verify-card" && req.method === "POST") {
    const data = await readBody(req);
    const key = String(data.email || data.phone || "").trim();
    const code = String(data.code || "").trim();

    if (key && store.otps[key]) {
      const otpEntry = store.otps[key];
      if (Date.now() > Number(otpEntry.expiresAt || 0)) {
        return sendJson(res, 400, { ok: false, message: "انتهت صلاحية رمز التحقق، يرجى طلب رمز جديد." });
      }
      if (code && code !== String(otpEntry.code)) {
        return sendJson(res, 400, { ok: false, message: "رمز التحقق غير صحيح (4 أرقام)." });
      }
      delete store.otps[key];
    }

    const tier = ["POP", "BET", "T3", "VIP"].includes(data.tier) ? data.tier : "POP";
    const cardNumber = generateUnique88Card(tier);
    const card = {
      cardNumber,
      tier,
      subscriberName: data.subscriberName || `SANAD ${tier}`,
      email: data.email || "",
      phone: data.phone || "",
      status: "active",
      issuedAt: new Date().toISOString()
    };
    store.cards.push(card);
    saveStore(store);
    return sendJson(res, 200, { ok: true, cardNumber, card });
  }

  if (pathname === "/api/cards/verify" && req.method === "POST") {
    const data = await readBody(req);
    const found = store.cards.find((c) => c.cardNumber === String(data.cardNumber || "").trim());
    if (!found) {
      return sendJson(res, 404, { ok: false, message: "البطاقة غير موجودة" });
    }
    return sendJson(res, 200, { ok: true, card: found });
  }

  if (pathname === "/api/messages/send" && req.method === "POST") {
    const data = await readBody(req);
    const msg = {
      id: `msg-${Date.now()}`,
      threadId: String(data.threadId || "general"),
      senderId: String(data.senderId || "guest"),
      senderName: String(data.senderName || "SANAD Guest"),
      text: String(data.text || "").trim(),
      attachmentName: String(data.attachmentName || "").trim(),
      attachmentType: String(data.attachmentType || "").trim(),
      recordingPolicy: data.recordingPolicy || "mutual",
      deliveryStatus: "delivered",
      createdAt: new Date().toISOString()
    };
    store.messages.push(msg);
    if (store.messages.length > 500) {
      store.messages = store.messages.slice(-500);
    }
    saveStore(store);
    broadcastEvent({ type: "new_message", message: msg });
    return sendJson(res, 200, { ok: true, message: msg });
  }

  if (pathname === "/api/rooms/closed" && req.method === "POST") {
    const data = await readBody(req);
    const room = {
      id: `room-${Date.now()}`,
      ownerCard: data.ownerCard || "88142910",
      title: String(data.title || "غرفة مغلقة").trim(),
      recordingPolicy: data.recordingPolicy || "mutual",
      members: Array.isArray(data.members) ? data.members : [data.ownerCard || "88142910"],
      createdAt: new Date().toISOString()
    };
    store.closedRooms.push(room);
    saveStore(store);
    return sendJson(res, 200, { ok: true, room });
  }

  if (pathname === "/api/calls/signal" && req.method === "POST") {
    const data = await readBody(req);
    return sendJson(res, 200, {
      ok: true,
      signal: {
        from: data.from || "guest",
        to: data.to || "",
        callKind: data.callKind || "audio",
        action: data.action || "start",
        at: new Date().toISOString()
      }
    });
  }

  if (pathname === "/api/mobility/book" && req.method === "POST") {
    const data = await readBody(req);
    const booking = {
      id: `mob-${Date.now()}`,
      serviceType: data.serviceType || "ride_sanad",
      riderCard: data.riderCard || "guest",
      pickup: data.pickup || "",
      dropoff: data.dropoff || "",
      notes: data.notes || "",
      createdAt: new Date().toISOString()
    };
    store.mobilityBookings.push(booking);
    saveStore(store);
    return sendJson(res, 200, { ok: true, booking });
  }

  if (pathname === "/api/doc-fax/send" && req.method === "POST") {
    const data = await readBody(req);
    if (!data.toNumber) {
      return sendJson(res, 400, { ok: false, message: "أدخل رقم المستلم" });
    }
    const fax = {
      id: `fax-${Date.now()}`,
      fromNumber: data.fromNumber || "88142910",
      toNumber: String(data.toNumber).trim(),
      subject: data.subject || "مستند SANAD",
      documentName: data.documentName || "document.pdf",
      createdAt: new Date().toISOString()
    };
    store.docFaxes.push(fax);
    saveStore(store);
    return sendJson(res, 200, { ok: true, fax });
  }

  if (pathname === "/api/agro-prayer/plan" && req.method === "POST") {
    const data = await readBody(req);
    return sendJson(res, 200, {
      ok: true,
      region: data.region || "Global",
      cropOrSeason: data.cropOrSeason || "الموسم الحالي",
      prayerSchedule: {
        fajr: "05:05",
        dhuhr: "12:05",
        asr: "15:15",
        maghrib: "17:45",
        isha: "19:00"
      },
      agroGuidance: {
        irrigationWindow: "الري المبكر بعد الفجر أو بعد العصر لتقليل التبخر"
      }
    });
  }

  if (pathname === "/api/markets-weather" && req.method === "GET") {
    const region = parsedUrl.searchParams.get("region") || "Global";
    return sendJson(res, 200, {
      ok: true,
      region,
      markets: {
        commodities: [
          { nameAr: "النفط الخام", symbol: "WTI" },
          { nameAr: "الذهب", symbol: "XAU" },
          { nameAr: "القمح", symbol: "ZW" },
          { nameAr: "اليوريا", symbol: "UREA" },
          { nameAr: "البلاستيك", symbol: "PVC" }
        ]
      },
      weather: {
        landWind: "14 km/h NE",
        marineWind: "21 km/h E"
      }
    });
  }

  if (pathname === "/api/medical-consult" && req.method === "POST") {
    const data = await readBody(req);
    const record = {
      id: `med-${Date.now()}`,
      role: data.role || "patient",
      topic: data.topic || "استشارة عامة",
      prompt: data.prompt || "",
      guidanceSummary: `تم استلام طلبك (${data.topic || "عام"}) ومعالجته ضمن منظومة SANAD AI.`,
      disclaimer: "تنويه: الاستشارات معلوماتية وتوجيهية ولا تغني عن الطبيب المختص.",
      createdAt: new Date().toISOString()
    };
    store.medicalConsultations.push(record);
    saveStore(store);
    return sendJson(res, 200, { ok: true, record });
  }

  if (pathname === "/client" || pathname === "/client/") {
    const clientFile = resolveClientHtml();
    if (clientFile && serveFile(req, res, clientFile)) return;
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("client.html not found.");
  }

  if (pathname === "/studio" || pathname === "/studio/") {
    const studioFile = resolveStudioHtml();
    if (studioFile && serveFile(req, res, studioFile)) return;
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Studio UI not found.");
  }

  if (pathname === "/" || pathname === "") {
    const rootClientFile = resolveClientRootHtml();
    if (rootClientFile && serveFile(req, res, rootClientFile)) return;
  }

  const relativeName = pathname.replace(/^\/+/, "");
  const safeRel = path.normalize(relativeName).replace(/^(\.\.[/\\])+/, "");
  const staticCandidates = [
    path.join(SANAD_CORE_DIR, safeRel),
    path.join(CORE_PUBLIC_DIR, safeRel),
    path.join(ROOT_DIR, safeRel)
  ];

  for (const candidate of staticCandidates) {
    if (serveFile(req, res, candidate)) return;
  }

  res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify({ ok: false, error: "Not found", path: pathname }));
});

const wss = new WebSocketServer({ server });

function broadcastEvent(eventObj) {
  const msg = JSON.stringify(eventObj);
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      try {
        client.send(msg);
      } catch (_) {}
    }
  });
}

wss.on("connection", (ws) => {
  try {
    ws.send(JSON.stringify({ type: "connected", at: new Date().toISOString() }));
  } catch (_) {}
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD Server listening on port ${PORT}`);
});
