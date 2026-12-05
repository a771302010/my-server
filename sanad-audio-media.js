'use strict';

(function (global) {
  const MAX_VIDEO_SECONDS = 300;
  const DEFAULT_MIN_INTERVAL_MS = 900;
  const SOUND_MAP = Object.freeze({
    message: './sounds/message.mp3',
    call: './sounds/call.mp3',
    ring: './sounds/ring.mp3',
    alert: './sounds/alert.mp3',
  });

  const lastPlayedMap = new Map();
  let audioCtx = null;
  let globalMuted = false;

  function toAsciiDigits(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
  }

  function clampVolume(rawVol, fallback = 0.8) {
    const parsed = Number(toAsciiDigits(rawVol !== undefined ? rawVol : fallback).trim());
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(0, Math.min(1, parsed));
  }

  function getAudioContext() {
    if (typeof global.AudioContext !== 'undefined') {
      if (!audioCtx) audioCtx = new global.AudioContext();
      return audioCtx;
    }
    if (typeof global.webkitAudioContext !== 'undefined') {
      if (!audioCtx) audioCtx = new global.webkitAudioContext();
      return audioCtx;
    }
    return null;
  }

  function playToneFallback(type = 'message', volume = 0.8) {
    const ctx = getAudioContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const freq =
        type === 'call' ? 660 : type === 'ring' ? 587.33 : type === 'alert' ? 520 : 880;
      const now = ctx.currentTime;
      const peakGain = Math.max(0.005, Math.min(0.12, volume * 0.08));

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(peakGain, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch (_) {}
      };

      osc.start(now);
      osc.stop(now + 0.23);
      return true;
    } catch (_) {
      return false;
    }
  }

  function cleanupAudioElement(el) {
    if (!el) return;
    try {
      el.onended = null;
      el.onerror = null;
      el.pause();
      el.removeAttribute('src');
    } catch (_) {}
  }

  function playNotificationSound(type = 'message', options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    if (globalMuted || opts.muted === true) return false;

    const key = toAsciiDigits(type || 'message').trim().toLowerCase() || 'message';
    const minGap = Number.isFinite(Number(opts.minIntervalMs))
      ? Math.max(0, Number(opts.minIntervalMs))
      : DEFAULT_MIN_INTERVAL_MS;

    const now = Date.now();
    const prev = lastPlayedMap.get(key) || 0;
    if (now - prev < minGap) {
      return false;
    }
    lastPlayedMap.set(key, now);

    const src = String(opts.src || SOUND_MAP[key] || SOUND_MAP.message).trim() || SOUND_MAP.message;
    const safeVol = clampVolume(opts.volume, 0.8);

    if (typeof global.Audio === 'function') {
      try {
        const el = new global.Audio(src);
        el.volume = safeVol;
        el.onended = () => cleanupAudioElement(el);
        el.onerror = () => {
          cleanupAudioElement(el);
          playToneFallback(key, safeVol);
        };
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            cleanupAudioElement(el);
            playToneFallback(key, safeVol);
          });
        }
        return true;
      } catch (_) {
        return playToneFallback(key, safeVol);
      }
    }
    return playToneFallback(key, safeVol);
  }

  function checkVideoDurationSeconds(videoElOrSeconds) {
    const rawVal =
      typeof videoElOrSeconds === 'number' || typeof videoElOrSeconds === 'string'
        ? videoElOrSeconds
        : videoElOrSeconds &&
          (videoElOrSeconds.duration !== undefined
            ? videoElOrSeconds.duration
            : videoElOrSeconds.durationSeconds);
    const seconds = Number(toAsciiDigits(rawVal).trim());

    if (!Number.isFinite(seconds) || seconds <= 0) {
      return { ok: true, durationSeconds: 0, maxSeconds: MAX_VIDEO_SECONDS };
    }
    if (seconds > MAX_VIDEO_SECONDS) {
      return {
        ok: false,
        durationSeconds: seconds,
        maxSeconds: MAX_VIDEO_SECONDS,
        message: 'مدة الفيديو تتجاوز 5 دقائق (300 ثانية)',
      };
    }
    return { ok: true, durationSeconds: seconds, maxSeconds: MAX_VIDEO_SECONDS };
  }

  function validateVideoMedia(mediaInfo = {}) {
    const info = mediaInfo && typeof mediaInfo === 'object' ? mediaInfo : {};
    const durationCheck = checkVideoDurationSeconds(
      info.durationSeconds !== undefined ? info.durationSeconds : info.duration
    );
    if (!durationCheck.ok) {
      return durationCheck;
    }
    const sizeBytes = Number(toAsciiDigits(info.sizeBytes !== undefined ? info.sizeBytes : 0).trim());
    return {
      ok: true,
      durationSeconds: durationCheck.durationSeconds,
      maxSeconds: MAX_VIDEO_SECONDS,
      sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : 0,
    };
  }

  function setMuted(muted) {
    globalMuted = Boolean(muted);
    return globalMuted;
  }

  function isMuted() {
    return globalMuted;
  }

  function startCall(targetId, mode = 'audio', options = {}) {
    const cleanTarget = toAsciiDigits(targetId || '').trim();
    const cleanMode = String(mode || 'audio').trim().toLowerCase() === 'video' ? 'video' : 'audio';
    const opts = options && typeof options === 'object' ? options : {};
    playNotificationSound('call', opts);
    return {
      ok: true,
      targetId: cleanTarget,
      mode: cleanMode,
      startedAt: Date.now(),
    };
  }

  const SanadAudioMedia = {
    MAX_VIDEO_SECONDS,
    SOUND_MAP,
    playNotificationSound,
    checkVideoDurationSeconds,
    validateVideoMedia,
    setMuted,
    isMuted,
    startCall,
  };

  global.SanadAudioMedia = SanadAudioMedia;
  global.sanadAudioMedia = SanadAudioMedia;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SanadAudioMedia;
  }
})(typeof window !== 'undefined' ? window : globalThis);