/**
 * sanad-radio-server-patch.js
 * ربط آمن ومعزول لملف السيرفر الأساسي دون التأثير على المسارات والخدمات الأخرى
 */
'use strict';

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

function setRadioHandler(fn, nextStore = null) {
    if (typeof fn === 'function') {
        activeHandler = fn;
        loadErrorMessage = null;
    }
    if (nextStore && typeof nextStore === 'object') {
        radioRuntimeStore = nextStore;
    }
}

function isRadioReady() {
    return typeof activeHandler === 'function';
}

function getRadioPatchInfo() {
    return {
        ready: isRadioReady(),
        hasRuntimeStore: Boolean(radioRuntimeStore),
        fallbackError: loadErrorMessage
    };
}

async function attachSanadRadioToHttpHandler(req, res, pathname, customHandler = null) {
    const handler = resolveHandler(customHandler);
    if (typeof handler !== 'function') return false;

    const cleanPath = extractCleanPathname(req, pathname);
    if (!isRadioApiPath(cleanPath)) return false;

    try {
        return Boolean(await handler(req, res, cleanPath));
    } catch (err) {
        console.error(
            '[sanad-radio-server-patch] HTTP handler error:',
            err && err.message ? err.message : err
        );
        if (res && !res.headersSent && !res.writableEnded) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: false, error: 'RADIO_ROUTE_INTERNAL_ERROR' }));
            return true;
        }
        return false;
    }
}

function attachSanadRadioToExpress(app, customHandler = null) {
    if (!app || typeof app.use !== 'function') return;
    const handler = resolveHandler(customHandler);
    if (typeof handler !== 'function') return;

    app.use('/api/radio', (req, res, next) => {
        const cleanPath = extractCleanPathname(req, req.originalUrl || req.url);
        const normalizedPath = isRadioApiPath(cleanPath)
            ? cleanPath
            : normalizePathname(`/api/radio${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}`);

        Promise.resolve()
            .then(() => handler(req, res, normalizedPath))
            .then((handled) => {
                if (handled || res.headersSent || res.writableEnded) return;
                next();
            })
            .catch((err) => {
                if (!res.headersSent && !res.writableEnded) {
                    next(err);
                }
            });
    });
}

module.exports = {
    attachSanadRadioToHttpHandler,
    attachSanadRadioToExpress,
    extractCleanPathname,
    setRadioHandler,
    isRadioReady,
    getRadioPatchInfo,
    radioRuntimeStore
};