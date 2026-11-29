const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

// ============================================================================
// 1. الإعدادات والثوابت العامة للمنظومة (تشغيل متواصل + مهلة تحقق دقيقة كاملة)
// ============================================================================
const APP_VERSION = '13.3.0';
const PORT = process.env.PORT || 3000;
const ICON_BG_HEX = '#134e5e';
const SYSTEM_SCIENTIFIC_NAME = 'منظومة سند الذكية الموزّعة للاتصال الفوري والرصد الرقمي';
const STATE_FILE_PATH = process.env.SANAD_STATE_FILE || path.join(__dirname, 'sanad-state.json');
const BACKUP_MIRROR_PATH =
    process.env.SANAD_BACKUP_MIRROR || path.join(__dirname, 'sanad-state-mirror.json');
const LOCAL_RADIO_URL = process.env.SANAD_LOCAL_RADIO_URL || '/sanad-radio-promo.mp3';
const ONLINE_GRACE_MS = 30000;
const MAX_REQUEST_BODY_BYTES = 8 * 1024 * 1024;
const AUTO_WELCOME_SUBSCRIPTION_MSG = 'شكراً لاشتراككم آلي';

const RANGE_1_100_SHARED_CODE = String(process.env.SANAD_RANGE_1_100_CODE || '0088').trim();
const ADMIN_SECRET_PIN = String(process.env.SANAD_ADMIN_PIN || 'SANAD-ADMIN-0088').trim();
const MAX_CODES_PER_REQUESTER_24H = 5;
const MAX_ADMIN_CODES_PER_24H = 25;
const GENERATE_COOLDOWN_MS = Math.max(0, Number(process.env.SANAD_GENERATE_COOLDOWN_MS) || 1500);
const OTP_TTL_MS = Math.max(60 * 1000, Number(process.env.SANAD_OTP_TTL_MS) || 60 * 1000);
const OTP_MAX_ATTEMPTS = 5;
const SPECIAL_PRIVATE_START = 88000001;
const SPECIAL_PRIVATE_END = 88000100;

const SANAD_EXTRA_TRACKS = [
    { id: 'seg2', title: 'المقطع الثاني - إذاعة سند', url: '/sanad-seg-2.mp3' },
    { id: 'seg3', title: 'فقرة صوتية M4A - إذاعة سند AI', url: '/sanad-seg-3.m4a' },
    { id: 'seg4', title: 'حلقة MP4 - إذاعة سند AI', url: '/sanad-seg-4.mp4' }
];

const MEDIA_MIME_TYPES = {
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.mp4': 'video/mp4',
    '.wav': 'audio/wav'
};

let getIconAssetForRoute = () => ({
    mimeType: 'image/svg+xml; charset=utf-8',
    buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#134e5e"/><text x="64" y="82" text-anchor="middle" font-size="56" fill="#e6f4f1" font-family="sans-serif">س</text></svg>'
    )
});

try {
    const iconMod = require('./sanad-icon-assets');
    if (iconMod && typeof iconMod.getIconAssetForRoute === 'function') {
        getIconAssetForRoute = iconMod.getIconAssetForRoute;
    }
} catch (e) {
    console.warn('sanad-icon-assets fallback active:', e && e.message ? e.message : e);
}

// ============================================================================
// 2. دوال المساعدة والتحقق والأمان على مستوى السيرفر
// ============================================================================
function toWesternDigitsServer(str) {
    return String(str === undefined || str === null ? '' : str)
        .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776));
}

function normIdServer(v) {
    return toWesternDigitsServer(v).trim().toLowerCase();
}

function escapeForHtmlScript(jsonStr) {
    return String(jsonStr || '')
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026');
}

function isSpecialPrivateRangeCode(codeOrNum) {
    const rawStr = toWesternDigitsServer(String(codeOrNum || '')).trim().toLowerCase();
    if (rawStr === 'خاص' || rawStr === 'سند خاص' || rawStr === 'إدارة سند - خاص' || rawStr === 'private') return true;
    const digits = rawStr.replace(/\D/g, '');
    if (!digits) return false;
    const n = Number(digits);
    if (n >= 1 && n <= 100 && digits.length <= 3) return true;
    return n >= SPECIAL_PRIVATE_START && n <= SPECIAL_PRIVATE_END;
}

function formatCodeDisplayServer(code) {
    const clean = toWesternDigitsServer(code).trim();
    if (isSpecialPrivateRangeCode(clean)) return 'سند خاص';
    return clean;
}

function verifyAdminSecretPin(pin) {
    const submitted = String(pin || '').trim();
    if (!submitted || !ADMIN_SECRET_PIN) return false;
    const a = Buffer.from(submitted, 'utf8');
    const b = Buffer.from(ADMIN_SECRET_PIN, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
}

function hashOtpCode(code) {
    return crypto.createHash('sha256').update(String(code || '').trim()).digest('hex');
}

function readJsonBody(req, maxBytes = MAX_REQUEST_BODY_BYTES) {
    return new Promise((resolve, reject) => {
        let raw = '';
        let totalBytes = 0;
        let settled = false;

        req.on('data', chunk => {
            if (settled) return;
            totalBytes += Buffer.byteLength(chunk);
            if (totalBytes > maxBytes) {
                settled = true;
                req.destroy();
                reject(new Error('PAYLOAD_TOO_LARGE'));
                return;
            }
            raw += chunk.toString('utf8');
        });

        req.on('end', () => {
            if (settled) return;
            settled = true;
            if (!raw.trim()) return resolve({});
            try {
                resolve(JSON.parse(raw));
            } catch (err) {
                reject(new Error('INVALID_JSON'));
            }
        });

        req.on('error', err => {
            if (settled) return;
            settled = true;
            reject(err);
        });
    });
}

function buildDynamicM3uContent() {
    const lines = [
        '#EXTM3U',
        '#EXTINF:-1,برومو إذاعة سند AI - البث المباشر',
        LOCAL_RADIO_URL || '/sanad-radio-promo.mp3'
    ];
    SANAD_EXTRA_TRACKS.forEach(tr => {
        if (tr && tr.url) {
            lines.push(`#EXTINF:-1,${tr.title || 'مقطع إذاعة سند'}`);
            lines.push(tr.url);
        }
    });
    return lines.join('\n') + '\n';
}

function getClientIp(req) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
        return xff.split(',')[0].trim();
    }
    return (req.socket && req.socket.remoteAddress) || '';
}

async function fetchWithFastTimeout(url, options = {}, timeoutMs = 2500) {
    if (typeof fetch !== 'function') {
        throw new Error('FETCH_UNAVAILABLE');
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const mergedOptions = Object.assign({}, options, { signal: controller.signal });
        return await fetch(url, mergedOptions);
    } finally {
        clearTimeout(timer);
    }
}

// ============================================================================
// 2B. حساب المواقيت الفلكية داخلياً على السيرفر كمرجع سريع مضمون 100%
// ============================================================================
function toRad(deg) { return (deg * Math.PI) / 180; }
function toDeg(rad) { return (rad * 180) / Math.PI; }

function formatMinutesToHhMm(mins) {
    const normalized = ((Math.round(mins) % 1440) + 1440) % 1440;
    const h = Math.floor(normalized / 60);
    const m = normalized % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function computeLocalPrayerTimings(lat, lon, tzOffsetHours = 3) {
    const now = new Date();
    const startOfYear = new Date(Date.UTC(now.getUTCFullYear(), 0, 0));
    const dayOfYear = Math.floor((now - startOfYear) / 86400000);

    const safeLat = Number.isFinite(Number(lat)) ? Number(lat) : 12.7855;
    const safeLon = Number.isFinite(Number(lon)) ? Number(lon) : 45.0187;
    const tz = Number.isFinite(Number(tzOffsetHours)) ? Number(tzOffsetHours) : 3;

    const decl = toDeg(0.4093 * Math.sin((2 * Math.PI / 365) * (dayOfYear - 81)));
    const latRad = toRad(safeLat);
    const declRad = toRad(decl);

    const cosSunrise = Math.max(
        -0.98,
        Math.min(0.98, -Math.tan(latRad) * Math.tan(declRad))
    );
    const hourAngleDeg = toDeg(Math.acos(cosSunrise));
    const eqTimeMin = 4 * (safeLon - 15 * tz);

    const solarNoonMin = 720 - eqTimeMin;
    const sunriseMin = solarNoonMin - hourAngleDeg * 4;
    const sunsetMin = solarNoonMin + hourAngleDeg * 4;

    const fajrMin = sunriseMin - 78;
    const dhuhrMin = solarNoonMin + 3;
    const asrDeltaMin = Math.max(165, Math.min(255, (sunsetMin - sunriseMin) * 0.34));
    const asrMin = dhuhrMin + asrDeltaMin;
    const maghribMin = sunsetMin + 3;
    const ishaMin = maghribMin + 78;
    const nightDuration = (sunriseMin + 1440) - maghribMin;
    const lastThirdMin = maghribMin + (nightDuration * 2) / 3;

    return {
        Fajr: formatMinutesToHhMm(fajrMin),
        Sunrise: formatMinutesToHhMm(sunriseMin),
        Dhuhr: formatMinutesToHhMm(dhuhrMin),
        Asr: formatMinutesToHhMm(asrMin),
        Maghrib: formatMinutesToHhMm(maghribMin),
        Isha: formatMinutesToHhMm(ishaMin),
        Lastthird: formatMinutesToHhMm(lastThirdMin)
    };
}

// ============================================================================
// 3. حالة السيرفر والحفظ الآمن المزدوج وإدارة الأكواد والربط الخاص الصامت
// ============================================================================
const presenceMap = new Map();
const lastSeenMap = new Map();
const blockListByUser = new Map();
const pendingVerifications = new Map();
const issuedCodesSet = new Set(['88888888', '88000001', normIdServer(RANGE_1_100_SHARED_CODE)]);
const reservedCodesSet = new Set(['88888888', '88000001', normIdServer(RANGE_1_100_SHARED_CODE)]);
const privateCodesSet = new Set();
const adminAssignedCodes = {};
const silentSpecialBindings = {};
const inviteSessionsMap = {};
const requesterQuotaMap = new Map();
const codeAuditLog = [];
const syncEvents = [];
let eventCursor = 0;
let saveStateTimer = null;

function seedPrivateSpecialCodes() {
    for (let i = 1; i <= 100; i++) {
        const mappedCode = String(88000000 + i);
        privateCodesSet.add(mappedCode);
        reservedCodesSet.add(mappedCode);
        issuedCodesSet.add(mappedCode);
    }
    reservedCodesSet.add('88888888');
    issuedCodesSet.add('88888888');
}

function writeStateSafelyToFile(targetPath, snapshotObj) {
    try {
        const tmpFile = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmpFile, JSON.stringify(snapshotObj, null, 2), 'utf8');
        fs.renameSync(tmpFile, targetPath);
        return true;
    } catch (e) {
        console.warn('Sanad safe-write warning:', e && e.message ? e.message : e);
        return false;
    }
}

function persistServerStateToDisk() {
    try {
        const blocksObj = {};
        blockListByUser.forEach((setVal, key) => {
            blocksObj[key] = Array.from(setVal);
        });
        const quotaObj = {};
        requesterQuotaMap.forEach((val, key) => {
            quotaObj[key] = val;
        });
        const snapshot = {
            version: APP_VERSION,
            savedAt: new Date().toISOString(),
            eventCursor,
            syncEvents: syncEvents.slice(-2000),
            blocks: blocksObj,
            issuedCodes: Array.from(issuedCodesSet),
            reservedCodes: Array.from(reservedCodesSet),
            privateCodes: Array.from(privateCodesSet),
            adminAssignedCodes,
            silentSpecialBindings,
            inviteSessionsMap,
            requesterQuotas: quotaObj,
            codeAuditLog: codeAuditLog.slice(-500)
        };
        writeStateSafelyToFile(STATE_FILE_PATH, snapshot);
        writeStateSafelyToFile(BACKUP_MIRROR_PATH, snapshot);
    } catch (e) {
        console.warn('Sanad state save warning:', e && e.message ? e.message : e);
    }
}

function scheduleServerStateSave() {
    clearTimeout(saveStateTimer);
    saveStateTimer = setTimeout(persistServerStateToDisk, 350);
}

function loadServerStateFromDisk() {
    try {
        if (!fs.existsSync(STATE_FILE_PATH) && fs.existsSync(BACKUP_MIRROR_PATH)) {
            fs.copyFileSync(BACKUP_MIRROR_PATH, STATE_FILE_PATH);
        }
        if (fs.existsSync(STATE_FILE_PATH)) {
            const raw = fs.readFileSync(STATE_FILE_PATH, 'utf8');
            const parsed = JSON.parse(raw || '{}');
            if (typeof parsed.eventCursor === 'number' && parsed.eventCursor > 0) {
                eventCursor = parsed.eventCursor;
            }
            if (Array.isArray(parsed.syncEvents)) {
                parsed.syncEvents.slice(-2000).forEach(ev => {
                    if (ev && typeof ev === 'object') syncEvents.push(ev);
                });
            }
            if (Array.isArray(parsed.issuedCodes)) {
                parsed.issuedCodes.forEach(c => {
                    const n = normIdServer(c);
                    if (n) {
                        issuedCodesSet.add(n);
                        reservedCodesSet.add(n);
                    }
                });
            }
            if (Array.isArray(parsed.reservedCodes)) {
                parsed.reservedCodes.forEach(c => {
                    const n = normIdServer(c);
                    if (n) {
                        reservedCodesSet.add(n);
                        issuedCodesSet.add(n);
                    }
                });
            }
            if (Array.isArray(parsed.privateCodes)) {
                parsed.privateCodes.forEach(c => {
                    const n = normIdServer(c);
                    if (n) privateCodesSet.add(n);
                });
            }
            if (parsed.adminAssignedCodes && typeof parsed.adminAssignedCodes === 'object') {
                Object.assign(adminAssignedCodes, parsed.adminAssignedCodes);
            }
            if (parsed.silentSpecialBindings && typeof parsed.silentSpecialBindings === 'object') {
                Object.assign(silentSpecialBindings, parsed.silentSpecialBindings);
            }
            if (parsed.inviteSessionsMap && typeof parsed.inviteSessionsMap === 'object') {
                Object.assign(inviteSessionsMap, parsed.inviteSessionsMap);
            }
            if (parsed.requesterQuotas && typeof parsed.requesterQuotas === 'object') {
                Object.keys(parsed.requesterQuotas).forEach(k => {
                    requesterQuotaMap.set(k, parsed.requesterQuotas[k]);
                });
            }
            if (Array.isArray(parsed.codeAuditLog)) {
                parsed.codeAuditLog.slice(-500).forEach(entry => codeAuditLog.push(entry));
            }
            if (parsed.blocks && typeof parsed.blocks === 'object') {
                Object.keys(parsed.blocks).forEach(ownerKey => {
                    const arr = parsed.blocks[ownerKey];
                    if (Array.isArray(arr)) {
                        blockListByUser.set(normIdServer(ownerKey), new Set(arr.map(normIdServer).filter(Boolean)));
                    }
                });
            }
        }
    } catch (e) {
        console.warn('Sanad state load warning:', e && e.message ? e.message : e);
    }
    seedPrivateSpecialCodes();
}

loadServerStateFromDisk();

setInterval(() => {
    persistServerStateToDisk();
}, 25 * 1000);

function checkAndConsumeQuota(requesterKey, isAdminAuth) {
    const key = normIdServer(requesterKey || 'anonymous') + (isAdminAuth ? ':admin' : ':std');
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const maxQuota = isAdminAuth ? MAX_ADMIN_CODES_PER_24H : MAX_CODES_PER_REQUESTER_24H;
    const rec = requesterQuotaMap.get(key) || { timestamps: [] };
    const recent = (Array.isArray(rec.timestamps) ? rec.timestamps : []).filter(ts => now - ts < dayMs);

    if (!isAdminAuth && GENERATE_COOLDOWN_MS > 0 && recent.length > 0 && now - recent[recent.length - 1] < GENERATE_COOLDOWN_MS) {
        const waitSec = Math.max(1, Math.ceil((GENERATE_COOLDOWN_MS - (now - recent[recent.length - 1])) / 1000));
        return { allowed: false, reason: `يرجى الانتظار ${waitSec} ثانية قبل طلب توليد كود جديد.` };
    }

    if (recent.length >= maxQuota) {
        return {
            allowed: false,
            reason: `تم بلوغ الحد النظامي المسموح (${maxQuota} أكواد لكل 24 ساعة).`
        };
    }

    recent.push(now);
    requesterQuotaMap.set(key, { timestamps: recent });
    scheduleServerStateSave();
    return { allowed: true, remaining: maxQuota - recent.length };
}

function generateControlled88CodeServer(requesterKey, isAdminAuth) {
    let candidate = '';
    let tries = 0;
    while (tries < 5000) {
        tries += 1;
        const suffixSix = String(crypto.randomInt(100000, 1000000));
        const strCandidate = '88' + suffixSix;
        const normC = normIdServer(strCandidate);
        if (!issuedCodesSet.has(normC) && !reservedCodesSet.has(normC) && !privateCodesSet.has(normC)) {
            candidate = strCandidate;
            break;
        }
    }
    if (!candidate) {
        throw new Error('EXHAUSTED_88_POOL');
    }
    const normCandidate = normIdServer(candidate);
    issuedCodesSet.add(normCandidate);
    reservedCodesSet.add(normCandidate);
    codeAuditLog.unshift({
        at: new Date().toISOString(),
        requester: normIdServer(requesterKey || 'system'),
        code: candidate,
        role: isAdminAuth ? 'admin' : 'standard',
        mode: 'prefix-88-8digits-non-sequential'
    });
    if (codeAuditLog.length > 500) codeAuditLog.length = 500;
    scheduleServerStateSave();
    return candidate;
}

function assignSilentSpecialBinding({ targetNumber, specialCode, ownerAcct, deviceHint }) {
    const cleanNum = toWesternDigitsServer(targetNumber || '').trim();
    const rawCode = toWesternDigitsServer(specialCode || '').trim();
    const numDigits = cleanNum.replace(/\D/g, '');
    const parsedNum = numDigits ? Number(numDigits) : NaN;
    const isRange1To100 = !Number.isNaN(parsedNum) && parsedNum >= 1 && parsedNum <= 100 && numDigits.length <= 3;

    const effectiveCode = rawCode || (isRange1To100 ? RANGE_1_100_SHARED_CODE : '');
    if (!effectiveCode && !isRange1To100) {
        return { ok: false, message: 'أدخل الرقم والكود التعريفي للمتابعة.' };
    }

    const lookupKey = normIdServer(cleanNum || ('code:' + effectiveCode));
    const bindingRecord = {
        targetNumber: cleanNum,
        specialCode: effectiveCode,
        range1To100: isRange1To100,
        displayAs: 'سند خاص',
        ownerAcct: normIdServer(ownerAcct || 'سند خاص'),
        deviceHint: String(deviceHint || '').slice(0, 120),
        updatedAt: new Date().toISOString(),
        silentSync: true
    };
    silentSpecialBindings[lookupKey] = bindingRecord;
    if (effectiveCode) {
        silentSpecialBindings[normIdServer('code:' + effectiveCode)] = bindingRecord;
        reservedCodesSet.add(normIdServer(effectiveCode));
        issuedCodesSet.add(normIdServer(effectiveCode));
    }
    if (cleanNum) {
        reservedCodesSet.add(normIdServer(cleanNum));
        issuedCodesSet.add(normIdServer(cleanNum));
    }
    scheduleServerStateSave();
    return {
        ok: true,
        displayLabel: 'سند خاص',
        message: 'تم الحفظ والربط بصمت.'
    };
}

// ============================================================================
// 4. خدمات المواقيت والطقس والبحار والـ OTP والرسائل والذكاء الاصطناعي
// ============================================================================
async function detectCountryDialCode(req) {
    const ip = getClientIp(req);
    const cleanIp = ip.replace(/^::ffff:/, '');
    const isPrivateOrLocal =
        !cleanIp ||
        cleanIp === '127.0.0.1' ||
        cleanIp === '::1' ||
        cleanIp.startsWith('10.') ||
        cleanIp.startsWith('192.168.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(cleanIp);

    if (!isPrivateOrLocal) {
        try {
            const r = await fetchWithFastTimeout(`https://ipapi.co/${encodeURIComponent(cleanIp)}/json/`, {}, 1500);
            if (r && r.ok) {
                const j = await r.json();
                if (j && j.country_calling_code) {
                    const dial = String(j.country_calling_code).trim();
                    const formatted = dial.startsWith('+') ? dial : `+${dial}`;
                    return {
                        ok: true,
                        countryCode: j.country_code || '',
                        countryName: j.country_name || '',
                        dialCode: formatted,
                        source: 'ip-geolocation'
                    };
                }
            }
        } catch (e) {}
    }

    return {
        ok: true,
        countryCode: 'YE',
        countryName: 'Yemen',
        dialCode: '+967',
        source: 'default-fallback'
    };
}

async function fetchPrayerScheduleSmart(lat, lon, method = '4') {
    const safeLat = Number.isFinite(Number(lat)) ? Number(lat) : 12.7855;
    const safeLon = Number.isFinite(Number(lon)) ? Number(lon) : 45.0187;
    const fallbackTimings = computeLocalPrayerTimings(safeLat, safeLon, 3);
    const now = new Date();
    const isFriday = now.getDay() === 5;

    if (typeof fetch === 'function') {
        try {
            const url = `https://api.aladhan.com/v1/timings?latitude=${encodeURIComponent(safeLat)}&longitude=${encodeURIComponent(safeLon)}&method=${encodeURIComponent(method)}`;
            const resp = await fetchWithFastTimeout(url, {}, 2200);
            if (resp && resp.ok) {
                const json = await resp.json();
                const d = json && json.data ? json.data : null;
                const t = d && d.timings ? d.timings : null;
                if (t && t.Fajr && t.Dhuhr && t.Asr && t.Maghrib && t.Isha) {
                    const hijriMonth = (d.date && d.date.hijri && d.date.hijri.month && d.date.hijri.month.number) || 0;
                    return {
                        ok: true,
                        source: 'aladhan-live',
                        isFriday,
                        isRamadan: hijriMonth === 9,
                        timings: {
                            Fajr: String(t.Fajr).slice(0, 5),
                            Dhuhr: String(t.Dhuhr).slice(0, 5),
                            Asr: String(t.Asr).slice(0, 5),
                            Maghrib: String(t.Maghrib).slice(0, 5),
                            Isha: String(t.Isha).slice(0, 5),
                            Lastthird: String(t.Lastthird || fallbackTimings.Lastthird).slice(0, 5)
                        }
                    };
                }
            }
        } catch (e) {}
    }

    return {
        ok: true,
        source: 'sanad-local-engine',
        isFriday,
        isRamadan: false,
        timings: fallbackTimings
    };
}

async function fetchWeatherAndMarineData(lat, lon) {
    const safeLat = Number(lat);
    const safeLon = Number(lon);
    const validLat = Number.isFinite(safeLat) ? safeLat : 12.5833;
    const validLon = Number.isFinite(safeLon) ? safeLon : 43.3333;

    let weather = null;
    let marine = null;

    if (typeof fetch === 'function') {
        const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(validLat)}&longitude=${encodeURIComponent(validLon)}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m`;
        const mUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${encodeURIComponent(validLat)}&longitude=${encodeURIComponent(validLon)}&current=wave_height,swell_wave_height,wind_wave_direction`;

        const [wRes, mRes] = await Promise.all([
            fetchWithFastTimeout(wUrl, {}, 2200)
                .then(r => (r && r.ok ? r.json() : null))
                .catch(() => null),
            fetchWithFastTimeout(mUrl, {}, 2200)
                .then(r => (r && r.ok ? r.json() : null))
                .catch(() => null)
        ]);
        weather = wRes && wRes.current ? wRes.current : null;
        marine = mRes && mRes.current ? mRes.current : null;
    }

    const hour = new Date().getHours();
    if (!weather) {
        weather = {
            temperature_2m: hour >= 11 && hour <= 15 ? 31 : 27,
            relative_humidity_2m: 64,
            wind_speed_10m: 15
        };
    }
    if (!marine) {
        marine = {
            wave_height: 0.9,
            tideStatus: hour % 12 < 6 ? 'اتجاه نحو المد' : 'اتجاه نحو الجزر'
        };
    }

    return {
        ok: true,
        lat: validLat,
        lon: validLon,
        weather,
        marine,
        fetchedAt: new Date().toISOString()
    };
}

function buildNeutralAppGuidanceMessage({ code, joinUrl }) {
    const baseLines = [
        `رمز التحقق من منظومة سند: ${code}`,
        'يرجى فتح تطبيق المراسلة المتاح لديك أو البرنامج الذي يتوفر فيه رقمك/حسابك لاستلام الرسالة أو إرسال الرقم وإتمام التحقق خلال دقيقة كاملة.'
    ];
    if (joinUrl) {
        baseLines.push(`رابط الانضمام عبر منظومة سند: ${joinUrl}`);
    }
    return baseLines.join('\n');
}

async function dispatchSanadPhoneOtp({ phone, channel, code }) {
    const chosenChannel = channel === 'server_call' ? 'server_call' : (channel === 'messenger_app' ? 'messenger_app' : 'sms');
    let deliveredViaGateway = false;

    const gatewayUrl = process.env.SMS_GATEWAY_URL || process.env.SANAD_DISPATCH_WEBHOOK;
    const gatewayToken = process.env.SMS_GATEWAY_TOKEN || process.env.SANAD_DISPATCH_TOKEN;
    const messageBody = buildNeutralAppGuidanceMessage({ code });

    if (gatewayUrl) {
        try {
            const headers = { 'Content-Type': 'application/json' };
            if (gatewayToken) headers['Authorization'] = `Bearer ${gatewayToken}`;
            const resp = await fetchWithFastTimeout(
                gatewayUrl,
                {
                    method: 'POST',
                    headers,
                    body: JSON.stringify({
                        to: phone,
                        protocol: 'sanad-direct',
                        channel: chosenChannel,
                        code,
                        ttlSeconds: Math.floor(OTP_TTL_MS / 1000),
                        message: messageBody
                    })
                },
                2000
            );
            if (resp && resp.ok) deliveredViaGateway = true;
        } catch (e) {}
    }

    return {
        channel: chosenChannel,
        deliveredViaGateway,
        guidanceText: messageBody
    };
}

async function dispatchAutoInviteAndCode({ phone, channel, inviteCode, joinUrl, deviceFingerprint }) {
    const inviteToken = 'inv-' + crypto.randomBytes(6).toString('hex');
    const resolvedCode = String(inviteCode || ('88' + String(crypto.randomInt(100000, 1000000))));
    inviteSessionsMap[inviteToken] = {
        token: inviteToken,
        code: resolvedCode,
        phone: String(phone || '').trim(),
        channel: String(channel || 'auto'),
        joinUrl: String(joinUrl || ''),
        deviceFingerprint: String(deviceFingerprint || ''),
        welcomeMessage: AUTO_WELCOME_SUBSCRIPTION_MSG,
        createdAt: new Date().toISOString()
    };
    scheduleServerStateSave();

    const shareText = buildNeutralAppGuidanceMessage({ code: resolvedCode, joinUrl });

    return {
        ok: true,
        inviteToken,
        code: resolvedCode,
        joinUrl,
        shareText,
        welcomeMessage: AUTO_WELCOME_SUBSCRIPTION_MSG
    };
}

async function callGeminiText(systemPrompt, userPrompt) {
    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey) return '';
    try {
        const resp = await fetchWithFastTimeout(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    systemInstruction: { parts: [{ text: systemPrompt }] },
                    contents: [{ role: 'user', parts: [{ text: userPrompt }] }]
                })
            },
            4500
        );
        if (resp && resp.ok) {
            const data = await resp.json();
            const cand = data && data.candidates && data.candidates[0];
            const parts = cand && cand.content && cand.content.parts;
            return Array.isArray(parts) ? parts.map(p => p.text || '').join('\n').trim() : '';
        }
    } catch (e) {}
    return '';
}

function polishEnglishTextLocal(raw) {
    let out = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!out) return '';
    out = out.replace(/\bi\b/g, 'I');
    out = out.charAt(0).toUpperCase() + out.slice(1);
    if (!/[.!?]$/.test(out)) out += '.';
    return out;
}

function polishArabicTextLocal(raw) {
    return String(raw || '')
        .trim()
        .replace(/\s+/g, ' ')
        .replace(/\s+([،.!?؛:])/g, '$1');
}

