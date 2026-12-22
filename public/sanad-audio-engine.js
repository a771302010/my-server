/* SANAD Audio Engine — public/sanad-audio-engine.js */
(() => {
  "use strict";

  const state = {
    audioCtx: null,
    unlocked: false,
    callStream: null,
    activeCallAudioEl: null,
    activeVoiceNoteEl: null,
    pendingQueue: [],
    lastError: null
  };

  function log(event, detail = {}) {
    if (window.SanadRtcDiag && typeof window.SanadRtcDiag.report === "function") {
      try {
        window.__SANAD_AUDIO_LOGS__ = window.__SANAD_AUDIO_LOGS__ || [];
        window.__SANAD_AUDIO_LOGS__.push({ ts: new Date().toISOString(), event, ...detail });
        if (window.__SANAD_AUDIO_LOGS__.length > 150) window.__SANAD_AUDIO_LOGS__.shift();
      } catch (_) {}
    }
  }

  function ensureAudioContext() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!state.audioCtx) {
      try {
        state.audioCtx = new Ctx();
      } catch (err) {
        state.lastError = err?.message || String(err);
      }
    }
    if (state.audioCtx && state.audioCtx.state === "suspended") {
      state.audioCtx.resume().catch(() => {});
    }
    return state.audioCtx;
  }

  function unlockAudioOnce() {
    if (state.unlocked) return;
    ensureAudioContext();
    const resumeTargets = () => {
      state.unlocked = true;
      ensureAudioContext();
      [state.activeCallAudioEl, state.activeVoiceNoteEl].forEach((el) => {
        if (el && el.srcObject && el.paused) {
          el.muted = false;
          el.play?.().catch(() => {});
        }
      });
      const queued = state.pendingQueue.splice(0, state.pendingQueue.length);
      queued.forEach((fn) => {
        try { fn(); } catch (_) {}
      });
    };
    ["pointerdown", "touchstart", "keydown", "click"].forEach((evt) => {
      window.addEventListener(evt, resumeTargets, { once: true, passive: true });
    });
  }

  function getOrCreateCallAudioElement() {
    let el = document.querySelector("#sanadCallAudio, #remoteAudio, [data-role='remote-audio']");
    if (!el) {
      el = document.createElement("audio");
      el.id = "sanadCallAudio";
      el.autoplay = true;
      el.playsInline = true;
      el.setAttribute("playsinline", "");
      el.style.display = "none";
      (document.body || document.documentElement).appendChild(el);
    }
    el.muted = false;
    state.activeCallAudioEl = el;
    return el;
  }

  function attachCallAudioStream(stream) {
    if (!stream) return null;
    const el = getOrCreateCallAudioElement();
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.muted = false;
    const tryPlay = () => {
      el.play?.().catch(() => {
        state.pendingQueue.push(() => {
          el.muted = false;
          el.play?.().catch(() => {});
        });
      });
    };
    tryPlay();
    log("call_audio_attached", { tracks: stream.getAudioTracks().length });
    return el;
  }

  function base64ToBlob(b64, mime = "audio/mp4") {
    const clean = String(b64 || "").replace(/^data:[^;]+;base64,/, "");
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  async function playVoiceMessage(source, targetEl = null) {
    if (!source) return { ok: false, reason: "empty_source" };
    ensureAudioContext();

    if (state.activeVoiceNoteEl && state.activeVoiceNoteEl !== targetEl) {
      try { state.activeVoiceNoteEl.pause(); } catch (_) {}
    }

    const el = targetEl || new Audio();
    el.preload = "auto";
    el.playsInline = true;
    el.muted = false;
    state.activeVoiceNoteEl = el;

    let objectUrl = null;
    try {
      if (source instanceof MediaStream) {
        el.srcObject = source;
      } else if (source instanceof Blob) {
        objectUrl = URL.createObjectURL(source);
        el.src = objectUrl;
      } else if (typeof source === "string") {
        if (source.startsWith("data:audio/") || source.length > 1800) {
          const match = /^data:([^;]+);base64,/.exec(source);
          const blob = base64ToBlob(source, match?.[1] || "audio/mp4");
          objectUrl = URL.createObjectURL(blob);
          el.src = objectUrl;
        } else {
          const sep = source.includes("?") ? "&" : "?";
          el.src = source.startsWith("blob:") ? source : `${source}${sep}_t=${Date.now()}`;
        }
      }

      await el.play();
      if (objectUrl) {
        el.addEventListener("ended", () => {
          try { URL.revokeObjectURL(objectUrl); } catch (_) {}
        }, { once: true });
      }
      log("voice_note_played", { ok: true });
      return { ok: true, audioEl: el };
    } catch (err) {
      if (objectUrl) {
        try { URL.revokeObjectURL(objectUrl); } catch (_) {}
      }
      state.lastError = err?.message || String(err);
      log("voice_note_error", { error: state.lastError });
      return { ok: false, reason: state.lastError };
    }
  }

  async function acquireCallStream({ video = false, existingStream = null } = {}) {
    if (existingStream) {
      const hasAudio = existingStream.getAudioTracks().some((t) => t.readyState === "live");
      if (hasAudio) {
        state.callStream = existingStream;
        return existingStream;
      }
    }

    if (!navigator.mediaDevices?.getUserMedia) return null;

    const constraints = {
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1
      },
      video: video
        ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
        : false
    };

    try {
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      state.callStream = stream;
      return stream;
    } catch (err) {
      if (video) {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: constraints.audio, video: false });
          state.callStream = audioOnly;
          return audioOnly;
        } catch (_) {}
      }
      state.lastError = err?.name || err?.message || "mic_error";
      return null;
    }
  }

  function setMicMuted(muted) {
    const stream = state.callStream;
    if (!stream) return;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
  }

  function stopVideoOnly() {
    const stream = state.callStream;
    if (!stream) return;
    stream.getVideoTracks().forEach((track) => {
      try { track.stop(); } catch (_) {}
      stream.removeTrack(track);
    });
  }

  function releaseCallAudio() {
    if (state.callStream) {
      state.callStream.getTracks().forEach((track) => {
        try { track.stop(); } catch (_) {}
      });
      state.callStream = null;
    }
    if (state.activeCallAudioEl) {
      try {
        state.activeCallAudioEl.pause();
        state.activeCallAudioEl.srcObject = null;
      } catch (_) {}
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      ensureAudioContext();
      if (state.activeCallAudioEl && state.activeCallAudioEl.srcObject && state.activeCallAudioEl.paused) {
        state.activeCallAudioEl.muted = false;
        state.activeCallAudioEl.play?.().catch(() => {});
      }
    }
  });

  window.SanadAudioEngine = {
    ensureAudioContext,
    attachCallAudioStream,
    playVoiceMessage,
    acquireCallStream,
    setMicMuted,
    stopVideoOnly,
    releaseCallAudio,
    status() {
      return {
        unlocked: state.unlocked,
        audioCtxState: state.audioCtx ? state.audioCtx.state : "none",
        hasCallStream: Boolean(state.callStream),
        audioTracks: state.callStream ? state.callStream.getAudioTracks().length : 0,
        videoTracks: state.callStream ? state.callStream.getVideoTracks().length : 0,
        lastError: state.lastError
      };
    }
  };

  unlockAudioOnce();
})();
