const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();

// عزل تام لاستوديو سند ومنع أي تداخل مع تطبيق سند الأساسي
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  next();
});

app.use(express.json({ limit: "2mb" }));

const publicDir = path.join(__dirname, "..", "public");
const workspaceDir = path.join(__dirname, "..", "workspace");

if (!fs.existsSync(workspaceDir)) {
  fs.mkdirSync(workspaceDir, { recursive: true });
}

if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));
}

// مسار أمان لمنع الخروج خارج مجلد عمل الاستوديو
function resolveSafeWorkspacePath(relPath = "") {
  const cleaned = String(relPath || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
  const resolved = path.resolve(workspaceDir, cleaned);
  if (!resolved.startsWith(path.resolve(workspaceDir))) {
    throw new Error("مسار غير مسموح به خارج نطاق الاستوديو.");
  }
  return resolved;
}

// فحص صحة سيرفر الاستوديو المستقل
app.get("/api/health", (req, res) => {
  const geminiReady = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length >= 15
  );
  res.status(200).json({
    ok: true,
    app: "sanad-unified-studio",
    isolated: true,
    geminiConfigured: geminiReady,
    timestamp: new Date().toISOString(),
  });
});

// استعراض المجلدات والملفات داخل مساحة عمل الاستوديو
app.get("/api/studio/files", (req, res) => {
  try {
    const dirRel = req.query.dir || "";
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
          path: path.posix.join(String(dirRel || "").replace(/\\/g, "/"), entry.name),
          type: entry.isDirectory() ? "folder" : "file",
          size: entry.isDirectory() ? 0 : stat.size,
          updatedAt: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "folder" ? -1 : 1));

    res.status(200).json({ ok: true, dir: dirRel, items });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// قراءة محتوى ملف داخل الاستوديو
app.get("/api/studio/file", (req, res) => {
  try {
    const fileRel = req.query.path || "";
    if (!fileRel) return res.status(400).json({ ok: false, error: "يرجى تحديد مسار الملف." });
    const targetFile = resolveSafeWorkspacePath(fileRel);
    if (!fs.existsSync(targetFile) || fs.statSync(targetFile).isDirectory()) {
      return res.status(404).json({ ok: false, error: "الملف غير موجود." });
    }
    const content = fs.readFileSync(targetFile, "utf8");
    res.status(200).json({ ok: true, path: fileRel, content });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// إنشاء مجلد أو حفظ/تعديل ملف داخل الاستوديو
app.post("/api/studio/save", (req, res) => {
  try {
    const { type, path: relPath, content } = req.body || {};
    if (!relPath || typeof relPath !== "string") {
      return res.status(400).json({ ok: false, error: "يرجى كتابة اسم ومسار الملف أو المجلد." });
    }
    const target = resolveSafeWorkspacePath(relPath);
    if (type === "folder") {
      fs.mkdirSync(target, { recursive: true });
      return res.status(200).json({ ok: true, message: "تم إنشاء المجلد بنجاح.", path: relPath });
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, typeof content === "string" ? content : "", "utf8");
    return res.status(200).json({ ok: true, message: "تم حفظ الملف بنجاح.", path: relPath });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// حذف ملف أو مجلد داخل مساحة عمل الاستوديو
app.delete("/api/studio/delete", (req, res) => {
  try {
    const relPath = req.query.path || "";
    if (!relPath) return res.status(400).json({ ok: false, error: "يرجى تحديد المسار." });
    const target = resolveSafeWorkspacePath(relPath);
    if (!fs.existsSync(target)) {
      return res.status(404).json({ ok: false, error: "العنصر غير موجود." });
    }
    fs.rmSync(target, { recursive: true, force: true });
    res.status(200).json({ ok: true, message: "تم الحذف بنجاح." });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// ترحيل ملف مباشرة إلى GitHub عبر API (اختياري عند ضبط GITHUB_TOKEN)
app.post("/api/studio/deploy-github", async (req, res) => {
  try {
    const { owner, repo, branch = "main", filePath, content, commitMessage } = req.body || {};
    const token = (req.body?.token || process.env.GITHUB_TOKEN || "").trim();

    if (!token) {
      return res.status(400).json({
        ok: false,
        error: "يرجى إدخال رمز GitHub Token أو ضبط GITHUB_TOKEN في إعدادات السيرفر.",
      });
    }
    if (!owner || !repo || !filePath) {
      return res.status(400).json({
        ok: false,
        error: "يرجى تحديد اسم المستخدم والمستودع ومسار الملف المستهدف.",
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

// مساعد الذكاء الاصطناعي المدمج داخل الاستوديو (كتابة ومراجعة الأكواد والملفات)
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

app.post("/api/gemini/chat", async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey.trim().length < 15) {
      return res.status(500).json({
        ok: false,
        error: "مفتاح GEMINI_API_KEY غير مضبوط في إعدادات السيرفر.",
      });
    }

    const prompt = String(req.body?.message || "").trim();
    if (!prompt) {
      return res.status(400).json({ ok: false, error: "يرجى كتابة الرسالة أولاً." });
    }

    const history = Array.isArray(req.body?.history)
      ? req.body.history.slice(-6).map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: String(m.text || "").slice(0, 1500) }],
        }))
      : [];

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
              text: "أنت المساعد التقني داخل استوديو سند الموحد. ساعد في كتابة ومراجعة وتنظيم الأكواد والملفات والوثائق بدقة ووضوح وباللغة العربية.",
            },
          ],
        },
        contents: [...history, { role: "user", parts: [{ text: prompt }] }],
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

// أي مسار آخر غير معروف يعيد واجهة الاستوديو نفسها دون المساس بأي تطبيق خارجي
app.get("*", (req, res) => {
  const indexFile = path.join(publicDir, "index.html");
  if (fs.existsSync(indexFile)) {
    return res.sendFile(indexFile);
  }
  res.status(404).json({ ok: false, error: "واجهة الاستوديو غير موجودة في public/index.html" });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Sanad Unified Studio (Isolated) running on port ${PORT}`);
});
