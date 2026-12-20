'use strict';

const fs = require('fs');
const path = require('path');
const { config } = require('../config/env');

const SUPPORT_LINE = '88885059';
const LEGACY_SUPPORT_LINE = '88888888';
const MAX_STORED_MESSAGES = Number(config?.maxStoredMessages) || 5000;
const MAX_PUSH_SUBSCRIPTIONS_PER_PEER = 10;
const MAX_TOTAL_PUSH_SUBSCRIPTIONS = 500;

function normalizePeerId(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s === LEGACY_SUPPORT_LINE) return SUPPORT_LINE;
  return s;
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
  constructor(options = {}) {
    this.dataDir = options.dataDir || config.dataDir;
    this.mediaDir = options.mediaDir || config.mediaDir;
    this.dbFile = options.dbFile || path.join(this.dataDir, 'sanad-store.json');
    this.messagesById = new Map();
    this.persistChain = Promise.resolve();
    this.ensureDirs();
    this.state = defaultState();
    this.load();
  }

  ensureDirs() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.mediaDir, { recursive: true });
  }

  rebuildIndex() {
    this.messagesById.clear();
    for (let i = 0; i < this.state.messages.length; i++) {
      const m = this.state.messages[i];
      if (!m || typeof m !== 'object') continue;
      if (m.id) this.messagesById.set(String(m.id), i);
      if (m.clientMsgId) this.messagesById.set(String(m.clientMsgId), i);
    }
  }

  load() {
    try {
      if (fs.existsSync(this.dbFile)) {
        const rawText = fs.readFileSync(this.dbFile, 'utf8');
        const raw = JSON.parse(rawText);
        const safeRaw = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
        const normalizedSubs = Array.isArray(safeRaw.pushSubscriptions)
          ? safeRaw.pushSubscriptions
          : safeRaw.pushSubscriptions && typeof safeRaw.pushSubscriptions === 'object'
            ? Object.entries(safeRaw.pushSubscriptions).flatMap(([peerId, list]) =>
                (Array.isArray(list) ? list : []).map((sub) => ({ ...sub, peerId: normalizePeerId(peerId) }))
              )
            : [];

        this.state = {
          ...defaultState(),
          ...safeRaw,
          users: safeRaw.users && typeof safeRaw.users === 'object' ? safeRaw.users : {},
          messages: Array.isArray(safeRaw.messages) ? safeRaw.messages.slice(-MAX_STORED_MESSAGES) : [],
          groups: safeRaw.groups && typeof safeRaw.groups === 'object' ? safeRaw.groups : {},
          presence: safeRaw.presence && typeof safeRaw.presence === 'object' ? safeRaw.presence : {},
          pushSubscriptions: normalizedSubs.slice(-MAX_TOTAL_PUSH_SUBSCRIPTIONS)
        };
        this.rebuildIndex();
      } else {
        this.flushSync();
      }
    } catch (err) {
      console.error('[SanadStore] load error:', err?.message || err);
      try {
        if (fs.existsSync(this.dbFile)) {
          fs.renameSync(this.dbFile, `${this.dbFile}.corrupt-${Date.now()}.bak`);
        }
      } catch (_) {}
      this.state = defaultState();
      this.rebuildIndex();
      this.flushSync();
    }
  }

  flushSync() {
    try {
      this.ensureDirs();
      this.state.updatedAt = Date.now();
      const tmpFile = `${this.dbFile}.tmp.${process.pid}`;
      fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmpFile, this.dbFile);
    } catch (err) {
      console.error('[SanadStore] persist error:', err?.message || err);
    }
  }

  persist() {
    this.persistChain = this.persistChain
      .then(() => {
        this.flushSync();
      })
      .catch(() => {});
  }

  upsertUser(userObj) {
    if (!userObj || !userObj.id) return null;
    const id = normalizePeerId(userObj.id);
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
    const cleanId = normalizePeerId(peerId);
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
    const ttl = Number(config?.presenceTtlMs) || 60000;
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

  findMessageIndex(msgId) {
    const cleanId = String(msgId || '').trim();
    if (!cleanId) return -1;
    const indexed = this.messagesById.get(cleanId);
    if (
      typeof indexed === 'number' &&
      this.state.messages[indexed] &&
      (this.state.messages[indexed].id === cleanId || this.state.messages[indexed].clientMsgId === cleanId)
    ) {
      return indexed;
    }
    return this.state.messages.findIndex((m) => m && (m.id === cleanId || m.clientMsgId === cleanId));
  }

  saveMessage(msg) {
    if (!msg || !msg.id) return null;
    const msgId = String(msg.id).trim();
    if (!msgId) return null;

    const clientMsgId = String(msg.clientMsgId || msgId).trim();
    const idx = this.findMessageIndex(msgId);
    const normalized = {
      id: msgId,
      clientMsgId,
      from: normalizePeerId(msg.from),
      fromName: String(msg.fromName || '').trim(),
      to: normalizePeerId(msg.to),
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
        this.rebuildIndex();
      } else {
        const newIdx = this.state.messages.length - 1;
        this.messagesById.set(msgId, newIdx);
        if (clientMsgId) this.messagesById.set(clientMsgId, newIdx);
      }
    }
    this.persist();
    return normalized;
  }

  updateMessageStatus(msgId, status) {
    const idx = this.findMessageIndex(msgId);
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
    const idx = this.findMessageIndex(targetId);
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
      ? Array.from(new Set(groupObj.members.filter(Boolean).map(normalizePeerId)))
      : existing.members || [];
    const merged = {
      ...existing,
      ...groupObj,
      id: gid,
      name: String(groupObj.name || existing.name || 'مجموعة سند').trim(),
      description: groupObj.description ?? existing.description ?? '',
      members,
      admins: Array.isArray(groupObj.admins)
        ? groupObj.admins.map(normalizePeerId)
        : existing.admins || members.slice(0, 1),
      updatedAt: Date.now()
    };
    this.state.groups[gid] = merged;
    this.persist();
    return merged;
  }

  queryMessages({ peerId = '', groupId = '', since = 0, limit = 200 } = {}) {
    const sinceNum = Number(since) || 0;
    const cleanPeer = normalizePeerId(peerId);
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
    const peerId = normalizePeerId(sub.peerId || sub.sanadId || '');
    const filtered = this.state.pushSubscriptions.filter(
      (item) => item && item.endpoint !== endpoint
    );
    filtered.push({ ...sub, peerId, endpoint, updatedAt: Date.now() });

    if (peerId) {
      const peerSubs = filtered.filter((item) => item.peerId === peerId).slice(-MAX_PUSH_SUBSCRIPTIONS_PER_PEER);
      const others = filtered.filter((item) => item.peerId !== peerId);
      this.state.pushSubscriptions = [...others, ...peerSubs].slice(-MAX_TOTAL_PUSH_SUBSCRIPTIONS);
    } else {
      this.state.pushSubscriptions = filtered.slice(-MAX_TOTAL_PUSH_SUBSCRIPTIONS);
    }
    this.persist();
  }
}

const db = new SanadStore();
module.exports = { db, SanadStore };