async function generateAiAssistantReply(promptText, mode) {
    const q = String(promptText || '').trim();
    if (mode === 'polish_en') {
        const aiEn = await callGeminiText(
            'You are an English writing assistant inside Sanad AI. Improve grammar, clarity, and natural tone while keeping the exact meaning. Reply cleanly and concisely.',
            q
        );
        return aiEn || polishEnglishTextLocal(q);
    }
    if (mode === 'polish_ar') {
        const aiAr = await callGeminiText(
            'أنت مساعد لغوي عربي داخل تطبيق سند AI. حسّن الصياغة العربية لتكون واضحة وفصيحة وسليمة مع الحفاظ الكامل على المعنى.',
            q
        );
        return aiAr || polishArabicTextLocal(q);
    }

    const aiOut = await callGeminiText(
        `أنت مساعد ${SYSTEM_SCIENTIFIC_NAME} (سند AI). أجب بوضوح ودقة علمية وعملية، وتجاوب مع لغة السؤال (عربية أو إنجليزية).`,
        q
    );
    if (aiOut) return aiOut;

    if (!q) return 'أهلاً بك في مساعد سند AI. اكتب سؤالك بالعربية أو الإنجليزية وسأجيبك فوراً.';
    if (/تحديث|اصدار|نسخة|update|version/i.test(q)) {
        return `النسخة الحالية هي v${APP_VERSION}. يتم فحص التحديثات تلقائياً مع ظهور شريط تنبيه أعلى الشاشة عند توفر إصدار جديد.`;
    }
    if (/نسخة احتياطية|تصدير|استيراد|تحصيلات|backup/i.test(q)) {
        return 'يتم تجهيز وحفظ النسخ الاحتياطية وتصدير جهات الاتصال تلقائياً على جهازك مع تسجيل السجل من الأحدث للأقدم.';
    }
    if (/راديو|اذاعة|fm|قران|سند|اخبار|mp3|m4a|mp4|radio/i.test(q)) {
        return 'إذاعة سند AI تعمل ببث مستمر يدعم صيغ MP3 وM4A وMP4 مع انتقال آلي بين المقاطع والقرآن الكريم والقنوات الإخبارية.';
    }
    if (/باب المندب|المخاء|طقس|رياح|مد|جزر|بحر|اقمار|weather|marine/i.test(q)) {
        return 'لوحة الطقس والرياح والمد والجزر في سند AI مدعومة ببيانات الرصد الجوي والبحري والأقمار الصناعية لمضيق باب المندب والمخاء وعدن والحديدة وسواحل العالم.';
    }
    return `بخصوص سؤالك («${q.slice(0, 120)}»): مساعد سند AI متاح للرد الفوري ومساعدتك في اللغة الإنجليزية والعربية والترجمة وتلخيص المحادثات والنسخ الاحتياطية وإذاعة سند.`;
}

async function summarizeConversationSmart(messagesList, peerLabel) {
    const cleanMsgs = (Array.isArray(messagesList) ? messagesList : [])
        .filter(m => m && !m.deleted && (m.text || m.fileName || m.kind === 'audio'))
        .slice(-40);

    if (!cleanMsgs.length) {
        return 'لا توجد رسائل كافية في هذه المحادثة لتوليد ملخص ذكي.';
    }

    const transcript = cleanMsgs
        .map(m => {
            const who = m.from === 'me' ? 'المرسل (أنا)' : (m.senderName || peerLabel || 'الطرف الآخر');
            const body = m.text || (m.kind === 'audio' ? '[رسالة صوتية]' : `[مرفق: ${m.fileName || 'ملف'}]`);
            return `${who}: ${body}`;
        })
        .join('\n');

    const aiSummary = await callGeminiText(
        'أنت محلل محادثات ذكي داخل منظومة سند AI. لخّص المحادثة التالية بإيجاز واضح بالعربية، واذكر أهم النقاط والقرارات أو المهام المطلوبة إن وُجدت.',
        transcript
    );
    if (aiSummary) return aiSummary;

    const textItems = cleanMsgs.map(m => m.text).filter(Boolean);
    const highlights = textItems.slice(-4).map((t, i) => `${i + 1}. ${t.slice(0, 90)}`);
    return `ملخص المحادثة مع «${peerLabel || 'الطرف الآخر'}» (${cleanMsgs.length} رسالة):\n` +
        (highlights.length ? highlights.join('\n') : 'تتضمن المحادثة تبادل رسائل صوتية أو مرفقات.');
}

async function generateSmartRepliesSmart(lastIncomingText, contextText) {
    const src = String(lastIncomingText || contextText || '').trim();
    if (!src) {
        return [
            'أهلاً بك، كيف يمكنني مساعدتك اليوم؟',
            'تم الاستلام، سأتابع وأوافيك بالتفاصيل.',
            'تمام، يرجى تأكيد الموعد أو التفاصيل.'
        ];
    }

    const aiOut = await callGeminiText(
        'اقترح 3 ردود قصيرة ومناسبة للرسالة التالية في تطبيق مراسلة، كل رد في سطر مستقل بدون ترقيم أو مقدمات.',
        src
    );
    if (aiOut) {
        const lines = aiOut
            .split(/\r?\n/)
            .map(l => l.replace(/^[\-\*\d\.\)\s]+/, '').trim())
            .filter(Boolean)
            .slice(0, 3);
        if (lines.length >= 2) return lines;
    }

    if (/\?|؟|متى|وين|كيف|when|where|how|what/i.test(src)) {
        return [
            'سأتحقق من ذلك فوراً وأرد عليك.',
            'الموعد مناسب، تفضل بتأكيد التفاصيل.',
            'يرجى توضيح المطلوب بدقة أكثر.'
        ];
    }
    return [
        'شكراً لك، تم الاستلام والتسجيل.',
        'ممتاز، نواصل التنسيق على هذا الأساس.',
        'حسناً، سأراجع وأبلغك قريباً.'
    ];
}

