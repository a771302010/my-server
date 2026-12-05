/**
 * Sanad Weather, Updates & Markets Module (Arabic / English) - v19.9.0
 * Isolated module designed to avoid blocking UI touch/scroll interactions.
 */
function createWeatherUpdatesMarketsModule(options = {}) {
    const {
        onStateChange = null,
        pollIntervalMs = 60000,
        regionCode = 'YE',
        cityName = ''
    } = options;

    const MODULE_VERSION = '19.9.0';
    let timerId = null;
    let isFetching = false;
    let activeRegion = {
        countryCode: String(regionCode || 'YE').trim().toUpperCase() || 'YE',
        city: String(cityName || '').trim()
    };

    function toAsciiDigits(value) {
        return String(value === undefined || value === null ? '' : value)
            .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
            .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
    }

    const state = {
        version: MODULE_VERSION,
        region: Object.assign({}, activeRegion),
        weather: {
            cityAr: activeRegion.city || 'وادي العين / حضرموت',
            cityEn: activeRegion.city || 'Wadi Al-Ayn / Hadhramaut',
            tempC: null,
            humidityPercent: null,
            windKmh: null,
            conditionAr: 'غير محدث',
            conditionEn: 'Not updated',
            updatedAt: null
        },
        updates: {
            version: MODULE_VERSION,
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
            version: MODULE_VERSION,
            region: Object.assign({}, state.region),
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

    function setRegion(nextRegion = {}) {
        if (!nextRegion || typeof nextRegion !== 'object') return getSnapshot();
        const code = String(nextRegion.countryCode || activeRegion.countryCode || 'YE')
            .trim()
            .toUpperCase() || 'YE';
        const city =
            nextRegion.city !== undefined
                ? String(nextRegion.city || '').trim()
                : activeRegion.city;

        activeRegion = { countryCode: code, city };
        state.region = Object.assign({}, activeRegion);
        if (city) {
            state.weather.cityAr = city;
            state.weather.cityEn = city;
        }
        safeNotify();
        return getSnapshot();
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

    function buildWeatherUrl() {
        const params = new URLSearchParams();
        if (activeRegion.countryCode) params.set('countryCode', activeRegion.countryCode);
        if (activeRegion.city) params.set('city', activeRegion.city);
        const qs = params.toString();
        return qs ? `/api/weather-marine?${qs}` : '/api/weather-marine';
    }

    async function refreshAll() {
        if (isFetching) return getSnapshot();
        isFetching = true;
        state.lastError = null;

        try {
            const [weatherData, versionData, marketsData] = await Promise.all([
                safeFetchJson(buildWeatherUrl()),
                safeFetchJson('/api/system-version'),
                safeFetchJson('/api/markets/ticker')
            ]);

            const nowIso = new Date().toISOString();

            if (weatherData && typeof weatherData === 'object') {
                const regionObj = weatherData.region && typeof weatherData.region === 'object'
                    ? weatherData.region
                    : null;
                if (regionObj) {
                    state.region.countryCode = regionObj.countryCode || state.region.countryCode;
                    state.region.city = regionObj.city || state.region.city;
                    state.weather.cityAr = regionObj.city || regionObj.countryNameAr || state.weather.cityAr;
                    state.weather.cityEn = regionObj.city || regionObj.countryCode || state.weather.cityEn;
                }

                const resolvedTemp = weatherData.tempC ?? weatherData.temperatureC;
                if (resolvedTemp !== undefined && resolvedTemp !== null) {
                    const numTemp = Number(toAsciiDigits(resolvedTemp));
                    if (Number.isFinite(numTemp)) state.weather.tempC = numTemp;
                }

                if (weatherData.humidityPercent !== undefined && weatherData.humidityPercent !== null) {
                    const numHum = Number(toAsciiDigits(weatherData.humidityPercent));
                    if (Number.isFinite(numHum)) state.weather.humidityPercent = numHum;
                }

                if (weatherData.windKmh !== undefined && weatherData.windKmh !== null) {
                    const numWind = Number(toAsciiDigits(weatherData.windKmh));
                    if (Number.isFinite(numWind)) state.weather.windKmh = numWind;
                }

                state.weather.conditionAr =
                    weatherData.conditionAr || weatherData.summary || state.weather.conditionAr;
                state.weather.conditionEn =
                    weatherData.conditionEn || weatherData.summary || state.weather.conditionEn;
                state.weather.updatedAt = nowIso;
            }

            if (versionData && typeof versionData === 'object') {
                state.updates.version = versionData.version || state.updates.version;
                state.updates.hasUpdate = Boolean(versionData.hasUpdate);
                state.updates.noteAr =
                    versionData.noteAr ||
                    (state.updates.hasUpdate ? 'يتوفر تحديث جديد' : 'النظام محدّث');
                state.updates.noteEn =
                    versionData.noteEn ||
                    (state.updates.hasUpdate ? 'Update available' : 'Up to date');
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
        const price = Number(toAsciiDigits(targetPrice));
        if (!cleanSymbol || !Number.isFinite(price)) return state.markets.alerts.slice();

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
            if (item && item.symbol) {
                const parsed = Number(toAsciiDigits(item.price));
                if (Number.isFinite(parsed)) {
                    priceMap.set(String(item.symbol).toUpperCase(), parsed);
                }
            }
        }

        for (const alert of state.markets.alerts) {
            if (alert.triggered) continue;
            const current = priceMap.get(alert.symbol);
            if (!Number.isFinite(current)) continue;

            const hit =
                alert.direction === 'lte'
                    ? current <= alert.targetPrice
                    : current >= alert.targetPrice;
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
        addPriceAlert,
        setRegion
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createWeatherUpdatesMarketsModule };
}