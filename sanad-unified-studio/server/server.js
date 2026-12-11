"use strict";
const express = require("express");
= require("path");

constconst fs = require("fs");
const path
  app = express();

// ============================================================================
==================
app.disable("x-powe// 1. إعدادات الأمان والطلبات الأساسية
// =========================================================
=red-by");

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
n=()");
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  next()  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocati
o;
});

app.use(express.json({ limit: "25mb" }));

// ============================================================================
// 2. المسارات والوحدات الاختيارية والتهيئة
// ============================================================================
th.join(repoRoot, "public"const rootDir = __dirname;
const repoRoot = path.resolve(rootDir, "..", "..");
const publicDir = path.join(rootDir, "public");
const backupsDir = path.join(repoRoot, "sanad-backups");

const clientCandidates = [
  path.join(publicDir, "client.html"),
  p
a, "client.html"),
  path.join(rootDir, "..", "public", "client.html"),
  path.join(rootDir, "client.html"),
  path.join(repoRoot, "client.html"),
  path.join(rootDir, "..", "studio-web", "client.html"),
  path.join(repoRoot, "studio-web", "client.html"),
];

const onboardingCandidates = [
dio-v28-index.html"),
  path.join(repoRoot  path.join(publicDir, "onboarding.html"),
  path.join(rootDir, "onboarding.html"),
  path.join(publicDir, "index.html"),
  path.join(rootDir, "index.html"),
];

const studioCandidates = [
  path.join(rootDir, "..", "studio-web", "studio.html"),
  path.join(rootDir, "..", "studio-web", "st
u, "Sanad-studio-v27", "index.html"),
  path.join(repoRoot, "sanad-studio.html"),
];

const guardCandidates = [
  path.join(repoRoot, "sanad-guard", "guard-core.js"),
  path.join(rootDir, "sanad-guard", "guard-core.js"),
];

const repoAuditCandidates = [
  path.join(repoRoot, "sanad-guard", "repo-audit.js"),
  path.join(rootDir, "sanad-guard", "repo-audit.js"),
el];

const selfTestCandidates = [
  path.join(repoRoot, "sanad-guard", "self-test.js"),
  path.join(rootDir, "sanad-guard", "self-test.js"),
];

function ensureDir(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  } catch (_) {}
}

function resolveSafeRepoPath(relPath = "") {
  const cleaned = String(
rPath || "").replace(/^[/\\]+/, "");
  const resolved = path.resolve(repoRoot, cleaned);
  const rootWithSep = repoRoot.endsWith(path.sep) ? repoRoot : repoRoot + path.sep;
  if (resolved !== repoRoot && !resolved.startsWith(rootWithSep)) {
    return null;
  }
  return resolved;
}

function findFirstExistingFile(candidates = []) {
  for (const candidate of candidates) {
"0");
  r    try {
      if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch (_) {}
  }
  return null;
}

function sendNoCacheHtmlFile(res, filePath) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Expires",
 es.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.sendFile(filePath);
}

function saveAuditBackup(tagName, dataObj) {
  try {
    ensureDir(backupsDir);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const safeTag = String(tagName || "audit").replace(/[^a-zA-Z0-9_-]/g, "_");
    const filePath = path.join(backupsDir, `${stamp}_${safeTag}.json`);
       return mod[exportName];
        }
        return mod;
      } catc    fs.writeFileSync(filePath, JSON.stringify(dataObj, null, 2), "utf8");
    return filePath;
  } catch (_) {
    return null;
  }
}

