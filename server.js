const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const APP_VERSION = '13.5.3';
const PORT = process.env.PORT || 3000;
const ICON_BG_HEX = '#134e5e';
const SYSTEM_SCIENTIFIC_NAME = 'منظومة سند الذكية الموزّعة للاتصال الفوري والرصد الرقمي';
const STATE_FILE_PATH = process.env.SANAD_STATE_FILE || path.join(__dirname, 'sanad-state.json');
const BACKUP_MIRROR_PATH = process.env.SANAD_BACKUP_MIRROR || path.join(__dirname, 'sanad-state-mirror.json');
const LOCAL_RADIO_URL = process.env.SANAD_LOCAL_RADIO_URL || '/sanad-radio-promo.mp3';
const ONLINE_GRACE_MS = 30000;
const MAX_REQUEST_BODY_BYTES = 8 * 1024 * 1024;
const AUTO_WELCOME_SUBSCRIPTION_MSG = 'شكراً لاشتراككم آلي';

const RANGE_1_100_SHARED_CODE = String(process.env.SANAD_RANGE_1_100_CODE || '0088').trim();
const ADMIN_SECRET_PIN = String(process.env.SANAD_ADMIN_PIN || '').trim();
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

let wss = null;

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
} catch (e) {}

let marketsTickerMod = null;
try {
    marketsTickerMod = require('./markets-ticker');
} catch (e) {
    marketsTickerMod = null;
}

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
    if (!rawStr) return false;
    if (rawStr === 'خاص' || rawStr === 'سند خاص' || rawStr === 'إدارة سند - خاص' || rawStr === 'private') {
        return true;
    }
    const digits = rawStr.replace(/\D/g, '');
    if (!digits) return false;
    const n = Number(digits);
    return Number.isSafeInteger(n) && n >= SPECIAL_PRIVATE_START && n <= SPECIAL_PRIVATE_END;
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
    const lines = ['#EXTM3U', '#EXTINF:-1,برومو إذاعة سند AI - البث المباشر', LOCAL_RADIO_URL || '/sanad-radio-promo.mp3'];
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
    if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
    return (req.socket && req.socket.remoteAddress) || '';
}

async function fetchWithFastTimeout(url, options = {}, timeoutMs = 2500) {
    if (typeof fetch !== 'function') throw new Error('FETCH_UNAVAILABLE');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        return await fetch(url, Object.assign({}, options, { signal: controller.signal }));
    } finally {
        clearTimeout(timer);
    }
}

const FALLBACK_COMMODITIES_ITEMS = [
    { symbol: 'OIL', nameAr: 'النفط الخام', nameEn: 'Crude Oil', price: '$74.20 / bbl', change: '+0.8%' },
    { symbol: 'GOLD', nameAr: 'الذهب', nameEn: 'Gold', price: '$2,645 / oz', change: '+0.5%' },
    { symbol: 'WHEAT', nameAr: 'القمح', nameEn: 'Wheat', price: '$562 / bu', change: '-0.3%' },
    { symbol: 'UREA', nameAr: 'اليوريا', nameEn: 'Urea', price: '$348 / ton', change: '+0.4%' },
    { symbol: 'PLASTIC', nameAr: 'البلاستيك', nameEn: 'Plastics', price: '$1,090 / ton', change: '+0.2%' }
];

async function getMarketsTickerPayload() {
    if (marketsTickerMod && typeof marketsTickerMod.getGlobalCommoditiesTicker === 'function') {
        try {
            const modData = await marketsTickerMod.getGlobalCommoditiesTicker();
            if (modData && Array.isArray(modData.items) && modData.items.length > 0) return modData;
        } catch (e) {}
    }
    return { ok: true, source: 'sanad-server', updatedAt: new Date().toISOString(), items: FALLBACK_COMMODITIES_ITEMS };
}

function toRad(deg) { return (deg * Math.PI) / 180; }
function toDeg(rad) { return (rad * 180) / Math.PI; }

function formatMinutesToHhMm(mins) {
    const normalized = ((Math.round(mins) % 1440) + 1440) % 1440;
    return `${String(Math.floor(normalized / 60)).padStart(2, '0')}:${String(normalized % 60).padStart(2, '0')}`;
}

function computeLocalPrayerTimings(lat, lon, tzOffsetHours = 3) {
    const now = new Date();
    const dayOfYear = Math.floor((now - new Date(Date.UTC(now.getUTCFullYear(), 0, 0))) / 86400000);
    const safeLat = Number.isFinite(Number(lat)) ? Number(lat) : 12.7855;
    const safeLon = Number.isFinite(Number(lon)) ? Number(lon) : 45.0187;
    const tz = Number.isFinite(Number(tzOffsetHours)) ? Number(tzOffsetHours) : 3;
    const decl = toDeg(0.4093 * Math.sin((2 * Math.PI / 365) * (dayOfYear - 81)));
    const cosSunrise = Math.max(-0.98, Math.min(0.98, -Math.tan(toRad(safeLat)) * Math.tan(toRad(decl))));
    const hourAngleDeg = toDeg(Math.acos(cosSunrise));
    const solarNoonMin = 720 - 4 * (safeLon - 15 * tz);
    const sunriseMin = solarNoonMin - hourAngleDeg * 4;
    const sunsetMin = solarNoonMin + hourAngleDeg * 4;
    const fajrMin = sunriseMin - 78;
    const dhuhrMin = solarNoonMin + 3;
    const asrMin = dhuhrMin + Math.max(165, Math.min(255, (sunsetMin - sunriseMin) * 0.34));
    const maghribMin = sunsetMin + 3;
    const ishaMin = maghribMin + 78;
    const lastThirdMin = maghribMin + ((sunriseMin + 1440) - maghribMin) * 2 / 3;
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
        const dir = path.dirname(targetPath);
        if (dir && !fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const tmpFile = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tmpFile, JSON.stringify(snapshotObj, null, 2), 'utf8');
        fs.renameSync(tmpFile, targetPath);
        return true;
    } catch (e) {
        return false;
    }
}

function persistServerStateToDisk() {
    try {
        const blocksObj = {};
        blockListByUser.forEach((setVal, key) => { blocksObj[key] = Array.from(setVal); });
        const quotaObj = {};
        requesterQuotaMap.forEach((val, key) => { quotaObj[key] = val; });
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
    } catch (e) {}
}

function scheduleServerStateSave() {
    if (saveStateTimer) clearTimeout(saveStateTimer);
    saveStateTimer = setTimeout(persistServerStateToDisk, 350);
}

function loadServerStateFromDisk() {
    try {
        if (!fs.existsSync(STATE_FILE_PATH) && fs.existsSync(BACKUP_MIRROR_PATH)) {
            fs.copyFileSync(BACKUP_MIRROR_PATH, STATE_FILE_PATH);
        }
        if (fs.existsSync(STATE_FILE_PATH)) {
            const parsed = JSON.parse(fs.readFileSync(STATE_FILE_PATH, 'utf8') || '{}');
            if (typeof parsed.eventCursor === 'number' && parsed.eventCursor > 0) eventCursor = parsed.eventCursor;
            if (Array.isArray(parsed.syncEvents)) parsed.syncEvents.slice(-2000).forEach(ev => { if (ev) syncEvents.push(ev); });
            if (Array.isArray(parsed.issuedCodes)) parsed.issuedCodes.forEach(c => { const n = normIdServer(c); if (n) { issuedCodesSet.add(n); reservedCodesSet.add(n); } });
            if (Array.isArray(parsed.reservedCodes)) parsed.reservedCodes.forEach(c => { const n = normIdServer(c); if (n) { reservedCodesSet.add(n); issuedCodesSet.add(n); } });
            if (Array.isArray(parsed.privateCodes)) parsed.privateCodes.forEach(c => { const n = normIdServer(c); if (n) privateCodesSet.add(n); });
            if (parsed.adminAssignedCodes) Object.assign(adminAssignedCodes, parsed.adminAssignedCodes);
            if (parsed.silentSpecialBindings) Object.assign(silentSpecialBindings, parsed.silentSpecialBindings);
            if (parsed.inviteSessionsMap) Object.assign(inviteSessionsMap, parsed.inviteSessionsMap);
            if (parsed.requesterQuotas) Object.keys(parsed.requesterQuotas).forEach(k => requesterQuotaMap.set(k, parsed.requesterQuotas[k]));
            if (Array.isArray(parsed.codeAuditLog)) parsed.codeAuditLog.slice(-500).forEach(e => codeAuditLog.push(e));
            if (parsed.blocks) {
                Object.keys(parsed.blocks).forEach(ownerKey => {
                    if (Array.isArray(parsed.blocks[ownerKey])) {
                        blockListByUser.set(normIdServer(ownerKey), new Set(parsed.blocks[ownerKey].map(normIdServer).filter(Boolean)));
                    }
                });
            }
        }
    } catch (e) {}
    seedPrivateSpecialCodes();
}

loadServerStateFromDisk();
const periodicSaveInterval = setInterval(persistServerStateToDisk, 25 * 1000);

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
        return { allowed: false, reason: `تم بلوغ الحد النظامي المسموح (${maxQuota} أكواد لكل 24 ساعة).` };
    }
    recent.push(now);
    requesterQuotaMap.set(key, { timestamps: recent });
    scheduleServerStateSave();
    return { allowed: true, remaining: maxQuota - recent.length };
}

function generateControlled88CodeServer(requesterKey, isAdminAuth) {
    let candidate = '';
    for (let tries = 0; tries < 5000; tries++) {
        const strCandidate = '88' + String(crypto.randomInt(100000, 1000000));
        const normC = normIdServer(strCandidate);
        if (!issuedCodesSet.has(normC) && !reservedCodesSet.has(normC) && !privateCodesSet.has(normC)) {
            candidate = strCandidate;
            break;
        }
    }
    if (!candidate) throw new Error('EXHAUSTED_88_POOL');
    const normCandidate = normIdServer(candidate);
    issuedCodesSet.add(normCandidate);
    reservedCodesSet.add(normCandidate);
    codeAuditLog.unshift({
        at: new Date().toISOString(),
        requester: normIdServer(requesterKey || 'system'),
        code: candidate,
        role: isAdminAuth ? 'admin' : 'standard'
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
    return { ok: true, displayLabel: 'سند خاص', message: 'تم الحفظ والربط بصمت.' };
}

async function detectCountryDialCode(req) {
    const ip = getClientIp(req).replace(/^::ffff:/, '');
    const isPrivateOrLocal = !ip || ip === '127.0.0.1' || ip === '::1' || ip.startsWith('10.') || ip.startsWith('192.168.') || /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip);
    if (!isPrivateOrLocal) {
        try {
            const r = await fetchWithFastTimeout(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {}, 1500);
            if (r && r.ok) {
                const j = await r.json();
                if (j && j.country_calling_code) {
                    const dial = String(j.country_calling_code).trim();
                    return { ok: true, countryCode: j.country_code || '', countryName: j.country_name || '', dialCode: dial.startsWith('+') ? dial : `+${dial}` };
                }
            }
        } catch (e) {}
    }
    return { ok: true, countryCode: 'YE', countryName: 'Yemen', dialCode: '+967' };
}

async function fetchPrayerScheduleSmart(lat, lon, method = '4') {
    const safeLat = Number.isFinite(Number(lat)) ? Number(lat) : 12.7855;
    const safeLon = Number.isFinite(Number(lon)) ? Number(lon) : 45.0187;
    const fallbackTimings = computeLocalPrayerTimings(safeLat, safeLon, 3);
    const isFriday = new Date().getDay() === 5;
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
    return { ok: true, source: 'sanad-local-engine', isFriday, isRamadan: false, timings: fallbackTimings };
}

async function fetchWeatherAndMarineData(lat, lon) {
    const validLat = Number.isFinite(Number(lat)) ? Number(lat) : 12.5833;
    const validLon = Number.isFinite(Number(lon)) ? Number(lon) : 43.3333;
    let weather = null;
    let marine = null;
    if (typeof fetch === 'function') {
        const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(validLat)}&longitude=${encodeURIComponent(validLon)}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m`;
        const mUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${encodeURIComponent(validLat)}&longitude=${encodeURIComponent(validLon)}&current=wave_height,swell_wave_height,wind_wave_direction`;
        const [wRes, mRes] = await Promise.all([
            fetchWithFastTimeout(wUrl, {}, 2200).then(r => (r && r.ok ? r.json() : null)).catch(() => null),
            fetchWithFastTimeout(mUrl, {}, 2200).then(r => (r && r.ok ? r.json() : null)).catch(() => null)
        ]);
        weather = wRes && wRes.current ? wRes.current : null;
        marine = mRes && mRes.current ? mRes.current : null;
    }
    const hour = new Date().getHours();
    if (!weather) weather = { temperature_2m: hour >= 11 && hour <= 15 ? 31 : 27, relative_humidity_2m: 64, wind_speed_10m: 15 };
    if (!marine) marine = { wave_height: 0.9, tideStatus: hour % 12 < 6 ? 'اتجاه نحو المد' : 'اتجاه نحو الجزر' };
    return { ok: true, lat: validLat, lon: validLon, weather, marine, fetchedAt: new Date().toISOString() };
}

function buildNeutralAppGuidanceMessage({ code, joinUrl }) {
    const baseLines = [
        `رمز التحقق من منظومة سند: ${code}`,
        'يرجى فتح تطبيق المراسلة المتاح لديك أو البرنامج الذي يتوفر فيه رقمك/حسابك لاستلام الرسالة أو إرسال الرقم وإتمام التحقق خلال دقيقة كاملة.'
    ];
    if (joinUrl) baseLines.push(`رابط الانضمام عبر منظومة سند: ${joinUrl}`);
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
            const resp = await fetchWithFastTimeout(gatewayUrl, {
                method: 'POST',
                headers,
                body: JSON.stringify({ to: phone, protocol: 'sanad-direct', channel: chosenChannel, code, ttlSeconds: Math.floor(OTP_TTL_MS / 1000), message: messageBody })
            }, 2000);
            if (resp && resp.ok) deliveredViaGateway = true;
        } catch (e) {}
    }
    return { channel: chosenChannel, deliveredViaGateway, guidanceText: messageBody };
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
    return {
        ok: true,
        inviteToken,
        code: resolvedCode,
        joinUrl,
        shareText: buildNeutralAppGuidanceMessage({ code: resolvedCode, joinUrl }),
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
    return String(raw || '').trim().replace(/\s+/g, ' ').replace(/\s+([،.!?؛:])/g, '$1');
}

async function generateAiAssistantReply(promptText, mode) {
    const q = String(promptText || '').trim();
    if (mode === 'polish_en') {
        return (await callGeminiText('Improve English grammar and clarity concisely.', q)) || polishEnglishTextLocal(q);
    }
    if (mode === 'polish_ar') {
        return (await callGeminiText('حسّن الصياغة العربية لتكون واضحة وسليمة مع الحفاظ على المعنى.', q)) || polishArabicTextLocal(q);
    }
    const aiOut = await callGeminiText(`أنت مساعد ${SYSTEM_SCIENTIFIC_NAME} (سند AI). أجب بوضوح ودقة.`, q);
    if (aiOut) return aiOut;
    if (!q) return 'أهلاً بك في مساعد سند AI. اكتب سؤالك بالعربية أو الإنجليزية وسأجيبك فوراً.';
    return `بخصوص سؤالك («${q.slice(0, 120)}»): مساعد سند AI جاهز لمساعدتك في التلخيص والترجمة والتحسين والنسخ الاحتياطية وإذاعة سند.`;
}

async function summarizeConversationSmart(messagesList, peerLabel) {
    const cleanMsgs = (Array.isArray(messagesList) ? messagesList : []).filter(m => m && !m.deleted && (m.text || m.fileName || m.kind === 'audio')).slice(-40);
    if (!cleanMsgs.length) return 'لا توجد رسائل كافية في هذه المحادثة لتوليد ملخص ذكي.';
    const transcript = cleanMsgs.map(m => `${m.from === 'me' ? 'أنا' : (m.senderName || peerLabel || 'الطرف الآخر')}: ${m.text || '[مرفق]'}`).join('\n');
    const aiSummary = await callGeminiText('لخّص المحادثة التالية بإيجاز واضح بالعربية.', transcript);
    if (aiSummary) return aiSummary;
    return `ملخص المحادثة مع «${peerLabel || 'الطرف الآخر'}» (${cleanMsgs.length} رسالة).`;
}

async function generateSmartRepliesSmart(lastIncomingText, contextText) {
    const src = String(lastIncomingText || contextText || '').trim();
    if (!src) return ['أهلاً بك، كيف يمكنني مساعدتك؟', 'تم الاستلام، سأتابع وأوافيك بالتفاصيل.', 'تمام، يرجى تأكيد التفاصيل.'];
    const aiOut = await callGeminiText('اقترح 3 ردود قصيرة ومناسبة في أسطر مستقلة بدون ترقيم.', src);
    if (aiOut) {
        const lines = aiOut.split(/\r?\n/).map(l => l.replace(/^[\-\*\d\.\)\s]+/, '').trim()).filter(Boolean).slice(0, 3);
        if (lines.length >= 2) return lines;
    }
    return ['شكراً لك، تم الاستلام.', 'نواصل التنسيق على هذا الأساس.', 'حسناً، سأراجع وأبلغك قريباً.'];
}

