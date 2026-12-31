import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { WebSocketServer } from "ws";

const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = path.resolve("./sanad_data");
const UPLOAD_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "db.json");

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const TIER_PREFIX = {
  T1: { prefix: "881", priceUsd: 1 },
  T2: { prefix: "882", priceUsd: 2 },
  T3: { prefix: "883", priceUsd: 3 },
  T5: { prefix: "8885", priceUsd: 5 },
  T10: { prefix: "8888", priceUsd: 10 }
};

const CLOUD_PLANS = {
  CLOUD_5G: { quotaMb: 5 * 1024, priceUsd: 2.99 },
  CLOUD_25G: { quotaMb: 25 * 1024, priceUsd: 7.99 },
  CLOUD_100G: { quotaMb: 100 * 1024, priceUsd: 19.99 }
};

// قاعدة بيانات ملفية محلية على الخادم (قابلة للاستبدال بـ PostgreSQL/Redis)
const db = (() => {
  const initial = {
    vouchers: {
      "SND-TEST1": { used: false, tierId: "T1" },
      "SND-EASY2": { used: false, tierId: "T2" },
      "SND-VIP10": { used: false, tierId: "T10" },
      "SND-CLD5": { used: false, planId: "CLOUD_5G" },
      "SND-CLD25": { used: false, planId: "CLOUD_25G" },
      "SND-CLD100": { used: false, planId: "CLOUD_100G" }
    },
    users: {}, // num -> { num, tierId, token, cloudPlan, cloudExpiry, cloudUsedMb, createdAt }
    offlineQueue: {} // num -> [msg]
  };
  try {
    if (fs.existsSync(DB_FILE)) {
      return { ...initial, ...JSON.parse(fs.readFileSync(DB_FILE, "utf8")) };
    }
  } catch (_) {}
  return initial;
})();

function saveDb() {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), "utf8");
}

function jsonRes(res, status, data) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-File-Name",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS"
  });
  res.end(JSON.stringify(data));
}

function generateNum(tierId) {
  const t = TIER_PREFIX[tierId] || TIER_PREFIX.T1;
  for (let i = 0; i < 50; i++) {
    const candidate = tierId === "T10"
      ? "8888" + String(crypto.randomInt(1000, 9999))
      : tierId === "T5"
      ? "8885" + String(crypto.randomInt(1000, 9999))
      : t.prefix + String(crypto.randomInt(10000, 99999));
    if (!db.users[candidate]) return candidate;
  }
  return t.prefix + String(Date.now()).slice(-5);
}

function getUserByToken(req) {
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  return Object.values(db.users).find((u) => u.token === token) || null;
}

const clients = new Map(); // num -> ws

