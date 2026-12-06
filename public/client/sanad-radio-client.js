(() => {
  'use strict';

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

  function getSyncedStartPosition(queueLength) {
    if (!queueLength || queueLength <= 0) return { index: 0, offsetSec: 0 };
    const nowSec = Math.floor(Date.now() / 1000);
    const segmentSpanSec = 180;
    const totalCycleSec = queueLength * segmentSpanSec;
    const posInCycle = nowSec % totalCycleSec;
    return {
      index: Math.floor(posInCycle / segmentSpanSec),
      offsetSec: posInCycle % segmentSpanSec
    };
  }

  const BroadcastHub = {
    stepIndex: 0,
    pendingOffsetSec: 0,
    activeLabel: 'راديو سند -- البث المتواصل (24/7)',

    syncFromClock() {
      const data = getData();
      const queue = Array.isArray(data.sanadProgramQueue) ? data.sanadProgramQueue : [];
      const synced = getSyncedStartPosition(queue.length);
      this.stepIndex = synced.index;
      this.pendingOffsetSec = synced.offsetSec;
    },

    getContinuousLiveSource() {
      const data = getData();
      const channels = Array.isArray(data.channels) ? data.channels : [];
      const mainCh = channels.find((c) => c.mode === 'sanad-synced-sequence');
      const streamUrl =
        (mainCh && Array.isArray(mainCh.urls) && mainCh.urls[0]) ||
        '/api/radio/stream?ch=sanad-live-main';
      return {
        label: (mainCh && mainCh.name) || this.activeLabel,
        url: streamUrl
      };
    },

    playNextStep(onPlayFn) {
      const data = getData();
      const queue = Array.isArray(data.sanadProgramQueue) ? data.sanadProgramQueue : [];
      const mainCh = (data.channels || []).find((c) => c.mode === 'sanad-synced-sequence') || (data.channels || [])[0];
      const title = (mainCh && mainCh.name) || this.activeLabel;

      if (this.stepIndex < queue.length) {
        const item = queue[this.stepIndex];
        const offsetToApply = this.pendingOffsetSec;
        this.stepIndex += 1;
        this.pendingOffsetSec = 0;

        onPlayFn(
          item.url,
          title,
          offsetToApply,
          () => this.playNextStep(onPlayFn),
          () => this.playNextStep(onPlayFn)
        );
        return;
      }

      // بعد اكتمال الفقرات الأربع ينتقل للبث الحي المستمر ويعود للتدوير تلقائياً عند انتهائه أو تعذره
      const live = this.getContinuousLiveSource();
      onPlayFn(
        live.url,
        title,
        0,
        () => {
          this.syncFromClock();
          this.playNextStep(onPlayFn);
        },
        () => {
          this.syncFromClock();
          this.playNextStep(onPlayFn);
        }
      );
    }
  };

  function startMediaElement(url, displayTitle, offsetSec, onEndedCb, onErrorCb) {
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

    player.controls = false;

    player.onloadedmetadata = () => {
      try {
        if (
          offsetSec > 0 &&
          Number.isFinite(player.duration) &&
          player.duration > 10 &&
          !/^https?:/i.test(cleanUrl)
        ) {
          player.currentTime = offsetSec % player.duration;
        }
      } catch (_) {}
    };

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
            setStatus(`البث شغّال الآن: ${displayTitle}`);
          })
          .catch(() => {
            if (typeof onErrorCb === 'function') onErrorCb();
            else setStatus(`جاهز للبث: ${displayTitle}`);
          });
      } else {
        setStatus(`البث شغّال الآن: ${displayTitle}`);
      }
    } catch (_) {
      if (typeof onErrorCb === 'function') onErrorCb();
    }
  }

  function startSyncedRadio() {
    BroadcastHub.syncFromClock();
    BroadcastHub.playNextStep(startMediaElement);
  }

  function playChannel(ch) {
    if (!ch) return;
    if (ch.mode === 'sanad-synced-sequence') {
      startSyncedRadio();
      return;
    }

    const urls = Array.isArray(ch.urls) ? ch.urls.filter(Boolean) : [];
    let idx = 0;

    const tryNext = () => {
      if (idx >= urls.length) {
        startSyncedRadio();
        return;
      }
      const nextUrl = urls[idx];
      idx += 1;
      startMediaElement(nextUrl, ch.name, 0, tryNext, tryNext);
    };

    tryNext();
  }

  function renderUI() {
    const data = getData();
    const chListEl = document.getElementById('sanadChannelsList');
    const freqListEl = document.getElementById('sanadFrequenciesTable');

    if (chListEl) {
      const list = data.channels || [];
      chListEl.innerHTML = list.map((ch, idx) => `
        <button type="button" class="ch-btn" data-ch-idx="${idx}">
          <span>
            <strong>${ch.name}</strong><br />
            <small>${ch.sub || 'بث مباشر متواصل'}</small>
          </span>
          <span class="play-chip">تشغيل</span>
        </button>
      `).join('');

      chListEl.querySelectorAll('[data-ch-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ch = list[Number(btn.getAttribute('data-ch-idx'))];
          playChannel(ch);
        });
      });
    }

    if (freqListEl) {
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
      playBtn.addEventListener('click', startSyncedRadio);
    }

    const stopBtn = document.getElementById('sanadStopBtn');
    if (stopBtn) {
      stopBtn.addEventListener('click', () => {
        stopPlayers();
        setStatus('تم إيقاف البث.');
      });
    }
  });
})();