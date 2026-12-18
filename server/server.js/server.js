"use strict";

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const express = require("express");
const { WebSocketServer } = require("ws");

let nodemailer = null;
try {
  nodemailer = require("nodemailer");
} catch (_) {
  nodemailer = null;
}

let handleSyncApi = null;
try {
  const syncApiMod = require("./realtime/syncApi");
  if (syncApiMod && typeof syncApiMod.handleSyncApi === "function") {
    handleSyncApi = syncApiMod.handleSyncApi;
  }
} catch (_) {
  handleSyncApi = null;
}

const app = express();
const PORT = Number(process.env.PORT || 3000);
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "sanad-store.json");

// إعدادات الذكاء الاصطناعي
const LLM_API_URL = String(process.env.LLM_API_URL || "https://api.openai.com/v1/chat/completions").trim();
const LLM_API_KEY = String(process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || "").trim();
const LLM_MODEL = String(process.env.LLM_MODEL || "gpt-4o-mini").trim();
const LLM_TIMEOUT_MS = Number(process.env.LLM_TIMEOUT_MS || 15000);

// إعدادات Resend للبريد الإلكتروني
const RESEND_API_KEY = String(process.env.RESEND_API_KEY || "").trim();
const MAIL_FROM = String(
  process.env.MAIL_FROM || process.env.SMTP_FROM || "SANAD <onboarding@resend.dev>"
).trim();

// إعدادات احتياطية لبريد SMTP
const SMTP_HOST = String(process.env.SMTP_HOST || "").trim();
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const SMTP_SECURE = String(process.env.SMTP_SECURE || "false") === "true";
const SMTP_USER = String(process.env.SMTP_USER || "").trim();
const SMTP_PASS = String(process.env.SMTP_PASS || "").trim();

// إعدادات اختيارية للقنوات الخارجية
const WHATSAPP_TOKEN = String(process.env.WHATSAPP_TOKEN || "").trim();
const WHATSAPP_PHONE_NUMBER_ID = String(process.env.WHATSAPP_PHONE_NUMBER_ID || "").trim();
const TWILIO_ACCOUNT_SID = String(process.env.TWILIO_ACCOUNT_SID || "").trim();
const TWILIO_AUTH_TOKEN = String(process.env.TWILIO_AUTH_TOKEN || "").trim();
const TWILIO_FROM_NUMBER = String(process.env.TWILIO_FROM_NUMBER || "").trim();

// إظهار الرمز في الاستجابة أثناء الاختبار
const EXPOSE_DEV_OTP = String(process.env.EXPOSE_DEV_OTP || "true") !== "false";

app.disable("x-powered-by");
app.use(express.json({ limit: "15mb" }));
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

const SUPPORT_NUMBER = "88888888";

const TIER_CONFIG = {
  TIER_1_VIP_10: {
    rank: 1,
    priceUsd: 10,
    prefix: "8888",
    labelAr: "الدرجة الأولى — VIP (10$)",
    labelEn: "Tier 1 — VIP ($10)",
    permanent: true
  },
  TIER_2_5: {
    rank: 2,
    priceUsd: 5,
    prefix: "885",
    labelAr: "الدرجة الثانية — باقة 5$",
    labelEn: "Tier 2 — $5 Plan",
    permanent: true
  },
  TIER_3_3: {
    rank: 3,
    priceUsd: 3,
    prefix: "883",
    labelAr: "الدرجة الثالثة — باقة 3$",
    labelEn: "Tier 3 — $3 Plan",
    permanent: true
  },
  TIER_4_2: {
    rank: 4,
    priceUsd: 2,
    prefix: "882",
    labelAr: "الدرجة الرابعة — باقة 2$",
    labelEn: "Tier 4 — $2 Plan",
    permanent: true
  },
  TIER_5_1: {
    rank: 5,
    priceUsd: 1,
    prefix: "881",
    labelAr: "الدرجة الخامسة — باقة 1$",
    labelEn: "Tier 5 — $1 Plan",
    permanent: true
  }
};

function normalizeTier(rawTier = "") {
  const t = String(rawTier || "").trim().toUpperCase();
  if (TIER_CONFIG[t]) return t;
  if (t === "TIER_10_VIP" || t === "VIP" || t === "10" || t === "TIER_1") return "TIER_1_VIP_10";
  if (t === "5" || t === "TIER_2") return "TIER_2_5";
  if (t === "3" || t === "TIER_3") return "TIER_3_3";
  if (t === "2" || t === "TIER_4") return "TIER_4_2";
  if (t === "1" || t === "TIER_5") return "TIER_5_1";
  return "TIER_5_1";
}

function normalizeOtpChannel(rawChannel = "", hasEmail = false) {
  const ch = String(rawChannel || "").trim().toLowerCase();
  if (["email", "social", "sms", "smart", "whatsapp", "phone", "voice"].includes(ch)) {
    return ch;
  }
  return hasEmail ? "email" : "smart";
}

