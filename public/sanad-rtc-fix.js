// File: public/sanad-rtc-fix.js (compatible with public/client/sanad-rtc-fix.js)
(() => {
  "use strict";

  const API_BASES = ["", "https://my-server-t0s5.onrender.com"];
  const MAX_EVENTS = 250;
  const DEDUP_TTL_MS = 120_000;
  const FETCH_TIMEOUT_MS = 9_000;

  const diag = {
    startedAt: Date.now(),
    iceServersLoaded: [],
    turnConfigured: false,
    lastError: null,
    events: [],
    pendingIce: new Map(), // callId -> RTCIceCandidateInit[]
    pcs: new Set(),
    inflightMsgIds: new Set(),
    sentMsgIds: new Set(),
    remoteAudioTracks: new Map(), // callId/pc -> MediaStream
    remoteVideoTracks: new Map()
  };

  function logEvent(type, detail = {}) {
    const item = { ts: new Date().toISOString(), type, ...detail };
    diag.events.push(item);
    if (diag.events.length > MAX_EVENTS) diag.events.shift();
  }

  function digitsOnly(val) {
    return String(val || "")
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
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

  function getAuthHeaders() {
    const headers = {};
    try {
      const token =
        localStorage.getItem("sanad_session_token") ||
        localStorage.getItem("sanadToken") ||
        "";
      const sanadId = getActiveSanadId();
      if (token) headers.Authorization = `Bearer ${token}`;
      if (sanadId) headers["x-sanad-id"] = sanadId;
    } catch (_) {}
    return headers;
  }

  async function fetchApi(path, init = {}) {
    let lastErr = null;
    const mergedHeaders = {
      ...getAuthHeaders(),
      ...(init.headers || {})
    };

    for (const base of API_BASES) {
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
      } catch (err) {
        if (timer) clearTimeout(timer);
        lastErr = err;
      }
    }
    throw lastErr || new Error("network_error");
  }

  // 1) منع تعديل رسائل الآخرين في الواجهة والمنطق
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

  // 2) منع الرسائل المكررة وإعادة الإرسال التلقائي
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
    try {
      let sent = false;
      let transport = "none";

      if (ws && ws.readyState === WebSocket.OPEN) {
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

  // 3) إصلاح تعليق الشاشة والكيبورد على أندرويد و iOS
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

  if (window.visualViewport) {
    let vvTimer = null;
    window.visualViewport.addEventListener("resize", () => {
      clearTimeout(vvTimer);
      vvTimer = setTimeout(unlockAndroidViewport, 120);
    });
  }
  window.addEventListener("focusout", () => setTimeout(unlockAndroidViewport, 180));
  window.addEventListener("pageshow", unlockAndroidViewport);

  // 4) جلب ICE/TURN وتغليف RTCPeerConnection مع فصل الصوت عن الفيديو وإعادة الاتصال
  async function loadRtcConfig() {
    try {
      const res = await fetchApi("/api/rtc/config", { cache: "no-store" });
      const data = await res.json();
      if (Array.isArray(data?.iceServers) && data.iceServers.length) {
        diag.iceServersLoaded = data.iceServers;
        diag.turnConfigured = Boolean(data.turnConfigured);
        window.__SANAD_ICE_SERVERS__ = data.iceServers;
        logEvent("rtc_config_loaded", {
          count: data.iceServers.length,
          turnConfigured: diag.turnConfigured
        });
      }
    } catch (err) {
      diag.lastError = err?.message || String(err);
      logEvent("rtc_config_error", { error: diag.lastError });
    }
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
    audioEl.play?.().catch(() => {});
  }

  function attachRemoteVideoStream(stream) {
    const remoteVideo = document.querySelector("#remoteVideo, [data-role='remote-video'], video.remote");
    if (!remoteVideo || !stream) return;
    remoteVideo.playsInline = true;
    remoteVideo.setAttribute("playsinline", "");
    remoteVideo.muted = true; // الصوت يُشغّل عبر #remoteAudio لتفادي الصدى وحجب التشغيل التلقائي
    if (remoteVideo.srcObject !== stream) remoteVideo.srcObject = stream;
    remoteVideo.play?.().catch(() => {});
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
        iceTransportPolicy: "all",
        bundlePolicy: "max-bundle",
        rtcpMuxPolicy: "require",
        ...config,
        iceServers
      };

      const pc = new NativePC(mergedConfig);
      diag.pcs.add(pc);

      const audioStream = new MediaStream();
      const videoStream = new MediaStream();
      let restartAttempts = 0;

      const cleanup = () => {
        diag.pcs.delete(pc);
        logEvent("pc_closed", { remaining: diag.pcs.size });
      };

      pc.addEventListener("connectionstatechange", () => {
        logEvent("pc_state", { state: pc.connectionState });
        if (pc.connectionState === "failed" && restartAttempts < 2 && typeof pc.restartIce === "function") {
          restartAttempts += 1;
          try {
            pc.restartIce();
            updateCallBanner("إعادة ضبط اتصال المكالمة...", "warn");
          } catch (_) {}
        }
        if (pc.connectionState === "closed") cleanup();
      });

      pc.addEventListener("iceconnectionstatechange", () => {
        logEvent("ice_state", { state: pc.iceConnectionState });
        if (pc.iceConnectionState === "connected" || pc.iceConnectionState === "completed") {
          updateCallBanner("متصل — الصوت والفيديو نشطان", "ok");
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
          ensureRemoteAudioElement(stream);
        }

        if (track.kind === "video") {
          const stream = ev.streams?.[0] || videoStream;
          if (!ev.streams?.[0] && !videoStream.getTracks().includes(track)) {
            videoStream.addTrack(track);
          }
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

  async function handleIncomingSignal(pc, signal) {
    if (!signal) return;
    const callId = String(signal.callId || "default");
    const action = signal.action;

    if (action === "offer" && signal.sdp && pc) {
      if (pc.signalingState !== "stable" && pc.signalingState !== "have-remote-offer") {
        logEvent("sdp_offer_skipped", { callId, state: pc.signalingState });
        return;
      }
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      await flushBufferedIce(pc, callId);
    } else if ((action === "answer" || action === "accept") && signal.sdp && pc) {
      if (pc.signalingState === "have-local-offer") {
        await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        await flushBufferedIce(pc, callId);
      }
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
    } else if (action === "timeout" || action === "reject" || action === "end") {
      diag.pendingIce.delete(callId);
      updateCallBanner(action === "timeout" ? "لم يتم الرد" : "انتهت المكالمة", "info");
    }
  }

  async function sendSignalSafe(ws, signal) {
    const payload = {
      ...signal,
      action: signal.action === "ice" ? "candidate" : signal.action,
      candidate: signal.candidate || signal.ice
    };
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: "call_signal", signal: payload }));
        return { ok: true, transport: "ws" };
      } catch (_) {}
    }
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
      updateCallBanner("تعذر الوصول لخادم المكالمات — إعادة المحاولة", "error");
      return { ok: false, error: diag.lastError };
    }
  }

  async function pollPendingCallSignals(sanadId = getActiveSanadId()) {
    const id = digitsOnly(sanadId);
    if (!id) return [];
    try {
      const res = await fetchApi(`/api/calls/signals?sanadId=${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      return Array.isArray(data?.signals) ? data.signals : [];
    } catch (_) {
      return [];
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

  window.SanadRtcDiag = {
    canEditMessage,
    enforceEditPermissionsDom,
    unlockAndroidViewport,
    sendMessageSafe,
    handleIncomingSignal,
    sendSignalSafe,
    pollPendingCallSignals,
    attachRemoteVideoStream,
    report() {
      return {
        hasTurn:
          diag.turnConfigured ||
          diag.iceServersLoaded.some((s) =>
            String(Array.isArray(s?.urls) ? s.urls.join(",") : s?.urls || "").includes("turn:")
          ),
        iceServersCount: diag.iceServersLoaded.length,
        lastError: diag.lastError,
        activePeerConnections: diag.pcs.size,
        recentEvents: diag.events.slice(-30)
      };
    }
  };

  unlockAndroidViewport();
  loadRtcConfig();
})();
