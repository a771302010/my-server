'use strict';

function isGroupOrRoomId(raw) {
  return /^(grp-|chn-|ROOM-)[A-Za-z0-9_-]{1,32}$/.test(String(raw || '').trim());
}

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1776));
}

function cleanId(raw) {
  const s = toAsciiDigits(raw).trim();
  if (!s) return '';
  if (isGroupOrRoomId(s)) return s.slice(0, 36);
  return s.replace(/\D/g, '').slice(0, 20);
}

function getGroupMembers(state, groupId) {
  const key = String(groupId || '').trim();
  if (!key || !state || !state.groups) return [];
  const grp = state.groups[key];
  if (!grp || !Array.isArray(grp.members)) return [];
  return grp.members.map(cleanId).filter(Boolean);
}

function createFallbackStore() {
  const state = {
    messages: [],
    users: {},
    groups: {},
    presence: {},
    pushSubscriptions: []
  };

  function isMessageVisibleToViewer(m, viewerId) {
    if (!m) return false;
    const v = cleanId(viewerId);
    const gid = cleanId(m.groupId || (isGroupOrRoomId(m.to) ? m.to : ''));
    if (gid) {
      if (!v) return false;
      const members = getGroupMembers(state, gid);
      return members.includes(v) || cleanId(m.from) === v;
    }
    if (!v) return false;
    return cleanId(m.from) === v || cleanId(m.to) === v;
  }

  return {
    state,
    queryMessages({ peerId, viewerId, groupId, since, limit } = {}) {
      const maxRows = Math.max(1, Math.min(500, Number(limit) || 200));
      const sinceTs = Number(since) || 0;
      const peer = cleanId(peerId);
      const viewer = cleanId(viewerId || peerId);
      const gid = cleanId(groupId);

      return state.messages
        .filter((m) => {
          if (!m || m.deletedForAll) return false;
          if (viewer && m.deletedForMe && cleanId(m.from) === viewer && !gid) return false;
          const ts = Number(m.timestamp || m.ts || 0);
          if (sinceTs && ts && ts <= sinceTs) return false;

          if (gid) {
            const members = getGroupMembers(state, gid);
            if (!viewer || (!members.includes(viewer) && cleanId(m.from) !== viewer)) return false;
            return cleanId(m.groupId || m.threadId || m.to) === gid;
          }

          if (!isMessageVisibleToViewer(m, viewer)) return false;
          if (peer && peer !== viewer) {
            const f = cleanId(m.from);
            const t = cleanId(m.to);
            return (f === viewer && t === peer) || (f === peer && t === viewer);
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
      const actor = cleanId(payload.actorId || payload.from || payload.senderId || '');
      const target = state.messages.find((m) => m && String(m.id) === id);
      if (!target) return null;

      const sender = cleanId(target.from || target.senderId || '');
      if (
        actor &&
        sender &&
        actor !== sender &&
        (action === 'edit' ||
          payload.text !== undefined ||
          action === 'delete_both' ||
          action === 'both' ||
          action === 'delete')
      ) {
        return { error: 'forbidden', message: target };
      }

      if (action === 'delete_both' || action === 'both' || action === 'delete') {
        target.deletedForAll = true;
        target.deletedAt = Date.now();
      } else if (action === 'delete_me' || action === 'me') {
        target.deletedForMe = true;
        target.deletedForMeAt = Date.now();
      } else if (payload.text !== undefined) {
        target.text = String(payload.text);
        target.edited = true;
        target.editedAt = Date.now();
      }
      return target;
    },
    updatePresence(peerId, online, name) {
      const key = cleanId(peerId);
      const entry = {
        peerId: key,
        online: Boolean(online),
        name: String(name || '').trim(),
        updatedAt: Date.now()
      };
      state.presence[key] = entry;
      return entry;
    },
    getPresenceMap() {
      return Object.assign({}, state.presence);
    },
    upsertUser(user) {
      if (!user || !user.id) return null;
      const key = cleanId(user.id);
      if (!key) return null;
      const next = Object.assign({}, state.users[key] || {}, user, { id: key, updatedAt: Date.now() });
      state.users[key] = next;
      return next;
    },
    upsertGroup(group) {
      if (!group || !group.id) return null;
      const key = cleanId(group.id);
      if (!key) return null;
      const members = Array.isArray(group.members)
        ? [...new Set(group.members.map(cleanId).filter(Boolean))]
        : (state.groups[key] && state.groups[key].members) || [];
      const next = Object.assign({}, state.groups[key] || {}, group, { id: key, members, updatedAt: Date.now() });
      state.groups[key] = next;
      return next;
    },
    addPushSubscription(sub) {
      if (!sub) return;
      const endpoint = typeof sub === 'string' ? sub : String(sub.endpoint || '').trim();
      if (endpoint) {
        state.pushSubscriptions = state.pushSubscriptions.filter((item) => {
          const itemEp = item && item.sub && typeof item.sub === 'object' ? item.sub.endpoint : item && item.sub;
          return String(itemEp || '').trim() !== endpoint;
        });
      }
      state.pushSubscriptions.push({ sub, createdAt: Date.now() });
      if (state.pushSubscriptions.length > 500) {
        state.pushSubscriptions = state.pushSubscriptions.slice(-500);
      }
    }
  };
}

function tryRequire(candidates) {
  for (const modPath of candidates) {
    try {
      const loaded = require(modPath);
      if (loaded) return loaded;
    } catch (err) {
      const baseName = modPath.split('/').pop();
      const isMissingTarget =
        err &&
        err.code === 'MODULE_NOT_FOUND' &&
        (String(err.message || '').includes(baseName) || String(err.message || '').includes(modPath));
      if (!isMissingTarget && (!err || err.code !== 'MODULE_NOT_FOUND')) {
        throw err;
      }
    }
  }
  return null;
}

function loadSyncDb() {
  return tryRequire(['../storage/db', '../core/store']) || createFallbackStore();
}

const syncModule = loadSyncDb();
const db = (syncModule && syncModule.db) || syncModule || createFallbackStore();
const wsHubModule = tryRequire(['./wsHub', '../realtime/wsHub']);

function clampLimit(raw, fallback = 200) {
  const n = Number(toAsciiDigits(raw));
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(500, Math.floor(n));
}

function notifyRealtime(payload, targets = null) {
  const cleanTargets = Array.isArray(targets) ? targets.map(cleanId).filter(Boolean) : null;
  try {
    if (typeof syncModule.broadcast === 'function') {
      syncModule.broadcast(payload, cleanTargets);
      return;
    }
    if (typeof db.broadcast === 'function') {
      db.broadcast(payload, cleanTargets);
      return;
    }
    if (wsHubModule) {
      if (typeof wsHubModule.broadcastToTargets === 'function') {
        wsHubModule.broadcastToTargets(payload, cleanTargets);
      } else if (typeof wsHubModule.broadcast === 'function') {
        wsHubModule.broadcast(payload, cleanTargets);
      }
    }
  } catch (_) {}
}

function sendJson(res, statusCode, payload) {
  if (!res || res.writableEnded) return;
  const isNoContent = statusCode === 204;
  const body = isNoContent ? '' : JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;
    const maxBytes = 8 * 1024 * 1024;

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk || ''), 'utf8');
      totalBytes += buf.length;
      if (totalBytes > maxBytes) {
        req.destroy();
        fail(new Error('Payload too large'));
        return;
      }
      chunks.push(buf);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks, totalBytes).toString('utf8');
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

function querySafeMessages({ peerId, viewerId, groupId, since, limit }) {
  if (typeof db.queryMessages === 'function') {
    return db.queryMessages({ peerId, viewerId, groupId, since, limit }) || [];
  }
  const state = (db && db.state) || {};
  const all = Array.isArray(state.messages) ? state.messages : [];
  const viewer = cleanId(viewerId || peerId);
  const peer = cleanId(peerId);
  const gid = cleanId(groupId);

  return all
    .filter((m) => {
      if (!m || m.deletedForAll) return false;
      const ts = Number(m.timestamp || m.ts || 0);
      if (since && ts && ts <= since) return false;
      if (gid) {
        const members = getGroupMembers(state, gid);
        if (!viewer || (!members.includes(viewer) && cleanId(m.from) !== viewer)) return false;
        return cleanId(m.groupId || m.threadId || m.to) === gid;
      }
      if (!viewer) return false;
      const f = cleanId(m.from);
      const t = cleanId(m.to);
      if (isGroupOrRoomId(t)) {
        const members = getGroupMembers(state, t);
        return members.includes(viewer) || f === viewer;
      }
      if (peer && peer !== viewer) {
        return (f === viewer && t === peer) || (f === peer && t === viewer);
      }
      return f === viewer || t === viewer;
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
    pathname === '/api/messages/edit' ||
    pathname === '/api/messages/delete' ||
    pathname === '/api/messages/sync' ||
    pathname === '/api/contacts/directory' ||
    pathname === '/api/calls/signal';

  if (!isSyncPath && !isAliasPath) {
    return false;
  }

  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {});
    return true;
  }

  try {
    if (req.method === 'GET' && pathname === '/api/contacts/directory') {
      const state = (db && db.state) || {};
      const presence = typeof db.getPresenceMap === 'function' ? db.getPresenceMap() : {};
      const contacts = Object.values(state.users || {}).map((u) => {
        const code = cleanId(u.id);
        return {
          code,
          name: u.name || code,
          plan: u.plan || '',
          online: Boolean(presence[code] && presence[code].online)
        };
      });
      sendJson(res, 200, { ok: true, contacts });
      return true;
    }

    if (
      req.method === 'GET' &&
      (pathname === '/api/sync' || pathname === '/api/sync/state' || pathname === '/api/messages/sync')
    ) {
      const viewerId = cleanId(query.viewerId || query.sanadId || query.peerId || query.userId || '');
      const peerId = cleanId(query.peerId || '');
      const groupId = cleanId(query.groupId || '');
      const since = Number(toAsciiDigits(query.since || 0)) || 0;
      const limit = clampLimit(query.limit, 200);

      const messages = querySafeMessages({ peerId, viewerId, groupId, since, limit });
      const presence = typeof db.getPresenceMap === 'function' ? db.getPresenceMap() : {};
      const state = (db && db.state) || {};
      const groups = Object.values(state.groups || {}).filter(
        (g) => !viewerId || (Array.isArray(g.members) && g.members.includes(viewerId))
      );
      const users = Object.values(state.users || {});

      if (pathname === '/api/messages/sync') {
        sendJson(res, 200, { ok: true, serverTime: Date.now(), messages });
        return true;
      }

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
      const viewerId = cleanId(query.viewerId || query.peerId || query.userId || '');
      const peerId = cleanId(query.peerId || '');
      const groupId = cleanId(query.groupId || '');
      const since = Number(toAsciiDigits(query.since || 0)) || 0;
      const limit = clampLimit(query.limit, 200);

      const messages = querySafeMessages({ peerId, viewerId, groupId, since, limit });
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
      const mediaVal =
        msg && (msg.mediaUrl || msg.audioUrl || msg.audioDataUrl || msg.attachmentDataUrl)
          ? String(msg.mediaUrl || msg.audioUrl || msg.audioDataUrl || msg.attachmentDataUrl).trim()
          : '';
      const kindVal =
        msg && (msg.kind || msg.attachmentName || msg.attachName)
          ? String(msg.kind || msg.attachmentName || msg.attachName).trim()
          : '';

      if (!msg || (!textVal && !mediaVal && !kindVal)) {
        sendJson(res, 400, { ok: false, error: 'Message content is required' });
        return true;
      }

      const fromId = cleanId(msg.from || msg.senderId || '');
      const toId = cleanId(msg.to || msg.recipientPhone || '');
      const gid = cleanId(msg.groupId || (isGroupOrRoomId(toId) ? toId : ''));
      const threadId = gid || toId || 'direct';

      if (!fromId || (!toId && !gid)) {
        sendJson(res, 400, { ok: false, error: 'from and recipient are required' });
        return true;
      }

      const rawId = String(msg.id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
      const ts = Number(toAsciiDigits(msg.timestamp || msg.ts || Date.now())) || Date.now();
      const normalizedMsg = Object.assign({}, msg, {
        id: rawId || `msg_${ts}_${Math.random().toString(36).slice(2, 8)}`,
        clientMsgId: cleanId(msg.clientMsgId || msg.id) || undefined,
        from: fromId,
        to: toId || gid,
        groupId: gid,
        threadId,
        timestamp: ts,
        ts
      });

      const saved = typeof db.saveMessage === 'function' ? db.saveMessage(normalizedMsg) : normalizedMsg;
      const state = (db && db.state) || {};
      const targets = gid ? getGroupMembers(state, gid).filter((m) => m !== fromId) : [toId];

      notifyRealtime({ type: 'new_message', message: saved }, targets);
      sendJson(res, 200, { ok: true, delivered: Boolean(targets.length), message: saved });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/message/status') {
      const body = await readBody(req);
      const msgId = String((body && (body.msgId || body.id || body.messageId)) || '').trim();
      const status = String((body && body.status) || '').trim();
      if (!msgId || !status) {
        sendJson(res, 400, { ok: false, error: 'msgId and status are required' });
        return true;
      }
      const updated =
        typeof db.updateMessageStatus === 'function'
          ? db.updateMessageStatus(msgId, status)
          : { id: msgId, status };

      const state = (db && db.state) || {};
      const existing =
        updated ||
        (Array.isArray(state.messages) ? state.messages.find((m) => m && String(m.id) === msgId) : null);
      const targets = existing
        ? [cleanId(existing.from), cleanId(existing.to)].filter(Boolean)
        : null;

      notifyRealtime(
        {
          type: 'message_status',
          id: msgId,
          msgId,
          status,
          updatedAt: Date.now()
        },
        targets
      );

      sendJson(res, 200, { ok: Boolean(updated), message: updated });
      return true;
    }

    if (
      req.method === 'POST' &&
      (pathname === '/api/sync/message/action' ||
        pathname === '/api/messages/action' ||
        pathname === '/api/messages/edit' ||
        pathname === '/api/messages/delete')
    ) {
      const body = await readBody(req);
      const safeBody = body && typeof body === 'object' ? Object.assign({}, body) : {};
      const targetId = String(safeBody.messageId || safeBody.msgId || safeBody.id || '').trim();
      const action =
        pathname === '/api/messages/edit'
          ? 'edit'
          : pathname === '/api/messages/delete'
            ? 'delete_both'
            : String(safeBody.action || safeBody.scope || 'delete_both').trim();
      safeBody.action = action;
      safeBody.actorId = cleanId(safeBody.actorId || safeBody.from || safeBody.senderId || '');

      const updated =
        typeof db.editOrDeleteMessage === 'function'
          ? db.editOrDeleteMessage(safeBody)
          : targetId
            ? { id: targetId, action }
            : null;

      if (updated && updated.error === 'forbidden') {
        sendJson(res, 403, { ok: false, error: 'Forbidden: cannot modify another user message' });
        return true;
      }

      if (targetId && action !== 'delete_me' && action !== 'me') {
        const state = (db && db.state) || {};
        const existing = Array.isArray(state.messages)
          ? state.messages.find((m) => m && String(m.id) === targetId)
          : null;
        const targets = existing
          ? isGroupOrRoomId(existing.groupId || existing.to)
            ? getGroupMembers(state, existing.groupId || existing.to)
            : [cleanId(existing.from), cleanId(existing.to)].filter(Boolean)
          : null;

        notifyRealtime(
          {
            type: action === 'edit' ? 'edit_message' : 'delete_message',
            id: targetId,
            messageId: targetId,
            text: safeBody.text,
            action,
            scope: 'both'
          },
          targets
        );
      }

      sendJson(res, 200, { ok: Boolean(updated || targetId), message: updated || null });
      return true;
    }

    if (req.method === 'POST' && (pathname === '/api/calls/signal' || pathname === '/api/sync/call')) {
      const body = await readBody(req);
      const mode = String((body && body.mode) || 'direct');
      const fromId = cleanId(body && body.from);
      const toId = cleanId(body && body.to);
      const roomCode = String((body && (body.roomCode || body.sessionId)) || '').trim();

      const signal = {
        id: String((body && body.id) || `sig_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
        action: String((body && body.action) || 'start'),
        mode,
        kind: String((body && (body.kind || body.callKind)) || 'audio'),
        callKind: String((body && (body.callKind || body.kind)) || 'audio'),
        from: fromId,
        to: toId,
        roomCode,
        sessionId: String((body && (body.sessionId || body.roomCode)) || ''),
        sdp: (body && body.sdp) || null,
        candidate: (body && body.candidate) || null,
        ts: Date.now()
      };

      const state = (db && db.state) || {};
      const targets =
        mode === 'group' && isGroupOrRoomId(roomCode || toId)
          ? getGroupMembers(state, roomCode || toId).filter((m) => m !== fromId)
          : toId && !isGroupOrRoomId(toId)
            ? [toId]
            : [];

      if (!targets.length) {
        sendJson(res, 400, { ok: false, error: 'Valid call target is required' });
        return true;
      }

      notifyRealtime({ type: 'call_signal', signal }, targets);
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
      const entry =
        typeof db.updatePresence === 'function'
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
      const user =
        typeof db.upsertUser === 'function'
          ? db.upsertUser(normalizedUser)
          : normalizedUser && normalizedUser.id
            ? normalizedUser
            : null;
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
                ? [...new Set(rawGroup.members.map(cleanId).filter(Boolean))]
                : rawGroup.members
            })
          : null;
      const group =
        typeof db.upsertGroup === 'function'
          ? db.upsertGroup(normalizedGroup)
          : normalizedGroup && normalizedGroup.id
            ? normalizedGroup
            : null;
      if (!group) {
        sendJson(res, 400, { ok: false, error: 'Group id is required' });
        return true;
      }
      sendJson(res, 200, { ok: true, group });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/push-subscription') {
      const body = await readBody(req);
      const sub = (body && body.subscription) || body;
      if (!sub || (typeof sub === 'object' && !sub.endpoint)) {
        sendJson(res, 400, { ok: false, error: 'Valid push subscription is required' });
        return true;
      }
      if (typeof db.addPushSubscription === 'function') {
        db.addPushSubscription(sub);
      }
      sendJson(res, 200, { ok: true, serverTime: Date.now() });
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
