'use strict';

const DEFAULT_FOLDERS = Object.freeze(['inbox', 'alerts', 'sent', 'starred', 'archive']);

const ALERT_KEYWORDS = Object.freeze([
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
]);

function toAsciiDigits(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function normalizeFolder(folder) {
  const clean = String(folder || '').trim().toLowerCase();
  return DEFAULT_FOLDERS.includes(clean) ? clean : 'inbox';
}

function toTimestampMs(itemOrDate) {
  const rawDate =
    itemOrDate && typeof itemOrDate === 'object'
      ? itemOrDate.timestamp ?? itemOrDate.createdAt ?? itemOrDate.updatedAt ?? ''
      : itemOrDate;
  if (rawDate === '' || rawDate === null || rawDate === undefined) return 0;

  const ascii = toAsciiDigits(rawDate).trim();
  if (/^\d+$/.test(ascii)) {
    const num = Number(ascii);
    return Number.isFinite(num) ? num : 0;
  }

  const ms = new Date(ascii).getTime();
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

function extractSuggestedFolder(suggested) {
  if (!suggested) return '';
  if (typeof suggested === 'string' || typeof suggested === 'number') {
    const clean = String(suggested).trim().toLowerCase();
    return DEFAULT_FOLDERS.includes(clean) ? clean : '';
  }
  if (typeof suggested === 'object' && suggested.folder) {
    const clean = String(suggested.folder).trim().toLowerCase();
    return DEFAULT_FOLDERS.includes(clean) ? clean : '';
  }
  return '';
}

function suggestFolderWithAI(item, aiClassifier = null) {
  if (typeof aiClassifier === 'function') {
    try {
      const suggested = extractSuggestedFolder(aiClassifier(item));
      if (suggested) return normalizeFolder(suggested);
    } catch (_) {
      // الرجوع للتصنيف القواعدي الآمن عند فشل المساعد الاختياري
    }
  }
  return classifyMessage(item);
}

async function suggestFolderWithAIAsync(item, aiClassifier = null) {
  if (typeof aiClassifier === 'function') {
    try {
      const suggested = extractSuggestedFolder(await aiClassifier(item));
      if (suggested) return normalizeFolder(suggested);
    } catch (_) {
      // الرجوع للتصنيف القواعدي الآمن عند فشل المساعد الاختياري
    }
  }
  return classifyMessage(item);
}

function isActiveVisibleMessage(msg) {
  return Boolean(msg && typeof msg === 'object' && !msg.deletedForAll);
}

function listMessagesByFolder(messages = [], folder = 'inbox') {
  const target = normalizeFolder(folder);
  const list = Array.isArray(messages) ? messages : [];

  return list
    .filter((msg) => isActiveVisibleMessage(msg) && classifyMessage(msg) === target)
    .sort((a, b) => toTimestampMs(b) - toTimestampMs(a));
}

function searchMessagesInFolder(messages = [], folder = 'inbox', query = '') {
  const items = listMessagesByFolder(messages, folder);
  const term = toAsciiDigits(query || '').trim().toLowerCase();
  if (!term) return items;

  return items.filter((msg) => {
    const fields = [
      msg.subject,
      msg.title,
      msg.text,
      msg.sender,
      msg.from,
      msg.to,
      msg.fileName,
      msg.mediaName,
      msg.type
    ];
    return fields.some((val) => toAsciiDigits(val || '').toLowerCase().includes(term));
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
    if (!isActiveVisibleMessage(msg)) continue;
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
    if (m.type === 'file' || m.attachmentData || m.fileName || m.mediaName) attachmentCount += 1;
  }

  return {
    folder: target,
    total: items.length,
    voiceCount,
    attachmentCount,
    latestAt: items.length > 0 ? items[0].createdAt || items[0].updatedAt || items[0].timestamp || null : null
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
  suggestFolderWithAIAsync,
  listMessagesByFolder,
  searchMessagesInFolder,
  countByFolder,
  summarizeFolder,
  buildFolderSummary
};
