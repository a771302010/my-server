// File: public/sanad-chat-audio-fix.js
"use strict";

(function () {
  const MAX_PEAKS = 36;
  const pendingOutbox = new Map();

  function normalizePeer(v) {
    const s = String(v || "").trim();
    if (/^(grp-|chn-|ROOM-)/.test(s)) return s;
    return s.replace(/\D/g, "").slice(0, 16);
  }

  function isPlayableAudioSrc(src) {
    const u = String(src || "").trim();
    if (!u) return false;
    if (u.startsWith("data:audio/")) return true;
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
        const resp = await fetch(blobOrUrl);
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
      bar.style.height = `${Math.round(Math.max(15, p * 100))}%`;
      container.appendChild(bar);
    });
  }

  async function uploadMediaFile(fileOrBlob, kind, fileName) {
    const fd = new FormData();
    fd.append("kind", kind);
    fd.append("file", fileOrBlob, fileName || (kind === "audio" ? "voice.webm" : "image.jpg"));
    const resp = await fetch("/api/uploads", { method: "POST", body: fd });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data.ok || !data.url) {
      throw new Error(data.error || "upload_failed");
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
      map.set(m.id, {
        ...prev,
        ...m,
        audioUrl: m.audioUrl || (prev && prev.audioUrl) || "",
        mediaUrl: m.mediaUrl || (prev && prev.mediaUrl) || "",
        peaks: (Array.isArray(m.peaks) && m.peaks.length ? m.peaks : prev && prev.peaks) || [],
        pending: false
      });
    }
    const now = Date.now();
    for (const [id, item] of pendingOutbox.entries()) {
      if (now - item.ts > 120000) {
        pendingOutbox.delete(id);
        continue;
      }
      if (!map.has(id)) {
        map.set(id, { ...item.message, pending: true });
      }
    }
    return Array.from(map.values()).sort((a, b) => Number(a.ts || 0) - Number(b.ts || 0));
  }

  async function sendStableMessage({ from, to, threadId, scope, kind, fileOrBlob, fileName, text, durationSec, onOptimistic, onSettled }) {
    const cleanFrom = normalizePeer(from);
    const cleanTo = normalizePeer(to || threadId);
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
      threadId: threadId || cleanTo,
      scope: scope || "personal",
      kind: kind || "text",
      text: text || "",
      mediaUrl: kind === "image" || kind === "media" ? localPreviewUrl : "",
      mediaName: fileName || "",
      audioUrl: kind === "audio" ? localPreviewUrl : "",
      audioDur: durationSec ? `${durationSec}s` : "",
      peaks,
      status: "⏳",
      pending: true,
      ts
    };

    pendingOutbox.set(id, { ts, message: optimisticMsg });
    if (typeof onOptimistic === "function") onOptimistic(optimisticMsg);

    try {
      let uploaded = null;
      if (fileOrBlob instanceof Blob) {
        uploaded = await uploadMediaFile(fileOrBlob, kind === "audio" ? "audio" : "image", fileName);
      }

      const payload = {
        ...optimisticMsg,
        mediaUrl: kind === "image" || kind === "media" ? (uploaded ? uploaded.url : "") : "",
        audioUrl: kind === "audio" ? (uploaded ? uploaded.url : "") : "",
        mediaType: uploaded ? uploaded.mimeType : "",
        mediaSize: uploaded ? uploaded.size : 0,
        pending: false
      };

      const resp = await fetch("/api/messages/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "send_failed");
      }

      const finalMsg = { ...(data.message || payload), peaks, pending: false, status: data.deliveredRealtime ? "✓✓" : "✓" };
      pendingOutbox.delete(id);
      if (localPreviewUrl) {
        setTimeout(() => { try { URL.revokeObjectURL(localPreviewUrl); } catch (_) {} }, 15000);
      }
      if (typeof onSettled === "function") onSettled(null, finalMsg);
      return finalMsg;
    } catch (err) {
      const failedMsg = { ...optimisticMsg, status: "!", sendError: true };
      pendingOutbox.set(id, { ts, message: failedMsg });
      if (typeof onSettled === "function") onSettled(err, failedMsg);
      throw err;
    }
  }

  async function playVoiceMessage(msg, onToast) {
    const src = (msg && (msg.audioUrl || msg.audioDataUrl)) || "";
    if (!isPlayableAudioSrc(src)) {
      if (typeof onToast === "function") onToast("المقطع الصوتي غير متوفر");
      return false;
    }
    try {
      const audio = new Audio(src);
      audio.preload = "auto";
      await audio.play();
      return true;
    } catch (_) {
      if (typeof onToast === "function") onToast("المقطع الصوتي غير متوفر");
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
    isPlayableAudioSrc
  };
})();
