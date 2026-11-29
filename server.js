const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

// ============================================================================
// 1. الإعدادات والثوابت العامة للمنظومة (تشغيل متواصل 24/7 + مهلة تحقق دقيقة كاملة)
// ============================================================================
const APP_VERSION = '13.3.2';
const PORT = Number(process.env.PORT) || 3000;
const ICON_BG_HEX = '#134e5e';
const SYSTEM_SCIENTIFIC_NAME = 'منظومة سند الذكية الموزّعة للاتصال الفوري والرصد الرقمي';
const SYSTEM_SCIENTIFIC_NAME_EN = 'Sanad Distributed Smart System for Instant Comms & Digital Monitoring';
const STATE_FILE_PATH = process.env.SANAD_STATE_FILE || path.join(__dirname, 'sanad-state.json');
const UPLOADS_DIR = process.env.SANAD_UPLOADS_DIR || path.join(__dirname, 'sanad-uploads');
const LOCAL_RADIO_URL = process.env.SANAD_LOCAL_RADIO_URL || '/sanad-radio-promo.mp3';
const ONLINE_GRACE_MS = 30000;
const MAX_REQUEST_BODY_BYTES = 16 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024;
const AUTO_WELCOME_SUBSCRIPTION_MSG = 'شكراً لاشتراككم آلي';

// ضوابط الأكواد والمهلة الزمنية:
const RANGE_1_100_SHARED_CODE = String(process.env.SANAD_RANGE_1_100_CODE || '0088').trim();
const ADMIN_SECRET_PIN = String(process.env.SANAD_ADMIN_PIN || 'SANAD-ADMIN-0088').trim();
const MAX_CODES_PER_REQUESTER_24H = 5;
const MAX_ADMIN_CODES_PER_24H = 25;
const GENERATE_COOLDOWN_MS = 4000;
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
    '.mp4': 'video/mp4'
};

const REPO_STATIC_MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.svg': 'image/svg+xml; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.m3u': 'audio/x-mpegurl; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8'
};

const SAFE_UPLOAD_MIME_BY_EXT = {
    '.pdf': 'application/pdf',
    '.txt': 'text/plain; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.md': 'text/markdown; charset=utf-8',
    '.log': 'text/plain; charset=utf-8',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.ppt': 'application/vnd.powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp3': 'audio/mpeg',
    '.m4a': 'audio/mp4',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.webm': 'audio/webm',
    '.zip': 'application/zip'
};

try {
    if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
} catch (e) {
    console.warn('Uploads directory warning:', e && e.message ? e.message : e);
}

let getIconAssetForRoute = (routePath) => {
    const candidatePngs = [
        path.join(__dirname, 'sanad-icon.png'),
        path.join(__dirname, 'storage', 'sanad-icon.png'),
        path.join(__dirname, 'assets', 'sanad-icon.png')
    ];
    for (const p of candidatePngs) {
        try {
            if (fs.existsSync(p) && fs.statSync(p).isFile()) {
                return {
                    mimeType: 'image/png',
                    buffer: fs.readFileSync(p)
                };
            }
        } catch (e) {}
    }
    const candidateSvg = path.join(__dirname, 'sanad-icon.svg');
    if (routePath === '/icon.svg') {
        try {
            if (fs.existsSync(candidateSvg) && fs.statSync(candidateSvg).isFile()) {
                return {
                    mimeType: 'image/svg+xml; charset=utf-8',
                    buffer: fs.readFileSync(candidateSvg)
                };
            }
        } catch (e) {}
    }
    return {
        mimeType: 'image/svg+xml; charset=utf-8',
        buffer: Buffer.from(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#186878"/><stop offset="100%" stop-color="#114654"/></linearGradient></defs><rect width="128" height="128" rx="28" fill="url(#g)"/><text x="64" y="84" text-anchor="middle" font-size="58" fill="#eefaf8" font-family="sans-serif">س</text></svg>'
        )
    };
};

