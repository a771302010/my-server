'use strict';

const MODULE_VERSION = '19.9.2';

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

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
  QA: Object.freeze({
    countryCode: 'QA',
    countryNameAr: 'قطر',
    city: 'الدوحة',
    timezone: 'Asia/Qatar',
    lat: 25.2854,
    lon: 51.531,
    elevationMeters: 10
  }),
  KW: Object.freeze({
    countryCode: 'KW',
    countryNameAr: 'الكويت',
    city: 'مدينة الكويت',
    timezone: 'Asia/Kuwait',
    lat: 29.3759,
    lon: 47.9774,
    elevationMeters: 16
  }),
  BH: Object.freeze({
    countryCode: 'BH',
    countryNameAr: 'البحرين',
    city: 'المنامة',
    timezone: 'Asia/Bahrain',
    lat: 26.2285,
    lon: 50.586,
    elevationMeters: 7
  }),
  OM: Object.freeze({
    countryCode: 'OM',
    countryNameAr: 'عُمان',
    city: 'مسقط',
    timezone: 'Asia/Muscat',
    lat: 23.588,
    lon: 58.3829,
    elevationMeters: 14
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
  JO: Object.freeze({
    countryCode: 'JO',
    countryNameAr: 'الأردن',
    city: 'عمّان',
    timezone: 'Asia/Amman',
    lat: 31.9454,
    lon: 35.9284,
    elevationMeters: 773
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
  GB: Object.freeze({
    countryCode: 'GB',
    countryNameAr: 'المملكة المتحدة',
    city: 'لندن',
    timezone: 'Europe/London',
    lat: 51.5072,
    lon: -0.1276,
    elevationMeters: 11
  }),
  DE: Object.freeze({
    countryCode: 'DE',
    countryNameAr: 'ألمانيا',
    city: 'برلين',
    timezone: 'Europe/Berlin',
    lat: 52.52,
    lon: 13.405,
    elevationMeters: 34
  }),
  FR: Object.freeze({
    countryCode: 'FR',
    countryNameAr: 'فرنسا',
    city: 'باريس',
    timezone: 'Europe/Paris',
    lat: 48.8566,
    lon: 2.3522,
    elevationMeters: 35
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
  if (val === undefined || val === null) return null;
  const cleaned = toAsciiDigits(val).trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

function roundTo(num, decimals = 2) {
  const factor = Math.pow(10, decimals);
  return Math.round(num * factor) / factor;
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
    countryNameAr: String(src.countryNameAr || base.countryNameAr).trim() || base.countryNameAr,
    city: String(src.city || '').trim() || base.city,
    timezone: String(src.timezone || '').trim() || base.timezone,
    lat: lat !== null ? roundTo(lat, 4) : base.lat,
    lon: lon !== null ? roundTo(lon, 4) : base.lon,
    elevationMeters: elevationMeters !== null ? roundTo(elevationMeters, 1) : base.elevationMeters
  };
}

function getTimezoneOffsetHours(timeZone, date = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      timeZoneName: 'shortOffset'
    }).formatToParts(date);
    const tzPart = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT+0';
    const match = tzPart.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/i);
    if (!match) return 0;
    const sign = match[1] === '-' ? -1 : 1;
    const hours = parseInt(match[2], 10) || 0;
    const mins = parseInt(match[3] || '0', 10) || 0;
    return sign * (hours + mins / 60);
  } catch (_) {
    return 0;
  }
}

function formatHoursToHHMM(decimalHours) {
  const wrapped = ((decimalHours % 24) + 24) % 24;
  const totalMinutes = Math.round(wrapped * 60) % (24 * 60);
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const mm = String(totalMinutes % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

function computeSolarPrayerTimings(region, date = new Date()) {
  const safeRegion = normalizeRegionContext(region);
  const safeDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const startOfYear = new Date(Date.UTC(safeDate.getUTCFullYear(), 0, 1));
  const dayOfYear = Math.floor((safeDate - startOfYear) / 86400000) + 1;

  const rad = Math.PI / 180;
  const deg = 180 / Math.PI;
  const latRad = safeRegion.lat * rad;

  const b = (2 * Math.PI * (dayOfYear - 81)) / 365;
  const eotMinutes = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const declRad = 23.44 * rad * Math.sin((2 * Math.PI * (dayOfYear - 81)) / 365);

  const tzOffset = getTimezoneOffsetHours(safeRegion.timezone, safeDate);
  const solarNoon = 12 + tzOffset - safeRegion.lon / 15 - eotMinutes / 60;

  const hourAngleForAngle = (angleDeg) => {
    const cosHa =
      (Math.sin(angleDeg * rad) - Math.sin(latRad) * Math.sin(declRad)) /
      (Math.cos(latRad) * Math.cos(declRad));
    const clamped = Math.max(-1, Math.min(1, cosHa));
    return (Math.acos(clamped) * deg) / 15;
  };

  const haSunrise = hourAngleForAngle(-0.833);
  const haFajr = hourAngleForAngle(-18);
  const haIsha = hourAngleForAngle(-17);

  const asrShadowFactor = 1 + Math.tan(Math.abs(latRad - declRad));
  const asrAltRad = Math.atan(1 / asrShadowFactor);
  const cosAsrHa =
    (Math.sin(asrAltRad) - Math.sin(latRad) * Math.sin(declRad)) /
    (Math.cos(latRad) * Math.cos(declRad));
  const haAsr = (Math.acos(Math.max(-1, Math.min(1, cosAsrHa))) * deg) / 15;

  const sunset = solarNoon + haSunrise;

  return {
    fajr: formatHoursToHHMM(solarNoon - haFajr),
    dhuhr: formatHoursToHHMM(solarNoon + 1 / 60),
    asr: formatHoursToHHMM(solarNoon + haAsr),
    maghrib: formatHoursToHHMM(sunset + 2 / 60),
    isha: formatHoursToHHMM(solarNoon + haIsha)
  };
}

function buildGlobalMarketSnapshot(items = [], marketNote = '') {
  const list = Array.isArray(items) ? items : [];
  return {
    version: MODULE_VERSION,
    updatedAt: new Date().toISOString(),
    source: 'SANAD-GLOBAL-MARKET-HUB',
    currencyBase: 'USD',
    items: list
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        const change = toFiniteOrNull(item.changePercent);
        const safeChange = change !== null ? roundTo(change, 2) : 0;
        const priceNum = toFiniteOrNull(item.price);
        return {
          symbol: String(item.symbol || '').trim(),
          name: String(item.name || '').trim(),
          price: priceNum !== null ? roundTo(priceNum, 4) : 0,
          currency: String(item.currency || 'USD').trim() || 'USD',
          changePercent: safeChange,
          trend: safeChange > 0 ? 'up' : safeChange < 0 ? 'down' : 'flat'
        };
      }),
    marketNote: String(marketNote || '').trim()
  };
}

function buildComprehensiveWeatherSnapshot(region, defaults = {}) {
  const safeRegion = normalizeRegionContext(region);
  const d = defaults && typeof defaults === 'object' ? defaults : {};

  return {
    version: MODULE_VERSION,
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
      nextHighTide: toAsciiDigits(d.nextHighTide || '--:--').trim() || '--:--',
      nextLowTide: toAsciiDigits(d.nextLowTide || '--:--').trim() || '--:--'
    }
  };
}

