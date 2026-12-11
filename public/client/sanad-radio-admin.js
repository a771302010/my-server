(() => {  'use strict';

  const STORAG
E_KEY = 'sanad_radio_admin_state_v1';

  function esc(val) {
    return Str
ing(val ?? '').replace(/[&<>"']/g, (c) => ({
'>': '&gt;',
            '&': '&amp;',
      '<': '&lt;',
     
 '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  function sanitizeStreamUrl(rawUrl) {
 || /^https?:\/\//i.test(u)) return u;
       const u = String(rawUrl || '').trim();
    if (!u) return '';
    if (u.startsWith('/'
) return '';
  }

  function sanitizeUrlsList(urls, fallbackUrl = '/radio/track-01.mp3') {
    const rawList = Array.isArray(urls) ? urls : [fallbackUrl];
erCategory(name, partnerName) {
    const joined = `${name || ''}    const clean = rawList.map(sanitizeStreamUrl).filter(Boolean);
    return clean.length ? Array.from(new Set(clean)) : [fallbackUrl];
  }

  function in
f ${partnerName || ''}`;
    if (/قرآن|quran|مكة|القاهرة/i.test(joined)) return 'quran';
    if (/أغاني|اغاني|songs|music/i.test(joined)) return 'music';
    return 'sanad';
  }

  function getDefaultData() {
    const base = window.SANAD_RADIO_DATA || {};
tep: 1, titl    return {
      protocol: base.protocol || { name: 'SRCP', version: '1.1', segmentSpanSec: 180 },
      sanadProgramQueue: Array.isArray(base.sanadProgramQueue) && base.sanadProgramQueue.length
        ? base.sanadProgramQueue
        : [
            { 
se: 'راديو سند -- البث المتواصل (المقطع 01)', url: '/radio/track-01.mp3' },
            { step: 2, title: 'راديو سند -- البث المتواصل (المقطع 02)', url: '/radio/track-02.mp3' },
            { step: 3, title: 'راديو سند -- البث المتواصل (المقطع 03)', url: '/radio/track-03.mp3' },
 : []
    };
  }

  function loadState() {
    const fallback = getDefaultData();
    try {
      co            { step: 4, title: 'راديو سند -- البث المتواصل (المقطع 04)', url: '/radio/track-04.mp3' }
          ],
      channels: Array.isArray(base.channels) ? base.channels : [],
      contractedFrequencies: Array.isArray(base.contractedFrequencies) ? base.contractedFrequencie
snst raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      return {
        protocol: parsed.protocol || fallback.protocol,
        sanadProgramQueue: Array.isArray(parsed.sanadProgramQueue) && parsed.sanadProgramQueue.length
          ? parsed.sanadProgramQueue
          : fallback.sanadProgramQueue,
        channels: Array.isArray(parsed.channels) ? parsed.channels : fallback.channels,
= state.channels.map((ch) => Object.assign({}, ch));
    }
    try {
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
    if (Array.isArray(state.channels)) {
      window.SANAD_RADIO_CHANNELS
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
requencies: state.cont        name: ch.name,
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
      contracted
FractedFrequencies || []
    };

    return `(() => {\n  'use strict';\n\n  window.SANAD_RADIO_DATA = ${JSON.stringify(payload, null, 2)};\n})();\n`;
  }

  function stopAdminPreview(statusEl, audioEl, silent = false) {
    if (audioEl) {
      try {
        audioEl.onerror = null;
        audioEl.onended = null;
        audioEl.pause();
        audioEl.removeAttribute('src');
        audioEl.load();
      } catch (_) {}
    }
    if (!silent && statusEl) statusEl.textContent = 'تم إيقاف البث الإداري.';
  }

  function playAdminPreview(urls, label, statusEl, audioEl) {
};

      try {
        audioEl.onerror = null;
        audioEl    const list = sanitizeUrlsList(urls, '/radio/track-01.mp3');
    if (!audioEl) return;

    stopAdminPreview(statusEl, audioEl, true);
    let attemptIdx = 0;

    const tryPlayAt = () => {
      if (attemptIdx >= list.length) {
        if (statusEl) statusEl.textContent = `تعذر تشغيل جميع مسارات البث لقناة "${label}".`;
        return;
      }
      const currentUrl = String(list[attemptIdx] || '').trim();
      attemptIdx += 1;

      let settled = false;
      const failOnce = () => {
        if (settled) return;
        settled = true;
        tryPlayAt();
     
 .pause();
        audioEl.src = currentUrl;
        audioEl.load();

        if (statusEl) statusEl.textContent = `جاري الاتصال بالبث الإداري: ${label}`;

        audioEl.onerror = failOnce;

        const playPromise = audioEl.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              if (settled) return;
              settled = true;
              if (statusEl) statusEl.textContent = `البث الإداري شغّال الآن: ${label}`;
            })
            .catch(failOnce);
        }
      } catch (_) {
        failOnce();
      }
    };

    tryPlayAt();
  }

lementById('sanadAdminCopyExportBtn');  function initAdminRadioController() {
    const listContainer = document.getElementById('sanadAdminChannelsContainer');
    const nameInp = document.getElementById('sanadAdminChNameInp');
    const countryInp = document.getElementById('sanadAdminCountryInp');
    const freqInp = document.getElementById('sanadAdminFreqInp');
    const partnerInp = document.getElementById('sanadAdminPartnerInp');
    const urlInp = document.getElementById('sanadAdminUrlInp');
    const addBtn = document.getElementById('sanadAdminAddChBtn');
    const exportBox = document.getElementById('sanadAdminExportCode');
    const copyExportBtn = document.get
E    const statusEl = document.getElementById('sanadAdminRadioStatus');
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
span class      }));
    }

    function renderList() {
      syncExportCode();
      if (!state.channels.length) {
        listContainer.innerHTML = '<div class="admin-empty">لا توجد قنوات مضافة حالياً. أضف قناة جديدة من النموذج أعلاه.</div>';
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
              ${isFirst ? '
<="badge-primary">الموجة الأولى</span>' : ''}
              ${isDisabled ? '<span class="badge-off">موقوفة</span>' : '<span class="badge-on">مفعّلة</span>'}
              <div>الدولة: <strong>${esc(ch.country || 'غير محدد')}</strong> | التردد: <strong>${esc(ch.frequency || 'بث مباشر')}</strong></div>
              <div>الجهة المتعاقد معها: <strong>${esc(ch.partnerName || 'منظومة سند')}</strong></div>
              <div class="url-line">${esc(primaryUrl)}</div>
            </div>
            <div class="admin-ch-actions">
              <button type="button" class="btn-play-ch" data-act="play" data-idx="${idx}">تشغيل</button>
              <button type="button" class="btn-first-ch" data-act="first" data-idx="${idx}">اجعلها الأولى</button>
AdminPreview(urls, target.name, statusEl, audioEl);
          } else if (act === 'first') {
            const [moved] = state.channels.s              <button type="button" class="btn-toggle-ch" data-act="toggle" data-idx="${idx}">${isDisabled ? 'تفعيل' : 'إيقاف'}</button>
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
            pla
yplice(idx, 1);
            moved.mode = 'sanad-loop-sequence';
            state.channels.unshift(moved);
            state.channels.forEach((c, i) => {
              if (i > 0 && c.mode === 'sanad-loop-sequence') c.mode = 'live-stream';
            });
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
            stopAdminPreview(statusEl, audioEl, true);
tegory(chName, partner);
        const saf            state.channels.splice(idx, 1);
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
        const rawStreamUrl = urlInp ? String(urlInp.value || '').trim() : '';

        if (!chName) {
          if (statusEl) statusEl.textContent = 'يرجى إدخال اسم القناة أو الإذاعة أولاً.';
          return;
        }

        const category = inferC
aeUrl = sanitizeStreamUrl(rawStreamUrl) || (
          category === 'quran'
            ? '/api/radio/stream?ch=quran-makkah'
            : '/radio/track-01.mp3'
        );

        const newId = `ch-${Date.now()}`;
        const urls = category === 'quran'
          ? sanitizeUrlsList([safeUrl], '/api/radio/stream?ch=quran-makkah')
          : safeUrl === '/radio/track-01.mp3'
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
stopBtn) {
      stopBtn.addEventListener('cli        if (countryInp) countryInp.value = '';
        if (freqInp) freqInp.value = '';
        if (partnerInp) partnerInp.value = '';
        if (urlInp) urlInp.value = '';

        if (statusEl) statusEl.textContent = `تمت إضافة قناة "${chName}" (${country} - ${freq}) بنجاح.`;
      });
    }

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
          if (statusEl) statusEl.textContent = '✓ تم نسخ كود التصدير لملف public/client/sanad-radio-channels.js.';
        } catch (_) {
          if (statusEl) statusEl.textContent = 'تعذر النسخ التلقائي؛ يمكنك نسخ النص من مربع التصدير مباشرة.';
        }
      });
    }

    if 
(ck', () => stopAdminPreview(statusEl, audioEl, false));
    }

    renderList();
  }

  document.addEventListener('DOMContentLoaded', initAdminRadioController);
})();