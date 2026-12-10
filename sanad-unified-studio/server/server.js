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
  res.setHeader("X-Robots-Tag", "noindex, nofollow");
  next();
});

app.use(express.json({ limit: "25mb" }));

const rootDir = __dirname;
const repoRoot = path.resolve(rootDir, "..", "..");
const publicDir = path.join(rootDir, "public");
const backupsDir = path.join(repoRoot, "sanad-backups");

const onboardingCandidates = [
  path.join(publicDir, "onboarding.html"),
  path.join(rootDir, "onboarding.html"),
  path.join(publicDir, "index.html"),
  path.join(rootDir, "index.html"),
];

const studioCandidates = [
  path.join(rootDir, "..", "studio-web", "studio.html"),
  path.join(rootDir, "..", "studio-web", "studio-v28-index.html"),
  path.join(repoRoot, "Sanad-studio-v27", "index.html"),
  path.join(repoRoot, "sanad-studio.html"),
];

function ensureDir(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  } catch (_) {}
}

function resolveSafeRepoPath(relPath = "") {
  const cleaned = String(relPath || "").replace(/^[/\\]+/, "");
  const resolved = path.resolve(repoRoot, cleaned);
  const rootWithSep = repoRoot.endsWith(path.sep) ? repoRoot : repoRoot + path.sep;
  if (resolved !== repoRoot && !resolved.startsWith(rootWithSep)) {
    return null;
  }
  return resolved;
}

function saveAuditBackup(tagName, dataObj) {
  try {
    ensureDir(backupsDir);
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const safeTag = String(tagName || "audit").replace(/[^a-zA-Z0-9_-]/g, "_");
    const filePath = path.join(backupsDir, `${stamp}_${safeTag}.json`);
    fs.writeFileSync(filePath, JSON.stringify(dataObj, null, 2), "utf8");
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
          return mod[exportName];
        }
        return mod;
      } catch (_) {}
    }
  }
  return null;
}

const guardCandidates = [
  path.join(repoRoot, "sanad-guard", "guard-core.js"),
  path.join(rootDir, "sanad-guard", "guard-core.js"),
];
const repoAuditCandidates = [
  path.join(repoRoot, "sanad-guard", "repo-audit.js"),
  path.join(rootDir, "sanad-guard", "repo-audit.js"),
];
const selfTestCandidates = [
  path.join(repoRoot, "sanad-guard", "self-test.js"),
  path.join(rootDir, "sanad-guard", "self-test.js"),
];

const createGuardCoreFn = loadOptionalModule(guardCandidates, "createGuardCore");
const buildRepoAuditReportFn = loadOptionalModule(repoAuditCandidates, "buildRepoAuditReport");
const runSanadSelfTestFn = loadOptionalModule(selfTestCandidates, "runSanadSelfTest");

