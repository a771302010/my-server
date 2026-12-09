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

// Block all Studio routes and assets on the client service so clients never see Sanad Unified Studio.
const blockedStudioPaths = [
  "/studio",
  "/studio/studio.html",
  "/studio.html",
  "/sanad-unified-studio",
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
const publicDir = path.join(rootDir, "public");
const onboardingCandidates = [
  path.join(publicDir, "onboarding.html"),
  path.join(rootDir, "onboarding.html"),
  path.join(publicDir, "index.html"),
  path.join(rootDir, "index.html"),
];

if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir, { index: false }));
}

app.get("/api/health", (req, res) => {
  res.status(200).json({
    ok: true,
    service: "sanad-client",
    timestamp: new Date().toISOString(),
  });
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
