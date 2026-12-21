// File: public/sanad-chat-audio-fix.js
"use strict";

(function () {
  const MAX_PEAKS = 36;
  const pendingOutbox = new Map();
  let activeAudioEl = null;
  let activeAudioUrl = "";

  function normalizePeer(v) {
    const s = String(v || "").trim();
    if (/^(grp-|chn-|ROOM-)/.test(s)) return s;
    return s.replace(/\D/g, "").slice(0, 16);
  }

  function normalizeScope(scope, targetId) {
    const id = String(targetId || "").trim();
    if (id.startsWith("chn-")) return "channel";
    if (id.startsWith("grp-")) return "group";
    if (id.startsWith("ROOM-")) return "room";
    const sc = String(scope || "").trim().toLowerCase();
    if (["personal", "group", "channel", "room", "ai"].includes(sc)) return sc;
    return "personal";
  }

  function getAuthHeaders() {
    const headers = {};
    try {
      const token =
        localStorage.getItem("sanad_session_token") ||
        localStorage.getItem("sanadToken") ||
        "";
      const sanadId = normalizePeer(
        localStorage.getItem("sanad_active_code") ||
          localStorage.getItem("sanadId") ||
          ""
      );
      if (token) headers.Authorization = `Bearer ${token}`;
      if (sanadId) headers["x-sanad-id"] = sanadId;
    } catch (_) {}
    return headers;
  }

  function resolveMediaUrl(rawUrl) {
    const u = String(rawUrl || "").trim();
    if (!u) return "";
    if (u.startsWith("data:audio/") || u.startsWith("blob:")) return u;
    if (u.startsWith("/api/uploads/") || u.startsWith("/uploads/")) {
      return `${window.location.origin}${u}`;
    }
    if (/^https?:\/\//i.test(u)) return u;
    return "";
  }

  function isPlayableAudioSrc(src) {
    const u = String(src || "").trim();
    if (!u) return false;
    if (u.startsWith("data:audio/")) return true;
    if (u.startsWith("blob:")) return true;
    if (u.startsWith("/api/uploads/audio/") || u.startsWith("/uploads/audio/")) return true;
    if (u.startsWith("/uploads/")) return true;
    if (/^https?:\/\//i.test(u)) return true;
    return false;
  }

  function extractPeaksFromBuffer(audioBuffer, count = MAX_PEAKS) {
    if (!audioBuffer || typeof audioBuffer.getChannelData !== "function") return [];
    const data = audioBuffer.getChannelData(0);
    if (!data || !data.length) return [];
    const step = Math.max(1, Math.floor(data.length / count));
    const peaks = [];
    for (let i = 0; i < count; i++) {
      let max = 0;
      const start = i * step;
      const end = Math.min(data.length, start + step);
      for (let j = start; j < end; j++) {
        const v = Math.abs(data[j]);
        if (v > max) max = v;
      }
      peaks.push(Math.max(0.12, Math.min(1, Number(max.toFixed(2)))));
    }
    return peaks;
  }

  async function computeAudioPeaks(blobOrUrl) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return [];
      let arrayBuffer = null;
      if (blobOrUrl instanceof Blob) {
        arrayBuffer = await blobOrUrl.arrayBuffer();
      } else if (typeof blobOrUrl === "string" && blobOrUrl) {
        const resolved = resolveMediaUrl(blobOrUrl) || blobOrUrl;
        const resp = await fetch(resolved, { headers: getAuthHeaders() });
        if (!resp.ok) return [];
        arrayBuffer = await resp.arrayBuffer();
      }
      if (!arrayBuffer) return [];
      const ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      const peaks = extractPeaksFromBuffer(decoded, MAX_PEAKS);
      try { ctx.close(); } catch (_) {}
      return peaks;
    } catch (_) {
      return [];
    }
  }

  function renderWaveformInto(container, peaks = []) {
    if (!container) return;
    const bars = Array.isArray(peaks) && peaks.length
      ? peaks
      : [0.25, 0.45, 0.7, 0.4, 0.85, 0.55, 0.35, 0.75, 0.6, 0.3, 0.65, 0.5, 0.8, 0.4, 0.35, 0.6];
    container.innerHTML = "";
    bars.forEach((p) => {
      const bar = document.createElement("span");
      bar.className = "sanad-wave-bar";
      bar.style.height = `${Math.round(Math.max(15, Number(p || 0.3) * 100))}%`;
      container.appendChild(bar);
    });
  }

  async function uploadMediaFile(fileOrBlob, kind, fileName) {
    const isAudio = kind === "audio";
    const endpoint = isAudio ? "/api/upload/audio" : "/api/uploads";
    const defaultName = isAudio ? "voice.webm" : "image.jpg";
    const fd = new FormData();
    fd.append("kind", isAudio ? "audio" : kind || "file");
    fd.append("file", fileOrBlob, fileName || defaultName);

    const resp = await fetch(endpoint, {
      method: "POST",
      headers: getAuthHeaders(),
      body: fd
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok || !data.url) {
      throw new Error(data.error || `upload_failed_${resp.status}`);
    }
    return data;
  }

  function mergeMessagesKeepLocal(serverList = [], localList = []) {
    const map = new Map();
    for (const m of localList) {
      if (m && m.id) map.set(m.id, { ...m });
    }
    for (const m of serverList) {
      if (!m || !m.id) continue;
      const prev = map.get(m.id);
      const serverAudio = m.audioUrl || m.audioDataUrl || "";
      const prevAudio = (prev && (prev.audioUrl || prev.audioDataUrl)) || "";
      const mergedAudio = isPlayableAudioSrc(serverAudio) ? serverAudio : prevAudio;
      map.set(m.id, {
        ...prev,
        ...m,
        audioUrl: mergedAudio,
        mediaUrl: m.mediaUrl || (prev && prev.mediaUrl) || "",
        peaks: (Array.isArray(m.peaks) && m.peaks.length ? m.peaks : prev && prev.peaks) || [],
        pending: false
      });
    }
    const now = Date.now();
    for (const [id, item] of pendingOutbox.entries()) {
      if (now - item.ts > 300000) {
        pendingOutbox.delete(id);
        continue;
      }
      if (!map.has(id)) {
        map.set(id, { ...item.message, pending: true });
      }
    }
    return Array.from(map.values()).sort((a, b) => Number(a.ts || 0) - Number(b.ts || 0));
  }

  async function sendStableMessage({
    from,
    to,
    threadId,
    scope,
    kind,
    fileOrBlob,
    fileName,
    text,
    durationSec,
    onOptimistic,
    onSettled
  }) {
    const cleanFrom = normalizePeer(from);
    const cleanTo = normalizePeer(to || threadId);
    const cleanThread = String(threadId || cleanTo).trim();
    const cleanScope = normalizeScope(scope, cleanThread || cleanTo);
    const id = `m_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const ts = Date.now();

    let localPreviewUrl = "";
    let peaks = [];
    if (fileOrBlob instanceof Blob) {
      localPreviewUrl = URL.createObjectURL(fileOrBlob);
      if (kind === "audio") peaks = await computeAudioPeaks(fileOrBlob);
    }

    const optimisticMsg = {
      id,
      from: cleanFrom,
      to: cleanTo,
      threadId: cleanThread,
      scope: cleanScope,
      kind: kind || (fileOrBlob instanceof Blob ? "audio" : "text"),
      text: text || "",
      mediaUrl: kind === "image" || kind === "media" || kind === "file" ? localPreviewUrl : "",
      mediaName: fileName || "",
      audioUrl: kind === "audio" ? localPreviewUrl : "",
      audioDur: durationSec ? `${durationSec}s` : "",
      peaks,
      status: "⏳",
      pending: true,
      ts
    };

    pendingOutbox.set(id, { ts, message: optimisticMsg, fileOrBlob });
    if (typeof onOptimistic === "function") onOptimistic(optimisticMsg);

    try {
      let uploaded = null;
      if (fileOrBlob instanceof Blob) {
        uploaded = await uploadMediaFile(
          fileOrBlob,
          kind === "audio" ? "audio" : (kind || "file"),
          fileName
        );
      }

      const payload = {
        ...optimisticMsg,
        mediaUrl: kind === "audio" ? "" : (uploaded ? uploaded.url : ""),
        audioUrl: kind === "audio" ? (uploaded ? uploaded.url : "") : "",
        mediaType: uploaded ? uploaded.mimeType : "",
        mediaSize: uploaded ? uploaded.size : 0,
        pending: false
      };

      const resp = await fetch("/api/messages/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getAuthHeaders()
        },
        body: JSON.stringify(payload)
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || `send_failed_${resp.status}`);
      }

      const serverMsg = data.message || payload;
      const finalMsg = {
        ...serverMsg,
        scope: normalizeScope(serverMsg.scope || cleanScope, serverMsg.threadId || cleanThread),
        audioUrl: serverMsg.audioUrl || payload.audioUrl || localPreviewUrl,
        peaks,
        pending: false,
        status: data.deliveredRealtime ? "✓✓" : "✓"
      };
      pendingOutbox.delete(id);
      if (localPreviewUrl) {
        setTimeout(() => { try { URL.revokeObjectURL(localPreviewUrl); } catch (_) {} }, 25000);
      }
      if (typeof onSettled === "function") onSettled(null, finalMsg);
      return finalMsg;
    } catch (err) {
      const failedMsg = { ...optimisticMsg, status: "!", sendError: true, errorReason: err?.message || "send_failed" };
      pendingOutbox.set(id, { ts, message: failedMsg, fileOrBlob });
      if (typeof onSettled === "function") onSettled(err, failedMsg);
      throw err;
    }
  }

  function stopActiveAudio() {
    if (activeAudioEl) {
      try { activeAudioEl.pause(); activeAudioEl.currentTime = 0; } catch (_) {}
      activeAudioEl = null;
      activeAudioUrl = "";
    }
  }

  async function playVoiceMessage(msg, onToast) {
    const rawSrc = (msg && (msg.audioUrl || msg.audioDataUrl || msg.mediaUrl)) || "";
    if (!isPlayableAudioSrc(rawSrc)) {
      if (typeof onToast === "function") onToast("المقطع الصوتي غير متوفر (لا يوجد رابط صالح)");
      return false;
    }

    const src = resolveMediaUrl(rawSrc) || rawSrc;
    if (activeAudioEl && activeAudioUrl === src && !activeAudioEl.paused) {
      stopActiveAudio();
      return true;
    }
    stopActiveAudio();

    try {
      const audio = new Audio(src);
      audio.preload = "auto";
      audio.playsInline = true;
      activeAudioEl = audio;
      activeAudioUrl = src;

      audio.addEventListener("ended", () => {
        if (activeAudioEl === audio) { activeAudioEl = null; activeAudioUrl = ""; }
      });

      await audio.play();
      return true;
    } catch (err) {
      activeAudioEl = null;
      activeAudioUrl = "";
      if (typeof onToast === "function") {
        const msgErr = String(err?.name || err?.message || "");
        if (msgErr.includes("NotAllowed")) onToast("اضغط مرة أخرى لتفعيل التشغيل الصوتي");
        else if (msgErr.includes("NotSupported") || msgErr.includes("MEDIA_ERR_SRC_NOT_SUPPORTED")) {
          onToast("صيغة المقطع الصوتي غير مدعومة على هذا الجهاز");
        } else {
          onToast("تعذر تحميل المقطع الصوتي من الخادم");
        }
      }
      return false;
    }
  }

  window.SanadChatAudioFix = {
    uploadMediaFile,
    computeAudioPeaks,
    renderWaveformInto,
    mergeMessagesKeepLocal,
    sendStableMessage,
    playVoiceMessage,
    stopActiveAudio,
    isPlayableAudioSrc,
    resolveMediaUrl
  };
})();
