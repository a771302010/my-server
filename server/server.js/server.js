"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const express = require("express");
const cors = require("cors");
const { WebSocketServer } = require("ws");

const PORT = Number(process.env.PORT || 3000);
const DB_FILE = path.join(__dirname, "sanad_db.json");

// الفئات الرسمية المعتمدة (8 أرقام ثابتة لكل رقم)
const TIERS = {
  T1:  { id: "T1",  prefix: "881",  priceUsd: 1 },
  T2:  { id: "T2",  prefix: "882",  priceUsd: 2 },
  T3:  { id: "T3",  prefix: "883",  priceUsd: 3 },
  T5:  { id: "T5",  prefix: "8885", priceUsd: 5 },
  T10: { id: "T10", prefix: "8888", priceUsd: 10 }
};

// قاعدة بيانات محلية محفوظة على القرص
let DB = {
  numbers: {
    "88885059": { ownerName: "دعم سَنَد المباشر", tier: "T10", verified: true, createdAt: new Date().toISOString() }
  },
  messages: [],
  ledger: [],
  vouchers: {
    "SANAD-10": { tier: "T10", amountUsd: 10, used: false },
    "SANAD-5":  { tier: "T5",  amountUsd: 5,  used: false }
  },
  syncSnapshots: {}
};

function loadDB() {
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
      DB = { ...DB, ...raw };
    }
  } catch (err) {
    console.error("DB load error:", err.message);
  }
}

function saveDB() {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(DB, null, 2), "utf8");
  } catch (err) {
    console.error("DB save error:", err.message);
  }
}

function isValidSanadNumber(num, tierId) {
  const code = String(num || "").trim();
  if (!/^\d{8}$/.test(code)) return false;
  if (tierId && TIERS[tierId]) {
    return code.startsWith(TIERS[tierId].prefix);
  }
  return Object.values(TIERS).some(t => code.startsWith(t.prefix));
}

loadDB();

const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" }));

// تقديم ملفات الواجهة إن وُجدت في نفس المجلد أو مجلد public
app.use(express.static(path.join(__dirname, "public")));
app.use(express.static(__dirname));

// 1) فحص صحة السيرفر
app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    service: "SANAD Global Server",
    time: new Date().toISOString(),
    onlineClients: clients.size,
    registeredNumbers: Object.keys(DB.numbers).length,
    totalMessages: DB.messages.length
  });
});

// 2) التحقق من توفر رقم (8 أرقام)
app.get("/api/numbers/check/:code", (req, res) => {
  const code = String(req.params.code || "").trim();
  if (!isValidSanadNumber(code)) {
    return res.status(400).json({ ok: false, error: "الرقم يجب أن يتكون من 8 أرقام ويبدأ ببادئة فئة معتمدة." });
  }
  const taken = Boolean(DB.numbers[code]);
  res.json({ ok: true, code, available: !taken, record: taken ? { tier: DB.numbers[code].tier, verified: DB.numbers[code].verified } : null });
});

// 3) التفعيل الرسمي والتوريد المالي (حجز الرقم رسمياً ومنع التكرار)
app.post("/api/treasury/settle", (req, res) => {
  const { sanadId, tier, amountUsd, bank, ref } = req.body || {};
  const code = String(sanadId || "").trim();

  if (!tier || !TIERS[tier]) {
    return res.status(400).json({ ok: false, error: "فئة غير معتمدة." });
  }
  if (!isValidSanadNumber(code, tier)) {
    return res.status(400).json({ ok: false, error: `الرقم يجب أن يكون 8 أرقام ويبدأ بـ ${TIERS[tier].prefix}` });
  }
  if (!ref || String(ref).trim().length < 4) {
    return res.status(400).json({ ok: false, error: "مرجع التحويل أو البطاقة البنكية مطلوب." });
  }

  // منع تكرار الرقم لشخص آخر
  if (DB.numbers[code] && DB.numbers[code].bankRef && DB.numbers[code].bankRef !== String(ref).trim()) {
    return res.status(409).json({ ok: false, error: "هذا الرقم محجوز ومفعّل لمستخدم آخر. اختر رقماً غيره." });
  }

  const entry = {
    id: "TX-" + Date.now(),
    sanadId: code,
    tier,
    amountUsd: Number(amountUsd || TIERS[tier].priceUsd),
    bank: String(bank || "البنك المعتمد").trim(),
    ref: String(ref).trim(),
    verifiedAt: new Date().toISOString()
  };

  DB.numbers[code] = {
    tier,
    verified: true,
    bank: entry.bank,
    bankRef: entry.ref,
    updatedAt: entry.verifiedAt
  };
  DB.ledger.unshift(entry);
  saveDB();

  res.json({ ok: true, status: "verified", entry, sanadId: code });
});

// 4) تفعيل قسيمة
app.post("/api/vouchers/redeem", (req, res) => {
  const code = String(req.body?.code || "").trim().toUpperCase();
  const sanadId = String(req.headers["x-sanad-id"] || req.body?.sanadId || "").trim();
  const voucher = DB.vouchers[code];

  if (!voucher) {
    return res.status(404).json({ ok: false, error: "رمز القسيمة غير صحيح." });
  }
  if (voucher.used) {
    return res.status(409).json({ ok: false, error: "هذه القسيمة مستخدمة مسبقاً." });
  }

  voucher.used = true;
  voucher.usedBy = sanadId;
  voucher.usedAt = new Date().toISOString();
  DB.ledger.unshift({
    id: "VC-" + Date.now(),
    sanadId,
    tier: voucher.tier,
    amountUsd: voucher.amountUsd,
    bank: "قسيمة سَنَد",
    ref: code,
    verifiedAt: voucher.usedAt
  });
  saveDB();

  res.json({ ok: true, voucher });
});

