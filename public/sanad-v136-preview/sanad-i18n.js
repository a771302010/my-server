(() => {
  "use strict";

  const STORAGE_KEY = "sanad_lang_v1";
  const RTL_LANGS = new Set(["ar", "fa", "ur", "ku"]);

  const BASE_AR = {
    lock_screen_aria: "شاشة القفل والأمان",
    main_shell_aria: "الواجهة الرئيسية",
    quick_tools: "أدوات سريعة",
    sections_aria: "أقسام Sanad",
    bottom_tabs: "التبويبات السفلية",
    tab_chats: "المحادثات",
    tab_channels: "الغرف والقنوات",
    tab_numbers: "إصدار الأرقام",
    tab_sync: "المزامنة والتشفير",
    app_subtitle: "اتصال ومراسلة مشفرة للشبكات الضعيفة",
    lock_ready: "جاهز لفتح الجلسة المشفرة",
    pin_label: "رمز المرور الشخصي",
    pin_placeholder: "ادخل رمز القفل",
    pin_confirm_label: "تأكيد رمز المرور",
    pin_confirm_placeholder: "اعد ادخال رمز القفل",
    unlock_btn: "دخول",
    restore_bundle_btn: "استعادة بحزمة",
    face_title: "التحقق البصري المحلي",
    disabled: "غير مفعل",
    face_enroll: "تسجيل بصمة الوجه",
    face_verify: "مطابقة الوجه",
    face_stop: "ايقاف الكاميرا",
    default_user: "مستخدم Sanad",
    not_activated: "غير مفعل",
    offline: "غير متصل",
    online: "متصل",
    stealth: "متخفي",
    local_sync: "مزامنة محلية",
    live_sync: "مزامنة فورية",
    lock_btn: "قفل",
    settings_btn: "الاعدادات",
    search_chats: "بحث في المحادثات والارقام",
    new_chat: "محادثة جديدة",
    pick_chat: "اختر محادثة",
    e2ee_active: "تشفير طرف الى طرف نشط",
    audio_call: "اتصال صوتي",
    video_call: "اتصال مرئي",
    clear_log: "مسح السجل",
    send_voice: "ارسال الصوت",
    cancel: "الغاء",
    attach_file: "ملف",
    voice_note: "صوت",
    message_placeholder: "اكتب رسالتك المشفرة هنا",
    send: "ارسال",
    channels_title: "الغرف الخاصة والقنوات",
    create_channel: "انشاء قناة او غرفة",
    numbers_title: "بوابة اصدار الارقام 88XXXXXX",
    display_name: "الاسم الظاهر",
    region_label: "المنطقة او الجهة",
    save_identity: "حفظ بيانات الهوية",
    export_identity: "حفظ بطاقة الهوية",
    sync_title: "المزامنة المشفرة وتبادل الاشارات",
    bundle_title: "تصدير واستيراد حزمة مشفرة",
    bundle_desc: "تصدير او استيراد البيانات بصيغة مشفرة محمية بكلمة مرور.",
    bundle_pass: "كلمة مرور الحزمة",
    export_bundle: "تصدير الحزمة",
    import_bundle: "استيراد الحزمة",
    sdp_title: "ربط الاتصال المباشر اليدوي",
    sdp_desc: "بديل احتياطي لتبادل بيانات الجلسة عند انقطاع الخادم.",
    create_offer: "انشاء عرض اتصال",
    apply_sdp: "تطبيق البيان",
    tab_chats_short: "المحادثات",
    tab_channels_short: "الغرف",
    tab_numbers_short: "الأرقام",
    tab_sync_short: "المزامنة",
    mute: "كتم الصوت",
    cam_off: "ايقاف الكاميرا",
    hangup: "انهاء المكالمة",
    settings_title: "اعدادات Sanad",
    close: "اغلاق",
    settings_general: "العامة",
    radio_sanad: "Radio Sanad",
    radio_mood: "إضاءة فرنسية هادئة وبث صوتي مباشر",
    radio_url: "رابط البث الصوتي",
    radio_play: "تشغيل البث",
    radio_stop: "ايقاف البث",
    api_url: "عنوان خادم المزامنة",
    ws_url: "عنوان قناة الاتصال الفوري",
    theme_mode: "الوضع الليلي والنهاري",
    theme_auto: "تلقائي (ليلي / نهاري)",
    theme_light: "نهاري",
    theme_dark: "ليلي",
    language: "لغة النظام",
    auto_collapse_tabs: "إغلاق التبويبات واللوحات تلقائياً بعد الاستخدام",
    relay_only: "تفضيل المسار المرحل للمكالمات في الشبكات المقيدة",
    save_settings: "حفظ الاعدادات",
    run_migration: "ترحيل بيانات النسخ السابقة",
    ai_assistant: "مساعد سند الذكي",
    ai_quota: "الحصة اليومية للذكاء الاصطناعي",
    call_rooms: "مجموعات المكالمات",
    create_call_room: "إنشاء غرفة مكالمة",
    join_call_room: "انضمام للغرفة"
  };

  const EN = {
    ...BASE_AR,
    lock_screen_aria: "Lock and Security Screen",
    main_shell_aria: "Main Workspace",
    quick_tools: "Quick Tools",
    sections_aria: "Sanad Sections",
    bottom_tabs: "Bottom Navigation",
    tab_chats: "Chats",
    tab_channels: "Rooms and Channels",
    tab_numbers: "Number Issuance",
    tab_sync: "Sync and Encryption",
    app_subtitle: "Encrypted calling and messaging for low bandwidth",
    lock_ready: "Ready to unlock encrypted session",
    pin_label: "Personal Passcode",
    pin_placeholder: "Enter passcode",
    pin_confirm_label: "Confirm Passcode",
    pin_confirm_placeholder: "Re-enter passcode",
    unlock_btn: "Unlock",
    restore_bundle_btn: "Restore Bundle",
    face_title: "Local Face Verification",
    disabled: "Disabled",
    face_enroll: "Enroll Face",
    face_verify: "Verify Face",
    face_stop: "Stop Camera",
    default_user: "Sanad User",
    not_activated: "Inactive",
    offline: "Offline",
    online: "Online",
    stealth: "Stealth",
    local_sync: "Local Sync",
    live_sync: "Live Sync",
    lock_btn: "Lock",
    settings_btn: "Settings",
    search_chats: "Search chats and numbers",
    new_chat: "New Chat",
    pick_chat: "Select a conversation",
    e2ee_active: "End-to-end encryption active",
    audio_call: "Voice Call",
    video_call: "Video Call",
    clear_log: "Clear Log",
    send_voice: "Send Voice",
    cancel: "Cancel",
    attach_file: "File",
    voice_note: "Voice",
    message_placeholder: "Write your encrypted message",
    send: "Send",
    channels_title: "Private Rooms & Channels",
    create_channel: "Create Room",
    numbers_title: "88XXXXXX Number Gateway",
    display_name: "Display Name",
    region_label: "Region or Entity",
    save_identity: "Save Identity",
    export_identity: "Export Identity Card",
    sync_title: "Encrypted Sync & Signaling",
    bundle_title: "Encrypted Bundle Backup",
    bundle_desc: "Export or import passphrase-protected encrypted data.",
    bundle_pass: "Bundle Passphrase",
    export_bundle: "Export Bundle",
    import_bundle: "Import Bundle",
    sdp_title: "Manual Peer Signaling",
    sdp_desc: "Fallback session exchange when server is unreachable.",
    create_offer: "Create Offer",
    apply_sdp: "Apply SDP",
    tab_chats_short: "Chats",
    tab_channels_short: "Rooms",
    tab_numbers_short: "Numbers",
    tab_sync_short: "Sync",
    mute: "Mute",
    cam_off: "Camera Off",
    hangup: "Hang Up",
    settings_title: "Sanad Settings",
    close: "Close",
    settings_general: "General",
    radio_mood: "Soft French lamp lighting & live audio",
    radio_url: "Stream URL",
    radio_play: "Play Stream",
    radio_stop: "Stop Stream",
    api_url: "Sync Server URL",
    ws_url: "Realtime Channel URL",
    theme_mode: "Day / Night Mode",
    theme_auto: "Auto (Day / Night)",
    theme_light: "Day",
    theme_dark: "Night",
    language: "System Language",
    auto_collapse_tabs: "Auto-collapse tabs and drawers after use",
    relay_only: "Prefer TURN relay on restricted networks",
    save_settings: "Save Settings",
    run_migration: "Migrate Legacy Data",
    ai_assistant: "Sanad AI Assistant",
    ai_quota: "Daily AI Quota",
    call_rooms: "Call Rooms",
    create_call_room: "Create Call Room",
    join_call_room: "Join Room"
  };

  const FR = {
    ...EN,
    app_subtitle: "Appel et messagerie chiffrés pour faible débit",
    lock_ready: "Prêt à déverrouiller la session",
    pin_label: "Code PIN personnel",
    unlock_btn: "Déverrouiller",
    default_user: "Utilisateur Sanad",
    offline: "Hors ligne",
    online: "En ligne",
    lock_btn: "Verrouiller",
    settings_btn: "Paramètres",
    new_chat: "Nouveau chat",
    send: "Envoyer",
    tab_chats_short: "Discussions",
    tab_channels_short: "Salons",
    tab_numbers_short: "Numéros",
    tab_sync_short: "Synchro",
    settings_title: "Paramètres Sanad",
    close: "Fermer",
    settings_general: "Général",
    radio_mood: "Ambiance lumineuse française douce",
    theme_auto: "Automatique (Jour / Nuit)",
    theme_light: "Jour",
    theme_dark: "Nuit",
    save_settings: "Enregistrer",
    ai_assistant: "Assistant Sanad AI",
    ai_quota: "Quota IA quotidien",
    call_rooms: "Salons d'appel",
    create_call_room: "Créer un salon",
    join_call_room: "Rejoindre"
  };

  const DICTIONARY = {
    ar: BASE_AR,
    en: EN,
    fr: FR,
    es: { ...EN, settings_title: "Ajustes de Sanad", send: "Enviar", close: "Cerrar" },
    de: { ...EN, settings_title: "Sanad Einstellungen", send: "Senden", close: "Schließen" },
    ru: { ...EN, settings_title: "Настройки Sanad", send: "Отправить", close: "Закрыть" },
    zh: { ...EN, settings_title: "Sanad 设置", send: "发送", close: "关闭" },
    hi: { ...EN, settings_title: "Sanad सेटिंग्स", send: "भेजें", close: "बंद करें" },
    bn: { ...EN, settings_title: "Sanad সেটিংস", send: "পাঠান", close: "বন্ধ" },
    ur: { ...BASE_AR, settings_title: "Sanad کی ترتیبات", send: "بھیجیں", close: "بند کریں" },
    fa: { ...BASE_AR, settings_title: "تنظیمات Sanad", send: "ارسال", close: "بستن" },
    ku: { ...BASE_AR, settings_title: "ڕێکخستنەکانی Sanad", send: "ناردن", close: "داخستن" },
    tr: { ...EN, settings_title: "Sanad Ayarları", send: "Gönder", close: "Kapat" },
    id: { ...EN, settings_title: "Pengaturan Sanad", send: "Kirim", close: "Tutup" },
    ms: { ...EN, settings_title: "Tetapan Sanad", send: "Hantar", close: "Tutup" },
    sw: { ...EN, settings_title: "Mipangilio ya Sanad", send: "Tuma", close: "Funga" },
    ha: { ...EN, settings_title: "Saitunan Sanad", send: "Aika", close: "Rufe" },
    am: { ...EN, settings_title: "የSanad ቅንብሮች", send: "ላክ", close: "ዝጋ" }
  };

  let currentLang = "ar";

  function normalizeLang(lang) {
    const raw = String(lang || "").trim().toLowerCase();
    if (DICTIONARY[raw]) return raw;
    const base = raw.split("-")[0];
    return DICTIONARY[base] ? base : "ar";
  }

  function translate(lang, key) {
    const code = normalizeLang(lang);
    const pack = DICTIONARY[code] || EN;
    return pack[key] ?? EN[key] ?? BASE_AR[key] ?? key;
  }

  function applyLanguage(lang) {
    if (typeof document === "undefined") return "ar";
    const code = normalizeLang(lang);
    currentLang = code;

    try {
      localStorage.setItem(STORAGE_KEY, code);
    } catch (_) {}

    document.documentElement.lang = code;
    document.documentElement.dir = RTL_LANGS.has(code) ? "rtl" : "ltr";

    document.querySelectorAll("[data-i18n]").forEach((node) => {
      if (node && node.dataset && node.dataset.i18n) {
        node.textContent = translate(code, node.dataset.i18n);
      }
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach((node) => {
      if (node && node.dataset && node.dataset.i18nPlaceholder) {
        node.placeholder = translate(code, node.dataset.i18nPlaceholder);
      }
    });
    document.querySelectorAll("[data-i18n-aria]").forEach((node) => {
      if (node && node.dataset && node.dataset.i18nAria) {
        node.setAttribute("aria-label", translate(code, node.dataset.i18nAria));
      }
    });
    document.querySelectorAll("[data-i18n-title]").forEach((node) => {
      if (node && node.dataset && node.dataset.i18nTitle) {
        node.setAttribute("title", translate(code, node.dataset.i18nTitle));
      }
    });

    try {
      window.dispatchEvent(new CustomEvent("sanad:lang-changed", {
        detail: { lang: code, dir: RTL_LANGS.has(code) ? "rtl" : "ltr" }
      }));
    } catch (_) {}

    return code;
  }

  function getCurrentLang() {
    return currentLang;
  }

  window.SanadI18n = {
    dictionary: DICTIONARY,
    t: translate,
    applyLanguage,
    getCurrentLang,
    normalizeLang
  };

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) currentLang = normalizeLang(saved);
  } catch (_) {}
})();
