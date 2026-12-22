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
    lastError: null,
    recorder: null,
    recordStream: null,
    recordChunks: [],
    recordAnalyser: null,
    recordRafId: null,
    recordStartedAt: 0,
    playAnalyser: null,
    playRafId: null,
    playSourceNode: null,
    connectedAudioEls: new WeakSet(),
    listeners: new Set()
  };

  function emit(event, detail = {}) {
    state.listeners.forEach((fn) => {
      try { fn(event, detail); } catch (_) {}
    });
  }

  function log(event, detail = {}) {
    try {
      window.__SANAD_AUDIO_LOGS__ = window.__SANAD_AUDIO_LOGS__ || [];
      window.__SANAD_AUDIO_LOGS__.push({ ts: new Date().toISOString(), event, ...detail });
      if (window.__SANAD_AUDIO_LOGS__.length > 200) window.__SANAD_AUDIO_LOGS__.shift();
    } catch (_) {}
    if (window.SanadRtcDiag && typeof window.SanadRtcDiag.report === "function") {
      try { window.SanadRtcDiag.report(event, detail); } catch (_) {}
    }
    emit(event, detail);
  }

  function ensureAudioContext() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    if (!state.audioCtx) {
      try {
        state.audioCtx = new Ctx({ latencyHint: "interactive" });
      } catch (err) {
        state.lastError = err?.message || String(err);
      }
    }
    if (state.audioCtx && state.audioCtx.state === "suspended") {
      state.audioCtx.resume().catch(() => {});
    }
    return state.audioCtx;
  }

  function flushPendingQueue() {
    const queued = state.pendingQueue.splice(0, state.pendingQueue.length);
    queued.forEach((fn) => {
      try { fn(); } catch (_) {}
    });
  }

  function unlockAudioOnce() {
    if (state.unlocked) return;
    ensureAudioContext();
    const resumeTargets = () => {
      state.unlocked = true;
      const ctx = ensureAudioContext();
      if (ctx && ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      [state.activeCallAudioEl, state.activeVoiceNoteEl].forEach((el) => {
        if (el && (el.srcObject || el.src) && el.paused) {
          el.muted = false;
          el.play?.().catch(() => {});
        }
      });
      flushPendingQueue();
      log("audio_unlocked", { state: ctx?.state || "none" });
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
    stream.getAudioTracks().forEach((track) => {
      track.onunmute = () => tryPlay();
      track.onended = () => log("call_audio_track_ended", { id: track.id });
    });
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

  function pickRecorderMimeType() {
    if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) return "";
    const candidates = [
      "audio/mp4",
      "audio/webm;codecs=opus",
      "audio/webm",
      "audio/ogg;codecs=opus"
    ];
    return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";
  }

  function drawBarsToTarget(target, levels, active = true) {
    if (!target) return;
    if (target instanceof HTMLCanvasElement) {
      const ctx = target.getContext("2d");
      if (!ctx) return;
      const w = target.width || target.clientWidth || 240;
      const h = target.height || target.clientHeight || 40;
      ctx.clearRect(0, 0, w, h);
      const count = levels.length;
      const gap = 3;
      const barW = Math.max(2, (w - gap * (count - 1)) / count);
      for (let i = 0; i < count; i++) {
        const amp = Math.max(0.12, Math.min(1, levels[i]));
        const barH = Math.max(5, amp * (h - 6));
        const x = i * (barW + gap);
        const y = (h - barH) / 2;
        const grad = ctx.createLinearGradient(0, y, 0, y + barH);
        grad.addColorStop(0, active ? "#f5c85c" : "#94a3b8");
        grad.addColorStop(1, active ? "#b91c1c" : "#475569");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(x, y, barW, barH, 3) : ctx.rect(x, y, barW, barH);
        ctx.fill();
      }
      return;
    }
    const bars = target.querySelectorAll("[data-wave-bar], span");
    if (!bars.length) return;
    bars.forEach((bar, i) => {
      const amp = Math.max(0.14, Math.min(1, levels[i % levels.length] || 0.2));
      bar.style.height = `${Math.round(amp * 100)}%`;
      bar.style.opacity = active ? "1" : "0.55";
    });
  }

  function startWaveformLoop(analyser, target, onLevel, isPlayback = false) {
    const bins = new Uint8Array(analyser.frequencyBinCount);
    const barCount = 28;
    const smooth = new Array(barCount).fill(0.16);

    const tick = () => {
      analyser.getByteFrequencyData(bins);
      let sum = 0;
      const step = Math.max(1, Math.floor(bins.length / barCount));
      const levels = [];
      for (let i = 0; i < barCount; i++) {
        const raw = bins[i * step] / 255;
        smooth[i] = smooth[i] * 0.62 + raw * 0.38;
        levels.push(smooth[i]);
        sum += raw;
      }
      const avgLevel = sum / barCount;
      drawBarsToTarget(target, levels, true);
      if (typeof onLevel === "function") {
        try { onLevel({ levels, avgLevel, elapsedMs: state.recordStartedAt ? Date.now() - state.recordStartedAt : 0 }); } catch (_) {}
      }
      const nextId = requestAnimationFrame(tick);
      if (isPlayback) state.playRafId = nextId;
      else state.recordRafId = nextId;
    };

    if (isPlayback && state.playRafId) cancelAnimationFrame(state.playRafId);
    if (!isPlayback && state.recordRafId) cancelAnimationFrame(state.recordRafId);
    tick();
  }

  function stopWaveformLoop(isPlayback = false, target = null) {
    if (isPlayback) {
      if (state.playRafId) cancelAnimationFrame(state.playRafId);
      state.playRafId = null;
    } else {
      if (state.recordRafId) cancelAnimationFrame(state.recordRafId);
      state.recordRafId = null;
    }
    if (target) drawBarsToTarget(target, new Array(28).fill(0.16), false);
  }

  function attachPlaybackVisualizer(audioEl, waveTarget = null, onLevel = null) {
    const ctx = ensureAudioContext();
    if (!ctx || !audioEl || state.connectedAudioEls.has(audioEl)) return;
    try {
      const source = ctx.createMediaElementSource(audioEl);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      state.connectedAudioEls.add(audioEl);
      state.playSourceNode = source;
      state.playAnalyser = analyser;

      audioEl.addEventListener("play", () => startWaveformLoop(analyser, waveTarget, onLevel, true));
      audioEl.addEventListener("pause", () => stopWaveformLoop(true, waveTarget));
      audioEl.addEventListener("ended", () => stopWaveformLoop(true, waveTarget));
    } catch (_) {}
  }

  async function playVoiceMessage(source, targetEl = null, opts = {}) {
    if (!source) return { ok: false, reason: "empty_source" };
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === "suspended") await ctx.resume().catch(() => {});

    if (state.activeVoiceNoteEl && state.activeVoiceNoteEl !== targetEl) {
      try { state.activeVoiceNoteEl.pause(); } catch (_) {}
    }

    const el = targetEl || new Audio();
    el.preload = "auto";
    el.playsInline = true;
    el.muted = false;
    state.activeVoiceNoteEl = el;

    if (opts.waveTarget || opts.onLevel) {
      attachPlaybackVisualizer(el, opts.waveTarget || null, opts.onLevel || null);
    }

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

  async function startVoiceRecording({ waveTarget = null, onLevel = null } = {}) {
    if (state.recorder && state.recorder.state === "recording") {
      return { ok: false, reason: "already_recording" };
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      return { ok: false, reason: "recorder_unsupported" };
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }
      });
      state.recordStream = stream;
      state.recordChunks = [];
      state.recordStartedAt = Date.now();

      const ctx = ensureAudioContext();
      if (ctx) {
        if (ctx.state === "suspended") await ctx.resume().catch(() => {});
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 128;
        analyser.smoothingTimeConstant = 0.72;
        src.connect(analyser);
        state.recordAnalyser = analyser;
        startWaveformLoop(analyser, waveTarget, onLevel, false);
      }

      const mimeType = pickRecorderMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) state.recordChunks.push(ev.data);
      };
      state.recorder = recorder;
      recorder.start(120);
      log("voice_recording_started", { mimeType: recorder.mimeType || mimeType || "default" });
      return { ok: true, mimeType: recorder.mimeType || mimeType };
    } catch (err) {
      state.lastError = err?.name || err?.message || "record_error";
      stopVoiceRecording({ cancel: true, waveTarget });
      return { ok: false, reason: state.lastError };
    }
  }

  function stopVoiceRecording({ cancel = false, waveTarget = null } = {}) {
    return new Promise((resolve) => {
      stopWaveformLoop(false, waveTarget);
      const cleanupStream = () => {
        if (state.recordStream) {
          state.recordStream.getTracks().forEach((t) => {
            try { t.stop(); } catch (_) {}
          });
          state.recordStream = null;
        }
        state.recordAnalyser = null;
      };

      const rec = state.recorder;
      if (!rec || rec.state === "inactive") {
        cleanupStream();
        resolve({ ok: false, cancelled: cancel, blob: null });
        return;
      }

      const durationMs = Math.max(0, Date.now() - (state.recordStartedAt || Date.now()));
      rec.onstop = () => {
        const mime = rec.mimeType || "audio/mp4";
        const blob = cancel ? null : new Blob(state.recordChunks, { type: mime });
        state.recordChunks = [];
        state.recorder = null;
        cleanupStream();
        log("voice_recording_stopped", { cancel, durationMs, size: blob?.size || 0 });
        resolve({ ok: !cancel && Boolean(blob && blob.size > 0), cancelled: cancel, blob, mimeType: mime, durationMs });
      };
      try {
        rec.stop();
      } catch (_) {
        cleanupStream();
        resolve({ ok: false, cancelled: true, blob: null });
      }
    });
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
        ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 20, max: 24 } }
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
      const ctx = ensureAudioContext();
      if (ctx && ctx.state === "suspended") ctx.resume().catch(() => {});
      if (state.activeCallAudioEl && state.activeCallAudioEl.srcObject && state.activeCallAudioEl.paused) {
        state.activeCallAudioEl.muted = false;
        state.activeCallAudioEl.play?.().catch(() => {});
      }
      flushPendingQueue();
    }
  });

  window.SanadAudioEngine = {
    ensureAudioContext,
    attachCallAudioStream,
    playVoiceMessage,
    startVoiceRecording,
    stopVoiceRecording,
    attachPlaybackVisualizer,
    acquireCallStream,
    setMicMuted,
    stopVideoOnly,
    releaseCallAudio,
    on(fn) {
      state.listeners.add(fn);
      return () => state.listeners.delete(fn);
    },
    status() {
      return {
        unlocked: state.unlocked,
        audioCtxState: state.audioCtx ? state.audioCtx.state : "none",
        hasCallStream: Boolean(state.callStream),
        isRecording: Boolean(state.recorder && state.recorder.state === "recording"),
        audioTracks: state.callStream ? state.callStream.getAudioTracks().length : 0,
        videoTracks: state.callStream ? state.callStream.getVideoTracks().length : 0,
        lastError: state.lastError
      };
    }
  };

  unlockAudioOnce();
})();
