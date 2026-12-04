(function () {
    'use strict';

    const ADDON_SCRIPTS = Object.freeze([
        '/groups-market-ticker.js',
        '/sanad-lang-full.js'
    ]);

    function isSafeLocalScriptSrc(src) {
        const clean = String(src || '').trim();
        if (!clean || clean.length > 260) return false;
        if (/^(javascript|data|vbscript):/i.test(clean)) return false;
        if (/^https?:\/\//i.test(clean) || clean.startsWith('//')) return false;
        return clean.startsWith('/') || clean.startsWith('./');
    }

    function escapeAttrSelector(value) {
        if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
            return CSS.escape(value);
        }
        return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    }

    function loadScriptOnce(src) {
        if (!src || typeof document === 'undefined') return false;
        const safeSrc = String(src).trim();
        if (!isSafeLocalScriptSrc(safeSrc)) return false;

        const selector = `script[src="${escapeAttrSelector(safeSrc)}"]`;
        const existing = document.querySelector(selector);
        if (existing) return true;

        const targetParent = document.body || document.head || document.documentElement;
        if (!targetParent) return false;

        const scriptEl = document.createElement('script');
        scriptEl.src = safeSrc;
        scriptEl.async = false;
        scriptEl.defer = true;
        targetParent.appendChild(scriptEl);
        return true;
    }

    function bootAddons() {
        ADDON_SCRIPTS.forEach(loadScriptOnce);
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', bootAddons, { once: true });
        } else {
            bootAddons();
        }
    }

    if (typeof window !== 'undefined') {
        window.SanadBootstrapAddons = {
            boot: bootAddons,
            loadScriptOnce
        };
    }
})();