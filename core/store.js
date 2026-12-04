'use strict';

const fs = require('fs');
const path = require('path');
const { DATA_DIR, STATE_FILE } = require('../config/settings');

function ensureDataDir() {
  if (DATA_DIR && !fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

ensureDataDir();

const TIER_CATALOG = Object.freeze({
  ESS: Object.freeze({
    code: 'ESS',
    numberPrefix: '88',
    numberLength: 8,
    activationCodeLength: 4,
    cardPrefix: 'SIM-ESS',
    label: 'القياسية الأساسية',
    priceUsd: 0,
    freeEligible: true
  }),
  SLV: Object.freeze({
    code: 'SLV',
    numberPrefix: '88',
    numberLength: 8,
    activationCodeLength: 4,
    cardPrefix: 'SIM-SLV',
    label: 'الفضية',
    priceUsd: 2.5,
    freeEligible: false
  }),
  GLD: Object.freeze({
    code: 'GLD',
    numberPrefix: '88',
    numberLength: 8,
    activationCodeLength: 4,
    cardPrefix: 'SIM-GLD',
    label: 'الذهبية',
    priceUsd: 5,
    freeEligible: false
  }),
  DMD: Object.freeze({
    code: 'DMD',
    numberPrefix: '88',
    numberLength: 8,
    activationCodeLength: 4,
    cardPrefix: 'SIM-DMD',
    label: 'الماسية والخاصة VIP',
    priceUsd: 10,
    freeEligible: false
  })
});

const DEFAULT_STATE = Object.freeze({
  cards: {
    '88100001': {
      cardNumber: '88100001',
      code: '1234',
      tier: 'ESS',
      tierLabel: 'القياسية الأساسية',
      countryCode: 'YE',
      countryName: 'اليمن',
      currency: 'USD',
      priceUsd: 0,
      subscriberName: 'حساب تجريبي معتمد',
      status: 'active',
      activated: false,
      permanent: true,
      createdAt: '2026-12-02T00:00:00.000Z'
    }
  },
  sessions: {},
  dispatchLogs: [],
  auditLog: [],
  messages: [
    {
      id: 'MSG-WELCOME-1',
      sender: 'منظومة سند',
      text: 'مرحباً بك في منظومة سند. رقمك الأساسي (8 أرقام) من الفئة القياسية (ESS) ثابت وجاهز، وكود التفعيل من 4 أرقام.',
      folder: 'inbox',
      createdAt: '2026-12-02T00:00:00.000Z'
    }
  ],
  radio: {
    stationName: 'راديو سند إف إم',
    streamTitle: 'البث المباشر -- منظومة سند'
  },
  marketAndWeather: {
    weather: 'أجواء مستقرة ومعتدلة',
    marketNote: 'الأسعار القياسية والخدمات الأساسية مستقرة',
    updatedAt: '2026-12-02T00:00:00.000Z'
  },
  // ضوابط منع تكرار الرقم المجاني (رقم واحد فقط مجاناً)
  freeClaimsByEmail: {},
  freeClaimsByPhone: {},
  freeClaimsByDevice: {},
  paidOrders: []
});

function cloneDefault(key) {
  return JSON.parse(JSON.stringify(DEFAULT_STATE[key]));
}

function isPlainObject(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function resolveObject(candidate, fallbackKey) {
  return isPlainObject(candidate) ? candidate : cloneDefault(fallbackKey);
}

function resolveArray(candidate, fallbackKey, allowEmpty = true) {
  if (Array.isArray(candidate) && (allowEmpty || candidate.length > 0)) {
    return candidate;
  }
  return cloneDefault(fallbackKey);
}

function loadState() {
  try {
    ensureDataDir();
    if (!fs.existsSync(STATE_FILE)) {
      const initial = JSON.parse(JSON.stringify(DEFAULT_STATE));
      fs.writeFileSync(STATE_FILE, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }

    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw || '{}');

    return {
      cards: resolveObject(parsed.cards, 'cards'),
      sessions: resolveObject(parsed.sessions, 'sessions'),
      dispatchLogs: resolveArray(parsed.dispatchLogs, 'dispatchLogs', true),
      auditLog: resolveArray(parsed.auditLog, 'auditLog', true),
      messages: resolveArray(parsed.messages, 'messages', false),
      radio: resolveObject(parsed.radio, 'radio'),
      marketAndWeather: resolveObject(parsed.marketAndWeather, 'marketAndWeather'),
      freeClaimsByEmail: resolveObject(parsed.freeClaimsByEmail, 'freeClaimsByEmail'),
      freeClaimsByPhone: resolveObject(parsed.freeClaimsByPhone, 'freeClaimsByPhone'),
      freeClaimsByDevice: resolveObject(parsed.freeClaimsByDevice, 'freeClaimsByDevice'),
      paidOrders: resolveArray(parsed.paidOrders, 'paidOrders', true)
    };
  } catch (err) {
    console.error('[SANAD-STORE] Load fallback error:', err && err.message ? err.message : err);
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }
}

const state = loadState();

function saveState() {
  try {
    ensureDataDir();
    const serialized = JSON.stringify(state, null, 2);
    const tempPath = `${STATE_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, serialized, 'utf8');
    fs.renameSync(tempPath, STATE_FILE);
  } catch (err) {
    console.error('[SANAD-STORE] Save error:', err && err.message ? err.message : err);
  }
}

module.exports = {
  state,
  saveState,
  TIER_CATALOG
};