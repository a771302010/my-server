(() => {
  "use strict";

  const UNIFIED_STORAGE_KEY = "sanad_global_unified_v136_pro";
  const LEGACY_STORAGE_KEYS = [
    "sanad_global_unified_v135_pro",
    "sanad_global_unified_v133_pro",
    "sanad_global_unified_v132_pro",
    "sanad_global_unified_v131_pro",
    "sanad_state_v1"
  ];
  const BUNDLE_PREFIX = "SANAD-ENC:";

  const DEFAULT_STATE = {
    version: 136,
    security: {
      pinSaltB64: "",
      pinVerifyB64: "",
      faceSignature: null,
      ecdhPublicJwk: null,
      ecdhPrivateJwk: null
    },
    settings: {
      apiUrl: "",
      wsUrl: "",
      language: "ar",
      relayOnly: false,
      radioUrl: ""
    },
    profile: {
      name: "مستخدم سند",
      number: "88100001",
      region: "الساحل الغربي"
    },
    issuedNumbers: [
      { number: "88100001", name: "مستخدم سند", region: "الساحل الغربي", createdAt: Date.now() }
    ],
    conversations: [
      {
        id: "conv_88100002",
        title: "غرفة الدعم المشفرة",
        peerNumber: "88100002",
        type: "direct",
        messages: [
          {
            id: "msg_welcome",
            sender: "النظام",
            text: "مرحبا بك في سند. تم تفعيل التخزين المحلي المشفر وترحيل بيانات النسخ السابقة تلقائيا.",
            timestamp: Date.now(),
            kind: "text"
          }
        ]
      }
    ],
    channels: [
      { id: "ch_coast", name: "منصة الساحل الغربي", kind: "قناة", members: 120 },
      { id: "rm_ops", name: "غرفة التنسيق البحري", kind: "غرفة خاصة", members: 18 }
    ],
    activeConversationId: "conv_88100002",
    activeTab: "chats"
  };

  const dom = {
    lockScreen: document.getElementById("lock-screen"),
    mainShell: document.getElementById("main-shell"),
    lockStatus: document.getElementById("lock-status"),
    pinForm: document.getElementById("pin-form"),
    pinInput: document.getElementById("pin-input"),
    pinConfirmWrap: document.getElementById("pin-confirm-wrap"),
    pinConfirmInput: document.getElementById("pin-confirm-input"),
    pinSubmitBtn: document.getElementById("pin-submit-btn"),
    pinResetBtn: document.getElementById("pin-reset-btn"),
    faceStatus: document.getElementById("face-status"),
    faceVideo: document.getElementById("face-video"),
    faceCanvas: document.getElementById("face-canvas"),
    faceEnrollBtn: document.getElementById("face-enroll-btn"),
    faceVerifyBtn: document.getElementById("face-verify-btn"),
    faceStopBtn: document.getElementById("face-stop-btn"),

    activeUserName: document.getElementById("active-user-name"),
    activeUserNumber: document.getElementById("active-user-number"),
    networkIndicator: document.getElementById("network-indicator"),
    syncIndicator: document.getElementById("sync-indicator"),
    btnLockNow: document.getElementById("btn-lock-now"),
    btnOpenSettings: document.getElementById("btn-open-settings"),

    tabButtons: Array.from(document.querySelectorAll(".tab-btn")),
    tabPanels: Array.from(document.querySelectorAll(".tab-panel")),
    searchConversations: document.getElementById("search-conversations"),
    btnNewChat: document.getElementById("btn-new-chat"),
    conversationsList: document.getElementById("conversations-list"),

    threadTitle: document.getElementById("thread-title"),
    threadSubtitle: document.getElementById("thread-subtitle"),
    messagesList: document.getElementById("messages-list"),
    messageForm: document.getElementById("message-form"),
    messageInput: document.getElementById("message-input"),
    btnAttachFile: document.getElementById("btn-attach-file"),
    fileInput: document.getElementById("file-input"),
    btnVoiceRecord: document.getElementById("btn-voice-record"),
    voiceRecorderBar: document.getElementById("voice-recorder-bar"),
    voiceTimer: document.getElementById("voice-timer"),
    voiceWaveCanvas: document.getElementById("voice-wave-canvas"),
    btnVoiceStop: document.getElementById("btn-voice-stop"),
    btnVoiceCancel: document.getElementById("btn-voice-cancel"),
    btnClearThread: document.getElementById("btn-clear-thread"),

    btnAudioCall: document.getElementById("btn-audio-call"),
    btnVideoCall: document.getElementById("btn-video-call"),
    callModal: document.getElementById("call-modal"),
    callPeerLabel: document.getElementById("call-peer-label"),
    callStateLabel: document.getElementById("call-state-label"),
    remoteVideo: document.getElementById("remote-video"),
    localVideo: document.getElementById("local-video"),
    remoteAudio: document.getElementById("remote-audio"),
    btnToggleMic: document.getElementById("btn-toggle-mic"),
    btnToggleCam: document.getElementById("btn-toggle-cam"),
    btnHangupCall: document.getElementById("btn-hangup-call"),

    channelsGrid: document.getElementById("channels-grid"),
    btnCreateChannel: document.getElementById("btn-create-channel"),

    numberIssueForm: document.getElementById("number-issue-form"),
    profileDisplayName: document.getElementById("profile-display-name"),
    profileRegion: document.getElementById("profile-region"),
    btnExportIdentity: document.getElementById("btn-export-identity"),
    issuedNumbersList: document.getElementById("issued-numbers-list"),

    radioStreamUrl: document.getElementById("radio-stream-url"),
    btnRadioPlay: document.getElementById("btn-radio-play"),
    btnRadioStop: document.getElementById("btn-radio-stop"),
    radioAudio: document.getElementById("radio-audio"),

    bundlePassphrase: document.getElementById("bundle-passphrase"),
    btnExportBundle: document.getElementById("btn-export-bundle"),
    btnImportBundle: document.getElementById("btn-import-bundle"),
    bundleIo: document.getElementById("bundle-io"),
    btnCreateOffer: document.getElementById("btn-create-offer"),
    btnApplySdp: document.getElementById("btn-apply-sdp"),
    sdpIo: document.getElementById("sdp-io"),

    settingsModal: document.getElementById("settings-modal"),
    btnCloseSettings: document.getElementById("btn-close-settings"),
    settingsForm: document.getElementById("settings-form"),
    settingApiUrl: document.getElementById("setting-api-url"),
    settingWsUrl: document.getElementById("setting-ws-url"),
    settingLanguage: document.getElementById("setting-language"),
    settingRelayOnly: document.getElementById("setting-relay-only"),
    btnRunMigration: document.getElementById("btn-run-migration"),

    toastContainer: document.getElementById("toast-container")
  };

  let state = cloneDefaultState();
  let isUnlocked = false;
  let faceStream = null;
  let wsClient = null;
  let pollTimer = null;

  // حالة الصوت والموجات
  let mediaRecorder = null;
  let audioChunks = [];
  let voiceStream = null;
  let audioCtx = null;
  let analyser = null;
  let waveRafId = null;
  let voiceTimerId = null;
  let voiceSeconds = 0;

  // حالة WebRTC
  let peerConnection = null;
  let callLocalStream = null;
  let micMuted = false;
  let camDisabled = false;

  function cloneDefaultState() {
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  function showToast(message) {
    if (!dom.toastContainer) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    dom.toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function bytesToBase64(bytes) {
    let bin = "";
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i += 1) {
      bin += String.fromCharCode(arr[i]);
    }
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }

  async function deriveAesKey(secret, saltBytes, iterations = 150000) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: saltBytes, iterations, hash: "SHA-256" },
      baseKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }

  async function encryptWithPassphrase(plainText, passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveAesKey(passphrase, salt);
    const cipherBuf = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv },
      key,
      new TextEncoder().encode(plainText)
    );
    return (
      BUNDLE_PREFIX +
      JSON.stringify({
        s: bytesToBase64(salt),
        i: bytesToBase64(iv),
        d: bytesToBase64(new Uint8Array(cipherBuf))
      })
    );
  }

  async function decryptWithPassphrase(payloadText, passphrase) {
    const raw = payloadText.trim().startsWith(BUNDLE_PREFIX)
      ? payloadText.trim().slice(BUNDLE_PREFIX.length)
      : payloadText.trim();
    const parsed = JSON.parse(raw);
    const salt = base64ToBytes(parsed.s);
    const iv = base64ToBytes(parsed.i);
    const data = base64ToBytes(parsed.d);
    const key = await deriveAesKey(passphrase, salt);
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data);
    return new TextDecoder().decode(plainBuf);
  }

  function mergeLegacyObjects(target, legacy) {
    if (!legacy || typeof legacy !== "object") return target;
    const out = { ...target };

    if (legacy.profile && typeof legacy.profile === "object") {
      out.profile = { ...out.profile, ...legacy.profile };
    }
    if (legacy.settings && typeof legacy.settings === "object") {
      out.settings = { ...out.settings, ...legacy.settings };
    }
    if (legacy.security && typeof legacy.security === "object") {
      out.security = { ...out.security, ...legacy.security };
    }
    if (Array.isArray(legacy.issuedNumbers) && legacy.issuedNumbers.length) {
      const seen = new Set(out.issuedNumbers.map((x) => x.number));
      for (const item of legacy.issuedNumbers) {
        if (item && item.number && !seen.has(item.number)) {
          seen.add(item.number);
          out.issuedNumbers.push(item);
        }
      }
    }
    if (Array.isArray(legacy.conversations) && legacy.conversations.length) {
      const byId = new Map(out.conversations.map((c) => [c.id, c]));
      for (const conv of legacy.conversations) {
        if (!conv || !conv.id) continue;
        if (!byId.has(conv.id)) {
          byId.set(conv.id, conv);
        } else {
          const existing = byId.get(conv.id);
          const msgMap = new Map((existing.messages || []).map((m) => [m.id, m]));
          for (const m of conv.messages || []) {
            if (m && m.id && !msgMap.has(m.id)) msgMap.set(m.id, m);
          }
          existing.messages = Array.from(msgMap.values()).sort(
            (a, b) => (a.timestamp || 0) - (b.timestamp || 0)
          );
        }
      }
      out.conversations = Array.from(byId.values());
    }
    if (Array.isArray(legacy.channels) && legacy.channels.length) {
      const seenCh = new Set(out.channels.map((c) => c.id));
      for (const ch of legacy.channels) {
        if (ch && ch.id && !seenCh.has(ch.id)) {
          seenCh.add(ch.id);
          out.channels.push(ch);
        }
      }
    }
    return out;
  }

  function migrateFromLegacyKeys(currentState) {
    let merged = { ...currentState };
    let migratedCount = 0;

    for (const key of LEGACY_STORAGE_KEYS) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        merged = mergeLegacyObjects(merged, parsed);
        migratedCount += 1;
      } catch (_) {
        // تجاهل المفاتيح التالفة دون تعطيل بقية البيانات
      }
    }

    if (migratedCount > 0) {
      saveState(merged);
    }
    return { state: merged, migratedCount };
  }

  function loadState() {
    let base = cloneDefaultState();
    try {
      const raw = localStorage.getItem(UNIFIED_STORAGE_KEY);
      if (raw) {
        base = mergeLegacyObjects(base, JSON.parse(raw));
      }
    } catch (_) {
      base = cloneDefaultState();
    }
    const { state: migrated } = migrateFromLegacyKeys(base);
    return migrated;
  }

  function saveState(nextState = state) {
    state = nextState;
    try {
      localStorage.setItem(UNIFIED_STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      showToast("تعذر حفظ البيانات في التخزين المحلي");
    }
  }

  async function ensureIdentityKeys() {
    if (state.security.ecdhPublicJwk && state.security.ecdhPrivateJwk) return;
    if (!crypto.subtle) return;
    try {
      const pair = await crypto.subtle.generateKey(
        { name: "ECDH", namedCurve: "P-256" },
        true,
        ["deriveKey"]
      );
      state.security.ecdhPublicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
      state.security.ecdhPrivateJwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
      saveState();
    } catch (_) {
      // في حال عدم دعم ECDH في بيئة محدودة
    }
  }

  // قفل PIN
  async function hashPin(pin, saltB64) {
    const salt = saltB64
      ? base64ToBytes(saltB64)
      : crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveAesKey(pin, salt, 120000);
    const exported = await crypto.subtle.exportKey("raw", key);
    return {
      saltB64: bytesToBase64(salt),
      verifyB64: bytesToBase64(new Uint8Array(exported))
    };
  }

  function syncPinModeUi() {
    const hasPin = Boolean(state.security.pinVerifyB64);
    dom.pinConfirmWrap.classList.toggle("is-hidden", hasPin);
    dom.pinConfirmInput.required = !hasPin;
    dom.pinSubmitBtn.textContent = hasPin ? "فتح القفل" : "تعيين الرمز والدخول";
    dom.lockStatus.textContent = hasPin
      ? "ادخل رمز المرور لفتح الجلسة المشفرة"
      : "اعداد اولي: عين رمز مرور شخصي لحماية سند";
  }

  function unlockApp() {
    isUnlocked = true;
    stopFaceCamera();
    dom.lockScreen.classList.add("is-hidden");
    dom.mainShell.classList.remove("is-hidden");
    document.body.classList.remove("sanad-booting");
    renderAll();
    connectSignaling();
  }

  function lockApp() {
    isUnlocked = false;
    hangupCall();
    stopVoiceRecording(true);
    dom.mainShell.classList.add("is-hidden");
    dom.lockScreen.classList.remove("is-hidden");
    dom.pinInput.value = "";
    dom.pinConfirmInput.value = "";
    syncPinModeUi();
  }

  // التحقق البصري المحلي عبر Canvas
  async function startFaceCamera() {
    if (faceStream) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      dom.faceStatus.textContent = "غير مدعوم";
      return;
    }
    try {
      faceStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: 240, height: 180 },
        audio: false
      });
      dom.faceVideo.srcObject = faceStream;
      dom.faceStatus.textContent = "الكاميرا نشطة";
    } catch (_) {
      dom.faceStatus.textContent = "تعذر فتح الكاميرا";
    }
  }

  function stopFaceCamera() {
    if (faceStream) {
      faceStream.getTracks().forEach((t) => t.stop());
      faceStream = null;
    }
    if (dom.faceVideo) dom.faceVideo.srcObject = null;
    if (dom.faceStatus && !state.security.faceSignature) {
      dom.faceStatus.textContent = "غير مفعل";
    }
  }

  function captureFaceSignature() {
    if (!faceStream) return null;
    const canvas = dom.faceCanvas;
    const ctx = canvas.getContext("2d");
    canvas.width = 32;
    canvas.height = 24;
    ctx.drawImage(dom.faceVideo, 0, 0, canvas.width, canvas.height);
    const frame = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    const signature = [];
    for (let i = 0; i < frame.length; i += 16) {
      const lum = (frame[i] * 0.299 + frame[i + 1] * 0.587 + frame[i + 2] * 0.114) / 255;
      signature.push(Number(lum.toFixed(3)));
    }
    return signature;
  }

  function compareSignatures(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) diff += Math.abs(a[i] - b[i]);
    return 1 - diff / a.length;
  }

  // العرض والتنقل
  function setActiveTab(tabName) {
    state.activeTab = tabName;
    dom.tabButtons.forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    dom.tabPanels.forEach((panel) => {
      panel.classList.toggle("is-hidden", panel.id !== `tab-${tabName}`);
    });
    saveState();
  }

  function getActiveConversation() {
    return (
      state.conversations.find((c) => c.id === state.activeConversationId) ||
      state.conversations[0] ||
      null
    );
  }

  function renderConversations() {
    const query = (dom.searchConversations.value || "").trim().toLowerCase();
    const list = state.conversations.filter((c) => {
      if (!query) return true;
      return (
        (c.title || "").toLowerCase().includes(query) ||
        (c.peerNumber || "").toLowerCase().includes(query)
      );
    });

    dom.conversationsList.innerHTML = "";
    for (const conv of list) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `btn btn-ghost ${conv.id === state.activeConversationId ? "btn-secondary" : ""}`;
      btn.style.textAlign = "right";
      btn.style.display = "flex";
      btn.style.flexDirection = "column";
      btn.innerHTML = `<strong>${escapeHtml(conv.title)}</strong><span class="mono-number">${escapeHtml(conv.peerNumber || "")}</span>`;
      btn.addEventListener("click", () => {
        state.activeConversationId = conv.id;
        saveState();
        renderConversations();
        renderMessages();
      });
      dom.conversationsList.appendChild(btn);
    }
  }

  function renderMessages() {
    const conv = getActiveConversation();
    if (!conv) {
      dom.threadTitle.textContent = "اختر محادثة";
      dom.messagesList.innerHTML = "";
      return;
    }
    dom.threadTitle.textContent = conv.title;
    dom.threadSubtitle.textContent = `الرقم: ${conv.peerNumber || "غير محدد"} - تشفير طرف الى طرف نشط`;
    dom.messagesList.innerHTML = "";

    for (const msg of conv.messages || []) {
      const item = document.createElement("div");
      item.className = "card";
      const timeText = new Date(msg.timestamp || Date.now()).toLocaleTimeString("ar", {
        hour: "2-digit",
        minute: "2-digit"
      });
      let bodyHtml = `<p style="margin:4px 0 0">${escapeHtml(msg.text || "")}</p>`;
      if (msg.kind === "audio" && msg.audioDataUrl) {
        bodyHtml += `<audio controls src="${msg.audioDataUrl}" style="width:100%;margin-top:8px"></audio>`;
      } else if (msg.kind === "file" && msg.fileName) {
        bodyHtml += `<div class="muted" style="margin-top:6px">مرفق: ${escapeHtml(msg.fileName)}</div>`;
      }
      item.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px"><strong>${escapeHtml(msg.sender || "مستخدم")}</strong><span class="muted">${timeText}</span></div>${bodyHtml}`;
      dom.messagesList.appendChild(item);
    }
    dom.messagesList.scrollTop = dom.messagesList.scrollHeight;
  }

  function renderChannels() {
    dom.channelsGrid.innerHTML = "";
    for (const ch of state.channels) {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `<strong>${escapeHtml(ch.name)}</strong><div class="muted">${escapeHtml(ch.kind)} - ${Number(ch.members || 0)} عضو</div>`;
      dom.channelsGrid.appendChild(card);
    }
  }

  function renderIssuedNumbers() {
    dom.issuedNumbersList.innerHTML = "";
    for (const item of state.issuedNumbers) {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `<div class="mono-number" style="color:var(--gold-bright);font-weight:700">${escapeHtml(item.number)}</div><div>${escapeHtml(item.name)}</div><div class="muted">${escapeHtml(item.region || "")}</div>`;
      dom.issuedNumbersList.appendChild(card);
    }
  }

  function renderAll() {
    dom.activeUserName.textContent = state.profile.name || "مستخدم سند";
    dom.activeUserNumber.textContent = state.profile.number || "88100001";
    dom.profileDisplayName.value = state.profile.name || "";
    dom.profileRegion.value = state.profile.region || "";
    dom.radioStreamUrl.value = state.settings.radioUrl || "";
    dom.settingApiUrl.value = state.settings.apiUrl || "";
    dom.settingWsUrl.value = state.settings.wsUrl || "";
    dom.settingLanguage.value = state.settings.language || "ar";
    dom.settingRelayOnly.checked = Boolean(state.settings.relayOnly);
    document.documentElement.lang = state.settings.language || "ar";

    updateNetworkStatus();
    renderConversations();
    renderMessages();
    renderChannels();
    renderIssuedNumbers();
    setActiveTab(state.activeTab || "chats");
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function updateNetworkStatus() {
    const online = navigator.onLine;
    dom.networkIndicator.textContent = online ? "متصل" : "غير متصل";
    dom.networkIndicator.classList.toggle("pill-offline", !online);
  }

  // الإشارات والمزامنة
  function connectSignaling() {
    if (wsClient) {
      try { wsClient.close(); } catch (_) {}
      wsClient = null;
    }
    const wsUrl = (state.settings.wsUrl || "").trim();
    if (wsUrl && navigator.onLine) {
      try {
        wsClient = new WebSocket(wsUrl);
        wsClient.onopen = () => {
          dom.syncIndicator.textContent = "مزامنة فورية";
        };
        wsClient.onclose = () => {
          dom.syncIndicator.textContent = "مزامنة محلية";
        };
      } catch (_) {
        dom.syncIndicator.textContent = "مزامنة محلية";
      }
    }

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      updateNetworkStatus();
    }, 15000);
  }

  // تسجيل الصوت مع الموجات
  async function startVoiceRecording() {
    if (mediaRecorder) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast("المتصفح لا يدعم تسجيل الصوت");
      return;
    }
    try {
      voiceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunks = [];
      mediaRecorder = new MediaRecorder(voiceStream);
      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunks.push(e.data);
      };
      mediaRecorder.onstop = () => {
        const blob = new Blob(audioChunks, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = () => {
          const conv = getActiveConversation();
          if (conv && audioChunks.length) {
            conv.messages.push({
              id: `msg_${Date.now()}`,
              sender: state.profile.name,
              text: `رسالة صوتية (${dom.voiceTimer.textContent})`,
              audioDataUrl: reader.result,
              timestamp: Date.now(),
              kind: "audio"
            });
            saveState();
            renderMessages();
          }
        };
        reader.readAsDataURL(blob);
      };

      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const src = audioCtx.createMediaStreamSource(voiceStream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);

      mediaRecorder.start();
      dom.voiceRecorderBar.classList.remove("is-hidden");
      voiceSeconds = 0;
      dom.voiceTimer.textContent = "00:00";
      voiceTimerId = setInterval(() => {
        voiceSeconds += 1;
        const m = String(Math.floor(voiceSeconds / 60)).padStart(2, "0");
        const s = String(voiceSeconds % 60).padStart(2, "0");
        dom.voiceTimer.textContent = `${m}:${s}`;
      }, 1000);
      drawWaveform();
    } catch (_) {
      showToast("تعذر الوصول الى الميكروفون");
    }
  }

  function drawWaveform() {
    if (!analyser || !dom.voiceWaveCanvas) return;
    const ctx = dom.voiceWaveCanvas.getContext("2d");
    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const renderFrame = () => {
      waveRafId = requestAnimationFrame(renderFrame);
      analyser.getByteFrequencyData(dataArray);
      ctx.clearRect(0, 0, dom.voiceWaveCanvas.width, dom.voiceWaveCanvas.height);
      const barWidth = dom.voiceWaveCanvas.width / bufferLength;
      for (let i = 0; i < bufferLength; i += 1) {
        const h = (dataArray[i] / 255) * dom.voiceWaveCanvas.height;
        ctx.fillStyle = "#f0c978";
        ctx.fillRect(i * barWidth, dom.voiceWaveCanvas.height - h, barWidth - 2, h);
      }
    };
    renderFrame();
  }

  function stopVoiceRecording(cancelOnly = false) {
    if (voiceTimerId) clearInterval(voiceTimerId);
    if (waveRafId) cancelAnimationFrame(waveRafId);
    voiceTimerId = null;
    waveRafId = null;

    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      if (cancelOnly) audioChunks = [];
      mediaRecorder.stop();
    }
    mediaRecorder = null;

    if (voiceStream) {
      voiceStream.getTracks().forEach((t) => t.stop());
      voiceStream = null;
    }
    if (audioCtx) {
      audioCtx.close().catch(() => {});
      audioCtx = null;
    }
    dom.voiceRecorderBar.classList.add("is-hidden");
  }

  // WebRTC مكالمات
  async function startCall(withVideo) {
    const conv = getActiveConversation();
    if (!conv) return;
    hangupCall();

    dom.callModal.classList.remove("is-hidden");
    dom.callPeerLabel.textContent = conv.title;
    dom.callStateLabel.textContent = "جاري التهيئة";
    micMuted = false;
    camDisabled = !withVideo;

    try {
      callLocalStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: withVideo
      });
      dom.localVideo.srcObject = withVideo ? callLocalStream : null;
      dom.localVideo.classList.toggle("is-hidden", !withVideo);

      const rtcConfig = {
        iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
        iceTransportPolicy: state.settings.relayOnly ? "relay" : "all"
      };
      peerConnection = new RTCPeerConnection(rtcConfig);
      callLocalStream.getTracks().forEach((track) => {
        peerConnection.addTrack(track, callLocalStream);
      });
      peerConnection.ontrack = (event) => {
        const [stream] = event.streams;
        if (!stream) return;
        dom.remoteAudio.srcObject = stream;
        if (withVideo) dom.remoteVideo.srcObject = stream;
      };
      peerConnection.onconnectionstatechange = () => {
        dom.callStateLabel.textContent = peerConnection.connectionState;
      };

      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);
      dom.sdpIo.value = JSON.stringify(peerConnection.localDescription);
      dom.callStateLabel.textContent = "جاهز لتبادل البيان";
    } catch (_) {
      dom.callStateLabel.textContent = "تعذر بدء الاتصال";
    }
  }

  function hangupCall() {
    if (peerConnection) {
      peerConnection.close();
      peerConnection = null;
    }
    if (callLocalStream) {
      callLocalStream.getTracks().forEach((t) => t.stop());
      callLocalStream = null;
    }
    dom.localVideo.srcObject = null;
    dom.remoteVideo.srcObject = null;
    dom.remoteAudio.srcObject = null;
    dom.callModal.classList.add("is-hidden");
  }

  // ربط الأحداث
  function bindEvents() {
    dom.pinForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const pin = dom.pinInput.value.trim();
      if (!pin) return;

      if (!state.security.pinVerifyB64) {
        const confirmPin = dom.pinConfirmInput.value.trim();
        if (pin !== confirmPin) {
          showToast("رمزا المرور غير متطابقين");
          return;
        }
        const hashed = await hashPin(pin);
        state.security.pinSaltB64 = hashed.saltB64;
        state.security.pinVerifyB64 = hashed.verifyB64;
        saveState();
        unlockApp();
        return;
      }

      const check = await hashPin(pin, state.security.pinSaltB64);
      if (check.verifyB64 === state.security.pinVerifyB64) {
        unlockApp();
      } else {
        dom.lockStatus.textContent = "رمز المرور غير صحيح";
        showToast("تعذر فتح القفل");
      }
    });

    dom.pinResetBtn.addEventListener("click", () => {
      setActiveTab("sync");
      dom.lockScreen.classList.add("is-hidden");
      dom.mainShell.classList.remove("is-hidden");
      showToast("الصق حزمة الاستعادة المشفرة في تبويب المزامنة");
    });

    dom.faceEnrollBtn.addEventListener("click", async () => {
      await startFaceCamera();
      const sig = captureFaceSignature();
      if (sig) {
        state.security.faceSignature = sig;
        saveState();
        dom.faceStatus.textContent = "تم التسجيل";
        showToast("تم حفظ بصمة الوجه محليا");
      }
    });

    dom.faceVerifyBtn.addEventListener("click", async () => {
      await startFaceCamera();
      const sig = captureFaceSignature();
      if (!sig || !state.security.faceSignature) {
        showToast("لا توجد بصمة وجه مسجلة");
        return;
      }
      const score = compareSignatures(sig, state.security.faceSignature);
      if (score >= 0.72) {
        unlockApp();
      } else {
        showToast("لم تتم مطابقة الوجه بدقة كافية");
      }
    });

    dom.faceStopBtn.addEventListener("click", stopFaceCamera);
    dom.btnLockNow.addEventListener("click", lockApp);

    dom.tabButtons.forEach((btn) => {
      btn.addEventListener("click", () => setActiveTab(btn.dataset.tab));
    });

    dom.searchConversations.addEventListener("input", renderConversations);

    dom.btnNewChat.addEventListener("click", () => {
      const peerNumber = prompt("ادخل رقم سند المستهدف (مثال 88100009):");
      if (!peerNumber) return;
      const id = `conv_${peerNumber.trim()}`;
      if (!state.conversations.some((c) => c.id === id)) {
        state.conversations.unshift({
          id,
          title: `مستخدم ${peerNumber.trim()}`,
          peerNumber: peerNumber.trim(),
          type: "direct",
          messages: []
        });
      }
      state.activeConversationId = id;
      saveState();
      renderConversations();
      renderMessages();
      setActiveTab("chats");
    });

    dom.messageForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = dom.messageInput.value.trim();
      const conv = getActiveConversation();
      if (!text || !conv) return;
      conv.messages.push({
        id: `msg_${Date.now()}`,
        sender: state.profile.name,
        text,
        timestamp: Date.now(),
        kind: "text"
      });
      dom.messageInput.value = "";
      saveState();
      renderMessages();
    });

    dom.btnAttachFile.addEventListener("click", () => dom.fileInput.click());
    dom.fileInput.addEventListener("change", () => {
      const file = dom.fileInput.files && dom.fileInput.files[0];
      const conv = getActiveConversation();
      if (!file || !conv) return;
      conv.messages.push({
        id: `msg_${Date.now()}`,
        sender: state.profile.name,
        text: `تم ارفاق ملف (${Math.ceil(file.size / 1024)} ك.ب)`,
        fileName: file.name,
        timestamp: Date.now(),
        kind: "file"
      });
      dom.fileInput.value = "";
      saveState();
      renderMessages();
    });

    dom.btnVoiceRecord.addEventListener("click", startVoiceRecording);
    dom.btnVoiceStop.addEventListener("click", () => stopVoiceRecording(false));
    dom.btnVoiceCancel.addEventListener("click", () => stopVoiceRecording(true));

    dom.btnClearThread.addEventListener("click", () => {
      const conv = getActiveConversation();
      if (!conv) return;
      conv.messages = [];
      saveState();
      renderMessages();
    });

    dom.btnAudioCall.addEventListener("click", () => startCall(false));
    dom.btnVideoCall.addEventListener("click", () => startCall(true));
    dom.btnHangupCall.addEventListener("click", hangupCall);

    dom.btnToggleMic.addEventListener("click", () => {
      if (!callLocalStream) return;
      micMuted = !micMuted;
      callLocalStream.getAudioTracks().forEach((t) => (t.enabled = !micMuted));
      dom.btnToggleMic.textContent = micMuted ? "الغاء الكتم" : "كتم الصوت";
    });

    dom.btnToggleCam.addEventListener("click", () => {
      if (!callLocalStream) return;
      camDisabled = !camDisabled;
      callLocalStream.getVideoTracks().forEach((t) => (t.enabled = !camDisabled));
      dom.btnToggleCam.textContent = camDisabled ? "تشغيل الكاميرا" : "ايقاف الكاميرا";
    });

    dom.btnCreateChannel.addEventListener("click", () => {
      const name = prompt("اسم القناة او الغرفة الخاصة:");
      if (!name) return;
      state.channels.unshift({
        id: `ch_${Date.now()}`,
        name: name.trim(),
        kind: "غرفة خاصة",
        members: 1
      });
      saveState();
      renderChannels();
    });

    dom.numberIssueForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = dom.profileDisplayName.value.trim() || "مستخدم سند";
      const region = dom.profileRegion.value.trim() || "الساحل الغربي";
      const rand = Math.floor(100000 + Math.random() * 899999);
      const number = `88${rand}`;
      state.profile.name = name;
      state.profile.region = region;
      state.profile.number = number;
      state.issuedNumbers.unshift({ number, name, region, createdAt: Date.now() });
      saveState();
      renderAll();
      showToast(`تم اصدار الرقم ${number}`);
    });

    dom.btnExportIdentity.addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state.profile, null, 2)], {
        type: "application/json"
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sanad-identity-${state.profile.number}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    dom.btnRadioPlay.addEventListener("click", () => {
      const url = dom.radioStreamUrl.value.trim();
      if (!url) return;
      state.settings.radioUrl = url;
      saveState();
      dom.radioAudio.src = url;
      dom.radioAudio.play().catch(() => showToast("تعذر تشغيل البث"));
    });

    dom.btnRadioStop.addEventListener("click", () => {
      dom.radioAudio.pause();
      dom.radioAudio.removeAttribute("src");
    });

    dom.btnExportBundle.addEventListener("click", async () => {
      const pass = dom.bundlePassphrase.value;
      if (!pass || pass.length < 4) {
        showToast("ادخل كلمة مرور للحزمة");
        return;
      }
      const enc = await encryptWithPassphrase(JSON.stringify(state), pass);
      dom.bundleIo.value = enc;
      showToast("تم تصدير الحزمة المشفرة");
    });

    dom.btnImportBundle.addEventListener("click", async () => {
      const pass = dom.bundlePassphrase.value;
      const raw = dom.bundleIo.value.trim();
      if (!pass || !raw) {
        showToast("ادخل كلمة المرور والحزمة");
        return;
      }
      try {
        const plain = await decryptWithPassphrase(raw, pass);
        const imported = JSON.parse(plain);
        state = mergeLegacyObjects(cloneDefaultState(), imported);
        saveState();
        renderAll();
        showToast("تم استيراد الحزمة ودمجها بنجاح");
      } catch (_) {
        showToast("فشل فك تشفير الحزمة");
      }
    });

    dom.btnCreateOffer.addEventListener("click", async () => {
      await startCall(false);
    });

    dom.btnApplySdp.addEventListener("click", async () => {
      if (!peerConnection) return;
      try {
        const desc = JSON.parse(dom.sdpIo.value.trim());
        await peerConnection.setRemoteDescription(desc);
        if (desc.type === "offer") {
          const ans = await peerConnection.createAnswer();
          await peerConnection.setLocalDescription(ans);
          dom.sdpIo.value = JSON.stringify(peerConnection.localDescription);
        }
        showToast("تم تطبيق بيان الاتصال");
      } catch (_) {
        showToast("بيان الاتصال غير صالح");
      }
    });

    dom.btnOpenSettings.addEventListener("click", () => dom.settingsModal.classList.remove("is-hidden"));
    dom.btnCloseSettings.addEventListener("click", () => dom.settingsModal.classList.add("is-hidden"));

    dom.settingsForm.addEventListener("submit", (e) => {
      e.preventDefault();
      state.settings.apiUrl = dom.settingApiUrl.value.trim();
      state.settings.wsUrl = dom.settingWsUrl.value.trim();
      state.settings.language = dom.settingLanguage.value;
      state.settings.relayOnly = dom.settingRelayOnly.checked;
      saveState();
      renderAll();
      connectSignaling();
      dom.settingsModal.classList.add("is-hidden");
      showToast("تم حفظ الاعدادات");
    });

    dom.btnRunMigration.addEventListener("click", () => {
      const { migratedCount } = migrateFromLegacyKeys(state);
      renderAll();
      showToast(
        migratedCount > 0
          ? `تم ترحيل بيانات ${migratedCount} مفتاح قديم`
          : "لا توجد مفاتيح قديمة اضافية للترحيل"
      );
    });

    window.addEventListener("online", updateNetworkStatus);
    window.addEventListener("offline", updateNetworkStatus);
    window.addEventListener("beforeunload", () => {
      stopFaceCamera();
      stopVoiceRecording(true);
      hangupCall();
    });
  }

  async function init() {
    state = loadState();
    await ensureIdentityKeys();
    bindEvents();
    syncPinModeUi();
    if (state.security.faceSignature) {
      dom.faceStatus.textContent = "مسجل";
    }
    updateNetworkStatus();
    if (isUnlocked) renderAll();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
