const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sessionsMap = new Map();

function createGuardCore({
    baseDir = path.resolve(__dirname, '..'),
    adminPin = process.env.SANAD_ADMIN_PIN || 'SANAD-ADMIN-0088',
    studioStatePath = process.env.SANAD_STUDIO_STATE_FILE || path.join(path.resolve(__dirname, '..'), 'sanad-studio-state.json'),
    verifyAdminPinFn = null,
    normIdFn = null
} = {}) {
    const normalizeId = typeof normIdFn === 'function'
        ? normIdFn
        : (v) => String(v === undefined || v === null ? '' : v).trim().toLowerCase();

    const verifyPin = typeof verifyAdminPinFn === 'function'
        ? verifyAdminPinFn
        : (pin) => {
            const sub = String(pin || '').trim();
            const expected = String(adminPin || '').trim();
            if (!sub || !expected) return false;
            const a = Buffer.from(sub, 'utf8');
            const b = Buffer.from(expected, 'utf8');
            if (a.length !== b.length) return false;
            return crypto.timingSafeEqual(a, b);
        };

    let studioState = {
        liveMode: 'auto-sequence',
        activeStationId: 'sanad_main',
        activeTrackIndex: 0,
        updatedAt: new Date().toISOString(),
        notes: ''
    };

    function loadStudioState() {
        try {
            if (fs.existsSync(studioStatePath)) {
                const raw = fs.readFileSync(studioStatePath, 'utf8');
                const parsed = JSON.parse(raw || '{}');
                if (parsed && typeof parsed === 'object') {
                    studioState = Object.assign({}, studioState, parsed);
                }
            }
        } catch (e) {
            console.warn('Guard studio state load warning:', e && e.message ? e.message : e);
        }
    }

    function saveStudioState(nextPatch = {}) {
        studioState = Object.assign({}, studioState, nextPatch, {
            updatedAt: new Date().toISOString()
        });
        try {
            const dir = path.dirname(studioStatePath);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            const tmp = `${studioStatePath}.tmp`;
            fs.writeFileSync(tmp, JSON.stringify(studioState, null, 2), 'utf8');
            fs.renameSync(tmp, studioStatePath);
        } catch (e) {
            console.warn('Guard studio state save warning:', e && e.message ? e.message : e);
        }
        return Object.assign({}, studioState);
    }

    loadStudioState();

    function getRouteRole(pathname) {
        if (pathname === '/' || pathname === '/client') return 'client';
        if (pathname === '/preview/client') return 'preview';
        if (pathname === '/admin') return 'admin';
        if (pathname === '/studio') return 'studio';
        return 'public';
    }

    function createSession(pin, requestedRole = 'admin') {
        if (!verifyPin(pin)) return null;
        const role = requestedRole === 'studio' ? 'studio' : 'admin';
        const token = crypto.randomBytes(24).toString('hex');
        const now = Date.now();
        sessionsMap.set(token, {
            role,
            createdAt: now,
            expiresAt: now + SESSION_TTL_MS
        });
        return { token, role, expiresAt: now + SESSION_TTL_MS };
    }

    function resolveAuthRole(req, bodyObj = null) {
        const authHeader = String(req.headers['authorization'] || '').trim();
        const bearer = authHeader.toLowerCase().startsWith('bearer ') ? authHeader.slice(7).trim() : '';
        const token = String(req.headers['x-sanad-admin-token'] || '').trim() || bearer;

        if (token && sessionsMap.has(token)) {
            const sess = sessionsMap.get(token);
            if (sess && sess.expiresAt > Date.now()) {
                return sess.role;
            }
            sessionsMap.delete(token);
        }

        const pin =
            String(req.headers['x-sanad-admin-pin'] || '').trim() ||
            (bodyObj && bodyObj.adminPin ? String(bodyObj.adminPin).trim() : '');

        if (pin && verifyPin(pin)) {
            return 'admin';
        }

        return null;
    }

    function authorize(req, bodyObj = null, allowedRoles = ['admin']) {
        const role = resolveAuthRole(req, bodyObj);
        if (!role || !allowedRoles.includes(role)) {
            return { ok: false, status: 403, role: null };
        }
        return { ok: true, status: 200, role };
    }

    function validateSpecialBindingInput({ targetNumber, specialCode, ownerAcct, deviceHint } = {}) {
        const cleanNum = String(targetNumber || '').trim();
        const cleanCode = String(specialCode || '').trim();
        if (!cleanNum && !cleanCode) {
            return { ok: false, message: 'الرقم أو الكود التعريفي مطلوب للربط الخاص.' };
        }
        return {
            ok: true,
            normalized: {
                targetNumber: cleanNum,
                specialCode: cleanCode,
                ownerAcct: String(ownerAcct || 'سند خاص').trim() || 'سند خاص',
                deviceHint: String(deviceHint || '').slice(0, 120)
            }
        };
    }

    function attachSocketRole(wsClient, role = 'client') {
        const safeRole = ['client', 'admin', 'studio', 'preview'].includes(role) ? role : 'client';
        wsClient._sanadRole = safeRole;
        return safeRole;
    }

    function canDeliverPacketToSocket(wsClient, packet = {}) {
        if (!wsClient || wsClient.readyState !== 1) return false;
        const role = wsClient._sanadRole || 'client';
        const channel = packet.channel || 'client';

        if (channel === 'admin_only') return role === 'admin';
        if (channel === 'studio_only') return role === 'studio' || role === 'admin';
        if (role === 'preview') return false;
        if (role === 'client') return channel === 'client';
        return true;
    }

    function isSafeClientBroadcast(packet = {}) {
        return Boolean(packet && packet.broadcast === true && packet.allowClientBroadcast === true);
    }

    return {
        baseDir,
        normalizeId,
        getRouteRole,
        createSession,
        resolveAuthRole,
        authorize,
        validateSpecialBindingInput,
        attachSocketRole,
        canDeliverPacketToSocket,
        isSafeClientBroadcast,
        getStudioState: () => Object.assign({}, studioState),
        updateStudioState: saveStudioState
    };
}

module.exports = { createGuardCore };
