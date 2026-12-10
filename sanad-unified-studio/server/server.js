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

app.use(express.json({ limit: "8mb" }));

// Block direct studio asset leaks while keeping /admin and admin audit/test endpoints active.
const blockedStudioPaths = [
  "/studio/studio.html",
  "/studio.html",
  "/sanad-unified-studio/studio-web/studio.html",
  "/api/studio",
];

app.use((req, res, next) => {
  const reqPath = String(req.path || "").toLowerCase();
  const isBlocked = blockedStudioPaths.some(
    (blocked) => reqPath === blocked || reqPath.startsWith(blocked + "/")
  );
  if (isBlocked) {
    return res.status(404).json({
      ok: false,
      error: "Not found",
    });
  }
  return next();
});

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

function ensureDir(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
    }
  } catch (_) {}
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
  if (sanadGuard && typeof sanadGuard.authorize === "function") {
    const guarded = sanadGuard.authorize(req, body, ["admin"]);
    if (guarded && guarded.ok) return true;
  }
  const providedPin = String(
    (body && body.adminPin) ||
      req.headers["x-sanad-admin-pin"] ||
      (req.headers.authorization || "").replace(/^Bearer\s+/i, "") ||
      ""
  ).trim();
  return Boolean(providedPin && providedPin === activeAdminPin);
}

if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir, { index: false }));
}

app.get("/api/health", (req, res) => {
  res.status(200).json({
    ok: true,
    service: "sanad-client",
    adminRouteReady: true,
    guardLoaded: Boolean(sanadGuard),
    repoAuditLoaded: typeof buildRepoAuditReportFn === "function",
    selfTestLoaded: typeof runSanadSelfTestFn === "function",
    timestamp: new Date().toISOString(),
  });
});

app.get("/api/admin/repo-audit", (req, res) => {
  if (!isAuthorizedAdmin(req)) {
    return res.status(401).json({
      ok: false,
      error: "صلاحية الإدارة مطلوبة لعرض تقرير المطابقة.",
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
      error: "صلاحية الإدارة مطلوبة لتشغيل الفحص التلقائي.",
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

app.get("/admin", (req, res) => {
  return res.status(200).type("html; charset=utf-8").send(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>إدارة منظومة سند</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#0b1220;color:#e6eef8;margin:0;padding:16px}
    .card{background:#121c30;border:1px solid #243554;border-radius:14px;padding:18px;max-width:760px;margin:0 auto}
    h1{margin:0 0 8px;font-size:20px}
    p{margin:0 0 14px;color:#9fb2cc;font-size:14px;line-height:1.6}
    .row{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px}
    input{flex:1;min-width:180px;background:#0b1220;color:#fff;border:1px solid #2d4268;border-radius:8px;padding:10px}
    button{background:#1d6f5c;color:#fff;border:none;border-radius:8px;padding:10px 14px;cursor:pointer}
    button.sec{background:#214b69}
    pre{background:#090f1a;color:#8fd8c7;border:1px solid #1e2e4a;border-radius:10px;padding:12px;font-size:12px;overflow:auto;max-height:360px}
  </style>
</head>
<body>
  <div class="card">
    <h1>لوحة إدارة سند — التحقق والمطابقة</h1>
    <p>أدخل رمز الإدارة للتجربة ثم نفّذ تقرير المطابقة أو الفحص التلقائي بعد استقرار الاستوديو.</p>
    <div class="row">
      <input id="adminPinInput" type="password" placeholder="رمز الإدارة (مثلاً sanad أثناء التجربة)" />
      <button class="sec" onclick="fetchAudit()">تقرير المطابقة</button>
      <button onclick="runSelfTest()">فحص تلقائي</button>
    </div>
    <pre id="outBox">جاهز...</pre>
  </div>
  <script>
    function getPin() {
      return document.getElementById("adminPinInput").value.trim();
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
  </script>
</body>
</html>`);
});

app.get(["/", "/onboarding", "/onboarding/*"], (req, res) => {
  for (const candidate of onboardingCandidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return res.sendFile(candidate);
    }
  }
  return res.status(200).type("text/html; charset=utf-8").send(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>سند — بوابة العملاء</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;background:#0b1220;color:#e6eef8;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px}
    .box{background:#121c30;border:1px solid #243554;border-radius:14px;padding:24px;max-width:420px;width:100%;text-align:center}
    h1{margin:0 0 10px;font-size:20px}
    p{margin:0;color:#9fb2cc;font-size:14px;line-height:1.6}
  </style>
</head>
<body>
  <div class="box">
    <h1>تطبيق سند للعملاء</h1>
    <p>بوابة العملاء جاهزة وتعمل بشكل مستقل عن الاستوديو.</p>
  </div>
</body>
</html>`);
});

app.use((err, req, res, next) => {
  return res.status(err?.status || 500).json({
    ok: false,
    error: "تعذر إتمام الطلب بشكل آمن.",
  });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Sanad client server running on port ${PORT}`);
});
