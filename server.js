const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

// ============================================================================
// 1. الإعدادات والثوابت العامة للمنظومة (v13.5.2 • تشغيل متواصل 24/7 + خطة أكواد اليوم)
// ============================================================================
const APP_VERSION = '13.5.2';
const PORT = Number(process.env.PORT) || 3000;
const ICON_BG_HEX = '#134e5e';
const SYSTEM_SCIENTIFIC_NAME = 'منظومة سند الذكية الموزّعة للاتصال الفوري والرصد الرقمي';
const STATE_FILE_PATH = process.env.SANAD_STATE_FILE || path.join(__dirname, 'sanad-state.json');
const STATE_MIRROR_PATH = process.env.SANAD_STATE_MIRROR || path.join(__dirname, 'sanad-state-mirror.json');
const UPLOADS_DIR = process.env.SANAD_UPLOADS_DIR || path.join(__dirname, 'sanad-uploads');
const LOCAL_RADIO_URL = process.env.SANAD_LOCAL_RADIO_URL || '/sanad-radio-promo.mp3';
const ONLINE_GRACE_MS = 30000;
const MAX_REQUEST_BODY_BYTES = 16 * 1024 * 1024;
const MAX_SINGLE_FILE_BYTES = 10 * 1024 * 1024;
const AUTO_WELCOME_SUBSCRIPTION_MSG = 'شكراً لاشتراككم آلي';

// ضوابط خطة أكواد اليوم للحسابات والمهلة الزمنية وإدارة المالك:
const RANGE_1_100_SHARED_CODE = String(process.env.SANAD_RANGE_1_100_CODE || '0088').trim();
const ADMIN_SECRET_PIN = String(process.env.SANAD_ADMIN_PIN || 'SANAD-ADMIN-0088').trim();
const MAX_CODES_PER_REQUESTER_24H = Math.max(1, Number(process.env.SANAD_MAX_CODES_24H) || 5);
const MAX_ADMIN_CODES_PER_24H = Math.max(MAX_CODES_PER_REQUESTER_24H, Number(process.env.SANAD_MAX_ADMIN_CODES_24H) || 25);
const GENERATE_COOLDOWN_MS = Math.max(1000, Number(process.env.SANAD_GENERATE_COOLDOWN_MS) || 4000);
const OTP_TTL_MS = Math.max(60 * 1000, Number(process.env.SANAD_OTP_TTL_MS) || 60 * 1000);
const OTP_MAX_ATTEMPTS = 5;
const SPECIAL_PRIVATE_START = 88000001;
const SPECIAL_PRIVATE_END = 88000100;

const SANAD_LINE_TIERS = {
    'GOLD-888': { tierKey: 'GOLD-888', tierLabel: 'الذهبية الملكية', prefix: '888', badge: 'ذهبي' },
    'GOLD-88': { tierKey: 'GOLD-88', tierLabel: 'الذهبية التنفيذية', prefix: '88', badge: 'ذهبي' },
    'SILVER-888': { tierKey: 'SILVER-888', tierLabel: 'الفضية الراقية', prefix: '888', badge: 'فضي' },
    'SILVER-88': { tierKey: 'SILVER-88', tierLabel: 'الفضية العملية', prefix: '88', badge: 'فضي' },
    'BRONZE-88': { tierKey: 'BRONZE-88', tierLabel: 'البرونزية الأساسية', prefix: '88', badge: 'برونزي' }
};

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
        .replace(/</g, '\u003c')
        .replace(/>/g, '\u003e')
        .replace(/&/g, '\u0026');
}

function escapeHtmlServer(str) {
    return String(str === undefined || str === null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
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
    if (/[a-zA-Z\u0600-\u06FF+]/.test(rawStr)) return false;
    const digits = rawStr.replace(/\D/g, '');
    if (!digits || digits.length !== rawStr.replace(/\s+/g, '').length) return false;
    const n = Number(digits);
    if (!Number.isSafeInteger(n)) return false;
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

function parseCookiesServer(req) {
    const header = req.headers.cookie || '';
    return Object.fromEntries(
        header
            .split(';')
            .map(part => part.trim())
            .filter(Boolean)
            .map(part => {
                const idx = part.indexOf('=');
                if (idx === -1) return [part, ''];
                try {
                    return [part.slice(0, idx), decodeURIComponent(part.slice(idx + 1))];
                } catch (e) {
                    return [part.slice(0, idx), part.slice(idx + 1)];
                }
            })
    );
}

function isAdminAuthenticatedServer(req, bodyPin) {
    const cookies = parseCookiesServer(req);
    const headerPin = req.headers['x-admin-pin'];
    return (
        verifyAdminSecretPin(cookies.sanad_admin_pin) ||
        verifyAdminSecretPin(headerPin) ||
        verifyAdminSecretPin(bodyPin)
    );
}

function hashOtpCode(code) {
    return crypto.createHash('sha256').update(String(code || '').trim()).digest('hex');
}

function getTodayKeyServer(ts = Date.now()) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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
        'X-Content-Type-Options': 'nosniff',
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

function getClientIp(req) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
        return xff.split(',')[0].trim();
    }
    return (req.socket && req.socket.remoteAddress) || '';
}

function resolveSafeMediaFilePath(pathname) {
    let decoded = '';
    try {
        decoded = decodeURIComponent(pathname || '');
    } catch (e) {
        return null;
    }
    if (!decoded || decoded.includes('\0')) return null;
    const stripped = decoded.replace(/^\/+/, '');
    const resolvedRoot = path.resolve(__dirname);
    const resolvedTarget = path.resolve(resolvedRoot, stripped);
    if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) {
        return null;
    }
    return resolvedTarget;
}

function storeUploadedAttachmentOnServer({ fileName, mimeType, base64Data }) {
    const cleanName = sanitizeAttachmentFileName(fileName);
    const rawExt = path.extname(cleanName).toLowerCase();
    const ext = SAFE_UPLOAD_MIME_BY_EXT[rawExt] ? rawExt : '.bin';
    const resolvedMime = SAFE_UPLOAD_MIME_BY_EXT[ext] || String(mimeType || 'application/octet-stream');

    const cleanedBase64 = String(base64Data || '')
        .replace(/^data:[^;]+;base64,/i, '')
        .replace(/\s+/g, '');

    if (
        !cleanedBase64 ||
        !/^[A-Za-z0-9+/=]+$/.test(cleanedBase64) ||
        cleanedBase64.length % 4 !== 0 ||
        cleanedBase64.length > Math.ceil(MAX_SINGLE_FILE_BYTES * 1.45)
    ) {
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
// 3. حالة السيرفر والحفظ المزدوج وتخصيص أرقام العملاء الحصرية (88 / 888)
// ============================================================================
const presenceMap = new Map();
const lastSeenMap = new Map();
const blockListByUser = new Map();
const pendingVerifications = new Map();
const issuedCodesSet = new Set(['88888888', '88000001', normIdServer(RANGE_1_100_SHARED_CODE)].filter(Boolean));
const reservedCodesSet = new Set(['88888888', '88000001', normIdServer(RANGE_1_100_SHARED_CODE)].filter(Boolean));
const privateCodesSet = new Set();
const dailyCodesLedger = {};
const adminAssignedCodes = {};
const clientExclusiveLines = {}; // يربط كل عميل برقمه الواحد المفعّل فقط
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

function writeSnapshotFileSafe(targetPath, serializedText) {
    const dirName = path.dirname(targetPath);
    if (!fs.existsSync(dirName)) {
        fs.mkdirSync(dirName, { recursive: true });
    }
    const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, serializedText, 'utf8');
    fs.renameSync(tmpPath, targetPath);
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

        const compactSyncEvents = syncEvents.slice(-1500).map(ev => {
            if (!ev || typeof ev !== 'object') return ev;
            const copy = Object.assign({}, ev);
            if (copy.msg && typeof copy.msg === 'object') {
                const mCopy = Object.assign({}, copy.msg);
                if (typeof mCopy.inlineDataUrl === 'string' && mCopy.inlineDataUrl.length > 4096) {
                    delete mCopy.inlineDataUrl;
                }
                if (typeof mCopy.mediaUrl === 'string' && mCopy.mediaUrl.startsWith('data:') && mCopy.mediaUrl.length > 250000) {
                    mCopy.mediaUrl = '';
                }
                copy.msg = mCopy;
            }
            return copy;
        });

        const snapshot = {
            version: APP_VERSION,
            savedAt: new Date().toISOString(),
            eventCursor,
            syncEvents: compactSyncEvents,
            blocks: blocksObj,
            issuedCodes: Array.from(issuedCodesSet),
            reservedCodes: Array.from(reservedCodesSet),
            privateCodes: Array.from(privateCodesSet),
            dailyCodesLedger,
            adminAssignedCodes,
            clientExclusiveLines,
            silentSpecialBindings,
            inviteSessionsMap,
            requesterQuotas: quotaObj,
            codeAuditLog: codeAuditLog.slice(-500)
        };
        const serialized = JSON.stringify(snapshot, null, 2);
        try {
            writeSnapshotFileSafe(STATE_FILE_PATH, serialized);
        } catch (err1) {
            console.warn('Primary snapshot save warning:', err1 && err1.message ? err1.message : err1);
        }
        try {
            writeSnapshotFileSafe(STATE_MIRROR_PATH, serialized);
        } catch (err2) {
            console.warn('Mirror snapshot save warning:', err2 && err2.message ? err2.message : err2);
        }
    } catch (e) {
        console.warn('Sanad state save warning:', e && e.message ? e.message : e);
    }
}

function scheduleServerStateSave() {
    clearTimeout(saveStateTimer);
    saveStateTimer = setTimeout(persistServerStateToDisk, 350);
}

function tryReadJsonSnapshot(filePath) {
    try {
        if (!fs.existsSync(filePath)) return null;
        const raw = fs.readFileSync(filePath, 'utf8');
        if (!raw || !raw.trim()) return null;
        return JSON.parse(raw);
    } catch (e) {
        return null;
    }
}

function loadServerStateFromDisk() {
    const parsed = tryReadJsonSnapshot(STATE_FILE_PATH) || tryReadJsonSnapshot(STATE_MIRROR_PATH);
    if (parsed && typeof parsed === 'object') {
        try {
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
            if (parsed.dailyCodesLedger && typeof parsed.dailyCodesLedger === 'object') {
                Object.assign(dailyCodesLedger, parsed.dailyCodesLedger);
            }
            if (parsed.adminAssignedCodes && typeof parsed.adminAssignedCodes === 'object') {
                Object.assign(adminAssignedCodes, parsed.adminAssignedCodes);
            }
            if (parsed.clientExclusiveLines && typeof parsed.clientExclusiveLines === 'object') {
                Object.assign(clientExclusiveLines, parsed.clientExclusiveLines);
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
        } catch (e) {
            console.warn('Sanad state load warning:', e && e.message ? e.message : e);
        }
    }
    seedPrivateSpecialCodes();
}

loadServerStateFromDisk();

function generateTieredLineNumber(prefix, customNumber) {
    const pfx = prefix === '888' ? '888' : '88';
    const rawCustom = toWesternDigitsServer(customNumber || '').trim();
    if (rawCustom) {
        return rawCustom;
    }
    let tries = 0;
    while (tries < 5000) {
        tries += 1;
        const suffixLen = pfx === '888' ? 5 : 6;
        const minVal = Math.pow(10, suffixLen - 1);
        const maxVal = Math.pow(10, suffixLen);
        const suffix = String(crypto.randomInt(minVal, maxVal));
        const candidate = `${pfx}${suffix}`;
        const n = normIdServer(candidate);
        if (!issuedCodesSet.has(n) && !reservedCodesSet.has(n) && !privateCodesSet.has(n)) {
            return candidate;
        }
    }
    return `${pfx}${Date.now().toString().slice(-6)}`;
}

function issueExclusiveClientLineByAdmin({ clientKey, holderName, tierKey, customNumber, activationCode }) {
    const tier = SANAD_LINE_TIERS[tierKey] || SANAD_LINE_TIERS['GOLD-888'];
    const cleanHolder = String(holderName || '').trim() || 'مشترك سند';
    const assignedNumber = generateTieredLineNumber(tier.prefix, customNumber);
    const cleanCode = toWesternDigitsServer(activationCode || '').trim() || `SND-${tier.prefix}-${crypto.randomInt(1000, 9999)}`;
    const clientNorm = normIdServer(clientKey || cleanCode || assignedNumber);

    const existingRecord = clientExclusiveLines[clientNorm];
    if (existingRecord && existingRecord.number) {
        const oldNumNorm = normIdServer(existingRecord.number);
        if (oldNumNorm && oldNumNorm !== normIdServer(assignedNumber)) {
            delete adminAssignedCodes[oldNumNorm];
        }
    }

    const record = {
        clientKey: clientNorm,
        holderName: cleanHolder,
        number: assignedNumber,
        activationCode: cleanCode,
        prefix: tier.prefix,
        tierKey: tier.tierKey,
        tierLabel: tier.tierLabel,
        badge: tier.badge,
        status: 'active',
        updatedAt: new Date().toISOString()
    };

    clientExclusiveLines[clientNorm] = record;
    adminAssignedCodes[normIdServer(assignedNumber)] = record;
    issuedCodesSet.add(normIdServer(assignedNumber));
    reservedCodesSet.add(normIdServer(assignedNumber));

    recordDailyAccountCode({
        code: assignedNumber,
        requesterKey: clientNorm,
        isAdminAuth: true,
        accountType: `admin-${tier.prefix}-${tier.badge}`,
        displayLabel: `${assignedNumber} (${tier.badge})`
    });

    scheduleServerStateSave();
    return record;
}

function findExclusiveLineForClient(queryStr) {
    const qNorm = normIdServer(queryStr || '');
    if (!qNorm) return null;

    if (clientExclusiveLines[qNorm] && clientExclusiveLines[qNorm].status === 'active') {
        return clientExclusiveLines[qNorm];
    }

    const allRecords = Object.values(clientExclusiveLines);
    for (let i = 0; i < allRecords.length; i++) {
        const rec = allRecords[i];
        if (!rec || rec.status !== 'active') continue;
        if (
            normIdServer(rec.activationCode) === qNorm ||
            normIdServer(rec.number) === qNorm ||
            normIdServer(rec.clientKey) === qNorm
        ) {
            return rec;
        }
    }
    return null;
}

function recordDailyAccountCode({ code, requesterKey, isAdminAuth, accountType, displayLabel }) {
    const now = Date.now();
    const dayKey = getTodayKeyServer(now);
    if (!Array.isArray(dailyCodesLedger[dayKey])) {
        dailyCodesLedger[dayKey] = [];
    }
    const cleanCode = toWesternDigitsServer(code || '').trim();
    const resolvedType = accountType || (isSpecialPrivateRangeCode(cleanCode) ? 'private-special' : '88-standard');
    const entry = {
        code: cleanCode,
        displayCode: formatCodeDisplayServer(cleanCode),
        accountType: resolvedType,
        displayLabel: displayLabel || formatCodeDisplayServer(cleanCode),
        requester: normIdServer(requesterKey || 'system'),
        role: isAdminAuth ? 'admin' : 'standard',
        createdAt: new Date(now).toISOString(),
        ts: now
    };
    dailyCodesLedger[dayKey].unshift(entry);
    if (dailyCodesLedger[dayKey].length > 500) {
        dailyCodesLedger[dayKey].length = 500;
    }

    const cutoffMs = now - (30 * 24 * 60 * 60 * 1000);
    Object.keys(dailyCodesLedger).forEach(k => {
        const list = dailyCodesLedger[k];
        if (!Array.isArray(list) || !list.length) {
            delete dailyCodesLedger[k];
            return;
        }
        const latestTs = Number(list[0].ts || 0);
        if (latestTs && latestTs < cutoffMs) {
            delete dailyCodesLedger[k];
        }
    });
    return entry;
}

function getDailyCodesSummary(dayKey) {
    const targetDay = dayKey || getTodayKeyServer(Date.now());
    const list = Array.isArray(dailyCodesLedger[targetDay]) ? dailyCodesLedger[targetDay] : [];
    const privateCount = list.filter(item => item && item.accountType === 'private-special').length;
    const standard88Count = list.filter(item => item && item.accountType !== 'private-special').length;
    return {
        dayKey: targetDay,
        totalToday: list.length,
        standard88Today: standard88Count,
        privateSpecialToday: privateCount,
        sharedPrivateCode: RANGE_1_100_SHARED_CODE,
        privateRange: `${SPECIAL_PRIVATE_START}-${SPECIAL_PRIVATE_END}`,
        codes: list.slice(0, 50)
    };
}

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

    const dailyRecord = recordDailyAccountCode({
        code: candidate,
        requesterKey,
        isAdminAuth,
        accountType: '88-standard',
        displayLabel: candidate
    });

    codeAuditLog.unshift({
        at: new Date().toISOString(),
        dayKey: dailyRecord.dayKey,
        requester: normIdServer(requesterKey || 'system'),
        code: candidate,
        role: isAdminAuth ? 'admin' : 'standard',
        mode: 'prefix-88-8digits-non-sequential'
    });
    if (codeAuditLog.length > 500) codeAuditLog.length = 500;
    scheduleServerStateSave();
    return candidate;
}