function deliverOrQueue(to, payload) {
  const ws = clients.get(to);
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
    return true;
  }
  if (payload.type === "msg" && payload.msg) {
    db.offlineQueue[to] = db.offlineQueue[to] || [];
    db.offlineQueue[to].push(payload.msg);
    saveDb();
  }
  return false;
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") return jsonRes(res, 204, {});
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);

  // خدمة الملفات المرفوعة سحابياً
  if (req.method === "GET" && url.pathname.startsWith("/uploads/")) {
    const safeName = path.basename(url.pathname);
    const filePath = path.join(UPLOAD_DIR, safeName);
    if (!fs.existsSync(filePath)) return jsonRes(res, 404, { error: "الملف غير موجود" });
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Access-Control-Allow-Origin": "*" });
    return fs.createReadStream(filePath).pipe(res);
  }

  // حالة الخادم والقسائم التجريبية للتحقق
  if (req.method === "GET" && url.pathname === "/health") {
    return jsonRes(res, 200, { ok: true, service: "SANAD-GATEWAY", time: new Date().toISOString() });
  }

  // تفعيل قسيمة رقم
  if (req.method === "POST" && url.pathname === "/vouchers/redeem") {
    let raw = "";
    for await (const ch of req) raw += ch;
    let body = {};
    try { body = JSON.parse(raw || "{}"); } catch (_) { return jsonRes(res, 400, { error: "JSON غير صالح" }); }

    const code = String(body.code || "").trim().toUpperCase();
    const tierId = TIER_PREFIX[body.tierId] ? body.tierId : "T1";
    const voucher = db.vouchers[code];

    if (!voucher) return jsonRes(res, 400, { error: "رمز القسيمة غير موجود" });
    if (voucher.used) return jsonRes(res, 409, { error: "القسيمة مستخدمة مسبقاً" });

    voucher.used = true;
    voucher.usedAt = new Date().toISOString();

    const num = generateNum(tierId);
    const token = crypto.randomBytes(24).toString("hex");
    db.users[num] = {
      num,
      tierId,
      token,
      cloudPlan: "",
      cloudExpiry: "",
      cloudUsedMb: 0,
      createdAt: new Date().toISOString()
    };
    saveDb();

    return jsonRes(res, 200, {
      ok: true,
      number: num,
      tierId,
      token,
      priceUsd: TIER_PREFIX[tierId].priceUsd
    });
  }

  // تفعيل اشتراك سحابي سنوي بقسيمة
  if (req.method === "POST" && url.pathname === "/subscriptions/cloud") {
    const user = getUserByToken(req);
    if (!user) return jsonRes(res, 401, { error: "غير مصرح" });

    let raw = "";
    for await (const ch of req) raw += ch;
    let body = {};
    try { body = JSON.parse(raw || "{}"); } catch (_) { return jsonRes(res, 400, { error: "JSON غير صالح" }); }

    const planId = String(body.planId || "");
    const code = String(body.voucherCode || "").trim().toUpperCase();
    const plan = CLOUD_PLANS[planId];
    if (!plan) return jsonRes(res, 400, { error: "باقة سحابية غير صالحة" });

    const voucher = db.vouchers[code];
    if (!voucher || voucher.used || voucher.planId !== planId) {
      return jsonRes(res, 400, { error: "قسيمة الاشتراك السحابي غير صالحة أو مستخدمة" });
    }

    voucher.used = true;
    voucher.usedBy = user.num;
    const expiry = new Date();
    expiry.setFullYear(expiry.getFullYear() + 1);

    user.cloudPlan = planId;
    user.cloudExpiry = expiry.toISOString();
    saveDb();

    return jsonRes(res, 200, {
      ok: true,
      cloudPlan: user.cloudPlan,
      cloudExpiry: user.cloudExpiry,
      quotaMb: plan.quotaMb
    });
  }

  // الرفع السحابي المدفوع (يتطلب اشتراكاً سنوياً نشطاً وسعة متاحة)
  if (req.method === "POST" && url.pathname === "/cloud/upload") {
    const user = getUserByToken(req);
    if (!user) return jsonRes(res, 401, { error: "غير مصرح" });

    const active = user.cloudPlan && user.cloudExpiry && new Date(user.cloudExpiry).getTime() > Date.now();
    if (!active) return jsonRes(res, 402, { error: "يتطلب الرفع السحابي اشتراكاً سنوياً نشطاً" });

    const plan = CLOUD_PLANS[user.cloudPlan];
    const chunks = [];
    let totalBytes = 0;
    for await (const ch of req) {
      totalBytes += ch.length;
      if (totalBytes > 50 * 1024 * 1024) return jsonRes(res, 413, { error: "حجم الملف يتجاوز الحد المسموح (50MB)" });
      chunks.push(ch);
    }

    const sizeMb = totalBytes / (1024 * 1024);
    if ((user.cloudUsedMb || 0) + sizeMb > plan.quotaMb) {
      return jsonRes(res, 402, { error: "تجاوزت السعة السحابية السنوية" });
    }

    const origName = decodeURIComponent(String(req.headers["x-file-name"] || "file.bin")).replace(/[^a-zA-Z0-9._-]/g, "_");
    const storedName = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}_${origName}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, storedName), Buffer.concat(chunks));

    user.cloudUsedMb = Number(((user.cloudUsedMb || 0) + sizeMb).toFixed(2));
    saveDb();

    return jsonRes(res, 200, {
      ok: true,
      url: `${url.origin}/uploads/${storedName}`,
      cloudUsedMb: user.cloudUsedMb
    });
  }

  return jsonRes(res, 404, { error: "المسار غير موجود" });
});

const wss = new WebSocketServer({ server });

wss.on("connection", (ws, req) => {
  const u = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const num = u.searchParams.get("num") || "";
  const token = u.searchParams.get("token") || "";
  const user = db.users[num];

  if (!user || user.token !== token) {
    ws.close(4001, "unauthorized");
    return;
  }

  clients.set(num, ws);

  // تسليم الرسائل المؤجلة
  const queued = db.offlineQueue[num] || [];
  if (queued.length) {
    for (const msg of queued) ws.send(JSON.stringify({ type: "msg", msg }));
    db.offlineQueue[num] = [];
    saveDb();
  }

  ws.on("message", (raw) => {
    let pkt = null;
    try { pkt = JSON.parse(String(raw)); } catch (_) { return; }
    if (!pkt || !pkt.to) return;

    if (pkt.type === "msg" && pkt.msg) {
      deliverOrQueue(pkt.to, { type: "msg", msg: { ...pkt.msg, from: num } });
    } else if (pkt.type === "presence") {
      deliverOrQueue(pkt.to, { type: "presence", from: num, state: pkt.state });
    } else if (pkt.type === "webrtc") {
      deliverOrQueue(pkt.to, { type: "webrtc", from: num, sdp: pkt.sdp, candidate: pkt.candidate, mode: pkt.mode });
    }
  });

  ws.on("close", () => {
    if (clients.get(num) === ws) clients.delete(num);
  });
});

server.listen(PORT, () => {
  console.log(`SANAD Gateway listening on http://localhost:${PORT}`);
});
