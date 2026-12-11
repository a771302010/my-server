(() => {  'use strict';

  const DEFAUL
T_BROADCAST_FEED = [
ack-01.mp3' },
    { url: '/radio/t    { url: '/radio/t
rrack-02.mp3' },
    { url: '/radio/track-03.mp3' },
    { url: '/radio/track-04.mp3' },
ي الذكي عبر الأقمار الصناعية';
  c    { url: '/radio/track-05.mp3' }
  ];

  const CHANNEL_TITLE = 'راديو سند -- البث الدو
لonst CHANNEL_SUB = 'بث دولي متواصل مدعوم بالذكاء الاصطناعي وتقنيات الأقمار الصناعية';
  const LIVE_LABEL = 'راديو سند -- بث دولي مباشر عبر الذكاء الاصطناعي والأقمار الصناعية';
e = '';

  function nextToken() {
    sessionToken += 1;  const STOPPED_LABEL = 'راديو سند -- البث متوقف مؤقتاً';

  let sessionToken = 0;
  let isPlaying = false;
  let feedIndex = 0;
  let retryTimer = null;
  let lastKnownSignatu
r    return sessionToken;
  }

  function isActiveToken(token) {
    return token === sessionToken && isPlaying;
  }

  function clearRetryTimer() {
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function setStatus(text) {
    const el = document.getElementById('sanadRadioStatusEl');
    if (el) el.textContent = text;
  }

  function ensureStopButton() {
    let stopBtn = document.getElementById('sanadStopBtn');
    const play
Btn = document.getElementById('sanadPlayBtn');
    const statusEl = document.getElementById('sanadRadioStatusEl');
    const anchor = stopBtn || playBtn || statusEl;

    if (!stopBtn && anchor && anchor.parentNode) {
      stopBtn = document.createElement('button');
lay = 'inline-flex';
      sto      stopBtn.type = 'button';
      stopBtn.id = 'sanadStopBtn';
      anchor.insertAdjacentElement('afterend', stopBtn);
    }

    if (stopBtn) {
      stopBtn.textContent = '⏹ إيقاف';
      stopBtn.setAttribute('aria-label', 'إيقاف البث');
      stopBtn.style.dis
ppBtn.style.alignItems = 'center';
      stopBtn.style.justifyContent = 'center';
      stopBtn.style.gap = '6px';
      stopBtn.style.padding = '8px 16px';
      stopBtn.style.borderRadius = '10px';
      stopBtn.style.border = '1px solid #fca5a5';
      stopBtn.style.background = '#dc2626';
      stopBtn.style.color = '#ffffff';

  function collectFeedItems() {
    co      stopBtn.style.fontWeight = '700';
      stopBtn.style.fontSize = '13px';
      stopBtn.style.cursor = 'pointer';
      stopBtn.onclick = () => stopRadio();
    }

    const duplicateStop = document.getElementById('sanadStopRedBtn');
    if (duplicateStop && duplicateStop !== stopBtn) {
      duplicateStop.remove();
    }
  }
nst raw = window.SANAD_RADIO_DATA || {};
teUrl)) {
        seen.add(candidateUrl);
        items.push({ url: candidateUrl });    const queue = Array.isArray(raw.sanadProgramQueue) ? raw.sanadProgramQueue : [];
    const items = [];
    const seen = new Set();

    for (const entry of queue) {
      const candidateUrl = typeof entry === 'string'
        ? entry.trim()
        : (entry && typeof entry === 'object' ? String(entry.url || '').trim() : '');
      if (candidateUrl && !seen.has(candid
a
      }
    }

    if (!items.length) {
      for (const def of DEFAULT_BROADCAST_FEED) {
        if (!seen.has(def.url)) {
          seen.add(def.url);
          items.push({ url: def.url });
        }
      }
    }

    return items;
  }

  function syncFeedWithLiveAdditions(token) {
    const items = collectFeedItems();
    const signature = items.map((x) => x.url).join('|');
    if (signature && signature !== lastKnownSignature) {
      const prevCount = lastKnownSignature ? lastKnownSignature.split('|').length : 0;
dio.onerror = null;
        audio.pau      lastKnownSignature = signature;
      if (isPlaying && prevCount > 0 && items.length > prevCount) {
        feedIndex = prevCount;
        if (isActiveToken(token)) {
          playContinuousFeed(token, 0);
        }
        return true;
      }
    }
    return false;
  }

  function stopPlayers() {
    clearRetryTimer();
    const audio = document.getElementById('sanadRadioAudioEl');
    const video = document.getElementById('sanadRadioVideoEl');
    if (audio) {
      try {
        audio.onended = null;
        a
use();
        audio.removeAttribute('src');
        audio.load();
      } catch (_) {}
    }
    if (video) {
      try {
        video.onended = null;
        video.onerror = null;
        video.pause();
        video.removeAttribute('src');
        video.load();
        video.style.display = 'none';
      } catch (_) {}
    }
  }

  function isVideoSource(url) {
    return /\.(mp4|mov|webm|ogg)(\?|#|$)/i.test(String(url || '').trim());
  }

  function playContinuousFeed(token, failCount = 0) {
    if (!isActiveToken(token)) return;
    clearRetryTimer();

    const items = collectFeedItems();
er = videoMode ? video : audio;
    if (!player) return;

     lastKnownSignature = items.map((x) => x.url).join('|');
    if (!items.length) return;

    if (feedIndex >= items.length) {
      feedIndex = 0;
    }

    const currentItem = items[feedIndex];
    const nextIdx = (feedIndex + 1) % items.length;

    stopPlayers();

    const videoMode = isVideoSource(currentItem.url);
    const audio = document.getElementById('sanadRadioAudioEl');
    const video = document.getElementById('sanadRadioVideoEl');
    if (video) video.style.display = videoMode ? 'block' : 'none';
    if (audio) audio.style.display = videoMode ? 'none' : 'block';

    const pla
y   let handled = false;
    const stepForward = (isError) => {
      if (handled || !isActiveToken(token)) return;
      handled = true;

      if (syncFeedWithLiveAdditions(token)) return;

      feedIndex = nextIdx;

      if (isError) {
        const nextFails = failCount + 1;
        if (nextFails >= items.length * 2) {
          feedIndex = 0;
          retryTimer = setTimeout(() => {
            if (isActiveToken(token)) playContinuousFeed(token, 0);
          }, 800);
          return;
        }
        retryTimer = setTimeout(() => {
          if (isActiveToken(token)) playContinuousFeed(token, nextFails);
        }, 250);
        return;
      }

      playContinuousFeed(token, 0);
    };

    player.controls = false;
    player.preload = 'auto';
    player.onended = () => stepForward(false);
    player.onerror = () => stepForward(true);

    try {
      player.src = currentItem.url;
      player.load();
      const promise = player.play();
      if (promise && typeof promise.then === 'function') {
        promise
          .then(() => {
            if (!isActiveToken(token)) return;
            setStatus(LIVE_LABEL);
          })
          .catch(() => {
            stepForward(true);
          });
      } else {
        setStatus(LIVE_LABEL);
      }
    } catch (_) {
      stepForward(true);
 
   }
  }

  function startRadio() {
    const token = nextToken();
    isPlaying = true;
    ensureStopButton();
    renderSanadChannel();
    setStatus(LIVE_LABEL);
    playContinuousFeed(token, 0);
  }

  function stopRadio() {
    nextToken();
    isPlaying = false;
    stopPlayers();
    ensureStopButton();
    renderSanadChannel();
    setStatus(STOPPED_LABEL);
  }

  function pushIncomingBroadcast(entry) {
    if (!entry) return;
    window.SANAD_RADIO_DATA = window.SANAD_RADIO_DATA || {};
    if (!Array.isArray(window.SANAD_RADIO_DATA.sanadProgramQueue)) {
      window.SANAD_RADIO_DATA.sanadProgramQueue = [];
    }
    const url = typeof entry === 'string' ? entry.trim() : String(entry.url || '').trim();
hip">${isPlaying ? 'م    if (!url) return;
    window.SANAD_RADIO_DATA.sanadProgramQueue.push({ url });

    const items = collectFeedItems();
    feedIndex = Math.max(0, items.length - 1);
    lastKnownSignature = items.map((x) => x.url).join('|');

    if (isPlaying) {
      playContinuousFeed(sessionToken, 0);
    }
  }

  function renderSanadChannel() {
    ensureStopButton();
    const chListEl = document.getElementById('sanadChannelsList');
    if (chListEl) {
      chListEl.innerHTML = `
        <button type="button" class="ch-btn is-active" id="sanadDiplomaticWaveBtn">
          <span>
            <strong>${CHANNEL_TITLE}</strong><br />
            <small>${CHANNEL_SUB}</small>
          </span>
          <span class="play-
cباشر' : 'تشغيل'}</span>
        </button>
      `;
      const btn = document.getElementById('sanadDiplomaticWaveBtn');
      if (btn) {
        btn.onclick = startRadio;
      }
    }
  }

  window.SanadRadioClient = {
    renderUI: renderSanadChannel,
    startSyncedRadio: startRadio,
    playChannel: startRadio,
    setShowAllChannels: renderSanadChannel,
    appendBroadcast: pushIncomingBroadcast,
    stopRadio
  };

  window.addEventListener('sanad:radio-updated', () => {
    renderSanadChannel();
  });

  document.addEventListener('DOMContentLoaded', () => {
    ensureStopButton();
    renderSanadChannel();

    const playBtn = document.getElementById('sanadPlayBtn');
    if (playBtn) {
      playBtn.onclick = startRadio;
    }
  });
})()
;