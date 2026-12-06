/**
 * sanad-radio-server-patch.js (v19.9.1)
 * ربط آمن ومعزول لملف السيرفر الأساسي دون التأثير على المسارات والخدمات الأخرى
 */
'use strict';

const PATCH_VERSION = '19.9.1';

let activeHandler = null;
let radioRuntimeStore = null;
let loadErrorMessage = null;

try {
    const radioRoutes = require('./sanad-radio-routes');
    if (radioRoutes && typeof radioRoutes.handleSanadRadioApi === 'function') {
        activeHandler = radioRoutes.handleSanadRadioApi;
    }
    if (radioRoutes && radioRoutes.radioRuntimeStore) {
        radioRuntimeStore = radioRoutes.radioRuntimeStore;
    }
} catch (err) {
    loadErrorMessage = err && err.message ? String(err.message) : String(err);
    console.warn(
        '[sanad-radio-server-patch] fallback active (radio routes unavailable):',
        loadErrorMessage
    );
}

function normalizePathname(rawPath) {
    const base = String(rawPath || '/').split('?')[0].split('#')[0].trim() || '/';
    let decoded = base;
    try {
        decoded = decodeURIComponent(base);
    } catch (_) {
        decoded = base;
    }
    const collapsed = decoded.replace(/\/{2,}/g, '/');
    if (collapsed.length > 1 && collapsed.endsWith('/')) {
        return collapsed.slice(0, -1);
    }
    return collapsed || '/';
}

function extractCleanPathname(req, explicitPathname) {
    if (typeof explicitPathname === 'string' && explicitPathname.trim()) {
        return normalizePathname(explicitPathname);
    }
    const rawUrl = req && (req.originalUrl || req.url) ? String(req.originalUrl || req.url) : '/';
    return normalizePathname(rawUrl);
}

function isRadioApiPath(cleanPath) {
    const p = normalizePathname(cleanPath);
    return p === '/api/radio' || p.startsWith('/api/radio/');
}

function resolveHandler(customHandler) {
    if (typeof customHandler === 'function') return customHandler;
    if (typeof activeHandler === 'function') return activeHandler;
    return null;
}

function canWriteResponse(res) {
    return Boolean(res && !res.headersSent && !res.writableEnded && !res.finished);
}

function writeJsonSafe(res, statusCode, payload) {
    if (!canWriteResponse(res)) return false;
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Length': Buffer.byteLength(body, 'utf8')
    });
    res.end(body);
    return true;
}

function setRadioHandler(fn, nextStore = null) {
    if (typeof fn === 'function') {
        activeHandler = fn;
        loadErrorMessage = null;
    }
    if (nextStore && typeof nextStore === 'object') {
        radioRuntimeStore = nextStore;
        exportedApi.radioRuntimeStore = nextStore;
    }
}

function getRadioRuntimeStore() {
    return radioRuntimeStore;
}

function isRadioReady() {
    return typeof activeHandler === 'function';
}

function getRadioPatchInfo() {
    return {
        version: PATCH_VERSION,
        ready: isRadioReady(),
        hasRuntimeStore: Boolean(radioRuntimeStore),
        fallbackError: loadErrorMessage
    };
}

async function attachSanadRadioToHttpHandler(req, res, pathname, customHandler = null) {
    const cleanPath = extractCleanPathname(req, pathname);
    if (!isRadioApiPath(cleanPath)) return false;

    const handler = resolveHandler(customHandler);
    if (typeof handler !== 'function') {
        const method = String((req && req.method) || 'GET').toUpperCase();
        if (method === 'GET' && (cleanPath === '/api/radio/health' || cleanPath === '/api/radio/patch-info')) {
            return writeJsonSafe(res, 200, Object.assign({ ok: true }, getRadioPatchInfo()));
        }
        return false;
    }

    try {
        const handled = Boolean(await handler(req, res, cleanPath));
        return handled || Boolean(res && (res.headersSent || res.writableEnded));
    } catch (err) {
        console.error(
            '[sanad-radio-server-patch] HTTP handler error:',
            err && err.message ? err.message : err
        );
        if (canWriteResponse(res)) {
            return writeJsonSafe(res, 500, {
                ok: false,
                error: 'RADIO_ROUTE_INTERNAL_ERROR',
                version: PATCH_VERSION
            });
        }
        return false;
    }
}

function attachSanadRadioToExpress(app, customHandler = null) {
    if (!app || typeof app.use !== 'function') return;
    const handler = resolveHandler(customHandler);
    if (typeof handler !== 'function') return;

    app.use('/api/radio', (req, res, next) => {
        let settled = false;
        const doneNext = (err) => {
            if (settled) return;
            settled = true;
            if (canWriteResponse(res)) {
                next(err);
            }
        };

        const rawPath = req && req.originalUrl ? req.originalUrl : req && req.url ? req.url : '/';
        const cleanPath = normalizePathname(rawPath);
        const normalizedPath = isRadioApiPath(cleanPath)
            ? cleanPath
            : normalizePathname(`/api/radio${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}`);

        Promise.resolve()
            .then(() => handler(req, res, normalizedPath))
            .then((handled) => {
                if (settled) return;
                if (handled || (res && (res.headersSent || res.writableEnded))) {
                    settled = true;
                    return;
                }
                doneNext();
            })
            .catch((err) => {
                doneNext(err);
            });
    });
}

const exportedApi = {
    version: PATCH_VERSION,
    attachSanadRadioToHttpHandler,
    attachSanadRadioToExpress,
    extractCleanPathname,
    setRadioHandler,
    getRadioRuntimeStore,
    isRadioReady,
    getRadioPatchInfo,
    radioRuntimeStore
};

module.exports = exportedApi;