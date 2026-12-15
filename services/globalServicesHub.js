'use strict';

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function parseFiniteNumberOrNull(raw, min = -Infinity, max = Infinity) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return null;
  const num = Number(toAsciiDigits(raw).trim());
  if (!Number.isFinite(num) || num < min || num > max) return null;
  return num;
}

const DEFAULT_RADIO_CHANNELS = Object.freeze([
  Object.freeze({
    id: 'sanad-main',
    group: 'primary',
    name: 'راديو سند',
    nameEn: 'Sanad Radio',
    country: 'GLOBAL',
    frequency: 'WEB / STREAM',
    streamUrl: '/radio/playlist.json',
    status: 'live'
  }),
  Object.freeze({
    id: 'quran-kareem',
    group: 'primary',
    name: 'قناة القرآن الكريم',
    nameEn: 'Holy Quran Channel',
    country: 'GLOBAL',
    frequency: 'LIVE STREAM',
    streamUrl: '',
    status: 'standby'
  }),
  Object.freeze({
    id: 'sanad-world-culture',
    group: 'primary',
    name: 'قناة سند الثقافية والدولية',
    nameEn: 'Sanad World & Culture',
    country: 'GLOBAL',
    frequency: 'LIVE STREAM',
    streamUrl: '',
    status: 'standby'
  })
]);

const DEFAULT_PARTNER_FM_CHANNELS = Object.freeze([
  Object.freeze({
    id: 'fm-ye-sample',
    group: 'partner_fm',
    countryCode: 'YE',
    countryName: 'اليمن',
    stationName: 'محطة شريكة معتمدة (نموذج اليمن)',
    frequency: 'FM --',
    streamUrl: '',
    contractStatus: 'ready_for_contract'
  }),
  Object.freeze({
    id: 'fm-sa-sample',
    group: 'partner_fm',
    countryCode: 'SA',
    countryName: 'السعودية',
    stationName: 'محطة شريكة معتمدة (نموذج السعودية)',
    frequency: 'FM --',
    streamUrl: '',
    contractStatus: 'ready_for_contract'
  }),
  Object.freeze({
    id: 'fm-us-sample',
    group: 'partner_fm',
    countryCode: 'US',
    countryName: 'الولايات المتحدة',
    stationName: 'محطة شريكة معتمدة (نموذج أمريكا)',
    frequency: 'FM --',
    streamUrl: '',
    contractStatus: 'ready_for_contract'
  }),
  Object.freeze({
    id: 'fm-cn-sample',
    group: 'partner_fm',
    countryCode: 'CN',
    countryName: 'الصين',
    stationName: 'محطة شريكة معتمدة (نموذج الصين)',
    frequency: 'FM --',
    streamUrl: '',
    contractStatus: 'ready_for_contract'
  })
]);

function normalizeRegionContext(input = {}) {
  const src = input && typeof input === 'object' ? input : {};
  const countryCode =
    String(src.countryCode || src.country || 'YE')
      .trim()
      .toUpperCase()
      .slice(0, 8) || 'YE';
  const city =
    String(src.city || '').trim() || (countryCode === 'YE' ? 'صنعاء' : 'العاصمة');
  const timezone =
    String(src.timezone || '').trim() || (countryCode === 'YE' ? 'Asia/Aden' : 'UTC');
  const elevationMeters = parseFiniteNumberOrNull(src.elevationMeters, -500, 9000);
  const lat = parseFiniteNumberOrNull(src.lat, -90, 90);
  const lon = parseFiniteNumberOrNull(src.lon, -180, 180);

  return {
    countryCode,
    city,
    timezone,
    lat,
    lon,
    elevationMeters
  };
}

function formatMarketChange(rawChange) {
  if (rawChange === undefined || rawChange === null || String(rawChange).trim() === '') {
    return { delta: 0, direction: 'flat', symbol: '•', label: '0.00%' };
  }
  const cleanedStr = toAsciiDigits(rawChange).replace(/%/g, '').trim();
  const num = Number(cleanedStr);
  if (!Number.isFinite(num)) {
    return { delta: 0, direction: 'flat', symbol: '•', label: '0.00%' };
  }
  if (num > 0) {
    return { delta: num, direction: 'up', symbol: '▲', label: `+${num.toFixed(2)}%` };
  }
  if (num < 0) {
    return { delta: num, direction: 'down', symbol: '▼', label: `${num.toFixed(2)}%` };
  }
  return { delta: 0, direction: 'flat', symbol: '•', label: '0.00%' };
}

