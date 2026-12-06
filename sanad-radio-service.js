/**
 * sanad-radio-service.js (v19.9.1)
 * وحدة راديو سند والأذان الآلي المستقلة والمرتبطة بالسيرفر
 * تعتمد على GPS / المدينة / المنطقة الزمنية ومواقيت حقيقية وبث صوتي حقيقي + قواعد SANAD AI
 */
(function (global) {
    'use strict';

    const AUTO_ADHAN_STORAGE_KEY = 'sanad_radio_auto_adhan_v19_9';

    function resolveDefaultTracks(customTracks, folderTracks = null) {
        if (Array.isArray(customTracks) && customTracks.length) {
            return customTracks.slice();
        }
        if (
            typeof global !== 'undefined' &&
            global.SANAD_RADIO_PLAYLIST &&
            typeof global.SANAD_RADIO_PLAYLIST.getTracks === 'function'
        ) {
            const list = global.SANAD_RADIO_PLAYLIST.getTracks();
            if (Array.isArray(list) && list.length) {
                return list.slice();
            }
        }
        if (Array.isArray(folderTracks) && folderTracks.length) {
            return folderTracks.map((url, i) => ({
                id: `folder-track-${i + 1}`,
                title: `مقطع المجلد ${i + 1} -- SANAD AI`,
                url,
                fallbackUrl: '/radio/track-01.mp3'
            }));
        }
        return [
            {
                id: 'track-01',
                title: 'المقطع 01 -- افتتاحية وبرومو إذاعة سند',
                url: '/radio/track-01.mp3',
                fallbackUrl: '/sanad-radio-promo.mp3'
            }
        ];
    }

    function normalizeMediaUrl(rawUrl) {
        const val = String(rawUrl || '').trim();
        if (!val) return '';
        if (/^(https?:\/\/|blob:|data:|\/)/i.test(val)) {
            return val;
        }
        return '/' + val.replace(/^\.?\//, '');
    }

    function readSavedAutoAdhan(fallbackEnabled) {
        try {
            if (typeof localStorage !== 'undefined') {
                const saved = localStorage.getItem(AUTO_ADHAN_STORAGE_KEY);
                if (saved === 'true') return true;
                if (saved === 'false') return false;
            }
        } catch (_) {}
        return Boolean(fallbackEnabled);
    }

    function writeSavedAutoAdhan(enabled) {
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(AUTO_ADHAN_STORAGE_KEY, String(Boolean(enabled)));
            }
        } catch (_) {}
    }

    class SanadRadioService {
        constructor(options = {}) {
            this.apiBase = options.apiBase || '/api/radio';
            this.audioEl = options.audioEl || null;
            this.onStateChange = typeof options.onStateChange === 'function' ? options.onStateChange : null;
            this.onScheduleUpdate = typeof options.onScheduleUpdate === 'function' ? options.onScheduleUpdate : null;
            this.onStatusMessage = typeof options.onStatusMessage === 'function' ? options.onStatusMessage : null;

            const defaultTz = (typeof Intl !== 'undefined' && Intl.DateTimeFormat)
                ? (Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Aden')
                : 'Asia/Aden';

            const initialAutoAdhan = readSavedAutoAdhan(options.autoAdhanEnabled !== false);
            const initialFolderTracks = Array.isArray(options.folderTracks) && options.folderTracks.length
                ? options.folderTracks.slice()
                : ['/radio/track-01.mp3'];

            this.state = {
                playing: false,
                mode: 'idle', // idle | radio | pre_adhan | adhan | quran
                stationId: 'sanad-fm-global',
                stationName: 'SANAD AI · راديو سند الذكي العالمي',
                autoAdhanEnabled: initialAutoAdhan,
                locationSource: 'auto', // gps | city | timezone
                cityLabel: 'عتق • اليمن',
                latitude: 14.5167,
                longitude: 46.8333,
                timezone: defaultTz,
                method: Number.isFinite(Number(options.method)) ? Number(options.method) : 4,
                timings: null,
                isFriday: false,
                isRamadan: false,
                lastEventKey: '',
                currentTrackIndex: 0
            };

            this.config = {
                brandName: options.brandName || 'SANAD AI',
                autoPlayFolderTracks: options.autoPlayFolderTracks !== false,
                sequentialNoMix: options.sequentialNoMix !== false,
                preventForcedSkip: options.preventForcedSkip !== false,
                folderTracks: initialFolderTracks,
                anthemTracks: Array.isArray(options.anthemTracks) ? options.anthemTracks.slice() : [],
                adhanAudioUrl: normalizeMediaUrl(options.adhanAudioUrl || '/sanad-adhan.mp3'),
                quranStreamUrl: String(options.quranStreamUrl || 'https://n01.radiojar.com/8s5u5tpdtwzuv').trim(),
                tracks: resolveDefaultTracks(options.tracks, initialFolderTracks)
            };

            this._watchTimer = null;
            this._syncTimer = null;
            this._sessionToken = 0;
        }

        getState() {
            return Object.assign({}, this.state);
        }

        _emitStatus(msg) {
            if (this.onStatusMessage) this.onStatusMessage(msg);
        }

        _emitState() {
            if (this.onStateChange) this.onStateChange(this.getState());
        }

        _toWesternDigits(str) {
            return String(str === undefined || str === null ? '' : str)
                .replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 1632))
                .replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776));
        }

        _parseHhMmToMinutes(hhmm) {
            const clean = this._toWesternDigits(String(hhmm || '')).trim().slice(0, 5);
            const parts = clean.split(':');
            if (parts.length < 2) return -1;
            const h = Number(parts[0]);
            const m = Number(parts[1]);
            if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
                return -1;
            }
            return h * 60 + m;
        }

        _normalizeDayMinutes(mins) {
            return ((mins % 1440) + 1440) % 1440;
        }

        async _fetchTimeout(url, opts = {}, timeoutMs = 4500) {
            if (typeof fetch !== 'function') throw new Error('FETCH_UNAVAILABLE');
            if (typeof AbortController === 'undefined') {
                return await fetch(url, opts);
            }
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), timeoutMs);
            try {
                return await fetch(url, Object.assign({}, opts, { signal: controller.signal }));
            } finally {
                clearTimeout(timer);
            }
        }

        async init() {
            await this.syncServerConfig();
            await this.detectUserLocationAndSchedule();
            this.startBackgroundLoops();
        }

        destroy() {
            this._sessionToken += 1;
            if (this._watchTimer) {
                clearInterval(this._watchTimer);
                this._watchTimer = null;
            }
            if (this._syncTimer) {
                clearInterval(this._syncTimer);
                this._syncTimer = null;
            }
            this.stopAudio();
        }

        setAutoAdhanEnabled(enabled) {
            const flag = Boolean(enabled);
            this.state.autoAdhanEnabled = flag;
            writeSavedAutoAdhan(flag);
            this._emitState();
            this.reportStateToServer('auto_adhan_toggled');
            if (flag) {
                this.evaluateAutoAdhanTick();
            }
        }

        async syncServerConfig() {
            try {
                const res = await this._fetchTimeout(`${this.apiBase}/config`, { cache: 'no-store' }, 3500);
                if (!res.ok) return;
                const data = await res.json();
                if (data && data.config) {
                    if (typeof data.config.brandName === 'string' && data.config.brandName.trim()) {
                        this.config.brandName = data.config.brandName.trim();
                    }
                    if (typeof data.config.autoPlayFolderTracks === 'boolean') {
                        this.config.autoPlayFolderTracks = data.config.autoPlayFolderTracks;
                    }
                    if (typeof data.config.sequentialNoMix === 'boolean') {
                        this.config.sequentialNoMix = data.config.sequentialNoMix;
                    }
                    if (typeof data.config.preventForcedSkip === 'boolean') {
                        this.config.preventForcedSkip = data.config.preventForcedSkip;
                    }
                    if (Array.isArray(data.config.folderTracks) && data.config.folderTracks.length) {
                        this.config.folderTracks = data.config.folderTracks.slice();
                    }
                    if (Array.isArray(data.config.anthemTracks)) {
                        this.config.anthemTracks = data.config.anthemTracks.slice();
                    }
                    if (typeof data.config.adhanAudioUrl === 'string' && data.config.adhanAudioUrl.trim()) {
                        this.config.adhanAudioUrl = normalizeMediaUrl(data.config.adhanAudioUrl);
                    }
                    if (typeof data.config.quranStreamUrl === 'string' && data.config.quranStreamUrl.trim()) {
                        this.config.quranStreamUrl = data.config.quranStreamUrl.trim();
                    }
                    if (Array.isArray(data.config.tracks) && data.config.tracks.length) {
                        this.config.tracks = data.config.tracks.slice();
                    } else if (this.config.autoPlayFolderTracks && this.config.folderTracks.length) {
                        this.config.tracks = resolveDefaultTracks(null, this.config.folderTracks);
                    }
                }
            } catch (_) {}
        }

        async reportStateToServer(eventName = 'state_update') {
            try {
                await this._fetchTimeout(`${this.apiBase}/state`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        event: eventName,
                        timestamp: Date.now(),
                        state: {
                            playing: this.state.playing,
                            mode: this.state.mode,
                            stationId: this.state.stationId,
                            currentTrackIndex: this.state.currentTrackIndex,
                            cityLabel: this.state.cityLabel,
                            latitude: this.state.latitude,
                            longitude: this.state.longitude,
                            timezone: this.state.timezone,
                            autoAdhanEnabled: this.state.autoAdhanEnabled
                        }
                    })
                }, 3500);
            } catch (_) {}
        }

        requestGpsLocation(timeoutMs = 5000) {
            return new Promise((resolve) => {
                if (
                    typeof navigator === 'undefined' ||
                    !navigator.geolocation ||
                    typeof navigator.geolocation.getCurrentPosition !== 'function'
                ) {
                    resolve(null);
                    return;
                }
                navigator.geolocation.getCurrentPosition(
                    (pos) => {
                        resolve({
                            lat: pos.coords.latitude,
                            lon: pos.coords.longitude,
                            accuracy: pos.coords.accuracy || null
                        });
                    },
                    () => resolve(null),
                    { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 60000 }
                );
            });
        }

        async resolveCityNameFromCoords(lat, lon) {
            try {
                const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&zoom=10&addressdetails=1`;
                const res = await this._fetchTimeout(url, { headers: { 'Accept-Language': 'ar' } }, 3500);
                if (!res.ok) return null;
                const json = await res.json();
                const addr = json && json.address ? json.address : {};
                const locality = addr.city || addr.town || addr.village || addr.state || addr.county || '';
                const country = addr.country || '';
                if (locality && country) return `${locality} • ${country}`;
                return locality || country || null;
            } catch (_) {
                return null;
            }
        }

        async detectUserLocationAndSchedule(explicitCoords = null, explicitLabel = null, methodOverride = null) {
            if (typeof Intl !== 'undefined' && Intl.DateTimeFormat) {
                this.state.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || this.state.timezone || 'Asia/Aden';
            }

            let lat = explicitCoords ? Number(explicitCoords.lat) : null;
            let lon = explicitCoords ? Number(explicitCoords.lon) : null;
            let label = explicitLabel || '';

            if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
                this._emitStatus('جاري تحديد موقعك الجغرافي (GPS) والمنطقة الزمنية...');
                const gps = await this.requestGpsLocation();
                if (gps && Number.isFinite(gps.lat) && Number.isFinite(gps.lon)) {
                    lat = gps.lat;
                    lon = gps.lon;
                    this.state.locationSource = 'gps';
                    const geoName = await this.resolveCityNameFromCoords(lat, lon);
                    label = geoName || `موقع GPS (${lat.toFixed(2)}, ${lon.toFixed(2)})`;
                } else {
                    this.state.locationSource = 'timezone';
                    lat = 14.5167;
                    lon = 46.8333;
                    label = `عتق • اليمن (${this.state.timezone})`;
                }
            } else {
                this.state.locationSource = 'city';
            }

            this.state.latitude = lat;
            this.state.longitude = lon;
            this.state.cityLabel = label;
            if (methodOverride !== null && Number.isFinite(Number(methodOverride))) {
                this.state.method = Number(methodOverride);
            }

            await this.fetchPrayerScheduleForCurrentLocation();
            this._emitState();
            this.reportStateToServer('location_updated');
        }

        async setManualCity(lat, lon, cityLabel, method = 4) {
            await this.detectUserLocationAndSchedule(
                { lat: Number(lat), lon: Number(lon) },
                cityLabel,
                method
            );
        }

        async refreshSchedule() {
            await this.fetchPrayerScheduleForCurrentLocation();
            this._emitState();
        }

        async fetchPrayerScheduleForCurrentLocation() {
            if (!Number.isFinite(this.state.latitude) || !Number.isFinite(this.state.longitude)) return;
            const tz = encodeURIComponent(this.state.timezone || 'Asia/Aden');
            const url = `https://api.aladhan.com/v1/timings?latitude=${encodeURIComponent(this.state.latitude)}&longitude=${encodeURIComponent(this.state.longitude)}&method=${encodeURIComponent(this.state.method)}&timezonestring=${tz}`;

            try {
                const res = await this._fetchTimeout(url, { cache: 'no-store' }, 4500);
                if (!res.ok) throw new Error('Prayer API error');
                const json = await res.json();
                const data = json && json.data ? json.data : null;
                const t = data && data.timings ? data.timings : null;
                if (!t) return;

                const now = new Date();
                const isFriday = now.getDay() === 5;
                const hijriMonth = (data.date && data.date.hijri && data.date.hijri.month && data.date.hijri.month.number) || 0;

                this.state.timings = {
                    Fajr: String(t.Fajr || '').slice(0, 5),
                    Dhuhr: String(t.Dhuhr || '').slice(0, 5),
                    Asr: String(t.Asr || '').slice(0, 5),
                    Maghrib: String(t.Maghrib || '').slice(0, 5),
                    Isha: String(t.Isha || '').slice(0, 5),
                    Lastthird: String(t.Lastthird || '').slice(0, 5)
                };
                this.state.isFriday = isFriday;
                this.state.isRamadan = hijriMonth === 9;

                if (this.onScheduleUpdate) {
                    this.onScheduleUpdate({
                        cityLabel: this.state.cityLabel,
                        timezone: this.state.timezone,
                        timings: Object.assign({}, this.state.timings),
                        isFriday: this.state.isFriday,
                        isRamadan: this.state.isRamadan
                    });
                }

                this.evaluateAutoAdhanTick();
            } catch (_) {
                this._emitStatus('تعذر تحديث مواقيت الصلاة للموقع الحالي؛ سيعاد المحاولة تلقائياً.');
            }
        }

        stopAudio() {
            this._sessionToken += 1;
            if (!this.audioEl) return;
            try {
                this.audioEl.pause();
                this.audioEl.loop = false;
                this.audioEl.onended = null;
                this.audioEl.onerror = null;
                this.audioEl.onplaying = null;
            } catch (_) {}
        }

        playRealAdhan(label = 'وقت الصلاة') {
            this.stopAudio();
            const token = this._sessionToken;
            this.state.playing = true;
            this.state.mode = 'adhan';
            this._emitState();
            this._emitStatus(`الله أكبر • الأذان الحقيقي حسب موقعك (${this.state.cityLabel}): ${label}`);
            this.reportStateToServer('adhan_triggered');

            if (!this.audioEl || !this.config.adhanAudioUrl) return;
            this.audioEl.muted = false;
            this.audioEl.volume = 1.0;
            this.audioEl.src = this.config.adhanAudioUrl;
            this.audioEl.load();
            const playPromise = this.audioEl.play();
            if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch(() => {
                    if (token !== this._sessionToken) return;
                    this.playRealQuran('تعذر تشغيل ملف الأذان؛ تم التحويل إلى بث القرآن الحقيقي.');
                });
            }
        }

        playRealQuran(statusText = 'تلاوة قرآنية حقيقية حسب وقت موقعك') {
            this.stopAudio();
            const token = this._sessionToken;
            this.state.playing = true;
            this.state.mode = 'quran';
            this._emitState();
            this._emitStatus(`${statusText} • ${this.state.cityLabel}`);
            this.reportStateToServer('quran_triggered');

            if (!this.audioEl || !this.config.quranStreamUrl) return;
            this.audioEl.muted = false;
            this.audioEl.volume = 1.0;
            this.audioEl.src = this.config.quranStreamUrl;
            this.audioEl.load();
            const playPromise = this.audioEl.play();
            if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch(() => {
                    if (token !== this._sessionToken) return;
                    this._emitStatus('اضغط مرة أخرى لتأكيد تشغيل الصوت في المتصفح.');
                });
            }
        }

        playRadioStation(stationId, stationName, streamUrl) {
            if (this.config.sequentialNoMix) {
                this.stopAudio();
            }
            const token = this._sessionToken;
            this.state.playing = true;
            this.state.mode = 'radio';
            this.state.stationId = stationId || 'sanad-fm-global';
            this.state.stationName = stationName || this.config.brandName;
            this._emitState();
            this.reportStateToServer('radio_started');

            if (this.state.stationId === 'sanad-fm-global' || this.state.stationId === 'sanad_main') {
                this._playSequence(this.state.currentTrackIndex || 0, 0, token, false);
                return;
            }

            if (!this.audioEl || !streamUrl) return;
            this._emitStatus(`جاري تشغيل «${this.state.stationName}»...`);
            this.audioEl.onplaying = () => {
                if (token === this._sessionToken) {
                    this._emitStatus(`على الهواء الآن: «${this.state.stationName}»`);
                }
            };
            this.audioEl.onerror = () => {
                if (token === this._sessionToken) {
                    const fallback = normalizeMediaUrl(this.config.folderTracks[0] || '/radio/track-01.mp3');
                    if (fallback && this.audioEl.src !== new URL(fallback, window.location.origin).href) {
                        this._emitStatus(`تعذر البث المباشر؛ التحويل التلقائي إلى «${fallback}» دون خلط.`);
                        this.audioEl.src = fallback;
                        this.audioEl.load();
                        this.audioEl.play().catch(() => {});
                    } else {
                        this._emitStatus(`تعذر تشغيل «${this.state.stationName}» من المصدر الخارجي.`);
                    }
                }
            };
            this.audioEl.muted = false;
            this.audioEl.volume = 1.0;
            this.audioEl.src = streamUrl;
            this.audioEl.load();
            const playPromise = this.audioEl.play();
            if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch(() => {
                    if (token === this._sessionToken) {
                        this._emitStatus('اضغط مرة أخرى لتأكيد تشغيل البث.');
                    }
                });
            }
        }

        nextTrack({ forcedByUser = false } = {}) {
            if (forcedByUser && this.config.preventForcedSkip) {
                this._emitStatus('التخطي الإجباري مقيد وفق سياسة البث التسلسلي (preventForcedSkip).');
                return;
            }
            const tracks = this.config.tracks || [];
            if (!tracks.length) return;
            this.stopAudio();
            const token = this._sessionToken;
            this.state.playing = true;
            this.state.mode = 'radio';
            this._playSequence((this.state.currentTrackIndex || 0) + 1, 0, token, false);
        }

        prevTrack({ forcedByUser = false } = {}) {
            if (forcedByUser && this.config.preventForcedSkip) {
                this._emitStatus('الرجوع أو التخطي الإجباري مقيد وفق سياسة البث التسلسلي (preventForcedSkip).');
                return;
            }
            const tracks = this.config.tracks || [];
            if (!tracks.length) return;
            this.stopAudio();
            const token = this._sessionToken;
            this.state.playing = true;
            this.state.mode = 'radio';
            this._playSequence((this.state.currentTrackIndex || 0) - 1, 0, token, false);
        }

        _playSequence(index, attempts = 0, expectedToken = this._sessionToken, triedFallback = false) {
            if (expectedToken !== this._sessionToken) return;
            if (!this.state.playing || this.state.mode !== 'radio') return;
            const tracks = this.config.tracks || [];
            if (!tracks.length || !this.audioEl) return;

            if (attempts >= tracks.length) {
                this._emitStatus('تعذر تشغيل مقاطع إذاعة سند حالياً.');
                return;
            }

            const safeIdx = ((index % tracks.length) + tracks.length) % tracks.length;
            this.state.currentTrackIndex = safeIdx;
            const track = tracks[safeIdx];
            const primarySrc = normalizeMediaUrl(track && track.url);
            const fallbackSrc = normalizeMediaUrl(track && track.fallbackUrl);
            const activeSrc = triedFallback && fallbackSrc ? fallbackSrc : primarySrc;

            if (!activeSrc) {
                this._playSequence(safeIdx + 1, attempts + 1, expectedToken, false);
                return;
            }

            this._emitStatus(`${this.state.stationName} (${safeIdx + 1}/${tracks.length}) • ${track.title || ''}`);
            this._emitState();

            this.audioEl.loop = false;
            this.audioEl.onplaying = null;
            this.audioEl.onended = () => {
                if (expectedToken === this._sessionToken && this.state.playing && this.state.mode === 'radio') {
                    this._playSequence(safeIdx + 1, 0, expectedToken, false);
                }
            };
            this.audioEl.onerror = () => {
                if (expectedToken !== this._sessionToken || !this.state.playing || this.state.mode !== 'radio') {
                    return;
                }
                if (!triedFallback && fallbackSrc && fallbackSrc !== primarySrc) {
                    this._playSequence(safeIdx, attempts, expectedToken, true);
                    return;
                }
                if (tracks.length > 1) {
                    this._playSequence(safeIdx + 1, attempts + 1, expectedToken, false);
                } else {
                    this._emitStatus('تعذر تشغيل المقطع الصوتي حالياً.');
                }
            };
            this.audioEl.muted = false;
            this.audioEl.volume = 1.0;
            this.audioEl.src = activeSrc;
            this.audioEl.load();
            const playPromise = this.audioEl.play();
            if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch(() => {});
            }
        }

        stopAll() {
            this.stopAudio();
            this.state.playing = false;
            this.state.mode = 'idle';
            this._emitState();
            this._emitStatus('تم إيقاف البث الصوتي.');
            this.reportStateToServer('stopped');
        }

        evaluateAutoAdhanTick() {
            if (!this.state.autoAdhanEnabled || !this.state.timings) return;

            const now = new Date();
            const nowMins = now.getHours() * 60 + now.getMinutes();
            const dayKey = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}-${this.state.cityLabel}`;

            const prayers = [
                { key: 'Fajr', label: 'الفجر', mins: this._parseHhMmToMinutes(this.state.timings.Fajr) },
                { key: 'Dhuhr', label: this.state.isFriday ? 'الجمعة' : 'الظهر', mins: this._parseHhMmToMinutes(this.state.timings.Dhuhr) },
                { key: 'Asr', label: 'العصر', mins: this._parseHhMmToMinutes(this.state.timings.Asr) },
                { key: 'Maghrib', label: this.state.isRamadan ? 'المغرب (إفطار رمضان)' : 'المغرب', mins: this._parseHhMmToMinutes(this.state.timings.Maghrib) },
                { key: 'Isha', label: 'العشاء', mins: this._parseHhMmToMinutes(this.state.timings.Isha) }
            ];

            for (const p of prayers) {
                if (p.mins < 0) continue;

                if (nowMins === p.mins) {
                    const slot = `${dayKey}-adhan-${p.key}`;
                    if (this.state.lastEventKey !== slot) {
                        this.state.lastEventKey = slot;
                        this.playRealAdhan(p.label);
                    }
                    return;
                }

                const preAdhanMins = this._normalizeDayMinutes(p.mins - 5);
                if (nowMins === preAdhanMins) {
                    const preSlot = `${dayKey}-pre-${p.key}`;
                    if (this.state.lastEventKey !== preSlot) {
                        this.state.lastEventKey = preSlot;
                        this.playRealQuran(`قبل أذان ${p.label} بـ 5 دقائق • تلاوة قرآنية حقيقية`);
                    }
                    return;
                }
            }

            const tahajjudMins = this._parseHhMmToMinutes(this.state.timings.Lastthird);
            if (tahajjudMins >= 0 && nowMins === tahajjudMins) {
                const tahSlot = `${dayKey}-tahajjud`;
                if (this.state.lastEventKey !== tahSlot) {
                    this.state.lastEventKey = tahSlot;
                    this.playRealQuran('وقت التهجد (الثلث الأخير من الليل) • بث قرآن حقيقي');
                }
            }
        }

        startBackgroundLoops() {
            clearInterval(this._watchTimer);
            clearInterval(this._syncTimer);
            this._watchTimer = setInterval(() => this.evaluateAutoAdhanTick(), 15000);
            this._syncTimer = setInterval(() => this.reportStateToServer('heartbeat'), 60000);
        }
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { SanadRadioService };
    }
    if (typeof global !== 'undefined') {
        global.SanadRadioService = SanadRadioService;
    }
})(typeof window !== 'undefined' ? window : globalThis);