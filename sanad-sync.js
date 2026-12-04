(() => {
  'use strict';

  if (typeof window === 'undefined' || typeof location === 'undefined' || typeof WebSocket === 'undefined') {
    return;
  }

  const WS_PROTOCOL = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const WS_URL = `${WS_PROTOCOL}//${location.host}/ws`;
  const MAX_QUEUE_SIZE = 200;

  let socket = null;
  let currentId = null;
  let currentName = null;
  let reconnectTimer = null;
  let manualClose = false;
  const pendingQueue = [];

  function toAsciiDigits(val) {
    return String(val === undefined || val === null ? '' : val)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
  }

  function normalizeId(raw) {
    return toAsciiDigits(raw || '').trim().toLowerCase();
  }

  function isBrowserOnline() {
    return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  }

  function enqueuePayload(payload) {
    if (pendingQueue.length >= MAX_QUEUE_SIZE) {
      pendingQueue.shift();
    }
    pendingQueue.push(payload);
  }

  function flushQueue() {
    while (socket && socket.readyState === WebSocket.OPEN && pendingQueue.length > 0) {
      const item = pendingQueue.shift();
      try {
        socket.send(JSON.stringify(item));
      } catch (_) {
        pendingQueue.unshift(item);
        break;
      }
    }
  }

  function sendRaw(payload, queueIfOffline = false) {
    if (socket && socket.readyState === WebSocket.OPEN) {
      try {
        socket.send(JSON.stringify(payload));
        return true;
      } catch (_) {}
    }
    if (queueIfOffline) {
      enqueuePayload(payload);
    }
    return false;
  }

  function dispatchWindowEvent(eventName, detail) {
    try {
      window.dispatchEvent(new CustomEvent(eventName, { detail }));
    } catch (_) {}
  }

  function scheduleReconnect() {
    if (!currentId || manualClose) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      connect();
    }, 2500);
  }

  function connect() {
    if (!currentId) return;
    clearTimeout(reconnectTimer);

    let wsInstance = null;
    try {
      wsInstance = new WebSocket(WS_URL);
    } catch (_) {
      scheduleReconnect();
      return;
    }

    socket = wsInstance;

    wsInstance.addEventListener('open', () => {
      if (socket !== wsInstance) return;
      const onlineNow = isBrowserOnline();
      sendRaw({ type: 'auth', userId: currentId, name: currentName || currentId });
      sendRaw({ type: 'presence', fromId: currentId, userId: currentId, online: onlineNow });
      flushQueue();
    });

    wsInstance.addEventListener('message', (event) => {
      if (socket !== wsInstance) return;
      let data = null;
      try {
        data = JSON.parse(event.data);
      } catch (_) {
        return;
      }
      if (!data || !data.type) return;

      if (data.type === 'presence') {
        const peerId = normalizeId(data.userId || data.fromId);
        if (!peerId || peerId === currentId) return;
        dispatchWindowEvent('sanad:presence', {
          peerId,
          online: Boolean(data.online)
        });
      } else if (data.type === 'message') {
        const senderId = normalizeId(data.fromId || data.threadId);
        const msg = data.message && typeof data.message === 'object' ? data.message : null;
        if (!senderId || !msg) return;
        dispatchWindowEvent('sanad:message', {
          threadId: senderId,
          groupId: data.groupId ? String(data.groupId).trim() : (msg.groupId ? String(msg.groupId).trim() : ''),
          message: Object.assign({}, msg, { mine: false })
        });
        if (msg.id) {
          sendRaw({
            type: 'receipt',
            fromId: currentId,
            toId: senderId,
            threadId: senderId,
            messageId: msg.id,
            status: 'delivered'
          }, true);
        }
      } else if (data.type === 'receipt') {
        const threadId = normalizeId(data.threadId || data.fromId);
        const messageId = String(data.messageId || '').trim();
        const status = String(data.status || '').trim();
        if (!threadId || !status) return;
        dispatchWindowEvent('sanad:receipt', {
          threadId,
          messageId,
          status
        });
      } else if (data.type === 'read-thread') {
        const readerId = normalizeId(data.fromId || data.threadId);
        if (!readerId) return;
        dispatchWindowEvent('sanad:receipt', {
          threadId: readerId,
          messageId: '',
          status: 'read'
        });
      } else if (data.type === 'delete-message') {
        const threadId = normalizeId(data.threadId || data.fromId);
        const messageId = String(data.messageId || '').trim();
        if (!threadId || !messageId) return;
        dispatchWindowEvent('sanad:delete_message', {
          threadId,
          messageId
        });
      } else if (data.type === 'call-signal') {
        dispatchWindowEvent('sanad:call-signal', Object.assign({}, data, {
          fromId: normalizeId(data.fromId),
          toId: normalizeId(data.toId)
        }));
      }
    });

    wsInstance.addEventListener('close', () => {
      if (socket === wsInstance) {
        socket = null;
      }
      if (manualClose) {
        manualClose = false;
        return;
      }
      scheduleReconnect();
    });

    wsInstance.addEventListener('error', () => {
      try {
        wsInstance.close();
      } catch (_) {}
    });
  }

  setInterval(() => {
    if (currentId && typeof document !== 'undefined' && document.visibilityState === 'visible') {
      sendRaw({ type: 'presence', fromId: currentId, userId: currentId, online: isBrowserOnline() });
    }
  }, 12000);

  window.addEventListener('online', () => {
    if (!currentId) return;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      connect();
    } else {
      sendRaw({ type: 'presence', fromId: currentId, userId: currentId, online: true });
      flushQueue();
    }
  });

  window.addEventListener('offline', () => {
    if (!currentId) return;
    sendRaw({ type: 'presence', fromId: currentId, userId: currentId, online: false }, false);
  });

  window.sanadSync = {
    bindIdentity(userId, name) {
      const clean = normalizeId(userId);
      if (!clean) return;
      const nextName = String(name || clean).trim();
      const changed = clean !== currentId || nextName !== currentName;
      currentId = clean;
      currentName = nextName;
      if (!changed && socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) {
        return;
      }
      clearTimeout(reconnectTimer);
      if (socket) {
        const oldSocket = socket;
        socket = null;
        manualClose = true;
        try {
          oldSocket.close();
        } catch (_) {}
      }
      manualClose = false;
      connect();
    },
    sendMessage(toId, message) {
      const target = normalizeId(toId);
      if (!currentId || !target || !message || typeof message !== 'object') return false;
      return sendRaw({
        type: 'message',
        fromId: currentId,
        toId: target,
        threadId: currentId,
        message
      }, true);
    },
    markRead(peerId) {
      const target = normalizeId(peerId);
      if (!currentId || !target) return false;
      return sendRaw({
        type: 'read-thread',
        fromId: currentId,
        toId: target,
        threadId: target
      }, true);
    },
    deleteMessageForBoth(toId, messageId) {
      const target = normalizeId(toId);
      const cleanMsgId = String(messageId || '').trim();
      if (!currentId || !target || !cleanMsgId) return false;
      return sendRaw({
        type: 'delete-message',
        fromId: currentId,
        toId: target,
        threadId: target,
        messageId: cleanMsgId
      }, true);
    },
    sendCallSignal(toId, signalData) {
      const target = normalizeId(toId);
      if (!currentId || !target) return false;
      return sendRaw({
        type: 'call-signal',
        fromId: currentId,
        toId: target,
        signal: signalData
      }, true);
    },
    getState() {
      return {
        userId: currentId,
        name: currentName,
        connected: Boolean(socket && socket.readyState === WebSocket.OPEN),
        queuedCount: pendingQueue.length
      };
    }
  };
})();