(function attachSanadServerBridge() {
  if (!window.SanadSyncApi) return;

  const Sync = window.SanadSyncApi;
  let syncClient = null;

  function syncUiFromSession() {
    const sess = Sync.loadSession();
    if (!sess) return;
    if (typeof state === 'object' && state) {
      state.user = Object.assign({}, state.user || {}, {
        name: sess.subscriberName || state.user?.name || 'مشترك سند',
        cardNumber: sess.cardNumber || state.user?.cardNumber || '',
        tier: sess.tier || state.user?.tier || 'POP',
        activated: Boolean(sess.activated || sess.cardNumber)
      });
      if (sess.lang && typeof I18N === 'object' && I18N[sess.lang]) {
        state.lang = sess.lang;
      }
    }
  }

  async function activateOnServer(payload) {
    try {
      const res = await Sync.apiRequest('/api/onboarding/activate', {
        method: 'POST',
        body: payload
      });
      if (res && res.ok && res.card) {
        Sync.saveSession({
          activated: false,
          subscriberName: res.card.subscriberName || payload.subscriberName,
          cardNumber: res.card.cardNumber,
          code: res.card.code,
          tier: res.card.tier,
          segment: res.card.segment,
          contact: res.card.contact
        });
        syncUiFromSession();
      }
      return res;
    } catch (_) {
      return { ok: false, offline: true, error: 'NETWORK_UNAVAILABLE' };
    }
  }

  async function verifyCardOnServer(cardNumber, code) {
    try {
      const res = await Sync.verifyCard(cardNumber, code);
      if (res && res.ok && res.card) {
        Sync.saveSession({
          activated: true,
          subscriberName: res.card.subscriberName,
          cardNumber: res.card.cardNumber,
          code: Sync.normalizeCode(code),
          tier: res.card.tier,
          segment: res.card.segment
        });
        syncUiFromSession();
      }
      return res;
    } catch (_) {
      return { ok: false, offline: true, error: 'NETWORK_UNAVAILABLE' };
    }
  }

  async function pushMessageToServer(msgObj) {
    try {
      return await Sync.sendMessage({
        threadId: msgObj.threadId || 'general',
        senderId: msgObj.senderId || Sync.loadSession().cardNumber || 'guest',
        senderName: msgObj.senderName || Sync.loadSession().subscriberName || 'مشترك سند',
        text: msgObj.text || '',
        attachmentUrl: msgObj.attachmentUrl || '',
        attachmentName: msgObj.attachmentName || '',
        attachmentType: msgObj.attachmentType || ''
      });
    } catch (_) {
      return { ok: false, offline: true };
    }
  }

  function startRealtimeBridge() {
    syncUiFromSession();
    if (syncClient) {
      try { syncClient.stop(); } catch (_) {}
    }

    syncClient = Sync.createSanadSyncClient({
      pollIntervalMs: 15000,
      onEvent: function (ev) {
        if (!ev || !ev.type) return;
        if (ev.type === 'new_message' || ev.type === 'chat_message') {
          if (typeof handleIncomingServerMessage === 'function' && ev.message) {
            handleIncomingServerMessage(ev.message);
          }
        } else if (ev.type === 'poll_updated' && ev.poll) {
          if (typeof handleServerPollUpdate === 'function') {
            handleServerPollUpdate(ev.poll);
          }
        } else if (ev.type === 'call_signal') {
          if (typeof handleServerCallSignal === 'function') {
            handleServerCallSignal(ev);
          }
        }
      }
    });

    syncClient.start();
  }

  window.SanadBridge = {
    syncUiFromSession,
    activateOnServer,
    verifyCardOnServer,
    pushMessageToServer,
    startRealtimeBridge,
    client: () => syncClient
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startRealtimeBridge);
  } else {
    startRealtimeBridge();
  }
})();
