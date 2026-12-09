const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();

// عزل تام لاستوديو سند ومنع أي تداخل مع التطبيقات والأنظمة الأخرى
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  next();
});

// قبول نصوص وملفات/مرفقات ضمن حد آمن ومناسب للجوال والاتصالات
app.use(express.json({ limit: "8mb" }));

const studioRootDir = path.join(__dirname, "..");
const studioWebDir = path.join(studioRootDir, "studio-web");
const workspaceDir = path.join(studioRootDir, "workspace");

if (!fs.existsSync(workspaceDir)) {
  fs.mkdirSync(workspaceDir, { recursive: true });
}

if (fs.existsSync(studioWebDir)) {
  app.use(express.static(studioWebDir));
}

function resolveSafeWorkspacePath(relPath = "") {
  const cleaned = String(relPath || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
  const resolved = path.resolve(workspaceDir, cleaned);
  const rootResolved = path.resolve(workspaceDir);
  if (resolved !== rootResolved && !resolved.startsWith(rootResolved + path.sep)) {
    throw new Error("مسار غير مسموح به خارج مساحة عمل الاستوديو.");
  }
  return resolved;
}

app.get("/api/health", (req, res) => {
  const geminiReady = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length >= 15
  );
  res.status(200).json({
    ok: true,
    app: "sanad-unified-studio",
    isolated: true,
    geminiConfigured: geminiReady,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

// استعراض الملفات والمجلدات داخل مساحة عمل الاستوديو
app.get("/api/studio/files", (req, res) => {
  try {
    const dirRel = String(req.query.dir || "");
    const targetDir = resolveSafeWorkspacePath(dirRel);
    if (!fs.existsSync(targetDir)) {
      return res.status(200).json({ ok: true, dir: dirRel, items: [] });
    }

    const entries = fs.readdirSync(targetDir, { withFileTypes: true });
    const items = entries
      .map((entry) => {
        const full = path.join(targetDir, entry.name);
        const stat = fs.statSync(full);
        return {
          name: entry.name,
          path: path.posix.join(dirRel.replace(/\\/g, "/"), entry.name),
          type: entry.isDirectory() ? "folder" : "file",
          size: entry.isDirectory() ? 0 : stat.size,
          updatedAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) =>
        a.type === b.type ? a.name.localeCompare(b.name) : a.type === "folder" ? -1 : 1
      );

    return res.status(200).json({ ok: true, dir: dirRel, items });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message });
  }
});

// قراءة محتوى ملف نصي أو كود داخل مساحة عمل الاستوديو
app.get("/api/studio/file", (req, res) => {
  try {
    const fileRel = String(req.query.path || "");
    if (!fileRel) {
      return res.status(400).json({ ok: false, error: "يرجى تحديد مسار الملف." });
    }
    const targetFile = resolveSafeWorkspacePath(fileRel);
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      return res.status(404).json({ ok: false, error: "الملف غير موجود." });
    }
    const content = fs.readFileSync(targetFile, "utf8");
    return res.status(200).json({ ok: true, path: fileRel, content });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message });
  }
});

// إنشاء مجلد أو حفظ/تعديل ملف نصي أو مرفق (Base64 أو نص)
app.post("/api/studio/save", (req, res) => {
  try {
    const { type, path: relPath, content, base64Data, encoding } = req.body || {};
    if (!relPath || typeof relPath !== "string") {
      return res.status(400).json({ ok: false, error: "يرجى تحديد اسم ومسار الملف أو المجلد." });
    }
    const target = resolveSafeWorkspacePath(relPath);

    if (type === "folder") {
      fs.mkdirSync(target, { recursive: true });
      return res.status(200).json({ ok: true, message: "تم إنشاء المجلد بنجاح.", path: relPath });
    }

    fs.mkdirSync(path.dirname(target), { recursive: true });

    if (encoding === "base64" && typeof base64Data === "string") {
      const cleanBase64 = base64Data.includes(",") ? base64Data.split(",").pop() : base64Data;
      const buffer = Buffer.from(cleanBase64, "base64");
      fs.writeFileSync(target, buffer);
    } else {
      fs.writeFileSync(target, typeof content === "string" ? content : "", "utf8");
    }

    return res.status(200).json({ ok: true, message: "تم حفظ الملف بنجاح.", path: relPath });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message });
  }
});

// حذف ملف أو مجلد داخل مساحة عمل الاستوديو
app.delete("/api/studio/delete", (req, res) => {
  try {
    const relPath = String(req.query.path || "");
    if (!relPath) {
      return res.status(400).json({ ok: false, error: "يرجى تحديد المسار." });
    }
    const target = resolveSafeWorkspacePath(relPath);
    if (!fs.existsSync(target)) {
      return res.status(404).json({ ok: false, error: "العنصر غير موجود." });
    }
    fs.rmSync(target, { recursive: true, force: true });
    return res.status(200).json({ ok: true, message: "تم الحذف بنجاح." });
  } catch (err) {
    return res.status(400).json({ ok: false, error: err.message });
  }
});

