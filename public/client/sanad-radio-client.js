(() => {
  'use strict';

  const FALLBACK_DATA = {
    mediaFiles: [
      { id: 'media-01', title: 'مقطع صوتي رئيسي (MP3)', type: 'audio', url: '/radio/track-01.mp3' }
    ],
    channels: [
      {
        id: 'sanad-live-main',
        code: 'SND-01',
        name: 'راديو سند الرئيسي',
        sub: 'البث الرئيسي المستمر',
        country: 'INTL / YE',
        frequency: 'بث رقمي / قمر صناعي معتمد',
        partner: 'منظومة سند',
        urls: ['/radio/track-01.mp3', '/api/radio/stream?ch=sanad-live-main']
      }
    ]
  };

  function getStore() {
    return window.SANAD_RADIO_DATA || FALLBACK_DATA;
  }

  function setStatus(text) {
    const el = document.getElementById('sanadRadioStatusEl');
    if (el) el.textContent = text;
  }

  function stopAllMedia() {
    const audio = document.getElementById('sanadRadioAudioEl');
    const video = document.getElementById('sanadRadioVideoEl');
    if (audio) {
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (_) {}
    }
    if (video) {
      try { video.pause(); video.removeAttribute('src'); video.load(); video.style.display = 'none'; } catch (_) {}
    }
  }

  function isVideoUrl(url) {
    return /\.(mp4|webm|ogg)(\?|#|$)/i.test(String(url || '').trim());
  }

  function playMediaUrl(url, label, idx = 0, fallbackList = []) {
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl) return;

    stopAllMedia();
    const useVideo = isVideoUrl(cleanUrl);
    const audio = document.getElementById('sanadRadioAudioEl');
    const video = document.getElementById('sanadRadioVideoEl');
    const player = useVideo ? video : audio;

    if (video) video.style.display = useVideo ? 'block' : 'none';
    if (audio) audio.style.display = useVideo ? 'none' : 'block';
    if (!player) return;

    try {
      player.src = cleanUrl;
      player.load();
      const promise = player.play();
      if (promise && typeof promise.then === 'function') {
        promise
          .then(() => {
            setStatus(`يعمل الآن: ${label} (${cleanUrl})`);
          })
          .catch(() => {
            if (Array.isArray(fallbackList) && idx + 1 < fallbackList.length) {
              playMediaUrl(fallbackList[idx + 1], label, idx + 1, fallbackList);
              return;
            }
            setStatus(`تعذر التشغيل التلقائي -- اضغط تشغيل على المشغّل أو تحقق من المسار: ${cleanUrl}`);
          });
      } else {
        setStatus(`تم تحميل المسار: ${label} (${cleanUrl})`);
      }
    } catch (_) {
      setStatus(`تعذر تشغيل المسار: ${cleanUrl}`);
    }
  }

  function renderChannelsAndMedia() {
    const store = getStore();
    const chBox = document.getElementById('sanadChannelsList');
    const freqBox = document.getElementById('sanadFrequenciesTable');
    const mediaBox = document.getElementById('sanadMediaList');

    if (chBox) {
      chBox.innerHTML = (store.channels || []).map((ch, i) => `
        <button type="button" class="ch-btn" data-ch-index="${i}">
          <span>
            <strong>${ch.code ? `[${ch.code}] ` : ''}${ch.name}</strong><br />
            <small>${ch.sub || ''} • ${ch.country || ''} • ${ch.frequency || ''}</small>
          </span>
          <span>تشغيل</span>
        </button>
      `).join('');

      chBox.querySelectorAll('[data-ch-index]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ch = (store.channels || [])[Number(btn.getAttribute('data-ch-index'))];
          if (!ch) return;
          const list = Array.isArray(ch.urls) && ch.urls.length ? ch.urls : [ch.url].filter(Boolean);
          playMediaUrl(list[0], ch.name, 0, list);
        });
      });
    }

    if (freqBox) {
      freqBox.innerHTML = (store.channels || []).map((ch) => `
        <div class="freq-row">
          <div><strong>${ch.name}</strong> (${ch.code || 'SND'})</div>
          <div>الدولة: <strong>${ch.country || 'INTL'}</strong> | التردد: <strong>${ch.frequency || '-'}</strong> | الجهة: <strong>${ch.partner || '-'}</strong></div>
        </div>
      `).join('');
    }

    if (mediaBox) {
      mediaBox.innerHTML = (store.mediaFiles || []).map((m, i) => `
        <button type="button" class="media-btn" data-media-index="${i}">
          <span><strong>${m.title}</strong> <small>(${m.url})</small></span>
          <span>تشغيل</span>
        </button>
      `).join('');

      mediaBox.querySelectorAll('[data-media-index]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = (store.mediaFiles || [])[Number(btn.getAttribute('data-media-index'))];
          if (!item || !item.url) return;
          playMediaUrl(item.url, item.title, 0, [item.url]);
        });
      });
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderChannelsAndMedia();

    const stopBtn = document.getElementById('sanadRadioStopBtn');
    if (stopBtn) {
      stopBtn.addEventListener('click', () => {
        stopAllMedia();
        setStatus('تم إيقاف البث.');
      });
    }

    const customBtn = document.getElementById('sanadCustomPlayBtn');
    const customInp = document.getElementById('sanadCustomUrlInp');
    const runCustom = () => {
      const val = customInp ? String(customInp.value || '').trim() : '';
      if (!val) {
        setStatus('أدخل رابط أو مسار ملف MP3 / MP4 أو بث مباشر أولاً.');
        return;
      }
      playMediaUrl(val, 'ملف / بث مخصص', 0, [val]);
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