'use strict';

const http = require('http');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { URL } = require('url');

const SERVER_VERSION = '22.0.0';
const PORT = Number(process.env.PORT) || 3000;
const HOST = String(process.env.HOST || '0.0.0.0').trim() || '0.0.0.0';
const CARD_NUMBER_REGEX = /^88\d{6}$/;

const OTP_INITIAL_TTL_MS = 5 * 60 * 1000;
const OTP_EXTENSION_TTL_MS = 5 * 60 * 1000;
const MAX_HISTORY_ITEMS = 500;
const MAX_ATTACHMENT_LEN = 2_500_000;

const TIER_PREFIX_MAP = Object.freeze({
  CORE: '881',
  STANDARD: '882',
  PLUS: '888',
  VOIP: '8888',
  POP: '881',
  BET: '882',
  T3: '888',
  VIP: '8888'
});

const TIER_LEVEL_MAP = Object.freeze({
  CORE: { rank: 1, labelAr: 'فئة الدولار ($1)' },
  STANDARD: { rank: 2, labelAr: 'الفئة الثانية ($2.5)' },
  PLUS: { rank: 3, labelAr: 'فئة الخمسة ($5)' },
  VOIP: { rank: 4, labelAr: 'فئة الفويب / VIP ($10)' },
  POP: { rank: 1, labelAr: 'فئة الدولار ($1)' },
  BET: { rank: 2, labelAr: 'الفئة الثانية ($2.5)' },
  T3: { rank: 3, labelAr: 'فئة الخمسة ($5)' },
  VIP: { rank: 4, labelAr: 'فئة الفويب / VIP ($10)' }
});

const PROTOCOL_MANIFEST = Object.freeze({
  protocolName: 'SANAD_UNIFIED_ENGINEERING_OPERATIONAL_PROTOCOL',
  version: SERVER_VERSION,
  systemRoot: 'sanad-global-digital-telecom-v22',
  brand: 'SANAD -- منظومة سند العالمية',
  supportedLanguages: ['ar', 'en', 'zh', 'fr', 'es', 'ru', 'tr', 'hi'],
  tiers: ['POP', 'BET', 'T3', 'VIP'],
  prefixes: {
    POP: '881',
    BET: '882',
    T3: '888',
    VIP: '8888'
  },
  verificationPolicy: {
    digits: 4,
    initialSeconds: Math.floor(OTP_INITIAL_TTL_MS / 1000),
    extensionSeconds: Math.floor(OTP_EXTENSION_TTL_MS / 1000),
    autoExtendOnExpiry: true
  }
});

const DEFAULT_RADIO_CHANNELS = Object.freeze([
  Object.freeze({
    id: 'sanad-main-wave',
    category: 'sanad',
    name: 'راديو سند -- البث المتواصل',
    sub: 'بث إذاعي متواصل خاص براديو سند عبر المنظومة',
    country: 'الدولي / اليمن',
    frequency: 'بث رقمي / قمر صناعي معتمد',
    partnerName: 'راديو سند -- البث المركزي',
    streamUrl: 'https://stream.zeno.fm/0r0xa792kwzuv',
    enabled: true,
    mode: 'sanad-loop-sequence',
    continuous24x7: true,
    autoStartOnLoad: false,
    status: 'live'
  }),
  Object.freeze({
    id: 'sanad-quran-makkah',
    category: 'quran',
    name: 'إذاعة القرآن الكريم -- السعودية (مكة المكرمة)',
    sub: 'بث مستقل للقرآن الكريم فقط • نايل سات / عربسات',
    country: 'السعودية',
    frequency: 'حسب المدينة والمنطقة (FM / MW) • فضائي نايل سات / عربسات',
    partnerName: 'إذاعة القرآن الكريم -- السعودية',
    streamUrl: 'https://n01.radiojar.com/8s5u5tpdtwzuv',
    enabled: true,
    mode: 'quran-stream',
    continuous24x7: true,
    autoStartOnLoad: false,
    status: 'live'
  }),
  Object.freeze({
    id: 'sanad-quran-cairo',
    category: 'quran',
    name: 'إذاعة القرآن الكريم -- القاهرة',
    sub: 'بث مستقل للقرآن الكريم فقط • القاهرة الكبرى 98.2 FM',
    country: 'مصر',
    frequency: '98.2 FM • بث فضائي معتمد',
    partnerName: 'إذاعة القرآن الكريم -- مصر',
    streamUrl: 'https://n01.radiojar.com/8s5u5tpdtwzuv',
    enabled: true,
    mode: 'quran-stream',
    continuous24x7: true,
    autoStartOnLoad: false,
    status: 'live'
  })
]);

const RADIO_CHANNEL_ALIASES = Object.freeze({
  'sanad-live-main': 'sanad-main-wave',
  'sanad-fm-global': 'sanad-main-wave',
  'sanad-live-intl': 'sanad-quran-makkah',
  'sanad-intl-sat': 'sanad-quran-makkah',
  'quran-makkah': 'sanad-quran-makkah',
  'quran-cairo': 'sanad-quran-cairo',
  'quran-live': 'sanad-quran-cairo'
});

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8'
});