function buildGlobalMarketSnapshot(items = []) {
  const list = Array.isArray(items) ? items : [];
  return {
    updatedAt: new Date().toISOString(),
    markets: list
      .filter((entry) => entry && typeof entry === 'object')
      .map((entry) => {
        const rawPct = entry.changePercent !== undefined ? entry.changePercent : entry.change;
        const trend = formatMarketChange(rawPct);
        const parsedPrice = parseFiniteNumberOrNull(entry.price, 0);
        return {
          symbol: String(entry.symbol || '').trim().toUpperCase().slice(0, 24),
          name: String(entry.name || '').trim().slice(0, 120),
          price: parsedPrice !== null ? parsedPrice : (entry.price ?? null),
          currency: String(entry.currency || 'USD').trim().toUpperCase().slice(0, 12) || 'USD',
          direction: trend.direction,
          indicator: trend.symbol,
          changeLabel: trend.label
        };
      })
  };
}

function buildComprehensiveWeatherSnapshot(regionInput = {}, weatherInput = {}) {
  const region = normalizeRegionContext(regionInput);
  const w = weatherInput && typeof weatherInput === 'object' ? weatherInput : {};
  const temperatureC = parseFiniteNumberOrNull(w.temperatureC, -90, 70);
  const humidityPercent = parseFiniteNumberOrNull(w.humidityPercent, 0, 100);
  const windKmh = parseFiniteNumberOrNull(w.windKmh, 0, 500);
  const altitudeMeters =
    parseFiniteNumberOrNull(w.altitudeMeters, -500, 9000) ?? region.elevationMeters;
  const waveHeightMeters = parseFiniteNumberOrNull(w.waveHeightMeters, 0, 50);

  return {
    updatedAt: new Date().toISOString(),
    region,
    atmosphere: {
      summary: String(w.summary || '').trim(),
      temperatureC: temperatureC !== null ? temperatureC : (w.temperatureC ?? null),
      humidityPercent: humidityPercent !== null ? humidityPercent : (w.humidityPercent ?? null),
      windKmh: windKmh !== null ? windKmh : (w.windKmh ?? null),
      altitudeMeters
    },
    marineAndTide: {
      seaState: String(w.seaState || '').trim(),
      waveHeightMeters: waveHeightMeters !== null ? waveHeightMeters : (w.waveHeightMeters ?? null),
      tideStatus: String(w.tideStatus || '').trim(),
      nextHighTide: String(w.nextHighTide || '').trim(),
      nextLowTide: String(w.nextLowTide || '').trim()
    }
  };
}

function normalizePrayerClock(rawClock) {
  const clean = toAsciiDigits(rawClock).trim();
  if (!clean) return '--:--';
  const match = clean.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return clean;
  let hours = Number(match[1]);
  const mins = Number(match[2]);
  const meridiem = (match[3] || '').toUpperCase();

  if (!Number.isFinite(hours) || !Number.isFinite(mins) || mins < 0 || mins > 59) {
    return clean;
  }
  if (meridiem) {
    if (hours < 1 || hours > 12) return clean;
    if (meridiem === 'PM' && hours < 12) hours += 12;
    if (meridiem === 'AM' && hours === 12) hours = 0;
  } else if (hours < 0 || hours > 23) {
    return clean;
  }

  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

function buildPrayerTimesSnapshot(regionInput = {}, timingsInput = {}) {
  const region = normalizeRegionContext(regionInput);
  const t = timingsInput && typeof timingsInput === 'object' ? timingsInput : {};
  return {
    updatedAt: new Date().toISOString(),
    region: {
      countryCode: region.countryCode,
      city: region.city,
      timezone: region.timezone
    },
    prayers: {
      fajr: normalizePrayerClock(t.fajr),
      dhuhr: normalizePrayerClock(t.dhuhr),
      asr: normalizePrayerClock(t.asr),
      maghrib: normalizePrayerClock(t.maghrib),
      isha: normalizePrayerClock(t.isha)
    }
  };
}

function buildRadioDirectory(customPrimary = [], customPartnerFm = []) {
  const validPrimary = Array.isArray(customPrimary)
    ? customPrimary.filter((ch) => ch && typeof ch === 'object')
    : [];
  const validPartnerFm = Array.isArray(customPartnerFm)
    ? customPartnerFm.filter((ch) => ch && typeof ch === 'object')
    : [];

  const primaryChannels = validPrimary.length
    ? validPrimary.map((ch) => Object.assign({}, ch))
    : DEFAULT_RADIO_CHANNELS.map((ch) => Object.assign({}, ch));
  const partnerFmChannels = validPartnerFm.length
    ? validPartnerFm.map((ch) => Object.assign({}, ch))
    : DEFAULT_PARTNER_FM_CHANNELS.map((ch) => Object.assign({}, ch));

  return {
    primaryChannels,
    partnerFmChannels
  };
}

module.exports = {
  DEFAULT_RADIO_CHANNELS,
  DEFAULT_PARTNER_FM_CHANNELS,
  normalizeRegionContext,
  formatMarketChange,
  buildGlobalMarketSnapshot,
  buildComprehensiveWeatherSnapshot,
  buildPrayerTimesSnapshot,
  buildRadioDirectory
};
