<!doctype html>
<html lang="ar" dir="rtl" id="htmlRoot">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover" />
  <meta name="theme-color" content="#0f141a" />
  <link rel="manifest" href="/manifest.json" />
  <link rel="icon" type="image/svg+xml" href="/icon.svg" />
  <link rel="apple-touch-icon" href="/icons/icon-192.png" />
  <title>SANAD — الاشتراك وإصدار البطاقة الرقمية</title>
  <style>
    :root {
      --bg: #0f141a;
      --panel: #161d26;
      --card: #1d2632;
      --border: rgba(214, 174, 122, 0.24);
      --accent: #d6ae7a;
      --accent-soft: rgba(214, 174, 122, 0.14);
      --ok: #3fb984;
      --text: #ece7df;
      --muted: #9aa5b1;
      --sanad-app-height: 100dvh;
      --font: "Cairo", "IBM Plex Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif;
    }

    *, *::before, *::after { box-sizing: border-box; min-width: 0; }

    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      max-width: 100vw;
      min-height: var(--sanad-app-height, 100dvh);
      background: radial-gradient(circle at top center, #182230 0%, var(--bg) 65%);
      color: var(--text);
      font-family: var(--font);
      overflow-x: hidden;
      -webkit-text-size-adjust: 100%;
    }

    .hidden { display: none !important; }
    .ltr { direction: ltr; unicode-bidi: isolate; display: inline-block; max-width: 100%; overflow-wrap: anywhere; }

    .topbar {
      position: sticky;
      top: 0;
      z-index: 30;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 8px;
      width: 100%;
      padding: 10px 14px;
      background: rgba(15, 20, 26, 0.94);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--border);
    }

    .brand-wrap { display: flex; align-items: center; gap: 10px; }
    .brand-logo {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background: linear-gradient(145deg, #e5c69b, #9b6c38);
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 900;
      font-size: 18px;
      color: #16130e;
      border: 1px solid rgba(214, 174, 122, 0.55);
      overflow: hidden;
      flex-shrink: 0;
    }
    .brand-logo img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .brand-name { margin: 0; font-size: 15.5px; font-weight: 800; line-height: 1.35; color: var(--accent); }
    .brand-sub { font-size: 11.5px; color: var(--muted); margin-top: 2px; line-height: 1.4; }

    .top-controls { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .top-link {
      padding: 6px 10px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 700;
      text-decoration: none;
      color: var(--text);
      background: var(--card);
      border: 1px solid var(--border);
      cursor: pointer;
    }
    .top-link.vip-pill-btn {
      background: linear-gradient(145deg, #e5c69b, #b68349);
      border-color: rgba(229, 198, 155, 0.7);
      color: #16130e;
      font-weight: 800;
    }
    .lang-sel {
      padding: 6px 10px;
      font-size: 12px;
      border-radius: 8px;
      background: var(--card);
      border: 1px solid var(--border);
      color: var(--text);
    }
    .pill {
      padding: 5px 11px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 700;
      background: var(--accent-soft);
      border: 1px solid var(--border);
      color: var(--accent);
    }

    .wrap {
      width: 100%;
      max-width: 1020px;
      margin: 0 auto;
      padding: 14px 12px calc(104px + env(safe-area-inset-bottom, 16px));
      overflow-x: hidden;
    }

    .hero-card {
      background: linear-gradient(135deg, rgba(214, 174, 122, 0.14), rgba(22, 29, 38, 0.96) 60%);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 18px 16px;
      margin-bottom: 14px;
    }
    .hero-card.vip-hero {
      border-color: rgba(229, 198, 155, 0.65);
      box-shadow: 0 8px 24px rgba(214, 174, 122, 0.12);
    }
    .hero-title { margin: 0 0 8px; font-size: 19px; font-weight: 900; line-height: 1.4; color: var(--accent); }
    .hero-desc { margin: 0; font-size: 13.5px; color: #cbd5e1; line-height: 1.75; }
    .support-note { margin-top: 10px; font-size: 12px; color: var(--muted); }

    .diag-bar {
      margin-top: 10px;
      padding: 9px 12px;
      border-radius: 10px;
      background: rgba(15, 20, 26, 0.72);
      border: 1px solid var(--border);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      color: #cbd5e1;
    }

    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 15px;
      margin-bottom: 14px;
    }
    .sec-title { margin: 0 0 8px; font-size: 15.5px; font-weight: 800; color: var(--accent); }
    .sec-sub { margin: 0 0 12px; font-size: 12px; color: var(--muted); }

    .tiers-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 12px;
      margin-bottom: 14px;
    }

    @keyframes sanadPulseBeacon {
      0% { box-shadow: 0 0 0 0 rgba(214, 174, 122, 0.55), 0 0 20px rgba(214, 174, 122, 0.25); }
      70% { box-shadow: 0 0 0 10px rgba(214, 174, 122, 0), 0 0 14px rgba(214, 174, 122, 0.15); }
      100% { box-shadow: 0 0 0 0 rgba(214, 174, 122, 0), 0 0 10px rgba(214, 174, 122, 0.12); }
    }

    .tier-card {
      position: relative;
      background: linear-gradient(155deg, #1d2632 0%, #10161d 100%);
      border: 1px solid var(--border);
      border-radius: 15px;
      padding: 14px;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 8px;
      transition: transform 0.16s ease, border-color 0.16s ease, box-shadow 0.16s ease;
    }
    .tier-card:hover { transform: translateY(-2px); border-color: rgba(214, 174, 122, 0.65); }
    .tier-card.selected {
      border-color: var(--accent);
      background: linear-gradient(155deg, rgba(214, 174, 122, 0.18), #121a24);
      animation: sanadPulseBeacon 1.5s ease-out 1;
      box-shadow: 0 0 0 1px rgba(214, 174, 122, 0.5), 0 10px 24px rgba(0, 0, 0, 0.28);
    }
    .tier-card.selected::after {
      content: "● مفعّل";
      position: absolute;
      top: 10px;
      inset-inline-end: 10px;
      font-size: 10px;
      font-weight: 800;
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      border: 1px solid var(--border);
    }

    .tier-name { font-weight: 800; font-size: 14px; padding-inline-end: 64px; }
    .tier-price { font-weight: 900; font-size: 15px; color: var(--accent); }
    .tier-specs { font-size: 11.5px; color: #cbd5e1; line-height: 1.55; }

    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; }
    label { font-size: 12.5px; font-weight: 700; color: #e2e8f0; display: block; }
    input, select {
      width: 100%;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--text);
      font-family: inherit;
      font-size: 14px;
      margin-top: 6px;
    }
    input:focus, select:focus { outline: 2px solid rgba(214, 174, 122, 0.45); border-color: var(--accent); }

    .summary-bar {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 11px 13px;
      margin-top: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
      font-size: 13px;
    }

    .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; align-items: center; }
    button {
      padding: 10px 16px;
      border-radius: 10px;
      border: 0;
      font-family: inherit;
      font-size: 13px;
      font-weight: 800;
      cursor: pointer;
      color: #16130e;
      background: linear-gradient(145deg, #e5c69b, #b68349);
    }
    button:disabled { opacity: 0.6; cursor: not-allowed; }
    button.sec { background: var(--card); border: 1px solid var(--border); color: var(--accent); }

    .verify-panel {
      margin-top: 12px;
      padding: 14px;
      border-radius: 14px;
      background: var(--accent-soft);
      border: 1px solid var(--border);
    }
    .otp-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 8px; }
    .otp-input {
      width: 185px !important;
      margin-top: 0 !important;
      text-align: center;
      letter-spacing: 6px;
      font-weight: 900;
      font-size: 17px !important;
    }

    .voucher-card {
      margin-top: 12px;
      padding: 12px 14px;
      border-radius: 12px;
      border: 1px dashed var(--accent);
      background: var(--bg);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .status-box {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--bg);
      border: 1px solid var(--border);
      font-size: 12.5px;
      color: var(--accent);
      line-height: 1.65;
      white-space: pre-line;
    }
    .status-box.err {
      color: #fecaca;
      border-color: rgba(248, 113, 113, 0.45);
      background: rgba(127, 29, 29, 0.18);
    }
    .status-box.warn {
      color: #fde68a;
      border-color: rgba(245, 158, 11, 0.5);
      background: rgba(120, 53, 15, 0.22);
    }

    @media (max-width: 640px) {
      .tiers-grid, .grid-2 { grid-template-columns: 1fr !important; }
      .otp-input { width: 100% !important; }
    }
  </style>
</head>
<body>
  <header class="topbar">
    <div class="brand-wrap">
      <div class="brand-logo">
        <img src="/icon.svg" alt="سند" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" />
        <span style="display:none;width:100%;height:100%;align-items:center;justify-content:center;">S</span>
      </div>
      <div>
        <h1 class="brand-name" id="brandNameEl">سند — بوابة الاشتراك والبطاقة الرقمية</h1>
        <div class="brand-sub" id="brandSubEl">اختيار الفئة ← إرسال رمز التحقق ← تأكيد الرمز وإصدار البطاقة</div>
      </div>
    </div>
    <div class="top-controls">
      <a class="top-link" href="/" id="homeLinkEl" data-nav="back">الرئيسية</a>
      <a class="top-link" href="/client.html" id="clientLinkEl" data-nav="enter">بوابة العملاء</a>
      <a class="top-link" href="/client.html?support=88888888" id="supportLinkEl" data-nav="enter">الدعم <span class="ltr">88888888</span></a>
      <button type="button" class="top-link vip-pill-btn" id="quickVipBtn">VIP ($10)</button>
      <select id="langSel" class="lang-sel" aria-label="Language">
        <option value="ar">العربية (AR)</option>
        <option value="en">English (EN)</option>
      </select>
      <span class="pill" id="liveStatusPill">جاهز للتفعيل</span>
    </div>
  </header>

  <main class="wrap">
    <section class="hero-card" id="heroCard">
      <h2 class="hero-title" id="heroTitleEl">بروتوكول اختيار الفئة وتفعيل البطاقة الرقمية</h2>
      <p class="hero-desc" id="heroDescEl">
        1) اختر الفئة المناسبة من القائمة أدناه. 2) أدخل بريدك أو رقم جوالك وحدد قناة الرمز (OTP). 3) أكّد الرمز لإصدار بطاقة سند الرقمية (88...) وحفظها في حسابك الموحّد.
      </p>
      <div class="support-note" id="supportNoteEl">
        خط الدعم المباشر المعتمد في منظومة سند: <strong class="ltr">88888888</strong>
      </div>
      <div class="diag-bar" id="diagBar">
        <span id="diagTextEl">فحص الخادم والوسائط: جاري التحقق...</span>
        <button type="button" class="sec" id="checkRelayBtn" style="padding:5px 10px;font-size:11.5px;">فحص الاتصال والـ TURN</button>
      </div>
    </section>

    <section class="card">
      <h2 class="sec-title" id="sec1TitleEl">1. اختر فئة الاشتراك</h2>
      <p class="sec-sub" id="sec1SubEl">اضغط على أي فئة لتحديدها ثم أكمل البيانات لإرسال رمز التحقق.</p>
      <div class="tiers-grid" id="tiersGrid"></div>

      <h2 class="sec-title" id="sec2TitleEl" style="margin-top:14px;">2. بيانات المشترك وقناة التحقق</h2>
      <div class="grid-2">
        <div>
          <label for="subFullNameInp" id="nameLblEl">الاسم الكامل</label>
          <input id="subFullNameInp" type="text" autocomplete="name" placeholder="الاسم الكامل" />
        </div>
        <div>
          <label for="subCountrySel" id="countryLblEl">الدولة</label>
          <select id="subCountrySel">
            <option value="YE">اليمن (YE +967)</option>
            <option value="SA">السعودية (SA +966)</option>
            <option value="AE">الإمارات (AE +971)</option>
            <option value="EG">مصر (EG +20)</option>
            <option value="INTL">دولي / أخرى</option>
          </select>
        </div>
        <div>
          <label for="subEmailInp" id="emailLblEl">البريد الإلكتروني</label>
          <input id="subEmailInp" class="ltr" type="email" autocomplete="email" placeholder="name@example.com" />
        </div>
        <div>
          <label for="subPhoneInp" id="phoneLblEl">رقم الجوال</label>
          <input id="subPhoneInp" class="ltr" type="tel" autocomplete="tel" placeholder="+9677xxxxxxxx" />
        </div>
        <div>
          <label for="channelSel" id="channelLblEl">قناة إرسال الرمز</label>
          <select id="channelSel">
            <option value="email">OTP • Email</option>
            <option value="sms">OTP • SMS</option>
            <option value="voice">OTP • Voice</option>
            <option value="whatsapp">OTP • WhatsApp</option>
          </select>
        </div>
      </div>

      <div class="summary-bar">
        <div><span id="summaryTierPrefixEl">الفئة المختارة:</span> <strong id="selectedTierLabel">VIP Sovereign</strong> • <span class="ltr" id="previewPrefixBadge">8888</span></div>
        <div><span id="summaryFeePrefixEl">الرسوم:</span> <strong class="ltr" id="computedPriceLabel" style="color:var(--accent);">$10</strong></div>
      </div>

      <div class="row">
        <button type="button" id="activateSubBtn">طلب رمز التحقق (OTP)</button>
      </div>

      <div id="verifyPanel" class="verify-panel hidden">
        <div id="verifyMetaText" style="font-size:12.5px;margin-bottom:8px;"></div>
        <label for="otpCodeInp" id="otpLblEl">أدخل رمز التحقق (4 إلى 6 أرقام):</label>
        <div class="otp-row">
          <input id="otpCodeInp" class="ltr otp-input" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" />
          <button type="button" id="confirmOtpBtn">✓ تأكيد وإصدار البطاقة</button>
          <button type="button" class="sec" id="resendOtpBtn">إعادة إرسال الرمز</button>
        </div>
      </div>

      <div id="voucherBox" class="voucher-card hidden">
        <div>
          <div style="font-size:12px;color:var(--muted);">قسيمة التفعيل الصادرة</div>
          <strong class="ltr" id="voucherCodeText" style="font-size:16px;color:var(--accent);"></strong>
        </div>
        <div class="row" style="margin-top:0;">
          <button type="button" class="sec" id="copyVoucherBtn">نسخ الكود</button>
          <button type="button" id="openAppBtn" data-nav="enter">دخول التطبيق</button>
        </div>
      </div>

      <div id="activationBox" class="status-box" aria-live="polite">اختر الفئة ثم أدخل البريد أو الجوال واضغط "طلب رمز التحقق (OTP)".</div>
    </section>
  </main>

  <script src="/sanad-sync-api.js"></script>
  <script src="/sanad-server-bridge.js"></script>
  <script>
    (() => {
      'use strict';

      const OTP_REGEX = /^\d{4,6}$/;
      const SUPPORT_LINE = '88888888';
      const SUPPORT_CONTACT = {
        sanadCode: SUPPORT_LINE,
        cardNumber: SUPPORT_LINE,
        name: 'الدعم والسنترال SANAD',
        country: 'YE',
        tier: 'VIP',
        source: 'system_support',
        pinned: true
      };
      const API_BASES = ['', 'https://my-server-t0s5.onrender.com'];
      const UNIFIED_KEY = 'sanad_global_unified_v87';
      const LEGACY_UNIFIED_KEY = 'sanad_global_unified_v76';
      const CLIENT_KEY = 'sanad_clean_v2';
      const FETCH_TIMEOUT_MS = 9000;

      const TIERS = [
        { key: 'vip10', planId: 'vip10', nameAr: 'VIP Sovereign — باقة 10$', nameEn: 'VIP Sovereign ($10)', price: '$10', prefix: '8888', specsAr: 'أسهل الأرقام المتناظرة/المتكررة (8888...) + أولوية ومسارات مشفرة.', specsEn: 'Signature easy VIP numbers (8888...) + priority & encrypted routes.' },
        { key: 'pro5',  planId: 'pro5',  nameAr: 'Business Pro — باقة 5$',  nameEn: 'Business Pro ($5)',  price: '$5',  prefix: '8850', specsAr: 'أرقام ثنائية مرتبة (8850...) + غرف أعمال وتحكم متعدد.', specsEn: 'Ordered dual prefixes (8850...) + business rooms & controls.' },
        { key: 'plus3', planId: 'plus3', nameAr: 'Verified Plus — باقة 3$', nameEn: 'Verified Plus ($3)', price: '$3',  prefix: '8830', specsAr: 'أرقام متناسقة (8830...) + سجل موسّع وملفات أكبر.', specsEn: 'Balanced prefixes (8830...) + extended history & uploads.' },
        { key: 'lite2', planId: 'lite2', nameAr: 'Smart Line — باقة 2$',    nameEn: 'Smart Line ($2)',    price: '$2',  prefix: '8820', specsAr: 'أرقام متوازنة (8820...) + مراسلة مستقرة وصوت واضح.', specsEn: 'Balanced line (8820...) + stable messaging & clear voice.' },
        { key: 'base1', planId: 'base1', nameAr: 'Starter Line — باقة 1$',  nameEn: 'Starter Line ($1)',  price: '$1',  prefix: '8810', specsAr: 'رقم تأسيسي (8810...) + تفعيل أساسي لسند.', specsEn: 'Starter line (8810...) + core Sanad activation.' }
      ];

      const UI_TEXT = {
        ar: {
          brandName: 'سند — بوابة الاشتراك والبطاقة الرقمية',
          brandSub: 'اختيار الفئة ← إرسال رمز التحقق ← تأكيد الرمز وإصدار البطاقة',
          homeLink: 'الرئيسية', clientLink: 'بوابة العملاء', supportLink: 'الدعم 88888888', readyPill: 'جاهز للتفعيل',
          heroTitle: 'بروتوكول اختيار الفئة وتفعيل البطاقة الرقمية',
          heroDesc: '1) اختر الفئة المناسبة. 2) أدخل بريدك أو رقم جوالك وحدد قناة الرمز (OTP). 3) أكّد الرمز لإصدار بطاقة سند الرقمية (88...) وحفظها في حسابك الموحّد.',
          supportNote: 'خط الدعم المباشر المعتمد في منظومة سند: 88888888',
          sec1Title: '1. اختر فئة الاشتراك', sec1Sub: 'اضغط على أي فئة لتحديدها ثم أكمل البيانات لإرسال رمز التحقق.',
          sec2Title: '2. بيانات المشترك وقناة التحقق', nameLbl: 'الاسم الكامل', namePh: 'الاسم الكامل',
          countryLbl: 'الدولة', emailLbl: 'البريد الإلكتروني', phoneLbl: 'رقم الجوال', channelLbl: 'قناة إرسال الرمز',
          summaryTierPrefix: 'الفئة المختارة:', summaryFeePrefix: 'الرسوم:', activateBtn: 'طلب رمز التحقق (OTP)',
          otpLbl: 'أدخل رمز التحقق (4 إلى 6 أرقام):', confirmOtpBtn: '✓ تأكيد وإصدار البطاقة', resendOtpBtn: 'إعادة إرسال الرمز',
          initialStatus: 'اختر الفئة ثم أدخل البريد أو الجوال واضغط "طلب رمز التحقق (OTP)".',
          missingContactErr: 'أدخل البريد الإلكتروني أو رقم الجوال أولاً.', invalidEmailErr: 'صيغة البريد الإلكتروني غير صحيحة.',
          sendingOtpPill: 'جاري إرسال الرمز...', waitingOtpPill: 'بانتظار رمز التحقق',
          otpGatewayWarn: 'تم إنشاء طلب التحقق؛ تم تعبئة رمز المعاينة إن وُجد.',
          otpSentErr: 'تعذر إرسال رمز التحقق.', networkErr: 'تعذر الاتصال بالخادم.',
          invalidOtpFormatErr: 'أدخل رمز التحقق المكوّن من 4 إلى 6 أرقام.', verifyFailedErr: 'رمز التحقق غير صحيح.',
          issuedOkPrefix: '✓ تم إصدار وتفعيل بطاقة سند بنجاح:'
        },
        en: {
          brandName: 'SANAD — Subscription & Digital Card Portal',
          brandSub: 'Select Tier ← Send OTP ← Verify Code & Issue Card',
          homeLink: 'Home', clientLink: 'Client Portal', supportLink: 'Support 88888888', readyPill: 'Ready to Activate',
          heroTitle: 'Tier Selection & Digital Card Activation Protocol',
          heroDesc: '1) Pick a tier. 2) Enter your email or phone and choose an OTP channel. 3) Verify to issue your SANAD card (88...) and sync your session.',
          supportNote: 'Verified SANAD Direct Support Line: 88888888',
          sec1Title: '1. Select Subscription Tier', sec1Sub: 'Tap any tier to select it, then complete your details to request an OTP.',
          sec2Title: '2. Subscriber Details & Verification Channel', nameLbl: 'Full Name', namePh: 'Full Name',
          countryLbl: 'Country', emailLbl: 'Email Address', phoneLbl: 'Mobile Number', channelLbl: 'OTP Delivery Channel',
          summaryTierPrefix: 'Selected Tier:', summaryFeePrefix: 'Fee:', activateBtn: 'Request OTP Code',
          otpLbl: 'Enter Verification Code (4 to 6 digits):', confirmOtpBtn: '✓ Verify & Issue Card', resendOtpBtn: 'Resend Code',
          initialStatus: 'Select a tier, enter your email or phone, and click "Request OTP Code".',
          missingContactErr: 'Please enter an email address or mobile number first.', invalidEmailErr: 'Please enter a valid email address.',
          sendingOtpPill: 'Sending OTP...', waitingOtpPill: 'Awaiting OTP Code',
          otpGatewayWarn: 'OTP requested; preview code auto-filled when available.',
          otpSentErr: 'Failed to send verification code.', networkErr: 'Unable to reach the server.',
          invalidOtpFormatErr: 'Please enter a valid 4 to 6-digit verification code.', verifyFailedErr: 'Invalid verification code.',
          issuedOkPrefix: '✓ SANAD card issued and activated:'
        }
      };

      let currentLang = 'ar';
      let selectedKey = 'vip10';
      let pendingData = null;
      let lastVoucherCode = '';
      let isConfirming = false;
      let isRequestingOtp = false;

      const t = () => UI_TEXT[currentLang] || UI_TEXT.ar;
      const normalizeDigits = (val) => {
        const s = String(val || '')
          .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1632))
          .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1776))
          .trim();
        if (window.SanadHotfix && typeof window.SanadHotfix.normalizePeer === 'function' && /^\d+$/.test(s)) {
          return window.SanadHotfix.normalizePeer(s);
        }
        return s;
      };

      function ensureSupportContactInList(list) {
        const arr = Array.isArray(list) ? list.slice() : [];
        const hasSupport = arr.some((c) => normalizeDigits(c?.sanadCode || c?.cardNumber || c?.code || '') === SUPPORT_LINE);
        if (!hasSupport) {
          arr.unshift({ ...SUPPORT_CONTACT, updatedAt: new Date().toISOString() });
        }
        return arr;
      }

      function seedSupportIntoClientStorage() {
        try {
          localStorage.setItem('sanad_support_number', SUPPORT_LINE);
          const clientRaw = localStorage.getItem(CLIENT_KEY);
          const clientSnap = clientRaw ? JSON.parse(clientRaw) : {};
          clientSnap.supportNumber = SUPPORT_LINE;
          clientSnap.contacts = ensureSupportContactInList(clientSnap.contacts);
          localStorage.setItem(CLIENT_KEY, JSON.stringify(clientSnap));

          const raw = localStorage.getItem(UNIFIED_KEY) || localStorage.getItem(LEGACY_UNIFIED_KEY);
          const unified = raw ? JSON.parse(raw) : {};
          unified.supportNumber = SUPPORT_LINE;
          unified.contacts = ensureSupportContactInList(unified.contacts);
          saveVaultSnapshot(unified);
          window.dispatchEvent(new CustomEvent('sanad:support-ready', { detail: SUPPORT_CONTACT }));
        } catch (_) {}
      }

      function fetchWithTimeout(url, init = {}) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = controller ? setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS) : null;
        return fetch(url, { ...init, signal: init.signal || (controller ? controller.signal : undefined) })
          .finally(() => { if (timer) clearTimeout(timer); });
      }

      function syncDirectionWithSw(dir, lang) {
        if (window.SanadHotfix && typeof window.SanadHotfix.setDirection === 'function') {
          window.SanadHotfix.setDirection(dir, lang);
        } else {
          document.documentElement.dir = dir;
          document.documentElement.lang = lang;
        }
        try {
          const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
          if (sw && typeof sw.postMessage === 'function') {
            sw.postMessage({ type: 'SET_DIR', dir, lang });
          }
        } catch (_) {}
      }

      function getStoredToken() {
        try {
          return localStorage.getItem('sanad_session_token') || localStorage.getItem('sanadToken') || '';
        } catch (_) {
          return '';
        }
      }

      function getStoredSanadId() {
        try {
          return normalizeDigits(
            localStorage.getItem('sanad_active_code') ||
            localStorage.getItem('sanadCode') ||
            localStorage.getItem('sanadId') ||
            ''
          );
        } catch (_) {
          return '';
        }
      }

      async function getJsonWithFallback(paths) {
        for (const base of API_BASES) {
          const cleanBase = base.replace(/\/+$/, '');
          for (const p of paths) {
            try {
              const res = await fetchWithTimeout(`${cleanBase}${p}`, { cache: 'no-store' });
              if (res.ok) {
                const data = await res.json().catch(() => ({}));
                return { ok: true, base: cleanBase || location.origin, data };
              }
            } catch (_) {}
          }
        }
        return { ok: false, base: '', data: null };
      }

      async function runRelayDiagnostics() {
        const diagEl = document.getElementById('diagTextEl');
        const btn = document.getElementById('checkRelayBtn');
        if (!diagEl) return;
        if (btn) btn.disabled = true;
        diagEl.textContent = 'فحص الخادم والـ TURN: جاري الفحص...';
        try {
          const health = await getJsonWithFallback(['/api/health', '/health', '/api/system/status']);
          const rtcCfg = await getJsonWithFallback(['/api/rtc/config', '/api/webrtc/config']);
          const iceServers = Array.isArray(rtcCfg?.data?.iceServers) ? rtcCfg.data.iceServers : [];
          const hasTurn = Boolean(rtcCfg?.data?.turnConfigured) || iceServers.some((s) => {
            const urls = Array.isArray(s.urls) ? s.urls : [s.urls];
            return urls.some((u) => /^turns?:/i.test(String(u || '')));
          });
          const apiState = health.ok ? 'متصل' : 'يحتاج إيقاظ/تحقق';
          const turnState = hasTurn ? 'مفعّل (TURN)' : 'غير مضبوط (قد تفشل المكالمات خلف الجوال)';
          diagEl.textContent = `الخادم: ${apiState} • المكالمات: ${turnState} • الدعم: ${SUPPORT_LINE} • ملاحظة: نافذة الميكروفون قفل أمني من المتصفح وليست اختراقاً.`;
        } finally {
          if (btn) btn.disabled = false;
        }
      }

      async function postJsonWithFallback(paths, payload, extraHeaders = {}) {
        let lastErr = null;
        const token = extraHeaders.Authorization ? '' : getStoredToken();
        const sanadId = extraHeaders['x-sanad-id'] || getStoredSanadId();

        for (const base of API_BASES) {
          const cleanBase = base.replace(/\/+$/, '');
          const isSameOrigin = cleanBase === '' || cleanBase === location.origin;
          const headers = {
            'Content-Type': 'application/json',
            ...(isSameOrigin && token ? { Authorization: `Bearer ${token}` } : {}),
            ...(sanadId ? { 'x-sanad-id': sanadId } : {}),
            ...extraHeaders
          };

          for (const p of paths) {
            try {
              const res = await fetchWithTimeout(`${cleanBase}${p}`, {
                method: 'POST',
                headers,
                body: JSON.stringify(payload)
              });
              let data = null;
              try { data = await res.json(); } catch (_) {}
              if (res.ok && data && data.ok !== false) return { res, data };
              if (res.status !== 404) return { res, data };
              lastErr = { res, data };
            } catch (err) {
              lastErr = { error: err };
            }
          }
        }
        return lastErr || { error: new Error('NETWORK_ERROR') };
      }

      function setStatus(msg, mode = 'ok') {
        const box = document.getElementById('activationBox');
        if (!box) return;
        box.textContent = msg;
        box.classList.remove('err', 'warn');
        if (mode === 'err') box.classList.add('err');
        else if (mode === 'warn') box.classList.add('warn');
      }

      function saveVaultSnapshot(snap) {
        try {
          localStorage.setItem(UNIFIED_KEY, JSON.stringify(snap));
          localStorage.setItem(LEGACY_UNIFIED_KEY, JSON.stringify(snap));
        } catch (_) {}
        if ('indexedDB' in window) {
          try {
            const req = indexedDB.open('sanad_vault_db', 1);
            req.onupgradeneeded = () => {
              if (!req.result.objectStoreNames.contains('state')) {
                req.result.createObjectStore('state');
              }
            };
            req.onsuccess = () => {
              try {
                const tx = req.result.transaction('state', 'readwrite');
                tx.objectStore('state').put(snap, 'snapshot');
              } catch (_) {}
            };
          } catch (_) {}
        }
      }

      function persistUnifiedSession(payload) {
        try {
          const card88 = normalizeDigits(payload.cardNumber || payload.sanadCode || '');
          const sessionObj = {
            ...payload,
            cardNumber: card88,
            sanadCode: card88,
            supportNumber: SUPPORT_LINE,
            savedAt: new Date().toISOString()
          };
          localStorage.setItem('sanad_active_session', JSON.stringify(sessionObj));
          localStorage.setItem('sanad_support_number', SUPPORT_LINE);
          if (card88) {
            localStorage.setItem('sanad_active_code', card88);
            localStorage.setItem('sanadCode', card88);
            localStorage.setItem('sanadId', card88);
          }
          if (payload.sessionToken) {
            localStorage.setItem('sanad_session_token', payload.sessionToken);
            localStorage.setItem('sanadToken', payload.sessionToken);
          }

          if (window.SanadSyncApi && typeof window.SanadSyncApi.saveSession === 'function') {
            window.SanadSyncApi.saveSession(sessionObj);
          }

          try {
            const clientRaw = localStorage.getItem(CLIENT_KEY);
            const clientSnap = clientRaw ? JSON.parse(clientRaw) : {};
            clientSnap.myNum = card88 || clientSnap.myNum || '';
            clientSnap.supportNumber = SUPPORT_LINE;
            clientSnap.contacts = ensureSupportContactInList(clientSnap.contacts);
            if (payload.sessionToken) clientSnap.sessionToken = payload.sessionToken;
            clientSnap.holderName = payload.subscriberName || clientSnap.holderName || 'حساب Sanad';
            clientSnap.holderEmail = payload.email || clientSnap.holderEmail || '';
            clientSnap.plan = payload.tierTitle || clientSnap.plan || 'VIP Sovereign';
            clientSnap.voucherCode = payload.voucherCode || clientSnap.voucherCode || '';
            localStorage.setItem(CLIENT_KEY, JSON.stringify(clientSnap));
          } catch (_) {}

          const raw = localStorage.getItem(UNIFIED_KEY) || localStorage.getItem(LEGACY_UNIFIED_KEY);
          const unified = raw ? JSON.parse(raw) : {};
          const numbers = Array.isArray(unified.myNumbers) ? unified.myNumbers : [];
          if (card88 && !numbers.some((n) => n.code === card88)) {
            numbers.unshift({
              code: card88,
              planId: payload.planId || 'vip10',
              label: payload.tierTitle || 'VIP Sovereign',
              price: payload.price || '$10',
              voucherCode: payload.voucherCode || ''
            });
          }
          unified.myNum = card88 || unified.myNum || '';
          unified.supportNumber = SUPPORT_LINE;
          unified.contacts = ensureSupportContactInList(unified.contacts);
          unified.myNumbers = numbers.slice(0, 10);
          unified.selectedPlanId = payload.planId || unified.selectedPlanId || 'vip10';
          unified.plan = payload.tierTitle || unified.plan || 'VIP Sovereign';
          if (payload.voucherCode) {
            unified.lastIssuedCard = {
              voucherCode: payload.voucherCode,
              sanadNumber: card88,
              planId: payload.planId || 'vip10',
              planTitle: payload.tierTitle || 'VIP Sovereign',
              price: payload.price || '$10',
              holderName: payload.subscriberName || '',
              country: payload.countryCode || 'YE',
              contact: payload.email || payload.phone || ''
            };
          }
          unified.profile = {
            ...(unified.profile || {}),
            fullName: payload.subscriberName || '',
            country: payload.countryCode || 'YE',
            email: payload.email || '',
            phone: payload.phone || '',
            verified: true
          };
          saveVaultSnapshot(unified);
          window.dispatchEvent(new CustomEvent('sanad:session-synced', { detail: sessionObj }));
        } catch (_) {}
      }

      function applyLanguage(lang) {
        currentLang = lang === 'en' ? 'en' : 'ar';
        const dir = currentLang === 'en' ? 'ltr' : 'rtl';
        syncDirectionWithSw(dir, currentLang);
        const dict = t();
        document.getElementById('brandNameEl').textContent = dict.brandName;
        document.getElementById('brandSubEl').textContent = dict.brandSub;
        document.getElementById('homeLinkEl').textContent = dict.homeLink;
        document.getElementById('clientLinkEl').textContent = dict.clientLink;
        document.getElementById('supportLinkEl').innerHTML = dict.supportLink.replace(SUPPORT_LINE, `<span class="ltr">${SUPPORT_LINE}</span>`);
        document.getElementById('heroTitleEl').textContent = dict.heroTitle;
        document.getElementById('heroDescEl').textContent = dict.heroDesc;
        document.getElementById('supportNoteEl').innerHTML = `${dict.supportNote.replace(SUPPORT_LINE, `<strong class="ltr">${SUPPORT_LINE}</strong>`)}`;
        document.getElementById('sec1TitleEl').textContent = dict.sec1Title;
        document.getElementById('sec1SubEl').textContent = dict.sec1Sub;
        document.getElementById('sec2TitleEl').textContent = dict.sec2Title;
        document.getElementById('nameLblEl').textContent = dict.nameLbl;
        document.getElementById('subFullNameInp').placeholder = dict.namePh;
        document.getElementById('countryLblEl').textContent = dict.countryLbl;
        document.getElementById('emailLblEl').textContent = dict.emailLbl;
        document.getElementById('phoneLblEl').textContent = dict.phoneLbl;
        document.getElementById('channelLblEl').textContent = dict.channelLbl;
        document.getElementById('summaryTierPrefixEl').textContent = dict.summaryTierPrefix;
        document.getElementById('summaryFeePrefixEl').textContent = dict.summaryFeePrefix;
        document.getElementById('activateSubBtn').textContent = dict.activateBtn;
        document.getElementById('otpLblEl').textContent = dict.otpLbl;
        document.getElementById('confirmOtpBtn').textContent = dict.confirmOtpBtn;
        document.getElementById('resendOtpBtn').textContent = dict.resendOtpBtn;
        if (!pendingData) {
          document.getElementById('liveStatusPill').textContent = dict.readyPill;
          setStatus(dict.initialStatus, 'ok');
        }
        renderTiers();
        selectTier(selectedKey);
      }

      function selectTier(key) {
        selectedKey = TIERS.some((item) => item.key === key) ? key : 'vip10';
        const tierObj = TIERS.find((item) => item.key === selectedKey) || TIERS[0];
        document.getElementById('heroCard')?.classList.toggle('vip-hero', selectedKey === 'vip10');
        document.querySelectorAll('.tier-card').forEach((el) => {
          const isSel = el.getAttribute('data-key') === tierObj.key;
          el.classList.toggle('selected', isSel);
          el.setAttribute('aria-pressed', isSel ? 'true' : 'false');
        });
        document.getElementById('selectedTierLabel').textContent = currentLang === 'en' ? tierObj.nameEn : tierObj.nameAr;
        document.getElementById('previewPrefixBadge').textContent = tierObj.prefix;
        document.getElementById('computedPriceLabel').textContent = tierObj.price;
      }

      function renderTiers() {
        const grid = document.getElementById('tiersGrid');
        if (!grid) return;
        grid.innerHTML = TIERS.map((tier) => `
          <div class="tier-card ${tier.key === selectedKey ? 'selected' : ''}" data-key="${tier.key}" role="button" tabindex="0" aria-pressed="${tier.key === selectedKey ? 'true' : 'false'}">
            <div class="tier-name">${currentLang === 'en' ? tier.nameEn : tier.nameAr}</div>
            <div class="tier-price ltr">${tier.price}</div>
            <div class="tier-specs">${currentLang === 'en' ? tier.specsEn : tier.specsAr}</div>
          </div>
        `).join('');
        grid.querySelectorAll('.tier-card').forEach((el) => {
          el.addEventListener('click', () => selectTier(el.getAttribute('data-key')));
          el.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectTier(el.getAttribute('data-key')); }
          });
        });
      }

      async function requestOtp(isResend = false) {
        if (isRequestingOtp) return;
        const dict = t();
        const name = (document.getElementById('subFullNameInp').value || '').trim() || (currentLang === 'en' ? 'SANAD Member' : 'مشترك سند');
        const countryCode = document.getElementById('subCountrySel').value || 'YE';
        const email = (document.getElementById('subEmailInp').value || '').trim();
        const phone = normalizeDigits(document.getElementById('subPhoneInp').value || '');
        const rawChannel = document.getElementById('channelSel').value || 'email';
        const apiChannel = ['email', 'sms', 'voice', 'whatsapp'].includes(rawChannel) ? rawChannel : 'email';

        if (!email && !phone) return setStatus(dict.missingContactErr, 'err');
        if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setStatus(dict.invalidEmailErr, 'err');

        isRequestingOtp = true;
        const activateBtn = document.getElementById('activateSubBtn');
        const resendBtn = document.getElementById('resendOtpBtn');
        activateBtn.disabled = true; resendBtn.disabled = true;
        document.getElementById('liveStatusPill').textContent = dict.sendingOtpPill;

        try {
          const target = apiChannel === 'email' ? (email || phone) : (phone || email);
          const result = await postJsonWithFallback(['/api/auth/request-otp', '/api/auth/otp', '/api/otp/request'], {
            channel: apiChannel, deliveryChannel: rawChannel, tier: selectedKey,
            countryCode, subscriberName: name, target, email, phone, isResend: Boolean(isResend), lang: currentLang
          });
          const res = result && result.res;
          const data = result && result.data;

          if (res && res.ok && data && data.ok !== false) {
            const devCode = String(data.autoFillCode || data.devOtp || data.devCode || '');
            pendingData = { name, countryCode, email, phone, target, channel: rawChannel, apiChannel, tier: selectedKey, challengeId: data.challengeId || '' };
            document.getElementById('verifyPanel').classList.remove('hidden');
            const otpInp = document.getElementById('otpCodeInp');
            if (devCode) otpInp.value = devCode;
            otpInp.focus();
            document.getElementById('verifyMetaText').textContent = currentLang === 'en'
              ? `Verification code requested via (${rawChannel}) for (${selectedKey}).`
              : `تم طلب رمز التحقق عبر (${rawChannel}) للفئة (${selectedKey}).`;
            document.getElementById('liveStatusPill').textContent = dict.waitingOtpPill;
            const devNote = devCode ? `\nرمز التحقق: ${devCode}` : '';
            setStatus(`${data.message || data.delivery || dict.otpGatewayWarn}${devNote}`, 'ok');
          } else {
            document.getElementById('liveStatusPill').textContent = dict.readyPill;
            setStatus((data && (data.message || data.error)) || dict.otpSentErr, 'err');
          }
        } catch (_) {
          document.getElementById('liveStatusPill').textContent = dict.readyPill;
          setStatus(dict.networkErr, 'err');
        } finally {
          isRequestingOtp = false;
          activateBtn.disabled = false; resendBtn.disabled = false;
        }
      }

      async function confirmOtp() {
        if (isConfirming) return;
        const dict = t();
        if (!pendingData) return setStatus(dict.missingContactErr, 'err');
        const rawCode = normalizeDigits(document.getElementById('otpCodeInp').value || '');
        if (!OTP_REGEX.test(rawCode)) return setStatus(dict.invalidOtpFormatErr, 'err');

        isConfirming = true;
        const confirmBtn = document.getElementById('confirmOtpBtn');
        confirmBtn.disabled = true;

        try {
          const otpResult = await postJsonWithFallback(['/api/auth/verify-otp', '/api/otp/verify'], {
            channel: pendingData.apiChannel || 'email',
            challengeId: pendingData.challengeId || '',
            target: pendingData.target || pendingData.email || pendingData.phone,
            email: pendingData.email,
            phone: pendingData.phone,
            code: rawCode,
            planId: pendingData.tier || selectedKey,
            fullName: pendingData.name,
            countryCode: pendingData.countryCode
          });
          const res = otpResult && otpResult.res;
          const data = otpResult && otpResult.data;

          if (!res || !res.ok || data?.verified === false) {
            return setStatus((data && (data.message || data.error)) || dict.verifyFailedErr, 'err');
          }

          const tierObj = TIERS.find((item) => item.key === pendingData.tier) || TIERS[0];
          const contact = pendingData.email || pendingData.phone || pendingData.target;
          const verifiedCode = normalizeDigits(data?.sanadCode || '');
          const sessionToken = String(data?.sessionToken || '').trim();

          const cardHeaders = {
            ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}),
            ...(verifiedCode ? { 'x-sanad-id': verifiedCode } : {})
          };

          const cardRes = await postJsonWithFallback(['/api/cards/issue'], {
            ownerCode: verifiedCode || 'account',
            sanadCode: verifiedCode || undefined,
            planId: tierObj.planId,
            fullName: pendingData.name,
            country: pendingData.countryCode,
            contact
          }, cardHeaders);

          const issuedCard = cardRes?.data?.card || null;
          const issuedCard88 = normalizeDigits(issuedCard?.sanadNumber || cardRes?.data?.activeNumber || verifiedCode || '');
          const voucherCode = String(issuedCard?.voucherCode || cardRes?.data?.autoFillCode || '').trim();
          const finalToken = String(cardRes?.data?.sessionToken || sessionToken || '').trim();

          if (!issuedCard88) {
            return setStatus('تعذر إصدار رقم فريد من الخادم.', 'err');
          }

          lastVoucherCode = voucherCode;
          if (voucherCode) {
            document.getElementById('voucherCodeText').textContent = voucherCode;
            document.getElementById('voucherBox').classList.remove('hidden');
          }

          const sessionPayload = {
            activated: true,
            subscriberName: pendingData.name,
            cardNumber: issuedCard88,
            sanadCode: issuedCard88,
            protocolCode: issuedCard88,
            sessionToken: finalToken,
            voucherCode,
            planId: tierObj.planId,
            tierTitle: tierObj.nameAr,
            price: tierObj.price,
            email: pendingData.email,
            phone: pendingData.phone,
            tier: tierObj.key,
            countryCode: pendingData.countryCode,
            lang: currentLang
          };
          persistUnifiedSession(sessionPayload);

          setStatus(`${dict.issuedOkPrefix} ${issuedCard88}${voucherCode ? ` (${voucherCode})` : ''}`, 'ok');
          setTimeout(() => { location.href = '/'; }, 1400);
        } catch (_) {
          setStatus(dict.networkErr, 'err');
        } finally {
          isConfirming = false;
          confirmBtn.disabled = false;
        }
      }

      document.getElementById('quickVipBtn').addEventListener('click', () => selectTier('vip10'));
      document.getElementById('checkRelayBtn').addEventListener('click', runRelayDiagnostics);
      document.getElementById('activateSubBtn').addEventListener('click', () => requestOtp(false));
      document.getElementById('resendOtpBtn').addEventListener('click', () => requestOtp(true));
      document.getElementById('confirmOtpBtn').addEventListener('click', confirmOtp);
      document.getElementById('copyVoucherBtn').addEventListener('click', async () => {
        if (!lastVoucherCode) return;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(lastVoucherCode);
            setStatus(`تم نسخ القسيمة: ${lastVoucherCode}`, 'ok');
            return;
          }
        } catch (_) {}
        setStatus(`رمز القسيمة: ${lastVoucherCode}`, 'ok');
      });
      document.getElementById('openAppBtn').addEventListener('click', () => { location.href = '/'; });
      document.getElementById('otpCodeInp').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); confirmOtp(); }
      });
      document.getElementById('langSel').addEventListener('change', (e) => applyLanguage(e.target.value));

      if ('serviceWorker' in navigator) {
        window.addEventListener('load', () => {
          navigator.serviceWorker.register('/sw.js').catch(() => {});
          syncDirectionWithSw(document.documentElement.dir || 'rtl', currentLang);
        });
      }

      seedSupportIntoClientStorage();
      renderTiers();
      selectTier(selectedKey);
      runRelayDiagnostics();
    })();
  </script>
  <script src="/sanad-hotfix.js"></script>
</body>
</html>