const activeAdminPin = String(process.env.SANAD_ADMIN_PIN || "SANAD-ADMIN-0088").trim();
const sanadGuard =
  typeof createGuardCoreFn === "function"
    ? createGuardCoreFn({
        baseDir: repoRoot,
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
    const guarded = sanadGuard.authorize(req, body, ["admin"]);
    if (guarded && guarded.ok) return true;
  }
  return false;
}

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
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at 50% 15%,rgba(46,196,182,0.14),transparent 55%),radial-gradient(circle at 80% 85%,rgba(217,179,108,0.12),transparent 50%),var(--bg);color:var(--text);font-family:system-ui,-apple-system,sans-serif}
    .shell{width:100%;max-width:460px;background:linear-gradient(180deg,rgba(16,29,52,0.96),rgba(10,19,36,0.98));border:1px solid var(--border);border-radius:20px;padding:30px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.45)}
    .emblem{display:inline-flex;align-items:center;justify-content:center;width:68px;height:68px;border-radius:18px;margin-bottom:14px;border:1px solid rgba(217,179,108,0.45);background:rgba(217,179,108,0.08);color:var(--gold);font-size:30px;font-weight:800}
    .brand-title{margin:0;font-size:34px;font-weight:900;color:#f8fafc}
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
    <div class="status-pill"><span class="dot"></span><span>المنظومة نشطة وجاهزة</span></div>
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
    body{font-family:system-ui,-apple-system,sans-serif;background:#09111e;color:#eef4fb;margin:0;padding:16px}
    .box{max-width:820px;margin:0 auto;background:#101c31;border:1px solid #24385c;border-radius:16px;padding:20px}
    h1{margin:0 0 6px;font-size:22px;color:#f8fafc}
    .en{color:#d9b36c;font-size:12px;letter-spacing:2px;margin-bottom:12px}
    p{color:#a8bdd6;line-height:1.6;margin:0 0 14px;font-size:14px}
    .tabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
    .tab-btn{background:#192b47;color:#e6eef8;border:1px solid #2c4770;border-radius:8px;padding:8px 12px;cursor:pointer;font-size:13px}
    .tab-btn.active{background:#1b5c52;border-color:#2ec4b6}
    .panel{display:none;background:#0b1322;border:1px solid #1e3152;border-radius:12px;padding:14px}
    .panel.active{display:block}
    .file-list{max-height:280px;overflow-y:auto;border:1px solid #1e3152;border-radius:10px;padding:8px;margin-top:10px;background:#080e1a}
    .file-item{display:flex;justify-content:space-between;align-items:center;padding:6px 8px;border-bottom:1px solid #152238;font-size:13px}
    .file-item:last-child{border-bottom:none}
    .links{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
    a.nav{background:#1f3e5e;color:#fff;text-decoration:none;padding:8px 12px;border-radius:8px;font-size:13px}
    button.act{background:#1d6f5c;color:#fff;border:none;border-radius:8px;padding:8px 12px;cursor:pointer;font-size:13px}
    input,textarea{width:100%;box-sizing:border-box;background:#080e1a;color:#fff;border:1px solid #273e63;border-radius:8px;padding:8px;margin-bottom:8px;font-size:13px}
  </style>
</head>
<body>
  <div class="box">
    <h1>استوديو سند الموحد</h1>
    <div class="en">SANAD UNIFIED STUDIO</div>
    <p>بيئة الإنتاج والمعاينة والاختبار المعزولة لمنظومة سند.</p>
    <div class="tabs">
      <button class="tab-btn active" onclick="switchTab('filesTab', this)">الملفات والجذر</button>
      <button class="tab-btn" onclick="switchTab('geminiTab', this)">مساعد Gemini</button>
      <button class="tab-btn" onclick="closePanels()">طي / رجوع</button>
    </div>
    <div id="filesTab" class="panel active">
      <input id="dirInput" placeholder="مسار المجلد (اتركه فارغاً للجذر أو اكتب src)" />
      <button class="act" onclick="loadFiles()">عرض المحتويات</button>
      <div id="fileList" class="file-list">جاهز لعرض الملفات...</div>
    </div>
    <div id="geminiTab" class="panel">
      <textarea id="gemPrompt" rows="3" placeholder="اكتب رسالتك أو الكود لتحليله..."></textarea>
      <button class="act" onclick="askGemini()">إرسال</button>
      <div id="gemReply" class="file-list">بانتظار الإرسال...</div>
    </div>
    <div class="links">
      <a class="nav" href="/">واجهة سند (/)</a>
      <a class="nav" href="/admin">الإدارة المركزية (/admin)</a>
    </div>
  </div>
  <script>
    function switchTab(id, btn) {
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      const target = document.getElementById(id);
      if (target) target.classList.add('active');
      if (btn) btn.classList.add('active');
    }
    function closePanels() {
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    }
    async function loadFiles() {
      const box = document.getElementById('fileList');
      const p = encodeURIComponent(document.getElementById('dirInput').value.trim());
      box.textContent = 'جاري التحميل...';
      try {
        const res = await fetch('/api/studio/files?path=' + p);
        const data = await res.json();
        if (!data.ok) { box.textContent = data.error || 'تعذر جلب الملفات.'; return; }
        box.innerHTML = data.items.map(it =>
          '<div class="file-item"><span>' + (it.type === 'dir' ? '[DIR] ' : '[FILE] ') + it.name + '</span><span>' + it.path + '</span></div>'
        ).join('') || 'المجلد فارغ';
      } catch (e) {
        box.textContent = 'خطأ: ' + e.message;
      }
    }
    async function askGemini() {
      const out = document.getElementById('gemReply');
      const prompt = document.getElementById('gemPrompt').value.trim();
      out.textContent = 'جاري الإرسال...';
      try {
        const res = await fetch('/api/studio/gemini', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ prompt })
        });
        const data = await res.json();
        out.textContent = data.ok ? (data.reply || 'تم الاستلام') : (data.error || 'تعذر الاتصال');
      } catch (e) {
        out.textContent = 'خطأ: ' + e.message;
      }
    }
  </script>
</body>
</html>`;
}

app.get("/api/health", (req, res) => {
  res.status(200).json({
    ok: true,
    service: "sanad-system",
    adminRouteReady: true,
    studioRouteReady: true,
    studioFilesApiReady: true,
    geminiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
    guardLoaded: Boolean(sanadGuard),
    repoAuditLoaded: typeof buildRepoAuditReportFn === "function",
    selfTestLoaded: typeof runSanadSelfTestFn === "function",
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
    geminiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
    guardLoaded: Boolean(sanadGuard),
    repoAuditLoaded: typeof buildRepoAuditReportFn === "function",
    selfTestLoaded: typeof runSanadSelfTestFn === "function",
    timestamp: new Date().toISOString(),
  });
});

app.post("/api/studio/gemini", async (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const prompt = String(body.prompt || body.message || "").trim();
  const codeContext = typeof body.code === "string" ? body.code : "";
  const apiKey = String(body.apiKey || process.env.GEMINI_API_KEY || "").trim();

  if (!prompt && !codeContext) {
    return res.status(400).json({ ok: false, error: "يرجى إدخال رسالة أو كود للتحليل." });
  }
  if (!apiKey) {
    return res.status(400).json({
      ok: false,
      error: "مفتاح GEMINI_API_KEY غير مضبوط في متغيرات البيئة على الخادم.",
    });
  }
  if (typeof fetch !== "function") {
    return res.status(500).json({ ok: false, error: "بيئة Node لا تدعم fetch المباشر." });
  }

  const combinedText = codeContext
    ? `${prompt || "راجع هذا الكود وقدّم تحليلاً دقيقاً:"}\n\n\`\`\`\n${codeContext.slice(0, 12000)}\n\`\`\``
    : prompt;

  try {
    const modelName = String(process.env.GEMINI_MODEL || "gemini-2.5-flash").trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: combinedText }] }],
      }),
    });
    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        ok: false,
        error: (data && data.error && data.error.message) || "تعذر الاتصال بخدمة Gemini حالياً.",
      });
    }
    const textReply =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts[0] &&
      data.candidates[0].content.parts[0].text
        ? data.candidates[0].content.parts[0].text
        : "";
    return res.status(200).json({ ok: true, reply: textReply });
  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err && err.message ? err.message : "تعذر الاتصال بخدمة Gemini حالياً.",
    });
  }
});

