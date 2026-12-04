'use strict';

const url = require('url');

function loadSyncDb() {
  try {
    return require('../storage/db');
  } catch (err) {
    if (!err || err.code !== 'MODULE_NOT_FOUND') {
      throw err;
    }
    return require('../core/store');
  }
}

const { db } = loadSyncDb();

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function cleanId(raw) {
  return toAsciiDigits(raw).trim();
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

    const fail = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    req.on('data', (chunk) => {
      if (settled) return;
      raw += chunk.toString('utf8');
      if (Buffer.byteLength(raw, 'utf8') > 2 * 1024 * 1024) {
        req.destroy();
        fail(new Error('Payload too large'));
      }
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        reject(new Error('Invalid JSON'));
      }
    });

    req.on('error', fail);
  });
}

async function handleSyncApi(req, res) {
  const parsed = url.parse(req.url || '/', true);
  const pathname = (parsed.pathname || '').replace(/\/+$/, '') || '/';
  const query = parsed.query || {};

  if (!pathname.startsWith('/api/sync')) {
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
      const limit = Number(toAsciiDigits(query.limit || 200)) || 200;

      const messages = db.queryMessages({ peerId, groupId, since, limit });
      const presence = db.getPresenceMap();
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
      const limit = Number(toAsciiDigits(query.limit || 200)) || 200;

      const messages = db.queryMessages({ peerId, groupId, since, limit });
      sendJson(res, 200, {
        ok: true,
        serverTime: Date.now(),
        messages
      });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/message') {
      const body = await readBody(req);
      const msg = body && typeof body === 'object' ? body.message || body : null;
      const textVal = msg && msg.text !== undefined && msg.text !== null ? String(msg.text).trim() : '';
      const mediaVal = msg && msg.mediaUrl ? String(msg.mediaUrl).trim() : '';
      const kindVal = msg && msg.kind ? String(msg.kind).trim() : '';

      if (!msg || (!textVal && !mediaVal && !kindVal)) {
        sendJson(res, 400, { ok: false, error: 'Message content is required' });
        return true;
      }

      const normalizedMsg = {
        ...msg,
        id: cleanId(msg.id) || `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        clientMsgId: cleanId(msg.clientMsgId || msg.id) || undefined,
        from: cleanId(msg.from || ''),
        to: cleanId(msg.to || ''),
        groupId: cleanId(msg.groupId || ''),
        timestamp: Number(toAsciiDigits(msg.timestamp || Date.now())) || Date.now()
      };

      const saved = db.saveMessage(normalizedMsg);
      sendJson(res, 200, { ok: true, message: saved });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/message/status') {
      const body = await readBody(req);
      const msgId = cleanId(body && (body.msgId || body.id));
      const status = String((body && body.status) || '').trim();
      if (!msgId || !status) {
        sendJson(res, 400, { ok: false, error: 'msgId and status are required' });
        return true;
      }
      const updated = db.updateMessageStatus(msgId, status);
      sendJson(res, 200, { ok: Boolean(updated), message: updated });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/message/action') {
      const body = await readBody(req);
      const safeBody = body && typeof body === 'object' ? { ...body } : {};
      if (safeBody.msgId) safeBody.msgId = cleanId(safeBody.msgId);
      if (safeBody.id) safeBody.id = cleanId(safeBody.id);
      const updated = db.editOrDeleteMessage(safeBody);
      sendJson(res, 200, { ok: Boolean(updated), message: updated });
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
      const entry = db.updatePresence(peerId, online, name);
      sendJson(res, 200, { ok: true, presence: entry, allPresence: db.getPresenceMap() });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/user') {
      const body = await readBody(req);
      const rawUser = body && typeof body === 'object' ? body.user || body : null;
      const normalizedUser =
        rawUser && typeof rawUser === 'object'
          ? { ...rawUser, id: cleanId(rawUser.id) }
          : null;
      const user = db.upsertUser(normalizedUser);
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
          ? {
              ...rawGroup,
              id: cleanId(rawGroup.id),
              members: Array.isArray(rawGroup.members)
                ? rawGroup.members.map((m) => cleanId(m)).filter(Boolean)
                : rawGroup.members
            }
          : null;
      const group = db.upsertGroup(normalizedGroup);
      if (!group) {
        sendJson(res, 400, { ok: false, error: 'Group id is required' });
        return true;
      }
      sendJson(res, 200, { ok: true, group });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/sync/push-subscription') {
      const body = await readBody(req);
      db.addPushSubscription((body && body.subscription) || body);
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