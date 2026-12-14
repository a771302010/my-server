<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>SANAD — المنظومة الرقمية الذكية</title>
  <style>
    :root {
      --bg: #eef4f7;
      --surface: #ffffff;
      --surface-2: #e3eef4;
      --border: rgba(12, 66, 84, 0.16);
      --text: #091d28;
      --muted: #3c5b6b;
      --accent: #0b7a85;
      --accent-hover: #086069;
      --accent-soft: rgba(11, 122, 133, 0.13);
      --accent-2: #176699;
      --gold: #a66b0e;
      --danger: #c62828;
      --danger-soft: rgba(198, 40, 40, 0.13);
      --ok: #138a5a;
      --ok-soft: rgba(19, 138, 90, 0.14);
      --shadow: 0 5px 18px rgba(9, 29, 40, 0.06);
      --font: "Cairo", "Tajawal", "Noto Sans Arabic", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    body.theme-dark {
      --bg: #070e14;
      --surface: #0e1923;
      --surface-2: #152534;
      --border: rgba(82, 192, 206, 0.18);
      --text: #eef6f9;
      --muted: #93aebd;
      --accent: #21a8b5;
      --accent-hover: #2bc5d4;
      --accent-soft: rgba(33, 168, 181, 0.18);
      --accent-2: #4da6df;
      --gold: #e6ae47;
      --danger: #ef5350;
      --danger-soft: rgba(239, 83, 80, 0.18);
      --ok: #29b67f;
      --ok-soft: rgba(41, 182, 127, 0.18);
      --shadow: 0 6px 22px rgba(0, 0, 0, 0.38);
    }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    html, body {
      margin: 0; padding: 0; background: var(--bg); color: var(--text);
      font-family: var(--font); font-size: 15px; line-height: 1.65; min-height: 100dvh;
      overflow-x: hidden; transition: background-color 0.22s ease, color 0.22s ease;
    }
    .app-shell {
      width: 100%; max-width: 820px; margin: 0 auto; min-height: 100dvh;
      display: flex; flex-direction: column; padding-bottom: 106px;
    }
    .topbar {
      position: sticky; top: 0; z-index: 20; background: var(--surface);
      border-bottom: 1px solid var(--border); box-shadow: var(--shadow);
      padding: 9px 12px; display: flex; align-items: center; justify-content: space-between;
      gap: 8px; width: 100%;
    }
    .brand-group { display: flex; align-items: center; gap: 7px; flex-shrink: 0; }
    .brand-title { font-weight: 900; font-size: 17px; color: var(--accent); letter-spacing: 0.5px; white-space: nowrap; }
    .signal-pill {
      display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 800;
      padding: 4px 10px; border-radius: 999px; background: var(--surface-2); border: 1px solid var(--border);
      white-space: nowrap; flex-shrink: 0;
    }
    .dot { width: 7px; height: 7px; border-radius: 50%; background: var(--danger); flex-shrink: 0; }
    .dot.online { background: var(--ok); box-shadow: 0 0 7px var(--ok); }
    .dot.stealth { background: var(--gold); box-shadow: 0 0 7px var(--gold); }
    .top-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .pill-btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      padding: 6px 11px; border-radius: 999px; font-size: 12px; font-weight: 800;
      background: var(--surface-2); color: var(--text); border: 1px solid var(--border);
      white-space: nowrap; transition: transform 0.14s ease, background-color 0.2s ease;
    }
    .pill-btn:active { transform: scale(0.96); }

    select, input, textarea, button { font-family: var(--font); font-size: 14px; }
    select, input, textarea {
      width: 100%; background: var(--surface-2); color: var(--text);
      border: 1px solid var(--border); border-radius: 12px; padding: 9px 12px; outline: none;
      user-select: text; -webkit-user-select: text;
    }
    select:focus, input:focus, textarea:focus { border-color: var(--accent); }
    button {
      cursor: pointer; border: none; border-radius: 12px; padding: 9px 13px; font-weight: 700;
      transition: transform 0.14s ease, background-color 0.2s ease, opacity 0.2s ease;
    }
    button:active { transform: scale(0.97); }
    .btn-primary { background: var(--accent); color: #ffffff; }
    .btn-secondary { background: var(--surface-2); color: var(--text); border: 1px solid var(--border); }
    .btn-blue { background: var(--accent-2); color: #ffffff; }
    .btn-danger { background: var(--danger-soft); color: var(--danger); border: 1px solid rgba(198, 40, 40, 0.35); }

    .radio-ctrl-row { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
    .btn-radio-start {
      display: inline-flex; align-items: center; justify-content: center; gap: 7px;
      padding: 10px 18px; border-radius: 999px; font-size: 13.5px; font-weight: 800;
      background: var(--ok); color: #ffffff; border: 2px solid var(--ok);
    }
    .btn-radio-start.inactive { background: var(--ok-soft); color: var(--ok); }
    .btn-radio-stop {
      display: inline-flex; align-items: center; justify-content: center; gap: 7px;
      padding: 10px 18px; border-radius: 999px; font-size: 13.5px; font-weight: 800;
      background: var(--danger); color: #ffffff; border: 2px solid var(--danger);
    }
    .btn-radio-stop.inactive { background: var(--danger-soft); color: var(--danger); }
    .led-dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; background: currentColor; }

    .main-view {
      flex: 1; padding: 12px; display: flex; flex-direction: column; gap: 12px;
      touch-action: pan-y; will-change: transform, opacity;
      transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.2s ease;
    }
    .main-view.dragging { transition: none; }
    .swipe-hint-banner {
      display: none; align-items: center; justify-content: center; gap: 6px;
      background: var(--accent); color: #ffffff; font-size: 12px; font-weight: 800;
      padding: 5px 12px; border-radius: 999px; align-self: center; box-shadow: var(--shadow);
    }
    .card {
      background: var(--surface); border: 1px solid var(--border); box-shadow: var(--shadow);
      border-radius: 18px; padding: 14px; display: flex; flex-direction: column; gap: 10px;
    }
    .official-id-card {
      background: linear-gradient(135deg, var(--surface) 0%, var(--surface-2) 100%);
      border: 2px solid var(--accent); border-radius: 18px; padding: 15px;
      display: flex; flex-direction: column; gap: 8px; box-shadow: var(--shadow);
    }
    .selectable-text { user-select: text; -webkit-user-select: text; }
    .e2ee-note {
      font-size: 11.5px; color: var(--accent); font-weight: 700; padding: 4px 10px;
      border-radius: 999px; background: var(--accent-soft); align-self: flex-start;
    }
    .legal-note {
      font-size: 12px; color: var(--muted); background: var(--surface-2);
      border-inline-start: 3px solid var(--accent); padding: 9px 12px; border-radius: 10px;
    }
    .promo-banner {
      background: var(--accent-soft); border: 1px solid var(--border);
      border-radius: 14px; padding: 12px 14px;
    }
    .card-title {
      font-weight: 800; font-size: 15.5px; display: flex; justify-content: space-between;
      align-items: center; gap: 8px; flex-wrap: wrap;
    }
    .muted { color: var(--muted); font-size: 13px; }
    .badge {
      display: inline-block; padding: 3px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 700;
      background: var(--accent-soft); color: var(--accent); white-space: nowrap;
    }
    .badge.gold { background: rgba(166, 107, 14, 0.16); color: var(--gold); }
    .badge.ok { background: var(--ok-soft); color: var(--ok); }
    .badge.warn { background: var(--danger-soft); color: var(--danger); }

    .msg-list { display: flex; flex-direction: column; gap: 9px; max-height: 360px; overflow-y: auto; }
    .msg-item {
      background: var(--surface-2); border: 1px solid var(--border);
      border-radius: 14px; padding: 11px 13px; cursor: pointer;
    }
    .msg-item.pinned { border-color: var(--gold); }
    .msg-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
    .msg-meta {
      display: flex; justify-content: space-between; align-items: center;
      font-size: 11.5px; color: var(--muted); margin-top: 7px; gap: 8px; flex-wrap: wrap;
    }
    .msg-actions { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 8px; align-items: center; }

    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(175px, 1fr)); gap: 9px; }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
    .grid-4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 8px; }
    .tier-box {
      background: var(--surface-2); border: 1px solid var(--border); border-radius: 12px;
      padding: 10px; display: flex; flex-direction: column; gap: 4px; text-align: start;
    }
    .tier-box.active { border-color: var(--accent); background: var(--accent-soft); }

    .composer-rect {
      background: var(--surface-2); border: 1.5px solid var(--border);
      border-radius: 18px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px;
      transition: border-color 0.2s ease, box-shadow 0.2s ease;
    }
    .composer-rect:focus-within { border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
    textarea.rect-box {
      width: 100%; min-height: 54px; max-height: 190px; height: 54px;
      background: transparent; border: none; border-radius: 8px;
      padding: 2px 4px; resize: none; overflow-y: auto;
      font-size: 15px; line-height: 1.6; color: var(--text);
    }
    textarea.rect-box:focus { border: none; }
    .composer-toolbar {
      display: flex; align-items: center; justify-content: space-between; gap: 6px;
      border-top: 1px solid var(--border); padding-top: 7px; flex-wrap: wrap;
    }
    .toolbar-tools { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
    .icon-btn {
      flex: 0 0 auto; width: 36px; height: 36px; padding: 0;
      display: inline-flex; align-items: center; justify-content: center;
      border-radius: 10px; font-size: 16px;
    }
    .icon-btn.recording { background: var(--danger-soft); border-color: var(--danger); color: var(--danger); }
    .chip-toggle {
      padding: 5px 9px; border-radius: 10px; font-size: 11.5px; font-weight: 700;
      background: var(--surface); color: var(--muted); border: 1px solid var(--border);
    }
    .chip-toggle.active { background: var(--accent-soft); color: var(--accent); border-color: var(--accent); }

    .touch-menu-panel {
      position: fixed; bottom: 76px; left: 10px; right: 10px; max-width: 800px; margin: 0 auto;
      z-index: 35; background: var(--surface); border: 1px solid var(--border);
      border-radius: 18px; padding: 13px; display: none; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.25);
    }
    .touch-menu-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; margin-top: 8px; }
    .touch-dock-wrap {
      position: fixed; bottom: 0; left: 0; right: 0; z-index: 30;
      background: var(--surface); border-top: 1px solid var(--border);
      padding: 10px 8px calc(8px + env(safe-area-inset-bottom, 0px)); width: 100%;
    }
    .touch-dock {
      max-width: 820px; width: 100%; margin: 0 auto; display: flex; gap: 7px;
      overflow-x: auto; overflow-y: visible; -webkit-overflow-scrolling: touch;
      scrollbar-width: none; padding-top: 4px;
    }
    .touch-dock::-webkit-scrollbar { display: none; }
    .tab-btn {
      position: relative; flex: 0 0 auto; padding: 8px 13px; border-radius: 999px;
      background: var(--surface-2); color: var(--muted); border: 1px solid var(--border);
      font-size: 12.5px; font-weight: 700; white-space: nowrap;
      transition: transform 0.15s ease, background-color 0.2s ease, color 0.2s ease;
    }
    .tab-btn:active { transform: scale(0.95); }
    .tab-btn.active { background: var(--accent); color: #ffffff; border-color: var(--accent); transform: translateY(-1px); }
    .notif-badge {
      position: absolute; top: -6px; inset-inline-end: -3px;
      min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px;
      background: var(--danger); color: #ffffff; font-size: 10.5px; font-weight: 800;
      display: inline-flex; align-items: center; justify-content: center;
      box-shadow: 0 2px 6px rgba(0, 0, 0, 0.25);
    }
    .toast {
      position: fixed; top: 62px; left: 50%; transform: translateX(-50%);
      background: var(--surface); border: 1.5px solid var(--accent); color: var(--text);
      padding: 7px 15px; border-radius: 999px; font-size: 12.5px; font-weight: 700;
      box-shadow: var(--shadow); z-index: 50; display: none;
    }
    .call-stage-916 {
      position: relative; width: 100%; max-width: 340px; aspect-ratio: 9 / 16;
      max-height: 480px; margin: 0 auto; border-radius: 22px; overflow: hidden;
      background: linear-gradient(160deg, #0c3949 0%, #13586c 55%, #092633 100%);
      border: 2px solid var(--accent); box-shadow: var(--shadow);
      display: flex; flex-direction: column; justify-content: space-between;
      padding: 14px; color: #ffffff;
    }
    video.call-preview-916 { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; z-index: 1; }
    .call-stage-overlay {
      position: relative; z-index: 2; display: flex; flex-direction: column;
      justify-content: space-between; height: 100%; pointer-events: none;
    }
    .call-stage-pill {
      align-self: flex-start; background: rgba(9, 29, 40, 0.68);
      backdrop-filter: blur(6px); padding: 4px 10px; border-radius: 999px;
      font-size: 11.5px; font-weight: 800;
    }
    .call-stage-center {
      text-align: center; background: rgba(9, 29, 40, 0.58);
      backdrop-filter: blur(6px); padding: 12px 14px; border-radius: 16px;
      border: 1px solid rgba(255, 255, 255, 0.18);
    }
    .call-mode-bar { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .call-mode-btn {
      display: flex; align-items: center; justify-content: center; gap: 7px;
      padding: 10px 12px; border-radius: 14px; font-weight: 800;
      background: var(--surface-2); color: var(--text); border: 1.5px solid var(--border);
    }
    .call-mode-btn.selected { background: var(--accent); color: #ffffff; border-color: var(--accent); }
    .dock-order-row {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      background: var(--surface-2); border: 1px solid var(--border);
      border-radius: 12px; padding: 8px 10px;
    }
    .musnad-box {
      background: var(--surface-2); border: 1px solid var(--border);
      border-radius: 14px; padding: 10px 12px; font-size: 21px;
      letter-spacing: 2px; word-break: break-word;
    }
    .musnad-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 6px; }
    .musnad-tile {
      background: var(--surface-2); border: 1px solid var(--border);
      border-radius: 11px; padding: 7px 6px; text-align: center;
      display: flex; flex-direction: column; gap: 2px; cursor: pointer;
    }
    .musnad-glyph { font-size: 19px; font-weight: 800; color: var(--accent); line-height: 1.2; }
    .product-card, .contact-card {
      background: var(--surface-2); border: 1px solid var(--border);
      border-radius: 14px; padding: 11px 12px; display: flex; flex-direction: column; gap: 6px;
    }
    .diag-row {
      display: flex; justify-content: space-between; align-items: center; gap: 8px;
      background: var(--surface-2); border: 1px solid var(--border);
      border-radius: 12px; padding: 8px 11px; font-size: 13px;
    }
    .power-pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px;
      border-radius: 999px; font-size: 12px; font-weight: 800; border: 1.5px solid;
    }
    .power-pill.on { background: var(--ok-soft); color: var(--ok); border-color: var(--ok); }
    .power-pill.off { background: var(--danger-soft); color: var(--danger); border-color: var(--danger); }

    @media (max-width: 420px) {
      .topbar { padding: 8px 9px; gap: 5px; }
      .brand-title { font-size: 15.5px; }
      .signal-pill { font-size: 11px; padding: 3px 8px; }
      .pill-btn { padding: 5px 9px; font-size: 11.5px; }
      #langSelect { padding: 5px 6px !important; font-size: 11.5px !important; }
    }
  </style>
</head>
<body>
  <div class="app-shell">
    <header class="topbar">
      <div class="brand-group">
        <span class="brand-title">SANAD</span>
        <span class="signal-pill" id="signalBadge">
          <span class="dot" id="signalDot"></span>
          <span id="signalText">متصل</span>
        </span>
      </div>
      <div class="top-actions">
        <button type="button" class="pill-btn" id="shareTopBtn" onclick="sharePlatform()">مشاركة</button>
        <select id="langSelect" aria-label="Language" style="width:auto;padding:5px 8px;border-radius:999px;font-size:12px;">
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </select>
      </div>
    </header>

    <div class="toast" id="toastBox"></div>
    <main class="main-view" id="mainView"></main>
  </div>

  <div class="touch-menu-panel" id="touchMenuPanel">
    <div style="display:flex;justify-content:space-between;align-items:center;">
      <strong style="font-size:13.5px;" id="touchMenuTitle">قائمة الأقسام</strong>
      <button type="button" class="btn-secondary" id="hideMenuBtn" style="padding:3px 9px;font-size:12px;" onclick="toggleTouchMenu(false)">إخفاء</button>
    </div>
    <div class="touch-menu-grid" id="touchMenuGrid"></div>
  </div>

  <nav class="touch-dock-wrap" aria-label="SANAD Navigation Dock">
    <div class="touch-dock" id="touchDock"></div>
  </nav>

  <script>
    const MIC_SVG = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/></svg>`;
    const CAM_SVG = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`;
    const STOP_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>`;

    const ROOT_RADIO_TRACKS = ["./radio-1.mp3", "./radio-2.mp3", "./radio.mp3", "./sanad-radio.mp3"];

    const SANAD_SERVER_NODES = [
      { id: "sanad-gateway-primary", url: "https://my-server-t0s5.onrender.com", role: "primary-gateway" },
      { id: "sanad-edge-node", url: window.location.origin, role: "edge-node" }
    ];

    function normalizeNodeBase(raw) {
      if (!raw || typeof raw !== "string") return "";
      const clean = raw.trim().replace(/\/+$/, "");
      return /^https?:\/\//i.test(clean) ? clean : "";
    }

    async function fastFetchWithTimeout(url, options = {}, timeoutMs = 4500) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const mergedHeaders = {
          "X-Sanad-Client": "SANAD-OFFICIAL-SUITE",
          ...(options.headers || {})
        };
        return await fetch(url, { ...options, headers: mergedHeaders, signal: ctrl.signal });
      } finally {
        clearTimeout(timer);
      }
    }

    function hasPaidCloudTier() {
      return state.selectedTier && state.selectedTier !== "TIER_1";
    }

    async function sanadMultiServerFetch(path, options = {}) {
      if (!navigator.onLine) {
        throw new Error("Local device vault mode");
      }
      const cleanPath = path.startsWith("/") ? path : "/" + path;
      const ordered = [
        ...SANAD_SERVER_NODES.filter((n) => n.url === state.activeNodeUrl),
        ...SANAD_SERVER_NODES.filter((n) => n.url !== state.activeNodeUrl)
      ];
      let lastErr = null;
      for (const node of ordered) {
        const base = normalizeNodeBase(node.url);
        if (!base) continue;
        try {
          const res = await fastFetchWithTimeout(base + cleanPath, options, 4500);
          if (res && (res.ok || res.status < 500)) {
            if (state.activeNodeUrl !== base) state.activeNodeUrl = base;
            return res;
          }
          lastErr = new Error("HTTP " + res.status);
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr || new Error("Gateway unavailable");
    }

    function issueClientCredentialsSystematically({ fullName, email, phone, countryCode, tierId, channel }) {
      const tierSpec = TIER_SPECS[tierId] || TIER_SPECS.TIER_1;
      const rawSeq = String(Math.floor(10000000 + Math.random() * 89999999));
      const clientCode = `${tierSpec.prefix}-${countryCode || "YE"}-${rawSeq}`;
      const otpCode = String(Math.floor(1000 + Math.random() * 9000));
      const clientTarget = phone || email || clientCode;
      return {
        clientCode,
        otpCode,
        clientTarget,
        tierId: tierSpec.id,
        tierTitle: tierSpec.title,
        channel: channel || "direct_channel",
        subscriberName: (fullName && fullName.trim()) || "مستخدم سَنَد",
        issuedAt: new Date().toISOString()
      };
    }

    function dispatchToClientTarget(packet) {
      if (!hasPaidCloudTier()) return;
      try {
        if (wsInstance && wsInstance.readyState === WebSocket.OPEN) {
          wsInstance.send(JSON.stringify({
            type: "client_provision_dispatch",
            target: packet.clientTarget,
            clientCode: packet.clientCode,
            otpCode: packet.otpCode,
            tierId: packet.tierId,
            channel: packet.channel
          }));
        }
      } catch (_) {}

      sanadMultiServerFetch("/api/auth/request-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: packet.clientTarget.includes("@") ? packet.clientTarget : "",
          phone: !packet.clientTarget.includes("@") ? packet.clientTarget : "",
          channel: packet.channel,
          countryCode: state.countryCode,
          tier: packet.tierId,
          subscriberName: packet.subscriberName,
          clientCode: packet.clientCode,
          otpCode: packet.otpCode
        })
      }).catch(() => {});
    }

    const MUSNAD_ALPHABET = [
      { ar: "ا / أ / إ / آ", name: "هـ / ألف", glyph: "𐩠" },
      { ar: "ب", name: "باء", glyph: "𐩨" },
      { ar: "ت", name: "تاء", glyph: "𐩩" },
      { ar: "ث", name: "ثاء", glyph: "𐩻" },
      { ar: "ج", name: "جيم", glyph: "𐩴" },
      { ar: "ح", name: "حاء", glyph: "𐩢" },
      { ar: "خ", name: "خاء", glyph: "𐩭" },
      { ar: "د", name: "دال", glyph: "𐩵" },
      { ar: "ذ", name: "ذال", glyph: "𐩹" },
      { ar: "ر", name: "راء", glyph: "𐩧" },
      { ar: "ز", name: "زاي", glyph: "𐩸" },
      { ar: "س", name: "سين", glyph: "𐩯" },
      { ar: "ش", name: "شين", glyph: "𐩪" },
      { ar: "ص", name: "صاد", glyph: "𐩮" },
      { ar: "ض", name: "ضاد", glyph: "𐩲" },
      { ar: "ط", name: "طاء", glyph: "𐩷" },
      { ar: "ظ", name: "ظاء", glyph: "𐩼" },
      { ar: "ع", name: "عين", glyph: "𐩲" },
      { ar: "غ", name: "غين", glyph: "𐩶" },
      { ar: "ف", name: "فاء", glyph: "𐩰" },
      { ar: "ق", name: "قاف", glyph: "𐩤" },
      { ar: "ك", name: "كاف", glyph: "𐩫" },
      { ar: "ل", name: "لام", glyph: "𐩡" },
      { ar: "م", name: "ميم", glyph: "𐩣" },
      { ar: "ن", name: "نون", glyph: "𐩬" },
      { ar: "هـ / ة", name: "هاء", glyph: "𐩠" },
      { ar: "و", name: "واو", glyph: "𐩥" },
      { ar: "ي / ى", name: "ياء", glyph: "𐩺" }
    ];

    const MUSNAD_MAP = {
      "ا": "𐩠", "أ": "𐩠", "إ": "𐩠", "آ": "𐩠", "ى": "𐩺",
      "ب": "𐩨", "ت": "𐩩", "ث": "𐩻", "ج": "𐩴", "ح": "𐩢", "خ": "𐩭",
      "د": "𐩵", "ذ": "𐩹", "ر": "𐩧", "ز": "𐩸", "س": "𐩯",
      "ش": "𐩪", "ص": "𐩮", "ض": "𐩲", "ط": "𐩷", "ظ": "𐩼",
      "ع": "𐩲", "غ": "𐩶", "ف": "𐩰", "ق": "𐩤",
      "ك": "𐩫", "ل": "𐩡", "م": "𐩣", "ن": "𐩬", "هـ": "𐩠",
      "ة": "𐩠", "و": "𐩥", "ي": "𐩺"
    };

    const MUSNAD_HERITAGE_TEXT = `نبذة عن خط المسند والحضارة اليمنية القديمة:
يُعدّ خط المسند (الخط العربي الجنوبي القديم) أحد أبرز أنظمة الكتابة الأبجدية التاريخية في الجزيرة العربية، وقد دوّنت به نقوش الحضارات اليمنية القديمة (سبأ، معين، قتبان، حضرموت، وحمير) على الحجر والبرونز والخشب.
• خصائص الحروف: يكتب غالباً من اليمين إلى اليسار، وتتميز حروفه بالاستقامة والهندسية الواضحة والفصل بين الكلمات.
• المضمون التاريخي والآثار: وثّقت نقوش المسند القوانين، عقود الري والسدود (مثل سد مأرب)، البعثات التجارية، والآثار العمرانية والزراعية.`;

    const FULL_INSTRUCTIONS_GUIDE = `دليل التعليمات الكامل لمنظومة سَنَد (من وإلى):
1. الحفظ المحلي على جهاز كل عميل والرفع السحابي بالرسوم: تُحفظ الرسائل والأقسام والبطاقات والبيانات محلياً على جهاز كل عميل مجاناً وتظل متاحة عند انقطاع الإنترنت، بينما يُفعّل الرفع السحابي عند الاشتراك في الباقات السحابية المدفوعة ($2، $2.5، $5، $10 VIP).
2. السكرتارية الرسمية والمستندات: متاحة في قسم (الأعمال والرحلات) لتحرير الرسائل والمذكرات والخطابات الرسمية وتصديرها بصيغة وورد (.doc) أو طباعتها بصياغة رسمية موحدة.
3. الغرف المغلقة: تُدار الغرف المغلقة بسعة متوازنة 250 عضواً وحتى 1000 عضو في الفئات العليا، مع إمكانية التفعيل عبر رمز التحقق للبريد الإلكتروني وتخصيص الرد الآلي ومتابعة طلبات الدعم.
4. البطاقة والرمز والكود: عند إصدار البطاقة من قسم الفئات والشرائح تظهر البطاقة الرسمية من سَنَد متضمنة الاسم والرقم والكود، مع مهلة 5 دقائق للرمز وفي حال انتهاء المدة تُتاح محاولة ثانية لمدة 5 دقائق إضافية بإرسال كود جديد.
5. طلبات المنزل والأسرة: متاحة في قسم (الإعدادات) لإرسال طلبات المنزل والأسرة للزوج بوضوح وحفظها وتحديث حالتها.`;

    function escapeHtml(val) {
      return String(val ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function toMusnadScript(text) {
      const clean = String(text || "").trim();
      if (!clean) return "";
      return Array.from(clean).map((ch) => {
        if (ch === " ") return " / ";
        return MUSNAD_MAP[ch] || ch;
      }).join("");
    }

    const I18N = {
      ar: {
        offline: "تصفح محلي (بدون نت)", stealth: "مخفي", online: "متصل", slowNet: " • شبكة خفيفة",
        radioPlay: "تشغيل الراديو", radioStop: "إيقاف الراديو",
        radioSettingsTitle: "راديو سند (تشغيل اختياري داخل الإعدادات)",
        radioSettingsDesc: "تحكم كامل واختياري في بث راديو سند عبر زر التشغيل الأخضر وزر الإيقاف الأحمر.",
        radioNextBtn: "المسار التالي",
        share: "مشاركة", touchMenu: "المزيد", menuTitle: "قائمة الأقسام", hide: "إخفاء",
        copyBtn: "نسخ", copiedToast: "تم النسخ",
        issueDoc: "إصدار وقفل المستند الرسمي",
        exportJson: "تصدير السجل JSON",
        exportPdf: "تقرير رسمي / طباعة",
        aiAutoFill: "صياغة وتعبئة ذكية",
        addItemBtn: "إضافة صنف للمخزون",
        secretariatTitle: "السكرتارية الرسمية وتحرير المراسلات والمذكرات",
        secretariatDesc: "تحرير المراسلات والمذكرات والخطابات الرسمية وتصديرها بصيغة وورد (.doc) أو طباعتها بصياغة مؤسسية موحدة.",
        secDocTypeLabel: "تصنيف الوثيقة الرسمية",
        secMsgKind: "مراسلة رسمية",
        secMemoKind: "مذكرة رسمية",
        secReportKind: "خطاب / إفادة رسمية",
        secToPh: "الجهة المرسل إليها",
        secFromPh: "الجهة المرسلة / المكتب المعتمد",
        secSubjectPh: "الموضوع الرسمي",
        secBodyPh: "تحرير نص المراسلة أو المذكرة الرسمية...",
        secSaveBtn: "حفظ في السجل المحلي",
        secExportWordBtn: "تصدير مستند وورد (.doc)",
        secPrintBtn: "طباعة / حفظ رسمي",
        cloudUploadNotice: "الحفظ الافتراضي محفوظ محلياً على جهاز العميل مجاناً؛ الرفع السحابي متاح للباقات السحابية المدفوعة ($2 فأعلى) برسوم الباقة.",
        householdSettingsTitle: "إعدادات المنزل والأسرة (إرسال الطلبات للزوج)",
        householdSettingsDesc: "تخصيص وإرسال طلبات الأسرة والمنزل للزوج ومتابعة حالتها مباشرة من الإعدادات.",
        husbandNamePh: "اسم الزوج أو معرّفه (مثال: الزوج)",
        householdNamePh: "عنوان القائمة أو المنزل (مثال: طلبات المنزل)",
        householdByPh: "المرسل من الأسرة (مثال: الأسرة)",
        householdItemsPh: "اكتب طلبات المنزل أو النواقص للزوج (مثال: مقاضي البيت، خضروات، خبز، مستلزمات منزلية)...",
        addFamilyReqBtn: "إرسال طلب الأسرة للزوج",
        updateStatusBtn: "تحديث الحالة",
        inventoryTitle: "المخزون والمنتجات والمتجر",
        invValuePrefix: "قيمة المخزون",
        invNamePh: "اسم المنتج أو الصنف",
        invQtyPh: "الكمية المتاحة",
        invPricePh: "سعر الوحدة",
        marketplaceTitle: "سوق المنتجات بالعمولات وآلية البيع والطلب",
        marketplaceDesc: "يُتيح للتاجر نشر المنتج وتحديد السعر ونسبة العمولة، وللمشتري إرسال طلب شراء موثّق محاسبياً مع احتساب العمولة بوضوح.",
        mktSellerPh: "اسم التاجر أو المنشأة",
        mktProductPh: "اسم المنتج المعروض للتسويق",
        mktPricePh: "السعر (USD)",
        mktCommPh: "نسبة العمولة % (مثال: 5)",
        mktDescPh: "وصف المنتج وشروط التسليم أو التوصيل...",
        mktPublishBtn: "نشر المنتج في السوق",
        mktOrderBtn: "إرسال طلب شراء",
        marketsTitle: "البورصة والأسواق والسلع",
        marketsItems: "النفط الخام • الذهب • الفضة • القمح • اليوريا • البوليمرات والمواد الخام",
        mobilityTitle: "الرحلات الجوية والطيران والحج والعمرة والتوصيل",
        mobTypeFlight: "رحلة جوية وطيران",
        mobTypeHajj: "حج",
        mobTypeUmrah: "عمرة",
        mobTypeRide: "تنقل وتوصيل سَنَد",
        mobFromPh: "من (مدينة / مطار / نقطة انطلاق)",
        mobToPh: "إلى (مدينة / مطار / وجهة)",
        mobNotesPh: "ملاحظات الرحلة أو العمرة أو التوصيل",
        mobSendBtn: "تأكيد وحفظ الطلب",
        faxTitle: "المراسلات والوثائق الرسمية",
        faxToPh: "معرّف الجهة المستلمة (مثال: SN1-...)",
        faxSubjectPh: "موضوع المراسلة",
        faxFilePh: "اسم الملف أو الوثيقة",
        faxSendBtn: "إرسال الوثيقة",
        voiceCallBtn: "مكالمة صوتية",
        videoCallBtn: "مكالمة فيديو (9:16)",
        groupCallBtn: "مكالمة جماعية",
        roomCallBtn: "مكالمة غرفة مغلقة",
        liveRelayBtn: "بث / إرسال مباشر للغرفة",
        startCallBtn: "بدء المكالمة",
        recordCallBtn: "تسجيل المكالمة",
        stopRecordBtn: "إيقاف التسجيل",
        endCallBtn: "إنهاء المكالمة",
        callStartedStatus: "المكالمة نشطة الآن",
        callEndedStatus: "تم إنهاء المكالمة",
        callRecordingOn: "جاري تسجيل المكالمة وحفظها محلياً",
        callRecordingOff: "تم حفظ تسجيل المكالمة",
        consultDoctorBtn: "استشارة طبيب",
        consultLawyerBtn: "المحامي المسند",
        consultCommercialBtn: "استشارات تجارية ومالية",
        consultLegalNote: "تنويه مهني: الاستشارات الذكية أداة تنظيم وصياغة وتوجيه معلوماتية ولا تغني عن الطبيب أو المحامي أو المستشار المرخّص.",
        consultLegalDesc: "المحامي المسند: تنظيم وقائع القضية، العقود، المطالبات والمديونيات، وحقوق الأطراف مع إعداد نقاط جاهزة للعرض القانوني.",
        consultCommDesc: "الاستشارات التجارية والمالية والمهنية: تحليل الصفقات، شروط التجارة الدولية، التسعير، ومراجعة كشوف الحساب والمخزون.",
        consultDetailsPh: "اشرح التفاصيل والوقائع بوضوح ليساعدك النظام في ترتيب النقاط والخيارات...",
        sendConsultBtn: "إرسال الاستشارة",
        eduTitle: "قسم التعليم — أستاذ سند وحروف المسند",
        eduDesc: "مساعدة الطلاب والباحثين، مع إمكانية إظهار أو إخفاء جدول الحروف المسندية ونبذة الحضارة اليمنية عند الحاجة.",
        eduLevelBasic: "المرحلة الأساسية",
        eduLevelPrep: "المرحلة الإعدادية",
        eduLevelSec: "المرحلة الثانوية",
        eduLevelUni: "المرحلة الجامعية",
        eduLevelResearch: "البحوث العلمية",
        eduTopicPh: "عنوان الدرس أو المادة أو موضوع البحث...",
        eduPromptPh: "اكتب سؤالك الدراسي أو خطة البحث أو النقاط المطلوب شرحها وتبسيطها...",
        eduSubmitBtn: "إعداد الشرح / خطة البحث",
        musnadTitle: "حروف المسند ونبذة الحضارة اليمنية القديمة",
        musnadPh: "اكتب نصاً عربياً لتحويله إلى حروف المسند...",
        musnadHeritageBtn: "نبذة الحضارة اليمنية القديمة",
        musnadTableBtn: "جدول حروف المسند",
        musnadAlphabetTitle: "جدول حروف المسند للطلاب",
        docLegalNote: "يتم الحفظ الافتراضي داخل جهاز كل عميل مجاناً، ويُفعّل الرفع السحابي للباقات السحابية المدفوعة ($2 فأعلى) برسوم الباقة. المنظومة أداة توثيق ومحاسبة إلكترونية وليست وسيطاً مالياً يحتجز الأموال.",
        aiDocPromptPh: "صياغة ذكية: مثل فاتورة بيع 1200 أو سند قبض 400 أو سند صرف 150 أو توريد بضاعة",
        docAmountPh: "المبلغ أو القيمة (مثال: 500)",
        docIssuerPh: "الجهة المصدرة / الصندوق (مثال: SND-100-8821)",
        docCounterPh: "الجهة المقابلة / العميل (مثال: مؤسسة الأفق)",
        docCurrencyPh: "العملة (USD / SAR / EUR)",
        docIncotermPh: "المرجع / البيان / شرط التسليم",
        approveDocBtn: "اعتماد",
        payDocBtn: "سداد",
        creditDocBtn: "خصم/مرتجع",
        refundDocBtn: "استرداد",
        voiceRecStart: "جاري التسجيل الصوتي... اضغط على زر الإيقاف عند الانتهاء",
        voiceRecReady: "تم تجهيز التسجيل الصوتي بنجاح",
        voiceRecErr: "تعذر الوصول إلى الميكروفون أو تم رفض الإذن",
        dockOrderTitle: "ترتيب وتحريك التبويبات",
        dockResetBtn: "استعادة الترتيب الافتراضي",
        themeTitle: "المظهر وراحة العين",
        themeAuto: "تلقائي (ليل/نهار)",
        themeLight: "نهاري مريح",
        themeDark: "ليلي",
        simTitle: "الشريحة والهوية الرقمية وتوليد الأرقام",
        genCodeBtn: "توليد وإصدار البطاقة",
        resetNumbersBtn: "تصفير بيانات الأرقام الموجودة",
        diagTitle: "فحص شامل للاتصالات والمنظومة",
        runDiagBtn: "إجراء فحص شامل الآن",
        weatherPrayerTitle: "الطقس ومواقيت الصلاة",
        supportTitle: "الدعم والمساعدة",
        instructionsTitle: "التعليمات الكاملة للمنظومة",
        openInstructionsFromSettings: "فتح التعليمات الكاملة",
        msgPlaceholder: "اكتب رسالتك هنا...",
        groupPlaceholder: "اكتب رسالة للمجموعة أو القناة...",
        aiPlaceholder: "اسأل سَنَد الذكي أو الصق نصاً للتحليل والترتيب والتلخيص...",
        tiersBannerTitle: "باقات سَنَد — حفظ محلي مجاني على جهاز العميل ورفع سحابي برسوم فئوية واضحة",
        tiersBannerDesc: "الحفظ المحلي على جهاز العميل متاح دائماً حتى بدون إنترنت، بينما يُفعّل الرفع السحابي وتوسيع السعات برسوم الباقات ($2، $2.5، $5، $10 VIP).",
        roomMonitorTitle: "مراقب نظام الغرف وإدارة الملكية المنضبطة",
        roomMonitorDesc: "السعة الهندسية المثالية للغرف المغلقة في الشبكات الخفيفة والمتوسطة هي 250 عضواً لتوازن زمن الاستجابة والتشفير، مع إمكانية التوسع حتى 1000 عضو في الفئات العليا ومنح ملكية الغرفة المنضبطة للمشترك المؤهل.",
        claimRoomBtn: "تفعيل غرفة مملوكة ومنضبطة",
        contactsTitle: "جهات الاتصال وحفظ الأرقام",
        contactsDesc: "احفظ أرقامك وأسماءك على جهازك واستوردها من الجوال أو الملفات مباشرة للوصول السريع.",
        cntNamePh: "اسم جهة الاتصال",
        cntPhonePh: "رقم الهاتف أو المعرّف (مثال: +967... أو SN1-...)",
        cntSaveBtn: "حفظ الرقم والاسم",
        cntImportBtn: "رفع / استيراد من الجوال أو ملف",
        tabs: {
          messages: "الرسائل",
          contacts: "جهات الاتصال",
          business: "الأعمال والرحلات",
          accounting_docs: "الحسابات والتوثيق",
          consultations: "الاستشارات",
          education: "التعليم والمسند",
          calls: "المكالمات",
          groups: "المجموعات والقنوات",
          closed_rooms: "الغرف المغلقة",
          sanad_ai: "سَنَد الذكي",
          subscription: "الفئات والشرائح",
          instructions: "التعليمات",
          settings: "الإعدادات"
        }
      },
      en: {
        offline: "Offline Local View", stealth: "Stealth", online: "Online", slowNet: " • Lite Net",
        radioPlay: "Start Radio", radioStop: "Stop Radio",
        radioSettingsTitle: "Sanad Radio (Optional in Settings)",
        radioSettingsDesc: "Optional control for Sanad Radio with green Start and red Stop buttons inside Settings.",
        radioNextBtn: "Next Track",
        share: "Share", touchMenu: "More", menuTitle: "Sections Menu", hide: "Hide",
        copyBtn: "Copy", copiedToast: "Copied",
        issueDoc: "Issue & Lock Official Document",
        exportJson: "Export JSON Ledger",
        exportPdf: "Official Report / Print",
        aiAutoFill: "Smart Draft Fill",
        addItemBtn: "Add Inventory Item",
        secretariatTitle: "Official Secretariat & Formal Correspondence",
        secretariatDesc: "Draft official correspondence and memos and export as Word (.doc) or print with formal institutional layout.",
        secDocTypeLabel: "Official Document Classification",
        secMsgKind: "Official Correspondence",
        secMemoKind: "Official Memorandum",
        secReportKind: "Official Letter / Statement",
        secToPh: "Recipient Authority / Entity",
        secFromPh: "Issuing Entity / Accredited Office",
        secSubjectPh: "Official Subject",
        secBodyPh: "Compose official correspondence or memorandum...",
        secSaveBtn: "Save to Local Vault",
        secExportWordBtn: "Export Word (.doc)",
        secPrintBtn: "Print / Official Copy",
        cloudUploadNotice: "Default storage is saved locally on each client device for free; cloud upload is available on paid cloud tiers ($2+) for a tier fee.",
        householdSettingsTitle: "Household & Family Requests (To Husband)",
        householdSettingsDesc: "Configure and send household and family requests to the husband directly from Settings.",
        husbandNamePh: "Husband Name or ID",
        householdNamePh: "Home / List Title",
        householdByPh: "Sent By (Family)",
        householdItemsPh: "Write household needs or items for husband...",
        addFamilyReqBtn: "Send Family Request to Husband",
        updateStatusBtn: "Update Status",
        inventoryTitle: "Inventory & Store Items",
        invValuePrefix: "Inventory Value",
        invNamePh: "Item / Product Name",
        invQtyPh: "Quantity",
        invPricePh: "Unit Price",
        marketplaceTitle: "Commission Marketplace & Product Sales",
        marketplaceDesc: "Merchants publish products with price & commission rate; buyers place documented orders.",
        mktSellerPh: "Merchant / Entity Name",
        mktProductPh: "Product Title",
        mktPricePh: "Price (USD)",
        mktCommPh: "Commission % (e.g., 5)",
        mktDescPh: "Product description & delivery terms...",
        mktPublishBtn: "Publish Product",
        mktOrderBtn: "Submit Order",
        marketsTitle: "Markets & Commodities",
        marketsItems: "Crude Oil • Gold • Silver • Wheat • Urea • Polymers & Raw Materials",
        mobilityTitle: "Flights, Hajj, Umrah & Sanad Delivery/Ride",
        mobTypeFlight: "Flight Booking",
        mobTypeHajj: "Hajj",
        mobTypeUmrah: "Umrah",
        mobTypeRide: "Sanad Ride & Delivery",
        mobFromPh: "From (City / Airport / Pickup)",
        mobToPh: "To (City / Airport / Destination)",
        mobNotesPh: "Trip, Umrah, or delivery notes",
        mobSendBtn: "Confirm & Save Request",
        faxTitle: "Official Documents & Dispatch",
        faxToPh: "Recipient ID (e.g., SN1-...)",
        faxSubjectPh: "Subject",
        faxFilePh: "File or Document Name",
        faxSendBtn: "Send Document",
        voiceCallBtn: "Voice Call",
        videoCallBtn: "Video Call (9:16)",
        groupCallBtn: "Group Call",
        roomCallBtn: "Closed Room Call",
        liveRelayBtn: "Live Room Broadcast",
        startCallBtn: "Start Call",
        recordCallBtn: "Record Call",
        stopRecordBtn: "Stop Recording",
        endCallBtn: "End Call",
        callStartedStatus: "Call is active",
        callEndedStatus: "Call ended",
        callRecordingOn: "Recording call to local vault",
        callRecordingOff: "Call recording saved",
        consultDoctorBtn: "Doctor Consultation",
        consultLawyerBtn: "Assigned Counsel",
        consultCommercialBtn: "Commercial & Financial",
        consultLegalNote: "Professional notice: AI guidance organizes points and does not replace a licensed doctor, lawyer, or advisor.",
        consultLegalDesc: "Assigned Counsel: organize case facts, contracts, claims, debts, and party rights for legal review.",
        consultCommDesc: "Commercial & Financial Advisory: analyze deals, trade terms, pricing, statements, and inventory.",
        consultDetailsPh: "Describe facts and details clearly so points and options can be organized...",
        sendConsultBtn: "Submit Consultation",
        eduTitle: "Education — Professor Sanad & Musnad Script",
        eduDesc: "Student & researcher support with collapsible Musnad script and ancient Yemeni heritage.",
        eduLevelBasic: "Elementary Level",
        eduLevelPrep: "Middle School",
        eduLevelSec: "High School",
        eduLevelUni: "University Level",
        eduLevelResearch: "Scientific Research",
        eduTopicPh: "Lesson, subject, or research topic...",
        eduPromptPh: "Write your study question, research outline, or points to explain and simplify...",
        eduSubmitBtn: "Generate Study / Research Guide",
        musnadTitle: "Musnad Script & Ancient Yemeni Heritage",
        musnadPh: "Type Arabic text to preview in Musnad characters...",
        musnadHeritageBtn: "Ancient Yemeni Heritage",
        musnadTableBtn: "Musnad Alphabet Table",
        musnadAlphabetTitle: "Student Musnad Alphabet Chart",
        docLegalNote: "Default storage stays on each client device for free; cloud upload requires a paid cloud tier ($2+).",
        aiDocPromptPh: "Smart fill: e.g., Invoice 1200, Receipt 400, Voucher 150, or Stock",
        docAmountPh: "Amount / Value (e.g., 500)",
        docIssuerPh: "Issuing Entity / Treasury (e.g., SND-100-8821)",
        docCounterPh: "Counterparty / Client",
        docCurrencyPh: "Currency (USD / SAR / EUR)",
        docIncotermPh: "Reference / Movement / Terms",
        approveDocBtn: "Approve",
        payDocBtn: "Pay",
        creditDocBtn: "Credit/Return",
        refundDocBtn: "Refund",
        voiceRecStart: "Recording audio... Tap stop when finished",
        voiceRecReady: "Audio clip ready",
        voiceRecErr: "Microphone unavailable or permission denied",
        dockOrderTitle: "Arrange & Move Tabs",
        dockResetBtn: "Reset Default Order",
        themeTitle: "Appearance & Eye Comfort",
        themeAuto: "Auto (Day/Night)",
        themeLight: "Light Comfort",
        themeDark: "Dark",
        simTitle: "SIM, Digital Identity & Official Card",
        genCodeBtn: "Generate & Issue Official Card",
        resetNumbersBtn: "Reset Existing Numbers Data",
        diagTitle: "Full Connectivity & System Diagnostics",
        runDiagBtn: "Run Full Diagnostics",
        weatherPrayerTitle: "Weather & Prayer Times",
        supportTitle: "Support & Help",
        instructionsTitle: "Complete System Instructions",
        openInstructionsFromSettings: "Open Full Instructions",
        msgPlaceholder: "Write your message here...",
        groupPlaceholder: "Write a message to the group or channel...",
        aiPlaceholder: "Ask Sanad AI or paste text to analyze, summarize, and structure...",
        tiersBannerTitle: "SANAD Tiers — Free Client Device Vault & Paid Cloud Upload Tiers",
        tiersBannerDesc: "Local device storage works offline; cloud upload and room capacity scale by paid tier ($2, $2.5, $5, $10 VIP).",
        roomMonitorTitle: "Room System Monitor & Governed Room Ownership",
        roomMonitorDesc: "Balanced room capacity for low/medium networks is 250 members, scaling up to 1000 in higher tiers.",
        claimRoomBtn: "Activate Governed Owned Room",
        contactsTitle: "Contacts & Saved Numbers",
        contactsDesc: "Save phone numbers and names on your device or import from phone/files for quick access.",
        cntNamePh: "Contact Name",
        cntPhonePh: "Phone Number or ID",
        cntSaveBtn: "Save Number & Name",
        cntImportBtn: "Import from Phone / File",
        tabs: {
          messages: "Messages",
          contacts: "Contacts",
          business: "Business & Travel",
          accounting_docs: "Accounts & Docs",
          consultations: "Consultations",
          education: "Education & Musnad",
          calls: "Calls",
          groups: "Groups & Channels",
          closed_rooms: "Closed Rooms",
          sanad_ai: "Sanad AI",
          subscription: "Tiers & Card",
          instructions: "Instructions",
          settings: "Settings"
        }
      }
    };

    function tr(key) {
      const pack = I18N[state.lang] || I18N.ar;
      return pack[key] !== undefined ? pack[key] : I18N.ar[key];
    }

    function tabLabel(id) {
      const pack = I18N[state.lang] || I18N.ar;
      return (pack.tabs && pack.tabs[id]) || (I18N.ar.tabs && I18N.ar.tabs[id]) || id;
    }

    function copyTextToClipboard(text) {
      if (!text) return;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast(tr("copiedToast"))).catch(() => fallbackCopy(text));
      } else {
        fallbackCopy(text);
      }
    }

    function fallbackCopy(text) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        showToast(tr("copiedToast"));
      } catch (_) {}
    }

    function translateDocType(code) {
      const map = {
        ar: {
          INVOICE: "فاتورة بيع",
          DEBT_NOTE: "سند مديونية",
          ORDER_DISPATCH: "طلب / مرسالية",
          RECEIPT_VOUCHER: "سند قبض",
          PAYMENT_VOUCHER: "سند صرف",
          STOCK_RECEIPT: "توريد مخزني",
          QUOTATION: "عرض سعر (تمهيدي)",
          PROFORMA_INVOICE: "فاتورة مبدئية (تمهيدي)"
        },
        en: {
          INVOICE: "Sales Invoice",
          DEBT_NOTE: "Debt Note",
          ORDER_DISPATCH: "Order / Dispatch",
          RECEIPT_VOUCHER: "Receipt Voucher",
          PAYMENT_VOUCHER: "Payment Voucher",
          STOCK_RECEIPT: "Stock Receipt",
          QUOTATION: "Quotation (Provisional)",
          PROFORMA_INVOICE: "Proforma Invoice (Provisional)"
        }
      };
      const langMap = map[state.lang] || map.ar;
      return langMap[code] || map.ar[code] || code;
    }

    function translateStatus(st) {
      const m = {
        ar: {
          "بانتظار الاعتماد": "بانتظار الاعتماد",
          "مفتوح": "مفتوح",
          "مسوّى جزئياً": "مسوّى جزئياً",
          "مسوّى بالكامل / مردود": "مسوّى بالكامل / مردود",
          "معتمد (تمهيدي)": "معتمد (تمهيدي)",
          "جديد": "جديد",
          "قيد التجهيز": "قيد التجهيز",
          "تم التوفير": "تم التوفير"
        },
        en: {
          "بانتظار الاعتماد": "Pending Approval",
          "مفتوح": "Open",
          "مسوّى جزئياً": "Partially Settled",
          "مسوّى بالكامل / مردود": "Settled / Refunded",
          "معتمد (تمهيدي)": "Approved (Provisional)",
          "جديد": "New",
          "قيد التجهيز": "Preparing",
          "تم التوفير": "Fulfilled"
        }
      };
      const dict = m[state.lang] || m.ar;
      return dict[st] || st;
    }

    function translateMedDept(deptCode) {
      const d = {
        ar: {
          general: "الطب العام والباطنية",
          pediatrics: "طب الأطفال والأسرة",
          women: "صحة المرأة والحمل",
          nutrition: "التغذية والصحة الوقائية",
          urgent: "الإسعاف والتوجيه العاجل"
        },
        en: {
          general: "General & Internal Medicine",
          pediatrics: "Pediatrics & Family",
          women: "Women & Maternity Health",
          nutrition: "Nutrition & Preventive Care",
          urgent: "Urgent Triage Guidance"
        }
      };
      const langD = d[state.lang] || d.ar;
      return langD[deptCode] || d.ar[deptCode] || deptCode;
    }

    function translateEduLevel(lvl) {
      const map = {
        basic: tr("eduLevelBasic"),
        prep: tr("eduLevelPrep"),
        secondary: tr("eduLevelSec"),
        university: tr("eduLevelUni"),
        research: tr("eduLevelResearch")
      };
      return map[lvl] || tr("eduLevelUni");
    }

    const COUNTRIES = [
      { code: "YE", name: "اليمن", dial: "+967" },
      { code: "SA", name: "السعودية", dial: "+966" },
      { code: "AE", name: "الإمارات", dial: "+971" },
      { code: "EG", name: "مصر", dial: "+20" },
      { code: "JO", name: "الأردن", dial: "+962" },
      { code: "QA", name: "قطر", dial: "+974" },
      { code: "KW", name: "الكويت", dial: "+965" },
      { code: "BH", name: "البحرين", dial: "+973" },
      { code: "OM", name: "عُمان", dial: "+968" },
      { code: "IQ", name: "العراق", dial: "+964" },
      { code: "LB", name: "لبنان", dial: "+961" },
      { code: "SY", name: "سوريا", dial: "+963" },
      { code: "PS", name: "فلسطين", dial: "+970" },
      { code: "MA", name: "المغرب", dial: "+212" },
      { code: "DZ", name: "الجزائر", dial: "+213" },
      { code: "TN", name: "تونس", dial: "+216" },
      { code: "LY", name: "ليبيا", dial: "+218" },
      { code: "SD", name: "السودان", dial: "+249" },
      { code: "TR", name: "تركيا", dial: "+90" },
      { code: "US", name: "الولايات المتحدة", dial: "+1" },
      { code: "GB", name: "المملكة المتحدة", dial: "+44" },
      { code: "FR", name: "فرنسا", dial: "+33" },
      { code: "DE", name: "ألمانيا", dial: "+49" },
      { code: "CN", name: "الصين", dial: "+86" },
      { code: "IN", name: "الهند", dial: "+91" },
      { code: "ID", name: "إندونيسيا", dial: "+62" },
      { code: "MY", name: "ماليزيا", dial: "+60" },
      { code: "PK", name: "باكستان", dial: "+92" },
      { code: "CA", name: "كندا", dial: "+1" },
      { code: "AU", name: "أستراليا", dial: "+61" }
    ];

    const TIER_SPECS = {
      TIER_1: { id: "TIER_1", priceLabel: "$1", title: "الفئة 1 ($1)", prefix: "SN1", roomCap: 0, cloudUpload: false, desc: "حفظ محلي مجاني على جهاز العميل + مراسلات ومجموعات وقنوات أساسية." },
      TIER_2: { id: "TIER_2", priceLabel: "$2", title: "الفئة 2 ($2)", prefix: "SN2", roomCap: 150, cloudUpload: true, desc: "حفظ محلي + رفع سحابي مدفوع برسوم الفئة + غرف حتى 150 عضواً." },
      TIER_2_5: { id: "TIER_2_5", priceLabel: "$2.5", title: "الفئة 2.5 ($2.5)", prefix: "SN25", roomCap: 250, cloudUpload: true, desc: "سعة متوازنة 250 عضواً ورفع سحابي مدفوع وأولوية جيدة." },
      TIER_5: { id: "TIER_5", priceLabel: "$5", title: "الفئة 5 ($5)", prefix: "SN50", roomCap: 500, cloudUpload: true, desc: "غرف حتى 500 عضو وأدوات أعمال وتقارير متقدمة + رفع سحابي." },
      TIER_10_VIP: { id: "TIER_10_VIP", priceLabel: "$10 VIP", title: "الفئة 10 VIP ($10)", prefix: "SNVIP", roomCap: 1000, cloudUpload: true, desc: "غرف حتى 1000 عضو وملكية غرفة منضبطة وأولوية قصوى + رفع سحابي." }
    };

    const ALL_SECTION_IDS = [
      "messages",
      "contacts",
      "business",
      "accounting_docs",
      "consultations",
      "education",
      "calls",
      "groups",
      "closed_rooms",
      "sanad_ai",
      "subscription",
      "instructions",
      "settings"
    ];

    const DEFAULT_DOCK_IDS = ["messages", "contacts", "business", "accounting_docs", "education", "instructions", "settings"];

    function loadSavedDockIds() {
      try {
        const raw = localStorage.getItem("sanad_dock_ids_v22");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length >= 2) {
            return parsed.filter((id) => ALL_SECTION_IDS.includes(id));
          }
        }
      } catch (_) {}
      return [...DEFAULT_DOCK_IDS];
    }

    const DEFAULT_DOCS = [
      {
        docId: "SND-INV-2026-0001",
        docType: "INVOICE",
        isProvisional: false,
        issuerId: "الصندوق الرئيسي • SND-100-8821",
        counterpartyId: "الجهة المقابلة: مؤسسة الأفق",
        currency: "USD",
        incoterm: "حركة مبيعات • FOB",
        originalAmount: 1000.0,
        paidAmount: 400.0,
        creditAmount: 200.0,
        refundAmount: 0.0,
        remainingBalance: 400.0,
        approvalStatus: "APPROVED",
        lifecycleStatus: "مسوّى جزئياً",
        locked: true,
        issuedAt: "2026-12-13T08:00:00Z"
      },
      {
        docId: "SND-RCV-2026-0001",
        docType: "RECEIPT_VOUCHER",
        isProvisional: false,
        issuerId: "الصندوق الرئيسي • SND-100-8821",
        counterpartyId: "الجهة المقابلة: مؤسسة الأفق",
        currency: "USD",
        incoterm: "سند قبض وتوريد إلى الصندوق",
        originalAmount: 400.0,
        paidAmount: 400.0,
        creditAmount: 0.0,
        refundAmount: 0.0,
        remainingBalance: 0.0,
        approvalStatus: "APPROVED",
        lifecycleStatus: "مسوّى بالكامل / مردود",
        locked: true,
        issuedAt: "2026-12-13T08:15:00Z"
      }
    ];

    const state = {
      activeNodeUrl: "https://my-server-t0s5.onrender.com",
      activeTab: "messages",
      dockIds: loadSavedDockIds(),
      lang: localStorage.getItem("sanad_lang_v22") || "ar",
      themeMode: localStorage.getItem("sanad_theme_mode_v22") || "auto",
      radioPlaying: false,
      radioTrackIndex: 0,
      radioContinuousTone: true,
      connected: true,
      visibilityMode: "online",
      lowBandwidth: false,
      selectedTier: "TIER_1",
      countryCode: "YE",
      activeCard: {
        cardNumber: "SN1-YE-88142910",
        cardCode: "SND-8814",
        tier: "TIER_1",
        countryCode: "YE",
        subscriberName: "مستخدم سَنَد"
      },
      savedCards: ["SN1-YE-88142910", "SNVIP-SA-88881234"],
      contacts: [
        { id: "cnt-auto-1", name: "الزوج", phoneOrId: "+967770000000" },
        { id: "cnt-auto-2", name: "مكتب المتابعة", phoneOrId: "SN2-YE-44210987" }
      ],
      showHeritageBrief: false,
      showMusnadTable: false,
      roomAutoReplyEnabled: true,
      roomAutoReplyMessage: "شكراً لتواصلكم داخل الغرفة المغلقة؛ تم استلام رسالتكم وجارٍ المتابعة.",
      roomEmailInput: "",
      roomEmailOtpSent: "",
      roomEmailVerified: false,
      roomSupportTickets: [],
      callActive: false,
      callKind: "video",
      groupCallMode: false,
      roomCallMode: false,
      liveRelayActive: false,
      callStatusMsg: "",
      callRecordingActive: false,
      callRecordedSeconds: 0,
      oneTimeMode: false,
      openedOneTimeIds: [],
      selectedMsgId: null,
      pinnedIds: [],
      starredIds: [],
      attachedFileName: null,
      attachedFileDataUrl: null,
      recordedAudioUrl: null,
      voiceStatusMsg: "",
      isRecordingNow: false,
      voiceElapsedSec: 0,
      activeGroupName: "المجموعة العامة",
      groupsList: ["المجموعة العامة", "قناة سند الرسمية", "مجموعة التجار والأعمال"],
      closedRooms: [
        { title: "غرفة التنسيق المعتمدة (سعة مثالية 250)", recordingPolicy: "sender_only", capacity: 250, ownerLabel: "إدارة سَنَد" }
      ],
      unreadCounts: {
        messages: 0,
        contacts: 0,
        accounting_docs: 0,
        consultations: 0,
        education: 0,
        calls: 0,
        closed_rooms: 0,
        business: 0
      },
      messages: [
        {
          id: "demo-welcome-1",
          threadId: "general",
          senderName: "SANAD",
          countryCode: "YE",
          text: "مرحباً بك في منظومة SANAD — جميع رسائلك وبياناتك محفوظة على جهازك ويمكنك تصفحها حتى بدون إنترنت.",
          deliveryStatus: "delivered"
        }
      ],
      secretariatDrafts: [],
      inventoryItems: [
        { sku: "ITM-001", name: "زيت نباتي ممتاز", qty: 45, unitPrice: 18.0, currency: "USD" },
        { sku: "ITM-002", name: "أرز بسمتي فاخر", qty: 120, unitPrice: 14.5, currency: "USD" }
      ],
      marketplaceProducts: [
        {
          id: "PRD-01",
          seller: "مؤسسة الوادي للتجارة",
          title: "عسل سدر طبيعي فاخر (1 كجم)",
          price: 45.0,
          commissionRate: 5.0,
          currency: "USD",
          desc: "تعبئة محكمة مع إمكانية التوصيل المباشر أو توثيق الفاتورة والعمولة.",
          ordersCount: 0
        }
      ],
      husbandRecipient: "الزوج",
      familyRequests: [
        {
          id: "FAM-01",
          familyName: "طلبات المنزل والأسرة",
          requestedBy: "الأسرة",
          recipientName: "الزوج",
          itemsText: "خضروات طازجة، أرز، زيت، خبز، مستلزمات منزلية",
          status: "جديد",
          createdAt: "اليوم"
        }
      ],
      consultationsList: [],
      activeConsultTrack: "medical",
      activeMedicalDeptCode: "general",
      activeEduLevel: "university",
      musnadInputText: "حضارة سبأ والمسند",
      educationNotes: [],
      docFaxes: [],
      mobilityBookings: [],
      agroPrayer: null,
      otpRemainingSec: 300,
      otpAttemptNumber: 1,
      ledgerDocs: DEFAULT_DOCS,
      lastGeneratedCode: "SND-8814",
      diagnosticsReport: []
    };

    function sanitizeNumber(val, fallback = 0, min = 0) {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Math.max(min, Number(n.toFixed(2)));
    }

    function normalizeDocRecord(d, idx = 0) {
      const originalAmount = sanitizeNumber(d && d.originalAmount, 0, 0);
      const paidAmount = sanitizeNumber(d && d.paidAmount, 0, 0);
      const creditAmount = sanitizeNumber(d && d.creditAmount, 0, 0);
      const refundAmount = sanitizeNumber(d && d.refundAmount, 0, 0);
      const isProvisional = Boolean(d && d.isProvisional);
      const computedBalance = isProvisional
        ? 0
        : Math.max(0, Number((originalAmount - paidAmount - creditAmount).toFixed(2)));
      return {
        docId: String((d && d.docId) || `SND-DOC-${String(idx + 1).padStart(4, "0")}`),
        docType: String((d && d.docType) || "INVOICE"),
        isProvisional,
        issuerId: String((d && d.issuerId) || "الصندوق الرئيسي"),
        counterpartyId: String((d && d.counterpartyId) || "الجهة المقابلة"),
        currency: String((d && d.currency) || "USD").toUpperCase(),
        incoterm: String((d && d.incoterm) || "حركة مالية"),
        originalAmount,
        paidAmount,
        creditAmount,
        refundAmount,
        remainingBalance: computedBalance,
        approvalStatus: (d && d.approvalStatus) === "APPROVED" ? "APPROVED" : "PENDING_APPROVAL",
        lifecycleStatus: String((d && d.lifecycleStatus) || "مفتوح"),
        locked: true,
        issuedAt: String((d && d.issuedAt) || new Date().toISOString())
      };
    }

    function normalizeLoadedState(p) {
      if (!p || typeof p !== "object") return;
      if (Array.isArray(p.messages) && p.messages.length) {
        state.messages = p.messages.filter((m) => m && typeof m.text === "string").slice(-200);
      }
      if (Array.isArray(p.contacts) && p.contacts.length) {
        state.contacts = p.contacts
          .filter((c) => c && (c.name || c.phoneOrId))
          .map((c, idx) => ({
            id: String(c.id || `cnt-${idx}`),
            name: String(c.name || c.phoneOrId),
            phoneOrId: String(c.phoneOrId || c.name)
          }));
      }
      if (Array.isArray(p.ledgerDocs) && p.ledgerDocs.length) {
        state.ledgerDocs = p.ledgerDocs.map((d, i) => normalizeDocRecord(d, i));
      }
      if (Array.isArray(p.inventoryItems) && p.inventoryItems.length) {
        state.inventoryItems = p.inventoryItems.map((it, i) => ({
          sku: String(it.sku || `ITM-${i + 1}`),
          name: String(it.name || "صنف"),
          qty: sanitizeNumber(it.qty, 0, 0),
          unitPrice: sanitizeNumber(it.unitPrice, 0, 0),
          currency: String(it.currency || "USD")
        }));
      }
      if (Array.isArray(p.marketplaceProducts) && p.marketplaceProducts.length) {
        state.marketplaceProducts = p.marketplaceProducts.map((pr, i) => ({
          id: String(pr.id || `PRD-${i + 1}`),
          seller: String(pr.seller || "مؤسسة سَنَد"),
          title: String(pr.title || "منتج"),
          price: sanitizeNumber(pr.price, 0, 0),
          commissionRate: Math.min(100, sanitizeNumber(pr.commissionRate, 5, 0)),
          currency: String(pr.currency || "USD"),
          desc: String(pr.desc || ""),
          ordersCount: Math.max(0, Math.floor(Number(pr.ordersCount) || 0))
        }));
      }
      if (typeof p.husbandRecipient === "string" && p.husbandRecipient.trim()) {
        state.husbandRecipient = p.husbandRecipient.trim();
      }
      if (Array.isArray(p.familyRequests) && p.familyRequests.length) {
        state.familyRequests = p.familyRequests.map((r, idx) => ({
          id: String(r.id || `FAM-${idx + 1}`),
          familyName: String(r.familyName || "طلبات المنزل والأسرة"),
          requestedBy: String(r.requestedBy || "الأسرة"),
          recipientName: String(r.recipientName || state.husbandRecipient || "الزوج"),
          itemsText: String(r.itemsText || ""),
          status: String(r.status || "جديد"),
          createdAt: String(r.createdAt || "اليوم")
        }));
      }
      if (Array.isArray(p.secretariatDrafts)) state.secretariatDrafts = p.secretariatDrafts;
      if (Array.isArray(p.mobilityBookings)) state.mobilityBookings = p.mobilityBookings;
      if (Array.isArray(p.docFaxes)) state.docFaxes = p.docFaxes;
      if (Array.isArray(p.consultationsList)) state.consultationsList = p.consultationsList;
      if (Array.isArray(p.educationNotes)) state.educationNotes = p.educationNotes;
      if (Array.isArray(p.closedRooms) && p.closedRooms.length) state.closedRooms = p.closedRooms;
      if (Array.isArray(p.savedCards) && p.savedCards.length) state.savedCards = p.savedCards.map(String);
      if (p.activeCard && p.activeCard.cardNumber) state.activeCard = p.activeCard;
      if (p.countryCode && COUNTRIES.some((c) => c.code === p.countryCode)) state.countryCode = p.countryCode;
      if (p.selectedTier && TIER_SPECS[p.selectedTier]) state.selectedTier = p.selectedTier;
      if (typeof p.musnadInputText === "string") state.musnadInputText = p.musnadInputText;
      if (typeof p.lastGeneratedCode === "string") state.lastGeneratedCode = p.lastGeneratedCode;
      if (typeof p.roomAutoReplyEnabled === "boolean") state.roomAutoReplyEnabled = p.roomAutoReplyEnabled;
      if (typeof p.roomAutoReplyMessage === "string") state.roomAutoReplyMessage = p.roomAutoReplyMessage;
      if (typeof p.roomEmailInput === "string") state.roomEmailInput = p.roomEmailInput;
      if (typeof p.roomEmailVerified === "boolean") state.roomEmailVerified = p.roomEmailVerified;
      if (Array.isArray(p.roomSupportTickets)) state.roomSupportTickets = p.roomSupportTickets;
      if (p.visibilityMode && ["online", "stealth", "offline"].includes(p.visibilityMode)) {
        state.visibilityMode = p.visibilityMode;
        state.connected = p.visibilityMode !== "offline";
      }
    }

    function savePersistentState() {
      try {
        localStorage.setItem("sanad_lang_v22", state.lang);
        localStorage.setItem("sanad_theme_mode_v22", state.themeMode);
        localStorage.setItem("sanad_dock_ids_v22", JSON.stringify(state.dockIds));
        localStorage.setItem("sanad_state_v22", JSON.stringify({
          messages: state.messages.slice(-200),
          contacts: state.contacts,
          ledgerDocs: state.ledgerDocs,
          inventoryItems: state.inventoryItems,
          marketplaceProducts: state.marketplaceProducts,
          husbandRecipient: state.husbandRecipient,
          familyRequests: state.familyRequests,
          secretariatDrafts: state.secretariatDrafts,
          mobilityBookings: state.mobilityBookings,
          docFaxes: state.docFaxes,
          consultationsList: state.consultationsList,
          educationNotes: state.educationNotes,
          closedRooms: state.closedRooms,
          savedCards: state.savedCards,
          activeCard: state.activeCard,
          countryCode: state.countryCode,
          selectedTier: state.selectedTier,
          musnadInputText: state.musnadInputText,
          lastGeneratedCode: state.lastGeneratedCode,
          roomAutoReplyEnabled: state.roomAutoReplyEnabled,
          roomAutoReplyMessage: state.roomAutoReplyMessage,
          roomEmailInput: state.roomEmailInput,
          roomEmailVerified: state.roomEmailVerified,
          roomSupportTickets: state.roomSupportTickets,
          visibilityMode: state.visibilityMode
        }));
      } catch (_) {}
    }

    function loadPersistentState() {
      try {
        const raw = localStorage.getItem("sanad_state_v22");
        if (!raw) return;
        normalizeLoadedState(JSON.parse(raw));
      } catch (_) {}
    }

    let mediaRecorderRef = null;
    let activeVoiceStreamRef = null;
    let audioChunksRef = [];
    let voiceTimerInterval = null;
    let otpTimerInterval = null;
    let callTimerInterval = null;
    let localCallStream = null;
    let audioCtxRef = null;
    let radioOscRef = null;
    let radioGainRef = null;
    let radioAudioEl = null;
    let radioLoopTimer = null;
    let wsInstance = null;

    function releaseVoiceResources() {
      if (voiceTimerInterval) {
        clearInterval(voiceTimerInterval);
        voiceTimerInterval = null;
      }
      state.voiceElapsedSec = 0;
      state.isRecordingNow = false;
      if (mediaRecorderRef) {
        try {
          mediaRecorderRef.ondataavailable = null;
          mediaRecorderRef.onstop = null;
          if (mediaRecorderRef.state === "recording") mediaRecorderRef.stop();
        } catch (_) {}
        mediaRecorderRef = null;
      }
      if (activeVoiceStreamRef) {
        try {
          activeVoiceStreamRef.getTracks().forEach((tr) => tr.stop());
        } catch (_) {}
        activeVoiceStreamRef = null;
      }
    }

    async function toggleVoiceRecording() {
      if (state.isRecordingNow) {
        releaseVoiceResources();
        state.voiceStatusMsg = tr("voiceRecReady");
        renderView();
        showToast(tr("voiceRecReady"));
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        state.voiceStatusMsg = tr("voiceRecErr");
        renderView();
        return showToast(tr("voiceRecErr"));
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        activeVoiceStreamRef = stream;
        audioChunksRef = [];
        const recorder = new MediaRecorder(stream);
        mediaRecorderRef = recorder;
        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) audioChunksRef.push(ev.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(audioChunksRef, { type: recorder.mimeType || "audio/webm" });
          const reader = new FileReader();
          reader.onloadend = () => {
            state.recordedAudioUrl = reader.result;
            state.voiceStatusMsg = tr("voiceRecReady");
            renderView();
          };
          reader.readAsDataURL(blob);
          if (activeVoiceStreamRef) {
            activeVoiceStreamRef.getTracks().forEach((t) => t.stop());
            activeVoiceStreamRef = null;
          }
        };
        recorder.start();
        state.isRecordingNow = true;
        state.voiceElapsedSec = 0;
        state.voiceStatusMsg = tr("voiceRecStart");
        voiceTimerInterval = setInterval(() => {
          state.voiceElapsedSec += 1;
          const statusEl = document.querySelector(".main-view .muted span");
          if (statusEl) statusEl.textContent = `${state.voiceStatusMsg} (${formatElapsedSec(state.voiceElapsedSec)})`;
        }, 1000);
        renderView();
      } catch (_) {
        state.voiceStatusMsg = tr("voiceRecErr");
        renderView();
        showToast(tr("voiceRecErr"));
      }
    }

    function sendRichMessage(threadId, textareaId) {
      const box = document.getElementById(textareaId);
      const rawText = box ? box.value.trim() : "";
      if (!rawText && !state.attachedFileName && !state.recordedAudioUrl) {
        return showToast("اكتب رسالة أو أرفق ملفاً أو تسجيلاً صوتياً");
      }

      if (threadId === "sanad_ai") {
        const reply = generateSmartAiResponse(rawText);
        const outEl = document.getElementById("sanadAiOutput");
        if (outEl) {
          outEl.textContent = reply;
          outEl.classList.remove("muted");
        }
        if (box) {
          box.value = "";
          resizeRectBox(box);
        }
        showToast("تم التحليل");
        return;
      }

      const sender = (state.activeCard && state.activeCard.subscriberName) || "SANAD";
      const newMsg = {
        id: "msg-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
        threadId: threadId || "general",
        senderName: threadId === "groups" ? `${sender} • ${state.activeGroupName}` : sender,
        countryCode: state.countryCode,
        text: rawText || state.attachedFileName || "مقطع صوتي",
        attachmentName: state.attachedFileName || null,
        attachmentDataUrl: state.attachedFileDataUrl || null,
        audioDataUrl: state.recordedAudioUrl || null,
        oneTime: Boolean(state.oneTimeMode),
        deliveryStatus: navigator.onLine ? "delivered" : "saved_local"
      };

      state.messages.push(newMsg);
      state.attachedFileName = null;
      state.attachedFileDataUrl = null;
      state.recordedAudioUrl = null;
      state.voiceStatusMsg = "";
      state.oneTimeMode = false;
      if (box) {
        box.value = "";
        resizeRectBox(box);
      }
      savePersistentState();
      renderView();
      showToast("تم الحفظ والإرسال");
    }

    function createNewGroup() {
      const nameEl = document.getElementById("newGroupName");
      const kindEl = document.getElementById("newChannelKind");
      const nm = nameEl ? nameEl.value.trim() : "";
      if (!nm) return showToast("أدخل اسم المجموعة أو القناة");
      const prefix = kindEl && kindEl.value === "channel" ? "قناة: " : "";
      const fullName = `${prefix}${nm}`;
      if (!state.groupsList.includes(fullName)) state.groupsList.unshift(fullName);
      state.activeGroupName = fullName;
      if (nameEl) nameEl.value = "";
      savePersistentState();
      renderView();
      showToast(`تم إنشاء ${fullName}`);
    }

    function createClosedRoom() {
      const titleEl = document.getElementById("roomTitleInput");
      const polEl = document.getElementById("roomRecPolicy");
      const title = titleEl ? titleEl.value.trim() : `غرفة مغلقة #${state.closedRooms.length + 1}`;
      const policy = polEl ? polEl.value : "sender_only";
      const tierSpec = TIER_SPECS[state.selectedTier] || TIER_SPECS.TIER_1;
      const cap = tierSpec.roomCap > 0 ? tierSpec.roomCap : 250;
      state.closedRooms.unshift({
        title,
        recordingPolicy: policy,
        capacity: cap,
        ownerLabel: (state.activeCard && state.activeCard.subscriberName) || "مستخدم سَنَد"
      });
      if (titleEl) titleEl.value = "";
      savePersistentState();
      renderView();
      showToast("تم إنشاء الغرفة المغلقة");
    }

    function claimGovernedRoom() {
      const tierSpec = TIER_SPECS[state.selectedTier] || TIER_SPECS.TIER_1;
      const cap = tierSpec.roomCap >= 250 ? tierSpec.roomCap : 250;
      state.closedRooms.unshift({
        title: `غرفة مملوكة ومنضبطة (${cap} عضو)`,
        recordingPolicy: "sender_only",
        capacity: cap,
        ownerLabel: (state.activeCard && state.activeCard.subscriberName) || "المالك المعتمد"
      });
      savePersistentState();
      renderView();
      showToast(tr("claimRoomBtn"));
    }

    function selectCallKind(kind) {
      state.callKind = kind === "audio" ? "audio" : "video";
      if (state.callActive) {
        stopCallMediaStream();
        if (state.callKind === "video") startVideoCallPreview();
      }
      renderView();
    }

    function stopCallMediaStream() {
      if (localCallStream) {
        try {
          localCallStream.getTracks().forEach((tr) => tr.stop());
        } catch (_) {}
        localCallStream = null;
      }
      const vid = document.getElementById("localCallVideo");
      if (vid) vid.srcObject = null;
    }

    async function startVideoCallPreview() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return;
      try {
        localCallStream = await navigator.mediaDevices.getUserMedia({
          video: { aspectRatio: 9 / 16, facingMode: "user" },
          audio: true
        });
        const vid = document.getElementById("localCallVideo");
        if (vid) vid.srcObject = localCallStream;
      } catch (_) {}
    }

    function sendCallSignal(action) {
      const targetEl = document.getElementById("callTarget");
      const target = (targetEl && targetEl.value.trim()) || (state.activeCard && state.activeCard.cardNumber) || "SANAD";
      if (action === "start") {
        state.callActive = true;
        state.callStatusMsg = `${tr("callStartedStatus")} • ${target}`;
        renderView();
        if (state.callKind === "video") startVideoCallPreview();
        showToast(tr("callStartedStatus"));
      } else {
        state.callActive = false;
        state.callRecordingActive = false;
        if (callTimerInterval) {
          clearInterval(callTimerInterval);
          callTimerInterval = null;
        }
        stopCallMediaStream();
        state.callStatusMsg = `${tr("callEndedStatus")} • ${target}`;
        renderView();
        showToast(tr("callEndedStatus"));
      }
    }

    function toggleCallRecording() {
      if (!state.callRecordingActive) {
        state.callRecordingActive = true;
        state.callRecordedSeconds = 0;
        state.callStatusMsg = tr("callRecordingOn");
        clearInterval(callTimerInterval);
        callTimerInterval = setInterval(() => {
          state.callRecordedSeconds += 1;
          if (state.activeTab === "calls") renderView();
        }, 1000);
        renderView();
        showToast(tr("callRecordingOn"));
      } else {
        state.callRecordingActive = false;
        clearInterval(callTimerInterval);
        callTimerInterval = null;
        state.callStatusMsg = `${tr("callRecordingOff")} (${formatElapsedSec(state.callRecordedSeconds)})`;
        renderView();
        showToast(tr("callRecordingOff"));
      }
    }

    function submitConsultation() {
      const titleEl = document.getElementById("consultTitleInput");
      const detailsEl = document.getElementById("consultDetailsInput");
      const details = detailsEl ? detailsEl.value.trim() : "";
      if (!details) return showToast("اشرح تفاصيل الاستشارة أولاً");
      const trackLabel = state.activeConsultTrack === "medical"
        ? `${tr("consultDoctorBtn")} (${translateMedDept(state.activeMedicalDeptCode)})`
        : state.activeConsultTrack === "legal"
          ? tr("consultLawyerBtn")
          : tr("consultCommercialBtn");
      const title = (titleEl && titleEl.value.trim()) || trackLabel;
      const aiGuidance = `تنظيم النقاط والمقترحات (${trackLabel}):\n• تلخيص الوقائع والمعطيات الأساسية.\n• تحديد الوثائق أو الفحوصات أو البيانات الداعمة المطلوبة.\n• ترتيب الخيارات والخطوات التالية للمراجعة المتخصصة.`;

      state.consultationsList.unshift({
        id: "CNS-" + Date.now().toString().slice(-5),
        trackLabel,
        title,
        details,
        aiGuidance
      });
      if (titleEl) titleEl.value = "";
      if (detailsEl) detailsEl.value = "";
      savePersistentState();
      renderView();
      showToast("تم تسجيل الاستشارة");
    }

    function submitEducationGuide() {
      const topicEl = document.getElementById("eduTopicInput");
      const promptEl = document.getElementById("eduPromptInput");
      const prompt = promptEl ? promptEl.value.trim() : "";
      if (!prompt) return showToast("اكتب السؤال الدراسي أو موضوع البحث");
      const levelLabel = translateEduLevel(state.activeEduLevel);
      const topic = (topicEl && topicEl.value.trim()) || levelLabel;
      const body = `المستوى: ${levelLabel}\nالمحور: ${topic}\n\n1. الفكرة المحورية والملخص المبسط:\n${prompt}\n\n2. خطوات الفهم أو خطة البحث:\n• تحديد المفاهيم الأساسية والمصطلحات.\n• تقسيم الموضوع إلى عناصر متسلسلة مع أمثلة تطبيقية.\n• مراجعة النتائج وتوثيق المراجع المعتمدة.`;

      state.educationNotes.unshift({
        id: "EDU-" + Date.now().toString().slice(-5),
        levelLabel,
        topic,
        body
      });
      if (topicEl) topicEl.value = "";
      if (promptEl) promptEl.value = "";
      savePersistentState();
      renderView();
      showToast("تم إعداد الشرح");
    }

    function loadMarketsAndWeather() {
      const regEl = document.getElementById("agroRegion");
      const outEl = document.getElementById("marketWeatherResult");
      const region = (regEl && regEl.value.trim()) || getCountryObj(state.countryCode).name;
      const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      if (outEl) {
        outEl.textContent = `المنطقة: ${region} (${nowStr}) — ${tr("marketsItems")}`;
        outEl.classList.remove("muted");
      }
      showToast("تم التحديث");
    }

    function bookMobility() {
      const typeEl = document.getElementById("mobType");
      const pickEl = document.getElementById("mobPickup");
      const dropEl = document.getElementById("mobDropoff");
      const notesEl = document.getElementById("mobNotes");
      const serviceType = typeEl ? typeEl.options[typeEl.selectedIndex].text : tr("mobTypeFlight");
      const pickup = pickEl ? pickEl.value.trim() : "";
      const dropoff = dropEl ? dropEl.value.trim() : "";
      const notes = notesEl ? notesEl.value.trim() : "";
      if (!pickup && !dropoff && !notes) return showToast("أدخل بيانات الرحلة أو الطلب");

      state.mobilityBookings.unshift({
        id: "MOB-" + Date.now().toString().slice(-5),
        serviceType,
        pickup,
        dropoff,
        notes
      });
      if (pickEl) pickEl.value = "";
      if (dropEl) dropEl.value = "";
      if (notesEl) notesEl.value = "";
      savePersistentState();
      renderView();
      showToast(tr("mobSendBtn"));
    }

    function sendSanadFax() {
      const toEl = document.getElementById("faxTo");
      const subjEl = document.getElementById("faxSubject");
      const fileEl = document.getElementById("faxDoc");
      const to = toEl ? toEl.value.trim() : "";
      const subject = subjEl ? subjEl.value.trim() : "";
      const fileName = fileEl ? fileEl.value.trim() : "";
      if (!to && !subject && !fileName) return showToast("أدخل بيانات المراسلة");

      state.docFaxes.unshift({
        id: "FAX-" + Date.now().toString().slice(-5),
        to: to || "الجهة المستلمة",
        subject: subject || "مراسلة رسمية",
        fileName: fileName || "مستند.pdf",
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      });
      if (toEl) toEl.value = "";
      if (subjEl) subjEl.value = "";
      if (fileEl) fileEl.value = "";
      savePersistentState();
      renderView();
      showToast(tr("faxSendBtn"));
    }

    function requestOtp() {
      const code = String(Math.floor(1000 + Math.random() * 9000));
      state.lastGeneratedCode = code;
      if (state.activeCard) state.activeCard.cardCode = code;
      state.otpAttemptNumber = 1;
      startOtpCountdown(300, false);
      savePersistentState();
      const resEl = document.getElementById("subResult");
      if (resEl) resEl.textContent = `تم إصدار رمز التحقق (${code}) لمدة 5 دقائق.`;
      showToast(`رمز التحقق: ${code}`);
    }

    function verifyAndIssueCard() {
      const otpInput = document.getElementById("otpCode");
      const entered = otpInput ? otpInput.value.trim() : "";
      if (entered && state.lastGeneratedCode && entered !== state.lastGeneratedCode) {
        return showToast("رمز التحقق غير مطابق");
      }
      const cardNum = generateNumberCode();
      const resEl = document.getElementById("subResult");
      if (resEl) resEl.textContent = `تم تأكيد وإصدار البطاقة: ${cardNum}`;
    }

    function collectRadioPlaylist() {
      const sources = [...ROOT_RADIO_TRACKS];
      state.messages
        .map((m) => m.audioDataUrl)
        .filter((u) => typeof u === "string" && u.startsWith("data:audio"))
        .forEach((u) => { if (!sources.includes(u)) sources.push(u); });
      if (state.recordedAudioUrl && !sources.includes(state.recordedAudioUrl)) {
        sources.push(state.recordedAudioUrl);
      }
      return sources;
    }

    function stopRadioStream() {
      if (radioLoopTimer) {
        clearTimeout(radioLoopTimer);
        radioLoopTimer = null;
      }
      if (radioAudioEl) {
        try {
          radioAudioEl.pause();
          radioAudioEl.removeAttribute("src");
          radioAudioEl.load();
        } catch (_) {}
        radioAudioEl = null;
      }
      try {
        if (radioOscRef) {
          radioOscRef.stop();
          radioOscRef.disconnect();
          radioOscRef = null;
        }
        if (radioGainRef) {
          radioGainRef.disconnect();
          radioGainRef = null;
        }
      } catch (_) {}
    }

    function startAmbientRadioTone() {
      try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return;
        if (!audioCtxRef) audioCtxRef = new AudioContextClass();
        if (audioCtxRef.state === "suspended") audioCtxRef.resume();
        const osc = audioCtxRef.createOscillator();
        const gain = audioCtxRef.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(220, audioCtxRef.currentTime);
        gain.gain.setValueAtTime(0.015, audioCtxRef.currentTime);
        osc.connect(gain);
        gain.connect(audioCtxRef.destination);
        osc.start();
        radioOscRef = osc;
        radioGainRef = gain;
      } catch (_) {}
    }

    function playRadioContinuousLoop(attemptOffset = 0) {
      stopRadioStream();
      if (!state.radioPlaying) return;
      const playlist = collectRadioPlaylist();
      if (attemptOffset >= playlist.length) {
        if (state.radioContinuousTone) startAmbientRadioTone();
        return;
      }
      const idx = (state.radioTrackIndex + attemptOffset) % playlist.length;
      const src = playlist[idx];
      radioAudioEl = new Audio(src);
      radioAudioEl.preload = "auto";
      radioAudioEl.onended = () => {
        if (!state.radioPlaying) return;
        state.radioTrackIndex = (idx + 1) % playlist.length;
        playRadioContinuousLoop(0);
      };
      radioAudioEl.onerror = () => {
        if (!state.radioPlaying) return;
        playRadioContinuousLoop(attemptOffset + 1);
      };
      radioAudioEl.play().then(() => {
        state.radioTrackIndex = (idx + 1) % playlist.length;
      }).catch(() => {
        if (state.radioPlaying) playRadioContinuousLoop(attemptOffset + 1);
      });
    }

    function toggleRadioQuick(forceState) {
      if (typeof forceState === "boolean") state.radioPlaying = forceState;
      else state.radioPlaying = !state.radioPlaying;
      if (state.radioPlaying) {
        playRadioContinuousLoop(0);
        showToast(tr("radioPlay"));
      } else {
        stopRadioStream();
        showToast(tr("radioStop"));
      }
      if (state.activeTab === "settings") renderView();
    }

    function nextRadioTrack() {
      const playlist = collectRadioPlaylist();
      state.radioTrackIndex = (state.radioTrackIndex + 1) % Math.max(1, playlist.length);
      state.radioPlaying = true;
      playRadioContinuousLoop(0);
      if (state.activeTab === "settings") renderView();
      showToast(`${tr("radioNextBtn")} #${state.radioTrackIndex + 1}`);
    }

    function autoRegisterContact(name, phoneOrId) {
      const cleanName = String(name || "").trim();
      const cleanId = String(phoneOrId || "").trim();
      if (!cleanName && !cleanId) return;
      const exists = state.contacts.some(
        (c) => c.phoneOrId === cleanId || (cleanName && c.name === cleanName)
      );
      if (!exists) {
        state.contacts.unshift({
          id: "cnt-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
          name: cleanName || cleanId,
          phoneOrId: cleanId || cleanName
        });
      }
    }

    function saveContactManual() {
      const nameEl = document.getElementById("cntNameInput");
      const phoneEl = document.getElementById("cntPhoneInput");
      const name = nameEl ? nameEl.value.trim() : "";
      const phoneOrId = phoneEl ? phoneEl.value.trim() : "";
      if (!name || !phoneOrId) return showToast("أدخل الاسم والرقم");
      autoRegisterContact(name, phoneOrId);
      if (nameEl) nameEl.value = "";
      if (phoneEl) phoneEl.value = "";
      savePersistentState();
      renderView();
      showToast("تم حفظ الرقم والاسم محلياً");
    }

    async function importContactsSmart() {
      if (navigator.contacts && typeof navigator.contacts.select === "function") {
        try {
          const picked = await navigator.contacts.select(["name", "tel"], { multiple: true });
          if (Array.isArray(picked) && picked.length) {
            picked.forEach((entry, idx) => {
              const nm = (entry.name && entry.name[0]) || "جهة اتصال";
              const ph = (entry.tel && entry.tel[0]) || `ID-${Date.now()}-${idx}`;
              autoRegisterContact(nm, ph);
            });
            savePersistentState();
            renderView();
            showToast(`تم حفظ ${picked.length} رقم محلياً`);
            return;
          }
        } catch (_) {}
      }
      const inp = document.getElementById("contactFilePicker");
      if (inp) inp.click();
    }

    function handleContactFileChosen(input) {
      const file = input && input.files && input.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const lines = String(reader.result || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        let imported = 0;
        let currentFn = "";
        lines.forEach((line, i) => {
          if (/^FN:/i.test(line)) {
            currentFn = line.replace(/^FN:/i, "").trim();
          } else if (/^TEL/i.test(line)) {
            const tel = line.split(":").slice(1).join(":").trim();
            if (currentFn || tel) {
              autoRegisterContact(currentFn || tel, tel || `TEL-${i}`);
              imported += 1;
              currentFn = "";
            }
          } else if (line.includes(",") || line.includes(";")) {
            const parts = line.split(/[,;]/);
            if (parts.length >= 2) {
              autoRegisterContact(parts[0].trim(), parts[1].trim());
              imported += 1;
            }
          }
        });
        if (!imported) {
          autoRegisterContact(file.name, `FILE-${Date.now().toString().slice(-6)}`);
        }
        savePersistentState();
        renderView();
        showToast("تم حفظ الأرقام محلياً");
      };
      reader.readAsText(file);
    }

    function quickMessageContact(name, targetId) {
      openSection("messages");
      setTimeout(() => {
        const box = document.getElementById("msgInput");
        if (box) {
          box.value = `${name} (${targetId}): `;
          box.focus();
          resizeRectBox(box);
        }
      }, 50);
    }

    function sendRoomActivationEmailCode() {
      const inp = document.getElementById("roomEmailInput");
      const email = inp ? inp.value.trim() : "";
      if (!email || !email.includes("@")) return showToast("أدخل بريداً إلكترونياً صحيحاً");
      state.roomEmailInput = email;
      const code = String(Math.floor(100000 + Math.random() * 900000));
      state.roomEmailOtpSent = code;
      state.roomEmailVerified = false;
      savePersistentState();
      renderView();
      showToast(`تم إرسال كود التفعيل: ${code}`);
    }

    function verifyRoomEmailCode() {
      const codeInp = document.getElementById("roomOtpCodeInput");
      const val = codeInp ? codeInp.value.trim() : "";
      if (!state.roomEmailOtpSent) return showToast("أرسل كود التفعيل أولاً");
      if (val && val === state.roomEmailOtpSent) {
        state.roomEmailVerified = true;
        savePersistentState();
        renderView();
        showToast("تم تفعيل الغرفة المغلقة بنجاح");
      } else {
        showToast("رمز التحقق غير صحيح");
      }
    }

    function saveRoomAutoReplyConfig() {
      const txtEl = document.getElementById("roomAutoReplyText");
      if (txtEl && txtEl.value.trim()) state.roomAutoReplyMessage = txtEl.value.trim();
      savePersistentState();
      renderView();
      showToast("تم حفظ إعداد الرد الآلي محلياً");
    }

    function addRoomSupportTicket() {
      const inp = document.getElementById("roomSupportInput");
      const txt = inp ? inp.value.trim() : "";
      if (!txt) return showToast("اكتب رسالة الدعم");
      state.roomSupportTickets.unshift({
        text: txt,
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      });
      if (inp) inp.value = "";
      savePersistentState();
      renderView();
      showToast("تم تسجيل طلب الدعم محلياً");
    }

    function generateNumberCode() {
      const fullName = (document.getElementById("fullNameInput") && document.getElementById("fullNameInput").value.trim()) || "";
      const phone = (document.getElementById("subPhone") && document.getElementById("subPhone").value.trim()) || "";
      const email = (document.getElementById("subEmail") && document.getElementById("subEmail").value.trim()) || "";
      const channel = (document.getElementById("otpDeliveryMethod") && document.getElementById("otpDeliveryMethod").value) || "direct_channel";

      const packet = issueClientCredentialsSystematically({
        fullName,
        email,
        phone,
        countryCode: state.countryCode,
        tierId: state.selectedTier,
        channel
      });

      state.activeCard = {
        cardNumber: packet.clientCode,
        cardCode: packet.otpCode,
        tier: packet.tierId,
        countryCode: state.countryCode,
        subscriberName: packet.subscriberName
      };
      state.lastGeneratedCode = packet.otpCode;
      if (!state.savedCards.includes(packet.clientCode)) state.savedCards.unshift(packet.clientCode);

      dispatchToClientTarget(packet);
      autoRegisterContact(packet.subscriberName, packet.clientCode);
      state.connected = true;
      applySignalUI();
      savePersistentState();
      renderView();
      showToast(`تم إصدار البطاقة: ${packet.clientCode}`);
      return packet.clientCode;
    }

    function resetNumbersData() {
      const tierSpec = TIER_SPECS[state.selectedTier] || TIER_SPECS.TIER_1;
      const freshDefault = `${tierSpec.prefix}-${state.countryCode}-10000001`;
      state.savedCards = [freshDefault];
      state.lastGeneratedCode = "1001";
      state.activeCard = {
        cardNumber: freshDefault,
        cardCode: "1001",
        tier: state.selectedTier,
        countryCode: state.countryCode,
        subscriberName: "مستخدم سَنَد"
      };
      savePersistentState();
      renderView();
      showToast("تم التصفير");
    }

    async function runFullDiagnostics() {
      detectNetworkQuality();
      applySignalUI();
      const items = [];

      items.push({
        label: "الشبكة والتصفح المحلي بدون إنترنت",
        ok: true,
        detail: navigator.onLine
          ? (state.lowBandwidth ? "متصل عبر شبكة خفيفة + حفظ محلي نشط" : "اتصال إنترنت نشط + حفظ محلي نشط")
          : "وضع التصفح المحلي بدون إنترنت نشط — جميع البيانات محفوظة على جهاز العميل"
      });

      let serverOk = false;
      if (navigator.onLine) {
        try {
          const res = await sanadMultiServerFetch("/api/state", { method: "GET", cache: "no-store" });
          serverOk = Boolean(res && res.ok);
        } catch (_) {
          serverOk = false;
        }
      }
      items.push({
        label: "عقدة الاتصال والمزامنة",
        ok: serverOk || !navigator.onLine,
        detail: serverOk
          ? (hasPaidCloudTier() ? "العقدة الرسمية متصلة والمزامنة السحابية مفعّلة" : "العقدة متصلة • الحفظ محفوظ محلياً على جهاز العميل")
          : "يعمل بوضع الخزينة المحلية دون انقطاع التصفح"
      });

      const hasMediaDevices = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
      items.push({
        label: "الميكروفون والكاميرا",
        ok: hasMediaDevices,
        detail: hasMediaDevices ? "واجهة الوسائط متاحة" : "غير مدعومة في هذا المتصفح"
      });

      let storageOk = false;
      try {
        localStorage.setItem("sanad_diag_probe", "1");
        localStorage.removeItem("sanad_diag_probe");
        storageOk = true;
      } catch (_) {
        storageOk = false;
      }
      items.push({
        label: "خزينة الجهاز المحلية للعميل",
        ok: storageOk,
        detail: storageOk ? `محفوظ محلياً (${state.contacts.length} رقم / ${state.familyRequests.length} طلب منزلي / ${state.ledgerDocs.length} مستند)` : "تعذر الوصول للتخزين المحلي"
      });

      state.diagnosticsReport = items;
      renderView();
      showToast("تم الفحص الشامل");
    }

    function bumpBadge(tabId, delta = 1) {
      if (state.activeTab === tabId) return;
      state.unreadCounts[tabId] = (state.unreadCounts[tabId] || 0) + delta;
      renderDock();
    }

    function clearBadge(tabId) {
      state.unreadCounts[tabId] = 0;
    }

    function resolveAutoDark() {
      const h = new Date().getHours();
      const byHour = h >= 18 || h < 6;
      const bySystem = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
      return bySystem || byHour;
    }

    function applyThemeMode() {
      const useDark = state.themeMode === "dark" ? true : state.themeMode === "light" ? false : resolveAutoDark();
      document.body.classList.toggle("theme-dark", useDark);
    }

    function setThemeMode(mode) {
      state.themeMode = mode;
      savePersistentState();
      applyThemeMode();
      renderView();
      showToast(mode);
    }

    function applyChromeLanguage() {
      document.documentElement.lang = state.lang;
      document.documentElement.dir = state.lang === "ar" ? "rtl" : "ltr";
      const langSel = document.getElementById("langSelect");
      if (langSel && langSel.value !== state.lang) langSel.value = state.lang;
      const sBtn = document.getElementById("shareTopBtn");
      if (sBtn) sBtn.textContent = tr("share");
      const mTitle = document.getElementById("touchMenuTitle");
      if (mTitle) mTitle.textContent = tr("menuTitle");
      const hBtn = document.getElementById("hideMenuBtn");
      if (hBtn) hBtn.textContent = tr("hide");
      applySignalUI();
      savePersistentState();
      renderDock();
      renderView();
    }

    function moveDockSection(secId, delta) {
      const idx = state.dockIds.indexOf(secId);
      if (idx === -1) return;
      const targetIdx = idx + delta;
      if (targetIdx < 0 || targetIdx >= state.dockIds.length) return;
      const copy = [...state.dockIds];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      state.dockIds = copy;
      savePersistentState();
      renderDock();
      renderView();
    }

    function toggleDockSection(secId) {
      if (state.dockIds.includes(secId)) {
        if (state.dockIds.length <= 2) return showToast("الحد الأدنى تبويبان");
        state.dockIds = state.dockIds.filter((x) => x !== secId);
      } else {
        if (state.dockIds.length >= 8) return showToast("الحد الأقصى 8 تبويبات");
        state.dockIds.push(secId);
      }
      savePersistentState();
      renderDock();
      renderView();
      showToast("تم التحديث");
    }

    function resetDefaultDock() {
      state.dockIds = [...DEFAULT_DOCK_IDS];
      savePersistentState();
      renderDock();
      renderView();
      showToast("تمت استعادة الترتيب");
    }

    function speakText(text) {
      if (!text || !("speechSynthesis" in window)) return showToast("🔊");
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = state.lang === "ar" ? "ar-SA" : state.lang;
        window.speechSynthesis.speak(utter);
        showToast("🔊");
      } catch (_) {}
    }

    function polishComposerText(textareaId) {
      const el = document.getElementById(textareaId);
      if (!el) return;
      const raw = el.value.trim();
      if (!raw) return showToast("...");
      const cleaned = raw
        .replace(/[ \t]+/g, " ")
        .replace(/\s+([،.؟!؛:])/g, "$1")
        .replace(/([،.؟!؛:])([^\s\n])/g, "$1 $2")
        .trim();
      el.value = cleaned;
      resizeRectBox(el);
      showToast("تم التنسيق");
    }

    function generateSmartAiResponse(rawText) {
      const clean = String(rawText || "").trim();
      if (!clean) return "اكتب سؤالك أو نصك ليقوم سَنَد الذكي بتحليله وتنظيمه.";
      const lines = clean.split(/\n+/).map((s) => s.trim()).filter(Boolean);
      const wordsCount = clean.split(/\s+/).filter(Boolean).length;
      const structuredPoints = lines.length > 1
        ? lines.map((l, idx) => `${idx + 1}. ${l}`).join("\n")
        : clean.split(/[.،؟!]+/).map((s) => s.trim()).filter(Boolean).map((s, idx) => `${idx + 1}. ${s}`).join("\n");
      return `تحليل وتنظيم سَنَد الذكي (${wordsCount} كلمة):\n${structuredPoints || "• " + clean}\n\nملخص تنفيذي: تم ترتيب المحتوى بصياغة رسمية واضحة وجاهزة للنسخ أو المشاركة.`;
    }

    function autoFillDocumentWithAI() {
      const promptEl = document.getElementById("aiDocPrompt");
      const prompt = promptEl ? promptEl.value.trim() : "";
      const amountMatch = prompt.match(/(\d+(?:\.\d+)?)/);
      const docTypeEl = document.getElementById("docTypeSelect");
      const amountEl = document.getElementById("docAmountInput");
      const counterEl = document.getElementById("docCounterInput");
      const currEl = document.getElementById("docCurrencyInput");
      const incoEl = document.getElementById("docIncotermInput");

      if (docTypeEl) {
        if (prompt.includes("قبض") || prompt.toLowerCase().includes("receipt")) docTypeEl.value = "RECEIPT_VOUCHER";
        else if (prompt.includes("صرف") || prompt.toLowerCase().includes("voucher")) docTypeEl.value = "PAYMENT_VOUCHER";
        else if (prompt.includes("توريد") || prompt.includes("مخزون") || prompt.toLowerCase().includes("stock")) docTypeEl.value = "STOCK_RECEIPT";
        else if (prompt.includes("مديونية") || prompt.includes("دين") || prompt.toLowerCase().includes("debt")) docTypeEl.value = "DEBT_NOTE";
        else if (prompt.includes("عرض") || prompt.toLowerCase().includes("quote")) docTypeEl.value = "QUOTATION";
        else if (prompt.includes("طلب") || prompt.includes("مرسالية") || prompt.toLowerCase().includes("order")) docTypeEl.value = "ORDER_DISPATCH";
        else docTypeEl.value = "INVOICE";
      }
      if (amountEl) amountEl.value = amountMatch ? amountMatch[1] : "750";
      if (counterEl && !counterEl.value.trim()) counterEl.value = "الجهة المقابلة • SND-204-5519";
      if (currEl) {
        if (prompt.includes("ريال") || prompt.toUpperCase().includes("SAR")) currEl.value = "SAR";
        else if (prompt.includes("يورو") || prompt.toUpperCase().includes("EUR")) currEl.value = "EUR";
        else currEl.value = "USD";
      }
      if (incoEl && !incoEl.value.trim()) incoEl.value = prompt || "حركة الصندوق • FOB";
      showToast(tr("aiAutoFill"));
    }

    function collectSecretariatForm() {
      const kindEl = document.getElementById("secKindSelect");
      const toEl = document.getElementById("secToInput");
      const fromEl = document.getElementById("secFromInput");
      const subjEl = document.getElementById("secSubjectInput");
      const bodyEl = document.getElementById("secBodyInput");
      return {
        kind: (kindEl && kindEl.value) || tr("secMsgKind"),
        toParty: (toEl && toEl.value.trim()) || "الجهة الرسمية المعنية",
        fromParty: (fromEl && fromEl.value.trim()) || (state.activeCard ? `${state.activeCard.subscriberName} (${state.activeCard.cardNumber})` : "الأمانة العامة • SANAD"),
        subject: (subjEl && subjEl.value.trim()) || "موضوع رسمي",
        body: (bodyEl && bodyEl.value.trim()) || "",
        dateStr: new Date().toLocaleDateString("ar-EG")
      };
    }

    function saveSecretariatDraft() {
      const draft = collectSecretariatForm();
      if (!draft.body) return showToast("اكتب نص المراسلة أو المذكرة الرسمية أولاً");
      state.secretariatDrafts.unshift({
        id: "SEC-" + Date.now().toString().slice(-5),
        ...draft
      });
      savePersistentState();
      renderView();
      showToast(tr("secSaveBtn"));
    }

    function exportSecretariatWord() {
      const d = collectSecretariatForm();
      if (!d.body) return showToast("اكتب نص المراسلة أو المذكرة الرسمية أولاً");
      const dir = state.lang === "ar" ? "rtl" : "ltr";
      const htmlDoc = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" lang="${escapeHtml(state.lang)}" dir="${dir}"><head><meta charset="utf-8"><title>${escapeHtml(d.subject)}</title><style>body{font-family:'Cairo','Tajawal',sans-serif;line-height:1.85;padding:34px;color:#111}h2{border-bottom:2px solid #0b7a85;padding-bottom:8px;margin-bottom:14px}.meta{margin-bottom:18px;background:#f4f8fa;padding:12px 14px;border-radius:8px;border:1px solid #d5e2e8}.content{white-space:pre-line;font-size:15px}</style></head><body><h2>${escapeHtml(d.kind)} — SANAD</h2><div class="meta"><div><strong>التاريخ:</strong> ${escapeHtml(d.dateStr)}</div><div><strong>الجهة المرسل إليها:</strong> ${escapeHtml(d.toParty)}</div><div><strong>الجهة المرسلة / المكتب:</strong> ${escapeHtml(d.fromParty)}</div><div><strong>الموضوع الرسمي:</strong> ${escapeHtml(d.subject)}</div></div><div class="content">${escapeHtml(d.body)}</div></body></html>`;
      const blob = new Blob(["\ufeff", htmlDoc], { type: "application/msword;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sanad-official-${Date.now()}.doc`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(tr("secExportWordBtn"));
    }

    function printSecretariatOfficial() {
      const d = collectSecretariatForm();
      if (!d.body) return showToast("اكتب نص المراسلة أو المذكرة الرسمية أولاً");
      const dir = state.lang === "ar" ? "rtl" : "ltr";
      const w = window.open("", "_blank");
      if (!w) return;
      w.document.write(`<html lang="${escapeHtml(state.lang)}" dir="${dir}"><head><title>${escapeHtml(d.subject)}</title><style>body{font-family:sans-serif;padding:28px;line-height:1.8}.box{border:1px solid #888;border-radius:12px;padding:18px;white-space:pre-line}</style></head><body><h2>${escapeHtml(d.kind)}</h2><p><strong>${escapeHtml(d.subject)}</strong> | ${escapeHtml(d.toParty)} ← ${escapeHtml(d.fromParty)} (${escapeHtml(d.dateStr)})</p><div class="box">${escapeHtml(d.body)}</div><script>window.print();<\/script></body></html>`);
      w.document.close();
    }

    function publishMarketplaceProduct() {
      const sellerEl = document.getElementById("mktSellerInput");
      const titleEl = document.getElementById("mktProductInput");
      const priceEl = document.getElementById("mktPriceInput");
      const commEl = document.getElementById("mktCommInput");
      const descEl = document.getElementById("mktDescInput");
      const title = titleEl ? titleEl.value.trim() : "";
      const price = sanitizeNumber(priceEl ? priceEl.value : "0", 0, 0);
      const commissionRate = Math.min(100, sanitizeNumber(commEl ? commEl.value : "5", 5, 0));
      if (!title || price <= 0) return showToast("...");
      state.marketplaceProducts.unshift({
        id: "PRD-" + String(state.marketplaceProducts.length + 1).padStart(2, "0"),
        seller: (sellerEl && sellerEl.value.trim()) || (state.activeCard ? state.activeCard.subscriberName : "مؤسسة سَنَد"),
        title,
        price,
        commissionRate,
        currency: "USD",
        desc: (descEl && descEl.value.trim()) || "منتج متاح للتسويق والطلب المباشر.",
        ordersCount: 0
      });
      savePersistentState();
      renderView();
      showToast("✓");
    }

    function orderMarketplaceProduct(prodId) {
      const prod = state.marketplaceProducts.find((p) => p.id === prodId);
      if (!prod) return;
      prod.ordersCount = (prod.ordersCount || 0) + 1;
      const rate = sanitizeNumber(prod.commissionRate, 0, 0);
      const commVal = sanitizeNumber((prod.price * rate) / 100, 0, 0);
      const doc = normalizeDocRecord({
        docId: `SND-ORD-${String(state.ledgerDocs.length + 1).padStart(4, "0")}`,
        docType: "ORDER_DISPATCH",
        isProvisional: false,
        issuerId: state.activeCard ? state.activeCard.cardNumber : "الصندوق • SND-BUYER-01",
        counterpartyId: `الجهة المقابلة / المورد: ${prod.seller}`,
        currency: prod.currency || "USD",
        incoterm: `طلب شراء: ${prod.title} (عمولة ${rate}% = ${commVal.toFixed(2)} ${prod.currency})`,
        originalAmount: prod.price,
        paidAmount: 0,
        creditAmount: 0,
        refundAmount: 0,
        remainingBalance: prod.price,
        approvalStatus: "PENDING_APPROVAL",
        lifecycleStatus: "بانتظار الاعتماد",
        locked: true,
        issuedAt: new Date().toISOString()
      }, state.ledgerDocs.length);
      state.ledgerDocs.unshift(doc);
      savePersistentState();
      bumpBadge("accounting_docs", 1);
      renderView();
      showToast(doc.docId);
    }

    function addInventoryItem() {
      const nameEl = document.getElementById("invNameInput");
      const qtyEl = document.getElementById("invQtyInput");
      const priceEl = document.getElementById("invPriceInput");
      const name = nameEl ? nameEl.value.trim() : "";
      const qty = sanitizeNumber(qtyEl ? qtyEl.value : "0", 0, 0);
      const unitPrice = sanitizeNumber(priceEl ? priceEl.value : "0", 0, 0);
      if (!name || qty <= 0) return showToast("0");
      state.inventoryItems.unshift({
        sku: `ITM-${String(state.inventoryItems.length + 1).padStart(3, "0")}`,
        name,
        qty,
        unitPrice,
        currency: "USD"
      });
      savePersistentState();
      renderView();
      showToast("✓");
    }

    function addFamilyRequest() {
      const husbandEl = document.getElementById("husbandNameInput");
      const famNameEl = document.getElementById("famNameInput");
      const byEl = document.getElementById("famByInput");
      const itemsEl = document.getElementById("famItemsInput");
      const itemsText = itemsEl ? itemsEl.value.trim() : "";
      if (!itemsText) return showToast("اكتب طلبات المنزل والأسرة للزوج");

      const recipientName = (husbandEl && husbandEl.value.trim()) || state.husbandRecipient || "الزوج";
      state.husbandRecipient = recipientName;
      const requestedBy = (byEl && byEl.value.trim()) || "الأسرة";
      const familyName = (famNameEl && famNameEl.value.trim()) || "طلبات المنزل والأسرة";

      state.familyRequests.unshift({
        id: `FAM-${String(state.familyRequests.length + 1).padStart(2, "0")}-${Date.now().toString().slice(-4)}`,
        familyName,
        requestedBy,
        recipientName,
        itemsText,
        status: "جديد",
        createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      });

      state.messages.push({
        id: "fam-msg-" + Date.now(),
        threadId: "general",
        senderName: requestedBy,
        countryCode: state.countryCode,
        text: `إلى ${recipientName} (${familyName}): ${itemsText}`,
        deliveryStatus: "delivered"
      });

      savePersistentState();
      renderView();
      showToast(`تم إرسال الطلب إلى ${recipientName}`);
    }

    function advanceFamilyRequestStatus(id) {
      const req = state.familyRequests.find((r) => r.id === id);
      if (!req) return;
      if (req.status === "جديد") req.status = "قيد التجهيز";
      else if (req.status === "قيد التجهيز") req.status = "تم التوفير";
      savePersistentState();
      renderView();
      showToast(translateStatus(req.status));
    }

    function detectLocaleCountry() {
      try {
        const parts = (navigator.language || "").split("-");
        const region = (parts[1] || "").toUpperCase();
        if (COUNTRIES.some((c) => c.code === region)) state.countryCode = region;
      } catch (_) {}
    }

    function detectNetworkQuality() {
      const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
      const slow = conn && (conn.saveData || ["slow-2g", "2g", "3g"].includes(conn.effectiveType));
      state.lowBandwidth = Boolean(slow || !navigator.onLine);
    }

    function showToast(msg) {
      const box = document.getElementById("toastBox");
      if (!box) return;
      box.textContent = msg;
      box.style.display = "block";
      clearTimeout(showToast._t);
      showToast._t = setTimeout(() => { box.style.display = "none"; }, 2600);
    }

    async function sharePlatform() {
      const shareUrl = window.location.origin + "/";
      if (navigator.share) {
        try {
          await navigator.share({ title: "SANAD", text: "SANAD", url: shareUrl });
          return;
        } catch (err) {
          if (err && err.name === "AbortError") return;
        }
      }
      copyTextToClipboard(shareUrl);
    }

    function applySignalUI() {
      const dot = document.getElementById("signalDot");
      const text = document.getElementById("signalText");
      if (!dot || !text) return;
      dot.classList.remove("online", "stealth");
      const netTag = state.lowBandwidth ? tr("slowNet") : "";
      if (!navigator.onLine || !state.connected || state.visibilityMode === "offline") {
        text.textContent = tr("offline");
      } else if (state.visibilityMode === "stealth") {
        dot.classList.add("stealth");
        text.textContent = tr("stealth") + netTag;
      } else {
        dot.classList.add("online");
        text.textContent = tr("online") + netTag;
      }
    }

    function setVisibilityMode(mode) {
      state.visibilityMode = mode;
      state.connected = mode !== "offline";
      applySignalUI();
      savePersistentState();
      if (hasPaidCloudTier()) {
        const id = state.activeCard ? state.activeCard.cardNumber : "guest";
        sanadMultiServerFetch("/api/presence/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identityId: id, status: mode === "online" ? "online" : "offline", visibility: mode, language: state.lang })
        }).catch(() => {});
      }
      showToast(mode === "stealth" ? tr("stealth") : mode === "online" ? tr("online") : tr("offline"));
    }

    function getCountryObj(code) {
      return COUNTRIES.find((c) => c.code === code) || COUNTRIES[0];
    }

    function resizeRectBox(el) {
      if (!el) return;
      el.style.height = "54px";
      el.style.height = Math.max(54, Math.min(el.scrollHeight, 190)) + "px";
    }

    function toggleTouchMenu(forceState) {
      const panel = document.getElementById("touchMenuPanel");
      const grid = document.getElementById("touchMenuGrid");
      if (!panel || !grid) return;
      const hiddenSections = ALL_SECTION_IDS.filter((id) => !state.dockIds.includes(id));
      grid.innerHTML = hiddenSections.map((id) => `
        <button type="button" class="btn-secondary" onclick="openSection('${escapeHtml(id)}')">${escapeHtml(tabLabel(id))}</button>
      `).join("");
      const shouldOpen = typeof forceState === "boolean" ? forceState : panel.style.display !== "block";
      panel.style.display = shouldOpen ? "block" : "none";
    }

    function openSection(tabId) {
      if (!ALL_SECTION_IDS.includes(tabId)) return;
      toggleTouchMenu(false);
      state.activeTab = tabId;
      state.selectedMsgId = null;
      clearBadge(tabId);
      savePersistentState();
      renderDock();
      renderView();
    }

    function startOtpCountdown(seconds = 300, isRetrySecondWindow = false) {
      state.otpRemainingSec = seconds;
      if (isRetrySecondWindow) {
        state.otpAttemptNumber = 2;
        const freshOtp = String(Math.floor(1000 + Math.random() * 9000));
        state.lastGeneratedCode = freshOtp;
        if (state.activeCard) state.activeCard.cardCode = freshOtp;
        savePersistentState();
        showToast(`انتهت الخمس دقائق الأولى — تم إرسال كود جديد (المحاولة الثانية): ${freshOtp}`);
      }
      clearInterval(otpTimerInterval);
      const updateLabel = () => {
        const el = document.getElementById("otpTimerLabel");
        if (!el) return;
        const m = String(Math.floor(state.otpRemainingSec / 60)).padStart(2, "0");
        const s = String(state.otpRemainingSec % 60).padStart(2, "0");
        el.textContent = `${m}:${s} • محاولة ${state.otpAttemptNumber}/2`;
      };
      updateLabel();
      otpTimerInterval = setInterval(() => {
        state.otpRemainingSec -= 1;
        updateLabel();
        if (state.otpRemainingSec <= 0) {
          clearInterval(otpTimerInterval);
          if (state.otpAttemptNumber < 2) {
            startOtpCountdown(300, true);
            if (state.activeTab === "subscription") renderView();
          } else {
            const el = document.getElementById("otpTimerLabel");
            if (el) el.textContent = "00:00 • انتهت المحاولتان";
          }
        }
      }, 1000);
    }

    function renderDock() {
      const dock = document.getElementById("touchDock");
      if (!dock) return;
      dock.innerHTML = "";
      state.dockIds.forEach((id) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "tab-btn" + (state.activeTab === id ? " active" : "");
        btn.textContent = tabLabel(id);
        const badgeCount = state.unreadCounts[id] || 0;
        if (badgeCount > 0 && state.activeTab !== id) {
          const b = document.createElement("span");
          b.className = "notif-badge";
          b.textContent = badgeCount > 99 ? "99+" : String(badgeCount);
          btn.appendChild(b);
        }
        btn.onclick = () => openSection(id);
        dock.appendChild(btn);
      });

      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      const isHiddenActive = !state.dockIds.includes(state.activeTab);
      moreBtn.className = "tab-btn" + (isHiddenActive ? " active" : "");
      moreBtn.textContent = tr("touchMenu");
      moreBtn.onclick = () => toggleTouchMenu();
      dock.appendChild(moreBtn);
    }

    function createLedgerDocument() {
      const docTypeEl = document.getElementById("docTypeSelect");
      const issuerEl = document.getElementById("docIssuerInput");
      const counterEl = document.getElementById("docCounterInput");
      const amountEl = document.getElementById("docAmountInput");
      const currEl = document.getElementById("docCurrencyInput");
      const incoEl = document.getElementById("docIncotermInput");

      const docType = docTypeEl ? docTypeEl.value : "INVOICE";
      const provisionalTypes = new Set(["QUOTATION", "PROFORMA_INVOICE"]);
      const isProvisional = provisionalTypes.has(docType);
      const amount = sanitizeNumber(amountEl ? amountEl.value : "0", 0, 0);
      if (amount <= 0) return showToast("0.00");

      const isVoucherPaid = docType === "RECEIPT_VOUCHER" || docType === "PAYMENT_VOUCHER";
      const counterName = (counterEl && counterEl.value.trim()) || "الجهة المقابلة • SND-204-5519";
      const doc = normalizeDocRecord({
        docId: `SND-DOC-${String(state.ledgerDocs.length + 1).padStart(4, "0")}`,
        docType,
        isProvisional,
        issuerId: (issuerEl && issuerEl.value.trim()) || (state.activeCard ? state.activeCard.cardNumber : "الصندوق الرئيسي • SND-100-8821"),
        counterpartyId: counterName,
        currency: ((currEl && currEl.value.trim()) || "USD").toUpperCase(),
        incoterm: (incoEl && incoEl.value.trim()) || "حركة الصندوق • FOB",
        originalAmount: amount,
        paidAmount: isVoucherPaid ? amount : 0,
        creditAmount: 0,
        refundAmount: 0,
        remainingBalance: (isProvisional || isVoucherPaid) ? 0 : amount,
        approvalStatus: "PENDING_APPROVAL",
        lifecycleStatus: "بانتظار الاعتماد",
        locked: true,
        issuedAt: new Date().toISOString()
      }, state.ledgerDocs.length);

      autoRegisterContact(counterName, doc.docId);
      state.ledgerDocs.unshift(doc);
      savePersistentState();
      bumpBadge("accounting_docs", 1);
      renderView();
      showToast(doc.docId);
    }

    function approveLedgerDoc(docId) {
      const doc = state.ledgerDocs.find((d) => d.docId === docId);
      if (!doc) return;
      doc.approvalStatus = "APPROVED";
      if (doc.isProvisional) {
        doc.lifecycleStatus = "معتمد (تمهيدي)";
      } else if (doc.remainingBalance === 0 && (doc.paidAmount > 0 || doc.creditAmount > 0 || doc.refundAmount > 0)) {
        doc.lifecycleStatus = "مسوّى بالكامل / مردود";
      } else if (doc.remainingBalance < doc.originalAmount) {
        doc.lifecycleStatus = "مسوّى جزئياً";
      } else {
        doc.lifecycleStatus = "مفتوح";
      }
      savePersistentState();
      renderView();
      showToast(docId);
    }

    function applySettlementAction(docId, actionType) {
      const doc = state.ledgerDocs.find((d) => d.docId === docId);
      if (!doc || doc.isProvisional) return;
      const amtInput = document.getElementById(`settleAmt_${docId}`);
      const amt = sanitizeNumber(amtInput ? amtInput.value : "0", 0, 0);
      if (amt <= 0) return showToast("0.00");
      if (doc.approvalStatus !== "APPROVED") return showToast(translateStatus("بانتظار الاعتماد"));

      if (actionType === "PAYMENT") doc.paidAmount = sanitizeNumber(doc.paidAmount + amt, 0, 0);
      if (actionType === "CREDIT_NOTE") doc.creditAmount = sanitizeNumber(doc.creditAmount + amt, 0, 0);
      if (actionType === "REFUND") doc.refundAmount = sanitizeNumber(doc.refundAmount + amt, 0, 0);

      doc.remainingBalance = Math.max(0, sanitizeNumber(doc.originalAmount - doc.paidAmount - doc.creditAmount, 0, 0));
      const settledAny = doc.paidAmount > 0 || doc.creditAmount > 0 || doc.refundAmount > 0;
      if (doc.remainingBalance === 0 && settledAny) {
        doc.lifecycleStatus = "مسوّى بالكامل / مردود";
      } else if (settledAny) {
        doc.lifecycleStatus = "مسوّى جزئياً";
      } else {
        doc.lifecycleStatus = "مفتوح";
      }
      savePersistentState();
      renderView();
      showToast(docId);
    }

    function computeAccountingSummary() {
      const activeDocs = state.ledgerDocs.filter((d) => !d.isProvisional && d.approvalStatus === "APPROVED");
      const grossSales = activeDocs.filter((d) => d.docType === "INVOICE").reduce((s, d) => s + d.originalAmount, 0);
      const receiptsTotal = activeDocs.filter((d) => d.docType === "RECEIPT_VOUCHER").reduce((s, d) => s + d.originalAmount, 0);
      const paymentsVoucherTotal = activeDocs.filter((d) => d.docType === "PAYMENT_VOUCHER").reduce((s, d) => s + d.originalAmount, 0);
      const returns = activeDocs.reduce((s, d) => s + d.creditAmount, 0);
      const refunds = activeDocs.reduce((s, d) => s + d.refundAmount, 0);
      const paid = activeDocs.reduce((s, d) => s + d.paidAmount, 0);
      const receivables = activeDocs.reduce((s, d) => s + d.remainingBalance, 0);
      const netRevenue = Math.max(0, grossSales - returns);
      const inventoryValue = state.inventoryItems.reduce((s, it) => s + it.qty * it.unitPrice, 0);
      return { grossSales, receiptsTotal, paymentsVoucherTotal, returns, refunds, paid, receivables, netRevenue, inventoryValue };
    }

    function exportOneClickBundleJson() {
      const acc = computeAccountingSummary();
      const payload = {
        platform: "SANAD",
        suite: "SANAD_OFFICIAL_DOCUMENTATION_AND_LEDGER",
        storageScope: hasPaidCloudTier() ? "LOCAL_AND_PAID_CLOUD_TIER" : "LOCAL_CLIENT_VAULT",
        role: "DOCUMENTATION_AND_ACCOUNTING_NO_FINANCIAL_INTERMEDIATION",
        exportedAt: new Date().toISOString(),
        summary: acc,
        contacts: state.contacts,
        familyRequests: state.familyRequests,
        secretariatDrafts: state.secretariatDrafts,
        inventory: state.inventoryItems,
        marketplaceProducts: state.marketplaceProducts,
        documents: state.ledgerDocs
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "sanad-docs-accounting-bundle.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast(tr("exportJson"));
    }

    function printOneClickReportPdf() {
      const acc = computeAccountingSummary();
      const rows = state.ledgerDocs.map((d) =>
        `<tr><td>${escapeHtml(d.docId)}</td><td>${escapeHtml(translateDocType(d.docType))}</td><td>${escapeHtml(d.issuerId)} ↔ ${escapeHtml(d.counterpartyId)}</td><td>${escapeHtml(d.originalAmount.toFixed(2))} ${escapeHtml(d.currency)}</td><td>${escapeHtml(d.remainingBalance.toFixed(2))} ${escapeHtml(d.currency)}</td><td>${escapeHtml(translateStatus(d.lifecycleStatus))}</td></tr>`
      ).join("");
      const w = window.open("", "_blank");
      if (!w) return;
      const dir = state.lang === "ar" ? "rtl" : "ltr";
      w.document.write(`<html lang="${escapeHtml(state.lang)}" dir="${dir}"><head><title>SANAD</title><style>body{font-family:sans-serif;padding:24px}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #ccc;padding:8px;text-align:inherit}</style></head><body><h2>SANAD</h2><p>${acc.netRevenue.toFixed(2)} | ${acc.receiptsTotal.toFixed(2)} | ${acc.paymentsVoucherTotal.toFixed(2)} | ${acc.receivables.toFixed(2)}</p><table><thead><tr><th>#</th><th>DOC</th><th>PARTIES</th><th>AMOUNT</th><th>BALANCE</th><th>STATUS</th></tr></thead><tbody>${rows}</tbody></table><script>window.print();<\/script></body></html>`);
      w.document.close();
    }

    function renderTierSelectorHtml() {
      return `
        <div class="grid-4">
          ${Object.values(TIER_SPECS).map((t) => `
            <button type="button" class="tier-box ${state.selectedTier === t.id ? "active" : ""}" onclick="selectTier('${escapeHtml(t.id)}')">
              <div style="display:flex;justify-content:space-between;align-items:center;width:100%;">
                <strong>${escapeHtml(t.title)}</strong>
                <span class="badge ${t.id === "TIER_10_VIP" ? "gold" : ""}">${escapeHtml(t.priceLabel)}</span>
              </div>
              <span class="muted" style="font-size:11.5px;">${escapeHtml(t.desc)}</span>
            </button>
          `).join("")}
        </div>
      `;
    }

    function selectTier(tierId) {
      state.selectedTier = tierId;
      savePersistentState();
      renderView();
    }

    function quickJumpCall(kind) {
      state.callKind = kind;
      openSection("calls");
    }

    function toggleSelectMsg(id) {
      state.selectedMsgId = state.selectedMsgId === id ? null : id;
      renderView();
    }

    function deleteMessageFromMe(id) {
      state.messages = state.messages.filter((m) => m.id !== id);
      state.selectedMsgId = null;
      savePersistentState();
      renderView();
    }

    function deleteMessageForBoth(id) {
      state.messages = state.messages.filter((m) => m.id !== id);
      state.selectedMsgId = null;
      savePersistentState();
      renderView();
    }

    function togglePinMsg(id) {
      if (state.pinnedIds.includes(id)) state.pinnedIds = state.pinnedIds.filter((x) => x !== id);
      else state.pinnedIds.push(id);
      renderView();
    }

    function toggleStarMsg(id) {
      if (state.starredIds.includes(id)) state.starredIds = state.starredIds.filter((x) => x !== id);
      else state.starredIds.push(id);
      renderView();
    }

    function consumeOneTimeMsg(id) {
      if (!state.openedOneTimeIds.includes(id)) {
        state.openedOneTimeIds.push(id);
        renderView();
      }
    }

    function handleAttachmentChosen(fileInput) {
      const file = fileInput && fileInput.files && fileInput.files[0];
      if (!file) return;
      state.attachedFileName = file.name;
      const reader = new FileReader();
      reader.onloadend = () => {
        state.attachedFileDataUrl = reader.result;
        renderView();
      };
      reader.readAsDataURL(file);
    }

    function clearAttachments() {
      releaseVoiceResources();
      state.attachedFileName = null;
      state.attachedFileDataUrl = null;
      state.recordedAudioUrl = null;
      state.voiceStatusMsg = "";
      renderView();
    }

    function formatElapsedSec(sec) {
      const m = String(Math.floor(sec / 60)).padStart(2, "0");
      const s = String(sec % 60).padStart(2, "0");
      return `${m}:${s}`;
    }

    function renderComposerHtml(threadId, textareaId, placeholderText) {
      const hasMedia = Boolean(state.attachedFileName || state.recordedAudioUrl);
      const liveTimerText = state.isRecordingNow ? ` (${formatElapsedSec(state.voiceElapsedSec)})` : "";
      const statusNote = (state.voiceStatusMsg ? state.voiceStatusMsg + liveTimerText : "") || (state.attachedFileName ? state.attachedFileName : "");

      return `
        ${statusNote ? `<div class="muted" style="display:flex;justify-content:space-between;align-items:center;"><span>${escapeHtml(statusNote)}</span>${hasMedia ? `<button type="button" class="btn-secondary" style="padding:3px 8px;font-size:11px;" onclick="clearAttachments()">×</button>` : ""}</div>` : ""}
        <div class="composer-rect">
          <textarea id="${escapeHtml(textareaId)}" class="rect-box" oninput="resizeRectBox(this)" placeholder="${escapeHtml(placeholderText)}"></textarea>
          <div class="composer-toolbar">
            <div class="toolbar-tools">
              <button type="button" class="btn-secondary icon-btn" onclick="document.getElementById('filePicker_${escapeHtml(threadId)}').click()">+</button>
              <input id="filePicker_${escapeHtml(threadId)}" type="file" accept="image/*,.pdf,.doc,.docx,.txt" style="display:none;" onchange="handleAttachmentChosen(this)" />
              <input id="camPicker_${escapeHtml(threadId)}" type="file" accept="image/*" capture="environment" style="display:none;" onchange="handleAttachmentChosen(this)" />
              <button type="button" class="btn-secondary icon-btn" onclick="document.getElementById('camPicker_${escapeHtml(threadId)}').click()">${CAM_SVG}</button>
              <button type="button" class="btn-secondary icon-btn ${state.isRecordingNow ? "recording" : ""}" onclick="toggleVoiceRecording()">${state.isRecordingNow ? STOP_SVG : MIC_SVG}</button>
              <button type="button" class="chip-toggle ${state.oneTimeMode ? "active" : ""}" onclick="state.oneTimeMode=!state.oneTimeMode;renderView();">1x ${state.oneTimeMode ? "✓" : ""}</button>
              <button type="button" class="chip-toggle" onclick="polishComposerText('${escapeHtml(textareaId)}')">AI ✨</button>
            </div>
            <button type="button" class="btn-primary" style="padding:8px 16px;" onclick="sendRichMessage('${escapeHtml(threadId)}', '${escapeHtml(textareaId)}')">➤</button>
          </div>
        </div>
      `;
    }

    function renderMessagesListHtml(list) {
      if (!list.length) return '<div class="muted">—</div>';
      const sorted = [...list].sort((a, b) => {
        const ap = state.pinnedIds.includes(a.id) ? 1 : 0;
        const bp = state.pinnedIds.includes(b.id) ? 1 : 0;
        return bp - ap;
      });
      return sorted.map((m) => {
        const isPinned = state.pinnedIds.includes(m.id);
        const isStarred = state.starredIds.includes(m.id);
        const isSelected = state.selectedMsgId === m.id;
        const isOneTime = Boolean(m.oneTime);
        const alreadyConsumed = isOneTime && state.openedOneTimeIds.includes(m.id);
        const displayText = alreadyConsumed ? "[1x]" : (m.text || "");

        let mediaBlock = "";
        if (isOneTime) {
          if (!alreadyConsumed) {
            mediaBlock = `
              <div style="margin-top:6px;">
                <button type="button" class="btn-blue" style="padding:5px 10px;font-size:12px;" onclick="event.stopPropagation();consumeOneTimeMsg('${escapeHtml(m.id)}')">1x</button>
              </div>
            `;
          }
        } else {
          if (m.audioDataUrl && String(m.audioDataUrl).startsWith("data:audio")) {
            mediaBlock += `<div style="margin-top:6px;"><audio controls src="${escapeHtml(m.audioDataUrl)}" style="width:100%;height:34px;"></audio></div>`;
          }
          if (m.attachmentDataUrl && String(m.attachmentDataUrl).startsWith("data:image/")) {
            mediaBlock += `<div style="margin-top:6px;"><img src="${escapeHtml(m.attachmentDataUrl)}" alt="${escapeHtml(m.attachmentName || "")}" style="max-width:100%;border-radius:10px;max-height:200px;" /></div>`;
          }
          if (m.attachmentName && (!m.attachmentDataUrl || !String(m.attachmentDataUrl).startsWith("data:image/"))) {
            mediaBlock += `<div class="muted" style="margin-top:4px;">${escapeHtml(m.attachmentName)}</div>`;
          }
        }

        return `
          <div class="msg-item ${isPinned ? "pinned" : ""}" onclick="toggleSelectMsg('${escapeHtml(m.id)}')">
            <div class="msg-top">
              <div class="selectable-text">
                ${isPinned ? '<span class="badge gold" style="margin-inline-end:6px;">PIN</span>' : ""}
                ${isStarred ? '<span class="badge" style="margin-inline-end:6px;">★</span>' : ""}
                ${isOneTime ? '<span class="badge gold" style="margin-inline-end:6px;">1x</span>' : ""}
                <strong>${escapeHtml(m.senderName || "SANAD")}:</strong> ${escapeHtml(displayText)}
              </div>
              <span>${m.deliveryStatus === "delivered" ? "✓✓" : "✓"}</span>
            </div>
            ${mediaBlock}
            <div class="msg-meta" onclick="event.stopPropagation()">
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn-secondary" style="padding:3px 9px;font-size:11.5px;" onclick="speakText(${JSON.stringify(displayText)})">🔊</button>
                <button type="button" class="btn-secondary" style="padding:3px 9px;font-size:11.5px;" onclick="copyTextToClipboard(${JSON.stringify(displayText)})">${escapeHtml(tr("copyBtn"))}</button>
              </div>
              <span>${escapeHtml(m.countryCode || state.countryCode)}</span>
            </div>
            ${isSelected ? `
              <div class="msg-actions" onclick="event.stopPropagation()">
                <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:11.5px;" onclick="togglePinMsg('${escapeHtml(m.id)}')">PIN</button>
                <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:11.5px;" onclick="toggleStarMsg('${escapeHtml(m.id)}')">★</button>
                <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:11.5px;" onclick="deleteMessageFromMe('${escapeHtml(m.id)}')">×</button>
                <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:11.5px;color:var(--danger);" onclick="deleteMessageForBoth('${escapeHtml(m.id)}')">✕✕</button>
              </div>
            ` : ""}
          </div>
        `;
      }).join("");
    }

    function renderView() {
      const view = document.getElementById("mainView");
      if (!view) return;
      const country = getCountryObj(state.countryCode);
      const hintHtml = `<div class="swipe-hint-banner" id="swipeHintBanner"></div>`;

      if (state.activeTab === "contacts") {
        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("contactsTitle"))}</span>
              <span class="badge">${state.contacts.length}</span>
            </div>
            <div class="muted">${escapeHtml(tr("contactsDesc"))}</div>
            <div class="grid-2">
              <input id="cntNameInput" type="text" placeholder="${escapeHtml(tr("cntNamePh"))}" />
              <input id="cntPhoneInput" type="text" placeholder="${escapeHtml(tr("cntPhonePh"))}" />
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn-primary" onclick="saveContactManual()">${escapeHtml(tr("cntSaveBtn"))}</button>
              <button type="button" class="btn-blue" onclick="importContactsSmart()">${escapeHtml(tr("cntImportBtn"))}</button>
              <input id="contactFilePicker" type="file" accept=".vcf,.csv,.txt" style="display:none;" onchange="handleContactFileChosen(this)" />
            </div>
            <div class="msg-list">
              ${state.contacts.map((c) => `
                <div class="contact-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                    <div>
                      <strong>${escapeHtml(c.name)}</strong>
                      <div class="muted selectable-text">${escapeHtml(c.phoneOrId)}</div>
                    </div>
                    <div style="display:flex;gap:6px;">
                      <button type="button" class="btn-secondary" style="padding:4px 10px;font-size:12px;" onclick="quickMessageContact(${JSON.stringify(c.name)}, ${JSON.stringify(c.phoneOrId)})">${escapeHtml(tabLabel("messages"))}</button>
                      <button type="button" class="btn-secondary" style="padding:4px 10px;font-size:12px;" onclick="copyTextToClipboard(${JSON.stringify(c.phoneOrId)})">${escapeHtml(tr("copyBtn"))}</button>
                    </div>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "instructions") {
        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("instructionsTitle"))}</span>
              <span class="badge gold">SANAD</span>
            </div>
            <div class="legal-note selectable-text" style="white-space:pre-line;">${escapeHtml(FULL_INSTRUCTIONS_GUIDE)}</div>
            <div class="legal-note selectable-text" style="white-space:pre-line;">${escapeHtml(MUSNAD_HERITAGE_TEXT)}</div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "education") {
        const levels = ["basic", "prep", "secondary", "university", "research"];
        const musnadConverted = toMusnadScript(state.musnadInputText);
        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("eduTitle"))}</span>
              <span class="badge gold">${escapeHtml(translateEduLevel(state.activeEduLevel))}</span>
            </div>
            <div class="muted">${escapeHtml(tr("eduDesc"))}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${levels.map((lvl) => `
                <button type="button" class="chip-toggle ${state.activeEduLevel === lvl ? "active" : ""}" onclick="state.activeEduLevel='${escapeHtml(lvl)}';savePersistentState();renderView();">${escapeHtml(translateEduLevel(lvl))}</button>
              `).join("")}
            </div>
            <input id="eduTopicInput" type="text" placeholder="${escapeHtml(tr("eduTopicPh"))}" />
            <div class="composer-rect">
              <textarea id="eduPromptInput" class="rect-box" oninput="resizeRectBox(this)" placeholder="${escapeHtml(tr("eduPromptPh"))}"></textarea>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn-primary" style="flex:1;min-width:170px;" onclick="submitEducationGuide()">${escapeHtml(tr("eduSubmitBtn"))}</button>
              <button type="button" class="btn-secondary" onclick="state.showHeritageBrief=!state.showHeritageBrief;renderView();">${escapeHtml(tr("musnadHeritageBtn"))} ${state.showHeritageBrief ? "▲" : "▼"}</button>
              <button type="button" class="btn-secondary" onclick="state.showMusnadTable=!state.showMusnadTable;renderView();">${escapeHtml(tr("musnadTableBtn"))} ${state.showMusnadTable ? "▲" : "▼"}</button>
            </div>

            ${state.showHeritageBrief ? `
              <div class="legal-note selectable-text" style="white-space:pre-line;">${escapeHtml(MUSNAD_HERITAGE_TEXT)}</div>
            ` : ""}

            ${state.showMusnadTable ? `
              <div class="card" style="background:var(--surface-2);box-shadow:none;margin-top:4px;">
                <div class="card-title">
                  <span>${escapeHtml(tr("musnadTitle"))}</span>
                  <button type="button" class="btn-secondary" style="padding:3px 9px;font-size:11.5px;" onclick="copyTextToClipboard(${JSON.stringify(musnadConverted)})">${escapeHtml(tr("copyBtn"))}</button>
                </div>
                <input type="text" value="${escapeHtml(state.musnadInputText)}" oninput="state.musnadInputText=this.value;document.getElementById('musnadPreviewOut').textContent=toMusnadScript(this.value)||'—';savePersistentState();" placeholder="${escapeHtml(tr("musnadPh"))}" />
                <div id="musnadPreviewOut" class="musnad-box selectable-text">${escapeHtml(musnadConverted || "—")}</div>
                <div class="muted"><strong>${escapeHtml(tr("musnadAlphabetTitle"))}</strong></div>
                <div class="musnad-grid">
                  ${MUSNAD_ALPHABET.map((item) => `
                    <div class="musnad-tile" onclick="state.musnadInputText=(state.musnadInputText+' '+${JSON.stringify(item.ar.split('/')[0].trim())}).trim();savePersistentState();renderView();">
                      <span class="musnad-glyph">${escapeHtml(item.glyph)}</span>
                      <strong style="font-size:12px;">${escapeHtml(item.ar)}</strong>
                      <span class="muted" style="font-size:10.5px;">${escapeHtml(item.name)}</span>
                    </div>
                  `).join("")}
                </div>
              </div>
            ` : ""}

            <div class="msg-list">
              ${state.educationNotes.map((n) => `
                <div class="msg-item">
                  <div class="msg-top">
                    <div><span class="badge">${escapeHtml(n.levelLabel)}</span> <strong>${escapeHtml(n.topic)}</strong></div>
                    <button type="button" class="btn-secondary" style="padding:3px 9px;font-size:11.5px;" onclick="copyTextToClipboard(${JSON.stringify(n.body)})">${escapeHtml(tr("copyBtn"))}</button>
                  </div>
                  <div class="selectable-text" style="margin-top:6px;white-space:pre-line;">${escapeHtml(n.body)}</div>
                </div>
              `).join("") || '<div class="muted">—</div>'}
            </div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "accounting_docs") {
        const acc = computeAccountingSummary();
        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tabLabel("accounting_docs"))}</span>
              <span class="badge gold">${escapeHtml(hasPaidCloudTier() ? "LOCAL + CLOUD" : "LOCAL VAULT")}</span>
            </div>
            <div class="legal-note">${escapeHtml(tr("docLegalNote"))}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <input id="aiDocPrompt" type="text" placeholder="${escapeHtml(tr("aiDocPromptPh"))}" style="flex:1;min-width:200px;" />
              <button type="button" class="btn-blue" onclick="autoFillDocumentWithAI()">${escapeHtml(tr("aiAutoFill"))}</button>
            </div>
            <div class="grid-2">
              <select id="docTypeSelect">
                <option value="INVOICE">${escapeHtml(translateDocType("INVOICE"))}</option>
                <option value="RECEIPT_VOUCHER">${escapeHtml(translateDocType("RECEIPT_VOUCHER"))}</option>
                <option value="PAYMENT_VOUCHER">${escapeHtml(translateDocType("PAYMENT_VOUCHER"))}</option>
                <option value="STOCK_RECEIPT">${escapeHtml(translateDocType("STOCK_RECEIPT"))}</option>
                <option value="DEBT_NOTE">${escapeHtml(translateDocType("DEBT_NOTE"))}</option>
                <option value="ORDER_DISPATCH">${escapeHtml(translateDocType("ORDER_DISPATCH"))}</option>
                <option value="QUOTATION">${escapeHtml(translateDocType("QUOTATION"))}</option>
                <option value="PROFORMA_INVOICE">${escapeHtml(translateDocType("PROFORMA_INVOICE"))}</option>
              </select>
              <input id="docAmountInput" type="number" step="0.01" placeholder="${escapeHtml(tr("docAmountPh"))}" />
              <input id="docIssuerInput" type="text" value="${escapeHtml(state.activeCard ? state.activeCard.cardNumber : "الصندوق الرئيسي • SND-100-8821")}" placeholder="${escapeHtml(tr("docIssuerPh"))}" />
              <input id="docCounterInput" type="text" placeholder="${escapeHtml(tr("docCounterPh"))}" />
              <input id="docCurrencyInput" type="text" value="USD" placeholder="${escapeHtml(tr("docCurrencyPh"))}" />
              <input id="docIncotermInput" type="text" placeholder="${escapeHtml(tr("docIncotermPh"))}" />
            </div>
            <button type="button" class="btn-primary" onclick="createLedgerDocument()">${escapeHtml(tr("issueDoc"))}</button>
          </div>

          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("inventoryTitle"))}</span>
              <span class="badge">${escapeHtml(tr("invValuePrefix"))}: ${acc.inventoryValue.toFixed(2)} USD</span>
            </div>
            <div class="grid-3">
              <input id="invNameInput" type="text" placeholder="${escapeHtml(tr("invNamePh"))}" />
              <input id="invQtyInput" type="number" step="1" placeholder="${escapeHtml(tr("invQtyPh"))}" />
              <input id="invPriceInput" type="number" step="0.01" placeholder="${escapeHtml(tr("invPricePh"))}" />
            </div>
            <button type="button" class="btn-blue" onclick="addInventoryItem()">${escapeHtml(tr("addItemBtn"))}</button>
            <div class="msg-list">
              ${state.inventoryItems.map((it) => `
                <div class="msg-item">
                  <div class="msg-top">
                    <div><strong>${escapeHtml(it.sku)}</strong> — ${escapeHtml(it.name)}</div>
                    <span class="badge">${escapeHtml(it.qty)}</span>
                  </div>
                  <div class="muted" style="margin-top:4px;">${it.unitPrice.toFixed(2)} ${escapeHtml(it.currency)} • ${(it.qty * it.unitPrice).toFixed(2)} ${escapeHtml(it.currency)}</div>
                </div>
              `).join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tabLabel("accounting_docs"))}</span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn-secondary" style="padding:5px 10px;font-size:12px;" onclick="exportOneClickBundleJson()">${escapeHtml(tr("exportJson"))}</button>
                <button type="button" class="btn-blue" style="padding:5px 10px;font-size:12px;" onclick="printOneClickReportPdf()">${escapeHtml(tr("exportPdf"))}</button>
              </div>
            </div>
            <div class="muted">
              <strong>${acc.netRevenue.toFixed(2)}</strong> • <strong>${acc.receiptsTotal.toFixed(2)}</strong> • <strong>${acc.paymentsVoucherTotal.toFixed(2)}</strong> • <strong>${acc.receivables.toFixed(2)}</strong>
            </div>
            <div class="msg-list">
              ${state.ledgerDocs.map((d) => `
                <div class="msg-item">
                  <div class="msg-top">
                    <div>
                      <strong>${escapeHtml(d.docId)}</strong> — <span class="badge">${escapeHtml(translateDocType(d.docType))}</span>
                      <span class="badge gold">${escapeHtml(translateStatus(d.lifecycleStatus))}</span>
                    </div>
                    <strong>${d.remainingBalance.toFixed(2)} ${escapeHtml(d.currency)}</strong>
                  </div>
                  <div class="muted" style="margin-top:4px;">
                    ${escapeHtml(d.issuerId)} ↔ ${escapeHtml(d.counterpartyId)} | ${escapeHtml(d.incoterm)} | ${d.originalAmount.toFixed(2)} | ${d.paidAmount.toFixed(2)} | ${d.creditAmount.toFixed(2)} | ${d.refundAmount.toFixed(2)}
                  </div>
                  <div class="msg-actions">
                    <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:11.5px;" onclick="copyTextToClipboard(${JSON.stringify(`${d.docId} | ${translateDocType(d.docType)} | ${d.remainingBalance.toFixed(2)} ${d.currency}`)})">${escapeHtml(tr("copyBtn"))}</button>
                    ${d.approvalStatus !== "APPROVED" ? `<button type="button" class="btn-primary" style="padding:5px 10px;font-size:12px;" onclick="approveLedgerDoc('${escapeHtml(d.docId)}')">✓ ${escapeHtml(tr("approveDocBtn"))}</button>` : ""}
                    ${!d.isProvisional ? `
                      <input id="settleAmt_${escapeHtml(d.docId)}" type="number" step="0.01" placeholder="0.00" style="width:110px;padding:5px 8px;font-size:12px;" />
                      <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:11.5px;" onclick="applySettlementAction('${escapeHtml(d.docId)}', 'PAYMENT')">+ ${escapeHtml(tr("payDocBtn"))}</button>
                      <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:11.5px;" onclick="applySettlementAction('${escapeHtml(d.docId)}', 'CREDIT_NOTE')">- ${escapeHtml(tr("creditDocBtn"))}</button>
                      <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:11.5px;" onclick="applySettlementAction('${escapeHtml(d.docId)}', 'REFUND')">↩ ${escapeHtml(tr("refundDocBtn"))}</button>
                    ` : ""}
                  </div>
                </div>
              `).join("")}
            </div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "consultations") {
        const isMedical = state.activeConsultTrack === "medical";
        const isLegal = state.activeConsultTrack === "legal";
        const medDeptCodes = ["general", "pediatrics", "women", "nutrition", "urgent"];
        const currentDeptLabel = translateMedDept(state.activeMedicalDeptCode);

        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tabLabel("consultations"))}</span>
              <span class="badge gold">AI</span>
            </div>
            <div class="legal-note">${escapeHtml(tr("consultLegalNote"))}</div>
            <div class="grid-3">
              <button type="button" class="${isMedical ? "btn-primary" : "btn-secondary"}" onclick="state.activeConsultTrack='medical';renderView();">${escapeHtml(tr("consultDoctorBtn"))}</button>
              <button type="button" class="${isLegal ? "btn-primary" : "btn-secondary"}" onclick="state.activeConsultTrack='legal';renderView();">${escapeHtml(tr("consultLawyerBtn"))}</button>
              <button type="button" class="${!isMedical && !isLegal ? "btn-primary" : "btn-secondary"}" onclick="state.activeConsultTrack='commercial';renderView();">${escapeHtml(tr("consultCommercialBtn"))}</button>
            </div>

            ${isMedical ? `
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${medDeptCodes.map((code) => `
                  <button type="button" class="chip-toggle ${state.activeMedicalDeptCode === code ? "active" : ""}" onclick="state.activeMedicalDeptCode='${escapeHtml(code)}';renderView();">${escapeHtml(translateMedDept(code))}</button>
                `).join("")}
              </div>
            ` : isLegal ? `
              <div class="muted">${escapeHtml(tr("consultLegalDesc"))}</div>
            ` : `
              <div class="muted">${escapeHtml(tr("consultCommDesc"))}</div>
            `}

            <input id="consultTitleInput" type="text" placeholder="${escapeHtml(isMedical ? currentDeptLabel : isLegal ? tr("consultLawyerBtn") : tr("consultCommercialBtn"))}" />
            <div class="composer-rect">
              <textarea id="consultDetailsInput" class="rect-box" oninput="resizeRectBox(this)" placeholder="${escapeHtml(tr("consultDetailsPh"))}"></textarea>
            </div>
            <button type="button" class="btn-blue" onclick="submitConsultation()">${escapeHtml(tr("sendConsultBtn"))}</button>

            <div class="msg-list">
              ${state.consultationsList.map((c) => `
                <div class="msg-item">
                  <div class="msg-top">
                    <div><span class="badge">${escapeHtml(c.trackLabel)}</span> <strong>${escapeHtml(c.title)}</strong></div>
                    <button type="button" class="btn-secondary" style="padding:3px 9px;font-size:11.5px;" onclick="copyTextToClipboard(${JSON.stringify(`${c.title}\n${c.details}\n${c.aiGuidance}`)})">${escapeHtml(tr("copyBtn"))}</button>
                  </div>
                  <div class="selectable-text" style="margin-top:6px;">${escapeHtml(c.details)}</div>
                  <div class="muted selectable-text" style="margin-top:6px;white-space:pre-line;">${escapeHtml(c.aiGuidance)}</div>
                </div>
              `).join("") || '<div class="muted">—</div>'}
            </div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "business") {
        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("secretariatTitle"))}</span>
              <span class="badge gold">DOC / WORD</span>
            </div>
            <div class="muted">${escapeHtml(tr("secretariatDesc"))}</div>
            <div class="legal-note">${escapeHtml(tr("cloudUploadNotice"))}</div>
            <div class="grid-2">
              <select id="secKindSelect">
                <option value="${escapeHtml(tr("secMsgKind"))}">${escapeHtml(tr("secMsgKind"))}</option>
                <option value="${escapeHtml(tr("secMemoKind"))}">${escapeHtml(tr("secMemoKind"))}</option>
                <option value="${escapeHtml(tr("secReportKind"))}">${escapeHtml(tr("secReportKind"))}</option>
              </select>
              <input id="secSubjectInput" type="text" placeholder="${escapeHtml(tr("secSubjectPh"))}" />
              <input id="secToInput" type="text" placeholder="${escapeHtml(tr("secToPh"))}" />
              <input id="secFromInput" type="text" value="${escapeHtml(state.activeCard ? `${state.activeCard.subscriberName} (${state.activeCard.cardNumber})` : "الأمانة العامة • SANAD")}" placeholder="${escapeHtml(tr("secFromPh"))}" />
            </div>
            <div class="composer-rect">
              <textarea id="secBodyInput" class="rect-box" oninput="resizeRectBox(this)" placeholder="${escapeHtml(tr("secBodyPh"))}"></textarea>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn-primary" onclick="saveSecretariatDraft()">${escapeHtml(tr("secSaveBtn"))}</button>
              <button type="button" class="btn-blue" onclick="exportSecretariatWord()">${escapeHtml(tr("secExportWordBtn"))}</button>
              <button type="button" class="btn-secondary" onclick="printSecretariatOfficial()">${escapeHtml(tr("secPrintBtn"))}</button>
            </div>
            ${state.secretariatDrafts.length ? `
              <div class="msg-list">
                ${state.secretariatDrafts.map((d) => `
                  <div class="msg-item">
                    <div class="msg-top">
                      <div><span class="badge">${escapeHtml(d.kind)}</span> <strong>${escapeHtml(d.subject)}</strong></div>
                      <button type="button" class="btn-secondary" style="padding:3px 9px;font-size:11.5px;" onclick="copyTextToClipboard(${JSON.stringify(`${d.kind}: ${d.subject}\nإلى: ${d.toParty}\nمن: ${d.fromParty}\n\n${d.body}`)})">${escapeHtml(tr("copyBtn"))}</button>
                    </div>
                    <div class="muted" style="margin-top:4px;">${escapeHtml(d.toParty)} ← ${escapeHtml(d.fromParty)} • ${escapeHtml(d.dateStr)}</div>
                    <div class="selectable-text" style="margin-top:6px;white-space:pre-line;">${escapeHtml(d.body)}</div>
                  </div>
                `).join("")}
              </div>
            ` : ""}
          </div>

          <div class="card">
            <div class="card-title"><span>${escapeHtml(tr("marketsTitle"))}</span><span class="badge gold">${escapeHtml(tr("marketsTitle"))}</span></div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <input id="agroRegion" type="text" placeholder="${escapeHtml(country.name)}" style="flex:1;min-width:160px;" />
              <button type="button" class="btn-blue" onclick="loadMarketsAndWeather()">↻</button>
            </div>
            <div id="marketWeatherResult" class="msg-item muted selectable-text">${escapeHtml(tr("marketsItems"))}</div>
          </div>

          <div class="card">
            <div class="card-title"><span>${escapeHtml(tr("mobilityTitle"))}</span><span class="badge">${escapeHtml(tr("mobTypeFlight"))}</span></div>
            <div class="grid-2">
              <select id="mobType">
                <option value="flight">${escapeHtml(tr("mobTypeFlight"))}</option>
                <option value="hajj">${escapeHtml(tr("mobTypeHajj"))}</option>
                <option value="umrah">${escapeHtml(tr("mobTypeUmrah"))}</option>
                <option value="ride_sanad">${escapeHtml(tr("mobTypeRide"))}</option>
              </select>
              <input id="mobPickup" type="text" placeholder="${escapeHtml(tr("mobFromPh"))}" />
              <input id="mobDropoff" type="text" placeholder="${escapeHtml(tr("mobToPh"))}" />
              <input id="mobNotes" type="text" placeholder="${escapeHtml(tr("mobNotesPh"))}" />
            </div>
            <button type="button" class="btn-primary" onclick="bookMobility()">${escapeHtml(tr("mobSendBtn"))}</button>
            <div class="msg-list">
              ${state.mobilityBookings.map((b) => `
                <div class="msg-item">
                  <strong>${escapeHtml(b.serviceType)}</strong> • ${escapeHtml(b.pickup || "—")} → ${escapeHtml(b.dropoff || "—")}
                  <div class="muted">${escapeHtml(b.notes || "")}</div>
                </div>
              `).join("") || '<div class="muted">—</div>'}
            </div>
          </div>

          <div class="card">
            <div class="card-title"><span>${escapeHtml(tr("marketplaceTitle"))}</span><span class="badge gold">${state.marketplaceProducts.length}</span></div>
            <div class="muted">${escapeHtml(tr("marketplaceDesc"))}</div>
            <div class="grid-4">
              <input id="mktSellerInput" type="text" placeholder="${escapeHtml(tr("mktSellerPh"))}" />
              <input id="mktProductInput" type="text" placeholder="${escapeHtml(tr("mktProductPh"))}" />
              <input id="mktPriceInput" type="number" step="0.01" placeholder="${escapeHtml(tr("mktPricePh"))}" />
              <input id="mktCommInput" type="number" step="0.1" placeholder="${escapeHtml(tr("mktCommPh"))}" />
            </div>
            <input id="mktDescInput" type="text" placeholder="${escapeHtml(tr("mktDescPh"))}" />
            <button type="button" class="btn-blue" onclick="publishMarketplaceProduct()">${escapeHtml(tr("mktPublishBtn"))}</button>
            <div class="msg-list">
              ${state.marketplaceProducts.map((p) => {
                const rate = p.commissionRate || 0;
                const commAmount = (p.price * rate) / 100;
                return `
                  <div class="product-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                      <div><strong>${escapeHtml(p.title)}</strong> <span class="badge">${escapeHtml(p.seller)}</span> <span class="badge gold">${rate}% (${commAmount.toFixed(2)})</span></div>
                      <strong>${p.price.toFixed(2)} ${escapeHtml(p.currency)}</strong>
                    </div>
                    <div class="muted selectable-text">${escapeHtml(p.desc)}</div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                      <span class="muted">${p.ordersCount || 0}</span>
                      <button type="button" class="btn-primary" style="padding:5px 12px;font-size:12px;" onclick="orderMarketplaceProduct('${escapeHtml(p.id)}')">${escapeHtml(tr("mktOrderBtn"))}</button>
                    </div>
                  </div>
                `;
              }).join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-title"><span>${escapeHtml(tr("faxTitle"))}</span><span class="badge">PDF</span></div>
            <div class="grid-2">
              <input id="faxTo" type="text" placeholder="${escapeHtml(tr("faxToPh"))}" />
              <input id="faxSubject" type="text" placeholder="${escapeHtml(tr("faxSubjectPh"))}" />
              <input id="faxDoc" type="text" placeholder="${escapeHtml(tr("faxFilePh"))}" />
            </div>
            <button type="button" class="btn-blue" onclick="sendSanadFax()">${escapeHtml(tr("faxSendBtn"))}</button>
            <div class="muted">${state.docFaxes.length}</div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "subscription") {
        const cardNum = (state.activeCard && state.activeCard.cardNumber) || "SN1-YE-88142910";
        const cardCode = (state.activeCard && state.activeCard.cardCode) || state.lastGeneratedCode || "SND-8814";
        const cardName = (state.activeCard && state.activeCard.subscriberName) || "مستخدم سَنَد";
        const tierSpec = TIER_SPECS[state.selectedTier] || TIER_SPECS.TIER_1;

        view.innerHTML = hintHtml + `
          <div class="promo-banner">
            <div style="font-weight:800;font-size:14.5px;">${escapeHtml(tr("tiersBannerTitle"))}</div>
            <div class="muted" style="margin-top:4px;">${escapeHtml(tr("tiersBannerDesc"))}</div>
          </div>

          <div class="official-id-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <strong style="font-size:16px;color:var(--accent);">بطاقة سَنَد الرسمية</strong>
              <span class="badge gold">${escapeHtml(tierSpec.title)}</span>
            </div>
            <div class="selectable-text"><strong>الاسم:</strong> ${escapeHtml(cardName)}</div>
            <div class="selectable-text"><strong>الرقم:</strong> ${escapeHtml(cardNum)}</div>
            <div class="selectable-text"><strong>الكود:</strong> ${escapeHtml(cardCode)}</div>
            <div class="muted"><strong>التخزين:</strong> ${escapeHtml(tierSpec.cloudUpload ? "حفظ محلي + رفع سحابي مفعّل" : "حفظ محلي مجاني على الجهاز (الرفع السحابي لباقات $2 فأعلى)")}</div>
          </div>

          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tabLabel("subscription"))}</span>
              <span class="badge gold" id="otpTimerLabel">05:00 • محاولة ${state.otpAttemptNumber}/2</span>
            </div>
            <input id="fullNameInput" type="text" placeholder="الاسم (اختياري — ليس شرطاً أن يكون رباعياً)" />
            <div class="grid-2">
              <select id="countrySelect" onchange="state.countryCode=this.value;savePersistentState();renderView();">
                ${COUNTRIES.map((c) => `<option value="${escapeHtml(c.code)}" ${c.code === state.countryCode ? "selected" : ""}>${escapeHtml(c.name)} (${escapeHtml(c.code)}) ${escapeHtml(c.dial)}</option>`).join("")}
              </select>
              <input id="subPhone" type="text" placeholder="${escapeHtml(country.dial)}..." />
            </div>
            <input id="subEmail" type="email" placeholder="email@example.com" />
            ${renderTierSelectorHtml()}
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn-primary" onclick="generateNumberCode()">${escapeHtml(tr("genCodeBtn"))}</button>
              <button type="button" class="btn-danger" onclick="resetNumbersData()">${escapeHtml(tr("resetNumbersBtn"))}</button>
            </div>
            <div class="grid-2">
              <select id="otpDeliveryMethod">
                <option value="email">OTP • Email</option>
                <option value="sms">OTP • SMS</option>
                <option value="voice_call">OTP • Voice</option>
                <option value="direct_channel">OTP • Channel</option>
              </select>
              <button type="button" class="btn-blue" onclick="requestOtp()">إرسال رمز التحقق (5 دقائق)</button>
            </div>
            <div style="display:flex;gap:8px;">
              <input id="otpCode" type="text" maxlength="6" placeholder="أدخل الكود" />
              <button type="button" class="btn-primary" onclick="verifyAndIssueCard()">تأكيد وإصدار</button>
            </div>
            <div id="subResult" class="muted selectable-text"></div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "messages") {
        const msgs = state.messages.filter((m) => m.threadId === "general");
        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tabLabel("messages"))}</span>
              <div style="display:flex;gap:6px;align-items:center;">
                <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:12px;" onclick="quickJumpCall('audio')">📞</button>
                <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:12px;" onclick="quickJumpCall('video')">🎥</button>
                <span class="badge ok">${escapeHtml(navigator.onLine ? tr("online") : tr("offline"))}</span>
              </div>
            </div>
            <div class="e2ee-note">E2EE • محفوظ على جهاز العميل (يعمل بدون نت)</div>
            <div class="msg-list">${renderMessagesListHtml(msgs)}</div>
            ${renderComposerHtml("general", "msgInput", tr("msgPlaceholder"))}
          </div>
        `;
        return;
      }

      if (state.activeTab === "groups") {
        const gMsgs = state.messages.filter((m) => m.threadId === "groups");
        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tabLabel("groups"))}</span>
              <span class="badge gold">${escapeHtml(state.activeGroupName)}</span>
            </div>
            <div class="grid-2">
              <input id="newGroupName" type="text" placeholder="..." />
              <select id="newChannelKind">
                <option value="group">${escapeHtml(tabLabel("groups"))}</option>
                <option value="channel">${escapeHtml(tabLabel("groups"))}</option>
              </select>
            </div>
            <button type="button" class="btn-blue" onclick="createNewGroup()">+</button>
            <select id="groupSelect" onchange="state.activeGroupName=this.value;renderView();">
              ${state.groupsList.map((g) => `<option value="${escapeHtml(g)}" ${g === state.activeGroupName ? "selected" : ""}>${escapeHtml(g)}</option>`).join("")}
            </select>
            <div class="msg-list">${renderMessagesListHtml(gMsgs)}</div>
            ${renderComposerHtml("groups", "groupMsgInput", tr("groupPlaceholder"))}
          </div>
        `;
        return;
      }

      if (state.activeTab === "closed_rooms") {
        const tierSpec = TIER_SPECS[state.selectedTier] || TIER_SPECS.TIER_1;
        const optimalCap = tierSpec.roomCap > 0 ? tierSpec.roomCap : 250;
        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("roomMonitorTitle"))}</span>
              <span class="badge ${state.roomEmailVerified ? "ok" : "gold"}">${state.roomEmailVerified ? "مفعّلة" : `${optimalCap}`}</span>
            </div>
            <div class="legal-note">${escapeHtml(tr("roomMonitorDesc"))}</div>

            <div class="product-card">
              <strong>تفعيل الغرفة المغلقة عبر البريد الإلكتروني (كود التحقق)</strong>
              <div class="grid-2">
                <input id="roomEmailInput" type="email" value="${escapeHtml(state.roomEmailInput)}" placeholder="example@domain.com" />
                <button type="button" class="btn-blue" onclick="sendRoomActivationEmailCode()">إرسال كود التفعيل</button>
              </div>
              <div style="display:flex;gap:8px;">
                <input id="roomOtpCodeInput" type="text" maxlength="6" placeholder="000000" />
                <button type="button" class="btn-primary" onclick="verifyRoomEmailCode()">تفعيل بالكود</button>
              </div>
            </div>

            <div class="product-card">
              <div style="display:flex;justify-content:space-between;align-items:center;">
                <strong>الرد الآلي للغرفة المغلقة</strong>
                <button type="button" class="power-pill ${state.roomAutoReplyEnabled ? "on" : "off"}" onclick="state.roomAutoReplyEnabled=!state.roomAutoReplyEnabled;savePersistentState();renderView();">
                  <span>${state.roomAutoReplyEnabled ? "تشغيل" : "إيقاف"}</span>
                </button>
              </div>
              <input id="roomAutoReplyText" type="text" value="${escapeHtml(state.roomAutoReplyMessage)}" />
              <button type="button" class="btn-secondary" onclick="saveRoomAutoReplyConfig()">حفظ الرد الآلي</button>
            </div>

            <div class="product-card">
              <strong>الدعم الخاص بالغرف المغلقة</strong>
              <div style="display:flex;gap:8px;">
                <input id="roomSupportInput" type="text" placeholder="اكتب طلب الدعم أو الملاحظة..." />
                <button type="button" class="btn-blue" onclick="addRoomSupportTicket()">إرسال للدعم</button>
              </div>
              ${state.roomSupportTickets.map((t) => `<div class="muted">• ${escapeHtml(t.text)} (${escapeHtml(t.time)})</div>`).join("")}
            </div>

            <div class="grid-2">
              <input id="roomTitleInput" type="text" placeholder="..." />
              <select id="roomRecPolicy">
                <option value="sender_only">SENDER</option>
                <option value="allow_all">ALL</option>
                <option value="disabled">OFF</option>
              </select>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn-blue" style="flex:1;" onclick="createClosedRoom()">+</button>
              <button type="button" class="btn-primary" onclick="claimGovernedRoom()">${escapeHtml(tr("claimRoomBtn"))}</button>
            </div>
            <div class="msg-list">
              ${state.closedRooms.map((r) => `
                <div class="msg-item">
                  <div><strong>${escapeHtml(r.title)}</strong> — <span class="badge">${escapeHtml(r.recordingPolicy)}</span> <span class="badge gold">${escapeHtml(r.ownerLabel || "SANAD")}</span></div>
                  <div class="msg-meta"><span>${escapeHtml(r.capacity || 250)}</span><span>E2EE</span></div>
                </div>
              `).join("") || '<div class="muted">—</div>'}
            </div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "calls") {
        const isVideo = state.callKind === "video";
        const targetVal = (document.getElementById("callTarget") && document.getElementById("callTarget").value.trim()) || (state.activeCard ? state.activeCard.cardNumber : "SN1-YE-88142910");
        const showStage = isVideo && state.callActive;
        const recBadgeText = state.callRecordingActive
          ? `${tr("stopRecordBtn")} (${String(Math.floor(state.callRecordedSeconds / 60)).padStart(2, "0")}:${String(state.callRecordedSeconds % 60).padStart(2, "0")})`
          : tr("recordCallBtn");

        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tabLabel("calls"))}</span>
              <span class="badge">9:16</span>
            </div>

            <div class="call-mode-bar">
              <button type="button" class="call-mode-btn ${!isVideo ? "selected" : ""}" onclick="selectCallKind('audio')">
                <span>📞</span>
                <span>${escapeHtml(tr("voiceCallBtn"))}</span>
              </button>
              <button type="button" class="call-mode-btn ${isVideo ? "selected" : ""}" onclick="selectCallKind('video')">
                <span>🎥</span>
                <span>${escapeHtml(tr("videoCallBtn"))}</span>
              </button>
            </div>

            <div class="grid-3">
              <button type="button" class="chip-toggle ${state.groupCallMode ? "active" : ""}" onclick="state.groupCallMode=!state.groupCallMode;renderView();">
                ${escapeHtml(tr("groupCallBtn"))} ${state.groupCallMode ? "✓" : ""}
              </button>
              <button type="button" class="chip-toggle ${state.roomCallMode ? "active" : ""}" onclick="state.roomCallMode=!state.roomCallMode;renderView();">
                ${escapeHtml(tr("roomCallBtn"))} ${state.roomCallMode ? "✓" : ""}
              </button>
              <button type="button" class="chip-toggle ${state.liveRelayActive ? "active" : ""}" onclick="state.liveRelayActive=!state.liveRelayActive;renderView();">
                ${escapeHtml(tr("liveRelayBtn"))} ${state.liveRelayActive ? "✓" : ""}
              </button>
            </div>

            <input id="callTarget" type="text" value="${escapeHtml(targetVal)}" placeholder="SN1-YE-88142910" />

            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn-primary" onclick="sendCallSignal('start')">${escapeHtml(tr("startCallBtn"))}</button>
              <button type="button" class="btn-secondary" onclick="toggleCallRecording()">${escapeHtml(recBadgeText)}</button>
              <button type="button" class="btn-secondary" onclick="sendCallSignal('end')">${escapeHtml(tr("endCallBtn"))}</button>
            </div>

            ${showStage ? `
              <div class="call-stage-916">
                <video id="localCallVideo" class="call-preview-916" autoplay playsinline muted></video>
                <div class="call-stage-overlay">
                  <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;">
                    <span class="call-stage-pill">9:16</span>
                    ${state.liveRelayActive ? `<span class="call-stage-pill">${escapeHtml(tr("liveRelayBtn"))}</span>` : ""}
                  </div>
                  <div class="call-stage-center">
                    <div style="font-weight:900;font-size:15px;">${escapeHtml(targetVal)}</div>
                    <div style="font-size:12px;opacity:0.92;margin-top:3px;">
                      ${escapeHtml(state.roomCallMode ? tr("roomCallBtn") : state.groupCallMode ? tr("groupCallBtn") : tr("videoCallBtn"))}
                    </div>
                  </div>
                  <div></div>
                </div>
              </div>
            ` : ""}

            <div id="callStatus" class="msg-item muted">
              ${escapeHtml(state.callStatusMsg || (state.callActive ? tr("callStartedStatus") : "—"))}
            </div>
          </div>
        `;
        if (showStage && localCallStream) {
          const vid = document.getElementById("localCallVideo");
          if (vid) vid.srcObject = localCallStream;
        }
        return;
      }

      if (state.activeTab === "sanad_ai") {
        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title"><span>${escapeHtml(tabLabel("sanad_ai"))}</span><span class="badge gold">AI</span></div>
            <div id="sanadAiOutput" class="msg-item muted selectable-text">${escapeHtml(tabLabel("sanad_ai"))}</div>
            ${renderComposerHtml("sanad_ai", "sanadAiInput", tr("aiPlaceholder"))}
          </div>
        `;
        return;
      }

      if (state.activeTab === "settings") {
        const currentCardNum = state.activeCard ? state.activeCard.cardNumber : "SANAD";
        const activeCountry = state.activeCard ? state.activeCard.countryCode : country.code;
        view.innerHTML = hintHtml + `
          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("householdSettingsTitle"))}</span>
              <span class="badge ok">${state.familyRequests.length}</span>
            </div>
            <div class="muted">${escapeHtml(tr("householdSettingsDesc"))}</div>
            <div class="grid-3">
              <input id="husbandNameInput" type="text" value="${escapeHtml(state.husbandRecipient)}" placeholder="${escapeHtml(tr("husbandNamePh"))}" />
              <input id="famNameInput" type="text" placeholder="${escapeHtml(tr("householdNamePh"))}" />
              <input id="famByInput" type="text" placeholder="${escapeHtml(tr("householdByPh"))}" />
            </div>
            <div class="composer-rect">
              <textarea id="famItemsInput" class="rect-box" oninput="resizeRectBox(this)" placeholder="${escapeHtml(tr("householdItemsPh"))}"></textarea>
            </div>
            <button type="button" class="btn-primary" onclick="addFamilyRequest()">${escapeHtml(tr("addFamilyReqBtn"))}</button>
            <div class="msg-list">
              ${state.familyRequests.map((r) => `
                <div class="msg-item">
                  <div class="msg-top">
                    <div><strong>${escapeHtml(r.familyName)}</strong> → <span class="badge">${escapeHtml(r.recipientName || state.husbandRecipient)}</span></div>
                    <span class="badge gold">${escapeHtml(translateStatus(r.status))}</span>
                  </div>
                  <div class="selectable-text" style="margin-top:6px;">${escapeHtml(r.itemsText)}</div>
                  <div class="msg-actions">
                    <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:11.5px;" onclick="advanceFamilyRequestStatus('${escapeHtml(r.id)}')">${escapeHtml(tr("updateStatusBtn"))}</button>
                    <button type="button" class="btn-secondary" style="padding:4px 9px;font-size:11.5px;" onclick="copyTextToClipboard(${JSON.stringify(`${r.familyName} إلى ${r.recipientName || state.husbandRecipient}: ${r.itemsText}`)})">${escapeHtml(tr("copyBtn"))}</button>
                  </div>
                </div>
              `).join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("instructionsTitle"))}</span>
              <button type="button" class="btn-blue" style="padding:5px 11px;font-size:12px;" onclick="openSection('instructions')">${escapeHtml(tr("openInstructionsFromSettings"))}</button>
            </div>
            <div class="muted">يفتح تبويب التعليمات الكاملة لكل أقسام المنظومة والغرف المغلقة والتصفح بدون نت.</div>
          </div>

          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("radioSettingsTitle"))}</span>
              <span class="badge ${state.radioPlaying ? "ok" : "warn"}">${state.radioPlaying ? "يعمل الآن" : "متوقف"}</span>
            </div>
            <div class="muted">${escapeHtml(tr("radioSettingsDesc"))}</div>
            <div class="radio-ctrl-row">
              <button type="button" class="btn-radio-start ${state.radioPlaying ? "" : "inactive"}" onclick="toggleRadioQuick(true)">
                <span class="led-dot"></span>
                <span>${escapeHtml(tr("radioPlay"))}</span>
              </button>
              <button type="button" class="btn-radio-stop ${!state.radioPlaying ? "" : "inactive"}" onclick="toggleRadioQuick(false)">
                <span class="led-dot"></span>
                <span>${escapeHtml(tr("radioStop"))}</span>
              </button>
              <button type="button" class="btn-blue" onclick="nextRadioTrack()">${escapeHtml(tr("radioNextBtn"))}</button>
            </div>
            <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;cursor:pointer;">
              <input type="checkbox" style="width:auto;" ${state.radioContinuousTone ? "checked" : ""} onchange="state.radioContinuousTone=this.checked;if(state.radioPlaying)playRadioContinuousLoop(0);" />
              <span>تشغيل مستمر للمذبدب الصوتي في الخلفية</span>
            </label>
          </div>

          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("diagTitle"))}</span>
              <button type="button" class="btn-blue" style="padding:5px 11px;font-size:12px;" onclick="runFullDiagnostics()">${escapeHtml(tr("runDiagBtn"))}</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${(state.diagnosticsReport.length ? state.diagnosticsReport : [{
                label: "فحص الاتصال والتصفح بدون نت",
                ok: true,
                detail: "اضغط على إجراء فحص شامل الآن لاختبار الشبكة والوسائط والتخزين المحلي"
              }]).map((d) => `
                <div class="diag-row">
                  <div>
                    <strong>${escapeHtml(d.label)}</strong>
                    <div class="muted" style="font-size:11.5px;">${escapeHtml(d.detail)}</div>
                  </div>
                  <span class="badge ${d.ok ? "ok" : "warn"}">${d.ok ? "✓" : "!"}</span>
                </div>
              `).join("")}
            </div>
          </div>

          <div class="card">
            <div class="card-title"><span>${escapeHtml(tr("dockOrderTitle"))}</span><span class="badge gold">${state.dockIds.length}/8</span></div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${state.dockIds.map((id, i) => `
                <div class="dock-order-row">
                  <strong>${i + 1}. ${escapeHtml(tabLabel(id))}</strong>
                  <div style="display:flex;gap:5px;">
                    <button type="button" class="btn-secondary" style="padding:3px 8px;font-size:12px;" onclick="moveDockSection('${escapeHtml(id)}', -1)">↑</button>
                    <button type="button" class="btn-secondary" style="padding:3px 8px;font-size:12px;" onclick="moveDockSection('${escapeHtml(id)}', 1)">↓</button>
                    <button type="button" class="btn-secondary" style="padding:3px 8px;font-size:12px;" onclick="toggleDockSection('${escapeHtml(id)}')">×</button>
                  </div>
                </div>
              `).join("")}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">
              ${ALL_SECTION_IDS.filter((id) => !state.dockIds.includes(id)).map((id) => `
                <button type="button" class="chip-toggle" onclick="toggleDockSection('${escapeHtml(id)}')">+ ${escapeHtml(tabLabel(id))}</button>
              `).join("")}
            </div>
            <div>
              <button type="button" class="btn-secondary" style="padding:5px 10px;font-size:12px;" onclick="resetDefaultDock()">${escapeHtml(tr("dockResetBtn"))}</button>
            </div>
          </div>

          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("themeTitle"))}</span>
              <span class="badge">${escapeHtml(state.themeMode)}</span>
            </div>
            <div class="grid-3">
              <button type="button" class="${state.themeMode === "auto" ? "btn-primary" : "btn-secondary"}" onclick="setThemeMode('auto')">${escapeHtml(tr("themeAuto"))}</button>
              <button type="button" class="${state.themeMode === "light" ? "btn-primary" : "btn-secondary"}" onclick="setThemeMode('light')">${escapeHtml(tr("themeLight"))}</button>
              <button type="button" class="${state.themeMode === "dark" ? "btn-primary" : "btn-secondary"}" onclick="setThemeMode('dark')">${escapeHtml(tr("themeDark"))}</button>
            </div>
          </div>

          <div class="card">
            <div class="card-title">
              <span>${escapeHtml(tr("simTitle"))}</span>
              <span class="badge gold">${escapeHtml(currentCardNum)}</span>
            </div>
            <div class="muted">${escapeHtml(activeCountry)} • ${escapeHtml((state.activeCard && state.activeCard.subscriberName) || "مستخدم سَنَد")}</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn-primary" onclick="openSection('subscription')">${escapeHtml(tabLabel("subscription"))}</button>
              <button type="button" class="btn-secondary" onclick="setVisibilityMode('online')">${escapeHtml(tr("online"))}</button>
              <button type="button" class="btn-secondary" onclick="setVisibilityMode('stealth')">${escapeHtml(tr("stealth"))}</button>
              <button type="button" class="btn-secondary" onclick="setVisibilityMode('offline')">${escapeHtml(tr("offline"))}</button>
            </div>
            <div class="msg-list">
              ${state.savedCards.map((c) => `
                <div class="msg-item" style="display:flex;justify-content:space-between;align-items:center;">
                  <strong class="selectable-text">${escapeHtml(c)}</strong>
                  <button type="button" class="btn-secondary" style="padding:3px 9px;font-size:11.5px;" onclick="copyTextToClipboard(${JSON.stringify(c)})">${escapeHtml(tr("copyBtn"))}</button>
                </div>
              `).join("")}
            </div>
          </div>
        `;
      }
    }

    document.addEventListener("DOMContentLoaded", () => {
      detectLocaleCountry();
      detectNetworkQuality();
      loadPersistentState();
      applyThemeMode();
      applyChromeLanguage();

      const langSelect = document.getElementById("langSelect");
      if (langSelect) {
        langSelect.addEventListener("change", (e) => {
          state.lang = e.target.value;
          applyChromeLanguage();
        });
      }

      window.addEventListener("online", () => {
        detectNetworkQuality();
        applySignalUI();
        if (state.activeTab === "settings") renderView();
      });

      window.addEventListener("offline", () => {
        detectNetworkQuality();
        applySignalUI();
        if (state.activeTab === "settings") renderView();
      });
    });
  </script>
</body>
</html>
