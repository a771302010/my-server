const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

app.use(express.json({ limit: "512kb" }));

const studioRootDir = path.join(__dirname, "..");
const studioWebDir = path.join(studioRootDir, "studio-web");
const repoRootDir = path.join(studioRootDir, "..");
const publicDir = path.join(repoRootDir, "public");

// خدمة ملفات الاستوديو عند طلب مسار /studio فقط
if (fs.existsSync(studioWebDir)) {
  app.use("/studio", express.static(studioWebDir));
}

// خدمة ملفات المنظومة العامة إذا وجدت (مع استبعاد ملفات الاستوديو الخاصة من الفهرسة العامة)
if (fs.existsSync(publicDir)) {
  app.use(
    express.static(publicDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.includes("studio")) {
          res.setHeader("X-Robots-Tag", "noindex, nofollow");
        }
      },
    })
  );
}

function sendFirstExistingFile(res, candidatePaths) {
  for (const filePath of candidatePaths) {
    if (filePath && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return res.sendFile(filePath);
    }
  }
  return false;
}

// الصفحة الرئيسية للمنظومة (تفضّل واجهة العملاء إن وُجدت دون كشف أدوات الاستوديو للعملاء)
app.get("/", (req, res) => {
  const sent = sendFirstExistingFile(res, [
    path.join(publicDir, "client.html"),
    path.join(publicDir, "index.html"),
    path.join(repoRootDir, "index.html"),
  ]);

  if (!sent) {
    res.status(200).json({
      ok: true,
      service: "sanad-platform",
      message: "سيرفر منظومة سند يعمل. أضف واجهة العملاء في public/client.html أو public/index.html لعرضها على /.",
      healthUrl: "/api/health",
    });
  }
});

const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const MAX_PROMPT_CHARS = 4000;
const MAX_HISTORY_ITEMS = 6;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 20;

const geminiRateMap = new Map();

const DOMAIN_PROMPTS = {
  general:
    "أنت المساعد الذكي الرسمي لمنظومة سند. أجب بدقة ووضوح واحترام وباللغة العربية الفصحى الميسرة عندما يكتب المستخدم بالعربية.",
  messaging:
    "أنت مساعد الرسائل والمراسلات في منظومة سند. ساعد في صياغة الرسائل بوضوح وإيجاز وتلخيص المحادثات وتقديم ردود خفيفة تناسب مختلف سرعات الإنترنت.",
  calls:
    "أنت مساعد المكالمات والتواصل الصوتي في منظومة سند. ساعد في تجهيز نقاط المكالمة وتلخيص المخرجات وصياغة تنبيهات واضحة عند ضعف الشبكة.",
  radio:
    "أنت مساعد راديو سند للإنتاج الإذاعي والمحتوى. ساعد في كتابة نصوص البث والفقرات الإذاعية والفواصل بأسلوب عربي رصين ومناسب للإلقاء.",
  security:
    "أنت مساعد الأمن والحماية الفنية لمنظومة سند. قدّم إرشادات أمنية دقيقة وعملية حول حماية البيانات وأفضل الممارسات دون كشف أسرار.",
  operations:
    "أنت مساعد الإدارة والتشغيل لمنظومة سند. ساعد في تنظيم الخطط وصياغة التقارير ومتابعة الجاهزية بوضوح ومنهجية.",
};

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

function buildContents(prompt, historyInput) {
  const contents = [];

  if (Array.isArray(historyInput)) {
    const sliced = historyInput.slice(-MAX_HISTORY_ITEMS);
    for (const item of sliced) {
      if (!item || typeof item !== "object") continue;
      const role = item.role === "assistant" || item.role === "model" ? "model" : "user";
      const text = sanitizeText(item.text || item.content || "").slice(0, 1200);
      if (text) {
        contents.push({
          role,
          parts: [{ text }],
        });
      }
    }
  }

  contents.push({
    role: "user",
    parts: [{ text: prompt }],
  });

  return contents;
}

async function callGeminiWithRetry(endpoint, payload, retries = 1) {
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 25000);

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });

      const isTransientStatus = [429, 502, 503, 504].includes(response.status);
      if (!response.ok && isTransientStatus && attempt < retries) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }

      return response;
    } catch (err) {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 700));
        continue;
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }
}

app.get("/api/health", (req, res) => {
  const keyReady = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length >= 15
  );
  res.status(200).json({
    ok: true,
    service: "sanad-platform",
    geminiConfigured: keyReady,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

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
        error: "إعداد خدمة المساعد الذكي غير مكتمل على السيرفر حالياً.",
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

    const requestedDomain = sanitizeText(req.body?.domain || "general").toLowerCase();
    const domainKey = Object.prototype.hasOwnProperty.call(DOMAIN_PROMPTS, requestedDomain)
      ? requestedDomain
      : "general";

    const customInstruction = sanitizeText(req.body?.systemInstruction || "").slice(0, 600);
    const systemText = customInstruction
      ? `${DOMAIN_PROMPTS[domainKey]}\nتوجيه إضافي: ${customInstruction}`
      : DOMAIN_PROMPTS[domainKey];

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      GEMINI_MODEL
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const payload = {
      systemInstruction: {
        parts: [{ text: systemText }],
      },
      contents: buildContents(prompt, req.body?.history),
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 1500,
      },
    };

    const geminiResponse = await callGeminiWithRetry(endpoint, payload, 1);
    const data = await geminiResponse.json().catch(() => ({}));

    if (!geminiResponse.ok) {
      return res.status(geminiResponse.status || 502).json({
        ok: false,
        error: "تعذر الحصول على رد من خدمة الذكاء الاصطناعي حالياً.",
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
        error: "لم يتم استلام نص رد واضح، يرجى إعادة المحاولة بصياغة مختلفة.",
      });
    }

    return res.status(200).json({
      ok: true,
      domain: domainKey,
      model: GEMINI_MODEL,
      reply: replyText,
    });
  } catch (err) {
    const isTimeout = err?.name === "AbortError";
    return res.status(isTimeout ? 504 : 500).json({
      ok: false,
      error: isTimeout
        ? "استغرق الاتصال وقتاً أطول من المعتاد بسبب الشبكة، يرجى إعادة المحاولة."
        : "حدث خطأ أثناء معالجة الطلب، يرجى المحاولة مرة أخرى.",
    });
  }
});

app.use((req, res) => {
  res.status(404).json({
    ok: false,
    error: "المسار المطلوب غير متوفر.",
  });
});

app.use((err, req, res, next) => {
  res.status(err?.status || 500).json({
    ok: false,
    error: "تعذر إتمام الطلب بشكل آمن.",
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Sanad server running on port ${PORT}`);
});
