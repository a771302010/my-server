'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const WEB_DIR = path.resolve(__dirname, '..', 'studio-web');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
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

function getSafeWebPath(urlPath) {
  const cleanUrl = decodeURIComponent((urlPath || '/').split('?')[0]);

  if (cleanUrl === '/' || cleanUrl === '/studio-v28-index.html') {
    return {
      filePath: path.join(WEB_DIR, 'studio-v28-index.html'),
      mimeType: MIME_TYPES['.html']
    };
  }

  if (cleanUrl === '/studio-v28-manifest.json') {
    return {
      filePath: path.join(WEB_DIR, 'studio-v28-manifest.json'),
      mimeType: MIME_TYPES['.json']
    };
  }

  if (cleanUrl === '/studio-icons/studio-v28-icon.svg') {
    return {
      filePath: path.join(WEB_DIR, 'studio-icons', 'studio-v28-icon.svg'),
      mimeType: MIME_TYPES['.svg']
    };
  }

  const relativePath = cleanUrl.replace(/^\/+/, '');
  const resolvedPath = path.resolve(WEB_DIR, relativePath);
  const webRootWithSep = WEB_DIR.endsWith(path.sep) ? WEB_DIR : WEB_DIR + path.sep;

  if (resolvedPath.startsWith(webRootWithSep) && fs.existsSync(resolvedPath) && fs.statSync(resolvedPath).isFile()) {
    const ext = path.extname(resolvedPath).toLowerCase();
    return {
      filePath: resolvedPath,
      mimeType: MIME_TYPES[ext] || 'application/octet-stream'
    };
  }

  return null;
}

const server = http.createServer((req, res) => {
  const target = getSafeWebPath(req.url);
  if (!target) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('المسار غير موجود');
    return;
  }
  sendFile(res, target.filePath, target.mimeType);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`SANAD Unified Studio V28 listening on port ${PORT}`);
});