function assignSilentSpecialBinding({ targetNumber, specialCode, ownerAcct, deviceHint, adminPin }) {
    const cleanNum = toWesternDigitsServer(targetNumber || '').trim();
    const rawCode = toWesternDigitsServer(specialCode || '').trim();
    const isRange1To100 = isSpecialPrivateRangeCode(cleanNum);

    const effectiveCode = rawCode || (isRange1To100 ? RANGE_1_100_SHARED_CODE : '');
    if (!effectiveCode && !isRange1To100) {
        return { ok: false, message: 'أدخل الرقم والكود التعريفي للمتابعة.' };
    }

    const isAdminPinValid = verifyAdminSecretPin(adminPin);
    const lookupKey = normIdServer(cleanNum || ('code:' + effectiveCode));
    const bindingRecord = {
        targetNumber: cleanNum,
        specialCode: effectiveCode,
        range1To100: isRange1To100,
        displayAs: 'سند خاص',
        ownerAcct: normIdServer(ownerAcct || 'سند خاص'),
        adminVerified: isAdminPinValid,
        deviceHint: String(deviceHint || '').slice(0, 120),
        updatedAt: new Date().toISOString(),
        silentSync: true
    };
    silentSpecialBindings[lookupKey] = bindingRecord;
    if (isAdminPinValid) {
        adminAssignedCodes[lookupKey] = bindingRecord;
    }
    if (effectiveCode) {
        silentSpecialBindings[normIdServer('code:' + effectiveCode)] = bindingRecord;
        reservedCodesSet.add(normIdServer(effectiveCode));
        issuedCodesSet.add(normIdServer(effectiveCode));
    }
    if (cleanNum) {
        reservedCodesSet.add(normIdServer(cleanNum));
        issuedCodesSet.add(normIdServer(cleanNum));
    }
    recordDailyAccountCode({
        code: effectiveCode || cleanNum,
        requesterKey: ownerAcct || 'silent-special',
        isAdminAuth: isAdminPinValid,
        accountType: 'private-special',
        displayLabel: 'سند خاص'
    });
    scheduleServerStateSave();
    return {
        ok: true,
        displayLabel: 'سند خاص',
        dailySummary: getDailyCodesSummary(),
        message: 'تم الحفظ والربط بصمت.'
    };
}

// ============================================================================
// 4. قوالب واجهة المالك (/admin) وحصر شاشة العميل برقمه الواحد المفعّل فقط
// ============================================================================
function renderAdminDashboardHtml(authenticated) {
    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>لوحة المالك - سند AI (إدارة الأرقام والفئات)</title>
    <script src="https://cdn.tailwindcss.com"></script>
    <style>
        body { font-family: Tahoma, Arial, sans-serif; background: #0c1318; color: #e8f1f5; }
    </style>
</head>
<body class="min-h-screen p-4">
    <div class="max-w-4xl mx-auto space-y-4">
        <div class="bg-[#152129] border border-[#273d4b] rounded-2xl p-4 flex items-center justify-between gap-2 flex-wrap">
            <div>
                <h1 class="text-base font-bold text-[#7ad7be]">لوحة المالك — إدارة أرقام العملاء وفئات 88 / 888</h1>
                <p class="text-xs text-[#9eb3be] mt-0.5">تخصيص رقم واحد مفعّل لكل عميل، وحصر واجهة العميل برقمه الواحد فقط.</p>
            </div>
            <div class="flex items-center gap-2">
                <a href="/" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3 py-1.5 rounded-xl text-xs font-semibold">معاينة واجهة العميل (/)</a>
                ${authenticated ? `<button type="button" onclick="logoutAdmin()" class="bg-[#5c2c34] hover:bg-[#733640] text-white px-3 py-1.5 rounded-xl text-xs font-semibold">خروج</button>` : ''}
            </div>
        </div>

        ${
            !authenticated
                ? `<div class="bg-[#152129] border border-[#273d4b] rounded-2xl p-5 max-w-md mx-auto space-y-3 text-xs">
                    <h2 class="text-sm font-bold text-[#8fd8c7]">دخول المالك</h2>
                    <p class="text-[#9eb3be]">أدخل رمز إدارة المالك (الافتراضي: <span class="font-mono text-[#7ad7be]">SANAD-ADMIN-0088</span> أو المتغير <span class="font-mono">SANAD_ADMIN_PIN</span>).</p>
                    <input type="password" id="admin-pin-input" placeholder="رمز المالك السري" class="w-full bg-[#0e161c] border border-[#2c4352] rounded-xl px-3 py-2 text-white font-mono">
                    <button type="button" onclick="loginAdmin()" class="w-full bg-[#237a69] hover:bg-[#2a8f7b] text-white py-2 rounded-xl font-bold">دخول لوحة التحكم</button>
                    <div id="admin-auth-msg" class="text-[#e698a0]"></div>
                </div>
                <script>
                    function loginAdmin() {
                        var pin = (document.getElementById('admin-pin-input').value || '').trim();
                        fetch('/api/admin/login', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ pin: pin })
                        }).then(function(r) { return r.json(); }).then(function(d) {
                            if (d && d.ok) location.reload();
                            else document.getElementById('admin-auth-msg').textContent = (d && d.message) || 'رمز الدخول غير صحيح';
                        });
                    }
                </script>`
                : `<div class="bg-[#152129] border border-[#273d4b] rounded-2xl p-4 space-y-3 text-xs">
                    <h2 class="text-sm font-bold text-[#8fd8c7]">تخصيص وتفعيل رقم واحد حصري للعميل</h2>
                    <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                        <div>
                            <label class="block text-[#9eb3be] mb-1">معرّف العميل / الكود الخاص</label>
                            <input type="text" id="adm-client-key" placeholder="مثال: CLIENT-01" class="w-full bg-[#0e161c] border border-[#2c4352] rounded-xl px-3 py-2 text-white font-mono">
                        </div>
                        <div>
                            <label class="block text-[#9eb3be] mb-1">اسم العميل</label>
                            <input type="text" id="adm-holder-name" placeholder="مثال: عميل سند" class="w-full bg-[#0e161c] border border-[#2c4352] rounded-xl px-3 py-2 text-white">
                        </div>
                        <div>
                            <label class="block text-[#9eb3be] mb-1">الفئة والبادئة (88 / 888)</label>
                            <select id="adm-tier-key" class="w-full bg-[#0e161c] border border-[#2c4352] rounded-xl px-3 py-2 text-white">
                                <option value="GOLD-888">الذهبية الملكية (888 • ذهبي)</option>
                                <option value="GOLD-88">الذهبية التنفيذية (88 • ذهبي)</option>
                                <option value="SILVER-888">الفضية الراقية (888 • فضي)</option>
                                <option value="SILVER-88">الفضية العملية (88 • فضي)</option>
                                <option value="BRONZE-88">البرونزية الأساسية (88 • برونزي)</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-[#9eb3be] mb-1">الرقم المخصص (اختياري)</label>
                            <input type="text" id="adm-custom-num" placeholder="مثال: 88850001" class="w-full bg-[#0e161c] border border-[#2c4352] rounded-xl px-3 py-2 text-white font-mono">
                        </div>
                    </div>
                    <div class="flex items-center gap-2 flex-wrap">
                        <button type="button" onclick="issueExclusiveLine()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-4 py-2 rounded-xl font-bold">تفعيل وحصر العميل برقمه الواحد</button>
                        <button type="button" onclick="loadAdminLines()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3.5 py-2 rounded-xl font-semibold">تحديث الجدول</button>
                        <span id="adm-issue-status" class="text-[#7ad7be] font-semibold"></span>
                    </div>
                </div>

                <div class="bg-[#152129] border border-[#273d4b] rounded-2xl p-4 space-y-2.5 text-xs overflow-x-auto">
                    <h2 class="text-sm font-bold text-[#8fd8c7]">الأرقام المفعّلة للعملاء (رقم واحد لكل عميل)</h2>
                    <table class="w-full text-right border-collapse">
                        <thead>
                            <tr class="border-b border-[#253845] text-[#9eb3be]">
                                <th class="py-2 px-2">العميل / الكود</th>
                                <th class="py-2 px-2">الاسم</th>
                                <th class="py-2 px-2">الرقم المفعّل</th>
                                <th class="py-2 px-2">البادئة</th>
                                <th class="py-2 px-2">الفئة والشارة</th>
                                <th class="py-2 px-2">الحالة</th>
                            </tr>
                        </thead>
                        <tbody id="adm-lines-tbody"></tbody>
                    </table>
                </div>

                <script>
                    function escAdmin(s) {
                        return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
                    }
                    function logoutAdmin() {
                        fetch('/api/admin/logout', { method: 'POST' }).then(function() { location.reload(); });
                    }
                    function issueExclusiveLine() {
                        var payload = {
                            clientKey: (document.getElementById('adm-client-key').value || '').trim(),
                            holderName: (document.getElementById('adm-holder-name').value || '').trim(),
                            tierKey: document.getElementById('adm-tier-key').value,
                            customNumber: (document.getElementById('adm-custom-num').value || '').trim()
                        };
                        fetch('/api/admin/lines', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(payload)
                        }).then(function(r) { return r.json(); }).then(function(d) {
                            var st = document.getElementById('adm-issue-status');
                            if (d && d.ok && d.line) {
                                if (st) st.textContent = 'تم تفعيل الرقم ' + d.line.number + ' وحصر العميل به.';
                                loadAdminLines();
                            } else if (st) {
                                st.textContent = (d && d.message) || 'تعذر التخصيص';
                            }
                        });
                    }
                    function loadAdminLines() {
                        fetch('/api/admin/lines').then(function(r) { return r.json(); }).then(function(d) {
                            var tbody = document.getElementById('adm-lines-tbody');
                            if (!tbody) return;
                            var rows = (d && Array.isArray(d.lines)) ? d.lines : [];
                            if (!rows.length) {
                                tbody.innerHTML = '<tr><td colspan="6" class="py-3 px-2 text-[#9eb3be]">لا توجد أرقام مخصصة للعملاء بعد.</td></tr>';
                                return;
                            }
                            tbody.innerHTML = rows.map(function(item) {
                                return '<tr class="border-b border-[#1d2c36]">' +
                                    '<td class="py-2 px-2 font-mono text-[#8fd8c7]">' + escAdmin(item.clientKey || '-') + '</td>' +
                                    '<td class="py-2 px-2">' + escAdmin(item.holderName || '-') + '</td>' +
                                    '<td class="py-2 px-2 font-mono font-bold text-white">' + escAdmin(item.number || '-') + '</td>' +
                                    '<td class="py-2 px-2 font-mono">' + escAdmin(item.prefix || '-') + '</td>' +
                                    '<td class="py-2 px-2">' + escAdmin(item.tierLabel || '') + ' (' + escAdmin(item.badge || '') + ')</td>' +
                                    '<td class="py-2 px-2 text-[#7ad7be]">مفعّل حصرياً</td>' +
                                    '</tr>';
                            }).join('');
                        });
                    }
                    loadAdminLines();
                </script>`
        }
    </div>
</body>
</html>`;
}

// ============================================================================
// 5. خدمات التحديد الجغرافي والـ OTP والرسائل العامة والذكاء الاصطناعي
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
    recordDailyAccountCode({
        code: resolvedCode,
        requesterKey: phone || inviteToken,
        isAdminAuth: false,
        accountType: '88-invite',
        displayLabel: resolvedCode
    });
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
    return `بخصوص سؤالك («${q.slice(0, 120)}»): مساعد سند AI متاح للرد الفوري ومساعدتك في اللغة الإنجليزية والعربية والترجمة والنسخ الاحتياطية وإذاعة سند.`;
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

    if (typeof fetch === 'function') {
        try {
            const ctrl = new AbortController();
            const timer = setTimeout(() => ctrl.abort(), 3500);
            const pair = targetLang === 'en' ? 'ar|en' : 'en|ar';
            const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(src.slice(0, 480))}&langpair=${encodeURIComponent(pair)}`;
            const r = await fetch(url, { signal: ctrl.signal });
            clearTimeout(timer);
            if (r && r.ok) {
                const j = await r.json();
                const tr = j && j.responseData && j.responseData.translatedText;
                if (tr && !/MYMEMORY WARNING/i.test(tr)) return String(tr).trim();
            }
        } catch (e) {}
    }
    return targetLang === 'en' ? polishEnglishTextLocal(src) : src;
}

