/**
 * Sanad Hotfix (v2.4.1 - Unified iOS & Android Stability, Video Calls & Auto-Binding)
 * منظومة سند الرقمية الذكية - حزمة الاستقرار الكاملة، تثبيت الشاشات، المكالمات المرئية، والربط التلقائي
 */
(function attachSanadHotfix() {
  'use strict';

  var VERSION = '2.4.1';
  var SUPPORT_LINE = '88885059';
  var LEGACY_DUPLICATE = '88885050';
  var LEGACY_WILDCARD = '88888888';
  var GROUP_PREFIX_RE = /^(grp-|chn-|ROOM-)/i;
  var RTL_LANG_RE = /^(ar|fa|ur|he|ps|sd|ug|yi)(-|$)/i;

  if (window.SanadHotfix && window.SanadHotfix.__version === VERSION) {
    try {
      window.SanadHotfix.bindApp();
      window.SanadHotfix.applyDirectionArrows();
      window.SanadHotfix.syncViewport();
      window.SanadHotfix.syncPrivacyCopyDom();
    } catch (_) {}
    return;
  }

  function isGroupId(id) {
    return GROUP_PREFIX_RE.test(String(id || '').trim());
  }

  function normalizeArabicDigits(str) {
    return String(str || '')
      .replace(/[٠-٩]/g, function (d) {
        return String.fromCharCode(d.charCodeAt(0) - 1632);
      })
      .replace(/[۰-۹]/g, function (d) {
        return String.fromCharCode(d.charCodeAt(0) - 1776);
      });
  }

  function normalizePeer(id) {
    var s = String(id || '').trim();
    if (!s) return '';
    if (isGroupId(s)) return s;
    var digits = normalizeArabicDigits(s).replace(/\D/g, '');
    if (digits === LEGACY_DUPLICATE || digits === LEGACY_WILDCARD) {
      return SUPPORT_LINE;
    }
    return digits || s;
  }

  function isAndroidDevice() {
    return /android/i.test(navigator.userAgent || '');
  }

  function isIOSDevice() {
    return /iphone|ipad|ipod/i.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  // -------------------------------------------------------------------------
  // 0) توحيد اتجاهات الأسهم (دخول / تقدم / رجوع / خروج) في جميع الأقسام
  // -------------------------------------------------------------------------
  function normalizeDir(dir, lang) {
    var d = String(dir || '').trim().toLowerCase();
    if (d === 'rtl' || d === 'ltr') return d;
    var l = String(lang || (document.documentElement && document.documentElement.lang) || '').trim();
    if (l) return RTL_LANG_RE.test(l) ? 'rtl' : 'ltr';
    return 'rtl';
  }

  function getCurrentDir() {
    var html = document.documentElement;
    var attrDir = html && html.getAttribute('dir');
    if (attrDir === 'rtl' || attrDir === 'ltr') return attrDir;
    var bodyDir = document.body && document.body.getAttribute('dir');
    if (bodyDir === 'rtl' || bodyDir === 'ltr') return bodyDir;
    return normalizeDir('', html && html.lang);
  }

  function detectArrowRole(el) {
    if (!el) return null;
    var explicit = (el.getAttribute('data-nav') || el.getAttribute('data-arrow-role') || '').toLowerCase();
    if (explicit === 'back' || explicit === 'exit' || explicit === 'logout' || explicit === 'close') {
      return 'back';
    }
    if (explicit === 'enter' || explicit === 'forward' || explicit === 'next') {
      return 'enter';
    }

    var hint = [
      el.getAttribute('aria-label') || '',
      el.getAttribute('title') || '',
      el.id || '',
      el.className || ''
    ].join(' ').toLowerCase();

    if (/(logout|sign-?out|exit|خروج|تسجيل الخروج)/i.test(hint)) return 'back';
    if (/(back|return|prev|previous|رجوع|عودة|السابق)/i.test(hint)) return 'back';
    if (/(enter|login|sign-?in|forward|next|دخول|متابعة|التالي|فتح)/i.test(hint)) return 'enter';
    return null;
  }

  function detectBaseGlyphFacing(el) {
    var base = (el.getAttribute('data-arrow-base') || '').toLowerCase();
    if (base === 'left' || base === 'right') return base;
    var txt = (el.textContent || '').trim();
    if (txt.indexOf('\u2190') !== -1 || txt.indexOf('\u2039') !== -1) return 'left';
    if (txt.indexOf('\u2192') !== -1 || txt.indexOf('\u203a') !== -1) return 'right';
    return 'right';
  }

  function computeArrowTransform(role, dir, baseFacing) {
    var desiredFacing =
      dir === 'rtl'
        ? (role === 'back' ? 'right' : 'left')
        : (role === 'back' ? 'left' : 'right');
    return desiredFacing === baseFacing ? 'none' : 'scaleX(-1)';
  }

  function syncDirectionWithServiceWorker(dir) {
    try {
      var sw = navigator.serviceWorker && navigator.serviceWorker.controller;
      if (sw && typeof sw.postMessage === 'function') {
        sw.postMessage({
          type: 'SET_DIR',
          dir: dir,
          lang: (document.documentElement && document.documentElement.lang) || (dir === 'rtl' ? 'ar' : 'en')
        });
      }
    } catch (_) {}
  }

  function applyDirectionArrows(forceDir) {
    var dir = normalizeDir(forceDir || getCurrentDir());
    if (document.documentElement && document.documentElement.getAttribute('dir') !== dir) {
      document.documentElement.setAttribute('dir', dir);
    }

    var selector = [
      '.sanad-nav-arrow',
      '[data-nav]',
      '[data-arrow-role]',
      '[data-back-btn]',
      '[data-exit-btn]',
      '.back-btn',
      '.btn-back',
      '.exit-btn',
      '.logout-btn'
    ].join(', ');

    var nodes = document.querySelectorAll(selector);
    nodes.forEach(function (el) {
      var role = detectArrowRole(el);
      if (!role) return;
      var target = el.querySelector('svg, .arrow-icon, .icon-arrow') || el;
      var baseFacing = detectBaseGlyphFacing(el);
      target.style.transform = computeArrowTransform(role, dir, baseFacing);
      target.style.transition = 'transform 0.16s ease';
      el.setAttribute('data-sanad-dir-applied', dir + ':' + role);
    });

    syncDirectionWithServiceWorker(dir);
  }

  function setDirection(dir, lang) {
    var normalized = normalizeDir(dir, lang);
    if (document.documentElement) {
      document.documentElement.setAttribute('dir', normalized);
      if (lang) document.documentElement.setAttribute('lang', lang);
    }
    applyDirectionArrows(normalized);
  }

  function handleNavClick(event) {
    var btn = event.target && event.target.closest
      ? event.target.closest(
          '.sanad-nav-arrow[data-nav="exit"], .sanad-nav-arrow[data-nav="back"], [data-nav="exit"], [data-nav="back"], .logout-btn'
        )
      : null;
    if (!btn) return;

    var role = detectArrowRole(btn);
    if (role !== 'back') return;

    var isLogout =
      btn.getAttribute('data-nav') === 'exit' ||
      btn.classList.contains('logout-btn') ||
      /logout|exit|خروج/i.test(btn.getAttribute('aria-label') || '');

    if (btn.dataset && btn.dataset.target) {
      event.preventDefault();
      window.location.assign(btn.dataset.target);
      return;
    }

    if (isLogout && typeof window.SanadLogout === 'function') {
      event.preventDefault();
      window.SanadLogout();
      return;
    }

    if (!isLogout && window.history.length > 1) {
      event.preventDefault();
      window.history.back();
    }
  }

  // -------------------------------------------------------------------------
  // 0.5) تثبيت شاشة iOS و Android ومنع الاهتزاز والقفز عند فتح الكيبورد
  // -------------------------------------------------------------------------
  var viewportRaf = 0;
  var lastKeyboardOffset = -1;

  function syncViewport() {
    if (viewportRaf) return;
    var schedule = typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame
      : function (cb) { return setTimeout(cb, 16); };
    viewportRaf = schedule(function () {
      viewportRaf = 0;
      var vv = window.visualViewport;
      var height = vv ? Math.round(vv.height) : window.innerHeight;
      var offsetTop = vv ? Math.round(vv.offsetTop) : 0;
      var keyboardOffset = vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;

      if (height > 0) {
        document.documentElement.style.setProperty('--sanad-vh', (height * 0.01) + 'px');
        document.documentElement.style.setProperty('--sanad-app-height', height + 'px');
      }
      document.documentElement.style.setProperty('--sanad-vv-top', offsetTop + 'px');

      if (Math.abs(keyboardOffset - lastKeyboardOffset) > 4) {
        lastKeyboardOffset = keyboardOffset;
        document.documentElement.style.setProperty('--sanad-kb-offset', keyboardOffset + 'px');
        if (document.body) {
          document.body.classList.toggle('sanad-keyboard-open', keyboardOffset > 90);
        }
      }
    });
  }

  var viewportGuardsInstalled = false;

  function installViewportGuards() {
    if (document.documentElement) {
      if (isAndroidDevice()) document.documentElement.classList.add('sanad-platform-android');
      if (isIOSDevice()) document.documentElement.classList.add('sanad-platform-ios');
    }

    syncViewport();
    syncPrivacyCopyDom();

    if (viewportGuardsInstalled) return;
    viewportGuardsInstalled = true;

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncViewport, { passive: true });
      window.visualViewport.addEventListener('scroll', syncViewport, { passive: true });
    }
    window.addEventListener('resize', syncViewport, { passive: true });
    window.addEventListener('orientationchange', function () {
      setTimeout(syncViewport, 120);
      setTimeout(syncViewport, 380);
    }, { passive: true });

    document.addEventListener('focusin', function (ev) {
      var el = ev.target;
      if (!el || !el.closest) return;
      if (el.matches('input, textarea, [contenteditable="true"]')) {
        if (document.body) document.body.classList.add('sanad-typing-active');
        setTimeout(syncViewport, 80);
      }
    }, true);

    document.addEventListener('focusout', function () {
      setTimeout(function () {
        var active = document.activeElement;
        var stillTyping = active && active.matches && active.matches('input, textarea, [contenteditable="true"]');
        if (!stillTyping && document.body) {
          document.body.classList.remove('sanad-typing-active');
        }
        syncViewport();
      }, 120);
    }, true);
  }

  // -------------------------------------------------------------------------
  // 0.6) تحسين ظهور الفيديوهات والمكالمات المرئية (WebRTC + عناصر <video>)
  // -------------------------------------------------------------------------
  function hardenVideoElement(video, isLocal) {
    if (!video || video.tagName !== 'VIDEO') return;
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.playsInline = true;
    video.autoplay = true;
    if (isLocal || video.dataset.localVideo === '1' || /local/i.test(video.id || '')) {
      video.muted = true;
      video.defaultMuted = true;
    }
    if (!video.style.objectFit) {
      video.style.objectFit = isLocal ? 'cover' : 'contain';
    }
    if (video.srcObject && video.paused) {
      var p = video.play();
      if (p && typeof p.catch === 'function') p.catch(function () {});
    }
  }

  function hardenAllCallVideos() {
    var videos = document.querySelectorAll('video');
    videos.forEach(function (video) {
      var isLocal = Boolean(
        video.dataset.localVideo === '1' ||
        video.classList.contains('local-video') ||
        /local|self|preview/i.test((video.id || '') + ' ' + (video.className || ''))
      );
      hardenVideoElement(video, isLocal);
    });
  }

  function installMediaGuards() {
    hardenAllCallVideos();

    if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      var origGUM = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      if (!origGUM.__sanadWrapped) {
        var wrappedGUM = async function (constraints) {
          var next = Object.assign({}, constraints || {});
          if (next.video && typeof next.video === 'object') {
            next.video = Object.assign({
              facingMode: next.video.facingMode || 'user',
              width: next.video.width || { ideal: 1280, max: 1920 },
              height: next.video.height || { ideal: 720, max: 1080 },
              frameRate: next.video.frameRate || { ideal: 24, max: 30 }
            }, next.video);
          }
          try {
            return await origGUM(next);
          } catch (err) {
            if (next.video) {
              return await origGUM({ audio: next.audio !== false, video: { facingMode: 'user' } });
            }
            throw err;
          }
        };
        wrappedGUM.__sanadWrapped = true;
        navigator.mediaDevices.getUserMedia = wrappedGUM;
      }
    }
  }

  // -------------------------------------------------------------------------
  // 1) منع وميض/إعادة تحميل الشاشة عند وصول إشعار تحديث الخدمة (SW)
  // -------------------------------------------------------------------------
  var reloadGuardInstalled = false;

  function neutralizeForcedReload() {
    if (reloadGuardInstalled) return;
    reloadGuardInstalled = true;

    var origReload = window.location.reload.bind(window.location);
    var allowManualReload = false;
    var reloadTimer = null;

    function isUserBusy() {
      var body = document.body;
      var busyByClass =
        body &&
        (body.classList.contains('sanad-recording-active') ||
          body.classList.contains('sanad-lock-scroll') ||
          body.classList.contains('sanad-typing-active') ||
          body.classList.contains('sanad-in-call'));

      var activeInput = document.activeElement;
      var busyByInput =
        activeInput &&
        (activeInput.tagName === 'TEXTAREA' ||
          (activeInput.tagName === 'INPUT' &&
            ['text', 'search', 'tel', 'number'].indexOf((activeInput.type || '').toLowerCase()) !== -1) ||
          activeInput.isContentEditable);

      var busyByOverlay = Boolean(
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

    window.addEventListener('message', function (ev) {
      var data = ev && ev.data;
      if (!data || typeof data !== 'object') return;
      if (data.type === 'SANAD_SW_UPDATED' || data.type === 'SW_UPDATED') {
        document
          .querySelectorAll('[data-sw-banner], .sw-update-banner, .update-toast')
          .forEach(function (el) {
            el.setAttribute('data-silent-update', '1');
            el.classList.add('is-deferred-update');
          });
      }
      if (data.type === 'SANAD_DIR_SYNC' && data.dir) {
        applyDirectionArrows(data.dir);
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
              reloadTimer = setInterval(function () {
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
  var dedupScheduled = false;

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function replaceLegacySupportInDom(rootEl) {
    if (!rootEl || !document.createTreeWalker) return;
    var walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    var legacyRe = new RegExp('(' + escapeRegExp(LEGACY_DUPLICATE) + '|' + escapeRegExp(LEGACY_WILDCARD) + ')', 'g');
    var nodes = [];
    var current;
    while ((current = walker.nextNode())) {
      if (current.nodeValue && legacyRe.test(current.nodeValue)) {
        nodes.push(current);
      }
    }
    nodes.forEach(function (node) {
      node.nodeValue = node.nodeValue.replace(legacyRe, SUPPORT_LINE);
    });
  }

  function scrubStore(store) {
    if (!store || typeof store !== 'object') return store;

    if (Array.isArray(store.contacts)) {
      var dedup = new Map();
      for (var i = 0; i < store.contacts.length; i += 1) {
        var c = store.contacts[i];
        var code = normalizePeer(c && (c.code || c.sanadCode || c.cardNumber));
        if (!code) continue;
        var prev = dedup.get(code);
        dedup.set(code, prev ? Object.assign({}, prev, c, { code: code }) : Object.assign({}, c, { code: code }));
      }
      store.contacts = Array.from(dedup.values());
    }

    if (Array.isArray(store.messages)) {
      store.messages = store.messages.filter(function (m) {
        if (!m || m.deletedForBoth) return false;
        var to = String(m.to || '').trim();
        var threadId = String(m.threadId || '').trim();
        if (isGroupId(to) || isGroupId(threadId)) {
          m.scope = 'group';
          m.threadId = threadId || to;
        } else {
          m.scope = 'personal';
          m.from = normalizePeer(m.from || m.senderId);
          m.to = normalizePeer(m.to);
        }
        return true;
      });
    }

    return store;
  }

  function deduplicateContactsDom() {
    var seenSupport = false;
    var candidates = document.querySelectorAll(
      '[data-contact-code], [data-peer], .contact-item, .contact-card, .directory-row'
    );

    candidates.forEach(function (el) {
      if (el.closest && el.closest('.chat-thread, .messages-list, .thread-messages')) return;

      var raw =
        el.getAttribute('data-contact-code') ||
        el.getAttribute('data-peer') ||
        el.textContent ||
        '';
      var norm = normalizePeer(raw);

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
      var st = globalThis.state;
      if (st && typeof st === 'object') {
        if (st.contacts && typeof st.contacts === 'object' && !Array.isArray(st.contacts)) {
          var legacyContact = st.contacts[LEGACY_DUPLICATE] || st.contacts[LEGACY_WILDCARD];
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
    var run = function () {
      dedupScheduled = false;
      deduplicateContactsDom();
      applyDirectionArrows();
      hardenAllCallVideos();
      syncPrivacyCopyDom();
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
    var t = String(threadId).trim();
    var msgThread = String(msg.threadId || '').trim();
    var to = String(msg.to || '').trim();
    var from = String(msg.from || msg.senderId || '').trim();

    if (isGroupId(t)) {
      return msgThread === t || (!msgThread && to === t);
    }

    if (isGroupId(msgThread) || isGroupId(to) || isGroupId(from)) {
      return false;
    }

    var nT = normalizePeer(t);
    var nFrom = normalizePeer(from);
    var nTo = normalizePeer(to);
    var nViewer = normalizePeer(viewerId);

    if (nViewer) {
      return (nFrom === nViewer && nTo === nT) || (nFrom === nT && nTo === nViewer);
    }
    return nFrom === nT || nTo === nT;
  }

  // -------------------------------------------------------------------------
  // 4) الربط التلقائي (Auto-Bind) مع دوال index.html دون تعديل الملف الكبير
  // -------------------------------------------------------------------------
  function wrapGlobalFunction(fnName, factory) {
    var fn = globalThis[fnName];
    if (typeof fn !== 'function' || fn.__sanadWrapped) return;
    var wrapped = factory(fn);
    wrapped.__sanadWrapped = true;
    globalThis[fnName] = wrapped;
  }

  function bindApp() {
    deduplicateContactsDom();
    applyDirectionArrows();
    hardenAllCallVideos();
    syncViewport();
    syncPrivacyCopyDom();

    wrapGlobalFunction('filterThreadMessages', function (orig) {
      return function (messages, threadId, viewerId) {
        var list = Array.isArray(messages) ? messages : [];
        if (!threadId) return orig.call(this, list, threadId, viewerId);
        return list.filter(function (m) {
          return messageMatchesThread(m, threadId, viewerId);
        });
      };
    });

    wrapGlobalFunction('syncFromServer', function (orig) {
      return async function () {
        var res = await orig.apply(this, arguments);
        if (res && typeof res === 'object') scrubStore(res);
        scheduleDeduplicateContactsDom();
        return res;
      };
    });

    wrapGlobalFunction('renderMessages', function (orig) {
      return function () {
        var res = orig.apply(this, arguments);
        scheduleDeduplicateContactsDom();
        return res;
      };
    });

    window.SanadHotfixBridge = window.SanadHotfixBridge || {
      SUPPORT_LINE: SUPPORT_LINE,
      isGroupId: isGroupId,
      normalizePeer: normalizePeer,
      messageMatchesThread: messageMatchesThread,
      scrubStore: scrubStore,
      applyDirectionArrows: applyDirectionArrows,
      setDirection: setDirection,
      syncViewport: syncViewport,
      hardenAllCallVideos: hardenAllCallVideos
    };
  }

  // -------------------------------------------------------------------------
  // 5) تثبيت حقول الإدخال والراديو والمكالمات المباشرة + مراقب آمن للـ DOM
  // -------------------------------------------------------------------------
  var observerAttached = false;

  function attachObserver() {
    if (observerAttached || typeof MutationObserver === 'undefined') return;
    var target = document.body || document.documentElement;
    if (!target) return;

    var observer = new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i += 1) {
        var m = mutations[i];
        if (
          (m.type === 'childList' && m.addedNodes && m.addedNodes.length > 0) ||
          (m.type === 'attributes' && (m.attributeName === 'dir' || m.attributeName === 'lang'))
        ) {
          scheduleDeduplicateContactsDom();
          break;
        }
      }
    });

    observer.observe(target, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['dir', 'lang']
    });
    observerAttached = true;
  }

  var stabilityGuardsInstalled = false;

  function installStabilityGuards() {
    if (stabilityGuardsInstalled) return;
    stabilityGuardsInstalled = true;

    if (!document.getElementById('sanad-hotfix-style')) {
      var style = document.createElement('style');
      style.id = 'sanad-hotfix-style';
      style.textContent = [
        'html, body, #app, .app-shell {',
        '  max-width: 100vw !important;',
        '  overflow-x: hidden !important;',
        '  -webkit-text-size-adjust: 100%;',
        '}',
        'body {',
        '  min-height: var(--sanad-app-height, 100dvh);',
        '}',
        '.chat-thread, .messages-list, .thread-messages {',
        '  overscroll-behavior-y: contain !important;',
        '  -webkit-overflow-scrolling: touch;',
        '  overflow-anchor: auto;',
        '}',
        '.composer, .chat-composer, [data-composer] {',
        '  position: sticky;',
        '  bottom: calc(env(safe-area-inset-bottom, 0px) + var(--sanad-kb-offset, 0px));',
        '  z-index: 30;',
        '  transform: translateZ(0);',
        '}',
        '.call-overlay.is-open, .call-modal.is-open, [data-call-sheet].is-open {',
        '  touch-action: none;',
        '  overscroll-behavior: contain;',
        '  height: var(--sanad-app-height, 100dvh);',
        '}',
        '.call-overlay video, .call-modal video, [data-call-sheet] video {',
        '  width: 100%;',
        '  height: 100%;',
        '  display: block;',
        '  backface-visibility: hidden;',
        '  transform: translateZ(0);',
        '}',
        '.is-deferred-update {',
        '  display: none !important;',
        '}',
        '.sanad-nav-arrow {',
        '  width: 40px;',
        '  height: 40px;',
        '  min-width: 40px;',
        '  border-radius: 999px;',
        '  border: 1px solid rgba(214, 174, 122, 0.35);',
        '  background: #f7f5f0;',
        '  color: #121212;',
        '  display: inline-flex;',
        '  align-items: center;',
        '  justify-content: center;',
        '  cursor: pointer;',
        '  -webkit-tap-highlight-color: transparent;',
        '}',
        '.sanad-nav-arrow:active {',
        '  opacity: 0.85;',
        '}'
      ].join('\n');
      (document.head || document.documentElement).appendChild(style);
    }

    document.addEventListener('click', handleNavClick);

    if (document.readyState === 'loading') {
      document.addEventListener(
        'DOMContentLoaded',
        function () {
          installViewportGuards();
          installMediaGuards();
          attachObserver();
          bindApp();
        },
        { once: true }
      );
    } else {
      installViewportGuards();
      installMediaGuards();
      attachObserver();
    }

    window.addEventListener('load', function () {
      installViewportGuards();
      installMediaGuards();
      bindApp();
    }, { once: true });
  }

  // -------------------------------------------------------------------------
  // 6) نصوص الخصوصية الموحّدة (SanadPrivacyCopy) وربطها بالواجهة
  // -------------------------------------------------------------------------
  var SANAD_PRIVACY_COPY = Object.freeze({
    chatBanner: 'قناة تواصل مباشرة بينك وبين الطرف الآخر — خصوصيتك محفوظة داخل منظومة سند.',
    chatStart: 'محادثة خاصة بين الطرفين عبر مسار سند المباشر، بعيداً عن الشبكات التقليدية المكشوفة.',
    callActive: 'اتصال مباشر عبر منظومة سند — المسار مخصص بين الطرفين فقط.',
    shieldOn: 'درع الخصوصية مفعّل؛ جلسة التواصل مضبوطة لحماية خصوصيتك.',
    ladyBizNote: 'مساحة تواصل خاصة تحفظ خصوصية محادثاتك وبياناتك بينك وبين الطرف الآخر بثقة وهدوء.',
    vipNote: 'اتصال ومراسلة بأولوية عالية عبر مسار سند المباشر مع تفعيل سريع لدرع الخصوصية.',
    accurateSummary:
      'تتم المراسلات والمكالمات داخل منظومة سند عبر قنوات الربط المباشرة للمنظومة بين الطرفين لحماية خصوصية تواصلك.'
  });

  function getPrivacyMessage(opts) {
    var cfg = opts && typeof opts === 'object' ? opts : {};
    var mode = cfg.mode || 'chat';
    var shieldActive = Boolean(cfg.shieldActive);
    var segment = String(cfg.segment || 'STANDARD').toUpperCase();
    var tier = String(cfg.tier || 'POP').toUpperCase();

    if (shieldActive) return SANAD_PRIVACY_COPY.shieldOn;
    if (segment === 'LADY_BIZ') return SANAD_PRIVACY_COPY.ladyBizNote;
    if (tier === 'VIP') return SANAD_PRIVACY_COPY.vipNote;
    if (mode === 'call') return SANAD_PRIVACY_COPY.callActive;
    if (mode === 'start') return SANAD_PRIVACY_COPY.chatStart;
    return SANAD_PRIVACY_COPY.chatBanner;
  }

  function syncPrivacyCopyDom() {
    var nodes = document.querySelectorAll('[data-sanad-privacy]');
    for (var i = 0; i < nodes.length; i += 1) {
      var el = nodes[i];
      var msg = getPrivacyMessage({
        mode: el.getAttribute('data-privacy-mode') || 'chat',
        shieldActive: el.getAttribute('data-shield-active') === '1' || el.getAttribute('data-shield-active') === 'true',
        segment: el.getAttribute('data-segment') || 'STANDARD',
        tier: el.getAttribute('data-tier') || 'POP'
      });
      if (el.textContent !== msg) el.textContent = msg;
    }
  }

  if (!window.SanadPrivacyCopy) {
    window.SanadPrivacyCopy = Object.freeze({
      messages: SANAD_PRIVACY_COPY,
      getPrivacyMessage: getPrivacyMessage,
      syncDom: syncPrivacyCopyDom
    });
  }

  neutralizeForcedReload();
  installStabilityGuards();
  bindApp();

  window.SanadHotfix = {
    __version: VERSION,
    SUPPORT_LINE: SUPPORT_LINE,
    LEGACY_DUPLICATE: LEGACY_DUPLICATE,
    LEGACY_WILDCARD: LEGACY_WILDCARD,
    normalizePeer: normalizePeer,
    isGroupId: isGroupId,
    messageMatchesThread: messageMatchesThread,
    scrubStore: scrubStore,
    deduplicateContactsDom: deduplicateContactsDom,
    scheduleDeduplicateContactsDom: scheduleDeduplicateContactsDom,
    applyDirectionArrows: applyDirectionArrows,
    setDirection: setDirection,
    syncViewport: syncViewport,
    hardenAllCallVideos: hardenAllCallVideos,
    bindApp: bindApp,
    privacy: window.SanadPrivacyCopy,
    getPrivacyMessage: getPrivacyMessage,
    syncPrivacyCopyDom: syncPrivacyCopyDom
  };
})();
