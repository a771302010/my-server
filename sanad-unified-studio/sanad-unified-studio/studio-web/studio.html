const path = require("path");
const fs = require("fs");
const express = require("express");

const app = express();
const PORT = process.env.PORT || 3000;

// قراءة JSON في الطلبات القادمة
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true }));

// تحديد مسار مجلد الاستوديو وملف studio.html بدقة على Linux / Render
const studioDir = path.resolve(process.cwd(), "studio");
const studioHtmlPath = path.join(studioDir, "studio.html");

// دالة مساعدة لإرسال صفحة الاستوديو بأمان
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

// خدمة الملفات الثابتة داخل مجلد studio (مثل CSS و JS والصور)
app.use("/studio", express.static(studioDir));

// مسارات الاستوديو المباشرة
app.get(["/studio", "/studio/studio.html"], sendStudioHtml);

// المسارات الأساسية للسيرفر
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

app.post("/api/gemini/chat", async (req, res) => {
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

// معالج المسارات غير الموجودة (يجب أن يبقى في النهاية بعد كل المسارات)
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

// بدء تشغيل السيرفر
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Studio path: ${studioHtmlPath}`);
});
