(() => {
  'use strict';

  let sessionToken = 0;
  let activeChannelId = null;

  function esc(val) {
    return String(val ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  function norm(val) {
    return String(val ?? '').trim().toLowerCase();
  }

  function nextSessionToken() {
    sessionToken += 1;
    return sessionToken;
  }

  function isCurrentSession(token) {
    return token === sessionToken;
  }

  function getData() {
    const raw = window.SANAD_RADIO_DATA || {};
    const allChannels = Array.isArray(raw.channels) ? raw.channels : [];
    const activeChannels = allChannels.filter((ch) => ch && ch.enabled !== false);
    const activeFreqs = Array.isArray(raw.contractedFrequencies)
      ? raw.contractedFrequencies.filter((item) => {
          if (!item) return false;
          const labelKey = norm(item.channelLabel);
          const partnerKey = norm(item.partnerName);
          const matchingCh = allChannels.find((c) => {
            const cName = norm(c && c.name);
            const cPartner = norm(c && c.partnerName);
            return (labelKey && cName === labelKey) || (partnerKey && cPartner === partnerKey);
          });
          return !matchingCh || matchingCh.enabled !== false;
        })
      : [];

    return {
      protocol: raw.protocol || {
        name: 'SRCP',
        version: '1.0',
        segmentSpanSec: 180,
        retryDelayMs: 350
      },
      sanadProgramQueue: Array.isArray(raw.sanadProgramQueue) ? raw.sanadProgramQueue : [],
      channels: activeChannels,
      contractedFrequencies: activeFreqs
    };
  }

  function setStatus(text) {
    const el = document.getElementById('sanadRadioStatusEl');
    if (el) el.textContent = text;
  }

  function highlightActiveChannel(channelId) {
    activeChannelId = channelId || null;
    const chListEl = document.getElementById('sanadChannelsList');
    if (!chListEl) return;
    chListEl.querySelectorAll('[data-ch-id]').forEach((btn) => {
      const isActive = Boolean(activeChannelId) && btn.getAttribute('data-ch-id') === activeChannelId;
      btn.classList.toggle('is-active', isActive);
      const chip = btn.querySelector('.play-chip');
      if (chip) {
        chip.textContent = isActive ? 'مباشر' : 'تشغيل';
      }
    });
  }

  function isVideoSource(url) {
    return /\.(mp4|mov|webm|ogg)(\?|#|$)/i.test(String(url || '').trim());
  }

  function stopPlayers() {
    const audio = document.getElementById('sanadRadioAudioEl');
    const video = document.getElementById('sanadRadioVideoEl');
    if (audio) {
      try {
        audio.onended = null;
        audio.onerror = null;
        audio.onloadedmetadata = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
      } catch (_) {}
    }
    if (video) {
      try {
        video.onended = null;
        video.onerror = null;
        video.onloadedmetadata = null;
        video.pause();
        video.removeAttribute('src');
        video.load();
        video.style.display = 'none';
      } catch (_) {}
    }
  }

  function getSyncedStartPosition(queueLength) {
    if (!queueLength || queueLength <= 0) return { index: 0, offsetSec: 0 };
    const data = getData();
    const spanSec = Math.max(15, (data.protocol && Number(data.protocol.segmentSpanSec)) || 180);
    const nowSec = Math.floor(Date.now() / 1000);
    const totalCycleSec = queueLength * spanSec;
    const posInCycle = nowSec % totalCycleSec;
    return {
      index: Math.floor(posInCycle / spanSec),
      offsetSec: posInCycle % spanSec
    };
  }

  async function fetchServerLiveClock(channelId) {
    try {
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 2500) : null;
      const res = await fetch(
        `/api/radio/live-state?ch=${encodeURIComponent(channelId || 'sanad-main-wave')}`,
        { cache: 'no-store', signal: ctrl ? ctrl.signal : undefined }
      );
      if (timer) clearTimeout(timer);
      if (!res.ok) return null;
      const json = await res.json();
      if (json && json.ok) return json;
    } catch (_) {}
    return null;
  }

  const BroadcastHub = {
    stepIndex: 0,
    pendingOffsetSec: 0,
    activeLabel: 'راديو سند -- البث المتواصل',

    syncFromClock(serverSnap = null) {
      const data = getData();
      const queue = Array.isArray(data.sanadProgramQueue) ? data.sanadProgramQueue : [];
      if (!queue.length) {
        this.stepIndex = 0;
        this.pendingOffsetSec = 0;
        return;
      }
      if (serverSnap && Number.isFinite(Number(serverSnap.trackIndex))) {
        const idx = Math.abs(Math.trunc(Number(serverSnap.trackIndex))) % queue.length;
        const pos = Math.max(0, Number(serverSnap.positionSec) || 0);
        this.stepIndex = idx;
        this.pendingOffsetSec = pos;
        return;
      }
      const synced = getSyncedStartPosition(queue.length);
      this.stepIndex = synced.index;
      this.pendingOffsetSec = synced.offsetSec;
    },

    playNextStep(token, onPlayFn, failStreak = 0) {
      if (!isCurrentSession(token)) return;
      const data = getData();
      const queue = Array.isArray(data.sanadProgramQueue) ? data.sanadProgramQueue : [];
      const retryMs = Math.max(200, (data.protocol && Number(data.protocol.retryDelayMs)) || 350);
      const mainCh = (data.channels || []).find((c) => c.mode === 'sanad-loop-sequence') || (data.channels || [])[0];
      const title = (mainCh && mainCh.name) || this.activeLabel;

      if (!queue.length) {
        const fallbackUrl = (mainCh && mainCh.urls && mainCh.urls[0]) || '/api/radio/stream?ch=sanad-main-wave';
        onPlayFn(
          token,
          fallbackUrl,
          title,
          0,
          () => this.playNextStep(token, onPlayFn, 0),
          () => {
            if (!isCurrentSession(token)) return;
            setStatus(`تعذر تشغيل البث حالياً: ${title}`);
          }
        );
        return;
      }

      if (this.stepIndex >= queue.length) {
        this.stepIndex = 0;
        this.pendingOffsetSec = 0;
      }

      const item = queue[this.stepIndex];
      const offsetToApply = this.pendingOffsetSec;
      this.stepIndex += 1;
      this.pendingOffsetSec = 0;

      const handleFail = () => {
        if (!isCurrentSession(token)) return;
        const nextStreak = failStreak + 1;
        if (nextStreak >= queue.length * 2) {
          const streamFallback = `/api/radio/stream?ch=${encodeURIComponent((mainCh && mainCh.id) || 'sanad-main-wave')}`;
          onPlayFn(
            token,
            streamFallback,
            title,
            0,
            () => this.playNextStep(token, onPlayFn, 0),
            () => {
              if (!isCurrentSession(token)) return;
              setStatus(`جاهز للبث / بانتظار توفر مصدر الصوت: ${title}`);
            }
          );
          return;
        }
        setTimeout(() => {
          if (isCurrentSession(token)) {
            this.playNextStep(token, onPlayFn, nextStreak);
          }
        }, retryMs);
      };

      onPlayFn(
        token,
        item.url,
        title,
        offsetToApply,
        () => this.playNextStep(token, onPlayFn, 0),
        handleFail
      );
    }
  };

  function startMediaElement(token, url, displayTitle, offsetSec, onEndedCb, onErrorCb) {
    if (!isCurrentSession(token)) return;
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

    let settled = false;
    const triggerErrorOnce = () => {
      if (settled || !isCurrentSession(token)) return;
      settled = true;
      if (typeof onErrorCb === 'function') onErrorCb();
    };
    const triggerEndedOnce = () => {
      if (settled || !isCurrentSession(token)) return;
      settled = true;
      if (typeof onEndedCb === 'function') onEndedCb();
    };

    player.controls = false;
    player.preload = 'metadata';

    setStatus(`جاري الاتصال بالبث: ${displayTitle}`);

    player.onloadedmetadata = () => {
      if (!isCurrentSession(token)) return;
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

    player.onended = triggerEndedOnce;
    player.onerror = triggerErrorOnce;

    try {
      player.src = cleanUrl;
      player.load();
      const promise = player.play();
      if (promise && typeof promise.then === 'function') {
        promise
          .then(() => {
            if (!isCurrentSession(token)) return;
            setStatus(`البث شغّال الآن: ${displayTitle}`);
          })
          .catch(() => {
            triggerErrorOnce();
          });
      } else {
        setStatus(`البث شغّال الآن: ${displayTitle}`);
      }
    } catch (_) {
      triggerErrorOnce();
    }
  }

  async function startSyncedRadio() {
    const token = nextSessionToken();
    const data = getData();
    const mainCh = (data.channels || []).find((c) => c.mode === 'sanad-loop-sequence') || (data.channels || [])[0];
    const chId = mainCh ? mainCh.id : 'sanad-main-wave';
    highlightActiveChannel(chId);
    setStatus('جاري مزامنة ساعة البث الموحّدة...');

    const serverSnap = await fetchServerLiveClock(chId);
    if (!isCurrentSession(token)) return;

    BroadcastHub.syncFromClock(serverSnap);
    BroadcastHub.playNextStep(token, startMediaElement, 0);
  }

  function playChannel(ch) {
    if (!ch) return;
    if (ch.mode === 'sanad-loop-sequence') {
      startSyncedRadio();
      return;
    }

    const token = nextSessionToken();
    highlightActiveChannel(ch.id);

    const urls = Array.isArray(ch.urls) ? ch.urls.filter(Boolean) : [];
    let idx = 0;

    const tryNext = () => {
      if (!isCurrentSession(token)) return;
      if (idx >= urls.length) {
        startSyncedRadio();
        return;
      }
      const nextUrl = urls[idx];
      idx += 1;
      startMediaElement(token, nextUrl, ch.name, 0, tryNext, tryNext);
    };

    tryNext();
  }

  function renderUI() {
    const data = getData();
    const chListEl = document.getElementById('sanadChannelsList');
    const freqListEl = document.getElementById('sanadFrequenciesTable');

    if (chListEl) {
      const list = data.channels || [];
      chListEl.innerHTML = list.map((ch) => {
        const isAct = Boolean(activeChannelId) && ch.id === activeChannelId;
        return `
          <button type="button" class="ch-btn${isAct ? ' is-active' : ''}" data-ch-id="${esc(ch.id)}">
            <span>
              <strong>${esc(ch.name)}</strong><br />
              <small>${esc(ch.sub || 'بث مباشر متواصل')}</small>
            </span>
            <span class="play-chip">${isAct ? 'مباشر' : 'تشغيل'}</span>
          </button>
        `;
      }).join('');

      chListEl.querySelectorAll('[data-ch-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const chId = btn.getAttribute('data-ch-id');
          const ch = list.find((item) => item.id === chId);
          playChannel(ch);
        });
      });
    }

    if (freqListEl) {
      freqListEl.innerHTML = (data.contractedFrequencies || []).map((item) => `
        <div class="freq-row">
          <div><strong>${esc(item.partnerName)}</strong> -- <span>${esc(item.channelLabel)}</span></div>
          <div>الدولة: <strong>${esc(item.country)}</strong> | التردد: <strong>${esc(item.frequency)}</strong></div>
        </div>
      `).join('');
    }
  }

  window.SanadRadioClient = {
    renderUI,
    startSyncedRadio,
    playChannel,
    stopRadio() {
      nextSessionToken();
      highlightActiveChannel(null);
      stopPlayers();
      setStatus('تم إيقاف البث.');
    }
  };

  document.addEventListener('DOMContentLoaded', () => {
    renderUI();

    const playBtn = document.getElementById('sanadPlayBtn');
    if (playBtn) {
      playBtn.addEventListener('click', startSyncedRadio);
    }

    const stopBtn = document.getElementById('sanadStopBtn');
    if (stopBtn) {
      stopBtn.addEventListener('click', () => {
        window.SanadRadioClient.stopRadio();
      });
    }
  });
})();