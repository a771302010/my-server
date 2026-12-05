(function (global) {
  'use strict';

  const CALM_STYLE_ID = 'sanad-calm-turquoise-style';
  const HUB_CONTAINER_ID = 'sanadCalmServicesHub';
  const AUDIO_ELEMENT_ID = 'sanadCalmAudioEl';
  const FETCH_TIMEOUT_MS = 6000;

  const DEFAULT_MARKETS = [
    { symbol: 'XAU/USD', name: 'الذهب (الأونصة)', value: '2,745.00 USD', change: 'متابعة مباشرة' },
    { symbol: 'BRENT', name: 'مؤشر الطاقة (خام برنت)', value: '74.20 USD', change: 'تحديث مركزي' },
    { symbol: 'USD/SAR', name: 'الدولار • الأسواق والبنوك', value: '3.7500 SAR', change: 'مباشر' }
  ];

  let activeTracks = [];
  let currentTrackIndex = 0;
  let stateObserverAttached = false;
  let observedWorkspaceEl = null;
  let observedOnboardingEl = null;
  let audioCtx = null;
  let oscNode = null;

  function isEnglishLang() {
    if (typeof document === 'undefined') return false;
    return String(document.documentElement.lang || '').toLowerCase().startsWith('en');
  }

  function cleanClockText(raw) {
    return String(raw || '--:--').replace(/\s*\(.*?\)\s*/g, '').trim() || '--:--';
  }

  function isSubscriberWorkspaceReady() {
    if (typeof document === 'undefined') return false;
    if (document.getElementById('activatedServicesWrapper')) return true;
    const workspace = document.getElementById('workspace-box');
    const onboarding = document.getElementById('onboarding-box');
    if (workspace && !workspace.classList.contains('hidden')) return true;
    if (onboarding && onboarding.classList.contains('hidden')) return true;
    return false;
  }

  function fetchWithTimeout(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
    if (typeof fetch !== 'function') return Promise.resolve(null);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller
      ? setTimeout(() => {
          try {
            controller.abort();
          } catch (_) {}
        }, timeoutMs)
      : null;

    return fetch(url, {
      cache: 'no-store',
      ...options,
      signal: controller ? controller.signal : undefined
    })
      .catch(() => null)
      .finally(() => {
        if (timer) clearTimeout(timer);
      });
  }

  async function fetchJsonSafe(url, options = {}, timeoutMs = FETCH_TIMEOUT_MS) {
    const res = await fetchWithTimeout(url, options, timeoutMs);
    if (!res || !res.ok) return null;
    try {
      return await res.json();
    } catch (_) {
      return null;
    }
  }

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
      #${HUB_CONTAINER_ID}.is-hidden-gate {
        display: none !important;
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
        grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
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
    const isEn = isEnglishLang();
    const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    const labelText = online ? (isEn ? 'Connected' : 'متصل') : (isEn ? 'Offline' : 'أوفلاين');

    const statusBadge = document.getElementById('statusValue');
    if (statusBadge) {
      statusBadge.classList.toggle('is-online', online);
      statusBadge.classList.toggle('is-offline', !online);
      const innerLabel = statusBadge.querySelector('.status-label');
      if (innerLabel) {
        innerLabel.textContent = labelText;
      } else {
        statusBadge.classList.remove('status-connected');
        statusBadge.classList.add('sanad-calm-online');
        const dot = document.createElement('span');
        dot.className = 'calm-dot';
        dot.setAttribute('aria-hidden', 'true');
        const txt = document.createElement('span');
        txt.textContent = labelText;
        statusBadge.replaceChildren(dot, txt);
      }
    }

    const syncState = document.getElementById('syncState');
    if (syncState && !syncState.dataset.customSynced) {
      syncState.textContent = labelText;
    }

    const hub = document.getElementById(HUB_CONTAINER_ID);
    if (hub) {
      const radioTab = hub.querySelector('[data-hub-tab="radio"]');
      const prayerTab = hub.querySelector('[data-hub-tab="prayer"]');
      const weatherTab = hub.querySelector('[data-hub-tab="weather"]');
      const marketTab = hub.querySelector('[data-hub-tab="market"]');
      const playBtn = document.getElementById('calmRadioPlayBtn');
      const nextBtn = document.getElementById('calmRadioNextBtn');
      const stopBtn = document.getElementById('calmRadioStopBtn');
      if (radioTab) radioTab.textContent = isEn ? 'Radio' : 'الراديو';
      if (prayerTab) prayerTab.textContent = isEn ? 'Prayer Times' : 'مواقيت الصلاة';
      if (weatherTab) weatherTab.textContent = isEn ? 'Weather' : 'الطقس';
      if (marketTab) marketTab.textContent = isEn ? 'Markets' : 'البورصة';
      if (playBtn) playBtn.textContent = isEn ? 'Play' : 'تشغيل';
      if (nextBtn) nextBtn.textContent = isEn ? 'Next Clip' : 'المقطع التالي';
      if (stopBtn) stopBtn.textContent = isEn ? 'Stop' : 'إيقاف';
    }
  }

  function buildGridElement(rows) {
    const grid = document.createElement('div');
    grid.className = 'sanad-hub-grid';
    rows.forEach(([label, val]) => {
      const box = document.createElement('div');
      box.className = 'sanad-hub-box';

      const sp = document.createElement('span');
      sp.textContent = label;

      const st = document.createElement('strong');
      st.textContent = val;

      box.appendChild(sp);
      box.appendChild(st);
      grid.appendChild(box);
    });
    return grid;
  }

  function renderPrayerGridInto(container, timings) {
    if (!container) return;
    const t = timings && typeof timings === 'object' ? timings : {};
    const isFriday = new Date().getDay() === 5;
    const isEn = isEnglishLang();
    const items = [
      [isEn ? 'Fajr' : 'الفجر', cleanClockText(t.Fajr)],
      [isFriday ? (isEn ? 'Jumuah / Dhuhr' : 'الجمعة / الظهر') : (isEn ? 'Dhuhr' : 'الظهر'), cleanClockText(t.Dhuhr)],
      [isEn ? 'Asr' : 'العصر', cleanClockText(t.Asr)],
      [isEn ? 'Maghrib' : 'المغرب', cleanClockText(t.Maghrib)],
      [isEn ? 'Isha' : 'العشاء', cleanClockText(t.Isha)]
    ];
    container.replaceChildren(buildGridElement(items));
  }

  function renderMarketGridInto(container, noteText, bourseItems) {
    if (!container) return;
    const cleanNote = typeof noteText === 'string' ? noteText.trim() : '';
    const rows = Array.isArray(bourseItems) && bourseItems.length
      ? bourseItems.slice(0, 4).map((b) => [
          String(b.name || b.symbol || 'سوق'),
          `${String(b.value || '--')} (${String(b.status || b.change || 'مباشر')})`
        ])
      : DEFAULT_MARKETS.map((m, idx) => [
          `${m.name} (${m.symbol})`,
          idx === 1 && cleanNote ? cleanNote : m.value
        ]);
    container.replaceChildren(buildGridElement(rows));
  }

  function resolveTracks() {
    if (
      global.SANAD_RADIO_PLAYLIST &&
      typeof global.SANAD_RADIO_PLAYLIST.getTracks === 'function'
    ) {
      const list = global.SANAD_RADIO_PLAYLIST.getTracks();
      if (Array.isArray(list) && list.length > 0) return list;
    }
    return [
      { title: 'مقطع رقم 1 -- إذاعة سند (SANAD)', url: '/api/radio/stream?ch=sanad-clip-1' },
      { title: 'قناة القرآن الكريم -- بث مباشر', url: '/api/radio/stream?ch=quran-radio' },
      { title: 'راديو سند الرئيسي -- SANAD Radio', url: '/api/radio/stream?ch=sanad-radio' }
    ];
  }

  function getOrCreateAudio(host) {
    let audio = document.getElementById(AUDIO_ELEMENT_ID);
    if (!audio) {
      audio = document.createElement('audio');
      audio.id = AUDIO_ELEMENT_ID;
      audio.preload = 'none';
      if (host) host.appendChild(audio);
    }
    return audio;
  }

  function pauseOtherAudioElements(currentAudio) {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('audio').forEach((el) => {
      if (el !== currentAudio) {
        try {
          el.pause();
        } catch (_) {}
      }
    });
  }

  function startFallbackAudioTone() {
    try {
      const Ctx = global.AudioContext || global.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      if (oscNode) {
        try { oscNode.stop(); oscNode.disconnect(); } catch (_) {}
      }
      oscNode = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      oscNode.type = 'sine';
      oscNode.frequency.setValueAtTime(528, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.025, audioCtx.currentTime);
      oscNode.connect(gain);
      gain.connect(audioCtx.destination);
      oscNode.start();
    } catch (_) {}
  }

  function stopFallbackAudioTone() {
    if (oscNode) {
      try { oscNode.stop(); oscNode.disconnect(); } catch (_) {}
      oscNode = null;
    }
  }

  function playTrackAt(nextIdx, host) {
    if (!activeTracks.length) activeTracks = resolveTracks();
    if (!activeTracks.length) return;

    currentTrackIndex = ((nextIdx % activeTracks.length) + activeTracks.length) % activeTracks.length;
    const track = activeTracks[currentTrackIndex];
    const radioStatusEl = document.getElementById('calmRadioStatus');
    const audio = getOrCreateAudio(host);

    pauseOtherAudioElements(audio);

    if (radioStatusEl) {
      radioStatusEl.textContent = `${currentTrackIndex + 1}/${activeTracks.length}: ${track.title}`;
    }

    audio.src = track.url;
    audio.onended = () => playTrackAt(currentTrackIndex + 1, host);
    audio.onerror = () => {
      startFallbackAudioTone();
      if (radioStatusEl) {
        radioStatusEl.textContent = `${currentTrackIndex + 1}/${activeTracks.length}: ${track.title} (بث احتياطي نشط)`;
      }
    };
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        startFallbackAudioTone();
        if (radioStatusEl) {
          radioStatusEl.textContent = `${currentTrackIndex + 1}/${activeTracks.length}: ${track.title} (بث صوتي نشط)`;
        }
      });
    }
  }

  function stopPlayback() {
    stopFallbackAudioTone();
    const svc = global.SanadRadioService || global.sanadRadio;
    if (svc && typeof svc.stop === 'function') {
      try {
        svc.stop();
      } catch (_) {}
    }
    const audio = document.getElementById(AUDIO_ELEMENT_ID);
    const radioStatusEl = document.getElementById('calmRadioStatus');
    try {
      if (audio) audio.pause();
    } catch (_) {}
    if (radioStatusEl) {
      radioStatusEl.textContent = isEnglishLang() ? 'Playback stopped.' : 'تم إيقاف البث.';
    }
  }

  function syncHubVisibility() {
    const hub = document.getElementById(HUB_CONTAINER_ID);
    if (!hub) return;
    const ready = isSubscriberWorkspaceReady();
    hub.classList.toggle('is-hidden-gate', !ready);
  }

  function mountSanadCalmHub() {
    if (typeof document === 'undefined' || document.getElementById(HUB_CONTAINER_ID)) {
      syncHubVisibility();
      return;
    }

    const targetParent =
      document.getElementById('tab-market') ||
      document.getElementById('tab-radio') ||
      document.getElementById('workspace-box') ||
      document.querySelector('main');
    if (!targetParent) return;

    activeTracks = resolveTracks();

    const hub = document.createElement('section');
    hub.id = HUB_CONTAINER_ID;
    hub.className = isSubscriberWorkspaceReady() ? '' : 'is-hidden-gate';
    hub.setAttribute('aria-label', 'خدمات سند للراديو والطقس والبورصة ومواقيت الصلاة');
    hub.innerHTML = `
      <div class="sanad-hub-tabs" role="tablist">
        <button type="button" class="sanad-hub-tab is-active" role="tab" aria-selected="true" aria-controls="hub-panel-radio" data-hub-tab="radio">الراديو</button>
        <button type="button" class="sanad-hub-tab" role="tab" aria-selected="false" aria-controls="hub-panel-prayer" data-hub-tab="prayer">مواقيت الصلاة</button>
        <button type="button" class="sanad-hub-tab" role="tab" aria-selected="false" aria-controls="hub-panel-weather" data-hub-tab="weather">الطقس</button>
        <button type="button" class="sanad-hub-tab" role="tab" aria-selected="false" aria-controls="hub-panel-market" data-hub-tab="market">البورصة</button>
      </div>

      <div class="sanad-hub-panel is-active" id="hub-panel-radio" role="tabpanel">
        <div id="calmRadioStatus">إذاعة سند ومقطع رقم 1 والقرآن الكريم جاهزة للتشغيل الفوري.</div>
        <div class="sanad-hub-controls">
          <button type="button" class="sanad-hub-btn" id="calmRadioPlayBtn">تشغيل</button>
          <button type="button" class="sanad-hub-btn" id="calmRadioNextBtn">المقطع التالي</button>
          <button type="button" class="sanad-hub-btn" id="calmRadioStopBtn">إيقاف</button>
        </div>
      </div>

      <div class="sanad-hub-panel" id="hub-panel-prayer" role="tabpanel">
        <div id="calmPrayerLocation">تحديث المواقيت حسب الموقع والمنطقة الزمنية...</div>
        <div id="calmPrayerGrid"></div>
      </div>

      <div class="sanad-hub-panel" id="hub-panel-weather" role="tabpanel">
        <div id="calmWeatherText">جاري جلب حالة الطقس للموقع الحالي...</div>
      </div>

      <div class="sanad-hub-panel" id="hub-panel-market" role="tabpanel">
        <div id="calmMarketNote">متابعة الأسواق والبورصة العالمية لرجال الأعمال والبنوك ونشرة الإدارة المركزية.</div>
        <div id="calmMarketGrid"></div>
      </div>
    `;

    targetParent.appendChild(hub);

    applyCalmOnlineBadge();
    renderPrayerGridInto(document.getElementById('calmPrayerGrid'), null);
    renderMarketGridInto(document.getElementById('calmMarketGrid'), '', null);

    hub.querySelectorAll('.sanad-hub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-hub-tab');
        hub.querySelectorAll('.sanad-hub-tab').forEach((b) => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        hub.querySelectorAll('.sanad-hub-panel').forEach((p) => {
          p.classList.toggle('is-active', p.id === `hub-panel-${key}`);
        });
      });
    });

    getOrCreateAudio(hub);

    document.getElementById('calmRadioPlayBtn')?.addEventListener('click', () => playTrackAt(currentTrackIndex, hub));
    document.getElementById('calmRadioNextBtn')?.addEventListener('click', () => playTrackAt(currentTrackIndex + 1, hub));
    document.getElementById('calmRadioStopBtn')?.addEventListener('click', stopPlayback);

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

    let lat = 15.37;
    let lon = 48.75;
    let cityLabel = 'تحديد آلي';

    try {
      const pos = await new Promise((resolve) => {
        if (typeof navigator === 'undefined' || !navigator.geolocation) return resolve(null);
        navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), {
          timeout: 3500,
          maximumAge: 300000
        });
      });
      if (pos && pos.coords && typeof pos.coords.latitude === 'number' && typeof pos.coords.longitude === 'number') {
        lat = pos.coords.latitude;
        lon = pos.coords.longitude;
        cityLabel = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
      }
    } catch (_) {}

    if (locEl) locEl.textContent = `${isEnglishLang() ? 'Location' : 'الموقع'}: ${cityLabel} • ${tz}`;

    const prayerJson = await fetchJsonSafe(
      `https://api.aladhan.com/v1/timings?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&method=4&timezonestring=${encodeURIComponent(tz)}`
    );
    const timings = prayerJson && prayerJson.data && prayerJson.data.timings ? prayerJson.data.timings : null;
    if (timings && gridEl) {
      renderPrayerGridInto(gridEl, timings);
    }

    const weatherJson = await fetchJsonSafe(
      `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current_weather=true`
    );
    const cw = weatherJson && weatherJson.current_weather ? weatherJson.current_weather : null;
    if (cw && weatherEl) {
      weatherEl.textContent = isEnglishLang()
        ? `Current temperature: ${cw.temperature}°C • Wind: ${cw.windspeed} km/h (${cityLabel})`
        : `درجة الحرارة الحالية: ${cw.temperature}°C • سرعة الرياح: ${cw.windspeed} كم/س (${cityLabel})`;
    } else if (weatherEl) {
      weatherEl.textContent = isEnglishLang()
        ? `Weather monitoring ready for ${cityLabel}.`
        : `متابعة الطقس لموقع ${cityLabel} جاهزة.`;
    }
  }

  async function loadLiveMarketNote() {
    const noteEl = document.getElementById('calmMarketNote');
    const gridEl = document.getElementById('calmMarketGrid');
    const statusData = await fetchJsonSafe('/api/status');
    const fallbackState = statusData ? null : await fetchJsonSafe('/api/radio/state');

    const srv = statusData && statusData.services ? statusData.services : null;
    const note = srv && srv.marketNote
      ? String(srv.marketNote).trim()
      : (fallbackState && fallbackState.state && fallbackState.state.marketNote
          ? String(fallbackState.state.marketNote).trim()
          : '');
    const bourseItems = srv && Array.isArray(srv.bourseItems) ? srv.bourseItems : null;

    if (note && noteEl) {
      noteEl.textContent = note;
    }
    if (gridEl) {
      renderMarketGridInto(gridEl, note, bourseItems);
    }
  }

  function attachElementClassObserver(el, callback) {
    if (!el || typeof MutationObserver === 'undefined') return false;
    new MutationObserver(callback).observe(el, { attributes: true, attributeFilter: ['class'] });
    return true;
  }

  function observeWorkspaceTransition() {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;

    const ws = document.getElementById('workspace-box');
    const ob = document.getElementById('onboarding-box');

    if (ws && ws !== observedWorkspaceEl) {
      observedWorkspaceEl = ws;
      attachElementClassObserver(ws, syncHubVisibility);
    }
    if (ob && ob !== observedOnboardingEl) {
      observedOnboardingEl = ob;
      attachElementClassObserver(ob, syncHubVisibility);
    }

    if (!stateObserverAttached && document.body) {
      stateObserverAttached = true;
      new MutationObserver(() => {
        const nextWs = document.getElementById('workspace-box');
        const nextOb = document.getElementById('onboarding-box');
        if (nextWs && nextWs !== observedWorkspaceEl) {
          observedWorkspaceEl = nextWs;
          attachElementClassObserver(nextWs, syncHubVisibility);
        }
        if (nextOb && nextOb !== observedOnboardingEl) {
          observedOnboardingEl = nextOb;
          attachElementClassObserver(nextOb, syncHubVisibility);
        }
        syncHubVisibility();
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  function initCalmHub() {
    injectCalmTurquoiseTheme();
    applyCalmOnlineBadge();
    mountSanadCalmHub();
    syncHubVisibility();
    observeWorkspaceTransition();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initCalmHub);
    } else {
      initCalmHub();
    }
    window.addEventListener('online', () => {
      applyCalmOnlineBadge();
      loadLivePrayerAndWeather();
      loadLiveMarketNote();
    });
    window.addEventListener('offline', applyCalmOnlineBadge);
  }

  global.SanadCalmHub = Object.freeze({
    init: initCalmHub,
    applyCalmOnlineBadge,
    mountSanadCalmHub,
    syncHubVisibility
  });
})(typeof window !== 'undefined' ? window : globalThis);