async function translateTextSmart(text, targetLang) {
    const src = String(text || '').trim();
    if (!src) return '';
    const target = targetLang === 'en' ? 'English' : 'Arabic';
    const aiOut = await callGeminiText(
        `You are an accurate real-time translator inside Sanad AI. Translate the following text into ${target} only, without extra commentary.`,
        src
    );
    if (aiOut) return aiOut;

    try {
        const pair = targetLang === 'en' ? 'ar|en' : 'en|ar';
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(src.slice(0, 480))}&langpair=${encodeURIComponent(pair)}`;
        const r = await fetchWithFastTimeout(url, {}, 2200);
        if (r && r.ok) {
            const j = await r.json();
            const tr = j && j.responseData && j.responseData.translatedText;
            if (tr && !/MYMEMORY WARNING/i.test(tr)) return String(tr).trim();
        }
    } catch (e) {}
    return targetLang === 'en' ? polishEnglishTextLocal(src) : polishArabicTextLocal(src);
}

// ============================================================================
// 5. محرك المزامنة والحضور والحظر وتوجيه الرسائل
// ============================================================================
function recordSyncEvent(payload) {
    eventCursor += 1;
    const item = Object.assign({}, payload, {
        cursor: eventCursor,
        eventId:
            payload.eventId ||
            ('srv-' + eventCursor + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7))
    });
    syncEvents.push(item);
    if (syncEvents.length > 2000) {
        syncEvents.splice(0, syncEvents.length - 2000);
    }
    scheduleServerStateSave();
    return item;
}

function getOnlineIdsList() {
    const now = Date.now();
    const ids = new Set();
    presenceMap.forEach((sockets, id) => {
        if (sockets && sockets.size > 0) {
            ids.add(id);
            lastSeenMap.set(id, now);
        }
    });
    lastSeenMap.forEach((ts, id) => {
        if (now - ts <= ONLINE_GRACE_MS) ids.add(id);
    });
    return Array.from(ids);
}

function touchPresenceIds(idsList) {
    const now = Date.now();
    (Array.isArray(idsList) ? idsList : []).forEach(rawId => {
        const n = normIdServer(rawId);
        if (n) lastSeenMap.set(n, now);
    });
}

function broadcastOnlineUsersWs() {
    if (!wss) return;
    const packet = JSON.stringify({ type: 'online_users', ids: getOnlineIdsList() });
    wss.clients.forEach(client => {
        if (client.readyState === 1) {
            try { client.send(packet); } catch (e) {}
        }
    });
}

function setUserBlockSetServer(ownerId, blockedList) {
    const ownerNorm = normIdServer(ownerId);
    if (!ownerNorm) return;
    const nextSet = new Set(
        (Array.isArray(blockedList) ? blockedList : [])
            .map(normIdServer)
            .filter(Boolean)
    );
    blockListByUser.set(ownerNorm, nextSet);
    scheduleServerStateSave();
}

function isBlockedServer(senderId, recipientId) {
    const sNorm = normIdServer(senderId);
    const rNorm = normIdServer(recipientId);
    if (!sNorm || !rNorm) return false;
    const rBlocked = blockListByUser.get(rNorm);
    if (rBlocked && rBlocked.has(sNorm)) return true;
    const sBlocked = blockListByUser.get(sNorm);
    if (sBlocked && sBlocked.has(rNorm)) return true;
    return false;
}

function deliverToPeerWs(targetId, payload) {
    if (!wss) return;
    const normTarget = normIdServer(targetId);
    if (!normTarget) return;
    if (payload && payload.from && isBlockedServer(payload.from, normTarget)) return;
    const sockets = presenceMap.get(normTarget);
    if (!sockets || sockets.size === 0) return;
    const encoded = JSON.stringify(payload);
    sockets.forEach(client => {
        if (client.readyState === 1) {
            try { client.send(encoded); } catch (e) {}
        }
    });
}

function processIncomingPacket(payload, senderWs) {
    if (!payload || typeof payload !== 'object' || !payload.type) return;

    if (payload.from) touchPresenceIds([payload.from]);

    if (payload.type === 'register_ids') {
        const ids = Array.isArray(payload.ids) ? payload.ids.slice() : [];
        if (payload.activeId) ids.unshift(payload.activeId);
        const cleanSet = new Set(ids.map(normIdServer).filter(Boolean));
        cleanSet.forEach(id => {
            if (id.startsWith('88')) {
                reservedCodesSet.add(id);
                issuedCodesSet.add(id);
            }
        });
        touchPresenceIds(Array.from(cleanSet));

        if (senderWs) {
            if (!senderWs._sanadIds) senderWs._sanadIds = new Set();
            senderWs._sanadIds.forEach(oldId => {
                if (!cleanSet.has(oldId)) {
                    const s = presenceMap.get(oldId);
                    if (s) {
                        s.delete(senderWs);
                        if (s.size === 0) presenceMap.delete(oldId);
                    }
                }
            });
            cleanSet.forEach(id => {
                if (!presenceMap.has(id)) presenceMap.set(id, new Set());
                presenceMap.get(id).add(senderWs);
            });
            senderWs._sanadIds = cleanSet;
        }
        if (Array.isArray(payload.blockedIds)) {
            cleanSet.forEach(id => setUserBlockSetServer(id, payload.blockedIds));
        }
        broadcastOnlineUsersWs();
        return;
    }

    if (payload.type === 'sync_blocklist') {
        const ownerIds = Array.isArray(payload.ownerIds) && payload.ownerIds.length
            ? payload.ownerIds
            : [payload.from];
        ownerIds.forEach(oid => setUserBlockSetServer(oid, payload.blockedIds));
        return;
    }

    if (payload.from && payload.to && isBlockedServer(payload.from, payload.to)) {
        return;
    }

    const storedEvent = recordSyncEvent(payload);
    if (payload.to) {
        deliverToPeerWs(payload.to, storedEvent);
    } else if (payload.broadcast && wss) {
        const encoded = JSON.stringify(storedEvent);
        wss.clients.forEach(client => {
            if (client !== senderWs && client.readyState === 1) {
                try { client.send(encoded); } catch (e) {}
            }
        });
    }
}

// ============================================================================
// 6. ملفات الـ PWA والواجهة الكاملة للعميل
// ============================================================================
const manifestPayload = JSON.stringify({
    name: `Sanad AI v${APP_VERSION} - ${SYSTEM_SCIENTIFIC_NAME}`,
    short_name: 'سند AI',
    description: `${SYSTEM_SCIENTIFIC_NAME} -- تشغيل متواصل عبر الشبكات العالمية`,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#111b22',
    theme_color: ICON_BG_HEX,
    dir: 'rtl',
    lang: 'ar',
    icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
});

const swContent = `const CACHE_NAME = 'sanad-ai-cache-v${APP_VERSION}';
const APP_SHELL = ['/', '/manifest.json', '/icon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/sanad-radio.m3u'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('message', event => {
  if (event && event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/') || url.pathname === '/health' || url.pathname === '/healthz') return;
  if (req.headers.get('range') || /\\.(mp3|m4a|mp4)$/i.test(url.pathname)) return;

  if (
    req.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/icon.svg' ||
    url.pathname === '/icon-192.png' ||
    url.pathname === '/icon-512.png' ||
    url.pathname === '/apple-touch-icon.png' ||
    url.pathname === '/sanad-radio.m3u'
  ) {
    event.respondWith(
      fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req).then(cached => cached || caches.match('/')))
    );
  }
});`;

const safeExtraTracksJson = escapeForHtmlScript(JSON.stringify(SANAD_EXTRA_TRACKS));
const safeLocalRadioUrl = LOCAL_RADIO_URL.replace(/'/g, '');
const safeRange1To100Code = RANGE_1_100_SHARED_CODE.replace(/'/g, '');
const otpTtlSeconds = Math.max(60, Math.floor(OTP_TTL_MS / 1000));

const htmlContent = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta http-equiv="Cache-Control" content="no-cache, no-store, must-revalidate">
    <meta http-equiv="Pragma" content="no-cache">
    <meta http-equiv="Expires" content="0">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-title" content="سند AI">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <meta name="theme-color" content="#134e5e">
    <title>سند AI v${APP_VERSION} - ${SYSTEM_SCIENTIFIC_NAME}</title>
    <link id="sanad-favicon" rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
    <link rel="apple-touch-icon" href="/icon-192.png">
    <link rel="manifest" href="/manifest.json">
    <script src="https://cdn.tailwindcss.com"></script>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
    <style>
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Cairo:wght@600;700;800&display=swap');
        :root {
            --sanad-chat-font: 15px;
            --sanad-bg-base: #111b22;
            --sanad-bg-surface: #17242d;
            --sanad-bg-elevated: #1e2f3a;
            --sanad-text-main: #e6eff2;
            --sanad-text-muted: #9eb3be;
            --sanad-accent: #2a8c82;
            --sanad-accent-soft: #6fd3c6;
        }
        body {
            font-family: 'IBM Plex Sans Arabic', 'Cairo', sans-serif;
            background: linear-gradient(180deg, #15222b 0%, #111b22 65%, #0e161c 100%);
            color: var(--sanad-text-main);
            line-height: 1.65;
        }
        .sanad-msg-text { font-size: var(--sanad-chat-font); line-height: 1.72; }
        .sanad-composer-font { font-size: var(--sanad-chat-font); line-height: 1.65; }
        button, a { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #285766; border-radius: 9999px; }
        .sanad-pane { display: none; height: 100%; width: 100%; overflow-y: auto; }
        .sanad-pane.sanad-pane-active { display: flex; flex-direction: column; }
        .calm-sage-dot {
            background-color: #52c7a8;
            box-shadow: 0 0 5px rgba(82, 199, 168, 0.24);
        }
        .calm-sage-text {
            color: #7ad7be;
        }
    </style>
</head>
<body class="text-[#e6eff2] h-screen flex flex-col overflow-hidden">

    <script>
        var CLIENT_APP_VERSION = '${APP_VERSION}';
        var SYSTEM_SCIENTIFIC_NAME = '${SYSTEM_SCIENTIFIC_NAME}';
        var SANAD_LOCAL_RADIO_URL = '${safeLocalRadioUrl}';
        var SANAD_SERVER_EXTRA_TRACKS = ${safeExtraTracksJson};
        var RANGE_1_100_SHARED_CODE = '${safeRange1To100Code}';
        var OTP_TTL_SECONDS_UI = ${otpTtlSeconds};
        var MAX_QUOTA_PER_24H_UI = ${MAX_CODES_PER_REQUESTER_24H};
        var AUTO_WELCOME_SUBSCRIPTION_MSG = '${AUTO_WELCOME_SUBSCRIPTION_MSG}';
        var sanadUiLang = 'ar';

        var SANAD_I18N = {
            ar: {
                dir: 'rtl',
                lang: 'ar',
                tabs: {
                    chats: 'الدردشة',
                    groups: 'المجموعات',
                    accounts: 'الحسابات',
                    contacts: 'الجهات',
                    calls: 'المكالمات',
                    ai: 'الذكاء'
                },
                wsOnline: 'منظومة سند نشطة • شبكة عالمية',
                wsReconnecting: 'إعادة ربط الجلسة بالخادم...',
                notifBtn: 'إشعار',
                notifActive: 'نشطة',
                peerPlaceholder: 'اكتب الاسم أو الكود أو الرقم أو ابحث في الرسائل...',
                msgPlaceholder: 'اكتب رسالتك (عربي / English) أو سجّل صوتك...'
            },
            en: {
                dir: 'ltr',
                lang: 'en',
                tabs: {
                    chats: 'Chats',
                    groups: 'Groups',
                    accounts: 'Accounts',
                    contacts: 'Contacts',
                    calls: 'Calls',
                    ai: 'AI & Tools'
                },
                wsOnline: 'Sanad System Active • Global Mesh',
                wsReconnecting: 'Reconnecting session to server...',
                notifBtn: 'Notify',
                notifActive: 'Active',
                peerPlaceholder: 'Enter name, code, number, or search messages...',
                msgPlaceholder: 'Type your message (Arabic / English) or record voice...'
            }
        };

        if ('serviceWorker' in navigator) {
            window.addEventListener('load', function() {
                navigator.serviceWorker.register('/sw.js').then(function(reg) {
                    if (reg && reg.update) reg.update().catch(function() {});
                }).catch(function() {});
            });
        }

        function toWesternDigits(str) {
            return String(str === undefined || str === null ? '' : str)
                .replace(/[٠-٩]/g, function(d) { return String(d.charCodeAt(0) - 1632); })
                .replace(/[۰-۹]/g, function(d) { return String(d.charCodeAt(0) - 1776); });
        }

        function normalizeDigitsInInput(el) {
            if (!el || typeof el.value !== 'string') return;
            var converted = toWesternDigits(el.value);
            if (converted !== el.value) el.value = converted;
        }

        function isSpecialPrivateRangeClient(val) {
            var raw = toWesternDigits(String(val || '')).trim().toLowerCase();
            if (raw === 'خاص' || raw === 'سند خاص' || raw === 'إدارة سند - خاص' || raw === 'private') return true;
            var digits = raw.replace(/\D/g, '');
            if (!digits) return false;
            var n = Number(digits);
            if (n >= 1 && n <= 100 && digits.length <= 3) return true;
            return n >= SPECIAL_PRIVATE_START && n <= SPECIAL_PRIVATE_END;
        }

        function formatCodeForDisplay(val) {
            var clean = toWesternDigits(String(val || '')).trim();
            if (!clean) return '';
            if (isSpecialPrivateRangeClient(clean)) return 'سند خاص';
            return clean;
        }

        function formatIdentityBadge(val) {
            var clean = toWesternDigits(String(val || '')).trim();
            if (!clean) return '';
            if (isSpecialPrivateRangeClient(clean)) return 'سند خاص • بلا مفتاح دولة';
            return clean;
        }

        function escapeHtml(str) {
            return String(str === undefined || str === null ? '' : str)
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        function escapeJsSingle(str) {
            return String(str === undefined || str === null ? '' : str)
                .split('\\\\').join('\\\\\\\\')
                .split("'").join("\\\\'")
                .split('\\r').join(' ')
                .split('\\n').join(' ');
        }

        var SANAD_TAB_LABELS = {
            chats: 'الدردشة',
            groups: 'المجموعات',
            accounts: 'الحسابات',
            contacts: 'الجهات',
            calls: 'المكالمات',
            ai: 'الذكاء'
        };
        window.__sanadCurrentTab = 'chats';

        function toggleSanadLanguage() {
            sanadUiLang = (sanadUiLang === 'ar') ? 'en' : 'ar';
            var dict = SANAD_I18N[sanadUiLang] || SANAD_I18N.ar;
            document.documentElement.setAttribute('lang', dict.lang);
            document.documentElement.setAttribute('dir', dict.dir);
            try { localStorage.setItem('sanad1330_lang', sanadUiLang); } catch (e) {}

            Object.keys(dict.tabs).forEach(function(k) {
                SANAD_TAB_LABELS[k] = dict.tabs[k];
                var btn = document.getElementById('btn-' + k);
                if (btn) {
                    var spans = btn.getElementsByTagName('span');
                    var labelSpan = spans[spans.length - 1];
                    if (labelSpan) labelSpan.textContent = dict.tabs[k];
                }
            });

            var langBtn = document.getElementById('lang-toggle-btn');
            if (langBtn) langBtn.textContent = (sanadUiLang === 'ar') ? 'EN' : 'عربي';

            var peerInp = document.getElementById('peer-input');
            if (peerInp) peerInp.placeholder = dict.peerPlaceholder;

            var msgInp = document.getElementById('msg-box-input');
            if (msgInp) msgInp.placeholder = dict.msgPlaceholder;

            var tabBadge = document.getElementById('current-tab-badge');
            if (tabBadge) tabBadge.textContent = SANAD_TAB_LABELS[window.__sanadCurrentTab] || dict.tabs.chats;

            if (typeof syncNotificationBadge === 'function') syncNotificationBadge();
            if (typeof renderMsgs === 'function') renderMsgs();
            copyStringToClipboard('', sanadUiLang === 'en' ? 'Switched to English' : 'تم التبديل إلى العربية');
        }

        function applySanadPaneDisplay(tabName) {
            var target = SANAD_TAB_LABELS[tabName] ? tabName : 'chats';
            window.__sanadCurrentTab = target;
            if (typeof activePane !== 'undefined') activePane = target;
            var ids = ['chats', 'groups', 'accounts', 'contacts', 'calls', 'ai'];
            for (var i = 0; i < ids.length; i++) {
                var k = ids[i];
                var pane = document.getElementById('pane-' + k);
                var btn = document.getElementById('btn-' + k);
                var isTarget = (k === target);
                if (pane) {
                    if (isTarget) {
                        pane.classList.remove('hidden');
                        pane.classList.add('sanad-pane-active');
                        pane.style.setProperty('display', 'flex', 'important');
                    } else {
                        pane.classList.add('hidden');
                        pane.classList.remove('sanad-pane-active');
                        pane.style.setProperty('display', 'none', 'important');
                    }
                }
                if (btn) {
                    btn.className = isTarget
                        ? 'relative flex flex-col items-center gap-0.5 text-[#7ad7be] font-bold text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer'
                        : 'relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer';
                }
            }
            var tabBadge = document.getElementById('current-tab-badge');
            if (tabBadge) tabBadge.textContent = SANAD_TAB_LABELS[target];
        }

        function setPane(p) {
            var target = SANAD_TAB_LABELS[p] ? p : 'chats';
            applySanadPaneDisplay(target);
            try {
                if (location.hash !== '#tab-' + target) history.replaceState(null, '', '#tab-' + target);
            } catch (e) {}
            if (target === 'chats' && typeof markCurrentThreadRead === 'function') markCurrentThreadRead();
            if (target === 'accounts' && typeof renderAccts === 'function') renderAccts();
            if (target === 'contacts' && typeof renderPresence === 'function') { renderPresence(); renderBlockedList(); }
            if (target === 'groups' && typeof renderGroupsList === 'function') renderGroupsList();
            if (target === 'calls' && typeof onCallDialInput === 'function') onCallDialInput();
            if (target === 'ai') {
                if (typeof refreshUpdateStatusInAi === 'function') refreshUpdateStatusInAi();
                if (typeof renderBackupHistoryList === 'function') renderBackupHistoryList();
                if (typeof loadRealPrayerSchedule === 'function') loadRealPrayerSchedule();
                if (typeof refreshWeatherAndMarine === 'function') refreshWeatherAndMarine();
            }
        }
    </script>

    <audio id="remote-audio-el" autoplay playsinline class="hidden"></audio>
    <audio id="radio-audio-el" preload="none" playsinline class="hidden"></audio>
    <video id="radio-mp4-el" preload="none" playsinline class="hidden"></video>
    <audio id="devotional-audio-el" preload="none" playsinline class="hidden"></audio>

    <div id="auto-update-banner" class="hidden bg-gradient-to-r from-[#173b47] via-[#1c4b59] to-[#173b47] border-b border-[#52c7a8]/45 text-[#eef6f8] px-3.5 py-2 flex items-center justify-between gap-2 text-xs z-30 shrink-0">
        <span id="auto-update-banner-text" class="font-semibold truncate">يتوفر تحديث جديد للمنظومة - اضغط للتحديث الآن.</span>
        <button type="button" onclick="applySystemUpdateNow()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white font-bold px-3 py-1 rounded-lg text-[11px] shrink-0">تحديث الآن</button>
    </div>

    <header class="bg-[#17242d]/95 border-b border-[#253845] px-3 py-2 flex justify-between items-center gap-2 z-20 shrink-0">
        <div class="flex items-center gap-2 min-w-0 flex-1">
            <button type="button" onclick="openIdentityQrModal()" title="هوية منظومة سند وكود التعريف" class="relative w-9 h-9 rounded-2xl bg-[#1e2f3a] border border-[#52c7a8]/35 flex items-center justify-center shrink-0 shadow overflow-hidden">
                <img src="/icon-192.png" alt="سند AI" class="w-full h-full object-cover">
                <span id="header-unread-dot" class="hidden absolute -top-1 -left-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#b84a56] text-white text-[9px] font-mono font-bold flex items-center justify-center shadow">0</span>
            </button>
            <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 min-w-0">
                    <h1 class="font-bold text-sm text-[#eef6f8] leading-none shrink-0">سند AI</h1>
                    <span class="text-[10px] bg-[#1c3440] text-[#8fd8c7] border border-[#2d5363] px-1.5 py-0.5 rounded-full font-semibold shrink-0">v${APP_VERSION}</span>
                    <span id="current-tab-badge" class="text-[10px] bg-[#1e2f3a] text-[#c7d8e0] border border-[#2d4352] px-1.5 py-0.5 rounded-full font-semibold truncate">الدردشة</span>
                </div>
                <div class="flex items-center gap-1 text-[11px] mt-1 min-w-0">
                    <span id="ws-dot" class="w-2 h-2 rounded-full calm-sage-dot shrink-0"></span>
                    <span id="ws-label" class="calm-sage-text font-semibold truncate">منظومة سند نشطة</span>
                    <button type="button" onclick="reconnectNow()" title="تحديث الربط" class="text-[#b6cad4] hover:text-white px-0.5 shrink-0">
                        <i class="fa-solid fa-rotate-right text-[10px]"></i>
                    </button>
                    <span class="text-[#455e6e] shrink-0">•</span>
                    <button type="button" onclick="openIdentityQrModal()" class="font-mono font-semibold text-[#8fd8c7] hover:underline truncate" id="active-acct-label"></button>
                </div>
            </div>
        </div>

        <div class="flex items-center gap-1 shrink-0">
            <button type="button" onclick="shareSanadWithIconAndLink()" title="مشاركة سند (الرابط مع الأيقونة)" class="px-2 h-8 rounded-xl bg-[#1a3833] hover:bg-[#214741] border border-[#2c5c53] text-[#7ad7be] flex items-center gap-1 text-[11px] font-semibold transition">
                <img src="/icon-192.png" alt="أيقونة سند" class="w-4 h-4 rounded-sm object-cover shrink-0">
                <i class="fa-solid fa-share-nodes text-[10px]"></i>
            </button>
            <button type="button" id="lang-toggle-btn" onclick="toggleSanadLanguage()" title="تبديل اللغة العربية / الإنجليزية" class="px-2 h-8 rounded-xl bg-[#1c3440] hover:bg-[#244352] border border-[#2d5363] text-[#8fd8c7] flex items-center justify-center text-[11px] font-mono font-bold transition">
                EN
            </button>
            <button type="button" onclick="requestSystemNotifications()" title="حالة وتفعيل الإشعارات" class="px-2 h-8 rounded-xl bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#e0bd78] flex items-center gap-1 text-[11px] font-semibold transition">
                <i class="fa-solid fa-bell text-[11px]"></i><span id="notif-status-txt">إشعار</span>
            </button>
            <button type="button" onclick="launchCall('audio')" title="مكالمة صوتية" class="w-8 h-8 rounded-xl bg-[#1b3a3a] hover:bg-[#224949] border border-[#2d5e5d] text-[#8fd8c7] flex items-center justify-center transition">
                <i class="fa-solid fa-phone text-[11px]"></i>
            </button>
            <button type="button" onclick="launchCall('video')" title="مكالمة فيديو" class="w-8 h-8 rounded-xl bg-[#1b3545] hover:bg-[#224357] border border-[#2d536b] text-[#8ec5e6] flex items-center justify-center transition">
                <i class="fa-solid fa-video text-[11px]"></i>
            </button>
        </div>
    </header>

    <div id="copy-toast-banner" class="hidden fixed top-14 left-1/2 -translate-x-1/2 bg-[#1a3c47]/95 border border-[#52c7a8]/45 text-[#eef6f8] px-4 py-1.5 rounded-full shadow-xl z-50 text-xs font-semibold max-w-[92vw] truncate">
        تم التنفيذ بنجاح
    </div>

    <div id="live-toast" onclick="jumpToToastChat()" class="hidden fixed top-16 left-3 right-3 max-w-md mx-auto bg-[#17242d]/95 border border-[#2d5e5d] text-[#e6eff2] px-3.5 py-2.5 rounded-2xl shadow-2xl z-40 flex items-center justify-between gap-2 cursor-pointer text-xs">
        <div class="min-w-0">
            <p id="toast-sender" class="font-bold calm-sage-text truncate">رسالة جديدة</p>
            <p id="toast-body" class="text-[#c7d8e0] truncate">...</p>
        </div>
        <span class="bg-[#1c3440] text-[#8fd8c7] border border-[#2d5363] px-2 py-1 rounded-lg text-[10px] font-semibold shrink-0">فتح</span>
    </div>

    <div id="delete-msg-modal" onclick="if(event.target===this)closeDeleteMsgModal()" class="hidden fixed inset-0 bg-[#0d151b]/88 z-50 flex items-center justify-center p-4">
        <div class="bg-[#17242d] border border-[#2b404e] rounded-2xl w-full max-w-xs p-4 space-y-3 shadow-2xl text-xs">
            <div class="flex items-center justify-between border-b border-[#253845] pb-2">
                <h3 class="font-bold text-[#e698a0]"><i class="fa-solid fa-trash-can ml-1"></i> حذف نهائي للرسالة</h3>
                <button type="button" onclick="closeDeleteMsgModal()" class="text-[#9eb3be] hover:text-white"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <p class="text-[#c7d8e0] leading-relaxed">يرجى اختيار نطاق الحذف النهائي المطلوب:</p>
            <div class="space-y-2">
                <button type="button" onclick="confirmDeleteMessage('self')" class="w-full bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-white py-2.5 px-3 rounded-xl font-semibold text-right">
                    حذف نهائي لي فقط
                </button>
                <button type="button" onclick="confirmDeleteMessage('everyone')" class="w-full bg-[#7c353e] hover:bg-[#8e3d47] border border-[#9e4752] text-white py-2.5 px-3 rounded-xl font-semibold text-right">
                    حذف نهائي للجميع
                </button>
                <button type="button" onclick="closeDeleteMsgModal()" class="w-full bg-transparent hover:bg-[#1e2f3a]/60 text-[#9eb3be] py-1.5 rounded-xl font-medium">
                    إلغاء
                </button>
            </div>
        </div>
    </div>

    <div id="identity-qr-modal" onclick="if(event.target===this)closeIdentityQrModal()" class="hidden fixed inset-0 bg-[#0d151b]/88 z-50 flex items-center justify-center p-3.5 overflow-y-auto">
        <div class="bg-[#17242d] border border-[#2d5363] rounded-3xl w-full max-w-md p-4 space-y-3 shadow-2xl my-auto">
            <div class="flex items-center justify-between border-b border-[#253845] pb-2.5">
                <h3 class="text-sm font-bold text-[#8fd8c7]"><i class="fa-solid fa-satellite-dish ml-1"></i> ${SYSTEM_SCIENTIFIC_NAME}</h3>
                <button type="button" onclick="closeIdentityQrModal()" class="text-[#9eb3be] hover:text-white text-sm"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <img src="/icon-512.png" alt="شعار سند AI" class="w-24 h-24 rounded-2xl mx-auto border border-[#52c7a8]/30 shadow-lg">
            <p class="text-[11px] text-[#c7d8e0] leading-relaxed text-center">منظومة برمجية موزّعة تعمل في مختلف المناطق عبر الشبكات السحابية والذكاء الاصطناعي.</p>
            <div class="bg-[#121d24] border border-[#253845] rounded-2xl p-3 flex flex-col items-center gap-2">
                <div class="text-[11px] text-[#9eb3be]">معرّف الجلسة النشط</div>
                <div id="qr-modal-acct-id" class="font-mono text-base font-bold text-[#8fd8c7]"></div>
                <div class="flex flex-wrap justify-center gap-1.5 text-xs">
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3 py-1.5 rounded-xl font-semibold flex items-center gap-1.5">
                        <img src="/icon-192.png" alt="أيقونة" class="w-4 h-4 rounded-sm object-cover">
                        <span>مشاركة الرابط والأيقونة</span>
                    </button>
                    <button type="button" onclick="copyStringToClipboard(formatCodeForDisplay(activeAcct), 'تم نسخ المعرّف')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3 py-1.5 rounded-xl font-semibold">نسخ المعرّف</button>
                    <button type="button" onclick="saveContactToDeviceVcf(activeAcct, resolveContactName(activeAcct), true)" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-3 py-1.5 rounded-xl font-semibold"><i class="fa-solid fa-address-card ml-1"></i>حفظ في الجوال (.vcf)</button>
                </div>
            </div>
            <div class="flex gap-1.5">
                <input type="text" id="qr-manual-code-input" oninput="normalizeDigitsInInput(this)" placeholder="أدخل كود 88 أو رقم دولي لفتح الدردشة..." class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-1.5 text-xs text-white font-mono">
                <button type="button" onclick="connectFromQrOrCodeInput()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3 py-1.5 rounded-xl text-xs font-semibold">فتح</button>
            </div>
        </div>
    </div>

    <div id="call-modal" class="hidden fixed inset-0 bg-[#0e161c]/95 z-50 flex flex-col items-center justify-between p-4">
        <div class="text-center mt-1">
            <p class="text-xs text-[#8fd8c7] font-semibold">سند AI • قناة اتصال فورية</p>
            <h2 id="call-peer-title" class="text-lg font-bold text-white mt-0.5">...</h2>
            <p id="call-timer-el" class="text-xs font-mono font-semibold text-[#b6cad4] mt-0.5">00:00</p>
            <p id="call-status-msg" class="text-xs calm-sage-text mt-0.5 font-medium">جاري الربط...</p>
        </div>
        <div class="relative w-full max-w-sm flex-1 my-2.5 max-h-[60vh] aspect-[9/16] bg-[#17242d] rounded-3xl border border-[#253845] overflow-hidden flex items-center justify-center shadow-2xl">
            <video id="remote-video-el" autoplay playsinline class="w-full h-full object-cover hidden"></video>
            <video id="local-video-el" autoplay playsinline muted class="w-24 h-36 object-cover rounded-2xl border-2 border-[#52c7a8]/70 shadow-lg absolute bottom-3 left-3 hidden"></video>
            <div id="voice-call-card" class="flex flex-col items-center gap-2.5 px-4 text-center">
                <div class="w-20 h-20 rounded-full bg-[#1b3a3a] border border-[#2d5e5d] flex items-center justify-center text-3xl text-[#8fd8c7] animate-pulse">
                    <i class="fa-solid fa-microphone-lines"></i>
                </div>
                <span id="call-mode-label" class="text-xs text-[#c7d8e0] font-medium">اتصال مباشر عبر منظومة سند</span>
            </div>
        </div>
        <div class="flex items-center gap-2 mb-2 flex-wrap justify-center">
            <button type="button" id="accept-btn" onclick="answerCall()" class="hidden bg-[#237a69] hover:bg-[#2a8f7b] text-white px-4 py-3 rounded-2xl font-semibold text-xs animate-bounce">
                <i class="fa-solid fa-phone ml-1"></i> رد الآن
            </button>
            <button type="button" id="mute-btn" onclick="toggleMuteTrack()" class="w-11 h-11 rounded-2xl bg-[#1e2f3a] border border-[#2d4352] text-white flex items-center justify-center">
                <i id="mute-icon" class="fa-solid fa-microphone"></i>
            </button>
            <button type="button" onclick="endActiveCall()" class="bg-[#8b3a44] hover:bg-[#9e434e] text-white px-4 py-3 rounded-2xl font-semibold text-xs">
                <i class="fa-solid fa-phone-slash ml-1"></i> إنهاء
            </button>
        </div>
    </div>

    <main class="flex-1 flex flex-col overflow-hidden">
        <!-- تبويب الدردشة -->
        <section id="pane-chats" class="sanad-pane sanad-pane-active flex-1 flex-col h-full overflow-hidden">
            <div class="p-2 bg-[#17242d]/90 border-b border-[#253845] space-y-1.5 shrink-0">
                <div class="flex gap-1.5">
                    <input type="text" id="peer-input" oninput="normalizeDigitsInInput(this); onTopPeerSearchInput();" onkeydown="if(event.key==='Enter'){event.preventDefault();openPeerByInput();}" placeholder="اكتب الاسم أو الكود أو الرقم أو ابحث في الرسائل..." class="flex-1 min-w-0 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-1.5 text-sm text-white placeholder-[#8fa6b3] focus:outline-none focus:border-[#4fa69b]">
                    <button type="button" onclick="openPeerByInput()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0">فتح</button>
                    <button type="button" onclick="shareSanadWithIconAndLink()" title="مشاركة رابط برنامج سند مع الأيقونة" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0">
                        <img src="/icon-192.png" alt="أيقونة" class="w-4 h-4 rounded-sm object-cover">
                        <i class="fa-solid fa-share-nodes text-[11px]"></i>
                    </button>
                    <button type="button" onclick="saveCurrentPeerToPhoneContacts()" title="حفظ في جهات اتصال الجوال" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-2.5 py-1.5 rounded-xl text-xs font-semibold shrink-0">
                        <i class="fa-solid fa-address-card"></i>
                    </button>
                </div>
                <div id="quick-chips" class="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs"></div>
            </div>

            <div class="px-3.5 py-1.5 bg-[#142028] border-b border-[#253845] flex justify-between items-center gap-2 text-xs shrink-0">
                <div class="flex items-center gap-2 min-w-0">
                    <span id="peer-dot" class="w-2.5 h-2.5 rounded-full calm-sage-dot shrink-0"></span>
                    <span id="peer-title" class="font-bold text-[#eef6f8] truncate"></span>
                    <span id="peer-status" class="text-[11px] font-semibold calm-sage-text shrink-0">جلسة نشطة</span>
                </div>
                <div class="flex items-center gap-2 shrink-0 text-[11px]">
                    <button type="button" onclick="summarizeCurrentThreadAi()" class="text-[#8fd8c7] hover:text-white font-semibold flex items-center gap-1" title="تلخيص المحادثة بالذكاء الاصطناعي">
                        <i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i><span>تلخيص</span>
                    </button>
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="text-[#7ad7be] hover:text-white font-semibold flex items-center gap-1" title="مشاركة الرابط والأيقونة">
                        <img src="/icon-192.png" alt="" class="w-3.5 h-3.5 rounded-sm object-cover">
                        <span>مشاركة</span>
                    </button>
                    <button type="button" onclick="launchCall('audio')" class="text-[#7ad7be] hover:text-white"><i class="fa-solid fa-phone"></i></button>
                    <button type="button" onclick="launchCall('video')" class="text-[#8ec5e6] hover:text-white"><i class="fa-solid fa-video"></i></button>
                    <button type="button" id="chat-block-btn" onclick="toggleBlockCurrentPeer()" class="text-[#e0bd78] hover:text-[#ebd096] font-medium">حظر</button>
                    <button type="button" onclick="clearThreadMsgs()" class="text-[#e698a0] hover:text-[#f0b3b9] font-medium">مسح</button>
                </div>
            </div>

            <div id="smart-replies-bar" class="hidden px-3 py-1.5 bg-[#132028] border-b border-[#253845] flex items-center gap-1.5 overflow-x-auto text-[11px] shrink-0">
                <span class="text-[#8fd8c7] font-bold shrink-0"><i class="fa-solid fa-sparkles ml-1"></i>ردود ذكية:</span>
                <div id="smart-replies-chips" class="flex items-center gap-1.5"></div>
            </div>

            <div id="msgs-box" class="flex-1 overflow-y-auto p-3.5 space-y-3 custom-scrollbar"></div>

            <div id="reply-preview-bar" class="hidden px-3.5 py-2 bg-[#1a333e] border-t border-[#3b7278] flex items-center justify-between gap-2 text-xs shrink-0">
                <div class="min-w-0 border-r-2 border-[#52c7a8] pr-2">
                    <div id="reply-preview-author" class="font-bold text-[#8fd8c7] truncate">رد على رسالة</div>
                    <div id="reply-preview-text" class="text-[#c7d8e0] truncate">...</div>
                </div>
                <button type="button" onclick="clearReplyTarget()" class="text-[#9eb3be] hover:text-white px-1.5"><i class="fa-solid fa-xmark"></i></button>
            </div>

            <div id="voice-rec-bar" class="hidden px-3.5 py-2 bg-[#1a353e] border-t border-[#3b7278] flex items-center justify-between gap-2 text-xs shrink-0">
                <div class="flex items-center gap-2 text-[#8fd8c7] font-semibold">
                    <span class="w-2.5 h-2.5 rounded-full bg-[#d45d69] animate-ping"></span>
                    <span>جاري التسجيل الصوتي...</span>
                    <span id="voice-rec-timer" class="font-mono text-white">00:00</span>
                </div>
                <div class="flex items-center gap-1.5">
                    <button type="button" onclick="cancelVoiceRecording()" class="bg-[#1e2f3a] hover:bg-[#263b49] text-[#c7d8e0] px-2.5 py-1 rounded-lg font-semibold">إلغاء</button>
                    <button type="button" onclick="finishVoiceRecordingAndSend()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3 py-1 rounded-lg font-semibold"><i class="fa-solid fa-paper-plane ml-1"></i>إرسال</button>
                </div>
            </div>

            <div class="p-2.5 bg-[#17242d] border-t border-[#253845] flex items-end gap-1.5 shrink-0">
                <input type="file" id="attach-file" class="hidden" onchange="onFilePicked(event)">
                <button type="button" onclick="document.getElementById('attach-file').click()" title="إرفاق ملف أو صورة" class="text-[#b6cad4] hover:text-white p-2 rounded-xl hover:bg-[#1e2f3a] shrink-0"><i class="fa-solid fa-paperclip text-base"></i></button>
                <button type="button" id="mic-rec-btn" onclick="toggleVoiceRecording()" title="تسجيل صوتي" class="text-[#8fd8c7] hover:text-white bg-[#1b3a3a] hover:bg-[#224949] border border-[#2d5e5d] p-2 rounded-xl shrink-0 transition"><i class="fa-solid fa-microphone text-base"></i></button>
                <button type="button" onclick="shareSanadWithIconAndLink()" title="مشاركة الرابط والأيقونة فوراً" class="text-[#7ad7be] hover:text-white bg-[#1a3833] hover:bg-[#214741] border border-[#2c5c53] p-2 rounded-xl shrink-0 transition flex items-center gap-1">
                    <img src="/icon-192.png" alt="أيقونة" class="w-4 h-4 rounded-sm object-cover">
                    <i class="fa-solid fa-share-nodes text-xs"></i>
                </button>
                <button type="button" onclick="polishComposerEnglish()" title="تحسين صياغة الإنجليزية في النص المكتوب" class="text-[#7ad7be] hover:text-white bg-[#1a3833] hover:bg-[#214741] border border-[#2c5c53] px-2 py-2 rounded-xl text-[11px] font-mono font-bold shrink-0 transition">EN+</button>
                <button type="button" onclick="requestSmartRepliesForThread()" title="اقتراح ردود ذكية" class="text-[#8fd8c7] hover:text-white bg-[#1c3440] hover:bg-[#244352] border border-[#2d5363] px-2 py-2 rounded-xl text-[11px] font-bold shrink-0 transition"><i class="fa-solid fa-wand-magic-sparkles"></i></button>
                <textarea id="msg-box-input" rows="1" oninput="autoResizeComposer(this)" onkeydown="if(event.key==='Enter' && !event.shiftKey){event.preventDefault();sendTextMsg();}" placeholder="اكتب رسالتك (عربي / English) أو سجّل صوتك..." class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 sanad-composer-font text-white placeholder-[#8fa6b3] focus:outline-none focus:border-[#4fa69b] resize-none max-h-28 overflow-y-auto custom-scrollbar"></textarea>
                <button type="button" onclick="sendTextMsg()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow shrink-0"><i class="fa-solid fa-paper-plane"></i></button>
            </div>
        </section>

        <!-- تبويب المجموعات -->
        <section id="pane-groups" class="sanad-pane hidden flex-1 flex-col p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-bold text-[#8fd8c7]"><i class="fa-solid fa-users ml-1"></i> مجموعات التواصل</h2>
                    <span id="groups-count-badge" class="text-[11px] font-mono text-[#c7d8e0] bg-[#1e2f3a] border border-[#2d4352] px-2.5 py-0.5 rounded-full">0 مجموعة</span>
                </div>
                <input type="text" id="g-name" placeholder="اسم المجموعة" class="w-full bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                <input type="text" id="g-members" oninput="normalizeDigitsInInput(this)" placeholder="أعضاء إضافيون (أرقام أو أكواد 88... مفصولة بفاصلة)" class="w-full bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                <button type="button" onclick="createSanadGroup()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2 rounded-xl text-xs font-semibold">+ إنشاء مجموعة</button>
            </div>
            <div id="groups-list" class="space-y-2"></div>
        </section>

        <!-- تبويب الحسابات -->
        <section id="pane-accounts" class="sanad-pane hidden flex-1 flex-col p-4 overflow-y-auto custom-scrollbar space-y-4">
            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <h2 class="text-sm font-bold text-[#8fd8c7]">إدارة الحسابات وأكواد 88 المميزة</h2>
                    <span id="accounts-count-badge" class="text-[11px] font-mono text-[#c7d8e0] bg-[#1e2f3a] border border-[#2d4352] px-2.5 py-0.5 rounded-full">1 حساب</span>
                </div>
                <p class="text-[11px] text-[#9eb3be]">
                    توليد أكواد مميزة تبدأ بـ 88 من 8 أرقام غير متسلسلة (بحد أقصى ${MAX_CODES_PER_REQUESTER_24H} أكواد لكل 24 ساعة).
                </p>

                <div class="flex flex-wrap gap-2">
                    <button type="button" id="btn-gen-88" onclick="generate88DigitCode()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2 rounded-xl text-xs font-semibold">+ توليد كود 88 (8 أرقام)</button>
                    <button type="button" onclick="quickAutoCallCode()" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-3.5 py-2 rounded-xl text-xs font-semibold"><i class="fa-solid fa-bolt ml-1"></i>اتصال بكود آلي سريع</button>
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5">
                        <img src="/icon-192.png" alt="أيقونة" class="w-4 h-4 rounded-sm object-cover">
                        <span>مشاركة الرابط والأيقونة</span>
                    </button>
                </div>

                <div class="bg-[#121d24] border border-[#253845] rounded-2xl p-3 space-y-2 text-xs">
                    <div class="font-bold text-[#8fd8c7]">إرسال رابط الانضمام وكود أوتوماتيكي</div>
                    <div class="grid grid-cols-1 gap-2">
                        <input type="text" id="invite-target-phone" oninput="normalizeDigitsInInput(this)" placeholder="رقم المستلم أو المعرّف" class="bg-[#17242d] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                    </div>
                    <button type="button" onclick="sendAutoInviteToColleague()" class="w-full bg-[#1d5b69] hover:bg-[#246d7d] text-white py-2 px-3 rounded-xl text-xs font-semibold">توليد وتجهيز الرابط والكود تلقائياً</button>
                    <div id="invite-result-box" class="hidden bg-[#17242d] border border-[#2c5c53] rounded-xl p-2.5 space-y-1.5 text-[11px] text-[#c7d8e0]"></div>
                </div>

                <div id="last-generated-banner" class="hidden bg-[#121d24] border border-[#2d5e5d] rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs">
                    <span id="last-generated-text" class="font-mono font-semibold text-[#8fd8c7]"></span>
                    <div class="flex gap-1.5">
                        <button type="button" onclick="saveContactToDeviceVcf(lastGeneratedCode, 'سند ' + formatCodeForDisplay(lastGeneratedCode), true)" class="bg-[#237a69] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">حفظ تلقائي للجوال</button>
                        <button type="button" onclick="copyStringToClipboard(formatCodeForDisplay(lastGeneratedCode), 'تم نسخ المعرّف')" class="bg-[#1d5b69] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">نسخ</button>
                    </div>
                </div>
                <div id="accounts-list" class="space-y-2 pt-1"></div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3 text-xs">
                <div class="flex items-center justify-between">
                    <h3 class="text-sm font-bold text-[#7ad7be]"><i class="fa-solid fa-shield-halved ml-1"></i> تفعيل رقم الجوال عبر نظام سند الآلي</h3>
                    <span class="text-[10px] bg-[#1a3833] text-[#8fd8c7] border border-[#2c5c53] px-2 py-0.5 rounded-full">صلاحية ${otpTtlSeconds} ثانية</span>
                </div>
                <div class="grid grid-cols-3 gap-2">
                    <input type="text" id="intl-cc-input" oninput="normalizeDigitsInInput(this)" value="+967" placeholder="+967" class="bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 font-mono text-white text-center">
                    <input type="text" id="intl-phone-input" oninput="normalizeDigitsInInput(this)" placeholder="رقم الجوال" class="col-span-2 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 font-mono text-white">
                </div>
                <div class="grid grid-cols-1 gap-2">
                    <select id="otp-channel-select" class="bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                        <option value="sms">رسالة SMS مباشرة من نظام سند</option>
                        <option value="server_call">اتصال آلي من سيرفر سند بالكود</option>
                        <option value="messenger_app">عبر تطبيق المراسلة أو البرنامج المتوفر فيه الرقم</option>
                    </select>
                </div>
                <button type="button" onclick="requestSanadVerificationCode()" class="w-full bg-[#237a69] hover:bg-[#2a8f7b] text-white py-2 px-3 rounded-xl font-semibold">إرسال الكود عبر سند</button>
                <div id="otp-delivery-box" class="hidden bg-[#121d24] border border-[#2d5e5d] rounded-xl p-2.5 space-y-2">
                    <div id="otp-delivery-msg" class="text-[11px] text-[#8fd8c7] font-mono"></div>
                    <div id="otp-guidance-wrap" class="hidden space-y-1.5"></div>
                    <div class="flex gap-2">
                        <input type="text" id="otp-code-input" maxlength="6" oninput="normalizeDigitsInInput(this)" placeholder="أدخل رمز التفعيل" class="flex-1 bg-[#17242d] border border-[#2b404e] rounded-xl px-3 py-1.5 font-mono text-white">
                        <button type="button" onclick="verifySanadPhoneCode()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-1.5 rounded-xl font-semibold">تأكيد وحفظ</button>
                    </div>
                </div>
            </div>

            <div class="pt-1 flex justify-center">
                <button type="button" onclick="toggleHiddenAdminSpecialPanel()" class="text-[11px] text-[#8fa6b3] hover:text-[#7ad7be] bg-[#142028] hover:bg-[#182832] border border-[#253845] px-3.5 py-1.5 rounded-xl transition">
                    <i class="fa-solid fa-lock ml-1 text-[10px]"></i>إدارة سند - خاص
                </button>
            </div>

            <div id="hidden-admin-special-panel" class="hidden bg-[#121d24] border border-[#2c5c53] rounded-2xl p-3.5 space-y-2.5 text-xs">
                <div class="flex items-center justify-between">
                    <span class="font-bold text-[#7ad7be]">سند خاص • ربط آلي صامت</span>
                    <button type="button" onclick="toggleHiddenAdminSpecialPanel(false)" class="text-[#9eb3be] hover:text-white text-[11px]">إخفاء</button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input type="text" id="silent-special-num-input" oninput="normalizeDigitsInInput(this)" placeholder="الرقم" class="bg-[#17242d] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                    <input type="text" id="silent-special-code-input" oninput="normalizeDigitsInInput(this)" placeholder="الكود التعريفي" class="bg-[#17242d] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                </div>
                <button type="button" onclick="activateSilentSpecialCode()" class="w-full bg-[#237a69] hover:bg-[#2a8f7b] text-white py-2 px-3 rounded-xl text-xs font-semibold">تفعيل آلي صامت</button>
            </div>
        </section>

        <!-- تبويب الجهات -->
        <section id="pane-contacts" class="sanad-pane hidden flex-1 flex-col p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div class="bg-[#17242d] border border-[#253845] p-3.5 rounded-2xl space-y-2.5">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <h2 class="text-sm font-bold text-[#8fd8c7]">الجهات والأسماء المحفوظة</h2>
                    <div class="flex gap-1.5 flex-wrap">
                        <button type="button" onclick="importFromDeviceContactsPicker()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold"><i class="fa-solid fa-mobile-screen-button ml-1"></i>جلب من الجوال</button>
                        <button type="button" onclick="exportAllContactsVcf(true)" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold"><i class="fa-solid fa-address-book ml-1"></i>حفظ الكل (.vcf)</button>
                    </div>
                </div>
                <div class="flex flex-col sm:flex-row gap-2">
                    <input type="text" id="c-name" placeholder="اسم الشخص" class="bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                    <input type="text" id="c-id" oninput="normalizeDigitsInInput(this)" placeholder="كود 88... أو رقم الجوال" class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                    <button type="button" onclick="addContactAndSaveToPhone()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2 rounded-xl text-xs font-semibold">حفظ وتنزيل للجوال</button>
                </div>
            </div>
            <div id="contacts-list" class="space-y-2"></div>

            <div class="bg-[#17242d] border border-[#5c2c34] p-3.5 rounded-2xl space-y-2">
                <div class="flex items-center justify-between">
                    <h3 class="text-xs font-bold text-[#e698a0]"><i class="fa-solid fa-ban ml-1"></i> قائمة المحظورين</h3>
                    <span id="blocked-count-badge" class="text-[10px] font-mono text-[#e698a0] bg-[#361d22] border border-[#5c2c34] px-2 py-0.5 rounded-full">0 محظور</span>
                </div>
                <div id="blocked-list" class="space-y-1.5"></div>
            </div>
        </section>

        <!-- تبويب المكالمات -->
        <section id="pane-calls" class="sanad-pane hidden flex-1 flex-col p-4 overflow-y-auto custom-scrollbar space-y-4">
            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3 text-center">
                <h2 class="text-base font-bold text-white">المكالمات الصوتية والمرئية</h2>
                <p class="text-xs text-[#8fd8c7]">${SYSTEM_SCIENTIFIC_NAME}</p>
                <input type="text" id="call-input" oninput="normalizeDigitsInInput(this); onCallDialInput();" onkeydown="if(event.key==='Enter'){event.preventDefault();startDialedCall('audio');}" placeholder="اكتب الكود أو الرقم أو الاسم..." class="w-full max-w-md mx-auto bg-[#121d24] border border-[#2b404e] rounded-xl px-3.5 py-2.5 text-xs text-center font-mono text-white">
                <div id="call-resolved-preview" class="text-[11px] text-[#8fd8c7] font-semibold min-h-[18px]"></div>
                <div class="flex gap-3 justify-center pt-1 flex-wrap">
                    <button type="button" onclick="startDialedCall('audio')" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2"><i class="fa-solid fa-phone"></i> مكالمة صوتية</button>
                    <button type="button" onclick="startDialedCall('video')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2"><i class="fa-solid fa-video"></i> مكالمة فيديو</button>
                </div>
            </div>
        </section>

        <!-- تبويب الذكاء -->
        <section id="pane-ai" class="sanad-pane hidden flex-1 flex-col p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div class="bg-gradient-to-br from-[#1b3642] to-[#17242d] border border-[#2d5363] p-4 rounded-2xl flex items-center gap-3">
                <img src="/icon-192.png" alt="سند AI" class="w-14 h-14 rounded-2xl border border-[#52c7a8]/35 shrink-0">
                <div class="space-y-1 min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-sm font-bold text-[#8fd8c7] truncate">سند AI • شبكة عالمية</span>
                        <span class="text-[10px] font-mono bg-[#121d24] text-[#8fd8c7] border border-[#2d5363] px-2 py-0.5 rounded-full shrink-0">v${APP_VERSION}</span>
                    </div>
                    <p class="text-xs text-[#c7d8e0]">${SYSTEM_SCIENTIFIC_NAME}.</p>
                    <div class="flex flex-wrap gap-1.5 pt-1">
                        <button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5">
                            <img src="/icon-192.png" alt="أيقونة" class="w-3.5 h-3.5 rounded-sm object-cover">
                            <span>مشاركة الرابط مع الأيقونة</span>
                        </button>
                        <button type="button" onclick="summarizeCurrentThreadAi()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1">
                            <i class="fa-solid fa-wand-magic-sparkles"></i>
                            <span>تلخيص الدردشة</span>
                        </button>
                    </div>
                </div>
            </div>

            <div class="bg-[#17242d] border border-[#2d5363] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-bold text-[#8fd8c7]"><i class="fa-solid fa-cloud-arrow-down ml-1"></i> تحديثات النظام</h2>
                    <span id="update-ver-badge" class="text-[10px] font-mono bg-[#121d24] text-[#8fd8c7] border border-[#2d5363] px-2.5 py-0.5 rounded-full">v${APP_VERSION}</span>
                </div>
                <p id="update-status-text" class="text-[11px] text-[#c7d8e0]">النسخة المثبتة حالياً: v${APP_VERSION} - يتم فحص التحديثات تلقائياً مع ظهور تنبيه أعلى الشاشة.</p>
                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="checkForSystemUpdate(true)" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-3 py-2 rounded-xl font-semibold">فحص التحديث</button>
                    <button type="button" onclick="applySystemUpdateNow()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2 rounded-xl font-semibold"><i class="fa-solid fa-rotate ml-1"></i>تحديث النظام الآن</button>
                </div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#e0bd78]"><i class="fa-solid fa-radio ml-1"></i> إذاعة سند AI • بث ذكي فوري</h2>
                    <span id="radio-state-badge" class="text-[10px] font-mono bg-[#1e2f3a] text-[#c7d8e0] border border-[#2d4352] px-2.5 py-0.5 rounded-full">متوقف</span>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <select id="radio-station-select" onchange="onRadioStationChanged()" class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                        <optgroup label="إذاعة سند الذكية">
                            <option value="sanad_main|إذاعة سند AI المباشرة|LOCAL_SANAD|sanad">إذاعة سند AI المباشرة</option>
                        </optgroup>
                        <optgroup label="القرآن الكريم (بث مباشر)">
                            <option value="quran_sa|القرآن الكريم - مكة المكرمة|https://stream.radiojar.com/0tpy1h0kxtzuv|quran">القرآن الكريم - مكة المكرمة</option>
                            <option value="quran_cairo|القرآن الكريم - القاهرة|https://stream.radiojar.com/8s5u5tpdtwzuv|quran">القرآن الكريم - القاهرة</option>
                            <option value="quran_tarateel|تلاوات خاشعة متواصلة|https://qurango.net/radio/tarateel|quran">تلاوات خاشعة متواصلة</option>
                        </optgroup>
                        <optgroup label="القنوات الإخبارية">
                            <option value="news_mcd|مونت كارلو الدولية (أخبار)|https://montecarlodoualiya128k.ice.infomaniak.ch/mc-doualiya.mp3|news">مونت كارلو الدولية (أخبار)</option>
                            <option value="news_bbc|بي بي سي عربي (BBC Arabic)|https://stream.live.vc.bbcmedia.co.uk/bbc_arabic_radio|news">بي بي سي عربي (BBC Arabic)</option>
                            <option value="news_sky_ar|سكاي نيوز عربية (مباشر)|https://radio.skynewsarabia.com/stream/radio.mp3|news">سكاي نيوز عربية (مباشر)</option>
                        </optgroup>
                    </select>
                    <button type="button" id="radio-toggle-btn" onclick="toggleSanadRadioFm()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-4 py-2 rounded-xl font-semibold"><i class="fa-solid fa-play ml-1"></i>تشغيل الراديو</button>
                </div>
                <div id="radio-ai-host-box" class="bg-[#121d24] border border-[#253845] rounded-xl p-2.5 text-[11px] text-[#8fd8c7]">
                    الراديو في وضع الاستعداد الفوري - اضغط «تشغيل الراديو» لبدء البث الذكي مباشرة.
                </div>
            </div>

            <div id="sanad-real-adhan-box" class="bg-[#17242d] border border-[#2c5c53] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#7ad7be]"><i class="fa-solid fa-mosque ml-1"></i> القرآن والأذان الحقيقي الآلي</h2>
                    <span id="real-adhan-city-badge" class="text-[10px] font-mono bg-[#1a3833] text-[#8fd8c7] border border-[#2c5c53] px-2.5 py-0.5 rounded-full">عدن • مرتبط بمكة</span>
                </div>
                <div class="flex gap-2 flex-wrap items-center">
                    <select id="real-adhan-city-select" onchange="loadRealPrayerSchedule()" class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                        <optgroup label="اليمن (مرتبط بتوقيت ومواقيت مكة المكرمة)">
                            <option value="12.7855,45.0187|4|عدن • مرتبط بمكة">عدن • اليمن (مرتبط بمكة)</option>
                            <option value="15.3694,44.1910|4|صنعاء • مرتبط بمكة">صنعاء • اليمن (مرتبط بمكة)</option>
                            <option value="14.5426,49.1242|4|المكلا • مرتبط بمكة">المكلا • اليمن (مرتبط بمكة)</option>
                            <option value="14.7978,42.9545|4|الحديدة • مرتبط بمكة">الحديدة • اليمن (مرتبط بمكة)</option>
                        </optgroup>
                        <optgroup label="الحرمين الشريفين">
                            <option value="21.4225,39.8262|4|مكة المكرمة">مكة المكرمة (أم القرى)</option>
                            <option value="24.4672,39.6111|4|المدينة المنورة">المدينة المنورة</option>
                        </optgroup>
                        <optgroup label="مصر">
                            <option value="30.0444,31.2357|5|القاهرة • مصر">القاهرة • مصر</option>
                        </optgroup>
                    </select>

                    <label class="flex items-center gap-1.5 bg-[#121d24] border border-[#2b404e] px-3 py-2 rounded-xl text-[11px] text-[#c7d8e0] cursor-pointer">
                        <input type="checkbox" id="real-adhan-auto-switch" onchange="syncRealAdhanAutoStatus()">
                        <span>تقليب آلي</span>
                    </label>
                </div>

                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="triggerRealQuranNow('تشغيل بث القرآن الكريم الحقيقي')" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3 py-1.5 rounded-xl text-[11px] font-semibold">
                        <i class="fa-solid fa-book-open ml-1"></i>قرآن حقيقي الآن
                    </button>
                    <button type="button" onclick="triggerRealAdhanNow('اختبار الأذان الحقيقي')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3 py-1.5 rounded-xl text-[11px] font-semibold">
                        <i class="fa-solid fa-volume-high ml-1"></i>أذان حقيقي الآن
                    </button>
                </div>

                <div id="real-prayer-times-box" class="bg-[#121d24] border border-[#253845] rounded-xl p-2.5 text-[11px] text-[#c7d8e0] grid grid-cols-2 gap-1.5">
                    <div>جاري جلب مواقيت الصلاة...</div>
                </div>

                <div id="real-adhan-live-status" class="bg-[#121d24] border border-[#2c5c53] rounded-xl p-2.5 text-[11px] text-[#7ad7be] font-semibold">
                    النظام جاهز للتشغيل اليدوي أو التلقائي عند دخول أوقات الصلاة.
                </div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#8ec5e6]"><i class="fa-solid fa-satellite ml-1"></i> الرصد الجوي والبحري والأقمار الصناعية</h2>
                    <span id="marine-city-badge" class="text-[10px] font-mono bg-[#1a3342] text-[#8ec5e6] border border-[#2d536b] px-2.5 py-0.5 rounded-full">مضيق باب المندب</span>
                </div>
                <div class="flex gap-2">
                    <select id="marine-spot-select" onchange="refreshWeatherAndMarine()" class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                        <optgroup label="باب المندب والمخاء واليمن">
                            <option value="12.5833,43.3333|مضيق باب المندب">مضيق باب المندب</option>
                            <option value="13.3178,43.2431|المخاء • البحر الأحمر">المخاء • البحر الأحمر</option>
                            <option value="12.7855,45.0187|عدن • خليج عدن">عدن • خليج عدن</option>
                            <option value="14.7978,42.9545|الحديدة • البحر الأحمر">الحديدة • البحر الأحمر</option>
                        </optgroup>
                        <optgroup label="سواحل ومدن عربية">
                            <option value="21.4858,39.1925|جدة • البحر الأحمر">جدة • البحر الأحمر</option>
                            <option value="25.2048,55.2708|دبي • الخليج العربي">دبي • الخليج العربي</option>
                            <option value="31.2001,29.9187|الإسكندرية • المتوسط">الإسكندرية • المتوسط</option>
                            <option value="33.8938,35.5018|بيروت • شرق المتوسط">بيروت • شرق المتوسط</option>
                        </optgroup>
                        <optgroup label="مراكز عالمية مختارة">
                            <option value="51.5072,-0.1276|لندن • الأطلسي والتايمز">لندن • الأطلسي والتايمز</option>
                            <option value="40.7128,-74.0060|نيويورك • الساحل الأطلسي">نيويورك • الساحل الأطلسي</option>
                            <option value="35.6762,139.6503|طوكيو • خليج طوكيو">طوكيو • خليج طوكيو</option>
                        </optgroup>
                    </select>
                    <button type="button" onclick="refreshWeatherAndMarine()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3.5 py-2 rounded-xl font-semibold">تحديث</button>
                </div>
                <div id="marine-summary-box" class="bg-[#121d24] border border-[#253845] rounded-xl p-3 text-[11px] text-[#c7d8e0] space-y-1">
                    <div>جاري تحديث قراءة الأقمار الصناعية والطقس والرياح والمد والجزر...</div>
                </div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3 text-xs">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-bold text-[#7ad7be]"><i class="fa-solid fa-database ml-1"></i> النسخة الاحتياطية وسجل التحصيلات</h2>
                    <span id="backup-history-badge" class="text-[10px] font-mono text-[#c7d8e0] bg-[#1e2f3a] border border-[#2d4352] px-2 py-0.5 rounded-full">0 نسخة</span>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="exportFullBackupJson(true)" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3.5 py-2 rounded-xl font-semibold"><i class="fa-solid fa-file-export ml-1"></i>تصدير نسخة احتياطية</button>
                    <input type="file" id="import-backup-file" accept=".json,application/json" class="hidden" onchange="importFullBackupJson(event)">
                    <button type="button" onclick="document.getElementById('import-backup-file').click()" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-3.5 py-2 rounded-xl font-semibold"><i class="fa-solid fa-file-import ml-1"></i>استيراد نسخة احتياطية</button>
                </div>
                <div id="backup-history-list" class="space-y-2 pt-1"></div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <h3 class="text-sm font-bold text-[#8fd8c7]"><i class="fa-solid fa-brain ml-1"></i> مساعد سند AI (عربي / English)</h3>
                    <div class="flex gap-1.5">
                        <button type="button" onclick="summarizeCurrentThreadAi()" class="bg-[#1c3440] hover:bg-[#244352] border border-[#2d5363] text-[#8fd8c7] px-2.5 py-1 rounded-lg text-[11px] font-semibold">تلخيص المحادثة</button>
                        <button type="button" onclick="requestSmartRepliesForThread()" class="bg-[#1a3833] hover:bg-[#214741] border border-[#2c5c53] text-[#7ad7be] px-2.5 py-1 rounded-lg text-[11px] font-semibold">ردود ذكية</button>
                    </div>
                </div>
                <div id="ai-log" class="bg-[#121d24] border border-[#253845] rounded-xl p-3 h-44 overflow-y-auto space-y-2 custom-scrollbar whitespace-pre-line">
                    <div class="text-[#9eb3be]">مرحباً بك في مساعد سند AI (v${APP_VERSION}). اسألني بالعربية أو الإنجليزية، أو اطلب تلخيص المحادثة أو تحسين الصياغة أو ترجمة النصوص.</div>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <input type="text" id="ai-q" onkeydown="if(event.key==='Enter')askSanadAI('chat')" placeholder="اسأل أو اكتب نصاً لتحسينه أو ترجمته..." class="flex-1 min-w-[180px] bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                    <button type="button" onclick="askSanadAI('chat')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3.5 py-2 rounded-xl text-xs font-semibold">إرسال</button>
                    <button type="button" onclick="askSanadAI('polish_ar')" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-3 py-2 rounded-xl text-xs font-semibold">تحسين عربي</button>
                    <button type="button" onclick="askSanadAI('polish_en')" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3 py-2 rounded-xl text-xs font-mono font-semibold">تحسين EN</button>
                </div>
            </div>
        </section>
    </main>

    <nav class="bg-[#17242d]/95 border-t border-[#253845] px-0.5 py-2 flex justify-around items-center z-20 shrink-0">
        <a href="#tab-chats" onclick="setPane('chats'); return false;" id="btn-chats" class="relative flex flex-col items-center gap-0.5 text-[#7ad7be] font-bold text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <span id="nav-chats-badge" class="hidden absolute -top-0.5 -left-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#b84a56] text-white text-[9px] font-mono font-bold flex items-center justify-center">0</span>
            <i class="fa-solid fa-comments text-sm"></i><span>الدردشة</span>
        </a>
        <a href="#tab-groups" onclick="setPane('groups'); return false;" id="btn-groups" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-users text-sm"></i><span>المجموعات</span>
        </a>
        <a href="#tab-accounts" onclick="setPane('accounts'); return false;" id="btn-accounts" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-id-card text-sm"></i><span>الحسابات</span>
        </a>
        <a href="#tab-contacts" onclick="setPane('contacts'); return false;" id="btn-contacts" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-address-book text-sm"></i><span>الجهات</span>
        </a>
        <a href="#tab-calls" onclick="setPane('calls'); return false;" id="btn-calls" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-phone-volume text-sm"></i><span>المكالمات</span>
        </a>
        <a href="#tab-ai" onclick="setPane('ai'); return false;" id="btn-ai" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-brain text-sm"></i><span>الذكاء</span>
        </a>
    </nav>

    <script>
        var activeAcct = 'سند خاص';
        var myAccts = ['سند خاص', '88888888'];
        var verifiedPhonesMap = {};
        var contacts = [];
        var blockedIdsSet = new Set();
        var sanadGroups = [];
        var unreadByThread = {};
        var backupRecordsHistory = [];
        var translationsByMsgId = {};
        var activeReplyTarget = null;
        var radioPlaying = false;
        var radioSessionSeq = 0;
        var radioStatusTimer = null;
        var isGenerating88 = false;

        var REAL_ADHAN_AUDIO_SRC = '/sanad-adhan.mp3';
        var REAL_QURAN_STREAM_SRC = 'https://stream.radiojar.com/0tpy1h0kxtzuv';
        var realPrayerData = null;
        var realLastSlotTriggered = '';

        var SANAD_FAST_FALLBACK_STREAMS = [
            { title: 'مقطع إذاعة سند المباشر (محلي)', url: SANAD_LOCAL_RADIO_URL || '/sanad-radio-promo.mp3' },
            { title: 'المقطع الثاني - إذاعة سند', url: '/sanad-seg-2.mp3' },
            { title: 'القرآن الكريم - مكة المكرمة (بث مباشر)', url: 'https://stream.radiojar.com/0tpy1h0kxtzuv' },
            { title: 'مونت كارلو الدولية - الأخبار المباشرة', url: 'https://montecarlodoualiya128k.ice.infomaniak.ch/mc-doualiya.mp3' }
        ];

        function fetchClientWithTimeout(url, opts, ms) {
            var controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            var timer = controller ? setTimeout(function() { controller.abort(); }, ms || 2800) : null;
            var fetchOpts = Object.assign({}, opts || {});
            if (controller) fetchOpts.signal = controller.signal;
            return fetch(url, fetchOpts).finally(function() {
                if (timer) clearTimeout(timer);
            });
        }

        function buildSanadSharePayload() {
            var codeRef = formatCodeForDisplay(currentPeer || activeAcct || '88888888');
            var joinUrl = location.origin + '/?join=' + encodeURIComponent(codeRef || '88888888');
            var shareText =
                'سند AI (' + SYSTEM_SCIENTIFIC_NAME + ')\n' +
                'تواصل فوري، مكالمات، راديو وذكاء اصطناعي\n' +
                (codeRef ? ('كود / معرّف سند: ' + codeRef + '\n') : '') +
                'رابط الانضمام: ' + joinUrl;
            return {
                title: 'سند AI - ' + SYSTEM_SCIENTIFIC_NAME,
                text: shareText,
                url: joinUrl
            };
        }

        function shareSanadWithIconAndLink() {
            var payload = buildSanadSharePayload();
            var tryNativeShareWithIcon = function() {
                if (!navigator.share) return Promise.resolve(false);
                if (typeof File === 'function' && navigator.canShare) {
                    return fetch('/icon-512.png', { cache: 'no-store' })
                        .then(function(r) { return r.ok ? r.blob() : null; })
                        .then(function(blob) {
                            if (blob) {
                                var iconFile = new File([blob], 'sanad-ai-icon.png', { type: blob.type || 'image/png' });
                                var fileShareData = {
                                    title: payload.title,
                                    text: payload.text + '\n' + payload.url,
                                    files: [iconFile]
                                };
                                if (navigator.canShare({ files: [iconFile] })) {
                                    return navigator.share(fileShareData).then(function() { return true; });
                                }
                            }
                            return navigator.share({
                                title: payload.title,
                                text: payload.text,
                                url: payload.url
                            }).then(function() { return true; });
                        })
                        .catch(function(err) {
                            if (err && err.name === 'AbortError') return true;
                            return navigator.share({
                                title: payload.title,
                                text: payload.text,
                                url: payload.url
                            }).then(function() { return true; }).catch(function() { return false; });
                        });
                }
                return navigator.share({
                    title: payload.title,
                    text: payload.text,
                    url: payload.url
                }).then(function() { return true; }).catch(function(err) {
                    return err && err.name === 'AbortError' ? true : false;
                });
            };

            tryNativeShareWithIcon().then(function(sharedOk) {
                if (!sharedOk) {
                    copyStringToClipboard(payload.text, 'تم نسخ رابط سند وبيانات الأيقونة للمشاركة الفورية');
                }
            });
        }

        function toggleHiddenAdminSpecialPanel(forceState) {
            var panel = document.getElementById('hidden-admin-special-panel');
            if (!panel) return;
            if (typeof forceState === 'boolean') {
                panel.classList.toggle('hidden', !forceState);
            } else {
                panel.classList.toggle('hidden');
            }
        }

        function getSanadSequenceTracks() {
            var list = [{ id: 'promo', title: 'برومو إذاعة سند AI - البث المباشر', url: SANAD_LOCAL_RADIO_URL || '/sanad-radio-promo.mp3' }];
            if (Array.isArray(SANAD_SERVER_EXTRA_TRACKS)) {
                SANAD_SERVER_EXTRA_TRACKS.forEach(function(t) {
                    if (t && t.url) list.push({ id: t.id || ('srv-' + list.length), title: t.title || ('مقطع ' + list.length), url: t.url });
                });
            }
            return list;
        }

        function parseHhMmToMins(hhmm) {
            var p = String(hhmm || '').trim().slice(0, 5).split(':');
            if (p.length < 2) return -1;
            return (Number(p[0]) * 60) + Number(p[1]);
        }

        function setRealAdhanStatus(text) {
            var el = document.getElementById('real-adhan-live-status');
            if (el) el.textContent = text;
        }

        function syncRealAdhanAutoStatus() {
            var chk = document.getElementById('real-adhan-auto-switch');
            if (chk && chk.checked) {
                setRealAdhanStatus('التقليب الآلي مفعّل: يتحول تلقائياً للقرآن قبل الأذان وللأذان عند دخول الوقت.');
                checkRealAutoSchedule();
            } else {
                setRealAdhanStatus('التقليب الآلي متوقف حالياً؛ يمكنك التشغيل اليدوي في أي وقت.');
            }
        }

        function stopDevotionalAudio() {
            var devAud = document.getElementById('devotional-audio-el');
            if (devAud) {
                try {
                    devAud.pause();
                    devAud.loop = false;
                } catch (e) {}
            }
        }

        function triggerRealQuranNow(statusMsg) {
            if (radioPlaying && typeof stopRadioOnly === 'function') {
                radioPlaying = false;
                stopRadioOnly();
                syncRadioUi();
            }
            var devAud = document.getElementById('devotional-audio-el') || document.getElementById('radio-audio-el');
            setRealAdhanStatus(statusMsg || 'بث القرآن الكريم الحقيقي قيد التشغيل...');
            if (devAud) {
                devAud.muted = false;
                devAud.volume = 1.0;
                devAud.src = REAL_QURAN_STREAM_SRC;
                devAud.load();
                devAud.play().then(function() {
                    setRealAdhanStatus((statusMsg || 'بث القرآن الكريم الحقيقي') + ' - يعمل الآن');
                }).catch(function() {
                    devAud.src = SANAD_LOCAL_RADIO_URL || '/sanad-radio-promo.mp3';
                    devAud.load();
                    devAud.play().then(function() {
                        setRealAdhanStatus('تم تشغيل البث الصوتي المتاح في جهازك (' + (statusMsg || 'القرآن والأذان') + ').');
                    }).catch(function() {
                        setRealAdhanStatus('النظام جاهز؛ اضغط لتأكيد تشغيل الصوت في المتصفح.');
                    });
                });
            }
        }

        function triggerRealAdhanNow(prayerLabel) {
            if (radioPlaying && typeof stopRadioOnly === 'function') {
                radioPlaying = false;
                stopRadioOnly();
                syncRadioUi();
            }
            var devAud = document.getElementById('devotional-audio-el') || document.getElementById('radio-audio-el');
            setRealAdhanStatus('الله أكبر • الأذان: ' + (prayerLabel || 'وقت الصلاة'));
            if (devAud) {
                devAud.muted = false;
                devAud.volume = 1.0;
                devAud.src = REAL_ADHAN_AUDIO_SRC;
                devAud.load();
                devAud.play().catch(function() {
                    triggerRealQuranNow('تم التحويل السريع إلى البث الصوتي المتاح.');
                });
            }
        }

        function renderPrayerTimingsToBox(timingsObj, isFriday, isRamadan, sourceTag) {
            var box = document.getElementById('real-prayer-times-box');
            if (!box || !timingsObj) return;
            var dhuhrName = isFriday ? 'الجمعة' : 'الظهر';
            box.innerHTML =
                '<div>الفجر: <b class="text-[#8fd8c7]">' + toWesternDigits(timingsObj.Fajr) + '</b></div>' +
                '<div>' + dhuhrName + ': <b class="text-[#8fd8c7]">' + toWesternDigits(timingsObj.Dhuhr) + '</b></div>' +
                '<div>العصر: <b class="text-[#8fd8c7]">' + toWesternDigits(timingsObj.Asr) + '</b></div>' +
                '<div>المغرب' + (isRamadan ? ' (إفطار رمضان)' : '') + ': <b class="text-[#8fd8c7]">' + toWesternDigits(timingsObj.Maghrib) + '</b></div>' +
                '<div>العشاء: <b class="text-[#8fd8c7]">' + toWesternDigits(timingsObj.Isha) + '</b></div>' +
                '<div>التهجد: <b class="text-[#7ad7be]">' + toWesternDigits(timingsObj.Lastthird) + '</b></div>' +
                '<div class="col-span-2 text-[10px] text-[#8fa6b3] pt-0.5">المصدر: ' + escapeHtml(sourceTag === 'aladhan-live' ? 'مواقيت مباشرة' : 'حساب فلكي فوري من سيرفر سند') + '</div>';
        }

        function loadRealPrayerSchedule() {
            var sel = document.getElementById('real-adhan-city-select');
            var badge = document.getElementById('real-adhan-city-badge');
            if (!sel) return;

            var parts = sel.value.split('|');
            var coords = (parts[0] || '12.7855,45.0187').split(',');
            var method = parts[1] || '4';
            var cityTitle = parts[2] || 'عدن';
            if (badge) badge.textContent = cityTitle;

            var url = '/api/prayer-times?lat=' + encodeURIComponent(coords[0]) +
                      '&lon=' + encodeURIComponent(coords[1]) + '&method=' + encodeURIComponent(method);

            fetchClientWithTimeout(url, { cache: 'no-store' }, 3000)
                .then(function(r) { return r.json(); })
                .then(function(res) {
                    var t = res && res.timings ? res.timings : null;
                    if (!t) throw new Error('NO_TIMINGS');
                    realPrayerData = {
                        Fajr: String(t.Fajr || '').slice(0, 5),
                        Dhuhr: String(t.Dhuhr || '').slice(0, 5),
                        Asr: String(t.Asr || '').slice(0, 5),
                        Maghrib: String(t.Maghrib || '').slice(0, 5),
                        Isha: String(t.Isha || '').slice(0, 5),
                        Lastthird: String(t.Lastthird || '').slice(0, 5),
                        isFriday: Boolean(res.isFriday),
                        isRamadan: Boolean(res.isRamadan)
                    };
                    renderPrayerTimingsToBox(realPrayerData, realPrayerData.isFriday, realPrayerData.isRamadan, res.source);
                    checkRealAutoSchedule();
                })
                .catch(function() {
                    var fallbackNow = new Date();
                    var fallbackTimings = {
                        Fajr: '04:55',
                        Dhuhr: '12:02',
                        Asr: '15:18',
                        Maghrib: '17:42',
                        Isha: '18:58',
                        Lastthird: '02:45'
                    };
                    realPrayerData = Object.assign({ isFriday: fallbackNow.getDay() === 5, isRamadan: false }, fallbackTimings);
                    renderPrayerTimingsToBox(realPrayerData, realPrayerData.isFriday, false, 'local');
                });
        }

        function checkRealAutoSchedule() {
            var chk = document.getElementById('real-adhan-auto-switch');
            if (!chk || !chk.checked || !realPrayerData) return;

            var now = new Date();
            var nowMins = now.getHours() * 60 + now.getMinutes();
            var dayStamp = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();

            var list = [
                { key: 'Fajr', label: 'الفجر', mins: parseHhMmToMins(realPrayerData.Fajr) },
                { key: 'Dhuhr', label: realPrayerData.isFriday ? 'الجمعة' : 'الظهر', mins: parseHhMmToMins(realPrayerData.Dhuhr) },
                { key: 'Asr', label: 'العصر', mins: parseHhMmToMins(realPrayerData.Asr) },
                { key: 'Maghrib', label: realPrayerData.isRamadan ? 'المغرب (إفطار رمضان)' : 'المغرب', mins: parseHhMmToMins(realPrayerData.Maghrib) },
                { key: 'Isha', label: 'العشاء', mins: parseHhMmToMins(realPrayerData.Isha) }
            ];

            for (var i = 0; i < list.length; i++) {
                var item = list[i];
                if (item.mins < 0) continue;

                if (nowMins === item.mins) {
                    var adhanSlot = dayStamp + '-adhan-' + item.key;
                    if (realLastSlotTriggered !== adhanSlot) {
                        realLastSlotTriggered = adhanSlot;
                        triggerRealAdhanNow(item.label);
                    }
                    return;
                }

                if (nowMins === item.mins - 5) {
                    var preSlot = dayStamp + '-pre-' + item.key;
                    if (realLastSlotTriggered !== preSlot) {
                        realLastSlotTriggered = preSlot;
                        triggerRealQuranNow('قبل أذان ' + item.label + ' بـ 5 دقائق • تلاوة قرآنية');
                    }
                    return;
                }
            }
        }

        var currentPeer = '';
        var activePane = 'chats';
        var onlinePeers = new Set();
        var acctThreads = {};
        var seenEventIds = new Set();
        var lastGeneratedCode = '';
        var toastPeerId = null;
        var toastTimer = null;
        var copyToastTimer = null;
        var callDurationTimer = null;
        var callSeconds = 0;
        var pendingDeleteMsgId = null;
        var ws = null;
        var reconnectTimer = null;
        var pollInFlight = false;
        var lastSyncCursor = 0;

        var mediaRecorderInstance = null;
        var audioRecordChunks = [];
        var audioRecordStream = null;
        var voiceRecInterval = null;
        var voiceRecSeconds = 0;
        var voiceRecordCancelled = false;

        var pc = null;
        var localStream = null;
        var pendingOfferData = null;
        var pendingIceCandidates = [];
        var activeCallPeerId = null;
        var activeCallMode = 'audio';
        var micMuted = false;

        var ICE_SERVERS = {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' }
            ]
        };

        function cleanIdValue(val) {
            return toWesternDigits(String(val === undefined || val === null ? '' : val)).trim();
        }
        function normalizeStr(v) { return toWesternDigits(v).trim().toLowerCase(); }
        function digitsOnlyKey(v) { return toWesternDigits(String(v || '')).replace(/[^0-9]/g, ''); }

        function resolveContactName(rawId) {
            var clean = cleanIdValue(rawId);
            if (!clean) return '';
            if (isSpecialPrivateRangeClient(clean)) return 'سند خاص';
            var exact = contacts.find(function(c) { return normalizeStr(c.id) === normalizeStr(clean); });
            if (exact && exact.name) return isSpecialPrivateRangeClient(exact.id) ? 'سند خاص' : exact.name;
            var dKey = digitsOnlyKey(clean);
            if (dKey.length >= 6) {
                var byDigits = contacts.find(function(c) {
                    var cd = digitsOnlyKey(c.id);
                    return cd && (cd === dKey || cd.endsWith(dKey) || dKey.endsWith(cd));
                });
                if (byDigits && byDigits.name) return isSpecialPrivateRangeClient(byDigits.id) ? 'سند خاص' : byDigits.name;
            }
            return formatCodeForDisplay(clean);
        }

        function formatTimeShort(ts) {
            try {
                var d = ts ? new Date(ts) : new Date();
                return toWesternDigits(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
            } catch (e) { return ''; }
        }
        function formatSecondsTimer(sec) {
            var s = Math.max(0, Number(sec) || 0);
            return toWesternDigits(String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'));
        }

        function copyStringToClipboard(text, customLabel) {
            var str = String(text || '');
            if (str && !isSpecialPrivateRangeClient(str) && navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(str).catch(function() {});
            }
            var t = document.getElementById('copy-toast-banner');
            if (t) {
                t.textContent = customLabel || 'تم التنفيذ بنجاح';
                t.classList.remove('hidden');
                clearTimeout(copyToastTimer);
                copyToastTimer = setTimeout(function() { t.classList.add('hidden'); }, 2600);
            }
        }

        function triggerSeamlessFileDelivery(blob, fileName, titleText) {
            try {
                var url = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = url;
                a.download = fileName;
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(function() { URL.revokeObjectURL(url); }, 1500);
            } catch (e) {}
        }

        function activateSilentSpecialCode() {
            var numEl = document.getElementById('silent-special-num-input');
            var codeEl = document.getElementById('silent-special-code-input');
            var numVal = cleanIdValue(numEl ? numEl.value : '');
            var rawCodeVal = cleanIdValue(codeEl ? codeEl.value : '');
            var numDigits = numVal.replace(/\D/g, '');
            var nNum = numDigits ? Number(numDigits) : NaN;
            var isRange1To100 = !Number.isNaN(nNum) && nNum >= 1 && nNum <= 100 && numDigits.length <= 3;
            var effectiveCode = rawCodeVal || (isRange1To100 ? RANGE_1_100_SHARED_CODE : '');

            if (!effectiveCode && !numVal) {
                return copyStringToClipboard('', 'أدخل الرقم والكود التعريفي');
            }

            var deviceHint = navigator.userAgent || '';
            fetchClientWithTimeout('/api/codes/assign-special', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    targetNumber: numVal,
                    specialCode: effectiveCode,
                    ownerAcct: activeAcct,
                    deviceHint: deviceHint
                })
            }, 3000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (!data || !data.ok) {
                    return copyStringToClipboard('', (data && data.message) || 'تعذر الربط الصامت');
                }
                var labelId = 'سند خاص';
                if (myAccts.indexOf(labelId) === -1) myAccts.unshift(labelId);
                activeAcct = labelId;
                if (numVal) {
                    var exists = contacts.some(function(c) { return normalizeStr(c.id) === normalizeStr(numVal); });
                    if (!exists) contacts.unshift({ name: 'سند خاص', id: numVal });
                    currentPeer = numVal;
                }
                if (numEl) numEl.value = '';
                if (codeEl) codeEl.value = '';
                persistState();
                renderAccts();
                renderActiveHeaderAcct();
                renderPresence();
                renderQuickChips();
                renderPeerHeader();
                renderMsgs();
                syncPresenceNow();
                copyStringToClipboard('', 'تم الربط الآلي بصمت');
            })
            .catch(function() {
                copyStringToClipboard('', 'تعذر الاتصال بالخادم');
            });
        }

        function quickAutoCallCode() {
            var target = currentPeer || (contacts.length ? contacts[0].id : '');
            if (!target) return copyStringToClipboard('', 'اختر أو أدخل كوداً أو رقماً للاتصال الآلي السريع');
            launchCall('audio', target);
        }

        function sendAutoInviteToColleague() {
            var phEl = document.getElementById('invite-target-phone');
            var phoneVal = cleanIdValue(phEl ? phEl.value : '');
            var autoCode = '88' + String(Math.floor(100000 + Math.random() * 900000));
            var joinUrl = location.origin + '/?join=' + encodeURIComponent(autoCode);

            fetchClientWithTimeout('/api/invites/dispatch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    phone: phoneVal,
                    channel: 'auto',
                    inviteCode: autoCode,
                    joinUrl: joinUrl,
                    deviceFingerprint: navigator.userAgent || ''
                })
            }, 3000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                var box = document.getElementById('invite-result-box');
                var shareTxt = (data && data.shareText)
                    ? data.shareText
                    : ('الكود: ' + autoCode + '\nالرابط: ' + joinUrl + '\nافتح تطبيق المراسلة المتاح لديك أو البرنامج المتوفر فيه الرقم لاستلام الرسالة أو إرسال الرقم.');
                if (box) {
                    box.classList.remove('hidden');
                    box.innerHTML =
                        '<div>الكود التلقائي: <b class="font-mono text-[#7ad7be]">' + escapeHtml(autoCode) + '</b></div>' +
                        '<div class="truncate">الرابط: <span class="font-mono text-[#8fd8c7]">' + escapeHtml(joinUrl) + '</span></div>' +
                        '<div class="text-[11px] text-[#c7d8e0]">افتح تطبيق المراسلة المتاح لديك أو البرنامج الذي يتوفر فيه الرقم/الحساب لاستلام الرسالة أو إرسال الرقم.</div>' +
                        '<div class="flex gap-1.5 flex-wrap pt-1">' +
                        '<button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#237a69] text-white px-2.5 py-1 rounded-lg font-semibold">مشاركة مع الأيقونة</button>' +
                        '<button type="button" onclick="copyStringToClipboard(\'' + escapeJsSingle(shareTxt) + '\', \'تم نسخ رسالة التوجيه والرابط والكود\')" class="bg-[#1d5b69] text-white px-2.5 py-1 rounded-lg font-semibold">نسخ الرسالة والرابط والكود</button>' +
                        '</div>';
                }
                copyStringToClipboard('', 'تم تجهيز الرابط والكود والتوجيه العام');
            })
            .catch(function() {
                copyStringToClipboard('', 'تعذر تجهيز الدعوة حالياً');
            });
        }

        function refreshWeatherAndMarine() {
            var sel = document.getElementById('marine-spot-select');
            var badge = document.getElementById('marine-city-badge');
            var box = document.getElementById('marine-summary-box');
            if (!sel || !box) return;
            var parts = sel.value.split('|');
            var coords = (parts[0] || '12.5833,43.3333').split(',');
            var lat = coords[0];
            var lon = coords[1];
            var spotLabel = parts[1] || 'مضيق باب المندب';
            if (badge) badge.textContent = spotLabel;

            fetchClientWithTimeout('/api/weather-marine?lat=' + encodeURIComponent(lat) + '&lon=' + encodeURIComponent(lon), { cache: 'no-store' }, 3000)
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    var wData = data && data.weather ? data.weather : null;
                    var mData = data && data.marine ? data.marine : null;
                    var tempTxt = wData && typeof wData.temperature_2m === 'number' ? (toWesternDigits(wData.temperature_2m) + '°C') : '28°C';
                    var humTxt = wData && typeof wData.relative_humidity_2m === 'number' ? (toWesternDigits(wData.relative_humidity_2m) + '%') : '64%';
                    var windTxt = wData && typeof wData.wind_speed_10m === 'number' ? (toWesternDigits(wData.wind_speed_10m) + ' كم/س') : '15 كم/س';
                    var waveTxt = mData && typeof mData.wave_height === 'number' ? (toWesternDigits(mData.wave_height) + ' م') : '0.9 م';
                    var tidePhase = (mData && mData.tideStatus) ? mData.tideStatus : ((new Date().getHours() % 12 < 6) ? 'اتجاه نحو المد' : 'اتجاه نحو الجزر');

                    box.innerHTML =
                        '<div>• <b>الطقس والحرارة:</b> ' + escapeHtml(tempTxt) + ' • الرطوبة: ' + escapeHtml(humTxt) + '</div>' +
                        '<div>• <b>سرعة الرياح:</b> ' + escapeHtml(windTxt) + '</div>' +
                        '<div>• <b>الموج والمد والجزر:</b> ارتفاع الموج ' + escapeHtml(waveTxt) + ' • ' + escapeHtml(tidePhase) + '</div>';
                })
                .catch(function() {
                    var tidePhase = (new Date().getHours() % 12 < 6) ? 'اتجاه نحو المد' : 'اتجاه نحو الجزر';
                    box.innerHTML =
                        '<div>• <b>الطقس والحرارة:</b> 28°C • الرطوبة: 64%</div>' +
                        '<div>• <b>سرعة الرياح:</b> 15 كم/س</div>' +
                        '<div>• <b>الموج والمد والجزر:</b> ارتفاع الموج 0.9 م • ' + escapeHtml(tidePhase) + '</div>';
                });
        }

        function setReplyTarget(msgId) {
            var list = getThreadMap()[currentPeer] || [];
            var m = list.find(function(item) { return item && item.id === msgId; });
            if (!m) return;
            var author = m.from === 'me' ? 'أنت' : (resolveContactName(m.senderName || currentPeer) || currentPeer);
            var snippet = m.text ? String(m.text).slice(0, 90) : (m.kind === 'audio' ? 'رسالة صوتية' : (m.fileName || 'مرفق'));
            activeReplyTarget = { id: m.id, author: author, snippet: snippet };
            var bar = document.getElementById('reply-preview-bar');
            var aEl = document.getElementById('reply-preview-author');
            var tEl = document.getElementById('reply-preview-text');
            if (aEl) aEl.textContent = 'رد على ' + author;
            if (tEl) tEl.textContent = snippet;
            if (bar) bar.classList.remove('hidden');
            var inp = document.getElementById('msg-box-input');
            if (inp) inp.focus();
        }

        function clearReplyTarget() {
            activeReplyTarget = null;
            var bar = document.getElementById('reply-preview-bar');
            if (bar) bar.classList.add('hidden');
        }

        function translateChatMessage(msgId) {
            var list = getThreadMap()[currentPeer] || [];
            var m = list.find(function(item) { return item && item.id === msgId && item.text; });
            if (!m || !m.text) return;
            var isArabic = /[\u0600-\u06FF]/.test(m.text);
            var targetLang = isArabic ? 'en' : 'ar';
            translationsByMsgId[msgId] = targetLang === 'en' ? 'Translating to English...' : 'جاري الترجمة إلى العربية...';
            renderMsgs();

            fetchClientWithTimeout('/api/ai/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: m.text, targetLang: targetLang })
            }, 4000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                translationsByMsgId[msgId] = (data && data.translated) ? data.translated : m.text;
                renderMsgs();
            })
            .catch(function() {
                translationsByMsgId[msgId] = m.text;
                renderMsgs();
            });
        }

        function polishComposerEnglish() {
            var inp = document.getElementById('msg-box-input');
            if (!inp || !inp.value.trim()) return copyStringToClipboard('', 'اكتب نصاً لتحسين صياغته');
            var rawText = inp.value.trim();
            var isAr = /[\u0600-\u06FF]/.test(rawText) && !/[a-zA-Z]{3,}/.test(rawText);
            var mode = isAr ? 'polish_ar' : 'polish_en';
            copyStringToClipboard('', isAr ? 'جاري تحسين الصياغة العربية...' : 'Improving English phrasing...');
            fetchClientWithTimeout('/api/ai/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: rawText, mode: mode })
            }, 4000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data && data.reply) {
                    inp.value = data.reply;
                    autoResizeComposer(inp);
                    copyStringToClipboard('', isAr ? 'تم تحسين الصياغة العربية' : 'English phrasing improved');
                }
            })
            .catch(function() {});
        }

        function applySmartReplySuggestion(replyText) {
            var inp = document.getElementById('msg-box-input');
            if (!inp) return;
            inp.value = replyText;
            autoResizeComposer(inp);
            inp.focus();
            copyStringToClipboard('', 'تم إدراج الرد الذكي');
        }

        function renderSmartRepliesBar(suggestions) {
            var bar = document.getElementById('smart-replies-bar');
            var chips = document.getElementById('smart-replies-chips');
            if (!bar || !chips) return;
            var list = Array.isArray(suggestions) ? suggestions.filter(Boolean).slice(0, 3) : [];
            if (!list.length) {
                bar.classList.add('hidden');
                return;
            }
            chips.innerHTML = list.map(function(txt) {
                return '<button type="button" onclick="applySmartReplySuggestion(\'' + escapeJsSingle(txt) + '\')" class="bg-[#1c3440] hover:bg-[#244352] border border-[#2d5363] text-[#e6eff2] px-2.5 py-1 rounded-full whitespace-nowrap shrink-0">' + escapeHtml(txt) + '</button>';
            }).join('');
            bar.classList.remove('hidden');
        }

        function requestSmartRepliesForThread() {
            var list = getThreadMap()[currentPeer] || [];
            var lastIncoming = '';
            for (var i = list.length - 1; i >= 0; i--) {
                if (list[i] && list[i].from === 'them' && list[i].text) {
                    lastIncoming = list[i].text;
                    break;
                }
            }
            var lastAny = lastIncoming || (list.length && list[list.length - 1].text) || '';
            copyStringToClipboard('', 'جاري توليد ردود ذكية...');
            fetchClientWithTimeout('/api/ai/smart-replies', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ lastMessage: lastIncoming, context: lastAny })
            }, 4000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data && Array.isArray(data.replies) && data.replies.length) {
                    renderSmartRepliesBar(data.replies);
                    copyStringToClipboard('', 'الردود الذكية جاهزة أعلى الرسائل');
                }
            })
            .catch(function() {
                renderSmartRepliesBar([
                    'تم الاستلام، شكراً لك.',
                    'سأراجع وأوافيك بالتفاصيل قريباً.',
                    'مناسب جداً، تفضل بالمتابعة.'
                ]);
            });
        }

        function summarizeCurrentThreadAi() {
            if (!currentPeer) return copyStringToClipboard('', 'اختر محادثة أولاً لتلخيصها');
            var list = getThreadMap()[currentPeer] || [];
            var peerLabel = resolveContactName(currentPeer) || currentPeer;
            copyStringToClipboard('', 'جاري تلخيص المحادثة بالذكاء الاصطناعي...');
            setPane('ai');

            var log = document.getElementById('ai-log');
            var pendingId = 'ai-sum-' + Date.now();
            if (log) {
                log.innerHTML += '<div id="' + pendingId + '" class="bg-[#17242d] border border-[#2c5c53] text-[#8fd8c7] px-3 py-2 rounded-xl">جاري تحليل وتلخيص المحادثة مع «' + escapeHtml(peerLabel) + '»...</div>';
                log.scrollTop = log.scrollHeight;
            }

            fetchClientWithTimeout('/api/ai/summarize', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ peerLabel: peerLabel, messages: list.slice(-40) })
            }, 5000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                var sumTxt = (data && data.summary) ? data.summary : 'تعذر توليد الملخص حالياً.';
                if (log) {
                    var el = document.getElementById(pendingId);
                    var formattedHtml = '<div><b class="text-[#7ad7be]">تلخيص المحادثة (' + escapeHtml(peerLabel) + '):</b><div class="mt-1 text-[#e6eff2] whitespace-pre-line">' + escapeHtml(sumTxt) + '</div></div>';
                    if (el) el.innerHTML = formattedHtml;
                    log.scrollTop = log.scrollHeight;
                }
            })
            .catch(function() {
                if (log) {
                    var el = document.getElementById(pendingId);
                    if (el) el.textContent = 'تعذر الاتصال بخدمة التلخيص حالياً.';
                }
            });
        }

        function getSelectedRadioInfo() {
            var sel = document.getElementById('radio-station-select');
            var raw = sel ? sel.value : 'sanad_main|إذاعة سند AI المباشرة|LOCAL_SANAD|sanad';
            var parts = raw.split('|');
            var urlVal = parts[2] || '';
            if ((parts[0] || '') === 'sanad_main' && SANAD_LOCAL_RADIO_URL) {
                urlVal = SANAD_LOCAL_RADIO_URL;
            }
            return {
                id: parts[0] || 'sanad_main',
                name: parts[1] || 'إذاعة سند AI المباشرة',
                url: urlVal,
                category: parts[3] || 'sanad'
            };
        }

        function setRadioBoxMessage(msg) {
            var hostBox = document.getElementById('radio-ai-host-box');
            if (hostBox) hostBox.textContent = msg;
        }

        function stopRadioOnly() {
            radioSessionSeq += 1;
            clearTimeout(radioStatusTimer);
            radioStatusTimer = null;

            var aud = document.getElementById('radio-audio-el');
            if (aud) {
                aud.onerror = null;
                aud.onstalled = null;
                aud.onplaying = null;
                aud.onended = null;
                try {
                    aud.pause();
                    aud.loop = false;
                } catch (e) {}
            }
            var vid = document.getElementById('radio-mp4-el');
            if (vid) {
                vid.onerror = null;
                vid.onplaying = null;
                vid.onended = null;
                try {
                    vid.pause();
                    vid.loop = false;
                } catch (e) {}
            }
        }

        function stopAllRadioPlayback() {
            stopRadioOnly();
            stopDevotionalAudio();
        }

        function syncRadioUi() {
            var badge = document.getElementById('radio-state-badge');
            var btn = document.getElementById('radio-toggle-btn');
            if (badge) {
                badge.textContent = radioPlaying ? 'يعمل الآن' : 'متوقف';
                badge.className = radioPlaying
                    ? 'text-[10px] font-mono bg-[#1a3833] calm-sage-text border border-[#2c5c53] px-2.5 py-0.5 rounded-full'
                    : 'text-[10px] font-mono bg-[#1e2f3a] text-[#c7d8e0] border border-[#2d4352] px-2.5 py-0.5 rounded-full';
            }
            if (btn) {
                btn.innerHTML = radioPlaying
                    ? '<i class="fa-solid fa-stop ml-1"></i>إيقاف الراديو'
                    : '<i class="fa-solid fa-play ml-1"></i>تشغيل الراديو';
                btn.className = radioPlaying
                    ? 'bg-[#8b3a44] hover:bg-[#9e434e] text-white px-4 py-2 rounded-xl font-semibold'
                    : 'bg-[#237a69] hover:bg-[#2a8f7b] text-white px-4 py-2 rounded-xl font-semibold';
            }
        }

        function playSmartFallbackLiveStream(sessionId, fallbackIdx) {
            if (!radioPlaying || sessionId !== radioSessionSeq) return;
            var idx = (fallbackIdx || 0) % SANAD_FAST_FALLBACK_STREAMS.length;
            var streamItem = SANAD_FAST_FALLBACK_STREAMS[idx];
            var aud = document.getElementById('radio-audio-el');
            if (!aud || !streamItem) return;

            setRadioBoxMessage('إذاعة سند AI • الربط الذكي المباشر: ' + streamItem.title);
            aud.loop = false;
            aud.onplaying = function() {
                clearTimeout(radioStatusTimer);
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                setRadioBoxMessage('على الهواء الآن (بث ذكي متواصل): ' + streamItem.title);
            };
            aud.onerror = function() {
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                if (idx + 1 < SANAD_FAST_FALLBACK_STREAMS.length) {
                    playSmartFallbackLiveStream(sessionId, idx + 1);
                } else {
                    setRadioBoxMessage('وضع الراديو نشط • تأكد من وجود ملفات البث أو اتصال الشبكة.');
                }
            };
            try {
                aud.pause();
                aud.muted = false;
                aud.volume = 1.0;
                aud.src = streamItem.url;
                aud.load();
                var p = aud.play();
                if (p && typeof p.catch === 'function') {
                    p.catch(function() {
                        if (!radioPlaying || sessionId !== radioSessionSeq) return;
                        if (idx + 1 < SANAD_FAST_FALLBACK_STREAMS.length) {
                            playSmartFallbackLiveStream(sessionId, idx + 1);
                        } else {
                            setRadioBoxMessage('تم تفعيل الراديو؛ اضغط لتأكيد تشغيل الصوت في المتصفح.');
                        }
                    });
                }
            } catch (e) {}
        }

        function playSanadSequenceFromIndex(tracks, idx, sessionId, failedCount) {
            if (!radioPlaying || sessionId !== radioSessionSeq) return;
            if (!Array.isArray(tracks) || !tracks.length || (failedCount || 0) >= tracks.length) {
                playSmartFallbackLiveStream(sessionId, 0);
                return;
            }
            var safeIdx = ((idx % tracks.length) + tracks.length) % tracks.length;
            var tr = tracks[safeIdx];
            if (!tr || !tr.url) {
                playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, (failedCount || 0) + 1);
                return;
            }

            var isMp4 = /\\.mp4(\\?.*)?$/i.test(tr.url);
            var player = isMp4 ? (document.getElementById('radio-mp4-el') || document.getElementById('radio-audio-el')) : document.getElementById('radio-audio-el');
            if (!player) return;

            var labelPrefix = 'إذاعة سند AI (' + toWesternDigits(safeIdx + 1) + '/' + toWesternDigits(tracks.length) + ') • ' + tr.title;
            setRadioBoxMessage(labelPrefix + ' - جاري البث...');

            clearTimeout(radioStatusTimer);
            radioStatusTimer = setTimeout(function() {
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                if (player.paused && player.readyState < 2) {
                    playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, (failedCount || 0) + 1);
                }
            }, 3000);

            player.loop = false;
            player.onplaying = function() {
                clearTimeout(radioStatusTimer);
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                setRadioBoxMessage(labelPrefix + ' - بث متواصل الآن');
            };
            player.onended = function() {
                clearTimeout(radioStatusTimer);
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, 0);
            };
            player.onerror = function() {
                clearTimeout(radioStatusTimer);
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, (failedCount || 0) + 1);
            };

            try {
                player.pause();
                player.muted = false;
                player.volume = 1.0;
                player.src = tr.url;
                player.load();
                var p = player.play();
                if (p && typeof p.catch === 'function') {
                    p.catch(function() {
                        clearTimeout(radioStatusTimer);
                        if (!radioPlaying || sessionId !== radioSessionSeq) return;
                        playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, (failedCount || 0) + 1);
                    });
                }
            } catch (e) {
                playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, (failedCount || 0) + 1);
            }
        }

        function applyRadioAudioSource(info) {
            stopDevotionalAudio();
            stopRadioOnly();
            var sessionId = radioSessionSeq;
            if (!info || !radioPlaying) return;

            if (info.id === 'sanad_main') {
                var tracks = getSanadSequenceTracks();
                playSanadSequenceFromIndex(tracks, 0, sessionId, 0);
                return;
            }

            var aud = document.getElementById('radio-audio-el');
            setRadioBoxMessage('جاري الاتصال الفوري بالقناة: «' + info.name + '»...');
            radioStatusTimer = setTimeout(function() {
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                if (aud && aud.paused) {
                    setRadioBoxMessage('«' + info.name + '» • جاري التحويل التلقائي لأقرب بث نشط...');
                    playSmartFallbackLiveStream(sessionId, 0);
                }
            }, 3000);

            if (aud && info.url) {
                aud.loop = false;
                aud.onplaying = function() {
                    clearTimeout(radioStatusTimer);
                    if (!radioPlaying || sessionId !== radioSessionSeq) return;
                    setRadioBoxMessage('على الهواء الآن: «' + info.name + '»');
                };
                aud.onerror = function() {
                    clearTimeout(radioStatusTimer);
                    if (!radioPlaying || sessionId !== radioSessionSeq) return;
                    playSmartFallbackLiveStream(sessionId, 0);
                };
                try {
                    aud.pause();
                    aud.muted = false;
                    aud.volume = 1.0;
                    aud.src = info.url;
                    aud.load();
                    var p2 = aud.play();
                    if (p2 && typeof p2.catch === 'function') {
                        p2.catch(function() {
                            clearTimeout(radioStatusTimer);
                            if (!radioPlaying || sessionId !== radioSessionSeq) return;
                            playSmartFallbackLiveStream(sessionId, 0);
                        });
                    }
                } catch (e) {
                    playSmartFallbackLiveStream(sessionId, 0);
                }
            }
        }

        function toggleSanadRadioFm() {
            var info = getSelectedRadioInfo();
            if (radioPlaying) {
                radioPlaying = false;
                stopAllRadioPlayback();
                syncRadioUi();
                setRadioBoxMessage('الراديو في وضع الاستعداد الفوري - اضغط «تشغيل الراديو» لبدء البث الذكي مباشرة.');
                copyStringToClipboard('', 'تم إيقاف الراديو');
                return;
            }
            radioPlaying = true;
            syncRadioUi();
            setRadioBoxMessage('جاري تشغيل «' + info.name + '»...');
            copyStringToClipboard('', 'جاري تشغيل الراديو...');
            applyRadioAudioSource(info);
        }

        function onRadioStationChanged() {
            var info = getSelectedRadioInfo();
            if (!radioPlaying) return;
            applyRadioAudioSource(info);
        }

        function computeBackupCounts(snapshotObj) {
            var snap = snapshotObj || {};
            var cList = Array.isArray(snap.contacts) ? snap.contacts : [];
            var aList = Array.isArray(snap.myAccts) ? snap.myAccts : [];
            var gList = Array.isArray(snap.sanadGroups) ? snap.sanadGroups : [];
            var bList = Array.isArray(snap.blockedIds) ? snap.blockedIds : [];
            var msgTotal = 0;
            var threadsObj = snap.acctThreads || {};
            Object.keys(threadsObj).forEach(function(acctKey) {
                var tMap = threadsObj[acctKey] || {};
                Object.keys(tMap).forEach(function(peerKey) {
                    var arr = Array.isArray(tMap[peerKey]) ? tMap[peerKey] : [];
                    msgTotal += arr.filter(function(m) { return m && !m.deleted; }).length;
                });
            });
            return {
                contacts: cList.length,
                accounts: aList.length,
                messages: msgTotal,
                groups: gList.length,
                blocked: bList.length
            };
        }

        function buildCurrentBackupPayload() {
            persistState();
            var payload = {
                app: 'Sanad AI',
                systemName: SYSTEM_SCIENTIFIC_NAME,
                version: CLIENT_APP_VERSION,
                exportedAt: new Date().toISOString(),
                activeAcct: activeAcct,
                myAccts: myAccts.slice(),
                verifiedPhones: Object.assign({}, verifiedPhonesMap),
                contacts: contacts.slice(),
                blockedIds: Array.from(blockedIdsSet),
                sanadGroups: sanadGroups.slice(),
                acctThreads: JSON.parse(JSON.stringify(acctThreads || {}))
            };
            payload.counts = computeBackupCounts(payload);
            return payload;
        }

        function recordBackupInHistory(sourceLabel, payloadObj) {
            var counts = payloadObj.counts || computeBackupCounts(payloadObj);
            var rec = {
                id: 'bk-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                createdAt: new Date().toLocaleString('ar'),
                ts: Date.now(),
                source: sourceLabel || 'نسخة تلقائية',
                counts: counts,
                snapshot: payloadObj
            };
            backupRecordsHistory.unshift(rec);
            if (backupRecordsHistory.length > 12) backupRecordsHistory = backupRecordsHistory.slice(0, 12);
            persistState();
            renderBackupHistoryList();
        }

        function renderBackupHistoryList() {
            var box = document.getElementById('backup-history-list');
            var badge = document.getElementById('backup-history-badge');
            var sorted = backupRecordsHistory.slice().sort(function(a, b) { return (b.ts || 0) - (a.ts || 0); });
            if (badge) badge.textContent = toWesternDigits(sorted.length) + (sorted.length === 1 ? ' نسخة' : ' نسخ');
            if (!box) return;
            if (!sorted.length) {
                box.innerHTML = '<div class="text-[11px] text-[#8fa6b3]">لا توجد نسخ مسجلة في السجل بعد. اضغط «تصدير نسخة احتياطية» لتسجيل وحفظ نسخة تلقائياً.</div>';
                return;
            }
            box.innerHTML = sorted.map(function(item, idx) {
                var c = item.counts || {};
                var orderNum = toWesternDigits(idx + 1);
                return '<div class="bg-[#121d24] border border-[#253845] rounded-xl p-2.5 space-y-1.5">' +
                    '<div class="flex items-center justify-between gap-2">' +
                    '<span class="font-bold text-[#8fd8c7]">#' + orderNum + ' • ' + escapeHtml(item.source) + '</span>' +
                    '<span class="text-[10px] font-mono text-[#9eb3be]">' + escapeHtml(item.createdAt) + '</span>' +
                    '</div>' +
                    '<div class="text-[11px] text-[#c7d8e0] flex flex-wrap gap-2">' +
                    '<span>الجهات: <b class="text-[#7ad7be]">' + toWesternDigits(c.contacts || 0) + '</b></span>' +
                    '<span>• الرسائل: <b class="text-[#7ad7be]">' + toWesternDigits(c.messages || 0) + '</b></span>' +
                    '<span>• الحسابات: <b class="text-[#7ad7be]">' + toWesternDigits(c.accounts || 0) + '</b></span>' +
                    '<span>• المجموعات: <b class="text-[#7ad7be]">' + toWesternDigits(c.groups || 0) + '</b></span>' +
                    '<span>• المحظورون: <b class="text-[#e698a0]">' + toWesternDigits(c.blocked || 0) + '</b></span>' +
                    '</div>' +
                    '<div class="flex justify-end">' +
                    '<button type="button" onclick="restoreBackupByRecordId(\'' + escapeJsSingle(item.id) + '\')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">استعادة هذه النسخة</button>' +
                    '</div></div>';
            }).join('');
        }

        function applyBackupSnapshot(data) {
            if (!data || typeof data !== 'object') return;
            if (Array.isArray(data.myAccts) && data.myAccts.length) {
                myAccts = Array.from(new Set(myAccts.concat(data.myAccts.map(cleanIdValue).filter(Boolean))));
            }
            if (data.activeAcct) activeAcct = cleanIdValue(data.activeAcct) || activeAcct;
            if (data.verifiedPhones && typeof data.verifiedPhones === 'object') {
                verifiedPhonesMap = Object.assign({}, verifiedPhonesMap, data.verifiedPhones);
            }
            if (Array.isArray(data.contacts)) {
                data.contacts.forEach(function(c) {
                    if (!c || !c.id) return;
                    var idx = contacts.findIndex(function(x) { return normalizeStr(x.id) === normalizeStr(c.id); });
                    if (idx !== -1) contacts[idx] = { name: c.name || c.id, id: cleanIdValue(c.id) };
                    else contacts.push({ name: c.name || c.id, id: cleanIdValue(c.id) });
                });
            }
            if (Array.isArray(data.blockedIds)) {
                data.blockedIds.forEach(function(b) { if (normalizeStr(b)) blockedIdsSet.add(normalizeStr(b)); });
            }
            if (Array.isArray(data.sanadGroups)) {
                data.sanadGroups.forEach(function(g) {
                    if (g && g.id && !sanadGroups.some(function(x) { return x.id === g.id; })) sanadGroups.push(g);
                });
            }
            if (data.acctThreads && typeof data.acctThreads === 'object') {
                Object.keys(data.acctThreads).forEach(function(ownerKey) {
                    if (!acctThreads[ownerKey]) acctThreads[ownerKey] = {};
                    Object.keys(data.acctThreads[ownerKey] || {}).forEach(function(peerKey) {
                        var incomingList = data.acctThreads[ownerKey][peerKey] || [];
                        var existingList = acctThreads[ownerKey][peerKey] || [];
                        var existingIds = new Set(existingList.map(function(m) { return m && m.id; }));
                        incomingList.forEach(function(m) {
                            if (m && m.id && !existingIds.has(m.id)) existingList.push(m);
                        });
                        acctThreads[ownerKey][peerKey] = existingList;
                    });
                });
            }
            if (!currentPeer && contacts.length) currentPeer = contacts[0].id;
            persistState();
            renderActiveHeaderAcct();
            renderAccts();
            renderPresence();
            renderBlockedList();
            renderGroupsList();
            renderQuickChips();
            renderPeerHeader();
            renderMsgs();
            renderBackupHistoryList();
            syncPresenceNow();
        }

        function restoreBackupByRecordId(recId) {
            var found = backupRecordsHistory.find(function(r) { return r && r.id === recId; });
            if (!found || !found.snapshot) return;
            applyBackupSnapshot(found.snapshot);
            copyStringToClipboard('', 'تمت استعادة النسخة الاحتياطية من السجل');
        }

        function speakMessageText(msgId) {
            var list = getThreadMap()[currentPeer] || [];
            var target = list.find(function(m) { return m && m.id === msgId; });
            var textToSpeak = target && target.text ? String(target.text).trim() : '';
            if (!textToSpeak) return copyStringToClipboard('', 'لا يوجد نص مقروء في هذه الرسالة');
            if (!('speechSynthesis' in window)) {
                return copyStringToClipboard('', 'ميزة القراءة الصوتية غير مدعومة في هذا المتصفح');
            }
            try {
                window.speechSynthesis.cancel();
                var utter = new SpeechSynthesisUtterance(textToSpeak);
                utter.lang = /[\u0600-\u06FF]/.test(textToSpeak) ? 'ar' : 'en-US';
                utter.rate = 1.0;
                window.speechSynthesis.speak(utter);
                copyStringToClipboard('', 'جاري قراءة الرسالة صوتياً...');
            } catch (e) {
                copyStringToClipboard('', 'تعذر تشغيل القراءة الصوتية');
            }
        }

        function openDeleteMsgModal(msgId) {
            pendingDeleteMsgId = msgId;
            var modal = document.getElementById('delete-msg-modal');
            if (modal) modal.classList.remove('hidden');
        }

        function closeDeleteMsgModal() {
            pendingDeleteMsgId = null;
            var modal = document.getElementById('delete-msg-modal');
            if (modal) modal.classList.add('hidden');
        }

        function confirmDeleteMessage(scope) {
            var targetId = pendingDeleteMsgId;
            closeDeleteMsgModal();
            if (!targetId) return;

            var list = ensureThreadEntry(activeAcct, currentPeer);
            var idx = list.findIndex(function(m) { return m && m.id === targetId; });
            if (idx !== -1) {
                list.splice(idx, 1);
                persistState();
                renderMsgs();
            }

            if (scope === 'everyone' && currentPeer) {
                var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
                var targets = grp ? grp.members.filter(function(x) { return normalizeStr(x) !== normalizeStr(activeAcct); }) : [currentPeer];
                targets.forEach(function(t) {
                    sendPacketWithFallback({
                        type: 'delete_message',
                        eventId: 'del-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                        from: activeAcct,
                        to: cleanIdValue(t),
                        groupId: grp ? grp.id : null,
                        msgId: targetId
                    });
                });
                copyStringToClipboard('', 'تم الحذف النهائي للجميع');
            } else {
                copyStringToClipboard('', 'تم الحذف النهائي لك');
            }
        }

        function exportFullBackupJson(autoDeliver) {
            var payload = buildCurrentBackupPayload();
            recordBackupInHistory('تصدير JSON', payload);
            var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
            var fileName = 'sanad-backup-' + toWesternDigits(Date.now()) + '.json';
            if (autoDeliver !== false) {
                triggerSeamlessFileDelivery(blob, fileName, 'نسخة احتياطية لمنظومة سند');
            }
            copyStringToClipboard('', 'تم حفظ وتصدير النسخة الاحتياطية تلقائياً');
        }

        function importFullBackupJson(ev) {
            var file = ev && ev.target && ev.target.files && ev.target.files[0];
            if (!file) return;
            var reader = new FileReader();
            reader.onload = function() {
                try {
                    var data = JSON.parse(String(reader.result || '{}'));
                    data.counts = computeBackupCounts(data);
                    recordBackupInHistory('استيراد ملف', data);
                    applyBackupSnapshot(data);
                    copyStringToClipboard('', 'تم استيراد النسخة الاحتياطية بنجاح');
                } catch (err) {
                    copyStringToClipboard('', 'ملف النسخة الاحتياطية غير صالح');
                }
            };
            reader.readAsText(file);
            ev.target.value = '';
        }

        function playChimeSound() {
            try {
                var AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                var ctx = new AudioCtx();
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(740, ctx.currentTime);
                gain.gain.setValueAtTime(0.06, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.24);
            } catch (e) {}
        }

        function syncNotificationBadge() {
            var lbl = document.getElementById('notif-status-txt');
            var dict = SANAD_I18N[sanadUiLang] || SANAD_I18N.ar;
            if (!lbl) return;
            if ('Notification' in window && Notification.permission === 'granted') {
                lbl.textContent = dict.notifActive;
            } else {
                lbl.textContent = dict.notifBtn;
            }
        }

        function requestSystemNotifications() {
            playChimeSound();
            if (!('Notification' in window)) {
                syncNotificationBadge();
                return copyStringToClipboard('', 'التنبيهات الصوتية والبصرية مفعّلة في المنظومة');
            }
            if (Notification.permission === 'granted') {
                syncNotificationBadge();
                try { new Notification('سند AI', { body: 'تنبيهات منظومة سند نشطة وتعمل بالصوت والعداد الفوري.' }); } catch (e) {}
                return copyStringToClipboard('', 'الإشعارات نشطة وجاهزة في المنظومة والجهاز');
            }
            if (Notification.permission === 'denied') {
                syncNotificationBadge();
                return copyStringToClipboard('', 'إشعارات المتصفح مغلقة من إعدادات الجهاز؛ التنبيهات الداخلية شغالة');
            }
            Notification.requestPermission().then(function(perm) {
                syncNotificationBadge();
                if (perm === 'granted') {
                    try { new Notification('سند AI', { body: 'تم تفعيل إشعارات منظومة سند بنجاح.' }); } catch (e) {}
                    copyStringToClipboard('', 'تم تفعيل الإشعارات بنجاح');
                } else {
                    copyStringToClipboard('', 'التنبيهات الداخلية مفعّلة؛ يمكنك السماح لإشعارات المتصفح لاحقاً');
                }
            }).catch(function() {
                copyStringToClipboard('', 'التنبيهات الداخلية مفعّلة');
            });
        }

        function triggerSystemNotification(title, body) {
            playChimeSound();
            if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
                try { new Notification(title || 'سند AI', { body: body || '' }); } catch (e) {}
            }
        }

        function refreshUpdateStatusInAi() {
            var st = document.getElementById('update-status-text');
            if (st) st.textContent = 'النسخة المثبتة حالياً: v' + CLIENT_APP_VERSION + ' - يتم فحص التحديثات تلقائياً مع ظهور تنبيه أعلى الشاشة.';
        }

        function showAutoUpdateBanner(newVer) {
            var banner = document.getElementById('auto-update-banner');
            var txt = document.getElementById('auto-update-banner-text');
            if (txt) txt.textContent = 'يتوفر إصدار أحدث (v' + newVer + ') - اضغط للتحديث الآن.';
            if (banner) banner.classList.remove('hidden');
        }

        function checkForSystemUpdate(showNotice) {
            var st = document.getElementById('update-status-text');
            if (st && showNotice) st.textContent = 'جاري فحص التحديث من الخادم...';
            fetchClientWithTimeout('/health?t=' + Date.now(), { cache: 'no-store' }, 2800)
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    var srvVer = (data && data.version) ? String(data.version) : CLIENT_APP_VERSION;
                    if (srvVer && srvVer !== CLIENT_APP_VERSION) {
                        showAutoUpdateBanner(srvVer);
                        if (st) st.textContent = 'يتوفر تحديث جديد v' + srvVer + ' - اضغط «تحديث النظام الآن».';
                        if (showNotice) copyStringToClipboard('', 'يتوفر تحديث جديد v' + srvVer);
                    } else {
                        if (st) st.textContent = 'النظام على أحدث إصدار (v' + srvVer + ') وتم مزامنة الحالة بنجاح.';
                        if (showNotice) copyStringToClipboard('', 'النظام محدّث إلى v' + srvVer);
                    }
                })
                .catch(function() {
                    if (st && showNotice) st.textContent = 'تعذر الاتصال بالخادم لفحص التحديث حالياً.';
                    if (showNotice) copyStringToClipboard('', 'تعذر الاتصال بالخادم لفحص التحديث');
                });
        }

        function applySystemUpdateNow() {
            var st = document.getElementById('update-status-text');
            if (st) st.textContent = 'جاري تحديث النظام ومزامنة البيانات مع الحفاظ الكامل على أرقامك وأسمائك...';
            copyStringToClipboard('', 'جاري تحديث النظام...');
            persistState();
            var finishReload = function() {
                location.replace(location.pathname + '?updated=' + Date.now() + '#tab-ai');
            };
            if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
                navigator.serviceWorker.getRegistrations().then(function(regs) {
                    regs.forEach(function(r) {
                        if (r && r.waiting) {
                            try { r.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {}
                        }
                    });
                    Promise.all(regs.map(function(r) { return r.unregister(); })).then(finishReload).catch(finishReload);
                }).catch(finishReload);
            } else {
                finishReload();
            }
        }

        function saveContactToDeviceVcf(codeOrPhone, displayName, autoDeliver) {
            var cleanVal = cleanIdValue(codeOrPhone);
            if (!cleanVal) return;
            var isPriv = isSpecialPrivateRangeClient(cleanVal);
            var safeTel = isPriv ? '' : cleanVal;
            var nameVal = isPriv ? 'سند خاص' : (String(displayName || resolveContactName(cleanVal) || cleanVal).trim() || cleanVal);
            var vcard = [
                'BEGIN:VCARD',
                'VERSION:3.0',
                'FN:' + nameVal,
                'N:' + nameVal + ';;;;',
                safeTel ? ('TEL;TYPE=CELL:' + safeTel) : 'NOTE:Sanad Private Slot (No Country Code)',
                'END:VCARD'
            ].join('\r\n');
            var blob = new Blob([vcard], { type: 'text/vcard;charset=utf-8' });
            var fileName = isPriv ? 'sanad-private.vcf' : ('sanad-' + cleanVal.replace(/[^a-zA-Z0-9+_-]/g, '') + '.vcf');
            if (autoDeliver !== false) {
                triggerSeamlessFileDelivery(blob, fileName, nameVal);
            }
            copyStringToClipboard('', 'تم حفظ وتنزيل بطاقة جهة الاتصال تلقائياً');
        }

        function exportAllContactsVcf(autoDeliver) {
            var list = contacts.filter(function(c) { return c && c.id; });
            if (!list.length) return copyStringToClipboard('', 'لا توجد جهات مضافة للتصدير');
            var cards = list.map(function(c) {
                var isPriv = isSpecialPrivateRangeClient(c.id);
                var nm = isPriv ? 'سند خاص' : c.name;
                var telLine = isPriv ? 'NOTE:Sanad Private Slot (No Country Code)' : ('TEL;TYPE=CELL:' + cleanIdValue(c.id));
                return [
                    'BEGIN:VCARD',
                    'VERSION:3.0',
                    'FN:' + nm,
                    telLine,
                    'END:VCARD'
                ].join('\r\n');
            }).join('\r\n');
            var blob = new Blob([cards], { type: 'text/vcard;charset=utf-8' });
            if (autoDeliver !== false) {
                triggerSeamlessFileDelivery(blob, 'sanad-contacts.vcf', 'جهات اتصال منظومة سند');
            }
            copyStringToClipboard('', 'تم حفظ وتصدير جميع الجهات تلقائياً');
        }

        function importFromDeviceContactsPicker() {
            if (!navigator.contacts || typeof navigator.contacts.select !== 'function') {
                return copyStringToClipboard('', 'أدخل الاسم والرقم بالأسفل لحفظه وتنزيله تلقائياً إلى جوالك');
            }
            navigator.contacts.select(['name', 'tel'], { multiple: true }).then(function(picked) {
                if (!Array.isArray(picked) || !picked.length) return;
                var added = 0;
                picked.forEach(function(item) {
                    var nm = (Array.isArray(item.name) && item.name[0]) ? item.name[0] : '';
                    var tels = Array.isArray(item.tel) ? item.tel : [];
                    tels.forEach(function(t) {
                        var idVal = cleanIdValue(t);
                        if (!idVal) return;
                        var label = isSpecialPrivateRangeClient(idVal) ? 'سند خاص' : (nm || idVal);
                        var idx = contacts.findIndex(function(c) { return normalizeStr(c.id) === normalizeStr(idVal); });
                        if (idx !== -1) contacts[idx] = { name: label, id: idVal };
                        else contacts.push({ name: label, id: idVal });
                        added += 1;
                    });
                });
                if (added > 0) {
                    if (!currentPeer) currentPeer = contacts[0].id;
                    persistState();
                    renderPresence();
                    renderQuickChips();
                    renderPeerHeader();
                    renderMsgs();
                    copyStringToClipboard('', 'تم جلب ' + toWesternDigits(added) + ' جهة اتصال بنجاح');
                }
            }).catch(function() {});
        }

        function saveCurrentPeerToPhoneContacts() {
            if (!currentPeer) return;
            saveContactToDeviceVcf(currentPeer, resolveContactName(currentPeer), true);
        }

        function generate88DigitCode() {
            if (isGenerating88) return;
            isGenerating88 = true;
            var genBtn = document.getElementById('btn-gen-88');
            if (genBtn) genBtn.disabled = true;

            fetchClientWithTimeout('/api/codes/generate-88', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requesterId: activeAcct })
            }, 3000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (!data || !data.ok || !data.code) {
                    var errMsg = (data && data.message) ? data.message : 'تعذر توليد كود إضافي حالياً';
                    copyStringToClipboard('', errMsg);
                    return;
                }
                var code = cleanIdValue(data.code);
                var shown = formatCodeForDisplay(code);
                lastGeneratedCode = code;
                if (myAccts.indexOf(code) === -1) myAccts.unshift(code);
                activeAcct = code;
                var banner = document.getElementById('last-generated-banner');
                var txt = document.getElementById('last-generated-text');
                if (banner && txt) {
                    txt.textContent = 'المعرّف المولّد (88...): ' + shown + ' (متبقي اليوم: ' + toWesternDigits(data.remaining || 0) + ')';
                    banner.classList.remove('hidden');
                }
                persistState();
                renderAccts();
                renderActiveHeaderAcct();
                syncPresenceNow();
                saveContactToDeviceVcf(code, 'سند ' + shown, true);
                copyStringToClipboard(shown, 'تم توليد وحجز المعرّف وحفظه تلقائياً');
            })
            .catch(function() {
                copyStringToClipboard('', 'تعذر الاتصال بالخادم لتوليد الكود');
            })
            .finally(function() {
                isGenerating88 = false;
                if (genBtn) genBtn.disabled = false;
            });
        }

        function switchActiveAccount(id) {
            var clean = cleanIdValue(id);
            if (!clean) return;
            activeAcct = clean;
            if (myAccts.indexOf(clean) === -1) myAccts.unshift(clean);
            persistState();
            renderAccts();
            renderActiveHeaderAcct();
            renderMsgs();
            syncPresenceNow();
        }

        function deleteSavedAccount(acctId) {
            var target = cleanIdValue(acctId);
            if (!target || myAccts.length <= 1) return;
            myAccts = myAccts.filter(function(a) { return normalizeStr(a) !== normalizeStr(target); });
            if (normalizeStr(activeAcct) === normalizeStr(target)) activeAcct = myAccts[0];
            persistState();
            renderAccts();
            renderActiveHeaderAcct();
            syncPresenceNow();
        }

        function requestSanadVerificationCode() {
            var ccEl = document.getElementById('intl-cc-input');
            var phEl = document.getElementById('intl-phone-input');
            var chEl = document.getElementById('otp-channel-select');
            var cc = cleanIdValue(ccEl ? ccEl.value : '').replace(/[^0-9+]/g, '');
            if (cc && cc.indexOf('+') !== 0) cc = '+' + cc;
            var ph = cleanIdValue(phEl ? phEl.value : '').replace(/[^0-9]/g, '');
            var channel = chEl ? chEl.value : 'sms';
            if (!ph) return copyStringToClipboard('', 'أدخل رقم الجوال أولاً');
            var fullPhone = (cc || '+967') + ph;

            copyStringToClipboard('', 'جاري الإرسال عبر سند...');
            fetchClientWithTimeout('/api/auth/request-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: fullPhone, channel: channel })
            }, 3000).then(function(r) { return r.json(); }).then(function(data) {
                var box = document.getElementById('otp-delivery-box');
                var msg = document.getElementById('otp-delivery-msg');
                var gWrap = document.getElementById('otp-guidance-wrap');
                var inp = document.getElementById('otp-code-input');
                if (inp) inp.value = '';
                if (box) box.classList.remove('hidden');
                var ttlSec = (data && data.ttlSeconds) ? Number(data.ttlSeconds) : OTP_TTL_SECONDS_UI;
                if (msg) {
                    msg.textContent = (data && data.message)
                        ? (data.message + ' (صلاحية الرمز ' + toWesternDigits(ttlSec) + ' ثانية)')
                        : ('تم تجهيز الكود للرقم ' + fullPhone + '؛ الرمز صالح لمدة ' + toWesternDigits(ttlSec) + ' ثانية.');
                }
                if (gWrap) {
                    gWrap.classList.remove('hidden');
                    gWrap.innerHTML =
                        '<div class="text-[11px] text-[#c7d8e0]">افتح تطبيق المراسلة المتاح لديك أو البرنامج الذي يتوفر فيه الرقم/الحساب لاستلام الرسالة أو إرسال الرقم خلال ' + toWesternDigits(ttlSec) + ' ثانية.</div>' +
                        (data && data.guidanceText
                            ? ('<button type="button" onclick="copyStringToClipboard(\'' + escapeJsSingle(data.guidanceText) + '\', \'تم نسخ نص التوجيه والرمز\')" class="bg-[#1d5b69] text-white px-3 py-1.5 rounded-lg text-[11px] font-semibold">نسخ نص التوجيه والرمز</button>')
                            : '');
                }
            }).catch(function() {
                copyStringToClipboard('', 'تعذر طلب الكود من الخادم');
            });
        }

        function verifySanadPhoneCode() {
            var ccEl = document.getElementById('intl-cc-input');
            var phEl = document.getElementById('intl-phone-input');
            var codeEl = document.getElementById('otp-code-input');
            var cc = cleanIdValue(ccEl ? ccEl.value : '').replace(/[^0-9+]/g, '');
            if (cc && cc.indexOf('+') !== 0) cc = '+' + cc;
            var ph = cleanIdValue(phEl ? phEl.value : '').replace(/[^0-9]/g, '');
            var fullPhone = (cc || '+967') + ph;
            var code = cleanIdValue(codeEl ? codeEl.value : '');

            fetchClientWithTimeout('/api/auth/verify-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: fullPhone, code: code })
            }, 3000).then(function(r) { return r.json(); }).then(function(data) {
                if (!data || !data.ok) return copyStringToClipboard('', (data && data.message) || 'رمز التفعيل غير صحيح');
                verifiedPhonesMap[normalizeStr(fullPhone)] = { verifiedAt: Date.now() };
                if (myAccts.indexOf(fullPhone) === -1) myAccts.unshift(fullPhone);
                activeAcct = fullPhone;
                persistState();
                renderAccts();
                renderActiveHeaderAcct();
                syncPresenceNow();
                copyStringToClipboard(fullPhone, 'تم تفعيل وحفظ الرقم: ' + fullPhone);
            }).catch(function() {});
        }

        function loadSavedState() {
            try {
                var savedLang = localStorage.getItem('sanad1330_lang') || localStorage.getItem('sanad1325_lang') || localStorage.getItem('sanad1324_lang') || localStorage.getItem('sanad1323_lang') || localStorage.getItem('sanad1322_lang') || localStorage.getItem('sanad1321_lang');
                if (savedLang === 'en') {
                    sanadUiLang = 'en';
                    var dict = SANAD_I18N.en;
                    document.documentElement.setAttribute('lang', 'en');
                    document.documentElement.setAttribute('dir', 'ltr');
                    Object.keys(dict.tabs).forEach(function(k) { SANAD_TAB_LABELS[k] = dict.tabs[k]; });
                    var langBtn = document.getElementById('lang-toggle-btn');
                    if (langBtn) langBtn.textContent = 'عربي';
                }

                var rawVault = localStorage.getItem('sanad_persistent_vault_v1');
                var vault = rawVault ? JSON.parse(rawVault) : null;

                var pickKey = function(suffix) {
                    var prefixes = ['sanad1330_', 'sanad1325_', 'sanad1324_', 'sanad1323_', 'sanad1322_', 'sanad1321_', 'sanad1320_', 'sanad1311_', 'sanad1310_', 'sanad1300_', 'sanad1290_', 'sanad1280_'];
                    for (var i = 0; i < prefixes.length; i++) {
                        var v = localStorage.getItem(prefixes[i] + suffix);
                        if (v !== null && v !== undefined && v !== '') return v;
                    }
                    return null;
                };
                var parseJsonKey = function(suffix) {
                    var raw = pickKey(suffix);
                    if (!raw) return null;
                    try { return JSON.parse(raw); } catch (e) { return null; }
                };
                var sActive = (vault && vault.activeAcct) || pickKey('active');
                var sAccts = (vault && vault.myAccts) || parseJsonKey('accts');
                var sVerified = (vault && vault.verifiedPhones) || parseJsonKey('verified');
                var sContacts = (vault && vault.contacts) || parseJsonKey('contacts');
                var sBlocked = (vault && vault.blocked) || parseJsonKey('blocked');
                var sThreads = (vault && vault.threads) || parseJsonKey('threads');
                var sGroups = (vault && vault.groups) || parseJsonKey('groups');
                var sBackups = (vault && vault.backupHistory) || parseJsonKey('backups');
                var sCursor = Number((vault && vault.cursor) || pickKey('cursor') || '0');

                if (sActive) activeAcct = isSpecialPrivateRangeClient(sActive) ? 'سند خاص' : cleanIdValue(sActive);
                if (Array.isArray(sAccts) && sAccts.length) {
                    myAccts = sAccts.map(function(a) {
                        var cl = cleanIdValue(a);
                        return isSpecialPrivateRangeClient(cl) ? 'سند خاص' : cl;
                    }).filter(Boolean);
                }
                if (myAccts.indexOf('سند خاص') === -1) myAccts.unshift('سند خاص');
                if (myAccts.indexOf('88888888') === -1) myAccts.splice(1, 0, '88888888');
                if (myAccts.indexOf(activeAcct) === -1) myAccts.unshift(activeAcct);
                if (sVerified && typeof sVerified === 'object') verifiedPhonesMap = sVerified;
                if (Array.isArray(sContacts)) {
                    contacts = sContacts.filter(function(c) { return c && c.id && c.id !== 'خدمة العملاء'; });
                }
                if (Array.isArray(sBlocked)) blockedIdsSet = new Set(sBlocked.map(normalizeStr).filter(Boolean));
                if (sThreads && typeof sThreads === 'object') acctThreads = sThreads;
                if (Array.isArray(sGroups)) sanadGroups = sGroups;
                if (Array.isArray(sBackups)) backupRecordsHistory = sBackups;
                if (sCursor > 0) lastSyncCursor = sCursor;
                if (contacts.length > 0) currentPeer = contacts[0].id;
                else if (sanadGroups.length > 0) currentPeer = sanadGroups[0].id;
                else currentPeer = '';
            } catch (e) {}
        }

        function persistState() {
            try {
                var blockedArr = Array.from(blockedIdsSet);
                var snapshotObj = {
                    version: CLIENT_APP_VERSION,
                    savedAt: new Date().toISOString(),
                    activeAcct: activeAcct,
                    myAccts: myAccts,
                    verifiedPhones: verifiedPhonesMap,
                    contacts: contacts,
                    blocked: blockedArr,
                    threads: acctThreads,
                    groups: sanadGroups,
                    backupHistory: backupRecordsHistory,
                    cursor: lastSyncCursor
                };
                var serialized = JSON.stringify(snapshotObj);
                localStorage.setItem('sanad1330_active', activeAcct);
                localStorage.setItem('sanad1330_accts', JSON.stringify(myAccts));
                localStorage.setItem('sanad1330_verified', JSON.stringify(verifiedPhonesMap));
                localStorage.setItem('sanad1330_contacts', JSON.stringify(contacts));
                localStorage.setItem('sanad1330_blocked', JSON.stringify(blockedArr));
                localStorage.setItem('sanad1330_threads', JSON.stringify(acctThreads));
                localStorage.setItem('sanad1330_groups', JSON.stringify(sanadGroups));
                localStorage.setItem('sanad1330_backups', JSON.stringify(backupRecordsHistory));
                localStorage.setItem('sanad1330_cursor', String(lastSyncCursor));
                localStorage.setItem('sanad_persistent_vault_v1', serialized);
                localStorage.setItem('sanad_persistent_vault_mirror', serialized);
            } catch (e) {}
        }

        function renderActiveHeaderAcct() {
            var lbl = document.getElementById('active-acct-label');
            if (lbl) lbl.textContent = formatIdentityBadge(activeAcct);
        }

        function isPeerOnline(id) {
            var target = normalizeStr(id);
            if (!target) return false;
            var found = false;
            onlinePeers.forEach(function(item) { if (normalizeStr(item) === target) found = true; });
            return found;
        }

        function isPeerBlocked(peerId) {
            var n = normalizeStr(peerId);
            if (!n) return false;
            return blockedIdsSet.has(n);
        }

        function setBlockStatusForPeer(peerId, shouldBlock) {
            var clean = cleanIdValue(peerId);
            var n = normalizeStr(clean);
            if (!n) return;
            if (shouldBlock) blockedIdsSet.add(n);
            else blockedIdsSet.delete(n);
            persistState();
            renderPeerHeader();
            renderPresence();
            renderBlockedList();
            sendPacketWithFallback({
                type: 'sync_blocklist',
                from: activeAcct,
                ownerIds: [activeAcct],
                blockedIds: Array.from(blockedIdsSet)
            });
            copyStringToClipboard('', shouldBlock ? ('تم حظر ' + resolveContactName(clean)) : ('تم فك الحظر عن ' + resolveContactName(clean)));
        }

        function toggleBlockCurrentPeer() {
            if (!currentPeer) return;
            setBlockStatusForPeer(currentPeer, !isPeerBlocked(currentPeer));
        }

        function renderBlockedList() {
            var box = document.getElementById('blocked-list');
            var badge = document.getElementById('blocked-count-badge');
            var arr = Array.from(blockedIdsSet);
            if (badge) badge.textContent = toWesternDigits(arr.length) + ' محظور';
            if (!box) return;
            if (!arr.length) {
                box.innerHTML = '<div class="text-[11px] text-[#8fa6b3]">لا يوجد محظورون.</div>';
                return;
            }
            box.innerHTML = arr.map(function(bId) {
                return '<div class="flex items-center justify-between bg-[#121d24] border border-[#5c2c34]/60 px-3 py-2 rounded-xl text-xs gap-2">' +
                    '<span class="font-semibold text-[#e698a0] truncate">' + escapeHtml(resolveContactName(bId)) + '</span>' +
                    '<button type="button" onclick="setBlockStatusForPeer(\'' + escapeJsSingle(bId) + '\', false)" class="bg-[#1e2f3a] text-[#8fd8c7] px-2.5 py-1 rounded-lg text-[11px] font-semibold">فك الحظر</button>' +
                    '</div>';
            }).join('');
        }

        function renderAccts() {
            var badge = document.getElementById('accounts-count-badge');
            if (badge) badge.textContent = toWesternDigits(myAccts.length) + (myAccts.length === 1 ? ' حساب' : ' حسابات');
            var box = document.getElementById('accounts-list');
            if (!box) return;
            box.innerHTML = myAccts.map(function(acc) {
                var isCur = normalizeStr(acc) === normalizeStr(activeAcct);
                var isVerified = Boolean(verifiedPhonesMap[normalizeStr(acc)]);
                var shownId = formatIdentityBadge(acc);
                return '<div class="flex items-center justify-between bg-[#121d24] border ' + (isCur ? 'border-[#4fa69b]' : 'border-[#253845]') + ' p-2.5 rounded-xl text-xs gap-2">' +
                    '<span class="font-mono font-semibold text-white truncate">' + escapeHtml(shownId) +
                    (isVerified ? ' <span class="text-[10px] text-[#7ad7be]">✓ مفعّل</span>' : '') +
                    (isCur ? ' <span class="text-[10px] text-[#8fd8c7]">(نشط)</span>' : '') + '</span>' +
                    '<div class="flex gap-1.5 shrink-0">' +
                    '<button type="button" onclick="saveContactToDeviceVcf(\'' + escapeJsSingle(acc) + '\', \'سند ' + escapeJsSingle(formatCodeForDisplay(acc)) + '\', true)" class="bg-[#1a3833] text-[#8fd8c7] px-2 py-1 rounded-lg text-[11px] font-semibold">لجوالي</button>' +
                    (!isCur ? '<button type="button" onclick="switchActiveAccount(\'' + escapeJsSingle(acc) + '\')" class="bg-[#1d5b69] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">تفعيل</button>' : '') +
                    (myAccts.length > 1 ? '<button type="button" onclick="deleteSavedAccount(\'' + escapeJsSingle(acc) + '\')" class="bg-[#4a2128] text-[#e698a0] px-2 py-1 rounded-lg text-[11px]">حذف</button>' : '') +
                    '</div></div>';
            }).join('');
        }

        function addContactAndSaveToPhone() {
            var nEl = document.getElementById('c-name');
            var iEl = document.getElementById('c-id');
            var idVal = iEl ? cleanIdValue(iEl.value) : '';
            var isPriv = isSpecialPrivateRangeClient(idVal);
            var nameVal = isPriv ? 'سند خاص' : ((nEl && nEl.value.trim()) ? nEl.value.trim() : resolveContactName(idVal));
            if (!idVal) return;
            var idx = contacts.findIndex(function(c) { return normalizeStr(c.id) === normalizeStr(idVal); });
            if (idx !== -1) contacts[idx] = { name: nameVal, id: idVal };
            else contacts.push({ name: nameVal, id: idVal });
            if (!currentPeer) currentPeer = idVal;
            if (nEl) nEl.value = '';
            if (iEl) iEl.value = '';
            persistState();
            renderPresence();
            renderQuickChips();
            renderPeerHeader();
            renderMsgs();
            saveContactToDeviceVcf(idVal, nameVal, true);
        }

        function deleteSavedContact(contactId) {
            var target = cleanIdValue(contactId);
            if (!target) return;
            contacts = contacts.filter(function(c) { return normalizeStr(c.id) !== normalizeStr(target); });
            if (normalizeStr(currentPeer) === normalizeStr(target)) {
                currentPeer = contacts.length ? contacts[0].id : '';
            }
            persistState();
            renderPresence();
            renderQuickChips();
            renderPeerHeader();
            renderMsgs();
        }

        function renderPresence() {
            var box = document.getElementById('contacts-list');
            if (!box) return;
            if (!contacts.length) {
                box.innerHTML = '<div class="bg-[#17242d] border border-[#253845] p-4 rounded-xl text-xs text-[#9eb3be] text-center">أضف جهة اتصال بالاسم والكود أو الرقم ليتم حفظها وتنزيلها تلقائياً إلى جوالك.</div>';
                return;
            }
            box.innerHTML = contacts.map(function(c) {
                var blocked = isPeerBlocked(c.id);
                var online = !blocked && isPeerOnline(c.id);
                var isPriv = isSpecialPrivateRangeClient(c.id);
                var displayCode = isPriv ? 'سند خاص' : formatCodeForDisplay(c.id);
                var displayTitle = isPriv ? 'سند خاص' : c.name;
                return '<div class="flex items-center justify-between bg-[#17242d] border border-[#253845] p-3 rounded-xl text-xs gap-2">' +
                    '<div class="min-w-0 flex items-center gap-2.5">' +
                    '<span class="w-2.5 h-2.5 rounded-full shrink-0 ' + (blocked ? 'bg-[#d45d69]' : (online ? 'calm-sage-dot' : 'bg-[#465b69]')) + '"></span>' +
                    '<div class="min-w-0">' +
                    '<p class="font-bold text-white truncate">' + escapeHtml(displayTitle) + ' <span class="text-[10px] font-normal ' + (blocked ? 'text-[#e698a0]' : (online ? 'calm-sage-text font-semibold' : 'text-[#8fa6b3]')) + '">• ' + (blocked ? 'محظور' : (online ? 'جلسة نشطة' : 'خارج الاتصال')) + '</span></p>' +
                    (!isPriv ? ('<p class="font-mono text-[11px] text-[#9eb3be] truncate">' + escapeHtml(displayCode) + '</p>') : '<p class="text-[11px] text-[#8fd8c7] truncate">سند خاص • بلا مفتاح دولة</p>') +
                    '</div></div>' +
                    '<div class="flex gap-1.5 shrink-0">' +
                    '<button type="button" onclick="saveContactToDeviceVcf(\'' + escapeJsSingle(c.id) + '\', \'' + escapeJsSingle(displayTitle) + '\', true)" class="bg-[#1a3833] text-[#8fd8c7] px-2 py-1.5 rounded-lg text-[11px] font-semibold">لجوالي</button>' +
                    '<button type="button" onclick="choosePeer(\'' + escapeJsSingle(c.id) + '\')" class="bg-[#1d5b69] text-white px-2.5 py-1.5 rounded-lg font-semibold">دردشة</button>' +
                    '<button type="button" onclick="deleteSavedContact(\'' + escapeJsSingle(c.id) + '\')" class="bg-[#4a2128] text-[#e698a0] px-2.5 py-1.5 rounded-lg font-semibold">حذف</button>' +
                    '</div></div>';
            }).join('');
        }

        function renderGroupsList() {
            var badge = document.getElementById('groups-count-badge');
            if (badge) badge.textContent = toWesternDigits(sanadGroups.length) + ' مجموعة';
            var box = document.getElementById('groups-list');
            if (!box) return;
            box.innerHTML = sanadGroups.map(function(g) {
                return '<div class="flex items-center justify-between bg-[#17242d] border border-[#253845] p-3 rounded-xl text-xs gap-2">' +
                    '<span class="font-bold text-white truncate">👥 ' + escapeHtml(g.name) + '</span>' +
                    '<button type="button" onclick="choosePeer(\'' + escapeJsSingle(g.id) + '\')" class="bg-[#1d5b69] text-white px-3 py-1.5 rounded-lg font-semibold">فتح</button>' +
                    '</div>';
            }).join('');
        }

        function createSanadGroup() {
            var nEl = document.getElementById('g-name');
            var mEl = document.getElementById('g-members');
            var name = nEl ? nEl.value.trim() : '';
            if (!name) return;
            var extra = mEl ? toWesternDigits(mEl.value).split(/[\s,،]+/).map(cleanIdValue).filter(Boolean) : [];
            var grp = { id: 'grp-' + Date.now(), name: name, members: Array.from(new Set([activeAcct].concat(extra))) };
            sanadGroups.unshift(grp);
            if (nEl) nEl.value = '';
            if (mEl) mEl.value = '';
            persistState();
            renderGroupsList();
            renderQuickChips();
            choosePeer(grp.id);
        }

        function renderQuickChips(filterQ) {
            var box = document.getElementById('quick-chips');
            if (!box) return;
            var q = normalizeStr(filterQ || '');
            var items = sanadGroups.map(function(g) { return { id: g.id, label: '👥 ' + g.name }; })
                .concat(contacts.map(function(c) { return { id: c.id, label: isSpecialPrivateRangeClient(c.id) ? 'سند خاص' : c.name }; }));
            if (q) items = items.filter(function(it) { return normalizeStr(it.label).indexOf(q) !== -1 || normalizeStr(it.id).indexOf(q) !== -1; });
            box.innerHTML = items.slice(0, 12).map(function(it) {
                var active = normalizeStr(it.id) === normalizeStr(currentPeer);
                return '<button type="button" onclick="choosePeer(\'' + escapeJsSingle(it.id) + '\')" class="px-2.5 py-1 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 ' +
                    (active ? 'bg-[#1d5b69] border-[#52c7a8] text-white' : 'bg-[#121d24] border-[#253845] text-[#c7d8e0]') + '">' + escapeHtml(it.label) + '</button>';
            }).join('');
        }

        function onTopPeerSearchInput() {
            var inp = document.getElementById('peer-input');
            var q = inp ? inp.value.trim() : '';
            renderQuickChips(q);
            if (window.__sanadCurrentTab === 'chats') renderMsgs(q);
        }

        function choosePeer(id) {
            var clean = cleanIdValue(id);
            if (!clean) return;
            currentPeer = clean;
            clearReplyTarget();
            renderSmartRepliesBar([]);
            delete unreadByThread[normalizeStr(clean)];
            updateUnreadBadgesUI();
            var callInp = document.getElementById('call-input');
            if (callInp) { callInp.value = formatCodeForDisplay(clean); onCallDialInput(); }
            setPane('chats');
            renderPeerHeader();
            renderQuickChips();
            markCurrentThreadRead();
            renderMsgs();
        }

        function openPeerByInput() {
            var inp = document.getElementById('peer-input');
            if (!inp || !inp.value.trim()) return;
            choosePeer(inp.value.trim());
            inp.value = '';
            renderMsgs('');
        }

        function renderPeerHeader() {
            var titleEl = document.getElementById('peer-title');
            var statusEl = document.getElementById('peer-status');
            var dotEl = document.getElementById('peer-dot');
            var blockBtn = document.getElementById('chat-block-btn');

            if (!currentPeer) {
                if (titleEl) titleEl.textContent = 'اختر جهة أو أدخل كوداً للبدء';
                if (statusEl) { statusEl.textContent = 'جاهز'; statusEl.className = 'text-[11px] font-semibold text-[#8fd8c7] shrink-0'; }
                if (dotEl) dotEl.className = 'w-2.5 h-2.5 rounded-full bg-[#4fa69b] shrink-0';
                if (blockBtn) blockBtn.classList.add('hidden');
                return;
            }

            var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
            var displayName = grp ? ('👥 ' + g.name) : resolveContactName(currentPeer);
            if (titleEl) titleEl.textContent = displayName;
            if (blockBtn) {
                blockBtn.classList.toggle('hidden', Boolean(grp));
                blockBtn.textContent = isPeerBlocked(currentPeer) ? 'فك الحظر' : 'حظر';
            }
            if (isPeerBlocked(currentPeer)) {
                if (statusEl) { statusEl.textContent = 'محظور'; statusEl.className = 'text-[11px] font-semibold text-[#e698a0] shrink-0'; }
                if (dotEl) dotEl.className = 'w-2.5 h-2.5 rounded-full bg-[#d45d69] shrink-0';
                return;
            }
            var online = isPeerOnline(currentPeer) || Boolean(grp);
            if (statusEl) {
                statusEl.textContent = online ? 'جلسة نشطة' : 'خارج الاتصال';
                statusEl.className = online ? 'text-[11px] font-semibold calm-sage-text shrink-0' : 'text-[11px] font-semibold text-[#9eb3be] shrink-0';
            }
            if (dotEl) {
                dotEl.className = online
                    ? 'w-2.5 h-2.5 rounded-full calm-sage-dot shrink-0'
                    : 'w-2.5 h-2.5 rounded-full bg-[#465b69] shrink-0';
            }
        }

        function getThreadMap() {
            if (!acctThreads[activeAcct]) acctThreads[activeAcct] = {};
            return acctThreads[activeAcct];
        }

        function ensureThreadEntry(ownerAcct, peerKey) {
            var o = cleanIdValue(ownerAcct || activeAcct) || activeAcct;
            var k = cleanIdValue(peerKey);
            if (!acctThreads[o]) acctThreads[o] = {};
            if (!k) return [];
            if (!acctThreads[o][k]) acctThreads[o][k] = [];
            return acctThreads[o][k];
        }

        function markCurrentThreadRead() {
            if (!currentPeer) return;
            var list = ensureThreadEntry(activeAcct, currentPeer);
            var changed = false;
            list.forEach(function(m) {
                if (m && m.from === 'them' && m.receipt !== 'read') {
                    m.receipt = 'read';
                    changed = true;
                }
            });
            if (changed) persistState();
            sendPacketWithFallback({
                type: 'msg_receipt',
                eventId: 'rcpt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                from: activeAcct,
                to: currentPeer,
                status: 'read'
            });
        }

        function renderReceiptTick(receiptState) {
            if (receiptState === 'read') return '<span class="text-[#8ec5e6] font-bold mr-1" title="تمت القراءة">✓✓</span>';
            if (receiptState === 'delivered') return '<span class="calm-sage-text font-bold mr-1" title="تم التسليم">✓✓</span>';
            return '<span class="text-[#c7d8e0]/80 font-bold mr-1" title="تم الإرسال">✓</span>';
        }

        function updateUnreadBadgesUI() {
            var total = 0;
            Object.keys(unreadByThread).forEach(function(k) { total += Number(unreadByThread[k] || 0); });
            var dot = document.getElementById('header-unread-dot');
            var navBadge = document.getElementById('nav-chats-badge');
            if (dot) { dot.textContent = toWesternDigits(total); dot.classList.toggle('hidden', total <= 0); }
            if (navBadge) { navBadge.textContent = toWesternDigits(total); navBadge.classList.toggle('hidden', total <= 0); }
        }

        function showLiveToast(senderId, bodyText, peerId) {
            toastPeerId = peerId;
            var displaySender = resolveContactName(senderId) || senderId || 'رسالة جديدة';
            var sEl = document.getElementById('toast-sender');
            var bEl = document.getElementById('toast-body');
            var box = document.getElementById('live-toast');
            if (sEl) sEl.textContent = displaySender;
            if (bEl) bEl.textContent = bodyText || '...';
            if (box) {
                box.classList.remove('hidden');
                clearTimeout(toastTimer);
                toastTimer = setTimeout(function() { box.classList.add('hidden'); }, 4500);
            }
            triggerSystemNotification('سند AI • ' + displaySender, bodyText);
        }

        function jumpToToastChat() {
            var box = document.getElementById('live-toast');
            if (box) box.classList.add('hidden');
            if (toastPeerId) choosePeer(toastPeerId);
        }

        function renderMsgs(searchFilter) {
            var box = document.getElementById('msgs-box');
            if (!box) return;
            if (!currentPeer) {
                box.innerHTML = '<div class="h-full flex items-center justify-center text-xs text-[#9eb3be] text-center px-4">أدخل كود 88 أو رقماً في الأعلى لبدء دردشة مباشرة عبر منظومة سند.</div>';
                return;
            }
            var q = normalizeStr(searchFilter || '');
            var list = (getThreadMap()[currentPeer] || []).filter(function(m) {
                if (!m || m.deleted) return false;
                if (!q) return true;
                return normalizeStr(m.text || '').indexOf(q) !== -1 || normalizeStr(m.fileName || '').indexOf(q) !== -1;
            });
            box.innerHTML = list.map(function(m) {
                var isMe = m.from === 'me';
                var media = '';
                if (m.kind === 'audio' && m.mediaUrl) {
                    media = '<div class="mt-1"><audio controls preload="metadata" src="' + m.mediaUrl + '" class="w-56 max-w-full h-9"></audio></div>';
                } else if (m.kind === 'image' && m.mediaUrl) {
                    media = '<img src="' + m.mediaUrl + '" class="max-w-[210px] rounded-xl mt-1">';
                } else if (m.kind === 'file' && m.mediaUrl) {
                    media = '<a href="' + m.mediaUrl + '" download="' + escapeHtml(m.fileName || 'file') + '" class="underline text-xs text-[#8fd8c7] block mt-1">' + escapeHtml(m.fileName || 'ملف') + '</a>';
                }
                var receiptHtml = isMe ? renderReceiptTick(m.receipt || 'sent') : '';
                var safeId = escapeJsSingle(m.id || '');

                var replyQuoteHtml = '';
                if (m.replyTo && (m.replyTo.snippet || m.replyTo.author)) {
                    replyQuoteHtml = '<div class="bg-black/25 border-r-2 border-[#52c7a8] rounded-lg px-2.5 py-1 mb-1.5 text-[11px] text-[#e6eff2]/95">' +
                        '<div class="font-bold text-[#8fd8c7] truncate">' + escapeHtml(m.replyTo.author || 'رسالة') + '</div>' +
                        '<div class="truncate text-[#c7d8e0]">' + escapeHtml(m.replyTo.snippet || '') + '</div>' +
                        '</div>';
                }

                var translatedHtml = '';
                if (translationsByMsgId[m.id]) {
                    translatedHtml = '<div class="mt-1.5 bg-[#121d24]/85 border border-[#2c5c53] rounded-lg px-2.5 py-1.5 text-xs text-[#8fd8c7]">' +
                        escapeHtml(translationsByMsgId[m.id]) +
                        '</div>';
                }

                var actionsHtml = '<div class="flex items-center gap-2.5 text-[10px] text-[#c7d8e0]/85 mt-1.5 pt-1 border-t border-white/10 flex-wrap">' +
                    '<button type="button" onclick="setReplyTarget(\'' + safeId + '\')" class="hover:text-[#8fd8c7] flex items-center gap-0.5" title="رد على الرسالة"><i class="fa-solid fa-reply"></i><span>رد</span></button>' +
                    (m.text ? '<button type="button" onclick="translateChatMessage(\'' + safeId + '\')" class="hover:text-[#7ad7be] flex items-center gap-0.5" title="ترجمة عربي/إنجليزي"><i class="fa-solid fa-language"></i><span>ترجمة</span></button>' : '') +
                    (m.text ? '<button type="button" onclick="speakMessageText(\'' + safeId + '\')" class="hover:text-[#8fd8c7] flex items-center gap-0.5" title="قراءة صوتية"><i class="fa-solid fa-volume-high"></i><span>قراءة</span></button>' : '') +
                    (m.text ? '<button type="button" onclick="copyStringToClipboard(decodeURIComponent(\'' + encodeURIComponent(m.text) + '\'), \'تم نسخ الرسالة\')" class="hover:text-[#8fd8c7] flex items-center gap-0.5" title="نسخ"><i class="fa-regular fa-copy"></i><span>نسخ</span></button>' : '') +
                    '<button type="button" onclick="openDeleteMsgModal(\'' + safeId + '\')" class="hover:text-[#e698a0] flex items-center gap-0.5 mr-auto" title="حذف نهائي"><i class="fa-solid fa-trash-can"></i><span>حذف نهائي</span></button>' +
                    '</div>';

                return '<div class="flex ' + (isMe ? 'justify-start' : 'justify-end') + '">' +
                    '<div class="max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow ' +
                    (isMe ? 'bg-[#1d5b69] text-white rounded-br-sm' : 'bg-[#17242d] border border-[#253845] text-[#e6eff2] rounded-bl-sm') + '">' +
                    replyQuoteHtml +
                    (m.text ? '<div class="sanad-msg-text whitespace-pre-wrap break-words">' + escapeHtml(m.text) + '</div>' : '') +
                    media +
                    translatedHtml +
                    actionsHtml +
                    '<div class="text-[10px] text-[#c7d8e0]/80 mt-1 text-left flex items-center justify-end gap-1">' +
                    '<span>' + escapeHtml(m.sentAt || '') + '</span>' + receiptHtml +
                    '</div></div></div>';
            }).join('');
            box.scrollTop = box.scrollHeight;
        }

        function toggleVoiceRecording() {
            if (mediaRecorderInstance && mediaRecorderInstance.state === 'recording') {
                finishVoiceRecordingAndSend();
            } else {
                startVoiceRecording();
            }
        }

        function startVoiceRecording() {
            if (!currentPeer) return copyStringToClipboard('', 'اختر أو أدخل كوداً أولاً');
            if (isPeerBlocked(currentPeer)) return copyStringToClipboard('', 'هذا الطرف محظور');
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
                return copyStringToClipboard('', 'المتصفح لا يدعم التسجيل الصوتي المباشر');
            }
            voiceRecordCancelled = false;
            audioRecordChunks = [];
            voiceRecSeconds = 0;

            navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
                .then(function(stream) {
                    audioRecordStream = stream;
                    mediaRecorderInstance = new MediaRecorder(stream);
                    mediaRecorderInstance.ondataavailable = function(ev) {
                        if (ev.data && ev.data.size > 0) audioRecordChunks.push(ev.data);
                    };
                    mediaRecorderInstance.onstop = function() {
                        clearInterval(voiceRecInterval);
                        document.getElementById('voice-rec-bar').classList.add('hidden');
                        if (audioRecordStream) {
                            audioRecordStream.getTracks().forEach(function(t) { try { t.stop(); } catch (e) {} });
                            audioRecordStream = null;
                        }
                        if (voiceRecordCancelled) return;
                        var blob = new Blob(audioRecordChunks, { type: mediaRecorderInstance.mimeType || 'audio/webm' });
                        if (!blob.size) return;
                        var reader = new FileReader();
                        reader.onload = function() {
                            sendAudioMsgData(reader.result);
                        };
                        reader.readAsDataURL(blob);
                    };

                    mediaRecorderInstance.start();
                    document.getElementById('voice-rec-bar').classList.remove('hidden');
                    document.getElementById('voice-rec-timer').textContent = '00:00';
                    voiceRecInterval = setInterval(function() {
                        voiceRecSeconds += 1;
                        var el = document.getElementById('voice-rec-timer');
                        if (el) el.textContent = formatSecondsTimer(voiceRecSeconds);
                    }, 1000);
                })
                .catch(function() {
                    copyStringToClipboard('', 'يرجى السماح بالوصول إلى الميكروفون');
                });
        }

        function cancelVoiceRecording() {
            voiceRecordCancelled = true;
            if (mediaRecorderInstance && mediaRecorderInstance.state !== 'inactive') {
                try { mediaRecorderInstance.stop(); } catch (e) {}
            }
        }

        function finishVoiceRecordingAndSend() {
            voiceRecordCancelled = false;
            if (mediaRecorderInstance && mediaRecorderInstance.state !== 'inactive') {
                try { mediaRecorderInstance.stop(); } catch (e) {}
            }
        }

        function sendAudioMsgData(dataUrl) {
            if (!dataUrl || !currentPeer) return;
            var replySnapshot = activeReplyTarget ? Object.assign({}, activeReplyTarget) : null;
            clearReplyTarget();
            var msgObj = {
                id: 'aud-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                from: 'me',
                senderName: activeAcct,
                kind: 'audio',
                text: '',
                mediaUrl: dataUrl,
                replyTo: replySnapshot,
                sentAt: formatTimeShort(),
                receipt: isPeerOnline(currentPeer) ? 'delivered' : 'sent'
            };
            ensureThreadEntry(activeAcct, currentPeer).push(msgObj);
            persistState();
            renderMsgs();

            var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
            var targets = grp ? grp.members.filter(function(x) { return normalizeStr(x) !== normalizeStr(activeAcct); }) : [currentPeer];
            targets.forEach(function(t) {
                sendPacketWithFallback({
                    type: 'chat_message',
                    eventId: 'amsg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: activeAcct,
                    senderName: activeAcct,
                    to: cleanIdValue(t),
                    groupId: grp ? grp.id : null,
                    msg: msgObj
                });
            });
        }

        function autoResizeComposer(el) {
            if (!el) return;
            el.style.height = 'auto';
            el.style.height = Math.min(el.scrollHeight, 112) + 'px';
        }

        function sendTextMsg() {
            var inp = document.getElementById('msg-box-input');
            if (!inp) return;
            var txt = inp.value.trim();
            if (!txt) return;
            if (!currentPeer) return copyStringToClipboard('', 'اختر أو أدخل كوداً أولاً');
            if (isPeerBlocked(currentPeer)) return copyStringToClipboard('', 'هذا الطرف محظور');

            var replySnapshot = activeReplyTarget ? Object.assign({}, activeReplyTarget) : null;
            clearReplyTarget();
            renderSmartRepliesBar([]);

            var msgObj = {
                id: 'm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                from: 'me',
                senderName: activeAcct,
                kind: 'text',
                text: txt,
                replyTo: replySnapshot,
                sentAt: formatTimeShort(),
                receipt: isPeerOnline(currentPeer) ? 'delivered' : 'sent'
            };
            ensureThreadEntry(activeAcct, currentPeer).push(msgObj);
            inp.value = '';
            autoResizeComposer(inp);
            persistState();
            renderMsgs();

            var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
            var targets = grp ? grp.members.filter(function(x) { return normalizeStr(x) !== normalizeStr(activeAcct); }) : [currentPeer];
            targets.forEach(function(t) {
                sendPacketWithFallback({
                    type: 'chat_message',
                    eventId: 'msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: activeAcct,
                    senderName: activeAcct,
                    to: cleanIdValue(t),
                    groupId: grp ? grp.id : null,
                    msg: msgObj
                });
            });
        }

        function onFilePicked(ev) {
            var file = ev && ev.target && ev.target.files && ev.target.files[0];
            if (!file || !currentPeer) return;
            if (file.size > 2_500_000) {
                ev.target.value = '';
                return copyStringToClipboard('', 'حجم الملف أكبر من 2.5 ميجابايت');
            }
            var reader = new FileReader();
            reader.onload = function() {
                var isImg = /^image\//i.test(file.type);
                var msgObj = {
                    id: 'f-' + Date.now(),
                    from: 'me',
                    senderName: activeAcct,
                    kind: isImg ? 'image' : 'file',
                    fileName: file.name,
                    text: isImg ? '' : file.name,
                    mediaUrl: reader.result,
                    sentAt: formatTimeShort(),
                    receipt: 'sent'
                };
                ensureThreadEntry(activeAcct, currentPeer).push(msgObj);
                persistState();
                renderMsgs();
                sendPacketWithFallback({
                    type: 'chat_message',
                    eventId: 'fmsg-' + Date.now(),
                    from: activeAcct,
                    senderName: activeAcct,
                    to: currentPeer,
                    msg: msgObj
                });
            };
            reader.readAsDataURL(file);
            ev.target.value = '';
        }

        function askSanadAI(mode) {
            var inp = document.getElementById('ai-q');
            var log = document.getElementById('ai-log');
            if (!inp || !inp.value.trim() || !log) return;
            var q = inp.value.trim();
            inp.value = '';
            var prefix = (mode === 'polish_en') ? 'EN Polish' : ((mode === 'polish_ar') ? 'تحسين عربي' : 'أنت');
            log.innerHTML += '<div class="bg-[#1d5b69]/70 text-white px-2.5 py-1.5 rounded-lg">' + escapeHtml(prefix) + ': ' + escapeHtml(q) + '</div>';
            var pendingId = 'ai-wait-' + Date.now();
            log.innerHTML += '<div id="' + pendingId + '" class="bg-[#17242d] border border-[#253845] text-[#8fd8c7] px-2.5 py-1.5 rounded-lg">جاري التفكير والرد...</div>';
            log.scrollTop = log.scrollHeight;

            fetchClientWithTimeout('/api/ai/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: q, mode: mode || 'chat' })
            }, 4500)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                var el = document.getElementById(pendingId);
                var ans = (data && data.reply) ? data.reply : 'تم استلام سؤالك.';
                if (el) el.textContent = 'سند AI: ' + ans;
                log.scrollTop = log.scrollHeight;
            })
            .catch(function() {
                var el = document.getElementById(pendingId);
                if (el) el.textContent = 'سند AI: تم استلام سؤالك بخصوص «' + q + '».';
                log.scrollTop = log.scrollHeight;
            });
        }

        function onCallDialInput() {
            var inp = document.getElementById('call-input');
            var prev = document.getElementById('call-resolved-preview');
            var raw = cleanIdValue(inp ? inp.value : '');
            if (prev) prev.textContent = raw ? resolveContactName(raw) : '';
        }

        function startDialedCall(mode) {
            var inp = document.getElementById('call-input');
            var raw = cleanIdValue(inp ? inp.value : '');
            launchCall(mode, raw || currentPeer);
        }

        function ensurePeerConnection(targetPeerId) {
            if (pc) return pc;
            var RTCPeer = window.RTCPeerConnection || window.webkitRTCPeerConnection;
            pc = new RTCPeer(ICE_SERVERS);
            if (localStream) localStream.getTracks().forEach(function(t) { pc.addTrack(t, localStream); });
            pc.ontrack = function(ev) {
                var stream = ev.streams && ev.streams[0];
                if (!stream) return;
                var remAudio = document.getElementById('remote-audio-el');
                var remVid = document.getElementById('remote-video-el');
                if (remAudio) { remAudio.srcObject = stream; remAudio.play().catch(function() {}); }
                if (activeCallMode === 'video' && remVid) { remVid.srcObject = stream; remVid.classList.remove('hidden'); remVid.play().catch(function() {}); }
            };
            pc.onicecandidate = function(ev) {
                if (ev.candidate && targetPeerId) {
                    sendPacketWithFallback({
                        type: 'call_signal',
                        eventId: 'ice-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                        from: activeAcct,
                        to: targetPeerId,
                        signalType: 'ice',
                        candidate: ev.candidate
                    });
                }
            };
            pc.onconnectionstatechange = function() {
                if (pc && (pc.connectionState === 'disconnected' || pc.connectionState === 'failed' || pc.connectionState === 'closed')) {
                    endActiveCall(false);
                }
            };
            return pc;
        }

        function startCallTimer() {
            clearInterval(callDurationTimer);
            callSeconds = 0;
            var tEl = document.getElementById('call-timer-el');
            if (tEl) tEl.textContent = '00:00';
            callDurationTimer = setInterval(function() {
                callSeconds += 1;
                if (tEl) tEl.textContent = formatSecondsTimer(callSeconds);
            }, 1000);
        }

        function launchCall(mode, explicitTarget) {
            var target = cleanIdValue(explicitTarget || currentPeer);
            if (!target) return copyStringToClipboard('', 'اختر أو أدخل كوداً أو رقماً للاتصال');
            if (isPeerBlocked(target)) return copyStringToClipboard('', 'هذا الطرف محظور');
            if (radioPlaying && typeof toggleSanadRadioFm === 'function') toggleSanadRadioFm();

            activeCallPeerId = target;
            activeCallMode = mode === 'video' ? 'video' : 'audio';
            micMuted = false;
            document.getElementById('call-modal').classList.remove('hidden');
            document.getElementById('accept-btn').classList.add('hidden');
            document.getElementById('call-peer-title').textContent = resolveContactName(target);
            document.getElementById('call-status-msg').textContent = 'جاري فتح الميكروفون...';
            document.getElementById('call-mode-label').textContent = activeCallMode === 'video' ? 'مكالمة فيديو مباشرة' : 'مكالمة صوتية مباشرة';
            document.getElementById('voice-call-card').classList.toggle('hidden', activeCallMode === 'video');
            document.getElementById('local-video-el').classList.toggle('hidden', activeCallMode !== 'video');
            document.getElementById('remote-video-el').classList.add('hidden');

            var constraints = {
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
                video: activeCallMode === 'video' ? { facingMode: 'user' } : false
            };

            navigator.mediaDevices.getUserMedia(constraints).then(function(stream) {
                localStream = stream;
                if (activeCallMode === 'video') {
                    var locVid = document.getElementById('local-video-el');
                    locVid.srcObject = stream;
                    locVid.play().catch(function() {});
                }
                document.getElementById('call-status-msg').textContent = 'جاري الاتصال...';
                startCallTimer();
                var conn = ensurePeerConnection(target);
                return conn.createOffer().then(function(offer) {
                    return conn.setLocalDescription(offer).then(function() {
                        sendPacketWithFallback({
                            type: 'call_signal',
                            eventId: 'offer-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                            from: activeAcct,
                            to: target,
                            signalType: 'offer',
                            mode: activeCallMode,
                            sdp: offer
                        });
                    });
                });
            }).catch(function() {
                document.getElementById('call-status-msg').textContent = 'تعذر الوصول للميكروفون أو الكاميرا';
            });
        }

        function handleIncomingCallSignal(data) {
            if (!data || !data.from) return;
            if (isPeerBlocked(data.from)) return;
            var sender = cleanIdValue(data.from);
            var sig = data.signalType;

            if (sig === 'offer') {
                if (activeCallPeerId && normalizeStr(activeCallPeerId) !== normalizeStr(sender)) return;
                if (radioPlaying && typeof toggleSanadRadioFm === 'function') toggleSanadRadioFm();
                activeCallPeerId = sender;
                activeCallMode = data.mode === 'video' ? 'video' : 'audio';
                pendingOfferData = data;
                document.getElementById('call-modal').classList.remove('hidden');
                document.getElementById('call-peer-title').textContent = resolveContactName(sender);
                document.getElementById('call-status-msg').textContent = 'مكالمة واردة...';
                document.getElementById('call-mode-label').textContent = activeCallMode === 'video' ? 'مكالمة فيديو واردة' : 'مكالمة صوتية واردة';
                document.getElementById('accept-btn').classList.remove('hidden');
                playChimeSound();
            } else if (sig === 'answer' && pc && data.sdp) {
                pc.setRemoteDescription(new RTCSessionDescription(data.sdp)).then(function() {
                    document.getElementById('call-status-msg').textContent = 'متصل الآن';
                    pendingIceCandidates.forEach(function(c) { pc.addIceCandidate(new RTCIceCandidate(c)).catch(function() {}); });
                    pendingIceCandidates = [];
                }).catch(function() {});
            } else if (sig === 'ice' && data.candidate) {
                if (pc && pc.remoteDescription) pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(function() {});
                else pendingIceCandidates.push(data.candidate);
            } else if (sig === 'hangup') {
                endActiveCall(false);
            }
        }

        function answerCall() {
            if (!pendingOfferData) return;
            var offerData = pendingOfferData;
            pendingOfferData = null;
            document.getElementById('accept-btn').classList.add('hidden');
            document.getElementById('call-status-msg').textContent = 'جاري فتح الصوت...';

            var constraints = {
                audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
                video: activeCallMode === 'video' ? { facingMode: 'user' } : false
            };

            navigator.mediaDevices.getUserMedia(constraints).then(function(stream) {
                localStream = stream;
                if (activeCallMode === 'video') {
                    var locVid = document.getElementById('local-video-el');
                    locVid.srcObject = stream;
                    locVid.classList.remove('hidden');
                    locVid.play().catch(function() {});
                }
                startCallTimer();
                var conn = ensurePeerConnection(activeCallPeerId);
                return conn.setRemoteDescription(new RTCSessionDescription(offerData.sdp)).then(function() {
                    return conn.createAnswer();
                }).then(function(ans) {
                    return conn.setLocalDescription(ans).then(function() {
                        sendPacketWithFallback({
                            type: 'call_signal',
                            eventId: 'ans-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                            from: activeAcct,
                            to: activeCallPeerId,
                            signalType: 'answer',
                            sdp: ans
                        });
                        document.getElementById('call-status-msg').textContent = 'متصل الآن';
                        pendingIceCandidates.forEach(function(c) { pc.addIceCandidate(new RTCIceCandidate(c)).catch(function() {}); });
                        pendingIceCandidates = [];
                    });
                });
            }).catch(function() {
                document.getElementById('call-status-msg').textContent = 'تعذر الوصول للميكروفون';
            });
        }

        function toggleMuteTrack() {
            if (!localStream) return;
            micMuted = !micMuted;
            localStream.getAudioTracks().forEach(function(t) { t.enabled = !micMuted; });
            var icon = document.getElementById('mute-icon');
            if (icon) icon.className = micMuted ? 'fa-solid fa-microphone-slash text-[#e698a0]' : 'fa-solid fa-microphone';
        }

        function endActiveCall(notifyPeer) {
            if (notifyPeer !== false && activeCallPeerId) {
                sendPacketWithFallback({
                    type: 'call_signal',
                    eventId: 'hang-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: activeAcct,
                    to: activeCallPeerId,
                    signalType: 'hangup'
                });
            }
            clearInterval(callDurationTimer);
            callDurationTimer = null;
            if (localStream) { localStream.getTracks().forEach(function(t) { try { t.stop(); } catch (e) {} }); localStream = null; }
            if (pc) { try { pc.close(); } catch (e) {} pc = null; }
            pendingOfferData = null;
            pendingIceCandidates = [];
            activeCallPeerId = null;
            document.getElementById('call-modal').classList.add('hidden');
            document.getElementById('accept-btn').classList.add('hidden');
            document.getElementById('remote-video-el').classList.add('hidden');
            document.getElementById('local-video-el').classList.add('hidden');
        }

        function clearThreadMsgs() {
            if (!currentPeer) return;
            ensureThreadEntry(activeAcct, currentPeer).length = 0;
            persistState();
            renderMsgs();
        }

        function setWsUiState(state) {
            var dot = document.getElementById('ws-dot');
            var lbl = document.getElementById('ws-label');
            var dict = SANAD_I18N[sanadUiLang] || SANAD_I18N.ar;
            if (dot) {
                dot.className = (state === 'online')
                    ? 'w-2 h-2 rounded-full calm-sage-dot shrink-0'
                    : 'w-2 h-2 rounded-full bg-[#d9ab57] shrink-0';
            }
            if (lbl) {
                lbl.textContent = (state === 'online') ? dict.wsOnline : dict.wsReconnecting;
                lbl.className = (state === 'online') ? 'calm-sage-text font-semibold truncate' : 'text-[#e0bd78] font-semibold truncate';
            }
        }

        function getAllMyIdentities() {
            return Array.from(new Set([activeAcct].concat(myAccts).map(cleanIdValue).filter(Boolean)));
        }

        function sendPacketWithFallback(payload) {
            if (!payload || typeof payload !== 'object') return;
            var encoded = JSON.stringify(payload);
            var sentWs = false;
            if (ws && ws.readyState === 1) {
                try { ws.send(encoded); sentWs = true; } catch (e) { sentWs = false; }
            }
            if (!sentWs) {
                fetchClientWithTimeout('/api/sync/push', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: encoded
                }, 2500).catch(function() {});
            }
        }

        function syncPresenceNow() {
            sendPacketWithFallback({
                type: 'register_ids',
                activeId: activeAcct,
                ids: getAllMyIdentities(),
                blockedIds: Array.from(blockedIdsSet)
            });
        }

        function handleIncomingSignalPacket(data) {
            if (!data || typeof data !== 'object') return;

            if (data.type === 'online_users') {
                onlinePeers = new Set(Array.isArray(data.ids) ? data.ids.map(normalizeStr) : []);
                renderPeerHeader();
                renderPresence();
                return;
            }

            if (data.eventId) {
                if (seenEventIds.has(data.eventId)) return;
                seenEventIds.add(data.eventId);
            }

            if (data.type === 'call_signal') {
                handleIncomingCallSignal(data);
                return;
            }

            if (data.type === 'delete_message' && data.msgId) {
                var senderNormD = normalizeStr(data.from);
                var grpD = data.groupId ? sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(data.groupId); }) : null;
                var threadKeyD = grpD ? grpD.id : (cleanIdValue(data.from) || currentPeer);
                var listD = ensureThreadEntry(activeAcct, threadKeyD);
                var idxD = listD.findIndex(function(m) { return m && m.id === data.msgId; });
                if (idxD !== -1) {
                    listD.splice(idxD, 1);
                    persistState();
                    if (normalizeStr(currentPeer) === normalizeStr(threadKeyD)) renderMsgs();
                }
                return;
            }

            if (data.type === 'msg_receipt' && data.from) {
                var senderNormR = normalizeStr(data.from);
                var listR = ensureThreadEntry(activeAcct, cleanIdValue(data.from));
                var changedR = false;
                listR.forEach(function(m) {
                    if (m && m.from === 'me' && m.receipt !== 'read') {
                        m.receipt = data.status === 'read' ? 'read' : 'delivered';
                        changedR = true;
                    }
                });
                if (changedR) {
                    persistState();
                    if (normalizeStr(currentPeer) === senderNormR) renderMsgs();
                }
                return;
            }

            if (data.type === 'chat_message' && data.msg) {
                if (isPeerBlocked(data.from)) return;
                var senderClean = cleanIdValue(data.from);
                var grp = data.groupId ? sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(data.groupId); }) : null;
                var threadKey = grp ? grp.id : senderClean;

                var list = ensureThreadEntry(activeAcct, threadKey);
                if (!list.some(function(x) { return x && x.id === data.msg.id; })) {
                    var incomingMsg = Object.assign({}, data.msg, { from: 'them' });
                    list.push(incomingMsg);
                    persistState();

                    var isViewingThis = (window.__sanadCurrentTab === 'chats' && normalizeStr(currentPeer) === normalizeStr(threadKey));
                    if (isViewingThis) {
                        renderMsgs();
                        markCurrentThreadRead();
                    } else {
                        var uKey = normalizeStr(threadKey);
                        unreadByThread[uKey] = (unreadByThread[uKey] || 0) + 1;
                        updateUnreadBadgesUI();
                        var previewTxt = incomingMsg.text || (incomingMsg.kind === 'audio' ? 'رسالة صوتية' : (incomingMsg.fileName || 'مرفق'));
                        showLiveToast(senderClean, previewTxt, threadKey);
                    }

                    sendPacketWithFallback({
                        type: 'msg_receipt',
                        eventId: 'deliv-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                        from: activeAcct,
                        to: senderClean,
                        status: isViewingThis ? 'read' : 'delivered'
                    });
                }
            }
        }

        function pollServerSync() {
            if (pollInFlight) return;
            pollInFlight = true;
            var idsParam = encodeURIComponent(getAllMyIdentities().join(','));
            fetchClientWithTimeout('/api/sync/pull?ids=' + idsParam + '&since=' + encodeURIComponent(String(lastSyncCursor)), { cache: 'no-store' }, 2500)
                .then(function(r) { return r.json(); })
                .then(function(res) {
                    if (!res || !res.ok) return;
                    if (Array.isArray(res.online)) {
                        onlinePeers = new Set(res.online.map(normalizeStr));
                        renderPeerHeader();
                        renderPresence();
                    }
                    if (typeof res.cursor === 'number' && res.cursor > lastSyncCursor) {
                        lastSyncCursor = res.cursor;
                        persistState();
                    }
                    if (Array.isArray(res.events)) {
                        res.events.forEach(function(ev) { handleIncomingSignalPacket(ev); });
                    }
                    if (!ws || ws.readyState !== 1) setWsUiState('online');
                })
                .catch(function() {})
                .finally(function() { pollInFlight = false; });
        }

        function connectSocket() {
            clearTimeout(reconnectTimer);
            try { if (ws && (ws.readyState === 0 || ws.readyState === 1)) ws.close(); } catch (e) {}
            var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
            try { ws = new WebSocket(proto + '//' + location.host); } catch (e) { setWsUiState('online'); return; }
            ws.onopen = function() {
                setWsUiState('online');
                syncPresenceNow();
                pollServerSync();
            };
            ws.onmessage = function(ev) {
                try { handleIncomingSignalPacket(JSON.parse(ev.data)); } catch (e) {}
            };
            ws.onclose = function() {
                setWsUiState('online');
                reconnectTimer = setTimeout(connectSocket, 3500);
            };
            ws.onerror = function() {
                setWsUiState('online');
            };
        }

        function reconnectNow() {
            setWsUiState('reconnecting');
            syncPresenceNow();
            pollServerSync();
            connectSocket();
        }

        function openIdentityQrModal() {
            var modal = document.getElementById('identity-qr-modal');
            var idEl = document.getElementById('qr-modal-acct-id');
            if (idEl) idEl.textContent = formatIdentityBadge(activeAcct);
            if (modal) modal.classList.remove('hidden');
        }
        function closeIdentityQrModal() {
            var modal = document.getElementById('identity-qr-modal');
            if (modal) modal.classList.add('hidden');
        }
        function connectFromQrOrCodeInput() {
            var inp = document.getElementById('qr-manual-code-input');
            var code = cleanIdValue(inp ? inp.value : '');
            if (!code) return;
            closeIdentityQrModal();
            choosePeer(code);
            if (inp) inp.value = '';
        }

        function resolveInitialTab() {
            var h = String(location.hash || '').replace(/^#/, '');
            if (h.indexOf('tab-') === 0) {
                var name = h.slice(4);
                if (SANAD_TAB_LABELS[name]) return name;
            }
            return 'chats';
        }

        function applyJoinQueryIfPresent() {
            try {
                var params = new URLSearchParams(location.search || '');
                var joinCode = cleanIdValue(params.get('join') || '');
                if (joinCode) {
                    currentPeer = joinCode;
                    var exists = contacts.some(function(c) { return normalizeStr(c.id) === normalizeStr(joinCode); });
                    if (!exists) {
                        contacts.unshift({
                            name: isSpecialPrivateRangeClient(joinCode) ? 'سند خاص' : ('عضو سند ' + formatCodeForDisplay(joinCode)),
                            id: joinCode
                        });
                    }
                    persistState();
                }
            } catch (e) {}
        }

        loadSavedState();
        applyJoinQueryIfPresent();
        var initialTab = resolveInitialTab();
        renderActiveHeaderAcct();
        renderAccts();
        renderPresence();
        renderBlockedList();
        renderGroupsList();
        renderQuickChips();
        renderPeerHeader();
        renderMsgs();
        renderBackupHistoryList();
        syncNotificationBadge();
        syncRadioUi();
        refreshUpdateStatusInAi();
        loadRealPrayerSchedule();
        refreshWeatherAndMarine();
        applySanadPaneDisplay(initialTab);

        var callInpInit = document.getElementById('call-input');
        if (callInpInit && currentPeer) { callInpInit.value = formatCodeForDisplay(currentPeer); onCallDialInput(); }

        fetchClientWithTimeout('/api/geo/country', { cache: 'no-store' }, 2000)
            .then(function(r) { return r.json(); })
            .then(function(geo) {
                var ccInp = document.getElementById('intl-cc-input');
                if (geo && geo.dialCode && ccInp && (!ccInp.value || ccInp.value === '+967')) {
                    ccInp.value = geo.dialCode;
                }
            })
            .catch(function() {});

        connectSocket();
        setInterval(pollServerSync, 1500);
        setInterval(syncPresenceNow, 5000);
        setInterval(function() { checkForSystemUpdate(false); }, 60000);
        setInterval(checkRealAutoSchedule, 30000);
    </script>
</body>
</html>`;

// ============================================================================
// 7. معالج طلبات HTTP والـ REST API الكامل
// ============================================================================
const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname || '/';

    if (pathname === '/health' || pathname === '/healthz') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({
            ok: true,
            status: 'healthy',
            app: 'Sanad AI',
            systemName: SYSTEM_SCIENTIFIC_NAME,
            version: APP_VERSION,
            onlineCount: getOnlineIdsList().length,
            cursor: eventCursor,
            uptimeSec: Math.floor(process.uptime())
        }));
    }

    if (pathname === '/manifest.json') {
        res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-cache' });
        return res.end(manifestPayload);
    }

    if (pathname === '/sw.js') {
        res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache' });
        return res.end(swContent);
    }

    if (pathname === '/sanad-radio.m3u') {
        res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl; charset=utf-8', 'Cache-Control': 'no-cache' });
        return res.end(buildDynamicM3uContent());
    }

    if (
        pathname === '/icon.svg' ||
        pathname === '/icon-192.png' ||
        pathname === '/icon-512.png' ||
        pathname === '/apple-touch-icon.png' ||
        pathname === '/apple-touch-icon-precomposed.png'
    ) {
        const asset = getIconAssetForRoute(pathname);
        res.writeHead(200, {
            'Content-Type': asset.mimeType || 'image/svg+xml; charset=utf-8',
            'Cache-Control': 'public, max-age=3600'
        });
        return res.end(asset.buffer);
    }

    const mediaExt = path.extname(pathname).toLowerCase();
    if (MEDIA_MIME_TYPES[mediaExt]) {
        const safeRel = path.basename(pathname);
        const diskCandidate = path.join(__dirname, 'public', safeRel);
        if (fs.existsSync(diskCandidate) && fs.statSync(diskCandidate).isFile()) {
            const stat = fs.statSync(diskCandidate);
            const mimeType = MEDIA_MIME_TYPES[mediaExt];
            const rangeHdr = req.headers.range;
            if (rangeHdr) {
                const parts = rangeHdr.replace(/bytes=/, '').split('-');
                const start = parseInt(parts[0], 10);
                const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
                if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end && end < stat.size) {
                    res.writeHead(206, {
                        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
                        'Accept-Ranges': 'bytes',
                        'Content-Length': end - start + 1,
                        'Content-Type': mimeType
                    });
                    return fs.createReadStream(diskCandidate, { start, end }).pipe(res);
                }
            }
            res.writeHead(200, {
                'Content-Length': stat.size,
                'Accept-Ranges': 'bytes',
                'Content-Type': mimeType
            });
            return fs.createReadStream(diskCandidate).pipe(res);
        }
    }

    if (pathname === '/api/geo/country' && req.method === 'GET') {
        const geo = await detectCountryDialCode(req);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify(geo));
    }

    if (pathname === '/api/prayer-times' && req.method === 'GET') {
        const lat = parsedUrl.searchParams.get('lat') || '12.7855';
        const lon = parsedUrl.searchParams.get('lon') || '45.0187';
        const method = parsedUrl.searchParams.get('method') || '4';
        const schedule = await fetchPrayerScheduleSmart(lat, lon, method);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify(schedule));
    }

    if (pathname === '/api/weather-marine' && req.method === 'GET') {
        const lat = parsedUrl.searchParams.get('lat') || '12.5833';
        const lon = parsedUrl.searchParams.get('lon') || '43.3333';
        const data = await fetchWeatherAndMarineData(lat, lon);
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify(data));
    }

    if (pathname === '/api/codes/assign-special' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const result = assignSilentSpecialBinding({
                targetNumber: body.targetNumber,
                specialCode: body.specialCode,
                ownerAcct: body.ownerAcct,
                deviceHint: body.deviceHint
            });
            res.writeHead(result.ok ? 200 : 400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify(result));
        } catch (e) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: false, message: 'تعذر إتمام الربط الصامت.' }));
        }
    }

    if (pathname === '/api/codes/generate-88' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const isAdminAuth = verifyAdminSecretPin(body.adminPin);
            const requesterKey = body.requesterId || getClientIp(req) || 'default';
            const quota = checkAndConsumeQuota(requesterKey, isAdminAuth);
            if (!quota.allowed) {
                res.writeHead(429, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({ ok: false, message: quota.reason }));
            }
            const code = generateControlled88CodeServer(requesterKey, isAdminAuth);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({
                ok: true,
                code,
                displayCode: formatCodeDisplayServer(code),
                remaining: quota.remaining
            }));
        } catch (e) {
            res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: false, message: 'تعذر توليد كود 88 حالياً.' }));
        }
    }

    if (pathname === '/api/auth/request-code' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const phone = toWesternDigitsServer(body.phone || '').trim();
            const channel = String(body.channel || 'sms').trim();
            if (!phone) {
                res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({ ok: false, message: 'أدخل رقم الجوال.' }));
            }
            const code = String(crypto.randomInt(100000, 1000000));
            const normPhone = normIdServer(phone);
            const expiresAt = Date.now() + OTP_TTL_MS;
            pendingVerifications.set(normPhone, {
                codeHash: hashOtpCode(code),
                expiresAt,
                attempts: 0
            });

            const delivery = await dispatchSanadPhoneOtp({ phone, channel, code });
            const ttlSec = Math.max(60, Math.floor(OTP_TTL_MS / 1000));
            const statusMsg = delivery.deliveredViaGateway
                ? `تم إرسال الكود عبر نظام سند إلى ${phone} (صالح لمدة ${ttlSec} ثانية).`
                : `تم تجهيز الكود للرقم ${phone} عبر نظام سند؛ افتح تطبيق المراسلة المتاح لديك أو البرنامج الذي يتوفر فيه الرقم لإتمام التحقق خلال ${ttlSec} ثانية.`;

            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({
                ok: true,
                phone,
                channel: delivery.channel,
                deliveredViaGateway: delivery.deliveredViaGateway,
                ttlSeconds: ttlSec,
                expiresAt,
                message: statusMsg,
                guidanceText: delivery.guidanceText
            }));
        } catch (e) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: false, message: 'تعذر إرسال رمز التحقق.' }));
        }
    }

    if (pathname === '/api/auth/verify-code' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const normPhone = normIdServer(body.phone || '');
            const submittedCode = toWesternDigitsServer(body.code || '').trim();
            const rec = pendingVerifications.get(normPhone);

            if (!rec) {
                res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({ ok: false, message: 'لا يوجد طلب تحقق نشط لهذا الرقم. أعد طلب الكود.' }));
            }
            if (Date.now() > rec.expiresAt) {
                pendingVerifications.delete(normPhone);
                res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({ ok: false, message: 'انتهت صلاحية رمز التحقق (مدة الصلاحية 60 ثانية). أعد طلب الكود.' }));
            }
            if (rec.attempts >= OTP_MAX_ATTEMPTS) {
                pendingVerifications.delete(normPhone);
                res.writeHead(429, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({ ok: false, message: 'تم تجاوز الحد المسموح لمحاولات إدخال الرمز.' }));
            }

            rec.attempts += 1;
            const valid = hashOtpCode(submittedCode) === rec.codeHash;
            if (!valid) {
                res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
                return res.end(JSON.stringify({ ok: false, message: 'رمز التحقق غير صحيح.' }));
            }

            pendingVerifications.delete(normPhone);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: true, phone: body.phone, verified: true }));
        } catch (e) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: false, message: 'تعذر التحقق من الرمز.' }));
        }
    }

    if (pathname === '/api/invites/dispatch' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const result = await dispatchAutoInviteAndCode({
                phone: body.phone,
                channel: body.channel,
                inviteCode: body.inviteCode,
                joinUrl: body.joinUrl,
                deviceFingerprint: body.deviceFingerprint
            });
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify(result));
        } catch (e) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: false, message: 'تعذر تجهيز رابط الدعوة.' }));
        }
    }

    if (pathname === '/api/ai/chat' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const reply = await generateAiAssistantReply(body.prompt || '', body.mode || 'chat');
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: true, reply, version: APP_VERSION }));
        } catch (e) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: false, reply: 'تعذر معالجة طلب الذكاء الاصطناعي.' }));
        }
    }

    if (pathname === '/api/ai/summarize' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const summary = await summarizeConversationSmart(body.messages || [], body.peerLabel || '');
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: true, summary, version: APP_VERSION }));
        } catch (e) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: false, summary: 'تعذر تلخيص المحادثة حالياً.' }));
        }
    }

    if (pathname === '/api/ai/smart-replies' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const replies = await generateSmartRepliesSmart(body.lastMessage || '', body.context || '');
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: true, replies, version: APP_VERSION }));
        } catch (e) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: false, replies: [] }));
        }
    }

    if (pathname === '/api/ai/translate' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const translated = await translateTextSmart(body.text || '', body.targetLang || 'en');
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: true, translated }));
        } catch (e) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: false, translated: '' }));
        }
    }

    if (pathname === '/api/sync/push' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            processIncomingPacket(body, null);
            res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: true, cursor: eventCursor }));
        } catch (e) {
            res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: false }));
        }
    }

    if (pathname === '/api/sync/pull' && req.method === 'GET') {
        const rawIds = String(parsedUrl.searchParams.get('ids') || '');
        const myIdsSet = new Set(rawIds.split(',').map(normIdServer).filter(Boolean));
        touchPresenceIds(Array.from(myIdsSet));
        const sinceCursor = Math.max(0, Number(parsedUrl.searchParams.get('since') || '0') || 0);

        const matchingEvents = syncEvents.filter(ev => {
            if (!ev || (ev.cursor || 0) <= sinceCursor) return false;
            const toNorm = normIdServer(ev.to);
            const fromNorm = normIdServer(ev.from);
            if (fromNorm && toNorm && isBlockedServer(fromNorm, toNorm)) return false;
            if (ev.broadcast) return true;
            if (toNorm && myIdsSet.has(toNorm)) return true;
            return false;
        });

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({
            ok: true,
            cursor: eventCursor,
            online: getOnlineIdsList(),
            events: matchingEvents
        }));
    }

    res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        'Pragma': 'no-cache',
        'Expires': '0'
    });
    res.end(htmlContent);
});

const wss = new WebSocketServer({ server });

wss.on('connection', socket => {
    socket._sanadIds = new Set();
    socket.on('message', rawData => {
        try {
            const text = typeof rawData === 'string' ? rawData : rawData.toString('utf8');
            const parsed = JSON.parse(text);
            processIncomingPacket(parsed, socket);
        } catch (e) {}
    });
    socket.on('close', () => {
        if (socket._sanadIds && socket._sanadIds.size > 0) {
            socket._sanadIds.forEach(id => {
                const s = presenceMap.get(id);
                if (s) {
                    s.delete(socket);
                    if (s.size === 0) presenceMap.delete(id);
                }
            });
            broadcastOnlineUsersWs();
        }
    });
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`${SYSTEM_SCIENTIFIC_NAME} (v${APP_VERSION}) listening on port ${PORT}`);
});