function getMimeType(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function resolveCanonicalRadioChannel(rawCh) {
  const clean = String(rawCh || 'sanad-main-wave').trim();
  return RADIO_CHANNEL_ALIASES[clean] || clean || 'sanad-main-wave';
}

function isQuranChannelId(channelId) {
  const id = String(resolveCanonicalRadioChannel(channelId) || '').toLowerCase();
  return id.includes('quran') || id.includes('makkah') || id.includes('cairo');
}

function isForbiddenSongsChannel(item) {
  if (!item) return false;
  const text = `${item.id || ''} ${item.name || ''} ${item.partnerName || ''} ${item.channelLabel || ''}`;
  return /songs|أغاني|اغاني|منوعات/i.test(text);
}

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function normalizeTierCode(rawTier) {
  const clean = String(rawTier || 'POP').trim().toUpperCase();
  if (Object.prototype.hasOwnProperty.call(TIER_PREFIX_MAP, clean)) {
    return clean;
  }
  return 'POP';
}

function normalizeCardNumber(rawCard) {
  return toAsciiDigits(rawCard).replace(/\D/g, '').trim().slice(0, 8);
}

function normalizeActivationCode(rawCode) {
  return toAsciiDigits(rawCode).replace(/\D/g, '').trim().slice(0, 4);
}

function sanitizeAttachmentUrl(rawUrl) {
  const clean = String(rawUrl || '').trim();
  if (!clean || clean.length > MAX_ATTACHMENT_LEN) return '';
  if (/^(https?:\/\/|\/|data:(image|audio|video|text|application\/pdf|application\/octet-stream)\/)/i.test(clean)) {
    return clean;
  }
  return '';
}

function isSafeSubPath(baseDir, candidatePath) {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(candidatePath);
  return resolvedTarget === resolvedBase || resolvedTarget.startsWith(resolvedBase + path.sep);
}

function appendBounded(arr, item, maxLen = MAX_HISTORY_ITEMS) {
  if (!Array.isArray(arr)) return [item];
  arr.push(item);
  if (arr.length > maxLen) {
    arr.splice(0, arr.length - maxLen);
  }
  return arr;
}

function safeRequire(candidates) {
  const list = Array.isArray(candidates) ? candidates : [candidates];
  for (const modPath of list) {
    if (!modPath) continue;
    try {
      return require(modPath);
    } catch (err) {
      if (!err || err.code !== 'MODULE_NOT_FOUND') {
        throw err;
      }
    }
  }
  return null;
}

const expressMod = safeRequire(['express']);
const wsMod = safeRequire(['ws']);
const syncApiMod = safeRequire([
  './services/syncApi',
  path.join(__dirname, 'services', 'syncApi.js'),
  './syncApi',
  path.join(__dirname, 'syncApi.js')
]);
const radioServerPatch = safeRequire([
  './sanad-radio-server-patch',
  path.join(__dirname, 'sanad-radio-server-patch.js')
]);
const radioRoutesMod = safeRequire([
  './sanad-radio-routes',
  path.join(__dirname, 'sanad-radio-routes.js')
]);
const regionMarketWeatherMod = safeRequire([
  './sanad-region-market-weather',
  './services/sanad-region-market-weather',
  path.join(__dirname, 'sanad-region-market-weather.js')
]);
const adminRouteMod = safeRequire([
  './routes/adminApi',
  './routes/admin',
  path.join(__dirname, 'routes', 'adminApi.js'),
  path.join(__dirname, 'routes', 'admin.js')
]);
const clientRouteMod = safeRequire([
  './routes/clientApi',
  './routes/client',
  path.join(__dirname, 'routes', 'clientApi.js'),
  path.join(__dirname, 'routes', 'client.js')
]);
const groupsRouteMod = safeRequire([
  './routes/groups',
  path.join(__dirname, 'routes', 'groups.js')
]);
const callsRouteMod = safeRequire([
  './routes/calls',
  path.join(__dirname, 'routes', 'calls.js')
]);
const apiRequestMod = safeRequire([
  './routes/api',
  './api/handleApiRequest',
  path.join(__dirname, 'routes', 'api.js')
]);
const supportAgentMod = safeRequire([
  './ai/supportAgent',
  './supportAgent',
  path.join(__dirname, 'ai', 'supportAgent.js'),
  path.join(__dirname, 'supportAgent.js')
]);
const storeMod = safeRequire([
  './core/store',
  './state',
  path.join(__dirname, 'core', 'store.js'),
  path.join(__dirname, 'state.js')
]);

const sharedState =
  storeMod && storeMod.state && typeof storeMod.state === 'object'
    ? storeMod.state
    : storeMod && typeof storeMod.getState === 'function'
      ? storeMod.getState()
      : {
          cards: {},
          sessions: {},
          paidOrders: [],
          messages: [],
          groups: [],
          voiceCalls: [],
          dispatchLogs: [],
          recoveryLogs: [],
          auditLog: [],
          maintenance: {
            enabled: false,
            messageAr: ''
          },
          services: {
            weather: 'أحوال جوية مستقرة عبر نطاقات البث.',
            marketNote: 'متابعة حية للأسواق العالمية والذهب والعملات.',
            bourseItems: [
              { name: 'الذهب (XAU/USD)', value: '$2,745.20', status: '+0.62%' },
              { name: 'النفط الخام (WTI)', value: '$74.80', status: '+0.35%' },
              { name: 'اليورو / دولار', value: '1.0845', status: '+0.18%' }
            ],
            radioChannels: DEFAULT_RADIO_CHANNELS.slice()
          },
          smartPoll: {
            questionAr: 'ما الخدمة الأكثر أهمية بالنسبة لك في منظومة سند؟',
            options: [
              { id: 'opt-chat', labelAr: 'المراسلات الآمنة والمجموعات', votes: 0 },
              { id: 'opt-radio', labelAr: 'راديو سند المباشر 24/7', votes: 0 },
              { id: 'opt-markets', labelAr: 'البورصة والسفر والخدمات', votes: 0 }
            ]
          },
          radio: {
            stationName: 'راديو سند -- البث المتواصل',
            streamTitle: 'البث الرئيسي لمنظومة سند',
            mode: 'continuous_24x7_live_clock',
            continuousLoop: true,
            status: 'active',
            broadcastAnchorMs: Date.now() - 1000,
            tracks: [],
            channels: DEFAULT_RADIO_CHANNELS.slice()
          },
          marketAndWeather: {
            weather: 'أحوال جوية مستقرة',
            marketNote: '',
            updatedAt: new Date().toISOString()
          }
        };

if (!sharedState.radio || typeof sharedState.radio !== 'object') {
  sharedState.radio = {};
}
if (!sharedState.radio.stationName) {
  sharedState.radio.stationName = 'راديو سند -- البث المتواصل';
}
if (!sharedState.radio.streamTitle) {
  sharedState.radio.streamTitle = 'البث الرئيسي لمنظومة سند';
}
if (!sharedState.radio.mode) {
  sharedState.radio.mode = 'continuous_24x7_live_clock';
}
if (!Array.isArray(sharedState.radio.channels) || sharedState.radio.channels.length === 0) {
  sharedState.radio.channels = DEFAULT_RADIO_CHANNELS.slice();
} else {
  sharedState.radio.channels = sharedState.radio.channels.filter((c) => !isForbiddenSongsChannel(c));
  if (!sharedState.radio.channels.length) {
    sharedState.radio.channels = DEFAULT_RADIO_CHANNELS.slice();
  }
}
if (!Number.isFinite(Number(sharedState.radio.broadcastAnchorMs)) || Number(sharedState.radio.broadcastAnchorMs) <= 0) {
  sharedState.radio.broadcastAnchorMs = Date.now() - 1000;
}
if (!Array.isArray(sharedState.radio.tracks)) {
  sharedState.radio.tracks = [];
}
sharedState.radio.continuousLoop = true;
sharedState.radio.status = 'active';

if (!Array.isArray(sharedState.messages)) sharedState.messages = [];
if (!sharedState.cards || typeof sharedState.cards !== 'object') sharedState.cards = {};
if (!Array.isArray(sharedState.dispatchLogs)) sharedState.dispatchLogs = [];
if (!Array.isArray(sharedState.recoveryLogs)) sharedState.recoveryLogs = [];
if (!Array.isArray(sharedState.auditLog)) sharedState.auditLog = [];
if (!Array.isArray(sharedState.voiceCalls)) sharedState.voiceCalls = [];

const persistState =
  storeMod && typeof storeMod.saveState === 'function'
    ? storeMod.saveState
    : () => {};

let broadcastWsEvent = () => {};
let getWsSocketCount = () => 0;

function resolveDeliveryChannel(contact, channelHint = 'auto') {
  const allowed = new Set(['session_instant', 'email', 'whatsapp_viber', 'sms', 'central_call']);
  const hint = String(channelHint || 'auto').trim().toLowerCase();
  if (allowed.has(hint)) return hint;
  return 'session_instant';
}

function getDeliveryChannelLabelAr(channel) {
  switch (channel) {
    case 'session_instant':
      return 'عرض فوري في الجلسة';
    case 'email':
      return 'عبر الإيميل';
    case 'whatsapp_viber':
      return 'عبر رسالة على الرقم';
    case 'sms':
      return 'رسالة SMS';
    case 'central_call':
      return 'اتصال من السنترال';
    default:
      return 'عرض فوري في الجلسة';
  }
}

function issueTimedCodeToCard(card, { channelHint = 'session_instant', ttlMs = OTP_INITIAL_TTL_MS, isExtension = false } = {}) {
  const nowMs = Date.now();
  const code = String(crypto.randomInt(1000, 10000));
  const deliveryChannel = resolveDeliveryChannel(card.contact || card.email || card.phone, channelHint);
  const safeTtlMs = Number(ttlMs) > 0 ? Number(ttlMs) : OTP_INITIAL_TTL_MS;

  card.code = code;
  card.codeIssuedAt = new Date(nowMs).toISOString();
  card.codeExpiresAt = nowMs + safeTtlMs;
  card.codeTtlSeconds = Math.floor(safeTtlMs / 1000);
  card.deliveryChannel = deliveryChannel;
  card.codeExtensionsCount = isExtension ? Number(card.codeExtensionsCount || 0) + 1 : 0;

  return {
    code,
    deliveryChannel,
    channelLabelAr: getDeliveryChannelLabelAr(deliveryChannel),
    issuedAt: card.codeIssuedAt,
    expiresAt: new Date(card.codeExpiresAt).toISOString(),
    ttlSeconds: card.codeTtlSeconds,
    extensionsCount: card.codeExtensionsCount
  };
}

function buildOtpPolicyMeta(card, nowMs = Date.now()) {
  const expiresAtMs = Number(card && card.codeExpiresAt) || (nowMs + OTP_INITIAL_TTL_MS);
  const remainingSeconds = Math.max(0, Math.floor((expiresAtMs - nowMs) / 1000));
  return {
    initialSeconds: Math.floor(OTP_INITIAL_TTL_MS / 1000),
    extensionSeconds: Math.floor(OTP_EXTENSION_TTL_MS / 1000),
    autoExtendOnExpiry: true,
    extensionsCount: Number(card && card.codeExtensionsCount) || 0,
    deliveryChannel: card?.deliveryChannel || resolveDeliveryChannel(card?.contact),
    channelLabelAr: getDeliveryChannelLabelAr(card?.deliveryChannel || resolveDeliveryChannel(card?.contact)),
    expiresAt: new Date(expiresAtMs).toISOString(),
    remainingSeconds,
    expired: remainingSeconds === 0
  };
}

function getPublicClientRadioSnapshot({ onlySanad = false } = {}) {
  const sourceList = Array.isArray(global.SANAD_RADIO_CHANNELS_CACHE) && global.SANAD_RADIO_CHANNELS_CACHE.length
    ? global.SANAD_RADIO_CHANNELS_CACHE
    : Array.isArray(sharedState.radio?.channels) && sharedState.radio.channels.length
      ? sharedState.radio.channels
      : DEFAULT_RADIO_CHANNELS;

  let activeChannels = sourceList
    .filter((ch) => ch && ch.enabled !== false && !isForbiddenSongsChannel(ch))
    .map((ch) => ({
      id: resolveCanonicalRadioChannel(ch.id),
      category: isQuranChannelId(ch.id) ? 'quran' : 'sanad',
      name: ch.name,
      sub: ch.sub || '',
      country: ch.country || '',
      frequency: ch.frequency || '',
      partnerName: ch.partnerName || '',
      streamUrl: ch.streamUrl || '',
      enabled: true,
      mode: isQuranChannelId(ch.id) ? 'quran-stream' : (ch.mode || 'sanad-loop-sequence'),
      continuous24x7: true,
      status: ch.status || 'live'
    }));

  if (onlySanad) {
    const sanadOnly = activeChannels.filter((ch) => ch.category === 'sanad' || ch.id === 'sanad-main-wave');
    if (sanadOnly.length) activeChannels = sanadOnly;
  }

  const frequencies = activeChannels.map((ch) => ({
    partnerName: ch.partnerName || ch.name,
    channelLabel: ch.name,
    country: ch.country || 'دولي',
    frequency: ch.frequency || 'بث مباشر معتمد'
  }));

  return {
    channels: activeChannels,
    contractedFrequencies: frequencies
  };
}

function discoverAudioFiles(kind = 'sanad') {
  const dirs = [
    path.join(__dirname, 'radio'),
    path.join(__dirname, 'public', 'radio'),
    path.join(__dirname, 'public', 'audio'),
    path.join(__dirname, 'audio'),
    path.join(__dirname, 'public'),
    __dirname
  ];
  const audioExts = new Set(['.mp3', '.ogg', '.wav', '.m4a', '.aac']);
  const found = [];
  const seen = new Set();

  for (const dir of dirs) {
    try {
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) continue;
      const entries = fs.readdirSync(dir, { withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => d.name)
        .filter((name) => {
          if (!audioExts.has(path.extname(name).toLowerCase())) return false;
          if (/song|music|pop|dance|track-0[5-9]/i.test(name)) return false;
          if (kind === 'quran') {
            return /quran|makkah|cairo|recit/i.test(name);
          }
          return !/quran|makkah|cairo|recit/i.test(name);
        })
        .sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }));

      for (const fileName of entries) {
        const fullPath = path.join(dir, fileName);
        if (!seen.has(fullPath)) {
          seen.add(fullPath);
          found.push(fullPath);
        }
      }
    } catch (_) {}
  }

  return found;
}

