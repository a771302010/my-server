/**
 * sanad-radio-server-patch.js
 * ربط آمن ومعزول لملف السيرفر الأساسي دون التأثير على المسارات والخدمات الأخرى
 */

let handleSanadRadioApi = null;

try {
    const radioRoutes = require('./sanad-radio-routes');
    if (radioRoutes && typeof radioRoutes.handleSanadRadioApi === 'function') {
        handleSanadRadioApi = radioRoutes.handleSanadRadioApi;
    }
} catch (err) {
    console.warn('sanad-radio-routes fallback active:', err && err.message ? err.message : err);
}

async function attachSanadRadioToHttpHandler(req, res, pathname) {
    if (typeof handleSanadRadioApi !== 'function') return false;
    const cleanPath = pathname || ((req && req.url) ? String(req.url).split('?')[0] : '/');
    return Boolean(await handleSanadRadioApi(req, res, cleanPath));
}

function attachSanadRadioToExpress(app) {
    if (!app || typeof app.use !== 'function') return;
    app.use(async (req, res, next) => {
        try {
            if (typeof handleSanadRadioApi !== 'function') return next();
            const pathname = ((req && req.url) ? String(req.url).split('?')[0] : '/');
            const handled = await handleSanadRadioApi(req, res, pathname);
            if (handled || res.headersSent) return;
            next();
        } catch (err) {
            if (!res.headersSent) next(err);
        }
    });
}

module.exports = {
    attachSanadRadioToHttpHandler,
    attachSanadRadioToExpress
};
