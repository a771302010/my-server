'use strict';

const fs = require('fs');
const path = require('path');
const { config } = require('../config/env');

const DB_FILE = path.join(config.dataDir, 'sanad-store.json');
const MAX_STORED_MESSAGES = 5000;
const MAX_PUSH_SUBSCRIPTIONS = 500;

function ensureDirs() {
  fs.mkdirSync(config.dataDir, { recursive: true });
  fs.mkdirSync(config.mediaDir, { recursive: true });
}

function defaultState() {
  return {
    users: {},
    messages: [],
    groups: {},
    presence: {},
    pushSubscriptions: [],
    updatedAt: Date.now()
  };
}

class SanadStore {
  constructor() {
    ensureDirs();
    this.state = defaultState();
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(DB_FILE)) {
        const rawText = fs.readFileSync(DB_FILE, 'utf8');
        const raw = JSON.parse(rawText);
        const safeRaw = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
        this.state = {
          ...defaultState(),
          ...safeRaw,
          users: safeRaw.users && typeof safeRaw.users === 'object' ? safeRaw.users : {},
          messages: Array.isArray(safeRaw.messages) ? safeRaw.messages : [],
          groups: safeRaw.groups && typeof safeRaw.groups === 'object' ? safeRaw.groups : {},
          presence: safeRaw.presence && typeof safeRaw.presence === 'object' ? safeRaw.presence : {},
          pushSubscriptions: Array.isArray(safeRaw.pushSubscriptions)
            ? safeRaw.pushSubscriptions
            : []
        };
      } else {
        this.persist();
      }
    } catch (err) {
      console.error('[SanadStore] load error:', err && err.message ? err.message : err);
      try {
        if (fs.existsSync(DB_FILE)) {
          fs.renameSync(DB_FILE, `${DB_FILE}.corrupt-${Date.now()}.bak`);
        }
      } catch (_) {}
      this.state = defaultState();
      this.persist();
    }
  }

  persist() {
    try {
      ensureDirs();
      this.state.updatedAt = Date.now();
      const tmpFile = `${DB_FILE}.tmp.${process.pid}`;
      fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmpFile, DB_FILE);
    } catch (err) {
      console.error('[SanadStore] persist error:', err && err.message ? err.message : err);
    }
  }

  upsertUser(userObj) {
    if (!userObj || !userObj.id) return null;
    const id = String(userObj.id).trim();
    if (!id) return null;
    const existing = this.state.users[id] || {};
    const merged = {
      ...existing,
      ...userObj,
      id,
      updatedAt: Date.now()
    };
    this.state.users[id] = merged;
    this.persist();
    return merged;
  }

  updatePresence(peerId, online = true, name = '') {
    const cleanId = String(peerId || '').trim();
    if (!cleanId) return null;
    const prev = this.state.presence[cleanId] || {};
    const next = {
      peerId: cleanId,
      name: String(name || prev.name || this.state.users[cleanId]?.name || cleanId).trim(),
      online: Boolean(online),
      lastSeen: Date.now()
    };
    this.state.presence[cleanId] = next;
    this.persist();
    return next;
  }

  getPresenceMap() {
    const now = Date.now();
    const ttl = Number(config && config.presenceTtlMs) || 60000;
    const out = {};
    for (const [id, entry] of Object.entries(this.state.presence || {})) {
      if (!entry || typeof entry !== 'object') continue;
      const isFresh = Boolean(entry.online) && now - (Number(entry.lastSeen) || 0) <= ttl;
      out[id] = {
        ...entry,
        online: isFresh
      };
    }
    return out;
  }

  saveMessage(msg) {
    if (!msg || !msg.id) return null;
    const msgId = String(msg.id).trim();
    if (!msgId) return null;

    const idx = this.state.messages.findIndex((m) => m && m.id === msgId);
    const normalized = {
      id: msgId,
      clientMsgId: String(msg.clientMsgId || msgId).trim(),
      from: String(msg.from || '').trim(),
      fromName: String(msg.fromName || '').trim(),
      to: String(msg.to || '').trim(),
      groupId: String(msg.groupId || '').trim(),
      channel: String(msg.channel || (msg.groupId ? 'group' : 'direct')).trim(),
      kind: String(msg.kind || 'text').trim(),
      text: msg.text !== undefined && msg.text !== null ? String(msg.text) : '',
      mediaUrl: String(msg.mediaUrl || '').trim(),
      mediaName: String(msg.mediaName || '').trim(),
      mediaType: String(msg.mediaType || '').trim(),
      mediaSize: Number(msg.mediaSize) || 0,
      durationSec: Number(msg.durationSec) || 0,
      replyTo: msg.replyTo || null,
      status: String(msg.status || 'sent').trim(),
      editedAt: msg.editedAt || null,
      deletedForAll: Boolean(msg.deletedForAll),
      timestamp: Number(msg.timestamp || Date.now())
    };

    if (idx >= 0) {
      this.state.messages[idx] = {
        ...this.state.messages[idx],
        ...normalized,
        timestamp: this.state.messages[idx].timestamp
      };
    } else {
      this.state.messages.push(normalized);
      if (this.state.messages.length > MAX_STORED_MESSAGES) {
        this.state.messages = this.state.messages.slice(-MAX_STORED_MESSAGES);
      }
    }
    this.persist();
    return normalized;
  }

  updateMessageStatus(msgId, status) {
    const cleanId = String(msgId || '').trim();
    if (!cleanId) return null;
    const idx = this.state.messages.findIndex(
      (m) => m && (m.id === cleanId || m.clientMsgId === cleanId)
    );
    if (idx < 0) return null;
    const rank = { pending: 0, sent: 1, delivered: 2, read: 3 };
    const current = this.state.messages[idx].status || 'sent';
    if (
      (rank[status] ?? 0) >= (rank[current] ?? 0) ||
      status === 'edited' ||
      status === 'deleted' ||
      status === 'failed'
    ) {
      this.state.messages[idx].status = status;
      this.persist();
    }
    return this.state.messages[idx];
  }

  editOrDeleteMessage(payload = {}) {
    const targetId = String(payload.msgId || payload.id || '').trim();
    if (!targetId) return null;
    const idx = this.state.messages.findIndex(
      (m) => m && (m.id === targetId || m.clientMsgId === targetId)
    );
    if (idx < 0) return null;
    if (payload.action === 'delete') {
      this.state.messages[idx].deletedForAll = true;
      this.state.messages[idx].text = 'تم حذف هذه الرسالة';
      this.state.messages[idx].mediaUrl = '';
      this.state.messages[idx].mediaName = '';
      this.state.messages[idx].status = 'deleted';
    } else if (payload.action === 'edit') {
      if (payload.text !== undefined) {
        this.state.messages[idx].text = String(payload.text);
      }
      this.state.messages[idx].editedAt = Date.now();
      this.state.messages[idx].status = 'edited';
    }
    this.persist();
    return this.state.messages[idx];
  }

  upsertGroup(groupObj) {
    if (!groupObj || !groupObj.id) return null;
    const gid = String(groupObj.id).trim();
    if (!gid) return null;
    const existing = this.state.groups[gid] || {};
    const members = Array.isArray(groupObj.members)
      ? Array.from(new Set(groupObj.members.filter(Boolean).map((m) => String(m).trim())))
      : existing.members || [];
    const merged = {
      ...existing,
      ...groupObj,
      id: gid,
      name: String(groupObj.name || existing.name || 'مجموعة سند').trim(),
      description: groupObj.description ?? existing.description ?? '',
      members,
      admins: Array.isArray(groupObj.admins)
        ? groupObj.admins
        : existing.admins || members.slice(0, 1),
      updatedAt: Date.now()
    };
    this.state.groups[gid] = merged;
    this.persist();
    return merged;
  }

  queryMessages({ peerId = '', groupId = '', since = 0, limit = 200 } = {}) {
    const sinceNum = Number(since) || 0;
    const cleanPeer = String(peerId || '').trim();
    const cleanGroup = String(groupId || '').trim();
    const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 1000);

    return this.state.messages
      .filter((m) => {
        if (!m || typeof m !== 'object') return false;
        if (sinceNum && Number(m.timestamp || 0) <= sinceNum) return false;
        if (cleanGroup) return m.groupId === cleanGroup;
        if (cleanPeer) {
          return !m.groupId && (m.from === cleanPeer || m.to === cleanPeer);
        }
        return true;
      })
      .slice(-safeLimit);
  }

  addPushSubscription(sub) {
    if (!sub || !sub.endpoint) return;
    const endpoint = String(sub.endpoint).trim();
    if (!endpoint) return;
    const filtered = this.state.pushSubscriptions.filter(
      (item) => item && item.endpoint !== endpoint
    );
    filtered.push({ ...sub, endpoint, updatedAt: Date.now() });
    this.state.pushSubscriptions = filtered.slice(-MAX_PUSH_SUBSCRIPTIONS);
    this.persist();
  }
}

const db = new SanadStore();
module.exports = { db };