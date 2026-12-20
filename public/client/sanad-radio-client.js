(() => {
  'use strict';

  const DEFAULT_BROADCAST_FEED = [
    { url: '/radio/track-01.mp3', title: 'مقطع 01' },
    { url: '/radio/track-02.mp3', title: 'مقطع 02' },
    { url: '/radio/track-03.mp3', title: 'مقطع 03' },
    { url: '/radio/track-04.mp3', title: 'مقطع 04' }
  ];

  const CHANNEL_TITLE = 'راديو سند -- البث الدولي الذكي عبر الأقمار الصناعية';
  const CHANNEL_SUB = 'بث دولي متواصل مدعوم بالذكاء الاصطناعي وتقنيات الأقمار الصناعية';
  const LIVE_LABEL = 'راديو سند -- بث دولي مباشر عبر الذكاء الاصطناعي والأقمار الصناعية';
  const STOPPED_LABEL = 'راديو سند -- البث متوقف مؤقتاً';

  let sessionToken = 0;
  let isPlaying = false;
  let feedIndex = 0;
  let retryTimer = null;
  let lastKnownSignature = '';
  let wsSocket = null;
  let wsReconnectTimer = null;

  function nextToken() {
    sessionToken += 1;
    return sessionToken;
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

  function emitParentState() {
    try {
      if (window.parent && window.parent !== window) {
        const items = collectFeedItems();
        const cur = items[feedIndex] || {};
        window.parent.postMessage({
          type: 'SANAD_RADIO_STATE',
          playing: isPlaying,
          index: feedIndex,
          title: cur.title || CHANNEL_TITLE
        }, window.location.origin);
      }
    } catch (_) {}
  }

  function ensureMediaElements() {
    let audio = document.getElementById('sanadRadioAudioEl');
    let video = document.getElementById('sanadRadioVideoEl');
    const host =
      document.getElementById('sanadRadioMediaHost') ||
      document.getElementById('sanadRadioStatusEl')?.parentNode ||
      document.body;

    if (!audio && host) {
      audio = document.createElement('audio');
      audio.id = 'sanadRadioAudioEl';
      audio.preload = 'none';
      audio.style.display = 'none';
      host.appendChild(audio);
    }

    if (!video && host) {
      video = document.createElement('video');
      video.id = 'sanadRadioVideoEl';
      video.preload = 'none';
      video.playsInline = true;
      video.style.display = 'none';
      host.appendChild(video);
    }

    return { audio, video };
  }

  function ensureStopButton() {
    let stopBtn = document.getElementById('sanadStopBtn');
    const playBtn = document.getElementById('sanadPlayBtn');
    const statusEl = document.getElementById('sanadRadioStatusEl');
    const anchor = stopBtn || playBtn || statusEl;

    if (!stopBtn && anchor && anchor.parentNode) {
      stopBtn = document.createElement('button');
      stopBtn.type = 'button';
      stopBtn.id = 'sanadStopBtn';
      anchor.insertAdjacentElement('afterend', stopBtn);
    }

    if (stopBtn) {
      stopBtn.textContent = '⏹ إيقاف';
      stopBtn.setAttribute('aria-label', 'إيقاف البث');
      stopBtn.style.display = 'inline-flex';
      stopBtn.style.alignItems = 'center';
      stopBtn.style.justifyContent = 'center';
      stopBtn.style.gap = '6px';
      stopBtn.style.padding = '8px 16px';
      stopBtn.style.borderRadius = '10px';
      stopBtn.style.border = '1px solid #fca5a5';
      stopBtn.style.background = '#dc2626';
      stopBtn.style.color = '#ffffff';
      stopBtn.style.fontWeight = '700';
      stopBtn.style.fontSize = '13px';
      stopBtn.style.cursor = 'pointer';
      stopBtn.onclick = () => stopRadio({ syncServer: true });
    }

    const duplicateStop = document.getElementById('sanadStopRedBtn');
    if (duplicateStop && duplicateStop !== stopBtn) {
      duplicateStop.remove();
    }
  }

  function normalizeUrl(rawUrl = '') {
    const clean = String(rawUrl || '').trim();
    if (!clean) return '';
    if (/^(https?:)?\/\//i.test(clean) || clean.startsWith('/')) return clean;
    return `/radio/${clean.replace(/^(?:\.\/)?(?:radio\/)?/i, '')}`;
  }

  function collectFeedItems() {
    const raw = window.SANAD_RADIO_DATA || {};
    const queue = Array.isArray(raw.sanadProgramQueue) ? raw.sanadProgramQueue : [];
    const items = [];
    const seen = new Set();

    for (const entry of queue) {
      const candidateUrl =
        typeof entry === 'string'
          ? normalizeUrl(entry)
          : entry && typeof entry === 'object'
          ? normalizeUrl(entry.url || entry.src || entry.file || '')
          : '';

      if (candidateUrl && !seen.has(candidateUrl)) {
        seen.add(candidateUrl);
        items.push({
          url: candidateUrl,
          title:
            typeof entry === 'object' && entry && entry.title
              ? String(entry.title)
              : candidateUrl.split('/').pop() || 'مقطع'
        });
      }
    }

    if (!items.length) {
      for (const def of DEFAULT_BROADCAST_FEED) {
        const u = normalizeUrl(def.url);
        if (u && !seen.has(u)) {
          seen.add(u);
          items.push({ url: u, title: def.title || u.split('/').pop() });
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
      lastKnownSignature = signature;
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
    const { audio, video } = ensureMediaElements();
    if (audio) {
      try {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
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
    if (!items.length) return;

    lastKnownSignature = items.map((x) => x.url).join('|');

    if (feedIndex < 0 || feedIndex >= items.length) {
      feedIndex = 0;
    }

    const currentItem = items[feedIndex];
    const nextIdx = (feedIndex + 1) % items.length;

    stopPlayers();

    const videoMode = isVideoSource(currentItem.url);
    const { audio, video } = ensureMediaElements();
    if (video) video.style.display = videoMode ? 'block' : 'none';
    if (audio) audio.style.display = videoMode ? 'none' : 'block';

    const player = videoMode ? video : audio;
    if (!player) return;

    let handled = false;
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
          }, 1800);
          return;
        }
        const delayMs = Math.min(2500, 400 * nextFails);
        retryTimer = setTimeout(() => {
          if (isActiveToken(token)) playContinuousFeed(token, nextFails);
        }, delayMs);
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
            emitParentState();
          })
          .catch(() => {
            stepForward(true);
          });
      } else {
        setStatus(LIVE_LABEL);
        emitParentState();
      }
    } catch (_) {
      stepForward(true);
    }
  }

  async function notifyServerRadioState(live) {
    try {
      if (typeof fetch !== 'function') return;
      await fetch('/api/radio/state', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ live: Boolean(live), activeIndex: feedIndex })
      });
    } catch (_) {}
  }

  function startRadio(opts = {}) {
    const { syncServer = false, index = null } = opts || {};
    if (typeof index === 'number' && index >= 0) {
      feedIndex = index;
    }
    const token = nextToken();
    isPlaying = true;
    ensureStopButton();
    renderSanadChannel();
    setStatus(LIVE_LABEL);
    emitParentState();
    playContinuousFeed(token, 0);
    if (syncServer) notifyServerRadioState(true);
  }

  function stopRadio(opts = {}) {
    const { syncServer = false } = opts || {};
    nextToken();
    isPlaying = false;
    stopPlayers();
    ensureStopButton();
    renderSanadChannel();
    setStatus(STOPPED_LABEL);
    emitParentState();
    if (syncServer) notifyServerRadioState(false);
  }

  function nextTrack(opts = {}) {
    const { syncServer = true } = opts || {};
    const items = collectFeedItems();
    if (!items.length) return;
    feedIndex = (feedIndex + 1) % items.length;
    if (isPlaying) {
      playContinuousFeed(nextToken(), 0);
      if (syncServer) notifyServerRadioState(true);
    } else {
      renderSanadChannel();
      emitParentState();
    }
  }

  function pushIncomingBroadcast(entry) {
    if (!entry) return;
    window.SANAD_RADIO_DATA = window.SANAD_RADIO_DATA || {};
    if (!Array.isArray(window.SANAD_RADIO_DATA.sanadProgramQueue)) {
      window.SANAD_RADIO_DATA.sanadProgramQueue = [];
    }

    const url =
      typeof entry === 'string'
        ? normalizeUrl(entry)
        : normalizeUrl(entry && (entry.url || entry.src || entry.file) || '');
    if (!url) return;

    const alreadyInQueue = window.SANAD_RADIO_DATA.sanadProgramQueue.some((item) => {
      const u =
        typeof item === 'string'
          ? normalizeUrl(item)
          : normalizeUrl(item && (item.url || item.src || item.file) || '');
      return u === url;
    });

    if (!alreadyInQueue) {
      window.SANAD_RADIO_DATA.sanadProgramQueue.push({
        url,
        title: typeof entry === 'object' && entry && entry.title ? String(entry.title) : url.split('/').pop()
      });
    }

    const items = collectFeedItems();
    const foundIdx = items.findIndex((x) => x.url === url);
    feedIndex = foundIdx >= 0 ? foundIdx : Math.max(0, items.length - 1);
    lastKnownSignature = items.map((x) => x.url).join('|');

    if (isPlaying) {
      playContinuousFeed(nextToken(), 0);
    }
  }

  function applyRadioCatalogFromServer(radioObj) {
    if (!radioObj || typeof radioObj !== 'object') return;
    const serverTracks = Array.isArray(radioObj.tracks) && radioObj.tracks.length
      ? radioObj.tracks
      : Array.isArray(radioObj.audioFiles)
      ? radioObj.audioFiles
      : [];

    if (serverTracks.length) {
      window.SANAD_RADIO_DATA = window.SANAD_RADIO_DATA || {};
      window.SANAD_RADIO_DATA.sanadProgramQueue = serverTracks
        .map((t) => ({
          url: normalizeUrl(typeof t === 'string' ? t : t.url || t.src || t.fileName || ''),
          title: typeof t === 'object' && t && t.title ? String(t.title) : ''
        }))
        .filter((t) => Boolean(t.url));
    }

    if (typeof radioObj.activeIndex === 'number' && radioObj.activeIndex >= 0) {
      const items = collectFeedItems();
      feedIndex = items.length ? radioObj.activeIndex % items.length : 0;
    }

    if (typeof radioObj.live === 'boolean') {
      if (radioObj.live && !isPlaying) {
        startRadio({ syncServer: false });
      } else if (!radioObj.live && isPlaying) {
        stopRadio({ syncServer: false });
      } else {
        renderSanadChannel();
      }
    } else {
      renderSanadChannel();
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
          <span class="play-chip">${isPlaying ? 'مباشر' : 'تشغيل'}</span>
        </button>
      `;
      const btn = document.getElementById('sanadDiplomaticWaveBtn');
      if (btn) {
        btn.onclick = () => {
          if (isPlaying) stopRadio({ syncServer: true });
          else startRadio({ syncServer: true });
        };
      }
    }
  }

  async function hydratePlaylistQuietly() {
    try {
      if (typeof fetch !== 'function') return;
      const res = await fetch('/api/radio/state', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.radio) {
          applyRadioCatalogFromServer(data.radio);
          return;
        }
      }
    } catch (_) {}

    try {
      const fallbackRes = await fetch('/radio/playlist.json', { cache: 'no-store' });
      if (!fallbackRes.ok) return;
      const rawPlaylist = await fallbackRes.json();
      const list = Array.isArray(rawPlaylist)
        ? rawPlaylist
        : Array.isArray(rawPlaylist?.tracks)
        ? rawPlaylist.tracks
        : Array.isArray(rawPlaylist?.items)
        ? rawPlaylist.items
        : [];
      if (list.length) {
        applyRadioCatalogFromServer({ tracks: list });
      }
    } catch (_) {}
  }

  function cleanupSocket() {
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    if (wsSocket) {
      try {
        wsSocket.onclose = null;
        wsSocket.close();
      } catch (_) {}
      wsSocket = null;
    }
  }

  function connectRadioSocket() {
    if (document.hidden || typeof WebSocket === 'undefined' || !window.location?.host) return;
    cleanupSocket();
    try {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socketUrl = `${proto}//${window.location.host}`;
      wsSocket = new WebSocket(socketUrl);

      wsSocket.onmessage = (ev) => {
        let pkt = null;
        try {
          pkt = JSON.parse(String(ev.data || '{}'));
        } catch (_) {
          return;
        }
        if (!pkt || typeof pkt !== 'object') return;

        if (pkt.type === 'radio_state' && pkt.radio) {
          applyRadioCatalogFromServer(pkt.radio);
        } else if (pkt.type === 'broadcast_state') {
          if (pkt.radio) applyRadioCatalogFromServer(pkt.radio);
          if (typeof pkt.active === 'boolean') {
            if (pkt.active && !isPlaying) startRadio({ syncServer: false });
            else if (!pkt.active && isPlaying) stopRadio({ syncServer: false });
          }
        }
      };

      wsSocket.onclose = () => {
        if (!document.hidden) {
          wsReconnectTimer = setTimeout(connectRadioSocket, 4000);
        }
      };
    } catch (_) {}
  }

  window.SanadRadioClient = {
    renderUI: renderSanadChannel,
    startSyncedRadio: () => startRadio({ syncServer: true }),
    playChannel: () => startRadio({ syncServer: true }),
    nextTrack: () => nextTrack({ syncServer: true }),
    setShowAllChannels: renderSanadChannel,
    appendBroadcast: pushIncomingBroadcast,
    stopRadio: () => stopRadio({ syncServer: true })
  };

  window.addEventListener('sanad:radio-updated', () => {
    renderSanadChannel();
  });

  window.addEventListener('message', (ev) => {
    if (ev.origin && ev.origin !== window.location.origin) return;
    const data = ev.data || {};
    if (data.type === 'SANAD_RADIO_CONTROL') {
      if (data.action === 'play') startRadio({ syncServer: true });
      else if (data.action === 'stop') stopRadio({ syncServer: true });
      else if (data.action === 'next') nextTrack({ syncServer: true });
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cleanupSocket();
    else connectRadioSocket();
  });

  window.addEventListener('pagehide', () => {
    cleanupSocket();
    stopRadio({ syncServer: false });
  });

  document.addEventListener('DOMContentLoaded', () => {
    ensureMediaElements();
    ensureStopButton();
    renderSanadChannel();
    hydratePlaylistQuietly();
    connectRadioSocket();

    const playBtn = document.getElementById('sanadPlayBtn');
    if (playBtn) {
      playBtn.onclick = () => startRadio({ syncServer: true });
    }
  });
})();
