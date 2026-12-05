(function (global) {
  'use strict';

  const STYLE_ID = 'sanad-single-page-tabs-unified-style';
  const STORAGE_TAB_KEY = 'sanad_active_tab_v1';
  const DEFAULT_TAB = 'messages';
  const ALLOWED_TABS = Object.freeze(['messages', 'radio', 'market', 'business', 'account']);

  function normalizeTabKey(raw) {
    const val = String(raw || '').trim().toLowerCase();
    if (!val) return DEFAULT_TAB;
    if (ALLOWED_TABS.includes(val)) return val;

    if (
      val.includes('business') ||
      val.includes('biz') ||
      val.includes('trade') ||
      val.includes('bourse') ||
      val.includes('travel') ||
      val.includes('أعمال') ||
      val.includes('بورص') ||
      val.includes('سفر') ||
      val.includes('طيران')
    ) {
      return 'business';
    }

    if (
      val.includes('radio') ||
      val.includes('audio') ||
      val.includes('stream') ||
      val.includes('quran') ||
      val.includes('راديو') ||
      val.includes('إذاع') ||
      val.includes('بث')
    ) {
      return 'radio';
    }

    if (
      val.includes('market') ||
      val.includes('weather') ||
      val.includes('prayer') ||
      val.includes('poll') ||
      val.includes('طقس') ||
      val.includes('صلاة') ||
      val.includes('مواقيت') ||
      val.includes('تصويت') ||
      val.includes('خدمات')
    ) {
      return 'market';
    }

    if (
      val.includes('account') ||
      val.includes('card') ||
      val.includes('profile') ||
      val.includes('identity') ||
      val.includes('بطاق') ||
      val.includes('هوي') ||
      val.includes('حساب')
    ) {
      return 'account';
    }

    if (
      val.includes('message') ||
      val.includes('chat') ||
      val.includes('inbox') ||
      val.includes('alert') ||
      val.includes('call') ||
      val.includes('رسائل') ||
      val.includes('محادث') ||
      val.includes('مكالم')
    ) {
      return 'messages';
    }

    return DEFAULT_TAB;
  }

  function readPreferredInitialTab() {
    try {
      if (typeof global !== 'undefined' && global.location) {
        if (global.location.search) {
          const params = new URLSearchParams(global.location.search);
          const qTab = params.get('tab');
          if (qTab) return normalizeTabKey(qTab);
        }
        if (global.location.hash) {
          const cleanHash = String(global.location.hash).replace(/^#/, '').replace(/^tab-/, '');
          if (cleanHash) return normalizeTabKey(cleanHash);
        }
      }
    } catch (_) {}

    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(STORAGE_TAB_KEY);
        if (saved && ALLOWED_TABS.includes(saved)) return saved;
      }
    } catch (_) {}

    return null;
  }

  function injectUnifiedStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      [data-sanad-tabs-root] [data-tab-page] {
        display: none;
      }
      [data-sanad-tabs-root] [data-tab-page].sanad-page-active {
        display: block;
      }
      [data-sanad-tabs-root] [data-tab-trigger].sanad-tab-active {
        border-color: rgba(45, 212, 191, 0.75);
        background: rgba(45, 212, 191, 0.14);
        color: #f8fafc;
        font-weight: 700;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function ensurePageTags(root) {
    if (!root) return;
    const pages = Array.from(root.querySelectorAll('[data-tab-page], .tab-panel'));
    pages.forEach((page) => {
      let key = page.getAttribute('data-tab-page') || '';
      if (!key && page.id && page.id.startsWith('tab-')) {
        key = page.id.replace(/^tab-/, '');
      }
      const norm = normalizeTabKey(key);
      page.setAttribute('data-tab-page', norm);
      page.classList.add('sanad-tab-page');
    });

    const triggers = Array.from(root.querySelectorAll('[data-tab-trigger], .tab-btn'));
    triggers.forEach((btn) => {
      const raw =
        btn.getAttribute('data-tab-trigger') ||
        btn.getAttribute('data-tab') ||
        btn.getAttribute('data-target-tab') ||
        (btn.getAttribute('aria-controls') || '').replace(/^tab-/, '');
      const norm = normalizeTabKey(raw);
      btn.setAttribute('data-tab-trigger', norm);
    });
  }

  function openSingleTabPage(tabKey, rootEl, options = {}) {
    const shouldScroll = Boolean(options && options.scrollTop);
    const root =
      rootEl ||
      document.querySelector('[data-sanad-tabs-root]') ||
      document.getElementById('workspace-box');
    if (!root) return DEFAULT_TAB;

    ensurePageTags(root);
    const targetKey = normalizeTabKey(tabKey);
    const pages = Array.from(root.querySelectorAll('[data-tab-page]'));
    const triggers = Array.from(root.querySelectorAll('[data-tab-trigger]'));
    if (!pages.length) return targetKey;

    const hasTarget = pages.some((p) => normalizeTabKey(p.getAttribute('data-tab-page')) === targetKey);
    const activeKey = hasTarget ? targetKey : normalizeTabKey(pages[0].getAttribute('data-tab-page'));

    pages.forEach((page) => {
      const pKey = normalizeTabKey(page.getAttribute('data-tab-page'));
      const isActive = pKey === activeKey;
      page.classList.toggle('sanad-page-active', isActive);
      page.classList.toggle('active', isActive);
      page.classList.toggle('is-active', isActive);
      page.classList.toggle('hidden', !isActive);
      page.hidden = !isActive;
      page.style.setProperty('display', isActive ? 'block' : 'none', 'important');
      page.setAttribute('aria-hidden', isActive ? 'false' : 'true');
    });

    triggers.forEach((btn) => {
      const tKey = normalizeTabKey(btn.getAttribute('data-tab-trigger'));
      const isActive = tKey === activeKey;
      btn.classList.toggle('sanad-tab-active', isActive);
      btn.classList.toggle('active', isActive);
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    root.setAttribute('data-active-tab', activeKey);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_TAB_KEY, activeKey);
      }
    } catch (_) {}

    try {
      root.dispatchEvent(
        new CustomEvent('sanad:tab-change', {
          detail: { tab: activeKey },
          bubbles: true
        })
      );
    } catch (_) {}

    if (shouldScroll) {
      try {
        global.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (_) {
        try {
          global.scrollTo(0, 0);
        } catch (_) {}
      }
    }

    return activeKey;
  }

  function getActiveTab(rootEl) {
    const root =
      rootEl ||
      document.querySelector('[data-sanad-tabs-root]') ||
      document.getElementById('workspace-box');
    if (!root) return DEFAULT_TAB;
    return normalizeTabKey(root.getAttribute('data-active-tab') || readPreferredInitialTab() || DEFAULT_TAB);
  }

  function isStateMismatched(root, activeKey) {
    const pages = Array.from(root.querySelectorAll('[data-tab-page]'));
    return pages.some((p) => {
      const isTarget = normalizeTabKey(p.getAttribute('data-tab-page')) === activeKey;
      const isActiveState =
        p.classList.contains('sanad-page-active') &&
        !p.classList.contains('hidden') &&
        p.style.display !== 'none';
      return isTarget ? !isActiveState : isActiveState;
    });
  }

  function watchAgainstClashes(root) {
    if (typeof MutationObserver === 'undefined' || !root || root.dataset.sanadClashGuard === '1') return;
    root.dataset.sanadClashGuard = '1';

    let enforcing = false;
    let scheduled = false;

    const observer = new MutationObserver(() => {
      if (enforcing || scheduled) return;
      const activeKey = normalizeTabKey(root.getAttribute('data-active-tab') || DEFAULT_TAB);
      if (!isStateMismatched(root, activeKey)) return;

      scheduled = true;
      const runFix = () => {
        scheduled = false;
        if (enforcing) return;
        enforcing = true;
        try {
          const latestKey = normalizeTabKey(root.getAttribute('data-active-tab') || DEFAULT_TAB);
          if (isStateMismatched(root, latestKey)) {
            openSingleTabPage(latestKey, root, { scrollTop: false });
          }
        } finally {
          enforcing = false;
        }
      };

      if (typeof queueMicrotask === 'function') {
        queueMicrotask(runFix);
      } else {
        setTimeout(runFix, 0);
      }
    });

    observer.observe(root, {
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'hidden', 'style']
    });
  }

  function initSinglePageTabs() {
    if (typeof document === 'undefined') return;
    injectUnifiedStyles();

    const roots = Array.from(
      document.querySelectorAll('#workspace-box, .sanad-tabs-shell, [data-sanad-tabs-root]')
    );
    if (!roots.length) return;

    const preferredTab = readPreferredInitialTab();

    roots.forEach((root) => {
      root.setAttribute('data-sanad-tabs-root', 'true');
      ensurePageTags(root);
      watchAgainstClashes(root);

      if (root.dataset.sanadSingleBound !== '1') {
        root.dataset.sanadSingleBound = '1';

        root.addEventListener(
          'click',
          (event) => {
            const trigger =
              event.target && event.target.closest ? event.target.closest('[data-tab-trigger], .tab-btn') : null;
            if (!trigger || !root.contains(trigger)) return;
            const raw =
              trigger.getAttribute('data-tab-trigger') ||
              trigger.getAttribute('data-tab') ||
              trigger.getAttribute('data-target-tab');
            if (raw) {
              openSingleTabPage(raw, root, { scrollTop: true });
            }
          },
          false
        );
      }

      const activeTrig = root.querySelector('[data-tab-trigger].active, [data-tab-trigger].sanad-tab-active');
      const initialTab =
        preferredTab || (activeTrig ? activeTrig.getAttribute('data-tab-trigger') : DEFAULT_TAB);
      openSingleTabPage(initialTab, root, { scrollTop: false });
    });

    if (typeof global !== 'undefined' && !global.__sanadTabHistoryBound) {
      global.__sanadTabHistoryBound = true;
      global.addEventListener('popstate', () => {
        const nextTab = readPreferredInitialTab();
        if (!nextTab) return;
        document
          .querySelectorAll('#workspace-box, .sanad-tabs-shell, [data-sanad-tabs-root]')
          .forEach((r) => openSingleTabPage(nextTab, r, { scrollTop: false }));
      });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initSinglePageTabs);
    } else {
      initSinglePageTabs();
    }
  }

  global.SanadSinglePageTabs = Object.freeze({
    init: initSinglePageTabs,
    openTab: openSingleTabPage,
    getActiveTab,
    getAllowedTabs: () => ALLOWED_TABS.slice()
  });
})(typeof window !== 'undefined' ? window : globalThis);