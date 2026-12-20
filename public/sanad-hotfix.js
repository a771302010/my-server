(function attachSanadHotfix() {
  'use strict';
  if (window.SanadHotfix) return;

  const SUPPORT_LINE = '88885059';
  const LEGACY_DUPLICATE = '88885050';
  const GROUP_PREFIX_RE = /^(grp-|chn-|ROOM-)/i;

  function isGroupId(id) {
    return GROUP_PREFIX_RE.test(String(id || '').trim());
  }

  function normalizePeer(id) {
    const s = String(id || '').trim();
    if (!s) return '';
    if (isGroupId(s)) return s;
    const digits = s.replace(/\D/g, '');
    if (digits === LEGACY_DUPLICATE || digits === '88888888') return SUPPORT_LINE;
    return digits || s;
  }

  // 1) منع وميض/إعادة تحميل الشاشة عند وصول إشعار تحديث الخدمة (SW)
  function neutralizeForcedReload() {
    const origReload = window.location.reload.bind(window.location);
    let allowManualReload = false;

    window.SanadAllowReload = function () {
      allowManualReload = true;
      origReload();
    };

    window.addEventListener('message', (ev) => {
      const data = ev && ev.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'SANAD_SW_UPDATED' || data.type === 'SW_UPDATED') {
        // إخفاء أي بانر إجباري دون إعادة تحميل مفاجئة
        document.querySelectorAll('[data-sw-banner], .sw-update-banner, .update-toast').forEach((el) => {
          el.setAttribute('data-silent-update', '1');
        });
      }
    });

    // حارس يمنع reload التلقائي أثناء الكتابة أو التسجيل أو المكالمة
    try {
      Object.defineProperty(window.location, 'reload', {
        configurable: true,
        value: function guardedReload() {
          const busy =
            document.body.classList.contains('sanad-recording-active') ||
            document.body.classList.contains('sanad-lock-scroll') ||
            Boolean(document.querySelector('.call-overlay.is-open, .call-modal.is-open, [data-call-sheet].is-open'));
          if (busy && !allowManualReload) return;
          return origReload();
        }
      });
    } catch (_) {}
  }

  // 2) تنظيف تكرار الدعم (88885050 -> 88885059) في الواجهة والحالة المحلية
  function deduplicateContactsDom() {
    const seenSupport = { value: false };
    const candidates = document.querySelectorAll(
      '[data-contact-code], [data-peer], .contact-item, .contact-card, .directory-row'
    );

    candidates.forEach((el) => {
      const raw =
        el.getAttribute('data-contact-code') ||
        el.getAttribute('data-peer') ||
        el.textContent ||
        '';
      const norm = normalizePeer(raw);
      if (norm === SUPPORT_LINE) {
        if (seenSupport.value) {
          el.remove();
        } else {
          seenSupport.value = true;
          el.setAttribute('data-contact-code', SUPPORT_LINE);
          if (el.innerHTML.includes(LEGACY_DUPLICATE)) {
            el.innerHTML = el.innerHTML.replaceAll(LEGACY_DUPLICATE, SUPPORT_LINE);
          }
        }
      }
    });

    try {
      const st = globalThis.state;
      if (st && st.contacts && typeof st.contacts === 'object') {
        delete st.contacts[LEGACY_DUPLICATE];
        if (!st.contacts[SUPPORT_LINE]) {
          st.contacts[SUPPORT_LINE] = {
            code: SUPPORT_LINE,
            name: 'دعم سند المباشر',
            savedInPhonebook: true
          };
        }
      }
    } catch (_) {}
  }

  // 3) عزل الرسائل الخاصة عن الجماعية ومنع الخلط في العرض
  function messageMatchesThread(msg, threadId, viewerId) {
    if (!msg || !threadId) return false;
    const t = String(threadId).trim();
    const to = String(msg.to || msg.threadId || '').trim();
    const from = String(msg.from || msg.senderId || '').trim();

    if (isGroupId(t)) {
      return to === t || String(msg.threadId || '') === t;
    }
    if (isGroupId(to) || isGroupId(msg.threadId || '')) return false;

    const nT = normalizePeer(t);
    const nFrom = normalizePeer(from);
    const nTo = normalizePeer(to);
    const nViewer = normalizePeer(viewerId);

    if (nViewer) {
      return (nFrom === nViewer && nTo === nT) || (nFrom === nT && nTo === nViewer);
    }
    return nFrom === nT || nTo === nT;
  }

  // 4) تثبيت حقول الإدخال والراديو والمكالمات المباشرة
  function installStabilityGuards() {
    const style = document.createElement('style');
    style.id = 'sanad-hotfix-style';
    style.textContent = `
      html, body, #app, .app-shell {
        max-width: 100vw !important;
        overflow-x: hidden !important;
      }
      .chat-thread, .messages-list, .thread-messages {
        overscroll-behavior-y: contain !important;
        scroll-anchor: auto;
      }
      .composer, .chat-composer, [data-composer] {
        position: sticky;
        bottom: env(safe-area-inset-bottom, 0px);
        z-index: 30;
      }
    `;
    (document.head || document.documentElement).appendChild(style);

    const observer = new MutationObserver(() => {
      deduplicateContactsDom();
    });
    if (document.body) {
      observer.observe(document.body, { childList: true, subtree: true });
    }
  }

  neutralizeForcedReload();
  installStabilityGuards();
  deduplicateContactsDom();

  window.SanadHotfix = {
    SUPPORT_LINE,
    normalizePeer,
    isGroupId,
    messageMatchesThread,
    deduplicateContactsDom
  };
})();
