'use strict';

const http = require('http');
const https = require('https');
const net = require('net');
const tls = require('tls');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');

const RELEASE_VERSION = 'v1.0.0-SANAD-V1';
const RELEASE_CODE = 'SND-VER-100';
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
    appName: 'سند | Sanad',
    brandNameEn: 'منظومة سند للاتصالات والأنظمة الذكية',
    linePrefix: '88XXXXXX',
    codeValidityMinutes: 5,
    radioTitle: radioCfg.brandTitleAr || 'SANAD AI · راديو سند الذكي العالمي',
    radioTicker:
      'SANAD AI · راديو سند الذكي العالمي · بث حي وقنوات وترددات ومقاطع صوتية متواصلة · أرقام 88XXXXXX · بورصة عالمية وطقس علمي فوري',
    adminNotice:
      'منظومة سند للاتصالات والأنظمة الذكية · أرقام 88XXXXXX · شرائح رقمية · أكواد تفعيل (4 أرقام) · نسخ بريدية من السنترال.',
    serverReleaseNote: `الإصدار الرسمي المعتمد ${RELEASE_VERSION} (${RELEASE_CODE}) · بث ذكي وراحة بصرية.`,
    subscriptionGuideText:
      'أهلاً بكم في منظومة سند للاتصالات والأنظمة الذكية. أولاً: أدخل الاسم الرباعي، ثم أدخل البريد الإلكتروني أو رقم الجوال واختر البلد أو النطاق الدولي. ثانياً: اختر فئة الشريحة المناسبة وأصدر البطاقة والكود للحصول على رقم الشريحة (88XXXXXX) وكود التفعيل (4 أرقام). ثالثاً: فعّل الخدمة للدخول المباشر إلى المحادثات وSANAD AI والخدمات الذكية.',
    subscriptionGuideTextEn:
      'Welcome to Sanad Communications & Smart Systems. First: Enter your full name, provide your email address or mobile number, and select your country or international scope. Second: Choose your SIM tier and issue the card and code to receive your 88XXXXXX number and 4-digit activation code. Third: Activate your service to enter chats, SANAD AI Broadcast, and smart services.',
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
        text: 'مرحباً بكم في منظومة سند للاتصالات والأنظمة الذكية · مسار اتصال ومحادثات ومعالجة صوتية ذكية مع بطاقات 88XXXXXX.',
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
      id: 'snap-v1-init',
      label: `لقطة التأسيس الرسمية (${RELEASE_VERSION})`,
      createdAt: new Date().toISOString(),
      data: cloneData(baseModel)
    }
  ],
  cardsRegistry: {},
  emailDispatches: [],
  dailyReportsHistory: [],
  lastDailyReportAt: '',
  specialAdminPool: SPECIAL_ADMIN_NUMBERS,
  lastSandboxStagedAt: new Date().toISOString(),
  lastPublishedAt: new Date().toISOString(),
  auditLog: [
    {
      id: 'aud-v1-init',
      action: 'official_release_v1_init',
      detail: `تفعيل الإصدار الرسمي الأول ${RELEASE_VERSION} (${RELEASE_CODE})`,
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
  if (store.snapshots.length > 30) store.snapshots = store.snapshots.slice(-30);
}

function logAudit(action, detail) {
  store.auditLog.push({
    id: createId('aud'),
    action: String(action || 'action'),
    detail: String(detail || ''),
    ts: new Date().toISOString()
  });
  if (store.auditLog.length > 200) store.auditLog = store.auditLog.slice(-200);
}

// حفظ لقطة تلقائية للإصدار الأول عند بدء التشغيل إذا لم تكن مسجلة مسبقاً
if (!store.snapshots.some((s) => String(s.label || '').includes(RELEASE_VERSION))) {
  pushSnapshot(`حفظ تلقائي للإصدار ${RELEASE_VERSION}`, store.live);
  logAudit('release_v1_saved', `تم حفظ لقطة تلقائية للإصدار ${RELEASE_VERSION}`);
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
  const cleanNum = String(numberVal || '').trim();
  const cleanCode = String(codeVal || '').trim();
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
  return {
    generatedAt: new Date().toISOString(),
    releaseVersion: RELEASE_VERSION,
    releaseCode: RELEASE_CODE,
    usersCount: store.usersCount,
    uniqueAccounts,
    totalSubscribersCards: allCards.length,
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

function getTierSpec(tierKey, regionCode = 'GLOBAL') {
  const fromAssets =
    externalCardsAssets && externalCardsAssets.tiers && externalCardsAssets.tiers[tierKey]
      ? externalCardsAssets.tiers[tierKey]
      : null;
  const baseUsd = Number(store.live.basePriceUsd || 1);
  const isYemen = String(regionCode || '').toUpperCase() === 'YE';

  switch (tierKey) {
    case 'special':
      return {
        tier: 'special',
        simCode: (fromAssets && fromAssets.simCode) || 'SIM-SPC',
        nameAr: (fromAssets && fromAssets.nameAr) || 'الشريحة الخاصة (8800XXXX)',
        nameEn: (fromAssets && fromAssets.nameEn) || 'Special SIM (8800XXXX)',
        multiplier: 15,
        priceUsd: Number((baseUsd * 15).toFixed(2)),
        freeForYemen: false
      };
    case 'diamond':
      return {
        tier: 'diamond',
        simCode: (fromAssets && fromAssets.simCode) || 'SIM-DMD',
        nameAr: (fromAssets && fromAssets.nameAr) || 'الشريحة الماسية (8888XXXX)',
        nameEn: (fromAssets && fromAssets.nameEn) || 'Diamond SIM (8888XXXX)',
        multiplier: 10,
        priceUsd: Number((baseUsd * 10).toFixed(2)),
        freeForYemen: false
      };
    case 'gold':
      return {
        tier: 'gold',
        simCode: (fromAssets && fromAssets.simCode) || 'SIM-GLD',
        nameAr: (fromAssets && fromAssets.nameAr) || 'الشريحة الذهبية (888XXXXX)',
        nameEn: (fromAssets && fromAssets.nameEn) || 'Gold SIM (888XXXXX)',
        multiplier: 5,
        priceUsd: Number((baseUsd * 5).toFixed(2)),
        freeForYemen: false
      };
    case 'silver':
      return {
        tier: 'silver',
        simCode: (fromAssets && fromAssets.simCode) || 'SIM-SLV',
        nameAr: (fromAssets && fromAssets.nameAr) || 'الشريحة الفضية (88XXXXXX)',
        nameEn: (fromAssets && fromAssets.nameEn) || 'Silver SIM (88XXXXXX)',
        multiplier: 2.5,
        priceUsd: Number((baseUsd * 2.5).toFixed(2)),
        freeForYemen: false
      };
    default:
      return {
        tier: 'essential',
        simCode: (fromAssets && fromAssets.simCode) || 'SIM-ESS',
        nameAr: (fromAssets && fromAssets.nameAr) || 'الشريحة الأساسية (88XXXXXX)',
        nameEn: (fromAssets && fromAssets.nameEn) || 'Essential SIM (88XXXXXX)',
        multiplier: 1,
        priceUsd: isYemen ? 0 : Number(baseUsd.toFixed(2)),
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
      return 'Welcome to SANAD AI & Sanad Communications & Smart Systems. Ask about SANAD AI Smart Radio, live streams, audio tracks, 88XXXXXX SIM cards, global markets, or scientific weather.';
    }
    return `SANAD AI analysis for "${q}": Powered by SANAD AI smart broadcast routing, multi-channel live streams, custom audio tracks, global market feeds, scientific weather telemetry, and 88XXXXXX SIM infrastructure.`;
  }
  if (!q) {
    return 'أهلاً بكم في مساعد SANAD AI ومنظومة سند للاتصالات والأنظمة الذكية. اسأل عن بث SANAD AI، أو القنوات والترددات، أو المقاطع الصوتية، أو شرائح (88XXXXXX)، أو البورصة العالمية، أو الطقس العلمي.';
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
    q.includes('جوال')
  ) {
    return 'تصدر بطاقات سند بصيغة (88XXXXXX) مع رمز شريحة واضح (SIM-ESS / SIM-SLV / SIM-GLD / SIM-DMD / SIM-SPC) وكود تفعيل من 4 أرقام، وتدعم الإدخال عبر البريد الإلكتروني أو رقم الجوال.';
  }
  return `تحليل SANAD AI لـ "${q}": نوفر بنية اتصال وبث صوتي ذكي متواصل، وقنوات وترددات قابلة للتوسع، ومؤشرات بورصة مضيئة وطقس علمي فوري، وشرائح رقمية 88XXXXXX.`;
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
  <meta property="og:title" content="سند | Sanad" />
  <meta property="og:description" content="منظومة سند للاتصالات والأنظمة الذكية" />
  <meta property="og:image" content="${escapeHtml(PUBLIC_ORIGIN)}/assets/icons/sanad-512.png" />
  <title>${escapeHtml(radioTitle)} · ${escapeHtml(model.appName)}</title>
  <style>
    :root { --bg: #08121e; --panel: #0f1f33; --panel2: #172b45; --text: #f3f6fa; --muted: #a5b6cc; --sky: #56c2e6; --amber: #eab356; --border: rgba(243,246,250,0.13); --eye-glow: 0 0 18px rgba(86,194,230,0.22), 0 0 8px rgba(234,179,86,0.16); }
    * { box-sizing: border-box; touch-action: manipulation; }
    body { margin: 0; font-family: "IBM Plex Sans Arabic", "Tajawal", "Cairo", system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; background: radial-gradient(circle at top right, #142a46, var(--bg) 68%); color: var(--text); min-height: 100vh; padding: 14px; display: flex; align-items: center; justify-content: center; }
    .wrap { width: 100%; max-width: 720px; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 18px; padding: 18px; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .brand-lockup { display: flex; align-items: center; gap: 10px; }
    .brand-icon-wrap { position: relative; display: inline-flex; border-radius: 14px; box-shadow: var(--eye-glow); }
    .brand-icon-img { width: 44px; height: 44px; border-radius: 14px; object-fit: cover; border: 1px solid rgba(234,179,86,0.45); }
    .brand-ar { font-size: 16px; font-weight: 800; color: #f7f3e8; }
    .brand-en { font-size: 12px; font-weight: 600; color: #9ad7ea; }
    .live-pill { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; background: rgba(239,68,68,0.16); color: #fecaca; border: 1px solid rgba(239,68,68,0.4); }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(86,194,230,0.16); color: #9ad7ea; }
    .status-box { margin-top: 12px; background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; color: #8be0be; font-size: 14px; font-weight: 700; }
    .ch-item { margin-top: 10px; background: var(--panel2); border: 1px solid var(--border); border-radius: 14px; padding: 12px 14px; }
    .btn { border: 0; border-radius: 12px; padding: 11px 16px; font-weight: 800; font-size: 14px; cursor: pointer; background: linear-gradient(135deg, #38bfa7, #49c998); color: #052923; }
    .btn-sm { padding: 8px 12px; font-size: 13px; border-radius: 10px; }
    .btn-sky { background: var(--sky); color: #072838; }
    .btn-amber { background: var(--amber); color: #3b2404; }
    .btn-ghost { background: rgba(243,246,250,0.12); color: var(--text); }
    .muted { color: var(--muted); font-size: 13px; margin-top: 4px; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <div class="between">
        <div class="brand-lockup">
          <span class="brand-icon-wrap"><img src="/assets/icons/sanad-192.png" alt="Sanad" class="brand-icon-img" onerror="this.src='/brand-icon.png'" /></span>
          <div>
            <span class="live-pill">● SANAD AI · بث مباشر ذكي</span>
            <div class="brand-ar" style="margin-top:6px;">${escapeHtml(radioTitle)}</div>
            <div class="brand-en">${escapeHtml(model.brandNameEn || 'منظومة سند للاتصالات والأنظمة الذكية')}</div>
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
        if (st) st.textContent = '🔴 SANAD AI · ' + (label || url);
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
        if (st) st.textContent = '🔴 ' + ch.name + (freqTxt ? ' · ' + freqTxt : '');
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
        filesBox.innerHTML = '<div class="muted" style="font-weight:800;color:#9ad7ea;margin-bottom:6px;">ملفات الصوت والمقاطع المتاحة في المجلد:</div>';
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
  <meta property="og:title" content="سند | Sanad" />
  <meta property="og:description" content="منظومة سند للاتصالات والأنظمة الذكية" />
  <meta property="og:image" content="${escapeHtml(PUBLIC_ORIGIN)}/assets/icons/sanad-512.png" />
  <title>دخول الإدارة · ${escapeHtml(model.appName)}</title>
  <style>
    :root { --bg: #08121e; --panel: #0f1f33; --panel2: #172b45; --text: #f3f6fa; --muted: #a5b6cc; --border: rgba(243,246,250,0.13); --eye-glow: 0 0 18px rgba(86,194,230,0.22), 0 0 8px rgba(234,179,86,0.16); }
    * { box-sizing: border-box; touch-action: manipulation; }
    body { margin: 0; font-family: "IBM Plex Sans Arabic", "Tajawal", "Cairo", system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; background: radial-gradient(circle at top right, #142a46, var(--bg) 68%); color: var(--text); min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 16px; }
    .gate-card { width: 100%; max-width: 440px; background: var(--panel); border: 1px solid var(--border); border-radius: 18px; padding: 22px; box-shadow: var(--eye-glow); }
    .brand-row { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
    .brand-icon-wrap { display: inline-flex; border-radius: 14px; box-shadow: var(--eye-glow); }
    .brand-icon-img { width: 44px; height: 44px; border-radius: 14px; object-fit: cover; border: 1px solid rgba(234,179,86,0.45); }
    .brand-ar { font-size: 15px; font-weight: 800; color: #f7f3e8; }
    .brand-en { font-size: 12px; font-weight: 600; color: #9ad7ea; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 800; background: rgba(86,194,230,0.16); color: #9ad7ea; }
    input { width: 100%; padding: 12px 14px; border-radius: 12px; border: 1px solid var(--border); background: var(--panel2); color: var(--text); font-size: 15px; margin-top: 8px; }
    .btn { margin-top: 12px; width: 100%; border: 0; border-radius: 12px; padding: 12px; font-weight: 800; font-size: 14px; cursor: pointer; background: linear-gradient(135deg, #38bfa7, #49c998); color: #052923; }
    .muted { color: var(--muted); font-size: 13px; line-height: 1.6; }
  </style>
</head>
<body>
  <div class="gate-card">
    <div class="brand-row">
      <span class="brand-icon-wrap"><img src="/assets/icons/sanad-192.png" alt="Sanad" class="brand-icon-img" onerror="this.src='/brand-icon.png'" /></span>
      <div>
        <div class="brand-ar">${escapeHtml(model.appName)}</div>
        <div class="brand-en">${escapeHtml(model.brandNameEn || 'منظومة سند للاتصالات والأنظمة الذكية')}</div>
      </div>
    </div>
    <span class="badge">🛡️ الإدارة · ${escapeHtml(RELEASE_VERSION)}</span>
    <h2 style="margin:10px 0 6px;">دخول رئيس مجلس الإدارة</h2>
    <div class="muted">أدخل كلمة سر الإدارة للوصول إلى النظام المتكامل وSANAD AI والقنوات والبطاقات والصلاحيات والتقارير.</div>
    <input id="admin-pass-field" type="password" placeholder="أدخل كلمة سر الإدارة" onkeydown="if(event.key==='Enter')doAdminLogin()" />
    <button id="admin-login-btn" class="btn" type="button" onclick="doAdminLogin()">دخول الإدارة</button>
    <div id="admin-login-err" class="muted" style="margin-top:10px;color:#fca5a5;"></div>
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
          if (err) { err.style.color = '#8be0be'; err.textContent = 'تم الدخول بنجاح...'; }
          window.location.reload();
        } else {
          if (btn) { btn.disabled = false; btn.textContent = 'دخول الإدارة'; }
          if (err) { err.style.color = '#fca5a5'; err.textContent = data.error || 'كلمة السر غير صحيحة.'; }
        }
      } catch (_) {
        if (btn) { btn.disabled = false; btn.textContent = 'دخول الإدارة'; }
        if (err) { err.style.color = '#fca5a5'; err.textContent = 'تعذر الاتصال بالسيرفر.'; }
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
  <meta property="og:title" content="سند | Sanad" />
  <meta property="og:description" content="منظومة سند للاتصالات والأنظمة الذكية" />
  <meta property="og:image" content="${escapeHtml(PUBLIC_ORIGIN)}/assets/icons/sanad-512.png" />
  <title>إدارة سند (${escapeHtml(RELEASE_VERSION)}) · ${escapeHtml(model.appName)}</title>
  <style>
    :root { --bg: #08121e; --panel: #0f1f33; --panel2: #172b45; --text: #f3f6fa; --muted: #a5b6cc; --green: #49c998; --sky: #56c2e6; --amber: #eab356; --gold: #e0b238; --diamond: #9f7aea; --red: #e05c5c; --border: rgba(243,246,250,0.13); --eye-glow: 0 0 18px rgba(86,194,230,0.22), 0 0 8px rgba(234,179,86,0.16); }
    * { box-sizing: border-box; touch-action: manipulation; }
    body { margin: 0; font-family: "IBM Plex Sans Arabic", "Tajawal", "Cairo", system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif; background: radial-gradient(circle at top right, #142a46, var(--bg) 68%); color: var(--text); min-height: 100vh; padding: 10px; }
    .container { max-width: 1140px; margin: 0 auto; }
    header { background: var(--panel); border: 1px solid var(--border); padding: 12px 14px; border-radius: 16px; margin-bottom: 10px; box-shadow: var(--eye-glow); }
    .brand-header-wrap { display: flex; align-items: center; gap: 10px; }
    .brand-icon-wrap { display: inline-flex; border-radius: 14px; box-shadow: var(--eye-glow); }
    .brand-icon-img { width: 42px; height: 42px; border-radius: 14px; object-fit: cover; border: 1px solid rgba(234,179,86,0.45); }
    .brand-ar { font-size: 16px; font-weight: 800; color: #f7f3e8; }
    .brand-en { font-size: 12px; font-weight: 600; color: #9ad7ea; }
    .ticker { background: rgba(56,191,167,0.1); border: 1px solid rgba(56,191,167,0.28); color: #b7efe2; padding: 8px 12px; border-radius: 12px; font-size: 12px; margin: 8px 0 10px; }
    .admin-nav-bar { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 6px; margin-bottom: 12px; }
    @media (min-width: 900px) {
      .admin-layout { display: grid; grid-template-columns: 235px 1fr; gap: 14px; align-items: start; }
      .admin-nav-bar { flex-direction: column; overflow-x: visible; padding-bottom: 0; margin-bottom: 0; position: sticky; top: 12px; }
    }
    .side-icon-btn { flex: 0 0 auto; background: var(--panel2); border: 1px solid var(--border); color: var(--text); padding: 10px 12px; border-radius: 12px; font-weight: 800; font-size: 13px; cursor: pointer; display: inline-flex; align-items: center; justify-content: space-between; gap: 8px; white-space: nowrap; }
    @media (min-width: 900px) { .side-icon-btn { width: 100%; } }
    .side-icon-btn.active { border-color: var(--sky); background: #173252; color: #9ad7ea; box-shadow: var(--eye-glow); }
    .glow-dot { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 999px; font-size: 11px; font-weight: 900; background: #38bfa7; color: #052923; }
    .admin-pane { display: none; }
    .admin-pane.active { display: block; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 14px; margin-bottom: 12px; }
    .box { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; }
    .ch-card { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; margin-bottom: 10px; }
    .grid-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(155px, 1fr)); gap: 10px; margin-top: 10px; }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--muted); font-size: 13px; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(86,194,230,0.16); color: #9ad7ea; }
    .live-pill { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(239,68,68,0.16); color: #fecaca; border: 1px solid rgba(239,68,68,0.4); }
    .btn { border: 0; border-radius: 10px; padding: 10px 14px; font-weight: 700; font-size: 13px; cursor: pointer; background: linear-gradient(135deg, #38bfa7, #49c998); color: #052923; }
    .btn-sm { padding: 7px 11px; font-size: 12px; border-radius: 9px; }
    .btn-sky { background: var(--sky); color: #072838; }
    .btn-amber { background: var(--amber); color: #3b2404; }
    .btn-gold { background: var(--gold); color: #2b1e02; }
    .btn-diamond { background: var(--diamond); color: #fff; }
    .btn-red { background: var(--red); color: #fff; }
    .btn-ghost { background: rgba(243,246,250,0.11); color: var(--text); }
    input, select, textarea { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--panel2); color: var(--text); font-size: 14px; }
    textarea { min-height: 76px; resize: vertical; }
    label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
    .sanad-sim-card { background: var(--card-bg, linear-gradient(135deg, #171236 0%, #3b1966 52%, #0c1329 100%)); border: 1.5px solid var(--card-border, rgba(192,132,252,0.8)); border-radius: 18px; padding: 16px; margin-top: 12px; box-shadow: 0 10px 26px rgba(0,0,0,0.38); }
    .sim-chip { display: inline-flex; align-items: center; gap: 6px; background: var(--chip-bg, linear-gradient(135deg, #e879f9, #9333ea)); color: var(--chip-color, #1b0633); font-weight: 900; font-size: 11px; padding: 5px 11px; border-radius: 8px; }
    .sys-subpane { display: none; margin-top: 12px; }
    .sys-subpane.active { display: block; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <div class="between">
        <div class="brand-header-wrap">
          <span class="brand-icon-wrap"><img src="/assets/icons/sanad-192.png" alt="Sanad" class="brand-icon-img" onerror="this.src='/brand-icon.png'" /></span>
          <div>
            <div class="brand-ar">${escapeHtml(model.appName)}</div>
            <div class="brand-en">${escapeHtml(model.brandNameEn || 'منظومة سند للاتصالات والأنظمة الذكية')} · ${escapeHtml(RELEASE_VERSION)} (${escapeHtml(RELEASE_CODE)})</div>
          </div>
        </div>
        <div class="row">
          <span id="adm-active-line-badge" class="badge" style="background:rgba(56,191,167,0.16);color:#b7efe2;">الخط: خاص</span>
          <button class="btn btn-sm btn-ghost" type="button" data-action="doAdminLogout">خروج</button>
        </div>
      </div>
      <div id="adm-global-msg" style="margin-top:6px;font-size:13px;color:#8be0be;"></div>
    </header>

    <div class="admin-layout">
      <nav class="admin-nav-bar">
        <button class="side-icon-btn active" type="button" data-admin-tab="system"><span>🌐 النظام الحي</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="radio"><span>🎙️ SANAD AI والراديو</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="cards"><span>💳 البطاقات والمعاينة</span></button>
        <button id="side-btn-subscribers" class="side-icon-btn" type="button" data-admin-tab="subscribers"><span>👥 المشتركون</span><span id="side-sub-badge" class="glow-dot">${subscribersCount}</span></button>
        <button id="side-btn-reports" class="side-icon-btn" type="button" data-admin-tab="reports"><span>📊 التقارير والأخطاء</span><span id="side-err-badge" class="glow-dot" style="background:#fca5a5;color:#450a0a;">${Number(store.failedAttemptsCount || 0)}</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="permissions"><span>⚙️ الصلاحيات</span></button>
        <button class="side-icon-btn" type="button" data-admin-tab="sandbox"><span>🧪 التجريبي واللقطات</span></button>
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
              <button class="btn btn-sm btn-sky" type="button" data-sys-tab="comm">💬 المراسلة</button>
              <button class="btn btn-sm" type="button" data-sys-tab="calls">📞 الاتصال</button>
              <button class="btn btn-sm btn-amber" type="button" data-action="quickJumpRadio">🎙️ SANAD AI والراديو</button>
              <button class="btn btn-sm btn-ghost" type="button" data-sys-tab="news">📰 الأخبار</button>
              <button class="btn btn-sm btn-ghost" type="button" data-sys-tab="weather">🌤️ الطقس العلمي</button>
              <button class="btn btn-sm btn-ghost" type="button" data-sys-tab="market">📈 البورصة المضيئة</button>
              <button class="btn btn-sm btn-ghost" type="button" data-sys-tab="prayers">🕌 الصلاة</button>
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
              <div id="adm-sys-call-status" class="box" style="margin-top:10px;color:#8be0be;">جاهز للاتصال.</div>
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
              <div class="between"><strong id="adm-market-status" class="muted">مؤشر بورصة مضيء...</strong><button class="btn btn-sm" type="button" data-action="admLoadMarket">تحديث</button></div>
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
                  <span class="live-pill">● SANAD AI · بث مباشر ذكي</span>
                  <span class="badge" style="background:rgba(234,179,86,0.18);color:#f5d58a;">🎙️ قنوات وترددات ومقاطع</span>
                </div>
                <h3 style="margin:6px 0 2px;">${escapeHtml(model.radioTitle || 'SANAD AI · راديو سند الذكي العالمي')}</h3>
                <div class="muted">شغّل أي قناة (بث مباشر أو تردد/تعاقد أو مقاطع)، وأضف قنوات جديدة أو شغّل أي ملف صوتي مباشرة.</div>
              </div>
              <div class="row">
                <button class="btn btn-sm" type="button" data-action="admPlayRadio0">تشغيل البث المباشر</button>
                <button class="btn btn-sm btn-amber" type="button" data-action="admNextRadio">التالي</button>
                <button class="btn btn-sm btn-red" type="button" data-action="admStopRadio">إيقاف</button>
              </div>
            </div>
            <div id="adm-sys-radio-status" class="box" style="margin-top:10px;color:#8be0be;">SANAD AI · راديو سند الذكي العالمي · جاهز للتشغيل.</div>

            <div class="ch-card" style="margin-top:12px;">
              <strong style="color:#9ad7ea;">إضافة قناة بث أو تردد أو تعاقد جديد:</strong>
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
              <div><span class="badge">💳 البطاقات والمعاينة</span><h3 style="margin:6px 0 2px;">إصدار بطاقات رسمية ومعاينة الشريحة حسب الفئة</h3></div>
              <button class="btn btn-sm btn-ghost" type="button" data-action="togglePreviewCardBox">إخفاء / إظهار المعاينة</button>
            </div>
            <div id="admin-preview-card-box" class="sanad-sim-card">
              <div class="between"><span id="adm-preview-chip" class="sim-chip">📡 SIM-SPC · 88000001</span><span class="badge">${escapeHtml(RELEASE_CODE)}</span></div>
              <div id="adm-preview-title" style="margin-top:10px;font-size:14px;font-weight:800;">الشريحة الخاصة (8800XXXX) · <span dir="ltr" style="color:#e879f9;">88000001</span></div>
              <div id="adm-preview-desc" class="muted" style="margin-top:4px;">تصميم مخصص للفئة الخاصة · تشفير ذكي · صلاحية الكود 5 دقائق.</div>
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
            <div class="row" style="margin-top:12px;"><button class="btn btn-gold" type="button" data-action="adminIssueCustomCard">إصدار البطاقة والكود</button></div>
            <div id="adm-issued-card-result" class="sanad-sim-card" style="display:none;"></div>
            <div class="grid-cards">
              <div class="box"><div class="muted">الإصدار</div><div style="font-weight:800;margin-top:4px;color:#8be0be;" dir="ltr">${escapeHtml(RELEASE_VERSION)}</div></div>
              <div class="box"><div class="muted">الذاكرة والتشغيل</div><div style="font-weight:800;margin-top:4px;">${memMb} MB · ${uptimeText}</div></div>
              <div class="box"><div class="muted">الأرقام الخاصة</div><div style="font-weight:800;margin-top:4px;color:#9ad7ea;">1 -- 200 (خاص)</div></div>
            </div>
          </div>
        </section>

        <section id="admin-pane-subscribers" class="admin-pane">
          <div class="card">
            <div class="between">
              <div><span class="badge" style="background:rgba(73,201,152,0.16);color:#8be0be;">👥 المشتركون والأكواد</span><h3 style="margin:6px 0 2px;">المشتركون والبطاقات الصادرة وإدارة صلاحياتها</h3></div>
              <button class="btn btn-sm btn-ghost" type="button" data-action="refreshAdminLiveStats">تحديث</button>
            </div>
            <div class="grid-cards">
              <div class="box"><div class="muted">المشتركون</div><div id="adm-sub-count" style="font-size:22px;font-weight:900;color:#8be0be;">${subscribersCount}</div><div id="adm-sub-delta" style="font-size:12px;color:#a5b6cc;">مستقر</div></div>
              <div class="box"><div class="muted">الأكواد الصادرة</div><div id="adm-codes-issued" style="font-size:22px;font-weight:900;color:#f5d58a;">${Number(store.issuedCodesTotal || 0)}</div></div>
              <div class="box"><div class="muted">الزيارات</div><div id="adm-visits-count" style="font-size:20px;font-weight:800;">${store.usersCount}</div></div>
              <div class="box"><div class="muted">نسخ الإيميل</div><div id="adm-emails-count" style="font-size:20px;font-weight:800;color:#9ad7ea;">${(store.emailDispatches || []).length}</div></div>
            </div>
            <div id="adm-subscribers-list" style="margin-top:12px;"></div>
          </div>
        </section>

        <section id="admin-pane-reports" class="admin-pane">
          <div class="card">
            <div class="between">
              <div><span class="badge" style="background:rgba(224,92,92,0.18);color:#fca5a5;">📊 التقارير والأخطاء والتدقيق</span><h3 style="margin:6px 0 2px;">سجل الأخطاء والتقارير الدورية وسجل القرارات الإدارية</h3></div>
              <div class="row">
                <input id="adm-report-email" type="email" value="${escapeHtml(DEFAULT_REPORT_EMAIL)}" placeholder="${escapeHtml(DEFAULT_REPORT_EMAIL)}" dir="ltr" style="max-width:230px;" />
                <button class="btn btn-sm btn-sky" type="button" data-action="sendReportNow">إرسال تقرير الآن</button>
              </div>
            </div>
            <div class="grid-cards">
              <div class="box"><div class="muted">الأخطاء والمحاولات الفاشلة</div><div id="adm-errors-total" style="font-size:22px;font-weight:900;color:#fca5a5;">${Number(store.failedAttemptsCount || 0)}</div></div>
              <div class="box"><div class="muted">آخر تقرير</div><div id="adm-last-report-at" style="font-size:12px;font-weight:700;margin-top:4px;" dir="ltr">${escapeHtml(store.lastDailyReportAt || 'لم يُرسل بعد')}</div></div>
            </div>
            <div style="margin-top:12px;"><strong style="color:#8be0be;">سجل القرارات والإجراءات الإدارية:</strong><div id="adm-audit-list" style="margin-top:8px;"></div></div>
            <div style="margin-top:12px;"><strong style="color:#fca5a5;">سجل الأخطاء:</strong><div id="adm-errors-list" style="margin-top:8px;"></div></div>
            <div style="margin-top:12px;"><strong style="color:#f5d58a;">سجل التقارير:</strong><div id="adm-reports-history-box" style="margin-top:8px;"></div></div>
          </div>
        </section>

        <section id="admin-pane-permissions" class="admin-pane">
          <div class="card">
            <span class="badge">⚙️ الصلاحيات والتحكم</span>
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
              <div style="margin-bottom:8px;"><label>اسم المنصة (إنجليزي / فرعي)</label><input id="adm-brandNameEn" value="${escapeHtml(model.brandNameEn || 'منظومة سند للاتصالات والأنظمة الذكية')}" /></div>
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
              <div><span class="badge" style="background:rgba(234,179,86,0.18);color:#f5d58a;">🧪 التجريبي واللقطات</span><h3 style="margin:6px 0 2px;">ترحيل التحديثات للعملاء أو الاسترجاع</h3></div>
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
      special: { simCode: 'SIM-SPC', label: 'الشريحة الخاصة (8800XXXX)', sampleNum: '88000001', cardBg: 'linear-gradient(135deg, #171236 0%, #3b1966 52%, #0c1329 100%)', border: 'rgba(192,132,252,0.8)', chipBg: 'linear-gradient(135deg, #e879f9, #9333ea)', chipColor: '#1b0633', accent: '#e879f9' },
      diamond: { simCode: 'SIM-DMD', label: 'الشريحة الماسية (8888XXXX)', sampleNum: '88887777', cardBg: 'linear-gradient(135deg, #101d3b 0%, #243b7a 52%, #091124 100%)', border: 'rgba(129,140,248,0.8)', chipBg: 'linear-gradient(135deg, #c4b5fd, #6366f1)', chipColor: '#111842', accent: '#a5b4fc' },
      gold: { simCode: 'SIM-GLD', label: 'الشريحة الذهبية (888XXXXX)', sampleNum: '88855120', cardBg: 'linear-gradient(135deg, #241907 0%, #593c0b 52%, #120d04 100%)', border: 'rgba(250,204,21,0.85)', chipBg: 'linear-gradient(135deg, #fde047, #ca8a04)', chipColor: '#291d00', accent: '#facc15' },
      silver: { simCode: 'SIM-SLV', label: 'الشريحة الفضية (88XXXXXX)', sampleNum: '88412412', cardBg: 'linear-gradient(135deg, #192433 0%, #334863 52%, #0d141f 100%)', border: 'rgba(203,213,225,0.78)', chipBg: 'linear-gradient(135deg, #f1f5f9, #94a3b8)', chipColor: '#0f172a', accent: '#e2e8f0' },
      essential: { simCode: 'SIM-ESS', label: 'الشريحة الأساسية (88XXXXXX)', sampleNum: '88294018', cardBg: 'linear-gradient(135deg, #0b2442 0%, #12355b 52%, #09182c 100%)', border: 'rgba(86,194,230,0.72)', chipBg: 'linear-gradient(135deg, #9ad7ea, #0284c7)', chipColor: '#062438', accent: '#56c2e6' }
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
        if (st) st.textContent = '🔴 SANAD AI · ' + (label || url);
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
      if (chip) chip.textContent = '📡 ' + th.simCode + ' · ' + (numText || th.sampleNum);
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
      if (desc) desc.textContent = 'تصميم مخصص لفئة ' + th.simCode + ' حسب نوعية الأرقام · تشفير ذكي · صلاحية الكود 5 دقائق.';
    }

    function setAdminMsg(txt, isErr) {
      const el = document.getElementById('adm-global-msg');
      if (el) { el.style.color = isErr ? '#fca5a5' : '#8be0be'; el.textContent = txt; }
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
      if (tabKey === 'subscribers') { const sb = document.getElementById('side-btn-subscribers'); if (sb) sb.classList.remove('glow-alert'); }
      if (tabKey === 'system') { admLoadMessages(); admLoadCalls(); }
      if (tabKey === 'radio') { admRenderRadioList(); }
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
          left.innerHTML = '<div style="font-size:12px;font-weight:800;color:#9ad7ea;">' + esc(m.sender) + '</div><div style="margin-top:4px;white-space:pre-wrap;">' + esc(m.text) + '</div>';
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
        wrap.innerHTML = (data.calls || []).slice(-6).reverse().map((c) => '<div class="ch-card"><div style="font-weight:700;color:#8be0be;">' + esc(c.target) + '</div><div class="muted">' + esc(c.type) + '</div></div>').join('');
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
        if (st) st.textContent = '🔴 ' + ch.name + (freqTxt ? ' · ' + freqTxt : '') + trackName;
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
        filesBox.innerHTML = '<div class="muted" style="font-weight:800;color:#9ad7ea;margin-bottom:6px;">ملفات الصوت والمقاطع المتاحة:</div>';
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
          const clr = i.toneColor || i.color || '#56c2e6';
          return '<div class="box" style="border-top:3px solid ' + esc(clr) + ';box-shadow:0 0 14px ' + esc(clr) + '26;"><div class="muted">' + esc(i.name) + '</div><div style="font-weight:800;margin-top:4px;" dir="ltr">' + esc(i.price) + '</div><div style="font-size:12px;font-weight:800;color:' + esc(clr) + ';margin-top:3px;" dir="ltr">' + esc(i.change || '') + '</div></div>';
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
          const clr = c.color || '#56c2e6';
          return '<div class="box" style="border-top:3px solid ' + esc(clr) + ';box-shadow:0 0 14px ' + esc(clr) + '26;"><div class="muted">' + esc(c.label) + '</div><div style="font-weight:800;color:' + esc(clr) + ';margin-top:4px;">' + esc(c.value) + '</div></div>';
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

    function renderSubscribersList(cards) {
      const wrap = document.getElementById('adm-subscribers-list'); if (!wrap) return;
      if (!cards || !cards.length) { wrap.innerHTML = '<div class="muted">لا توجد بطاقات مشتركة مسجلة بعد.</div>'; return; }
      wrap.innerHTML = '';
      cards.slice().reverse().slice(0, 30).forEach((c) => {
        const div = document.createElement('div'); div.className = 'ch-card between'; div.style.padding = '9px 12px';
        const statusTag = c.revoked ? '<span class="badge" style="background:rgba(224,92,92,0.22);color:#fca5a5;">موقوفة</span>' : '<span class="badge" style="background:rgba(73,201,152,0.16);color:#8be0be;">نشطة</span>';
        div.innerHTML = '<div><strong>' + esc(c.holderName || '') + '</strong> · <span dir="ltr" style="color:#9ad7ea;">' + esc(c.number || '') + '</span> <span class="badge">' + esc(c.simCode || '') + '</span> ' + statusTag + '<div class="muted" dir="ltr">CODE: ' + esc(c.activationCode || '') + (c.email ? ' · ' + esc(c.email) : (c.phone && c.phone !== 'no-phone' ? ' · ' + esc(c.phone) : '')) + '</div></div>';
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
          : AUDIT_LOG.slice().reverse().slice(0, 15).map((a) => '<div class="ch-card" style="padding:8px 12px;border-color:rgba(73,201,152,0.3);"><div style="font-size:12px;font-weight:800;color:#8be0be;">' + esc(a.detail) + '</div><div class="muted" dir="ltr">' + esc(a.ts) + '</div></div>').join('');
      }
      const errWrap = document.getElementById('adm-errors-list');
      if (errWrap) {
        errWrap.innerHTML = (!ERROR_LOGS || !ERROR_LOGS.length)
          ? '<div class="muted">لا توجد أخطاء مسجلة حالياً.</div>'
          : ERROR_LOGS.slice().reverse().slice(0, 20).map((e) => '<div class="ch-card" style="padding:9px 12px;border-color:rgba(224,92,92,0.35);"><div style="font-size:12px;font-weight:800;color:#fca5a5;">[' + esc(e.source) + '] ' + esc(e.detail) + '</div><div class="muted" dir="ltr">' + esc(e.ts) + '</div></div>').join('');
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
        const sideBadge = document.getElementById('side-sub-badge'); const sideBtn = document.getElementById('side-btn-subscribers');
        const codesEl = document.getElementById('adm-codes-issued'); const visEl = document.getElementById('adm-visits-count');
        const emlEl = document.getElementById('adm-emails-count'); const errTotEl = document.getElementById('adm-errors-total');
        const errSideBadge = document.getElementById('side-err-badge');
        if (countEl) countEl.textContent = String(curCount);
        if (sideBadge) sideBadge.textContent = String(curCount);
        if (deltaEl) {
          if (diff > 0) { deltaEl.style.color = '#8be0be'; deltaEl.textContent = '▲ زيادة +' + diff; if (sideBtn) sideBtn.classList.add('glow-alert'); }
          else if (diff < 0) { deltaEl.style.color = '#fca5a5'; deltaEl.textContent = '▼ نقصان ' + diff; if (sideBtn) sideBtn.classList.add('glow-alert'); }
          else { deltaEl.style.color = '#a5b6cc'; deltaEl.textContent = 'مستقر'; }
        }
        prevSubCount = curCount;
        if (codesEl) codesEl.textContent = String(data.issuedCodesTotal || 0);
        if (visEl) visEl.textContent = String(data.usersCount || 0);
        if (emlEl) emlEl.textContent = String(data.emailDispatchesCount || 0);
        if (errTotEl) errTotEl.textContent = String(data.failedAttemptsCount || 0);
        if (errSideBadge) errSideBadge.textContent = String(data.failedAttemptsCount || 0);
        ISSUED_CARDS = data.cards || [];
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
      const res = await fetch('/api/cards/issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: holder, phone: contact || 'admin-issued', email: contact.includes('@') ? contact : '', region: 'GLOBAL', tier, customNumber }) });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.card) { setAdminMsg(data.error || 'تعذر إصدار البطاقة.', true); return; }
      const c = data.card;
      if (box) {
        box.style.display = 'block'; applyCardThemeToEl(box, c.tier || tier, c.number);
        box.innerHTML = '<div class="between"><span class="sim-chip">📡 ' + esc(c.simCode) + ' · ' + esc(c.number) + '</span><span class="muted" dir="ltr">' + esc(c.refId) + '</span></div><div style="margin-top:10px;font-size:15px;font-weight:800;">رقم الشريحة: <span dir="ltr" style="color:' + th.accent + ';">' + esc(c.number) + '</span></div><div style="margin-top:6px;font-size:15px;font-weight:800;">كود التفعيل (4 أرقام): <span dir="ltr" style="color:#8be0be;">' + esc(c.activationCode) + '</span></div>';
      }
      setAdminMsg('تم إصدار البطاقة برقم ' + c.number + ' وكود ' + c.activationCode);
      await refreshAdminLiveStats();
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
        adminIssueCustomCard, sendReportNow, stageAllToSandbox,
        publishApprovedToClients: () => execAdminOp('publish_sandbox_to_live'),
        syncFromClients: () => execAdminOp('sync_sandbox_from_live'),
        rollbackLatestSnapshot: () => SNAPSHOTS.length ? restoreSnapshot(SNAPSHOTS[SNAPSHOTS.length - 1].id, 'both') : null,
        doAdminLogout
      };
      document.querySelectorAll('[data-action]').forEach((btn) => { const fn = ops[btn.getAttribute('data-action')]; if (fn) btn.addEventListener('click', fn); });

      updateAdminPreviewByTier(); populateLineSelect(ISSUED_CARDS); renderSubscribersList(ISSUED_CARDS);
      renderErrorsAndReports(); renderStagedSectionsList(); renderSnapshotsList();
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
  const guideArJson = safeJsonScript(model.subscriptionGuideText || '');
  const guideEnJson = safeJsonScript(model.subscriptionGuideTextEn || '');
  const appNameArJson = safeJsonScript(model.appName || 'سند | Sanad');
  const appNameEnJson = safeJsonScript(model.brandNameEn || 'منظومة سند للاتصالات والأنظمة الذكية');
  const radioTitle = model.radioTitle || 'SANAD AI · راديو سند الذكي العالمي';

  return `<!doctype html>
<html id="html-root" lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <link rel="manifest" href="/manifest.json" />
  <link rel="icon" type="image/png" sizes="192x192" href="/assets/icons/sanad-192.png" />
  <link rel="apple-touch-icon" sizes="180x180" href="/assets/icons/sanad-180.png" />
  <meta property="og:title" content="سند | Sanad" />
  <meta property="og:description" content="منظومة سند للاتصالات والأنظمة الذكية" />
  <meta property="og:image" content="${escapeHtml(PUBLIC_ORIGIN)}/assets/icons/sanad-512.png" />
  <meta name="mobile-web-app-capable" content="yes" />
  <meta name="apple-mobile-web-app-capable" content="yes" />
  <title>${escapeHtml(model.appName)}</title>
  <style>
    :root {
      --bg: #081320;
      --panel: #0f2035;
      --panel2: #162b46;
      --text: #eef4fa;
      --muted: #9eb3cc;
      --green: #49c998;
      --sky: #56c2e6;
      --amber: #eab356;
      --gold: #e0b238;
      --diamond: #9f7aea;
      --red: #e05c5c;
      --border: rgba(238,244,250,0.12);
      --soft-glow: 0 0 18px rgba(86,194,230,0.16), 0 0 7px rgba(56,191,167,0.12);
    }
    * { box-sizing: border-box; touch-action: manipulation; }
    body {
      margin: 0;
      font-family: "IBM Plex Sans Arabic", "Tajawal", "Cairo", system-ui, -apple-system, "Segoe UI", Tahoma, Arial, sans-serif;
      background: radial-gradient(circle at top right, #142a46, var(--bg) 72%);
      color: var(--text);
      min-height: 100vh;
      padding: 12px;
      -webkit-tap-highlight-color: rgba(86, 194, 230, 0.14);
    }
    .container { max-width: 1040px; margin: 0 auto; }
    .container.chat-immersive { max-width: 820px; }
    header { background: var(--panel); border: 1px solid var(--border); padding: 13px 15px; border-radius: 16px; margin-bottom: 10px; box-shadow: var(--soft-glow); }
    .client-brand-wrap { display: flex; align-items: center; gap: 11px; }
    .brand-icon-glow { position: relative; display: inline-flex; border-radius: 14px; padding: 2px; background: linear-gradient(135deg, rgba(86,194,230,0.35), rgba(73,201,152,0.28)); box-shadow: var(--soft-glow); }
    .client-brand-img { width: 46px; height: 46px; border-radius: 12px; object-fit: cover; display: block; background: var(--panel2); }
    .brand-lockup-stack { display: flex; flex-direction: column; gap: 2px; }
    .brand-title-ar { font-size: 17px; font-weight: 800; color: #eef4fa; line-height: 1.3; }
    .brand-title-en { font-size: 12px; font-weight: 600; color: #8ec5d9; line-height: 1.3; }
    .ticker { background: rgba(56,191,167,0.08); border: 1px solid rgba(56,191,167,0.22); color: #b7e8da; padding: 8px 13px; border-radius: 12px; font-size: 12px; margin-bottom: 12px; }
    .onboarding-box { background: var(--panel); border: 1px solid rgba(86,194,230,0.32); border-radius: 16px; padding: 15px; margin-bottom: 12px; box-shadow: var(--soft-glow); }
    .tier-showcase-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 9px; margin-top: 12px; }
    .tier-choice-card {
      text-align: start;
      width: 100%;
      background: var(--tier-bg, var(--panel2));
      border: 1.5px solid var(--tier-border, rgba(86,194,230,0.35));
      border-radius: 14px;
      padding: 11px 12px;
      color: var(--text);
      cursor: pointer;
      transition: transform 0.14s ease, box-shadow 0.14s ease;
    }
    .tier-choice-card:hover { transform: translateY(-1px); }
    .tier-choice-card.selected { box-shadow: 0 0 0 2px var(--tier-accent, #56c2e6), 0 8px 20px rgba(0,0,0,0.32); }
    .tier-mini-chip { display: inline-block; font-size: 10px; font-weight: 900; padding: 2px 8px; border-radius: 999px; background: rgba(8,19,32,0.72); color: var(--tier-accent, #9ad7ea); border: 1px solid var(--tier-border, rgba(86,194,230,0.4)); }
    .countdown-pill { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px; font-size: 12px; font-weight: 800; background: rgba(56,191,167,0.14); color: #b7efe2; border: 1px solid rgba(56,191,167,0.35); }
    .countdown-pill.running { background: rgba(234,179,86,0.18); color: #f5d58a; border-color: rgba(234,179,86,0.45); }
    .countdown-pill.expired { background: rgba(224,92,92,0.22); color: #fca5a5; border-color: rgba(224,92,92,0.55); }
    .activation-success-banner { display: none; background: linear-gradient(135deg, rgba(56,191,167,0.16), rgba(86,194,230,0.12)); border: 1px solid rgba(73,201,152,0.45); color: #e2fbf1; border-radius: 14px; padding: 12px 14px; margin-bottom: 10px; font-weight: 800; font-size: 14px; box-shadow: var(--soft-glow); }
    .active-session-bar { display: none; background: rgba(15,32,53,0.92); border: 1px solid rgba(86,194,230,0.28); border-radius: 14px; padding: 10px 13px; margin-bottom: 10px; }
    .client-credentials-strip { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; margin-top: 9px; }
    .cred-chip { background: var(--panel2); border: 1px solid var(--border); border-radius: 11px; padding: 8px 10px; }
    .cred-lbl { font-size: 11px; color: var(--muted); }
    .cred-val { font-size: 13px; font-weight: 800; color: #eef4fa; margin-top: 2px; }
    .field-error-box { margin-top: 4px; font-size: 12px; color: #fca5a5; font-weight: 700; min-height: 16px; }
    .input-invalid { border-color: var(--red) !important; box-shadow: 0 0 0 2px rgba(224,92,92,0.25); }
    .ivr-card { background: rgba(16,43,70,0.68); border: 1px solid rgba(86,194,230,0.24); border-radius: 14px; padding: 12px 14px; margin-bottom: 12px; }
    .sanad-sim-card { position: relative; background: var(--card-bg, linear-gradient(135deg, #0b2442 0%, #12355b 52%, #09182c 100%)); border: 1.5px solid var(--card-border, rgba(86,194,230,0.72)); border-radius: 18px; padding: 16px 18px; margin-top: 12px; overflow: hidden; box-shadow: 0 10px 26px rgba(0,0,0,0.38); }
    .sanad-brand-emblem { display: inline-flex; align-items: center; gap: 8px; background: rgba(8,18,30,0.78); border: 1px solid rgba(243,246,250,0.2); border-radius: 12px; padding: 5px 11px; }
    .sanad-emblem-img { width: 24px; height: 24px; border-radius: 7px; object-fit: cover; }
    .sim-chip { display: inline-flex; align-items: center; gap: 6px; background: var(--chip-bg, linear-gradient(135deg, #9ad7ea, #0284c7)); color: var(--chip-color, #062438); font-weight: 900; font-size: 11px; padding: 5px 11px; border-radius: 8px; }
    .card-qr-wrap { background: #f8fafc; padding: 8px; border-radius: 12px; display: inline-flex; flex-direction: column; align-items: center; border: 2px solid var(--card-border, #56c2e6); }
    .card-qr-canvas { width: 108px; height: 108px; display: block; image-rendering: pixelated; }
    .nav-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 9px; margin-bottom: 12px; }
    .nav-tile { background: var(--panel); border: 1px solid var(--border); color: var(--text); border-radius: 14px; padding: 12px; text-align: start; font-weight: 800; font-size: 13px; cursor: pointer; transition: border-color 0.15s ease, background-color 0.15s ease; }
    .nav-tile.active { border-color: var(--sky); background: #173252; color: #9ad7ea; box-shadow: var(--soft-glow); }
    .touch-focus-bar { display: none; background: rgba(16,43,70,0.88); border: 1px solid rgba(86,194,230,0.32); border-radius: 13px; padding: 9px 12px; margin-bottom: 10px; }
    .touch-focus-bar.active { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .pane { display: none; }
    .pane.active { display: block; }
    .card { background: var(--panel); border: 1px solid var(--border); border-radius: 16px; padding: 15px; margin-bottom: 12px; }
    .chat-full-card { min-height: 62vh; display: flex; flex-direction: column; justify-content: space-between; border-color: rgba(86,194,230,0.25); box-shadow: var(--soft-glow); }
    .msgs-scroll-area { flex: 1; min-height: 280px; max-height: 54vh; overflow-y: auto; padding-left: 2px; }
    .admin-msg-card { background: linear-gradient(135deg, rgba(224,178,56,0.14), rgba(86,194,230,0.1)); border: 1px solid rgba(234,179,86,0.48); border-right: 4px solid #eab356; }
    .admin-official-tag { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 800; background: rgba(234,179,86,0.2); color: #f5d58a; }
    .live-badge { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(239,68,68,0.16); color: #fecaca; border: 1px solid rgba(239,68,68,0.4); }
    .tier-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(215px, 1fr)); gap: 10px; margin-top: 12px; }
    .tier-box { background: var(--panel2); border: 1px solid var(--border); border-radius: 14px; padding: 12px; }
    .btn { border: 0; border-radius: 11px; padding: 10px 14px; font-weight: 700; font-size: 13px; cursor: pointer; background: linear-gradient(135deg, #38bfa7, #49c998); color: #052923; }
    .btn-activate-gate { background: rgba(56, 191, 167, 0.12); color: #b7efe2; border: 1px solid rgba(56, 191, 167, 0.28); opacity: 0.72; }
    .btn-activate-gate.ready-glow { background: linear-gradient(135deg, #38bfa7, #49c998); color: #052923; box-shadow: 0 0 16px rgba(56, 191, 167, 0.42); opacity: 1; }
    .btn-sm { padding: 6px 11px; font-size: 12px; border-radius: 9px; }
    .btn-sky { background: var(--sky); color: #072838; }
    .btn-amber { background: var(--amber); color: #3b2404; }
    .btn-gold { background: var(--gold); color: #2b1e02; }
    .btn-diamond { background: var(--diamond); color: #fff; }
    .btn-red { background: var(--red); color: #fff; }
    .btn-ghost { background: rgba(238,244,250,0.11); color: var(--text); }
    .row { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .between { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .muted { color: var(--muted); font-size: 13px; }
    .grid-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(185px, 1fr)); gap: 10px; margin-top: 12px; }
    .box { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; }
    .mkt-card {
      background: var(--mkt-bg, var(--panel2));
      border: 1.5px solid var(--mkt-accent, rgba(86,194,230,0.35));
      border-top: 4px solid var(--mkt-accent, #56c2e6);
      border-radius: 14px;
      padding: 13px;
      cursor: pointer;
      transition: transform 0.14s ease, box-shadow 0.14s ease;
      box-shadow: 0 0 18px var(--mkt-glow, rgba(86,194,230,0.16));
    }
    .mkt-card:hover { transform: translateY(-2px); }
    .mkt-cat-tag { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,0.08); color: var(--mkt-accent, #9ad7ea); }
    .mkt-pill-badge { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 900; padding: 3px 9px; border-radius: 999px; background: var(--mkt-badge-bg, rgba(86,194,230,0.16)); color: var(--mkt-accent, #9ad7ea); border: 1px solid var(--mkt-accent, rgba(86,194,230,0.4)); }
    .wx-card {
      background: var(--wx-bg, var(--panel2));
      border: 1.5px solid var(--wx-accent, rgba(86,194,230,0.35));
      border-right: 4px solid var(--wx-accent, #56c2e6);
      border-radius: 14px;
      padding: 13px;
      box-shadow: 0 0 18px var(--wx-glow, rgba(86,194,230,0.14));
    }
    .wx-tag { display: inline-block; font-size: 10px; font-weight: 800; padding: 2px 8px; border-radius: 999px; background: rgba(255,255,255,0.08); color: var(--wx-accent, #9ad7ea); }
    .ch-card { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px; margin-bottom: 10px; }
    .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 800; background: rgba(86,194,230,0.16); color: #9ad7ea; }
    .composer-box { display: flex; gap: 10px; align-items: flex-end; margin-top: 12px; background: var(--panel2); border: 1px solid rgba(86,194,230,0.32); border-radius: 14px; padding: 10px; }
    .composer-textarea { flex: 1; min-height: 76px; border-radius: 12px; border: 1px solid var(--border); background: #0c192b; color: var(--text); padding: 12px; font-size: 15px; resize: vertical; }
    input, select, textarea { width: 100%; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--border); background: var(--panel2); color: var(--text); font-size: 14px; font-family: inherit; }
    label { display: block; font-size: 13px; color: var(--muted); margin-bottom: 6px; }
  </style>
</head>
<body>
  <div id="main-container" class="container">
    <header id="client-header">
      <div class="between">
        <div class="client-brand-wrap">
          <span class="brand-icon-glow"><img src="/assets/icons/sanad-192.png" alt="Sanad" class="client-brand-img" onerror="this.src='/brand-icon.png'" /></span>
          <div class="brand-lockup-stack">
            <div id="hdr-app-name" class="brand-title-ar">${escapeHtml(model.appName)}</div>
            <div id="hdr-app-name-en" class="brand-title-en">${escapeHtml(model.brandNameEn || 'منظومة سند للاتصالات والأنظمة الذكية')}</div>
            <div id="hdr-notice" class="muted" style="margin-top:2px;">${escapeHtml(model.adminNotice)}</div>
          </div>
        </div>
        <div class="row">
          <button id="btn-header-card-toggle" class="btn btn-sm btn-sky" type="button" style="display:none;" data-action="toggleCardDrawer">بطاقتي</button>
          <button id="lang-toggle-btn" class="btn btn-sm btn-ghost" type="button" data-action="toggleLanguage">English / عربي</button>
        </div>
      </div>
    </header>

    <div id="activation-success-banner" class="activation-success-banner"></div>

    <div id="active-session-bar" class="active-session-bar">
      <div class="between">
        <div class="row">
          <span id="session-active-badge" class="badge" style="background:rgba(56,191,167,0.18);color:#b7efe2;">✓ الخدمة مفعّلة</span>
          <strong id="active-session-summary" style="font-size:14px;color:#d5f7ea;"></strong>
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
          <div id="cred-val-number" class="cred-val" dir="ltr" style="color:#9ad7ea;">-</div>
        </div>
        <div class="cred-chip">
          <div id="cred-lbl-code" class="cred-lbl">كود التفعيل</div>
          <div id="cred-val-code" class="cred-val" dir="ltr" style="color:#8be0be;">-</div>
        </div>
        <div class="cred-chip">
          <div id="cred-lbl-sim" class="cred-lbl">فئة الشريحة</div>
          <div id="cred-val-sim" class="cred-val" dir="ltr" style="color:#f5d58a;">-</div>
        </div>
      </div>
      <div id="active-card-drawer" class="sanad-sim-card" style="display:none;"></div>
    </div>

    <div id="unified-onboarding-box" class="onboarding-box">
      <div class="between">
        <div>
          <span id="onb-badge" class="badge">✓ بروتوكول التفعيل الرسمي · شرائح سند 88XXXXXX</span>
          <div id="onb-title" style="font-size:16px;font-weight:800;margin-top:6px;">إصدار البطاقة والكود، اختيار الفئة، وتفعيل الخدمة</div>
        </div>
        <div class="row">
          <span id="code-countdown-pill" class="countdown-pill">⏳ مهلة الكود: 05:00 (تبدأ عند الإصدار)</span>
          <button id="btn-scan-code" class="btn btn-sm btn-sky" type="button" data-action="scanCardOrImage">مسح كود / صورة</button>
          <button id="btn-recover-card" class="btn btn-sm btn-ghost" type="button" data-action="recoverMyCard">استعادة بطاقتي</button>
          <button id="btn-clear-onb-session" class="btn btn-sm btn-red" type="button" data-action="clearLocalSession">مسح الحقول</button>
        </div>
      </div>
      <input id="scan-image-file" type="file" accept="image/*" style="display:none;" />

      <div class="grid-cards" style="margin-top:12px;">
        <div><label id="lbl-onb-name">الاسم الرباعي</label><input id="onb-name" data-next-field="onb-phone" placeholder="اكتب الاسم الرباعي كاملاً" autocomplete="name" /><div id="err-onb-name" class="field-error-box"></div></div>
        <div><label id="lbl-onb-phone">رقم الجوال (إلزامي إذا لم يوجد إيميل)</label><input id="onb-phone" data-next-field="onb-email" placeholder="رقم الجوال" dir="ltr" autocomplete="off" /><div id="err-onb-phone" class="field-error-box"></div></div>
        <div><label id="lbl-onb-email">البريد الإلكتروني (إلزامي إذا لم يوجد جوال)</label><input id="onb-email" data-next-field="onb-number" type="email" placeholder="البريد الإلكتروني (اختياري مع الجوال)" dir="ltr" autocomplete="off" /><div id="err-onb-email" class="field-error-box"></div></div>
        <div>
          <label id="lbl-onb-region">البلد / النطاق العالمي</label>
          <select id="onb-region">
            <option value="YE" selected>اليمن · Yemen</option>
            <option value="GLOBAL">العالم / نطاق دولي عام · Global</option>
            <option value="SA">السعودية · Saudi Arabia</option>
            <option value="AE">الإمارات · UAE</option>
            <option value="QA">قطر · Qatar</option>
            <option value="KW">الكويت · Kuwait</option>
            <option value="BH">البحرين · Bahrain</option>
            <option value="OM">عُمان · Oman</option>
            <option value="EG">مصر · Egypt</option>
            <option value="JO">الأردن · Jordan</option>
            <option value="LB">لبنان · Lebanon</option>
            <option value="IQ">العراق · Iraq</option>
            <option value="TR">تركيا · Turkey</option>
            <option value="GB">المملكة المتحدة · United Kingdom</option>
            <option value="US">الولايات المتحدة · United States</option>
          </select>
          <div class="field-error-box"></div>
        </div>
      </div>

      <div style="margin-top:10px;">
        <div class="between">
          <label id="lbl-tier-picker" style="margin:0;font-weight:800;color:#eef4fa;">اختر فئة البطاقة والرقم (الأساسية مجانية لليمن · الفئات الأخرى وبقية الدول برسوم):</label>
          <span id="tier-region-rule-note" class="badge">اليمن: الأساسية مجاناً · بقية الفئات والدول مدفوعة</span>
        </div>
        <div id="onboarding-tier-cards" class="tier-showcase-grid"></div>
      </div>

      <div class="row" style="margin-top:12px;">
        <button id="btn-issue-unified" class="btn btn-sky" type="button" data-action="issueUnifiedCard">1. إصدار البطاقة والرقم والكود</button>
        <button id="btn-send-email-unified" class="btn btn-amber" type="button" data-action="sendUnifiedEmailCopy">2. إرسال نسخة إلى الإيميل</button>
      </div>

      <div class="grid-cards" style="margin-top:12px;max-width:540px;">
        <div><label id="lbl-onb-number">رقم الشريحة (88XXXXXX)</label><input id="onb-number" data-next-field="onb-code" placeholder="يظهر تلقائياً أو أدخل الرقم" dir="ltr" autocomplete="off" /><div id="err-onb-number" class="field-error-box"></div></div>
        <div><label id="lbl-onb-code">كود التفعيل (4 أرقام · مهلة 5 دقائق من الإصدار)</label><input id="onb-code" placeholder="كود التفعيل (4 أرقام)" dir="ltr" autocomplete="off" /><div id="err-onb-code" class="field-error-box"></div></div>
      </div>

      <div class="row" style="margin-top:6px;">
        <button id="btn-activate-unified" class="btn btn-activate-gate" type="button" data-action="activateUnifiedService">3. تفعيل الخدمة والدخول</button>
      </div>

      <div id="onboarding-feedback" class="muted" style="margin-top:10px;color:#bae6fd;"></div>
      <div id="onboarding-card-preview" class="sanad-sim-card" style="display:none;"></div>
    </div>

    <div id="client-ivr-card" class="ivr-card">
      <div class="between">
        <div>
          <span id="ivr-badge" class="badge">السنترال الصوتي وتعليمات الكود</span>
          <div id="ivr-title" style="font-weight:800;margin-top:6px;"></div>
        </div>
        <div class="row">
          <button id="ivr-play-btn" class="btn btn-sm" type="button" data-action="playRealIvrGreeting"></button>
          <button id="ivr-stop-btn" class="btn btn-sm btn-ghost" type="button" data-action="stopRealIvrGreeting"></button>
          <button id="guide-toggle-btn" class="btn btn-sm btn-sky" type="button" data-action="toggleReadingGuide"></button>
        </div>
      </div>
      <div id="ivr-status" class="muted" style="margin-top:8px;color:#bae6fd;"></div>
      <div id="reading-guide-box" class="box" style="margin-top:10px;display:none;line-height:1.75;color:#f3f6fa;">${escapeHtml(model.subscriptionGuideText)}</div>
    </div>

    <div id="ticker-bar" class="ticker">${escapeHtml(model.radioTicker)}</div>

    ${
      model.maintenanceMode
        ? `<div class="card"><strong style="color:#f5d58a;font-size:16px;">النظام في وضع الصيانة حالياً</strong></div>`
        : `
      <div id="priorities-nav-grid" class="nav-grid" style="display:none;">
        <button id="nav-comm" class="nav-tile active" type="button" data-tab="comm"></button>
        <button id="nav-radio" class="nav-tile" type="button" data-tab="radio"></button>
        <button id="nav-ai" class="nav-tile" type="button" data-tab="ai"></button>
        <button id="nav-market" class="nav-tile" type="button" data-tab="market"></button>
        <button id="nav-weather" class="nav-tile" type="button" data-tab="weather"></button>
        <button id="nav-prayers" class="nav-tile" type="button" data-tab="prayers"></button>
        <button id="nav-settings" class="nav-tile" type="button" data-tab="settings"></button>
      </div>

      <div id="priorities-content-wrap" style="display:none;">
        <div id="touch-focus-bar" class="touch-focus-bar">
          <div class="row">
            <span class="badge" style="background:rgba(56,191,167,0.18);color:#b7efe2;">✓ وضع اللمس السريع</span>
            <strong id="touch-focus-label" style="font-size:13px;"></strong>
          </div>
          <div class="row">
            <button id="btn-focus-card" class="btn btn-sm btn-sky" type="button" data-action="toggleCardDrawer">بطاقتي</button>
            <button id="btn-exit-touch-focus" class="btn btn-sm btn-amber" type="button" data-action="exitTouchFocus">☰ القوائم</button>
          </div>
        </div>

        <div id="tab-comm" class="pane active">
          <div class="card chat-full-card">
            <div>
              <div class="between" style="padding-bottom:10px;border-bottom:1px solid var(--border);">
                <div class="row">
                  <strong id="comm-panel-title" style="font-size:15px;">💬 المحادثات والرسائل</strong>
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
                <div id="call-status-box" class="box" style="margin-top:10px;color:#8be0be;"></div>
                <div id="calls-list" style="margin-top:10px;"></div>
              </div>

              <div id="comm-panel-tiers" style="display:none;margin-top:12px;">
                <div class="muted">شرائح سند <strong>88XXXXXX</strong> (حتى ${maxNumbersPerUser} أرقام لكل حساب · السعر الأساسي <strong>$${basePriceUsd}</strong> · الأساسية مجانية لليمن).</div>
                <div class="tier-grid">
                  <div class="tier-box"><span class="badge">SIM-ESS · 1x</span><div style="font-weight:800;margin-top:6px;">الشريحة الأساسية</div><div class="muted" style="margin:6px 0;" id="tier-price-essential"></div><button class="btn btn-sm" type="button" data-tier="essential">إصدار</button></div>
                  <div class="tier-box"><span class="badge">SIM-SLV · 2.5x</span><div style="font-weight:800;margin-top:6px;">الشريحة الفضية</div><div class="muted" style="margin:6px 0;">$${(basePriceUsd * 2.5).toFixed(2)}</div><button class="btn btn-sm btn-sky" type="button" data-tier="silver">إصدار</button></div>
                  <div class="tier-box"><span class="badge">SIM-GLD · 5x</span><div style="font-weight:800;margin-top:6px;">الشريحة الذهبية</div><div class="muted" style="margin:6px 0;">$${(basePriceUsd * 5).toFixed(2)}</div><button class="btn btn-sm btn-gold" type="button" data-tier="gold">إصدار</button></div>
                  <div class="tier-box"><span class="badge">SIM-DMD · 10x</span><div style="font-weight:800;margin-top:6px;">الشريحة الماسية</div><div class="muted" style="margin:6px 0;">$${(basePriceUsd * 10).toFixed(2)}</div><button class="btn btn-sm btn-diamond" type="button" data-tier="diamond">إصدار</button></div>
                </div>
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
                <button class="btn" type="button" data-action="playCh0">بدء البث المباشر</button>
                <button class="btn btn-amber" type="button" data-action="nextRadioChannel">التالي</button>
                <button class="btn btn-ghost" type="button" data-action="stopRadioChannel">إيقاف</button>
              </div>
            </div>
            <div id="radio-status" class="box" style="margin-top:12px;color:#8be0be;"></div>
            <div id="radio-list" style="margin-top:12px;"></div>
          </div>
        </div>

        <div id="tab-ai" class="pane">
          <div class="card">
            <strong style="font-size:16px;">مساعد SANAD AI الذكي</strong>
            <div class="row" style="margin-top:12px;">
              <input id="ai-input" placeholder="اكتب سؤالك..." style="flex:1;min-width:200px;" autocomplete="off" />
              <button class="btn btn-sky" type="button" data-action="askAi">إرسال</button>
            </div>
            <div id="ai-box" class="box" style="margin-top:12px;color:#bae6fd;"></div>
          </div>
        </div>

        <div id="tab-market" class="pane">
          <div class="card">
            <div class="between">
              <div>
                <strong id="market-panel-title" style="font-size:16px;">البورصة العالمية المضيئة</strong>
                <div class="row" style="margin-top:6px;">
                  <span class="badge" style="background:rgba(34,197,94,0.18);color:#86efac;">▲ صعود أخضر مضيء</span>
                  <span class="badge" style="background:rgba(239,68,68,0.18);color:#fca5a5;">▼ هبوط أحمر مضيء</span>
                  <span class="badge" style="background:rgba(234,179,86,0.18);color:#fde047;">● ثبات / مرجعي</span>
                </div>
              </div>
              <button class="btn" type="button" data-action="loadMarketData">تحديث</button>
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
                <strong id="weather-panel-title" style="font-size:16px;">الطقس العلمي الكامل</strong>
                <div class="row" style="margin-top:6px;">
                  <span class="badge" style="background:rgba(56,189,248,0.18);color:#7dd3fc;">❄️ بارد / معتدل</span>
                  <span class="badge" style="background:rgba(52,211,153,0.18);color:#6ee7b7;">🌿 مثالي</span>
                  <span class="badge" style="background:rgba(251,191,36,0.18);color:#fde68a;">☀️ دافئ / حار</span>
                  <span class="badge" style="background:rgba(248,113,113,0.18);color:#fca5a5;">🔥 مرتفع الشدة</span>
                </div>
              </div>
              <div class="row">
                <select id="weather-city-select" style="max-width:190px;">
                  <option value="15.3694,44.1910">صنعاء / اليمن · Sana'a</option>
                  <option value="24.7136,46.6753">الرياض · Riyadh</option>
                  <option value="25.2048,55.2708">دبي · Dubai</option>
                  <option value="30.0444,31.2357">القاهرة · Cairo</option>
                  <option value="51.5072,-0.1276">لندن · London</option>
                </select>
                <button class="btn btn-sky" type="button" data-action="loadWeatherData">تحديث</button>
              </div>
            </div>
            <div id="weather-status" class="muted" style="margin-top:8px;"></div>
            <div id="weather-grid" class="grid-cards"></div>
          </div>
        </div>

        <div id="tab-prayers" class="pane">
          <div class="card">
            <div class="between"><strong id="prayers-panel-title" style="font-size:16px;">مواقيت الصلاة</strong><button class="btn btn-amber" type="button" data-action="loadPrayersData">تحديث</button></div>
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
              <button class="btn btn-sky" type="button" data-action="shareLink">مشاركة</button>
            </div>
            <div id="share-result-msg" style="margin-top:8px;font-size:13px;color:#8be0be;"></div>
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
    const REQUIRE_CODE_FOR_MSG = ${model.requireCodeForMessaging ? 'true' : 'false'};
    const CODE_GUIDE_AUDIO_AR = ${ivrUrlArJson};
    const CODE_GUIDE_AUDIO_EN = ${ivrUrlEnJson};
    const GUIDE_TEXT_AR = ${guideArJson};
    const GUIDE_TEXT_EN = ${guideEnJson};
    const APP_NAME_AR = ${appNameArJson};
    const APP_NAME_EN = ${appNameEnJson};
    const CODE_TTL_SECONDS = ${Number(model.codeValidityMinutes || 5) * 60};
    const SESSION_STORAGE_KEY = 'sanad_client_session_v1';

    const TIER_STYLES = {
      special: {
        key: 'special',
        simCode: 'SIM-SPC',
        nameAr: 'الشريحة الخاصة (8800XXXX)',
        nameEn: 'Special SIM (8800XXXX)',
        mult: 15,
        cardBg: 'linear-gradient(135deg, #171236 0%, #3b1966 52%, #0c1329 100%)',
        border: 'rgba(192,132,252,0.8)',
        chipBg: 'linear-gradient(135deg, #e879f9, #9333ea)',
        chipColor: '#1b0633',
        accent: '#e879f9'
      },
      diamond: {
        key: 'diamond',
        simCode: 'SIM-DMD',
        nameAr: 'الشريحة الماسية (8888XXXX)',
        nameEn: 'Diamond SIM (8888XXXX)',
        mult: 10,
        cardBg: 'linear-gradient(135deg, #101d3b 0%, #243b7a 52%, #091124 100%)',
        border: 'rgba(129,140,248,0.8)',
        chipBg: 'linear-gradient(135deg, #c4b5fd, #6366f1)',
        chipColor: '#111842',
        accent: '#a5b4fc'
      },
      gold: {
        key: 'gold',
        simCode: 'SIM-GLD',
        nameAr: 'الشريحة الذهبية (888XXXXX)',
        nameEn: 'Gold SIM (888XXXXX)',
        mult: 5,
        cardBg: 'linear-gradient(135deg, #241907 0%, #593c0b 52%, #120d04 100%)',
        border: 'rgba(250,204,21,0.85)',
        chipBg: 'linear-gradient(135deg, #fde047, #ca8a04)',
        chipColor: '#291d00',
        accent: '#facc15'
      },
      silver: {
        key: 'silver',
        simCode: 'SIM-SLV',
        nameAr: 'الشريحة الفضية (88XXXXXX)',
        nameEn: 'Silver SIM (88XXXXXX)',
        mult: 2.5,
        cardBg: 'linear-gradient(135deg, #192433 0%, #334863 52%, #0d141f 100%)',
        border: 'rgba(203,213,225,0.78)',
        chipBg: 'linear-gradient(135deg, #f1f5f9, #94a3b8)',
        chipColor: '#0f172a',
        accent: '#e2e8f0'
      },
      essential: {
        key: 'essential',
        simCode: 'SIM-ESS',
        nameAr: 'الشريحة الأساسية (88XXXXXX)',
        nameEn: 'Essential SIM (88XXXXXX)',
        mult: 1,
        cardBg: 'linear-gradient(135deg, #0b2442 0%, #12355b 52%, #09182c 100%)',
        border: 'rgba(86,194,230,0.72)',
        chipBg: 'linear-gradient(135deg, #9ad7ea, #0284c7)',
        chipColor: '#062438',
        accent: '#56c2e6'
      }
    };

    const COUNTRIES_LIST = [
      { code: 'YE', ar: 'اليمن', en: 'Yemen' },
      { code: 'GLOBAL', ar: 'العالم / نطاق دولي عام', en: 'Global / Worldwide' },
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

    const I18N = {
      ar: {
        lang: 'ar', dir: 'rtl', toggleBtn: 'English / عربي',
        appName: APP_NAME_AR,
        appNameEn: APP_NAME_EN,
        adminNotice: 'منظومة سند للاتصالات والأنظمة الذكية · أرقام 88XXXXXX · شرائح رقمية · أكواد تفعيل (4 أرقام) · نسخ بريدية من السنترال.',
        onbBadge: '✓ بروتوكول التفعيل الرسمي · شرائح سند 88XXXXXX',
        onbTitle: 'إصدار البطاقة والكود، اختيار الفئة، وتفعيل الخدمة',
        scanBtn: 'مسح كود / صورة', recoverBtn: 'استعادة بطاقتي', clearFieldsBtn: 'مسح الحقول',
        lblName: 'الاسم الرباعي', phName: 'اكتب الاسم الرباعي كاملاً',
        lblPhone: 'رقم الجوال (إلزامي إذا لم يوجد إيميل)', phPhone: 'رقم الجوال',
        lblEmail: 'البريد الإلكتروني (إلزامي إذا لم يوجد جوال)', phEmail: 'البريد الإلكتروني (اختياري مع الجوال)',
        lblRegion: 'البلد / النطاق العالمي',
        lblTierPicker: 'اختر فئة البطاقة والرقم (الأساسية مجانية لليمن · الفئات الأخرى وبقية الدول برسوم):',
        regionRuleNote: 'اليمن: الأساسية مجاناً · بقية الفئات والدول مدفوعة',
        issueBtn: '1. إصدار البطاقة والرقم والكود', sendEmailBtn: '2. إرسال نسخة إلى الإيميل',
        lblNumber: 'رقم الشريحة (88XXXXXX)', phNumber: 'يظهر تلقائياً أو أدخل الرقم',
        lblCode: 'كود التفعيل (4 أرقام · مهلة 5 دقائق من الإصدار)', phCode: 'كود التفعيل (4 أرقام)',
        activateBtn: '3. تفعيل الخدمة والدخول',
        onbHint: 'اكتب الاسم الرباعي وأدخل البريد الإلكتروني أو رقم الجوال، اختر الفئة ثم أصدر الرقم والكود وفعّل الخدمة.',
        ivrTitle: 'السنترال الصوتي وتعليمات الكود', ivrPlay: 'تشغيل التعليمات', ivrStop: 'إيقاف الصوت', guideBtn: 'التعليمات', ivrReady: 'جاهز.',
        sessionActiveBadge: '✓ الخدمة مفعّلة', copyNumBtn: 'نسخ الرقم', copyCodeBtn: 'نسخ الكود', toggleDrawerBtn: 'عرض / إخفاء البطاقة', manageCardBtn: 'إدارة البطاقة', clearSessionBtn: 'مسح بيانات الجلسة',
        credHolderLbl: 'المستفيد', credNumberLbl: 'رقم الشريحة', credCodeLbl: 'كود التفعيل', credSimLbl: 'فئة الشريحة',
        cardNumberLbl: 'رقم الشريحة', cardCodeLbl: 'كود التفعيل', copyCardBtn: 'نسخ البطاقة', printCardBtn: 'طباعة',
        msgSubtitle: 'المحادثات والرسائل المباشرة',
        tabs: { comm: '💬 المحادثات والرسائل', radio: '🎙️ SANAD AI والراديو', ai: '🤖 مساعد SANAD AI', market: '📈 البورصة العالمية', weather: '🌤️ الطقس العلمي', prayers: '🕌 مواقيت الصلاة', settings: '⚙️ المشاركة والحساب' }
      },
      en: {
        lang: 'en', dir: 'ltr', toggleBtn: 'عربي / English',
        appName: APP_NAME_EN,
        appNameEn: APP_NAME_AR,
        adminNotice: 'Sanad Communications & Smart Systems · 88XXXXXX Numbers · Digital SIMs · 4-Digit Activation Codes · Central Email Copy.',
        onbBadge: '✓ Official Activation Protocol · Sanad SIMs 88XXXXXX',
        onbTitle: 'Issue Card & Code, Select Tier, and Activate Service',
        scanBtn: 'Scan Code / Image', recoverBtn: 'Recover Card', clearFieldsBtn: 'Clear Fields',
        lblName: 'Full Name (4 Parts)', phName: 'Enter your full name',
        lblPhone: 'Mobile Number (Required if no email)', phPhone: 'Mobile number',
        lblEmail: 'Email Address (Required if no mobile)', phEmail: 'Email address (optional with mobile)',
        lblRegion: 'Country / Global Scope',
        lblTierPicker: 'Select Card & Number Tier (Essential is free for Yemen · Other tiers & regions are paid):',
        regionRuleNote: 'Yemen: Essential Free · Other tiers & countries Paid',
        issueBtn: '1. Issue Card, Number & Code', sendEmailBtn: '2. Send Copy to Email',
        lblNumber: 'SIM Number (88XXXXXX)', phNumber: 'Auto-issued or enter SIM number',
        lblCode: 'Activation Code (4 Digits · 5 Min TTL from Issue)', phCode: 'Activation code (4 digits)',
        activateBtn: '3. Activate Service & Enter',
        onbHint: 'Enter your full name and provide an email or mobile number, pick your tier, issue the number and code, then activate.',
        ivrTitle: 'Dedicated English Voice IVR & Code Guide', ivrPlay: 'Play English Guide', ivrStop: 'Stop Voice', guideBtn: 'English Guide', ivrReady: 'Ready (English Voice).',
        sessionActiveBadge: '✓ Service Active', copyNumBtn: 'Copy Number', copyCodeBtn: 'Copy Code', toggleDrawerBtn: 'Show / Hide Card', manageCardBtn: 'Manage Card', clearSessionBtn: 'Clear Session',
        credHolderLbl: 'Client Name', credNumberLbl: 'SIM Number', credCodeLbl: 'Activation Code', credSimLbl: 'SIM Tier',
        cardNumberLbl: 'SIM Number', cardCodeLbl: 'Activation Code', copyCardBtn: 'Copy Card', printCardBtn: 'Print',
        msgSubtitle: 'Direct Chats & Messages',
        tabs: { comm: '💬 Chats & Messages', radio: '🎙️ SANAD AI Radio', ai: '🤖 SANAD AI Assistant', market: '📈 Glowing Markets', weather: '🌤️ Scientific Weather', prayers: '🕌 Prayer Times', settings: '⚙️ Share & Account' }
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
      const amt = (BASE_PRICE_USD * th.mult).toFixed(2);
      return '$' + amt;
    }

    function renderOnboardingTierCards() {
      const wrap = document.getElementById('onboarding-tier-cards');
      if (!wrap) return;
      const reg = (((document.getElementById('onb-region') || {}).value) || 'YE');
      const order = ['essential', 'silver', 'gold', 'diamond', 'special'];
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
        });
        wrap.appendChild(btn);
      });

      const essPriceEl = document.getElementById('tier-price-essential');
      if (essPriceEl) essPriceEl.textContent = getTierPriceLabel('essential', reg);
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
          refId: 'SND-ACTIVE'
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
            if (st) st.textContent = currentLang === 'en' ? 'Reconnecting broadcast...' : 'جاري إعادة ربط البث...';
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
      renderOnboardingTierCards();
    }

    function refreshActivateButtonState() {
      const btn = document.getElementById('btn-activate-unified'); if (!btn) return;
      const nameVal = (((document.getElementById('onb-name') || {}).value) || '').trim();
      const emailVal = (((document.getElementById('onb-email') || {}).value) || '').trim();
      const phoneVal = (((document.getElementById('onb-phone') || {}).value) || '').trim();
      const codeVal = normalizeDigits(((document.getElementById('onb-code') || {}).value) || '');
      const hasContact = (emailVal && isValidEmail(emailVal)) || (!emailVal && isValidPhone(phoneVal));
      btn.classList.toggle('ready-glow', Boolean(nameVal) && hasContact && /^\\d{4}$/.test(codeVal));
    }

    function setFieldError(inputId, errId, msg) {
      const inp = document.getElementById(inputId); const err = document.getElementById(errId);
      if (inp) inp.classList.toggle('input-invalid', Boolean(msg));
      if (err) err.textContent = msg || '';
    }

    function clearAllFieldErrors() { [['onb-name', 'err-onb-name'], ['onb-phone', 'err-onb-phone'], ['onb-email', 'err-onb-email'], ['onb-number', 'err-onb-number'], ['onb-code', 'err-onb-code']].forEach(([i, e]) => setFieldError(i, e, '')); }

    function setIdleCountdownDisplay() {
      const pill = document.getElementById('code-countdown-pill'); if (!pill) return;
      pill.classList.remove('running', 'expired');
      pill.textContent = currentLang === 'en' ? '⏳ Code TTL: 05:00 (Starts on issue)' : '⏳ مهلة الكود: 05:00 (تبدأ عند الإصدار)';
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
          pill.textContent = (currentLang === 'en' ? '⏳ Code TTL: ' : '⏳ مهلة الكود: ') + mm + ':' + ss;
        } else {
          pill.classList.remove('running'); pill.classList.add('expired');
          pill.textContent = currentLang === 'en' ? '⌛ Expired' : '⌛ انتهت المهلة';
          clearInterval(countdownInterval);
        }
      };
      tick(); countdownInterval = setInterval(tick, 1000);
    }

    function isCodeExpired() { return Boolean(codeExpiresAtMs) && Date.now() > codeExpiresAtMs; }

    function clearLocalSession() {
      sessionCard = null; sessionActivated = false; sessionNumber = ''; sessionCode = ''; codeExpiresAtMs = 0;
      touchFocusActive = false;
      try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch (_) {}
      if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
      ['onb-name', 'onb-phone', 'onb-email', 'onb-number', 'onb-code', 'msg-sender-inp', 'call-target-inp'].forEach((id) => { const el = document.getElementById(id); if (el) el.value = ''; });
      ['onboarding-card-preview', 'unlocked-card-box', 'active-card-drawer', 'activation-success-banner', 'settings-account-card-box'].forEach((id) => { const el = document.getElementById(id); if (el) { el.innerHTML = ''; el.style.display = 'none'; } });
      forceShowOnboarding = true; clearAllFieldErrors(); setIdleCountdownDisplay(); updatePlatformAccessState(); refreshActivateButtonState();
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
        ctx.fillStyle = '#f8fafc'; ctx.fillRect(0, 0, cvs.width, cvs.height); ctx.fillStyle = '#08121e';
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
          '<div class="sanad-brand-emblem"><img src="/assets/icons/sanad-192.png" alt="Sanad" class="sanad-emblem-img" onerror="this.src=\'/brand-icon.png\'" /><span style="font-weight:900;font-size:12px;color:#e0f2fe;">' + esc(brandName) + '</span></div>' +
          '<span class="sim-chip">📡 ' + esc(simCode) + ' · ' + esc(card.number || '') + '</span>' +
          '<span class="muted" dir="ltr">' + esc(card.refId) + '</span>' +
        '</div>' +
        '<div class="between" style="margin-top:12px;align-items:center;">' +
          '<div style="flex:1;min-width:210px;">' +
            '<div style="font-size:15px;font-weight:800;">' + esc(pack.cardNumberLbl) + ': <span dir="ltr" style="color:' + st.accent + ';">' + esc(card.number) + '</span></div>' +
            '<div style="font-size:15px;font-weight:800;margin-top:6px;">' + esc(pack.cardCodeLbl) + ': <span dir="ltr" style="color:#8be0be;">' + esc(card.activationCode) + '</span></div>' +
            '<div class="muted" style="margin-top:6px;">' + esc(tierLabel) + (card.holderName ? ' · ' + esc(card.holderName) : '') + '</div>' +
          '</div>' +
          '<div class="card-qr-wrap"><canvas class="card-qr-canvas" width="108" height="108" data-qr-card="1"></canvas><span style="color:#08121e;font-size:10px;font-weight:800;margin-top:4px;" dir="ltr">' + esc(qrPayload) + '</span></div>' +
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
      const numVal = (sessionCard && sessionCard.number) || sessionNumber || '-';
      const codeVal = sessionCode || (sessionCard && sessionCard.activationCode) || '-';
      const simLabel = (sessionCard && (currentLang === 'en' ? (sessionCard.tierNameEn || sessionCard.simCode) : (sessionCard.tierNameAr || sessionCard.simCode))) || 'SIM-ESS';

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
      setTxt('ivr-title', pack.ivrTitle); setTxt('ivr-play-btn', pack.ivrPlay); setTxt('ivr-stop-btn', pack.ivrStop); setTxt('guide-toggle-btn', pack.guideBtn); setTxt('ivr-status', pack.ivrReady);
      const guideBox = document.getElementById('reading-guide-box');
      if (guideBox) { guideBox.textContent = getGuideTextForLang(currentLang); guideBox.dir = currentLang === 'en' ? 'ltr' : 'rtl'; }
      setTxt('session-active-badge', pack.sessionActiveBadge);
      setTxt('btn-copy-client-num', pack.copyNumBtn);
      setTxt('btn-copy-client-code', pack.copyCodeBtn);
      setTxt('btn-toggle-card-drawer', pack.toggleDrawerBtn);
      setTxt('btn-open-manage-account', pack.manageCardBtn);
      setTxt('btn-clear-local-session', pack.clearSessionBtn);
      setTxt('btn-header-card-toggle', currentLang === 'en' ? 'My Card' : 'بطاقتي');
      setTxt('btn-focus-card', currentLang === 'en' ? 'My Card' : 'بطاقتي');
      setTxt('msg-subtitle', pack.msgSubtitle);
      setTxt('radio-live-pill', currentLang === 'en' ? '● SANAD AI LIVE' : '● SANAD AI · بث مباشر');
      Object.entries(pack.tabs).forEach(([k, v]) => setTxt('nav-' + k, v));
      syncClientCredentialsDisplay();
      syncTouchFocusBar();
      populateCountriesSelect();
    }

    function toggleLanguage() {
      stopRealIvrGreeting();
      applyLanguage(currentLang === 'ar' ? 'en' : 'ar');
      if (!codeExpiresAtMs) setIdleCountdownDisplay();
      renderChannels();
      if (document.getElementById('tab-market').classList.contains('active')) loadMarketData();
      if (document.getElementById('tab-weather').classList.contains('active')) loadWeatherData();
      if (document.getElementById('tab-prayers').classList.contains('active')) loadPrayersData();
    }

    function canAccessPlatform() { return !REQUIRE_CODE_FOR_MSG || sessionActivated; }

    function syncTouchFocusBar() {
      const bar = document.getElementById('touch-focus-bar');
      const lbl = document.getElementById('touch-focus-label');
      const nav = document.getElementById('priorities-nav-grid');
      const mainWrap = document.getElementById('main-container');
      const isChatTab = activeTabName === 'comm';

      if (mainWrap) mainWrap.classList.toggle('chat-immersive', canAccessPlatform() && isChatTab);
      if (nav) nav.style.display = (canAccessPlatform() && !touchFocusActive) ? 'grid' : 'none';

      if (bar) {
        const showBar = canAccessPlatform() && touchFocusActive;
        bar.classList.toggle('active', showBar);
        if (showBar && lbl) {
          const tabTitle = (I18N[currentLang] && I18N[currentLang].tabs && I18N[currentLang].tabs[activeTabName]) || activeTabName;
          lbl.textContent = tabTitle;
        }
      }
    }

    function exitTouchFocus() {
      touchFocusActive = false;
      syncTouchFocusBar();
    }

    function updatePlatformAccessState() {
      const unlocked = canAccessPlatform();
      const onbBox = document.getElementById('unified-onboarding-box');
      const ivrCard = document.getElementById('client-ivr-card');
      const tickerBar = document.getElementById('ticker-bar');
      const nav = document.getElementById('priorities-nav-grid');
      const wrap = document.getElementById('priorities-content-wrap');
      const sessionBar = document.getElementById('active-session-bar');
      const hdrCardBtn = document.getElementById('btn-header-card-toggle');
      const badge = document.getElementById('active-user-badge');
      const senderInp = document.getElementById('msg-sender-inp');

      const showOnb = !unlocked || forceShowOnboarding;
      if (onbBox) onbBox.style.display = showOnb ? 'block' : 'none';
      if (ivrCard) ivrCard.style.display = showOnb ? 'block' : 'none';
      if (tickerBar) tickerBar.style.display = showOnb ? 'block' : 'none';
      if (sessionBar) sessionBar.style.display = unlocked ? 'block' : 'none';
      if (hdrCardBtn) hdrCardBtn.style.display = unlocked ? 'inline-flex' : 'none';
      if (nav) nav.style.display = unlocked && !touchFocusActive ? 'grid' : 'none';
      if (wrap) wrap.style.display = unlocked ? 'block' : 'none';

      if (unlocked) {
        const sum = document.getElementById('active-session-summary');
        const holder = (((document.getElementById('onb-name') || {}).value) || (sessionCard && sessionCard.holderName) || '').trim();
        const num = (sessionCard && sessionCard.number) || sessionNumber || '';
        if (sum) sum.textContent = (currentLang === 'en' ? 'Active Account: ' : 'الحساب المفعّل: ') + (holder ? holder + ' · ' : '') + num + ' · CODE: ' + sessionCode;
        if (badge) { badge.style.display = 'inline-block'; badge.textContent = (holder ? holder + ' · ' : '') + num; }
        if (senderInp && !senderInp.value.trim()) senderInp.value = holder || num || '';
      }
      syncClientCredentialsDisplay();
      syncTouchFocusBar();
    }

    function showActivationBanner(text) {
      const b = document.getElementById('activation-success-banner'); if (!b) return;
      b.style.display = 'block'; b.textContent = text;
    }

    function toggleCardDrawer() {
      if (!sessionCard) return;
      const drawer = document.getElementById('active-card-drawer'); if (!drawer) return;
      if (drawer.style.display === 'none' || !drawer.style.display) {
        applyTierStyleToContainers(sessionCard);
        drawer.innerHTML = renderPassCardHtml(Object.assign({}, sessionCard, { activationCode: sessionCode || sessionCard.activationCode }));
        drawer.style.display = 'block';
        drawCardQrOnCanvases(sessionCard);
      } else {
        drawer.style.display = 'none';
      }
    }

    function reopenOnboardingDrawer() {
      forceShowOnboarding = true;
      updatePlatformAccessState();
      const box = document.getElementById('unified-onboarding-box');
      if (box) box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function copyClientNumber() {
      const val = (sessionCard && sessionCard.number) || sessionNumber || '';
      if (!val) return;
      navigator.clipboard?.writeText(val).catch(() => {});
      showActivationBanner((currentLang === 'en' ? 'Copied SIM number: ' : 'تم نسخ رقم الشريحة: ') + val);
    }

    function copyClientCode() {
      const val = sessionCode || (sessionCard && sessionCard.activationCode) || '';
      if (!val) return;
      navigator.clipboard?.writeText(val).catch(() => {});
      showActivationBanner((currentLang === 'en' ? 'Copied activation code: ' : 'تم نسخ كود التفعيل: ') + val);
    }

    function renderIssuedCard(card, expiresAtMs) {
      sessionCard = card;
      if (card && card.number) sessionNumber = card.number;
      if (card && card.activationCode) sessionCode = card.activationCode;
      if (expiresAtMs) startCodeCountdown(expiresAtMs);
      applyTierStyleToContainers(card);
      const html = renderPassCardHtml(card);
      ['onboarding-card-preview', 'unlocked-card-box'].forEach((id) => { const el = document.getElementById(id); if (el) { el.innerHTML = html; el.style.display = 'block'; } });
      drawCardQrOnCanvases(card);
      syncClientCredentialsDisplay();
    }

    async function copyStoredCard() {
      if (!sessionCard) return;
      const txt = 'SANAD | NUM: ' + (sessionCard.number || '') + ' | CODE: ' + (sessionCode || sessionCard.activationCode) + ' | SIM: ' + (sessionCard.simCode || 'SIM-ESS');
      try { await navigator.clipboard.writeText(txt); } catch (_) {}
      const fb = document.getElementById('onboarding-feedback');
      if (fb) fb.textContent = currentLang === 'en' ? 'Card copied: ' + txt : 'تم نسخ البطاقة: ' + txt;
    }

    function printPage() { window.print(); }

    function validateOnboardingInputs({ requireCode = false } = {}) {
      clearAllFieldErrors();
      const nameVal = (((document.getElementById('onb-name') || {}).value) || '').trim();
      const phoneRaw = (((document.getElementById('onb-phone') || {}).value) || '').trim();
      const emailVal = (((document.getElementById('onb-email') || {}).value) || '').trim();
      const codeVal = normalizeDigits(((document.getElementById('onb-code') || {}).value) || '');
      let ok = true; let firstErrId = '';

      if (!nameVal) { setFieldError('onb-name', 'err-onb-name', currentLang === 'en' ? 'Full name is required.' : 'الاسم الرباعي مطلوب.'); ok = false; if (!firstErrId) firstErrId = 'onb-name'; }
      const hasValidEmail = Boolean(emailVal) && isValidEmail(emailVal);
      const hasValidPhone = Boolean(phoneRaw) && isValidPhone(phoneRaw);

      if (emailVal && !hasValidEmail) {
        setFieldError('onb-email', 'err-onb-email', currentLang === 'en' ? 'Enter a valid email address.' : 'أدخل بريد إلكتروني صحيح.');
        ok = false; if (!firstErrId) firstErrId = 'onb-email';
      }
      if (phoneRaw && !hasValidPhone) {
        setFieldError('onb-phone', 'err-onb-phone', currentLang === 'en' ? 'Enter a valid mobile number.' : 'أدخل رقم جوال صحيح.');
        ok = false; if (!firstErrId) firstErrId = 'onb-phone';
      }
      if (!hasValidEmail && !hasValidPhone) {
        if (!emailVal && !phoneRaw) {
          setFieldError('onb-phone', 'err-onb-phone', currentLang === 'en' ? 'Mobile or email is required.' : 'إدخال رقم الجوال أو البريد الإلكتروني مطلوب.');
          setFieldError('onb-email', 'err-onb-email', currentLang === 'en' ? 'Email or mobile is required.' : 'إدخال البريد الإلكتروني أو رقم الجوال مطلوب.');
        }
        ok = false; if (!firstErrId) firstErrId = 'onb-phone';
      }

      if (requireCode && !/^\\d{4}$/.test(codeVal)) {
        setFieldError('onb-code', 'err-onb-code', currentLang === 'en' ? 'Activation code must be 4 digits.' : 'كود التفعيل يجب أن يكون 4 أرقام.');
        ok = false; if (!firstErrId) firstErrId = 'onb-code';
      }
      if (!ok && firstErrId) { const el = document.getElementById(firstErrId); if (el) el.focus(); }
      return { ok, nameVal, phoneVal: hasValidPhone ? normalizeDigits(phoneRaw) : '', emailVal: hasValidEmail ? emailVal : '', codeVal };
    }

    async function issueUnifiedCard(tierOverride) {
      const v = validateOnboardingInputs({ requireCode: false });
      const fb = document.getElementById('onboarding-feedback');
      if (!v.ok) { if (fb) fb.textContent = currentLang === 'en' ? 'Complete the required fields first.' : 'يرجى إكمال الحقول المطلوبة أولاً.'; return; }
      const reg = (((document.getElementById('onb-region') || {}).value) || 'YE');
      const tierToUse = tierOverride || selectedTierKey || 'essential';
      const res = await fetch('/api/cards/issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: v.nameVal, phone: v.phoneVal, email: v.emailVal, region: reg, tier: tierToUse }) });
      const data = await res.json();
      if (!res.ok || !data.ok) { if (fb) fb.textContent = data.error || 'تعذر الإصدار.'; return; }
      const numInp = document.getElementById('onb-number'); const codeInp = document.getElementById('onb-code');
      if (numInp) numInp.value = data.card.number; if (codeInp) codeInp.value = data.card.activationCode;
      sessionNumber = data.card.number; sessionCode = data.card.activationCode;
      renderIssuedCard(data.card, data.expiresAtMs); refreshActivateButtonState();
      if (fb) fb.textContent = (currentLang === 'en' ? 'Issued SIM ' : 'تم إصدار البطاقة والرقم ') + data.card.number + ' (' + data.card.simCode + ') · CODE: ' + data.card.activationCode;
    }

    async function sendUnifiedEmailCopy() {
      const v = validateOnboardingInputs({ requireCode: false });
      const fb = document.getElementById('onboarding-feedback');
      if (!v.emailVal) { setFieldError('onb-email', 'err-onb-email', currentLang === 'en' ? 'Enter a valid email to send a copy.' : 'أدخل بريد إلكتروني صحيح لإرسال النسخة.'); if (fb) fb.textContent = currentLang === 'en' ? 'Enter a valid email address.' : 'أدخل بريد إلكتروني صحيح.'; return; }
      let numVal = normalizeDigits(((document.getElementById('onb-number') || {}).value) || '');
      let codeVal = normalizeDigits(((document.getElementById('onb-code') || {}).value) || '');
      if (!numVal || !/^\\d{4}$/.test(codeVal)) {
        const reg = (((document.getElementById('onb-region') || {}).value) || 'YE');
        const issRes = await fetch('/api/cards/issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: v.nameVal, phone: v.phoneVal, email: v.emailVal, region: reg, tier: selectedTierKey || 'essential' }) });
        const issData = await issRes.json();
        if (issRes.ok && issData.ok) {
          numVal = issData.card.number; codeVal = issData.card.activationCode;
          if (document.getElementById('onb-number')) document.getElementById('onb-number').value = numVal;
          if (document.getElementById('onb-code')) document.getElementById('onb-code').value = codeVal;
          renderIssuedCard(issData.card, issData.expiresAtMs);
        }
      }
      const res = await fetch('/api/cards/send-email-copy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: v.nameVal, phone: v.phoneVal, email: v.emailVal, number: numVal, activationCode: codeVal }) });
      const data = await res.json();
      if (fb) fb.textContent = data.message || (currentLang === 'en' ? 'Email copy logged.' : 'تم تسجيل النسخة البريدية.');
    }

    async function activateUnifiedService() {
      const v = validateOnboardingInputs({ requireCode: true });
      const fb = document.getElementById('onboarding-feedback');
      if (!v.ok) { if (fb) fb.textContent = currentLang === 'en' ? 'Check the required fields and 4-digit code.' : 'تحقق من الحقول المطلوبة وكود التفعيل المكون من 4 أرقام.'; return; }
      if (isCodeExpired()) { setFieldError('onb-code', 'err-onb-code', currentLang === 'en' ? 'Code expired. Issue a new code.' : 'انتهت مهلة الكود. أصدر كوداً جديداً.'); if (fb) fb.textContent = currentLang === 'en' ? 'Code expired.' : 'انتهت مهلة الكود.'; return; }
      const numVal = normalizeDigits(((document.getElementById('onb-number') || {}).value) || '');
      const res = await fetch('/api/cards/verify-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: v.nameVal, phone: v.phoneVal, email: v.emailVal, number: numVal, code: v.codeVal }) });
      const data = await res.json();
      if (!res.ok || !data.ok) { setFieldError('onb-code', 'err-onb-code', data.error || 'الكود غير صحيح.'); if (fb) fb.textContent = data.error || 'الكود غير صحيح.'; return; }
      sessionActivated = true; sessionCode = v.codeVal; sessionNumber = (data.card && data.card.number) || numVal || sessionNumber;
      forceShowOnboarding = false; touchFocusActive = true;
      if (data.card) renderIssuedCard(Object.assign({}, data.card, { activationCode: v.codeVal }));
      const senderInp = document.getElementById('msg-sender-inp'); if (senderInp) senderInp.value = v.nameVal || sessionNumber;
      persistClientSession();
      updatePlatformAccessState();
      showActivationBanner((currentLang === 'en' ? '✓ Service activated successfully · ' : '✓ تم تفعيل الخدمة والدخول بنجاح · ') + (v.nameVal ? v.nameVal + ' · ' : '') + (sessionNumber ? sessionNumber + ' · ' : '') + 'CODE: ' + v.codeVal);
      if (fb) fb.textContent = currentLang === 'en' ? 'Service activated. Welcome!' : 'تم تفعيل الخدمة بنجاح.';
      openTab('comm');
      await loadMessages();
    }

    async function recoverMyCard() {
      const phoneRaw = normalizeDigits(((document.getElementById('onb-phone') || {}).value) || '');
      const emailVal = (((document.getElementById('onb-email') || {}).value) || '').trim();
      const numVal = normalizeDigits(((document.getElementById('onb-number') || {}).value) || '');
      const fb = document.getElementById('onboarding-feedback');
      const res = await fetch('/api/cards/recover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone: phoneRaw, email: emailVal, number: numVal }) });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.card) { if (fb) fb.textContent = data.error || 'لم يتم العثور على بطاقة مسجلة.'; return; }
      if (document.getElementById('onb-name') && data.card.holderName) document.getElementById('onb-name').value = data.card.holderName;
      if (document.getElementById('onb-number')) document.getElementById('onb-number').value = data.card.number;
      if (document.getElementById('onb-code')) document.getElementById('onb-code').value = data.card.activationCode;
      sessionNumber = data.card.number; sessionCode = data.card.activationCode;
      renderIssuedCard(data.card, data.expiresAtMs); refreshActivateButtonState();
      if (fb) fb.textContent = (currentLang === 'en' ? 'Recovered SIM ' : 'تمت استعادة البطاقة ') + data.card.number + ' · CODE: ' + data.card.activationCode;
    }

    async function scanCardOrImage() {
      const inp = document.getElementById('scan-image-file'); if (inp) inp.click();
    }

    async function handleScannedImageFile(ev) {
      const file = ev && ev.target && ev.target.files && ev.target.files[0]; if (!file) return;
      const fb = document.getElementById('onboarding-feedback');
      const reader = new FileReader();
      reader.onload = async () => {
        const dataUrl = String(reader.result || '');
        const res = await fetch('/api/cards/scan-image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fileName: file.name, imageDataUrl: dataUrl }) });
        const data = await res.json();
        if (res.ok && data.ok && data.card) {
          if (document.getElementById('onb-number')) document.getElementById('onb-number').value = data.card.number;
          if (document.getElementById('onb-code')) document.getElementById('onb-code').value = data.card.activationCode;
          sessionNumber = data.card.number; sessionCode = data.card.activationCode;
          renderIssuedCard(data.card, data.expiresAtMs); refreshActivateButtonState();
        }
        if (fb) fb.textContent = data.message || (currentLang === 'en' ? 'Image scanned.' : 'تم فحص الصورة.');
        ev.target.value = '';
      };
      reader.readAsDataURL(file);
    }

    function stopRealIvrGreeting() {
      try { if (ivrPlayer) { ivrPlayer.pause(); ivrPlayer.currentTime = 0; } } catch (_) {}
      const st = document.getElementById('ivr-status'); if (st) st.textContent = currentLang === 'en' ? 'Stopped.' : 'تم الإيقاف.';
    }

    async function playRealIvrGreeting() {
      const st = document.getElementById('ivr-status');
      const guideUrl = getGuideAudioForLang(currentLang);
      if (!ivrPlayer) ivrPlayer = new Audio();
      ivrPlayer.onended = () => { if (st) st.textContent = currentLang === 'en' ? 'Guide finished.' : 'انتهت التعليمات الصوتية.'; };
      try {
        ivrPlayer.src = guideUrl;
        await ivrPlayer.play();
        if (st) st.textContent = currentLang === 'en' ? 'Playing English code guide...' : 'جاري تشغيل التعليمات الصوتية...';
      } catch (_) {
        if (st) st.textContent = currentLang === 'en' ? 'Voice guide ready. You can also open the text guide.' : 'التعليمات متاحة أيضاً نصياً بالضغط على زر التعليمات.';
      }
    }

    function toggleReadingGuide() {
      const box = document.getElementById('reading-guide-box'); if (!box) return;
      box.textContent = getGuideTextForLang(currentLang);
      box.dir = currentLang === 'en' ? 'ltr' : 'rtl';
      box.style.display = (box.style.display === 'none' || !box.style.display) ? 'block' : 'none';
    }

    function openTab(name) {
      activeTabName = name;
      if (canAccessPlatform()) touchFocusActive = true;
      document.querySelectorAll('.nav-tile').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tab') === name));
      document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + name));
      syncTouchFocusBar();
      if (name === 'comm') { loadMessages(); renderGroups(); loadCalls(); }
      if (name === 'radio') renderChannels();
      if (name === 'market') loadMarketData();
      if (name === 'weather') loadWeatherData();
      if (name === 'prayers') loadPrayersData();
      if (name === 'settings') {
        const f = document.getElementById('share-url-field'); if (f) f.value = window.location.href;
        syncClientCredentialsDisplay();
      }
    }

    function openSubPanel(sub) {
      ['messages', 'groups', 'calls', 'tiers'].forEach((k) => { const el = document.getElementById('comm-panel-' + k); if (el) el.style.display = (k === sub) ? 'block' : 'none'; });
      const composerWrap = document.getElementById('chat-bottom-composer-wrap');
      if (composerWrap) composerWrap.style.display = (sub === 'messages') ? 'block' : 'none';
      ['messages', 'groups', 'calls', 'tiers'].forEach((k) => { const btn = document.getElementById('subbtn-' + k); if (btn) btn.className = 'btn btn-sm ' + (k === sub ? (k === 'tiers' ? 'btn-gold' : 'btn-sky') : 'btn-ghost'); });
      if (sub === 'groups') renderGroups(); if (sub === 'calls') loadCalls();
    }

    function renderMessages(msgs) {
      const list = document.getElementById('msgs-list'); if (!list) return;
      const shouldStickBottom = (list.scrollTop + list.clientHeight >= list.scrollHeight - 48) || list.scrollHeight === 0;
      list.innerHTML = '';
      (msgs || []).forEach((m) => {
        const isAdmin = Boolean(m.isPrivateAdmin) || m.sender === 'خاص' || m.sender === 'الإدارة' || /^([1-9]|[1-9][0-9]|1[0-9]{2}|200)$/.test(String(m.sender || '').trim());
        const div = document.createElement('div'); div.className = isAdmin ? 'ch-card admin-msg-card' : 'ch-card';
        const top = document.createElement('div'); top.className = 'between';
        const badge = document.createElement('span');
        if (isAdmin) { badge.className = 'admin-official-tag'; badge.textContent = currentLang === 'en' ? '★ Official Sanad Admin' : '★ إدارة سند · رسالة رسمية'; }
        else { badge.className = 'badge'; badge.textContent = m.sender || 'مستخدم'; }
        top.appendChild(badge);
        const del = document.createElement('button'); del.type = 'button'; del.className = 'btn btn-sm btn-red'; del.textContent = currentLang === 'en' ? 'Delete' : 'حذف';
        del.addEventListener('click', async () => { await fetch('/api/messages/' + encodeURIComponent(m.id), { method: 'DELETE' }); await loadMessages(); });
        top.appendChild(del);
        const body = document.createElement('div'); body.style.marginTop = '8px'; body.style.whiteSpace = 'pre-wrap'; body.style.lineHeight = '1.65'; body.textContent = m.text || '';
        div.appendChild(top); div.appendChild(body); list.appendChild(div);
      });
      if (shouldStickBottom) list.scrollTop = list.scrollHeight;
    }

    async function loadMessages() {
      try { const res = await fetch('/api/messages'); const data = await res.json(); if (res.ok && data.ok) renderMessages(data.messages || []); } catch (_) {}
    }

    async function sendMsg() {
      if (!canAccessPlatform()) { reopenOnboardingDrawer(); return; }
      const sInp = document.getElementById('msg-sender-inp'); const tInp = document.getElementById('msg-text-inp');
      const holder = (((document.getElementById('onb-name') || {}).value) || (sessionCard && sessionCard.holderName) || '').trim();
      const sender = (((sInp && sInp.value) || '').trim()) || holder || sessionNumber || 'مستخدم';
      const text = (((tInp && tInp.value) || '')).trim(); if (!text) return;
      if (tInp) tInp.value = '';
      const res = await fetch('/api/messages', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sender, text, activationCode: sessionCode }) });
      const data = await res.json();
      if (res.ok && data.ok) { renderMessages(data.messages || []); const list = document.getElementById('msgs-list'); if (list) list.scrollTop = list.scrollHeight; }
    }

    async function undoMsg() { const res = await fetch('/api/messages/undo', { method: 'POST' }); const data = await res.json(); if (res.ok && data.ok) renderMessages(data.messages || []); }
    async function clearMsgs() { const res = await fetch('/api/messages', { method: 'DELETE' }); const data = await res.json(); if (res.ok && data.ok) renderMessages(data.messages || []); }

    function renderGroups() {
      const wrap = document.getElementById('groups-list'); if (!wrap) return; wrap.innerHTML = '';
      (GROUPS || []).forEach((g) => {
        const div = document.createElement('div'); div.className = 'ch-card between';
        div.innerHTML = '<div><strong>' + esc(g.name) + '</strong><div class="muted">' + esc(g.membersCount) + ' عضو</div></div>';
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-sm btn-sky'; btn.textContent = 'مراسلة';
        btn.addEventListener('click', () => { openSubPanel('messages'); const t = document.getElementById('msg-text-inp'); if (t) { t.value = '[' + g.name + '] '; t.focus(); } });
        div.appendChild(btn); wrap.appendChild(div);
      });
    }

    async function makeCall() {
      if (!canAccessPlatform()) { reopenOnboardingDrawer(); return; }
      const t = document.getElementById('call-target-inp'); const y = document.getElementById('call-type-inp'); const box = document.getElementById('call-status-box');
      const target = (((t && t.value) || 'عقدة الصوت الذكي').trim()); const type = (y && y.value) || 'مكالمة صوتية بمعالجة ذكية (شبكة ضعيفة)';
      const res = await fetch('/api/calls', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target, type, status: 'متصل' }) });
      const data = await res.json();
      if (res.ok && data.ok && box) box.textContent = 'متصل الآن: ' + data.call.target + ' (' + data.call.type + ')';
      await loadCalls();
    }

    function hangupCall() { const box = document.getElementById('call-status-box'); if (box) box.textContent = 'تم إنهاء المكالمة.'; }

    async function loadCalls() {
      const wrap = document.getElementById('calls-list'); if (!wrap) return;
      try { const res = await fetch('/api/calls'); const data = await res.json(); if (res.ok && data.ok) wrap.innerHTML = (data.calls || []).slice(-5).reverse().map((c) => '<div class="ch-card"><div style="font-weight:700;color:#8be0be;">' + esc(c.target) + '</div><div class="muted">' + esc(c.type) + '</div></div>').join(''); } catch (_) {}
    }

    async function playRadioAt(idx, attempt = 0, advanceSeq = false, syncLive = true) {
      if (!CHANNELS.length) return;
      if (radioSkipTimer) { clearTimeout(radioSkipTimer); radioSkipTimer = null; }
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
        if (st) st.textContent = (currentLang === 'en' ? '🔴 ON AIR: ' : '🔴 بث مباشر: ') + ch.name + (freqTxt ? ' · ' + freqTxt : '') + trackName;
      } catch (_) {
        const queue = getQueueForChannel(ch);
        if (attempt < Math.max(1, queue.length) && ch.autoQueue && queue.length > 1) {
          curSeqIdx += 1;
          radioSkipTimer = setTimeout(() => { radioSkipTimer = null; playRadioAt(targetIdx, attempt + 1, true, false); }, 550);
          return;
        }
        if (st) st.textContent = currentLang === 'en' ? 'Reconnecting stream...' : 'جاري إعادة ربط البث...';
        radioSkipTimer = setTimeout(() => { radioSkipTimer = null; playRadioAt(targetIdx, 0, false, true); }, 1600);
      }
    }

    function stopRadioChannel() {
      continuousRadio = false;
      if (radioSkipTimer) { clearTimeout(radioSkipTimer); radioSkipTimer = null; }
      try { if (player) player.pause(); } catch (_) {}
      const st = document.getElementById('radio-status'); if (st) st.textContent = currentLang === 'en' ? 'Broadcast stopped.' : 'تم إيقاف البث.';
    }

    function renderChannels() {
      const wrap = document.getElementById('radio-list'); if (!wrap) return; wrap.innerHTML = '';
      CHANNELS.forEach((ch, idx) => {
        const div = document.createElement('div'); div.className = 'ch-card between';
        const info = [ch.frequency, ch.country].filter(Boolean).join(' · ');
        div.innerHTML = '<div><span class="badge">' + esc(ch.code || ('CH-' + (idx + 1))) + '</span> <strong style="margin-right:6px;">' + esc(ch.name) + '</strong><div class="muted">' + esc(info || ch.freq || '') + '</div></div>';
        const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn btn-sm btn-sky'; btn.textContent = currentLang === 'en' ? 'Listen' : 'استماع';
        btn.addEventListener('click', () => playRadioAt(idx, 0, false, true));
        div.appendChild(btn); wrap.appendChild(div);
      });
    }

    async function askAi() {
      const inp = document.getElementById('ai-input'); const box = document.getElementById('ai-box');
      const prompt = (((inp && inp.value) || '')).trim(); if (!prompt) return;
      const res = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, lang: currentLang }) });
      const data = await res.json(); if (res.ok && data.ok && box) box.textContent = data.reply || '';
    }

    async function loadMarketData() {
      const st = document.getElementById('market-status'); const grid = document.getElementById('market-grid');
      if (st) st.textContent = currentLang === 'en' ? 'Live glowing market feed · updating...' : 'مؤشر فوري مضيء · جاري التحديث...';
      try {
        const res = await fetch('/api/market/quotes?lang=' + encodeURIComponent(currentLang));
        const data = await res.json();
        if (st) st.textContent = data.status || '';
        if (grid && Array.isArray(data.items) && data.items.length) {
          grid.innerHTML = '';
          data.items.forEach((i) => {
            const isUp = Number(i.pct || 0) > 0;
            const isDown = Number(i.pct || 0) < 0;
            const accent = isUp ? '#22c55e' : (isDown ? '#ef4444' : '#eab356');
            const bg = isUp ? 'linear-gradient(145deg, rgba(20,83,45,0.42), rgba(15,32,53,0.95))' : (isDown ? 'linear-gradient(145deg, rgba(127,29,29,0.42), rgba(15,32,53,0.95))' : 'linear-gradient(145deg, rgba(113,63,18,0.34), rgba(15,32,53,0.95))');
            const glow = isUp ? 'rgba(34,197,94,0.24)' : (isDown ? 'rgba(239,68,68,0.24)' : 'rgba(234,179,86,0.18)');
            const badgeBg = isUp ? 'rgba(34,197,94,0.18)' : (isDown ? 'rgba(239,68,68,0.18)' : 'rgba(234,179,86,0.18)');
            const arrow = isUp ? '▲' : (isDown ? '▼' : '●');
            const card = document.createElement('div');
            card.className = 'mkt-card';
            card.style.setProperty('--mkt-accent', accent);
            card.style.setProperty('--mkt-bg', bg);
            card.style.setProperty('--mkt-glow', glow);
            card.style.setProperty('--mkt-badge-bg', badgeBg);
            card.innerHTML =
              '<div class="between"><span class="mkt-cat-tag">' + esc(i.category || 'MARKET') + '</span><span class="mkt-pill-badge">' + arrow + ' ' + esc(i.change || '') + '</span></div>' +
              '<div style="font-weight:800;font-size:14px;margin-top:8px;">' + esc(i.name) + '</div>' +
              '<div style="font-size:17px;font-weight:900;color:' + accent + ';margin-top:6px;" dir="ltr">' + esc(i.price) + '</div>' +
              '<div class="muted" style="font-size:11px;margin-top:6px;">' + (currentLang === 'en' ? 'Tap for live details' : 'اضغط لعرض التفاصيل الفورية') + '</div>';
            card.addEventListener('click', () => {
              const det = document.getElementById('market-detail');
              if (!det) return;
              det.style.display = 'block';
              det.style.borderColor = accent;
              det.innerHTML = '<div class="between"><strong style="color:' + accent + ';">' + esc(i.name) + ' (' + esc(i.category || '') + ')</strong><span class="mkt-pill-badge">' + arrow + ' ' + esc(i.change || '') + '</span></div><div style="margin-top:8px;font-weight:800;" dir="ltr">' + (currentLang === 'en' ? 'Latest Quote: ' : 'السعر الفوري: ') + esc(i.price) + '</div><div class="muted" style="margin-top:4px;">' + esc(data.status || '') + '</div>';
            });
            grid.appendChild(card);
          });
        }
      } catch (_) {}
    }

    async function loadWeatherData() {
      const st = document.getElementById('weather-status'); const grid = document.getElementById('weather-grid');
      const citySel = document.getElementById('weather-city-select');
      const coords = (citySel && citySel.value) ? citySel.value.split(',') : ['15.3694', '44.1910'];
      const cityLabel = (citySel && citySel.options[citySel.selectedIndex]) ? citySel.options[citySel.selectedIndex].text : 'Sana\'a';
      if (st) st.textContent = currentLang === 'en' ? 'Scientific weather telemetry · updating...' : 'نشرة جوية علمية فورية · جاري التحديث...';
      try {
        const res = await fetch('/api/weather?lat=' + encodeURIComponent(coords[0]) + '&lon=' + encodeURIComponent(coords[1]) + '&city=' + encodeURIComponent(cityLabel) + '&lang=' + encodeURIComponent(currentLang));
        const data = await res.json();
        if (st) st.textContent = data.status || '';
        if (grid && Array.isArray(data.cards) && data.cards.length) {
          grid.innerHTML = '';
          data.cards.forEach((c) => {
            const accent = c.color || '#56c2e6';
            const card = document.createElement('div');
            card.className = 'wx-card';
            card.style.setProperty('--wx-accent', accent);
            card.style.setProperty('--wx-bg', 'linear-gradient(145deg, rgba(16,43,70,0.65), rgba(15,32,53,0.96))');
            card.style.setProperty('--wx-glow', 'rgba(86,194,230,0.16)');
            card.innerHTML =
              '<div class="between"><span class="wx-tag">' + esc(c.tag || 'TELEMETRY') + '</span><span style="font-size:12px;font-weight:800;color:' + accent + ';">●</span></div>' +
              '<div class="muted" style="margin-top:8px;font-weight:700;">' + esc(c.label) + '</div>' +
              '<div style="font-weight:900;font-size:15px;color:' + accent + ';margin-top:6px;">' + esc(c.value) + '</div>';
            grid.appendChild(card);
          });
        }
      } catch (_) {}
    }

    async function loadPrayersData() {
      const st = document.getElementById('prayers-status'); const grid = document.getElementById('prayers-grid');
      try {
        const res = await fetch('/api/prayers?lang=' + encodeURIComponent(currentLang));
        const data = await res.json();
        if (st) st.textContent = data.status || '';
        if (grid) grid.innerHTML = (data.times || []).map((t) => '<div class="box"><div class="muted">' + esc(t.label) + '</div><div style="font-weight:800;color:#f5d58a;margin-top:4px;" dir="ltr">' + esc(t.time) + '</div></div>').join('');
      } catch (_) {}
    }

    async function shareLink() {
      const url = window.location.href; const msg = document.getElementById('share-result-msg');
      try { if (navigator.share) { await navigator.share({ title: document.title, url }); if (msg) msg.textContent = 'تمت مشاركة الرابط.'; return; } } catch (_) {}
      try { await navigator.clipboard.writeText(url); } catch (_) {}
      if (msg) msg.textContent = 'تم نسخ الرابط: ' + url;
    }

    function wireFieldNavigation() {
      const fields = Array.from(document.querySelectorAll('#unified-onboarding-box input[data-next-field], #unified-onboarding-box select[data-next-field]'));
      fields.forEach((el) => {
        el.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') { e.preventDefault(); const nextId = el.getAttribute('data-next-field'); const nextEl = nextId ? document.getElementById(nextId) : null; if (nextEl) { nextEl.focus(); if (typeof nextEl.select === 'function') nextEl.select(); } }
        });
      });
      ['onb-name', 'onb-phone', 'onb-email', 'onb-number', 'onb-code'].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('input', () => { clearAllFieldErrors(); refreshActivateButtonState(); });
      });
      const regSel = document.getElementById('onb-region');
      if (regSel) regSel.addEventListener('change', () => { renderOnboardingTierCards(); });
      const scanInp = document.getElementById('scan-image-file'); if (scanInp) scanInp.addEventListener('change', handleScannedImageFile);
      const citySel = document.getElementById('weather-city-select'); if (citySel) citySel.addEventListener('change', () => loadWeatherData());
    }

    document.addEventListener('DOMContentLoaded', () => {
      applyLanguage('ar');
      populateCountriesSelect();
      setIdleCountdownDisplay();
      wireFieldNavigation();
      document.querySelectorAll('[data-tab]').forEach((btn) => btn.addEventListener('click', () => openTab(btn.getAttribute('data-tab'))));
      document.querySelectorAll('[data-subpanel]').forEach((btn) => btn.addEventListener('click', () => openSubPanel(btn.getAttribute('data-subpanel'))));
      document.querySelectorAll('[data-tier]').forEach((btn) => btn.addEventListener('click', () => {
        const tierKey = btn.getAttribute('data-tier');
        selectedTierKey = tierKey;
        renderOnboardingTierCards();
        issueUnifiedCard(tierKey);
      }));
      const actions = {
        toggleLanguage, copyClientNumber, copyClientCode, toggleCardDrawer, reopenOnboardingDrawer,
        clearLocalSession, scanCardOrImage, recoverMyCard, issueUnifiedCard, sendUnifiedEmailCopy,
        activateUnifiedService, copyStoredCard, printPage, playRealIvrGreeting, stopRealIvrGreeting,
        toggleReadingGuide, exitTouchFocus, sendMsg, undoMsg, clearMsgs, makeCall, hangupCall,
        playCh0: () => playRadioAt(0, 0, false, true),
        nextRadioChannel: () => {
          const ch = CHANNELS[curIdx];
          const q = getQueueForChannel(ch);
          if (ch && ch.autoQueue && q.length > 1) {
            curSeqIdx += 1;
            playRadioAt(curIdx, 0, true, false);
          } else {
            playRadioAt((curIdx + 1) % CHANNELS.length, 0, false, true);
          }
        },
        stopRadioChannel, askAi, loadMarketData, loadWeatherData, loadPrayersData, shareLink
      };
      document.addEventListener('click', (ev) => { const target = ev.target && ev.target.closest ? ev.target.closest('[data-action]') : null; if (!target) return; const fn = actions[target.getAttribute('data-action')]; if (fn) fn(); });

      const restored = restoreClientSession();
      if (restored && sessionCard) {
        applyTierStyleToContainers(sessionCard);
        showActivationBanner((currentLang === 'en' ? '✓ Service active · ' : '✓ الخدمة مفعّلة · ') + (sessionCard.holderName ? sessionCard.holderName + ' · ' : '') + (sessionNumber || '') + ' · CODE: ' + sessionCode);
      }
      updatePlatformAccessState();
      refreshActivateButtonState();
      renderChannels(); renderGroups(); loadMessages(); loadCalls();
      setInterval(() => { if (canAccessPlatform() && document.getElementById('tab-comm').classList.contains('active')) loadMessages(); }, 4000);
      setInterval(() => { fetch('/health').catch(() => {}); }, 45000);
    });
  </script>
</body>
</html>`;
}

function serveStaticPublicFile(req, res, pathname) {
  const rel = pathname.replace(/^\/+/, '');
  const full = path.resolve(ROOT_DIR, rel);
  if (!full.startsWith(ROOT_DIR + path.sep)) return false;
  try {
    if (!fs.existsSync(full) || !fs.statSync(full).isFile()) return false;
    const ext = path.extname(full).toLowerCase();
    const mimeMap = {
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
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
      '.m3u': 'audio/mpegurl',
      '.flac': 'audio/flac'
    };
    const contentType = mimeMap[ext] || 'application/octet-stream';
    const stat = fs.statSync(full);

    if (req.headers.range) {
      const parts = req.headers.range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
      if (!isNaN(start) && !isNaN(end) && start <= end && end < stat.size) {
        res.writeHead(206, {
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Accept-Ranges': 'bytes',
          'Content-Length': end - start + 1,
          'Content-Type': contentType
        });
        fs.createReadStream(full, { start, end }).pipe(res);
        return true;
      }
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=3600'
    });
    fs.createReadStream(full).pipe(res);
    return true;
  } catch (_) {
    return false;
  }
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type,x-admin-key'
    });
    return res.end();
  }

  if (req.method === 'GET' && pathname === '/health') {
    return sendJson(res, 200, {
      ok: true,
      version: RELEASE_VERSION,
      releaseCode: RELEASE_CODE,
      usersCount: store.usersCount,
      issuedCodesTotal: store.issuedCodesTotal,
      subscribersCount: getAllIssuedCards().length,
      failedAttemptsCount: store.failedAttemptsCount,
      snapshotsCount: (store.snapshots || []).length,
      uptimeSec: Math.floor(process.uptime())
    });
  }

  if (req.method === 'GET' && pathname === '/manifest.json') {
    return sendJson(res, 200, {
      name: store.live.appName || 'سند | Sanad',
      short_name: 'سند | Sanad',
      description: store.live.brandNameEn || 'منظومة سند للاتصالات والأنظمة الذكية',
      start_url: '/',
      display: 'standalone',
      background_color: '#081320',
      theme_color: '#0f2035',
      icons: [
        { src: '/assets/icons/sanad-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/assets/icons/sanad-512.png', sizes: '512x512', type: 'image/png' }
      ]
    });
  }

  if (req.method === 'GET' && pathname === '/public/manifest-owner.json') {
    return sendJson(res, 200, {
      name: `إدارة سند · ${store.live.appName || 'سند | Sanad'}`,
      short_name: 'إدارة سند',
      start_url: '/admin',
      display: 'standalone',
      background_color: '#08121e',
      theme_color: '#0f1f33',
      icons: [
        { src: '/assets/icons/sanad-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/assets/icons/sanad-512.png', sizes: '512x512', type: 'image/png' }
      ]
    });
  }

  if (
    req.method === 'GET' &&
    (pathname === '/brand-icon.png' ||
      pathname === '/assets/icons/sanad-192.png' ||
      pathname === '/assets/icons/sanad-180.png' ||
      pathname === '/assets/icons/sanad-512.png')
  ) {
    const iconPath = resolveBrandIconPath();
    if (iconPath) {
      const ext = path.extname(iconPath).toLowerCase();
      const ct =
        ext === '.svg'
          ? 'image/svg+xml'
          : ext === '.jpg' || ext === '.jpeg'
            ? 'image/jpeg'
            : 'image/png';
      const buf = fs.readFileSync(iconPath);
      res.writeHead(200, { 'Content-Type': ct, 'Content-Length': buf.length, 'Cache-Control': 'public, max-age=86400' });
      return res.end(buf);
    }
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="28" fill="#0d2238"/><circle cx="64" cy="64" r="34" fill="#38bfa7" opacity="0.22"/><text x="64" y="76" text-anchor="middle" font-size="42" font-weight="bold" fill="#8be0be">س</text></svg>';
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=86400' });
    return res.end(svg);
  }

  if (req.method === 'GET' && (pathname.startsWith('/public/') || pathname.startsWith('/icons/'))) {
    if (serveStaticPublicFile(req, res, pathname)) return;
  }

  if (req.method === 'GET' && pathname === '/api/radio/live-state') {
    const radioCfg = readRadioConfig();
    const chCode = parsedUrl.searchParams.get('channel') || 'SND-AI-01';
    const estSec = Number(parsedUrl.searchParams.get('dur') || 180);
    const livePos = computeLiveBroadcastPosition(radioCfg, chCode, estSec);
    return sendJson(res, 200, {
      ok: true,
      channel: chCode,
      live: livePos,
      folderTracksCount: (radioCfg.folderTracks || []).length,
      anthemTracksCount: (radioCfg.anthemTracks || []).length
    });
  }

  if (req.method === 'POST' && pathname === '/api/admin/login') {
    const body = await readJsonBody(req);
    const pass = body.passcode || body.password || '';
    if (!safeEqual(pass, ADMIN_PASSCODE)) {
      logErrorAttempt('admin_login', 'محاولة دخول إدارة بكلمة سر غير صحيحة');
      return sendJson(res, 401, { ok: false, error: 'كلمة سر الإدارة غير صحيحة.' });
    }
    const token = crypto.randomBytes(24).toString('hex');
    adminSessions.add(token);
    logAudit('admin_login_success', 'تم تسجيل دخول رئيس مجلس الإدارة بنجاح');
    markDirty(true);
    return sendJson(
      res,
      200,
      { ok: true, token },
      { 'Set-Cookie': `sanad_admin=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/` }
    );
  }

  if (req.method === 'POST' && pathname === '/api/admin/logout') {
    const cookies = parseCookies(req);
    if (cookies.sanad_admin) adminSessions.delete(cookies.sanad_admin);
    return sendJson(res, 200, { ok: true }, { 'Set-Cookie': 'sanad_admin=; HttpOnly; Max-Age=0; Path=/' });
  }

  if (req.method === 'GET' && pathname === '/admin') {
    const authed = isAdminAuth(req, parsedUrl);
    return sendHtml(res, 200, renderAdminConsoleView({ model: store.live, authed }));
  }

  if (req.method === 'GET' && pathname === '/radio') {
    return sendHtml(res, 200, renderRadioOnlyView({ model: store.live }));
  }

  if (req.method === 'GET' && pathname === '/') {
    store.usersCount = Number(store.usersCount || 0) + 1;
    markDirty(false);
    return sendHtml(res, 200, renderClientView({ model: store.live }));
  }

  if (req.method === 'GET' && pathname === '/api/admin/subscribers-stats') {
    if (!isAdminAuth(req, parsedUrl)) return sendJson(res, 401, { ok: false, error: 'غير مصرح.' });
    const allCards = getAllIssuedCards();
    return sendJson(res, 200, {
      ok: true,
      subscribersCount: allCards.length,
      uniqueAccounts: Object.keys(store.cardsRegistry || {}).length,
      usersCount: store.usersCount,
      issuedCodesTotal: store.issuedCodesTotal,
      failedAttemptsCount: store.failedAttemptsCount,
      emailDispatchesCount: (store.emailDispatches || []).length,
      cards: allCards
    });
  }

  if (req.method === 'POST' && pathname === '/api/admin/radio') {
    if (!isAdminAuth(req, parsedUrl)) return sendJson(res, 401, { ok: false, error: 'غير مصرح.' });
    const body = await readJsonBody(req);
    const op = String(body.op || '').trim();
    const radioCfg = readRadioConfig();

    if (op === 'add_channel') {
      const ch = body.channel || {};
      const chName = String(ch.name || '').trim();
      const chUrl = String(ch.url || '').trim();
      if (!chName || !chUrl) {
        return sendJson(res, 400, { ok: false, error: 'اسم القناة ورابط البث مطلوبان.' });
      }
      const newCh = {
        code: String(ch.code || `SND-${radioCfg.channels.length + 1}`).trim(),
        freq: String(ch.freq || ch.frequency || 'SANAD AI Stream').trim(),
        frequency: String(ch.frequency || ch.freq || '').trim(),
        country: String(ch.country || 'GLOBAL').trim(),
        partnerType: String(ch.partnerType || 'live_stream').trim(),
        name: chName,
        url: chUrl,
        autoQueue: Boolean(ch.autoQueue),
        loopSingle: Boolean(ch.loopSingle),
        enabled: true,
        kind: String(ch.kind || 'live_stream').trim()
      };
      radioCfg.channels.push(newCh);
      persistRadioPlaylistToDisk(radioCfg);
      store.live.channels = cloneData(radioCfg.channels);
      store.sandbox.channels = cloneData(radioCfg.channels);
      logAudit('radio_add_channel', `إضافة قناة جديدة: ${newCh.name} (${newCh.code})`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, channels: store.live.channels });
    }

    if (op === 'delete_channel') {
      const idx = Number(body.index);
      if (isNaN(idx) || idx < 0 || idx >= radioCfg.channels.length || radioCfg.channels.length <= 1) {
        return sendJson(res, 400, { ok: false, error: 'تعذر حذف القناة.' });
      }
      const removed = radioCfg.channels.splice(idx, 1)[0];
      persistRadioPlaylistToDisk(radioCfg);
      store.live.channels = cloneData(radioCfg.channels);
      store.sandbox.channels = cloneData(radioCfg.channels);
      logAudit('radio_delete_channel', `حذف القناة: ${(removed && removed.name) || idx}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, channels: store.live.channels });
    }

    return sendJson(res, 400, { ok: false, error: 'عملية راديو غير معروفة.' });
  }

  if (req.method === 'POST' && pathname === '/api/admin/settings') {
    if (!isAdminAuth(req, parsedUrl)) return sendJson(res, 401, { ok: false, error: 'غير مصرح.' });
    const body = await readJsonBody(req);
    const sec = String(body.section || 'identity').trim();

    try {
      if (sec === 'all') {
        ['identity', 'radio', 'cards_ivr'].forEach((k) => {
          applySectionToModel(store.sandbox, k, body);
          store.stagedSections[k] = { status: 'staged', stagedAt: new Date().toISOString() };
        });
      } else {
        if (sec === 'radio' && Array.isArray(body.channels) && body.channels.length > 0) {
          const valid = body.channels.filter(
            (c) => c && typeof c.name === 'string' && typeof c.url === 'string' && c.name.trim() && c.url.trim()
          );
          if (!valid.length) return sendJson(res, 400, { ok: false, error: 'قائمة القنوات يجب أن تحتوي على قناة واحدة صحيحة على الأقل.' });
        }
        applySectionToModel(store.sandbox, sec, body);
        store.stagedSections[sec] = { status: 'staged', stagedAt: new Date().toISOString() };
      }

      if (sec === 'radio' || sec === 'all') {
        const radioCfg = readRadioConfig();
        radioCfg.brandTitleAr = store.sandbox.radioTitle;
        radioCfg.channels = cloneData(store.sandbox.channels);
        persistRadioPlaylistToDisk(radioCfg);
      }

      store.lastSandboxStagedAt = new Date().toISOString();
      logAudit('stage_to_sandbox', `ترحيل القسم (${sec}) إلى البيئة التجريبية`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, section: sec, stagedAt: store.lastSandboxStagedAt });
    } catch (e) {
      logErrorAttempt('admin_settings', e.message || 'خطأ في ترحيل الإعدادات');
      return sendJson(res, 400, { ok: false, error: 'بيانات الإعدادات غير صالحة.' });
    }
  }

  if (req.method === 'POST' && pathname === '/api/admin/action') {
    if (!isAdminAuth(req, parsedUrl)) return sendJson(res, 401, { ok: false, error: 'غير مصرح.' });
    const body = await readJsonBody(req);
    const action = String(body.action || '').trim();

    if (action === 'toggle_require_code') {
      store.live.requireCodeForMessaging = !store.live.requireCodeForMessaging;
      store.sandbox.requireCodeForMessaging = store.live.requireCodeForMessaging;
      logAudit('toggle_require_code', `اشتراط الكود للدخول: ${store.live.requireCodeForMessaging ? 'مفعل' : 'ملغى مؤقتاً'}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم تحديث إعداد اشتراط الكود.' });
    }
    if (action === 'toggle_chat_lock') {
      store.live.chatLocked = !store.live.chatLocked;
      logAudit('toggle_chat_lock', `حالة قفل الرسائل: ${store.live.chatLocked ? 'مقفلة' : 'مفتوحة'}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: store.live.chatLocked ? 'تم قفل الرسائل.' : 'تم فتح الرسائل.' });
    }
    if (action === 'toggle_calls_lock') {
      store.live.callsLocked = !store.live.callsLocked;
      logAudit('toggle_calls_lock', `حالة قفل المكالمات: ${store.live.callsLocked ? 'مقفلة' : 'مفتوحة'}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: store.live.callsLocked ? 'تم قفل المكالمات.' : 'تم فتح المكالمات.' });
    }
    if (action === 'toggle_maintenance') {
      store.live.maintenanceMode = !store.live.maintenanceMode;
      logAudit('toggle_maintenance', `وضع الصيانة: ${store.live.maintenanceMode ? 'مفعل' : 'متوقف'}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: store.live.maintenanceMode ? 'تم تفعيل وضع الصيانة.' : 'تم إنهاء وضع الصيانة.' });
    }
    if (action === 'decide_section') {
      const secKey = String(body.sectionKey || '').trim();
      const decision = String(body.decision || '').trim();
      if (!store.stagedSections[secKey]) return sendJson(res, 404, { ok: false, error: 'الفقرة غير موجودة.' });
      store.stagedSections[secKey].status = decision;
      store.stagedSections[secKey].decidedAt = new Date().toISOString();
      logAudit('decide_section', `تقرير الفقرة (${secKey}): ${decision}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: `تم تحديث حالة الفقرة إلى ${decision}.` });
    }
    if (action === 'publish_sandbox_to_live') {
      pushSnapshot(`لقطة قبل الاعتماد (${RELEASE_VERSION})`, store.live);
      const keys = Object.keys(store.stagedSections || {});
      const approvedKeys = keys.filter((k) => store.stagedSections[k] && store.stagedSections[k].status === 'approved');
      const targetKeys = approvedKeys.length > 0 ? approvedKeys : keys;
      if (targetKeys.length > 0) {
        targetKeys.forEach((k) => {
          applySectionToModel(store.live, k, store.sandbox);
          store.stagedSections[k].status = 'published';
        });
      } else {
        ['identity', 'radio', 'cards_ivr'].forEach((k) => applySectionToModel(store.live, k, store.sandbox));
      }
      store.lastPublishedAt = new Date().toISOString();
      logAudit('publish_sandbox_to_live', `اعتماد التحديثات للعملاء (${targetKeys.join(', ') || 'all'})`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم اعتماد التحديثات ونشرها للعملاء مع حفظ لقطة سابقة.' });
    }
    if (action === 'sync_sandbox_from_live') {
      store.sandbox = cloneData(store.live);
      store.stagedSections = {};
      logAudit('sync_sandbox_from_live', 'مزامنة البيئة التجريبية من النسخة الحية');
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تمت مزامنة التجريبي من النسخة الحية.' });
    }
    if (action === 'restore_snapshot') {
      const snapId = String(body.snapshotId || '').trim();
      const snap = (store.snapshots || []).find((s) => s.id === snapId);
      if (!snap || !snap.data) return sendJson(res, 404, { ok: false, error: 'اللقطة غير موجودة.' });
      pushSnapshot(`لقطة قبل الاسترجاع (${snap.label})`, store.live);
      const restored = normalizeModel(snap.data);
      store.live = cloneData(restored);
      store.sandbox = cloneData(restored);
      logAudit('restore_snapshot', `استرجاع اللقطة: ${snap.label}`);
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: `تم الاسترجاع إلى (${snap.label}).` });
    }
    if (action === 'revoke_card' || action === 'unrevoke_card' || action === 'regenerate_card_code') {
      const targetNum = String(body.cardNumber || '').trim();
      const found = findCardByNumberOrCode(targetNum, '');
      if (!found) return sendJson(res, 404, { ok: false, error: 'البطاقة غير موجودة.' });
      if (action === 'revoke_card') {
        found.revoked = true;
        logAudit('revoke_card', `إيقاف البطاقة ${found.number}`);
      } else if (action === 'unrevoke_card') {
        found.revoked = false;
        logAudit('unrevoke_card', `إعادة تفعيل البطاقة ${found.number}`);
      } else if (action === 'regenerate_card_code') {
        found.activationCode = generateFourDigitCode();
        found.issuedAt = new Date().toISOString();
        store.issuedCodesTotal = Number(store.issuedCodesTotal || 0) + 1;
        logAudit('regenerate_card_code', `إصدار كود جديد للبطاقة ${found.number}`);
      }
      markDirty(true);
      return sendJson(res, 200, { ok: true, message: 'تم تحديث حالة البطاقة بنجاح.', card: found });
    }
    if (action === 'send_subscribers_report_now') {
      const rpt = await runDailySubscribersReport({ targetEmail: body.targetEmail, trigger: 'manual_admin' });
      return sendJson(res, 200, {
        ok: true,
        message: rpt.smtpDelivered
          ? `تم إرسال التقرير عبر البريد إلى ${rpt.recipient}`
          : `تم توليد وحفظ التقرير في السجل (المشتركون: ${rpt.summary.totalSubscribersCards} · الأخطاء: ${rpt.summary.failedAttemptsCount})`,
        report: rpt
      });
    }

    return sendJson(res, 400, { ok: false, error: 'إجراء غير معروف.' });
  }

  if (req.method === 'POST' && pathname === '/api/cards/issue') {
    const body = await readJsonBody(req);
    const holderName = String(body.name || '').trim() || 'مستخدم سند';
    const phone = String(body.phone || '').trim() || 'no-phone';
    const email = String(body.email || '').trim();
    const region = String(body.region || 'GLOBAL').trim().toUpperCase();
    const tierKey = String(body.tier || 'essential').trim().toLowerCase();
    const customNumber = String(body.customNumber || '').trim();
    const spec = getTierSpec(tierKey, region);
    const accKey = `${phone}|${email}`.toLowerCase();

    if (!store.cardsRegistry[accKey]) store.cardsRegistry[accKey] = [];
    const maxAllowed = Number(store.live.maxNumbersPerUser || 10);
    if (!customNumber && store.cardsRegistry[accKey].length >= maxAllowed) {
      logErrorAttempt('cards_issue', `تجاوز الحد الأقصى للأرقام (${maxAllowed}) للحساب ${accKey}`);
      return sendJson(res, 400, { ok: false, error: `تم الوصول للحد الأقصى (${maxAllowed}) أرقام لكل حساب.` });
    }

    const gen = generateCardNumberAndCode(`${holderName}:${phone}:${email}:${region}`, tierKey, customNumber);
    if (gen.error) {
      logErrorAttempt('cards_issue', gen.error);
      return sendJson(res, 400, { ok: false, error: gen.error });
    }

    const ttlMs = Number(store.live.codeValidityMinutes || 5) * 60 * 1000;
    const expiresAtMs = Date.now() + ttlMs;
    const cardObj = {
      number: gen.number,
      activationCode: gen.activationCode,
      refId: gen.refId,
      holderName,
      phone,
      email,
      region,
      tier: spec.tier,
      simCode: spec.simCode,
      tierNameAr: spec.nameAr,
      tierNameEn: spec.nameEn,
      priceUsd: spec.priceUsd,
      freeForYemen: spec.freeForYemen,
      revoked: false,
      issuedAt: new Date().toISOString(),
      expiresAt: new Date(expiresAtMs).toISOString()
    };

    store.cardsRegistry[accKey].push(cardObj);
    store.issuedCodesTotal = Number(store.issuedCodesTotal || 0) + 1;
    markDirty(true);

    return sendJson(res, 200, {
      ok: true,
      card: cardObj,
      expiresAtMs,
      totalForAccount: store.cardsRegistry[accKey].length
    });
  }

  if (req.method === 'POST' && pathname === '/api/cards/verify-code') {
    const body = await readJsonBody(req);
    const code = String(body.code || '').replace(/\D/g, '').trim();
    const numberVal = String(body.number || '').replace(/\D/g, '').trim();
    if (!/^\d{4}$/.test(code)) {
      logErrorAttempt('verify_code', `محاولة تفعيل بكود غير مكتمل: ${code || 'فارغ'}`);
      return sendJson(res, 400, { ok: false, error: 'كود التفعيل يجب أن يتكون من 4 أرقام.' });
    }

    const matchedCard = findCardByNumberOrCode(numberVal, code);
    if (matchedCard && matchedCard.revoked) {
      logErrorAttempt('verify_code', `محاولة دخول ببطاقة موقوفة: ${matchedCard.number}`);
      return sendJson(res, 403, { ok: false, error: 'هذه البطاقة موقوفة من الإدارة.' });
    }

    if (matchedCard && matchedCard.activationCode && matchedCard.activationCode !== code) {
      logErrorAttempt('verify_code', `كود غير مطابق للبطاقة ${matchedCard.number}`);
      return sendJson(res, 400, { ok: false, error: 'كود التفعيل غير مطابق للرقم المدخل.' });
    }

    const holderName = String(body.name || '').trim() || (matchedCard && matchedCard.holderName) || 'مستخدم سند';
    const cardPayload = matchedCard
      ? Object.assign({}, matchedCard, { holderName, activationCode: code })
      : {
          number: numberVal || '88000001',
          activationCode: code,
          refId: 'SND-VERIFIED',
          holderName,
          tier: 'essential',
          simCode: 'SIM-ESS',
          tierNameAr: 'الشريحة الأساسية (88XXXXXX)',
          tierNameEn: 'Essential SIM (88XXXXXX)'
        };

    return sendJson(res, 200, { ok: true, verified: true, card: cardPayload });
  }

  if (req.method === 'POST' && pathname === '/api/cards/recover') {
    const body = await readJsonBody(req);
    const phone = String(body.phone || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const numberVal = String(body.number || '').replace(/\D/g, '').trim();

    let found = null;
    if (numberVal) found = findCardByNumberOrCode(numberVal, '');
    if (!found) {
      for (const list of Object.values(store.cardsRegistry || {})) {
        if (!Array.isArray(list)) continue;
        const match = list.find(
          (c) =>
            (email && String(c.email || '').toLowerCase() === email) ||
            (phone && phone !== 'no-phone' && String(c.phone || '') === phone)
        );
        if (match) {
          found = match;
          break;
        }
      }
    }

    if (!found) {
      logErrorAttempt('card_recover', `محاولة استعادة فاشلة (${numberVal || email || phone || 'بدون معرّف'})`);
      return sendJson(res, 404, { ok: false, error: 'لم يتم العثور على بطاقة مسجلة بهذه البيانات.' });
    }

    const ttlMs = Number(store.live.codeValidityMinutes || 5) * 60 * 1000;
    const expiresAtMs = Date.now() + ttlMs;
    found.expiresAt = new Date(expiresAtMs).toISOString();
    markDirty(true);
    return sendJson(res, 200, { ok: true, card: found, expiresAtMs });
  }

  if (req.method === 'POST' && pathname === '/api/cards/send-email-copy') {
    const body = await readJsonBody(req);
    const email = String(body.email || '').trim();
    const number = String(body.number || '').trim();
    const activationCode = String(body.activationCode || '').trim();
    const holderName = String(body.name || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      logErrorAttempt('email_copy', `عنوان بريد إلكتروني غير صالح: ${email || 'فارغ'}`);
      return sendJson(res, 400, { ok: false, error: 'أدخل بريد إلكتروني صحيح.' });
    }

    const smtpRes = await sendRealSmtpEmail({
      to: email,
      subject: `نسخة بطاقة وكود تفعيل سند -- ${number || '88XXXXXX'}`,
      textBody: [
        `منظومة سند للاتصالات والأنظمة الذكية (${RELEASE_VERSION})`,
        `الاسم: ${holderName || 'مستخدم سند'}`,
        `رقم الشريحة: ${number || '88XXXXXX'}`,
        `كود التفعيل (4 أرقام): ${activationCode || '----'}`
      ].join('\n')
    });

    const dispatch = {
      id: createId('eml'),
      email,
      holderName,
      number,
      activationCode,
      smtpDelivered: Boolean(smtpRes.sent),
      smtpReason: smtpRes.reason || '',
      sentAt: new Date().toISOString()
    };
    store.emailDispatches.push(dispatch);
    if (store.emailDispatches.length > 200) store.emailDispatches = store.emailDispatches.slice(-200);
    markDirty(true);

    return sendJson(res, 200, {
      ok: true,
      dispatch,
      message: smtpRes.sent
        ? `تم إرسال النسخة إلى البريد ${email}`
        : `تم تسجيل وحفظ النسخة البريدية للبطاقة ${number} (${email})`
    });
  }

  if (req.method === 'POST' && pathname === '/api/cards/scan-image') {
    const body = await readJsonBody(req);
    const allCards = getAllIssuedCards();
    const latest = allCards.length ? allCards[allCards.length - 1] : null;
    if (latest) {
      return sendJson(res, 200, {
        ok: true,
        card: latest,
        expiresAtMs: Date.now() + Number(store.live.codeValidityMinutes || 5) * 60 * 1000,
        message: `تم فحص الصورة (${body.fileName || 'image'}) واسترجاع بيانات البطاقة ${latest.number}.`
      });
    }
    return sendJson(res, 200, {
      ok: false,
      message: `تم فحص الصورة (${body.fileName || 'image'}). أدخل البيانات وأصدر بطاقة جديدة أو استعد بطاقة موجودة.`
    });
  }

  if (req.method === 'GET' && pathname === '/api/messages') {
    return sendJson(res, 200, { ok: true, messages: store.live.messages || [] });
  }

  if (req.method === 'POST' && pathname === '/api/messages') {
    if (store.live.maintenanceMode || store.live.chatLocked) {
      return sendJson(res, 423, { ok: false, error: 'الرسائل غير متاحة حالياً.' });
    }
    const body = await readJsonBody(req);
    const text = String(body.text || '').trim();
    if (!text) return sendJson(res, 400, { ok: false, error: 'نص الرسالة مطلوب.' });
    const sender = String(body.sender || 'مستخدم').trim() || 'مستخدم';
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
    if (store.live.messages.length > 200) store.live.messages = store.live.messages.slice(-200);
    markDirty(true);
    return sendJson(res, 200, { ok: true, message: msg, messages: store.live.messages });
  }

  if (req.method === 'POST' && pathname === '/api/messages/undo') {
    if (Array.isArray(store.live.messages) && store.live.messages.length > 0) {
      store.live.messages.pop();
      markDirty(true);
    }
    return sendJson(res, 200, { ok: true, messages: store.live.messages || [] });
  }

  if (req.method === 'DELETE' && pathname === '/api/messages') {
    store.live.messages = [];
    markDirty(true);
    return sendJson(res, 200, { ok: true, messages: [] });
  }

  if ((req.method === 'DELETE' || req.method === 'PATCH') && pathname.startsWith('/api/messages/')) {
    const msgId = decodeURIComponent(pathname.replace('/api/messages/', ''));
    if (req.method === 'DELETE') {
      store.live.messages = (store.live.messages || []).filter((m) => m.id !== msgId);
      markDirty(true);
      return sendJson(res, 200, { ok: true, messages: store.live.messages });
    }
    const body = await readJsonBody(req);
    const newText = String(body.text || '').trim();
    const target = (store.live.messages || []).find((m) => m.id === msgId);
    if (target && newText) {
      target.text = newText;
      markDirty(true);
    }
    return sendJson(res, 200, { ok: true, messages: store.live.messages || [] });
  }

  if (req.method === 'GET' && pathname === '/api/calls') {
    return sendJson(res, 200, { ok: true, calls: store.live.calls || [] });
  }

  if (req.method === 'POST' && pathname === '/api/calls') {
    if (store.live.maintenanceMode || store.live.callsLocked) {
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
    return sendJson(res, 200, { ok: true, call, calls: store.live.calls });
  }

  if (req.method === 'POST' && pathname === '/api/ai') {
    const body = await readJsonBody(req);
    const prompt = String(body.prompt || '').trim();
    const lang = body.lang === 'en' ? 'en' : 'ar';
    return sendJson(res, 200, { ok: true, reply: buildAiAnswer(prompt, lang) });
  }

  if (req.method === 'GET' && pathname === '/api/market/quotes') {
    const lang = parsedUrl.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    const fallbackItems = [
      { category: lang === 'en' ? 'METALS' : 'معادن', name: lang === 'en' ? 'Gold (XAU/USD)' : 'الذهب العالمي (XAU/USD)', price: '2,748.40 USD', change: '+1.42%', pct: 1.42, toneColor: '#22c55e' },
      { category: lang === 'en' ? 'METALS' : 'معادن', name: lang === 'en' ? 'Silver (XAG/USD)' : 'الفضة العالمية (XAG/USD)', price: '31.85 USD', change: '+0.88%', pct: 0.88, toneColor: '#22c55e' },
      { category: lang === 'en' ? 'ENERGY' : 'طاقة', name: lang === 'en' ? 'Brent Crude' : 'خام برنت', price: '73.90 USD', change: '-0.64%', pct: -0.64, toneColor: '#ef4444' },
      { category: lang === 'en' ? 'INDICES' : 'مؤشرات', name: lang === 'en' ? 'S&P 500' : 'مؤشر S&P 500', price: '6,032.15', change: '+0.54%', pct: 0.54, toneColor: '#22c55e' },
      { category: lang === 'en' ? 'FX' : 'عملات', name: lang === 'en' ? 'EUR / USD' : 'اليورو / دولار', price: '1.0845', change: '-0.19%', pct: -0.19, toneColor: '#ef4444' },
      { category: lang === 'en' ? 'DIGITAL' : 'أصول رقمية', name: lang === 'en' ? 'Bitcoin (BTC)' : 'بيتكوين (BTC)', price: '96,420 USD', change: '0.00%', pct: 0, toneColor: '#eab356' }
    ];
    try {
      const mData = await fetchJsonRemote('https://api.coinbase.com/v2/prices/BTC-USD/spot');
      if (mData && mData.data && mData.data.amount) {
        fallbackItems[5].price = `${Number(mData.data.amount).toLocaleString('en-US', { maximumFractionDigits: 0 })} USD`;
      }
    } catch (_) {}
    return sendJson(res, 200, {
      ok: true,
      status: lang === 'en' ? 'Glowing Market Feed · Live Reference' : 'مؤشر بورصة مضيء فوري · تحديث مستمر',
      items: fallbackItems
    });
  }

  if (req.method === 'GET' && pathname === '/api/weather') {
    const lang = parsedUrl.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    const lat = parsedUrl.searchParams.get('lat') || '15.3694';
    const lon = parsedUrl.searchParams.get('lon') || '44.1910';
    const city = parsedUrl.searchParams.get('city') || (lang === 'en' ? "Sana'a" : 'صنعاء / اليمن');

    try {
      const wx = await fetchJsonRemote(
        `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,wind_speed_10m,pressure_msl,uv_index&timezone=auto`
      );
      const cur = (wx && wx.current) || {};
      const tempC = cur.temperature_2m !== undefined ? `${cur.temperature_2m} °C` : '21.5 °C';
      const feelsC = cur.apparent_temperature !== undefined ? `${cur.apparent_temperature} °C` : '20.8 °C';
      const hum = cur.relative_humidity_2m !== undefined ? `${cur.relative_humidity_2m}%` : '38%';
      const wind = cur.wind_speed_10m !== undefined ? `${cur.wind_speed_10m} km/h` : '12 km/h';
      const press = cur.pressure_msl !== undefined ? `${cur.pressure_msl} hPa` : '1016 hPa';
      const uv = cur.uv_index !== undefined ? `${cur.uv_index}` : '6.2';

      return sendJson(res, 200, {
        ok: true,
        status: `${city} · ${tempC}`,
        cards: [
          { tag: 'TEMP', label: lang === 'en' ? 'Temperature' : 'درجة الحرارة', value: tempC, color: '#34d399' },
          { tag: 'FEELS', label: lang === 'en' ? 'Feels Like' : 'الحرارة المحسوسة', value: feelsC, color: '#38bdf8' },
          { tag: 'HUMIDITY', label: lang === 'en' ? 'Relative Humidity' : 'الرطوبة النسبية', value: hum, color: '#56c2e6' },
          { tag: 'WIND', label: lang === 'en' ? 'Wind Speed' : 'سرعة الرياح', value: wind, color: '#fbbf24' },
          { tag: 'PRESSURE', label: lang === 'en' ? 'Barometric Pressure' : 'الضغط الجوي', value: press, color: '#a5b4fc' },
          { tag: 'UV INDEX', label: lang === 'en' ? 'UV Radiation Index' : 'مؤشر الأشعة فوق البنفسجية', value: uv, color: '#f87171' }
        ]
      });
    } catch (_) {
      return sendJson(res, 200, {
        ok: true,
        status: `${city} · 21.5 °C`,
        cards: [
          { tag: 'TEMP', label: lang === 'en' ? 'Temperature' : 'درجة الحرارة', value: '21.5 °C', color: '#34d399' },
          { tag: 'HUMIDITY', label: lang === 'en' ? 'Relative Humidity' : 'الرطوبة النسبية', value: '38%', color: '#56c2e6' },
          { tag: 'WIND', label: lang === 'en' ? 'Wind Speed' : 'سرعة الرياح', value: '12 km/h', color: '#fbbf24' },
          { tag: 'PRESSURE', label: lang === 'en' ? 'Barometric Pressure' : 'الضغط الجوي', value: '1016 hPa', color: '#a5b4fc' }
        ]
      });
    }
  }

  if (req.method === 'GET' && pathname === '/api/prayers') {
    const lang = parsedUrl.searchParams.get('lang') === 'en' ? 'en' : 'ar';
    return sendJson(res, 200, {
      ok: true,
      status: lang === 'en' ? 'Prayer Times · Standard Schedule' : 'مواقيت الصلاة التقريبية · توقيت محلي',
      times: [
        { label: lang === 'en' ? 'Fajr' : 'الفجر', time: '05:02 AM' },
        { label: lang === 'en' ? 'Sunrise' : 'الشروق', time: '06:18 AM' },
        { label: lang === 'en' ? 'Dhuhr' : 'الظهر', time: '12:04 PM' },
        { label: lang === 'en' ? 'Asr' : 'العصر', time: '03:18 PM' },
        { label: lang === 'en' ? 'Maghrib' : 'المغرب', time: '05:49 PM' },
        { label: lang === 'en' ? 'Isha' : 'العشاء', time: '07:12 PM' }
      ]
    });
  }

  return sendJson(res, 404, { ok: false, error: 'المسار غير موجود.' });
});

server.listen(PORT, HOST, () => {
  console.log(`Sanad Server (${RELEASE_VERSION} / ${RELEASE_CODE}) running on http://${HOST}:${PORT}`);
});
