// File: public/sanad-runtime-fix.js
(() => {
  "use strict";

  const DB_NAME = "sanad_media_v1";
  const STORE_NAME = "audio_blobs";
  const objectUrlCache = new Map();
  const activeCallTimers = new Map();

  let lastRingToneAt = 0;
  let ringCtx = null;
  let lastSignalSignature = "";
  let lastSignalAt = 0;

  /* =========================================================
     1. Viewport & Layout Stability (No Flicker / Safe Video)
     ========================================================= */
  const fixViewport = () => {
    const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    document.documentElement.style.setProperty("--sanad-app-height", `${Math.round(h)}px`);
    const kb = window.visualViewport
      ? Math.max(0, window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop)
      : 0;
    document.documentElement.style.setProperty("--sanad-kb-offset", `${Math.round(kb)}px`);
    document.body.classList.toggle("sanad-keyboard-open", kb > 120);
    if (kb <= 20 && window.SanadRtcDiag?.unlockAndroidViewport) {
      window.SanadRtcDiag.unlockAndroidViewport();
    }
  };

  fixViewport();
  window.addEventListener("resize", fixViewport, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", fixViewport, { passive: true });
    window.visualViewport.addEventListener("scroll", fixViewport, { passive: true });
  }

  if (!document.getElementById("sanadRuntimeFixStyle")) {
    const style = document.createElement("style");
    style.id = "sanadRuntimeFixStyle";
    style.textContent = `
      html, body { height: var(--sanad-app-height, 100dvh); max-width: 100%; overscroll-behavior-y: none; }
      main.wrap { min-height: calc(var(--sanad-app-height, 100dvh) - 128px); }
      video {
        background: #050911;
        object-fit: contain;
        max-width: 100%;
        max-height: 100%;
        transform: translateZ(0);
      }
      .sanad-ring-banner {
        position: fixed; inset-inline: 12px; top: calc(env(safe-area-inset-top, 0px) + 64px);
        z-index: 80; background: #132033; color: #f8fafc; border: 1px solid #38bdf8;
        border-radius: 16px; padding: 12px 14px; display: flex; align-items: center;
        justify-content: space-between; gap: 10px; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
      }
      .sanad-call-status-pill {
        transition: opacity 160ms ease;
      }
    `;
    document.head.appendChild(style);
  }

  function hardenVideoElements(root = document) {
    root.querySelectorAll("video").forEach((vid) => {
      vid.setAttribute("playsinline", "");
      vid.setAttribute("webkit-playsinline", "");
      if (vid.dataset.localPreview === "1") {
        vid.muted = true;
      }
    });
  }

  /* =========================================================
     2. Incoming Call Banner, Ring Tone & Loop Guard
     ========================================================= */
  function unlockAudioContext() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ringCtx = ringCtx || new AC();
      if (ringCtx.state === "suspended") ringCtx.resume?.().catch(() => {});
      return ringCtx;
    } catch (_) {
      return null;
    }
  }

  function playRingTone() {
    const now = Date.now();
    if (now - lastRingToneAt < 1800) return;
    lastRingToneAt = now;
    try {
      const ctx = unlockAudioContext();
      if (!ctx) return;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch (_) {}
  }

  function removeRingBanner() {
    document.getElementById("sanadRingBanner")?.remove();
  }

  function showIncomingCallUI(sig) {
    const from = sig?.from || "";
    const kind = sig?.callKind || sig?.kind || "audio";
    const existing = document.getElementById("sanadRingBanner");
    if (existing) {
      playRingTone();
      return;
    }
    playRingTone();
    const el = document.createElement("div");
    el.id = "sanadRingBanner";
    el.className = "sanad-ring-banner";
    el.dataset.callId = String(sig?.callId || "");
    el.innerHTML = `
      <div><strong>مكالمة ${kind === "video" ? "فيديو" : "صوتية"} واردة</strong><div style="font-size:12px;color:#94a3b8;">${from || "رقم سند"}</div></div>
      <div style="display:flex;gap:8px;">
        <button type="button" id="sanadAcceptCall" style="background:#22c55e;color:#fff;border:0;border-radius:10px;padding:8px 12px;font-weight:800;">رد</button>
        <button type="button" id="sanadRejectCall" style="background:#ef4444;color:#fff;border:0;border-radius:10px;padding:8px 12px;font-weight:800;">رفض</button>
      </div>
    `;
    document.body.appendChild(el);

    el.querySelector("#sanadRejectCall")?.addEventListener("click", () => {
      const callId = String(sig?.callId || "");
      if (callId && activeCallTimers.has(callId)) {
        clearTimeout(activeCallTimers.get(callId));
        activeCallTimers.delete(callId);
      }
      if (typeof window.rejectCall === "function") {
        window.rejectCall(sig);
      } else if (typeof window.endCall === "function") {
        window.endCall(true);
      } else if (window.SanadRtcDiag?.sendSignalSafe && from) {
        window.SanadRtcDiag.sendSignalSafe(window.__SANAD_WS__ || null, {
          action: "reject",
          callId: sig?.callId,
          from: window.S?.myNum || "",
          to: from
        });
      }
      removeRingBanner();
    });

    el.querySelector("#sanadAcceptCall")?.addEventListener("click", () => {
      unlockAudioContext();
      if (typeof window.acceptIncomingCall === "function") {
        window.acceptIncomingCall(sig);
      } else if (typeof window.answerCall === "function") {
        window.answerCall(sig);
      } else if (typeof window.acceptCall === "function") {
        window.acceptCall(sig);
      }
      removeRingBanner();
    });
  }

  function isDuplicateSignal(sig) {
    if (!sig) return false;
    const action = String(sig.action || "");
    if (action === "candidate") return false;
    const signature = `${action}:${sig.callId || ""}:${sig.from || ""}:${sig.to || ""}`;
    const now = Date.now();
    if (signature === lastSignalSignature && now - lastSignalAt < 900) return true;
    lastSignalSignature = signature;
    lastSignalAt = now;
    return false;
  }

  function wrapCallSignalHandler() {
    const origHandle = window.handleCallSignal;
    if (typeof origHandle === "function" && !origHandle.__sanadRuntimeWrapped) {
      const wrapped = async function (sig) {
        if (isDuplicateSignal(sig)) return;
        if (sig && (sig.action === "offer" || sig.action === "ring" || sig.action === "start")) {
          showIncomingCallUI(sig);
          if (sig.from && window.SanadRtcDiag?.sendSignalSafe) {
            window.SanadRtcDiag.sendSignalSafe(window.__SANAD_WS__ || null, {
              action: "ringing_ack",
              callId: sig.callId,
              from: window.S?.myNum || "",
              to: sig.from
            });
          }
        }
        if (sig && (sig.action === "end" || sig.action === "reject" || sig.action === "timeout" || sig.action === "answer" || sig.action === "accept")) {
          removeRingBanner();
          const cid = String(sig.callId || "");
          if (cid && activeCallTimers.has(cid)) {
            clearTimeout(activeCallTimers.get(cid));
            activeCallTimers.delete(cid);
          }
        }
        hardenVideoElements();
        return origHandle.apply(this, arguments);
      };
      wrapped.__sanadRuntimeWrapped = true;
      window.handleCallSignal = wrapped;
    }
  }

  wrapCallSignalHandler();
  setTimeout(wrapCallSignalHandler, 1200);

  setInterval(async () => {
    try {
      const myNum = window.S?.myNum || localStorage.getItem("sanad_active_code") || "";
      if (typeof window.sendWs === "function" && myNum) {
        const presence = window.S?.presence || "online";
        window.sendWs({ type: "register_sanad", sanadId: myNum, presence, ts: Date.now() });
      }
      if (myNum && window.SanadRtcDiag?.pollPendingCallSignals && typeof window.handleCallSignal === "function") {
        wrapCallSignalHandler();
        const signals = await window.SanadRtcDiag.pollPendingCallSignals(myNum);
        for (const sig of signals) {
          await window.handleCallSignal(sig);
        }
      }
    } catch (_) {}
  }, 25000);

  /* =========================================================
     3. Voice & Media Resilience Layer (IndexedDB + Retry + Auto-Heal)
     ========================================================= */
  function openMediaDB() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === "undefined") {
        reject(new Error("IndexedDB unavailable"));
        return;
      }
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE_NAME)) {
          req.result.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function saveLocalAudio(id, blob, mimeType = "") {
    if (!id || !blob) return false;
    try {
      const db = await openMediaDB();
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put({
          id: String(id),
          blob,
          mimeType: mimeType || blob.type || "audio/webm",
          ts: Date.now()
        });
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => reject(tx.error);
      });
    } catch (_) {
      return false;
    }
  }

  async function getLocalAudioBlob(id) {
    if (!id) return null;
    try {
      const db = await openMediaDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(String(id));
        req.onsuccess = () => resolve(req.result?.blob || null);
        req.onerror = () => resolve(null);
      });
    } catch (_) {
      return null;
    }
  }

  async function getLocalAudioUrl(id) {
    const key = String(id || "");
    if (!key) return null;
    if (objectUrlCache.has(key)) return objectUrlCache.get(key);
    const blob = await getLocalAudioBlob(key);
    if (!blob || blob.size === 0) return null;
    const url = URL.createObjectURL(blob);
    objectUrlCache.set(key, url);
    return url;
  }

  function pickAudioMimeType() {
    if (typeof MediaRecorder === "undefined") return "";
    const candidates = [
      "audio/webm;codecs=opus",
      "audio/ogg;codecs=opus",
      "audio/mp4",
      "audio/webm"
    ];
    return candidates.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  }

  async function uploadAudioWithRetry(msgId, blob, endpoint = "/api/upload/audio", tries = 3) {
    if (blob) await saveLocalAudio(msgId, blob, blob.type);
    const ext = blob?.type?.includes("mp4") ? "m4a" : blob?.type?.includes("ogg") ? "ogg" : "webm";
    for (let i = 0; i < tries; i++) {
      try {
        const fd = new FormData();
        fd.append("msgId", String(msgId));
        fd.append("kind", "audio");
        fd.append("audio", blob, `${msgId}.${ext}`);
        const res = await fetch(endpoint, { method: "POST", body: fd });
        if (res.ok) {
          const data = await res.json();
          if (data?.url && blob) {
            objectUrlCache.set(String(msgId), data.url);
          }
          return data;
        }
      } catch (_) {}
      await new Promise((r) => setTimeout(r, 600 * (i + 1)));
    }
    return null;
  }

  async function resolvePlayableAudio(msgId, remoteUrl) {
    const key = String(msgId || "");
    if (remoteUrl && /^data:audio\//i.test(remoteUrl)) return remoteUrl;
    if (remoteUrl) {
      try {
        const resp = await fetch(remoteUrl, { method: "GET", cache: "no-store" });
        if (resp.ok) {
          const ct = (resp.headers.get("content-type") || "").toLowerCase();
          if (!ct.includes("text/html")) {
            const blob = await resp.blob();
            if (blob && blob.size > 0) {
              await saveLocalAudio(key, blob, blob.type || ct);
              return remoteUrl;
            }
          }
        }
      } catch (_) {}
    }
    return await getLocalAudioUrl(key);
  }

  async function playAudioMessageSafe(msgId, remoteUrl, audioEl = null) {
    unlockAudioContext();
    const playable = await resolvePlayableAudio(msgId, remoteUrl);
    if (!playable) return false;
    const player = audioEl instanceof HTMLAudioElement ? audioEl : new Audio();
    player.preload = "auto";
    player.dataset.audioId = String(msgId || "");
    if (player.src !== playable) {
      player.src = playable;
    }
    try {
      await player.play();
      return true;
    } catch (_) {
      const localFallback = await getLocalAudioUrl(msgId);
      if (localFallback && localFallback !== playable) {
        player.src = localFallback;
        try {
          await player.play();
          return true;
        } catch (_) {}
      }
      return false;
    }
  }

  window.SanadMediaEngine = {
    pickAudioMimeType,
    saveLocalAudio,
    getLocalAudioBlob,
    getLocalAudioUrl,
    uploadAudioWithRetry,
    resolvePlayableAudio,
    playAudioMessageSafe,
    unlockAudioContext,
    hardenVideoElements
  };

  /* Auto-fallback for broken <audio> elements carrying data-audio-id / data-msg-id */
  document.addEventListener(
    "error",
    async (event) => {
      const target = event.target;
      if (!(target instanceof HTMLAudioElement)) return;
      if (target.dataset.sanadFallbackApplied === "1") return;
      const msgId = target.dataset.audioId || target.dataset.msgId || "";
      if (!msgId) return;
      const localUrl = await getLocalAudioUrl(msgId);
      if (localUrl && target.src !== localUrl) {
        target.dataset.sanadFallbackApplied = "1";
        target.src = localUrl;
        target.load();
        target.play?.().catch(() => {});
      }
    },
    true
  );

  ["pointerdown", "touchstart", "click"].forEach((evt) => {
    document.addEventListener(evt, () => {
      unlockAudioContext();
      hardenVideoElements();
    }, { passive: true });
  });
})();
