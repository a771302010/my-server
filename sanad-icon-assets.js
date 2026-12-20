'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ICON_BG_HEX = '#0b1b26';
const ICON_ACCENT_HEX = '#e8c482';
const ICON_SUB_HEX = '#071118';
const CACHE_TTL_MS = 10 * 1000;

let cachedOfficialIcon = null;
let cachedOfficialExpiresAt = 0;

function getMimeTypeByExt(filePath) {
    const ext = path.extname(String(filePath || '')).toLowerCase();
    if (ext === '.png') return 'image/png';
    if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
    if (ext === '.webp') return 'image/webp';
    if (ext === '.svg') return 'image/svg+xml; charset=utf-8';
    return 'application/octet-stream';
}

function buildEtag(buf, tagPrefix = 'sanad') {
    const len = Buffer.isBuffer(buf) ? buf.length : 0;
    const head = len > 0 ? buf[0] : 0;
    const tail = len > 0 ? buf[len - 1] : 0;
    return `"${tagPrefix}-${len}-${head}-${tail}"`;
}

function resolveOfficialIconSource() {
    const now = Date.now();
    if (cachedOfficialIcon && now < cachedOfficialExpiresAt) {
        return cachedOfficialIcon;
    }

    const candidates = [
        process.env.SANAD_ICON_FILE,
        path.join(__dirname, 'sanad-icon.png'),
        path.join(__dirname, 'sanad-icon.jpg'),
        path.join(__dirname, 'sanad-icon.jpeg'),
        path.join(__dirname, 'sanad-icon.webp'),
        path.join(__dirname, 'IMG_5961_2.jpeg'),
        path.join(__dirname, 'IMG_5961.jpeg')
    ].filter(Boolean);

    for (const rawCandidate of candidates) {
        const filePath = path.resolve(String(rawCandidate));
        try {
            const stat = fs.statSync(filePath);
            if (!stat.isFile() || stat.size <= 0) continue;

            const buf = fs.readFileSync(filePath);
            if (buf && buf.length > 0) {
                const mimeType = getMimeTypeByExt(filePath);
                cachedOfficialIcon = {
                    buffer: buf,
                    mimeType,
                    filePath,
                    etag: buildEtag(buf, 'official')
                };
                cachedOfficialExpiresAt = now + CACHE_TTL_MS;
                return cachedOfficialIcon;
            }
        } catch (e) {
            if (e && e.code !== 'ENOENT') {
                console.warn('[sanad-icon-assets] Failed reading candidate:', filePath, e.message);
            }
        }
    }

    cachedOfficialIcon = null;
    cachedOfficialExpiresAt = now + CACHE_TTL_MS;
    return null;
}

const crcTable = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) {
            c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        }
        t[n] = c >>> 0;
    }
    return t;
})();

function crc32Buf(buf) {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
        c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(typeStr, dataBuf) {
    const lenBuf = Buffer.alloc(4);
    lenBuf.writeUInt32BE(dataBuf.length, 0);
    const typeBuf = Buffer.from(typeStr, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32Buf(Buffer.concat([typeBuf, dataBuf])), 0);
    return Buffer.concat([lenBuf, typeBuf, dataBuf, crcBuf]);
}

function buildFallbackShieldPng(size) {
    const w = size;
    const h = size;
    const raw = Buffer.alloc((w * 4 + 1) * h);
    const cx = w * 0.5;
    const cy = h * 0.54;
    const rScale = w / 512;

    for (let y = 0; y < h; y++) {
        const rowStart = y * (w * 4 + 1);
        raw[rowStart] = 0;
        const ny = y / h;

        for (let x = 0; x < w; x++) {
            const nx = x / w;
            const gradT = Math.min(1, Math.max(0, nx * 0.35 + ny * 0.85));
            let r = Math.round(14 + gradT * 4);
            let g = Math.round(34 - gradT * 16);
            let b = Math.round(48 - gradT * 24);

            const dx = (x - cx) / rScale;
            const dy = (y - cy) / rScale;
            const dist = Math.hypot(dx, dy);

            const glow = Math.max(0, 1 - dist / 160);
            if (glow > 0) {
                r = Math.min(255, Math.round(r + glow * 85));
                g = Math.min(255, Math.round(g + glow * 64));
                b = Math.min(255, Math.round(b + glow * 28));
            }

            const shieldW = 136;
            const shieldTop = -84;
            const shieldBottom = 132;
            let maxHalfW = shieldW;
            if (dy > 15) {
                const tBottom = Math.min(1, (dy - 15) / (shieldBottom - 15));
                maxHalfW = shieldW * (1 - Math.pow(tBottom, 1.15));
            }
            if (dy >= shieldTop && dy <= shieldBottom && Math.abs(dx) <= maxHalfW) {
                const edgeDist = Math.min(maxHalfW - Math.abs(dx), dy - shieldTop, shieldBottom - dy);
                if (edgeDist < 10) {
                    r = 232; g = 196; b = 130;
                } else {
                    r = 12; g = 22; b = 30;
                }
            }

            const starVal = Math.pow(Math.max(0, 1 - Math.abs(dx) / 34), 1.6) + Math.pow(Math.max(0, 1 - Math.abs(dy) / 34), 1.6);
            if (starVal > 1.38) {
                r = 255; g = 242; b = 204;
            }

            const idx = rowStart + 1 + x * 4;
            raw[idx] = r;
            raw[idx + 1] = g;
            raw[idx + 2] = b;
            raw[idx + 3] = 255;
        }
    }

    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8;
    ihdr[9] = 6;
    const idat = zlib.deflateSync(raw, { level: 3 });
    return Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        pngChunk('IHDR', ihdr),
        pngChunk('IDAT', idat),
        pngChunk('IEND', Buffer.alloc(0))
    ]);
}