function getActiveRadioTracks(kind = 'sanad') {
  const diskFiles = discoverAudioFiles(kind);
  const configured = Array.isArray(sharedState.radio.tracks) ? sharedState.radio.tracks : [];
  const validConfigured = configured
    .filter((item) => !isForbiddenSongsChannel(item))
    .map((item) => {
      if (typeof item === 'string') {
        const p = path.isAbsolute(item) ? item : path.join(__dirname, item);
        if (!isSafeSubPath(__dirname, p)) return null;
        return fs.existsSync(p) && fs.statSync(p).isFile() ? { filePath: p, durationSec: 180 } : null;
      }
      if (item && typeof item === 'object') {
        const rawPath = item.filePath || item.path || item.file || '';
        const p = path.isAbsolute(rawPath) ? rawPath : path.join(__dirname, rawPath);
        if (rawPath && isSafeSubPath(__dirname, p) && fs.existsSync(p) && fs.statSync(p).isFile()) {
          return {
            filePath: p,
            durationSec: Number(item.durationSec) > 10 ? Number(item.durationSec) : 180
          };
        }
      }
      return null;
    })
    .filter(Boolean);

  if (kind === 'quran') {
    return diskFiles.map((filePath) => ({ filePath, durationSec: 180 }));
  }
  if (validConfigured.length > 0) return validConfigured;
  return diskFiles.map((filePath) => ({ filePath, durationSec: 180 }));
}

function buildRadioLiveSnapshot(rawChannelId = 'sanad-main-wave') {
  const channelId = resolveCanonicalRadioChannel(rawChannelId);
  const kind = isQuranChannelId(channelId) ? 'quran' : 'sanad';
  const anchorMs = Number(sharedState.radio.broadcastAnchorMs) || (Date.now() - 1000);
  const elapsedTotalSec = Math.max(0, Math.floor((Date.now() - anchorMs) / 1000));
  const tracks = getActiveRadioTracks(kind);

  let activeTrack = null;
  let trackIndex = 0;
  let positionSec = elapsedTotalSec % 3600;

  if (tracks.length > 0) {
    const cycleSec = tracks.reduce((sum, t) => sum + t.durationSec, 0) || 180;
    let rem = elapsedTotalSec % cycleSec;
    for (let i = 0; i < tracks.length; i += 1) {
      const tr = tracks[i];
      if (rem < tr.durationSec) {
        activeTrack = tr;
        trackIndex = i;
        positionSec = Math.max(0, Math.floor(rem));
        break;
      }
      rem -= tr.durationSec;
    }
    if (!activeTrack) {
      activeTrack = tracks[0];
      trackIndex = 0;
      positionSec = 0;
    }
  }

  return {
    ok: true,
    version: SERVER_VERSION,
    channelId,
    streamKind: kind,
    continuous24x7: true,
    live: true,
    elapsedTotalSec,
    trackIndex,
    positionSec,
    trackCount: tracks.length,
    activeFile: activeTrack ? path.basename(activeTrack.filePath) : `${kind}-carrier-stream`,
    timestamp: new Date().toISOString()
  };
}

function buildPcmSamplesChunk(channelId = 'sanad-main-wave', seconds = 1, sampleRate = 8000, phaseOffset = 0) {
  const numSamples = Math.max(8000, Math.floor(seconds * sampleRate));
  const pcmBuf = Buffer.alloc(numSamples * 2);
  const chStr = String(channelId || '').toLowerCase();
  const baseFreq = chStr.includes('makkah') || chStr.includes('intl')
    ? 220.0
    : chStr.includes('cairo') || chStr.includes('quran')
      ? 196.0
      : 246.94;

  for (let i = 0; i < numSamples; i += 1) {
    const t = phaseOffset + (i / sampleRate);
    const pulse = 0.65 + 0.35 * Math.sin(2 * Math.PI * 0.5 * t);
    const sampleVal = Math.sin(2 * Math.PI * baseFreq * t) * 0.12 * pulse;
    const pcm = Math.max(-32767, Math.min(32767, Math.floor(sampleVal * 32767)));
    pcmBuf.writeInt16LE(pcm, i * 2);
  }
  return pcmBuf;
}

function buildWavHeader(dataSize = 0x7fffffff, sampleRate = 8000) {
  const buf = Buffer.alloc(44);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataSize, 40);
  return buf;
}

function streamContinuousFallbackWav(channelId, req, res) {
  if (res.headersSent || res.writableEnded) return;
  const canonicalCh = resolveCanonicalRadioChannel(channelId);
  const sampleRate = 8000;
  res.writeHead(200, {
    'Content-Type': 'audio/wav',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'Connection': 'keep-alive'
  });
  res.write(buildWavHeader(0x7ffff000, sampleRate));

  let elapsedSec = 0;
  let closed = false;

  const pushChunk = () => {
    if (closed || res.writableEnded || res.destroyed) return;
    try {
      const chunk = buildPcmSamplesChunk(canonicalCh, 1, sampleRate, elapsedSec);
      elapsedSec += 1;
      res.write(chunk);
    } catch (_) {
      closed = true;
    }
  };

  pushChunk();
  const interval = setInterval(pushChunk, 950);
  if (typeof interval.unref === 'function') interval.unref();

  const cleanup = () => {
    closed = true;
    clearInterval(interval);
  };

  req.on('close', cleanup);
  res.on('close', cleanup);
  res.on('error', cleanup);
}

