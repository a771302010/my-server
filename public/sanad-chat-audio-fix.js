// File: public/sanad-chat-audio-fix.js
"use strict";

(function () {
  const MAX_PEAKS = 36;
  const DB_NAME = "sanad_audio_vault_v1";
  const STORE_NAME = "clips";
  const pendingOutbox = new Map();
  const memoryVault = new Map();
  const audioListeners = new Set();

  let activeAudioEl = null;
  let activeAudioUrl = "";
  let activeMsgId = "";
  let dbPromise = null;
  let presenceTimer = null;
  let lastRemoteSeenAt = 0;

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

  function openVaultDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        if (typeof indexedDB === "undefined") return resolve(null);
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME, { keyPath: "key" });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  async function saveClipToVault(key, blob, mimeType) {
    if (!key || !(blob instanceof Blob)) return;
    const rec = {
      key: String(key),
      blob,
      mimeType: mimeType || blob.type || "audio/webm",
      ts: Date.now()
    };
    memoryVault.set(rec.key, rec);
    const db = await openVaultDb();
    if (!db) return;
    try {
      await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(rec);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    } catch (_) {}
  }

  async function getClipFromVault(key) {
    if (!key) return null;
    const k = String(key);
    if (memoryVault.has(k)) return memoryVault.get(k).blob;
    const db = await openVaultDb();
    if (!db) return null;
    try {
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const req = tx.objectStore(STORE_NAME).get(k);
        req.onsuccess = () => resolve(req.result ? req.result.blob : null);
        req.onerror = () => resolve(null);
      });
    } catch (_) {
      return null;
    }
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

  async function uploadMediaFile(fileOrBlob, kind, fileName, retries = 2) {
    const isAudio = kind === "audio";
    const endpoint = isAudio ? "/api/upload/audio" : "/api/uploads";
    const defaultName = isAudio ? "voice.webm" : "image.jpg";
    let lastErr = null;

    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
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
      } catch (err) {
        lastErr = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        }
      }
    }
    throw lastErr || new Error("upload_failed");
  }

  function formatReceiptStatus(msg) {
    if (!msg) return "✓";
    if (msg.sendError || msg.status === "!") return "!";
    if (msg.pending || msg.status === "⏳") return "⏳";
    if (msg.readAt || msg.seen || msg.status === "✓✓read" || msg.status === "read") return "✓✓ مقروء";
    if (msg.delivered || msg.deliveredRealtime || msg.status === "✓✓") return "✓✓ مستلم";
    return "✓ مرسل";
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
      const merged = {
        ...prev,
        ...m,
        audioUrl: mergedAudio,
        mediaUrl: m.mediaUrl || (prev && prev.mediaUrl) || "",
        peaks: (Array.isArray(m.peaks) && m.peaks.length ? m.peaks : prev && prev.peaks) || [],
        pending: false
      };
      merged.statusText = formatReceiptStatus(merged);
      map.set(m.id, merged);
    }
    const now = Date.now();
    for (const [id, item] of pendingOutbox.entries()) {
      if (now - item.ts > 300000) {
        pendingOutbox.delete(id);
        continue;
      }
      if (!map.has(id)) {
        map.set(id, { ...item.message, pending: true, statusText: formatReceiptStatus(item.message) });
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
      if (kind === "audio") {
        await saveClipToVault(id, fileOrBlob, fileOrBlob.type || "audio/webm");
        peaks = await computeAudioPeaks(fileOrBlob);
      }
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
      statusText: "⏳ جاري الإرسال",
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
        if (kind === "audio" && uploaded?.url) {
          await saveClipToVault(uploaded.url, fileOrBlob, uploaded.mimeType || fileOrBlob.type);
        }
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
        delivered: Boolean(data.deliveredRealtime || serverMsg.delivered),
        status: data.deliveredRealtime ? "✓✓" : "✓"
      };
      finalMsg.statusText = formatReceiptStatus(finalMsg);
      pendingOutbox.delete(id);
      if (localPreviewUrl) {
        setTimeout(() => { try { URL.revokeObjectURL(localPreviewUrl); } catch (_) {} }, 60000);
      }
      if (typeof onSettled === "function") onSettled(null, finalMsg);
      return finalMsg;
    } catch (err) {
      const failedMsg = {
        ...optimisticMsg,
        status: "!",
        statusText: "! إعادة إرسال",
        sendError: true,
        errorReason: err?.message || "send_failed"
      };
      pendingOutbox.set(id, { ts, message: failedMsg, fileOrBlob });
      if (typeof onSettled === "function") onSettled(err, failedMsg);
      throw err;
    }
  }

  async function retryFailedMessage(msgId, callbacks = {}) {
    const item = pendingOutbox.get(msgId);
    if (!item) return null;
    const m = item.message;
    return sendStableMessage({
      from: m.from,
      to: m.to,
      threadId: m.threadId,
      scope: m.scope,
      kind: m.kind,
      fileOrBlob: item.fileOrBlob,
      fileName: m.mediaName,
      text: m.text,
      durationSec: parseInt(m.audioDur, 10) || 0,
      onOptimistic: callbacks.onOptimistic,
      onSettled: callbacks.onSettled
    });
  }

  function emitAudioState(state, msgId = "") {
    for (const fn of audioListeners) {
      try { fn({ state, msgId: msgId || activeMsgId }); } catch (_) {}
    }
  }

  function stopActiveAudio() {
    const prevId = activeMsgId;
    if (activeAudioEl) {
      try { activeAudioEl.pause(); activeAudioEl.currentTime = 0; } catch (_) {}
      activeAudioEl = null;
      activeAudioUrl = "";
      activeMsgId = "";
    }
    if (prevId) emitAudioState("stopped", prevId);
  }

  async function tryPlaySrc(src, msgId) {
    const audio = new Audio(src);
    audio.preload = "auto";
    audio.playsInline = true;
    activeAudioEl = audio;
    activeAudioUrl = src;
    activeMsgId = msgId || "";

    audio.addEventListener("ended", () => {
      if (activeAudioEl === audio) {
        const endedId = activeMsgId;
        activeAudioEl = null;
        activeAudioUrl = "";
        activeMsgId = "";
        emitAudioState("ended", endedId);
      }
    });
    audio.addEventListener("error", () => {
      emitAudioState("error", msgId);
    });

    await audio.play();
    emitAudioState("playing", msgId);
    return true;
  }

  async function playVoiceMessage(msg, onToast) {
    const msgId = String((msg && msg.id) || "");
    const rawSrc = (msg && (msg.audioUrl || msg.audioDataUrl || msg.mediaUrl)) || "";
    const resolved = isPlayableAudioSrc(rawSrc) ? (resolveMediaUrl(rawSrc) || rawSrc) : "";

    if (activeAudioEl && activeMsgId === msgId && !activeAudioEl.paused) {
      stopActiveAudio();
      return true;
    }
    stopActiveAudio();

    if (resolved) {
      try {
        return await tryPlaySrc(resolved, msgId);
      } catch (_) {}

      try {
        const resp = await fetch(resolved, { headers: getAuthHeaders() });
        if (resp.ok) {
          const blob = await resp.blob();
          if (blob && blob.size > 0) {
            await saveClipToVault(rawSrc, blob, blob.type);
            const blobUrl = URL.createObjectURL(blob);
            return await tryPlaySrc(blobUrl, msgId);
          }
        }
      } catch (_) {}
    }

    const vaultedBlob = (await getClipFromVault(rawSrc)) || (await getClipFromVault(msgId));
    if (vaultedBlob && vaultedBlob.size > 0) {
      try {
        const blobUrl = URL.createObjectURL(vaultedBlob);
        return await tryPlaySrc(blobUrl, msgId);
      } catch (_) {}
    }

    if (typeof onToast === "function") {
      onToast("المقطع الصوتي غير متوفر على الخادم أو الجهاز");
    }
    emitAudioState("unavailable", msgId);
    return false;
  }

  async function getRtcConfig(networkProfile = "auto") {
    try {
      const resp = await fetch(`/api/rtc/config?network=${encodeURIComponent(networkProfile)}`, {
        headers: getAuthHeaders()
      });
      if (resp.ok) return await resp.json();
    } catch (_) {}
    return { ok: false, iceServers: [{ urls: "stun:stun.l.google.com:19302" }], turnConfigured: false };
  }

  // جسر الواجهة: لمبة الاتصال + تمييز الأسهم + توحيد تنبيه الصوت
  function syncPresenceLamp(isOnline) {
    const online = Boolean(isOnline);
    document.querySelectorAll("[data-presence-dot], .presence-dot, .online-dot").forEach((dot) => {
      dot.classList.toggle("is-online", online);
      dot.classList.toggle("online", online);
      dot.style.backgroundColor = online ? "#22c55e" : "#94a3b8";
    });
    document.querySelectorAll("[data-presence-label], .presence-text, .peer-status").forEach((el) => {
      const txt = String(el.textContent || "");
      if (txt.includes("غير متصل") || txt.includes("متصل")) {
        el.textContent = online ? "متصل الآن" : txt;
      }
    });
  }

  function applyReceiptVisuals() {
    document.querySelectorAll("[data-msg-status], .msg-status, .receipt-marks").forEach((el) => {
      const raw = String(el.dataset.msgStatus || el.textContent || "").trim();
      el.classList.remove("receipt-sent", "receipt-delivered", "receipt-read");
      if (raw.includes("مقروء") || raw.includes("seen") || raw.includes("read")) {
        el.classList.add("receipt-read");
        el.style.color = "#38bdf8";
      } else if (raw.includes("✓✓")) {
        el.classList.add("receipt-delivered");
        el.style.color = "#cbd5e1";
      } else if (raw.includes("✓")) {
        el.classList.add("receipt-sent");
        el.style.color = "#94a3b8";
      }
    });
  }

  function startUiBridge() {
    if (presenceTimer) return;
    const tick = () => {
      const alive = navigator.onLine && (Date.now() - lastRemoteSeenAt < 180_000 || document.visibilityState === "visible");
      syncPresenceLamp(alive);
      applyReceiptVisuals();
    };
    window.addEventListener("online", tick);
    window.addEventListener("offline", tick);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") lastRemoteSeenAt = Date.now();
      tick();
    });
    presenceTimer = setInterval(tick, 10_000);
    setTimeout(tick, 400);
  }

  if (document.body) startUiBridge();
  else document.addEventListener("DOMContentLoaded", startUiBridge, { once: true });

  window.SanadChatAudioFix = {
    uploadMediaFile,
    computeAudioPeaks,
    renderWaveformInto,
    mergeMessagesKeepLocal,
    sendStableMessage,
    retryFailedMessage,
    playVoiceMessage,
    stopActiveAudio,
    isPlayableAudioSrc,
    resolveMediaUrl,
    getRtcConfig,
    formatReceiptStatus,
    markPeerSeen(ts = Date.now()) {
      lastRemoteSeenAt = Number(ts) || Date.now();
      syncPresenceLamp(true);
    },
    onAudioStateChange(fn) {
      if (typeof fn === "function") audioListeners.add(fn);
      return () => audioListeners.delete(fn);
    }
  };
})();
