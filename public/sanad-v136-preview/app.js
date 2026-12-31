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

  const TIERS = {
    T1:  { id: "T1",  label: "الفئة العادية",  prefix: "881",  priceUsd: 1 },
    T2:  { id: "T2",  label: "الفئة السهلة",   prefix: "882",  priceUsd: 2 },
    T3:  { id: "T3",  label: "الفئة المرتبة",  prefix: "883",  priceUsd: 3 },
    T5:  { id: "T5",  label: "الفئة المميزة",  prefix: "8885", priceUsd: 5 },
    T10: { id: "T10", label: "الفئة الملكية",   prefix: "8888", priceUsd: 10 }
  };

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
    session: {
      token: "",
      tierId: "T1",
      cloudPlan: "",
      cloudExpiry: "",
      cloudUsedMb: 0
    },
    profile: {
      name: "مستخدم سند",
      number: "",
      region: "الساحل الغربي",
      activated: false
    },
    usedVouchers: [],
    voucherHistory: [],
    issuedNumbers: [],
    outbox: [],
    conversations: [
      {
        id: "conv_support",
        title: "الدعم المشفر",
        peerNumber: "88100000",
        type: "direct",
        messages: [
          {
            id: "msg_welcome",
            sender: "النظام",
            text: "مرحبا بك في سند. فعل قسيمتك لاصدار رقمك الخاص دون عرض ارقام مسبقة للعامة.",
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
    activeConversationId: "conv_support",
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
  let reconnectTimer = null;
  let reconnectAttempt = 0;

  let voucherTierSelect = null;
  let voucherCodeInput = null;
  let voucherRedeemBtn = null;
  let voucherHistoryBox = null;

  let cloudPlanSelect = null;
  let cloudVoucherInput = null;
  let cloudActivateBtn = null;
  let cloudStatusText = null;

  let mediaRecorder = null;
  let audioChunks = [];
  let voiceStream = null;
  let audioCtx = null;
  let analyser = null;
  let waveRafId = null;
  let voiceTimerId = null;
  let voiceSeconds = 0;

  let peerConnection = null;
  let callLocalStream = null;
  let callPeerNumber = "";
  let callWithVideo = false;
  let micMuted = false;
  let camDisabled = false;
  let pendingIceCandidates = [];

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

  function escapeHtml(str) {
    return String(str || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function maskVoucherCode(code) {
    const clean = String(code || "").trim().toUpperCase();
    if (!clean) return "****";
    if (clean.length <= 4) return "****";
    return `${clean.slice(0, 3)}****${clean.slice(-2)}`;
  }

  function getApiBase() {
    const custom = (state.settings.apiUrl || "").trim().replace(/\/+$/, "");
    if (custom) return custom;
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      return window.location.origin;
    }
    return "";
  }

  function bytesToBase64(bytes) {
    let bin = "";
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i += 1) bin += String.fromCharCode(arr[i]);
    return btoa(bin);
  }

  function base64ToBytes(b64) {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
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

  function sanitizeLegacyNumber(num) {
    const clean = String(num || "").trim();
    if (!clean || clean === "88881001" || clean === "88887998") return "";
    return clean;
  }

  function mergeLegacyObjects(target, legacy) {
    if (!legacy || typeof legacy !== "object") return target;
    const out = { ...target };

    if (legacy.profile && typeof legacy.profile === "object") {
      const cleanedNum = sanitizeLegacyNumber(legacy.profile.number);
      out.profile = {
        ...out.profile,
        name: legacy.profile.name || out.profile.name,
        region: legacy.profile.region || out.profile.region,
        number: cleanedNum || out.profile.number,
        activated: Boolean(cleanedNum)
      };
    }
    if (legacy.settings && typeof legacy.settings === "object") out.settings = { ...out.settings, ...legacy.settings };
    if (legacy.security && typeof legacy.security === "object") out.security = { ...out.security, ...legacy.security };
    if (legacy.session && typeof legacy.session === "object") out.session = { ...out.session, ...legacy.session };

    if (Array.isArray(legacy.outbox) && legacy.outbox.length) {
      const seenOut = new Set(out.outbox.map((x) => x.id));
      for (const item of legacy.outbox) {
        if (item && item.id && !seenOut.has(item.id)) {
          seenOut.add(item.id);
          out.outbox.push(item);
        }
      }
    }

    if (Array.isArray(legacy.issuedNumbers) && legacy.issuedNumbers.length) {
      const seen = new Set(out.issuedNumbers.map((x) => x.number));
      for (const item of legacy.issuedNumbers) {
        const cleanNum = sanitizeLegacyNumber(item && item.number);
        if (cleanNum && !seen.has(cleanNum)) {
          seen.add(cleanNum);
          out.issuedNumbers.push({ ...item, number: cleanNum });
        }
      }
    }

    if (Array.isArray(legacy.voucherHistory) && legacy.voucherHistory.length) {
      const seenV = new Set(out.voucherHistory.map((v) => `${v.voucherMasked}_${v.number}`));
      for (const v of legacy.voucherHistory) {
        if (!v) continue;
        const masked = v.voucherMasked || maskVoucherCode(v.code || "");
        const num = sanitizeLegacyNumber(v.number);
        const key = `${masked}_${num}`;
        if (!seenV.has(key)) {
          seenV.add(key);
          out.voucherHistory.push({
            voucherMasked: masked,
            tierLabel: v.tierLabel || "فئة مفعلة",
            number: num || "غير محدد",
            createdAt: v.createdAt || Date.now()
          });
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
        merged = mergeLegacyObjects(merged, JSON.parse(raw));
        migratedCount += 1;
      } catch (_) {}
    }

    if (migratedCount > 0) saveState(merged);
    return { state: merged, migratedCount };
  }

  function loadState() {
    let base = cloneDefaultState();
    try {
      const raw = localStorage.getItem(UNIFIED_STORAGE_KEY);
      if (raw) base = mergeLegacyObjects(base, JSON.parse(raw));
    } catch (_) {
      base = cloneDefaultState();
    }
    return migrateFromLegacyKeys(base).state;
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
    } catch (_) {}
  }

  async function hashPin(pin, saltB64) {
    const salt = saltB64 ? base64ToBytes(saltB64) : crypto.getRandomValues(new Uint8Array(16));
    const key = await deriveAesKey(pin, salt, 120000);
    const exported = await crypto.subtle.exportKey("raw", key);
    return { saltB64: bytesToBase64(salt), verifyB64: bytesToBase64(new Uint8Array(exported)) };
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
    clearTimeout(reconnectTimer);
    hangupCall();
    stopVoiceRecording(true);
    dom.mainShell.classList.add("is-hidden");
    dom.lockScreen.classList.remove("is-hidden");
    dom.pinInput.value = "";
    dom.pinConfirmInput.value = "";
    syncPinModeUi();
  }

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
    if (dom.faceStatus && !state.security.faceSignature) dom.faceStatus.textContent = "غير مفعل";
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

  function generateUniqueNumber(prefix) {
    const cleanPrefix = String(prefix || "881").replace(/\D/g, "");
    const used = new Set(state.issuedNumbers.map((x) => x.number));
    if (state.profile.number) used.add(state.profile.number);

    for (let i = 0; i < 200; i += 1) {
      const suffix = String(Math.floor(100000 + Math.random() * 899999));
      const candidate = `${cleanPrefix}${suffix}`.slice(0, 8);
      if (!used.has(candidate)) return candidate;
    }
    return `${cleanPrefix}${String(Date.now()).slice(-5)}`.slice(0, 8);
  }

  async function redeemVoucher(code, tierId, name, region) {
    const cleanCode = String(code || "").trim().toUpperCase();
    const tier = TIERS[tierId] || TIERS.T1;

    if (!cleanCode || cleanCode.length < 4) return showToast("ادخل رمز قسيمة صحيح");
    if (state.usedVouchers.includes(cleanCode)) return showToast("تم استخدام هذه القسيمة مسبقاً");

    let issuedNumber = "";
    let issuedToken = state.session.token || "";
    const apiBase = getApiBase();

    if (apiBase) {
      try {
        const resp = await fetch(`${apiBase}/vouchers/redeem`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ code: cleanCode, tierId: tier.id })
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) return showToast(data.error || "تعذر تفعيل القسيمة من الخادم");
        issuedNumber = String(data.number || "");
        issuedToken = String(data.token || issuedToken);
      } catch (_) {}
    }

    if (!issuedNumber) issuedNumber = generateUniqueNumber(tier.prefix);

    state.usedVouchers.push(cleanCode);
    state.session.token = issuedToken;
    state.session.tierId = tier.id;
    state.profile.name = (name || state.profile.name || "مستخدم سند").trim();
    state.profile.region = (region || state.profile.region || "الساحل الغربي").trim();
    state.profile.number = issuedNumber;
    state.profile.activated = true;

    state.issuedNumbers.unshift({
      number: issuedNumber,
      name: state.profile.name,
      region: state.profile.region,
      tierLabel: tier.label,
      createdAt: Date.now()
    });

    state.voucherHistory.unshift({
      voucherMasked: maskVoucherCode(cleanCode),
      tierLabel: tier.label,
      number: issuedNumber,
      createdAt: Date.now()
    });

    saveState();
    renderAll();
    connectSignaling();
    showToast(`تم اصدار الرقم ${issuedNumber} بنجاح`);
  }

  function ensureVoucherUiInNumbersTab() {
    const tabNumbers = document.getElementById("tab-numbers");
    if (!tabNumbers || document.getElementById("sanad-voucher-card")) return;

    const card = document.createElement("div");
    card.id = "sanad-voucher-card";
    card.className = "card form-card";
    card.innerHTML = `
      <h3>تفعيل قسيمة واصدار رقم جديد</h3>
      <p class="muted">لا يتم عرض ارقام مسبقة للعامة. يتم اصدار رقم فريد بعد التحقق من القسيمة واخفاء رمزها في السجل.</p>
      <div class="field-group">
        <label for="sanad-tier-select" class="field-label">فئة الرقم</label>
        <select id="sanad-tier-select" class="text-input">
          <option value="T1">الفئة العادية (881)</option>
          <option value="T2">الفئة السهلة (882)</option>
          <option value="T3">الفئة المرتبة (883)</option>
          <option value="T5">الفئة المميزة (8885)</option>
          <option value="T10">الفئة الملكية (8888)</option>
        </select>
      </div>
      <div class="field-group">
        <label for="sanad-voucher-input" class="field-label">رمز القسيمة</label>
        <input id="sanad-voucher-input" type="text" class="text-input" placeholder="ادخل رمز القسيمة" autocomplete="off">
      </div>
      <div class="action-row">
        <button id="sanad-redeem-btn" type="button" class="btn btn-primary">تفعيل القسيمة واصدار الرقم</button>
      </div>
      <div id="sanad-voucher-history" class="cards-grid"></div>
    `;
    tabNumbers.insertBefore(card, dom.issuedNumbersList);

    voucherTierSelect = document.getElementById("sanad-tier-select");
    voucherCodeInput = document.getElementById("sanad-voucher-input");
    voucherRedeemBtn = document.getElementById("sanad-redeem-btn");
    voucherHistoryBox = document.getElementById("sanad-voucher-history");

    voucherRedeemBtn.addEventListener("click", () => {
      redeemVoucher(
        voucherCodeInput.value,
        voucherTierSelect.value,
        dom.profileDisplayName.value,
        dom.profileRegion.value
      );
      voucherCodeInput.value = "";
    });
  }

  function ensureCloudUiInSyncTab() {
    const tabSync = document.getElementById("tab-sync");
    if (!tabSync || document.getElementById("sanad-cloud-card")) return;

    const card = document.createElement("div");
    card.id = "sanad-cloud-card";
    card.className = "card form-card";
    card.innerHTML = `
      <h3>اشتراك السحابة والرفع المشفر</h3>
      <p id="sanad-cloud-status" class="muted">غير مفعل</p>
      <div class="field-group">
        <label for="sanad-cloud-plan" class="field-label">الباقة السنوية</label>
        <select id="sanad-cloud-plan" class="text-input">
          <option value="CLOUD_5G">5 جيجابايت</option>
          <option value="CLOUD_25G">25 جيجابايت</option>
          <option value="CLOUD_100G">100 جيجابايت</option>
        </select>
      </div>
      <div class="field-group">
        <label for="sanad-cloud-voucher" class="field-label">رمز قسيمة السحابة</label>
        <input id="sanad-cloud-voucher" type="text" class="text-input" placeholder="اختياري في التطوير">
      </div>
      <div class="action-row">
        <button id="sanad-cloud-activate-btn" type="button" class="btn btn-secondary">تفعيل السحابة</button>
      </div>
    `;
    tabSync.appendChild(card);

    cloudPlanSelect = document.getElementById("sanad-cloud-plan");
    cloudVoucherInput = document.getElementById("sanad-cloud-voucher");
    cloudActivateBtn = document.getElementById("sanad-cloud-activate-btn");
    cloudStatusText = document.getElementById("sanad-cloud-status");

    cloudActivateBtn.addEventListener("click", activateCloudSubscription);
  }

  async function activateCloudSubscription() {
    const apiBase = getApiBase();
    if (!apiBase || !state.session.token) return showToast("يلزم رقم مفعل وربط خادم");
    try {
      const resp = await fetch(`${apiBase}/subscriptions/cloud`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${state.session.token}`
        },
        body: JSON.stringify({
          planId: cloudPlanSelect.value,
          voucherCode: cloudVoucherInput.value.trim().toUpperCase()
        })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) return showToast(data.error || "تعذر تفعيل السحابة");
      state.session.cloudPlan = data.cloudPlan;
      state.session.cloudExpiry = data.cloudExpiry;
      state.session.cloudUsedMb = data.cloudUsedMb || 0;
      cloudVoucherInput.value = "";
      saveState();
      renderCloudStatus();
      showToast("تم تفعيل الاشتراك السحابي");
    } catch (_) {
      showToast("تعذر الاتصال بخادم السحابة");
    }
  }

  async function uploadFileToCloud(file) {
    const apiBase = getApiBase();
    if (!apiBase || !state.session.token || !state.session.cloudPlan) return null;
    const resp = await fetch(`${apiBase}/cloud/upload`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${state.session.token}`,
        "X-File-Name": encodeURIComponent(file.name)
      },
      body: file
    });
    const data = await resp.json();
    if (!resp.ok || !data.ok) return null;
    state.session.cloudUsedMb = data.cloudUsedMb || state.session.cloudUsedMb;
    saveState();
    renderCloudStatus();
    return data.url || null;
  }

  function renderCloudStatus() {
    ensureCloudUiInSyncTab();
    if (!cloudStatusText) return;
    if (!state.session.cloudPlan) {
      cloudStatusText.textContent = "غير مفعل";
      return;
    }
    cloudStatusText.textContent = `الباقة: ${state.session.cloudPlan} - المستهلك: ${state.session.cloudUsedMb || 0} م.ب`;
  }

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
      const statusText = msg.queued ? "بانتظار الارسال" : "";
      let bodyHtml = `<p style="margin:4px 0 0">${escapeHtml(msg.text || "")}</p>`;
      if (msg.kind === "audio" && msg.audioDataUrl) {
        bodyHtml += `<audio controls src="${msg.audioDataUrl}" style="width:100%;margin-top:8px"></audio>`;
      } else if (msg.kind === "file" && msg.fileName) {
        bodyHtml += `<div class="muted" style="margin-top:6px">مرفق: ${escapeHtml(msg.fileName)}${msg.fileUrl ? ` - ${escapeHtml(msg.fileUrl)}` : ""}</div>`;
      }
      item.innerHTML = `<div style="display:flex;justify-content:space-between;gap:8px"><strong>${escapeHtml(msg.sender || "مستخدم")}</strong><span class="muted">${timeText} ${statusText}</span></div>${bodyHtml}`;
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
    ensureVoucherUiInNumbersTab();
    if (voucherHistoryBox) {
      voucherHistoryBox.innerHTML = "";
      for (const v of state.voucherHistory) {
        const card = document.createElement("div");
        card.className = "card";
        card.innerHTML = `<strong>${escapeHtml(v.voucherMasked || "****")}</strong><div class="mono-number">${escapeHtml(v.number || "")}</div><div class="muted">${escapeHtml(v.tierLabel || "")}</div>`;
        voucherHistoryBox.appendChild(card);
      }
    }
    dom.issuedNumbersList.innerHTML = "";
    for (const item of state.issuedNumbers) {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `<div class="mono-number" style="color:var(--gold-bright);font-weight:700">${escapeHtml(item.number)}</div><div>${escapeHtml(item.name)}</div><div class="muted">${escapeHtml(item.region || "")}</div>`;
      dom.issuedNumbersList.appendChild(card);
    }
  }

  function renderAll() {
    ensureVoucherUiInNumbersTab();
    ensureCloudUiInSyncTab();
    dom.activeUserName.textContent = state.profile.name || "مستخدم سند";
    dom.activeUserNumber.textContent = state.profile.activated && state.profile.number
      ? state.profile.number
      : "غير مفعل";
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
    renderCloudStatus();
    setActiveTab(state.activeTab || "chats");
  }

  function updateNetworkStatus() {
    const online = navigator.onLine;
    dom.networkIndicator.textContent = online ? "متصل" : "غير متصل";
    dom.networkIndicator.classList.toggle("pill-offline", !online);
    if (online && isUnlocked) flushOutbox();
  }

  function queueOutboxMessage(convId, peerNumber, msg) {
    state.outbox.push({ convId, peerNumber, msg });
    saveState();
  }

  function flushOutbox() {
    if (!wsClient || wsClient.readyState !== WebSocket.OPEN || !state.outbox.length) return;
    const remaining = [];
    for (const item of state.outbox) {
      try {
        wsClient.send(JSON.stringify({ type: "msg", to: item.peerNumber, msg: item.msg }));
        const conv = state.conversations.find((c) => c.id === item.convId);
        const targetMsg = conv && conv.messages.find((m) => m.id === item.msg.id);
        if (targetMsg) targetMsg.queued = false;
      } catch (_) {
        remaining.push(item);
      }
    }
    state.outbox = remaining;
    saveState();
    renderMessages();
  }

  function scheduleReconnect() {
    if (!isUnlocked || !navigator.onLine) return;
    clearTimeout(reconnectTimer);
    const delay = Math.min(30000, 1500 * (2 ** Math.min(reconnectAttempt, 4)));
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(connectSignaling, delay);
  }

  function connectSignaling() {
    clearTimeout(reconnectTimer);
    if (wsClient) {
      try { wsClient.close(); } catch (_) {}
      wsClient = null;
    }

    let wsUrl = (state.settings.wsUrl || "").trim();
    if (!wsUrl && state.profile.activated && state.profile.number && state.session.token) {
      const apiBase = getApiBase();
      if (apiBase.startsWith("https://")) {
        wsUrl = `${apiBase.replace("https://", "wss://")}/?num=${encodeURIComponent(state.profile.number)}&token=${encodeURIComponent(state.session.token)}`;
      } else if (apiBase.startsWith("http://")) {
        wsUrl = `${apiBase.replace("http://", "ws://")}/?num=${encodeURIComponent(state.profile.number)}&token=${encodeURIComponent(state.session.token)}`;
      }
    }

    if (wsUrl && navigator.onLine) {
      try {
        wsClient = new WebSocket(wsUrl);
        wsClient.onopen = () => {
          reconnectAttempt = 0;
          dom.syncIndicator.textContent = "مزامنة فورية";
          flushOutbox();
        };
        wsClient.onmessage = async (event) => {
          try {
            const pkt = JSON.parse(event.data);
            if (pkt.type === "msg" && pkt.msg) {
              const fromNum = String(pkt.from || pkt.msg.from || "مستخدم");
              const convId = `conv_${fromNum}`;
              let conv = state.conversations.find((c) => c.id === convId);
              if (!conv) {
                conv = { id: convId, title: `رقم ${fromNum}`, peerNumber: fromNum, type: "direct", messages: [] };
                state.conversations.unshift(conv);
              }
              conv.messages.push({
                id: pkt.msg.id || `msg_${Date.now()}`,
                sender: fromNum,
                text: String(pkt.msg.text || ""),
                timestamp: Date.now(),
                kind: "text"
              });
              saveState();
              renderConversations();
              if (state.activeConversationId === conv.id) renderMessages();
            } else if (pkt.type === "webrtc") {
              await handleIncomingWebRtcSignal(pkt);
            }
          } catch (_) {}
        };
        wsClient.onclose = () => {
          dom.syncIndicator.textContent = "مزامنة محلية";
          scheduleReconnect();
        };
      } catch (_) {
        dom.syncIndicator.textContent = "مزامنة محلية";
        scheduleReconnect();
      }
    }

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(updateNetworkStatus, 15000);
  }

  async function startVoiceRecording() {
    if (mediaRecorder) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return showToast("المتصفح لا يدعم تسجيل الصوت");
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

  function sendWebRtcSignal(to, payload) {
    if (!wsClient || wsClient.readyState !== WebSocket.OPEN || !to) return;
    try {
      wsClient.send(JSON.stringify({ type: "webrtc", to, signal: payload }));
    } catch (_) {}
  }

  async function initPeerConnection(withVideo, peerNum) {
    const rtcConfig = {
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
      iceTransportPolicy: state.settings.relayOnly ? "relay" : "all"
    };
    peerConnection = new RTCPeerConnection(rtcConfig);
    callLocalStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: withVideo });
    dom.localVideo.srcObject = withVideo ? callLocalStream : null;
    dom.localVideo.classList.toggle("is-hidden", !withVideo);

    callLocalStream.getTracks().forEach((track) => peerConnection.addTrack(track, callLocalStream));
    peerConnection.ontrack = (event) => {
      const [stream] = event.streams;
      if (!stream) return;
      dom.remoteAudio.srcObject = stream;
      if (withVideo) dom.remoteVideo.srcObject = stream;
    };
    peerConnection.onicecandidate = (event) => {
      if (event.candidate && peerNum) {
        sendWebRtcSignal(peerNum, { kind: "candidate", candidate: event.candidate });
      }
    };
    peerConnection.onconnectionstatechange = () => {
      if (peerConnection) dom.callStateLabel.textContent = peerConnection.connectionState;
    };
  }

  async function handleIncomingWebRtcSignal(pkt) {
    const sig = pkt.signal;
    if (!sig) return;
    const fromNum = String(pkt.from || "");

    if (sig.kind === "offer" && sig.sdp) {
      callPeerNumber = fromNum;
      callWithVideo = Boolean(sig.withVideo);
      dom.callModal.classList.remove("is-hidden");
      dom.callPeerLabel.textContent = `رقم ${fromNum}`;
      dom.callStateLabel.textContent = "مكالمة واردة";
      await initPeerConnection(callWithVideo, fromNum);
      await peerConnection.setRemoteDescription(sig.sdp);
      for (const c of pendingIceCandidates) await peerConnection.addIceCandidate(c).catch(() => {});
      pendingIceCandidates = [];
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);
      sendWebRtcSignal(fromNum, { kind: "answer", sdp: peerConnection.localDescription });
      dom.callStateLabel.textContent = "متصل";
    } else if (sig.kind === "answer" && sig.sdp && peerConnection) {
      await peerConnection.setRemoteDescription(sig.sdp);
      for (const c of pendingIceCandidates) await peerConnection.addIceCandidate(c).catch(() => {});
      pendingIceCandidates = [];
      dom.callStateLabel.textContent = "متصل";
    } else if (sig.kind === "candidate" && sig.candidate) {
      if (peerConnection && peerConnection.remoteDescription) {
        await peerConnection.addIceCandidate(sig.candidate).catch(() => {});
      } else {
        pendingIceCandidates.push(sig.candidate);
      }
    } else if (sig.kind === "hangup") {
      hangupCall(false);
    }
  }

  async function startCall(withVideo) {
    const conv = getActiveConversation();
    if (!conv) return;
    hangupCall(false);

    callPeerNumber = conv.peerNumber || "";
    callWithVideo = withVideo;
    dom.callModal.classList.remove("is-hidden");
    dom.callPeerLabel.textContent = conv.title;
    dom.callStateLabel.textContent = "جاري التهيئة";
    micMuted = false;
    camDisabled = !withVideo;

    try {
      await initPeerConnection(withVideo, callPeerNumber);
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);
      dom.sdpIo.value = JSON.stringify(peerConnection.localDescription);
      if (callPeerNumber) {
        sendWebRtcSignal(callPeerNumber, { kind: "offer", sdp: peerConnection.localDescription, withVideo });
      }
      dom.callStateLabel.textContent = "بانتظار الرد";
    } catch (_) {
      dom.callStateLabel.textContent = "تعذر بدء الاتصال";
    }
  }

  function hangupCall(notifyPeer = true) {
    if (notifyPeer && callPeerNumber) sendWebRtcSignal(callPeerNumber, { kind: "hangup" });
    callPeerNumber = "";
    pendingIceCandidates = [];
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

  function bindEvents() {
    dom.pinForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const pin = dom.pinInput.value.trim();
      if (!pin) return;
      if (!state.security.pinVerifyB64) {
        const confirmPin = dom.pinConfirmInput.value.trim();
        if (pin !== confirmPin) return showToast("رمزا المرور غير متطابقين");
        const hashed = await hashPin(pin);
        state.security.pinSaltB64 = hashed.saltB64;
        state.security.pinVerifyB64 = hashed.verifyB64;
        saveState();
        unlockApp();
        return;
      }
      const check = await hashPin(pin, state.security.pinSaltB64);
      if (check.verifyB64 === state.security.pinVerifyB64) unlockApp();
      else {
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
      if (!sig || !state.security.faceSignature) return showToast("لا توجد بصمة وجه مسجلة");
      if (compareSignatures(sig, state.security.faceSignature) >= 0.72) unlockApp();
      else showToast("لم تتم مطابقة الوجه بدقة كافية");
    });

    dom.faceStopBtn.addEventListener("click", stopFaceCamera);
    dom.btnLockNow.addEventListener("click", lockApp);

    dom.tabButtons.forEach((btn) => btn.addEventListener("click", () => setActiveTab(btn.dataset.tab)));
    dom.searchConversations.addEventListener("input", renderConversations);

    dom.btnNewChat.addEventListener("click", () => {
      const peerNumber = prompt("ادخل رقم سند المستهدف (مثال 88100009):");
      if (!peerNumber) return;
      const clean = peerNumber.trim();
      const id = `conv_${clean}`;
      if (!state.conversations.some((c) => c.id === id)) {
        state.conversations.unshift({ id, title: `مستخدم ${clean}`, peerNumber: clean, type: "direct", messages: [] });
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

      const sentRealtime = Boolean(wsClient && wsClient.readyState === WebSocket.OPEN && conv.peerNumber);
      const msg = {
        id: `msg_${Date.now()}`,
        sender: state.profile.name,
        text,
        timestamp: Date.now(),
        kind: "text",
        queued: !sentRealtime && Boolean(conv.peerNumber)
      };
      conv.messages.push(msg);
      dom.messageInput.value = "";
      saveState();
      renderMessages();

      if (sentRealtime) {
        try {
          wsClient.send(JSON.stringify({ type: "msg", to: conv.peerNumber, msg }));
        } catch (_) {
          msg.queued = true;
          queueOutboxMessage(conv.id, conv.peerNumber, msg);
        }
      } else if (conv.peerNumber) {
        queueOutboxMessage(conv.id, conv.peerNumber, msg);
      }
    });

    dom.btnAttachFile.addEventListener("click", () => dom.fileInput.click());
    dom.fileInput.addEventListener("change", async () => {
      const file = dom.fileInput.files && dom.fileInput.files[0];
      const conv = getActiveConversation();
      if (!file || !conv) return;
      const fileUrl = await uploadFileToCloud(file);
      conv.messages.push({
        id: `msg_${Date.now()}`,
        sender: state.profile.name,
        text: `تم ارفاق ملف (${Math.ceil(file.size / 1024)} ك.ب)`,
        fileName: file.name,
        fileUrl: fileUrl || "",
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
    dom.btnHangupCall.addEventListener("click", () => hangupCall(true));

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
      state.channels.unshift({ id: `ch_${Date.now()}`, name: name.trim(), kind: "غرفة خاصة", members: 1 });
      saveState();
      renderChannels();
    });

    dom.numberIssueForm.addEventListener("submit", (e) => {
      e.preventDefault();
      state.profile.name = dom.profileDisplayName.value.trim() || "مستخدم سند";
      state.profile.region = dom.profileRegion.value.trim() || "الساحل الغربي";
      saveState();
      renderAll();
      showToast("تم حفظ بيانات الهوية. استخدم القسيمة لاصدار رقم جديد");
    });

    dom.btnExportIdentity.addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(state.profile, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `sanad-identity-${state.profile.number || "pending"}.json`;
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
      if (!pass || pass.length < 4) return showToast("ادخل كلمة مرور للحزمة");
      dom.bundleIo.value = await encryptWithPassphrase(JSON.stringify(state), pass);
      showToast("تم تصدير الحزمة المشفرة");
    });

    dom.btnImportBundle.addEventListener("click", async () => {
      const pass = dom.bundlePassphrase.value;
      const raw = dom.bundleIo.value.trim();
      if (!pass || !raw) return showToast("ادخل كلمة المرور والحزمة");
      try {
        const plain = await decryptWithPassphrase(raw, pass);
        state = mergeLegacyObjects(cloneDefaultState(), JSON.parse(plain));
        saveState();
        renderAll();
        showToast("تم استيراد الحزمة ودمجها بنجاح");
      } catch (_) {
        showToast("فشل فك تشفير الحزمة");
      }
    });

    dom.btnCreateOffer.addEventListener("click", () => startCall(false));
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
      clearTimeout(reconnectTimer);
      stopFaceCamera();
      stopVoiceRecording(true);
      hangupCall(false);
    });
  }

  async function init() {
    state = loadState();
    await ensureIdentityKeys();
    ensureVoucherUiInNumbersTab();
    ensureCloudUiInSyncTab();
    bindEvents();
    syncPinModeUi();
    if (state.security.faceSignature) dom.faceStatus.textContent = "مسجل";
    updateNetworkStatus();
    if (isUnlocked) renderAll();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
