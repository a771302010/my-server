{
  "name": "sanad-server",
  "version": "19.9.0",
  "private": true,
  "description": "منظومة سند v19.9.0 - خادم التفعيل الدائم والسنترال التلقائي والرادار العالمي وفصل مسارات العملاء والإدارة",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "dev": "node --watch server.js",
    "check": "node --check server.js && node --check sanad-numbering-protocol.js && node --check sanad-numbering-bridge.js && node --check sanad-radio-routes.js && node --check sanad-radio-server-patch.js"
  },
  "engines": {
    "node": ">=18.0.0"
  },
  "keywords": [
    "sanad",
    "sanad-ai",
    "v19.9.0",
    "telecom",
    "digital-identity",
    "radio",
    "realtime-sync"
  ]
}