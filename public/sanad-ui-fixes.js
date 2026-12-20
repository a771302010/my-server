(function attachSanadUiFixes() {
  'use strict';
  if (window.SanadUiFixes) return;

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
        transform: translateZ(0);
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
        outline: 2px solid #2dd4bf !important;
        box-shadow: 0 0 0 6px rgba(45, 212, 191, 0.22), 0 0 20px rgba(45, 212, 191, 0.35) !important;
        transition: box-shadow 0.25s ease, outline-color 0.25s ease !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  let savedScrollY = 0;
  let isScrollLocked = false;
  let recordingTimer = null;
  let rafViewportId = 0;

  function updateViewportMetrics() {
    rafViewportId = 0;
    const vv = window.visualViewport;
    const height = vv ? vv.height : window.innerHeight;
    const offsetTop = vv ? vv.offsetTop : 0;
    const kb = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - offsetTop)) : 0;

    document.documentElement.style.setProperty('--sanad-vh', `${height * 0.01}px`);
    document.documentElement.style.setProperty('--sanad-kb', `${kb}px`);
  }

  function scheduleViewportUpdate() {
    if (rafViewportId) return;
    rafViewportId = requestAnimationFrame(updateViewportMetrics);
  }

  function lockBodyScroll() {
    if (isScrollLocked) return;
    savedScrollY = window.scrollY || window.pageYOffset || 0;
    isScrollLocked = true;
    document.body.style.top = `-${savedScrollY}px`;
    document.body.classList.add('sanad-lock-scroll');
  }

  function unlockBodyScroll() {
    if (!isScrollLocked) return;
    isScrollLocked = false;
    document.body.classList.remove('sanad-lock-scroll');
    document.body.style.top = '';
    window.scrollTo(0, savedScrollY);
  }

  function isVoiceRecordTarget(target) {
    if (!target || !target.closest) return false;
    return Boolean(
      target.closest('[data-record-voice], [data-voice-record], .voice-record-btn, .mic-btn, .ptt-btn')
    );
  }

  function isDialpadOrCallTarget(target) {
    if (!target || !target.closest) return false;
    return Boolean(
      target.closest('.dialpad, .keypad, .call-overlay, .call-modal, [data-call-sheet], [data-dialpad]')
    );
  }

  function isTextInputTarget(target) {
    if (!target || !target.closest) return false;
    return Boolean(
      target.closest('textarea, input[type="text"], input[type="search"], input[type="tel"], [contenteditable="true"]')
    );
  }

  function getActiveSanadId() {
    try {
      const s = globalThis.state;
      if (s && (s.activeCode || s.sanadCode || s.myCode)) {
        return String(s.activeCode || s.sanadCode || s.myCode).trim();
      }
    } catch (_) {}
    try {
      return String(localStorage.getItem('sanad_active_code') || localStorage.getItem('sanadCode') || '').trim();
    } catch (_) {
      return '';
    }
  }

  // إضاءة الباقات والبطاقات
  document.addEventListener('click', (ev) => {
    const tierEl = ev.target && ev.target.closest ? ev.target.closest('[data-tier], .tier-card') : null;
    if (tierEl) {
      document.querySelectorAll('.sanad-tier-lit').forEach((el) => el.classList.remove('sanad-tier-lit'));
      tierEl.classList.add('sanad-tier-lit');
    }
  }, true);

  // تثبيت الشاشة أثناء تسجيل الصوت
  document.addEventListener('pointerdown', (ev) => {
    if (isVoiceRecordTarget(ev.target)) {
      document.body.classList.add('sanad-recording-active');
      lockBodyScroll();
      clearTimeout(recordingTimer);
      recordingTimer = setTimeout(() => {
        setRecordingState(false);
      }, 120000);
    } else if (isDialpadOrCallTarget(ev.target)) {
      lockBodyScroll();
    }
  }, { passive: true, capture: true });

  function setRecordingState(active) {
    clearTimeout(recordingTimer);
    document.body.classList.toggle('sanad-recording-active', Boolean(active));
    if (!active && !document.querySelector('.call-overlay.is-open, .call-modal.is-open, [data-call-sheet].is-open')) {
      unlockBodyScroll();
    }
  }

  window.addEventListener('pointerup', () => setRecordingState(false), { passive: true });
  window.addEventListener('pointercancel', () => setRecordingState(false), { passive: true });

  // منع قفز الصفحة عند التركيز على الكتابة أو أرقام المكالمات
  document.addEventListener('focusin', (ev) => {
    if (isTextInputTarget(ev.target) || isDialpadOrCallTarget(ev.target)) {
      scheduleViewportUpdate();
    }
  }, true);

  document.addEventListener('focusout', () => {
    setTimeout(() => {
      scheduleViewportUpdate();
      if (!document.body.classList.contains('sanad-recording-active')) {
        unlockBodyScroll();
      }
    }, 120);
  }, true);

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', scheduleViewportUpdate, { passive: true });
    window.visualViewport.addEventListener('scroll', scheduleViewportUpdate, { passive: true });
  }
  window.addEventListener('resize', scheduleViewportUpdate, { passive: true });
  updateViewportMetrics();

  async function deleteMessageSafe(msgId, scope = 'both') {
    if (!msgId) return false;
    const cleanId = String(msgId).trim();
    const el = document.querySelector(`[data-msg-id="${CSS.escape(cleanId)}"]`);
    if (el) el.remove();

    try {
      if (typeof globalThis.state === 'object' && globalThis.state && Array.isArray(globalThis.state.messages)) {
        globalThis.state.messages = globalThis.state.messages.filter((m) => String(m && m.id) !== cleanId);
      }
    } catch (_) {}

    const actor = getActiveSanadId();

    try {
      const resp = await fetch('/api/messages/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: cleanId,
          messageId: cleanId,
          actor,
          from: actor,
          scope
        })
      });
      return resp.ok;
    } catch (_) {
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
