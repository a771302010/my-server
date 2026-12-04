'use strict';

const {
  normalizeRegionContext,
  buildGlobalMarketSnapshot,
  buildComprehensiveWeatherSnapshot,
  buildPrayerTimesSnapshot,
  buildRadioDirectory
} = require('../services/globalServicesHub');

let storeRef = null;
try {
  storeRef = require('../core/store');
} catch (_) {}

const SAMPLE_GLOBAL_MARKETS = Object.freeze([
  Object.freeze({ symbol: 'XAU/USD', name: 'الذهب الفوري', price: 2645.8, currency: 'USD', changePercent: 0.64 }),
  Object.freeze({ symbol: 'BRENT', name: 'خام برنت', price: 73.4, currency: 'USD', changePercent: -0.42 }),
  Object.freeze({ symbol: 'SPX', name: 'S&P 500', price: 6042.5, currency: 'USD', changePercent: 0.38 }),
  Object.freeze({ symbol: 'NDX', name: 'Nasdaq 100', price: 21180.0, currency: 'USD', changePercent: -0.21 }),
  Object.freeze({ symbol: 'EUR/USD', name: 'اليورو مقابل الدولار', price: 1.084, currency: 'USD', changePercent: 0.15 })
]);

const SAMPLE_PRAYER_BY_COUNTRY = Object.freeze({
  YE: Object.freeze({ fajr: '05:08', dhuhr: '11:56', asr: '15:12', maghrib: '17:34', isha: '18:52' }),
  SA: Object.freeze({ fajr: '05:14', dhuhr: '12:08', asr: '15:16', maghrib: '17:26', isha: '18:56' }),
  AE: Object.freeze({ fajr: '05:24', dhuhr: '12:12', asr: '15:18', maghrib: '17:29', isha: '18:48' }),
  EG: Object.freeze({ fajr: '05:06', dhuhr: '11:48', asr: '14:44', maghrib: '16:56', isha: '18:16' }),
  TR: Object.freeze({ fajr: '05:52', dhuhr: '12:42', asr: '15:14', maghrib: '17:28', isha: '18:52' }),
  US: Object.freeze({ fajr: '05:42', dhuhr: '11:52', asr: '14:38', maghrib: '16:45', isha: '18:10' }),
  CN: Object.freeze({ fajr: '05:38', dhuhr: '12:12', asr: '14:55', maghrib: '17:02', isha: '18:30' })
});

function readQueryParam(query, key) {
  if (!query || !key) return '';
  if (typeof query.get === 'function') {
    return String(query.get(key) || '').trim();
  }
  return String(query[key] || '').trim();
}

function buildDefaultWeatherForRegion(region) {
  if (region.countryCode === 'YE') {
    return {
      summary: 'صحو إلى غائم جزئياً ومعتدل نهاراً وبارد ليلاً في المرتفعات',
      temperatureC: 19,
      humidityPercent: 42,
      windKmh: 14,
      altitudeMeters: region.elevationMeters ?? 2250,
      seaState: 'مستقر في البحر الأحمر وخليج عدن مع رياح موسمية معتدلة',
      waveHeightMeters: 1.2,
      tideStatus: 'مد معتدل',
      nextHighTide: '09:40',
      nextLowTide: '16:15'
    };
  }

  return {
    summary: 'أحوال جوية مستقرة بحسب المنطقة المحددة',
    temperatureC: 22,
    humidityPercent: 50,
    windKmh: 15,
    altitudeMeters: region.elevationMeters ?? 120,
    seaState: 'مراقبة بحرية عامة حسب النطاق الجغرافي',
    waveHeightMeters: 1.0,
    tideStatus: 'متابعة دورية',
    nextHighTide: '--:--',
    nextLowTide: '--:--'
  };
}

function getBroadcastOverrides() {
  const st = storeRef && storeRef.state && typeof storeRef.state === 'object' ? storeRef.state : null;
  if (!st) {
    return { weatherOverride: '', marketNote: '', radioOverride: null };
  }
  const mw = st.marketAndWeather && typeof st.marketAndWeather === 'object' ? st.marketAndWeather : {};
  const rd = st.radio && typeof st.radio === 'object' ? st.radio : null;
  return {
    weatherOverride: typeof mw.weather === 'string' ? mw.weather.trim() : '',
    marketNote: typeof mw.marketNote === 'string' ? mw.marketNote.trim() : '',
    radioOverride: rd ? Object.assign({}, rd) : null
  };
}

async function handleGlobalServicesApi({ pathname, method, query, sendJson }) {
  if (pathname !== '/api/services/global-hub' || method !== 'GET') {
    return false;
  }

  const rawCountry = readQueryParam(query, 'country') || readQueryParam(query, 'countryCode') || 'YE';
  const region = normalizeRegionContext({
    countryCode: rawCountry,
    city: readQueryParam(query, 'city'),
    timezone: readQueryParam(query, 'timezone'),
    lat: readQueryParam(query, 'lat') || null,
    lon: readQueryParam(query, 'lon') || null,
    elevationMeters: readQueryParam(query, 'elevationMeters') || null
  });

  const weatherDefaults = buildDefaultWeatherForRegion(region);
  const { weatherOverride, marketNote, radioOverride } = getBroadcastOverrides();
  if (weatherOverride) {
    weatherDefaults.summary = weatherOverride;
  }

  const prayersDefaults =
    SAMPLE_PRAYER_BY_COUNTRY[region.countryCode] ||
    { fajr: '05:15', dhuhr: '12:05', asr: '15:10', maghrib: '17:30', isha: '18:55' };

  const marketsSnapshot = buildGlobalMarketSnapshot(SAMPLE_GLOBAL_MARKETS);
  if (marketNote) {
    marketsSnapshot.marketNote = marketNote;
  }

  const radioDirectory = buildRadioDirectory();
  if (radioOverride && (radioOverride.stationName || radioOverride.streamTitle) && radioDirectory.primaryChannels[0]) {
    radioDirectory.primaryChannels[0] = Object.assign({}, radioDirectory.primaryChannels[0], {
      name: radioOverride.stationName || radioDirectory.primaryChannels[0].name,
      streamTitle: radioOverride.streamTitle || ''
    });
  }

  return sendJson(200, {
    ok: true,
    region,
    markets: marketsSnapshot,
    weather: buildComprehensiveWeatherSnapshot(region, weatherDefaults),
    prayerTimes: buildPrayerTimesSnapshot(region, prayersDefaults),
    radio: radioDirectory
  });
}

module.exports = {
  handleGlobalServicesApi
};