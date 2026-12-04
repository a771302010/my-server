(function (global) {
  'use strict';

  const STYLE_ID = 'sanad-clean-protocol-style';
  const TIER_META = {
    ESS: { code: 'SIM-ESS', price: '$0' },
    SLV: { code: 'SIM-SLV', price: '$2.5' },
    GLD: { code: 'SIM-GLD', price: '$5' },
    DMD: { code: 'SIM-DMD', price: '$10' }
  };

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
      if (el.children.length === 0) {
        const raw = (el.textContent || '').trim();
        if (/^(متصل|Connected)\s*[•·|-]\s*\d+\s*ms/i.test(raw)) {
          el.textContent = text;
        }
      }
    });
  }

  function syncActiveCardSummary() {
    if (typeof document === 'undefined') return;
    const summaryEl = document.getElementById('activeCardSummary');
    if (!summaryEl) return;

    const accCard = (document.getElementById('accCardVal')?.textContent || '').trim();
    const inputCard = (document.getElementById('cardNumber')?.value || '').trim();
    const cardMatch = (accCard || inputCard).match(/\b88\d{6}\b/);
    const cardNum = cardMatch ? cardMatch[0] : '88XXXXXX';

    const tierRaw = (document.getElementById('tier')?.value || 'ESS').toUpperCase();
    const meta = TIER_META[tierRaw] || TIER_META.ESS;
    summaryEl.textContent = `${cardNum} • ${meta.code} (${meta.price})`;
  }

  async function hydrateTabsLiveData() {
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

    const prayerEl = document.getElementById('prayerTimesInline');
    const weatherEl = document.getElementById('weatherText');
    const marketEl = document.getElementById('marketText');

    try {
      const r = await fetch(
        `https://api.aladhan.com/v1/timings?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&method=4&timezonestring=${encodeURIComponent(tz)}`
      );
      if (r.ok) {
        const j = await r.json();
        const t = j && j.data && j.data.timings ? j.data.timings : null;
        if (t && prayerEl) {
          prayerEl.textContent = `${city} • الفجر ${t.Fajr} | الظهر ${t.Dhuhr} | العصر ${t.Asr} | المغرب ${t.Maghrib} | العشاء ${t.Isha}`;
        }
      }
    } catch (_) {}

    try {
      const wr = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current_weather=true`
      );
      if (wr.ok) {
        const wj = await wr.json();
        const cw = wj && wj.current_weather ? wj.current_weather : null;
        if (cw && weatherEl) {
          weatherEl.textContent = `الحرارة: ${cw.temperature}°C • الرياح: ${cw.windspeed} كم/س (${city})`;
        }
      }
    } catch (_) {}

    try {
      const mr = await fetch('/api/radio/state', { cache: 'no-store' });
      if (mr.ok) {
        const mj = await mr.json();
        const note = mj && mj.state && mj.state.marketNote ? String(mj.state.marketNote).trim() : '';
        if (note && marketEl) {
          marketEl.textContent = note;
        }
      }
    } catch (_) {}
  }

  function init() {
    injectCleanStyles();
    cleanRepeatedStatusLabels();
    syncActiveCardSummary();
    hydrateTabsLiveData();

    if (typeof MutationObserver !== 'undefined') {
      const accCardEl = document.getElementById('accCardVal');
      if (accCardEl) {
        new MutationObserver(syncActiveCardSummary).observe(accCardEl, {
          characterData: true,
          childList: true,
          subtree: true
        });
      }
    }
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
    syncActiveCardSummary,
    hydrateTabsLiveData
  });
})(typeof window !== 'undefined' ? window : globalThis);