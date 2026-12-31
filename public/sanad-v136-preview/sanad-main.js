(() => {
  "use strict";

  const STORAGE_KEY = "sanad_global_unified_v136_pro";
  const EPOCH_KEY = "sanad_server_epoch_v136";
  const LEGACY_KEYS = [
    "sanad_v136_state",
    "sanad_settings_v1",
    "sanad_store",
    "sanad_session_token",
    "sanad_active_number",
    "sanad_vouchers_log"
  ];
  const IDLE_LOCK_MS = 15 * 60 * 1000;

  const RESERVED_ADMIN_NUMBERS = new Set([
    "88888888",
    "88880001",
    "88880007",
    "88880008",
    "88889999"
  ]);

  const state = {
    lang: "ar",
    themeMode: "auto",
    autoCollapseTabs: true,
    relayOnly: false,
    apiUrl: "",
    wsUrl: "",
    radioUrl: "",
    activeTab: "chats",
    locked: true,
    pinHash: "",
    token: "",
    serverEpoch: "",
    profile: {
      displayName: "",
      region: "",
      number: "",
      numbers: [],
      tierId: ""
    },
    lastActivity: Date.now()
  };

  let themeTimer = null;
  let idleTimer = null;
  let wsSocket = null;
  let wsReconnectTimer = null;

  const $ = (id) => document.getElementById(id);

  function cleanNumber(raw) {
    return String(raw || "")
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
      .replace(/[^\d]/g, "");
  }

  function isReservedAdminNumber(num) {
    return RESERVED_ADMIN_NUMBERS.has(cleanNumber(num));
  }

  function showToast(message, type = "info") {
    const container = $("toast-container");
    if (!container || !message) return;
    const item = document.createElement("div");
    item.className = `toast toast-${type}`;
    item.textContent = message;
    container.appendChild(item);
    requestAnimationFrame(() => item.classList.add("is-visible"));
    setTimeout(() => {
      item.classList.remove("is-visible");
      setTimeout(() => item.remove(), 260);
    }, 3200);
  }

  async function sha256Hex(input) {
    if (window.crypto?.subtle) {
      const buf = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest("SHA-256", buf);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    let h = 2166136261;
    for (let i = 0; i < input.length; i += 1) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16);
  }

  function getApiBase() {
    const custom = (state.apiUrl || "").trim().replace(/\/+$/, "");
    if (custom) return custom;
    return window.location.origin;
  }

  function readStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function sanitizeProfile(prof) {
    const rawNums = Array.isArray(prof?.numbers) ? prof.numbers : [];
    const numbers = Array.from(
      new Set(rawNums.map(cleanNumber).filter((n) => n && !isReservedAdminNumber(n)))
    );
    const active = cleanNumber(prof?.number);
    const safeNumber = active && !isReservedAdminNumber(active) ? active : (numbers[0] || "");
    if (safeNumber && !numbers.includes(safeNumber)) numbers.unshift(safeNumber);
    return {
      displayName: String(prof?.displayName || "").slice(0, 80),
      region: String(prof?.region || "").slice(0, 80),
      number: safeNumber,
      numbers,
      tierId: String(prof?.tierId || "").slice(0, 16)
    };
  }

  function writeStorage(patch = {}) {
    state.profile = sanitizeProfile(state.profile);
    const current = readStorage();
    const next = {
      ...current,
      serverEpoch: state.serverEpoch,
      settings: {
        ...(current.settings || {}),
        language: state.lang,
        themeMode: state.themeMode,
        autoCollapseTabs: state.autoCollapseTabs,
        relayOnly: state.relayOnly,
        apiUrl: state.apiUrl,
        wsUrl: state.wsUrl,
        radioUrl: state.radioUrl
      },
      security: {
        ...(current.security || {}),
        pinHash: state.pinHash,
        token: state.token
      },
      profile: state.profile,
      ...patch
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (_) {}
  }

  async function purgeClientData(keepPinAndTheme = false) {
    const preservedPin = keepPinAndTheme ? state.pinHash : "";
    const preservedTheme = keepPinAndTheme ? state.themeMode : "auto";
    const preservedLang = keepPinAndTheme ? state.lang : "ar";

    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(EPOCH_KEY);
      for (const k of LEGACY_KEYS) localStorage.removeItem(k);
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const key = localStorage.key(i);
        if (key && /^sanad_/i.test(key)) localStorage.removeItem(key);
      }
      sessionStorage.clear();
    } catch (_) {}

    if (window.caches?.keys) {
      try {
        const names = await caches.keys();
        await Promise.all(names.filter((n) => /sanad/i.test(n)).map((n) => caches.delete(n)));
      } catch (_) {}
    }

    state.token = "";
    state.pinHash = preservedPin;
    state.themeMode = preservedTheme;
    state.lang = preservedLang;
    state.profile = { displayName: "", region: "", number: "", numbers: [], tierId: "" };
    disconnectWs();
    writeStorage();
    hydrateFormInputs();
    applyLang(state.lang);
    applyTheme();
  }

  function migrateLegacyData() {
    let migrated = 0;
    const current = readStorage();
    for (const key of LEGACY_KEYS) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          current.legacy = { ...(current.legacy || {}), [key]: parsed };
          if (!current.settings?.language && parsed.language) state.lang = parsed.language;
          if (!current.settings?.radioUrl && parsed.radioUrl) state.radioUrl = parsed.radioUrl;
          migrated += 1;
        }
      } catch (_) {}
    }
    writeStorage({ legacy: current.legacy });
    showToast(migrated ? `تم ترحيل ${migrated} سجل` : "لا توجد بيانات قديمة للترحيل", "info");
  }

  function resolveTheme(mode) {
    if (mode === "light" || mode === "dark") return mode;
    const hour = new Date().getHours();
    const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    if (hour >= 6 && hour < 18 && !prefersDark) return "light";
    if (hour >= 18 || hour < 6) return "dark";
    return prefersDark ? "dark" : "light";
  }

  function applyTheme() {
    const effective = resolveTheme(state.themeMode);
    document.body.dataset.theme = effective;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = effective === "dark" ? "#0f172a" : "#f6f7fb";
  }

  function applyLang(lang) {
    state.lang = lang || "ar";
    if (window.SanadI18n?.applyLanguage) {
      window.SanadI18n.applyLanguage(state.lang);
      return;
    }
    const rtl = new Set(["ar", "fa", "ur", "ku"]).has(state.lang);
    document.documentElement.lang = state.lang;
    document.documentElement.dir = rtl ? "rtl" : "ltr";
  }

  function syncNetworkBadge(wsConnected = false) {
    const badge = $("network-indicator");
    if (!badge) return;
    const online = navigator.onLine;
    const active = online && (wsConnected || Boolean(wsSocket && wsSocket.readyState === 1));
    badge.classList.toggle("pill-online", active);
    badge.classList.toggle("pill-offline", !active);
    const key = active ? "online" : "offline";
    badge.dataset.i18n = key;
    badge.textContent = window.SanadI18n?.t(state.lang, key) || (active ? "متصل" : "غير متصل");
  }

  function setTab(tabName, { collapseAfter = true } = {}) {
    if (!tabName) return;
    state.activeTab = tabName;

    document.querySelectorAll(".tab-btn, .dock-btn").forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("is-hidden", panel.id !== `tab-${tabName}`);
    });

    if (collapseAfter && state.autoCollapseTabs && window.innerWidth < 900) {
      document.querySelector(".sidebar")?.classList.remove("is-open");
    }
  }

  function toggleSettings(open, subTab = "general") {
    const modal = $("settings-modal");
    if (!modal) return;
    modal.classList.toggle("is-hidden", !open);
    if (!open) return;

    document.querySelectorAll(".subtab-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.settingsTab === subTab);
    });
    $("settings-panel-general")?.classList.toggle("is-hidden", subTab !== "general");
    $("settings-panel-radio")?.classList.toggle("is-hidden", subTab !== "radio");
  }

  function closeAllModals() {
    toggleSettings(false);
    $("call-modal")?.classList.add("is-hidden");
  }

  function setLocked(locked) {
    state.locked = Boolean(locked);
    $("lock-screen")?.classList.toggle("is-active", state.locked);
    $("lock-screen")?.classList.toggle("is-hidden", !state.locked);
    $("main-shell")?.classList.toggle("is-hidden", state.locked);
    $("main-shell")?.classList.toggle("is-active", !state.locked);
    if (state.locked) {
      stopRadio();
      closeAllModals();
      disconnectWs();
    } else {
      connectWs();
    }
  }

  function stopRadio() {
    const audio = $("radio-audio");
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
  }

  function playRadio() {
    const input = $("radio-stream-url");
    const audio = $("radio-audio");
    const url = (input?.value || state.radioUrl || "").trim();
    if (!url || !audio) {
      showToast("أدخل رابط البث أولاً", "warn");
      return;
    }
    state.radioUrl = url;
    writeStorage();
    audio.src = url;
    audio.play().catch(() => showToast("تعذر تشغيل البث المباشر", "warn"));
  }

  function hydrateFormInputs() {
    state.profile = sanitizeProfile(state.profile);

    if ($("setting-api-url")) $("setting-api-url").value = state.apiUrl;
    if ($("setting-ws-url")) $("setting-ws-url").value = state.wsUrl;
    if ($("setting-theme-mode")) $("setting-theme-mode").value = state.themeMode;
    if ($("setting-language")) $("setting-language").value = state.lang;
    if ($("setting-auto-collapse")) $("setting-auto-collapse").checked = state.autoCollapseTabs;
    if ($("setting-relay-only")) $("setting-relay-only").checked = state.relayOnly;
    if ($("radio-stream-url")) $("radio-stream-url").value = state.radioUrl;
    if ($("profile-display-name")) $("profile-display-name").value = state.profile.displayName;
    if ($("profile-region")) $("profile-region").value = state.profile.region;

    const confirmWrap = $("pin-confirm-wrap");
    if (confirmWrap) confirmWrap.classList.toggle("is-hidden", Boolean(state.pinHash));

    if ($("active-user-name")) {
      $("active-user-name").textContent =
        state.profile.displayName || window.SanadI18n?.t(state.lang, "default_user") || "مستخدم Sanad";
    }
    if ($("active-user-number")) {
      $("active-user-number").textContent =
        state.profile.number || window.SanadI18n?.t(state.lang, "not_activated") || "غير مفعل";
    }
  }

  function resetIdleTimer() {
    state.lastActivity = Date.now();
    if (idleTimer) clearTimeout(idleTimer);
    if (!state.locked) {
      idleTimer = setTimeout(() => setLocked(true), IDLE_LOCK_MS);
    }
  }

  function disconnectWs() {
    if (wsReconnectTimer) {
      clearTimeout(wsReconnectTimer);
      wsReconnectTimer = null;
    }
    if (wsSocket) {
      try { wsSocket.close(); } catch (_) {}
      wsSocket = null;
    }
    syncNetworkBadge(false);
  }

  function connectWs() {
    disconnectWs();
    const num = cleanNumber(state.profile.number);
    if (!num || isReservedAdminNumber(num) || !state.token || state.locked) return;

    const baseWs = (state.wsUrl || "").trim() || getApiBase().replace(/^http/i, "ws");
    const sep = baseWs.includes("?") ? "&" : "?";
    const url = `${baseWs}${sep}num=${encodeURIComponent(num)}&token=${encodeURIComponent(state.token)}`;

    try {
      const sock = new WebSocket(url);
      wsSocket = sock;

      sock.addEventListener("open", () => {
        syncNetworkBadge(true);
        try { sock.send(JSON.stringify({ type: "ping", ts: Date.now() })); } catch (_) {}
      });

      sock.addEventListener("message", (evt) => {
        try {
          const data = JSON.parse(String(evt.data || "{}"));
          window.dispatchEvent(new CustomEvent("sanad:ws", { detail: data }));
        } catch (_) {}
      });

      sock.addEventListener("close", () => {
        syncNetworkBadge(false);
        if (!state.locked && navigator.onLine) {
          wsReconnectTimer = setTimeout(connectWs, 4000);
        }
      });

      sock.addEventListener("error", () => syncNetworkBadge(false));
    } catch (_) {
      syncNetworkBadge(false);
    }
  }

  async function checkServerEpochAndSync() {
    try {
      const res = await fetch(`${getApiBase()}/health`, { cache: "no-store" });
      if (!res.ok) return;
      const info = await res.json();
      const remoteEpoch = String(info.epoch || "");
      const localEpoch = localStorage.getItem(EPOCH_KEY) || state.serverEpoch || "";

      if (remoteEpoch && localEpoch && remoteEpoch !== localEpoch) {
        await purgeClientData(true);
        state.serverEpoch = remoteEpoch;
        localStorage.setItem(EPOCH_KEY, remoteEpoch);
        writeStorage();
        showToast("تم بدء عام جديد وتصفير بيانات العميل السابقة", "info");
        return;
      }

      if (remoteEpoch) {
        state.serverEpoch = remoteEpoch;
        localStorage.setItem(EPOCH_KEY, remoteEpoch);
        writeStorage();
      }

      if (state.token) {
        const meRes = await fetch(`${getApiBase()}/session/me`, {
          headers: { Authorization: `Bearer ${state.token}` }
        });
        if (meRes.status === 401 || meRes.status === 403) {
          state.token = "";
          state.profile.number = "";
          writeStorage();
          hydrateFormInputs();
        } else if (meRes.ok) {
          const me = await meRes.json();
          const safeNum = cleanNumber(me.number);
          if (safeNum && !isReservedAdminNumber(safeNum)) {
            state.profile.number = safeNum;
            state.profile.numbers = Array.isArray(me.numbers)
              ? me.numbers.map(cleanNumber).filter((n) => n && !isReservedAdminNumber(n))
              : [safeNum];
            state.profile.tierId = me.tierId || state.profile.tierId;
            writeStorage();
            hydrateFormInputs();
            if (!state.locked) connectWs();
          }
        }
      }
    } catch (_) {}
  }

  async function handlePinSubmit(e) {
    e.preventDefault();
    const pin = ($("pin-input")?.value || "").trim();
    const confirmPin = ($("pin-confirm-input")?.value || "").trim();
    const status = $("lock-status");

    if (pin.length < 4) {
      if (status) status.textContent = "رمز المرور يجب أن يكون 4 أرقام على الأقل";
      return;
    }

    if (!state.pinHash) {
      if (pin !== confirmPin) {
        if (status) status.textContent = "تأكيد رمز المرور غير متطابق";
        return;
      }
      state.pinHash = await sha256Hex(pin);
      writeStorage();
      if ($("pin-input")) $("pin-input").value = "";
      if ($("pin-confirm-input")) $("pin-confirm-input").value = "";
      hydrateFormInputs();
      setLocked(false);
      resetIdleTimer();
      await checkServerEpochAndSync();
      showToast("تم حفظ رمز القفل وفتح Sanad", "success");
      return;
    }

    const hash = await sha256Hex(pin);
    if (hash === state.pinHash) {
      if ($("pin-input")) $("pin-input").value = "";
      setLocked(false);
      resetIdleTimer();
      await checkServerEpochAndSync();
    } else if (status) {
      status.textContent = "رمز المرور غير صحيح";
    }
  }

  function handleSettingsSubmit(e) {
    e.preventDefault();
    state.apiUrl = ($("setting-api-url")?.value || "").trim();
    state.wsUrl = ($("setting-ws-url")?.value || "").trim();
    state.themeMode = $("setting-theme-mode")?.value || "auto";
    state.lang = $("setting-language")?.value || "ar";
    state.autoCollapseTabs = Boolean($("setting-auto-collapse")?.checked);
    state.relayOnly = Boolean($("setting-relay-only")?.checked);

    writeStorage();
    applyLang(state.lang);
    applyTheme();
    syncNetworkBadge();
    toggleSettings(false);
    if (!state.locked) connectWs();
    showToast("تم حفظ إعدادات Sanad", "success");
  }

  function handleIdentitySubmit(e) {
    e.preventDefault();
    state.profile.displayName = ($("profile-display-name")?.value || "").trim();
    state.profile.region = ($("profile-region")?.value || "").trim();
    writeStorage();
    hydrateFormInputs();
    showToast("تم حفظ بيانات الهوية", "success");
  }

  function bindEvents() {
    $("pin-form")?.addEventListener("submit", handlePinSubmit);
    $("btn-lock-now")?.addEventListener("click", () => setLocked(true));
    $("btn-open-settings")?.addEventListener("click", () => toggleSettings(true, "general"));
    $("btn-close-settings")?.addEventListener("click", () => toggleSettings(false));
    $("settings-form")?.addEventListener("submit", handleSettingsSubmit);
    $("number-issue-form")?.addEventListener("submit", handleIdentitySubmit);
    $("btn-run-migration")?.addEventListener("click", migrateLegacyData);

    document.querySelectorAll(".subtab-btn").forEach((btn) => {
      btn.addEventListener("click", () => toggleSettings(true, btn.dataset.settingsTab));
    });

    document.querySelectorAll(".tab-btn, .dock-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        setTab(btn.dataset.tab, { collapseAfter: true });
        resetIdleTimer();
      });
    });

    $("btn-radio-play")?.addEventListener("click", playRadio);
    $("btn-radio-stop")?.addEventListener("click", stopRadio);

    $("settings-modal")?.addEventListener("click", (e) => {
      if (e.target === $("settings-modal") && state.autoCollapseTabs) {
        toggleSettings(false);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeAllModals();
      resetIdleTimer();
    });

    ["pointerdown", "touchstart"].forEach((evt) => {
      document.addEventListener(evt, resetIdleTimer, { passive: true });
    });

    window.addEventListener("online", () => {
      syncNetworkBadge(false);
      if (!state.locked) connectWs();
    });
    window.addEventListener("offline", () => syncNetworkBadge(false));
  }

  function init() {
    const saved = readStorage();
    if (saved.settings) {
      state.lang = saved.settings.language || state.lang;
      state.themeMode = saved.settings.themeMode || state.themeMode;
      if (typeof saved.settings.autoCollapseTabs === "boolean") {
        state.autoCollapseTabs = saved.settings.autoCollapseTabs;
      }
      state.relayOnly = Boolean(saved.settings.relayOnly);
      state.apiUrl = saved.settings.apiUrl || "";
      state.wsUrl = saved.settings.wsUrl || "";
      state.radioUrl = saved.settings.radioUrl || "";
    }
    if (saved.security?.pinHash) state.pinHash = saved.security.pinHash;
    if (saved.security?.token) state.token = saved.security.token;
    if (saved.serverEpoch) state.serverEpoch = saved.serverEpoch;
    if (saved.profile) state.profile = sanitizeProfile(saved.profile);

    document.body.classList.remove("sanad-booting");
    hydrateFormInputs();
    applyLang(state.lang);
    applyTheme();
    syncNetworkBadge(false);
    setTab(state.activeTab, { collapseAfter: false });
    bindEvents();
    checkServerEpochAndSync();

    if (themeTimer) clearInterval(themeTimer);
    themeTimer = setInterval(applyTheme, 60000);

    window.SanadCore = {
      state,
      isReservedAdminNumber,
      setTab,
      toggleSettings,
      setLocked,
      applyLang,
      applyTheme,
      showToast,
      migrateLegacyData,
      purgeClientData,
      checkServerEpochAndSync,
      connectWs,
      disconnectWs
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
