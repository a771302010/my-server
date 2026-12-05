'use strict';

const path = require('path');
const fs = require('fs');

let marketsTickerMod = null;
try {
    marketsTickerMod = require('./markets-ticker');
} catch (_) {
    marketsTickerMod = null;
}

const STATIC_ADDON_FILES = Object.freeze({
    '/groups-market-ticker.js': Object.freeze({
        file: 'groups-market-ticker.js',
        mime: 'application/javascript; charset=utf-8'
    }),
    '/sanad-lang-full.js': Object.freeze({
        file: 'sanad-lang-full.js',
        mime: 'application/javascript; charset=utf-8'
    }),
    '/sanad-bootstrap-addons.js': Object.freeze({
        file: 'sanad-bootstrap-addons.js',
        mime: 'application/javascript; charset=utf-8'
    }),
    '/global-services-ui.js': Object.freeze({
        file: 'global-services-ui.js',
        mime: 'application/javascript; charset=utf-8'
    }),
    '/sanad-audio-media.js': Object.freeze({
        file: 'sanad-audio-media.js',
        mime: 'application/javascript; charset=utf-8'
    }),
    '/sanad-sync.js': Object.freeze({
        file: 'sanad-sync.js',
        mime: 'application/javascript; charset=utf-8'
    }),
    '/manifest.json': Object.freeze({
        file: 'manifest.json',
        mime: 'application/manifest+json; charset=utf-8'
    })
});

const FALLBACK_MARKET_ITEMS = Object.freeze([
    Object.freeze({ symbol: 'OIL', nameAr: 'النفط الخام', nameEn: 'Crude Oil', price: '$74.20 / bbl', change: '+0.8%' }),
    Object.freeze({ symbol: 'GOLD', nameAr: 'الذهب', nameEn: 'Gold', price: '$2,645 / oz', change: '+0.5%' }),
    Object.freeze({ symbol: 'SILVER', nameAr: 'الفضة', nameEn: 'Silver', price: '$31.15 / oz', change: '+0.4%' }),
    Object.freeze({ symbol: 'NATGAS', nameAr: 'الغاز الطبيعي', nameEn: 'Natural Gas', price: '$3.12 / MMBtu', change: '+0.6%' }),
    Object.freeze({ symbol: 'WHEAT', nameAr: 'القمح', nameEn: 'Wheat', price: '$562 / bu', change: '-0.3%' }),
    Object.freeze({ symbol: 'UREA', nameAr: 'اليوريا', nameEn: 'Urea', price: '$348 / ton', change: '+0.4%' }),
    Object.freeze({ symbol: 'PLASTIC', nameAr: 'البلاستيك', nameEn: 'Plastics', price: '$1,090 / ton', change: '+0.2%' }),
    Object.freeze({ symbol: 'BTC', nameAr: 'بيتكوين', nameEn: 'Bitcoin', price: '$96,400', change: '+1.1%' })
]);

const STATIC_CACHE_TTL_MS = 30 * 1000;
const staticFileCache = new Map();

function normalizeRoutePath(rawPathname, reqUrl) {
    let target = typeof rawPathname === 'string' && rawPathname.trim()
        ? rawPathname.trim()
        : String(reqUrl || '/').split('?')[0];
    if (!target.startsWith('/')) {
        target = `/${target}`;
    }
    return target.replace(/\/+$/, '') || '/';
}

function parseLimitQuery(reqUrl) {
    try {
        const raw = String(reqUrl || '');
        const qIndex = raw.indexOf('?');
        if (qIndex === -1) return null;
        const params = new URLSearchParams(raw.slice(qIndex + 1));
        const parsed = Number(params.get('limit'));
        if (!Number.isFinite(parsed) || parsed <= 0) return null;
        return Math.min(50, Math.floor(parsed));
    } catch (_) {
        return null;
    }
}

function sendJsonResponse(res, statusCode, payload, headOnly = false) {
    if (!res || res.headersSent || res.writableEnded) return;
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Content-Length': Buffer.byteLength(body, 'utf8')
    });
    if (headOnly) {
        res.end();
        return;
    }
    res.end(body);
}

function resolveSafeAddonPath(fileName) {
    const baseDir = path.resolve(__dirname);
    const resolved = path.resolve(baseDir, fileName);
    if (!resolved.startsWith(baseDir + path.sep)) {
        return null;
    }
    return resolved;
}

async function readStaticAddonCached(fullPath) {
    const now = Date.now();
    const cached = staticFileCache.get(fullPath);
    if (cached && now - cached.loadedAt < STATIC_CACHE_TTL_MS) {
        return cached;
    }

    const stat = await fs.promises.stat(fullPath);
    if (!stat.isFile()) return null;

    const content = await fs.promises.readFile(fullPath, 'utf8');
    const entry = {
        content,
        byteLength: Buffer.byteLength(content, 'utf8'),
        loadedAt: now
    };
    staticFileCache.set(fullPath, entry);
    return entry;
}

async function handleSanadAddonsRequest(req, res, pathname) {
    if (!req || !res) return false;
    const method = String(req.method || 'GET').toUpperCase();
    const isHead = method === 'HEAD';
    if (method !== 'GET' && !isHead) return false;

    const cleanPath = normalizeRoutePath(pathname, req.url);

    if (cleanPath === '/api/markets/ticker') {
        const limit = parseLimitQuery(req.url);
        try {
            if (marketsTickerMod && typeof marketsTickerMod.getGlobalCommoditiesTicker === 'function') {
                const data = await marketsTickerMod.getGlobalCommoditiesTicker();
                if (data && typeof data === 'object') {
                    const out = Object.assign({}, data);
                    if (limit && Array.isArray(out.items)) {
                        out.items = out.items.slice(0, limit);
                    }
                    sendJsonResponse(res, 200, out, isHead);
                    return true;
                }
            }
        } catch (_) {}

        const items = FALLBACK_MARKET_ITEMS.slice(0, limit || FALLBACK_MARKET_ITEMS.length).map((item) =>
            Object.assign({}, item)
        );
        sendJsonResponse(res, 200, {
            ok: true,
            source: 'sanad-addon-fallback',
            updatedAt: new Date().toISOString(),
            items
        }, isHead);
        return true;
    }

    if (Object.prototype.hasOwnProperty.call(STATIC_ADDON_FILES, cleanPath)) {
        const meta = STATIC_ADDON_FILES[cleanPath];
        const fullPath = resolveSafeAddonPath(meta.file);
        if (!fullPath) return false;

        try {
            const entry = await readStaticAddonCached(fullPath);
            if (!entry) return false;
            if (!res.headersSent && !res.writableEnded) {
                res.writeHead(200, {
                    'Content-Type': meta.mime,
                    'Cache-Control': 'no-cache, no-store, must-revalidate',
                    'Content-Length': entry.byteLength
                });
                if (isHead) {
                    res.end();
                } else {
                    res.end(entry.content);
                }
            }
            return true;
        } catch (_) {
            return false;
        }
    }

    return false;
}

module.exports = {
    handleSanadAddonsRequest
};