function streamAudioFileWithOffset(filePath, offsetSec, canonicalCh, req, res) {
  const stat = fs.statSync(filePath);
  const totalBytes = stat.size;
  const mime = getMimeType(filePath);

  if (totalBytes <= 44) {
    throw new Error('EMPTY_AUDIO_FILE');
  }

  const ext = path.extname(filePath).toLowerCase();
  const approxBytesPerSec = ext === '.wav' ? 176400 : 16000;
  const safeSpan = Math.max(1024, totalBytes - 4096);
  const rawOffsetBytes = Math.max(0, Math.floor((Number(offsetSec) || 0) * approxBytesPerSec));
  const startByte = rawOffsetBytes % safeSpan;
  const safeCh = resolveCanonicalRadioChannel(canonicalCh);

  const rangeHeader = req?.headers && req.headers.range;
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
    if (match) {
      const start = match[1] ? Math.max(0, Number(match[1])) : startByte;
      const end = match[2] ? Math.min(totalBytes - 1, Math.max(0, Number(match[2]))) : totalBytes - 1;
      if (start >= totalBytes || start > end) {
        if (!res.headersSent && !res.writableEnded) {
          res.writeHead(416, {
            'Content-Range': `bytes */${totalBytes}`,
            'Cache-Control': 'no-store'
          });
          res.end();
        }
        return;
      }
      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(206, {
          'Content-Type': mime,
          'Content-Length': end - start + 1,
          'Content-Range': `bytes ${start}-${end}/${totalBytes}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store'
        });
      }
      const stream = fs.createReadStream(filePath, { start, end });
      stream.on('error', () => {
        if (!res.headersSent && !res.writableEnded) {
          streamContinuousFallbackWav(safeCh, req, res);
        }
      });
      stream.pipe(res);
      return;
    }
  }

  if (!res.headersSent && !res.writableEnded) {
    res.writeHead(200, {
      'Content-Type': mime,
      'Content-Length': totalBytes - startByte,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-store'
    });
  }
  const stream = fs.createReadStream(filePath, { start: startByte });
  stream.on('error', () => {
    if (!res.headersSent && !res.writableEnded) {
      streamContinuousFallbackWav(safeCh, req, res);
    }
  });
  stream.pipe(res);
}

function createSimProtocolEngine(options = {}) {
  const targetState =
    options.state && typeof options.state === 'object' ? options.state : sharedState;
  const persist = typeof options.saveState === 'function' ? options.saveState : persistState;
  targetState.cards =
    targetState.cards && typeof targetState.cards === 'object' ? targetState.cards : {};

  function generateCardNumber(tier = 'POP') {
    const t = normalizeTierCode(tier);
    const prefix = TIER_PREFIX_MAP[t] || '881';
    const suffixDigits = 8 - prefix.length;
    const minSuffix = Math.pow(10, suffixDigits - 1);
    const maxSuffix = Math.pow(10, suffixDigits);

    for (let i = 0; i < 60; i += 1) {
      const suffix = String(crypto.randomInt(minSuffix, maxSuffix));
      const num = `${prefix}${suffix}`;
      if (CARD_NUMBER_REGEX.test(num) && !targetState.cards[num]) return num;
    }
    for (let i = 0; i < 50; i += 1) {
      const num = `88${String(crypto.randomInt(100000, 1000000))}`;
      if (!targetState.cards[num]) return num;
    }
    return `88${String(Date.now()).slice(-6)}`;
  }

  function generateFourDigitCode() {
    return String(crypto.randomInt(1000, 10000));
  }

  function issueSim({
    tier = 'POP',
    segment = 'STANDARD',
    countryCode = 'YE',
    subscriberName = 'مشترك سند',
    contact = '',
    email = '',
    phone = '',
    channelHint = 'session_instant'
  } = {}) {
    const cleanTier = normalizeTierCode(tier);
    const tierInfo = TIER_LEVEL_MAP[cleanTier] || TIER_LEVEL_MAP.POP;
    const cardNumber = generateCardNumber(cleanTier);
    const cleanContact = String(contact || email || phone || '').trim();
    const record = {
      cardNumber,
      code: '',
      tier: cleanTier,
      priorityRank: tierInfo.rank,
      protocolLevelAr: tierInfo.labelAr,
      segment: String(segment || 'STANDARD').trim().toUpperCase(),
      countryCode: String(countryCode || 'YE').trim().toUpperCase(),
      subscriberName: String(subscriberName || 'مشترك سند').trim(),
      contact: cleanContact,
      email: String(email || '').trim(),
      phone: String(phone || '').trim(),
      status: 'active',
      activated: false,
      permanent: true,
      protocol: 'session-v22',
      version: SERVER_VERSION,
      codeIssuedAt: null,
      codeExpiresAt: 0,
      codeExtensionsCount: 0,
      createdAt: new Date().toISOString()
    };
    issueTimedCodeToCard(record, {
      channelHint,
      ttlMs: OTP_INITIAL_TTL_MS,
      isExtension: false
    });
    targetState.cards[cardNumber] = record;
    persist();
    return record;
  }

  function refreshOtpWindow(cardNumber, { channelHint = 'session_instant', regenerateCode = false } = {}) {
    const cleanCard = normalizeCardNumber(cardNumber);
    const card = targetState.cards[cleanCard];
    if (!card) return null;

    const nowMs = Date.now();
    const nextCode = regenerateCode || !/^\d{4}$/.test(String(card.code || ''))
      ? String(crypto.randomInt(1000, 10000))
      : String(card.code);
    const deliveryChannel = resolveDeliveryChannel(card.contact || card.email || card.phone, channelHint);

    card.code = nextCode;
    card.codeIssuedAt = new Date(nowMs).toISOString();
    card.codeExpiresAt = nowMs + OTP_EXTENSION_TTL_MS;
    card.codeTtlSeconds = Math.floor(OTP_EXTENSION_TTL_MS / 1000);
    card.deliveryChannel = deliveryChannel;
    card.codeExtensionsCount = Number(card.codeExtensionsCount || 0) + 1;

    persist();
    return card;
  }

  function verifyActivation({ cardNumber, code } = {}) {
    const cleanCard = normalizeCardNumber(cardNumber);
    const cleanCode = normalizeActivationCode(code);
    if (!CARD_NUMBER_REGEX.test(cleanCard)) {
      return { ok: false, reason: 'INVALID_FORMAT' };
    }
    const card = targetState.cards[cleanCard];
    if (!card) return { ok: false, reason: 'CARD_NOT_FOUND' };
    if (card.status === 'revoked' || card.status === 'suspended') {
      return { ok: false, reason: 'CARD_INACTIVE' };
    }

    const nowMs = Date.now();
    const expiresAtMs = Number(card.codeExpiresAt) || 0;
    if (expiresAtMs > 0 && nowMs > expiresAtMs) {
      refreshOtpWindow(cleanCard, { channelHint: card.deliveryChannel || 'session_instant', regenerateCode: false });
      return {
        ok: false,
        reason: 'CODE_EXPIRED_EXTENDED',
        expired: true,
        autoExtended: true,
        otpPolicy: buildOtpPolicyMeta(card, nowMs)
      };
    }

    if (!/^\d{4}$/.test(cleanCode) || normalizeActivationCode(card.code) !== cleanCode) {
      return {
        ok: false,
        reason: 'INVALID_CODE',
        otpPolicy: buildOtpPolicyMeta(card, nowMs)
      };
    }

    return {
      ok: true,
      card,
      otpPolicy: buildOtpPolicyMeta(card, nowMs)
    };
  }

  function findCardByContact(rawContact) {
    const target = String(rawContact || '').trim().toLowerCase();
    if (!target) return null;
    const digitsTarget = toAsciiDigits(target).replace(/\D/g, '');
    const allCards = Object.values(targetState.cards || {});
    for (const c of allCards) {
      if (!c || typeof c !== 'object') continue;
      const cEmail = String(c.email || '').trim().toLowerCase();
      const cContact = String(c.contact || '').trim().toLowerCase();
      const cPhoneDigits = toAsciiDigits(String(c.phone || c.contact || '')).replace(/\D/g, '');
      if (target.includes('@') && (cEmail === target || cContact === target)) {
        return c;
      }
      if (digitsTarget && cPhoneDigits && cPhoneDigits === digitsTarget) {
        return c;
      }
    }
    return null;
  }

  return {
    version: SERVER_VERSION,
    cardNumberLength: 8,
    cardPrefix: '88',
    activationCodeLength: 4,
    initialOtpTtlMs: OTP_INITIAL_TTL_MS,
    extensionOtpTtlMs: OTP_EXTENSION_TTL_MS,
    generateCardNumber,
    generateFourDigitCode,
    issueSim,
    refreshOtpWindow,
    verifyActivation,
    findCardByContact
  };
}

const simProtocolEngine = createSimProtocolEngine({
  state: sharedState,
  saveState: persistState
});

function buildPublicStateSnapshot() {
  const cardValues = Object.values(sharedState.cards || {}).filter((c) => c && typeof c === 'object');
  const activeCardsCount = cardValues.filter((c) => c.status !== 'suspended' && c.status !== 'revoked').length;
  return {
    ok: true,
    version: SERVER_VERSION,
    maintenance: sharedState.maintenance || { enabled: false, messageAr: '' },
    messages: Array.isArray(sharedState.messages) ? sharedState.messages.slice(-100) : [],
    calls: Array.isArray(sharedState.voiceCalls) ? sharedState.voiceCalls.slice(-50) : [],
    services: sharedState.services || {},
    smartPoll: sharedState.smartPoll || null,
    radioLive: buildRadioLiveSnapshot('sanad-main-wave'),
    stats: {
      totalCards: cardValues.length,
      activeCards: activeCardsCount,
      wsClients: getWsSocketCount()
    }
  };
}

function sendFileSafely(filePath, res) {
  if (res.headersSent || res.writableEnded) return;
  try {
    const stat = fs.statSync(filePath);
    res.writeHead(res.statusCode && res.statusCode >= 200 ? res.statusCode : 200, {
      'Content-Type': getMimeType(filePath),
      'Content-Length': stat.size,
      'Cache-Control': 'no-store, must-revalidate'
    });
    const stream = fs.createReadStream(filePath);
    stream.on('error', () => {
      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('تعذر قراءة الملف المطلوب');
      }
    });
    stream.pipe(res);
  } catch (_) {
    if (!res.headersSent && !res.writableEnded) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('الملف غير موجود');
    }
  }
}

function registerIconRoutes(targetApp, opts = {}) {
  const rootDir = opts.rootDir || __dirname;
  const fallbackSvg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256">',
    '<rect width="256" height="256" rx="48" fill="#07111e"/>',
    '<circle cx="128" cy="128" r="82" fill="none" stroke="#10b981" stroke-width="10"/>',
    '<text x="128" y="148" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-size="68" font-weight="800">س</text>',
    '</svg>'
  ].join('');

  const iconPaths = [
    '/icon.svg',
    '/favicon.svg',
    '/favicon.ico',
    '/apple-touch-icon.png',
    '/icon-192.png',
    '/icon-512.png',
    '/manifest.json'
  ];

  function serveIcon(pathname, res) {
    if (!iconPaths.includes(pathname)) return false;

    if (pathname === '/manifest.json') {
      const candidates = [
        path.join(rootDir, 'public', 'manifest.json'),
        path.join(rootDir, 'manifest.json')
      ];
      for (const file of candidates) {
        if (fs.existsSync(file) && fs.statSync(file).isFile()) {
          sendFileSafely(file, res);
          return true;
        }
      }
      res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8' });
      res.end(
        JSON.stringify({
          name: 'منظومة سند العالمية -- SANAD',
          short_name: 'سند',
          start_url: '/',
          display: 'standalone',
          background_color: '#07111e',
          theme_color: '#07111e',
          icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }]
        })
      );
      return true;
    }

    const base = path.basename(pathname);
    const fileCandidates = [
      path.join(rootDir, 'public', base),
      path.join(rootDir, base),
      path.join(rootDir, 'icons', base),
      path.join(rootDir, 'assets', base)
    ];

    for (const file of fileCandidates) {
      if (fs.existsSync(file) && fs.statSync(file).isFile()) {
        sendFileSafely(file, res);
        return true;
      }
    }

    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8' });
    res.end(fallbackSvg);
    return true;
  }

  if (targetApp && typeof targetApp.get === 'function') {
    for (const iconPath of iconPaths) {
      targetApp.get(iconPath, (req, res) => {
        serveIcon(iconPath, res);
      });
    }
  }

  return { serveIcon, iconPaths };
}

function createMicroExpressApp() {
  const routes = [];
  const middlewares = [];
  const settings = new Map();

  function addRoute(method, routePath, handler) {
    const pathList = Array.isArray(routePath) ? routePath : [routePath];
    for (const p of pathList) {
      routes.push({
        method: String(method || 'GET').toUpperCase(),
        path: p,
        handler
      });
    }
  }

  function matchRoute(method, pathname) {
    const m = String(method || 'GET').toUpperCase();
    return routes.find((r) => {
      if (r.method !== m && r.method !== 'ALL') return false;
      if (r.path === '*') return true;
      if (r.path === pathname) return true;
      if (r.path.endsWith('/*')) {
        const prefix = r.path.slice(0, -1);
        return pathname.startsWith(prefix);
      }
      return false;
    });
  }

  return {
    disable(key) {
      settings.set(key, false);
    },
    set(key, val) {
      settings.set(key, val);
    },
    use(a, b) {
      if (typeof a === 'function') {
        middlewares.push({ prefix: '/', fn: a });
      } else if (typeof a === 'string' && typeof b === 'function') {
        middlewares.push({ prefix: a, fn: b });
      }
    },
    get(routePath, handler) {
      addRoute('GET', routePath, handler);
    },
    post(routePath, handler) {
      addRoute('POST', routePath, handler);
    },
    async handleHttp(req, res) {
      const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      const pathname = parsedUrl.pathname || '/';
      const method = String(req.method || 'GET').toUpperCase();

      req.query = Object.fromEntries(parsedUrl.searchParams.entries());
      req.path = pathname;

      res.status = (code) => {
        res.statusCode = code;
        return res;
      };
      res.json = (payload) => {
        if (res.headersSent || res.writableEnded) return;
        const body = JSON.stringify(payload);
        res.writeHead(res.statusCode || 200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(body, 'utf8')
        });
        res.end(body);
      };
      res.send = (text) => {
        if (res.headersSent || res.writableEnded) return;
        res.writeHead(res.statusCode || 200, {
          'Content-Type': 'text/html; charset=utf-8'
        });
        res.end(String(text ?? ''));
      };
      res.sendFile = (filePath) => {
        sendFileSafely(filePath, res);
      };

      const chunks = [];
      for await (const chunk of req) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      const rawBody = Buffer.concat(chunks).toString('utf8').trim();
      if (rawBody) {
        try {
          req.body = JSON.parse(rawBody);
        } catch (_) {
          req.body = Object.fromEntries(new URLSearchParams(rawBody).entries());
        }
      } else {
        req.body = {};
      }

      let idx = 0;
      const runMiddlewares = async () => {
        if (idx >= middlewares.length) return true;
        const mw = middlewares[idx++];
        if (!pathname.startsWith(mw.prefix) && mw.prefix !== '/') {
          return runMiddlewares();
        }
        let nextCalled = false;
        await new Promise((resolve) => {
          const next = () => {
            nextCalled = true;
            resolve();
          };
          const out = mw.fn(req, res, next);
          if (out && typeof out.then === 'function') {
            out.then(() => resolve()).catch(() => resolve());
          } else if (res.writableEnded || res.headersSent || mw.fn.length < 3) {
            resolve();
          }
        });
        if (res.writableEnded || res.headersSent) return false;
        if (!nextCalled) return false;
        return runMiddlewares();
      };

      const proceed = await runMiddlewares();
      if (!proceed || res.writableEnded || res.headersSent) return;

      const matched = matchRoute(method, pathname);
      if (matched) {
        await matched.handler(req, res);
        return;
      }

      if (!res.headersSent && !res.writableEnded) {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, message: 'Not Found' }));
      }
    }
  };
}

const app = typeof expressMod === 'function' ? expressMod() : createMicroExpressApp();
const server = http.createServer(
  typeof expressMod === 'function'
    ? app
    : (req, res) => {
        app.handleHttp(req, res).catch((err) => {
          console.error('[SERVER] Request handler error:', err);
          if (!res.headersSent && !res.writableEnded) {
            res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ ok: false, message: 'خطأ داخلي في الخادم' }));
          }
        });
      }
);

server.keepAliveTimeout = 65000;
server.headersTimeout = 70000;

app.disable('x-powered-by');

app.use((req, res, next) => {
  if (!res.headersSent) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-Admin-Secret');
    res.setHeader('X-Sanad-Server-Version', SERVER_VERSION);
  }
  if (String(req.method || '').toUpperCase() === 'OPTIONS') {
    return res.status(204).end();
  }
  return next();
});

if (expressMod && typeof expressMod.json === 'function') {
  app.use(expressMod.json({ limit: '10mb' }));
  app.use(expressMod.urlencoded({ extended: true }));
}

const staticDir = path.join(__dirname, 'public');
const publicRadioDir = path.join(staticDir, 'radio');
const rootRadioDir = path.join(__dirname, 'radio');
const servicesDir = path.join(__dirname, 'services');

function resolveSanadStudioHtml() {
  const candidates = [
    path.join(__dirname, 'sanad-studio.html'),
    path.join(staticDir, 'sanad-studio.html')
  ];
  for (const candidate of candidates) {
    if (isSafeSubPath(__dirname, candidate) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      const stat = fs.statSync(candidate);
      if (stat.size > 0) {
        return candidate;
      }
    }
  }
  return null;
}

function resolvePrimaryIndexHtml() {
  const studioRootDir = path.resolve(__dirname, '..');
  const candidates = [
    path.join(studioRootDir, 'public', 'index.html'),
    path.join(studioRootDir, 'index.html'),
    path.join(staticDir, 'index.html'),
    path.join(__dirname, 'index.html')
  ];
  for (const candidate of candidates) {
    if (!isSafeSubPath(studioRootDir, candidate) && !isSafeSubPath(__dirname, candidate)) {
      continue;
    }
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        const stat = fs.statSync(candidate);
        if (stat.size > 0) {
          return candidate;
        }
      }
    } catch (_) {}
  }
  return null;
}

function serveStaticFileIfExists(pathname, req, res) {
  if (res.headersSent || res.writableEnded) return false;
  const cleanPath = String(pathname || '/');
  if (cleanPath === '/' || cleanPath === '/index.html' || cleanPath.startsWith('/api/')) return false;

  const relParts = cleanPath.replace(/^\/+/, '').split('/').filter(Boolean);
  if (!relParts.length) return false;
  const joinedRel = path.join(...relParts);

  const searchBases = [];
  if (cleanPath === '/syncApi.js') {
    searchBases.push(path.join(servicesDir, 'syncApi.js'));
  }
  if (cleanPath.startsWith('/radio/')) {
    const subRel = path.join(...relParts.slice(1));
    if (subRel) {
      searchBases.push(path.join(publicRadioDir, subRel));
      searchBases.push(path.join(rootRadioDir, subRel));
    }
  }
  searchBases.push(
    path.join(staticDir, joinedRel),
    path.join(__dirname, joinedRel)
  );

  for (const candidate of searchBases) {
    if (!isSafeSubPath(__dirname, candidate)) continue;
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        sendFileSafely(candidate, res);
        return true;
      }
    } catch (_) {}
  }
  return false;
}

registerIconRoutes(app, { rootDir: __dirname, state: sharedState, saveState: persistState });

app.get(['/services/syncApi.js', '/syncApi.js'], (req, res) => {
  const candidates = [
    path.join(servicesDir, 'syncApi.js'),
    path.join(__dirname, 'syncApi.js')
  ];
  for (const candidate of candidates) {
    if (isSafeSubPath(__dirname, candidate) && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return sendFileSafely(candidate, res);
    }
  }
  return res.status(404).send('syncApi.js غير موجود');
});

function sendSanadStudioHtml(req, res) {
  const studioPath = resolveSanadStudioHtml();
  if (studioPath) {
    return res.sendFile(studioPath);
  }
  return res.status(404).send('sanad-studio.html غير موجود أو فارغ');
}

app.get(['/sanad-studio.html', '/sanad-studio', '/studio'], sendSanadStudioHtml);

const unifiedStudioDir = path.join(__dirname, 'sanad-unified-studio');
const unifiedStudioPublicDir = path.join(unifiedStudioDir, 'public');

function serveUnifiedStudioAsset(req, res, next) {
  if (res.headersSent || res.writableEnded) return;
  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(parsedUrl.pathname || '/');
  const match = /^\/(?:studio-v28|sanad-unified-studio|unified-studio)(?:\/(.*))?$/.exec(pathname);
  if (!match) return next();

  const subRel = String(match[1] || '').replace(/^\/+/, '');
  const cleanRel = subRel || 'index.html';

  const candidates = [
    path.join(unifiedStudioPublicDir, cleanRel),
    path.join(unifiedStudioDir, cleanRel)
  ];

  for (const candidate of candidates) {
    if (!isSafeSubPath(__dirname, candidate)) continue;
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return sendFileSafely(candidate, res);
      }
    } catch (_) {}
  }

  const fallbackIndex = path.join(unifiedStudioPublicDir, 'index.html');
  if (isSafeSubPath(__dirname, fallbackIndex) && fs.existsSync(fallbackIndex) && fs.statSync(fallbackIndex).isFile()) {
    return sendFileSafely(fallbackIndex, res);
  }

  return res.status(404).send('منصة عمل سند الموحدة غير متاحة بعد على هذا المسار');
}

app.get(['/studio-v28', '/studio-v28/*', '/sanad-unified-studio', '/sanad-unified-studio/*', '/unified-studio', '/unified-studio/*'], serveUnifiedStudioAsset);

function sendUnifiedClientHtml(req, res) {
  const indexPath = resolvePrimaryIndexHtml();
  if (indexPath) {
    return res.sendFile(indexPath);
  }
  const studioPath = resolveSanadStudioHtml();
  if (studioPath) {
    return res.sendFile(studioPath);
  }
  return res.status(404).send('لا يوجد ملف واجهة HTML متاح حالياً');
}

app.get(
  ['/', '/index.html', '/onboarding', '/onboarding.html', '/client', '/client.html', '/admin', '/admin.html'],
  sendUnifiedClientHtml
);

if (expressMod && typeof expressMod.static === 'function') {
  if (fs.existsSync(publicRadioDir)) {
    app.use('/radio', expressMod.static(publicRadioDir));
  } else if (fs.existsSync(rootRadioDir)) {
    app.use('/radio', expressMod.static(rootRadioDir));
  }
  if (fs.existsSync(staticDir)) {
    app.use(expressMod.static(staticDir, { index: false }));
  }
  for (const modFolder of ['protocol', 'services']) {
    const modPath = path.join(__dirname, modFolder);
    if (fs.existsSync(modPath) && fs.statSync(modPath).isDirectory()) {
      app.use(`/${modFolder}`, expressMod.static(modPath));
    }
  }
} else {
  app.use((req, res, next) => {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (serveStaticFileIfExists(parsedUrl.pathname, req, res)) return;
    return next();
  });
}

app.get('/api/protocol', (req, res) => {
  res.status(200).json({
    ok: true,
    protocol: PROTOCOL_MANIFEST
  });
});

if (radioServerPatch && typeof radioServerPatch.attachSanadRadioToExpress === 'function') {
  radioServerPatch.attachSanadRadioToExpress(app);
} else if (radioServerPatch && typeof radioServerPatch.applyRadioServerPatch === 'function') {
  radioServerPatch.applyRadioServerPatch({
    app,
    server,
    state: sharedState,
    saveState: persistState,
    version: SERVER_VERSION
  });
}

if (radioRoutesMod && typeof radioRoutesMod.attachSanadRadioRoutes === 'function') {
  radioRoutesMod.attachSanadRadioRoutes(app);
}

app.get('/api/radio/channels', (req, res) => {
  const onlySanad = String(req.query?.onlySanad || req.query?.onboarding || '').trim() === '1';
  const publicRadio = getPublicClientRadioSnapshot({ onlySanad });
  res.status(200).json({
    ok: true,
    version: SERVER_VERSION,
    continuous24x7: true,
    channels: publicRadio.channels,
    contractedFrequencies: publicRadio.contractedFrequencies
  });
});

app.get('/api/radio/playlist', (req, res) => {
  const onlySanad = String(req.query?.onlySanad || req.query?.onboarding || '').trim() === '1';
  const ch = resolveCanonicalRadioChannel(req.query?.ch || 'sanad-main-wave');
  const kind = isQuranChannelId(ch) ? 'quran' : 'sanad';
  const publicRadio = getPublicClientRadioSnapshot({ onlySanad });
  const tracks = getActiveRadioTracks(kind).map((t, idx) => ({
    id: `${kind}-track-${idx + 1}`,
    title: path.basename(t.filePath),
    durationSec: t.durationSec,
    url: `/api/radio/stream?ch=${encodeURIComponent(ch)}&idx=${idx}`
  }));
  res.status(200).json({
    ok: true,
    version: SERVER_VERSION,
    continuous24x7: true,
    tracks,
    channels: publicRadio.channels
  });
});

app.get('/api/radio/live-state', (req, res) => {
  const ch = resolveCanonicalRadioChannel(req.query?.ch || 'sanad-main-wave');
  res.status(200).json(buildRadioLiveSnapshot(ch));
});

app.post('/api/radio/playlist', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (Array.isArray(body.tracks)) {
    sharedState.radio.tracks = body.tracks.filter((t) => !isForbiddenSongsChannel(t));
  }
  if (Array.isArray(body.channels)) {
    const filtered = body.channels.filter((c) => !isForbiddenSongsChannel(c));
    sharedState.radio.channels = filtered.length ? filtered : DEFAULT_RADIO_CHANNELS.slice();
    global.SANAD_RADIO_CHANNELS_CACHE = sharedState.radio.channels;
  }
  if (body.resetAnchor) {
    sharedState.radio.broadcastAnchorMs = Date.now();
  }
  sharedState.radio.continuousLoop = true;
  persistState();
  const ch = resolveCanonicalRadioChannel(body.channelId || 'sanad-main-wave');
  res.status(200).json({
    ok: true,
    live: buildRadioLiveSnapshot(ch)
  });
});

app.get('/api/radio/stream', (req, res) => {
  const ch = resolveCanonicalRadioChannel(req.query?.ch || 'sanad-main-wave');
  const kind = isQuranChannelId(ch) ? 'quran' : 'sanad';
  const liveSnap = buildRadioLiveSnapshot(ch);
  const requestedPos = Number(req.query?.pos);
  const offsetSec = Number.isFinite(requestedPos) && requestedPos >= 0 ? requestedPos : liveSnap.positionSec;
  const tracks = getActiveRadioTracks(kind);

  if (tracks.length > 0) {
    const requestedIdx = Number(req.query?.idx);
    let selected = tracks[liveSnap.trackIndex] || tracks[0];
    let rem = offsetSec;

    if (Number.isInteger(requestedIdx) && requestedIdx >= 0 && requestedIdx < tracks.length) {
      selected = tracks[requestedIdx];
      rem = Number.isFinite(requestedPos) && requestedPos >= 0 ? requestedPos : 0;
    } else {
      const cycleSec = tracks.reduce((sum, t) => sum + t.durationSec, 0) || 180;
      let cycleRem = offsetSec % cycleSec;
      for (const tr of tracks) {
        if (cycleRem < tr.durationSec) {
          selected = tr;
          rem = Math.max(0, Math.floor(cycleRem));
          break;
        }
        cycleRem -= tr.durationSec;
      }
    }

    try {
      streamAudioFileWithOffset(selected.filePath, rem, ch, req, res);
      return;
    } catch (_) {}
  }

  streamContinuousFallbackWav(ch, req, res);
});

const radioHeartbeatTimer = setInterval(() => {
  try {
    sharedState.radio.continuousLoop = true;
    sharedState.radio.status = 'active';
    if (!Number.isFinite(Number(sharedState.radio.broadcastAnchorMs)) || Number(sharedState.radio.broadcastAnchorMs) <= 0) {
      sharedState.radio.broadcastAnchorMs = Date.now() - 1000;
    }
  } catch (_) {}
}, 10000);
if (typeof radioHeartbeatTimer.unref === 'function') {
  radioHeartbeatTimer.unref();
}

app.post('/api/onboarding/activate', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const email = String(body.email || '').trim();
  const phone = String(body.phone || '').trim();
  const contact = String(body.contact || email || phone || '').trim();
  if (!contact) {
    return res.status(400).json({ ok: false, error: 'البريد الإلكتروني أو رقم الجوال مطلوب.' });
  }
  const card = simProtocolEngine.issueSim({
    tier: body.tier || 'POP',
    segment: body.segment || 'STANDARD',
    countryCode: body.countryCode || 'YE',
    subscriberName: body.subscriberName || 'مشترك سند',
    contact,
    email,
    phone,
    channelHint: body.channel || body.deliveryChannel || 'session_instant'
  });
  const otpPolicy = buildOtpPolicyMeta(card);
  const dispatchReceipt = {
    sentTo: contact,
    channel: otpPolicy.deliveryChannel,
    channelLabelAr: otpPolicy.channelLabelAr,
    expiresAt: otpPolicy.expiresAt,
    ttlSeconds: otpPolicy.initialSeconds
  };
  appendBounded(sharedState.dispatchLogs, {
    id: `disp-${Date.now()}`,
    cardNumber: card.cardNumber,
    contact,
    deliveryChannel: otpPolicy.deliveryChannel,
    expiresAt: otpPolicy.expiresAt,
    createdAt: new Date().toISOString()
  });
  appendBounded(sharedState.auditLog, {
    action: 'ONBOARDING_CODE_ISSUED_5MIN_V22',
    cardNumber: card.cardNumber,
    contact,
    deliveryChannel: otpPolicy.deliveryChannel,
    expiresAt: otpPolicy.expiresAt,
    at: new Date().toISOString()
  });
  persistState();
  return res.status(200).json({
    ok: true,
    card,
    otpPolicy,
    dispatchReceipt,
    targetScreen: '/'
  });
});

app.post('/api/onboarding/resend-code', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const cardNumber = normalizeCardNumber(body.cardNumber);
  const contact = String(body.contact || '').trim().toLowerCase();
  const channelHint = String(body.channel || body.deliveryChannel || 'session_instant').trim().toLowerCase();

  let card = cardNumber ? sharedState.cards[cardNumber] : null;
  if (!card && contact) {
    card = simProtocolEngine.findCardByContact(contact);
  }

  if (!card) {
    return res.status(404).json({ ok: false, error: 'لم يتم العثور على اشتراك مطابق لإعادة إصدار الكود.' });
  }

  const updated = simProtocolEngine.refreshOtpWindow(card.cardNumber, { channelHint, regenerateCode: true });
  const otpPolicy = buildOtpPolicyMeta(updated);

  appendBounded(sharedState.dispatchLogs, {
    id: `disp-resend-${Date.now()}`,
    cardNumber: updated.cardNumber,
    contact: updated.contact,
    deliveryChannel: otpPolicy.deliveryChannel,
    expiresAt: otpPolicy.expiresAt,
    createdAt: new Date().toISOString()
  });
  persistState();

  return res.status(200).json({
    ok: true,
    messageAr: `تم توليد رمز جلسة جديد صالح لمدة 5 دقائق (${otpPolicy.channelLabelAr}).`,
    card: updated,
    cardNumber: updated.cardNumber,
    deliveryChannel: otpPolicy.deliveryChannel,
    channelLabelAr: otpPolicy.channelLabelAr,
    expiresAt: otpPolicy.expiresAt,
    ttlSeconds: otpPolicy.extensionSeconds,
    otpPolicy
  });
});

app.get('/api/health', (req, res) => {
  const radioReady =
    typeof radioServerPatch?.isRadioReady === 'function'
      ? Boolean(radioServerPatch.isRadioReady())
      : true;

  res.status(200).json({
    status: 'ok',
    ok: true,
    service: 'Sanad AI Server',
    version: SERVER_VERSION,
    radioReady,
    radioLive: buildRadioLiveSnapshot('sanad-main-wave'),
    timestamp: new Date().toISOString()
  });
});

app.get('/api/status', (req, res) => {
  res.status(200).json({
    ok: true,
    version: SERVER_VERSION,
    maintenance: sharedState.maintenance || { enabled: false, messageAr: '' },
    services: sharedState.services || {},
    protocolConfig: {
      exemptCountries: ['YE'],
      hasExemptCountries: true,
      freeCodeNumberGenerationEnabled: true,
      otpInitialSeconds: Math.floor(OTP_INITIAL_TTL_MS / 1000),
      otpExtensionSeconds: Math.floor(OTP_EXTENSION_TTL_MS / 1000),
      autoExtendOnExpiry: true
    }
  });
});

app.get('/api/state', (req, res) => {
  res.status(200).json(buildPublicStateSnapshot());
});

app.post('/api/cards/verify', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const result = simProtocolEngine.verifyActivation({
    cardNumber: body.cardNumber,
    code: body.code
  });
  if (!result.ok) {
    const isExtended = result.reason === 'CODE_EXPIRED_EXTENDED' || Boolean(result.autoExtended);
    return res.status(400).json({
      ok: false,
      reason: result.reason,
      expired: Boolean(result.expired),
      autoExtended: isExtended,
      otpPolicy: result.otpPolicy || null,
      error: isExtended
        ? 'انتهت المهلة الأولى (5 دقائق) وتم تمديد 5 دقائق إضافية تلقائياً؛ أدخل رمز الجلسة لإتمام التأكيد.'
        : 'رقم البطاقة أو رمز التحقق للجلسة غير صحيح.'
    });
  }
  result.card.activated = true;
  persistState();
  return res.status(200).json({
    ok: true,
    card: result.card,
    otpPolicy: result.otpPolicy || null
  });
});

app.post('/api/messages/send', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const attachmentUrl = sanitizeAttachmentUrl(body.attachmentUrl || body.fileUrl);
  const attachmentName = String(body.attachmentName || body.fileName || '').trim().slice(0, 180);
  const attachmentType = String(body.attachmentType || body.fileType || '').trim().slice(0, 100);
  const text = String(body.text || '').trim() || (attachmentUrl ? `ملف مرفق: ${attachmentName || 'ملف'}` : '');

  if (!text) {
    return res.status(400).json({ ok: false, error: 'نص الرسالة مطلوب.' });
  }
  const msg = {
    id: `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    threadId: String(body.threadId || 'general').trim() || 'general',
    senderId: String(body.senderId || 'guest').trim() || 'guest',
    senderName: String(body.senderName || 'مشترك سند').trim() || 'مشترك سند',
    text,
    ...(attachmentUrl ? { attachmentUrl, attachmentName, attachmentType } : {}),
    createdAt: new Date().toISOString()
  };
  appendBounded(sharedState.messages, msg);
  appendBounded(sharedState.auditLog, {
    action: 'MESSAGE_SENT',
    cardNumber: msg.senderId,
    senderId: msg.senderId,
    threadId: msg.threadId,
    at: msg.createdAt
  });
  persistState();
  broadcastWsEvent({ type: 'new_message', message: msg });
  return res.status(200).json({ ok: true, message: msg });
});

app.post('/api/calls/signal', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const fromCard = normalizeCardNumber(body.from || body.fromId || body.cardNumber || 'guest') || String(body.from || 'guest').trim();
  const toCard = normalizeCardNumber(body.to || body.toId || '') || String(body.to || '').trim();
  const signal = {
    type: 'call_signal',
    cardNumber: fromCard,
    from: fromCard,
    fromId: fromCard,
    to: toCard,
    toId: toCard,
    callKind: String(body.callKind || 'audio').trim(),
    action: String(body.action || 'start').trim(),
    timestamp: new Date().toISOString()
  };
  appendBounded(sharedState.voiceCalls, signal);
  appendBounded(sharedState.auditLog, {
    action: 'CALL_SIGNAL',
    cardNumber: fromCard,
    from: fromCard,
    to: toCard,
    callKind: signal.callKind,
    at: signal.timestamp
  });
  persistState();
  broadcastWsEvent(signal);
  return res.status(200).json({ ok: true, signal });
});