function clean88(raw = "") {
  return String(raw || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[^\d]/g, "");
}

function cleanPhoneDigits(raw = "") {
  return String(raw || "")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[^\d]/g, "");
}

function inferTierFromNumber(num = "") {
  const n = clean88(num);
  if (n.startsWith("8888")) return "TIER_1_VIP_10";
  if (n.startsWith("885")) return "TIER_2_5";
  if (n.startsWith("883")) return "TIER_3_3";
  if (n.startsWith("882")) return "TIER_4_2";
  if (n.startsWith("881")) return "TIER_5_1";
  return "TIER_5_1";
}

function isValid88(raw = "") {
  return /^88\d{4,12}$/.test(clean88(raw));
}

function isValidEmail(email = "") {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(email || "").trim());
}

function escapeHtml(str = "") {
  return String(str).replace(/[&<>"']/g, (m) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[m]));
}

function sanitizeMediaData(val = "", maxLen = 4_500_000) {
  const str = String(val || "");
  if (!str) return "";
  if (str.length > maxLen) return "";
  return str;
}

function defaultStore() {
  return {
    contacts: [
      {
        sanadCode: SUPPORT_NUMBER,
        name: "مركز الدعم والسنترال SANAD",
        roleTitle: "المشترك المعتمد",
        tier: "TIER_1_VIP_10",
        rank: 1,
        permanent: true,
        verified: true,
        source: "system_official"
      }
    ],
    messages: [],
    challenges: {},
    aiHistories: {},
    radio: {
      live: false,
      activeIndex: 0,
      tracks: [
        { id: "t1", title: "راديو سَنَد — البث المباشر", url: "/radio/track-01.mp3" }
      ]
    }
  };
}

let store = defaultStore();

function cleanupExpiredChallenges() {
  const now = Date.now();
  let changed = false;
  for (const [id, ch] of Object.entries(store.challenges || {})) {
    if (!ch || now > Number(ch.expiresAt || 0) || Number(ch.attempts || 0) >= 6) {
      delete store.challenges[id];
      changed = true;
    }
  }
  return changed;
}

function loadStore() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      const rawText = fs.readFileSync(DATA_FILE, "utf8");
      if (!rawText || !rawText.trim()) return;
      const parsed = JSON.parse(rawText);
      if (parsed && typeof parsed === "object") {
        const base = defaultStore();
        const rawContacts = Array.isArray(parsed.contacts) && parsed.contacts.length
          ? parsed.contacts
          : base.contacts;

        const contactsMap = new Map();
        for (const c of rawContacts) {
          const code = clean88(c.sanadCode || "");
          if (!isValid88(code)) continue;
          const tier = normalizeTier(c.tier || inferTierFromNumber(code));
          const cfg = TIER_CONFIG[tier];
          contactsMap.set(code, {
            ...c,
            sanadCode: code,
            tier,
            rank: cfg.rank,
            permanent: true
          });
        }
        if (!contactsMap.has(SUPPORT_NUMBER)) {
          contactsMap.set(SUPPORT_NUMBER, base.contacts[0]);
        }

        store = {
          ...base,
          ...parsed,
          contacts: Array.from(contactsMap.values()),
          messages: Array.isArray(parsed.messages) ? parsed.messages.slice(-500) : [],
          challenges: parsed.challenges && typeof parsed.challenges === "object" ? parsed.challenges : {},
          aiHistories: parsed.aiHistories && typeof parsed.aiHistories === "object" ? parsed.aiHistories : {},
          radio: parsed.radio && typeof parsed.radio === "object" ? { ...base.radio, ...parsed.radio } : base.radio
        };
        if (cleanupExpiredChallenges()) saveStore();
      }
    }
  } catch (err) {
    console.error("Failed to load store:", err.message);
  }
}

