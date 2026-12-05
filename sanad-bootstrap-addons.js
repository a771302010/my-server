(function () {
    'use strict';

    const ADDON_SCRIPTS = Object.freeze([
        '/groups-market-ticker.js',
        '/sanad-lang-full.js',
        '/global-services-ui.js',
        '/sanad-audio-media.js',
        '/sanad-sync.js'
    ]);

    const loadedSet = new Set();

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

    function isAlreadyAvailable(safeSrc) {
        if (typeof window === 'undefined') return false;
        if (safeSrc.endsWith('/global-services-ui.js') && window.sanadGlobalServices) return true;
        if (safeSrc.endsWith('/sanad-audio-media.js') && (window.SanadAudioMedia || window.sanadAudioMedia)) return true;
        if (safeSrc.endsWith('/sanad-sync.js') && window.SanadRealtime) return true;
        return false;
    }

    function loadScriptOnce(src) {
        if (!src || typeof document === 'undefined') return false;
        const safeSrc = String(src).trim();
        if (!isSafeLocalScriptSrc(safeSrc)) return false;

        if (isAlreadyAvailable(safeSrc)) {
            loadedSet.add(safeSrc);
            return true;
        }

        const selector = `script[src="${escapeAttrSelector(safeSrc)}"]`;
        const existing = document.querySelector(selector);
        if (existing) {
            loadedSet.add(safeSrc);
            return true;
        }

        const targetParent = document.body || document.head || document.documentElement;
        if (!targetParent) return false;

        const scriptEl = document.createElement('script');
        scriptEl.src = safeSrc;
        scriptEl.async = false;
        scriptEl.defer = true;
        scriptEl.dataset.sanadAddon = 'v19.9.0';
        scriptEl.addEventListener('load', () => {
            loadedSet.add(safeSrc);
        }, { once: true });

        targetParent.appendChild(scriptEl);
        loadedSet.add(safeSrc);
        return true;
    }

    function bootAddons() {
        ADDON_SCRIPTS.forEach(loadScriptOnce);
    }

    function getLoadedScripts() {
        return Array.from(loadedSet);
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
            loadScriptOnce,
            getLoadedScripts
        };
    }
})();