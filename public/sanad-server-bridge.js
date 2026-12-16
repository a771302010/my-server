function attachSanadServerBridge() {
  'use strict';

  if (!window.SanadSyncApi || window.SanadBridge) return window.SanadBridge || null;

  const Sync = window.SanadSyncApi;
  let syncClient = null;
  let lifecycleBound = false;

  function safeLoadSession() {
    try {
      if (typeof Sync.loadSession === 'function') {
        return Sync.loadSession() || null;
      }
    } catch (_) {}
    return null;
  }

  function safeSaveSession(nextPatch) {
    try {
      const current = safeLoadSession() || {};
      const merged = Object.assign({}, current, nextPatch && typeof nextPatch === 'object' ? nextPatch : {});
      if (typeof Sync.saveSession === 'function') {
        return Sync.saveSession(merged);
      }
      return merged;
    } catch (_) {
      return nextPatch || {};
    }
  }

  function normalizeOtpCode(code) {
    try {
      if (typeof Sync.normalizeCode === 'function') {
        return Sync.normalizeCode(code);
      }
    } catch (_) {}
    return String(code || '')
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
      .trim();
  }

  function syncUiFromSession() {
    const sess = safeLoadSession();
    if (!sess) return null;

    const subscriberName = sess.subscriberName || sess.name || 'مشترك سند';
    const cardNumber = String(sess.cardNumber || '');
    const tier = sess.tier || 'TIER_1';
    const activated = Boolean(sess.activated || cardNumber);

    try {
      if (typeof globalThis.state === 'object' && globalThis.state !== null) {
        globalThis.state.user = Object.assign({}, globalThis.state.user || {}, {
          name: subscriberName,
          cardNumber,
          tier,
          activated
        });
        if (sess.lang && typeof globalThis.I18N === 'object' && globalThis.I18N && globalThis.I18N[sess.lang]) {
          globalThis.state.lang = sess.lang;
        }
      }
    } catch (_) {}

    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('sanad:session-synced', { detail: sess }));
      }
    } catch (_) {}

    return sess;
  }

  async function activateOnServer(payload) {
    const safePayload = payload && typeof payload === 'object' ? payload : {};
    try {
      const primaryRes = await Sync.apiRequest('/api/onboarding/activate', {
        method: 'POST',
        body: safePayload
      });

      const res = (primaryRes && (primaryRes.ok || primaryRes.status !== 404))
        ? primaryRes
        : await Sync.apiRequest('/api/auth/request-otp', {
            method: 'POST',
            body: safePayload
          });

      if (res && res.ok && res.card) {
        safeSaveSession({
          activated: false,
          subscriberName: res.card.subscriberName || safePayload.subscriberName || 'مشترك سند',
          cardNumber: res.card.cardNumber || '',
          code: res.card.code || '',
          tier: res.card.tier || safePayload.tier || 'TIER_1',
          segment: res.card.segment || safePayload.segment || '',
          contact: res.card.contact || safePayload.contact || res.card.email || safePayload.email || ''
        });
        syncUiFromSession();
      }

      return res;
    } catch (_) {
      return { ok: false, offline: true, error: 'NETWORK_UNAVAILABLE' };
    }
  }

  async function verifyCardOnServer(cardNumber, code) {
    const cleanCard = String(cardNumber || '').trim();
    const cleanCode = normalizeOtpCode(code);

    try {
      const res = await Sync.verifyCard(cleanCard, cleanCode);
      if (res && res.ok && res.card) {
        safeSaveSession({
          activated: true,
          subscriberName: res.card.subscriberName || 'مشترك سند',
          cardNumber: res.card.cardNumber || cleanCard,
          code: cleanCode,
          tier: res.card.tier || 'TIER_1',
          segment: res.card.segment || ''
        });
        syncUiFromSession();
      }
      return res;
    } catch (_) {
      return { ok: false, offline: true, error: 'NETWORK_UNAVAILABLE' };
    }
  }

  async function pushMessageToServer(msgObj) {
    const msg = msgObj && typeof msgObj === 'object' ? msgObj : {};
    const sess = safeLoadSession() || {};

    try {
      return await Sync.sendMessage({
        threadId: msg.threadId || 'general',
        senderId: msg.senderId || sess.cardNumber || sess.cardDigits || 'guest',
        senderName: msg.senderName || sess.subscriberName || 'مشترك سند',
        text: msg.text || '',
        audioDataUrl: msg.audioDataUrl || '',
        attachmentUrl: msg.attachmentUrl || '',
        attachmentDataUrl: msg.attachmentDataUrl || '',
        attachmentName: msg.attachmentName || '',
        attachmentType: msg.attachmentType || ''
      });
    } catch (_) {
      return { ok: false, offline: true, error: 'NETWORK_UNAVAILABLE' };
    }
  }

  function stopRealtimeBridge() {
    if (syncClient) {
      try {
        if (typeof syncClient.stop === 'function') syncClient.stop();
      } catch (_) {}
      syncClient = null;
    }
  }

  function dispatchBridgeEvent(ev) {
    if (!ev || typeof ev !== 'object' || !ev.type) return;

    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('sanad:bridge-event', { detail: ev }));
      }
    } catch (_) {}

    if (ev.type === 'new_message' || ev.type === 'chat_message') {
      if (typeof globalThis.handleIncomingServerMessage === 'function' && ev.message) {
        globalThis.handleIncomingServerMessage(ev.message);
      }
    } else if (ev.type === 'poll_updated' && ev.poll) {
      if (typeof globalThis.handleServerPollUpdate === 'function') {
        globalThis.handleServerPollUpdate(ev.poll);
      }
    } else if (ev.type === 'call_signal') {
      if (typeof globalThis.handleServerCallSignal === 'function') {
        globalThis.handleServerCallSignal(ev);
      }
    } else if (ev.type === 'message_deleted' && ev.messageId) {
      if (typeof globalThis.handleServerMessageDeleted === 'function') {
        globalThis.handleServerMessageDeleted(ev);
      }
    }
  }

  function startRealtimeBridge() {
    syncUiFromSession();
    stopRealtimeBridge();

    if (typeof Sync.createSanadSyncClient !== 'function') {
      return null;
    }

    syncClient = Sync.createSanadSyncClient({
      pollIntervalMs: 15000,
      onEvent: dispatchBridgeEvent
    });

    if (syncClient && typeof syncClient.start === 'function') {
      syncClient.start();
    }

    if (!lifecycleBound && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      lifecycleBound = true;
      window.addEventListener('online', () => {
        if (syncClient && typeof syncClient.start === 'function') {
          try { syncClient.start(); } catch (_) {}
        }
      });
      window.addEventListener('pagehide', () => {
        stopRealtimeBridge();
      });
    }

    return syncClient;
  }

  const bridge = {
    syncUiFromSession,
    activateOnServer,
    verifyCardOnServer,
    pushMessageToServer,
    startRealtimeBridge,
    stopRealtimeBridge,
    client: () => syncClient
  };

  window.SanadBridge = bridge;

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', startRealtimeBridge, { once: true });
    } else {
      startRealtimeBridge();
    }
  }

  return bridge;
}

attachSanadServerBridge();
