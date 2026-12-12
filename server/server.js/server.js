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
      return { ...initial, ...raw };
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

function serveFile(res, filePath) {
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
    return false;
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";
  res.writeHead(200, { "Content-Type": contentType });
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
    path.join(ROOT_DIR, "client.html")
  ];
  return candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile()) || null;
}

function resolveClientRootHtml() {
  const candidates = [
    path.join(CORE_PUBLIC_DIR, "index.html"),
    path.join(SANAD_CORE_DIR, "client.html"),
    path.join(CORE_PUBLIC_DIR, "client.html"),
    path.join(ROOT_DIR, "index.html"),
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
      studioReady: Boolean(resolveStudioHtml())
    });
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
    store.presence[identityId] = {
      status: data.status === "online" ? "online" : "offline",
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
    store.otps[key] = { code, expiresAt: Date.now() + 5 * 60 * 1000 };
    saveStore(store);
    return sendJson(res, 200, { ok: true, code, expiresInSeconds: 300 });
  }

  if (pathname === "/api/auth/verify-card" && req.method === "POST") {
    const data = await readBody(req);
    const prefixes = { POP: "881", BET: "882", T3: "888", VIP: "8888" };
    const prefix = prefixes[data.tier] || "881";
    const suffixLen = Math.max(1, 8 - prefix.length);
    const randomPart = String(Math.floor(Math.random() * Math.pow(10, suffixLen))).padStart(suffixLen, "0");
    const cardNumber = `${prefix}${randomPart}`;
    const card = {
      cardNumber,
      tier: data.tier || "POP",
      subscriberName: data.subscriberName || `SANAD ${data.tier || "POP"}`,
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
      threadId: data.threadId || "general",
      senderId: data.senderId || "guest",
      senderName: data.senderName || "SANAD Guest",
      text: String(data.text || "").trim(),
      recordingPolicy: data.recordingPolicy || "mutual",
      deliveryStatus: "delivered",
      createdAt: new Date().toISOString()
    };
    store.messages.push(msg);
    saveStore(store);
    broadcastEvent({ type: "message", payload: msg });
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

  // Dedicated client screen route (/client)
  if (pathname === "/client" || pathname === "/client/") {
    const clientFile = resolveClientHtml();
    if (clientFile && serveFile(res, clientFile)) return;
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("client.html not found.");
  }

  // Dedicated studio route (/studio) — studio/admin interface only
  if (pathname === "/studio" || pathname === "/studio/") {
    const studioFile = resolveStudioHtml();
    if (studioFile && serveFile(res, studioFile)) return;
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("Studio UI not found.");
  }

  // Root route (/) -> serve formal client interface without studio/admin upload panels
  if (pathname === "/" || pathname === "") {
    const rootClientFile = resolveClientRootHtml();
    if (rootClientFile && serveFile(res, rootClientFile)) return;
  }

  const relativeName = pathname.replace(/^\/+/, "");
  const safeRel = path.normalize(relativeName).replace(/^(\.\.[/\\])+/, "");
  const staticCandidates = [
    path.join(SANAD_CORE_DIR, safeRel),
    path.join(CORE_PUBLIC_DIR, safeRel),
    path.join(ROOT_DIR, safeRel)
  ];

  for (const candidate of staticCandidates) {
    if (serveFile(res, candidate)) return;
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
