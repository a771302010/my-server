function attachSanadSyncApi() {
  'use strict';

  if (window.SanadSyncApi) return window.SanadSyncApi;

  const SESSION_STORAGE_KEY = 'sanad_client_session_v199';
  const ACTIVE_SESSION_FALLBACK_KEY = 'sanad_active_session';
  const LEGACY_ACC_KEY = 'sanad_v20_acc';
  const DEFAULT_TIMEOUT_MS = 8000;

  function toAsciiDigits(input) {
    return String(input || '')
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
  }

  function normalizeCode(code) {
    return toAsciiDigits(code).replace(/\D/g, '').slice(0, 8).trim();
  }

  function normalizeCardDigits(cardNumber) {
    return toAsciiDigits(cardNumber).replace(/\D/g, '').trim();
  }

  function sanitizeCardDisplay(cardNumber) {
    return toAsciiDigits(cardNumber).trim().toUpperCase();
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

  function buildBaseSession() {
    return {
      activated: false,
      subscriberName: 'مشترك سند',
      cardNumber: '',
      cardDigits: '',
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
    const base = buildBaseSession();
    let primary = null;
    let secondary = null;
    let legacy = null;

    try {
      primary = safeParseJson(localStorage.getItem(SESSION_STORAGE_KEY));
    } catch (_) {}

    try {
      secondary = safeParseJson(localStorage.getItem(ACTIVE_SESSION_FALLBACK_KEY));
    } catch (_) {}

    try {
      const legacyRaw = safeParseJson(localStorage.getItem(LEGACY_ACC_KEY));
      if (legacyRaw) {
        legacy = {
          activated: Boolean(legacyRaw.activated || legacyRaw.cardNumber || legacyRaw.number),
          subscriberName: legacyRaw.subscriberName || legacyRaw.name || base.subscriberName,
          cardNumber: sanitizeCardDisplay(legacyRaw.cardNumber || legacyRaw.number || ''),
          code: normalizeCode(legacyRaw.code || ''),
          tier: legacyRaw.tier || base.tier,
          segment: legacyRaw.segment || '',
          contact: legacyRaw.contact || '',
          lang: legacyRaw.lang || 'ar'
        };
      }
    } catch (_) {}

    const merged = Object.assign({}, base, legacy || {}, secondary || {}, primary || {});
    merged.cardNumber = sanitizeCardDisplay(merged.cardNumber || merged.protocolCode || '');
    merged.cardDigits = normalizeCardDigits(merged.cardNumber);
    merged.protocolCode = sanitizeCardDisplay(merged.protocolCode || merged.cardNumber);
    merged.code = normalizeCode(merged.code);
    merged.subscriberName = String(merged.subscriberName || base.subscriberName).trim() || base.subscriberName;
    merged.activated = Boolean(merged.activated || merged.cardNumber);
    return merged;
  }

  function saveSession(sessionData) {
    const prev = loadSession();
    const incoming = sessionData && typeof sessionData === 'object' ? sessionData : {};
    const next = Object.assign({}, prev, incoming);

    const rawCard = incoming.cardNumber !== undefined
      ? incoming.cardNumber
      : (incoming.protocolCode !== undefined ? incoming.protocolCode : next.cardNumber);

    next.cardNumber = sanitizeCardDisplay(rawCard);
    next.cardDigits = normalizeCardDigits(next.cardNumber);
    next.protocolCode = sanitizeCardDisplay(incoming.protocolCode || next.cardNumber);

    if (incoming.code !== undefined) {
      next.code = normalizeCode(incoming.code);
    }

    next.subscriberName = String(next.subscriberName || 'مشترك سند').trim() || 'مشترك سند';
    next.activated = Boolean(incoming.activated !== undefined ? incoming.activated : (next.activated || next.cardNumber));
    next.updatedAt = Date.now();

    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem(ACTIVE_SESSION_FALLBACK_KEY, JSON.stringify(next));
    } catch (_) {}

    return next;
  }

  function clearSession() {
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
      localStorage.removeItem(ACTIVE_SESSION_FALLBACK_KEY);
    } catch (_) {}
  }

  async function apiRequest(urlPath, options) {
    const opts = options && typeof options === 'object' ? options : {};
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
      try {
        bodyToSend = JSON.stringify(bodyToSend);
      } catch (err) {
        if (timer) clearTimeout(timer);
        return {
          ok: false,
          status: 400,
          error: 'INVALID_JSON_BODY',
          message: err && err.message ? err.message : 'Invalid JSON payload'
        };
      }
    }

    try {
      const response = await fetch(urlPath, {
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
        try {
          payload = await response.json();
        } catch (_) {
          payload = null;
        }
      } else {
        const text = await response.text().catch(() => '');
        if (text) {
          payload = safeParseJson(text) || { rawText: text };
        }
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

  async function verifyCard(cardNumber, code) {
    const cleanDisplay = sanitizeCardDisplay(cardNumber);
    const cleanDigits = normalizeCardDigits(cardNumber);
    const cleanCode = normalizeCode(code);

    const payload = {
      cardNumber: cleanDisplay || cleanDigits,
      cardDigits: cleanDigits,
      code: cleanCode
    };

    const primaryRes = await apiRequest('/api/auth/verify-card', {
      method: 'POST',
      body: payload
    });

    if (primaryRes && (primaryRes.ok || primaryRes.status !== 404)) {
      return primaryRes;
    }

    return apiRequest('/api/cards/verify', {
      method: 'POST',
      body: payload
    });
  }

  async function sendMessage(msgPayload) {
    const p = msgPayload && typeof msgPayload === 'object' ? msgPayload : {};
    const sess = loadSession();

    const body = {
      threadId: String(p.threadId || 'general').trim() || 'general',
      senderId: String(p.senderId || sess.cardNumber || sess.cardDigits || 'guest').trim(),
      senderName: String(p.senderName || sess.subscriberName || 'مشترك سند').trim(),
      text: String(p.text || ''),
      audioDataUrl: String(p.audioDataUrl || ''),
      attachmentUrl: String(p.attachmentUrl || ''),
      attachmentDataUrl: String(p.attachmentDataUrl || ''),
      attachmentName: String(p.attachmentName || ''),
      attachmentType: String(p.attachmentType || ''),
      createdAt: p.createdAt || new Date().toISOString()
    };

    const primaryRes = await apiRequest('/api/messages/send', {
      method: 'POST',
      body
    });

    if (primaryRes && (primaryRes.ok || primaryRes.status !== 404)) {
      return primaryRes;
    }

    return apiRequest('/api/messages', {
      method: 'POST',
      body
    });
  }

  function createSanadSyncClient(options) {
    const opts = options && typeof options === 'object' ? options : {};
    const baseIntervalMs = Math.max(3000, Number(opts.pollIntervalMs || 15000));
    const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null;

    let running = false;
    let pollTimer = null;
    let inFlight = false;
    let sinceCursor = String(opts.since || '');
    let backoffMultiplier = 1;
    let onlineHandlerBound = false;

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
          if (m && typeof m === 'object') {
            onEvent({
              type: 'new_message',
              message: m
            });
          }
        });
      }

      if (data.poll && typeof data.poll === 'object') {
        onEvent({
          type: 'poll_updated',
          poll: data.poll
        });
      }

      if (data.callSignal && typeof data.callSignal === 'object') {
        onEvent(Object.assign({ type: 'call_signal' }, data.callSignal));
      }
    }

    async function fetchSyncPayload(sess) {
      const params = new URLSearchParams();
      if (sinceCursor) params.set('since', sinceCursor);
      if (sess.cardNumber) params.set('cardNumber', sess.cardNumber);

      const queryStr = params.toString();
      const primaryUrl = queryStr ? `/api/sync/events?${queryStr}` : '/api/sync/events';
      const primaryRes = await apiRequest(primaryUrl, { method: 'GET', timeoutMs: DEFAULT_TIMEOUT_MS });

      if (primaryRes && (primaryRes.ok || primaryRes.status !== 404)) {
        return primaryRes;
      }

      const stateParams = new URLSearchParams();
      if (sess.cardNumber) stateParams.set('viewerId', sess.cardNumber);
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
          if (res.cursor) {
            sinceCursor = String(res.cursor);
          } else if (res.nextSince) {
            sinceCursor = String(res.nextSince);
          } else if (res.ts) {
            sinceCursor = String(res.ts);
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
      pollNow: pollOnce,
      isRunning: () => running
    };
  }

  const api = {
    SESSION_STORAGE_KEY,
    normalizeCode,
    normalizeCardNumber: normalizeCardDigits,
    normalizeCardDigits,
    sanitizeCardDisplay,
    loadSession,
    saveSession,
    clearSession,
    apiRequest,
    verifyCard,
    sendMessage,
    createSanadSyncClient
  };

  window.SanadSyncApi = api;
  return api;
}

attachSanadSyncApi();
