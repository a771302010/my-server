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

  // مساعد الذكاء الصناعي لإدارة تسلسل راديو سند (1 -> 2 -> 3 -> 4 ثم الانتقال للبث المباشر/القناة)
  const SanadAiDirector = {
    stepIndex: 0,
    completedCycle: false,

    reset() {
      this.stepIndex = 0;
      this.completedCycle = false;
    },

    getNextLiveFallback() {
      const data = getData();
      const channels = Array.isArray(data.channels) ? data.channels : [];
      const fallbackChannel = channels.find((c) => c.id === 'sanad-quran-makkah') || channels[1] || channels[0];
      const streamUrl =
        (fallbackChannel && Array.isArray(fallbackChannel.urls) && fallbackChannel.urls[0]) ||
        'https://n01.radiojar.com/8s5u5tpdtwzuv';
      return {
        label: (fallbackChannel && fallbackChannel.name) || 'البث المباشر -- القرآن الكريم',
        url: streamUrl
      };
    },

    advance(onPlaySource) {
      const data = getData();
      const queue = Array.isArray(data.sanadProgramQueue) ? data.sanadProgramQueue : [];

      if (this.stepIndex < queue.length) {
        const currentItem = queue[this.stepIndex];
        this.stepIndex += 1;
        onPlaySource(currentItem.url, 'راديو سند -- البث المتواصل', () => {
          this.advance(onPlaySource);
        }, () => {
          this.advance(onPlaySource);
        });
        return;
      }

      // بعد اكتمال الرابع، ينتقل ذكياً إلى البث المباشر / القناة المعتمدة
      this.completedCycle = true;
      const liveTarget = this.getNextLiveFallback();
      onPlaySource(liveTarget.url, `راديو سند -- ${liveTarget.label}`, null, () => {
        this.reset();
        this.advance(onPlaySource);
      });
    }
  };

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

  function startSanadMainSequence(restartFromFirst = false) {
    if (restartFromFirst) {
      SanadAiDirector.reset();
    }
    SanadAiDirector.advance(startMediaElement);
  }

  function playChannel(ch) {
    if (!ch) return;
    if (ch.requiresSubscription && !isSubscriberActive()) {
      setStatus('هذه القناة ضمن باقة المشتركين -- فعّل بطاقتك أو اشتراكك لفتح جميع قنوات راديو سند.');
      return;
    }

    if (ch.mode === 'sanad-ai-sequence') {
      startSanadMainSequence(true);
      return;
    }

    const urls = Array.isArray(ch.urls) ? ch.urls.filter(Boolean) : [];
    let idx = 0;

    const tryPlay = () => {
      if (idx >= urls.length) {
        const fallback = SanadAiDirector.getNextLiveFallback();
        startMediaElement(fallback.url, ch.name, null, null);
        return;
      }
      const currentUrl = urls[idx];
      idx += 1;
      startMediaElement(currentUrl, ch.name, tryPlay, tryPlay);
    };

    tryPlay();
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
            <small>${ch.sub || 'بث مباشر'}</small>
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
          <div>الدولة: <strong>${item.country}</strong> | التردد: <strong>${item.frequency}</strong></div>
        </div>
      `).join('');
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderUI();

    const playBtn = document.getElementById('sanadPlayBtn');
    if (playBtn) {
      playBtn.addEventListener('click', () => startSanadMainSequence(true));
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
        setStatus('أدخل رابط البث المباشر أولاً.');
        return;
      }
      startMediaElement(val, 'بث مباشر', null, null);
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

    // البدء التلقائي من الفقرة الأولى في راديو سند
    startSanadMainSequence(true);
  });
})();