function saveStore() {
  if (!store || typeof store !== "object") return;
  try {
    const dir = path.dirname(DATA_FILE);
    fs.mkdirSync(dir, { recursive: true });
    const tmpFile = `${DATA_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), "utf8");
    fs.renameSync(tmpFile, DATA_FILE);
  } catch (err) {
    console.error("Failed to save store:", err.message);
  }
}

function issueSanadNumber(preferredCode, tierInput = "TIER_5_1") {
  const tier = normalizeTier(tierInput);
  const cfg = TIER_CONFIG[tier];
  const used = new Set(store.contacts.map((c) => clean88(c.sanadCode)));
  used.add(SUPPORT_NUMBER);

  let candidate = clean88(preferredCode);
  if (isValid88(candidate) && candidate.startsWith(cfg.prefix) && !used.has(candidate)) {
    return { code: candidate, tier, cfg };
  }

  for (let i = 0; i < 80; i += 1) {
    if (tier === "TIER_1_VIP_10") {
      const rnd = String(Math.floor(1000 + Math.random() * 8999));
      candidate = `8888${rnd}`;
    } else {
      const rnd = String(Math.floor(10000 + Math.random() * 89999));
      candidate = `${cfg.prefix}${rnd}`;
    }
    if (isValid88(candidate) && !used.has(candidate)) {
      return { code: candidate, tier, cfg };
    }
  }

  const fallbackTail = Date.now().toString().slice(-6);
  candidate = `${cfg.prefix}${fallbackTail}`;
  return { code: candidate, tier, cfg };
}

function buildOtpBody(code, sanadId = "") {
  const idPart = sanadId ? `\nرقم سَنَد: ${sanadId}` : "";
  return `المشترك الكريم،\n\nرمز التحقق الخاص بتفعيل حسابك في منظومة سَنَد الرقمية (SANAD) هو: ${code}${idPart}\nصالح لمدة 10 دقائق.\n\nإذا لم تطلب هذا الرمز، يمكنك تجاهل هذه الرسالة بأمان.`;
}

function buildOtpHtml(code, sanadId = "") {
  const idRow = sanadId
    ? `<p style="margin:0 0 12px;color:#334155;">رقم سَنَد المرتبط: <strong>${escapeHtml(sanadId)}</strong></p>`
    : "";
  return `
    <div dir="rtl" style="font-family:Cairo,Tajawal,Arial,sans-serif;max-width:520px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:14px;background:#ffffff;color:#0f172a;">
      <h2 style="margin:0 0 10px;color:#143d6b;">منظومة سَنَد الرقمية (SANAD)</h2>
      <p style="margin:0 0 12px;line-height:1.7;">رمز التحقق الخاص بتفعيل حسابك وإصدار رقم سَنَد:</p>
      ${idRow}
      <div style="font-size:28px;font-weight:800;letter-spacing:6px;text-align:center;padding:14px;margin:14px 0;background:#eef2f7;border-radius:10px;color:#143d6b;">${escapeHtml(code)}</div>
      <p style="margin:0;font-size:13px;color:#64748b;line-height:1.6;">صالح لمدة 10 دقائق. لا تشارك هذا الرمز مع أي جهة أخرى.</p>
    </div>
  `.trim();
}

async function sendEmailOtp({ toEmail, code, sanadId }) {
  const subject = "رمز تفعيل رقم سَنَد (SANAD)";
  const text = buildOtpBody(code, sanadId);
  const html = buildOtpHtml(code, sanadId);

  if (RESEND_API_KEY) {
    try {
      const resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${RESEND_API_KEY}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          from: MAIL_FROM,
          to: [toEmail],
          subject,
          text,
          html
        }),
        signal: AbortSignal.timeout(15000)
      });

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.id) {
        const errMsg = data?.message || data?.error || `Resend HTTP ${resp.status}`;
        return {
          sent: false,
          provider: "resend",
          reason: "resend_error",
          message: `تعذر إرسال البريد عبر Resend: ${errMsg}`
        };
      }

      return {
        sent: true,
        provider: "resend",
        reason: "resend_delivered",
        messageId: data.id,
        message: "تم إرسال رمز التفعيل إلى البريد الإلكتروني عبر Resend بنجاح."
      };
    } catch (err) {
      return {
        sent: false,
        provider: "resend",
        reason: "resend_network_error",
        message: `تعذر الاتصال بخدمة Resend: ${err.message}`
      };
    }
  }

  if (SMTP_HOST && SMTP_USER && SMTP_PASS && nodemailer) {
    try {
      const transporter = nodemailer.createTransport({
        host: SMTP_HOST,
        port: SMTP_PORT,
        secure: SMTP_SECURE,
        auth: {
          user: SMTP_USER,
          pass: SMTP_PASS
        }
      });

      await transporter.sendMail({
        from: MAIL_FROM,
        to: toEmail,
        subject,
        text,
        html
      });

      return {
        sent: true,
        provider: "smtp",
        reason: "smtp_delivered",
        message: "تم إرسال رمز التفعيل إلى البريد الإلكتروني عبر SMTP بنجاح."
      };
    } catch (err) {
      return {
        sent: false,
        provider: "smtp",
        reason: "smtp_error",
        message: `تعذر إرسال البريد الإلكتروني عبر SMTP: ${err.message}`
      };
    }
  }

  return {
    sent: false,
    provider: "none",
    reason: "email_provider_not_configured",
    message: "خدمة البريد الصادر غير مهيأة على الخادم بعد؛ يمكنك استخدام الرمز المعروض مباشرة."
  };
}

async function sendSocialOtp({ toPhone, code, sanadId }) {
  const cleanTo = cleanPhoneDigits(toPhone);
  if (!WHATSAPP_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    return {
      sent: false,
      provider: "social",
      reason: "social_not_configured",
      message: "قناة التواصل الاجتماعي غير مهيأة على الخادم؛ يمكنك استخدام الرمز المعروض لإتمام التفعيل."
    };
  }
  if (!cleanTo || cleanTo.length < 6) {
    return { sent: false, provider: "social", reason: "invalid_target", message: "البيانات المدخلة غير صالحة." };
  }

  try {
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(WHATSAPP_PHONE_NUMBER_ID)}/messages`;
    const resp = await fetch(url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${WHATSAPP_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: cleanTo,
        type: "text",
        text: { body: buildOtpBody(code, sanadId) }
      }),
      signal: AbortSignal.timeout(15000)
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { sent: false, provider: "social", reason: "social_error", message: data?.error?.message || `Social HTTP ${resp.status}` };
    }
    return {
      sent: true,
      provider: "social",
      reason: "social_delivered",
      messageId: data?.messages?.[0]?.id || "",
      message: "تم إرسال رمز التحقق بنجاح."
    };
  } catch (err) {
    return { sent: false, provider: "social", reason: "social_network_error", message: err.message };
  }
}