const fallback192 = buildFallbackShieldPng(192);
const fallback512 = buildFallbackShieldPng(512);
const fallback192Etag = buildEtag(fallback192, 'fallback192');
const fallback512Etag = buildEtag(fallback512, 'fallback512');

const fallbackSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="sanadBgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#112938"/>
      <stop offset="55%" stop-color="${ICON_BG_HEX}"/>
      <stop offset="100%" stop-color="${ICON_SUB_HEX}"/>
    </linearGradient>
    <linearGradient id="sanadGoldGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#f5dfad"/>
      <stop offset="50%" stop-color="${ICON_ACCENT_HEX}"/>
      <stop offset="100%" stop-color="#b8843e"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="96" fill="url(#sanadBgGrad)"/>
  <g stroke="#d4af6a" stroke-opacity="0.16" stroke-width="1.5" fill="none">
    <line x1="70" y1="110" x2="180" y2="170"/>
    <line x1="442" y1="120" x2="332" y2="180"/>
    <line x1="85" y1="390" x2="175" y2="320"/>
    <line x1="425" y1="385" x2="338" y2="320"/>
    <circle cx="70" cy="110" r="3" fill="#e8c482"/>
    <circle cx="442" cy="120" r="3" fill="#e8c482"/>
    <circle cx="85" cy="390" r="3" fill="#e8c482"/>
    <circle cx="425" cy="385" r="3" fill="#e8c482"/>
  </g>
  <g transform="translate(256, 232)">
    <path d="M -28 -124 C -10 -146 18 -146 36 -124 M -44 -106 C -16 -138 24 -138 52 -106" stroke="url(#sanadGoldGrad)" stroke-width="10" stroke-linecap="round" fill="none"/>
    <circle cx="4" cy="-94" r="9" fill="url(#sanadGoldGrad)"/>
    <text x="0" y="-42" text-anchor="middle" fill="url(#sanadGoldGrad)" font-family="'IBM Plex Sans Arabic', 'Cairo', 'Tahoma', sans-serif" font-size="88" font-weight="800">سند</text>
    <path d="M -116 -24 L 116 -24 L 116 42 C 116 102 64 142 0 166 C -64 142 -116 102 -116 42 Z" fill="#0b151d" stroke="url(#sanadGoldGrad)" stroke-width="10" stroke-linejoin="round"/>
    <path d="M 0 16 L 10 42 L 36 52 L 10 62 L 0 88 L -10 62 L -36 52 L -10 42 Z" fill="#fff2cc"/>
  </g>
  <text x="256" y="466" text-anchor="middle" letter-spacing="6" fill="url(#sanadGoldGrad)" font-family="'IBM Plex Sans Arabic', 'Cairo', 'Tahoma', sans-serif" font-size="44" font-weight="800">SANAD</text>
</svg>`;
const fallbackSvgBuf = Buffer.from(fallbackSvg, 'utf8');
const fallbackSvgEtag = buildEtag(fallbackSvgBuf, 'fallback-svg');

function clearIconAssetCache() {
    cachedOfficialIcon = null;
    cachedOfficialExpiresAt = 0;
}

function getIconAssetForRoute(routePath) {
    const official = resolveOfficialIconSource();
    if (official) {
        return {
            buffer: official.buffer,
            mimeType: official.mimeType,
            etag: official.etag
        };
    }

    const cleanRoute = String(routePath || '').split('?')[0];
    if (cleanRoute === '/icon.svg') {
        return {
            buffer: fallbackSvgBuf,
            mimeType: 'image/svg+xml; charset=utf-8',
            etag: fallbackSvgEtag
        };
    }
    if (cleanRoute === '/icon-512.png') {
        return {
            buffer: fallback512,
            mimeType: 'image/png',
            etag: fallback512Etag
        };
    }
    return {
        buffer: fallback192,
        mimeType: 'image/png',
        etag: fallback192Etag
    };
}

module.exports = {
    getIconAssetForRoute,
    clearIconAssetCache
};