app.get("/api/studio/files", (req, res) => {
  const relPath = String(req.query.path || "").trim();
  const targetDir = resolveSafeRepoPath(relPath);
  if (!targetDir) {
    return res.status(403).json({ ok: false, error: "مسار غير مسموح به." });
  }
  try {
    if (!fs.existsSync(targetDir)) {
      return res.status(404).json({ ok: false, error: "المسار غير موجود." });
    }
    const stat = fs.statSync(targetDir);
    if (!stat.isDirectory()) {
      return res.status(400).json({ ok: false, error: "المسار المحدد ليس مجلداً." });
    }
    const entries = fs.readdirSync(targetDir, { withFileTypes: true });
    const items = entries
      .filter((entry) => entry.name !== ".git" && entry.name !== "node_modules")
      .map((entry) => {
        const entryRel = relPath ? path.posix.join(relPath.replace(/\\/g, "/"), entry.name) : entry.name;
        return {
          name: entry.name,
          path: entryRel,
          type: entry.isDirectory() ? "dir" : "file",
        };
      })
      .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "dir" ? -1 : 1));

    return res.status(200).json({ ok: true, path: relPath, items });
  } catch (err) {
    return res.status(500).json({ ok: false, error: "تعذر قراءة محتويات المجلد." });
  }
});

app.post("/api/studio/mkdir", (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const parentRel = String(body.path || body.dirPath || "").trim();
  const folderName = String(body.name || body.folderName || "").trim();
  if (!folderName || /[\/\\]/.test(folderName)) {
    return res.status(400).json({ ok: false, error: "اسم المجلد غير صالح." });
  }
  const parentDir = resolveSafeRepoPath(parentRel);
  if (!parentDir) {
    return res.status(403).json({ ok: false, error: "مسار غير مسموح به." });
  }
  const newFolderPath = resolveSafeRepoPath(path.posix.join(parentRel || ".", folderName));
  if (!newFolderPath) {
    return res.status(403).json({ ok: false, error: "مسار المجلد غير مسموح به." });
  }
  try {
    fs.mkdirSync(newFolderPath, { recursive: true });
    return res.status(200).json({ ok: true, created: folderName });
  } catch (err) {
    return res.status(500).json({ ok: false, error: "تعذر إنشاء المجلد." });
  }
});

