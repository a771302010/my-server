const express = require("express");
const path = require("path");

const app = express();

// إخفاء هوية Express وتطبيق رؤوس أمان أساسية لمنع الاستغلال الشائع
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

app.use(express.json({ limit: "256kb" }));

// خدمة ملفات واجهة الاستوديو الثابتة
const publicDir = path.join(__dirname, "..", "public");
app.use("/studio", express.static(publicDir));

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const MAX_PROMPT_CHARS = 4000;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;

const geminiRateMap = new Map();

function isRateLimited(clientIp) {
  const now = Date.now();
  const entry = geminiRateMap.get(clientIp) || { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };

  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + RATE_LIMIT_WINDOW_MS;
  }

  entry.count += 1;
  geminiRateMap.set(clientIp, entry);

  if (geminiRateMap.size > 5000) {
    for (const [key, val] of geminiRateMap.entries()) {
      if (now > val.resetAt) geminiRateMap.delete(key);
    }
  }

  return entry.count > RATE_LIMIT_MAX_REQUESTS;
}

function sanitizeText(input) {
  if (typeof input !== "string") return "";
  return input.replace(/\0/g, "").trim();
}

// فحص صحة وسلامة الخدمة
app.get("/api/health", (req, res) => {
  res.status(200).json({
    ok: true,
    service: "sanad-unified-studio",
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length >= 15),
    timestamp: new Date().toISOString(),
  });
});

// مسار الدردشة الآمن مع Gemini
app.post("/api/gemini/chat", async (req, res) => {
  try {
    const clientIp =
      req.headers["x-forwarded-for"]?.toString().split(",")[0].trim() ||
      req.socket?.remoteAddress ||
      "unknown";

    if (isRateLimited(clientIp)) {
      return res.status(429).json({
        ok: false,
        error: "تم تجاوز الحد المسموح للطلبات مؤقتاً، يرجى المحاولة بعد دقيقة.",
      });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey.trim().length < 15) {
      return res.status(500).json({
        ok: false,
        error: "مفتاح Gemini غير مهيأ على السيرفر.",
      });
    }

    const rawPrompt = req.body?.message ?? req.body?.prompt ?? "";
    const prompt = sanitizeText(rawPrompt);

    if (!prompt) {
      return res.status(400).json({
        ok: false,
        error: "يرجى إدخال نص الرسالة أولاً.",
      });
    }

    if (prompt.length > MAX_PROMPT_CHARS) {
      return res.status(413).json({
        ok: false,
        error: `حجم الرسالة يتجاوز الحد المسموح (${MAX_PROMPT_CHARS} حرفاً).`,
      });
    }

    const systemInstruction = sanitizeText(
      req.body?.systemInstruction ||
        "أنت مساعد ذكي رسمي داخل استوديو ومنظومة سند. أجب بدقة ووضوح واحترام وباللغة العربية الفصحى الميسرة عندما يكتب المستخدم بالعربية."
    ).slice(0, 1000);

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      GEMINI_MODEL
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000);

    let geminiResponse;
    try {
      geminiResponse = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }],
          },
          contents: [
            {
              role: "user",
              parts: [{ text: prompt }],
            },
          ],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 1500,
          },
        }),
      });
    } finally {
      clearTimeout(timeoutId);
    }

    const data = await geminiResponse.json().catch(() => ({}));

    if (!geminiResponse.ok) {
      return res.status(geminiResponse.status || 502).json({
        ok: false,
        error: data?.error?.message || "تعذر الحصول على رد من خدمة Gemini.",
      });
    }

    const replyText =
      data?.candidates?.[0]?.content?.parts
        ?.map((part) => (typeof part?.text === "string" ? part.text : ""))
        .join("")
        .trim() || "";

    if (!replyText) {
      return res.status(502).json({
        ok: false,
        error: "لم يُرجع النموذج نصاً قابلاً للعرض.",
      });
    }

    return res.status(200).json({
      ok: true,
      model: GEMINI_MODEL,
      reply: replyText,
    });
  } catch (err) {
    const isTimeout = err?.name === "AbortError";
    return res.status(isTimeout ? 504 : 500).json({
      ok: false,
      error: isTimeout
        ? "انتهت مهلة الاتصال بخدمة Gemini."
        : "حدث خطأ داخلي أثناء معالجة الطلب.",
    });
  }
});

// معالجة الأخطاء غير المتوقعة دون كشف تفاصيل حساسة
app.use((err, req, res, next) => {
  res.status(err?.status || 500).json({
    ok: false,
    error: "تعذر إتمام الطلب بشكل آمن.",
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Sanad Unified Studio server running on port ${PORT}`);
});
