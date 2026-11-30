/**
 * Sanad Weather, Updates & Markets Module (Arabic / English)
 * Isolated module designed to avoid blocking UI touch/scroll interactions.
 */
function createWeatherUpdatesMarketsModule(options = {}) {
    const {
        onStateChange = null,
        pollIntervalMs = 60000
    } = options;

    let timerId = null;
    let isFetching = false;

    const state = {
        weather: {
            cityAr: 'صنعاء / المنظومة',
            cityEn: 'Sanaa / Hub',
            tempC: null,
            conditionAr: 'غير محدث',
            conditionEn: 'Not updated',
            updatedAt: null
        },
        updates: {
            version: '13.5.0',
            hasUpdate: false,
            noteAr: 'النظام مستقر',
            noteEn: 'System stable',
            checkedAt: null
        },
        markets: {
            items: [],
            alerts: [],
            updatedAt: null
        },
        lastError: null
    };

    function safeNotify() {
        if (typeof onStateChange !== 'function') return;
        try {
            onStateChange(getSnapshot());
        } catch (_) {
            // Isolate UI callback errors so touch and core app stay unaffected
        }
    }

    function getSnapshot() {
        return {
            weather: Object.assign({}, state.weather),
            updates: Object.assign({}, state.updates),
            markets: {
                items: state.markets.items.slice(),
                alerts: state.markets.alerts.slice(),
                updatedAt: state.markets.updatedAt
            },
            lastError: state.lastError
        };
    }

    async function safeFetchJson(url) {
        if (typeof fetch !== 'function') return null;
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeout = controller ? setTimeout(() => controller.abort(), 4000) : null;
        try {
            const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
            if (!res || !res.ok) return null;
            return await res.json();
        } catch (_) {
            return null;
        } finally {
            if (timeout) clearTimeout(timeout);
        }
    }

    async function refreshAll() {
        if (isFetching) return getSnapshot();
        isFetching = true;
        state.lastError = null;

        try {
            const [weatherData, versionData, marketsData] = await Promise.all([
                safeFetchJson('/api/weather-marine'),
                safeFetchJson('/api/system-version'),
                safeFetchJson('/api/markets/ticker')
            ]);

            const nowIso = new Date().toISOString();

            if (weatherData && typeof weatherData === 'object') {
                state.weather.tempC = weatherData.tempC ?? state.weather.tempC;
                state.weather.conditionAr = weatherData.conditionAr || state.weather.conditionAr;
                state.weather.conditionEn = weatherData.conditionEn || state.weather.conditionEn;
                state.weather.updatedAt = nowIso;
            }

            if (versionData && typeof versionData === 'object') {
                state.updates.version = versionData.version || state.updates.version;
                state.updates.hasUpdate = Boolean(versionData.hasUpdate);
                state.updates.noteAr = versionData.noteAr || (state.updates.hasUpdate ? 'يتوفر تحديث جديد' : 'النظام محدّث');
                state.updates.noteEn = versionData.noteEn || (state.updates.hasUpdate ? 'Update available' : 'Up to date');
                state.updates.checkedAt = nowIso;
            }

            if (marketsData && Array.isArray(marketsData.items)) {
                state.markets.items = marketsData.items;
                state.markets.updatedAt = nowIso;
                evaluateMarketAlerts(marketsData.items);
            }
        } catch (err) {
            state.lastError = err && err.message ? err.message : 'Refresh error';
        } finally {
            isFetching = false;
            safeNotify();
        }

        return getSnapshot();
    }

    function addPriceAlert(symbol, targetPrice, direction = 'gte') {
        const cleanSymbol = String(symbol || '').trim().toUpperCase();
        const price = Number(targetPrice);
        if (!cleanSymbol || !Number.isFinite(price)) return state.markets.alerts;

        state.markets.alerts.push({
            id: `${cleanSymbol}-${price}-${Date.now()}`,
            symbol: cleanSymbol,
            targetPrice: price,
            direction: direction === 'lte' ? 'lte' : 'gte',
            triggered: false
        });
        safeNotify();
        return state.markets.alerts.slice();
    }

    function evaluateMarketAlerts(items) {
        if (!Array.isArray(items) || !state.markets.alerts.length) return;
        const priceMap = new Map();
        for (const item of items) {
            if (item && item.symbol && Number.isFinite(Number(item.price))) {
                priceMap.set(String(item.symbol).toUpperCase(), Number(item.price));
            }
        }

        for (const alert of state.markets.alerts) {
            if (alert.triggered) continue;
            const current = priceMap.get(alert.symbol);
            if (!Number.isFinite(current)) continue;

            const hit = alert.direction === 'lte' ? current <= alert.targetPrice : current >= alert.targetPrice;
            if (hit) {
                alert.triggered = true;
                alert.triggeredAt = new Date().toISOString();
                alert.triggeredPrice = current;
            }
        }
    }

    function start() {
        stop();
        refreshAll();
        timerId = setInterval(() => {
            refreshAll();
        }, Math.max(15000, Number(pollIntervalMs) || 60000));
    }

    function stop() {
        if (timerId) {
            clearInterval(timerId);
            timerId = null;
        }
    }

    return {
        start,
        stop,
        refreshAll,
        getSnapshot,
        addPriceAlert
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createWeatherUpdatesMarketsModule };
}
