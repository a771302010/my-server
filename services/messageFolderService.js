'use strict';

const DEFAULT_FOLDERS = ['inbox', 'alerts', 'sent', 'starred', 'archive'];

const ALERT_KEYWORDS = [
  'تنبيه',
  'عاجل',
  'تحذير',
  'طوارئ',
  'إنذار',
  'alert',
  'urgent',
  'warning',
  'emergency',
  'critical'
];

function normalizeFolder(folder) {
  const clean = String(folder || '').trim().toLowerCase();
  return DEFAULT_FOLDERS.includes(clean) ? clean : 'inbox';
}

function toTimestampMs(rawDate) {
  if (!rawDate) return 0;
  const ms = new Date(rawDate).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function hasUrgentKeyword(item) {
  const haystack = [
    item && item.subject,
    item && item.title,
    item && item.text,
    item && item.sender
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (!haystack) return false;
  return ALERT_KEYWORDS.some((kw) => haystack.includes(kw));
}

function classifyMessage(item) {
  if (!item || typeof item !== 'object') {
    return 'inbox';
  }

  const explicitFolder = String(item.folder || '').trim().toLowerCase();
  if (DEFAULT_FOLDERS.includes(explicitFolder)) {
    return explicitFolder;
  }

  if (item.archived) return 'archive';
  if (item.starred) return 'starred';
  if (item.direction === 'outgoing' || item.sentBySubscriber) return 'sent';
  if (item.type === 'alert' || item.priority === 'urgent' || item.isAlert || hasUrgentKeyword(item)) {
    return 'alerts';
  }
  return 'inbox';
}

function suggestFolderWithAI(item, aiClassifier = null) {
  if (typeof aiClassifier === 'function') {
    try {
      const suggested = aiClassifier(item);
      if (suggested && DEFAULT_FOLDERS.includes(String(suggested).trim().toLowerCase())) {
        return normalizeFolder(suggested);
      }
    } catch (_) {
      // الرجوع للتصنيف القواعدي الآمن عند فشل المساعد الاختياري
    }
  }
  return classifyMessage(item);
}

function listMessagesByFolder(messages = [], folder = 'inbox') {
  const target = normalizeFolder(folder);
  const list = Array.isArray(messages) ? messages : [];

  return list
    .filter((msg) => msg && typeof msg === 'object' && classifyMessage(msg) === target)
    .sort((a, b) => toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt));
}

function searchMessagesInFolder(messages = [], folder = 'inbox', query = '') {
  const items = listMessagesByFolder(messages, folder);
  const term = String(query || '').trim().toLowerCase();
  if (!term) return items;

  return items.filter((msg) => {
    const text = String(msg.text || '').toLowerCase();
    const sender = String(msg.sender || '').toLowerCase();
    const fileName = String(msg.fileName || '').toLowerCase();
    const type = String(msg.type || '').toLowerCase();
    return (
      text.includes(term) ||
      sender.includes(term) ||
      fileName.includes(term) ||
      type.includes(term)
    );
  });
}

function countByFolder(messages = []) {
  const counts = {
    inbox: 0,
    alerts: 0,
    sent: 0,
    starred: 0,
    archive: 0
  };
  const list = Array.isArray(messages) ? messages : [];

  for (const msg of list) {
    if (!msg || typeof msg !== 'object') continue;
    const folderKey = classifyMessage(msg);
    counts[folderKey] = (counts[folderKey] || 0) + 1;
  }

  return counts;
}

function summarizeFolder(messages = [], folder = 'inbox') {
  const target = normalizeFolder(folder);
  const items = listMessagesByFolder(messages, target);
  let voiceCount = 0;
  let attachmentCount = 0;

  for (const m of items) {
    if (m.type === 'voice' || m.audioData || m.audioUrl) voiceCount += 1;
    if (m.type === 'file' || m.attachmentData || m.fileName) attachmentCount += 1;
  }

  return {
    folder: target,
    total: items.length,
    voiceCount,
    attachmentCount,
    latestAt: items.length > 0 ? items[0].createdAt || null : null
  };
}

function buildFolderSummary(messages = []) {
  return {
    folders: DEFAULT_FOLDERS,
    counts: countByFolder(messages)
  };
}

module.exports = {
  DEFAULT_FOLDERS,
  normalizeFolder,
  classifyMessage,
  suggestFolderWithAI,
  listMessagesByFolder,
  searchMessagesInFolder,
  countByFolder,
  summarizeFolder,
  buildFolderSummary
};
