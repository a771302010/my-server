'use strict';

const http = require('http');

let addonsMod = null;
for (const modPath of ['./sanad-addons-server', './sanad-addons']) {
    try {
        const candidate = require(modPath);
        if (candidate && typeof candidate.handleSanadAddonsRequest === 'function') {
            addonsMod = candidate;
            break;
        }
    } catch (_) {
        // المتابعة إلى المسار البديل التالي إن وجد
    }
}

if (addonsMod && typeof addonsMod.handleSanadAddonsRequest === 'function' && !http.__sanadAddonsHooked) {
    http.__sanadAddonsHooked = true;
    const origCreateServer = http.createServer.bind(http);
    http.__sanadOrigCreateServer = origCreateServer;

    http.createServer = function (requestListener) {
        const wrappedListener = async function (req, res) {
            try {
                if (req && res && !res.headersSent && !res.writableEnded) {
                    const hostHeader = (req.headers && req.headers.host) || 'localhost';
                    const reqUrl = new URL(req.url || '/', `http://${hostHeader}`);
                    const handled = await addonsMod.handleSanadAddonsRequest(req, res, reqUrl.pathname);
                    if (handled || res.headersSent || res.writableEnded) {
                        return;
                    }
                }
            } catch (_) {
                // إذا حصل خطأ في الإضافة نكمل المسار الأصلي دون أي توقف للنظام
            }

            if (typeof requestListener === 'function' && (!res || (!res.headersSent && !res.writableEnded))) {
                return requestListener(req, res);
            }
        };

        return origCreateServer(wrappedListener);
    };
}