async function sendSmsOrSmartOtp({ channel, toPhone, code, sanadId }) {
  const cleanTo = cleanPhoneDigits(toPhone);
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM_NUMBER) {
    return {
      sent: false,
      provider: "smart_gateway",
      reason: `${channel}_not_configured`,
      message: "البوابة غير مهيأة على الخادم؛ يمكنك استخدام الرمز المعروض لإتمام التفعيل."
    };
  }
  if (!cleanTo || cleanTo.length < 6) {
    return { sent: false, provider: "smart_gateway", reason: "invalid_target", message: "البيانات المدخلة غير صالحة." };
  }

  try {
    const authHeader = "Basic " + Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString("base64");
    const params = new URLSearchParams();
    params.set("To", `+${cleanTo}`);
    params.set("From", TWILIO_FROM_NUMBER);

    let endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(TWILIO_ACCOUNT_SID)}/Messages.json`;
    if (channel === "smart" || channel === "voice") {
      endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(TWILIO_ACCOUNT_SID)}/Calls.json`;
      const spokenCode = String(code).split("").join(" ");
      params.set("Twiml", `<Response><Say language="ar-SA">رمز التحقق الخاص بك في منظومة سند هو ${escapeHtml(spokenCode)}.</Say></Response>`);
    } else {
      params.set("Body", buildOtpBody(code, sanadId));
    }

    const resp = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Authorization": authHeader,
        "Content-Type": "application/x-www-form-urlencoded"
      },
      body: params.toString(),
      signal: AbortSignal.timeout(15000)
    });

    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { sent: false, provider: "smart_gateway", reason: `${channel}_error`, message: data?.message || `Gateway HTTP ${resp.status}` };
    }

    return {
      sent: true,
      provider: "smart_gateway",
      reason: `${channel}_delivered`,
      sid: data?.sid || "",
      message: "تم إرسال رمز التحقق بنجاح."
    };
  } catch (err) {
    return { sent: false, provider: "smart_gateway", reason: `${channel}_network_error`, message: err.message };
  }
}

function buildSystemPrompt(mode = "chat", lang = "ar", sanadId = "") {
  const langRule = lang === "en"
    ? "Reply clearly in English using formal commercial terminology for SANAD subscribers."
    : "أجب بلغة عربية فصحى واضحة ومهنية بصيغة تجارية رسمية للمشترك، واحتفظ بالمصطلحات التقنية بدقة.";

  const identityNote = sanadId
    ? `رقم سَنَد الخاص بالمشترك الحالي: ${sanadId}.`
    : "المشترك يستخدم بوابة سَنَد الرقمية.";

  if (mode === "summarize") {
    return `أنت مساعد ذكي رسمي داخل منظومة سَنَد الرقمية (SANAD). لخّص المحتوى بدقة وبنقاط مختصرة واضحة. ${identityNote} ${langRule}`;
  }
  if (mode === "draft") {
    return `أنت مساعد صياغة تجارية رسمية داخل منظومة سَنَد الرقمية (SANAD). صِغ رسائل وإعلانات بصيغة رسمية واضحة للمشتركين. ${identityNote} ${langRule}`;
  }
  if (mode === "smart_reply") {
    return `أنت مساعد ردود ذكية داخل منظومة سَنَد الرقمية (SANAD). اقترح ردوداً مهنية ومناسبة. ${identityNote} ${langRule}`;
  }
  return `أنت المساعد الذكي الرسمي لمنظومة سَنَد الرقمية (SANAD). ${identityNote} ${langRule}`;
}

