(function () {
    const STORAGE_KEY = 'sanad_full_lang';

    const DICT = {
        ar: {
            dir: 'rtl',
            lang: 'ar',
            toggleLabel: 'EN',
            toast: 'تم التبديل إلى اللغة العربية بالكامل',
            tabs: {
                'btn-chats': 'الدردشة',
                'btn-groups': 'المجموعات',
                'btn-accounts': 'الحسابات',
                'btn-contacts': 'الجهات',
                'btn-calls': 'المكالمات',
                'btn-ai': 'الذكاء'
            },
            placeholders: {
                'peer-input': 'اكتب الاسم أو الكود أو الرقم أو ابحث في الرسائل...',
                'msg-box-input': 'اكتب رسالتك (عربي / English) أو سجّل صوتك...',
                'qr-manual-code-input': 'أدخل كود 88 أو رقم دولي لفتح الدردشة...',
                'g-name': 'اسم المجموعة',
                'g-members': 'أعضاء إضافيون (أرقام أو أكواد 88... مفصولة بفاصلة)',
                'invite-target-phone': 'رقم المستلم أو المعرّف',
                'intl-phone-input': 'رقم الجوال',
                'otp-code-input': 'أدخل رمز التفعيل',
                'silent-special-num-input': 'الرقم',
                'silent-special-code-input': 'الكود التعريفي',
                'c-name': 'اسم الشخص',
                'c-id': 'كود 88... أو رقم الجوال',
                'call-input': 'اكتب الكود أو الرقم أو الاسم...',
                'ai-q': 'اسأل أو اكتب نصاً لتحسينه أو ترجمته...'
            },
            texts: {
                'btn-gen-88': '+ توليد كود 88 (8 أرقام)',
                'radio-toggle-btn': 'تشغيل الراديو',
                'update-status-text': 'النسخة المثبتة محدّثة بالكامل وجاهزة للتشغيل الفوري.'
            }
        },
        en: {
            dir: 'ltr',
            lang: 'en',
            toggleLabel: 'عربي',
            toast: 'Switched completely to English',
            tabs: {
                'btn-chats': 'Chats',
                'btn-groups': 'Groups',
                'btn-accounts': 'Accounts',
                'btn-contacts': 'Contacts',
                'btn-calls': 'Calls',
                'btn-ai': 'AI & Tools'
            },
            placeholders: {
                'peer-input': 'Enter name, code, number, or search messages...',
                'msg-box-input': 'Type your message (Arabic / English) or record voice...',
                'qr-manual-code-input': 'Enter 88 code or international number to open chat...',
                'g-name': 'Group name',
                'g-members': 'Additional members (numbers or 88 codes, comma separated)',
                'invite-target-phone': 'Recipient number or ID',
                'intl-phone-input': 'Mobile number',
                'otp-code-input': 'Enter verification code',
                'silent-special-num-input': 'Number',
                'silent-special-code-input': 'Identifier code',
                'c-name': 'Contact name',
                'c-id': '88 code... or mobile number',
                'call-input': 'Enter code, number, or name...',
                'ai-q': 'Ask a question or write text to polish or translate...'
            },
            texts: {
                'btn-gen-88': '+ Generate 88 Code (8 digits)',
                'radio-toggle-btn': 'Start Radio',
                'update-status-text': 'Installed version is up to date and ready for immediate use.'
            }
        }
    };

    const PHRASE_MAP = Object.freeze({
        'إدارة الحسابات وأكواد 88 المميزة': 'Accounts & Special 88 Codes',
        'توليد أكواد مميزة تبدأ بـ 88 من 8 أرقام غير متسلسلة (بحد أقصى 5 أكواد لكل 24 ساعة).': 'Generate non-sequential 8-digit codes starting with 88 (up to 5 codes per 24 hours).',
        'اتصال بكود آلي سريع': 'Quick Auto Code Call',
        'مشاركة الرابط والأيقونة': 'Share Link & Icon',
        'إرسال رابط الانضمام وكود أوتوماتيكي': 'Send Join Link & Auto Code',
        'توليد وتجهيز الرابط والكود تلقائياً': 'Generate Link & Code Automatically',
        'تفعيل رقم الجوال عبر نظام سند الآلي': 'Verify Mobile Number via Sanad System',
        'إرسال الكود عبر سند': 'Send Code via Sanad',
        'إدارة سند - خاص': 'Sanad Admin - Private',
        'الجهات والأسماء المحفوظة': 'Saved Contacts & Names',
        'جلب من الجوال': 'Import from Phone',
        'حفظ الكل (.vcf)': 'Save All (.vcf)',
        'حفظ وتنزيل للجوال': 'Save & Download to Phone',
        'قائمة المحظورين': 'Blocked List',
        'لا توجد حسابات محظورة حالياً.': 'No blocked accounts currently.',
        'المكالمات الصوتية والمرئية': 'Voice & Video Calls',
        'مكالمة صوتية': 'Voice Call',
        'مكالمة فيديو': 'Video Call',
        'شبكة عالمية • سند AI': 'Global Mesh • Sanad AI',
        'مشاركة الرابط مع الأيقونة': 'Share Link with Icon',
        'تلخيص الدردشة': 'Summarize Chat',
        'تحديثات النظام': 'System Updates',
        'فحص التحديث': 'Check Update',
        'تحديث النظام الآن': 'Update System Now',
        'إذاعة سند AI • بث ذكي فوري': 'Sanad AI Radio • Instant Smart Stream',
        'القرآن والأذان الحقيقي الآلي': 'Live Quran & Automated Adhan',
        'تقليب آلي': 'Auto Switch',
        'قرآن حقيقي الآن': 'Live Quran Now',
        'أذان حقيقي الآن': 'Live Adhan Now',
        'الرصد الجوي والبحري والأقمار الصناعية': 'Weather, Marine & Satellite Monitor',
        'تحديث': 'Refresh',
        'النسخة الاحتياطية وسجل التحصيلات': 'Backup & Collection Log',
        'تصدير نسخة احتياطية': 'Export Backup',
        'استيراد نسخة احتياطية': 'Import Backup',
        'مساعد سند AI (عربي / English)': 'Sanad AI Assistant (Arabic / English)',
        'تلخيص المحادثة': 'Summarize Thread',
        'ردود ذكية': 'Smart Replies',
        'إرسال': 'Send',
        'تحسين عربي': 'Polish AR',
        'تحسين EN': 'Polish EN'
    });

    const REVERSE_PHRASE_MAP = (() => {
        const rev = {};
        Object.keys(PHRASE_MAP).forEach((ar) => {
            rev[PHRASE_MAP[ar]] = ar;
        });
        return Object.freeze(rev);
    })();

    function translateVisibleArabicPhrases(toEn) {
        if (!document.body) return;
        const mapToUse = toEn ? PHRASE_MAP : REVERSE_PHRASE_MAP;
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null, false);
        const nodes = [];
        let currentNode;
        while ((currentNode = walker.nextNode())) {
            const parentTag = currentNode.parentElement ? currentNode.parentElement.tagName : '';
            if (parentTag === 'SCRIPT' || parentTag === 'STYLE' || parentTag === 'NOSCRIPT') continue;
            nodes.push(currentNode);
        }

        nodes.forEach((node) => {
            const rawText = node.nodeValue || '';
            const trimmed = rawText.trim();
            if (trimmed && Object.prototype.hasOwnProperty.call(mapToUse, trimmed)) {
                const replacement = mapToUse[trimmed];
                const leadingSpace = rawText.slice(0, rawText.indexOf(trimmed));
                const trailingSpace = rawText.slice(rawText.indexOf(trimmed) + trimmed.length);
                node.nodeValue = `${leadingSpace}${replacement}${trailingSpace}`;
            }
        });
    }

    function applyFullLanguage(langCode) {
        const code = langCode === 'en' ? 'en' : 'ar';
        const cfg = DICT[code];

        if (document.documentElement) {
            document.documentElement.setAttribute('lang', cfg.lang);
            document.documentElement.setAttribute('dir', cfg.dir);
        }

        try {
            localStorage.setItem(STORAGE_KEY, code);
            localStorage.setItem('sanad_lang', code);
        } catch (_) {}

        const langBtn = document.getElementById('lang-toggle-btn');
        if (langBtn) langBtn.textContent = cfg.toggleLabel;

        Object.keys(cfg.tabs).forEach((id) => {
            const btn = document.getElementById(id);
            if (!btn) return;
            const spans = btn.getElementsByTagName('span');
            if (spans.length > 0) spans[spans.length - 1].textContent = cfg.tabs[id];
        });

        Object.keys(cfg.placeholders).forEach((id) => {
            const el = document.getElementById(id);
            if (el) el.setAttribute('placeholder', cfg.placeholders[id]);
        });

        Object.keys(cfg.texts).forEach((id) => {
            const el = document.getElementById(id);
            if (!el) return;
            if (id === 'radio-toggle-btn' && el.dataset && el.dataset.playing === 'true') {
                return;
            }
            el.textContent = cfg.texts[id];
        });

        translateVisibleArabicPhrases(code === 'en');

        if (window.SanadGroupsMarketTicker && typeof window.SanadGroupsMarketTicker.refresh === 'function') {
            window.SanadGroupsMarketTicker.refresh();
        }

        if (typeof CustomEvent === 'function') {
            window.dispatchEvent(new CustomEvent('sanad:language-applied', {
                detail: { lang: code, dir: cfg.dir, toast: cfg.toast }
            }));
        }
    }

    function initLanguageToggle() {
        let saved = 'ar';
        try {
            saved = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('sanad_lang') || 'ar';
        } catch (_) {}
        applyFullLanguage(saved);

        const langBtn = document.getElementById('lang-toggle-btn');
        if (langBtn && !langBtn.dataset.sanadLangBound) {
            langBtn.dataset.sanadLangBound = 'true';
            langBtn.addEventListener('click', (ev) => {
                ev.preventDefault();
                ev.stopPropagation();
                const current = document.documentElement && document.documentElement.lang === 'en' ? 'en' : 'ar';
                const next = current === 'en' ? 'ar' : 'en';
                applyFullLanguage(next);
            }, true);
        }
    }

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', initLanguageToggle, { once: true });
    } else {
        initLanguageToggle();
    }

    window.SanadFullLanguage = {
        apply: applyFullLanguage
    };
})();
