(function (global) {
  'use strict';

  const STYLE_ID = 'sanad-clean-protocol-style';
  const API_BASES = ['', 'https://my-server-t0s5.onrender.com'];
  const TIER_META = {
    POP: { code: 'SIM-POP', price: '$1' },
    BET: { code: 'SIM-BET', price: '$2.5' },
    T3: { code: 'SIM-T3', price: '$5' },
    VIP: { code: 'SIM-VIP', price: '$10' },
    SPECIAL: { code: 'SIM-SPECIAL', price: '$0' },
    ESS: { code: 'SIM-ESS', price: '$0' },
    SLV: { code: 'SIM-SLV', price: '$2.5' },
    GLD: { code: 'SIM-GLD', price: '$5' },
    DMD: { code: 'SIM-DMD', price: '$10' }
  };

  let hydrationInFlight = null;
  let observersBound = false;

  function isEnglish() {
    return typeof document !== 'undefined' && document.documentElement.lang === 'en';
  }

  function isOnline() {
    return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  }

  function toAsciiDigits(val) {
    return String(val === undefined || val === null ? '' : val)
      .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1776));
  }

  function fetchWithTimeout(url, options = {}, timeoutMs = 4500) {
    if (typeof AbortController === 'undefined') {
      return fetch(url, options);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      try {
        controller.abort();
      } catch (_) {}
    }, timeoutMs);

    return fetch(url, { ...options, signal: controller.signal }).finally(() => {
      clearTimeout(timer);
    });
  }

  async function fetchInternalJson(path) {
    for (let i = 0; i < API_BASES.length; i++) {
      const base = API_BASES[i];
      try {
        const res = await fetchWithTimeout(`${base}${path}`, { cache: 'no-store' }, 4500);
        if (res && res.ok) {
          return await res.json();
        }
      } catch (_) {}
    }
    return null;
  }

  function cleanTimeStr(raw) {
    return String(raw || '').replace(/\s*\(.*?\)\s*/g, '').trim();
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
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function cleanRepeatedStatusLabels() {
    if (typeof document === 'undefined') return;
    const en = isEnglish();
    const online = isOnline();
    const labelText = online ? (en ? 'Connected' : 'متصل') : (en ? 'Offline' : 'أوفلاين');

    const statusEl = document.getElementById('statusValue');
    if (statusEl) {
      statusEl.classList.toggle('is-online', online);
      statusEl.classList.toggle('is-offline', !online);
      const existingLabel = statusEl.querySelector('.status-label');
      if (existingLabel) {
        existingLabel.textContent = labelText;
      } else if (!statusEl.querySelector('.sanad-dot')) {
        statusEl.className = `sanad-online-pill${online ? '' : ' is-offline'}`;
        const dot = document.createElement('span');
        dot.className = 'sanad-dot';
        dot.setAttribute('aria-hidden', 'true');
        const txt = document.createElement('span');
        txt.textContent = labelText;
        statusEl.replaceChildren(dot, txt);
      } else {
        const spans = statusEl.querySelectorAll('span');
        const lastSpan = spans.length ? spans[spans.length - 1] : null;
        if (lastSpan && lastSpan !== statusEl.querySelector('.sanad-dot')) {
          lastSpan.textContent = labelText;
        }
      }
    }

    const syncState = document.getElementById('syncState');
    if (syncState && !syncState.dataset.customSynced) {
      syncState.textContent = labelText;
    }

    document.querySelectorAll('[data-status-pill], .status-pill, #statusValue, #syncState').forEach((el) => {
      if (el.children.length === 0) {
        const raw = (el.textContent || '').trim();
        if (/^(متصل|Connected)\s*[•·|-]\s*\d+\s*ms/i.test(raw)) {
          el.textContent = labelText;
        }
      }
    });
  }

  function syncActiveCardSummary() {
    if (typeof document === 'undefined') return;
    const summaryEl = document.getElementById('activeCardSummary');
    if (!summaryEl) return;

    const tierRaw = String(document.getElementById('tier')?.value || 'POP').toUpperCase().trim();
    const meta = TIER_META[tierRaw] || TIER_META.POP;

    const accCard = toAsciiDigits(document.getElementById('accCardVal')?.textContent || '').trim();
    if (accCard === 'خاص') {
      summaryEl.textContent = `خاص • ${meta.code}`;
      return;
    }

    const inputCard = toAsciiDigits(document.getElementById('cardNumber')?.value || '').trim();
    const cardMatch = `${accCard} ${inputCard}`.match(/\b88\d{6,}\b/);
    const cardNum = cardMatch ? cardMatch[0] : '88XXXXXX';

    summaryEl.textContent = `${cardNum} • ${meta.code}`;
  }

  async function runHydration() {
    if (!isOnline()) return;

    const now = new Date();
    const isFriday = now.getDay() === 5;
    const tz =
      typeof Intl !== 'undefined' && Intl.DateTimeFormat
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Aden'
        : 'Asia/Aden';

    let lat = 15.37;
    let lon = 48.75;
    let city = isEnglish() ? 'Auto Location' : 'تحديد آلي';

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
        city = `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
      }
    } catch (_) {}

    const prayerEl = document.getElementById('prayerTimesInline');
    const weatherEl = document.getElementById('weatherText');
    const marketEl = document.getElementById('marketText');

    try {
      const r = await fetchWithTimeout(
        `https://api.aladhan.com/v1/timings?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&method=4&timezonestring=${encodeURIComponent(tz)}`,
        { cache: 'no-store' }
      );
      if (r && r.ok) {
        const j = await r.json();
        const tm = j && j.data && j.data.timings ? j.data.timings : null;
        if (tm && prayerEl && tm.Fajr && tm.Dhuhr && tm.Asr && tm.Maghrib && tm.Isha) {
          const fajr = cleanTimeStr(tm.Fajr);
          const dhuhr = cleanTimeStr(tm.Dhuhr);
          const asr = cleanTimeStr(tm.Asr);
          const maghrib = cleanTimeStr(tm.Maghrib);
          const isha = cleanTimeStr(tm.Isha);
          const noonName = isFriday
            ? (isEnglish() ? 'Jumuah/Dhuhr' : 'الجمعة / الظهر')
            : (isEnglish() ? 'Dhuhr' : 'الظهر');

          prayerEl.textContent = isEnglish()
            ? `${city} • Fajr ${fajr} | ${noonName} ${dhuhr} | Asr ${asr} | Maghrib ${maghrib} | Isha ${isha}`
            : `${city} • الفجر ${fajr} | ${noonName} ${dhuhr} | العصر ${asr} | المغرب ${maghrib} | العشاء ${isha}`;
        }
      }
    } catch (_) {}

    try {
      const wr = await fetchWithTimeout(
        `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current_weather=true`,
        { cache: 'no-store' }
      );
      if (wr && wr.ok) {
        const wj = await wr.json();
        const cw = wj && wj.current_weather ? wj.current_weather : null;
        if (cw && weatherEl && typeof cw.temperature !== 'undefined' && typeof cw.windspeed !== 'undefined') {
          weatherEl.textContent = isEnglish()
            ? `Temp: ${cw.temperature}°C • Wind: ${cw.windspeed} km/h (${city})`
            : `الحرارة: ${cw.temperature}°C • الرياح: ${cw.windspeed} كم/س (${city})`;
        }
      }
    } catch (_) {}

    if (marketEl) {
      let note = '';
      const sj = await fetchInternalJson('/api/status');
      note = sj && sj.services && sj.services.marketNote ? String(sj.services.marketNote).trim() : '';

      if (!note) {
        const mj = await fetchInternalJson('/api/radio/state');
        note = mj && mj.state && mj.state.marketNote ? String(mj.state.marketNote).trim() : '';
      }

      if (note) {
        marketEl.textContent = note;
      }
    }
  }

  function hydrateTabsLiveData() {
    if (hydrationInFlight) return hydrationInFlight;
    hydrationInFlight = runHydration().finally(() => {
      hydrationInFlight = null;
    });
    return hydrationInFlight;
  }

  function init() {
    injectCleanStyles();
    cleanRepeatedStatusLabels();
    syncActiveCardSummary();
    hydrateTabsLiveData();

    if (observersBound || typeof MutationObserver === 'undefined') return;
    observersBound = true;

    const accCardEl = document.getElementById('accCardVal');
    if (accCardEl) {
      new MutationObserver(syncActiveCardSummary).observe(accCardEl, {
        characterData: true,
        childList: true,
        subtree: true
      });
    }

    const tierEl = document.getElementById('tier');
    if (tierEl) {
      tierEl.addEventListener('change', syncActiveCardSummary);
    }

    const cardInputEl = document.getElementById('cardNumber');
    if (cardInputEl) {
      cardInputEl.addEventListener('input', syncActiveCardSummary);
    }

    if (document.documentElement) {
      new MutationObserver(() => {
        cleanRepeatedStatusLabels();
        syncActiveCardSummary();
      }).observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['lang']
      });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
    window.addEventListener('online', () => {
      cleanRepeatedStatusLabels();
      hydrateTabsLiveData();
    });
    window.addEventListener('offline', cleanRepeatedStatusLabels);
  }

  global.SanadCleanProtocol = Object.freeze({
    init,
    cleanRepeatedStatusLabels,
    syncActiveCardSummary,
    hydrateTabsLiveData
  });
})(typeof window !== 'undefined' ? window : globalThis);
