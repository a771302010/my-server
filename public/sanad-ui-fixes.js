// File: public/sanad-ui-fixes.js
(function attachSanadUiFixes() {
  'use strict';
  if (window.SanadUiFixes) return;

  const API_BASES = ['', 'https://my-server-t0s5.onrender.com'];
  const STYLE_ID = 'sanad-ui-fixes-style';

  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      :root {
        --sanad-vh: 1vh;
        --sanad-kb: 0px;
      }

      html, body {
        max-width: 100vw !important;
        overflow-x: hidden !important;
        overscroll-behavior-x: none;
        -webkit-text-size-adjust: 100%;
      }

      /* تثبيت الشريط العلوي واللوجو بشكل دائم وطبيعي */
      header, .topbar, .app-header, [data-app-header] {
        position: sticky !important;
        top: 0 !important;
        z-index: 60 !important;
        padding-top: max(10px, env(safe-area-inset-top, 0px)) !important;
        transform: translate3d(0, 0, 0);
        backface-visibility: hidden;
      }

      /* منع القفز والـ Zoom التلقائي عند الكتابة في أي حقل رقم أو اسم */
      input, textarea, select, [contenteditable="true"] {
        font-size: 16px !important;
        scroll-margin-top: 96px !important;
        scroll-margin-bottom: 140px !important;
        touch-action: manipulation;
      }

      /* ثبات إضافي لحقول الأرقام وجهات الاتصال */
      input[type="tel"],
      input[type="number"],
      input[inputmode="numeric"],
      input[inputmode="tel"] {
        font-variant-numeric: tabular-nums;
      }

      body.sanad-lock-scroll {
        position: fixed !important;
        width: 100% !important;
        left: 0 !important;
        right: 0 !important;
        overflow: hidden !important;
        overscroll-behavior: none !important;
      }

      body.sanad-recording-active,
      body.sanad-recording-active * {
        -webkit-user-select: none !important;
        user-select: none !important;
        -webkit-touch-callout: none !important;
      }

      .chat-thread, .messages-list, .thread-messages, [data-chat-scroll] {
        overscroll-behavior-y: contain;
        -webkit-overflow-scrolling: touch;
      }

      .composer, .chat-composer, .message-composer, [data-composer] {
        transform: translate3d(0, calc(-1 * var(--sanad-kb)), 0);
        transition: transform 0.14s cubic-bezier(0.22, 1, 0.36, 1);
        will-change: transform;
        touch-action: manipulation;
      }

      .call-overlay, .call-modal, .dialpad, .keypad, [data-call-sheet], [data-dialpad] {
        position: fixed;
        inset: 0;
        max-width: 100vw;
        max-height: calc(var(--sanad-vh) * 100);
        overscroll-behavior: contain;
        touch-action: manipulation;
      }

      .msg-bubble, .message-card, [data-msg-id] {
        max-width: min(100%, 560px) !important;
        overflow-wrap: anywhere !important;
      }

      .msg-bubble img, .message-card img, [data-msg-id] img {
        max-width: 72px !important;
        max-height: 72px !important;
        object-fit: cover !important;
        border-radius: 8px !important;
      }

      .sanad-tier-lit {
        outline: 2px solid #d4af37 !important;
        box-shadow: 0 0 0 6px rgba(212, 175, 55, 0.22), 0 0 20px rgba(30, 64, 175, 0.35) !important;
        transition: box-shadow 0.25s ease, outline-color 0.25s ease !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  let savedScrollY = 0;
  let isScrollLocked = false;
  let isRecordingActive = false;
  let recordingTimer = null;
  let focusOutTimer = null;
  let scrollEnsureTimer = null;
  let rafViewportId = 0;

  function digitsOnly(val) {
    return String(val || '')
      .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1776))
      .replace(/\D/g, '');
  }

  function safeCssEscape(val) {
    const str = String(val ?? '');
    if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
      return CSS.escape(str);
    }
    return str.replace(/([^\w-])/g, '\\$1');
  }

  function getAuthToken() {
    try {
      return localStorage.getItem('sanad_session_token') || localStorage.getItem('sanadToken') || '';
    } catch (_) {
      return '';
    }
  }

  function updateViewportMetrics() {
    rafViewportId = 0;
    const vv = window.visualViewport;
    const layoutHeight = document.documentElement.clientHeight || window.innerHeight;
    const height = vv ? vv.height : layoutHeight;
    const offsetTop = vv ? vv.offsetTop : 0;
    const kb = vv ? Math.max(0, Math.round(layoutHeight - vv.height - offsetTop)) : 0;
    const kbPx = `${kb > 80 ? kb : 0}px`;

    document.documentElement.style.setProperty('--sanad-vh', `${height * 0.01}px`);
    document.documentElement.style.setProperty('--sanad-kb', kbPx);
    document.documentElement.style.setProperty('--sanad-app-height', `${Math.round(height)}px`);
    document.documentElement.style.setProperty('--sanad-kb-offset', kbPx);
  }

  function scheduleViewportUpdate() {
    if (rafViewportId) return;
    rafViewportId = requestAnimationFrame(updateViewportMetrics);
  }

  function isEditableEl(el) {
    return Boolean(
      el &&
      el.closest &&
      el.closest('textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]), select, [contenteditable="true"]')
    );
  }

  function keepFocusedFieldVisible(el) {
    if (!isEditableEl(el)) return;
    clearTimeout(scrollEnsureTimer);
    scrollEnsureTimer = setTimeout(() => {
      try {
        const rect = el.getBoundingClientRect();
        const vv = window.visualViewport;
        const visibleBottom = vv ? vv.height : window.innerHeight;
        const headerEl = document.querySelector('header, .topbar, .app-header, [data-app-header]');
        const headerBottom = headerEl ? Math.min(headerEl.getBoundingClientRect().bottom, 120) : 72;

        // تمرير هادئ فقط إذا كان الحقل فعلاً مخفياً خلف الكيبورد أو تحت الهيدر
        if (rect.top < headerBottom + 8 || rect.bottom > visibleBottom - 16) {
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      } catch (_) {}
    }, 180);
  }

  function hasOpenCallSheet() {
    return Boolean(
      document.querySelector(
        '.call-overlay.is-open, .call-modal.is-open, [data-call-sheet].is-open, .call-overlay.active, .call-modal.active'
      )
    );
  }

  function lockBodyScroll() {
    if (isScrollLocked) return;
    savedScrollY = window.scrollY || window.pageYOffset || 0;
    isScrollLocked = true;
    document.body.style.top = `-${savedScrollY}px`;
    document.body.classList.add('sanad-lock-scroll');
  }

  function unlockBodyScroll() {
    if (!isScrollLocked) {
      document.body?.classList.remove('sanad-lock-scroll');
      if (document.body?.style.top) document.body.style.top = '';
    } else {
      const y = savedScrollY;
      isScrollLocked = false;
      document.body.classList.remove('sanad-lock-scroll');
      document.body.style.top = '';
      requestAnimationFrame(() => window.scrollTo(0, y));
    }
    if (window.SanadRtcDiag?.unlockAndroidViewport) {
      window.SanadRtcDiag.unlockAndroidViewport();
    }
  }

  function isVoiceRecordTarget(target) {
    return Boolean(
      target &&
      target.closest &&
      target.closest('[data-record-voice], [data-voice-record], .voice-record-btn, .mic-btn, .ptt-btn')
    );
  }

  function isDialpadOrCallTarget(target) {
    return Boolean(
      target &&
      target.closest &&
      target.closest('.dialpad, .keypad, .call-overlay, .call-modal, [data-call-sheet], [data-dialpad]')
    );
  }

  function getActiveSanadId() {
    try {
      const s = globalThis.state || globalThis.S;
      if (s && (s.activeCode || s.sanadCode || s.myCode || s.myNum)) {
        return digitsOnly(s.activeCode || s.sanadCode || s.myCode || s.myNum);
      }
    } catch (_) {}
    try {
      return digitsOnly(
        window.__SANAD_ACTIVE_ID__ ||
          localStorage.getItem('sanad_active_code') ||
          localStorage.getItem('sanadCode') ||
          localStorage.getItem('sanad_active_number') ||
          localStorage.getItem('sanadId') ||
          ''
      );
    } catch (_) {
      return '';
    }
  }

  function setRecordingState(active) {
    clearTimeout(recordingTimer);
    isRecordingActive = Boolean(active);
    document.body.classList.toggle('sanad-recording-active', isRecordingActive);

    if (isRecordingActive) {
      lockBodyScroll();
      recordingTimer = setTimeout(() => setRecordingState(false), 120000);
    } else if (!hasOpenCallSheet()) {
      unlockBodyScroll();
    }
  }

  // إضاءة الباقات والبطاقات
  document.addEventListener('click', (ev) => {
    const tierEl = ev.target && ev.target.closest ? ev.target.closest('[data-tier], .tier-card') : null;
    if (!tierEl) return;
    document.querySelectorAll('.sanad-tier-lit').forEach((el) => el.classList.remove('sanad-tier-lit'));
    tierEl.classList.add('sanad-tier-lit');
  }, true);

  // تثبيت الشاشة أثناء تسجيل الصوت فقط (دون قفل مفاجئ للوحة الاتصال أثناء النقر)
  document.addEventListener('pointerdown', (ev) => {
    if (isVoiceRecordTarget(ev.target)) {
      setRecordingState(true);
    }
  }, { passive: true, capture: true });

  const stopRecordingHandler = () => {
    if (isRecordingActive) setRecordingState(false);
  };
  window.addEventListener('pointerup', stopRecordingHandler, { passive: true });
  window.addEventListener('pointercancel', stopRecordingHandler, { passive: true });
  window.addEventListener('touchend', stopRecordingHandler, { passive: true });
  window.addEventListener('touchcancel', stopRecordingHandler, { passive: true });

  window.addEventListener('pageshow', () => {
    if (!isRecordingActive && !hasOpenCallSheet()) unlockBodyScroll();
    scheduleViewportUpdate();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && !isRecordingActive && !hasOpenCallSheet()) {
      unlockBodyScroll();
      scheduleViewportUpdate();
    }
  });

  // تحديث أبعاد الإطار والكيبورد دون «الهروب» من الحقل أو المسح المفاجئ
  document.addEventListener('focusin', (ev) => {
    clearTimeout(focusOutTimer);
    if (isEditableEl(ev.target) || isDialpadOrCallTarget(ev.target)) {
      scheduleViewportUpdate();
      keepFocusedFieldVisible(ev.target);
    }
  }, true);

  document.addEventListener('focusout', () => {
    clearTimeout(focusOutTimer);
    focusOutTimer = setTimeout(() => {
      // لا تفك القفل ولا تحرك الشاشة إذا كان المستخدم ما زال يكتب أو انتقل لحقل آخر
      if (isEditableEl(document.activeElement)) return;
      scheduleViewportUpdate();
      if (!isRecordingActive && !hasOpenCallSheet()) {
        unlockBodyScroll();
      }
    }, 260);
  }, true);

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleViewportUpdate, { passive: true });
    window.visualViewport.addEventListener('scroll', scheduleViewportUpdate, { passive: true });
  }
  window.addEventListener('resize', scheduleViewportUpdate, { passive: true });
  updateViewportMetrics();

  async function deleteMessageSafe(msgId, scope = 'both', options = {}) {
    if (!msgId) return false;
    const cleanId = String(msgId).trim();
    const actor = getActiveSanadId();
    const token = getAuthToken();
    const optimistic = options.optimistic !== false;

    const el = document.querySelector(`[data-msg-id="${safeCssEscape(cleanId)}"]`);
    const parent = el ? el.parentNode : null;
    const nextSibling = el ? el.nextSibling : null;

    let prevMessages = null;
    try {
      if (typeof globalThis.state === 'object' && globalThis.state && Array.isArray(globalThis.state.messages)) {
        prevMessages = globalThis.state.messages.slice();
        if (optimistic) {
          globalThis.state.messages = globalThis.state.messages.filter((m) => String(m && m.id) !== cleanId);
        }
      }
    } catch (_) {}

    if (optimistic && el) el.remove();

    try {
      let deletedOk = false;
      for (const base of API_BASES) {
        const isSameOrigin = base === '' || base === window.location.origin;
        const headers = { 'Content-Type': 'application/json' };
        if (actor) headers['x-sanad-id'] = actor;
        if (isSameOrigin && token) headers.Authorization = `Bearer ${token}`;

        try {
          const resp = await fetch(`${base}/api/messages/delete`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              id: cleanId,
              messageId: cleanId,
              actor,
              actorId: actor,
              from: actor,
              scope
            })
          });
          if (resp.ok) {
            deletedOk = true;
            break;
          }
        } catch (_) {}
      }

      if (!deletedOk) {
        if (optimistic && parent && el) parent.insertBefore(el, nextSibling);
        if (optimistic && prevMessages && globalThis.state) globalThis.state.messages = prevMessages;
        return false;
      }

      if (!optimistic) {
        if (el) el.remove();
        if (prevMessages && globalThis.state) {
          globalThis.state.messages = prevMessages.filter((m) => String(m && m.id) !== cleanId);
        }
      }
      return true;
    } catch (_) {
      if (optimistic && parent && el) parent.insertBefore(el, nextSibling);
      if (optimistic && prevMessages && globalThis.state) globalThis.state.messages = prevMessages;
      return false;
    }
  }

  window.SanadUiFixes = {
    deleteMessageSafe,
    lockBodyScroll,
    unlockBodyScroll,
    setRecordingState,
    refreshViewport: updateViewportMetrics
  };
})();
