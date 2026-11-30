const path = require('path');
const fs = require('fs');

let marketsTickerMod = null;
try {
    marketsTickerMod = require('./markets-ticker');
} catch (e) {
    marketsTickerMod = null;
}

const STATIC_ADDON_FILES = Object.freeze({
    '/groups-market-ticker.js': {
        file: 'groups-market-ticker.js',
        mime: 'application/javascript; charset=utf-8'
    },
    '/sanad-lang-full.js': {
        file: 'sanad-lang-full.js',
        mime: 'application/javascript; charset=utf-8'
    },
    '/sanad-bootstrap-addons.js': {
        file: 'sanad-bootstrap-addons.js',
        mime: 'application/javascript; charset=utf-8'
    }
});

const FALLBACK_MARKET_ITEMS = Object.freeze([
    { symbol: 'OIL', nameAr: 'النفط الخام', nameEn: 'Crude Oil', price: '$74.20 / bbl', change: '+0.8%' },
    { symbol: 'GOLD', nameAr: 'الذهب', nameEn: 'Gold', price: '$2,645 / oz', change: '+0.5%' },
    { symbol: 'WHEAT', nameAr: 'القمح', nameEn: 'Wheat', price: '$562 / bu', change: '-0.3%' },
    { symbol: 'UREA', nameAr: 'اليوريا', nameEn: 'Urea', price: '$348 / ton', change: '+0.4%' },
    { symbol: 'PLASTIC', nameAr: 'البلاستيك', nameEn: 'Plastics', price: '$1,090 / ton', change: '+0.2%' }
]);

function sendJsonResponse(res, statusCode, payload) {
    if (!res || res.headersSent || res.writableEnded) return;
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Content-Length': Buffer.byteLength(body, 'utf8')
    });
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

async function handleSanadAddonsRequest(req, res, pathname) {
    if (!pathname || !req) return false;

    if (req.method === 'GET' && pathname === '/api/markets/ticker') {
        try {
            if (marketsTickerMod && typeof marketsTickerMod.getGlobalCommoditiesTicker === 'function') {
                const data = await marketsTickerMod.getGlobalCommoditiesTicker();
                sendJsonResponse(res, 200, data);
                return true;
            }
        } catch (_) {}

        sendJsonResponse(res, 200, {
            ok: true,
            source: 'sanad-addon-fallback',
            updatedAt: new Date().toISOString(),
            items: FALLBACK_MARKET_ITEMS.map((item) => Object.assign({}, item))
        });
        return true;
    }

    if (req.method === 'GET' && Object.prototype.hasOwnProperty.call(STATIC_ADDON_FILES, pathname)) {
        const meta = STATIC_ADDON_FILES[pathname];
        const fullPath = resolveSafeAddonPath(meta.file);
        if (!fullPath) return false;

        try {
            const stat = await fs.promises.stat(fullPath);
            if (!stat.isFile()) return false;
            const content = await fs.promises.readFile(fullPath, 'utf8');
            if (!res.headersSent && !res.writableEnded) {
                res.writeHead(200, {
                    'Content-Type': meta.mime,
                    'Cache-Control': 'no-cache, no-store, must-revalidate',
                    'Content-Length': Buffer.byteLength(content, 'utf8')
                });
                res.end(content);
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
