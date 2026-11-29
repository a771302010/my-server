const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

const APP_VERSION = '13.3.0';
const PORT = process.env.PORT || 3000;
const SYSTEM_SCIENTIFIC_NAME = 'منظومة سند الذكية الموزّعة للاتصال الفوري والرصد الرقمي';

const DATA_DIR = path.join(__dirname, 'data');
const SAVED_FILE = path.join(DATA_DIR, 'saved-items.json');
const STATE_FILE_PATH = process.env.SANAD_STATE_FILE || path.join(DATA_DIR, 'sanad-state.json');
const BACKUP_MIRROR_PATH =
  process.env.SANAD_BACKUP_MIRROR || path.join(DATA_DIR, 'sanad-state-mirror.json');

const ONLINE_GRACE_MS = 30000;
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

// التأكد من وجود مجلد وملف الحفظ الأساسي
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(SAVED_FILE)) {
  fs.writeFileSync(SAVED_FILE, JSON.stringify([], null, 2), 'utf8');
}

// السماح باستقبال JSON وخدمة الملفات الثابتة
app.use(express.json({ limit: '8mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(__dirname));

// ============================================================================
// دوال المساعدة والأمان والشبكات
// ============================================================================
function toWesternDigitsServer(str) {
  return String(str === undefined || str === null ? '' : str)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function normIdServer(v) {
  return toWesternDigitsServer(v).trim().toLowerCase();
}

function isSpecialPrivateRangeCode(codeOrNum) {
  const rawStr = toWesternDigitsServer(String(codeOrNum || '')).trim().toLowerCase();
  if (
    rawStr === 'خاص' ||
    rawStr === 'سند خاص' ||
    rawStr === 'إدارة سند - خاص' ||
    rawStr === 'private'
  ) {
    return true;
  }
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

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return (req.socket && req.socket.remoteAddress) || '';
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 2800) {
  if (typeof fetch !== 'function') {
    throw new Error('FETCH_UNAVAILABLE');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, Object.assign({}, options, { signal: controller.signal }));
  } finally {
    clearTimeout(timer);
  }
}

// حساب فلكي احتياطي لأوقات الصلاة عند بطء أو تعذر المزود الخارجي
function toRad(deg) {
  return (deg * Math.PI) / 180;
}
function toDeg(rad) {
  return (rad * 180) / Math.PI;
}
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

  const decl = toDeg(0.4093 * Math.sin(((2 * Math.PI) / 365) * (dayOfYear - 81)));
  const cosSunrise = Math.max(-0.98, Math.min(0.98, -Math.tan(toRad(safeLat)) * Math.tan(toRad(decl))));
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
  const nightDuration = sunriseMin + 1440 - maghribMin;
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
// حالة السيرفر والحفظ الآمن المزدوج وإدارة الأكواد والمزامنة
// ============================================================================
const presenceMap = new Map();
const lastSeenMap = new Map();
const blockListByUser = new Map();
const pendingVerifications = new Map();
const issuedCodesSet = new Set(['88888888', '88000001', normIdServer(RANGE_1_100_SHARED_CODE)]);
const reservedCodesSet = new Set(['88888888', '88000001', normIdServer(RANGE_1_100_SHARED_CODE)]);
const privateCodesSet = new Set();
const silentSpecialBindings = {};
const inviteSessionsMap = {};
const requesterQuotaMap = new Map();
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
      silentSpecialBindings,
      inviteSessionsMap,
      requesterQuotas: quotaObj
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
        parsed.syncEvents.slice(-2000).forEach((ev) => {
          if (ev && typeof ev === 'object') syncEvents.push(ev);
        });
      }
      if (Array.isArray(parsed.issuedCodes)) {
        parsed.issuedCodes.forEach((c) => {
          const n = normIdServer(c);
          if (n) {
            issuedCodesSet.add(n);
            reservedCodesSet.add(n);
          }
        });
      }
      if (Array.isArray(parsed.reservedCodes)) {
        parsed.reservedCodes.forEach((c) => {
          const n = normIdServer(c);
          if (n) {
            reservedCodesSet.add(n);
            issuedCodesSet.add(n);
          }
        });
      }
      if (Array.isArray(parsed.privateCodes)) {
        parsed.privateCodes.forEach((c) => {
          const n = normIdServer(c);
          if (n) privateCodesSet.add(n);
        });
      }
      if (parsed.silentSpecialBindings && typeof parsed.silentSpecialBindings === 'object') {
        Object.assign(silentSpecialBindings, parsed.silentSpecialBindings);
      }
      if (parsed.inviteSessionsMap && typeof parsed.inviteSessionsMap === 'object') {
        Object.assign(inviteSessionsMap, parsed.inviteSessionsMap);
      }
      if (parsed.requesterQuotas && typeof parsed.requesterQuotas === 'object') {
        Object.keys(parsed.requesterQuotas).forEach((k) => {
          requesterQuotaMap.set(k, parsed.requesterQuotas[k]);
        });
      }
      if (parsed.blocks && typeof parsed.blocks === 'object') {
        Object.keys(parsed.blocks).forEach((ownerKey) => {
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
setInterval(() => persistServerStateToDisk(), 25 * 1000);

function checkAndConsumeQuota(requesterKey, isAdminAuth) {
  const key = normIdServer(requesterKey || 'anonymous') + (isAdminAuth ? ':admin' : ':std');
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;
  const maxQuota = isAdminAuth ? MAX_ADMIN_CODES_PER_24H : MAX_CODES_PER_REQUESTER_24H;
  const rec = requesterQuotaMap.get(key) || { timestamps: [] };
  const recent = (Array.isArray(rec.timestamps) ? rec.timestamps : []).filter((ts) => now - ts < dayMs);

  if (
    !isAdminAuth &&
    GENERATE_COOLDOWN_MS > 0 &&
    recent.length > 0 &&
    now - recent[recent.length - 1] < GENERATE_COOLDOWN_MS
  ) {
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

function generateControlled88CodeServer(requesterKey) {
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

  const lookupKey = normIdServer(cleanNum || 'code:' + effectiveCode);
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
// محرك المزامنة والحضور والحظر وتوجيه الرسائل
// ============================================================================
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
  (Array.isArray(idsList) ? idsList : []).forEach((rawId) => {
    const n = normIdServer(rawId);
    if (n) lastSeenMap.set(n, now);
  });
}

function broadcastOnlineUsersWs() {
  const packet = JSON.stringify({ type: 'online_users', ids: getOnlineIdsList() });
  wss.clients.forEach((client) => {
    if (client.readyState === 1) {
      try {
        client.send(packet);
      } catch (e) {}
    }
  });
}

function setUserBlockSetServer(ownerId, blockedList) {
  const ownerNorm = normIdServer(ownerId);
  if (!ownerNorm) return;
  const nextSet = new Set((Array.isArray(blockedList) ? blockedList : []).map(normIdServer).filter(Boolean));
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

function recordSyncEvent(payload) {
  eventCursor += 1;
  const item = Object.assign({}, payload, {
    cursor: eventCursor,
    eventId:
      payload.eventId ||
      `srv-${eventCursor}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
  });
  syncEvents.push(item);
  if (syncEvents.length > 2000) {
    syncEvents.splice(0, syncEvents.length - 2000);
  }
  scheduleServerStateSave();
  return item;
}

function deliverToPeerWs(targetId, payload) {
  const normTarget = normIdServer(targetId);
  if (!normTarget) return;
  if (payload && payload.from && isBlockedServer(payload.from, normTarget)) return;
  const sockets = presenceMap.get(normTarget);
  if (!sockets || sockets.size === 0) return;
  const encoded = JSON.stringify(payload);
  sockets.forEach((client) => {
    if (client.readyState === 1) {
      try {
        client.send(encoded);
      } catch (e) {}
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
    cleanSet.forEach((id) => {
      if (id.startsWith('88')) {
        reservedCodesSet.add(id);
        issuedCodesSet.add(id);
      }
    });
    touchPresenceIds(Array.from(cleanSet));

    if (senderWs) {
      if (!senderWs._sanadIds) senderWs._sanadIds = new Set();
      senderWs._sanadIds.forEach((oldId) => {
        if (!cleanSet.has(oldId)) {
          const s = presenceMap.get(oldId);
          if (s) {
            s.delete(senderWs);
            if (s.size === 0) presenceMap.delete(oldId);
          }
        }
      });
      cleanSet.forEach((id) => {
        if (!presenceMap.has(id)) presenceMap.set(id, new Set());
        presenceMap.get(id).add(senderWs);
      });
      senderWs._sanadIds = cleanSet;
    }
    if (Array.isArray(payload.blockedIds)) {
      cleanSet.forEach((id) => setUserBlockSetServer(id, payload.blockedIds));
    }
    broadcastOnlineUsersWs();
    return;
  }

  if (payload.type === 'sync_blocklist') {
    const ownerIds =
      Array.isArray(payload.ownerIds) && payload.ownerIds.length ? payload.ownerIds : [payload.from];
    ownerIds.forEach((oid) => setUserBlockSetServer(oid, payload.blockedIds));
    return;
  }

  if (payload.from && payload.to && isBlockedServer(payload.from, payload.to)) {
    return;
  }

  const storedEvent = recordSyncEvent(payload);
  if (payload.to) {
    deliverToPeerWs(payload.to, storedEvent);
  } else if (payload.broadcast) {
    const encoded = JSON.stringify(storedEvent);
    wss.clients.forEach((client) => {
      if (client !== senderWs && client.readyState === 1) {
        try {
          client.send(encoded);
        } catch (e) {}
      }
    });
  }
}

// ============================================================================
// خدمات الذكاء الاصطناعي والترجمة والملخص والردود الذكية
// ============================================================================
async function callGeminiText(systemPrompt, userPrompt) {
  const geminiKey = process.env.GEMINI_API_KEY;
  if (!geminiKey) return '';
  try {
    const resp = await fetchWithTimeout(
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
      return Array.isArray(parts) ? parts.map((p) => p.text || '').join('\n').trim() : '';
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
  return `بخصوص سؤالك («${q.slice(0, 120)}»): مساعد سند AI جاهز لمساعدتك في التلخيص، الترجمة، تحسين الصياغة، وإدارة المزامنة.`;
}

async function summarizeConversationSmart(messagesList, peerLabel) {
  const cleanMsgs = (Array.isArray(messagesList) ? messagesList : [])
    .filter((m) => m && !m.deleted && (m.text || m.fileName || m.kind === 'audio'))
    .slice(-40);

  if (!cleanMsgs.length) {
    return 'لا توجد رسائل كافية في هذه المحادثة لتوليد ملخص ذكي.';
  }

  const transcript = cleanMsgs
    .map((m) => {
      const who = m.from === 'me' ? 'المرسل (أنا)' : m.senderName || peerLabel || 'الطرف الآخر';
      const body = m.text || (m.kind === 'audio' ? '[رسالة صوتية]' : `[مرفق: ${m.fileName || 'ملف'}]`);
      return `${who}: ${body}`;
    })
    .join('\n');

  const aiSummary = await callGeminiText(
    'أنت محلل محادثات ذكي داخل منظومة سند AI. لخّص المحادثة التالية بإيجاز واضح بالعربية، واذكر أهم النقاط والقرارات أو المهام المطلوبة إن وُجدت.',
    transcript
  );
  if (aiSummary) return aiSummary;

  const textItems = cleanMsgs.map((m) => m.text).filter(Boolean);
  const highlights = textItems.slice(-4).map((t, i) => `${i + 1}. ${t.slice(0, 90)}`);
  return (
    `ملخص المحادثة مع «${peerLabel || 'الطرف الآخر'}» (${cleanMsgs.length} رسالة):\n` +
    (highlights.length ? highlights.join('\n') : 'تتضمن المحادثة تبادل رسائل صوتية أو مرفقات.')
  );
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
      .map((l) => l.replace(/^[\-\*\d\.\)\s]+/, '').trim())
      .filter(Boolean)
      .slice(0, 3);
    if (lines.length >= 2) return lines;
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
    const r = await fetchWithTimeout(url, {}, 2200);
    if (r && r.ok) {
      const j = await r.json();
      const tr = j && j.responseData && j.responseData.translatedText;
      if (tr && !/MYMEMORY WARNING/i.test(tr)) return String(tr).trim();
    }
  } catch (e) {}
  return targetLang === 'en' ? polishEnglishTextLocal(src) : polishArabicTextLocal(src);
}

// ============================================================================
// المسارات الأساسية والخدمات (الراديو، الطقس، الصلاة، الأكواد، الذكاء، المزامنة)
// ============================================================================
app.get('/api/health', (req, res) => {
  res.json({
    ok: true,
    status: 'running',
    version: APP_VERSION,
    onlineCount: getOnlineIdsList().length,
    cursor: eventCursor,
    timestamp: new Date().toISOString()
  });
});

const RADIO_STREAMS = [
  {
    id: 'quran-fm',
    name: 'إذاعة القرآن الكريم',
    streamUrl: 'https://backup.qurango.net/radio/mix'
  },
  {
    id: 'yemen-radio',
    name: 'بث إذاعي عام',
    streamUrl: 'https://stream.zeno.fm/0r0xa792kwzuv'
  }
];

app.get('/api/radio', (req, res) => {
  res.json({
    ok: true,
    stations: RADIO_STREAMS
  });
});

app.get('/api/weather', async (req, res) => {
  try {
    const lat = Number(req.query.lat) || 12.7855;
    const lon = Number(req.query.lon) || 45.0187;
    const city = req.query.city || 'عدن';

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`;
    const response = await fetchWithTimeout(url, {}, 2800);

    if (!response.ok) {
      throw new Error('تعذر جلب بيانات الطقس حالياً');
    }

    const data = await response.json();
    res.json({
      ok: true,
      city,
      weather: data.current_weather || null
    });
  } catch (err) {
    res.status(502).json({
      ok: false,
      error: err.message || 'خطأ في خدمة الطقس'
    });
  }
});

app.get('/api/weather-marine', async (req, res) => {
  const validLat = Number.isFinite(Number(req.query.lat)) ? Number(req.query.lat) : 12.5833;
  const validLon = Number.isFinite(Number(req.query.lon)) ? Number(req.query.lon) : 43.3333;

  const wUrl = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(validLat)}&longitude=${encodeURIComponent(validLon)}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m`;
  const mUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${encodeURIComponent(validLat)}&longitude=${encodeURIComponent(validLon)}&current=wave_height,swell_wave_height,wind_wave_direction`;

  const [wRes, mRes] = await Promise.all([
    fetchWithTimeout(wUrl, {}, 2500)
      .then((r) => (r && r.ok ? r.json() : null))
      .catch(() => null),
    fetchWithTimeout(mUrl, {}, 2500)
      .then((r) => (r && r.ok ? r.json() : null))
      .catch(() => null)
  ]);

  const hour = new Date().getHours();
  const weather = (wRes && wRes.current) || {
    temperature_2m: hour >= 11 && hour <= 15 ? 31 : 27,
    relative_humidity_2m: 64,
    wind_speed_10m: 15
  };
  const marine = (mRes && mRes.current) || {
    wave_height: 0.9,
    tideStatus: hour % 12 < 6 ? 'اتجاه نحو المد' : 'اتجاه نحو الجزر'
  };

  res.json({
    ok: true,
    lat: validLat,
    lon: validLon,
    weather,
    marine,
    fetchedAt: new Date().toISOString()
  });
});

app.get('/api/prayer-times', async (req, res) => {
  const city = req.query.city || 'Aden';
  const country = req.query.country || 'Yemen';
  const method = req.query.method || '4';
  const lat = req.query.lat;
  const lon = req.query.lon;

  const fallbackTimings = computeLocalPrayerTimings(lat || 12.7855, lon || 45.0187, 3);
  const now = new Date();
  const isFriday = now.getDay() === 5;

  try {
    const apiUrl =
      lat && lon
        ? `https://api.aladhan.com/v1/timings?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&method=${encodeURIComponent(method)}`
        : `https://api.aladhan.com/v1/timingsByCity?city=${encodeURIComponent(city)}&country=${encodeURIComponent(country)}&method=${encodeURIComponent(method)}`;

    const response = await fetchWithTimeout(apiUrl, {}, 2500);
    if (!response.ok) {
      throw new Error('ALADHAN_UNAVAILABLE');
    }

    const json = await response.json();
    const d = json && json.data ? json.data : null;
    const t = d && d.timings ? d.timings : null;
    const hijriMonth = d && d.date && d.date.hijri && d.date.hijri.month ? d.date.hijri.month.number : 0;

    res.json({
      ok: true,
      source: t ? 'aladhan-live' : 'sanad-local-engine',
      city,
      country,
      isFriday,
      isRamadan: hijriMonth === 9,
      timings: t || fallbackTimings
    });
  } catch (err) {
    res.json({
      ok: true,
      source: 'sanad-local-engine',
      city,
      country,
      isFriday,
      isRamadan: false,
      timings: fallbackTimings
    });
  }
});

app.post('/api/generate-code', (req, res) => {
  const { prompt = '', language = 'javascript' } = req.body || {};
  const cleanPrompt = String(prompt).trim() || 'دالة بسيطة للتحقق من حالة النظام';

  let generatedCode = '';
  if (String(language).toLowerCase() === 'html') {
    generatedCode = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>سند</title>
</head>
<body>
  <!-- ${cleanPrompt} -->
  <div id="app">جاهز للعمل</div>
</body>
</html>`;
  } else {
    generatedCode = `// ${cleanPrompt}
function runTask(input = {}) {
  try {
    return {
      ok: true,
      received: input,
      executedAt: new Date().toISOString()
    };
  } catch (error) {
    return { ok: false, error: error.message };
  }
}

module.exports = { runTask };`;
  }

  res.json({
    ok: true,
    language,
    code: generatedCode
  });
});

app.post('/api/codes/generate-88', (req, res) => {
  try {
    const body = req.body || {};
    const isAdminAuth = verifyAdminSecretPin(body.adminPin);
    const requesterKey = body.requesterId || getClientIp(req) || 'default';
    const quota = checkAndConsumeQuota(requesterKey, isAdminAuth);
    if (!quota.allowed) {
      return res.status(429).json({ ok: false, message: quota.reason });
    }
    const code = generateControlled88CodeServer(requesterKey);
    return res.json({
      ok: true,
      code,
      displayCode: formatCodeDisplayServer(code),
      remaining: quota.remaining
    });
  } catch (e) {
    return res.status(500).json({ ok: false, message: 'تعذر توليد كود 88 حالياً.' });
  }
});

app.post('/api/codes/assign-special', (req, res) => {
  const body = req.body || {};
  const result = assignSilentSpecialBinding({
    targetNumber: body.targetNumber,
    specialCode: body.specialCode,
    ownerAcct: body.ownerAcct,
    deviceHint: body.deviceHint
  });
  return res.status(result.ok ? 200 : 400).json(result);
});

app.post('/api/auth/request-code', (req, res) => {
  const body = req.body || {};
  const phone = toWesternDigitsServer(body.phone || '').trim();
  const channel = String(body.channel || 'sms').trim();
  if (!phone) {
    return res.status(400).json({ ok: false, message: 'أدخل رقم الجوال.' });
  }
  const code = String(crypto.randomInt(100000, 1000000));
  const normPhone = normIdServer(phone);
  const expiresAt = Date.now() + OTP_TTL_MS;
  pendingVerifications.set(normPhone, {
    codeHash: hashOtpCode(code),
    expiresAt,
    attempts: 0
  });

  const ttlSec = Math.max(60, Math.floor(OTP_TTL_MS / 1000));
  return res.json({
    ok: true,
    phone,
    channel,
    ttlSeconds: ttlSec,
    expiresAt,
    message: `تم تجهيز رمز التحقق للرقم ${phone} (صالح لمدة ${ttlSec} ثانية).`
  });
});

app.post('/api/auth/verify-code', (req, res) => {
  const body = req.body || {};
  const normPhone = normIdServer(body.phone || '');
  const submittedCode = toWesternDigitsServer(body.code || '').trim();
  const rec = pendingVerifications.get(normPhone);

  if (!rec) {
    return res.status(400).json({ ok: false, message: 'لا يوجد طلب تحقق نشط لهذا الرقم. أعد طلب الكود.' });
  }
  if (Date.now() > rec.expiresAt) {
    pendingVerifications.delete(normPhone);
    return res.status(400).json({ ok: false, message: 'انتهت صلاحية رمز التحقق. أعد طلب الكود.' });
  }
  if (rec.attempts >= OTP_MAX_ATTEMPTS) {
    pendingVerifications.delete(normPhone);
    return res.status(429).json({ ok: false, message: 'تم تجاوز الحد المسموح لمحاولات إدخال الرمز.' });
  }

  rec.attempts += 1;
  if (hashOtpCode(submittedCode) !== rec.codeHash) {
    return res.status(400).json({ ok: false, message: 'رمز التحقق غير صحيح.' });
  }

  pendingVerifications.delete(normPhone);
  return res.json({ ok: true, phone: body.phone, verified: true });
});

app.post('/api/invites/dispatch', (req, res) => {
  const body = req.body || {};
  const inviteToken = 'inv-' + crypto.randomBytes(6).toString('hex');
  const resolvedCode = String(body.inviteCode || '88' + String(crypto.randomInt(100000, 1000000)));
  const joinUrl = String(body.joinUrl || '');

  inviteSessionsMap[inviteToken] = {
    token: inviteToken,
    code: resolvedCode,
    phone: String(body.phone || '').trim(),
    channel: String(body.channel || 'auto'),
    joinUrl,
    welcomeMessage: AUTO_WELCOME_SUBSCRIPTION_MSG,
    createdAt: new Date().toISOString()
  };
  scheduleServerStateSave();

  const shareText = [
    `رمز التحقق من منظومة سند: ${resolvedCode}`,
    'يرجى فتح تطبيق المراسلة المتاح لديك أو البرنامج الذي يتوفر فيه رقمك/حسابك لإتمام التحقق.',
    joinUrl ? `رابط الانضمام: ${joinUrl}` : ''
  ]
    .filter(Boolean)
    .join('\n');

  return res.json({
    ok: true,
    inviteToken,
    code: resolvedCode,
    joinUrl,
    shareText,
    welcomeMessage: AUTO_WELCOME_SUBSCRIPTION_MSG
  });
});

app.post('/api/ai/chat', async (req, res) => {
  const body = req.body || {};
  const reply = await generateAiAssistantReply(body.prompt || '', body.mode || 'chat');
  res.json({ ok: true, reply, version: APP_VERSION });
});

app.post('/api/ai/summarize', async (req, res) => {
  const body = req.body || {};
  const summary = await summarizeConversationSmart(body.messages || [], body.peerLabel || '');
  res.json({ ok: true, summary, version: APP_VERSION });
});

app.post('/api/ai/smart-replies', async (req, res) => {
  const body = req.body || {};
  const replies = await generateSmartRepliesSmart(body.lastMessage || '', body.context || '');
  res.json({ ok: true, replies, version: APP_VERSION });
});

app.post('/api/ai/translate', async (req, res) => {
  const body = req.body || {};
  const translated = await translateTextSmart(body.text || '', body.targetLang || 'en');
  res.json({ ok: true, translated });
});

app.post('/api/sync/push', (req, res) => {
  processIncomingPacket(req.body || {}, null);
  res.json({ ok: true, cursor: eventCursor });
});

app.get('/api/sync/pull', (req, res) => {
  const rawIds = String(req.query.ids || '');
  const myIdsSet = new Set(rawIds.split(',').map(normIdServer).filter(Boolean));
  touchPresenceIds(Array.from(myIdsSet));
  const sinceCursor = Math.max(0, Number(req.query.since || '0') || 0);

  const matchingEvents = syncEvents.filter((ev) => {
    if (!ev || (ev.cursor || 0) <= sinceCursor) return false;
    const toNorm = normIdServer(ev.to);
    const fromNorm = normIdServer(ev.from);
    if (fromNorm && toNorm && isBlockedServer(fromNorm, toNorm)) return false;
    if (ev.broadcast) return true;
    if (toNorm && myIdsSet.has(toNorm)) return true;
    return false;
  });

  res.json({
    ok: true,
    cursor: eventCursor,
    online: getOnlineIdsList(),
    events: matchingEvents
  });
});

// قراءة العناصر المحفوظة
app.get('/api/save', (req, res) => {
  try {
    const raw = fs.readFileSync(SAVED_FILE, 'utf8');
    const items = JSON.parse(raw || '[]');
    res.json({ ok: true, items });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'تعذر قراءة البيانات المحفوظة' });
  }
});

// حفظ عنصر جديد
app.post('/api/save', (req, res) => {
  try {
    const payload = req.body || {};
    if (!payload || Object.keys(payload).length === 0) {
      return res.status(400).json({ ok: false, error: 'لا توجد بيانات لحفظها' });
    }

    const raw = fs.readFileSync(SAVED_FILE, 'utf8');
    const items = JSON.parse(raw || '[]');

    const record = {
      id: Date.now().toString(),
      ...payload,
      savedAt: new Date().toISOString()
    };

    items.unshift(record);
    fs.writeFileSync(SAVED_FILE, JSON.stringify(items, null, 2), 'utf8');

    res.json({ ok: true, item: record, total: items.length });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'فشل حفظ البيانات على السيرفر' });
  }
});

// إدارة اتصالات WebSocket للدردشة والحضور والمزامنة
wss.on('connection', (ws) => {
  ws._sanadIds = new Set();
  ws.send(JSON.stringify({ type: 'connected', message: 'تم الاتصال بالسيرفر بنجاح' }));

  ws.on('message', (rawMessage) => {
    try {
      const parsed = JSON.parse(rawMessage.toString());
      if (parsed && parsed.type) {
        processIncomingPacket(parsed, ws);
        return;
      }
      wss.clients.forEach((client) => {
        if (client.readyState === 1) {
          client.send(
            JSON.stringify({
              type: 'message',
              data: parsed,
              time: new Date().toISOString()
            })
          );
        }
      });
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: 'صيغة الرسالة غير صالحة' }));
    }
  });

  ws.on('close', () => {
    if (ws._sanadIds && ws._sanadIds.size > 0) {
      ws._sanadIds.forEach((id) => {
        const s = presenceMap.get(id);
        if (s) {
          s.delete(ws);
          if (s.size === 0) presenceMap.delete(id);
        }
      });
      broadcastOnlineUsersWs();
    }
  });
});

// تشغيل السيرفر
server.listen(PORT, '0.0.0.0', () => {
  console.log(`Sanad server running on port ${PORT}`);
});