app.post('/api/poll/vote', (req, res) => {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const optionId = String(body.optionId || '').trim();
  const poll = sharedState.smartPoll;
  if (!poll || !Array.isArray(poll.options)) {
    return res.status(404).json({ ok: false, error: 'لا يوجد استطلاع نشط.' });
  }
  const opt = poll.options.find((o) => String(o.id) === optionId);
  if (!opt) {
    return res.status(400).json({ ok: false, error: 'خيار التصويت غير موجود.' });
  }
  opt.votes = Number(opt.votes || 0) + 1;
  persistState();
  broadcastWsEvent({ type: 'poll_updated', poll });
  return res.status(200).json({ ok: true, poll });
});

app.get('/api/system-version', (req, res) => {
  res.status(200).json({
    ok: true,
    version: SERVER_VERSION,
    hasUpdate: false,
    noteAr: `منظومة سند متصلة على الإصدار ${SERVER_VERSION}`,
    noteEn: `SANAD system running version ${SERVER_VERSION}`
  });
});

app.get('/api/weather-marine', (req, res) => {
  const countryCode = req.query?.countryCode || 'YE';
  const city = req.query?.city || '';
  if (
    regionMarketWeatherMod &&
    typeof regionMarketWeatherMod.buildComprehensiveWeatherSnapshot === 'function'
  ) {
    const snap = regionMarketWeatherMod.buildComprehensiveWeatherSnapshot({ countryCode, city });
    return res.status(200).json({
      ok: true,
      tempC: snap.temperatureC,
      conditionAr: snap.summary,
      conditionEn: snap.summary,
      ...snap
    });
  }
  return res.status(200).json({
    ok: true,
    version: SERVER_VERSION,
    tempC: 27,
    conditionAr: sharedState.marketAndWeather?.weather || 'أحوال جوية مستقرة',
    conditionEn: 'Stable weather'
  });
});

