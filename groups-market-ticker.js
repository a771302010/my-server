(function () {
    'use strict';

    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const GROUPS_PANE_IDS = ['pane-groups', 'groups-pane', 'groupsSection'];
    const BAR_ID = 'sanad-groups-market-ticker-bar';
    const REFRESH_INTERVAL_MS = 60000;
    const LANG_STORAGE_KEYS = ['sanad_ui_lang_v1', 'sanad_lang'];
    const SCROLL_SPEED_PX_PER_SEC = 22;

    const FALLBACK_ITEMS = Object.freeze([
        { symbol: 'OIL', nameAr: 'النفط الخام', nameEn: 'Crude Oil', price: '$74.20 / bbl', change: '+0.8%' },
        { symbol: 'GOLD', nameAr: 'الذهب', nameEn: 'Gold', price: '$2,645 / oz', change: '+0.5%' },
        { symbol: 'WHEAT', nameAr: 'القمح', nameEn: 'Wheat', price: '$562 / bu', change: '-0.3%' },
        { symbol: 'UREA', nameAr: 'اليوريا', nameEn: 'Urea', price: '$348 / ton', change: '+0.4%' },
        { symbol: 'PLASTIC', nameAr: 'البلاستيك', nameEn: 'Plastics', price: '$1,090 / ton', change: '+0.2%' }
    ]);

    let isRefreshing = false;
    let intervalId = null;
    let lastItems = FALLBACK_ITEMS.slice();
    let rafId = null;
    let lastFrameTime = 0;
    let isPausedByInteraction = false;

    function escapeHtml(value) {
        return String(value === undefined || value === null ? '' : value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function readStoredLang() {
        for (const key of LANG_STORAGE_KEYS) {
            try {
                const val = localStorage.getItem(key);
                if (val && String(val).trim()) return String(val).trim();
            } catch (_) {}
        }
        return '';
    }

    function isEnglishMode() {
        const htmlLang = (document.documentElement && document.documentElement.lang) || '';
        const storedLang = readStoredLang();
        const lang = (htmlLang || storedLang || 'ar').toLowerCase();
        return lang.startsWith('en');
    }

    function prefersReducedMotion() {
        try {
            return typeof window.matchMedia === 'function' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        } catch (_) {
            return false;
        }
    }

    function findGroupsContainer() {
        for (const id of GROUPS_PANE_IDS) {
            const el = document.getElementById(id);
            if (el) return el;
        }
        return document.querySelector('[data-pane="groups"]');
    }

    function injectStylesOnce() {
        if (document.getElementById('sanad-market-ticker-style')) return;
        const style = document.createElement('style');
        style.id = 'sanad-market-ticker-style';
        style.textContent = `
            #${BAR_ID} {
                margin: 8px 0 12px 0;
                padding: 10px 12px;
                border-radius: 14px;
                background: linear-gradient(135deg, rgba(15, 34, 42, 0.96), rgba(11, 24, 32, 0.96));
                border: 1px solid rgba(45, 212, 191, 0.25);
                box-shadow: 0 4px 14px rgba(0, 0, 0, 0.25);
                overflow: hidden;
                user-select: none;
            }
            #${BAR_ID} .sanad-ticker-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 8px;
                font-size: 12px;
                font-weight: 700;
                color: #5eead4;
                margin-bottom: 8px;
            }
            #${BAR_ID} .sanad-ticker-badge {
                flex: 0 0 auto;
                font-size: 10px;
                padding: 2px 8px;
                border-radius: 999px;
                background: rgba(45, 212, 191, 0.14);
                color: #99f6e4;
            }
            #${BAR_ID} .sanad-ticker-viewport {
                overflow: hidden;
                position: relative;
                width: 100%;
            }
            #${BAR_ID} .sanad-ticker-track {
                display: flex;
                align-items: center;
                gap: 10px;
                width: max-content;
                will-change: transform;
            }
            #${BAR_ID} .sanad-ticker-group {
                display: flex;
                align-items: center;
                gap: 10px;
                flex: 0 0 auto;
            }
            #${BAR_ID} .sanad-ticker-chip {
                flex: 0 0 auto;
                display: flex;
                align-items: center;
                gap: 8px;
                padding: 6px 10px;
                border-radius: 10px;
                background: rgba(255, 255, 255, 0.04);
                border: 1px solid rgba(255, 255, 255, 0.08);
                font-size: 12px;
                color: #f8fafc;
            }
            #${BAR_ID} .sanad-ticker-change-up {
                color: #34d399;
                font-weight: 700;
            }
            #${BAR_ID} .sanad-ticker-change-down {
                color: #f87171;
                font-weight: 700;
            }
        `;
        document.head.appendChild(style);
    }

    function stopSmoothMarquee() {
        if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
        }
        lastFrameTime = 0;
    }

    function startSmoothMarquee() {
        stopSmoothMarquee();
        if (prefersReducedMotion()) return;

        const bar = document.getElementById(BAR_ID);
        const track = bar ? bar.querySelector('.sanad-ticker-track') : null;
        const primaryGroup = bar ? bar.querySelector('.sanad-ticker-group[data-primary="true"]') : null;
        if (!track || !primaryGroup) return;

        let offset = 0;

        function step(now) {
            if (!lastFrameTime) lastFrameTime = now;
            const dtSec = Math.min(0.1, Math.max(0, (now - lastFrameTime) / 1000));
            lastFrameTime = now;

            const cycleWidth = primaryGroup.offsetWidth || 0;
            const hiddenDoc = typeof document.hidden === 'boolean' && document.hidden;

            if (cycleWidth > 0 && !hiddenDoc && !isPausedByInteraction) {
                offset += SCROLL_SPEED_PX_PER_SEC * dtSec;
                if (offset >= cycleWidth) {
                    offset = offset % cycleWidth;
                }
                track.style.transform = `translate3d(${-offset}px, 0, 0)`;
            }

            rafId = requestAnimationFrame(step);
        }

        rafId = requestAnimationFrame(step);
    }

    function bindMarqueeHoverListeners(bar) {
        if (!bar || bar.dataset.marqueeBound === '1') return;
        bar.dataset.marqueeBound = '1';

        const pause = () => {
            isPausedByInteraction = true;
        };
        const resume = () => {
            isPausedByInteraction = false;
            lastFrameTime = 0;
        };

        bar.addEventListener('pointerenter', pause);
        bar.addEventListener('pointerleave', resume);
        bar.addEventListener('touchstart', pause, { passive: true });
        bar.addEventListener('touchend', resume, { passive: true });
        bar.addEventListener('touchcancel', resume, { passive: true });
    }

    function renderItems(items) {
        const container = findGroupsContainer();
        if (!container) return;

        injectStylesOnce();
        let bar = document.getElementById(BAR_ID);
        if (!bar) {
            bar = document.createElement('div');
            bar.id = BAR_ID;
            bar.setAttribute('role', 'region');
            container.prepend(bar);
        } else if (bar.parentElement !== container) {
            container.prepend(bar);
        }

        bindMarqueeHoverListeners(bar);

        const en = isEnglishMode();
        bar.dir = 'ltr';
        const headDir = en ? 'ltr' : 'rtl';
        const title = en ? 'Global Markets Ticker' : 'شريط البورصة العالمية';
        const badge = en ? 'Live / Cached' : 'مباشر / محفوظ';
        bar.setAttribute('aria-label', title);

        const safeItems = Array.isArray(items) && items.length ? items : FALLBACK_ITEMS;
        lastItems = safeItems;

        const chipsHtml = safeItems.map((item) => {
            if (!item || typeof item !== 'object') return '';
            const rawLabel = en ? (item.nameEn || item.symbol) : (item.nameAr || item.symbol);
            const changeStr = String(item.change || '').trim();
            const isDown = changeStr.startsWith('-');
            const changeClass = isDown ? 'sanad-ticker-change-down' : 'sanad-ticker-change-up';
            return `
                <div class="sanad-ticker-chip" dir="${headDir}">
                    <span>${escapeHtml(rawLabel)}</span>
                    <strong>${escapeHtml(item.price)}</strong>
                    <span class="${changeClass}">${escapeHtml(changeStr)}</span>
                </div>
            `;
        }).join('');

        bar.innerHTML = `
            <div class="sanad-ticker-head" dir="${headDir}">
                <span>${escapeHtml(title)}</span>
                <span class="sanad-ticker-badge">${escapeHtml(badge)}</span>
            </div>
            <div class="sanad-ticker-viewport">
                <div class="sanad-ticker-track">
                    <div class="sanad-ticker-group" data-primary="true">${chipsHtml}</div>
                    <div class="sanad-ticker-group" aria-hidden="true">${chipsHtml}</div>
                </div>
            </div>
        `;

        startSmoothMarquee();
    }

    async function refreshMarketsTicker() {
        if (isRefreshing) return;
        isRefreshing = true;
        try {
            const res = await fetch('/api/markets/ticker', { cache: 'no-store' });
            if (res && res.ok) {
                const data = await res.json();
                if (data && Array.isArray(data.items) && data.items.length > 0) {
                    renderItems(data.items);
                    return;
                }
            }
        } catch (_) {
            // في حال ضعف النت نعرض البيانات المرجعية فوراً دون أي توقف
        } finally {
            isRefreshing = false;
        }
        renderItems(FALLBACK_ITEMS);
    }

    function startTickerLoop() {
        refreshMarketsTicker();
        if (intervalId) {
            clearInterval(intervalId);
        }
        intervalId = setInterval(refreshMarketsTicker, REFRESH_INTERVAL_MS);
    }

    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
            lastFrameTime = 0;
        }
    });

    if (typeof MutationObserver !== 'undefined' && document.documentElement) {
        new MutationObserver(() => {
            if (document.getElementById(BAR_ID)) {
                renderItems(lastItems);
            }
        }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    }

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', startTickerLoop, { once: true });
    } else {
        startTickerLoop();
    }

    window.SanadGroupsMarketTicker = {
        refresh: refreshMarketsTicker
    };
})();