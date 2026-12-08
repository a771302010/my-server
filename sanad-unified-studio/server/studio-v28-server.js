'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const WEB_DIR = path.join(__dirname, '..', 'studio-web');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendFile(res, filePath, contentType) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('الملف غير موجود');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const cleanUrl = decodeURIComponent((req.url || '/').split('?')[0]);

  if (cleanUrl === '/' || cleanUrl === '/studio-v28-index.html') {
    return sendFile(res, path.join(WEB_DIR, 'studio-v28-index.html'), MIME_TYPES['.html']);
  }

  if (cleanUrl === '/studio-v28-manifest.json') {
    return sendFile(res, path.join(WEB_DIR, 'studio-v28-manifest.json'), MIME_TYPES['.json']);
  }

  if (cleanUrl === '/studio-icons/studio-v28-icon.svg') {
    return sendFile(
      res,
      path.join(WEB_DIR, 'studio-icons', 'studio-v28-icon.svg'),
      MIME_TYPES['.svg']
    );
  }

  const relativePath = cleanUrl.replace(/^\/+/, '');
  const resolvedPath = path.resolve(WEB_DIR, relativePath);
  if (resolvedPath.startsWith(WEB_DIR) && fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()) {
    const ext = path.extname(resolvedPath).toLowerCase();
    return sendFile(res, resolvedPath, MIME_TYPES[ext] || 'application/octet-stream');
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('المسار غير موجود في استوديو V28');
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`SANAD Unified Studio V28 running on port ${PORT}`);
});
