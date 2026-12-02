const fs = require('fs');
const path = require('path');
const { DATA_DIR, STATE_FILE } = require('../config/settings');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const TIER_CATALOG = {
  ESS: { code: 'ESS', cardPrefix: 'SIM-ESS', label: 'القياسية الأساسية', priceUsd: 0, freeEligible: true },
  SLV: { code: 'SLV', cardPrefix: 'SIM-SLV', label: 'الفضية', priceUsd: 2.5, freeEligible: false },
  GLD: { code: 'GLD', cardPrefix: 'SIM-GLD', label: 'الذهبية', priceUsd: 5, freeEligible: false },
  DMD: { code: 'DMD', cardPrefix: 'SIM-DMD', label: 'الماسية والخاصة VIP', priceUsd: 10, freeEligible: false }
};

const defaultState = {
  cards: {
    '88100001': {
      cardNumber: '88100001',
      code: '1234',
      tier: 'ESS',
      priceUsd: 0,
      subscriberName: 'حساب تجريبي معتمد',
      activated: false,
      permanent: true,
      createdAt: '2026-12-02T00:00:00.000Z'
    }
  },
  sessions: {},
  dispatchLogs: [],
  messages: [
    {
      id: 'MSG-WELCOME-1',
      sender: 'منظومة سند',
      text: 'مرحباً بك في منظومة سند. رقمك الأساسي من الفئة القياسية (ESS) ثابت وجاهز.',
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
};

function loadState() {
  try {
    if (!fs.existsSync(STATE_FILE)) {
      fs.writeFileSync(STATE_FILE, JSON.stringify(defaultState, null, 2), 'utf8');
      return JSON.parse(JSON.stringify(defaultState));
    }
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw || '{}');
    return {
      cards: parsed.cards && typeof parsed.cards === 'object' ? parsed.cards : JSON.parse(JSON.stringify(defaultState.cards)),
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      dispatchLogs: Array.isArray(parsed.dispatchLogs) ? parsed.dispatchLogs : [],
      messages: Array.isArray(parsed.messages) && parsed.messages.length ? parsed.messages : JSON.parse(JSON.stringify(defaultState.messages)),
      radio: parsed.radio && typeof parsed.radio === 'object' ? parsed.radio : JSON.parse(JSON.stringify(defaultState.radio)),
      marketAndWeather:
        parsed.marketAndWeather && typeof parsed.marketAndWeather === 'object'
          ? parsed.marketAndWeather
          : JSON.parse(JSON.stringify(defaultState.marketAndWeather)),
      freeClaimsByEmail:
        parsed.freeClaimsByEmail && typeof parsed.freeClaimsByEmail === 'object' ? parsed.freeClaimsByEmail : {},
      freeClaimsByPhone:
        parsed.freeClaimsByPhone && typeof parsed.freeClaimsByPhone === 'object' ? parsed.freeClaimsByPhone : {},
      freeClaimsByDevice:
        parsed.freeClaimsByDevice && typeof parsed.freeClaimsByDevice === 'object' ? parsed.freeClaimsByDevice : {},
      paidOrders: Array.isArray(parsed.paidOrders) ? parsed.paidOrders : []
    };
  } catch (err) {
    console.error('[SANAD-STORE] Load fallback error:', err && err.message ? err.message : err);
    return JSON.parse(JSON.stringify(defaultState));
  }
}

const state = loadState();

function saveState() {
  try {
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('[SANAD-STORE] Save error:', err && err.message ? err.message : err);
  }
}

module.exports = {
  state,
  saveState,
  TIER_CATALOG
};