app.get('/api/prayer-times', (req, res) => {
  const countryCode = req.query?.countryCode || 'YE';
  const city = req.query?.city || '';
  if (
    regionMarketWeatherMod &&
    typeof regionMarketWeatherMod.buildPrayerTimesSnapshot === 'function'
  ) {
    return res.status(200).json({
      ok: true,
      ...regionMarketWeatherMod.buildPrayerTimesSnapshot({ countryCode, city })
    });
  }
  return res.status(200).json({ ok: true, version: SERVER_VERSION, timings: {} });
});

app.get('/api/markets/ticker', (req, res) => {
  if (
    regionMarketWeatherMod &&
    typeof regionMarketWeatherMod.buildGlobalMarketSnapshot === 'function'
  ) {
    return res.status(200).json({
      ok: true,
      ...regionMarketWeatherMod.buildGlobalMarketSnapshot([])
    });
  }
  return res.status(200).json({
    ok: true,
    version: SERVER_VERSION,
    items: sharedState.services?.bourseItems || []
  });
});

app.post('/api/translate', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const text = String(body.text || '').trim();
    const targetLang = String(body.targetLang || body.lang || 'ar').trim().toLowerCase();
    if (!text) {
      return res.status(400).json({ ok: false, error: 'النص المطلوب ترجمته فارغ.' });
    }
    if (supportAgentMod && typeof supportAgentMod.runAssistant === 'function') {
      const trRes = await supportAgentMod.runAssistant({
        mode: 'translate',
        text,
        targetLang
      });
      const translatedText = String(trRes?.translatedText || trRes?.answer || trRes?.reply || '').trim();
      if (translatedText) {
        return res.status(200).json({
          ok: true,
          targetLang,
          translatedText
        });
      }
    }
    return res.status(200).json({
      ok: true,
      targetLang,
      translatedText: text,
      note: 'fallback-passthrough'
    });
  } catch (err) {
    console.error('Translate route error:', err);
    if (!res.headersSent && !res.writableEnded) {
      return res.status(500).json({ ok: false, error: 'تعذر إتمام الترجمة حالياً.' });
    }
  }
});

