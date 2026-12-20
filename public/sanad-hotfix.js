/**
 * Sanad Hotfix (v2.1.0 - Complete, Self-Contained & Auto-Binding)
 * منظومة سند الرقمية الذكية - حزمة الاستقرار الكاملة والربط التلقائي مع index.html
 *
 * الاستخدام:
 * 1) ضعه في ملف مستقل مثل /sanad-hotfix.js وارفعـه عبر Working Copy إلى Render.
 * 2) في index.html يكفي تضمينه قبل نهاية </body> دون تعديل كبير للملف:
 *    <script src="/sanad-hotfix.js"></script>
 */
(function attachSanadHotfix() {
  'use strict';

  if (window.SanadHotfix && window.SanadHotfix.__version === '2.1.0') {
    window.SanadHotfix.bindApp();
    return;
  }

  const SUPPORT_LINE = '88885059';
  const LEGACY_DUPLICATE = '88885050';
  const LEGACY_WILDCARD = '88888888';
  const GROUP_PREFIX_RE = /^(grp-|chn-|ROOM-)/i;

  function isGroupId(id) {
    return GROUP_PREFIX_RE.test(String(id || '').trim());
  }

  function normalizePeer(id) {
    const s = String(id || '').trim();
    if (!s) return '';
    if (isGroupId(s)) return s;
    const digits = s.replace(/\D/g, '');
    if (digits === LEGACY_DUPLICATE || digits === LEGACY_WILDCARD) {
      return SUPPORT_LINE;
    }
    return digits || s;
  }

  // -------------------------------------------------------------------------
  // 1) منع وميض/إعادة تحميل الشاشة عند وصول إشعار تحديث الخدمة (SW)
  // -------------------------------------------------------------------------
  function neutralizeForcedReload() {
    const origReload = window.location.reload.bind(window.location);
    let allowManualReload = false;
    let reloadTimer = null;

    function isUserBusy() {
      const body = document.body;
      const busyByClass =
        body &&
        (body.classList.contains('sanad-recording-active') ||
          body.classList.contains('sanad-lock-scroll') ||
          body.classList.contains('sanad-typing-active'));

      const activeInput = document.activeElement;
      const busyByInput =
        activeInput &&
        (activeInput.tagName === 'TEXTAREA' ||
          (activeInput.tagName === 'INPUT' &&
            ['text', 'search', 'tel', 'number'].includes((activeInput.type || '').toLowerCase())) ||
          activeInput.isContentEditable);

      const busyByOverlay = Boolean(
        document.querySelector(
          '.call-overlay.is-open, .call-modal.is-open, [data-call-sheet].is-open, .radio-live-lock'
        )
      );

      return Boolean(
        busyByClass ||
          busyByOverlay ||
          (busyByInput && String(activeInput.value || '').trim().length > 0)
      );
    }

    window.SanadAllowReload = function SanadAllowReload() {
      allowManualReload = true;
      if (reloadTimer) {
        clearInterval(reloadTimer);
        reloadTimer = null;
      }
      origReload();
    };

    window.addEventListener('message', (ev) => {
      const data = ev && ev.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'SANAD_SW_UPDATED' || data.type === 'SW_UPDATED') {
        document
          .querySelectorAll('[data-sw-banner], .sw-update-banner, .update-toast')
          .forEach((el) => {
            el.setAttribute('data-silent-update', '1');
            el.classList.add('is-deferred-update');
          });
      }
    });

    try {
      Object.defineProperty(window.location, 'reload', {
        configurable: true,
        value: function guardedReload() {
          if (allowManualReload) {
            allowManualReload = false;
            return origReload();
          }
          if (isUserBusy()) {
            if (!reloadTimer) {
              reloadTimer = setInterval(() => {
                if (!isUserBusy()) {
                  clearInterval(reloadTimer);
                  reloadTimer = null;
                  origReload();
                }
              }, 2500);
            }
            return;
          }
          return origReload();
        }
      });
    } catch (_) {}
  }

  // -------------------------------------------------------------------------
  // 2) تنظيف تكرار الدعم (88885050 / 88888888 -> 88885059) في الواجهة والحالة
  // -------------------------------------------------------------------------
  let dedupScheduled = false;

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function replaceLegacySupportInDom(rootEl) {
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    const legacyRe = new RegExp(
      `(${escapeRegExp(LEGACY_DUPLICATE)}|${escapeRegExp(LEGACY_WILDCARD)})`,
      'g'
    );
    const nodes = [];
    let current;
    while ((current = walker.nextNode())) {
      if (current.nodeValue && legacyRe.test(current.nodeValue)) {
        nodes.push(current);
      }
    }
    nodes.forEach((node) => {
      node.nodeValue = node.nodeValue.replace(legacyRe, SUPPORT_LINE);
    });
  }

  function scrubStore(store) {
    if (!store || typeof store !== 'object') return store;

    if (Array.isArray(store.contacts)) {
      const dedup = new Map();
      for (const c of store.contacts) {
        const code = normalizePeer(c && c.code);
        if (!code) continue;
        const prev = dedup.get(code);
        dedup.set(code, prev ? { ...prev, ...c, code } : { ...c, code });
      }
      store.contacts = Array.from(dedup.values());
    }

    if (Array.isArray(store.messages)) {
      store.messages = store.messages.filter((m) => {
        if (!m || m.deletedForBoth) return false;
        const to = String(m.to || '').trim();
        const threadId = String(m.threadId || '').trim();
        if (isGroupId(to) || isGroupId(threadId)) {
          m.scope = 'group';
          m.threadId = threadId || to;
        } else {
          m.scope = 'personal';
          m.from = normalizePeer(m.from);
          m.to = normalizePeer(m.to);
        }
        return true;
      });
    }

    return store;
  }

  function deduplicateContactsDom() {
    let seenSupport = false;
    const candidates = document.querySelectorAll(
      '[data-contact-code], [data-peer], .contact-item, .contact-card, .directory-row'
    );

    candidates.forEach((el) => {
      if (el.closest('.chat-thread, .messages-list, .thread-messages')) return;

      const raw =
        el.getAttribute('data-contact-code') ||
        el.getAttribute('data-peer') ||
        el.textContent ||
        '';
      const norm = normalizePeer(raw);

      if (norm === SUPPORT_LINE) {
        if (seenSupport) {
          el.remove();
        } else {
          seenSupport = true;
          if (el.hasAttribute('data-contact-code')) {
            el.setAttribute('data-contact-code', SUPPORT_LINE);
          }
          if (el.hasAttribute('data-peer')) {
            el.setAttribute('data-peer', SUPPORT_LINE);
          }
          replaceLegacySupportInDom(el);
        }
      }
    });

    try {
      const st = globalThis.state;
      if (st && typeof st === 'object') {
        if (st.contacts && typeof st.contacts === 'object' && !Array.isArray(st.contacts)) {
          const legacyContact = st.contacts[LEGACY_DUPLICATE] || st.contacts[LEGACY_WILDCARD];
          delete st.contacts[LEGACY_DUPLICATE];
          delete st.contacts[LEGACY_WILDCARD];

          if (!st.contacts[SUPPORT_LINE]) {
            st.contacts[SUPPORT_LINE] = {
              code: SUPPORT_LINE,
              name: (legacyContact && legacyContact.name) || 'دعم سند المباشر',
              savedInPhonebook: true
            };
          } else {
            st.contacts[SUPPORT_LINE].code = SUPPORT_LINE;
          }
        }
        scrubStore(st);
      }
    } catch (_) {}
  }

  function scheduleDeduplicateContactsDom() {
    if (dedupScheduled) return;
    dedupScheduled = true;
    const run = () => {
      dedupScheduled = false;
      deduplicateContactsDom();
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(run);
    } else {
      setTimeout(run, 16);
    }
  }

  // -------------------------------------------------------------------------
  // 3) عزل الرسائل الخاصة عن الجماعية ومنع الخلط في العرض
  // -------------------------------------------------------------------------
  function messageMatchesThread(msg, threadId, viewerId) {
    if (!msg || !threadId || msg.deletedForMe) return false;
    const t = String(threadId).trim();
    const msgThread = String(msg.threadId || '').trim();
    const to = String(msg.to || '').trim();
    const from = String(msg.from || msg.senderId || '').trim();

    if (isGroupId(t)) {
      return msgThread === t || (!msgThread && to === t);
    }

    if (isGroupId(msgThread) || isGroupId(to) || isGroupId(from)) {
      return false;
    }

    const nT = normalizePeer(t);
    const nFrom = normalizePeer(from);
    const nTo = normalizePeer(to);
    const nViewer = normalizePeer(viewerId);

    if (nViewer) {
      return (nFrom === nViewer && nTo === nT) || (nFrom === nT && nTo === nViewer);
    }
    return nFrom === nT || nTo === nT;
  }

  // -------------------------------------------------------------------------
  // 4) الربط التلقائي (Auto-Bind) مع دوال index.html دون تعديل الملف الكبير
  // -------------------------------------------------------------------------
  function wrapGlobalFunction(fnName, factory) {
    const fn = globalThis[fnName];
    if (typeof fn !== 'function' || fn.__sanadWrapped) return;
    const wrapped = factory(fn);
    wrapped.__sanadWrapped = true;
    globalThis[fnName] = wrapped;
  }

  function bindApp() {
    deduplicateContactsDom();

    // ربط دوال الفلترة والمزامنة إن كانت معرّفة على globalThis/window
    wrapGlobalFunction('filterThreadMessages', (orig) => function (messages, threadId, viewerId) {
      const list = Array.isArray(messages) ? messages : [];
      if (!threadId) return orig.call(this, list, threadId, viewerId);
      const filtered = list.filter((m) => messageMatchesThread(m, threadId, viewerId));
      return filtered.length ? filtered : orig.call(this, list, threadId, viewerId);
    });

    wrapGlobalFunction('syncFromServer', (orig) => async function (...args) {
      const res = await orig.apply(this, args);
      if (res && typeof res === 'object') scrubStore(res);
      scheduleDeduplicateContactsDom();
      return res;
    });

    wrapGlobalFunction('renderMessages', (orig) => function (...args) {
      const res = orig.apply(this, args);
      scheduleDeduplicateContactsDom();
      return res;
    });

    // جسر متوافق للنداء المباشر عند الحاجة
    window.SanadHotfixBridge = window.SanadHotfixBridge || {
      SUPPORT_LINE,
      isGroupId,
      normalizePeer,
      messageMatchesThread,
      scrubStore
    };
  }

  // -------------------------------------------------------------------------
  // 5) تثبيت حقول الإدخال والراديو والمكالمات المباشرة + مراقب آمن للـ DOM
  // -------------------------------------------------------------------------
  let observerAttached = false;

  function attachObserver() {
    if (observerAttached) return;
    const target = document.body || document.documentElement;
    if (!target) return;

    const observer = new MutationObserver((mutations) => {
      for (let i = 0; i < mutations.length; i += 1) {
        if (mutations[i].addedNodes && mutations[i].addedNodes.length > 0) {
          scheduleDeduplicateContactsDom();
          break;
        }
      }
    });

    observer.observe(target, { childList: true, subtree: true });
    observerAttached = true;
  }

  function installStabilityGuards() {
    if (!document.getElementById('sanad-hotfix-style')) {
      const style = document.createElement('style');
      style.id = 'sanad-hotfix-style';
      style.textContent = `
        html, body, #app, .app-shell {
          max-width: 100vw !important;
          overflow-x: hidden !important;
        }
        .chat-thread, .messages-list, .thread-messages {
          overscroll-behavior-y: contain !important;
          overflow-anchor: auto;
        }
        .composer, .chat-composer, [data-composer] {
          position: sticky;
          bottom: env(safe-area-inset-bottom, 0px);
          z-index: 30;
        }
        .call-overlay.is-open, .call-modal.is-open, [data-call-sheet].is-open {
          touch-action: none;
          overscroll-behavior: contain;
        }
        .is-deferred-update {
          display: none !important;
        }
      `;
      (document.head || document.documentElement).appendChild(style);
    }

    if (document.readyState === 'loading') {
      document.addEventListener(
        'DOMContentLoaded',
        () => {
          attachObserver();
          bindApp();
        },
        { once: true }
      );
    } else {
      attachObserver();
    }

    window.addEventListener('load', bindApp, { once: true });
  }

  neutralizeForcedReload();
  installStabilityGuards();
  bindApp();

  window.SanadHotfix = {
    __version: '2.1.0',
    SUPPORT_LINE,
    LEGACY_DUPLICATE,
    normalizePeer,
    isGroupId,
    messageMatchesThread,
    scrubStore,
    deduplicateContactsDom,
    scheduleDeduplicateContactsDom,
    bindApp
  };
})();
