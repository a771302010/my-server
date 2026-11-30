/**
 * Sanad Isolated Notifications Module (Arabic / English)
 * Keeps notifications in a non-blocking queue isolated from touch gestures.
 */
function createNotificationsModule(options = {}) {
    const { maxItems = 50, onUpdate = null } = options;
    const queue = [];

    function notifySubscribers() {
        if (typeof onUpdate !== 'function') return;
        try {
            onUpdate(list());
        } catch (_) {
            // Prevent UI callback errors from breaking core app
        }
    }

    function push({ category = 'system', titleAr = '', titleEn = '', bodyAr = '', bodyEn = '' }) {
        const entry = {
            id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            category,
            titleAr,
            titleEn,
            bodyAr,
            bodyEn,
            read: false,
            createdAt: new Date().toISOString()
        };
        queue.unshift(entry);
        if (queue.length > maxItems) {
            queue.length = maxItems;
        }
        notifySubscribers();
        return entry;
    }

    function markAllRead() {
        for (const item of queue) {
            item.read = true;
        }
        notifySubscribers();
    }

    function clearAll() {
        queue.length = 0;
        notifySubscribers();
    }

    function list() {
        return queue.map(item => Object.assign({}, item));
    }

    function unreadCount() {
        return queue.filter(item => !item.read).length;
    }

    return {
        push,
        markAllRead,
        clearAll,
        list,
        unreadCount
    };
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { createNotificationsModule };
}
