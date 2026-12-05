(() => {
  'use strict';

  let ws = null;
  let reconnectAttempt = 0;
  let reconnectTimer = null;
  let heartbeatTimer = null;
  let isSyncing = false;
  let networkListenersBound = false;

  function safeSetState(updaterOrPatch, reason) {
    const stMod = window.SanadState;
    if (!stMod || typeof stMod.setState !== 'function') return;
    stMod.setState(updaterOrPatch, reason);
  }

  function safeGetState() {
    const stMod = window.SanadState;
    if (stMod && typeof stMod.getState === 'function') {
      return stMod.getState();
    }
    return {
      activeAccountId: '',
      messages: [],
      outbox: [],
      groups: [],
      presence: {},
      unreadByPane: { chats: 0, groups: 0 }
    };
  }

  function safeGetAccount() {
    const stMod = window.SanadState;
    if (stMod && typeof stMod.getActiveAccount === 'function') {
      return stMod.getActiveAccount();
    }
    return null;
  }

  function cleanPeerId(raw) {
    const stMod = window.SanadState;
    if (stMod && typeof stMod.cleanId === 'function') {
      return stMod.cleanId(raw);
    }
    return String(raw || '').trim();
  }

  function playSoundSafe(type, options) {
    const mediaMod = window.SanadAudioMedia || window.sanadAudioMedia;
    if (mediaMod && typeof mediaMod.playNotificationSound === 'function') {
      try {
        mediaMod.playNotificationSound(type, options);
      } catch (_) {}
    }
  }

  function getWsUrl() {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}`;
  }

  function sendWsJson(payload) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(JSON.stringify(payload));
      return true;
    } catch (_) {
      return false;
    }
  }

  function registerCurrentPeer() {
    const acc = safeGetAccount();
    const peerId = cleanPeerId(acc?.id);
    if (!peerId) return;
    sendWsJson({
      type: 'register',
      from: peerId,
      fromName: acc?.name || peerId
    });
  }

  function bindNetworkListenersOnce() {
    if (networkListenersBound || typeof window === 'undefined') return;
    networkListenersBound = true;

    window.addEventListener('offline', () => {
      clearTimeout(reconnectTimer);
      safeSetState({ connectionState: 'offline' }, 'net-offline');
    });

    window.addEventListener('online', () => {
      reconnectAttempt = 0;
      safeSetState({ connectionState: 'reconnecting' }, 'net-online');
      connectWs();
    });
  }

  function connectWs() {
    bindNetworkListenersOnce();

    if (!navigator.onLine) {
      safeSetState({ connectionState: 'offline' }, 'ws-offline');
      return;
    }
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    clearTimeout(reconnectTimer);
    safeSetState(
      { connectionState: reconnectAttempt > 0 ? 'reconnecting' : 'connecting' },
      'ws-connecting'
    );

    let socket;
    try {
      socket = new WebSocket(getWsUrl());
    } catch (_) {
      scheduleReconnect();
      return;
    }
    ws = socket;

    socket.onopen = () => {
      if (ws !== socket) return;
      reconnectAttempt = 0;
      safeSetState({ connectionState: 'connected' }, 'ws-open');
      registerCurrentPeer();
      flushOutbox();
      requestSync();

      clearInterval(heartbeatTimer);
      heartbeatTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          const acc = safeGetAccount();
          sendWsJson({
            type: 'heartbeat',
            from: cleanPeerId(acc?.id),
            fromName: acc?.name || ''
          });
        }
      }, 25000);
    };

    socket.onmessage = (event) => {
      if (ws !== socket) return;
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch (_) {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'hello' || msg.type === 'presence' || msg.type === 'pong') {
        if (msg.presence && typeof msg.presence === 'object') {
          safeSetState({ presence: msg.presence }, 'presence');
        }
        return;
      }

      if (msg.type === 'typing') {
        const fromId = cleanPeerId(msg.from);
        if (!fromId) return;
        safeSetState((prev) => ({
          ...prev,
          typingByPeer: {
            ...(prev.typingByPeer || {}),
            [fromId]: Boolean(msg.isTyping)
          }
        }), 'typing-in');
        return;
      }

      if (msg.type === 'ack') {
        const targetId = msg.clientMsgId || msg.msgId;
        safeSetState((prev) => ({
          ...prev,
          outbox: (prev.outbox || []).filter((item) => item.id !== targetId && item.clientMsgId !== targetId),
          messages: (prev.messages || []).map((m) =>
            (m.id === targetId || m.clientMsgId === targetId) ? { ...m, status: 'sent' } : m
          )
        }), 'msg-ack');
        return;
      }

      if (msg.type === 'chat') {
        const st = safeGetState();
        const myId = cleanPeerId(st.activeAccountId);
        const fromId = cleanPeerId(msg.from);

        safeSetState((prev) => {
          const msgs = prev.messages || [];
          const exists = msgs.some(
            (m) => m.id === msg.id || (msg.clientMsgId && m.clientMsgId === msg.clientMsgId)
          );
          const nextMsgs = exists
            ? msgs.map((m) => (m.id === msg.id ? { ...m, ...msg } : m))
            : [...msgs, msg];

          const nextUnread = { ...(prev.unreadByPane || { chats: 0, groups: 0 }) };
          if (fromId && fromId !== myId) {
            if (msg.groupId && prev.activePane !== 'groups') {
              nextUnread.groups = (nextUnread.groups || 0) + 1;
            } else if (!msg.groupId && prev.activePane !== 'chats') {
              nextUnread.chats = (nextUnread.chats || 0) + 1;
            }
          }
          return { ...prev, messages: nextMsgs, unreadByPane: nextUnread };
        }, 'chat-in');

        if (fromId && fromId !== myId) {
          sendReceipt(msg.id, fromId, 'delivered');
          playSoundSafe('message');
        }
        return;
      }

      if (msg.type === 'receipt') {
        safeSetState((prev) => ({
          ...prev,
          messages: (prev.messages || []).map((m) =>
            (m.id === msg.msgId || m.clientMsgId === msg.msgId) ? { ...m, status: msg.status } : m
          )
        }), 'receipt-in');
        return;
      }

      if (msg.type === 'edit_delete' && msg.updated) {
        safeSetState((prev) => ({
          ...prev,
          messages: (prev.messages || []).map((m) =>
            m.id === msg.updated.id ? { ...m, ...msg.updated } : m
          )
        }), 'edit-delete-in');
        return;
      }

      if (msg.type === 'group_sync' && msg.group) {
        safeSetState((prev) => {
          const groups = prev.groups || [];
          const exists = groups.some((g) => g.id === msg.group.id);
          return {
            ...prev,
            groups: exists
              ? groups.map((g) => (g.id === msg.group.id ? msg.group : g))
              : [...groups, msg.group]
          };
        }, 'group-sync-in');
        return;
      }

      if (msg.type && (msg.type.startsWith('call_') || msg.type === 'group_call_state')) {
        if (msg.type === 'call_invite' || msg.type === 'call_offer') {
          playSoundSafe('call');
        }
        window.SanadCalls?.handleSignalMessage?.(msg);
      }
    };

    socket.onclose = () => {
      if (ws === socket) {
        clearInterval(heartbeatTimer);
        ws = null;
        scheduleReconnect();
      }
    };

    socket.onerror = () => {
      try {
        socket.close();
      } catch (_) {}
    };
  }

  function scheduleReconnect() {
    if (!navigator.onLine) {
      safeSetState({ connectionState: 'offline' }, 'reconnect-offline');
      return;
    }
    reconnectAttempt += 1;
    const computeBackoff = window.SanadState?.computeBackoffMs;
    const delay = typeof computeBackoff === 'function'
      ? computeBackoff(reconnectAttempt)
      : Math.min(30000, 1000 * Math.pow(2, Math.min(reconnectAttempt, 5)));

    safeSetState({ connectionState: 'reconnecting' }, 'reconnect-wait');
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => connectWs(), delay);
  }

  function enqueueAndSendMessage(msgObj) {
    if (!msgObj || typeof msgObj !== 'object') return;
    safeSetState((prev) => {
      const msgs = prev.messages || [];
      const outbox = prev.outbox || [];
      const exists = msgs.some((m) => m.id === msgObj.id);
      return {
        ...prev,
        messages: exists ? msgs : [...msgs, msgObj],
        outbox: [...outbox.filter((o) => o.id !== msgObj.id), msgObj]
      };
    }, 'enqueue-msg');

    if (!sendWsJson({ ...msgObj, type: 'chat' })) {
      requestSync();
    }
  }

  function flushOutbox() {
    const st = safeGetState();
    const outbox = Array.isArray(st.outbox) ? st.outbox : [];
    if (!outbox.length) return;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    for (const item of outbox) {
      if (!sendWsJson({ ...item, type: 'chat' })) break;
    }
  }

  function sendReceipt(msgId, to, status = 'delivered') {
    const acc = safeGetAccount();
    sendWsJson({
      type: 'receipt',
      msgId,
      from: cleanPeerId(acc?.id),
      to: cleanPeerId(to),
      status
    });
  }

  function sendEditOrDelete(payload) {
    if (!payload || typeof payload !== 'object') return;
    const acc = safeGetAccount();
    safeSetState((prev) => ({
      ...prev,
      messages: (prev.messages || []).map((m) => {
        if (m.id !== payload.msgId) return m;
        if (payload.action === 'delete') {
          return { ...m, deletedForAll: true, text: 'تم حذف هذه الرسالة', mediaUrl: '' };
        }
        if (payload.action === 'edit') {
          return { ...m, text: payload.text, editedAt: Date.now() };
        }
        return m;
      })
    }), 'local-edit-delete');

    sendWsJson({
      type: 'edit_delete',
      from: cleanPeerId(acc?.id),
      ...payload
    });
  }

  function sendTyping(to, isTyping = true) {
    const acc = safeGetAccount();
    sendWsJson({
      type: 'typing',
      from: cleanPeerId(acc?.id),
      fromName: acc?.name || '',
      to: cleanPeerId(to),
      isTyping: Boolean(isTyping)
    });
  }

  function sendGroupSync(groupObj) {
    if (!groupObj || typeof groupObj !== 'object') return;
    sendWsJson({ type: 'group_sync', group: groupObj });
  }

  function sendSignal(payload) {
    if (!payload || typeof payload !== 'object') return;
    const acc = safeGetAccount();
    sendWsJson({
      ...payload,
      from: cleanPeerId(acc?.id)
    });
  }

  async function requestSync() {
    if (isSyncing) return;
    isSyncing = true;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 7000) : null;

    try {
      const st = safeGetState();
      const acc = safeGetAccount();
      const peerId = cleanPeerId(acc?.id);
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller ? controller.signal : undefined,
        body: JSON.stringify({
          peerId,
          account: acc,
          messages: (st.outbox || []).slice(-50),
          groups: st.groups || []
        })
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data && data.ok) {
        safeSetState((prev) => {
          const map = new Map();
          for (const m of (prev.messages || [])) map.set(m.id, m);
          for (const m of (data.messages || [])) {
            const existing = map.get(m.id);
            map.set(m.id, existing ? { ...existing, ...m } : m);
          }

          const mergedGroups = [...(prev.groups || [])];
          for (const g of (data.groups || [])) {
            const idx = mergedGroups.findIndex((x) => x.id === g.id);
            if (idx >= 0) mergedGroups[idx] = { ...mergedGroups[idx], ...g };
            else mergedGroups.push(g);
          }

          return {
            ...prev,
            connectionState: 'connected',
            lastSyncAt: Date.now(),
            messages: Array.from(map.values()).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0)),
            groups: mergedGroups,
            presence: { ...(prev.presence || {}), ...(data.presence || {}) }
          };
        }, 'sync-ok');
      }
    } catch (_) {
      if (navigator.onLine) {
        safeSetState({ connectionState: 'reconnecting' }, 'sync-retry');
      }
    } finally {
      if (timer) clearTimeout(timer);
      isSyncing = false;
    }
  }

  window.SanadRealtime = {
    connectWs,
    registerCurrentPeer,
    enqueueAndSendMessage,
    flushOutbox,
    sendReceipt,
    sendEditOrDelete,
    sendTyping,
    sendGroupSync,
    sendSignal,
    requestSync
  };
})();