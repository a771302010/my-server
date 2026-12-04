(function (global) {
    'use strict';

    function isAudioTrack(track) {
        if (!track || typeof track !== 'object') return false;
        var hasUrl = typeof track.url === 'string' && track.url.trim().length > 0;
        if (!hasUrl) return false;
        return !track.kind || track.kind === 'audio';
    }

    function normalizeIndex(idx, length) {
        if (!length || length <= 0) return -1;
        var num = Number(idx);
        if (!Number.isFinite(num)) return 0;
        var mod = Math.trunc(num) % length;
        return mod < 0 ? mod + length : mod;
    }

    var SANAD_RADIO_PLAYLIST = {
        stationName: 'إذاعة سند',
        version: '12.6.10',
        loop: true,
        tracks: [
            {
                id: 'track-01',
                title: 'المقطع 01 -- افتتاحية وبرومو إذاعة سند',
                url: './radio/track-01.mp3',
                fallbackUrl: './sanad-radio-promo.mp3',
                kind: 'audio',
                type: 'audio/mpeg'
            },
            {
                id: 'track-02',
                title: 'المقطع 02 -- إذاعة سند',
                url: './radio/track-02.mp3',
                fallbackUrl: './sanad-seg-2.mp3',
                kind: 'audio',
                type: 'audio/mpeg'
            },
            {
                id: 'track-03',
                title: 'المقطع 03 -- إذاعة سند',
                url: './radio/track-03.mp3',
                kind: 'audio',
                type: 'audio/mpeg'
            },
            {
                id: 'track-04',
                title: 'المقطع 04 -- فقرة صوتية إذاعة سند AI',
                url: './radio/track-04.mp3',
                fallbackUrl: './sanad-seg-3.m4a',
                kind: 'audio',
                type: 'audio/mpeg'
            }
        ],

        getTracks: function () {
            return (Array.isArray(this.tracks) ? this.tracks : []).filter(isAudioTrack);
        },

        findTrackIndex: function (idOrUrl) {
            if (!idOrUrl) return -1;
            var key = String(idOrUrl).trim();
            var list = this.getTracks();
            for (var i = 0; i < list.length; i++) {
                if (list[i].id === key || list[i].url === key || list[i].fallbackUrl === key) {
                    return i;
                }
            }
            return -1;
        },

        getTrackAt: function (idx) {
            var list = this.getTracks();
            if (!list.length) return null;
            var safeIndex = normalizeIndex(idx, list.length);
            return {
                index: safeIndex,
                total: list.length,
                track: list[safeIndex]
            };
        },

        getTrackByIndex: function (idx) {
            var entry = this.getTrackAt(idx);
            return entry ? entry.track : null;
        },

        getNextTrack: function (currentIndex) {
            var list = this.getTracks();
            if (!list.length) return null;
            var currentSafe = normalizeIndex(currentIndex, list.length);
            var nextIndex = currentSafe + 1;
            if (nextIndex >= list.length) {
                if (!this.loop) return null;
                nextIndex = 0;
            }
            return {
                index: nextIndex,
                total: list.length,
                track: list[nextIndex]
            };
        },

        getPrevTrack: function (currentIndex) {
            var list = this.getTracks();
            if (!list.length) return null;
            var currentSafe = normalizeIndex(currentIndex, list.length);
            var prevIndex = currentSafe - 1;
            if (prevIndex < 0) {
                if (!this.loop) return null;
                prevIndex = list.length - 1;
            }
            return {
                index: prevIndex,
                total: list.length,
                track: list[prevIndex]
            };
        },

        getStationSummary: function () {
            var list = this.getTracks();
            return {
                stationName: this.stationName,
                version: this.version,
                loop: Boolean(this.loop),
                totalTracks: list.length
            };
        }
    };

    global.SANAD_RADIO_PLAYLIST = SANAD_RADIO_PLAYLIST;
})(typeof window !== 'undefined' ? window : globalThis);