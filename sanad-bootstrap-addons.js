(function () {
    const ADDON_SCRIPTS = Object.freeze([
        '/groups-market-ticker.js',
        '/sanad-lang-full.js'
    ]);

    function loadScriptOnce(src) {
        if (!src || typeof document === 'undefined') return;
        const safeSrc = String(src).trim();
        if (!safeSrc) return;

        const existing = document.querySelector(`script[src="${safeSrc}"]`);
        if (existing) return;

        const targetParent = document.body || document.head || document.documentElement;
        if (!targetParent) return;

        const scriptEl = document.createElement('script');
        scriptEl.src = safeSrc;
        scriptEl.async = false;
        scriptEl.defer = true;
        targetParent.appendChild(scriptEl);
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
