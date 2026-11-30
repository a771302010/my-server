/**
 * sanad-radio-server-patch.js
 * ربط آمن ومعزول لملف السيرفر الأساسي دون التأثير على المسارات والخدمات الأخرى
 */

let handleSanadRadioApi = null;
let radioRuntimeStore = null;

try {
    const radioRoutes = require('./sanad-radio-routes');
    if (radioRoutes && typeof radioRoutes.handleSanadRadioApi === 'function') {
        handleSanadRadioApi = radioRoutes.handleSanadRadioApi;
    }
    if (radioRoutes && radioRoutes.radioRuntimeStore) {
        radioRuntimeStore = radioRoutes.radioRuntimeStore;
    }
} catch (err) {
    console.warn(
        '[sanad-radio-server-patch] fallback active (radio routes unavailable):',
        err && err.message ? err.message : err
    );
}

function extractCleanPathname(req, explicitPathname) {
    if (typeof explicitPathname === 'string' && explicitPathname.trim()) {
        return explicitPathname.split('?')[0];
    }
    const rawUrl = req && req.url ? String(req.url) : '/';
    return rawUrl.split('?')[0] || '/';
}

async function attachSanadRadioToHttpHandler(req, res, pathname, customHandler = null) {
    const handler = typeof customHandler === 'function' ? customHandler : handleSanadRadioApi;
    if (typeof handler !== 'function') return false;
    const cleanPath = extractCleanPathname(req, pathname);
    if (!cleanPath.startsWith('/api/radio')) return false;
    return Boolean(await handler(req, res, cleanPath));
}

function attachSanadRadioToExpress(app, customHandler = null) {
    if (!app || typeof app.use !== 'function') return;
    const handler = typeof customHandler === 'function' ? customHandler : handleSanadRadioApi;
    if (typeof handler !== 'function') return;

    app.use('/api/radio', (req, res, next) => {
        const cleanPath = extractCleanPathname(req, req.originalUrl || req.url);
        const normalizedPath = cleanPath.startsWith('/api/radio')
            ? cleanPath
            : `/api/radio${cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`}`;

        Promise.resolve(handler(req, res, normalizedPath))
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
    radioRuntimeStore
};
