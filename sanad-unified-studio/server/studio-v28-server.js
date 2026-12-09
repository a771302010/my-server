const path = require("path");
const fs = require("fs");
const express = require("express");

const app = express();
const PORT = process.env.PORT || 3000;

// إعدادات قراءة البيانات
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// المسار الحقيقي لملف studio.html ومجلد الاستوديو
const studioHtmlPath = path.resolve(
  process.cwd(),
  "sanad-unified-studio",
  "sanad-unified-studio",
  "studio-web",
  "studio.html"
);
const studioWebDir = path.dirname(studioHtmlPath);

// دالة إرسال صفحة الاستوديو
function sendStudioHtml(req, res) {
  if (!fs.existsSync(studioHtmlPath)) {
    return res.status(404).json({
      ok: false,
      error: "ملف studio.html غير موجود على السيرفر.",
      expectedPath: studioHtmlPath,
    });
  }

  return res.sendFile(studioHtmlPath, (err) => {
    if (err && !res.headersSent) {
      res.status(500).json({
        ok: false,
        error: "تعذر إرسال صفحة الاستوديو.",
      });
    }
  });
}

// خدمة الملفات الثابتة ومسارات الاستوديو
app.use("/studio", express.static(studioWebDir));
app.get(["/studio", "/studio/studio.html"], sendStudioHtml);

// المسارات الأساسية
app.get("/", (req, res) => {
  res.json({
    ok: true,
    service: "sanad-studio-server",
    studioUrl: "/studio/studio.html",
  });
});

app.get("/admin", (req, res) => {
  res.json({
    ok: true,
    route: "/admin",
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    status: "healthy",
    uptime: process.uptime(),
  });
});

app.post("/api/gemini/chat", (req, res) => {
  const { message } = req.body || {};

  if (!message || typeof message !== "string") {
    return res.status(400).json({
      ok: false,
      error: "حقل message مطلوب.",
    });
  }

  return res.json({
    ok: true,
    reply: `تم استلام الرسالة: ${message}`,
  });
});

// معالج المسارات غير الموجودة (يبقى في النهاية)
app.use((req, res) => {
  res.status(404).json({
    ok: false,
    error: "المسار المطلوب غير متوفر على السيرفر.",
    availableRoutes: [
      "/",
      "/admin",
      "/api/health",
      "/api/gemini/chat",
      "/studio",
      "/studio/studio.html",
    ],
  });
});

// تشغيل السيرفر
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Studio HTML path: ${studioHtmlPath}`);
});
