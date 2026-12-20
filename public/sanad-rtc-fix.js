// File: public/client/sanad-rtc-fix.js
(() => {
  "use strict";

  const diag = {
    startedAt: Date.now(),
    iceServersLoaded: [],
    wsState: "unknown",
    lastError: null,
    events: [],
    pendingIce: new Map(), // callId -> RTCIceCandidateInit[]
    pcs: new Set()
  };

  function logEvent(type, detail = {}) {
    const item = { ts: new Date().toISOString(), type, ...detail };
    diag.events.push(item);
    if (diag.events.length > 150) diag.events.shift();
    console.debug("[SANAD-RTC]", type, detail);
  }

  // 1) جلب ICE/TURN من الخادم وتخزينها عالمياً
  async function loadRtcConfig() {
    try {
      const res = await fetch("/api/rtc/config", { cache: "no-store" });
      if (!res.ok) throw new Error(`rtc_config_http_${res.status}`);
      const data = await res.json();
      if (Array.isArray(data?.iceServers) && data.iceServers.length) {
        diag.iceServersLoaded = data.iceServers;
        window.__SANAD_ICE_SERVERS__ = data.iceServers;
        logEvent("rtc_config_loaded", { count: data.iceServers.length });
      }
    } catch (err) {
      diag.lastError = err?.message || String(err);
      logEvent("rtc_config_error", { error: diag.lastError });
    }
  }

  // 2) تغليف RTCPeerConnection لمراقبة ICE والفيديو وحفظ المرشحات المؤجلة
  const NativePC = window.RTCPeerConnection;
  if (NativePC && !NativePC.__sanadWrapped) {
    function SanadPeerConnection(config = {}) {
      const mergedConfig = {
        ...config,
        iceServers:
          (Array.isArray(config?.iceServers) && config.iceServers.length
            ? config.iceServers
            : window.__SANAD_ICE_SERVERS__) || [{ urls: "stun:stun.l.google.com:19302" }]
      };
      const pc = new NativePC(mergedConfig);
      diag.pcs.add(pc);

      pc.addEventListener("connectionstatechange", () => {
        logEvent("pc_connection_state", { state: pc.connectionState });
        if (pc.connectionState === "failed") {
          diag.lastError = "webrtc_connection_failed";
          updateCallBanner("فشل ربط الوسائط — تحقق من TURN أو الشبكة", "error");
        }
      });

      pc.addEventListener("iceconnectionstatechange", () => {
        logEvent("ice_state", { state: pc.iceConnectionState });
      });

      pc.addEventListener("track", (ev) => {
        const stream = ev.streams && ev.streams[0];
        logEvent("remote_track", { kind: ev.track?.kind, hasStream: Boolean(stream) });
        const remoteVideo =
          document.querySelector("#remoteVideo, [data-role='remote-video'], video.remote");
        if (remoteVideo && stream) {
          remoteVideo.playsInline = true;
          remoteVideo.muted = false;
          if (remoteVideo.srcObject !== stream) remoteVideo.srcObject = stream;
          remoteVideo.play?.().catch(() => {});
        }
      });

      return pc;
    }
    SanadPeerConnection.prototype = NativePC.prototype;
    SanadPeerConnection.__sanadWrapped = true;
    Object.setPrototypeOf(SanadPeerConnection, NativePC);
    window.RTCPeerConnection = SanadPeerConnection;
  }

  // 3) تحديث شريط حالة المكالمة دون إظهار "تعذر الوصول" عند نجاح الإرسال
  function updateCallBanner(text, level = "info") {
    const el = document.querySelector("#callStatus, [data-role='call-status'], .call-status-text");
    if (!el) return;
    el.textContent = text;
    el.dataset.level = level;
  }

  // 4) معالج موحد لاستقبال إشارات المكالمة (يدعم candidate و ice)
  async function handleIncomingSignal(pc, signal) {
    if (!signal || !pc) return;
    const callId = String(signal.callId || "default");
    const action = signal.action;
    logEvent("signal_in", { action, callId, from: signal.from });

    if (action === "offer" && signal.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      await flushBufferedIce(pc, callId);
    } else if ((action === "answer" || action === "accept") && signal.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
      await flushBufferedIce(pc, callId);
      updateCallBanner("تم الرد — جاري فتح الصوت/الفيديو", "ok");
    } else if ((action === "candidate" || action === "ice") && (signal.candidate || signal.ice)) {
      const cand = signal.candidate || signal.ice;
      if (!pc.remoteDescription || !pc.remoteDescription.type) {
        const list = diag.pendingIce.get(callId) || [];
        list.push(cand);
        diag.pendingIce.set(callId, list);
        logEvent("ice_buffered", { callId, count: list.length });
        return;
      }
      await pc.addIceCandidate(new RTCIceCandidate(cand)).catch((e) => {
        logEvent("ice_add_error", { error: e?.message || String(e) });
      });
    } else if (action === "queued_push") {
      updateCallBanner("الطرف غير متصل حالياً — تم إرسال إشعار الرنين", "warn");
    } else if (action === "timeout" || action === "reject" || action === "end") {
      diag.pendingIce.delete(callId);
    }
  }

  async function flushBufferedIce(pc, callId) {
    const list = diag.pendingIce.get(callId);
    if (!list || !list.length) return;
    diag.pendingIce.delete(callId);
    for (const cand of list) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch (e) {
        logEvent("ice_flush_error", { error: e?.message || String(e) });
      }
    }
    logEvent("ice_flushed", { callId, count: list.length });
  }

  // 5) إرسال آمن للإشارة: WebSocket أولاً ثم HTTP fallback فقط عند فشل النقل
  async function sendSignalSafe(ws, signal) {
    const payload = {
      ...signal,
      action: signal.action === "ice" ? "candidate" : signal.action,
      candidate: signal.candidate || signal.ice
    };
    if (ws && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: "call_signal", signal: payload }));
        logEvent("signal_ws_sent", { action: payload.action, to: payload.to });
        return { ok: true, transport: "ws" };
      } catch (e) {
        logEvent("signal_ws_fail", { error: e?.message || String(e) });
      }
    }
    try {
      const res = await fetch("/api/calls/signal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(`signal_http_${res.status}`);
      const data = await res.json();
      logEvent("signal_http_sent", { action: payload.action, queued: Boolean(data?.queued) });
      return { ok: true, transport: "http", queued: Boolean(data?.queued) };
    } catch (err) {
      diag.lastError = err?.message || String(err);
      updateCallBanner("تعذر الوصول لخادم المكالمات — إعادة المحاولة", "error");
      return { ok: false, error: diag.lastError };
    }
  }

  // 6) واجهة فحص سريعة من Console أو زر التشخيص
  window.SanadRtcDiag = {
    handleIncomingSignal,
    sendSignalSafe,
    report() {
      const states = Array.from(diag.pcs).map((pc) => ({
        connectionState: pc.connectionState,
        iceConnectionState: pc.iceConnectionState,
        signalingState: pc.signalingState
      }));
      return {
        hasTurn: diag.iceServersLoaded.some((s) =>
          String(Array.isArray(s?.urls) ? s.urls.join(",") : s?.urls || "").includes("turn:")
        ),
        iceServersCount: diag.iceServersLoaded.length,
        lastError: diag.lastError,
        peerConnections: states,
        recentEvents: diag.events.slice(-25)
      };
    }
  };

  loadRtcConfig();
})();
