(() => {
  "use strict";

  const STORAGE_KEY = "sanad_global_unified_v136_pro";
  const RTL_LANGS = new Set(["ar", "fa", "ur", "ku"]);

  const DICT = {
    ar: {
      app_subtitle: "اتصال ومراسلة مشفرة للشبكات الضعيفة",
      lock_ready: "جاهز لفتح الجلسة المشفرة",
      unlock_btn: "دخول",
      offline: "غير متصل",
      online: "متصل",
      settings_btn: "الإعدادات",
      lock_btn: "قفل",
      radio_sanad: "Radio Sanad",
      radio_mood: "إضاءة فرنسية هادئة وبث صوتي مباشر"
    },
    en: {
      app_subtitle: "Encrypted calling and messaging for low bandwidth",
      lock_ready: "Ready to unlock encrypted session",
      unlock_btn: "Unlock",
      offline: "Offline",
      online: "Online",
      settings_btn: "Settings",
      lock_btn: "Lock",
      radio_sanad: "Radio Sanad",
      radio_mood: "Soft French lamp lighting & live audio"
    },
    fr: {
      app_subtitle: "Appel et messagerie chiffrés pour faible débit",
      lock_ready: "Prêt à déverrouiller la session",
      unlock_btn: "Déverrouiller",
      offline: "Hors ligne",
      online: "En ligne",
      settings_btn: "Paramètres",
      lock_btn: "Verrouiller",
      radio_sanad: "Radio Sanad",
      radio_mood: "Ambiance lumineuse française douce"
    }
  };

  const state = {
    lang: "ar",
    themeMode: "auto",
    autoCollapseTabs: true,
    activeTab: "chats",
    radioUrl: ""
  };

  function resolveTheme(mode) {
    if (mode === "light" || mode === "dark") return mode;
    const hour = new Date().getHours();
    const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    if (hour >= 6 && hour < 18 && !prefersDark) return "light";
    return hour >= 18 || hour < 6 ? "dark" : "light";
  }

  function applyTheme() {
    const mode = resolveTheme(state.themeMode);
    document.body.dataset.theme = mode;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = mode === "dark" ? "#0f172a" : "#f8fafc";
  }

  function applyLang(lang) {
    const code = DICT[lang] ? lang : "ar";
    document.documentElement.lang = code;
    document.documentElement.dir = RTL_LANGS.has(code) ? "rtl" : "ltr";
    const pack = DICT[code];
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.dataset.i18n;
      if (pack[key]) el.textContent = pack[key];
    });
  }

  function setTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll(".tab-btn, .dock-btn").forEach((btn) => {
      const active = btn.dataset.tab === tabName;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("is-hidden", panel.id !== `tab-${tabName}`);
    });
    if (state.autoCollapseTabs && window.innerWidth < 900) {
      document.querySelector(".sidebar")?.classList.remove("is-open");
    }
  }

  function toggleSettings(open, subTab = "general") {
    const modal = document.getElementById("settings-modal");
    if (!modal) return;
    modal.classList.toggle("is-hidden", !open);
    if (!open) return;
    document.querySelectorAll(".subtab-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.settingsTab === subTab);
    });
    document.getElementById("settings-panel-general")?.classList.toggle("is-hidden", subTab !== "general");
    document.getElementById("settings-panel-radio")?.classList.toggle("is-hidden", subTab !== "radio");
  }

  document.addEventListener("DOMContentLoaded", () => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
      if (saved.settings?.language) state.lang = saved.settings.language;
      if (saved.settings?.themeMode) state.themeMode = saved.settings.themeMode;
      if (typeof saved.settings?.autoCollapseTabs === "boolean") {
        state.autoCollapseTabs = saved.settings.autoCollapseTabs;
      }
      if (saved.settings?.radioUrl) state.radioUrl = saved.settings.radioUrl;
    } catch (_) {}

    applyLang(state.lang);
    applyTheme();
    setInterval(applyTheme, 60000);

    document.querySelectorAll(".tab-btn, .dock-btn").forEach((btn) => {
      btn.addEventListener("click", () => setTab(btn.dataset.tab));
    });

    document.getElementById("btn-open-settings")?.addEventListener("click", () => toggleSettings(true, "general"));
    document.getElementById("btn-close-settings")?.addEventListener("click", () => toggleSettings(false));

    document.querySelectorAll(".subtab-btn").forEach((btn) => {
      btn.addEventListener("click", () => toggleSettings(true, btn.dataset.settingsTab));
    });

    document.getElementById("settings-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      state.lang = document.getElementById("setting-language")?.value || "ar";
      state.themeMode = document.getElementById("setting-theme-mode")?.value || "auto";
      state.autoCollapseTabs = Boolean(document.getElementById("setting-auto-collapse")?.checked);
      applyLang(state.lang);
      applyTheme();
      toggleSettings(false);
    });

    document.getElementById("btn-radio-play")?.addEventListener("click", () => {
      const url = document.getElementById("radio-stream-url")?.value.trim();
      const audio = document.getElementById("radio-audio");
      if (!url || !audio) return;
      audio.src = url;
      audio.play().catch(() => {});
    });

    document.getElementById("btn-radio-stop")?.addEventListener("click", () => {
      const audio = document.getElementById("radio-audio");
      if (!audio) return;
      audio.pause();
      audio.removeAttribute("src");
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") toggleSettings(false);
    });
  });
})();
