'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  if (urlPath === '/manifest.json') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      name: "SANAD Studio | منظومة سند",
      short_name: "SANAD",
      start_url: "/",
      display: "standalone",
      background_color: "#07111e",
      theme_color: "#07111e",
      icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }]
    }));
    return;
  }

  if (urlPath === '/icon.svg') {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
    res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#07111e"/><circle cx="64" cy="64" r="44" fill="none" stroke="#22d3ee" stroke-width="5"/><text x="64" y="79" text-anchor="middle" fill="#ffffff" font-size="44" font-weight="800" font-family="Arial, sans-serif">س</text></svg>`);
    return;
  }

  const indexFile = path.join(PUBLIC_DIR, 'index.html');
  if (fs.existsSync(indexFile)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(fs.readFileSync(indexFile));
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>منظومة سند</title><link rel="manifest" href="/manifest.json"><link rel="icon" href="/icon.svg"></head><body style="background:#07111e;color:#fff;font-family:Arial,sans-serif;text-align:center;padding:50px"><h1>منظومة سند</h1><p>تم تشغيل البداية بنجاح — أضف الصفحة إلى الشاشة الرئيسية لتنزيل الأيقونة.</p></body></html>`);
});

server.listen(PORT, '0.0.0.0', () => console.log('Running on ' + PORT));
