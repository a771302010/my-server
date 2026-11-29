const DEFAULT_COMMODITIES_FEED = [
    { symbol: 'OIL', nameAr: 'النفط الخام', nameEn: 'Crude Oil', price: '$74.20 / bbl', change: '+0.8%', noteAr: 'مرجع سوق عالمي' },
    { symbol: 'GOLD', nameAr: 'الذهب', nameEn: 'Gold', price: '$2,645 / oz', change: '+0.5%', noteAr: 'مرجع سوق عالمي' },
    { symbol: 'WHEAT', nameAr: 'القمح', nameEn: 'Wheat', price: '$562 / bu', change: '-0.3%', noteAr: 'مرجع الحبوب والغلال' },
    { symbol: 'UREA', nameAr: 'اليوريا', nameEn: 'Urea (Fertilizer)', price: '$348 / ton', change: '+0.4%', noteAr: 'مرجع الأسمدة' },
    { symbol: 'PLASTIC', nameAr: 'البلاستيك / البوليمرات', nameEn: 'Plastics / Polymers', price: '$1,090 / ton', change: '+0.2%', noteAr: 'مرجع المواد الصناعية' }
];

let cachedMarketSnapshot = {
    ok: true,
    source: 'sanad-resilient-feed',
    updatedAt: new Date().toISOString(),
    items: DEFAULT_COMMODITIES_FEED
};
let lastFetchAttemptMs = 0;

async function fetchJsonWithTimeout(url, timeoutMs = 2200) {
    if (typeof fetch !== 'function') return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(url, { signal: controller.signal, headers: { 'User-Agent': 'SanadAI-Markets/1.0' } });
        if (!res || !res.ok) return null;
        return await res.json();
    } catch (e) {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

async function getGlobalCommoditiesTicker() {
    const now = Date.now();
    if (now - lastFetchAttemptMs < 60000 && cachedMarketSnapshot) {
        return cachedMarketSnapshot;
    }
    lastFetchAttemptMs = now;

    try {
        const goldJson = await fetchJsonWithTimeout('https://api.gold-api.com/price/XAU', 2000);
        const items = DEFAULT_COMMODITIES_FEED.map(item => Object.assign({}, item));

        if (goldJson && typeof goldJson.price === 'number' && Number.isFinite(goldJson.price)) {
            const goldItem = items.find(x => x.symbol === 'GOLD');
            if (goldItem) {
                goldItem.price = `$${goldJson.price.toFixed(2)} / oz`;
                goldItem.noteAr = 'تحديث مباشر';
            }
        }

        cachedMarketSnapshot = {
            ok: true,
            source: goldJson && typeof goldJson.price === 'number' ? 'live-partial-with-cache' : 'sanad-resilient-feed',
            updatedAt: new Date().toISOString(),
            items
        };
    } catch (e) {
        cachedMarketSnapshot = Object.assign({}, cachedMarketSnapshot, {
            ok: true,
            updatedAt: cachedMarketSnapshot.updatedAt || new Date().toISOString()
        });
    }

    return cachedMarketSnapshot;
}

module.exports = {
    getGlobalCommoditiesTicker
};
