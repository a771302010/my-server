(() => {
  'use strict';

  const STORAGE_KEY = 'sanad_radio_admin_state_v1';

  function getDefaultData() {
    const base = window.SANAD_RADIO_DATA || {};
    return {
      protocol: base.protocol || { name: 'SRCP', version: '1.0', segmentSpanSec: 180 },
      sanadProgramQueue: Array.isArray(base.sanadProgramQueue) ? base.sanadProgramQueue : [
        { step: 1, title: 'راديو سند -- البث المتواصل', url: '/radio/track-01.mp3' },
        { step: 2, title: 'راديو سند -- البث المتواصل', url: '/radio/track-02.mp3' },
        { step: 3, title: 'راديو سند -- البث المتواصل', url: '/radio/track-03.mp3' },
        { step: 4, title: 'راديو سند -- البث المتواصل', url: '/radio/track-04.mp3' }
      ],
      channels: Array.isArray(base.channels) ? base.channels : [],
      contractedFrequencies: Array.isArray(base.contractedFrequencies) ? base.contractedFrequencies : []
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

  function saveState(state) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {}
    window.SANAD_RADIO_DATA = state;
  }

  function buildChannelsFileContent(state) {
    return `(() => {\n  'use strict';\n\n  window.SANAD_RADIO_DATA = ${JSON.stringify(state, null, 2)};\n})();\n`;
  }

  function playAdminPreview(url, label, statusEl, audioEl) {
    const targetUrl = String(url || '').trim() || '/radio/track-01.mp3';
    if (!audioEl) return;
    try {
      audioEl.pause();
      audioEl.src = targetUrl;
      audioEl.load();
      const p = audioEl.play();
      if (statusEl) statusEl.textContent = `جاري تشغيل البث الإداري: ${label}`;
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (statusEl) statusEl.textContent = `البث الإداري شغّال الآن: ${label}`;
        }).catch(() => {
          if (statusEl) statusEl.textContent = `تم تجهيز القناة: ${label} -- اضغط تشغيل على المشغّل.`;
        });
      }
    } catch (_) {
      if (statusEl) statusEl.textContent = `تعذر تشغيل المسار: ${targetUrl}`;
    }
  }

  function stopAdminPreview(statusEl, audioEl) {
    if (audioEl) {
      try {
        audioEl.pause();
        audioEl.removeAttribute('src');
        audioEl.load();
      } catch (_) {}
    }
    if (statusEl) statusEl.textContent = 'تم إيقاف البث الإداري.';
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
    const statusEl = document.getElementById('sanadAdminRadioStatus');
    const audioEl = document.getElementById('sanadAdminAudioPlayer');
    const stopBtn = document.getElementById('sanadAdminStopBtn');

    if (!listContainer) return;

    let state = loadState();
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

    function renderList() {
      syncExportCode();
      if (!state.channels.length) {
        listContainer.innerHTML = '<div class="admin-empty">لا توجد قنوات مفعلة حالياً. أضف قناة جديدة من النموذج أعلاه.</div>';
        return;
      }

      listContainer.innerHTML = state.channels.map((ch, idx) => {
        const isFirst = idx === 0;
        const isDisabled = ch.enabled === false;
        const primaryUrl = (Array.isArray(ch.urls) && ch.urls[0]) || '/radio/track-01.mp3';
        return `
          <div class="admin-ch-card ${isDisabled ? 'is-disabled' : ''}">
            <div class="admin-ch-meta">
              <strong>${ch.name}</strong> ${isFirst ? '<span class="badge-primary">الموجة الأولى</span>' : ''} ${isDisabled ? '<span class="badge-off">موقوفة</span>' : ''}
              <div>الدولة: <strong>${ch.country || 'غير محدد'}</strong> | التردد: <strong>${ch.frequency || 'بث مباشر'}</strong></div>
              <div>الجهة المتعاقد معها: <strong>${ch.partnerName || 'منظومة سند'}</strong></div>
              <div class="url-line">${primaryUrl}</div>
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
            const firstUrl = (Array.isArray(target.urls) && target.urls[0]) || '/radio/track-01.mp3';
            playAdminPreview(firstUrl, target.name, statusEl, audioEl);
          } else if (act === 'first') {
            const [moved] = state.channels.splice(idx, 1);
            state.channels.unshift(moved);
            rebuildFrequenciesFromChannels();
            saveState(state);
            renderList();
            if (statusEl) statusEl.textContent = `تم تعيين "${moved.name}" كموجة أولى.`;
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
            state.channels.splice(idx, 1);
            rebuildFrequenciesFromChannels();
            saveState(state);
            renderList();
            if (statusEl) statusEl.textContent = `تم حذف القناة "${target.name}".`;
          }
        });
      });
    }

    if (addBtn) {
      addBtn.addEventListener('click', () => {
        const chName = nameInp ? String(nameInp.value || '').trim() : '';
        const country = countryInp ? String(countryInp.value || '').trim() : 'دولي';
        const freq = freqInp ? String(freqInp.value || '').trim() : 'بث مباشر معتمد';
        const partner = partnerInp ? String(partnerInp.value || '').trim() : chName;
        const streamUrl = urlInp ? String(urlInp.value || '').trim() : '/radio/track-01.mp3';

        if (!chName) {
          if (statusEl) statusEl.textContent = 'يرجى إدخال اسم القناة أو الإذاعة أولاً.';
          return;
        }

        const newId = `ch-${Date.now()}`;
        const urls = [streamUrl || '/radio/track-01.mp3', '/radio/track-01.mp3'];

        state.channels.push({
          id: newId,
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

        if (statusEl) statusEl.textContent = `تمت إضافة قناة "${chName}" (${country} - ${freq}) بنجاح.`;
      });
    }

    if (stopBtn) {
      stopBtn.addEventListener('click', () => stopAdminPreview(statusEl, audioEl));
    }

    renderList();
  }

  document.addEventListener('DOMContentLoaded', initAdminRadioController);
})();