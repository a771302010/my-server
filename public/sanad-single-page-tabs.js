(function (global) {
  'use strict';

  const STYLE_ID = 'sanad-single-page-tabs-style';
  const DEFAULT_TAB = 'messages';

  function injectPageIsolationStyle() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      [data-sanad-tabs-root] [data-tab-page] {
        display: none !important;
      }
      [data-sanad-tabs-root] [data-tab-page].is-current-page {
        display: block !important;
      }
      [data-sanad-tabs-root] [data-tab-trigger].is-current-tab {
        outline: 2px solid rgba(45, 212, 191, 0.7);
        outline-offset: 1px;
      }
    `;
    document.head.appendChild(style);
  }

  function normalizeTabKey(raw) {
    const val = String(raw || '').trim().toLowerCase();
    if (!val) return DEFAULT_TAB;
    if (val.includes('message') || val.includes('chat') || val.includes('inbox')) return 'messages';
    if (val.includes('radio') || val.includes('audio')) return 'radio';
    if (val.includes('market') || val.includes('weather') || val.includes('prayer')) return 'market';
    if (val.includes('account') || val.includes('card') || val.includes('profile')) return 'account';
    return val;
  }

  function tagExistingSections(root) {
    const mapping = [
      { key: 'messages', selectors: ['#tab-messages', '[data-panel="messages"]', '[data-page="messages"]'] },
      { key: 'radio', selectors: ['#tab-radio', '[data-panel="radio"]', '[data-page="radio"]'] },
      { key: 'market', selectors: ['#tab-market', '[data-panel="market"]', '[data-page="market"]'] },
      { key: 'account', selectors: ['#tab-account', '[data-panel="account"]', '[data-page="account"]'] }
    ];

    mapping.forEach(({ key, selectors }) => {
      selectors.forEach((sel) => {
        root.querySelectorAll(sel).forEach((el) => {
          if (!el.hasAttribute('data-tab-page')) {
            el.setAttribute('data-tab-page', key);
          }
        });
      });
    });

    root.querySelectorAll('[data-tab], [data-target-tab], [aria-controls]').forEach((btn) => {
      const rawKey =
        btn.getAttribute('data-tab') ||
        btn.getAttribute('data-target-tab') ||
        btn.getAttribute('aria-controls');
      const key = normalizeTabKey(rawKey);
      if (key && !btn.hasAttribute('data-tab-trigger')) {
        btn.setAttribute('data-tab-trigger', key);
      }
    });
  }

  function openSingleTabPage(tabKey, rootEl) {
    const root = rootEl || document.querySelector('[data-sanad-tabs-root]') || document.body;
    if (!root) return;

    const targetKey = normalizeTabKey(tabKey);
    const pages = Array.from(root.querySelectorAll('[data-tab-page]'));
    const triggers = Array.from(root.querySelectorAll('[data-tab-trigger]'));

    if (!pages.length) return;

    const matchedPage = pages.find((p) => normalizeTabKey(p.getAttribute('data-tab-page')) === targetKey);
    const activeKey = matchedPage
      ? normalizeTabKey(matchedPage.getAttribute('data-tab-page'))
      : normalizeTabKey(pages[0].getAttribute('data-tab-page'));

    pages.forEach((page) => {
      const pKey = normalizeTabKey(page.getAttribute('data-tab-page'));
      const isActive = pKey === activeKey;
      page.classList.toggle('is-current-page', isActive);
      page.classList.toggle('active', isActive);
      page.classList.toggle('hidden', !isActive);
      page.setAttribute('aria-hidden', isActive ? 'false' : 'true');
    });

    triggers.forEach((btn) => {
      const tKey = normalizeTabKey(btn.getAttribute('data-tab-trigger'));
      const isActive = tKey === activeKey;
      btn.classList.toggle('is-current-tab', isActive);
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });

    root.setAttribute('data-active-tab', activeKey);

    try {
      global.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (_) {
      global.scrollTo(0, 0);
    }
  }

  function bindSinglePageTabs() {
    if (typeof document === 'undefined') return;
    injectPageIsolationStyle();

    const roots = Array.from(
      document.querySelectorAll('#workspace-box, .sanad-tabs-shell, [data-sanad-tabs-root]')
    );
    const targetRoots = roots.length ? roots : [document.body];

    targetRoots.forEach((root) => {
      root.setAttribute('data-sanad-tabs-root', 'true');
      tagExistingSections(root);

      if (root.dataset.singlePageBound === 'true') return;
      root.dataset.singlePageBound = 'true';

      root.addEventListener('click', (event) => {
        const trigger = event.target && event.target.closest ? event.target.closest('[data-tab-trigger]') : null;
        if (!trigger || !root.contains(trigger)) return;
        const key = trigger.getAttribute('data-tab-trigger');
        if (key) {
          openSingleTabPage(key, root);
        }
      });

      const currentActiveTrigger = root.querySelector('[data-tab-trigger].active, [data-tab-trigger].is-current-tab');
      const initialKey = currentActiveTrigger
        ? currentActiveTrigger.getAttribute('data-tab-trigger')
        : DEFAULT_TAB;
      openSingleTabPage(initialKey, root);
    });
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', bindSinglePageTabs);
    } else {
      bindSinglePageTabs();
    }
  }

  global.SanadSinglePageTabs = Object.freeze({
    init: bindSinglePageTabs,
    openTab: openSingleTabPage
  });
})(typeof window !== 'undefined' ? window : globalThis);