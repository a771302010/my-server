(() => {
  "use strict";

  const STORAGE_KEY = "sanad_global_unified_v136_pro";
  const LEGACY_KEYS = ["sanad_v136_state", "sanad_settings_v1", "sanad_store"];
  const IDLE_LOCK_MS = 15 * 60 * 1000;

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
    profile: {
      displayName: "",
      region: "",
      number: ""
    },
    lastActivity: Date.now()
  };

  let themeTimer = null;
  let idleTimer = null;

  const $ = (id) => document.getElementById(id);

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

  function writeStorage(patch = {}) {
    const current = readStorage();
    const next = {
      ...current,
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
        pinHash: state.pinHash
      },
      profile: {
        ...(current.profile || {}),
        ...state.profile
      },
      ...patch
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch (_) {}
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

  function syncNetworkBadge() {
    const badge = $("network-indicator");
    if (!badge) return;
    const online = navigator.onLine;
    badge.classList.toggle("pill-online", online);
    badge.classList.toggle("pill-offline", !online);
    const key = online ? "online" : "offline";
    badge.dataset.i18n = key;
    badge.textContent = window.SanadI18n?.t(state.lang, key) || (online ? "متصل" : "غير متصل");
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
    if ($("setting-api-url")) $("setting-api-url").value = state.apiUrl;
    if ($("setting-ws-url")) $("setting-ws-url").value = state.wsUrl;
    if ($("setting-theme-mode")) $("setting-theme-mode").value = state.themeMode;
    if ($("setting-language")) $("setting-language").value = state.lang;
    if ($("setting-auto-collapse")) $("setting-auto-collapse").checked = state.autoCollapseTabs;
    if ($("setting-relay-only")) $("setting-relay-only").checked = state.relayOnly;
    if ($("radio-stream-url")) $("radio-stream-url").value = state.radioUrl;

    const confirmWrap = $("pin-confirm-wrap");
    if (confirmWrap) {
      confirmWrap.classList.toggle("is-hidden", Boolean(state.pinHash));
    }

    if (state.profile.displayName && $("active-user-name")) {
      $("active-user-name").textContent = state.profile.displayName;
    }
    if (state.profile.number && $("active-user-number")) {
      $("active-user-number").textContent = state.profile.number;
    }
  }

  function resetIdleTimer() {
    state.lastActivity = Date.now();
    if (idleTimer) clearTimeout(idleTimer);
    if (!state.locked) {
      idleTimer = setTimeout(() => setLocked(true), IDLE_LOCK_MS);
    }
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
      showToast("تم حفظ رمز القفل وفتح Sanad", "success");
      return;
    }

    const hash = await sha256Hex(pin);
    if (hash === state.pinHash) {
      if ($("pin-input")) $("pin-input").value = "";
      setLocked(false);
      resetIdleTimer();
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
    showToast("تم حفظ إعدادات Sanad", "success");
  }

  function bindEvents() {
    $("pin-form")?.addEventListener("submit", handlePinSubmit);
    $("btn-lock-now")?.addEventListener("click", () => setLocked(true));
    $("btn-open-settings")?.addEventListener("click", () => toggleSettings(true, "general"));
    $("btn-close-settings")?.addEventListener("click", () => toggleSettings(false));
    $("settings-form")?.addEventListener("submit", handleSettingsSubmit);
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

    window.addEventListener("online", syncNetworkBadge);
    window.addEventListener("offline", syncNetworkBadge);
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
    if (saved.profile) state.profile = { ...state.profile, ...saved.profile };

    document.body.classList.remove("sanad-booting");
    hydrateFormInputs();
    applyLang(state.lang);
    applyTheme();
    syncNetworkBadge();
    setTab(state.activeTab, { collapseAfter: false });
    bindEvents();

    if (themeTimer) clearInterval(themeTimer);
    themeTimer = setInterval(applyTheme, 60000);

    window.SanadCore = {
      state,
      setTab,
      toggleSettings,
      setLocked,
      applyLang,
      applyTheme,
      showToast,
      migrateLegacyData
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
