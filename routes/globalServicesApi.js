'use strict';

const {
  normalizeRegionContext,
  buildGlobalMarketSnapshot,
  buildComprehensiveWeatherSnapshot,
  buildPrayerTimesSnapshot,
  buildRadioDirectory
} = require('../services/globalServicesHub');

const SAMPLE_GLOBAL_MARKETS = [
  { symbol: 'XAU/USD', name: 'الذهب الفوري', price: 2645.8, currency: 'USD', changePercent: 0.64 },
  { symbol: 'BRENT', name: 'خام برنت', price: 73.4, currency: 'USD', changePercent: -0.42 },
  { symbol: 'SPX', name: 'S&P 500', price: 6042.5, currency: 'USD', changePercent: 0.38 },
  { symbol: 'NDX', name: 'Nasdaq 100', price: 21180.0, currency: 'USD', changePercent: -0.21 },
  { symbol: 'EUR/USD', name: 'اليورو مقابل الدولار', price: 1.084, currency: 'USD', changePercent: 0.15 }
];

const SAMPLE_PRAYER_BY_COUNTRY = {
  YE: { fajr: '05:08', dhuhr: '11:56', asr: '15:12', maghrib: '17:34', isha: '18:52' },
  SA: { fajr: '05:14', dhuhr: '12:08', asr: '15:16', maghrib: '17:26', isha: '18:56' },
  US: { fajr: '05:42', dhuhr: '11:52', asr: '14:38', maghrib: '16:45', isha: '18:10' },
  CN: { fajr: '05:38', dhuhr: '12:12', asr: '14:55', maghrib: '17:02', isha: '18:30' }
};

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

async function handleGlobalServicesApi({ pathname, method, query, sendJson }) {
  if (pathname !== '/api/services/global-hub' || method !== 'GET') {
    return false;
  }

  const region = normalizeRegionContext({
    countryCode: query ? query.get('country') || query.get('countryCode') : 'YE',
    city: query ? query.get('city') : '',
    timezone: query ? query.get('timezone') : '',
    lat: query ? query.get('lat') : null,
    lon: query ? query.get('lon') : null,
    elevationMeters: query ? query.get('elevationMeters') : null
  });

  const weatherDefaults = buildDefaultWeatherForRegion(region);
  const prayersDefaults =
    SAMPLE_PRAYER_BY_COUNTRY[region.countryCode] ||
    { fajr: '05:15', dhuhr: '12:05', asr: '15:10', maghrib: '17:30', isha: '18:55' };

  return sendJson(200, {
    ok: true,
    region,
    markets: buildGlobalMarketSnapshot(SAMPLE_GLOBAL_MARKETS),
    weather: buildComprehensiveWeatherSnapshot(region, weatherDefaults),
    prayerTimes: buildPrayerTimesSnapshot(region, prayersDefaults),
    radio: buildRadioDirectory()
  });
}

module.exports = {
  handleGlobalServicesApi
};