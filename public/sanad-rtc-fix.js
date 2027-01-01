// File: public/sanad-rtc-fix.js (compatible with public/client/sanad-rtc-fix.js)
(() => {
  "use strict";

  const API_BASES = ["", "https://my-server-t0s5.onrender.com"];
  const MAX_EVENTS = 350;
  const DEDUP_TTL_MS = 120_000;
  const SIGNAL_DEDUP_TTL_MS = 60_000;
  const FETCH_TIMEOUT_MS = 9_000;
  const ICE_CACHE_KEY = "sanad_rtc_ice_cache_v1";
  const ICE_CACHE_TTL_MS = 15 * 60 * 1000;
  const SIGNAL_POLL_MS = 1800;
  const PRESENCE_POLL_MS = 8000;

  if (window.__SANAD_RTC_FIX_CLEANUP__ && typeof window.__SANAD_RTC_FIX_CLEANUP__ === "function") {
    try { window.__SANAD_RTC_FIX_CLEANUP__(); } catch (_) {}
  }

  const diag = {
    startedAt: Date.now(),
    iceServersLoaded: [],
    turnConfigured: false,
    iceTransportPolicy: "all",
    lastError: null,
    serverHealthy: null,
    lastHealthCheckAt: 0,
    lastHealthEndpoint: "",
    events: [],
    pendingIce: new Map(),
    pcs: new Set(),
    pcMeta: new WeakMap(),
    sessions: new Map(),
    seenSignals: new Map(),
    inflightMsgIds: new Set(),
    sentMsgIds: new Set(),
    remoteAudioTracks: new Map(),
    remoteVideoTracks: new Map(),
    lastSignalPayload: null,
    lastWs: null,
    presenceMap: new Map(),
    activeCallState: {
      callId: "",
      peerId: "",
      kind: "audio",
      phase: "idle",
      updatedAt: 0
    },
    pollTimer: null,
    presenceTimer: null,
    healthTimer: null,
    lastPollSignalsAt: 0
  };

  function logEvent(type, detail = {}) {
    const item = { ts: new Date().toISOString(), type, ...detail };
    diag.events.push(item);
    if (diag.events.length > MAX_EVENTS) diag.events.shift();
  }

  function digitsOnly(val) {
    return String(val || "")
      .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1776))
      .replace(/\D/g, "");
  }

  function getActiveSanadId() {
    const raw =
      window.__SANAD_ACTIVE_ID__ ||
      localStorage.getItem("sanad_active_code") ||
      localStorage.getItem("sanadCode") ||
      localStorage.getItem("sanad_active_number") ||
      localStorage.getItem("sanadId") ||
      "";
    return digitsOnly(raw);
  }

  function getAuthHeaders(includeAuth = true) {
    const headers = {};
    try {
      const token =
        localStorage.getItem("sanad_session_token") ||
        localStorage.getItem("sanadToken") ||
        "";
      const sanadId = getActiveSanadId();
      if (includeAuth && token) headers.Authorization = `Bearer ${token}`;
      if (sanadId) headers["x-sanad-id"] = sanadId;
    } catch (_) {}
    return headers;
  }

  async function fetchApi(path, init = {}) {
    let lastErr = null;

    for (let i = 0; i < API_BASES.length; i++) {
      const base = API_BASES[i];
      const isSameOrigin = base === "" || base === window.location.origin;
      const mergedHeaders = {
        ...getAuthHeaders(isSameOrigin),
        ...(init.headers || {})
      };
      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;
      try {
        const res = await fetch(base + path, {
          ...init,
          headers: mergedHeaders,
          signal: init.signal || (controller ? controller.signal : undefined)
        });
        if (timer) clearTimeout(timer);
        if (res.ok) return res;
        lastErr = new Error(`http_${res.status}`);
        lastErr.status = res.status;
      } catch (err) {
        if (timer) clearTimeout(timer);
        lastErr = err;
      }
    }
    throw lastErr || new Error("network_error");
  }

  async function fetchApiFallback(paths, init = {}) {
    let lastErr = null;
    for (const p of paths) {
      try {
        return await fetchApi(p, init);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error("all_paths_failed");
  }

  async function probeServerHealth() {
    const endpoints = ["/api/health", "/health", "/api/system/status"];
    for (const ep of endpoints) {
      try {
        const res = await fetchApi(ep, { cache: "no-store" });
        const data = await res.json().catch(() => ({ ok: true }));
        if (data && data.ok !== false) {
          diag.serverHealthy = true;
          diag.lastHealthCheckAt = Date.now();
          diag.lastHealthEndpoint = ep;
          diag.lastError = null;
          window.dispatchEvent(new CustomEvent("sanad:server-health", { detail: { ok: true, endpoint: ep, data } }));
          return { ok: true, endpoint: ep, data };
        }
      } catch (_) {}
    }
    diag.serverHealthy = false;
    diag.lastHealthCheckAt = Date.now();
    window.dispatchEvent(new CustomEvent("sanad:server-health", { detail: { ok: false } }));
    return { ok: false };
  }

  function injectPresenceStyles() {
    if (document.getElementById("sanad-presence-style")) return;
    const style = document.createElement("style");
    style.id = "sanad-presence-style";
    style.textContent = `
      [data-online="true"], .sanad-online-lamp {
        color: #67e8f9;
      }
      .sanad-presence-dot {
        display: inline-block;
        width: 9px;
        height: 9px;
        border-radius: 999px;
        margin-inline-end: 6px;
        vertical-align: middle;
        background: #64748b;
        transition: background 0.25s ease, box-shadow 0.25s ease;
      }
      .sanad-presence-dot.is-online {
        background: #22d3ee;
        box-shadow: 0 0 8px rgba(34, 211, 238, 0.72), 0 0 16px rgba(14, 165, 233, 0.35);
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function canEditMessage(msg, myId = getActiveSanadId()) {
    const me = digitsOnly(myId);
    if (!msg || !me) return false;
    const sender = digitsOnly(msg.from || msg.senderId || "");
    return Boolean(sender && sender === me);
  }

  function enforceEditPermissionsDom() {
    const myId = getActiveSanadId();
    if (!myId) return;
    document.querySelectorAll("[data-msg-from], [data-sender-id]").forEach((el) => {
      const sender = digitsOnly(el.dataset.msgFrom || el.dataset.senderId || "");
      if (sender && sender !== myId) {
        el.dataset.canEdit = "false";
        el.querySelectorAll('[data-action="edit"], .msg-edit-btn, .edit-message-btn').forEach((btn) => {
          btn.disabled = true;
          btn.remove();
        });
      }
    });
  }

  function createMessageId() {
    if (window.crypto?.randomUUID) return "m_" + crypto.randomUUID();
    return "m_" + Date.now() + "_" + Math.random().toString(36).slice(2, 9);
  }

  async function sendMessageSafe(ws, payload, postHttpFn = null) {
    const msg = { ...(payload || {}) };
    const id = String(msg.id || createMessageId());
    msg.id = id;
    if (!msg.ts) msg.ts = Date.now();

    if (diag.inflightMsgIds.has(id) || diag.sentMsgIds.has(id)) {
      logEvent("msg_dedup_blocked", { id });
      return { ok: true, deduped: true, id };
    }

    diag.inflightMsgIds.add(id);
    window.dispatchEvent(new CustomEvent("sanad:message-sending", { detail: { message: msg } }));

    try {
      let sent = false;
      let transport = "none";

      if (ws && ws.readyState === WebSocket.OPEN) {
        diag.lastWs = ws;
        ws.send(JSON.stringify({ type: "new_message", message: msg }));
        sent = true;
        transport = "ws";
      } else if (typeof postHttpFn === "function") {
        const r = await postHttpFn(msg);
        sent = Boolean(r && r.ok !== false);
        transport = "custom_http";
      } else {
        const res = await fetchApi("/api/messages/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(msg)
        });
        sent = res.ok;
        transport = "http";
      }

      if (sent) {
        diag.sentMsgIds.add(id);
        setTimeout(() => diag.sentMsgIds.delete(id), DEDUP_TTL_MS);
        logEvent("msg_sent_once", { id, to: msg.to, transport });
        window.dispatchEvent(new CustomEvent("sanad:message-sent", { detail: { id, message: msg, transport } }));
        return { ok: true, id, transport };
      }
      return { ok: false, id, error: "send_failed" };
    } catch (err) {
      diag.lastError = err?.message || String(err);
      logEvent("msg_send_error", { id, error: diag.lastError });
      return { ok: false, id, error: diag.lastError };
    } finally {
      diag.inflightMsgIds.delete(id);
    }
  }

  function unlockAndroidViewport() {
    const root = document.documentElement;
    const body = document.body;
    if (root) {
      root.classList.remove("modal-open", "overflow-hidden", "no-scroll");
      root.style.overflow = "";
      root.style.touchAction = "pan-y pinch-zoom";
    }
    if (body) {
      body.classList.remove("modal-open", "overflow-hidden", "no-scroll");
      body.style.overflow = "";
      body.style.position = "";
      body.style.touchAction = "pan-y pinch-zoom";
    }
    document.querySelectorAll(".modal-backdrop, .overlay-backdrop, [data-backdrop]").forEach((el) => {
      const style = getComputedStyle(el);
      const isHidden =
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number(style.opacity) === 0;
      if (isHidden) el.style.pointerEvents = "none";
    });
  }

  let vvTimer = null;
  const onVvResize = () => {
    clearTimeout(vvTimer);
    vvTimer = setTimeout(unlockAndroidViewport, 120);
  };
  const onFocusOut = () => setTimeout(unlockAndroidViewport, 180);

  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", onVvResize);
  }
  window.addEventListener("focusout", onFocusOut);
  window.addEventListener("pageshow", unlockAndroidViewport);

  function syncPresenceBadge(peerId, online = true, activity = "idle") {
    injectPresenceStyles();
    const id = digitsOnly(peerId);
    const isOnline = Boolean(online);
    const state = { online: isOnline, activity: activity || "idle", ts: Date.now() };
    if (id) diag.presenceMap.set(id, state);

    document.querySelectorAll("[data-presence-id], .peer-status, #peerStatus").forEach((el) => {
      const targetId = digitsOnly(el.dataset.presenceId || el.dataset.peerId || id);
      if (id && targetId && targetId !== id) return;
      const label = !isOnline
        ? "غير متصل"
        : activity === "recording"
          ? "يسجل صوتاً..."
          : activity === "typing"
            ? "يكتب الآن..."
            : "متصل الآن";
      el.textContent = label;
      el.dataset.online = isOnline ? "true" : "false";
      el.classList.toggle("sanad-online-lamp", isOnline);

      let dot = el.querySelector(".sanad-presence-dot");
      if (!dot) {
        dot = document.createElement("span");
        dot.className = "sanad-presence-dot";
        el.prepend(dot);
      }
      dot.classList.toggle("is-online", isOnline);
    });
  }

  async function refreshPeerPresence(peerId) {
    const id = digitsOnly(peerId);
    if (!id) return null;
    try {
      const res = await fetchApiFallback(
        [
          `/api/presence/status?sanadId=${encodeURIComponent(id)}`,
          `/api/presence?sanadId=${encodeURIComponent(id)}`
        ],
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => null);
      if (data && data.ok) {
        const mapEntry = data.presence && typeof data.presence === "object" ? data.presence[id] : null;
        const online = Boolean(
          data.online ??
          mapEntry?.online ??
          (Array.isArray(data.onlineIds) && data.onlineIds.includes(id)) ??
          (data.presence === "online")
        );
        syncPresenceBadge(id, online, data.activity || mapEntry?.activity || "idle");
        return { online, activity: data.activity || "idle", lastSeen: data.lastSeen || mapEntry?.lastSeen || null };
      }
    } catch (_) {}
    return null;
  }

  function startPresencePolling() {
    if (diag.presenceTimer) return;
    diag.presenceTimer = setInterval(() => {
      if (document.hidden) return;
      const myId = getActiveSanadId();
      if (myId) {
        fetchApiFallback(["/api/presence/update", "/api/presence/ping"], {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sanadId: myId, peerId: myId, mode: "online", platform: "web" })
        }).catch(() => {});
      }
      for (const peerId of diag.presenceMap.keys()) {
        refreshPeerPresence(peerId).catch(() => {});
      }
    }, PRESENCE_POLL_MS);
  }

  function base64ToBlob(b64, mime = "audio/mp4") {
    const clean = String(b64 || "").replace(/^data:[^;]+;base64,/, "");
    const bin = atob(clean);
    const len = bin.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  async function playAudioSafe(source, existingAudioEl = null) {
    if (!source) return { ok: false, reason: "empty_source" };
    const audioEl = existingAudioEl || new Audio();
    audioEl.preload = "auto";
    audioEl.playsInline = true;
    audioEl.muted = false;

    let objectUrl = null;
    try {
      if (source instanceof MediaStream) {
        audioEl.srcObject = source;
      } else if (source instanceof Blob) {
        objectUrl = URL.createObjectURL(source);
        audioEl.src = objectUrl;
      } else if (typeof source === "string") {
        if (source.startsWith("data:audio/") || source.length > 1800) {
          const mimeMatch = /^data:([^;]+);base64,/.exec(source);
          const blob = base64ToBlob(source, mimeMatch?.[1] || "audio/mp4");
          objectUrl = URL.createObjectURL(blob);
          audioEl.src = objectUrl;
        } else {
          const sep = source.includes("?") ? "&" : "?";
          audioEl.src = source.startsWith("blob:") ? source : `${source}${sep}_t=${Date.now()}`;
        }
      }

      await audioEl.play();
      if (objectUrl) {
        audioEl.addEventListener("ended", () => URL.revokeObjectURL(objectUrl), { once: true });
      }
      logEvent("audio_play_ok", { isStream: source instanceof MediaStream });
      return { ok: true, audioEl };
    } catch (err) {
      if (objectUrl) {
        try { URL.revokeObjectURL(objectUrl); } catch (_) {}
      }
      diag.lastError = err?.message || String(err);
      logEvent("audio_play_error", { error: diag.lastError });
      return { ok: false, reason: diag.lastError };
    }
  }

  function attachLiveStreamSafe(mediaEl, streamUrl) {
    if (!mediaEl || !streamUrl) return;
    let retries = 0;
    const reconnect = () => {
      if (retries >= 6) return;
      retries += 1;
      const sep = streamUrl.includes("?") ? "&" : "?";
      mediaEl.src = `${streamUrl}${sep}_r=${Date.now()}`;
      mediaEl.play?.().catch(() => {});
    };
    mediaEl.addEventListener("error", reconnect);
    mediaEl.addEventListener("stalled", () => setTimeout(reconnect, 1200));
    mediaEl.src = streamUrl;
    mediaEl.play?.().catch(() => {});
  }

  function readCachedIce() {
    try {
      const raw = localStorage.getItem(ICE_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed?.ts || Date.now() - parsed.ts > ICE_CACHE_TTL_MS) return null;
      return Array.isArray(parsed.iceServers) && parsed.iceServers.length ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function writeCachedIce(iceServers, turnConfigured, iceTransportPolicy = "all") {
    try {
      localStorage.setItem(ICE_CACHE_KEY, JSON.stringify({
        ts: Date.now(),
        iceServers,
        turnConfigured: Boolean(turnConfigured),
        iceTransportPolicy
      }));
    } catch (_) {}
  }

  async function loadRtcConfig(retries = 2) {
    const cached = readCachedIce();
    if (cached && !diag.iceServersLoaded.length) {
      diag.iceServersLoaded = cached.iceServers;
      diag.turnConfigured = cached.turnConfigured;
      diag.iceTransportPolicy = cached.iceTransportPolicy || "all";
      window.__SANAD_ICE_SERVERS__ = cached.iceServers;
    }

    for (let i = 0; i <= retries; i++) {
      try {
        const res = await fetchApi("/api/rtc/config", { cache: "no-store" });
        const data = await res.json();
        if (Array.isArray(data?.iceServers) && data.iceServers.length) {
          diag.iceServersLoaded = data.iceServers;
          diag.turnConfigured = Boolean(data.turnConfigured);
          diag.iceTransportPolicy = data.iceTransportPolicy || "all";
          diag.serverHealthy = true;
          window.__SANAD_ICE_SERVERS__ = data.iceServers;
          writeCachedIce(data.iceServers, diag.turnConfigured, diag.iceTransportPolicy);
          logEvent("rtc_config_loaded", {
            count: data.iceServers.length,
            turnConfigured: diag.turnConfigured
          });
          return data;
        }
      } catch (err) {
        diag.lastError = err?.message || String(err);
        logEvent("rtc_config_error", { attempt: i + 1, error: diag.lastError });
        if (i < retries) await new Promise((r) => setTimeout(r, 700 * (i + 1)));
      }
    }
    if (!diag.turnConfigured) {
      updateCallBanner("تحذير: خادم TURN غير مضبوط — قد تفشل المكالمات خلف الجوال", "warn");
    }
    return null;
  }

  function ensureRemoteAudioElement(stream) {
    let audioEl = document.querySelector("#remoteAudio, [data-role='remote-audio']");
    if (!audioEl) {
      audioEl = document.createElement("audio");
      audioEl.id = "remoteAudio";
      audioEl.autoplay = true;
      audioEl.playsInline = true;
      audioEl.style.display = "none";
      (document.body || document.documentElement).appendChild(audioEl);
    }
    if (audioEl.srcObject !== stream) audioEl.srcObject = stream;
    audioEl.muted = false;
    audioEl.volume = 1;
    audioEl.play?.().catch(() => {});
  }

  function bindVideoPlayback(videoEl, stream, muted = true) {
    if (!videoEl || !stream) return;
    videoEl.playsInline = true;
    videoEl.setAttribute("playsinline", "");
    videoEl.autoplay = true;
    videoEl.muted = muted;
    if (videoEl.srcObject !== stream) videoEl.srcObject = stream;
    const tryPlay = () => videoEl.play?.().catch(() => {});
    videoEl.addEventListener("loadedmetadata", tryPlay, { once: true });
    tryPlay();
  }

  function attachLocalVideoStream(stream) {
    const localVideo = document.querySelector("#localVideo, [data-role='local-video'], video.local");
    bindVideoPlayback(localVideo, stream, true);
  }

  function attachRemoteVideoStream(stream) {
    const remoteVideo = document.querySelector("#remoteVideo, [data-role='remote-video'], video.remote");
    bindVideoPlayback(remoteVideo, stream, false);
  }

  async function acquireMediaSafe(wantVideo = false) {
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.getUserMedia) return null;
    try {
      const stream = await mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: wantVideo ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } } : false
      });
      if (wantVideo) attachLocalVideoStream(stream);
      return stream;
    } catch (err) {
      if (wantVideo) {
        try {
          const audioOnly = await mediaDevices.getUserMedia({ audio: true, video: false });
          logEvent("media_fallback_audio_only", { error: err?.name || "video_denied" });
          return audioOnly;
        } catch (_) {}
      }
      logEvent("media_acquire_error", { error: err?.name || err?.message || "media_error" });
      return null;
    }
  }

  function registerCallSession({ callId, peerId, kind = "audio", pc = null, localStream = null }) {
    const id = String(callId || "").trim();
    if (!id) return;
    const prev = diag.sessions.get(id) || {};
    diag.sessions.set(id, {
      callId: id,
      peerId: digitsOnly(peerId || prev.peerId || ""),
      kind: kind || prev.kind || "audio",
      pc: pc || prev.pc || null,
      localStream: localStream || prev.localStream || null,
      createdAt: prev.createdAt || Date.now()
    });
  }

  function releaseCallSession(callId, { keepAudioMic = false } = {}) {
    const id = String(callId || "").trim();
    const sess = id ? diag.sessions.get(id) : null;
    if (sess) {
      try {
        if (sess.localStream) {
          sess.localStream.getTracks().forEach((t) => {
            if (keepAudioMic && t.kind === "audio") return;
            try { t.stop(); } catch (_) {}
          });
        }
      } catch (_) {}
      try {
        if (sess.pc && sess.pc.connectionState !== "closed") sess.pc.close();
      } catch (_) {}
      diag.sessions.delete(id);
    }
    if (id) diag.pendingIce.delete(id);
    logEvent("session_released", { callId: id });
  }

  function ensureMediaTracksAlive() {
    for (const [pc, stream] of diag.remoteAudioTracks.entries()) {
      if (pc && pc.connectionState !== "closed" && stream) ensureRemoteAudioElement(stream);
    }
    for (const [pc, stream] of diag.remoteVideoTracks.entries()) {
      if (pc && pc.connectionState !== "closed" && stream) attachRemoteVideoStream(stream);
    }
  }

  const NativePC = window.RTCPeerConnection;
  if (NativePC && !NativePC.__sanadWrapped) {
    function SanadPeerConnection(config = {}) {
      const iceServers =
        (Array.isArray(config?.iceServers) && config.iceServers.length
          ? config.iceServers
          : window.__SANAD_ICE_SERVERS__) || [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:19302" }
        ];

      const mergedConfig = {
        iceTransportPolicy: diag.iceTransportPolicy || "all",
        bundlePolicy: "max-bundle",
        rtcpMuxPolicy: "require",
        ...config,
        iceServers
      };

      const pc = new NativePC(mergedConfig);
      diag.pcs.add(pc);
      const meta = { restartAttempts: 0, lastIceRestartAt: 0 };
      diag.pcMeta.set(pc, meta);

      const audioStream = new MediaStream();
      const videoStream = new MediaStream();

      const cleanup = () => {
        diag.pcs.delete(pc);
        diag.remoteAudioTracks.delete(pc);
        diag.remoteVideoTracks.delete(pc);
        logEvent("pc_closed", { remaining: diag.pcs.size });
      };

      const triggerIceRecovery = (reason) => {
        const now = Date.now();
        if (meta.restartAttempts >= 3 || now - meta.lastIceRestartAt < 2500) return;
        meta.restartAttempts += 1;
        meta.lastIceRestartAt = now;
        diag.activeCallState.phase = "reconnecting";
        updateCallBanner("إعادة تثبيت مسار الصوت والفيديو...", "warn");
        logEvent("pc_ice_recovery", { reason, attempt: meta.restartAttempts });
        try {
          if (typeof pc.restartIce === "function") pc.restartIce();
        } catch (_) {}
        if (diag.lastSignalPayload && ["offer", "answer", "accept"].includes(diag.lastSignalPayload.action)) {
          sendSignalSafe(diag.lastWs, { ...diag.lastSignalPayload, iceRestart: true }, 1).catch(() => {});
        }
      };

      pc.addEventListener("connectionstatechange", () => {
        logEvent("pc_state", { state: pc.connectionState });
        if (pc.connectionState === "connected") {
          meta.restartAttempts = 0;
          diag.activeCallState.phase = "connected";
          ensureMediaTracksAlive();
          updateCallBanner("متصل — الصوت والفيديو نشطان", "ok");
        } else if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
          triggerIceRecovery(pc.connectionState);
        } else if (pc.connectionState === "closed") {
          diag.activeCallState.phase = "ended";
          cleanup();
        }
      });

      pc.addEventListener("iceconnectionstatechange", () => {
        logEvent("ice_state", { state: pc.iceConnectionState });
        if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
          meta.restartAttempts = 0;
          diag.activeCallState.phase = "connected";
          ensureMediaTracksAlive();
          updateCallBanner("متصل — الصوت والفيديو نشطان", "ok");
        } else if (pc.iceConnectionState === "failed") {
          triggerIceRecovery("ice_failed");
        }
      });

      pc.addEventListener("icegatheringstatechange", () => {
        logEvent("ice_gather", { state: pc.iceGatheringState });
      });

      pc.addEventListener("track", (ev) => {
        const track = ev.track;
        if (!track) return;

        if (track.kind === "audio") {
          const stream = ev.streams?.[0] || audioStream;
          if (!ev.streams?.[0] && !audioStream.getTracks().includes(track)) {
            audioStream.addTrack(track);
          }
          diag.remoteAudioTracks.set(pc, stream);
          ensureRemoteAudioElement(stream);
        }

        if (track.kind === "video") {
          const stream = ev.streams?.[0] || videoStream;
          if (!ev.streams?.[0] && !videoStream.getTracks().includes(track)) {
            videoStream.addTrack(track);
          }
          diag.remoteVideoTracks.set(pc, stream);
          attachRemoteVideoStream(stream);
        }
      });

      return pc;
    }
    SanadPeerConnection.prototype = NativePC.prototype;
    SanadPeerConnection.__sanadWrapped = true;
    Object.setPrototypeOf(SanadPeerConnection, NativePC);
    window.RTCPeerConnection = SanadPeerConnection;
  }

  function updateCallBanner(text, level = "info") {
    const el = document.querySelector("#callStatus, [data-role='call-status'], .call-status-text");
    if (!el) return;
    el.textContent = text;
    el.dataset.level = level;
  }

  async function flushBufferedIce(pc, callId) {
    const list = diag.pendingIce.get(callId);
    if (!list?.length) return;
    diag.pendingIce.delete(callId);
    for (const cand of list) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch (err) {
        logEvent("ice_flush_error", { callId, error: err?.message || String(err) });
      }
    }
  }

  function isDuplicateSignal(signal) {
    const action = String(signal?.action || "");
    if (!["offer", "answer", "accept"].includes(action)) return false;
    const key = `${signal.callId || ""}:${action}:${signal.sdp?.type || ""}:${(signal.sdp?.sdp || "").slice(0, 64)}`;
    const now = Date.now();
    for (const [k, ts] of diag.seenSignals.entries()) {
      if (now - ts > SIGNAL_DEDUP_TTL_MS * 2) diag.seenSignals.delete(k);
    }
    const prev = diag.seenSignals.get(key) || 0;
    if (now - prev < SIGNAL_DEDUP_TTL_MS) return true;
    diag.seenSignals.set(key, now);
    return false;
  }

  async function handleIncomingSignal(pc, signal) {
    if (!signal) return;
    const callId = String(signal.callId || "default");
    const action = signal.action;
    if (signal.from) syncPresenceBadge(signal.from, true);

    if (action === "end" || action === "reject" || action === "timeout") {
      releaseCallSession(callId);
      diag.activeCallState = {
        callId,
        peerId: digitsOnly(signal.from || diag.activeCallState.peerId),
        kind: signal.callKind || signal.kind || "audio",
        phase: "ended",
        updatedAt: Date.now()
      };
      updateCallBanner(action === "timeout" ? "لم يتم الرد" : "انتهت المكالمة", "info");
      return;
    }

    if (isDuplicateSignal(signal)) {
      logEvent("signal_dedup_blocked", { callId, action });
      return;
    }

    diag.activeCallState = {
      callId,
      peerId: digitsOnly(signal.from || diag.activeCallState.peerId),
      kind: signal.callKind || signal.kind || "audio",
      phase: "ringing",
      updatedAt: Date.now()
    };

    if (pc) registerCallSession({ callId, peerId: signal.from, kind: signal.callKind || signal.kind || "audio", pc });

    if (action === "offer" && signal.sdp && pc) {
      if (pc.signalingState !== "stable" && pc.signalingState !== "have-remote-offer") {
        logEvent("sdp_offer_skipped", { callId, state: pc.signalingState });
        return;
      }
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      await flushBufferedIce(pc, callId);
      sendSignalSafe(diag.lastWs, { action: "ringing_ack", callId, from: getActiveSanadId(), to: signal.from }, 0).catch(() => {});
    } else if ((action === "answer" || action === "accept") && signal.sdp && pc) {
      if (pc.signalingState === "have-local-offer") {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        await flushBufferedIce(pc, callId);
      }
      diag.activeCallState.phase = "connecting";
      updateCallBanner("تم الرد — جاري فتح الصوت/الفيديو", "ok");
    } else if ((action === "candidate" || action === "ice") && (signal.candidate || signal.ice)) {
      const cand = signal.candidate || signal.ice;
      if (!pc || !pc.remoteDescription?.type) {
        const list = diag.pendingIce.get(callId) || [];
        list.push(cand);
        diag.pendingIce.set(callId, list.slice(-80));
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch (err) {
        logEvent("ice_add_error", { callId, error: err?.message || String(err) });
      }
    } else if (action === "ringing_ack") {
      updateCallBanner("جاري الرنين...", "info");
    } else if (action === "queued_push") {
      updateCallBanner("الطرف غير متصل حالياً — تم إرسال إشعار الرنين", "warn");
    }
  }

  async function sendSignalSafe(ws, signal, retries = 1) {
    const payload = {
      ...signal,
      action: signal.action === "ice" ? "candidate" : signal.action,
      candidate: signal.candidate || signal.ice
    };
    diag.lastSignalPayload = payload;
    if (ws && ws.readyState === WebSocket.OPEN) {
      diag.lastWs = ws;
      try {
        ws.send(JSON.stringify({ type: "call_signal", signal: payload }));
        return { ok: true, transport: "ws" };
      } catch (_) {}
    }

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        const res = await fetchApi("/api/calls/signal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        return { ok: true, transport: "http", queued: Boolean(data?.queued) };
      } catch (err) {
        diag.lastError = err?.message || String(err);
        if (attempt < retries) await new Promise((r) => setTimeout(r, 600));
      }
    }

    updateCallBanner("جاري إعادة المحاولة مع خادم المكالمات...", "warn");
    return { ok: false, error: diag.lastError };
  }

  async function renegotiateCall(pc, { callId, to, kind = "audio", ws = null } = {}) {
    if (!pc || pc.connectionState === "closed") return { ok: false };
    try {
      const offer = await pc.createOffer({ iceRestart: true });
      await pc.setLocalDescription(offer);
      return sendSignalSafe(ws || diag.lastWs, {
        action: "offer",
        callId: callId || diag.activeCallState.callId,
        from: getActiveSanadId(),
        to: digitsOnly(to || diag.activeCallState.peerId),
        kind,
        callKind: kind,
        sdp: pc.localDescription
      }, 1);
    } catch (err) {
      logEvent("renegotiate_error", { error: err?.message || String(err) });
      return { ok: false, error: err?.message || String(err) };
    }
  }

  async function retryCallConnection() {
    await probeServerHealth();
    await loadRtcConfig(2);
    for (const pc of diag.pcs) {
      try {
        if (typeof pc.restartIce === "function") pc.restartIce();
      } catch (_) {}
    }
    ensureMediaTracksAlive();
    if (diag.lastSignalPayload) {
      return sendSignalSafe(diag.lastWs, diag.lastSignalPayload, 1);
    }
    return { ok: diag.serverHealthy === true };
  }

  async function pollPendingCallSignals(sanadId = getActiveSanadId()) {
    const id = digitsOnly(sanadId);
    if (!id) return [];
    try {
      const res = await fetchApi(`/api/calls/signals?sanadId=${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      diag.lastPollSignalsAt = Date.now();
      const signals = Array.isArray(data?.signals) ? data.signals : [];
      if (signals.length && typeof window.onSanadCallSignals === "function") {
        for (const sig of signals) {
          try { window.onSanadCallSignals(sig); } catch (_) {}
        }
      }
      return signals;
    } catch (_) {
      return [];
    }
  }

  function startSignalPolling() {
    if (diag.pollTimer) return;
    diag.pollTimer = setInterval(() => {
      const id = getActiveSanadId();
      if (!id) return;
      const wsOpen = diag.lastWs && diag.lastWs.readyState === WebSocket.OPEN;
      if (!wsOpen || diag.activeCallState.phase === "ringing" || diag.activeCallState.phase === "connecting") {
        pollPendingCallSignals(id).catch(() => {});
      }
    }, SIGNAL_POLL_MS);

    if (!diag.healthTimer) {
      diag.healthTimer = setInterval(() => {
        if (diag.activeCallState.phase === "connected") ensureMediaTracksAlive();
        if (!document.hidden && Date.now() - diag.lastHealthCheckAt > 25000) {
          probeServerHealth().catch(() => {});
        }
      }, 4000);
    }
  }

  const observer = new MutationObserver(() => {
    enforceEditPermissionsDom();
  });

  function startObserver() {
    if (!document.body) return;
    observer.observe(document.body, { childList: true, subtree: true });
    enforceEditPermissionsDom();
  }

  if (document.body) {
    startObserver();
  } else {
    document.addEventListener("DOMContentLoaded", startObserver, { once: true });
  }

  window.__SANAD_RTC_FIX_CLEANUP__ = () => {
    if (diag.pollTimer) clearInterval(diag.pollTimer);
    if (diag.presenceTimer) clearInterval(diag.presenceTimer);
    if (diag.healthTimer) clearInterval(diag.healthTimer);
    observer.disconnect();
    if (window.visualViewport) window.visualViewport.removeEventListener("resize", onVvResize);
    window.removeEventListener("focusout", onFocusOut);
    window.removeEventListener("pageshow", unlockAndroidViewport);
  };

  window.SanadRtcDiag = {
    canEditMessage,
    enforceEditPermissionsDom,
    unlockAndroidViewport,
    syncPresenceBadge,
    refreshPeerPresence,
    probeServerHealth,
    playAudioSafe,
    attachLiveStreamSafe,
    sendMessageSafe,
    registerCallSession,
    releaseCallSession,
    handleIncomingSignal,
    sendSignalSafe,
    renegotiateCall,
    pollPendingCallSignals,
    acquireMediaSafe,
    attachLocalVideoStream,
    attachRemoteVideoStream,
    ensureMediaTracksAlive,
    retryCallConnection,
    report() {
      return {
        serverHealthy: diag.serverHealthy,
        lastHealthEndpoint: diag.lastHealthEndpoint,
        hasTurn:
          diag.turnConfigured ||
          diag.iceServersLoaded.some((s) =>
            String(Array.isArray(s?.urls) ? s.urls.join(",") : s?.urls || "").includes("turn:")
          ),
        iceServersCount: diag.iceServersLoaded.length,
        iceTransportPolicy: diag.iceTransportPolicy,
        activeCallState: diag.activeCallState,
        activeSessionsCount: diag.sessions.size,
        lastError: diag.lastError,
        activePeerConnections: diag.pcs.size,
        remoteAudioStreams: diag.remoteAudioTracks.size,
        remoteVideoStreams: diag.remoteVideoTracks.size,
        trackedPeers: diag.presenceMap.size,
        recentEvents: diag.events.slice(-30)
      };
    }
  };

  injectPresenceStyles();
  unlockAndroidViewport();
  probeServerHealth();
  loadRtcConfig();
  startSignalPolling();
  startPresencePolling();
})();
