                <button type="button" onclick="shareSanadWithIconAndLink()" title="مشاركة الرابط والأيقونة فوراً" class="text-[#7ad7be] hover:text-white bg-[#1a3833] hover:bg-[#214741] border border-[#2c5c53] p-2 rounded-xl shrink-0 transition flex items-center gap-1">
                    <img src="/icon-192.png" alt="أيقونة" class="w-4 h-4 rounded-sm object-cover">
                    <i class="fa-solid fa-share-nodes text-xs"></i>
                </button>
                <button type="button" onclick="polishComposerEnglish()" title="تحسين صياغة الإنجليزية في النص المكتوب" class="text-[#7ad7be] hover:text-white bg-[#1a3833] hover:bg-[#214741] border border-[#2c5c53] px-2 py-2 rounded-xl text-[11px] font-mono font-bold shrink-0 transition">EN+</button>
                <textarea id="msg-box-input" rows="1" oninput="autoResizeComposer(this)" onkeydown="if(event.key==='Enter' && !event.shiftKey){event.preventDefault();sendTextMsg();}" placeholder="اكتب رسالتك (عربي / English) أو سجّل صوتك..." class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 sanad-composer-font text-white placeholder-[#8fa6b3] focus:outline-none focus:border-[#4fa69b] resize-none max-h-28 overflow-y-auto custom-scrollbar"></textarea>
                <button type="button" onclick="sendTextMsg()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow shrink-0"><i class="fa-solid fa-paper-plane"></i></button>
            </div>
        </section>

        <!-- تبويب المجموعات -->
        <section id="pane-groups" class="sanad-pane hidden flex-1 flex-col w-full p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-bold text-[#8fd8c7]"><i class="fa-solid fa-users ml-1"></i> مجموعات التواصل</h2>
                    <span id="groups-count-badge" class="text-[11px] font-mono text-[#c7d8e0] bg-[#1e2f3a] border border-[#2d4352] px-2.5 py-0.5 rounded-full">0 مجموعة</span>
                </div>
                <input type="text" id="g-name" placeholder="اسم المجموعة" class="w-full bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                <input type="text" id="g-members" oninput="normalizeDigitsInInput(this)" placeholder="أعضاء إضافيون (أرقام أو أكواد 88... مفصولة بفاصلة)" class="w-full bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                <button type="button" onclick="createSanadGroup()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2 rounded-xl text-xs font-semibold">+ إنشاء مجموعة</button>
            </div>
            <div id="groups-list" class="space-y-2"></div>
        </section>

        <!-- تبويب الحسابات -->
        <section id="pane-accounts" class="sanad-pane hidden flex-1 flex-col w-full p-4 overflow-y-auto custom-scrollbar space-y-4">
            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <h2 class="text-sm font-bold text-[#8fd8c7]">إدارة الحسابات وأكواد 88 المميزة</h2>
                    <span id="accounts-count-badge" class="text-[11px] font-mono text-[#c7d8e0] bg-[#1e2f3a] border border-[#2d4352] px-2.5 py-0.5 rounded-full">1 حساب</span>
                </div>
                <p class="text-[11px] text-[#9eb3be]">
                    توليد أكواد مميزة تبدأ بـ 88 من 8 أرقام غير متسلسلة (بحد أقصى ${MAX_CODES_PER_REQUESTER_24H} أكواد لكل 24 ساعة).
                </p>

                <div class="flex flex-wrap gap-2">
                    <button type="button" id="btn-gen-88" onclick="generate88DigitCode()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2 rounded-xl text-xs font-semibold">+ توليد كود 88 (8 أرقام)</button>
                    <button type="button" onclick="quickAutoCallCode()" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-3.5 py-2 rounded-xl text-xs font-semibold"><i class="fa-solid fa-bolt ml-1"></i>اتصال بكود آلي سريع</button>
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5">
                        <img src="/icon-192.png" alt="أيقونة" class="w-4 h-4 rounded-sm object-cover">
                        <span>مشاركة الرابط والأيقونة</span>
                    </button>
                </div>

                <div class="bg-[#121d24] border border-[#253845] rounded-2xl p-3 space-y-2 text-xs">
                    <div class="font-bold text-[#8fd8c7]">إرسال رابط الانضمام وكود أوتوماتيكي</div>
                    <div class="grid grid-cols-1 gap-2">
                        <input type="text" id="invite-target-phone" oninput="normalizeDigitsInInput(this)" placeholder="رقم المستلم أو المعرّف" class="bg-[#17242d] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                    </div>
                    <button type="button" onclick="sendAutoInviteToColleague()" class="w-full bg-[#1d5b69] hover:bg-[#246d7d] text-white py-2 px-3 rounded-xl text-xs font-semibold">توليد وتجهيز الرابط والكود تلقائياً</button>
                    <div id="invite-result-box" class="hidden bg-[#17242d] border border-[#2c5c53] rounded-xl p-2.5 space-y-1.5 text-[11px] text-[#c7d8e0]"></div>
                </div>

                <div id="last-generated-banner" class="hidden bg-[#121d24] border border-[#2d5e5d] rounded-xl p-2.5 flex items-center justify-between gap-2 text-xs">
                    <span id="last-generated-text" class="font-mono font-semibold text-[#8fd8c7]"></span>
                    <div class="flex gap-1.5">
                        <button type="button" onclick="saveContactToDeviceVcf(lastGeneratedCode, 'سند ' + formatCodeForDisplay(lastGeneratedCode), true)" class="bg-[#237a69] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">حفظ تلقائي للجوال</button>
                        <button type="button" onclick="copyStringToClipboard(formatCodeForDisplay(lastGeneratedCode), 'تم نسخ المعرّف')" class="bg-[#1d5b69] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">نسخ</button>
                    </div>
                </div>
                <div id="accounts-list" class="space-y-2 pt-1"></div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3 text-xs">
                <div class="flex items-center justify-between">
                    <h3 class="text-sm font-bold text-[#7ad7be]"><i class="fa-solid fa-shield-halved ml-1"></i> تفعيل رقم الجوال عبر نظام سند الآلي</h3>
                    <span class="text-[10px] bg-[#1a3833] text-[#8fd8c7] border border-[#2c5c53] px-2 py-0.5 rounded-full">صلاحية ${otpTtlSeconds} ثانية</span>
                </div>
                <div class="grid grid-cols-3 gap-2">
                    <input type="text" id="intl-cc-input" oninput="normalizeDigitsInInput(this)" value="+967" placeholder="+967" class="bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 font-mono text-white text-center">
                    <input type="text" id="intl-phone-input" oninput="normalizeDigitsInInput(this)" placeholder="رقم الجوال" class="col-span-2 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 font-mono text-white">
                </div>
                <div class="grid grid-cols-1 gap-2">
                    <select id="otp-channel-select" class="bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                        <option value="sms">رسالة SMS مباشرة من نظام سند</option>
                        <option value="server_call">اتصال آلي من سيرفر سند بالكود</option>
                        <option value="messenger_app">عبر تطبيق المراسلة أو البرنامج المتوفر فيه الرقم</option>
                    </select>
                </div>
                <button type="button" onclick="requestSanadVerificationCode()" class="w-full bg-[#237a69] hover:bg-[#2a8f7b] text-white py-2 px-3 rounded-xl font-semibold">إرسال الكود عبر سند</button>
                <div id="otp-delivery-box" class="hidden bg-[#121d24] border border-[#2d5e5d] rounded-xl p-2.5 space-y-2">
                    <div id="otp-delivery-msg" class="text-[11px] text-[#8fd8c7] font-mono"></div>
                    <div id="otp-guidance-wrap" class="hidden space-y-1.5"></div>
                    <div class="flex gap-2">
                        <input type="text" id="otp-code-input" maxlength="6" oninput="normalizeDigitsInInput(this)" placeholder="أدخل رمز التفعيل" class="flex-1 bg-[#17242d] border border-[#2b404e] rounded-xl px-3 py-1.5 font-mono text-white">
                        <button type="button" onclick="verifySanadPhoneCode()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-1.5 rounded-xl font-semibold">تأكيد وحفظ</button>
                    </div>
                </div>
            </div>

            <div class="pt-1 flex justify-center">
                <button type="button" onclick="toggleHiddenAdminSpecialPanel()" class="text-[11px] text-[#8fa6b3] hover:text-[#7ad7be] bg-[#142028] hover:bg-[#182832] border border-[#253845] px-3.5 py-1.5 rounded-xl transition">
                    <i class="fa-solid fa-lock ml-1 text-[10px]"></i>إدارة سند - خاص
                </button>
            </div>

            <div id="hidden-admin-special-panel" class="hidden bg-[#121d24] border border-[#2c5c53] rounded-2xl p-3.5 space-y-2.5 text-xs">
                <div class="flex items-center justify-between">
                    <span class="font-bold text-[#7ad7be]">سند خاص • ربط آلي صامت</span>
                    <button type="button" onclick="toggleHiddenAdminSpecialPanel(false)" class="text-[#9eb3be] hover:text-white text-[11px]">إخفاء</button>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input type="text" id="silent-special-num-input" oninput="normalizeDigitsInInput(this)" placeholder="الرقم" class="bg-[#17242d] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                    <input type="text" id="silent-special-code-input" oninput="normalizeDigitsInInput(this)" placeholder="الكود التعريفي" class="bg-[#17242d] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                </div>
                <button type="button" onclick="activateSilentSpecialCode()" class="w-full bg-[#237a69] hover:bg-[#2a8f7b] text-white py-2 px-3 rounded-xl text-xs font-semibold">تفعيل آلي صامت</button>
            </div>
        </section>

        <!-- تبويب الجهات -->
        <section id="pane-contacts" class="sanad-pane hidden flex-1 flex-col w-full p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div class="bg-[#17242d] border border-[#253845] p-3.5 rounded-2xl space-y-2.5">
                <div class="flex items-center justify-between gap-2 flex-wrap">
                    <h2 class="text-sm font-bold text-[#8fd8c7]">الجهات والأسماء المحفوظة</h2>
                    <div class="flex gap-1.5 flex-wrap">
                        <button type="button" onclick="importFromDeviceContactsPicker()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold"><i class="fa-solid fa-mobile-screen-button ml-1"></i>جلب من الجوال</button>
                        <button type="button" onclick="exportAllContactsVcf(true)" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold"><i class="fa-solid fa-address-book ml-1"></i>حفظ الكل (.vcf)</button>
                    </div>
                </div>
                <div class="flex flex-col sm:flex-row gap-2">
                    <input type="text" id="c-name" placeholder="اسم الشخص" class="bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                    <input type="text" id="c-id" oninput="normalizeDigitsInInput(this)" placeholder="كود 88... أو رقم الجوال" class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white font-mono">
                    <button type="button" onclick="addContactAndSaveToPhone()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2 rounded-xl text-xs font-semibold">حفظ وتنزيل للجوال</button>
                </div>
            </div>
            <div id="contacts-list" class="space-y-2"></div>

            <div class="bg-[#17242d] border border-[#5c2c34] p-3.5 rounded-2xl space-y-2">
                <div class="flex items-center justify-between">
                    <h3 class="text-xs font-bold text-[#e698a0]"><i class="fa-solid fa-ban ml-1"></i> قائمة المحظورين</h3>
                    <span id="blocked-count-badge" class="text-[10px] font-mono text-[#e698a0] bg-[#361d22] border border-[#5c2c34] px-2 py-0.5 rounded-full">0 محظور</span>
                </div>
                <div id="blocked-list" class="space-y-1.5"></div>
            </div>
        </section>

        <!-- تبويب المكالمات -->
        <section id="pane-calls" class="sanad-pane hidden flex-1 flex-col w-full p-4 overflow-y-auto custom-scrollbar space-y-4">
            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3 text-center">
                <h2 class="text-base font-bold text-white">المكالمات الصوتية والمرئية</h2>
                <p class="text-xs text-[#8fd8c7]">${SYSTEM_SCIENTIFIC_NAME} • تشغيل 24/7</p>
                <input type="text" id="call-input" oninput="normalizeDigitsInInput(this); onCallDialInput();" onkeydown="if(event.key==='Enter'){event.preventDefault();startDialedCall('audio');}" placeholder="اكتب الكود أو الرقم أو الاسم..." class="w-full max-w-md mx-auto bg-[#121d24] border border-[#2b404e] rounded-xl px-3.5 py-2.5 text-xs text-center font-mono text-white">
                <div id="call-resolved-preview" class="text-[11px] text-[#8fd8c7] font-semibold min-h-[18px]"></div>
                <div class="flex gap-3 justify-center pt-1 flex-wrap">
                    <button type="button" onclick="startDialedCall('audio')" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2"><i class="fa-solid fa-phone"></i> مكالمة صوتية</button>
                    <button type="button" onclick="startDialedCall('video')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2"><i class="fa-solid fa-video"></i> مكالمة فيديو</button>
                </div>
            </div>
        </section>

        <!-- تبويب الذكاء -->
        <section id="pane-ai" class="sanad-pane hidden flex-1 flex-col w-full p-4 overflow-y-auto custom-scrollbar space-y-3">
            <div class="bg-gradient-to-br from-[#1b3642] to-[#17242d] border border-[#2d5363] p-4 rounded-2xl flex items-center gap-3">
                <img src="/icon-192.png" alt="سند AI" class="w-14 h-14 rounded-2xl border border-[#52c7a8]/35 shrink-0">
                <div class="space-y-1 min-w-0 flex-1">
                    <div class="flex items-center justify-between gap-2">
                        <span class="text-sm font-bold text-[#8fd8c7] truncate">سند AI • تشغيل 24/7 عالمياً</span>
                        <span class="text-[10px] font-mono bg-[#121d24] text-[#8fd8c7] border border-[#2d5363] px-2 py-0.5 rounded-full shrink-0">v${APP_VERSION}</span>
                    </div>
                    <p class="text-xs text-[#c7d8e0]">${SYSTEM_SCIENTIFIC_NAME}.</p>
                    <button type="button" onclick="shareSanadWithIconAndLink()" class="mt-1 bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5">
                        <img src="/icon-192.png" alt="أيقونة" class="w-3.5 h-3.5 rounded-sm object-cover">
                        <span>مشاركة الرابط مع الأيقونة</span>
                    </button>
                </div>
            </div>

            <div class="bg-[#17242d] border border-[#2d5363] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-bold text-[#8fd8c7]"><i class="fa-solid fa-cloud-arrow-down ml-1"></i> تحديثات النظام</h2>
                    <span id="update-ver-badge" class="text-[10px] font-mono bg-[#121d24] text-[#8fd8c7] border border-[#2d5363] px-2.5 py-0.5 rounded-full">v${APP_VERSION}</span>
                </div>
                <p id="update-status-text" class="text-[11px] text-[#c7d8e0]">النسخة المثبتة حالياً: v${APP_VERSION} - يتم فحص التحديثات تلقائياً مع ظهور تنبيه أعلى الشاشة.</p>
                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="checkForSystemUpdate(true)" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-3 py-2 rounded-xl font-semibold">فحص التحديث</button>
                    <button type="button" onclick="applySystemUpdateNow()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-4 py-2 rounded-xl font-semibold"><i class="fa-solid fa-rotate ml-1"></i>تحديث النظام الآن</button>
                </div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#e0bd78]"><i class="fa-solid fa-radio ml-1"></i> إذاعة سند AI • بث ذكي فوري</h2>
                    <span id="radio-state-badge" class="text-[10px] font-mono bg-[#1e2f3a] text-[#c7d8e0] border border-[#2d4352] px-2.5 py-0.5 rounded-full">متوقف</span>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <select id="radio-station-select" onchange="onRadioStationChanged()" class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                        <optgroup label="إذاعة سند الذكية">
                            <option value="sanad_main|إذاعة سند AI المباشرة|LOCAL_SANAD|sanad">إذاعة سند AI المباشرة</option>
                        </optgroup>
                        <optgroup label="القرآن الكريم (بث مباشر)">
                            <option value="quran_sa|القرآن الكريم - مكة المكرمة|https://stream.radiojar.com/0tpy1h0kxtzuv|quran">القرآن الكريم - مكة المكرمة</option>
                            <option value="quran_cairo|القرآن الكريم - القاهرة|https://stream.radiojar.com/8s5u5tpdtwzuv|quran">القرآن الكريم - القاهرة</option>
                            <option value="quran_tarateel|تلاوات خاشعة متواصلة|https://qurango.net/radio/tarateel|quran">تلاوات خاشعة متواصلة</option>
                        </optgroup>
                        <optgroup label="القنوات الإخبارية">
                            <option value="news_mcd|مونت كارلو الدولية (أخبار)|https://montecarlodoualiya128k.ice.infomaniak.ch/mc-doualiya.mp3|news">مونت كارلو الدولية (أخبار)</option>
                            <option value="news_bbc|بي بي سي عربي (BBC Arabic)|https://stream.live.vc.bbcmedia.co.uk/bbc_arabic_radio|news">بي بي سي عربي (BBC Arabic)</option>
                            <option value="news_sky_ar|سكاي نيوز عربية (مباشر)|https://radio.skynewsarabia.com/stream/radio.mp3|news">سكاي نيوز عربية (مباشر)</option>
                        </optgroup>
                    </select>
                    <button type="button" id="radio-toggle-btn" onclick="toggleSanadRadioFm()" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-4 py-2 rounded-xl font-semibold"><i class="fa-solid fa-play ml-1"></i>تشغيل الراديو</button>
                </div>
                <div id="radio-ai-host-box" class="bg-[#121d24] border border-[#253845] rounded-xl p-2.5 text-[11px] text-[#8fd8c7]">
                    الراديو في وضع الاستعداد الفوري - اضغط «تشغيل الراديو» لبدء البث الذكي مباشرة.
                </div>
            </div>

            <div id="sanad-real-adhan-box" class="bg-[#17242d] border border-[#2c5c53] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#7ad7be]"><i class="fa-solid fa-mosque ml-1"></i> القرآن والأذان الحقيقي الآلي</h2>
                    <span id="real-adhan-city-badge" class="text-[10px] font-mono bg-[#1a3833] text-[#8fd8c7] border border-[#2c5c53] px-2.5 py-0.5 rounded-full">عدن • مرتبط بمكة</span>
                </div>
                <div class="flex gap-2 flex-wrap items-center">
                    <select id="real-adhan-city-select" onchange="loadRealPrayerSchedule()" class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                        <optgroup label="اليمن (مرتبط بتوقيت ومواقيت مكة المكرمة)">
                            <option value="12.7855,45.0187|4|عدن • مرتبط بمكة">عدن • اليمن (مرتبط بمكة)</option>
                            <option value="15.3694,44.1910|4|صنعاء • مرتبط بمكة">صنعاء • اليمن (مرتبط بمكة)</option>
                            <option value="14.5426,49.1242|4|المكلا • مرتبط بمكة">المكلا • اليمن (مرتبط بمكة)</option>
                            <option value="14.7978,42.9545|4|الحديدة • مرتبط بمكة">الحديدة • اليمن (مرتبط بمكة)</option>
                        </optgroup>
                        <optgroup label="الحرمين الشريفين">
                            <option value="21.4225,39.8262|4|مكة المكرمة">مكة المكرمة (أم القرى)</option>
                            <option value="24.4672,39.6111|4|المدينة المنورة">المدينة المنورة</option>
                        </optgroup>
                        <optgroup label="مصر">
                            <option value="30.0444,31.2357|5|القاهرة • مصر">القاهرة • مصر</option>
                        </optgroup>
                    </select>

                    <label class="flex items-center gap-1.5 bg-[#121d24] border border-[#2b404e] px-3 py-2 rounded-xl text-[11px] text-[#c7d8e0] cursor-pointer">
                        <input type="checkbox" id="real-adhan-auto-switch" onchange="syncRealAdhanAutoStatus()">
                        <span>تقليب آلي</span>
                    </label>
                </div>

                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="triggerRealQuranNow('تشغيل بث القرآن الكريم الحقيقي')" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3 py-1.5 rounded-xl text-[11px] font-semibold">
                        <i class="fa-solid fa-book-open ml-1"></i>قرآن حقيقي الآن
                    </button>
                    <button type="button" onclick="triggerRealAdhanNow('اختبار الأذان الحقيقي')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3 py-1.5 rounded-xl text-[11px] font-semibold">
                        <i class="fa-solid fa-volume-high ml-1"></i>أذان حقيقي الآن
                    </button>
                </div>

                <div id="real-prayer-times-box" class="bg-[#121d24] border border-[#253845] rounded-xl p-2.5 text-[11px] text-[#c7d8e0] grid grid-cols-2 gap-1.5">
                    <div>جاري جلب مواقيت الصلاة...</div>
                </div>

                <div id="real-adhan-live-status" class="bg-[#121d24] border border-[#2c5c53] rounded-xl p-2.5 text-[11px] text-[#7ad7be] font-semibold">
                    النظام جاهز للتشغيل اليدوي أو التلقائي عند دخول أوقات الصلاة.
                </div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-2.5 text-xs">
                <div class="flex items-center justify-between gap-2">
                    <h2 class="text-sm font-bold text-[#8ec5e6]"><i class="fa-solid fa-satellite ml-1"></i> الرصد الجوي والبحري والأقمار الصناعية</h2>
                    <span id="marine-city-badge" class="text-[10px] font-mono bg-[#1a3342] text-[#8ec5e6] border border-[#2d536b] px-2.5 py-0.5 rounded-full">مضيق باب المندب</span>
                </div>
                <div class="flex gap-2">
                    <select id="marine-spot-select" onchange="refreshWeatherAndMarine()" class="flex-1 bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                        <optgroup label="باب المندب والمخاء واليمن">
                            <option value="12.5833,43.3333|مضيق باب المندب">مضيق باب المندب</option>
                            <option value="13.3178,43.2431|المخاء • البحر الأحمر">المخاء • البحر الأحمر</option>
                            <option value="12.7855,45.0187|عدن • خليج عدن">عدن • خليج عدن</option>
                            <option value="14.7978,42.9545|الحديدة • البحر الأحمر">الحديدة • البحر الأحمر</option>
                        </optgroup>
                        <optgroup label="سواحل ومدن عربية">
                            <option value="21.4858,39.1925|جدة • البحر الأحمر">جدة • البحر الأحمر</option>
                            <option value="25.2048,55.2708|دبي • الخليج العربي">دبي • الخليج العربي</option>
                            <option value="31.2001,29.9187|الإسكندرية • المتوسط">الإسكندرية • المتوسط</option>
                            <option value="33.8938,35.5018|بيروت • شرق المتوسط">بيروت • شرق المتوسط</option>
                        </optgroup>
                        <optgroup label="مراكز عالمية مختارة">
                            <option value="51.5072,-0.1276|لندن • الأطلسي والتايمز">لندن • الأطلسي والتايمز</option>
                            <option value="40.7128,-74.0060|نيويورك • الساحل الأطلسي">نيويورك • الساحل الأطلسي</option>
                            <option value="35.6762,139.6503|طوكيو • خليج طوكيو">طوكيو • خليج طوكيو</option>
                        </optgroup>
                    </select>
                    <button type="button" onclick="refreshWeatherAndMarine()" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3.5 py-2 rounded-xl font-semibold">تحديث</button>
                </div>
                <div id="marine-summary-box" class="bg-[#121d24] border border-[#253845] rounded-xl p-3 text-[11px] text-[#c7d8e0] space-y-1">
                    <div>جاري تحديث قراءة الأقمار الصناعية والطقس والرياح والمد والجزر...</div>
                </div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-3 text-xs">
                <div class="flex items-center justify-between">
                    <h2 class="text-sm font-bold text-[#7ad7be]"><i class="fa-solid fa-database ml-1"></i> النسخة الاحتياطية وسجل التحصيلات</h2>
                    <span id="backup-history-badge" class="text-[10px] font-mono text-[#c7d8e0] bg-[#1e2f3a] border border-[#2d4352] px-2 py-0.5 rounded-full">0 نسخة</span>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <button type="button" onclick="exportFullBackupJson(true)" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3.5 py-2 rounded-xl font-semibold"><i class="fa-solid fa-file-export ml-1"></i>تصدير نسخة احتياطية</button>
                    <input type="file" id="import-backup-file" accept=".json,application/json" class="hidden" onchange="importFullBackupJson(event)">
                    <button type="button" onclick="document.getElementById('import-backup-file').click()" class="bg-[#1e2f3a] hover:bg-[#263b49] border border-[#2d4352] text-[#8fd8c7] px-3.5 py-2 rounded-xl font-semibold"><i class="fa-solid fa-file-import ml-1"></i>استيراد نسخة احتياطية</button>
                </div>
                <div id="backup-history-list" class="space-y-2 pt-1"></div>
            </div>

            <div class="bg-[#17242d] border border-[#253845] p-4 rounded-2xl space-y-2.5 text-xs">
                <h3 class="text-sm font-bold text-[#8fd8c7]"><i class="fa-solid fa-brain ml-1"></i> مساعد سند AI (عربي / English)</h3>
                <div id="ai-log" class="bg-[#121d24] border border-[#253845] rounded-xl p-3 h-40 overflow-y-auto space-y-2 custom-scrollbar">
                    <div class="text-[#9eb3be]">مرحباً بك في مساعد سند AI (v${APP_VERSION}). اسألني بالعربية أو الإنجليزية وسأرد عليك فوراً.</div>
                </div>
                <div class="flex gap-2 flex-wrap">
                    <input type="text" id="ai-q" onkeydown="if(event.key==='Enter')askSanadAI('chat')" placeholder="اسأل أو اكتب نصاً إنجليزياً لتحسينه..." class="flex-1 min-w-[180px] bg-[#121d24] border border-[#2b404e] rounded-xl px-3 py-2 text-xs text-white">
                    <button type="button" onclick="askSanadAI('chat')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-3.5 py-2 rounded-xl text-xs font-semibold">إرسال</button>
                    <button type="button" onclick="askSanadAI('polish_en')" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-3 py-2 rounded-xl text-xs font-mono font-semibold">تحسين EN</button>
                </div>
            </div>
        </section>
    </main>

    <nav class="bg-[#17242d]/95 border-t border-[#253845] px-0.5 py-2 flex justify-around items-center z-20 shrink-0">
        <a href="#tab-chats" onclick="setPane('chats'); return false;" id="btn-chats" class="relative flex flex-col items-center gap-0.5 text-[#7ad7be] font-bold text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <span id="nav-chats-badge" class="hidden absolute -top-0.5 -left-1.5 min-w-[16px] h-[16px] px-1 rounded-full bg-[#b84a56] text-white text-[9px] font-mono font-bold flex items-center justify-center">0</span>
            <i class="fa-solid fa-comments text-sm"></i><span>الدردشة</span>
        </a>
        <a href="#tab-groups" onclick="setPane('groups'); return false;" id="btn-groups" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-users text-sm"></i><span>المجموعات</span>
        </a>
        <a href="#tab-accounts" onclick="setPane('accounts'); return false;" id="btn-accounts" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-id-card text-sm"></i><span>الحسابات</span>
        </a>
        <a href="#tab-contacts" onclick="setPane('contacts'); return false;" id="btn-contacts" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-address-book text-sm"></i><span>الجهات</span>
        </a>
        <a href="#tab-calls" onclick="setPane('calls'); return false;" id="btn-calls" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-phone-volume text-sm"></i><span>المكالمات</span>
        </a>
        <a href="#tab-ai" onclick="setPane('ai'); return false;" id="btn-ai" class="relative flex flex-col items-center gap-0.5 text-[#9eb3be] font-medium text-[11px] px-1 py-1 whitespace-nowrap shrink-0 cursor-pointer">
            <i class="fa-solid fa-brain text-sm"></i><span>الذكاء</span>
        </a>
    </nav>

    <script>
        var activeAcct = 'سند خاص';
        var myAccts = ['سند خاص', '88888888'];
        var verifiedPhonesMap = {};
        var contacts = [];
        var blockedIdsSet = new Set();
        var sanadGroups = [];
        var unreadByThread = {};
        var backupRecordsHistory = [];
        var translationsByMsgId = {};
        var activeReplyTarget = null;
        var inspectedFilePayload = null;
        var radioPlaying = false;
        var radioSessionSeq = 0;
        var radioStatusTimer = null;
        var isGenerating88 = false;

        var REAL_ADHAN_AUDIO_SRC = '/sanad-adhan.mp3';
        var REAL_QURAN_STREAM_SRC = 'https://stream.radiojar.com/0tpy1h0kxtzuv';
        var realPrayerData = null;
        var realLastSlotTriggered = '';

        var SANAD_FAST_FALLBACK_STREAMS = [
            { title: 'القرآن الكريم - مكة المكرمة (بث مباشر)', url: 'https://stream.radiojar.com/0tpy1h0kxtzuv' },
            { title: 'مونت كارلو الدولية - الأخبار المباشرة', url: 'https://montecarlodoualiya128k.ice.infomaniak.ch/mc-doualiya.mp3' },
            { title: 'بي بي سي عربي - البث الإخباري', url: 'https://stream.live.vc.bbcmedia.co.uk/bbc_arabic_radio' }
        ];

        function safeFetchWithTimeout(url, opts, timeoutMs) {
            var ms = timeoutMs || 4500;
            if (typeof AbortController !== 'undefined') {
                var ctrl = new AbortController();
                var timer = setTimeout(function() { ctrl.abort(); }, ms);
                var merged = Object.assign({}, opts || {}, { signal: ctrl.signal });
                return fetch(url, merged).finally(function() { clearTimeout(timer); });
            }
            return fetch(url, opts || {});
        }

        function buildSanadSharePayload() {
            var codeRef = formatCodeForDisplay(currentPeer || activeAcct || '88888888');
            var joinUrl = location.origin + '/?join=' + encodeURIComponent(codeRef || '88888888');
            var shareText =
                'سند AI (' + SYSTEM_SCIENTIFIC_NAME + ')\\n' +
                'تواصل فوري، مكالمات، راديو وذكاء اصطناعي\\n' +
                (codeRef ? ('كود / معرّف سند: ' + codeRef + '\\n') : '') +
                'رابط الانضمام: ' + joinUrl;
            return {
                title: 'سند AI - ' + SYSTEM_SCIENTIFIC_NAME,
                text: shareText,
                url: joinUrl
            };
        }

        function shareSanadWithIconAndLink() {
            var payload = buildSanadSharePayload();
            var tryNativeShareWithIcon = function() {
                if (!navigator.share) return Promise.resolve(false);
                if (typeof File === 'function' && navigator.canShare) {
                    return safeFetchWithTimeout('/icon-512.png', { cache: 'no-store' }, 2500)
                        .then(function(r) { return r.ok ? r.blob() : null; })
                        .then(function(blob) {
                            if (blob) {
                                var iconFile = new File([blob], 'sanad-ai-icon.png', { type: blob.type || 'image/png' });
                                var fileShareData = {
                                    title: payload.title,
                                    text: payload.text + '\\n' + payload.url,
                                    files: [iconFile]
                                };
                                if (navigator.canShare({ files: [iconFile] })) {
                                    return navigator.share(fileShareData).then(function() { return true; });
                                }
                            }
                            return navigator.share({
                                title: payload.title,
                                text: payload.text,
                                url: payload.url
                            }).then(function() { return true; });
                        })
                        .catch(function(err) {
                            if (err && err.name === 'AbortError') return true;
                            return navigator.share({
                                title: payload.title,
                                text: payload.text,
                                url: payload.url
                            }).then(function() { return true; }).catch(function() { return false; });
                        });
                }
                return navigator.share({
                    title: payload.title,
                    text: payload.text,
                    url: payload.url
                }).then(function() { return true; }).catch(function(err) {
                    return err && err.name === 'AbortError' ? true : false;
                });
            };

            tryNativeShareWithIcon().then(function(sharedOk) {
                if (!sharedOk) {
                    copyStringToClipboard(payload.text, 'تم نسخ رابط سند وبيانات الأيقونة للمشاركة الفورية');
                }
            });
        }

        function toggleHiddenAdminSpecialPanel(forceState) {
            var panel = document.getElementById('hidden-admin-special-panel');
            if (!panel) return;
            if (typeof forceState === 'boolean') {
                panel.classList.toggle('hidden', !forceState);
            } else {
                panel.classList.toggle('hidden');
            }
        }

        function getSanadSequenceTracks() {
            if (window.SANAD_RADIO_PLAYLIST && Array.isArray(window.SANAD_RADIO_PLAYLIST.tracks) && window.SANAD_RADIO_PLAYLIST.tracks.length) {
                return window.SANAD_RADIO_PLAYLIST.tracks.slice();
            }
            var list = [{ id: 'promo', title: 'برومو إذاعة سند AI - البث المباشر', url: SANAD_LOCAL_RADIO_URL || '/sanad-radio-promo.mp3' }];
            if (Array.isArray(SANAD_SERVER_EXTRA_TRACKS)) {
                SANAD_SERVER_EXTRA_TRACKS.forEach(function(t) {
                    if (t && t.url) list.push({ id: t.id || ('srv-' + list.length), title: t.title || ('مقطع ' + list.length), url: t.url });
                });
            }
            return list;
        }

        function parseHhMmToMins(hhmm) {
            var p = toWesternDigits(String(hhmm || '')).trim().slice(0, 5).split(':');
            if (p.length < 2) return -1;
            var h = Number(p[0]);
            var m = Number(p[1]);
            if (Number.isNaN(h) || Number.isNaN(m)) return -1;
            return (h * 60) + m;
        }

        function setRealAdhanStatus(text) {
            var el = document.getElementById('real-adhan-live-status');
            if (el) el.textContent = text;
        }

        function syncRealAdhanAutoStatus() {
            var chk = document.getElementById('real-adhan-auto-switch');
            if (chk && chk.checked) {
                setRealAdhanStatus('التقليب الآلي مفعّل: يتحول تلقائياً للقرآن قبل الأذان وللأذان عند دخول الوقت.');
                checkRealAutoSchedule();
            } else {
                setRealAdhanStatus('التقليب الآلي متوقف حالياً؛ يمكنك التشغيل اليدوي في أي وقت.');
            }
        }

        function stopDevotionalAudio() {
            var devAud = document.getElementById('devotional-audio-el');
            if (devAud) {
                try {
                    devAud.pause();
                    devAud.loop = false;
                } catch (e) {}
            }
        }

        function triggerRealQuranNow(statusMsg) {
            if (radioPlaying && typeof stopRadioOnly === 'function') {
                radioPlaying = false;
                stopRadioOnly();
                syncRadioUi();
                setRadioBoxMessage('تم إيقاف البث الإذاعي مؤقتاً لتشغيل القرآن الكريم.');
            }
            var devAud = document.getElementById('devotional-audio-el') || document.getElementById('radio-audio-el');
            setRealAdhanStatus(statusMsg || 'بث القرآن الكريم الحقيقي قيد التشغيل...');
            if (devAud && REAL_QURAN_STREAM_SRC) {
                devAud.muted = false;
                devAud.volume = 1.0;
                devAud.src = REAL_QURAN_STREAM_SRC;
                devAud.load();
                devAud.play().then(function() {
                    setRealAdhanStatus((statusMsg || 'بث القرآن الكريم الحقيقي') + ' - يعمل الآن');
                }).catch(function() {
                    setRealAdhanStatus('اضغط مرة أخرى على زر «قرآن حقيقي الآن» لتأكيد الصوت في المتصفح.');
                });
            }
        }

        function triggerRealAdhanNow(prayerLabel) {
            if (radioPlaying && typeof stopRadioOnly === 'function') {
                radioPlaying = false;
                stopRadioOnly();
                syncRadioUi();
                setRadioBoxMessage('تم إيقاف البث الإذاعي مؤقتاً لرفع الأذان.');
            }
            var devAud = document.getElementById('devotional-audio-el') || document.getElementById('radio-audio-el');
            setRealAdhanStatus('الله أكبر • الأذان الحقيقي: ' + (prayerLabel || 'وقت الصلاة'));
            if (devAud && REAL_ADHAN_AUDIO_SRC) {
                devAud.muted = false;
                devAud.volume = 1.0;
                devAud.src = REAL_ADHAN_AUDIO_SRC;
                devAud.load();
                devAud.play().catch(function() {
                    triggerRealQuranNow('تم التحويل السريع إلى بث القرآن الكريم المباشر من مكة المكرمة.');
                });
            }
        }

        function loadRealPrayerSchedule() {
            var sel = document.getElementById('real-adhan-city-select');
            var badge = document.getElementById('real-adhan-city-badge');
            var box = document.getElementById('real-prayer-times-box');
            if (!sel) return;

            var parts = sel.value.split('|');
            var coords = (parts[0] || '12.7855,45.0187').split(',');
            var method = parts[1] || '4';
            var cityTitle = parts[2] || 'عدن';
            if (badge) badge.textContent = cityTitle;

            var url = 'https://api.aladhan.com/v1/timings?latitude=' + encodeURIComponent(coords[0]) +
                      '&longitude=' + encodeURIComponent(coords[1]) + '&method=' + encodeURIComponent(method);

            safeFetchWithTimeout(url, {}, 5000)
                .then(function(r) { return r.json(); })
                .then(function(res) {
                    var d = res && res.data ? res.data : null;
                    var t = d && d.timings ? d.timings : null;
                    if (!t) return;

                    var isFriday = (new Date().getDay() === 5);
                    var hijriMonth = (d.date && d.date.hijri && d.date.hijri.month && d.date.hijri.month.number) || 0;

                    realPrayerData = {
                        Fajr: String(t.Fajr || '').slice(0, 5),
                        Dhuhr: String(t.Dhuhr || '').slice(0, 5),
                        Asr: String(t.Asr || '').slice(0, 5),
                        Maghrib: String(t.Maghrib || '').slice(0, 5),
                        Isha: String(t.Isha || '').slice(0, 5),
                        Lastthird: String(t.Lastthird || '').slice(0, 5),
                        isFriday: isFriday,
                        isRamadan: (hijriMonth === 9)
                    };

                    if (box) {
                        var dhuhrName = isFriday ? 'الجمعة' : 'الظهر';
                        box.innerHTML =
                            '<div>الفجر: <b class="text-[#8fd8c7]">' + toWesternDigits(realPrayerData.Fajr) + '</b></div>' +
                            '<div>' + dhuhrName + ': <b class="text-[#8fd8c7]">' + toWesternDigits(realPrayerData.Dhuhr) + '</b></div>' +
                            '<div>العصر: <b class="text-[#8fd8c7]">' + toWesternDigits(realPrayerData.Asr) + '</b></div>' +
                            '<div>المغرب' + (realPrayerData.isRamadan ? ' (إفطار رمضان)' : '') + ': <b class="text-[#8fd8c7]">' + toWesternDigits(realPrayerData.Maghrib) + '</b></div>' +
                            '<div>العشاء: <b class="text-[#8fd8c7]">' + toWesternDigits(realPrayerData.Isha) + '</b></div>' +
                            '<div>التهجد: <b class="text-[#7ad7be]">' + toWesternDigits(realPrayerData.Lastthird) + '</b></div>';
                    }
                    checkRealAutoSchedule();
                })
                .catch(function() {
                    if (box) box.innerHTML = '<div class="col-span-2 text-[#e0bd78]">تعذر جلب المواقيت الآن؛ سيعاد المحاولة تلقائياً.</div>';
                });
        }

        function checkRealAutoSchedule() {
            var chk = document.getElementById('real-adhan-auto-switch');
            if (!chk || !chk.checked || !realPrayerData) return;

            var now = new Date();
            var nowMins = now.getHours() * 60 + now.getMinutes();
            var dayStamp = now.getFullYear() + '-' + (now.getMonth() + 1) + '-' + now.getDate();

            var list = [
                { key: 'Fajr', label: 'الفجر', mins: parseHhMmToMins(realPrayerData.Fajr) },
                { key: 'Dhuhr', label: realPrayerData.isFriday ? 'الجمعة' : 'الظهر', mins: parseHhMmToMins(realPrayerData.Dhuhr) },
                { key: 'Asr', label: 'العصر', mins: parseHhMmToMins(realPrayerData.Asr) },
                { key: 'Maghrib', label: realPrayerData.isRamadan ? 'المغرب (إفطار رمضان)' : 'المغرب', mins: parseHhMmToMins(realPrayerData.Maghrib) },
                { key: 'Isha', label: 'العشاء', mins: parseHhMmToMins(realPrayerData.Isha) }
            ];

            for (var i = 0; i < list.length; i++) {
                var item = list[i];
                if (item.mins < 0) continue;

                if (nowMins === item.mins) {
                    var adhanSlot = dayStamp + '-adhan-' + item.key;
                    if (realLastSlotTriggered !== adhanSlot) {
                        realLastSlotTriggered = adhanSlot;
                        triggerRealAdhanNow(item.label);
                    }
                    return;
                }

                if (nowMins === item.mins - 5) {
                    var preSlot = dayStamp + '-pre-' + item.key;
                    if (realLastSlotTriggered !== preSlot) {
                        realLastSlotTriggered = preSlot;
                        triggerRealQuranNow('قبل أذان ' + item.label + ' بـ 5 دقائق • تلاوة قرآنية حقيقية');
                    }
                    return;
                }
            }

            var tahMins = parseHhMmToMins(realPrayerData.Lastthird);
            if (tahMins >= 0 && nowMins === tahMins) {
                var tahSlot = dayStamp + '-tahajjud';
                if (realLastSlotTriggered !== tahSlot) {
                    realLastSlotTriggered = tahSlot;
                    triggerRealQuranNow('وقت التهجد (الثلث الأخير من الليل) • بث قرآن حقيقي');
                }
            }
        }

        var currentPeer = '';
        var onlinePeers = new Set();
        var acctThreads = {};
        var seenEventIds = new Set();
        var lastGeneratedCode = '';
        var toastPeerId = null;
        var toastTimer = null;
        var copyToastTimer = null;
        var callDurationTimer = null;
        var callSeconds = 0;
        var pendingDeleteMsgId = null;
        var ws = null;
        var reconnectTimer = null;
        var pollInFlight = false;
        var lastSyncCursor = 0;

        var mediaRecorderInstance = null;
        var audioRecordChunks = [];
        var audioRecordStream = null;
        var voiceRecInterval = null;
        var voiceRecSeconds = 0;
        var voiceRecordCancelled = false;

        var pc = null;
        var localStream = null;
        var pendingOfferData = null;
        var pendingIceCandidates = [];
        var activeCallPeerId = null;
        var activeCallMode = 'audio';
        var micMuted = false;

        var ICE_SERVERS = {
            iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' }
            ]
        };

        function cleanIdValue(val) {
            return toWesternDigits(String(val === undefined || val === null ? '' : val)).trim();
        }
        function normalizeStr(v) { return toWesternDigits(v).trim().toLowerCase(); }
        function digitsOnlyKey(v) { return toWesternDigits(String(v || '')).replace(/[^0-9]/g, ''); }

        function resolveContactName(rawId) {
            var clean = cleanIdValue(rawId);
            if (!clean) return '';
            if (isSpecialPrivateRangeClient(clean)) return sanadUiLang === 'en' ? 'Sanad Private' : 'سند خاص';
            var exact = contacts.find(function(c) { return normalizeStr(c.id) === normalizeStr(clean); });
            if (exact && exact.name) return isSpecialPrivateRangeClient(exact.id) ? (sanadUiLang === 'en' ? 'Sanad Private' : 'سند خاص') : exact.name;
            var dKey = digitsOnlyKey(clean);
            if (dKey.length >= 6) {
                var byDigits = contacts.find(function(c) {
                    var cd = digitsOnlyKey(c.id);
                    return cd && (cd === dKey || cd.endsWith(dKey) || dKey.endsWith(cd));
                });
                if (byDigits && byDigits.name) return isSpecialPrivateRangeClient(byDigits.id) ? (sanadUiLang === 'en' ? 'Sanad Private' : 'سند خاص') : byDigits.name;
            }
            return formatCodeForDisplay(clean);
        }

        function formatTimeShort(ts) {
            try {
                var d = ts ? new Date(ts) : new Date();
                return toWesternDigits(String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'));
            } catch (e) { return ''; }
        }
        function formatSecondsTimer(sec) {
            var s = Math.max(0, Number(sec) || 0);
            return toWesternDigits(String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'));
        }

        function copyStringToClipboard(text, customLabel) {
            var str = String(text || '');
            if (str && !isSpecialPrivateRangeClient(str) && navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(str).catch(function() {});
            }
            var t = document.getElementById('copy-toast-banner');
            if (t) {
                t.textContent = customLabel || 'تم التنفيذ بنجاح';
                t.classList.remove('hidden');
                clearTimeout(copyToastTimer);
                copyToastTimer = setTimeout(function() { t.classList.add('hidden'); }, 2600);
            }
        }

        function triggerSeamlessFileDelivery(blob, fileName, titleText) {
            try {
                var url = URL.createObjectURL(blob);
                var a = document.createElement('a');
                a.href = url;
                a.download = fileName;
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                setTimeout(function() { URL.revokeObjectURL(url); }, 1500);
            } catch (e) {}
        }

        // ====================================================================
        // إرسال سريع للملفات داخل المحادثة عبر سيرفر سند (PDF / نصوص / صور / صوت)
        // ====================================================================
        function formatBytesFast(bytes) {
            var b = Number(bytes) || 0;
            if (b < 1024) return toWesternDigits(b) + ' B';
            if (b < 1024 * 1024) return toWesternDigits((b / 1024).toFixed(1)) + ' KB';
            return toWesternDigits((b / (1024 * 1024)).toFixed(2)) + ' MB';
        }

        function clearInspectedFile() {
            inspectedFilePayload = null;
            var box = document.getElementById('onpage-file-inspector');
            var inp = document.getElementById('attach-file');
            if (box) box.classList.add('hidden');
            if (inp) inp.value = '';
        }

        function uploadAndDeliverChatFile(file) {
            if (!file) return;
            if (!currentPeer) {
                clearInspectedFile();
                return copyStringToClipboard('', 'اختر أو أدخل كوداً أو رقماً في الأعلى أولاً');
            }
            if (isPeerBlocked(currentPeer)) {
                clearInspectedFile();
                return copyStringToClipboard('', 'هذا الطرف محظور');
            }
            var maxBytes = 10 * 1024 * 1024;
            if (!file.size || file.size > maxBytes) {
                clearInspectedFile();
                return copyStringToClipboard('', 'حجم الملف يتجاوز الحد المسموح (10 ميجابايت)');
            }

            var box = document.getElementById('onpage-file-inspector');
            var nameEl = document.getElementById('insp-file-name');
            var metaEl = document.getElementById('insp-file-meta');
            var sendBtn = document.getElementById('insp-send-btn');

            if (box) box.classList.remove('hidden');
            if (nameEl) nameEl.textContent = file.name || 'ملف';
            if (metaEl) metaEl.textContent = formatBytesFast(file.size) + ' • جاري الرفع...';
            if (sendBtn) sendBtn.disabled = true;

            var reader = new FileReader();
            reader.onload = function() {
                var base64Payload = String(reader.result || '');
                safeFetchWithTimeout('/api/files/upload', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        fileName: file.name,
                        mimeType: file.type || 'application/octet-stream',
                        base64Data: base64Payload
                    })
                }, 12000)
                .then(function(r) { return r.json(); })
                .then(function(upRes) {
                    if (!upRes || !upRes.ok || !upRes.url) {
                        clearInspectedFile();
                        return copyStringToClipboard('', (upRes && upRes.message) || 'تعذر رفع الملف إلى السيرفر');
                    }
                    var isImg = /^image\\//i.test(upRes.mimeType || file.type || '');
                    var isAud = /^audio\\//i.test(upRes.mimeType || file.type || '');
                    inspectedFilePayload = {
                        kind: isImg ? 'image' : (isAud ? 'audio' : 'file'),
                        fileName: upRes.fileName || file.name,
                        mimeType: upRes.mimeType || file.type || 'application/octet-stream',
                        size: upRes.size || file.size,
                        sha256: upRes.sha256 || '',
                        digestShort: upRes.digestShort || '',
                        url: upRes.url,
                        downloadUrl: upRes.downloadUrl || (upRes.url + '?download=1'),
                        textPreview: upRes.textPreview || '',
                        inlineDataUrl: isImg ? base64Payload : ''
                    };
                    if (metaEl) metaEl.textContent = formatBytesFast(inspectedFilePayload.size) + ' • جاهز';
                    if (sendBtn) sendBtn.disabled = false;
                    sendInspectedFileNow();
                })
                .catch(function() {
                    clearInspectedFile();
                    copyStringToClipboard('', 'تعذر الاتصال بالسيرفر لرفع الملف');
                });
            };
            reader.onerror = function() {
                clearInspectedFile();
                copyStringToClipboard('', 'تعذر قراءة الملف');
            };
            reader.readAsDataURL(file);
        }

        function onFilePicked(ev) {
            var file = ev && ev.target && ev.target.files && ev.target.files[0];
            if (!file) return;
            uploadAndDeliverChatFile(file);
        }

        function sendInspectedFileNow() {
            if (!inspectedFilePayload || !currentPeer) return;
            if (isPeerBlocked(currentPeer)) return copyStringToClipboard('', 'هذا الطرف محظور');

            var p = inspectedFilePayload;
            var replySnapshot = activeReplyTarget ? Object.assign({}, activeReplyTarget) : null;
            clearReplyTarget();

            var msgObj = {
                id: 'f-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                from: 'me',
                senderName: activeAcct,
                kind: p.kind,
                fileName: p.fileName,
                mimeType: p.mimeType,
                fileSize: p.size,
                fileDigest: p.digestShort,
                text: p.textPreview || (p.kind === 'image' ? '' : p.fileName),
                mediaUrl: p.url,
                downloadUrl: p.downloadUrl,
                inlineDataUrl: p.inlineDataUrl || '',
                replyTo: replySnapshot,
                sentAt: formatTimeShort(),
                receipt: isPeerOnline(currentPeer) ? 'delivered' : 'sent'
            };

            ensureThreadEntry(activeAcct, currentPeer).push(msgObj);
            persistState();
            renderMsgs();
            clearInspectedFile();

            var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
            var targets = grp ? grp.members.filter(function(x) { return normalizeStr(x) !== normalizeStr(activeAcct); }) : [currentPeer];
            targets.forEach(function(t) {
                sendPacketWithFallback({
                    type: 'chat_message',
                    eventId: 'fmsg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: activeAcct,
                    senderName: activeAcct,
                    to: cleanIdValue(t),
                    groupId: grp ? grp.id : null,
                    msg: {
                        id: msgObj.id,
                        from: 'me',
                        senderName: msgObj.senderName,
                        kind: msgObj.kind,
                        fileName: msgObj.fileName,
                        mimeType: msgObj.mimeType,
                        fileSize: msgObj.fileSize,
                        fileDigest: msgObj.fileDigest,
                        text: msgObj.text,
                        mediaUrl: msgObj.mediaUrl,
                        downloadUrl: msgObj.downloadUrl,
                        replyTo: msgObj.replyTo,
                        sentAt: msgObj.sentAt,
                        receipt: 'delivered'
                    }
                });
            });

            copyStringToClipboard('', 'تم إرسال الملف في المحادثة فوراً');
        }

        function activateSilentSpecialCode() {
            var numEl = document.getElementById('silent-special-num-input');
            var codeEl = document.getElementById('silent-special-code-input');
            var numVal = cleanIdValue(numEl ? numEl.value : '');
            var rawCodeVal = cleanIdValue(codeEl ? codeEl.value : '');
            var numDigits = numVal.replace(/\D/g, '');
            var nNum = numDigits ? Number(numDigits) : NaN;
            var isRange1To100 = !Number.isNaN(nNum) && nNum >= 1 && nNum <= 100 && numDigits.length <= 3;
            var effectiveCode = rawCodeVal || (isRange1To100 ? RANGE_1_100_SHARED_CODE : '');

            if (!effectiveCode && !numVal) {
                return copyStringToClipboard('', 'أدخل الرقم والكود التعريفي');
            }

            var deviceHint = navigator.userAgent || '';
            safeFetchWithTimeout('/api/codes/assign-special', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    targetNumber: numVal,
                    specialCode: effectiveCode,
                    ownerAcct: activeAcct,
                    deviceHint: deviceHint
                })
            }, 5000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (!data || !data.ok) {
                    return copyStringToClipboard('', (data && data.message) || 'تعذر الربط الصامت');
                }
                var labelId = 'سند خاص';
                if (myAccts.indexOf(labelId) === -1) myAccts.unshift(labelId);
                activeAcct = labelId;
                if (numVal) {
                    var exists = contacts.some(function(c) { return normalizeStr(c.id) === normalizeStr(numVal); });
                    if (!exists) contacts.unshift({ name: 'سند خاص', id: numVal });
                    currentPeer = numVal;
                }
                if (numEl) numEl.value = '';
                if (codeEl) codeEl.value = '';
                persistState();
                renderAccts();
                renderActiveHeaderAcct();
                renderPresence();
                renderQuickChips();
                renderPeerHeader();
                renderMsgs();
                syncPresenceNow();
                copyStringToClipboard('', 'تم الربط الآلي بصمت');
            })
            .catch(function() {
                copyStringToClipboard('', 'تعذر الاتصال بالخادم');
            });
        }

        function quickAutoCallCode() {
            var target = currentPeer || (contacts.length ? contacts[0].id : '');
            if (!target) return copyStringToClipboard('', 'اختر أو أدخل كوداً أو رقماً للاتصال الآلي السريع');
            launchCall('audio', target);
        }

        function sendAutoInviteToColleague() {
            var phEl = document.getElementById('invite-target-phone');
            var phoneVal = cleanIdValue(phEl ? phEl.value : '');
            var autoCode = '88' + String(Math.floor(100000 + Math.random() * 900000));
            var joinUrl = location.origin + '/?join=' + encodeURIComponent(autoCode);

            safeFetchWithTimeout('/api/invites/dispatch', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    phone: phoneVal,
                    channel: 'auto',
                    inviteCode: autoCode,
                    joinUrl: joinUrl,
                    deviceFingerprint: navigator.userAgent || ''
                })
            }, 5000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                var box = document.getElementById('invite-result-box');
                var shareTxt = (data && data.shareText)
                    ? data.shareText
                    : ('الكود: ' + autoCode + '\\nالرابط: ' + joinUrl + '\\nافتح تطبيق المراسلة المتاح لديك أو البرنامج المتوفر فيه الرقم لاستلام الرسالة أو إرسال الرقم.');
                if (box) {
                    box.classList.remove('hidden');
                    box.innerHTML =
                        '<div>الكود التلقائي: <b class="font-mono text-[#7ad7be]">' + escapeHtml(autoCode) + '</b></div>' +
                        '<div class="truncate">الرابط: <span class="font-mono text-[#8fd8c7]">' + escapeHtml(joinUrl) + '</span></div>' +
                        '<div class="text-[11px] text-[#c7d8e0]">افتح تطبيق المراسلة المتاح لديك أو البرنامج الذي يتوفر فيه الرقم/الحساب لاستلام الرسالة أو إرسال الرقم.</div>' +
                        '<div class="flex gap-1.5 flex-wrap pt-1">' +
                        '<button type="button" onclick="shareSanadWithIconAndLink()" class="bg-[#237a69] text-white px-2.5 py-1 rounded-lg font-semibold">مشاركة مع الأيقونة</button>' +
                        '<button type="button" onclick="copyStringToClipboard(\\'' + escapeJsSingle(shareTxt) + '\\', \\'تم نسخ رسالة التوجيه والرابط والكود\\')" class="bg-[#1d5b69] text-white px-2.5 py-1 rounded-lg font-semibold">نسخ الرسالة والرابط والكود</button>' +
                        '</div>';
                }
                copyStringToClipboard('', 'تم تجهيز الرابط والكود والتوجيه العام');
            })
            .catch(function() {
                copyStringToClipboard('', 'تعذر تجهيز الدعوة حالياً');
            });
        }

        function refreshWeatherAndMarine() {
            var sel = document.getElementById('marine-spot-select');
            var badge = document.getElementById('marine-city-badge');
            var box = document.getElementById('marine-summary-box');
            if (!sel || !box) return;
            var parts = sel.value.split('|');
            var coords = (parts[0] || '12.5833,43.3333').split(',');
            var lat = coords[0];
            var lon = coords[1];
            var spotLabel = parts[1] || 'مضيق باب المندب';
            if (badge) badge.textContent = spotLabel;
            box.innerHTML = '<div>جاري تحديث قراءة الأقمار الصناعية والطقس والرياح وحركة المد والموج...</div>';

            var weatherUrl = 'https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(lat) + '&longitude=' + encodeURIComponent(lon) + '&current=temperature_2m,wind_speed_10m,wind_direction_10m';
            var marineUrl = 'https://marine-api.open-meteo.com/v1/marine?latitude=' + encodeURIComponent(lat) + '&longitude=' + encodeURIComponent(lon) + '&current=wave_height,swell_wave_height,wind_wave_direction';

            Promise.all([
                safeFetchWithTimeout(weatherUrl, {}, 5000).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; }),
                safeFetchWithTimeout(marineUrl, {}, 5000).then(function(r) { return r.ok ? r.json() : null; }).catch(function() { return null; })
            ]).then(function(resArr) {
                var wData = resArr[0] && resArr[0].current ? resArr[0].current : null;
                var mData = resArr[1] && resArr[1].current ? resArr[1].current : null;
                var tempTxt = wData && typeof wData.temperature_2m === 'number' ? (toWesternDigits(wData.temperature_2m) + '°C') : 'معتدل';
                var windTxt = wData && typeof wData.wind_speed_10m === 'number' ? (toWesternDigits(wData.wind_speed_10m) + ' كم/س') : 'خفيفة إلى معتدلة';
                var waveTxt = mData && typeof mData.wave_height === 'number' ? (toWesternDigits(mData.wave_height) + ' م') : 'هادئ إلى خفيف';
                var tidePhase = (new Date().getHours() % 12 < 6) ? 'اتجاه نحو المد' : 'اتجاه نحو الجزر';

                box.innerHTML =
                    '<div>• <b>الطقس والحرارة (رصد فضائي):</b> ' + escapeHtml(tempTxt) + '</div>' +
                    '<div>• <b>سرعة الرياح:</b> ' + escapeHtml(windTxt) + '</div>' +
                    '<div>• <b>الموج والمد والجزر:</b> ارتفاع الموج ' + escapeHtml(waveTxt) + ' • ' + escapeHtml(tidePhase) + '</div>';
            });
        }

        function setReplyTarget(msgId) {
            var list = getThreadMap()[currentPeer] || [];
            var m = list.find(function(item) { return item && item.id === msgId; });
            if (!m) return;
            var author = m.from === 'me' ? (sanadUiLang === 'en' ? 'You' : 'أنت') : (resolveContactName(m.senderName || currentPeer) || currentPeer);
            var snippet = m.text ? String(m.text).slice(0, 90) : (m.kind === 'audio' ? (sanadUiLang === 'en' ? 'Voice message' : 'رسالة صوتية') : (m.fileName || 'مرفق'));
            activeReplyTarget = { id: m.id, author: author, snippet: snippet };
            var bar = document.getElementById('reply-preview-bar');
            var aEl = document.getElementById('reply-preview-author');
            var tEl = document.getElementById('reply-preview-text');
            if (aEl) aEl.textContent = (sanadUiLang === 'en' ? 'Reply to ' : 'رد على ') + author;
            if (tEl) tEl.textContent = snippet;
            if (bar) bar.classList.remove('hidden');
            var inp = document.getElementById('msg-box-input');
            if (inp) inp.focus();
        }

        function clearReplyTarget() {
            activeReplyTarget = null;
            var bar = document.getElementById('reply-preview-bar');
            if (bar) bar.classList.add('hidden');
        }

        function translateChatMessage(msgId) {
            var list = getThreadMap()[currentPeer] || [];
            var m = list.find(function(item) { return item && item.id === msgId && item.text; });
            if (!m || !m.text) return;
            var isArabic = /[\\u0600-\\u06FF]/.test(m.text);
            var targetLang = isArabic ? 'en' : 'ar';
            translationsByMsgId[msgId] = targetLang === 'en' ? 'Translating to English...' : 'جاري الترجمة إلى العربية...';
            renderMsgs();

            safeFetchWithTimeout('/api/ai/translate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ text: m.text, targetLang: targetLang })
            }, 6000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                translationsByMsgId[msgId] = (data && data.translated) ? data.translated : m.text;
                renderMsgs();
            })
            .catch(function() {
                translationsByMsgId[msgId] = m.text;
                renderMsgs();
            });
        }

        function polishComposerEnglish() {
            var inp = document.getElementById('msg-box-input');
            if (!inp || !inp.value.trim()) return copyStringToClipboard('', sanadUiLang === 'en' ? 'Enter English text to polish' : 'اكتب نصاً إنجليزياً لتحسين صياغته');
            var rawText = inp.value.trim();
            copyStringToClipboard('', 'Improving English phrasing...');
            safeFetchWithTimeout('/api/ai/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: rawText, mode: 'polish_en' })
            }, 6000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                if (data && data.reply) {
                    inp.value = data.reply;
                    autoResizeComposer(inp);
                    copyStringToClipboard('', 'English phrasing improved');
                }
            })
            .catch(function() {});
        }

        function getSelectedRadioInfo() {
            var sel = document.getElementById('radio-station-select');
            var raw = sel ? sel.value : 'sanad_main|إذاعة سند AI المباشرة|LOCAL_SANAD|sanad';
            var parts = raw.split('|');
            var urlVal = parts[2] || '';
            if ((parts[0] || '') === 'sanad_main' && SANAD_LOCAL_RADIO_URL) {
                urlVal = SANAD_LOCAL_RADIO_URL;
            }
            return {
                id: parts[0] || 'sanad_main',
                name: parts[1] || 'إذاعة سند AI المباشرة',
                url: urlVal,
                category: parts[3] || 'sanad'
            };
        }

        function setRadioBoxMessage(msg) {
            var hostBox = document.getElementById('radio-ai-host-box');
            if (hostBox) hostBox.textContent = msg;
        }

        function stopRadioOnly() {
            radioSessionSeq += 1;
            clearTimeout(radioStatusTimer);
            radioStatusTimer = null;

            var aud = document.getElementById('radio-audio-el');
            if (aud) {
                aud.onerror = null;
                aud.onstalled = null;
                aud.onplaying = null;
                aud.onended = null;
                try {
                    aud.pause();
                    aud.loop = false;
                } catch (e) {}
            }
            var vid = document.getElementById('radio-mp4-el');
            if (vid) {
                vid.onerror = null;
                vid.onplaying = null;
                vid.onended = null;
                try {
                    vid.pause();
                    vid.loop = false;
                } catch (e) {}
            }
        }

        function stopAllRadioPlayback() {
            stopRadioOnly();
            stopDevotionalAudio();
        }

        function syncRadioUi() {
            var badge = document.getElementById('radio-state-badge');
            var btn = document.getElementById('radio-toggle-btn');
            var isEn = (sanadUiLang === 'en');
            if (badge) {
                badge.textContent = radioPlaying ? (isEn ? 'Live' : 'يعمل الآن') : (isEn ? 'Stopped' : 'متوقف');
                badge.className = radioPlaying
                    ? 'text-[10px] font-mono bg-[#1a3833] calm-sage-text border border-[#2c5c53] px-2.5 py-0.5 rounded-full'
                    : 'text-[10px] font-mono bg-[#1e2f3a] text-[#c7d8e0] border border-[#2d4352] px-2.5 py-0.5 rounded-full';
            }
            if (btn) {
                btn.innerHTML = radioPlaying
                    ? ('<i class="fa-solid fa-stop ml-1"></i>' + (isEn ? 'Stop Radio' : 'إيقاف الراديو'))
                    : ('<i class="fa-solid fa-play ml-1"></i>' + (isEn ? 'Play Radio' : 'تشغيل الراديو'));
                btn.className = radioPlaying
                    ? 'bg-[#8b3a44] hover:bg-[#9e434e] text-white px-4 py-2 rounded-xl font-semibold'
                    : 'bg-[#237a69] hover:bg-[#2a8f7b] text-white px-4 py-2 rounded-xl font-semibold';
            }
        }

        function playSmartFallbackLiveStream(sessionId, fallbackIdx) {
            if (!radioPlaying || sessionId !== radioSessionSeq) return;
            var idx = (fallbackIdx || 0) % SANAD_FAST_FALLBACK_STREAMS.length;
            var streamItem = SANAD_FAST_FALLBACK_STREAMS[idx];
            var aud = document.getElementById('radio-audio-el');
            if (!aud || !streamItem) return;

            setRadioBoxMessage('إذاعة سند AI • الربط الذكي المباشر: ' + streamItem.title);
            aud.loop = false;
            aud.onplaying = function() {
                clearTimeout(radioStatusTimer);
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                setRadioBoxMessage('على الهواء الآن (بث ذكي متواصل): ' + streamItem.title);
            };
            aud.onerror = function() {
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                if (idx + 1 < SANAD_FAST_FALLBACK_STREAMS.length) {
                    playSmartFallbackLiveStream(sessionId, idx + 1);
                } else {
                    setRadioBoxMessage('تعذر الوصول إلى خوادم البث الصوتي المباشر حالياً من هذه الشبكة.');
                }
            };
            try {
                aud.pause();
                aud.muted = false;
                aud.volume = 1.0;
                aud.src = streamItem.url;
                aud.load();
                var p = aud.play();
                if (p && typeof p.catch === 'function') {
                    p.catch(function() {
                        if (!radioPlaying || sessionId !== radioSessionSeq) return;
                        if (idx + 1 < SANAD_FAST_FALLBACK_STREAMS.length) {
                            playSmartFallbackLiveStream(sessionId, idx + 1);
                        } else {
                            setRadioBoxMessage('تم تفعيل وضع الراديو؛ اضغط على الزر لتأكيد تشغيل الصوت في المتصفح.');
                        }
                    });
                }
            } catch (e) {}
        }

        function playSanadSequenceFromIndex(tracks, idx, sessionId, failedCount) {
            if (!radioPlaying || sessionId !== radioSessionSeq) return;
            if (!Array.isArray(tracks) || !tracks.length || (failedCount || 0) >= tracks.length) {
                playSmartFallbackLiveStream(sessionId, 0);
                return;
            }
            var safeIdx = ((idx % tracks.length) + tracks.length) % tracks.length;
            var tr = tracks[safeIdx];
            if (!tr || !tr.url) {
                playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, (failedCount || 0) + 1);
                return;
            }

            var isMp4 = /\\.mp4(\\?.*)?$/i.test(tr.url);
            var player = isMp4 ? (document.getElementById('radio-mp4-el') || document.getElementById('radio-audio-el')) : document.getElementById('radio-audio-el');
            if (!player) return;

            var labelPrefix = 'إذاعة سند AI (' + toWesternDigits(safeIdx + 1) + '/' + toWesternDigits(tracks.length) + ') • ' + tr.title;
            setRadioBoxMessage(labelPrefix + ' - جاري البث...');

            clearTimeout(radioStatusTimer);
            radioStatusTimer = setTimeout(function() {
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                if (player.paused && player.readyState < 2) {
                    playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, (failedCount || 0) + 1);
                }
            }, 6000);

            player.loop = false;
            player.onplaying = function() {
                clearTimeout(radioStatusTimer);
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                setRadioBoxMessage(labelPrefix + ' - بث متواصل الآن');
            };
            player.onended = function() {
                clearTimeout(radioStatusTimer);
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, 0);
            };
            player.onerror = function() {
                clearTimeout(radioStatusTimer);
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, (failedCount || 0) + 1);
            };

            try {
                player.pause();
                player.muted = false;
                player.volume = 1.0;
                player.src = tr.url;
                player.load();
                var p = player.play();
                if (p && typeof p.catch === 'function') {
                    p.catch(function() {
                        clearTimeout(radioStatusTimer);
                        if (!radioPlaying || sessionId !== radioSessionSeq) return;
                        playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, (failedCount || 0) + 1);
                    });
                }
            } catch (e) {
                playSanadSequenceFromIndex(tracks, safeIdx + 1, sessionId, (failedCount || 0) + 1);
            }
        }

        function applyRadioAudioSource(info) {
            stopDevotionalAudio();
            stopRadioOnly();
            var sessionId = radioSessionSeq;
            if (!info || !radioPlaying) return;

            if (info.id === 'sanad_main') {
                var tracks = getSanadSequenceTracks();
                playSanadSequenceFromIndex(tracks, 0, sessionId, 0);
                return;
            }

            var aud = document.getElementById('radio-audio-el');
            setRadioBoxMessage('جاري الاتصال الفوري بالقناة: «' + info.name + '»...');
            radioStatusTimer = setTimeout(function() {
                if (!radioPlaying || sessionId !== radioSessionSeq) return;
                if (aud && aud.paused) {
                    setRadioBoxMessage('«' + info.name + '» • جاري التحويل التلقائي لأقرب بث نشط...');
                    playSmartFallbackLiveStream(sessionId, 0);
                }
            }, 6000);

            if (aud && info.url) {
                aud.loop = false;
                aud.onplaying = function() {
                    clearTimeout(radioStatusTimer);
                    if (!radioPlaying || sessionId !== radioSessionSeq) return;
                    setRadioBoxMessage('على الهواء الآن: «' + info.name + '»');
                };
                aud.onerror = function() {
                    clearTimeout(radioStatusTimer);
                    if (!radioPlaying || sessionId !== radioSessionSeq) return;
                    playSmartFallbackLiveStream(sessionId, 0);
                };
                try {
                    aud.pause();
                    aud.muted = false;
                    aud.volume = 1.0;
                    aud.src = info.url;
                    aud.load();
                    var p2 = aud.play();
                    if (p2 && typeof p2.catch === 'function') {
                        p2.catch(function() {
                            clearTimeout(radioStatusTimer);
                            if (!radioPlaying || sessionId !== radioSessionSeq) return;
                            playSmartFallbackLiveStream(sessionId, 0);
                        });
                    }
                } catch (e) {
                    playSmartFallbackLiveStream(sessionId, 0);
                }
            }
        }

        function toggleSanadRadioFm() {
            var info = getSelectedRadioInfo();
            if (radioPlaying) {
                radioPlaying = false;
                stopAllRadioPlayback();
                syncRadioUi();
                setRadioBoxMessage('الراديو في وضع الاستعداد الفوري - اضغط «تشغيل الراديو» لبدء البث الذكي مباشرة.');
                copyStringToClipboard('', 'تم إيقاف الراديو');
                return;
            }
            radioPlaying = true;
            syncRadioUi();
            setRadioBoxMessage('جاري تشغيل «' + info.name + '»...');
            copyStringToClipboard('', 'جاري تشغيل الراديو...');
            applyRadioAudioSource(info);
        }

        function onRadioStationChanged() {
            var info = getSelectedRadioInfo();
            if (!radioPlaying) return;
            applyRadioAudioSource(info);
        }

        function computeBackupCounts(snapshotObj) {
            var snap = snapshotObj || {};
            var cList = Array.isArray(snap.contacts) ? snap.contacts : [];
            var aList = Array.isArray(snap.myAccts) ? snap.myAccts : [];
            var gList = Array.isArray(snap.sanadGroups) ? snap.sanadGroups : [];
            var bList = Array.isArray(snap.blockedIds) ? snap.blockedIds : [];
            var msgTotal = 0;
            var threadsObj = snap.acctThreads || {};
            Object.keys(threadsObj).forEach(function(acctKey) {
                var tMap = threadsObj[acctKey] || {};
                Object.keys(tMap).forEach(function(peerKey) {
                    var arr = Array.isArray(tMap[peerKey]) ? tMap[peerKey] : [];
                    msgTotal += arr.filter(function(m) { return m && !m.deleted; }).length;
                });
            });
            return {
                contacts: cList.length,
                accounts: aList.length,
                messages: msgTotal,
                groups: gList.length,
                blocked: bList.length
            };
        }

        function buildCurrentBackupPayload() {
            persistState();
            var payload = {
                app: 'Sanad AI',
                systemName: SYSTEM_SCIENTIFIC_NAME,
                version: CLIENT_APP_VERSION,
                exportedAt: new Date().toISOString(),
                activeAcct: activeAcct,
                myAccts: myAccts.slice(),
                verifiedPhones: Object.assign({}, verifiedPhonesMap),
                contacts: contacts.slice(),
                blockedIds: Array.from(blockedIdsSet),
                sanadGroups: sanadGroups.slice(),
                acctThreads: JSON.parse(JSON.stringify(acctThreads || {}))
            };
            payload.counts = computeBackupCounts(payload);
            return payload;
        }

        function recordBackupInHistory(sourceLabel, payloadObj) {
            var counts = payloadObj.counts || computeBackupCounts(payloadObj);
            var rec = {
                id: 'bk-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                createdAt: new Date().toLocaleString('ar'),
                ts: Date.now(),
                source: sourceLabel || 'نسخة تلقائية',
                counts: counts,
                snapshot: payloadObj
            };
            backupRecordsHistory.unshift(rec);
            if (backupRecordsHistory.length > 12) backupRecordsHistory = backupRecordsHistory.slice(0, 12);
            persistState();
            renderBackupHistoryList();
        }

        function renderBackupHistoryList() {
            var box = document.getElementById('backup-history-list');
            var badge = document.getElementById('backup-history-badge');
            var sorted = backupRecordsHistory.slice().sort(function(a, b) { return (b.ts || 0) - (a.ts || 0); });
            if (badge) badge.textContent = toWesternDigits(sorted.length) + (sanadUiLang === 'en' ? ' backups' : (sorted.length === 1 ? ' نسخة' : ' نسخ'));
            if (!box) return;
            if (!sorted.length) {
                box.innerHTML = '<div class="text-[11px] text-[#8fa6b3]">' + (sanadUiLang === 'en' ? 'No backups recorded yet. Click Export Backup to save automatically.' : 'لا توجد نسخ مسجلة في السجل بعد. اضغط «تصدير نسخة احتياطية» لتسجيل وحفظ نسخة تلقائياً.') + '</div>';
                return;
            }
            box.innerHTML = sorted.map(function(item, idx) {
                var c = item.counts || {};
                var orderNum = toWesternDigits(idx + 1);
                return '<div class="bg-[#121d24] border border-[#253845] rounded-xl p-2.5 space-y-1.5">' +
                    '<div class="flex items-center justify-between gap-2">' +
                    '<span class="font-bold text-[#8fd8c7]">#' + orderNum + ' • ' + escapeHtml(item.source) + '</span>' +
                    '<span class="text-[10px] font-mono text-[#9eb3be]">' + escapeHtml(item.createdAt) + '</span>' +
                    '</div>' +
                    '<div class="text-[11px] text-[#c7d8e0] flex flex-wrap gap-2">' +
                    '<span>الجهات: <b class="text-[#7ad7be]">' + toWesternDigits(c.contacts || 0) + '</b></span>' +
                    '<span>• الرسائل: <b class="text-[#7ad7be]">' + toWesternDigits(c.messages || 0) + '</b></span>' +
                    '<span>• الحسابات: <b class="text-[#7ad7be]">' + toWesternDigits(c.accounts || 0) + '</b></span>' +
                    '<span>• المجموعات: <b class="text-[#7ad7be]">' + toWesternDigits(c.groups || 0) + '</b></span>' +
                    '<span>• المحظورون: <b class="text-[#e698a0]">' + toWesternDigits(c.blocked || 0) + '</b></span>' +
                    '</div>' +
                    '<div class="flex justify-end">' +
                    '<button type="button" onclick="restoreBackupByRecordId(\\'' + escapeJsSingle(item.id) + '\\')" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">استعادة هذه النسخة</button>' +
                    '</div></div>';
            }).join('');
        }

        function applyBackupSnapshot(data) {
            if (!data || typeof data !== 'object') return;
            if (Array.isArray(data.myAccts) && data.myAccts.length) {
                myAccts = Array.from(new Set(myAccts.concat(data.myAccts.map(cleanIdValue).filter(Boolean))));
            }
            if (data.activeAcct) activeAcct = cleanIdValue(data.activeAcct) || activeAcct;
            if (data.verifiedPhones && typeof data.verifiedPhones === 'object') {
                verifiedPhonesMap = Object.assign({}, verifiedPhonesMap, data.verifiedPhones);
            }
            if (Array.isArray(data.contacts)) {
                data.contacts.forEach(function(c) {
                    if (!c || !c.id) return;
                    var idx = contacts.findIndex(function(x) { return normalizeStr(x.id) === normalizeStr(c.id); });
                    if (idx !== -1) contacts[idx] = { name: c.name || c.id, id: cleanIdValue(c.id) };
                    else contacts.push({ name: c.name || c.id, id: cleanIdValue(c.id) });
                });
            }
            if (Array.isArray(data.blockedIds)) {
                data.blockedIds.forEach(function(b) { if (normalizeStr(b)) blockedIdsSet.add(normalizeStr(b)); });
            }
            if (Array.isArray(data.sanadGroups)) {
                data.sanadGroups.forEach(function(g) {
                    if (g && g.id && !sanadGroups.some(function(x) { return x.id === g.id; })) sanadGroups.push(g);
                });
            }
            if (data.acctThreads && typeof data.acctThreads === 'object') {
                Object.keys(data.acctThreads).forEach(function(ownerKey) {
                    if (!acctThreads[ownerKey]) acctThreads[ownerKey] = {};
                    Object.keys(data.acctThreads[ownerKey] || {}).forEach(function(peerKey) {
                        var incomingList = data.acctThreads[ownerKey][peerKey] || [];
                        var existingList = acctThreads[ownerKey][peerKey] || [];
                        var existingIds = new Set(existingList.map(function(m) { return m && m.id; }));
                        incomingList.forEach(function(m) {
                            if (m && m.id && !existingIds.has(m.id)) existingList.push(m);
                        });
                        acctThreads[ownerKey][peerKey] = existingList;
                    });
                });
            }
            if (!currentPeer && contacts.length) currentPeer = contacts[0].id;
            persistState();
            renderActiveHeaderAcct();
            renderAccts();
            renderPresence();
            renderBlockedList();
            renderGroupsList();
            renderQuickChips();
            renderPeerHeader();
            renderMsgs();
            renderBackupHistoryList();
            syncPresenceNow();
        }

        function restoreBackupByRecordId(recId) {
            var found = backupRecordsHistory.find(function(r) { return r && r.id === recId; });
            if (!found || !found.snapshot) return;
            applyBackupSnapshot(found.snapshot);
            copyStringToClipboard('', 'تمت استعادة النسخة الاحتياطية من السجل');
        }

        function speakMessageText(msgId) {
            var list = getThreadMap()[currentPeer] || [];
            var target = list.find(function(m) { return m && m.id === msgId; });
            var textToSpeak = target && target.text ? String(target.text).trim() : '';
            if (!textToSpeak) return copyStringToClipboard('', 'لا يوجد نص مقروء في هذه الرسالة');
            if (!('speechSynthesis' in window)) {
                return copyStringToClipboard('', 'ميزة القراءة الصوتية غير مدعومة في هذا المتصفح');
            }
            try {
                window.speechSynthesis.cancel();
                var utter = new SpeechSynthesisUtterance(textToSpeak);
                utter.lang = /[\\u0600-\\u06FF]/.test(textToSpeak) ? 'ar' : 'en-US';
                utter.rate = 1.0;
                window.speechSynthesis.speak(utter);
                copyStringToClipboard('', 'جاري قراءة الرسالة صوتياً...');
            } catch (e) {
                copyStringToClipboard('', 'تعذر تشغيل القراءة الصوتية');
            }
        }

        function openDeleteMsgModal(msgId) {
            pendingDeleteMsgId = msgId;
            var modal = document.getElementById('delete-msg-modal');
            if (modal) modal.classList.remove('hidden');
        }

        function closeDeleteMsgModal() {
            pendingDeleteMsgId = null;
            var modal = document.getElementById('delete-msg-modal');
            if (modal) modal.classList.add('hidden');
        }

        function confirmDeleteMessage(scope) {
            var targetId = pendingDeleteMsgId;
            closeDeleteMsgModal();
            if (!targetId) return;

            var list = ensureThreadEntry(activeAcct, currentPeer);
            var idx = list.findIndex(function(m) { return m && m.id === targetId; });
            if (idx !== -1) {
                list.splice(idx, 1);
                persistState();
                renderMsgs();
            }

            if (scope === 'everyone' && currentPeer) {
                var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
                var targets = grp ? grp.members.filter(function(x) { return normalizeStr(x) !== normalizeStr(activeAcct); }) : [currentPeer];
                targets.forEach(function(t) {
                    sendPacketWithFallback({
                        type: 'delete_message',
                        eventId: 'del-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                        from: activeAcct,
                        to: cleanIdValue(t),
                        groupId: grp ? grp.id : null,
                        msgId: targetId
                    });
                });
                copyStringToClipboard('', 'تم الحذف النهائي للجميع');
            } else {
                copyStringToClipboard('', 'تم الحذف النهائي لك');
            }
        }

        function clearThreadMsgs() {
            if (!currentPeer) return;
            ensureThreadEntry(activeAcct, currentPeer).length = 0;
            persistState();
            renderMsgs();
            copyStringToClipboard('', sanadUiLang === 'en' ? 'Chat cleared' : 'تم مسح المحادثة');
        }

        function exportFullBackupJson(autoDeliver) {
            var payload = buildCurrentBackupPayload();
            recordBackupInHistory('تصدير JSON', payload);
            var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
            var fileName = 'sanad-backup-' + toWesternDigits(Date.now()) + '.json';
            if (autoDeliver !== false) {
                triggerSeamlessFileDelivery(blob, fileName, 'نسخة احتياطية لمنظومة سند');
            }
            copyStringToClipboard('', 'تم حفظ وتصدير النسخة الاحتياطية تلقائياً');
        }

        function importFullBackupJson(ev) {
            var file = ev && ev.target && ev.target.files && ev.target.files[0];
            if (!file) return;
            var reader = new FileReader();
            reader.onload = function() {
                try {
                    var data = JSON.parse(String(reader.result || '{}'));
                    data.counts = computeBackupCounts(data);
                    recordBackupInHistory('استيراد ملف', data);
                    applyBackupSnapshot(data);
                    copyStringToClipboard('', 'تم استيراد النسخة الاحتياطية بنجاح');
                } catch (err) {
                    copyStringToClipboard('', 'ملف النسخة الاحتياطية غير صالح');
                }
            };
            reader.readAsText(file);
            ev.target.value = '';
        }

        function playChimeSound() {
            try {
                var AudioCtx = window.AudioContext || window.webkitAudioContext;
                if (!AudioCtx) return;
                var ctx = new AudioCtx();
                var osc = ctx.createOscillator();
                var gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(740, ctx.currentTime);
                gain.gain.setValueAtTime(0.06, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.24);
            } catch (e) {}
        }

        function syncNotificationBadge() {
            var lbl = document.getElementById('notif-status-txt');
            var dict = SANAD_I18N[sanadUiLang] || SANAD_I18N.ar;
            if (!lbl) return;
            if ('Notification' in window && Notification.permission === 'granted') {
                lbl.textContent = dict.notifActive;
            } else {
                lbl.textContent = dict.notifBtn;
            }
        }

        function requestSystemNotifications() {
            playChimeSound();
            if (!('Notification' in window)) {
                syncNotificationBadge();
                return copyStringToClipboard('', 'التنبيهات الصوتية والبصرية مفعّلة في المنظومة');
            }
            if (Notification.permission === 'granted') {
                syncNotificationBadge();
                try { new Notification('سند AI', { body: 'تنبيهات منظومة سند نشطة وتعمل بالصوت والعداد الفوري.' }); } catch (e) {}
                return copyStringToClipboard('', 'الإشعارات نشطة وجاهزة في المنظومة والجهاز');
            }
            if (Notification.permission === 'denied') {
                syncNotificationBadge();
                return copyStringToClipboard('', 'إشعارات المتصفح مغلقة من إعدادات الجهاز؛ التنبيهات الداخلية شغالة');
            }
            Notification.requestPermission().then(function(perm) {
                syncNotificationBadge();
                if (perm === 'granted') {
                    try { new Notification('سند AI', { body: 'تم تفعيل إشعارات منظومة سند بنجاح.' }); } catch (e) {}
                    copyStringToClipboard('', 'تم تفعيل الإشعارات بنجاح');
                } else {
                    copyStringToClipboard('', 'التنبيهات الداخلية مفعّلة؛ يمكنك السماح لإشعارات المتصفح لاحقاً');
                }
            }).catch(function() {
                copyStringToClipboard('', 'التنبيهات الداخلية مفعّلة');
            });
        }

        function triggerSystemNotification(title, body) {
            playChimeSound();
            if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') {
                try { new Notification(title || 'سند AI', { body: body || '' }); } catch (e) {}
            }
        }

        function refreshUpdateStatusInAi() {
            var st = document.getElementById('update-status-text');
            if (st) st.textContent = 'النسخة المثبتة حالياً: v' + CLIENT_APP_VERSION + ' - يتم فحص التحديثات تلقائياً مع ظهور تنبيه أعلى الشاشة.';
        }

        function showAutoUpdateBanner(newVer) {
            var banner = document.getElementById('auto-update-banner');
            var txt = document.getElementById('auto-update-banner-text');
            if (txt) txt.textContent = 'يتوفر إصدار أحدث (v' + newVer + ') - اضغط للتحديث الآن.';
            if (banner) banner.classList.remove('hidden');
        }

        function checkForSystemUpdate(showNotice) {
            var st = document.getElementById('update-status-text');
            if (st && showNotice) st.textContent = 'جاري فحص التحديث من الخادم...';
            safeFetchWithTimeout('/healthz?t=' + Date.now(), { cache: 'no-store' }, 4500)
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    var srvVer = (data && data.version) ? String(data.version) : CLIENT_APP_VERSION;
                    if (srvVer && srvVer !== CLIENT_APP_VERSION) {
                        showAutoUpdateBanner(srvVer);
                        if (st) st.textContent = 'يتوفر تحديث جديد v' + srvVer + ' - اضغط «تحديث النظام الآن».';
                        if (showNotice) copyStringToClipboard('', 'يتوفر تحديث جديد v' + srvVer);
                    } else {
                        if (st) st.textContent = 'النظام على أحدث إصدار (v' + srvVer + ') ويمكنك التحديث في أي وقت.';
                        if (showNotice) copyStringToClipboard('', 'النظام محدّث إلى v' + srvVer);
                    }
                })
                .catch(function() {
                    if (st && showNotice) st.textContent = 'تعذر الاتصال بالخادم لفحص التحديث حالياً.';
                    if (showNotice) copyStringToClipboard('', 'تعذر الاتصال بالخادم لفحص التحديث');
                });
        }

        function applySystemUpdateNow() {
            var st = document.getElementById('update-status-text');
            if (st) st.textContent = 'جاري تطبيق التحديث مع الحفاظ الكامل على أرقامك وأسمائك...';
            copyStringToClipboard('', 'جاري تحديث النظام...');
            persistState();
            var finishReload = function() {
                location.replace(location.pathname + '?updated=' + Date.now() + '#tab-ai');
            };
            if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistrations) {
                navigator.serviceWorker.getRegistrations().then(function(regs) {
                    regs.forEach(function(r) {
                        if (r && r.waiting) {
                            try { r.waiting.postMessage({ type: 'SKIP_WAITING' }); } catch (e) {}
                        }
                    });
                    Promise.all(regs.map(function(r) { return r.unregister(); })).then(finishReload).catch(finishReload);
                }).catch(finishReload);
            } else {
                finishReload();
            }
        }

        function saveContactToDeviceVcf(codeOrPhone, displayName, autoDeliver) {
            var cleanVal = cleanIdValue(codeOrPhone);
            if (!cleanVal) return;
            var isPriv = isSpecialPrivateRangeClient(cleanVal);
            var safeTel = isPriv ? '' : cleanVal;
            var nameVal = isPriv ? 'سند خاص' : (String(displayName || resolveContactName(cleanVal) || cleanVal).trim() || cleanVal);
            var vcard = [
                'BEGIN:VCARD',
                'VERSION:3.0',
                'FN:' + nameVal,
                'N:' + nameVal + ';;;;',
                safeTel ? ('TEL;TYPE=CELL:' + safeTel) : 'NOTE:Sanad Private Slot (No Country Code)',
                'END:VCARD'
            ].join('\\r\\n');
            var blob = new Blob([vcard], { type: 'text/vcard;charset=utf-8' });
            var fileName = isPriv ? 'sanad-private.vcf' : ('sanad-' + cleanVal.replace(/[^a-zA-Z0-9+_-]/g, '') + '.vcf');
            if (autoDeliver !== false) {
                triggerSeamlessFileDelivery(blob, fileName, nameVal);
            }
        }

        function exportAllContactsVcf(autoDeliver) {
            var list = contacts.filter(function(c) { return c && c.id; });
            if (!list.length) return copyStringToClipboard('', 'لا توجد جهات مضافة للتصدير');
            var cards = list.map(function(c) {
                var isPriv = isSpecialPrivateRangeClient(c.id);
                var nm = isPriv ? 'سند خاص' : c.name;
                var telLine = isPriv ? 'NOTE:Sanad Private Slot (No Country Code)' : ('TEL;TYPE=CELL:' + cleanIdValue(c.id));
                return [
                    'BEGIN:VCARD',
                    'VERSION:3.0',
                    'FN:' + nm,
                    telLine,
                    'END:VCARD'
                ].join('\\r\\n');
            }).join('\\r\\n');
            var blob = new Blob([cards], { type: 'text/vcard;charset=utf-8' });
            if (autoDeliver !== false) {
                triggerSeamlessFileDelivery(blob, 'sanad-contacts.vcf', 'جهات اتصال منظومة سند');
            }
            copyStringToClipboard('', 'تم حفظ وتصدير جميع الجهات تلقائياً');
        }

        function importFromDeviceContactsPicker() {
            if (!navigator.contacts || typeof navigator.contacts.select !== 'function') {
                return copyStringToClipboard('', 'أدخل الاسم والرقم بالأسفل لحفظه وتنزيله تلقائياً إلى جوالك');
            }
            navigator.contacts.select(['name', 'tel'], { multiple: true }).then(function(picked) {
                if (!Array.isArray(picked) || !picked.length) return;
                var added = 0;
                picked.forEach(function(item) {
                    var nm = (Array.isArray(item.name) && item.name[0]) ? item.name[0] : '';
                    var tels = Array.isArray(item.tel) ? item.tel : [];
                    tels.forEach(function(t) {
                        var idVal = cleanIdValue(t);
                        if (!idVal) return;
                        var label = isSpecialPrivateRangeClient(idVal) ? 'سند خاص' : (nm || idVal);
                        var idx = contacts.findIndex(function(c) { return normalizeStr(c.id) === normalizeStr(idVal); });
                        if (idx !== -1) contacts[idx] = { name: label, id: idVal };
                        else contacts.push({ name: label, id: idVal });
                        added += 1;
                    });
                });
                if (added > 0) {
                    if (!currentPeer) currentPeer = contacts[0].id;
                    persistState();
                    renderPresence();
                    renderQuickChips();
                    renderPeerHeader();
                    renderMsgs();
                    copyStringToClipboard('', 'تم جلب ' + toWesternDigits(added) + ' جهة اتصال بنجاح');
                }
            }).catch(function() {});
        }

        function saveCurrentPeerToPhoneContacts() {
            if (!currentPeer) return;
            saveContactToDeviceVcf(currentPeer, resolveContactName(currentPeer), true);
            copyStringToClipboard('', 'تم حفظ بطاقة جهة الاتصال');
        }

        function generate88DigitCode() {
            if (isGenerating88) return;
            isGenerating88 = true;
            var btn = document.getElementById('btn-gen-88');
            if (btn) btn.disabled = true;
            copyStringToClipboard('', 'جاري توليد كود 88...');

            var reqKey = 'acct-' + (activeAcct || 'default');
            safeFetchWithTimeout('/api/codes/generate-88', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requesterId: reqKey })
            }, 5000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                isGenerating88 = false;
                if (btn) btn.disabled = false;
                if (!data || !data.ok || !data.code) {
                    var errMsg = (data && data.message) ? data.message : 'تعذر توليد كود إضافي حالياً';
                    return copyStringToClipboard('', errMsg);
                }
                var code = cleanIdValue(data.code);
                var shown = formatCodeForDisplay(code);
                lastGeneratedCode = code;
                if (myAccts.indexOf(code) === -1) myAccts.unshift(code);
                activeAcct = code;
                var banner = document.getElementById('last-generated-banner');
                var txt = document.getElementById('last-generated-text');
                if (banner && txt) {
                    txt.textContent = 'المعرّف المولّد (88...): ' + shown + ' (متبقي اليوم: ' + toWesternDigits(data.remaining || 0) + ')';
                    banner.classList.remove('hidden');
                }
                persistState();
                renderAccts();
                renderActiveHeaderAcct();
                syncPresenceNow();
                copyStringToClipboard(shown, 'تم توليد وحجز الكود: ' + shown);
            })
            .catch(function() {
                isGenerating88 = false;
                if (btn) btn.disabled = false;
                copyStringToClipboard('', 'تعذر الاتصال بالخادم لتوليد الكود');
            });
        }

        function switchActiveAccount(id) {
            var clean = cleanIdValue(id);
            if (!clean) return;
            activeAcct = clean;
            if (myAccts.indexOf(clean) === -1) myAccts.unshift(clean);
            persistState();
            renderAccts();
            renderActiveHeaderAcct();
            renderMsgs();
            syncPresenceNow();
        }

        function deleteSavedAccount(acctId) {
            var target = cleanIdValue(acctId);
            if (!target || myAccts.length <= 1) return;
            myAccts = myAccts.filter(function(a) { return normalizeStr(a) !== normalizeStr(target); });
            if (normalizeStr(activeAcct) === normalizeStr(target)) activeAcct = myAccts[0];
            persistState();
            renderAccts();
            renderActiveHeaderAcct();
            syncPresenceNow();
        }

        function requestSanadVerificationCode() {
            var ccEl = document.getElementById('intl-cc-input');
            var phEl = document.getElementById('intl-phone-input');
            var chEl = document.getElementById('otp-channel-select');
            var cc = cleanIdValue(ccEl ? ccEl.value : '').replace(/[^0-9+]/g, '');
            if (cc && cc.indexOf('+') !== 0) cc = '+' + cc;
            var ph = cleanIdValue(phEl ? phEl.value : '').replace(/[^0-9]/g, '');
            var channel = chEl ? chEl.value : 'sms';
            if (!ph) return copyStringToClipboard('', 'أدخل رقم الجوال أولاً');
            var fullPhone = (cc || '+967') + ph;

            copyStringToClipboard('', 'جاري الإرسال عبر سند...');
            safeFetchWithTimeout('/api/auth/request-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: fullPhone, channel: channel })
            }, 5000).then(function(r) { return r.json(); }).then(function(data) {
                var box = document.getElementById('otp-delivery-box');
                var msg = document.getElementById('otp-delivery-msg');
                var gWrap = document.getElementById('otp-guidance-wrap');
                var inp = document.getElementById('otp-code-input');
                if (inp) inp.value = '';
                if (box) box.classList.remove('hidden');
                var ttlSec = (data && data.ttlSeconds) ? Number(data.ttlSeconds) : OTP_TTL_SECONDS_UI;
                if (msg) {
                    msg.textContent = (data && data.message)
                        ? (data.message + ' (صلاحية الرمز ' + toWesternDigits(ttlSec) + ' ثانية)')
                        : ('تم تجهيز الكود للرقم ' + fullPhone + '؛ الرمز صالح لمدة ' + toWesternDigits(ttlSec) + ' ثانية.');
                }
                if (gWrap) {
                    gWrap.classList.remove('hidden');
                    gWrap.innerHTML =
                        '<div class="text-[11px] text-[#c7d8e0]">افتح تطبيق المراسلة المتاح لديك أو البرنامج الذي يتوفر فيه الرقم/الحساب لاستلام الرسالة أو إرسال الرقم خلال ' + toWesternDigits(ttlSec) + ' ثانية.</div>' +
                        (data && data.guidanceText
                            ? ('<button type="button" onclick="copyStringToClipboard(\\'' + escapeJsSingle(data.guidanceText) + '\\', \\'تم نسخ نص التوجيه والرمز\\')" class="bg-[#1d5b69] text-white px-3 py-1.5 rounded-lg text-[11px] font-semibold">نسخ نص التوجيه والرمز</button>')
                            : '');
                }
            }).catch(function() {
                copyStringToClipboard('', 'تعذر طلب الكود من الخادم');
            });
        }

        function verifySanadPhoneCode() {
            var ccEl = document.getElementById('intl-cc-input');
            var phEl = document.getElementById('intl-phone-input');
            var codeEl = document.getElementById('otp-code-input');
            var cc = cleanIdValue(ccEl ? ccEl.value : '').replace(/[^0-9+]/g, '');
            if (cc && cc.indexOf('+') !== 0) cc = '+' + cc;
            var ph = cleanIdValue(phEl ? phEl.value : '').replace(/[^0-9]/g, '');
            var fullPhone = (cc || '+967') + ph;
            var code = cleanIdValue(codeEl ? codeEl.value : '');

            safeFetchWithTimeout('/api/auth/verify-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ phone: fullPhone, code: code })
            }, 5000).then(function(r) { return r.json(); }).then(function(data) {
                if (!data || !data.ok) return copyStringToClipboard('', (data && data.message) || 'رمز التفعيل غير صحيح');
                verifiedPhonesMap[normalizeStr(fullPhone)] = { verifiedAt: Date.now() };
                if (myAccts.indexOf(fullPhone) === -1) myAccts.unshift(fullPhone);
                activeAcct = fullPhone;
                persistState();
                renderAccts();
                renderActiveHeaderAcct();
                syncPresenceNow();
                copyStringToClipboard(fullPhone, 'تم تفعيل وحفظ الرقم: ' + fullPhone);
            }).catch(function() {});
        }

        function loadSavedState() {
            try {
                var savedLang = localStorage.getItem('sanad1328_lang') || localStorage.getItem('sanad1327_lang') || localStorage.getItem('sanad1326_lang') || localStorage.getItem('sanad1325_lang') || localStorage.getItem('sanad1324_lang');
                if (savedLang === 'en') {
                    sanadUiLang = 'en';
                }

                var rawVault = localStorage.getItem('sanad_persistent_vault_v1');
                var vault = rawVault ? JSON.parse(rawVault) : null;

                var pickKey = function(suffix) {
                    var prefixes = ['sanad1328_', 'sanad1327_', 'sanad1326_', 'sanad1325_', 'sanad1324_', 'sanad1323_', 'sanad1322_', 'sanad1321_', 'sanad1320_', 'sanad1311_', 'sanad1310_', 'sanad1300_'];
                    for (var i = 0; i < prefixes.length; i++) {
                        var v = localStorage.getItem(prefixes[i] + suffix);
                        if (v !== null && v !== undefined && v !== '') return v;
                    }
                    return null;
                };
                var parseJsonKey = function(suffix) {
                    var raw = pickKey(suffix);
                    if (!raw) return null;
                    try { return JSON.parse(raw); } catch (e) { return null; }
                };
                var sActive = (vault && vault.activeAcct) || pickKey('active');
                var sAccts = (vault && vault.myAccts) || parseJsonKey('accts');
                var sVerified = (vault && vault.verifiedPhones) || parseJsonKey('verified');
                var sContacts = (vault && vault.contacts) || parseJsonKey('contacts');
                var sBlocked = (vault && vault.blocked) || parseJsonKey('blocked');
                var sThreads = (vault && vault.threads) || parseJsonKey('threads');
                var sGroups = (vault && vault.groups) || parseJsonKey('groups');
                var sBackups = (vault && vault.backupHistory) || parseJsonKey('backups');
                var sCursor = Number((vault && vault.cursor) || pickKey('cursor') || '0');

                if (sActive) activeAcct = isSpecialPrivateRangeClient(sActive) ? 'سند خاص' : cleanIdValue(sActive);
                if (Array.isArray(sAccts) && sAccts.length) {
                    myAccts = sAccts.map(function(a) {
                        var cl = cleanIdValue(a);
                        return isSpecialPrivateRangeClient(cl) ? 'سند خاص' : cl;
                    }).filter(Boolean);
                }
                if (myAccts.indexOf('سند خاص') === -1) myAccts.unshift('سند خاص');
                if (myAccts.indexOf('88888888') === -1) myAccts.splice(1, 0, '88888888');
                if (myAccts.indexOf(activeAcct) === -1) myAccts.unshift(activeAcct);
                if (sVerified && typeof sVerified === 'object') verifiedPhonesMap = sVerified;
                if (Array.isArray(sContacts)) {
                    contacts = sContacts.filter(function(c) { return c && c.id && c.id !== 'خدمة العملاء'; });
                }
                if (Array.isArray(sBlocked)) blockedIdsSet = new Set(sBlocked.map(normalizeStr).filter(Boolean));
                if (sThreads && typeof sThreads === 'object') acctThreads = sThreads;
                if (Array.isArray(sGroups)) sanadGroups = sGroups;
                if (Array.isArray(sBackups)) backupRecordsHistory = sBackups;
                if (sCursor > 0) lastSyncCursor = sCursor;
                if (contacts.length > 0) currentPeer = contacts[0].id;
                else if (sanadGroups.length > 0) currentPeer = sanadGroups[0].id;
                else currentPeer = '';
            } catch (e) {}
        }

        function persistState() {
            try {
                var blockedArr = Array.from(blockedIdsSet);
                var snapshotObj = {
                    version: CLIENT_APP_VERSION,
                    savedAt: new Date().toISOString(),
                    activeAcct: activeAcct,
                    myAccts: myAccts,
                    verifiedPhones: verifiedPhonesMap,
                    contacts: contacts,
                    blocked: blockedArr,
                    threads: acctThreads,
                    groups: sanadGroups,
                    backupHistory: backupRecordsHistory,
                    cursor: lastSyncCursor
                };
                var serialized = JSON.stringify(snapshotObj);
                localStorage.setItem('sanad1328_active', activeAcct);
                localStorage.setItem('sanad1328_accts', JSON.stringify(myAccts));
                localStorage.setItem('sanad1328_verified', JSON.stringify(verifiedPhonesMap));
                localStorage.setItem('sanad1328_contacts', JSON.stringify(contacts));
                localStorage.setItem('sanad1328_blocked', JSON.stringify(blockedArr));
                localStorage.setItem('sanad1328_threads', JSON.stringify(acctThreads));
                localStorage.setItem('sanad1328_groups', JSON.stringify(sanadGroups));
                localStorage.setItem('sanad1328_backups', JSON.stringify(backupRecordsHistory));
                localStorage.setItem('sanad1328_cursor', String(lastSyncCursor));
                localStorage.setItem('sanad_persistent_vault_v1', serialized);
                localStorage.setItem('sanad_persistent_vault_mirror', serialized);
            } catch (e) {}
        }

        function renderActiveHeaderAcct() {
            var lbl = document.getElementById('active-acct-label');
            if (lbl) lbl.textContent = formatIdentityBadge(activeAcct);
        }

        function isPeerOnline(id) {
            var target = normalizeStr(id);
            if (!target) return false;
            var found = false;
            onlinePeers.forEach(function(item) { if (normalizeStr(item) === target) found = true; });
            return found;
        }

        function isPeerBlocked(peerId) {
            var n = normalizeStr(peerId);
            if (!n) return false;
            return blockedIdsSet.has(n);
        }

        function setBlockStatusForPeer(peerId, shouldBlock) {
            var clean = cleanIdValue(peerId);
            var n = normalizeStr(clean);
            if (!n) return;
            if (shouldBlock) blockedIdsSet.add(n);
            else blockedIdsSet.delete(n);
            persistState();
            renderPeerHeader();
            renderPresence();
            renderBlockedList();
            sendPacketWithFallback({
                type: 'sync_blocklist',
                from: activeAcct,
                ownerIds: [activeAcct],
                blockedIds: Array.from(blockedIdsSet)
            });
            copyStringToClipboard('', shouldBlock ? ('تم حظر ' + resolveContactName(clean)) : ('تم فك الحظر عن ' + resolveContactName(clean)));
        }

        function toggleBlockCurrentPeer() {
            if (!currentPeer) return;
            setBlockStatusForPeer(currentPeer, !isPeerBlocked(currentPeer));
        }

        function renderBlockedList() {
            var box = document.getElementById('blocked-list');
            var badge = document.getElementById('blocked-count-badge');
            var arr = Array.from(blockedIdsSet);
            if (badge) badge.textContent = toWesternDigits(arr.length) + (sanadUiLang === 'en' ? ' blocked' : ' محظور');
            if (!box) return;
            if (!arr.length) {
                box.innerHTML = '<div class="text-[11px] text-[#8fa6b3]">' + (sanadUiLang === 'en' ? 'No blocked contacts.' : 'لا يوجد محظورون.') + '</div>';
                return;
            }
            box.innerHTML = arr.map(function(bId) {
                return '<div class="flex items-center justify-between bg-[#121d24] border border-[#5c2c34]/60 px-3 py-2 rounded-xl text-xs gap-2">' +
                    '<span class="font-semibold text-[#e698a0] truncate">' + escapeHtml(resolveContactName(bId)) + '</span>' +
                    '<button type="button" onclick="setBlockStatusForPeer(\\'' + escapeJsSingle(bId) + '\\', false)" class="bg-[#1e2f3a] text-[#8fd8c7] px-2.5 py-1 rounded-lg text-[11px] font-semibold">' + (sanadUiLang === 'en' ? 'Unblock' : 'فك الحظر') + '</button>' +
                    '</div>';
            }).join('');
        }

        function renderAccts() {
            var badge = document.getElementById('accounts-count-badge');
            if (badge) badge.textContent = toWesternDigits(myAccts.length) + (sanadUiLang === 'en' ? ' accounts' : (myAccts.length === 1 ? ' حساب' : ' حسابات'));
            var box = document.getElementById('accounts-list');
            if (!box) return;
            box.innerHTML = myAccts.map(function(acc) {
                var isCur = normalizeStr(acc) === normalizeStr(activeAcct);
                var isVerified = Boolean(verifiedPhonesMap[normalizeStr(acc)]);
                var shownId = formatIdentityBadge(acc);
                return '<div class="flex items-center justify-between bg-[#121d24] border ' + (isCur ? 'border-[#4fa69b]' : 'border-[#253845]') + ' p-2.5 rounded-xl text-xs gap-2">' +
                    '<span class="font-mono font-semibold text-white truncate">' + escapeHtml(shownId) +
                    (isVerified ? ' <span class="text-[10px] text-[#7ad7be]">✓</span>' : '') +
                    (isCur ? ' <span class="text-[10px] text-[#8fd8c7]">(' + (sanadUiLang === 'en' ? 'Active' : 'نشط') + ')</span>' : '') + '</span>' +
                    '<div class="flex gap-1.5 shrink-0">' +
                    '<button type="button" onclick="saveContactToDeviceVcf(\\'' + escapeJsSingle(acc) + '\\', \\'سند ' + escapeJsSingle(formatCodeForDisplay(acc)) + '\\', true)" class="bg-[#1a3833] text-[#8fd8c7] px-2 py-1 rounded-lg text-[11px] font-semibold">' + (sanadUiLang === 'en' ? 'Phone' : 'لجوالي') + '</button>' +
                    (!isCur ? '<button type="button" onclick="switchActiveAccount(\\'' + escapeJsSingle(acc) + '\\')" class="bg-[#1d5b69] text-white px-2.5 py-1 rounded-lg text-[11px] font-semibold">' + (sanadUiLang === 'en' ? 'Use' : 'تفعيل') + '</button>' : '') +
                    (myAccts.length > 1 ? '<button type="button" onclick="deleteSavedAccount(\\'' + escapeJsSingle(acc) + '\\')" class="bg-[#4a2128] text-[#e698a0] px-2 py-1 rounded-lg text-[11px]">' + (sanadUiLang === 'en' ? 'Del' : 'حذف') + '</button>' : '') +
                    '</div></div>';
            }).join('');
        }

        function addContactAndSaveToPhone() {
            var nEl = document.getElementById('c-name');
            var iEl = document.getElementById('c-id');
            var idVal = iEl ? cleanIdValue(iEl.value) : '';
            var isPriv = isSpecialPrivateRangeClient(idVal);
            var nameVal = isPriv ? 'سند خاص' : ((nEl && nEl.value.trim()) ? nEl.value.trim() : resolveContactName(idVal));
            if (!idVal) return;
            var idx = contacts.findIndex(function(c) { return normalizeStr(c.id) === normalizeStr(idVal); });
            if (idx !== -1) contacts[idx] = { name: nameVal, id: idVal };
            else contacts.push({ name: nameVal, id: idVal });
            if (!currentPeer) currentPeer = idVal;
            if (nEl) nEl.value = '';
            if (iEl) iEl.value = '';
            persistState();
            renderPresence();
            renderQuickChips();
            renderPeerHeader();
            renderMsgs();
            saveContactToDeviceVcf(idVal, nameVal, true);
            copyStringToClipboard('', 'تم حفظ وتنزيل جهة الاتصال');
        }

        function deleteSavedContact(contactId) {
            var target = cleanIdValue(contactId);
            if (!target) return;
            contacts = contacts.filter(function(c) { return normalizeStr(c.id) !== normalizeStr(target); });
            if (normalizeStr(currentPeer) === normalizeStr(target)) {
                currentPeer = contacts.length ? contacts[0].id : '';
            }
            persistState();
            renderPresence();
            renderQuickChips();
            renderPeerHeader();
            renderMsgs();
        }

        function renderPresence() {
            var box = document.getElementById('contacts-list');
            if (!box) return;
            if (!contacts.length) {
                box.innerHTML = '<div class="bg-[#17242d] border border-[#253845] p-4 rounded-xl text-xs text-[#9eb3be] text-center">' + (sanadUiLang === 'en' ? 'Add a contact by name and code or number to save and download to your phone.' : 'أضف جهة اتصال بالاسم والكود أو الرقم ليتم حفظها وتنزيلها تلقائياً إلى جوالك.') + '</div>';
                return;
            }
            box.innerHTML = contacts.map(function(c) {
                var blocked = isPeerBlocked(c.id);
                var online = !blocked && isPeerOnline(c.id);
                var isPriv = isSpecialPrivateRangeClient(c.id);
                var displayCode = isPriv ? formatCodeForDisplay(c.id) : formatCodeForDisplay(c.id);
                var displayTitle = isPriv ? formatCodeForDisplay(c.id) : c.name;
                return '<div class="flex items-center justify-between bg-[#17242d] border border-[#253845] p-3 rounded-xl text-xs gap-2">' +
                    '<div class="min-w-0 flex items-center gap-2.5">' +
                    '<span class="w-2.5 h-2.5 rounded-full shrink-0 ' + (blocked ? 'bg-[#d45d69]' : (online ? 'calm-sage-dot' : 'bg-[#465b69]')) + '"></span>' +
                    '<div class="min-w-0">' +
                    '<p class="font-bold text-white truncate">' + escapeHtml(displayTitle) + ' <span class="text-[10px] font-normal ' + (blocked ? 'text-[#e698a0]' : (online ? 'calm-sage-text font-semibold' : 'text-[#8fa6b3]')) + '">• ' + (blocked ? (sanadUiLang === 'en' ? 'Blocked' : 'محظور') : (online ? (sanadUiLang === 'en' ? 'Active' : 'جلسة نشطة') : (sanadUiLang === 'en' ? 'Offline' : 'خارج الاتصال'))) + '</span></p>' +
                    (!isPriv ? ('<p class="font-mono text-[11px] text-[#9eb3be] truncate">' + escapeHtml(displayCode) + '</p>') : '<p class="text-[11px] text-[#8fd8c7] truncate">' + escapeHtml(formatIdentityBadge(c.id)) + '</p>') +
                    '</div></div>' +
                    '<div class="flex gap-1.5 shrink-0">' +
                    '<button type="button" onclick="saveContactToDeviceVcf(\\'' + escapeJsSingle(c.id) + '\\', \\'' + escapeJsSingle(displayTitle) + '\\', true)" class="bg-[#1a3833] text-[#8fd8c7] px-2 py-1.5 rounded-lg text-[11px] font-semibold">' + (sanadUiLang === 'en' ? 'Phone' : 'لجوالي') + '</button>' +
                    '<button type="button" onclick="choosePeer(\\'' + escapeJsSingle(c.id) + '\\')" class="bg-[#1d5b69] text-white px-2.5 py-1.5 rounded-lg font-semibold">' + (sanadUiLang === 'en' ? 'Chat' : 'دردشة') + '</button>' +
                    '<button type="button" onclick="deleteSavedContact(\\'' + escapeJsSingle(c.id) + '\\')" class="bg-[#4a2128] text-[#e698a0] px-2.5 py-1.5 rounded-lg font-semibold">' + (sanadUiLang === 'en' ? 'Del' : 'حذف') + '</button>' +
                    '</div></div>';
            }).join('');
        }

        function renderGroupsList() {
            var badge = document.getElementById('groups-count-badge');
            if (badge) badge.textContent = toWesternDigits(sanadGroups.length) + (sanadUiLang === 'en' ? ' groups' : ' مجموعة');
            var box = document.getElementById('groups-list');
            if (!box) return;
            box.innerHTML = sanadGroups.map(function(g) {
                return '<div class="flex items-center justify-between bg-[#17242d] border border-[#253845] p-3 rounded-xl text-xs gap-2">' +
                    '<span class="font-bold text-white truncate">👥 ' + escapeHtml(g.name) + '</span>' +
                    '<button type="button" onclick="choosePeer(\\'' + escapeJsSingle(g.id) + '\\')" class="bg-[#1d5b69] text-white px-3 py-1.5 rounded-lg font-semibold">' + (sanadUiLang === 'en' ? 'Open' : 'فتح') + '</button>' +
                    '</div>';
            }).join('');
        }

        function createSanadGroup() {
            var nEl = document.getElementById('g-name');
            var mEl = document.getElementById('g-members');
            var name = nEl ? nEl.value.trim() : '';
            if (!name) return;
            var extra = mEl ? toWesternDigits(mEl.value).split(/[\\s,،]+/).map(cleanIdValue).filter(Boolean) : [];
            var grp = { id: 'grp-' + Date.now(), name: name, members: Array.from(new Set([activeAcct].concat(extra))) };
            sanadGroups.unshift(grp);
            if (nEl) nEl.value = '';
            if (mEl) mEl.value = '';
            persistState();
            renderGroupsList();
            renderQuickChips();
            choosePeer(grp.id);
        }

        function renderQuickChips(filterQ) {
            var box = document.getElementById('quick-chips');
            if (!box) return;
            var q = normalizeStr(filterQ || '');
            var items = sanadGroups.map(function(g) { return { id: g.id, label: '👥 ' + g.name }; })
                .concat(contacts.map(function(c) { return { id: c.id, label: formatCodeForDisplay(c.id) !== c.id ? formatCodeForDisplay(c.id) : c.name }; }));
            if (q) items = items.filter(function(it) { return normalizeStr(it.label).indexOf(q) !== -1 || normalizeStr(it.id).indexOf(q) !== -1; });
            box.innerHTML = items.slice(0, 12).map(function(it) {
                var active = normalizeStr(it.id) === normalizeStr(currentPeer);
                return '<button type="button" onclick="choosePeer(\\'' + escapeJsSingle(it.id) + '\\')" class="px-2.5 py-1 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 ' +
                    (active ? 'bg-[#1d5b69] border-[#52c7a8] text-white' : 'bg-[#121d24] border-[#253845] text-[#c7d8e0]') + '">' + escapeHtml(it.label) + '</button>';
            }).join('');
        }

        function onTopPeerSearchInput() {
            var inp = document.getElementById('peer-input');
            var q = inp ? inp.value.trim() : '';
            renderQuickChips(q);
            if (window.__sanadCurrentTab === 'chats') renderMsgs(q);
        }

        function choosePeer(id) {
            var clean = cleanIdValue(id);
            if (!clean) return;
            currentPeer = clean;
            clearReplyTarget();
            delete unreadByThread[normalizeStr(clean)];
            updateUnreadBadgesUI();
            var callInp = document.getElementById('call-input');
            if (callInp) { callInp.value = formatCodeForDisplay(clean); onCallDialInput(); }
            setPane('chats');
            renderPeerHeader();
            renderQuickChips();
            markCurrentThreadRead();
            renderMsgs();
        }

        function openPeerByInput() {
            var inp = document.getElementById('peer-input');
            if (!inp || !inp.value.trim()) return;
            choosePeer(inp.value.trim());
            inp.value = '';
            renderMsgs('');
        }

        function renderPeerHeader() {
            var titleEl = document.getElementById('peer-title');
            var statusEl = document.getElementById('peer-status');
            var dotEl = document.getElementById('peer-dot');
            var blockBtn = document.getElementById('chat-block-btn');

            if (!currentPeer) {
                if (titleEl) titleEl.textContent = sanadUiLang === 'en' ? 'Select a contact or enter a code to start' : 'اختر جهة أو أدخل كوداً للبدء';
                if (statusEl) { statusEl.textContent = '24/7'; statusEl.className = 'text-[11px] font-semibold text-[#8fd8c7] shrink-0'; }
                if (dotEl) dotEl.className = 'w-2.5 h-2.5 rounded-full bg-[#4fa69b] shrink-0';
                if (blockBtn) blockBtn.classList.add('hidden');
                return;
            }

            var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
            var displayName = grp ? ('👥 ' + g.name) : resolveContactName(currentPeer);
            if (titleEl) titleEl.textContent = displayName;
            if (blockBtn) {
                blockBtn.classList.toggle('hidden', Boolean(grp));
                blockBtn.textContent = isPeerBlocked(currentPeer)
                    ? (sanadUiLang === 'en' ? 'Unblock' : 'فك الحظر')
                    : (sanadUiLang === 'en' ? 'Block' : 'حظر');
            }
            if (isPeerBlocked(currentPeer)) {
                if (statusEl) { statusEl.textContent = sanadUiLang === 'en' ? 'Blocked' : 'محظور'; statusEl.className = 'text-[11px] font-semibold text-[#e698a0] shrink-0'; }
                if (dotEl) dotEl.className = 'w-2.5 h-2.5 rounded-full bg-[#d45d69] shrink-0';
                return;
            }
            var online = isPeerOnline(currentPeer) || Boolean(grp);
            if (statusEl) {
                statusEl.textContent = online ? (sanadUiLang === 'en' ? 'Active Session' : 'جلسة نشطة') : (sanadUiLang === 'en' ? 'Offline' : 'خارج الاتصال');
                statusEl.className = online ? 'text-[11px] font-semibold calm-sage-text shrink-0' : 'text-[11px] font-semibold text-[#9eb3be] shrink-0';
            }
            if (dotEl) {
                dotEl.className = online
                    ? 'w-2.5 h-2.5 rounded-full calm-sage-dot shrink-0'
                    : 'w-2.5 h-2.5 rounded-full bg-[#465b69] shrink-0';
            }
        }

        function getThreadMap() {
            if (!acctThreads[activeAcct]) acctThreads[activeAcct] = {};
            return acctThreads[activeAcct];
        }

        function ensureThreadEntry(ownerAcct, peerKey) {
            var o = cleanIdValue(ownerAcct || activeAcct) || activeAcct;
            var k = cleanIdValue(peerKey);
            if (!acctThreads[o]) acctThreads[o] = {};
            if (!k) return [];
            if (!acctThreads[o][k]) acctThreads[o][k] = [];
            return acctThreads[o][k];
        }

        function markCurrentThreadRead() {
            if (!currentPeer) return;
            var list = ensureThreadEntry(activeAcct, currentPeer);
            var changed = false;
            list.forEach(function(m) {
                if (m && m.from === 'them' && m.receipt !== 'read') {
                    m.receipt = 'read';
                    changed = true;
                }
            });
            if (changed) persistState();
            sendPacketWithFallback({
                type: 'msg_receipt',
                eventId: 'rcpt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                from: activeAcct,
                to: currentPeer,
                status: 'read'
            });
        }

        function renderReceiptTick(receiptState) {
            if (receiptState === 'read') return '<span class="text-[#8ec5e6] font-bold mr-1" title="تمت القراءة">✓✓</span>';
            if (receiptState === 'delivered') return '<span class="calm-sage-text font-bold mr-1" title="تم التسليم">✓✓</span>';
            return '<span class="text-[#c7d8e0]/80 font-bold mr-1" title="تم الإرسال">✓</span>';
        }

        function updateUnreadBadgesUI() {
            var total = 0;
            Object.keys(unreadByThread).forEach(function(k) { total += Number(unreadByThread[k] || 0); });
            var dot = document.getElementById('header-unread-dot');
            var navBadge = document.getElementById('nav-chats-badge');
            if (dot) { dot.textContent = toWesternDigits(total); dot.classList.toggle('hidden', total <= 0); }
            if (navBadge) { navBadge.textContent = toWesternDigits(total); navBadge.classList.toggle('hidden', total <= 0); }
        }

        function showLiveToast(senderId, bodyText, peerId) {
            toastPeerId = peerId;
            var displaySender = resolveContactName(senderId) || senderId || 'رسالة جديدة';
            var sEl = document.getElementById('toast-sender');
            var bEl = document.getElementById('toast-body');
            var box = document.getElementById('live-toast');
            if (sEl) sEl.textContent = displaySender;
            if (bEl) bEl.textContent = bodyText || '...';
            if (box) {
                box.classList.remove('hidden');
                clearTimeout(toastTimer);
                toastTimer = setTimeout(function() { box.classList.add('hidden'); }, 4500);
            }
            triggerSystemNotification('سند AI • ' + displaySender, bodyText);
        }

        function jumpToToastChat() {
            var box = document.getElementById('live-toast');
            if (box) box.classList.add('hidden');
            if (toastPeerId) choosePeer(toastPeerId);
        }

        function renderMsgs(searchFilter) {
            var box = document.getElementById('msgs-box');
            if (!box) return;
            if (!currentPeer) {
                box.innerHTML = '<div class="h-full flex items-center justify-center text-xs text-[#9eb3be] text-center px-4">' + (sanadUiLang === 'en' ? 'Enter an 88 code or phone number at the top to start chatting via Sanad.' : 'أدخل كود 88 أو رقماً في الأعلى لبدء دردشة مباشرة عبر منظومة سند.') + '</div>';
                return;
            }
            var q = normalizeStr(searchFilter || '');
            var list = (getThreadMap()[currentPeer] || []).filter(function(m) {
                if (!m || m.deleted) return false;
                if (!q) return true;
                return normalizeStr(m.text || '').indexOf(q) !== -1 || normalizeStr(m.fileName || '').indexOf(q) !== -1;
            });
            box.innerHTML = list.map(function(m) {
                var isMe = m.from === 'me';
                var media = '';
                var fileSizeTxt = m.fileSize ? (' • ' + formatBytesFast(m.fileSize)) : '';
                if (m.kind === 'audio' && m.mediaUrl) {
                    media = '<div class="mt-1"><audio controls preload="metadata" src="' + escapeHtml(m.mediaUrl) + '" class="w-56 max-w-full h-9"></audio></div>';
                } else if (m.kind === 'image' && (m.inlineDataUrl || m.mediaUrl)) {
                    var imgSrc = m.inlineDataUrl || m.mediaUrl;
                    media = '<img src="' + escapeHtml(imgSrc) + '" class="max-w-[210px] rounded-xl mt-1">';
                } else if (m.kind === 'file' && (m.mediaUrl || m.downloadUrl)) {
                    var openHref = m.mediaUrl || m.downloadUrl;
                    var dlHref = m.downloadUrl || m.mediaUrl;
                    var isPdf = /\\.pdf$/i.test(m.fileName || '') || m.mimeType === 'application/pdf';
                    media = '<div class="mt-1.5 bg-[#121d24]/90 border border-[#2c5c53] rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-xs">' +
                        '<div class="flex items-center gap-2 min-w-0">' +
                        '<i class="fa-solid ' + (isPdf ? 'fa-file-pdf text-[#e698a0]' : 'fa-file-lines text-[#8fd8c7]') + ' text-base shrink-0"></i>' +
                        '<div class="min-w-0">' +
                        '<div class="font-bold text-[#eef6f8] truncate">' + escapeHtml(m.fileName || 'ملف') + '</div>' +
                        '<div class="text-[10px] font-mono text-[#8fd8c7]">' + escapeHtml((isPdf ? 'PDF' : 'ملف') + fileSizeTxt) + '</div>' +
                        '</div></div>' +
                        '<div class="flex items-center gap-1.5 shrink-0">' +
                        '<a href="' + escapeHtml(openHref) + '" target="_blank" rel="noopener" class="bg-[#1d5b69] hover:bg-[#246d7d] text-white px-2 py-1 rounded-lg text-[10px] font-semibold">فتح</a>' +
                        '<a href="' + escapeHtml(dlHref) + '" download="' + escapeHtml(m.fileName || 'file') + '" class="bg-[#237a69] hover:bg-[#2a8f7b] text-white px-2 py-1 rounded-lg text-[10px] font-semibold">تنزيل</a>' +
                        '</div></div>';
                }
                var receiptHtml = isMe ? renderReceiptTick(m.receipt || 'sent') : '';
                var safeId = escapeJsSingle(m.id || '');
                var copyableText = m.text || m.fileName || '';

                var replyQuoteHtml = '';
                if (m.replyTo && (m.replyTo.snippet || m.replyTo.author)) {
                    replyQuoteHtml = '<div class="bg-black/25 border-r-2 border-[#52c7a8] rounded-lg px-2.5 py-1 mb-1.5 text-[11px] text-[#e6eff2]/95">' +
                        '<div class="font-bold text-[#8fd8c7] truncate">' + escapeHtml(m.replyTo.author || 'رسالة') + '</div>' +
                        '<div class="truncate text-[#c7d8e0]">' + escapeHtml(m.replyTo.snippet || '') + '</div>' +
                        '</div>';
                }

                var translatedHtml = '';
                if (translationsByMsgId[m.id]) {
                    translatedHtml = '<div class="mt-1.5 bg-[#121d24]/85 border border-[#2c5c53] rounded-lg px-2.5 py-1.5 text-xs text-[#8fd8c7]">' +
                        escapeHtml(translationsByMsgId[m.id]) +
                        '</div>';
                }

                var showTextBody = (m.kind !== 'file') && m.text;
                var isEn = (sanadUiLang === 'en');
                var actionsHtml = '<div class="flex items-center gap-2.5 text-[10px] text-[#c7d8e0]/85 mt-1.5 pt-1 border-t border-white/10 flex-wrap">' +
                    '<button type="button" onclick="setReplyTarget(\\'' + safeId + '\\')" class="hover:text-[#8fd8c7] flex items-center gap-0.5"><i class="fa-solid fa-reply"></i><span>' + (isEn ? 'Reply' : 'رد') + '</span></button>' +
                    (showTextBody ? '<button type="button" onclick="translateChatMessage(\\'' + safeId + '\\')" class="hover:text-[#7ad7be] flex items-center gap-0.5"><i class="fa-solid fa-language"></i><span>' + (isEn ? 'Translate' : 'ترجمة') + '</span></button>' : '') +
                    (showTextBody ? '<button type="button" onclick="speakMessageText(\\'' + safeId + '\\')" class="hover:text-[#8fd8c7] flex items-center gap-0.5"><i class="fa-solid fa-volume-high"></i><span>' + (isEn ? 'Read' : 'قراءة') + '</span></button>' : '') +
                    (copyableText ? '<button type="button" onclick="copyStringToClipboard(decodeURIComponent(\\'' + encodeURIComponent(copyableText) + '\\'), \\'تم النسخ\\')" class="hover:text-[#8fd8c7] flex items-center gap-0.5"><i class="fa-regular fa-copy"></i><span>' + (isEn ? 'Copy' : 'نسخ') + '</span></button>' : '') +
                    '<button type="button" onclick="openDeleteMsgModal(\\'' + safeId + '\\')" class="hover:text-[#e698a0] flex items-center gap-0.5 mr-auto"><i class="fa-solid fa-trash-can"></i><span>' + (isEn ? 'Delete' : 'حذف نهائي') + '</span></button>' +
                    '</div>';

                return '<div class="flex ' + (isMe ? 'justify-start' : 'justify-end') + '">' +
                    '<div class="max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow ' +
                    (isMe ? 'bg-[#1d5b69] text-white rounded-br-sm' : 'bg-[#17242d] border border-[#253845] text-[#e6eff2] rounded-bl-sm') + '">' +
                    replyQuoteHtml +
                    (showTextBody ? '<div class="sanad-msg-text whitespace-pre-wrap break-words">' + escapeHtml(m.text) + '</div>' : '') +
                    media +
                    translatedHtml +
                    actionsHtml +
                    '<div class="text-[10px] text-[#c7d8e0]/80 mt-1 text-left flex items-center justify-end gap-1">' +
                    '<span>' + escapeHtml(m.sentAt || '') + '</span>' + receiptHtml +
                    '</div></div></div>';
            }).join('');
            box.scrollTop = box.scrollHeight;
        }

        function toggleVoiceRecording() {
            if (mediaRecorderInstance && mediaRecorderInstance.state === 'recording') {
                finishVoiceRecordingAndSend();
            } else {
                startVoiceRecording();
            }
        }

        function startVoiceRecording() {
            if (!currentPeer) return copyStringToClipboard('', 'اختر أو أدخل كوداً أولاً');
            if (isPeerBlocked(currentPeer)) return copyStringToClipboard('', 'هذا الطرف محظور');
            if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
                return copyStringToClipboard('', 'المتصفح لا يدعم التسجيل الصوتي المباشر');
            }
            voiceRecordCancelled = false;
            audioRecordChunks = [];
            voiceRecSeconds = 0;

            navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
                .then(function(stream) {
                    audioRecordStream = stream;
                    mediaRecorderInstance = new MediaRecorder(stream);
                    mediaRecorderInstance.ondataavailable = function(ev) {
                        if (ev.data && ev.data.size > 0) audioRecordChunks.push(ev.data);
                    };
                    mediaRecorderInstance.onstop = function() {
                        clearInterval(voiceRecInterval);
                        document.getElementById('voice-rec-bar').classList.add('hidden');
                        if (audioRecordStream) {
                            audioRecordStream.getTracks().forEach(function(t) { try { t.stop(); } catch (e) {} });
                            audioRecordStream = null;
                        }
                        if (voiceRecordCancelled) return;
                        var blob = new Blob(audioRecordChunks, { type: mediaRecorderInstance.mimeType || 'audio/webm' });
                        if (!blob.size) return;
                        var reader = new FileReader();
                        reader.onload = function() {
                            sendAudioMsgData(reader.result);
                        };
                        reader.readAsDataURL(blob);
                    };

                    mediaRecorderInstance.start();
                    document.getElementById('voice-rec-bar').classList.remove('hidden');
                    document.getElementById('voice-rec-timer').textContent = '00:00';
                    voiceRecInterval = setInterval(function() {
                        voiceRecSeconds += 1;
                        var el = document.getElementById('voice-rec-timer');
                        if (el) el.textContent = formatSecondsTimer(voiceRecSeconds);
                    }, 1000);
                })
                .catch(function() {
                    copyStringToClipboard('', 'يرجى السماح بالوصول إلى الميكروفون');
                });
        }

        function cancelVoiceRecording() {
            voiceRecordCancelled = true;
            if (mediaRecorderInstance && mediaRecorderInstance.state !== 'inactive') {
                try { mediaRecorderInstance.stop(); } catch (e) {}
            }
        }

        function finishVoiceRecordingAndSend() {
            voiceRecordCancelled = false;
            if (mediaRecorderInstance && mediaRecorderInstance.state !== 'inactive') {
                try { mediaRecorderInstance.stop(); } catch (e) {}
            }
        }

        function sendAudioMsgData(dataUrl) {
            if (!dataUrl || !currentPeer) return;
            var replySnapshot = activeReplyTarget ? Object.assign({}, activeReplyTarget) : null;
            clearReplyTarget();
            var msgObj = {
                id: 'aud-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                from: 'me',
                senderName: activeAcct,
                kind: 'audio',
                text: '',
                mediaUrl: dataUrl,
                replyTo: replySnapshot,
                sentAt: formatTimeShort(),
                receipt: isPeerOnline(currentPeer) ? 'delivered' : 'sent'
            };
            ensureThreadEntry(activeAcct, currentPeer).push(msgObj);
            persistState();
            renderMsgs();

            var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
            var targets = grp ? grp.members.filter(function(x) { return normalizeStr(x) !== normalizeStr(activeAcct); }) : [currentPeer];
            targets.forEach(function(t) {
                sendPacketWithFallback({
                    type: 'chat_message',
                    eventId: 'amsg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: activeAcct,
                    senderName: activeAcct,
                    to: cleanIdValue(t),
                    groupId: grp ? grp.id : null,
                    msg: Object.assign({}, msgObj, { from: 'them', receipt: 'delivered' })
                });
            });
        }

        function autoResizeComposer(el) {
            if (!el) return;
            el.style.height = 'auto';
            el.style.height = Math.min(el.scrollHeight, 112) + 'px';
        }

        function sendTextMsg() {
            var inp = document.getElementById('msg-box-input');
            if (!inp) return;
            var txt = inp.value.trim();
            if (!txt) return;
            if (!currentPeer) return copyStringToClipboard('', 'اختر أو أدخل كوداً أولاً');
            if (isPeerBlocked(currentPeer)) return copyStringToClipboard('', 'هذا الطرف محظور');

            var replySnapshot = activeReplyTarget ? Object.assign({}, activeReplyTarget) : null;
            clearReplyTarget();

            var msgObj = {
                id: 'm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                from: 'me',
                senderName: activeAcct,
                kind: 'text',
                text: txt,
                replyTo: replySnapshot,
                sentAt: formatTimeShort(),
                receipt: isPeerOnline(currentPeer) ? 'delivered' : 'sent'
            };
            ensureThreadEntry(activeAcct, currentPeer).push(msgObj);
            inp.value = '';
            autoResizeComposer(inp);
            persistState();
            renderMsgs();

            var grp = sanadGroups.find(function(g) { return normalizeStr(g.id) === normalizeStr(currentPeer); });
            var targets = grp ? grp.members.filter(function(x) { return normalizeStr(x) !== normalizeStr(activeAcct); }) : [currentPeer];
            targets.forEach(function(t) {
                sendPacketWithFallback({
                    type: 'chat_message',
                    eventId: 'msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: activeAcct,
                    senderName: activeAcct,
                    to: cleanIdValue(t),
                    groupId: grp ? grp.id : null,
                    msg: Object.assign({}, msgObj, { from: 'them', receipt: 'delivered' })
                });
            });
        }

        function askSanadAI(mode) {
            var inp = document.getElementById('ai-q');
            var log = document.getElementById('ai-log');
            if (!inp || !inp.value.trim() || !log) return;
            var q = inp.value.trim();
            inp.value = '';
            var prefix = (mode === 'polish_en') ? 'EN Polish' : (sanadUiLang === 'en' ? 'You' : 'أنت');
            log.innerHTML += '<div class="bg-[#1d5b69]/70 text-white px-2.5 py-1.5 rounded-lg">' + escapeHtml(prefix) + ': ' + escapeHtml(q) + '</div>';
            var pendingId = 'ai-wait-' + Date.now();
            log.innerHTML += '<div id="' + pendingId + '" class="bg-[#17242d] border border-[#253845] text-[#8fd8c7] px-2.5 py-1.5 rounded-lg">جاري التفكير والرد...</div>';
            log.scrollTop = log.scrollHeight;

            safeFetchWithTimeout('/api/ai/chat', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ prompt: q, mode: mode || 'chat' })
            }, 8000)
            .then(function(r) { return r.json(); })
            .then(function(data) {
                var el = document.getElementById(pendingId);
                var ans = (data && data.reply) ? data.reply : 'تم استلام سؤالك.';
                if (el) el.textContent = 'سند AI: ' + ans;
                log.scrollTop = log.scrollHeight;
            })
            .catch(function() {
                var el = document.getElementById(pendingId);
                if (el) el.textContent = 'سند AI: تم استلام سؤالك بخصوص «' + q + '».';
                log.scrollTop = log.scrollHeight;
            });
        }

        function onCallDialInput() {
            var inp = document.getElementById('call-input');
            var prev = document.getElementById('call-resolved-preview');
            var raw = cleanIdValue(inp ? inp.value : '');
            if (prev) prev.textContent = raw ? resolveContactName(raw) : '';
        }

        function startDialedCall(mode) {
            var inp = document.getElementById('call-input');
            var raw = cleanIdValue(inp ? inp.value : '');
            launchCall(mode, raw || currentPeer);
        }

        function ensurePeerConnection(targetPeerId) {
            if (pc) return pc;
            var RTCPeer = window.RTCPeerConnection || window.webkitRTCPeerConnection;
            pc = new RTCPeer(ICE_SERVERS);
            if (localStream) localStream.getTracks().forEach(function(t) { pc.addTrack(t, localStream); });
            pc.ontrack = function(ev) {
                var stream = ev.streams && ev.streams[0];
                if (!stream) return;
                var remAudio = document.getElementById('remote-audio-el');
                var remVid = document.getElementById('remote-video-el');
                if (remAudio) { remAudio.srcObject = stream; remAudio.play().catch(function() {}); }
                if (activeCallMode === 'video' && remVid) { remVid.srcObject = stream; remVid.classList.remove('hidden'); remVid.play().catch(function() {}); }
            };
            pc.onicecandidate = function(ev) {
                if (ev.candidate && targetPeerId) {
                    sendPacketWithFallback({
                        type: 'call_signal',
                        eventId: 'ice-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                        from: activeAcct,
                        to: targetPeerId,
                        signalType: 'ice',
                        candidate: ev.candidate
                    });
                }
            };
            pc.onconnectionstatechange = function() {
                var st = document.getElementById('call-status-msg');
                if (!pc || !st) return;
                if (pc.connectionState === 'connected') {
                    st.textContent = 'متصل عبر منظومة سند';
                    clearInterval(callDurationTimer);
                    callSeconds = 0;
                    callDurationTimer = setInterval(function() {
                        callSeconds += 1;
                        var el = document.getElementById('call-timer-el');
                        if (el) el.textContent = formatSecondsTimer(callSeconds);
                    }, 1000);
                }
            };
            return pc;
        }

        function launchCall(mode, targetId) {
            var peer = cleanIdValue(targetId || currentPeer);
            if (!peer) return copyStringToClipboard('', 'اختر أو اكتب كوداً أو رقماً أولاً');
            if (isPeerBlocked(peer)) return copyStringToClipboard('', 'هذا الطرف محظور');
            activeCallPeerId = peer;
            activeCallMode = mode === 'video' ? 'video' : 'audio';
            micMuted = false;

            document.getElementById('call-peer-title').textContent = resolveContactName(peer);
            document.getElementById('call-status-msg').textContent = 'جاري الاتصال...';
            document.getElementById('call-timer-el').textContent = '00:00';
            document.getElementById('accept-btn').classList.add('hidden');
            document.getElementById('voice-call-card').classList.toggle('hidden', activeCallMode === 'video');
            document.getElementById('call-modal').classList.remove('hidden');

            var mediaReq = { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: activeCallMode === 'video' };
            navigator.mediaDevices.getUserMedia(mediaReq).then(function(stream) {
                localStream = stream;
                if (activeCallMode === 'video') {
                    var locVid = document.getElementById('local-video-el');
                    if (locVid) { locVid.srcObject = stream; locVid.classList.remove('hidden'); }
                }
                var conn = ensurePeerConnection(peer);
                return conn.createOffer().then(function(offer) {
                    return conn.setLocalDescription(offer).then(function() {
                        sendPacketWithFallback({
                            type: 'call_signal',
                            eventId: 'offer-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                            from: activeAcct,
                            to: peer,
                            signalType: 'offer',
                            mode: activeCallMode,
                            sdp: offer
                        });
                    });
                });
            }).catch(function() {
                document.getElementById('call-status-msg').textContent = 'تعذر الوصول للكاميرا أو الميكروفون';
            });
        }

        function handleIncomingCallSignal(pkt) {
            if (!pkt || !pkt.from || isPeerBlocked(pkt.from)) return;
            if (pkt.signalType === 'offer') {
                pendingOfferData = pkt;
                activeCallPeerId = pkt.from;
                activeCallMode = pkt.mode === 'video' ? 'video' : 'audio';
                document.getElementById('call-peer-title').textContent = resolveContactName(pkt.from);
                document.getElementById('call-status-msg').textContent = 'مكالمة واردة...';
                document.getElementById('accept-btn').classList.remove('hidden');
                document.getElementById('call-modal').classList.remove('hidden');
                triggerSystemNotification('سند AI • مكالمة واردة', 'مكالمة من ' + resolveContactName(pkt.from));
            } else if (pkt.signalType === 'answer' && pc) {
                pc.setRemoteDescription(new RTCSessionDescription(pkt.sdp)).catch(function() {});
                document.getElementById('call-status-msg').textContent = 'تم الرد';
            } else if (pkt.signalType === 'ice' && pkt.candidate) {
                var cand = new RTCIceCandidate(pkt.candidate);
                if (pc && pc.remoteDescription) pc.addIceCandidate(cand).catch(function() {});
                else pendingIceCandidates.push(cand);
            } else if (pkt.signalType === 'hangup') {
                cleanupCallResources();
            }
        }

        function answerCall() {
            if (!pendingOfferData) return;
            var offerPkt = pendingOfferData;
            pendingOfferData = null;
            document.getElementById('accept-btn').classList.add('hidden');
            navigator.mediaDevices.getUserMedia({ audio: true, video: activeCallMode === 'video' }).then(function(stream) {
                localStream = stream;
                var conn = ensurePeerConnection(offerPkt.from);
                return conn.setRemoteDescription(new RTCSessionDescription(offerPkt.sdp)).then(function() {
                    pendingIceCandidates.forEach(function(c) { conn.addIceCandidate(c).catch(function() {}); });
                    pendingIceCandidates = [];
                    return conn.createAnswer();
                }).then(function(ans) {
                    return conn.setLocalDescription(ans).then(function() {
                        sendPacketWithFallback({
                            type: 'call_signal',
                            eventId: 'ans-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                            from: activeAcct,
                            to: offerPkt.from,
                            signalType: 'answer',
                            sdp: ans
                        });
                    });
                });
            }).catch(function() {});
        }

        function toggleMuteTrack() {
            micMuted = !micMuted;
            if (localStream) localStream.getAudioTracks().forEach(function(t) { t.enabled = !micMuted; });
            var ic = document.getElementById('mute-icon');
            if (ic) ic.className = micMuted ? 'fa-solid fa-microphone-slash text-[#e698a0]' : 'fa-solid fa-microphone';
        }

        function endActiveCall() {
            if (activeCallPeerId) {
                sendPacketWithFallback({
                    type: 'call_signal',
                    eventId: 'end-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
                    from: activeAcct,
                    to: activeCallPeerId,
                    signalType: 'hangup'
                });
            }
            cleanupCallResources();
        }

        function cleanupCallResources() {
            clearInterval(callDurationTimer);
            callSeconds = 0;
            pendingOfferData = null;
            pendingIceCandidates = [];
            activeCallPeerId = null;
            if (pc) { try { pc.close(); } catch (e) {} pc = null; }
            if (localStream) { localStream.getTracks().forEach(function(t) { try { t.stop(); } catch (e) {} }); localStream = null; }
            var remAudio = document.getElementById('remote-audio-el');
            var remVid = document.getElementById('remote-video-el');
            var locVid = document.getElementById('local-video-el');
            if (remAudio) remAudio.srcObject = null;
            if (remVid) { remVid.srcObject = null; remVid.classList.add('hidden'); }
            if (locVid) { locVid.srcObject = null; locVid.classList.add('hidden'); }
            var modal = document.getElementById('call-modal');
            if (modal) modal.classList.add('hidden');
        }

        function setWsStatus(state) {
            var dot = document.getElementById('ws-dot');
            var lbl = document.getElementById('ws-label');
            var dict = SANAD_I18N[sanadUiLang] || SANAD_I18N.ar;
            if (!dot || !lbl) return;
            if (state === 'online') {
                dot.className = 'w-2 h-2 rounded-full calm-sage-dot shrink-0';
                lbl.className = 'calm-sage-text font-semibold truncate';
                lbl.textContent = dict.wsOnline;
            } else {
                dot.className = 'w-2 h-2 rounded-full bg-[#d4a359] animate-pulse shrink-0';
                lbl.className = 'text-[#e0bd78] font-medium truncate';
                lbl.textContent = dict.wsReconnecting;
            }
        }

        function isMineId(id) {
            var n = normalizeStr(id);
            if (!n) return false;
            return myAccts.some(function(a) { return normalizeStr(a) === n; });
        }

        function handleIncomingPacket(pkt) {
            if (!pkt || typeof pkt !== 'object') return;
            if (pkt.eventId) {
                if (seenEventIds.has(pkt.eventId)) return;
                seenEventIds.add(pkt.eventId);
                if (seenEventIds.size > 4000) {
                    var arr = Array.from(seenEventIds).slice(-2000);
                    seenEventIds = new Set(arr);
                }
            }
            if (typeof pkt.cursor === 'number' && pkt.cursor > lastSyncCursor) {
                lastSyncCursor = pkt.cursor;
                persistState();
            }
            if (pkt.type === 'online_users' && Array.isArray(pkt.ids)) {
                onlinePeers = new Set(pkt.ids.filter(function(id) { return !isPeerBlocked(id); }));
                renderPeerHeader();
                renderPresence();
                return;
            }
            if (pkt.from && isPeerBlocked(pkt.from)) return;
            if (pkt.from && isMineId(pkt.from) && pkt.type !== 'msg_receipt') return;

            if (pkt.type === 'delete_message' && pkt.msgId) {
                var threadKey = pkt.groupId ? pkt.groupId : pkt.from;
                var dList = ensureThreadEntry(activeAcct, threadKey);
                var dIdx = dList.findIndex(function(m) { return m && m.id === pkt.msgId; });
                if (dIdx !== -1) {
                    dList.splice(dIdx, 1);
                    persistState();
                    if (normalizeStr(currentPeer) === normalizeStr(threadKey)) renderMsgs();
                }
                return;
            }

            if (pkt.type === 'chat_message' && pkt.msg) {
                var tKey = pkt.groupId ? pkt.groupId : pkt.from;
                if (!tKey) return;
                var list = ensureThreadEntry(activeAcct, tKey);
                if (!list.some(function(m) { return m && m.id === pkt.msg.id; })) {
                    list.push(Object.assign({}, pkt.msg, { from: 'them', receipt: 'delivered' }));
                    persistState();
                    var isViewingThisThread = (window.__sanadCurrentTab === 'chats' && normalizeStr(currentPeer) === normalizeStr(tKey) && document.visibilityState === 'visible');
                    if (isViewingThisThread) {
                        renderMsgs();
                        markCurrentThreadRead();
                    } else {
                        var uKey = normalizeStr(tKey);
                        unreadByThread[uKey] = (unreadByThread[uKey] || 0) + 1;
                        updateUnreadBadgesUI();
                        showLiveToast(pkt.senderName || pkt.from, pkt.msg.text || (pkt.msg.kind === 'audio' ? 'رسالة صوتية' : (pkt.msg.fileName || 'مرفق')), tKey);
                    }
                }
            } else if (pkt.type === 'msg_receipt' && pkt.from) {
                var rList = ensureThreadEntry(activeAcct, pkt.from);
                var changed = false;
                rList.forEach(function(m) {
                    if (m && m.from === 'me' && m.receipt !== 'read') { m.receipt = 'read'; changed = true; }
                });
                if (changed) { persistState(); if (normalizeStr(currentPeer) === normalizeStr(pkt.from)) renderMsgs(); }
            } else if (pkt.type === 'call_signal') {
                handleIncomingCallSignal(pkt);
            }
        }

        function sendPacketWithFallback(payload) {
            var enriched = Object.assign({}, payload, {
                eventId: payload.eventId || ('cl-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)),
                from: payload.from || activeAcct
            });
            var sentOverWs = false;
            if (ws && ws.readyState === WebSocket.OPEN) {
                try { ws.send(JSON.stringify(enriched)); sentOverWs = true; } catch (e) {}
            }
            safeFetchWithTimeout('/api/sync/push', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(enriched)
            }, 4000).then(function(r) { return r.json(); }).then(function(res) {
                if (res && typeof res.cursor === 'number' && res.cursor > lastSyncCursor) {
                    lastSyncCursor = res.cursor;
                    persistState();
                }
            }).catch(function() {});
            return sentOverWs;
        }

        function syncPresenceNow() {
            var allIds = Array.from(new Set([activeAcct].concat(myAccts).map(cleanIdValue).filter(Boolean)));
            sendPacketWithFallback({
                type: 'register_ids',
                activeId: activeAcct,
                ids: allIds,
                blockedIds: Array.from(blockedIdsSet)
            });
        }

        function pollServerEventsOnce() {
            if (pollInFlight) return Promise.resolve();
            pollInFlight = true;
            var allIds = Array.from(new Set([activeAcct].concat(myAccts).map(cleanIdValue).filter(Boolean)));
            var q = '/api/sync/pull?ids=' + encodeURIComponent(allIds.join(',')) + '&cursor=' + encodeURIComponent(String(lastSyncCursor));
            return safeFetchWithTimeout(q, { cache: 'no-store' }, 4500)
                .then(function(r) { return r.json(); })
                .then(function(data) {
                    if (!data) return;
                    if (Array.isArray(data.onlineIds)) {
                        onlinePeers = new Set(data.onlineIds.filter(function(id) { return !isPeerBlocked(id); }));
                        renderPeerHeader();
                        renderPresence();
                    }
                    if (Array.isArray(data.events)) {
                        data.events.forEach(function(ev) { handleIncomingPacket(ev); });
                    }
                    if (typeof data.cursor === 'number' && data.cursor > lastSyncCursor) {
                        lastSyncCursor = data.cursor;
                        persistState();
                    }
                })
                .catch(function() {})
                .finally(function() { pollInFlight = false; });
        }

        function connectWs() {
            clearTimeout(reconnectTimer);
            var proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
            try { ws = new WebSocket(proto + '//' + location.host); } catch (e) { setWsStatus('offline'); return; }
            ws.onopen = function() {
                setWsStatus('online');
                syncPresenceNow();
                pollServerEventsOnce();
            };
            ws.onmessage = function(ev) {
                try { handleIncomingPacket(JSON.parse(ev.data)); } catch (e) {}
            };
            ws.onclose = function() {
                setWsStatus('offline');
                reconnectTimer = setTimeout(connectWs, 2500);
            };
            ws.onerror = function() { setWsStatus('offline'); };
        }

        function reconnectNow() {
            setWsStatus('offline');
            try { if (ws) ws.close(); } catch (e) {}
            connectWs();
            pollServerEventsOnce();
            copyStringToClipboard('', 'جاري تحديث الربط الفوري');
        }

        function openIdentityQrModal() {
            var m = document.getElementById('identity-qr-modal');
            var idEl = document.getElementById('qr-modal-acct-id');
            if (idEl) idEl.textContent = formatIdentityBadge(activeAcct);
            if (m) m.classList.remove('hidden');
        }
        function closeIdentityQrModal() { var m = document.getElementById('identity-qr-modal'); if (m) m.classList.add('hidden'); }
        function connectFromQrOrCodeInput() {
            var inp = document.getElementById('qr-manual-code-input');
            var val = cleanIdValue(inp ? inp.value : '');
            if (!val) return;
            closeIdentityQrModal();
            choosePeer(val);
        }

        loadSavedState();
        applyLanguageMode(sanadUiLang, false);
        loadRealPrayerSchedule();
        refreshWeatherAndMarine();
        connectWs();
        pollServerEventsOnce();

        var initialHashMatch = (location.hash || '').match(/^#tab-(chats|groups|accounts|contacts|calls|ai)$/);
        if (initialHashMatch && initialHashMatch[1]) {
            setPane(initialHashMatch[1], true);
        } else {
            applySanadPaneDisplay('chats');
        }

        setInterval(function() {
            syncPresenceNow();
            pollServerEventsOnce();
            checkRealAutoSchedule();
        }, 4000);

        setInterval(function() {
            loadRealPrayerSchedule();
            refreshWeatherAndMarine();
        }, 30 * 60 * 1000);

        setInterval(function() {
            checkForSystemUpdate(false);
        }, 120000);

        document.addEventListener('visibilitychange', function() {
            if (document.visibilityState === 'visible') {
                syncPresenceNow();
                pollServerEventsOnce();
                checkRealAutoSchedule();
                if (window.__sanadCurrentTab === 'chats') markCurrentThreadRead();
            }
        });
    </script>
</body>
</html>`;

// ============================================================================
// 7. خادم HTTP + WebSocket الموحد (مع البث المباشر والملفات والـ PWA والـ APIs)
// ============================================================================
const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = reqUrl.pathname || '/';

    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (pathname === '/healthz') {
        return sendJson(res, 200, {
            ok: true,
            app: 'Sanad AI',
            systemName: SYSTEM_SCIENTIFIC_NAME,
            version: APP_VERSION,
            uptimeSec: Math.floor(process.uptime()),
            timestamp: new Date().toISOString()
        });
    }

    if (pathname === '/sanad-radio-playlist.js') {
        res.writeHead(200, {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate'
        });
        return res.end(buildDynamicPlaylistJsContent());
    }

    if (pathname === '/sanad-radio.m3u') {
        res.writeHead(200, {
            'Content-Type': 'audio/x-mpegurl; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate'
        });
        return res.end(buildDynamicM3uContent());
    }

    if (pathname === '/manifest.json') {
        res.writeHead(200, {
            'Content-Type': 'application/manifest+json; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate'
        });
        return res.end(manifestPayload);
    }

    if (pathname === '/sw.js') {
        res.writeHead(200, {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Cache-Control': 'no-cache, no-store, must-revalidate'
        });
        return res.end(swContent);
    }

    if (
        pathname === '/icon.svg' ||
        pathname === '/icon-192.png' ||
        pathname === '/icon-512.png' ||
        pathname === '/apple-touch-icon.png' ||
        pathname === '/apple-touch-icon-180x180.png' ||
        pathname === '/favicon.png'
    ) {
        try {
            const asset = getIconAssetForRoute(pathname);
            if (asset && asset.buffer) {
                res.writeHead(200, {
                    'Content-Type': asset.mimeType || 'image/png',
                    'Cache-Control': 'no-cache, no-store, must-revalidate'
                });
                return res.end(asset.buffer);
            }
        } catch (e) {}
    }

    const mediaExt = path.extname(pathname).toLowerCase();
    if (MEDIA_MIME_TYPES[mediaExt] || pathname === '/sanad-adhan.mp3') {
        const resolvedMedia = resolveSafeMediaFilePath(pathname);
        if (resolvedMedia && fs.existsSync(resolvedMedia) && fs.statSync(resolvedMedia).isFile()) {
            const stat = fs.statSync(resolvedMedia);
            const mime = MEDIA_MIME_TYPES[mediaExt] || 'audio/mpeg';
            const rangeHeader = req.headers.range;
            if (rangeHeader) {
                const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
                const start = match ? Number(match[1]) : 0;
                const end = match && match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
                if (start <= end && start < stat.size) {
                    res.writeHead(206, {
                        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
                        'Accept-Ranges': 'bytes',
                        'Content-Length': end - start + 1,
                        'Content-Type': mime
                    });
                    return fs.createReadStream(resolvedMedia, { start, end }).pipe(res);
                }
            }
            res.writeHead(200, {
                'Content-Length': stat.size,
                'Accept-Ranges': 'bytes',
                'Content-Type': mime
            });
            return fs.createReadStream(resolvedMedia).pipe(res);
        }
        res.writeHead(204, { 'Content-Type': MEDIA_MIME_TYPES[mediaExt] || 'audio/mpeg' });
        return res.end();
    }

    if (req.method === 'POST' && pathname === '/api/files/upload') {
        try {
            const body = await readJsonBody(req);
            const stored = storeUploadedAttachmentOnServer(body || {});
            if (!stored.ok) {
                return sendJson(res, 400, { ok: false, message: stored.message });
            }
            return sendJson(res, 200, stored);
        } catch (err) {
            if (err && err.message === 'PAYLOAD_TOO_LARGE') {
                return sendJson(res, 413, { ok: false, message: 'حجم الملف يتجاوز الحد المسموح.' });
            }
            return sendJson(res, 400, { ok: false, message: 'تعذر قراءة بيانات الملف.' });
        }
    }

    if (req.method === 'GET' && pathname.startsWith('/api/files/')) {
        const rawFileId = decodeURIComponent(pathname.slice('/api/files/'.length)).replace(/[^a-zA-Z0-9._-]/g, '');
        if (!rawFileId) return sendJson(res, 400, { ok: false, message: 'معرّف الملف غير صالح.' });
        try {
            const entries = fs.readdirSync(UPLOADS_DIR);
            const matchedFile = entries.find(fn => fn === rawFileId || fn.startsWith(rawFileId + '.'));
            if (!matchedFile) return sendJson(res, 404, { ok: false, message: 'الملف غير موجود على السيرفر.' });
            const fullPath = path.join(UPLOADS_DIR, matchedFile);
            const ext = path.extname(matchedFile).toLowerCase();
            const mime = SAFE_UPLOAD_MIME_BY_EXT[ext] || 'application/octet-stream';
            const stat = fs.statSync(fullPath);
            const forceDownload = reqUrl.searchParams.get('download') === '1';
            const safeDownloadName = sanitizeAttachmentFileName(matchedFile);
            res.writeHead(200, {
                'Content-Type': mime,
                'Content-Length': stat.size,
                'Content-Disposition': `${forceDownload ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(safeDownloadName)}`,
                'Cache-Control': 'private, max-age=3600'
            });
            return fs.createReadStream(fullPath).pipe(res);
        } catch (e) {
            return sendJson(res, 500, { ok: false, message: 'خطأ في قراءة الملف.' });
        }
    }

    if (req.method === 'GET' && pathname === '/api/geo/dial-code') {
        const geo = await detectCountryDialCode(req);
        return sendJson(res, 200, geo);
    }

    if (req.method === 'POST' && pathname === '/api/codes/generate-88') {
        try {
            const body = await readJsonBody(req);
            const requesterId = String(body.requesterId || getClientIp(req) || 'anon').trim();
            const isAdminAuth = verifyAdminSecretPin(body.adminPin);
            const quota = checkAndConsumeQuota(requesterId, isAdminAuth);
            if (!quota.allowed) {
                return sendJson(res, 429, { ok: false, message: quota.reason });
            }
            const code = generateControlled88CodeServer(requesterId, isAdminAuth);
            if (body.assignToAccount) {
                adminAssignedCodes[normIdServer(body.assignToAccount)] = code;
                scheduleServerStateSave();
            }
            return sendJson(res, 200, {
                ok: true,
                code,
                displayCode: formatCodeDisplayServer(code),
                remaining: quota.remaining,
                maxPer24h: isAdminAuth ? MAX_ADMIN_CODES_PER_24H : MAX_CODES_PER_REQUESTER_24H
            });
        } catch (err) {
            return sendJson(res, 500, { ok: false, message: 'تعذر توليد كود 88 حالياً.' });
        }
    }

    if (req.method === 'POST' && pathname === '/api/codes/assign-special') {
        try {
            const body = await readJsonBody(req);
            const result = assignSilentSpecialBinding({
                targetNumber: body.targetNumber,
                specialCode: body.specialCode,
                ownerAcct: body.ownerAcct,
                deviceHint: body.deviceHint
            });
            if (!result.ok) return sendJson(res, 400, result);
            return sendJson(res, 200, result);
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'بيانات الربط غير صالحة.' });
        }
    }

    if (req.method === 'POST' && pathname === '/api/invites/dispatch') {
        try {
            const body = await readJsonBody(req);
            const dispatched = await dispatchAutoInviteAndCode(body || {});
            return sendJson(res, 200, dispatched);
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر إرسال الدعوة والكود.' });
        }
    }

    if (req.method === 'POST' && pathname === '/api/auth/request-code') {
        try {
            const body = await readJsonBody(req);
            const phone = toWesternDigitsServer(body.phone || '').trim();
            const channel = String(body.channel || 'sms').trim();
            if (!phone || phone.replace(/\D/g, '').length < 6) {
                return sendJson(res, 400, { ok: false, message: 'يرجى إدخال رقم هاتف صحيح.' });
            }
            const otpCode = String(crypto.randomInt(100000, 1000000));
            const expiresAt = Date.now() + OTP_TTL_MS;
            pendingVerifications.set(normIdServer(phone), {
                codeHash: hashOtpCode(otpCode),
                expiresAt,
                attemptsLeft: OTP_MAX_ATTEMPTS
            });
            const delivery = await dispatchSanadPhoneOtp({ phone, channel, code: otpCode });
            const ttlSec = Math.floor(OTP_TTL_MS / 1000);
            return sendJson(res, 200, {
                ok: true,
                phone,
                channel: delivery.channel,
                deliveredViaGateway: delivery.deliveredViaGateway,
                ttlSeconds: ttlSec,
                expiresAt,
                guidanceText: delivery.guidanceText,
                message: delivery.deliveredViaGateway
                    ? `تم إرسال رمز التحقق إلى ${phone} عبر نظام سند (${delivery.channel})؛ صالح لمدة ${ttlSec} ثانية.`
                    : `تم تجهيز رمز التحقق للرقم ${phone} (${delivery.channel})؛ صالح لمدة ${ttlSec} ثانية.`
            });
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر إرسال رمز التحقق.' });
        }
    }

    if (req.method === 'POST' && pathname === '/api/auth/verify-code') {
        try {
            const body = await readJsonBody(req);
            const phoneKey = normIdServer(body.phone || '');
            const code = toWesternDigitsServer(body.code || '').trim();
            const rec = pendingVerifications.get(phoneKey);
            if (!rec) {
                return sendJson(res, 400, { ok: false, message: 'لا يوجد طلب تفعيل نشط لهذا الرقم.' });
            }
            if (Date.now() > rec.expiresAt) {
                pendingVerifications.delete(phoneKey);
                return sendJson(res, 400, { ok: false, message: 'انتهت صلاحية رمز التحقق (مدة الصلاحية دقيقة واحدة)؛ اطلب رمزاً جديداً.' });
            }
            if (rec.attemptsLeft <= 0) {
                pendingVerifications.delete(phoneKey);
                return sendJson(res, 429, { ok: false, message: 'تم تجاوز الحد الأقصى لمحاولات التحقق.' });
            }
            if (hashOtpCode(code) !== rec.codeHash) {
                rec.attemptsLeft -= 1;
                return sendJson(res, 400, { ok: false, message: `رمز التحقق غير صحيح (المحاولات المتبقية: ${rec.attemptsLeft}).` });
            }
            pendingVerifications.delete(phoneKey);
            return sendJson(res, 200, { ok: true, phone: body.phone, verifiedAt: Date.now() });
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'تعذر التحقق من الرمز.' });
        }
    }

    if (req.method === 'POST' && pathname === '/api/ai/chat') {
        try {
            const body = await readJsonBody(req);
            const reply = await generateAiAssistantReply(body.prompt || '', body.mode || 'chat');
            return sendJson(res, 200, { ok: true, reply });
        } catch (err) {
            return sendJson(res, 200, { ok: true, reply: 'مساعد سند AI جاهز لخدمتك.' });
        }
    }

    if (req.method === 'POST' && pathname === '/api/ai/translate') {
        try {
            const body = await readJsonBody(req);
            const translated = await translateTextSmart(body.text || '', body.targetLang || 'en');
            return sendJson(res, 200, { ok: true, translated });
        } catch (err) {
            return sendJson(res, 200, { ok: true, translated: '' });
        }
    }

    if (req.method === 'POST' && pathname === '/api/sync/push') {
        try {
            const body = await readJsonBody(req);
            processIncomingPacket(body, null);
            return sendJson(res, 200, { ok: true, cursor: eventCursor });
        } catch (err) {
            return sendJson(res, 400, { ok: false, message: 'حزمة المزامنة غير صالحة.' });
        }
    }

    if (req.method === 'GET' && pathname === '/api/sync/pull') {
        const rawIds = String(reqUrl.searchParams.get('ids') || '');
        const sinceCursor = Math.max(0, Number(reqUrl.searchParams.get('cursor') || '0') || 0);
        const myIds = rawIds.split(',').map(normIdServer).filter(Boolean);
        touchPresenceIds(myIds);

        const matchingEvents = syncEvents.filter(ev => {
            if (!ev || typeof ev.cursor !== 'number' || ev.cursor <= sinceCursor) return false;
            const evFrom = normIdServer(ev.from);
            const evTo = normIdServer(ev.to);
            if (evFrom && myIds.includes(evFrom) && ev.type !== 'msg_receipt') return false;
            if (evTo && myIds.includes(evTo)) return !isBlockedServer(evFrom, evTo);
            if (ev.broadcast) return true;
            return false;
        });

        return sendJson(res, 200, {
            ok: true,
            cursor: eventCursor,
            onlineIds: getOnlineIdsList(),
            events: matchingEvents
        });
    }

    res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache, no-store, must-revalidate'
    });
    return res.end(htmlContent);
});

wss = new WebSocketServer({ server });

wss.on('connection', wsClient => {
    wsClient._sanadIds = new Set();
    wsClient.send(JSON.stringify({ type: 'online_users', ids: getOnlineIdsList() }));

    wsClient.on('message', rawMsg => {
        try {
            const parsed = JSON.parse(String(rawMsg || ''));
            processIncomingPacket(parsed, wsClient);
        } catch (e) {}
    });

    wsClient.on('close', () => {
        if (wsClient._sanadIds) {
            wsClient._sanadIds.forEach(id => {
                const s = presenceMap.get(id);
                if (s) {
                    s.delete(wsClient);
                    if (s.size === 0) presenceMap.delete(id);
                }
            });
        }
        broadcastOnlineUsersWs();
    });
});

server.listen(PORT, () => {
    console.log(`${SYSTEM_SCIENTIFIC_NAME} v${APP_VERSION} running on http://localhost:${PORT}`);
});