// 5) إرسال وحفظ الرسائل عبر HTTP (للمزامنة من outbox)
app.post("/api/messages", (req, res) => {
  const msg = req.body?.message;
  if (!msg || !msg.id) {
    return res.status(400).json({ ok: false, error: "بيانات الرسالة غير مكتملة." });
  }

  const exists = DB.messages.some(m => m.id === msg.id);
  if (!exists) {
    const savedMsg = { ...msg, status: "مرسلة", serverTime: new Date().toISOString() };
    DB.messages.push(savedMsg);
    if (DB.messages.length > 5000) DB.messages = DB.messages.slice(-5000);
    saveDB();
    deliverRealtimeMessage(savedMsg);
  }

  res.json({ ok: true, msgId: msg.id });
});

// 6) المزامنة العامة
app.post("/api/sync", (req, res) => {
  const sanadId = String(req.headers["x-sanad-id"] || req.body?.sanadId || "unknown").trim();
  DB.syncSnapshots[sanadId] = {
    payload: req.body,
    updatedAt: new Date().toISOString()
  };
  saveDB();
  res.json({ ok: true, syncedAt: DB.syncSnapshots[sanadId].updatedAt });
});

// 7) مساعد سَنَد الذكي
app.post("/api/ai/chat", (req, res) => {
  const prompt = String(req.body?.prompt || "").trim();
  const sanadId = String(req.body?.sanadId || req.headers["x-sanad-id"] || "").trim();
  if (!prompt) return res.json({ ok: true, reply: "اكتب سؤالك وسأساعدك فوراً." });

  let reply = `تم استلام رسالتك بنجاح على الرقم (${sanadId || "غير محدد"}).`;
  if (/سعر|فئة|باقة|رقم/.test(prompt)) {
    reply = "فئات أرقام سَنَد (8 أرقام): 1$ (بادئة 881)، 2$ (882)، 3$ (883)، 5$ (8885)، و10$ ملكي VIP (8888).";
  } else if (/تفعيل|بنك|بطاقة/.test(prompt)) {
    reply = "لتفعيل الحساب والرقم رسمياً: افتح تبويب (الأعمال)، اختر الرقم، وأدخل اسم البنك ورقم المرجع أو البطاقة ثم اضغط (تفعيل الحساب والرقم رسمياً).";
  }
  res.json({ ok: true, reply });
});

// 8) بث الراديو المباشر
app.get("/api/radio/stream/:station", (req, res) => {
  const station = req.params.station;
  if (station === "quran" || station === "sanad") {
    return res.redirect("https://stream.radiojar.com/8s5u5tpdtwzuv");
  }
  res.status(404).json({ ok: false, error: "المحطة غير متوفرة" });
});

// تشغيل HTTP + WebSocket على نفس المنفذ
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

/** @type {Map<string, Set<import('ws').WebSocket>>} */
const clients = new Map();

function registerClient(num, ws) {
  if (!num) return;
  if (!clients.has(num)) clients.set(num, new Set());
  clients.get(num).add(ws);
  ws._sanadId = num;
}

function unregisterClient(ws) {
  const num = ws._sanadId;
  if (!num || !clients.has(num)) return;
  clients.get(num).delete(ws);
  if (clients.get(num).size === 0) clients.delete(num);
}

function sendJson(ws, obj) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(obj));
  }
}

function deliverRealtimeMessage(msg) {
  const target = String(msg.to || "");
  if (target.startsWith("chn-")) {
    // بث القناة للجميع
    for (const set of clients.values()) {
      for (const ws of set) sendJson(ws, { type: "channel_update", message: msg });
    }
    return;
  }
  // رسالة مباشرة للمستلم والمرسل
  const targets = new Set([msg.to, msg.from]);
  for (const num of targets) {
    const set = clients.get(num);
    if (set) {
      for (const ws of set) sendJson(ws, { type: "message", message: msg });
    }
  }
}

wss.on("connection", (ws, req) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const initialNum = url.searchParams.get("num");
    if (initialNum) registerClient(initialNum, ws);
  } catch (_) {}

  ws.on("message", (raw) => {
    try {
      const pkt = JSON.parse(String(raw || "{}"));
      if (pkt.type === "register_sanad" && pkt.sanadId) {
        registerClient(String(pkt.sanadId), ws);
        sendJson(ws, { type: "registered", sanadId: pkt.sanadId });
        return;
      }
      if ((pkt.type === "message" || pkt.type === "channel_update") && pkt.message) {
        const msg = { ...pkt.message, status: "مرسلة", serverTime: new Date().toISOString() };
        if (!DB.messages.some(m => m.id === msg.id)) {
          DB.messages.push(msg);
          if (DB.messages.length > 5000) DB.messages = DB.messages.slice(-5000);
          saveDB();
        }
        deliverRealtimeMessage(msg);
      }
    } catch (_) {}
  });

  ws.on("close", () => unregisterClient(ws));
  ws.on("error", () => unregisterClient(ws));
});

server.listen(PORT, () => {
  console.log(`SANAD Global Server running on port ${PORT}`);
});
