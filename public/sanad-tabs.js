(() => {
  'use strict';

  const STORAGE_KEY = 'sanad_permanent_session_v4';
  const LEGACY_KEYS = ['sanad_permanent_session_v3', 'sanad_session', 'sanad_subscriber_session'];
  const CLIENT_SESSION_BRIDGE_KEY = 'sanad_client_session_v199';
  const DEVICE_KEY = 'sanad_device_id_v1';
  const LANG_KEY = 'sanad_ui_lang_v1';
  const TAB_KEY = 'sanad_active_tab_v1';
  const FOLDER_KEY = 'sanad_active_folder_v1';
  const MAX_AUDIO_BYTES = 1800000;
  const MAX_ATTACHMENT_BYTES = 2500000;

  const VALID_TABS = ['messages', 'radio', 'market', 'business', 'account'];
  const VALID_FOLDERS = ['inbox', 'alerts', 'sent', 'starred', 'archive'];

  const I18N = {
    ar: {
      htmlLang: 'ar',
      dir: 'rtl',
      toggleBtn: 'English',
      switchAccountBtn: 'تبديل الحساب',
      pageTitle: 'منظومة سند -- بوابة المشتركين',
      mainHeading: 'منظومة سند -- بوابة المشتركين',
      protocolBadge: 'بروتوكول جلسة دائمة v4.3.1',
      introText:
        'رقم سند دولي غير مقيد ببلد معين. الفئة القياسية (ESS) تمنح رقماً واحداً مجاناً فقط، وأي رقم إضافي أو فئة مميزة (SLV $2.5 / GLD $5 / DMD $10) تكون بمقابل مالي. إذا أدخلت بريداً إلكترونياً صحيحاً فالجوال اختياري، وإذا لم يوجد بريد إلكتروني فرقم الجوال ضروري.',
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
      statusPrefix: 'الحالة:',
      statusValue: 'متصل',
      statusOffline: 'أوفلاين',
      channelEmail: 'البريد الإلكتروني',
      channelPhone: 'الجوال / السنترال التلقائي',
      tabMessages: 'الرسائل والتنبيهات',
      tabRadio: 'راديو سند',
      tabMarket: 'الطقس والصلاة والبورصة',
      tabBusiness: 'أعمال سند',
      tabAccount: 'بطاقتي والهوية',
      folderInbox: 'الوارد',
      folderAlerts: 'التنبيهات',
      folderSent: 'المرسلة',
      folderStarred: 'المثبتة',
      folderArchive: 'الأرشيف',
      emptyFolder: 'لا توجد رسائل في هذا المجلد حالياً.',
      voiceRecordBtn: 'تسجيل رسالة صوتية',
      voiceStopBtn: 'إيقاف التسجيل',
      voiceAttachLabel: 'إرفاق صوت',
      voiceRecording: 'جارٍ التسجيل...',
      voiceReady: (sec) => `مقطع صوتي جاهز للإرسال (${sec} ث)`,
      voiceFileReady: (name) => `ملف صوتي جاهز للإرسال: ${name}`,
      attachmentReady: (name) => `مرفق جاهز للإرسال: ${name}`,
      voiceTooLarge: 'حجم الملف أو المقطع كبير؛ يُرجى اختيار حجم أصغر.',
      voiceUnavailable: 'تسجيل الصوت غير متاح على هذا المتصفح أو الإذن مرفوض.',
      syncOnline: 'متصل',
      syncCached: 'جلسة محفوظة محلياً',
      radioHeading: 'راديو سند',
      weatherMarketHeading: 'الطقس ومواقيت الصلاة والبورصة',
      businessHeading: 'أعمال سند -- جناح رجال المال والأعمال',
      weatherPrefix: 'الطقس:',
      marketPrefix: 'الأسواق:',
      accountHeading: 'بطاقتي والهوية الدائمة',
      accountNote:
        'الحساب مرتبط بهوية جهازك ورمز الجلسة الدائم؛ لا يُطلب منك إعادة الاشتراك أو إدخال الكود عند العودة أو تحديث الصفحة.',
      accCardLbl: 'رقم البطاقة:',
      accChannelLbl: 'القناة:',
      accTargetLbl: 'العنوان:',
      messagesHeading: 'الرسائل والتنبيهات',
      newMsgPlaceholder: 'اكتب رسالة جديدة...',
      sendMsgBtn: 'إرسال الرسالة',
      errPayment: 'هذه الفئة أو الرقم الإضافي يتطلب دفعاً مالياً.',
      errRequestNum: 'تعذر استخراج الرقم.',
      errActivate: 'تعذر إتمام التفعيل.',
      errSendMsg: 'تعذر إرسال الرسالة حالياً.',
      errMoveMsg: 'تعذر نقل الرسالة إلى المجلد المطلوب.',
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
      protocolBadge: 'Persistent Session Protocol v4.3.1',
      introText:
        'A Sanad number is international and not tied to a single country. Essential (ESS) grants one free number only; any additional number or premium tier (SLV $2.5 / GLD $5 / DMD $10) requires payment. If you enter a valid email, mobile is optional; if there is no email, a mobile number is required.',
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
      statusPrefix: 'Status:',
      statusValue: 'Connected',
      statusOffline: 'Offline',
      channelEmail: 'Email',
      channelPhone: 'Mobile / Automated PBX',
      tabMessages: 'Messages & Alerts',
      tabRadio: 'Sanad Radio',
      tabMarket: 'Weather, Prayer & Markets',
      tabBusiness: 'Sanad Business',
      tabAccount: 'My Card & ID',
      folderInbox: 'Inbox',
      folderAlerts: 'Alerts',
      folderSent: 'Sent',
      folderStarred: 'Starred',
      folderArchive: 'Archive',
      emptyFolder: 'No messages in this folder yet.',
      voiceRecordBtn: 'Record Voice Note',
      voiceStopBtn: 'Stop Recording',
      voiceAttachLabel: 'Attach Audio',
      voiceRecording: 'Recording...',
      voiceReady: (sec) => `Voice note ready to send (${sec}s)`,
      voiceFileReady: (name) => `Audio file ready to send: ${name}`,
      attachmentReady: (name) => `Attachment ready to send: ${name}`,
      voiceTooLarge: 'File or audio clip is too large; please choose a smaller file.',
      voiceUnavailable: 'Voice recording is unavailable or microphone permission was denied.',
      syncOnline: 'Connected',
      syncCached: 'Local Session Active',
      radioHeading: 'Sanad Radio',
      weatherMarketHeading: 'Weather, Prayer & Markets',
      businessHeading: 'Sanad Business -- Executive & Trade Suite',
      weatherPrefix: 'Weather:',
      marketPrefix: 'Markets:',
      accountHeading: 'My Card & Persistent Identity',
      accountNote:
        'Your account is bound to your device ID and permanent session token; you will not be asked to re-subscribe on reload or return.',
      accCardLbl: 'Card Number:',
      accChannelLbl: 'Channel:',
      accTargetLbl: 'Target:',
      messagesHeading: 'Messages & Alerts',
      newMsgPlaceholder: 'Write a new message...',
      sendMsgBtn: 'Send Message',
      errPayment: 'This tier or additional number requires payment.',
      errRequestNum: 'Unable to issue a number.',
      errActivate: 'Unable to complete activation.',
      errSendMsg: 'Unable to send message right now.',
      errMoveMsg: 'Unable to move message to the selected folder.',
      errNetwork: 'Unable to connect to the server.',
      issuedLine: (msg, card, code) => `${msg} | Number: ${card} | Code: ${code}`
    }
  };

  function safeGetStorage(key) {
    try {
      return localStorage.getItem(key);
    } catch (_) {
      return null;
    }
  }

  function safeSetStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch (_) {}
  }

  function safeRemoveStorage(key) {
    try {
      localStorage.removeItem(key);
    } catch (_) {}
  }

  function toAsciiDigits(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
  }

  function setTextIfExists(id, text) {
    const el = document.getElementById(id);
    if (!el || typeof text !== 'string') return;
    const labelEl = el.querySelector('.status-label');
    if (labelEl) {
      labelEl.textContent = text;
    } else {
      el.textContent = text;
    }
  }

  function setPlaceholderIfExists(id, placeholder) {
    const el = document.getElementById(id);
    if (el && typeof placeholder === 'string') {
      el.placeholder = placeholder;
    }
  }

  function isBrowserOnline() {
    return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  }

  function setConnectionState(isOnline) {
    const browserUp = isBrowserOnline();
    const online = Boolean(isOnline) && browserUp;
    const statusEl = document.getElementById('statusValue');
    if (!statusEl) return;
    statusEl.classList.toggle('is-online', online);
    statusEl.classList.toggle('is-local', !online && browserUp);
    statusEl.classList.toggle('is-offline', !browserUp);
    const lbl = statusEl.querySelector('.status-label');
    if (lbl) {
      lbl.textContent = browserUp ? t().statusValue : t().statusOffline;
    }
  }

  async function postJson(url, payload) {
    const res = await fetch(url, {
      method: 'POST',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    let data = {};
    try {
      data = await res.json();
    } catch (_) {
      data = { ok: false };
    }
    return { res, data };
  }

  let currentLang = safeGetStorage(LANG_KEY) === 'en' ? 'en' : 'ar';
  const storedTab = safeGetStorage(TAB_KEY);
  let activeTab = VALID_TABS.includes(storedTab) ? storedTab : 'messages';
  const storedFolder = safeGetStorage(FOLDER_KEY);
  let activeFolder = VALID_FOLDERS.includes(storedFolder) ? storedFolder : 'inbox';
  let lastWorkspaceData = null;
  let lastOnlineSynced = false;
  let isBusyAction = false;

  let mediaRecorder = null;
  let activeStream = null;
  let audioChunks = [];
  let recordStartTime = 0;
  let pendingAudio = null;

  const onboardingBox = document.getElementById('onboarding-box');
  const workspaceBox = document.getElementById('workspace-box');
  const feedback = document.getElementById('feedback');
  const switchAccountBtn = document.getElementById('switchAccountBtn');

  function t() {
    return I18N[currentLang] || I18N.ar;
  }

  function normalizeFolder(folder) {
    const clean = String(folder || '').trim().toLowerCase();
    return VALID_FOLDERS.includes(clean) ? clean : 'inbox';
  }

  function getDeviceId() {
    let id = safeGetStorage(DEVICE_KEY);
    if (!id) {
      id = 'DEV-' + Math.random().toString(36).slice(2, 12) + '-' + Date.now().toString(36);
      safeSetStorage(DEVICE_KEY, id);
    }
    return id;
  }

  function hasValidSessionShape(obj) {
    return Boolean(obj && typeof obj === 'object' && (obj.token || obj.cardNumber || obj.active));
  }

  function getSavedSession() {
    try {
      const primaryRaw = safeGetStorage(STORAGE_KEY);
      if (primaryRaw) {
        const primary = JSON.parse(primaryRaw);
        if (hasValidSessionShape(primary)) return primary;
      }
      for (const k of LEGACY_KEYS) {
        const raw = safeGetStorage(k);
        if (!raw) continue;
        const legacy = JSON.parse(raw);
        if (hasValidSessionShape(legacy)) {
          safeSetStorage(STORAGE_KEY, JSON.stringify(legacy));
          return legacy;
        }
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  function saveSession(session) {
    if (!hasValidSessionShape(session)) return;
    const existing = getSavedSession() || {};
    const cleanCard = toAsciiDigits(session.cardNumber || existing.cardNumber || '').trim();
    const normalized = {
      ...existing,
      ...session,
      token: session.token || existing.token || '',
      cardNumber: cleanCard,
      primaryChannel: session.primaryChannel || existing.primaryChannel || '',
      targetAddress: session.targetAddress || existing.targetAddress || '',
      deviceId: session.deviceId || existing.deviceId || getDeviceId(),
      updatedAt: Date.now()
    };
    const serialized = JSON.stringify(normalized);
    safeSetStorage(STORAGE_KEY, serialized);
    for (const k of LEGACY_KEYS) {
      safeSetStorage(k, serialized);
    }
    safeSetStorage(CLIENT_SESSION_BRIDGE_KEY, JSON.stringify({
      cardNumber: normalized.cardNumber,
      code: normalized.code || existing.code || '',
      subscriberName: normalized.subscriberName || existing.subscriberName || normalized.cardNumber,
      authenticated: Boolean(normalized.cardNumber)
    }));
    if (typeof window !== 'undefined') {
      window.SanadSession = {
        cardNumber: normalized.cardNumber,
        code: normalized.code || existing.code || '',
        tier: normalized.tier || 'ESS',
        primaryChannel: normalized.primaryChannel,
        targetAddress: normalized.targetAddress
      };
    }
  }

  function clearFeedback() {
    if (!feedback) return;
    feedback.textContent = '';
    feedback.className = 'msg hidden';
  }

  function showFeedback(text, type) {
    if (!feedback) return;
    feedback.textContent = String(text || '');
    feedback.className = 'msg ' + (type === 'err' ? 'err' : type === 'warn' ? 'warn' : 'ok');
  }

  function stopActiveMicrophoneStream() {
    if (activeStream) {
      try {
        activeStream.getTracks().forEach((tr) => tr.stop());
      } catch (_) {}
      activeStream = null;
    }
  }

  function updateVoiceUI(statusText = '', isRecording = false) {
    const dict = t();
    const recBtn = document.getElementById('voiceRecordBtn');
    const statusEl = document.getElementById('voiceStatusText');
    if (recBtn) {
      recBtn.textContent = isRecording ? dict.voiceStopBtn : dict.voiceRecordBtn;
      recBtn.classList.toggle('is-recording', Boolean(isRecording));
    }
    if (statusEl) {
      if (statusText) {
        statusEl.textContent = statusText;
      } else if (pendingAudio) {
        if (pendingAudio.isAttachment && pendingAudio.fileName) {
          statusEl.textContent = dict.attachmentReady(pendingAudio.fileName);
        } else if (pendingAudio.fileName) {
          statusEl.textContent = dict.voiceFileReady(pendingAudio.fileName);
        } else {
          statusEl.textContent = dict.voiceReady(pendingAudio.durationSec || 1);
        }
      } else {
        statusEl.textContent = '';
      }
    }
  }

  function clearPendingAudio() {
    pendingAudio = null;
    if (typeof window !== 'undefined') {
      window.__sanadPendingAttachment = null;
    }
    const fileInput = document.getElementById('voiceFileInput');
    if (fileInput) fileInput.value = '';
    const attachInput = document.getElementById('attachmentFileInput');
    if (attachInput) attachInput.value = '';
    updateVoiceUI('', false);
  }

  function clearSession() {
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      try {
        mediaRecorder.stop();
      } catch (_) {}
    }
    stopActiveMicrophoneStream();
    safeRemoveStorage(STORAGE_KEY);
    safeRemoveStorage(CLIENT_SESSION_BRIDGE_KEY);
    for (const k of LEGACY_KEYS) {
      safeRemoveStorage(k);
    }
    if (typeof window !== 'undefined') {
      window.SanadSession = null;
    }
    lastWorkspaceData = null;
    lastOnlineSynced = false;
    clearPendingAudio();
    if (workspaceBox) workspaceBox.classList.add('hidden');
    if (switchAccountBtn) switchAccountBtn.classList.add('hidden');
    if (onboardingBox) onboardingBox.classList.remove('hidden');
    clearFeedback();
  }

  function renderFolderCounts(counts = {}) {
    for (const folder of VALID_FOLDERS) {
      const val = Number(counts[folder] || 0);
      setTextIfExists(`folderCount-${folder}`, String(val));
      document.querySelectorAll(`[data-folder-count="${folder}"]`).forEach((el) => {
        el.textContent = String(val);
      });
    }
  }

  function setActiveFolder(folderName, reloadFromServer = true) {
    const next = normalizeFolder(folderName);
    activeFolder = next;
    safeSetStorage(FOLDER_KEY, next);

    document.querySelectorAll('.folder-btn,[data-folder]').forEach((btn) => {
      const btnFolder = btn.dataset ? btn.dataset.folder : '';
      if (!btnFolder) return;
      const isMatch = normalizeFolder(btnFolder) === next;
      btn.classList.toggle('active', isMatch);
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-pressed', isMatch ? 'true' : 'false');
    });

    if (reloadFromServer) {
      const saved = getSavedSession();
      if (hasValidSessionShape(saved)) {
        loadWorkspace(saved);
      }
    }
  }

  function setActiveTab(tabName) {
    const next = VALID_TABS.includes(tabName) ? tabName : 'messages';
    activeTab = next;
    safeSetStorage(TAB_KEY, next);
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(TAB_KEY, next);
      }
    } catch (_) {}

    if (typeof window !== 'undefined' && window.SanadSinglePageTabs && typeof window.SanadSinglePageTabs.openTab === 'function') {
      window.SanadSinglePageTabs.openTab(next, workspaceBox, { scrollTop: false });
    }

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      const isMatch = btn.dataset.tab === next;
      btn.classList.toggle('active', isMatch);
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
    });

    document.querySelectorAll('.tab-panel').forEach((panel) => {
      const isMatch = panel.id === `tab-${next}`;
      panel.classList.toggle('active', isMatch);
      panel.classList.toggle('is-active', isMatch);
      panel.classList.toggle('is-sanad-active', isMatch);
      panel.classList.toggle('hidden', !isMatch);
      panel.hidden = !isMatch;
      panel.style.setProperty('display', isMatch ? 'block' : 'none', 'important');
    });

    if (typeof window !== 'undefined') {
      try {
        window.dispatchEvent(new CustomEvent('sanad:tab-changed', { detail: { tab: next } }));
      } catch (_) {}
      if (typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    }
  }

  function renderWorkspaceData(data) {
    if (!data || typeof data !== 'object') return;
    const dict = t();

    if (data.folder && VALID_FOLDERS.includes(data.folder)) {
      activeFolder = data.folder;
      setActiveFolder(activeFolder, false);
    }

    if (data.folderCounts) {
      renderFolderCounts(data.folderCounts);
    }

    if (data.radio) {
      const station = data.radio.stationName || '';
      const stream = data.radio.streamTitle || '';
      const combined = station && stream ? `${station} -- ${stream}` : station || stream;
      setTextIfExists('radioTitle', combined);
      if (data.radio.status) {
        setTextIfExists('radioStreamStatus', data.radio.status);
      }
    }

    if (data.marketAndWeather) {
      setTextIfExists('weatherText', `${dict.weatherPrefix} ${data.marketAndWeather.weather || ''}`);
      setTextIfExists('marketText', `${dict.marketPrefix} ${data.marketAndWeather.marketNote || ''}`);
    }

    const listEl = document.getElementById('messagesList');
    if (listEl) {
      listEl.innerHTML = '';
      const items = Array.isArray(data.messages) ? data.messages : [];
      if (!items.length) {
        const emptyDiv = document.createElement('div');
        emptyDiv.className = 'msg-empty';
        emptyDiv.textContent = dict.emptyFolder;
        listEl.appendChild(emptyDiv);
        return;
      }

      items.forEach((m) => {
        const div = document.createElement('div');
        div.className = 'msg-item';
        if (m && m.id) div.dataset.messageId = String(m.id);

        const senderEl = document.createElement('span');
        senderEl.className = 'sender';
        senderEl.textContent = m && m.sender ? `${m.sender}:` : '';
        div.appendChild(senderEl);

        if (m && m.text) {
          const bodyEl = document.createElement('span');
          bodyEl.textContent = ` ${m.text}`;
          div.appendChild(bodyEl);
        }

        const audioSrc = m && (m.audioData || m.audioUrl);
        if (audioSrc && typeof audioSrc === 'string') {
          const audioWrap = document.createElement('div');
          audioWrap.style.marginTop = '8px';

          const audioEl = document.createElement('audio');
          audioEl.controls = true;
          audioEl.preload = 'none';
          audioEl.src = audioSrc;
          audioEl.style.maxWidth = '100%';
          audioWrap.appendChild(audioEl);

          if (m.durationSec) {
            const durSpan = document.createElement('span');
            durSpan.className = 'voice-status';
            durSpan.style.marginInlineStart = '8px';
            durSpan.textContent = `${m.durationSec}s`;
            audioWrap.appendChild(durSpan);
          }

          div.appendChild(audioWrap);
        }

        const attachSrc = m && (m.attachmentData || m.attachmentUrl);
        if (attachSrc && typeof attachSrc === 'string') {
          const fileWrap = document.createElement('div');
          fileWrap.style.marginTop = '6px';
          const fileLink = document.createElement('a');
          fileLink.href = attachSrc;
          fileLink.download = m.fileName || 'sanad-attachment';
          fileLink.textContent = `📎 ${m.fileName || 'مرفق'}`;
          fileLink.style.color = '#7dd3fc';
          fileWrap.appendChild(fileLink);
          div.appendChild(fileWrap);
        }

        if (m && m.id) {
          const actionsWrap = document.createElement('div');
          actionsWrap.style.marginTop = '6px';
          actionsWrap.style.display = 'flex';
          actionsWrap.style.flexWrap = 'wrap';
          actionsWrap.style.gap = '6px';

          const targets = [
            ['starred', dict.folderStarred],
            ['archive', dict.folderArchive],
            ['inbox', dict.folderInbox]
          ].filter(([f]) => f !== activeFolder);

          targets.forEach(([targetF, label]) => {
            const moveBtn = document.createElement('button');
            moveBtn.type = 'button';
            moveBtn.className = 'folder-btn';
            moveBtn.style.padding = '3px 8px';
            moveBtn.style.fontSize = '11.5px';
            moveBtn.textContent = label;
            moveBtn.addEventListener('click', (ev) => {
              ev.stopPropagation();
              moveMessageToFolder(m.id, targetF);
            });
            actionsWrap.appendChild(moveBtn);
          });

          div.appendChild(actionsWrap);
        }

        listEl.appendChild(div);
      });

      const searchInput = document.getElementById('messagesSearchInput');
      if (searchInput && searchInput.value.trim()) {
        searchInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  }

  function populateAccountIdentity(session, isOnlineSynced) {
    const dict = t();
    const chText = session.primaryChannel === 'email' ? dict.channelEmail : dict.channelPhone;
    const browserUp = isBrowserOnline();
    const effectiveOnline = Boolean(isOnlineSynced) && browserUp;

    setTextIfExists('accCardVal', toAsciiDigits(session.cardNumber || ''));
    setTextIfExists('accChannelVal', chText);
    setTextIfExists('accTargetVal', session.targetAddress || '');
    setTextIfExists('syncState', effectiveOnline ? dict.syncOnline : (browserUp ? dict.syncCached : dict.statusOffline));
    setConnectionState(effectiveOnline);
  }

  function applyLanguage(lang) {
    currentLang = lang === 'en' ? 'en' : 'ar';
    safeSetStorage(LANG_KEY, currentLang);
    const dict = t();

    document.documentElement.lang = dict.htmlLang;
    document.documentElement.dir = dict.dir;

    setTextIfExists('pageTitle', dict.pageTitle);
    setTextIfExists('mainHeading', dict.mainHeading);
    setTextIfExists('protocolBadge', dict.protocolBadge);
    setTextIfExists('langToggleBtn', dict.toggleBtn);
    setTextIfExists('switchAccountBtn', dict.switchAccountBtn);
    setTextIfExists('introText', dict.introText);
    setTextIfExists('tierLabel', dict.tierLabel);
    setTextIfExists('tierEss', dict.tierEss);
    setTextIfExists('tierSlv', dict.tierSlv);
    setTextIfExists('tierGld', dict.tierGld);
    setTextIfExists('tierDmd', dict.tierDmd);
    setTextIfExists('nameLabel', dict.nameLabel);
    setPlaceholderIfExists('subscriberName', dict.namePlaceholder);
    setTextIfExists('emailLabel', dict.emailLabel);
    setPlaceholderIfExists('email', dict.emailPlaceholder);
    setTextIfExists('phoneLabel', dict.phoneLabel);
    setPlaceholderIfExists('phone', dict.phonePlaceholder);
    setTextIfExists('requestNumBtn', dict.requestNumBtn);
    setTextIfExists('cardLabel', dict.cardLabel);
    setPlaceholderIfExists('cardNumber', dict.cardPlaceholder);
    setTextIfExists('codeLabel', dict.codeLabel);
    setPlaceholderIfExists('code', dict.codePlaceholder);
    setTextIfExists('activateBtn', dict.activateBtn);
    setTextIfExists('statusPrefix', dict.statusPrefix);
    setTextIfExists('tabBtnMessages', dict.tabMessages);
    setTextIfExists('tabBtnRadio', dict.tabRadio);
    setTextIfExists('tabBtnMarket', dict.tabMarket);
    setTextIfExists('tabBtnBusiness', dict.tabBusiness);
    setTextIfExists('tabBtnAccount', dict.tabAccount);
    setTextIfExists('folderBtnInbox', dict.folderInbox);
    setTextIfExists('folderBtnAlerts', dict.folderAlerts);
    setTextIfExists('folderBtnSent', dict.folderSent);
    setTextIfExists('folderBtnStarred', dict.folderStarred);
    setTextIfExists('folderBtnArchive', dict.folderArchive);
    setTextIfExists('radioHeading', dict.radioHeading);
    setTextIfExists('weatherMarketHeading', dict.weatherMarketHeading);
    setTextIfExists('accountHeading', dict.accountHeading);
    setTextIfExists('accountNote', dict.accountNote);
    setTextIfExists('accCardLbl', dict.accCardLbl);
    setTextIfExists('accChannelLbl', dict.accChannelLbl);
    setTextIfExists('accTargetLbl', dict.accTargetLbl);
    setTextIfExists('messagesHeading', dict.messagesHeading);
    setPlaceholderIfExists('newMsgText', dict.newMsgPlaceholder);
    setTextIfExists('sendMsgBtn', dict.sendMsgBtn);

    const attachLabel = document.querySelector('label[for="voiceFileInput"]');
    if (attachLabel) attachLabel.textContent = dict.voiceAttachLabel;

    updateVoiceUI('', Boolean(mediaRecorder && mediaRecorder.state === 'recording'));

    const saved = getSavedSession();
    if (saved) {
      populateAccountIdentity(saved, lastOnlineSynced);
    } else {
      setConnectionState(isBrowserOnline());
    }
    if (lastWorkspaceData) {
      renderWorkspaceData(lastWorkspaceData);
    }
  }

  function enterWorkspaceUI(session, isOnlineSynced) {
    lastOnlineSynced = Boolean(isOnlineSynced);
    if (onboardingBox) onboardingBox.classList.add('hidden');
    if (workspaceBox) workspaceBox.classList.remove('hidden');
    if (switchAccountBtn) switchAccountBtn.classList.remove('hidden');

    populateAccountIdentity(session, lastOnlineSynced);
    setActiveTab(activeTab);
    setActiveFolder(activeFolder, false);
  }

  async function loadWorkspace(session) {
    enterWorkspaceUI(session, false);
    if (!isBrowserOnline()) return;
    try {
      const query = new URLSearchParams({
        token: session.token || '',
        cardNumber: toAsciiDigits(session.cardNumber || '').trim(),
        deviceId: getDeviceId(),
        folder: activeFolder
      });
      const res = await fetch(`/api/client/workspace?${query.toString()}`, {
        cache: 'no-store'
      });
      const data = await res.json();
      if (!res.ok || !data || !data.ok) return;
      lastWorkspaceData = data;
      const effectiveSession = { ...session, ...(data.session || {}) };
      saveSession(effectiveSession);
      enterWorkspaceUI(effectiveSession, true);
      renderWorkspaceData(data);
    } catch (_) {
      // الإبقاء على الجلسة المحلية الفعالة عند تعذر الاتصال المؤقت
    }
  }

  async function moveMessageToFolder(messageId, targetFolder) {
    const dict = t();
    const saved = getSavedSession();
    if (!hasValidSessionShape(saved) || !messageId) return false;

    try {
      const { res, data } = await postJson('/api/client/messages/folder', {
        token: saved.token || '',
        cardNumber: toAsciiDigits(saved.cardNumber || '').trim(),
        deviceId: getDeviceId(),
        messageId,
        folder: normalizeFolder(targetFolder)
      });
      if (!res.ok || !data || !data.ok) {
        showFeedback((data && data.message) || dict.errMoveMsg, 'err');
        return false;
      }
      await loadWorkspace(saved);
      return true;
    } catch (_) {
      showFeedback(dict.errNetwork, 'err');
      return false;
    }
  }

  async function bootSession() {
    applyLanguage(currentLang);
    setActiveTab(activeTab);
    setActiveFolder(activeFolder, false);

    const saved = getSavedSession();
    if (!hasValidSessionShape(saved)) {
      if (workspaceBox) workspaceBox.classList.add('hidden');
      if (switchAccountBtn) switchAccountBtn.classList.add('hidden');
      if (onboardingBox) onboardingBox.classList.remove('hidden');
      return;
    }

    await loadWorkspace(saved);

    if (!isBrowserOnline()) return;

    try {
      const query = new URLSearchParams({
        token: saved.token || '',
        cardNumber: toAsciiDigits(saved.cardNumber || '').trim(),
        deviceId: getDeviceId()
      });
      const res = await fetch(`/api/session/status?${query.toString()}`, {
        cache: 'no-store'
      });
      const data = await res.json();
      if (data && data.ok && data.activated) {
        const merged = { ...saved, ...(data.session || {}) };
        saveSession(merged);
        await loadWorkspace(merged);
      } else if (data && data.ok === false && data.revoked === true) {
        clearSession();
      }
    } catch (_) {
      // استمرار الجلسة الدائمة دون طرد المشترك بسبب انقطاع الشبكة العابر
    }
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  });

  document.querySelectorAll('.folder-btn,[data-folder]').forEach((btn) => {
    const f = btn.dataset ? btn.dataset.folder : '';
    if (!f) return;
    btn.addEventListener('click', () => setActiveFolder(f, true));
  });

  const langToggleBtn = document.getElementById('langToggleBtn');
  if (langToggleBtn) {
    langToggleBtn.addEventListener('click', () => {
      applyLanguage(currentLang === 'ar' ? 'en' : 'ar');
    });
  }

  if (switchAccountBtn) {
    switchAccountBtn.addEventListener('click', () => {
      clearSession();
    });
  }

  const voiceRecordBtn = document.getElementById('voiceRecordBtn');
  if (voiceRecordBtn) {
    voiceRecordBtn.addEventListener('click', async () => {
      const dict = t();
      if (mediaRecorder && mediaRecorder.state === 'recording') {
        try {
          mediaRecorder.stop();
        } catch (_) {
          stopActiveMicrophoneStream();
          mediaRecorder = null;
          updateVoiceUI('', false);
        }
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
        updateVoiceUI(dict.voiceUnavailable, false);
        return;
      }

      try {
        stopActiveMicrophoneStream();
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        activeStream = stream;
        audioChunks = [];
        recordStartTime = Date.now();
        mediaRecorder = new MediaRecorder(stream);

        mediaRecorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            audioChunks.push(ev.data);
          }
        };

        mediaRecorder.onstop = () => {
          stopActiveMicrophoneStream();
          const durationSec = Math.max(1, Math.round((Date.now() - recordStartTime) / 1000));
          const blob = new Blob(audioChunks, { type: (mediaRecorder && mediaRecorder.mimeType) || 'audio/webm' });
          audioChunks = [];
          mediaRecorder = null;

          if (blob.size > MAX_AUDIO_BYTES) {
            pendingAudio = null;
            updateVoiceUI(dict.voiceTooLarge, false);
            return;
          }

          const reader = new FileReader();
          reader.onload = () => {
            pendingAudio = {
              audioData: String(reader.result || ''),
              durationSec,
              mimeType: blob.type || 'audio/webm',
              isAttachment: false
            };
            updateVoiceUI(dict.voiceReady(durationSec), false);
          };
          reader.readAsDataURL(blob);
        };

        mediaRecorder.start();
        updateVoiceUI(dict.voiceRecording, true);
      } catch (_) {
        stopActiveMicrophoneStream();
        mediaRecorder = null;
        updateVoiceUI(dict.voiceUnavailable, false);
      }
    });
  }

  const voiceFileInput = document.getElementById('voiceFileInput');
  if (voiceFileInput) {
    voiceFileInput.addEventListener('change', () => {
      const dict = t();
      const file = voiceFileInput.files && voiceFileInput.files[0];
      if (!file) return;
      if (file.size > MAX_AUDIO_BYTES) {
        voiceFileInput.value = '';
        pendingAudio = null;
        updateVoiceUI(dict.voiceTooLarge, false);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        pendingAudio = {
          audioData: String(reader.result || ''),
          durationSec: 0,
          fileName: file.name,
          mimeType: file.type || 'audio/mpeg',
          isAttachment: false
        };
        updateVoiceUI(dict.voiceFileReady(file.name), false);
      };
      reader.readAsDataURL(file);
    });
  }

  const attachmentFileInput = document.getElementById('attachmentFileInput');
  if (attachmentFileInput) {
    attachmentFileInput.addEventListener('change', () => {
      const dict = t();
      const file = attachmentFileInput.files && attachmentFileInput.files[0];
      if (!file) return;
      if (file.size > MAX_ATTACHMENT_BYTES) {
        attachmentFileInput.value = '';
        pendingAudio = null;
        updateVoiceUI(dict.voiceTooLarge, false);
        return;
      }
      const isAudio = Boolean(file.type && file.type.startsWith('audio/'));
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        pendingAudio = {
          audioData: isAudio ? dataUrl : '',
          attachmentData: isAudio ? '' : dataUrl,
          durationSec: 0,
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          isAttachment: !isAudio
        };
        updateVoiceUI(dict.attachmentReady(file.name), false);
      };
      reader.readAsDataURL(file);
    });
  }

  const requestNumBtn = document.getElementById('requestNumBtn');
  if (requestNumBtn) {
    requestNumBtn.addEventListener('click', async () => {
      if (isBusyAction) return;
      isBusyAction = true;
      requestNumBtn.disabled = true;
      const dict = t();
      const tierEl = document.getElementById('tier');
      const nameEl = document.getElementById('subscriberName');
      const emailEl = document.getElementById('email');
      const phoneEl = document.getElementById('phone');

      const payload = {
        tier: tierEl ? tierEl.value : 'ESS',
        subscriberName: nameEl ? nameEl.value.trim() : '',
        email: emailEl ? emailEl.value.trim() : '',
        phone: phoneEl ? toAsciiDigits(phoneEl.value).trim() : '',
        deviceId: getDeviceId()
      };

      try {
        const { res, data } = await postJson('/api/client/request-number', payload);

        if (res.status === 402 || (data && data.requiresPayment)) {
          showFeedback((data && data.message) || dict.errPayment, 'warn');
          return;
        }
        if (!res.ok || !data || !data.ok || !data.card) {
          showFeedback((data && data.message) || dict.errRequestNum, 'err');
          return;
        }

        const cardInput = document.getElementById('cardNumber');
        const codeInput = document.getElementById('code');
        if (cardInput) cardInput.value = toAsciiDigits(data.card.cardNumber || '');
        if (codeInput) codeInput.value = toAsciiDigits(data.card.code || '');

        showFeedback(
          dict.issuedLine(data.message || '', data.card.cardNumber, data.card.code),
          'ok'
        );
      } catch (_) {
        showFeedback(dict.errNetwork, 'err');
      } finally {
        isBusyAction = false;
        requestNumBtn.disabled = false;
      }
    });
  }

  const activateBtn = document.getElementById('activateBtn');
  if (activateBtn) {
    activateBtn.addEventListener('click', async () => {
      if (isBusyAction) return;
      isBusyAction = true;
      activateBtn.disabled = true;
      const dict = t();
      const tierEl = document.getElementById('tier');
      const cardEl = document.getElementById('cardNumber');
      const codeEl = document.getElementById('code');
      const nameEl = document.getElementById('subscriberName');
      const emailEl = document.getElementById('email');
      const phoneEl = document.getElementById('phone');

      const payload = {
        tier: tierEl ? tierEl.value : 'ESS',
        cardNumber: cardEl ? toAsciiDigits(cardEl.value).trim() : '',
        code: codeEl ? toAsciiDigits(codeEl.value).trim() : '',
        subscriberName: nameEl ? nameEl.value.trim() : '',
        email: emailEl ? emailEl.value.trim() : '',
        phone: phoneEl ? toAsciiDigits(phoneEl.value).trim() : '',
        deviceId: getDeviceId()
      };

      try {
        let { res, data } = await postJson('/api/session/activate', payload);
        if (res.status === 404 || (!data || !data.ok)) {
          const fallback = await postJson('/api/client/activate', payload);
          if (fallback.res.ok && fallback.data && fallback.data.ok) {
            res = fallback.res;
            data = fallback.data.session
              ? fallback.data
              : {
                  ok: true,
                  message: fallback.data.message || dict.statusValue,
                  session: {
                    token: fallback.data.sessionToken || `tok_${Date.now()}`,
                    cardNumber: payload.cardNumber,
                    code: payload.code,
                    tier: payload.tier,
                    primaryChannel: payload.email ? 'email' : 'phone',
                    targetAddress: payload.email || payload.phone || 'جلسة دائمة',
                    deviceId: payload.deviceId
                  }
                };
          }
        }

        if (!res.ok || !data || !data.ok || !data.session) {
          showFeedback((data && data.message) || dict.errActivate, 'err');
          return;
        }
        saveSession({
          ...data.session,
          subscriberName: data.session.subscriberName || payload.subscriberName || '',
          code: data.session.code || payload.code
        });
        showFeedback(data.message || dict.statusValue, 'ok');
        await loadWorkspace(data.session);
      } catch (_) {
        showFeedback(dict.errNetwork, 'err');
      } finally {
        isBusyAction = false;
        activateBtn.disabled = false;
      }
    });
  }

  async function submitMessageNow() {
    if (isBusyAction) return;
    const dict = t();
    const saved = getSavedSession();
    if (!hasValidSessionShape(saved) || !isBrowserOnline() || !saved.token) return;

    const inputEl = document.getElementById('newMsgText');
    const rawText = inputEl ? inputEl.value.trim() : '';
    const externalAttach =
      !pendingAudio && typeof window !== 'undefined' && window.__sanadPendingAttachment
        ? window.__sanadPendingAttachment
        : null;

    const mediaSource = pendingAudio || externalAttach;
    const fileLabel = mediaSource
      ? (Array.isArray(mediaSource.fileNames) && mediaSource.fileNames.length
          ? mediaSource.fileNames.join('، ')
          : mediaSource.fileName || '')
      : '';
    const hasMedia = Boolean(
      mediaSource && (mediaSource.audioData || mediaSource.attachmentData || fileLabel)
    );
    const text = rawText || (fileLabel ? `📎 ${fileLabel}` : '');
    if (!text && !hasMedia) return;

    isBusyAction = true;
    const sendMsgBtn = document.getElementById('sendMsgBtn');
    if (sendMsgBtn) sendMsgBtn.disabled = true;

    try {
      const payload = {
        token: saved.token,
        cardNumber: toAsciiDigits(saved.cardNumber || '').trim(),
        deviceId: getDeviceId(),
        text,
        folder: activeFolder,
        type: mediaSource && mediaSource.audioData ? 'voice' : (hasMedia ? 'file' : 'text')
      };

      if (mediaSource && mediaSource.audioData) {
        payload.audioData = mediaSource.audioData;
        payload.durationSec = mediaSource.durationSec || 0;
      }
      if (mediaSource && mediaSource.attachmentData) {
        payload.attachmentData = mediaSource.attachmentData;
      }
      if (fileLabel) {
        payload.fileName = fileLabel;
        payload.mimeType = mediaSource.mimeType || '';
      }

      const { res, data } = await postJson('/api/client/messages', payload);
      if (!res.ok || !data || !data.ok) {
        showFeedback((data && data.message) || dict.errSendMsg, 'err');
        return;
      }
      if (inputEl) inputEl.value = '';
      clearPendingAudio();
      await loadWorkspace(saved);
    } catch (_) {
      showFeedback(dict.errNetwork, 'err');
    } finally {
      isBusyAction = false;
      if (sendMsgBtn) sendMsgBtn.disabled = false;
    }
  }

  const sendMsgBtn = document.getElementById('sendMsgBtn');
  if (sendMsgBtn) {
    sendMsgBtn.addEventListener('click', submitMessageNow);
  }

  const newMsgInput = document.getElementById('newMsgText');
  if (newMsgInput) {
    newMsgInput.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' && !ev.shiftKey) {
        ev.preventDefault();
        submitMessageNow();
      }
    });
  }

  window.addEventListener('online', () => {
    const saved = getSavedSession();
    if (hasValidSessionShape(saved)) {
      loadWorkspace(saved);
    } else {
      setConnectionState(true);
    }
  });

  window.addEventListener('offline', () => {
    setConnectionState(false);
    const saved = getSavedSession();
    if (hasValidSessionShape(saved)) {
      populateAccountIdentity(saved, false);
    }
  });

  window.SanadTabsProtocol = {
    boot: bootSession,
    setActiveTab,
    setActiveFolder,
    moveMessageToFolder,
    applyLanguage,
    getSavedSession,
    saveSession,
    clearSession
  };

  bootSession();
})();