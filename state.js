(() => {
  'use strict';

  const STATE_VERSION = '19.9.0';
  const STORAGE_KEY = 'sanad_v19_9_0_state';
  const LEGACY_KEYS = [
    'sanad_v9_state',
    'sanad897_state',
    'sanad896_state',
    'sanad895_state',
    'sanad891_state',
    'sanad88_state'
  ];

  function toAsciiDigits(val) {
    return String(val === undefined || val === null ? '' : val)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
  }

  function cleanId(raw) {
    if (!raw) return '';
    const s = toAsciiDigits(raw).trim();
    if (!s) return '';
    if (/^88\d{6}$/.test(s)) return s;
    if (s.startsWith('+')) {
      const digits = s.slice(1).replace(/[^0-9]/g, '');
      return digits ? `+${digits}` : '';
    }
    const digits = s.replace(/[^0-9]/g, '');
    if (digits.length >= 8) return `+${digits}`;
    return s.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
  }

  function computeBackoffMs(attempt = 1) {
    const safeAttempt = Math.max(1, Number(toAsciiDigits(attempt)) || 1);
    const delay = Math.min(15000, 600 * Math.pow(1.65, safeAttempt - 1));
    return Math.round(delay + Math.floor(Math.random() * 250));
  }

  function defaultState() {
    return {
      version: STATE_VERSION,
      activePane: 'chats',
      connectionState: 'connecting', // connected | connecting | reconnecting | offline
      lastSyncAt: 0,
      lastServerSyncCursor: 0,
      activeAccountId: '88100001',
      accounts: [
        {
          id: '88100001',
          name: 'حساب سند الأساسي',
          role: 'مشترك سند',
          segment: 'STANDARD',
          verified: true
        }
      ],
      selectedPeerId: '',
      selectedGroupId: 'grp-global',
      regionContext: {
        countryCode: 'YE',
        countryNameAr: 'اليمن',
        city: 'وادي العين / حضرموت'
      },
      radio: {
        stationName: 'راديو سند إف إم',
        streamTitle: 'البث الرئيسي لمنظومة سند',
        continuousLoop: true
      },
      marketAndWeather: {
        weather: 'أحوال جوية مستقرة',
        marketNote: '',
        updatedAt: null
      },
      contacts: [],
      groups: [
        {
          id: 'grp-support',
          name: 'الدعم والسنترال التلقائي',
          description: 'متابعة التحديثات وطلبات العملاء',
          members: ['88100001'],
          admins: ['88100001']
        },
        {
          id: 'grp-global',
          name: 'القناة العامة',
          description: 'التواصل العام والمجموعات',
          members: ['88100001'],
          admins: ['88100001']
        }
      ],
      messages: [],
      outbox: [],
      presence: {},
      unreadByPane: {
        chats: 0,
        groups: 0,
        accounts: 0,
        contacts: 0,
        calls: 0,
        ai: 0
      },
      aiHistory: [
        {
          role: 'assistant',
          text: 'أهلاً بك في مساعد سند AI (الإصدار 19.9.0). يمكنك طلب تلخيص محادثة، ترجمة فورية، أو صياغة رد واضح.',
          ts: Date.now()
        }
      ]
    };
  }

  function mergeWithDefault(parsed) {
    const def = defaultState();
    const merged = {
      ...def,
      ...(parsed || {}),
      version: STATE_VERSION,
      regionContext: {
        ...def.regionContext,
        ...(parsed?.regionContext && typeof parsed.regionContext === 'object'
          ? parsed.regionContext
          : {})
      },
      radio: {
        ...def.radio,
        ...(parsed?.radio && typeof parsed.radio === 'object' ? parsed.radio : {})
      },
      marketAndWeather: {
        ...def.marketAndWeather,
        ...(parsed?.marketAndWeather && typeof parsed.marketAndWeather === 'object'
          ? parsed.marketAndWeather
          : {})
      },
      accounts:
        Array.isArray(parsed?.accounts) && parsed.accounts.length
          ? parsed.accounts
          : def.accounts,
      contacts: Array.isArray(parsed?.contacts) ? parsed.contacts : def.contacts,
      groups:
        Array.isArray(parsed?.groups) && parsed.groups.length ? parsed.groups : def.groups,
      messages: Array.isArray(parsed?.messages) ? parsed.messages : def.messages,
      outbox: Array.isArray(parsed?.outbox) ? parsed.outbox : [],
      presence:
        parsed?.presence && typeof parsed.presence === 'object' ? parsed.presence : {},
      unreadByPane: { ...def.unreadByPane, ...(parsed?.unreadByPane || {}) },
      aiHistory:
        Array.isArray(parsed?.aiHistory) && parsed.aiHistory.length
          ? parsed.aiHistory
          : def.aiHistory
    };
    merged.activeAccountId = cleanId(merged.activeAccountId) || def.activeAccountId;
    if (!merged.accounts.some((a) => cleanId(a.id) === merged.activeAccountId)) {
      merged.accounts.unshift({
        id: merged.activeAccountId,
        name: `حساب ${merged.activeAccountId}`,
        role: 'مستخدم نشط',
        segment: 'STANDARD',
        verified: true
      });
    }
    return merged;
  }

  function loadInitialState() {
    if (typeof localStorage === 'undefined') {
      return defaultState();
    }
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        return mergeWithDefault(JSON.parse(raw));
      }
      for (const oldKey of LEGACY_KEYS) {
        const oldRaw = localStorage.getItem(oldKey);
        if (oldRaw) {
          const migrated = mergeWithDefault(JSON.parse(oldRaw));
          saveState(migrated);
          return migrated;
        }
      }
    } catch (_) {}
    const fresh = defaultState();
    saveState(fresh);
    return fresh;
  }

  let state = loadInitialState();
  const listeners = new Set();

  function saveState(next = state) {
    state = next;
    if (typeof localStorage === 'undefined') return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
  }

  function getState() {
    return state;
  }

  function cloneStateSafe(source) {
    if (typeof structuredClone === 'function') {
      try {
        return structuredClone(source);
      } catch (_) {}
    }
    return JSON.parse(JSON.stringify(source));
  }

  function setState(updater, reason = 'update') {
    const base = cloneStateSafe(state);
    const next = typeof updater === 'function' ? updater(base) : { ...base, ...updater };
    next.version = STATE_VERSION;
    saveState(next);
    for (const fn of listeners) {
      try {
        fn(state, reason);
      } catch (_) {}
    }
    return state;
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getActiveAccount() {
    const id = cleanId(state.activeAccountId);
    return state.accounts.find((a) => cleanId(a.id) === id) || state.accounts[0];
  }

  function getPresenceStatus(peerId) {
    const clean = cleanId(peerId);
    const p = state.presence?.[clean];
    if (!p) return { online: false, label: 'غير متصل' };
    if (p.online) return { online: true, label: 'متصل الآن' };
    if (p.lastSeen) {
      const dt = new Date(p.lastSeen);
      const sameDay = dt.toDateString() === new Date().toDateString();
      const timeStr = dt.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
      return {
        online: false,
        label: sameDay
          ? `آخر ظهور ${timeStr}`
          : `آخر ظهور ${dt.toLocaleDateString('ar-EG')} ${timeStr}`
      };
    }
    return { online: false, label: 'غير متصل' };
  }

  window.SanadState = {
    version: STATE_VERSION,
    cleanId,
    computeBackoffMs,
    getState,
    setState,
    subscribe,
    getActiveAccount,
    getPresenceStatus
  };
})();