// ترحيل ملف إلى GitHub عبر API
app.post("/api/studio/deploy-github", async (req, res) => {
  try {
    const { owner, repo, branch = "main", filePath, content, commitMessage } = req.body || {};
    const token = String(req.body?.token || process.env.GITHUB_TOKEN || "").trim();

    if (!token) {
      return res.status(400).json({
        ok: false,
        error: "يرجى إدخال رمز GitHub Token أو ضبط GITHUB_TOKEN في متغيرات السيرفر.",
      });
    }
    if (!owner || !repo || !filePath) {
      return res.status(400).json({
        ok: false,
        error: "يرجى تحديد مالك المستودع واسم المستودع ومسار الملف.",
      });
    }

    const cleanPath = String(filePath).replace(/^\/+/, "");
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/contents/${cleanPath.split("/").map(encodeURIComponent).join("/")}`;

    let existingSha = undefined;
    const checkRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
      },
    });
    if (checkRes.ok) {
      const existingData = await checkRes.json();
      existingSha = existingData.sha;
    }

    const putRes = await fetch(apiUrl, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: commitMessage || `Update ${cleanPath} via Sanad Unified Studio`,
        content: Buffer.from(String(content || ""), "utf8").toString("base64"),
        branch,
        ...(existingSha ? { sha: existingSha } : {}),
      }),
    });

    const putData = await putRes.json().catch(() => ({}));
    if (!putRes.ok) {
      return res.status(putRes.status).json({
        ok: false,
        error: putData.message || "فشل الترحيل إلى GitHub.",
      });
    }

    return res.status(200).json({
      ok: true,
      message: "تم ترحيل الملف إلى المستودع بنجاح.",
      commitSha: putData?.commit?.sha || "",
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: "تعذر إتمام الترحيل حالياً." });
  }
});

// محادثة Gemini داخل الاستوديو مع دعم النص والصورة المرفقة إن وُجدت
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

app.post("/api/gemini/chat", async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey.trim().length < 15) {
      return res.status(500).json({
        ok: false,
        error: "مفتاح GEMINI_API_KEY غير مضبوط في متغيرات السيرفر.",
      });
    }

    const prompt = String(req.body?.message || "").trim();
    const imageBase64 = req.body?.imageBase64 ? String(req.body.imageBase64) : "";
    const imageMimeType = req.body?.imageMimeType ? String(req.body.imageMimeType) : "image/jpeg";

    if (!prompt && !imageBase64) {
      return res.status(400).json({ ok: false, error: "يرجى كتابة رسالة أو إرفاق صورة." });
    }

    const history = Array.isArray(req.body?.history)
      ? req.body.history.slice(-6).map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: String(m.text || "").slice(0, 1500) }],
        }))
      : [];

    const userParts = [];
    if (prompt) {
      userParts.push({ text: prompt });
    }
    if (imageBase64) {
      const cleanB64 = imageBase64.includes(",") ? imageBase64.split(",").pop() : imageBase64;
      userParts.push({
        inlineData: {
          mimeType: imageMimeType,
          data: cleanB64,
        },
      });
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      GEMINI_MODEL
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: {
          parts: [
            {
              text: "أنت المساعد التقني المدمج داخل استوديو سند الموحد. ساعد المستخدم بالعربية أو الإنجليزية حسب لغة السؤال في كتابة ومراجعة وتنظيم الأكواد والملفات والصور والمرفقات بدقة ووضوح.",
            },
          ],
        },
        contents: [...history, { role: "user", parts: userParts }],
        generationConfig: { temperature: 0.5, maxOutputTokens: 2048 },
      }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return res.status(response.status).json({
        ok: false,
        error: "تعذر الحصول على رد من خدمة الذكاء الاصطناعي حالياً.",
      });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => (typeof p.text === "string" ? p.text : ""))
        .join("")
        .trim() || "";

    return res.status(200).json({ ok: true, reply });
  } catch (err) {
    return res.status(500).json({ ok: false, error: "حدث خطأ أثناء الاتصال بالمساعد." });
  }
});

// خدمة واجهة الاستوديو (تقبل studio.html أو index.html أيهما وُجد داخل studio-web)
app.get("*", (req, res) => {
  const candidates = [
    path.join(studioWebDir, "studio.html"),
    path.join(studioWebDir, "index.html"),
  ];
  for (const filePath of candidates) {
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      return res.sendFile(filePath);
    }
  }
  return res.status(404).json({
    ok: false,
    error: "ضع ملف الواجهة في sanad-unified-studio/studio-web/studio.html أو index.html",
  });
});

app.use((err, req, res, next) => {
  return res.status(err?.status || 500).json({
    ok: false,
    error: "تعذر إتمام الطلب بشكل آمن.",
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Sanad Unified Studio server running on port ${PORT}`);
});
