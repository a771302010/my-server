(function attachSanadSyncApi() {
  'use strict';

  if (window.SanadSyncApi) return;

  const SESSION_STORAGE_KEY = 'sanad_client_session_v199';
  const LEGACY_ACC_KEY = 'sanad_v20_acc';
  const DEFAULT_TIMEOUT_MS = 7000;

  function toAsciiDigits(input) {
    return String(input || '').replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
  }

  function normalizeCode(code) {
    return toAsciiDigits(code).replace(/\D/g, '').slice(0, 8).trim();
  }

  function normalizeCardNumber(cardNumber) {
    return toAsciiDigits(cardNumber).replace(/\D/g, '').trim();
  }

  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    } catch (_) {}

    try {
      const legacyRaw = localStorage.getItem(LEGACY_ACC_KEY);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw);
        if (legacy && typeof legacy === 'object') {
          return {
            activated: Boolean(legacy.activated || legacy.cardNumber),
            subscriberName: legacy.subscriberName || legacy.name || 'مشترك سند',
            cardNumber: normalizeCardNumber(legacy.cardNumber || legacy.number || ''),
            code: normalizeCode(legacy.code || ''),
            tier: legacy.tier || 'POP',
            segment: legacy.segment || '',
            contact: legacy.contact || '',
            lang: legacy.lang || 'ar'
          };
        }
      }
    } catch (_) {}

    return {
      activated: false,
      subscriberName: 'مشترك سند',
      cardNumber: '',
      code: '',
      tier: 'POP',
      segment: '',
      contact: '',
      lang: 'ar'
    };
  }

  function saveSession(sessionData) {
    const prev = loadSession() || {};
    const next = Object.assign({}, prev, sessionData && typeof sessionData === 'object' ? sessionData : {});
    if (next.cardNumber !== undefined) {
      next.cardNumber = normalizeCardNumber(next.cardNumber);
    }
    if (next.code !== undefined) {
      next.code = normalizeCode(next.code);
    }
    next.updatedAt = Date.now();

    try {
      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(next));
    } catch (_) {}

    return next;
  }

  function clearSession() {
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (_) {}
  }

  async function apiRequest(path, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const method = String(opts.method || (opts.body ? 'POST' : 'GET')).toUpperCase();
    const timeoutMs = typeof opts.timeoutMs === 'number' && opts.timeoutMs > 0 ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;

    const headers = Object.assign(
      { Accept: 'application/json' },
      opts.body !== undefined && !(opts.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {},
      opts.headers || {}
    );

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;

    let bodyToSend = opts.body;
    if (bodyToSend !== undefined && bodyToSend !== null && typeof bodyToSend === 'object' && !(bodyToSend instanceof FormData)) {
      bodyToSend = JSON.stringify(bodyToSend);
    }

    try {
      const response = await fetch(path, {
        method,
        headers,
        body: method === 'GET' || method === 'HEAD' ? undefined : bodyToSend,
        signal: controller ? controller.signal : undefined,
        credentials: opts.credentials || 'same-origin'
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
          try {
            payload = JSON.parse(text);
          } catch (_) {
            payload = { rawText: text };
          }
        }
      }

      if (payload && typeof payload === 'object') {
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
      const isAbort = err && err.name === 'AbortError';
      return {
        ok: false,
        offline: true,
        timeout: Boolean(isAbort),
        error: isAbort ? 'REQUEST_TIMEOUT' : 'NETWORK_UNAVAILABLE'
      };
    }
  }

  async function verifyCard(cardNumber, code) {
    const cleanCard = normalizeCardNumber(cardNumber);
    const cleanCode = normalizeCode(code);

    const primaryRes = await apiRequest('/api/auth/verify-card', {
      method: 'POST',
      body: {
        cardNumber: cleanCard,
        code: cleanCode
      }
    });

    if (primaryRes && (primaryRes.ok || primaryRes.status !== 404)) {
      return primaryRes;
    }

    return apiRequest('/api/cards/verify', {
      method: 'POST',
      body: {
        cardNumber: cleanCard,
        code: cleanCode
      }
    });
  }

  async function sendMessage(msgPayload) {
    const p = msgPayload && typeof msgPayload === 'object' ? msgPayload : {};
    const sess = loadSession() || {};

    const body = {
      threadId: String(p.threadId || 'general'),
      senderId: String(p.senderId || sess.cardNumber || 'guest'),
      senderName: String(p.senderName || sess.subscriberName || 'مشترك سند'),
      text: String(p.text || ''),
      attachmentUrl: String(p.attachmentUrl || ''),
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
    const baseIntervalMs = Math.max(4000, Number(opts.pollIntervalMs || 15000));
    const onEvent = typeof opts.onEvent === 'function' ? opts.onEvent : null;

    let running = false;
    let pollTimer = null;
    let inFlight = false;
    let sinceCursor = String(opts.since || '');
    let backoffMultiplier = 1;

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

    async function pollOnce() {
      if (!running || inFlight) return;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        backoffMultiplier = Math.min(4, backoffMultiplier + 1);
        scheduleNext(baseIntervalMs * backoffMultiplier);
        return;
      }

      inFlight = true;
      try {
        const sess = loadSession() || {};
        const params = new URLSearchParams();
        if (sinceCursor) params.set('since', sinceCursor);
        if (sess.cardNumber) params.set('cardNumber', sess.cardNumber);

        const queryStr = params.toString();
        const url = queryStr ? `/api/sync/events?${queryStr}` : '/api/sync/events';
        const res = await apiRequest(url, { method: 'GET', timeoutMs: DEFAULT_TIMEOUT_MS });

        if (res && res.ok) {
          backoffMultiplier = 1;
          if (res.cursor) {
            sinceCursor = String(res.cursor);
          } else if (res.nextSince) {
            sinceCursor = String(res.nextSince);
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

    function start() {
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
    }

    return {
      start,
      stop,
      pollNow: pollOnce,
      isRunning: () => running
    };
  }

  window.SanadSyncApi = {
    SESSION_STORAGE_KEY,
    normalizeCode,
    normalizeCardNumber,
    loadSession,
    saveSession,
    clearSession,
    apiRequest,
    verifyCard,
    sendMessage,
    createSanadSyncClient
  };
})();