async function translateTextSmart(text, targetLang) {
    const src = String(text || '').trim();
    if (!src) return '';
    const target = targetLang === 'en' ? 'English' : 'Arabic';
    const aiOut = await callGeminiText(`Translate the text into ${target} only.`, src);
    if (aiOut) return aiOut;
    try {
        const pair = targetLang === 'en' ? 'ar|en' : 'en|ar';
        const r = await fetchWithFastTimeout(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(src.slice(0, 480))}&langpair=${encodeURIComponent(pair)}`, {}, 2200);
        if (r && r.ok) {
            const j = await r.json();
            const tr = j && j.responseData && j.responseData.translatedText;
            if (tr && !/MYMEMORY WARNING/i.test(tr)) return String(tr).trim();
        }
    } catch (e) {}
    return targetLang === 'en' ? polishEnglishTextLocal(src) : polishArabicTextLocal(src);
}

function recordSyncEvent(payload) {
    eventCursor += 1;
    const item = Object.assign({}, payload, {
        cursor: eventCursor,
        eventId: payload.eventId || ('srv-' + eventCursor + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7))
    });
    syncEvents.push(item);
    if (syncEvents.length > 2000) syncEvents.splice(0, syncEvents.length - 2000);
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
    lastSeenMap.forEach((ts, id) => { if (now - ts <= ONLINE_GRACE_MS) ids.add(id); });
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
    wss.clients.forEach(client => { if (client.readyState === 1) { try { client.send(packet); } catch (e) {} } });
}

function setUserBlockSetServer(ownerId, blockedList) {
    const ownerNorm = normIdServer(ownerId);
    if (!ownerNorm) return;
    blockListByUser.set(ownerNorm, new Set((Array.isArray(blockedList) ? blockedList : []).map(normIdServer).filter(Boolean)));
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
    sockets.forEach(client => { if (client.readyState === 1) { try { client.send(encoded); } catch (e) {} } });
}

function processIncomingPacket(payload, senderWs) {
    if (!payload || typeof payload !== 'object' || !payload.type) return;
    if (payload.from) touchPresenceIds([payload.from]);

    if (payload.type === 'register_ids') {
        const ids = Array.isArray(payload.ids) ? payload.ids.slice() : [];
        if (payload.activeId) ids.unshift(payload.activeId);
        const cleanSet = new Set(ids.map(normIdServer).filter(Boolean));
        cleanSet.forEach(id => { if (id.startsWith('88')) { reservedCodesSet.add(id); issuedCodesSet.add(id); } });
        touchPresenceIds(Array.from(cleanSet));
        if (senderWs) {
            if (!senderWs._sanadIds) senderWs._sanadIds = new Set();
            senderWs._sanadIds.forEach(oldId => {
                if (!cleanSet.has(oldId)) {
                    const s = presenceMap.get(oldId);
                    if (s) { s.delete(senderWs); if (s.size === 0) presenceMap.delete(oldId); }
                }
            });
            cleanSet.forEach(id => {
                if (!presenceMap.has(id)) presenceMap.set(id, new Set());
                presenceMap.get(id).add(senderWs);
            });
            senderWs._sanadIds = cleanSet;
        }
        if (Array.isArray(payload.blockedIds)) cleanSet.forEach(id => setUserBlockSetServer(id, payload.blockedIds));
        broadcastOnlineUsersWs();
        return;
    }

    if (payload.type === 'sync_blocklist') {
        const ownerIds = Array.isArray(payload.ownerIds) && payload.ownerIds.length ? payload.ownerIds : [payload.from];
        ownerIds.forEach(oid => setUserBlockSetServer(oid, payload.blockedIds));
        return;
    }

    if (payload.from && payload.to && isBlockedServer(payload.from, payload.to)) return;

    const storedEvent = recordSyncEvent(payload);
    if (payload.to) {
        deliverToPeerWs(payload.to, storedEvent);
    } else if (payload.broadcast && wss) {
        const encoded = JSON.stringify(storedEvent);
        wss.clients.forEach(client => { if (client !== senderWs && client.readyState === 1) { try { client.send(encoded); } catch (e) {} } });
    }
}

const manifestPayload = JSON.stringify({
    name: `Sanad AI v${APP_VERSION} - ${SYSTEM_SCIENTIFIC_NAME}`,
    short_name: 'سند AI',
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
  event.waitUntil(caches.open(CACHE_NAME).then(c => c.addAll(APP_SHELL)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('message', event => {
  if (event && event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.pathname.startsWith('/api/') || url.pathname === '/health' || url.pathname === '/healthz') return;
  if (req.headers.get('range') || /\\.(mp3|m4a|mp4)$/i.test(url.pathname)) return;
  if (req.mode === 'navigate' || APP_SHELL.indexOf(url.pathname) !== -1) {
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
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <meta name="theme-color" content="#134e5e">
    <title>سند AI v${APP_VERSION} - ${SYSTEM_SCIENTIFIC_NAME}</title>
    <link id="sanad-favicon" rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
    <link rel="manifest" href="/manifest.json">
    <script src="https://cdn.tailwindcss.com"></script>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
    <style>
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Cairo:wght@600;700;800&display=swap');
        :root { --sanad-chat-font: 15px; }
        body {
            font-family: 'IBM Plex Sans Arabic', 'Cairo', sans-serif;
            background: linear-gradient(180deg, #15222b 0%, #111b22 65%, #0e161c 100%);
            color: #e6eff2;
            line-height: 1.65;
        }
        button, a { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #285766; border-radius: 9999px; }
        .sanad-pane { display: none; width: 100%; height: 100%; overflow-y: auto; }
        .sanad-pane.sanad-pane-active { display: flex; flex-direction: column; }
        .calm-sage-dot { background-color: #52c7a8; box-shadow: 0 0 5px rgba(82, 199, 168, 0.24); }
        .calm-sage-text { color: #7ad7be; }
        #sanad-groups-market-bar {
            background: linear-gradient(135deg, rgba(16, 36, 46, 0.96), rgba(13, 27, 35, 0.96));
            border: 1px solid rgba(82, 199, 168, 0.32);
        }
        .sanad-market-track { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
        .sanad-market-track::-webkit-scrollbar { display: none; }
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
        var SPECIAL_PRIVATE_START = ${SPECIAL_PRIVATE_START};
        var SPECIAL_PRIVATE_END = ${SPECIAL_PRIVATE_END};
        var sanadUiLang = 'ar';
        var activePane = 'chats';
        window.__sanadCurrentTab = 'chats';

        var SANAD_TAB_LABELS = {
            chats: 'الدردشة',
            groups: 'المجموعات',
            accounts: 'الحسابات',
            contacts: 'الجهات',
            calls: 'المكالمات',
            ai: 'الذكاء'
        };

        var SANAD_I18N = {
            ar: {
                dir: 'rtl', lang: 'ar',
                tabs: { chats: 'الدردشة', groups: 'المجموعات', accounts: 'الحسابات', contacts: 'الجهات', calls: 'المكالمات', ai: 'الذكاء' },
                wsOnline: 'منظومة سند نشطة • شبكة عالمية',
                wsReconnecting: 'إعادة ربط الجلسة بالخادم...',
                notifBtn: 'إشعار', notifActive: 'نشطة',
                peerPlaceholder: 'اكتب الاسم أو الكود أو الرقم أو ابحث في الرسائل...',
                msgPlaceholder: 'اكتب رسالتك (عربي / English) أو سجّل صوتك...',
                groupsTitle: 'مجموعات التواصل', groupsBadgeSuffix: 'مجموعة', createGroupBtn: '+ إنشاء مجموعة',
                groupNamePh: 'اسم المجموعة', groupMembersPh: 'أعضاء إضافيون (أرقام أو أكواد 88... مفصولة بفاصلة)',
                tickerTitle: 'شريط البورصة العالمية (قراءة فقط)', tickerBadge: 'أسواق عالمية',
                tickerNote: 'قراءة مرجعية محدثة • النفط، الذهب، القمح، اليوريا، البلاستيك'
            },
            en: {
                dir: 'ltr', lang: 'en',
                tabs: { chats: 'Chats', groups: 'Groups', accounts: 'Accounts', contacts: 'Contacts', calls: 'Calls', ai: 'AI & Tools' },
                wsOnline: 'Sanad System Active • Global Mesh',
                wsReconnecting: 'Reconnecting session to server...',
                notifBtn: 'Notify', notifActive: 'Active',
                peerPlaceholder: 'Enter name, code, number, or search messages...',
                msgPlaceholder: 'Type your message (Arabic / English) or record voice...',
                groupsTitle: 'Communication Groups', groupsBadgeSuffix: 'Groups', createGroupBtn: '+ Create Group',
                groupNamePh: 'Group name', groupMembersPh: 'Additional members (numbers or 88 codes, comma separated)',
                tickerTitle: 'Global Markets Ticker (Read-Only)', tickerBadge: 'Global Markets',
                tickerNote: 'Reference read-only feed • Oil, Gold, Wheat, Urea, Plastics'
            }
        };

        function toWesternDigits(str) {
            return String(str === undefined || str === null ? '' : str)
                .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632))
                .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776));
        }
        function normalizeDigitsInInput(el) {
            if (!el || typeof el.value !== 'string') return;
            const c = toWesternDigits(el.value);
            if (c !== el.value) el.value = c;
        }
        function isSpecialPrivateRangeClient(val) {
            const raw = toWesternDigits(String(val || '')).trim().toLowerCase();
            if (!raw) return false;
            if (raw === 'خاص' || raw === 'سند خاص' || raw === 'إدارة سند - خاص' || raw === 'private') return true;
            const digits = raw.replace(/\D/g, '');
            if (!digits) return false;
            const n = Number(digits);
            return Number.isSafeInteger(n) && n >= SPECIAL_PRIVATE_START && n <= SPECIAL_PRIVATE_END;
        }
        function formatCodeForDisplay(val) {
            const clean = toWesternDigits(String(val || '')).trim();
            if (!clean) return '';
            return isSpecialPrivateRangeClient(clean) ? 'سند خاص' : clean;
        }
        function formatIdentityBadge(val) {
            const clean = toWesternDigits(String(val || '')).trim();
            if (!clean) return '';
            return isSpecialPrivateRangeClient(clean) ? 'سند خاص • بلا مفتاح دولة' : clean;
        }
        function escapeHtml(str) {
            return String(str === undefined || str === null ? '' : str)
                .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        }
        function escapeJsSingle(str) {
            return String(str === undefined || str === null ? '' : str)
                .replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r/g, ' ').replace(/\n/g, ' ');
        }

        function applySanadPaneDisplay(tabName) {
            const target = SANAD_TAB_LABELS[tabName] ? tabName : 'chats';
            activePane = target;
            window.__sanadCurrentTab = target;
            const ids = ['chats', 'groups', 'accounts', 'contacts', 'calls', 'ai'];
            for (let i = 0; i < ids.length; i++) {
                const k = ids[i];
                const pane = document.getElementById('pane-' + k);
                const btn = document.getElementById('btn-' + k);
                const isTarget = (k === target);
                if (pane) {
                    pane.classList.toggle('hidden', !isTarget);
                    pane.classList.toggle('sanad-pane-active', isTarget);
                    pane.style.display = isTarget ? 'flex' : 'none';
                }
                if (btn) {
                    btn.className = isTarget
                        ? 'relative flex flex-col items-center gap-0.5 text-[#7ad7be] font-bold text-[11px] px-1.5 py-1 whitespace-nowrap shrink-0 cursor-pointer'
                        : 'relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1.5 py-1 whitespace-nowrap shrink-0 cursor-pointer';
                }
            }
            const badge = document.getElementById('current-tab-badge');
            if (badge) badge.textContent = SANAD_TAB_LABELS[target];
        }

        function setPane(p) {
            const target = SANAD_TAB_LABELS[p] ? p : 'chats';
            applySanadPaneDisplay(target);
            try {
                if (location.hash !== '#tab-' + target) history.replaceState(null, '', '#tab-' + target);
            } catch (e) {}
            if (target === 'chats' && typeof markCurrentThreadRead === 'function') markCurrentThreadRead();
            if (target === 'accounts' && typeof renderAccts === 'function') renderAccts();
            if (target === 'contacts' && typeof renderPresence === 'function') { renderPresence(); renderBlockedList(); }
            if (target === 'groups' && typeof renderGroupsList === 'function') {
                renderGroupsList();
                if (typeof refreshGroupsMarketTicker === 'function') refreshGroupsMarketTicker();
            }
            if (target === 'calls' && typeof onCallDialInput === 'function') onCallDialInput();
            if (target === 'ai') {
                if (typeof refreshUpdateStatusInAi === 'function') refreshUpdateStatusInAi();
                if (typeof renderBackupHistoryList === 'function') renderBackupHistoryList();
                if (typeof loadRealPrayerSchedule === 'function') loadRealPrayerSchedule();
                if (typeof refreshWeatherAndMarine === 'function') refreshWeatherAndMarine();
            }
        }

        function applyLanguagePhrases(toEn) {
            const dict = toEn ? SANAD_I18N.en : SANAD_I18N.ar;
            const gTitle = document.getElementById('groups-section-title');
            if (gTitle) gTitle.textContent = dict.groupsTitle;
            const gBtn = document.getElementById('btn-create-group');
            if (gBtn) gBtn.textContent = dict.createGroupBtn;
            const gName = document.getElementById('g-name');
            if (gName) gName.placeholder = dict.groupNamePh;
            const gMem = document.getElementById('g-members');
            if (gMem) gMem.placeholder = dict.groupMembersPh;
            const tTitle = document.getElementById('groups-ticker-title');
            if (tTitle) tTitle.textContent = dict.tickerTitle;
            const tBadge = document.getElementById('groups-ticker-badge');
            if (tBadge) tBadge.textContent = dict.tickerBadge;
            const tNote = document.getElementById('groups-ticker-note');
            if (tNote) tNote.textContent = dict.tickerNote;
        }

        function toggleSanadLanguage() {
            sanadUiLang = (sanadUiLang === 'ar') ? 'en' : 'ar';
            const dict = SANAD_I18N[sanadUiLang] || SANAD_I18N.ar;
            document.documentElement.setAttribute('lang', dict.lang);
            document.documentElement.setAttribute('dir', dict.dir);
            try { localStorage.setItem('sanad1353_lang', sanadUiLang); } catch (e) {}
            Object.keys(dict.tabs).forEach(k => {
                SANAD_TAB_LABELS[k] = dict.tabs[k];
                const btn = document.getElementById('btn-' + k);
                if (btn) {
                    const spans = btn.getElementsByTagName('span');
                    const labelSpan = spans[spans.length - 1];
                    if (labelSpan) labelSpan.textContent = dict.tabs[k];
                }
            });
            const langBtn = document.getElementById('lang-toggle-btn');
            if (langBtn) langBtn.textContent = sanadUiLang === 'ar' ? 'EN' : 'عربي';
            const peerInp = document.getElementById('peer-input');
            if (peerInp) peerInp.placeholder = dict.peerPlaceholder;
            const msgInp = document.getElementById('msg-box-input');
            if (msgInp) msgInp.placeholder = dict.msgPlaceholder;
            const tabBadge = document.getElementById('current-tab-badge');
            if (tabBadge) tabBadge.textContent = SANAD_TAB_LABELS[activePane] || dict.tabs.chats;
            applyLanguagePhrases(sanadUiLang === 'en');
            if (typeof renderGroupsMarketTicker === 'function' && window.__sanadLatestMarketItems) {
                renderGroupsMarketTicker(window.__sanadLatestMarketItems);
            }
            if (typeof syncNotificationBadge === 'function') syncNotificationBadge();
            if (typeof renderMsgs === 'function') renderMsgs();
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
            <button type="button" onclick="openIdentityQrModal()" class="relative w-9 h-9 rounded-2xl bg-[#1e2f3a] border border-[#52c7a8]/35 flex items-center justify-center shrink-0 shadow overflow-hidden">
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
                    <button type="button" onclick="reconnectNow()" title="تحديث الربط" class="text-[#b6cad4] hover:text-white px-0.5 shrink-0"><i class="fa-solid fa-rotate-right text-[10px]"></i></button>
                    <span class="text-[#455e6e] shrink-0">•</span>
                    <button type="button" onclick="openIdentityQrModal()" class="font-mono font-semibold text-[#8fd8c7] hover:underline truncate" id="active-acct-label"></button>
                </div>
            </div>
        </div>
        <div class="flex items-center gap-1 shrink-0">
            <button type="button" onclick="shareSanadWithIconAndLink()" class="px-2 h-8 rounded-xl bg-[#1a3833] hover:bg-[#214741] border border-[#2c5c53] text-[#7ad7be] flex items-center gap-1 text-[11px] font-semibold">
                <img src="/icon-192.png" alt="" class="w-4 h-4 rounded-sm object-cover shrink-0"><i class="fa-solid fa-share-nodes text-[10px]"></i>
            </button>
            <button type="button" id="lang-toggle-btn" onclick="toggleSanadLanguage()" class="px-2 h-8 rounded-xl bg-[#1c3440] hover:bg-[#244352] border border-[#2d5363] text-[#8fd8c7] flex items-center justify-center text-[11px] font-mono font-bold">EN</button>
            <button type="button" onclick="requestSystemNotifications()" class="px-2 h-8 rounded-xl bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#e0bd78] flex items-center gap-1 text-[11px] font-semibold">
                <i class="fa-solid fa-bell text-[11px]"></i><span id="notif-status-txt">إشعار</span>
            </button>
            <button type="button" onclick="launchCall('audio')" class="w-8 h-8 rounded-xl bg-[#1b3a3a] hover:bg-[#224949] border border-[#2d5e5d] text-[#8fd8c7] flex items-center justify-center"><i class="fa-solid fa-phone text-[11px]"></i></button>
            <button type="button" onclick="launchCall('video')" class="w-8 h-8 rounded-xl bg-[#1b3545] hover:bg-[#224357] border border-[#2d536b] text-[#8ec5e6] flex items-center justify-center"><i class="fa-solid fa-video text-[11px]"></i></button>
        </div>
    </header>

    <div id="copy-toast-banner" class="hidden fixed top-14 left-1/2 -translate-x-1/2 bg-[#1a3c47]/95 border border-[#52c7a8]/45 text-[#eef6f8] px-4 py-1.5 rounded-full shadow-xl z-50 text-xs font-semibold max-w-[92vw] truncate">تم التنفيذ بنجاح</div>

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
                <h3 class="font-bold text-[#e698a0]">حذف نهائي للرسالة</h3>
                <button type="button" onclick="closeDeleteMsgModal()" class="text-[#9eb3be] hover:text-white"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <div class="space-y-2">
                <button type="button" onclick="confirmDeleteMessage('self')" class="w-full bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-white py-2.5 px-3 rounded-xl font-semibold text-right">حذف نهائي لي فقط</button>
                <button type="button" onclick="confirmDeleteMessage('everyone')" class="w-full bg-[#7c353e] hover:bg-[#8e3d47] border border-[#9e4752] text-white py-2.5 px-3 rounded-xl font-semibold text-right">حذف نهائي للجميع</button>
                <button type="button" onclick="closeDeleteMsgModal()" class="w-full text-[#9eb3be] py-1.5 rounded-xl font-medium">إلغاء</button>
            </div>
        </div>
    </div>

    <div id="identity-qr-modal" onclick="if(event.target===this)closeIdentityQrModal()" class="hidden fixed inset-0 bg-[#0d151b]/88 z-50 flex items-center justify-center p-3.5 overflow-y-auto">
        <div class="bg-[#17242d] border border-[#2d5363] rounded-3xl w-full max-w-md p-4 space-y-3 shadow-2xl my-auto">
            <div class="flex items-center justify-between border-b border-[#253845] pb-2.5">
                <h3 class="text-sm font-bold text-[#8fd8c7]">${SYSTEM_SCIENTIFIC_NAME}</h3>
                <button type="button" onclick="closeIdentityQrModal()" class="text-[#9eb3be] hover:text-white text-sm"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <img src="/icon-512.png" alt="شعار سند AI" class="w-24 h-24 rounded-2xl mx-auto border border-[#52c7a8]/30 shadow-lg">
            <div class="bg-[#121d24] border border-[#253845] rounded-2xl p-3 flex flex-col items-center gap-2">
                <div class="text-[11px] text-[#9eb3be]">معرّف الجلسة النشط</div>
                <div id="qr-modal-acct-id" class="font-mono text-base font-bold text-[#8fd8c7]"></div>
                <div class="flex flex-wrap justify-center gap-1.5 text-xs">
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3 py-1.5 rounded-xl font-semibold">مشاركة الرابط والأيقونة</button>
                    <button type="button" onclick="copyStringToClipboard(formatCodeForDisplay(activeAcct), 'تم نسخ المعرّف')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3 py-1.5 rounded-xl font-semibold">نسخ المعرّف</button>
                    <button type="button" onclick="saveContactToDeviceVcf(activeAcct, resolveContactName(activeAcct), true)" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-3 py-1.5 rounded-xl font-semibold">حفظ في الجوال (.vcf)</button>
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
            <button type="button" id="accept-btn" onclick="answerCall()" class="hidden bg-[#237a69] hover:bg-[#2a8f7b] text-white px-4 py-3 rounded-2xl font-semibold text-xs animate-bounce">رد الآن</button>
            <button type="button" id="mute-btn" onclick="toggleMuteTrack()" class="w-11 h-11 rounded-2xl bg-[#1e2f3a] border border-[#2d4352] text-white flex items-center justify-center"><i id="mute-icon" class="fa-solid fa-microphone"></i></button>
            <button type="button" onclick="endActiveCall()" class="bg-[#8b3a44] hover:bg-[#9e434e] text-white px-4 py-3 rounded-2xl font-semibold text-xs">إنهاء</button>
        </div>
    </div>

    <main class="flex-1 flex flex-col overflow-hidden">
        <section id="pane-chats" class="sanad-pane sanad-pane-active flex-1 flex-col h-full overflow-hidden">
            <div class="p-2 bg-[#17242d]/90 border-b border-[#253845] space-y-1.5 shrink-0">
                <div class="flex gap-1.5">
                    <input type="text" id="peer-input" oninput="normalizeDigitsInInput(this); onTopPeerSearchInput();" onkeydown="if(event.key==='Enter'){event.preventDefault();openPeerByInput();}" placeholder="اكتب الاسم أو الكود أو الرقم أو ابحث في الرسائل..." class="flex-1 min-w-0 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-1.5 text-sm text-white placeholder-[#8fa6b3] focus:outline-none focus:border-[#4fa69b]">
                    <button type="button" onclick="openPeerByInput()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0">فتح</button>
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0">
                        <img src="/icon-192.png" alt="" class="w-4 h-4 rounded-sm object-cover"><i class="fa-solid fa-share-nodes text-[11px]"></i>
                    </button>
                    <button type="button" onclick="saveCurrentPeerToPhoneContacts()" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-2.5 py-1.5 rounded-xl text-xs font-semibold shrink-0"><i class="fa-solid fa-address-card"></i></button>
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
                    <button type="button" onclick="summarizeCurrentThreadAi()" class="text-[#8fd8c7] hover:text-white font-semibold flex items-center gap-1"><i class="fa-solid fa-wand-magic-sparkles text-[10px]"></i><span>تلخيص</span></button>
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="text-[#7ad7be] hover:text-white font-semibold flex items-center gap-1"><img src="/icon-192.png" alt="" class="w-3.5 h-3.5 rounded-sm object-cover"><span>مشاركة</span></button>
                    <button type="button" onclick="launchCall('audio')" class="text-[#7ad7be] hover:text-white"><i class="fa-solid fa-phone"></i></button>
                    <button type="button" onclick="launchCall('video')" class="text-[#8ec5e6] hover:text-white"><i class="fa-solid fa-video"></i></button>
                    <button type="button" id="chat-block-btn" onclick="toggleBlockCurrentPeer()" class="text-[#e0bd78] hover:text-[#ebd096] font-medium">حظر</button>
                    <button type="button" onclick="clearThreadMsgs()" class="text-[#e698a0] hover:text-[#f0b3b9] font-medium">مسح</button>
                </div>
            </div>

            <div id="smart-replies-bar" class="hidden px-3 py-1.5 bg-[#132028] border-b border-[#253845] flex items-center gap-1.5 overflow-x-auto text-[11px] shrink-0">
                <span class="text-[#8fd8c7] font-bold shrink-0">ردود ذكية:</span>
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
                    <button type="button" onclick="cancelVoiceRecording()" class="bg-[#1e2f3a] text-[#c7d8e0] px-2.5 py-1 rounded-lg font-semibold">إلغاء</button>
                    <button type="button" onclick="finishVoiceRecordingAndSend()" class="bg-[#237a69] text-white px-3 py-1 rounded-lg font-semibold">إرسال</button>
                </div>
            </div>

            <div class="p-2.5 bg-[#17242d] border-t border-[#253845] flex items-end gap-1.5 shrink-0">
                <input type="file" id="attach-file" class="hidden" onchange="onFilePicked(event)">
                <button type="button" onclick="document.getElementById('attach-file').click()" class="text-[#b6cad4] hover:text-white p-2 rounded-xl hover:bg-[#1e2f3a] shrink-0"><i class="fa-solid fa-paperclip text-base"></i></button>
                <button type="button" id="mic-rec-btn" onclick="toggleVoiceRecording()" class="text-[#8fd8c7] hover:text-white bg-[#1b3a3a] border border-[#2d5e5d] p-2 rounded-xl shrink-0"><i class="fa-solid fa-microphone text-base"></i></button>
                <button type="button" onclick="shareSanadWithIconAndLink()" class="text-[#7ad7be] hover:text-white bg-[#1a3833] border border-[#2c5c53] p-2 rounded-xl shrink-0 flex items-center gap-1">
                    <img src="/icon-192.png" alt="" class="w-4 h-4 rounded-sm object-cover"><i class="fa-solid fa-share-nodes text-xs"></i>
                </button>
                <button type="button" onclick="polishComposerEnglish()" class="text-[#7ad7be] hover:text-white bg-[#1a3833] border border-[#2c5c53] px-2 py-2 rounded-xl text-[11px] font-mono font-bold shrink-0">EN+</button>
                <button type="button" onclick="requestSmartRepliesForThread()" class="text-[#8fd8c7] hover:text-white bg-[#1c3440] border border-[#2d5363] px-2 py-2 rounded-xl text-[11px] font-bold shrink-0"><i class="fa-solid fa-wand-magic-sparkles"></i></button>
                <textarea id="msg-box-input" rows="1" oninput="autoResizeComposer(this)" onkeydown="if(event.key==='Enter' && !event.shiftKey){event.preventDefault();sendTextMsg();}" placeholder="اكتب رسالتك (عربي / English) أو سجّل صوتك..." class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-white placeholder-[#8fa6b3] focus:outline-none focus:border-[#4fa69b] resize-none max-h-28 overflow-y-auto custom-scrollbar"></textarea>
                <button type="button" onclick="sendTextMsg()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow shrink-0"><i class="fa-solid fa-paper-plane"></i></button>
            </div>
        </section>

        <section id="pane-groups" class="sanad-pane hidden flex-1 flex-col p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div id="sanad-groups-market-bar" class="p-3 rounded-2xl space-y-2 shrink-0">
                <div class="flex items-center justify-between gap-2 text-xs">
                    <span id="groups-ticker-title" class="font-bold text-[#7ad7be]">شريط البورصة العالمية (قراءة فقط)</span>
                    <div class="flex items-center gap-1.5">
                        <span id="groups-ticker-badge" class="text-[10px] font-mono bg-[#1a3833] text-[#8fd8c7] border border-[#2c5c53] px-2 py-0.5 rounded-full">أسواق عالمية</span>
                        <button type="button" onclick="refreshGroupsMarketTicker(true)" class="text-[#8fd8c7] hover:text-white px-1.5 py-0.5 rounded-lg bg-[#17242d] border border-[#253845] text-[10px]"><i class="fa-solid fa-rotate-right"></i></button>
                    </div>
                </div>
                <div id="groups-market-chips" class="sanad-market-track text-xs"></div>
                <div id="groups-ticker-note" class="text-[10px] text-[#9eb3be]">قراءة مرجعية محدثة • النفط، الذهب، القمح، اليوريا، البلاستيك</div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3">
                <div class="flex items-center justify-between">
                    <h2 id="groups-section-title" class="text-sm font-bold text-[#8fd8c7]">مجموعات التواصل</h2>
                    <span id="groups-count-badge" class="text-[11px] font-mono text-[#c7d8e0] bg-[#1e2f3a] border border-[#2d4352] px-2.5 py-0.5 rounded-full">0 مجموعة</span>
                </div>
                <input type="text" id="g-name" placeholder="اسم المجموعة" class="w-full bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                <input type="text" id="g-members" oninput="normalizeDigitsInInput(this)" placeholder="أعضاء إضافيون (أرقام أو أكواد 88... مفصولة بفاصلة)" class="w-full bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                <button type="button" id="btn-create-group" onclick="createSanadGroup()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2 rounded-xl text-xs font-semibold">+ إنشاء مجموعة</button>
            </div>
            <div id="groups-list" class="space-y-2"></div>
        </section>

        <section id="pane-accounts" class="sanad-pane hidden flex-1 flex-col p-4 overflow-y-auto custom-scrollbar space-y-4">
            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <h2 class="text-sm font-bold text-[#8fd8c7]">إدارة الحسابات وأكواد 88 المميزة</h2>
                    <span id="accounts-count-badge" class="text-[11px] font-mono text-[#c7d8e0] bg-[#1e2f3a] border border-[#2d4352] px-2.5 py-0.5 rounded-full">1 حساب</span>
                </div>
                <div class="flex flex-wrap gap-2">
                    <button type="button" id="btn-gen-88" onclick="generate88DigitCode()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2 rounded-xl text-xs font-semibold">+ توليد كود 88 (8 أرقام)</button>
                    <button type="button" onclick="quickAutoCallCode()" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-3.5 py-2 rounded-xl text-xs font-semibold">اتصال بكود آلي سريع</button>
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3.5 py-2 rounded-xl text-xs font-semibold">مشاركة الرابط والأيقونة</button>
                </div>

                <div class="bg-[#121d24] border border-[#253845] rounded-2xl p-3 space-y-2 text-xs">
                    <div class="font-bold text-[#8fd8c7]">إرسال رابط الانضمام وكود أوتوماتيكي</div>
                    <input type="text" id="invite-target-phone" oninput="normalizeDigitsInInput(this)" placeholder="رقم المستلم أو المعرّف" class="w-full bg-[#17242d] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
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
                    <h3 class="text-sm font-bold text-[#7ad7be]">تفعيل رقم الجوال عبر نظام سند الآلي</h3>
                    <span class="text-[10px] bg-[#1a3833] text-[#8fd8c7] border border-[#2c5c53] px-2 py-0.5 rounded-full">صلاحية ${otpTtlSeconds} ثانية</span>
                </div>
                <div class="grid grid-cols-3 gap-2">
                    <input type="text" id="intl-cc-input" oninput="normalizeDigitsInInput(this)" value="+967" class="bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 font-mono text-white text-center">
                    <input type="text" id="intl-phone-input" oninput="normalizeDigitsInInput(this)" placeholder="رقم الجوال" class="col-span-2 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 font-mono text-white">
                </div>
                <select id="otp-channel-select" class="w-full bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                    <option value="sms">رسالة SMS مباشرة من نظام سند</option>
                    <option value="server_call">اتصال آلي من سيرفر سند بالكود</option>
                    <option value="messenger_app">عبر تطبيق المراسلة أو البرنامج المتوفر فيه الرقم</option>
                </select>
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
                <button type="button" onclick="toggleHiddenAdminSpecialPanel()" class="text-[11px] text-[#8fa6b3] hover:text-[#7ad7be] bg-[#142028] border border-[#253845] px-3.5 py-1.5 rounded-xl">إدارة سند - خاص</button>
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

        <section id="pane-contacts" class="sanad-pane hidden flex-1 flex-col p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div class="bg-[#17242d] border border-[#253845] p-3.5 rounded-2xl space-y-2.5">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <h2 class="text-sm font-bold text-[#8fd8c7]">الجهات والأسماء المحفوظة</h2>
                    <div class="flex gap-1.5 flex-wrap">
                        <button type="button" onclick="importFromDeviceContactsPicker()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">جلب من الجوال</button>
                        <button type="button" onclick="exportAllContactsVcf(true)" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">حفظ الكل (.vcf)</button>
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
                    <h3 class="text-xs font-bold text-[#e698a0]">قائمة المحظورين</h3>
                    <span id="blocked-count-badge" class="text-[10px] font-mono text-[#e698a0] bg-[#361d22] border border-[#5c2c34] px-2 py-0.5 rounded-full">0 محظور</span>
                </div>
                <div id="blocked-list" class="space-y-1.5"></div>
            </div>
        </section>

        <section id="pane-calls" class="sanad-pane hidden flex-1 flex-col p-4 overflow-y-auto custom-scrollbar space-y-4">
            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3 text-center">
                <h2 class="text-base font-bold text-white">المكالمات الصوتية والمرئية</h2>
                <p class="text-xs text-[#8fd8c7]">${SYSTEM_SCIENTIFIC_NAME}</p>
                <input type="text" id="call-input" oninput="normalizeDigitsInInput(this); onCallDialInput();" onkeydown="if(event.key==='Enter'){event.preventDefault();startDialedCall('audio');}" placeholder="اكتب الكود أو الرقم أو الاسم..." class="w-full max-w-md mx-auto bg-[#121d24] border border-[#2b404e] rounded-xl px-3.5 py-2.5 text-xs text-center font-mono text-white">
                <div id="call-resolved-preview" class="text-[11px] text-[#8fd8c7] font-semibold min-h-[18px]"></div>
                <div class="flex gap-3 justify-center pt-1 flex-wrap">
                    <button type="button" onclick="startDialedCall('audio')" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-5 py-2.5 rounded-xl text-xs font-semibold">مكالمة صوتية</button>
                    <button type="button" onclick="startDialedCall('video')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-5 py-2.5 rounded-xl text-xs font-semibold">مكالمة فيديو</button>
                </div>
            </div>
        </section>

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
                        <button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#237a69] text-white px-3 py-1 rounded-lg text-[11px] font-semibold">مشاركة الرابط مع الأيقونة</button>
                        <button type="button" onclick="summarizeCurrentThreadAi()" class="bg-[#1d5b69] text-white px-3 py-1 rounded-lg text-[11px] font-semibold">تلخيص الدردشة</button>
                    </div>
                </div>
            </div>

            <div class="bg-[#17242d] border border-[#2d5363] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-bold text-[#8fd8c7]">تحديثات النظام</h2>
                    <span id="update-ver-badge" class="text-[10px] font-mono bg-[#121d24] text-[#8fd8c7] border border-[#2d5363] px-2.5 py-0.5 rounded-full">v${APP_VERSION}</span>
                </div>
                <p id="update-status-text" class="text-[11px] text-[#c7d8e0]">النسخة المثبتة حالياً: v${APP_VERSION}</p>
                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="checkForSystemUpdate(true)" class="bg-[#1e2f3a] border border-[#2d4352] text-[#8fd8c7] px-3 py-2 rounded-xl font-semibold">فحص التحديث</button>
                    <button type="button" onclick="applySystemUpdateNow()" class="bg-[#1d5b69] text-white px-4 py-2 rounded-xl font-semibold">تحديث النظام الآن</button>
                </div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#e0bd78]">إذاعة سند AI • بث ذكي فوري</h2>
                    <span id="radio-state-badge" class="text-[10px] font-mono bg-[#1e2f3a] text-[#c7d8e0] border border-[#2d4352] px-2.5 py-0.5 rounded-full">متوقف</span>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <select id="radio-station-select" onchange="onRadioStationChanged()" class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                        <option value="sanad_main|إذاعة سند AI المباشرة|LOCAL_SANAD|sanad">إذاعة سند AI المباشرة</option>
                        <option value="quran_sa|القرآن الكريم - مكة المكرمة|https://stream.radiojar.com/0tpy1h0kxtzuv|quran">القرآن الكريم - مكة المكرمة</option>
                        <option value="news_mcd|مونت كارلو الدولية (أخبار)|https://montecarlodoualiya128k.ice.infomaniak.ch/mc-doualiya.mp3|news">مونت كارلو الدولية (أخبار)</option>
                    </select>
                    <button type="button" id="radio-toggle-btn" onclick="toggleSanadRadioFm()" class="bg-[#237a69] text-white px-4 py-2 rounded-xl font-semibold">تشغيل الراديو</button>
                </div>
                <div id="radio-ai-host-box" class="bg-[#121d24] border border-[#253845] rounded-xl p-2.5 text-[11px] text-[#8fd8c7]">الراديو في وضع الاستعداد الفوري.</div>
            </div>

            <div id="sanad-real-adhan-box" class="bg-[#17242d] border border-[#2c5c53] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#7ad7be]">القرآن والأذان الحقيقي الآلي</h2>
                    <span id="real-adhan-city-badge" class="text-[10px] font-mono bg-[#1a3833] text-[#8fd8c7] border border-[#2c5c53] px-2.5 py-0.5 rounded-full">عدن • مرتبط بمكة</span>
                </div>
                <div class="flex gap-2 flex-wrap items-center">
                    <select id="real-adhan-city-select" onchange="loadRealPrayerSchedule()" class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                        <option value="12.7855,45.0187|4|عدن • مرتبط بمكة">عدن • اليمن (مرتبط بمكة)</option>
                        <option value="15.3694,44.1910|4|صنعاء • مرتبط بمكة">صنعاء • اليمن (مرتبط بمكة)</option>
                        <option value="21.4225,39.8262|4|مكة المكرمة">مكة المكرمة (أم القرى)</option>
                    </select>
                    <label class="flex items-center gap-1.5 bg-[#121d24] border border-[#2b404e] px-3 py-2 rounded-xl text-[11px] text-[#c7d8e0]">
                        <input type="checkbox" id="real-adhan-auto-switch" onchange="syncRealAdhanAutoStatus()">
                        <span>تقليب آلي</span>
                    </label>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="triggerRealQuranNow('تشغيل بث القرآن الكريم الحقيقي')" class="bg-[#237a69] text-white px-3 py-1.5 rounded-xl text-[11px] font-semibold">قرآن حقيقي الآن</button>
                    <button type="button" onclick="triggerRealAdhanNow('اختبار الأذان الحقيقي')" class="bg-[#1d5b69] text-white px-3 py-1.5 rounded-xl text-[11px] font-semibold">أذان حقيقي الآن</button>
                </div>
                <div id="real-prayer-times-box" class="bg-[#121d24] border border-[#253845] rounded-xl p-2.5 text-[11px] text-[#c7d8e0] grid grid-cols-2 gap-1.5">جاري جلب مواقيت الصلاة...</div>
                <div id="real-adhan-live-status" class="bg-[#121d24] border border-[#2c5c53] rounded-xl p-2.5 text-[11px] text-[#7ad7be] font-semibold">النظام جاهز.</div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#8ec5e6]">الرصد الجوي والبحري والأقمار الصناعية</h2>
                    <span id="marine-city-badge" class="text-[10px] font-mono bg-[#1a3342] text-[#8ec5e6] border border-[#2d536b] px-2.5 py-0.5 rounded-full">مضيق باب المندب</span>
                </div>
                <div class="flex gap-2">
                    <select id="marine-spot-select" onchange="refreshWeatherAndMarine()" class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                        <option value="12.5833,43.3333|مضيق باب المندب">مضيق باب المندب</option>
                        <option value="13.3178,43.2431|المخاء • البحر الأحمر">المخاء • البحر الأحمر</option>
                        <option value="12.7855,45.0187|عدن • خليج عدن">عدن • خليج عدن</option>
                    </select>
                    <button type="button" onclick="refreshWeatherAndMarine()" class="bg-[#1d5b69] text-white px-3.5 py-2 rounded-xl font-semibold">تحديث</button>
                </div>
                <div id="marine-summary-box" class="bg-[#121d24] border border-[#253845] rounded-xl p-3 text-[11px] text-[#c7d8e0] space-y-1">جاري تحديث الرصد...</div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3 text-xs">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-bold text-[#7ad7be]">النسخة الاحتياطية وسجل التحصيلات</h2>
                    <span id="backup-history-badge" class="text-[10px] font-mono text-[#c7d8e0] bg-[#1e2f3a] border border-[#2d4352] px-2 py-0.5 rounded-full">0 نسخة</span>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="exportFullBackupJson(true)" class="bg-[#237a69] text-white px-3.5 py-2 rounded-xl font-semibold">تصدير نسخة احتياطية</button>
                    <input type="file" id="import-backup-file" accept=".json,application/json" class="hidden" onchange="importFullBackupJson(event)">
                    <button type="button" onclick="document.getElementById('import-backup-file').click()" class="bg-[#1e2f3a] border border-[#2d4352] text-[#8fd8c7] px-3.5 py-2 rounded-xl font-semibold">استيراد نسخة احتياطية</button>
                </div>
                <div id="backup-history-list" class="space-y-2 pt-1"></div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <h3 class="text-sm font-bold text-[#8fd8c7]">مساعد سند AI (عربي / English)</h3>
                    <div class="flex gap-1.5">
                        <button type="button" onclick="summarizeCurrentThreadAi()" class="bg-[#1c3440] border border-[#2d5363] text-[#8fd8c7] px-2.5 py-1 rounded-lg text-[11px] font-semibold">تلخيص المحادثة</button>
                        <button type="button" onclick="requestSmartRepliesForThread()" class="bg-[#1a3833] border border-[#2c5c53] text-[#7ad7be] px-2.5 py-1 rounded-lg text-[11px] font-semibold">ردود ذكية</button>
                    </div>
                </div>
                <div id="ai-log" class="bg-[#121d24] border border-[#253845] rounded-xl p-3 h-40 overflow-y-auto space-y-2 custom-scrollbar whitespace-pre-line">
                    <div class="text-[#9eb3be]">مرحباً بك في مساعد سند AI (v${APP_VERSION}).</div>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <input type="text" id="ai-q" onkeydown="if(event.key==='Enter')askSanadAI('chat')" placeholder="اسأل أو اكتب نصاً لتحسينه أو ترجمته..." class="flex-1 min-w-[180px] bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                    <button type="button" onclick="askSanadAI('chat')" class="bg-[#1d5b69] text-white px-3.5 py-2 rounded-xl text-xs font-semibold">إرسال</button>
                    <button type="button" onclick="askSanadAI('polish_ar')" class="bg-[#1e2f3a] border border-[#2d4352] text-[#8fd8c7] px-3 py-2 rounded-xl text-xs font-semibold">تحسين عربي</button>
                    <button type="button" onclick="askSanadAI('polish_en')" class="bg-[#237a69] text-white px-3 py-2 rounded-xl text-xs font-mono font-semibold">تحسين EN</button>
                </div>
            </div>
        </section>
    </main>

    <nav class="bg-[#17242d]/95 border-t border-[#253845] px-0.5 py-2 flex justify-around items-center z-20 shrink-0">
        <a href="#tab-chats" onclick="setPane('chats'); return false;" id="btn-chats" class="relative flex flex-col items-center gap-0.5 text-[#7ad7be] font-bold text-[11px] px-1.5 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <span id="nav-chats-badge" class="hidden absolute -top-0.5 -left-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#b84a56] text-white text-[9px] font-mono font-bold flex items-center justify-center">0</span>
            <i class="fa-solid fa-comments text-sm"></i><span>الدردشة</span>
        </a>
        <a href="#tab-groups" onclick="setPane('groups'); return false;" id="btn-groups" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1.5 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-users text-sm"></i><span>المجموعات</span>
        </a>
        <a href="#tab-accounts" onclick="setPane('accounts'); return false;" id="btn-accounts" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1.5 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-id-card text-sm"></i><span>الحسابات</span>
        </a>
        <a href="#tab-contacts" onclick="setPane('contacts'); return false;" id="btn-contacts" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1.5 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-address-book text-sm"></i><span>الجهات</span>
        </a>
        <a href="#tab-calls" onclick="setPane('calls'); return false;" id="btn-calls" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1.5 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-phone-volume text-sm"></i><span>المكالمات</span>
        </a>
        <a href="#tab-ai" onclick="setPane('ai'); return false;" id="btn-ai" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1.5 py-1 whitespace-nowrap shrink-0 cursor-pointer">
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
        var currentPeer = '';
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

        var ICE_SERVERS = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }] };

        var DEFAULT_GROUPS_TICKER_ITEMS = [
            { symbol: 'OIL', nameAr: 'النفط الخام', nameEn: 'Crude Oil', price: '$74.20 / bbl', change: '+0.8%' },
            { symbol: 'GOLD', nameAr: 'الذهب', nameEn: 'Gold', price: '$2,645 / oz', change: '+0.5%' },
            { symbol: 'WHEAT', nameAr: 'القمح', nameEn: 'Wheat', price: '$562 / bu', change: '-0.3%' },
            { symbol: 'UREA', nameAr: 'اليوريا', nameEn: 'Urea', price: '$348 / ton', change: '+0.4%' },
            { symbol: 'PLASTIC', nameAr: 'البلاستيك', nameEn: 'Plastics', price: '$1,090 / ton', change: '+0.2%' }
        ];
        window.__sanadLatestMarketItems = DEFAULT_GROUPS_TICKER_ITEMS;

        var REAL_ADHAN_AUDIO_SRC = '/sanad-adhan.mp3';
        var REAL_QURAN_STREAM_SRC = 'https://stream.radiojar.com/0tpy1h0kxtzuv';
        var realPrayerData = null;
        var realLastSlotTriggered = '';

        function cleanIdValue(val) { return toWesternDigits(String(val === undefined || val === null ? '' : val)).trim(); }
        function normalizeStr(v) { return toWesternDigits(v).trim().toLowerCase(); }
        function digitsOnlyKey(v) { return toWesternDigits(String(v || '')).replace(/[^0-9]/g, ''); }

        function fetchClientWithTimeout(url, opts, ms) {
            const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), ms || 2800) : null;
            const fetchOpts = Object.assign({}, opts || {});
            if (controller) fetchOpts.signal = controller.signal;
            return fetch(url, fetchOpts).finally(() => { if (timer) clearTimeout(timer); });
        }

        function resolveContactName(rawId) {
            const clean = cleanIdValue(rawId);
            if (!clean) return '';
            if (isSpecialPrivateRangeClient(clean)) return 'سند خاص';
            const exact = contacts.find(c => normalizeStr(c.id) === normalizeStr(clean));
            if (exact && exact.name) return isSpecialPrivateRangeClient(exact.id) ? 'سند خاص' : exact.name;
            return formatCodeForDisplay(clean);
        }

        function formatTimeShort(ts) {
            try {
                const d = ts ? new Date(ts) : new Date();
                return toWesternDigits(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
            } catch (e) { return ''; }
        }
        function formatSecondsTimer(sec) {
            const s = Math.max(0, Number(sec) || 0);
            return toWesternDigits(String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'));
        }

        function copyStringToClipboard(text, customLabel) {
            const str = String(text || '');
            if (str && !isSpecialPrivateRangeClient(str) && navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(str).catch(() => {});
            }
            const t = document.getElementById('copy-toast-banner');
            if (t) {
                t.textContent = customLabel || 'تم التنفيذ بنجاح';
                t.classList.remove('hidden');
                clearTimeout(copyToastTimer);
                copyToastTimer = setTimeout(() => t.classList.add('hidden'), 2500);
            }
        }

        function triggerSeamlessFileDelivery(blob, fileName) {
            try {
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = fileName;
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(() => URL.revokeObjectURL(url), 1500);
            } catch (e) {}
        }

        function renderGroupsMarketTicker(items) {
            const chipsBox = document.getElementById('groups-market-chips');
            if (!chipsBox) return;
            const list = Array.isArray(items) && items.length ? items : DEFAULT_GROUPS_TICKER_ITEMS;
            window.__sanadLatestMarketItems = list;
            const isEn = sanadUiLang === 'en';
            chipsBox.innerHTML = list.map(it => {
                const label = isEn ? (it.nameEn || it.symbol) : (it.nameAr || it.symbol);
                const chg = String(it.change || '');
                const chgCls = chg.trim().startsWith('-') ? 'text-[#f87171]' : 'text-[#34d399]';
                return `<div class="flex items-center gap-1.5 bg-[#121d24] border border-[#253845] px-2.5 py-1 rounded-xl shrink-0">
                    <span class="font-bold text-[#e6eff2]">${escapeHtml(label)}</span>
                    <span class="font-mono text-[#8fd8c7]">${escapeHtml(toWesternDigits(it.price || ''))}</span>
                    <span class="font-mono font-bold ${chgCls}">${escapeHtml(toWesternDigits(chg))}</span>
                </div>`;
            }).join('');
        }

        function refreshGroupsMarketTicker(showToast) {
            renderGroupsMarketTicker(window.__sanadLatestMarketItems);
            fetchClientWithTimeout('/api/markets/ticker', { cache: 'no-store' }, 2500)
                .then(r => r.json())
                .then(data => {
                    if (data && Array.isArray(data.items) && data.items.length) {
                        renderGroupsMarketTicker(data.items);
                        if (showToast) copyStringToClipboard('', 'تم تحديث شريط البورصة');
                    }
                })
                .catch(() => {});
        }

        function buildSanadSharePayload() {
            const codeRef = formatCodeForDisplay(currentPeer || activeAcct || '88888888');
            const joinUrl = location.origin + '/?join=' + encodeURIComponent(codeRef || '88888888');
            return {
                title: 'سند AI - ' + SYSTEM_SCIENTIFIC_NAME,
                text: 'سند AI (' + SYSTEM_SCIENTIFIC_NAME + ')\\nرابط الانضمام: ' + joinUrl,
                url: joinUrl
            };
        }

        function shareSanadWithIconAndLink() {
            const p = buildSanadSharePayload();
            if (navigator.share) {
                navigator.share({ title: p.title, text: p.text, url: p.url }).catch(() => copyStringToClipboard(p.text, 'تم نسخ رابط سند'));
            } else {
                copyStringToClipboard(p.text, 'تم نسخ رابط سند');
            }
        }

        function toggleHiddenAdminSpecialPanel(forceState) {
            const panel = document.getElementById('hidden-admin-special-panel');
            if (!panel) return;
            panel.classList.toggle('hidden', typeof forceState === 'boolean' ? !forceState : !panel.classList.contains('hidden'));
        }

        function activateSilentSpecialCode() {
            const numEl = document.getElementById('silent-special-num-input');
            const codeEl = document.getElementById('silent-special-code-input');
            const numVal = cleanIdValue(numEl ? numEl.value : '');
            const rawCodeVal = cleanIdValue(codeEl ? codeEl.value : '');
            if (!rawCodeVal && !numVal) return copyStringToClipboard('', 'أدخل الرقم والكود التعريفي');
            fetchClientWithTimeout('/api/codes/assign-special', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ targetNumber: numVal, specialCode: rawCodeVal, ownerAcct: activeAcct, deviceHint: navigator.userAgent || '' })
            }, 3000)
            .then(r => r.json())
            .then(data => {
                if (!data || !data.ok) return copyStringToClipboard('', (data && data.message) || 'تعذر الربط الصامت');
                if (myAccts.indexOf('سند خاص') === -1) myAccts.unshift('سند خاص');
                activeAcct = 'سند خاص';
                if (numVal) {
                    if (!contacts.some(c => normalizeStr(c.id) === normalizeStr(numVal))) contacts.unshift({ name: 'سند خاص', id: numVal });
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
            .catch(() => copyStringToClipboard('', 'تعذر الاتصال بالخادم'));
        }

        function quickAutoCallCode() {
            const target = currentPeer || (contacts.length ? contacts[0].id : '');
            if (!target) return copyStringToClipboard('', 'اختر أو أدخل كوداً أو رقماً للاتصال الآلي السريع');
            launchCall('audio', target);
        }

        function sendAutoInviteToColleague() {
            const phEl = document.getElementById('invite-target-phone');
            const phoneVal = cleanIdValue(phEl ? phEl.value : '');
            const autoCode = '88' + String(Math.floor(100000 + Math.random() * 900000));
            const joinUrl = location.origin + '/?join=' + encodeURIComponent(autoCode);
            fetchClientWithTimeout('/api/invites/dispatch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: phoneVal, channel: 'auto', inviteCode: autoCode, joinUrl, deviceFingerprint: navigator.userAgent || '' })
            }, 3000)
            .then(r => r.json())
            .then(data => {
                const box = document.getElementById('invite-result-box');
                const shareTxt = (data && data.shareText) || ('الكود: ' + autoCode + '\\nالرابط: ' + joinUrl);
                if (box) {
                    box.classList.remove('hidden');
                    box.innerHTML = '<div>الكود: <b class="font-mono text-[#7ad7be]">' + escapeHtml(autoCode) + '</b></div>' +
                        '<div class="truncate">الرابط: <span class="font-mono text-[#8fd8c7]">' + escapeHtml(joinUrl) + '</span></div>' +
                        '<button type="button" onclick="copyStringToClipboard(\\'' + escapeJsSingle(shareTxt) + '\\', \\'تم نسخ الكود والرابط\\')" class="bg-[#1d5b69] text-white px-2.5 py-1 rounded-lg font-semibold">نسخ الكود والرابط</button>';
                }
                copyStringToClipboard('', 'تم تجهيز الرابط والكود تلقائياً');
            })
            .catch(() => copyStringToClipboard('', 'تعذر تجهيز الدعوة حالياً'));
        }

        function refreshWeatherAndMarine() {
            const sel = document.getElementById('marine-spot-select');
            const badge = document.getElementById('marine-city-badge');
            const box = document.getElementById('marine-summary-box');
            if (!sel || !box) return;
            const parts = sel.value.split('|');
            const coords = (parts[0] || '12.5833,43.3333').split(',');
            if (badge) badge.textContent = parts[1] || 'مضيق باب المندب';
            fetchClientWithTimeout('/api/weather-marine?lat=' + encodeURIComponent(coords[0]) + '&lon=' + encodeURIComponent(coords[1]), { cache: 'no-store' }, 3000)
                .then(r => r.json())
                .then(data => {
                    const w = data && data.weather ? data.weather : {};
                    const m = data && data.marine ? data.marine : {};
                    box.innerHTML =
                        '<div>• الحرارة: ' + escapeHtml(toWesternDigits(w.temperature_2m || 28)) + '°C • الرطوبة: ' + escapeHtml(toWesternDigits(w.relative_humidity_2m || 64)) + '%</div>' +
                        '<div>• الرياح: ' + escapeHtml(toWesternDigits(w.wind_speed_10m || 15)) + ' كم/س</div>' +
                        '<div>• الموج والمد: ' + escapeHtml(toWesternDigits(m.wave_height || 0.9)) + ' م • ' + escapeHtml(m.tideStatus || 'اتجاه نحو المد') + '</div>';
                })
                .catch(() => {});
        }

        function setRealAdhanStatus(text) {
            const el = document.getElementById('real-adhan-live-status');
            if (el) el.textContent = text;
        }
        function syncRealAdhanAutoStatus() {
            const chk = document.getElementById('real-adhan-auto-switch');
            setRealAdhanStatus(chk && chk.checked ? 'التقليب الآلي مفعّل.' : 'التقليب الآلي متوقف.');
            if (chk && chk.checked) checkRealAutoSchedule();
        }
        function triggerRealQuranNow(msg) {
            const devAud = document.getElementById('devotional-audio-el') || document.getElementById('radio-audio-el');
            setRealAdhanStatus(msg || 'بث القرآن الكريم قيد التشغيل...');
            if (devAud) {
                devAud.muted = false; devAud.volume = 1.0; devAud.src = REAL_QURAN_STREAM_SRC; devAud.load();
                devAud.play().catch(() => { devAud.src = SANAD_LOCAL_RADIO_URL; devAud.load(); devAud.play().catch(() => {}); });
            }
        }
        function triggerRealAdhanNow(label) {
            const devAud = document.getElementById('devotional-audio-el') || document.getElementById('radio-audio-el');
            setRealAdhanStatus('الله أكبر • الأذان: ' + (label || 'وقت الصلاة'));
            if (devAud) {
                devAud.muted = false; devAud.volume = 1.0; devAud.src = REAL_ADHAN_AUDIO_SRC;
                devAud.onerror = () => { devAud.onerror = null; triggerRealQuranNow('تلاوة قرآنية بديلة'); };
                devAud.load();
                devAud.play().catch(() => triggerRealQuranNow('تلاوة قرآنية بديلة'));
            }
        }
        function renderPrayerTimingsToBox(t, isFriday) {
            const box = document.getElementById('real-prayer-times-box');
            if (!box || !t) return;
            box.innerHTML =
                '<div>الفجر: <b class="text-[#8fd8c7]">' + toWesternDigits(t.Fajr) + '</b></div>' +
                '<div>' + (isFriday ? 'الجمعة' : 'الظهر') + ': <b class="text-[#8fd8c7]">' + toWesternDigits(t.Dhuhr) + '</b></div>' +
                '<div>العصر: <b class="text-[#8fd8c7]">' + toWesternDigits(t.Asr) + '</b></div>' +
                '<div>المغرب: <b class="text-[#8fd8c7]">' + toWesternDigits(t.Maghrib) + '</b></div>' +
                '<div>العشاء: <b class="text-[#8fd8c7]">' + toWesternDigits(t.Isha) + '</b></div>' +
                '<div>التهجد: <b class="text-[#7ad7be]">' + toWesternDigits(t.Lastthird) + '</b></div>';
        }
        function loadRealPrayerSchedule() {
            const sel = document.getElementById('real-adhan-city-select');
            const badge = document.getElementById('real-adhan-city-badge');
            if (!sel) return;
            const parts = sel.value.split('|');
            const coords = (parts[0] || '12.7855,45.0187').split(',');
            if (badge) badge.textContent = parts[2] || 'عدن';
            fetchClientWithTimeout('/api/prayer-times?lat=' + encodeURIComponent(coords[0]) + '&lon=' + encodeURIComponent(coords[1]) + '&method=' + encodeURIComponent(parts[1] || '4'), { cache: 'no-store' }, 3000)
                .then(r => r.json())
                .then(res => {
                    if (res && res.timings) {
                        realPrayerData = Object.assign({ isFriday: Boolean(res.isFriday), isRamadan: Boolean(res.isRamadan) }, res.timings);
                        renderPrayerTimingsToBox(realPrayerData, realPrayerData.isFriday);
                    }
                })
                .catch(() => {});
        }
        function checkRealAutoSchedule() {
            const chk = document.getElementById('real-adhan-auto-switch');
            if (!chk || !chk.checked || !realPrayerData) return;
            const now = new Date();
            const nowStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
            const slot = now.toDateString() + '-' + nowStr;
            if (realLastSlotTriggered === slot) return;
            if (nowStr === realPrayerData.Fajr) { realLastSlotTriggered = slot; triggerRealAdhanNow('الفجر'); }
            else if (nowStr === realPrayerData.Dhuhr) { realLastSlotTriggered = slot; triggerRealAdhanNow('الظهر'); }
            else if (nowStr === realPrayerData.Asr) { realLastSlotTriggered = slot; triggerRealAdhanNow('العصر'); }
            else if (nowStr === realPrayerData.Maghrib) { realLastSlotTriggered = slot; triggerRealAdhanNow('المغرب'); }
            else if (nowStr === realPrayerData.Isha) { realLastSlotTriggered = slot; triggerRealAdhanNow('العشاء'); }
        }

        function getSelectedRadioInfo() {
            const sel = document.getElementById('radio-station-select');
            const parts = (sel ? sel.value : 'sanad_main|إذاعة سند AI المباشرة|LOCAL_SANAD|sanad').split('|');
            return { id: parts[0], name: parts[1], url: parts[0] === 'sanad_main' ? (SANAD_LOCAL_RADIO_URL || '/sanad-radio-promo.mp3') : parts[2] };
        }
        function setRadioBoxMessage(msg) { const el = document.getElementById('radio-ai-host-box'); if (el) el.textContent = msg; }
        function stopAllRadioPlayback() {
            radioSessionSeq += 1;
            clearTimeout(radioStatusTimer);
            ['radio-audio-el', 'devotional-audio-el'].forEach(id => {
                const a = document.getElementById(id);
                if (a) { try { a.pause(); } catch (e) {} }
            });
            const v = document.getElementById('radio-mp4-el');
            if (v) { try { v.pause(); } catch (e) {} }
        }
        function syncRadioUi() {
            const badge = document.getElementById('radio-state-badge');
            const btn = document.getElementById('radio-toggle-btn');
            if (badge) badge.textContent = radioPlaying ? 'يعمل الآن' : 'متوقف';
            if (btn) btn.textContent = radioPlaying ? 'إيقاف الراديو' : 'تشغيل الراديو';
        }
        function toggleSanadRadioFm() {
            const info = getSelectedRadioInfo();
            if (radioPlaying) {
                radioPlaying = false; stopAllRadioPlayback(); syncRadioUi();
                setRadioBoxMessage('تم إيقاف الراديو.');
                return;
            }
            radioPlaying = true; syncRadioUi();
            setRadioBoxMessage('جاري تشغيل «' + info.name + '»...');
            const aud = document.getElementById('radio-audio-el');
            if (aud && info.url) {
                aud.src = info.url; aud.load();
                aud.play().then(() => setRadioBoxMessage('على الهواء الآن: «' + info.name + '»')).catch(() => setRadioBoxMessage('الراديو جاهز في المتصفح.'));
            }
        }
        function onRadioStationChanged() { if (radioPlaying) { stopAllRadioPlayback(); toggleSanadRadioFm(); } }

        function checkForSystemUpdate(manualClick) {
            fetchClientWithTimeout('/api/system-version?t=' + Date.now(), { cache: 'no-store' }, 2500)
                .then(r => r.json())
                .then(info => {
                    const latestVer = info && info.version ? String(info.version) : CLIENT_APP_VERSION;
                    const badge = document.getElementById('update-ver-badge');
                    const statusEl = document.getElementById('update-status-text');
                    if (badge) badge.textContent = 'v' + latestVer;
                    if (statusEl) statusEl.textContent = latestVer !== CLIENT_APP_VERSION ? ('يتوفر إصدار أحدث: v' + latestVer) : ('النسخة المثبتة محدّثة: v' + CLIENT_APP_VERSION);
                    if (manualClick) copyStringToClipboard('', latestVer !== CLIENT_APP_VERSION ? ('يتوفر إصدار جديد v' + latestVer) : ('النسخة v' + CLIENT_APP_VERSION + ' محدّثة'));
                })
                .catch(() => {});
        }
        function refreshUpdateStatusInAi() { checkForSystemUpdate(false); }
        function applySystemUpdateNow() {
            const done = () => { location.replace(location.origin + location.pathname + (location.hash || '') + '?v=' + Date.now()); };
            if (typeof caches !== 'undefined' && caches.keys) {
                caches.keys().then(keys => Promise.all(keys.map(k => caches.delete(k)))).then(done).catch(done);
            } else done();
        }

        function getStorageKey() { return 'sanad_v1353_state_' + encodeURIComponent(location.origin + location.pathname); }
        function persistState() {
            try {
                localStorage.setItem(getStorageKey(), JSON.stringify({
                    activeAcct, myAccts, verifiedPhonesMap, contacts,
                    blockedIds: Array.from(blockedIdsSet), sanadGroups, acctThreads, unreadByThread,
                    backupRecordsHistory: backupRecordsHistory.slice(0, 30), currentPeer, lastSyncCursor
                }));
            } catch (e) {}
        }
        function loadState() {
            try {
                const raw = localStorage.getItem(getStorageKey());
                if (!raw) return;
                const d = JSON.parse(raw);
                if (d.activeAcct) activeAcct = cleanIdValue(d.activeAcct);
                if (Array.isArray(d.myAccts) && d.myAccts.length) myAccts = d.myAccts.map(cleanIdValue).filter(Boolean);
                if (d.verifiedPhonesMap) verifiedPhonesMap = d.verifiedPhonesMap;
                if (Array.isArray(d.contacts)) contacts = d.contacts;
                if (Array.isArray(d.blockedIds)) blockedIdsSet = new Set(d.blockedIds.map(normalizeStr).filter(Boolean));
                if (Array.isArray(d.sanadGroups)) sanadGroups = d.sanadGroups;
                if (d.acctThreads) acctThreads = d.acctThreads;
                if (d.unreadByThread) unreadByThread = d.unreadByThread;
                if (Array.isArray(d.backupRecordsHistory)) backupRecordsHistory = d.backupRecordsHistory;
                if (d.currentPeer) currentPeer = cleanIdValue(d.currentPeer);
                if (typeof d.lastSyncCursor === 'number') lastSyncCursor = d.lastSyncCursor;
            } catch (e) {}
        }

        function recordBackupEntry(typeLabel, summaryText, fullSnapshotObj) {
            const entry = {
                id: 'bkp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                type: typeLabel || 'نسخة احتياطية',
                summary: summaryText || 'تم الحفظ',
                formattedTime: formatTimeShort(Date.now()),
                snapshot: fullSnapshotObj || null
            };
            backupRecordsHistory.unshift(entry);
            if (backupRecordsHistory.length > 30) backupRecordsHistory.length = 30;
            persistState();
            renderBackupHistoryList();
        }

        function renderBackupHistoryList() {
            const listEl = document.getElementById('backup-history-list');
            const badgeEl = document.getElementById('backup-history-badge');
            if (badgeEl) badgeEl.textContent = toWesternDigits(backupRecordsHistory.length) + ' نسخة';
            if (!listEl) return;
            if (!backupRecordsHistory.length) {
                listEl.innerHTML = '<div class="text-[11px] text-[#9eb3be]">لا توجد نسخ مسجلة بعد.</div>';
                return;
            }
            listEl.innerHTML = backupRecordsHistory.map(item =>
                '<div class="bg-[#121d24] border border-[#253845] rounded-xl p-2.5 flex items-center justify-between gap-2 text-[11px]">' +
                    '<div class="min-w-0"><div class="font-bold text-[#8fd8c7] truncate">' + escapeHtml(item.type) + ' • ' + escapeHtml(item.formattedTime || '') + '</div><div class="text-[#c7d8e0] truncate">' + escapeHtml(item.summary) + '</div></div>' +
                    '<button type="button" onclick="restoreBackupFromHistory(\\'' + escapeJsSingle(item.id) + '\\')" class="bg-[#1e2f3a] text-[#7ad7be] px-2.5 py-1 rounded-lg font-semibold shrink-0">استعادة</button>' +
                '</div>'
            ).join('');
        }

        function applyImportedBackupObject(parsed, sourceLabel) {
            if (!parsed || typeof parsed !== 'object') return false;
            if (Array.isArray(parsed.myAccts) && parsed.myAccts.length) myAccts = parsed.myAccts.map(cleanIdValue).filter(Boolean);
            if (parsed.activeAcct) activeAcct = cleanIdValue(parsed.activeAcct);
            if (parsed.verifiedPhonesMap) verifiedPhonesMap = Object.assign({}, verifiedPhonesMap, parsed.verifiedPhonesMap);
            if (Array.isArray(parsed.contacts)) contacts = parsed.contacts;
            if (Array.isArray(parsed.blockedIds)) blockedIdsSet = new Set(parsed.blockedIds.map(normalizeStr).filter(Boolean));
            if (Array.isArray(parsed.sanadGroups)) sanadGroups = parsed.sanadGroups;
            if (parsed.acctThreads) acctThreads = parsed.acctThreads;
            if (parsed.unreadByThread) unreadByThread = parsed.unreadByThread;
            persistState();
            renderAccts(); renderActiveHeaderAcct(); renderPresence(); renderBlockedList(); renderGroupsList(); renderQuickChips(); renderPeerHeader(); renderMsgs(); syncNotificationBadge(); syncPresenceNow();
            recordBackupEntry(sourceLabel || 'استيراد', 'تمت الاستعادة بنجاح', null);
            return true;
        }

        function restoreBackupFromHistory(entryId) {
            const found = backupRecordsHistory.find(b => b && b.id === entryId);
            if (found && found.snapshot && applyImportedBackupObject(found.snapshot, 'استعادة من السجل')) {
                copyStringToClipboard('', 'تمت استعادة النسخة بنجاح');
            }
        }

        function exportFullBackupJson(silentToast) {
            const snap = { app: 'Sanad AI', version: CLIENT_APP_VERSION, exportedAt: new Date().toISOString(), activeAcct, myAccts, verifiedPhonesMap, contacts, blockedIds: Array.from(blockedIdsSet), sanadGroups, acctThreads, unreadByThread };
            const blob = new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json;charset=utf-8' });
            const fileName = 'sanad-ai-backup-v' + CLIENT_APP_VERSION + '-' + Date.now() + '.json';
            triggerSeamlessFileDelivery(blob, fileName);
            recordBackupEntry('نسخة احتياطية', fileName, snap);
            if (!silentToast) copyStringToClipboard('', 'تم تصدير النسخة الاحتياطية');
        }

        function importFullBackupJson(event) {
            const file = event && event.target && event.target.files && event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = e => {
                try {
                    if (applyImportedBackupObject(JSON.parse(String(e.target.result || '{}')), 'استيراد')) copyStringToClipboard('', 'تم الاستيراد بنجاح');
                } catch (err) {}
            };
            reader.readAsText(file, 'utf-8');
            event.target.value = '';
        }

        function buildVCardString(idVal, nameVal) {
            const clean = cleanIdValue(idVal);
            const displayCode = formatCodeForDisplay(clean);
            const labelName = (nameVal || resolveContactName(clean) || ('سند ' + displayCode)).trim();
            const telDigits = clean.replace(/[^0-9+]/g, '');
            const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + labelName, 'ORG:' + SYSTEM_SCIENTIFIC_NAME];
            if (telDigits) lines.push('TEL;TYPE=CELL:' + telDigits);
            lines.push('END:VCARD');
            return lines.join('\r\n');
        }

        function saveContactToDeviceVcf(idVal, nameVal, silentToast) {
            const clean = cleanIdValue(idVal);
            if (!clean) return;
            const labelName = nameVal || resolveContactName(clean) || ('سند ' + formatCodeForDisplay(clean));
            triggerSeamlessFileDelivery(new Blob([buildVCardString(clean, labelName)], { type: 'text/vcard;charset=utf-8' }), 'sanad-' + (digitsOnlyKey(clean) || 'contact') + '.vcf');
            recordBackupEntry('حفظ جهة للجوال', labelName, null);
            if (!silentToast) copyStringToClipboard('', 'تم حفظ «' + labelName + '» في الجوال');
        }

        function exportAllContactsVcf(silentToast) {
            if (!contacts.length) return copyStringToClipboard('', 'لا توجد جهات محفوظة');
            triggerSeamlessFileDelivery(new Blob([contacts.map(c => buildVCardString(c.id, c.name)).join('\r\n')], { type: 'text/vcard;charset=utf-8' }), 'sanad-contacts-all.vcf');
            recordBackupEntry('تصدير جهات الاتصال', contacts.length + ' جهة', null);
            if (!silentToast) copyStringToClipboard('', 'تم تصدير جميع الجهات');
        }

        function importFromDeviceContactsPicker() {
            if (navigator.contacts && typeof navigator.contacts.select === 'function') {
                navigator.contacts.select(['name', 'tel'], { multiple: true }).then(picked => {
                    if (!Array.isArray(picked)) return;
                    picked.forEach(item => {
                        const nm = Array.isArray(item.name) ? item.name[0] : (item.name || '');
                        (Array.isArray(item.tel) ? item.tel : []).forEach(t => {
                            const cleanT = cleanIdValue(t);
                            if (cleanT && !contacts.some(c => normalizeStr(c.id) === normalizeStr(cleanT))) {
                                contacts.unshift({ name: (nm || ('جهة ' + cleanT)).trim(), id: cleanT });
                            }
                        });
                    });
                    persistState(); renderPresence(); renderQuickChips(); syncPresenceNow();
                }).catch(() => {});
            } else {
                copyStringToClipboard('', 'أدخل الاسم والرقم أو الكود ثم اضغط حفظ وتنزيل للجوال');
            }
        }

        function addContactAndSaveToPhone() {
            const nameEl = document.getElementById('c-name');
            const idEl = document.getElementById('c-id');
            const rawId = cleanIdValue(idEl ? idEl.value : '');
            if (!rawId) return copyStringToClipboard('', 'أدخل كود 88 أو رقم الجوال');
            const finalName = (nameEl && nameEl.value.trim()) || ('سند ' + formatCodeForDisplay(rawId));
            const idx = contacts.findIndex(c => normalizeStr(c.id) === normalizeStr(rawId));
            if (idx >= 0) contacts[idx].name = finalName; else contacts.unshift({ name: finalName, id: rawId });
            if (nameEl) nameEl.value = '';
            if (idEl) idEl.value = '';
            persistState(); renderPresence(); renderQuickChips(); syncPresenceNow();
            saveContactToDeviceVcf(rawId, finalName, true);
            copyStringToClipboard('', 'تم حفظ «' + finalName + '»');
        }

        function getThreadMap() {
            const k = normalizeStr(activeAcct) || 'default';
            if (!acctThreads[k]) acctThreads[k] = {};
            return acctThreads[k];
        }

        function isPeerBlocked(idVal) {
            const n = normalizeStr(idVal);
            return !!(n && blockedIdsSet.has(n));
        }

        function syncBlocklistToServer() {
            const ownerIds = myAccts.concat([activeAcct]).map(normalizeStr).filter(Boolean);
            const blockedArr = Array.from(blockedIdsSet);
            sendWsPacket({ type: 'sync_blocklist', from: activeAcct, ownerIds, blockedIds: blockedArr });
            fetchClientWithTimeout('/api/blocklist', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ from: activeAcct, ownerIds, blockedIds: blockedArr }) }, 2500).catch(() => {});
        }

        function toggleBlockPeer(targetId) {
            const clean = cleanIdValue(targetId);
            const norm = normalizeStr(clean);
            if (!norm) return;
            if (blockedIdsSet.has(norm)) blockedIdsSet.delete(norm); else blockedIdsSet.add(norm);
            persistState(); syncBlocklistToServer(); renderPresence(); renderBlockedList(); renderPeerHeader();
        }
        function toggleBlockCurrentPeer() { if (currentPeer) toggleBlockPeer(currentPeer); }

        function renderBlockedList() {
            const box = document.getElementById('blocked-list');
            const badge = document.getElementById('blocked-count-badge');
            const arr = Array.from(blockedIdsSet);
            if (badge) badge.textContent = toWesternDigits(arr.length) + ' محظور';
            if (!box) return;
            if (!arr.length) { box.innerHTML = '<div class="text-[11px] text-[#9eb3be]">لا توجد حسابات محظورة حالياً.</div>'; return; }
            box.innerHTML = arr.map(bId =>
                '<div class="flex items-center justify-between bg-[#121d24] border border-[#3d2329] px-3 py-2 rounded-xl text-xs">' +
                    '<span class="font-bold text-[#e6eff2]">' + escapeHtml(resolveContactName(bId) || formatCodeForDisplay(bId)) + '</span>' +
                    '<button type="button" onclick="toggleBlockPeer(\\'' + escapeJsSingle(bId) + '\\')" class="bg-[#237a69] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">إلغاء الحظر</button>' +
                '</div>'
            ).join('');
        }

        function totalUnreadCount() {
            let total = 0;
            Object.keys(unreadByThread).forEach(k => { if (!isPeerBlocked(k)) total += (Number(unreadByThread[k]) || 0); });
            return total;
        }

        function syncNotificationBadge() {
            const total = totalUnreadCount();
            const navB = document.getElementById('nav-chats-badge');
            const hdrB = document.getElementById('header-unread-dot');
            if (navB) { navB.textContent = toWesternDigits(total > 99 ? '99+' : total); navB.classList.toggle('hidden', total <= 0); }
            if (hdrB) { hdrB.textContent = toWesternDigits(total > 99 ? '99+' : total); hdrB.classList.toggle('hidden', total <= 0); }
        }

        function markCurrentThreadRead() {
            if (!currentPeer) return;
            const k = normalizeStr(currentPeer);
            if (unreadByThread[k]) { delete unreadByThread[k]; persistState(); }
            syncNotificationBadge(); renderQuickChips();
        }

        function requestSystemNotifications() {
            if (typeof Notification === 'undefined') return copyStringToClipboard('', 'الإشعارات غير مدعومة');
            if (Notification.permission === 'granted') return copyStringToClipboard('', 'الإشعارات مفعّلة');
            Notification.requestPermission().then(p => copyStringToClipboard('', p === 'granted' ? 'تم تفعيل الإشعارات' : 'تم التحديث')).catch(() => {});
        }

        function triggerAlertForIncoming(senderId, previewText) {
            if (isPeerBlocked(senderId)) return;
            const senderLabel = resolveContactName(senderId) || formatCodeForDisplay(senderId);
            const cleanPreview = String(previewText || 'رسالة جديدة').slice(0, 90);
            toastPeerId = senderId;
            const tSender = document.getElementById('toast-sender');
            const tBody = document.getElementById('toast-body');
            const toastEl = document.getElementById('live-toast');
            if (tSender) tSender.textContent = senderLabel;
            if (tBody) tBody.textContent = cleanPreview;
            if (toastEl) {
                toastEl.classList.remove('hidden');
                clearTimeout(toastTimer);
                toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 4500);
            }
        }

        function jumpToToastChat() {
            const toastEl = document.getElementById('live-toast');
            if (toastEl) toastEl.classList.add('hidden');
            if (toastPeerId) { currentPeer = cleanIdValue(toastPeerId); persistState(); setPane('chats'); markCurrentThreadRead(); renderPeerHeader(); renderMsgs(); }
        }

        function openIdentityQrModal() {
            const m = document.getElementById('identity-qr-modal');
            const idEl = document.getElementById('qr-modal-acct-id');
            if (idEl) idEl.textContent = formatCodeForDisplay(activeAcct);
            if (m) m.classList.remove('hidden');
        }
        function closeIdentityQrModal() { const m = document.getElementById('identity-qr-modal'); if (m) m.classList.add('hidden'); }
        function connectFromQrOrCodeInput() {
            const inp = document.getElementById('qr-manual-code-input');
            const val = cleanIdValue(inp ? inp.value : '');
            if (!val) return;
            currentPeer = val;
            if (inp) inp.value = '';
            closeIdentityQrModal(); persistState(); setPane('chats'); markCurrentThreadRead(); renderPeerHeader(); renderMsgs(); renderQuickChips(); syncPresenceNow();
        }

        function autoDetectCountryDialCode() {
            const ccEl = document.getElementById('intl-cc-input');
            if (!ccEl) return;
            fetchClientWithTimeout('/api/detect-country', { cache: 'no-store' }, 2200)
                .then(r => r.json())
                .then(data => { if (data && data.dialCode && ccEl.value === '+967') ccEl.value = data.dialCode; })
                .catch(() => {});
        }

        function requestSanadVerificationCode() {
            const ccEl = document.getElementById('intl-cc-input');
            const phEl = document.getElementById('intl-phone-input');
            const chEl = document.getElementById('otp-channel-select');
            let cc = (ccEl ? ccEl.value : '+967').trim();
            if (cc && cc.charAt(0) !== '+') cc = '+' + cc;
            const rawPhone = cleanIdValue(phEl ? phEl.value : '').replace(/[^0-9]/g, '');
            if (!rawPhone || rawPhone.length < 6) return copyStringToClipboard('', 'أدخل رقم الجوال بشكل صحيح');
            const fullPhone = cc + rawPhone;
            fetchClientWithTimeout('/api/auth/request-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: fullPhone, channel: chEl ? chEl.value : 'sms', joinUrl: location.origin + '/?join=' + encodeURIComponent(fullPhone) })
            }, 3500)
            .then(r => r.json())
            .then(data => {
                if (!data || !data.ok) return copyStringToClipboard('', (data && data.message) || 'تعذر إرسال رمز التحقق');
                const box = document.getElementById('otp-delivery-box');
                const msg = document.getElementById('otp-delivery-msg');
                if (box) box.classList.remove('hidden');
                if (msg) msg.textContent = 'تم إرسال الرمز للرقم ' + fullPhone + ' • صالح لمدة ' + (data.ttlSeconds || OTP_TTL_SECONDS_UI) + ' ثانية';
                copyStringToClipboard('', 'تم إرسال رمز التحقق');
            })
            .catch(() => copyStringToClipboard('', 'تعذر الاتصال بالخادم'));
        }

        function verifySanadPhoneCode() {
            const ccEl = document.getElementById('intl-cc-input');
            const phEl = document.getElementById('intl-phone-input');
            const otpEl = document.getElementById('otp-code-input');
            let cc = (ccEl ? ccEl.value : '+967').trim();
            if (cc && cc.charAt(0) !== '+') cc = '+' + cc;
            const rawPhone = cleanIdValue(phEl ? phEl.value : '').replace(/[^0-9]/g, '');
            const fullPhone = cc + rawPhone;
            const code = cleanIdValue(otpEl ? otpEl.value : '');
            if (!rawPhone || !code) return copyStringToClipboard('', 'أدخل رقم الجوال ورمز التفعيل');
            fetchClientWithTimeout('/api/auth/verify-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: fullPhone, code }) }, 3500)
                .then(r => r.json())
                .then(data => {
                    if (!data || !data.ok) return copyStringToClipboard('', (data && data.message) || 'الرمز غير صحيح');
                    verifiedPhonesMap[normalizeStr(fullPhone)] = { phone: fullPhone, verifiedAt: new Date().toISOString() };
                    if (myAccts.indexOf(fullPhone) === -1) myAccts.unshift(fullPhone);
                    activeAcct = fullPhone;
                    if (otpEl) otpEl.value = '';
                    persistState(); renderAccts(); renderActiveHeaderAcct(); syncPresenceNow();
                    copyStringToClipboard('', 'تم تفعيل الرقم ' + fullPhone);
                })
                .catch(() => {});
        }

        function renderActiveHeaderAcct() { const el = document.getElementById('active-acct-label'); if (el) el.textContent = formatIdentityBadge(activeAcct); }
        function renderAccts() {
            const box = document.getElementById('accounts-list');
            const badge = document.getElementById('accounts-count-badge');
            if (badge) badge.textContent = toWesternDigits(myAccts.length) + ' حساب';
            if (!box) return;
            box.innerHTML = myAccts.map(id => {
                const isAct = normalizeStr(id) === normalizeStr(activeAcct);
                const disp = formatCodeForDisplay(id);
                return '<div class="flex items-center justify-between bg-[#121d24] border border-[#253845] px-3 py-2 rounded-xl text-xs">' +
                    '<span class="font-mono font-bold text-white">' + escapeHtml(disp) + (isAct ? ' <span class="text-[10px] calm-sage-text">(نشط)</span>' : '') + '</span>' +
                    '<div class="flex gap-1.5">' +
                        '<button type="button" onclick="saveContactToDeviceVcf(\\'' + escapeJsSingle(id) + '\\', \\'سند ' + escapeJsSingle(disp) + '\\', false)" class="bg-[#1e2f3a] text-[#8fd8c7] px-2.5 py-1 rounded-lg text-[11px] font-semibold">حفظ للجوال</button>' +
                        '<button type="button" onclick="switchAcct(\\'' + escapeJsSingle(id) + '\\')" class="' + (isAct ? 'bg-[#237a69]' : 'bg-[#1d5b69]') + ' text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">' + (isAct ? 'مفعّل' : 'تفعيل') + '</button>' +
                    '</div>' +
                '</div>';
            }).join('');
        }
        function switchAcct(id) {
            activeAcct = cleanIdValue(id);
            if (myAccts.indexOf(activeAcct) === -1) myAccts.unshift(activeAcct);
            persistState(); renderAccts(); renderActiveHeaderAcct(); renderPeerHeader(); renderMsgs(); renderQuickChips(); syncPresenceNow();
        }

        function generate88DigitCode() {
            if (isGenerating88) return;
            isGenerating88 = true;
            fetchClientWithTimeout('/api/codes/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requester: activeAcct }) }, 3500)
                .then(r => r.json())
                .then(data => {
                    if (!data || !data.ok || !data.code) return copyStringToClipboard('', (data && data.message) || 'تعذر توليد الكود');
                    const code = cleanIdValue(data.code);
                    lastGeneratedCode = code;
                    if (myAccts.indexOf(code) === -1) myAccts.unshift(code);
                    activeAcct = code;
                    persistState(); renderAccts(); renderActiveHeaderAcct(); syncPresenceNow();
                    const banner = document.getElementById('last-generated-banner');
                    const txt = document.getElementById('last-generated-text');
                    if (banner && txt) { txt.textContent = 'كود 88 الجديد: ' + code; banner.classList.remove('hidden'); }
                    saveContactToDeviceVcf(code, 'سند ' + code, true);
                    copyStringToClipboard(code, 'تم توليد كود 88 (' + code + ')');
                })
                .catch(() => {})
                .finally(() => { isGenerating88 = false; });
        }

        function createSanadGroup() {
            const nameEl = document.getElementById('g-name');
            const memEl = document.getElementById('g-members');
            const gName = nameEl ? nameEl.value.trim() : '';
            if (!gName) return copyStringToClipboard('', 'أدخل اسم المجموعة');
            const rawMembers = (memEl ? memEl.value : '').split(/[,،\s]+/).map(cleanIdValue).filter(Boolean);
            const grp = { id: 'grp-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5), name: gName, members: Array.from(new Set([activeAcct].concat(rawMembers))) };
            sanadGroups.unshift(grp);
            if (nameEl) nameEl.value = '';
            if (memEl) memEl.value = '';
            persistState(); renderGroupsList(); renderQuickChips(); openGroupChat(grp.id);
        }
        function openGroupChat(grpId) {
            const grp = sanadGroups.find(g => g.id === grpId);
            if (!grp) return;
            currentPeer = grp.id;
            persistState(); setPane('chats'); markCurrentThreadRead(); renderPeerHeader(); renderMsgs(); renderQuickChips();
        }
        function renderGroupsList() {
            const box = document.getElementById('groups-list');
            const badge = document.getElementById('groups-count-badge');
            if (badge) badge.textContent = toWesternDigits(sanadGroups.length) + ' مجموعة';
            if (!box) return;
            if (!sanadGroups.length) { box.innerHTML = '<div class="text-xs text-[#9eb3be] bg-[#17242d] border border-[#253845] p-3.5 rounded-2xl">لا توجد مجموعات بعد.</div>'; return; }
            box.innerHTML = sanadGroups.map(g =>
                '<div class="bg-[#17242d] border border-[#253845] p-3.5 rounded-2xl flex items-center justify-between gap-2 text-xs">' +
                    '<div><div class="font-bold text-white">' + escapeHtml(g.name) + '</div><div class="text-[11px] text-[#9eb3be]">' + toWesternDigits((g.members || []).length) + ' أعضاء</div></div>' +
                    '<button type="button" onclick="openGroupChat(\\'' + escapeJsSingle(g.id) + '\\')" class="bg-[#1d5b69] text-white px-3 py-1.5 rounded-xl font-semibold">فتح المجموعة</button>' +
                '</div>'
            ).join('');
        }

        function renderPresence() {
            const box = document.getElementById('contacts-list');
            if (!box) return;
            const all = [];
            const seen = new Set();
            contacts.forEach(c => { const n = normalizeStr(c.id); if (n && !seen.has(n)) { seen.add(n); all.push({ id: cleanIdValue(c.id), name: c.name }); } });
            onlinePeers.forEach(id => { const n = normalizeStr(id); if (n && !seen.has(n)) { seen.add(n); all.push({ id: cleanIdValue(id), name: resolveContactName(id) }); } });
            if (!all.length) { box.innerHTML = '<div class="text-xs text-[#9eb3be] bg-[#17242d] border border-[#253845] p-4 rounded-2xl text-center">لا توجد جهات محفوظة حالياً.</div>'; return; }
            box.innerHTML = all.map(item => {
                const isOn = onlinePeers.has(normalizeStr(item.id));
                const blocked = isPeerBlocked(item.id);
                const label = item.name || resolveContactName(item.id);
                const safeId = escapeJsSingle(item.id);
                return '<div class="bg-[#17242d] border border-[#253845] p-3 rounded-2xl flex items-center justify-between gap-2 text-xs">' +
                    '<div class="min-w-0 flex-1"><div class="flex items-center gap-1.5"><span class="w-2 h-2 rounded-full ' + (isOn ? 'calm-sage-dot' : 'bg-[#6b808c]') + '"></span><span class="font-bold text-white truncate">' + escapeHtml(label) + '</span></div><div class="text-[10px] font-mono text-[#9eb3be] truncate">' + escapeHtml(formatIdentityBadge(item.id)) + '</div></div>' +
                    '<div class="flex gap-1 shrink-0">' +
                        '<button type="button" onclick="openChatWith(\\'' + safeId + '\\')" class="bg-[#1d5b69] text-white px-2.5 py-1.5 rounded-xl text-[11px] font-semibold">دردشة</button>' +
                        '<button type="button" onclick="launchCall(\\'audio\\',\\'' + safeId + '\\')" class="bg-[#237a69] text-white px-2 py-1.5 rounded-xl text-[11px]"><i class="fa-solid fa-phone"></i></button>' +
                        '<button type="button" onclick="toggleBlockPeer(\\'' + safeId + '\\')" class="' + (blocked ? 'bg-[#237a69]' : 'bg-[#7c353e]') + ' text-white px-2 py-1.5 rounded-xl text-[11px] font-semibold">' + (blocked ? 'فك' : 'حظر') + '</button>' +
                    '</div>' +
                '</div>';
            }).join('');
        }

        function openChatWith(peerId) {
            const clean = cleanIdValue(peerId);
            if (!clean) return;
            currentPeer = clean;
            persistState(); setPane('chats'); markCurrentThreadRead(); renderPeerHeader(); renderMsgs(); renderQuickChips();
        }
        function onTopPeerSearchInput() { renderQuickChips(); renderMsgs(); }
        function openPeerByInput() {
            const inp = document.getElementById('peer-input');
            const q = cleanIdValue(inp ? inp.value : '');
            if (!q) return;
            const matched = contacts.find(c => normalizeStr(c.id) === normalizeStr(q) || normalizeStr(c.name).indexOf(normalizeStr(q)) !== -1);
            if (inp) inp.value = '';
            openChatWith(matched ? cleanIdValue(matched.id) : q);
        }

        function renderQuickChips() {
            const chipsBox = document.getElementById('quick-chips');
            if (!chipsBox) return;
            const qInp = document.getElementById('peer-input');
            const q = normalizeStr(qInp ? qInp.value : '');
            const tMap = getThreadMap();
            const pool = [];
            const seen = new Set();
            const addItem = (id, kind) => {
                const clean = cleanIdValue(id);
                const norm = normalizeStr(clean);
                if (!norm || seen.has(norm) || isPeerBlocked(clean)) return;
                seen.add(norm);
                pool.push({ id: clean, kind: kind || 'peer', label: resolveContactName(clean) || formatCodeForDisplay(clean) });
            };
            if (currentPeer) addItem(currentPeer, 'peer');
            sanadGroups.forEach(g => addItem(g.id, 'group'));
            Object.keys(tMap).forEach(k => addItem(k, 'peer'));
            contacts.forEach(c => addItem(c.id, 'peer'));
            const filtered = q ? pool.filter(it => normalizeStr(it.label).indexOf(q) !== -1 || normalizeStr(it.id).indexOf(q) !== -1) : pool;
            chipsBox.innerHTML = filtered.slice(0, 12).map(it => {
                const isCur = normalizeStr(it.id) === normalizeStr(currentPeer);
                const unread = Number(unreadByThread[normalizeStr(it.id)] || 0);
                return '<button type="button" onclick="' + (it.kind === 'group' ? 'openGroupChat' : 'openChatWith') + '(\\'' + escapeJsSingle(it.id) + '\\')" class="' + (isCur ? 'bg-[#1d5b69] text-white border border-[#4fa69b]' : 'bg-[#1e2f3a] text-[#c7d8e0] border border-[#2d4352]') + ' px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0">' +
                    '<span>' + escapeHtml(it.label) + '</span>' +
                    (unread > 0 ? '<span class="bg-[#b84a56] text-white text-[9px] font-mono px-1.5 rounded-full">' + toWesternDigits(unread) + '</span>' : '') +
                '</button>';
            }).join('');
        }

        function renderPeerHeader() {
            const titleEl = document.getElementById('peer-title');
            const statusEl = document.getElementById('peer-status');
            const dotEl = document.getElementById('peer-dot');
            const blkBtn = document.getElementById('chat-block-btn');
            if (!currentPeer) {
                if (titleEl) titleEl.textContent = 'اختر أو اكتب معرّفاً';
                if (statusEl) statusEl.textContent = 'جاهز';
                return;
            }
            const grp = sanadGroups.find(g => g.id === currentPeer);
            const label = grp ? grp.name : (resolveContactName(currentPeer) || formatCodeForDisplay(currentPeer));
            const isOn = grp ? true : onlinePeers.has(normalizeStr(currentPeer));
            const blocked = isPeerBlocked(currentPeer);
            if (titleEl) titleEl.textContent = label;
            if (statusEl) statusEl.textContent = blocked ? 'محظور' : (grp ? (toWesternDigits((grp.members || []).length) + ' أعضاء') : (isOn ? 'متصل الآن' : 'جلسة نشطة'));
            if (dotEl) dotEl.className = 'w-2.5 h-2.5 rounded-full ' + (blocked ? 'bg-[#d45d69]' : (isOn ? 'calm-sage-dot' : 'bg-[#6b808c]')) + ' shrink-0';
            if (blkBtn) blkBtn.textContent = blocked ? 'فك الحظر' : 'حظر';
        }

        function saveCurrentPeerToPhoneContacts() {
            if (!currentPeer) return copyStringToClipboard('', 'اختر محادثة أو جهة أولاً');
            saveContactToDeviceVcf(currentPeer, resolveContactName(currentPeer), false);
        }

        function autoResizeComposer(el) {
            if (!el) return;
            el.style.height = 'auto';
            el.style.height = Math.min(112, el.scrollHeight) + 'px';
        }

        function appendMsgToThread(peerId, msgObj) {
            const cleanPeer = cleanIdValue(peerId);
            if (!cleanPeer || !msgObj) return;
            if (msgObj.from === 'them' && isPeerBlocked(msgObj.senderId || cleanPeer)) return;
            const tMap = getThreadMap();
            const key = Object.keys(tMap).find(k => normalizeStr(k) === normalizeStr(cleanPeer)) || cleanPeer;
            if (!tMap[key]) tMap[key] = [];
            if (msgObj.id && tMap[key].some(m => m && m.id === msgObj.id)) return;
            tMap[key].push(msgObj);
            if (msgObj.from === 'them') {
                const isViewing = (activePane === 'chats' && normalizeStr(currentPeer) === normalizeStr(key));
                if (!isViewing) {
                    const uKey = normalizeStr(key);
                    unreadByThread[uKey] = (Number(unreadByThread[uKey]) || 0) + 1;
                    syncNotificationBadge();
                }
                triggerAlertForIncoming(msgObj.senderId || key, msgObj.text || (msgObj.fileName || 'رسالة جديدة'));
            }
            persistState(); renderQuickChips();
            if (normalizeStr(currentPeer) === normalizeStr(key)) renderMsgs();
        }

        function dispatchMsgToPeerOrGroup(targetPeerId, msgObj) {
            const grp = sanadGroups.find(g => g.id === targetPeerId);
            if (grp && Array.isArray(grp.members)) {
                grp.members.forEach(mId => {
                    if (normalizeStr(mId) !== normalizeStr(activeAcct)) {
                        sendWsPacket({ type: 'chat_msg', from: activeAcct, senderName: msgObj.senderName, to: mId, groupId: grp.id, groupName: grp.name, msg: msgObj });
                    }
                });
            } else {
                sendWsPacket({ type: 'chat_msg', from: activeAcct, senderName: msgObj.senderName, to: targetPeerId, msg: msgObj });
            }
        }

        function sendTextMsg() {
            const inp = document.getElementById('msg-box-input');
            const txt = inp ? inp.value.trim() : '';
            if (!txt) return;
            if (!currentPeer) currentPeer = '88888888';
            const msgObj = {
                id: 'msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                from: 'me',
                senderId: activeAcct,
                senderName: resolveContactName(activeAcct) || formatCodeForDisplay(activeAcct),
                text: txt,
                replyTo: activeReplyTarget ? Object.assign({}, activeReplyTarget) : null,
                time: formatTimeShort(Date.now()),
                ts: Date.now()
            };
            if (inp) { inp.value = ''; autoResizeComposer(inp); }
            clearReplyTarget();
            appendMsgToThread(currentPeer, msgObj);
            dispatchMsgToPeerOrGroup(currentPeer, msgObj);
        }

        function setReplyTarget(msgId) {
            const m = (getThreadMap()[currentPeer] || []).find(item => item && item.id === msgId);
            if (!m) return;
            activeReplyTarget = { id: m.id, author: m.from === 'me' ? 'أنت' : (resolveContactName(m.senderName || currentPeer) || currentPeer), snippet: (m.text || m.fileName || 'مرفق').slice(0, 90) };
            const bar = document.getElementById('reply-preview-bar');
            const aEl = document.getElementById('reply-preview-author');
            const tEl = document.getElementById('reply-preview-text');
            if (aEl) aEl.textContent = 'رد على ' + activeReplyTarget.author;
            if (tEl) tEl.textContent = activeReplyTarget.snippet;
            if (bar) bar.classList.remove('hidden');
        }
        function clearReplyTarget() { activeReplyTarget = null; const bar = document.getElementById('reply-preview-bar'); if (bar) bar.classList.add('hidden'); }

        function translateChatMessage(msgId) {
            const m = (getThreadMap()[currentPeer] || []).find(item => item && item.id === msgId && item.text);
            if (!m) return;
            const targetLang = /[\u0600-\u06FF]/.test(m.text) ? 'en' : 'ar';
            translationsByMsgId[msgId] = targetLang === 'en' ? 'Translating...' : 'جاري الترجمة...';
            renderMsgs();
            fetchClientWithTimeout('/api/ai/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: m.text, targetLang }) }, 4000)
                .then(r => r.json())
                .then(data => { translationsByMsgId[msgId] = (data && data.translated) || m.text; renderMsgs(); })
                .catch(() => {});
        }

        function polishComposerEnglish() {
            const inp = document.getElementById('msg-box-input');
            if (!inp || !inp.value.trim()) return;
            const raw = inp.value.trim();
            const mode = (/[\u0600-\u06FF]/.test(raw) && !/[a-zA-Z]{3,}/.test(raw)) ? 'polish_ar' : 'polish_en';
            fetchClientWithTimeout('/api/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: raw, mode }) }, 4000)
                .then(r => r.json())
                .then(data => { if (data && data.reply) { inp.value = data.reply; autoResizeComposer(inp); } })
                .catch(() => {});
        }

        function applySmartReplySuggestion(replyText) {
            const inp = document.getElementById('msg-box-input');
            if (inp) { inp.value = replyText; autoResizeComposer(inp); inp.focus(); }
        }

        function renderSmartRepliesBar(suggestions) {
            const bar = document.getElementById('smart-replies-bar');
            const chips = document.getElementById('smart-replies-chips');
            if (!bar || !chips) return;
            const list = Array.isArray(suggestions) ? suggestions.filter(Boolean).slice(0, 3) : [];
            if (!list.length) { bar.classList.add('hidden'); return; }
            chips.innerHTML = list.map(txt => '<button type="button" onclick="applySmartReplySuggestion(\\'' + escapeJsSingle(txt) + '\\')" class="bg-[#1c3440] border border-[#2d5363] text-[#e6eff2] px-2.5 py-1 rounded-full whitespace-nowrap shrink-0">' + escapeHtml(txt) + '</button>').join('');
            bar.classList.remove('hidden');
        }

        function requestSmartRepliesForThread() {
            const list = getThreadMap()[currentPeer] || [];
            const lastIn = [...list].reverse().find(m => m && m.from === 'them' && m.text);
            fetchClientWithTimeout('/api/ai/smart-replies', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lastMessage: lastIn ? lastIn.text : '', context: list.length ? (list[list.length - 1].text || '') : '' }) }, 4000)
                .then(r => r.json())
                .then(data => { if (data && Array.isArray(data.replies)) renderSmartRepliesBar(data.replies); })
                .catch(() => {});
        }

        function summarizeCurrentThreadAi() {
            if (!currentPeer) return copyStringToClipboard('', 'اختر محادثة أولاً');
            const list = getThreadMap()[currentPeer] || [];
            const peerLabel = resolveContactName(currentPeer) || currentPeer;
            setPane('ai');
            const log = document.getElementById('ai-log');
            const id = 'sum-' + Date.now();
            if (log) { log.innerHTML += '<div id="' + id + '" class="bg-[#17242d] border border-[#2c5c53] text-[#8fd8c7] px-3 py-2 rounded-xl">جاري التلخيص...</div>'; log.scrollTop = log.scrollHeight; }
            fetchClientWithTimeout('/api/ai/summarize', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ peerLabel, messages: list.slice(-40) }) }, 5000)
                .then(r => r.json())
                .then(data => { const el = document.getElementById(id); if (el) el.innerHTML = '<b class="text-[#7ad7be]">تلخيص (' + escapeHtml(peerLabel) + '):</b><div class="mt-1">' + escapeHtml((data && data.summary) || '') + '</div>'; })
                .catch(() => {});
        }

        function onFilePicked(ev) {
            const file = ev && ev.target && ev.target.files && ev.target.files[0];
            if (!file) return;
            if (!currentPeer) currentPeer = '88888888';
            const reader = new FileReader();
            reader.onload = e => {
                const msgObj = {
                    id: 'msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: 'me', senderId: activeAcct, senderName: resolveContactName(activeAcct),
                    kind: /^image\//i.test(file.type || '') ? 'image' : (/^audio\//i.test(file.type || '') ? 'audio' : 'file'),
                    fileName: file.name, fileData: String(e.target.result || ''),
                    time: formatTimeShort(Date.now()), ts: Date.now()
                };
                appendMsgToThread(currentPeer, msgObj);
                dispatchMsgToPeerOrGroup(currentPeer, msgObj);
            };
            reader.readAsDataURL(file);
            ev.target.value = '';
        }

        function toggleVoiceRecording() {
            if (mediaRecorderInstance && mediaRecorderInstance.state === 'recording') finishVoiceRecordingAndSend();
            else startVoiceRecording();
        }
        function startVoiceRecording() {
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') return copyStringToClipboard('', 'التسجيل الصوتي غير مدعوم');
            if (!currentPeer) currentPeer = '88888888';
            voiceRecordCancelled = false; audioRecordChunks = []; voiceRecSeconds = 0;
            navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
                audioRecordStream = stream;
                const rec = new MediaRecorder(stream);
                mediaRecorderInstance = rec;
                rec.ondataavailable = e => { if (e.data && e.data.size > 0) audioRecordChunks.push(e.data); };
                rec.onstop = () => {
                    clearInterval(voiceRecInterval);
                    const bar = document.getElementById('voice-rec-bar'); if (bar) bar.classList.add('hidden');
                    if (audioRecordStream) { audioRecordStream.getTracks().forEach(t => t.stop()); audioRecordStream = null; }
                    if (voiceRecordCancelled || !audioRecordChunks.length) return;
                    const reader = new FileReader();
                    reader.onload = ev => {
                        const msgObj = { id: 'msg-' + Date.now(), from: 'me', senderId: activeAcct, senderName: resolveContactName(activeAcct), kind: 'audio', fileName: 'voice.webm', fileData: String(ev.target.result || ''), time: formatTimeShort(Date.now()), ts: Date.now() };
                        appendMsgToThread(currentPeer, msgObj);
                        dispatchMsgToPeerOrGroup(currentPeer, msgObj);
                    };
                    reader.readAsDataURL(new Blob(audioRecordChunks, { type: rec.mimeType || 'audio/webm' }));
                };
                rec.start();
                const bar = document.getElementById('voice-rec-bar'); if (bar) bar.classList.remove('hidden');
                voiceRecInterval = setInterval(() => { voiceRecSeconds += 1; const tEl = document.getElementById('voice-rec-timer'); if (tEl) tEl.textContent = formatSecondsTimer(voiceRecSeconds); }, 1000);
            }).catch(() => {});
        }
        function cancelVoiceRecording() { voiceRecordCancelled = true; if (mediaRecorderInstance && mediaRecorderInstance.state === 'recording') mediaRecorderInstance.stop(); }
        function finishVoiceRecordingAndSend() { voiceRecordCancelled = false; if (mediaRecorderInstance && mediaRecorderInstance.state === 'recording') mediaRecorderInstance.stop(); }

        function openDeleteMsgModal(msgId) { pendingDeleteMsgId = msgId; const m = document.getElementById('delete-msg-modal'); if (m) m.classList.remove('hidden'); }
        function closeDeleteMsgModal() { pendingDeleteMsgId = null; const m = document.getElementById('delete-msg-modal'); if (m) m.classList.add('hidden'); }
        function confirmDeleteMessage(scope) {
            const msgId = pendingDeleteMsgId;
            closeDeleteMsgModal();
            if (!msgId || !currentPeer) return;
            const m = (getThreadMap()[currentPeer] || []).find(item => item && item.id === msgId);
            if (m) { m.deleted = true; m.text = ''; m.fileData = ''; }
            if (scope === 'everyone') sendWsPacket({ type: 'delete_msg', from: activeAcct, to: currentPeer, msgId });
            persistState(); renderMsgs();
        }
        function clearThreadMsgs() { if (!currentPeer) return; getThreadMap()[currentPeer] = []; persistState(); renderMsgs(); }

        function renderMsgs() {
            const box = document.getElementById('msgs-box');
            if (!box) return;
            const list = getThreadMap()[currentPeer] || [];
            const q = normalizeStr((document.getElementById('peer-input') || {}).value || '');
            const filtered = list.filter(m => m && (m.deleted || !q || normalizeStr(m.text || '').indexOf(q) !== -1));
            if (!filtered.length) { box.innerHTML = '<div class="text-center text-xs text-[#8fa6b3] py-10">لا توجد رسائل في هذه المحادثة بعد.</div>'; return; }
            box.innerHTML = filtered.map(m => {
                const isMe = m.from === 'me';
                const cls = isMe ? 'bg-[#1a3c47] border border-[#2c5d6b] text-[#eef6f8] mr-auto' : 'bg-[#17242d] border border-[#253845] text-[#e6eff2] ml-auto';
                if (m.deleted) return '<div class="max-w-[82%] ' + cls + ' px-3.5 py-2 rounded-2xl text-xs italic text-[#9eb3be]">تم حذف هذه الرسالة نهائياً</div>';
                let body = '';
                if (m.kind === 'image' && m.fileData) body += '<img src="' + m.fileData + '" class="max-w-[220px] rounded-xl mb-1">';
                else if (m.kind === 'audio' && m.fileData) body += '<audio controls src="' + m.fileData + '" class="w-56 max-w-full my-1"></audio>';
                if (m.text) body += '<div class="whitespace-pre-wrap break-words">' + escapeHtml(m.text) + '</div>';
                const tr = translationsByMsgId[m.id] ? '<div class="mt-1 bg-[#121d24] text-[#8fd8c7] px-2.5 py-1 rounded-lg text-[11px]">' + escapeHtml(translationsByMsgId[m.id]) + '</div>' : '';
                const sid = escapeJsSingle(m.id);
                return '<div class="max-w-[84%] ' + cls + ' px-3.5 py-2 rounded-2xl text-xs">' + body + tr +
                    '<div class="flex items-center justify-between gap-2 mt-1 pt-1 border-t border-white/5 text-[10px] text-[#9eb3be]">' +
                        '<span class="font-mono">' + escapeHtml(m.time || '') + '</span>' +
                        '<div class="flex gap-2">' +
                            '<button type="button" onclick="setReplyTarget(\\'' + sid + '\\')" class="hover:text-[#8fd8c7]">رد</button>' +
                            (m.text ? '<button type="button" onclick="translateChatMessage(\\'' + sid + '\\')" class="hover:text-[#8fd8c7]">ترجمة</button>' : '') +
                            '<button type="button" onclick="openDeleteMsgModal(\\'' + sid + '\\')" class="hover:text-[#e698a0]">حذف</button>' +
                        '</div>' +
                    '</div>' +
                '</div>';
            }).join('');
            box.scrollTop = box.scrollHeight;
        }

        function setWsStatus(online, txt) {
            const dot = document.getElementById('ws-dot');
            const lbl = document.getElementById('ws-label');
            const dict = SANAD_I18N[sanadUiLang] || SANAD_I18N.ar;
            if (dot) dot.className = online ? 'w-2 h-2 rounded-full calm-sage-dot shrink-0' : 'w-2 h-2 rounded-full bg-[#e0bd78] shrink-0';
            if (lbl) { lbl.textContent = txt || (online ? dict.wsOnline : dict.wsReconnecting); lbl.className = online ? 'calm-sage-text font-semibold truncate' : 'text-[#e0bd78] font-semibold truncate'; }
        }

        function sendWsPacket(packet) {
            if (!packet || typeof packet !== 'object') return;
            if (!packet.from) packet.from = activeAcct;
            const encoded = JSON.stringify(packet);
            if (ws && ws.readyState === 1) { try { ws.send(encoded); return; } catch (e) {} }
            fetchClientWithTimeout('/api/sync/push', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: encoded }, 2500).catch(() => {});
        }

        function syncPresenceNow() {
            sendWsPacket({ type: 'register_ids', activeId: activeAcct, ids: Array.from(new Set(myAccts.concat([activeAcct]).map(cleanIdValue).filter(Boolean))), blockedIds: Array.from(blockedIdsSet) });
        }

        function handleIncomingSignalOrMessage(data) {
            if (!data || typeof data !== 'object') return;
            if (data.eventId) { if (seenEventIds.has(data.eventId)) return; seenEventIds.add(data.eventId); }
            if (typeof data.cursor === 'number' && data.cursor > lastSyncCursor) { lastSyncCursor = data.cursor; persistState(); }
            if (data.type === 'online_users' && Array.isArray(data.ids)) { onlinePeers = new Set(data.ids.map(normalizeStr).filter(Boolean)); renderPresence(); renderPeerHeader(); return; }
            if (data.from && isPeerBlocked(data.from)) return;
            if (data.type === 'chat_msg' && data.msg) {
                const senderId = cleanIdValue(data.from);
                appendMsgToThread(data.groupId ? cleanIdValue(data.groupId) : senderId, Object.assign({}, data.msg, { from: 'them', senderId, senderName: data.senderName || resolveContactName(senderId) || senderId }));
            } else if (data.type === 'delete_msg' && data.msgId) {
                const tMap = getThreadMap();
                Object.keys(tMap).forEach(k => (tMap[k] || []).forEach(item => { if (item && item.id === data.msgId) { item.deleted = true; item.text = ''; } }));
                persistState(); renderMsgs();
            } else if (data.type === 'call_offer' || data.type === 'call_answer' || data.type === 'call_ice' || data.type === 'call_end') {
                handleCallSignalingPacket(data);
            }
        }

        function pollSyncEventsOnce() {
            if (pollInFlight) return;
            pollInFlight = true;
            const idsParam = encodeURIComponent(Array.from(new Set(myAccts.concat([activeAcct]))).join(','));
            fetchClientWithTimeout('/api/sync/poll?since=' + lastSyncCursor + '&ids=' + idsParam, { cache: 'no-store' }, 2500)
                .then(r => r.json())
                .then(res => {
                    if (res && Array.isArray(res.onlineIds)) { onlinePeers = new Set(res.onlineIds.map(normalizeStr).filter(Boolean)); renderPresence(); renderPeerHeader(); }
                    if (res && Array.isArray(res.events)) res.events.forEach(handleIncomingSignalOrMessage);
                })
                .catch(() => {})
                .finally(() => { pollInFlight = false; });
        }

        function connectWs() {
            if (reconnectTimer) clearTimeout(reconnectTimer);
            try { ws = new WebSocket((location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + location.host); } catch (e) { setWsStatus(false); reconnectTimer = setTimeout(connectWs, 3000); return; }
            ws.onopen = () => { setWsStatus(true); syncPresenceNow(); pollSyncEventsOnce(); };
            ws.onmessage = ev => { try { handleIncomingSignalOrMessage(JSON.parse(ev.data)); } catch (e) {} };
            ws.onclose = () => { setWsStatus(false); reconnectTimer = setTimeout(connectWs, 3000); };
            ws.onerror = () => setWsStatus(false);
        }

        function reconnectNow() { setWsStatus(false, 'جاري إعادة الربط...'); try { if (ws) ws.close(); } catch (e) {} connectWs(); pollSyncEventsOnce(); }

        function setCallStatusText(txt) { const el = document.getElementById('call-status-msg'); if (el) el.textContent = txt; }
        function startCallTimer() { clearInterval(callDurationTimer); callSeconds = 0; callDurationTimer = setInterval(() => { callSeconds += 1; const t = document.getElementById('call-timer-el'); if (t) t.textContent = formatSecondsTimer(callSeconds); }, 1000); }
        function cleanupCallMediaAndPeer() {
            clearInterval(callDurationTimer);
            if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
            if (pc) { try { pc.close(); } catch (e) {} pc = null; }
            pendingOfferData = null; pendingIceCandidates = []; activeCallPeerId = null;
        }
        function createPeerConnectionInstance(peerId) {
            const conn = new RTCPeerConnection(ICE_SERVERS);
            if (localStream) localStream.getTracks().forEach(track => conn.addTrack(track, localStream));
            conn.onicecandidate = ev => { if (ev.candidate && peerId) sendWsPacket({ type: 'call_ice', from: activeAcct, to: peerId, candidate: ev.candidate }); };
            conn.ontrack = ev => {
                const stream = ev.streams && ev.streams[0];
                if (!stream) return;
                if (activeCallMode === 'video') { const rVid = document.getElementById('remote-video-el'); if (rVid) { rVid.srcObject = stream; rVid.classList.remove('hidden'); } }
                else { const rAud = document.getElementById('remote-audio-el'); if (rAud) rAud.srcObject = stream; }
            };
            conn.onconnectionstatechange = () => { if (conn.connectionState === 'connected') { setCallStatusText('متصل الآن'); startCallTimer(); } };
            return conn;
        }
        function launchCall(mode, explicitTarget) {
            const target = cleanIdValue(explicitTarget || currentPeer);
            if (!target) return copyStringToClipboard('', 'اختر أو أدخل معرّفاً للاتصال');
            cleanupCallMediaAndPeer();
            activeCallPeerId = target; activeCallMode = mode === 'video' ? 'video' : 'audio';
            const modal = document.getElementById('call-modal');
            const titleEl = document.getElementById('call-peer-title');
            if (titleEl) titleEl.textContent = resolveContactName(target) || formatCodeForDisplay(target);
            if (modal) modal.classList.remove('hidden');
            navigator.mediaDevices.getUserMedia({ audio: true, video: activeCallMode === 'video' }).then(stream => {
                localStream = stream;
                pc = createPeerConnectionInstance(target);
                return pc.createOffer();
            }).then(offer => pc.setLocalDescription(offer).then(() => offer)).then(offer => {
                sendWsPacket({ type: 'call_offer', from: activeAcct, to: target, mode: activeCallMode, offer });
            }).catch(() => setCallStatusText('تعذر الوصول للوسائط'));
        }
        function answerCall() {
            if (!pendingOfferData || !pendingOfferData.from) return;
            const callerId = cleanIdValue(pendingOfferData.from);
            document.getElementById('accept-btn').classList.add('hidden');
            navigator.mediaDevices.getUserMedia({ audio: true, video: pendingOfferData.mode === 'video' }).then(stream => {
                localStream = stream;
                pc = createPeerConnectionInstance(callerId);
                return pc.setRemoteDescription(new RTCSessionDescription(pendingOfferData.offer));
            }).then(() => { pendingIceCandidates.forEach(c => pc.addIceCandidate(new RTCIceCandidate(c)).catch(() => {})); pendingIceCandidates = []; return pc.createAnswer(); })
            .then(ans => pc.setLocalDescription(ans).then(() => ans))
            .then(ans => { startCallTimer(); sendWsPacket({ type: 'call_answer', from: activeAcct, to: callerId, answer: ans }); }).catch(() => {});
        }
        function toggleMuteTrack() { if (!localStream) return; micMuted = !micMuted; localStream.getAudioTracks().forEach(t => { t.enabled = !micMuted; }); }
        function endActiveCall() {
            const p = activeCallPeerId || (pendingOfferData && pendingOfferData.from);
            if (p) sendWsPacket({ type: 'call_end', from: activeAcct, to: p });
            cleanupCallMediaAndPeer();
            const m = document.getElementById('call-modal'); if (m) m.classList.add('hidden');
        }
        function handleCallSignalingPacket(data) {
            if (data.type === 'call_offer') {
                pendingOfferData = data; activeCallPeerId = cleanIdValue(data.from);
                const m = document.getElementById('call-modal'); if (m) m.classList.remove('hidden');
                const b = document.getElementById('accept-btn'); if (b) b.classList.remove('hidden');
                setCallStatusText('مكالمة واردة...');
            } else if (data.type === 'call_answer' && pc && data.answer) {
                pc.setRemoteDescription(new RTCSessionDescription(data.answer)).then(() => startCallTimer()).catch(() => {});
            } else if (data.type === 'call_ice' && data.candidate) {
                if (pc && pc.remoteDescription) pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(() => {});
                else pendingIceCandidates.push(data.candidate);
            } else if (data.type === 'call_end') {
                cleanupCallMediaAndPeer();
                const m = document.getElementById('call-modal'); if (m) m.classList.add('hidden');
            }
        }
        function onCallDialInput() {
            const val = cleanIdValue((document.getElementById('call-input') || {}).value || '');
            const prev = document.getElementById('call-resolved-preview');
            if (prev) prev.textContent = val ? ('المستهدف: ' + (resolveContactName(val) || formatCodeForDisplay(val))) : '';
        }
        function startDialedCall(mode) {
            const val = cleanIdValue((document.getElementById('call-input') || {}).value || '');
            if (!val) return copyStringToClipboard('', 'أدخل الكود أو الرقم أولاً');
            currentPeer = val; persistState(); launchCall(mode, val);
        }

        function askSanadAI(mode) {
            const inp = document.getElementById('ai-q');
            const log = document.getElementById('ai-log');
            const q = inp ? inp.value.trim() : '';
            if (!q) return;
            if (inp) inp.value = '';
            const id = 'ai-' + Date.now();
            if (log) { log.innerHTML += '<div class="bg-[#1b3642] text-white px-3 py-1.5 rounded-xl">أنت: ' + escapeHtml(q) + '</div><div id="' + id + '" class="bg-[#17242d] text-[#8fd8c7] px-3 py-2 rounded-xl">جاري المعالجة...</div>'; log.scrollTop = log.scrollHeight; }
            fetchClientWithTimeout('/api/ai/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: q, mode: mode || 'chat' }) }, 5500)
                .then(r => r.json())
                .then(data => { const el = document.getElementById(id); if (el) el.innerHTML = '<b class="text-[#7ad7be]">سند AI:</b> ' + escapeHtml((data && data.reply) || ''); })
                .catch(() => {});
        }

        loadState();
        const initialHashTab = (location.hash || '').replace(/^#tab-/, '');
        applySanadPaneDisplay(SANAD_TAB_LABELS[initialHashTab] ? initialHashTab : 'chats');
        renderActiveHeaderAcct(); renderAccts(); renderPresence(); renderBlockedList(); renderGroupsList();
        renderGroupsMarketTicker(window.__sanadLatestMarketItems); renderQuickChips(); renderPeerHeader(); renderMsgs();
        renderBackupHistoryList(); syncNotificationBadge(); syncRadioUi(); autoDetectCountryDialCode();
        loadRealPrayerSchedule(); refreshWeatherAndMarine(); refreshGroupsMarketTicker(false);
        connectWs(); pollSyncEventsOnce(); checkForSystemUpdate(false);

        setInterval(pollSyncEventsOnce, 2500);
        setInterval(checkRealAutoSchedule, 15000);
        setInterval(() => checkForSystemUpdate(false), 60000);
    </script>
</body>
</html>
`;

function resolveLocalMediaFile(pathname) {
    const cleanPath = decodeURIComponent(String(pathname || '').split('?')[0]);
    if (!cleanPath.startsWith('/')) return null;
    const rel = cleanPath.replace(/^\/+/, '');
    if (!rel || rel.includes('..')) return null;
    const ext = path.extname(rel).toLowerCase();
    if (!MEDIA_MIME_TYPES[ext]) return null;
    const rootDir = path.resolve(__dirname);
    const fullPath = path.resolve(rootDir, rel);
    if (!fullPath.startsWith(rootDir + path.sep)) return null;
    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) return null;
    return { fullPath, mimeType: MEDIA_MIME_TYPES[ext] };
}

function sendJsonResponse(res, statusCode, obj) {
    res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(obj));
}

