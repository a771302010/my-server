'use strict';

const DEFAULT_RADIO_CHANNELS = [
  {
    id: 'sanad-main',
    group: 'primary',
    name: 'راديو سند',
    nameEn: 'Sanad Radio',
    country: 'GLOBAL',
    frequency: 'WEB / STREAM',
    streamUrl: '/radio/playlist.json',
    status: 'live'
  },
  {
    id: 'quran-kareem',
    group: 'primary',
    name: 'قناة القرآن الكريم',
    nameEn: 'Holy Quran Channel',
    country: 'GLOBAL',
    frequency: 'LIVE STREAM',
    streamUrl: '',
    status: 'standby'
  },
  {
    id: 'sanad-world-culture',
    group: 'primary',
    name: 'قناة سند الثقافية والدولية',
    nameEn: 'Sanad World & Culture',
    country: 'GLOBAL',
    frequency: 'LIVE STREAM',
    streamUrl: '',
    status: 'standby'
  }
];

const DEFAULT_PARTNER_FM_CHANNELS = [
  {
    id: 'fm-ye-sample',
    group: 'partner_fm',
    countryCode: 'YE',
    countryName: 'اليمن',
    stationName: 'محطة شريكة معتمدة (نموذج اليمن)',
    frequency: 'FM --',
    streamUrl: '',
    contractStatus: 'ready_for_contract'
  },
  {
    id: 'fm-sa-sample',
    group: 'partner_fm',
    countryCode: 'SA',
    countryName: 'السعودية',
    stationName: 'محطة شريكة معتمدة (نموذج السعودية)',
    frequency: 'FM --',
    streamUrl: '',
    contractStatus: 'ready_for_contract'
  },
  {
    id: 'fm-us-sample',
    group: 'partner_fm',
    countryCode: 'US',
    countryName: 'الولايات المتحدة',
    stationName: 'محطة شريكة معتمدة (نموذج أمريكا)',
    frequency: 'FM --',
    streamUrl: '',
    contractStatus: 'ready_for_contract'
  },
  {
    id: 'fm-cn-sample',
    group: 'partner_fm',
    countryCode: 'CN',
    countryName: 'الصين',
    stationName: 'محطة شريكة معتمدة (نموذج الصين)',
    frequency: 'FM --',
    streamUrl: '',
    contractStatus: 'ready_for_contract'
  }
];

function normalizeRegionContext(input = {}) {
  const countryCode = String(input.countryCode || input.country || 'YE')
    .trim()
    .toUpperCase();
  const city = String(input.city || '').trim() || (countryCode === 'YE' ? 'صنعاء' : 'العاصمة');
  const timezone = String(input.timezone || '').trim() || (countryCode === 'YE' ? 'Asia/Aden' : 'UTC');
  const elevationMeters = Number.isFinite(Number(input.elevationMeters))
    ? Number(input.elevationMeters)
    : null;
  const lat = Number.isFinite(Number(input.lat)) ? Number(input.lat) : null;
  const lon = Number.isFinite(Number(input.lon)) ? Number(input.lon) : null;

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
  const num = Number(rawChange);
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
    markets: list.map((entry) => {
      const trend = formatMarketChange(entry.changePercent);
      return {
        symbol: String(entry.symbol || '').trim(),
        name: String(entry.name || '').trim(),
        price: entry.price ?? null,
        currency: String(entry.currency || 'USD').trim(),
        direction: trend.direction,
        indicator: trend.symbol,
        changeLabel: trend.label
      };
    })
  };
}

function buildComprehensiveWeatherSnapshot(regionInput = {}, weatherInput = {}) {
  const region = normalizeRegionContext(regionInput);
  return {
    updatedAt: new Date().toISOString(),
    region,
    atmosphere: {
      summary: String(weatherInput.summary || '').trim(),
      temperatureC: weatherInput.temperatureC ?? null,
      humidityPercent: weatherInput.humidityPercent ?? null,
      windKmh: weatherInput.windKmh ?? null,
      altitudeMeters: weatherInput.altitudeMeters ?? region.elevationMeters
    },
    marineAndTide: {
      seaState: String(weatherInput.seaState || '').trim(),
      waveHeightMeters: weatherInput.waveHeightMeters ?? null,
      tideStatus: String(weatherInput.tideStatus || '').trim(),
      nextHighTide: String(weatherInput.nextHighTide || '').trim(),
      nextLowTide: String(weatherInput.nextLowTide || '').trim()
    }
  };
}

function buildPrayerTimesSnapshot(regionInput = {}, timingsInput = {}) {
  const region = normalizeRegionContext(regionInput);
  return {
    updatedAt: new Date().toISOString(),
    region: {
      countryCode: region.countryCode,
      city: region.city,
      timezone: region.timezone
    },
    prayers: {
      fajr: String(timingsInput.fajr || '--:--').trim(),
      dhuhr: String(timingsInput.dhuhr || '--:--').trim(),
      asr: String(timingsInput.asr || '--:--').trim(),
      maghrib: String(timingsInput.maghrib || '--:--').trim(),
      isha: String(timingsInput.isha || '--:--').trim()
    }
  };
}

function buildRadioDirectory(customPrimary = [], customPartnerFm = []) {
  const primaryChannels =
    Array.isArray(customPrimary) && customPrimary.length
      ? customPrimary
      : DEFAULT_RADIO_CHANNELS;
  const partnerFmChannels =
    Array.isArray(customPartnerFm) && customPartnerFm.length
      ? customPartnerFm
      : DEFAULT_PARTNER_FM_CHANNELS;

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