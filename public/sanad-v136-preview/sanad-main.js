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
    activeBusinessTab: "cards",
    locked: true,
    pinHash: "",
    token: "",
    serverEpoch: "",
    profile: {
      displayName: "",
      region: "",
      number: "",
      numbers: [],
      tierId: "",
      cloudPlan: "",
      cloudExpiry: "",
      cloudUsedMb: 0
    },
    aiQuota: null,
    aiHistory: [],
    lastActivity: Date.now()
  };

  let themeTimer = null;
  let idleTimer = null;
  let wsSocket = null;
  let wsReconnectTimer = null;
  let tabSyncTimer = null;

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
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
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      return window.location.origin;
    }
    return "";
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
      tierId: String(prof?.tierId || "").slice(0, 16),
      cloudPlan: String(prof?.cloudPlan || "").slice(0, 24),
      cloudExpiry: String(prof?.cloudExpiry || "").slice(0, 40),
      cloudUsedMb: Number(prof?.cloudUsedMb || 0)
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
      profile: {
        ...(current.profile || {}),
        ...state.profile
      },
      aiHistory: state.aiHistory.slice(-20),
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
    state.profile = {
      displayName: "",
      region: "",
      number: "",
      numbers: [],
      tierId: "",
      cloudPlan: "",
      cloudExpiry: "",
      cloudUsedMb: 0
    };
    state.aiQuota = null;
    state.aiHistory = [];
    disconnectWs();
    writeStorage();
    hydrateFormInputs();
    renderIssuedNumbers();
    renderAiLog();
    applyLang(state.lang);
    applyTheme();
  }

  function migrateLegacyData() {
    let migrated = 0;
    const current = readStorage();
    const mergedLegacy = { ...(current.legacy || {}) };
    for (const key of LEGACY_KEYS) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          mergedLegacy[key] = parsed;
          if (!current.settings?.language && parsed.language) state.lang = parsed.language;
          if (!current.settings?.radioUrl && parsed.radioUrl) state.radioUrl = parsed.radioUrl;
          migrated += 1;
        }
      } catch (_) {}
    }
    writeStorage({ legacy: mergedLegacy });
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
    document.documentElement.setAttribute("data-theme", effective);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = effective === "dark" ? "#081226" : "#f6f7fb";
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

  function syncTabToServer(tabName) {
    const apiBase = getApiBase();
    if (!apiBase || !state.token || state.locked) return;
    clearTimeout(tabSyncTimer);
    tabSyncTimer = setTimeout(() => {
      fetch(`${apiBase}/tabs/sync`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${state.token}`
        },
        body: JSON.stringify({ tabId: "client-main", route: `/tab/${tabName}` })
      }).catch(() => {});
    }, 500);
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

    if (tabName === "channels") loadRooms();
    if (tabName === "sync") refreshAiQuota();
    syncTabToServer(tabName);
  }

  function setBusinessTab(subTab = "cards") {
    state.activeBusinessTab = subTab === "subscriptions" ? "subscriptions" : "cards";
    document.querySelectorAll("[data-business-tab]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.businessTab === state.activeBusinessTab);
    });
    $("business-panel-cards")?.classList.toggle("is-hidden", state.activeBusinessTab !== "cards");
    $("business-panel-cards")?.classList.toggle("is-active", state.activeBusinessTab === "cards");
    $("business-panel-subscriptions")?.classList.toggle("is-hidden", state.activeBusinessTab !== "subscriptions");
    $("business-panel-subscriptions")?.classList.toggle("is-active", state.activeBusinessTab === "subscriptions");
  }

  function toggleSettings(open, subTab = "general") {
    const modal = $("settings-modal");
    if (!modal) return;
    modal.classList.toggle("is-hidden", !open);
    if (!open) return;

    const target = ["general", "radio", "activation"].includes(subTab) ? subTab : "general";
    document.querySelectorAll("[data-settings-tab]").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.settingsTab === target);
    });
    $("settings-panel-general")?.classList.toggle("is-hidden", target !== "general");
    $("settings-panel-radio")?.classList.toggle("is-hidden", target !== "radio");
    $("settings-panel-activation")?.classList.toggle("is-hidden", target !== "activation");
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
      refreshAiQuota();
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

  function renderIssuedNumbers() {
    const list = $("issued-numbers-list");
    if (!list) return;
    const nums = state.profile.numbers || [];
    if (!nums.length) {
      list.innerHTML = `<div class="card muted">لا توجد أرقام عملاء مفعلة بعد. استخدم التفعيل لمرة واحدة.</div>`;
      return;
    }
    list.innerHTML = nums
      .map((num) => {
        const active = num === state.profile.number;
        return `
          <div class="card">
            <div class="mono-number"><strong>${escapeHtml(num)}</strong></div>
            <div class="muted">${active ? "الرقم النشط حالياً" : "رقم مرتبط بالجلسة"}</div>
            <div class="action-row">
              <button type="button" class="btn btn-sm ${active ? "btn-primary" : "btn-secondary"}" data-switch-num="${escapeHtml(num)}">
                ${active ? "نشط" : "تبديل"}
              </button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderAiQuota() {
    const badge = $("ai-quota-badge");
    if (!badge) return;
    if (!state.aiQuota) {
      badge.textContent = "الحصة اليومية";
      return;
    }
    badge.textContent = `متبقي ${Number(state.aiQuota.remaining || 0)} / ${Number(state.aiQuota.dailyLimit || 0)}`;
  }

  function renderAiLog() {
    const log = $("ai-chat-log");
    if (!log) return;
    if (!state.aiHistory.length) {
      log.innerHTML = `<div class="muted">اسأل سند AI عن الصياغة أو الترجمة أو الملخصات.</div>`;
      return;
    }
    log.innerHTML = state.aiHistory
      .map((m) => `<div class="ai-msg ai-${m.role === "user" ? "user" : "assistant"}"><strong>${m.role === "user" ? "أنت" : "سند AI"}:</strong> ${escapeHtml(m.content || "")}</div>`)
      .join("");
    log.scrollTop = log.scrollHeight;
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

    renderIssuedNumbers();
    renderAiQuota();
    renderAiLog();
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
    const apiBase = getApiBase();
    if (!num || isReservedAdminNumber(num) || !state.token || state.locked) return;

    const baseWs = (state.wsUrl || "").trim() || apiBase.replace(/^http/i, "ws");
    if (!baseWs) return;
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

  async function apiFetch(route, options = {}) {
    const apiBase = getApiBase();
    if (!apiBase) throw new Error("لم يتم تحديد عنوان السيرفر");
    const headers = { ...(options.headers || {}) };
    if (state.token && !headers.Authorization) {
      headers.Authorization = `Bearer ${state.token}`;
    }
    const res = await fetch(`${apiBase}${route}`, {
      ...options,
      headers,
      cache: "no-store"
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || `خطأ HTTP ${res.status}`);
    }
    return data;
  }

  async function refreshAiQuota() {
    if (!state.token || !state.profile.number || !getApiBase()) return;
    try {
      const data = await apiFetch("/ai/quota");
      state.aiQuota = data.quota || null;
      renderAiQuota();
    } catch (_) {}
  }

  async function loadRooms() {
    const grid = $("channels-grid");
    if (!grid || !getApiBase()) return;
    try {
      const data = await apiFetch("/rooms");
      const rooms = Array.isArray(data.rooms) ? data.rooms : [];
      grid.innerHTML = rooms
        .map((r) => `
          <div class="card">
            <strong>${escapeHtml(r.title || "غرفة Sanad")}</strong>
            <div class="mono-number muted">${escapeHtml(r.code || "")}</div>
          </div>
        `)
        .join("");
    } catch (_) {}
  }

  async function redeemVoucherCode(code, tierId = "") {
    const cleanCode = String(code || "").trim().toUpperCase();
    if (cleanCode && isReservedAdminNumber(cleanCode)) {
      showToast("هذا الرمز محجوز للإدارة ولا يُفعل للعملاء", "warn");
      return;
    }
    try {
      const data = await apiFetch("/vouchers/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: cleanCode, tierId })
      });
      state.token = data.token || state.token;
      state.profile.number = cleanNumber(data.number);
      state.profile.numbers = Array.isArray(data.numbers) ? data.numbers : [state.profile.number];
      state.profile.tierId = data.tierId || state.profile.tierId;
      state.aiQuota = data.aiQuota || state.aiQuota;
      writeStorage();
      hydrateFormInputs();
      if (!state.locked) connectWs();
      showToast(`تم تفعيل الرقم ${state.profile.number}`, "success");
    } catch (err) {
      showToast(err.message || "تعذر تفعيل القسيمة", "warn");
    }
  }

  async function switchActiveNumber(targetNum) {
    const num = cleanNumber(targetNum);
    if (!num || isReservedAdminNumber(num) || !state.token) return;
    try {
      const data = await apiFetch("/session/switch-number", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ number: num })
      });
      state.profile.number = cleanNumber(data.number);
      state.profile.numbers = Array.isArray(data.numbers) ? data.numbers : state.profile.numbers;
      writeStorage();
      hydrateFormInputs();
      if (!state.locked) connectWs();
      showToast(`تم التبديل إلى الرقم ${state.profile.number}`, "success");
    } catch (err) {
      showToast(err.message || "تعذر تبديل الرقم", "warn");
    }
  }

  async function createOrder(itemType, itemId) {
    try {
      const data = await apiFetch("/orders/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemType,
          itemId,
          buyerName: state.profile.displayName || "",
          country: state.profile.region || ""
        })
      });
      const order = data.order;
      if (order?.orderId) {
        if ($("sanad-voucher-history")) {
          $("sanad-voucher-history").textContent = `آخر طلب: ${order.orderId} (${order.itemId} - $${order.priceUsd})`;
        }
        showToast(`تم إنشاء الطلب ${order.orderId}`, "success");
      }
    } catch (err) {
      showToast(err.message || "تعذر إنشاء الطلب", "warn");
    }
  }

  async function subscribeCloud(planId) {
    if (!state.token) return showToast("فعّل رقم عميل أولاً", "warn");
    const voucherCode = ($("activation-voucher-code")?.value || $("voucher-code-input")?.value || "").trim().toUpperCase();
    try {
      const data = await apiFetch("/subscriptions/cloud", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId, voucherCode })
      });
      state.profile.cloudPlan = data.cloudPlan || planId;
      state.profile.cloudExpiry = data.cloudExpiry || "";
      state.profile.cloudUsedMb = Number(data.cloudUsedMb || 0);
      writeStorage();
      showToast(`تم تفعيل السحابة ${planId}`, "success");
    } catch (err) {
      showToast(err.message || "تعذر تفعيل السحابة", "warn");
    }
  }

  async function topupAi(packId) {
    if (!state.token) return showToast("فعّل رقم عميل أولاً", "warn");
    const voucherCode = ($("activation-voucher-code")?.value || $("voucher-code-input")?.value || "").trim().toUpperCase();
    try {
      const data = await apiFetch("/ai/topup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId, voucherCode })
      });
      state.aiQuota = data.quota || state.aiQuota;
      writeStorage();
      renderAiQuota();
      showToast(`تمت إضافة حصة ${packId}`, "success");
    } catch (err) {
      showToast(err.message || "تعذر ترقية حصة AI", "warn");
    }
  }

  async function handleAiSubmit(e) {
    e.preventDefault();
    const input = $("ai-prompt-input");
    const prompt = (input?.value || "").trim();
    if (!prompt) return;
    if (!state.token || !state.profile.number) {
      return showToast("يلزم رقم عميل مفعّل لاستخدام سند AI", "warn");
    }
    state.aiHistory.push({ role: "user", content: prompt });
    renderAiLog();
    if (input) input.value = "";
    try {
      const data = await apiFetch("/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, history: state.aiHistory.slice(-6) })
      });
      state.aiHistory.push({ role: "assistant", content: data.reply || "" });
      state.aiQuota = data.quota || state.aiQuota;
      writeStorage();
      renderAiQuota();
      renderAiLog();
    } catch (err) {
      showToast(err.message || "تعذر التواصل مع سند AI", "warn");
    }
  }

  function exportEncryptedBundle() {
    const pass = ($("bundle-passphrase")?.value || "").trim();
    if (pass.length < 4) return showToast("أدخل كلمة مرور للحزمة (4 أحرف فأكثر)", "warn");
    const payload = JSON.stringify({
      exportedAt: new Date().toISOString(),
      settings: { lang: state.lang, themeMode: state.themeMode, apiUrl: state.apiUrl, wsUrl: state.wsUrl, radioUrl: state.radioUrl },
      profile: state.profile,
      token: state.token
    });
    const bytes = new TextEncoder().encode(`${pass}::${payload}`);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    if ($("bundle-io")) $("bundle-io").value = btoa(bin);
    showToast("تم تصدير الحزمة", "success");
  }

  function importEncryptedBundle() {
    const pass = ($("bundle-passphrase")?.value || "").trim();
    const raw = ($("bundle-io")?.value || "").trim();
    if (!pass || !raw) return showToast("أدخل كلمة المرور ونص الحزمة", "warn");
    try {
      const bin = atob(raw);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      const decoded = new TextDecoder().decode(bytes);
      const prefix = `${pass}::`;
      if (!decoded.startsWith(prefix)) return showToast("كلمة مرور الحزمة غير صحيحة", "warn");
      const parsed = JSON.parse(decoded.slice(prefix.length));
      if (parsed.settings) {
        state.lang = parsed.settings.lang || state.lang;
        state.themeMode = parsed.settings.themeMode || state.themeMode;
        state.apiUrl = parsed.settings.apiUrl || state.apiUrl;
        state.wsUrl = parsed.settings.wsUrl || state.wsUrl;
        state.radioUrl = parsed.settings.radioUrl || state.radioUrl;
      }
      if (parsed.profile) state.profile = sanitizeProfile(parsed.profile);
      if (parsed.token) state.token = String(parsed.token);
      writeStorage();
      hydrateFormInputs();
      applyLang(state.lang);
      applyTheme();
      showToast("تم استيراد الحزمة بنجاح", "success");
    } catch (_) {
      showToast("تعذر قراءة الحزمة المشفرة", "warn");
    }
  }

  async function checkServerEpochAndSync() {
    const apiBase = getApiBase();
    if (!apiBase) return;
    try {
      const res = await fetch(`${apiBase}/health`, { cache: "no-store" });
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
        const meRes = await fetch(`${apiBase}/session/me`, {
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
            state.profile.cloudPlan = me.cloudPlan || state.profile.cloudPlan;
            state.profile.cloudExpiry = me.cloudExpiry || state.profile.cloudExpiry;
            state.profile.cloudUsedMb = Number(me.cloudUsedMb || 0);
            state.aiQuota = me.aiQuota || state.aiQuota;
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
    $("ai-chat-form")?.addEventListener("submit", handleAiSubmit);
    $("btn-export-bundle")?.addEventListener("click", exportEncryptedBundle);
    $("btn-import-bundle")?.addEventListener("click", importEncryptedBundle);

    $("one-time-activation-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      redeemVoucherCode($("activation-voucher-code")?.value || "");
    });
    $("btn-redeem-voucher-card")?.addEventListener("click", () => {
      redeemVoucherCode($("voucher-code-input")?.value || "");
    });
    $("btn-create-order")?.addEventListener("click", () => createOrder("number", "T1"));
    $("btn-switch-active-number")?.addEventListener("click", () => {
      const nums = state.profile.numbers || [];
      if (nums.length < 2) return showToast("لا يوجد رقم بديل للتبديل", "info");
      const idx = nums.indexOf(state.profile.number);
      switchActiveNumber(nums[(idx + 1) % nums.length]);
    });

    document.querySelectorAll("[data-settings-tab]").forEach((btn) => {
      btn.addEventListener("click", () => toggleSettings(true, btn.dataset.settingsTab));
    });

    document.querySelectorAll("[data-business-tab]").forEach((btn) => {
      btn.addEventListener("click", () => setBusinessTab(btn.dataset.businessTab));
    });

    document.querySelectorAll("[data-tier]").forEach((btn) => {
      btn.addEventListener("click", () => createOrder("number", btn.dataset.tier));
    });
    document.querySelectorAll("[data-cloud]").forEach((btn) => {
      btn.addEventListener("click", () => subscribeCloud(btn.dataset.cloud));
    });
    document.querySelectorAll("[data-ai]").forEach((btn) => {
      btn.addEventListener("click", () => topupAi(btn.dataset.ai));
    });

    $("issued-numbers-list")?.addEventListener("click", (e) => {
      const target = e.target.closest("[data-switch-num]");
      if (target) switchActiveNumber(target.dataset.switchNum);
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
    window.addEventListener("beforeunload", () => {
      clearTimeout(wsReconnectTimer);
      clearTimeout(tabSyncTimer);
      clearInterval(themeTimer);
      clearTimeout(idleTimer);
      disconnectWs();
    });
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
    if (Array.isArray(saved.aiHistory)) state.aiHistory = saved.aiHistory.slice(-20);

    document.body.classList.remove("sanad-booting");
    hydrateFormInputs();
    applyLang(state.lang);
    applyTheme();
    syncNetworkBadge(false);
    setTab(state.activeTab, { collapseAfter: false });
    setBusinessTab(state.activeBusinessTab);
    bindEvents();
    checkServerEpochAndSync();

    if (themeTimer) clearInterval(themeTimer);
    themeTimer = setInterval(applyTheme, 60000);

    window.SanadCore = {
      state,
      isReservedAdminNumber,
      setTab,
      setBusinessTab,
      toggleSettings,
      setLocked,
      applyLang,
      applyTheme,
      showToast,
      migrateLegacyData,
      purgeClientData,
      checkServerEpochAndSync,
      connectWs,
      disconnectWs,
      redeemVoucherCode,
      switchActiveNumber,
      createOrder,
      subscribeCloud,
      topupAi
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
