/**
 * sanad-radio-routes.js
 * ريسيفرات (Routes) خاصة براديو سند والأذان والتحكم من السيرفر
 * تُربط بملف السيرفر الأساسي عبر handleSanadRadioApi دون التأثير على بقية المسارات أو الخدمات
 */

const MAX_RADIO_BODY_BYTES = 1024 * 1024;
const MAX_RADIO_TRACKS = 50;

const DEFAULT_RADIO_SERVER_CONFIG = Object.freeze({
    adhanAudioUrl: process.env.SANAD_ADHAN_AUDIO_URL || '/sanad-adhan.mp3',
    quranStreamUrl: process.env.SANAD_QURAN_STREAM_URL || 'https://stream.radiojar.com/0tpy1h0kxtzuv',
    tracks: [
        { id: 'promo', title: 'برومو إذاعة سند', url: process.env.SANAD_LOCAL_RADIO_URL || '/sanad-radio-promo.mp3' },
        { id: 'seg2', title: 'المقطع الثاني -- إذاعة سند', url: '/sanad-seg-2.mp3' }
    ]
});

function cloneDefaultConfig() {
    return {
        adhanAudioUrl: DEFAULT_RADIO_SERVER_CONFIG.adhanAudioUrl,
        quranStreamUrl: DEFAULT_RADIO_SERVER_CONFIG.quranStreamUrl,
        tracks: DEFAULT_RADIO_SERVER_CONFIG.tracks.map(t => ({ ...t }))
    };
}

function isSafeMediaUrl(rawUrl) {
    const val = String(rawUrl || '').trim();
    if (!val) return false;
    if (val.startsWith('/') && !val.startsWith('//')) return true;
    try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch (_) {
        return false;
    }
}

function sanitizeTracks(rawTracks) {
    if (!Array.isArray(rawTracks)) return null;
    const cleaned = [];
    for (let i = 0; i < rawTracks.length && cleaned.length < MAX_RADIO_TRACKS; i++) {
        const item = rawTracks[i];
        if (!item || typeof item !== 'object') continue;
        const url = String(item.url || '').trim();
        if (!isSafeMediaUrl(url)) continue;
        const id = String(item.id || `track-${cleaned.length + 1}`).trim().slice(0, 64);
        const title = String(item.title || `مقطع ${cleaned.length + 1}`).trim().slice(0, 140);
        cleaned.push({ id, title, url });
    }
    return cleaned;
}

const radioRuntimeStore = {
    config: cloneDefaultConfig(),
    lastClientState: null,
    updatedAt: null
};

function readJsonBody(req, maxBytes = MAX_RADIO_BODY_BYTES) {
    return new Promise((resolve, reject) => {
        let raw = '';
        let totalBytes = 0;
        let settled = false;

        const fail = err => {
            if (settled) return;
            settled = true;
            reject(err);
        };

        req.on('data', chunk => {
            if (settled) return;
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
            totalBytes += buf.length;
            if (totalBytes > maxBytes) {
                fail(new Error('PAYLOAD_TOO_LARGE'));
                try { req.destroy(); } catch (_) {}
                return;
            }
            raw += buf.toString('utf8');
        });

        req.on('end', () => {
            if (settled) return;
            settled = true;
            if (!raw.trim()) {
                resolve({});
                return;
            }
            try {
                resolve(JSON.parse(raw));
            } catch (err) {
                reject(err);
            }
        });

        req.on('error', err => {
            if (!settled) fail(err);
        });
    });
}

function sendJson(res, statusCode, payload) {
    if (res.headersSent || res.writableEnded) return;
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify(payload));
}

async function handleSanadRadioApi(req, res, pathname) {
    if (!pathname || !pathname.startsWith('/api/radio')) {
        return false;
    }

    if (pathname === '/api/radio/config' && req.method === 'GET') {
        sendJson(res, 200, {
            ok: true,
            config: radioRuntimeStore.config,
            updatedAt: radioRuntimeStore.updatedAt
        });
        return true;
    }

    if (pathname === '/api/radio/config' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            if (body && body.reset === true) {
                radioRuntimeStore.config = cloneDefaultConfig();
                radioRuntimeStore.updatedAt = new Date().toISOString();
                sendJson(res, 200, { ok: true, config: radioRuntimeStore.config, reset: true });
                return true;
            }

            if (typeof body.adhanAudioUrl === 'string' && body.adhanAudioUrl.trim()) {
                const url = body.adhanAudioUrl.trim();
                if (!isSafeMediaUrl(url)) {
                    sendJson(res, 400, { ok: false, error: 'Invalid adhanAudioUrl' });
                    return true;
                }
                radioRuntimeStore.config.adhanAudioUrl = url;
            }

            if (typeof body.quranStreamUrl === 'string' && body.quranStreamUrl.trim()) {
                const url = body.quranStreamUrl.trim();
                if (!isSafeMediaUrl(url)) {
                    sendJson(res, 400, { ok: false, error: 'Invalid quranStreamUrl' });
                    return true;
                }
                radioRuntimeStore.config.quranStreamUrl = url;
            }

            if (Array.isArray(body.tracks)) {
                const sanitized = sanitizeTracks(body.tracks);
                if (!sanitized || !sanitized.length) {
                    sendJson(res, 400, { ok: false, error: 'Invalid or empty tracks list' });
                    return true;
                }
                radioRuntimeStore.config.tracks = sanitized;
            }

            radioRuntimeStore.updatedAt = new Date().toISOString();
            sendJson(res, 200, { ok: true, config: radioRuntimeStore.config });
        } catch (err) {
            const status = err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
            const msg = status === 413 ? 'Payload too large' : 'Invalid JSON body';
            sendJson(res, status, { ok: false, error: msg });
        }
        return true;
    }

    if (pathname === '/api/radio/state' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const nextState = body && typeof body === 'object' && 'state' in body ? body.state : body;
            radioRuntimeStore.lastClientState = nextState ?? null;
            radioRuntimeStore.updatedAt = new Date().toISOString();
            sendJson(res, 200, { ok: true, receivedAt: radioRuntimeStore.updatedAt });
        } catch (err) {
            const status = err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
            const msg = status === 413 ? 'Payload too large' : 'Invalid JSON body';
            sendJson(res, status, { ok: false, error: msg });
        }
        return true;
    }

    if (pathname === '/api/radio/state' && req.method === 'GET') {
        sendJson(res, 200, {
            ok: true,
            state: radioRuntimeStore.lastClientState,
            updatedAt: radioRuntimeStore.updatedAt
        });
        return true;
    }

    sendJson(res, 404, { ok: false, error: 'Radio route not found' });
    return true;
}

module.exports = {
    handleSanadRadioApi,
    radioRuntimeStore
};
