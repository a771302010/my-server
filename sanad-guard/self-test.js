'use strict';

const http = require('http');

function requestJson(baseUrl, routePath, { method = 'GET', body = null, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(routePath, baseUrl);
    const payloadStr = body !== null ? JSON.stringify(body) : null;
    const reqHeaders = Object.assign(
      {
        Accept: 'application/json'
      },
      payloadStr !== null
        ? {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payloadStr, 'utf8')
          }
        : {},
      headers
    );

    const req = http.request(
      {
        hostname: urlObj.hostname,
        port: urlObj.port || 3000,
        path: urlObj.pathname + urlObj.search,
        method,
        headers: reqHeaders,
        timeout: 8000
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          let parsed = null;
          try {
            parsed = JSON.parse(raw);
          } catch (_) {
            parsed = { raw };
          }
          resolve({ status: res.statusCode, data: parsed });
        });
      }
    );

    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Request timeout'));
    });

    if (payloadStr !== null) req.write(payloadStr);
    req.end();
  });
}

async function runSanadSelfTest({ baseUrl = process.env.SANAD_TEST_URL || 'http://127.0.0.1:3000', adminPin = process.env.SANAD_ADMIN_PIN || 'SANAD-ADMIN-0088' } = {}) {
  const checks = [];
  const record = (name, ok, details = '') => checks.push({ name, ok, details });

  // 1. فحص الصحة والحالة العامة
  try {
    const h = await requestJson(baseUrl, '/api/health');
    record('Health Check (/api/health)', h.status === 200 && h.data && h.data.ok === true, `status=${h.status}`);
  } catch (e) {
    record('Health Check (/api/health)', false, e.message);
  }

  try {
    const s = await requestJson(baseUrl, '/api/status');
    record('System Status (/api/status)', s.status === 200 && s.data && s.data.ok === true, `backups=${s.data && s.data.backupsCount}`);
  } catch (e) {
    record('System Status (/api/status)', false, e.message);
  }

  // 2. فحص منع الدخول غير المصرح به
  try {
    const unauth = await requestJson(baseUrl, '/api/security/status');
    record('Unauthorized Guard Block (403)', unauth.status === 403, `status=${unauth.status}`);
  } catch (e) {
    record('Unauthorized Guard Block (403)', false, e.message);
  }

  // 3. تسجيل الدخول الإداري والفحوصات المحمية
  let token = '';
  try {
    const login = await requestJson(baseUrl, '/api/admin/login', {
      method: 'POST',
      body: { adminPin, role: 'admin' }
    });
    token = login.data && login.data.token ? login.data.token : '';
    record('Admin Auth Login', login.status === 200 && Boolean(token), `status=${login.status}`);
  } catch (e) {
    record('Admin Auth Login', false, e.message);
  }

  if (token) {
    const authHeaders = { Authorization: `Bearer ${token}` };

    try {
      const sec = await requestJson(baseUrl, '/api/security/status', { headers: authHeaders });
      record('Security Status & AI Alerts', sec.status === 200 && sec.data && sec.data.ok === true, `version=${sec.data && sec.data.security && sec.data.security.version}`);
    } catch (e) {
      record('Security Status & AI Alerts', false, e.message);
    }

    try {
      const st = await requestJson(baseUrl, '/api/studio/state', { headers: authHeaders });
      record('Studio Isolated State', st.status === 200 && st.data && st.data.ok === true, `mode=${st.data && st.data.state && st.data.state.liveMode}`);
    } catch (e) {
      record('Studio Isolated State', false, e.message);
    }
  }

  const passedCount = checks.filter((c) => c.ok).length;
  return {
    ok: passedCount === checks.length && checks.length > 0,
    passedCount,
    totalCount: checks.length,
    checkedAt: new Date().toISOString(),
    checks
  };
}

if (require.main === module) {
  runSanadSelfTest()
    .then((res) => {
      console.log(JSON.stringify(res, null, 2));
      process.exit(res.ok ? 0 : 1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { runSanadSelfTest };
