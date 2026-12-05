/**
 * Sanad Isolated Notifications Module (Arabic / English) - v19.9.0
 * Keeps notifications in a non-blocking queue isolated from touch gestures.
 */
(function (global) {
    'use strict';

    function toAsciiDigits(value) {
        return String(value === undefined || value === null ? '' : value)
            .replace(/[٠-٩]/g, function (d) { return String(d.charCodeAt(0) - 1632); })
            .replace(/[۰-۹]/g, function (d) { return String(d.charCodeAt(0) - 1776); });
    }

    function parseMaxItems(rawMax, fallback) {
        var parsed = Number(toAsciiDigits(rawMax).trim());
        if (!Number.isFinite(parsed) || parsed < 1) return fallback;
        return Math.min(500, Math.floor(parsed));
    }

    function cleanField(val, maxLen) {
        if (val === undefined || val === null) return '';
        return String(val).trim().slice(0, maxLen);
    }

    function createNotificationsModule(options) {
        var opts = options && typeof options === 'object' ? options : {};
        var maxItems = parseMaxItems(opts.maxItems, 50);
        var onUpdate = typeof opts.onUpdate === 'function' ? opts.onUpdate : null;
        var queue = [];

        function list() {
            return queue.map(function (item) {
                return Object.assign({}, item);
            });
        }

        function notifySubscribers() {
            if (!onUpdate) return;
            try {
                onUpdate(list());
            } catch (_) {
                // Prevent UI callback errors from breaking core app
            }
        }

        function push(payload) {
            var data = payload && typeof payload === 'object' ? payload : {};
            var titleAr = cleanField(data.titleAr, 160);
            var titleEn = cleanField(data.titleEn, 160);
            var bodyAr = cleanField(data.bodyAr, 600);
            var bodyEn = cleanField(data.bodyEn, 600);

            if (!titleAr && titleEn) titleAr = titleEn;
            if (!titleEn && titleAr) titleEn = titleAr;
            if (!bodyAr && bodyEn) bodyAr = bodyEn;
            if (!bodyEn && bodyAr) bodyEn = bodyAr;

            var entry = {
                id: 'notif-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
                category: cleanField(data.category, 40) || 'system',
                titleAr: titleAr,
                titleEn: titleEn,
                bodyAr: bodyAr,
                bodyEn: bodyEn,
                read: false,
                createdAt: new Date().toISOString()
            };

            queue.unshift(entry);
            if (queue.length > maxItems) {
                queue.length = maxItems;
            }
            notifySubscribers();
            return Object.assign({}, entry);
        }

        function markRead(id) {
            var targetId = String(id || '').trim();
            if (!targetId) return false;
            var changed = false;
            for (var i = 0; i < queue.length; i += 1) {
                if (queue[i].id === targetId && !queue[i].read) {
                    queue[i].read = true;
                    changed = true;
                }
            }
            if (changed) notifySubscribers();
            return changed;
        }

        function markAllRead() {
            var changed = false;
            for (var i = 0; i < queue.length; i += 1) {
                if (!queue[i].read) {
                    queue[i].read = true;
                    changed = true;
                }
            }
            if (changed) notifySubscribers();
        }

        function removeById(id) {
            var targetId = String(id || '').trim();
            if (!targetId) return false;
            var idx = queue.findIndex(function (item) {
                return item.id === targetId;
            });
            if (idx === -1) return false;
            queue.splice(idx, 1);
            notifySubscribers();
            return true;
        }

        function clearAll() {
            if (!queue.length) return;
            queue.length = 0;
            notifySubscribers();
        }

        function unreadCount() {
            var count = 0;
            for (var i = 0; i < queue.length; i += 1) {
                if (!queue[i].read) count += 1;
            }
            return count;
        }

        return {
            push: push,
            markRead: markRead,
            markAllRead: markAllRead,
            removeById: removeById,
            clearAll: clearAll,
            list: list,
            unreadCount: unreadCount
        };
    }

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = { createNotificationsModule: createNotificationsModule };
    }
    if (typeof global !== 'undefined') {
        global.createNotificationsModule = createNotificationsModule;
        if (!global.SanadNotifications) {
            global.SanadNotifications = createNotificationsModule({ maxItems: 50 });
        }
    }
})(typeof window !== 'undefined' ? window : globalThis);