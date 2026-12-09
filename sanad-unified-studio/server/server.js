const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  next();
});

app.use(express.json({ limit: "8mb" }));

const STUDIO_ADMIN_PASSCODE = String(process.env.STUDIO_ADMIN_PASSCODE || "").trim();
const STUDIO_AUTH_COOKIE = "sanad_studio_auth";

function getExpectedAuthToken() {
  if (!STUDIO_ADMIN_PASSCODE) return "";
  return crypto
    .createHmac("sha256", STUDIO_ADMIN_PASSCODE)
    .update("sanad-unified-studio-session-v1")
    .digest("hex");
}

function parseCookies(req) {
  const header = String(req.headers?.cookie || "");
  const out = {};
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      out[k] = decodeURIComponent(v);
    }
  }
  return out;
}

function safeEqualText(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length === 0 || bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function isStudioAuthenticated(req) {
  if (!STUDIO_ADMIN_PASSCODE) return true;
  const cookies = parseCookies(req);
  const expected = getExpectedAuthToken();
  if (safeEqualText(cookies[STUDIO_AUTH_COOKIE], expected)) {
    return true;
  }
  const headerCode = String(
    req.headers["x-studio-passcode"] || req.body?.passcode || ""
  ).trim();
  return safeEqualText(headerCode, STUDIO_ADMIN_PASSCODE);
}

app.post("/api/studio/auth", (req, res) => {
  if (!STUDIO_ADMIN_PASSCODE) {
    return res.status(200).json({ ok: true, protected: false });
  }
  const passcode = String(req.body?.passcode || "").trim();
  if (!safeEqualText(passcode, STUDIO_ADMIN_PASSCODE)) {
    return res.status(401).json({ ok: false, error: "رمز الدخول غير صحيح." });
  }
  const token = getExpectedAuthToken();
  res.setHeader(
    "Set-Cookie",
    `${STUDIO_AUTH_COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400`
  );
  return res.status(200).json({ ok: true, protected: true });
});

app.use((req, res, next) => {
  if (!STUDIO_ADMIN_PASSCODE) return next();
  if (req.path === "/api/health" || req.path === "/api/studio/auth") {
    return next();
  }
  if (isStudioAuthenticated(req)) {
    return next();
  }
  if (req.path.startsWith("/api/")) {
    return res.status(401).json({ ok: false, error: "يتطلب رمز دخول الاستوديو." });
  }
  return res.status(401).type("text/html; charset=utf-8").send(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>دخول استوديو سند الموحد</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#0b1220;color:#e6eef8;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px}
    .card{background:#121c30;border:1px solid #243554;border-radius:14px;padding:24px;width:100%;max-width:380px}
    h2{margin:0 0 12px;font-size:18px}
    p{margin:0 0 16px;color:#9fb2cc;font-size:14px;line-height:1.5}
    input{width:100%;box-sizing:border-box;padding:10px 12px;border-radius:8px;border:1px solid #2d4268;background:#0b1220;color:#fff;font-size:15px;margin-bottom:12px}
    button{width:100%;padding:10px 14px;border-radius:8px;border:0;background:#1d6fe8;color:#fff;font-size:15px;font-weight:600;cursor:pointer}
    .err{color:#ff7b7b;font-size:13px;margin-top:10px;min-height:18px}
  </style>
</head>
<body>
  <form class="card" id="loginForm">
    <h2>استوديو سند الموحد</h2>
    <p>أدخل رمز الدخول الإداري لفتح الاستوديو.</p>
    <input type="password" id="passcode" placeholder="رمز الدخول" autocomplete="current-password" required />
    <button type="submit">دخول</button>
    <div class="err" id="errMsg"></div>
  </form>
  <script>
    document.getElementById("loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errEl = document.getElementById("errMsg");
      errEl.textContent = "";
      const passcode = document.getElementById("passcode").value;
      const r = await fetch("/api/studio/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode })
      });
      const data = await r.json().catch(() => ({}));
      if (r.ok && data.ok) {
        location.reload();
      } else {
        errEl.textContent = data.error || "تعذر التحقق من الرمز.";
      }
    });
  </script>
</body>
</html>`);
});

const studioRootDir = path.join(__dirname, "..");
const studioWebDir = path.join(studioRootDir, "studio-web");
const workspaceDir = path.join(studioRootDir, "workspace");

if (!fs.existsSync(workspaceDir)) {
  fs.mkdirSync(workspaceDir, { recursive: true });
}

if (fs.existsSync(studioWebDir)) {
  app.use("/studio", express.static(studioWebDir));
  app.use(express.static(studioWebDir));
}

function resolveSafeWorkspacePath(relPath = "") {
  const cleaned = String(relPath || "")
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
  const resolved = path.resolve(workspaceDir, cleaned);
  const rootResolved = path.resolve(workspaceDir);
  if (resolved !== rootResolved && !resolved.startsWith(rootResolved + path.sep)) {
    throw new Error("مسار غير مسموح به خارج نطاق مساحة عمل الاستوديو.");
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
    passcodeProtected: Boolean(STUDIO_ADMIN_PASSCODE),
    geminiConfigured: geminiReady,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
  });
});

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
    error: "ملف الواجهة غير موجود في sanad-unified-studio/studio-web/studio.html",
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
