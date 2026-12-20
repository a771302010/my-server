'use strict';

const WebSocket = require('ws');

let config = { version: '1.0.0', heartbeatIntervalMs: 25000, maxWsPayloadBytes: 8 * 1024 * 1024 };
try {
  const envMod = require('../config/env');
  if (envMod && envMod.config) config = Object.assign({}, config, envMod.config);
} catch (_) {}

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1776));
}

function normPeerId(raw) {
  if (!raw) return '';
  const s = toAsciiDigits(raw).trim();
  if (!s) return '';
  if (s.startsWith('+')) {
    return s.slice(1).replace(/[^0-9]/g, '');
  }
  const digits = s.replace(/[^0-9]/g, '');
  if (digits.length >= 4) return digits;
  return s.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
}

function normGroupId(raw) {
  return toAsciiDigits(raw).trim().slice(0, 80);
}

function createFallbackHubDb() {
  const state = {
    messages: [],
    groups: {},
    presence: {}
  };

  return {
    state,
    saveMessage(msg) {
      const id = String(msg && msg.id ? msg.id : `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
      const record = Object.assign({}, msg, { id });
      const idx = state.messages.findIndex((m) => m && String(m.id) === id);
      if (idx >= 0) {
        state.messages[idx] = Object.assign({}, state.messages[idx], record);
        return state.messages[idx];
      }
      state.messages.push(record);
      if (state.messages.length > 1000) {
        state.messages = state.messages.slice(-1000);
      }
      return record;
    },
    updateMessageStatus(msgId, status) {
      const m = state.messages.find((item) => item && String(item.id) === String(msgId));
      if (!m) return null;
      m.status = status;
      m.statusUpdatedAt = Date.now();
      return m;
    },
    editOrDeleteMessage(payload = {}) {
      const targetId = String(payload.messageId || payload.msgId || payload.id || '');
      const m = state.messages.find((item) => item && String(item.id) === targetId);
      if (!m) return null;

      const act = String(payload.action || payload.scope || '').trim();
      const actor = normPeerId(payload.actorId || payload.from || payload.senderId || '');
      const sender = normPeerId(m.from || m.senderId || '');

      if (
        actor &&
        sender &&
        actor !== sender &&
        (act === 'edit' || payload.text !== undefined || act === 'delete_both' || act === 'both' || act === 'delete')
      ) {
        return { error: 'forbidden', message: m };
      }

      if (act === 'delete_both' || act === 'both' || act === 'delete') {
        m.deletedForAll = true;
        m.deletedAt = Date.now();
      } else if (act === 'delete_me' || act === 'me') {
        m.deletedForMe = true;
      } else if (payload.text !== undefined) {
        m.text = String(payload.text);
        m.edited = true;
        m.editedAt = Date.now();
      }
      return m;
    },
    updatePresence(peerId, online, name = '', mode = '') {
      const key = normPeerId(peerId);
      if (!key) return null;
      const presenceMode = mode || (online ? 'online' : 'offline');
      const entry = {
        peerId: key,
        online: Boolean(online) && presenceMode === 'online',
        presence: presenceMode,
        name: String(name || '').trim(),
        updatedAt: Date.now()
      };
      state.presence[key] = entry;
      return entry;
    },
    getPresenceMap() {
      return Object.assign({}, state.presence);
    },
    upsertGroup(group) {
      if (!group || !group.id) return null;
      const key = normGroupId(group.id);
      const members = Array.isArray(group.members)
        ? [...new Set(group.members.map(normPeerId).filter(Boolean))]
        : (state.groups[key] && state.groups[key].members) || [];
      const next = Object.assign({}, state.groups[key] || {}, group, { id: key, members, updatedAt: Date.now() });
      state.groups[key] = next;
      return next;
    }
  };
}

function loadHubDb() {
  const candidates = ['../storage/db', '../core/store'];
  for (const modPath of candidates) {
    try {
      const loaded = require(modPath);
      if (loaded) return loaded;
    } catch (err) {
      const isTargetMissing =
        err &&
        err.code === 'MODULE_NOT_FOUND' &&
        String(err.message || '').includes(modPath.split('/').pop());
      if (!isTargetMissing && (!err || err.code !== 'MODULE_NOT_FOUND')) {
        throw err;
      }
    }
  }
  return createFallbackHubDb();
}

const hubModule = loadHubDb();
const db = (hubModule && hubModule.db) || hubModule || createFallbackHubDb();

class WsHub {
  constructor() {
    this.wss = null;
    this.clients = new Set();
    this.peerSockets = new Map();
    this.heartbeatTimer = null;
    this.recentMsgIds = new Map();
  }

  ensureWss() {
    if (!this.wss) {
      this.wss = new WebSocket.Server({
        noServer: true,
        maxPayload: Number(config.maxWsPayloadBytes) || 8 * 1024 * 1024
      });
      this.bindWssEvents();
    }
    return this.wss;
  }

  handleUpgrade(req, socket, head) {
    const wss = this.ensureWss();
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  }

  bindWssEvents() {
    if (!this.wss) return;

    this.wss.on('connection', (ws) => {
      const meta = {
        peerId: '',
        name: '',
        presence: 'online',
        isAlive: true,
        connectedAt: Date.now()
      };
      ws._meta = meta;
      this.clients.add(ws);

      ws.on('pong', () => {
        meta.isAlive = true;
        if (meta.peerId && typeof db.updatePresence === 'function') {
          db.updatePresence(meta.peerId, meta.presence === 'online', meta.name, meta.presence);
        }
      });

      ws.on('message', (raw) => {
        this.handleIncoming(ws, raw);
      });

      ws.on('close', () => {
        this.removeSocket(ws);
      });

      ws.on('error', () => {
        this.removeSocket(ws);
      });

      const presence = typeof db.getPresenceMap === 'function' ? db.getPresenceMap() : {};
      this.sendJson(ws, {
        type: 'hello',
        serverTime: Date.now(),
        version: config.version,
        presence
      });
    });

    const intervalMs = Number(config && config.heartbeatIntervalMs) || 25000;
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.heartbeatTimer = setInterval(() => {
      this.pruneRecentMsgIds();
      for (const ws of this.clients) {
        if (!ws._meta || ws._meta.isAlive === false) {
          this.removeSocket(ws);
          try {
            ws.terminate();
          } catch (_) {}
          continue;
        }
        ws._meta.isAlive = false;
        try {
          ws.ping();
        } catch (_) {}
      }
    }, intervalMs);

    if (this.heartbeatTimer && typeof this.heartbeatTimer.unref === 'function') {
      this.heartbeatTimer.unref();
    }
  }

  pruneRecentMsgIds() {
    const now = Date.now();
    for (const [id, ts] of this.recentMsgIds.entries()) {
      if (now - ts > 120_000) this.recentMsgIds.delete(id);
    }
  }

  attach(server) {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.wss = new WebSocket.Server({
      server,
      maxPayload: Number(config.maxWsPayloadBytes) || 8 * 1024 * 1024
    });
    this.bindWssEvents();
  }

  close() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.wss) {
      try {
        this.wss.close();
      } catch (_) {}
      this.wss = null;
    }
    this.clients.clear();
    this.peerSockets.clear();
    this.recentMsgIds.clear();
  }

  bindPeer(ws, peerId, name = '', mode = 'online') {
    const cleanId = normPeerId(peerId);
    if (!cleanId || !ws || !ws._meta) return '';
    if (ws._meta.peerId && ws._meta.peerId !== cleanId) {
      const oldSet = this.peerSockets.get(ws._meta.peerId);
      if (oldSet) {
        oldSet.delete(ws);
        if (!oldSet.size) {
          this.peerSockets.delete(ws._meta.peerId);
          if (typeof db.updatePresence === 'function') {
            db.updatePresence(ws._meta.peerId, false, ws._meta.name, 'offline');
          }
        }
      }
    }
    ws._meta.peerId = cleanId;
    ws._meta.presence = mode || 'online';
    if (name) ws._meta.name = String(name).trim();
    if (!this.peerSockets.has(cleanId)) {
      this.peerSockets.set(cleanId, new Set());
    }
    this.peerSockets.get(cleanId).add(ws);
    if (typeof db.updatePresence === 'function') {
      db.updatePresence(cleanId, ws._meta.presence === 'online', ws._meta.name, ws._meta.presence);
    }
    return cleanId;
  }

  removeSocket(ws) {
    this.clients.delete(ws);
    const pid = ws && ws._meta ? ws._meta.peerId : '';
    if (pid && this.peerSockets.has(pid)) {
      const set = this.peerSockets.get(pid);
      set.delete(ws);
      if (!set.size) {
        this.peerSockets.delete(pid);
        if (typeof db.updatePresence === 'function') {
          db.updatePresence(pid, false, ws._meta ? ws._meta.name : '', 'offline');
        }
        this.broadcastPresence();
      }
    }
  }

  sendJson(ws, obj) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    try {
      ws.send(JSON.stringify(obj));
    } catch (_) {}
  }

  sendToPeer(peerId, obj, excludeWs = null) {
    const cleanId = normPeerId(peerId);
    if (!cleanId) return;
    const set = this.peerSockets.get(cleanId);
    if (!set) return;
    for (const sock of set) {
      if (sock !== excludeWs && sock.readyState === WebSocket.OPEN) {
        this.sendJson(sock, obj);
      }
    }
  }

  sendToGroupMembers(groupId, obj, excludeWs = null) {
    const gid = normGroupId(groupId);
    const grp = gid && db.state && db.state.groups ? db.state.groups[gid] : null;
    if (grp && Array.isArray(grp.members) && grp.members.length) {
      for (const memberId of grp.members) {
        this.sendToPeer(memberId, obj, excludeWs);
      }
      return true;
    }
    return false;
  }

  broadcastAll(obj, excludeWs = null) {
    for (const sock of this.clients) {
      if (sock !== excludeWs && sock.readyState === WebSocket.OPEN) {
        this.sendJson(sock, obj);
      }
    }
  }

  broadcastToTargets(payload, targets = null) {
    if (!Array.isArray(targets) || !targets.length) {
      this.broadcastAll(payload);
      return;
    }
    const sentSockets = new Set();
    for (const target of targets) {
      const cleanId = normPeerId(target);
      if (!cleanId) continue;
      const set = this.peerSockets.get(cleanId);
      if (!set) continue;
      for (const sock of set) {
        if (!sentSockets.has(sock) && sock.readyState === WebSocket.OPEN) {
          sentSockets.add(sock);
          this.sendJson(sock, payload);
        }
      }
    }
  }

  broadcast(payload, targets = null) {
    this.broadcastToTargets(payload, targets);
  }

  broadcastPresence() {
    const presence = typeof db.getPresenceMap === 'function' ? db.getPresenceMap() : {};
    this.broadcastAll({
      type: 'presence',
      presence,
      ts: Date.now()
    });
  }

  handleIncoming(ws, rawBuffer) {
    let msg;
    try {
      const rawStr = Buffer.isBuffer(rawBuffer)
        ? rawBuffer.toString('utf8')
        : String(rawBuffer || '');
      msg = JSON.parse(rawStr);
    } catch (_) {
      return;
    }
    if (!msg || typeof msg !== 'object') return;

    if (ws && ws._meta) {
      ws._meta.isAlive = true;
    }

    if (msg.type === 'ping') {
      this.sendJson(ws, { type: 'pong', ts: Date.now() });
      return;
    }

    const mode = String(msg.presence || msg.mode || (ws && ws._meta ? ws._meta.presence : 'online'));
    const fromId = normPeerId(msg.from || msg.peerId || msg.sanadId || (ws && ws._meta ? ws._meta.peerId : ''));
    if (fromId) {
      this.bindPeer(ws, fromId, msg.fromName || msg.name || (ws && ws._meta ? ws._meta.name : '') || '', mode);
    }

    if (msg.type === 'register' || msg.type === 'register_sanad' || msg.type === 'heartbeat' || msg.type === 'presence_update') {
      if (fromId) {
        const online = mode === 'online';
        if (typeof db.updatePresence === 'function') {
          db.updatePresence(fromId, online, msg.fromName || msg.name || (ws && ws._meta ? ws._meta.name : '') || '', mode);
        }
        this.broadcastAll({
          type: 'presence_update',
          sanadId: fromId,
          peerId: fromId,
          presence: mode,
          online
        }, ws);
      }
      this.sendJson(ws, {
        type: 'pong',
        ts: Date.now(),
        presence: typeof db.getPresenceMap === 'function' ? db.getPresenceMap() : {}
      });
      return;
    }

    if (msg.type === 'key_exchange') {
      const toId = normPeerId(msg.to);
      if (toId && msg.pubKey) {
        this.sendToPeer(toId, {
          type: 'key_exchange',
          from: fromId,
          to: toId,
          pubKey: msg.pubKey,
          ts: Date.now()
        }, ws);
      }
      return;
    }

    if (msg.type === 'read_receipt') {
      const toId = normPeerId(msg.to);
      const id = String(msg.id || '').trim();
      if (id) {
        if (typeof db.updateMessageStatus === 'function') db.updateMessageStatus(id, 'read');
        const payload = { type: 'read_receipt', id, from: fromId, to: toId, ts: Date.now() };
        if (toId) this.sendToPeer(toId, payload, ws);
        else this.broadcastAll(payload, ws);
      }
      return;
    }

    if (msg.type === 'delete_message') {
      const id = String(msg.id || '').trim();
      const toId = normPeerId(msg.to);
      if (id) {
        if (typeof db.editOrDeleteMessage === 'function') {
          db.editOrDeleteMessage({ id, action: 'delete_both', actorId: fromId });
        }
        const payload = { type: 'delete_message', id, from: fromId, to: toId, ts: Date.now() };
        if (toId) {
          this.sendToPeer(toId, payload, ws);
          if (fromId && fromId !== toId) this.sendToPeer(fromId, payload, ws);
        } else {
          this.broadcastAll(payload, ws);
        }
      }
      return;
    }

    if (msg.type === 'chat' || msg.type === 'message' || msg.type === 'new_message') {
      const incomingMsg = msg.message && typeof msg.message === 'object' ? msg.message : msg;
      if (!incomingMsg || typeof incomingMsg !== 'object') return;

      const msgKey = String(incomingMsg.id || incomingMsg.clientMsgId || '').trim();
      if (msgKey && this.recentMsgIds.has(msgKey)) {
        this.sendJson(ws, {
          type: 'ack',
          msgId: msgKey,
          clientMsgId: incomingMsg.clientMsgId || msgKey,
          status: 'sent',
          deduped: true,
          timestamp: Date.now()
        });
        return;
      }

      const toId = normPeerId(incomingMsg.to || incomingMsg.recipientPhone);
      const groupId = normGroupId(
        incomingMsg.groupId || (incomingMsg.threadId && incomingMsg.threadId !== 'direct' ? incomingMsg.threadId : '')
      );
      const senderId = normPeerId(incomingMsg.from || incomingMsg.senderId || fromId);

      const payloadToSave = Object.assign({}, incomingMsg, {
        from: senderId,
        to: toId,
        groupId,
        status: 'sent',
        timestamp: Number(toAsciiDigits(incomingMsg.timestamp || Date.now())) || Date.now()
      });

      const saved = typeof db.saveMessage === 'function'
        ? db.saveMessage(payloadToSave)
        : Object.assign({}, payloadToSave, { id: payloadToSave.id || `msg_${Date.now()}` });

      if (saved && saved.id) {
        this.recentMsgIds.set(String(saved.id), Date.now());
      }

      const outgoing = Object.assign({}, incomingMsg, {
        type: 'new_message',
        id: saved.id,
        clientMsgId: saved.clientMsgId,
        from: saved.from || senderId,
        fromName: saved.fromName || incomingMsg.senderName || '',
        to: saved.to || toId,
        groupId: saved.groupId || groupId,
        kind: saved.kind,
        text: saved.text,
        enc: saved.enc,
        encrypted: saved.encrypted,
        mediaUrl: saved.mediaUrl,
        mediaName: saved.mediaName,
        mediaType: saved.mediaType,
        mediaSize: saved.mediaSize,
        durationSec: saved.durationSec,
        replyTo: saved.replyTo,
        status: 'sent',
        timestamp: saved.timestamp,
        message: saved
      });

      if (groupId) {
        if (!this.sendToGroupMembers(groupId, outgoing, ws)) {
          if (senderId) this.sendToPeer(senderId, outgoing, ws);
        }
      } else if (toId) {
        this.sendToPeer(toId, outgoing, ws);
        if (senderId && senderId !== toId) {
          this.sendToPeer(senderId, outgoing, ws);
        }
      }

      this.sendJson(ws, {
        type: 'ack',
        msgId: saved.id,
        clientMsgId: saved.clientMsgId,
        status: 'sent',
        timestamp: saved.timestamp
      });
      return;
    }

    if (msg.type === 'receipt' || msg.type === 'status') {
      const targetMsgId = toAsciiDigits(msg.msgId || msg.id || '').trim();
      const status = String(msg.status || 'delivered').trim();
      const updated = typeof db.updateMessageStatus === 'function'
        ? db.updateMessageStatus(targetMsgId, status)
        : null;
      const recipientId = normPeerId(msg.to || (updated ? updated.from : ''));
      const payload = {
        type: 'receipt',
        msgId: targetMsgId,
        status,
        by: fromId,
        ts: Date.now()
      };
      if (recipientId) {
        this.sendToPeer(recipientId, payload, ws);
      } else {
        this.broadcastAll(payload, ws);
      }
      return;
    }

    if (msg.type === 'edit_delete' || msg.type === 'message_action') {
      const cleanMsg = Object.assign({}, msg, {
        msgId: msg.msgId ? toAsciiDigits(msg.msgId).trim() : msg.msgId,
        id: msg.id ? toAsciiDigits(msg.id).trim() : msg.id,
        messageId: msg.messageId ? toAsciiDigits(msg.messageId).trim() : msg.messageId,
        actorId: fromId,
        groupId: normGroupId(msg.groupId)
      });
      const updated = typeof db.editOrDeleteMessage === 'function'
        ? db.editOrDeleteMessage(cleanMsg)
        : null;

      if (updated && updated.error === 'forbidden') {
        this.sendJson(ws, {
          type: 'action_denied',
          messageId: cleanMsg.messageId || cleanMsg.msgId || cleanMsg.id || '',
          reason: 'forbidden',
          ts: Date.now()
        });
        return;
      }

      const targetId = cleanMsg.messageId || cleanMsg.msgId || cleanMsg.id || '';
      const payload = Object.assign({}, cleanMsg, {
        type: 'edit_delete',
        messageId: targetId,
        updated,
        ts: Date.now()
      });

      const actionPayload = {
        type: 'message_action',
        messageId: targetId,
        action: cleanMsg.action || 'delete_both',
        scope: cleanMsg.scope || 'both',
        ts: Date.now()
      };

      if (cleanMsg.groupId) {
        this.sendToGroupMembers(cleanMsg.groupId, payload, ws);
        this.sendToGroupMembers(cleanMsg.groupId, actionPayload, ws);
      } else if (msg.to) {
        const targetPeer = normPeerId(msg.to);
        this.sendToPeer(targetPeer, payload, ws);
        this.sendToPeer(targetPeer, actionPayload, ws);
        if (fromId && fromId !== targetPeer) {
          this.sendToPeer(fromId, payload, ws);
        }
      }
      return;
    }

    if (msg.type === 'typing') {
      const groupId = normGroupId(msg.groupId);
      const toId = normPeerId(msg.to);
      const payload = {
        type: 'typing',
        from: fromId,
        fromName: msg.fromName || (ws && ws._meta ? ws._meta.name : '') || fromId,
        to: toId,
        groupId,
        active: msg.active !== undefined ? Boolean(msg.active) : Boolean(msg.isTyping),
        isTyping: msg.isTyping !== undefined ? Boolean(msg.isTyping) : Boolean(msg.active),
        ts: Date.now()
      };
      if (toId) {
        this.sendToPeer(toId, payload, ws);
      } else if (groupId) {
        this.sendToGroupMembers(groupId, payload, ws);
      }
      return;
    }

    if (msg.type === 'group_sync') {
      if (msg.group && msg.group.id && typeof db.upsertGroup === 'function') {
        const savedGrp = db.upsertGroup(Object.assign({}, msg.group, {
          id: normGroupId(msg.group.id),
          members: Array.isArray(msg.group.members)
            ? msg.group.members.map((m) => normPeerId(m)).filter(Boolean)
            : msg.group.members
        }));
        if (savedGrp) {
          const payload = { type: 'group_sync', group: savedGrp, ts: Date.now() };
          for (const memberId of savedGrp.members || []) {
            this.sendToPeer(memberId, payload, ws);
          }
        }
      }
      return;
    }

    if (
      (msg.type && String(msg.type).startsWith('call_')) ||
      msg.type === 'group_call_state' ||
      msg.type === 'call_signal' ||
      msg.type === 'webrtc_offer' ||
      msg.type === 'webrtc_answer' ||
      msg.type === 'webrtc_ice' ||
      msg.type === 'ice_candidate'
    ) {
      const signalObj = msg.signal && typeof msg.signal === 'object' ? msg.signal : msg;
      const targetId = normPeerId(signalObj.to || msg.to || msg.targetPeerId);
      const groupId = normGroupId(signalObj.groupId || msg.groupId);
      const payload = {
        type: 'call_signal',
        signal: Object.assign({}, signalObj, {
          from: normPeerId(signalObj.from || fromId),
          to: targetId,
          groupId,
          ts: Date.now()
        })
      };
      if (targetId) {
        this.sendToPeer(targetId, payload, ws);
      } else if (groupId) {
        this.sendToGroupMembers(groupId, payload, ws);
      }
    }
  }
}

const wsHub = new WsHub();
module.exports = { wsHub, normPeerId, broadcast: (p, t) => wsHub.broadcast(p, t) };