app.post("/api/studio/upload", (req, res) => {
  const body = req.body && typeof req.body === "object" ? req.body : {};
  const targetRelDir = String(body.path || body.dirPath || "").trim();
  const fileName = String(body.fileName || body.name || "").trim();
  const content = typeof body.content === "string" ? body.content : "";
  if (!fileName || /[\/\\]/.test(fileName)) {
    return res.status(400).json({ ok: false, error: "اسم الملف غير صالح." });
  }
  const targetDir = resolveSafeRepoPath(targetRelDir);
  if (!targetDir) {
    return res.status(403).json({ ok: false, error: "مسار غير مسموح به." });
  }
  const targetFile = resolveSafeRepoPath(path.posix.join(targetRelDir || ".", fileName));
  if (!targetFile) {
    return res.status(403).json({ ok: false, error: "مسار الملف غير مسموح به." });
  }
  try {
    ensureDir(targetDir);
    const base64Match = content.match(/^data:[^;]+;base64,(.+)$/);
    if (base64Match) {
      fs.writeFileSync(targetFile, Buffer.from(base64Match[1], "base64"));
    } else {
      fs.writeFileSync(targetFile, content, "utf8");
    }
    return res.status(200).json({ ok: true, fileName });
  } catch (err) {
    return res.status(500).json({ ok: false, error: "تعذر حفظ الملف." });
  }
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
        ? await runSanadSelfTestFn({ baseUrl: `http://127.0.0.1:${port}`, adminPin: pinToUse })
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

app.get("/admin", (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  return res.status(200).send(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>الإدارة المركزية — منظومة سند</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#0b1220;color:#e6eef8;margin:0;padding:16px}
    .card{background:#121c30;border:1px solid #243554;border-radius:14px;padding:18px;max-width:800px;margin:0 auto}
    h1{margin:0 0 8px;font-size:20px}
    p{margin:0 0 14px;color:#9fb2cc;font-size:14px;line-height:1.6}
    .signals{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:12px;font-size:12px;color:#cbd5e1}
    .sig{display:inline-flex;align-items:center;gap:6px;background:#0b1220;border:1px solid #233859;border-radius:999px;padding:5px 10px}
    .dot-on{width:8px;height:8px;border-radius:50%;background:#22c55e}
    .nav-row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px}
    .nav-btn{background:#192b47;color:#e6eef8;text-decoration:none;border:1px solid #2c4770;border-radius:8px;padding:8px 12px;font-size:13px}
    .nav-btn.render{background:#1b365d;border-color:#3869ad}
    .row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
    input{flex:1;min-width:180px;background:#0b1220;color:#fff;border:1px solid #2d4268;border-radius:8px;padding:10px}
    button{background:#1d6f5c;color:#fff;border:none;border-radius:8px;padding:10px 14px;cursor:pointer}
    button.sec{background:#214b69}
    button.warn{background:#5d471d}
    button.info{background:#342d66}
    pre{background:#090f1a;color:#8fd8c7;border:1px solid #1e2e4a;border-radius:10px;padding:12px;font-size:12px;overflow:auto;max-height:360px}
  </style>
</head>
<body>
  <div class="card">
    <h1>الإدارة المركزية — منظومة سند</h1>
    <p>تنقل سريع بين واجهات المنظومة، وأدخل رمز الإدارة لإجراء المطابقة أو الفحص أو النسخة الاحتياطية أو فحص الحالة.</p>
    <div class="signals">
      <span class="sig"><span class="dot-on"></span>واجهة سند نشطة</span>
      <span class="sig"><span class="dot-on"></span>استوديو سند نشط</span>
      <span class="sig"><span class="dot-on"></span>الإدارة المركزية نشطة</span>
    </div>
    <div class="nav-row">
      <a class="nav-btn" href="/">واجهة سند (/)</a>
      <a class="nav-btn" href="/studio">استوديو سند (/studio)</a>
      <a class="nav-btn render" href="https://dashboard.render.com" target="_blank" rel="noopener noreferrer">لوحة Render</a>
    </div>
    <div class="row">
      <input id="adminPinInput" type="password" placeholder="رمز الإدارة (مطابق لـ SANAD_ADMIN_PIN)" />
      <button class="info" onclick="fetchStatus()">حالة الخادم</button>
      <button class="sec" onclick="fetchAudit()">تقرير المطابقة</button>
      <button onclick="runSelfTest()">فحص تلقائي</button>
      <button class="warn" onclick="runBackupSnapshot()">نسخة احتياطية</button>
    </div>
    <pre id="outBox">جاهز...</pre>
  </div>
  <script>
    function getPin() {
      return document.getElementById("adminPinInput").value.trim();
    }
    async function fetchStatus() {
      const out = document.getElementById("outBox");
      out.textContent = "جاري جلب حالة الخادم...";
      try {
        const res = await fetch("/api/admin/status", {
          headers: { "x-sanad-admin-pin": getPin() }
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
      try {
        const res = await fetch("/api/admin/repo-audit", {
          headers: { "x-sanad-admin-pin": getPin() }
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
          body: JSON.stringify({ adminPin: getPin() })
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
          body: JSON.stringify({ adminPin: getPin() })
        });
        const data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (e) {
        out.textContent = "خطأ: " + e.message;
      }
    }
  </script>
</body>
</html>`);
});

app.get("/studio", (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  for (const candidate of studioCandidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return res.sendFile(candidate);
    }
  }
  return res.status(200).send(buildStudioShellHtml());
});

app.get(["/", "/onboarding", "/onboarding/*"], (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  for (const candidate of onboardingCandidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return res.sendFile(candidate);
    }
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