// ============================================================================
// 6. محرك المزامنة والحضور والحظر وتوجيه الرسائل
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
// 7. ملفات الـ PWA والواجهة الكاملة للعميل (v13.5.2 + حصر العميل برقمه الواحد)
// ============================================================================
const manifestPayload = JSON.stringify({
    name: `Sanad AI v${APP_VERSION} - ${SYSTEM_SCIENTIFIC_NAME}`,
    short_name: 'سند AI',
    description: `${SYSTEM_SCIENTIFIC_NAME} — تشغيل متواصل 24/7 عبر الشبكات العالمية`,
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
  if (url.pathname.startsWith('/api/') || url.pathname === '/healthz' || url.pathname === '/admin') return;
  if (req.headers.get('range') || /\.(mp3|m4a|mp4)$/i.test(url.pathname)) return;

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

function buildClientHtml(lockedLineObj) {
    const safeLockedLineJson = escapeForHtmlScript(JSON.stringify(lockedLineObj || null));
    return `<!DOCTYPE html>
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
    <meta property="og:title" content="سند AI - ${escapeHtmlServer(SYSTEM_SCIENTIFIC_NAME)}">
    <meta property="og:description" content="منظومة سند الذكية للاتصال الفوري والدردشة والمكالمات والبث المباشر.">
    <meta property="og:image" content="/icon-512.png">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="سند AI">
    <meta name="twitter:image" content="/icon-512.png">
    <title>سند AI v${APP_VERSION} - ${escapeHtmlServer(SYSTEM_SCIENTIFIC_NAME)}</title>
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
        var SANAD_EXCLUSIVE_CLIENT_LINE = ${safeLockedLineJson};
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
                wsOnline: 'منظومة سند نشطة 24/7 • شبكة عالمية',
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
                wsOnline: 'Sanad System Active 24/7 • Global Mesh',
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
            if (/[a-zA-Z\u0600-\u06FF+]/.test(raw)) return false;
            var compact = raw.replace(/\s+/g, '');
            var digits = compact.replace(/\D/g, '');
            if (!digits || digits.length !== compact.length) return false;
            var n = Number(digits);
            if (!Number.isSafeInteger(n)) return false;
            if (n >= 1 && n <= 100 && digits.length <= 3) return true;
            return n >= 88000001 && n <= 88000100;
        }

        function formatCodeForDisplay(val) {
            var clean = toWesternDigits(String(val || '')).trim();
            if (!clean) return '';
            if (isSpecialPrivateRangeClient(clean)) return 'سند خاص';
            return clean;
        }

        function formatIdentityBadge(val) {
            if (SANAD_EXCLUSIVE_CLIENT_LINE && SANAD_EXCLUSIVE_CLIENT_LINE.number) {
                var badgeTxt = SANAD_EXCLUSIVE_CLIENT_LINE.badge ? (' • ' + SANAD_EXCLUSIVE_CLIENT_LINE.badge) : '';
                return toWesternDigits(SANAD_EXCLUSIVE_CLIENT_LINE.number) + badgeTxt;
            }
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
                .split('\\').join('\\\\')
                .split("'").join("\\'")
                .split('\r').join(' ')
                .split('\n').join(' ');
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
            try { localStorage.setItem('sanad1352_lang', sanadUiLang); } catch (e) {}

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
            if (target === 'accounts' && typeof renderAccts === 'function') {
                renderAccts();
                if (typeof refreshDailyCodesPlan === 'function') refreshDailyCodesPlan();
            }
            if (target === 'contacts' && typeof renderPresence === 'function') { renderPresence(); renderBlockedList(); }
            if (target === 'groups' && typeof renderGroupsList === 'function') renderGroupsList();
            if (target === 'calls' && typeof onCallDialInput === 'function') onCallDialInput();
            if (target === 'ai') {
                if (typeof refreshUpdateStatusInAi === 'function') refreshUpdateStatusInAi();
                if (typeof renderBackupHistoryList === 'function') renderBackupHistoryList();
            }
        }
    </script>

    <audio id="remote-audio-el" autoplay playsinline class="hidden"></audio>
    <audio id="radio-audio-el" preload="auto" playsinline class="hidden"></audio>
    <video id="radio-mp4-el" preload="auto" playsinline class="hidden"></video>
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
                    <span id="ws-label" class="calm-sage-text font-semibold truncate">منظومة سند نشطة 24/7</span>
                    <button type="button" onclick="reconnectNow()" title="تحديث الربط" class="text-[#b6cad4] hover:text-white px-0.5 shrink-0">
                        <i class="fa-solid fa-rotate-right text-[10px]"></i>
                    </button>
                    <span class="text-[#455e6e] shrink-0">•</span>
                    <button type="button" onclick="openIdentityQrModal()" class="font-mono font-semibold text-[#8fd8c7] hover:underline truncate" id="active-acct-label">سند خاص • بلا مفتاح دولة</button>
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
                <h3 class="text-sm font-bold text-[#8fd8c7]"><i class="fa-solid fa-satellite-dish ml-1"></i> ${escapeHtmlServer(SYSTEM_SCIENTIFIC_NAME)}</h3>
                <button type="button" onclick="closeIdentityQrModal()" class="text-[#9eb3be] hover:text-white text-sm"><i class="fa-solid fa-xmark"></i></button>
            </div>
            <img src="/icon-512.png" alt="شعار سند AI" class="w-24 h-24 rounded-2xl mx-auto border border-[#52c7a8]/30 shadow-lg">
            <p class="text-[11px] text-[#c7d8e0] leading-relaxed text-center">منظومة برمجية موزّعة تعمل على مدار 24 ساعة في مختلف المناطق عبر الشبكات السحابية والذكاء الاصطناعي.</p>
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

            <div id="msgs-box" class="flex-1 overflow-y-auto p-3.5 space-y-3 custom-scrollbar"></div>

            <div id="onpage-file-inspector" class="hidden mx-2.5 mb-1 bg-[#15252e] border border-[#2e5e68] rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px] shrink-0">
                <div class="flex items-center gap-2 min-w-0">
                    <i id="insp-file-icon" class="fa-solid fa-file-pdf text-[#8fd8c7] shrink-0"></i>
                    <span id="insp-file-name" class="font-bold text-[#eef6f8] truncate">ملف</span>
                    <span id="insp-file-meta" class="text-[#8fd8c7] font-mono shrink-0"></span>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" id="insp-send-btn" onclick="sendInspectedFileNow()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-2.5 py-1 rounded-lg font-semibold">إرسال فوري</button>
                    <button type="button" onclick="clearInspectedFile()" class="text-[#9eb3be] hover:text-white px-1.5 py-1"><i class="fa-solid fa-xmark"></i></button>
                </div>
            </div>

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
                <input type="file" id="attach-file" accept=".pdf,.txt,.csv,.json,.md,.log,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.mp3,.m4a,.wav,.zip,application/pdf,text/*,image/*,audio/*" class="hidden" onchange="onFilePicked(event)">
                <button type="button" onclick="document.getElementById('attach-file').click()" title="إرسال ملف سريع داخل المحادثة (PDF / نصوص / صور / صوت)" class="text-[#b6cad4] hover:text-white p-2 rounded-xl hover:bg-[#1e2f3a] shrink-0"><i class="fa-solid fa-paperclip text-base"></i></button>
                <button type="button" id="mic-rec-btn" onclick="toggleVoiceRecording()" title="تسجيل صوتي" class="text-[#8fd8c7] hover:text-white bg-[#1b3a3a] hover:bg-[#224949] border border-[#2d5e5d] p-2 rounded-xl shrink-0 transition"><i class="fa-solid fa-microphone text-base"></i></button>
                <button type="button" onclick="shareSanadWithIconAndLink()" title="مشاركة الرابط والأيقونة فوراً" class="text-[#7ad7be] hover:text-white bg-[#1a3833] hover:bg-[#214741] border border-[#2c5c53] p-2 rounded-xl shrink-0 transition flex items-center gap-1">
                    <img src="/icon-192.png" alt="أيقونة" class="w-4 h-4 rounded-sm object-cover">
                    <i class="fa-solid fa-share-nodes text-xs"></i>
                </button>
                <button type="button" onclick="polishComposerEnglish()" title="تحسين صياغة الإنجليزية في النص المكتوب" class="text-[#7ad7be] hover:text-white bg-[#1a3833] hover:bg-[#214741] border border-[#2c5c53] px-2 py-2 rounded-xl text-[11px] font-mono font-bold shrink-0 transition">EN+</button>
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

        <!-- تبويب الحسابات وخطة أكواد اليوم -->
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

                <div id="daily-codes-plan-card" class="bg-[#121d24] border border-[#2c5c53] rounded-2xl p-3 space-y-2.5 text-xs">
                    <div class="flex items-center justify-between gap-2 flex-wrap">
                        <span class="font-bold text-[#7ad7be]"><i class="fa-solid fa-calendar-check ml-1"></i> خطة أكواد اليوم للحسابات</span>
                        <div class="flex items-center gap-1.5">
                            <span id="daily-codes-date-badge" class="text-[10px] font-mono bg-[#17242d] text-[#8fd8c7] border border-[#2d4352] px-2 py-0.5 rounded-full">اليوم</span>
                            <button type="button" onclick="refreshDailyCodesPlan(true)" class="text-[10px] bg-[#1e2f3a] hover:bg-[#263b49] text-[#c7d8e0] px-2 py-0.5 rounded-lg">تحديث الخطة</button>
                        </div>
                    </div>
                    <div class="grid grid-cols-3 gap-2 text-center">
                        <div class="bg-[#17242d] border border-[#253845] rounded-xl p-2">
                            <div class="text-[10px] text-[#9eb3be]">أكواد اليوم (88)</div>
                            <div id="daily-stat-88" class="font-mono font-bold text-[#8fd8c7] text-sm mt-0.5">0</div>
                        </div>
                        <div class="bg-[#17242d] border border-[#253845] rounded-xl p-2">
                            <div class="text-[10px] text-[#9eb3be]">سند خاص (1–100)</div>
                            <div id="daily-stat-private" class="font-mono font-bold text-[#7ad7be] text-sm mt-0.5">0</div>
                        </div>
                        <div class="bg-[#17242d] border border-[#253845] rounded-xl p-2">
                            <div class="text-[10px] text-[#9eb3be]">حصة 24 ساعة</div>
                            <div id="daily-stat-quota" class="font-mono font-bold text-[#e0bd78] text-sm mt-0.5">${MAX_CODES_PER_REQUESTER_24H}</div>
                        </div>
                    </div>
                    <div id="daily-codes-list" class="space-y-1.5 max-h-40 overflow-y-auto custom-scrollbar">
                        <div class="text-[11px] text-[#8fa6b3]">جاري تحميل خطة أكواد اليوم...</div>
                    </div>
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
                    <input type="text" id="silent-special-num-input" oninput="normalizeDigitsInInput(this)" placeholder="الرقم (مثال: 1 إلى 100)" class="bg-[#17242d] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                    <input type="text" id="silent-special-code-input" oninput="normalizeDigitsInInput(this)" placeholder="الكود التعريفي (اختياري لـ 1..100)" class="bg-[#17242d] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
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
                <p class="text-xs text-[#8fd8c7]">${escapeHtmlServer(SYSTEM_SCIENTIFIC_NAME)} • تشغيل 24/7</p>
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
                        <span class="text-sm font-bold text-[#8fd8c7] truncate">سند AI • تشغيل 24/7 عالمياً</span>
                        <span class="text-[10px] font-mono bg-[#121d24] text-[#8fd8c7] border border-[#2d5363] px-2 py-0.5 rounded-full shrink-0">v${APP_VERSION}</span>
                    </div>
                    <p class="text-xs text-[#c7d8e0]">${escapeHtmlServer(SYSTEM_SCIENTIFIC_NAME)}.</p>
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="mt-1 bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5">
                        <img src="/icon-192.png" alt="أيقونة" class="w-3.5 h-3.5 rounded-sm object-cover">
                        <span>مشاركة الرابط مع الأيقونة</span>
                    </button>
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
                <h3 class="text-sm font-bold text-[#8fd8c7]"><i class="fa-solid fa-brain ml-1"></i> مساعد سند AI (عربي / English)</h3>
                <div id="ai-log" class="bg-[#121d24] border border-[#253845] rounded-xl p-3 h-40 overflow-y-auto space-y-2 custom-scrollbar">
                    <div class="text-[#9eb3be]">مرحباً بك في مساعد سند AI (v${APP_VERSION}). اسألني بالعربية أو الإنجليزية وسأرد عليك فوراً.</div>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <input type="text" id="ai-q" onkeydown="if(event.key==='Enter')askSanadAI('chat')" placeholder="اسأل أو اكتب نصاً إنجليزياً لتحسينه..." class="flex-1 min-w-[180px] bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                    <button type="button" onclick="askSanadAI('chat')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3.5 py-2 rounded-xl text-xs font-semibold">إرسال</button>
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
        var CLIENT_APP_VERSION = '${APP_VERSION}';
        var SYSTEM_SCIENTIFIC_NAME = '${SYSTEM_SCIENTIFIC_NAME}';
        var SANAD_LOCAL_RADIO_URL = '${safeLocalRadioUrl}';
        var SANAD_SERVER_EXTRA_TRACKS = ${safeExtraTracksJson};
        var RANGE_1_100_SHARED_CODE = '${safeRange1To100Code}';
        var OTP_TTL_SECONDS_UI = ${otpTtlSeconds};
        var MAX_QUOTA_PER_24H_UI = ${MAX_CODES_PER_REQUESTER_24H};
        var AUTO_WELCOME_SUBSCRIPTION_MSG = '${AUTO_WELCOME_SUBSCRIPTION_MSG}';
        var SANAD_EXCLUSIVE_CLIENT_LINE = ${safeLockedLineJson};
        var sanadUiLang = 'ar';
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
        var currentDailyCodesPlan = null;

        var REAL_ADHAN_AUDIO_SRC = '/sanad-adhan.mp3';
        var REAL_QURAN_STREAM_SRC = 'https://stream.radiojar.com/0tpy1h0kxtzuv';
        var realPrayerData = null;
        var realLastSlotTriggered = '';

        var SANAD_FAST_FALLBACK_STREAMS = [
            { title: 'القرآن الكريم - مكة المكرمة (بث مباشر)', url: 'https://stream.radiojar.com/0tpy1h0kxtzuv' },
            { title: 'مونت كارلو الدولية - الأخبار المباشرة', url: 'https://montecarlodoualiya128k.ice.infomaniak.ch/mc-doualiya.mp3' },
            { title: 'بي بي سي عربي - البث الإخباري', url: 'https://stream.live.vc.bbcmedia.co.uk/bbc_arabic_radio' }
        ];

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

        function triggerSeamlessFileDelivery(blob, fileName) {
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

        function formatBytesFast(bytes) {
            var b = Number(bytes) || 0;
            if (b < 1024) return toWesternDigits(b) + ' B';
            if (b < 1024 * 1024) return toWesternDigits((b / 1024).toFixed(1)) + ' KB';
            return toWesternDigits((b / (1024 * 1024)).toFixed(2)) + ' MB';
        }

        function buildSanadSharePayload() {
            var codeRef = (SANAD_EXCLUSIVE_CLIENT_LINE && SANAD_EXCLUSIVE_CLIENT_LINE.number)
                ? toWesternDigits(SANAD_EXCLUSIVE_CLIENT_LINE.number)
                : formatCodeForDisplay(currentPeer || activeAcct || '88888888');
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

        function renderDailyCodesPlan(planData) {
            if (planData && typeof planData === 'object') {
                currentDailyCodesPlan = planData;
            }
            var plan = currentDailyCodesPlan || {
                dayKey: '',
                standard88Today: 0,
                privateSpecialToday: 0,
                maxQuota: MAX_QUOTA_PER_24H_UI,
                codes: []
            };
            var dateBadge = document.getElementById('daily-codes-date-badge');
            var s88 = document.getElementById('daily-stat-88');
            var sPriv = document.getElementById('daily-stat-private');
            var sQuota = document.getElementById('daily-stat-quota');
            var listBox = document.getElementById('daily-codes-list');

            if (dateBadge && plan.dayKey) dateBadge.textContent = 'خطة ' + toWesternDigits(plan.dayKey);
            if (s88) s88.textContent = toWesternDigits(plan.standard88Today || 0);
            if (sPriv) sPriv.textContent = toWesternDigits(plan.privateSpecialToday || 0);
            if (sQuota) {
                var rem = typeof plan.remaining === 'number' ? plan.remaining : (plan.maxQuota || MAX_QUOTA_PER_24H_UI);
                sQuota.textContent = toWesternDigits(rem) + '/' + toWesternDigits(plan.maxQuota || MAX_QUOTA_PER_24H_UI);
            }
            if (!listBox) return;

            var codesArr = Array.isArray(plan.codes) ? plan.codes : [];
            if (!codesArr.length) {
                listBox.innerHTML = '<div class="text-[11px] text-[#8fa6b3]">لم يتم توليد أكواد حسابات اليوم بعد. اضغط «+ توليد كود 88» للبدء.</div>';
                return;
            }

            listBox.innerHTML = codesArr.slice(0, 12).map(function(item) {
                var isPriv = item.accountType === 'private-special' || isSpecialPrivateRangeClient(item.code);
                var shown = isPriv ? 'سند خاص' : formatCodeForDisplay(item.code);
                var timeStr = formatTimeShort(item.createdAt);
                return '<div class="flex items-center justify-between bg-[#17242d] border border-[#253845] rounded-xl px-2.5 py-1.5 text-[11px] gap-2">' +
                    '<div class="flex items-center gap-2 min-w-0">' +
                    '<span class="font-mono font-bold ' + (isPriv ? 'text-[#7ad7be]' : 'text-[#8fd8c7]') + '">' + escapeHtml(shown) + '</span>' +
                    '<span class="text-[10px] text-[#9eb3be] font-mono">' + escapeHtml(timeStr) + '</span>' +
                    '</div>' +
                    '<div class="flex items-center gap-1 shrink-0">' +
                    '<button type="button" onclick="choosePeer(\'' + escapeJsSingle(item.code) + '\')" class="bg-[#1d5b69] text-white px-2 py-0.5 rounded-lg text-[10px] font-semibold">دردشة</button>' +
                    (!isPriv ? ('<button type="button" onclick="copyStringToClipboard(\'' + escapeJsSingle(shown) + '\', \'تم نسخ كود اليوم\')" class="bg-[#1e2f3a] text-[#8fd8c7] px-2 py-0.5 rounded-lg text-[10px] font-semibold">نسخ</button>') : '') +
                    '</div></div>';
            }).join('');
        }

        function refreshDailyCodesPlan(showToast) {
            var reqKey = encodeURIComponent('acct-' + (activeAcct || 'default'));
            fetch('/api/codes/daily-plan?requesterId=' + reqKey, { cache: 'no-store' })
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    if (data && data.ok && data.plan) {
                        renderDailyCodesPlan(data.plan);
                        if (showToast) copyStringToClipboard('', 'تم تحديث خطة أكواد اليوم');
                    }
                })
                .catch(function() {});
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

            fetch(url)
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
                            '<div>الفجر: <b class="text-[#8fd8c7]">' + toWesternDigits(realPrayerData.Fajr) + '</b></div>' +
                            '<div>' + dhuhrName + ': <b class="text-[#8fd8c7]">' + toWesternDigits(realPrayerData.Dhuhr) + '</b></div>' +
                            '<div>العصر: <b class="text-[#8fd8c7]">' + toWesternDigits(realPrayerData.Asr) + '</b></div>' +
                            '<div>المغرب' + (realPrayerData.isRamadan ? ' (إفطار رمضان)' : '') + ': <b class="text-[#8fd8c7]">' + toWesternDigits(realPrayerData.Maghrib) + '</b></div>' +
                            '<div>العشاء: <b class="text-[#8fd8c7]">' + toWesternDigits(realPrayerData.Isha) + '</b></div>' +
                            '<div>التهجد: <b class="text-[#7ad7be]">' + toWesternDigits(realPrayerData.Lastthird) + '</b></div>';
                    }
                    checkRealAutoSchedule();
                })
                .catch(function() {
                    if (box) box.innerHTML = '<div class="col-span-2 text-[#e0bd78]">تعذر جلب المواقيت الآن؛ سيعاد المحاولة تلقائياً.</div>';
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

        function clearInspectedFile() {
            inspectedFilePayload = null;
            var box = document.getElementById('onpage-file-inspector');
            var inp = document.getElementById('attach-file');
            if (box) box.classList.add('hidden');
            if (inp) inp.value = '';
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
                fetch('/api/files/upload', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        fileName: file.name,
                        mimeType: file.type || 'application/octet-stream',
                        base64Data: base64Payload
                    })
                })
                .then(function(r) { return r.json(); })
                .then(function(upRes) {
                    if (!upRes || !upRes.ok || !upRes.url) {
                        clearInspectedFile();
                        return copyStringToClipboard('', (upRes && upRes.message) || 'تعذر رفع الملف إلى السيرفر');
                    }
                    var isImg = /^image\//i.test(upRes.mimeType || file.type || '');
                    var isAud = /^audio\//i.test(upRes.mimeType || file.type || '');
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
                text: p.textPreview || (p.kind === 'image' ? '' : p.fileName),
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
            var isRange1To100 = isSpecialPrivateRangeClient(numVal);
            var effectiveCode = rawCodeVal || (isRange1To100 ? RANGE_1_100_SHARED_CODE : '');

            if (!effectiveCode && !numVal) {
                return copyStringToClipboard('', 'أدخل الرقم والكود التعريفي');
            }

            var deviceHint = navigator.userAgent || '';
            fetch('/api/codes/assign-special', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    targetNumber: numVal,
                    specialCode: effectiveCode,
                    ownerAcct: activeAcct,
                    deviceHint: deviceHint
                })
            })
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
                if (data.dailySummary) renderDailyCodesPlan(data.dailySummary);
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

            fetch('/api/invites/dispatch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    phone: phoneVal,
                    channel: 'auto',
                    inviteCode: autoCode,
                    joinUrl: joinUrl,
                    deviceFingerprint: navigator.userAgent || ''
                })
            })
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
                refreshDailyCodesPlan(false);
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
                fetch(weatherUrl).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; }),
                fetch(marineUrl).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; })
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
            });
        }

        function setReplyTarget(msgId) {
            var list = getThreadMap()[normalizeStr(currentPeer)] || [];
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
            var list = getThreadMap()[normalizeStr(currentPeer)] || [];
            var m = list.find(function(item) { return item && item.id === msgId && item.text; });
            if (!m || !m.text) return;
            var isArabic = /[\u0600-\u06FF]/.test(m.text);
            var targetLang = isArabic ? 'en' : 'ar';
            translationsByMsgId[msgId] = targetLang === 'en' ? 'Translating to English...' : 'جاري الترجمة إلى العربية...';
            renderMsgs();

            fetch('/api/ai/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: m.text, targetLang: targetLang })
            })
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
            if (!inp || !inp.value.trim()) return copyStringToClipboard('', 'اكتب نصاً إنجليزياً لتحسين صياغته');
            var rawText = inp.value.trim();
            copyStringToClipboard('', 'Improving English phrasing...');
            fetch('/api/ai/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: rawText, mode: 'polish_en' })
            })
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

            var isMp4 = /\.mp4(\?.*)?$/i.test(tr.url);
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
            var list = getThreadMap()[normalizeStr(currentPeer)] || [];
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
                triggerSeamlessFileDelivery(blob, fileName);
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
            fetch('/healthz?t=' + Date.now(), { cache: 'no-store' })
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
                triggerSeamlessFileDelivery(blob, fileName);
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
                triggerSeamlessFileDelivery(blob, 'sanad-contacts.vcf');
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
            fetch('/api/codes/generate-88', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requesterId: reqKey })
            })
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
                if (data.dailySummary) renderDailyCodesPlan(data.dailySummary);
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
            if (SANAD_EXCLUSIVE_CLIENT_LINE && SANAD_EXCLUSIVE_CLIENT_LINE.number) {
                return copyStringToClipboard('', 'حسابك محصور برقمه الواحد المفعّل فقط');
            }
            var clean = cleanIdValue(id);
            if (!clean) return;
            activeAcct = clean;
            if (myAccts.indexOf(clean) === -1) myAccts.unshift(clean);
            persistState();
            renderAccts();
            renderActiveHeaderAcct();
            renderMsgs();
            refreshDailyCodesPlan(false);
            syncPresenceNow();
        }

        function deleteSavedAccount(acctId) {
            if (SANAD_EXCLUSIVE_CLIENT_LINE && SANAD_EXCLUSIVE_CLIENT_LINE.number) {
                return copyStringToClipboard('', 'حسابك محصور برقمه الواحد المفعّل فقط');
            }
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
            fetch('/api/auth/request-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: fullPhone, channel: channel })
            }).then(function(r) { return r.json(); }).then(function(data) {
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

            fetch('/api/auth/verify-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: fullPhone, code: code })
            }).then(function(r) { return r.json(); }).then(function(data) {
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
                if (SANAD_EXCLUSIVE_CLIENT_LINE && SANAD_EXCLUSIVE_CLIENT_LINE.number) {
                    var singleNum = cleanIdValue(SANAD_EXCLUSIVE_CLIENT_LINE.number);
                    activeAcct = singleNum;
                    myAccts = [singleNum];
                    if (!currentPeer) currentPeer = singleNum;
                    return;
                }

                var savedLang = localStorage.getItem('sanad1352_lang') || localStorage.getItem('sanad1326_lang') || localStorage.getItem('sanad1325_lang') || localStorage.getItem('sanad1320_lang');
                if (savedLang === 'en') {
                    sanadUiLang = 'en';
                    var dict = SANAD_I18N.en;
                    document.documentElement.setAttribute('lang', 'en');
                    document.documentElement.setAttribute('dir', 'ltr');
                    Object.keys(dict.tabs).forEach(function(k) { SANAD_TAB_LABELS[k] = dict.tabs[k]; });
                    var langBtn = document.getElementById('lang-toggle-btn');
                    if (langBtn) langBtn.textContent = 'عربي';
                }

                var rawVault = localStorage.getItem('sanad_persistent_vault_v1') || localStorage.getItem('sanad_persistent_vault_mirror');
                var vault = rawVault ? JSON.parse(rawVault) : null;

                var pickKey = function(suffix) {
                    var prefixes = ['sanad1352_', 'sanad1326_', 'sanad1325_', 'sanad1324_', 'sanad1323_', 'sanad1322_', 'sanad1321_', 'sanad1320_', 'sanad1311_', 'sanad1310_', 'sanad1300_'];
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
                localStorage.setItem('sanad1352_active', activeAcct);
                localStorage.setItem('sanad1352_accts', JSON.stringify(myAccts));
                localStorage.setItem('sanad1352_verified', JSON.stringify(verifiedPhonesMap));
                localStorage.setItem('sanad1352_contacts', JSON.stringify(contacts));
                localStorage.setItem('sanad1352_blocked', JSON.stringify(blockedArr));
                localStorage.setItem('sanad1352_threads', JSON.stringify(acctThreads));
                localStorage.setItem('sanad1352_groups', JSON.stringify(sanadGroups));
                localStorage.setItem('sanad1352_backups', JSON.stringify(backupRecordsHistory));
                localStorage.setItem('sanad1352_cursor', String(lastSyncCursor));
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
            var displayList = (SANAD_EXCLUSIVE_CLIENT_LINE && SANAD_EXCLUSIVE_CLIENT_LINE.number)
                ? [cleanIdValue(SANAD_EXCLUSIVE_CLIENT_LINE.number)]
                : myAccts;
            var badge = document.getElementById('accounts-count-badge');
            if (badge) badge.textContent = toWesternDigits(displayList.length) + (displayList.length === 1 ? ' حساب' : ' حسابات');
            var box = document.getElementById('accounts-list');
            if (!box) return;
            box.innerHTML = displayList.map(function(acc) {
                var isCur = normalizeStr(acc) === normalizeStr(activeAcct);
                var isVerified = Boolean(verifiedPhonesMap[normalizeStr(acc)]) || Boolean(SANAD_EXCLUSIVE_CLIENT_LINE && SANAD_EXCLUSIVE_CLIENT_LINE.number);
                var shownId = formatIdentityBadge(acc);
                var canManageMulti = !(SANAD_EXCLUSIVE_CLIENT_LINE && SANAD_EXCLUSIVE_CLIENT_LINE.number);
                return '<div class="flex items-center justify-between bg-[#121d24] border ' + (isCur ? 'border-[#4fa69b]' : 'border-[#253845]') + ' p-2.5 rounded-xl text-xs gap-2">' +
                    '<span class="font-mono font-semibold text-white truncate">' + escapeHtml(shownId) +
                    (isVerified ? ' <span class="text-[10px] text-[#7ad7be]">✓ مفعّل</span>' : '') +
                    (isCur ? ' <span class="text-[10px] text-[#8fd8c7]">(نشط)</span>' : '') + '</span>' +
                    '<div class="flex gap-1.5 shrink-0">' +
                    '<button type="button" onclick="saveContactToDeviceVcf(\'' + escapeJsSingle(acc) + '\', \'سند ' + escapeJsSingle(formatCodeForDisplay(acc)) + '\', true)" class="bg-[#1a3833] text-[#8fd8c7] px-2 py-1 rounded-lg text-[11px] font-semibold">لجوالي</button>' +
                    (canManageMulti && !isCur ? '<button type="button" onclick="switchActiveAccount(\'' + escapeJsSingle(acc) + '\')" class="bg-[#1d5b69] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">تفعيل</button>' : '') +
                    (canManageMulti && myAccts.length > 1 ? '<button type="button" onclick="deleteSavedAccount(\'' + escapeJsSingle(acc) + '\')" class="bg-[#4a2128] text-[#e698a0] px-2 py-1 rounded-lg text-[11px]">حذف</button>' : '') +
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
                    '<button type="button" onclick="openGroupChat(\'' + escapeJsSingle(g.id) + '\')" class="bg-[#1d5b69] text-white px-3 py-1 rounded-lg font-semibold">فتح المجموعة</button>' +
                    '</div>';
            }).join('');
        }

        function createSanadGroup() {
            var nEl = document.getElementById('g-name');
            var mEl = document.getElementById('g-members');
            var name = nEl && nEl.value.trim() ? nEl.value.trim() : '';
            if (!name) return;
            var extra = mEl && mEl.value.trim() ? mEl.value.split(',').map(cleanIdValue).filter(Boolean) : [];
            var members = Array.from(new Set([activeAcct].concat(extra)));
            var grp = { id: 'grp-' + Date.now(), name: name, members: members };
            sanadGroups.push(grp);
            if (nEl) nEl.value = '';
            if (mEl) mEl.value = '';
            persistState();
            renderGroupsList();
            renderQuickChips();
            openGroupChat(grp.id);
        }

        function openGroupChat(grpId) {
            currentPeer = grpId;
            setPane('chats');
            markThreadRead(grpId);
            renderPeerHeader();
            renderMsgs();
            renderQuickChips();
            persistState();
        }

        function getThreadMap() {
            if (!acctThreads[activeAcct]) acctThreads[activeAcct] = {};
            return acctThreads[activeAcct];
        }

        function ensureThreadEntry(ownerAcct, peerId) {
            var owner = cleanIdValue(ownerAcct || activeAcct);
            var pKey = normalizeStr(peerId);
            if (!acctThreads[owner]) acctThreads[owner] = {};
            if (!Array.isArray(acctThreads[owner][pKey])) acctThreads[owner][pKey] = [];
            return acctThreads[owner][pKey];
        }

        function markThreadRead(peerId) {
            var pKey = normalizeStr(peerId);
            if (!pKey) return;
            delete unreadByThread[pKey];
            updateUnreadBadges();
        }
        function markCurrentThreadRead() { if (currentPeer) markThreadRead(currentPeer); }

        function updateUnreadBadges() {
            var total = 0;
            Object.keys(unreadByThread).forEach(function(k) { total += Number(unreadByThread[k] || 0); });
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

        function renderQuickChips() {
            var box = document.getElementById('quick-chips');
            if (!box) return;
            var html = '';
            sanadGroups.forEach(function(g) {
                var isAct = normalizeStr(currentPeer) === normalizeStr(g.id);
                html += '<button type="button" onclick="openGroupChat(\'' + escapeJsSingle(g.id) + '\')" class="px-2.5 py-1 rounded-full text-xs whitespace-nowrap shrink-0 ' +
                    (isAct ? 'bg-[#1d5b69] text-white font-semibold' : 'bg-[#1e2f3a] text-[#c7d8e0] border border-[#2d4352]') +
                    '">👥 ' + escapeHtml(g.name) + '</button>';
            });
            contacts.forEach(function(c) {
                var isAct = normalizeStr(currentPeer) === normalizeStr(c.id);
                var label = isSpecialPrivateRangeClient(c.id) ? 'سند خاص' : c.name;
                html += '<button type="button" onclick="choosePeer(\'' + escapeJsSingle(c.id) + '\')" class="px-2.5 py-1 rounded-full text-xs whitespace-nowrap shrink-0 ' +
                    (isAct ? 'bg-[#1d5b69] text-white font-semibold' : 'bg-[#1e2f3a] text-[#c7d8e0] border border-[#2d4352]') +
                    '">' + escapeHtml(label) + '</button>';
            });
            box.innerHTML = html;
        }

        function resolvePeerQuery(rawInput) {
            var raw = cleanIdValue(rawInput);
            if (!raw) return '';
            if (isSpecialPrivateRangeClient(raw)) return 'سند خاص';
            var q = normalizeStr(raw);
            var byName = contacts.find(function(c) { return normalizeStr(c.name) === q; });
            if (byName) return byName.id;
            var byId = contacts.find(function(c) { return normalizeStr(c.id) === q; });
            if (byId) return byId.id;
            var byPartialName = contacts.find(function(c) { return normalizeStr(c.name).indexOf(q) !== -1; });
            if (byPartialName) return byPartialName.id;
            var dKey = digitsOnlyKey(raw);
            if (dKey.length >= 6) {
                var byDigits = contacts.find(function(c) {
                    var cd = digitsOnlyKey(c.id);
                    return cd && (cd === dKey || cd.endsWith(dKey) || dKey.endsWith(cd));
                });
                if (byDigits) return byDigits.id;
            }
            return raw;
        }

        function onTopPeerSearchInput() {
            var inp = document.getElementById('peer-input');
            var q = inp ? inp.value.trim() : '';
            if (!q) {
                renderMsgs('');
                return;
            }
            var ql = normalizeStr(q);
            var matchedContact = contacts.find(function(c) {
                return normalizeStr(c.name).indexOf(ql) !== -1 || normalizeStr(c.id).indexOf(ql) !== -1;
            });
            if (matchedContact && normalizeStr(currentPeer) !== normalizeStr(matchedContact.id)) {
                currentPeer = matchedContact.id;
                renderPeerHeader();
                renderQuickChips();
            }
            renderMsgs(q);
        }

        function openPeerByInput() {
            var inp = document.getElementById('peer-input');
            var raw = inp ? cleanIdValue(inp.value) : '';
            if (!raw) return;
            var targetId = resolvePeerQuery(raw);
            choosePeer(targetId);
            if (inp) inp.value = '';
        }

        function choosePeer(id) {
            var clean = cleanIdValue(id);
            if (!clean) return;
            currentPeer = clean;
            var isPriv = isSpecialPrivateRangeClient(clean);
            var titleName = isPriv ? 'سند خاص' : resolveContactName(clean);
            if (!contacts.some(function(c) { return normalizeStr(c.id) === normalizeStr(clean); })) {
                contacts.unshift({ name: titleName || formatCodeForDisplay(clean), id: clean });
            }
            setPane('chats');
            markThreadRead(clean);
            renderPeerHeader();
            renderMsgs();
            renderQuickChips();
            renderPresence();
            persistState();
            syncPresenceNow();
        }

        function renderPeerHeader() {
            var dot = document.getElementById('peer-dot');
            var title = document.getElementById('peer-title');
            var status = document.getElementById('peer-status');
            var blkBtn = document.getElementById('chat-block-btn');
            if (!currentPeer) {
                if (title) title.textContent = 'اختر أو أدخل كوداً أو رقماً';
                if (status) { status.textContent = 'جاهز'; status.className = 'text-[11px] font-semibold calm-sage-text shrink-0'; }
                if (dot) dot.className = 'w-2.5 h-2.5 rounded-full calm-sage-dot shrink-0';
                if (blkBtn) blkBtn.textContent = 'حظر';
                return;
            }
            var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
            if (grp) {
                if (title) title.textContent = '👥 ' + grp.name;
                if (status) { status.textContent = toWesternDigits(grp.members.length) + ' أعضاء'; status.className = 'text-[11px] font-semibold calm-sage-text shrink-0'; }
                if (dot) dot.className = 'w-2.5 h-2.5 rounded-full calm-sage-dot shrink-0';
                if (blkBtn) blkBtn.textContent = 'حظر';
                return;
            }
            var blocked = isPeerBlocked(currentPeer);
            var online = !blocked && isPeerOnline(currentPeer);
            var displayTitle = isSpecialPrivateRangeClient(currentPeer) ? 'سند خاص' : resolveContactName(currentPeer);
            if (title) title.textContent = displayTitle;
            if (blkBtn) blkBtn.textContent = blocked ? 'فك الحظر' : 'حظر';
            if (blocked) {
                if (dot) dot.className = 'w-2.5 h-2.5 rounded-full bg-[#d45d69] shrink-0';
                if (status) { status.textContent = 'محظور'; status.className = 'text-[11px] text-[#e698a0] font-semibold shrink-0'; }
            } else if (online) {
                if (dot) dot.className = 'w-2.5 h-2.5 rounded-full calm-sage-dot shrink-0';
                if (status) { status.textContent = 'جلسة نشطة'; status.className = 'text-[11px] calm-sage-text font-semibold shrink-0'; }
            } else {
                if (dot) dot.className = 'w-2.5 h-2.5 rounded-full bg-[#465b69] shrink-0';
                if (status) { status.textContent = 'خارج الاتصال'; status.className = 'text-[11px] text-[#8fa6b3] font-medium shrink-0'; }
            }
        }

        function renderMsgs(filterQuery) {
            var box = document.getElementById('msgs-box');
            if (!box) return;
            if (!currentPeer) {
                box.innerHTML = '<div class="text-center text-xs text-[#9eb3be] py-8">اكتب كوداً أو رقماً أو اسماً في الأعلى لبدء الدردشة أو الاتصال الفوري.</div>';
                return;
            }
            var rawList = getThreadMap()[normalizeStr(currentPeer)] || [];
            var qTrim = String(filterQuery || '').trim().toLowerCase();
            var list = qTrim
                ? rawList.filter(function(m) {
                    return m && !m.deleted && (
                        String(m.text || '').toLowerCase().indexOf(qTrim) !== -1 ||
                        String(m.fileName || '').toLowerCase().indexOf(qTrim) !== -1 ||
                        String(m.senderName || '').toLowerCase().indexOf(qTrim) !== -1
                    );
                })
                : rawList.filter(function(m) { return m && !m.deleted; });

            if (!list.length) {
                box.innerHTML = qTrim
                    ? '<div class="text-center text-xs text-[#9eb3be] py-8">لا توجد نتائج مطابقة للبحث.</div>'
                    : '<div class="text-center text-xs text-[#9eb3be] py-8">لا توجد رسائل بعد. ابدأ بكتابة رسالة أو إرسال ملف أو تسجيل صوتي.</div>';
                return;
            }

            box.innerHTML = list.map(function(m) {
                var isMe = m.from === 'me';
                var align = isMe ? 'items-end' : 'items-start';
                var bubble = isMe
                    ? 'bg-[#1d4c59] text-[#f0f7fa] border border-[#2d6978]'
                    : 'bg-[#1b2933] text-[#e6eff2] border border-[#2a3f4d]';

                var replyHtml = '';
                if (m.replyTo && (m.replyTo.snippet || m.replyTo.author)) {
                    replyHtml = '<div class="mb-1.5 px-2.5 py-1 rounded-lg bg-[#111b22]/75 border-r-2 border-[#52c7a8] text-[11px] text-[#c7d8e0]">' +
                        '<div class="font-bold text-[#8fd8c7]">' + escapeHtml(m.replyTo.author || 'رد') + '</div>' +
                        '<div class="truncate">' + escapeHtml(m.replyTo.snippet || '') + '</div>' +
                        '</div>';
                }

                var content = '';
                var srcUrl = m.mediaUrl || m.inlineDataUrl || '';
                var dlUrl = m.downloadUrl || (m.mediaUrl ? (m.mediaUrl + (m.mediaUrl.indexOf('?') === -1 ? '?download=1' : '&download=1')) : srcUrl);

                if (m.kind === 'image' && srcUrl) {
                    content += '<img src="' + escapeHtml(srcUrl) + '" alt="' + escapeHtml(m.fileName || 'صورة') + '" class="max-w-full rounded-xl mb-1.5 max-h-60 object-cover">';
                } else if (m.kind === 'audio' && srcUrl) {
                    content += '<audio controls preload="metadata" src="' + escapeHtml(srcUrl) + '" class="w-56 max-w-full mb-1.5"></audio>';
                } else if (m.kind === 'file') {
                    var szText = m.fileSize ? (' • ' + formatBytesFast(m.fileSize)) : '';
                    content += '<div class="bg-[#121d24] border border-[#2d4e5a] rounded-xl p-2.5 mb-1.5 space-y-1.5 min-w-[210px]">' +
                        '<div class="flex items-center justify-between gap-2">' +
                        '<div class="flex items-center gap-2 min-w-0">' +
                        '<i class="fa-solid fa-file-arrow-down text-[#8fd8c7] shrink-0"></i>' +
                        '<span class="font-bold text-xs text-white truncate">' + escapeHtml(m.fileName || 'ملف مرفق') + '</span>' +
                        '</div>' +
                        (srcUrl ? ('<a href="' + escapeHtml(dlUrl) + '" download="' + escapeHtml(m.fileName || 'file') + '" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-2.5 py-1 rounded-lg text-[10px] font-semibold shrink-0">تنزيل</a>') : '') +
                        '</div>' +
                        '<div class="text-[10px] text-[#9eb3be] font-mono">' + escapeHtml((m.mimeType || 'مستند') + szText) + '</div>' +
                        '</div>';
                }

                if (m.text && m.kind !== 'file') {
                    content += '<div class="sanad-msg-text whitespace-pre-wrap break-words">' + escapeHtml(m.text) + '</div>';
                } else if (m.text && m.kind === 'file' && !m.fileName) {
                    content += '<div class="sanad-msg-text whitespace-pre-wrap break-words">' + escapeHtml(m.text) + '</div>';
                }

                if (translationsByMsgId[m.id]) {
                    content += '<div class="mt-1.5 pt-1.5 border-t border-[#2d4e5a]/70 text-xs text-[#8fd8c7] whitespace-pre-wrap">' + escapeHtml(translationsByMsgId[m.id]) + '</div>';
                }

                var actionButtons =
                    '<div class="flex items-center gap-2 mt-1 pt-1 border-t border-[#253845]/60 text-[10px] text-[#9eb3be]">' +
                    '<button type="button" onclick="setReplyTarget(\'' + escapeJsSingle(m.id) + '\')" class="hover:text-[#8fd8c7]">رد</button>' +
                    (m.text ? ('<button type="button" onclick="translateChatMessage(\'' + escapeJsSingle(m.id) + '\')" class="hover:text-[#8fd8c7]">ترجمة</button>') : '') +
                    (m.text ? ('<button type="button" onclick="speakMessageText(\'' + escapeJsSingle(m.id) + '\')" class="hover:text-[#8fd8c7]">قراءة</button>') : '') +
                    (m.text ? ('<button type="button" onclick="copyStringToClipboard(\'' + escapeJsSingle(m.text) + '\', \'تم نسخ النص\')" class="hover:text-[#8fd8c7]">نسخ</button>') : '') +
                    '<button type="button" onclick="openDeleteMsgModal(\'' + escapeJsSingle(m.id) + '\')" class="hover:text-[#e698a0]">حذف</button>' +
                    '</div>';

                return '<div class="flex flex-col ' + align + ' max-w-[88%] ' + (isMe ? 'self-end ml-auto' : 'self-start mr-auto') + '">' +
                    '<div class="px-3 py-2 rounded-2xl ' + bubble + ' shadow">' +
                    replyHtml + content + actionButtons +
                    '</div>' +
                    '<div class="text-[10px] text-[#8fa6b3] px-1.5 mt-0.5 font-mono">' + escapeHtml(m.sentAt || '') + '</div>' +
                    '</div>';
            }).join('');
            box.scrollTop = box.scrollHeight;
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
                    eventId: 'msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: activeAcct,
                    senderName: activeAcct,
                    to: cleanIdValue(t),
                    groupId: grp ? grp.id : null,
                    msg: {
                        id: msgObj.id,
                        from: 'me',
                        senderName: msgObj.senderName,
                        kind: 'text',
                        text: txt,
                        replyTo: replySnapshot,
                        sentAt: msgObj.sentAt,
                        receipt: 'delivered'
                    }
                });
            });
        }

        function clearThreadMsgs() {
            if (!currentPeer) return;
            acctThreads[activeAcct][normalizeStr(currentPeer)] = [];
            persistState();
            renderMsgs();
        }

        function askSanadAI(mode) {
            var qEl = document.getElementById('ai-q');
            var logEl = document.getElementById('ai-log');
            var promptTxt = qEl ? qEl.value.trim() : '';
            if (!promptTxt) return;
            if (logEl) {
                logEl.innerHTML += '<div class="text-white font-semibold">أنت: ' + escapeHtml(promptTxt) + '</div>';
                logEl.scrollTop = logEl.scrollHeight;
            }
            if (qEl) qEl.value = '';
            fetch('/api/ai/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: promptTxt, mode: mode || 'chat' })
            }).then(function(r) { return r.json(); }).then(function(data) {
                var rep = (data && data.reply) ? data.reply : 'تم استلام طلبك.';
                if (logEl) {
                    logEl.innerHTML += '<div class="text-[#8fd8c7]">سند AI: ' + escapeHtml(rep) + '</div>';
                    logEl.scrollTop = logEl.scrollHeight;
                }
            }).catch(function() {});
        }

        function autoResizeComposer(el) {
            if (!el) return;
            el.style.height = 'auto';
            el.style.height = Math.min(el.scrollHeight, 112) + 'px';
        }

        function updateVoiceTimerUi() {
            var el = document.getElementById('voice-rec-timer');
            if (el) el.textContent = formatSecondsTimer(voiceRecSeconds);
        }

        function cleanupVoiceStream() {
            clearInterval(voiceRecInterval);
            voiceRecInterval = null;
            voiceRecSeconds = 0;
            updateVoiceTimerUi();
            var bar = document.getElementById('voice-rec-bar');
            var btn = document.getElementById('mic-rec-btn');
            if (bar) bar.classList.add('hidden');
            if (btn) btn.classList.remove('bg-[#8b3a44]', 'text-white');
            if (audioRecordStream) {
                try { audioRecordStream.getTracks().forEach(function(tr) { tr.stop(); }); } catch (e) {}
                audioRecordStream = null;
            }
            mediaRecorderInstance = null;
        }

        function toggleVoiceRecording() {
            if (mediaRecorderInstance && mediaRecorderInstance.state === 'recording') {
                finishVoiceRecordingAndSend();
                return;
            }
            if (!currentPeer) return copyStringToClipboard('', 'اختر أو أدخل كوداً أو رقماً في الأعلى أولاً');
            if (isPeerBlocked(currentPeer)) return copyStringToClipboard('', 'هذا الطرف محظور');
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                return copyStringToClipboard('', 'الميكروفون غير مدعوم في هذا المتصفح');
            }
            voiceRecordCancelled = false;
            audioRecordChunks = [];
            navigator.mediaDevices.getUserMedia({ audio: true }).then(function(stream) {
                audioRecordStream = stream;
                var mr = new MediaRecorder(stream);
                mediaRecorderInstance = mr;
                mr.ondataavailable = function(ev) { if (ev.data && ev.data.size > 0) audioRecordChunks.push(ev.data); };
                mr.onstop = function() {
                    var cancelled = voiceRecordCancelled;
                    var chunks = audioRecordChunks.slice();
                    cleanupVoiceStream();
                    if (cancelled || !chunks.length) return;
                    var blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
                    var reader = new FileReader();
                    reader.onload = function() {
                        sendRecordedVoicePayload(String(reader.result || ''), blob.type || 'audio/webm');
                    };
                    reader.readAsDataURL(blob);
                };
                mr.start();
                var bar = document.getElementById('voice-rec-bar');
                var btn = document.getElementById('mic-rec-btn');
                if (bar) bar.classList.remove('hidden');
                if (btn) btn.classList.add('bg-[#8b3a44]', 'text-white');
                voiceRecSeconds = 0;
                updateVoiceTimerUi();
                voiceRecInterval = setInterval(function() {
                    voiceRecSeconds += 1;
                    updateVoiceTimerUi();
                }, 1000);
            }).catch(function() {
                cleanupVoiceStream();
                copyStringToClipboard('', 'يرجى السماح بالوصول إلى الميكروفون');
            });
        }

        function cancelVoiceRecording() {
            voiceRecordCancelled = true;
            if (mediaRecorderInstance && mediaRecorderInstance.state === 'recording') {
                try { mediaRecorderInstance.stop(); } catch (e) { cleanupVoiceStream(); }
            } else {
                cleanupVoiceStream();
            }
        }

        function finishVoiceRecordingAndSend() {
            voiceRecordCancelled = false;
            if (mediaRecorderInstance && mediaRecorderInstance.state === 'recording') {
                try { mediaRecorderInstance.stop(); } catch (e) { cleanupVoiceStream(); }
            } else {
                cleanupVoiceStream();
            }
        }

        function sendRecordedVoicePayload(dataUrl, mimeType) {
            if (!dataUrl || !currentPeer) return;
            var msgObj = {
                id: 'v-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                from: 'me',
                senderName: activeAcct,
                kind: 'audio',
                text: '',
                mediaUrl: dataUrl,
                mimeType: mimeType || 'audio/webm',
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
                    eventId: 'vmsg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: activeAcct,
                    senderName: activeAcct,
                    to: cleanIdValue(t),
                    groupId: grp ? grp.id : null,
                    msg: Object.assign({}, msgObj, { receipt: 'delivered' })
                });
            });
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
            var val = inp ? cleanIdValue(inp.value) : '';
            if (!val) return;
            closeIdentityQrModal();
            choosePeer(val);
            if (inp) inp.value = '';
        }

        function updateCallTimerUi() {
            var el = document.getElementById('call-timer-el');
            if (el) el.textContent = formatSecondsTimer(callSeconds);
        }
        function startCallDurationCounter() {
            clearInterval(callDurationTimer);
            callSeconds = 0;
            updateCallTimerUi();
            callDurationTimer = setInterval(function() {
                callSeconds += 1;
                updateCallTimerUi();
            }, 1000);
        }
        function stopCallDurationCounter() {
            clearInterval(callDurationTimer);
            callDurationTimer = null;
        }

        function onCallDialInput() {
            var inp = document.getElementById('call-input');
            var prev = document.getElementById('call-resolved-preview');
            if (!inp || !prev) return;
            var q = cleanIdValue(inp.value);
            if (!q) { prev.textContent = ''; return; }
            var resolved = resolvePeerQuery(q);
            var nm = isSpecialPrivateRangeClient(resolved) ? 'سند خاص' : resolveContactName(resolved);
            var disp = isSpecialPrivateRangeClient(resolved) ? 'سند خاص' : formatCodeForDisplay(resolved);
            prev.textContent = (nm && nm !== disp) ? ('الهدف: ' + nm + ' (' + disp + ')') : ('الهدف: ' + disp);
        }

        function startDialedCall(mode) {
            var inp = document.getElementById('call-input');
            var raw = inp ? cleanIdValue(inp.value) : '';
            var target = raw ? resolvePeerQuery(raw) : currentPeer;
            if (!target) return copyStringToClipboard('', 'أدخل كوداً أو رقماً أو اختر جهة اتصال');
            launchCall(mode, target);
        }

        function launchCall(mode, explicitTarget) {
            var target = cleanIdValue(explicitTarget || currentPeer);
            if (!target) return copyStringToClipboard('', 'أدخل أو اختر طرف المكالمة أولاً');
            if (isPeerBlocked(target)) return copyStringToClipboard('', 'هذا الطرف محظور');
            activeCallPeerId = target;
            activeCallMode = mode || 'audio';
            micMuted = false;
            var micIcon = document.getElementById('mute-icon');
            if (micIcon) micIcon.className = 'fa-solid fa-microphone';
            var titleEl = document.getElementById('call-peer-title');
            if (titleEl) titleEl.textContent = isSpecialPrivateRangeClient(target) ? 'سند خاص' : resolveContactName(target);
            var stEl = document.getElementById('call-status-msg');
            if (stEl) stEl.textContent = 'جاري طلب الاتصال...';
            var accBtn = document.getElementById('accept-btn');
            if (accBtn) accBtn.classList.add('hidden');
            var modeLbl = document.getElementById('call-mode-label');
            if (modeLbl) modeLbl.textContent = activeCallMode === 'video' ? 'مكالمة فيديو مباشرة' : 'مكالمة صوتية مباشرة';
            var modal = document.getElementById('call-modal');
            if (modal) modal.classList.remove('hidden');
            startCallDurationCounter();
            initPeerConnection(true, null);
        }

        function initPeerConnection(isCaller, incomingOffer) {
            cleanupPeerConnectionOnly();
            pc = new RTCPeerConnection(ICE_SERVERS);
            pc.onicecandidate = function(ev) {
                if (ev.candidate && activeCallPeerId) {
                    sendPacketWithFallback({ type: 'call_ice', from: activeAcct, to: activeCallPeerId, candidate: ev.candidate });
                }
            };
            pc.ontrack = function(ev) {
                var stream = (ev.streams && ev.streams[0]) || null;
                if (!stream) return;
                if (activeCallMode === 'video') {
                    var rv = document.getElementById('remote-video-el');
                    var vc = document.getElementById('voice-call-card');
                    if (rv) { rv.srcObject = stream; rv.classList.remove('hidden'); }
                    if (vc) vc.classList.add('hidden');
                } else {
                    var ra = document.getElementById('remote-audio-el');
                    if (ra) { ra.srcObject = stream; ra.play().catch(function() {}); }
                }
                var stEl = document.getElementById('call-status-msg');
                if (stEl) stEl.textContent = 'متصل الآن';
            };
            var wantVideo = activeCallMode === 'video';
            navigator.mediaDevices.getUserMedia({ audio: true, video: wantVideo }).then(function(stream) {
                localStream = stream;
                stream.getTracks().forEach(function(tr) { pc.addTrack(tr, stream); });
                if (wantVideo) {
                    var lv = document.getElementById('local-video-el');
                    if (lv) { lv.srcObject = stream; lv.classList.remove('hidden'); }
                }
                if (isCaller) {
                    return pc.createOffer().then(function(offer) {
                        return pc.setLocalDescription(offer).then(function() {
                            sendPacketWithFallback({ type: 'call_offer', from: activeAcct, to: activeCallPeerId, mode: activeCallMode, offer: offer });
                        });
                    });
                } else if (incomingOffer) {
                    return pc.setRemoteDescription(new RTCSessionDescription(incomingOffer)).then(function() {
                        flushPendingIceCandidates();
                        return pc.createAnswer();
                    }).then(function(ans) {
                        return pc.setLocalDescription(ans).then(function() {
                            sendPacketWithFallback({ type: 'call_answer', from: activeAcct, to: activeCallPeerId, answer: ans });
                        });
                    });
                }
            }).catch(function() {
                var stEl = document.getElementById('call-status-msg');
                if (stEl) stEl.textContent = 'تعذر الوصول إلى الميكروفون أو الكاميرا';
            });
        }

        function flushPendingIceCandidates() {
            if (!pc || !pc.remoteDescription) return;
            while (pendingIceCandidates.length > 0) {
                var c = pendingIceCandidates.shift();
                pc.addIceCandidate(new RTCIceCandidate(c)).catch(function() {});
            }
        }
        function answerCall() {
            if (!pendingOfferData) return;
            var offerObj = pendingOfferData.offer;
            activeCallPeerId = pendingOfferData.from;
            activeCallMode = pendingOfferData.mode || 'audio';
            pendingOfferData = null;
            var accBtn = document.getElementById('accept-btn');
            if (accBtn) accBtn.classList.add('hidden');
            var stEl = document.getElementById('call-status-msg');
            if (stEl) stEl.textContent = 'جاري فتح القناة...';
            startCallDurationCounter();
            initPeerConnection(false, offerObj);
        }
        function toggleMuteTrack() {
            if (!localStream) return;
            micMuted = !micMuted;
            localStream.getAudioTracks().forEach(function(t) { t.enabled = !micMuted; });
            var icon = document.getElementById('mute-icon');
            if (icon) icon.className = micMuted ? 'fa-solid fa-microphone-slash text-[#e698a0]' : 'fa-solid fa-microphone';
        }
        function cleanupPeerConnectionOnly() {
            if (localStream) { try { localStream.getTracks().forEach(function(t) { t.stop(); }); } catch (e) {} localStream = null; }
            if (pc) { try { pc.close(); } catch (e) {} pc = null; }
            pendingIceCandidates = [];
        }
        function endActiveCall() {
            if (activeCallPeerId) sendPacketWithFallback({ type: 'call_hangup', from: activeAcct, to: activeCallPeerId });
            stopCallDurationCounter();
            cleanupPeerConnectionOnly();
            pendingOfferData = null;
            activeCallPeerId = null;
            var modal = document.getElementById('call-modal');
            if (modal) modal.classList.add('hidden');
            var rv = document.getElementById('remote-video-el');
            var lv = document.getElementById('local-video-el');
            var vc = document.getElementById('voice-call-card');
            if (rv) { rv.srcObject = null; rv.classList.add('hidden'); }
            if (lv) { lv.srcObject = null; lv.classList.add('hidden'); }
            if (vc) vc.classList.remove('hidden');
        }

        function showLiveToast(senderId, previewText, peerId) {
            if (isPeerBlocked(senderId) || isPeerBlocked(peerId)) return;
            toastPeerId = peerId || senderId;
            var sEl = document.getElementById('toast-sender');
            var bEl = document.getElementById('toast-body');
            var box = document.getElementById('live-toast');
            if (sEl) sEl.textContent = isSpecialPrivateRangeClient(senderId) ? 'سند خاص' : resolveContactName(senderId);
            if (bEl) bEl.textContent = previewText || 'رسالة جديدة';
            if (box) {
                box.classList.remove('hidden');
                clearTimeout(toastTimer);
                toastTimer = setTimeout(function() { box.classList.add('hidden'); }, 4500);
            }
        }
        function jumpToToastChat() {
            var box = document.getElementById('live-toast');
            if (box) box.classList.add('hidden');
            if (toastPeerId) choosePeer(toastPeerId);
        }

        function handleIncomingPacket(data) {
            if (!data || typeof data !== 'object') return;
            if (typeof data.cursor === 'number' && data.cursor > lastSyncCursor) {
                lastSyncCursor = data.cursor;
                persistState();
            }
            if (data.eventId) {
                if (seenEventIds.has(data.eventId)) return;
                seenEventIds.add(data.eventId);
            }
            if (data.type === 'online_users' && Array.isArray(data.ids)) {
                onlinePeers = new Set(data.ids.map(normalizeStr));
                renderPeerHeader();
                renderPresence();
                return;
            }
            if (data.from && isPeerBlocked(data.from)) return;

            if (data.type === 'delete_message' && data.msgId) {
                var threadKey = data.groupId ? normalizeStr(data.groupId) : normalizeStr(data.from);
                var tList = ensureThreadEntry(activeAcct, threadKey);
                var delIdx = tList.findIndex(function(item) { return item && item.id === data.msgId; });
                if (delIdx !== -1) {
                    tList.splice(delIdx, 1);
                    persistState();
                    if (normalizeStr(currentPeer) === threadKey) renderMsgs();
                }
                return;
            }

            if (data.type === 'chat_message' && data.msg) {
                var isGroup = Boolean(data.groupId);
                var threadId = isGroup ? data.groupId : data.from;
                var senderLabel = isSpecialPrivateRangeClient(data.from) ? 'سند خاص' : resolveContactName(data.from);
                var incomingMsg = Object.assign({}, data.msg, { from: 'them', senderName: data.from });
                ensureThreadEntry(activeAcct, threadId).push(incomingMsg);
                persistState();
                var isViewingNow = (activePane === 'chats' && normalizeStr(currentPeer) === normalizeStr(threadId) && document.visibilityState === 'visible');
                if (isViewingNow) {
                    renderMsgs();
                } else {
                    var pk = normalizeStr(threadId);
                    unreadByThread[pk] = (unreadByThread[pk] || 0) + 1;
                    updateUnreadBadges();
                    var toastTxt = incomingMsg.text || (incomingMsg.kind === 'audio' ? 'رسالة صوتية' : (incomingMsg.fileName || 'مرفق'));
                    showLiveToast(data.from, toastTxt, threadId);
                    triggerSystemNotification('رسالة من ' + senderLabel, toastTxt);
                }
                renderQuickChips();
                return;
            }

            if (data.type === 'call_offer') {
                pendingOfferData = data;
                activeCallPeerId = data.from;
                activeCallMode = data.mode || 'audio';
                var titleEl = document.getElementById('call-peer-title');
                if (titleEl) titleEl.textContent = isSpecialPrivateRangeClient(data.from) ? 'سند خاص' : resolveContactName(data.from);
                var stEl = document.getElementById('call-status-msg');
                if (stEl) stEl.textContent = activeCallMode === 'video' ? 'مكالمة فيديو واردة...' : 'مكالمة صوتية واردة...';
                var accBtn = document.getElementById('accept-btn');
                if (accBtn) accBtn.classList.remove('hidden');
                var modal = document.getElementById('call-modal');
                if (modal) modal.classList.remove('hidden');
                triggerSystemNotification('مكالمة واردة من ' + (isSpecialPrivateRangeClient(data.from) ? 'سند خاص' : resolveContactName(data.from)), 'اضغط للرد');
                return;
            }
            if (data.type === 'call_answer' && pc && data.answer) {
                pc.setRemoteDescription(new RTCSessionDescription(data.answer)).then(flushPendingIceCandidates).catch(function() {});
                var stEl2 = document.getElementById('call-status-msg');
                if (stEl2) stEl2.textContent = 'متصل الآن';
                return;
            }
            if (data.type === 'call_ice' && data.candidate) {
                if (pc && pc.remoteDescription) pc.addIceCandidate(new RTCIceCandidate(data.candidate)).catch(function() {});
                else pendingIceCandidates.push(data.candidate);
                return;
            }
            if (data.type === 'call_hangup') {
                stopCallDurationCounter();
                cleanupPeerConnectionOnly();
                pendingOfferData = null;
                activeCallPeerId = null;
                var modal2 = document.getElementById('call-modal');
                if (modal2) modal2.classList.add('hidden');
            }
        }

        function setWsUi(state) {
            var dot = document.getElementById('ws-dot');
            var lbl = document.getElementById('ws-label');
            var dict = SANAD_I18N[sanadUiLang] || SANAD_I18N.ar;
            if (!dot || !lbl) return;
            if (state === 'online') {
                dot.className = 'w-2 h-2 rounded-full calm-sage-dot shrink-0';
                lbl.textContent = dict.wsOnline;
                lbl.className = 'calm-sage-text font-semibold truncate';
            } else {
                dot.className = 'w-2 h-2 rounded-full bg-[#e0bd78] animate-pulse shrink-0';
                lbl.textContent = dict.wsReconnecting;
                lbl.className = 'text-[#e0bd78] font-medium truncate';
            }
        }

        function getRegisteredIdsList() {
            var all = myAccts.slice();
            if (activeAcct) all.unshift(activeAcct);
            if (SANAD_EXCLUSIVE_CLIENT_LINE && SANAD_EXCLUSIVE_CLIENT_LINE.number) {
                all.unshift(SANAD_EXCLUSIVE_CLIENT_LINE.number);
            }
            contacts.forEach(function(c) { if (c && c.id) all.push(c.id); });
            return Array.from(new Set(all.map(cleanIdValue).filter(Boolean)));
        }

        function syncPresenceNow() {
            var ids = getRegisteredIdsList();
            var payload = {
                type: 'register_ids',
                activeId: activeAcct,
                ids: ids,
                blockedIds: Array.from(blockedIdsSet)
            };
            if (ws && ws.readyState === 1) {
                try { ws.send(JSON.stringify(payload)); } catch (e) {}
            }
            fetch('/api/sync/presence', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            }).then(function(r) { return r.json(); }).then(function(data) {
                if (data && Array.isArray(data.onlineIds)) {
                    onlinePeers = new Set(data.onlineIds.map(normalizeStr));
                    renderPeerHeader();
                    renderPresence();
                }
            }).catch(function() {});
        }

        function sendPacketWithFallback(packet) {
            var sentWs = false;
            if (ws && ws.readyState === 1) {
                try { ws.send(JSON.stringify(packet)); sentWs = true; } catch (e) { sentWs = false; }
            }
            if (!sentWs) {
                fetch('/api/sync/send', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(packet)
                }).then(function(r) { return r.json(); }).then(function(data) {
                    if (data && data.event) handleIncomingPacket(data.event);
                }).catch(function() {});
            }
        }

        function pollServerEvents() {
            if (pollInFlight) return;
            pollInFlight = true;
            var idsParam = encodeURIComponent(getRegisteredIdsList().join(','));
            fetch('/api/sync/poll?since=' + lastSyncCursor + '&ids=' + idsParam, { cache: 'no-store' })
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    pollInFlight = false;
                    if (!data || !data.ok) return;
                    setWsUi('online');
                    if (Array.isArray(data.onlineIds)) {
                        onlinePeers = new Set(data.onlineIds.map(normalizeStr));
                        renderPeerHeader();
                        renderPresence();
                    }
                    if (Array.isArray(data.events) && data.events.length > 0) {
                        data.events.forEach(function(ev) { handleIncomingPacket(ev); });
                    }
                    if (typeof data.cursor === 'number' && data.cursor > lastSyncCursor) {
                        lastSyncCursor = data.cursor;
                        persistState();
                    }
                })
                .catch(function() { pollInFlight = false; });
        }

        function connectWs() {
            clearTimeout(reconnectTimer);
            setWsUi('online');
            syncPresenceNow();
            pollServerEvents();
            try {
                var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
                ws = new WebSocket(proto + '//' + location.host);
                ws.onopen = function() {
                    setWsUi('online');
                    syncPresenceNow();
                    pollServerEvents();
                };
                ws.onmessage = function(ev) {
                    try { handleIncomingPacket(JSON.parse(ev.data)); } catch (e) {}
                };
                ws.onclose = function() {
                    reconnectTimer = setTimeout(connectWs, 1200);
                };
                ws.onerror = function() {
                    try { ws.close(); } catch (e) {}
                };
            } catch (e) {
                reconnectTimer = setTimeout(connectWs, 1800);
            }
        }

        function reconnectNow() {
            copyStringToClipboard('', 'جاري تحديث الربط...');
            connectWs();
            pollServerEvents();
            refreshDailyCodesPlan(false);
        }

        function detectInitialTabFromUrl() {
            try {
                var params = new URLSearchParams(location.search || '');
                var qTab = params.get('tab');
                if (qTab && SANAD_TAB_LABELS[qTab]) return qTab;
            } catch (e) {}
            var h = String(location.hash || '').replace(/^#/, '');
            if (h.indexOf('tab-') === 0) {
                var candidate = h.slice(4);
                if (SANAD_TAB_LABELS[candidate]) return candidate;
            }
            return 'chats';
        }

        loadSavedState();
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
        refreshUpdateStatusInAi();
        refreshDailyCodesPlan(false);
        loadRealPrayerSchedule();
        refreshWeatherAndMarine();
        updateUnreadBadges();
        setPane(detectInitialTabFromUrl());
        connectWs();
        setInterval(pollServerEvents, 1200);
        setInterval(syncPresenceNow, 12000);
        setInterval(checkRealAutoSchedule, 20000);
        setInterval(loadRealPrayerSchedule, 30 * 60 * 1000);
        setInterval(function() { checkForSystemUpdate(false); }, 60000);
        window.addEventListener('hashchange', function() {
            setPane(detectInitialTabFromUrl());
        });
        window.addEventListener('beforeunload', function() {
            persistState();
            stopAllRadioPlayback();
        });
    </script>
</body>
</html>`;
}

// ============================================================================
// 8. خادم HTTP و WebSocket المتكامل (يدعم /admin و /api/* وحصر العميل برقمه)
// ============================================================================
const server = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    if (pathname === '/healthz') {
        return sendJson(res, 200, {
            ok: true,
            status: 'healthy',
            version: APP_VERSION,
            systemName: SYSTEM_SCIENTIFIC_NAME,
            uptimeSec: Math.floor(process.uptime()),
            activeClients: wss ? wss.clients.size : 0,
            onlineIdsCount: getOnlineIdsList().length,
            exclusiveClientLinesCount: Object.keys(clientExclusiveLines).length,
            dailyPlan: getDailyCodesSummary()
        });
    }

    if (pathname === '/admin') {
        const authed = isAdminAuthenticatedServer(req);
        res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-store'
        });
        return res.end(renderAdminDashboardHtml(authed));
    }

    if (pathname === '/api/admin/login' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            if (!verifyAdminSecretPin(body && body.pin)) {
                return sendJson(res, 401, { ok: false, message: 'رمز إدارة المالك غير صحيح.' });
            }
            res.writeHead(200, {
                'Content-Type': 'application/json; charset=utf-8',
                'Set-Cookie': `sanad_admin_pin=${encodeURIComponent(ADMIN_SECRET_PIN)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`,
                'Cache-Control': 'no-store'
            });
            return res.end(JSON.stringify({ ok: true, message: 'تم دخول لوحة المالك بنجاح.' }));
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر قراءة بيانات الدخول.' });
        }
    }

    if (pathname === '/api/admin/logout' && req.method === 'POST') {
        res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Set-Cookie': 'sanad_admin_pin=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0',
            'Cache-Control': 'no-store'
        });
        return res.end(JSON.stringify({ ok: true }));
    }

    if (pathname === '/api/admin/lines' && req.method === 'GET') {
        if (!isAdminAuthenticatedServer(req)) {
            return sendJson(res, 401, { ok: false, message: 'يرجى تسجيل الدخول في لوحة المالك أولاً.' });
        }
        return sendJson(res, 200, {
            ok: true,
            lines: Object.values(clientExclusiveLines).filter(Boolean),
            tiers: Object.values(SANAD_LINE_TIERS)
        });
    }

    if (pathname === '/api/admin/lines' && req.method === 'POST') {
        if (!isAdminAuthenticatedServer(req)) {
            return sendJson(res, 401, { ok: false, message: 'يرجى تسجيل الدخول في لوحة المالك أولاً.' });
        }
        try {
            const body = await readJsonBody(req);
            const record = issueExclusiveClientLineByAdmin({
                clientKey: body && body.clientKey,
                holderName: body && body.holderName,
                tierKey: body && body.tierKey,
                customNumber: body && body.customNumber,
                activationCode: body && body.activationCode
            });
            return sendJson(res, 200, {
                ok: true,
                line: record,
                dailySummary: getDailyCodesSummary()
            });
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر تخصيص الرقم للعميل.' });
        }
    }

    if (pathname === '/manifest.json') {
        res.writeHead(200, {
            'Content-Type': 'application/manifest+json; charset=utf-8',
            'Cache-Control': 'no-cache'
        });
        return res.end(manifestPayload);
    }

    if (pathname === '/sw.js') {
        res.writeHead(200, {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-cache'
        });
        return res.end(swContent);
    }

    if (pathname === '/sanad-radio.m3u') {
        res.writeHead(200, {
            'Content-Type': 'audio/x-mpegurl; charset=utf-8',
            'Cache-Control': 'no-cache'
        });
        return res.end(buildDynamicM3uContent());
    }

    if (pathname === '/sanad-radio-playlist.js') {
        const playlistScript = `window.SANAD_RADIO_PLAYLIST = {
            version: '${APP_VERSION}',
            tracks: ${escapeForHtmlScript(JSON.stringify([{ id: 'promo', title: 'برومو إذاعة سند AI - البث المباشر', url: LOCAL_RADIO_URL }].concat(SANAD_EXTRA_TRACKS)))}
        };`;
        res.writeHead(200, {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-cache'
        });
        return res.end(playlistScript);
    }

    if (
        pathname === '/icon.svg' ||
        pathname === '/icon-192.png' ||
        pathname === '/icon-512.png' ||
        pathname === '/apple-touch-icon.png'
    ) {
        const asset = getIconAssetForRoute(pathname);
        res.writeHead(200, {
            'Content-Type': asset.mimeType,
            'Cache-Control': 'public, max-age=86400'
        });
        return res.end(asset.buffer);
    }

    if (/^\/sanad-[a-zA-Z0-9_-]+\.(mp3|m4a|mp4)$/i.test(pathname)) {
        const safePath = resolveSafeMediaFilePath(pathname);
        const ext = path.extname(pathname).toLowerCase();
        const mime = MEDIA_MIME_TYPES[ext] || 'application/octet-stream';
        if (safePath && fs.existsSync(safePath) && fs.statSync(safePath).isFile()) {
            const stat = fs.statSync(safePath);
            res.writeHead(200, {
                'Content-Type': mime,
                'Content-Length': stat.size,
                'Accept-Ranges': 'bytes',
                'Cache-Control': 'no-cache'
            });
            return fs.createReadStream(safePath).pipe(res);
        }
        if (ext === '.mp4') {
            res.writeHead(204, { 'Content-Type': 'video/mp4' });
            return res.end();
        }
        const silentMp3 = Buffer.from(
            '4944330300000000000054414c420000000700000053616e6164204149',
            'hex'
        );
        res.writeHead(200, {
            'Content-Type': 'audio/mpeg',
            'Content-Length': silentMp3.length,
            'Cache-Control': 'no-cache'
        });
        return res.end(silentMp3);
    }

    if (pathname === '/api/files/upload' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const stored = storeUploadedAttachmentOnServer({
                fileName: body && body.fileName,
                mimeType: body && body.mimeType,
                base64Data: body && body.base64Data
            });
            if (!stored.ok) {
                return sendJson(res, 400, { ok: false, message: stored.message });
            }
            return sendJson(res, 200, stored);
        } catch (err) {
            if (err && err.message === 'PAYLOAD_TOO_LARGE') {
                return sendJson(res, 413, { ok: false, message: 'حجم الملف يتجاوز الحد المسموح.' });
            }
            return sendJson(res, 400, { ok: false, message: 'تعذر رفع الملف إلى السيرفر.' });
        }
    }

    if (pathname.startsWith('/api/files/') && req.method === 'GET') {
        const rawId = decodeURIComponent(pathname.slice('/api/files/'.length) || '');
        if (!/^[a-zA-Z0-9._-]+$/.test(rawId)) {
            return sendJson(res, 400, { ok: false, message: 'معرّف الملف غير صالح.' });
        }
        let foundFile = '';
        try {
            const entries = fs.readdirSync(UPLOADS_DIR);
            foundFile = entries.find(name => name.startsWith(rawId + '.') || name === rawId) || '';
        } catch (e) {}
        if (!foundFile) {
            return sendJson(res, 404, { ok: false, message: 'الملف غير موجود على السيرفر.' });
        }
        const fullDiskPath = path.join(UPLOADS_DIR, foundFile);
        const ext = path.extname(foundFile).toLowerCase();
        const mime = SAFE_UPLOAD_MIME_BY_EXT[ext] || 'application/octet-stream';
        const forceDownload = parsedUrl.searchParams.get('download') === '1';
        const stat = fs.statSync(fullDiskPath);
        const headers = {
            'Content-Type': mime,
            'Content-Length': stat.size,
            'X-Content-Type-Options': 'nosniff',
            'Cache-Control': 'private, max-age=3600'
        };
        if (forceDownload) {
            headers['Content-Disposition'] = `attachment; filename="${sanitizeAttachmentFileName(foundFile)}"`;
        }
        res.writeHead(200, headers);
        return fs.createReadStream(fullDiskPath).pipe(res);
    }

    if (pathname === '/api/geo/country-code') {
        const geo = await detectCountryDialCode(req);
        return sendJson(res, 200, geo);
    }

    if (pathname === '/api/codes/daily-plan' && req.method === 'GET') {
        const reqId = normIdServer(parsedUrl.searchParams.get('requesterId') || 'anonymous');
        const isAdminAuth = isAdminAuthenticatedServer(req);
        const maxQuota = isAdminAuth ? MAX_ADMIN_CODES_PER_24H : MAX_CODES_PER_REQUESTER_24H;
        const now = Date.now();
        const dayMs = 24 * 60 * 60 * 1000;
        const qKey = reqId + (isAdminAuth ? ':admin' : ':std');
        const qRec = requesterQuotaMap.get(qKey) || { timestamps: [] };
        const usedRecent = (Array.isArray(qRec.timestamps) ? qRec.timestamps : []).filter(ts => now - ts < dayMs).length;
        const summary = getDailyCodesSummary(parsedUrl.searchParams.get('day'));
        return sendJson(res, 200, {
            ok: true,
            plan: Object.assign({}, summary, {
                maxQuota,
                used24h: usedRecent,
                remaining: Math.max(0, maxQuota - usedRecent)
            })
        });
    }

    if (pathname === '/api/codes/generate-88' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const requesterKey = normIdServer((body && body.requesterId) || getClientIp(req) || 'anonymous');
            const isAdminAuth = isAdminAuthenticatedServer(req, body && body.adminPin);
            const quota = checkAndConsumeQuota(requesterKey, isAdminAuth);
            if (!quota.allowed) {
                return sendJson(res, 429, {
                    ok: false,
                    message: quota.reason,
                    dailySummary: getDailyCodesSummary()
                });
            }
            const code = generateControlled88CodeServer(requesterKey, isAdminAuth);
            return sendJson(res, 200, {
                ok: true,
                code,
                remaining: quota.remaining,
                dailySummary: getDailyCodesSummary()
            });
        } catch (err) {
            return sendJson(res, 500, { ok: false, message: 'تعذر توليد كود 88 حالياً.' });
        }
    }

    if (pathname === '/api/codes/assign-special' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const result = assignSilentSpecialBinding({
                targetNumber: body && body.targetNumber,
                specialCode: body && body.specialCode,
                ownerAcct: body && body.ownerAcct,
                deviceHint: body && body.deviceHint,
                adminPin: body && body.adminPin
            });
            if (!result.ok) {
                return sendJson(res, 400, result);
            }
            return sendJson(res, 200, result);
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر إتمام الربط الآلي.' });
        }
    }

    if (pathname === '/api/invites/dispatch' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const result = await dispatchAutoInviteAndCode({
                phone: body && body.phone,
                channel: body && body.channel,
                inviteCode: body && body.inviteCode,
                joinUrl: body && body.joinUrl,
                deviceFingerprint: body && body.deviceFingerprint
            });
            return sendJson(res, 200, result);
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر إرسال رابط الدعوة والكود.' });
        }
    }

    if (pathname === '/api/auth/request-code' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const phone = String((body && body.phone) || '').trim();
            const channel = String((body && body.channel) || 'sms').trim();
            if (!phone) {
                return sendJson(res, 400, { ok: false, message: 'رقم الجوال مطلوب.' });
            }
            const code = String(crypto.randomInt(100000, 1000000));
            const expiresAt = Date.now() + OTP_TTL_MS;
            pendingVerifications.set(normIdServer(phone), {
                codeHash: hashOtpCode(code),
                expiresAt,
                attempts: 0
            });
            const dispatchInfo = await dispatchSanadPhoneOtp({ phone, channel, code });
            const ttlSec = Math.floor(OTP_TTL_MS / 1000);
            return sendJson(res, 200, {
                ok: true,
                channel: dispatchInfo.channel,
                ttlSeconds: ttlSec,
                guidanceText: dispatchInfo.guidanceText,
                message: dispatchInfo.deliveredViaGateway
                    ? `تم إرسال رمز التحقق إلى ${phone} عبر نظام سند (صالح لمدة ${ttlSec} ثانية).`
                    : `تم تجهيز رمز التحقق للرقم ${phone} عبر نظام سند (صالح لمدة ${ttlSec} ثانية).`
            });
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر طلب رمز التحقق.' });
        }
    }

    if (pathname === '/api/auth/verify-code' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const phone = String((body && body.phone) || '').trim();
            const code = String((body && body.code) || '').trim();
            const key = normIdServer(phone);
            const rec = pendingVerifications.get(key);

            if (!rec) {
                return sendJson(res, 400, { ok: false, message: 'يرجى طلب رمز تفعيل جديد أولاً.' });
            }
            if (Date.now() > rec.expiresAt) {
                pendingVerifications.delete(key);
                return sendJson(res, 400, { ok: false, message: 'انتهت صلاحية رمز التفعيل (دقيقة واحدة)، يرجى طلب رمز جديد.' });
            }
            if (rec.attempts >= OTP_MAX_ATTEMPTS) {
                pendingVerifications.delete(key);
                return sendJson(res, 429, { ok: false, message: 'تم تجاوز عدد المحاولات المسموحة، يرجى طلب رمز جديد.' });
            }

            const inputHash = hashOtpCode(code);
            const a = Buffer.from(rec.codeHash, 'utf8');
            const b = Buffer.from(inputHash, 'utf8');
            const isMatch = a.length === b.length && crypto.timingSafeEqual(a, b);

            if (!isMatch) {
                rec.attempts += 1;
                return sendJson(res, 400, { ok: false, message: 'رمز التفعيل غير صحيح.' });
            }

            pendingVerifications.delete(key);
            return sendJson(res, 200, { ok: true, phone, message: 'تم التحقق بنجاح.' });
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر التحقق من الرمز.' });
        }
    }

    if (pathname === '/api/ai/chat' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const prompt = (body && body.prompt) || '';
            const mode = (body && body.mode) || 'chat';
            const reply = await generateAiAssistantReply(prompt, mode);
            return sendJson(res, 200, { ok: true, reply });
        } catch (err) {
            return sendJson(res, 400, { ok: false, reply: 'تعذر معالجة الطلب حالياً.' });
        }
    }

    if (pathname === '/api/ai/translate' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            const text = (body && body.text) || '';
            const targetLang = (body && body.targetLang) || 'en';
            const translated = await translateTextSmart(text, targetLang);
            return sendJson(res, 200, { ok: true, translated });
        } catch (err) {
            return sendJson(res, 400, { ok: false, translated: '' });
        }
    }

    if (pathname === '/api/sync/presence' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            processIncomingPacket(Object.assign({}, body, { type: 'register_ids' }), null);
            return sendJson(res, 200, { ok: true, onlineIds: getOnlineIdsList() });
        } catch (err) {
            return sendJson(res, 400, { ok: false });
        }
    }

    if (pathname === '/api/sync/send' && req.method === 'POST') {
        try {
            const body = await readJsonBody(req);
            if (!body || !body.type) {
                return sendJson(res, 400, { ok: false, message: 'نوع الحزمة مفقود.' });
            }
            if (body.from && body.to && isBlockedServer(body.from, body.to)) {
                return sendJson(res, 403, { ok: false, message: 'التواصل محظور بين الطرفين.' });
            }
            const stored = recordSyncEvent(body);
            if (body.to) deliverToPeerWs(body.to, stored);
            return sendJson(res, 200, { ok: true, event: stored, cursor: eventCursor });
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر إرسال الحزمة.' });
        }
    }

    if (pathname === '/api/sync/poll' && req.method === 'GET') {
        const since = Number(parsedUrl.searchParams.get('since') || '0') || 0;
        const idsParam = String(parsedUrl.searchParams.get('ids') || '');
        const watchIds = new Set(idsParam.split(',').map(normIdServer).filter(Boolean));
        touchPresenceIds(Array.from(watchIds));

        const matchingEvents = syncEvents.filter(ev => {
            if (!ev || typeof ev.cursor !== 'number' || ev.cursor <= since) return false;
            if (!watchIds.size) return true;
            const toId = normIdServer(ev.to);
            const fromId = normIdServer(ev.from);
            if (toId && watchIds.has(toId)) {
                if (fromId && isBlockedServer(fromId, toId)) return false;
                return true;
            }
            if (ev.broadcast && (!fromId || !watchIds.has(fromId))) return true;
            return false;
        });

        return sendJson(res, 200, {
            ok: true,
            cursor: eventCursor,
            events: matchingEvents,
            onlineIds: getOnlineIdsList()
        });
    }

    if (pathname === '/' || pathname === '/index.html') {
        const clientQuery =
            parsedUrl.searchParams.get('client') ||
            parsedUrl.searchParams.get('line') ||
            parsedUrl.searchParams.get('code') ||
            parsedUrl.searchParams.get('join') ||
            '';
        const lockedLine = findExclusiveLineForClient(clientQuery);
        res.writeHead(200, {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate'
        });
        return res.end(buildClientHtml(lockedLine));
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not Found');
});