function buildPrayerTimesSnapshot(region, prayers = {}) {
  const safeRegion = normalizeRegionContext(region);
  const p = prayers && typeof prayers === 'object' ? prayers : {};
  const computed = computeSolarPrayerTimings(safeRegion);

  return {
    version: MODULE_VERSION,
    region: safeRegion,
    timezone: safeRegion.timezone,
    updatedAt: new Date().toISOString(),
    timings: {
      fajr: toAsciiDigits(p.fajr || computed.fajr).trim() || computed.fajr,
      dhuhr: toAsciiDigits(p.dhuhr || computed.dhuhr).trim() || computed.dhuhr,
      asr: toAsciiDigits(p.asr || computed.asr).trim() || computed.asr,
      maghrib: toAsciiDigits(p.maghrib || computed.maghrib).trim() || computed.maghrib,
      isha: toAsciiDigits(p.isha || computed.isha).trim() || computed.isha
    }
  };
}

function buildRadioDirectory() {
  return {
    version: MODULE_VERSION,
    updatedAt: new Date().toISOString(),
    primaryChannels: [
      Object.freeze({
        id: 'sanad-fm-main',
        name: 'راديو سند إف إم',
        streamTitle: 'البث الرئيسي لمنظومة سند',
        mode: 'five_segments_continuous',
        continuousLoop: true,
        status: 'active'
      }),
      Object.freeze({
        id: 'sanad-intl-sat',
        name: 'راديو سند الدولي',
        streamTitle: 'متابعات وأقمار صناعية',
        mode: 'continuous_24x7',
        continuousLoop: true,
        status: 'active'
      }),
      Object.freeze({
        id: 'sanad-quran-24',
        name: 'البث القرآني المباشر',
        streamTitle: 'تلاوات متواصلة على مدار الساعة',
        mode: 'continuous_24x7',
        continuousLoop: true,
        status: 'active'
      })
    ]
  };
}

module.exports = {
  MODULE_VERSION,
  DEFAULT_REGIONS,
  normalizeRegionContext,
  computeSolarPrayerTimings,
  buildGlobalMarketSnapshot,
  buildComprehensiveWeatherSnapshot,
  buildPrayerTimesSnapshot,
  buildRadioDirectory
};