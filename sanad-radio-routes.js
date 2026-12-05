/**
 * sanad-radio-routes.js (v19.9.0)
 * ريسيفرات (Routes) خاصة براديو سند والأذان والتحكم من السيرفر
 * تُربط بملف السيرفر الأساسي عبر handleSanadRadioApi دون التأثير على بقية المسارات أو الخدمات
 */
'use strict';

const RADIO_ROUTES_VERSION = '19.9.0';
const MAX_RADIO_BODY_BYTES = 1024 * 1024;
const MAX_RADIO_TRACKS = 50;

const DEFAULT_RADIO_SERVER_CONFIG = Object.freeze({
    adhanAudioUrl: process.env.SANAD_ADHAN_AUDIO_URL || '/sanad-adhan.mp3',
    quranStreamUrl: process.env.SANAD_QURAN_STREAM_URL || 'https://stream.radiojar.com/0tpy1h0kxtzuv',
    tracks: [
        {
            id: 'track-01',
            title: 'المقطع 01 -- افتتاحية وبرومو إذاعة سند',
            url: process.env.SANAD_LOCAL_RADIO_URL || '/radio/track-01.mp3',
            fallbackUrl: '/sanad-radio-promo.mp3'
        },
        {
            id: 'track-02',
            title: 'المقطع 02 -- إذاعة سند',
            url: '/radio/track-02.mp3',
            fallbackUrl: '/sanad-seg-2.mp3'
        },
        {
            id: 'track-03',
            title: 'المقطع 03 -- إذاعة سند',
            url: '/radio/track-03.mp3',
            fallbackUrl: '/sanad-seg-3.m4a'
        },
        {
            id: 'track-04',
            title: 'المقطع 04 -- فقرة صوتية إذاعة سند AI',
            url: '/radio/track-04.mp3'
        }
    ]
});

function cloneDefaultConfig() {
    return {
        adhanAudioUrl: DEFAULT_RADIO_SERVER_CONFIG.adhanAudioUrl,
        quranStreamUrl: DEFAULT_RADIO_SERVER_CONFIG.quranStreamUrl,
        tracks: DEFAULT_RADIO_SERVER_CONFIG.tracks.map((t) => ({ ...t }))
    };
}

function isSafeMediaUrl(rawUrl) {
    const val = String(rawUrl || '').trim();
    if (!val || val.length > 512) return false;
    if (val.startsWith('/') && !val.startsWith('//') && !val.includes('..')) return true;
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
        const entry = { id, title, url };
        const fallback = String(item.fallbackUrl || '').trim();
        if (fallback && isSafeMediaUrl(fallback)) {
            entry.fallbackUrl = fallback;
        }
        cleaned.push(entry);
    }
    return cleaned;
}

function sanitizeClientState(rawState) {
    if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) {
        return null;
    }
    const lat = Number(rawState.latitude);
    const lon = Number(rawState.longitude);
    const trackIdx = Number(rawState.currentTrackIndex);
    const marketNote =
        typeof rawState.marketNote === 'string' ? rawState.marketNote.trim().slice(0, 240) : '';

    return {
        playing: Boolean(rawState.playing),
        mode: String(rawState.mode || 'idle').trim().slice(0, 32),
        stationId: String(rawState.stationId || 'sanad_main').trim().slice(0, 64),
        currentTrackIndex: Number.isFinite(trackIdx) && trackIdx >= 0 ? Math.trunc(trackIdx) : 0,
        cityLabel: String(rawState.cityLabel || '').trim().slice(0, 120),
        latitude: Number.isFinite(lat) && lat >= -90 && lat <= 90 ? lat : null,
        longitude: Number.isFinite(lon) && lon >= -180 && lon <= 180 ? lon : null,
        timezone: String(rawState.timezone || 'Asia/Aden').trim().slice(0, 64),
        autoAdhanEnabled: rawState.autoAdhanEnabled !== false,
        marketNote
    };
}

const radioRuntimeStore = {
    version: RADIO_ROUTES_VERSION,
    config: cloneDefaultConfig(),
    lastClientState: null,
    lastEvent: null,
    configUpdatedAt: null,
    stateUpdatedAt: null,
    updatedAt: null
};

function touchStore(kind) {
    const nowIso = new Date().toISOString();
    radioRuntimeStore.updatedAt = nowIso;
    if (kind === 'config') {
        radioRuntimeStore.configUpdatedAt = nowIso;
    } else if (kind === 'state') {
        radioRuntimeStore.stateUpdatedAt = nowIso;
    }
    return nowIso;
}

