(() => {
  'use strict';

  const STORAGE_REGION_KEY = 'sanad_global_region_v2';
  const SESSION_V4_KEY = 'sanad_permanent_session_v4';
  const AUTO_REFRESH_MS = 15 * 60 * 1000;
  const CLOCK_TICK_MS = 30 * 1000;

  const WORLD_REGIONS = [
    { code: 'YE', label: 'اليمن -- صنعاء / عدن / عتق / السواحل', city: 'صنعاء', timezone: 'Asia/Aden' },
    { code: 'SA', label: 'السعودية -- الرياض / جدة', city: 'الرياض', timezone: 'Asia/Riyadh' },
    { code: 'AE', label: 'الإمارات -- دبي / أبوظبي', city: 'دبي', timezone: 'Asia/Dubai' },
    { code: 'QA', label: 'قطر -- الدوحة', city: 'الدوحة', timezone: 'Asia/Qatar' },
    { code: 'KW', label: 'الكويت -- مدينة الكويت', city: 'الكويت', timezone: 'Asia/Kuwait' },
    { code: 'OM', label: 'عُمان -- مسقط / صلالة', city: 'مسقط', timezone: 'Asia/Muscat' },
    { code: 'EG', label: 'مصر -- القاهرة / الإسكندرية', city: 'القاهرة', timezone: 'Africa/Cairo' },
    { code: 'JO', label: 'الأردن -- عمّان', city: 'عمّان', timezone: 'Asia/Amman' },
    { code: 'LB', label: 'لبنان -- بيروت', city: 'بيروت', timezone: 'Asia/Beirut' },
    { code: 'MA', label: 'المغرب -- الدار البيضاء / الرباط', city: 'الرباط', timezone: 'Africa/Casablanca' },
    { code: 'TR', label: 'تركيا -- إسطنبول / أنقرة', city: 'إسطنبول', timezone: 'Europe/Istanbul' },
    { code: 'GB', label: 'المملكة المتحدة -- لندن', city: 'لندن', timezone: 'Europe/London' },
    { code: 'DE', label: 'ألمانيا -- برلين / فرانكفورت', city: 'برلين', timezone: 'Europe/Berlin' },
    { code: 'FR', label: 'فرنسا -- باريس', city: 'باريس', timezone: 'Europe/Paris' },
    { code: 'IT', label: 'إيطاليا -- روما / ميلانو', city: 'روما', timezone: 'Europe/Rome' },
    { code: 'ES', label: 'إسبانيا -- مدريد / برشلونة', city: 'مدريد', timezone: 'Europe/Madrid' },
    { code: 'US', label: 'الولايات المتحدة -- نيويورك / واشنطن', city: 'نيويورك', timezone: 'America/New_York' },
    { code: 'CA', label: 'كندا -- تورونتو', city: 'تورونتو', timezone: 'America/Toronto' },
    { code: 'BR', label: 'البرازيل -- ساو باولو', city: 'ساو باولو', timezone: 'America/Sao_Paulo' },
    { code: 'CN', label: 'الصين -- بكين / شنغهاي / هونغ كونغ', city: 'بكين', timezone: 'Asia/Shanghai' },
    { code: 'JP', label: 'اليابان -- طوكيو', city: 'طوكيو', timezone: 'Asia/Tokyo' },
    { code: 'KR', label: 'كوريا الجنوبية -- سيول', city: 'سيول', timezone: 'Asia/Seoul' },
    { code: 'SG', label: 'سنغافورة -- سنغافورة', city: 'سنغافورة', timezone: 'Asia/Singapore' },
    { code: 'IN', label: 'الهند -- مومباي / نيودلهي', city: 'مومباي', timezone: 'Asia/Kolkata' },
    { code: 'MY', label: 'ماليزيا -- كوالالمبور', city: 'كوالالمبور', timezone: 'Asia/Kuala_Lumpur' },
    { code: 'ID', label: 'إندونيسيا -- جاكرتا', city: 'جاكرتا', timezone: 'Asia/Jakarta' },
    { code: 'ZA', label: 'جنوب أفريقيا -- جوهانسبرغ / كيب تاون', city: 'جوهانسبرغ', timezone: 'Africa/Johannesburg' },
    { code: 'AU', label: 'أستراليا -- سيدني', city: 'سيدني', timezone: 'Australia/Sydney' },
    { code: 'GLB', label: 'العالم -- المرجع الدولي الموحّد', city: 'العالم', timezone: 'UTC' }
  ];

  const CITY_PRESET_MAP = {
    'عتق': { code: 'YE', timezone: 'Asia/Aden', temp: 27, hum: 46, wind: 14, alt: 1140, wave: 1.4, sea: 'بحر العرب وسواحل شبوة', prayers: { fajr: '05:06', dhuhr: '11:48', asr: '14:56', maghrib: '17:16', isha: '18:32' } },
    'ataq': { code: 'YE', timezone: 'Asia/Aden', temp: 27, hum: 46, wind: 14, alt: 1140, wave: 1.4, sea: 'بحر العرب وسواحل شبوة', prayers: { fajr: '05:06', dhuhr: '11:48', asr: '14:56', maghrib: '17:16', isha: '18:32' } },
    'عدن': { code: 'YE', timezone: 'Asia/Aden', temp: 28, hum: 71, wind: 16, alt: 10, wave: 1.4, sea: 'خليج عدن وباب المندب', prayers: { fajr: '05:12', dhuhr: '11:54', asr: '15:02', maghrib: '17:22', isha: '18:38' } },
    'aden': { code: 'YE', timezone: 'Asia/Aden', temp: 28, hum: 71, wind: 16, alt: 10, wave: 1.4, sea: 'خليج عدن وباب المندب', prayers: { fajr: '05:12', dhuhr: '11:54', asr: '15:02', maghrib: '17:22', isha: '18:38' } },
    'صنعاء': { code: 'YE', timezone: 'Asia/Aden', temp: 19, hum: 40, wind: 12, alt: 2250, wave: 1.2, sea: 'البحر الأحمر وخليج عدن (مرتفعات)', prayers: { fajr: '05:18', dhuhr: '12:02', asr: '15:08', maghrib: '17:28', isha: '18:45' } },
    'sanaa': { code: 'YE', timezone: 'Asia/Aden', temp: 19, hum: 40, wind: 12, alt: 2250, wave: 1.2, sea: 'البحر الأحمر وخليج عدن (مرتفعات)', prayers: { fajr: '05:18', dhuhr: '12:02', asr: '15:08', maghrib: '17:28', isha: '18:45' } },
    'المكلا': { code: 'YE', timezone: 'Asia/Aden', temp: 27, hum: 68, wind: 15, alt: 12, wave: 1.5, sea: 'بحر العرب وسواحل حضرموت', prayers: { fajr: '04:58', dhuhr: '11:42', asr: '14:48', maghrib: '17:08', isha: '18:24' } },
    'سيئون': { code: 'YE', timezone: 'Asia/Aden', temp: 24, hum: 34, wind: 13, alt: 720, wave: 1.3, sea: 'بحر العرب ووادي حضرموت', prayers: { fajr: '05:00', dhuhr: '11:44', asr: '14:50', maghrib: '17:10', isha: '18:26' } },
    'مأرب': { code: 'YE', timezone: 'Asia/Aden', temp: 23, hum: 36, wind: 15, alt: 1100, wave: 1.3, sea: 'البحر الأحمر وخليج عدن', prayers: { fajr: '05:12', dhuhr: '11:56', asr: '15:02', maghrib: '17:22', isha: '18:38' } },
    'الحديدة': { code: 'YE', timezone: 'Asia/Aden', temp: 30, hum: 74, wind: 17, alt: 8, wave: 1.3, sea: 'البحر الأحمر وسواحل تهامة', prayers: { fajr: '05:25', dhuhr: '12:08', asr: '15:14', maghrib: '17:34', isha: '18:50' } },
    'تعز': { code: 'YE', timezone: 'Asia/Aden', temp: 21, hum: 52, wind: 14, alt: 1400, wave: 1.3, sea: 'البحر الأحمر وباب المندب', prayers: { fajr: '05:16', dhuhr: '11:59', asr: '15:06', maghrib: '17:26', isha: '18:42' } },
    'الرياض': { code: 'SA', timezone: 'Asia/Riyadh', temp: 24, hum: 32, wind: 14, alt: 612, wave: 1.1, sea: 'الخليج العربي والبحر الأحمر', prayers: { fajr: '05:06', dhuhr: '11:46', asr: '14:42', maghrib: '16:58', isha: '18:28' } },
    'جدة': { code: 'SA', timezone: 'Asia/Riyadh', temp: 28, hum: 64, wind: 15, alt: 15, wave: 1.2, sea: 'البحر الأحمر', prayers: { fajr: '05:36', dhuhr: '12:20', asr: '15:18', maghrib: '17:35', isha: '19:05' } },
    'دبي': { code: 'AE', timezone: 'Asia/Dubai', temp: 27, hum: 56, wind: 15, alt: 5, wave: 1.1, sea: 'الخليج العربي ومضيق هرمز', prayers: { fajr: '05:32', dhuhr: '12:14', asr: '15:12', maghrib: '17:28', isha: '18:48' } },
    'أبوظبي': { code: 'AE', timezone: 'Asia/Dubai', temp: 26, hum: 58, wind: 14, alt: 7, wave: 1.1, sea: 'الخليج العربي', prayers: { fajr: '05:36', dhuhr: '12:18', asr: '15:16', maghrib: '17:32', isha: '18:52' } },
    'الدوحة': { code: 'QA', timezone: 'Asia/Qatar', temp: 26, hum: 59, wind: 14, alt: 10, wave: 1.1, sea: 'الخليج العربي', prayers: { fajr: '05:04', dhuhr: '11:42', asr: '14:36', maghrib: '16:52', isha: '18:22' } },
    'الكويت': { code: 'KW', timezone: 'Asia/Kuwait', temp: 22, hum: 48, wind: 16, alt: 12, wave: 1.2, sea: 'شمال الخليج العربي', prayers: { fajr: '05:14', dhuhr: '11:48', asr: '14:38', maghrib: '16:54', isha: '18:16' } },
    'مسقط': { code: 'OM', timezone: 'Asia/Muscat', temp: 27, hum: 61, wind: 13, alt: 14, wave: 1.3, sea: 'بحر عُمان وخليج عُمان', prayers: { fajr: '05:18', dhuhr: '12:02', asr: '15:02', maghrib: '17:18', isha: '18:36' } },
    'القاهرة': { code: 'EG', timezone: 'Africa/Cairo', temp: 22, hum: 49, wind: 13, alt: 23, wave: 1.2, sea: 'البحر المتوسط والبحر الأحمر', prayers: { fajr: '05:06', dhuhr: '11:46', asr: '14:34', maghrib: '16:54', isha: '18:16' } },
    'عمّان': { code: 'JO', timezone: 'Asia/Amman', temp: 16, hum: 62, wind: 15, alt: 800, wave: 1.3, sea: 'البحر المتوسط والبحر الأحمر', prayers: { fajr: '05:04', dhuhr: '11:36', asr: '14:18', maghrib: '16:36', isha: '17:58' } },
    'بيروت': { code: 'LB', timezone: 'Asia/Beirut', temp: 19, hum: 66, wind: 14, alt: 20, wave: 1.4, sea: 'شرق البحر الأبيض المتوسط', prayers: { fajr: '05:02', dhuhr: '11:36', asr: '14:16', maghrib: '16:34', isha: '17:56' } },
    'الرباط': { code: 'MA', timezone: 'Africa/Casablanca', temp: 18, hum: 67, wind: 16, alt: 75, wave: 1.6, sea: 'المحيط الأطلسي ومضيق جبل طارق', prayers: { fajr: '06:14', dhuhr: '12:24', asr: '14:58', maghrib: '17:18', isha: '18:42' } },
    'إسطنبول': { code: 'TR', timezone: 'Europe/Istanbul', temp: 13, hum: 70, wind: 18, alt: 40, wave: 1.5, sea: 'مضيق البوسفور وبحر مرمرة والبحر الأسود', prayers: { fajr: '06:18', dhuhr: '13:02', asr: '15:24', maghrib: '17:36', isha: '18:58' } },
    'لندن': { code: 'GB', timezone: 'Europe/London', temp: 13, hum: 72, wind: 18, alt: 35, wave: 1.6, sea: 'بحر الشمال والقناة الإنجليزية', prayers: { fajr: '05:52', dhuhr: '11:50', asr: '13:58', maghrib: '15:52', isha: '17:35' } },
    'london': { code: 'GB', timezone: 'Europe/London', temp: 13, hum: 72, wind: 18, alt: 35, wave: 1.6, sea: 'بحر الشمال والقناة الإنجليزية', prayers: { fajr: '05:52', dhuhr: '11:50', asr: '13:58', maghrib: '15:52', isha: '17:35' } },
    'باريس': { code: 'FR', timezone: 'Europe/Paris', temp: 12, hum: 68, wind: 14, alt: 65, wave: 1.3, sea: 'حوض السين والأطلسي الأوروبي', prayers: { fajr: '06:22', dhuhr: '12:24', asr: '14:38', maghrib: '16:54', isha: '18:32' } },
    'paris': { code: 'FR', timezone: 'Europe/Paris', temp: 12, hum: 68, wind: 14, alt: 65, wave: 1.3, sea: 'حوض السين والأطلسي الأوروبي', prayers: { fajr: '06:22', dhuhr: '12:24', asr: '14:38', maghrib: '16:54', isha: '18:32' } },
    'برلين': { code: 'DE', timezone: 'Europe/Berlin', temp: 9, hum: 74, wind: 17, alt: 45, wave: 1.4, sea: 'بحر البلطيق والشمال الأوروبي', prayers: { fajr: '06:15', dhuhr: '11:52', asr: '13:52', maghrib: '15:56', isha: '17:42' } },
    'berlin': { code: 'DE', timezone: 'Europe/Berlin', temp: 9, hum: 74, wind: 17, alt: 45, wave: 1.4, sea: 'بحر البلطيق والشمال الأوروبي', prayers: { fajr: '06:15', dhuhr: '11:52', asr: '13:52', maghrib: '15:56', isha: '17:42' } },
    'روما': { code: 'IT', timezone: 'Europe/Rome', temp: 15, hum: 65, wind: 13, alt: 21, wave: 1.3, sea: 'البحر التيراني والبحر المتوسط', prayers: { fajr: '05:34', dhuhr: '11:52', asr: '14:12', maghrib: '16:36', isha: '18:10' } },
    'مدريد': { code: 'ES', timezone: 'Europe/Madrid', temp: 12, hum: 58, wind: 15, alt: 667, wave: 1.4, sea: 'المحيط الأطلسي والبحر المتوسط', prayers: { fajr: '06:18', dhuhr: '12:36', asr: '14:56', maghrib: '17:20', isha: '18:52' } },
    'نيويورك': { code: 'US', timezone: 'America/New_York', temp: 14, hum: 61, wind: 16, alt: 25, wave: 1.5, sea: 'الساحل الأطلسي الأمريكي', prayers: { fajr: '05:38', dhuhr: '11:42', asr: '14:10', maghrib: '16:28', isha: '17:50' } },
    'new york': { code: 'US', timezone: 'America/New_York', temp: 14, hum: 61, wind: 16, alt: 25, wave: 1.5, sea: 'الساحل الأطلسي الأمريكي', prayers: { fajr: '05:38', dhuhr: '11:42', asr: '14:10', maghrib: '16:28', isha: '17:50' } },
    'بكين': { code: 'CN', timezone: 'Asia/Shanghai', temp: 11, hum: 44, wind: 15, alt: 55, wave: 1.2, sea: 'بحر بوهاي والشرق الآسيوي', prayers: { fajr: '05:32', dhuhr: '11:56', asr: '14:25', maghrib: '16:48', isha: '18:12' } },
    'beijing': { code: 'CN', timezone: 'Asia/Shanghai', temp: 11, hum: 44, wind: 15, alt: 55, wave: 1.2, sea: 'بحر بوهاي والشرق الآسيوي', prayers: { fajr: '05:32', dhuhr: '11:56', asr: '14:25', maghrib: '16:48', isha: '18:12' } },
    'طوكيو': { code: 'JP', timezone: 'Asia/Tokyo', temp: 16, hum: 58, wind: 12, alt: 40, wave: 1.4, sea: 'خليج طوكيو والمحيط الهادئ', prayers: { fajr: '05:08', dhuhr: '11:28', asr: '14:12', maghrib: '16:28', isha: '17:52' } },
    'tokyo': { code: 'JP', timezone: 'Asia/Tokyo', temp: 16, hum: 58, wind: 12, alt: 40, wave: 1.4, sea: 'خليج طوكيو والمحيط الهادئ', prayers: { fajr: '05:08', dhuhr: '11:28', asr: '14:12', maghrib: '16:28', isha: '17:52' } },
    'سيول': { code: 'KR', timezone: 'Asia/Seoul', temp: 10, hum: 52, wind: 14, alt: 38, wave: 1.3, sea: 'البحر الأصفر وبحر اليابان', prayers: { fajr: '05:54', dhuhr: '12:12', asr: '14:46', maghrib: '17:12', isha: '18:36' } },
    'سنغافورة': { code: 'SG', timezone: 'Asia/Singapore', temp: 31, hum: 79, wind: 11, alt: 15, wave: 1.0, sea: 'مضيق سنغافورة ومضيق ملقا', prayers: { fajr: '05:36', dhuhr: '12:52', asr: '16:14', maghrib: '18:56', isha: '20:10' } },
    'مومباي': { code: 'IN', timezone: 'Asia/Kolkata', temp: 29, hum: 69, wind: 13, alt: 14, wave: 1.2, sea: 'بحر العرب والساحل الغربي', prayers: { fajr: '05:38', dhuhr: '12:22', asr: '15:32', maghrib: '18:01', isha: '19:15' } },
    'mumbai': { code: 'IN', timezone: 'Asia/Kolkata', temp: 29, hum: 69, wind: 13, alt: 14, wave: 1.2, sea: 'بحر العرب والساحل الغربي', prayers: { fajr: '05:38', dhuhr: '12:22', asr: '15:32', maghrib: '18:01', isha: '19:15' } },
    'كوالالمبور': { code: 'MY', timezone: 'Asia/Kuala_Lumpur', temp: 30, hum: 78, wind: 10, alt: 50, wave: 1.0, sea: 'مضيق ملقا وبحر الصين الجنوبي', prayers: { fajr: '05:48', dhuhr: '13:04', asr: '16:26', maghrib: '19:14', isha: '20:26' } },
    'جاكرتا': { code: 'ID', timezone: 'Asia/Jakarta', temp: 30, hum: 76, wind: 12, alt: 16, wave: 1.1, sea: 'بحر جاوة ومضيق سوندا', prayers: { fajr: '04:22', dhuhr: '11:42', asr: '15:04', maghrib: '18:04', isha: '19:18' } },
    'جوهانسبرغ': { code: 'ZA', timezone: 'Africa/Johannesburg', temp: 21, hum: 48, wind: 14, alt: 1753, wave: 1.4, sea: 'المحيط الهندي والأطلسي (إقليمي)', prayers: { fajr: '03:54', dhuhr: '11:52', asr: '15:22', maghrib: '18:50', isha: '20:06' } },
    'سيدني': { code: 'AU', timezone: 'Australia/Sydney', temp: 23, hum: 62, wind: 19, alt: 30, wave: 1.7, sea: 'بحر تسمان والمحيط الهادئ الجنوبي', prayers: { fajr: '04:42', dhuhr: '12:44', asr: '16:12', maghrib: '19:52', isha: '21:14' } },
    'sydney': { code: 'AU', timezone: 'Australia/Sydney', temp: 23, hum: 62, wind: 19, alt: 30, wave: 1.7, sea: 'بحر تسمان والمحيط الهادئ الجنوبي', prayers: { fajr: '04:42', dhuhr: '12:44', asr: '16:12', maghrib: '19:52', isha: '21:14' } }
  };

  function toAsciiDigits(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
  }

  function escapeHtml(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeSet(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (_) {}
  }

  function detectSubscriberBadge() {
    try {
      const winSession =
        typeof window !== 'undefined' && window.SanadSession && typeof window.SanadSession === 'object'
          ? window.SanadSession
          : null;
      if (winSession && typeof winSession.cardNumber === 'string' && /^88\d{6}$/.test(toAsciiDigits(winSession.cardNumber))) {
        return `رقم سند: ${toAsciiDigits(winSession.cardNumber)}`;
      }

      const directSessionRaw = safeGet(SESSION_V4_KEY);
      if (directSessionRaw) {
        const parsed = JSON.parse(directSessionRaw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.privateMode) return 'مشترك منظومة سند';
          const cleanCard = toAsciiDigits(parsed.cardNumber || '');
          if (/^88\d{6}$/.test(cleanCard)) {
            return `رقم سند: ${cleanCard}`;
          }
        }
      }
    } catch (_) {}
    return 'مشترك منظومة سند';
  }

  function isValidTimeZone(tz) {
    if (!tz || typeof tz !== 'string') return false;
    try {
      Intl.DateTimeFormat('en-GB', { timeZone: tz.trim() });
      return true;
    } catch (_) {
      return false;
    }
  }

  function inferSmartRegion(codeInput, cityInput, tzInput) {
    const cleanCity = String(cityInput || '').trim();
    const cityKey = toAsciiDigits(cleanCity).toLowerCase();
    const matchedCity = CITY_PRESET_MAP[cityKey] || null;

    let cleanCode = String(codeInput || (matchedCity && matchedCity.code) || 'YE')
      .trim()
      .toUpperCase()
      .slice(0, 8);
    if (!cleanCode) cleanCode = 'GLB';

    const preset = WORLD_REGIONS.find((r) => r.code === cleanCode) || WORLD_REGIONS[0];
    const resolvedCity = cleanCity || preset.city || 'العالم';
    const candidateTz = String(tzInput || '').trim() || (matchedCity && matchedCity.timezone) || preset.timezone || 'UTC';
    const resolvedTz = isValidTimeZone(candidateTz) ? candidateTz : 'UTC';

    return {
      code: cleanCode,
      city: resolvedCity,
      timezone: resolvedTz
    };
  }

  function getSavedRegion() {
    try {
      const raw = safeGet(STORAGE_REGION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && (parsed.code || parsed.city)) {
          return inferSmartRegion(parsed.code, parsed.city, parsed.timezone);
        }
      }
    } catch (_) {}
    return Object.assign({}, WORLD_REGIONS[0]);
  }

  function formatLocalClock(timezone) {
    const safeTz = isValidTimeZone(timezone) ? timezone : 'UTC';
    try {
      return new Date().toLocaleTimeString('en-GB', {
        timeZone: safeTz,
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (_) {
      return new Date().toISOString().slice(11, 16);
    }
  }

  function buildMarketsForRegion(region, jitterSeed = 0) {
    const jitter = ((jitterSeed % 7) - 3) * 0.15;
    const baseMarkets = [
      { symbol: 'XAU/USD', name: 'الذهب الفوري', price: +(2645.8 + jitter * 8).toFixed(2), currency: 'USD', direction: 'up', indicator: '▲', changeLabel: '+0.64%' },
      { symbol: 'XAG/USD', name: 'الفضة الفورية', price: +(31.15 + jitter * 0.2).toFixed(2), currency: 'USD', direction: 'up', indicator: '▲', changeLabel: '+0.41%' },
      { symbol: 'BRENT', name: 'خام برنت', price: +(73.4 + jitter * 0.6).toFixed(2), currency: 'USD', direction: 'down', indicator: '▼', changeLabel: '-0.42%' },
      { symbol: 'SPX', name: 'S&P 500', price: +(6042.5 + jitter * 12).toFixed(1), currency: 'USD', direction: 'up', indicator: '▲', changeLabel: '+0.38%' },
      { symbol: 'EUR/USD', name: 'اليورو / دولار', price: +(1.084 + jitter * 0.002).toFixed(4), currency: 'USD', direction: 'up', indicator: '▲', changeLabel: '+0.15%' }
    ];

    if (region.code === 'SA') {
      baseMarkets.splice(3, 0, { symbol: 'TASI', name: 'مؤشر تاسي السعودي', price: 11945.2, currency: 'SAR', direction: 'up', indicator: '▲', changeLabel: '+0.52%' });
    } else if (region.code === 'JP' || region.code === 'KR') {
      baseMarkets.splice(3, 0, { symbol: 'NIKKEI', name: 'Nikkei 225', price: 39120.0, currency: 'JPY', direction: 'up', indicator: '▲', changeLabel: '+0.29%' });
    } else if (region.code === 'GB' || region.code === 'DE' || region.code === 'FR') {
      baseMarkets.splice(3, 0, { symbol: 'STOXX50', name: 'Euro Stoxx 50', price: 4935.0, currency: 'EUR', direction: 'up', indicator: '▲', changeLabel: '+0.24%' });
    }

    return {
      updatedAt: new Date().toISOString(),
      marketNote: `مؤشرات عالمية وإقليمية لنطاق ${region.city} (${region.code}) عبر رادار سند`,
      markets: baseMarkets
    };
  }

  function buildSmartGlobalFallback(region, jitterSeed = 0) {
    const key = toAsciiDigits(region.city || '').toLowerCase();
    const cPreset = CITY_PRESET_MAP[key] || null;
    const temp = cPreset ? cPreset.temp : 20;
    const hum = cPreset ? cPreset.hum : 55;
    const wind = cPreset ? cPreset.wind : 15;
    const alt = cPreset ? cPreset.alt : 150;
    const wave = cPreset ? cPreset.wave : 1.3;
    const sea = cPreset ? cPreset.sea : `متابعة بحرية وجوية لنطاق ${region.city}`;
    const prayers = cPreset && cPreset.prayers
      ? cPreset.prayers
      : { fajr: '05:10', dhuhr: '12:05', asr: '15:10', maghrib: '17:30', isha: '18:55' };

    return {
      ok: true,
      region,
      markets: buildMarketsForRegion(region, jitterSeed),
      weather: {
        updatedAt: new Date().toISOString(),
        region,
        atmosphere: {
          summary: `متابعة جوية ذكية لـ ${region.city} (${region.code}) ضمن شبكة سند العالمية`,
          temperatureC: temp,
          humidityPercent: hum,
          windKmh: wind,
          altitudeMeters: alt
        },
        marineAndTide: {
          seaState: sea,
          waveHeightMeters: wave,
          tideStatus: 'رصد مستمر',
          nextHighTide: '09:30',
          nextLowTide: '16:10'
        }
      },
      prayerTimes: {
        updatedAt: new Date().toISOString(),
        region,
        prayers
      },
      radio: {
        primaryChannels: [
          { id: 'sanad-main', name: 'راديو سند -- البث العالمي', frequency: 'GLOBAL WEB / STREAM' },
          { id: 'quran-kareem', name: 'قناة القرآن الكريم -- سند', frequency: 'LIVE STREAM' },
          { id: 'sanad-world-culture', name: 'قناة سند الثقافية والدولية', frequency: 'WORLD STREAM' }
        ],
        partnerFmChannels: [
          { id: 'fm-ye', countryCode: 'YE', countryName: 'اليمن', stationName: 'محطة شريكة معتمدة مع سند', frequency: 'FM --' },
          { id: 'fm-sa', countryCode: 'SA', countryName: 'السعودية', stationName: 'محطة شريكة معتمدة مع سند', frequency: 'FM --' },
          { id: 'fm-gb', countryCode: 'GB', countryName: 'المملكة المتحدة / أوروبا', stationName: 'قناة بث شريكة معتمدة مع سند', frequency: 'FM / DAB' },
          { id: 'fm-us-jp', countryCode: 'GLOBAL', countryName: 'الأمريكتان وآسيا', stationName: 'شراكات بث إقليمية قيد الربط مع سند', frequency: 'STREAM / FM' }
        ]
      }
    };
  }

  function injectStylesOnce() {
    if (document.getElementById('sanadGlobalHubStyles')) return;
    const style = document.createElement('style');
    style.id = 'sanadGlobalHubStyles';
    style.textContent = `
      #sanadGlobalServicesContainer,
      .sgh-box {
        display: block;
        visibility: visible;
        opacity: 1;
        margin: 12px 0;
        padding: 14px;
        border-radius: 14px;
        background: rgba(11, 17, 32, 0.96);
        border: 1px solid rgba(56, 189, 248, 0.36);
        color: #f8fafc;
        direction: rtl;
      }
      #sanadGlobalServicesContainer.sgh-gated-hidden {
        display: none;
      }
      .sgh-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 10px;
      }
      .sgh-title {
        font-size: 15px;
        font-weight: 700;
        color: #f59e0b;
      }
      .sgh-badges {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 6px;
        font-size: 12px;
        color: #cbd5e1;
      }
      .sgh-pill {
        padding: 3px 9px;
        border-radius: 999px;
        background: rgba(56, 189, 248, 0.14);
        border: 1px solid rgba(56, 189, 248, 0.32);
        color: #e0f2fe;
      }
      .sgh-brief {
        margin-bottom: 12px;
        padding: 9px 11px;
        border-radius: 10px;
        background: rgba(245, 158, 11, 0.08);
        border: 1px solid rgba(245, 158, 11, 0.25);
        font-size: 12.5px;
        line-height: 1.6;
        color: #fde68a;
      }
      .sgh-controls {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 12px;
      }
      .sgh-select,
      .sgh-input,
      .sgh-btn {
        padding: 8px 10px;
        border-radius: 9px;
        border: 1px solid rgba(148, 163, 184, 0.35);
        background: rgba(15, 23, 42, 0.95);
        color: #f8fafc;
        font-size: 13px;
        font-family: inherit;
      }
      .sgh-input {
        min-width: 145px;
        flex: 1;
      }
      .sgh-btn {
        background: rgba(2, 132, 199, 0.32);
        border-color: rgba(56, 189, 248, 0.7);
        font-weight: 700;
        cursor: pointer;
      }
      .sgh-btn:disabled {
        opacity: 0.65;
        cursor: wait;
      }
      .sgh-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 10px;
      }
      .sgh-card {
        padding: 11px;
        border-radius: 11px;
        background: rgba(15, 23, 42, 0.88);
        border: 1px solid rgba(148, 163, 184, 0.22);
        font-size: 13px;
        line-height: 1.65;
      }
      .sgh-card-title {
        font-weight: 700;
        color: #7dd3fc;
        margin-bottom: 6px;
        font-size: 13.5px;
      }
      .sgh-market-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 5px 0;
        border-bottom: 1px dashed rgba(148, 163, 184, 0.16);
      }
      .sgh-market-row:last-child {
        border-bottom: 0;
      }
      .sgh-trend-up {
        color: #7dd3fc;
        font-weight: 700;
      }
      .sgh-trend-down {
        color: #f59e0b;
        font-weight: 700;
      }
      .sgh-trend-flat {
        color: #cbd5e1;
      }
      .sgh-fm-section {
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid rgba(148, 163, 184, 0.22);
      }
      .sgh-fm-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
        gap: 8px;
        margin-top: 8px;
      }
      .sgh-fm-item {
        padding: 9px 10px;
        border-radius: 9px;
        background: rgba(212, 175, 55, 0.09);
        border: 1px solid rgba(212, 175, 55, 0.3);
        font-size: 12.5px;
        line-height: 1.55;
      }
      .sgh-footer {
        margin-top: 10px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 6px;
        font-size: 11.5px;
        color: #94a3b8;
      }
    `;
    document.head.appendChild(style);
  }

  function isWorkspaceReadyForHub() {
    const workspace = document.getElementById('workspace-box');
    const onboarding = document.getElementById('onboarding-box');
    if (workspace) {
      return !workspace.classList.contains('hidden');
    }
    if (onboarding) {
      return onboarding.classList.contains('hidden');
    }
    return true;
  }

  function syncHubGateVisibility() {
    const host = document.getElementById('sanadGlobalServicesContainer');
    if (!host) return;
    const ready = isWorkspaceReadyForHub();
    host.classList.toggle('sgh-gated-hidden', !ready);
    if (ready) {
      const subBadge = document.getElementById('sghSubscriberBadge');
      if (subBadge) subBadge.textContent = detectSubscriberBadge();
    }
  }

  function ensureHostContainer() {
    let host = document.getElementById('sanadGlobalServicesContainer');
    if (host) {
      host.classList.add('sgh-box');
      syncHubGateVisibility();
      return host;
    }

    const targetParent =
      document.getElementById('tab-market') ||
      document.getElementById('ai-scroll-container') ||
      document.getElementById('tab-ai') ||
      document.getElementById('workspace-box') ||
      document.querySelector('[data-panel="ai"]') ||
      document.querySelector('[data-tab-panel="ai"]') ||
      document.querySelector('main') ||
      document.body;

    host = document.createElement('section');
    host.id = 'sanadGlobalServicesContainer';
    host.className = 'sgh-box';
    host.setAttribute('aria-label', 'رادار سند العالمي للبورصة والطقس ومواقيت الصلاة وترددات الراديو');
    targetParent.appendChild(host);
    syncHubGateVisibility();
    return host;
  }

  function buildHubSkeleton(host, region) {
    const subscriberTag = detectSubscriberBadge();
    const hasPresetOption = WORLD_REGIONS.some((r) => r.code === region.code);
    const localClock = formatLocalClock(region.timezone);

    host.innerHTML = `
      <div class="sgh-head">
        <span class="sgh-title">رادار سند العالمي الذكي · البورصة، الطقس، الصلاة، وترددات الراديو</span>
        <div class="sgh-badges">
          <span class="sgh-pill" id="sghSubscriberBadge">${escapeHtml(subscriberTag)}</span>
          <span id="sghRegionBadge">${escapeHtml(`${region.code} · ${region.city} · ${localClock}`)}</span>
        </div>
      </div>
      <div class="sgh-brief" id="sghSmartBrief">
        تغطية عالمية ذكية من منظومة <strong>سند</strong> لنطاق <strong>${escapeHtml(region.city)}</strong> (${escapeHtml(region.timezone || 'UTC')}) لمتابعة الأسواق العالمية، وحالة الطقس والبحار، ومواقيت الصلاة، وإذاعة سند والترددات المتعاقدة.
      </div>
      <div class="sgh-controls">
        <select id="sghRegionSelect" class="sgh-select" aria-label="اختيار الدولة أو النطاق العالمي">
          ${WORLD_REGIONS.map(
            (r) =>
              `<option value="${escapeHtml(r.code)}" ${r.code === region.code ? 'selected' : ''}>${escapeHtml(r.label)}</option>`
          ).join('')}
          ${!hasPresetOption ? `<option value="${escapeHtml(region.code)}" selected>${escapeHtml(`${region.code} -- ${region.city}`)}</option>` : ''}
        </select>
        <input id="sghCityInput" class="sgh-input" type="text" value="${escapeHtml(region.city || '')}" placeholder="أي مدينة أو دولة في العالم (مثلاً: عتق، لندن، طوكيو)..." />
        <input id="sghTzInput" class="sgh-input" style="max-width:165px;" type="text" value="${escapeHtml(region.timezone || '')}" placeholder="المنطقة الزمنية (Asia/Aden / UTC)..." />
        <button id="sghRefreshBtn" class="sgh-btn" type="button">تحديث عالمي</button>
      </div>
      <div class="sgh-grid">
        <div class="sgh-card" id="sghMarketsCard">
          <div class="sgh-card-title">البورصة العالمية والأسواق عبر سند</div>
          <div id="sghMarketsBody" style="color:#cbd5e1;">جارٍ تجهيز المؤشرات العالمية...</div>
        </div>
        <div class="sgh-card" id="sghWeatherCard">
          <div class="sgh-card-title">طقس سند العالمي والارتفاع والبحار</div>
          <div id="sghWeatherBody" style="color:#cbd5e1;">جارٍ تجهيز النشرة الجوية...</div>
        </div>
        <div class="sgh-card" id="sghPrayerCard">
          <div class="sgh-card-title">مواقيت الصلاة حسب النطاق المختار</div>
          <div id="sghPrayerBody" style="color:#cbd5e1;">جارٍ ضبط المواقيت...</div>
        </div>
        <div class="sgh-card" id="sghPrimaryRadioCard">
          <div class="sgh-card-title">منصة إذاعة سند والبث العالمي</div>
          <div id="sghPrimaryRadioBody" style="color:#cbd5e1;">جارٍ تحميل قنوات سند...</div>
        </div>
      </div>
      <div class="sgh-fm-section">
        <div class="sgh-card-title">قنوات الراديو المتعاقدة وترددات FM عبر العالم</div>
        <div id="sghPartnerFmBody" class="sgh-fm-grid" style="color:#cbd5e1;">جارٍ تحميل الترددات المتعاقدة...</div>
      </div>
      <div class="sgh-footer">
        <span>منظومة سند للتقنية والاتصالات والأنظمة الذكية -- تغطية عالمية لمشتركي سند</span>
        <span id="sghLastSync">المزامنة: قيد التحديث</span>
      </div>
    `;
  }

  function refreshRegionClockBadge() {
    const badge = document.getElementById('sghRegionBadge');
    if (!badge) return;
    const region = getSavedRegion();
    badge.textContent = `${region.code} · ${region.city} · ${formatLocalClock(region.timezone)}`;
  }

  function renderHubData(payload, fallbackRegion) {
    if (!payload || !payload.ok) return;

    const regionInfo = Object.assign({}, fallbackRegion || {}, payload.region || {});
    const cityText = regionInfo.city || 'العالم';
    const codeText = regionInfo.code || 'GLB';
    const tzText = regionInfo.timezone || 'UTC';
    const localClock = formatLocalClock(tzText);

    const badge = document.getElementById('sghRegionBadge');
    if (badge) {
      badge.textContent = `${codeText} · ${cityText} · ${localClock}`;
    }

    const subBadge = document.getElementById('sghSubscriberBadge');
    if (subBadge) {
      subBadge.textContent = detectSubscriberBadge();
    }

    const atm = (payload.weather && payload.weather.atmosphere) || {};
    const mar = (payload.weather && payload.weather.marineAndTide) || {};
    const prayers = (payload.prayerTimes && payload.prayerTimes.prayers) || {};
    const briefEl = document.getElementById('sghSmartBrief');
    if (briefEl) {
      const tempPart = atm.temperatureC !== null && atm.temperatureC !== undefined ? `، الحرارة ${atm.temperatureC}°C` : '';
      const maghribPart = prayers.maghrib && prayers.maghrib !== '--:--' ? `، المغرب ${prayers.maghrib}` : '';
      briefEl.innerHTML = `تقرير <strong>سند</strong> الذكي لنطاق <strong>${escapeHtml(cityText)}</strong> (${escapeHtml(codeText)} · ${escapeHtml(tzText)}): ${escapeHtml(atm.summary || 'متابعة عالمية مستمرة للطقس والأسواق والإذاعة')}${escapeHtml(tempPart)}${escapeHtml(maghribPart)}.`;
    }

    const marketsBody = document.getElementById('sghMarketsBody');
    if (marketsBody && payload.markets && Array.isArray(payload.markets.markets)) {
      const noteHtml = payload.markets.marketNote
        ? `<div style="margin-bottom:6px;color:#fde68a;font-size:12px;">${escapeHtml(payload.markets.marketNote)}</div>`
        : '';
      const rowsHtml = payload.markets.markets
        .map((m) => {
          const cls =
            m.direction === 'up'
              ? 'sgh-trend-up'
              : m.direction === 'down'
                ? 'sgh-trend-down'
                : 'sgh-trend-flat';
          return `
            <div class="sgh-market-row">
              <span><strong>${escapeHtml(m.name || m.symbol)}</strong> <small style="color:#94a3b8;">(${escapeHtml(m.symbol)})</small></span>
              <span>${escapeHtml(m.price ?? '-')} ${escapeHtml(m.currency || '')} <span class="${cls}">${escapeHtml(m.indicator || '')} ${escapeHtml(m.changeLabel || '')}</span></span>
            </div>
          `;
        })
        .join('');
      marketsBody.innerHTML = noteHtml + rowsHtml;
    }

    const weatherBody = document.getElementById('sghWeatherBody');
    if (weatherBody && payload.weather) {
      weatherBody.innerHTML = `
        <div><strong>الحالة:</strong> ${escapeHtml(atm.summary || '-')}</div>
        <div><strong>الحرارة / الرطوبة:</strong> ${escapeHtml(atm.temperatureC ?? '-')}°C · ${escapeHtml(atm.humidityPercent ?? '-')}%</div>
        <div><strong>الرياح / الارتفاع:</strong> ${escapeHtml(atm.windKmh ?? '-')} كم/س · ${escapeHtml(atm.altitudeMeters ?? '-')} م</div>
        <div><strong>البحر والمد والجزر:</strong> ${escapeHtml(mar.seaState || '-')} (${escapeHtml(mar.tideStatus || '-')})</div>
        <div><strong>الموج / المد القادم:</strong> ${escapeHtml(mar.waveHeightMeters ?? '-')} م · ${escapeHtml(mar.nextHighTide || '--:--')}</div>
      `;
    }

    const prayerBody = document.getElementById('sghPrayerBody');
    if (prayerBody && payload.prayerTimes && payload.prayerTimes.prayers) {
      const p = payload.prayerTimes.prayers;
      const noonLabel = new Date().getDay() === 5 ? 'الجمعة / الظهر' : 'الظهر';
      prayerBody.innerHTML = `
        <div>الفجر: <strong>${escapeHtml(p.fajr)}</strong> · ${escapeHtml(noonLabel)}: <strong>${escapeHtml(p.dhuhr)}</strong></div>
        <div>العصر: <strong>${escapeHtml(p.asr)}</strong> · المغرب: <strong>${escapeHtml(p.maghrib)}</strong></div>
        <div>العشاء: <strong>${escapeHtml(p.isha)}</strong></div>
      `;
    }

    const primaryRadioBody = document.getElementById('sghPrimaryRadioBody');
    if (primaryRadioBody && payload.radio && Array.isArray(payload.radio.primaryChannels)) {
      primaryRadioBody.innerHTML = payload.radio.primaryChannels
        .map(
          (ch) => `
          <div class="sgh-market-row">
            <span><strong>${escapeHtml(ch.name)}</strong>${ch.streamTitle ? `<div style="font-size:11.5px;color:#cbd5e1;">${escapeHtml(ch.streamTitle)}</div>` : ''}</span>
            <span style="color:#7dd3fc;">${escapeHtml(ch.frequency || 'LIVE')}</span>
          </div>
        `
        )
        .join('');
    }

    const fmBody = document.getElementById('sghPartnerFmBody');
    if (fmBody && payload.radio && Array.isArray(payload.radio.partnerFmChannels)) {
      fmBody.innerHTML = payload.radio.partnerFmChannels
        .map(
          (fm) => `
          <div class="sgh-fm-item">
            <div><strong>${escapeHtml(fm.countryName || fm.countryCode)}</strong> -- <span style="color:#fde68a;">${escapeHtml(fm.frequency || 'FM')}</span></div>
            <div style="color:#cbd5e1;">${escapeHtml(fm.stationName || 'محطة متعاقدة مع سند')}</div>
          </div>
        `
        .join('');
    }

    const syncEl = document.getElementById('sghLastSync');
    if (syncEl) {
      const stamp = String(
        payload.updatedAt || (payload.markets && payload.markets.updatedAt) || new Date().toISOString()
      );
      const timeSlice = stamp.includes('T') ? stamp.slice(11, 19) : stamp;
      syncEl.textContent = `مزامنة سند: ${timeSlice} UTC`;
    }
  }

  let isFetching = false;
  let refreshSeed = 0;
  let onlineListenerBound = false;
  let gateObserverBound = false;

  async function fetchAndRenderHub(region, isManualRefresh = false) {
    const activeRegion = region || getSavedRegion();
    if (!document.getElementById('sghMarketsBody')) {
      const host = ensureHostContainer();
      buildHubSkeleton(host, activeRegion);
      bindControls(activeRegion);
    }

    if (isFetching) return;
    isFetching = true;
    const refreshBtn = document.getElementById('sghRefreshBtn');
    if (refreshBtn) refreshBtn.disabled = true;

    if (isManualRefresh) refreshSeed += 1;
    const fallbackPayload = buildSmartGlobalFallback(activeRegion, refreshSeed);
    renderHubData(fallbackPayload, activeRegion);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      isFetching = false;
      if (refreshBtn) refreshBtn.disabled = false;
      return;
    }

    const params = new URLSearchParams({
      country: activeRegion.code || 'YE',
      city: activeRegion.city || '',
      timezone: activeRegion.timezone || 'UTC'
    });

    try {
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
      const res = await fetch(`/api/services/global-hub?${params.toString()}`, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
        signal: controller ? controller.signal : undefined
      });
      if (timer) clearTimeout(timer);
      if (res && res.ok) {
        const data = await res.json().catch(() => null);
        if (data && data.ok) {
          renderHubData(data, activeRegion);
        }
      }
    } catch (_) {
      // تم عرض البيانات الذكية الفورية مسبقاً دون تعطيل الواجهة
    } finally {
      isFetching = false;
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  function bindControls(initialRegion) {
    const selectEl = document.getElementById('sghRegionSelect');
    const cityEl = document.getElementById('sghCityInput');
    const tzEl = document.getElementById('sghTzInput');
    const refreshBtn = document.getElementById('sghRefreshBtn');

    if (refreshBtn && refreshBtn.dataset.sghBound === '1') return;

    const triggerUpdate = (preferCityTimezone = false, isManualRefresh = false) => {
      const code = (selectEl && selectEl.value) || initialRegion.code || 'YE';
      const preset = WORLD_REGIONS.find((r) => r.code === code) || WORLD_REGIONS[0];
      const typedCity = (cityEl && cityEl.value.trim()) || '';
      const typedTz = (tzEl && tzEl.value.trim()) || '';
      const matchedCity = CITY_PRESET_MAP[toAsciiDigits(typedCity).toLowerCase()] || null;

      const effectiveTz = preferCityTimezone
        ? (matchedCity && matchedCity.timezone) || preset.timezone || 'UTC'
        : typedTz || (matchedCity && matchedCity.timezone) || preset.timezone || 'UTC';

      const nextRegion = inferSmartRegion(
        code,
        typedCity || preset.city,
        effectiveTz
      );

      if (cityEl && !typedCity) cityEl.value = nextRegion.city;
      if (tzEl) tzEl.value = nextRegion.timezone;

      safeSet(STORAGE_REGION_KEY, JSON.stringify(nextRegion));
      refreshRegionClockBadge();
      fetchAndRenderHub(nextRegion, isManualRefresh);
    };

    selectEl?.addEventListener('change', () => {
      const preset = WORLD_REGIONS.find((r) => r.code === selectEl.value);
      if (preset) {
        if (cityEl) cityEl.value = preset.city;
        if (tzEl) tzEl.value = preset.timezone;
      }
      triggerUpdate(true, true);
    });

    cityEl?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        triggerUpdate(true, true);
      }
    });

    tzEl?.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        triggerUpdate(false, true);
      }
    });

    refreshBtn?.addEventListener('click', () => triggerUpdate(false, true));
    if (refreshBtn) refreshBtn.dataset.sghBound = '1';

    if (!onlineListenerBound) {
      onlineListenerBound = true;
      window.addEventListener('online', () => {
        fetchAndRenderHub(getSavedRegion(), false);
      });
    }

    if (!gateObserverBound && typeof MutationObserver !== 'undefined') {
      gateObserverBound = true;
      const workspace = document.getElementById('workspace-box');
      const onboarding = document.getElementById('onboarding-box');
      const obs = new MutationObserver(() => {
        syncHubGateVisibility();
      });
      if (workspace) obs.observe(workspace, { attributes: true, attributeFilter: ['class'] });
      if (onboarding) obs.observe(onboarding, { attributes: true, attributeFilter: ['class'] });
    }

    window.sanadGlobalServices = {
      refresh: () => fetchAndRenderHub(getSavedRegion(), true),
      setRegion: (code, city, timezone) => {
        const nextRegion = inferSmartRegion(code, city, timezone);
        safeSet(STORAGE_REGION_KEY, JSON.stringify(nextRegion));
        if (selectEl) selectEl.value = nextRegion.code;
        if (cityEl) cityEl.value = nextRegion.city;
        if (tzEl) tzEl.value = nextRegion.timezone;
        refreshRegionClockBadge();
        fetchAndRenderHub(nextRegion, true);
      }
    };
  }

  let timersStarted = false;

  function startBackgroundTimers() {
    if (timersStarted) return;
    timersStarted = true;
    setInterval(refreshRegionClockBadge, CLOCK_TICK_MS);
    setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchAndRenderHub(getSavedRegion(), false);
      }
    }, AUTO_REFRESH_MS);
  }

  function initGlobalServicesUi() {
    injectStylesOnce();
    const initialRegion = getSavedRegion();
    const host = ensureHostContainer();
    buildHubSkeleton(host, initialRegion);
    bindControls(initialRegion);
    startBackgroundTimers();
    fetchAndRenderHub(initialRegion, false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGlobalServicesUi);
  } else {
    initGlobalServicesUi();
  }
})();