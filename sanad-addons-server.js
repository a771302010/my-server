const path = require('path');
const fs = require('fs');

let marketsTickerMod = null;
try {
    marketsTickerMod = require('./markets-ticker');
} catch (e) {
    marketsTickerMod = null;
}

const STATIC_ADDON_FILES = {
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
};

function sendJsonResponse(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Content-Length': Buffer.byteLength(body)
    });
    res.end(body);
}

async function handleSanadAddonsRequest(req, res, pathname) {
    if (!pathname) return false;

    if (req.method === 'GET' && pathname === '/api/markets/ticker') {
        try {
            if (marketsTickerMod && typeof marketsTickerMod.getGlobalCommoditiesTicker === 'function') {
                const data = await marketsTickerMod.getGlobalCommoditiesTicker();
                sendJsonResponse(res, 200, data);
                return true;
            }
        } catch (e) {}

        sendJsonResponse(res, 200, {
            ok: true,
            source: 'sanad-addon-fallback',
            updatedAt: new Date().toISOString(),
            items: [
                { symbol: 'OIL', nameAr: 'النفط الخام', nameEn: 'Crude Oil', price: '$74.20 / bbl', change: '+0.8%' },
                { symbol: 'GOLD', nameAr: 'الذهب', nameEn: 'Gold', price: '$2,645 / oz', change: '+0.5%' },
                { symbol: 'WHEAT', nameAr: 'القمح', nameEn: 'Wheat', price: '$562 / bu', change: '-0.3%' },
                { symbol: 'UREA', nameAr: 'اليوريا', nameEn: 'Urea', price: '$348 / ton', change: '+0.4%' },
                { symbol: 'PLASTIC', nameAr: 'البلاستيك', nameEn: 'Plastics', price: '$1,090 / ton', change: '+0.2%' }
            ]
        });
        return true;
    }

    if (req.method === 'GET' && STATIC_ADDON_FILES[pathname]) {
        const meta = STATIC_ADDON_FILES[pathname];
        const fullPath = path.join(__dirname, meta.file);
        if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile()) {
            const content = fs.readFileSync(fullPath, 'utf8');
            res.writeHead(200, {
                'Content-Type': meta.mime,
                'Cache-Control': 'no-cache, no-store, must-revalidate'
            });
            res.end(content);
            return true;
        }
    }

    return false;
}

module.exports = {
    handleSanadAddonsRequest
};
