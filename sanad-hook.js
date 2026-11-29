const http = require('http');

let addonsMod = null;
try {
    addonsMod = require('./sanad-addons-server');
} catch (e) {
    addonsMod = null;
}

if (addonsMod && typeof addonsMod.handleSanadAddonsRequest === 'function' && !http.__sanadAddonsHooked) {
    http.__sanadAddonsHooked = true;
    const origCreateServer = http.createServer.bind(http);

    http.createServer = function (requestListener) {
        const wrappedListener = async function (req, res) {
            try {
                const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
                const handled = await addonsMod.handleSanadAddonsRequest(req, res, reqUrl.pathname);
                if (handled) return;
            } catch (e) {
                // إذا حصل خطأ في الإضافة نكمل المسار الأصلي دون أي توقف للنظام
            }

            if (typeof requestListener === 'function') {
                return requestListener(req, res);
            }
        };

        return origCreateServer(wrappedListener);
    };
}
