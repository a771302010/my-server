(() => {
  'use strict';

  const STORAGE_REGION_KEY = 'sanad_global_region_v1';

  const DEFAULT_REGIONS = [
    { code: 'YE', label: 'اليمن -- صنعاء / السواحل', city: 'صنعاء', timezone: 'Asia/Aden' },
    { code: 'SA', label: 'السعودية -- الرياض / جدة', city: 'الرياض', timezone: 'Asia/Riyadh' },
    { code: 'US', label: 'الولايات المتحدة -- نيويورك', city: 'نيويورك', timezone: 'America/New_York' },
    { code: 'CN', label: 'الصين -- بكين / شنغهاي', city: 'بكين', timezone: 'Asia/Shanghai' }
  ];

  function safeGet(key) {
    try {
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeSet(key, val) {
    try {
      localStorage.setItem(key, val);
    } catch (_) {}
  }

  function getSavedRegion() {
    try {
      const raw = safeGet(STORAGE_REGION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.code) return parsed;
      }
    } catch (_) {}
    return DEFAULT_REGIONS[0];
  }

  function injectStylesOnce() {
    if (document.getElementById('sanadGlobalHubStyles')) return;
    const style = document.createElement('style');
    style.id = 'sanadGlobalHubStyles';
    style.textContent = `
      .sgh-box {
        margin-top: 14px;
        padding: 14px;
        border-radius: 14px;
        background: rgba(11, 17, 32, 0.92);
        border: 1px solid rgba(56, 189, 248, 0.28);
        color: #f8fafc;
      }
      .sgh-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 12px;
      }
      .sgh-title {
        font-size: 15px;
        font-weight: 700;
        color: #f59e0b;
      }
      .sgh-controls {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 12px;
      }
      .sgh-select,
      .sgh-input,
      .sgh-btn {
        padding: 8px 10px;
        border-radius: 9px;
        border: 1px solid rgba(148, 163, 184, 0.35);
        background: rgba(15, 23, 42, 0.95);
        color: #f8fafc;
        font-size: 13px;
        font-family: inherit;
      }
      .sgh-btn {
        background: rgba(2, 132, 199, 0.28);
        border-color: rgba(56, 189, 248, 0.65);
        font-weight: 700;
        cursor: pointer;
      }
      .sgh-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
        gap: 10px;
      }
      .sgh-card {
        padding: 11px;
        border-radius: 11px;
        background: rgba(15, 23, 42, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.2);
        font-size: 13px;
        line-height: 1.65;
      }
      .sgh-card-title {
        font-weight: 700;
        color: #7dd3fc;
        margin-bottom: 6px;
        font-size: 13.5px;
      }
      .sgh-market-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        padding: 5px 0;
        border-bottom: 1px dashed rgba(148, 163, 184, 0.16);
      }
      .sgh-market-row:last-child {
        border-bottom: 0;
      }
      .sgh-trend-up {
        color: #7dd3fc;
        font-weight: 700;
      }
      .sgh-trend-down {
        color: #f59e0b;
        font-weight: 700;
      }
      .sgh-trend-flat {
        color: #cbd5e1;
      }
      .sgh-fm-section {
        margin-top: 12px;
        padding-top: 10px;
        border-top: 1px solid rgba(148, 163, 184, 0.22);
      }
      .sgh-fm-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
        gap: 8px;
        margin-top: 8px;
      }
      .sgh-fm-item {
        padding: 9px 10px;
        border-radius: 9px;
        background: rgba(212, 175, 55, 0.08);
        border: 1px solid rgba(212, 175, 55, 0.28);
        font-size: 12.5px;
        line-height: 1.55;
      }
    `;
    document.head.appendChild(style);
  }

  function ensureHostContainer() {
    let host = document.getElementById('sanadGlobalServicesContainer');
    if (host) return host;

    const targetParent =
      document.getElementById('tab-ai') ||
      document.querySelector('[data-panel="ai"]') ||
      document.querySelector('main') ||
      document.body;

    host = document.createElement('section');
    host.id = 'sanadGlobalServicesContainer';
    host.className = 'sgh-box';
    host.setAttribute('aria-label', 'الخدمات العالمية والبورصة والطقس ومواقيت الصلاة والراديو');
    targetParent.appendChild(host);
    return host;
  }

  function buildHubSkeleton(host, region) {
    host.innerHTML = `
      <div class="sgh-head">
        <span class="sgh-title">مركز خدمات سند العالمي (البورصة، الطقس، الصلاة، والقنوات)</span>
        <span id="sghRegionBadge" style="font-size:12px;color:#cbd5e1;">${region.code} · ${region.city}</span>
      </div>
      <div class="sgh-controls">
        <select id="sghRegionSelect" class="sgh-select" aria-label="اختيار الدولة أو المنطقة">
          ${DEFAULT_REGIONS.map(
            (r) => `<option value="${r.code}" ${r.code === region.code ? 'selected' : ''}>${r.label}</option>`
          ).join('')}
        </select>
        <input id="sghCityInput" class="sgh-input" type="text" value="${region.city || ''}" placeholder="المدينة أو المنطقة..." />
        <button id="sghRefreshBtn" class="sgh-btn" type="button">تحديث البيانات</button>
      </div>
      <div class="sgh-grid">
        <div class="sgh-card" id="sghMarketsCard">
          <div class="sgh-card-title">البورصة العالمية والأسواق</div>
          <div id="sghMarketsBody" style="color:#cbd5e1;">جارٍ التحميل...</div>
        </div>
        <div class="sgh-card" id="sghWeatherCard">
          <div class="sgh-card-title">الطقس الشامل والارتفاع والبحار</div>
          <div id="sghWeatherBody" style="color:#cbd5e1;">جارٍ التحميل...</div>
        </div>
        <div class="sgh-card" id="sghPrayerCard">
          <div class="sgh-card-title">مواقيت الصلاة حسب المنطقة</div>
          <div id="sghPrayerBody" style="color:#cbd5e1;">جارٍ التحميل...</div>
        </div>
        <div class="sgh-card" id="sghPrimaryRadioCard">
          <div class="sgh-card-title">القنوات الإذاعية الأساسية</div>
          <div id="sghPrimaryRadioBody" style="color:#cbd5e1;">جارٍ التحميل...</div>
        </div>
      </div>
      <div class="sgh-fm-section">
        <div class="sgh-card-title">قنوات الشركاء وترددات FM حسب الدول</div>
        <div id="sghPartnerFmBody" class="sgh-fm-grid" style="color:#cbd5e1;">جارٍ التحميل...</div>
      </div>
    `;
  }

  function renderHubData(payload) {
    if (!payload || !payload.ok) return;

    const badge = document.getElementById('sghRegionBadge');
    if (badge && payload.region) {
      badge.textContent = `${payload.region.code || ''} · ${payload.region.city || ''}`;
    }

    const marketsBody = document.getElementById('sghMarketsBody');
    if (marketsBody && payload.markets && Array.isArray(payload.markets.markets)) {
      marketsBody.innerHTML = payload.markets.markets
        .map((m) => {
          const cls =
            m.direction === 'up'
              ? 'sgh-trend-up'
              : m.direction === 'down'
                ? 'sgh-trend-down'
                : 'sgh-trend-flat';
          return `
            <div class="sgh-market-row">
              <span><strong>${m.name || m.symbol}</strong> <small style="color:#94a3b8;">(${m.symbol})</small></span>
              <span>${m.price ?? '-'} ${m.currency || ''} <span class="${cls}">${m.indicator || ''} ${m.changeLabel || ''}</span></span>
            </div>
          `;
        })
        .join('');
    }

    const weatherBody = document.getElementById('sghWeatherBody');
    if (weatherBody && payload.weather) {
      const atm = payload.weather.atmosphere || {};
      const mar = payload.weather.marineAndTide || {};
      weatherBody.innerHTML = `
        <div><strong>الحالة:</strong> ${atm.summary || '-'}</div>
        <div><strong>الحرارة / الرطوبة:</strong> ${atm.temperatureC ?? '-'}°C · ${atm.humidityPercent ?? '-'}%</div>
        <div><strong>الرياح / الارتفاع:</strong> ${atm.windKmh ?? '-'} كم/س · ${atm.altitudeMeters ?? '-'} م</div>
        <div><strong>البحر والمد والجزر:</strong> ${mar.seaState || '-'} (${mar.tideStatus || '-'})</div>
        <div><strong>الموج / المد القادم:</strong> ${mar.waveHeightMeters ?? '-'} م · ${mar.nextHighTide || '--:--'}</div>
      `;
    }

    const prayerBody = document.getElementById('sghPrayerBody');
    if (prayerBody && payload.prayerTimes && payload.prayerTimes.prayers) {
      const p = payload.prayerTimes.prayers;
      prayerBody.innerHTML = `
        <div>الفجر: <strong>${p.fajr}</strong> · الظهر: <strong>${p.dhuhr}</strong></div>
        <div>العصر: <strong>${p.asr}</strong> · المغرب: <strong>${p.maghrib}</strong></div>
        <div>العشاء: <strong>${p.isha}</strong></div>
      `;
    }

    const primaryRadioBody = document.getElementById('sghPrimaryRadioBody');
    if (primaryRadioBody && payload.radio && Array.isArray(payload.radio.primaryChannels)) {
      primaryRadioBody.innerHTML = payload.radio.primaryChannels
        .map(
          (ch) => `
          <div class="sgh-market-row">
            <span><strong>${ch.name}</strong></span>
            <span style="color:#7dd3fc;">${ch.frequency || 'LIVE'}</span>
          </div>
        `
        )
        .join('');
    }

    const fmBody = document.getElementById('sghPartnerFmBody');
    if (fmBody && payload.radio && Array.isArray(payload.radio.partnerFmChannels)) {
      fmBody.innerHTML = payload.radio.partnerFmChannels
        .map(
          (fm) => `
          <div class="sgh-fm-item">
            <div><strong>${fm.countryName || fm.countryCode}</strong> -- ${fm.frequency || 'FM'}</div>
            <div style="color:#cbd5e1;">${fm.stationName || ''}</div>
          </div>
        `
        .join('');
    }
  }

  async function fetchAndRenderHub(region) {
    const params = new URLSearchParams({
      country: region.code || 'YE',
      city: region.city || '',
      timezone: region.timezone || ''
    });
    try {
      const res = await fetch(`/api/services/global-hub?${params.toString()}`);
      const data = await res.json();
      renderHubData(data);
    } catch (_) {
      const marketsBody = document.getElementById('sghMarketsBody');
      if (marketsBody) {
        marketsBody.textContent = 'تعذر تحديث البيانات الحية حالياً.';
      }
    }
  }

  function initGlobalServicesUi() {
    injectStylesOnce();
    const initialRegion = getSavedRegion();
    const host = ensureHostContainer();
    buildHubSkeleton(host, initialRegion);

    const selectEl = document.getElementById('sghRegionSelect');
    const cityEl = document.getElementById('sghCityInput');
    const refreshBtn = document.getElementById('sghRefreshBtn');

    const triggerUpdate = () => {
      const code = (selectEl && selectEl.value) || initialRegion.code || 'YE';
      const preset = DEFAULT_REGIONS.find((r) => r.code === code) || DEFAULT_REGIONS[0];
      const city = (cityEl && cityEl.value.trim()) || preset.city;
      const nextRegion = {
        code,
        city,
        timezone: preset.timezone || 'UTC'
      };
      safeSet(STORAGE_REGION_KEY, JSON.stringify(nextRegion));
      const badge = document.getElementById('sghRegionBadge');
      if (badge) badge.textContent = `${nextRegion.code} · ${nextRegion.city}`;
      fetchAndRenderHub(nextRegion);
    };

    selectEl?.addEventListener('change', () => {
      const preset = DEFAULT_REGIONS.find((r) => r.code === selectEl.value);
      if (preset && cityEl) cityEl.value = preset.city;
      triggerUpdate();
    });

    refreshBtn?.addEventListener('click', triggerUpdate);

    fetchAndRenderHub(initialRegion);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initGlobalServicesUi);
  } else {
    initGlobalServicesUi();
  }
})();