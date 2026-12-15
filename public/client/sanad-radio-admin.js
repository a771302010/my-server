(() => {
  'use strict';

  const STORAGE_KEY = 'sanad_radio_admin_state_v1';

  function esc(val) {
    return String(val ?? '').replace(/[&<>"']/g, (c) => ({
      '>': '&gt;',
      '&': '&amp;',
      '<': '&lt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  function sanitizeStreamUrl(rawUrl) {
    const u = String(rawUrl || '').trim();
    if (!u) return '';
    if (/^javascript:/i.test(u) || /^data:/i.test(u) || /^blob:/i.test(u)) return '';
    if (u.startsWith('/') || /^https?:\/\//i.test(u)) {
      return u;
    }
    return '';
  }

  function sanitizeUrlsList(urls, fallbackUrl = '/radio/track-01.mp3') {
    const safeFallback = sanitizeStreamUrl(fallbackUrl) || '/radio/track-01.mp3';
    const rawList = Array.isArray(urls) ? urls : [safeFallback];
    const clean = rawList.map(sanitizeStreamUrl).filter(Boolean);
    return clean.length ? Array.from(new Set(clean)) : [safeFallback];
  }

  function inferCategory(name, partnerName) {
    const joined = `${name || ''} ${partnerName || ''}`;
    if (/قرآن|quran|مكة|القاهرة/i.test(joined)) return 'quran';
    if (/أغاني|اغاني|songs|music/i.test(joined)) return 'music';
    return 'sanad';
  }

  function getDefaultData() {
    const base = window.SANAD_RADIO_DATA || {};
    return {
      protocol: base.protocol || { name: 'SRCP', version: '1.1', segmentSpanSec: 180 },
      sanadProgramQueue: Array.isArray(base.sanadProgramQueue) && base.sanadProgramQueue.length
        ? base.sanadProgramQueue.slice()
        : [
            { step: 1, title: 'راديو سند -- البث المتواصل (المقطع 01)', url: '/radio/track-01.mp3' },
            { step: 2, title: 'راديو سند -- البث المتواصل (المقطع 02)', url: '/radio/track-02.mp3' },
            { step: 3, title: 'راديو سند -- البث المتواصل (المقطع 03)', url: '/radio/track-03.mp3' },
            { step: 4, title: 'راديو سند -- البث المتواصل (المقطع 04)', url: '/radio/track-04.mp3' }
          ],
      channels: Array.isArray(base.channels) ? base.channels.slice() : [],
      contractedFrequencies: Array.isArray(base.contractedFrequencies)
        ? base.contractedFrequencies.slice()
        : []
    };
  }

  function loadState() {
    const fallback = getDefaultData();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        protocol: parsed.protocol || fallback.protocol,
        sanadProgramQueue: Array.isArray(parsed.sanadProgramQueue) && parsed.sanadProgramQueue.length
          ? parsed.sanadProgramQueue
          : fallback.sanadProgramQueue,
        channels: Array.isArray(parsed.channels) ? parsed.channels : fallback.channels,
        contractedFrequencies: Array.isArray(parsed.contractedFrequencies)
          ? parsed.contractedFrequencies
          : fallback.contractedFrequencies
      };
    } catch (_) {
      return fallback;
    }
  }

  function syncQueueFromPrimaryChannel(state) {
    if (!state || !Array.isArray(state.channels) || !state.channels.length) return;
    const primary = state.channels.find((c) => c && c.enabled !== false) || state.channels[0];
    if (!primary) return;
    const urls = sanitizeUrlsList(primary.urls, '/radio/track-01.mp3');
    state.sanadProgramQueue = urls.map((url, idx) => ({
      step: idx + 1,
      title: `${primary.name || 'راديو سند'} -- المسار ${idx + 1}`,
      url
    }));
  }

  async function syncServerRadioState(live, activeIndex = 0) {
    try {
      if (typeof fetch !== 'function') return;
      await fetch('/api/radio/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          live: Boolean(live),
          activeIndex: Math.max(0, Number(activeIndex) || 0)
        })
      });
    } catch (_) {}
  }

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}

    window.SANAD_RADIO_DATA = state;
    if (Array.isArray(state.channels)) {
      window.SANAD_RADIO_CHANNELS = state.channels.map((ch) =>
        Object.assign({}, ch, {
          urls: Array.isArray(ch.urls) ? ch.urls.slice() : []
        })
      );
    }

    try {
      window.dispatchEvent(new CustomEvent('sanad:radio-updated', { detail: state }));
      window.SanadRadioClient?.renderUI?.();
    } catch (_) {}
  }

  function buildChannelsFileContent(state) {
    const cleanChannels = (state.channels || []).map((ch, index) => {
      const country = ch.country || 'دولي';
      const frequency = ch.frequency || 'بث مباشر معتمد';
      const partnerName = ch.partnerName || ch.name;
      return {
        id: ch.id || `ch-${index + 1}`,
        category: ch.category || inferCategory(ch.name, partnerName),
        name: ch.name,
        sub: ch.sub || `${country} • ${frequency}`,
        country,
        frequency,
        partnerName,
        enabled: ch.enabled !== false,
        mode: ch.mode || (index === 0 ? 'sanad-loop-sequence' : 'live-stream'),
        urls: sanitizeUrlsList(ch.urls, '/radio/track-01.mp3')
      };
    });

    const payload = {
      protocol: state.protocol || { name: 'SRCP', version: '1.1', segmentSpanSec: 180 },
      sanadProgramQueue: state.sanadProgramQueue || [],
      channels: cleanChannels,
      contractedFrequencies: state.contractedFrequencies || []
    };

    return `(() => {\n  'use strict';\n\n  window.SANAD_RADIO_DATA = ${JSON.stringify(payload, null, 2)};\n})();\n`;
  }

  function stopAdminPreview(statusEl, audioEl, silent = false, syncServer = false) {
    if (audioEl) {
      try {
        audioEl.onerror = null;
        audioEl.onended = null;
        audioEl.pause();
        audioEl.removeAttribute('src');
        audioEl.load();
      } catch (_) {}
    }
    if (syncServer) {
      syncServerRadioState(false, 0);
    }
    if (!silent && statusEl) statusEl.textContent = 'تم إيقاف البث الإداري.';
  }

  function playAdminPreview(urls, label, statusEl, audioEl, idx = 0) {
    const list = sanitizeUrlsList(urls, '/radio/track-01.mp3');
    if (!audioEl) return;

    stopAdminPreview(statusEl, audioEl, true, false);
    let attemptIdx = 0;

    const tryPlayAt = () => {
      if (attemptIdx >= list.length) {
        if (statusEl) {
          statusEl.textContent = `تعذر تشغيل جميع مسارات البث لقناة "${label}".`;
        }
        return;
      }

      const currentUrl = String(list[attemptIdx] || '').trim();
      attemptIdx += 1;

      let settled = false;
      const failOnce = () => {
        if (settled) return;
        settled = true;
        tryPlayAt();
      };

      try {
        audioEl.onerror = null;
        audioEl.onended = null;
        audioEl.pause();
        audioEl.src = currentUrl;
        audioEl.load();

        if (statusEl) {
          statusEl.textContent = `جاري الاتصال بالبث الإداري: ${label}`;
        }

        audioEl.onerror = failOnce;

        const playPromise = audioEl.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              if (settled) return;
              settled = true;
              syncServerRadioState(true, idx);
              if (statusEl) {
                statusEl.textContent = `البث الإداري شغّال الآن: ${label}`;
              }
            })
            .catch(failOnce);
        }
      } catch (_) {
        failOnce();
      }
    };

    tryPlayAt();
  }

  function initAdminRadioController() {
    const listContainer = document.getElementById('sanadAdminChannelsContainer');
    const nameInp = document.getElementById('sanadAdminChNameInp');
    const countryInp = document.getElementById('sanadAdminCountryInp');
    const freqInp = document.getElementById('sanadAdminFreqInp');
    const partnerInp = document.getElementById('sanadAdminPartnerInp');
    const urlInp = document.getElementById('sanadAdminUrlInp');
    const addBtn = document.getElementById('sanadAdminAddChBtn');
    const exportBox = document.getElementById('sanadAdminExportCode');
    const copyExportBtn = document.getElementById('sanadAdminCopyExportBtn');
    const statusEl = document.getElementById('sanadAdminRadioStatus');
    const audioEl = document.getElementById('sanadAdminAudioPlayer');
    const stopBtn = document.getElementById('sanadAdminStopBtn');

    if (!listContainer) return;

    const state = loadState();
    saveState(state);

    function syncExportCode() {
      if (exportBox) {
        exportBox.value = buildChannelsFileContent(state);
      }
    }

    function rebuildFrequenciesFromChannels() {
      state.contractedFrequencies = state.channels.map((ch) => ({
        partnerName: ch.partnerName || ch.name,
        channelLabel: ch.name,
        country: ch.country || 'دولي',
        frequency: ch.frequency || 'بث مباشر معتمد'
      }));
    }

    function addChannelFromForm() {
      const chName = nameInp ? String(nameInp.value || '').trim() : '';
      const country = countryInp ? String(countryInp.value || '').trim() || 'دولي' : 'دولي';
      const freq = freqInp ? String(freqInp.value || '').trim() || 'بث مباشر معتمد' : 'بث مباشر معتمد';
      const partner = partnerInp ? String(partnerInp.value || '').trim() || chName : chName;
      const rawStreamUrl = urlInp ? String(urlInp.value || '').trim() : '';

      if (!chName) {
        if (statusEl) statusEl.textContent = 'يرجى إدخال اسم القناة أو الإذاعة أولاً.';
        return;
      }

      const category = inferCategory(chName, partner);
      const safeUrl = sanitizeStreamUrl(rawStreamUrl) || '/radio/track-01.mp3';

      const newId = `ch-${Date.now()}`;
      const urls = safeUrl === '/radio/track-01.mp3'
        ? sanitizeUrlsList(['/radio/track-01.mp3', '/radio/track-02.mp3'])
        : sanitizeUrlsList([safeUrl, '/radio/track-01.mp3']);

      state.channels.push({
        id: newId,
        category,
        name: chName,
        sub: `${country} • ${freq}`,
        country,
        frequency: freq,
        partnerName: partner || chName,
        enabled: true,
        mode: 'live-stream',
        urls
      });

      rebuildFrequenciesFromChannels();
      saveState(state);
      renderList();

      if (nameInp) nameInp.value = '';
      if (countryInp) countryInp.value = '';
      if (freqInp) freqInp.value = '';
      if (partnerInp) partnerInp.value = '';
      if (urlInp) urlInp.value = '';

      if (statusEl) {
        statusEl.textContent = `تمت إضافة قناة "${chName}" (${country} - ${freq}) بنجاح.`;
      }
    }

    function renderList() {
      syncExportCode();
      if (!state.channels.length) {
        listContainer.innerHTML =
          '<div class="admin-empty">لا توجد قنوات مضافة حالياً. أضف قناة جديدة من النموذج أعلاه.</div>';
        return;
      }

      listContainer.innerHTML = state.channels.map((ch, idx) => {
        const isFirst = idx === 0;
        const isDisabled = ch.enabled === false;
        const primaryUrl = (Array.isArray(ch.urls) && ch.urls[0]) || '/radio/track-01.mp3';
        return `
          <div class="admin-ch-card ${isDisabled ? 'is-disabled' : ''}">
            <div class="admin-ch-meta">
              <strong>${esc(ch.name)}</strong>
              ${isFirst ? '<span class="badge-primary">الموجة الأولى</span>' : ''}
              ${isDisabled ? '<span class="badge-off">موقوفة</span>' : '<span class="badge-on">مفعّلة</span>'}
              <div>الدولة: <strong>${esc(ch.country || 'غير محدد')}</strong> | التردد: <strong>${esc(ch.frequency || 'بث مباشر')}</strong></div>
              <div>الجهة المتعاقد معها: <strong>${esc(ch.partnerName || 'منظومة سند')}</strong></div>
              <div class="url-line">${esc(primaryUrl)}</div>
            </div>
            <div class="admin-ch-actions">
              <button type="button" class="btn-play-ch" data-act="play" data-idx="${idx}">تشغيل</button>
              <button type="button" class="btn-first-ch" data-act="first" data-idx="${idx}">اجعلها الأولى</button>
              <button type="button" class="btn-toggle-ch" data-act="toggle" data-idx="${idx}">${isDisabled ? 'تفعيل' : 'إيقاف'}</button>
              <button type="button" class="btn-del-ch" data-act="delete" data-idx="${idx}">حذف</button>
            </div>
          </div>
        `;
      }).join('');

      listContainer.querySelectorAll('button[data-act]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const act = btn.getAttribute('data-act');
          const idx = Number(btn.getAttribute('data-idx'));
          const target = state.channels[idx];
          if (!target) return;

          if (act === 'play') {
            const urls = sanitizeUrlsList(target.urls, '/radio/track-01.mp3');
            playAdminPreview(urls, target.name, statusEl, audioEl, idx);
          } else if (act === 'first') {
            const [moved] = state.channels.splice(idx, 1);
            if (!moved) return;
            moved.mode = 'sanad-loop-sequence';
            moved.enabled = true;
            state.channels.unshift(moved);
            state.channels.forEach((c, i) => {
              if (i > 0 && c.mode === 'sanad-loop-sequence') c.mode = 'live-stream';
            });
            syncQueueFromPrimaryChannel(state);
            rebuildFrequenciesFromChannels();
            saveState(state);
            syncServerRadioState(true, 0);
            renderList();
            if (statusEl) {
              statusEl.textContent = `تم تعيين "${moved.name}" كموجة أولى.`;
            }
          } else if (act === 'toggle') {
            target.enabled = target.enabled === false ? true : false;
            saveState(state);
            renderList();
            if (statusEl) {
              statusEl.textContent = target.enabled === false
                ? `تم إيقاف قناة "${target.name}".`
                : `تم تفعيل قناة "${target.name}".`;
            }
          } else if (act === 'delete') {
            stopAdminPreview(statusEl, audioEl, true, false);
            state.channels.splice(idx, 1);
            syncQueueFromPrimaryChannel(state);
            rebuildFrequenciesFromChannels();
            saveState(state);
            renderList();
            if (statusEl) {
              statusEl.textContent = `تم حذف القناة "${target.name}".`;
            }
          }
        });
      });
    }

    if (addBtn) {
      addBtn.addEventListener('click', addChannelFromForm);
    }

    [nameInp, countryInp, freqInp, partnerInp, urlInp].forEach((inp) => {
      if (!inp) return;
      inp.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          addChannelFromForm();
        }
      });
    });

    if (copyExportBtn && exportBox) {
      copyExportBtn.addEventListener('click', async () => {
        const text = exportBox.value || '';
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(text);
          } else {
            exportBox.select();
            document.execCommand('copy');
          }
          if (statusEl) {
            statusEl.textContent = '✓ تم نسخ كود التصدير لملف public/client/sanad-radio-channels.js.';
          }
        } catch (_) {
          if (statusEl) {
            statusEl.textContent = 'تعذر النسخ التلقائي؛ يمكنك نسخ النص من مربع التصدير مباشرة.';
          }
        }
      });
    }

    if (stopBtn) {
      stopBtn.addEventListener('click', () => stopAdminPreview(statusEl, audioEl, false, true));
    }

    window.addEventListener('pagehide', () => stopAdminPreview(statusEl, audioEl, true, false));
    renderList();
  }

  document.addEventListener('DOMContentLoaded', initAdminRadioController);
})();
