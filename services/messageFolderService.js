'use strict';

const DEFAULT_FOLDERS = ['inbox', 'alerts', 'sent', 'starred', 'archive'];

function normalizeFolder(folder) {
  const clean = String(folder || '').trim().toLowerCase();
  return DEFAULT_FOLDERS.includes(clean) ? clean : 'inbox';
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
  if (item.type === 'alert' || item.priority === 'urgent' || item.isAlert) return 'alerts';
  return 'inbox';
}

function listMessagesByFolder(messages = [], folder = 'inbox') {
  const target = normalizeFolder(folder);
  const list = Array.isArray(messages) ? messages : [];

  return list
    .filter((msg) => msg && typeof msg === 'object' && classifyMessage(msg) === target)
    .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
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
  listMessagesByFolder,
  countByFolder,
  buildFolderSummary
};
