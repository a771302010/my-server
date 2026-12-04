'use strict';

(function (global) {
  const MAX_VIDEO_SECONDS = 300;
  const SOUND_MAP = Object.freeze({
    message: './sounds/message.mp3',
    call: './sounds/call.mp3',
    alert: './sounds/alert.mp3',
  });

  const lastPlayedMap = new Map();
  let audioCtx = null;

  function toAsciiDigits(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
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

  function playToneFallback(type = 'message') {
    const ctx = getAudioContext();
    if (!ctx) return false;
    try {
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        ctx.resume().catch(() => {});
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const freq = type === 'call' ? 660 : type === 'alert' ? 520 : 880;
      const now = ctx.currentTime;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.06, now);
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

  function playNotificationSound(type = 'message', options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    if (opts.muted === true) return false;

    const key = toAsciiDigits(type || 'message').trim() || 'message';
    const now = Date.now();
    const prev = lastPlayedMap.get(key) || 0;
    if (now - prev < 900) {
      return false;
    }
    lastPlayedMap.set(key, now);

    const src = String(opts.src || SOUND_MAP[key] || SOUND_MAP.message).trim() || SOUND_MAP.message;
    const rawVol = Number(toAsciiDigits(opts.volume !== undefined ? opts.volume : 0.8).trim());
    const safeVol = Number.isFinite(rawVol) ? Math.max(0, Math.min(1, rawVol)) : 0.8;

    if (typeof global.Audio === 'function') {
      try {
        const el = new global.Audio(src);
        el.volume = safeVol;
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            playToneFallback(key);
          });
        }
        return true;
      } catch (_) {
        return playToneFallback(key);
      }
    }
    return playToneFallback(key);
  }

  function checkVideoDurationSeconds(videoElOrSeconds) {
    const rawVal =
      typeof videoElOrSeconds === 'number' || typeof videoElOrSeconds === 'string'
        ? videoElOrSeconds
        : videoElOrSeconds && videoElOrSeconds.duration;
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

  function startCall(targetId, mode = 'audio') {
    const cleanTarget = toAsciiDigits(targetId || '').trim();
    const cleanMode = String(mode || 'audio').trim().toLowerCase() === 'video' ? 'video' : 'audio';
    playNotificationSound('call');
    return { ok: true, targetId: cleanTarget, mode: cleanMode };
  }

  const SanadAudioMedia = {
    MAX_VIDEO_SECONDS,
    SOUND_MAP,
    playNotificationSound,
    checkVideoDurationSeconds,
    startCall,
  };

  global.SanadAudioMedia = SanadAudioMedia;
  global.sanadAudioMedia = SanadAudioMedia;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = SanadAudioMedia;
  }
})(typeof window !== 'undefined' ? window : globalThis);