<!DOCTYPE html>
<html lang="ar" dir="rtl">  
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
  <meta name="theme-color" content="#0f141a" />
  <title>SANAD | سَنَد العالمي</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet">
  <style>
    :root {
      --bg: #0f141a; --chat-bg: #0d1217; --surface: #161d26; --surface-2: #1c242e; --surface-3: #242e3b;
      --border: rgba(214, 174, 122, 0.18); --text: #ece7df; --muted: #9aa6b5;
      --accent: #d6ae7a; --accent-glow: rgba(229, 198, 155, 0.24); --accent-soft: rgba(214, 174, 122, 0.14);
      --ok: #16a34a; --french-online: #38bdf8; --danger: #dc2626;
      --wa-out: #1f4239; --wa-out-border: rgba(124, 194, 177, 0.26);
      --wa-in: #1e2733; --wa-in-border: rgba(255, 255, 255, 0.09);
      --bubble-shadow: 0 2px 6px rgba(0, 0, 0, 0.24); --bubble-meta: rgba(236, 231, 223, 0.68);
      --pattern-dot: rgba(214, 174, 122, 0.09);
      --nav-bg: rgba(255, 255, 255, 0.98); --nav-fg: #111b21; --nav-shadow: 0 3px 12px rgba(0, 0, 0, 0.28);
      --font: "IBM Plex Sans Arabic", "Cairo", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --dock-h: 86px; --kb-offset: 0px;
    }
    body.light {
      --bg: #f4f1ea; --chat-bg: #eee9df; --surface: #fcfbf8; --surface-2: #f5f2eb; --surface-3: #e7e1d4;
      --border: rgba(122, 88, 48, 0.18); --text: #182228; --muted: #5d6a73; --accent: #8f6332;
      --accent-glow: rgba(143, 99, 50, 0.16); --accent-soft: rgba(143, 99, 50, 0.11);
      --wa-out: #d6f3e2; --wa-out-border: rgba(34, 122, 92, 0.22); --wa-in: #ffffff; --wa-in-border: rgba(17, 27, 33, 0.12);
      --bubble-shadow: 0 2px 5px rgba(17, 27, 33, 0.08); --bubble-meta: rgba(24, 34, 40, 0.62);
      --pattern-dot: rgba(122, 88, 48, 0.11); --nav-bg: #ffffff; --nav-fg: #111b21; --nav-shadow: 0 2px 10px rgba(0, 0, 0, 0.14);
    }
    * { box-sizing: border-box; min-width: 0; -webkit-tap-highlight-color: transparent; }
    html, body {
      margin: 0; padding: 0; background: var(--bg); color: var(--text);
      font-family: var(--font); font-size: clamp(14.5px, 3.8vw, var(--fs, 15.5px));
      line-height: 1.55; overflow-x: clip; max-width: 100vw; overscroll-behavior-x: none;
      touch-action: pan-y pinch-zoom; -webkit-overflow-scrolling: touch;
    }
    body { padding-bottom: calc(var(--dock-h) + 22px + env(safe-area-inset-bottom, 0px)); }
    body.has-bar { padding-bottom: calc(var(--dock-h) + 76px + env(safe-area-inset-bottom, 0px)); }
    body.has-both { padding-bottom: calc(var(--dock-h) + 128px + env(safe-area-inset-bottom, 0px)); }
    body.in-thread { background: var(--chat-bg); padding-bottom: calc(118px + env(safe-area-inset-bottom, 0px) + var(--kb-offset)); }
    body.in-profile { background: var(--bg); padding-bottom: calc(28px + env(safe-area-inset-bottom, 0px)); }
    body.privacy-blur .wrap, body.privacy-blur .hdr, body.privacy-blur .radio-bar, body.privacy-blur .composer { filter: blur(16px) brightness(0.65); }
    body.no-copy .bubble, body.no-copy .chat-box { user-select: none; -webkit-user-select: none; }
    body.sanad-recording-active .wa-rect { border-color: var(--danger); }
    .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; max-width: 100%; overflow-wrap: anywhere; }

    .sanad-hero-en {
      font-family: "Cairo", var(--font);
      font-size: 21px; font-weight: 900; letter-spacing: 0.16em; text-transform: uppercase;
      color: var(--accent); text-shadow: 0 0 16px var(--accent-glow); line-height: 1.05;
    }
    .peer-online-ring { box-shadow: 0 0 0 2.5px var(--french-online), 0 0 14px rgba(56, 189, 248, 0.42) !important; border-color: var(--french-online) !important; }
    .peer-online-dot { width: 11px; height: 11px; border-radius: 50%; background: var(--french-online); border: 2px solid var(--surface); animation: calmPulse 2.4s ease-in-out infinite; }
    @keyframes calmPulse { 0%, 100% { transform: scale(1); opacity: 0.95; } 50% { transform: scale(1.16); opacity: 0.7; } }

    .hdr { position: sticky; top: 0; z-index: 90; background: var(--surface); border-bottom: 1px solid var(--border); padding: calc(8px + env(safe-area-inset-top, 0px)) 12px 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 70px; width: 100%; backdrop-filter: blur(10px); }
    .brand { display: flex; align-items: center; gap: 10px; min-width: 0; flex: 1; }
    .brand-info { min-width: 0; flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 1px; }
    .brand-info.clickable { cursor: pointer; padding: 2px 4px; border-radius: 10px; }
    .brand-app-tag { font-size: 11px; font-weight: 800; color: var(--accent); letter-spacing: 0.4px; line-height: 1.15; opacity: 0.95; }
    .brand strong, .brand .muted { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: block; }
    .mark-wrap { position: relative; width: 44px; height: 44px; flex-shrink: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .mark { width: 42px; height: 42px; border-radius: 50%; background: linear-gradient(145deg, #e5c69b, #9b6c38); color: #16130e; font-weight: 900; font-size: 18px; display: grid; place-items: center; }
    .mark-badge { position: absolute; bottom: -4px; background: var(--surface-3); color: var(--accent); border: 1px solid var(--border); border-radius: 999px; font-size: 8.5px; font-weight: 900; padding: 0 5px; line-height: 1.35; white-space: nowrap; }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: var(--muted); flex-shrink: 0; }
    .dot.on { background: var(--french-online); box-shadow: 0 0 10px rgba(56, 189, 248, 0.75); }

    .wa-nav-btn { min-width: 44px; height: 44px; padding: 0 10px; border-radius: 999px; border: 1.5px solid var(--border); background: var(--nav-bg); color: var(--nav-fg); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; box-shadow: var(--nav-shadow); }
    .wa-nav-btn svg { width: 21px; height: 21px; display: block; }
    html[dir="ltr"] .wa-nav-btn.back svg { transform: scaleX(-1); }
    .chev-badge { display: inline-flex; align-items: center; gap: 8px; font-size: 12px; color: var(--muted); flex-shrink: 0; }
    .chev-dot { width: 30px; height: 30px; border-radius: 999px; background: var(--nav-bg); color: var(--nav-fg); display: inline-flex; align-items: center; justify-content: center; border: 1px solid var(--border); flex-shrink: 0; }
    .chev-dot svg { width: 15px; height: 15px; display: block; }
    html[dir="ltr"] .chev-dot svg { transform: rotate(180deg); }

    .update-banner { display: none; position: sticky; top: 70px; z-index: 85; background: linear-gradient(145deg, #27b376, #157347); color: #fff; padding: 8px 14px; align-items: center; justify-content: space-between; gap: 10px; font-size: 13px; font-weight: 800; }
    .update-banner.show { display: flex; }

    .wrap { width: 100%; max-width: 900px; margin: 0 auto; padding: 10px 10px 14px; display: flex; flex-direction: column; gap: 10px; }
    body.in-thread .wrap { padding: 6px 8px 18px; gap: 6px; }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 18px; overflow: hidden; box-shadow: var(--bubble-shadow); }
    .pad { padding: 13px; display: flex; flex-direction: column; gap: 10px; }
    .section-title { font-size: 12.5px; font-weight: 800; color: var(--accent); padding: 6px 8px 2px; }
    .row-item { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 12px; border-bottom: 1px solid rgba(214, 174, 122, 0.12); cursor: pointer; }
    .row-item:last-child { border-bottom: none; }
    .row-item:active { background: var(--surface-2); }
    .avatar-wrap { position: relative; flex-shrink: 0; }
    .avatar { width: 44px; height: 44px; border-radius: 50%; background: var(--surface-2); border: 1px solid var(--border); color: var(--accent); font-weight: 800; font-size: 16px; display: grid; place-items: center; }
    .online-badge { position: absolute; bottom: -1px; inset-inline-end: -1px; }
    .chat-meta-col { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; flex-shrink: 0; }
    .chat-preview { color: var(--muted); font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: min(195px, 42vw); }
    .muted { color: var(--muted); font-size: 12px; }
    .pill { background: var(--accent-soft); color: var(--accent); border: 1px solid var(--border); border-radius: 999px; padding: 3px 9px; font-size: 11px; font-weight: 800; white-space: nowrap; }
    .pill.ok { background: rgba(56,189,248,0.14); color: var(--french-online); border-color: rgba(56,189,248,0.38); }
    .pill.live { background: rgba(217,75,75,0.16); color: #e06666; border-color: rgba(217,75,75,0.38); }
    .badge-cnt { position: absolute; top: 3px; inset-inline-end: 10px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: var(--danger); color: #fff; font-size: 10.5px; font-weight: 900; display: inline-flex; align-items: center; justify-content: center; }
    .row-cnt { position: static; background: var(--french-online); color: #051824; }

    .inp, select { width: 100%; background: var(--surface-2); color: var(--text); border: 1px solid var(--border); border-radius: 14px; padding: 11px 13px; font-family: var(--font); font-size: 14.5px; outline: none; }
    .inp:focus, select:focus { border-color: var(--accent); }
    .btn { border: none; border-radius: 12px; padding: 9px 12px; font-weight: 800; font-family: var(--font); font-size: 12.5px; cursor: pointer; touch-action: manipulation; display: inline-flex; align-items: center; justify-content: center; gap: 5px; white-space: nowrap; }
    .btn.pri { background: linear-gradient(145deg, #e5c69b, #b68349); color: #16130e; }
    .btn.sec { background: var(--surface-2); color: var(--accent); border: 1px solid var(--border); }
    .btn.ok { background: linear-gradient(145deg, #22c55e, #15803d); color: #fff; }
    .btn.danger { background: linear-gradient(145deg, #ef4444, #b91c1c); color: #fff; }
    .btn.mini { padding: 6px 10px; font-size: 11.5px; border-radius: 10px; }
    .grid2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    @media (max-width: 520px) { .grid2.stack-sm { grid-template-columns: 1fr; } }
    .plan-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); gap: 8px; }
    .plan-card { background: var(--surface-2); border: 1px solid var(--border); border-radius: 16px; padding: 11px 13px; display: flex; flex-direction: column; gap: 4px; cursor: pointer; }
    .plan-card.selected { border-color: var(--accent); background: var(--accent-soft); }
    .row { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; }

    .market-ticker-wrap { position: relative; overflow: hidden; border: 1px solid var(--border); border-radius: 14px; background: var(--surface-2); padding: 8px 0; }
    .market-ticker-track { display: inline-flex; align-items: center; gap: 18px; white-space: nowrap; will-change: transform; animation: tickerScroll 26s linear infinite; padding-inline: 12px; }
    .ticker-item { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 800; }
    .ticker-up { color: #22c55e; } .ticker-down { color: #ef4444; }
    @keyframes tickerScroll { 0% { transform: translateX(0); } 100% { transform: translateX(50%); } }
    html[dir="ltr"] .market-ticker-track { animation-name: tickerScrollLtr; }
    @keyframes tickerScrollLtr { 0% { transform: translateX(0); } 100% { transform: translateX(-50%); } }

    .target-card { background: var(--surface-2); border: 1px solid var(--border); border-radius: 16px; padding: 12px 14px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .dial-display-box { background: var(--bg); border: 1px solid var(--border); border-radius: 16px; padding: 10px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .dial-input-free { flex: 1; background: transparent; border: none; color: var(--accent); font-family: var(--font); font-size: 20px; font-weight: 900; letter-spacing: 1px; outline: none; }
    .quick-strip { display: flex; gap: 8px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: none; }
    .quick-chip { flex-shrink: 0; display: flex; align-items: center; gap: 7px; padding: 7px 12px; border-radius: 999px; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); font-family: var(--font); font-size: 12.5px; font-weight: 800; cursor: pointer; }
    .quick-chip.active { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
    .keypad { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; }
    .key { height: 46px; border-radius: 14px; border: 1px solid rgba(229, 198, 155, 0.35); background: var(--surface-2); color: var(--text); font-size: 19px; font-weight: 900; cursor: pointer; }

    .step-badge { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 800; color: var(--accent); background: var(--accent-soft); border: 1px solid var(--border); border-radius: 999px; padding: 3px 10px; width: fit-content; }
    details.opt-box { background: var(--surface-2); border: 1px solid var(--border); border-radius: 12px; padding: 8px 10px; }
    details.opt-box summary { cursor: pointer; font-size: 12.5px; font-weight: 700; color: var(--muted); list-style: none; }
    .voucher-box { background: var(--bg); border: 1px dashed var(--accent); border-radius: 14px; padding: 12px; display: flex; flex-direction: column; gap: 6px; }
    .voucher-code { font-size: 19px; font-weight: 900; color: var(--accent); letter-spacing: 1px; }
    .otp-box { background: var(--surface-2); border: 1.5px solid var(--accent); border-radius: 14px; padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
    .otp-code-big { font-size: 24px; font-weight: 900; letter-spacing: 4px; color: var(--accent); text-align: center; background: var(--bg); border: 1px dashed var(--accent); border-radius: 10px; padding: 8px 12px; }
    .auth-banner { background: rgba(217,75,75,0.1); border: 1px solid rgba(217,75,75,0.34); color: #e06666; border-radius: 12px; padding: 9px 12px; font-size: 12.5px; font-weight: 700; display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
    .faq-item { background: var(--surface-2); border: 1px solid var(--border); border-radius: 12px; padding: 10px 12px; }
    .faq-item strong { display: block; color: var(--accent); font-size: 13px; margin-bottom: 3px; }
    .num-strip { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none; }
    .num-chip { flex-shrink: 0; border-radius: 999px; padding: 6px 12px; font-size: 12.5px; font-weight: 800; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); cursor: pointer; }
    .num-chip.active { background: linear-gradient(145deg, #e5c69b, #b68349); color: #16130e; border-color: transparent; }

    .switch { position: relative; width: 46px; height: 26px; border-radius: 999px; background: var(--surface-3); border: 1px solid var(--border); cursor: pointer; flex-shrink: 0; }
    .switch.on { background: var(--french-online); border-color: transparent; }
    .switch::after { content: ""; position: absolute; top: 2px; inset-inline-start: 2px; width: 20px; height: 20px; border-radius: 50%; background: #fff; transition: transform .16s; }
    .switch.on::after { transform: translateX(-20px); }
    html[dir="ltr"] .switch.on::after { transform: translateX(20px); }
    .wa-call-pill { display: inline-flex; align-items: center; border-radius: 999px; overflow: hidden; background: var(--surface-2); border: 1px solid var(--border); flex-shrink: 0; }
    .wa-call-pill button { border: none; background: transparent; color: var(--text); padding: 7px 10px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .wa-call-pill button + button { border-inline-start: 1px solid var(--border); }

    .thread-search { display: none; gap: 6px; margin-bottom: 6px; }
    .thread-search.open { display: flex; }
    .chat-box { position: relative; background: var(--chat-bg); padding: 12px 4px 18px; min-height: calc(100dvh - 196px); display: flex; flex-direction: column; gap: 9px; overflow-y: auto; overscroll-behavior-y: contain; touch-action: pan-y; -webkit-overflow-scrolling: touch; contain: layout style; }
    .chat-box::before { content: ""; position: fixed; inset: 70px 0 64px 0; pointer-events: none; z-index: 0; opacity: 0; }
    body.in-thread.bg-arabesque .chat-box::before { opacity: 1; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'%3E%3Cg fill='none' stroke='rgba(214,174,122,0.085)' stroke-width='1.1'%3E%3Cpath d='M48 8 L60 36 L88 48 L60 60 L48 88 L36 60 L8 48 L36 36 Z'/%3E%3Ccircle cx='48' cy='48' r='11'/%3E%3C/g%3E%3C/svg%3E"); background-size: 96px 96px; }
    body.in-thread.bg-dots .chat-box::before { opacity: 1; background-image: radial-gradient(var(--pattern-dot) 1.25px, transparent 1.25px); background-size: 20px 20px; }
    .chat-box > * { position: relative; z-index: 1; }
    .date-chip { align-self: center; margin: 6px 0; padding: 3px 12px; border-radius: 10px; background: var(--surface); color: var(--muted); font-size: 11.5px; font-weight: 700; }
    .msg { width: fit-content; max-width: 88%; display: flex; flex-direction: column; }
    .msg.out { align-self: flex-start; }
    .msg.in { align-self: flex-end; }
    html[dir="ltr"] .msg.out { align-self: flex-end; }
    html[dir="ltr"] .msg.in { align-self: flex-start; }

    .bubble { position: relative; display: inline-flex; flex-direction: column; gap: 4px; min-width: 96px; max-width: 100%; padding: 9px 13px 8px; border-radius: 16px; font-size: 15px; line-height: 1.55; white-space: pre-wrap; word-break: break-word; box-shadow: var(--bubble-shadow); cursor: pointer; }
    .msg.out .bubble { background: var(--wa-out); border: 1px solid var(--wa-out-border); border-start-start-radius: 5px; }
    .msg.in .bubble { background: var(--wa-in); border: 1px solid var(--wa-in-border); border-start-end-radius: 5px; }
    .msg.is-audio .bubble { padding: 7px 10px 6px; border-radius: 18px; min-width: 248px; max-width: min(330px, 86vw); }
    .msg-e2e-text { font-weight: 500; }

    .profile-hero { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 20px 16px 16px; text-align: center; }
    .profile-avatar-xl { width: 92px; height: 92px; border-radius: 50%; background: linear-gradient(145deg, #e5c69b, #9b6c38); color: #16130e; font-size: 38px; font-weight: 900; display: grid; place-items: center; }
    .profile-actions { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; padding: 0 12px 14px; width: 100%; }
    .profile-act-btn { background: var(--surface-2); border: 1px solid var(--border); border-radius: 14px; padding: 11px 6px; display: flex; flex-direction: column; align-items: center; gap: 4px; color: var(--accent); font-family: var(--font); font-size: 11.5px; font-weight: 800; cursor: pointer; }
    .reply-quote { background: rgba(0,0,0,0.12); border-inline-start: 3px solid var(--accent); border-radius: 7px; padding: 4px 8px; margin-bottom: 2px; font-size: 11.5px; opacity: 0.92; }
    .reply-banner { max-width: 900px; margin: 0 auto 6px; display: flex; align-items: center; justify-content: space-between; gap: 8px; background: var(--surface-2); border-inline-start: 3px solid var(--accent); border-radius: 10px; padding: 6px 10px; font-size: 12.5px; }
    .reactions { display: inline-flex; gap: 4px; margin-top: 2px; font-size: 12px; }
    .msg-sheet { position: fixed; left: 12px; right: 12px; bottom: calc(92px + env(safe-area-inset-bottom, 0px) + var(--kb-offset)); z-index: 105; max-width: 420px; margin: 0 auto; background: var(--surface); border: 1px solid var(--border); border-radius: 18px; padding: 10px; display: none; flex-direction: column; gap: 6px; box-shadow: 0 10px 28px rgba(0,0,0,0.45); }
    .msg-sheet.open { display: flex; }

    .vn-box { display: flex; align-items: center; gap: 10px; width: 100%; min-width: 236px; max-width: 316px; padding: 4px 8px; border-radius: 999px; background: rgba(255,255,255,0.05); border: 1px solid var(--border); }
    body.light .vn-box { background: rgba(17,27,33,0.04); }
    .vn-play { width: 36px; height: 36px; border-radius: 999px; border: none; cursor: pointer; flex-shrink: 0; background: var(--ok); color: #fff; font-weight: 900; display: grid; place-items: center; }
    .vn-track-wrap { flex: 1; display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .vn-bars { display: flex; align-items: center; gap: 2px; height: 20px; }
    .vn-bars span { flex: 1; border-radius: 999px; background: currentColor; opacity: 0.35; }
    .vn-bars span.on { opacity: 0.98; }
    .vn-avatar-wrap { position: relative; width: 32px; height: 32px; flex-shrink: 0; }
    .vn-avatar { width: 32px; height: 32px; border-radius: 50%; background: linear-gradient(145deg, #e5c69b, #9b6c38); color: #16130e; display: grid; place-items: center; font-weight: 900; font-size: 12.5px; }
    .vn-mic-badge { position: absolute; bottom: -2px; inset-inline-start: -2px; width: 15px; height: 15px; border-radius: 50%; background: var(--french-online); color: #051824; display: grid; place-items: center; border: 2px solid var(--wa-in); }
    .msg.out .vn-mic-badge { border-color: var(--wa-out); }

    .call-card { display: flex; flex-direction: column; gap: 6px; min-width: 195px; }
    .call-card-top { display: flex; align-items: center; gap: 8px; }
    .call-card-ico { width: 32px; height: 32px; border-radius: 50%; background: rgba(217,75,75,0.18); color: #e06666; display: grid; place-items: center; }
    .call-card-btn { width: 100%; border: 1px solid var(--border); border-radius: 999px; background: rgba(127,127,127,0.08); color: var(--text); padding: 6px 10px; font-family: var(--font); font-size: 12px; font-weight: 800; cursor: pointer; }
    .msg-meta { display: inline-flex; align-items: center; justify-content: flex-end; gap: 4px; font-size: 10.5px; color: var(--bubble-meta); margin-top: 1px; align-self: flex-end; }
    .tick-ok { color: var(--french-online); font-weight: 900; } .tick-q { color: var(--accent); font-weight: 800; }
    .media-img { max-width: min(260px, 68vw); max-height: 300px; border-radius: 12px; margin-top: 2px; display: block; object-fit: contain; }
    .media-vid { max-width: min(260px, 68vw); max-height: 260px; border-radius: 12px; margin-top: 2px; display: block; background: #000; }
    .file-link { display: inline-flex; align-items: center; gap: 6px; margin-top: 3px; padding: 6px 9px; border-radius: 8px; background: rgba(127,127,127,0.14); color: inherit; text-decoration: none; font-size: 12.5px; font-weight: 700; }
    .vo-locked-card { display: inline-flex; align-items: center; gap: 8px; padding: 4px 2px; font-size: 12.5px; font-weight: 800; color: var(--accent); }
    .typing-bar { font-size: 12px; color: var(--french-online); padding: 0 6px; min-height: 16px; position: relative; z-index: 1; font-weight: 700; }
    .rec-pill { display: inline-flex; align-items: center; gap: 6px; color: #f87171; font-size: 13.5px; font-weight: 800; padding: 0 4px; white-space: nowrap; }
    .rec-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--danger); animation: pulse 1s infinite; }
    .rec-wave { display: inline-flex; align-items: center; gap: 2px; height: 18px; width: 90px; }
    .rec-wave span { flex: 1; border-radius: 999px; background: var(--french-online); height: 6px; }

    .search-bar { position: fixed; left: 0; right: 0; bottom: calc(var(--dock-h) + 8px + env(safe-area-inset-bottom, 0px) + var(--kb-offset)); z-index: 36; padding: 6px 12px; display: none; }
    .search-bar.active { display: block; }
    body.has-both .search-bar { bottom: calc(var(--dock-h) + 52px + env(safe-area-inset-bottom, 0px) + var(--kb-offset)); }
    .search-in { max-width: 900px; margin: 0 auto; display: flex; align-items: center; gap: 8px; background: var(--surface); border: 1px solid var(--border); border-radius: 999px; padding: 0 14px; }
    .search-in input { flex: 1; background: transparent; border: none; color: var(--text); padding: 9px 4px; outline: none; font-family: var(--font); }

    .composer { position: fixed; left: 0; right: 0; bottom: calc(env(safe-area-inset-bottom, 0px) + var(--kb-offset)); z-index: 75; background: var(--chat-bg); padding: 6px 10px calc(8px + env(safe-area-inset-bottom, 0px)); display: none; border-top: 1px solid rgba(214, 174, 122, 0.12); }
    .composer.active { display: block; }
    .composer-in { max-width: 900px; margin: 0 auto; display: flex; align-items: flex-end; gap: 8px; }
    .wa-rect { flex: 1; display: flex; align-items: flex-end; gap: 4px; background: var(--surface); border: 1px solid var(--border); border-radius: 26px; padding: 6px 10px; min-height: 50px; }
    .wa-plus-btn, .wa-pill-ico { width: 38px; height: 38px; border-radius: 50%; border: none; cursor: pointer; flex-shrink: 0; background: transparent; color: var(--muted); display: grid; place-items: center; }
    .msg-inp { flex: 1; background: transparent; border: none; color: var(--text); font-family: var(--font); font-size: 15px; line-height: 1.45; resize: none; min-height: 28px; max-height: 130px; overflow-y: auto; padding: 4px; outline: none; }
    .wa-action-fab { width: 50px; height: 50px; border-radius: 50%; border: none; cursor: pointer; flex-shrink: 0; background: var(--ok); color: #fff; display: grid; place-items: center; }
    .wa-action-fab.send-mode { background: linear-gradient(145deg, #e5c69b, #b68349); color: #16130e; }
    .wa-action-fab.rec { background: var(--danger); animation: pulse 1s infinite; }
    .voice-bar { max-width: 900px; margin: 0 auto; display: none; align-items: center; justify-content: space-between; gap: 8px; background: var(--surface); border: 1px solid var(--french-online); border-radius: 28px; padding: 7px 12px; min-height: 54px; }
    .voice-bar.active { display: flex; }
    .voice-bar-btn { width: 40px; height: 40px; border-radius: 50%; border: 1px solid var(--border); background: var(--surface-2); color: var(--text); cursor: pointer; display: grid; place-items: center; flex-shrink: 0; font-weight: 800; }
    .voice-bar-btn.del { color: #f87171; border-color: rgba(220, 38, 38, 0.35); }
    .voice-bar-btn.send { background: var(--ok); color: #fff; border-color: transparent; }
    .ai-composer-rect { display: flex; align-items: flex-end; gap: 8px; background: var(--surface-2); border: 1px solid var(--border); border-radius: 22px; padding: 8px 10px; margin-top: 4px; }
    .ai-composer-rect textarea { flex: 1; background: transparent; border: none; color: var(--text); font-family: var(--font); font-size: 14.5px; line-height: 1.48; resize: none; min-height: 28px; max-height: 120px; outline: none; padding: 2px; }

    .radio-bar { position: fixed; left: 0; right: 0; bottom: calc(var(--dock-h) + 8px + env(safe-area-inset-bottom, 0px) + var(--kb-offset)); z-index: 35; background: var(--surface-2); border-top: 1px solid var(--border); padding: 7px 12px; display: none; }
    .radio-bar.active { display: block; }
    .radio-live-box { background: radial-gradient(circle at top, rgba(214, 174, 122, 0.14), var(--surface-2) 70%); border: 1px solid var(--border); border-radius: 18px; padding: 16px; display: flex; flex-direction: column; gap: 12px; }
    .radio-controls { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
    .radio-btn-live { padding: 14px; border-radius: 15px; font-size: 15px; font-weight: 900; }

    .sheet { position: fixed; left: 0; right: 0; bottom: calc(78px + env(safe-area-inset-bottom, 0px) + var(--kb-offset)); z-index: 106; background: var(--surface); border-top: 1px solid var(--border); border-radius: 20px 20px 0 0; padding: 14px; display: none; }
    .sheet.open { display: block; }
    .sheet-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 10px; }
    .sheet-btn { background: var(--surface-2); border: 1px solid var(--border); border-radius: 14px; padding: 10px 4px; display: flex; flex-direction: column; align-items: center; gap: 4px; color: var(--accent); font-weight: 700; font-size: 11.5px; cursor: pointer; }

    .dock { position: fixed; left: 8px; right: 8px; bottom: calc(8px + env(safe-area-inset-bottom, 0px)); z-index: 80; max-width: 920px; margin: 0 auto; background: var(--surface); border: 1px solid var(--border); border-radius: 26px; padding: 6px; contain: layout style; }
    .dock.hidden { display: none; }
    .dock-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 4px; }
    .tab-btn { position: relative; border: none; background: transparent; color: var(--muted); border-radius: 20px; padding: 10px 2px; min-height: 62px; cursor: pointer; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; font-family: var(--font); font-size: 12px; font-weight: 800; }
    .tab-btn .tab-ic { font-size: 20px; line-height: 1.05; }
    .tab-btn.active { color: var(--accent); background: var(--accent-soft); }

    .call-overlay { position: fixed; inset: 0; z-index: 102; background: radial-gradient(circle at 50% 25%, #16323a 0%, #091015 76%); display: none; flex-direction: column; justify-content: space-between; padding: max(22px, env(safe-area-inset-top)) 20px max(26px, env(safe-area-inset-bottom)); color: #fff; }
    .call-overlay.active { display: flex; }
    .call-top-bar { display: flex; align-items: center; justify-content: space-between; }
    .call-center { display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center; }
    .call-avatar-lg { width: 118px; height: 118px; border-radius: 50%; background: #263945; border: 2.5px solid var(--french-online); display: grid; place-items: center; font-size: 44px; }
    .call-controls-panel { background: rgba(24, 34, 41, 0.94); border: 1px solid rgba(255,255,255,0.12); border-radius: 26px; padding: 16px; display: flex; flex-direction: column; gap: 14px; }
    .call-grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
    .call-tile { border: none; border-radius: 16px; background: rgba(255,255,255,0.08); color: #fff; padding: 12px 6px; display: flex; flex-direction: column; align-items: center; gap: 4px; font-family: var(--font); font-size: 11.5px; font-weight: 700; cursor: pointer; }
    .call-tile.on { background: #fff; color: #0b141a; }
    .call-hangup-row { display: flex; justify-content: center; }
    .call-hangup-btn { width: 64px; height: 64px; border-radius: 50%; border: none; cursor: pointer; background: var(--danger); color: #fff; display: grid; place-items: center; }
    .video-stage-full { position: relative; width: 100%; flex: 1; margin: 12px 0; border-radius: 22px; overflow: hidden; background: #05080f; border: 1px solid var(--border); }
    video.remote-main { width: 100%; height: 100%; object-fit: cover; display: block; }
    video.local-pip { position: absolute; bottom: 14px; inset-inline-end: 14px; width: 104px; aspect-ratio: 9 / 16; border-radius: 14px; object-fit: cover; border: 2px solid var(--french-online); }
    .sanad-call-diag { margin-top: 8px; padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 700; background: rgba(15, 23, 42, 0.88); border: 1px solid rgba(148, 163, 184, 0.35); color: #e2e8f0; display: inline-flex; align-items: center; gap: 6px; }

    .call-pill-float { position: fixed; top: 76px; left: 50%; transform: translateX(-50%); z-index: 95; background: var(--french-online); color: #051824; border-radius: 999px; padding: 6px 14px; font-size: 12.5px; font-weight: 900; display: none; align-items: center; gap: 8px; cursor: pointer; }
    .call-pill-float.show { display: inline-flex; }

    .incoming-ring { position: fixed; inset: 0; z-index: 105; background: rgba(7, 11, 15, 0.95); display: none; flex-direction: column; align-items: center; justify-content: center; gap: 18px; padding: 24px; text-align: center; color: #fff; }
    .incoming-ring.active { display: flex; }
    .ring-pulse { width: 94px; height: 94px; border-radius: 50%; background: rgba(56, 189, 248, 0.16); border: 2.5px solid var(--french-online); display: grid; place-items: center; font-size: 38px; animation: pulse 1.2s infinite; }
    @keyframes pulse { 0% { transform: scale(1); } 50% { transform: scale(1.06); } 100% { transform: scale(1); } }
    .overlay-screen { position: fixed; inset: 0; z-index: 98; background: #090c10; display: none; align-items: center; justify-content: center; padding: 20px; flex-direction: column; gap: 14px; text-align: center; color: #fff; }
    .overlay-screen.active { display: flex; }
    .confirm-modal { position: fixed; inset: 0; z-index: 115; background: rgba(0,0,0,0.68); display: none; align-items: center; justify-content: center; padding: 18px; }
    .confirm-modal.open { display: flex; }

    .notif-toast { position: fixed; top: 78px; left: 12px; right: 12px; max-width: 520px; margin: 0 auto; z-index: 125; background: var(--surface-3); border: 1px solid var(--french-online); border-radius: 18px; padding: 11px 14px; display: none; align-items: center; justify-content: space-between; gap: 10px; cursor: pointer; }
    .notif-toast.show { display: flex; }
    .toast { position: fixed; top: 78px; left: 50%; transform: translateX(-50%); background: var(--surface-3); color: var(--accent); border: 1px solid var(--border); border-radius: 999px; padding: 8px 18px; font-size: 13px; font-weight: 700; z-index: 120; display: none; max-width: 92vw; text-align: center; }
  </style>
</head>
<body>
  <header class="hdr">
    <div class="brand">
      <div id="hdrBackHost"></div>
      <div class="mark-wrap">
        <div class="mark" id="hdrAvatar">س</div>
        <span class="mark-badge" id="hdrBadge">SANAD</span>
      </div>
      <div class="brand-info" id="hdrInfo">
        <span class="brand-app-tag" id="hdrAppTag">سَنَد · E2EE</span>
        <div style="display:flex;align-items:center;gap:7px;">
          <strong id="hdrTitle" class="sanad-hero-en">SANAD</strong>
          <span class="dot" id="wsDot"></span>
        </div>
        <div class="muted" id="hdrSub">E2EE · جاهز</div>
      </div>
    </div>
    <div class="row" id="hdrRight" style="flex-wrap:nowrap;"></div>
  </header>

  <div class="call-pill-float" id="callPillFloat" data-action="restore-call">
    <span>📞 مكالمة جارية</span>
    <span id="callPillTimer" class="ltr">00:00</span>
  </div>

  <div class="update-banner" id="updateBanner">
    <span id="updateBannerTxt">تحديث جاهز لـ SANAD في الخلفية</span>
    <button type="button" class="btn pri mini" id="updateBannerBtn" data-action="apply-update">تطبيق الآن</button>
  </div>

  <div class="notif-toast" id="notifToast">
    <div style="min-width:0;">
      <strong id="notifSender" style="color:var(--french-online);font-size:13px;display:block;"></strong>
      <div id="notifBody" class="muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>
    </div>
    <span class="pill ok">فتح</span>
  </div>

  <div class="toast" id="toast"></div>
  <main class="wrap" id="view"></main>

  <div class="msg-sheet" id="msgSheet">
    <div class="row" style="justify-content:center;padding:4px;">
      <button type="button" class="btn sec mini" data-react="👍">👍</button>
      <button type="button" class="btn sec mini" data-react="❤️">❤️</button>
      <button type="button" class="btn sec mini" data-react="😂">😂</button>
      <button type="button" class="btn sec mini" data-react="🙏">🙏</button>
    </div>
    <button type="button" class="btn sec mini" data-action="msg-sheet-reply">↩ رد على الرسالة</button>
    <button type="button" class="btn sec mini" data-action="msg-sheet-edit">✏️ تعديل الرسالة</button>
    <button type="button" class="btn sec mini" data-action="msg-sheet-copy">📋 نسخ النص</button>
    <button type="button" class="btn sec mini" data-action="msg-sheet-pin">📌 تثبيت الرسالة</button>
    <button type="button" class="btn danger mini" data-action="msg-sheet-delete-me">🗑 حذف من عندي فقط</button>
    <button type="button" class="btn danger mini" data-action="msg-sheet-delete-both">🗑 حذف من الطرفين</button>
  </div>

  <div class="search-bar" id="searchBar">
    <div class="search-in">
      <span>🔍</span>
      <input id="searchInp" type="search" placeholder="بحث في المحادثات أو الأسماء..." data-bind="search" />
    </div>
  </div>

  <div class="radio-bar" id="radioBar">
    <div class="row" style="max-width:900px;margin:0 auto;justify-content:space-between;">
      <strong id="radioBarName" style="color:var(--accent);font-size:13px;cursor:pointer;" data-branch="radio">راديو سند · بث مباشر</strong>
      <div class="row">
        <button type="button" class="btn ok mini" data-action="radio-play">▶</button>
        <button type="button" class="btn danger mini" data-action="radio-stop">■</button>
      </div>
    </div>
  </div>

  <div class="sheet" id="attachSheet">
    <div class="row" style="justify-content:space-between;">
      <strong style="color:var(--accent);" id="sheetTitle">مرفقات وخيارات الإرسال الآمن</strong>
      <button type="button" class="btn sec mini" data-action="close-sheet">✕</button>
    </div>
    <div class="sheet-grid">
      <button type="button" class="sheet-btn" data-pick="camera">📷<span id="pickCam">الكاميرا</span></button>
      <button type="button" class="sheet-btn" data-pick="gallery">🖼<span id="pickGal">صورة / فيديو (أصلي)</span></button>
      <button type="button" class="sheet-btn" data-pick="file">📄<span id="pickFile">ملف / مستند</span></button>
      <button type="button" class="sheet-btn" data-pick="folder">📁<span id="pickFolder">مجلد</span></button>
      <button type="button" class="sheet-btn" data-action="send-loc">📍<span id="pickLoc">الموقع</span></button>
      <button type="button" class="sheet-btn" data-action="send-card">👤<span id="pickCard">بطاقة رقم</span></button>
    </div>
    <div class="row-item" style="margin-top:10px;border:1px solid var(--border);border-radius:12px;" data-flag="e2eNext">
      <strong id="lblE2e">تشفير الرسالة (E2EE)</strong><div class="switch on" id="e2eSw"></div>
    </div>
    <div class="row-item" style="margin-top:8px;border:1px solid var(--border);border-radius:12px;" data-flag="viewOnceNext">
      <strong id="lblVo">إرسال لمرة واحدة (صورة/مقطع/نص)</strong><div class="switch" id="voSw"></div>
    </div>
    <div class="row-item" style="margin-top:8px;border:1px solid var(--border);border-radius:12px;" data-flag="silentDispatch">
      <strong id="lblSil">إرسال صامت</strong><div class="switch" id="silSw"></div>
    </div>
  </div>

  <div class="composer" id="composer">
    <div id="replyBannerHost"></div>
    <div class="voice-bar" id="voiceBar">
      <button type="button" class="voice-bar-btn del" data-action="voice-cancel" title="حذف التسجيل">🗑</button>
      <div class="row" style="flex:1;justify-content:center;gap:8px;">
        <span class="rec-pill" id="recLivePill"><span class="rec-dot"></span><span id="recClock" class="ltr">00:00</span></span>
        <div class="rec-wave" id="recWave" aria-hidden="true">
          <span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span>
        </div>
        <button type="button" class="voice-bar-btn" id="voicePauseBtn" data-action="voice-pause-toggle">❚❚</button>
        <button type="button" class="voice-bar-btn" id="voicePreviewPlayBtn" data-action="voice-preview-toggle" style="display:none;">▶</button>
      </div>
      <button type="button" class="voice-bar-btn send" data-action="voice-send-now" id="voiceSendNowBtn"></button>
    </div>
    <div class="composer-in" id="composerNormal">
      <button type="button" class="wa-plus-btn" data-action="toggle-sheet" id="waPlusBtn" style="margin-bottom:6px;background:var(--surface);border:1px solid var(--border);"></button>
      <div class="wa-rect">
        <textarea id="msgInp" class="msg-inp" rows="1" placeholder="رسالة مشفرة..."></textarea>
        <button type="button" class="wa-pill-ico" data-pick="camera" id="waCamBtn"></button>
      </div>
      <button type="button" class="wa-action-fab" id="micBtn" data-action="composer-primary"></button>
    </div>
  </div>

  <nav class="dock" id="dockNav"><div class="dock-grid" id="dock"></div></nav>

  <div class="call-overlay" id="callOverlay">
    <div class="call-top-bar">
      <button type="button" class="btn sec mini" data-action="flip-camera" style="border-radius:50%;width:42px;height:42px;padding:0;">🔄</button>
      <div style="text-align:center;">
        <span class="brand-app-tag" style="display:block;">SANAD · مكالمة مشفرة</span>
        <strong id="callOverlayName" style="font-size:18px;display:block;">SANAD</strong>
        <span id="callOverlayStatus" class="muted">جاري الاتصال...</span>
        <div class="sanad-call-diag" id="sanadCallDiag">جاري إرسال إشارة المكالمة...</div>
      </div>
      <button type="button" class="btn sec mini" data-action="minimize-call" style="border-radius:50%;width:42px;height:42px;padding:0;">⌄</button>
    </div>
    <div id="callStageHost" style="flex:1;display:flex;flex-direction:column;justify-content:center;"></div>
    <div class="call-controls-panel">
      <div class="call-grid-4">
        <button type="button" class="call-tile" id="tileSpeaker" data-action="toggle-speaker"><span id="icoSpeaker"></span><span>السماعة</span></button>
        <button type="button" class="call-tile" id="tileVideo" data-action="toggle-call-video"><span id="icoCallVid"></span><span>فيديو</span></button>
        <button type="button" class="call-tile" id="tileMute" data-action="mute-call"><span id="icoCallMic"></span><span>كتم</span></button>
        <button type="button" class="call-tile" data-action="toggle-sheet"><span>•••</span><span>المزيد</span></button>
      </div>
      <div class="call-hangup-row">
        <button type="button" class="call-hangup-btn" data-action="end-call" id="hangupBtn"></button>
      </div>
    </div>
  </div>

  <div class="incoming-ring" id="incomingRing">
    <div class="ring-pulse" id="ringIcon">📞</div>
    <span class="pill ok">SANAD · مكالمة واردة مشفرة</span>
    <strong style="font-size:1.3rem;color:var(--accent);" id="ringCallerName">مكالمة واردة</strong>
    <div class="muted ltr" id="ringCallerNum">88...</div>
    <div class="row" style="margin-top:12px;gap:14px;">
      <button type="button" class="btn ok" style="padding:12px 26px;" data-action="accept-call" id="ringAcceptBtn">قبول</button>
      <button type="button" class="btn danger" style="padding:12px 26px;" data-action="reject-call" id="ringRejectBtn">رفض</button>
    </div>
  </div>

  <div class="overlay-screen" id="driveScreen">
    <div class="sanad-hero-en" style="font-size:2rem;">SANAD DRIVE</div>
    <button type="button" class="btn ok" style="width:100%;max-width:340px;padding:16px;" data-action="radio-play">▶ تشغيل بث راديو سند</button>
    <button type="button" class="btn danger" style="width:100%;max-width:340px;padding:16px;" data-action="radio-stop">■ إيقاف راديو سند</button>
    <button type="button" class="btn sec" data-action="toggle-drive">إنهاء وضع القيادة</button>
  </div>

  <div class="overlay-screen" id="lockScreen">
    <div class="card" style="width:100%;max-width:360px;"><div class="pad">
      <strong class="sanad-hero-en">SANAD · قفل آمن</strong>
      <input id="unlockPin" type="password" class="inp ltr" placeholder="••••" style="text-align:center;" />
      <button type="button" class="btn pri" data-action="unlock-pin">فتح التطبيق</button>
    </div></div>
  </div>

  <div class="confirm-modal" id="confirmModal">
    <div class="card" style="width:100%;max-width:360px;"><div class="pad">
      <strong style="color:var(--accent);" id="confirmTitle">تأكيد الإجراء</strong>
      <div class="muted" id="confirmBody">هل أنت متأكد؟</div>
      <div class="row" style="justify-content:flex-end;margin-top:6px;">
        <button type="button" class="btn sec mini" data-action="confirm-cancel">إلغاء</button>
        <button type="button" class="btn danger mini" data-action="confirm-ok">تأكيد</button>
      </div>
    </div></div>
  </div>

  <audio id="radioAudio" crossorigin="anonymous" preload="none"></audio>
  <input id="fileInp" type="file" style="display:none;" />
  <input id="folderInp" type="file" webkitdirectory directory multiple style="display:none;" />

  <script>
    (() => {
      "use strict";
      const STORE_KEY = "sanad_global_unified_v113_merged";
      const LEGACY_KEYS = ["sanad_global_unified_v113_ready", "sanad_global_unified_v112_pro", "sanad_global_unified_v111_fixed", "sanad_global_unified_v110_fixed", "sanad_global_unified_v106_clean"];
      const PRIMARY_API = "https://my-server-t0s5.onrender.com";
      const API_BASES = location.origin && location.origin.startsWith("http")
        ? Array.from(new Set([location.origin, PRIMARY_API]))
        : [PRIMARY_API];
      const ICE = [{ urls: "stun:stun.l.google.com:19302" }, { urls: "stun:stun1.l.google.com:19302" }];
      const MAX_NUMBERS = 10;
      const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
      const SUPPORT_CODE = "88885059";
      const LEGACY_SUPPORT_CODE = "88885050";

      const SVG_CHEV_LEFT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>`;
      const SVG_CHEV_RIGHT = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>`;
      const SVG_PHONE = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.12.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.58 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
      const SVG_VIDEO = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>`;
      const SVG_MIC = `<svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>`;
      const SVG_MIC_SM = `<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>`;
      const SVG_SEND = `<svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>`;
      const SVG_STOP = `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>`;
      const SVG_PLUS = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`;
      const SVG_CAM = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>`;
      const SVG_SPEAKER = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`;

      const LANGUAGES = [
        { code: "ar", name: "العربية", dir: "rtl" }, { code: "en", name: "English", dir: "ltr" },
        { code: "fr", name: "Français", dir: "ltr" }, { code: "tr", name: "Türkçe", dir: "ltr" },
        { code: "ur", name: "اردو", dir: "rtl" }, { code: "fa", name: "فارسی", dir: "rtl" }
      ];
      const DICT = {
        ar: {
          searchPh: "بحث في المحادثات أو الأسماء...", writeMsg: "رسالة مشفرة...", sheetTitle: "مرفقات وخيارات الإرسال الآمن",
          camera: "الكاميرا", gallery: "صورة / فيديو (أصلي)", file: "ملف / مستند", folder: "مجلد", location: "الموقع", cardShare: "بطاقة رقم",
          e2e: "تشفير الرسالة (E2EE)", viewOnce: "إرسال لمرة واحدة (صورة/مقطع/نص)", silent: "إرسال صامت",
          accept: "قبول", reject: "رفض", updateAvail: "تحديث جاهز لـ SANAD في الخلفية", updateNow: "تطبيق الآن",
          recordVoiceNote: "تسجيل رسالة صوتية", blockedPeer: "هذا الطرف محظور", pendingOtp: "فعّل حسابك أولاً"
        },
        en: {
          searchPh: "Search chats or names...", writeMsg: "Encrypted message...", sheetTitle: "Attachments & Safe Send",
          camera: "Camera", gallery: "Original Media", file: "File", folder: "Folder", location: "Location", cardShare: "Number Card",
          e2e: "End-to-End Encryption (E2EE)", viewOnce: "View Once (Media/Text)", silent: "Silent Send",
          accept: "Accept", reject: "Reject", updateAvail: "SANAD update ready", updateNow: "Apply Now",
          recordVoiceNote: "Record voice note", blockedPeer: "Peer blocked", pendingOtp: "Activate account first"
        }
      };
      const tr = (k) => (DICT[S.language] || DICT.ar)[k] || DICT.ar[k] || k;

      const PLANS = [
        { id: "vip10", title: "الباقة السيادية VIP", desc: "8888 + أرقام سهلة ومميزة.", price: "$10", prefix: "8888" },
        { id: "pro5",  title: "الأعمال المتقدمة", desc: "8885 + أرقام أسهل نسبياً.", price: "$5",  prefix: "8885" },
        { id: "plus3", title: "خط موثّق 3", desc: "883 + أرقام منظمة.", price: "$3",  prefix: "883" },
        { id: "lite2", title: "الخط الذكي 2", desc: "882 + أرقام منظمة.", price: "$2",  prefix: "882" },
        { id: "base1", title: "خط البداية 1", desc: "881 + أرقام منظمة.", price: "$1",  prefix: "881" }
      ];
      const TTL_OPTIONS = [{ sec: 0, label: "إيقاف" }, { sec: 86400, label: "24 ساعة" }, { sec: 604800, label: "7 أيام" }, { sec: 7776000, label: "90 يوماً" }];
      const MARKET_TICKERS = [
        { sym: "NASDAQ", val: "19,842.5", chg: "+1.42%", up: true },
        { sym: "S&P 500", val: "6,045.1", chg: "+0.78%", up: true },
        { sym: "DOW 30", val: "43,910.0", chg: "-0.34%", up: false },
        { sym: "GOLD", val: "2,748.6", chg: "+1.15%", up: true },
        { sym: "BRENT", val: "74.92", chg: "-0.62%", up: false },
        { sym: "EUR/USD", val: "1.0842", chg: "+0.29%", up: true },
        { sym: "BTC/USD", val: "98,420", chg: "+2.64%", up: true }
      ];

      const S = {
        tab: "chats", setBranch: "root", chatView: "list", chatFilter: "all",
        search: "", threadSearch: "", threadSearchOpen: false, peerNum: SUPPORT_CODE, replyTo: null, editingId: "", selectedMsgId: "",
        callTarget: SUPPORT_CODE, callScope: "personal", dial: "", keypadOpen: false,
        wsOn: false, lastSyncTs: 0, myNum: "", myNumbers: [], issuedRegistry: [], subscriptions: [], plan: "", selectedPlanId: "vip10",
        cardForm: { fullName: "", country: "اليمن", contact: "" }, lastIssuedCard: null, redeemInput: "", ticketDraft: "",
        e2eNext: true, viewOnceNext: false, silentDispatch: false,
        recording: false, recPaused: false, recSec: 0, recPreviewUrl: "", recPreviewDur: "", recPreviewPlaying: false,
        aiListening: false, pinCode: "", lockedPeers: {}, unlockedPeers: {}, archivedByPeer: {}, pinnedByPeer: {}, pinnedMsgIds: {},
        themeMode: "auto", theme: "dark", chatBgPattern: "arabesque", fontSize: 15.5, language: "ar",
        profile: { fullName: "", country: "اليمن", email: "", phone: "", socialHandle: "", otpSent: "", otpInput: "", verified: false, securityMode: "general" },
        presenceMode: "online",
        priv: { hidePresence: false, noCopy: true, blurLeave: true, strictContacts: false, readReceipts: true, typingIndicator: true, e2eMessages: true, hideNotifPreview: false, autoLockLeave: false },
        notif: { chats: true, groups: true, sound: true, vibrate: true },
        lowBw: { mobile: false, wifi: false },
        disappearByPeer: {}, unreadByPeer: {}, typingByPeer: {}, lastActivityByPeer: {}, lastNotifPeer: "",
        contacts: [{ code: SUPPORT_CODE, name: "دعم سند المباشر", role: "الدعم الفني", tier: "vip", muted: false, blocked: false, fav: true, online: true }],
        groups: [
          { id: "grp-8801", name: "مجموعة سند الرئيسية", kind: "group", locked: false, allowCalls: true, members: [SUPPORT_CODE] },
          { id: "chn-8802", name: "قناة إعلانات سند الرسمية", kind: "channel", locked: true, allowCalls: false, members: [] }
        ],
        rooms: [{ code: "ROOM-8801", name: "غرفة العمليات المغلقة 8801", locked: true, allowCalls: false }],
        messages: [], callLogs: [], pendingQueue: [],
        aiMsgs: [{ role: "assistant", text: "SANAD AI جاهز للكتابة أو الإملاء الصوتي." }],
        aiDraft: "",
        call: { active: false, minimized: false, kind: "audio", scope: "personal", target: "", statusText: "", muted: false, speaker: true, sec: 0 },
        incomingOffer: null,
        radioEnabledInSettings: false,
        radio: { station: "sanad", sources: [PRIMARY_API + "/api/radio/stream/sanad", PRIMARY_API + "/api/radio/stream/quran", "https://ice1.somafm.com/groovesalad-128-mp3"], activeSrc: "", playing: false, status: "READY", startedAt: 0 }
      };

      let ws = null, wsKeepAlive = null, pollTimer = null, signalPollTimer = null, reconnectDelay = 1000, toastTimer = null, notifHideTimer = null;
      let rec = null, recChunks = [], recTimer = null, callTick = null, speechRec = null;
      let recStream = null, recCancelFlag = false, recStopToPreview = false, previewAudio = null;
      let audioCtx = null, analyser = null, waveFrame = null;
      let pc = null, localStream = null, remoteStream = null, ringInterval = null, typingTimer = null, confirmCb = null;
      let ecdhKeyPair = null, peerSharedKeys = new Map(), activeAudioPlayer = null, activeAudioId = "", swRegistration = null, radioRetryTimer = null;
      let renderScheduled = false, pendingScrollBottom = false;
      const seenSignalIds = new Set();
      const voTimers = new Map();
      const sysThemeMq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: light)") : null;

      const cleanDialInput = (v) => String(v || "").replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632)).replace(/[^\d+*#]/g, "");
      const clean = (v) => String(v || "").replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632)).replace(/[^\d]/g, "");
      const isGroupOrRoomId = (v) => { const s = String(v || "").trim(); return s.startsWith("grp-") || s.startsWith("chn-") || s.startsWith("ROOM-"); };
      const normPeer = (v) => { const s = String(v || "").trim(); if (isGroupOrRoomId(s)) return s; const d = clean(s); return d === LEGACY_SUPPORT_CODE ? SUPPORT_CODE : d; };
      const valid88 = (v) => /^88\d{6}$/.test(clean(v));
      const normalize88 = (v) => { const d = normPeer(v); if (!d) return ""; return d.length === 8 && d.startsWith("88") ? d : (d.startsWith("88") ? d : ("88" + d)).slice(0, 8).padEnd(8, "0"); };
      const esc = (v) => String(v ?? "").replace(/[&<>"']/g, m => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[m]));
      const formatAiText = (raw) => esc(String(raw || "").replace(/\*\*/g, "")).replace(/\n/g, "<br>");
      const safeUrl = (u) => { const s = String(u || "").trim(); return (!s || (!s.startsWith("data:image/") && !s.startsWith("data:audio/") && !s.startsWith("data:video/") && !s.startsWith("blob:") && !s.startsWith("/") && !/^https?:\/\//i.test(s))) ? "" : s; };
      const nowTime = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const fmtSec = (sec) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
      const getContact = (code) => S.contacts.find(x => normPeer(x.code) === normPeer(code)) || null;
      const contactName = (code) => S.groups.find(x => x.id === code)?.name || S.rooms.find(x => x.code === code)?.name || getContact(code)?.name || code || "SANAD";
      const isPeerOnline = (code) => normPeer(code) === normPeer(S.myNum) ? (S.wsOn && S.presenceMode === "online") : !!(getContact(code)?.online);
      const navArrowHtml = () => `<span class="chev-dot" aria-hidden="true">${SVG_CHEV_LEFT}</span>`;

      function setCallDiag(text) { const el = document.getElementById("sanadCallDiag"); if (el && text) el.textContent = text; }
      function scheduleRender(scrollToBottom = false) {
        pendingScrollBottom = pendingScrollBottom || scrollToBottom;
        if (renderScheduled) return;
        renderScheduled = true;
        requestAnimationFrame(() => { renderScheduled = false; const sb = pendingScrollBottom; pendingScrollBottom = false; render(sb); });
      }
      function touchActivity(peer, ts = Date.now()) { const p = normPeer(peer); if (!p) return; S.lastActivityByPeer[p] = Math.max(Number(S.lastActivityByPeer[p] || 0), Number(ts || Date.now())); }
      function messageBelongsToPeer(m, peer, me) {
        if (!m || m.deletedForMe) return false;
        const p = normPeer(peer); if (!p) return false;
        if (isGroupOrRoomId(p)) return m.scope === "group" && (m.to === p || m.threadId === p);
        const from = normPeer(m.from), to = normPeer(m.to);
        if (isGroupOrRoomId(m.to) || m.scope === "group") return false;
        if (m.threadId && (normPeer(m.threadId) === p || m.threadId === `${me}__${p}` || m.threadId === `${p}__${me}`)) return true;
        return (from === me && to === p) || (from === p && (!to || to === me));
      }
      function dedupeContacts() {
        const map = new Map();
        for (const c of S.contacts) {
          const code = normPeer(c.code); if (!code) continue;
          const prev = map.get(code);
          if (!prev) map.set(code, { ...c, code });
          else map.set(code, { ...prev, name: (c.name && c.name !== code) ? c.name : prev.name, fav: prev.fav || c.fav, blocked: prev.blocked || c.blocked, online: prev.online || c.online });
        }
        S.contacts = Array.from(map.values());
      }
      function applyTheme() {
        const isLight = S.themeMode === "light" || (S.themeMode === "auto" && sysThemeMq?.matches);
        S.theme = isLight ? "light" : "dark";
        document.body.classList.toggle("light", isLight);
        document.querySelector('meta[name="theme-color"]')?.setAttribute("content", isLight ? "#f4f1ea" : "#0f141a");
      }
      if (sysThemeMq?.addEventListener) sysThemeMq.addEventListener("change", () => { if (S.themeMode === "auto") { applyTheme(); renderHdr(); } });
      function applyChatBgPattern() { document.body.classList.remove("bg-arabesque", "bg-dots", "bg-none"); document.body.classList.add("bg-" + (["arabesque", "dots", "none"].includes(S.chatBgPattern) ? S.chatBgPattern : "arabesque")); }
      function ensureContactMeta(code, name = "", tier = "free") { const c = normPeer(code); if (!c) return null; let ex = getContact(c); if (!ex) { ex = { code: c, name: name || c, role: "", tier, muted: false, blocked: false, fav: false, online: false }; S.contacts.unshift(ex); } return ex; }
      function upsertContactSystematic({ code, name, role = "", fav = false, syncServer = true }) {
        const normCode = normalize88(code), cleanName = String(name || "").trim();
        if (!valid88(normCode)) return { ok: false, error: "invalid_code" };
        if (!cleanName) return { ok: false, error: "name_required" };
        const ex = getContact(normCode);
        if (ex) { ex.name = cleanName; ex.role = String(role || "").trim(); ex.fav = Boolean(fav); }
        else S.contacts.unshift({ code: normCode, name: cleanName, role: String(role || "").trim(), tier: "verified", muted: false, blocked: false, fav: Boolean(fav), online: false });
        dedupeContacts(); S.callTarget = normCode; save();
        if (syncServer) apiPost("/api/contacts/upsert", { sanadCode: normCode, name: cleanName, plan: role || "SANAD" }, true);
        return { ok: true, code: normCode, name: cleanName };
      }
      function downloadContactVcf(code) {
        const c = getContact(code), name = c?.name || code || "SANAD", phone = normPeer(code) || code;
        const vcf = ["BEGIN:VCARD","VERSION:3.0",`FN:${name}`,`TEL;TYPE=CELL:${phone}`,`NOTE:SANAD ID ${phone}`,"END:VCARD"].join("\r\n");
        const url = URL.createObjectURL(new Blob([vcf], { type: "text/vcard;charset=utf-8" }));
        const a = document.createElement("a"); a.href = url; a.download = `${name.replace(/\s+/g, "_")}_${phone}.vcf`;
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
        toast("تم تجهيز بطاقة جهة الاتصال (.vcf)");
      }
      function groupCallLogs(logs) {
        const out = [];
        for (const item of logs) { const prev = out[out.length - 1]; if (prev && prev.peer === item.peer && prev.kind === item.kind && prev.scope === item.scope) prev.count = (prev.count || 1) + 1; else out.push({ ...item, count: 1 }); }
        return out;
      }
      function toast(msg) { const el = document.getElementById("toast"); el.textContent = msg; el.style.display = "block"; clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.style.display = "none"; }, 2200); }
      function closeMsgSheet() { S.selectedMsgId = ""; document.getElementById("msgSheet")?.classList.remove("open"); }
      function askConfirm(title, body, cb) { confirmCb = cb; document.getElementById("confirmTitle").textContent = title; document.getElementById("confirmBody").textContent = body; document.getElementById("confirmModal").classList.add("open"); }
      function closeConfirm(run = false) { document.getElementById("confirmModal").classList.remove("open"); const fn = confirmCb; confirmCb = null; if (run && typeof fn === "function") fn(); }
      function getTotalUnread() { return Object.entries(S.unreadByPeer || {}).reduce((a, [k, b]) => S.archivedByPeer?.[k] ? a : a + Number(b || 0), 0); }
      function syncAppBadge() { const t = getTotalUnread(); document.title = t > 0 ? `(${t}) SANAD | سَنَد` : "SANAD | سَنَد العالمي"; if (navigator.setAppBadge) { if (t > 0) navigator.setAppBadge(t).catch(() => {}); else if (navigator.clearAppBadge) navigator.clearAppBadge().catch(() => {}); } }
      function showInAppNotification(fromCode, text) {
        const sender = contactName(fromCode), body = S.priv.hideNotifPreview ? "•••" : (text || "رسالة جديدة");
        S.lastNotifPeer = normPeer(fromCode); const nt = document.getElementById("notifToast");
        document.getElementById("notifSender").textContent = sender; document.getElementById("notifBody").textContent = body; nt.classList.add("show");
        clearTimeout(notifHideTimer); notifHideTimer = setTimeout(() => nt.classList.remove("show"), 4000);
        if ("Notification" in window && Notification.permission === "granted" && document.visibilityState !== "visible") { try { new Notification(`SANAD · ${sender}`, { body, tag: "sanad-" + normPeer(fromCode) }); } catch (_) {} }
      }
      function autoResizeTextarea(el) { if (!el) return; el.style.height = "auto"; el.style.height = Math.min(130, Math.max(28, el.scrollHeight)) + "px"; }
      function updateDockHeight() { const dock = document.getElementById("dockNav"); if (dock && !dock.classList.contains("hidden")) document.documentElement.style.setProperty("--dock-h", Math.ceil(dock.getBoundingClientRect().height + 12) + "px"); }

      function openIdb() { return new Promise((resolve) => { if (!("indexedDB" in window)) return resolve(null); try { const r = indexedDB.open("sanad_vault_db", 1); r.onupgradeneeded = () => r.result.createObjectStore("state"); r.onsuccess = () => resolve(r.result); r.onerror = () => resolve(null); } catch (_) { resolve(null); } }); }
      async function saveIdbSnapshot(payload) { const db = await openIdb(); if (!db) return; try { db.transaction("state", "readwrite").objectStore("state").put(payload, "snapshot"); } catch (_) {} }
      async function loadIdbSnapshot() { const db = await openIdb(); if (!db) return null; return new Promise((resolve) => { try { const r = db.transaction("state", "readonly").objectStore("state").get("snapshot"); r.onsuccess = () => resolve(r.result || null); r.onerror = () => resolve(null); } catch (_) { resolve(null); } }); }
      function pruneExpiredMessages() { const now = Date.now(), b = S.messages.length; S.messages = S.messages.filter(m => !m.expiresAt || m.expiresAt > now); if (S.messages.length !== b) save(); }
      function buildSnapshot() {
        return { myNum: S.myNum, myNumbers: S.myNumbers, issuedRegistry: S.issuedRegistry, subscriptions: S.subscriptions, plan: S.plan || S.selectedPlanId, selectedPlanId: S.selectedPlanId, cardForm: S.cardForm, lastIssuedCard: S.lastIssuedCard, presenceMode: S.presenceMode, pinCode: S.pinCode, lockedPeers: S.lockedPeers, archivedByPeer: S.archivedByPeer, pinnedByPeer: S.pinnedByPeer, pinnedMsgIds: S.pinnedMsgIds, lastActivityByPeer: S.lastActivityByPeer, lastSyncTs: S.lastSyncTs, themeMode: S.themeMode, theme: S.theme, chatBgPattern: S.chatBgPattern, fontSize: S.fontSize, language: S.language, profile: S.profile, priv: S.priv, notif: S.notif, lowBw: S.lowBw, disappearByPeer: S.disappearByPeer, unreadByPeer: S.unreadByPeer, contacts: S.contacts, groups: S.groups, rooms: S.rooms, messages: S.messages.slice(-800), callLogs: S.callLogs.slice(-150), pendingQueue: S.pendingQueue.slice(-300), aiMsgs: S.aiMsgs.slice(-60), callTarget: S.callTarget, radioEnabledInSettings: S.radioEnabledInSettings, radio: { station: S.radio.station, sources: S.radio.sources, activeSrc: S.radio.activeSrc } };
      }
      function save() { const snap = buildSnapshot(); try { localStorage.setItem(STORE_KEY, JSON.stringify({ ...snap, messages: snap.messages.slice(-180) })); } catch (_) {} saveIdbSnapshot(snap); }

      function applyLang() {
        const meta = LANGUAGES.find(x => x.code === S.language) || LANGUAGES[0];
        document.documentElement.lang = meta.code; document.documentElement.dir = meta.dir;
        const sInp = document.getElementById("searchInp"); if (sInp) sInp.placeholder = tr("searchPh");
        const mInp = document.getElementById("msgInp"); if (mInp) mInp.placeholder = tr("writeMsg");
        const st = document.getElementById("sheetTitle"); if (st) st.textContent = tr("sheetTitle");
        const mapTxt = { pickCam: "camera", pickGal: "gallery", pickFile: "file", pickFolder: "folder", pickLoc: "location", pickCard: "cardShare", lblE2e: "e2e", lblVo: "viewOnce", lblSil: "silent", ringAcceptBtn: "accept", ringRejectBtn: "reject", updateBannerTxt: "updateAvail", updateBannerBtn: "updateNow" };
        for (const [id, k] of Object.entries(mapTxt)) { const el = document.getElementById(id); if (el) el.textContent = tr(k); }
        document.getElementById("waPlusBtn").innerHTML = SVG_PLUS; document.getElementById("waCamBtn").innerHTML = SVG_CAM;
        document.getElementById("voiceSendNowBtn").innerHTML = SVG_SEND; document.getElementById("icoSpeaker").innerHTML = SVG_SPEAKER;
        document.getElementById("icoCallVid").innerHTML = SVG_VIDEO; document.getElementById("icoCallMic").innerHTML = SVG_MIC;
        document.getElementById("hangupBtn").innerHTML = SVG_PHONE; syncComposerActionBtn();
      }

      async function load() {
        try {
          let d = await loadIdbSnapshot();
          if (!d) { let raw = localStorage.getItem(STORE_KEY); if (!raw) for (const k of LEGACY_KEYS) { const v = localStorage.getItem(k); if (v) { raw = v; break; } } d = raw ? JSON.parse(raw) : null; }
          if (d) {
            Object.assign(S, d); S.profile = { ...S.profile, ...(d.profile || {}) }; S.cardForm = { ...S.cardForm, ...(d.cardForm || {}) };
            S.priv = { ...S.priv, ...(d.priv || {}) }; S.notif = { ...S.notif, ...(d.notif || {}) }; S.lowBw = { ...S.lowBw, ...(d.lowBw || {}) };
            if (!d.themeMode && d.theme) S.themeMode = d.theme; if (!d.selectedPlanId && d.plan) S.selectedPlanId = d.plan;
            S.unlockedPeers = {}; S.typingByPeer = {}; S.replyTo = null; S.editingId = ""; S.selectedMsgId = ""; S.recording = false; S.recPaused = false; S.recPreviewUrl = ""; S.recPreviewPlaying = false; S.incomingOffer = null;
            if (d.radio) S.radio = { ...S.radio, ...d.radio, playing: false, status: "READY", startedAt: 0 };
          }
        } catch (_) {}
        if (!Array.isArray(S.messages)) S.messages = []; if (!Array.isArray(S.contacts)) S.contacts = []; if (!Array.isArray(S.groups)) S.groups = []; if (!Array.isArray(S.rooms)) S.rooms = [];
        if (S.myNum) S.myNum = normalize88(S.myNum);
        S.myNumbers = (Array.isArray(S.myNumbers) ? S.myNumbers : []).map(n => ({ ...n, code: normalize88(n.code) })).filter(n => valid88(n.code));
        S.issuedRegistry = Array.from(new Set((Array.isArray(S.issuedRegistry) ? S.issuedRegistry : []).map(normalize88).filter(valid88)));
        dedupeContacts();
        if (!S.contacts.some(c => c.code === SUPPORT_CODE)) S.contacts.unshift({ code: SUPPORT_CODE, name: "دعم سند المباشر", role: "الدعم الفني", tier: "vip", muted: false, blocked: false, fav: true, online: true });
        if (S.myNum && !S.myNumbers.some(n => n.code === S.myNum)) S.myNumbers.push({ code: S.myNum, planId: S.selectedPlanId || "vip10", label: "VIP", price: "$10" });
        if (S.myNum && !S.profile.verified) S.profile.verified = true;
        if (!S.callTarget || !getContact(S.callTarget)) S.callTarget = S.contacts[0]?.code || SUPPORT_CODE;
        for (const m of S.messages) { const peer = isGroupOrRoomId(m.to) ? m.to : (normPeer(m.from) === normPeer(S.myNum) ? normPeer(m.to) : normPeer(m.from)); if (peer) touchActivity(peer, m.ts || Date.now()); }
        applyLang(); applyTheme(); applyChatBgPattern(); syncAppBadge();
        document.body.classList.toggle("no-copy", !!S.priv.noCopy); document.documentElement.style.setProperty("--fs", (S.fontSize || 15.5) + "px");
        if (S.pinCode) document.getElementById("lockScreen").classList.add("active"); pruneExpiredMessages();
      }

      function issueUnique88(planId = "vip10") {
        const pl = PLANS.find(x => x.id === planId) || PLANS[0];
        const used = new Set([...S.issuedRegistry, ...S.myNumbers.map(n => n.code), ...S.contacts.map(c => c.code), SUPPORT_CODE]);
        const vipEasy = ["2020", "5050", "8080", "1010", "7777", "9999", "1212", "3030", "4040", "6060", "2026", "1122"];
        const proEasy = ["1000", "2000", "5000", "7700", "8800", "1234", "2468", "3344", "5566"];
        let code = "";
        if (pl.id === "vip10") for (const tail of vipEasy) { const cand = "8888" + tail; if (!used.has(cand)) { code = cand; break; } }
        else if (pl.id === "pro5") for (const tail of proEasy) { const cand = "8885" + tail; if (!used.has(cand)) { code = cand; break; } }
        for (let g = 0; (!code || used.has(code)) && g < 400; g++) {
          const need = Math.max(1, 8 - pl.prefix.length);
          const rand = String(Math.floor(Math.random() * Math.pow(10, need))).padStart(need, "0");
          code = (pl.prefix + rand).slice(0, 8);
        }
        if (used.has(code)) code = (pl.prefix + String(Date.now()).slice(-5)).slice(0, 8);
        S.issuedRegistry.push(code); return code;
      }
      function registerOwnedNumber(code, planId = S.selectedPlanId) {
        const norm = normalize88(code); if (!valid88(norm)) return "";
        S.myNum = norm; S.plan = planId; if (!S.issuedRegistry.includes(norm)) S.issuedRegistry.push(norm);
        const pl = PLANS.find(x => x.id === planId) || PLANS[0];
        if (!S.myNumbers.some(x => x.code === norm) && S.myNumbers.length < MAX_NUMBERS) S.myNumbers.unshift({ code: norm, planId: pl.id, label: pl.title, price: pl.price });
        S.subscriptions.unshift({ id: "sub_" + Date.now(), title: pl.title, price: pl.price, code: norm, date: new Date().toLocaleDateString("ar") });
        return norm;
      }

      async function apiGet(path) { for (const b of API_BASES) { try { const r = await fetch(b + path, { signal: AbortSignal.timeout(4500) }); if (r.ok) return await r.json(); } catch (_) {} } return null; }
      async function apiPost(p, body, queue = false) {
        const isCallApi = /\/api\/(call|calls|webrtc)/i.test(p);
        if (isCallApi) setCallDiag("جاري إرسال إشارة المكالمة للطرف الآخر...");
        for (const b of API_BASES) {
          try {
            const r = await fetch(b + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(5500) });
            if (r.ok) { const json = await r.json().catch(() => ({ ok: true })); if (isCallApi) setCallDiag("تم إرسال الدعوة — بانتظار رد الطرف الآخر"); return json; }
          } catch (_) {}
        }
        if (isCallApi) setCallDiag("تعذر الوصول لخادم المكالمات — إعادة المحاولة");
        if (queue && !S.pendingQueue.some(q => q.body?.id && q.body.id === body?.id)) { S.pendingQueue.push({ path: p, body }); save(); }
        return null;
      }
      function sendWs(p) { if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify(p)); return true; } catch (_) {} } return false; }
      async function sendCallSignal(signal) {
        const wsOk = sendWs({ type: "call_signal", signal });
        const httpRes = await apiPost("/api/calls/signal", signal, false);
        return wsOk || Boolean(httpRes?.ok);
      }

      async function flushPendingQueue() {
        if (!S.pendingQueue.length) return;
        const copy = [...S.pendingQueue]; S.pendingQueue = [];
        for (const item of copy) {
          const res = await apiPost(item.path, item.body, false);
          if (!res) S.pendingQueue.push(item);
          else if (item.path === "/api/messages/send" && item.body?.id) { const m = S.messages.find(x => x.id === item.body.id); if (m) m.status = res.delivered ? "✓✓" : "✓"; }
        }
        save(); scheduleRender();
      }
      async function syncFromServer() {
        const sinceQuery = S.lastSyncTs ? `&since=${encodeURIComponent(S.lastSyncTs)}` : "";
        const me = normPeer(S.myNum);
        const [dir, msgs, calls] = await Promise.all([
          apiGet("/api/contacts/directory"),
          me ? apiGet(`/api/messages/sync?sanadId=${encodeURIComponent(me)}${sinceQuery}`).then(r => r || apiGet(`/api/messages?threadId=${encodeURIComponent(me)}`)) : Promise.resolve(null),
          apiGet("/api/calls")
        ]);
        let changed = false;
        if (dir?.contacts?.length) {
          for (const sc of dir.contacts) { const c = normPeer(sc.code); if (!c) continue; if (!S.issuedRegistry.includes(c)) S.issuedRegistry.push(c); const ex = getContact(c); if (ex) { if (sc.name && (!ex.name || ex.name === ex.code)) ex.name = sc.name; ex.online = !!sc.online; } else S.contacts.push({ code: c, name: sc.name || c, role: sc.plan || "", tier: "verified", muted: false, blocked: false, fav: c === SUPPORT_CODE, online: !!sc.online }); }
          dedupeContacts(); changed = true;
        }
        if (msgs?.messages?.length) {
          const seen = new Set(S.messages.map(m => m.id));
          for (const m of msgs.messages) {
            if (!m?.id || m.scope === "broadcast" || m.to === "system" || m.to === "all") continue;
            const isMineOrDirect = me && (normPeer(m.from) === me || normPeer(m.to) === me || S.groups.some(g => g.id === m.to) || S.rooms.some(r => r.code === m.to));
            if (!isMineOrDirect) continue;
            if (m.deletedForBoth) { S.messages = S.messages.filter(x => x.id !== m.id); changed = true; continue; }
            if (seen.has(m.id)) {
              const ex = S.messages.find(x => x.id === m.id);
              if (ex) {
                if (ex.status === "⏳") { ex.status = "✓✓"; changed = true; }
                if (m.text !== undefined && m.edited) { ex.text = m.text; ex.edited = true; changed = true; }
                if (m.reactions) { ex.reactions = m.reactions; changed = true; }
              }
              continue;
            }
            const ts = Number(m.ts || Date.now()), isGroupMsg = isGroupOrRoomId(m.to), peerKey = isGroupMsg ? m.to : (normPeer(m.from) === me ? normPeer(m.to) : normPeer(m.from));
            S.messages.push({ ...m, scope: isGroupMsg ? "group" : "personal", threadId: peerKey, ts, reactions: m.reactions || {}, status: m.status || "✓✓" });
            S.lastSyncTs = Math.max(S.lastSyncTs, ts); if (peerKey) touchActivity(peerKey, ts);
            if (normPeer(m.from) !== me && peerKey && !(S.tab === "chats" && S.chatView === "thread" && normPeer(S.peerNum) === peerKey)) S.unreadByPeer[peerKey] = Number(S.unreadByPeer[peerKey] || 0) + 1;
            changed = true;
          }
        }
        if (calls?.calls?.length) { const seenC = new Set(S.callLogs.map(x => x.id)); for (const c of calls.calls) if (c?.id && !seenC.has(c.id)) { S.callLogs.push(c); changed = true; } }
        if (changed) { syncAppBadge(); save(); scheduleRender(S.tab === "chats" && S.chatView === "thread"); }
      }

      async function handleIncomingSignal(sig) {
        if (!sig || !sig.action) return;
        const sid = sig.id || `${sig.action}:${sig.from}:${sig.ts || ""}`;
        if (seenSignalIds.has(sid)) return;
        seenSignalIds.add(sid);
        if (sig.to && !isGroupOrRoomId(sig.to) && normPeer(sig.to) !== normPeer(S.myNum)) return;
        if (sig.action === "offer") showIncomingRing(sig);
        else if (sig.action === "answer" && sig.sdp && pc) {
          stopRinging(); await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp));
          S.call.statusText = "متصل الآن · مشفر"; setCallDiag("متصل الآن · مشفر E2EE");
          clearInterval(callTick); callTick = setInterval(() => { S.call.sec++; updateCallTimers(); }, 1000); renderCallOverlay();
        } else if (sig.action === "ice" && sig.candidate && pc) { try { await pc.addIceCandidate(new RTCIceCandidate(sig.candidate)); } catch (_) {} }
        else if (sig.action === "end" || sig.action === "peer_offline") { stopRinging(); document.getElementById("incomingRing").classList.remove("active"); endCall(false); }
      }

      async function pollCallSignals() {
        const me = normPeer(S.myNum); if (!me) return;
        const res = await apiGet(`/api/calls/signals?sanadId=${encodeURIComponent(me)}`);
        if (Array.isArray(res?.signals)) for (const sig of res.signals) await handleIncomingSignal(sig);
      }

      async function ensureEcdhKeys() { if (ecdhKeyPair || !window.crypto?.subtle) return ecdhKeyPair; try { ecdhKeyPair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]); } catch (_) {} return ecdhKeyPair; }
      async function exportPublicJwk() { const kp = await ensureEcdhKeys(); if (!kp) return null; try { return await crypto.subtle.exportKey("jwk", kp.publicKey); } catch (_) { return null; } }
      async function deriveAesKey(peer, peerJwk) { const kp = await ensureEcdhKeys(); if (!kp || !peerJwk || !window.crypto?.subtle) return null; try { const pub = await crypto.subtle.importKey("jwk", peerJwk, { name: "ECDH", namedCurve: "P-256" }, false, []); const aes = await crypto.subtle.deriveKey({ name: "ECDH", public: pub }, kp.privateKey, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]); peerSharedKeys.set(peer, aes); return aes; } catch (_) { return null; } }
      async function encryptTextForPeer(peer, plainText) { const key = peerSharedKeys.get(peer); if (!key || !plainText || !window.crypto?.subtle) return null; try { const iv = crypto.getRandomValues(new Uint8Array(12)); const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plainText)); return { iv: Array.from(iv).map(b => b.toString(16).padStart(2, "0")).join(""), ct: btoa(String.fromCharCode(...new Uint8Array(ct))) }; } catch (_) { return null; } }
      async function decryptCipherForPeer(peer, enc) { const key = peerSharedKeys.get(peer); if (!key || !enc?.iv || !enc?.ct || !window.crypto?.subtle) return null; try { const iv = new Uint8Array(enc.iv.match(/.{1,2}/g).map(h => parseInt(h, 16))); const bin = atob(enc.ct); const buf = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i); return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, buf)); } catch (_) { return null; } }

      function playTone(freq = 440, dur = 0.35, type = "sine") {
        if (!S.notif.sound) return;
        try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {}); const o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(0.08, audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur); o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime + dur); } catch (_) {}
      }
      function startRinging(incoming = true) { stopRinging(); const b = () => { if (incoming) { playTone(620, 0.3, "sine"); setTimeout(() => playTone(820, 0.3, "sine"), 180); if (S.notif.vibrate && navigator.vibrate) navigator.vibrate([220, 120, 220]); } else playTone(425, 0.8, "sine"); }; b(); ringInterval = setInterval(b, incoming ? 1700 : 2800); }
      function stopRinging() { if (ringInterval) { clearInterval(ringInterval); ringInterval = null; } }
      function showIncomingRing(sig) {
        const caller = normPeer(sig.from); if (getContact(caller)?.blocked || (S.priv.strictContacts && !getContact(caller))) return;
        S.incomingOffer = sig; document.getElementById("ringIcon").textContent = sig.kind === "video" ? "📹" : "📞";
        document.getElementById("ringCallerName").textContent = contactName(caller); document.getElementById("ringCallerNum").textContent = caller;
        document.getElementById("incomingRing").classList.add("active"); startRinging(true); showInAppNotification(caller, sig.kind === "video" ? "مكالمة فيديو واردة..." : "مكالمة صوتية واردة...");
      }
      async function acceptIncomingCall() {
        const sig = S.incomingOffer; if (!sig) return; stopRinging(); document.getElementById("incomingRing").classList.remove("active"); S.incomingOffer = null;
        const peer = normPeer(sig.from);
        S.call = { active: true, minimized: false, kind: sig.kind || "audio", scope: "personal", target: peer, statusText: "متصل الآن · مشفر", muted: false, speaker: true, sec: 0 };
        if (pc && sig.sdp) { try { await pc.setRemoteDescription(new RTCSessionDescription(sig.sdp)); const ans = await pc.createAnswer(); await pc.setLocalDescription(ans); await sendCallSignal({ action: "answer", from: normPeer(S.myNum), to: peer, sdp: ans }); } catch (_) {} }
        renderCallOverlay(); setCallDiag("متصل الآن · مشفر E2EE"); clearInterval(callTick); callTick = setInterval(() => { S.call.sec++; updateCallTimers(); }, 1000);
      }
      function rejectIncomingCall() { const sig = S.incomingOffer; stopRinging(); document.getElementById("incomingRing").classList.remove("active"); if (sig && !sig.simulated) sendCallSignal({ action: "end", from: normPeer(S.myNum), to: normPeer(sig.from) }); S.incomingOffer = null; }
      function updateCallTimers() { const el = document.getElementById("callOverlayStatus"); if (el && S.call.active) el.textContent = fmtSec(S.call.sec); const pill = document.getElementById("callPillFloat"), pt = document.getElementById("callPillTimer"); if (pill) pill.classList.toggle("show", !!(S.call.active && S.call.minimized)); if (pt) pt.textContent = fmtSec(S.call.sec); }
      function renderCallOverlay() {
        const ov = document.getElementById("callOverlay"), active = S.call.active && !S.call.minimized;
        ov.classList.toggle("active", active); updateCallTimers(); if (!active) return;
        document.getElementById("callOverlayName").textContent = contactName(S.call.target);
        document.getElementById("tileSpeaker").classList.toggle("on", !!S.call.speaker); document.getElementById("tileVideo").classList.toggle("on", S.call.kind === "video"); document.getElementById("tileMute").classList.toggle("on", !!S.call.muted);
        document.getElementById("callStageHost").innerHTML = S.call.kind === "video"
          ? `<div class="video-stage-full"><video id="remVid" class="remote-main" autoplay playsinline></video><video id="locVid" class="local-pip" autoplay playsinline muted></video></div>`
          : `<div class="call-center"><div class="call-avatar-lg">${esc((contactName(S.call.target)[0]||"س"))}</div><div class="pill ok">${S.call.scope === "group" ? "مكالمة جماعية مشفرة" : "مكالمة مباشرة مشفرة E2EE"}</div><div class="muted ltr">${esc(S.call.target)}</div></div>`;
        const locVid = document.getElementById("locVid"); if (locVid && localStream) locVid.srcObject = localStream;
      }
      async function startCall(kind, target, scope = S.callScope) {
        if (!S.myNum) { S.tab = "settings"; S.setBranch = "account"; scheduleRender(); return toast(tr("pendingOtp")); }
        const isGroup = scope === "group" || isGroupOrRoomId(target);
        const roomObj = S.rooms.find(r => r.code === target); if (roomObj && roomObj.locked && !roomObj.allowCalls) return toast("الغرفة مغلقة ولا تسمح بالاتصال المباشر");
        const grpObj = isGroup ? S.groups.find(g => g.id === target) : null; if (grpObj && grpObj.allowCalls === false) return toast("المكالمات الجماعية معطلة في هذه المجموعة");
        const peer = isGroup ? String(target || "grp-8801") : normPeer(target || S.callTarget || S.peerNum || SUPPORT_CODE);
        if (!isGroup && getContact(peer)?.blocked) return toast(tr("blockedPeer"));
        S.callTarget = peer;
        S.call = { active: true, minimized: false, kind, scope: isGroup ? "group" : "personal", target: peer, statusText: isGroup ? "مكالمة جماعية..." : "جاري الاتصال...", muted: false, speaker: true, sec: 0 };
        S.callLogs.unshift({ id: "c_" + Date.now(), peer, kind, scope: S.call.scope, time: nowTime() });
        save(); scheduleRender(); renderCallOverlay(); setCallDiag("جاري إرسال إشارة المكالمة للطرف الآخر..."); startRinging(false);
        try {
          pc = new RTCPeerConnection({ iceServers: ICE }); remoteStream = new MediaStream();
          localStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: kind === "video" ? { facingMode: "user" } : false });
          localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
          pc.onicecandidate = (ev) => { if (ev.candidate && !isGroup) sendCallSignal({ action: "ice", from: normPeer(S.myNum), to: peer, candidate: ev.candidate }); };
          pc.ontrack = (ev) => { const remVid = document.getElementById("remVid"); if (remVid && ev.streams?.[0]) remVid.srcObject = ev.streams[0]; };
          if (!isGroup) {
            const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
            const sentOk = await sendCallSignal({ action: "offer", kind, scope: "personal", from: normPeer(S.myNum), to: peer, sdp: offer });
            setCallDiag(sentOk ? "تم إرسال الدعوة — بانتظار رد الطرف الآخر" : "تعذر إرسال الدعوة — إعادة المحاولة");
          } else {
            const sentOk = await sendCallSignal({ action: "group_join", kind, scope: "group", from: normPeer(S.myNum), groupId: peer, members: grpObj?.members || [] });
            setCallDiag(sentOk ? "تم الانضمام للمكالمة الجماعية" : "تعذر إرسال إشارة المجموعة");
          }
        } catch (_) { stopRinging(); setCallDiag("تعذر الوصول للميكروفون/الكاميرا"); }
        apiPost("/api/calls/log", { peer, kind, scope: S.call.scope, from: normPeer(S.myNum) }, true);
      }
      function endCall(notify = true) {
        stopRinging(); clearInterval(callTick); if (pc) { try { pc.close(); } catch (_) {} pc = null; }
        localStream?.getTracks().forEach(t => t.stop()); localStream = null; remoteStream = null;
        const t = S.call.target, sc = S.call.scope;
        S.call = { active: false, minimized: false, kind: "audio", scope: S.callScope, target: "", statusText: "", muted: false, speaker: true, sec: 0 };
        if (notify && t) sendCallSignal({ action: "end", scope: sc, from: normPeer(S.myNum), to: t });
        renderCallOverlay(); scheduleRender();
      }

      async function startRadioLive() {
        clearTimeout(radioRetryTimer); const a = document.getElementById("radioAudio");
        const stUrl = S.radio.station === "quran" ? `${PRIMARY_API}/api/radio/stream/quran` : `${PRIMARY_API}/api/radio/stream/sanad`;
        const list = [stUrl, ...(S.radio.sources || [])]; let idx = 0; S.radio.status = "CONNECTING"; scheduleRender();
        const tryNext = () => {
          if (idx >= list.length) { S.radio.playing = false; S.radio.startedAt = 0; S.radio.status = "OFFLINE"; scheduleRender(); radioRetryTimer = setTimeout(() => { if (!S.radio.playing) startRadioLive(); }, 12000); return; }
          const url = list[idx++]; S.radio.activeSrc = url; a.onerror = tryNext; a.pause(); a.src = url;
          a.play().then(() => { S.radio.playing = true; S.radio.startedAt = Date.now(); S.radio.status = "LIVE"; save(); scheduleRender(); }).catch(tryNext);
        };
        tryNext();
      }
      function stopRadioLive() { clearTimeout(radioRetryTimer); const a = document.getElementById("radioAudio"); a.pause(); a.removeAttribute("src"); a.load(); S.radio.playing = false; S.radio.startedAt = 0; S.radio.status = "STOPPED"; save(); scheduleRender(); }

      function initWs() {
        clearInterval(wsKeepAlive); clearInterval(pollTimer); clearInterval(signalPollTimer);
        pollTimer = setInterval(() => { if (S.myNum) syncFromServer(); }, 14000);
        signalPollTimer = setInterval(() => { if (S.myNum) pollCallSignals(); }, 3500);
        try {
          const url = `${PRIMARY_API.replace(/^http/, "ws")}/ws`;
          ws = new WebSocket(url);
          ws.onopen = async () => {
            S.wsOn = true; reconnectDelay = 1000; renderHdr();
            const pubKey = await exportPublicJwk();
            sendWs({ type: "register_sanad", sanadId: normPeer(S.myNum), presence: S.presenceMode, pubKey });
            wsKeepAlive = setInterval(() => sendWs({ type: "ping", from: normPeer(S.myNum) }), 22000);
            flushPendingQueue(); syncFromServer(); pollCallSignals();
          };
          ws.onclose = () => { S.wsOn = false; clearInterval(wsKeepAlive); renderHdr(); setTimeout(initWs, reconnectDelay); reconnectDelay = Math.min(7000, reconnectDelay * 1.3); };
          ws.onmessage = async (ev) => {
            let p = null; try { p = JSON.parse(ev.data || "null"); } catch (_) { return; }
            if (!p || p.type === "pong") return;
            if (p.type === "presence_update" && p.sanadId) { const c = getContact(p.sanadId); if (c) { c.online = p.presence === "online"; scheduleRender(); } }
            else if (p.type === "key_exchange" && p.from && p.pubKey) await deriveAesKey(normPeer(p.from), p.pubKey);
            else if (p.type === "delete_message" && p.id) { S.messages = S.messages.filter(m => m.id !== p.id); save(); scheduleRender(); }
            else if (p.type === "typing" && p.from && S.priv.typingIndicator) {
              const sender = normPeer(p.from); if (getContact(sender)?.blocked) return;
              S.typingByPeer[sender] = !!p.active;
              const el = document.getElementById("typingBar"); if (el && S.tab === "chats" && S.chatView === "thread" && normPeer(S.peerNum) === sender) el.textContent = S.typingByPeer[sender] ? `${contactName(sender)} يكتب الآن...` : "";
            } else if (p.type === "read_receipt" && p.id && S.priv.readReceipts) { const m = S.messages.find(x => x.id === p.id); if (m) { m.status = "👁"; save(); scheduleRender(); } }
            else if (p.type === "new_message" && p.message?.id) {
              const m = { ...p.message, ts: Number(p.message.ts || Date.now()), reactions: p.message.reactions || {} };
              const me = normPeer(S.myNum), sender = normPeer(m.from), to = normPeer(m.to);
              if (m.scope === "broadcast" || to === "system" || to === "all") return;
              const isGroupMsg = isGroupOrRoomId(to);
              if (!isGroupMsg && me && to && to !== me && sender !== me) return;
              if (!isGroupMsg && getContact(sender)?.blocked) return;
              const existing = S.messages.find(x => x.id === m.id); if (existing) { existing.status = "✓✓"; save(); scheduleRender(); return; }
              if (m.enc && peerSharedKeys.has(sender)) { const dec = await decryptCipherForPeer(sender, m.enc); if (dec !== null) { m.text = dec; m.encrypted = true; } }
              const peerKey = isGroupMsg ? to : (sender === me ? to : sender), ttl = Number(S.disappearByPeer[peerKey] || 0);
              if (ttl > 0 && !m.expiresAt) m.expiresAt = Date.now() + ttl * 1000;
              S.messages.push({ ...m, scope: isGroupMsg ? "group" : "personal", threadId: peerKey, status: "✓✓" });
              S.lastSyncTs = Math.max(S.lastSyncTs, m.ts); touchActivity(peerKey, m.ts);
              if (S.archivedByPeer[peerKey]) delete S.archivedByPeer[peerKey];
              const viewing = (S.tab === "chats" && S.chatView === "thread" && normPeer(S.peerNum) === peerKey);
              if (viewing && S.priv.readReceipts && !m.viewOnce && sender !== me) sendWs({ type: "read_receipt", id: m.id, to: sender, from: me });
              else if (!viewing && sender !== me) { S.unreadByPeer[peerKey] = Number(S.unreadByPeer[peerKey] || 0) + 1; if (!m.silent && !getContact(sender)?.muted) { playTone(760, 0.16, "sine"); showInAppNotification(peerKey, m.viewOnce ? "رسالة لمرة واحدة" : (m.text || m.mediaName || "مرفق")); } }
              syncAppBadge(); save(); scheduleRender(viewing);
            } else if (p.type === "call_signal" && p.signal) await handleIncomingSignal(p.signal);
          };
        } catch (_) {}
      }

      async function sendPayload({ text = "", audioUrl = "", audioDur = "", mediaName = "", mediaUrl = "", mediaType = "", kind = "text", folderEntries = [] }) {
        if (!S.myNum) { S.tab = "settings"; S.setBranch = "account"; scheduleRender(); return toast(tr("pendingOtp")); }
        const to = normPeer(S.peerNum || SUPPORT_CODE); if (!to || getContact(to)?.blocked) return toast(tr("blockedPeer"));
        const isGroup = isGroupOrRoomId(to);
        if (S.editingId && kind === "text" && text) {
          const target = S.messages.find(m => m.id === S.editingId);
          if (target) { target.text = text; target.edited = true; S.editingId = ""; save(); scheduleRender(); apiPost("/api/messages/edit", { id: target.id, text: target.text }, true); toast("تم تعديل الرسالة"); return; }
          S.editingId = "";
        }
        let enc = null;
        if (S.priv.e2eMessages && S.e2eNext && !isGroup && text) { const pubKey = await exportPublicJwk(); if (pubKey) sendWs({ type: "key_exchange", from: normPeer(S.myNum), to, pubKey }); enc = await encryptTextForPeer(to, text); }
        const ttl = Number(S.disappearByPeer[to] || 0), replySnap = S.replyTo ? { id: S.replyTo.id, text: S.replyTo.text, from: S.replyTo.from } : null; S.replyTo = null;
        const msgId = "m_" + Date.now() + "_" + Math.random().toString(36).slice(2, 6), ts = Date.now(), isViewOnce = !!S.viewOnceNext, grpObj = isGroup ? S.groups.find(g => g.id === to) : null;
        const wireMsg = { id: msgId, scope: isGroup ? "group" : "personal", threadId: to, from: normPeer(S.myNum), to, members: grpObj?.members || undefined, kind, text: enc ? "" : text, enc, encrypted: Boolean(enc || (S.priv.e2eMessages && S.e2eNext && !isGroup)), replyTo: replySnap, reactions: {}, audioUrl, audioDur, mediaName, mediaUrl, mediaType, folderEntries, viewOnce: isViewOnce, openedOnce: false, silent: !!S.silentDispatch, status: "✓", ttlSec: ttl, expiresAt: ttl > 0 ? ts + ttl * 1000 : 0, time: nowTime(), ts };
        S.viewOnceNext = false; document.getElementById("voSw")?.classList.remove("on");
        S.lastSyncTs = Math.max(S.lastSyncTs, ts); touchActivity(to, ts); if (S.archivedByPeer[to]) delete S.archivedByPeer[to];
        S.messages.push({ ...wireMsg, text }); save(); scheduleRender(true);
        const sentWs = sendWs({ type: "new_message", message: wireMsg });
        const res = await apiPost("/api/messages/send", wireMsg, true);
        const m = S.messages.find(x => x.id === msgId);
        if (m) { m.status = res?.ok ? (res.delivered ? "✓✓" : "✓") : (sentWs ? "✓" : "⏳"); save(); scheduleRender(); }
      }

      function generateTestWavDataUrl(durationSec = 2.2) {
        const sr = 8000, samples = Math.floor(sr * durationSec), buf = new ArrayBuffer(44 + samples * 2), view = new DataView(buf);
        const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
        writeStr(0, "RIFF"); view.setUint32(4, 36 + samples * 2, true); writeStr(8, "WAVE"); writeStr(12, "fmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
        view.setUint32(24, sr, true); view.setUint32(28, sr * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); writeStr(36, "data"); view.setUint32(40, samples * 2, true);
        for (let i = 0; i < samples; i++) { const t = i / sr, env = Math.min(1, t * 8) * Math.min(1, (durationSec - t) * 6), freq = t < 0.7 ? 523.25 : (t < 1.4 ? 659.25 : 783.99); view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, Math.sin(2 * Math.PI * freq * t) * 0.35 * env)) * 32767, true); }
        let bin = ""; const bytes = new Uint8Array(buf); for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        return "data:audio/wav;base64," + btoa(bin);
      }

      function startWaveMeter(stream) {
        stopWaveMeter();
        try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); const src = audioCtx.createMediaStreamSource(stream); analyser = audioCtx.createAnalyser(); analyser.fftSize = 32; src.connect(analyser); const data = new Uint8Array(analyser.frequencyBinCount), bars = Array.from(document.querySelectorAll("#recWave span")); const tick = () => { if (!S.recording || S.recPaused) return; analyser.getByteFrequencyData(data); bars.forEach((b, i) => { const v = data[i % data.length] || 10; b.style.height = Math.max(4, Math.min(18, Math.round((v / 255) * 20))) + "px"; }); waveFrame = requestAnimationFrame(tick); }; tick(); } catch (_) {}
      }
      function stopWaveMeter() { if (waveFrame) { cancelAnimationFrame(waveFrame); waveFrame = null; } }
      function syncComposerActionBtn() {
        const inp = document.getElementById("msgInp"), btn = document.getElementById("micBtn"), vBar = document.getElementById("voiceBar"), cNorm = document.getElementById("composerNormal"), voiceActive = S.recording || !!S.recPreviewUrl;
        document.body.classList.toggle("sanad-recording-active", !!S.recording);
        if (vBar) vBar.classList.toggle("active", voiceActive); if (cNorm) cNorm.style.display = voiceActive ? "none" : "flex";
        const clk = document.getElementById("recClock"); if (clk) clk.textContent = S.recording ? fmtSec(S.recSec) : (S.recPreviewDur || "00:00");
        const pauseBtn = document.getElementById("voicePauseBtn"); if (pauseBtn) { pauseBtn.style.display = S.recording ? "grid" : "none"; pauseBtn.textContent = S.recPaused ? "▶" : "❚❚"; }
        const prevBtn = document.getElementById("voicePreviewPlayBtn"); if (prevBtn) { prevBtn.style.display = S.recPreviewUrl ? "grid" : "none"; prevBtn.textContent = S.recPreviewPlaying ? "❚❚" : "▶"; }
        if (!btn) return; const hasText = !!(inp && inp.value.trim().length > 0);
        btn.classList.toggle("rec", !!S.recording); btn.classList.toggle("send-mode", !S.recording && hasText); btn.innerHTML = S.recording ? SVG_STOP : (hasText ? SVG_SEND : SVG_MIC);
      }
      function clearVoicePreview() { if (previewAudio) { previewAudio.pause(); previewAudio = null; } S.recPreviewPlaying = false; S.recPreviewUrl = ""; S.recPreviewDur = ""; syncComposerActionBtn(); }
      function stopVoiceRecorder(mode = "send") { recCancelFlag = mode === "cancel"; recStopToPreview = mode === "preview"; clearInterval(recTimer); stopWaveMeter(); if (rec && rec.state !== "inactive") { try { rec.stop(); } catch (_) {} } else { S.recording = false; S.recPaused = false; syncComposerActionBtn(); } }
      function togglePauseVoice() { if (!rec || !S.recording) return; if (rec.state === "recording" && rec.pause) { rec.pause(); S.recPaused = true; stopWaveMeter(); } else if (rec.state === "paused" && rec.resume) { rec.resume(); S.recPaused = false; if (recStream) startWaveMeter(recStream); } syncComposerActionBtn(); }
      async function startOrStopVoice() {
        if (S.recording) { stopVoiceRecorder("send"); return; } clearVoicePreview();
        try {
          recStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
          recChunks = []; recCancelFlag = false; recStopToPreview = false; rec = new MediaRecorder(recStream);
          S.recording = true; S.recPaused = false; S.recSec = 0; syncComposerActionBtn(); startWaveMeter(recStream);
          recTimer = setInterval(() => { if (!S.recPaused) { S.recSec++; syncComposerActionBtn(); if (S.recSec >= 180) stopVoiceRecorder("send"); } }, 1000);
          rec.ondataavailable = e => { if (e.data.size) recChunks.push(e.data); };
          rec.onstop = () => {
            recStream?.getTracks().forEach(t => t.stop()); recStream = null; S.recording = false; S.recPaused = false; stopWaveMeter();
            const dur = fmtSec(Math.max(1, S.recSec)); if (recCancelFlag || !recChunks.length) { syncComposerActionBtn(); return; }
            const fr = new FileReader(); fr.onload = async () => { const dataUrl = String(fr.result || ""); if (recStopToPreview) { S.recPreviewUrl = dataUrl; S.recPreviewDur = dur; syncComposerActionBtn(); } else { const up = await apiPost("/api/uploads", { kind: "audio", name: `voice_${Date.now()}.webm`, dataUrl, mimeType: "audio/webm" }); sendPayload({ kind: "audio", audioUrl: up?.url || dataUrl, audioDur: dur }); } };
            fr.readAsDataURL(new Blob(recChunks, { type: rec.mimeType || "audio/webm" }));
          };
          rec.start();
        } catch (_) { S.recording = false; S.recPaused = false; syncComposerActionBtn(); toast("الميكروفون غير متاح"); }
      }
      async function sendRecordedPreview() { if (S.recording) { stopVoiceRecorder("send"); return; } if (!S.recPreviewUrl) return; const url = S.recPreviewUrl, dur = S.recPreviewDur || "0:01"; clearVoicePreview(); const up = await apiPost("/api/uploads", { kind: "audio", name: `voice_${Date.now()}.webm`, dataUrl: url, mimeType: "audio/webm" }); sendPayload({ kind: "audio", audioUrl: up?.url || url, audioDur: dur }); }
      function toggleVoicePreviewPlay() { if (!S.recPreviewUrl) return; if (previewAudio && S.recPreviewPlaying) { previewAudio.pause(); S.recPreviewPlaying = false; syncComposerActionBtn(); return; } previewAudio = new Audio(S.recPreviewUrl); previewAudio.onended = () => { S.recPreviewPlaying = false; syncComposerActionBtn(); }; previewAudio.play().then(() => { S.recPreviewPlaying = true; syncComposerActionBtn(); }).catch(() => {}); }
      function toggleVoicePlayback(msgId, url) { const src = safeUrl(url); if (!src) return; if (activeAudioPlayer && activeAudioId === msgId) { activeAudioPlayer.pause(); activeAudioPlayer = null; activeAudioId = ""; scheduleRender(); return; } if (activeAudioPlayer) activeAudioPlayer.pause(); const a = new Audio(src); activeAudioPlayer = a; activeAudioId = msgId; a.onended = () => { activeAudioPlayer = null; activeAudioId = ""; scheduleRender(); }; a.play().then(() => scheduleRender()).catch(() => {}); }

      function renderPeerProfile(peer) {
        const isGroup = isGroupOrRoomId(peer), grpObj = S.groups.find(g => g.id === peer), roomObj = S.rooms.find(r => r.code === peer), cMeta = !isGroup ? ensureContactMeta(peer, contactName(peer)) : null;
        const ttl = Number(S.disappearByPeer[peer] || 0), ttlLabel = TTL_OPTIONS.find(x => x.sec === ttl)?.label || "إيقاف";
        const mediaCount = S.messages.filter(m => messageBelongsToPeer(m, peer, normPeer(S.myNum)) && (!!m.mediaUrl || !!m.audioUrl)).length, online = isPeerOnline(peer);
        return `<div class="card"><div class="profile-hero"><div class="profile-avatar-xl ${online?"peer-online-ring":""}">${esc((contactName(peer)[0]||"س"))}</div><span class="pill ${online?"ok":""}">${online?"● متصل الآن":"SANAD · سَنَد"}</span><strong style="font-size:20px;">${esc(contactName(peer))}</strong><div class="row" style="justify-content:center;gap:6px;"><span class="pill ltr">${esc(clean(peer)||peer)}</span>${!isGroup?`<button type="button" class="btn sec mini" data-action="copy-peer-num">📋 نسخ الرقم</button><button type="button" class="btn pri mini" data-action="save-vcf">📲 حفظ (.vcf)</button>`:""}</div></div><div class="profile-actions"><button type="button" class="profile-act-btn" data-action="call-audio">${SVG_PHONE}<span>اتصال</span></button><button type="button" class="profile-act-btn" data-action="call-video">${SVG_VIDEO}<span>فيديو</span></button><button type="button" class="profile-act-btn" data-action="share-peer-card">👤<span>مشاركة</span></button><button type="button" class="profile-act-btn" data-action="toggle-fav">${cMeta?.fav?"★":"☆"}<span>${cMeta?.fav?"مفضّل":"تفضيل"}</span></button></div></div>${grpObj?`<div class="card"><div class="pad"><strong style="font-size:13px;">✏️ تعديل الاسم</strong><div class="row"><input id="renameGrpInp" class="inp" value="${esc(grpObj.name)}" style="flex:1;" /><button type="button" class="btn pri mini" data-action="rename-group">حفظ</button></div></div><div class="row-item" data-action="toggle-channel-lock"><strong>🔒 قفل النشر</strong><div class="switch ${grpObj.locked?"on":""}"></div></div></div>`:""}${roomObj?`<div class="card"><div class="row-item" data-action="toggle-room-lock"><strong>🔐 قفل الغرفة</strong><div class="switch ${roomObj.locked?"on":""}"></div></div><div class="row-item" data-action="toggle-room-calls"><strong>📞 المكالمات</strong><div class="switch ${roomObj.allowCalls?"on":""}"></div></div></div>`:""}<div class="card"><div class="row-item" data-action="toggle-mute"><strong>🔔 كتم الإشعارات</strong><div class="switch ${cMeta?.muted?"on":""}"></div></div><div class="row-item" data-action="toggle-peer-lock"><strong>🔒 قفل برمز PIN</strong><div class="switch ${S.lockedPeers[peer]?"on":""}"></div></div><div class="row-item" data-action="cycle-ttl"><strong>⏳ الرسائل المؤقتة</strong><span class="chev-badge"><span>${ttlLabel}</span>${navArrowHtml()}</span></div><div class="pad" style="border-top:1px solid rgba(214,174,122,0.1);"><strong style="font-size:13px;">🎨 خلفية الدردشة</strong><div class="row"><button type="button" class="btn ${S.chatBgPattern==="arabesque"?"pri":"sec"} mini" data-bg-pattern="arabesque">زخرفة سند</button><button type="button" class="btn ${S.chatBgPattern==="dots"?"pri":"sec"} mini" data-bg-pattern="dots">نقاط ناعمة</button><button type="button" class="btn ${S.chatBgPattern==="none"?"pri":"sec"} mini" data-bg-pattern="none">سادة</button></div></div><div class="row-item"><strong>🖼 الوسائط والصوت</strong><span class="chev-badge"><span>${mediaCount}</span></span></div></div><div class="card">${!isGroup&&peer!==SUPPORT_CODE?`<div class="row-item" data-action="delete-contact" style="color:#f87171;"><strong>🗑 حذف جهة الاتصال</strong></div>`:""}${!isGroup?`<div class="row-item" data-action="toggle-block" style="color:${cMeta?.blocked?"var(--french-online)":"#f87171"};"><strong>${cMeta?.blocked?"✓ إلغاء الحظر":"🚫 حظر "+esc(contactName(peer))}</strong></div>`:""}<div class="row-item" data-action="clear-peer-chat" style="color:#f87171;"><strong>🗑 مسح سجل المحادثة</strong></div></div>`;
      }

      function renderCardsGenerator() {
        const selected = PLANS.find(x => x.id === S.selectedPlanId) || PLANS[0], c = S.lastIssuedCard, cf = S.cardForm;
        return `<div class="card"><div class="pad"><div class="row" style="justify-content:space-between;"><strong>إصدار بطاقة رقم سند</strong><span class="pill">${esc(selected.price)}</span></div><input class="inp" data-bind="cardForm.fullName" placeholder="الاسم الكامل" value="${esc(cf.fullName)}" /><div class="grid2 stack-sm"><input class="inp" data-bind="cardForm.country" placeholder="الدولة" value="${esc(cf.country)}" /><input class="inp" data-bind="cardForm.contact" placeholder="البريد أو الجوال" value="${esc(cf.contact)}" /></div><div class="plan-grid">${PLANS.map(pl => `<div class="plan-card ${S.selectedPlanId===pl.id?"selected":""}" data-select-plan="${pl.id}"><div class="row" style="justify-content:space-between;"><strong>${esc(pl.title)}</strong><span class="pill">${pl.price}</span></div><div class="muted">${esc(pl.desc)}</div></div>`).join("")}</div><button type="button" class="btn pri" data-action="issue-card">إصدار بطاقة (${selected.price})</button>${c?`<div class="voucher-box"><div class="row" style="justify-content:space-between;"><strong>${esc(c.holderName||"SANAD")}</strong><button type="button" class="btn sec mini" data-action="copy-voucher">نسخ</button></div><div class="voucher-code ltr">${esc(c.voucherCode)}</div><div class="muted ltr">${esc(c.sanadNumber)}</div></div>`:""}<div class="row"><input class="inp ltr" data-bind="redeemInput" placeholder="SND-88-XXXX" value="${esc(S.redeemInput)}" style="flex:1;" /><button type="button" class="btn pri" data-action="redeem-card">تفعيل الكود</button></div></div></div>`;
      }
      function renderAccount() {
        const p = S.profile;
        return `<div class="card"><div class="pad"><div class="row" style="justify-content:space-between;"><strong>أرقامي المسجّلة (${S.myNumbers.length}/${MAX_NUMBERS})</strong><span class="pill ${p.verified?"ok":""}">${p.verified?"موثّق":"بانتظار التفعيل"}</span></div>${S.myNumbers.length?`<div class="num-strip">${S.myNumbers.map(n=>`<button type="button" class="num-chip ltr ${n.code===S.myNum?"active":""}" data-switch-num="${esc(n.code)}">${esc(n.code)}</button>`).join("")}</div>`:""}<span class="step-badge">الخطوة 1: بيانات الهوية</span><input class="inp" data-bind="profile.fullName" placeholder="الاسم الكامل" value="${esc(p.fullName)}" /><div class="grid2 stack-sm"><input class="inp" data-bind="profile.country" placeholder="الدولة" value="${esc(p.country)}" /><input class="inp ltr" data-bind="profile.email" placeholder="البريد الإلكتروني" value="${esc(p.email)}" /></div><details class="opt-box"><summary>بيانات إضافية (اختياري)</summary><div class="grid2 stack-sm"><input class="inp ltr" data-bind="profile.phone" placeholder="رقم الجوال" value="${esc(p.phone)}" /><input class="inp ltr" data-bind="profile.socialHandle" placeholder="@المعرّف" value="${esc(p.socialHandle)}" /></div></details><button type="button" class="btn pri" data-action="req-otp">طلب كود التوثيق</button>${p.otpSent?`<div class="otp-box"><div class="row" style="justify-content:space-between;"><strong style="color:var(--accent);font-size:12.5px;">تم توليد الكود</strong><button type="button" class="btn sec mini" data-action="copy-otp">نسخ</button></div><div class="otp-code-big ltr">${esc(p.otpSent)}</div></div>`:""}<div class="row"><input class="inp ltr" data-bind="profile.otpInput" placeholder="OTP" value="${esc(p.otpInput)}" style="flex:1;" /><button type="button" class="btn pri" data-action="verify-otp">تأكيد وتفعيل الحساب</button></div></div></div>`;
      }
      function renderPrivacy() {
        const pr = S.priv, row = (k,t) => `<div class="row-item" data-priv="${k}"><strong>${t}</strong><div class="switch ${pr[k]?"on":""}"></div></div>`;
        return `<div class="card"><div class="pad"><div class="row"><button type="button" class="btn ${S.presenceMode==="online"?"pri":"sec"} mini" data-presence="online">متصل</button><button type="button" class="btn ${S.presenceMode==="stealth"?"pri":"sec"} mini" data-presence="stealth">متخفٍ</button><button type="button" class="btn ${S.presenceMode==="invisible"?"pri":"sec"} mini" data-presence="invisible">غير ظاهر</button></div><div class="row"><input id="newPinInp" type="password" class="inp ltr" placeholder="PIN" value="${esc(S.pinCode)}" style="flex:1;" /><button type="button" class="btn sec" data-action="save-pin">حفظ PIN</button></div></div>${row("e2eMessages","تشفير الرسالة (E2EE)")}${row("typingIndicator","إظهار «يكتب الآن»")}${row("readReceipts","إشعارات القراءة")}${row("noCopy","منع نسخ المحادثات")}${row("blurLeave","تمويه الشاشة عند الخروج")}${row("hideNotifPreview","إخفاء نص الإشعارات")}${row("autoLockLeave","قفل تلقائي عند الخروج")}${row("strictContacts","قصر الاتصال على الجهات المعتمدة")}</div>`;
      }
      function renderAiPanel() {
        return `<div class="card"><div class="pad"><div class="row" style="justify-content:space-between;"><strong>SANAD AI</strong><button type="button" class="btn sec mini" data-action="ai-speak-out">${SVG_SPEAKER} استماع</button></div>${S.aiMsgs.map(m=>`<div class="msg ${m.role==="user"?"out":"in"}"><div class="bubble">${formatAiText(m.text)}</div></div>`).join("")}<div class="ai-composer-rect"><button type="button" class="btn sec mini" data-action="ai-voice-in" style="border-radius:12px;width:36px;height:36px;padding:0;">${S.aiListening?SVG_STOP:SVG_MIC}</button><textarea data-bind="aiDraft" rows="1" placeholder="اسأل SANAD AI...">${esc(S.aiDraft)}</textarea><button type="button" class="btn pri mini" data-action="ai-send">${SVG_SEND}</button></div></div></div>`;
      }
      function renderSettingsTree() {
        const b = S.setBranch;
        if (b !== "root") {
          const back = `<div class="row"><button type="button" class="btn sec mini" data-branch="root">${SVG_CHEV_RIGHT} رجوع للفهرس</button></div>`;
          if (b === "account") return back + renderAccount(); if (b === "cards") return back + renderCardsGenerator(); if (b === "privacy") return back + renderPrivacy(); if (b === "ai") return back + renderAiPanel();
          if (b === "lab") return back + `<div class="card"><div class="pad"><button type="button" class="btn pri" data-action="gen-test-vn">🎙 توليد رسالة صوتية اختبارية</button><button type="button" class="btn sec" data-action="sim-incoming-call">📞 محاكاة مكالمة واردة</button><button type="button" class="btn ok" data-action="sim-test-notif">🔔 إشعار اختباري</button></div></div>`;
          if (b === "support") return back + `<div class="card"><div class="pad"><div class="row" style="justify-content:space-between;"><strong>مركز الدعم وسنترال سند</strong><span class="pill ${S.wsOn?"ok":"live"}">${S.wsOn?"● متصل":"○ غير متصل"}</span></div><div class="grid2 stack-sm"><button type="button" class="btn pri" data-open-chat="${SUPPORT_CODE}">💬 مراسلة الدعم</button><button type="button" class="btn ok" data-call-peer="${SUPPORT_CODE}">${SVG_PHONE} سنترال سند</button></div><textarea class="inp" rows="2" data-bind="ticketDraft" placeholder="اكتب بلاغك...">${esc(S.ticketDraft)}</textarea><button type="button" class="btn sec" data-action="send-ticket">إرسال بلاغ</button></div></div>`;
          if (b === "faq") return back + `<div class="card"><div class="pad"><div class="faq-item"><strong>ما الفرق بين حسابي والبطائق؟</strong><div class="muted">حسابي للهوية، والبطائق لإصدار الأرقام والباقات.</div></div><div class="faq-item"><strong>كيف أحمي محادثاتي؟</strong><div class="muted">فعّل E2EE ورمز PIN والتمويه عند الخروج.</div></div></div></div>`;
          if (b === "ttl") return back + `<div class="card">${S.contacts.map(c=>`<div class="row-item"><div><strong>${esc(c.name)}</strong><div class="muted ltr">${esc(c.code)}</div></div><select data-ttl-peer="${esc(c.code)}" style="max-width:120px;">${TTL_OPTIONS.map(o=>`<option value="${o.sec}" ${Number(S.disappearByPeer[c.code]||0)===o.sec?"selected":""}>${o.label}</option>`).join("")}</select></div>`).join("")}</div>`;
          if (b === "notifications") { const nf = S.notif, r = (k,t) => `<div class="row-item" data-notif="${k}"><strong>${t}</strong><div class="switch ${nf[k]?"on":""}"></div></div>`; return back + `<div class="card"><div class="pad"><button type="button" class="btn pri" data-action="enable-notif">🔔 تفعيل إشعارات النظام</button></div>${r("chats","الدردشات")}${r("groups","المجموعات")}${r("sound","الصوت")}${r("vibrate","الاهتزاز")}</div>`; }
          if (b === "lowbw") return back + `<div class="card"><div class="row-item" data-lowbw="mobile"><strong>بيانات الجوال</strong><div class="switch ${S.lowBw.mobile?"on":""}"></div></div><div class="row-item" data-lowbw="wifi"><strong>Wi-Fi</strong><div class="switch ${S.lowBw.wifi?"on":""}"></div></div></div>`;
          if (b === "appearance") return back + `<div class="card"><div class="pad"><div class="row"><button type="button" class="btn ${S.themeMode==="auto"?"pri":"sec"} mini" data-theme-mode="auto">تلقائي</button><button type="button" class="btn ${S.themeMode==="dark"?"pri":"sec"} mini" data-theme-mode="dark">ليلي</button><button type="button" class="btn ${S.themeMode==="light"?"pri":"sec"} mini" data-theme-mode="light">نهاري</button></div><label class="muted">خلفية شاشة الدردشة</label><div class="row"><button type="button" class="btn ${S.chatBgPattern==="arabesque"?"pri":"sec"} mini" data-bg-pattern="arabesque">زخرفة سند</button><button type="button" class="btn ${S.chatBgPattern==="dots"?"pri":"sec"} mini" data-bg-pattern="dots">نقاط ناعمة</button><button type="button" class="btn ${S.chatBgPattern==="none"?"pri":"sec"} mini" data-bg-pattern="none">سادة</button></div><select data-bind="language">${LANGUAGES.map(l=>`<option value="${l.code}" ${S.language===l.code?"selected":""}>${l.name}</option>`).join("")}</select><input type="range" min="13" max="20" value="${S.fontSize}" data-bind="fontSize" /></div></div>`;
          if (b === "radio") return back + `<div class="radio-live-box"><div class="row" style="justify-content:space-between;"><div><strong>راديو سند — بث مباشر</strong><div class="muted">اختياري عبر الإعدادات</div></div><span class="pill ${S.radio.playing?"live":"ok"}">${S.radio.playing?S.radio.status:"READY"}</span></div><select id="stationSel"><option value="sanad" ${S.radio.station==="sanad"?"selected":""}>راديو سند</option><option value="quran" ${S.radio.station==="quran"?"selected":""}>إذاعة القرآن الكريم</option></select><div class="radio-controls"><button type="button" class="btn ok radio-btn-live" data-action="radio-play">▶ تشغيل البث</button><button type="button" class="btn danger radio-btn-live" data-action="radio-stop">■ إيقاف البث</button></div></div>`;
          return back + `<div class="card"><div class="pad"><div class="muted">الرسائل: ${S.messages.length} · المكالمات: ${S.callLogs.length} · المعلّقة: ${S.pendingQueue.length}</div><div class="row"><button type="button" class="btn sec" data-action="sync-now">مزامنة</button><button type="button" class="btn sec" data-action="prune-now">TTL</button><button type="button" class="btn pri" data-action="check-update">تحديث</button><button type="button" class="btn danger" data-action="ask-reset">إعادة ضبط المصنع</button></div></div></div>`;
        }
        const groups = [
          { title: "الذكاء والهوية", items: [["ai","SANAD AI","مساعد ذكي"],["account","حسابي",`${S.myNumbers.length}/${MAX_NUMBERS}`],["cards","البطائق والاشتراكات","$1–$10"]] },
          { title: "الأمان والمحادثات", items: [["privacy","الخصوصية والأمان",S.pinCode?`PIN · ${S.presenceMode}`:S.presenceMode],["notifications","الإشعارات",S.notif.sound?"●":"○"],["ttl","رسائل المؤقت","24h / 7d / 90d"]] },
          { title: "النظام والراديو", items: [["appearance","اللغات والمظهر",S.theme],["storage","البيانات والتخزين",`${S.messages.length}`],["lowbw","النطاق المنخفض",(S.lowBw.mobile||S.lowBw.wifi)?"●":"○"],["radio","راديو سند (اختياري)",S.radioEnabledInSettings?"مفعّل":"مخفي"]] },
          { title: "خدمة العملاء ومختبر الاختبار", items: [["lab","مختبر الاختبار","VN / CALL"],["support","الدعم وسنترال سند",SUPPORT_CODE],["faq","الأسئلة الشائعة","2"]] }
        ];
        return groups.map(g=>`<div class="section-title">${g.title}</div><div class="card">${g.items.map(([id,t,s])=>`<div class="row-item" data-branch="${id}"><strong>${t}</strong><span class="chev-badge"><span>${s}</span>${navArrowHtml()}</span></div>`).join("")}</div>`).join("");
      }

      function renderMessageBubble(m) {
        const isOut = normPeer(m.from) === normPeer(S.myNum), src = safeUrl(m.mediaUrl), audSrc = safeUrl(m.audioUrl);
        const reactText = Object.entries(m.reactions || {}).filter(([,v]) => v).map(([k,v]) => `${k} ${v}`).join(" ");
        const pinned = !!S.pinnedMsgIds?.[m.id];
        let bodyHtml = "", isAudio = false;
        if (m.viewOnce && !isOut && m.openedOnce) bodyHtml = `<div class="vo-locked-card">🔒 تم العرض لمرة واحدة</div>`;
        else if (m.viewOnce && !isOut && !m.openedOnce) bodyHtml = `<button type="button" class="btn pri mini" data-open-vo="${esc(m.id)}">👁 فتح لمرة واحدة</button>`;
        else if (m.viewOnce && isOut) bodyHtml = `<div class="vo-locked-card">🔒 مرسل لمرة واحدة</div>`;
        else if (m.kind === "call_event") bodyHtml = `<div class="call-card"><div class="call-card-top"><div class="call-card-ico">${m.callKind==="video"?SVG_VIDEO:SVG_PHONE}</div><strong>${esc(m.text||"مكالمة")}</strong></div><button type="button" class="call-card-btn" data-action="toggle-voice">${tr("recordVoiceNote")}</button></div>`;
        else if (audSrc) {
          isAudio = true;
          const playing = activeAudioId === m.id, bars = [45,70,35,85,55,95,40,75,60,90,45,65,80,50,70,40,85,60,45,75];
          bodyHtml = `<div class="vn-box"><button type="button" class="vn-play" data-play-vn="${esc(m.id)}" data-vn-url="${esc(audSrc)}">${playing?"❚❚":"▶"}</button><div class="vn-track-wrap"><div class="vn-bars">${bars.map((h,i)=>`<span class="${playing&&i<10?"on":""}" style="height:${Math.max(5,Math.round(h*0.18))}px;"></span>`).join("")}</div><span class="muted ltr" style="font-size:10.5px;">${esc(m.audioDur||"0:04")}</span></div><div class="vn-avatar-wrap"><div class="vn-avatar">${esc((contactName(m.from)[0]||"س"))}</div><span class="vn-mic-badge">${SVG_MIC_SM}</span></div></div>`;
        } else {
          const isImg = src && String(m.mediaType||"").startsWith("image/");
          const isVid = src && (String(m.mediaType||"").startsWith("video/") || /\.(mp4|webm|mov)(\?|$)/i.test(src));
          bodyHtml = `${pinned?`<div class="reply-quote">📌 رسالة مثبتة</div>`:""}${m.replyTo?`<div class="reply-quote">${esc(m.replyTo.text||"")}</div>`:""}${m.text?`<span class="msg-e2e-text">${m.encrypted?"🔒 ":""}${esc(m.text)}</span>`:""}${isImg?`<img class="media-img" src="${esc(src)}" alt="" loading="lazy" />`:""}${isVid?`<video class="media-vid" src="${esc(src)}" controls playsinline></video>`:""}${Array.isArray(m.folderEntries)&&m.folderEntries.length?`<div class="muted" style="margin-top:3px;">📁 ${m.folderEntries.length}</div>`:""}${(src&&!isImg&&!isVid)?`<a class="file-link" href="${esc(src)}" download="${esc(m.mediaName||"file")}">📎 ${esc(m.mediaName||"file")}</a>`:""}`;
        }
        return `<div class="msg ${isOut?"out":"in"} ${isAudio?"is-audio":""}"><div class="bubble" data-msg-menu="${esc(m.id)}">${bodyHtml}${reactText?`<span class="reactions">${esc(reactText)}</span>`:""}<span class="msg-meta">${m.edited?`<span>معدّلة</span>`:""}<span class="ltr">${esc(m.time||"")}</span>${m.viewOnce?`<span>·1x</span>`:""}${isOut?`<span class="${m.status==="⏳"?"tick-q":"tick-ok"}">${esc(m.status||"✓")}</span>`:""}</span></div></div>`;
      }

      function renderHdr() {
        const online = S.wsOn && S.presenceMode === "online";
        document.getElementById("wsDot").classList.toggle("on", online);
        const backHost = document.getElementById("hdrBackHost"), hr = document.getElementById("hdrRight"), hdrInfo = document.getElementById("hdrInfo"), hdrAvatar = document.getElementById("hdrAvatar"), hdrBadge = document.getElementById("hdrBadge"), hdrAppTag = document.getElementById("hdrAppTag");
        hdrInfo.classList.remove("clickable"); hdrInfo.removeAttribute("data-action"); hdrAvatar.removeAttribute("data-action"); hdrAvatar.style.cursor = "default";
        hdrBadge.textContent = "SANAD"; hdrAvatar.classList.toggle("peer-online-ring", online);
        const titleEl = document.getElementById("hdrTitle");
        if (S.tab === "chats" && S.chatView === "thread") {
          const grpObj = S.groups.find(g => g.id === S.peerNum), roomObj = S.rooms.find(r => r.code === S.peerNum), peerOn = isPeerOnline(S.peerNum);
          backHost.innerHTML = `<button type="button" class="wa-nav-btn back" data-action="back-chats">${SVG_CHEV_RIGHT}</button>`;
          hdrAvatar.textContent = (contactName(S.peerNum)[0] || "س"); hdrAvatar.setAttribute("data-action", "open-peer-profile"); hdrAvatar.style.cursor = "pointer"; hdrAvatar.classList.toggle("peer-online-ring", peerOn);
          hdrBadge.textContent = grpObj ? (grpObj.kind==="channel"?"قناة":"مجموعة") : (roomObj ? "غرفة" : "E2EE");
          hdrAppTag.textContent = grpObj ? (grpObj.kind==="channel"?"SANAD · قناة رسمية":"SANAD · محادثة جماعية") : (roomObj ? "SANAD · غرفة مغلقة" : "SANAD · مشفرة بين الطرفين");
          titleEl.className = ""; titleEl.style.cssText = "color:var(--accent);font-size:16px;font-weight:900;"; titleEl.textContent = contactName(S.peerNum);
          document.getElementById("hdrSub").textContent = S.typingByPeer[S.peerNum] ? "يكتب الآن..." : `${peerOn?"● متصل":"○ غير متصل"} · ${S.peerNum}`;
          hdrInfo.classList.add("clickable"); hdrInfo.setAttribute("data-action", "open-peer-profile");
          hr.innerHTML = `<button type="button" class="btn sec mini" data-action="toggle-tsearch">🔎</button><div class="wa-call-pill"><button type="button" data-action="call-audio">${SVG_PHONE}</button><button type="button" data-action="call-video">${SVG_VIDEO}</button></div>`;
        } else if (S.tab === "chats" && S.chatView === "profile") {
          backHost.innerHTML = `<button type="button" class="wa-nav-btn back" data-action="back-thread">${SVG_CHEV_RIGHT}</button>`;
          hdrAvatar.textContent = (contactName(S.peerNum)[0] || "س"); hdrAppTag.textContent = "SANAD · بطاقة الطرف";
          titleEl.className = ""; titleEl.style.cssText = "color:var(--accent);font-size:16px;font-weight:900;"; titleEl.textContent = "معلومات جهة الاتصال";
          document.getElementById("hdrSub").textContent = contactName(S.peerNum); hr.innerHTML = "";
        } else if (S.tab === "settings" && S.setBranch !== "root") {
          backHost.innerHTML = `<button type="button" class="wa-nav-btn back" data-branch="root">${SVG_CHEV_RIGHT}</button>`;
          hdrAvatar.textContent = "س"; hdrAppTag.textContent = "SANAD · الإعدادات";
          titleEl.className = "sanad-hero-en"; titleEl.style.cssText = ""; titleEl.textContent = "SANAD";
          document.getElementById("hdrSub").textContent = S.myNum ? `${S.myNum} · ${S.presenceMode}` : "غير مفعّل";
          hr.innerHTML = `<button type="button" class="btn sec mini" data-action="toggle-theme">${S.theme==="dark"?"☀":"🌙"}</button>`;
        } else {
          backHost.innerHTML = ""; hdrAvatar.textContent = "س"; hdrAppTag.textContent = "سَنَد · تشفير طرف بطرف";
          titleEl.className = "sanad-hero-en"; titleEl.style.cssText = ""; titleEl.textContent = "SANAD";
          document.getElementById("hdrSub").textContent = S.myNum ? `${S.myNum} · ${S.presenceMode}` : "غير مفعّل";
          hr.innerHTML = `<button type="button" class="btn sec mini" data-action="toggle-drive">🚗</button><button type="button" class="btn sec mini" data-action="lock-now">🔒</button><button type="button" class="btn sec mini" data-action="toggle-theme">${S.theme==="dark"?"☀":"🌙"}</button><button type="button" class="btn pri mini" data-action="go-account">حسابي</button>`;
        }
      }

      function render(scrollToBottom = false) {
        pruneExpiredMessages(); applyChatBgPattern();
        const inThread = S.tab === "chats" && S.chatView === "thread", inProfile = S.tab === "chats" && S.chatView === "profile";
        document.body.classList.toggle("in-thread", inThread); document.body.classList.toggle("in-profile", inProfile);
        renderHdr(); syncComposerActionBtn(); updateCallTimers();
        const dockNav = document.getElementById("dockNav"); dockNav.classList.toggle("hidden", inThread || inProfile); if (!inThread && !inProfile) updateDockHeight();
        const peer = normPeer(S.peerNum || ""), peerLocked = !!(S.pinCode && S.lockedPeers[peer] && !S.unlockedPeers[peer]);
        const grpObj = S.groups.find(g => g.id === peer), channelLockedForUser = !!(grpObj && grpObj.kind === "channel" && grpObj.locked);
        document.getElementById("composer").classList.toggle("active", inThread && !peerLocked && !channelLockedForUser);
        const showSearch = (S.tab === "chats" && S.chatView === "list") || S.tab === "contacts", showRadioBar = !inThread && !inProfile && S.radioEnabledInSettings && S.radio.playing;
        document.getElementById("searchBar").classList.toggle("active", showSearch); document.getElementById("radioBar").classList.toggle("active", showRadioBar);
        document.body.classList.toggle("has-bar", !inThread && !inProfile && (showSearch || showRadioBar)); document.body.classList.toggle("has-both", !inThread && !inProfile && showSearch && showRadioBar);
        const rbHost = document.getElementById("replyBannerHost");
        if (rbHost) rbHost.innerHTML = S.editingId ? `<div class="reply-banner"><span>✏️ تعديل رسالة</span><button type="button" class="btn sec mini" data-action="clear-edit">✕</button></div>` : (S.replyTo ? `<div class="reply-banner"><span>↩ ${esc(S.replyTo.text)}</span><button type="button" class="btn sec mini" data-action="clear-reply">✕</button></div>` : "");
        const tabs = [["chats","💬","الدردشات",getTotalUnread()],["contacts","👥","الجهات",0],["calls","📞","المكالمات",0],["business","💼","الأعمال",0],["settings","⚙","الإعدادات",0]];
        document.getElementById("dock").innerHTML = tabs.map(([id,ic,lb,cnt]) => `<button type="button" class="tab-btn ${S.tab===id?"active":""}" data-tab="${id}">${cnt>0?`<span class="badge-cnt">${cnt}</span>`:""}<span class="tab-ic">${ic}</span><span>${lb}</span></button>`).join("");
        const view = document.getElementById("view"), q = (S.search || "").trim().toLowerCase();
        if (S.tab === "settings") { view.innerHTML = renderSettingsTree(); return; }
        if (inProfile) { view.innerHTML = renderPeerProfile(peer); return; }
        if (inThread) {
          if (peerLocked) { view.innerHTML = `<div class="card" style="margin-top:20px;"><div class="pad" style="text-align:center;"><strong>🔒 المحادثة مقفلة برمز PIN</strong><input id="peerPinInp" type="password" class="inp ltr" style="text-align:center;max-width:220px;margin:0 auto;" /><button type="button" class="btn pri" data-action="unlock-peer">فتح المحادثة</button></div></div>`; return; }
          const me = normPeer(S.myNum), isGroup = isGroupOrRoomId(peer), cMeta = !isGroup ? getContact(peer) : null, tq = (S.threadSearch || "").trim().toLowerCase();
          const authNotice = !S.myNum ? `<div class="auth-banner"><span>⚠️ الحساب غير مفعّل</span><button type="button" class="btn sec mini" data-action="go-account">حسابي</button></div>` : "";
          const blockNotice = cMeta?.blocked ? `<div class="auth-banner">🚫 ${tr("blockedPeer")}</div>` : "";
          const chNotice = channelLockedForUser ? `<div class="auth-banner" style="background:rgba(214,174,122,0.12);border-color:var(--border);color:var(--accent);">📢 قناة رسمية — النشر مخصص للمشرفين</div>` : "";
          const list = S.messages.filter(m => messageBelongsToPeer(m, peer, me) && (!tq || String(m.text || m.mediaName || "").toLowerCase().includes(tq)));
          view.innerHTML = `${authNotice}${blockNotice}${chNotice}<div class="thread-search ${S.threadSearchOpen?"open":""}"><input id="tSearchInp" class="inp" value="${esc(S.threadSearch)}" placeholder="بحث داخل المحادثة..." /></div><div class="chat-box"><span class="date-chip">اليوم · ${grpObj?(grpObj.kind==="channel"?"قناة":"مجموعة"):(isGroup?"غرفة":"خاص · E2EE")}</span>${list.map(renderMessageBubble).join("") || `<div class="muted" style="text-align:center;margin:auto;">لا توجد رسائل بعد</div>`}</div><div class="typing-bar" id="typingBar"></div>`;
          if (scrollToBottom) requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight));
          return;
        }
        if (S.tab === "chats") {
          const me = normPeer(S.myNum);
          const filterBar = `<div class="row"><button type="button" class="btn ${S.chatFilter==="all"?"pri":"sec"} mini" data-filter="all">الكل</button><button type="button" class="btn ${S.chatFilter==="personal"?"pri":"sec"} mini" data-filter="personal">شخصية</button><button type="button" class="btn ${S.chatFilter==="groups"?"pri":"sec"} mini" data-filter="groups">مجموعات</button><button type="button" class="btn ${S.chatFilter==="channels"?"pri":"sec"} mini" data-filter="channels">قنوات</button><button type="button" class="btn ${S.chatFilter==="rooms"?"pri":"sec"} mini" data-filter="rooms">غرف</button><button type="button" class="btn ${S.chatFilter==="archived"?"pri":"sec"} mini" data-filter="archived">الأرشيف</button></div>`;
          let createBox = "";
          if (S.chatFilter === "groups") createBox = `<div class="card"><div class="pad"><div class="row"><input id="newGrpName" class="inp" placeholder="اسم مجموعة جديدة..." style="flex:1;" /><button type="button" class="btn pri mini" data-action="create-group">+ إنشاء مجموعة</button></div></div></div>`;
          if (S.chatFilter === "channels") createBox = `<div class="card"><div class="pad"><div class="row"><input id="newChName" class="inp" placeholder="اسم قناة جديدة..." style="flex:1;" /><button type="button" class="btn pri mini" data-action="create-channel">+ إنشاء قناة</button></div></div></div>`;
          if (S.chatFilter === "rooms") createBox = `<div class="card"><div class="pad"><div class="row"><input id="newRoomName" class="inp" placeholder="اسم غرفة مغلقة جديدة..." style="flex:1;" /><button type="button" class="btn pri mini" data-action="create-room">+ إنشاء غرفة</button></div></div></div>`;
          const activityScore = (code) => { const p = normPeer(code); return (S.pinnedByPeer[p]?1e13:0) + (Number(S.unreadByPeer[p]||0)>0?5e12:0) + Number(S.lastActivityByPeer[p]||0); };
          let rows = "";
          if (S.chatFilter === "archived") {
            rows += S.contacts.filter(c => !!S.archivedByPeer[c.code] && (!q || c.name.toLowerCase().includes(q) || c.code.includes(q))).sort((a,b)=>activityScore(b.code)-activityScore(a.code)).map(c => `<div class="row-item" data-open-chat="${esc(c.code)}"><div class="row"><div class="avatar-wrap"><span class="avatar">${esc((c.name||"س")[0])}</span></div><div><strong>${esc(c.name)}</strong><div class="muted ltr">${esc(c.code)}</div></div></div><button type="button" class="btn sec mini" data-archive="${esc(c.code)}">استعادة</button></div>`).join("");
          } else {
            if (S.chatFilter === "all" || S.chatFilter === "personal") {
              rows += S.contacts.filter(c => !S.archivedByPeer[c.code] && (!q || c.name.toLowerCase().includes(q) || c.code.includes(q))).sort((a,b)=>activityScore(b.code)-activityScore(a.code)).map(c => { const lm = [...S.messages].reverse().find(m => messageBelongsToPeer(m, c.code, me)); const u = Number(S.unreadByPeer[c.code]||0); return `<div class="row-item" data-open-chat="${esc(c.code)}"><div class="row"><div class="avatar-wrap"><span class="avatar ${c.online?"peer-online-ring":""}">${esc((c.name||"س")[0])}</span>${c.online?`<span class="online-badge peer-online-dot"></span>`:""}</div><div><strong>${S.pinnedByPeer[c.code]?"📌 ":""}${c.fav?"★ ":""}${S.lockedPeers[c.code]?"🔒 ":""}${esc(c.name)}</strong><div class="chat-preview">${esc(lm?.text || lm?.mediaName || c.code)}</div></div></div><div class="chat-meta-col"><span class="muted ltr">${esc(lm?.time||"")}</span><div class="row">${u>0?`<span class="badge-cnt row-cnt">${u}</span>`:""}<button type="button" class="btn sec mini" data-archive="${esc(c.code)}">أرشفة</button>${navArrowHtml()}</div></div></div>`; }).join("");
            }
            if (S.chatFilter === "all" || S.chatFilter === "groups") rows += S.groups.filter(g => g.kind !== "channel" && (!q || g.name.toLowerCase().includes(q))).map(g => `<div class="row-item" data-open-chat="${esc(g.id)}"><div class="row"><span class="avatar">👥</span><div><strong>${esc(g.name)}</strong><div class="muted">مجموعة</div></div></div>${navArrowHtml()}</div>`).join("");
            if (S.chatFilter === "all" || S.chatFilter === "channels") rows += S.groups.filter(g => g.kind === "channel" && (!q || g.name.toLowerCase().includes(q))).map(g => `<div class="row-item" data-open-chat="${esc(g.id)}"><div class="row"><span class="avatar">📢</span><div><strong>${esc(g.name)}</strong><div class="muted">${g.locked?"قناة · نشر المشرف":"قناة · مفتوحة"}</div></div></div>${navArrowHtml()}</div>`).join("");
            if (S.chatFilter === "all" || S.chatFilter === "rooms") rows += S.rooms.filter(r => !q || r.name.toLowerCase().includes(q)).map(r => `<div class="row-item" data-open-chat="${esc(r.code)}"><div class="row"><span class="avatar">${r.locked?"🔐":"🔓"}</span><div><strong>${esc(r.name)}</strong><div class="muted">${r.locked?"غرفة مغلقة":"غرفة مفتوحة"}</div></div></div>${navArrowHtml()}</div>`).join("");
          }
          view.innerHTML = filterBar + createBox + `<div class="card">${rows || `<div class="pad muted">لا توجد محادثات بعد</div>`}</div>`; return;
        }
        if (S.tab === "contacts") {
          const list = S.contacts.filter(c => !q || c.name.toLowerCase().includes(q) || c.code.includes(q) || (c.role||"").toLowerCase().includes(q));
          view.innerHTML = `<div class="card"><div class="pad"><div class="grid2 stack-sm"><input id="cName" class="inp" placeholder="الاسم الكامل" /><input id="cRole" class="inp" placeholder="الصفة (اختياري)" /></div><div class="row"><input id="cNum" class="inp ltr" placeholder="88XXXXXX" maxlength="8" style="flex:1;" /><button type="button" class="btn pri" data-action="add-contact">حفظ جهة اتصال</button></div></div></div><div class="card">${list.map(c=>`<div class="row-item" data-open-chat="${esc(c.code)}"><div class="row"><div class="avatar-wrap"><span class="avatar ${c.online?"peer-online-ring":""}">${esc((c.name||"س")[0])}</span>${c.online?`<span class="online-badge peer-online-dot"></span>`:""}</div><div><strong>${c.fav?"★ ":""}${esc(c.name)}</strong><div class="muted ltr">${esc(c.code)}${c.role?" · "+esc(c.role):""}</div></div></div><div class="row"><button type="button" class="btn sec mini" data-vcf-peer="${esc(c.code)}">VCF</button><div class="wa-call-pill"><button type="button" data-call-peer="${esc(c.code)}">${SVG_PHONE}</button></div>${navArrowHtml()}</div></div>`).join("")}</div>`; return;
        }
        if (S.tab === "calls") {
          const selected = getContact(S.callTarget) || S.contacts[0], grpOptions = S.groups.filter(g=>g.kind==="group").map(g=>`<option value="${esc(g.id)}">${esc(g.name)}</option>`).join("");
          const quickChips = S.contacts.slice(0, 8).map(c=>`<button type="button" class="quick-chip ${c.code===S.callTarget?"active":""}" data-select-call-target="${esc(c.code)}">${c.online?`<span class="peer-online-dot" style="width:8px;height:8px;border:none;"></span>`:""}${esc(c.name)}</button>`).join("");
          const grouped = groupCallLogs(S.callLogs.slice(0, 20));
          view.innerHTML = `<div class="card"><div class="pad"><div class="row" style="justify-content:space-between;"><div class="row"><button type="button" class="btn ${S.callScope==="personal"?"pri":"sec"} mini" data-scope="personal">شخصية</button><button type="button" class="btn ${S.callScope==="group"?"pri":"sec"} mini" data-scope="group">مجموعات</button></div><button type="button" class="btn sec mini" data-action="toggle-keypad">${S.keypadOpen?"إخفاء اللوحة":"لوحة الأرقام"}</button></div>${S.callScope==="group"?`<select id="grpCallSel">${grpOptions}</select>`:`<div class="target-card"><div style="min-width:0;"><strong>${esc(selected?.name||"دعم سند")}</strong><div class="muted ltr">${esc(selected?.code||SUPPORT_CODE)}</div></div><span class="pill ok">${selected?.online?"● متصل":"جاهز"}</span></div><div class="quick-strip">${quickChips}</div>${S.keypadOpen?`<div class="dial-display-box"><input id="dialFreeInp" class="dial-input-free ltr" type="tel" inputmode="tel" placeholder="اكتب الرقم بحرية..." value="${esc(S.dial)}" /><button type="button" class="btn sec mini" data-action="dial-back">⌫</button><button type="button" class="btn danger mini" data-action="dial-clear">مسح</button></div><div class="keypad">${["1","2","3","4","5","6","7","8","9","*","0","#"].map(k=>`<button type="button" class="key" data-k="${k}">${k}</button>`).join("")}</div><div class="row"><button type="button" class="btn sec mini" data-k="+">+</button><button type="button" class="btn sec mini" style="flex:1;" data-action="select-dial-target">تحديد الرقم للاتصال فقط</button></div>`:""}`}<div class="grid2"><button type="button" class="btn ok" data-action="call-audio">${SVG_PHONE} اتصال</button><button type="button" class="btn pri" data-action="call-video">${SVG_VIDEO} فيديو</button></div></div></div><div class="card"><div class="pad">${grouped.map(c=>`<div class="row-item" data-call-peer="${esc(c.peer)}"><strong>${esc(contactName(c.peer))} ${c.count>1?`<span class="pill">×${c.count}</span>`:""}</strong><div class="row"><span class="pill">${c.scope==="group"?"جماعي":"خاص"}</span><span class="muted ltr">${esc(c.time)}</span>${navArrowHtml()}</div></div>`).join("")||`<div class="muted">—</div>`}</div></div>`; return;
        }
        const tickerItems = [...MARKET_TICKERS, ...MARKET_TICKERS].map(it=>`<span class="ticker-item"><span style="color:var(--accent);">${esc(it.sym)}</span><span class="ltr">${esc(it.val)}</span><span class="ltr ${it.up?"ticker-up":"ticker-down"}">${it.up?"▲":"▼"} ${esc(it.chg)}</span></span>`).join("");
        view.innerHTML = `<div class="card"><div class="pad"><div class="row" style="justify-content:space-between;"><span class="pill ok">SANAD Business & Global Markets</span><span class="muted">مباشر</span></div><div class="market-ticker-wrap"><div class="market-ticker-track">${tickerItems}</div></div><strong style="font-size:16px;">خدمات الأعمال والبث المرئي</strong><div class="grid2 stack-sm"><div class="plan-card"><strong>✈️ حجوزات الطيران</strong><span class="muted">تنسيق رحلات وتأكيدات</span></div><div class="plan-card"><strong>📦 شحن البضائع</strong><span class="muted">تتبع شحنات وتخليص</span></div><div class="plan-card"><strong>📺 البث الفضائي والمرئي</strong><span class="muted">قنوات سند وإعلانات المنصة</span></div><div class="plan-card"><strong>📣 التسويق المباشر</strong><span class="muted">حملات شركاء سند</span></div></div></div></div>`;
      }

      document.addEventListener("contextmenu", (e) => { if (S.priv.noCopy && e.target.closest(".bubble, .chat-box")) e.preventDefault(); });
      document.addEventListener("click", (e) => {
        if (e.target.closest("#notifToast") && S.lastNotifPeer) { S.peerNum = S.lastNotifPeer; S.tab = "chats"; S.chatView = "thread"; delete S.unreadByPeer[S.peerNum]; document.getElementById("notifToast").classList.remove("show"); syncAppBadge(); save(); scheduleRender(true); return; }
        if (!e.target.closest("#msgSheet, [data-msg-menu]")) closeMsgSheet();
        const vcfBtn = e.target.closest("[data-vcf-peer]"); if (vcfBtn) { e.stopPropagation(); downloadContactVcf(vcfBtn.dataset.vcfPeer); return; }
        const reactBtn = e.target.closest("[data-react]"); if (reactBtn && S.selectedMsgId) { const m = S.messages.find(x => x.id === S.selectedMsgId); if (m) { const emo = reactBtn.dataset.react; m.reactions = m.reactions || {}; m.reactions[emo] = (m.reactions[emo] || 0) + 1; save(); scheduleRender(); } closeMsgSheet(); return; }
        const archBtn = e.target.closest("[data-archive]"); if (archBtn) { e.stopPropagation(); const code = archBtn.dataset.archive; if (S.archivedByPeer[code]) delete S.archivedByPeer[code]; else S.archivedByPeer[code] = true; save(); scheduleRender(); return; }
        const msgMenu = e.target.closest("[data-msg-menu]"); if (msgMenu && !e.target.closest("[data-play-vn],[data-open-vo],a,video")) { const mid = msgMenu.dataset.msgMenu; if (S.messages.some(x => x.id === mid)) { S.selectedMsgId = mid; document.getElementById("msgSheet")?.classList.add("open"); } return; }
        const targetChip = e.target.closest("[data-select-call-target]"); if (targetChip) { S.callTarget = targetChip.dataset.selectCallTarget; S.dial = S.callTarget; save(); scheduleRender(); return; }
        const kBtn = e.target.closest("[data-k]"); if (kBtn) { const ch = kBtn.dataset.k, cur = cleanDialInput(S.dial || ""); S.dial = (ch === "+" ? (cur.startsWith("+") ? cur : "+" + cur) : (cur + ch)).slice(0, 16); const inp = document.getElementById("dialFreeInp"); if (inp) { inp.value = S.dial; inp.focus(); } return; }
        const tm = e.target.closest("[data-theme-mode]"); if (tm) { S.themeMode = tm.dataset.themeMode; applyTheme(); save(); scheduleRender(); return; }
        const bgPat = e.target.closest("[data-bg-pattern]"); if (bgPat) { S.chatBgPattern = bgPat.dataset.bgPattern; applyChatBgPattern(); save(); scheduleRender(); toast("تم تحديث الخلفية"); return; }
        const privEl = e.target.closest("[data-priv]"); if (privEl) { const k = privEl.dataset.priv; S.priv[k] = !S.priv[k]; document.body.classList.toggle("no-copy", !!S.priv.noCopy); save(); scheduleRender(); return; }
        const notifEl = e.target.closest("[data-notif]"); if (notifEl) { const k = notifEl.dataset.notif; S.notif[k] = !S.notif[k]; save(); scheduleRender(); return; }
        const lowEl = e.target.closest("[data-lowbw]"); if (lowEl) { const k = lowEl.dataset.lowbw; S.lowBw[k] = !S.lowBw[k]; save(); scheduleRender(); return; }

        const t = e.target.closest("[data-tab],[data-branch],[data-filter],[data-open-chat],[data-action],[data-call-peer],[data-play-vn],[data-open-vo],[data-pick],[data-select-plan],[data-switch-num],[data-presence],[data-scope],[data-flag]");
        if (!t) return;
        if (t.dataset.tab) { S.tab = t.dataset.tab; S.chatView = "list"; scheduleRender(); return; }
        if (t.dataset.branch) { S.tab = "settings"; S.setBranch = t.dataset.branch; scheduleRender(); return; }
        if (t.dataset.filter) { S.chatFilter = t.dataset.filter; scheduleRender(); return; }
        if (t.dataset.openChat) {
          S.peerNum = normPeer(t.dataset.openChat); S.replyTo = null; S.editingId = ""; S.threadSearchOpen = false; S.tab = "chats"; S.chatView = "thread";
          delete S.unreadByPeer[S.peerNum]; syncAppBadge(); save(); scheduleRender(true);
          if (S.priv.readReceipts && !isGroupOrRoomId(S.peerNum)) S.messages.filter(m => normPeer(m.from) === normPeer(S.peerNum) && !m.viewOnce && m.status !== "👁").forEach(m => sendWs({ type: "read_receipt", id: m.id, to: normPeer(S.peerNum), from: normPeer(S.myNum) }));
          return;
        }
        if (t.dataset.playVn) { e.stopPropagation(); toggleVoicePlayback(t.dataset.playVn, t.dataset.vnUrl); return; }
        if (t.dataset.callPeer) { e.stopPropagation(); startCall("audio", t.dataset.callPeer, isGroupOrRoomId(t.dataset.callPeer) ? "group" : "personal"); return; }
        if (t.dataset.openVo) { const m = S.messages.find(x => x.id === t.dataset.openVo); if (m && !m.openedOnce) { m.openedOnce = true; save(); scheduleRender(); const timer = setTimeout(() => { voTimers.delete(m.id); S.messages = S.messages.filter(x => x.id !== m.id); save(); scheduleRender(); }, 6000); voTimers.set(m.id, timer); } return; }
        if (t.dataset.presence) { S.presenceMode = t.dataset.presence; S.priv.hidePresence = S.presenceMode !== "online"; save(); sendWs({ type: "presence_update", sanadId: normPeer(S.myNum), presence: S.presenceMode }); scheduleRender(); return; }
        if (t.dataset.scope) { S.callScope = t.dataset.scope; scheduleRender(); return; }
        if (t.dataset.selectPlan) { S.selectedPlanId = t.dataset.selectPlan; S.plan = t.dataset.selectPlan; save(); scheduleRender(); return; }
        if (t.dataset.switchNum) { S.myNum = normalize88(t.dataset.switchNum); save(); scheduleRender(); toast(S.myNum); return; }
        if (t.dataset.flag) { const k = t.dataset.flag; S[k] = !S[k]; document.getElementById("e2eSw")?.classList.toggle("on", !!S.e2eNext); document.getElementById("voSw")?.classList.toggle("on", !!S.viewOnceNext); document.getElementById("silSw")?.classList.toggle("on", !!S.silentDispatch); save(); return; }
        if (t.dataset.pick) {
          document.getElementById("attachSheet").classList.remove("open");
          if (t.dataset.pick === "folder") { const fi = document.getElementById("folderInp"); fi.value = ""; fi.click(); return; }
          const inp = document.getElementById("fileInp"); inp.removeAttribute("capture");
          if (t.dataset.pick === "camera") { inp.accept = "image/*,video/*"; inp.setAttribute("capture", "environment"); } else if (t.dataset.pick === "gallery") inp.accept = "image/*,video/*,audio/*"; else inp.accept = "*/*";
          inp.value = ""; inp.click(); return;
        }
        const act = t.dataset.action;
        if (act === "open-peer-profile") { S.chatView = "profile"; closeMsgSheet(); scheduleRender(); }
        else if (act === "back-thread") { S.chatView = "thread"; scheduleRender(); }
        else if (act === "back-chats") { S.chatView = "list"; S.replyTo = null; S.editingId = ""; S.threadSearchOpen = false; closeMsgSheet(); scheduleRender(); }
        else if (act === "toggle-tsearch") { S.threadSearchOpen = !S.threadSearchOpen; scheduleRender(); }
        else if (act === "clear-reply") { S.replyTo = null; scheduleRender(); }
        else if (act === "clear-edit") { S.editingId = ""; const inp = document.getElementById("msgInp"); if (inp) { inp.value = ""; autoResizeTextarea(inp); } scheduleRender(); }
        else if (act === "copy-peer-num") { if (navigator.clipboard && S.peerNum) navigator.clipboard.writeText(S.peerNum).then(() => toast("تم نسخ الرقم")); }
        else if (act === "save-vcf") downloadContactVcf(S.peerNum);
        else if (act === "share-peer-card") { sendPayload({ text: `👤 بطاقة رقم سند: ${contactName(S.peerNum)} (${S.peerNum})` }); S.chatView = "thread"; scheduleRender(true); }
        else if (act === "create-group") { const name = (document.getElementById("newGrpName")?.value||"").trim(); if (!name) return toast("أدخل اسم المجموعة"); S.groups.unshift({ id: "grp-"+Date.now().toString().slice(-4), name, kind: "group", locked: false, allowCalls: true, members: [normPeer(S.myNum)||SUPPORT_CODE] }); save(); scheduleRender(); toast("تم إنشاء المجموعة"); }
        else if (act === "create-channel") { const name = (document.getElementById("newChName")?.value||"").trim(); if (!name) return toast("أدخل اسم القناة"); S.groups.unshift({ id: "chn-"+Date.now().toString().slice(-4), name, kind: "channel", locked: true, allowCalls: false, members: [] }); save(); scheduleRender(); toast("تم إنشاء القناة"); }
        else if (act === "create-room") { const name = (document.getElementById("newRoomName")?.value||"").trim(); if (!name) return toast("أدخل اسم الغرفة"); S.rooms.unshift({ code: "ROOM-"+Date.now().toString().slice(-4), name, locked: true, allowCalls: false }); save(); scheduleRender(); toast("تم إنشاء الغرفة"); }
        else if (act === "rename-group") { const g = S.groups.find(x => x.id === S.peerNum); const name = (document.getElementById("renameGrpInp")?.value||"").trim(); if (g && name) { g.name = name; save(); renderHdr(); toast("تم تحديث الاسم"); } }
        else if (act === "toggle-channel-lock") { const g = S.groups.find(x => x.id === S.peerNum); if (g) { g.locked = !g.locked; save(); scheduleRender(); } }
        else if (act === "toggle-room-lock") { const r = S.rooms.find(x => x.code === S.peerNum); if (r) { r.locked = !r.locked; save(); scheduleRender(); } }
        else if (act === "toggle-room-calls") { const r = S.rooms.find(x => x.code === S.peerNum); if (r) { r.allowCalls = !r.allowCalls; save(); scheduleRender(); } }
        else if (act === "delete-contact") { const target = normPeer(S.peerNum); askConfirm("حذف جهة الاتصال", `هل تريد حذف ${contactName(target)} نهائياً؟`, () => { S.contacts = S.contacts.filter(c => normPeer(c.code) !== target); delete S.archivedByPeer[target]; delete S.pinnedByPeer[target]; delete S.lockedPeers[target]; S.peerNum = SUPPORT_CODE; S.chatView = "list"; save(); scheduleRender(); }); }
        else if (act === "toggle-mute") { const c = ensureContactMeta(S.peerNum, contactName(S.peerNum)); if (c) { c.muted = !c.muted; save(); scheduleRender(); } }
        else if (act === "toggle-fav") { const c = ensureContactMeta(S.peerNum, contactName(S.peerNum)); if (c) { c.fav = !c.fav; save(); scheduleRender(); } }
        else if (act === "toggle-block") { const c = ensureContactMeta(S.peerNum, contactName(S.peerNum)); if (c) { c.blocked = !c.blocked; save(); scheduleRender(); } }
        else if (act === "toggle-peer-lock") { if (!S.pinCode) return toast("عيّن رمز PIN أولاً"); const p = S.peerNum; S.lockedPeers[p] = !S.lockedPeers[p]; if (!S.lockedPeers[p]) delete S.unlockedPeers[p]; save(); scheduleRender(); }
        else if (act === "unlock-peer") { const v = (document.getElementById("peerPinInp")?.value||"").trim(); if (v === S.pinCode) { S.unlockedPeers[S.peerNum] = true; scheduleRender(); } else toast("رمز PIN غير صحيح"); }
        else if (act === "cycle-ttl") { const p = S.peerNum, cur = Number(S.disappearByPeer[p]||0); S.disappearByPeer[p] = TTL_OPTIONS[(TTL_OPTIONS.findIndex(x=>x.sec===cur)+1)%TTL_OPTIONS.length].sec; save(); scheduleRender(); }
        else if (act === "clear-peer-chat") { askConfirm("مسح المحادثة", "هل تريد مسح جميع الرسائل؟", () => { const peer = normPeer(S.peerNum), me = normPeer(S.myNum); S.messages = S.messages.filter(m => !messageBelongsToPeer(m, peer, me)); save(); S.chatView = "thread"; scheduleRender(); }); }
        else if (act === "go-account") { S.tab = "settings"; S.setBranch = "account"; scheduleRender(); }
        else if (act === "toggle-theme") { S.themeMode = S.theme === "dark" ? "light" : "dark"; applyTheme(); save(); scheduleRender(); }
        else if (act === "toggle-drive") document.getElementById("driveScreen").classList.toggle("active");
        else if (act === "lock-now") { S.unlockedPeers = {}; document.getElementById("lockScreen").classList.add("active"); }
        else if (act === "unlock-pin") { const v = (document.getElementById("unlockPin")?.value||"").trim(); if (!S.pinCode || v === S.pinCode) document.getElementById("lockScreen").classList.remove("active"); else toast("PIN غير صحيح"); }
        else if (act === "save-pin") { S.pinCode = (document.getElementById("newPinInp")?.value||"").trim(); save(); toast("تم حفظ PIN"); }
        else if (act === "sync-now") { flushPendingQueue(); syncFromServer().then(() => toast("تمت المزامنة")); }
        else if (act === "prune-now") { pruneExpiredMessages(); scheduleRender(); toast("تم تنظيف المنتهية"); }
        else if (act === "check-update") { if (swRegistration) swRegistration.update().then(() => toast("OK")).catch(() => {}); else location.reload(); }
        else if (act === "enable-notif") { if ("Notification" in window) Notification.requestPermission().then(p => toast(p === "granted" ? "تم تفعيل الإشعارات" : "تم الرفض")); }
        else if (act === "toggle-sheet") document.getElementById("attachSheet").classList.toggle("open");
        else if (act === "close-sheet") document.getElementById("attachSheet").classList.remove("open");
        else if (act === "toggle-keypad") { S.keypadOpen = !S.keypadOpen; scheduleRender(); }
        else if (act === "dial-back") { S.dial = String(S.dial||"").slice(0,-1); const inp = document.getElementById("dialFreeInp"); if (inp) inp.value = S.dial; }
        else if (act === "dial-clear") { S.dial = ""; const inp = document.getElementById("dialFreeInp"); if (inp) inp.value = ""; }
        else if (act === "select-dial-target") { const digits = clean(S.dial); if (digits.length < 4) return toast("أدخل رقماً للاتصال"); S.callTarget = digits; save(); scheduleRender(); toast("تم تحديد الرقم: " + S.dial); }
        else if (act === "call-audio" || act === "call-video") { const dialDigits = clean(S.dial); const target = S.callScope === "group" ? (document.getElementById("grpCallSel")?.value || "grp-8801") : (S.tab === "chats" ? S.peerNum : (dialDigits.length >= 4 ? dialDigits : S.callTarget)); startCall(act === "call-video" ? "video" : "audio", target, S.callScope); }
        else if (act === "accept-call") acceptIncomingCall(); else if (act === "reject-call") rejectIncomingCall(); else if (act === "end-call") endCall(true);
        else if (act === "minimize-call") { S.call.minimized = true; renderCallOverlay(); } else if (act === "restore-call") { S.call.minimized = false; renderCallOverlay(); }
        else if (act === "toggle-speaker") { S.call.speaker = !S.call.speaker; renderCallOverlay(); } else if (act === "toggle-call-video") { S.call.kind = S.call.kind === "video" ? "audio" : "video"; renderCallOverlay(); }
        else if (act === "mute-call") { S.call.muted = !S.call.muted; localStream?.getAudioTracks().forEach(tr => { tr.enabled = !S.call.muted; }); renderCallOverlay(); }
        else if (act === "flip-camera") toast("تبديل الكاميرا");
        else if (act === "add-contact") { const res = upsertContactSystematic({ name: document.getElementById("cName")?.value, role: document.getElementById("cRole")?.value, code: document.getElementById("cNum")?.value }); if (!res.ok) return toast("أدخل الاسم ورقماً صحيحاً (88XXXXXX)"); scheduleRender(); toast("تم حفظ جهة الاتصال: " + res.name); }
        else if (act === "toggle-voice") startOrStopVoice(); else if (act === "voice-cancel") { stopVoiceRecorder("cancel"); clearVoicePreview(); } else if (act === "voice-pause-toggle") togglePauseVoice(); else if (act === "voice-preview-toggle") toggleVoicePreviewPlay(); else if (act === "voice-send-now") sendRecordedPreview();
        else if (act === "composer-primary") { const inp = document.getElementById("msgInp"); const t = (inp?.value||"").trim(); if (t) { inp.value = ""; autoResizeTextarea(inp); syncComposerActionBtn(); sendPayload({ text: t }); } else startOrStopVoice(); }
        else if (act === "gen-test-vn") { if (!S.myNum) registerOwnedNumber(issueUnique88(S.selectedPlanId)); S.messages.push({ id: "m_vn_"+Date.now(), scope: "personal", threadId: SUPPORT_CODE, from: SUPPORT_CODE, to: normPeer(S.myNum), kind: "audio", audioUrl: generateTestWavDataUrl(2.2), audioDur: "0:02", time: nowTime(), ts: Date.now(), status: "✓✓", reactions: {} }); touchActivity(SUPPORT_CODE, Date.now()); S.peerNum = SUPPORT_CODE; S.tab = "chats"; S.chatView = "thread"; save(); scheduleRender(true); }
        else if (act === "sim-incoming-call") showIncomingRing({ from: SUPPORT_CODE, kind: "audio", simulated: true });
        else if (act === "sim-test-notif") { playTone(784, 0.25); showInAppNotification(SUPPORT_CODE, "إشعار اختباري للمنظومة"); }
        else if (act === "send-loc") { document.getElementById("attachSheet").classList.remove("open"); sendPayload({ text: "📍 موقعي الحالي (مشاركة آمنة)" }); }
        else if (act === "send-card") { document.getElementById("attachSheet").classList.remove("open"); sendPayload({ text: `👤 بطاقة رقم سند: ${S.myNum || SUPPORT_CODE}` }); }
        else if (act === "req-otp") { const otp = String(Math.floor(100000 + Math.random() * 900000)); S.profile.otpSent = otp; S.profile.otpInput = otp; save(); scheduleRender(); toast(otp); }
        else if (act === "verify-otp") { if (!S.myNum) registerOwnedNumber(issueUnique88(S.selectedPlanId)); S.profile.verified = true; save(); scheduleRender(); toast(S.myNum); }
        else if (act === "issue-card") { const pl = PLANS.find(x => x.id === S.selectedPlanId) || PLANS[0]; const code = issueUnique88(pl.id); const voucherCode = `SND-${pl.prefix}-${Math.floor(1000+Math.random()*8999)}`; S.lastIssuedCard = { voucherCode, sanadNumber: code, holderName: S.cardForm.fullName || "SANAD" }; S.redeemInput = voucherCode; save(); scheduleRender(); toast(code); }
        else if (act === "redeem-card") { const code = valid88(S.lastIssuedCard?.sanadNumber) ? S.lastIssuedCard.sanadNumber : issueUnique88(S.selectedPlanId); registerOwnedNumber(code, S.selectedPlanId); save(); scheduleRender(); toast(code); }
        else if (act === "copy-voucher") { const vc = S.lastIssuedCard?.voucherCode; if (vc && navigator.clipboard) navigator.clipboard.writeText(vc).then(() => toast(vc)); }
        else if (act === "copy-otp") { const oc = S.profile.otpSent || S.profile.otpInput; if (oc && navigator.clipboard) navigator.clipboard.writeText(oc).then(() => toast(oc)); }
        else if (act === "send-ticket") { const msg = (S.ticketDraft||"").trim(); if (!msg) return toast("اكتب بلاغك أولاً"); apiPost("/api/support/ticket", { from: S.myNum || "guest", message: msg }, true); S.ticketDraft = ""; save(); scheduleRender(); toast("تم إرسال البلاغ"); }
        else if (act === "ask-reset") askConfirm("إعادة ضبط المصنع", "سيتم حذف البيانات المحلية.", () => { localStorage.removeItem(STORE_KEY); location.reload(); });
        else if (act === "confirm-cancel") closeConfirm(false); else if (act === "confirm-ok") closeConfirm(true);
        else if (act === "ai-voice-in") { const SR = window.SpeechRecognition || window.webkitSpeechRecognition; if (!SR) return toast("الإملاء الصوتي غير مدعوم"); if (speechRec && S.aiListening) { speechRec.stop(); S.aiListening = false; scheduleRender(); return; } speechRec = new SR(); speechRec.lang = S.language === "ar" ? "ar-SA" : S.language; S.aiListening = true; scheduleRender(); speechRec.onresult = (ev) => { S.aiDraft = (S.aiDraft ? S.aiDraft + " " : "") + (ev.results?.[0]?.[0]?.transcript || ""); S.aiListening = false; scheduleRender(); }; speechRec.onerror = speechRec.onend = () => { S.aiListening = false; scheduleRender(); }; speechRec.start(); }
        else if (act === "ai-speak-out") { const last = [...S.aiMsgs].reverse().find(m => m.role === "assistant"); if (last && "speechSynthesis" in window) { window.speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(last.text.replace(/\*\*/g, "")); u.lang = S.language === "ar" ? "ar-SA" : S.language; window.speechSynthesis.speak(u); } }
        else if (act === "ai-send") { const q = (S.aiDraft||"").trim(); if (!q) return; S.aiMsgs.push({ role: "user", text: q }, { role: "assistant", text: `• ${q}` }); S.aiDraft = ""; save(); scheduleRender(); apiPost("/api/ai/chat", { prompt: q, mode: S.profile.securityMode }).then(r => { if (r?.reply) { S.aiMsgs[S.aiMsgs.length-1].text = r.reply; save(); scheduleRender(); } }); }
        else if (act === "radio-play") { S.radioEnabledInSettings = true; startRadioLive(); } else if (act === "radio-stop") stopRadioLive();
        else if (act === "apply-update") { if (swRegistration?.waiting) swRegistration.waiting.postMessage({ type: "SKIP_WAITING" }); document.getElementById("updateBanner")?.classList.remove("show"); location.reload(); }
        else if (act === "msg-sheet-reply") { const m = S.messages.find(x => x.id === S.selectedMsgId); if (m) { S.editingId = ""; S.replyTo = { id: m.id, text: m.text || m.mediaName || "مرفق", from: m.from }; } closeMsgSheet(); scheduleRender(); }
        else if (act === "msg-sheet-edit") { const m = S.messages.find(x => x.id === S.selectedMsgId); if (m) { S.replyTo = null; S.editingId = m.id; closeMsgSheet(); scheduleRender(); const inp = document.getElementById("msgInp"); if (inp) { inp.value = m.text || ""; autoResizeTextarea(inp); syncComposerActionBtn(); inp.focus(); } } }
        else if (act === "msg-sheet-copy") { const m = S.messages.find(x => x.id === S.selectedMsgId); if (m?.text && navigator.clipboard) navigator.clipboard.writeText(m.text).then(() => toast("تم النسخ")); closeMsgSheet(); }
        else if (act === "msg-sheet-pin") { const id = S.selectedMsgId; if (id) { S.pinnedMsgIds[id] = !S.pinnedMsgIds[id]; save(); scheduleRender(); toast(S.pinnedMsgIds[id] ? "تم تثبيت الرسالة" : "تم إلغاء التثبيت"); } closeMsgSheet(); }
        else if (act === "msg-sheet-delete-me") { const m = S.messages.find(x => x.id === S.selectedMsgId); if (m) m.deletedForMe = true; closeMsgSheet(); save(); scheduleRender(); }
        else if (act === "msg-sheet-delete-both") { const id = S.selectedMsgId; S.messages = S.messages.filter(x => x.id !== id); sendWs({ type: "delete_message", id, to: normPeer(S.peerNum), from: normPeer(S.myNum) }); apiPost("/api/messages/delete", { id, scope: "both" }, true); closeMsgSheet(); save(); scheduleRender(); toast("تم الحذف من الطرفين"); }
      });

      document.addEventListener("change", (e) => { if (e.target?.id === "stationSel") { S.radio.station = e.target.value; save(); if (S.radio.playing) startRadioLive(); return; } const peer = e.target?.dataset?.ttlPeer; if (peer !== undefined) { S.disappearByPeer[peer] = Number(e.target.value||0); save(); } });
      document.addEventListener("input", (e) => {
        if (e.target?.id === "dialFreeInp") { S.dial = cleanDialInput(e.target.value); e.target.value = S.dial; return; }
        if (e.target?.id === "tSearchInp") { S.threadSearch = e.target.value; scheduleRender(); return; }
        if (e.target?.id === "msgInp") { autoResizeTextarea(e.target); syncComposerActionBtn(); if (S.priv.typingIndicator && S.peerNum && S.myNum) { sendWs({ type: "typing", from: normPeer(S.myNum), to: normPeer(S.peerNum), active: true }); clearTimeout(typingTimer); typingTimer = setTimeout(() => sendWs({ type: "typing", from: normPeer(S.myNum), to: normPeer(S.peerNum), active: false }), 1200); } }
        const b = e.target?.dataset?.bind; if (!b) return;
        if (b === "language") { S.language = e.target.value; applyLang(); save(); scheduleRender(); return; }
        if (b === "fontSize") { S.fontSize = Number(e.target.value||15.5); document.documentElement.style.setProperty("--fs", S.fontSize + "px"); save(); scheduleRender(); return; }
        if (b.startsWith("profile.")) S.profile[b.split(".")[1]] = e.target.value; else if (b.startsWith("cardForm.")) S.cardForm[b.split(".")[1]] = e.target.value; else S[b] = e.target.value;
        save(); if (b === "search") scheduleRender();
      });

      document.getElementById("msgInp").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); const t = (e.target.value||"").trim(); if (t) { e.target.value = ""; autoResizeTextarea(e.target); syncComposerActionBtn(); sendPayload({ text: t }); } } });
      document.getElementById("fileInp").onchange = (e) => { const f = e.target?.files?.[0]; if (!f || f.size > MAX_UPLOAD_BYTES) return toast("حجم الملف كبير"); const kind = f.type.startsWith("image/") ? "image" : f.type.startsWith("video/") ? "video" : f.type.startsWith("audio/") ? "audio" : "file"; const fr = new FileReader(); fr.onload = async () => { const dataUrl = String(fr.result||""); const up = await apiPost("/api/uploads", { kind, name: f.name, dataUrl, mimeType: f.type }); sendPayload({ kind, mediaName: f.name, mediaType: f.type, mediaUrl: up?.url || dataUrl, audioUrl: kind === "audio" ? (up?.url || dataUrl) : "" }); }; fr.readAsDataURL(f); };
      document.getElementById("folderInp").onchange = (e) => { const files = Array.from(e.target?.files||[]); if (!files.length) return; const folderName = (files[0].webkitRelativePath||"folder").split("/")[0]||"folder"; sendPayload({ kind: "folder", text: `📁 ${folderName} (${files.length})`, mediaName: folderName, folderEntries: files.map(f=>f.webkitRelativePath||f.name) }); };

      function syncViewportKb() { if (!window.visualViewport) return; const vv = window.visualViewport, kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)); document.documentElement.style.setProperty("--kb-offset", kb > 90 ? `${kb}px` : "0px"); if (kb > 90 && S.tab === "chats" && S.chatView === "thread") requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight)); }
      if (window.visualViewport) { window.visualViewport.addEventListener("resize", syncViewportKb); window.visualViewport.addEventListener("scroll", syncViewportKb); }
      window.addEventListener("blur", () => { if (S.priv.blurLeave) document.body.classList.add("privacy-blur"); });
      window.addEventListener("focus", () => document.body.classList.remove("privacy-blur"));
      document.addEventListener("visibilitychange", () => { if (document.visibilityState !== "visible") { if (S.priv.blurLeave) document.body.classList.add("privacy-blur"); document.getElementById("attachSheet").classList.remove("open"); closeMsgSheet(); if (S.pinCode || S.priv.autoLockLeave) S.unlockedPeers = {}; if (S.priv.autoLockLeave && S.pinCode) document.getElementById("lockScreen").classList.add("active"); save(); } else { document.body.classList.remove("privacy-blur"); flushPendingQueue(); syncFromServer(); pollCallSignals(); } });
      setInterval(pruneExpiredMessages, 15000);
      if ("serviceWorker" in navigator) { navigator.serviceWorker.register("/sw.js").then(reg => { swRegistration = reg; if (reg.waiting) document.getElementById("updateBanner")?.classList.add("show"); reg.addEventListener("updatefound", () => { const nw = reg.installing; nw?.addEventListener("statechange", () => { if (nw.state === "installed" && navigator.serviceWorker.controller) document.getElementById("updateBanner")?.classList.add("show"); }); }); }).catch(() => {}); }
      if ("Notification" in window && Notification.permission === "default") Notification.requestPermission().catch(() => {});
      load().then(() => { render(true); initWs(); flushPendingQueue(); syncFromServer(); pollCallSignals(); });
    })();
  </script>
</body>
</html>
