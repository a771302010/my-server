(() => {
  "use strict";

  const UNIFIED_STORAGE_KEY = "sanad_global_unified_v136_pro";
  const EPOCH_STORAGE_KEY = "sanad_server_epoch_v136";
  const GREETING_STORAGE_KEY = "sanad_new_year_greeting_v1";
  const LEGACY_STORAGE_KEYS = [
    "sanad_global_unified_v135_pro",
    "sanad_global_unified_v133_pro",
    "sanad_global_unified_v132_pro",
    "sanad_global_unified_v131_pro",
    "sanad_state_v1"
  ];
  const BUNDLE_PREFIX = "SANAD-ENC:";
  const RTL_LANGS = new Set(["ar", "fa", "ku", "ur"]);

  const RESERVED_ADMIN_NUMBERS = new Set([
    "88888888",
    "88880001",
    "88880007",
    "88880008",
    "88889999"
  ]);
  const BLOCKED_LEGACY_NUMBERS = new Set([
    "88881001",
    "88887998",
    ...RESERVED_ADMIN_NUMBERS
  ]);

  const TIERS = {
    T1:  { id: "T1",  label: "الفئة العادية",  prefix: "881",  priceUsd: 1 },
    T2:  { id: "T2",  label: "الفئة السهلة",   prefix: "882",  priceUsd: 2 },
    T3:  { id: "T3",  label: "الفئة المرتبة",  prefix: "883",  priceUsd: 3 },
    T5:  { id: "T5",  label: "الفئة المميزة",  prefix: "8885", priceUsd: 5 },
    T10: { id: "T10", label: "الفئة الملكية",   prefix: "8888", priceUsd: 10 }
  };

  const DEFAULT_STATE = {
    version: 136,
    serverEpoch: "",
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
      themeMode: "auto",
      relayOnly: false,
      radioUrl: "",
      presenceMode: "online",
      shareReceipts: true,
      ringtone: true,
      autoUpdate: true,
      autoCollapseTabs: true,
      stealthAiDefault: true,
      disappearingTtl: 0
    },
    session: {
      token: "",
      tierId: "T1",
      numbers: [],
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
    aiQuota: null,
    aiHistory: [],
    orders: [],
    usedVouchers: [],
    voucherHistory: [],
    issuedNumbers: [],
    outbox: [],
    contacts: [
      { id: "cnt_support", name: "الدعم المشفر", number: "88100000", region: "سند", favorite: true, blocked: false }
    ],
    stories: [
      { id: "st_welcome", author: "سند", text: "مرحباً بك في سند — تشفير طرفي وحالات سريعة", createdAt: Date.now() }
    ],
    conversations: [
      {
        id: "conv_support",
        title: "الدعم المشفر",
        peerNumber: "88100000",
        type: "direct",
        unread: 0,
        secret: false,
        messages: [
          {
            id: "msg_welcome",
            sender: "النظام",
            text: "مرحباً بك في سند. فعّل قسيمتك لإصدار رقمك الخاص دون عرض أرقام مسبقة للعامة.",
            timestamp: Date.now(),
            kind: "text",
            status: "read"
          }
        ]
      }
    ],
    channels: [
      { id: "ch_coast", name: "منصة الساحل الغربي", kind: "قناة", members: 120 },
      { id: "rm_ops", name: "غرفة التنسيق البحري", kind: "غرفة خاصة", members: 18 }
    ],
    activeConversationId: "conv_support",
    activeTab: "chats",
    chatFilter: "all"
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
    btnOpenContacts: document.getElementById("btn-open-contacts"),
    btnLockNow: document.getElementById("btn-lock-now"),
    btnOpenSettings: document.getElementById("btn-open-settings"),
    btnShareApp: document.getElementById("btn-share-app"),

    storiesStrip: document.getElementById("stories-strip"),
    storiesList: document.getElementById("stories-list"),
    btnAddStory: document.getElementById("btn-add-story"),

    tabButtons: Array.from(document.querySelectorAll(".tab-btn, .dock-btn")),
    tabPanels: Array.from(document.querySelectorAll(".tab-panel")),
    searchConversations: document.getElementById("search-conversations"),
    chatFilterButtons: Array.from(document.querySelectorAll("[data-chat-filter]")),
    btnNewChat: document.getElementById("btn-new-chat"),
    conversationsList: document.getElementById("conversations-list"),

    contactsList: document.getElementById("contacts-list"),
    searchContacts: document.getElementById("search-contacts"),
    btnAddContact: document.getElementById("btn-add-contact"),
    btnSyncContacts: document.getElementById("btn-sync-contacts"),

    threadTitle: document.getElementById("thread-title"),
    threadSubtitle: document.getElementById("thread-subtitle"),
    chatTranslateLang: document.getElementById("chat-translate-lang"),
    btnStealthAiBar: document.getElementById("btn-stealth-ai-bar"),
    stealthAiCopilot: document.getElementById("stealth-ai-copilot"),
    messagesList: document.getElementById("messages-list"),
    attachmentsPreviewBar: document.getElementById("attachments-preview-bar"),
    attachmentsCountLabel: document.getElementById("attachments-count-label"),
    attachmentsThumbs: document.getElementById("attachments-thumbs"),
    btnClearAttachments: document.getElementById("btn-clear-attachments"),
    replyPreviewBar: document.getElementById("reply-preview-bar"),
    replyAuthorLabel: document.getElementById("reply-author-label"),
    replySnippetLabel: document.getElementById("reply-snippet-label"),
    btnCancelReply: document.getElementById("btn-cancel-reply"),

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
    btnGroupCall: document.getElementById("btn-group-call"),
    callModal: document.getElementById("call-modal"),
    callPeerLabel: document.getElementById("call-peer-label"),
    callDurationLabel: document.getElementById("call-duration-label"),
    callStateLabel: document.getElementById("call-state-label"),
    remoteVideo: document.getElementById("remote-video"),
    localVideo: document.getElementById("local-video"),
    remoteAudio: document.getElementById("remote-audio"),
    incomingCallControls: document.getElementById("incoming-call-controls"),
    btnAcceptCall: document.getElementById("btn-accept-call"),
    btnRejectCall: document.getElementById("btn-reject-call"),
    btnToggleMic: document.getElementById("btn-toggle-mic"),
    btnToggleCam: document.getElementById("btn-toggle-cam"),
    btnSwitchCam: document.getElementById("btn-switch-cam"),
    btnToggleSpeaker: document.getElementById("btn-toggle-speaker"),
    btnHangupCall: document.getElementById("btn-hangup-call"),

    channelsGrid: document.getElementById("channels-grid"),
    btnCreateChannel: document.getElementById("btn-create-channel"),
    btnCreateClosedRoom: document.getElementById("btn-create-closed-room"),
    btnCreateGroupCall: document.getElementById("btn-create-group-call"),

    numberIssueForm: document.getElementById("number-issue-form"),
    profileDisplayName: document.getElementById("profile-display-name"),
    profileRegion: document.getElementById("profile-region"),
    btnExportIdentity: document.getElementById("btn-export-identity"),
    issuedNumbersList: document.getElementById("issued-numbers-list"),

    aiQuotaBadge: document.getElementById("ai-quota-badge"),
    aiChatLog: document.getElementById("ai-chat-log"),
    aiChatForm: document.getElementById("ai-chat-form"),
    aiPromptInput: document.getElementById("ai-prompt-input"),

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
    settingThemeMode: document.getElementById("setting-theme-mode"),
    settingLanguage: document.getElementById("setting-language"),
    settingRelayOnly: document.getElementById("setting-relay-only"),
    settingStealthMode: document.getElementById("setting-stealth-mode"),
    settingReadReceipts: document.getElementById("setting-read-receipts"),
    settingStealthAiDefault: document.getElementById("setting-stealth-ai-default"),
    settingDisappearingTtl: document.getElementById("setting-disappearing-ttl"),
    btnRunMigration: document.getElementById("btn-run-migration"),

    oneTimeActivationForm: document.getElementById("one-time-activation-form"),
    activationVoucherCode: document.getElementById("activation-voucher-code"),
    btnSwitchActiveNumber: document.getElementById("btn-switch-active-number"),

    toastContainer: document.getElementById("toast-container")
  };

  let state = cloneDefaultState();
  let isUnlocked = false;
  let serverReachable = false;
  let faceStream = null;
  let wsClient = null;
  let pollTimer = null;
  let heartbeatTimer = null;
  let reconnectTimer = null;
  let expirySweepTimer = null;
  let reconnectAttempt = 0;

  let pendingAttachments = [];
  let replyTarget = null;

  let presenceSelect = null;
  let shareReceiptsCheckbox = null;

  let voucherTierSelect = null;
  let voucherCodeInput = null;
  let voucherRedeemBtn = null;
  let voucherHistoryBox = null;
  let walletSwitcherBox = null;

  let orderTypeSelect = null;
  let orderItemSelect = null;
  let orderEmailInput = null;
  let orderIdInput = null;
  let orderProofInput = null;
  let orderStatusBox = null;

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
  let speakerBoost = false;
  let cameraFacing = "user";
  let pendingIncomingSignal = null;
  let callDurationTimer = null;
  let callSeconds = 0;
  let pendingIceCandidates = [];
  let rtcIceServers = [{ urls: "stun:stun.l.google.com:19302" }];

  const peerPresenceCache = new Map();
  const activityIdleTimers = new Map();
  let lastTypingSentAt = 0;
  let activePlayingMediaId = "";
  const tabId = `tab_${Math.random().toString(36).slice(2, 10)}`;

  function cloneDefaultState() {
    return JSON.parse(JSON.stringify(DEFAULT_STATE));
  }

  function cleanNumber(raw) {
    return String(raw || "")
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
      .replace(/[^\d]/g, "");
  }

  function isReservedAdminNumber(num) {
    return RESERVED_ADMIN_NUMBERS.has(cleanNumber(num));
  }

  function sanitizeLegacyNumber(num) {
    const clean = cleanNumber(num);
    if (!clean || BLOCKED_LEGACY_NUMBERS.has(clean)) return "";
    return clean;
  }

  function isSafeMediaUrl(url) {
    const raw = String(url || "").trim();
    if (!raw) return false;
    return /^(https?:\/\/|blob:|data:audio\/)/i.test(raw);
  }

  function showToast(message) {
    if (window.SanadCore?.showToast) {
      window.SanadCore.showToast(message);
      return;
    }
    if (!dom.toastContainer) return;
    const el = document.createElement("div");
    el.className = "toast";
    el.textContent = message;
    dom.toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function applyThemeAndDirection() {
    const lang = state.settings.language || "ar";
    const dir = RTL_LANGS.has(lang) ? "rtl" : "ltr";
    const mode = state.settings.themeMode || "auto";
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
    document.documentElement.setAttribute("data-theme", mode);
    if (document.body) document.body.setAttribute("data-theme", mode);
    try { localStorage.setItem("sanad_theme_mode", mode); } catch (_) {}
  }

  function sweepExpiredMessages() {
    const now = Date.now();
    let changed = false;
    for (const conv of state.conversations || []) {
      const before = (conv.messages || []).length;
      conv.messages = (conv.messages || []).filter((m) => !m.expiresAt || Number(m.expiresAt) > now);
      if (conv.messages.length !== before) changed = true;
    }
    if (changed) {
      saveState();
      renderMessages();
    }
  }

  function maybeShowNewYearGreeting() {
    const now = new Date();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    const year = now.getFullYear();
    if (month !== 1 || day > 3) return;
    const key = `${year}-new-year-greeting`;
    try {
      if (localStorage.getItem(GREETING_STORAGE_KEY) === key) return;
      localStorage.setItem(GREETING_STORAGE_KEY, key);
    } catch (_) {}
    showToast(`كل عام وأنتم بخير بمناسبة العام الجديد ${year} — تهانينا من أسرة سند`);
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
    if (!clean || clean.length <= 4) return "****";
    return `${clean.slice(0, 3)}****${clean.slice(-2)}`;
  }

  function getApiBase() {
    const origin = (window.location.protocol === "http:" || window.location.protocol === "https:")
      ? window.location.origin
      : "";
    const custom = (state.settings.apiUrl || window.SanadCore?.state?.apiUrl || "").trim().replace(/\/+$/, "");
    if (custom) {
      // إذا كان الرابط المخصص يختلف عن الأصل الحالي على Render بسبب خطأ قديم، نُفضّل الأصل الحالي إذا طابق المضيف
      if (origin && custom.includes("onrender.com") && !custom.startsWith(origin)) {
        return origin;
      }
      return custom;
    }
    return origin;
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
    const baseKey = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveKey"]);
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
    const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plainText));
    return BUNDLE_PREFIX + JSON.stringify({ s: bytesToBase64(salt), i: bytesToBase64(iv), d: bytesToBase64(new Uint8Array(cipherBuf)) });
  }

  async function decryptWithPassphrase(payloadText, passphrase) {
    const raw = payloadText.trim().startsWith(BUNDLE_PREFIX) ? payloadText.trim().slice(BUNDLE_PREFIX.length) : payloadText.trim();
    const parsed = JSON.parse(raw);
    const key = await deriveAesKey(passphrase, base64ToBytes(parsed.s));
    const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64ToBytes(parsed.i) }, key, base64ToBytes(parsed.d));
    return new TextDecoder().decode(plainBuf);
  }

  function mergeLegacyObjects(target, legacy) {
    if (!legacy || typeof legacy !== "object") return target;
    const out = { ...target };

    if (typeof legacy.serverEpoch === "string") out.serverEpoch = legacy.serverEpoch;
    if (Array.isArray(legacy.aiHistory)) out.aiHistory = legacy.aiHistory.slice(-20);
    if (legacy.aiQuota && typeof legacy.aiQuota === "object") out.aiQuota = legacy.aiQuota;
    if (Array.isArray(legacy.contacts)) out.contacts = legacy.contacts;
    if (Array.isArray(legacy.stories)) out.stories = legacy.stories.slice(-20);
    if (typeof legacy.chatFilter === "string") out.chatFilter = legacy.chatFilter;

    if (legacy.profile && typeof legacy.profile === "object") {
      const cleanedNum = sanitizeLegacyNumber(legacy.profile.number);
      out.profile = {
        ...out.profile,
        name: legacy.profile.name || out.profile.name,
        region: legacy.profile.region || out.profile.region,
        number: cleanedNum || "",
        activated: Boolean(cleanedNum)
      };
    }
    if (legacy.settings && typeof legacy.settings === "object") {
      out.settings = { ...out.settings, ...legacy.settings };
      if (!["online", "stealth", "offline"].includes(out.settings.presenceMode)) out.settings.presenceMode = "online";
      if (!["auto", "light", "dark"].includes(out.settings.themeMode)) out.settings.themeMode = "auto";
    }
    if (legacy.security && typeof legacy.security === "object") out.security = { ...out.security, ...legacy.security };
    if (legacy.session && typeof legacy.session === "object") {
      const safeNums = Array.isArray(legacy.session.numbers)
        ? legacy.session.numbers.map(sanitizeLegacyNumber).filter(Boolean)
        : [];
      out.session = { ...out.session, ...legacy.session, numbers: safeNums };
    }
    if (Array.isArray(legacy.orders)) out.orders = legacy.orders.slice(0, 50);

    if (Array.isArray(legacy.outbox) && legacy.outbox.length) {
      const seenOut = new Set(out.outbox.map((x) => x.id));
      for (const item of legacy.outbox) {
        if (item && item.id && !seenOut.has(item.id) && !isReservedAdminNumber(item.peerNumber)) {
          seenOut.add(item.id);
          out.outbox.push(item);
        }
      }
    }

    if (Array.isArray(legacy.issuedNumbers)) {
      const seen = new Set(out.issuedNumbers.map((x) => x.number));
      for (const item of legacy.issuedNumbers) {
        const cleanNum = sanitizeLegacyNumber(item && item.number);
        if (cleanNum && !seen.has(cleanNum)) {
          seen.add(cleanNum);
          out.issuedNumbers.push({ ...item, number: cleanNum });
        }
      }
    }
    if (Array.isArray(legacy.voucherHistory)) {
      const seenV = new Set(out.voucherHistory.map((v) => `${v.voucherMasked}_${v.number}`));
      for (const v of legacy.voucherHistory) {
        if (!v) continue;
        const masked = v.voucherMasked || maskVoucherCode(v.code || "");
        const num = sanitizeLegacyNumber(v.number);
        if (!num) continue;
        const key = `${masked}_${num}`;
        if (!seenV.has(key)) {
          seenV.add(key);
          out.voucherHistory.push({ voucherMasked: masked, tierLabel: v.tierLabel || "فئة مفعلة", number: num, createdAt: v.createdAt || Date.now() });
        }
      }
    }
    if (Array.isArray(legacy.conversations)) {
      const byId = new Map(out.conversations.map((c) => [c.id, c]));
      for (const conv of legacy.conversations) {
        if (!conv || !conv.id) continue;
        if (conv.peerNumber && isReservedAdminNumber(conv.peerNumber)) continue;
        if (!byId.has(conv.id)) byId.set(conv.id, conv);
        else {
          const existing = byId.get(conv.id);
          const msgMap = new Map((existing.messages || []).map((m) => [m.id, m]));
          for (const m of conv.messages || []) if (m && m.id && !msgMap.has(m.id)) msgMap.set(m.id, m);
          existing.messages = Array.from(msgMap.values()).sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
        }
      }
      out.conversations = Array.from(byId.values());
    }
    if (Array.isArray(legacy.channels)) {
      const seenCh = new Set(out.channels.map((c) => c.id));
      for (const ch of legacy.channels) if (ch && ch.id && !seenCh.has(ch.id)) { seenCh.add(ch.id); out.channels.push(ch); }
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
    try { localStorage.setItem(UNIFIED_STORAGE_KEY, JSON.stringify(state)); }
    catch (_) { showToast("تعذر حفظ البيانات في التخزين المحلي"); }
  }

  function computeExpiryTimestamp() {
    const ttlSec = Number(state.settings.disappearingTtl || 0);
    return ttlSec > 0 ? Date.now() + ttlSec * 1000 : 0;
  }

  function attachMessageToConversation(conv, msg) {
    if (!conv || !msg) return;
    const expiresAt = computeExpiryTimestamp();
    if (expiresAt > 0) msg.expiresAt = expiresAt;
    conv.messages.push(msg);
  }

  async function resetForNewEpoch(remoteEpoch) {
    const keepSecurity = { ...state.security };
    const keepSettings = { ...state.settings };
    state = cloneDefaultState();
    state.security = keepSecurity;
    state.settings = keepSettings;
    state.serverEpoch = remoteEpoch;
    try {
      localStorage.setItem(EPOCH_STORAGE_KEY, remoteEpoch);
      for (const k of LEGACY_STORAGE_KEYS) localStorage.removeItem(k);
    } catch (_) {}
    saveState();
    renderAll();
    showToast("تم بدء عام جديد وتصفير الأرقام والبيانات السابقة");
  }

  async function checkServerHealth() {
    const apiBase = getApiBase();
    if (!apiBase) {
      serverReachable = false;
      updateNetworkStatus();
      return false;
    }
    const endpoints = ["/health", "/api/health"];
    for (const ep of endpoints) {
      try {
        const resp = await fetch(`${apiBase}${ep}`, { cache: "no-store" });
        if (!resp.ok) continue;
        const info = await resp.json();
        serverReachable = true;
        const remoteEpoch = String(info.epoch || "");
        const localEpoch = localStorage.getItem(EPOCH_STORAGE_KEY) || state.serverEpoch || "";
        if (remoteEpoch && localEpoch && remoteEpoch !== localEpoch) {
          await resetForNewEpoch(remoteEpoch);
        } else if (remoteEpoch) {
          state.serverEpoch = remoteEpoch;
          localStorage.setItem(EPOCH_STORAGE_KEY, remoteEpoch);
          saveState();
        }
        updateNetworkStatus();
        return true;
      } catch (_) {}
    }
    serverReachable = false;
    updateNetworkStatus();
    return false;
  }

  async function ensureIdentityKeys() {
    if (state.security.ecdhPublicJwk && state.security.ecdhPrivateJwk) return;
    if (!crypto.subtle) return;
    try {
      const pair = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveKey"]);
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
    if (dom.pinConfirmWrap) dom.pinConfirmWrap.classList.toggle("is-hidden", hasPin);
    if (dom.pinConfirmInput) dom.pinConfirmInput.required = !hasPin;
    if (dom.pinSubmitBtn) dom.pinSubmitBtn.textContent = hasPin ? "فتح القفل" : "تعيين الرمز والدخول";
    if (dom.lockStatus) dom.lockStatus.textContent = hasPin ? "أدخل رمز المرور لفتح الجلسة المشفرة" : "إعداد أولي: عيّن رمز مرور شخصي لحماية سند";
  }

  function syncCoreBridge() {
    if (!window.SanadCore?.state) return;
    window.SanadCore.state.token = state.session.token || "";
    window.SanadCore.state.apiUrl = state.settings.apiUrl || "";
    window.SanadCore.state.wsUrl = state.settings.wsUrl || "";
    window.SanadCore.state.profile.displayName = state.profile.name || "";
    window.SanadCore.state.profile.region = state.profile.region || "";
    window.SanadCore.state.profile.number = state.profile.number || "";
    window.SanadCore.state.profile.numbers = Array.isArray(state.session.numbers) ? [...state.session.numbers] : [];
    window.SanadCore.state.profile.tierId = state.session.tierId || "";
    window.SanadCore.state.aiQuota = state.aiQuota || null;
    window.SanadCore.state.aiHistory = Array.isArray(state.aiHistory) ? [...state.aiHistory] : [];
  }

  function unlockApp() {
    isUnlocked = true;
    stopFaceCamera();
    if (dom.lockScreen) dom.lockScreen.classList.add("is-hidden");
    if (dom.mainShell) dom.mainShell.classList.remove("is-hidden");
    document.body.classList.remove("sanad-booting");
    syncCoreBridge();
    renderAll();
    maybeShowNewYearGreeting();
    checkServerHealth();
    fetchRtcConfig();
    connectSignaling();
    syncInboxFromServer();
    refreshAiQuota();
    syncTabRoute(state.activeTab || "chats");
  }

  function lockApp() {
    isUnlocked = false;
    clearTimeout(reconnectTimer);
    clearInterval(heartbeatTimer);
    sendActivity("idle", "");
    hangupCall(false);
    stopVoiceRecording(true);
    if (dom.mainShell) dom.mainShell.classList.add("is-hidden");
    if (dom.lockScreen) dom.lockScreen.classList.remove("is-hidden");
    if (dom.pinInput) dom.pinInput.value = "";
    if (dom.pinConfirmInput) dom.pinConfirmInput.value = "";
    syncPinModeUi();
  }

  async function startFaceCamera() {
    if (faceStream || !navigator.mediaDevices?.getUserMedia) return;
    try {
      faceStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: 240, height: 180 }, audio: false });
      if (dom.faceVideo) dom.faceVideo.srcObject = faceStream;
      if (dom.faceStatus) dom.faceStatus.textContent = "الكاميرا نشطة";
    } catch (_) {
      if (dom.faceStatus) dom.faceStatus.textContent = "تعذر فتح الكاميرا";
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
    if (!faceStream || !dom.faceCanvas || !dom.faceVideo) return null;
    const ctx = dom.faceCanvas.getContext("2d");
    dom.faceCanvas.width = 32;
    dom.faceCanvas.height = 24;
    ctx.drawImage(dom.faceVideo, 0, 0, 32, 24);
    const frame = ctx.getImageData(0, 0, 32, 24).data;
    const sig = [];
    for (let i = 0; i < frame.length; i += 16) {
      sig.push(Number(((frame[i] * 0.299 + frame[i + 1] * 0.587 + frame[i + 2] * 0.114) / 255).toFixed(3)));
    }
    return sig;
  }

  function compareSignatures(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || !a.length) return 0;
    let diff = 0;
    for (let i = 0; i < a.length; i += 1) diff += Math.abs(a[i] - b[i]);
    return 1 - diff / a.length;
  }

  function buildTierNumberCandidate(prefix, tierId) {
    const p = String(prefix || "881").replace(/\D/g, "") || "881";
    const need = Math.max(1, 8 - p.length);
    if (tierId === "T10") {
      const d = String(Math.floor(1 + Math.random() * 8));
      return `${p}${d}${d}${Math.floor(10 + Math.random() * 89)}`.slice(0, 8);
    }
    if (tierId === "T5") {
      const d = String(Math.floor(1 + Math.random() * 8));
      return `${p}${d}${Math.floor(100 + Math.random() * 899)}`.slice(0, 8);
    }
    const min = 10 ** (need - 1);
    const max = (10 ** need) - 1;
    return `${p}${Math.floor(min + Math.random() * (max - min + 1))}`.slice(0, 8);
  }

  function generateUniqueNumber(prefix, tierId = "T1") {
    const cleanPrefix = String(prefix || "881").replace(/\D/g, "") || "881";
    const used = new Set(state.issuedNumbers.map((x) => x.number));
    if (state.profile.number) used.add(state.profile.number);
    for (let i = 0; i < 250; i += 1) {
      const candidate = buildTierNumberCandidate(cleanPrefix, tierId);
      if (candidate.length === 8 && !used.has(candidate) && !BLOCKED_LEGACY_NUMBERS.has(candidate)) return candidate;
    }
    return `${cleanPrefix}${String(Date.now()).slice(-5)}`.slice(0, 8);
  }

  async function verifyRegisteredNumber(num) {
    const target = cleanNumber(num);
    if (!target || target.length < 6) return { ok: false, reason: "رقم غير صالح" };
    if (isReservedAdminNumber(target)) return { ok: false, reason: "رقم إداري محجوز" };
    const apiBase = getApiBase();
    if (!apiBase || !state.session.token) return { ok: true, peer: { number: target, state: "local", callReady: true } };
    try {
      const res = await fetch(`${apiBase}/presence/${encodeURIComponent(target)}`, {
        headers: { Authorization: `Bearer ${state.session.token}` }
      });
      if (!res.ok) return { ok: false, reason: "الرقم غير مفعّل في سند" };
      return { ok: true, peer: await res.json() };
    } catch (_) {
      return { ok: false, reason: "تعذر التحقق من الرقم عبر الخادم" };
    }
  }

  async function redeemVoucher(code, tierId, name, region) {
    const cleanCode = String(code || "").trim().toUpperCase();
    const tier = TIERS[tierId] || TIERS.T1;
    if (cleanCode && isReservedAdminNumber(cleanCode)) return showToast("هذا الرمز/الرقم محجوز للإدارة ولا يُفعل للعملاء");
    if (!cleanCode || cleanCode.length < 4) return showToast("أدخل رمز قسيمة صحيح");
    if (state.usedVouchers.includes(cleanCode)) return showToast("تم استخدام هذه القسيمة مسبقاً");

    let issuedNumber = "";
    let issuedToken = state.session.token || "";
    let serverNumbers = [];
    const apiBase = getApiBase();

    if (apiBase) {
      try {
        const headers = { "Content-Type": "application/json" };
        if (state.session.token) headers.Authorization = `Bearer ${state.session.token}`;
        const resp = await fetch(`${apiBase}/vouchers/redeem`, {
          method: "POST",
          headers,
          body: JSON.stringify({ code: cleanCode, tierId: tier.id })
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) return showToast(data.error || "تعذر تفعيل القسيمة من الخادم");
        issuedNumber = cleanNumber(data.number || "");
        issuedToken = String(data.token || issuedToken);
        if (Array.isArray(data.numbers)) serverNumbers = data.numbers;
        if (data.aiQuota) state.aiQuota = data.aiQuota;
      } catch (_) {
        return showToast("تعذر الاتصال بالسيرفر لتفعيل القسيمة");
      }
    } else {
      issuedNumber = generateUniqueNumber(tier.prefix, tier.id);
    }

    if (isReservedAdminNumber(issuedNumber)) return showToast("تم رفض رقم إداري محجوز");

    state.usedVouchers.push(cleanCode);
    state.session.token = issuedToken;
    state.session.tierId = tier.id;
    state.session.numbers = Array.from(new Set([...(state.session.numbers || []), ...serverNumbers, issuedNumber].map(sanitizeLegacyNumber).filter(Boolean)));

    state.profile.name = (name || state.profile.name || "مستخدم سند").trim();
    state.profile.region = (region || state.profile.region || "الساحل الغربي").trim();
    state.profile.number = issuedNumber;
    state.profile.activated = true;

    state.issuedNumbers.unshift({ number: issuedNumber, name: state.profile.name, region: state.profile.region, tierLabel: tier.label, createdAt: Date.now() });
    state.voucherHistory.unshift({ voucherMasked: maskVoucherCode(cleanCode), tierLabel: tier.label, number: issuedNumber, createdAt: Date.now() });

    saveState();
    syncCoreBridge();
    renderAll();
    connectSignaling();
    showToast(`تم إصدار وتفعيل الرقم ${issuedNumber} وربطه تلقائياً`);
    return { ok: true, number: issuedNumber, token: issuedToken, tierId: tier.id };
  }

  async function openVerifiedPeer(rawNum, kind = "chat") {
    const target = cleanNumber(rawNum);
    const check = await verifyRegisteredNumber(target);
    if (!check.ok) {
      showToast(check.reason || "هذا الرقم غير مفعّل في سند");
      return false;
    }
    const id = `conv_${target}`;
    if (!state.conversations.some((c) => c.id === id)) {
      state.conversations.unshift({ id, title: `مستخدم ${target}`, peerNumber: target, type: "direct", unread: 0, secret: false, messages: [] });
    }
    state.activeConversationId = id;
    saveState();
    renderConversations();
    renderMessages();
    fetchPeerPresence(target);
    setActiveTab("chats");
    if (kind === "call") await startCall(false);
    return true;
  }

  async function switchActiveNumber(targetNum) {
    const clean = sanitizeLegacyNumber(targetNum);
    if (!clean) return showToast("الرقم غير متاح أو محجوز للإدارة");
    const apiBase = getApiBase();
    if (apiBase && state.session.token) {
      try {
        const resp = await fetch(`${apiBase}/session/switch-number`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${state.session.token}` },
          body: JSON.stringify({ number: clean })
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) return showToast(data.error || "تعذر تبديل الرقم");
      } catch (_) {}
    }
    state.profile.number = clean;
    state.profile.activated = true;
    saveState();
    syncCoreBridge();
    renderAll();
    connectSignaling();
    showToast(`تم التبديل إلى الرقم ${clean}`);
  }

  async function createOrderRequest(forcedType = "", forcedItem = "") {
    const apiBase = getApiBase();
    if (!apiBase) return showToast("اربط عنوان السيرفر أولاً");
    const itemType = forcedType || (orderTypeSelect?.value === "cloud" ? "cloud" : "number");
    const itemId = forcedItem || orderItemSelect?.value || (itemType === "cloud" ? "CLOUD_5G" : "T1");
    const contactEmail = orderEmailInput?.value.trim() || "";
    try {
      const resp = await fetch(`${apiBase}/orders/create`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemType, itemId, buyerName: state.profile.name, country: state.profile.region, contactEmail })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) return showToast(data.error || "تعذر إنشاء الطلب");
      const order = data.order;
      state.orders = [order, ...(state.orders || []).filter((o) => o.orderId !== order.orderId)].slice(0, 30);
      if (orderIdInput) orderIdInput.value = order.orderId;
      saveState();
      renderOrderStatus(order);
      showToast(`تم إنشاء الطلب ${order.orderId}`);
    } catch (_) {
      showToast("تعذر الاتصال بالسيرفر");
    }
  }

  async function submitOrderProof() {
    const apiBase = getApiBase();
    const orderId = (orderIdInput?.value || "").trim().toUpperCase();
    const proofRef = (orderProofInput?.value || "").trim();
    if (!apiBase || !orderId || !proofRef) return showToast("أدخل رقم الطلب ومرجع الحوالة");
    try {
      const resp = await fetch(`${apiBase}/orders/submit-proof`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, proofRef })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) return showToast(data.error || "تعذر إرسال المرجع");
      renderOrderStatus(data.order);
      showToast("تم إرسال إشعار التوريد للمراجعة");
    } catch (_) {
      showToast("تعذر الاتصال بالسيرفر");
    }
  }

  async function checkOrderStatus() {
    const apiBase = getApiBase();
    const orderId = (orderIdInput?.value || "").trim().toUpperCase();
    if (!apiBase || !orderId) return showToast("أدخل رقم الطلب");
    try {
      const resp = await fetch(`${apiBase}/orders/status/${encodeURIComponent(orderId)}`);
      const data = await resp.json();
      if (!resp.ok || !data.ok) return showToast(data.error || "الطلب غير موجود");
      renderOrderStatus(data);
      if (data.status === "paid" && data.voucherCode) {
        if (data.itemType === "cloud") {
          if (cloudVoucherInput) cloudVoucherInput.value = data.voucherCode;
          setActiveTab("sync");
          showToast("تم اعتماد الباقة السحابية واستلام القسيمة");
        } else {
          if (voucherCodeInput) voucherCodeInput.value = data.voucherCode;
          showToast("تم اعتماد الطلب واستلام القسيمة، اضغط تفعيل القسيمة");
        }
      }
    } catch (_) {
      showToast("تعذر فحص حالة الطلب");
    }
  }

  function renderOrderStatus(order) {
    if (!orderStatusBox || !order) return;
    const statusMap = { pending_payment: "بانتظار السداد", pending_verification: "قيد التحقق البنكي", paid: "معتمد" };
    const st = statusMap[order.status] || order.status;
    const codeText = order.voucherCode ? ` | القسيمة: ${maskVoucherCode(order.voucherCode)}` : "";
    orderStatusBox.textContent = `الطلب: ${order.orderId} | المبلغ: $${order.priceUsd || 0} | الحالة: ${st}${codeText}`;
  }

  function ensurePrivacyUiInSettingsModal() {
    if (!dom.settingsForm || document.getElementById("sanad-privacy-block")) return;
    const block = document.createElement("div");
    block.id = "sanad-privacy-block";
    block.className = "field-group";
    block.innerHTML = `
      <label for="sanad-presence-mode" class="field-label">وضع الحضور والخصوصية</label>
      <select id="sanad-presence-mode" class="text-input">
        <option value="online">متصل (إضاءة نشطة وإظهار النشاط)</option>
        <option value="stealth">متخفي (إخفاء الاتصال والنشاط)</option>
        <option value="offline">غير متصل</option>
      </select>
      <label style="display:flex;align-items:center;gap:8px;margin-top:8px">
        <input id="sanad-share-receipts" type="checkbox">
        <span>إرسال مؤشر قراءة الرسائل للطرف الآخر</span>
      </label>
    `;
    const actionsRow = dom.settingsForm.querySelector(".action-row");
    if (actionsRow) dom.settingsForm.insertBefore(block, actionsRow);
    else dom.settingsForm.appendChild(block);
    presenceSelect = document.getElementById("sanad-presence-mode");
    shareReceiptsCheckbox = document.getElementById("sanad-share-receipts");
  }

  function ensureVoucherUiInNumbersTab() {
    const tabNumbers = document.getElementById("tab-numbers");
    if (!tabNumbers) return;

    if (!document.getElementById("sanad-wallet-switcher")) {
      const sw = document.createElement("div");
      sw.id = "sanad-wallet-switcher";
      sw.className = "card form-card";
      sw.innerHTML = `<h3>محفظة أرقامي والتبديل الفوري</h3><div id="sanad-wallet-list" class="action-row"></div>`;
      tabNumbers.insertBefore(sw, dom.numberIssueForm || tabNumbers.firstChild);
      walletSwitcherBox = document.getElementById("sanad-wallet-list");
    }

    if (!document.getElementById("sanad-order-card")) {
      const ordCard = document.createElement("div");
      ordCard.id = "sanad-order-card";
      ordCard.className = "card form-card";
      ordCard.innerHTML = `
        <h3>طلب شراء رقم أو باقة سحابة (دورة الدفع الداخلية)</h3>
        <div class="field-group">
          <label class="field-label">النوع</label>
          <select id="sanad-order-type" class="text-input">
            <option value="number">رقم سند</option>
            <option value="cloud">باقة سحابة سنوية</option>
          </select>
        </div>
        <div class="field-group">
          <label class="field-label">الفئة / الباقة</label>
          <select id="sanad-order-item" class="text-input">
            <option value="T1">الفئة العادية — $1</option>
            <option value="T2">الفئة السهلة — $2</option>
            <option value="T3">الفئة المرتبة — $3</option>
            <option value="T5">الفئة المميزة — $5</option>
            <option value="T10">الفئة الملكية — $10</option>
          </select>
        </div>
        <div class="field-group">
          <label class="field-label">بريد إلكتروني اختياري للإشعار</label>
          <input id="sanad-order-email" type="email" class="text-input" placeholder="اختياري">
        </div>
        <div class="action-row">
          <button id="sanad-order-create-btn" type="button" class="btn btn-secondary">إنشاء طلب</button>
        </div>
        <div class="field-group" style="margin-top:10px">
          <input id="sanad-order-id" type="text" class="text-input" placeholder="رقم الطلب">
          <input id="sanad-order-proof" type="text" class="text-input" style="margin-top:6px" placeholder="رقم الحوالة أو مرجع التوريد">
        </div>
        <div class="action-row">
          <button id="sanad-order-proof-btn" type="button" class="btn btn-ghost">إرسال مرجع التوريد</button>
          <button id="sanad-order-check-btn" type="button" class="btn btn-primary">فحص واستلام القسيمة</button>
        </div>
        <p id="sanad-order-status" class="muted"></p>
      `;
      tabNumbers.insertBefore(ordCard, dom.issuedNumbersList);

      orderTypeSelect = document.getElementById("sanad-order-type");
      orderItemSelect = document.getElementById("sanad-order-item");
      orderEmailInput = document.getElementById("sanad-order-email");
      orderIdInput = document.getElementById("sanad-order-id");
      orderProofInput = document.getElementById("sanad-order-proof");
      orderStatusBox = document.getElementById("sanad-order-status");

      orderTypeSelect.addEventListener("change", () => {
        orderItemSelect.innerHTML = orderTypeSelect.value === "cloud"
          ? `<option value="CLOUD_5G">5 جيجابايت — $5</option><option value="CLOUD_25G">25 جيجابايت — $10</option><option value="CLOUD_100G">100 جيجابايت — $20</option>`
          : `<option value="T1">الفئة العادية — $1</option><option value="T2">الفئة السهلة — $2</option><option value="T3">الفئة المرتبة — $3</option><option value="T5">الفئة المميزة — $5</option><option value="T10">الفئة الملكية — $10</option>`;
      });
      document.getElementById("sanad-order-create-btn").addEventListener("click", () => createOrderRequest());
      document.getElementById("sanad-order-proof-btn").addEventListener("click", submitOrderProof);
      document.getElementById("sanad-order-check-btn").addEventListener("click", checkOrderStatus);
    }

    if (!document.getElementById("sanad-voucher-card")) {
      const card = document.createElement("div");
      card.id = "sanad-voucher-card";
      card.className = "card form-card";
      card.innerHTML = `
        <h3>تفعيل قسيمة وإصدار رقم جديد</h3>
        <p class="muted">لا يتم عرض أرقام مسبقة للعامة. يتم إصدار رقم فريد بعد التحقق من القسيمة وإخفاء رمزها في السجل.</p>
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
          <input id="sanad-voucher-input" type="text" class="text-input" placeholder="أدخل رمز القسيمة" autocomplete="off">
        </div>
        <div class="action-row">
          <button id="sanad-redeem-btn" type="button" class="btn btn-primary">تفعيل القسيمة وإصدار الرقم</button>
        </div>
        <div id="sanad-voucher-history" class="cards-grid"></div>
      `;
      tabNumbers.insertBefore(card, dom.issuedNumbersList);
      voucherTierSelect = document.getElementById("sanad-tier-select");
      voucherCodeInput = document.getElementById("sanad-voucher-input");
      voucherRedeemBtn = document.getElementById("sanad-redeem-btn");
      voucherHistoryBox = document.getElementById("sanad-voucher-history");
      voucherRedeemBtn.addEventListener("click", () => {
        redeemVoucher(voucherCodeInput.value, voucherTierSelect.value, dom.profileDisplayName?.value, dom.profileRegion?.value);
        voucherCodeInput.value = "";
      });
    }
  }

  function ensureCloudUiInSyncTab() {
    const tabSync = document.getElementById("tab-sync");
    if (!tabSync || document.getElementById("sanad-cloud-card")) return;
    const card = document.createElement("div");
    card.id = "sanad-cloud-card";
    card.className = "card form-card";
    card.innerHTML = `
      <h3>اشتراك السحابة والرفع المشفر</h3>
      <p id="sanad-cloud-status" class="muted">غير مفعّل</p>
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
        <input id="sanad-cloud-voucher" type="text" class="text-input" placeholder="رمز قسيمة السحابة (اختياري في التطوير)">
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
    cloudActivateBtn.addEventListener("click", () => activateCloudSubscription());
  }

  async function activateCloudSubscription(forcedPlan = "") {
    const apiBase = getApiBase();
    if (!apiBase || !state.session.token) return showToast("يلزم رقم مفعّل وربط خادم");
    const planId = forcedPlan || cloudPlanSelect?.value || "CLOUD_5G";
    const voucherCode = (cloudVoucherInput?.value || dom.activationVoucherCode?.value || "").trim().toUpperCase();
    try {
      const resp = await fetch(`${apiBase}/subscriptions/cloud`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${state.session.token}` },
        body: JSON.stringify({ planId, voucherCode })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) return showToast(data.error || "تعذر تفعيل السحابة");
      state.session.cloudPlan = data.cloudPlan;
      state.session.cloudExpiry = data.cloudExpiry;
      state.session.cloudUsedMb = data.cloudUsedMb || 0;
      if (cloudVoucherInput) cloudVoucherInput.value = "";
      saveState();
      renderCloudStatus();
      showToast("تم تفعيل الاشتراك السحابي");
    } catch (_) {
      showToast("تعذر الاتصال بخادم السحابة");
    }
  }

  async function topupAiQuota(packId = "AI_BOOST_100") {
    const apiBase = getApiBase();
    if (!apiBase || !state.session.token) return showToast("يلزم رقم مفعّل وربط خادم");
    const voucherCode = (dom.activationVoucherCode?.value || voucherCodeInput?.value || "").trim().toUpperCase();
    try {
      const resp = await fetch(`${apiBase}/ai/topup`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${state.session.token}` },
        body: JSON.stringify({ packId, voucherCode })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) return showToast(data.error || "تعذر ترقية حصة سند الذكي");
      state.aiQuota = data.quota || state.aiQuota;
      saveState(); syncCoreBridge(); renderAiQuota();
      showToast("تمت إضافة حصة سند الذكي");
    } catch (_) {
      showToast("تعذر الاتصال بخادم سند الذكي");
    }
  }

  async function refreshAiQuota() {
    const apiBase = getApiBase();
    if (!apiBase || !state.session.token || !state.profile.number) return;
    try {
      const resp = await fetch(`${apiBase}/ai/quota`, { headers: { Authorization: `Bearer ${state.session.token}` } });
      const data = await resp.json();
      if (resp.ok && data.ok && data.quota) {
        state.aiQuota = data.quota;
        saveState(); syncCoreBridge(); renderAiQuota();
      }
    } catch (_) {}
  }

  function renderAiQuota() {
    if (!dom.aiQuotaBadge) return;
    dom.aiQuotaBadge.textContent = state.aiQuota ? `متبقي ${state.aiQuota.remaining} / ${state.aiQuota.dailyLimit}` : "الحصة اليومية";
  }

  function renderAiLog() {
    if (!dom.aiChatLog) return;
    if (!state.aiHistory.length) {
      dom.aiChatLog.innerHTML = `<div class="muted">اسأل سند الذكي عن الصياغة أو الترجمة أو الملخصات.</div>`;
      return;
    }
    dom.aiChatLog.innerHTML = state.aiHistory
      .map((m) => `<div class="ai-msg ai-${m.role}"><strong>${m.role === "user" ? "أنت" : "سند الذكي"}:</strong> ${escapeHtml(m.content || "")}</div>`)
      .join("");
    dom.aiChatLog.scrollTop = dom.aiChatLog.scrollHeight;
  }

  function renderStories() {
    if (!dom.storiesList) return;
    dom.storiesList.innerHTML = "";
    for (const st of state.stories || []) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "story-chip";
      chip.innerHTML = `<span class="story-avatar">${escapeHtml((st.author || "س").slice(0, 2))}</span><span class="story-label">${escapeHtml(st.author || "حالة")}</span>`;
      chip.addEventListener("click", () => showToast(`${st.author}: ${st.text}`));
      dom.storiesList.appendChild(chip);
    }
  }

  function renderContacts() {
    if (!dom.contactsList) return;
    const q = (dom.searchContacts?.value || "").trim().toLowerCase();
    const list = (state.contacts || []).filter((c) => !q || (c.name || "").toLowerCase().includes(q) || (c.number || "").includes(q));
    dom.contactsList.innerHTML = "";
    for (const cnt of list) {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `
        <strong>${escapeHtml(cnt.name || "جهة اتصال")}</strong>
        <div class="mono-number muted">${escapeHtml(cnt.number || "")}</div>
        <div class="action-row" style="margin-top:8px">
          <button type="button" class="btn btn-primary btn-sm" data-open-cnt="${escapeHtml(cnt.number || "")}">مراسلة</button>
          <button type="button" class="btn btn-ghost btn-sm" data-fav-cnt="${escapeHtml(cnt.id)}">${cnt.favorite ? "★ مفضلة" : "☆ مفضلة"}</button>
        </div>
      `;
      card.querySelector("[data-open-cnt]")?.addEventListener("click", () => openVerifiedPeer(cnt.number, "chat"));
      card.querySelector("[data-fav-cnt]")?.addEventListener("click", () => {
        cnt.favorite = !cnt.favorite;
        saveState(); renderContacts();
      });
      dom.contactsList.appendChild(card);
    }
  }

  async function uploadFileToCloud(file) {
    const apiBase = getApiBase();
    if (!apiBase || !state.session.token || !state.session.cloudPlan) return null;
    const resp = await fetch(`${apiBase}/cloud/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${state.session.token}`, "X-File-Name": encodeURIComponent(file.name) },
      body: file
    });
    const data = await resp.json();
    if (!resp.ok || !data.ok) return null;
    state.session.cloudUsedMb = data.cloudUsedMb || state.session.cloudUsedMb;
    saveState(); renderCloudStatus();
    return data.url || null;
  }

  async function fetchRtcConfig() {
    const apiBase = getApiBase();
    if (!apiBase) return;
    try {
      const resp = await fetch(`${apiBase}/rtc/config`);
      const data = await resp.json();
      if (resp.ok && data.ok && Array.isArray(data.iceServers) && data.iceServers.length) rtcIceServers = data.iceServers;
    } catch (_) {}
  }

  async function syncPresenceModeToServer() {
    const apiBase = getApiBase();
    const mode = state.settings.presenceMode || "online";
    const shareReceipts = Boolean(state.settings.shareReceipts);
    if (wsClient && wsClient.readyState === WebSocket.OPEN) {
      try { wsClient.send(JSON.stringify({ type: "presence_mode", mode, shareReceipts })); } catch (_) {}
    }
    if (!apiBase || !state.session.token) return;
    try {
      await fetch(`${apiBase}/presence/mode`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${state.session.token}` },
        body: JSON.stringify({ mode, shareReceipts })
      });
    } catch (_) {}
  }

  async function fetchPeerPresence(peerNum) {
    const clean = cleanNumber(peerNum);
    const apiBase = getApiBase();
    if (!clean || isReservedAdminNumber(clean) || !apiBase || !state.session.token) return;
    try {
      const resp = await fetch(`${apiBase}/presence/${encodeURIComponent(clean)}`, { headers: { Authorization: `Bearer ${state.session.token}` } });
      const data = await resp.json();
      if (resp.ok && data.ok) {
        const prev = peerPresenceCache.get(clean) || {};
        const keepFresh = prev.activity && prev.updatedAt && Date.now() - prev.updatedAt < 8000 && prev.activity !== "idle";
        peerPresenceCache.set(clean, {
          state: data.state || "offline",
          mode: data.mode || "online",
          online: Boolean(data.online),
          callReady: Boolean(data.callReady),
          lastSeen: data.lastSeen || null,
          activity: keepFresh ? prev.activity : (data.activity ? data.activity.activity : "idle"),
          updatedAt: Date.now()
        });
        const activeConv = getActiveConversation();
        if (activeConv && cleanNumber(activeConv.peerNumber) === clean) renderThreadHeader();
      }
    } catch (_) {}
  }

  function sendActivity(activity, mediaId = "") {
    if (state.settings.presenceMode !== "online") return;
    const conv = getActiveConversation();
    const peerNum = cleanNumber(conv?.peerNumber);
    if (!peerNum || isReservedAdminNumber(peerNum) || !wsClient || wsClient.readyState !== WebSocket.OPEN) return;
    try { wsClient.send(JSON.stringify({ type: "activity", to: peerNum, activity, mediaId: String(mediaId || "").slice(0, 120) })); } catch (_) {}
  }

  function triggerTypingActivity() {
    const now = Date.now();
    if (now - lastTypingSentAt < 1800) return;
    lastTypingSentAt = now;
    sendActivity("typing", "");
    const peerNum = cleanNumber(getActiveConversation()?.peerNumber);
    if (!peerNum) return;
    clearTimeout(activityIdleTimers.get(`self_${peerNum}`));
    activityIdleTimers.set(`self_${peerNum}`, setTimeout(() => sendActivity("idle", ""), 3500));
  }

  function setPeerActivity(fromNum, activity) {
    const clean = cleanNumber(fromNum);
    if (!clean) return;
    const current = peerPresenceCache.get(clean) || { state: "online", mode: "online", online: true, callReady: true, lastSeen: null, activity: "idle", updatedAt: Date.now() };
    current.activity = activity || "idle";
    current.updatedAt = Date.now();
    if (activity && activity !== "idle") { current.state = "online"; current.online = true; current.callReady = true; }
    peerPresenceCache.set(clean, current);
    clearTimeout(activityIdleTimers.get(`peer_${clean}`));
    if (activity && activity !== "idle") {
      activityIdleTimers.set(`peer_${clean}`, setTimeout(() => {
        const item = peerPresenceCache.get(clean);
        if (item) { item.activity = "idle"; peerPresenceCache.set(clean, item); }
        if (cleanNumber(getActiveConversation()?.peerNumber) === clean) renderThreadHeader();
      }, 7000));
    }
    if (cleanNumber(getActiveConversation()?.peerNumber) === clean) renderThreadHeader();
  }

  function formatPresenceSubtitle(conv) {
    if (!conv) return "";
    const peerNum = cleanNumber(conv.peerNumber);
    const base = `الرقم: ${conv.peerNumber || "غير محدد"}`;
    const cached = peerNum ? peerPresenceCache.get(peerNum) : null;
    if (!cached || cached.state === "stealth" || cached.state === "offline") return `${base} - غير متصل`;
    if (cached.activity === "typing") return `${base} - متصل • يكتب الآن...`;
    if (cached.activity === "recording") return `${base} - متصل • يسجل صوتاً...`;
    if (cached.activity === "playing") return `${base} - متصل • جاري التشغيل...`;
    return `${base} - متصل الآن`;
  }

  function syncCallButtonsState(conv) {
    const peerNum = cleanNumber(conv?.peerNumber);
    const cached = peerNum ? peerPresenceCache.get(peerNum) : null;
    const ready = Boolean(peerNum && !isReservedAdminNumber(peerNum) && (cached?.callReady ?? true));
    if (dom.btnAudioCall) { dom.btnAudioCall.disabled = !ready; dom.btnAudioCall.title = ready ? "اتصال صوتي" : "الطرف غير جاهز للمكالمة"; }
    if (dom.btnVideoCall) { dom.btnVideoCall.disabled = !ready; dom.btnVideoCall.title = ready ? "اتصال فيديو" : "الطرف غير جاهز للمكالمة"; }
  }

  function renderThreadHeader() {
    const conv = getActiveConversation();
    if (!dom.threadTitle || !dom.threadSubtitle) return;
    dom.threadTitle.textContent = conv ? conv.title : "اختر محادثة";
    dom.threadSubtitle.textContent = conv ? formatPresenceSubtitle(conv) : "";
    syncCallButtonsState(conv);
  }

  async function syncInboxFromServer() {
    const apiBase = getApiBase();
    if (!apiBase || !state.session.token) return;
    try {
      const resp = await fetch(`${apiBase}/messages/inbox`, { headers: { Authorization: `Bearer ${state.session.token}` } });
      const data = await resp.json();
      if (!resp.ok || !data.ok || !Array.isArray(data.items) || !data.items.length) return;
      const ackIds = [];
      for (const item of data.items) {
        if (item?.packet?.type === "msg" && item.packet.msg) {
          deliverIncomingPacket(item.packet);
          if (item.id) ackIds.push(String(item.id));
        }
      }
      if (ackIds.length) {
        await fetch(`${apiBase}/messages/ack`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${state.session.token}` },
          body: JSON.stringify({ ids: ackIds })
        }).catch(() => {});
      }
    } catch (_) {}
  }

  async function syncTabRoute(route) {
    const apiBase = getApiBase();
    if (!apiBase || !state.session.token) return;
    try {
      await fetch(`${apiBase}/tabs/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${state.session.token}` },
        body: JSON.stringify({ tabId, route })
      });
    } catch (_) {}
  }

  function renderCloudStatus() {
    ensureCloudUiInSyncTab();
    if (!cloudStatusText) return;
    cloudStatusText.textContent = state.session.cloudPlan
      ? `الباقة: ${state.session.cloudPlan} - المستهلك: ${state.session.cloudUsedMb || 0} م.ب`
      : "غير مفعّل";
  }

  function setActiveTab(tabName) {
    const allowed = new Set(["chats", "channels", "contacts", "numbers", "sync"]);
    const targetTab = allowed.has(tabName) ? tabName : "chats";
    state.activeTab = targetTab;

    dom.tabButtons = Array.from(document.querySelectorAll(".tab-btn, .dock-btn"));
    dom.tabPanels = Array.from(document.querySelectorAll(".tab-panel"));

    dom.tabButtons.forEach((btn) => {
      const active = btn.dataset.tab === targetTab;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    dom.tabPanels.forEach((panel) => {
      panel.classList.toggle("is-hidden", panel.id !== `tab-${targetTab}`);
      panel.classList.toggle("is-active", panel.id === `tab-${targetTab}`);
    });
    saveState();
    if (targetTab === "sync") refreshAiQuota();
    if (targetTab === "contacts") renderContacts();
    if (isUnlocked) syncTabRoute(targetTab);
  }

  function getActiveConversation() {
    return state.conversations.find((c) => c.id === state.activeConversationId) || state.conversations[0] || null;
  }

  function renderAttachmentsBar() {
    if (!dom.attachmentsPreviewBar || !dom.attachmentsThumbs) return;
    const count = pendingAttachments.length;
    dom.attachmentsPreviewBar.classList.toggle("is-hidden", count === 0);
    if (dom.attachmentsCountLabel) dom.attachmentsCountLabel.textContent = `${count} / 15`;
    dom.attachmentsThumbs.innerHTML = pendingAttachments
      .map((f, idx) => `<span class="badge">${escapeHtml(f.name)} <button type="button" data-rm-att="${idx}">✕</button></span>`)
      .join("");
    dom.attachmentsThumbs.querySelectorAll("[data-rm-att]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pendingAttachments.splice(Number(btn.dataset.rmAtt), 1);
        renderAttachmentsBar();
      });
    });
  }

  function renderReplyBar() {
    if (!dom.replyPreviewBar) return;
    dom.replyPreviewBar.classList.toggle("is-hidden", !replyTarget);
    if (!replyTarget) return;
    if (dom.replyAuthorLabel) dom.replyAuthorLabel.textContent = replyTarget.sender || "رسالة";
    if (dom.replySnippetLabel) dom.replySnippetLabel.textContent = replyTarget.text || "";
  }

  function renderConversations() {
    if (!dom.conversationsList) return;
    const q = (dom.searchConversations?.value || "").trim().toLowerCase();
    const filter = state.chatFilter || "all";
    const list = state.conversations.filter((c) => {
      const matchSearch = !q || (c.title || "").toLowerCase().includes(q) || (c.peerNumber || "").toLowerCase().includes(q);
      if (!matchSearch) return false;
      if (filter === "unread") return Number(c.unread || 0) > 0;
      if (filter === "groups") return c.type === "group";
      if (filter === "secret") return Boolean(c.secret);
      return true;
    });
    dom.conversationsList.innerHTML = "";
    for (const conv of list) {
      const peerNum = cleanNumber(conv.peerNumber);
      const cached = peerNum ? peerPresenceCache.get(peerNum) : null;
      const dot = cached?.online && cached.state === "online" ? '<span style="color:#f0c978;margin-left:6px">●</span>' : "";
      const unreadBadge = Number(conv.unread || 0) > 0 ? `<span class="badge">${Number(conv.unread)}</span>` : "";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `btn btn-ghost ${conv.id === state.activeConversationId ? "btn-secondary" : ""}`;
      btn.style.textAlign = "right";
      btn.style.display = "flex";
      btn.style.flexDirection = "column";
      btn.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><strong>${dot}${escapeHtml(conv.title)}</strong>${unreadBadge}</div><span class="mono-number">${escapeHtml(conv.peerNumber || "")}</span>`;
      btn.addEventListener("click", () => {
        state.activeConversationId = conv.id;
        conv.unread = 0;
        saveState();
        renderConversations();
        renderMessages();
        fetchPeerPresence(conv.peerNumber);
        sendReadReceiptForConversation(conv);
      });
      dom.conversationsList.appendChild(btn);
    }
  }

  function sendReadReceiptForConversation(conv) {
    if (!conv?.peerNumber || !state.settings.shareReceipts) return;
    const peerNum = cleanNumber(conv.peerNumber);
    if (isReservedAdminNumber(peerNum)) return;
    const ids = (conv.messages || []).filter((m) => m && m.sender !== state.profile.name && m.status !== "read").map((m) => m.id);
    if (!ids.length) return;
    for (const m of conv.messages || []) if (m && ids.includes(m.id)) m.status = "read";
    saveState();
    if (wsClient && wsClient.readyState === WebSocket.OPEN) {
      try { wsClient.send(JSON.stringify({ type: "read_receipt", to: peerNum, ids })); } catch (_) {}
    }
  }

  async function deleteMessageFromServer(msgId, peerNum, scope = "me") {
    const apiBase = getApiBase();
    if (!apiBase || !state.session.token || !msgId) return;
    try {
      await fetch(`${apiBase}/messages/delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${state.session.token}` },
        body: JSON.stringify({ msgId, to: cleanNumber(peerNum), scope })
      });
    } catch (_) {}
  }

  function renderMessages() {
    const conv = getActiveConversation();
    if (!dom.messagesList) return;
    renderThreadHeader();
    dom.messagesList.innerHTML = "";
    if (!conv) return;

    const now = Date.now();
    conv.messages = (conv.messages || []).filter((m) => !m.expiresAt || Number(m.expiresAt) > now);

    for (const msg of conv.messages) {
      const item = document.createElement("div");
      const isOut = msg.sender === state.profile.name;
      item.className = `msg-bubble ${isOut ? "is-out" : "is-in"}`;
      const timeText = new Date(msg.timestamp || Date.now()).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" });
      const statusText = msg.queued ? "بانتظار الإرسال" : msg.status === "read" ? "تمت القراءة" : msg.status === "delivered" ? "تم التسليم" : "";
      const ttlBadge = msg.expiresAt ? " • مؤقتة" : "";
      const replyHtml = msg.replyTo ? `<div class="muted" style="border-right:2px solid #d4af37;padding-right:6px;margin-bottom:4px">رد على ${escapeHtml(msg.replyTo.sender || "")}: ${escapeHtml(msg.replyTo.text || "")}</div>` : "";
      let bodyHtml = `${replyHtml}<p style="margin:4px 0 0">${escapeHtml(msg.text || "")}</p>`;
      if (msg.kind === "audio" && isSafeMediaUrl(msg.audioDataUrl)) {
        bodyHtml += `<audio controls data-msg-id="${escapeHtml(msg.id)}" src="${msg.audioDataUrl}" style="width:100%;margin-top:8px"></audio>`;
      } else if (msg.kind === "file" && msg.fileName) {
        const safeUrl = isSafeMediaUrl(msg.fileUrl) ? ` - ${escapeHtml(msg.fileUrl)}` : "";
        bodyHtml += `<div class="muted" style="margin-top:6px">مرفق: ${escapeHtml(msg.fileName)}${safeUrl}</div>`;
      }
      item.innerHTML = `
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
          <strong>${escapeHtml(msg.sender || "مستخدم")}</strong>
          <span class="msg-meta">
            ${timeText}${ttlBadge} ${statusText}
            <button type="button" class="btn btn-ghost" data-reply-msg="${escapeHtml(msg.id)}" style="padding:2px 6px;font-size:12px">رد</button>
            <button type="button" class="btn btn-ghost" data-del-msg="${escapeHtml(msg.id)}" style="padding:2px 6px;font-size:12px">حذف</button>
          </span>
        </div>
        ${bodyHtml}
      `;
      item.querySelector("[data-reply-msg]")?.addEventListener("click", () => {
        replyTarget = { id: msg.id, sender: msg.sender, text: (msg.text || "").slice(0, 80) };
        renderReplyBar();
      });
      item.querySelector("[data-del-msg]")?.addEventListener("click", () => {
        conv.messages = (conv.messages || []).filter((m) => m.id !== msg.id);
        saveState(); renderMessages();
        deleteMessageFromServer(msg.id, conv.peerNumber, "both");
      });
      dom.messagesList.appendChild(item);
    }

    dom.messagesList.querySelectorAll("audio[data-msg-id]").forEach((audioEl) => {
      const msgId = audioEl.getAttribute("data-msg-id") || "";
      audioEl.addEventListener("play", () => { activePlayingMediaId = msgId; sendActivity("playing", msgId); });
      const onStop = () => { if (activePlayingMediaId === msgId) { activePlayingMediaId = ""; sendActivity("idle", msgId); } };
      audioEl.addEventListener("pause", onStop);
      audioEl.addEventListener("ended", onStop);
    });
    dom.messagesList.scrollTop = dom.messagesList.scrollHeight;
  }

  function renderChannels() {
    if (!dom.channelsGrid) return;
    dom.channelsGrid.innerHTML = "";
    for (const ch of state.channels) {
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML = `<strong>${escapeHtml(ch.name)}</strong><div class="muted">${escapeHtml(ch.kind)} - ${Number(ch.members || 0)} عضو</div>`;
      dom.channelsGrid.appendChild(card);
    }
  }

  function renderWalletSwitcher() {
    if (!walletSwitcherBox) return;
    const nums = Array.from(new Set([...(state.session.numbers || []), ...(state.issuedNumbers || []).map((x) => x.number), state.profile.number].map(sanitizeLegacyNumber).filter(Boolean)));
    walletSwitcherBox.innerHTML = "";
    if (!nums.length) {
      walletSwitcherBox.innerHTML = `<span class="muted">لا توجد أرقام مفعّلة بعد.</span>`;
      return;
    }
    for (const num of nums) {
      const active = num === cleanNumber(state.profile.number);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `btn ${active ? "btn-primary" : "btn-ghost"}`;
      btn.textContent = active ? `${num} (نشط)` : num;
      btn.addEventListener("click", () => switchActiveNumber(num));
      walletSwitcherBox.appendChild(btn);
    }
  }

  function renderIssuedNumbers() {
    ensureVoucherUiInNumbersTab();
    renderWalletSwitcher();
    if (voucherHistoryBox) {
      voucherHistoryBox.innerHTML = "";
      for (const v of state.voucherHistory) {
        const card = document.createElement("div");
        card.className = "card";
        card.innerHTML = `<strong>${escapeHtml(v.voucherMasked || "****")}</strong><div class="mono-number">${escapeHtml(v.number || "")}</div><div class="muted">${escapeHtml(v.tierLabel || "")}</div>`;
        voucherHistoryBox.appendChild(card);
      }
    }
    if (dom.issuedNumbersList) {
      dom.issuedNumbersList.innerHTML = "";
      for (const item of state.issuedNumbers) {
        const card = document.createElement("div");
        card.className = "card";
        card.innerHTML = `<div class="mono-number" style="color:var(--gold-bright);font-weight:700">${escapeHtml(item.number)}</div><div>${escapeHtml(item.name)}</div><div class="muted">${escapeHtml(item.region || "")}</div>`;
        dom.issuedNumbersList.appendChild(card);
      }
    }
  }

  function renderAll() {
    ensureVoucherUiInNumbersTab();
    ensureCloudUiInSyncTab();
    ensurePrivacyUiInSettingsModal();
    applyThemeAndDirection();

    if (dom.activeUserName) dom.activeUserName.textContent = state.profile.name || "مستخدم سند";
    if (dom.activeUserNumber) dom.activeUserNumber.textContent = state.profile.activated && state.profile.number ? state.profile.number : "غير مفعّل";
    if (dom.profileDisplayName) dom.profileDisplayName.value = state.profile.name || "";
    if (dom.profileRegion) dom.profileRegion.value = state.profile.region || "";
    if (dom.radioStreamUrl) dom.radioStreamUrl.value = state.settings.radioUrl || "";
    if (dom.settingApiUrl) dom.settingApiUrl.value = state.settings.apiUrl || "";
    if (dom.settingWsUrl) dom.settingWsUrl.value = state.settings.wsUrl || "";
    if (dom.settingThemeMode) dom.settingThemeMode.value = state.settings.themeMode || "auto";
    if (dom.settingLanguage) dom.settingLanguage.value = state.settings.language || "ar";
    if (dom.settingRelayOnly) dom.settingRelayOnly.checked = Boolean(state.settings.relayOnly);
    if (dom.settingStealthMode) dom.settingStealthMode.checked = state.settings.presenceMode === "stealth";
    if (dom.settingReadReceipts) dom.settingReadReceipts.checked = Boolean(state.settings.shareReceipts);
    if (dom.settingStealthAiDefault) dom.settingStealthAiDefault.checked = state.settings.stealthAiDefault !== false;
    if (dom.settingDisappearingTtl) dom.settingDisappearingTtl.value = String(state.settings.disappearingTtl || 0);
    if (presenceSelect) presenceSelect.value = state.settings.presenceMode || "online";
    if (shareReceiptsCheckbox) shareReceiptsCheckbox.checked = Boolean(state.settings.shareReceipts);
    if (dom.stealthAiCopilot) dom.stealthAiCopilot.classList.toggle("is-hidden", state.settings.stealthAiDefault === false);

    dom.chatFilterButtons.forEach((btn) => btn.classList.toggle("is-active", btn.dataset.chatFilter === (state.chatFilter || "all")));

    updateNetworkStatus();
    renderStories();
    renderConversations();
    renderContacts();
    renderMessages();
    renderAttachmentsBar();
    renderReplyBar();
    renderChannels();
    renderIssuedNumbers();
    renderCloudStatus();
    renderAiQuota();
    renderAiLog();
    setActiveTab(state.activeTab || "chats");
  }

  function updateNetworkStatus() {
    if (!dom.networkIndicator) return;
    const netOnline = navigator.onLine;
    const mode = state.settings.presenceMode || "online";
    const wsOpen = Boolean(wsClient && wsClient.readyState === WebSocket.OPEN);
    if (!netOnline || mode === "offline") {
      dom.networkIndicator.textContent = "غير متصل";
      dom.networkIndicator.classList.add("pill-offline");
    } else if (mode === "stealth") {
      dom.networkIndicator.textContent = "متخفي";
      dom.networkIndicator.classList.remove("pill-offline");
    } else if (wsOpen) {
      dom.networkIndicator.textContent = "متصل";
      dom.networkIndicator.classList.remove("pill-offline");
    } else if (serverReachable) {
      dom.networkIndicator.textContent = "الخادم متصل";
      dom.networkIndicator.classList.remove("pill-offline");
    } else {
      dom.networkIndicator.textContent = "متصل محلياً";
      dom.networkIndicator.classList.remove("pill-offline");
    }
    if (netOnline && isUnlocked) flushOutbox();
  }

  function queueOutboxMessage(convId, peerNumber, msg) {
    if (isReservedAdminNumber(peerNumber)) return;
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
        const targetMsg = conv?.messages.find((m) => m.id === item.msg.id);
        if (targetMsg) { targetMsg.queued = false; targetMsg.status = "delivered"; }
      } catch (_) {
        remaining.push(item);
      }
    }
    state.outbox = remaining;
    saveState(); renderMessages();
  }

  function scheduleReconnect() {
    if (!isUnlocked || !navigator.onLine) return;
    clearTimeout(reconnectTimer);
    const delay = Math.min(30000, 1500 * (2 ** Math.min(reconnectAttempt, 4)));
    reconnectAttempt += 1;
    reconnectTimer = setTimeout(() => {
      checkServerHealth();
      connectSignaling();
    }, delay);
  }

  function deliverIncomingPacket(pkt) {
    const fromNum = cleanNumber(pkt.from || pkt.msg?.from || "");
    if (!fromNum || isReservedAdminNumber(fromNum)) return;
    const convId = `conv_${fromNum}`;
    let conv = state.conversations.find((c) => c.id === convId);
    if (!conv) {
      conv = { id: convId, title: `رقم ${fromNum}`, peerNumber: fromNum, type: "direct", unread: 0, secret: false, messages: [] };
      state.conversations.unshift(conv);
    }
    const msgId = pkt.msg.id || `msg_${Date.now()}`;
    if (!conv.messages.some((m) => m.id === msgId)) {
      const incomingMsg = {
        id: msgId,
        sender: fromNum,
        text: String(pkt.msg.text || ""),
        audioDataUrl: pkt.msg.audioDataUrl || "",
        fileName: pkt.msg.fileName || "",
        fileUrl: pkt.msg.fileUrl || "",
        replyTo: pkt.msg.replyTo || null,
        timestamp: Number(pkt.msg.timestamp || Date.now()),
        kind: pkt.msg.kind || "text",
        status: "delivered"
      };
      attachMessageToConversation(conv, incomingMsg);
      if (state.activeConversationId !== conv.id) conv.unread = Number(conv.unread || 0) + 1;
    }
    setPeerActivity(fromNum, "idle");
    saveState(); renderConversations();
    if (state.activeConversationId === conv.id) {
      renderMessages();
      sendReadReceiptForConversation(conv);
    }
  }

  function connectSignaling() {
    clearTimeout(reconnectTimer);
    clearInterval(heartbeatTimer);
    if (wsClient) { try { wsClient.close(); } catch (_) {} wsClient = null; }

    let wsUrl = (state.settings.wsUrl || "").trim();
    const apiBase = getApiBase();
    if (!wsUrl && state.profile.activated && state.profile.number && !isReservedAdminNumber(state.profile.number) && state.session.token && apiBase) {
      if (apiBase.startsWith("https://")) wsUrl = `${apiBase.replace("https://", "wss://")}/?num=${encodeURIComponent(state.profile.number)}&token=${encodeURIComponent(state.session.token)}`;
      else if (apiBase.startsWith("http://")) wsUrl = `${apiBase.replace("http://", "ws://")}/?num=${encodeURIComponent(state.profile.number)}&token=${encodeURIComponent(state.session.token)}`;
    }

    if (wsUrl && navigator.onLine) {
      try {
        wsClient = new WebSocket(wsUrl);
        wsClient.onopen = () => {
          reconnectAttempt = 0;
          serverReachable = true;
          if (dom.syncIndicator) dom.syncIndicator.textContent = "مزامنة فورية";
          syncPresenceModeToServer();
          flushOutbox();
          syncInboxFromServer();
          const peer = getActiveConversation()?.peerNumber;
          if (peer) fetchPeerPresence(peer);
          heartbeatTimer = setInterval(() => {
            if (wsClient?.readyState === WebSocket.OPEN) {
              try { wsClient.send(JSON.stringify({ type: "ping" })); } catch (_) {}
              const p = getActiveConversation()?.peerNumber;
              if (p) fetchPeerPresence(p);
            }
          }, 20000);
          updateNetworkStatus();
        };
        wsClient.onmessage = async (event) => {
          try {
            const pkt = JSON.parse(event.data);
            if (pkt.type === "msg" && pkt.msg) deliverIncomingPacket(pkt);
            else if (pkt.type === "activity") setPeerActivity(pkt.from, pkt.activity || "idle");
            else if (pkt.type === "delivery_receipt") {
              for (const conv of state.conversations) {
                const m = (conv.messages || []).find((x) => x.id === pkt.id);
                if (m && m.status !== "read") m.status = "delivered";
              }
              saveState(); renderMessages();
            } else if (pkt.type === "read_receipt") {
              const ids = new Set((pkt.ids || []).map(String));
              for (const conv of state.conversations) for (const m of conv.messages || []) if (!ids.size || ids.has(String(m.id))) m.status = "read";
              saveState(); renderMessages();
            } else if (pkt.type === "delete_msg") {
              for (const conv of state.conversations) conv.messages = (conv.messages || []).filter((m) => m.id !== pkt.msgId);
              saveState(); renderMessages();
            } else if (pkt.type === "webrtc") await handleIncomingWebRtcSignal(pkt);
            else if (pkt.type === "call_signal" && pkt.signal) await handleIncomingWebRtcSignal({ from: pkt.signal.from, signal: pkt.signal });
          } catch (_) {}
        };
        wsClient.onclose = () => {
          if (dom.syncIndicator) dom.syncIndicator.textContent = "مزامنة محلية";
          updateNetworkStatus(); scheduleReconnect();
        };
      } catch (_) {
        if (dom.syncIndicator) dom.syncIndicator.textContent = "مزامنة محلية";
        scheduleReconnect();
      }
    }
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      checkServerHealth();
      updateNetworkStatus();
    }, 15000);
  }

  async function startVoiceRecording() {
    if (mediaRecorder || !navigator.mediaDevices?.getUserMedia) return showToast("المتصفح لا يدعم تسجيل الصوت");
    try {
      voiceStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunks = [];
      mediaRecorder = new MediaRecorder(voiceStream);
      mediaRecorder.ondataavailable = (e) => { if (e.data?.size > 0) audioChunks.push(e.data); };
      mediaRecorder.onstop = () => {
        sendActivity("idle", "");
        const blob = new Blob(audioChunks, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = () => {
          const conv = getActiveConversation();
          if (conv && audioChunks.length) {
            const msg = { id: `msg_${Date.now()}`, sender: state.profile.name, text: `رسالة صوتية (${dom.voiceTimer?.textContent || "00:00"})`, audioDataUrl: reader.result, replyTo: replyTarget, timestamp: Date.now(), kind: "audio", status: "sent" };
            replyTarget = null; renderReplyBar();
            attachMessageToConversation(conv, msg);
            saveState(); renderMessages();
            if (wsClient?.readyState === WebSocket.OPEN && conv.peerNumber && !isReservedAdminNumber(conv.peerNumber)) {
              try { wsClient.send(JSON.stringify({ type: "msg", to: conv.peerNumber, msg })); } catch (_) {}
            }
          }
        };
        reader.readAsDataURL(blob);
      };
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      audioCtx.createMediaStreamSource(voiceStream).connect(analyser);
      mediaRecorder.start();
      sendActivity("recording", "");
      dom.voiceRecorderBar?.classList.remove("is-hidden");
      voiceSeconds = 0;
      if (dom.voiceTimer) dom.voiceTimer.textContent = "00:00";
      voiceTimerId = setInterval(() => {
        voiceSeconds += 1;
        if (dom.voiceTimer) dom.voiceTimer.textContent = `${String(Math.floor(voiceSeconds / 60)).padStart(2, "0")}:${String(voiceSeconds % 60).padStart(2, "0")}`;
        sendActivity("recording", "");
      }, 1000);
      drawWaveform();
    } catch (_) { showToast("تعذر الوصول إلى الميكروفون"); }
  }

  function drawWaveform() {
    if (!analyser || !dom.voiceWaveCanvas) return;
    const ctx = dom.voiceWaveCanvas.getContext("2d");
    const dataArray = new Uint8Array(analyser.frequencyBinCount);
    const renderFrame = () => {
      waveRafId = requestAnimationFrame(renderFrame);
      analyser.getByteFrequencyData(dataArray);
      ctx.clearRect(0, 0, dom.voiceWaveCanvas.width, dom.voiceWaveCanvas.height);
      const bw = dom.voiceWaveCanvas.width / dataArray.length;
      for (let i = 0; i < dataArray.length; i += 1) {
        const h = (dataArray[i] / 255) * dom.voiceWaveCanvas.height;
        ctx.fillStyle = "#f0c978";
        ctx.fillRect(i * bw, dom.voiceWaveCanvas.height - h, bw - 2, h);
      }
    };
    renderFrame();
  }

  function stopVoiceRecording(cancelOnly = false) {
    if (voiceTimerId) clearInterval(voiceTimerId);
    if (waveRafId) cancelAnimationFrame(waveRafId);
    voiceTimerId = null; waveRafId = null;
    if (mediaRecorder && mediaRecorder.state !== "inactive") { if (cancelOnly) audioChunks = []; mediaRecorder.stop(); }
    mediaRecorder = null;
    if (voiceStream) { voiceStream.getTracks().forEach((t) => t.stop()); voiceStream = null; }
    if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
    sendActivity("idle", "");
    dom.voiceRecorderBar?.classList.add("is-hidden");
  }

  function sendWebRtcSignal(to, payload) {
    if (!wsClient || wsClient.readyState !== WebSocket.OPEN || !to || isReservedAdminNumber(to)) return;
    try { wsClient.send(JSON.stringify({ type: "webrtc", to, signal: payload })); } catch (_) {}
  }

  function startCallTimer() {
    stopCallTimer();
    callSeconds = 0;
    if (dom.callDurationLabel) dom.callDurationLabel.textContent = "00:00";
    callDurationTimer = setInterval(() => {
      callSeconds += 1;
      if (dom.callDurationLabel) dom.callDurationLabel.textContent = `${String(Math.floor(callSeconds / 60)).padStart(2, "0")}:${String(callSeconds % 60).padStart(2, "0")}`;
    }, 1000);
  }

  function stopCallTimer() {
    if (callDurationTimer) clearInterval(callDurationTimer);
    callDurationTimer = null;
  }

  async function initPeerConnection(withVideo, peerNum) {
    peerConnection = new RTCPeerConnection({ iceServers: rtcIceServers, iceTransportPolicy: state.settings.relayOnly ? "relay" : "all" });
    callLocalStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: withVideo ? { facingMode: cameraFacing } : false });
    if (dom.localVideo) { dom.localVideo.srcObject = withVideo ? callLocalStream : null; dom.localVideo.classList.toggle("is-hidden", !withVideo); }
    callLocalStream.getTracks().forEach((t) => peerConnection.addTrack(t, callLocalStream));
    peerConnection.ontrack = (event) => {
      const [stream] = event.streams;
      if (!stream) return;
      if (dom.remoteAudio) dom.remoteAudio.srcObject = stream;
      if (withVideo && dom.remoteVideo) dom.remoteVideo.srcObject = stream;
    };
    peerConnection.onicecandidate = (event) => {
      if (event.candidate && peerNum) sendWebRtcSignal(peerNum, { kind: "candidate", candidate: event.candidate });
    };
    peerConnection.onconnectionstatechange = () => {
      if (peerConnection && dom.callStateLabel) dom.callStateLabel.textContent = peerConnection.connectionState;
      if (peerConnection?.connectionState === "connected") startCallTimer();
    };
  }

  async function acceptIncomingCall() {
    if (!pendingIncomingSignal) return;
    const { fromNum, sig } = pendingIncomingSignal;
    pendingIncomingSignal = null;
    dom.incomingCallControls?.classList.add("is-hidden");
    callPeerNumber = fromNum; callWithVideo = Boolean(sig.withVideo);
    if (dom.callStateLabel) dom.callStateLabel.textContent = "جاري الربط...";
    await initPeerConnection(callWithVideo, fromNum);
    await peerConnection.setRemoteDescription(sig.sdp);
    for (const c of pendingIceCandidates) await peerConnection.addIceCandidate(c).catch(() => {});
    pendingIceCandidates = [];
    const answer = await peerConnection.createAnswer();
    await peerConnection.setLocalDescription(answer);
    sendWebRtcSignal(fromNum, { kind: "answer", sdp: peerConnection.localDescription });
    if (dom.callStateLabel) dom.callStateLabel.textContent = "متصل";
  }

  async function handleIncomingWebRtcSignal(pkt) {
    const sig = pkt.signal;
    if (!sig) return;
    const fromNum = String(pkt.from || "");
    if (sig.kind === "offer" && sig.sdp) {
      pendingIncomingSignal = { fromNum, sig };
      callPeerNumber = fromNum; callWithVideo = Boolean(sig.withVideo);
      dom.callModal?.classList.remove("is-hidden");
      dom.incomingCallControls?.classList.remove("is-hidden");
      if (dom.callPeerLabel) dom.callPeerLabel.textContent = `رقم ${fromNum}`;
      if (dom.callStateLabel) dom.callStateLabel.textContent = "مكالمة واردة";
    } else if (sig.kind === "answer" && sig.sdp && peerConnection) {
      await peerConnection.setRemoteDescription(sig.sdp);
      for (const c of pendingIceCandidates) await peerConnection.addIceCandidate(c).catch(() => {});
      pendingIceCandidates = [];
      if (dom.callStateLabel) dom.callStateLabel.textContent = "متصل";
      startCallTimer();
    } else if (sig.kind === "candidate" && sig.candidate) {
      if (peerConnection?.remoteDescription) await peerConnection.addIceCandidate(sig.candidate).catch(() => {});
      else pendingIceCandidates.push(sig.candidate);
    } else if (sig.kind === "hangup") hangupCall(false);
  }

  async function startCall(withVideo) {
    const conv = getActiveConversation();
    if (!conv) return;
    const peerNum = cleanNumber(conv.peerNumber);
    if (!peerNum || isReservedAdminNumber(peerNum)) return showToast("لا يمكن الاتصال بهذا الرقم");
    hangupCall(false);
    callPeerNumber = peerNum; callWithVideo = withVideo;
    dom.callModal?.classList.remove("is-hidden");
    dom.incomingCallControls?.classList.add("is-hidden");
    if (dom.callPeerLabel) dom.callPeerLabel.textContent = conv.title;
    if (dom.callStateLabel) dom.callStateLabel.textContent = "جاري التهيئة";
    micMuted = false; camDisabled = !withVideo;
    try {
      await initPeerConnection(withVideo, callPeerNumber);
      const offer = await peerConnection.createOffer();
      await peerConnection.setLocalDescription(offer);
      if (dom.sdpIo) dom.sdpIo.value = JSON.stringify(peerConnection.localDescription);
      sendWebRtcSignal(callPeerNumber, { kind: "offer", sdp: peerConnection.localDescription, withVideo });
      if (dom.callStateLabel) dom.callStateLabel.textContent = "بانتظار الرد";
    } catch (_) {
      if (dom.callStateLabel) dom.callStateLabel.textContent = "تعذر بدء الاتصال";
    }
  }

  function hangupCall(notifyPeer = true) {
    stopCallTimer();
    pendingIncomingSignal = null;
    dom.incomingCallControls?.classList.add("is-hidden");
    if (notifyPeer && callPeerNumber) sendWebRtcSignal(callPeerNumber, { kind: "hangup" });
    callPeerNumber = ""; pendingIceCandidates = [];
    if (peerConnection) { peerConnection.close(); peerConnection = null; }
    if (callLocalStream) { callLocalStream.getTracks().forEach((t) => t.stop()); callLocalStream = null; }
    if (dom.localVideo) dom.localVideo.srcObject = null;
    if (dom.remoteVideo) dom.remoteVideo.srcObject = null;
    if (dom.remoteAudio) dom.remoteAudio.srcObject = null;
    dom.callModal?.classList.add("is-hidden");
  }

  async function handleAiChatSubmit(e) {
    e.preventDefault();
    const prompt = (dom.aiPromptInput?.value || "").trim();
    if (!prompt) return;
    const apiBase = getApiBase();
    if (!apiBase || !state.session.token) return showToast("يلزم رقم عميل مفعّل لاستخدام سند الذكي");
    state.aiHistory.push({ role: "user", content: prompt });
    renderAiLog();
    if (dom.aiPromptInput) dom.aiPromptInput.value = "";
    try {
      const resp = await fetch(`${apiBase}/ai/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${state.session.token}` },
        body: JSON.stringify({ prompt, history: state.aiHistory.slice(-6) })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) return showToast(data.error || "تعذر التواصل مع سند الذكي");
      state.aiHistory.push({ role: "assistant", content: data.reply || "" });
      if (data.quota) state.aiQuota = data.quota;
      saveState(); syncCoreBridge(); renderAiQuota(); renderAiLog();
    } catch (_) {
      showToast("تعذر الاتصال بخادم سند الذكي");
    }
  }

  function handleCopilotAction(action) {
    const current = (dom.messageInput?.value || "").trim();
    if (action === "smart-reply") {
      if (dom.messageInput) dom.messageInput.value = "تم الاستلام، سنوافيك بالتفاصيل فوراً.";
      showToast("تم إدراج رد مقترح");
    } else if (action === "polish") {
      if (!current) return showToast("اكتب نصاً أولاً لتحسين صياغته");
      if (dom.messageInput) dom.messageInput.value = current.replace(/\s+/g, " ").trim();
      showToast("تم تنقيح الصياغة");
    } else if (action === "summarize") {
      const conv = getActiveConversation();
      const lastMsgs = (conv?.messages || []).slice(-3).map((m) => m.text).filter(Boolean).join(" | ");
      showToast(lastMsgs ? `ملخص: ${lastMsgs.slice(0, 120)}` : "لا توجد رسائل كافية للتلخيص");
    } else if (action === "ephemeral") {
      state.settings.disappearingTtl = state.settings.disappearingTtl ? 0 : 300;
      saveState();
      showToast(state.settings.disappearingTtl ? "تم تفعيل الرسائل المؤقتة (5 دقائق)" : "تم إيقاف الرسائل المؤقتة");
    }
  }

  function bindSubtabs() {
    document.querySelectorAll("[data-settings-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.settingsTab;
        document.querySelectorAll("[data-settings-tab]").forEach((b) => b.classList.toggle("is-active", b === btn));
        document.querySelectorAll(".settings-panel").forEach((p) => p.classList.toggle("is-hidden", p.id !== `settings-panel-${target}`));
      });
    });

    document.querySelectorAll("[data-business-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.dataset.businessTab;
        document.querySelectorAll("[data-business-tab]").forEach((b) => b.classList.toggle("is-active", b === btn));
        document.querySelectorAll(".business-panel").forEach((p) => p.classList.toggle("is-hidden", p.id !== `business-panel-${target}`));
      });
    });
  }

  function bindEvents() {
    bindSubtabs();

    dom.pinForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const pin = dom.pinInput?.value.trim() || "";
      if (!pin) return;
      if (!state.security.pinVerifyB64) {
        const confirmPin = dom.pinConfirmInput?.value.trim() || "";
        if (pin !== confirmPin) return showToast("رمزا المرور غير متطابقين");
        const hashed = await hashPin(pin);
        state.security.pinSaltB64 = hashed.saltB64; state.security.pinVerifyB64 = hashed.verifyB64;
        saveState(); unlockApp(); return;
      }
      const check = await hashPin(pin, state.security.pinSaltB64);
      if (check.verifyB64 === state.security.pinVerifyB64) unlockApp();
      else { if (dom.lockStatus) dom.lockStatus.textContent = "رمز المرور غير صحيح"; showToast("تعذر فتح القفل"); }
    });

    dom.pinResetBtn?.addEventListener("click", () => {
      setActiveTab("sync"); dom.lockScreen?.classList.add("is-hidden"); dom.mainShell?.classList.remove("is-hidden");
      showToast("الصق حزمة الاستعادة المشفرة في تبويب المزامنة");
    });

    dom.faceEnrollBtn?.addEventListener("click", async () => {
      await startFaceCamera(); const sig = captureFaceSignature();
      if (sig) { state.security.faceSignature = sig; saveState(); if (dom.faceStatus) dom.faceStatus.textContent = "تم التسجيل"; showToast("تم حفظ بصمة الوجه محلياً"); }
    });
    dom.faceVerifyBtn?.addEventListener("click", async () => {
      await startFaceCamera(); const sig = captureFaceSignature();
      if (!sig || !state.security.faceSignature) return showToast("لا توجد بصمة وجه مسجلة");
      if (compareSignatures(sig, state.security.faceSignature) >= 0.72) unlockApp();
      else showToast("لم تتم مطابقة الوجه بدقة كافية");
    });
    dom.faceStopBtn?.addEventListener("click", stopFaceCamera);
    dom.btnLockNow?.addEventListener("click", lockApp);
    dom.btnOpenContacts?.addEventListener("click", () => setActiveTab("contacts"));

    dom.btnShareApp?.addEventListener("click", async () => {
      const shareData = { title: "سند", text: "تطبيق سند للمراسلة والاتصال المشفر", url: window.location.href };
      if (navigator.share) { try { await navigator.share(shareData); return; } catch (_) {} }
      try { await navigator.clipboard.writeText(window.location.href); showToast("تم نسخ رابط سند"); } catch (_) {}
    });

    dom.tabButtons.forEach((btn) => btn.addEventListener("click", () => setActiveTab(btn.dataset.tab)));
    dom.searchConversations?.addEventListener("input", renderConversations);
    dom.chatFilterButtons.forEach((btn) => {
      btn.addEventListener("click", () => { state.chatFilter = btn.dataset.chatFilter || "all"; saveState(); renderAll(); });
    });

    dom.btnAddStory?.addEventListener("click", () => {
      const text = prompt("اكتب نص حالتك اليومية:");
      if (!text || !text.trim()) return;
      state.stories.unshift({ id: `st_${Date.now()}`, author: state.profile.name || "حالتي", text: text.trim(), createdAt: Date.now() });
      state.stories = state.stories.slice(0, 20);
      saveState(); renderStories(); showToast("تم نشر الحالة");
    });

    dom.searchContacts?.addEventListener("input", renderContacts);
    dom.btnAddContact?.addEventListener("click", async () => {
      const num = cleanNumber(prompt("أدخل رقم جهة الاتصال:"));
      if (!num) return showToast("رقم غير صالح");
      const name = (prompt("الاسم (اختياري):") || `مستخدم ${num}`).trim();
      if (!state.contacts.some((c) => c.number === num)) {
        state.contacts.unshift({ id: `cnt_${Date.now()}`, name, number: num, region: "", favorite: false, blocked: false });
        saveState(); renderContacts();
      }
      await openVerifiedPeer(num, "chat");
    });
    dom.btnSyncContacts?.addEventListener("click", () => { renderContacts(); showToast("تمت مزامنة جهات الاتصال المحلية"); });

    dom.btnNewChat?.addEventListener("click", async () => {
      const peerNumber = prompt("أدخل رقم سند المستهدف:");
      const clean = cleanNumber(peerNumber);
      if (!clean) return showToast("رقم غير صالح");
      await openVerifiedPeer(clean, "chat");
    });

    document.getElementById("btn-add-contact-verify")?.addEventListener("click", async () => openVerifiedPeer(document.getElementById("contact-number-input")?.value || "", "chat"));
    document.getElementById("btn-start-call-verify")?.addEventListener("click", async () => openVerifiedPeer(document.getElementById("call-number-input")?.value || "", "call"));

    document.getElementById("voucher-redeem-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const input = document.getElementById("voucher-code-input");
      const tierSel = document.getElementById("voucher-tier-select");
      await redeemVoucher(input?.value || "", tierSel?.value || "T1", dom.profileDisplayName?.value, dom.profileRegion?.value);
      if (input) input.value = "";
    });

    dom.oneTimeActivationForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      await redeemVoucher(dom.activationVoucherCode?.value || "", state.session.tierId || "T1", dom.profileDisplayName?.value, dom.profileRegion?.value);
      if (dom.activationVoucherCode) dom.activationVoucherCode.value = "";
    });

    dom.btnSwitchActiveNumber?.addEventListener("click", () => {
      const nums = Array.from(new Set([...(state.session.numbers || []), ...(state.issuedNumbers || []).map((x) => x.number)].map(sanitizeLegacyNumber).filter(Boolean)));
      if (nums.length < 2) return showToast("لا يوجد رقم بديل للتبديل");
      const idx = nums.indexOf(cleanNumber(state.profile.number));
      switchActiveNumber(nums[(idx + 1) % nums.length]);
    });

    document.querySelectorAll("[data-tier]").forEach((btn) => btn.addEventListener("click", () => createOrderRequest("number", btn.dataset.tier)));
    document.querySelectorAll("[data-cloud]").forEach((btn) => btn.addEventListener("click", () => activateCloudSubscription(btn.dataset.cloud)));
    document.querySelectorAll("[data-ai]").forEach((btn) => btn.addEventListener("click", () => topupAiQuota(btn.dataset.ai)));

    dom.btnStealthAiBar?.addEventListener("click", () => dom.stealthAiCopilot?.classList.toggle("is-hidden"));
    document.querySelectorAll("[data-copilot-action]").forEach((btn) => btn.addEventListener("click", () => handleCopilotAction(btn.dataset.copilotAction)));
    document.querySelectorAll("[data-ai-preset]").forEach((btn) => btn.addEventListener("click", () => {
      if (dom.aiPromptInput) { dom.aiPromptInput.value = btn.dataset.aiPreset || ""; dom.aiPromptInput.focus(); }
    }));

    dom.aiChatForm?.addEventListener("submit", handleAiChatSubmit);
    dom.btnCancelReply?.addEventListener("click", () => { replyTarget = null; renderReplyBar(); });
    dom.btnClearAttachments?.addEventListener("click", () => { pendingAttachments = []; renderAttachmentsBar(); });
    dom.messageInput?.addEventListener("input", () => { if (dom.messageInput.value.trim()) triggerTypingActivity(); else sendActivity("idle", ""); });

    dom.messageForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const text = dom.messageInput?.value.trim() || "";
      const conv = getActiveConversation();
      if ((!text && !pendingAttachments.length) || !conv) return;
      const peerNum = cleanNumber(conv.peerNumber);
      if (peerNum && isReservedAdminNumber(peerNum)) return showToast("لا يمكن إرسال رسائل لرقم إداري محجوز");

      const sentRealtime = Boolean(wsClient?.readyState === WebSocket.OPEN && peerNum);
      if (text) {
        const msg = { id: `msg_${Date.now()}`, sender: state.profile.name, text, replyTo: replyTarget, timestamp: Date.now(), kind: "text", status: sentRealtime ? "sent" : "queued", queued: !sentRealtime && Boolean(peerNum) };
        attachMessageToConversation(conv, msg);
        if (sentRealtime) {
          try { wsClient.send(JSON.stringify({ type: "msg", to: peerNum, msg })); } catch (_) { msg.queued = true; queueOutboxMessage(conv.id, peerNum, msg); }
        } else if (peerNum) queueOutboxMessage(conv.id, peerNum, msg);
      }

      for (const file of pendingAttachments) {
        const fileUrl = await uploadFileToCloud(file);
        const fMsg = { id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, sender: state.profile.name, text: `تم إرفاق ملف (${Math.ceil(file.size / 1024)} ك.ب)`, fileName: file.name, fileUrl: fileUrl || "", replyTo: replyTarget, timestamp: Date.now(), kind: "file", status: sentRealtime ? "sent" : "queued" };
        attachMessageToConversation(conv, fMsg);
        if (sentRealtime) {
          try { wsClient.send(JSON.stringify({ type: "msg", to: peerNum, msg: fMsg })); } catch (_) {}
        }
      }

      pendingAttachments = []; replyTarget = null;
      if (dom.messageInput) dom.messageInput.value = "";
      sendActivity("idle", "");
      saveState(); renderAttachmentsBar(); renderReplyBar(); renderMessages();
    });

    dom.btnAttachFile?.addEventListener("click", () => dom.fileInput?.click());
    dom.fileInput?.addEventListener("change", () => {
      const files = Array.from(dom.fileInput.files || []);
      if (!files.length) return;
      pendingAttachments = [...pendingAttachments, ...files].slice(0, 15);
      dom.fileInput.value = ""; renderAttachmentsBar();
    });

    dom.btnVoiceRecord?.addEventListener("click", startVoiceRecording);
    dom.btnVoiceStop?.addEventListener("click", () => stopVoiceRecording(false));
    dom.btnVoiceCancel?.addEventListener("click", () => stopVoiceRecording(true));
    dom.btnClearThread?.addEventListener("click", () => { const conv = getActiveConversation(); if (conv) { conv.messages = []; saveState(); renderMessages(); } });

    dom.btnAudioCall?.addEventListener("click", () => startCall(false));
    dom.btnVideoCall?.addEventListener("click", () => startCall(true));
    dom.btnGroupCall?.addEventListener("click", () => { setActiveTab("channels"); showToast("اختر غرفة مكالمات جماعية أو أنشئ واحدة"); });
    dom.btnCreateGroupCall?.addEventListener("click", () => {
      const name = prompt("اسم غرفة المكالمات الجماعية:");
      if (!name) return;
      state.channels.unshift({ id: `gc_${Date.now()}`, name: name.trim(), kind: "مكالمة جماعية", members: 1 });
      saveState(); renderChannels();
    });
    dom.btnAcceptCall?.addEventListener("click", acceptIncomingCall);
    dom.btnRejectCall?.addEventListener("click", () => hangupCall(true));
    dom.btnHangupCall?.addEventListener("click", () => hangupCall(true));
    dom.btnToggleMic?.addEventListener("click", () => { if (!callLocalStream) return; micMuted = !micMuted; callLocalStream.getAudioTracks().forEach((t) => (t.enabled = !micMuted)); dom.btnToggleMic.textContent = micMuted ? "إلغاء الكتم" : "كتم الصوت"; });
    dom.btnToggleCam?.addEventListener("click", () => { if (!callLocalStream) return; camDisabled = !camDisabled; callLocalStream.getVideoTracks().forEach((t) => (t.enabled = !camDisabled)); dom.btnToggleCam.textContent = camDisabled ? "تشغيل الكاميرا" : "إيقاف الكاميرا"; });
    dom.btnSwitchCam?.addEventListener("click", async () => { if (!callWithVideo) return; cameraFacing = cameraFacing === "user" ? "environment" : "user"; if (callPeerNumber) await startCall(true); });
    dom.btnToggleSpeaker?.addEventListener("click", () => { speakerBoost = !speakerBoost; if (dom.remoteAudio) dom.remoteAudio.volume = speakerBoost ? 1.0 : 0.7; showToast(speakerBoost ? "تم تفعيل مكبر الصوت" : "الوضع العادي للسماعة"); });

    dom.btnCreateChannel?.addEventListener("click", () => {
      const name = prompt("اسم القناة أو الغرفة الخاصة:");
      if (!name) return;
      state.channels.unshift({ id: `ch_${Date.now()}`, name: name.trim(), kind: "غرفة خاصة", members: 1 });
      saveState(); renderChannels();
    });
    dom.btnCreateClosedRoom?.addEventListener("click", () => {
      const name = prompt("اسم الغرفة المغلقة:");
      if (!name) return;
      state.channels.unshift({ id: `rm_${Date.now()}`, name: name.trim(), kind: "غرفة مغلقة", members: 1 });
      saveState(); renderChannels();
    });

    dom.numberIssueForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.profile.name = dom.profileDisplayName?.value.trim() || "مستخدم سند";
      state.profile.region = dom.profileRegion?.value.trim() || "الساحل الغربي";
      saveState(); syncCoreBridge(); renderAll(); showToast("تم حفظ بيانات الهوية. استخدم القسيمة لإصدار رقم جديد");
    });

    dom.btnExportIdentity?.addEventListener("click", () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(state.profile, null, 2)], { type: "application/json" }));
      const a = document.createElement("a"); a.href = url; a.download = `sanad-identity-${state.profile.number || "pending"}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    dom.btnRadioPlay?.addEventListener("click", () => { const u = dom.radioStreamUrl?.value.trim(); if (!u) return; state.settings.radioUrl = u; saveState(); if (dom.radioAudio) { dom.radioAudio.src = u; dom.radioAudio.play().catch(() => showToast("تعذر تشغيل البث")); } });
    dom.btnRadioStop?.addEventListener("click", () => { if (dom.radioAudio) { dom.radioAudio.pause(); dom.radioAudio.removeAttribute("src"); } });

    dom.btnExportBundle?.addEventListener("click", async () => {
      const pass = dom.bundlePassphrase?.value || "";
      if (pass.length < 4) return showToast("أدخل كلمة مرور للحزمة");
      if (dom.bundleIo) dom.bundleIo.value = await encryptWithPassphrase(JSON.stringify(state), pass);
      showToast("تم تصدير الحزمة المشفرة");
    });
    dom.btnImportBundle?.addEventListener("click", async () => {
      const pass = dom.bundlePassphrase?.value || "";
      const raw = dom.bundleIo?.value.trim() || "";
      if (!pass || !raw) return showToast("أدخل كلمة المرور والحزمة");
      try { state = mergeLegacyObjects(cloneDefaultState(), JSON.parse(await decryptWithPassphrase(raw, pass))); saveState(); syncCoreBridge(); renderAll(); showToast("تم استيراد الحزمة ودمجها"); }
      catch (_) { showToast("فشل فك تشفير الحزمة"); }
    });

    dom.btnCreateOffer?.addEventListener("click", () => startCall(false));
    dom.btnApplySdp?.addEventListener("click", async () => {
      if (!peerConnection || !dom.sdpIo) return;
      try {
        const desc = JSON.parse(dom.sdpIo.value.trim());
        await peerConnection.setRemoteDescription(desc);
        if (desc.type === "offer") { const ans = await peerConnection.createAnswer(); await peerConnection.setLocalDescription(ans); dom.sdpIo.value = JSON.stringify(peerConnection.localDescription); }
        showToast("تم تطبيق بيان الاتصال");
      } catch (_) { showToast("بيان الاتصال غير صالح"); }
    });

    dom.btnOpenSettings?.addEventListener("click", () => {
      ensurePrivacyUiInSettingsModal();
      if (presenceSelect) presenceSelect.value = state.settings.presenceMode || "online";
      if (shareReceiptsCheckbox) shareReceiptsCheckbox.checked = Boolean(state.settings.shareReceipts);
      dom.settingsModal?.classList.remove("is-hidden");
    });
    dom.btnCloseSettings?.addEventListener("click", () => dom.settingsModal?.classList.add("is-hidden"));

    dom.settingsForm?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.settings.apiUrl = dom.settingApiUrl?.value.trim() || "";
      state.settings.wsUrl = dom.settingWsUrl?.value.trim() || "";
      state.settings.themeMode = dom.settingThemeMode?.value || "auto";
      state.settings.language = dom.settingLanguage?.value || "ar";
      state.settings.relayOnly = Boolean(dom.settingRelayOnly?.checked);
      state.settings.stealthAiDefault = dom.settingStealthAiDefault ? Boolean(dom.settingStealthAiDefault.checked) : true;
      state.settings.disappearingTtl = Number(dom.settingDisappearingTtl?.value || 0);
      if (dom.settingStealthMode?.checked) state.settings.presenceMode = "stealth";
      else if (presenceSelect) state.settings.presenceMode = presenceSelect.value || "online";
      state.settings.shareReceipts = dom.settingReadReceipts ? Boolean(dom.settingReadReceipts.checked) : Boolean(shareReceiptsCheckbox?.checked);
      saveState(); syncCoreBridge(); renderAll(); checkServerHealth(); fetchRtcConfig(); syncPresenceModeToServer(); connectSignaling();
      dom.settingsModal?.classList.add("is-hidden"); showToast("تم حفظ الإعدادات");
    });

    dom.btnRunMigration?.addEventListener("click", () => {
      const { migratedCount } = migrateFromLegacyKeys(state);
      renderAll();
      showToast(migratedCount > 0 ? `تم ترحيل بيانات ${migratedCount} مفتاح قديم` : "لا توجد مفاتيح قديمة إضافية");
    });

    window.addEventListener("online", () => { checkServerHealth(); updateNetworkStatus(); connectSignaling(); });
    window.addEventListener("offline", updateNetworkStatus);
    window.addEventListener("beforeunload", () => {
      clearTimeout(reconnectTimer); clearInterval(heartbeatTimer); clearInterval(expirySweepTimer);
      sendActivity("idle", ""); stopFaceCamera(); stopVoiceRecording(true); hangupCall(false);
    });
  }

  async function init() {
    state = loadState();
    applyThemeAndDirection();
    sweepExpiredMessages();
    await ensureIdentityKeys();
    ensureVoucherUiInNumbersTab();
    ensureCloudUiInSyncTab();
    ensurePrivacyUiInSettingsModal();
    syncCoreBridge();
    bindEvents();
    syncPinModeUi();
    setActiveTab(state.activeTab || "chats");
    document.body.classList.remove("sanad-booting");
    if (state.security.faceSignature && dom.faceStatus) dom.faceStatus.textContent = "مسجّل";
    updateNetworkStatus();
    checkServerHealth();
    expirySweepTimer = setInterval(sweepExpiredMessages, 15000);
    if (isUnlocked) renderAll();

    window.SanadApp = {
      verifyRegisteredNumber,
      redeemVoucher,
      openVerifiedPeer,
      switchActiveNumber,
      resetForNewEpoch,
      topupAiQuota,
      activateCloudSubscription,
      setActiveTab,
      sweepExpiredMessages,
      checkServerHealth
    };
  }

  document.addEventListener("DOMContentLoaded", init);
})();