function loadOptionalModule(relCandidates, exportName) {
  for (const candidate of relCandidates) {
    if (fs.existsSync(candidate)) {
      try {
        const mod = require(candidate);
        if (exportName && typeof mod[exportName] === "function") {
  
 h (_) {}
    }
  }
  return null;
}

const createGuardCoreFn = loadOptionalModule(guardCandidates, "createGuardCore");
const buildRepoAuditReportFn = loadOptionalModule(repoAuditCandidates, "buildRepoAuditReport");
const runSanadSelfTestFn = loadOptionalModule(selfTestCandidates, "runSanadSelfTest");

const activeAdminPin = String(process.env.SANAD_ADMIN_PIN || "SANAD-ADMIN-0088").trim();
const sanadGuard =
  typeof createGuardCoreFn === "function"
    ? createGuardCoreFn({
ded = sanadGuard.authorize        baseDir: repoRoot,
        adminPin: activeAdminPin,
      })
    : null;

function isAuthorizedAdmin(req, body = {}) {
  const providedPin = String(
    (body && body.adminPin) ||
      req.headers["x-sanad-admin-pin"] ||
      (req.headers.authorization || "").replace(/^Bearer\s+/i, "") ||
      ""
  ).trim();

  if (providedPin && providedPin === activeAdminPin) {
    return true;
  }

  if (sanadGuard && typeof sanadGuard.authorize === "function") {
    const gua
r(req, body, ["admin"]);
    if (guarded && guarded.ok) return true;
  }

  return false;
}

function getResolvedClientPath() {
  return findFirstExistingFile(clientCandidates);
}

function getResolvedStudioPath() {
  return findFirstExistingFile(studioCandidates);
}

function getRuntimeFlags() {
  const hasGithubEnv = Boolean(String(process.env.GITHUB_TOKEN || "").trim());
  const hasGeminiEnv = Boolean(String(process.env.GEMINI_API_KEY || "").trim());
  const resolvedStudio = getResolvedStudioPath();
=========================
// 3. قوالب HTML الاحتي  const resolvedClient = getResolvedClientPath();

  return {
    geminiConfigured: hasGeminiEnv,
    githubConfigured: hasGithubEnv,
    githubAuthSource: hasGithubEnv ? "env" : "none",
    clientHtmlFound: Boolean(resolvedClient),
    studioHtmlFound: Boolean(resolvedStudio),
    guardLoaded: Boolean(sanadGuard),
    repoAuditLoaded: typeof buildRepoAuditReportFn === "function",
    selfTestLoaded: typeof runSanadSelfTestFn === "function",
  };
}

// ==================================================
=اطية وواجهة الإدارة المركزية
// ============================================================================
function buildSanadBrandHtml() {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>سند — منظومة اتصال رقمية ذكية</title>
  <style>
    :root{--bg:#070d18;--border:#22385e;--gold:#d9b36c;--accent:#2ec4b6;--text:#f1f5f9;--muted:#9fb2cc}
    *{box-sizing:border-box}
    html,body{margin:0;padding:0;overflow-x:hidden;min-height:100vh}
m{display:inline-flex;align-items:center;justify-content:center;width:68px;height:68px;border-radius:18px;margin-bottom:14px;border:1px solid rgba(217,179,108,0.45);background:rgba(217,179,108,0.08);color:var(--gold);font-size:30px;font-weight:800}
    .brand-title{margin:0;font-size:34px;font-weight:900;colo    body{display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at 50% 15%,rgba(46,196,182,0.14),transparent 55%),radial-gradient(circle at 80% 85%,rgba(217,179,108,0.12),transparent 50%),var(--bg);color:var(--text);font-family:system-ui,-apple-system,sans-serif}
    .shell{width:100%;max-width:460px;background:linear-gradient(180deg,rgba(16,29,52,0.96),rgba(10,19,36,0.98));border:1px solid var(--border);border-radius:20px;padding:30px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.45)}
    .embl
er:#f8fafc}
    .brand-en{margin-top:4px;font-size:12px;letter-spacing:3px;text-transform:uppercase;color:var(--gold);font-weight:700}
    .tagline{margin:14px 0 12px;font-size:15px;line-height:1.75;color:var(--text);font-weight:600}
    .sub{margin:0;font-size:13px;line-height:1.7;color:var(--muted)}
    .status-pill{margin-top:20px;display:inline-flex;align-items:center;gap:8px;padding:7px 14px;border-radius:999px;font-size:12px;color:#9ef3ea;background:rgba(46,196,182,0.1);border:1px solid rgba(46,196,182,0.28)}
    .dot{width:8px;height:8px;border-radius:50%;background:var(--accent)}
  </style>
</head>
<body>
  <main class="shell">
    <div class="emblem" aria-hidden="true">س</div>
    <h1 class="brand-title">سند</h1>
    <div class="brand-en">SANAD SYSTEM</div>
    <p class="tagline">منظومة اتصال رقمية ذكية عابرة للحدود</p>
    <p class="sub">اتصال آمن ومستقر عبر الفضاء الرقمي والأقمار الصناعية بهوية موحدة بلا حدود.</p>
div>
    <p>تعذر العثور على ملف studio.html المرجعي؛ تأكد من وجوده في sanad-unified-studio/st    <div class="status-pill"><span class="dot"></span><span>المنظومة نشطة وجاهزة</span></div>
  </main>
</body>
</html>`;
}

function buildStudioShellHtml() {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>استوديو سند الموحد — Sanad Unified Studio</title>
  <style>
    html,body{margin:0;padding:0;overflow-x:hidden;font-family:system-ui,-apple-system,sans-serif;background:#09111e;color:#eef4fb}
    .box{max-width:680px;margin:24px auto;background:#101c31;border:1px solid #24385c;border-radius:16px;padding:24px}
    h1{margin:0 0 8px;font-size:22px;color:#f8fafc}
    .en{color:#d9b36c;font-size:12px;letter-spacing:2px;margin-bottom:14px}
    p{color:#a8bdd6;line-height:1.7;margin:0 0 16px}
  </style>
</head>
<body>
  <div class="box">
    <h1>استوديو سند الموحد</h1>
    <div class="en">SANAD UNIFIED STUDIO<
/udio-web/studio.html.</p>
  </div>
</body>
</html>`;
}

function buildAdminHtml() {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>الإدارة المركزية — منظومة سند</title>
  <style>
    html,body{margin:0;padding:0;overflow-x:hidden;font-family:system-ui,-apple-system,sans-serif;background:#0b1220;color:#e6eef8}
    body{padding:16px}
    .card{background:#121c30;border:1px solid #243554;border-radius:14px;padding:18px;max-width:800px;margin:0 auto}
    h1{margin:0 0 8px;font-size:20px}
    p{margin:0 0 14px;color:#9fb2cc;font-size:14px;line-height:1.6}
    .signals{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:12px;font-size:12px;color:#cbd5e1}
    .sig{display:inline-flex;align-items:center;gap:6px;background:#0b1220;border:1px solid #233859;border-radius:999px;padding:5px 10px;font-weight:600}
    .sig .dot{width:8px;height:8px;border-radius:50%;background:#64748b}
    .sig.ok{color:#6ee7b7;border-color:rgba(34,197,94,0.45)}
c7;border:1px solid #1e2e4a;border-radius:10px;padding:12px;font-size:12px;    .sig.ok .dot{background:#22c55e;box-shadow:0 0 8px rgba(34,197,94,0.8)}
    .sig.warn{color:#fcd34d;border-color:rgba(245,158,11,0.45)}
    .sig.warn .dot{background:#f59e0b;box-shadow:0 0 8px rgba(245,158,11,0.8)}
    .sig.err{color:#fca5a5;border-color:rgba(239,68,68,0.45)}
    .sig.err .dot{background:#ef4444;box-shadow:0 0 8px rgba(239,68,68,0.8)}
    .nav-row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
    .nav-btn{background:#192b47;color:#e6eef8;text-decoration:none;border:1px solid #2c4770;border-radius:8px;padding:8px 12px;font-size:13px}
    .nav-btn.render{background:#1b365d;border-color:#3869ad}
    .row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
    input{flex:1;min-width:180px;background:#0b1220;color:#fff;border:1px solid #2d4268;border-radius:8px;padding:10px}
    button{background:#1d6f5c;color:#fff;border:none;border-radius:8px;padding:10px 14px;cursor:pointer}
    button.sec{background:#214b69}
    button.warn{background:#5d471d}
    button.info{background:#342d66}
    pre{background:#090f1a;color:#8fd
8overflow:auto;max-height:360px}
  </style>
</head>
<body>
  <div class="card">
    <h1>الإدارة المركزية — منظومة سند</h1>
    <p>تنقل سريع بين واجهات المنظومة، وأدخل رمز الإدارة لإجراء المطابقة أو الفحص أو النسخة الاحتياطية أو فحص الحالة.</p>
    <div class="signals">
      <span id="sigServer" class="sig"><span class="dot"></span><span id="sigServerTxt">السيرفر: جاري الفحص...</span></span>
      <span id="sigStudio" class="sig"><span class="dot"></span><span id="sigStudioTxt">الاستوديو: جاري الفحص...</span></span>
      <span id="sigGithub" class="sig"><span class="dot"></span><span id="sigGithubTxt">GitHub: جاري الفحص...</span></span>
    </div>
    <div class="nav-row">
      <a class="nav-btn" href="/">واجهة سند (/)</a>
      <a class="nav-btn" href="/client">شاشة العملاء (/client)</a>
      <a class="nav-btn" href="/studio">استوديو سند (/studio)</a>
      <a class="nav-btn render" href="https://dashboard.render.com" target="_blank" rel="noopener noreferrer">لوحة Render</a>
    </div>
    <div class="row">
      <input id="adminPinInput" type="password" placeholder="رمز الإدارة (مطابق لـ SANAD_ADMIN_PIN)" />
      <button class="info" onclick="fetchStatus()">حالة الخادم</button>
ignal(
          "sigStudio",
          "sigStudioTxt",
          data.s      <button class="sec" onclick="fetchAudit()">تقرير المطابقة</button>
      <button onclick="runSelfTest()">فحص تلقائي</button>
      <button class="warn" onclick="runBackupSnapshot()">نسخة احتياطية</button>
    </div>
    <pre id="outBox">جاهز...</pre>
  </div>
  <script>
    const PIN_STORAGE_KEY = "sanad_admin_pin_v1";
    const pinInput = document.getElementById("adminPinInput");
    try {
      const savedPin = localStorage.getItem(PIN_STORAGE_KEY);
      if (savedPin && pinInput) pinInput.value = savedPin;
    } catch (_) {}
    pinInput?.addEventListener("input", () => {
      try {
        localStorage.setItem(PIN_STORAGE_KEY, pinInput.value);
      } catch (_) {}
    });

    function setSignal(elId, txtId, mode, text) {
      const el = document.getElementById(elId);
      const txt = document.getElementById(txtId);
      if (el) el.className = "sig " + mode;
      if (txt) txt.textContent = text;
    }

    async function refreshLiveSignals() {
      try {
        const res = await fetch("/api/health");
        const data = await res.json();
        setSignal("sigServer", "sigServerTxt", data.ok ? "ok" : "err", data.ok ? "السيرفر متصل" : "تنبيه في السيرفر");
        set
StudioHtmlFound ? "ok" : "err",
          data.studioHtmlFound ? "ملف الاستوديو جاهز" : "ملف الاستوديو غير موجود"
        );
        setSignal(
          "sigGithub",
          "sigGithubTxt",
          data.githubConfigured ? "ok" : "warn",
          data.githubConfigured ? "توكن GitHub جاهز" : "توكن GitHub غير مضبوط"
        );
      } catch (_) {
        setSignal("sigServer", "sigServerTxt", "err", "تعذر الاتصال بالسيرفر");
        setSignal("sigStudio", "sigStudioTxt", "err", "الاستوديو: غير متاح");
        setSignal("sigGithub", "sigGithubTxt", "err", "GitHub: غير متاح");
      }
    }

    function getPin() {
      return document.getElementById("adminPinInput").value.trim();
    }

    async function fetchStatus() {
      const out = document.getElementById("outBox");
      out.textContent = "جاري جلب حالة الخادم...";
      try {
        const res = await fetch("/api/admin/status", {
          headers: { "x-sanad-admin-pin": getPin() },
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (e) {
        out.textContent = "خطأ: " + e.message;
      }
    }

    async function fetchAudit() {
      const out = document.getElementById("outBox");
      out.textContent = "جاري جلب تقرير المطابقة...";
.textConten      try {
        const res = await fetch("/api/admin/repo-audit", {
          headers: { "x-sanad-admin-pin": getPin() },
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (e) {
        out.textContent = "خطأ: " + e.message;
      }
    }

    async function runSelfTest() {
      const out = document.getElementById("outBox");
      out.textContent = "جاري تشغيل الفحص التلقائي...";
      try {
        const res = await fetch("/api/admin/run-self-test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ adminPin: getPin() }),
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (e) {
        out.textContent = "خطأ: " + e.message;
      }
    }

    async function runBackupSnapshot() {
      const out = document.getElementById("outBox");
      out.textContent = "جاري أخذ نسخة احتياطية...";
      try {
        const res = await fetch("/api/admin/backup-snapshot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ adminPin: getPin() }),
        });
        const data = await res.json();
        ou
tt = JSON.stringify(data, null, 2);
      } catch (e) {
        out.textContent = "خطأ: " + e.message;
      }
    }

    refreshLiveSignals();
  </script>
</body>
</html>`;
}

// ============================================================================
// 4. خدمات الذكاء الاصطناعي (Gemini)
// ============================================================================
async function callGeminiApi({ message, history, imageBase64, imageMimeType, apiKey }) {
  const key = String(apiKey || process.env.GEMINI_API_KEY || "").trim();
  if (!key) {
    return {
      ok: false,
      status: 400,
      error: "مفتاح GEMINI_API_KEY غير مضبوط في متغيرات البيئة على الخادم.",
    };
  }

  if (typeof fetch !== "function") {
    return {
      ok: false,
      status: 500,
      error: "بيئة Node لا تدعم fetch المباشر.",
    };
  }

  const hasArabic = /[\u0600-\u06FF]/.test(String(message || ""));
  const systemInstructionText = hasArabic
    ? "أنت مساعد تقني وهندسي لمنظومة سند. أجب دائماً باللغة العربية الفصحى الواضحة والدقيقة عندما يكتب المستخدم بالعربية."
    : "You are a technical and engineering assistant for Sanad System. Reply clearly and concisely.";

  const parts = [];
  if (message) {
    parts.push({ text: message });
  }

  if (imageBase64) {
    const match = String(imageBase64).match(/^data:([^;]+);base64,(.+)$/);
data.candidates &&
    data.candidates[0] &&
    data.candidates[0].co    const mimeType = match ? match[1] : imageMimeType || "image/jpeg";
    const base64Data = match ? match[2] : String(imageBase64);
    parts.push({
      inlineData: {
        mimeType,
        data: base64Data,
      },
    });
  }

  const contents = [];
  if (Array.isArray(history)) {
    for (const item of history.slice(-8)) {
      if (item && typeof item.text === "string" && item.text.trim()) {
        contents.push({
          role: item.role === "assistant" ? "model" : "user",
          parts: [{ text: item.text }],
        });
      }
    }
  }
  contents.push({ role: "user", parts });

  const modelName = String(process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(key)}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstructionText }] },
      contents,
    }),
  });

  const data = await response.json();
  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      error: (data && data.error && data.error.message) || "تعذر الاتصال بخدمة Gemini حالياً.",
    };
  }

  const reply =
    data &&
   
 ntent &&
    data.candidates[0].content.parts &&
    data.candidates[0].content.parts[0] &&
    data.candidates[0].content.parts[0].text
      ? data.candidates[0].content.parts[0].text
      : "";

  return { ok: true, status: 200, reply };
}

app.post("/api/gemini/chat", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const message = String(body.message || body.prompt || "").trim();
  const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
  const imageMimeType = typeof body.imageMimeType === "string" ? body.imageMimeType : "image/jpeg";
  const history = Array.isArray(body.history) ? body.history : [];

  if (!message && !imageBase64) {
    return res.status(400).json({ ok: false, error: "يرجى إدخال رسالة أو إرفاق صورة." });
  }

  try {
    const out = await callGeminiApi({ message, history, imageBase64, imageMimeType });
    if (!out.ok) {
      return res.status(out.status || 500).json({ ok: false, error: out.error });
    }
    return res.status(200).json({ ok: true, reply: out.reply });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : "تعذر الاتصال بخدمة Gemini حالياً.",
    });
  }
});

app.post("/api/studio/gemini", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const prompt = String(body.prompt || body.message || "").trim();
()) {
      return res.status(400).json({ ok: false, error: "المسار ا  const codeContext = typeof body.code === "string" ? body.code : "";
  const combined = codeContext
    ? `${prompt || "راجع هذا الكود وقدّم تحليلاً دقيقاً:"}\n\n\`\`\`\n${codeContext.slice(0, 12000)}\n\`\`\``
    : prompt;

  if (!combined) {
    return res.status(400).json({ ok: false, error: "يرجى إدخال رسالة أو كود للتحليل." });
  }

  try {
    const out = await callGeminiApi({ message: combined, apiKey: body.apiKey });
    if (!out.ok) {
      return res.status(out.status || 500).json({ ok: false, error: out.error });
    }
    return res.status(200).json({ ok: true, reply: out.reply });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : "تعذر الاتصال بخدمة Gemini حالياً.",
    });
  }
});

// ============================================================================
// 5. واجهات الاستوديو والملفات والترحيل إلى GitHub
// ============================================================================
app.get("/api/studio/files", (req, res) => {
  const relPath = String(req.query.dir || req.query.path || "").trim();
  const targetDir = resolveSafeRepoPath(relPath);
  if (!targetDir) {
    return res.status(403).json({ ok: false, error: "مسار غير مسموح به." });
  }

  try {
    if (!fs.existsSync(targetDir)) {
      return res.status(404).json({ ok: false, error: "المسار غير موجود." });
    }

    const stat = fs.statSync(targetDir);
    if (!stat.isDirector
yلمحدد ليس مجلداً." });
    }

    const entries = fs.readdirSync(targetDir, { withFileTypes: true });
    const items = entries
      .filter((entry) => entry.name !== ".git" && entry.name !== "node_modules")
      .map((entry) => {
        const isDir = entry.isDirectory();
        const entryRel = relPath ? path.posix.join(relPath.replace(/\\/g, "/"), entry.name) : entry.name;
        return {
          name: entry.name,
          path: entryRel,
          type: isDir ? "folder" : "file",
        };
      })
      .sort((a, b) =>
        a.type === b.type ? a.name.localeCompare(b.name) : a.type === "folder" ? -1 : 1
      );

    return res.status(200).json({ ok: true, dir: relPath, items });
  } catch (_) {
    return res.status(500).json({ ok: false, error: "تعذر قراءة محتويات المجلد." });
  }
});

app.get("/api/studio/file", (req, res) => {
  const relPath = String(req.query.path || "").trim();
  if (!relPath) {
    return res.status(400).json({ ok: false, error: "مسار الملف مطلوب." });
  }

  const targetFile = resolveSafeRepoPath(relPath);
  if (!targetFile) {
    return res.status(403).json({ ok: false, error: "مسار غير مسموح به." });
  }

  try {
    if (!fs.existsSync(targetFile) || !fs.statSync(targetFile).isFile()) {
      return res.status(404).json({ ok: false, error: "الملف غير موجود." });
    }
    const content = fs.readFileSync(targetFile, "utf8");
    return res.status(200).json({ ok: true, path: relPath, content });
  } catch (_) {
    return res.status(500).json({ ok: false, error: "تعذر قراءة الملف." });
= r  }
});

app.post("/api/studio/save", (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const itemType = String(body.type || "file").trim();
  const relPath = String(body.path || "").trim();
  if (!relPath) {
    return res.status(400).json({ ok: false, error: "المسار مطلوب." });
  }

  const targetPath = resolveSafeRepoPath(relPath);
  if (!targetPath) {
    return res.status(403).json({ ok: false, error: "مسار غير مسموح به." });
  }

  try {
    if (itemType === "folder") {
      fs.mkdirSync(targetPath, { recursive: true });
      return res.status(200).json({ ok: true, message: "تم إنشاء المجلد بنجاح." });
    }

    ensureDir(path.dirname(targetPath));
    if (body.encoding === "base64" && typeof body.base64Data === "string") {
      const match = body.base64Data.match(/^data:[^;]+;base64,(.+)$/);
      const raw = match ? match[1] : body.base64Data;
      fs.writeFileSync(targetPath, Buffer.from(raw, "base64"));
    } else {
      fs.writeFileSync(targetPath, typeof body.content === "string" ? body.content : "", "utf8");
    }
    return res.status(200).json({ ok: true, message: "تم حفظ الملف بنجاح." });
  } catch (_) {
    return res.status(500).json({ ok: false, error: "تعذر حفظ العنصر." });
  }
});

app.delete("/api/studio/delete", (req, res) => {
  const relPath = String(req.query.path || "").trim();
  if (!relPath) {
    return res.status(400).json({ ok: false, error: "المسار مطلوب." });
  }

  const targetPath = resolveSafeRepoPath(relPath);
  if (!targetPath || targetPath =
=epoRoot) {
    return res.status(403).json({ ok: false, error: "لا يمكن حذف هذا المسار." });
  }

  try {
    if (!fs.existsSync(targetPath)) {
      return res.status(404).json({ ok: false, error: "العنصر غير موجود." });
    }
    fs.rmSync(targetPath, { recursive: true, force: true });
    return res.status(200).json({ ok: true, message: "تم الحذف بنجاح." });
  } catch (_) {
    return res.status(500).json({ ok: false, error: "تعذر حذف العنصر." });
  }
});

app.post("/api/studio/deploy-github", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const owner = String(body.owner || "a771302010").trim();
  const repo = String(body.repo || "my-server").trim();
  const branch = String(body.branch || "main").trim() || "main";
  const filePath = String(body.filePath || "").trim().replace(/^[/\\]+/, "");
  const commitMessage = String(body.commitMessage || "تحديث ملف عبر استوديو سند الموحد").trim();
  const content = typeof body.content === "string" ? body.content : "";
  const token = String(body.token || process.env.GITHUB_TOKEN || "").trim();

  if (!owner || !repo || !filePath) {
    return res.status(400).json({ ok: false, error: "يرجى تحديد المالك والمستودع ومسار الملف." });
  }
  if (!token) {
    return res.status(400).json({ ok: false, error: "GitHub Token غير متوفر في الطلب أو بيئة السيرفر." });
  }
  if (typeof fetch !== "function") {
    return res.status(500).json({ ok: false, error: "بيئة Node لا تدعم fetch المباشر." });
  }

  try {
    const encodedPath = filePath.split("/").map(encodeURIComponent).join("/");
 ============================================================================
app.get("/api/health", (req, res) => {
  res.status(2    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${encodedPath}`;
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "Sanad-Unified-Studio",
    };

    let sha;
    const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}`, { headers });
    if (getRes.ok) {
      const existing = await getRes.json();
      if (existing && existing.sha) sha = existing.sha;
    }

    const putBody = {
      message: commitMessage,
      content: Buffer.from(content, "utf8").toString("base64"),
      branch,
    };
    if (sha) putBody.sha = sha;

    const putRes = await fetch(apiUrl, {
      method: "PUT",
      headers,
      body: JSON.stringify(putBody),
    });
    const putData = await putRes.json();

    if (!putRes.ok) {
      return res.status(putRes.status).json({
        ok: false,
        error: (putData && putData.message) || "تعذر الترحيل إلى GitHub.",
      });
    }

    return res.status(200).json({
      ok: true,
      message: "تم الترحيل إلى GitHub بنجاح.",
      branch,
      commitSha: putData && putData.commit && putData.commit.sha ? putData.commit.sha : undefined,
    });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : "حدث خطأ أثناء الترحيل إلى GitHub.",
    });
  }
});

// ============================================================================
// 6. الحالة والإدارة المركزية والفحوصات
/
/00).json({
    ok: true,
    service: "sanad-system",
    clientRouteReady: true,
    adminRouteReady: true,
    studioRouteReady: true,
    studioFilesApiReady: true,
    ...getRuntimeFlags(),
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/admin/status", (req, res) => {
  if (!isAuthorizedAdmin(req)) {
    return res.status(401).json({
      ok: false,
      error: "صلاحية الإدارة المركزية مطلوبة لعرض حالة النظام.",
    });
  }

  return res.status(200).json({
    ok: true,
    service: "sanad-system",
    port: Number(process.env.PORT || 3000),
    uptimeSeconds: Math.floor(process.uptime()),
    ...getRuntimeFlags(),
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/admin/repo-audit", (req, res) => {
  if (!isAuthorizedAdmin(req)) {
    return res.status(401).json({
      ok: false,
      error: "صلاحية الإدارة المركزية مطلوبة لعرض تقرير المطابقة.",
    });
  }

  if (typeof buildRepoAuditReportFn !== "function") {
    return res.status(500).json({
      ok: false,
      error: "ملف sanad-guard/repo-audit.js غير متاح على المسار المحدد.",
    });
  }

  const report = buildRepoAuditReportFn(repoRoot);
  saveAuditBackup("repo-audit", report);
  return res.status(200).json(report);
});

app.post("/api/admin/run-self-test", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (!isAuthorizedAdmin(req, body)) {
    return res.status(401).json({
      ok: false,
      error: "صلاحية الإدارة المركزية مطلوبة لتشغيل الفحص التلقائي.",
    });
  }

  try {
    const port = process.env.PORT || 3000;
    const pinToUse = String(body.adminPin || activeAdminPin).trim();
    const result =
      typeof runSanadSelfTestFn === "function"
in; charset=utf-8").send("client.html not found");
});

app.get("/admin", (req, res) => {
  res        ? await runSanadSelfTestFn({ baseUrl: `http://127.0.0.1:${port}`, adminPin: pinToUse })
        : {
            ok: true,
            checks: [
              { name: "Guard Core", ok: Boolean(sanadGuard) },
              { name: "Repo Audit Module", ok: typeof buildRepoAuditReportFn === "function" },
            ],
          };

    saveAuditBackup("self-test", result);
    return res.status(200).json(Object.assign({ ok: true }, result));
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : "تعذر إتمام الفحص التلقائي.",
    });
  }
});

app.post("/api/admin/backup-snapshot", (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (!isAuthorizedAdmin(req, body)) {
    return res.status(401).json({
      ok: false,
      error: "صلاحية الإدارة المركزية مطلوبة لأخذ نسخة احتياطية.",
    });
  }

  const snapshot = {
    ok: true,
    createdAt: new Date().toISOString(),
    repoRoot,
    clientRouteReady: true,
    adminRouteReady: true,
    studioRouteReady: true,
    studioFilesApiReady: true,
  };
  const savedPath = saveAuditBackup("admin-snapshot", snapshot);

  return res.status(200).json({
    ok: true,
    saved: Boolean(savedPath),
    snapshot,
  });
});

// ============================================================================
// 7. مسارات الواجهات والملفات الثابتة ومعالجة الأخطاء والتشغيل
// ============================================================================
app.get(["/client", "/client/"], (req, res) => {
  const resolvedClient = getResolvedClientPath();
  if (resolvedClient) {
    return sendNoCacheHtmlFile(res, resolvedClient);
  }
  return res.status(404).type("text/pl
a.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(200).send(buildAdminHtml());
});

app.get("/studio", (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  const resolvedStudio = getResolvedStudioPath();
  if (resolvedStudio) {
    return res.sendFile(resolvedStudio);
  }
  return res.status(200).send(buildStudioShellHtml());
});

app.get(["/", "/onboarding", "/onboarding/*"], (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  const resolvedOnboarding = findFirstExistingFile(onboardingCandidates);
  if (resolvedOnboarding) {
    return res.sendFile(resolvedOnboarding);
  }
  return res.status(200).send(buildSanadBrandHtml());
});

if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir, { index: false }));
}

app.use((err, req, res, next) => {
  return res.status(err?.status || 500).json({
    ok: false,
    error: "تعذر إتمام الطلب بشكل آمن.",
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Sanad system server running on port ${PORT}`);
});