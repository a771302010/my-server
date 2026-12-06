(() => {
  'use strict';

  function getData() {
    return window.SANAD_RADIO_DATA || { mediaFiles: [], channels: [] };
  }

  function setStatus(msg) {
    const el = document.getElementById('sanadRadioStatusEl');
    if (el) el.textContent = msg;
  }

  function stopAll() {
    const audio = document.getElementById('sanadRadioAudioEl');
    const video = document.getElementById('sanadRadioVideoEl');
    if (audio) {
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (_) {}
    }
    if (video) {
      try { video.pause(); video.removeAttribute('src'); video.load(); video.style.display = 'none'; } catch (_) {}
    }
  }

  function isVideo(url) {
    return /\.(mp4|webm|ogg)(\?|#|$)/i.test(String(url || '').trim());
  }

  function playSource(url, title, list = [], idx = 0) {
    const clean = String(url || '').trim();
    if (!clean) return;
    stopAll();

    const videoMode = isVideo(clean);
    const audio = document.getElementById('sanadRadioAudioEl');
    const video = document.getElementById('sanadRadioVideoEl');
    if (video) video.style.display = videoMode ? 'block' : 'none';
    if (audio) audio.style.display = videoMode ? 'none' : 'block';

    const player = videoMode ? video : audio;
    if (!player) return;

    try {
      player.src = clean;
      player.load();
      const p = player.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          setStatus(`يعمل الآن: ${title} (${clean})`);
        }).catch(() => {
          if (Array.isArray(list) && idx + 1 < list.length) {
            playSource(list[idx + 1], title, list, idx + 1);
            return;
          }
          setStatus(`تعذر التشغيل التلقائي -- اضغط تشغيل أو تحقق من المسار: ${clean}`);
        });
      } else {
        setStatus(`تم تحميل: ${title}`);
      }
    } catch (_) {
      setStatus(`تعذر تشغيل المسار: ${clean}`);
    }
  }

  function renderUI() {
    const data = getData();
    const chEl = document.getElementById('sanadChannelsList');
    const mediaEl = document.getElementById('sanadMediaList');
    const freqEl = document.getElementById('sanadFrequenciesTable');

    if (chEl) {
      chEl.innerHTML = (data.channels || []).map((c, i) => `
        <button type="button" class="item-btn" data-ch="${i}">
          <span><strong>${c.code ? `[${c.code}] ` : ''}${c.name}</strong><br /><small>${c.sub || ''} • ${c.frequency || ''}</small></span>
          <span>تشغيل</span>
        </button>
      `).join('');
      chEl.querySelectorAll('[data-ch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ch = (data.channels || [])[Number(btn.getAttribute('data-ch'))];
          if (!ch) return;
          const urls = Array.isArray(ch.urls) && ch.urls.length ? ch.urls : [ch.url].filter(Boolean);
          playSource(urls[0], ch.name, urls, 0);
        });
      });
    }

    if (mediaEl) {
      mediaEl.innerHTML = (data.mediaFiles || []).map((m, i) => `
        <button type="button" class="item-btn" data-media="${i}">
          <span><strong>${m.title}</strong><br /><small>${m.url}</small></span>
          <span>تشغيل</span>
        </button>
      `).join('');
      mediaEl.querySelectorAll('[data-media]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = (data.mediaFiles || [])[Number(btn.getAttribute('data-media'))];
          if (!item || !item.url) return;
          playSource(item.url, item.title, [item.url], 0);
        });
      });
    }

    if (freqEl) {
      freqEl.innerHTML = (data.channels || []).map((c) => `
        <div class="freq-card">
          <div><strong>${c.name}</strong> (${c.code || 'SND'})</div>
          <div>النطاق: <strong>${c.country || 'INTL'}</strong> | التردد: <strong>${c.frequency || '-'}</strong> | الجهة: <strong>${c.partner || '-'}</strong></div>
        </div>
      `).join('');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderUI();

    const stopBtn = document.getElementById('sanadRadioStopBtn');
    if (stopBtn) {
      stopBtn.addEventListener('click', () => {
        stopAll();
        setStatus('تم الإيقاف.');
      });
    }

    const customBtn = document.getElementById('sanadCustomPlayBtn');
    const customInp = document.getElementById('sanadCustomUrlInp');
    const runCustom = () => {
      const val = customInp ? String(customInp.value || '').trim() : '';
      if (!val) {
        setStatus('أدخل مسار MP3 أو MP4 أو رابط بث أولاً.');
        return;
      }
      playSource(val, 'بث / ملف مخصص', [val], 0);
    };

    if (customBtn) customBtn.addEventListener('click', runCustom);
    if (customInp) {
      customInp.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          runCustom();
        }
      });
    }
  });
})();