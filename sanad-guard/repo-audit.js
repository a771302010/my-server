'use strict';

const fs = require('fs');
const path = require('path');

function buildRepoAuditReport(rootDir = path.resolve(__dirname, '..')) {
  const entries = fs.existsSync(rootDir) ? fs.readdirSync(rootDir, { withFileTypes: true }) : [];

  const folders = [];
  const rootFiles = [];

  for (const ent of entries) {
    if (ent.name.startsWith('.')) continue;
    if (ent.isDirectory()) {
      folders.push(ent.name);
    } else if (ent.isFile()) {
      rootFiles.push(ent.name);
    }
  }

  const folderIndex = {};
  for (const folder of folders) {
    const fullFolder = path.join(rootDir, folder);
    try {
      folderIndex[folder] = fs.readdirSync(fullFolder).filter((f) => !f.startsWith('.'));
    } catch (_) {
      folderIndex[folder] = [];
    }
  }

  // قواعد إرشادية للمطابقة (للمراجعة والتقرير أولاً وليست للنقل الأعمى)
  const expectedFolderHints = [
    { match: (n) => /radio/i.test(n) && n.endsWith('.js'), suggestedFolder: 'services / routes / public' },
    { match: (n) => /icon/i.test(n) && /\.(png|svg|ico|js)$/i.test(n), suggestedFolder: 'icons / public' },
    { match: (n) => /protocol|numbering|sync|sim/i.test(n) && n.endsWith('.js'), suggestedFolder: 'protocol / Sanad-chat-hub-protocol' },
    { match: (n) => /studio/i.test(n) && n.endsWith('.html'), suggestedFolder: 'Sanad-unified-studio / Sanad-studio-v27' }
  ];

  const rootKeepAsIs = new Set([
    'server.js',
    'package.json',
    'package-lock.json',
    'manifest.json',
    'manifest.webmanifest',
    'head-metadata.html'
  ]);

  const misplacedCandidates = [];
  const duplicateNameAcrossFolders = [];

  for (const fileName of rootFiles) {
    if (rootKeepAsIs.has(fileName)) continue;

    for (const hint of expectedFolderHints) {
      if (hint.match(fileName)) {
        misplacedCandidates.push({
          file: fileName,
          currentLocation: 'root (/)',
          suggestedReviewTarget: hint.suggestedFolder,
          safeToAutoMove: false,
          reason: 'قد يكون مرتبطاً بمسارات أو استيرادات حالية في الجذر؛ يُراجع قبل أي نقل'
        });
        break;
      }
    }

    const foundInFolders = folders.filter((fld) => (folderIndex[fld] || []).includes(fileName));
    if (foundInFolders.length > 0) {
      duplicateNameAcrossFolders.push({
        file: fileName,
        alsoInFolders: foundInFolders
      });
    }
  }

  return {
    ok: true,
    checkedAt: new Date().toISOString(),
    rootDir,
    foldersCount: folders.length,
    rootFilesCount: rootFiles.length,
    folders,
    folderFileCounts: Object.fromEntries(
      folders.map((fld) => [fld, (folderIndex[fld] || []).length])
    ),
    misplacedCandidates,
    duplicateNameAcrossFolders,
    recommendation:
      'اعتمد تقرير المطابقة وراجع أي ملف مكرر أو مرشح للنقل قبل تحريكه، ولا تنقل ملفات الجذر تلقائياً دون فحص الاستيرادات وأخذ نسخة احتياطية.'
  };
}

if (require.main === module) {
  console.log(JSON.stringify(buildRepoAuditReport(), null, 2));
}

module.exports = { buildRepoAuditReport };
