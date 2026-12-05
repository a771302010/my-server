(() => {
  'use strict';

  const RADIO_24_7_CONFIG = Object.freeze({
    version: '19.9.0',
    continuous24x7: true,
    autoStartOnLoad: true,
    autoRecoverOnError: true,
    reconnectDelayMs: 2500,
    heartbeatIntervalMs: 15000,
    channels: [
      {
        id: 'sanad-fm-global',
        title: 'راديو سند -- البث الحي المتواصل (الموجة الرئيسية)',
        subtitle: 'بث إذاعي متواصل بلا فواصل أو مقاطع مسجلة منفصلة',
        streamUrls: [
          'https://stream.radiojar.com/8s5u5t6twzuvv',
          'https://icecast.omroep.nl/radio1-bb-mp3',
          'https://stream.live.vc.bbcmedia.co.uk/bbc_arabic_radio'
        ]
      },
      {
        id: 'sanad-intl-sat',
        title: 'راديو سند الدولي -- متابعات وأقمار صناعية',
        subtitle: 'بث مباشر عالمي على مدار الساعة',
        streamUrls: [
          'https://stream.live.vc.bbcmedia.co.uk/bbc_arabic_radio',
          'https://n01.radiojar.com/4y5x5t6twzuvv',
          'https://stream.radiojar.com/8s5u5t6twzuvv'
        ]
      },
      {
        id: 'sanad-quran-24',
        title: 'البث القرآني المباشر المتواصل',
        subtitle: 'تلاوات مباشرة متصلة عبر منظومة سند',
        streamUrls: [
          'https://n0e.radiojar.com/8s5u5t6twzuvv',
          'https://backup.qurango.net/radio/mix',
          'https://stream.radiojar.com/8s5u5t6twzuvv'
        ]
      }
    ]
  });

  function resolveChannel(channelId) {
    const targetId = String(channelId || '').trim();
    return (
      RADIO_24_7_CONFIG.channels.find((ch) => ch.id === targetId) ||
      RADIO_24_7_CONFIG.channels[0]
    );
  }

  function createContinuousRadioEngine(options = {}) {
    let activeChannel = resolveChannel(options.channelId);
    let urlIndex = 0;
    let isRunning = false;
    let uptimeSeconds = 0;
    let watchdogTimer = null;
    let reconnectTimer = null;
    let lastError = null;
    let audioEl = null;

    function ensureAudioElement() {
      if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
        return null;
      }
      if (!audioEl) {
        audioEl = document.createElement('audio');
        audioEl.preload = 'none';
        audioEl.autoplay = true;
        audioEl.playsInline = true;
        audioEl.setAttribute('playsinline', '');
        audioEl.setAttribute('webkit-playsinline', '');
        audioEl.dataset.sanadRadioPlayer = '24-7-live';
        if (document.body && !audioEl.parentNode) {
          audioEl.style.display = 'none';
          document.body.appendChild(audioEl);
        }

        audioEl.addEventListener('playing', () => {
          lastError = null;
          isRunning = true;
          emitStatusEvent('sanad:radio-playing');
        });

        audioEl.addEventListener('error', () => {
          lastError = 'STREAM_SOURCE_UNREACHABLE';
          if (isRunning && RADIO_24_7_CONFIG.autoRecoverOnError) {
            scheduleFailover();
          }
        });

        audioEl.addEventListener('ended', () => {
          if (isRunning && RADIO_24_7_CONFIG.continuous24x7) {
            scheduleFailover();
          }
        });
      }
      return audioEl;
    }

    function emitStatusEvent(eventName) {
      if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') {
        return;
      }
      try {
        window.dispatchEvent(
          new CustomEvent(eventName, {
            detail: getStatus()
          })
        );
      } catch (_) {}
    }

    function clearReconnectTimer() {
      if (reconnectTimer && typeof clearTimeout === 'function') {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    }

    function attachCurrentStreamAndPlay() {
      const urls = Array.isArray(activeChannel.streamUrls) ? activeChannel.streamUrls : [];
      const currentUrl = urls[urlIndex % Math.max(urls.length, 1)] || '';
      const player = ensureAudioElement();

      if (player && currentUrl) {
        try {
          if (player.src !== currentUrl) {
            player.src = currentUrl;
          }
          const playPromise = player.play();
          if (playPromise && typeof playPromise.catch === 'function') {
            playPromise.catch(() => {
              if (isRunning && RADIO_24_7_CONFIG.autoRecoverOnError) {
                scheduleFailover();
              }
            });
          }
        } catch (_) {
          if (isRunning && RADIO_24_7_CONFIG.autoRecoverOnError) {
            scheduleFailover();
          }
        }
      }
    }

    function scheduleFailover() {
      clearReconnectTimer();
      if (!isRunning || typeof setTimeout !== 'function') return;
      reconnectTimer = setTimeout(() => {
        if (!isRunning) return;
        urlIndex += 1;
        attachCurrentStreamAndPlay();
      }, RADIO_24_7_CONFIG.reconnectDelayMs);
    }

    function start(channelId) {
      if (channelId) {
        activeChannel = resolveChannel(channelId);
        urlIndex = 0;
      }
      isRunning = true;
      lastError = null;
      clearReconnectTimer();
      attachCurrentStreamAndPlay();

      if (!watchdogTimer && typeof setInterval === 'function') {
        watchdogTimer = setInterval(() => {
          if (isRunning) {
            uptimeSeconds += Math.round(RADIO_24_7_CONFIG.heartbeatIntervalMs / 1000);
            if (audioEl && audioEl.paused && RADIO_24_7_CONFIG.autoRecoverOnError) {
              attachCurrentStreamAndPlay();
            }
          }
        }, RADIO_24_7_CONFIG.heartbeatIntervalMs);
      }

      emitStatusEvent('sanad:radio-live');
      return getStatus();
    }

    function switchChannel(channelId) {
      return start(channelId);
    }

    function stop() {
      isRunning = false;
      clearReconnectTimer();
      if (audioEl && typeof audioEl.pause === 'function') {
        try {
          audioEl.pause();
        } catch (_) {}
      }
      emitStatusEvent('sanad:radio-stopped');
      return getStatus();
    }

    function getStatus() {
      const urls = Array.isArray(activeChannel.streamUrls) ? activeChannel.streamUrls : [];
      const currentStreamUrl = urls[urlIndex % Math.max(urls.length, 1)] || '';
      return {
        version: RADIO_24_7_CONFIG.version,
        channelId: activeChannel.id,
        channelTitle: activeChannel.title,
        currentStreamUrl,
        streamIndex: urlIndex,
        continuous24x7: true,
        running: isRunning,
        uptimeSeconds,
        lastError
      };
    }

    if (RADIO_24_7_CONFIG.autoStartOnLoad) {
      if (typeof document !== 'undefined' && document.readyState === 'loading' && typeof document.addEventListener === 'function') {
        document.addEventListener('DOMContentLoaded', () => start(activeChannel.id), { once: true });
      } else {
        start(activeChannel.id);
      }
    }

    return {
      config: RADIO_24_7_CONFIG,
      start,
      switchChannel,
      stop,
      getStatus
    };
  }

  const sanadContinuousRadio = createContinuousRadioEngine();

  if (typeof window !== 'undefined') {
    window.SanadContinuousRadio = sanadContinuousRadio;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      RADIO_24_7_CONFIG,
      resolveChannel,
      createContinuousRadioEngine,
      sanadContinuousRadio
    };
  }
})();
