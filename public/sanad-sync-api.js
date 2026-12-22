function attachSanadSyncApi() {
  'use strict';

  if (typeof window !== 'undefined' && window.SanadSyncApi) {
    return window.SanadSyncApi;
  }

  const SESSION_STORAGE_KEY = 'sanad_client_session_v199';
  const ACTIVE_SESSION_FALLBACK_KEY = 'sanad_active_session';
  const LEGACY_ACC_KEY = 'sanad_v20_acc';
  const V15_STATE_KEY = 'sanad_v15_state';
  const DEFAULT_TIMEOUT_MS = 8000;
  const DEFAULT_API_BASES = ['', 'https://my-server-t0s5.onrender.com'];

  function toAsciiDigits(input) {
    return String(input || '')
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
  }

  function normalizeCode(code) {
    return toAsciiDigits(code).replace(/\D/g, '').slice(0, 14).trim();
  }

  function normalizeCardDigits(cardNumber) {
    return toAsciiDigits(cardNumber).replace(/\D/g, '').trim();
  }

  function sanitizeCardDisplay(cardNumber) {
    return toAsciiDigits(cardNumber).trim().toUpperCase();
  }

  function isValid88Code(value) {
    return /^88\d{4,12}$/.test(normalizeCardDigits(value));
  }

  function safeParseJson(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function getStorage() {
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (_) {}
    return null;
  }

  function buildBaseSession() {
    return {
      activated: false,
      subscriberName: 'مشترك سند',
      cardNumber: '',
      cardDigits: '',
      sanadCode: '',
      protocolCode: '',
      code: '',
      tier: 'TIER_1',
      segment: '',
      contact: '',
      email: '',
      phone: '',
      countryCode: 'YE',
      lang: 'ar',
      updatedAt: 0
    };
  }

  function loadSession() {
    const store = getStorage();
    const base = buildBaseSession();
    let primary = null;
    let secondary = null;
    let legacy = null;
    let v15 = null;

    if (store) {
      primary = safeParseJson(store.getItem(SESSION_STORAGE_KEY));
      secondary = safeParseJson(store.getItem(ACTIVE_SESSION_FALLBACK_KEY));

      const legacyRaw = safeParseJson(store.getItem(LEGACY_ACC_KEY));
      if (legacyRaw) {
        legacy = {
          activated: Boolean(legacyRaw.activated || legacyRaw.cardNumber || legacyRaw.number || legacyRaw.sanadCode),
          subscriberName: legacyRaw.subscriberName || legacyRaw.name || base.subscriberName,
          cardNumber: sanitizeCardDisplay(legacyRaw.cardNumber || legacyRaw.number || legacyRaw.sanadCode || ''),
          code: normalizeCode(legacyRaw.code || ''),
          tier: legacyRaw.tier || base.tier,
          segment: legacyRaw.segment || '',
          contact: legacyRaw.contact || '',
          lang: legacyRaw.lang || 'ar'
        };
      }

      const v15Raw = safeParseJson(store.getItem(V15_STATE_KEY));
      if (v15Raw) {
        const active88 = normalizeCardDigits(v15Raw.activeNum || '');
        v15 = {
          activated: Boolean(active88),
          subscriberName: v15Raw.holderName || base.subscriberName,
          cardNumber: active88,
          sanadCode: active88,
          email: v15Raw.holderEmail || '',
          phone: v15Raw.holderPhone || '',
          countryCode: v15Raw.holderCountry || 'YE',
          tier: v15Raw.tier || base.tier,
          lang: v15Raw.lang || 'ar'
        };
      }
    }

    const merged = Object.assign({}, base, v15 || {}, legacy || {}, secondary || {}, primary || {});
    const cleanCard = sanitizeCardDisplay(
      merged.cardNumber || merged.sanadCode || merged.protocolCode || ''
    );
    const cleanDigits = normalizeCardDigits(cleanCard);

    merged.cardNumber = cleanCard;
    merged.cardDigits = cleanDigits;
    merged.sanadCode = cleanDigits || cleanCard;
    merged.protocolCode = sanitizeCardDisplay(merged.protocolCode || cleanCard);
    merged.code = normalizeCode(merged.code);
    merged.subscriberName = String(merged.subscriberName || base.subscriberName).trim() || base.subscriberName;
    merged.activated = Boolean(merged.activated || cleanDigits);
    return merged;
  }

  function saveSession(sessionData) {
    const store = getStorage();
    const prev = loadSession();
    const incoming = sessionData && typeof sessionData === 'object' ? sessionData : {};
    const next = Object.assign({}, prev, incoming);

    const rawCard = incoming.cardNumber !== undefined
      ? incoming.cardNumber
      : (incoming.sanadCode !== undefined
          ? incoming.sanadCode
          : (incoming.protocolCode !== undefined ? incoming.protocolCode : next.cardNumber));

    const cleanDisplay = sanitizeCardDisplay(rawCard);
    const cleanDigits = normalizeCardDigits(cleanDisplay);

    next.cardNumber = cleanDisplay;
    next.cardDigits = cleanDigits;
    next.sanadCode = cleanDigits || cleanDisplay;
    next.protocolCode = sanitizeCardDisplay(incoming.protocolCode || cleanDisplay);

    if (incoming.code !== undefined) {
      next.code = normalizeCode(incoming.code);
    }

    next.subscriberName = String(next.subscriberName || 'مشترك سند').trim() || 'مشترك سند';
    next.activated = Boolean(
      incoming.activated !== undefined ? incoming.activated : (next.activated || cleanDigits)
    );
    next.updatedAt = Date.now();

    if (store) {
      try {
        const serialized = JSON.stringify(next);
        store.setItem(SESSION_STORAGE_KEY, serialized);
        store.setItem(ACTIVE_SESSION_FALLBACK_KEY, serialized);

        const existingV15 = safeParseJson(store.getItem(V15_STATE_KEY));
        if (existingV15 && isValid88Code(cleanDigits)) {
          existingV15.activeNum = cleanDigits;
          if (incoming.subscriberName) existingV15.holderName = next.subscriberName;
          if (incoming.lang) existingV15.lang = next.lang;
          store.setItem(V15_STATE_KEY, JSON.stringify(existingV15));
        }
      } catch (_) {}
    }

    return next;
  }

  function clearSession(options) {
    const store = getStorage();
    if (!store) return;
    const includeLegacy = Boolean(options && options.includeLegacy);
    try {
      store.removeItem(SESSION_STORAGE_KEY);
      store.removeItem(ACTIVE_SESSION_FALLBACK_KEY);
      if (includeLegacy) {
        store.removeItem(LEGACY_ACC_KEY);
        store.removeItem(V15_STATE_KEY);
      }
    } catch (_) {}
  }

  function resolveCandidateUrls(urlPath, customBaseUrl) {
    const cleanPath = String(urlPath || '').startsWith('/') ? String(urlPath) : `/${String(urlPath || '')}`;
    const bases = [];
    if (typeof customBaseUrl === 'string' && customBaseUrl.trim()) {
      bases.push(customBaseUrl.trim().replace(/\/+$/, ''));
    }
    for (const b of DEFAULT_API_BASES) {
      const normalized = b.replace(/\/+$/, '');
      if (!bases.includes(normalized)) bases.push(normalized);
    }
    return bases.map((base) => `${base}${cleanPath}`);
  }

  async function singleFetch(fullUrl, opts) {
    const method = String(opts.method || (opts.body !== undefined ? 'POST' : 'GET')).toUpperCase();
    const timeoutMs = typeof opts.timeoutMs === 'number' && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
    const isFormData = typeof FormData !== 'undefined' && opts.body instanceof FormData;

    const headers = Object.assign(
      { Accept: 'application/json' },
      opts.body !== undefined && !isFormData ? { 'Content-Type': 'application/json' } : {},
      opts.headers || {}
    );

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    let bodyToSend = opts.body;
    if (bodyToSend !== undefined && bodyToSend !== null && typeof bodyToSend === 'object' && !isFormData) {
      bodyToSend = JSON.stringify(bodyToSend);
    }

    try {
      const response = await fetch(fullUrl, {
        method,
        headers,
        body: method === 'GET' || method === 'HEAD' ? undefined : bodyToSend,
        signal: controller ? controller.signal : undefined,
        credentials: opts.credentials || 'same-origin',
        cache: opts.cache || (method === 'GET' ? 'no-store' : 'default')
      });

      if (timer) clearTimeout(timer);

      const contentType = String(response.headers.get('content-type') || '').toLowerCase();
      let payload = null;

      if (contentType.includes('application/json')) {
        payload = await response.json().catch(() => null);
      } else {
        const text = await response.text().catch(() => '');
        if (text) payload = safeParseJson(text) || { rawText: text };
      }

      if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
        return Object.assign(
          {
            ok: response.ok && payload.ok !== false,
            status: response.status
          },
          payload
        );
      }

      return {
        ok: response.ok,
        status: response.status,
        data: payload
      };
    } catch (err) {
      if (timer) clearTimeout(timer);
      const isAbort = Boolean(err && err.name === 'AbortError');
      return {
        ok: false,
        offline: true,
        timeout: isAbort,
        error: isAbort ? 'REQUEST_TIMEOUT' : 'NETWORK_UNAVAILABLE'
      };
    }
  }

  async function apiRequest(urlPath, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const urls = resolveCandidateUrls(urlPath, opts.baseUrl);
    let lastResult = null;

    for (let i = 0; i < urls.length; i += 1) {
      let res;
      try {
        res = await singleFetch(urls[i], opts);
      } catch (err) {
        return {
          ok: false,
          status: 400,
          error: 'INVALID_REQUEST_PAYLOAD',
          message: err && err.message ? err.message : 'Invalid request payload'
        };
      }
      lastResult = res;
      if (res && (res.ok || (res.status && res.status !== 404 && !res.offline))) {
        return res;
      }
    }

    return lastResult || {
      ok: false,
      offline: true,
      error: 'NETWORK_UNAVAILABLE'
    };
  }

  async function verifyCard(cardNumber, code) {
    const cleanDisplay = sanitizeCardDisplay(cardNumber);
    const cleanDigits = normalizeCardDigits(cardNumber);
    const cleanCode = normalizeCode(code);

    const payload = {
      sanadCode: cleanDigits || cleanDisplay,
      cardNumber: cleanDisplay || cleanDigits,
      cardDigits: cleanDigits,
      code: cleanCode
    };

    const routes = ['/api/auth/verify-card', '/api/cards/verify', '/api/contacts/verify'];
    let lastRes = null;

    for (const route of routes) {
      const res = await apiRequest(route, { method: 'POST', body: payload });
      lastRes = res;
      if (res && res.ok) return res;
      if (res && res.status && res.status !== 404) return res;
    }

    return lastRes || { ok: false, error: 'VERIFY_ENDPOINT_UNAVAILABLE' };
  }

  async function sendMessage(msgPayload) {
    const p = msgPayload && typeof msgPayload === 'object' ? msgPayload : {};
    const sess = loadSession();
    const senderId = String(p.senderId || sess.cardDigits || sess.cardNumber || 'guest').trim();
    const senderName = String(p.senderName || sess.subscriberName || 'مشترك سند').trim();
    const audioUrl = String(p.audioUrl || p.audioDataUrl || '');
    const attachName = String(p.attachName || p.attachmentName || '');
    const attachmentUrl = String(p.attachmentUrl || p.attachmentDataUrl || '');

    const body = {
      id: String(p.id || `m-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`),
      threadId: String(p.threadId || 'direct').trim() || 'direct',
      roomCode: String(p.roomCode || '').trim().toUpperCase(),
      senderId,
      senderName,
      recipientPhone: normalizeCardDigits(p.recipientPhone || p.to || ''),
      text: String(p.text || ''),
      audioUrl,
      audioDataUrl: audioUrl,
      attachName,
      attachmentName: attachName,
      attachmentUrl,
      attachmentDataUrl: attachmentUrl,
      attachmentType: String(p.attachmentType || ''),
      createdAt: p.createdAt || new Date().toISOString()
    };

    const primaryRes = await apiRequest('/api/messages/send', { method: 'POST', body });
    if (primaryRes && (primaryRes.ok || primaryRes.status !== 404)) {
      return primaryRes;
    }

    return apiRequest('/api/messages', { method: 'POST', body });
  }

  function createSanadSyncClient(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const baseIntervalMs = Math.max(3000, Number(opts.pollIntervalMs || 10000));
    const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null;

    let running = false;
    let pollTimer = null;
    let inFlight = false;
    let overrideSanadId = normalizeCardDigits(opts.sanadId || '');
    let sinceCursor = String(opts.since || '');
    let backoffMultiplier = 1;
    let onlineHandlerBound = false;
    const seenMessageIds = new Set();

    function clearTimer() {
      if (pollTimer) {
        clearTimeout(pollTimer);
        pollTimer = null;
      }
    }

    function scheduleNext(delayMs) {
      clearTimer();
      if (!running) return;
      pollTimer = setTimeout(() => {
        pollTimer = null;
        pollOnce();
      }, delayMs);
    }

    function emitEvents(data) {
      if (!onEvent || !data || typeof data !== 'object') return;

      if (Array.isArray(data.events)) {
        data.events.forEach((ev) => {
          if (ev && typeof ev === 'object') onEvent(ev);
        });
      }

      if (Array.isArray(data.messages)) {
        data.messages.forEach((m) => {
          if (!m || typeof m !== 'object') return;
          const msgId = m.id !== undefined && m.id !== null ? String(m.id) : '';
          if (msgId) {
            if (seenMessageIds.has(msgId)) return;
            seenMessageIds.add(msgId);
            if (seenMessageIds.size > 1000) {
              const first = seenMessageIds.values().next().value;
              seenMessageIds.delete(first);
            }
          }
          onEvent({ type: 'new_message', message: m });
        });
      }

      const deletedList = Array.isArray(data.deletedMessageIds)
        ? data.deletedMessageIds
        : (Array.isArray(data.deletedMessages) ? data.deletedMessages : []);
      deletedList.forEach((item) => {
        const msgId = typeof item === 'string' ? item : (item && (item.id || item.messageId));
        if (msgId) {
          onEvent({ type: 'message_deleted', id: String(msgId), messageId: String(msgId) });
        }
      });

      if (data.radio && typeof data.radio === 'object') {
        onEvent({ type: 'radio_state', radio: data.radio });
      }

      if (data.poll && typeof data.poll === 'object') {
        onEvent({ type: 'poll_updated', poll: data.poll });
      }

      if (data.callSignal && typeof data.callSignal === 'object') {
        onEvent(Object.assign({ type: 'call_signal' }, data.callSignal));
      }
    }

    async function fetchSyncPayload(sess) {
      const idParam = overrideSanadId || sess.cardDigits || sess.cardNumber || '';
      const params = new URLSearchParams();
      if (sinceCursor) params.set('since', sinceCursor);
      if (idParam) {
        params.set('cardNumber', idParam);
        params.set('sanadId', idParam);
      }

      const queryStr = params.toString();
      const syncRes = await apiRequest(queryStr ? `/api/sync/events?${queryStr}` : '/api/sync/events', {
        method: 'GET',
        timeoutMs: DEFAULT_TIMEOUT_MS
      });

      if (syncRes && (syncRes.ok || syncRes.status !== 404)) {
        return syncRes;
      }

      const stateParams = new URLSearchParams();
      if (idParam) {
        stateParams.set('viewerId', idParam);
        stateParams.set('sanadId', idParam);
      }
      const stateQuery = stateParams.toString();
      return apiRequest(stateQuery ? `/api/state?${stateQuery}` : '/api/state', {
        method: 'GET',
        timeoutMs: DEFAULT_TIMEOUT_MS
      });
    }

    async function pollOnce() {
      if (!running || inFlight) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        backoffMultiplier = Math.min(4, backoffMultiplier + 1);
        scheduleNext(baseIntervalMs * backoffMultiplier);
        return;
      }

      inFlight = true;
      try {
        const sess = loadSession();
        const res = await fetchSyncPayload(sess);

        if (res && res.ok) {
          backoffMultiplier = 1;
          const nextCursor = res.cursor || res.nextSince || res.ts || res.time;
          if (nextCursor !== undefined && nextCursor !== null && String(nextCursor).trim() !== '') {
            sinceCursor = String(nextCursor);
          }
          emitEvents(res);
          scheduleNext(baseIntervalMs);
        } else {
          backoffMultiplier = Math.min(4, backoffMultiplier + 1);
          scheduleNext(baseIntervalMs * backoffMultiplier);
        }
      } catch (_) {
        backoffMultiplier = Math.min(4, backoffMultiplier + 1);
        scheduleNext(baseIntervalMs * backoffMultiplier);
      } finally {
        inFlight = false;
      }
    }

    function handleWindowOnline() {
      if (!running) return;
      backoffMultiplier = 1;
      pollOnce();
    }

    function setSanadId(nextId) {
      overrideSanadId = normalizeCardDigits(nextId || '');
      if (running) {
        pollOnce();
      }
    }

    function start() {
      if (typeof window !== 'undefined' && !onlineHandlerBound && typeof window.addEventListener === 'function') {
        window.addEventListener('online', handleWindowOnline);
        onlineHandlerBound = true;
      }

      if (running) {
        pollOnce();
        return;
      }
      running = true;
      backoffMultiplier = 1;
      pollOnce();
    }

    function stop() {
      running = false;
      clearTimer();
      if (typeof window !== 'undefined' && onlineHandlerBound && typeof window.removeEventListener === 'function') {
        window.removeEventListener('online', handleWindowOnline);
        onlineHandlerBound = false;
      }
    }

    return {
      start,
      stop,
      setSanadId,
      pollNow: pollOnce,
      isRunning: () => running,
      getCursor: () => sinceCursor,
      getSeenCount: () => seenMessageIds.size
    };
  }

  const api = {
    SESSION_STORAGE_KEY,
    ACTIVE_SESSION_FALLBACK_KEY,
    LEGACY_ACC_KEY,
    V15_STATE_KEY,
    DEFAULT_API_BASES,
    normalizeCode,
    normalizeCardNumber: normalizeCardDigits,
    normalizeCardDigits,
    sanitizeCardDisplay,
    isValid88Code,
    loadSession,
    saveSession,
    clearSession,
    apiRequest,
    verifyCard,
    sendMessage,
    createSanadSyncClient
  };

  if (typeof window !== 'undefined') {
    window.SanadSyncApi = api;
  }
  return api;
}

if (typeof window !== 'undefined') {
  attachSanadSyncApi();
}
