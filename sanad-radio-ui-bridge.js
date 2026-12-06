/**
 * sanad-radio-ui-bridge.js (v19.9.1)
 * ربط خدمة راديو سند والأذان الآلي (SanadRadioService) بالواجهة والمدن والأزرار
 * يعتمد على تحديد الموقع الفعلي (GPS / المدينة / المنطقة الزمنية) والمواقيت الحقيقية
 */
(function (global) {
    'use strict';

    const SANAD_PRESET_CITIES = Object.freeze([
        Object.freeze({ id: 'ataq', label: 'عتق • اليمن', lat: 14.5167, lon: 46.8333, method: 4 }),
        Object.freeze({ id: 'mukalla', label: 'المكلا • اليمن', lat: 14.5425, lon: 49.1242, method: 4 }),
        Object.freeze({ id: 'seiyun', label: 'سيئون • اليمن', lat: 15.9433, lon: 48.7872, method: 4 }),
        Object.freeze({ id: 'sanaa', label: 'صنعاء • اليمن', lat: 15.3694, lon: 44.1910, method: 4 }),
        Object.freeze({ id: 'aden', label: 'عدن • اليمن', lat: 12.7855, lon: 45.0187, method: 4 }),
        Object.freeze({ id: 'taiz', label: 'تعز • اليمن', lat: 13.5789, lon: 44.0219, method: 4 }),
        Object.freeze({ id: 'hodeidah', label: 'الحديدة • اليمن', lat: 14.7978, lon: 42.9545, method: 4 }),
        Object.freeze({ id: 'mokha', label: 'المخا • اليمن', lat: 13.3167, lon: 43.2500, method: 4 }),
        Object.freeze({ id: 'dhu_bab', label: 'ذوباب المندب • اليمن', lat: 12.9500, lon: 43.4333, method: 4 }),
        Object.freeze({ id: 'bab_al_mandab', label: 'مضيق باب المندب • البحر الأحمر', lat: 12.5833, lon: 43.3333, method: 4 }),
        Object.freeze({ id: 'marib', label: 'مأرب • اليمن', lat: 15.4620, lon: 45.3258, method: 4 }),
        Object.freeze({ id: 'socotra', label: 'سقطرى • اليمن', lat: 12.6485, lon: 54.0180, method: 4 }),
        Object.freeze({ id: 'makkah', label: 'مكة المكرمة • السعودية', lat: 21.3891, lon: 39.8579, method: 4 }),
        Object.freeze({ id: 'madinah', label: 'المدينة المنورة • السعودية', lat: 24.5247, lon: 39.5692, method: 4 }),
        Object.freeze({ id: 'riyadh', label: 'الرياض • السعودية', lat: 24.7136, lon: 46.6753, method: 4 }),
        Object.freeze({ id: 'cairo', label: 'القاهرة • مصر', lat: 30.0444, lon: 31.2357, method: 5 }),
        Object.freeze({ id: 'dubai', label: 'دبي • الإمارات', lat: 25.2048, lon: 55.2708, method: 4 }),
        Object.freeze({ id: 'istanbul', label: 'إسطنبول • تركيا', lat: 41.0082, lon: 28.9784, method: 13 }),
        Object.freeze({ id: 'new_york', label: 'نيويورك • أمريكا', lat: 40.7128, lon: -74.0060, method: 2 })
    ]);

    const MODE_LABELS_AR = Object.freeze({
        idle: 'متوقف',
        radio: 'بث إذاعة سند',
        pre_adhan: 'تلاوة قبل الأذان',
        adhan: 'الأذان',
        quran: 'تلاوة قرآنية'
    });

    const MODE_LABELS_EN = Object.freeze({
        idle: 'Stopped',
        radio: 'Sanad Radio Live',
        pre_adhan: 'Pre-Adhan Recitation',
        adhan: 'Adhan',
        quran: 'Quran Recitation'
    });

    function isEnglishDocument() {
        return typeof document !== 'undefined' && document.documentElement && document.documentElement.lang === 'en';
    }

    function pickLangText(arText, enText) {
        return isEnglishDocument() ? enText : arText;
    }

    function resolveAudioElement(customAudioEl) {
        if (customAudioEl) return customAudioEl;
        if (typeof document === 'undefined') return null;
        return (
            document.getElementById('sanad-radio-player') ||
            document.getElementById('sanad-audio-player') ||
            document.getElementById('radio-audio-el') ||
            document.getElementById('sanadCalmAudioEl') ||
            null
        );
    }

    function formatModeText(state = {}) {
        const labels = isEnglishDocument() ? MODE_LABELS_EN : MODE_LABELS_AR;
        if (!state.playing) return labels.idle;
        return labels[state.mode] || state.mode || pickLangText('نشط', 'Active');
    }

    function findCityById(cityId) {
        const cleanId = String(cityId || '').trim();
        return SANAD_PRESET_CITIES.find((c) => c.id === cleanId) || null;
    }

    function createSanadRadioController(elements = {}) {
        const ServiceClass =
            elements.ServiceClass ||
            (typeof SanadRadioService !== 'undefined'
                ? SanadRadioService
                : (typeof global !== 'undefined' ? global.SanadRadioService : null));

        if (typeof ServiceClass !== 'function') {
            throw new Error('SanadRadioService غير متوفر؛ تأكد من تحميل sanad-radio-service.js قبل sanad-radio-ui-bridge.js');
        }

        const audioEl = resolveAudioElement(elements.audioEl);
        let activeQueue = Promise.resolve();
        let actionToken = 0;
        let lastKnownState = {};

        const setStatusText = (msg) => {
            const text = String(msg || '');
            if (elements.statusEl) {
                elements.statusEl.textContent = text;
            }
            if (typeof elements.onStatusMessage === 'function') {
                elements.onStatusMessage(text);
            }
        };

        const runGuarded = (fn) => {
            const currentToken = ++actionToken;
            activeQueue = activeQueue
                .catch(() => {})
                .then(async () => {
                    if (currentToken !== actionToken) return undefined;
                    try {
                        return await fn(currentToken);
                    } catch (_) {
                        if (currentToken === actionToken) {
                            setStatusText(
                                pickLangText(
                                    'حدث خطأ أثناء تنفيذ العملية الصوتية أو تحديث الموقع.',
                                    'An error occurred while running audio or updating location.'
                                )
                            );
                        }
                        return undefined;
                    }
                });
            return activeQueue;
        };

        const service = new ServiceClass({
            apiBase: elements.apiBase || '/api/radio',
            audioEl,
            onStateChange: (state = {}) => {
                lastKnownState = Object.assign({}, lastKnownState, state);
                if (elements.locationBadgeEl) {
                    const cityText = state.cityLabel || pickLangText('موقع غير محدد', 'Location not set');
                    const tzText = state.timezone ? ` (${state.timezone})` : '';
                    elements.locationBadgeEl.textContent = `${cityText}${tzText}`;
                }
                if (elements.modeBadgeEl) {
                    elements.modeBadgeEl.textContent = formatModeText(state);
                    elements.modeBadgeEl.dataset.mode = state.playing ? (state.mode || 'playing') : 'idle';
                }
                if (typeof elements.onStateChange === 'function') {
                    elements.onStateChange(state);
                }
            },
            onScheduleUpdate: (schedule) => {
                if (elements.timingsBoxEl && schedule && schedule.timings && typeof schedule.timings === 'object') {
                    const timings = schedule.timings;
                    const extras = [];
                    if (schedule.isFriday) extras.push(pickLangText('يوم الجمعة', 'Friday'));
                    if (schedule.isRamadan) extras.push(pickLangText('شهر رمضان', 'Ramadan'));
                    const extraSuffix = extras.length ? ` • ${extras.join(' • ')}` : '';
                    elements.timingsBoxEl.textContent = isEnglishDocument()
                        ? `Fajr: ${timings.Fajr || '--:--'} | Dhuhr: ${timings.Dhuhr || '--:--'} | Asr: ${timings.Asr || '--:--'} | Maghrib: ${timings.Maghrib || '--:--'} | Isha: ${timings.Isha || '--:--'}${extraSuffix}`
                        : `الفجر: ${timings.Fajr || '--:--'} | الظهر: ${timings.Dhuhr || '--:--'} | العصر: ${timings.Asr || '--:--'} | المغرب: ${timings.Maghrib || '--:--'} | العشاء: ${timings.Isha || '--:--'}${extraSuffix}`;
                }
                if (typeof elements.onScheduleUpdate === 'function') {
                    elements.onScheduleUpdate(schedule);
                }
            },
            onStatusMessage: (msg) => {
                setStatusText(msg);
            }
        });

        return {
            service,
            cities: SANAD_PRESET_CITIES,
            findCityById,
            getState: () => Object.assign({}, lastKnownState),
            start: () => runGuarded(() => (typeof service.init === 'function' ? service.init() : undefined)),
            refreshGps: () =>
                runGuarded(async (token) => {
                    if (token !== actionToken) return undefined;
                    setStatusText(pickLangText('جاري تحديث الموقع عبر GPS...', 'Updating location via GPS...'));
                    return typeof service.detectUserLocationAndSchedule === 'function'
                        ? await service.detectUserLocationAndSchedule()
                        : undefined;
                }),
            selectCityById: (cityId) => {
                const found = findCityById(cityId);
                if (!found || typeof service.setManualCity !== 'function') {
                    return Promise.resolve();
                }
                return runGuarded(async (token) => {
                    if (token !== actionToken) return undefined;
                    setStatusText(
                        pickLangText(
                            `جاري ضبط المواقيت على: ${found.label}...`,
                            `Setting prayer schedule to: ${found.label}...`
                        )
                    );
                    return await service.setManualCity(found.lat, found.lon, found.label, found.method);
                });
            },
            playRadio: (stationId, stationName, streamUrl) => {
                if (typeof service.playRadioStation !== 'function') return Promise.resolve();
                return runGuarded(() => service.playRadioStation(stationId, stationName, streamUrl));
            },
            nextTrack: (opts = { forcedByUser: true }) => {
                if (typeof service.nextTrack !== 'function') return Promise.resolve();
                return runGuarded(() => service.nextTrack(opts));
            },
            prevTrack: (opts = { forcedByUser: true }) => {
                if (typeof service.prevTrack !== 'function') return Promise.resolve();
                return runGuarded(() => service.prevTrack(opts));
            },
            setAutoAdhan: (enabled) => {
                if (typeof service.setAutoAdhanEnabled === 'function') {
                    service.setAutoAdhanEnabled(Boolean(enabled));
                }
            },
            playAdhanNow: (label) => {
                if (typeof service.playRealAdhan !== 'function') return Promise.resolve();
                return runGuarded(() => service.playRealAdhan(label));
            },
            playQuranNow: (msg) => {
                if (typeof service.playRealQuran !== 'function') return Promise.resolve();
                return runGuarded(() => service.playRealQuran(msg));
            },
            stop: () => {
                actionToken += 1;
                activeQueue = Promise.resolve();
                if (typeof service.stopAll === 'function') {
                    return Promise.resolve(service.stopAll());
                }
                return Promise.resolve();
            },
            destroy: () => {
                actionToken += 1;
                activeQueue = Promise.resolve();
                if (typeof service.destroy === 'function') {
                    service.destroy();
                } else if (typeof service.stopAll === 'function') {
                    service.stopAll();
                }
            }
        };
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { SANAD_PRESET_CITIES, findCityById, createSanadRadioController };
    }
    if (typeof global !== 'undefined') {
        global.SANAD_PRESET_CITIES = SANAD_PRESET_CITIES;
        global.findCityById = findCityById;
        global.createSanadRadioController = createSanadRadioController;
    }
})(typeof window !== 'undefined' ? window : globalThis);