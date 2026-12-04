(function (global) {
  'use strict';

  const STYLE_ID = 'sanad-clean-protocol-style';
  const ROOT_ID = 'sanadCleanProtocolBar';

  const TIER_META = {
    ESS: { code: 'SIM-ESS', label: 'القياسية الأساسية (ESS)', price: '$0', accent: '#38bdf8' },
    SLV: { code: 'SIM-SLV', label: 'الفضية (SLV)', price: '$2.5', accent: '#cbd5e1' },
    GLD: { code: 'SIM-GLD', label: 'الذهبية (GLD)', price: '$5', accent: '#f59e0b' },
    DMD: { code: 'SIM-DMD', label: 'الماسية والخاصة VIP (DMD)', price: '$10', accent: '#a855f7' }
  };

  function isWorkspaceActive() {
    if (typeof document === 'undefined') return false;
    const workspace = document.getElementById('workspace-box');
    const onboarding = document.getElementById('onboarding-box');
    if (workspace && !workspace.classList.contains('hidden')) return true;
    if (onboarding && onboarding.classList.contains('hidden')) return true;
    return false;
  }

  function injectCleanStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      .sanad-online-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 11px;
        border-radius: 999px;
        background: rgba(45, 212, 191, 0.14);
        border: 1px solid rgba(45, 212, 191, 0.45);
        color: #99f6e4;
        font-size: 12px;
        font-weight: 700;
        line-height: 1.2;
        box-shadow: 0 0 10px rgba(45, 212, 191, 0.2);
      }
      .sanad-online-pill .sanad-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #2dd4bf;
        box-shadow: 0 0 8px rgba(45, 212, 191, 0.75);
      }
      .sanad-online-pill.is-offline {
        background: rgba(100, 116, 139, 0.16);
        border-color: rgba(148, 163, 184, 0.35);
        color: #cbd5e1;
        box-shadow: none;
      }
      .sanad-online-pill.is-offline .sanad-dot {
        background: #94a3b8;
        box-shadow: none;
      }
      #${ROOT_ID} {
        margin: 10px 12px;
        padding: 12px;
        border-radius: 14px;
        background: #0b1322;
        border: 1px solid rgba(45, 212, 191, 0.25);
        color: #f8fafc;
        font-family: inherit;
      }
      #${ROOT_ID}.is-hidden-gate {
        display: none !important;
      }
      .sanad-top-strip {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 10px;
      }
      .sanad-sim-chip {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 700;
        background: #111c30;
        border: 1px solid rgba(148, 163, 184, 0.3);
        color: #e2e8f0;
      }
      .sanad-share-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 6px 11px;
        border-radius: 9px;
        border: 1px solid rgba(45, 212, 191, 0.4);
        background: rgba(45, 212, 191, 0.12);
        color: #ccfbf1;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .sanad-nav-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 6px;
        margin-bottom: 10px;
      }
      .sanad-nav-btn {
        padding: 7px 6px;
        border-radius: 9px;
        border: 1px solid rgba(148, 163, 184, 0.22);
        background: #111c30;
        color: #cbd5e1;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      .sanad-nav-btn.is-active {
        border-color: #2dd4bf;
        background: rgba(45, 212, 191, 0.16);
        color: #99f6e4;
      }
      .sanad-srv-box {
        display: none;
        padding: 10px;
        border-radius: 10px;
        background: #070c16;
        border: 1px solid rgba(148, 163, 184, 0.16);
        font-size: 13px;
        line-height: 1.65;
      }
      .sanad-srv-box.is-active {
        display: block;
      }
      .sanad-mini-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(105px, 1fr));
        gap: 7px;
        margin-top: 8px;
      }
      .sanad-mini-card {
        padding: 8px;
        border-radius: 8px;
        background: #0d1628;
        border: 1px solid rgba(148, 163, 184, 0.16);
      }
      .sanad-mini-card small {
        display: block;
        color: #94a3b8;
        font-size: 11px;
      }
      .sanad-mini-card strong {
        display: block;
        color: #5eead4;
        font-size: 13px;
        margin-top: 2px;
      }
      .sanad-action-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 8px;
      }
      .sanad-act-btn {
        padding: 6px 11px;
        border-radius: 8px;
        border: 1px solid rgba(45, 212, 191, 0.35);
        background: rgba(45, 212, 191, 0.12);
        color: #ccfbf1;
        font-size: 12px;
        font-weight: 700;
        cursor: pointer;
      }
      @media (max-width: 480px) {
        .sanad-nav-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
    `;
    document.head.appendChild(style);
  }

  function cleanRepeatedStatusLabels() {
    if (typeof document === 'undefined') return;
    const isEn = document.documentElement.lang === 'en';
    const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    const text = online ? (isEn ? 'Connected' : 'متصل') : (isEn ? 'Offline' : 'أوفلاين');

    const statusEl = document.getElementById('statusValue');
    if (statusEl) {
      statusEl.className = `sanad-online-pill${online ? '' : ' is-offline'}`;
      statusEl.innerHTML = `<span class="sanad-dot" aria-hidden="true"></span><span>${text}</span>`;
    }

    const syncState = document.getElementById('syncState');
    if (syncState) {
      syncState.textContent = text;
    }

    document.querySelectorAll('span, div, button').forEach((el) => {
      if (el.id === ROOT_ID || el.closest(`#${ROOT_ID}`)) return;
      if (el.children.length === 0) {
        const raw = (el.textContent || '').trim();
        if (/^(متصل|Connected)\s*[•·|-]\s*\d+\s*ms/i.test(raw)) {
          el.textContent = text;
        }
      }
    });
  }

  function detectSimBadge() {
    if (typeof document === 'undefined') return '88XXXXXX • SIM-ESS ($0)';

    const accCardEl = document.getElementById('accCardVal');
    const cardInputEl = document.getElementById('cardNumber');
    const rawCard =
      (accCardEl && accCardEl.textContent ? accCardEl.textContent : '') ||
      (cardInputEl && cardInputEl.value ? cardInputEl.value : '') ||
      '';
    const cleanCardMatch = String(rawCard).match(/\b88\d{6}\b/);
    const cardNum = cleanCardMatch ? cleanCardMatch[0] : '88XXXXXX';

    const tierSelectEl = document.getElementById('tier');
    const selectedTier = tierSelectEl && tierSelectEl.value ? String(tierSelectEl.value).toUpperCase() : 'ESS';
    const tierKey = TIER_META[selectedTier] ? selectedTier : 'ESS';
    const meta = TIER_META[tierKey];

    return `${cardNum} • ${meta.code} (${meta.price})`;
  }

  function syncSimBadge() {
    const chip = document.getElementById('sanadSimChip');
    if (chip) {
      chip.textContent = detectSimBadge();
    }
  }

  function syncGateVisibility() {
    const bar = document.getElementById(ROOT_ID);
    if (!bar) return;
    bar.classList.toggle('is-hidden-gate', !isWorkspaceActive());
    syncSimBadge();
  }

  function renderPrayerCards(t = {}) {
    const items = [
      ['الفجر', t.Fajr || '--:--'],
      ['الظهر', t.Dhuhr || '--:--'],
      ['العصر', t.Asr || '--:--'],
      ['المغرب', t.Maghrib || '--:--'],
      ['العشاء', t.Isha || '--:--']
    ];
    return `<div class="sanad-mini-grid">${items
      .map(([label, val]) => `<div class="sanad-mini-card"><small>${label}</small><strong>${val}</strong></div>`)
      .join('')}</div>`;
  }

  function renderMarketCards(note = '') {
    const entries = [
      ['الذهب', 'متابعة حية'],
      ['العملات / السوق', note || 'حسب النشرة'],
      ['الأسواق العالمية', 'مباشر']
    ];
    return `<div class="sanad-mini-grid">${entries
      .map(([k, v]) => `<div class="sanad-mini-card"><small>${k}</small><strong>${v}</strong></div>`)
      .join('')}</div>`;
  }

  function mountBar() {
    if (typeof document === 'undefined' || document.getElementById(ROOT_ID)) return;
    const host = document.getElementById('workspace-box') || document.querySelector('main') || document.body;
    if (!host) return;

    const bar = document.createElement('section');
    bar.id = ROOT_ID;
    bar.className = isWorkspaceActive() ? '' : 'is-hidden-gate';
    bar.setAttribute('aria-label', 'خدمات سند والراديو والمواقيت والطقس والبورصة');
    bar.innerHTML = `
      <div class="sanad-top-strip">
        <span class="sanad-sim-chip" id="sanadSimChip">${detectSimBadge()}</span>
        <button type="button" class="sanad-share-btn" id="sanadShareLinkBtn">مشاركة الرابط والأيقونة</button>
      </div>

      <div class="sanad-nav-grid" role="tablist">
        <button type="button" class="sanad-nav-btn is-active" data-srv="radio">الراديو</button>
        <button type="button" class="sanad-nav-btn" data-srv="prayer">مواقيت الصلاة</button>
        <button type="button" class="sanad-nav-btn" data-srv="weather">الطقس</button>
        <button type="button" class="sanad-nav-btn" data-srv="market">البورصة</button>
      </div>

      <div class="sanad-srv-box is-active" id="srv-radio">
        <div id="sanadRadioLine">إذاعة سند جاهزة للتشغيل المتسلسل.</div>
        <div class="sanad-action-row">
          <button type="button" class="sanad-act-btn" id="sanadPlayBtn">تشغيل</button>
          <button type="button" class="sanad-act-btn" id="sanadNextBtn">التالي</button>
          <button type="button" class="sanad-act-btn" id="sanadStopBtn">إيقاف</button>
        </div>
      </div>

      <div class="sanad-srv-box" id="srv-prayer">
        <div id="sanadPrayerLoc">جاري تحديد الموقع والمواقيت...</div>
        <div id="sanadPrayerCards">${renderPrayerCards()}</div>
      </div>

      <div class="sanad-srv-box" id="srv-weather">
        <div id="sanadWeatherLine">جاري جلب حالة الطقس للموقع الحالي...</div>
      </div>

      <div class="sanad-srv-box" id="srv-market">
        <div id="sanadMarketLine">متابعة البورصة والأسواق.</div>
        <div id="sanadMarketCards">${renderMarketCards('')}</div>
      </div>
    `;

    host.prepend(bar);

    bar.querySelectorAll('.sanad-nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-srv');
        bar.querySelectorAll('.sanad-nav-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
        bar.querySelectorAll('.sanad-srv-box').forEach((box) => {
          box.classList.toggle('is-active', box.id === `srv-${key}`);
        });
      });
    });

    document.getElementById('sanadShareLinkBtn')?.addEventListener('click', async () => {
      const shareUrl = global.location ? global.location.href : 'https://my-server-t0s5.onrender.com';
      const shareTitle = 'منظومة سند -- بوابة المشتركين';
      try {
        if (navigator.share) {
          await navigator.share({ title: shareTitle, text: shareTitle, url: shareUrl });
          return;
        }
      } catch (_) {}
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(shareUrl);
        }
      } catch (_) {}
      const line = document.getElementById('sanadRadioLine');
      if (line) line.textContent = `تم نسخ رابط منظومة سند: ${shareUrl}`;
    });

    const tracks =
      global.SANAD_RADIO_PLAYLIST && typeof global.SANAD_RADIO_PLAYLIST.getTracks === 'function'
        ? global.SANAD_RADIO_PLAYLIST.getTracks()
        : [
            { title: 'المقطع 01 -- إذاعة سند', url: '/radio/track-01.mp3' },
            { title: 'المقطع 02 -- إذاعة سند', url: '/radio/track-02.mp3' },
            { title: 'المقطع 03 -- إذاعة سند', url: '/radio/track-03.mp3' }
          ];

    let idx = 0;
    const audio = new Audio();
    audio.preload = 'none';

    const radioLine = document.getElementById('sanadRadioLine');
    function playIndex(nextI) {
      if (!tracks.length) return;
      idx = ((nextI % tracks.length) + tracks.length) % tracks.length;
      const tr = tracks[idx];
      if (radioLine) radioLine.textContent = `(${idx + 1}/${tracks.length}) ${tr.title}`;
      audio.src = tr.url;
      audio.onended = () => playIndex(idx + 1);
      audio.onerror = () => {
        if (tracks.length > 1) playIndex(idx + 1);
      };
      audio.play().catch(() => {});
    }

    document.getElementById('sanadPlayBtn')?.addEventListener('click', () => playIndex(idx));
    document.getElementById('sanadNextBtn')?.addEventListener('click', () => playIndex(idx + 1));
    document.getElementById('sanadStopBtn')?.addEventListener('click', () => {
      try { audio.pause(); } catch (_) {}
      if (radioLine) radioLine.textContent = 'تم إيقاف البث.';
    });

    hydrateLiveData();
  }

  async function hydrateLiveData() {
    const tz =
      typeof Intl !== 'undefined' && Intl.DateTimeFormat
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Aden'
        : 'Asia/Aden';
    let lat = 14.5425;
    let lon = 49.1242;
    let city = 'المكلا • اليمن';

    try {
      const pos = await new Promise((resolve) => {
        if (!navigator.geolocation) return resolve(null);
        navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { timeout: 3500 });
      });
      if (pos && pos.coords) {
        lat = pos.coords.latitude;
        lon = pos.coords.longitude;
        city = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
      }
    } catch (_) {}

    const locEl = document.getElementById('sanadPrayerLoc');
    if (locEl) locEl.textContent = `${city} • ${tz}`;

    try {
      const r = await fetch(
        `https://api.aladhan.com/v1/timings?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&method=4&timezonestring=${encodeURIComponent(tz)}`
      );
      if (r.ok) {
        const j = await r.json();
        const t = j && j.data && j.data.timings ? j.data.timings : null;
        const pCards = document.getElementById('sanadPrayerCards');
        if (t && pCards) pCards.innerHTML = renderPrayerCards(t);
      }
    } catch (_) {}

    try {
      const wr = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current_weather=true`
      );
      if (wr.ok) {
        const wj = await wr.json();
        const cw = wj && wj.current_weather ? wj.current_weather : null;
        const wLine = document.getElementById('sanadWeatherLine');
        if (cw && wLine) {
          wLine.textContent = `الحرارة: ${cw.temperature}°C • الرياح: ${cw.windspeed} كم/س (${city})`;
        }
      }
    } catch (_) {}

    try {
      const mr = await fetch('/api/radio/state', { cache: 'no-store' });
      if (mr.ok) {
        const mj = await mr.json();
        const note = mj && mj.state && mj.state.marketNote ? String(mj.state.marketNote) : '';
        const mLine = document.getElementById('sanadMarketLine');
        const mCards = document.getElementById('sanadMarketCards');
        if (note && mLine) mLine.textContent = note;
        if (mCards) mCards.innerHTML = renderMarketCards(note);
      }
    } catch (_) {}
  }

  function observeWorkspaceState() {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    const workspace = document.getElementById('workspace-box');
    const onboarding = document.getElementById('onboarding-box');
    const observer = new MutationObserver(() => {
      syncGateVisibility();
    });
    if (workspace) observer.observe(workspace, { attributes: true, attributeFilter: ['class'] });
    if (onboarding) observer.observe(onboarding, { attributes: true, attributeFilter: ['class'] });

    const tierEl = document.getElementById('tier');
    if (tierEl) tierEl.addEventListener('change', syncSimBadge);
  }

  function init() {
    injectCleanStyles();
    cleanRepeatedStatusLabels();
    mountBar();
    syncGateVisibility();
    observeWorkspaceState();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
    window.addEventListener('online', cleanRepeatedStatusLabels);
    window.addEventListener('offline', cleanRepeatedStatusLabels);
  }

  global.SanadCleanProtocol = Object.freeze({
    init,
    cleanRepeatedStatusLabels,
    mountBar,
    syncGateVisibility,
    syncSimBadge
  });
})(typeof window !== 'undefined' ? window : globalThis);