function buildLocalFallbackReply(prompt, mode = "chat", lang = "ar") {
  const clean = String(prompt || "").trim();
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  if (mode === "summarize") {
    const pts = lines.slice(0, 5).map((l, i) => `${i + 1}. ${l.slice(0, 140)}`);
    return lang === "en"
      ? `Summary:\n${pts.join("\n") || clean.slice(0, 240)}`
      : `ملخص النقاط:\n${pts.join("\n") || clean.slice(0, 240)}`;
  }
  if (mode === "draft") {
    return lang === "en"
      ? `Formal Draft:\n${clean}\n\nSANAD Digital System`
      : `مسودة رسمية للمشترك:\n${clean}\n\nمنظومة سَنَد الرقمية (SANAD)`;
  }
  if (mode === "smart_reply") {
    return lang === "en"
      ? `Suggested Replies:\n1) Confirmed, thank you.\n2) We are reviewing your request.\n3) Please provide additional details.`
      : `ردود مقترحة:\n1) تم الاستلام والتأكيد، نشكركم.\n2) جاري مراجعة الطلب ومتابعته معكم.\n3) نأمل تزويدنا بالتفاصيل الإضافية لإتمام الإجراء.`;
  }
  return lang === "en"
    ? `SANAD AI received: "${clean.slice(0, 220)}".`
    : `مساعد سَنَد الذكي استلم طلبك: "${clean.slice(0, 220)}".`;
}

