'use strict';

function createFallbackStore() {
  const state = {
    messages: [],
    users: {},
    groups: {},
    presence: {},
    pushSubscriptions: []
  };

  return {
    state,
    queryMessages({ peerId, groupId, since, limit } = {}) {
      const maxRows = Math.max(1, Math.min(500, Number(limit) || 200));
      const sinceTs = Number(since) || 0;
      return state.messages
        .filter((m) => {
          if (!m) return false;
          const ts = Number(m.timestamp || 0);
          if (sinceTs && ts && ts <= sinceTs) return false;
          if (groupId && String(m.groupId || '') !== String(groupId)) return false;
          if (peerId && String(m.from || '') !== String(peerId) && String(m.to || '') !== String(peerId)) {
            return false;
          }
          return true;
        })
        .slice(-maxRows);
    },
    saveMessage(msg) {
      const idx = state.messages.findIndex((x) => x && String(x.id) === String(msg.id));
      if (idx >= 0) {
        state.messages[idx] = Object.assign({}, state.messages[idx], msg);
        return state.messages[idx];
      }
      state.messages.push(msg);
      if (state.messages.length > 1000) {
        state.messages = state.messages.slice(-1000);
      }
      return msg;
    },
    updateMessageStatus(msgId, status) {
      const target = state.messages.find((m) => m && String(m.id) === String(msgId));
      if (!target) return null;
      target.status = status;
      target.statusUpdatedAt = Date.now();
      return target;
    },
    editOrDeleteMessage(payload = {}) {
      const id = String(payload.messageId || payload.msgId || payload.id || '');
      const action = String(payload.action || payload.scope || '').trim();
      const target = state.messages.find((m) => m && String(m.id) === id);
      if (!target) return null;
      if (action === 'delete_both' || action === 'both' || action === 'delete') {
        target.deletedForAll = true;
        target.deletedAt = Date.now();
      } else if (action === 'delete_me' || action === 'me') {
        target.deletedForMe = true;
      } else if (payload.text !== undefined) {
        target.text = String(payload.text);
        target.editedAt = Date.now();
      }
      return target;
    },
    updatePresence(peerId, online, name) {
      const entry = {
        peerId: String(peerId),
        online: Boolean(online),
        name: String(name || '').trim(),
        updatedAt: Date.now()
      };
      state.presence[String(peerId)] = entry;
      return entry;
    },
    getPresenceMap() {
      return Object.assign({}, state.presence);
    },
    upsertUser(user) {
      if (!user || !user.id) return null;
      const key = String(user.id);
      const next = Object.assign({}, state.users[key] || {}, user, { id: key, updatedAt: Date.now() });
      state.users[key] = next;
      return next;
    },
    upsertGroup(group) {
      if (!group || !group.id) return null;
      const key = String(group.id);
      const next = Object.assign({}, state.groups[key] || {}, group, { id: key, updatedAt: Date.now() });
      state.groups[key] = next;
      return next;
    },
    addPushSubscription(sub) {
      if (!sub) return;
      state.pushSubscriptions.push({ sub, createdAt: Date.now() });
      if (state.pushSubscriptions.length > 500) {
        state.pushSubscriptions = state.pushSubscriptions.slice(-500);
      }
    }
  };
}

function loadSyncDb() {
  const candidates = ['../storage/db', '../core/store'];
  for (const modPath of candidates) {
    try {
      const loaded = require(modPath);
      if (loaded) return loaded;
    } catch (err) {
      const isMissingTarget =
        err &&
        err.code === 'MODULE_NOT_FOUND' &&
        String(err.message || '').includes(modPath.split('/').pop());
      if (!isMissingTarget && (!err || err.code !== 'MODULE_NOT_FOUND')) {
        throw err;
      }
    }
  }
  return createFallbackStore();
}

const syncModule = loadSyncDb();
const db = (syncModule && syncModule.db) || syncModule || createFallbackStore();

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function cleanId(raw) {
  return toAsciiDigits(raw).trim();
}

function clampLimit(raw, fallback = 200) {
  const n = Number(toAsciiDigits(raw));
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(500, Math.floor(n));
}

function notifyRealtime(payload) {
  try {
    if (typeof syncModule.broadcast === 'function') {
      syncModule.broadcast(payload);
    } else if (typeof db.broadcast === 'function') {
      db.broadcast(payload);
    }
  } catch (_) {}
}

function sendJson(res, statusCode, payload) {
  const isNoContent = statusCode === 204;
  const body = isNoContent ? '' : JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let settled = false;
    const maxBytes = 8 * 1024 * 1024;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      const chunkStr = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk || '');
      raw += chunkStr;
      if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
        req.destroy();
        fail(new Error('Payload too large'));
      }
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (!raw || !raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        reject(new Error('Invalid JSON'));
      }
    });

    req.on('error', fail);
  });
}

