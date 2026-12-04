'use strict';

const DEFAULT_REGIONS = Object.freeze({
  YE: Object.freeze({
    countryCode: 'YE',
    countryNameAr: 'اليمن',
    city: 'وادي العين / حضرموت',
    timezone: 'Asia/Aden',
    lat: 15.65,
    lon: 48.62,
    elevationMeters: 620
  }),
  SA: Object.freeze({
    countryCode: 'SA',
    countryNameAr: 'السعودية',
    city: 'الرياض',
    timezone: 'Asia/Riyadh',
    lat: 24.7136,
    lon: 46.6753,
    elevationMeters: 612
  }),
  AE: Object.freeze({
    countryCode: 'AE',
    countryNameAr: 'الإمارات',
    city: 'دبي',
    timezone: 'Asia/Dubai',
    lat: 25.2048,
    lon: 55.2708,
    elevationMeters: 5
  }),
  EG: Object.freeze({
    countryCode: 'EG',
    countryNameAr: 'مصر',
    city: 'القاهرة',
    timezone: 'Africa/Cairo',
    lat: 30.0444,
    lon: 31.2357,
    elevationMeters: 23
  }),
  TR: Object.freeze({
    countryCode: 'TR',
    countryNameAr: 'تركيا',
    city: 'إسطنبول',
    timezone: 'Europe/Istanbul',
    lat: 41.0082,
    lon: 28.9784,
    elevationMeters: 40
  }),
  US: Object.freeze({
    countryCode: 'US',
    countryNameAr: 'الولايات المتحدة',
    city: 'نيويورك',
    timezone: 'America/New_York',
    lat: 40.7128,
    lon: -74.006,
    elevationMeters: 10
  }),
  CN: Object.freeze({
    countryCode: 'CN',
    countryNameAr: 'الصين',
    city: 'بكين',
    timezone: 'Asia/Shanghai',
    lat: 39.9042,
    lon: 116.4074,
    elevationMeters: 43
  })
});

function toFiniteOrNull(val) {
  if (val === undefined || val === null || String(val).trim() === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalizeRegionContext(input = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const rawCode = String(src.countryCode || 'YE').trim().toUpperCase();
  const base = DEFAULT_REGIONS[rawCode] || DEFAULT_REGIONS.YE;

  const lat = toFiniteOrNull(src.lat);
  const lon = toFiniteOrNull(src.lon);
  const elevationMeters = toFiniteOrNull(src.elevationMeters);

  return {
    countryCode: DEFAULT_REGIONS[rawCode] ? rawCode : base.countryCode,
    countryNameAr: src.countryNameAr || base.countryNameAr,
    city: String(src.city || '').trim() || base.city,
    timezone: String(src.timezone || '').trim() || base.timezone,
    lat: lat !== null ? lat : base.lat,
    lon: lon !== null ? lon : base.lon,
    elevationMeters: elevationMeters !== null ? elevationMeters : base.elevationMeters
  };
}

function buildGlobalMarketSnapshot(items = []) {
  const list = Array.isArray(items) ? items : [];
  return {
    updatedAt: new Date().toISOString(),
    source: 'SANAD-GLOBAL-MARKET-HUB',
    currencyBase: 'USD',
    items: list.map((item) => {
      const change = Number(item && item.changePercent);
      const safeChange = Number.isFinite(change) ? change : 0;
      return {
        symbol: String((item && item.symbol) || '').trim(),
        name: String((item && item.name) || '').trim(),
        price: Number(item && item.price) || 0,
        currency: String((item && item.currency) || 'USD').trim(),
        changePercent: safeChange,
        trend: safeChange > 0 ? 'up' : safeChange < 0 ? 'down' : 'flat'
      };
    }),
    marketNote: ''
  };
}

function buildComprehensiveWeatherSnapshot(region, defaults = {}) {
  const safeRegion = normalizeRegionContext(region);
  const d = defaults && typeof defaults === 'object' ? defaults : {};

  return {
    region: safeRegion,
    updatedAt: new Date().toISOString(),
    summary: String(d.summary || 'أحوال جوية مستقرة').trim(),
    temperatureC: toFiniteOrNull(d.temperatureC) ?? 20,
    humidityPercent: toFiniteOrNull(d.humidityPercent) ?? 45,
    windKmh: toFiniteOrNull(d.windKmh) ?? 12,
    altitudeMeters: toFiniteOrNull(d.altitudeMeters) ?? safeRegion.elevationMeters,
    marine: {
      seaState: String(d.seaState || 'متابعة بحرية عامة').trim(),
      waveHeightMeters: toFiniteOrNull(d.waveHeightMeters) ?? 1.0,
      tideStatus: String(d.tideStatus || 'مستقر').trim(),
      nextHighTide: String(d.nextHighTide || '--:--').trim(),
      nextLowTide: String(d.nextLowTide || '--:--').trim()
    }
  };
}

function buildPrayerTimesSnapshot(region, prayers = {}) {
  const safeRegion = normalizeRegionContext(region);
  const p = prayers && typeof prayers === 'object' ? prayers : {};

  return {
    region: safeRegion,
    timezone: safeRegion.timezone,
    updatedAt: new Date().toISOString(),
    timings: {
      fajr: String(p.fajr || '05:08').trim(),
      dhuhr: String(p.dhuhr || '11:56').trim(),
      asr: String(p.asr || '15:12').trim(),
      maghrib: String(p.maghrib || '17:34').trim(),
      isha: String(p.isha || '18:52').trim()
    }
  };
}

function buildRadioDirectory() {
  return {
    updatedAt: new Date().toISOString(),
    primaryChannels: [
      {
        id: 'sanad-fm-main',
        name: 'راديو سند إف إم',
        streamTitle: 'البث الرئيسي لمنظومة سند',
        mode: 'five_segments_continuous',
        continuousLoop: true,
        status: 'active'
      }
    ]
  };
}

module.exports = {
  normalizeRegionContext,
  buildGlobalMarketSnapshot,
  buildComprehensiveWeatherSnapshot,
  buildPrayerTimesSnapshot,
  buildRadioDirectory
};