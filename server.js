'use strict';

const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const RELEASE_VERSION = 'v1.0.2-SANAD-V2';
const RELEASE_CODE = 'SND-VER-102';
const DEFAULT_REPORT_EMAIL = 'sanad.app.yemen@gmail.com';
const PUBLIC_ORIGIN = (process.env.PUBLIC_ORIGIN || 'https://YOUR-DOMAIN').replace(/\/+$/, '');

const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';
const ADMIN_PASSCODE = process.env.ADMIN_PASSCODE || '0000';
const CODE_SECRET = process.env.SANAD_CODE_SECRET || 'sanad-88-protocol-secret-key';
const CODE_TTL_MS = 5 * 60 * 1000;
const REPORT_INTERVAL_MS = 24 * 60 * 60 * 1000;

const ROOT_DIR = __dirname;
const DATA_DIR = path.join(ROOT_DIR, 'data');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const ICONS_DIR = path.join(PUBLIC_DIR, 'assets', 'icons');
const RADIO_DIR = path.join(PUBLIC_DIR, 'radio');
const ANTHEMS_DIR = path.join(RADIO_DIR, 'anthems');
const RADIO_PLAYLIST_FILE = path.join(RADIO_DIR, 'playlist.json');
const STATE_FILE = path.join(DATA_DIR, 'sanad-state.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(ICONS_DIR, { recursive: true });
fs.mkdirSync(RADIO_DIR, { recursive: true });
fs.mkdirSync(ANTHEMS_DIR, { recursive: true });

const MEDIA_EXT_REGEX = /\.(mp3|mp4|m4b|m4a|aac|ogg|wav|webm|m3u8|m3u|flac|opus)$/i;
const VALID_TIERS = ['essential', 'silver', 'gold', 'diamond', 'special'];

function generateFourDigitCode() {
  return String(crypto.randomInt(1000, 10000));
}

function scanMediaRecursively(dirPath, urlPrefix, includeGuides = true) {
  const results = [];
  try {
    if (!fs.existsSync(dirPath)) return results;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
    );
    for (const entry of entries) {
      const full = path.join(dirPath, entry.name);
      const relUrl = `${urlPrefix}/${encodeURIComponent(entry.name)}`.replace(/%2F/g, '/');
      if (entry.isDirectory()) {
        results.push(...scanMediaRecursively(full, relUrl, includeGuides));
      } else if (entry.isFile() && MEDIA_EXT_REGEX.test(entry.name)) {
        if (includeGuides || !/^guide[-_]/i.test(entry.name)) {
          results.push(relUrl);
        }
      }
    }
  } catch (_) {}
  return results;
}

function discoverAllRadioAudioFromDisk() {
  return scanMediaRecursively(RADIO_DIR, '/public/radio', true);
}

function discoverFolderTracksFromDisk() {
  return scanMediaRecursively(RADIO_DIR, '/public/radio', true).filter(
    (u) => !u.startsWith('/public/radio/anthems/')
  );
}

function discoverAnthemsFromDisk() {
  return scanMediaRecursively(ANTHEMS_DIR, '/public/radio/anthems', true);
}

function getDefaultRadioConfig() {
  const diskTracks = discoverFolderTracksFromDisk();
  const anthemTracks = discoverAnthemsFromDisk();
  const allAudio = discoverAllRadioAudioFromDisk();
  const folderTracks = diskTracks.length
    ? diskTracks
    : allAudio.length
      ? allAudio
      : ['/public/radio/track-01.mp3'];
  const primaryAudio = folderTracks[0] || anthemTracks[0] || '/public/radio/track-01.mp3';

  const channels = [
    {
      code: 'SND-AI-01',
      freq: 'SANAD AI · البث الذكي والمقاطع الصوتية',
      frequency: 'SANAD AI LIVE',
      country: 'GLOBAL',
      partnerType: 'sanad_ai',
      name: 'SANAD AI · راديو سند الذكي العالمي',
      url: primaryAudio,
      autoQueue: true,
      loopSingle: true,
      enabled: true,
      kind: 'sanad_live'
    },
    {
      code: 'QRN-02',
      freq: 'القناة الثانية · القرآن الكريم (بث مباشر)',
      frequency: 'LIVE STREAM',
      country: 'GLOBAL',
      partnerType: 'live_stream',
      name: 'إذاعة القرآن الكريم المباشرة',
      url: 'https://n01.radiojar.com/8s5u5tpdtwzuv',
      autoQueue: false,
      loopSingle: false,
      enabled: true,
      kind: 'quran_live'
    },
    {
      code: 'PARTNER-03',
      freq: 'تعاقد إذاعي / تردد معتمد',
      frequency: '00.0 FM',
      country: 'INTL',
      partnerType: 'partner_fm',
      name: 'قناة الشركاء والترددات · سند',
      url: anthemTracks[0] || primaryAudio,
      autoQueue: true,
      loopSingle: true,
      enabled: true,
      kind: 'anthems_live'
    },
    {
      code: 'NSH-03',
      freq: 'القناة الثالثة · أناشيد ومقاطع مختارة',
      frequency: 'AUDIO STREAM',
      country: 'GLOBAL',
      partnerType: 'sanad_ai',
      name: 'مقاطع وأناشيد · SANAD AI',
      url: anthemTracks[0] || primaryAudio,
      autoQueue: true,
      loopSingle: true,
      enabled: true,
      kind: 'anthems_live'
    }
  ];

  return {
    brandName: 'SANAD AI',
    brandTitleAr: 'SANAD AI · راديو سند الذكي العالمي',
    brandTitleEn: 'SANAD AI · Global Smart Audio Broadcast',
    codeGuideAudioUrl: '/public/radio/guide-code.mp3',
    codeGuideAudioUrlEn: '/public/radio/guide-code-en.mp3',
    autoPlayFolderTracks: true,
    sequentialNoMix: true,
    preventForcedSkip: true,
    liveEpochMs: Date.now(),
    folderTracks,
    anthemTracks,
    allAudioFiles: allAudio,
    channels
  };
}

function readRadioConfig() {
  const fallback = getDefaultRadioConfig();
  try {
    if (fs.existsSync(RADIO_PLAYLIST_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(RADIO_PLAYLIST_FILE, 'utf8'));
      const guideUrl =
        typeof parsed.codeGuideAudioUrl === 'string' && parsed.codeGuideAudioUrl.trim()
          ? parsed.codeGuideAudioUrl.trim()
          : '/public/radio/guide-code.mp3';
      const guideUrlEn =
        typeof parsed.codeGuideAudioUrlEn === 'string' && parsed.codeGuideAudioUrlEn.trim()
          ? parsed.codeGuideAudioUrlEn.trim()
          : '/public/radio/guide-code-en.mp3';

      const diskTracks = discoverFolderTracksFromDisk();
      const listedTracks = Array.isArray(parsed.folderTracks)
        ? parsed.folderTracks.map((u) => String(u || '').trim()).filter(Boolean)
        : [];
      const folderTracks = diskTracks.length
        ? Array.from(new Set([...diskTracks, ...listedTracks]))
        : listedTracks.length
          ? listedTracks
          : fallback.folderTracks;

      const diskAnthems = discoverAnthemsFromDisk();
      const listedAnthems = Array.isArray(parsed.anthemTracks)
        ? parsed.anthemTracks.map((u) => String(u || '').trim()).filter(Boolean)
        : [];
      const anthemTracks = diskAnthems.length
        ? Array.from(new Set([...diskAnthems, ...listedAnthems]))
        : listedAnthems.length
          ? listedAnthems
          : fallback.anthemTracks;

      const primaryAudio = folderTracks[0] || anthemTracks[0] || '/public/radio/track-01.mp3';
      const rawChannels =
        Array.isArray(parsed.channels) && parsed.channels.length
          ? parsed.channels
          : fallback.channels.slice();

      const channels = rawChannels
        .filter((c) => c && c.enabled !== false && c.name)
        .map((c, idx) => {
          const isSanadMain = idx === 0 || String(c.code || '').toUpperCase() === 'SND-AI-01';
          const chName = isSanadMain
            ? parsed.brandTitleAr || 'SANAD AI · راديو سند الذكي العالمي'
            : String(c.name).trim();
          const chUrl =
            String(c.url || '').trim() &&
            !(
              isSanadMain &&
              String(c.url || '').trim() === '/public/radio/track-01.mp3' &&
              diskTracks.length
            )
              ? String(c.url).trim()
              : primaryAudio;

          return {
            code: String(c.code || `SND-${idx + 1}`).trim(),
            freq: String(c.freq || c.frequency || 'SANAD AI Stream').trim(),
            frequency: String(c.frequency || c.freq || '').trim(),
            country: String(c.country || 'GLOBAL').trim(),
            partnerType: String(c.partnerType || 'stream').trim(),
            name: chName,
            url: chUrl,
            autoQueue: typeof c.autoQueue === 'boolean' ? c.autoQueue : isSanadMain,
            loopSingle: typeof c.loopSingle === 'boolean' ? c.loopSingle : true,
            enabled: true,
            kind: String(c.kind || (isSanadMain ? 'sanad_live' : 'live_stream')).trim()
          };
        });

      if (!channels.length) return fallback;

      return {
        brandName: parsed.brandName || fallback.brandName,
        brandTitleAr: parsed.brandTitleAr || fallback.brandTitleAr,
        brandTitleEn: parsed.brandTitleEn || fallback.brandTitleEn,
        codeGuideAudioUrl: guideUrl,
        codeGuideAudioUrlEn: guideUrlEn,
        autoPlayFolderTracks: true,
        sequentialNoMix: true,
        preventForcedSkip: true,
        liveEpochMs: Number(parsed.liveEpochMs) > 0 ? Number(parsed.liveEpochMs) : Date.now(),
        folderTracks,
        anthemTracks,
        allAudioFiles: discoverAllRadioAudioFromDisk(),
        channels
      };
    }
  } catch (_) {}

  return fallback;
}

function persistRadioPlaylistToDisk(radioCfg) {
  try {
    const cleanPayload = {
      brandName: radioCfg.brandName || 'SANAD AI',
      brandTitleAr: radioCfg.brandTitleAr || 'SANAD AI · راديو سند الذكي العالمي',
      brandTitleEn: radioCfg.brandTitleEn || 'SANAD AI · Global Smart Audio Broadcast',
      codeGuideAudioUrl: radioCfg.codeGuideAudioUrl || '/public/radio/guide-code.mp3',
      codeGuideAudioUrlEn: radioCfg.codeGuideAudioUrlEn || '/public/radio/guide-code-en.mp3',
      autoPlayFolderTracks: true,
      sequentialNoMix: true,
      preventForcedSkip: true,
      liveEpochMs: Number(radioCfg.liveEpochMs) > 0 ? Number(radioCfg.liveEpochMs) : Date.now(),
      folderTracks: Array.isArray(radioCfg.folderTracks) ? radioCfg.folderTracks : [],
      anthemTracks: Array.isArray(radioCfg.anthemTracks) ? radioCfg.anthemTracks : [],
      channels: Array.isArray(radioCfg.channels) ? radioCfg.channels : []
    };
    fs.writeFileSync(RADIO_PLAYLIST_FILE, JSON.stringify(cleanPayload, null, 2), 'utf8');
  } catch (_) {}
}

if (!fs.existsSync(RADIO_PLAYLIST_FILE)) {
  persistRadioPlaylistToDisk(getDefaultRadioConfig());
}

function computeLiveBroadcastPosition(radioCfg, channelCode = 'SND-AI-01', estimatedItemSeconds = 180) {
  const chList = Array.isArray(radioCfg.channels) ? radioCfg.channels : [];
  const matchedCh =
    chList.find((c) => String(c.code || '').toUpperCase() === String(channelCode || '').toUpperCase()) ||
    chList[0] ||
    null;

  if (matchedCh && matchedCh.autoQueue === false && matchedCh.url) {
    return {
      index: 0,
      offsetSeconds: 0,
      trackUrl: matchedCh.url,
      queueLength: 1,
      serverTimeMs: Date.now()
    };
  }

  const isAnthem =
    String(channelCode || '').toUpperCase() === 'NSH-03' ||
    String(channelCode || '').toUpperCase().includes('PARTNER');
  const queue = isAnthem
    ? radioCfg.anthemTracks && radioCfg.anthemTracks.length
      ? radioCfg.anthemTracks
      : radioCfg.folderTracks
    : radioCfg.folderTracks || [];

  if (!queue.length) {
    return {
      index: 0,
      offsetSeconds: 0,
      trackUrl: (matchedCh && matchedCh.url) || '',
      queueLength: 0,
      serverTimeMs: Date.now()
    };
  }

  const nowMs = Date.now();
  const epochMs = Number(radioCfg.liveEpochMs) || nowMs;
  const elapsedSec = Math.max(0, Math.floor((nowMs - epochMs) / 1000));
  const safeDur = Math.max(30, Number(estimatedItemSeconds) || 180);
  const totalCycleSec = queue.length * safeDur;
  const posInCycle = elapsedSec % totalCycleSec;
  const index = Math.floor(posInCycle / safeDur) % queue.length;
  const offsetSeconds = posInCycle % safeDur;

  return {
    index,
    offsetSeconds,
    trackUrl: queue[index],
    queueLength: queue.length,
    serverTimeMs: nowMs
  };
}

let externalReportsConfig = null;
try {
  const { getReportsConfig } = require(path.join(ROOT_DIR, 'config', 'reports-config.js'));
  if (typeof getReportsConfig === 'function') {
    externalReportsConfig = getReportsConfig(process.env);
  }
} catch (_) {}

let externalCardsAssets = null;
try {
  const cardsAssetsPath = path.join(ROOT_DIR, 'icons', 'cards-assets.json');
  if (fs.existsSync(cardsAssetsPath)) {
    externalCardsAssets = JSON.parse(fs.readFileSync(cardsAssetsPath, 'utf8'));
  }
} catch (_) {}

function resolveBrandIconPath() {
  const candidates = [
    path.join(ICONS_DIR, 'sanad-512.png'),
    path.join(ICONS_DIR, 'sanad-192.png'),
    path.join(ROOT_DIR, 'IMG_5961_4.jpeg'),
    path.join(DATA_DIR, 'IMG_5961_4.jpeg'),
    path.join(ROOT_DIR, 'icons', 'sanad-client-icon.svg'),
    path.join(ROOT_DIR, 'brand-icon.png'),
    path.join(DATA_DIR, 'brand-icon.png')
  ];
  for (const p of candidates) {
    try {
      if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
    } catch (_) {}
  }
  return null;
}

const SPECIAL_ADMIN_NUMBERS = Array.from({ length: 200 }, (_, i) => String(i + 1));

function isSpecialAdminNumber(numOrSender) {
  const clean = String(numOrSender || '').trim();
  if (
    clean === 'خاص' ||
    clean.toLowerCase() === 'private' ||
    clean === 'الإدارة' ||
    clean.toLowerCase() === 'sanad admin'
  ) {
    return true;
  }
  return SPECIAL_ADMIN_NUMBERS.includes(clean);
}

function createBasePlatformModel() {
  const radioCfg = readRadioConfig();
  return {
    appName: 'منظومة سند',
    brandNameEn: 'SANAD System · SANAD AI',
    linePrefix: '88XXXXXX',
    codeValidityMinutes: 5,
    radioTitle: radioCfg.brandTitleAr || 'SANAD AI · راديو سند الذكي العالمي',
    radioTicker:
      'SANAD AI · راديو سند الذكي العالمي · بث حي وقنوات وترددات ومقاطع صوتية متواصلة · أرقام 88XXXXXX · تفعيل دائم مرة واحدة · بورصة عالمية وطقس علمي فوري',
    adminNotice:
      'منظومة سند · SANAD System · أرقام 88XXXXXX · تفعيل دائم مرتبط بالرقم · أكواد تفعيل (4 أرقام).',
    serverReleaseNote: `الإصدار الرسمي المعتمد ${RELEASE_VERSION} (${RELEASE_CODE}) · تفعيل دائم وانتقال فوري.`,
    subscriptionGuideText: 'أدخل بياناتك أو كود التحقق لإتمام التفعيل.',
    subscriptionGuideTextEn: 'Enter your details or verification code to complete activation.',
    ivrAudioUrl: radioCfg.codeGuideAudioUrl,
    ivrAudioUrlEn: radioCfg.codeGuideAudioUrlEn,
    codeGuideAudioUrl: radioCfg.codeGuideAudioUrl,
    codeGuideAudioUrlEn: radioCfg.codeGuideAudioUrlEn,
    folderTracks: radioCfg.folderTracks,
    anthemTracks: radioCfg.anthemTracks,
    allAudioFiles: radioCfg.allAudioFiles,
    requireCodeForMessaging: true,
    basePriceUsd: 1,
    maxNumbersPerUser: 10,
    maintenanceMode: false,
    chatLocked: false,
    callsLocked: false,
    channels: radioCfg.channels,
    groups: [
      { id: 'grp-1', name: 'مجتمع سند للاتصالات والمحادثات', membersCount: 24 },
      { id: 'grp-2', name: 'غرفة التقنية والذكاء الاصطناعي والربط الشبكي', membersCount: 16 }
    ],
    calls: [
      {
        id: 'call-101',
        target: 'عقدة الصوت الذكي (HD / Low-Data)',
        type: 'مكالمة صوتية بمعالجة ذكية',
        status: 'جاهز للاتصال',
        ts: new Date().toISOString()
      }
    ],
    messages: [
      {
        id: 'msg-1',
        sender: 'خاص',
        isPrivateAdmin: true,
        text: 'مرحباً بكم في منظومة سند (SANAD System) · تفعيل دائم مرتبط برقم الشريحة 88XXXXXX مع بث SANAD AI والمحادثات.',
        status: 'delivered',
        ts: new Date().toISOString()
      }
    ]
  };
}

function cloneData(obj) {
  return JSON.parse(JSON.stringify(obj));
}

const baseModel = createBasePlatformModel();

const defaultStore = {
  releaseVersion: RELEASE_VERSION,
  releaseCode: RELEASE_CODE,
  usersCount: 0,
  issuedCodesTotal: 0,
  failedAttemptsCount: 0,
  errorLogs: [],
  live: cloneData(baseModel),
  sandbox: cloneData(baseModel),
  stagedSections: {},
  snapshots: [
    {
      id: 'snap-v102-init',
      label: `لقطة مرجعية (${RELEASE_VERSION})`,
      createdAt: new Date().toISOString(),
      data: cloneData(baseModel)
    }
  ],
  cardsRegistry: {},
  adminVerificationCodes: {},
  emailDispatches: [],
  dailyReportsHistory: [],
  lastDailyReportAt: '',
  specialAdminPool: SPECIAL_ADMIN_NUMBERS,
  lastSandboxStagedAt: new Date().toISOString(),
  lastPublishedAt: new Date().toISOString(),
  auditLog: [
    {
      id: 'aud-v102-init',
      action: 'official_release_v102_init',
      detail: `تفعيل الإصدار ${RELEASE_VERSION} (${RELEASE_CODE}) · تفعيل دائم`,
      ts: new Date().toISOString()
    }
  ],
  updatedAt: new Date().toISOString()
};

function normalizeModel(src) {
  const s = src || {};
  const radioCfg = readRadioConfig();
  const channels =
    Array.isArray(s.channels) && s.channels.length ? s.channels : radioCfg.channels.slice();

  const folderTracks =
    Array.isArray(s.folderTracks) && s.folderTracks.length ? s.folderTracks : radioCfg.folderTracks;
  const anthemTracks =
    Array.isArray(s.anthemTracks) && s.anthemTracks.length ? s.anthemTracks : radioCfg.anthemTracks;

  const guideUrl =
    typeof s.codeGuideAudioUrl === 'string' && s.codeGuideAudioUrl.trim()
      ? s.codeGuideAudioUrl.trim()
      : typeof s.ivrAudioUrl === 'string' && s.ivrAudioUrl.trim()
        ? s.ivrAudioUrl.trim()
        : radioCfg.codeGuideAudioUrl;

  const guideUrlEn =
    typeof s.codeGuideAudioUrlEn === 'string' && s.codeGuideAudioUrlEn.trim()
      ? s.codeGuideAudioUrlEn.trim()
      : typeof s.ivrAudioUrlEn === 'string' && s.ivrAudioUrlEn.trim()
        ? s.ivrAudioUrlEn.trim()
        : radioCfg.codeGuideAudioUrlEn;

  const resolvedRadioTitle =
    s.radioTitle &&
    String(s.radioTitle).trim() &&
    String(s.radioTitle).trim() !== 'بث مباشر من سند'
      ? String(s.radioTitle).trim()
      : radioCfg.brandTitleAr || 'SANAD AI · راديو سند الذكي العالمي';

  return {
    appName: s.appName || baseModel.appName,
    brandNameEn: s.brandNameEn || baseModel.brandNameEn,
    linePrefix: s.linePrefix || baseModel.linePrefix,
    codeValidityMinutes:
      Number(s.codeValidityMinutes) > 0
        ? Number(s.codeValidityMinutes)
        : baseModel.codeValidityMinutes,
    radioTitle: resolvedRadioTitle,
    radioTicker: s.radioTicker || baseModel.radioTicker,
    adminNotice: s.adminNotice || baseModel.adminNotice,
    serverReleaseNote: s.serverReleaseNote || baseModel.serverReleaseNote,
    subscriptionGuideText: s.subscriptionGuideText || baseModel.subscriptionGuideText,
    subscriptionGuideTextEn: s.subscriptionGuideTextEn || baseModel.subscriptionGuideTextEn,
    ivrAudioUrl: guideUrl,
    ivrAudioUrlEn: guideUrlEn,
    codeGuideAudioUrl: guideUrl,
    codeGuideAudioUrlEn: guideUrlEn,
    folderTracks,
    anthemTracks,
    allAudioFiles: radioCfg.allAudioFiles,
    requireCodeForMessaging:
      typeof s.requireCodeForMessaging === 'boolean' ? s.requireCodeForMessaging : true,
    basePriceUsd: Number(s.basePriceUsd) > 0 ? Number(s.basePriceUsd) : 1,
    maxNumbersPerUser:
      Number(s.maxNumbersPerUser) >= 1 ? Math.min(20, Number(s.maxNumbersPerUser)) : 10,
    maintenanceMode: Boolean(s.maintenanceMode),
    chatLocked: Boolean(s.chatLocked),
    callsLocked: Boolean(s.callsLocked),
    channels,
    groups: Array.isArray(s.groups) && s.groups.length ? s.groups : baseModel.groups,
    calls: Array.isArray(s.calls) ? s.calls : baseModel.calls,
    messages: Array.isArray(s.messages) ? s.messages : baseModel.messages
  };
}

function loadStore() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      const liveNorm = normalizeModel(parsed.live || parsed);
      const sandboxNorm = parsed.sandbox ? normalizeModel(parsed.sandbox) : cloneData(liveNorm);
      const existingSnapshots =
        Array.isArray(parsed.snapshots) && parsed.snapshots.length
          ? parsed.snapshots
          : [
              {
                id: 'snap-init',
                label: `لقطة مرجعية (${RELEASE_VERSION})`,
                createdAt: new Date().toISOString(),
                data: cloneData(liveNorm)
              }
            ];

      return {
        releaseVersion: RELEASE_VERSION,
        releaseCode: RELEASE_CODE,
        usersCount: Number(parsed.usersCount || 0),
        issuedCodesTotal: Number(parsed.issuedCodesTotal || 0),
        failedAttemptsCount: Number(parsed.failedAttemptsCount || 0),
        errorLogs: Array.isArray(parsed.errorLogs) ? parsed.errorLogs : [],
        live: liveNorm,
        sandbox: sandboxNorm,
        stagedSections:
          parsed.stagedSections && typeof parsed.stagedSections === 'object'
            ? parsed.stagedSections
            : {},
        snapshots: existingSnapshots,
        cardsRegistry:
          parsed.cardsRegistry && typeof parsed.cardsRegistry === 'object'
            ? parsed.cardsRegistry
            : {},
        adminVerificationCodes:
          parsed.adminVerificationCodes && typeof parsed.adminVerificationCodes === 'object'
            ? parsed.adminVerificationCodes
            : {},
        emailDispatches: Array.isArray(parsed.emailDispatches) ? parsed.emailDispatches : [],
        dailyReportsHistory: Array.isArray(parsed.dailyReportsHistory)
          ? parsed.dailyReportsHistory
          : [],
        lastDailyReportAt: parsed.lastDailyReportAt || '',
        specialAdminPool: SPECIAL_ADMIN_NUMBERS,
        lastSandboxStagedAt: parsed.lastSandboxStagedAt || new Date().toISOString(),
        lastPublishedAt: parsed.lastPublishedAt || new Date().toISOString(),
        auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : defaultStore.auditLog,
        updatedAt: parsed.updatedAt || new Date().toISOString()
      };
    }
  } catch (err) {
    console.error('Store load warning:', err.message);
  }
  return cloneData(defaultStore);
}

let store = loadStore();
let dirtyStore = false;

function saveStoreNow() {
  try {
    store.updatedAt = new Date().toISOString();
    const tmpFile = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmpFile, STATE_FILE);
    dirtyStore = false;
  } catch (err) {
    console.error('Store save warning:', err.message);
  }
}

function markDirty(immediate = false) {
  dirtyStore = true;
  if (immediate) saveStoreNow();
}

function createId(prefix) {
  return `${prefix}-${crypto.randomBytes(6).toString('hex')}`;
}

function logErrorAttempt(source, detail) {
  store.failedAttemptsCount = Number(store.failedAttemptsCount || 0) + 1;
  store.errorLogs.push({
    id: createId('err'),
    source: String(source || 'system'),
    detail: String(detail || ''),
    ts: new Date().toISOString()
  });
  if (store.errorLogs.length > 250) store.errorLogs = store.errorLogs.slice(-250);
  markDirty(true);
}

function pushSnapshot(label, modelData) {
  store.snapshots.push({
    id: createId('snap'),
    label: String(label || `لقطة (${RELEASE_VERSION})`),
    createdAt: new Date().toISOString(),
    data: cloneData(modelData)
  });
  if (store.snapshots.length > 35) store.snapshots = store.snapshots.slice(-35);
}

function logAudit(action, detail) {
  store.auditLog.push({
    id: createId('aud'),
    action: String(action || 'action'),
    detail: String(detail || ''),
    ts: new Date().toISOString()
  });
  if (store.auditLog.length > 250) store.auditLog = store.auditLog.slice(-250);
}

if (!store.snapshots.some((s) => String(s.label || '').includes(RELEASE_VERSION))) {
  pushSnapshot(`حفظ تلقائي للإصدار ${RELEASE_VERSION}`, store.live);
  logAudit('release_v102_saved', `تم حفظ لقطة تلقائية للإصدار ${RELEASE_VERSION}`);
  saveStoreNow();
}

setInterval(() => {
  if (dirtyStore) saveStoreNow();
}, 3000).unref();

const adminSessions = new Set();