function readJsonBody(req, maxBytes = MAX_RADIO_BODY_BYTES) {
    if (req && req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
        return Promise.resolve(req.body);
    }
    if (req && typeof req.body === 'string') {
        if (!req.body.trim()) return Promise.resolve({});
        if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
            return Promise.reject(new Error('PAYLOAD_TOO_LARGE'));
        }
        return Promise.resolve(JSON.parse(req.body));
    }

    return new Promise((resolve, reject) => {
        let raw = '';
        let totalBytes = 0;
        let settled = false;

        const fail = (err) => {
            if (settled) return;
            settled = true;
            reject(err);
        };

        req.on('data', (chunk) => {
            if (settled) return;
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
            totalBytes += buf.length;
            if (totalBytes > maxBytes) {
                fail(new Error('PAYLOAD_TOO_LARGE'));
                try {
                    req.destroy();
                } catch (_) {}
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

        req.on('error', (err) => {
            if (!settled) fail(err);
        });
    });
}

function sendJson(res, statusCode, payload, isHead = false) {
    if (!res || res.headersSent || res.writableEnded || res.finished) return;
    const bodyStr = isHead ? '' : JSON.stringify(payload);
    const headers = {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
    };
    if (!isHead) {
        headers['Content-Length'] = Buffer.byteLength(bodyStr, 'utf8');
    }
    res.writeHead(statusCode, headers);
    res.end(isHead ? undefined : bodyStr);
}

async function handleSanadRadioApi(req, res, pathname) {
    const cleanPath = String(pathname || '').split('?')[0];
    if (!cleanPath || !cleanPath.startsWith('/api/radio')) {
        return false;
    }

    const method = String(req && req.method ? req.method : 'GET').toUpperCase();
    const isHead = method === 'HEAD';
    const effectiveMethod = isHead ? 'GET' : method;

    if (method === 'OPTIONS') {
        if (res && !res.headersSent && !res.writableEnded && !res.finished) {
            res.writeHead(204, {
                'Allow': 'GET, HEAD, POST, OPTIONS',
                'Cache-Control': 'no-store'
            });
            res.end();
        }
        return true;
    }

    if (cleanPath === '/api/radio/status') {
        if (effectiveMethod === 'GET') {
            sendJson(
                res,
                200,
                {
                    ok: true,
                    version: RADIO_ROUTES_VERSION,
                    tracksCount: Array.isArray(radioRuntimeStore.config.tracks)
                        ? radioRuntimeStore.config.tracks.length
                        : 0,
                    hasClientState: Boolean(radioRuntimeStore.lastClientState),
                    lastEvent: radioRuntimeStore.lastEvent,
                    updatedAt: radioRuntimeStore.updatedAt
                },
                isHead
            );
            return true;
        }
        sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        return true;
    }

    if (cleanPath === '/api/radio/config') {
        if (effectiveMethod === 'GET') {
            sendJson(
                res,
                200,
                {
                    ok: true,
                    version: RADIO_ROUTES_VERSION,
                    config: radioRuntimeStore.config,
                    updatedAt: radioRuntimeStore.configUpdatedAt || radioRuntimeStore.updatedAt
                },
                isHead
            );
            return true;
        }

        if (effectiveMethod === 'POST') {
            try {
                const body = await readJsonBody(req);
                if (!body || typeof body !== 'object' || Array.isArray(body)) {
                    sendJson(res, 400, { ok: false, error: 'Invalid JSON object body' });
                    return true;
                }

                if (body.reset === true) {
                    radioRuntimeStore.config = cloneDefaultConfig();
                    touchStore('config');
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

                touchStore('config');
                sendJson(res, 200, { ok: true, config: radioRuntimeStore.config });
            } catch (err) {
                const status = err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
                const msg = status === 413 ? 'Payload too large' : 'Invalid JSON body';
                sendJson(res, status, { ok: false, error: msg });
            }
            return true;
        }

        sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        return true;
    }

    if (cleanPath === '/api/radio/state') {
        if (effectiveMethod === 'GET') {
            sendJson(
                res,
                200,
                {
                    ok: true,
                    version: RADIO_ROUTES_VERSION,
                    state: radioRuntimeStore.lastClientState,
                    lastEvent: radioRuntimeStore.lastEvent,
                    updatedAt: radioRuntimeStore.stateUpdatedAt || radioRuntimeStore.updatedAt
                },
                isHead
            );
            return true;
        }

        if (effectiveMethod === 'POST') {
            try {
                const body = await readJsonBody(req);
                if (!body || typeof body !== 'object' || Array.isArray(body)) {
                    sendJson(res, 400, { ok: false, error: 'Invalid JSON object body' });
                    return true;
                }
                const rawState = 'state' in body ? body.state : body;
                const prevState = radioRuntimeStore.lastClientState || {};
                const nextState = sanitizeClientState(rawState);
                if (nextState && !nextState.marketNote && prevState.marketNote) {
                    nextState.marketNote = prevState.marketNote;
                }
                if (typeof body.marketNote === 'string' && nextState) {
                    nextState.marketNote = body.marketNote.trim().slice(0, 240);
                }

                radioRuntimeStore.lastClientState = nextState;
                radioRuntimeStore.lastEvent =
                    typeof body.event === 'string' && body.event.trim()
                        ? body.event.trim().slice(0, 64)
                        : 'state_update';
                const receivedAt = touchStore('state');
                sendJson(res, 200, { ok: true, receivedAt });
            } catch (err) {
                const status = err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
                const msg = status === 413 ? 'Payload too large' : 'Invalid JSON body';
                sendJson(res, status, { ok: false, error: msg });
            }
            return true;
        }

        sendJson(res, 405, { ok: false, error: 'Method not allowed' });
        return true;
    }

    sendJson(res, 404, { ok: false, error: 'Radio route not found' }, isHead);
    return true;
}

module.exports = {
    handleSanadRadioApi,
    radioRuntimeStore
};