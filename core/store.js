const fs = require('fs');
const { DATA_DIR, STATE_FILE } = require('../config/settings');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const defaultState = {
  cards: {
    '88100001': {
      cardNumber: '88100001',
      code: '12345678',
      subscriberName: 'مشترك تجريبي معتمد',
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
      sender: 'راديو سند / السنترال',
      text: 'أهلاً بكم في منظومة سند. بعد التفعيل يبقى حسابك مفعّلاً بشكل دائم وتصلك الإشعارات عبر القناة المختارة.',
      createdAt: '2026-12-02T00:00:00.000Z'
    }
  ],
  radio: {
    stationName: 'راديو سند إف إم',
    streamTitle: 'بث مباشر -- برنامج سند الصباحي والخدمات اليومية',
    status: 'live'
  },
  marketAndWeather: {
    updatedAt: '2026-12-02T22:30:00+03:00',
    weather: 'أجواء معتدلة وصافية في معظم المناطق مع نسائم لطيفة مساءً.',
    marketNote: 'متابعة أسعار الصرف والأسواق المحلية عبر المنظومة.'
  }
};

function cloneDefault() {
  return JSON.parse(JSON.stringify(defaultState));
}

function loadState() {
  try {
    if (!fs.existsSync(STATE_FILE)) {
      const initial = cloneDefault();
      fs.writeFileSync(STATE_FILE, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const raw = fs.readFileSync(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw || '{}');
    const base = cloneDefault();
    return {
      cards: parsed.cards && typeof parsed.cards === 'object' ? parsed.cards : base.cards,
      sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
      dispatchLogs: Array.isArray(parsed.dispatchLogs) ? parsed.dispatchLogs : [],
      messages: Array.isArray(parsed.messages) && parsed.messages.length ? parsed.messages : base.messages,
      radio: parsed.radio && typeof parsed.radio === 'object' ? { ...base.radio, ...parsed.radio } : base.radio,
      marketAndWeather:
        parsed.marketAndWeather && typeof parsed.marketAndWeather === 'object'
          ? { ...base.marketAndWeather, ...parsed.marketAndWeather }
          : base.marketAndWeather
    };
  } catch (err) {
    console.error('[SANAD-STORE] Load fallback:', err && err.message ? err.message : err);
    return cloneDefault();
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
  saveState
};