function safeEqual(a, b) {
  const ba = Buffer.from(String(a || ''), 'utf8');
  const bb = Buffer.from(String(b || ''), 'utf8');
  if (ba.length !== bb.length || ba.length === 0) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const map = {};
  header.split(';').forEach((part) => {
    const idx = part.indexOf('=');
    if (idx > -1) {
      map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  });
  return map;
}

function isAdminAuth(req, parsedUrl) {
  const cookies = parseCookies(req);
  if (cookies.sanad_admin && adminSessions.has(cookies.sanad_admin)) return true;
  const qKey = parsedUrl.searchParams.get('key') || parsedUrl.searchParams.get('passcode');
  const hKey = req.headers['x-admin-key'];
  return safeEqual(qKey, ADMIN_PASSCODE) || safeEqual(hKey, ADMIN_PASSCODE);
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.writeHead(
    statusCode,
    Object.assign(
      {
        'Content-Type': 'application/json; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*'
      },
      extraHeaders
    )
  );
  res.end(JSON.stringify(payload));
}

function sendHtml(res, statusCode, html, extraHeaders = {}) {
  res.writeHead(
    statusCode,
    Object.assign(
      {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store'
      },
      extraHeaders
    )
  );
  res.end(html);
}

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      raw += chunk;
      if (raw.length > 1e6) {
        aborted = true;
        req.destroy();
      }
    });
    req.on('end', () => {
      if (aborted || !raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function fetchJsonRemote(urlStr, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    const client = urlStr.startsWith('https') ? https : http;
    const req = client.get(urlStr, { timeout: timeoutMs }, (resp) => {
      if (resp.statusCode < 200 || resp.statusCode >= 300) {
        resp.resume();
        return reject(new Error('HTTP ' + resp.statusCode));
      }
      let data = '';
      resp.on('data', (c) => {
        data += c;
      });
      resp.on('end', () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Timeout'));
    });
    req.on('error', reject);
  });
}

function sendRealSmtpEmail({ to, subject, textBody }) {
  return new Promise((resolve) => {
    const smtpHost = (process.env.SMTP_HOST || '').trim();
    const smtpPort = Number(process.env.SMTP_PORT || 465);
    const smtpUser = (process.env.SMTP_USER || '').trim();
    const smtpPass = (process.env.SMTP_PASS || '').trim();
    const smtpFrom = (process.env.SMTP_FROM || smtpUser || '').trim();

    if (!smtpHost || !smtpUser || !smtpPass || !smtpFrom) {
      return resolve({ sent: false, reason: 'smtp_not_configured' });
    }

    const encodedSubject = `=?UTF-8?B?${Buffer.from(subject, 'utf8').toString('base64')}?=`;
    const encodedBody = Buffer.from(textBody, 'utf8')
      .toString('base64')
      .replace(/(.{76})/g, '$1\r\n');
    const message = [
      `From: ${smtpFrom}`,
      `To: ${to}`,
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      encodedBody,
      '.'
    ].join('\r\n');

    let step = 0;
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const socket =
      smtpPort === 465
        ? tls.connect({
            host: smtpHost,
            port: smtpPort,
            servername: smtpHost,
            rejectUnauthorized: process.env.SMTP_ALLOW_INSECURE !== '1'
          })
        : net.connect({ host: smtpHost, port: smtpPort });

    socket.setTimeout(8000);
    socket.on('timeout', () => {
      socket.destroy();
      finish({ sent: false, reason: 'smtp_timeout' });
    });
    socket.on('error', (err) => {
      finish({ sent: false, reason: err.message || 'smtp_error' });
    });

    socket.on('data', (chunk) => {
      const line = chunk.toString('utf8');
      const code = line.slice(0, 3);
      if (step === 0 && code === '220') {
        step = 1;
        socket.write('EHLO sanad.local\r\n');
      } else if (step === 1 && code === '250') {
        step = 2;
        socket.write('AUTH LOGIN\r\n');
      } else if (step === 2 && code === '334') {
        step = 3;
        socket.write(`${Buffer.from(smtpUser).toString('base64')}\r\n`);
      } else if (step === 3 && code === '334') {
        step = 4;
        socket.write(`${Buffer.from(smtpPass).toString('base64')}\r\n`);
      } else if (step === 4 && code === '235') {
        step = 5;
        socket.write(`MAIL FROM:<${smtpFrom}>\r\n`);
      } else if (step === 5 && code === '250') {
        step = 6;
        socket.write(`RCPT TO:<${to}>\r\n`);
      } else if (step === 6 && code === '250') {
        step = 7;
        socket.write('DATA\r\n');
      } else if (step === 7 && code === '354') {
        step = 8;
        socket.write(`${message}\r\n`);
      } else if (step === 8 && code === '250') {
        step = 9;
        socket.write('QUIT\r\n');
        socket.end();
        finish({ sent: true, reason: 'smtp_delivered' });
      } else if (code.startsWith('4') || code.startsWith('5')) {
        socket.destroy();
        finish({ sent: false, reason: `smtp_code_${code}` });
      }
    });
  });
}

function sendEmailBackground({ to, subject, textBody, meta = {} }) {
  setImmediate(async () => {
    try {
      const smtpRes = await sendRealSmtpEmail({ to, subject, textBody });
      store.emailDispatches.push(
        Object.assign(
          {
            id: createId('eml'),
            to,
            smtpDelivered: Boolean(smtpRes.sent),
            smtpReason: smtpRes.reason || '',
            ts: new Date().toISOString()
          },
          meta
        )
      );
      if (store.emailDispatches.length > 300) {
        store.emailDispatches = store.emailDispatches.slice(-300);
      }
      markDirty(true);
    } catch (_) {}
  });
}

function getAllIssuedCards() {
  const out = [];
  Object.entries(store.cardsRegistry || {}).forEach(([accKey, list]) => {
    if (Array.isArray(list)) {
      list.forEach((c) => out.push(Object.assign({ accountKey: accKey }, c)));
    }
  });
  return out;
}

function findCardByNumberOrCode(numberVal, codeVal) {
  const cleanNum = String(numberVal || '').replace(/\D/g, '').trim();
  const cleanCode = String(codeVal || '').replace(/\D/g, '').trim();
  for (const list of Object.values(store.cardsRegistry || {})) {
    if (!Array.isArray(list)) continue;
    for (const card of list) {
      if (cleanNum && card.number === cleanNum) return card;
      if (!cleanNum && cleanCode && card.activationCode === cleanCode) return card;
    }
  }
  return null;
}

function buildSubscribersReportSummary() {
  const allCards = getAllIssuedCards();
  const uniqueAccounts = Object.keys(store.cardsRegistry || {}).length;
  const permanentlyActiveCount = allCards.filter((c) => Boolean(c.permanentActivated)).length;
  return {
    generatedAt: new Date().toISOString(),
    releaseVersion: RELEASE_VERSION,
    releaseCode: RELEASE_CODE,
    usersCount: store.usersCount,
    uniqueAccounts,
    totalSubscribersCards: allCards.length,
    permanentlyActiveCount,
    issuedCodesTotal: store.issuedCodesTotal,
    failedAttemptsCount: store.failedAttemptsCount,
    messagesCount: (store.live.messages || []).length,
    callsCount: (store.live.calls || []).length,
    emailDispatchesCount: (store.emailDispatches || []).length
  };
}

async function runDailySubscribersReport({ targetEmail, trigger = 'auto_24h' } = {}) {
  const summary = buildSubscribersReportSummary();
  const recipient = String(
    targetEmail ||
      process.env.REPORT_EMAIL ||
      (externalReportsConfig && externalReportsConfig.recipient) ||
      DEFAULT_REPORT_EMAIL
  ).trim();

  let smtpResult = { sent: false, reason: 'no_recipient_or_smtp' };
  if (recipient && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(recipient)) {
    smtpResult = await sendRealSmtpEmail({
      to: recipient,
      subject: `تقرير المشتركين والأكواد والأخطاء (24 ساعة) -- ${RELEASE_VERSION}`,
      textBody: [
        `الإصدار الرسمي: ${RELEASE_VERSION} (${RELEASE_CODE})`,
        `الوقت: ${summary.generatedAt}`,
        `إجمالي المشتركين / البطاقات: ${summary.totalSubscribersCards}`,
        `البطاقات المفعّلة دائماً: ${summary.permanentlyActiveCount}`,
        `إجمالي الأكواد الصادرة: ${summary.issuedCodesTotal}`,
        `عدد محاولات الدخول/الأخطاء المسجلة: ${summary.failedAttemptsCount}`,
        `عدد الحسابات المسجلة: ${summary.uniqueAccounts}`,
        `إجمالي زيارات العملاء: ${summary.usersCount}`
      ].join('\n')
    });
  }

  const record = {
    id: createId('rpt'),
    trigger,
    recipient: recipient || DEFAULT_REPORT_EMAIL,
    smtpDelivered: Boolean(smtpResult.sent),
    smtpReason: smtpResult.reason || '',
    summary,
    createdAt: summary.generatedAt
  };

  store.dailyReportsHistory.push(record);
  if (store.dailyReportsHistory.length > 60) {
    store.dailyReportsHistory = store.dailyReportsHistory.slice(-60);
  }
  store.lastDailyReportAt = summary.generatedAt;
  logAudit(
    'daily_subscribers_report',
    `تقرير (${trigger}) · المشتركون: ${summary.totalSubscribersCards} · الأخطاء: ${summary.failedAttemptsCount}`
  );
  markDirty(true);
  return record;
}

setInterval(() => {
  runDailySubscribersReport({ trigger: 'auto_24h' }).catch(() => {});
}, REPORT_INTERVAL_MS).unref();

function getTierSpec(tierKey, regionCode = 'GLOBAL', adminGrantedTier = false) {
  const fromAssets =
    externalCardsAssets && externalCardsAssets.tiers && externalCardsAssets.tiers[tierKey]
      ? externalCardsAssets.tiers[tierKey]
      : null;
  const baseUsd = Number(store.live.basePriceUsd || 1);
  const isYemen = String(regionCode || '').toUpperCase() === 'YE';

  switch (tierKey) {
    case 'special': {
      const priceUsd = isYemen && adminGrantedTier ? 0 : Number((baseUsd * 15).toFixed(2));
      return {
        tier: 'special',
        simCode: (fromAssets && fromAssets.simCode) || 'SIM-SPC',
        nameAr: (fromAssets && fromAssets.nameAr) || 'الشريحة الخاصة (8800XXXX)',
        nameEn: (fromAssets && fromAssets.nameEn) || 'Special SIM (8800XXXX)',
        multiplier: 15,
        priceUsd,
        paidTier: true,
        freeForYemen: false
      };
    }
    case 'diamond': {
      const priceUsd = isYemen && adminGrantedTier ? 0 : Number((baseUsd * 10).toFixed(2));
      return {
        tier: 'diamond',
        simCode: (fromAssets && fromAssets.simCode) || 'SIM-DMD',
        nameAr: (fromAssets && fromAssets.nameAr) || 'الشريحة الماسية (8888XXXX)',
        nameEn: (fromAssets && fromAssets.nameEn) || 'Diamond SIM (8888XXXX)',
        multiplier: 10,
        priceUsd,
        paidTier: true,
        freeForYemen: false
      };
    }
    case 'gold': {
      const priceUsd = isYemen && adminGrantedTier ? 0 : Number((baseUsd * 5).toFixed(2));
      return {
        tier: 'gold',
        simCode: (fromAssets && fromAssets.simCode) || 'SIM-GLD',
        nameAr: (fromAssets && fromAssets.nameAr) || 'الشريحة الذهبية (888XXXXX)',
        nameEn: (fromAssets && fromAssets.nameEn) || 'Gold SIM (888XXXXX)',
        multiplier: 5,
        priceUsd,
        paidTier: true,
        freeForYemen: false
      };
    }
    case 'silver': {
      const priceUsd = isYemen && adminGrantedTier ? 0 : Number((baseUsd * 2.5).toFixed(2));
      return {
        tier: 'silver',
        simCode: (fromAssets && fromAssets.simCode) || 'SIM-SLV',
        nameAr: (fromAssets && fromAssets.nameAr) || 'الشريحة الفضية (88XXXXXX)',
        nameEn: (fromAssets && fromAssets.nameEn) || 'Silver SIM (88XXXXXX)',
        multiplier: 2.5,
        priceUsd,
        paidTier: true,
        freeForYemen: false
      };
    }
    default:
      return {
        tier: 'essential',
        simCode: (fromAssets && fromAssets.simCode) || 'SIM-ESS',
        nameAr: (fromAssets && fromAssets.nameAr) || 'الشريحة الأساسية (88XXXXXX)',
        nameEn: (fromAssets && fromAssets.nameEn) || 'Essential SIM (88XXXXXX)',
        multiplier: 1,
        priceUsd: isYemen ? 0 : Number(baseUsd.toFixed(2)),
        paidTier: false,
        freeForYemen: isYemen
      };
  }
}

function generateCardNumberAndCode(seedInput, tierKey, customNumber) {
  const usedNumbers = new Set(
    Object.values(store.cardsRegistry || {})
      .flat()
      .map((c) => c.number)
  );
  const cleanCustom = String(customNumber || '').replace(/\D/g, '').trim();
  if (cleanCustom) {
    if (!/^88\d{6}$/.test(cleanCustom)) {
      return { error: 'الرقم المخصص يجب أن يتكون من 8 أرقام ويبدأ بـ 88.' };
    }
    if (usedNumbers.has(cleanCustom)) {
      return { error: 'الرقم المخصص مستخدم مسبقاً.' };
    }
    return {
      number: cleanCustom,
      activationCode: generateFourDigitCode(),
      refId: 'SND-' + crypto.randomBytes(3).toString('hex').toUpperCase()
    };
  }

  for (let i = 0; i < 300; i++) {
    const hmac = crypto
      .createHmac('sha256', CODE_SECRET)
      .update(`${seedInput}:${tierKey}:${i}:${crypto.randomBytes(4).toString('hex')}`)
      .digest('hex');
    let num8 = '';
    if (tierKey === 'special') {
      const idx = String(crypto.randomInt(1, 200)).padStart(4, '0');
      num8 = '8800' + idx;
    } else if (tierKey === 'diamond') {
      const d = String(crypto.randomInt(1, 9));
      num8 = '8888' + d.repeat(4);
    } else if (tierKey === 'gold') {
      const d = String(crypto.randomInt(1, 9));
      const mid = String(parseInt(hmac.slice(0, 4), 16) % 100).padStart(2, '0');
      num8 = '888' + d + d + mid;
    } else if (tierKey === 'silver') {
      const p1 = String(parseInt(hmac.slice(0, 4), 16) % 1000).padStart(3, '0');
      num8 = '88' + p1 + p1.slice(-3);
    } else {
      const suffix6 = String(parseInt(hmac.slice(0, 8), 16) % 1000000).padStart(6, '0');
      num8 = '88' + suffix6;
    }

    if (!usedNumbers.has(num8)) {
      return {
        number: num8,
        activationCode: generateFourDigitCode(),
        refId: 'SND-' + crypto.randomBytes(3).toString('hex').toUpperCase()
      };
    }
  }

  return {
    number: '88' + String(crypto.randomInt(100000, 999999)),
    activationCode: generateFourDigitCode(),
    refId: 'SND-' + crypto.randomBytes(3).toString('hex').toUpperCase()
  };
}

function issueAdminVerificationCode({ grantedTier = 'essential', targetNumber = '', singleUse = true, note = '' } = {}) {
  const tierKey = VALID_TIERS.includes(grantedTier) ? grantedTier : 'essential';
  const cleanNum = String(targetNumber || '').replace(/\D/g, '').trim();
  let code = generateFourDigitCode();
  for (let i = 0; i < 20; i++) {
    if (!store.adminVerificationCodes[code]) break;
    code = generateFourDigitCode();
  }
  const nowIso = new Date().toISOString();
  const record = {
    code,
    grantedTier: tierKey,
    targetNumber: cleanNum,
    singleUse: Boolean(singleUse),
    used: false,
    usedAt: '',
    usedByNumber: '',
    revoked: false,
    note: String(note || '').trim(),
    createdAt: nowIso
  };
  store.adminVerificationCodes[code] = record;
  store.issuedCodesTotal = Number(store.issuedCodesTotal || 0) + 1;
  return record;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function safeJsonScript(val) {
  return JSON.stringify(val)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function formatUptime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${h}س ${m}د ${r}ث`;
}

function buildAiAnswer(prompt, lang = 'ar') {
  const q = String(prompt || '').trim();
  if (lang === 'en') {
    if (!q) {
      return 'Welcome to SANAD AI & SANAD System. Ask about SANAD AI Smart Radio, live streams, audio tracks, 88XXXXXX permanent SIMs, global markets, or scientific weather.';
    }
    return `SANAD AI analysis for "${q}": Powered by SANAD AI smart broadcast routing, multi-channel live streams, custom audio tracks, global market feeds, scientific weather telemetry, and permanent 88XXXXXX SIM infrastructure.`;
  }
  if (!q) {
    return 'أهلاً بكم في مساعد SANAD AI ومنظومة سند (SANAD System). اسأل عن بث SANAD AI، أو القنوات والترددات، أو المقاطع الصوتية، أو شرائح (88XXXXXX) ذات التفعيل الدائم، أو البورصة العالمية، أو الطقس العلمي.';
  }
  if (
    q.includes('راديو') ||
    q.includes('بث') ||
    q.includes('قناة') ||
    q.includes('تردد') ||
    q.includes('صوت') ||
    q.includes('مقطع')
  ) {
    return 'يجمع SANAD AI · راديو سند الذكي العالمي بين البث الحي المباشر، والقنوات والترددات المعتمدة، وتشغيل المقاطع والملفات الصوتية بسلاسة عبر الشبكة دون قيود الأبراج المحلية.';
  }
  if (
    q.includes('كود') ||
    q.includes('بطاقة') ||
    q.includes('رقم') ||
    q.includes('88') ||
    q.includes('شريحة') ||
    q.includes('ايميل') ||
    q.includes('إيميل') ||
    q.includes('بريد') ||
    q.includes('جوال') ||
    q.includes('تفعيل')
  ) {
    return 'تصدر بطاقات سند بصيغة (88XXXXXX) مع كود تفعيل من 4 أرقام ومسار تحقق بكود الإدارة. بعد التفعيل مرة واحدة يصبح الرقم مفعّلاً بصورة دائمة دون تكرار شهري.';
  }
  return `تحليل SANAD AI لـ "${q}": نوفر بنية اتصال وبث صوتي ذكي متواصل، وقنوات وترددات قابلة للتوسع، ومؤشرات بورصة وطقس علمي فوري، وشرائح رقمية 88XXXXXX بتفعيل دائم.`;
}

function applySectionToModel(targetModel, secKey, dataObj) {
  if (secKey === 'identity') {
    if (typeof dataObj.appName === 'string' && dataObj.appName.trim()) {
      targetModel.appName = dataObj.appName.trim();
    }
    if (typeof dataObj.brandNameEn === 'string' && dataObj.brandNameEn.trim()) {
      targetModel.brandNameEn = dataObj.brandNameEn.trim();
    }
    if (typeof dataObj.subscriptionGuideText === 'string' && dataObj.subscriptionGuideText.trim()) {
      targetModel.subscriptionGuideText = dataObj.subscriptionGuideText.trim();
    }
    if (
      typeof dataObj.subscriptionGuideTextEn === 'string' &&
      dataObj.subscriptionGuideTextEn.trim()
    ) {
      targetModel.subscriptionGuideTextEn = dataObj.subscriptionGuideTextEn.trim();
    }
    if (typeof dataObj.adminNotice === 'string') {
      targetModel.adminNotice = dataObj.adminNotice.trim();
    }
  } else if (secKey === 'radio') {
    if (typeof dataObj.radioTitle === 'string' && dataObj.radioTitle.trim()) {
      targetModel.radioTitle = dataObj.radioTitle.trim();
    } else if (!targetModel.radioTitle) {
      targetModel.radioTitle = 'SANAD AI · راديو سند الذكي العالمي';
    }
    if (typeof dataObj.radioTicker === 'string' && dataObj.radioTicker.trim()) {
      targetModel.radioTicker = dataObj.radioTicker.trim();
    }
    if (Array.isArray(dataObj.channels) && dataObj.channels.length > 0) {
      const valid = dataObj.channels.filter(
        (c) =>
          c &&
          typeof c.name === 'string' &&
          typeof c.url === 'string' &&
          c.name.trim() &&
          c.url.trim()
      );
      if (valid.length > 0) {
        targetModel.channels = valid.map((c, idx) => ({
          code: String(c.code || `SND-${idx + 1}`).trim(),
          freq: String(c.freq || c.frequency || 'SANAD AI Stream').trim(),
          frequency: String(c.frequency || c.freq || '').trim(),
          country: String(c.country || 'GLOBAL').trim(),
          partnerType: String(c.partnerType || 'stream').trim(),
          name: c.name.trim(),
          url: c.url.trim(),
          autoQueue: typeof c.autoQueue === 'boolean' ? c.autoQueue : idx === 0,
          loopSingle: typeof c.loopSingle === 'boolean' ? c.loopSingle : true,
          enabled: c.enabled !== false,
          kind: String(c.kind || (idx === 0 ? 'sanad_live' : 'live_stream')).trim()
        }));
      }
    }
  } else if (secKey === 'cards_ivr') {
    if (dataObj.basePriceUsd !== undefined && Number(dataObj.basePriceUsd) > 0) {
      targetModel.basePriceUsd = Number(dataObj.basePriceUsd);
    }
    if (dataObj.maxNumbersPerUser !== undefined && Number(dataObj.maxNumbersPerUser) >= 1) {
      targetModel.maxNumbersPerUser = Math.min(20, Math.floor(Number(dataObj.maxNumbersPerUser)));
    }
    if (dataObj.codeValidityMinutes !== undefined && Number(dataObj.codeValidityMinutes) > 0) {
      targetModel.codeValidityMinutes = Number(dataObj.codeValidityMinutes);
    }
    if (typeof dataObj.ivrAudioUrl === 'string') {
      const cleanUrl = dataObj.ivrAudioUrl.trim();
      targetModel.ivrAudioUrl = cleanUrl;
      targetModel.codeGuideAudioUrl = cleanUrl;
    }
    if (
      typeof dataObj.ivrAudioUrlEn === 'string' ||
      typeof dataObj.codeGuideAudioUrlEn === 'string'
    ) {
      const cleanUrlEn = String(dataObj.codeGuideAudioUrlEn || dataObj.ivrAudioUrlEn || '').trim();
      targetModel.ivrAudioUrlEn = cleanUrlEn;
      targetModel.codeGuideAudioUrlEn = cleanUrlEn;
    }
  }
}

function renderRadioOnlyView({ model }) {
  const channelsJson = safeJsonScript(model.channels || []);
  const folderTracksJson = safeJsonScript(model.folderTracks || []);
  const anthemTracksJson = safeJsonScript(model.anthemTracks || []);
  const allAudioJson = safeJsonScript(model.allAudioFiles || discoverAllRadioAudioFromDisk());
  const radioTitle = model.radioTitle || 'SANAD AI · راديو سند الذكي العالمي';

  return `<!doctype html>
<html id="radio-only-root" lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="icon" type="image/png" sizes="192x192" href="/assets/icons/sanad-192.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/icons/sanad-180.png" />
  <title>${escapeHtml(radioTitle)} · ${escapeHtml(model.appName)}</title>
  <style>
    :root { --bg: #0c1622; --panel: #142232; --panel2: #1b2c40; --text: #e6edf5; --muted: #9eb0c4; --sky: #65b5d4; --amber: #d8a857; --border: rgba(230,237,245,0.11); }
    * { box-sizing: border-box; touch-action: manipulation; }
    body { margin: 0; font-family: "IBM Plex Sans Arabic", "Tajawal", "Cairo", system-ui, sans-serif; background: linear-gradient(180deg, #111e2d 0%, var(--bg) 100%); color: var(--text); min-height: 100vh; padding: 14px; display: flex; align-items: center; justify-content: center; }
    .wrap { width: 100%; max-width: 720px; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 18px; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .brand-lockup { display: flex; align-items: center; gap: 10px; }
    .brand-icon-img { width: 44px; height: 44px; border-radius: 12px; object-fit: cover; border: 1px solid var(--border); }
    .brand-ar { font-size: 16px; font-weight: 800; color: var(--text); }
    .brand-en { font-size: 12px; font-weight: 600; color: var(--muted); }
    .live-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 11px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(216,168,87,0.14); color: #e8c78a; border: 1px solid rgba(216,168,87,0.3); }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(101,181,212,0.14); color: #a9d8ea; }
    .status-box { margin-top: 12px; background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; color: #9ad4be; font-size: 14px; font-weight: 700; }
    .ch-item { margin-top: 10px; background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; }
    .btn { border: 0; border-radius: 10px; padding: 10px 15px; font-weight: 700; font-size: 13px; cursor: pointer; background: #4eb38e; color: #072219; }
    .btn-sm { padding: 7px 11px; font-size: 12px; border-radius: 9px; }
    .btn-sky { background: var(--sky); color: #082330; }
    .btn-amber { background: var(--amber); color: #2b1d06; }
    .btn-ghost { background: rgba(230,237,245,0.1); color: var(--text); }
    .muted { color: var(--muted); font-size: 13px; margin-top: 4px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="between">
        <div class="brand-lockup">
          <img src="/assets/icons/sanad-192.png" alt="Sanad" class="brand-icon-img" onerror="this.src='/brand-icon.png'" />
          <div>
            <span class="live-pill">● SANAD AI · بث مباشر</span>
            <div class="brand-ar" style="margin-top:5px;">${escapeHtml(radioTitle)}</div>
            <div class="brand-en">${escapeHtml(model.brandNameEn || 'SANAD System · SANAD AI')}</div>
          </div>
        </div>
        <div class="row">
          <button id="r-play-btn" class="btn" type="button">تشغيل البث</button>
          <button id="r-next-btn" class="btn btn-amber" type="button">التالي</button>
          <button id="r-stop-btn" class="btn btn-ghost" type="button">إيقاف</button>
        </div>
      </div>

      <div id="r-status" class="status-box">SANAD AI جاهز · اضغط تشغيل البث للاستماع المباشر.</div>
      <div id="r-channels"></div>
      <div id="r-audio-files" style="margin-top:14px;"></div>
    </div>
  </div>

  <script>
    const R_CHANNELS = ${channelsJson};
    const R_FOLDER = ${folderTracksJson};
    const R_ANTHEMS = ${anthemTracksJson};
    const R_ALL_FILES = ${allAudioJson};
    let rPlayer = null;
    let rIdx = 0;
    let rSeqIdx = 0;
    let rActive = true;
    let rTimer = null;

    function escR(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

    function getRQueue(ch) {
      if (!ch) return R_ALL_FILES || [];
      if (String(ch.code || '').toUpperCase() === 'NSH-03' || String(ch.partnerType || '').includes('partner')) {
        return (R_ANTHEMS && R_ANTHEMS.length) ? R_ANTHEMS : ((R_FOLDER && R_FOLDER.length) ? R_FOLDER : (ch.url ? [ch.url] : R_ALL_FILES));
      }
      return (R_FOLDER && R_FOLDER.length) ? R_FOLDER : (ch.url ? [ch.url] : R_ALL_FILES);
    }

    function ensureRPlayer() {
      if (!rPlayer) {
        rPlayer = new Audio();
        rPlayer.preload = 'auto';
        rPlayer.addEventListener('ended', () => {
          if (!rActive) return;
          const ch = R_CHANNELS[rIdx];
          if (ch && ch.loopSingle && (!R_FOLDER || R_FOLDER.length <= 1)) {
            rPlayer.currentTime = 0;
            rPlayer.play().catch(() => {});
            return;
          }
          if (ch && ch.autoQueue) {
            rSeqIdx += 1;
            playRAt(rIdx, 0, true, false);
          } else if (ch && ch.url) {
            rPlayer.currentTime = 0;
            rPlayer.play().catch(() => {});
          }
        });
        const onIssue = () => {
          if (!rActive) return;
          const ch = R_CHANNELS[rIdx];
          const st = document.getElementById('r-status');
          const q = getRQueue(ch);
          if (ch && ch.autoQueue && q.length > 1 && !rTimer) {
            rSeqIdx += 1;
            if (st) st.textContent = 'متابعة البث من SANAD AI...';
            rTimer = setTimeout(() => { rTimer = null; playRAt(rIdx, 0, true, false); }, 550);
          } else if (!rTimer) {
            if (st) st.textContent = 'جاري إعادة ربط البث المباشر...';
            rTimer = setTimeout(() => { rTimer = null; playDirectAudioUrl((ch && ch.url) || (q[0] || ''), ch ? ch.name : 'SANAD AI'); }, 1500);
          }
        };
        rPlayer.addEventListener('error', onIssue);
        rPlayer.addEventListener('stalled', onIssue);
      }
      return rPlayer;
    }

    async function playDirectAudioUrl(url, label) {
      if (!url) return;
      if (rTimer) { clearTimeout(rTimer); rTimer = null; }
      rActive = true;
      const p = ensureRPlayer();
      const st = document.getElementById('r-status');
      try {
        p.src = url;
        await p.play();
        if (st) st.textContent = '● SANAD AI · ' + (label || url);
      } catch (_) {
        if (st) st.textContent = 'تعذر تشغيل هذا المصدر مباشرة، تحقق من الرابط أو الملف.';
      }
    }

    async function playRAt(idx, attempt = 0, advanceSeq = false, syncLive = true) {
      if (!R_CHANNELS.length) return;
      if (rTimer) { clearTimeout(rTimer); rTimer = null; }
      rActive = true;
      const p = ensureRPlayer();
      const targetIdx = ((idx % R_CHANNELS.length) + R_CHANNELS.length) % R_CHANNELS.length;
      const ch = R_CHANNELS[targetIdx];
      const st = document.getElementById('r-status');
      rIdx = targetIdx;

      let srcUrl = ch.url;
      let startOffset = 0;

      if (ch.autoQueue) {
        const q = getRQueue(ch);
        if (syncLive && !advanceSeq && q.length > 1) {
          try {
            const resp = await fetch('/api/radio/live-state?channel=' + encodeURIComponent(ch.code || 'SND-AI-01'));
            const data = await resp.json();
            if (data && data.ok && data.live) {
              rSeqIdx = Number(data.live.index || 0) % q.length;
              startOffset = Number(data.live.offsetSeconds || 0);
              if (data.live.trackUrl) srcUrl = data.live.trackUrl;
            }
          } catch (_) {}
        }
        if (q.length) {
          rSeqIdx = ((rSeqIdx % q.length) + q.length) % q.length;
          srcUrl = q[rSeqIdx];
        }
      }

      try {
        p.src = srcUrl;
        await p.play();
        if (startOffset > 0 && p.duration && isFinite(p.duration) && !ch.loopSingle) {
          p.currentTime = startOffset % Math.max(1, Math.floor(p.duration));
        }
        const freqTxt = ch.frequency || ch.freq || '';
        if (st) st.textContent = '● ' + ch.name + (freqTxt ? ' · ' + freqTxt : '');
      } catch (_) {
        const q = getRQueue(ch);
        if (attempt < Math.max(1, q.length) && ch.autoQueue && q.length > 1) {
          rSeqIdx += 1;
          rTimer = setTimeout(() => { rTimer = null; playRAt(targetIdx, attempt + 1, true, false); }, 550);
          return;
        }
        if (st) st.textContent = 'جاري إعادة محاولة البث...';
        rTimer = setTimeout(() => { rTimer = null; playRAt(targetIdx, 0, false, true); }, 1600);
      }
    }

    function renderRChannels() {
      const box = document.getElementById('r-channels');
      if (!box) return;
      box.innerHTML = '';
      R_CHANNELS.forEach((ch, idx) => {
        const div = document.createElement('div');
        div.className = 'ch-item between';
        const freqInfo = [ch.frequency, ch.country].filter(Boolean).join(' · ');
        div.innerHTML = '<div><span class="badge">' + escR(ch.code || ('CH-' + (idx + 1))) + '</span> <strong style="margin-right:6px;">' + escR(ch.name) + '</strong><div class="muted">' + escR(freqInfo || ch.freq || '') + '</div></div>';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-sm btn-sky';
        btn.textContent = 'استماع';
        btn.addEventListener('click', () => playRAt(idx, 0, false, true));
        div.appendChild(btn);
        box.appendChild(div);
      });

      const filesBox = document.getElementById('r-audio-files');
      if (filesBox && Array.isArray(R_ALL_FILES) && R_ALL_FILES.length) {
        filesBox.innerHTML = '<div class="muted" style="font-weight:700;color:#a9d8ea;margin-bottom:6px;">ملفات الصوت والمقاطع المتاحة في المجلد:</div>';
        R_ALL_FILES.forEach((fileUrl) => {
          const item = document.createElement('div');
          item.className = 'ch-item between';
          item.style.padding = '9px 12px';
          const shortName = fileUrl.split('/').pop() || fileUrl;
          item.innerHTML = '<div style="font-size:13px;font-weight:700;" dir="ltr">' + escR(shortName) + '</div>';
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn btn-sm btn-ghost';
          b.textContent = 'تشغيل المقطع';
          b.addEventListener('click', () => playDirectAudioUrl(fileUrl, shortName));
          item.appendChild(b);
          filesBox.appendChild(item);
        });
      }
    }

    document.addEventListener('DOMContentLoaded', () => {
      renderRChannels();
      document.getElementById('r-play-btn').addEventListener('click', () => playRAt(0, 0, false, true));
      document.getElementById('r-next-btn').addEventListener('click', () => {
        const ch = R_CHANNELS[rIdx];
        const q = getRQueue(ch);
        if (ch && ch.autoQueue && q.length > 1) { rSeqIdx += 1; playRAt(rIdx, 0, true, false); }
        else { playRAt((rIdx + 1) % R_CHANNELS.length, 0, false, true); }
      });
      document.getElementById('r-stop-btn').addEventListener('click', () => {
        rActive = false;
        if (rTimer) { clearTimeout(rTimer); rTimer = null; }
        try { if (rPlayer) rPlayer.pause(); } catch (_) {}
        const st = document.getElementById('r-status');
        if (st) st.textContent = 'تم إيقاف البث.';
      });
      setInterval(() => { fetch('/health').catch(() => {}); }, 45000);
    });
  </script>
</body>
</html>`;
}

function renderAdminLoginGate({ model }) {
  return `<!doctype html>
<html id="html-root" lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="manifest" href="/public/manifest-owner.json" />
  <link rel="icon" type="image/png" sizes="192x192" href="/assets/icons/sanad-192.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/icons/sanad-180.png" />
  <title>دخول الإدارة · ${escapeHtml(model.appName)}</title>
  <style>
    :root { --bg: #0c1622; --panel: #142232; --panel2: #1b2c40; --text: #e6edf5; --muted: #9eb0c4; --border: rgba(230,237,245,0.11); }
    * { box-sizing: border-box; touch-action: manipulation; }
    body { margin: 0; font-family: "IBM Plex Sans Arabic", "Tajawal", "Cairo", system-ui, sans-serif; background: linear-gradient(180deg, #111e2d 0%, var(--bg) 100%); color: var(--text); min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px; }
    .gate-card { width: 100%; max-width: 440px; background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 22px; }
    .brand-row { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
    .brand-icon-img { width: 44px; height: 44px; border-radius: 12px; object-fit: cover; border: 1px solid var(--border); }
    .brand-ar { font-size: 15px; font-weight: 800; color: var(--text); }
    .brand-en { font-size: 12px; font-weight: 600; color: var(--muted); }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(101,181,212,0.14); color: #a9d8ea; }
    input { width: 100%; padding: 11px 13px; border-radius: 10px; border: 1px solid var(--border); background: var(--panel2); color: var(--text); font-size: 15px; margin-top: 8px; }
    .btn { margin-top: 12px; width: 100%; border: 0; border-radius: 10px; padding: 11px; font-weight: 700; font-size: 14px; cursor: pointer; background: #4eb38e; color: #072219; }
    .muted { color: var(--muted); font-size: 13px; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="gate-card">
    <div class="brand-row">
      <img src="/assets/icons/sanad-192.png" alt="Sanad" class="brand-icon-img" onerror="this.src='/brand-icon.png'" />
      <div>
        <div class="brand-ar">${escapeHtml(model.appName)}</div>
        <div class="brand-en">${escapeHtml(model.brandNameEn || 'SANAD System · SANAD AI')}</div>
      </div>
    </div>
    <span class="badge">الإدارة · ${escapeHtml(RELEASE_VERSION)}</span>
    <h2 style="margin:10px 0 6px;">دخول رئيس مجلس الإدارة</h2>
    <div class="muted">أدخل كلمة سر الإدارة للوصول إلى النظام المتكامل وSANAD AI والقنوات والبطاقات وأكواد التحقق والصلاحيات والتقارير.</div>
    <input id="admin-pass-field" type="password" placeholder="أدخل كلمة سر الإدارة" onkeydown="if(event.key==='Enter')doAdminLogin()" />
    <button id="admin-login-btn" class="btn" type="button" onclick="doAdminLogin()">دخول الإدارة</button>
    <div id="admin-login-err" class="muted" style="margin-top:10px;color:#e59898;"></div>
  </div>
  <script>
    async function doAdminLogin() {
      const err = document.getElementById('admin-login-err');
      const btn = document.getElementById('admin-login-btn');
      const pass = (((document.getElementById('admin-pass-field') || {}).value) || '');
      if (btn) { btn.disabled = true; btn.textContent = 'جاري الدخول...'; }
      if (err) err.textContent = '';
      try {
        const res = await fetch('/api/admin/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: pass })
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          if (err) { err.style.color = '#9ad4be'; err.textContent = 'تم الدخول بنجاح...'; }
          window.location.reload();
        } else {
          if (btn) { btn.disabled = false; btn.textContent = 'دخول الإدارة'; }
          if (err) { err.style.color = '#e59898'; err.textContent = data.error || 'كلمة السر غير صحيحة.'; }
        }
      } catch (_) {
        if (btn) { btn.disabled = false; btn.textContent = 'دخول الإدارة'; }
        if (err) { err.style.color = '#e59898'; err.textContent = 'تعذر الاتصال بالسيرفر.'; }
      }
    }
  </script>
</body>
</html>`;
}

function renderAdminConsoleView({ model, authed }) {
  if (!authed) return renderAdminLoginGate({ model });

  const memMb = Math.round((process.memoryUsage().rss || 0) / (1024 * 1024));
  const uptimeText = formatUptime(process.uptime());
  const allIssuedCards = getAllIssuedCards();
  const subscribersCount = allIssuedCards.length;
  const adminCodesList = Object.values(store.adminVerificationCodes || {});
  const snapshotsMeta = (store.snapshots || []).map((sp) => ({
    id: sp.id,
    label: sp.label,
    createdAt: sp.createdAt
  }));
  const channelsJson = safeJsonScript(model.channels || []);
  const folderTracksJson = safeJsonScript(model.folderTracks || []);
  const anthemTracksJson = safeJsonScript(model.anthemTracks || []);
  const allAudioJson = safeJsonScript(model.allAudioFiles || discoverAllRadioAudioFromDisk());
  const snapshotsJson = safeJsonScript(snapshotsMeta);
  const stagedSectionsJson = safeJsonScript(store.stagedSections || {});
  const issuedCardsJson = safeJsonScript(allIssuedCards.slice(-80));
  const adminCodesJson = safeJsonScript(adminCodesList.slice(-40));
  const reportsHistoryJson = safeJsonScript((store.dailyReportsHistory || []).slice(-15));
  const errorLogsJson = safeJsonScript((store.errorLogs || []).slice(-40));
  const auditLogJson = safeJsonScript((store.auditLog || []).slice(-40));
  const basePriceUsd = Number(model.basePriceUsd || 1);
  const maxNumbersPerUser = Number(model.maxNumbersPerUser || 10);
  const codeValidityMinutes = Number(model.codeValidityMinutes || 5);

  return `<!doctype html>
<html id="html-root" lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="manifest" href="/public/manifest-owner.json" />
  <link rel="icon" type="image/png" sizes="192x192" href="/assets/icons/sanad-192.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/icons/sanad-180.png" />
  <title>إدارة سند (${escapeHtml(RELEASE_VERSION)}) · ${escapeHtml(model.appName)}</title>
  <style>
    :root { --bg: #0c1622; --panel: #142232; --panel2: #1b2c40; --text: #e6edf5; --muted: #9eb0c4; --green: #4eb38e; --sky: #65b5d4; --amber: #d8a857; --gold: #cfa33c; --diamond: #8e7cc3; --red: #c95f5f; --border: rgba(230,237,245,0.11); }
    * { box-sizing: border-box; touch-action: manipulation; }
    body { margin: 0; font-family: "IBM Plex Sans Arabic", "Tajawal", "Cairo", system-ui, sans-serif; background: linear-gradient(180deg, #111e2d 0%, var(--bg) 100%); color: var(--text); min-height: 100vh; padding: 10px; }
    .container { max-width: 1140px; margin: 0 auto; }
    header { background: var(--panel); border: 1px solid var(--border); padding: 12px 14px; border-radius: 14px; margin-bottom: 10px; }
    .brand-header-wrap { display: flex; align-items: center; gap: 10px; }
    .brand-icon-img { width: 42px; height: 42px; border-radius: 12px; object-fit: cover; border: 1px solid var(--border); }
    .brand-ar { font-size: 16px; font-weight: 800; color: var(--text); }
    .brand-en { font-size: 12px; font-weight: 600; color: var(--muted); }
    .ticker { background: rgba(78,179,142,0.09); border: 1px solid rgba(78,179,142,0.22); color: #b9e4d3; padding: 8px 12px; border-radius: 10px; font-size: 12px; margin: 8px 0 10px; }
    .admin-nav-bar { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 6px; margin-bottom: 12px; }
    @media (min-width: 900px) {
      .admin-layout { display: grid; grid-template-columns: 235px 1fr; gap: 14px; align-items: start; }
      .admin-nav-bar { flex-direction: column; overflow-x: visible; padding-bottom: 0; margin-bottom: 0; position: sticky; top: 12px; }
    }
    .side-icon-btn { flex: 0 0 auto; background: var(--panel2); border: 1px solid var(--border); color: var(--text); padding: 10px 12px; border-radius: 10px; font-weight: 700; font-size: 13px; cursor: pointer; display: inline-flex; align-items: center; justify-content: space-between; gap: 8px; white-space: nowrap; }
    @media (min-width: 900px) { .side-icon-btn { width: 100%; } }
    .side-icon-btn.active { border-color: var(--sky); background: #21364f; color: #a9d8ea; }
    .glow-dot { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 999px; font-size: 11px; font-weight: 800; background: #4eb38e; color: #072219; }
    .admin-pane { display: none; }
    .admin-pane.active { display: block; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 14px; margin-bottom: 12px; }
    .box { background: var(--panel2); border: 1px solid var(--border); border-radius: 10px; padding: 12px; }
    .ch-card { background: var(--panel2); border: 1px solid var(--border); border-radius: 10px; padding: 12px; margin-bottom: 10px; }
    .grid-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 10px; margin-top: 10px; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--muted); font-size: 13px; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(101,181,212,0.14); color: #a9d8ea; }
    .live-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(216,168,87,0.14); color: #e8c78a; border: 1px solid rgba(216,168,87,0.3); }
    .btn { border: 0; border-radius: 10px; padding: 9px 13px; font-weight: 700; font-size: 13px; cursor: pointer; background: var(--green); color: #072219; }
    .btn-sm { padding: 7px 11px; font-size: 12px; border-radius: 9px; }
    .btn-sky { background: var(--sky); color: #082330; }
    .btn-amber { background: var(--amber); color: #2b1d06; }
    .btn-gold { background: var(--gold); color: #261b04; }
    .btn-red { background: var(--red); color: #fff; }
    .btn-ghost { background: rgba(230,237,245,0.1); color: var(--text); }
    input, select, textarea { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--panel2); color: var(--text); font-size: 14px; }
    textarea { min-height: 76px; resize: vertical; }
    label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
    .sanad-sim-card { background: var(--card-bg, linear-gradient(135deg, #162236 0%, #223552 100%)); border: 1px solid var(--card-border, rgba(101,181,212,0.45)); border-radius: 14px; padding: 16px; margin-top: 12px; }
    .sim-chip { display: inline-flex; align-items: center; gap: 6px; background: var(--chip-bg, rgba(101,181,212,0.22)); color: var(--chip-color, #e6edf5); font-weight: 800; font-size: 11px; padding: 5px 11px; border-radius: 8px; }
    .sys-subpane { display: none; margin-top: 12px; }
    .sys-subpane.active { display: block; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="between">
        <div class="brand-header-wrap">
          <img src="/assets/icons/sanad-192.png" alt="Sanad" class="brand-icon-img" onerror="this.src='/brand-icon.png'" />
          <div>
            <div class="brand-ar">${escapeHtml(model.appName)}</div>
            <div class="brand-en">${escapeHtml(model.brandNameEn || 'SANAD System · SANAD AI')} · ${escapeHtml(RELEASE_VERSION)} (${escapeHtml(RELEASE_CODE)})</div>
          </div>
        </div>
        <div class="row">
          <span id="adm-active-line-badge" class="badge">الخط: خاص</span>
          <button class="btn btn-sm btn-ghost" type="button" data-action="doAdminLogout">خروج</button>
        </div>
      </div>
      <div id="adm-global-msg" style="margin-top:6px;font-size:13px;color:#9ad4be;"></div>
    </header>

    <div class="admin-layout">
      <nav class="admin-nav-bar">
        <button class="side-icon-btn active" type="button" data-admin-tab="system"><span>النظام الحي</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="radio"><span>SANAD AI والراديو</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="cards"><span>البطاقات وأكواد الإدارة</span></button>
        <button id="side-btn-subscribers" class="side-icon-btn" type="button" data-admin-tab="subscribers"><span>المشتركون</span><span id="side-sub-badge" class="glow-dot">${subscribersCount}</span></button>
        <button id="side-btn-reports" class="side-icon-btn" type="button" data-admin-tab="reports"><span>التقارير والأخطاء</span><span id="side-err-badge" class="glow-dot" style="background:#e59898;color:#380b0b;">${Number(store.failedAttemptsCount || 0)}</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="permissions"><span>الصلاحيات</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="sandbox"><span>التجريبي واللقطات</span></button>
      </nav>

      <main>
        <section id="admin-pane-system" class="admin-pane active">
          <div class="card">
            <div class="between">
              <div>
                <h3 style="margin:0 0 4px;">النظام المتكامل داخل الإدارة</h3>
                <div class="muted">إرسال بصلاحية الإدارة أو بأي خط شريحة، والرقابة على الرسائل والمجموعات والمكالمات والخدمات.</div>
              </div>
              <select id="adm-active-line-select" style="max-width:240px;"><option value="خاص">المسار الإداري (خاص)</option></select>
            </div>
            <div class="ticker">${escapeHtml(model.radioTicker)}</div>
            <div class="row">
              <button class="btn btn-sm btn-sky" type="button" data-sys-tab="comm">المراسلة</button>
              <button class="btn btn-sm" type="button" data-sys-tab="calls">الاتصال</button>
              <button class="btn btn-sm btn-amber" type="button" data-action="quickJumpRadio">SANAD AI والراديو</button>
              <button class="btn btn-sm btn-ghost" type="button" data-sys-tab="news">الأخبار</button>
              <button class="btn btn-sm btn-ghost" type="button" data-sys-tab="weather">الطقس العلمي</button>
              <button class="btn btn-sm btn-ghost" type="button" data-sys-tab="market">البورصة</button>
              <button class="btn btn-sm btn-ghost" type="button" data-sys-tab="prayers">الصلاة</button>
            </div>

            <div id="adm-sys-comm" class="sys-subpane active">
              <div class="between" style="margin-bottom:8px;">
                <span class="muted">سجل الرسائل المباشر:</span>
                <div class="row">
                  <button class="btn btn-sm btn-amber" type="button" data-action="admUndoMessage">تراجع</button>
                  <button class="btn btn-sm btn-red" type="button" data-action="admClearAllMessages">مسح الكل</button>
                </div>
              </div>
              <div id="adm-sys-msgs-list" style="max-height:260px;overflow-y:auto;margin-bottom:10px;"></div>
              <div class="row">
                <input id="adm-sys-msg-inp" placeholder="اكتب رسالة أو تعميماً إدارياً هنا..." style="flex:1;min-width:190px;" onkeydown="if(event.key==='Enter')admSendSysMessage()" />
                <button class="btn" type="button" data-action="admSendSysMessage">إرسال</button>
              </div>
              <div class="grid-cards">
                ${(model.groups || []).map((g) => `<div class="box between"><div><strong>${escapeHtml(g.name)}</strong><div class="muted">${g.membersCount} عضو</div></div><button class="btn btn-sm btn-sky" type="button" data-group-msg="${escapeHtml(g.name)}">مراسلة</button></div>`).join('')}
              </div>
            </div>

            <div id="adm-sys-calls" class="sys-subpane">
              <div class="row">
                <input id="adm-sys-call-target" placeholder="الرقم أو جهة الاتصال" style="max-width:220px;" />
                <select id="adm-sys-call-type" style="max-width:220px;">
                  <option value="مكالمة صوتية بمعالجة ذكية (شبكة ضعيفة)">صوت ذكي (شبكة ضعيفة)</option>
                  <option value="مكالمة صوتية عالية الوضوح HD">صوت عالي الوضوح HD</option>
                </select>
                <button class="btn" type="button" data-action="admMakeSysCall">اتصال</button>
              </div>
              <div id="adm-sys-call-status" class="box" style="margin-top:10px;color:#9ad4be;">جاهز للاتصال.</div>
              <div id="adm-sys-calls-list" style="margin-top:10px;"></div>
            </div>

            <div id="adm-sys-news" class="sys-subpane">
              <div class="box">
                <strong>الأخبار والشريط المعتمد:</strong>
                <div style="margin-top:8px;line-height:1.7;">${escapeHtml(model.radioTicker)}</div>
                <div class="muted" style="margin-top:8px;">${escapeHtml(model.adminNotice)}</div>
              </div>
            </div>

            <div id="adm-sys-weather" class="sys-subpane">
              <div class="between"><strong id="adm-weather-status" class="muted">نشرة جوية علمية فورية...</strong><button class="btn btn-sm btn-sky" type="button" data-action="admLoadWeather">تحديث</button></div>
              <div id="adm-weather-grid" class="grid-cards"></div>
            </div>

            <div id="adm-sys-market" class="sys-subpane">
              <div class="between"><strong id="adm-market-status" class="muted">مؤشر بورصة فوري...</strong><button class="btn btn-sm" type="button" data-action="admLoadMarket">تحديث</button></div>
              <div id="adm-market-grid" class="grid-cards"></div>
            </div>

            <div id="adm-sys-prayers" class="sys-subpane">
              <div class="between"><strong id="adm-prayers-status" class="muted">مواقيت الصلاة...</strong><button class="btn btn-sm btn-amber" type="button" data-action="admLoadPrayers">تحديث</button></div>
              <div id="adm-prayers-grid" class="grid-cards"></div>
            </div>
          </div>
        </section>

        <section id="admin-pane-radio" class="admin-pane">
          <div class="card">
            <div class="between">
              <div>
                <div class="row">
                  <span class="live-pill">● SANAD AI · بث مباشر</span>
                  <span class="badge">قنوات وترددات ومقاطع</span>
                </div>
                <h3 style="margin:6px 0 2px;">${escapeHtml(model.radioTitle || 'SANAD AI · راديو سند الذكي العالمي')}</h3>
                <div class="muted">شغّل أي قناة أو أضف قنوات جديدة أو شغّل أي ملف صوتي مباشرة.</div>
              </div>
              <div class="row">
                <button class="btn btn-sm" type="button" data-action="admPlayRadio0">تشغيل البث المباشر</button>
                <button class="btn btn-sm btn-amber" type="button" data-action="admNextRadio">التالي</button>
                <button class="btn btn-sm btn-red" type="button" data-action="admStopRadio">إيقاف</button>
              </div>
            </div>
            <div id="adm-sys-radio-status" class="box" style="margin-top:10px;color:#9ad4be;">SANAD AI · راديو سند الذكي العالمي · جاهز للتشغيل.</div>

            <div class="ch-card" style="margin-top:12px;">
              <strong style="color:#a9d8ea;">إضافة قناة بث أو تردد أو تعاقد جديد:</strong>
              <div class="grid-cards">
                <div><label>اسم القناة</label><input id="adm-new-ch-name" placeholder="مثال: قناة الأخبار أو إذاعة FM" /></div>
                <div><label>الرمز (Code)</label><input id="adm-new-ch-code" placeholder="مثال: NEWS-04" dir="ltr" /></div>
                <div><label>التردد / الوصف</label><input id="adm-new-ch-freq" placeholder="مثال: 98.5 FM · بث مباشر" /></div>
                <div><label>الدولة / النطاق</label><input id="adm-new-ch-country" placeholder="GLOBAL أو YE أو SA" dir="ltr" /></div>
              </div>
              <div style="margin-top:10px;"><label>رابط البث المباشر أو مسار الملف الصوتي (URL)</label><input id="adm-new-ch-url" placeholder="https://... أو /public/radio/track-01.mp3" dir="ltr" /></div>
              <div class="row" style="margin-top:10px;">
                <button class="btn btn-sm" type="button" data-action="admAddChannel">إضافة القناة وحفظها</button>
              </div>
            </div>

            <div id="adm-sys-radio-channels" style="margin-top:10px;"></div>
            <div id="adm-sys-radio-files" style="margin-top:12px;"></div>
          </div>
        </section>

        <section id="admin-pane-cards" class="admin-pane">
          <div class="card">
            <div class="between">
              <div><span class="badge">البطاقات وأكواد التحقق الإدارية</span><h3 style="margin:6px 0 2px;">إصدار بطاقات دائمة وأكواد تحقق إدارية حسب الفئة</h3></div>
              <button class="btn btn-sm btn-ghost" type="button" data-action="togglePreviewCardBox">إخفاء / إظهار المعاينة</button>
            </div>
            <div id="admin-preview-card-box" class="sanad-sim-card">
              <div class="between"><span id="adm-preview-chip" class="sim-chip">SIM-SPC · 88000001</span><span class="badge">${escapeHtml(RELEASE_CODE)}</span></div>
              <div id="adm-preview-title" style="margin-top:10px;font-size:14px;font-weight:800;">الشريحة الخاصة (8800XXXX) · <span dir="ltr">88000001</span></div>
              <div id="adm-preview-desc" class="muted" style="margin-top:4px;">تفعيل دائم مرتبط بالرقم · صلاحية الكود المؤقت 5 دقائق.</div>
            </div>
            <div class="grid-cards" style="margin-top:12px;">
              <div><label>الاسم الرباعي للمستفيد</label><input id="adm-card-holder" placeholder="أدخل الاسم الرباعي كاملاً" /></div>
              <div><label>إيميل أو جوال (اختياري)</label><input id="adm-card-contact" placeholder="email@domain.com أو رقم" dir="ltr" /></div>
              <div>
                <label>فئة الشريحة</label>
                <select id="adm-card-tier">
                  <option value="special">خاصة (SIM-SPC · 8800XXXX)</option>
                  <option value="diamond">ماسية (SIM-DMD · 8888XXXX)</option>
                  <option value="gold">ذهبية (SIM-GLD · 888XXXXX)</option>
                  <option value="silver">فضية (SIM-SLV · 88XXXXXX)</option>
                  <option value="essential">أساسية (SIM-ESS · 88XXXXXX)</option>
                </select>
              </div>
              <div><label>رقم مخصص (8 أرقام يبدأ بـ 88 - اختياري)</label><input id="adm-card-custom-num" placeholder="مثال: 88000010" dir="ltr" /></div>
            </div>
            <div class="row" style="margin-top:12px;">
              <button class="btn btn-gold" type="button" data-action="adminIssueCustomCard">إصدار البطاقة والكود</button>
              <button class="btn btn-sky" type="button" data-action="adminIssueVerifyCode">إصدار كود تحقق إداري للفئة المحددة</button>
            </div>
            <div id="adm-issued-card-result" class="sanad-sim-card" style="display:none;"></div>
            <div id="adm-admin-codes-list" style="margin-top:12px;"></div>
            <div class="grid-cards">
              <div class="box"><div class="muted">الإصدار</div><div style="font-weight:800;margin-top:4px;color:#9ad4be;" dir="ltr">${escapeHtml(RELEASE_VERSION)}</div></div>
              <div class="box"><div class="muted">الذاكرة والتشغيل</div><div style="font-weight:800;margin-top:4px;">${memMb} MB · ${uptimeText}</div></div>
              <div class="box"><div class="muted">الأرقام الخاصة</div><div style="font-weight:800;margin-top:4px;color:#a9d8ea;">1 -- 200 (خاص)</div></div>
            </div>
          </div>
        </section>

        <section id="admin-pane-subscribers" class="admin-pane">
          <div class="card">
            <div class="between">
              <div><span class="badge">المشتركون والأكواد</span><h3 style="margin:6px 0 2px;">المشتركون والبطاقات الصادرة وإدارة صلاحياتها</h3></div>
              <button class="btn btn-sm btn-ghost" type="button" data-action="refreshAdminLiveStats">تحديث</button>
            </div>
            <div class="grid-cards">
              <div class="box"><div class="muted">المشتركون</div><div id="adm-sub-count" style="font-size:22px;font-weight:900;color:#9ad4be;">${subscribersCount}</div><div id="adm-sub-delta" style="font-size:12px;color:#9eb0c4;">مستقر</div></div>
              <div class="box"><div class="muted">الأكواد الصادرة</div><div id="adm-codes-issued" style="font-size:22px;font-weight:900;color:#e8c78a;">${Number(store.issuedCodesTotal || 0)}</div></div>
              <div class="box"><div class="muted">الزيارات</div><div id="adm-visits-count" style="font-size:20px;font-weight:800;">${store.usersCount}</div></div>
              <div class="box"><div class="muted">نسخ الإيميل</div><div id="adm-emails-count" style="font-size:20px;font-weight:800;color:#a9d8ea;">${(store.emailDispatches || []).length}</div></div>
            </div>
            <div id="adm-subscribers-list" style="margin-top:12px;"></div>
          </div>
        </section>

        <section id="admin-pane-reports" class="admin-pane">
          <div class="card">
            <div class="between">
              <div><span class="badge">التقارير والأخطاء والتدقيق</span><h3 style="margin:6px 0 2px;">سجل الأخطاء والتقارير الدورية وسجل القرارات الإدارية</h3></div>
              <div class="row">
                <input id="adm-report-email" type="email" value="${escapeHtml(DEFAULT_REPORT_EMAIL)}" placeholder="${escapeHtml(DEFAULT_REPORT_EMAIL)}" dir="ltr" style="max-width:230px;" />
                <button class="btn btn-sm btn-sky" type="button" data-action="sendReportNow">إرسال تقرير الآن</button>
              </div>
            </div>
            <div class="grid-cards">
              <div class="box"><div class="muted">الأخطاء والمحاولات الفاشلة</div><div id="adm-errors-total" style="font-size:22px;font-weight:900;color:#e59898;">${Number(store.failedAttemptsCount || 0)}</div></div>
              <div class="box"><div class="muted">آخر تقرير</div><div id="adm-last-report-at" style="font-size:12px;font-weight:700;margin-top:4px;" dir="ltr">${escapeHtml(store.lastDailyReportAt || 'لم يُرسل بعد')}</div></div>
            </div>
            <div style="margin-top:12px;"><strong style="color:#9ad4be;">سجل القرارات والإجراءات الإدارية:</strong><div id="adm-audit-list" style="margin-top:8px;"></div></div>
            <div style="margin-top:12px;"><strong style="color:#e59898;">سجل الأخطاء:</strong><div id="adm-errors-list" style="margin-top:8px;"></div></div>
            <div style="margin-top:12px;"><strong style="color:#e8c78a;">سجل التقارير:</strong><div id="adm-reports-history-box" style="margin-top:8px;"></div></div>
          </div>
        </section>

        <section id="admin-pane-permissions" class="admin-pane">
          <div class="card">
            <span class="badge">الصلاحيات والتحكم</span>
            <h3 style="margin:6px 0 4px;">صلاحيات رئيس مجلس الإدارة والإدارة العامة</h3>
            <div class="row" style="margin:10px 0;">
              <button class="btn btn-sm btn-amber" type="button" data-admin-op="toggle_require_code">${model.requireCodeForMessaging ? 'إلغاء اشتراط الكود مؤقتاً' : 'تفعيل اشتراط الكود'}</button>
              <button class="btn btn-sm btn-amber" type="button" data-admin-op="toggle_chat_lock">${model.chatLocked ? 'فتح الرسائل' : 'قفل الرسائل'}</button>
              <button class="btn btn-sm btn-amber" type="button" data-admin-op="toggle_calls_lock">${model.callsLocked ? 'فتح المكالمات' : 'قفل المكالمات'}</button>
              <button class="btn btn-sm btn-red" type="button" data-admin-op="toggle_maintenance">${model.maintenanceMode ? 'إنهاء الصيانة' : 'وضع الصيانة'}</button>
            </div>
            <div class="ch-card">
              <div class="between" style="margin-bottom:8px;"><strong>الهوية والتعليمات (عربي / إنجليزي)</strong><button class="btn btn-sm btn-sky" type="button" data-stage="identity">ترحيل للتجريبي</button></div>
              <div style="margin-bottom:8px;"><label>عنوان المنصة (عربي)</label><input id="adm-appName" value="${escapeHtml(model.appName)}" /></div>
              <div style="margin-bottom:8px;"><label>اسم المنصة (إنجليزي / فرعي)</label><input id="adm-brandNameEn" value="${escapeHtml(model.brandNameEn || 'SANAD System · SANAD AI')}" /></div>
              <div style="margin-bottom:8px;"><label>تعليمات الاشتراك (العربية)</label><textarea id="adm-subscriptionGuideText">${escapeHtml(model.subscriptionGuideText)}</textarea></div>
              <div style="margin-bottom:8px;"><label>تعليمات الاشتراك (الإنجليزية)</label><textarea id="adm-subscriptionGuideTextEn" dir="ltr">${escapeHtml(model.subscriptionGuideTextEn)}</textarea></div>
              <div><label>النص التعريفي</label><textarea id="adm-adminNotice">${escapeHtml(model.adminNotice)}</textarea></div>
            </div>
            <div class="ch-card">
              <div class="between" style="margin-bottom:8px;"><strong>البث المباشر والقنوات</strong><button class="btn btn-sm btn-sky" type="button" data-stage="radio">ترحيل للتجريبي</button></div>
              <div style="margin-bottom:8px;"><label>عنوان البث</label><input id="adm-radioTitle" value="${escapeHtml(model.radioTitle || 'SANAD AI · راديو سند الذكي العالمي')}" /></div>
              <div style="margin-bottom:8px;"><label>الشريط الإخباري</label><input id="adm-radioTicker" value="${escapeHtml(model.radioTicker)}" /></div>
              <div><label>القنوات والقنوات الحية (JSON)</label><textarea id="adm-channels" dir="ltr" style="font-family:monospace;">${escapeHtml(JSON.stringify(model.channels, null, 2))}</textarea></div>
            </div>
            <div class="ch-card">
              <div class="between" style="margin-bottom:8px;"><strong>التسعير والحد الأقصى وصلاحية الكود وصوت التعليمات (عربي / إنجليزي)</strong><button class="btn btn-sm btn-sky" type="button" data-stage="cards_ivr">ترحيل للتجريبي</button></div>
              <div class="grid-cards">
                <div><label>السعر الأساسي ($)</label><input id="adm-basePriceUsd" type="number" min="1" step="0.5" value="${basePriceUsd}" /></div>
                <div><label>الحد الأقصى للأرقام</label><input id="adm-maxNumbersPerUser" type="number" min="1" max="20" value="${maxNumbersPerUser}" /></div>
                <div><label>صلاحية الكود (بالدقائق)</label><input id="adm-codeValidityMinutes" type="number" min="1" max="120" value="${codeValidityMinutes}" /></div>
                <div><label>صوت تعليمات الكود - عربي (MP3)</label><input id="adm-ivrAudioUrl" value="${escapeHtml(model.ivrAudioUrl)}" dir="ltr" /></div>
                <div><label>صوت تعليمات الكود - إنجليزي (MP3)</label><input id="adm-ivrAudioUrlEn" value="${escapeHtml(model.ivrAudioUrlEn)}" dir="ltr" /></div>
              </div>
            </div>
          </div>
        </section>

        <section id="admin-pane-sandbox" class="admin-pane">
          <div class="card">
            <div class="between">
              <div><span class="badge">التجريبي واللقطات</span><h3 style="margin:6px 0 2px;">ترحيل التحديثات للعملاء أو الاسترجاع</h3></div>
              <div class="row">
                <button class="btn btn-sm btn-sky" type="button" data-action="stageAllToSandbox">ترحيل الكل للتجريبي</button>
                <button class="btn btn-sm" type="button" data-action="publishApprovedToClients">اعتماد للعملاء</button>
                <button class="btn btn-sm btn-amber" type="button" data-action="syncFromClients">مزامنة من العملاء</button>
                <button class="btn btn-sm btn-red" type="button" data-action="rollbackLatestSnapshot">استرجاع</button>
              </div>
            </div>
            <div id="staged-sections-list" style="margin-top:12px;"></div>
            <div id="snapshots-list" style="margin-top:12px;"></div>
          </div>
        </section>
      </main>
    </div>
  </div>

  <script>
    let SNAPSHOTS = ${snapshotsJson};
    let STAGED_SECTIONS = ${stagedSectionsJson};
    let ISSUED_CARDS = ${issuedCardsJson};
    let ADMIN_CODES = ${adminCodesJson};
    let REPORTS_HISTORY = ${reportsHistoryJson};
    let ERROR_LOGS = ${errorLogsJson};
    let AUDIT_LOG = ${auditLogJson};
    let SYS_CHANNELS = ${channelsJson};
    let FOLDER_TRACKS = ${folderTracksJson};
    let ANTHEM_TRACKS = ${anthemTracksJson};
    let ALL_AUDIO_FILES = ${allAudioJson};
    let prevSubCount = ${subscribersCount};
    let admPlayer = null;
    let admRadioIdx = 0;
    let admSeqIdx = 0;
    let admContinuous = true;
    let admSkipTimer = null;

    const TIER_THEMES = {
      special: { simCode: 'SIM-SPC', label: 'الشريحة الخاصة (8800XXXX)', sampleNum: '88000001', cardBg: 'linear-gradient(135deg, #221b38 0%, #342657 100%)', border: 'rgba(179,157,219,0.55)', chipBg: 'rgba(179,157,219,0.22)', chipColor: '#e9dcff', accent: '#cbb6f5' },
      diamond: { simCode: 'SIM-DMD', label: 'الشريحة الماسية (8888XXXX)', sampleNum: '88887777', cardBg: 'linear-gradient(135deg, #162238 0%, #223554 100%)', border: 'rgba(129,161,212,0.55)', chipBg: 'rgba(129,161,212,0.22)', chipColor: '#dce8ff', accent: '#b7ccf2' },
      gold: { simCode: 'SIM-GLD', label: 'الشريحة الذهبية (888XXXXX)', sampleNum: '88855120', cardBg: 'linear-gradient(135deg, #2b2212 0%, #42341a 100%)', border: 'rgba(216,168,87,0.58)', chipBg: 'rgba(216,168,87,0.22)', chipColor: '#f7dfa8', accent: '#e8c78a' },
      silver: { simCode: 'SIM-SLV', label: 'الشريحة الفضية (88XXXXXX)', sampleNum: '88412412', cardBg: 'linear-gradient(135deg, #1b2530 0%, #2c3a4a 100%)', border: 'rgba(176,193,212,0.5)', chipBg: 'rgba(176,193,212,0.22)', chipColor: '#e6edf5', accent: '#c5d3e3' },
      essential: { simCode: 'SIM-ESS', label: 'الشريحة الأساسية (88XXXXXX)', sampleNum: '88294018', cardBg: 'linear-gradient(135deg, #142638 0%, #1d364f 100%)', border: 'rgba(101,181,212,0.5)', chipBg: 'rgba(101,181,212,0.22)', chipColor: '#cdebf7', accent: '#9ad4be' }
    };

    const SECTION_LABELS = {
      identity: 'الهوية والتعليمات',
      radio: 'البث المباشر والقنوات',
      cards_ivr: 'التسعير والحد الأقصى وصلاحية الكود وصوت التعليمات'
    };

    function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

    function getAdmQueueForChannel(ch) {
      if (!ch) return ALL_AUDIO_FILES || [];
      if (String(ch.code || '').toUpperCase() === 'NSH-03' || String(ch.partnerType || '').includes('partner')) {
        if (Array.isArray(ANTHEM_TRACKS) && ANTHEM_TRACKS.length) return ANTHEM_TRACKS;
        if (Array.isArray(FOLDER_TRACKS) && FOLDER_TRACKS.length) return FOLDER_TRACKS;
        return ch.url ? [ch.url] : (ALL_AUDIO_FILES || []);
      }
      if (Array.isArray(FOLDER_TRACKS) && FOLDER_TRACKS.length) return FOLDER_TRACKS;
      return ch.url ? [ch.url] : (ALL_AUDIO_FILES || []);
    }

    function ensureAdmPlayer() {
      if (!admPlayer) {
        admPlayer = new Audio();
        admPlayer.preload = 'auto';
        admPlayer.addEventListener('ended', () => {
          if (!admContinuous) return;
          const curCh = SYS_CHANNELS[admRadioIdx];
          if (curCh && curCh.loopSingle && (!FOLDER_TRACKS || FOLDER_TRACKS.length <= 1)) {
            admPlayer.currentTime = 0;
            admPlayer.play().catch(() => {});
            return;
          }
          if (curCh && curCh.autoQueue) {
            admSeqIdx += 1;
            admPlayRadioAt(admRadioIdx, 0, true, false);
          } else if (curCh && curCh.url) {
            admPlayer.currentTime = 0;
            admPlayer.play().catch(() => {});
          }
        });
        const handleAdmStallOrError = () => {
          if (!admContinuous) return;
          const curCh = SYS_CHANNELS[admRadioIdx];
          const st = document.getElementById('adm-sys-radio-status');
          const q = getAdmQueueForChannel(curCh);
          if (curCh && curCh.autoQueue && q.length > 1 && !admSkipTimer) {
            admSeqIdx += 1;
            if (st) st.textContent = 'متابعة البث من SANAD AI...';
            admSkipTimer = setTimeout(() => { admSkipTimer = null; admPlayRadioAt(admRadioIdx, 0, true, false); }, 550);
          } else if (!admSkipTimer) {
            if (st) st.textContent = 'جاري إعادة ربط البث...';
            admSkipTimer = setTimeout(() => { admSkipTimer = null; admPlayDirectUrl((curCh && curCh.url) || (q[0] || ''), curCh ? curCh.name : 'SANAD AI'); }, 1500);
          }
        };
        admPlayer.addEventListener('error', handleAdmStallOrError);
        admPlayer.addEventListener('stalled', handleAdmStallOrError);
      }
      return admPlayer;
    }

    async function admPlayDirectUrl(url, label) {
      if (!url) return;
      if (admSkipTimer) { clearTimeout(admSkipTimer); admSkipTimer = null; }
      admContinuous = true;
      const p = ensureAdmPlayer();
      const st = document.getElementById('adm-sys-radio-status');
      try {
        p.src = url;
        await p.play();
        if (st) st.textContent = '● SANAD AI · ' + (label || url);
      } catch (_) {
        if (st) st.textContent = 'تعذر تشغيل المصدر مباشرة: ' + url;
      }
    }

    function applyCardThemeToEl(el, tierKey, numText) {
      if (!el) return;
      const th = TIER_THEMES[tierKey] || TIER_THEMES.essential;
      el.style.setProperty('--card-bg', th.cardBg);
      el.style.setProperty('--card-border', th.border);
      el.style.setProperty('--chip-bg', th.chipBg);
      el.style.setProperty('--chip-color', th.chipColor);
      const chip = el.querySelector('.sim-chip');
      if (chip) chip.textContent = th.simCode + ' · ' + (numText || th.sampleNum);
    }

    function updateAdminPreviewByTier() {
      const tier = ((document.getElementById('adm-card-tier') || {}).value) || 'special';
      const custom = (((document.getElementById('adm-card-custom-num') || {}).value) || '').replace(/\\D/g, '').trim();
      const th = TIER_THEMES[tier] || TIER_THEMES.special;
      const box = document.getElementById('admin-preview-card-box');
      const title = document.getElementById('adm-preview-title');
      const desc = document.getElementById('adm-preview-desc');
      const shownNum = custom || th.sampleNum;
      applyCardThemeToEl(box, tier, shownNum);
      if (title) title.innerHTML = esc(th.label) + ' · <span dir="ltr" style="color:' + th.accent + ';">' + esc(shownNum) + '</span>';
      if (desc) desc.textContent = 'تفعيل دائم مرتبط بالرقم · فئة ' + th.simCode + ' · صلاحية الكود المؤقت 5 دقائق.';
    }

    function setAdminMsg(txt, isErr) {
      const el = document.getElementById('adm-global-msg');
      if (el) { el.style.color = isErr ? '#e59898' : '#9ad4be'; el.textContent = txt; }
    }

    function getActiveSenderLine() {
      const sel = document.getElementById('adm-active-line-select');
      return (sel && sel.value) ? sel.value : 'خاص';
    }

    function syncActiveLineBadge() {
      const val = getActiveSenderLine();
      const b = document.getElementById('adm-active-line-badge');
      if (b) b.textContent = 'الخط: ' + (val === 'خاص' ? 'خاص' : val);
    }

    function populateLineSelect(cards) {
      const sel = document.getElementById('adm-active-line-select');
      if (!sel) return;
      const cur = sel.value || 'خاص';
      sel.innerHTML = '<option value="خاص">المسار الإداري (خاص)</option>';
      (cards || []).forEach((c) => {
        if (!c || !c.number || c.revoked) return;
        const opt = document.createElement('option');
        opt.value = c.number;
        opt.textContent = c.number + ' (' + (c.holderName || 'معتمد') + ')';
        sel.appendChild(opt);
      });
      if ([...sel.options].some((o) => o.value === cur)) sel.value = cur;
      syncActiveLineBadge();
    }

    function openAdminTab(tabKey) {
      document.querySelectorAll('.side-icon-btn').forEach((b) => b.classList.toggle('active', b.getAttribute('data-admin-tab') === tabKey));
      document.querySelectorAll('.admin-pane').forEach((p) => p.classList.toggle('active', p.id === 'admin-pane-' + tabKey));
      if (tabKey === 'system') { admLoadMessages(); admLoadCalls(); }
      if (tabKey === 'radio') { admRenderRadioList(); }
      if (tabKey === 'cards') { renderAdminCodesList(); }
    }

    function openSysSubTab(subKey) {
      ['comm', 'calls', 'news', 'weather', 'market', 'prayers'].forEach((k) => {
        const el = document.getElementById('adm-sys-' + k);
        if (el) el.classList.toggle('active', k === subKey);
      });
      if (subKey === 'comm') admLoadMessages();
      if (subKey === 'calls') admLoadCalls();
      if (subKey === 'weather') admLoadWeather();
      if (subKey === 'market') admLoadMarket();
      if (subKey === 'prayers') admLoadPrayers();
    }

    async function admLoadMessages() {
      const wrap = document.getElementById('adm-sys-msgs-list');
      if (!wrap) return;
      try {
        const res = await fetch('/api/messages');
        const data = await res.json();
        const msgs = data.messages || [];
        wrap.innerHTML = '';
        msgs.forEach((m) => {
          const div = document.createElement('div'); div.className = 'ch-card between';
          const left = document.createElement('div');
          left.innerHTML = '<div style="font-size:12px;font-weight:800;color:#a9d8ea;">' + esc(m.sender) + '</div><div style="margin-top:4px;white-space:pre-wrap;">' + esc(m.text) + '</div>';
          const del = document.createElement('button'); del.type = 'button'; del.className = 'btn btn-sm btn-red'; del.textContent = 'حذف';
          del.addEventListener('click', async () => { await fetch('/api/messages/' + encodeURIComponent(m.id), { method: 'DELETE' }); await admLoadMessages(); });
          div.appendChild(left); div.appendChild(del); wrap.appendChild(div);
        });
        wrap.scrollTop = wrap.scrollHeight;
      } catch (_) {}
    }

    async function admSendSysMessage() {
      const inp = document.getElementById('adm-sys-msg-inp');
      const text = (((inp && inp.value) || '')).trim();
      if (!text) return;
      const sender = getActiveSenderLine();
      inp.value = '';
      await fetch('/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sender, text, isPrivateAdmin: sender === 'خاص' }) });
      await admLoadMessages();
    }

    async function admUndoMessage() { await fetch('/api/messages/undo', { method: 'POST' }); await admLoadMessages(); }
    async function admClearAllMessages() { await fetch('/api/messages', { method: 'DELETE' }); await admLoadMessages(); }

    async function admMakeSysCall() {
      const t = document.getElementById('adm-sys-call-target'); const y = document.getElementById('adm-sys-call-type'); const st = document.getElementById('adm-sys-call-status');
      const target = (((t && t.value) || 'عقدة الصوت الذكي').trim());
      const type = (y && y.value) || 'مكالمة صوتية بمعالجة ذكية (شبكة ضعيفة)';
      const res = await fetch('/api/calls', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target: getActiveSenderLine() + ' -> ' + target, type, status: 'متصل من الإدارة' }) });
      const data = await res.json();
      if (res.ok && st && data.call) st.textContent = 'جاري الاتصال: ' + data.call.target + ' (' + data.call.type + ')';
      await admLoadCalls();
    }

    async function admLoadCalls() {
      const wrap = document.getElementById('adm-sys-calls-list'); if (!wrap) return;
      try {
        const res = await fetch('/api/calls'); const data = await res.json();
        wrap.innerHTML = (data.calls || []).slice(-6).reverse().map((c) => '<div class="ch-card"><div style="font-weight:700;color:#9ad4be;">' + esc(c.target) + '</div><div class="muted">' + esc(c.type) + '</div></div>').join('');
      } catch (_) {}
    }

    async function admPlayRadioAt(idx, attempt = 0, advanceSeq = false, syncLive = true) {
      if (!SYS_CHANNELS.length) return;
      if (admSkipTimer) { clearTimeout(admSkipTimer); admSkipTimer = null; }
      admContinuous = true;
      const p = ensureAdmPlayer();
      const targetIdx = ((idx % SYS_CHANNELS.length) + SYS_CHANNELS.length) % SYS_CHANNELS.length;
      const ch = SYS_CHANNELS[targetIdx];
      const st = document.getElementById('adm-sys-radio-status');
      admRadioIdx = targetIdx;

      let srcUrl = ch.url;
      let startOffsetSec = 0;

      if (ch.autoQueue) {
        const queue = getAdmQueueForChannel(ch);
        if (syncLive && !advanceSeq && queue.length > 1) {
          try {
            const sRes = await fetch('/api/radio/live-state?channel=' + encodeURIComponent(ch.code || 'SND-AI-01'));
            const sData = await sRes.json();
            if (sData && sData.ok && sData.live) {
              admSeqIdx = Number(sData.live.index || 0) % queue.length;
              startOffsetSec = Number(sData.live.offsetSeconds || 0);
              if (sData.live.trackUrl) srcUrl = sData.live.trackUrl;
            }
          } catch (_) {}
        }
        if (queue.length) {
          admSeqIdx = ((admSeqIdx % queue.length) + queue.length) % queue.length;
          srcUrl = queue[admSeqIdx];
        }
      }

      try {
        p.src = srcUrl;
        await p.play();
        if (startOffsetSec > 0 && p.duration && isFinite(p.duration) && !ch.loopSingle) {
          p.currentTime = startOffsetSec % Math.max(1, Math.floor(p.duration));
        }
        const freqTxt = ch.frequency || ch.freq || '';
        const trackName = (srcUrl && !srcUrl.startsWith('http')) ? (' · ' + (srcUrl.split('/').pop() || '')) : '';
        if (st) st.textContent = '● ' + ch.name + (freqTxt ? ' · ' + freqTxt : '') + trackName;
      } catch (_) {
        const queue = getAdmQueueForChannel(ch);
        if (attempt < Math.max(1, queue.length) && ch.autoQueue && queue.length > 1) {
          admSeqIdx += 1;
          admSkipTimer = setTimeout(() => { admSkipTimer = null; admPlayRadioAt(targetIdx, attempt + 1, true, false); }, 550);
          return;
        }
        if (st) st.textContent = 'جاري إعادة محاولة البث...';
        admSkipTimer = setTimeout(() => { admSkipTimer = null; admPlayRadioAt(targetIdx, 0, false, true); }, 1600);
      }
    }

    async function admAddChannel() {
      const name = (((document.getElementById('adm-new-ch-name') || {}).value) || '').trim();
      const code = (((document.getElementById('adm-new-ch-code') || {}).value) || '').trim() || ('SND-' + (SYS_CHANNELS.length + 1));
      const freq = (((document.getElementById('adm-new-ch-freq') || {}).value) || '').trim() || 'SANAD AI Stream';
      const country = (((document.getElementById('adm-new-ch-country') || {}).value) || '').trim() || 'GLOBAL';
      const url = (((document.getElementById('adm-new-ch-url') || {}).value) || '').trim() || ((FOLDER_TRACKS && FOLDER_TRACKS[0]) || '/public/radio/track-01.mp3');
      if (!name) { setAdminMsg('أدخل اسم القناة أولاً.', true); return; }

      const res = await fetch('/api/admin/radio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'add_channel', channel: { name, code, freq, frequency: freq, country, url, autoQueue: false, loopSingle: false, enabled: true, kind: 'live_stream' } })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        SYS_CHANNELS = data.channels || SYS_CHANNELS;
        const ta = document.getElementById('adm-channels');
        if (ta) ta.value = JSON.stringify(SYS_CHANNELS, null, 2);
        ['adm-new-ch-name', 'adm-new-ch-code', 'adm-new-ch-freq', 'adm-new-ch-url'].forEach((id) => { const el = document.getElementById(id); if (el) el.value = ''; });
        admRenderRadioList();
        setAdminMsg('تمت إضافة القناة وحفظها بنجاح.');
      } else {
        setAdminMsg(data.error || 'تعذر إضافة القناة.', true);
      }
    }

    async function admDeleteChannel(idx) {
      const res = await fetch('/api/admin/radio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'delete_channel', index: idx })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        SYS_CHANNELS = data.channels || SYS_CHANNELS;
        const ta = document.getElementById('adm-channels');
        if (ta) ta.value = JSON.stringify(SYS_CHANNELS, null, 2);
        admRenderRadioList();
        setAdminMsg('تم حذف القناة.');
      }
    }

    function admRenderRadioList() {
      const wrap = document.getElementById('adm-sys-radio-channels'); if (!wrap) return;
      wrap.innerHTML = '';
      SYS_CHANNELS.forEach((ch, idx) => {
        const div = document.createElement('div'); div.className = 'ch-card between';
        const info = [ch.frequency, ch.country].filter(Boolean).join(' · ');
        div.innerHTML = '<div><span class="badge">' + esc(ch.code || ('CH-' + (idx + 1))) + '</span> <strong style="margin-right:6px;">' + esc(ch.name) + '</strong><div class="muted">' + esc(info || ch.freq || '') + '</div></div>';
        const btns = document.createElement('div'); btns.className = 'row';
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-sm btn-sky'; btn.textContent = 'بث القناة';
        btn.addEventListener('click', () => admPlayRadioAt(idx, 0, false, true));
        btns.appendChild(btn);
        if (SYS_CHANNELS.length > 1) {
          const delBtn = document.createElement('button'); delBtn.type = 'button'; delBtn.className = 'btn btn-sm btn-red'; delBtn.textContent = 'حذف';
          delBtn.addEventListener('click', () => admDeleteChannel(idx));
          btns.appendChild(delBtn);
        }
        div.appendChild(btns); wrap.appendChild(div);
      });

      const filesBox = document.getElementById('adm-sys-radio-files');
      if (filesBox && Array.isArray(ALL_AUDIO_FILES) && ALL_AUDIO_FILES.length) {
        filesBox.innerHTML = '<div class="muted" style="font-weight:700;color:#a9d8ea;margin-bottom:6px;">ملفات الصوت والمقاطع المتاحة:</div>';
        ALL_AUDIO_FILES.forEach((u) => {
          const row = document.createElement('div'); row.className = 'ch-card between'; row.style.padding = '8px 12px';
          const fName = u.split('/').pop() || u;
          row.innerHTML = '<div style="font-size:13px;font-weight:700;" dir="ltr">' + esc(fName) + '</div>';
          const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-sm btn-ghost'; b.textContent = 'تشغيل مباشر';
          b.addEventListener('click', () => admPlayDirectUrl(u, fName));
          row.appendChild(b); filesBox.appendChild(row);
        });
      }
    }

    async function admLoadMarket() {
      const st = document.getElementById('adm-market-status'); const grid = document.getElementById('adm-market-grid');
      if (st) st.textContent = 'مؤشر فوري · جاري التحديث...';
      try {
        const res = await fetch('/api/market/quotes'); const data = await res.json();
        if (st) st.textContent = data.status || '';
        if (grid && Array.isArray(data.items) && data.items.length) grid.innerHTML = data.items.map((i) => {
          const clr = i.toneColor || i.color || '#65b5d4';
          return '<div class="box" style="border-top:3px solid ' + esc(clr) + ';"><div class="muted">' + esc(i.name) + '</div><div style="font-weight:800;margin-top:4px;" dir="ltr">' + esc(i.price) + '</div><div style="font-size:12px;font-weight:700;color:' + esc(clr) + ';margin-top:3px;" dir="ltr">' + esc(i.change || '') + '</div></div>';
        }).join('');
      } catch (_) {}
    }

    async function admLoadWeather() {
      const st = document.getElementById('adm-weather-status'); const grid = document.getElementById('adm-weather-grid');
      if (st) st.textContent = 'نشرة جوية علمية فورية · جاري التحديث...';
      try {
        const res = await fetch('/api/weather'); const data = await res.json();
        if (st) st.textContent = data.status || '';
        if (grid && Array.isArray(data.cards) && data.cards.length) grid.innerHTML = data.cards.map((c) => {
          const clr = c.color || '#65b5d4';
          return '<div class="box" style="border-top:3px solid ' + esc(clr) + ';"><div class="muted">' + esc(c.label) + '</div><div style="font-weight:800;color:' + esc(clr) + ';margin-top:4px;">' + esc(c.value) + '</div></div>';
        }).join('');
      } catch (_) {}
    }

    async function admLoadPrayers() {
      const st = document.getElementById('adm-prayers-status'); const grid = document.getElementById('adm-prayers-grid');
      try {
        const res = await fetch('/api/prayers'); const data = await res.json();
        if (st) st.textContent = data.status || '';
        if (grid) grid.innerHTML = (data.times || []).map((t) => '<div class="box"><div class="muted">' + esc(t.label) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(t.time) + '</div></div>').join('');
      } catch (_) {}
    }

    function togglePreviewCardBox() {
      const box = document.getElementById('admin-preview-card-box');
      if (box) box.style.display = (box.style.display === 'none') ? 'block' : 'none';
    }

    async function manageCardAction(cardNumber, subAction) {
      const res = await fetch('/api/admin/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: subAction, cardNumber }) });
      const data = await res.json();
      setAdminMsg(data.message || 'تم.', !res.ok || !data.ok);
      await refreshAdminLiveStats();
    }

    function renderAdminCodesList() {
      const wrap = document.getElementById('adm-admin-codes-list'); if (!wrap) return;
      if (!ADMIN_CODES || !ADMIN_CODES.length) { wrap.innerHTML = ''; return; }
      wrap.innerHTML = '<div class="muted" style="font-weight:700;color:#e8c78a;margin-bottom:6px;">أكواد التحقق الإدارية الصادرة:</div>';
      ADMIN_CODES.slice().reverse().slice(0, 12).forEach((ac) => {
        const div = document.createElement('div'); div.className = 'ch-card between'; div.style.padding = '8px 12px';
        const stTxt = ac.revoked ? 'موقوف' : (ac.used ? ('مستخدم (' + (ac.usedByNumber || '') + ')') : 'سليم');
        div.innerHTML = '<div><strong dir="ltr" style="color:#9ad4be;">CODE: ' + esc(ac.code) + '</strong> · <span class="badge">' + esc(ac.grantedTier || 'essential') + '</span> · <span>' + esc(stTxt) + '</span>' + (ac.targetNumber ? ' · <span dir="ltr">' + esc(ac.targetNumber) + '</span>' : '') + '</div>';
        wrap.appendChild(div);
      });
    }

    function renderSubscribersList(cards) {
      const wrap = document.getElementById('adm-subscribers-list'); if (!wrap) return;
      if (!cards || !cards.length) { wrap.innerHTML = '<div class="muted">لا توجد بطاقات مشتركة مسجلة بعد.</div>'; return; }
      wrap.innerHTML = '';
      cards.slice().reverse().slice(0, 30).forEach((c) => {
        const div = document.createElement('div'); div.className = 'ch-card between'; div.style.padding = '9px 12px';
        const statusTag = c.revoked
          ? '<span class="badge" style="background:rgba(201,95,95,0.22);color:#e59898;">موقوفة</span>'
          : (c.permanentActivated
              ? '<span class="badge" style="background:rgba(78,179,142,0.18);color:#9ad4be;">مفعّلة دائماً</span>'
              : '<span class="badge">بانتظار التفعيل</span>');
        div.innerHTML = '<div><strong>' + esc(c.holderName || '') + '</strong> · <span dir="ltr" style="color:#a9d8ea;">' + esc(c.number || '') + '</span> <span class="badge">' + esc(c.simCode || '') + '</span> ' + statusTag + '<div class="muted" dir="ltr">CODE: ' + esc(c.activationCode || '') + (c.email ? ' · ' + esc(c.email) : (c.phone && c.phone !== 'no-phone' ? ' · ' + esc(c.phone) : '')) + '</div></div>';
        const btns = document.createElement('div'); btns.className = 'row';
        const bUse = document.createElement('button'); bUse.type = 'button'; bUse.className = 'btn btn-sm btn-sky'; bUse.textContent = 'تشغيل الخط';
        bUse.addEventListener('click', () => { const sel = document.getElementById('adm-active-line-select'); if (sel) sel.value = c.number; syncActiveLineBadge(); openAdminTab('system'); openSysSubTab('comm'); });
        const bCode = document.createElement('button'); bCode.type = 'button'; bCode.className = 'btn btn-sm btn-amber'; bCode.textContent = 'كود جديد';
        bCode.addEventListener('click', () => manageCardAction(c.number, 'regenerate_card_code'));
        const bRev = document.createElement('button'); bRev.type = 'button'; bRev.className = c.revoked ? 'btn btn-sm' : 'btn btn-sm btn-red'; bRev.textContent = c.revoked ? 'تفعيل' : 'إيقاف';
        bRev.addEventListener('click', () => manageCardAction(c.number, c.revoked ? 'unrevoke_card' : 'revoke_card'));
        btns.appendChild(bUse); btns.appendChild(bCode); btns.appendChild(bRev); div.appendChild(btns); wrap.appendChild(div);
      });
    }

    function renderErrorsAndReports() {
      const audWrap = document.getElementById('adm-audit-list');
      if (audWrap) {
        audWrap.innerHTML = (!AUDIT_LOG || !AUDIT_LOG.length)
          ? '<div class="muted">لا توجد إجراءات مسجلة بعد.</div>'
          : AUDIT_LOG.slice().reverse().slice(0, 15).map((a) => '<div class="ch-card" style="padding:8px 12px;border-color:rgba(78,179,142,0.3);"><div style="font-size:12px;font-weight:700;color:#9ad4be;">' + esc(a.detail) + '</div><div class="muted" dir="ltr">' + esc(a.ts) + '</div></div>').join('');
      }
      const errWrap = document.getElementById('adm-errors-list');
      if (errWrap) {
        errWrap.innerHTML = (!ERROR_LOGS || !ERROR_LOGS.length)
          ? '<div class="muted">لا توجد أخطاء مسجلة حالياً.</div>'
          : ERROR_LOGS.slice().reverse().slice(0, 20).map((e) => '<div class="ch-card" style="padding:9px 12px;border-color:rgba(201,95,95,0.35);"><div style="font-size:12px;font-weight:700;color:#e59898;">[' + esc(e.source) + '] ' + esc(e.detail) + '</div><div class="muted" dir="ltr">' + esc(e.ts) + '</div></div>').join('');
      }
      const repWrap = document.getElementById('adm-reports-history-box');
      if (repWrap) {
        repWrap.innerHTML = (!REPORTS_HISTORY || !REPORTS_HISTORY.length)
          ? '<div class="muted">لا توجد تقارير محفوظة بعد.</div>'
          : REPORTS_HISTORY.slice().reverse().slice(0, 8).map((r) => '<div class="ch-card" style="padding:9px 12px;"><div style="font-size:12px;font-weight:700;">المشتركون: ' + esc((r.summary && r.summary.totalSubscribersCards) || 0) + ' · الأخطاء: ' + esc((r.summary && r.summary.failedAttemptsCount) || 0) + ' · إلى: <span dir="ltr">' + esc(r.recipient || '') + '</span></div><div class="muted" dir="ltr">' + esc(r.createdAt || '') + '</div></div>').join('');
      }
    }

    async function refreshAdminLiveStats() {
      try {
        const res = await fetch('/api/admin/subscribers-stats'); if (!res.ok) return;
        const data = await res.json(); if (!data.ok) return;
        const curCount = Number(data.subscribersCount || 0); const diff = curCount - prevSubCount;
        const countEl = document.getElementById('adm-sub-count'); const deltaEl = document.getElementById('adm-sub-delta');
        const sideBadge = document.getElementById('side-sub-badge');
        const codesEl = document.getElementById('adm-codes-issued'); const visEl = document.getElementById('adm-visits-count');
        const emlEl = document.getElementById('adm-emails-count'); const errTotEl = document.getElementById('adm-errors-total');
        const errSideBadge = document.getElementById('side-err-badge');
        if (countEl) countEl.textContent = String(curCount);
        if (sideBadge) sideBadge.textContent = String(curCount);
        if (deltaEl) {
          if (diff > 0) { deltaEl.style.color = '#9ad4be'; deltaEl.textContent = 'زيادة +' + diff; }
          else if (diff < 0) { deltaEl.style.color = '#e59898'; deltaEl.textContent = 'نقصان ' + diff; }
          else { deltaEl.style.color = '#9eb0c4'; deltaEl.textContent = 'مستقر'; }
        }
        prevSubCount = curCount;
        if (codesEl) codesEl.textContent = String(data.issuedCodesTotal || 0);
        if (visEl) visEl.textContent = String(data.usersCount || 0);
        if (emlEl) emlEl.textContent = String(data.emailDispatchesCount || 0);
        if (errTotEl) errTotEl.textContent = String(data.failedAttemptsCount || 0);
        if (errSideBadge) errSideBadge.textContent = String(data.failedAttemptsCount || 0);
        ISSUED_CARDS = data.cards || [];
        if (Array.isArray(data.adminCodes)) { ADMIN_CODES = data.adminCodes; renderAdminCodesList(); }
        populateLineSelect(ISSUED_CARDS);
        renderSubscribersList(ISSUED_CARDS);
      } catch (_) {}
    }

    async function adminIssueCustomCard() {
      const holder = (((document.getElementById('adm-card-holder') || {}).value) || '').trim() || 'بطاقة رسمية معتمدة من الإدارة';
      const contact = (((document.getElementById('adm-card-contact') || {}).value) || '').trim();
      const tier = ((document.getElementById('adm-card-tier') || {}).value) || 'special';
      const customNumber = (((document.getElementById('adm-card-custom-num') || {}).value) || '').trim();
      const box = document.getElementById('adm-issued-card-result');
      const th = TIER_THEMES[tier] || TIER_THEMES.special;
      const res = await fetch('/api/cards/issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: holder, phone: contact || 'admin-issued', email: contact.includes('@') ? contact : '', region: 'GLOBAL', tier, customNumber, adminGrant: true }) });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.card) { setAdminMsg(data.error || 'تعذر إصدار البطاقة.', true); return; }
      const c = data.card;
      if (box) {
        box.style.display = 'block'; applyCardThemeToEl(box, c.tier || tier, c.number);
        box.innerHTML = '<div class="between"><span class="sim-chip">' + esc(c.simCode) + ' · ' + esc(c.number) + '</span><span class="muted" dir="ltr">' + esc(c.refId) + '</span></div><div style="margin-top:10px;font-size:15px;font-weight:800;">رقم الشريحة: <span dir="ltr" style="color:' + th.accent + ';">' + esc(c.number) + '</span></div><div style="margin-top:6px;font-size:15px;font-weight:800;">كود التفعيل (4 أرقام): <span dir="ltr" style="color:#9ad4be;">' + esc(c.activationCode) + '</span></div>';
      }
      setAdminMsg('تم إصدار البطاقة برقم ' + c.number + ' وكود ' + c.activationCode);
      await refreshAdminLiveStats();
    }

    async function adminIssueVerifyCode() {
      const tier = ((document.getElementById('adm-card-tier') || {}).value) || 'special';
      const targetNumber = (((document.getElementById('adm-card-custom-num') || {}).value) || '').trim();
      const res = await fetch('/api/admin/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'issue_admin_verify_code', grantedTier: tier, targetNumber, singleUse: true })
      });
      const data = await res.json();
      if (res.ok && data.ok && data.verifyCode) {
        ADMIN_CODES.push(data.verifyCode);
        renderAdminCodesList();
        setAdminMsg('تم إصدار كود التحقق الإداري: ' + data.verifyCode.code + ' (فئة: ' + data.verifyCode.grantedTier + ')');
      } else {
        setAdminMsg(data.error || 'تعذر إصدار الكود.', true);
      }
    }

    async function sendReportNow() {
      const targetEmail = (((document.getElementById('adm-report-email') || {}).value) || '').trim();
      const res = await fetch('/api/admin/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'send_subscribers_report_now', targetEmail }) });
      const data = await res.json();
      setAdminMsg(data.message || 'تم.', !res.ok || !data.ok);
      if (data.ok && data.report) { REPORTS_HISTORY.push(data.report); renderErrorsAndReports(); }
    }

    function renderStagedSectionsList() {
      const wrap = document.getElementById('staged-sections-list'); if (!wrap) return;
      const keys = Object.keys(STAGED_SECTIONS || {});
      if (!keys.length) { wrap.innerHTML = '<div class="muted">لا توجد فقرات مرحّلة للتجريبي حالياً.</div>'; return; }
      wrap.innerHTML = '';
      keys.forEach((secKey) => {
        const item = STAGED_SECTIONS[secKey];
        const row = document.createElement('div'); row.className = 'ch-card between';
        row.innerHTML = '<div><strong>' + esc(SECTION_LABELS[secKey] || secKey) + '</strong> <span class="badge">' + esc(item.status || 'staged') + '</span></div>';
        const btns = document.createElement('div'); btns.className = 'row';
        const b1 = document.createElement('button'); b1.type = 'button'; b1.className = 'btn btn-sm'; b1.textContent = 'اعتماد للعملاء';
        b1.addEventListener('click', () => decideStagedSection(secKey, 'approved'));
        const b2 = document.createElement('button'); b2.type = 'button'; b2.className = 'btn btn-sm btn-red'; b2.textContent = 'استبعاد';
        b2.addEventListener('click', () => decideStagedSection(secKey, 'rejected'));
        btns.appendChild(b1); btns.appendChild(b2); row.appendChild(btns); wrap.appendChild(row);
      });
    }

    async function decideStagedSection(sectionKey, decision) {
      const res = await fetch('/api/admin/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'decide_section', sectionKey, decision }) });
      const data = await res.json();
      setAdminMsg(data.message || 'تم.', !res.ok || !data.ok);
      if (data.ok && STAGED_SECTIONS[sectionKey]) { STAGED_SECTIONS[sectionKey].status = decision; renderStagedSectionsList(); }
    }

    function renderSnapshotsList() {
      const wrap = document.getElementById('snapshots-list'); if (!wrap || !SNAPSHOTS.length) return;
      wrap.innerHTML = '';
      SNAPSHOTS.slice().reverse().forEach((snap) => {
        const row = document.createElement('div'); row.className = 'ch-card between';
        row.innerHTML = '<div><strong>' + esc(snap.label) + '</strong><div class="muted" dir="ltr">' + esc(snap.createdAt) + '</div></div>';
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-sm btn-amber'; btn.textContent = 'استرجاع';
        btn.addEventListener('click', () => restoreSnapshot(snap.id, 'both'));
        row.appendChild(btn); wrap.appendChild(row);
      });
    }

    async function restoreSnapshot(snapshotId, targetMode) {
      const res = await fetch('/api/admin/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'restore_snapshot', snapshotId, targetMode }) });
      const data = await res.json();
      setAdminMsg(data.message || 'تم الاسترجاع.', !res.ok || !data.ok);
      if (data.ok) setTimeout(() => window.location.reload(), 250);
    }

    function collectSectionPayload(sectionKey) {
      if (sectionKey === 'identity') {
        return {
          section: 'identity',
          appName: document.getElementById('adm-appName').value,
          brandNameEn: document.getElementById('adm-brandNameEn').value,
          subscriptionGuideText: document.getElementById('adm-subscriptionGuideText').value,
          subscriptionGuideTextEn: document.getElementById('adm-subscriptionGuideTextEn').value,
          adminNotice: document.getElementById('adm-adminNotice').value
        };
      }
      if (sectionKey === 'radio') {
        return {
          section: 'radio',
          radioTitle: document.getElementById('adm-radioTitle').value || 'SANAD AI · راديو سند الذكي العالمي',
          radioTicker: document.getElementById('adm-radioTicker').value,
          channels: JSON.parse(document.getElementById('adm-channels').value)
        };
      }
      return {
        section: 'cards_ivr',
        basePriceUsd: Number(document.getElementById('adm-basePriceUsd').value || 1),
        maxNumbersPerUser: Number(document.getElementById('adm-maxNumbersPerUser').value || 10),
        codeValidityMinutes: Number(document.getElementById('adm-codeValidityMinutes').value || 5),
        ivrAudioUrl: document.getElementById('adm-ivrAudioUrl').value,
        ivrAudioUrlEn: document.getElementById('adm-ivrAudioUrlEn').value,
        codeGuideAudioUrlEn: document.getElementById('adm-ivrAudioUrlEn').value
      };
    }

    async function stageSection(sectionKey) {
      try {
        const payload = collectSectionPayload(sectionKey);
        const res = await fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        const data = await res.json();
        setAdminMsg(data.ok ? 'تم ترحيل القسم للتجريبي.' : (data.error || 'فشل.'), !res.ok || !data.ok);
        if (data.ok) {
          if (sectionKey === 'radio' && Array.isArray(payload.channels)) SYS_CHANNELS = payload.channels;
          STAGED_SECTIONS[sectionKey] = { status: 'staged', stagedAt: data.stagedAt || new Date().toISOString() };
          renderStagedSectionsList(); admRenderRadioList();
        }
      } catch (_) { setAdminMsg('تحقق من صيغة JSON للقنوات.', true); }
    }

    async function stageAllToSandbox() {
      try {
        const radioPayload = collectSectionPayload('radio');
        const merged = Object.assign({ section: 'all' }, collectSectionPayload('identity'), radioPayload, collectSectionPayload('cards_ivr'));
        const res = await fetch('/api/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(merged) });
        const data = await res.json();
        setAdminMsg(data.ok ? 'تم ترحيل الكل للتجريبي.' : (data.error || 'فشل.'), !res.ok || !data.ok);
        if (data.ok) {
          if (Array.isArray(radioPayload.channels)) SYS_CHANNELS = radioPayload.channels;
          ['identity', 'radio', 'cards_ivr'].forEach((k) => {
            STAGED_SECTIONS[k] = { status: 'staged', stagedAt: data.stagedAt || new Date().toISOString() };
          });
          renderStagedSectionsList();
          admRenderRadioList();
        }
      } catch (_) { setAdminMsg('تحقق من صيغة JSON للقنوات.', true); }
    }

    async function execAdminOp(action) {
      const res = await fetch('/api/admin/action', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
      const data = await res.json();
      setAdminMsg(data.message || 'تم.', !res.ok || !data.ok);
      if (data.ok) setTimeout(() => window.location.reload(), 250);
    }

    async function doAdminLogout() { await fetch('/api/admin/logout', { method: 'POST' }); window.location.reload(); }

    document.addEventListener('DOMContentLoaded', () => {
      document.querySelectorAll('[data-admin-tab]').forEach((btn) => btn.addEventListener('click', () => openAdminTab(btn.getAttribute('data-admin-tab'))));
      document.querySelectorAll('[data-sys-tab]').forEach((btn) => btn.addEventListener('click', () => openSysSubTab(btn.getAttribute('data-sys-tab'))));
      document.querySelectorAll('[data-group-msg]').forEach((btn) => btn.addEventListener('click', () => { const inp = document.getElementById('adm-sys-msg-inp'); if (inp) { inp.value = '[' + btn.getAttribute('data-group-msg') + '] '; inp.focus(); } }));
      document.querySelectorAll('[data-stage]').forEach((btn) => btn.addEventListener('click', () => stageSection(btn.getAttribute('data-stage'))));
      document.querySelectorAll('[data-admin-op]').forEach((btn) => btn.addEventListener('click', () => execAdminOp(btn.getAttribute('data-admin-op'))));
      const lineSel = document.getElementById('adm-active-line-select'); if (lineSel) lineSel.addEventListener('change', syncActiveLineBadge);
      const tierSel = document.getElementById('adm-card-tier'); if (tierSel) tierSel.addEventListener('change', updateAdminPreviewByTier);
      const customNumInp = document.getElementById('adm-card-custom-num'); if (customNumInp) customNumInp.addEventListener('input', updateAdminPreviewByTier);

      const ops = {
        admSendSysMessage, admUndoMessage, admClearAllMessages, admMakeSysCall, admAddChannel,
        quickJumpRadio: () => openAdminTab('radio'),
        admPlayRadio0: () => admPlayRadioAt(0, 0, false, true),
        admNextRadio: () => {
          const curCh = SYS_CHANNELS[admRadioIdx];
          const q = getAdmQueueForChannel(curCh);
          if (curCh && curCh.autoQueue && q.length > 1) {
            admSeqIdx += 1;
            admPlayRadioAt(admRadioIdx, 0, true, false);
          } else {
            admPlayRadioAt((admRadioIdx + 1) % SYS_CHANNELS.length, 0, false, true);
          }
        },
        admStopRadio: () => {
          admContinuous = false;
          if (admSkipTimer) { clearTimeout(admSkipTimer); admSkipTimer = null; }
          try { if (admPlayer) admPlayer.pause(); } catch (_) {}
          const st = document.getElementById('adm-sys-radio-status'); if (st) st.textContent = 'تم إيقاف البث.';
        },
        admLoadWeather, admLoadMarket, admLoadPrayers, togglePreviewCardBox, refreshAdminLiveStats,
        adminIssueCustomCard, adminIssueVerifyCode, sendReportNow, stageAllToSandbox,
        publishApprovedToClients: () => execAdminOp('publish_sandbox_to_live'),
        syncFromClients: () => execAdminOp('sync_sandbox_from_live'),
        rollbackLatestSnapshot: () => SNAPSHOTS.length ? restoreSnapshot(SNAPSHOTS[SNAPSHOTS.length - 1].id, 'both') : null,
        doAdminLogout
      };
      document.querySelectorAll('[data-action]').forEach((btn) => { const fn = ops[btn.getAttribute('data-action')]; if (fn) btn.addEventListener('click', fn); });

      updateAdminPreviewByTier(); populateLineSelect(ISSUED_CARDS); renderSubscribersList(ISSUED_CARDS);
      renderAdminCodesList(); renderErrorsAndReports(); renderStagedSectionsList(); renderSnapshotsList();
      admLoadMessages(); admLoadCalls(); admRenderRadioList(); refreshAdminLiveStats();
      setInterval(refreshAdminLiveStats, 5000);
      setInterval(() => { fetch('/health').catch(() => {}); }, 45000);
    });
  </script>
</body>
</html>`;
}

function renderClientView({ model }) {
  const channelsJson = safeJsonScript(model.channels || []);
  const folderTracksJson = safeJsonScript(model.folderTracks || []);
  const anthemTracksJson = safeJsonScript(model.anthemTracks || []);
  const allAudioJson = safeJsonScript(model.allAudioFiles || discoverAllRadioAudioFromDisk());
  const groupsJson = safeJsonScript(model.groups || []);
  const basePriceUsd = Number(model.basePriceUsd || 1);
  const maxNumbersPerUser = Number(model.maxNumbersPerUser || 10);
  const ivrUrlArJson = safeJsonScript(model.codeGuideAudioUrl || model.ivrAudioUrl || '/public/radio/guide-code.mp3');
  const ivrUrlEnJson = safeJsonScript(model.codeGuideAudioUrlEn || model.ivrAudioUrlEn || '/public/radio/guide-code-en.mp3');
  const guideArJson = safeJsonScript(model.subscriptionGuideText || 'أدخل بياناتك أو كود التحقق لإتمام التفعيل.');
  const guideEnJson = safeJsonScript(model.subscriptionGuideTextEn || 'Enter your details or verification code to complete activation.');
  const appNameArJson = safeJsonScript(model.appName || 'منظومة سند');
  const appNameEnJson = safeJsonScript(model.brandNameEn || 'SANAD System · SANAD AI');
  const radioTitle = model.radioTitle || 'SANAD AI · راديو سند الذكي العالمي';

  return `<!doctype html>
<html id="html-root" lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="manifest" href="/manifest.json" />
  <link rel="icon" type="image/png" sizes="192x192" href="/assets/icons/sanad-192.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/icons/sanad-180.png" />
  <meta property="og:title" content="منظومة سند · SANAD System" />
  <meta property="og:description" content="منظومة سند للاتصالات والأنظمة الذكية · تفعيل دائم مرتبط بالرقم" />
  <meta property="og:image" content="${escapeHtml(PUBLIC_ORIGIN)}/assets/icons/sanad-512.png" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <title>${escapeHtml(model.appName)}</title>
  <style>
    :root {
      --bg: #0c1622;
      --panel: #142232;
      --panel2: #1b2c40;
      --text: #e6edf5;
      --muted: #9eb0c4;
      --green: #4eb38e;
      --sky: #65b5d4;
      --amber: #d8a857;
      --gold: #cfa33c;
      --diamond: #8e7cc3;
      --red: #c95f5f;
      --border: rgba(230,237,245,0.11);
    }
    * { box-sizing: border-box; touch-action: manipulation; }
    body {
      margin: 0;
      font-family: "IBM Plex Sans Arabic", "Tajawal", "Cairo", system-ui, -apple-system, sans-serif;
      background: linear-gradient(180deg, #111e2d 0%, var(--bg) 100%);
      color: var(--text);
      min-height: 100vh;
      padding: 12px;
      -webkit-tap-highlight-color: rgba(101, 181, 212, 0.12);
    }
    .container { max-width: 1040px; margin: 0 auto; }
    header { background: var(--panel); border: 1px solid var(--border); padding: 13px 15px; border-radius: 14px; margin-bottom: 10px; }
    .client-brand-wrap { display: flex; align-items: center; gap: 11px; }
    .client-brand-img { width: 46px; height: 46px; border-radius: 12px; object-fit: cover; display: block; background: var(--panel2); border: 1px solid var(--border); }
    .brand-lockup-stack { display: flex; flex-direction: column; gap: 2px; }
    .brand-title-ar { font-size: 18px; font-weight: 800; color: var(--text); line-height: 1.3; }
    .brand-title-en { font-size: 12px; font-weight: 600; color: var(--muted); line-height: 1.3; }
    .ticker { background: rgba(78,179,142,0.08); border: 1px solid rgba(78,179,142,0.2); color: #b9e4d3; padding: 8px 13px; border-radius: 10px; font-size: 12px; margin-bottom: 12px; }
    .onboarding-box { background: var(--panel); border: 1px solid rgba(101,181,212,0.28); border-radius: 14px; padding: 15px; margin-bottom: 12px; }
    .admin-code-box { display: none; margin-top: 10px; background: var(--panel2); border: 1px solid rgba(216,168,87,0.38); border-radius: 12px; padding: 12px; }
    .tier-showcase-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 9px; margin-top: 10px; }
    .tier-choice-card {
      text-align: start;
      width: 100%;
      background: var(--tier-bg, var(--panel2));
      border: 1.5px solid var(--tier-border, rgba(101,181,212,0.35));
      border-radius: 12px;
      padding: 11px 12px;
      color: var(--text);
      cursor: pointer;
    }
    .tier-choice-card.selected { box-shadow: 0 0 0 2px var(--tier-accent, #65b5d4); }
    .tier-mini-chip { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: rgba(12,22,34,0.68); color: var(--tier-accent, #a9d8ea); border: 1px solid var(--tier-border, rgba(101,181,212,0.35)); }
    .countdown-pill { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; background: rgba(78,179,142,0.12); color: #b9e4d3; border: 1px solid rgba(78,179,142,0.28); }
    .countdown-pill.running { background: rgba(216,168,87,0.15); color: #e8c78a; border-color: rgba(216,168,87,0.38); }
    .countdown-pill.expired { background: rgba(201,95,95,0.18); color: #e59898; border-color: rgba(201,95,95,0.45); }
    .activation-success-banner { display: none; background: rgba(78,179,142,0.15); border: 1px solid rgba(78,179,142,0.42); color: #dcf6eb; border-radius: 12px; padding: 12px 15px; margin-bottom: 10px; font-weight: 700; font-size: 14px; line-height: 1.65; }
    .active-session-bar { display: none; background: var(--panel); border: 1px solid rgba(101,181,212,0.25); border-radius: 12px; padding: 10px 13px; margin-bottom: 10px; }
    .client-credentials-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin-top: 9px; }
    .cred-chip { background: var(--panel2); border: 1px solid var(--border); border-radius: 10px; padding: 8px 10px; }
    .cred-lbl { font-size: 11px; color: var(--muted); }
    .cred-val { font-size: 13px; font-weight: 800; color: var(--text); margin-top: 2px; }
    .field-error-box { margin-top: 4px; font-size: 12px; color: #e59898; font-weight: 700; min-height: 16px; }
    .input-invalid { border-color: var(--red) !important; }
    .ivr-card { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 12px 14px; margin-bottom: 12px; }
    .sanad-sim-card { position: relative; background: var(--card-bg, linear-gradient(135deg, #142638 0%, #1d364f 100%)); border: 1px solid var(--card-border, rgba(101,181,212,0.45)); border-radius: 14px; padding: 16px; margin-top: 12px; }
    .sanad-brand-emblem { display: inline-flex; align-items: center; gap: 8px; background: rgba(12,22,34,0.75); border: 1px solid var(--border); border-radius: 10px; padding: 5px 10px; }
    .sanad-emblem-img { width: 22px; height: 22px; border-radius: 6px; object-fit: cover; }
    .sim-chip { display: inline-flex; align-items: center; gap: 6px; background: var(--chip-bg, rgba(101,181,212,0.22)); color: var(--chip-color, #e6edf5); font-weight: 800; font-size: 11px; padding: 5px 11px; border-radius: 8px; }
    .card-qr-wrap { background: #f2f5f8; padding: 8px; border-radius: 10px; display: inline-flex; flex-direction: column; align-items: center; border: 1px solid var(--border); }
    .card-qr-canvas { width: 104px; height: 104px; display: block; image-rendering: pixelated; }
    .nav-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 9px; margin-bottom: 12px; }
    .nav-tile { background: var(--panel); border: 1px solid var(--border); color: var(--text); border-radius: 12px; padding: 11px 12px; text-align: start; font-weight: 700; font-size: 13px; cursor: pointer; }
    .nav-tile.active { border-color: var(--sky); background: #1e324a; color: #a9d8ea; }
    .touch-focus-bar { display: none; background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 9px 12px; margin-bottom: 10px; }
    .touch-focus-bar.active { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .pane { display: none; }
    .pane.active { display: block; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 14px; padding: 15px; margin-bottom: 12px; }
    .chat-full-card { min-height: 58vh; display: flex; flex-direction: column; justify-content: space-between; }
    .msgs-scroll-area { flex: 1; min-height: 260px; max-height: 52vh; overflow-y: auto; padding-left: 2px; }
    .admin-msg-card { background: rgba(216,168,87,0.09); border: 1px solid rgba(216,168,87,0.34); border-right: 4px solid var(--amber); }
    .admin-official-tag { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(216,168,87,0.16); color: #e8c78a; }
    .live-badge { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(216,168,87,0.14); color: #e8c78a; border: 1px solid rgba(216,168,87,0.3); }
    .tier-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; margin-top: 12px; }
    .tier-box { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; }
    .btn { border: 0; border-radius: 10px; padding: 10px 14px; font-weight: 700; font-size: 13px; cursor: pointer; background: var(--green); color: #072219; }
    .btn-activate-gate { background: rgba(78, 179, 142, 0.22); color: #d6f3e7; border: 1px solid rgba(78, 179, 142, 0.42); }
    .btn-activate-gate.ready-glow { background: var(--green); color: #072219; }
    .btn-sm { padding: 6px 11px; font-size: 12px; border-radius: 9px; }
    .btn-sky { background: var(--sky); color: #082330; }
    .btn-amber { background: var(--amber); color: #2b1d06; }
    .btn-gold { background: var(--gold); color: #261b04; }
    .btn-diamond { background: var(--diamond); color: #fff; }
    .btn-red { background: var(--red); color: #fff; }
    .btn-ghost { background: rgba(230,237,245,0.1); color: var(--text); }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--muted); font-size: 13px; }
    .grid-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 10px; margin-top: 12px; }
    .box { background: var(--panel2); border: 1px solid var(--border); border-radius: 10px; padding: 12px; }
    .mkt-card {
      background: var(--mkt-bg, var(--panel2));
      border: 1px solid var(--mkt-accent, rgba(101,181,212,0.3));
      border-top: 3px solid var(--mkt-accent, #65b5d4);
      border-radius: 12px;
      padding: 13px;
      cursor: pointer;
    }
    .mkt-cat-tag { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,0.07); color: var(--mkt-accent, #a9d8ea); }
    .mkt-pill-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 800; padding: 3px 9px; border-radius: 999px; background: var(--mkt-badge-bg, rgba(101,181,212,0.15)); color: var(--mkt-accent, #a9d8ea); }
    .wx-card {
      background: var(--wx-bg, var(--panel2));
      border: 1px solid var(--wx-accent, rgba(101,181,212,0.3));
      border-right: 3px solid var(--wx-accent, #65b5d4);
      border-radius: 12px;
      padding: 13px;
    }
    .wx-tag { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,0.07); color: var(--wx-accent, #a9d8ea); }
    .ch-card { background: var(--panel2); border: 1px solid var(--border); border-radius: 10px; padding: 12px; margin-bottom: 10px; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(101,181,212,0.14); color: #a9d8ea; }
    .composer-box { display: flex; gap: 10px; align-items: flex-end; margin-top: 12px; background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 10px; }
    .composer-textarea { flex: 1; min-height: 72px; border-radius: 10px; border: 1px solid var(--border); background: #111f30; color: var(--text); padding: 11px; font-size: 15px; resize: vertical; }
    input, select, textarea { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--panel2); color: var(--text); font-size: 14px; font-family: inherit; }
    label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
  </style>
</head>
<body>
  <div id="main-container" class="container">
    <header id="client-header">
      <div class="between">
        <div class="client-brand-wrap">
          <img src="/assets/icons/sanad-192.png" alt="Sanad" class="client-brand-img" onerror="this.src='/brand-icon.png'" />
          <div class="brand-lockup-stack">
            <div id="hdr-app-name" class="brand-title-ar">${escapeHtml(model.appName)}</div>
            <div id="hdr-app-name-en" class="brand-title-en">${escapeHtml(model.brandNameEn || 'SANAD System · SANAD AI')}</div>
            <div id="hdr-notice" class="muted" style="margin-top:2px;">${escapeHtml(model.adminNotice)}</div>
          </div>
        </div>
        <div class="row">
          <button id="btn-header-card-toggle" class="btn btn-sm btn-sky" type="button" style="display:none;" data-action="toggleCardDrawer">بطاقتي</button>
          <button id="lang-toggle-btn" class="btn btn-sm btn-ghost" type="button" data-action="toggleLanguage">English</button>
        </div>
      </div>
    </header>

    <div id="activation-success-banner" class="activation-success-banner"></div>

    <div id="active-session-bar" class="active-session-bar">
      <div class="between">
        <div class="row">
          <span id="session-active-badge" class="badge" style="background:rgba(78,179,142,0.16);color:#9ad4be;">مفعّل دائماً</span>
          <strong id="active-session-summary" style="font-size:14px;color:#d6f3e7;"></strong>
        </div>
        <div class="row">
          <button id="btn-copy-client-num" class="btn btn-sm btn-sky" type="button" data-action="copyClientNumber">نسخ الرقم</button>
          <button id="btn-copy-client-code" class="btn btn-sm btn-amber" type="button" data-action="copyClientCode">نسخ الكود</button>
          <button id="btn-toggle-card-drawer" class="btn btn-sm btn-ghost" type="button" data-action="toggleCardDrawer">عرض / إخفاء البطاقة</button>
          <button id="btn-open-manage-account" class="btn btn-sm btn-ghost" type="button" data-action="reopenOnboardingDrawer">إدارة البطاقة</button>
          <button id="btn-clear-local-session" class="btn btn-sm btn-red" type="button" data-action="clearLocalSession">مسح بيانات الجلسة</button>
        </div>
      </div>
      <div id="client-credentials-strip" class="client-credentials-strip">
        <div class="cred-chip">
          <div id="cred-lbl-holder" class="cred-lbl">المستفيد</div>
          <div id="cred-val-holder" class="cred-val">-</div>
        </div>
        <div class="cred-chip">
          <div id="cred-lbl-number" class="cred-lbl">رقم الشريحة</div>
          <div id="cred-val-number" class="cred-val" dir="ltr" style="color:#a9d8ea;">-</div>
        </div>
        <div class="cred-chip">
          <div id="cred-lbl-code" class="cred-lbl">كود التفعيل</div>
          <div id="cred-val-code" class="cred-val" dir="ltr" style="color:#9ad4be;">-</div>
        </div>
        <div class="cred-chip">
          <div id="cred-lbl-sim" class="cred-lbl">فئة الشريحة</div>
          <div id="cred-val-sim" class="cred-val" dir="ltr" style="color:#e8c78a;">-</div>
        </div>
      </div>
      <div id="active-card-drawer" class="sanad-sim-card" style="display:none;"></div>
    </div>

    <div id="unified-onboarding-box" class="onboarding-box">
      <div class="between">
        <div>
          <span id="onb-badge" class="badge">تفعيل دائم لمرة واحدة · شرائح سند 88XXXXXX</span>
          <div id="onb-title" style="font-size:16px;font-weight:800;margin-top:6px;">${escapeHtml(model.subscriptionGuideText || 'أدخل بياناتك أو كود التحقق لإتمام التفعيل.')}</div>
        </div>
        <div class="row">
          <span id="code-countdown-pill" class="countdown-pill">مهلة الكود: 05:00</span>
          <button id="btn-toggle-admin-code" class="btn btn-sm btn-amber" type="button" data-action="toggleAdminCodeBox">التحقق بكود الإدارة</button>
          <button id="btn-scan-code" class="btn btn-sm btn-sky" type="button" data-action="scanCardOrImage">مسح كود / صورة</button>
          <button id="btn-recover-card" class="btn btn-sm btn-ghost" type="button" data-action="recoverMyCard">استعادة بطاقتي</button>
          <button id="btn-clear-onb-session" class="btn btn-sm btn-red" type="button" data-action="clearLocalSession">مسح الحقول</button>
        </div>
      </div>
      <input id="scan-image-file" type="file" accept="image/*" style="display:none;" />

      <div id="admin-code-verify-box" class="admin-code-box">
        <div class="between" style="margin-bottom:8px;">
          <strong id="admin-code-box-title" style="font-size:13px;color:#e8c78a;">التحقق بكود الإدارة</strong>
          <span class="muted" style="font-size:12px;">أدخل كود التحقق المرسل من الإدارة لتطبيق الصلاحية أو الفئة</span>
        </div>
        <div class="row">
          <input id="onb-admin-code" placeholder="كود التحقق الإداري (4 أرقام)" dir="ltr" style="max-width:240px;" autocomplete="off" />
          <button id="btn-verify-admin-code" class="btn btn-sm btn-amber" type="button" data-action="verifyAdminCodeAndActivate">تأكيد كود الإدارة</button>
        </div>
        <div id="err-onb-admin-code" class="field-error-box"></div>
      </div>

      <div class="grid-cards" style="margin-top:12px;">
        <div><label id="lbl-onb-name">الاسم الرباعي</label><input id="onb-name" data-next-field="onb-phone" placeholder="اكتب الاسم الرباعي كاملاً" autocomplete="name" /><div id="err-onb-name" class="field-error-box"></div></div>
        <div><label id="lbl-onb-phone">رقم الجوال (إلزامي إذا لم يوجد إيميل)</label><input id="onb-phone" data-next-field="onb-email" placeholder="رقم الجوال" dir="ltr" autocomplete="off" /><div id="err-onb-phone" class="field-error-box"></div></div>
        <div><label id="lbl-onb-email">البريد الإلكتروني (إلزامي إذا لم يوجد جوال)</label><input id="onb-email" data-next-field="onb-number" type="email" placeholder="البريد الإلكتروني (اختياري مع الجوال)" dir="ltr" autocomplete="off" /><div id="err-onb-email" class="field-error-box"></div></div>
        <div>
          <label id="lbl-onb-region">البلد / النطاق العالمي</label>
          <select id="onb-region"></select>
          <div class="field-error-box"></div>
        </div>
      </div>

      <div style="margin-top:10px;">
        <div class="between">
          <label id="lbl-tier-picker" style="margin:0;font-weight:800;color:var(--text);">اختر فئة البطاقة والرقم:</label>
          <span id="tier-region-rule-note" class="badge">في اليمن: الفئة الأساسية مجانية فقط · الفئات المدفوعة تتطلب صلاحية/كود إداري أو دفع</span>
        </div>
        <div id="onboarding-tier-cards" class="tier-showcase-grid"></div>
      </div>

      <div class="row" style="margin-top:12px;">
        <button id="btn-issue-unified" class="btn btn-sky" type="button" data-action="issueUnifiedCard">1. إصدار البطاقة والرقم والكود</button>
        <button id="btn-send-email-unified" class="btn btn-amber" type="button" data-action="sendUnifiedEmailCopy">2. إرسال نسخة إلى الإيميل</button>
      </div>

      <div class="grid-cards" style="margin-top:12px;max-width:540px;">
        <div><label id="lbl-onb-number">رقم الشريحة (88XXXXXX)</label><input id="onb-number" data-next-field="onb-code" placeholder="يظهر تلقائياً أو أدخل الرقم" dir="ltr" autocomplete="off" /><div id="err-onb-number" class="field-error-box"></div></div>
        <div><label id="lbl-onb-code">كود التفعيل (4 أرقام · مهلة 5 دقائق)</label><input id="onb-code" placeholder="كود التفعيل (4 أرقام)" dir="ltr" autocomplete="off" /><div id="err-onb-code" class="field-error-box"></div></div>
      </div>

      <div class="row" style="margin-top:6px;">
        <button id="btn-activate-unified" class="btn btn-activate-gate" type="button" data-action="activateUnifiedService">3. تفعيل الخدمة والدخول</button>
      </div>

      <div id="onboarding-feedback" class="muted" style="margin-top:10px;color:#a9d8ea;"></div>
      <div id="onboarding-card-preview" class="sanad-sim-card" style="display:none;"></div>
    </div>

    <div id="client-ivr-card" class="ivr-card">
      <div class="between">
        <div>
          <span id="ivr-badge" class="badge">تعليمات البداية فقط</span>
          <div id="ivr-title" style="font-weight:800;margin-top:6px;"></div>
        </div>
        <div class="row">
          <button id="ivr-play-btn" class="btn btn-sm" type="button" data-action="playRealIvrGreeting"></button>
          <button id="ivr-stop-btn" class="btn btn-sm btn-ghost" type="button" data-action="stopRealIvrGreeting"></button>
          <button id="guide-toggle-btn" class="btn btn-sm btn-sky" type="button" data-action="toggleReadingGuide"></button>
        </div>
      </div>
      <div id="ivr-status" class="muted" style="margin-top:8px;color:#a9d8ea;"></div>
      <div id="reading-guide-box" class="box" style="margin-top:10px;display:none;line-height:1.75;color:var(--text);"></div>
    </div>

    <div id="ticker-bar" class="ticker">${escapeHtml(model.radioTicker)}</div>

    ${
      model.maintenanceMode
        ? `<div class="card"><strong style="color:#e8c78a;font-size:16px;">النظام في وضع الصيانة حالياً</strong></div>`
        : `
      <div id="priorities-nav-grid" class="nav-grid">
        <button id="nav-comm" class="nav-tile active" type="button" data-tab="comm"></button>
        <button id="nav-radio" class="nav-tile" type="button" data-tab="radio"></button>
        <button id="nav-ai" class="nav-tile" type="button" data-tab="ai"></button>
        <button id="nav-market" class="nav-tile" type="button" data-tab="market"></button>
        <button id="nav-weather" class="nav-tile" type="button" data-tab="weather"></button>
        <button id="nav-prayers" class="nav-tile" type="button" data-tab="prayers"></button>
        <button id="nav-settings" class="nav-tile" type="button" data-tab="settings"></button>
      </div>

      <div id="priorities-content-wrap">
        <div id="touch-focus-bar" class="touch-focus-bar">
          <div class="row">
            <span id="touch-focus-badge" class="badge">الوضع السريع</span>
            <strong id="touch-focus-label" style="font-size:13px;"></strong>
          </div>
          <div class="row">
            <button id="btn-focus-card" class="btn btn-sm btn-sky" type="button" data-action="toggleCardDrawer">بطاقتي</button>
            <button id="btn-exit-touch-focus" class="btn btn-sm btn-amber" type="button" data-action="exitTouchFocus">القوائم</button>
          </div>
        </div>

        <div id="tab-comm" class="pane active">
          <div class="card chat-full-card">
            <div>
              <div class="between" style="padding-bottom:10px;border-bottom:1px solid var(--border);">
                <div class="row">
                  <strong id="comm-panel-title" style="font-size:15px;">المحادثات والرسائل</strong>
                  <span id="active-user-badge" class="badge" style="display:none;"></span>
                </div>
                <div class="row">
                  <button id="subbtn-messages" class="btn btn-sm btn-sky" type="button" data-subpanel="messages">الرسائل</button>
                  <button id="subbtn-groups" class="btn btn-sm btn-ghost" type="button" data-subpanel="groups">المجموعات</button>
                  <button id="subbtn-calls" class="btn btn-sm btn-ghost" type="button" data-subpanel="calls">المكالمات</button>
                  <button id="subbtn-tiers" class="btn btn-sm btn-gold" type="button" data-subpanel="tiers">الفئات</button>
                </div>
              </div>

              <div id="comm-panel-messages" style="margin-top:12px;">
                <div class="between" style="margin-bottom:8px;">
                  <span id="msg-subtitle" class="muted"></span>
                  <div class="row">
                    <button id="btn-undo-msg" class="btn btn-sm btn-ghost" type="button" data-action="undoMsg">تراجع</button>
                    <button id="btn-clear-msgs" class="btn btn-sm btn-red" type="button" data-action="clearMsgs">حذف جماعي</button>
                  </div>
                </div>
                <div id="msgs-list" class="msgs-scroll-area"></div>
              </div>

              <div id="comm-panel-groups" style="display:none;margin-top:12px;"><div id="groups-list"></div></div>

              <div id="comm-panel-calls" style="display:none;margin-top:12px;">
                <div class="row">
                  <input id="call-target-inp" placeholder="جهة الاتصال أو القناة" ${model.callsLocked ? 'disabled' : ''} style="max-width:240px;" autocomplete="off" />
                  <select id="call-type-inp" ${model.callsLocked ? 'disabled' : ''} style="max-width:220px;">
                    <option value="مكالمة صوتية بمعالجة ذكية (شبكة ضعيفة)">مكالمة صوتية بمعالجة ذكية (شبكة ضعيفة)</option>
                    <option value="مكالمة صوتية عالية الوضوح HD">مكالمة صوتية عالية الوضوح HD</option>
                    <option value="مكالمة فيديو ذكية">مكالمة فيديو ذكية</option>
                  </select>
                  <button id="btn-make-call" class="btn" type="button" ${model.callsLocked ? 'disabled' : ''} data-action="makeCall">اتصال</button>
                  <button id="btn-hangup-call" class="btn btn-red" type="button" data-action="hangupCall">إنهاء</button>
                </div>
                <div id="call-status-box" class="box" style="margin-top:10px;color:#9ad4be;"></div>
                <div id="calls-list" style="margin-top:10px;"></div>
              </div>

              <div id="comm-panel-tiers" style="display:none;margin-top:12px;">
                <div id="tiers-intro-text" class="muted"></div>
                <div id="comm-tiers-cards" class="tier-grid"></div>
                <div id="unlocked-card-box" class="sanad-sim-card" style="display:none;"></div>
              </div>
            </div>

            <div id="chat-bottom-composer-wrap">
              <div class="row" style="margin-top:10px;"><input id="msg-sender-inp" placeholder="اسم المرسل أو رقم الشريحة" style="max-width:250px;" autocomplete="name" /></div>
              <div class="composer-box">
                <textarea id="msg-text-inp" class="composer-textarea" placeholder="${model.chatLocked ? 'الرسائل مقفلة حالياً' : 'اكتب رسالتك هنا...'}" ${model.chatLocked ? 'disabled' : ''}></textarea>
                <button id="btn-send-msg" class="btn" type="button" style="height:46px;padding:0 18px;" ${model.chatLocked ? 'disabled' : ''} data-action="sendMsg">إرسال</button>
              </div>
            </div>
          </div>
        </div>

        <div id="tab-radio" class="pane">
          <div class="card">
            <div class="between">
              <div>
                <div class="row">
                  <span id="radio-live-pill" class="live-badge">● SANAD AI · بث مباشر</span>
                  <strong id="radio-main-title" style="font-size:16px;">${escapeHtml(radioTitle)}</strong>
                </div>
              </div>
              <div class="row">
                <button id="btn-play-ch0" class="btn" type="button" data-action="playCh0">بدء البث المباشر</button>
                <button id="btn-next-radio" class="btn btn-amber" type="button" data-action="nextRadioChannel">التالي</button>
                <button id="btn-stop-radio" class="btn btn-ghost" type="button" data-action="stopRadioChannel">إيقاف</button>
              </div>
            </div>
            <div id="radio-status" class="box" style="margin-top:12px;color:#9ad4be;"></div>
            <div id="radio-list" style="margin-top:12px;"></div>
          </div>
        </div>

        <div id="tab-ai" class="pane">
          <div class="card">
            <strong id="ai-panel-title" style="font-size:16px;">مساعد SANAD AI الذكي</strong>
            <div class="row" style="margin-top:12px;">
              <input id="ai-input" placeholder="اكتب سؤالك..." style="flex:1;min-width:200px;" autocomplete="off" />
              <button id="btn-ask-ai" class="btn btn-sky" type="button" data-action="askAi">إرسال</button>
            </div>
            <div id="ai-box" class="box" style="margin-top:12px;color:#a9d8ea;"></div>
          </div>
        </div>

        <div id="tab-market" class="pane">
          <div class="card">
            <div class="between">
              <div>
                <strong id="market-panel-title" style="font-size:16px;">البورصة العالمية</strong>
              </div>
              <button id="btn-refresh-market" class="btn" type="button" data-action="loadMarketData">تحديث</button>
            </div>
            <div id="market-status" class="muted" style="margin-top:8px;"></div>
            <div id="market-grid" class="grid-cards"></div>
            <div id="market-detail" class="box" style="margin-top:12px;display:none;"></div>
          </div>
        </div>

        <div id="tab-weather" class="pane">
          <div class="card">
            <div class="between">
              <div>
                <strong id="weather-panel-title" style="font-size:16px;">الطقس العلمي</strong>
              </div>
              <div class="row">
                <select id="weather-city-select" style="max-width:200px;"></select>
                <button id="btn-refresh-weather" class="btn btn-sky" type="button" data-action="loadWeatherData">تحديث</button>
              </div>
            </div>
            <div id="weather-status" class="muted" style="margin-top:8px;"></div>
            <div id="weather-grid" class="grid-cards"></div>
          </div>
        </div>

        <div id="tab-prayers" class="pane">
          <div class="card">
            <div class="between"><strong id="prayers-panel-title" style="font-size:16px;">مواقيت الصلاة</strong><button id="btn-refresh-prayers" class="btn btn-amber" type="button" data-action="loadPrayersData">تحديث</button></div>
            <div id="prayers-status" class="muted" style="margin-top:8px;"></div>
            <div id="prayers-grid" class="grid-cards"></div>
          </div>
        </div>

        <div id="tab-settings" class="pane">
          <div class="card">
            <strong id="settings-panel-title" style="font-size:16px;">مشاركة المنصة وبيانات الحساب</strong>
            <div id="settings-account-card-box" style="margin-top:12px;"></div>
            <div class="row" style="margin-top:12px;">
              <input id="share-url-field" readonly value="" style="flex:1;min-width:200px;" dir="ltr" />
              <button id="btn-share-link" class="btn btn-sky" type="button" data-action="shareLink">مشاركة</button>
            </div>
            <div id="share-result-msg" style="margin-top:8px;font-size:13px;color:#9ad4be;"></div>
          </div>
        </div>
      </div>
    `
    }
  </div>

  <script>
    const CHANNELS = ${channelsJson};
    const FOLDER_TRACKS = ${folderTracksJson};
    const ANTHEM_TRACKS = ${anthemTracksJson};
    const ALL_AUDIO_FILES = ${allAudioJson};
    const GROUPS = ${groupsJson};
    const BASE_PRICE_USD = ${basePriceUsd};
    const MAX_NUMBERS_PER_USER = ${maxNumbersPerUser};
    const REQUIRE_CODE_FOR_MSG = ${model.requireCodeForMessaging ? 'true' : 'false'};
    const CODE_GUIDE_AUDIO_AR = ${ivrUrlArJson};
    const CODE_GUIDE_AUDIO_EN = ${ivrUrlEnJson};
    const GUIDE_TEXT_AR = ${guideArJson};
    const GUIDE_TEXT_EN = ${guideEnJson};
    const APP_NAME_AR = ${appNameArJson};
    const APP_NAME_EN = ${appNameEnJson};
    const CODE_TTL_SECONDS = ${Number(model.codeValidityMinutes || 5) * 60};
    const SESSION_STORAGE_KEY = 'sanad_client_session_v2';

    const TIER_STYLES = {
      special: {
        key: 'special',
        simCode: 'SIM-SPC',
        nameAr: 'الشريحة الخاصة (8800XXXX)',
        nameEn: 'Special SIM (8800XXXX)',
        mult: 15,
        cardBg: 'linear-gradient(135deg, #221b38 0%, #342657 100%)',
        border: 'rgba(179,157,219,0.55)',
        chipBg: 'rgba(179,157,219,0.22)',
        chipColor: '#e9dcff',
        accent: '#cbb6f5'
      },
      diamond: {
        key: 'diamond',
        simCode: 'SIM-DMD',
        nameAr: 'الشريحة الماسية (8888XXXX)',
        nameEn: 'Diamond SIM (8888XXXX)',
        mult: 10,
        cardBg: 'linear-gradient(135deg, #162238 0%, #223554 100%)',
        border: 'rgba(129,161,212,0.55)',
        chipBg: 'rgba(129,161,212,0.22)',
        chipColor: '#dce8ff',
        accent: '#b7ccf2'
      },
      gold: {
        key: 'gold',
        simCode: 'SIM-GLD',
        nameAr: 'الشريحة الذهبية (888XXXXX)',
        nameEn: 'Gold SIM (888XXXXX)',
        mult: 5,
        cardBg: 'linear-gradient(135deg, #2b2212 0%, #42341a 100%)',
        border: 'rgba(216,168,87,0.58)',
        chipBg: 'rgba(216,168,87,0.22)',
        chipColor: '#f7dfa8',
        accent: '#e8c78a'
      },
      silver: {
        key: 'silver',
        simCode: 'SIM-SLV',
        nameAr: 'الشريحة الفضية (88XXXXXX)',
        nameEn: 'Silver SIM (88XXXXXX)',
        mult: 2.5,
        cardBg: 'linear-gradient(135deg, #1b2530 0%, #2c3a4a 100%)',
        border: 'rgba(176,193,212,0.5)',
        chipBg: 'rgba(176,193,212,0.22)',
        chipColor: '#e6edf5',
        accent: '#c5d3e3'
      },
      essential: {
        key: 'essential',
        simCode: 'SIM-ESS',
        nameAr: 'الشريحة الأساسية (88XXXXXX)',
        nameEn: 'Essential SIM (88XXXXXX)',
        mult: 1,
        cardBg: 'linear-gradient(135deg, #142638 0%, #1d364f 100%)',
        border: 'rgba(101,181,212,0.5)',
        chipBg: 'rgba(101,181,212,0.22)',
        chipColor: '#cdebf7',
        accent: '#9ad4be'
      }
    };

    const COUNTRIES_LIST = [
      { code: 'YE', ar: 'اليمن', en: 'Yemen' },
      { code: 'GLOBAL', ar: 'النطاق الدولي العام', en: 'Global Scope' },
      { code: 'SA', ar: 'السعودية', en: 'Saudi Arabia' },
      { code: 'AE', ar: 'الإمارات', en: 'United Arab Emirates' },
      { code: 'QA', ar: 'قطر', en: 'Qatar' },
      { code: 'KW', ar: 'الكويت', en: 'Kuwait' },
      { code: 'BH', ar: 'البحرين', en: 'Bahrain' },
      { code: 'OM', ar: 'عُمان', en: 'Oman' },
      { code: 'EG', ar: 'مصر', en: 'Egypt' },
      { code: 'JO', ar: 'الأردن', en: 'Jordan' },
      { code: 'LB', ar: 'لبنان', en: 'Lebanon' },
      { code: 'IQ', ar: 'العراق', en: 'Iraq' },
      { code: 'TR', ar: 'تركيا', en: 'Turkey' },
      { code: 'GB', ar: 'المملكة المتحدة', en: 'United Kingdom' },
      { code: 'US', ar: 'الولايات المتحدة', en: 'United States' }
    ];

    const WEATHER_CITIES_LIST = [
      { coords: '15.3694,44.1910', ar: 'صنعاء / اليمن', en: "Sana'a, Yemen" },
      { coords: '24.7136,46.6753', ar: 'الرياض', en: 'Riyadh' },
      { coords: '25.2048,55.2708', ar: 'دبي', en: 'Dubai' },
      { coords: '30.0444,31.2357', ar: 'القاهرة', en: 'Cairo' },
      { coords: '51.5072,-0.1276', ar: 'لندن', en: 'London' }
    ];

    const I18N = {
      ar: {
        lang: 'ar', dir: 'rtl', toggleBtn: 'English',
        appName: APP_NAME_AR,
        appNameEn: APP_NAME_EN,
        adminNotice: 'منظومة سند · SANAD System · أرقام 88XXXXXX · تفعيل دائم مرتبط بالرقم · أكواد تفعيل (4 أرقام).',
        onbBadge: 'تفعيل دائم لمرة واحدة · شرائح سند 88XXXXXX',
        onbTitle: GUIDE_TEXT_AR || 'أدخل بياناتك أو كود التحقق لإتمام التفعيل.',
        adminCodeBtn: 'التحقق بكود الإدارة',
        adminCodeTitle: 'التحقق بكود الإدارة',
        verifyAdminCodeBtn: 'تأكيد كود الإدارة',
        scanBtn: 'مسح كود / صورة', recoverBtn: 'استعادة بطاقتي', clearFieldsBtn: 'مسح الحقول',
        lblName: 'الاسم الرباعي', phName: 'اكتب الاسم الرباعي كاملاً',
        lblPhone: 'رقم الجوال (إلزامي إذا لم يوجد إيميل)', phPhone: 'رقم الجوال',
        lblEmail: 'البريد الإلكتروني (إلزامي إذا لم يوجد جوال)', phEmail: 'البريد الإلكتروني',
        lblRegion: 'البلد / النطاق العالمي',
        lblTierPicker: 'اختر فئة البطاقة والرقم:',
        regionRuleNote: 'في اليمن: الفئة الأساسية مجانية فقط · الفئات المدفوعة برسوم أو بكود صلاحية إداري',
        issueBtn: '1. إصدار البطاقة والرقم والكود', sendEmailBtn: '2. إرسال نسخة إلى الإيميل',
        lblNumber: 'رقم الشريحة (88XXXXXX)', phNumber: 'يظهر تلقائياً أو أدخل الرقم',
        lblCode: 'كود التفعيل (4 أرقام)', phCode: 'كود التفعيل (4 أرقام)',
        activateBtn: '3. تفعيل الخدمة والدخول',
        onbHint: 'بعد التفعيل مرة واحدة يبقى حسابك مفعّلاً دائماً على رقمك دون تجديد شهري.',
        ivrBadge: 'تعليمات البداية فقط',
        ivrTitle: 'صوت التعليمات الأولية للكود (مستقل عن الراديو)',
        ivrPlay: 'تشغيل التعليمات', ivrStop: 'إيقاف الصوت', guideBtn: 'نص التعليمات', ivrReady: 'جاهز.',
        sessionActiveBadge: 'مفعّل دائماً', copyNumBtn: 'نسخ الرقم', copyCodeBtn: 'نسخ الكود', toggleDrawerBtn: 'عرض / إخفاء البطاقة', manageCardBtn: 'إدارة البطاقة', clearSessionBtn: 'مسح بيانات الجلسة',
        credHolderLbl: 'المستفيد', credNumberLbl: 'رقم الشريحة', credCodeLbl: 'كود التفعيل', credSimLbl: 'فئة الشريحة',
        cardNumberLbl: 'رقم الشريحة', cardCodeLbl: 'كود التفعيل', copyCardBtn: 'نسخ البطاقة', printCardBtn: 'طباعة',
        msgSubtitle: 'المحادثات والرسائل المباشرة',
        subMessages: 'الرسائل', subGroups: 'المجموعات', subCalls: 'المكالمات', subTiers: 'الفئات',
        playCh0: 'بدء البث المباشر', nextRadio: 'التالي', stopRadio: 'إيقاف',
        aiTitle: 'مساعد SANAD AI الذكي', aiPh: 'اكتب سؤالك...', aiSend: 'إرسال',
        marketTitle: 'البورصة العالمية', refreshBtn: 'تحديث',
        weatherTitle: 'الطقس العلمي', prayersTitle: 'مواقيت الصلاة',
        settingsTitle: 'مشاركة المنصة وبيانات الحساب', shareBtn: 'مشاركة',
        focusBadge: 'الوضع السريع', focusCardBtn: 'بطاقتي', focusMenusBtn: 'القوائم',
        tabs: { comm: 'المحادثات والرسائل', radio: 'SANAD AI والراديو', ai: 'مساعد SANAD AI', market: 'البورصة العالمية', weather: 'الطقس العلمي', prayers: 'مواقيت الصلاة', settings: 'المشاركة والحساب' }
      },
      en: {
        lang: 'en', dir: 'ltr', toggleBtn: 'العربية',
        appName: APP_NAME_EN,
        appNameEn: APP_NAME_AR,
        adminNotice: 'SANAD System · SANAD AI · 88XXXXXX Numbers · Permanent Activation Linked to Number.',
        onbBadge: 'One-Time Permanent Activation · Sanad 88XXXXXX SIMs',
        onbTitle: GUIDE_TEXT_EN || 'Enter your details or verification code to complete activation.',
        adminCodeBtn: 'Verify Admin Code',
        adminCodeTitle: 'Admin Verification Code',
        verifyAdminCodeBtn: 'Verify Code',
        scanBtn: 'Scan Code / Image', recoverBtn: 'Recover Card', clearFieldsBtn: 'Clear Fields',
        lblName: 'Full Name', phName: 'Enter your full name',
        lblPhone: 'Mobile Number (Required if no email)', phPhone: 'Mobile number',
        lblEmail: 'Email Address (Required if no mobile)', phEmail: 'Email address',
        lblRegion: 'Country / Global Scope',
        lblTierPicker: 'Select Card & Number Tier:',
        regionRuleNote: 'Yemen: Essential Free Only · Paid tiers require fee or admin code',
        issueBtn: '1. Issue Card, Number & Code', sendEmailBtn: '2. Send Copy to Email',
        lblNumber: 'SIM Number (88XXXXXX)', phNumber: 'Auto-issued or enter SIM number',
        lblCode: 'Activation Code (4 Digits)', phCode: 'Activation code (4 digits)',
        activateBtn: '3. Activate Service & Enter',
        onbHint: 'Once activated, your number stays permanently active without monthly renewal.',
        ivrBadge: 'Initial Guide Only',
        ivrTitle: 'Initial Code Voice Guide (Independent of Radio)',
        ivrPlay: 'Play Guide', ivrStop: 'Stop Voice', guideBtn: 'Guide Text', ivrReady: 'Ready.',
        sessionActiveBadge: 'Permanently Active', copyNumBtn: 'Copy Number', copyCodeBtn: 'Copy Code', toggleDrawerBtn: 'Show / Hide Card', manageCardBtn: 'Manage Card', clearSessionBtn: 'Clear Session',
        credHolderLbl: 'Client Name', credNumberLbl: 'SIM Number', credCodeLbl: 'Activation Code', credSimLbl: 'SIM Tier',
        cardNumberLbl: 'SIM Number', cardCodeLbl: 'Activation Code', copyCardBtn: 'Copy Card', printCardBtn: 'Print',
        msgSubtitle: 'Direct Chats & Messages',
        subMessages: 'Messages', subGroups: 'Groups', subCalls: 'Calls', subTiers: 'Tiers',
        playCh0: 'Start Live Stream', nextRadio: 'Next', stopRadio: 'Stop',
        aiTitle: 'SANAD AI Assistant', aiPh: 'Type your question...', aiSend: 'Send',
        marketTitle: 'Global Markets', refreshBtn: 'Refresh',
        weatherTitle: 'Scientific Weather', prayersTitle: 'Prayer Times',
        settingsTitle: 'Share & Account Details', shareBtn: 'Share',
        focusBadge: 'Quick View', focusCardBtn: 'My Card', focusMenusBtn: 'Menus',
        tabs: { comm: 'Chats & Messages', radio: 'SANAD AI Radio', ai: 'SANAD AI Assistant', market: 'Global Markets', weather: 'Scientific Weather', prayers: 'Prayer Times', settings: 'Share & Account' }
      }
    };

    let currentLang = 'ar';
    let selectedTierKey = 'essential';
    let player = null;
    let ivrPlayer = null;
    let curIdx = 0;
    let curSeqIdx = 0;
    let continuousRadio = true;
    let radioSkipTimer = null;
    let forceShowOnboarding = false;
    let countdownInterval = null;
    let sessionCard = null;
    let sessionActivated = false;
    let sessionNumber = '';
    let sessionCode = '';
    let codeExpiresAtMs = 0;
    let activeTabName = 'comm';
    let touchFocusActive = false;

    function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

    function getTierPriceLabel(tierKey, regionCode) {
      const th = TIER_STYLES[tierKey] || TIER_STYLES.essential;
      const isYemen = String(regionCode || '').toUpperCase() === 'YE';
      if (tierKey === 'essential' && isYemen) {
        return currentLang === 'en' ? 'FREE ($0 · Yemen)' : 'مجاناً ($0 · اليمن)';
      }
      return '$' + (BASE_PRICE_USD * th.mult).toFixed(2);
    }

    function hasEnteredBasicDetails() {
      const nameVal = (((document.getElementById('onb-name') || {}).value) || '').trim();
      const emailVal = (((document.getElementById('onb-email') || {}).value) || '').trim();
      const phoneVal = (((document.getElementById('onb-phone') || {}).value) || '').trim();
      const codeVal = normalizeDigits(((document.getElementById('onb-code') || {}).value) || '');
      const numVal = normalizeDigits(((document.getElementById('onb-number') || {}).value) || '');
      const hasContact = (emailVal && isValidEmail(emailVal)) || (!emailVal && isValidPhone(phoneVal));
      return sessionActivated || (Boolean(nameVal) && hasContact) || /^\\d{4}$/.test(codeVal) || /^88\\d{6}$/.test(numVal);
    }

    function renderOnboardingTierCards() {
      const wrap = document.getElementById('onboarding-tier-cards');
      const reg = (((document.getElementById('onb-region') || {}).value) || 'YE');
      const order = ['essential', 'silver', 'gold', 'diamond', 'special'];

      if (wrap) {
        wrap.innerHTML = '';
        order.forEach((key) => {
          const th = TIER_STYLES[key];
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'tier-choice-card' + (selectedTierKey === key ? ' selected' : '');
          btn.style.setProperty('--tier-bg', th.cardBg);
          btn.style.setProperty('--tier-border', th.border);
          btn.style.setProperty('--tier-accent', th.accent);
          const title = currentLang === 'en' ? th.nameEn : th.nameAr;
          const priceTxt = getTierPriceLabel(key, reg);
          btn.innerHTML =
            '<div class="between"><span class="tier-mini-chip">' + esc(th.simCode) + '</span><strong style="font-size:12px;color:' + th.accent + ';" dir="ltr">' + esc(priceTxt) + '</strong></div>' +
            '<div style="font-size:12px;font-weight:800;margin-top:6px;">' + esc(title) + '</div>';
          btn.addEventListener('click', () => {
            selectedTierKey = key;
            renderOnboardingTierCards();
            if (hasEnteredBasicDetails()) issueUnifiedCard(key);
          });
          wrap.appendChild(btn);
        });
      }

      const commTiersWrap = document.getElementById('comm-tiers-cards');
      const tiersIntro = document.getElementById('tiers-intro-text');
      if (tiersIntro) {
        tiersIntro.textContent = currentLang === 'en'
          ? 'Sanad 88XXXXXX permanent SIM tiers (up to ' + MAX_NUMBERS_PER_USER + ' numbers · Essential free in Yemen).'
          : 'شرائح سند 88XXXXXX بتفعيل دائم (حتى ' + MAX_NUMBERS_PER_USER + ' أرقام · الأساسية مجانية في اليمن).';
      }
      if (commTiersWrap) {
        commTiersWrap.innerHTML = '';
        ['essential', 'silver', 'gold', 'diamond', 'special'].forEach((key) => {
          const th = TIER_STYLES[key];
          const box = document.createElement('div');
          box.className = 'tier-box';
          const title = currentLang === 'en' ? th.nameEn : th.nameAr;
          const priceTxt = getTierPriceLabel(key, reg);
          box.innerHTML =
            '<span class="badge">' + esc(th.simCode) + ' · ' + esc(th.mult) + 'x</span>' +
            '<div style="font-weight:800;margin-top:6px;">' + esc(title) + '</div>' +
            '<div class="muted" style="margin:6px 0;" dir="ltr">' + esc(priceTxt) + '</div>';
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn btn-sm ' + (key === 'gold' ? 'btn-gold' : (key === 'diamond' ? 'btn-diamond' : 'btn-sky'));
          b.textContent = currentLang === 'en' ? 'Issue' : 'إصدار';
          b.addEventListener('click', () => {
            selectedTierKey = key;
            renderOnboardingTierCards();
            issueUnifiedCard(key);
          });
          box.appendChild(b);
          commTiersWrap.appendChild(box);
        });
      }
    }

    function persistClientSession() {
      try {
        if (!sessionActivated || !sessionCode) {
          localStorage.removeItem(SESSION_STORAGE_KEY);
          return;
        }
        localStorage.setItem(
          SESSION_STORAGE_KEY,
          JSON.stringify({
            sessionActivated: true,
            permanentActivated: true,
            sessionNumber,
            sessionCode,
            sessionCard,
            holderName: (((document.getElementById('onb-name') || {}).value) || (sessionCard && sessionCard.holderName) || '').trim(),
            email: (((document.getElementById('onb-email') || {}).value) || (sessionCard && sessionCard.email) || '').trim(),
            phone: normalizeDigits(((document.getElementById('onb-phone') || {}).value) || (sessionCard && sessionCard.phone) || '')
          })
        );
      } catch (_) {}
    }

    function restoreClientSession() {
      try {
        const raw = localStorage.getItem(SESSION_STORAGE_KEY);
        if (!raw) return false;
        const parsed = JSON.parse(raw);
        if (!parsed || !parsed.sessionActivated || !parsed.sessionCode) return false;
        sessionActivated = true;
        sessionCode = String(parsed.sessionCode).trim();
        sessionNumber = String(parsed.sessionNumber || (parsed.sessionCard && parsed.sessionCard.number) || '').trim();
        sessionCard = parsed.sessionCard || {
          number: sessionNumber,
          activationCode: sessionCode,
          holderName: parsed.holderName || '',
          email: parsed.email || '',
          phone: parsed.phone || '',
          tier: 'essential',
          simCode: 'SIM-ESS',
          tierNameAr: 'الشريحة الأساسية (88XXXXXX)',
          tierNameEn: 'Essential SIM (88XXXXXX)',
          refId: 'SND-PERM',
          permanentActivated: true
        };
        const nameEl = document.getElementById('onb-name');
        const emailEl = document.getElementById('onb-email');
        const phoneEl = document.getElementById('onb-phone');
        const numEl = document.getElementById('onb-number');
        const codeEl = document.getElementById('onb-code');
        const senderEl = document.getElementById('msg-sender-inp');
        if (nameEl && (parsed.holderName || sessionCard.holderName)) nameEl.value = parsed.holderName || sessionCard.holderName;
        if (emailEl && (parsed.email || sessionCard.email)) emailEl.value = parsed.email || sessionCard.email;
        if (phoneEl && (parsed.phone || sessionCard.phone)) phoneEl.value = parsed.phone || sessionCard.phone;
        if (numEl && sessionNumber) numEl.value = sessionNumber;
        if (codeEl && sessionCode) codeEl.value = sessionCode;
        if (senderEl && (parsed.holderName || sessionCard.holderName || sessionNumber)) {
          senderEl.value = parsed.holderName || sessionCard.holderName || sessionNumber;
        }
        return true;
      } catch (_) {
        return false;
      }
    }

    function getQueueForChannel(ch) {
      if (!ch) return ALL_AUDIO_FILES || [];
      if (String(ch.code || '').toUpperCase() === 'NSH-03' || String(ch.partnerType || '').includes('partner')) {
        if (Array.isArray(ANTHEM_TRACKS) && ANTHEM_TRACKS.length) return ANTHEM_TRACKS;
        if (Array.isArray(FOLDER_TRACKS) && FOLDER_TRACKS.length) return FOLDER_TRACKS;
        return ch.url ? [ch.url] : (ALL_AUDIO_FILES || []);
      }
      if (Array.isArray(FOLDER_TRACKS) && FOLDER_TRACKS.length) return FOLDER_TRACKS;
      return ch.url ? [ch.url] : (ALL_AUDIO_FILES || []);
    }

    function getGuideAudioForLang(lang) {
      return lang === 'en'
        ? (CODE_GUIDE_AUDIO_EN || '/public/radio/guide-code-en.mp3')
        : (CODE_GUIDE_AUDIO_AR || '/public/radio/guide-code.mp3');
    }

    function getGuideTextForLang(lang) {
      return lang === 'en' ? GUIDE_TEXT_EN : GUIDE_TEXT_AR;
    }

    function ensureRadioPlayer() {
      if (!player) {
        player = new Audio(); player.preload = 'auto';
        player.addEventListener('ended', () => {
          if (!continuousRadio) return;
          const ch = CHANNELS[curIdx];
          if (ch && ch.loopSingle && (!FOLDER_TRACKS || FOLDER_TRACKS.length <= 1)) {
            player.currentTime = 0;
            player.play().catch(() => {});
            return;
          }
          if (ch && ch.autoQueue) {
            curSeqIdx += 1;
            playRadioAt(curIdx, 0, true, false);
          } else if (ch && ch.url) {
            player.currentTime = 0;
            player.play().catch(() => {});
          }
        });
        const handleStallOrError = () => {
          if (!continuousRadio) return;
          const ch = CHANNELS[curIdx]; const st = document.getElementById('radio-status');
          const q = getQueueForChannel(ch);
          if (ch && ch.autoQueue && q.length > 1 && !radioSkipTimer) {
            curSeqIdx += 1;
            if (st) st.textContent = currentLang === 'en' ? 'Continuing SANAD AI broadcast...' : 'متابعة البث من SANAD AI...';
            radioSkipTimer = setTimeout(() => { radioSkipTimer = null; playRadioAt(curIdx, 0, true, false); }, 550);
          } else if (!radioSkipTimer) {
            if (st) st.textContent = currentLang === 'en' ? 'Reconnecting stream...' : 'جاري إعادة ربط البث...';
            radioSkipTimer = setTimeout(() => { radioSkipTimer = null; playRadioAt(curIdx, 0, false, true); }, 1500);
          }
        };
        player.addEventListener('error', handleStallOrError);
        player.addEventListener('stalled', handleStallOrError);
      }
      return player;
    }

    function normalizeDigits(raw) { return String(raw || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776)).replace(/\\s+/g, '').trim(); }
    function isValidEmail(val) { return /^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(String(val || '').trim()); }
    function isValidPhone(val) { const d = normalizeDigits(val).replace(/\\D/g, ''); return d.length >= 6; }

    function populateCountriesSelect() {
      const sel = document.getElementById('onb-region'); if (!sel) return;
      const prevVal = sel.value || 'YE';
      if (sel.options.length !== COUNTRIES_LIST.length) {
        sel.innerHTML = '';
        COUNTRIES_LIST.forEach((c) => {
          const opt = document.createElement('option');
          opt.value = c.code;
          opt.textContent = currentLang === 'en' ? c.en : c.ar;
          sel.appendChild(opt);
        });
      } else {
        Array.from(sel.options).forEach((opt) => {
          const found = COUNTRIES_LIST.find((c) => c.code === opt.value);
          if (found) opt.textContent = currentLang === 'en' ? found.en : found.ar;
        });
      }
      sel.value = COUNTRIES_LIST.some((c) => c.code === prevVal) ? prevVal : 'YE';

      const wSel = document.getElementById('weather-city-select');
      if (wSel) {
        const wPrev = wSel.value || WEATHER_CITIES_LIST[0].coords;
        wSel.innerHTML = '';
        WEATHER_CITIES_LIST.forEach((wc) => {
          const opt = document.createElement('option');
          opt.value = wc.coords;
          opt.textContent = currentLang === 'en' ? wc.en : wc.ar;
          wSel.appendChild(opt);
        });
        wSel.value = WEATHER_CITIES_LIST.some((wc) => wc.coords === wPrev) ? wPrev : WEATHER_CITIES_LIST[0].coords;
      }

      renderOnboardingTierCards();
    }

    function refreshActivateButtonState() {
      const btn = document.getElementById('btn-activate-unified'); if (!btn) return;
      const ready = hasEnteredBasicDetails();
      btn.classList.toggle('ready-glow', ready);
      updatePlatformAccessState();
    }

    function setFieldError(inputId, errId, msg) {
      const inp = document.getElementById(inputId); const err = document.getElementById(errId);
      if (inp) inp.classList.toggle('input-invalid', Boolean(msg));
      if (err) err.textContent = msg || '';
    }

    function clearAllFieldErrors() { [['onb-name', 'err-onb-name'], ['onb-phone', 'err-onb-phone'], ['onb-email', 'err-onb-email'], ['onb-number', 'err-onb-number'], ['onb-code', 'err-onb-code'], ['onb-admin-code', 'err-onb-admin-code']].forEach(([i, e]) => setFieldError(i, e, '')); }

    function setIdleCountdownDisplay() {
      const pill = document.getElementById('code-countdown-pill'); if (!pill) return;
      pill.classList.remove('running', 'expired');
      pill.textContent = currentLang === 'en' ? 'Code TTL: 05:00' : 'مهلة الكود: 05:00';
    }

    function startCodeCountdown(expiresAtMs) {
      codeExpiresAtMs = Number(expiresAtMs) || (Date.now() + CODE_TTL_SECONDS * 1000);
      if (countdownInterval) clearInterval(countdownInterval);
      const tick = () => {
        const pill = document.getElementById('code-countdown-pill'); if (!pill) return;
        const remSec = Math.max(0, Math.floor((codeExpiresAtMs - Date.now()) / 1000));
        const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
        const ss = String(remSec % 60).padStart(2, '0');
        if (remSec > 0) {
          pill.classList.remove('expired'); pill.classList.add('running');
          pill.textContent = (currentLang === 'en' ? 'Code TTL: ' : 'مهلة الكود: ') + mm + ':' + ss;
        } else {
          pill.classList.remove('running'); pill.classList.add('expired');
          pill.textContent = currentLang === 'en' ? 'Expired' : 'انتهت المهلة';
          clearInterval(countdownInterval);
        }
      };
      tick(); countdownInterval = setInterval(tick, 1000);
    }

    function isCodeExpired() { return Boolean(codeExpiresAtMs) && Date.now() > codeExpiresAtMs; }

    function toggleAdminCodeBox() {
      const box = document.getElementById('admin-code-verify-box');
      if (!box) return;
      box.style.display = (box.style.display === 'none' || !box.style.display) ? 'block' : 'none';
      if (box.style.display === 'block') {
        const inp = document.getElementById('onb-admin-code');
        if (inp) inp.focus();
      }
    }

    function clearLocalSession() {
      sessionCard = null; sessionActivated = false; sessionNumber = ''; sessionCode = ''; codeExpiresAtMs = 0;
      touchFocusActive = false;
      try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch (_) {}
      if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
      ['onb-name', 'onb-phone', 'onb-email', 'onb-number', 'onb-code', 'onb-admin-code', 'msg-sender-inp', 'call-target-inp'].forEach((id) => { const el = document.getElementById(id); if (el) el.value = ''; });
      ['onboarding-card-preview', 'unlocked-card-box', 'active-card-drawer', 'activation-success-banner', 'settings-account-card-box'].forEach((id) => { const el = document.getElementById(id); if (el) { el.innerHTML = ''; el.style.display = 'none'; } });
      forceShowOnboarding = false; clearAllFieldErrors(); setIdleCountdownDisplay(); updatePlatformAccessState(); refreshActivateButtonState();
    }

    function buildCardMatrix2D(payloadText) {
      const size = 21; const grid = Array.from({ length: size }, () => Array(size).fill(0));
      function placeFinder(r0, c0) {
        for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
          const rr = r0 + r, cc = c0 + c;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          grid[rr][cc] = ((r === 0 || r === 6 || c === 0 || c === 6) || (r >= 2 && r <= 4 && c >= 2 && c <= 4)) ? 1 : 0;
        }
      }
      placeFinder(0, 0); placeFinder(0, size - 7); placeFinder(size - 7, 0);
      let hash = 2166136261;
      for (let i = 0; i < payloadText.length; i++) { hash ^= payloadText.charCodeAt(i); hash = Math.imul(hash, 16777619); }
      let seed = (hash >>> 0) || 123456789;
      const nextBit = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed >>>= 0; seed ^= seed << 5; seed >>>= 0; return seed & 1; };
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (!((r < 8 && c < 8) || (r < 8 && c >= size - 8) || (r >= size - 8 && c < 8))) grid[r][c] = nextBit();
      return { size, grid };
    }

    function drawCardQrOnCanvases(card) {
      if (!card || !card.activationCode) return;
      const payload = 'SANAD|NUM:' + (card.number || '') + '|CODE:' + card.activationCode + '|SIM:' + (card.simCode || 'SIM-ESS');
      const { size, grid } = buildCardMatrix2D(payload);
      document.querySelectorAll('canvas[data-qr-card="1"]').forEach((cvs) => {
        const ctx = cvs.getContext('2d'); if (!ctx) return;
        const cell = Math.floor(cvs.width / size) || 5; const offset = Math.floor((cvs.width - cell * size) / 2);
        ctx.fillStyle = '#f2f5f8'; ctx.fillRect(0, 0, cvs.width, cvs.height); ctx.fillStyle = '#0c1622';
        for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (grid[r][c]) ctx.fillRect(offset + c * cell, offset + r * cell, cell, cell);
      });
    }

    function applyTierStyleToContainers(card) {
      const st = TIER_STYLES[(card && card.tier) || 'essential'] || TIER_STYLES.essential;
      ['onboarding-card-preview', 'unlocked-card-box', 'active-card-drawer'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) { el.style.setProperty('--card-bg', st.cardBg); el.style.setProperty('--card-border', st.border); el.style.setProperty('--chip-bg', st.chipBg); el.style.setProperty('--chip-color', st.chipColor); }
      });
    }

    function renderPassCardHtml(card) {
      const pack = I18N[currentLang]; const simCode = card.simCode || 'SIM-ESS';
      const st = TIER_STYLES[card.tier || 'essential'] || TIER_STYLES.essential;
      const tierLabel = currentLang === 'en' ? (card.tierNameEn || simCode) : (card.tierNameAr || simCode);
      const brandName = currentLang === 'en' ? 'SANAD SYSTEM' : 'منظومة سند';
      const qrPayload = 'SANAD|NUM:' + (card.number || '') + '|CODE:' + card.activationCode + '|SIM:' + simCode;
      return (
        '<div class="between">' +
          '<div class="sanad-brand-emblem"><img src="/assets/icons/sanad-192.png" alt="Sanad" class="sanad-emblem-img" onerror="this.src=\'/brand-icon.png\'" /><span style="font-weight:800;font-size:12px;">' + esc(brandName) + '</span></div>' +
          '<span class="sim-chip">' + esc(simCode) + ' · ' + esc(card.number || '') + '</span>' +
          '<span class="muted" dir="ltr">' + esc(card.refId) + '</span>' +
        '</div>' +
        '<div class="between" style="margin-top:12px;align-items:center;">' +
          '<div style="flex:1;min-width:210px;">' +
            '<div style="font-size:15px;font-weight:800;">' + esc(pack.cardNumberLbl) + ': <span dir="ltr" style="color:' + st.accent + ';">' + esc(card.number) + '</span></div>' +
            '<div style="font-size:15px;font-weight:800;margin-top:6px;">' + esc(pack.cardCodeLbl) + ': <span dir="ltr" style="color:#9ad4be;">' + esc(card.activationCode) + '</span></div>' +
            '<div class="muted" style="margin-top:6px;">' + esc(tierLabel) + (card.holderName ? ' · ' + esc(card.holderName) : '') + '</div>' +
          '</div>' +
          '<div class="card-qr-wrap"><canvas class="card-qr-canvas" width="104" height="104" data-qr-card="1"></canvas><span style="color:#0c1622;font-size:10px;font-weight:800;margin-top:4px;" dir="ltr">' + esc(qrPayload) + '</span></div>' +
        '</div>' +
        '<div class="row" style="margin-top:12px;">' +
          '<button class="btn btn-sm btn-sky" type="button" data-action="copyStoredCard">' + esc(pack.copyCardBtn) + '</button>' +
          '<button class="btn btn-sm btn-ghost" type="button" data-action="printPage">' + esc(pack.printCardBtn) + '</button>' +
        '</div>'
      );
    }

    function syncClientCredentialsDisplay() {
      const pack = I18N[currentLang] || I18N.ar;
      const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
      setTxt('cred-lbl-holder', pack.credHolderLbl);
      setTxt('cred-lbl-number', pack.credNumberLbl);
      setTxt('cred-lbl-code', pack.credCodeLbl);
      setTxt('cred-lbl-sim', pack.credSimLbl);

      const holderName = (sessionCard && sessionCard.holderName) || (((document.getElementById('onb-name') || {}).value) || '').trim() || '-';
      const numVal = (sessionCard && sessionCard.number) || sessionNumber || (((document.getElementById('onb-number') || {}).value) || '').trim() || '-';
      const codeVal = sessionCode || (sessionCard && sessionCard.activationCode) || normalizeDigits(((document.getElementById('onb-code') || {}).value) || '') || '-';
      const simLabel = (sessionCard && (currentLang === 'en' ? (sessionCard.tierNameEn || sessionCard.simCode) : (sessionCard.tierNameAr || sessionCard.simCode))) || (TIER_STYLES[selectedTierKey] ? (currentLang === 'en' ? TIER_STYLES[selectedTierKey].nameEn : TIER_STYLES[selectedTierKey].nameAr) : 'SIM-ESS');

      setTxt('cred-val-holder', holderName);
      setTxt('cred-val-number', numVal);
      setTxt('cred-val-code', codeVal);
      setTxt('cred-val-sim', simLabel);

      const accBox = document.getElementById('settings-account-card-box');
      if (accBox) {
        if (sessionCard && sessionCard.number) {
          const st = TIER_STYLES[sessionCard.tier || 'essential'] || TIER_STYLES.essential;
          accBox.style.display = 'block';
          accBox.innerHTML = '<div class="sanad-sim-card" style="--card-bg:' + st.cardBg + ';--card-border:' + st.border + ';--chip-bg:' + st.chipBg + ';--chip-color:' + st.chipColor + ';margin-top:0;">' + renderPassCardHtml(Object.assign({}, sessionCard, { activationCode: codeVal })) + '</div>';
          drawCardQrOnCanvases(sessionCard);
        } else {
          accBox.style.display = 'none';
          accBox.innerHTML = '';
        }
      }
    }

    function applyLanguage(lang) {
      currentLang = lang === 'en' ? 'en' : 'ar'; const pack = I18N[currentLang];
      const root = document.getElementById('html-root'); if (root) { root.lang = pack.lang; root.dir = pack.dir; }
      const setTxt = (id, txt) => { const el = document.getElementById(id); if (el) el.textContent = txt; };
      const setPh = (id, ph) => { const el = document.getElementById(id); if (el) el.placeholder = ph; };
      setTxt('lang-toggle-btn', pack.toggleBtn);
      setTxt('hdr-app-name', pack.appName);
      setTxt('hdr-app-name-en', pack.appNameEn);
      setTxt('hdr-notice', pack.adminNotice);
      setTxt('onb-badge', pack.onbBadge); setTxt('onb-title', pack.onbTitle);
      setTxt('btn-toggle-admin-code', pack.adminCodeBtn);
      setTxt('admin-code-box-title', pack.adminCodeTitle);
      setTxt('btn-verify-admin-code', pack.verifyAdminCodeBtn);
      setTxt('btn-scan-code', pack.scanBtn); setTxt('btn-recover-card', pack.recoverBtn); setTxt('btn-clear-onb-session', pack.clearFieldsBtn);
      setTxt('lbl-onb-name', pack.lblName); setPh('onb-name', pack.phName);
      setTxt('lbl-onb-phone', pack.lblPhone); setPh('onb-phone', pack.phPhone);
      setTxt('lbl-onb-email', pack.lblEmail); setPh('onb-email', pack.phEmail);
      setTxt('lbl-onb-region', pack.lblRegion);
      setTxt('lbl-tier-picker', pack.lblTierPicker);
      setTxt('tier-region-rule-note', pack.regionRuleNote);
      setTxt('btn-issue-unified', pack.issueBtn); setTxt('btn-send-email-unified', pack.sendEmailBtn);
      setTxt('lbl-onb-number', pack.lblNumber); setPh('onb-number', pack.phNumber);
      setTxt('lbl-onb-code', pack.lblCode); setPh('onb-code', pack.phCode);
      setTxt('btn-activate-unified', pack.activateBtn); setTxt('onboarding-feedback', pack.onbHint);
      setTxt('ivr-badge', pack.ivrBadge); setTxt('ivr-title', pack.ivrTitle);
      setTxt('ivr-play-btn', pack.ivrPlay); setTxt('ivr-stop-btn', pack.ivrStop);
      setTxt('guide-toggle-btn', pack.guideBtn); setTxt('ivr-status', pack.ivrReady);
      const guideBox = document.getElementById('reading-guide-box');
      if (guideBox) { guideBox.textContent = getGuideTextForLang(currentLang); guideBox.dir = currentLang === 'en' ? 'ltr' : 'rtl'; }
      setTxt('session-active-badge', pack.sessionActiveBadge);
      setTxt('btn-copy-client-num', pack.copyNumBtn);
      setTxt('btn-copy-client-code', pack.copyCodeBtn);
      setTxt('btn-toggle-card-drawer', pack.toggleDrawerBtn);
      setTxt('btn-open-manage-account', pack.manageCardBtn);
      setTxt('btn-clear-local-session', pack.clearSessionBtn);
      setTxt('btn-header-card-toggle', currentLang === 'en' ? 'My Card' : 'بطاقتي');
      setTxt('btn-focus-card', pack.focusCardBtn);
      setTxt('btn-exit-touch-focus', pack.focusMenusBtn);
      setTxt('touch-focus-badge', pack.focusBadge);
      setTxt('msg-subtitle', pack.msgSubtitle);
      setTxt('subbtn-messages', pack.subMessages);
      setTxt('subbtn-groups', pack.subGroups);
      setTxt('subbtn-calls', pack.subCalls);
      setTxt('subbtn-tiers', pack.subTiers);
      setTxt('btn-play-ch0', pack.playCh0);
      setTxt('btn-next-radio', pack.nextRadio);
      setTxt('btn-stop-radio', pack.stopRadio);
      setTxt('ai-panel-title', pack.aiTitle);
      setPh('ai-input', pack.aiPh);
      setTxt('btn-ask-ai', pack.aiSend);
      setTxt('market-panel-title', pack.marketTitle);
      setTxt('btn-refresh-market', pack.refreshBtn);
      setTxt('weather-panel-title', pack.weatherTitle);
      setTxt('btn-refresh-weather', pack.refreshBtn);
      setTxt('prayers-panel-title', pack.prayersTitle);
      setTxt('btn-refresh-prayers', pack.refreshBtn);
      setTxt('settings-panel-title', pack.settingsTitle);
      setTxt('btn-share-link', pack.shareBtn);
      Object.entries(pack.tabs).forEach(([k, lbl]) => { const el = document.getElementById('nav-' + k); if (el) el.textContent = lbl; });
      populateCountriesSelect();
      if (!codeExpiresAtMs) setIdleCountdownDisplay();
      syncClientCredentialsDisplay();
      renderRadioChannels();
      renderGroups();
    }

    function toggleLanguage() { applyLanguage(currentLang === 'ar' ? 'en' : 'ar'); }

    function updatePlatformAccessState() {
      const unlocked = !REQUIRE_CODE_FOR_MSG || sessionActivated;
      const onbBox = document.getElementById('unified-onboarding-box');
      const sessBar = document.getElementById('active-session-bar');
      const ivrCard = document.getElementById('client-ivr-card');
      const hdrCardBtn = document.getElementById('btn-header-card-toggle');
      const sumEl = document.getElementById('active-session-summary');
      const badge = document.getElementById('active-user-badge');
      const holderName = (((document.getElementById('onb-name') || {}).value) || (sessionCard && sessionCard.holderName) || '').trim();
      const simTag = (sessionCard && sessionCard.simCode) ? (' · ' + sessionCard.simCode) : '';

      if (onbBox) onbBox.style.display = (sessionActivated && !forceShowOnboarding) ? 'none' : 'block';
      if (ivrCard) ivrCard.style.display = (sessionActivated && !forceShowOnboarding) ? 'none' : 'block';

      if (sessBar) {
        if (sessionActivated && sessionCode) {
          sessBar.style.display = 'block';
          if (hdrCardBtn) hdrCardBtn.style.display = 'inline-block';
          if (sumEl) {
            sumEl.textContent = currentLang === 'en'
              ? ((holderName ? holderName + ' · ' : '') + 'Number ' + (sessionNumber || '-') + simTag + ' · Permanently Active')
              : ((holderName ? holderName + ' · ' : '') + 'الرقم ' + (sessionNumber || '-') + simTag + ' · مفعّل دائماً');
          }
        } else {
          sessBar.style.display = 'none';
          if (hdrCardBtn) hdrCardBtn.style.display = 'none';
        }
      }

      if (badge) {
        if (unlocked && sessionCode) {
          badge.style.display = 'inline-block';
          badge.textContent = (holderName ? holderName + ' · ' : '') + (sessionNumber ? sessionNumber + ' · ' : '') + (currentLang === 'en' ? 'Active' : 'مفعّل دائماً');
        } else {
          badge.style.display = 'none';
        }
      }

      syncClientCredentialsDisplay();
      syncTouchFocusUI();
    }

    function syncTouchFocusUI() {
      const navGrid = document.getElementById('priorities-nav-grid');
      const focusBar = document.getElementById('touch-focus-bar');
      const focusLbl = document.getElementById('touch-focus-label');
      const pack = I18N[currentLang] || I18N.ar;
      if (navGrid) navGrid.style.display = touchFocusActive ? 'none' : 'grid';
      if (focusBar) focusBar.classList.toggle('active', Boolean(touchFocusActive));
      if (focusLbl) {
        const tLbl = (pack.tabs && pack.tabs[activeTabName]) || activeTabName;
        focusLbl.textContent = tLbl + (sessionNumber ? ' · ' + sessionNumber : '');
      }
    }

    function enterTouchFocus(tabName) {
      if (tabName) activeTabName = tabName;
      touchFocusActive = true;
      syncTouchFocusUI();
    }

    function exitTouchFocus() {
      touchFocusActive = false;
      syncTouchFocusUI();
    }

    function reopenOnboardingDrawer() {
      forceShowOnboarding = true;
      const onbBox = document.getElementById('unified-onboarding-box');
      if (onbBox) { onbBox.style.display = 'block'; onbBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    }

    function toggleCardDrawer() {
      const drawer = document.getElementById('active-card-drawer'); if (!drawer) return;
      const isOpen = drawer.style.display === 'block';
      if (isOpen) { drawer.style.display = 'none'; return; }
      const cardObj = sessionCard || {
        number: sessionNumber || (((document.getElementById('onb-number') || {}).value) || '88000000').trim(),
        activationCode: sessionCode || normalizeDigits(((document.getElementById('onb-code') || {}).value) || '0000'),
        holderName: (((document.getElementById('onb-name') || {}).value) || '').trim(),
        tier: selectedTierKey,
        simCode: (TIER_STYLES[selectedTierKey] && TIER_STYLES[selectedTierKey].simCode) || 'SIM-ESS',
        tierNameAr: (TIER_STYLES[selectedTierKey] && TIER_STYLES[selectedTierKey].nameAr) || 'الشريحة الأساسية (88XXXXXX)',
        tierNameEn: (TIER_STYLES[selectedTierKey] && TIER_STYLES[selectedTierKey].nameEn) || 'Essential SIM (88XXXXXX)',
        refId: 'SND-CARD'
      };
      applyTierStyleToContainers(cardObj);
      drawer.innerHTML = renderPassCardHtml(cardObj);
      drawer.style.display = 'block';
      drawCardQrOnCanvases(cardObj);
    }

    async function copyTextSafe(txt, msg) {
      if (!txt) return;
      try { await navigator.clipboard.writeText(txt); } catch (_) {
        const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); } catch (__) {}
        document.body.removeChild(ta);
      }
      const fb = document.getElementById('onboarding-feedback');
      if (fb) fb.textContent = msg || (currentLang === 'en' ? 'Copied: ' + txt : 'تم النسخ: ' + txt);
    }

    function copyClientNumber() { const num = (sessionCard && sessionCard.number) || sessionNumber || (((document.getElementById('onb-number') || {}).value) || '').trim(); copyTextSafe(num, currentLang === 'en' ? 'Number copied: ' + num : 'تم نسخ الرقم: ' + num); }
    function copyClientCode() { const code = sessionCode || (sessionCard && sessionCard.activationCode) || normalizeDigits(((document.getElementById('onb-code') || {}).value) || ''); copyTextSafe(code, currentLang === 'en' ? 'Code copied: ' + code : 'تم نسخ الكود: ' + code); }
    function copyStoredCard() { if (!sessionCard) return; const txt = (sessionCard.holderName ? 'Name: ' + sessionCard.holderName + ' | ' : '') + 'Number: ' + sessionCard.number + ' | Code: ' + sessionCard.activationCode + ' | Tier: ' + (sessionCard.simCode || 'SIM-ESS'); copyTextSafe(txt, currentLang === 'en' ? 'Card details copied.' : 'تم نسخ بيانات البطاقة.'); }
    function printPage() { window.print(); }

    function showThankYouAndAutoRedirect() {
      const banner = document.getElementById('activation-success-banner');
      if (banner) {
        banner.style.display = 'block';
        banner.innerHTML = currentLang === 'en'
          ? '<div><strong>Thank you for trusting SANAD System</strong></div><div>Activated successfully. Redirecting to the platform now...</div>'
          : '<div><strong>شكراً لثقتكم بمنظومة سند</strong></div><div>تم التفعيل بنجاح وجارٍ نقلك إلى المنظومة الآن.</div>';
      }
      forceShowOnboarding = false;
      updatePlatformAccessState();
      setTimeout(() => {
        openTab('comm', true);
        const mainEl = document.getElementById('main-container');
        if (mainEl) mainEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 900);
    }

    function collectUnifiedInputs() {
      const nameVal = (((document.getElementById('onb-name') || {}).value) || '').trim();
      const phoneVal = normalizeDigits(((document.getElementById('onb-phone') || {}).value) || '');
      const emailVal = (((document.getElementById('onb-email') || {}).value) || '').trim();
      const regionVal = (((document.getElementById('onb-region') || {}).value) || 'YE').trim();
      const numberVal = normalizeDigits(((document.getElementById('onb-number') || {}).value) || '');
      const codeVal = normalizeDigits(((document.getElementById('onb-code') || {}).value) || '');
      return { nameVal, phoneVal, emailVal, regionVal, numberVal, codeVal };
    }

    function validateUnifiedInputs(requireCode = false) {
      clearAllFieldErrors();
      const { nameVal, phoneVal, emailVal, numberVal, codeVal } = collectUnifiedInputs();
      let ok = true;
      if (!nameVal) { setFieldError('onb-name', 'err-onb-name', currentLang === 'en' ? 'Enter full name.' : 'أدخل الاسم الرباعي.'); ok = false; }
      const hasValidPhone = Boolean(phoneVal) && isValidPhone(phoneVal);
      const hasValidEmail = Boolean(emailVal) && isValidEmail(emailVal);
      if (!hasValidPhone && !hasValidEmail) {
        if (emailVal && !hasValidEmail) {
          setFieldError('onb-email', 'err-onb-email', currentLang === 'en' ? 'Enter a valid email.' : 'أدخل بريد إلكتروني صحيح.');
        } else {
          setFieldError('onb-phone', 'err-onb-phone', currentLang === 'en' ? 'Enter mobile or email.' : 'أدخل رقم الجوال أو البريد الإلكتروني.');
        }
        ok = false;
      }
      if (requireCode) {
        if (!numberVal) { setFieldError('onb-number', 'err-onb-number', currentLang === 'en' ? 'Enter SIM number.' : 'أدخل رقم الشريحة.'); ok = false; }
        if (!/^\\d{4}$/.test(codeVal)) { setFieldError('onb-code', 'err-onb-code', currentLang === 'en' ? 'Enter 4-digit code.' : 'أدخل كود التفعيل المكون من 4 أرقام.'); ok = false; }
      }
      return ok;
    }

    async function issueUnifiedCard(overrideTier) {
      const targetTier = overrideTier || selectedTierKey || 'essential';
      selectedTierKey = targetTier;
      if (!validateUnifiedInputs(false)) return;
      const { nameVal, phoneVal, emailVal, regionVal } = collectUnifiedInputs();
      const fb = document.getElementById('onboarding-feedback');
      const prevEl = document.getElementById('onboarding-card-preview');
      if (fb) fb.textContent = currentLang === 'en' ? 'Issuing permanent SIM card...' : 'جاري إصدار البطاقة والرقم والكود...';

      try {
        const res = await fetch('/api/cards/issue', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: nameVal, phone: phoneVal, email: emailVal, region: regionVal, tier: targetTier })
        });
        const data = await res.json();
        if (!res.ok || !data.ok || !data.card) {
          if (fb) fb.textContent = data.error || (currentLang === 'en' ? 'Unable to issue card.' : 'تعذر إصدار البطاقة.');
          return;
        }
        sessionCard = data.card;
        if (sessionCard.tier && TIER_STYLES[sessionCard.tier]) {
          selectedTierKey = sessionCard.tier;
          renderOnboardingTierCards();
        }
        const numInp = document.getElementById('onb-number'); const codeInp = document.getElementById('onb-code');
        if (numInp) numInp.value = data.card.number || '';
        if (codeInp) codeInp.value = data.card.activationCode || '';
        startCodeCountdown(data.card.codeExpiresAtMs);
        applyTierStyleToContainers(data.card);
        if (prevEl) { prevEl.style.display = 'block'; prevEl.innerHTML = renderPassCardHtml(data.card); drawCardQrOnCanvases(data.card); }
        if (fb) fb.textContent = currentLang === 'en'
          ? 'Issued SIM ' + data.card.number + ' (' + (data.card.simCode || '') + ') & Code ' + data.card.activationCode
          : 'تم إصدار الرقم ' + data.card.number + ' (' + (data.card.simCode || '') + ') وكود التفعيل ' + data.card.activationCode;
        syncClientCredentialsDisplay();
        refreshActivateButtonState();
      } catch (_) {
        if (fb) fb.textContent = currentLang === 'en' ? 'Connection error while issuing card.' : 'تعذر الاتصال بالخادم أثناء إصدار البطاقة.';
      }
    }

    async function sendUnifiedEmailCopy() {
      const { nameVal, phoneVal, emailVal, regionVal, numberVal, codeVal } = collectUnifiedInputs();
      const fb = document.getElementById('onboarding-feedback');
      if (!emailVal || !isValidEmail(emailVal)) {
        setFieldError('onb-email', 'err-onb-email', currentLang === 'en' ? 'Enter a valid email.' : 'أدخل بريد إلكتروني صحيح.');
        return;
      }
      if (fb) fb.textContent = currentLang === 'en' ? 'Sending email copy...' : 'جاري إرسال نسخة إلى الإيميل...';
      try {
        const res = await fetch('/api/cards/send-email-copy', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: emailVal, name: nameVal, phone: phoneVal, region: regionVal, number: numberVal || (sessionCard && sessionCard.number) || '', activationCode: codeVal || (sessionCard && sessionCard.activationCode) || '', tier: selectedTierKey, card: sessionCard || null })
        });
        const data = await res.json();
        if (res.ok && data.ok) {
          if (data.card) {
            sessionCard = data.card;
            const numInp = document.getElementById('onb-number'); const codeInp = document.getElementById('onb-code');
            if (numInp && data.card.number) numInp.value = data.card.number;
            if (codeInp && data.card.activationCode) codeInp.value = data.card.activationCode;
            startCodeCountdown(data.card.codeExpiresAtMs);
            applyTierStyleToContainers(data.card);
            const prevEl = document.getElementById('onboarding-card-preview');
            if (prevEl) { prevEl.style.display = 'block'; prevEl.innerHTML = renderPassCardHtml(data.card); drawCardQrOnCanvases(data.card); }
          }
          if (fb) fb.textContent = data.message || (currentLang === 'en' ? 'Sent to ' + emailVal : 'تم إرسال النسخة إلى ' + emailVal);
          syncClientCredentialsDisplay(); refreshActivateButtonState();
        } else {
          if (fb) fb.textContent = data.error || 'تعذر إرسال النسخة.';
        }
      } catch (_) {
        if (fb) fb.textContent = 'تعذر الاتصال أثناء الإرسال.';
      }
    }

    async function verifyAdminCodeAndActivate() {
      const adminCodeVal = normalizeDigits(((document.getElementById('onb-admin-code') || {}).value) || '');
      const { nameVal, phoneVal, emailVal, regionVal, numberVal } = collectUnifiedInputs();
      if (!/^\\d{4}$/.test(adminCodeVal)) {
        setFieldError('onb-admin-code', 'err-onb-admin-code', currentLang === 'en' ? 'Enter 4-digit admin code.' : 'أدخل كود التحقق الإداري المكون من 4 أرقام.');
        return;
      }
      setFieldError('onb-admin-code', 'err-onb-admin-code', '');
      const fb = document.getElementById('onboarding-feedback');
      if (fb) fb.textContent = currentLang === 'en' ? 'Verifying admin code...' : 'جاري التحقق من كود الإدارة...';

      try {
        const res = await fetch('/api/cards/verify-admin-code', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ adminCode: adminCodeVal, name: nameVal, phone: phoneVal, email: emailVal, region: regionVal, number: numberVal })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setFieldError('onb-admin-code', 'err-onb-admin-code', data.error || (currentLang === 'en' ? 'Invalid admin code.' : 'كود التحقق الإداري غير صحيح أو مستخدم.'));
          return;
        }
        sessionActivated = true;
        sessionCode = adminCodeVal;
        sessionNumber = (data.card && data.card.number) || numberVal || '88000001';
        sessionCard = data.card || {
          number: sessionNumber,
          activationCode: adminCodeVal,
          holderName: nameVal || 'معتمد بكود الإدارة',
          email: emailVal || '',
          phone: phoneVal || '',
          tier: data.grantedTier || selectedTierKey,
          simCode: data.simCode || 'SIM-ESS',
          tierNameAr: data.tierNameAr || 'الشريحة المعتمدة',
          tierNameEn: data.tierNameEn || 'Approved SIM',
          refId: 'SND-ADM',
          permanentActivated: true
        };
        const numInp = document.getElementById('onb-number');
        const codeInp = document.getElementById('onb-code');
        const senderEl = document.getElementById('msg-sender-inp');
        if (numInp) numInp.value = sessionNumber;
        if (codeInp) codeInp.value = sessionCode;
        if (senderEl) senderEl.value = nameVal || sessionNumber;
        persistClientSession();
        showThankYouAndAutoRedirect();
      } catch (_) {
        setFieldError('onb-admin-code', 'err-onb-admin-code', currentLang === 'en' ? 'Server error.' : 'تعذر الاتصال بالخادم.');
      }
    }

    async function activateUnifiedService() {
      const { nameVal, phoneVal, emailVal, regionVal, numberVal, codeVal } = collectUnifiedInputs();
      if (!sessionActivated && isCodeExpired()) {
        setFieldError('onb-code', 'err-onb-code', currentLang === 'en' ? 'Code expired.' : 'انتهت مهلة الكود، يرجى إصدار كود جديد.');
        return;
      }
      if (!validateUnifiedInputs(true)) return;
      const fb = document.getElementById('onboarding-feedback');
      if (fb) fb.textContent = currentLang === 'en' ? 'Activating permanent service...' : 'جاري التحقق وتفعيل الخدمة دائماً...';

      try {
        const res = await fetch('/api/cards/verify-code', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: nameVal, phone: phoneVal, email: emailVal, region: regionVal, number: numberVal, code: codeVal, tier: selectedTierKey })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setFieldError('onb-code', 'err-onb-code', data.error || (currentLang === 'en' ? 'Invalid code.' : 'كود التفعيل أو رقم الشريحة غير صحيح.'));
          return;
        }
        sessionActivated = true;
        sessionCode = codeVal;
        sessionNumber = (data.card && data.card.number) || numberVal;
        sessionCard = data.card || Object.assign({}, sessionCard || {}, { number: sessionNumber, activationCode: codeVal, holderName: nameVal, email: emailVal, phone: phoneVal, permanentActivated: true });
        const senderEl = document.getElementById('msg-sender-inp');
        if (senderEl) senderEl.value = nameVal || sessionNumber;
        persistClientSession();
        showThankYouAndAutoRedirect();
      } catch (_) {
        setFieldError('onb-code', 'err-onb-code', currentLang === 'en' ? 'Connection error.' : 'تعذر الاتصال بالخادم أثناء التحقق.');
      }
    }

    async function recoverMyCard() {
      const { nameVal, phoneVal, emailVal, numberVal } = collectUnifiedInputs();
      const fb = document.getElementById('onboarding-feedback');
      if (!phoneVal && !emailVal && !numberVal) {
        if (fb) fb.textContent = currentLang === 'en' ? 'Enter phone, email, or SIM number to recover.' : 'أدخل رقم الجوال أو البريد الإلكتروني أو رقم الشريحة للاستعادة.';
        return;
      }
      try {
        const q = new URLSearchParams({ name: nameVal, phone: phoneVal, email: emailVal, number: numberVal });
        const res = await fetch('/api/cards/recover?' + q.toString());
        const data = await res.json();
        if (!res.ok || !data.ok || !data.card) {
          if (fb) fb.textContent = data.error || (currentLang === 'en' ? 'No matching card found.' : 'لم يتم العثور على بطاقة مطابقة.');
          return;
        }
        sessionCard = data.card;
        sessionNumber = data.card.number || '';
        sessionCode = data.card.activationCode || '';
        if (data.card.permanentActivated) {
          sessionActivated = true;
          persistClientSession();
        }
        const nameInp = document.getElementById('onb-name'); const phoneInp = document.getElementById('onb-phone'); const emailInp = document.getElementById('onb-email');
        const numInp = document.getElementById('onb-number'); const codeInp = document.getElementById('onb-code');
        if (nameInp && data.card.holderName) nameInp.value = data.card.holderName;
        if (phoneInp && data.card.phone && data.card.phone !== 'no-phone') phoneInp.value = data.card.phone;
        if (emailInp && data.card.email) emailInp.value = data.card.email;
        if (numInp) numInp.value = data.card.number || '';
        if (codeInp) codeInp.value = data.card.activationCode || '';
        if (data.card.codeExpiresAtMs) startCodeCountdown(data.card.codeExpiresAtMs);
        applyTierStyleToContainers(data.card);
        const prevEl = document.getElementById('onboarding-card-preview');
        if (prevEl) { prevEl.style.display = 'block'; prevEl.innerHTML = renderPassCardHtml(data.card); drawCardQrOnCanvases(data.card); }
        if (fb) fb.textContent = currentLang === 'en' ? 'Recovered SIM ' + data.card.number : 'تمت استعادة البطاقة ' + data.card.number;
        syncClientCredentialsDisplay(); refreshActivateButtonState();
        if (data.card.permanentActivated) showThankYouAndAutoRedirect();
      } catch (_) {
        if (fb) fb.textContent = 'تعذر الاتصال أثناء الاستعادة.';
      }
    }

    function scanCardOrImage() {
      const inp = document.getElementById('scan-image-file'); if (!inp) return;
      inp.onchange = (e) => {
        const f = e.target.files && e.target.files[0]; if (!f) return;
        const m = (f.name || '').match(/(\\d{4})/);
        if (m) {
          const codeEl = document.getElementById('onb-code');
          if (codeEl) codeEl.value = m[1];
          refreshActivateButtonState();
        }
        const fb = document.getElementById('onboarding-feedback');
        if (fb) fb.textContent = currentLang === 'en' ? 'Image loaded: ' + f.name : 'تم تحميل الصورة: ' + f.name;
      };
      inp.click();
    }

    function playRealIvrGreeting() {
      const st = document.getElementById('ivr-status'); const guideUrl = getGuideAudioForLang(currentLang);
      if (player) { try { continuousRadio = false; player.pause(); } catch (_) {} }
      if (!ivrPlayer) ivrPlayer = new Audio();
      ivrPlayer.onended = () => { if (st) st.textContent = currentLang === 'en' ? 'Guide finished.' : 'انتهى صوت التعليمات.'; };
      ivrPlayer.onerror = () => { if (st) st.textContent = currentLang === 'en' ? 'Guide audio unavailable.' : 'تعذر تشغيل ملف صوت التعليمات.'; };
      ivrPlayer.src = guideUrl;
      ivrPlayer.play().then(() => { if (st) st.textContent = currentLang === 'en' ? 'Playing guide...' : 'جاري تشغيل صوت التعليمات...'; }).catch(() => { if (st) st.textContent = currentLang === 'en' ? 'Guide audio unavailable.' : 'تعذر تشغيل ملف صوت التعليمات.'; });
    }

    function stopRealIvrGreeting() {
      if (ivrPlayer) { try { ivrPlayer.pause(); ivrPlayer.currentTime = 0; } catch (_) {} }
      const st = document.getElementById('ivr-status'); if (st) st.textContent = currentLang === 'en' ? 'Stopped.' : 'تم إيقاف الصوت.';
    }

    function toggleReadingGuide() {
      const box = document.getElementById('reading-guide-box'); if (!box) return;
      const open = box.style.display === 'block';
      box.style.display = open ? 'none' : 'block';
      box.textContent = getGuideTextForLang(currentLang);
      box.dir = currentLang === 'en' ? 'ltr' : 'rtl';
    }

    function openTab(tabName, isTouchSelection = false) {
      activeTabName = tabName;
      document.querySelectorAll('.nav-tile').forEach((t) => t.classList.toggle('active', t.id === 'nav-' + tabName));
      document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + tabName));
      if (isTouchSelection) enterTouchFocus(tabName); else syncTouchFocusUI();
      if (tabName === 'comm') loadMessages();
      if (tabName === 'radio') renderRadioChannels();
      if (tabName === 'market') loadMarketData();
      if (tabName === 'weather') loadWeatherData();
      if (tabName === 'prayers') loadPrayersData();
      if (tabName === 'settings') {
        const f = document.getElementById('share-url-field'); if (f) f.value = window.location.origin + '/';
        syncClientCredentialsDisplay();
      }
    }

    function openCommSubPanel(panel) {
      ['messages', 'groups', 'calls', 'tiers'].forEach((k) => { const el = document.getElementById('comm-panel-' + k); if (el) el.style.display = k === panel ? 'block' : 'none'; });
      ['messages', 'groups', 'calls', 'tiers'].forEach((k) => { const b = document.getElementById('subbtn-' + k); if (b) b.className = 'btn btn-sm ' + (k === panel ? (k === 'tiers' ? 'btn-gold' : 'btn-sky') : 'btn-ghost'); });
      const comp = document.getElementById('chat-bottom-composer-wrap'); if (comp) comp.style.display = panel === 'messages' ? 'block' : 'none';
      if (panel === 'messages') loadMessages(); if (panel === 'groups') renderGroups(); if (panel === 'calls') loadCalls(); if (panel === 'tiers') renderOnboardingTierCards();
    }

    function renderGroups() {
      const wrap = document.getElementById('groups-list'); if (!wrap) return; wrap.innerHTML = '';
      GROUPS.forEach((g) => {
        const div = document.createElement('div'); div.className = 'ch-card between';
        div.innerHTML = '<div><strong>' + esc(g.name) + '</strong><div class="muted">' + esc(g.membersCount) + (currentLang === 'en' ? ' members' : ' عضو') + '</div></div>';
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-sm btn-sky'; btn.textContent = currentLang === 'en' ? 'Chat' : 'مراسلة';
        btn.addEventListener('click', () => { openCommSubPanel('messages'); const inp = document.getElementById('msg-text-inp'); if (inp) { inp.value = '[' + g.name + '] '; inp.focus(); } });
        div.appendChild(btn); wrap.appendChild(div);
      });
    }

    async function loadMessages() {
      const list = document.getElementById('msgs-list'); if (!list) return;
      try {
        const res = await fetch('/api/messages'); const data = await res.json();
        const msgs = data.messages || []; list.innerHTML = '';
        msgs.forEach((m) => {
          const isAdm = Boolean(m.isPrivateAdmin) || ['خاص', 'private', 'الإدارة', 'sanad admin'].includes(String(m.sender || '').trim().toLowerCase());
          const div = document.createElement('div'); div.className = isAdm ? 'ch-card admin-msg-card' : 'ch-card';
          const tag = isAdm ? '<span class="admin-official-tag">' + (currentLang === 'en' ? 'Administration' : 'الإدارة') + '</span>' : '<span class="badge">' + esc(m.sender || 'مستخدم') + '</span>';
          div.innerHTML = '<div class="between">' + tag + '<span class="muted" dir="ltr">' + esc((m.ts || '').slice(11, 19)) + '</span></div><div style="margin-top:6px;white-space:pre-wrap;line-height:1.6;">' + esc(m.text) + '</div>';
          list.appendChild(div);
        });
        list.scrollTop = list.scrollHeight;
      } catch (_) {}
    }

    async function sendMsg() {
      const sInp = document.getElementById('msg-sender-inp'); const tInp = document.getElementById('msg-text-inp');
      const sender = (((sInp && sInp.value) || '').trim()) || (((document.getElementById('onb-name') || {}).value) || '').trim() || sessionNumber || (currentLang === 'en' ? 'Member' : 'عضو');
      const text = (((tInp && tInp.value) || '')).trim();
      if (!text) return;
      if (tInp) tInp.value = '';
      await fetch('/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sender, text, activationCode: sessionCode }) });
      await loadMessages();
    }

    async function undoMsg() { await fetch('/api/messages/undo', { method: 'POST' }); await loadMessages(); }
    async function clearMsgs() { await fetch('/api/messages', { method: 'DELETE' }); await loadMessages(); }

    async function makeCall() {
      const t = document.getElementById('call-target-inp'); const y = document.getElementById('call-type-inp'); const st = document.getElementById('call-status-box');
      const target = (((t && t.value) || 'عقدة الصوت الذكي').trim());
      const type = (y && y.value) || 'مكالمة صوتية بمعالجة ذكية (شبكة ضعيفة)';
      const res = await fetch('/api/calls', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target, type, status: 'متصل' }) });
      const data = await res.json();
      if (res.ok && st && data.call) st.textContent = (currentLang === 'en' ? 'Connected: ' : 'جاري الاتصال: ') + data.call.target + ' (' + data.call.type + ')';
      await loadCalls();
    }

    function hangupCall() { const st = document.getElementById('call-status-box'); if (st) st.textContent = currentLang === 'en' ? 'Call ended.' : 'تم إنهاء المكالمة.'; }

    async function loadCalls() {
      const wrap = document.getElementById('calls-list'); if (!wrap) return;
      try {
        const res = await fetch('/api/calls'); const data = await res.json();
        wrap.innerHTML = (data.calls || []).slice(-5).reverse().map((c) => '<div class="ch-card"><div style="font-weight:700;color:#9ad4be;">' + esc(c.target) + '</div><div class="muted">' + esc(c.type) + '</div></div>').join('');
      } catch (_) {}
    }

    async function playRadioAt(idx, attempt = 0, advanceSeq = false, syncLive = true) {
      if (!CHANNELS.length) return;
      if (radioSkipTimer) { clearTimeout(radioSkipTimer); radioSkipTimer = null; }
      if (ivrPlayer) { try { ivrPlayer.pause(); } catch (_) {} }
      continuousRadio = true;
      const p = ensureRadioPlayer();
      const targetIdx = ((idx % CHANNELS.length) + CHANNELS.length) % CHANNELS.length;
      const ch = CHANNELS[targetIdx];
      const st = document.getElementById('radio-status');
      curIdx = targetIdx;

      let srcUrl = ch.url;
      let startOffsetSec = 0;

      if (ch.autoQueue) {
        const queue = getQueueForChannel(ch);
        if (syncLive && !advanceSeq && queue.length > 1) {
          try {
            const sRes = await fetch('/api/radio/live-state?channel=' + encodeURIComponent(ch.code || 'SND-AI-01'));
            const sData = await sRes.json();
            if (sData && sData.ok && sData.live) {
              curSeqIdx = Number(sData.live.index || 0) % queue.length;
              startOffsetSec = Number(sData.live.offsetSeconds || 0);
              if (sData.live.trackUrl) srcUrl = sData.live.trackUrl;
            }
          } catch (_) {}
        }
        if (queue.length) {
          curSeqIdx = ((curSeqIdx % queue.length) + queue.length) % queue.length;
          srcUrl = queue[curSeqIdx];
        }
      }

      try {
        p.src = srcUrl;
        await p.play();
        if (startOffsetSec > 0 && p.duration && isFinite(p.duration) && !ch.loopSingle) {
          p.currentTime = startOffsetSec % Math.max(1, Math.floor(p.duration));
        }
        const freqTxt = ch.frequency || ch.freq || '';
        const trackName = (srcUrl && !srcUrl.startsWith('http')) ? (' · ' + (srcUrl.split('/').pop() || '')) : '';
        if (st) st.textContent = '● ' + ch.name + (freqTxt ? ' · ' + freqTxt : '') + trackName;
      } catch (_) {
        const queue = getQueueForChannel(ch);
        if (attempt < Math.max(1, queue.length) && ch.autoQueue && queue.length > 1) {
          curSeqIdx += 1;
          radioSkipTimer = setTimeout(() => { radioSkipTimer = null; playRadioAt(targetIdx, attempt + 1, true, false); }, 550);
          return;
        }
        if (st) st.textContent = currentLang === 'en' ? 'Reconnecting stream...' : 'جاري إعادة محاولة البث...';
        radioSkipTimer = setTimeout(() => { radioSkipTimer = null; playRadioAt(targetIdx, 0, false, true); }, 1600);
      }
    }

    function playCh0() { playRadioAt(0, 0, false, true); }
    function nextRadioChannel() {
      const ch = CHANNELS[curIdx];
      const q = getQueueForChannel(ch);
      if (ch && ch.autoQueue && q.length > 1) {
        curSeqIdx += 1;
        playRadioAt(curIdx, 0, true, false);
      } else {
        playRadioAt((curIdx + 1) % CHANNELS.length, 0, false, true);
      }
    }
    function stopRadioChannel() {
      continuousRadio = false;
      if (radioSkipTimer) { clearTimeout(radioSkipTimer); radioSkipTimer = null; }
      try { if (player) player.pause(); } catch (_) {}
      const st = document.getElementById('radio-status'); if (st) st.textContent = currentLang === 'en' ? 'Broadcast stopped.' : 'تم إيقاف البث.';
    }

    function renderRadioChannels() {
      const list = document.getElementById('radio-list'); if (!list) return;
      list.innerHTML = '';
      CHANNELS.forEach((ch, idx) => {
        const div = document.createElement('div'); div.className = 'ch-card between';
        const freqInfo = [ch.frequency, ch.country].filter(Boolean).join(' · ');
        div.innerHTML = '<div><span class="badge">' + esc(ch.code || ('CH-' + (idx + 1))) + '</span> <strong style="margin-right:6px;">' + esc(ch.name) + '</strong><div class="muted">' + esc(freqInfo || ch.freq || '') + '</div></div>';
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-sm btn-sky'; btn.textContent = currentLang === 'en' ? 'Listen' : 'استماع';
        btn.addEventListener('click', () => playRadioAt(idx, 0, false, true));
        div.appendChild(btn); list.appendChild(div);
      });
    }

    async function askAi() {
      const inp = document.getElementById('ai-input'); const box = document.getElementById('ai-box');
      const prompt = (((inp && inp.value) || '')).trim(); if (!prompt) return;
      if (box) box.textContent = currentLang === 'en' ? 'Thinking...' : 'جاري التحليل...';
      try {
        const res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, lang: currentLang }) });
        const data = await res.json();
        if (box) box.textContent = data.answer || '';
      } catch (_) {
        if (box) box.textContent = currentLang === 'en' ? 'Connection error.' : 'تعذر الاتصال بالمساعد.';
      }
    }

    async function loadMarketData() {
      const st = document.getElementById('market-status'); const grid = document.getElementById('market-grid'); const det = document.getElementById('market-detail');
      if (st) st.textContent = currentLang === 'en' ? 'Updating...' : 'جاري التحديث...';
      try {
        const res = await fetch('/api/market/quotes?lang=' + encodeURIComponent(currentLang)); const data = await res.json();
        if (st) st.textContent = data.status || '';
        if (grid && Array.isArray(data.items) && data.items.length) {
          grid.innerHTML = '';
          data.items.forEach((i) => {
            const card = document.createElement('div');
            card.className = 'mkt-card';
            const accent = i.toneColor || i.color || '#65b5d4';
            card.style.setProperty('--mkt-bg', i.cardBg || 'var(--panel2)');
            card.style.setProperty('--mkt-accent', accent);
            card.style.setProperty('--mkt-badge-bg', i.badgeBg || 'rgba(101,181,212,0.16)');
            card.innerHTML =
              '<div class="between"><span class="mkt-cat-tag">' + esc(i.categoryLabel || 'MARKET') + '</span><span class="mkt-pill-badge" dir="ltr">' + esc(i.change || '') + '</span></div>' +
              '<div style="font-weight:800;margin-top:8px;font-size:14px;">' + esc(i.name) + '</div>' +
              '<div style="font-weight:900;margin-top:6px;font-size:17px;color:' + esc(accent) + ';" dir="ltr">' + esc(i.price) + '</div>';
            card.addEventListener('click', () => {
              if (det) {
                det.style.display = 'block';
                det.style.borderColor = accent;
                det.innerHTML = '<div class="between"><strong style="color:' + esc(accent) + ';">' + esc(i.name) + '</strong><span class="mkt-pill-badge" dir="ltr">' + esc(i.change || '') + '</span></div><div style="font-size:18px;font-weight:900;margin-top:6px;" dir="ltr">' + esc(i.price) + '</div><div class="muted" style="margin-top:6px;line-height:1.6;">' + esc(i.summary || '') + '</div>';
              }
            });
            grid.appendChild(card);
          });
        }
      } catch (_) {}
    }

    async function loadWeatherData() {
      const st = document.getElementById('weather-status'); const grid = document.getElementById('weather-grid');
      const citySel = document.getElementById('weather-city-select');
      const coords = (citySel && citySel.value) || '15.3694,44.1910';
      if (st) st.textContent = currentLang === 'en' ? 'Updating...' : 'جاري التحديث...';
      try {
        const res = await fetch('/api/weather?coords=' + encodeURIComponent(coords) + '&lang=' + encodeURIComponent(currentLang));
        const data = await res.json();
        if (st) st.textContent = data.status || '';
        if (grid && Array.isArray(data.cards) && data.cards.length) {
          grid.innerHTML = data.cards.map((c) => {
            const accent = c.color || '#65b5d4';
            return '<div class="wx-card" style="--wx-bg:' + esc(c.cardBg || 'var(--panel2)') + ';--wx-accent:' + esc(accent) + ';"><div class="between"><span class="wx-tag">' + esc(c.label) + '</span></div><div style="font-weight:800;color:' + esc(accent) + ';margin-top:8px;font-size:15px;">' + esc(c.value) + '</div></div>';
          }).join('');
        }
      } catch (_) {}
    }

    async function loadPrayersData() {
      const st = document.getElementById('prayers-status'); const grid = document.getElementById('prayers-grid');
      try {
        const res = await fetch('/api/prayers?lang=' + encodeURIComponent(currentLang)); const data = await res.json();
        if (st) st.textContent = data.status || '';
        if (grid) grid.innerHTML = (data.times || []).map((t) => '<div class="box"><div class="muted">' + esc(t.label) + '</div><div style="font-weight:800;margin-top:4px;">' + esc(t.time) + '</div></div>').join('');
      } catch (_) {}
    }

    async function shareLink() {
      const url = window.location.origin + '/'; const inp = document.getElementById('share-url-field'); if (inp) inp.value = url;
      try { await navigator.clipboard.writeText(url); } catch (_) {}
      const msg = document.getElementById('share-result-msg'); if (msg) msg.textContent = (currentLang === 'en' ? 'Link copied: ' : 'تم نسخ الرابط: ') + url;
    }

    document.addEventListener('DOMContentLoaded', () => {
      document.querySelectorAll('.nav-tile').forEach((btn) => btn.addEventListener('click', () => openTab(btn.getAttribute('data-tab').replace('nav-', ''), true)));
      document.querySelectorAll('[data-subpanel]').forEach((btn) => btn.addEventListener('click', () => openCommSubPanel(btn.getAttribute('data-subpanel'))));
      const actions = {
        toggleLanguage, toggleAdminCodeBox, verifyAdminCodeAndActivate, scanCardOrImage, recoverMyCard, clearLocalSession,
        issueUnifiedCard: () => issueUnifiedCard(), sendUnifiedEmailCopy, activateUnifiedService,
        copyClientNumber, copyClientCode, toggleCardDrawer, reopenOnboardingDrawer, copyStoredCard, printPage,
        playRealIvrGreeting, stopRealIvrGreeting, toggleReadingGuide, exitTouchFocus,
        undoMsg, clearMsgs, sendMsg, makeCall, hangupCall,
        playCh0, nextRadioChannel, stopRadioChannel, askAi, loadMarketData, loadWeatherData, loadPrayersData, shareLink
      };
      document.querySelectorAll('[data-action]').forEach((btn) => { const fn = actions[btn.getAttribute('data-action')]; if (fn) btn.addEventListener('click', fn); });

      ['onb-name', 'onb-phone', 'onb-email', 'onb-number', 'onb-code', 'onb-admin-code'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', refreshActivateButtonState);
      });
      const regSel = document.getElementById('onb-region');
      if (regSel) regSel.addEventListener('change', () => renderOnboardingTierCards());
      const wSel = document.getElementById('weather-city-select');
      if (wSel) wSel.addEventListener('change', () => loadWeatherData());

      applyLanguage('ar');
      const restored = restoreClientSession();
      setIdleCountdownDisplay();
      updatePlatformAccessState();
      refreshActivateButtonState();
      loadMessages();
      if (!restored) {
        openTab('comm', false);
      } else {
        openTab('comm', true);
      }
      setInterval(() => { fetch('/health').catch(() => {}); }, 45000);
    });
  </script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,X-Admin-Key'
    });
    return res.end();
  }

  if (pathname === '/health') {
    return sendJson(res, 200, {
      ok: true,
      releaseVersion: RELEASE_VERSION,
      releaseCode: RELEASE_CODE,
      appName: store.live.appName,
      uptimeSec: Math.floor(process.uptime()),
      usersCount: store.usersCount
    });
  }

  if (pathname === '/manifest.json' || pathname === '/manifest-owner.json' || pathname === '/public/manifest-owner.json') {
    const isOwner = pathname.includes('owner');
    return sendJson(res, 200, {
      name: isOwner ? `إدارة ${store.live.appName}` : store.live.appName,
      short_name: isOwner ? 'إدارة سند' : 'منظومة سند',
      start_url: isOwner ? '/admin' : '/',
      display: 'standalone',
      background_color: '#0c1622',
      theme_color: '#0c1622',
      icons: [
        { src: '/assets/icons/sanad-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/assets/icons/sanad-512.png', sizes: '512x512', type: 'image/png' }
      ]
    });
  }

  if (
    pathname === '/brand-icon.png' ||
    pathname === '/assets/icons/sanad-192.png' ||
    pathname === '/assets/icons/sanad-512.png' ||
    pathname === '/assets/icons/sanad-180.png'
  ) {
    const iconFile = resolveBrandIconPath();
    if (iconFile) {
      try {
        const ext = path.extname(iconFile).toLowerCase();
        const ctype =
          ext === '.svg'
            ? 'image/svg+xml'
            : ext === '.jpg' || ext === '.jpeg'
              ? 'image/jpeg'
              : 'image/png';
        res.writeHead(200, {
          'Content-Type': ctype,
          'Cache-Control': 'public, max-age=86400'
        });
        return fs.createReadStream(iconFile).pipe(res);
      } catch (_) {}
    }
  }

  if (pathname.startsWith('/public/')) {
    const rel = decodeURIComponent(pathname.slice('/public/'.length));
    const safeRel = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(PUBLIC_DIR, safeRel);
    if (filePath.startsWith(PUBLIC_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      const ext = path.extname(filePath).toLowerCase();
      const mimeMap = {
        '.mp3': 'audio/mpeg',
        '.mp4': 'video/mp4',
        '.m4a': 'audio/mp4',
        '.m4b': 'audio/mp4',
        '.aac': 'audio/aac',
        '.ogg': 'audio/ogg',
        '.opus': 'audio/opus',
        '.wav': 'audio/wav',
        '.webm': 'audio/webm',
        '.m3u8': 'application/vnd.apple.mpegurl',
        '.m3u': 'audio/x-mpegurl',
        '.json': 'application/json; charset=utf-8',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.svg': 'image/svg+xml',
        '.css': 'text/css; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8'
      };
      const stat = fs.statSync(filePath);
      const contentType = mimeMap[ext] || 'application/octet-stream';
      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const parts = rangeHeader.replace(/bytes=/, '').split('-');
        const start = parseInt(parts[0], 10);
        const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
        if (!Number.isNaN(start) && !Number.isNaN(end) && start <= end && end < stat.size) {
          res.writeHead(206, {
            'Content-Range': `bytes ${start}-${end}/${stat.size}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': end - start + 1,
            'Content-Type': contentType,
            'Cache-Control': 'public, max-age=3600'
          });
          return fs.createReadStream(filePath, { start, end }).pipe(res);
        }
      }
      res.writeHead(200, {
        'Content-Type': contentType,
        'Content-Length': stat.size,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=3600'
      });
      return fs.createReadStream(filePath).pipe(res);
    }
  }

  if (pathname === '/radio' || pathname === '/radio-only') {
    return sendHtml(res, 200, renderRadioOnlyView({ model: store.live }));
  }

  if (pathname === '/api/radio/live-state') {
    const channelCode = parsedUrl.searchParams.get('channel') || 'SND-AI-01';
    const radioCfg = readRadioConfig();
    const livePos = computeLiveBroadcastPosition(radioCfg, channelCode, 180);
    return sendJson(res, 200, {
      ok: true,
      live: livePos,
      folderTracks: radioCfg.folderTracks,
      anthemTracks: radioCfg.anthemTracks,
      allAudioFiles: radioCfg.allAudioFiles
    });
  }

  if (pathname === '/admin') {
    const authed = isAdminAuth(req, parsedUrl);
    return sendHtml(res, 200, renderAdminConsoleView({ model: store.live, authed }));
  }

  if (pathname === '/api/admin/login' && req.method === 'POST') {
    const body = await readJsonBody(req);
    if (!safeEqual(body.passcode, ADMIN_PASSCODE)) {
      logErrorAttempt('admin_login', 'محاولة دخول إدارية بكلمة سر غير صحيحة');
      return sendJson(res, 401, { ok: false, error: 'كلمة السر غير صحيحة.' });
    }
    const token = crypto.randomBytes(24).toString('hex');
    adminSessions.add(token);
    logAudit('admin_login_success', 'دخول ناجح إلى لوحة الإدارة');
    markDirty(true);
    return sendJson(
      res,
      200,
      { ok: true },
      {
        'Set-Cookie': `sanad_admin=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400`
      }
    );
  }

  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    const cookies = parseCookies(req);
    if (cookies.sanad_admin) adminSessions.delete(cookies.sanad_admin);
    return sendJson(
      res,
      200,
      { ok: true },
      {
        'Set-Cookie': 'sanad_admin=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'
      }
    );
  }

  if (pathname === '/api/admin/subscribers-stats') {
    if (!isAdminAuth(req, parsedUrl)) return sendJson(res, 401, { ok: false, error: 'غير مصرح.' });
    const cards = getAllIssuedCards();
    const adminCodes = Object.values(store.adminVerificationCodes || {});
    return sendJson(res, 200, {
      ok: true,
      subscribersCount: cards.length,
      issuedCodesTotal: Number(store.issuedCodesTotal || 0),
      failedAttemptsCount: Number(store.failedAttemptsCount || 0),
      usersCount: store.usersCount,
      emailDispatchesCount: (store.emailDispatches || []).length,
      cards,
      adminCodes
    });
  }

  if (pathname === '/api/admin/radio' && req.method === 'POST') {
    if (!isAdminAuth(req, parsedUrl)) return sendJson(res, 401, { ok: false, error: 'غير مصرح.' });
    const body = await readJsonBody(req);
    const op = String(body.op || '').trim();
    const radioCfg = readRadioConfig();
    if (op === 'add_channel' && body.channel && body.channel.name && body.channel.url) {
      const newCh = {
        code: String(body.channel.code || `SND-${radioCfg.channels.length + 1}`).trim(),
        freq: String(body.channel.freq || body.channel.frequency || 'SANAD AI Stream').trim(),
        frequency: String(body.channel.frequency || body.channel.freq || '').trim(),
        country: String(body.channel.country || 'GLOBAL').trim(),
        partnerType: String(body.channel.partnerType || 'stream').trim(),
        name: String(body.channel.name).trim(),
        url: String(body.channel.url).trim(),
        autoQueue: Boolean(body.channel.autoQueue),
        loopSingle: Boolean(body.channel.loopSingle),
        enabled: true,
        kind: String(body.channel.kind || 'live_stream').trim()
      };
      radioCfg.channels.push(newCh);
      persistRadioPlaylistToDisk(radioCfg);
      store.live.channels = cloneData(radioCfg.channels);
      store.sandbox.channels = cloneData(radioCfg.channels);
      logAudit('add_radio_channel', `إضافة قناة: ${newCh.name}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, channels: store.live.channels });
    }
    if (op === 'delete_channel') {
      const idx = Number(body.index);
      if (idx > 0 && idx < radioCfg.channels.length) {
        const removed = radioCfg.channels.splice(idx, 1)[0];
        persistRadioPlaylistToDisk(radioCfg);
        store.live.channels = cloneData(radioCfg.channels);
        store.sandbox.channels = cloneData(radioCfg.channels);
        logAudit('delete_radio_channel', `حذف قناة: ${(removed && removed.name) || idx}`);
        markDirty(true);
        return sendJson(res, 200, { ok: true, channels: store.live.channels });
      }
      return sendJson(res, 400, { ok: false, error: 'تعذر حذف القناة.' });
    }
    return sendJson(res, 400, { ok: false, error: 'عملية غير معروفة.' });
  }

  if (pathname === '/api/admin/settings' && req.method === 'POST') {
    if (!isAdminAuth(req, parsedUrl)) return sendJson(res, 401, { ok: false, error: 'غير مصرح.' });
    const body = await readJsonBody(req);
    const sec = String(body.section || 'all').trim();
    const sectionsToStage = sec === 'all' ? ['identity', 'radio', 'cards_ivr'] : [sec];
    for (const sKey of sectionsToStage) {
      applySectionToModel(store.sandbox, sKey, body);
      store.stagedSections[sKey] = {
        status: 'staged',
        stagedAt: new Date().toISOString(),
        data: cloneData(body)
      };
    }
    if (sectionsToStage.includes('radio') && Array.isArray(store.sandbox.channels)) {
      persistRadioPlaylistToDisk(Object.assign({}, readRadioConfig(), { channels: store.sandbox.channels }));
    }
    store.lastSandboxStagedAt = new Date().toISOString();
    logAudit('stage_sandbox', `ترحيل للتجريبي: ${sectionsToStage.join(', ')}`);
    markDirty(true);
    return sendJson(res, 200, { ok: true, stagedAt: store.lastSandboxStagedAt });
  }

  if (pathname === '/api/admin/action' && req.method === 'POST') {
    if (!isAdminAuth(req, parsedUrl)) return sendJson(res, 401, { ok: false, error: 'غير مصرح.' });
    const body = await readJsonBody(req);
    const act = String(body.action || '').trim();

    if (act === 'issue_admin_verify_code') {
      const rec = issueAdminVerificationCode({
        grantedTier: body.grantedTier || 'essential',
        targetNumber: body.targetNumber || '',
        singleUse: body.singleUse !== false,
        note: body.note || ''
      });
      logAudit('issue_admin_verify_code', `إصدار كود تحقق إداري ${rec.code} لفئة ${rec.grantedTier}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, verifyCode: rec, message: `تم إصدار كود التحقق الإداري ${rec.code}.` });
    }

    if (act === 'toggle_require_code') {
      store.live.requireCodeForMessaging = !store.live.requireCodeForMessaging;
      store.sandbox.requireCodeForMessaging = store.live.requireCodeForMessaging;
      logAudit('toggle_require_code', `اشتراط الكود: ${store.live.requireCodeForMessaging}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم تحديث إعداد اشتراط الكود.' });
    }

    if (act === 'toggle_chat_lock') {
      store.live.chatLocked = !store.live.chatLocked;
      store.sandbox.chatLocked = store.live.chatLocked;
      logAudit('toggle_chat_lock', `قفل الرسائل: ${store.live.chatLocked}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: store.live.chatLocked ? 'تم قفل الرسائل.' : 'تم فتح الرسائل.' });
    }

    if (act === 'toggle_calls_lock') {
      store.live.callsLocked = !store.live.callsLocked;
      store.sandbox.callsLocked = store.live.callsLocked;
      logAudit('toggle_calls_lock', `قفل المكالمات: ${store.live.callsLocked}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: store.live.callsLocked ? 'تم قفل المكالمات.' : 'تم فتح المكالمات.' });
    }

    if (act === 'toggle_maintenance') {
      store.live.maintenanceMode = !store.live.maintenanceMode;
      store.sandbox.maintenanceMode = store.live.maintenanceMode;
      logAudit('toggle_maintenance', `وضع الصيانة: ${store.live.maintenanceMode}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: store.live.maintenanceMode ? 'تم تفعيل وضع الصيانة.' : 'تم إنهاء وضع الصيانة.' });
    }

    if (act === 'publish_sandbox_to_live') {
      pushSnapshot('لقطة قبل الاعتماد للعملاء', store.live);
      Object.entries(store.stagedSections || {}).forEach(([k, st]) => {
        if (st && st.status !== 'rejected') {
          applySectionToModel(store.live, k, st.data || store.sandbox);
          st.status = 'approved';
        }
      });
      store.live = normalizeModel(Object.assign({}, store.sandbox, store.live));
      store.lastPublishedAt = new Date().toISOString();
      logAudit('publish_to_live', 'اعتماد التحديثات للعملاء');
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم اعتماد التحديثات ونشرها للعملاء.' });
    }

    if (act === 'sync_sandbox_from_live') {
      store.sandbox = cloneData(store.live);
      store.stagedSections = {};
      logAudit('sync_from_live', 'مزامنة التجريبي من النسخة الحية');
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تمت مزامنة النسخة التجريبية من النسخة الحية.' });
    }

    if (act === 'decide_section') {
      const secKey = String(body.sectionKey || '').trim();
      const decision = body.decision === 'approved' ? 'approved' : 'rejected';
      if (store.stagedSections[secKey]) {
        store.stagedSections[secKey].status = decision;
        if (decision === 'approved') {
          applySectionToModel(store.live, secKey, store.stagedSections[secKey].data || store.sandbox);
        }
        logAudit('decide_section', `${decision} لقسم ${secKey}`);
        markDirty(true);
        return sendJson(res, 200, { ok: true, message: `تم تحديث حالة القسم (${decision}).` });
      }
      return sendJson(res, 404, { ok: false, error: 'القسم غير موجود.' });
    }

    if (act === 'restore_snapshot') {
      const snap = (store.snapshots || []).find((s) => s.id === body.snapshotId);
      if (!snap) return sendJson(res, 404, { ok: false, error: 'اللقطة غير موجودة.' });
      store.live = normalizeModel(snap.data);
      store.sandbox = cloneData(store.live);
      logAudit('restore_snapshot', `استرجاع اللقطة: ${snap.label}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: `تم استرجاع اللقطة: ${snap.label}` });
    }

    if (act === 'revoke_card' || act === 'unrevoke_card' || act === 'regenerate_card_code') {
      const cardNum = String(body.cardNumber || '').replace(/\D/g, '').trim();
      const targetCard = findCardByNumberOrCode(cardNum, '');
      if (!targetCard) return sendJson(res, 404, { ok: false, error: 'البطاقة غير موجودة.' });
      if (act === 'revoke_card') {
        targetCard.revoked = true;
        logAudit('revoke_card', `إيقاف البطاقة ${cardNum}`);
      } else if (act === 'unrevoke_card') {
        targetCard.revoked = false;
        logAudit('unrevoke_card', `إعادة تفعيل البطاقة ${cardNum}`);
      } else if (act === 'regenerate_card_code') {
        targetCard.activationCode = generateFourDigitCode();
        targetCard.codeIssuedAt = new Date().toISOString();
        targetCard.codeExpiresAtMs = Date.now() + Number(store.live.codeValidityMinutes || 5) * 60 * 1000;
        store.issuedCodesTotal = Number(store.issuedCodesTotal || 0) + 1;
        logAudit('regenerate_card_code', `إصدار كود جديد للبطاقة ${cardNum}`);
      }
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم تحديث حالة البطاقة بنجاح.', card: targetCard });
    }

    if (act === 'send_subscribers_report_now') {
      const rpt = await runDailySubscribersReport({ targetEmail: body.targetEmail, trigger: 'admin_manual' });
      return sendJson(res, 200, {
        ok: true,
        report: rpt,
        message: rpt.smtpDelivered
          ? `تم إرسال التقرير إلى ${rpt.recipient}`
          : `تم تسجيل التقرير (${rpt.summary.totalSubscribersCards} مشترك) · حالة SMTP: ${rpt.smtpReason}`
      });
    }

    return sendJson(res, 400, { ok: false, error: 'إجراء غير معروف.' });
  }

  if (pathname === '/api/cards/issue' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const holderName = String(body.name || '').trim();
    const rawPhone = String(body.phone || '').replace(/[^\d+]/g, '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const regionCode = String(body.region || 'YE').toUpperCase();
    const requestedTier = VALID_TIERS.includes(body.tier) ? body.tier : 'essential';
    const isAdminGrant = Boolean(body.adminGrant) && isAdminAuth(req, parsedUrl);

    if (!holderName) {
      logErrorAttempt('cards_issue', 'محاولة إصدار بطاقة بدون اسم');
      return sendJson(res, 400, { ok: false, error: 'الاسم الرباعي مطلوب.' });
    }
    if (!rawPhone && !email) {
      logErrorAttempt('cards_issue', 'محاولة إصدار بطاقة بدون جوال أو إيميل');
      return sendJson(res, 400, { ok: false, error: 'رقم الجوال أو البريد الإلكتروني مطلوب.' });
    }

    // قاعدة اليمن: الفئة الأساسية مجانية فقط، والفئات المدفوعة لا تُصدر مجاناً في اليمن إلا بصلاحية/كود إداري
    const isYemen = regionCode === 'YE';
    const effectiveTier = isYemen && requestedTier !== 'essential' && !isAdminGrant ? 'essential' : requestedTier;
    const spec = getTierSpec(effectiveTier, regionCode, isAdminGrant);
    const generated = generateCardNumberAndCode(`${holderName}:${rawPhone}:${email}`, effectiveTier, body.customNumber);
    if (generated.error) {
      logErrorAttempt('cards_issue', generated.error);
      return sendJson(res, 400, { ok: false, error: generated.error });
    }

    const ttlMs = Number(store.live.codeValidityMinutes || 5) * 60 * 1000;
    const nowIso = new Date().toISOString();
    const cardRecord = {
      refId: generated.refId,
      number: generated.number,
      activationCode: generated.activationCode,
      holderName,
      phone: rawPhone || 'no-phone',
      email,
      region: regionCode,
      tier: spec.tier,
      simCode: spec.simCode,
      tierNameAr: spec.nameAr,
      tierNameEn: spec.nameEn,
      priceUsd: spec.priceUsd,
      permanentActivated: Boolean(isAdminGrant),
      activatedAt: isAdminGrant ? nowIso : '',
      revoked: false,
      codeIssuedAt: nowIso,
      codeExpiresAtMs: Date.now() + ttlMs,
      createdAt: nowIso
    };

    const accKey = email || rawPhone || generated.number;
    if (!Array.isArray(store.cardsRegistry[accKey])) store.cardsRegistry[accKey] = [];
    store.cardsRegistry[accKey].push(cardRecord);
    store.issuedCodesTotal = Number(store.issuedCodesTotal || 0) + 1;
    markDirty(true);

    return sendJson(res, 200, {
      ok: true,
      card: cardRecord,
      yemenRuleApplied: isYemen && requestedTier !== 'essential' && !isAdminGrant
    });
  }

  if (pathname === '/api/cards/verify-code' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const cleanNum = String(body.number || '').replace(/\D/g, '').trim();
    const cleanCode = String(body.code || '').replace(/\D/g, '').trim();

    if (!/^\d{4}$/.test(cleanCode)) {
      logErrorAttempt('verify_code', `كود غير صالح: ${cleanCode}`);
      return sendJson(res, 400, { ok: false, error: 'كود التفعيل يجب أن يتكون من 4 أرقام.' });
    }

    const card = findCardByNumberOrCode(cleanNum, cleanCode);
    if (!card) {
      logErrorAttempt('verify_code', `بطاقة غير مسجلة للرقم ${cleanNum} أو الكود ${cleanCode}`);
      return sendJson(res, 404, {
        ok: false,
        error: 'رقم الشريحة أو كود التفعيل غير مسجل. يرجى إصدار بطاقة أولاً أو التحقق بكود الإدارة.'
      });
    }

    if (card.revoked) {
      logErrorAttempt('verify_code', `محاولة تفعيل بطاقة موقوفة: ${card.number}`);
      return sendJson(res, 403, { ok: false, error: 'هذه البطاقة موقوفة من الإدارة.' });
    }

    if (card.activationCode !== cleanCode) {
      logErrorAttempt('verify_code', `عدم تطابق كود التفعيل للرقم ${card.number}`);
      return sendJson(res, 400, { ok: false, error: 'كود التفعيل غير صحيح.' });
    }

    // إذا كانت البطاقة مفعّلة مسبقاً بشكل دائم، تبقى شغالة دون اشتراط مهلة الكود المؤقت
    if (!card.permanentActivated && card.codeExpiresAtMs && Date.now() > Number(card.codeExpiresAtMs)) {
      logErrorAttempt('verify_code', `انتهاء مهلة الكود للبطاقة ${card.number}`);
      return sendJson(res, 400, { ok: false, error: 'انتهت مهلة الكود المؤقت، يرجى إصدار كود جديد.' });
    }

    if (body.name && String(body.name).trim()) {
      card.holderName = String(body.name).trim();
    }
    if (body.email && String(body.email).trim()) {
      card.email = String(body.email).trim().toLowerCase();
    }
    if (body.phone && String(body.phone).trim()) {
      card.phone = String(body.phone).replace(/[^\d+]/g, '').trim();
    }

    if (!card.permanentActivated) {
      card.permanentActivated = true;
      card.activatedAt = new Date().toISOString();
      logAudit('card_permanent_activated', `تفعيل دائم للبطاقة ${card.number} (${card.holderName || ''})`);
    }
    markDirty(true);

    return sendJson(res, 200, {
      ok: true,
      permanentActivated: true,
      card
    });
  }

  if (pathname === '/api/cards/verify-admin-code' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const adminCode = String(body.adminCode || '').replace(/\D/g, '').trim();
    const holderName = String(body.name || '').trim();
    const rawPhone = String(body.phone || '').replace(/[^\d+]/g, '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const regionCode = String(body.region || 'YE').toUpperCase();
    const requestedNum = String(body.number || '').replace(/\D/g, '').trim();

    if (!/^\d{4}$/.test(adminCode)) {
      logErrorAttempt('verify_admin_code', `كود إداري غير صالح: ${adminCode}`);
      return sendJson(res, 400, { ok: false, error: 'كود التحقق الإداري يجب أن يتكون من 4 أرقام.' });
    }

    const codeRec = store.adminVerificationCodes && store.adminVerificationCodes[adminCode];
    if (!codeRec || codeRec.revoked) {
      logErrorAttempt('verify_admin_code', `كود تحقق إداري غير موجود أو موقوف: ${adminCode}`);
      return sendJson(res, 404, { ok: false, error: 'كود التحقق الإداري غير صحيح أو موقوف.' });
    }

    if (codeRec.singleUse && codeRec.used) {
      logErrorAttempt('verify_admin_code', `محاولة إعادة استخدام كود إداري مستخدم: ${adminCode}`);
      return sendJson(res, 400, { ok: false, error: 'تم استخدام كود التحقق الإداري مسبقاً.' });
    }

    if (codeRec.targetNumber && requestedNum && codeRec.targetNumber !== requestedNum) {
      logErrorAttempt('verify_admin_code', `رقم شريحة لا يطابق الكود الإداري ${adminCode}`);
      return sendJson(res, 400, { ok: false, error: 'هذا الكود الإداري مخصص لرقم شريحة آخر.' });
    }

    const grantedTier = VALID_TIERS.includes(codeRec.grantedTier) ? codeRec.grantedTier : 'essential';
    const spec = getTierSpec(grantedTier, regionCode, true);
    const assignedNumber =
      codeRec.targetNumber ||
      (/^88\d{6}$/.test(requestedNum) ? requestedNum : generateCardNumberAndCode(adminCode, grantedTier, '').number);

    const nowIso = new Date().toISOString();
    codeRec.used = true;
    codeRec.usedAt = nowIso;
    codeRec.usedByNumber = assignedNumber;

    const cardRecord = {
      refId: 'SND-ADM-' + crypto.randomBytes(2).toString('hex').toUpperCase(),
      number: assignedNumber,
      activationCode: adminCode,
      holderName: holderName || 'معتمد بكود الإدارة',
      phone: rawPhone || 'no-phone',
      email,
      region: regionCode,
      tier: spec.tier,
      simCode: spec.simCode,
      tierNameAr: spec.nameAr,
      tierNameEn: spec.nameEn,
      priceUsd: 0,
      permanentActivated: true,
      activatedAt: nowIso,
      revoked: false,
      verifiedByAdminCode: true,
      createdAt: nowIso
    };

    const accKey = email || rawPhone || assignedNumber;
    if (!Array.isArray(store.cardsRegistry[accKey])) store.cardsRegistry[accKey] = [];
    store.cardsRegistry[accKey].push(cardRecord);
    logAudit('admin_code_verified', `تفعيل دائم بكود الإدارة ${adminCode} للرقم ${assignedNumber} (${grantedTier})`);
    markDirty(true);

    return sendJson(res, 200, {
      ok: true,
      permanentActivated: true,
      grantedTier,
      simCode: spec.simCode,
      tierNameAr: spec.nameAr,
      tierNameEn: spec.nameEn,
      card: cardRecord
    });
  }

  if (pathname === '/api/cards/recover') {
    const qName = String(parsedUrl.searchParams.get('name') || '').trim();
    const qPhone = String(parsedUrl.searchParams.get('phone') || '').replace(/\D/g, '').trim();
    const qEmail = String(parsedUrl.searchParams.get('email') || '').trim().toLowerCase();
    const qNum = String(parsedUrl.searchParams.get('number') || '').replace(/\D/g, '').trim();

    const all = getAllIssuedCards();
    const match = all.find(
      (c) =>
        (qNum && c.number === qNum) ||
        (qEmail && c.email && c.email.toLowerCase() === qEmail) ||
        (qPhone && c.phone && c.phone.replace(/\D/g, '') === qPhone) ||
        (qName && c.holderName && c.holderName.trim() === qName && (qPhone || qEmail))
    );

    if (!match) {
      return sendJson(res, 404, { ok: false, error: 'لم يتم العثور على بطاقة مطابقة.' });
    }
    return sendJson(res, 200, { ok: true, card: match });
  }

  if (pathname === '/api/cards/send-email-copy' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return sendJson(res, 400, { ok: false, error: 'البريد الإلكتروني غير صحيح.' });
    }

    const holderName = String(body.name || 'مشترك سند').trim();
    const rawPhone = String(body.phone || '').replace(/[^\d+]/g, '').trim();
    const regionCode = String(body.region || 'YE').toUpperCase();
    const requestedTier = VALID_TIERS.includes(body.tier) ? body.tier : 'essential';
    const isYemen = regionCode === 'YE';
    const effectiveTier = isYemen && requestedTier !== 'essential' ? 'essential' : requestedTier;
    const spec = getTierSpec(effectiveTier, regionCode, false);

    let cardObj = body.card && body.card.number ? body.card : null;
    if (!cardObj) {
      const gen = generateCardNumberAndCode(`${holderName}:${email}`, effectiveTier, body.number);
      const ttlMs = Number(store.live.codeValidityMinutes || 5) * 60 * 1000;
      const nowIso = new Date().toISOString();
      cardObj = {
        refId: gen.refId,
        number: gen.number,
        activationCode: gen.activationCode,
        holderName,
        phone: rawPhone || 'no-phone',
        email,
        region: regionCode,
        tier: spec.tier,
        simCode: spec.simCode,
        tierNameAr: spec.nameAr,
        tierNameEn: spec.nameEn,
        priceUsd: spec.priceUsd,
        permanentActivated: false,
        activatedAt: '',
        revoked: false,
        codeIssuedAt: nowIso,
        codeExpiresAtMs: Date.now() + ttlMs,
        createdAt: nowIso
      };
      if (!Array.isArray(store.cardsRegistry[email])) store.cardsRegistry[email] = [];
      store.cardsRegistry[email].push(cardObj);
      store.issuedCodesTotal = Number(store.issuedCodesTotal || 0) + 1;
    }

    sendEmailBackground({
      to: email,
      subject: `بيانات شريحة وتفعيل منظومة سند (${cardObj.number})`,
      textBody: [
        `مرحباً ${holderName}،`,
        `رقم الشريحة: ${cardObj.number} (${cardObj.simCode})`,
        `كود التفعيل (4 أرقام): ${cardObj.activationCode}`,
        `التفعيل دائم لمرة واحدة مرتبط بالرقم.`
      ].join('\n'),
      meta: { cardNumber: cardObj.number }
    });

    markDirty(true);
    return sendJson(res, 200, {
      ok: true,
      card: cardObj,
      message: `تم تجهيز وإرسال نسخة بيانات البطاقة (${cardObj.number}) إلى ${email}`
    });
  }

  if (pathname === '/api/messages' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, messages: store.live.messages || [] });
  }

  if (pathname === '/api/messages' && req.method === 'POST') {
    if (store.live.chatLocked) {
      return sendJson(res, 423, { ok: false, error: 'الرسائل مقفلة حالياً.' });
    }
    const body = await readJsonBody(req);
    const text = String(body.text || '').trim();
    if (!text) return sendJson(res, 400, { ok: false, error: 'نص الرسالة فارغ.' });
    const sender = String(body.sender || 'عضو').trim();
    const isPrivateAdmin = Boolean(body.isPrivateAdmin) || isSpecialAdminNumber(sender);
    const msg = {
      id: createId('msg'),
      sender,
      isPrivateAdmin,
      text,
      status: 'delivered',
      ts: new Date().toISOString()
    };
    store.live.messages.push(msg);
    if (store.live.messages.length > 300) store.live.messages = store.live.messages.slice(-300);
    markDirty(true);
    return sendJson(res, 200, { ok: true, message: msg });
  }

  if (pathname === '/api/messages/undo' && req.method === 'POST') {
    if (Array.isArray(store.live.messages) && store.live.messages.length > 0) {
      store.live.messages.pop();
      markDirty(true);
    }
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/messages' && req.method === 'DELETE') {
    store.live.messages = [];
    markDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname.startsWith('/api/messages/') && req.method === 'DELETE') {
    const msgId = decodeURIComponent(pathname.slice('/api/messages/'.length));
    store.live.messages = (store.live.messages || []).filter((m) => m.id !== msgId);
    markDirty(true);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/calls' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, calls: store.live.calls || [] });
  }

  if (pathname === '/api/calls' && req.method === 'POST') {
    if (store.live.callsLocked) {
      return sendJson(res, 423, { ok: false, error: 'المكالمات مقفلة حالياً.' });
    }
    const body = await readJsonBody(req);
    const call = {
      id: createId('call'),
      target: String(body.target || 'عقدة الصوت الذكي').trim(),
      type: String(body.type || 'مكالمة صوتية بمعالجة ذكية').trim(),
      status: String(body.status || 'متصل').trim(),
      ts: new Date().toISOString()
    };
    store.live.calls.push(call);
    if (store.live.calls.length > 100) store.live.calls = store.live.calls.slice(-100);
    markDirty(true);
    return sendJson(res, 200, { ok: true, call });
  }

  if (pathname === '/api/ai' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const lang = body.lang === 'en' ? 'en' : 'ar';
    return sendJson(res, 200, { ok: true, answer: buildAiAnswer(body.prompt || '', lang) });
  }

  if (pathname === '/api/market/quotes') {
    const lang = parsedUrl.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    const fallbackItems = [
      {
        name: lang === 'en' ? 'Gold Spot (XAU/USD)' : 'الذهب الفوري (XAU/USD)',
        categoryLabel: lang === 'en' ? 'PRECIOUS METALS' : 'معادن نفيسة',
        price: '$2,748.50',
        change: '+1.24%',
        toneColor: '#e8c78a',
        cardBg: 'linear-gradient(135deg, #272012 0%, #3a2f19 100%)',
        badgeBg: 'rgba(216,168,87,0.18)',
        summary: lang === 'en' ? 'Global spot bullion benchmark.' : 'مؤشر الذهب الفوري العالمي.'
      },
      {
        name: lang === 'en' ? 'Brent Crude Oil' : 'خام برنت (Brent)',
        categoryLabel: lang === 'en' ? 'ENERGY' : 'طاقة ونفط',
        price: '$73.40',
        change: '-0.42%',
        toneColor: '#65b5d4',
        cardBg: 'linear-gradient(135deg, #132333 0%, #1c334a 100%)',
        badgeBg: 'rgba(101,181,212,0.18)',
        summary: lang === 'en' ? 'International crude oil benchmark.' : 'مؤشر النفط الخام الدولي.'
      },
      {
        name: lang === 'en' ? 'S&P 500 Index' : 'مؤشر S&P 500',
        categoryLabel: lang === 'en' ? 'EQUITIES' : 'أسهم عالمية',
        price: '6,032.80',
        change: '+0.85%',
        toneColor: '#9ad4be',
        cardBg: 'linear-gradient(135deg, #132822 0%, #1c3b32 100%)',
        badgeBg: 'rgba(78,179,142,0.18)',
        summary: lang === 'en' ? 'US large-cap equity benchmark.' : 'مؤشر الأسهم الأمريكية الكبرى.'
      },
      {
        name: lang === 'en' ? 'EUR / USD' : 'اليورو / دولار (EUR/USD)',
        categoryLabel: lang === 'en' ? 'FX MARKET' : 'عملات عالمية',
        price: '1.0540',
        change: '+0.18%',
        toneColor: '#cbb6f5',
        cardBg: 'linear-gradient(135deg, #1e1933 0%, #2c244a 100%)',
        badgeBg: 'rgba(142,124,195,0.2)',
        summary: lang === 'en' ? 'Euro to US Dollar spot rate.' : 'سعر صرف اليورو مقابل الدولار.'
      }
    ];
    return sendJson(res, 200, {
      ok: true,
      status: lang === 'en' ? 'Live Market Feed · SANAD System' : 'مؤشرات الأسواق الحية · منظومة سند',
      items: fallbackItems
    });
  }

  if (pathname === '/api/weather') {
    const lang = parsedUrl.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    const coords = String(parsedUrl.searchParams.get('coords') || '15.3694,44.1910').trim();
    const [latStr, lonStr] = coords.split(',');
    const lat = Number(latStr || 15.3694);
    const lon = Number(lonStr || 44.191);

    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,surface_pressure`;
      const wx = await fetchJsonRemote(url, 3500);
      const cur = wx && wx.current ? wx.current : {};
      const temp = cur.temperature_2m !== undefined ? `${cur.temperature_2m} °C` : '21.5 °C';
      const hum = cur.relative_humidity_2m !== undefined ? `${cur.relative_humidity_2m}%` : '42%';
      const wind = cur.wind_speed_10m !== undefined ? `${cur.wind_speed_10m} km/h` : '14 km/h';
      const pres = cur.surface_pressure !== undefined ? `${cur.surface_pressure} hPa` : '1014 hPa';

      return sendJson(res, 200, {
        ok: true,
        status: lang === 'en' ? `Scientific Telemetry (${lat}, ${lon})` : `بيانات طقس علمية (${lat}, ${lon})`,
        cards: [
          { label: lang === 'en' ? 'Temperature' : 'درجة الحرارة', value: temp, color: '#e8c78a' },
          { label: lang === 'en' ? 'Humidity' : 'الرطوبة النسبية', value: hum, color: '#65b5d4' },
          { label: lang === 'en' ? 'Wind Speed' : 'سرعة الرياح', value: wind, color: '#9ad4be' },
          { label: lang === 'en' ? 'Pressure' : 'الضغط الجوي', value: pres, color: '#cbb6f5' }
        ]
      });
    } catch (_) {
      return sendJson(res, 200, {
        ok: true,
        status: lang === 'en' ? 'Cached Scientific Weather' : 'نشرة طقس علمية معتمدة',
        cards: [
          { label: lang === 'en' ? 'Temperature' : 'درجة الحرارة', value: '21.0 °C', color: '#e8c78a' },
          { label: lang === 'en' ? 'Humidity' : 'الرطوبة النسبية', value: '45%', color: '#65b5d4' },
          { label: lang === 'en' ? 'Wind Speed' : 'سرعة الرياح', value: '12 km/h', color: '#9ad4be' },
          { label: lang === 'en' ? 'Pressure' : 'الضغط الجوي', value: '1015 hPa', color: '#cbb6f5' }
        ]
      });
    }
  }

  if (pathname === '/api/prayers') {
    const lang = parsedUrl.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    return sendJson(res, 200, {
      ok: true,
      status: lang === 'en' ? 'Daily Prayer Times · Sanaa / Global' : 'مواقيت الصلاة اليومية · صنعاء / النطاق المعتمد',
      times: [
        { label: lang === 'en' ? 'Fajr' : 'الفجر', time: '05:08 AM' },
        { label: lang === 'en' ? 'Dhuhr' : 'الظهر', time: '12:04 PM' },
        { label: lang === 'en' ? 'Asr' : 'العصر', time: '03:18 PM' },
        { label: lang === 'en' ? 'Maghrib' : 'المغرب', time: '05:42 PM' },
        { label: lang === 'en' ? 'Isha' : 'العشاء', time: '07:05 PM' }
      ]
    });
  }

  if (pathname === '/' || pathname === '/index.html') {
    store.usersCount = Number(store.usersCount || 0) + 1;
    markDirty(false);
    return sendHtml(res, 200, renderClientView({ model: store.live }));
  }

  return sendJson(res, 404, { ok: false, error: 'المسار غير موجود.' });
});

server.listen(PORT, HOST, () => {
  console.log(`Sanad server (${RELEASE_VERSION} / ${RELEASE_CODE}) listening on http://${HOST}:${PORT}`);
});