const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    if (pathname === '/health' || pathname === '/healthz') {
        return sendJsonResponse(res, 200, { ok: true, status: 'healthy', version: APP_VERSION, service: SYSTEM_SCIENTIFIC_NAME, onlineCount: getOnlineIdsList().length });
    }
    if (pathname === '/api/system-version') {
        return sendJsonResponse(res, 200, { ok: true, version: APP_VERSION, scientificName: SYSTEM_SCIENTIFIC_NAME, otpTtlSeconds: Math.max(60, Math.floor(OTP_TTL_MS / 1000)), maxQuotaPer24h: MAX_CODES_PER_REQUESTER_24H });
    }
    if (pathname === '/api/markets/ticker') return sendJsonResponse(res, 200, await getMarketsTickerPayload());
    if (pathname === '/api/detect-country') return sendJsonResponse(res, 200, await detectCountryDialCode(req));
    if (pathname === '/api/prayer-times') return sendJsonResponse(res, 200, await fetchPrayerScheduleSmart(parsedUrl.searchParams.get('lat') || '12.7855', parsedUrl.searchParams.get('lon') || '45.0187', parsedUrl.searchParams.get('method') || '4'));
    if (pathname === '/api/weather-marine') return sendJsonResponse(res, 200, await fetchWeatherAndMarineData(parsedUrl.searchParams.get('lat') || '12.5833', parsedUrl.searchParams.get('lon') || '43.3333'));

    if (pathname === '/api/blocklist' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            (Array.isArray(body.ownerIds) && body.ownerIds.length ? body.ownerIds : [body.from]).forEach(oid => setUserBlockSetServer(oid, body.blockedIds));
            return sendJsonResponse(res, 200, { ok: true });
        } catch (err) {
            return sendJsonResponse(res, err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, { ok: false });
        }
    }

    if (pathname === '/api/sync/push' && req.method === 'POST') {
        try {
            processIncomingPacket(await readJsonBody(req), null);
            return sendJsonResponse(res, 200, { ok: true, cursor: eventCursor });
        } catch (err) {
            return sendJsonResponse(res, err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, { ok: false });
        }
    }

    if (pathname === '/api/sync/poll') {
        const since = Math.max(0, Number(parsedUrl.searchParams.get('since')) || 0);
        const myIds = String(parsedUrl.searchParams.get('ids') || '').split(',').map(normIdServer).filter(Boolean);
        touchPresenceIds(myIds);
        const mySet = new Set(myIds);
        const matched = syncEvents.filter(ev => ev && typeof ev.cursor === 'number' && ev.cursor > since && !(ev.from && ev.to && isBlockedServer(ev.from, ev.to)) && (ev.to ? mySet.has(normIdServer(ev.to)) : Boolean(ev.broadcast)));
        return sendJsonResponse(res, 200, { ok: true, cursor: eventCursor, onlineIds: getOnlineIdsList(), events: matched.slice(-200) });
    }

    if (pathname === '/api/codes/generate' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const quotaRes = checkAndConsumeQuota(normIdServer(body.requester || getClientIp(req) || 'guest'), verifyAdminSecretPin(body.adminPin));
            if (!quotaRes.allowed) return sendJsonResponse(res, 429, { ok: false, message: quotaRes.reason });
            return sendJsonResponse(res, 200, { ok: true, code: generateControlled88CodeServer(normIdServer(body.requester || 'guest'), false), remaining24h: quotaRes.remaining });
        } catch (err) {
            return sendJsonResponse(res, err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 500, { ok: false, message: 'تعذر توليد الكود.' });
        }
    }

    if (pathname === '/api/codes/assign-special' && req.method === 'POST') {
        try {
            return sendJsonResponse(res, 200, assignSilentSpecialBinding(await readJsonBody(req)));
        } catch (err) {
            return sendJsonResponse(res, err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, { ok: false });
        }
    }

    if (pathname === '/api/invites/dispatch' && req.method === 'POST') {
        try {
            return sendJsonResponse(res, 200, await dispatchAutoInviteAndCode(await readJsonBody(req)));
        } catch (err) {
            return sendJsonResponse(res, err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, { ok: false });
        }
    }

    if (pathname === '/api/auth/request-code' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const phone = toWesternDigitsServer(body.phone || '').trim();
            if (!phone || phone.replace(/\D/g, '').length < 6) return sendJsonResponse(res, 400, { ok: false, message: 'رقم الجوال غير صالح.' });
            const code = String(crypto.randomInt(100000, 1000000));
            pendingVerifications.set(normIdServer(phone), { codeHash: hashOtpCode(code), expiresAt: Date.now() + OTP_TTL_MS, attempts: 0 });
            const info = await dispatchSanadPhoneOtp({ phone, channel: body.channel || 'sms', code, joinUrl: body.joinUrl || '' });
            return sendJsonResponse(res, 200, { ok: true, ttlSeconds: Math.max(60, Math.floor(OTP_TTL_MS / 1000)), channel: info.channel, deliveredViaGateway: info.deliveredViaGateway, guidanceText: info.guidanceText });
        } catch (err) {
            return sendJsonResponse(res, err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, { ok: false, message: 'تعذر إرسال الرمز.' });
        }
    }

    if (pathname === '/api/auth/verify-code' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const phone = toWesternDigitsServer(body.phone || '').trim();
            const submittedCode = toWesternDigitsServer(body.code || '').trim();
            const key = normIdServer(phone);
            const rec = pendingVerifications.get(key);
            if (!rec) return sendJsonResponse(res, 400, { ok: false, message: 'لا يوجد طلب تحقق نشط.' });
            if (Date.now() > rec.expiresAt) {
                pendingVerifications.delete(key);
                return sendJsonResponse(res, 400, { ok: false, message: 'انتهت صلاحية الرمز.' });
            }
            if (rec.attempts >= OTP_MAX_ATTEMPTS) {
                pendingVerifications.delete(key);
                return sendJsonResponse(res, 429, { ok: false, message: 'تم تجاوز الحد الأقصى لمحاولات التحقق.' });
            }
            rec.attempts += 1;
            if (hashOtpCode(submittedCode) !== rec.codeHash) {
                if (rec.attempts >= OTP_MAX_ATTEMPTS) pendingVerifications.delete(key);
                return sendJsonResponse(res, 400, { ok: false, message: 'الرمز غير صحيح.' });
            }
            pendingVerifications.delete(key);
            return sendJsonResponse(res, 200, { ok: true, phone });
        } catch (err) {
            return sendJsonResponse(res, err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400, { ok: false, message: 'تعذر التحقق.' });
        }
    }

    if (pathname === '/api/ai/chat' && req.method === 'POST') {
        try { const b = await readJsonBody(req); return sendJsonResponse(res, 200, { ok: true, reply: await generateAiAssistantReply(b.prompt || '', b.mode || 'chat') }); } catch (err) { return sendJsonResponse(res, 400, { ok: false }); }
    }
    if (pathname === '/api/ai/summarize' && req.method === 'POST') {
        try { const b = await readJsonBody(req); return sendJsonResponse(res, 200, { ok: true, summary: await summarizeConversationSmart(b.messages || [], b.peerLabel || '') }); } catch (err) { return sendJsonResponse(res, 400, { ok: false }); }
    }
    if (pathname === '/api/ai/smart-replies' && req.method === 'POST') {
        try { const b = await readJsonBody(req); return sendJsonResponse(res, 200, { ok: true, replies: await generateSmartRepliesSmart(b.lastMessage || '', b.context || '') }); } catch (err) { return sendJsonResponse(res, 400, { ok: false }); }
    }
    if (pathname === '/api/ai/translate' && req.method === 'POST') {
        try { const b = await readJsonBody(req); return sendJsonResponse(res, 200, { ok: true, translated: await translateTextSmart(b.text || '', b.targetLang || 'en') }); } catch (err) { return sendJsonResponse(res, 400, { ok: false }); }
    }

    if (pathname === '/manifest.json') { res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(manifestPayload); }
    if (pathname === '/sw.js') { res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(swContent); }
    if (pathname === '/sanad-radio.m3u') { res.writeHead(200, { 'Content-Type': 'audio/x-mpegurl; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end(buildDynamicM3uContent()); }

    if (pathname === '/icon.svg' || pathname === '/icon-192.png' || pathname === '/icon-512.png' || pathname === '/apple-touch-icon.png' || pathname === '/apple-touch-icon-precomposed.png') {
        const asset = getIconAssetForRoute(pathname);
        res.writeHead(200, { 'Content-Type': asset.mimeType, 'Cache-Control': 'public, max-age=86400' });
        return res.end(asset.buffer);
    }

    const mediaFile = resolveLocalMediaFile(pathname);
    if (mediaFile) {
        const stat = fs.statSync(mediaFile.fullPath);
        res.writeHead(200, { 'Content-Length': stat.size, 'Accept-Ranges': 'bytes', 'Content-Type': mediaFile.mimeType });
        return fs.createReadStream(mediaFile.fullPath).pipe(res);
    }

    if (pathname === '/' || pathname === '/index.html') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, no-cache, must-revalidate' });
        return res.end(htmlContent);
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
});

wss = new WebSocketServer({ server });
wss.on('connection', wsClient => {
    wsClient._sanadIds = new Set();
    wsClient.on('message', rawMsg => { try { processIncomingPacket(JSON.parse(String(rawMsg || '')), wsClient); } catch (e) {} });
    wsClient.on('close', () => {
        if (wsClient._sanadIds && wsClient._sanadIds.size > 0) {
            wsClient._sanadIds.forEach(id => {
                const s = presenceMap.get(id);
                if (s) { s.delete(wsClient); if (s.size === 0) { presenceMap.delete(id); lastSeenMap.set(id, Date.now()); } }
            });
            broadcastOnlineUsersWs();
        }
    });
});

function shutdownGracefully() {
    clearInterval(periodicSaveInterval);
    if (saveStateTimer) clearTimeout(saveStateTimer);
    persistServerStateToDisk();
    try { if (wss) wss.close(); } catch (e) {}
    try { server.close(() => process.exit(0)); } catch (e) { process.exit(0); }
    setTimeout(() => process.exit(0), 1500);
}

process.on('SIGTERM', shutdownGracefully);
process.on('SIGINT', shutdownGracefully);

server.listen(PORT, () => {
    console.log(`${SYSTEM_SCIENTIFIC_NAME} v${APP_VERSION} running on port ${PORT}`);
});
