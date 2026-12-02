const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const ADMIN_SECRET = String(process.env.ADMIN_SECRET || 'SANAD-ADMIN-2026').trim();
const DATA_DIR = path.join(__dirname, '..', 'data');
const STATE_FILE = path.join(DATA_DIR, 'sanad-state.json');
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const EMAIL_WEBHOOK_URL = String(process.env.EMAIL_WEBHOOK_URL || '').trim();
const SMS_WHATSAPP_WEBHOOK_URL = String(process.env.SMS_WHATSAPP_WEBHOOK_URL || '').trim();

module.exports = {
  PORT,
  ADMIN_SECRET,
  DATA_DIR,
  STATE_FILE,
  PUBLIC_DIR,
  EMAIL_WEBHOOK_URL,
  SMS_WHATSAPP_WEBHOOK_URL
};
