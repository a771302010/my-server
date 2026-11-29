(() => {
  const WS_PROTOCOL = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const WS_URL = `${WS_PROTOCOL}//${location.host}/ws`;

  let socket = null;
  let currentId = null;
  let currentName = null;
  let reconnectTimer = null;
  let manualClose = false;
  const pendingQueue = [];

  function normalizeId(raw) {
    return String(raw || '').replace(/[^\d+]/g, '').trim();
  }

  function flushQueue() {
    while (socket && socket.readyState === WebSocket.OPEN && pendingQueue.length > 0) {
      const item = pendingQueue.shift();
      try {
        socket.send(JSON.stringify(item));
      } catch {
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
      } catch {}
    }
    if (queueIfOffline) {
      pendingQueue.push(payload);
    }
    return false;
  }

  function connect() {
    if (!currentId) return;
    clearTimeout(reconnectTimer);
    try {
      socket = new WebSocket(WS_URL);
    } catch {
      scheduleReconnect();
      return;
    }

    socket.addEventListener('open', () => {
      sendRaw({ type: 'auth', userId: currentId, name: currentName || currentId });
      sendRaw({ type: 'presence', fromId: currentId, userId: currentId, online: true });
      flushQueue();
    });

    socket.addEventListener('message', (event) => {
      let data = null;
      try {
        data = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!data || !data.type) return;

      if (data.type === 'presence') {
        const peerId = normalizeId(data.userId || data.fromId);
        if (!peerId) return;
        window.dispatchEvent(new CustomEvent('sanad:presence', {
          detail: { peerId, online: Boolean(data.online) }
        }));
      } else if (data.type === 'message') {
        const senderId = normalizeId(data.fromId || data.threadId);
        window.dispatchEvent(new CustomEvent('sanad:message', {
          detail: { threadId: senderId, message: data.message }
        }));
        if (data.message && data.message.id) {
          sendRaw({
            type: 'receipt',
            fromId: currentId,
            toId: senderId,
            messageId: data.message.id,
            status: 'delivered'
          }, true);
        }
      } else if (data.type === 'receipt') {
        window.dispatchEvent(new CustomEvent('sanad:receipt', {
          detail: {
            threadId: normalizeId(data.threadId || data.fromId),
            messageId: data.messageId,
            status: data.status
          }
        }));
      } else if (data.type === 'call-signal') {
        window.dispatchEvent(new CustomEvent('sanad:call-signal', {
          detail: Object.assign({}, data, { fromId: normalizeId(data.fromId) })
        }));
      }
    });

    socket.addEventListener('close', () => {
      socket = null;
      if (manualClose) {
        manualClose = false;
        return;
      }
      scheduleReconnect();
    });

    socket.addEventListener('error', () => {
      try { socket.close(); } catch {}
    });
  }

  function scheduleReconnect() {
    if (!currentId) return;
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, 2500);
  }

  setInterval(() => {
    if (currentId && document.visibilityState === 'visible') {
      sendRaw({ type: 'presence', fromId: currentId, userId: currentId, online: true });
    }
  }, 12000);

  window.sanadSync = {
    bindIdentity(userId, name) {
      const clean = normalizeId(userId);
      if (!clean) return;
      currentId = clean;
      currentName = String(name || clean).trim();
      clearTimeout(reconnectTimer);
      if (socket) {
        manualClose = true;
        try { socket.close(); } catch {}
        socket = null;
      }
      manualClose = false;
      connect();
    },
    sendMessage(toId, message) {
      const target = normalizeId(toId);
      if (!currentId || !target) return false;
      return sendRaw({
        type: 'message',
        fromId: currentId,
        toId: target,
        message
      }, true);
    },
    markRead(peerId) {
      const target = normalizeId(peerId);
      if (!currentId || !target) return false;
      return sendRaw({
        type: 'read-thread',
        fromId: currentId,
        toId: target
      }, true);
    },
    deleteMessageForBoth(toId, messageId) {
      const target = normalizeId(toId);
      if (!currentId || !target || !messageId) return false;
      return sendRaw({
        type: 'delete-message',
        fromId: currentId,
        toId: target,
        messageId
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
    }
  };
})();
