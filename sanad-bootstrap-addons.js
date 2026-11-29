(function () {
    function loadScriptOnce(src) {
        if (!src) return;
        const existing = document.querySelector('script[src="' + src + '"]');
        if (existing) return;
        const s = document.createElement('script');
        s.src = src;
        s.defer = true;
        document.body.appendChild(s);
    }

    function bootAddons() {
        loadScriptOnce('/groups-market-ticker.js');
        loadScriptOnce('/sanad-lang-full.js');
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bootAddons);
    } else {
        bootAddons();
    }
})();
