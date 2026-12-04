/**
 * Sanad Isolated Notifications Module (Arabic / English)
 * Keeps notifications in a non-blocking queue isolated from touch gestures.
 */
'use strict';

function toAsciiDigits(value) {
    return String(value === undefined || value === null ? '' : value)
        .replace(/[٠-٩]/g, function(d) { return String(d.charCodeAt(0) - 1632); })
        .replace(/[۰-۹]/g, function(d) { return String(d.charCodeAt(0) - 1776); });
}

function parseMaxItems(rawMax, fallback) {
    var parsed = Number(toAsciiDigits(rawMax).trim());
    if (!Number.isFinite(parsed) || parsed < 1) return fallback;
    return Math.min(500, Math.floor(parsed));
}

function createNotificationsModule(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var maxItems = parseMaxItems(opts.maxItems, 50);
    var onUpdate = typeof opts.onUpdate === 'function' ? opts.onUpdate : null;
    var queue = [];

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
        var entry = {
            id: 'notif-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
            category: String(data.category || 'system').trim() || 'system',
            titleAr: data.titleAr !== undefined && data.titleAr !== null ? String(data.titleAr) : '',
            titleEn: data.titleEn !== undefined && data.titleEn !== null ? String(data.titleEn) : '',
            bodyAr: data.bodyAr !== undefined && data.bodyAr !== null ? String(data.bodyAr) : '',
            bodyEn: data.bodyEn !== undefined && data.bodyEn !== null ? String(data.bodyEn) : '',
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

    function clearAll() {
        if (!queue.length) return;
        queue.length = 0;
        notifySubscribers();
    }

    function list() {
        return queue.map(function(item) {
            return Object.assign({}, item);
        });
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
        clearAll: clearAll,
        list: list,
        unreadCount: unreadCount
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createNotificationsModule: createNotificationsModule };
}