app.post('/api/ai', async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { prompt, text, lang = 'ar', mode = 'ask', tone = 'ودّي', messages = [] } = body;
    const inputText = String(prompt || text || '').trim();
    if (!inputText) {
      return res.status(400).json({ ok: false, error: 'النص مطلوب' });
    }
    if (supportAgentMod && typeof supportAgentMod.runAssistant === 'function') {
      const aiRes = await supportAgentMod.runAssistant({
        mode,
        text: inputText,
        tone,
        messages
      });
      return res.json({
        ...aiRes,
        reply: aiRes.answer || aiRes.summary || inputText
      });
    }
    return res.json({
      ok: true,
      version: SERVER_VERSION,
      reply: lang === 'en' ? `Received: ${inputText}` : `تم استلام طلبك بنجاح: ${inputText}`
    });
  } catch (err) {
    console.error('AI route error:', err);
    if (!res.headersSent && !res.writableEnded) {
      return res.status(500).json({ ok: false, error: 'خطأ داخلي في الخادم' });
    }
  }
});

app.use(async (req, res, next) => {
  if (res.headersSent || res.writableEnded) return;

  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname || '/';
  const method = String(req.method || 'GET').toUpperCase();
  const query = parsedUrl.searchParams;
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const sendJson = (code, payload) => {
    if (res.headersSent || res.writableEnded) return true;
    res.status(code).json(payload);
    return true;
  };

  try {
    if (pathname.startsWith('/api/admin/') && typeof adminRouteMod?.handleAdminApi === 'function') {
      const handled = await adminRouteMod.handleAdminApi({
        req,
        res,
        pathname,
        method,
        query,
        body,
        sendJson
      });
      if (res.headersSent || res.writableEnded || handled === true) return;
    }

    if (
      pathname.startsWith('/api/client/groups') &&
      typeof groupsRouteMod?.handleGroupsApi === 'function'
    ) {
      const handled = await groupsRouteMod.handleGroupsApi({
        req,
        res,
        pathname,
        method,
        query,
        body,
        sendJson
      });
      if (res.headersSent || res.writableEnded || handled === true) return;
    }

    if (
      pathname.startsWith('/api/client/calls') &&
      typeof callsRouteMod?.handleVoiceCallsApi === 'function'
    ) {
      const handled = await callsRouteMod.handleVoiceCallsApi({
        req,
        res,
        pathname,
        method,
        query,
        body,
        sendJson
      });
      if (res.headersSent || res.writableEnded || handled === true) return;
    }

    if (
      (pathname.startsWith('/api/client/') || pathname.startsWith('/api/session/')) &&
      typeof clientRouteMod?.handleClientApi === 'function'
    ) {
      const handled = await clientRouteMod.handleClientApi({
        req,
        res,
        pathname,
        method,
        query,
        body,
        sendJson
      });
      if (res.headersSent || res.writableEnded || handled === true) return;
    }

    if (typeof apiRequestMod?.handleApiRequest === 'function') {
      const handled = await apiRequestMod.handleApiRequest(req, res, parsedUrl);
      if (res.headersSent || res.writableEnded || handled === true) return;
    }
  } catch (err) {
    console.error('[SERVER] Route delegation error:', err);
    if (!res.headersSent && !res.writableEnded) {
      return res.status(500).json({ ok: false, error: 'خطأ داخلي في معالجة الطلب' });
    }
    return;
  }

  return next();
});

