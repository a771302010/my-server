'use strict';

const fs = require('fs');
const path = require('path');

function checkReceiverConfig(configPath) {
  if (!fs.existsSync(configPath)) {
    return { ok: false, error: 'ملف إعداد الريسيفر غير موجود' };
  }
  const raw = fs.readFileSync(configPath, 'utf8');
  const cfg = JSON.parse(raw);
  const isolatedOk =
    cfg.channel === 'studio_only' &&
    cfg.requireReviewBeforePromote === true &&
    cfg.checks &&
    cfg.checks.clientIsolated === true;

  return {
    ok: Boolean(isolatedOk),
    receiverId: cfg.receiverId || 'unknown',
    isolatedOk
  };
}

if (require.main === module) {
  const targetConfig = process.argv[2] || path.join(__dirname, 'receiver-relay-check.json');
  console.log(JSON.stringify(checkReceiverConfig(targetConfig), null, 2));
}

module.exports = { checkReceiverConfig };