function querySafeMessages({ peerId, groupId, since, limit }) {
  if (typeof db.queryMessages === 'function') {
    return db.queryMessages({ peerId, groupId, since, limit }) || [];
  }
  const all = Array.isArray(db.state && db.state.messages) ? db.state.messages : [];
  return all
    .filter((m) => {
      if (!m) return false;
      const ts = Number(m.timestamp || 0);
      if (since && ts && ts <= since) return false;
      if (groupId && String(m.groupId || '') !== groupId) return false;
      if (peerId && String(m.from || '') !== peerId && String(m.to || '') !== peerId) return false;
      return true;
    })
    .slice(-limit);
}

function parseRequestUrl(rawUrl) {
  try {
    const u = new URL(rawUrl || '/', 'http://localhost');
    const query = {};
    for (const [k, v] of u.searchParams.entries()) {
      query[k] = v;
    }
    const pathname = (u.pathname || '/').replace(/\/+$/, '') || '/';
    return { pathname, query };
  } catch (_) {
    const clean = String(rawUrl || '/').split('?')[0].replace(/\/+$/, '') || '/';
    return { pathname: clean, query: {} };
  }
}

async function handleSyncApi(req, res) {
  const { pathname, query } = parseRequestUrl(req.url);

  const isSyncPath = pathname.startsWith('/api/sync');
  const isAliasPath =
    pathname === '/api/messages/send' ||
    pathname === '/api/messages/action' ||
    pathname === '/api/calls/signal';

  if (!isSyncPath && !isAliasPath) {
    return false;
  }

  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return true;
  }

  try {
    if (req.method === 'GET' && (pathname === '/api/sync' || pathname === '/api/sync/state')) {
      const peerId = cleanId(query.peerId || query.userId || '');
      const groupId = cleanId(query.groupId || '');
      const since = Number(toAsciiDigits(query.since || 0)) || 0;
      const limit = clampLimit(query.limit, 200);

      const messages = querySafeMessages({ peerId, groupId, since, limit });
      const presence = typeof db.getPresenceMap === 'function' ? db.getPresenceMap() : {};
      const groups = Object.values((db.state && db.state.groups) || {});
      const users = Object.values((db.state && db.state.users) || {});

      sendJson(res, 200, {
        ok: true,
        serverTime: Date.now(),
        messages,
        presence,
        groups,
        users
      });
      return true;
    }

    if (req.method === 'GET' && pathname === '/api/sync/messages') {
      const peerId = cleanId(query.peerId || query.userId || '');
      const groupId = cleanId(query.groupId || '');
      const since = Number(toAsciiDigits(query.since || 0)) || 0;
      const limit = clampLimit(query.limit, 200);

      const messages = querySafeMessages({ peerId, groupId, since, limit });
      sendJson(res, 200, {
        ok: true,
        serverTime: Date.now(),
        messages
      });
      return true;
    }

    if (req.method === 'POST' && (pathname === '/api/sync/message' || pathname === '/api/messages/send')) {
      const body = await readBody(req);
      const msg = body && typeof body === 'object' ? body.message || body : null;
      const textVal = msg && msg.text !== undefined && msg.text !== null ? String(msg.text).trim() : '';
      const mediaVal = msg && (msg.mediaUrl || msg.audioDataUrl || msg.attachmentDataUrl)
        ? String(msg.mediaUrl || msg.audioDataUrl || msg.attachmentDataUrl).trim()
        : '';
      const kindVal = msg && (msg.kind || msg.attachmentName || msg.attachName)
        ? String(msg.kind || msg.attachmentName || msg.attachName).trim()
        : '';

      if (!msg || (!textVal && !mediaVal && !kindVal)) {
        sendJson(res, 400, { ok: false, error: 'Message content is required' });
        return true;
      }

      const threadId = String(msg.threadId || msg.groupId || 'general').trim();
      const normalizedMsg = Object.assign({}, msg, {
        id: cleanId(msg.id) || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        clientMsgId: cleanId(msg.clientMsgId || msg.id) || undefined,
        from: cleanId(msg.from || msg.senderId || ''),
        to: cleanId(msg.to || msg.recipientPhone || ''),
        groupId: cleanId(msg.groupId || (threadId !== 'direct' ? threadId : '')),
        threadId,
        timestamp: Number(toAsciiDigits(msg.timestamp || Date.now())) || Date.now()
      });

      const saved = typeof db.saveMessage === 'function' ? db.saveMessage(normalizedMsg) : normalizedMsg;
      notifyRealtime({ type: 'new_message', message: saved });
      sendJson(res, 200, { ok: true, message: saved });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/message/status') {
      const body = await readBody(req);
      const msgId = cleanId(body && (body.msgId || body.id || body.messageId));
      const status = String((body && body.status) || '').trim();
      if (!msgId || !status) {
        sendJson(res, 400, { ok: false, error: 'msgId and status are required' });
        return true;
      }
      const updated = typeof db.updateMessageStatus === 'function'
        ? db.updateMessageStatus(msgId, status)
        : { id: msgId, status };
      sendJson(res, 200, { ok: Boolean(updated), message: updated });
      return true;
    }

    if (req.method === 'POST' && (pathname === '/api/sync/message/action' || pathname === '/api/messages/action')) {
      const body = await readBody(req);
      const safeBody = body && typeof body === 'object' ? Object.assign({}, body) : {};
      if (safeBody.msgId) safeBody.msgId = cleanId(safeBody.msgId);
      if (safeBody.id) safeBody.id = cleanId(safeBody.id);
      if (safeBody.messageId) safeBody.messageId = cleanId(safeBody.messageId);

      const targetId = safeBody.messageId || safeBody.msgId || safeBody.id || '';
      const action = String(safeBody.action || safeBody.scope || 'delete_both').trim();

      const updated = typeof db.editOrDeleteMessage === 'function'
        ? db.editOrDeleteMessage(safeBody)
        : (targetId ? { id: targetId, action } : null);

      if (targetId) {
        notifyRealtime({
          type: 'message_action',
          messageId: targetId,
          action,
          scope: action === 'delete_me' ? 'me' : 'both'
        });
      }

      sendJson(res, 200, { ok: Boolean(updated || targetId), message: updated || null });
      return true;
    }

    if (req.method === 'POST' && (pathname === '/api/calls/signal' || pathname === '/api/sync/call')) {
      const body = await readBody(req);
      const signal = {
        action: String((body && body.action) || 'start'),
        mode: String((body && body.mode) || 'direct'),
        callKind: String((body && body.callKind) || 'audio'),
        from: cleanId(body && body.from),
        to: cleanId(body && body.to),
        roomCode: String((body && (body.roomCode || body.sessionId)) || ''),
        sessionId: String((body && (body.sessionId || body.roomCode)) || ''),
        sdp: (body && body.sdp) || null,
        ts: Date.now()
      };
      notifyRealtime({ type: 'call_signal', signal });
      sendJson(res, 200, { ok: true, signal });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/presence') {
      const body = await readBody(req);
      const peerId = cleanId(body && (body.peerId || body.userId));
      if (!peerId) {
        sendJson(res, 400, { ok: false, error: 'peerId is required' });
        return true;
      }
      const online = body && body.online !== undefined ? Boolean(body.online) : true;
      const name = String((body && body.name) || '').trim();
      const entry = typeof db.updatePresence === 'function'
        ? db.updatePresence(peerId, online, name)
        : { peerId, online, name, updatedAt: Date.now() };
      const allPresence = typeof db.getPresenceMap === 'function' ? db.getPresenceMap() : { [peerId]: entry };
      notifyRealtime({ type: 'presence_updated', presence: entry });
      sendJson(res, 200, { ok: true, presence: entry, allPresence });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/user') {
      const body = await readBody(req);
      const rawUser = body && typeof body === 'object' ? body.user || body : null;
      const normalizedUser =
        rawUser && typeof rawUser === 'object'
          ? Object.assign({}, rawUser, { id: cleanId(rawUser.id) })
          : null;
      const user = typeof db.upsertUser === 'function'
        ? db.upsertUser(normalizedUser)
        : (normalizedUser && normalizedUser.id ? normalizedUser : null);
      if (!user) {
        sendJson(res, 400, { ok: false, error: 'User id is required' });
        return true;
      }
      sendJson(res, 200, { ok: true, user });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/group') {
      const body = await readBody(req);
      const rawGroup = body && typeof body === 'object' ? body.group || body : null;
      const normalizedGroup =
        rawGroup && typeof rawGroup === 'object'
          ? Object.assign({}, rawGroup, {
              id: cleanId(rawGroup.id),
              members: Array.isArray(rawGroup.members)
                ? rawGroup.members.map((m) => cleanId(m)).filter(Boolean)
                : rawGroup.members
            })
          : null;
      const group = typeof db.upsertGroup === 'function'
        ? db.upsertGroup(normalizedGroup)
        : (normalizedGroup && normalizedGroup.id ? normalizedGroup : null);
      if (!group) {
        sendJson(res, 400, { ok: false, error: 'Group id is required' });
        return true;
      }
      sendJson(res, 200, { ok: true, group });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/push-subscription') {
      const body = await readBody(req);
      if (typeof db.addPushSubscription === 'function') {
        db.addPushSubscription((body && body.subscription) || body);
      }
      sendJson(res, 200, { ok: true });
      return true;
    }

    sendJson(res, 404, { ok: false, error: 'Sync endpoint not found' });
    return true;
  } catch (err) {
    const msg = err && err.message ? err.message : 'Sync error';
    const code = msg === 'Invalid JSON' ? 400 : msg === 'Payload too large' ? 413 : 500;
    sendJson(res, code, { ok: false, error: msg });
    return true;
  }
}

module.exports = { handleSyncApi };
