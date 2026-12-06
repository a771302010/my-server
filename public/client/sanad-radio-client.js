(() => {
  'use strict';

  const SESSION_KEY = 'sanad_client_session_v199';

  function isSubscriberActive() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Boolean(parsed && (parsed.authenticated || parsed.cardNumber));
    } catch (_) {
      return false;
    }
  }

  function getData() {
    return window.SANAD_RADIO_DATA || {
      sanadProgramQueue: [],
      channels: [],
      contractedFrequencies: []
    };
  }

  function setStatus(text) {
    const el = document.getElementById('sanadRadioStatusEl');
    if (el) el.textContent = text;
  }

  function isVideoSource(url) {
    return /\.(mp4|mov|webm|ogg)(\?|#|$)/i.test(String(url || '').trim());
  }

  function stopPlayers() {
    const audio = document.getElementById('sanadRadioAudioEl');
    const video = document.getElementById('sanadRadioVideoEl');
    if (audio) {
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (_) {}
    }
    if (video) {
      try { video.pause(); video.removeAttribute('src'); video.load(); video.style.display = 'none'; } catch (_) {}
    }
  }

  let queueIndex = 0;
  let urlFallbackIndex = 0;

  function startMediaElement(url, displayTitle, onEndedCb, onErrorCb) {
    const cleanUrl = String(url || '').trim();
    if (!cleanUrl) return;

    stopPlayers();
    const videoMode = isVideoSource(cleanUrl);
    const audio = document.getElementById('sanadRadioAudioEl');
    const video = document.getElementById('sanadRadioVideoEl');

    if (video) video.style.display = videoMode ? 'block' : 'none';
    if (audio) audio.style.display = videoMode ? 'none' : 'block';

    const player = videoMode ? video : audio;
    if (!player) return;

    player.onended = () => {
      if (typeof onEndedCb === 'function') onEndedCb();
    };
    player.onerror = () => {
      if (typeof onErrorCb === 'function') onErrorCb();
    };

    try {
      player.src = cleanUrl;
      player.load();
      const promise = player.play();
      if (promise && typeof promise.then === 'function') {
        promise
          .then(() => {
            setStatus(`بث مباشر نشط: ${displayTitle}`);
          })
          .catch(() => {
            if (typeof onErrorCb === 'function') onErrorCb();
            else setStatus(`جاهز للبث: ${displayTitle}`);
          });
      } else {
        setStatus(`بث مباشر نشط: ${displayTitle}`);
      }
    } catch (_) {
      if (typeof onErrorCb === 'function') onErrorCb();
    }
  }

  function playSanadMain(startIdx = queueIndex) {
    const data = getData();
    const queue = Array.isArray(data.sanadProgramQueue) ? data.sanadProgramQueue : [];
    const mainCh = (data.channels || []).find((c) => c.mode === 'sanad-continuous') || (data.channels || [])[0];
    const title = (mainCh && mainCh.name) || 'راديو سند -- الموجة الرئيسية';

    if (queue.length > 0) {
      queueIndex = ((startIdx % queue.length) + queue.length) % queue.length;
      const item = queue[queueIndex];
      startMediaElement(
        item.url,
        title,
        () => playSanadMain(queueIndex + 1),
        () => {
          if (queueIndex + 1 < queue.length) {
            playSanadMain(queueIndex + 1);
          } else {
            const fallbackUrls = (mainCh && mainCh.urls) || [];
            if (fallbackUrls[0]) {
              startMediaElement(fallbackUrls[0], title, () => playSanadMain(0), null);
            }
          }
        }
      );
      return;
    }

    const urls = (mainCh && mainCh.urls) || [];
    urlFallbackIndex = 0;
    if (urls.length) {
      startMediaElement(urls[0], title, () => playSanadMain(0), () => {
        if (urlFallbackIndex + 1 < urls.length) {
          urlFallbackIndex += 1;
          startMediaElement(urls[urlFallbackIndex], title, () => playSanadMain(0), null);
        }
      });
    }
  }

  function playChannel(ch) {
    if (!ch) return;
    if (ch.requiresSubscription && !isSubscriberActive()) {
      setStatus('هذه الموجة ضمن باقة المشتركين -- فعّل بطاقتك أو اشتراكك لفتح جميع موجات راديو سند.');
      return;
    }
    if (ch.mode === 'sanad-continuous') {
      playSanadMain(queueIndex);
      return;
    }
    urlFallbackIndex = 0;
    const urls = Array.isArray(ch.urls) ? ch.urls.filter(Boolean) : [];
    if (!urls.length) {
      playSanadMain(queueIndex);
      return;
    }
    const tryNext = () => {
      if (urlFallbackIndex + 1 < urls.length) {
        urlFallbackIndex += 1;
        startMediaElement(urls[urlFallbackIndex], ch.name, tryNext, tryNext);
      } else {
        playSanadMain(queueIndex);
      }
    };
    startMediaElement(urls[0], ch.name, tryNext, tryNext);
  }

  function renderUI() {
    const data = getData();
    const activeSub = isSubscriberActive();
    const chListEl = document.getElementById('sanadChannelsList');
    const freqPanelEl = document.getElementById('sanadFrequenciesPanel');
    const freqListEl = document.getElementById('sanadFrequenciesTable');
    const lockNoteEl = document.getElementById('sanadSubLockNote');

    const visibleChannels = activeSub
      ? (data.channels || [])
      : (data.channels || []).filter((c) => !c.requiresSubscription);

    if (lockNoteEl) {
      lockNoteEl.style.display = activeSub ? 'none' : 'block';
    }

    if (chListEl) {
      chListEl.innerHTML = visibleChannels.map((ch, idx) => `
        <button type="button" class="ch-btn" data-ch-idx="${idx}">
          <span>
            <strong>${ch.name}</strong><br />
            <small>${ch.sub || 'بث تابع لراديو سند'}</small>
          </span>
          <span class="live-tag">مباشر</span>
        </button>
      `).join('');

      chListEl.querySelectorAll('[data-ch-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ch = visibleChannels[Number(btn.getAttribute('data-ch-idx'))];
          playChannel(ch);
        });
      });
    }

    if (freqPanelEl) {
      freqPanelEl.style.display = activeSub ? 'block' : 'none';
    }

    if (freqListEl && activeSub) {
      freqListEl.innerHTML = (data.contractedFrequencies || []).map((item) => `
        <div class="freq-row">
          <div><strong>${item.partnerName}</strong> -- <span>${item.channelLabel}</span></div>
          <div>الدولة: <strong>${item.country}</strong> | التردد / الموجة: <strong>${item.frequency}</strong></div>
        </div>
      `).join('');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderUI();

    const playBtn = document.getElementById('sanadPlayBtn');
    if (playBtn) {
      playBtn.addEventListener('click', () => playSanadMain(queueIndex));
    }

    const stopBtn = document.getElementById('sanadStopBtn');
    if (stopBtn) {
      stopBtn.addEventListener('click', () => {
        stopPlayers();
        setStatus('تم إيقاف البث.');
      });
    }

    const customBtn = document.getElementById('sanadCustomPlayBtn');
    const customInp = document.getElementById('sanadCustomUrlInp');
    const runCustom = () => {
      const val = customInp ? String(customInp.value || '').trim() : '';
      if (!val) {
        setStatus('أدخل رابط البث أو مسار الوسائط أولاً.');
        return;
      }
      startMediaElement(val, 'بث راديو سند', null, null);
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

    // دخول مباشر على موجة راديو سند عند فتح القسم
    playSanadMain(queueIndex);
  });
})();