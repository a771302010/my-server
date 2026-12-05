(function (global) {
  'use strict';

  const CALM_STYLE_ID = 'sanad-calm-turquoise-style';
  const HUB_CONTAINER_ID = 'sanadCalmServicesHub';

  const DEFAULT_MARKETS = [
    { symbol: 'XAU/USD', name: 'الذهب (الأونصة)', value: 'متابعة حية', change: 'مباشر' },
    { symbol: 'XAG/USD', name: 'الفضة (الأونصة)', value: 'متابعة حية', change: 'مباشر' },
    { symbol: 'BRENT', name: 'خام برنت', value: 'متابعة حية', change: 'مباشر' },
    { symbol: 'USD/YER', name: 'الدولار • السوق', value: 'حسب النشرة', change: 'تحديث مركزي' },
    { symbol: 'TASI / IDX', name: 'الأسواق والبورصة', value: 'متابعة حية', change: 'مباشر' }
  ];

  function injectCalmTurquoiseTheme() {
    if (typeof document === 'undefined' || document.getElementById(CALM_STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = CALM_STYLE_ID;
    style.textContent = `
      .sanad-calm-online {
        display: inline-flex;
        align-items: center;
        gap: 7px;
        padding: 4px 12px;
        border-radius: 999px;
        background: rgba(45, 212, 191, 0.14);
        border: 1px solid rgba(45, 212, 191, 0.45);
        color: #99f6e4;
        font-size: 12.5px;
        font-weight: 700;
        line-height: 1.2;
        box-shadow: 0 0 12px rgba(45, 212, 191, 0.22);
      }
      .sanad-calm-online .calm-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #2dd4bf;
        box-shadow: 0 0 8px rgba(45, 212, 191, 0.75);
      }
      .sanad-calm-online.is-offline {
        background: rgba(100, 116, 139, 0.16);
        border-color: rgba(148, 163, 184, 0.35);
        color: #cbd5e1;
        box-shadow: none;
      }
      .sanad-calm-online.is-offline .calm-dot {
        background: #94a3b8;
        box-shadow: none;
      }
      #${HUB_CONTAINER_ID} {
        margin: 12px 0;
        padding: 14px;
        border-radius: 14px;
        background: #0d1524;
        border: 1px solid rgba(45, 212, 191, 0.24);
        color: #f1f5f9;
        font-family: inherit;
      }
      .sanad-hub-tabs {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 6px;
        margin-bottom: 12px;
      }
      .sanad-hub-tab {
        padding: 8px 6px;
        border-radius: 9px;
        border: 1px solid rgba(148, 163, 184, 0.22);
        background: #131e33;
        color: #cbd5e1;
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
      }
      .sanad-hub-tab.is-active {
        background: rgba(45, 212, 191, 0.16);
        border-color: #2dd4bf;
        color: #99f6e4;
      }
      .sanad-hub-panel {
        display: none;
        font-size: 13.5px;
        line-height: 1.65;
      }
      .sanad-hub-panel.is-active {
        display: block;
      }
      .sanad-hub-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
        gap: 8px;
        margin-top: 8px;
      }
      .sanad-hub-box {
        background: #080d18;
        border: 1px solid rgba(148, 163, 184, 0.18);
        border-radius: 10px;
        padding: 9px 10px;
      }
      .sanad-hub-box span {
        display: block;
        font-size: 11.5px;
        color: #94a3b8;
      }
      .sanad-hub-box strong {
        display: block;
        margin-top: 2px;
        font-size: 13.5px;
        color: #5eead4;
      }
      .sanad-hub-controls {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-top: 10px;
      }
      .sanad-hub-btn {
        padding: 7px 12px;
        border-radius: 8px;
        border: 1px solid rgba(45, 212, 191, 0.35);
        background: rgba(45, 212, 191, 0.12);
        color: #ccfbf1;
        font-size: 12.5px;
        font-weight: 700;
        cursor: pointer;
      }
      @media (max-width: 520px) {
        .sanad-hub-tabs {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
    `;
    document.head.appendChild(style);
  }

  function applyCalmOnlineBadge() {
    if (typeof document === 'undefined') return;
    const isEn = document.documentElement.lang === 'en';
    const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    const labelText = online ? (isEn ? 'Connected' : 'متصل') : (isEn ? 'Offline' : 'أوفلاين');

    const statusBadge = document.getElementById('statusValue');
    if (statusBadge) {
      statusBadge.classList.remove('status-connected', 'is-online', 'is-offline');
      statusBadge.classList.add('sanad-calm-online');
      if (!online) statusBadge.classList.add('is-offline');

      let dotEl = statusBadge.querySelector('.calm-dot');
      let spanEl = statusBadge.querySelector('.status-label') || statusBadge.querySelector('span:last-child');
      if (!dotEl || !spanEl) {
        statusBadge.textContent = '';
        dotEl = document.createElement('span');
        dotEl.className = 'calm-dot';
        dotEl.setAttribute('aria-hidden', 'true');
        spanEl = document.createElement('span');
        spanEl.className = 'status-label';
        statusBadge.appendChild(dotEl);
        statusBadge.appendChild(spanEl);
      }
      spanEl.textContent = labelText;
    }

    const syncState = document.getElementById('syncState');
    if (syncState && !syncState.dataset.customSynced) {
      syncState.textContent = labelText;
    }
  }

  function buildGridElement(entries) {
    const grid = document.createElement('div');
    grid.className = 'sanad-hub-grid';
    entries.forEach(([k, v]) => {
      const box = document.createElement('div');
      box.className = 'sanad-hub-box';
      const s = document.createElement('span');
      s.textContent = k;
      const st = document.createElement('strong');
      st.textContent = v;
      box.appendChild(s);
      box.appendChild(st);
      grid.appendChild(box);
    });
    return grid;
  }

  function renderPrayerGrid(containerEl, timings) {
    if (!containerEl) return;
    const t = timings || {};
    const items = [
      ['الفجر', t.Fajr || '--:--'],
      ['الظهر', t.Dhuhr || '--:--'],
      ['العصر', t.Asr || '--:--'],
      ['المغرب', t.Maghrib || '--:--'],
      ['العشاء', t.Isha || '--:--']
    ];
    containerEl.textContent = '';
    containerEl.appendChild(buildGridElement(items));
  }

  function renderMarketGrid(containerEl, noteText) {
    if (!containerEl) return;
    const entries = DEFAULT_MARKETS.map((m) => [
      `${m.name} (${m.symbol})`,
      m.symbol === 'USD/YER' && noteText ? noteText : m.value
    ]);
    containerEl.textContent = '';
    containerEl.appendChild(buildGridElement(entries));
  }

  function setActiveHubTab(tabKey) {
    const hub = document.getElementById(HUB_CONTAINER_ID);
    if (!hub) return;
    const valid = ['radio', 'prayer', 'weather', 'market'].includes(tabKey) ? tabKey : 'radio';
    hub.querySelectorAll('.sanad-hub-tab').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-hub-tab') === valid);
    });
    hub.querySelectorAll('.sanad-hub-panel').forEach((p) => {
      p.classList.toggle('is-active', p.id === `hub-panel-${valid}`);
    });
  }

  function mountSanadCalmHub() {
    if (typeof document === 'undefined' || document.getElementById(HUB_CONTAINER_ID)) return;
    const targetParent = document.getElementById('workspace-box') || document.querySelector('main');
    if (!targetParent) return;

    const hub = document.createElement('section');
    hub.id = HUB_CONTAINER_ID;
    hub.setAttribute('aria-label', 'خدمات سند للراديو والطقس والبورصة ومواقيت الصلاة');
    hub.innerHTML = `
      <div class="sanad-hub-tabs" role="tablist">
        <button type="button" class="sanad-hub-tab is-active" data-hub-tab="radio">الراديو</button>
        <button type="button" class="sanad-hub-tab" data-hub-tab="prayer">مواقيت الصلاة</button>
        <button type="button" class="sanad-hub-tab" data-hub-tab="weather">الطقس</button>
        <button type="button" class="sanad-hub-tab" data-hub-tab="market">البورصة</button>
      </div>

      <div class="sanad-hub-panel is-active" id="hub-panel-radio">
        <div id="calmRadioStatus">إذاعة سند جاهزة بالتسلسل المعتمد.</div>
        <div class="sanad-hub-controls">
          <button type="button" class="sanad-hub-btn" id="calmRadioPlayBtn">تشغيل</button>
          <button type="button" class="sanad-hub-btn" id="calmRadioNextBtn">المقطع التالي</button>
          <button type="button" class="sanad-hub-btn" id="calmRadioStopBtn">إيقاف</button>
        </div>
      </div>

      <div class="sanad-hub-panel" id="hub-panel-prayer">
        <div id="calmPrayerLocation">تحديث المواقيت حسب الموقع والمنطقة الزمنية...</div>
        <div id="calmPrayerGrid"></div>
      </div>

      <div class="sanad-hub-panel" id="hub-panel-weather">
        <div id="calmWeatherText">جارٍ جلب حالة الطقس للموقع الحالي...</div>
      </div>

      <div class="sanad-hub-panel" id="hub-panel-market">
        <div id="calmMarketNote">متابعة الأسواق والبورصة ونشرة الإدارة المركزية.</div>
        <div id="calmMarketGrid"></div>
      </div>
    `;

    targetParent.appendChild(hub);
    renderPrayerGrid(document.getElementById('calmPrayerGrid'), null);
    renderMarketGrid(document.getElementById('calmMarketGrid'), '');

    hub.querySelectorAll('.sanad-hub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        setActiveHubTab(btn.getAttribute('data-hub-tab'));
      });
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
    let audio = document.getElementById('sanadCalmAudioEl');
    if (!audio) {
      audio = document.createElement('audio');
      audio.id = 'sanadCalmAudioEl';
      audio.preload = 'none';
      hub.appendChild(audio);
    }

    const radioStatusEl = document.getElementById('calmRadioStatus');

    function playAt(nextIdx) {
      if (!tracks.length) return;
      idx = ((nextIdx % tracks.length) + tracks.length) % tracks.length;
      const track = tracks[idx];
      if (radioStatusEl) {
        radioStatusEl.textContent = `${idx + 1}/${tracks.length}: ${track.title}`;
      }
      audio.src = track.url;
      audio.onended = () => playAt(idx + 1);
      audio.onerror = () => {
        if (tracks.length > 1) playAt(idx + 1);
      };
      audio.play().catch(() => {});
    }

    document.getElementById('calmRadioPlayBtn')?.addEventListener('click', () => playAt(idx));
    document.getElementById('calmRadioNextBtn')?.addEventListener('click', () => playAt(idx + 1));
    document.getElementById('calmRadioStopBtn')?.addEventListener('click', () => {
      try {
        audio.pause();
      } catch (_) {}
      if (radioStatusEl) radioStatusEl.textContent = 'تم إيقاف البث.';
    });

    loadLivePrayerAndWeather();
    loadLiveMarketNote();
  }

  async function loadLivePrayerAndWeather() {
    const locEl = document.getElementById('calmPrayerLocation');
    const gridEl = document.getElementById('calmPrayerGrid');
    const weatherEl = document.getElementById('calmWeatherText');

    const tz =
      typeof Intl !== 'undefined' && Intl.DateTimeFormat
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Aden'
        : 'Asia/Aden';

    let lat = 14.5167;
    let lon = 46.8333;
    let cityLabel = 'عتق • اليمن';

    try {
      const pos = await new Promise((resolve) => {
        if (!navigator.geolocation) return resolve(null);
        navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), { timeout: 3500 });
      });
      if (pos && pos.coords) {
        lat = pos.coords.latitude;
        lon = pos.coords.longitude;
        cityLabel = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
      }
    } catch (_) {}

    if (locEl) locEl.textContent = `الموقع: ${cityLabel} • ${tz}`;

    try {
      const prayerRes = await fetch(
        `https://api.aladhan.com/v1/timings?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&method=4&timezonestring=${encodeURIComponent(tz)}`
      );
      if (prayerRes.ok) {
        const json = await prayerRes.json();
        const timings = json && json.data && json.data.timings ? json.data.timings : null;
        if (timings && gridEl) {
          renderPrayerGrid(gridEl, timings);
        }
      }
    } catch (_) {}

    try {
      const weatherRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current_weather=true`
      );
      if (weatherRes.ok) {
        const wJson = await weatherRes.json();
        const cw = wJson && wJson.current_weather ? wJson.current_weather : null;
        if (cw && weatherEl) {
          weatherEl.textContent = `درجة الحرارة الحالية: ${cw.temperature}°C • سرعة الرياح: ${cw.windspeed} كم/س (${cityLabel})`;
        }
      }
    } catch (_) {
      if (weatherEl) weatherEl.textContent = `متابعة الطقس لموقع ${cityLabel} جاهزة.`;
    }
  }

  async function loadLiveMarketNote() {
    const noteEl = document.getElementById('calmMarketNote');
    const gridEl = document.getElementById('calmMarketGrid');
    try {
      const res = await fetch('/api/radio/state', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const note =
        data && data.state && data.state.marketNote ? String(data.state.marketNote) : '';
      if (note && noteEl) {
        noteEl.textContent = note;
      }
      if (gridEl) {
        renderMarketGrid(gridEl, note);
      }
    } catch (_) {}
  }

  function refreshHubData() {
    applyCalmOnlineBadge();
    loadLivePrayerAndWeather();
    loadLiveMarketNote();
  }

  function initCalmHub() {
    injectCalmTurquoiseTheme();
    applyCalmOnlineBadge();
    mountSanadCalmHub();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initCalmHub);
    } else {
      initCalmHub();
    }
    window.addEventListener('online', applyCalmOnlineBadge);
    window.addEventListener('offline', applyCalmOnlineBadge);
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(applyCalmOnlineBadge).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['lang']
      });
    }
  }

  global.SanadCalmHub = Object.freeze({
    init: initCalmHub,
    applyCalmOnlineBadge,
    mountSanadCalmHub,
    setTab: setActiveHubTab,
    refresh: refreshHubData
  });
})(typeof window !== 'undefined' ? window : globalThis);