async function callExternalLlm({ prompt, mode, lang, sanadId, history }) {
  if (!LLM_API_KEY || !LLM_API_URL) {
    return { text: buildLocalFallbackReply(prompt, mode, lang), provider: "local_fallback" };
  }

  const systemPrompt = buildSystemPrompt(mode, lang, sanadId);
  const safeHistory = Array.isArray(history)
    ? history
        .slice(-8)
        .filter((m) => m && typeof m.text === "string" && m.text.trim())
        .map((m) => ({
          role: m.role === "user" ? "user" : "assistant",
          content: String(m.text).slice(0, 2000)
        }))
    : [];

  const messages = [
    { role: "system", content: systemPrompt },
    ...safeHistory,
    { role: "user", content: String(prompt).slice(0, 4000) }
  ];

  try {
    const res = await fetch(LLM_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LLM_API_KEY}`
      },
      body: JSON.stringify({
        model: LLM_MODEL,
        messages,
        temperature: 0.35,
        max_tokens: 900
      }),
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS)
    });

    if (!res.ok) {
      return { text: buildLocalFallbackReply(prompt, mode, lang), provider: "local_fallback" };
    }

    const data = await res.json().catch(() => null);
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === "string" && content.trim()) {
      return { text: content.trim(), provider: LLM_MODEL };
    }
    return { text: buildLocalFallbackReply(prompt, mode, lang), provider: "local_fallback" };
  } catch (_) {
    return { text: buildLocalFallbackReply(prompt, mode, lang), provider: "local_fallback" };
  }
}

function buildMessageRecord(raw = {}) {
  const senderId = clean88(raw.senderId || raw.senderName || "");
  const recipientPhone = clean88(raw.recipientPhone || raw.to || "");
  return {
    id: String(raw.id || ("m-" + Date.now() + "-" + crypto.randomBytes(3).toString("hex"))),
    threadId: String(raw.threadId || "direct"),
    roomCode: String(raw.roomCode || ""),
    senderId,
    recipientPhone,
    text: String(raw.text || "").trim(),
    audioUrl: sanitizeMediaData(raw.audioUrl || "", 3_500_000),
    attachName: String(raw.attachName || "").slice(0, 180),
    attachUrl: sanitizeMediaData(raw.attachUrl || "", 4_500_000),
    createdAt: new Date().toISOString(),
    time: String(raw.time || new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))
  };
}

function canReceiveDirect(meta, senderId, recipientPhone) {
  const sid = clean88(meta?.sanadId || "");
  if (!sid) return false;
  return sid === senderId || sid === recipientPhone;
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server });
const socketMeta = new Map();

function broadcastWs(payload, predicate = null) {
  const raw = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState !== 1) return;
    if (typeof predicate === "function") {
      const meta = socketMeta.get(client) || {};
      if (!predicate(meta)) return;
    }
    try { client.send(raw); } catch (_) {}
  });
}

function getOnlineSanadIds() {
  const ids = new Set([SUPPORT_NUMBER]);
  wss.clients.forEach((client) => {
    if (client.readyState !== 1) return;
    const meta = socketMeta.get(client);
    if (meta && isValid88(meta.sanadId) && meta.mode !== "hidden" && meta.mode !== "offline") {
      ids.add(clean88(meta.sanadId));
    }
  });
  return Array.from(ids);
}

wss.on("connection", (ws) => {
  socketMeta.set(ws, { sanadId: "", mode: "online", connectedAt: Date.now() });

  ws.on("message", (rawData) => {
    let msg = null;
    try { msg = JSON.parse(String(rawData || "")); } catch (_) { return; }
    if (!msg || typeof msg !== "object") return;

    if (msg.type === "ping") {
      try { ws.send(JSON.stringify({ type: "pong", ts: Date.now() })); } catch (_) {}
      return;
    }

    if (msg.type === "register_sanad") {
      const prev = socketMeta.get(ws) || { connectedAt: Date.now() };
      const sid = clean88(msg.sanadId || "");
      const mode = ["online", "hidden", "offline"].includes(msg.mode) ? msg.mode : "online";
      socketMeta.set(ws, {
        ...prev,
        sanadId: sid,
        mode,
        roomId: String(msg.roomId || ""),
        groupId: String(msg.groupId || ""),
        channelId: String(msg.channelId || "")
      });
      if (isValid88(sid)) {
        broadcastWs({
          type: "peer_presence",
          sanadId: sid,
          online: mode === "online"
        });
      }
      return;
    }

    if (msg.type === "new_message") {
      const incoming = msg.message && typeof msg.message === "object" ? msg.message : msg;
      const record = buildMessageRecord(incoming);
      if (!record.text && !record.audioUrl && !record.attachName && !record.attachUrl) return;

      if (!store.messages.some((m) => String(m.id) === record.id)) {
        store.messages.push(record);
        store.messages = store.messages.slice(-500);
        saveStore();
      }
      broadcastWs({ type: "new_message", message: record }, (meta) => {
        if (record.threadId === "direct" && (record.senderId || record.recipientPhone)) {
          return canReceiveDirect(meta, record.senderId, record.recipientPhone);
        }
        return true;
      });
      return;
    }

    if (msg.type === "message_deleted" && msg.messageId) {
      const mid = String(msg.messageId);
      store.messages = store.messages.filter((m) => String(m.id) !== mid);
      saveStore();
      broadcastWs({ type: "message_deleted", messageId: mid });
      return;
    }

    if (["webrtc_offer", "webrtc_answer", "webrtc_ice", "call_signal"].includes(msg.type)) {
      const target = clean88(msg.to || msg.signal?.to || "");
      broadcastWs(msg, (meta) => !target || clean88(meta.sanadId) === target);
    }
  });

  ws.on("close", () => {
    const meta = socketMeta.get(ws);
    socketMeta.delete(ws);
    if (meta && isValid88(meta.sanadId)) {
      const stillOnline = getOnlineSanadIds().includes(clean88(meta.sanadId));
      if (!stillOnline) {
        broadcastWs({ type: "peer_presence", sanadId: clean88(meta.sanadId), online: false });
      }
    }
  });
});

if (handleSyncApi) {
  app.use(async (req, res, next) => {
    try {
      const handled = await handleSyncApi(req, res);
      if (!handled) return next();
    } catch (err) {
      return next(err);
    }
  });
}

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    service: "SANAD",
    protocolVersion: "sanad_v26_unified",
    aiConfigured: Boolean(LLM_API_KEY && LLM_API_URL),
    resendConfigured: Boolean(RESEND_API_KEY),
    smtpConfigured: Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS),
    mailProvider: RESEND_API_KEY ? "resend" : (SMTP_HOST && SMTP_USER && SMTP_PASS ? "smtp" : "none"),
    socialConfigured: Boolean(WHATSAPP_TOKEN && WHATSAPP_PHONE_NUMBER_ID),
    smartConfigured: Boolean(TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_FROM_NUMBER),
    tiers: TIER_CONFIG,
    time: new Date().toISOString()
  });
});

app.get("/api/tiers", (req, res) => {
  res.json({ ok: true, tiers: TIER_CONFIG });
});

app.post("/api/system/reset", (req, res) => {
  store = defaultStore();
  saveStore();
  broadcastWs({ type: "system_reset" });
  res.json({ ok: true, message: "تمت إعادة تهيئة بيانات منظومة سَنَد بنجاح." });
});

app.get("/api/state", (req, res) => {
  const sanadId = clean88(req.query.sanadId || "");
  const visibleMessages = store.messages.filter((m) => {
    if (!sanadId) return true;
    const threadId = String(m.threadId || "direct");
    if (threadId !== "direct") return true;
    return clean88(m.senderId) === sanadId || clean88(m.recipientPhone) === sanadId;
  });
  res.json({
    ok: true,
    messages: visibleMessages.slice(-250),
    onlineIds: getOnlineSanadIds(),
    radio: store.radio
  });
});

app.get("/api/contacts", (req, res) => {
  const ownerId = clean88(req.query.ownerId || req.query.sanadId || "");
  const list = ownerId
    ? store.contacts.filter((c) => {
        const code = clean88(c.sanadCode);
        return code === SUPPORT_NUMBER || code === ownerId || clean88(c.ownerId) === ownerId;
      })
    : store.contacts;

  res.json({ ok: true, contacts: list });
});

app.post("/api/contacts/verify", (req, res) => {
  const code = clean88(req.body?.sanadCode || "");
  if (!isValid88(code)) {
    return res.status(400).json({ ok: false, verified: false, error: "رقم سَنَد غير صالح" });
  }
  const found = store.contacts.find((c) => clean88(c.sanadCode) === code);
  res.json({ ok: true, verified: Boolean(found), contact: found || null });
});

app.post("/api/contacts/upsert", (req, res) => {
  const body = req.body || {};
  const { code, tier, cfg } = issueSanadNumber(body.sanadCode, body.tier);
  const name = String(body.name || "").trim() || `المشترك (${code})`;

  const existingIdx = store.contacts.findIndex((c) => clean88(c.sanadCode) === code);
  const contactObj = {
    sanadCode: code,
    name,
    roleTitle: "المشترك",
    country: String(body.country || "YE").trim().toUpperCase(),
    email: String(body.email || "").trim().toLowerCase(),
    phone: cleanPhoneDigits(body.phone || ""),
    ownerId: clean88(body.ownerId || code),
    tier,
    rank: cfg.rank,
    priceUsd: cfg.priceUsd,
    prefix: cfg.prefix,
    permanent: true,
    verified: Boolean(body.verified),
    source: String(body.source || "sanad_official_issue"),
    updatedAt: new Date().toISOString()
  };

  if (existingIdx >= 0) {
    store.contacts[existingIdx] = { ...store.contacts[existingIdx], ...contactObj };
  } else {
    store.contacts.unshift(contactObj);
  }
  saveStore();
  broadcastWs({ type: "contact_updated", contact: contactObj });
  res.json({ ok: true, contact: contactObj, tierInfo: cfg });
});

app.post("/api/contacts/delete", (req, res) => {
  const code = clean88(req.body?.sanadCode || "");
  if (!code || code === SUPPORT_NUMBER) {
    return res.status(400).json({ ok: false, error: "تعذر حذف هذا الرقم" });
  }
  store.contacts = store.contacts.filter((c) => clean88(c.sanadCode) !== code);
  saveStore();
  res.json({ ok: true, deletedCode: code });
});

app.post("/api/otp/request", async (req, res) => {
  cleanupExpiredChallenges();
  const body = req.body || {};
  const channel = normalizeOtpChannel(body.channel, Boolean(body.email));

  const phoneInput = body.phone || body.recipientPhone || body.target || "";
  const target = channel === "email"
    ? String(body.email || body.target || "").trim().toLowerCase()
    : cleanPhoneDigits(phoneInput);

  if (!target) {
    return res.status(400).json({ ok: false, error: "يرجى إدخال البريد الإلكتروني أو البيانات المطلوبة" });
  }
  if (channel === "email" && !isValidEmail(target)) {
    return res.status(400).json({ ok: false, error: "صيغة البريد الإلكتروني غير صحيحة" });
  }

  const challengeId = "otp_" + crypto.randomBytes(6).toString("hex");
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const sanadId = clean88(body.sanadId || "");

  store.challenges[challengeId] = {
    channel,
    target,
    code,
    attempts: 0,
    expiresAt: Date.now() + 10 * 60 * 1000
  };
  saveStore();

  let deliveryStatus = null;
  if (channel === "email") {
    deliveryStatus = await sendEmailOtp({ toEmail: target, code, sanadId });
  } else if (channel === "social" || channel === "whatsapp") {
    deliveryStatus = await sendSocialOtp({ toPhone: target, code, sanadId });
  } else if (channel === "sms" || channel === "smart" || channel === "phone" || channel === "voice") {
    deliveryStatus = await sendSmsOrSmartOtp({ channel, toPhone: target, code, sanadId });
  } else {
    deliveryStatus = {
      sent: false,
      provider: "none",
      reason: "channel_not_configured",
      message: "قناة الإرسال غير مهيأة على الخادم؛ يمكنك استخدام الرمز المعروض مباشرة."
    };
  }

  res.json({
    ok: true,
    delivered: Boolean(deliveryStatus?.sent),
    emailStatus: channel === "email" ? deliveryStatus : null,
    deliveryStatus,
    challengeId,
    ...(EXPOSE_DEV_OTP ? { devCode: code } : {})
  });
});

app.post("/api/otp/verify", (req, res) => {
  cleanupExpiredChallenges();
  const body = req.body || {};
  const challengeId = String(body.challengeId || "").trim();
  const code = String(body.code || "").trim();
  const rawChannel = String(body.channel || "").trim().toLowerCase();
  const isEmailChannel = rawChannel === "email" || (!rawChannel && String(body.email || "").includes("@"));

  const target = isEmailChannel
    ? String(body.email || body.target || "").trim().toLowerCase()
    : cleanPhoneDigits(body.phone || body.target || "");

  const ch = store.challenges[challengeId];
  if (!ch || Date.now() > Number(ch.expiresAt || 0)) {
    return res.status(400).json({ ok: false, verified: false, error: "رمز التحقق منتهي الصلاحية أو غير موجود" });
  }

  ch.attempts = Number(ch.attempts || 0) + 1;
  if (ch.attempts > 6) {
    delete store.challenges[challengeId];
    saveStore();
    return res.status(429).json({ ok: false, verified: false, error: "تم تجاوز الحد المسموح لمحاولات التحقق" });
  }

  const targetMatches = !target || ch.target === target;
  if (ch.code !== code || !targetMatches) {
    saveStore();
    return res.status(400).json({ ok: false, verified: false, error: "رمز التحقق غير صحيح" });
  }

  delete store.challenges[challengeId];
  saveStore();
  res.json({ ok: true, verified: true });
});

app.post("/api/messages/send", (req, res) => {
  const record = buildMessageRecord(req.body || {});
  if (!record.text && !record.audioUrl && !record.attachName && !record.attachUrl) {
    return res.status(400).json({ ok: false, error: "الرسالة فارغة" });
  }

  const dupIdx = store.messages.findIndex((m) => String(m.id) === record.id);
  if (dupIdx >= 0) {
    store.messages[dupIdx] = { ...store.messages[dupIdx], ...record };
  } else {
    store.messages.push(record);
  }
  store.messages = store.messages.slice(-500);
  saveStore();

  broadcastWs({ type: "new_message", message: record }, (meta) => {
    if (record.threadId === "direct" && (record.senderId || record.recipientPhone)) {
      return canReceiveDirect(meta, record.senderId, record.recipientPhone);
    }
    return true;
  });

  res.json({ ok: true, message: record });
});

app.post("/api/messages/delete", (req, res) => {
  const messageId = String(req.body?.messageId || "");
  if (!messageId) return res.status(400).json({ ok: false, error: "معرف الرسالة مفقود" });
  store.messages = store.messages.filter((m) => String(m.id) !== messageId);
  saveStore();
  broadcastWs({ type: "message_deleted", messageId });
  res.json({ ok: true, deletedId: messageId });
});

app.post("/api/calls/signal", (req, res) => {
  const signal = req.body || {};
  const target = clean88(signal.to || "");
  broadcastWs({ type: "call_signal", signal }, (meta) => !target || clean88(meta.sanadId) === target);
  res.json({ ok: true });
});

app.get("/api/radio/state", (req, res) => {
  res.json({ ok: true, radio: store.radio });
});

app.post("/api/radio/state", (req, res) => {
  const body = req.body || {};
  if (typeof body.live === "boolean") store.radio.live = body.live;
  if (typeof body.activeIndex === "number" && body.activeIndex >= 0) {
    store.radio.activeIndex = Math.floor(body.activeIndex);
  }
  saveStore();
  broadcastWs({ type: "radio_state", radio: store.radio });
  res.json({ ok: true, radio: store.radio });
});

app.post("/api/ai/chat", async (req, res) => {
  const body = req.body || {};
  const prompt = String(body.prompt || body.question || "").trim();
  if (!prompt && !body.clearHistory) {
    return res.status(400).json({ ok: false, error: "النص المطلوب فارغ" });
  }

  const mode = ["chat", "summarize", "draft", "smart_reply"].includes(body.mode)
    ? body.mode
    : "chat";
  const lang = body.lang === "en" ? "en" : "ar";
  const sanadId = clean88(body.sanadId || "") || "subscriber_guest";

  if (body.clearHistory) {
    delete store.aiHistories[sanadId];
    saveStore();
    return res.json({
      ok: true,
      cleared: true,
      reply: lang === "en" ? "AI conversation history cleared." : "تم مسح سجل المحادثة الذكية للمشترك."
    });
  }

  const prevStored = Array.isArray(store.aiHistories[sanadId]) ? store.aiHistories[sanadId] : [];
  const historyToUse = Array.isArray(body.history) && body.history.length ? body.history : prevStored;

  const result = await callExternalLlm({
    prompt,
    mode,
    lang,
    sanadId,
    history: historyToUse
  });

  if (mode === "chat") {
    const updated = [
      ...prevStored,
      { role: "user", text: prompt.slice(0, 1500), at: new Date().toISOString() },
      { role: "assistant", text: result.text.slice(0, 3000), at: new Date().toISOString() }
    ].slice(-24);
    store.aiHistories[sanadId] = updated;
    saveStore();
  }

  res.json({
    ok: true,
    reply: result.text,
    text: result.text,
    mode,
    provider: result.provider
  });
});

app.post("/api/ai/reset", (req, res) => {
  const sanadId = clean88(req.body?.sanadId || "") || "subscriber_guest";
  delete store.aiHistories[sanadId];
  saveStore();
  res.json({ ok: true, sanadId });
});

app.get("/client.html", (req, res) => {
  const candidate = path.join(__dirname, "client.html");
  if (fs.existsSync(candidate)) return res.sendFile(candidate);
  res.sendFile(path.join(__dirname, "index.html"));
});

app.use(express.static(__dirname));

app.get("*", (req, res) => {
  const indexPath = path.join(__dirname, "index.html");
  if (fs.existsSync(indexPath)) return res.sendFile(indexPath);
  res.status(404).send("index.html not found");
});

loadStore();
server.listen(PORT, "0.0.0.0", () => {
  console.log(`SANAD server running on port ${PORT}`);
});