wss = new WebSocketServer({ server });
wss.on('connection', ws => {
    ws._sanadIds = new Set();
    ws.send(JSON.stringify({ type: 'online_users', ids: getOnlineIdsList() }));

    ws.on('message', raw => {
        try {
            const parsed = JSON.parse(String(raw));
            processIncomingPacket(parsed, ws);
        } catch (e) {}
    });

    ws.on('close', () => {
        if (ws._sanadIds && ws._sanadIds.size > 0) {
            ws._sanadIds.forEach(id => {
                const s = presenceMap.get(id);
                if (s) {
                    s.delete(ws);
                    if (s.size === 0) presenceMap.delete(id);
                }
            });
            ws._sanadIds.clear();
        }
        broadcastOnlineUsersWs();
    });

    ws.on('error', () => {});
});

function shutdownGracefully(signalName) {
    try {
        console.log(`Received ${signalName}, flushing Sanad state snapshot...`);
        persistServerStateToDisk();
    } catch (e) {}
    setTimeout(() => process.exit(0), 120);
}
process.on('SIGTERM', () => shutdownGracefully('SIGTERM'));
process.on('SIGINT', () => shutdownGracefully('SIGINT'));

server.listen(PORT, '0.0.0.0', () => {
    console.log(`Sanad AI Server v${APP_VERSION} (${SYSTEM_SCIENTIFIC_NAME}) listening on 0.0.0.0:${PORT}`);
});
