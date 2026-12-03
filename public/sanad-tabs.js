(() => {
  const STORAGE_KEY = 'sanad_permanent_session_v4';
  const LEGACY_KEYS = ['sanad_permanent_session_v3', 'sanad_session', 'sanad_subscriber_session'];
  const DEVICE_KEY = 'sanad_device_id_v1';
  const LANG_KEY = 'sanad_ui_lang_v1';
  const TAB_KEY = 'sanad_active_tab_v1';

  const VALID_TABS = ['messages', 'radio', 'market', 'account'];

  const I18N = {
    ar: {
      htmlLang: 'ar',
      dir: 'rtl',
      toggleBtn: 'English',
      switchAccountBtn: 'تبديل الحساب',
      pageTitle: 'منظومة سند -- بوابة المشتركين',
      mainHeading: 'منظومة سند -- بوابة المشتركين',
      protocolBadge: 'بروتوكول جلسة دائمة v4',
      introText: 'رقم سند دولي غير مقيد ببلد معين. الفئة القياسية (ESS) تمنح رقماً واحداً مجاناً فقط، وأي رقم إضافي أو فئة مميزة (SLV $2.5 / GLD $5 / DMD $10) تكون بمقابل مالي. إذا أدخلت بريداً إلكترونياً صحيحاً فالجوال اختياري، وإذا لم يوجد بريد إلكتروني فرقم الجوال ضروري.',
      tierLabel: 'فئة الرقم',
      tierEss: 'القياسية الأساسية (ESS) -- رقم واحد مجاني',
      tierSlv: 'الفضية (SLV) -- $2.5',
      tierGld: 'الذهبية (GLD) -- $5',
      tierDmd: 'الماسية والخاصة VIP (DMD) -- $10',
      nameLabel: 'الاسم (اختياري)',
      namePlaceholder: 'الاسم الكامل',
      emailLabel: 'البريد الإلكتروني (اختياري إذا وُجد جوال)',
      emailPlaceholder: 'name@example.com',
      phoneLabel: 'رقم الجوال بصيغة دولية (ضروري إذا لم يوجد بريد إلكتروني)',
      phonePlaceholder: '+9677xxxxxxxx',
      requestNumBtn: 'استخراج رقم وكود (4 أرقام)',
      cardLabel: 'رقم البطاقة (8 أرقام يبدأ بـ 88)',
      cardPlaceholder: 'مثال: 88100001',
      codeLabel: 'رمز التفعيل (4 أرقام)',
      codePlaceholder: 'مثال: 1234',
      activateBtn: 'تفعيل الخدمة بشكل دائم',
      statusPrefix: 'حالة الحساب:',
      statusValue: 'مفعّل بشكل دائم',
      cardPrefix: 'رقم البطاقة:',
      channelPrefix: 'قناة الإشعار:',
      channelEmail: 'البريد الإلكتروني',
      channelPhone: 'الجوال / السنترال التلقائي',
      tabMessages: 'الرسائل والتنبيهات',
      tabRadio: 'راديو سند',
      tabMarket: 'الطقس والأسواق',
      tabAccount: 'بطاقتي والهوية',
      syncOnline: 'متصل ومزامن',
      syncCached: 'جلسة محفوظة محلياً',
      radioHeading: 'راديو سند',
      weatherMarketHeading: 'الطقس والأسواق',
      weatherPrefix: 'الطقس:',
      marketPrefix: 'الأسواق:',
      accountHeading: 'بطاقتي والهوية الدائمة',
      accountNote: 'الحساب مرتبط بهوية جهازك ورمز الجلسة الدائم؛ لا يُطلب منك إعادة الاشتراك أو إدخال الكود عند العودة أو تحديث الصفحة.',
      accCardLbl: 'رقم البطاقة:',
      accChannelLbl: 'القناة:',
      accTargetLbl: 'العنوان:',
      messagesHeading: 'الرسائل والتنبيهات',
      newMsgPlaceholder: 'اكتب رسالة جديدة...',
      sendMsgBtn: 'إرسال الرسالة',
      errPayment: 'هذه الفئة أو الرقم الإضافي يتطلب دفعاً مالياً.',
      errRequestNum: 'تعذر استخراج الرقم.',
      errActivate: 'تعذر إتمام التفعيل.',
      errNetwork: 'تعذر الاتصال بالسيرفر.',
      issuedLine: (msg, card, code) => `${msg} | الرقم: ${card} | الكود: ${code}`
    },
    en: {
      htmlLang: 'en',
      dir: 'ltr',
      toggleBtn: 'عربي',
      switchAccountBtn: 'Switch Account',
      pageTitle: 'Sanad System -- Subscriber Portal',
      mainHeading: 'Sanad System -- Subscriber Portal',
      protocolBadge: 'Persistent Session Protocol v4',
      introText: 'A Sanad number is international and not tied to a single country. Essential (ESS) grants one free number only; any additional number or premium tier (SLV $2.5 / GLD $5 / DMD $10) requires payment. If you enter a valid email, mobile is optional; if there is no email, a mobile number is required.',
      tierLabel: 'Number Tier',
      tierEss: 'Essential (ESS) -- One free number',
      tierSlv: 'Silver (SLV) -- $2.5',
      tierGld: 'Gold (GLD) -- $5',
      tierDmd: 'Diamond & VIP (DMD) -- $10',
      nameLabel: 'Name (optional)',
      namePlaceholder: 'Full name',
      emailLabel: 'Email (optional if mobile is provided)',
      emailPlaceholder: 'name@example.com',
      phoneLabel: 'International Mobile Number (required if no email)',
      phonePlaceholder: '+9677xxxxxxxx',
      requestNumBtn: 'Get Number & 4-Digit Code',
      cardLabel: 'Card Number (8 digits starting with 88)',
      cardPlaceholder: 'Example: 88100001',
      codeLabel: 'Activation Code (4 digits)',
      codePlaceholder: 'Example: 1234',
      activateBtn: 'Activate Service Permanently',
      statusPrefix: 'Account Status:',
      statusValue: 'Permanently Active',
      cardPrefix: 'Card Number:',
      channelPrefix: 'Notification Channel:',
      channelEmail: 'Email',
      channelPhone: 'Mobile / Automated PBX',
      tabMessages: 'Messages & Alerts',
      tabRadio: 'Sanad Radio',
      tabMarket: 'Weather & Markets',
      tabAccount: 'My Card & ID',
      syncOnline: 'Connected & Synced',
      syncCached: 'Local Session Active',
      radioHeading: 'Sanad Radio',
      weatherMarketHeading: 'Weather & Markets',
      weatherPrefix: 'Weather:',
      marketPrefix: 'Markets:',
      accountHeading: 'My Card & Persistent Identity',
      accountNote: 'Your account is bound to your device ID and permanent session token; you will not be asked to re-subscribe on reload or return.',
      accCardLbl: 'Card Number:',
      accChannelLbl: 'Channel:',
      accTargetLbl: 'Target:',
      messagesHeading: 'Messages & Alerts',
      newMsgPlaceholder: 'Write a new message...',
      sendMsgBtn: 'Send Message',
      errPayment: 'This tier or additional number requires payment.',
      errRequestNum: 'Unable to issue a number.',
      errActivate: 'Unable to complete activation.',
      errNetwork: 'Unable to connect to the server.',
      issuedLine: (msg, card, code) => `${msg} | Number: ${card} | Code: ${code}`
    }
  };

  let currentLang = localStorage.getItem(LANG_KEY) === 'en' ? 'en' : 'ar';
  let activeTab = VALID_TABS.includes(localStorage.getItem(TAB_KEY)) ? localStorage.getItem(TAB_KEY) : 'messages';
  let lastWorkspaceData = null;

  const onboardingBox = document.getElementById('onboarding-box');
  const workspaceBox = document.getElementById('workspace-box');
  const feedback = document.getElementById('feedback');
  const switchAccountBtn = document.getElementById('switchAccountBtn');

  function t() {
    return I18N[currentLang] || I18N.ar;
  }

  function getDeviceId() {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = 'DEV-' + Math.random().toString(36).slice(2, 12) + '-' + Date.now().toString(36);
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  }

  function getSavedSession() {
    try {
      const primary = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      if (primary && (primary.token || primary.cardNumber)) return primary;
      for (const k of LEGACY_KEYS) {
        const legacy = JSON.parse(localStorage.getItem(k) || 'null');
        if (legacy && (legacy.token || legacy.cardNumber)) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy));
          return legacy;
        }
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function saveSession(session) {
    if (!session) return;
    const normalized = {
      ...session,
      deviceId: session.deviceId || getDeviceId(),
      updatedAt: Date.now()
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    for (const k of LEGACY_KEYS) {
      localStorage.setItem(k, JSON.stringify(normalized));
    }
  }

  function clearSession() {
    localStorage.removeItem(STORAGE_KEY);
    for (const k of LEGACY_KEYS) {
      localStorage.removeItem(k);
    }
    workspaceBox.classList.add('hidden');
    switchAccountBtn.classList.add('hidden');
    onboardingBox.classList.remove('hidden');
  }

  function setActiveTab(tabName) {
    const next = VALID_TABS.includes(tabName) ? tabName : 'messages';
    activeTab = next;
    localStorage.setItem(TAB_KEY, next);

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const isMatch = btn.dataset.tab === next;
      btn.classList.toggle('active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.id === `tab-${next}`);
    });
  }

  function applyLanguage(lang) {
    currentLang = lang === 'en' ? 'en' : 'ar';
    localStorage.setItem(LANG_KEY, currentLang);
    const dict = t();

    document.documentElement.lang = dict.htmlLang;
    document.documentElement.dir = dict.dir;
    document.getElementById('pageTitle').textContent = dict.pageTitle;
    document.getElementById('mainHeading').textContent = dict.mainHeading;
    document.getElementById('protocolBadge').textContent = dict.protocolBadge;
    document.getElementById('langToggleBtn').textContent = dict.toggleBtn;
    document.getElementById('switchAccountBtn').textContent = dict.switchAccountBtn;
    document.getElementById('introText').textContent = dict.introText;
    document.getElementById('tierLabel').textContent = dict.tierLabel;
    document.getElementById('tierEss').textContent = dict.tierEss;
    document.getElementById('tierSlv').textContent = dict.tierSlv;
    document.getElementById('tierGld').textContent = dict.tierGld;
    document.getElementById('tierDmd').textContent = dict.tierDmd;
    document.getElementById('nameLabel').textContent = dict.nameLabel;
    document.getElementById('subscriberName').placeholder = dict.namePlaceholder;
    document.getElementById('emailLabel').textContent = dict.emailLabel;
    document.getElementById('email').placeholder = dict.emailPlaceholder;
    document.getElementById('phoneLabel').textContent = dict.phoneLabel;
    document.getElementById('phone').placeholder = dict.phonePlaceholder;
    document.getElementById('requestNumBtn').textContent = dict.requestNumBtn;
    document.getElementById('cardLabel').textContent = dict.cardLabel;
    document.getElementById('cardNumber').placeholder = dict.cardPlaceholder;
    document.getElementById('codeLabel').textContent = dict.codeLabel;
    document.getElementById('code').placeholder = dict.codePlaceholder;
    document.getElementById('activateBtn').textContent = dict.activateBtn;
    document.getElementById('statusPrefix').textContent = dict.statusPrefix;
    document.getElementById('statusValue').textContent = dict.statusValue;
    document.getElementById('cardPrefix').textContent = dict.cardPrefix;
    document.getElementById('channelPrefix').textContent = dict.channelPrefix;
    document.getElementById('tabBtnMessages').textContent = dict.tabMessages;
    document.getElementById('tabBtnRadio').textContent = dict.tabRadio;
    document.getElementById('tabBtnMarket').textContent = dict.tabMarket;
    document.getElementById('tabBtnAccount').textContent = dict.tabAccount;
    document.getElementById('radioHeading').textContent = dict.radioHeading;
    document.getElementById('weatherMarketHeading').textContent = dict.weatherMarketHeading;
    document.getElementById('accountHeading').textContent = dict.accountHeading;
    document.getElementById('accountNote').textContent = dict.accountNote;
    document.getElementById('accCardLbl').textContent = dict.accCardLbl;
    document.getElementById('accChannelLbl').textContent = dict.accChannelLbl;
    document.getElementById('accTargetLbl').textContent = dict.accTargetLbl;
    document.getElementById('messagesHeading').textContent = dict.messagesHeading;
    document.getElementById('newMsgText').placeholder = dict.newMsgPlaceholder;
    document.getElementById('sendMsgBtn').textContent = dict.sendMsgBtn;

    const saved = getSavedSession();
    if (saved) {
      const chText = saved.primaryChannel === 'email' ? dict.channelEmail : dict.channelPhone;
      document.getElementById('wsChannel').textContent = chText;
      document.getElementById('accChannelVal').textContent = chText;
    }
    if (lastWorkspaceData) {
      renderWorkspaceData(lastWorkspaceData);
    }
  }

  function showFeedback(text, type) {
    feedback.textContent = text;
    feedback.className = 'msg ' + (type === 'err' ? 'err' : type === 'warn' ? 'warn' : 'ok');
  }

  function renderWorkspaceData(data) {
    const dict = t();
    if (data.radio) {
      document.getElementById('radioTitle').textContent =
        `${data.radio.stationName || ''} -- ${data.radio.streamTitle || ''}`;
      if (data.radio.status) {
        document.getElementById('radioStreamStatus').textContent = data.radio.status;
      }
    }
    if (data.marketAndWeather) {
      document.getElementById('weatherText').textContent =
        `${dict.weatherPrefix} ${data.marketAndWeather.weather || ''}`;
      document.getElementById('marketText').textContent =
        `${dict.marketPrefix} ${data.marketAndWeather.marketNote || ''}`;
    }
    const listEl = document.getElementById('messagesList');
    listEl.innerHTML = '';
    (data.messages || []).forEach((m) => {
      const div = document.createElement('div');
      div.className = 'msg-item';
      const senderEl = document.createElement('span');
      senderEl.className = 'sender';
      senderEl.textContent = `${m.sender || ''}:`;
      const bodyEl = document.createElement('span');
      bodyEl.textContent = ` ${m.text || ''}`;
      div.appendChild(senderEl);
      div.appendChild(bodyEl);
      listEl.appendChild(div);
    });
  }

  function enterWorkspaceUI(session, isOnlineSynced) {
    const dict = t();
    onboardingBox.classList.add('hidden');
    workspaceBox.classList.remove('hidden');
    switchAccountBtn.classList.remove('hidden');

    const chText = session.primaryChannel === 'email' ? dict.channelEmail : dict.channelPhone;
    const targetText = session.targetAddress || '';
    const cardText = session.cardNumber || '';

    document.getElementById('wsCard').textContent = cardText;
    document.getElementById('wsChannel').textContent = chText;
    document.getElementById('wsTarget').textContent = targetText;

    document.getElementById('accCardVal').textContent = cardText;
    document.getElementById('accChannelVal').textContent = chText;
    document.getElementById('accTargetVal').textContent = targetText;
    document.getElementById('syncState').textContent = isOnlineSynced ? dict.syncOnline : dict.syncCached;

    setActiveTab(activeTab);
  }

  async function loadWorkspace(session) {
    enterWorkspaceUI(session, false);
    try {
      const res = await fetch(
        `/api/client/workspace?token=${encodeURIComponent(session.token || '')}&cardNumber=${encodeURIComponent(session.cardNumber || '')}&deviceId=${encodeURIComponent(getDeviceId())}`
      );
      const data = await res.json();
      if (!res.ok || !data || !data.ok) return;
      lastWorkspaceData = data;
      enterWorkspaceUI(session, true);
      renderWorkspaceData(data);
    } catch (_) {}
  }

  // WhatsApp-style permanent session boot: never forces re-onboarding on transient network issues
  async function bootSession() {
    applyLanguage(currentLang);
    setActiveTab(activeTab);

    const saved = getSavedSession();
    if (!saved || (!saved.token && !saved.cardNumber)) return;

    // Immediately show workspace from permanent local identity
    await loadWorkspace(saved);

    // Background verification & token refresh without ever kicking out an active subscriber on network hiccup
    try {
      const res = await fetch(
        `/api/session/status?token=${encodeURIComponent(saved.token || '')}&cardNumber=${encodeURIComponent(saved.cardNumber || '')}&deviceId=${encodeURIComponent(getDeviceId())}`
      );
      const data = await res.json();
      if (data && data.ok && data.activated) {
        const merged = { ...saved, ...(data.session || {}) };
        saveSession(merged);
        await loadWorkspace(merged);
      } else if (data && data.ok === false && data.revoked === true) {
        clearSession();
      }
    } catch (_) {
      // Keep persistent session active seamlessly
    }
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  document.getElementById('langToggleBtn').addEventListener('click', () => {
    applyLanguage(currentLang === 'ar' ? 'en' : 'ar');
  });

  switchAccountBtn.addEventListener('click', () => {
    clearSession();
  });

  document.getElementById('requestNumBtn').addEventListener('click', async () => {
    const dict = t();
    const payload = {
      tier: document.getElementById('tier').value,
      subscriberName: document.getElementById('subscriberName').value.trim(),
      email: document.getElementById('email').value.trim(),
      phone: document.getElementById('phone').value.trim(),
      deviceId: getDeviceId()
    };

    try {
      const res = await fetch('/api/client/request-number', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (res.status === 402 || data.requiresPayment) {
        showFeedback(data.message || dict.errPayment, 'warn');
        return;
      }
      if (!res.ok || !data.ok || !data.card) {
        showFeedback(data.message || dict.errRequestNum, 'err');
        return;
      }

      document.getElementById('cardNumber').value = data.card.cardNumber;
      document.getElementById('code').value = data.card.code;
      showFeedback(
        dict.issuedLine(data.message, data.card.cardNumber, data.card.code),
        'ok'
      );
    } catch (_) {
      showFeedback(dict.errNetwork, 'err');
    }
  });

  document.getElementById('activateBtn').addEventListener('click', async () => {
    const dict = t();
    const payload = {
      cardNumber: document.getElementById('cardNumber').value.trim(),
      code: document.getElementById('code').value.trim(),
      subscriberName: document.getElementById('subscriberName').value.trim(),
      email: document.getElementById('email').value.trim(),
      phone: document.getElementById('phone').value.trim(),
      deviceId: getDeviceId()
    };

    try {
      const res = await fetch('/api/session/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.session) {
        showFeedback(data.message || dict.errActivate, 'err');
        return;
      }
      saveSession(data.session);
      showFeedback(data.message, 'ok');
      await loadWorkspace(data.session);
    } catch (_) {
      showFeedback(dict.errNetwork, 'err');
    }
  });

  document.getElementById('sendMsgBtn').addEventListener('click', async () => {
    const saved = getSavedSession();
    const inputEl = document.getElementById('newMsgText');
    const text = inputEl.value.trim();
    if (!saved || !text) return;

    try {
      const res = await fetch('/api/client/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: saved.token,
          cardNumber: saved.cardNumber,
          deviceId: getDeviceId(),
          text
        })
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        inputEl.value = '';
        await loadWorkspace(saved);
      }
    } catch (_) {}
  });

  bootSession();
})();
