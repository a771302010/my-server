(function () {
    const GROUPS_PANE_IDS = ['pane-groups', 'groups-pane', 'groupsSection'];
    const BAR_ID = 'sanad-groups-market-ticker-bar';

    const FALLBACK_ITEMS = [
        { symbol: 'OIL', nameAr: 'النفط الخام', nameEn: 'Crude Oil', price: '$74.20 / bbl', change: '+0.8%' },
        { symbol: 'GOLD', nameAr: 'الذهب', nameEn: 'Gold', price: '$2,645 / oz', change: '+0.5%' },
        { symbol: 'WHEAT', nameAr: 'القمح', nameEn: 'Wheat', price: '$562 / bu', change: '-0.3%' },
        { symbol: 'UREA', nameAr: 'اليوريا', nameEn: 'Urea', price: '$348 / ton', change: '+0.4%' },
        { symbol: 'PLASTIC', nameAr: 'البلاستيك', nameEn: 'Plastics', price: '$1,090 / ton', change: '+0.2%' }
    ];

    function isEnglishMode() {
        const lang = (document.documentElement.lang || localStorage.getItem('sanad_lang') || 'ar').toLowerCase();
        return lang.startsWith('en');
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
                font-size: 12px;
                font-weight: 700;
                color: #5eead4;
                margin-bottom: 8px;
            }
            #${BAR_ID} .sanad-ticker-badge {
                font-size: 10px;
                padding: 2px 8px;
                border-radius: 999px;
                background: rgba(45, 212, 191, 0.14);
                color: #99f6e4;
            }
            #${BAR_ID} .sanad-ticker-track {
                display: flex;
                gap: 10px;
                overflow-x: auto;
                padding-bottom: 4px;
                scrollbar-width: none;
            }
            #${BAR_ID} .sanad-ticker-track::-webkit-scrollbar {
                display: none;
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

    function renderItems(items) {
        const container = findGroupsContainer();
        if (!container) return;

        injectStylesOnce();
        let bar = document.getElementById(BAR_ID);
        if (!bar) {
            bar = document.createElement('div');
            bar.id = BAR_ID;
            container.prepend(bar);
        }

        const en = isEnglishMode();
        const title = en ? 'Global Markets Ticker (Read-Only)' : 'شريط البورصة العالمية (للقراءة فقط)';
        const badge = en ? 'Live / Cached' : 'مباشر / محفوظ';

        const chipsHtml = items.map(item => {
            const label = en ? (item.nameEn || item.symbol) : (item.nameAr || item.symbol);
            const isDown = String(item.change || '').trim().startsWith('-');
            const changeClass = isDown ? 'sanad-ticker-change-down' : 'sanad-ticker-change-up';
            return `
                <div class="sanad-ticker-chip">
                    <span>${label}</span>
                    <strong>${item.price}</strong>
                    <span class="${changeClass}">${item.change}</span>
                </div>
            `;
        }).join('');

        bar.innerHTML = `
            <div class="sanad-ticker-head">
                <span>${title}</span>
                <span class="sanad-ticker-badge">${badge}</span>
            </div>
            <div class="sanad-ticker-track">${chipsHtml}</div>
        `;
    }

    async function refreshMarketsTicker() {
        try {
            const res = await fetch('/api/markets/ticker', { cache: 'no-store' });
            if (res && res.ok) {
                const data = await res.json();
                if (data && Array.isArray(data.items) && data.items.length > 0) {
                    renderItems(data.items);
                    return;
                }
            }
        } catch (e) {
            // في حال ضعف النت نعرض البيانات المرجعية فوراً دون أي توقف
        }
        renderItems(FALLBACK_ITEMS);
    }

    window.addEventListener('DOMContentLoaded', () => {
        refreshMarketsTicker();
        setInterval(refreshMarketsTicker, 60000);
    });

    window.SanadGroupsMarketTicker = {
        refresh: refreshMarketsTicker
    };
})();