if (wsMod && typeof wsMod.Server === 'function') {
  const wss = new wsMod.Server({ noServer: true });
  const clientsByUser = new Map();
  const allSockets = new Set();

  getWsSocketCount = () => allSockets.size;

  broadcastWsEvent = (payloadObj) => {
    const raw = JSON.stringify(payloadObj);
    for (const sock of allSockets) {
      if (sock && sock.readyState === wsMod.OPEN) {
        try {
          sock.send(raw);
        } catch (_) {}
      }
    }
  };

  server.on('upgrade', (req, socket, head) => {
    const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (parsedUrl.pathname !== '/ws' && parsedUrl.pathname !== '/') return;

    wss.handleUpgrade(req, socket, head, (ws) => {
      let boundUserId = '';
      allSockets.add(ws);

      const cleanupSocket = () => {
        allSockets.delete(ws);
        if (boundUserId && clientsByUser.has(boundUserId)) {
          clientsByUser.get(boundUserId).delete(ws);
          if (clientsByUser.get(boundUserId).size === 0) {
            clientsByUser.delete(boundUserId);
          }
        }
      };

      ws.on('message', (raw) => {
        let data = null;
        try {
          data = JSON.parse(String(raw || ''));
        } catch (_) {
          return;
        }
        if (!data || !data.type) return;

        if (data.type === 'auth') {
          boundUserId = toAsciiDigits(data.userId || '').trim().toLowerCase();
          if (boundUserId) {
            if (!clientsByUser.has(boundUserId)) {
              clientsByUser.set(boundUserId, new Set());
            }
            clientsByUser.get(boundUserId).add(ws);
          }
          return;
        }

        if (data.type === 'presence') {
          const peerId = toAsciiDigits(data.userId || data.fromId || boundUserId)
            .trim()
            .toLowerCase();
          for (const sockets of clientsByUser.values()) {
            for (const peerWs of sockets) {
              if (peerWs !== ws && peerWs.readyState === wsMod.OPEN) {
                try {
                  peerWs.send(
                    JSON.stringify({
                      type: 'presence',
                      userId: peerId,
                      fromId: peerId,
                      online: Boolean(data.online)
                    })
                  );
                } catch (_) {}
              }
            }
          }
          return;
        }

        if (data.type === 'chat_message' && data.message && typeof data.message === 'object') {
          const incomingMsg = Object.assign({}, data.message, {
            id: String(data.message.id || `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`),
            threadId: String(data.message.threadId || 'general').trim() || 'general',
            createdAt: String(data.message.createdAt || new Date().toISOString())
          });
          appendBounded(sharedState.messages, incomingMsg);
          persistState();
          for (const sock of allSockets) {
            if (sock && sock !== ws && sock.readyState === wsMod.OPEN) {
              try {
                sock.send(JSON.stringify({ type: 'chat_message', message: incomingMsg }));
              } catch (_) {}
            }
          }
          return;
        }

        const targetId = toAsciiDigits(data.toId || data.to || '').trim().toLowerCase();
        if (targetId && clientsByUser.has(targetId)) {
          const forwardPayload = JSON.stringify(
            Object.assign({}, data, {
              fromId: toAsciiDigits(data.fromId || data.from || boundUserId).trim().toLowerCase(),
              toId: targetId
            })
          );
          for (const targetWs of clientsByUser.get(targetId)) {
            if (targetWs.readyState === wsMod.OPEN) {
              try {
                targetWs.send(forwardPayload);
              } catch (_) {}
            }
          }
        }
      });

      ws.on('close', cleanupSocket);
      ws.on('error', cleanupSocket);
    });
  });
}

app.get('*', sendUnifiedClientHtml);

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception (kept alive):', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled Rejection (kept alive):', reason);
});

function shutdownGracefully() {
  try {
    clearInterval(radioHeartbeatTimer);
  } catch (_) {}
  try {
    server.close();
  } catch (_) {}
}

process.on('SIGTERM', shutdownGracefully);
process.on('SIGINT', shutdownGracefully);

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`Server running on port ${PORT} (v${SERVER_VERSION}) -- 24/7 Radio Active`);
  });
}

module.exports = {
  app,
  server,
  createSimProtocolEngine,
  registerIconRoutes,
  buildRadioLiveSnapshot,
  simProtocolEngine,
  syncApi: syncApiMod,
  SERVER_VERSION,
  PROTOCOL_MANIFEST
};