try {
    const iconMod = require('./sanad-icon-assets');
    if (iconMod && typeof iconMod.getIconAssetForRoute === 'function') {
        const prevFn = getIconAssetForRoute;
        getIconAssetForRoute = (r) => {
            try {
                const res = iconMod.getIconAssetForRoute(r);
                if (res && res.buffer && res.buffer.length > 0) return res;
            } catch (e) {}
            return prevFn(r);
        };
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

function sanitizeAttachmentFileName(rawName) {
    const cleaned = path.basename(String(rawName || 'document.pdf'))
        .replace(/[\r\n"\\]/g, '_')
        .replace(/[^\w.\-\u0600-\u06FF ()]/g, '_')
        .trim();
    return cleaned.slice(0, 120) || 'document.pdf';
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
            const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
            totalBytes += buf.length;
            if (totalBytes > maxBytes) {
                settled = true;
                req.destroy();
                reject(new Error('PAYLOAD_TOO_LARGE'));
                return;
            }
            raw += buf.toString('utf8');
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

function sendJson(res, statusCode, payload) {
    if (res.headersSent) return;
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store'
    });
    res.end(JSON.stringify(payload));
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

function buildDynamicPlaylistJsContent() {
    const tracks = [
        { id: 'promo', title: 'برومو إذاعة سند AI - البث المباشر', url: LOCAL_RADIO_URL || '/sanad-radio-promo.mp3' },
        ...SANAD_EXTRA_TRACKS
    ];
    return `window.SANAD_RADIO_PLAYLIST = { tracks: ${escapeForHtmlScript(JSON.stringify(tracks))} };\n`;
}

function getClientIp(req) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
        return xff.split(',')[0].trim();
    }
    return (req.socket && req.socket.remoteAddress) || '';
}

function resolveSafeMediaFilePath(pathname) {
    const decoded = decodeURIComponent(pathname || '');
    const stripped = decoded.replace(/^\/+/, '');
    const resolvedRoot = path.resolve(__dirname);
    const resolvedTarget = path.resolve(resolvedRoot, stripped);
    if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) {
        return null;
    }
    return resolvedTarget;
}

function resolveRepoCompanionFile(pathname) {
    const safePath = resolveSafeMediaFilePath(pathname);
    if (!safePath) return null;
    const ext = path.extname(safePath).toLowerCase();
    if (!REPO_STATIC_MIME_TYPES[ext]) return null;
    try {
        if (fs.existsSync(safePath) && fs.statSync(safePath).isFile()) {
            return {
                filePath: safePath,
                mimeType: REPO_STATIC_MIME_TYPES[ext]
            };
        }
    } catch (e) {}
    return null;
}

function resolveSafeUploadFileById(rawFileId) {
    const safeId = String(rawFileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeId || !fs.existsSync(UPLOADS_DIR)) return null;
    const files = fs.readdirSync(UPLOADS_DIR);
    const match = files.find(f => f === safeId || f.startsWith(safeId + '.'));
    if (!match) return null;
    const fullPath = path.resolve(UPLOADS_DIR, match);
    if (!fullPath.startsWith(path.resolve(UPLOADS_DIR) + path.sep)) return null;
    const ext = path.extname(match).toLowerCase();
    return {
        filePath: fullPath,
        fileName: match,
        mimeType: SAFE_UPLOAD_MIME_BY_EXT[ext] || 'application/octet-stream'
    };
}

function storeUploadedAttachmentOnServer({ fileName, mimeType, base64Data }) {
    const cleanName = sanitizeAttachmentFileName(fileName);
    const rawExt = path.extname(cleanName).toLowerCase();
    const ext = SAFE_UPLOAD_MIME_BY_EXT[rawExt] ? rawExt : '.bin';
    const resolvedMime = SAFE_UPLOAD_MIME_BY_EXT[ext] || String(mimeType || 'application/octet-stream');

    const cleanedBase64 = String(base64Data || '')
        .replace(/^data:[^;]+;base64,/i, '')
        .replace(/\s+/g, '');
    if (!cleanedBase64 || cleanedBase64.length > Math.ceil(MAX_SINGLE_FILE_BYTES * 1.45)) {
        return { ok: false, message: 'حجم الملف يتجاوز الحد المسموح أو البيانات غير صالحة.' };
    }

    const buffer = Buffer.from(cleanedBase64, 'base64');
    if (!buffer.length || buffer.length > MAX_SINGLE_FILE_BYTES) {
        return { ok: false, message: 'الملف فارغ أو يتجاوز 10 ميجابايت.' };
    }

    const digest = crypto.createHash('sha256').update(buffer).digest('hex');
    const fileId = `${Date.now()}-${crypto.randomBytes(5).toString('hex')}`;
    const diskFileName = `${fileId}${ext}`;
    const diskPath = path.join(UPLOADS_DIR, diskFileName);

    fs.writeFileSync(diskPath, buffer);

    let textPreview = '';
    const isTextLike =
        resolvedMime.startsWith('text/') ||
        resolvedMime === 'application/json' ||
        ['.txt', '.csv', '.json', '.md', '.log'].includes(ext);
    if (isTextLike) {
        textPreview = buffer.toString('utf8').slice(0, 1200);
    }

    return {
        ok: true,
        fileId,
        fileName: cleanName,
        mimeType: resolvedMime,
        size: buffer.length,
        sha256: digest,
        digestShort: digest.slice(0, 12).toUpperCase(),
        url: `/api/files/${encodeURIComponent(fileId)}`,
        downloadUrl: `/api/files/${encodeURIComponent(fileId)}?download=1`,
        textPreview
    };
}

// ============================================================================
// 3. حالة السيرفر والحفظ المستدام وإدارة الأكواد والربط الخاص الصامت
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
let wss = null;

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

function persistServerStateToDisk() {
    try {
        const dirName = path.dirname(STATE_FILE_PATH);
        if (!fs.existsSync(dirName)) {
            fs.mkdirSync(dirName, { recursive: true });
        }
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
            syncEvents: syncEvents.slice(-1500),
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
        const tmpPath = `${STATE_FILE_PATH}.tmp`;
        fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf8');
        fs.renameSync(tmpPath, STATE_FILE_PATH);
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
        if (fs.existsSync(STATE_FILE_PATH)) {
            const raw = fs.readFileSync(STATE_FILE_PATH, 'utf8');
            const parsed = JSON.parse(raw || '{}');
            if (typeof parsed.eventCursor === 'number' && parsed.eventCursor > 0) {
                eventCursor = parsed.eventCursor;
            }
            if (Array.isArray(parsed.syncEvents)) {
                parsed.syncEvents.slice(-1500).forEach(ev => {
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

function checkAndConsumeQuota(requesterKey, isAdminAuth) {
    const key = normIdServer(requesterKey || 'anonymous') + (isAdminAuth ? ':admin' : ':std');
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const maxQuota = isAdminAuth ? MAX_ADMIN_CODES_PER_24H : MAX_CODES_PER_REQUESTER_24H;
    const rec = requesterQuotaMap.get(key) || { timestamps: [] };
    const recent = (Array.isArray(rec.timestamps) ? rec.timestamps : []).filter(ts => now - ts < dayMs);

    if (!isAdminAuth && recent.length > 0 && now - recent[recent.length - 1] < GENERATE_COOLDOWN_MS) {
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
// 4. خدمات التحديد الجغرافي والـ OTP والرسائل العامة والذكاء الاصطناعي والترجمة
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

    if (!isPrivateOrLocal && typeof fetch === 'function') {
        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 1600);
            const r = await fetch(`https://ipapi.co/${encodeURIComponent(cleanIp)}/json/`, { signal: ctrl.signal });
            clearTimeout(timer);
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

    if (gatewayUrl && typeof fetch === 'function') {
        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 2400);
            const headers = { 'Content-Type': 'application/json' };
            if (gatewayToken) headers['Authorization'] = `Bearer ${gatewayToken}`;
            const resp = await fetch(gatewayUrl, {
                method: 'POST',
                headers,
                body: JSON.stringify({
                    to: phone,
                    protocol: 'sanad-direct',
                    channel: chosenChannel,
                    code,
                    ttlSeconds: Math.floor(OTP_TTL_MS / 1000),
                    message: messageBody
                }),
                signal: ctrl.signal
            });
            clearTimeout(timer);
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
    if (!geminiKey || typeof fetch !== 'function') return '';
    try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 6000);
        const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    systemInstruction: { parts: [{ text: systemPrompt }] },
                    contents: [{ role: 'user', parts: [{ text: userPrompt }] }]
                }),
                signal: ctrl.signal
            }
        );
        clearTimeout(timer);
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

function summarizeTextLocal(raw) {
    const clean = String(raw || '').trim().replace(/\s+/g, ' ');
    if (!clean) return '';
    const sentences = clean.split(/[.!?؟!\n]+/).map(s => s.trim()).filter(Boolean);
    if (sentences.length <= 2) return clean;
    return `• ${sentences[0]}\n• ${sentences[sentences.length - 1]}`;
}

const COMMON_AR_EN_PHRASES = [
    ['السلام عليكم', 'Peace be upon you'],
    ['مرحباً', 'Hello'],
    ['أهلاً بك', 'Welcome'],
    ['كيف حالك', 'How are you'],
    ['الحمد لله', 'Praise be to God'],
    ['شكراً لك', 'Thank you'],
    ['شكراً', 'Thanks'],
    ['نعم', 'Yes'],
    ['لا', 'No'],
    ['حسناً', 'Okay'],
    ['تمام', 'All good'],
    ['تحديث النظام', 'System update'],
    ['نسخة احتياطية', 'Backup'],
    ['إذاعة سند', 'Sanad Radio'],
    ['القرآن الكريم', 'Holy Quran'],
    ['الأذان', 'Adhan'],
    ['مكالمة صوتية', 'Voice call'],
    ['مكالمة فيديو', 'Video call'],
    ['رسالة صوتية', 'Voice message'],
    ['تم النسخ', 'Copied'],
    ['تم الإرسال', 'Sent'],
    ['تمت القراءة', 'Read'],
    ['تم التسليم', 'Delivered']
];

function localFallbackTranslation(text, targetLang) {
    const src = String(text || '').trim();
    if (!src) return '';
    if (targetLang === 'en') {
        let mapped = src;
        COMMON_AR_EN_PHRASES.forEach(([ar, en]) => {
            if (mapped.includes(ar)) {
                mapped = mapped.split(ar).join(en);
            }
        });
        const hasArabicLeft = /[\u0600-\u06FF]/.test(mapped);
        if (!hasArabicLeft) return polishEnglishTextLocal(mapped);
        return `EN Translation: ${mapped} -- (${polishEnglishTextLocal('Message processed in Sanad AI')})`;
    }
    let mappedAr = src;
    COMMON_AR_EN_PHRASES.forEach(([ar, en]) => {
        const re = new RegExp(en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        mappedAr = mappedAr.replace(re, ar);
    });
    return mappedAr;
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
        return aiAr || q;
    }
    if (mode === 'summarize') {
        const aiSum = await callGeminiText(
            'لخّص النص التالي في نقاط مركزة ودقيقة تحافظ على جوهر المعنى بنفس لغة النص.',
            q
        );
        return aiSum || summarizeTextLocal(q);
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
    return `بخصوص سؤالك («${q.slice(0, 120)}»): مساعد سند AI متاح للرد الفوري ومساعدتك في اللغة الإنجليزية والعربية والترجمة والتلخيص والنسخ الاحتياطية وإذاعة سند.`;
}

async function translateTextSmart(text, targetLang) {
    const src = String(text || '').trim();
    if (!src) return '';
    const langNorm = targetLang === 'en' ? 'en' : 'ar';
    const target = langNorm === 'en' ? 'English' : 'Arabic';

    const aiOut = await callGeminiText(
        `You are an accurate real-time translator inside Sanad AI. Translate the following text into ${target} only, without extra commentary.`,
        src
    );
    if (aiOut && aiOut.trim()) {
        if (langNorm === 'en' && /[\u0600-\u06FF]{4,}/.test(aiOut)) {
            return localFallbackTranslation(src, 'en');
        }
        return aiOut.trim();
    }

    if (typeof fetch === 'function') {
        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 3500);
            const pair = langNorm === 'en' ? 'ar|en' : 'en|ar';
            const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(src.slice(0, 480))}&langpair=${encodeURIComponent(pair)}`;
            const r = await fetch(url, { signal: ctrl.signal });
            clearTimeout(timer);
            if (r && r.ok) {
                const j = await r.json();
                const tr = j && j.responseData && j.responseData.translatedText ? String(j.responseData.translatedText).trim() : '';
                if (tr && !/MYMEMORY WARNING/i.test(tr)) {
                    if (langNorm === 'en' && /[\u0600-\u06FF]{4,}/.test(tr)) {
                        return localFallbackTranslation(src, 'en');
                    }
                    return tr;
                }
            }
        } catch (e) {}
    }

    return localFallbackTranslation(src, langNorm);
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
// 6. ملفات الـ PWA والواجهة الكاملة للعميل (خلفية طبية + ملفات قابلة للنسخ الفوري + لمسات ذكاء اصطناعي)
// ============================================================================
const manifestPayload = JSON.stringify({
    name: `Sanad AI v${APP_VERSION} - ${SYSTEM_SCIENTIFIC_NAME}`,
    short_name: 'سند AI',
    description: `${SYSTEM_SCIENTIFIC_NAME} -- تشغيل متواصل 24/7 عبر الشبكات العالمية`,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#11262d',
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
const APP_SHELL = ['/', '/manifest.json', '/icon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/sanad-radio-playlist.js', '/sanad-radio.m3u'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME && k.startsWith('sanad-ai-cache-')).map(k => caches.delete(k)))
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
  if (url.pathname.startsWith('/api/') || url.pathname === '/healthz') return;
  if (req.headers.get('range') || /\\.(mp3|m4a|mp4)$/i.test(url.pathname)) return;

  if (
    req.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/manifest.json' ||
    url.pathname === '/icon.svg' ||
    url.pathname === '/icon-192.png' ||
    url.pathname === '/icon-512.png' ||
    url.pathname === '/apple-touch-icon.png' ||
    url.pathname === '/sanad-radio-playlist.js' ||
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
    <meta property="og:type" content="website">
    <meta property="og:title" content="سند AI - ${SYSTEM_SCIENTIFIC_NAME}">
    <meta property="og:description" content="منظومة سند الذكية للاتصال الفوري والدردشة والمكالمات والبث المباشر.">
    <meta property="og:image" content="/icon-512.png">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="سند AI">
    <meta name="twitter:image" content="/icon-512.png">
    <title>سند AI v${APP_VERSION} - ${SYSTEM_SCIENTIFIC_NAME}</title>
    <link id="sanad-favicon" rel="icon" type="image/png" sizes="192x192" href="/icon-192.png">
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
    <link rel="apple-touch-icon" href="/icon-192.png">
    <link rel="manifest" href="/manifest.json">
    <script src="https://cdn.tailwindcss.com"></script>
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">
    <script src="/sanad-radio-playlist.js"></script>
    <style>
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Cairo:wght@600;700;800&display=swap');
        :root {
            --sanad-chat-font: 15px;
            --sanad-bg-base: #122830;
            --sanad-bg-surface: #18353f;
            --sanad-bg-elevated: #204450;
            --sanad-text-main: #edf6f8;
            --sanad-text-muted: #a9c5cf;
            --sanad-accent: #38a397;
            --sanad-accent-soft: #8be0d4;
        }
        body {
            font-family: 'IBM Plex Sans Arabic', 'Cairo', sans-serif;
            background:
                radial-gradient(circle at 12% 8%, rgba(69, 178, 166, 0.16), transparent 42%),
                radial-gradient(circle at 88% 15%, rgba(86, 176, 206, 0.14), transparent 44%),
                linear-gradient(180deg, #16333d 0%, #122830 58%, #0e2027 100%);
            color: var(--sanad-text-main);
            line-height: 1.65;
        }
        .sanad-msg-text { font-size: var(--sanad-chat-font); line-height: 1.72; }
        .sanad-composer-font { font-size: var(--sanad-chat-font); line-height: 1.65; }
        button, a, [role="button"] {
            touch-action: manipulation;
            -webkit-tap-highlight-color: transparent;
            pointer-events: auto;
        }
        button:active { transform: scale(0.985); }
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #2f6b78; border-radius: 9999px; }
        .sanad-pane {
            display: none;
            width: 100%;
            flex: 1 1 0%;
            min-height: 0;
            overflow-y: auto;
            pointer-events: auto;
        }
        .sanad-pane[data-pane-active="true"] {
            display: flex;
            flex-direction: column;
        }
        .calm-sage-dot {
            background-color: #56d4b6;
            box-shadow: 0 0 6px rgba(86, 212, 182, 0.35);
        }
        .calm-sage-text {
            color: #8be0d4;
        }
    </style>
</head>
<body class="text-[#edf6f8] h-dvh flex flex-col overflow-hidden">

    <script>
        var CLIENT_APP_VERSION = '${APP_VERSION}';
        var SYSTEM_SCIENTIFIC_NAME = '${SYSTEM_SCIENTIFIC_NAME}';
        var SYSTEM_SCIENTIFIC_NAME_EN = '${SYSTEM_SCIENTIFIC_NAME_EN}';
        var SANAD_LOCAL_RADIO_URL = '${safeLocalRadioUrl}';
        var SANAD_SERVER_EXTRA_TRACKS = ${safeExtraTracksJson};
        var RANGE_1_100_SHARED_CODE = '${safeRange1To100Code}';
        var OTP_TTL_SECONDS_UI = ${otpTtlSeconds};
        var MAX_QUOTA_PER_24H_UI = ${MAX_CODES_PER_REQUESTER_24H};
        var AUTO_WELCOME_SUBSCRIPTION_MSG = '${AUTO_WELCOME_SUBSCRIPTION_MSG}';
        var sanadUiLang = 'ar';
        var wsReconnectAttempt = 0;

        var SANAD_I18N = {
            ar: {
                dir: 'rtl',
                lang: 'ar',
                appTitle: 'سند AI',
                tabs: {
                    chats: 'الدردشة',
                    groups: 'المجموعات',
                    accounts: 'الحسابات',
                    contacts: 'الجهات',
                    calls: 'المكالمات',
                    ai: 'الذكاء'
                },
                wsOnline: 'منظومة سند نشطة 24/7',
                wsReconnecting: 'إعادة ربط الجلسة بالخادم...',
                notifBtn: 'إشعار',
                notifActive: 'نشطة',
                peerPlaceholder: 'اكتب الاسم أو الكود أو الرقم أو ابحث في الرسائل...',
                msgPlaceholder: 'اكتب رسالتك (عربي / English) أو سجّل صوتك...',
                phrases: {
                    'تحديثات النظام': 'System Updates',
                    'فحص التحديث': 'Check Update',
                    'تحديث النظام الآن': 'Update System Now',
                    'إذاعة سند AI • بث ذكي فوري': 'Sanad Radio AI • Instant Smart Stream',
                    'تشغيل الراديو': 'Play Radio',
                    'إيقاف الراديو': 'Stop Radio',
                    'القرآن والأذان الحقيقي الآلي': 'Auto Real Quran & Adhan',
                    'قرآن حقيقي الآن': 'Real Quran Now',
                    'أذان حقيقي الآن': 'Real Adhan Now',
                    'تقليب آلي': 'Auto Switch',
                    'الرصد الجوي والبحري والأقمار الصناعية': 'Weather, Marine & Satellite Monitoring',
                    'تحديث': 'Refresh',
                    'النسخة الاحتياطية وسجل التحصيلات': 'Backup & Collection Log',
                    'تصدير نسخة احتياطية': 'Export Backup',
                    'استيراد نسخة احتياطية': 'Import Backup',
                    'مساعد سند AI (عربي / English)': 'Sanad AI Assistant (Arabic / English)',
                    'إرسال': 'Send',
                    'تحسين EN': 'Polish EN',
                    'مجموعات التواصل': 'Communication Groups',
                    '+ إنشاء مجموعة': '+ Create Group',
                    'إدارة الحسابات وأكواد 88 المميزة': 'Accounts & Special 88 Codes',
                    '+ توليد كود 88 (8 أرقام)': '+ Generate 88 Code (8 Digits)',
                    'اتصال بكود آلي سريع': 'Quick Auto Call Code',
                    'مشاركة الرابط والأيقونة': 'Share Link & Icon',
                    'تفعيل رقم الجوال عبر نظام سند الآلي': 'Activate Mobile via Sanad Auto System',
                    'إرسال الكود عبر سند': 'Send Code via Sanad',
                    'تأكيد وحفظ': 'Confirm & Save',
                    'إدارة سند - خاص': 'Sanad Admin - Private',
                    'تفعيل آلي صامت': 'Silent Auto Activate',
                    'الجهات والأسماء المحفوظة': 'Saved Contacts & Names',
                    'جلب من الجوال': 'Import from Phone',
                    'حفظ الكل (.vcf)': 'Save All (.vcf)',
                    'حفظ وتنزيل للجوال': 'Save & Download to Phone',
                    'قائمة المحظورين': 'Blocked List',
                    'المكالمات الصوتية والمرئية': 'Voice & Video Calls',
                    'مكالمة صوتية': 'Voice Call',
                    'مكالمة فيديو': 'Video Call',
                    'مشاركة': 'Share',
                    'حظر': 'Block',
                    'فك الحظر': 'Unblock',
                    'مسح': 'Clear',
                    'فتح': 'Open'
                }
            },
            en: {
                dir: 'ltr',
                lang: 'en',
                appTitle: 'Sanad AI',
                tabs: {
                    chats: 'Chats',
                    groups: 'Groups',
                    accounts: 'Accounts',
                    contacts: 'Contacts',
                    calls: 'Calls',
                    ai: 'AI & Tools'
                },
                wsOnline: 'Sanad System Active 24/7',
                wsReconnecting: 'Reconnecting session to server...',
                notifBtn: 'Notify',
                notifActive: 'Active',
                peerPlaceholder: 'Enter name, code, number, or search messages...',
                msgPlaceholder: 'Type your message (Arabic / English) or record voice...',
                phrases: {
                    'System Updates': 'تحديثات النظام',
                    'Check Update': 'فحص التحديث',
                    'Update System Now': 'تحديث النظام الآن',
                    'Sanad Radio AI • Instant Smart Stream': 'إذاعة سند AI • بث ذكي فوري',
                    'Play Radio': 'تشغيل الراديو',
                    'Stop Radio': 'إيقاف الراديو',
                    'Auto Real Quran & Adhan': 'القرآن والأذان الحقيقي الآلي',
                    'Real Quran Now': 'قرآن حقيقي الآن',
                    'Real Adhan Now': 'أذان حقيقي الآن',
                    'Auto Switch': 'تقليب آلي',
                    'Weather, Marine & Satellite Monitoring': 'الرصد الجوي والبحري والأقمار الصناعية',
                    'Refresh': 'تحديث',
                    'Backup & Collection Log': 'النسخة الاحتياطية وسجل التحصيلات',
                    'Export Backup': 'تصدير نسخة احتياطية',
                    'Import Backup': 'استيراد نسخة احتياطية',
                    'Sanad AI Assistant (Arabic / English)': 'مساعد سند AI (عربي / English)',
                    'Send': 'إرسال',
                    'Polish EN': 'تحسين EN',
                    'Communication Groups': 'مجموعات التواصل',
                    '+ Create Group': '+ إنشاء مجموعة',
                    'Accounts & Special 88 Codes': 'إدارة الحسابات وأكواد 88 المميزة',
                    '+ Generate 88 Code (8 Digits)': '+ توليد كود 88 (8 أرقام)',
                    'Quick Auto Call Code': 'اتصال بكود آلي سريع',
                    'Share Link & Icon': 'مشاركة الرابط والأيقونة',
                    'Activate Mobile via Sanad Auto System': 'تفعيل رقم الجوال عبر نظام سند الآلي',
                    'Send Code via Sanad': 'إرسال الكود عبر سند',
                    'Confirm & Save': 'تأكيد وحفظ',
                    'Sanad Admin - Private': 'إدارة سند - خاص',
                    'Silent Auto Activate': 'تفعيل آلي صامت',
                    'Saved Contacts & Names': 'الجهات والأسماء المحفوظة',
                    'Import from Phone': 'جلب من الجوال',
                    'Save All (.vcf)': 'حفظ الكل (.vcf)',
                    'Save & Download to Phone': 'حفظ وتنزيل للجوال',
                    'Blocked List': 'قائمة المحظورين',
                    'Voice & Video Calls': 'المكالمات الصوتية والمرئية',
                    'Voice Call': 'مكالمة صوتية',
                    'Video Call': 'مكالمة فيديو',
                    'Share': 'مشاركة',
                    'Block': 'حظر',
                    'Unblock': 'فك الحظر',
                    'Clear': 'مسح',
                    'Open': 'فتح'
                }
            }
        };

        var SANAD_REVERSE_PHRASE_MAP = {};
        (function buildPhraseMaps() {
            var arPhrases = SANAD_I18N.ar.phrases || {};
            var enPhrases = SANAD_I18N.en.phrases || {};
            Object.keys(arPhrases).forEach(function(arKey) {
                var enVal = arPhrases[arKey];
                SANAD_REVERSE_PHRASE_MAP[enVal] = arKey;
            });
            Object.keys(enPhrases).forEach(function(enKey) {
                SANAD_REVERSE_PHRASE_MAP[enKey] = enPhrases[enKey];
            });
        })();

        function translateDomLabelsForLang(targetLang) {
            var isEn = (targetLang === 'en');
            var dict = isEn ? SANAD_I18N.en : SANAD_I18N.ar;
            var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
            var node;
            while ((node = walker.nextNode())) {
                if (!node || !node.nodeValue) continue;
                var parent = node.parentElement;
                if (!parent || ['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'OPTION', 'OPTGROUP'].indexOf(parent.tagName) !== -1) continue;
                var trimmed = node.nodeValue.trim();
                if (!trimmed) continue;

                if (isEn) {
                    if (dict.phrases && dict.phrases[trimmed]) {
                        node.nodeValue = node.nodeValue.replace(trimmed, dict.phrases[trimmed]);
                    } else if (/^سند AI • تشغيل 24\/7 عالمياً$/.test(trimmed)) {
                        node.nodeValue = node.nodeValue.replace(trimmed, 'Sanad AI • 24/7 Global Uptime');
                    } else if (/^سند AI$/.test(trimmed) && parent.tagName === 'H1') {
                        node.nodeValue = node.nodeValue.replace(trimmed, 'Sanad AI');
                    }
                } else {
                    if (SANAD_REVERSE_PHRASE_MAP[trimmed]) {
                        node.nodeValue = node.nodeValue.replace(trimmed, SANAD_REVERSE_PHRASE_MAP[trimmed]);
                    } else if (trimmed === 'Sanad AI • 24/7 Global Uptime') {
                        node.nodeValue = node.nodeValue.replace(trimmed, 'سند AI • تشغيل 24/7 عالمياً');
                    } else if (trimmed === 'Sanad AI' && parent.tagName === 'H1') {
                        node.nodeValue = node.nodeValue.replace(trimmed, 'سند AI');
                    }
                }
            }
        }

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
            return n >= 88000001 && n <= 88000100;
        }

        function formatCodeForDisplay(val) {
            var clean = toWesternDigits(String(val || '')).trim();
            if (!clean) return '';
            if (isSpecialPrivateRangeClient(clean)) return sanadUiLang === 'en' ? 'Sanad Private' : 'سند خاص';
            return clean;
        }

        function formatIdentityBadge(val) {
            var clean = toWesternDigits(String(val || '')).trim();
            if (!clean) return '';
            if (isSpecialPrivateRangeClient(clean)) {
                return sanadUiLang === 'en' ? 'Sanad Private • No Country Code' : 'سند خاص • بلا مفتاح دولة';
            }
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

        function sanitizeSafeHref(url) {
            var raw = String(url || '').trim();
            if (!raw) return '#';
            if (raw.indexOf('/api/files/') === 0 || raw.indexOf('/') === 0 || /^https?:\/\//i.test(raw)) {
                return raw;
            }
            return '#';
        }

        function escapeJsSingle(str) {
            return String(str === undefined || str === null ? '' : str)
                .replace(/\u005c/g, '\u005c\u005c')
                .replace(/\u0027/g, '\u005c\u0027')
                .replace(/\r/g, ' ')
                .replace(/\n/g, ' ');
        }

        var SANAD_TAB_LABELS = {
            chats: 'الدردشة',
            groups: 'المجموعات',
            accounts: 'الحسابات',
            contacts: 'الجهات',
            calls: 'المكالمات',
            ai: 'الذكاء'
        };
        var activePane = 'chats';
        window.__sanadCurrentTab = 'chats';

        function applyLanguageMode(langCode, showNotice) {
            sanadUiLang = (langCode === 'en') ? 'en' : 'ar';
            var dict = SANAD_I18N[sanadUiLang] || SANAD_I18N.ar;
            document.documentElement.setAttribute('lang', dict.lang);
            document.documentElement.setAttribute('dir', dict.dir);
            try { localStorage.setItem('sanad1332_lang', sanadUiLang); } catch (e) {}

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

            translateDomLabelsForLang(sanadUiLang);

            if (typeof syncNotificationBadge === 'function') syncNotificationBadge();
            if (typeof renderActiveHeaderAcct === 'function') renderActiveHeaderAcct();
            if (typeof renderAccts === 'function') renderAccts();
            if (typeof renderPresence === 'function') renderPresence();
            if (typeof renderBlockedList === 'function') renderBlockedList();
            if (typeof renderGroupsList === 'function') renderGroupsList();
            if (typeof renderQuickChips === 'function') renderQuickChips();
            if (typeof renderPeerHeader === 'function') renderPeerHeader();
            if (typeof renderMsgs === 'function') renderMsgs();
            if (typeof renderBackupHistoryList === 'function') renderBackupHistoryList();
            if (typeof setWsStatus === 'function') setWsStatus(ws && ws.readyState === 1 ? 'online' : 'offline');

            if (showNotice) {
                copyStringToClipboard('', sanadUiLang === 'en' ? 'Switched interface & labels to English' : 'تم التبديل الكامل إلى العربية');
            }
        }

        function toggleSanadLanguage() {
            var nextLang = (sanadUiLang === 'ar') ? 'en' : 'ar';
            applyLanguageMode(nextLang, true);
        }

        function applySanadPaneDisplay(tabName) {
            var target = SANAD_TAB_LABELS[tabName] ? tabName : 'chats';
            activePane = target;
            window.__sanadCurrentTab = target;
            var ids = ['chats', 'groups', 'accounts', 'contacts', 'calls', 'ai'];
            for (var i = 0; i < ids.length; i++) {
                var k = ids[i];
                var pane = document.getElementById('pane-' + k);
                var btn = document.getElementById('btn-' + k);
                var isTarget = (k === target);
                if (pane) {
                    pane.setAttribute('data-pane-active', isTarget ? 'true' : 'false');
                    if (isTarget) {
                        pane.scrollTop = 0;
                    }
                }
                if (btn) {
                    btn.setAttribute('aria-selected', isTarget ? 'true' : 'false');
                    btn.className = isTarget
                        ? 'relative flex flex-col items-center gap-0.5 text-[#8be0d4] font-bold text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer'
                        : 'relative flex flex-col items-center gap-0.5 text-[#a9c5cf] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer';
                }
            }
            var tabBadge = document.getElementById('current-tab-badge');
            if (tabBadge) tabBadge.textContent = SANAD_TAB_LABELS[target];
        }

        function setPane(p, skipHashUpdate) {
            var target = SANAD_TAB_LABELS[p] ? p : 'chats';
            applySanadPaneDisplay(target);
            if (!skipHashUpdate) {
                try {
                    if (location.hash !== '#tab-' + target) {
                        location.hash = '#tab-' + target;
                    }
                } catch (e) {}
            }
            if (target === 'chats') {
                if (typeof markCurrentThreadRead === 'function') markCurrentThreadRead();
                if (typeof renderPeerHeader === 'function') renderPeerHeader();
                if (typeof renderMsgs === 'function') renderMsgs();
            } else if (target === 'accounts') {
                if (typeof renderAccts === 'function') renderAccts();
            } else if (target === 'contacts') {
                if (typeof renderPresence === 'function') renderPresence();
                if (typeof renderBlockedList === 'function') renderBlockedList();
            } else if (target === 'groups') {
                if (typeof renderGroupsList === 'function') renderGroupsList();
            } else if (target === 'calls') {
                if (typeof onCallDialInput === 'function') onCallDialInput();
            } else if (target === 'ai') {
                if (typeof refreshUpdateStatusInAi === 'function') refreshUpdateStatusInAi();
                if (typeof renderBackupHistoryList === 'function') renderBackupHistoryList();
            }
            if (sanadUiLang === 'en') {
                translateDomLabelsForLang('en');
            }
        }

        window.addEventListener('hashchange', function() {
            var m = (location.hash || '').match(/^#tab-(chats|groups|accounts|contacts|calls|ai)$/);
            if (m && m[1] && m[1] !== window.__sanadCurrentTab) {
                setPane(m[1], true);
            }
        });
    </script>

    <audio id="remote-audio-el" autoplay playsinline class="hidden"></audio>
    <audio id="radio-audio-el" preload="auto" playsinline class="hidden"></audio>
    <video id="radio-mp4-el" preload="auto" playsinline class="hidden"></video>
    <audio id="devotional-audio-el" preload="none" playsinline class="hidden"></audio>

    <div id="auto-update-banner" class="hidden bg-gradient-to-r from-[#1b4b59] via-[#225d6e] to-[#1b4b59] border-b border-[#56d4b6]/45 text-[#eef8fa] px-3.5 py-2 flex items-center justify-between gap-2 text-xs z-30 shrink-0">
        <span id="auto-update-banner-text" class="font-semibold truncate">يتوفر تحديث جديد للمنظومة - اضغط للتحديث الآن.</span>
        <button type="button" onclick="applySystemUpdateNow()" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white font-bold px-3 py-1 rounded-lg text-[11px] shrink-0">تحديث الآن</button>
    </div>

    <header class="bg-[#18353f]/95 border-b border-[#2a5463] px-3 py-2 flex justify-between items-center gap-2 z-20 shrink-0">
        <div class="flex items-center gap-2 min-w-0 flex-1">
            <button type="button" onclick="openIdentityQrModal()" title="هوية منظومة سند وكود التعريف" class="relative w-9 h-9 rounded-2xl bg-[#204450] border border-[#56d4b6]/40 flex items-center justify-center shrink-0 shadow overflow-hidden">
                <img src="/icon-192.png" alt="سند AI" class="w-full h-full object-cover">
                <span id="header-unread-dot" class="hidden absolute -top-1 -left-1 min-w-[16px] h-[16px] px-1 rounded-full bg-[#c4525e] text-white text-[9px] font-mono font-bold flex items-center justify-center shadow">0</span>
            </button>
            <div class="min-w-0 flex-1">
                <div class="flex items-center gap-1.5 min-w-0">
                    <h1 class="font-bold text-sm text-[#eef8fa] leading-none shrink-0">سند AI</h1>
                    <span class="text-[10px] bg-[#1f4450] text-[#8be0d4] border border-[#34697a] px-1.5 py-0.5 rounded-full font-semibold shrink-0">v${APP_VERSION}</span>
                    <span id="current-tab-badge" class="text-[10px] bg-[#204450] text-[#d5e8ef] border border-[#325e6e] px-1.5 py-0.5 rounded-full font-semibold truncate">الدردشة</span>
                </div>
                <div class="flex items-center gap-1 text-[11px] mt-1 min-w-0">
                    <span id="ws-dot" class="w-2 h-2 rounded-full calm-sage-dot shrink-0"></span>
                    <span id="ws-label" class="calm-sage-text font-semibold truncate">منظومة سند نشطة 24/7</span>
                    <button type="button" onclick="reconnectNow()" title="تحديث الربط" class="text-[#c5dce4] hover:text-white px-0.5 shrink-0">
                        <i class="fa-solid fa-rotate-right text-[10px]"></i>
                    </button>
                    <span class="text-[#4f7b8c] shrink-0">•</span>
                    <button type="button" onclick="openIdentityQrModal()" class="font-mono font-semibold text-[#8be0d4] hover:underline truncate" id="active-acct-label">سند خاص • بلا مفتاح دولة</button>
                </div>
            </div>
        </div>

        <div class="flex items-center gap-1 shrink-0">
            <button type="button" onclick="shareSanadWithIconAndLink()" title="مشاركة سند (الرابط مع الأيقونة)" class="px-2 h-8 rounded-xl bg-[#1d4745] hover:bg-[#245956] border border-[#336e6b] text-[#8be0d4] flex items-center gap-1 text-[11px] font-semibold transition">
                <img src="/icon-192.png" alt="أيقونة سند" class="w-4 h-4 rounded-sm object-cover shrink-0">
                <i class="fa-solid fa-share-nodes text-[10px]"></i>
            </button>
            <button type="button" id="lang-toggle-btn" onclick="toggleSanadLanguage()" title="تبديل اللغة العربية / الإنجليزية" class="px-2 h-8 rounded-xl bg-[#1f4450] hover:bg-[#275463] border border-[#34697a] text-[#8be0d4] flex items-center justify-center text-[11px] font-mono font-bold transition">
                EN
            </button>
            <button type="button" onclick="requestSystemNotifications()" title="حالة وتفعيل الإشعارات" class="px-2 h-8 rounded-xl bg-[#204450] hover:bg-[#285362] border border-[#325e6e] text-[#e7c682] flex items-center gap-1 text-[11px] font-semibold transition">
                <i class="fa-solid fa-bell text-[11px]"></i><span id="notif-status-txt">إشعار</span>
            </button>
            <button type="button" onclick="launchCall('audio')" title="مكالمة صوتية" class="w-8 h-8 rounded-xl bg-[#1d4949] hover:bg-[#245b5b] border border-[#336e6e] text-[#8be0d4] flex items-center justify-center transition">
                <i class="fa-solid fa-phone text-[11px]"></i>
            </button>
            <button type="button" onclick="launchCall('video')" title="مكالمة فيديو" class="w-8 h-8 rounded-xl bg-[#1d4357] hover:bg-[#24536b] border border-[#326882] text-[#98d2ee] flex items-center justify-center transition">
                <i class="fa-solid fa-video text-[11px]"></i>
            </button>
        </div>
    </header>

    <div id="copy-toast-banner" class="hidden fixed top-14 left-1/2 -translate-x-1/2 bg-[#1c4a58]/95 border border-[#56d4b6]/50 text-[#eef8fa] px-4 py-1.5 rounded-full shadow-xl z-50 text-xs font-semibold max-w-[92vw] truncate">
        تم التنفيذ بنجاح
    </div>

    <div id="live-toast" onclick="jumpToToastChat()" class="hidden fixed top-16 left-3 right-3 max-w-md mx-auto bg-[#18353f]/95 border border-[#336e6e] text-[#edf6f8] px-3.5 py-2.5 rounded-2xl shadow-2xl z-40 flex items-center justify-between gap-2 cursor-pointer text-xs">
        <div class="min-w-0">
            <p id="toast-sender" class="font-bold calm-sage-text truncate">رسالة جديدة</p>
            <p id="toast-body" class="text-[#d5e8ef] truncate">...</p>
        </div>
        <span class="bg-[#1f4450] text-[#8be0d4] border border-[#34697a] px-2 py-1 rounded-lg text-[10px] font-semibold shrink-0">فتح</span>
    </div>

    <div id="delete-msg-modal" onclick="if(event.target===this)closeDeleteMsgModal()" class="hidden fixed inset-0 bg-[#0d1f26]/88 z-50 flex items-center justify-center p-4">
        <div class="bg-[#18353f] border border-[#2f5b6b] rounded-2xl w-full max-w-xs p-4 space-y-3 shadow-2xl text-xs">
            <div class="flex items-center justify-between border-b border-[#28505e] pb-2">
                <h3 class="font-bold text-[#f0a5ad]"><i class="fa-solid fa-trash-can ml-1"></i> حذف نهائي للرسالة</h3>
                <button type="button" onclick="closeDeleteMsgModal()" class="text-[#a9c5cf] hover:text-white"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <p class="text-[#d5e8ef] leading-relaxed">يرجى اختيار نطاق الحذف النهائي المطلوب:</p>
            <div class="space-y-2">
                <button type="button" onclick="confirmDeleteMessage('self')" class="w-full bg-[#204450] hover:bg-[#285362] border border-[#325e6e] text-white py-2.5 px-3 rounded-xl font-semibold text-right">
                    حذف نهائي لي فقط
                </button>
                <button type="button" onclick="confirmDeleteMessage('everyone')" class="w-full bg-[#8c3d47] hover:bg-[#a14652] border border-[#b0515d] text-white py-2.5 px-3 rounded-xl font-semibold text-right">
                    حذف نهائي للجميع
                </button>
                <button type="button" onclick="closeDeleteMsgModal()" class="w-full bg-transparent hover:bg-[#204450]/60 text-[#a9c5cf] py-1.5 rounded-xl font-medium">
                    إلغاء
                </button>
            </div>
        </div>
    </div>

    <div id="identity-qr-modal" onclick="if(event.target===this)closeIdentityQrModal()" class="hidden fixed inset-0 bg-[#0d1f26]/88 z-50 flex items-center justify-center p-3.5 overflow-y-auto">
        <div class="bg-[#18353f] border border-[#34697a] rounded-3xl w-full max-w-md p-4 space-y-3 shadow-2xl my-auto">
            <div class="flex items-center justify-between border-b border-[#28505e] pb-2.5">
                <h3 class="text-sm font-bold text-[#8be0d4]"><i class="fa-solid fa-satellite-dish ml-1"></i> ${SYSTEM_SCIENTIFIC_NAME}</h3>
                <button type="button" onclick="closeIdentityQrModal()" class="text-[#a9c5cf] hover:text-white text-sm"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <img src="/icon-512.png" alt="شعار سند AI" class="w-24 h-24 rounded-2xl mx-auto border border-[#56d4b6]/35 shadow-lg">
            <p class="text-[11px] text-[#d5e8ef] leading-relaxed text-center">منظومة برمجية موزّعة تعمل على مدار 24 ساعة في مختلف المناطق عبر الشبكات السحابية والذكاء الاصطناعي.</p>
            <div class="bg-[#132b34] border border-[#28505e] rounded-2xl p-3 flex flex-col items-center gap-2">
                <div class="text-[11px] text-[#a9c5cf]">معرّف الجلسة النشط</div>
                <div id="qr-modal-acct-id" class="font-mono text-base font-bold text-[#8be0d4]"></div>
                <div class="flex flex-wrap justify-center gap-1.5 text-xs">
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-3 py-1.5 rounded-xl font-semibold flex items-center gap-1.5">
                        <img src="/icon-192.png" alt="أيقونة" class="w-4 h-4 rounded-sm object-cover">
                        <span>مشاركة الرابط والأيقونة</span>
                    </button>
                    <button type="button" onclick="copyStringToClipboard(formatCodeForDisplay(activeAcct), 'تم نسخ المعرّف')" class="bg-[#216b7c] hover:bg-[#298094] text-white px-3 py-1.5 rounded-xl font-semibold">نسخ المعرّف</button>
                    <button type="button" onclick="saveContactToDeviceVcf(activeAcct, resolveContactName(activeAcct), true)" class="bg-[#204450] hover:bg-[#285362] border border-[#325e6e] text-[#8be0d4] px-3 py-1.5 rounded-xl font-semibold"><i class="fa-solid fa-address-card ml-1"></i>حفظ في الجوال (.vcf)</button>
                </div>
            </div>
            <div class="flex gap-1.5">
                <input type="text" id="qr-manual-code-input" oninput="normalizeDigitsInInput(this)" placeholder="أدخل كود 88 أو رقم دولي لفتح الدردشة..." class="flex-1 bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-1.5 text-xs text-white font-mono">
                <button type="button" onclick="connectFromQrOrCodeInput()" class="bg-[#216b7c] hover:bg-[#298094] text-white px-3 py-1.5 rounded-xl text-xs font-semibold">فتح</button>
            </div>
        </div>
    </div>

    <div id="call-modal" class="hidden fixed inset-0 bg-[#0f2229]/95 z-50 flex flex-col items-center justify-between p-4">
        <div class="text-center mt-1">
            <p class="text-xs text-[#8be0d4] font-semibold">سند AI • قناة اتصال فورية</p>
            <h2 id="call-peer-title" class="text-lg font-bold text-white mt-0.5">...</h2>
            <p id="call-timer-el" class="text-xs font-mono font-semibold text-[#c5dce4] mt-0.5">00:00</p>
            <p id="call-status-msg" class="text-xs calm-sage-text mt-0.5 font-medium">جاري الربط...</p>
        </div>
        <div class="relative w-full max-w-sm flex-1 my-2.5 max-h-[60vh] aspect-[9/16] bg-[#18353f] rounded-3xl border border-[#28505e] overflow-hidden flex items-center justify-center shadow-2xl">
            <video id="remote-video-el" autoplay playsinline class="w-full h-full object-cover hidden"></video>
            <video id="local-video-el" autoplay playsinline muted class="w-24 h-36 object-cover rounded-2xl border-2 border-[#56d4b6]/70 shadow-lg absolute bottom-3 left-3 hidden"></video>
            <div id="voice-call-card" class="flex flex-col items-center gap-2.5 px-4 text-center">
                <div class="w-20 h-20 rounded-full bg-[#1d4949] border border-[#336e6e] flex items-center justify-center text-3xl text-[#8be0d4] animate-pulse">
                    <i class="fa-solid fa-microphone-lines"></i>
                </div>
                <span id="call-mode-label" class="text-xs text-[#d5e8ef] font-medium">اتصال مباشر عبر منظومة سند</span>
            </div>
        </div>
        <div class="flex items-center gap-2 mb-2 flex-wrap justify-center">
            <button type="button" id="accept-btn" onclick="answerCall()" class="hidden bg-[#2a8f7e] hover:bg-[#33a693] text-white px-4 py-3 rounded-2xl font-semibold text-xs animate-bounce">
                <i class="fa-solid fa-phone ml-1"></i> رد الآن
            </button>
            <button type="button" id="mute-btn" onclick="toggleMuteTrack()" class="w-11 h-11 rounded-2xl bg-[#204450] border border-[#325e6e] text-white flex items-center justify-center">
                <i id="mute-icon" class="fa-solid fa-microphone"></i>
            </button>
            <button type="button" onclick="endActiveCall()" class="bg-[#99434e] hover:bg-[#ad4c58] text-white px-4 py-3 rounded-2xl font-semibold text-xs">
                <i class="fa-solid fa-phone-slash ml-1"></i> إنهاء
            </button>
        </div>
    </div>

    <main class="flex-1 flex flex-col min-h-0 overflow-hidden">
        <!-- تبويب الدردشة -->
        <section id="pane-chats" data-pane-active="true" class="sanad-pane flex-1 flex-col w-full h-full min-h-0 overflow-hidden">
            <div class="p-2 bg-[#18353f]/90 border-b border-[#28505e] space-y-1.5 shrink-0">
                <div class="flex gap-1.5">
                    <input type="text" id="peer-input" oninput="normalizeDigitsInInput(this); onTopPeerSearchInput();" onkeydown="if(event.key==='Enter'){event.preventDefault();openPeerByInput();}" placeholder="اكتب الاسم أو الكود أو الرقم أو ابحث في الرسائل..." class="flex-1 min-w-0 bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-1.5 text-sm text-white placeholder-[#98b8c4] focus:outline-none focus:border-[#56d4b6]">
                    <button type="button" onclick="openPeerByInput()" class="bg-[#216b7c] hover:bg-[#298094] text-white px-3 py-1.5 rounded-xl text-xs font-semibold shrink-0">فتح</button>
                    <button type="button" onclick="shareSanadWithIconAndLink()" title="مشاركة رابط برنامج سند مع الأيقونة" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 shrink-0">
                        <img src="/icon-192.png" alt="أيقونة" class="w-4 h-4 rounded-sm object-cover">
                        <i class="fa-solid fa-share-nodes text-[11px]"></i>
                    </button>
                    <button type="button" onclick="saveCurrentPeerToPhoneContacts()" title="حفظ في جهات اتصال الجوال" class="bg-[#204450] hover:bg-[#285362] border border-[#325e6e] text-[#8be0d4] px-2.5 py-1.5 rounded-xl text-xs font-semibold shrink-0">
                        <i class="fa-solid fa-address-card"></i>
                    </button>
                </div>
                <div id="quick-chips" class="flex items-center gap-1.5 overflow-x-auto pb-0.5 text-xs"></div>
            </div>

            <div class="px-3.5 py-1.5 bg-[#152f38] border-b border-[#28505e] flex justify-between items-center gap-2 text-xs shrink-0">
                <div class="flex items-center gap-2 min-w-0">
                    <span id="peer-dot" class="w-2.5 h-2.5 rounded-full calm-sage-dot shrink-0"></span>
                    <span id="peer-title" class="font-bold text-[#eef8fa] truncate"></span>
                    <span id="peer-status" class="text-[11px] font-semibold calm-sage-text shrink-0">جلسة نشطة</span>
                </div>
                <div class="flex items-center gap-2 shrink-0 text-[11px]">
                    <button type="button" onclick="summarizeCurrentThreadSmart()" class="text-[#98d2ee] hover:text-white font-semibold" title="تلخيص المحادثة بالذكاء الاصطناعي"><i class="fa-solid fa-wand-magic-sparkles"></i></button>
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="text-[#8be0d4] hover:text-white font-semibold flex items-center gap-1" title="مشاركة الرابط والأيقونة">
                        <img src="/icon-192.png" alt="" class="w-3.5 h-3.5 rounded-sm object-cover">
                        <span>مشاركة</span>
                    </button>
                    <button type="button" onclick="launchCall('audio')" class="text-[#8be0d4] hover:text-white"><i class="fa-solid fa-phone"></i></button>
                    <button type="button" onclick="launchCall('video')" class="text-[#98d2ee] hover:text-white"><i class="fa-solid fa-video"></i></button>
                    <button type="button" id="chat-block-btn" onclick="toggleBlockCurrentPeer()" class="text-[#e7c682] hover:text-[#f2d9a2] font-medium">حظر</button>
                    <button type="button" onclick="clearThreadMsgs()" class="text-[#f0a5ad] hover:text-[#f7c1c7] font-medium">مسح</button>
                </div>
            </div>

            <div id="msgs-box" class="flex-1 overflow-y-auto p-3.5 space-y-3 custom-scrollbar"></div>

            <!-- شريط معاينة الملف المرفوع بطابع طبي واضح وقابل للنسخ السريع -->
            <div id="onpage-file-inspector" class="hidden mx-2.5 mb-1 bg-[#1b4652] border border-[#44939c] rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px] shrink-0 shadow">
                <div class="flex items-center gap-2 min-w-0">
                    <i id="insp-file-icon" class="fa-solid fa-file-circle-check text-[#8be0d4] shrink-0 text-sm"></i>
                    <span id="insp-file-name" class="font-bold text-white truncate">ملف</span>
                    <span id="insp-file-meta" class="text-[#9ee8de] font-mono shrink-0"></span>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" onclick="copyInspectedFileInfo()" class="bg-[#205866] hover:bg-[#286b7c] text-[#dff7f4] border border-[#44939c] px-2 py-1 rounded-lg font-semibold"><i class="fa-regular fa-copy ml-1"></i>نسخ</button>
                    <button type="button" id="insp-send-btn" onclick="sendInspectedFileNow()" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-2.5 py-1 rounded-lg font-semibold">إرسال فوري</button>
                    <button type="button" onclick="clearInspectedFile()" class="text-[#c5dce4] hover:text-white px-1.5 py-1"><i class="fa-solid fa-xmark"></i></button>
                </div>
            </div>

            <div id="reply-preview-bar" class="hidden px-3.5 py-2 bg-[#1c4652] border-t border-[#438e96] flex items-center justify-between gap-2 text-xs shrink-0">
                <div class="min-w-0 border-r-2 border-[#56d4b6] pr-2">
                    <div id="reply-preview-author" class="font-bold text-[#8be0d4] truncate">رد على رسالة</div>
                    <div id="reply-preview-text" class="text-[#d5e8ef] truncate">...</div>
                </div>
                <button type="button" onclick="clearReplyTarget()" class="text-[#a9c5cf] hover:text-white px-1.5"><i class="fa-solid fa-xmark"></i></button>
            </div>

            <div id="voice-rec-bar" class="hidden px-3.5 py-2 bg-[#1c4652] border-t border-[#438e96] flex items-center justify-between gap-2 text-xs shrink-0">
                <div class="flex items-center gap-2 text-[#8be0d4] font-semibold">
                    <span class="w-2.5 h-2.5 rounded-full bg-[#e06572] animate-ping"></span>
                    <span>جاري التسجيل الصوتي...</span>
                    <span id="voice-rec-timer" class="font-mono text-white">00:00</span>
                </div>
                <div class="flex items-center gap-1.5">
                    <button type="button" onclick="cancelVoiceRecording()" class="bg-[#204450] hover:bg-[#285362] text-[#d5e8ef] px-2.5 py-1 rounded-lg font-semibold">إلغاء</button>
                    <button type="button" onclick="finishVoiceRecordingAndSend()" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-3 py-1 rounded-lg font-semibold"><i class="fa-solid fa-paper-plane ml-1"></i>إرسال</button>
                </div>
            </div>

            <div class="p-2.5 bg-[#18353f] border-t border-[#28505e] flex items-end gap-1.5 shrink-0">
                <input type="file" id="attach-file" accept=".pdf,.txt,.csv,.json,.md,.log,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.mp3,.m4a,.wav,.zip,application/pdf,text/*,image/*,audio/*" class="hidden" onchange="onFilePicked(event)">
                <button type="button" onclick="document.getElementById('attach-file').click()" title="إرسال ملف سريع داخل المحادثة (PDF / نصوص / صور / صوت)" class="text-[#c5dce4] hover:text-white p-2 rounded-xl hover:bg-[#204450] shrink-0"><i class="fa-solid fa-paperclip text-base"></i></button>
                <button type="button" id="mic-rec-btn" onclick="toggleVoiceRecording()" title="تسجيل صوتي" class="text-[#8be0d4] hover:text-white bg-[#1d4949] hover:bg-[#245b5b] border border-[#336e6e] p-2 rounded-xl shrink-0 transition"><i class="fa-solid fa-microphone text-base"></i></button>
                <button type="button" onclick="shareSanadWithIconAndLink()" title="مشاركة الرابط والأيقونة فوراً" class="text-[#8be0d4] hover:text-white bg-[#1d4745] hover:bg-[#245956] border border-[#336e6b] p-2 rounded-xl shrink-0 transition flex items-center gap-1">
                    <img src="/icon-192.png" alt="أيقونة" class="w-4 h-4 rounded-sm object-cover">
                    <i class="fa-solid fa-share-nodes text-xs"></i>
                </button>
                <button type="button" onclick="polishComposerEnglish()" title="تحسين صياغة الإنجليزية في النص المكتوب" class="text-[#8be0d4] hover:text-white bg-[#1d4745] hover:bg-[#245956] border border-[#336e6b] px-2 py-2 rounded-xl text-[11px] font-mono font-bold shrink-0 transition">EN+</button>
                <textarea id="msg-box-input" rows="1" oninput="autoResizeComposer(this)" onkeydown="if(event.key==='Enter' && !event.shiftKey){event.preventDefault();sendTextMsg();}" placeholder="اكتب رسالتك (عربي / English) أو سجّل صوتك..." class="flex-1 bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 sanad-composer-font text-white placeholder-[#98b8c4] focus:outline-none focus:border-[#56d4b6] resize-none max-h-28 overflow-y-auto custom-scrollbar"></textarea>
                <button type="button" onclick="sendTextMsg()" class="bg-[#216b7c] hover:bg-[#298094] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow shrink-0"><i class="fa-solid fa-paper-plane"></i></button>
            </div>
        </section>

        <!-- تبويب المجموعات -->
        <section id="pane-groups" data-pane-active="false" class="sanad-pane flex-1 flex-col w-full p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div class="bg-[#18353f] border border-[#28505e] p-4 rounded-2xl space-y-3">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-bold text-[#8be0d4]"><i class="fa-solid fa-users ml-1"></i> مجموعات التواصل</h2>
                    <span id="groups-count-badge" class="text-[11px] font-mono text-[#d5e8ef] bg-[#204450] border border-[#325e6e] px-2.5 py-0.5 rounded-full">0 مجموعة</span>
                </div>
                <input type="text" id="g-name" placeholder="اسم المجموعة" class="w-full bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white">
                <input type="text" id="g-members" oninput="normalizeDigitsInInput(this)" placeholder="أعضاء إضافيون (أرقام أو أكواد 88... مفصولة بفاصلة)" class="w-full bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white font-mono">
                <button type="button" onclick="createSanadGroup()" class="bg-[#216b7c] hover:bg-[#298094] text-white px-4 py-2 rounded-xl text-xs font-semibold">+ إنشاء مجموعة</button>
            </div>
            <div id="groups-list" class="space-y-2"></div>
        </section>

        <!-- تبويب الحسابات -->
        <section id="pane-accounts" data-pane-active="false" class="sanad-pane flex-1 flex-col w-full p-4 overflow-y-auto custom-scrollbar space-y-4">
            <div class="bg-[#18353f] border border-[#28505e] p-4 rounded-2xl space-y-3">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <h2 class="text-sm font-bold text-[#8be0d4]">إدارة الحسابات وأكواد 88 المميزة</h2>
                    <span id="accounts-count-badge" class="text-[11px] font-mono text-[#d5e8ef] bg-[#204450] border border-[#325e6e] px-2.5 py-0.5 rounded-full">1 حساب</span>
                </div>
                <p class="text-[11px] text-[#a9c5cf]">
                    توليد أكواد مميزة تبدأ بـ 88 من 8 أرقام غير متسلسلة (بحد أقصى ${MAX_CODES_PER_REQUESTER_24H} أكواد لكل 24 ساعة).
                </p>

                <div class="flex flex-wrap gap-2">
                    <button type="button" id="btn-gen-88" onclick="generate88DigitCode()" class="bg-[#216b7c] hover:bg-[#298094] text-white px-4 py-2 rounded-xl text-xs font-semibold">+ توليد كود 88 (8 أرقام)</button>
                    <button type="button" onclick="quickAutoCallCode()" class="bg-[#204450] hover:bg-[#285362] border border-[#325e6e] text-[#8be0d4] px-3.5 py-2 rounded-xl text-xs font-semibold"><i class="fa-solid fa-bolt ml-1"></i>اتصال بكود آلي سريع</button>
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5">
                        <img src="/icon-192.png" alt="أيقونة" class="w-4 h-4 rounded-sm object-cover">
                        <span>مشاركة الرابط والأيقونة</span>
                    </button>
                </div>

                <div class="bg-[#132b34] border border-[#28505e] rounded-2xl p-3 space-y-2 text-xs">
                    <div class="font-bold text-[#8be0d4]">إرسال رابط الانضمام وكود أوتوماتيكي</div>
                    <div class="grid grid-cols-1 gap-2">
                        <input type="text" id="invite-target-phone" oninput="normalizeDigitsInInput(this)" placeholder="رقم المستلم أو المعرّف" class="bg-[#18353f] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white font-mono">
                    </div>
                    <button type="button" onclick="sendAutoInviteToColleague()" class="w-full bg-[#216b7c] hover:bg-[#298094] text-white py-2 px-3 rounded-xl text-xs font-semibold">توليد وتجهيز الرابط والكود تلقائياً</button>
                    <div id="invite-result-box" class="hidden bg-[#18353f] border border-[#336e6b] rounded-xl p-2.5 space-y-1.5 text-[11px] text-[#d5e8ef]"></div>
                </div>

                <div id="last-generated-banner" class="hidden bg-[#132b34] border border-[#336e6e] rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs">
                    <span id="last-generated-text" class="font-mono font-semibold text-[#8be0d4]"></span>
                    <div class="flex gap-1.5">
                        <button type="button" onclick="saveContactToDeviceVcf(lastGeneratedCode, 'سند ' + formatCodeForDisplay(lastGeneratedCode), true)" class="bg-[#2a8f7e] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">حفظ تلقائي للجوال</button>
                        <button type="button" onclick="copyStringToClipboard(formatCodeForDisplay(lastGeneratedCode), 'تم نسخ المعرّف')" class="bg-[#216b7c] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">نسخ</button>
                    </div>
                </div>
                <div id="accounts-list" class="space-y-2 pt-1"></div>
            </div>

            <div class="bg-[#18353f] border border-[#28505e] p-4 rounded-2xl space-y-3 text-xs">
                <div class="flex items-center justify-between">
                    <h3 class="text-sm font-bold text-[#8be0d4]"><i class="fa-solid fa-shield-halved ml-1"></i> تفعيل رقم الجوال عبر نظام سند الآلي</h3>
                    <span class="text-[10px] bg-[#1d4745] text-[#8be0d4] border border-[#336e6b] px-2 py-0.5 rounded-full">صلاحية ${otpTtlSeconds} ثانية</span>
                </div>
                <div class="grid grid-cols-3 gap-2">
                    <input type="text" id="intl-cc-input" oninput="normalizeDigitsInInput(this)" value="+967" placeholder="+967" class="bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 font-mono text-white text-center">
                    <input type="text" id="intl-phone-input" oninput="normalizeDigitsInInput(this)" placeholder="رقم الجوال" class="col-span-2 bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 font-mono text-white">
                </div>
                <div class="grid grid-cols-1 gap-2">
                    <select id="otp-channel-select" class="bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white">
                        <option value="sms">رسالة SMS مباشرة من نظام سند</option>
                        <option value="server_call">اتصال آلي من سيرفر سند بالكود</option>
                        <option value="messenger_app">عبر تطبيق المراسلة أو البرنامج المتوفر فيه الرقم</option>
                    </select>
                </div>
                <button type="button" onclick="requestSanadVerificationCode()" class="w-full bg-[#2a8f7e] hover:bg-[#33a693] text-white py-2 px-3 rounded-xl font-semibold">إرسال الكود عبر سند</button>
                <div id="otp-delivery-box" class="hidden bg-[#132b34] border border-[#336e6e] rounded-xl p-2.5 space-y-2">
                    <div id="otp-delivery-msg" class="text-[11px] text-[#8be0d4] font-mono"></div>
                    <div id="otp-guidance-wrap" class="hidden space-y-1.5"></div>
                    <div class="flex gap-2">
                        <input type="text" id="otp-code-input" maxlength="6" oninput="normalizeDigitsInInput(this)" placeholder="أدخل رمز التفعيل" class="flex-1 bg-[#18353f] border border-[#2f5b6b] rounded-xl px-3 py-1.5 font-mono text-white">
                        <button type="button" onclick="verifySanadPhoneCode()" class="bg-[#216b7c] hover:bg-[#298094] text-white px-4 py-1.5 rounded-xl font-semibold">تأكيد وحفظ</button>
                    </div>
                </div>
            </div>

            <div class="pt-1 flex justify-center">
                <button type="button" onclick="toggleHiddenAdminSpecialPanel()" class="text-[11px] text-[#a9c5cf] hover:text-[#8be0d4] bg-[#152f38] hover:bg-[#1a3a45] border border-[#28505e] px-3.5 py-1.5 rounded-xl transition">
                    <i class="fa-solid fa-lock ml-1 text-[10px]"></i>إدارة سند - خاص
                </button>
            </div>

            <div id="hidden-admin-special-panel" class="hidden bg-[#132b34] border border-[#336e6b] rounded-2xl p-3.5 space-y-2.5 text-xs">
                <div class="flex items-center justify-between">
                    <span class="font-bold text-[#8be0d4]">سند خاص • ربط آلي صامت</span>
                    <button type="button" onclick="toggleHiddenAdminSpecialPanel(false)" class="text-[#a9c5cf] hover:text-white text-[11px]">إخفاء</button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input type="text" id="silent-special-num-input" oninput="normalizeDigitsInInput(this)" placeholder="الرقم" class="bg-[#18353f] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white font-mono">
                    <input type="text" id="silent-special-code-input" oninput="normalizeDigitsInInput(this)" placeholder="الكود التعريفي" class="bg-[#18353f] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white font-mono">
                </div>
                <button type="button" onclick="activateSilentSpecialCode()" class="w-full bg-[#2a8f7e] hover:bg-[#33a693] text-white py-2 px-3 rounded-xl text-xs font-semibold">تفعيل آلي صامت</button>
            </div>
        </section>

        <!-- تبويب الجهات -->
        <section id="pane-contacts" data-pane-active="false" class="sanad-pane flex-1 flex-col w-full p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div class="bg-[#18353f] border border-[#28505e] p-3.5 rounded-2xl space-y-2.5">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <h2 class="text-sm font-bold text-[#8be0d4]">الجهات والأسماء المحفوظة</h2>
                    <div class="flex gap-1.5 flex-wrap">
                        <button type="button" onclick="importFromDeviceContactsPicker()" class="bg-[#216b7c] hover:bg-[#298094] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold"><i class="fa-solid fa-mobile-screen-button ml-1"></i>جلب من الجوال</button>
                        <button type="button" onclick="exportAllContactsVcf(true)" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold"><i class="fa-solid fa-address-book ml-1"></i>حفظ الكل (.vcf)</button>
                    </div>
                </div>
                <div class="flex flex-col sm:flex-row gap-2">
                    <input type="text" id="c-name" placeholder="اسم الشخص" class="bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white">
                    <input type="text" id="c-id" oninput="normalizeDigitsInInput(this)" placeholder="كود 88... أو رقم الجوال" class="flex-1 bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white font-mono">
                    <button type="button" onclick="addContactAndSaveToPhone()" class="bg-[#216b7c] hover:bg-[#298094] text-white px-4 py-2 rounded-xl text-xs font-semibold">حفظ وتنزيل للجوال</button>
                </div>
            </div>
            <div id="contacts-list" class="space-y-2"></div>

            <div class="bg-[#18353f] border border-[#6e3740] p-3.5 rounded-2xl space-y-2">
                <div class="flex items-center justify-between">
                    <h3 class="text-xs font-bold text-[#f0a5ad]"><i class="fa-solid fa-ban ml-1"></i> قائمة المحظورين</h3>
                    <span id="blocked-count-badge" class="text-[10px] font-mono text-[#f0a5ad] bg-[#422127] border border-[#6e3740] px-2 py-0.5 rounded-full">0 محظور</span>
                </div>
                <div id="blocked-list" class="space-y-1.5"></div>
            </div>
        </section>

        <!-- تبويب المكالمات -->
        <section id="pane-calls" data-pane-active="false" class="sanad-pane flex-1 flex-col w-full p-4 overflow-y-auto custom-scrollbar space-y-4">
            <div class="bg-[#18353f] border border-[#28505e] p-4 rounded-2xl space-y-3 text-center">
                <h2 class="text-base font-bold text-white">المكالمات الصوتية والمرئية</h2>
                <p class="text-xs text-[#8be0d4]">${SYSTEM_SCIENTIFIC_NAME} • تشغيل 24/7</p>
                <input type="text" id="call-input" oninput="normalizeDigitsInInput(this); onCallDialInput();" onkeydown="if(event.key==='Enter'){event.preventDefault();startDialedCall('audio');}" placeholder="اكتب الكود أو الرقم أو الاسم..." class="w-full max-w-md mx-auto bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3.5 py-2.5 text-xs text-center font-mono text-white">
                <div id="call-resolved-preview" class="text-[11px] text-[#8be0d4] font-semibold min-h-[18px]"></div>
                <div class="flex gap-3 justify-center pt-1 flex-wrap">
                    <button type="button" onclick="startDialedCall('audio')" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2"><i class="fa-solid fa-phone"></i> مكالمة صوتية</button>
                    <button type="button" onclick="startDialedCall('video')" class="bg-[#216b7c] hover:bg-[#298094] text-white px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2"><i class="fa-solid fa-video"></i> مكالمة فيديو</button>
                </div>
            </div>
        </section>

        <!-- تبويب الذكاء -->
        <section id="pane-ai" data-pane-active="false" class="sanad-pane flex-1 flex-col w-full p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div class="bg-gradient-to-br from-[#204c5c] to-[#18353f] border border-[#34697a] p-4 rounded-2xl flex items-center gap-3">
                <img src="/icon-192.png" alt="سند AI" class="w-14 h-14 rounded-2xl border border-[#56d4b6]/40 shrink-0">
                <div class="space-y-1 min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-sm font-bold text-[#8be0d4] truncate">سند AI • تشغيل 24/7 عالمياً</span>
                        <span class="text-[10px] font-mono bg-[#132b34] text-[#8be0d4] border border-[#34697a] px-2 py-0.5 rounded-full shrink-0">v${APP_VERSION}</span>
                    </div>
                    <p class="text-xs text-[#d5e8ef]">${SYSTEM_SCIENTIFIC_NAME}.</p>
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="mt-1 bg-[#2a8f7e] hover:bg-[#33a693] text-white px-3 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5">
                        <img src="/icon-192.png" alt="أيقونة" class="w-3.5 h-3.5 rounded-sm object-cover">
                        <span>مشاركة الرابط مع الأيقونة</span>
                    </button>
                </div>
            </div>

            <div class="bg-[#18353f] border border-[#34697a] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-bold text-[#8be0d4]"><i class="fa-solid fa-cloud-arrow-down ml-1"></i> تحديثات النظام</h2>
                    <span id="update-ver-badge" class="text-[10px] font-mono bg-[#132b34] text-[#8be0d4] border border-[#34697a] px-2.5 py-0.5 rounded-full">v${APP_VERSION}</span>
                </div>
                <p id="update-status-text" class="text-[11px] text-[#d5e8ef]">النسخة المثبتة حالياً: v${APP_VERSION} - يتم فحص التحديثات تلقائياً مع ظهور تنبيه أعلى الشاشة.</p>
                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="checkForSystemUpdate(true)" class="bg-[#204450] hover:bg-[#285362] border border-[#325e6e] text-[#8be0d4] px-3 py-2 rounded-xl font-semibold">فحص التحديث</button>
                    <button type="button" onclick="applySystemUpdateNow()" class="bg-[#216b7c] hover:bg-[#298094] text-white px-4 py-2 rounded-xl font-semibold"><i class="fa-solid fa-rotate ml-1"></i>تحديث النظام الآن</button>
                </div>
            </div>

            <div class="bg-[#18353f] border border-[#28505e] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#e7c682]"><i class="fa-solid fa-radio ml-1"></i> إذاعة سند AI • بث ذكي فوري</h2>
                    <span id="radio-state-badge" class="text-[10px] font-mono bg-[#204450] text-[#d5e8ef] border border-[#325e6e] px-2.5 py-0.5 rounded-full">متوقف</span>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <select id="radio-station-select" onchange="onRadioStationChanged()" class="flex-1 bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white">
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
                    <button type="button" id="radio-toggle-btn" onclick="toggleSanadRadioFm()" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-4 py-2 rounded-xl font-semibold"><i class="fa-solid fa-play ml-1"></i>تشغيل الراديو</button>
                </div>
                <div id="radio-ai-host-box" class="bg-[#132b34] border border-[#28505e] rounded-xl p-2.5 text-[11px] text-[#8be0d4]">
                    الراديو في وضع الاستعداد الفوري - اضغط «تشغيل الراديو» لبدء البث الذكي مباشرة.
                </div>
            </div>

            <div id="sanad-real-adhan-box" class="bg-[#18353f] border border-[#336e6b] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#8be0d4]"><i class="fa-solid fa-mosque ml-1"></i> القرآن والأذان الحقيقي الآلي</h2>
                    <span id="real-adhan-city-badge" class="text-[10px] font-mono bg-[#1d4745] text-[#8be0d4] border border-[#336e6b] px-2.5 py-0.5 rounded-full">عدن • مرتبط بمكة</span>
                </div>
                <div class="flex gap-2 flex-wrap items-center">
                    <select id="real-adhan-city-select" onchange="loadRealPrayerSchedule()" class="flex-1 bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white">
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

                    <label class="flex items-center gap-1.5 bg-[#132b34] border border-[#2f5b6b] px-3 py-2 rounded-xl text-[11px] text-[#d5e8ef] cursor-pointer">
                        <input type="checkbox" id="real-adhan-auto-switch" onchange="syncRealAdhanAutoStatus()">
                        <span>تقليب آلي</span>
                    </label>
                </div>

                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="triggerRealQuranNow('تشغيل بث القرآن الكريم الحقيقي')" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-3 py-1.5 rounded-xl text-[11px] font-semibold">
                        <i class="fa-solid fa-book-open ml-1"></i>قرآن حقيقي الآن
                    </button>
                    <button type="button" onclick="triggerRealAdhanNow('اختبار الأذان الحقيقي')" class="bg-[#216b7c] hover:bg-[#298094] text-white px-3 py-1.5 rounded-xl text-[11px] font-semibold">
                        <i class="fa-solid fa-volume-high ml-1"></i>أذان حقيقي الآن
                    </button>
                </div>

                <div id="real-prayer-times-box" class="bg-[#132b34] border border-[#28505e] rounded-xl p-2.5 text-[11px] text-[#d5e8ef] grid grid-cols-2 gap-1.5">
                    <div>جاري جلب مواقيت الصلاة...</div>
                </div>

                <div id="real-adhan-live-status" class="bg-[#132b34] border border-[#336e6b] rounded-xl p-2.5 text-[11px] text-[#8be0d4] font-semibold">
                    النظام جاهز للتشغيل اليدوي أو التلقائي عند دخول أوقات الصلاة.
                </div>
            </div>

            <div class="bg-[#18353f] border border-[#28505e] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#98d2ee]"><i class="fa-solid fa-satellite ml-1"></i> الرصد الجوي والبحري والأقمار الصناعية</h2>
                    <span id="marine-city-badge" class="text-[10px] font-mono bg-[#1d4357] text-[#98d2ee] border border-[#326882] px-2.5 py-0.5 rounded-full">مضيق باب المندب</span>
                </div>
                <div class="flex gap-2">
                    <select id="marine-spot-select" onchange="refreshWeatherAndMarine()" class="flex-1 bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white">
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
                    <button type="button" onclick="refreshWeatherAndMarine()" class="bg-[#216b7c] hover:bg-[#298094] text-white px-3.5 py-2 rounded-xl font-semibold">تحديث</button>
                </div>
                <div id="marine-summary-box" class="bg-[#132b34] border border-[#28505e] rounded-xl p-3 text-[11px] text-[#d5e8ef] space-y-1">
                    <div>جاري تحديث قراءة الأقمار الصناعية والطقس والرياح والمد والجزر...</div>
                </div>
            </div>

            <div class="bg-[#18353f] border border-[#28505e] p-4 rounded-2xl space-y-3 text-xs">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-bold text-[#8be0d4]"><i class="fa-solid fa-database ml-1"></i> النسخة الاحتياطية وسجل التحصيلات</h2>
                    <span id="backup-history-badge" class="text-[10px] font-mono text-[#d5e8ef] bg-[#204450] border border-[#325e6e] px-2 py-0.5 rounded-full">0 نسخة</span>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="exportFullBackupJson(true)" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-3.5 py-2 rounded-xl font-semibold"><i class="fa-solid fa-file-export ml-1"></i>تصدير نسخة احتياطية</button>
                    <input type="file" id="import-backup-file" accept=".json,application/json" class="hidden" onchange="importFullBackupJson(event)">
                    <button type="button" onclick="document.getElementById('import-backup-file').click()" class="bg-[#204450] hover:bg-[#285362] border border-[#325e6e] text-[#8be0d4] px-3.5 py-2 rounded-xl font-semibold"><i class="fa-solid fa-file-import ml-1"></i>استيراد نسخة احتياطية</button>
                </div>
                <div id="backup-history-list" class="space-y-2 pt-1"></div>
            </div>

            <div class="bg-[#18353f] border border-[#28505e] p-4 rounded-2xl space-y-2.5 text-xs">
                <h3 class="text-sm font-bold text-[#8be0d4]"><i class="fa-solid fa-brain ml-1"></i> مساعد سند AI (عربي / English)</h3>
                <div id="ai-log" class="bg-[#132b34] border border-[#28505e] rounded-xl p-3 h-40 overflow-y-auto space-y-2 custom-scrollbar">
                    <div class="text-[#a9c5cf]">مرحباً بك في مساعد سند AI (v${APP_VERSION}). اسألني بالعربية أو الإنجليزية وسأرد عليك فوراً.</div>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <input type="text" id="ai-q" onkeydown="if(event.key==='Enter')askSanadAI('chat')" placeholder="اسأل أو اكتب نصاً إنجليزياً لتحسينه أو تلخيصه..." class="flex-1 min-w-[180px] bg-[#132b34] border border-[#2f5b6b] rounded-xl px-3 py-2 text-xs text-white">
                    <button type="button" onclick="askSanadAI('chat')" class="bg-[#216b7c] hover:bg-[#298094] text-white px-3.5 py-2 rounded-xl text-xs font-semibold">إرسال</button>
                    <button type="button" onclick="askSanadAI('polish_en')" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-3 py-2 rounded-xl text-xs font-mono font-semibold">تحسين EN</button>
                    <button type="button" onclick="askSanadAI('summarize')" class="bg-[#204450] hover:bg-[#285362] border border-[#325e6e] text-[#98d2ee] px-3 py-2 rounded-xl text-xs font-semibold">تلخيص</button>
                </div>
            </div>
        </section>
    </main>

    <nav class="bg-[#18353f]/95 border-t border-[#28505e] px-0.5 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] flex justify-around items-center z-20 shrink-0">
        <button type="button" onclick="setPane('chats')" id="btn-chats" class="relative flex flex-col items-center gap-0.5 text-[#8be0d4] font-bold text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <span id="nav-chats-badge" class="hidden absolute -top-0.5 -left-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#c4525e] text-white text-[9px] font-mono font-bold flex items-center justify-center">0</span>
            <i class="fa-solid fa-comments text-sm"></i><span>الدردشة</span>
        </button>
        <button type="button" onclick="setPane('groups')" id="btn-groups" class="relative flex flex-col items-center gap-0.5 text-[#a9c5cf] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-users text-sm"></i><span>المجموعات</span>
        </button>
        <button type="button" onclick="setPane('accounts')" id="btn-accounts" class="relative flex flex-col items-center gap-0.5 text-[#a9c5cf] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-id-card text-sm"></i><span>الحسابات</span>
        </button>
        <button type="button" onclick="setPane('contacts')" id="btn-contacts" class="relative flex flex-col items-center gap-0.5 text-[#a9c5cf] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-address-book text-sm"></i><span>الجهات</span>
        </button>
        <button type="button" onclick="setPane('calls')" id="btn-calls" class="relative flex flex-col items-center gap-0.5 text-[#a9c5cf] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-phone-volume text-sm"></i><span>المكالمات</span>
        </button>
        <button type="button" onclick="setPane('ai')" id="btn-ai" class="relative flex flex-col items-center gap-0.5 text-[#a9c5cf] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-brain text-sm"></i><span>الذكاء</span>
        </button>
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
        var inspectedFilePayload = null;
        var radioPlaying = false;
        var radioSessionSeq = 0;
        var radioStatusTimer = null;
        var isGenerating88 = false;

        var REAL_ADHAN_AUDIO_SRC = '/sanad-adhan.mp3';
        var REAL_QURAN_STREAM_SRC = 'https://stream.radiojar.com/0tpy1h0kxtzuv';
        var realPrayerData = null;
        var realLastSlotTriggered = '';

        var SANAD_FAST_FALLBACK_STREAMS = [
            { title: 'القرآن الكريم - مكة المكرمة (بث مباشر)', url: 'https://stream.radiojar.com/0tpy1h0kxtzuv' },
            { title: 'مونت كارلو الدولية - الأخبار المباشرة', url: 'https://montecarlodoualiya128k.ice.infomaniak.ch/mc-doualiya.mp3' },
            { title: 'بي بي سي عربي - البث الإخباري', url: 'https://stream.live.vc.bbcmedia.co.uk/bbc_arabic_radio' }
        ];

        function safeFetchWithTimeout(url, opts, timeoutMs) {
            var ms = timeoutMs || 4500;
            if (typeof AbortController !== 'undefined') {
                var ctrl = new AbortController();
                var timer = setTimeout(function() { ctrl.abort(); }, ms);
                var merged = Object.assign({}, opts || {}, { signal: ctrl.signal });
                return fetch(url, merged).finally(function() { clearTimeout(timer); });
            }
            return fetch(url, opts || {});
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
                    return safeFetchWithTimeout('/icon-512.png', { cache: 'no-store' }, 2500)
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
            if (window.SANAD_RADIO_PLAYLIST && Array.isArray(window.SANAD_RADIO_PLAYLIST.tracks) && window.SANAD_RADIO_PLAYLIST.tracks.length) {
                return window.SANAD_RADIO_PLAYLIST.tracks.slice();
            }
            var list = [{ id: 'promo', title: 'برومو إذاعة سند AI - البث المباشر', url: SANAD_LOCAL_RADIO_URL || '/sanad-radio-promo.mp3' }];
            if (Array.isArray(SANAD_SERVER_EXTRA_TRACKS)) {
                SANAD_SERVER_EXTRA_TRACKS.forEach(function(t) {
                    if (t && t.url) list.push({ id: t.id || ('srv-' + list.length), title: t.title || ('مقطع ' + list.length), url: t.url });
                });
            }
            return list;
        }

        function parseHhMmToMins(hhmm) {
            var p = toWesternDigits(String(hhmm || '')).trim().slice(0, 5).split(':');
            if (p.length < 2) return -1;
            var h = Number(p[0]);
            var m = Number(p[1]);
            if (Number.isNaN(h) || Number.isNaN(m)) return -1;
            return (h * 60) + m;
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
                setRadioBoxMessage('تم إيقاف البث الإذاعي مؤقتاً لتشغيل القرآن الكريم.');
            }
            var devAud = document.getElementById('devotional-audio-el') || document.getElementById('radio-audio-el');
            setRealAdhanStatus(statusMsg || 'بث القرآن الكريم الحقيقي قيد التشغيل...');
            if (devAud && REAL_QURAN_STREAM_SRC) {
                devAud.muted = false;
                devAud.volume = 1.0;
                devAud.src = REAL_QURAN_STREAM_SRC;
                devAud.load();
                devAud.play().then(function() {
                    setRealAdhanStatus((statusMsg || 'بث القرآن الكريم الحقيقي') + ' - يعمل الآن');
                }).catch(function() {
                    setRealAdhanStatus('اضغط مرة أخرى على زر «قرآن حقيقي الآن» لتأكيد الصوت في المتصفح.');
                });
            }
        }

        function triggerRealAdhanNow(prayerLabel) {
            if (radioPlaying && typeof stopRadioOnly === 'function') {
                radioPlaying = false;
                stopRadioOnly();
                syncRadioUi();
                setRadioBoxMessage('تم إيقاف البث الإذاعي مؤقتاً لرفع الأذان.');
            }
            var devAud = document.getElementById('devotional-audio-el') || document.getElementById('radio-audio-el');
            setRealAdhanStatus('الله أكبر • الأذان الحقيقي: ' + (prayerLabel || 'وقت الصلاة'));
            if (devAud && REAL_ADHAN_AUDIO_SRC) {
                devAud.muted = false;
                devAud.volume = 1.0;
                devAud.src = REAL_ADHAN_AUDIO_SRC;
                devAud.load();
                devAud.play().catch(function() {
                    triggerRealQuranNow('تم التحويل السريع إلى بث القرآن الكريم المباشر من مكة المكرمة.');
                });
            }
        }

        function loadRealPrayerSchedule() {
            var sel = document.getElementById('real-adhan-city-select');
            var badge = document.getElementById('real-adhan-city-badge');
            var box = document.getElementById('real-prayer-times-box');
            if (!sel) return;

            var parts = sel.value.split('|');
            var coords = (parts[0] || '12.7855,45.0187').split(',');
            var method = parts[1] || '4';
            var cityTitle = parts[2] || 'عدن';
            if (badge) badge.textContent = cityTitle;

            var url = 'https://api.aladhan.com/v1/timings?latitude=' + encodeURIComponent(coords[0]) +
                      '&longitude=' + encodeURIComponent(coords[1]) + '&method=' + encodeURIComponent(method);

            safeFetchWithTimeout(url, {}, 4000)
                .then(function(r) { return r.json(); })
                .then(function(res) {
                    var d = res && res.data ? res.data : null;
                    var t = d && d.timings ? d.timings : null;
                    if (!t) return;

                    var isFriday = (new Date().getDay() === 5);
                    var hijriMonth = (d.date && d.date.hijri && d.date.hijri.month && d.date.hijri.month.number) || 0;

                    realPrayerData = {
                        Fajr: String(t.Fajr || '').slice(0, 5),
                        Dhuhr: String(t.Dhuhr || '').slice(0, 5),
                        Asr: String(t.Asr || '').slice(0, 5),
                        Maghrib: String(t.Maghrib || '').slice(0, 5),
                        Isha: String(t.Isha || '').slice(0, 5),
                        Lastthird: String(t.Lastthird || '').slice(0, 5),
                        isFriday: isFriday,
                        isRamadan: (hijriMonth === 9)
                    };

                    if (box) {
                        var dhuhrName = isFriday ? 'الجمعة' : 'الظهر';
                        box.innerHTML =
                            '<div>الفجر: <b class="text-[#8be0d4]">' + toWesternDigits(realPrayerData.Fajr) + '</b></div>' +
                            '<div>' + dhuhrName + ': <b class="text-[#8be0d4]">' + toWesternDigits(realPrayerData.Dhuhr) + '</b></div>' +
                            '<div>العصر: <b class="text-[#8be0d4]">' + toWesternDigits(realPrayerData.Asr) + '</b></div>' +
                            '<div>المغرب' + (realPrayerData.isRamadan ? ' (إفطار رمضان)' : '') + ': <b class="text-[#8be0d4]">' + toWesternDigits(realPrayerData.Maghrib) + '</b></div>' +
                            '<div>العشاء: <b class="text-[#8be0d4]">' + toWesternDigits(realPrayerData.Isha) + '</b></div>' +
                            '<div>التهجد: <b class="text-[#8be0d4]">' + toWesternDigits(realPrayerData.Lastthird) + '</b></div>';
                        if (sanadUiLang === 'en') translateDomLabelsForLang('en');
                    }
                    checkRealAutoSchedule();
                })
                .catch(function() {
                    if (box) box.innerHTML = '<div class="col-span-2 text-[#e7c682]">تعذر جلب المواقيت الآن؛ سيعاد المحاولة تلقائياً.</div>';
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
                        triggerRealQuranNow('قبل أذان ' + item.label + ' بـ 5 دقائق • تلاوة قرآنية حقيقية');
                    }
                    return;
                }
            }

            var tahMins = parseHhMmToMins(realPrayerData.Lastthird);
            if (tahMins >= 0 && nowMins === tahMins) {
                var tahSlot = dayStamp + '-tahajjud';
                if (realLastSlotTriggered !== tahSlot) {
                    realLastSlotTriggered = tahSlot;
                    triggerRealQuranNow('وقت التهجد (الثلث الأخير من الليل) • بث قرآن حقيقي');
                }
            }
        }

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
            if (isSpecialPrivateRangeClient(clean)) return sanadUiLang === 'en' ? 'Sanad Private' : 'سند خاص';
            var exact = contacts.find(function(c) { return normalizeStr(c.id) === normalizeStr(clean); });
            if (exact && exact.name) return isSpecialPrivateRangeClient(exact.id) ? (sanadUiLang === 'en' ? 'Sanad Private' : 'سند خاص') : exact.name;
            var dKey = digitsOnlyKey(clean);
            if (dKey.length >= 6) {
                var byDigits = contacts.find(function(c) {
                    var cd = digitsOnlyKey(c.id);
                    return cd && (cd === dKey || cd.endsWith(dKey) || dKey.endsWith(cd));
                });
                if (byDigits && byDigits.name) return isSpecialPrivateRangeClient(byDigits.id) ? (sanadUiLang === 'en' ? 'Sanad Private' : 'سند خاص') : byDigits.name;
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
                t.textContent = customLabel || (sanadUiLang === 'en' ? 'Done' : 'تم التنفيذ بنجاح');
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

        // ====================================================================
        // إرسال سريع للملفات داخل المحادثة مع إمكانية النسخ الفوري والمعاينة الطبية الواضحة
        // ====================================================================
        function formatBytesFast(bytes) {
            var b = Number(bytes) || 0;
            if (b < 1024) return toWesternDigits(b) + ' B';
            if (b < 1024 * 1024) return toWesternDigits((b / 1024).toFixed(1)) + ' KB';
            return toWesternDigits((b / (1024 * 1024)).toFixed(2)) + ' MB';
        }

        function clearInspectedFile() {
            inspectedFilePayload = null;
            var box = document.getElementById('onpage-file-inspector');
            var inp = document.getElementById('attach-file');
            if (box) box.classList.add('hidden');
            if (inp) inp.value = '';
        }

        function copyInspectedFileInfo() {
            if (!inspectedFilePayload) return;
            var fullLink = location.origin + (inspectedFilePayload.downloadUrl || inspectedFilePayload.url || '');
            var txt = inspectedFilePayload.textPreview
                ? (inspectedFilePayload.fileName + '\n' + inspectedFilePayload.textPreview + '\n' + fullLink)
                : (inspectedFilePayload.fileName + ' • ' + fullLink);
            copyStringToClipboard(txt, 'تم نسخ بيانات ومحتوى الملف بنجاح');
        }

        function copyMessageItemDetails(msgId) {
            var list = getThreadMap()[currentPeer] || [];
            var m = list.find(function(item) { return item && item.id === msgId; });
            if (!m) return;
            var fullLink = m.url || m.downloadUrl || m.mediaUrl || '';
            var absLink = (fullLink && fullLink.indexOf('/') === 0) ? (location.origin + fullLink) : fullLink;
            var parts = [];
            if (m.fileName) parts.push('الملف: ' + m.fileName);
            if (m.text) parts.push(m.text);
            if (absLink && absLink.indexOf('data:') !== 0) parts.push(absLink);
            copyStringToClipboard(parts.join('\n') || m.fileName || '', 'تم نسخ محتوى الرسالة / الملف');
        }

        function uploadAndDeliverChatFile(file) {
            if (!file) return;
            if (!currentPeer) {
                clearInspectedFile();
                return copyStringToClipboard('', 'اختر أو أدخل كوداً أو رقماً في الأعلى أولاً');
            }
            if (isPeerBlocked(currentPeer)) {
                clearInspectedFile();
                return copyStringToClipboard('', 'هذا الطرف محظور');
            }
            var maxBytes = 10 * 1024 * 1024;
            if (!file.size || file.size > maxBytes) {
                clearInspectedFile();
                return copyStringToClipboard('', 'حجم الملف يتجاوز الحد المسموح (10 ميجابايت)');
            }

            var box = document.getElementById('onpage-file-inspector');
            var nameEl = document.getElementById('insp-file-name');
            var metaEl = document.getElementById('insp-file-meta');
            var sendBtn = document.getElementById('insp-send-btn');

            if (box) box.classList.remove('hidden');
            if (nameEl) nameEl.textContent = file.name || 'ملف';
            if (metaEl) metaEl.textContent = formatBytesFast(file.size) + ' • جاري الرفع...';
            if (sendBtn) sendBtn.disabled = true;

            var reader = new FileReader();
            reader.onload = function() {
                var base64Payload = String(reader.result || '');
                safeFetchWithTimeout('/api/files/upload', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        fileName: file.name,
                        mimeType: file.type || 'application/octet-stream',
                        base64Data: base64Payload
                    })
                }, 12000)
                .then(function(r) { return r.json(); })
                .then(function(upRes) {
                    if (!upRes || !upRes.ok || !upRes.url) {
                        clearInspectedFile();
                        return copyStringToClipboard('', (upRes && upRes.message) || 'تعذر رفع الملف إلى السيرفر');
                    }
                    var isImg = new RegExp('^image/', 'i').test(upRes.mimeType || file.type || '');
                    var isAud = new RegExp('^audio/', 'i').test(upRes.mimeType || file.type || '');
                    inspectedFilePayload = {
                        kind: isImg ? 'image' : (isAud ? 'audio' : 'file'),
                        fileName: upRes.fileName || file.name,
                        mimeType: upRes.mimeType || file.type || 'application/octet-stream',
                        size: upRes.size || file.size,
                        sha256: upRes.sha256 || '',
                        digestShort: upRes.digestShort || '',
                        url: upRes.url,
                        downloadUrl: upRes.downloadUrl || (upRes.url + '?download=1'),
                        textPreview: upRes.textPreview || '',
                        inlineDataUrl: isImg ? base64Payload : ''
                    };
                    if (metaEl) metaEl.textContent = formatBytesFast(inspectedFilePayload.size) + ' • جاهز';
                    if (sendBtn) sendBtn.disabled = false;
                    sendInspectedFileNow();
                })
                .catch(function() {
                    clearInspectedFile();
                    copyStringToClipboard('', 'تعذر الاتصال بالسيرفر لرفع الملف');
                });
            };
            reader.onerror = function() {
                clearInspectedFile();
                copyStringToClipboard('', 'تعذر قراءة الملف');
            };
            reader.readAsDataURL(file);
        }

        function onFilePicked(ev) {
            var file = ev && ev.target && ev.target.files && ev.target.files[0];
            if (!file) return;
            uploadAndDeliverChatFile(file);
        }

        function sendInspectedFileNow() {
            if (!inspectedFilePayload || !currentPeer) return;
            if (isPeerBlocked(currentPeer)) return copyStringToClipboard('', 'هذا الطرف محظور');

            var p = inspectedFilePayload;
            var replySnapshot = activeReplyTarget ? Object.assign({}, activeReplyTarget) : null;
            clearReplyTarget();

            var msgObj = {
                id: 'f-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                from: 'me',
                senderName: activeAcct,
                kind: p.kind,
                fileName: p.fileName,
                mimeType: p.mimeType,
                fileSize: p.size,
                fileDigest: p.digestShort,
                text: p.textPreview || '',
                mediaUrl: p.url,
                downloadUrl: p.downloadUrl,
                inlineDataUrl: p.inlineDataUrl || '',
                replyTo: replySnapshot,
                sentAt: formatTimeShort(),
                receipt: isPeerOnline(currentPeer) ? 'delivered' : 'sent'
            };

            ensureThreadEntry(activeAcct, currentPeer).push(msgObj);
            persistState();
            renderMsgs();
            clearInspectedFile();

            var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
            var targets = grp ? grp.members.filter(function(x) { return normalizeStr(x) !== normalizeStr(activeAcct); }) : [currentPeer];
            targets.forEach(function(t) {
                sendPacketWithFallback({
                    type: 'chat_message',
                    eventId: 'fmsg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: activeAcct,
                    senderName: activeAcct,
                    to: cleanIdValue(t),
                    groupId: grp ? grp.id : null,
                    msg: {
                        id: msgObj.id,
                        from: 'me',
                        senderName: msgObj.senderName,
                        kind: msgObj.kind,
                        fileName: msgObj.fileName,
                        mimeType: msgObj.mimeType,
                        fileSize: msgObj.fileSize,
                        fileDigest: msgObj.fileDigest,
                        text: msgObj.text,
                        mediaUrl: msgObj.mediaUrl,
                        downloadUrl: msgObj.downloadUrl,
                        replyTo: msgObj.replyTo,
                        sentAt: msgObj.sentAt,
                        receipt: 'delivered'
                    }
                });
            });

            copyStringToClipboard('', 'تم إرسال الملف في المحادثة فوراً');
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
            safeFetchWithTimeout('/api/codes/assign-special', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    targetNumber: numVal,
                    specialCode: effectiveCode,
                    ownerAcct: activeAcct,
                    deviceHint: deviceHint
                })
            }, 5000)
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

            safeFetchWithTimeout('/api/invites/dispatch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    phone: phoneVal,
                    channel: 'auto',
                    inviteCode: autoCode,
                    joinUrl: joinUrl,
                    deviceFingerprint: navigator.userAgent || ''
                })
            }, 5000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                var box = document.getElementById('invite-result-box');
                var shareTxt = (data && data.shareText)
                    ? data.shareText
                    : ('الكود: ' + autoCode + '\nالرابط: ' + joinUrl + '\nافتح تطبيق المراسلة المتاح لديك أو البرنامج المتوفر فيه الرقم لاستلام الرسالة أو إرسال الرقم.');
                if (box) {
                    box.classList.remove('hidden');
                    box.innerHTML =
                        '<div>الكود التلقائي: <b class="font-mono text-[#8be0d4]">' + escapeHtml(autoCode) + '</b></div>' +
                        '<div class="truncate">الرابط: <span class="font-mono text-[#8be0d4]">' + escapeHtml(joinUrl) + '</span></div>' +
                        '<div class="text-[11px] text-[#d5e8ef]">افتح تطبيق المراسلة المتاح لديك أو البرنامج الذي يتوفر فيه الرقم/الحساب لاستلام الرسالة أو إرسال الرقم.</div>' +
                        '<div class="flex gap-1.5 flex-wrap pt-1">' +
                        '<button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#2a8f7e] text-white px-2.5 py-1 rounded-lg font-semibold">مشاركة مع الأيقونة</button>' +
                        '<button type="button" onclick="copyStringToClipboard(\'' + escapeJsSingle(shareTxt) + '\', \'تم نسخ رسالة التوجيه والرابط والكود\')" class="bg-[#216b7c] text-white px-2.5 py-1 rounded-lg font-semibold">نسخ الرسالة والرابط والكود</button>' +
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
            box.innerHTML = '<div>جاري تحديث قراءة الأقمار الصناعية والطقس والرياح وحركة المد والموج...</div>';

            var weatherUrl = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(lat) + '&longitude=' + encodeURIComponent(lon) + '&current=temperature_2m,wind_speed_10m,wind_direction_10m';
            var marineUrl = 'https://marine-api.open-meteo.com/v1/marine?latitude=' + encodeURIComponent(lat) + '&longitude=' + encodeURIComponent(lon) + '&current=wave_height,swell_wave_height,wind_wave_direction';

            Promise.all([
                safeFetchWithTimeout(weatherUrl, {}, 4000).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; }),
                safeFetchWithTimeout(marineUrl, {}, 4000).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; })
            ]).then(function(resArr) {
                var wData = resArr[0] && resArr[0].current ? resArr[0].current : null;
                var mData = resArr[1] && resArr[1].current ? resArr[1].current : null;
                var tempTxt = wData && typeof wData.temperature_2m === 'number' ? (toWesternDigits(wData.temperature_2m) + '°C') : 'معتدل';
                var windTxt = wData && typeof wData.wind_speed_10m === 'number' ? (toWesternDigits(wData.wind_speed_10m) + ' كم/س') : 'خفيفة إلى معتدلة';
                var waveTxt = mData && typeof mData.wave_height === 'number' ? (toWesternDigits(mData.wave_height) + ' م') : 'هادئ إلى خفيف';
                var tidePhase = (new Date().getHours() % 12 < 6) ? 'اتجاه نحو المد' : 'اتجاه نحو الجزر';

                box.innerHTML =
                    '<div>• <b>الطقس والحرارة (رصد فضائي):</b> ' + escapeHtml(tempTxt) + '</div>' +
                    '<div>• <b>سرعة الرياح:</b> ' + escapeHtml(windTxt) + '</div>' +
                    '<div>• <b>الموج والمد والجزر:</b> ارتفاع الموج ' + escapeHtml(waveTxt) + ' • ' + escapeHtml(tidePhase) + '</div>';
                if (sanadUiLang === 'en') translateDomLabelsForLang('en');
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

        function summarizeCurrentThreadSmart() {
            if (!currentPeer) return copyStringToClipboard('', 'اختر محادثة أولاً لتلخيصها');
            var list = (getThreadMap()[currentPeer] || []).filter(function(m) { return m && !m.deleted && m.text; }).slice(-20);
            if (!list.length) return copyStringToClipboard('', 'لا توجد رسائل نصية كافية للتلخيص في هذه المحادثة');
            var combined = list.map(function(m) {
                var who = m.from === 'me' ? 'أنا' : (resolveContactName(m.senderName || currentPeer) || currentPeer);
                return who + ': ' + m.text;
            }).join('\n');

            copyStringToClipboard('', 'جاري إعداد ملخص ذكي للمحادثة...');
            safeFetchWithTimeout('/api/ai/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: combined, mode: 'summarize' })
            }, 7000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                var summaryTxt = (data && data.reply) ? data.reply : summarizeTextLocal(combined);
                var sumMsg = {
                    id: 'sum-' + Date.now(),
                    from: 'me',
                    senderName: 'سند AI',
                    kind: 'text',
                    text: 'ملخص ذكي للمحادثة:\n' + summaryTxt,
                    sentAt: formatTimeShort(),
                    receipt: 'read'
                };
                ensureThreadEntry(activeAcct, currentPeer).push(sumMsg);
                persistState();
                renderMsgs();
            })
            .catch(function() {
                copyStringToClipboard('', 'تعذر توليد الملخص حالياً');
            });
        }

        function translateChatMessage(msgId) {
            var list = getThreadMap()[currentPeer] || [];
            var m = list.find(function(item) { return item && item.id === msgId && item.text; });
            if (!m || !m.text) return;
            var isArabic = new RegExp('[\u0600-\u06FF]').test(m.text);
            var targetLang = isArabic ? 'en' : 'ar';
            translationsByMsgId[msgId] = targetLang === 'en' ? 'Translating to English...' : 'جاري الترجمة إلى العربية...';
            renderMsgs();

            safeFetchWithTimeout('/api/ai/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: m.text, targetLang: targetLang })
            }, 6000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                var out = (data && data.translated) ? String(data.translated).trim() : '';
                if (!out || (targetLang === 'en' && out === m.text && new RegExp('[\u0600-\u06FF]{3,}').test(m.text))) {
                    out = 'EN: ' + m.text;
                }
                translationsByMsgId[msgId] = out;
                renderMsgs();
            })
            .catch(function() {
                translationsByMsgId[msgId] = targetLang === 'en' ? ('EN: ' + m.text) : m.text;
                renderMsgs();
            });
        }

        function polishComposerEnglish() {
            var inp = document.getElementById('msg-box-input');
            if (!inp || !inp.value.trim()) return copyStringToClipboard('', 'اكتب نصاً إنجليزياً لتحسين صياغته');
            var rawText = inp.value.trim();
            copyStringToClipboard('', 'Improving English phrasing...');
            safeFetchWithTimeout('/api/ai/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: rawText, mode: 'polish_en' })
            }, 6000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data && data.reply) {
                    inp.value = data.reply;
                    autoResizeComposer(inp);
                    copyStringToClipboard('', 'English phrasing improved');
                }
            })
            .catch(function() {});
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
                badge.textContent = radioPlaying ? (sanadUiLang === 'en' ? 'Live Now' : 'يعمل الآن') : (sanadUiLang === 'en' ? 'Stopped' : 'متوقف');
                badge.className = radioPlaying
                    ? 'text-[10px] font-mono bg-[#1d4745] calm-sage-text border border-[#336e6b] px-2.5 py-0.5 rounded-full'
                    : 'text-[10px] font-mono bg-[#204450] text-[#d5e8ef] border border-[#325e6e] px-2.5 py-0.5 rounded-full';
            }
            if (btn) {
                btn.innerHTML = radioPlaying
                    ? '<i class="fa-solid fa-stop ml-1"></i>' + (sanadUiLang === 'en' ? 'Stop Radio' : 'إيقاف الراديو')
                    : '<i class="fa-solid fa-play ml-1"></i>' + (sanadUiLang === 'en' ? 'Play Radio' : 'تشغيل الراديو');
                btn.className = radioPlaying
                    ? 'bg-[#99434e] hover:bg-[#ad4c58] text-white px-4 py-2 rounded-xl font-semibold'
                    : 'bg-[#2a8f7e] hover:bg-[#33a693] text-white px-4 py-2 rounded-xl font-semibold';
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
                    setRadioBoxMessage('تعذر الوصول إلى خوادم البث الصوتي المباشر حالياً من هذه الشبكة.');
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
                            setRadioBoxMessage('تم تفعيل وضع الراديو؛ اضغط على الزر لتأكيد تشغيل الصوت في المتصفح.');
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

            var isMp4 = new RegExp('\\.mp4(\\?.*)?$', 'i').test(tr.url);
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
            }, 6000);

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
            }, 6000);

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
                box.innerHTML = '<div class="text-[11px] text-[#a9c5cf]">لا توجد نسخ مسجلة في السجل بعد. اضغط «تصدير نسخة احتياطية» لتسجيل وحفظ نسخة تلقائياً.</div>';
                return;
            }
            box.innerHTML = sorted.map(function(item, idx) {
                var c = item.counts || {};
                var orderNum = toWesternDigits(idx + 1);
                return '<div class="bg-[#132b34] border border-[#28505e] rounded-xl p-2.5 space-y-1.5">' +
                    '<div class="flex items-center justify-between gap-2">' +
                    '<span class="font-bold text-[#8be0d4]">#' + orderNum + ' • ' + escapeHtml(item.source) + '</span>' +
                    '<span class="text-[10px] font-mono text-[#a9c5cf]">' + escapeHtml(item.createdAt) + '</span>' +
                    '</div>' +
                    '<div class="text-[11px] text-[#d5e8ef] flex flex-wrap gap-2">' +
                    '<span>الجهات: <b class="text-[#8be0d4]">' + toWesternDigits(c.contacts || 0) + '</b></span>' +
                    '<span>• الرسائل: <b class="text-[#8be0d4]">' + toWesternDigits(c.messages || 0) + '</b></span>' +
                    '<span>• الحسابات: <b class="text-[#8be0d4]">' + toWesternDigits(c.accounts || 0) + '</b></span>' +
                    '<span>• المجموعات: <b class="text-[#8be0d4]">' + toWesternDigits(c.groups || 0) + '</b></span>' +
                    '<span>• المحظورون: <b class="text-[#f0a5ad]">' + toWesternDigits(c.blocked || 0) + '</b></span>' +
                    '</div>' +
                    '<div class="flex justify-end">' +
                    '<button type="button" onclick="restoreBackupByRecordId(\'' + escapeJsSingle(item.id) + '\')" class="bg-[#216b7c] hover:bg-[#298094] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">استعادة هذه النسخة</button>' +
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
                utter.lang = new RegExp('[\u0600-\u06FF]').test(textToSpeak) ? 'ar' : 'en-US';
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

        function clearThreadMsgs() {
            if (!currentPeer) return;
            acctThreads[activeAcct][currentPeer] = [];
            persistState();
            renderMsgs();
            copyStringToClipboard('', 'تم مسح المحادثة الحالية');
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
                    if (!data || typeof data !== 'object' || (!Array.isArray(data.contacts) && !Array.isArray(data.myAccts) && !data.acctThreads)) {
                        return copyStringToClipboard('', 'بنية ملف النسخة الاحتياطية غير مكتملة');
                    }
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
            safeFetchWithTimeout('/healthz?t=' + Date.now(), { cache: 'no-store' }, 4500)
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    var srvVer = (data && data.version) ? String(data.version) : CLIENT_APP_VERSION;
                    if (srvVer && srvVer !== CLIENT_APP_VERSION) {
                        showAutoUpdateBanner(srvVer);
                        if (st) st.textContent = 'يتوفر تحديث جديد v' + srvVer + ' - اضغط «تحديث النظام الآن».';
                        if (showNotice) copyStringToClipboard('', 'يتوفر تحديث جديد v' + srvVer);
                    } else {
                        if (st) st.textContent = 'النظام على أحدث إصدار (v' + srvVer + ') ويمكنك التحديث في أي وقت.';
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
            if (st) st.textContent = 'جاري تطبيق التحديث مع الحفاظ الكامل على أرقامك وأسمائك...';
            copyStringToClipboard('', 'جاري تحديث النظام...');
            persistState();
            var finishReload = function() {
                var targetHash = '#tab-' + (window.__sanadCurrentTab || 'chats');
                location.replace(location.pathname + '?updated=' + Date.now() + targetHash);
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
            copyStringToClipboard('', 'تم حفظ بطاقة جهة الاتصال');
        }

        function generate88DigitCode() {
            if (isGenerating88) return;
            isGenerating88 = true;
            var btn = document.getElementById('btn-gen-88');
            if (btn) btn.disabled = true;
            copyStringToClipboard('', 'جاري توليد كود 88...');

            var reqKey = 'acct-' + (activeAcct || 'default');
            safeFetchWithTimeout('/api/codes/generate-88', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requesterId: reqKey })
            }, 5000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                isGenerating88 = false;
                if (btn) btn.disabled = false;
                if (!data || !data.ok || !data.code) {
                    var errMsg = (data && data.message) ? data.message : 'تعذر توليد كود إضافي حالياً';
                    return copyStringToClipboard('', errMsg);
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
                copyStringToClipboard(shown, 'تم توليد وحجز الكود: ' + shown);
            })
            .catch(function() {
                isGenerating88 = false;
                if (btn) btn.disabled = false;
                copyStringToClipboard('', 'تعذر الاتصال بالخادم لتوليد الكود');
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
            safeFetchWithTimeout('/api/auth/request-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: fullPhone, channel: channel })
            }, 5000).then(function(r) { return r.json(); }).then(function(data) {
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
                        '<div class="text-[11px] text-[#d5e8ef]">افتح تطبيق المراسلة المتاح لديك أو البرنامج الذي يتوفر فيه الرقم/الحساب لاستلام الرسالة أو إرسال الرقم خلال ' + toWesternDigits(ttlSec) + ' ثانية.</div>' +
                        (data && data.guidanceText
                            ? ('<button type="button" onclick="copyStringToClipboard(\'' + escapeJsSingle(data.guidanceText) + '\', \'تم نسخ نص التوجيه والرمز\')" class="bg-[#216b7c] text-white px-3 py-1.5 rounded-lg text-[11px] font-semibold">نسخ نص التوجيه والرمز</button>')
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

            safeFetchWithTimeout('/api/auth/verify-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: fullPhone, code: code })
            }, 5000).then(function(r) { return r.json(); }).then(function(data) {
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
                var savedLang = localStorage.getItem('sanad1332_lang') || localStorage.getItem('sanad1331_lang') || localStorage.getItem('sanad1330_lang') || localStorage.getItem('sanad1329_lang') || localStorage.getItem('sanad1328_lang') || localStorage.getItem('sanad1327_lang') || localStorage.getItem('sanad1326_lang') || localStorage.getItem('sanad1325_lang') || localStorage.getItem('sanad1324_lang') || localStorage.getItem('sanad1323_lang') || localStorage.getItem('sanad1322_lang') || localStorage.getItem('sanad1321_lang') || localStorage.getItem('sanad1320_lang');
                if (savedLang === 'en') {
                    sanadUiLang = 'en';
                }

                var rawVault = localStorage.getItem('sanad_persistent_vault_v1') || localStorage.getItem('sanad_persistent_vault_mirror');
                var vault = rawVault ? JSON.parse(rawVault) : null;

                var pickKey = function(suffix) {
                    var prefixes = ['sanad1332_', 'sanad1331_', 'sanad1330_', 'sanad1329_', 'sanad1328_', 'sanad1327_', 'sanad1326_', 'sanad1325_', 'sanad1324_', 'sanad1323_', 'sanad1322_', 'sanad1321_', 'sanad1320_', 'sanad1311_', 'sanad1310_', 'sanad1300_'];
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
                localStorage.setItem('sanad1332_active', activeAcct);
                localStorage.setItem('sanad1332_accts', JSON.stringify(myAccts));
                localStorage.setItem('sanad1332_verified', JSON.stringify(verifiedPhonesMap));
                localStorage.setItem('sanad1332_contacts', JSON.stringify(contacts));
                localStorage.setItem('sanad1332_blocked', JSON.stringify(blockedArr));
                localStorage.setItem('sanad1332_threads', JSON.stringify(acctThreads));
                localStorage.setItem('sanad1332_groups', JSON.stringify(sanadGroups));
                localStorage.setItem('sanad1332_backups', JSON.stringify(backupRecordsHistory));
                localStorage.setItem('sanad1332_cursor', String(lastSyncCursor));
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
                box.innerHTML = '<div class="text-[11px] text-[#a9c5cf]">لا يوجد محظورون.</div>';
                return;
            }
            box.innerHTML = arr.map(function(bId) {
                return '<div class="flex items-center justify-between bg-[#132b34] border border-[#6e3740]/60 px-3 py-2 rounded-xl text-xs gap-2">' +
                    '<span class="font-semibold text-[#f0a5ad] truncate">' + escapeHtml(resolveContactName(bId)) + '</span>' +
                    '<button type="button" onclick="setBlockStatusForPeer(\'' + escapeJsSingle(bId) + '\', false)" class="bg-[#204450] text-[#8be0d4] px-2.5 py-1 rounded-lg text-[11px] font-semibold">فك الحظر</button>' +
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
                return '<div class="flex items-center justify-between bg-[#132b34] border ' + (isCur ? 'border-[#56d4b6]' : 'border-[#28505e]') + ' p-2.5 rounded-xl text-xs gap-2">' +
                    '<span class="font-mono font-semibold text-white truncate">' + escapeHtml(shownId) +
                    (isVerified ? ' <span class="text-[10px] text-[#8be0d4]">✓ مفعّل</span>' : '') +
                    (isCur ? ' <span class="text-[10px] text-[#8be0d4]">(نشط)</span>' : '') + '</span>' +
                    '<div class="flex gap-1.5 shrink-0">' +
                    '<button type="button" onclick="saveContactToDeviceVcf(\'' + escapeJsSingle(acc) + '\', \'سند ' + escapeJsSingle(formatCodeForDisplay(acc)) + '\', true)" class="bg-[#1d4745] text-[#8be0d4] px-2 py-1 rounded-lg text-[11px] font-semibold">لجوالي</button>' +
                    (!isCur ? '<button type="button" onclick="switchActiveAccount(\'' + escapeJsSingle(acc) + '\')" class="bg-[#216b7c] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">تفعيل</button>' : '') +
                    (myAccts.length > 1 ? '<button type="button" onclick="deleteSavedAccount(\'' + escapeJsSingle(acc) + '\')" class="bg-[#59262f] text-[#f0a5ad] px-2 py-1 rounded-lg text-[11px]">حذف</button>' : '') +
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
            copyStringToClipboard('', 'تم حفظ وتنزيل جهة الاتصال');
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
                box.innerHTML = '<div class="bg-[#18353f] border border-[#28505e] p-4 rounded-xl text-xs text-[#a9c5cf] text-center">أضف جهة اتصال بالاسم والكود أو الرقم ليتم حفظها وتنزيلها تلقائياً إلى جوالك.</div>';
                return;
            }
            box.innerHTML = contacts.map(function(c) {
                var blocked = isPeerBlocked(c.id);
                var online = !blocked && isPeerOnline(c.id);
                var isPriv = isSpecialPrivateRangeClient(c.id);
                var displayCode = isPriv ? 'سند خاص' : formatCodeForDisplay(c.id);
                var displayTitle = isPriv ? 'سند خاص' : c.name;
                return '<div class="flex items-center justify-between bg-[#18353f] border border-[#28505e] p-3 rounded-xl text-xs gap-2">' +
                    '<div class="min-w-0 flex items-center gap-2.5">' +
                    '<span class="w-2.5 h-2.5 rounded-full shrink-0 ' + (blocked ? 'bg-[#e06572]' : (online ? 'calm-sage-dot' : 'bg-[#527482]')) + '"></span>' +
                    '<div class="min-w-0">' +
                    '<p class="font-bold text-white truncate">' + escapeHtml(displayTitle) + ' <span class="text-[10px] font-normal ' + (blocked ? 'text-[#f0a5ad]' : (online ? 'calm-sage-text font-semibold' : 'text-[#98b8c4]')) + '">• ' + (blocked ? 'محظور' : (online ? 'جلسة نشطة' : 'خارج الاتصال')) + '</span></p>' +
                    (!isPriv ? ('<p class="font-mono text-[11px] text-[#a9c5cf] truncate">' + escapeHtml(displayCode) + '</p>') : '<p class="text-[11px] text-[#8be0d4] truncate">سند خاص • بلا مفتاح دولة</p>') +
                    '</div></div>' +
                    '<div class="flex gap-1.5 shrink-0">' +
                    '<button type="button" onclick="saveContactToDeviceVcf(\'' + escapeJsSingle(c.id) + '\', \'' + escapeJsSingle(displayTitle) + '\', true)" class="bg-[#1d4745] text-[#8be0d4] px-2 py-1.5 rounded-lg text-[11px] font-semibold">لجوالي</button>' +
                    '<button type="button" onclick="choosePeer(\'' + escapeJsSingle(c.id) + '\')" class="bg-[#216b7c] text-white px-2.5 py-1.5 rounded-lg font-semibold">دردشة</button>' +
                    '<button type="button" onclick="deleteSavedContact(\'' + escapeJsSingle(c.id) + '\')" class="bg-[#59262f] text-[#f0a5ad] px-2.5 py-1.5 rounded-lg font-semibold">حذف</button>' +
                    '</div></div>';
            }).join('');
        }

        function renderGroupsList() {
            var badge = document.getElementById('groups-count-badge');
            if (badge) badge.textContent = toWesternDigits(sanadGroups.length) + ' مجموعة';
            var box = document.getElementById('groups-list');
            if (!box) return;
            box.innerHTML = sanadGroups.map(function(g) {
                return '<div class="flex items-center justify-between bg-[#18353f] border border-[#28505e] p-3 rounded-xl text-xs gap-2">' +
                    '<span class="font-bold text-white truncate">👥 ' + escapeHtml(g.name) + '</span>' +
                    '<button type="button" onclick="choosePeer(\'' + escapeJsSingle(g.id) + '\')" class="bg-[#216b7c] text-white px-3 py-1.5 rounded-lg font-semibold">فتح</button>' +
                    '</div>';
            }).join('');
        }

        function createSanadGroup() {
            var nEl = document.getElementById('g-name');
            var mEl = document.getElementById('g-members');
            var name = nEl ? nEl.value.trim() : '';
            if (!name) return;
            var extra = mEl ? toWesternDigits(mEl.value).split(new RegExp('[\\s,،]+')).map(cleanIdValue).filter(Boolean) : [];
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
                    (active ? 'bg-[#216b7c] border-[#56d4b6] text-white' : 'bg-[#132b34] border-[#28505e] text-[#d5e8ef]') + '">' + escapeHtml(it.label) + '</button>';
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
                if (titleEl) titleEl.textContent = sanadUiLang === 'en' ? 'Select a contact or enter a code' : 'اختر جهة أو أدخل كوداً للبدء';
                if (statusEl) { statusEl.textContent = '24/7'; statusEl.className = 'text-[11px] font-semibold text-[#8be0d4] shrink-0'; }
                if (dotEl) dotEl.className = 'w-2.5 h-2.5 rounded-full bg-[#56d4b6] shrink-0';
                if (blockBtn) blockBtn.classList.add('hidden');
                return;
            }

            var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
            var displayName = grp ? ('👥 ' + g.name) : resolveContactName(currentPeer);
            if (titleEl) titleEl.textContent = displayName;
            if (blockBtn) {
                blockBtn.classList.toggle('hidden', Boolean(grp));
                blockBtn.textContent = isPeerBlocked(currentPeer)
                    ? (sanadUiLang === 'en' ? 'Unblock' : 'فك الحظر')
                    : (sanadUiLang === 'en' ? 'Block' : 'حظر');
            }
            if (isPeerBlocked(currentPeer)) {
                if (statusEl) { statusEl.textContent = sanadUiLang === 'en' ? 'Blocked' : 'محظور'; statusEl.className = 'text-[11px] font-semibold text-[#f0a5ad] shrink-0'; }
                if (dotEl) dotEl.className = 'w-2.5 h-2.5 rounded-full bg-[#e06572] shrink-0';
                return;
            }
            var online = grp ? true : isPeerOnline(currentPeer);
            if (statusEl) {
                statusEl.textContent = online ? (sanadUiLang === 'en' ? 'Active' : 'جلسة نشطة') : (sanadUiLang === 'en' ? 'Offline' : 'خارج الاتصال');
                statusEl.className = online ? 'text-[11px] font-semibold calm-sage-text shrink-0' : 'text-[11px] text-[#98b8c4] shrink-0';
            }
            if (dotEl) dotEl.className = online ? 'w-2.5 h-2.5 rounded-full calm-sage-dot shrink-0' : 'w-2.5 h-2.5 rounded-full bg-[#527482] shrink-0';
        }

        function getThreadMap() {
            if (!acctThreads[activeAcct]) acctThreads[activeAcct] = {};
            return acctThreads[activeAcct];
        }
        function ensureThreadEntry(ownerAcct, peerId) {
            var key = cleanIdValue(ownerAcct) || activeAcct;
            var pKey = cleanIdValue(peerId);
            if (!acctThreads[key]) acctThreads[key] = {};
            if (!Array.isArray(acctThreads[key][pKey])) acctThreads[key][pKey] = [];
            return acctThreads[key][pKey];
        }
        function markCurrentThreadRead() {
            if (!currentPeer) return;
            var key = normalizeStr(currentPeer);
            if (unreadByThread[key]) { delete unreadByThread[key]; updateUnreadBadgesUI(); }
            var list = ensureThreadEntry(activeAcct, currentPeer);
            var changed = false;
            list.forEach(function(m) {
                if (m && m.from === 'me' && m.receipt !== 'read') { m.receipt = 'read'; changed = true; }
            });
            if (changed) persistState();
        }
        function updateUnreadBadgesUI() {
            var total = 0;
            Object.keys(unreadByThread).forEach(function(k) { total += (Number(unreadByThread[k]) || 0); });
            var navB = document.getElementById('nav-chats-badge');
            var hdrB = document.getElementById('header-unread-dot');
            if (navB) {
                if (total > 0) { navB.textContent = toWesternDigits(total); navB.classList.remove('hidden'); }
                else navB.classList.add('hidden');
            }
            if (hdrB) {
                if (total > 0) { hdrB.textContent = toWesternDigits(total); hdrB.classList.remove('hidden'); }
                else hdrB.classList.add('hidden');
            }
        }
        function showIncomingToast(senderId, previewText, peerId) {
            toastPeerId = peerId || senderId;
            var sEl = document.getElementById('toast-sender');
            var bEl = document.getElementById('toast-body');
            var box = document.getElementById('live-toast');
            if (sEl) sEl.textContent = resolveContactName(senderId);
            if (bEl) bEl.textContent = previewText || 'رسالة جديدة';
            if (box) box.classList.remove('hidden');
            clearTimeout(toastTimer);
            toastTimer = setTimeout(function() { if (box) box.classList.add('hidden'); }, 4500);
        }
        function jumpToToastChat() {
            var box = document.getElementById('live-toast');
            if (box) box.classList.add('hidden');
            if (toastPeerId) choosePeer(toastPeerId);
        }

        function renderReceiptTicks(msg) {
            if (!msg || msg.from !== 'me') return '';
            var r = msg.receipt || 'sent';
            if (r === 'read') return '<span class="text-[#72e6d5] font-bold" title="تمت القراءة">✓✓</span>';
            if (r === 'delivered') return '<span class="text-[#d5e8ef] font-bold" title="تم التسليم">✓✓</span>';
            return '<span class="text-[#a9c5cf]" title="تم الإرسال">✓</span>';
        }

        function renderMsgs(searchQuery) {
            var box = document.getElementById('msgs-box');
            if (!box) return;
            if (!currentPeer) {
                box.innerHTML = '<div class="text-center text-xs text-[#a9c5cf] mt-10 px-4">أهلاً بك في منظومة سند AI. اكتب كوداً أو رقماً أو اسماً في الأعلى لبدء المحادثة فوراً.</div>';
                return;
            }
            var q = normalizeStr(searchQuery || '');
            var list = (getThreadMap()[currentPeer] || []).filter(function(m) {
                if (!m || m.deleted) return false;
                if (!q) return true;
                return normalizeStr(m.text || '').indexOf(q) !== -1 ||
                    normalizeStr(m.fileName || '').indexOf(q) !== -1 ||
                    normalizeStr(resolveContactName(m.senderName || '')).indexOf(q) !== -1;
            });

            if (!list.length) {
                box.innerHTML = '<div class="text-center text-xs text-[#a9c5cf] mt-10">لا توجد رسائل بعد. ابدأ المراسلة الآن.</div>';
                return;
            }

            box.innerHTML = list.map(function(m) {
                var isMe = m.from === 'me';
                var align = isMe ? 'justify-start' : 'justify-end';
                var bubble = isMe
                    ? 'bg-[#1f5d6b] border border-[#3a8394] text-white'
                    : 'bg-[#1d3f4a] border border-[#316373] text-[#edf6f8]';
                var timeStr = m.sentAt || formatTimeShort(m.ts);
                var senderLabel = isMe ? 'أنت' : resolveContactName(m.senderName || currentPeer);
                var safeMsgId = escapeJsSingle(m.id);

                var replyHtml = '';
                if (m.replyTo && m.replyTo.snippet) {
                    replyHtml = '<div class="mb-1.5 px-2.5 py-1 rounded-lg bg-[#132b34]/85 border-r-2 border-[#56d4b6] text-[11px] text-[#d5e8ef]">' +
                        '<div class="font-bold text-[#8be0d4]">' + escapeHtml(m.replyTo.author || '') + '</div>' +
                        '<div class="truncate">' + escapeHtml(m.replyTo.snippet) + '</div>' +
                        '</div>';
                }

                var contentHtml = '';
                if (m.kind === 'audio' && m.mediaUrl) {
                    contentHtml = '<div class="space-y-1.5">' +
                        '<div class="text-[11px] text-[#9ee8de] font-semibold"><i class="fa-solid fa-microphone ml-1"></i>رسالة صوتية (' + escapeHtml(m.duration || '00:02') + ')</div>' +
                        '<audio controls preload="metadata" src="' + escapeHtml(sanitizeSafeHref(m.mediaUrl)) + '" class="max-w-full h-9 rounded-lg"></audio>' +
                        '</div>';
                } else if (m.kind === 'image' && (m.mediaUrl || m.inlineDataUrl)) {
                    var imgSrc = sanitizeSafeHref(m.mediaUrl || m.inlineDataUrl);
                    var dlImgSrc = sanitizeSafeHref(m.downloadUrl || m.mediaUrl || m.inlineDataUrl);
                    contentHtml = '<div class="space-y-1.5">' +
                        '<img src="' + escapeHtml(imgSrc) + '" alt="' + escapeHtml(m.fileName || 'صورة') + '" class="max-w-[230px] max-h-60 rounded-xl border border-[#44939c]/60 object-cover">' +
                        '<div class="bg-[#14303a] border border-[#356c7a] rounded-xl p-2 flex items-center justify-between gap-2 text-[11px]">' +
                        '<span class="truncate font-semibold text-[#dff7f4]"><i class="fa-regular fa-image text-[#8be0d4] ml-1"></i>' + escapeHtml(m.fileName || 'صورة') + '</span>' +
                        '<div class="flex items-center gap-1.5 shrink-0">' +
                        '<button type="button" onclick="copyMessageItemDetails(\'' + safeMsgId + '\')" class="bg-[#205866] hover:bg-[#286b7c] text-[#dff7f4] px-2 py-0.5 rounded font-semibold"><i class="fa-regular fa-copy ml-0.5"></i>نسخ</button>' +
                        '<a href="' + escapeHtml(dlImgSrc) + '" download="' + escapeHtml(m.fileName || 'image.png') + '" class="bg-[#2a8f7e] text-white px-2 py-0.5 rounded font-semibold">تنزيل</a>' +
                        '</div></div></div>';
                } else if (m.kind === 'file' || m.fileName) {
                    var fileOpenHref = sanitizeSafeHref(m.mediaUrl || m.downloadUrl || '');
                    var fileDlHref = sanitizeSafeHref(m.downloadUrl || m.mediaUrl || '');
                    contentHtml = '<div class="bg-[#14303a] border border-[#3e8591] rounded-xl p-2.5 space-y-1.5 text-xs">' +
                        '<div class="flex items-center justify-between gap-2">' +
                        '<div class="flex items-center gap-2 min-w-0">' +
                        '<i class="fa-solid fa-file-lines text-[#8be0d4] text-sm shrink-0"></i>' +
                        '<span class="font-bold text-white truncate">' + escapeHtml(m.fileName || 'ملف مرفق') + '</span>' +
                        '</div>' +
                        (m.fileSize ? ('<span class="text-[10px] font-mono text-[#9ee8de] shrink-0">' + escapeHtml(formatBytesFast(m.fileSize)) + '</span>') : '') +
                        '</div>' +
                        (m.text ? ('<div class="bg-[#193b47] border border-[#2f6775] rounded-lg p-2 text-[11px] text-[#e6f6f8] whitespace-pre-wrap max-h-28 overflow-y-auto">' + escapeHtml(m.text) + '</div>') : '') +
                        '<div class="flex items-center justify-end gap-1.5 pt-0.5">' +
                        '<button type="button" onclick="copyMessageItemDetails(\'' + safeMsgId + '\')" class="bg-[#205866] hover:bg-[#286b7c] text-[#dff7f4] border border-[#3f8290] px-2.5 py-1 rounded-lg text-[11px] font-semibold"><i class="fa-regular fa-copy ml-1"></i>نسخ</button>' +
                        (fileOpenHref !== '#' ? ('<a href="' + escapeHtml(fileOpenHref) + '" target="_blank" rel="noopener" class="bg-[#216b7c] hover:bg-[#298094] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">فتح</a>') : '') +
                        (fileDlHref !== '#' ? ('<a href="' + escapeHtml(fileDlHref) + '" download="' + escapeHtml(m.fileName || 'file') + '" class="bg-[#2a8f7e] hover:bg-[#33a693] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">تنزيل</a>') : '') +
                        '</div></div>';
                } else {
                    contentHtml = '<div class="whitespace-pre-wrap break-words sanad-msg-text">' + escapeHtml(m.text || '') + '</div>';
                }

                var translatedBox = '';
                if (translationsByMsgId[m.id]) {
                    translatedBox = '<div class="mt-1.5 pt-1.5 border-t border-[#3e8591]/60 text-[11px] text-[#9ee8de] whitespace-pre-wrap">' + escapeHtml(translationsByMsgId[m.id]) + '</div>';
                }

                var actionsHtml = '<div class="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-[#c5dce4]">' +
                    '<div class="flex items-center gap-2">' +
                    '<span>' + escapeHtml(senderLabel) + '</span>' +
                    '<span>' + escapeHtml(timeStr) + '</span>' +
                    renderReceiptTicks(m) +
                    '</div>' +
                    '<div class="flex items-center gap-2">' +
                    '<button type="button" onclick="setReplyTarget(\'' + safeMsgId + '\')" class="hover:text-white" title="رد"><i class="fa-solid fa-reply"></i></button>' +
                    '<button type="button" onclick="copyMessageItemDetails(\'' + safeMsgId + '\')" class="hover:text-[#8be0d4]" title="نسخ"><i class="fa-regular fa-copy"></i></button>' +
                    (m.text ? ('<button type="button" onclick="translateChatMessage(\'' + safeMsgId + '\')" class="hover:text-[#98d2ee]" title="ترجمة"><i class="fa-solid fa-language"></i></button>') : '') +
                    (m.text ? ('<button type="button" onclick="speakMessageText(\'' + safeMsgId + '\')" class="hover:text-[#8be0d4]" title="قراءة صوتية"><i class="fa-solid fa-volume-high"></i></button>') : '') +
                    '<button type="button" onclick="openDeleteMsgModal(\'' + safeMsgId + '\')" class="hover:text-[#f0a5ad]" title="حذف نهائي"><i class="fa-solid fa-trash-can"></i></button>' +
                    '</div></div>';

                return '<div class="flex ' + align + '">' +
                    '<div class="max-w-[85%] rounded-2xl px-3.5 py-2 shadow ' + bubble + '">' +
                    replyHtml + contentHtml + translatedBox + actionsHtml +
                    '</div></div>';
            }).join('');

            box.scrollTop = box.scrollHeight;
        }

        function autoResizeComposer(el) {
            if (!el) return;
            el.style.height = 'auto';
            el.style.height = Math.min(el.scrollHeight, 112) + 'px';
        }

        function sendTextMsg() {
            var inp = document.getElementById('msg-box-input');
            var txt = inp ? inp.value.trim() : '';
            if (!txt) return;
            if (!currentPeer) return copyStringToClipboard('', 'اختر أو أدخل كوداً أو رقماً في الأعلى أولاً');
            if (isPeerBlocked(currentPeer)) return copyStringToClipboard('', 'هذا الطرف محظور');

            var replySnapshot = activeReplyTarget ? Object.assign({}, activeReplyTarget) : null;
            clearReplyTarget();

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
            if (inp) { inp.value = ''; autoResizeComposer(inp); }
            persistState();
            renderMsgs();

            var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
            var targets = grp ? grp.members.filter(function(x) { return normalizeStr(x) !== normalizeStr(activeAcct); }) : [currentPeer];
            targets.forEach(function(t) {
                sendPacketWithFallback({
                    type: 'chat_message',
                    eventId: 'ev-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: activeAcct,
                    senderName: activeAcct,
                    to: cleanIdValue(t),
                    groupId: grp ? grp.id : null,
                    msg: { id: msgObj.id, from: 'me', senderName: msgObj.senderName, kind: 'text', text: txt, replyTo: replySnapshot, sentAt: msgObj.sentAt, receipt: 'delivered' }
                });
            });
        }

        function updateVoiceRecUi(active) {
            var bar = document.getElementById('voice-rec-bar');
            var btn = document.getElementById('mic-rec-btn');
            var tEl = document.getElementById('voice-rec-timer');
            if (bar) bar.classList.toggle('hidden', !active);
            if (btn) {
                btn.className = active
                    ? 'text-white bg-[#b84a56] hover:bg-[#c95562] border border-[#d66a76] p-2 rounded-xl shrink-0 transition animate-pulse'
                    : 'text-[#8be0d4] hover:text-white bg-[#1d4949] hover:bg-[#245b5b] border border-[#336e6e] p-2 rounded-xl shrink-0 transition';
            }
            if (tEl) tEl.textContent = formatSecondsTimer(voiceRecSeconds);
        }

        function cleanupVoiceStream() {
            clearInterval(voiceRecInterval);
            voiceRecInterval = null;
            if (audioRecordStream && audioRecordStream.getTracks) {
                audioRecordStream.getTracks().forEach(function(tr) { try { tr.stop(); } catch (e) {} });
            }
            audioRecordStream = null;
            mediaRecorderInstance = null;
            voiceRecSeconds = 0;
            updateVoiceRecUi(false);
        }

        function toggleVoiceRecording() {
            if (mediaRecorderInstance && mediaRecorderInstance.state === 'recording') {
                finishVoiceRecordingAndSend();
                return;
            }
            if (!currentPeer) return copyStringToClipboard('', 'اختر أو أدخل كوداً أو رقماً في الأعلى أولاً');
            if (isPeerBlocked(currentPeer)) return copyStringToClipboard('', 'هذا الطرف محظور');
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
                return copyStringToClipboard('', 'التسجيل الصوتي غير مدعوم في هذا المتصفح');
            }
            navigator.mediaDevices.getUserMedia({ audio: true }).then(function(stream) {
                audioRecordStream = stream;
                audioRecordChunks = [];
                voiceRecordCancelled = false;
                voiceRecSeconds = 0;
                var mr = new MediaRecorder(stream);
                mediaRecorderInstance = mr;
                mr.ondataavailable = function(ev) {
                    if (ev && ev.data && ev.data.size > 0) audioRecordChunks.push(ev.data);
                };
                mr.onstop = function() {
                    var durLabel = formatSecondsTimer(voiceRecSeconds || 1);
                    var chunksCopy = audioRecordChunks.slice();
                    var cancelled = voiceRecordCancelled;
                    cleanupVoiceStream();
                    if (cancelled || !chunksCopy.length) return;
                    var blob = new Blob(chunksCopy, { type: 'audio/webm' });
                    var reader = new FileReader();
                    reader.onload = function() {
                        var audioDataUrl = String(reader.result || '');
                        if (!audioDataUrl || !currentPeer) return;
                        var msgObj = {
                            id: 'v-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                            from: 'me',
                            senderName: activeAcct,
                            kind: 'audio',
                            mediaUrl: audioDataUrl,
                            duration: durLabel,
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
                                eventId: 'vev-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                                from: activeAcct,
                                senderName: activeAcct,
                                to: cleanIdValue(t),
                                groupId: grp ? grp.id : null,
                                msg: { id: msgObj.id, from: 'me', senderName: msgObj.senderName, kind: 'audio', mediaUrl: audioDataUrl, duration: durLabel, sentAt: msgObj.sentAt, receipt: 'delivered' }
                            });
                        });
                    };
                    reader.readAsDataURL(blob);
                };
                mr.start();
                updateVoiceRecUi(true);
                voiceRecInterval = setInterval(function() {
                    voiceRecSeconds += 1;
                    updateVoiceRecUi(true);
                }, 1000);
            }).catch(function() {
                cleanupVoiceStream();
                copyStringToClipboard('', 'يرجى السماح بإذن الميكروفون للتسجيل الصوتي');
            });
        }

        function finishVoiceRecordingAndSend() {
            if (mediaRecorderInstance && mediaRecorderInstance.state === 'recording') {
                voiceRecordCancelled = false;
                try { mediaRecorderInstance.stop(); } catch (e) { cleanupVoiceStream(); }
            }
        }
        function cancelVoiceRecording() {
            voiceRecordCancelled = true;
            if (mediaRecorderInstance && mediaRecorderInstance.state === 'recording') {
                try { mediaRecorderInstance.stop(); } catch (e) { cleanupVoiceStream(); }
            } else {
                cleanupVoiceStream();
            }
        }

        function handleIncomingPacket(payload) {
            if (!payload || typeof payload !== 'object') return;
            if (payload.eventId) {
                if (seenEventIds.has(payload.eventId)) return;
                seenEventIds.add(payload.eventId);
                if (seenEventIds.size > 4000) seenEventIds.clear();
            }
            if (payload.type === 'online_users' && Array.isArray(payload.ids)) {
                onlinePeers = new Set(payload.ids);
                renderPeerHeader();
                renderPresence();
                return;
            }
            if (payload.from && isPeerBlocked(payload.from)) return;

            if (payload.type === 'delete_message' && payload.msgId) {
                var peerKey = payload.groupId || payload.from;
                var list = ensureThreadEntry(activeAcct, peerKey);
                var filtered = list.filter(function(m) { return m && m.id !== payload.msgId; });
                acctThreads[activeAcct][cleanIdValue(peerKey)] = filtered;
                persistState();
                if (normalizeStr(currentPeer) === normalizeStr(peerKey)) renderMsgs();
                return;
            }

            if (payload.type === 'chat_message' && payload.msg) {
                var incomingPeer = payload.groupId || payload.from;
                var m = Object.assign({}, payload.msg, { from: 'peer', senderName: payload.senderName || payload.from, receipt: 'read' });
                var list2 = ensureThreadEntry(activeAcct, incomingPeer);
                if (!list2.some(function(x) { return x && x.id === m.id; })) {
                    list2.push(m);
                    persistState();
                }
                var isViewingThisChat = (window.__sanadCurrentTab === 'chats' && normalizeStr(currentPeer) === normalizeStr(incomingPeer));
                if (isViewingThisChat) {
                    renderMsgs();
                } else {
                    var uKey = normalizeStr(incomingPeer);
                    unreadByThread[uKey] = (Number(unreadByThread[uKey]) || 0) + 1;
                    updateUnreadBadgesUI();
                    var previewTxt = m.text || (m.kind === 'audio' ? 'رسالة صوتية' : (m.fileName || 'مرفق'));
                    showIncomingToast(payload.from, previewTxt, incomingPeer);
                    triggerSystemNotification('سند AI • ' + resolveContactName(payload.from), previewTxt);
                }
                return;
            }

            if (payload.type === 'call_offer') {
                activeCallPeerId = payload.from;
                activeCallMode = payload.mode || 'audio';
                pendingOfferData = payload.offer;
                pendingIceCandidates = [];
                showCallUi(resolveContactName(payload.from), activeCallMode, 'مكالمة واردة...', true);
                triggerSystemNotification('مكالمة واردة عبر سند AI', 'من ' + resolveContactName(payload.from));
                return;
            }
            if (payload.type === 'call_answer' && pc && payload.answer) {
                pc.setRemoteDescription(new RTCSessionDescription(payload.answer)).then(flushPendingIce).catch(function() {});
                setCallStatus('متصل الآن');
                startCallTimer();
                return;
            }
            if (payload.type === 'ice_candidate' && payload.candidate) {
                if (pc && pc.remoteDescription) pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(function() {});
                else pendingIceCandidates.push(payload.candidate);
                return;
            }
            if (payload.type === 'call_hangup') {
                cleanupCallMediaOnly();
                copyStringToClipboard('', 'تم إنهاء المكالمة');
            }
        }

        function sendPacketWithFallback(payload) {
            if (payload && payload.to && isPeerBlocked(payload.to)) return;
            var full = Object.assign({ from: activeAcct }, payload);
            if (full.eventId) { seenEventIds.add(full.eventId); }
            if (ws && ws.readyState === 1) {
                try { ws.send(JSON.stringify(full)); return; } catch (e) {}
            }
            safeFetchWithTimeout('/api/sync/push', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(full)
            }, 4000).catch(function() {});
        }

        function syncPresenceNow() {
            var allIds = Array.from(new Set(myAccts.concat(Object.keys(verifiedPhonesMap || {})).map(cleanIdValue).filter(Boolean)));
            var pkt = { type: 'register_ids', activeId: activeAcct, ids: allIds, blockedIds: Array.from(blockedIdsSet) };
            if (ws && ws.readyState === 1) {
                try { ws.send(JSON.stringify(pkt)); } catch (e) {}
            }
            safeFetchWithTimeout('/api/presence/heartbeat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(pkt)
            }, 4000).then(function(r) { return r.json(); }).then(function(data) {
                if (data && Array.isArray(data.onlineIds)) {
                    onlinePeers = new Set(data.onlineIds);
                    renderPeerHeader();
                    renderPresence();
                }
            }).catch(function() {});
        }

        function pollServerEventsOnce() {
            if (pollInFlight) return;
            pollInFlight = true;
            var idsParam = encodeURIComponent(Array.from(new Set(myAccts.concat([activeAcct]))).join(','));
            safeFetchWithTimeout('/api/sync/poll?since=' + lastSyncCursor + '&ids=' + idsParam + '&t=' + Date.now(), { cache: 'no-store' }, 4500)
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    pollInFlight = false;
                    if (!data) return;
                    if (Array.isArray(data.onlineIds)) {
                        onlinePeers = new Set(data.onlineIds);
                        renderPeerHeader();
                        renderPresence();
                    }
                    if (Array.isArray(data.events)) {
                        data.events.forEach(function(ev) {
                            if (ev && typeof ev.cursor === 'number' && ev.cursor > lastSyncCursor) lastSyncCursor = ev.cursor;
                            handleIncomingPacket(ev);
                        });
                        persistState();
                    }
                })
                .catch(function() { pollInFlight = false; });
        }

        function setWsStatus(state) {
            var dot = document.getElementById('ws-dot');
            var lbl = document.getElementById('ws-label');
            var dict = SANAD_I18N[sanadUiLang] || SANAD_I18N.ar;
            if (state === 'online') {
                wsReconnectAttempt = 0;
                if (dot) dot.className = 'w-2 h-2 rounded-full calm-sage-dot shrink-0';
                if (lbl) { lbl.textContent = dict.wsOnline; lbl.className = 'calm-sage-text font-semibold truncate'; }
            } else {
                var isFastRetry = wsReconnectAttempt < 3;
                if (dot) dot.className = isFastRetry ? 'w-2 h-2 rounded-full bg-[#e7c682] shrink-0' : 'w-2 h-2 rounded-full bg-[#e06572] shrink-0';
                if (lbl) {
                    lbl.textContent = isFastRetry ? dict.wsReconnecting : (sanadUiLang === 'en' ? 'Sync mode active' : 'وضع المزامنة السريعة نشط');
                    lbl.className = isFastRetry ? 'text-[#e7c682] font-semibold truncate' : 'text-[#f0a5ad] font-semibold truncate';
                }
            }
        }

        function connectWs() {
            clearTimeout(reconnectTimer);
            try { if (ws) { ws.onclose = null; ws.close(); } } catch (e) {}
            var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
            try { ws = new WebSocket(proto + '//' + location.host); } catch (e) { setWsStatus('offline'); return; }
            ws.onopen = function() { setWsStatus('online'); syncPresenceNow(); pollServerEventsOnce(); };
            ws.onmessage = function(ev) {
                try { handleIncomingPacket(JSON.parse(ev.data)); } catch (e) {}
            };
            ws.onclose = function() {
                wsReconnectAttempt += 1;
                setWsStatus('offline');
                var delay = wsReconnectAttempt <= 2 ? 1200 : 3500;
                reconnectTimer = setTimeout(connectWs, delay);
            };
            ws.onerror = function() { setWsStatus('offline'); };
        }

        function reconnectNow() {
            wsReconnectAttempt = 0;
            setWsStatus('offline');
            connectWs();
            syncPresenceNow();
            pollServerEventsOnce();
            copyStringToClipboard('', 'تم تحديث الربط والمزامنة');
        }

        function showCallUi(title, mode, statusText, isIncoming) {
            var m = document.getElementById('call-modal');
            var t = document.getElementById('call-peer-title');
            var s = document.getElementById('call-status-msg');
            var acc = document.getElementById('accept-btn');
            var rVid = document.getElementById('remote-video-el');
            var lVid = document.getElementById('local-video-el');
            var vCard = document.getElementById('voice-call-card');
            var cLbl = document.getElementById('call-mode-label');
            if (t) t.textContent = title || '...';
            if (s) s.textContent = statusText || '';
            if (acc) acc.classList.toggle('hidden', !isIncoming);
            var isVid = mode === 'video';
            if (rVid) rVid.classList.toggle('hidden', !isVid);
            if (lVid) lVid.classList.toggle('hidden', !isVid);
            if (vCard) vCard.classList.toggle('hidden', isVid);
            if (cLbl) cLbl.textContent = isVid ? 'مكالمة فيديو مباشرة عبر منظومة سند' : 'مكالمة صوتية مباشرة عبر منظومة سند';
            if (m) m.classList.remove('hidden');
        }

        function setCallStatus(txt) {
            var s = document.getElementById('call-status-msg');
            if (s) s.textContent = txt || '';
        }
        function startCallTimer() {
            clearInterval(callDurationTimer);
            callSeconds = 0;
            var el = document.getElementById('call-timer-el');
            if (el) el.textContent = '00:00';
            callDurationTimer = setInterval(function() {
                callSeconds += 1;
                if (el) el.textContent = formatSecondsTimer(callSeconds);
            }, 1000);
        }
        function createPeerConnectionObject(targetPeer) {
            var conn = new RTCPeerConnection(ICE_SERVERS);
            conn.onicecandidate = function(ev) {
                if (ev && ev.candidate) {
                    sendPacketWithFallback({ type: 'ice_candidate', eventId: 'ice-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), to: targetPeer, candidate: ev.candidate });
                }
            };
            conn.ontrack = function(ev) {
                if (!ev || !ev.streams || !ev.streams[0]) return;
                if (activeCallMode === 'video') {
                    var rv = document.getElementById('remote-video-el');
                    if (rv) { rv.srcObject = ev.streams[0]; rv.play().catch(function() {}); }
                } else {
                    var ra = document.getElementById('remote-audio-el');
                    if (ra) { ra.srcObject = ev.streams[0]; ra.play().catch(function() {}); }
                }
            };
            conn.onconnectionstatechange = function() {
                if (conn.connectionState === 'connected') { setCallStatus('متصل الآن'); startCallTimer(); }
            };
            return conn;
        }
        function flushPendingIce() {
            if (!pc || !pc.remoteDescription || !pendingIceCandidates.length) return;
            var list = pendingIceCandidates.slice();
            pendingIceCandidates = [];
            list.forEach(function(c) { pc.addIceCandidate(new RTCIceCandidate(c)).catch(function() {}); });
        }

        function launchCall(mode, explicitTarget) {
            var target = cleanIdValue(explicitTarget || currentPeer);
            if (!target) return copyStringToClipboard('', 'اختر أو أدخل كوداً أو رقماً للاتصال');
            if (isPeerBlocked(target)) return copyStringToClipboard('', 'هذا الطرف محظور');
            activeCallPeerId = target;
            activeCallMode = mode === 'video' ? 'video' : 'audio';
            micMuted = false;
            var mIcon = document.getElementById('mute-icon');
            if (mIcon) mIcon.className = 'fa-solid fa-microphone';
            showCallUi(resolveContactName(target), activeCallMode, 'جاري طلب الاتصال...', false);

            var constraints = activeCallMode === 'video' ? { audio: true, video: { facingMode: 'user' } } : { audio: true, video: false };
            navigator.mediaDevices.getUserMedia(constraints).then(function(stream) {
                localStream = stream;
                if (activeCallMode === 'video') {
                    var lv = document.getElementById('local-video-el');
                    if (lv) { lv.srcObject = stream; lv.play().catch(function() {}); }
                }
                pc = createPeerConnectionObject(target);
                stream.getTracks().forEach(function(tr) { pc.addTrack(tr, stream); });
                return pc.createOffer().then(function(offer) {
                    return pc.setLocalDescription(offer).then(function() {
                        sendPacketWithFallback({ type: 'call_offer', eventId: 'co-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), to: target, mode: activeCallMode, offer: offer });
                    });
                });
            }).catch(function() {
                cleanupCallMediaOnly();
                copyStringToClipboard('', 'تعذر الوصول إلى الميكروفون أو الكاميرا');
            });
        }

        function answerCall() {
            if (!pendingOfferData || !activeCallPeerId) return;
            document.getElementById('accept-btn').classList.add('hidden');
            setCallStatus('جاري فتح القناة...');
            var constraints = activeCallMode === 'video' ? { audio: true, video: { facingMode: 'user' } } : { audio: true, video: false };
            navigator.mediaDevices.getUserMedia(constraints).then(function(stream) {
                localStream = stream;
                if (activeCallMode === 'video') {
                    var lv = document.getElementById('local-video-el');
                    if (lv) { lv.srcObject = stream; lv.play().catch(function() {}); }
                }
                pc = createPeerConnectionObject(activeCallPeerId);
                stream.getTracks().forEach(function(tr) { pc.addTrack(tr, stream); });
                return pc.setRemoteDescription(new RTCSessionDescription(pendingOfferData)).then(function() {
                    return pc.createAnswer();
                }).then(function(ans) {
                    return pc.setLocalDescription(ans).then(function() {
                        flushPendingIce();
                        sendPacketWithFallback({ type: 'call_answer', eventId: 'ca-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), to: activeCallPeerId, answer: ans });
                        setCallStatus('متصل الآن');
                        startCallTimer();
                    });
                });
            }).catch(function() { cleanupCallMediaOnly(); });
        }

        function toggleMuteTrack() {
            if (!localStream) return;
            micMuted = !micMuted;
            localStream.getAudioTracks().forEach(function(tr) { tr.enabled = !micMuted; });
            var icon = document.getElementById('mute-icon');
            if (icon) icon.className = micMuted ? 'fa-solid fa-microphone-slash text-[#f0a5ad]' : 'fa-solid fa-microphone';
        }

        function cleanupCallMediaOnly() {
            clearInterval(callDurationTimer);
            callDurationTimer = null;
            if (localStream && localStream.getTracks) localStream.getTracks().forEach(function(tr) { try { tr.stop(); } catch (e) {} });
            localStream = null;
            if (pc) { try { pc.close(); } catch (e) {} pc = null; }
            pendingOfferData = null;
            pendingIceCandidates = [];
            activeCallPeerId = null;
            var modal = document.getElementById('call-modal');
            if (modal) modal.classList.add('hidden');
        }

        function endActiveCall() {
            var target = activeCallPeerId;
            cleanupCallMediaOnly();
            if (target) {
                sendPacketWithFallback({ type: 'call_hangup', eventId: 'ch-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6), to: target });
            }
        }

        function resolveDialInputValue(rawVal) {
            var clean = cleanIdValue(rawVal);
            if (!clean) return { id: '', label: '' };
            var byName = contacts.find(function(c) { return normalizeStr(c.name) === normalizeStr(clean); });
            if (byName && byName.id) return { id: cleanIdValue(byName.id), label: byName.name };
            return { id: clean, label: resolveContactName(clean) };
        }

        function onCallDialInput() {
            var inp = document.getElementById('call-input');
            var prev = document.getElementById('call-resolved-preview');
            if (!inp || !prev) return;
            var res = resolveDialInputValue(inp.value);
            prev.textContent = res.id ? ('المستهدف: ' + res.label) : '';
        }

        function startDialedCall(mode) {
            var inp = document.getElementById('call-input');
            var res = resolveDialInputValue(inp ? inp.value : '');
            var target = res.id || currentPeer;
            if (!target) return copyStringToClipboard('', 'أدخل كود 88 أو رقم الجوال أو الاسم أولاً');
            currentPeer = target;
            persistState();
            renderPeerHeader();
            renderQuickChips();
            launchCall(mode, target);
        }

        function openIdentityQrModal() {
            var m = document.getElementById('identity-qr-modal');
            var idEl = document.getElementById('qr-modal-acct-id');
            if (idEl) idEl.textContent = formatIdentityBadge(activeAcct);
            if (m) m.classList.remove('hidden');
        }
        function closeIdentityQrModal() {
            var m = document.getElementById('identity-qr-modal');
            if (m) m.classList.add('hidden');
        }
        function connectFromQrOrCodeInput() {
            var inp = document.getElementById('qr-manual-code-input');
            var val = cleanIdValue(inp ? inp.value : '');
            if (!val) return;
            closeIdentityQrModal();
            choosePeer(val);
        }

        function askSanadAI(mode) {
            var inp = document.getElementById('ai-q');
            var log = document.getElementById('ai-log');
            var q = inp ? inp.value.trim() : '';
            if (!q) return;
            var modeTag = mode === 'polish_en' ? '[تحسين EN] ' : (mode === 'summarize' ? '[تلخيص] ' : '');
            if (log) log.innerHTML += '<div class="text-white font-semibold">' + escapeHtml(modeTag + q) + '</div>';
            if (inp) inp.value = '';
            safeFetchWithTimeout('/api/ai/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: q, mode: mode || 'chat' })
            }, 7000).then(function(r) { return r.json(); }).then(function(data) {
                var reply = (data && data.reply) ? data.reply : 'تم الاستلام';
                if (log) {
                    log.innerHTML += '<div class="text-[#8be0d4] whitespace-pre-wrap">' + escapeHtml(reply) + '</div>';
                    log.scrollTop = log.scrollHeight;
                }
            }).catch(function() {});
        }

        function initCountryDialCodeAuto() {
            var ccEl = document.getElementById('intl-cc-input');
            if (!ccEl) return;
            safeFetchWithTimeout('/api/geo/country', {}, 3000)
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    if (data && data.dialCode && (!ccEl.value || ccEl.value === '+967')) {
                        ccEl.value = data.dialCode;
                    }
                })
                .catch(function() {});
        }

        // محرك التشغيل الفوري الذكي للمنظومة (يضمن الاستعداد الفوري دون أي تعليق)
        function bootSanadInstantSystem() {
            var initialTab = 'chats';
            var hMatch = (location.hash || '').match(/^#tab-(chats|groups|accounts|contacts|calls|ai)$/);
            if (hMatch && hMatch[1]) {
                initialTab = hMatch[1];
            } else {
                try {
                    var qTab = new URLSearchParams(location.search).get('tab');
                    if (qTab && SANAD_TAB_LABELS[qTab]) initialTab = qTab;
                } catch (e) {}
            }
            applySanadPaneDisplay(initialTab);
            applyLanguageMode(sanadUiLang, false);
            syncNotificationBadge();
            renderActiveHeaderAcct();
            renderAccts();
            renderPresence();
            renderBlockedList();
            renderGroupsList();
            renderQuickChips();
            renderPeerHeader();
            renderMsgs();
            refreshUpdateStatusInAi();
            renderBackupHistoryList();
            syncRadioUi();
            loadRealPrayerSchedule();
            refreshWeatherAndMarine();
            initCountryDialCodeAuto();

            try {
                var sp = new URLSearchParams(location.search);
                var joinCode = cleanIdValue(sp.get('join') || '');
                if (joinCode && !isSpecialPrivateRangeClient(joinCode)) {
                    var exists = contacts.some(function(c) { return normalizeStr(c.id) === normalizeStr(joinCode); });
                    if (!exists) contacts.unshift({ name: 'عضو سند ' + formatCodeForDisplay(joinCode), id: joinCode });
                    currentPeer = joinCode;
                    persistState();
                    renderPresence();
                    renderQuickChips();
                    renderPeerHeader();
                    renderMsgs();
                }
            } catch (e) {}

            connectWs();
            syncPresenceNow();
            pollServerEventsOnce();
        }

        loadSavedState();
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', bootSanadInstantSystem);
        } else {
            bootSanadInstantSystem();
        }
        setInterval(pollServerEventsOnce, 2500);
        setInterval(syncPresenceNow, 12000);
        setInterval(function() { checkForSystemUpdate(false); }, 60000);
        setInterval(checkRealAutoSchedule, 30000);
        setInterval(loadRealPrayerSchedule, 3600000);
        window.addEventListener('beforeunload', persistState);
    </script>
</body>
</html>`;

// ============================================================================
// 7. إنشاء سيرفر HTTP + WebSocket المتواصل وتوجيه كافة المسارات
// ============================================================================
const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname || '/';

    if (pathname === '/healthz') {
        return sendJson(res, 200, {
            ok: true,
            status: 'healthy',
            version: APP_VERSION,
            scientificName: SYSTEM_SCIENTIFIC_NAME,
            uptimeSec: Math.floor(process.uptime()),
            onlineCount: getOnlineIdsList().length,
            eventCursor
        });
    }

    if (pathname === '/api/geo/country') {
        const geo = await detectCountryDialCode(req);
        return sendJson(res, 200, geo);
    }

    if (pathname === '/api/files/upload' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const saved = storeUploadedAttachmentOnServer({
                fileName: body.fileName,
                mimeType: body.mimeType,
                base64Data: body.base64Data
            });
            if (!saved.ok) {
                return sendJson(res, 400, saved);
            }
            return sendJson(res, 200, saved);
        } catch (err) {
            const status = err && err.message === 'PAYLOAD_TOO_LARGE' ? 413 : 400;
            return sendJson(res, status, {
                ok: false,
                message: status === 413 ? 'حجم الملف يتجاوز الحد المسموح.' : 'طلب رفع الملف غير صالح.'
            });
        }
    }

    const fileMatch = pathname.match(/^\/api\/files\/([a-zA-Z0-9_-]+)$/);
    if (fileMatch && (req.method === 'GET' || req.method === 'HEAD')) {
        const resolvedFile = resolveSafeUploadFileById(fileMatch[1]);
        if (!resolvedFile) {
            return sendJson(res, 404, { ok: false, message: 'الملف غير موجود على السيرفر.' });
        }
        try {
            const stat = fs.statSync(resolvedFile.filePath);
            const forceDownload = reqUrl.searchParams.get('download') === '1';
            const headers = {
                'Content-Type': resolvedFile.mimeType,
                'Content-Length': stat.size,
                'Content-Disposition': `${forceDownload ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(resolvedFile.fileName)}`,
                'Cache-Control': 'no-store'
            };
            res.writeHead(200, headers);
            if (req.method === 'HEAD') return res.end();
            fs.createReadStream(resolvedFile.filePath).pipe(res);
            return;
        } catch (e) {
            return sendJson(res, 500, { ok: false, message: 'تعذر قراءة الملف.' });
        }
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
            return sendJson(res, result.ok ? 200 : 400, result);
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر حفظ الربط الصامت.' });
        }
    }

    if (pathname === '/api/codes/generate-88' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const requesterKey = normIdServer(body.requesterId || getClientIp(req) || 'guest');
            const isAdminAuth = verifyAdminSecretPin(body.adminPin || '');
            const quota = checkAndConsumeQuota(requesterKey, isAdminAuth);
            if (!quota.allowed) {
                return sendJson(res, 429, {
                    ok: false,
                    message: quota.reason
                });
            }
            const code = generateControlled88CodeServer(requesterKey, isAdminAuth);
            return sendJson(res, 200, {
                ok: true,
                code,
                displayCode: formatCodeDisplayServer(code),
                remaining: quota.remaining,
                message: `تم توليد وحجز الكود المميز ${code} بنجاح.`
            });
        } catch (err) {
            return sendJson(res, 500, {
                ok: false,
                message: 'تعذر توليد كود 88 في هذه اللحظة.'
            });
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
            return sendJson(res, 200, result);
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر تجهيز رابط الانضمام.' });
        }
    }

    if (pathname === '/api/auth/request-code' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const rawPhone = toWesternDigitsServer(body.phone || '').trim();
            const digitsOnly = rawPhone.replace(/\D/g, '');
            if (!digitsOnly || digitsOnly.length < 6) {
                return sendJson(res, 400, { ok: false, message: 'رقم الجوال غير صحيح.' });
            }
            const phoneKey = normIdServer(rawPhone);
            const code = String(crypto.randomInt(100000, 1000000));
            const expiresAt = Date.now() + OTP_TTL_MS;

            pendingVerifications.set(phoneKey, {
                codeHash: hashOtpCode(code),
                expiresAt,
                attempts: 0
            });

            const dispatchInfo = await dispatchSanadPhoneOtp({
                phone: rawPhone,
                channel: body.channel,
                code
            });

            return sendJson(res, 200, {
                ok: true,
                phone: rawPhone,
                channel: dispatchInfo.channel,
                deliveredViaGateway: dispatchInfo.deliveredViaGateway,
                ttlSeconds: Math.floor(OTP_TTL_MS / 1000),
                guidanceText: dispatchInfo.guidanceText,
                message: dispatchInfo.deliveredViaGateway
                    ? `تم إرسال رمز التحقق إلى ${rawPhone} عبر نظام سند.`
                    : `تم تجهيز رمز التحقق للرقم ${rawPhone} عبر نظام سند.`
            });
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر معالجة طلب رمز التحقق.' });
        }
    }

    if (pathname === '/api/auth/verify-code' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const phoneKey = normIdServer(body.phone || '');
            const submittedCode = toWesternDigitsServer(body.code || '').trim();
            const record = pendingVerifications.get(phoneKey);

            if (!record) {
                return sendJson(res, 400, { ok: false, message: 'لا يوجد طلب تحقق نشط لهذا الرقم. أعد طلب الرمز.' });
            }
            if (Date.now() > record.expiresAt) {
                pendingVerifications.delete(phoneKey);
                return sendJson(res, 400, { ok: false, message: 'انتهت صلاحية رمز التحقق (دقيقة كاملة). أعد طلب رمز جديد.' });
            }
            if (record.attempts >= OTP_MAX_ATTEMPTS) {
                pendingVerifications.delete(phoneKey);
                return sendJson(res, 429, { ok: false, message: 'تم تجاوز الحد الأقصى لمحاولات التحقق. أعد طلب رمز جديد.' });
            }

            record.attempts += 1;
            const valid = hashOtpCode(submittedCode) === record.codeHash;
            if (!valid) {
                return sendJson(res, 400, { ok: false, message: 'رمز التفعيل غير صحيح.' });
            }

            pendingVerifications.delete(phoneKey);
            return sendJson(res, 200, {
                ok: true,
                phone: phoneKey,
                verifiedAt: Date.now(),
                message: 'تم التحقق من الرقم بنجاح.'
            });
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر التحقق من الرمز.' });
        }
    }

    if (pathname === '/api/ai/chat' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const reply = await generateAiAssistantReply(body.prompt || '', body.mode || 'chat');
            return sendJson(res, 200, { ok: true, reply });
        } catch (err) {
            return sendJson(res, 200, { ok: true, reply: 'مساعد سند AI جاهز للرد.' });
        }
    }

    if (pathname === '/api/ai/translate' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const translated = await translateTextSmart(body.text || '', body.targetLang || 'ar');
            return sendJson(res, 200, { ok: true, translated });
        } catch (err) {
            return sendJson(res, 200, { ok: true, translated: String(body && body.text ? body.text : '') });
        }
    }

    if (pathname === '/api/presence/heartbeat' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const ids = Array.isArray(body.ids) ? body.ids.slice() : [];
            if (body.activeId) ids.unshift(body.activeId);
            touchPresenceIds(ids);
            if (Array.isArray(body.blockedIds)) {
                ids.forEach(id => setUserBlockSetServer(id, body.blockedIds));
            }
            broadcastOnlineUsersWs();
            return sendJson(res, 200, {
                ok: true,
                onlineIds: getOnlineIdsList(),
                serverTime: Date.now()
            });
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر تحديث الحضور.' });
        }
    }

    if (pathname === '/api/sync/push' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            if (!body || !body.type) {
                return sendJson(res, 400, { ok: false, message: 'حزمة المزامنة تفتقر إلى النوع.' });
            }
            processIncomingPacket(body, null);
            return sendJson(res, 200, {
                ok: true,
                cursor: eventCursor,
                onlineIds: getOnlineIdsList()
            });
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر دفع حدث المزامنة.' });
        }
    }

    if (pathname === '/api/sync/poll' && req.method === 'GET') {
        const sinceCursor = Number(reqUrl.searchParams.get('since') || '0') || 0;
        const rawIds = String(reqUrl.searchParams.get('ids') || '');
        const watchIds = new Set(
            rawIds
                .split(',')
                .map(normIdServer)
                .filter(Boolean)
        );
        touchPresenceIds(Array.from(watchIds));

        const matchedEvents = syncEvents.filter(ev => {
            if (!ev || typeof ev.cursor !== 'number' || ev.cursor <= sinceCursor) return false;
            const evFrom = normIdServer(ev.from || '');
            const evTo = normIdServer(ev.to || '');
            if (evFrom && evTo && isBlockedServer(evFrom, evTo)) return false;
            if (watchIds.size === 0) return true;
            if (ev.broadcast) return true;
            if (evTo && watchIds.has(evTo)) return true;
            return false;
        });

        return sendJson(res, 200, {
            ok: true,
            cursor: eventCursor,
            events: matchedEvents,
            onlineIds: getOnlineIdsList()
        });
    }

    if (pathname === '/manifest.json') {
        const companionManifest = resolveRepoCompanionFile('/manifest.json');
        if (companionManifest) {
            res.writeHead(200, {
                'Content-Type': 'application/manifest+json; charset=utf-8',
                'Cache-Control': 'no-cache'
            });
            return fs.createReadStream(companionManifest.filePath).pipe(res);
        }
        res.writeHead(200, {
            'Content-Type': 'application/manifest+json; charset=utf-8',
            'Cache-Control': 'no-cache'
        });
        return res.end(manifestPayload);
    }

    if (pathname === '/sw.js') {
        const companionSw = resolveRepoCompanionFile('/sw.js');
        if (companionSw) {
            res.writeHead(200, {
                'Content-Type': 'application/javascript; charset=utf-8',
                'Cache-Control': 'no-cache'
            });
            return fs.createReadStream(companionSw.filePath).pipe(res);
        }
        res.writeHead(200, {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-cache'
        });
        return res.end(swContent);
    }

    if (pathname === '/sanad-radio.m3u') {
        const companionM3u = resolveRepoCompanionFile('/sanad-radio.m3u');
        if (companionM3u) {
            res.writeHead(200, {
                'Content-Type': 'audio/x-mpegurl; charset=utf-8',
                'Cache-Control': 'no-cache'
            });
            return fs.createReadStream(companionM3u.filePath).pipe(res);
        }
        res.writeHead(200, {
            'Content-Type': 'audio/x-mpegurl; charset=utf-8',
            'Cache-Control': 'no-cache'
        });
        return res.end(buildDynamicM3uContent());
    }

    if (pathname === '/sanad-radio-playlist.js') {
        const companionPl = resolveRepoCompanionFile('/sanad-radio-playlist.js');
        if (companionPl) {
            res.writeHead(200, {
                'Content-Type': 'application/javascript; charset=utf-8',
                'Cache-Control': 'no-cache'
            });
            return fs.createReadStream(companionPl.filePath).pipe(res);
        }
        res.writeHead(200, {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-cache'
        });
        return res.end(buildDynamicPlaylistJsContent());
    }

    if (
        pathname === '/icon.svg' ||
        pathname === '/icon-192.png' ||
        pathname === '/icon-512.png' ||
        pathname === '/apple-touch-icon.png' ||
        pathname === '/sanad-icon.png'
    ) {
        const asset = getIconAssetForRoute(pathname);
        res.writeHead(200, {
            'Content-Type': asset.mimeType,
            'Content-Length': asset.buffer.length,
            'Cache-Control': 'public, max-age=3600'
        });
        return res.end(asset.buffer);
    }

    if (/\.(mp3|m4a|mp4)$/i.test(pathname)) {
        const mediaPath = resolveSafeMediaFilePath(pathname);
        if (!mediaPath || !fs.existsSync(mediaPath) || !fs.statSync(mediaPath).isFile()) {
            res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
            return res.end(JSON.stringify({ ok: false, error: 'Media file not found' }));
        }
        const ext = path.extname(mediaPath).toLowerCase();
        const mime = MEDIA_MIME_TYPES[ext] || 'application/octet-stream';
        const stat = fs.statSync(mediaPath);
        const total = stat.size;
        const range = req.headers.range;

        if (range) {
            const parts = String(range).replace(/bytes=/, '').split('-');
            const start = parseInt(parts[0], 10);
            const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
            if (isNaN(start) || isNaN(end) || start > end || end >= total) {
                res.writeHead(416, { 'Content-Range': `bytes */${total}` });
                return res.end();
            }
            res.writeHead(206, {
                'Content-Range': `bytes ${start}-${end}/${total}`,
                'Accept-Ranges': 'bytes',
                'Content-Length': end - start + 1,
                'Content-Type': mime
            });
            fs.createReadStream(mediaPath, { start, end }).pipe(res);
            return;
        }

        res.writeHead(200, {
            'Content-Length': total,
            'Accept-Ranges': 'bytes',
            'Content-Type': mime
        });
        fs.createReadStream(mediaPath).pipe(res);
        return;
    }

    if (pathname === '/' || pathname === '/index.html') {
        const companionHtml = resolveRepoCompanionFile('/index.html');
        if (companionHtml) {
            try {
                const diskHtml = fs.readFileSync(companionHtml.filePath, 'utf8');
                if (diskHtml && diskHtml.trim().length > 200) {
                    res.writeHead(200, {
                        'Content-Type': 'text/html; charset=utf-8',
                        'Cache-Control': 'no-cache, no-store, must-revalidate'
                    });
                    return res.end(diskHtml);
                }
            } catch (e) {}
        }
        res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate'
        });
        return res.end(htmlContent);
    }

    // ربط ذكي لأي ملف مساعد إضافي في المستودع (مثل sanad-sync.js أو state.js أو غيرها)
    const companionAny = resolveRepoCompanionFile(pathname);
    if (companionAny) {
        res.writeHead(200, {
            'Content-Type': companionAny.mimeType,
            'Cache-Control': 'no-cache'
        });
        return fs.createReadStream(companionAny.filePath).pipe(res);
    }

    res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate'
    });
    return res.end(htmlContent);
});

wss = new WebSocketServer({ server });

wss.on('connection', socket => {
    socket._sanadIds = new Set();
    socket.send(JSON.stringify({ type: 'online_users', ids: getOnlineIdsList() }));

    socket.on('message', rawData => {
        try {
            const text = Buffer.isBuffer(rawData) ? rawData.toString('utf8') : String(rawData || '');
            const parsed = JSON.parse(text);
            processIncomingPacket(parsed, socket);
        } catch (e) {}
    });

    socket.on('close', () => {
        if (socket._sanadIds) {
            socket._sanadIds.forEach(id => {
                const s = presenceMap.get(id);
                if (s) {
                    s.delete(socket);
                    if (s.size === 0) presenceMap.delete(id);
                }
            });
            socket._sanadIds.clear();
        }
        broadcastOnlineUsersWs();
    });

    socket.on('error', () => {});
});

setInterval(() => {
    broadcastOnlineUsersWs();
}, 10000);

server.listen(PORT, '0.0.0.0', () => {
    console.log(`${SYSTEM_SCIENTIFIC_NAME} v${APP_VERSION} running on port ${PORT}`);
});
