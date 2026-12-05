'use strict';

const crypto = require('crypto');

const SIM_TIERS = Object.freeze({
    gift_year1: Object.freeze({
        id: 'gift_year1',
        labelAr: 'شريحة سند المجانية (رقم واحد -- السنة الأولى)',
        prefix: '88',
        startSeq: 100001,
        endSeq: 499999,
        requiresPaymentProof: false
    }),
    silver: Object.freeze({
        id: 'silver',
        labelAr: 'شريحة سند الفضية (Silver)',
        prefix: '88',
        startSeq: 500001,
        endSeq: 799999,
        requiresPaymentProof: true
    }),
    gold: Object.freeze({
        id: 'gold',
        labelAr: 'شريحة سند الذهبية (Gold)',
        prefix: '88',
        startSeq: 800001,
        endSeq: 899999,
        requiresPaymentProof: true
    }),
    enterprise_888: Object.freeze({
        id: 'enterprise_888',
        labelAr: 'شريحة سند المؤسسية 888 (VIP / Enterprise)',
        prefix: '888',
        startSeq: 10000,
        endSeq: 99999,
        requiresPaymentProof: true
    })
});

function defaultToWesternDigits(val) {
    return String(val === undefined || val === null ? '' : val)
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
}

function defaultNormId(val) {
    return defaultToWesternDigits(val).trim().toLowerCase();
}

function normalizeRequesterKey(raw, normFn) {
    const cleaned = normFn(raw);
    if (!cleaned) return 'guest';
    const digitsOnly = cleaned.replace(/[^0-9]/g, '');
    if (digitsOnly.length >= 6) return `tel:${digitsOnly}`;
    return cleaned.slice(0, 80);
}

function isProtectedSovereignSimNumber(numStr) {
    const clean = defaultToWesternDigits(numStr).trim();
    return /^8888888\d$/.test(clean);
}

function createSimProtocolEngine(deps = {}) {
    const safeDeps = deps && typeof deps === 'object' ? deps : {};
    const normIdServer = typeof safeDeps.normIdServer === 'function' ? safeDeps.normIdServer : defaultNormId;
    const toWesternDigitsServer =
        typeof safeDeps.toWesternDigitsServer === 'function'
            ? safeDeps.toWesternDigitsServer
            : defaultToWesternDigits;
    const issuedCodesSet = safeDeps.issuedCodesSet instanceof Set ? safeDeps.issuedCodesSet : new Set();
    const reservedCodesSet = safeDeps.reservedCodesSet instanceof Set ? safeDeps.reservedCodesSet : new Set();
    const scheduleServerStateSave =
        typeof safeDeps.scheduleServerStateSave === 'function'
            ? safeDeps.scheduleServerStateSave
            : () => {};
    const systemScientificName =
        String(safeDeps.systemScientificName || '').trim() ||
        'منظومة سند الذكية الموزّعة للاتصال الفوري والرصد الرقمي';

    const simState = {
        counters: {
            gift_year1: SIM_TIERS.gift_year1.startSeq,
            silver: SIM_TIERS.silver.startSeq,
            gold: SIM_TIERS.gold.startSeq,
            enterprise_888: SIM_TIERS.enterprise_888.startSeq
        },
        issuedSims: {},
        giftClaimedBy: {},
        orders: []
    };

    function persistStateSafe() {
        try {
            scheduleServerStateSave();
        } catch (_) {}
    }

    function exportState() {
        return {
            counters: Object.assign({}, simState.counters),
            issuedSims: Object.assign({}, simState.issuedSims),
            giftClaimedBy: Object.assign({}, simState.giftClaimedBy),
            orders: simState.orders.slice(-500)
        };
    }

    function importState(saved) {
        if (!saved || typeof saved !== 'object') return;
        if (saved.counters && typeof saved.counters === 'object') {
            Object.keys(simState.counters).forEach((k) => {
                const tier = SIM_TIERS[k];
                if (!tier) return;
                const v = Number(saved.counters[k]);
                if (Number.isFinite(v)) {
                    simState.counters[k] = Math.min(Math.max(Math.trunc(v), tier.startSeq), tier.endSeq + 1);
                }
            });
        }
        if (saved.issuedSims && typeof saved.issuedSims === 'object' && !Array.isArray(saved.issuedSims)) {
            Object.assign(simState.issuedSims, saved.issuedSims);
            Object.keys(saved.issuedSims).forEach((num) => {
                const normNum = normIdServer(num);
                if (normNum) {
                    issuedCodesSet.add(normNum);
                    reservedCodesSet.add(normNum);
                }
            });
        }
        if (saved.giftClaimedBy && typeof saved.giftClaimedBy === 'object' && !Array.isArray(saved.giftClaimedBy)) {
            Object.assign(simState.giftClaimedBy, saved.giftClaimedBy);
        }
        if (Array.isArray(saved.orders)) {
            simState.orders = saved.orders.slice(-500);
        }
    }

    function allocateNextSequentialNumber(tierId) {
        const tier = SIM_TIERS[tierId];
        if (!tier) return null;

        let seq = Number(simState.counters[tierId] || tier.startSeq);
        if (!Number.isFinite(seq) || seq < tier.startSeq) {
            seq = tier.startSeq;
        }

        while (seq <= tier.endSeq) {
            const candidate = `${tier.prefix}${seq}`;
            const normC = normIdServer(candidate);
            seq += 1;

            if (isProtectedSovereignSimNumber(candidate)) {
                continue;
            }
            if (!issuedCodesSet.has(normC) && !reservedCodesSet.has(normC) && !simState.issuedSims[candidate]) {
                simState.counters[tierId] = seq;
                issuedCodesSet.add(normC);
                reservedCodesSet.add(normC);
                return candidate;
            }
        }

        simState.counters[tierId] = tier.endSeq + 1;
        return null;
    }

    function buildRoutingGuidance({ applicantName, simNumber, tierLabel, channel, joinUrl }) {
        const namePart = applicantName ? ` ${applicantName}` : '';
        const linkLine = joinUrl ? `\nرابط الانضمام الرسمي: ${joinUrl}` : '';

        if (channel === 'whatsapp') {
            return `منظومة سند (${systemScientificName})\nمرحباً${namePart}، تم تجهيز شريحتك برقم: ${simNumber} (${tierLabel}).\nيرجى فتح تطبيق واتساب (WhatsApp) المرتبط برقمك لاستلام رسالة التوجيه أو إرسال رقمك لإتمام الربط.${linkLine}`;
        }
        if (channel === 'whatsapp_business') {
            return `منظومة سند (${systemScientificName})\nتحية طيبة${namePart}، تم تخصيص رقم الشريحة: ${simNumber} (${tierLabel}).\nيرجى فتح واتساب أعمال (WhatsApp Business) أو التطبيق المعتمد لدى جهتكم لاستلام رسالة التأكيد وإتمام التفعيل.${linkLine}`;
        }
        if (channel === 'viber') {
            return `منظومة سند (${systemScientificName})\nمرحباً${namePart}، رقم شريحتك الجاهز هو: ${simNumber} (${tierLabel}).\nيرجى فتح تطبيق فايبر (Viber) أو تطبيق المراسلة المتوفر فيه رقمك لاستلام الرسالة وإتمام التحقق.${linkLine}`;
        }
        if (channel === 'sanad_call' || channel === 'sanad_sms') {
            return `منظومة سند (${systemScientificName})\nإشعار رسمي عبر نظام سند: رقم الشريحة ${simNumber} (${tierLabel}).\nيتم الإرسال أو الاتصال عبر قنوات منظومة سند الرسمية لإتمام التفعيل.${linkLine}`;
        }
        return `منظومة سند (${systemScientificName})\nمرحباً${namePart}، تم تجهيز رقم الشريحة: ${simNumber} (${tierLabel}).\nيرجى فتح تطبيق المراسلة المتاح لديك (مثل واتساب أو واتساب أعمال أو فايبر) أو البرنامج الذي يتوفر فيه رقمك/حسابك لاستلام الرسالة أو إرسال الرقم وإتمام التفعيل.${linkLine}`;
    }

    function submitSimApplication(payload = {}) {
        const safePayload = payload && typeof payload === 'object' ? payload : {};
        const applicantName = String(safePayload.applicantName || '').trim().slice(0, 140);
        const roleType = String(safePayload.roleType || 'individual').trim().slice(0, 40);
        const tierId = SIM_TIERS[safePayload.tierId] ? safePayload.tierId : 'gift_year1';
        const tier = SIM_TIERS[tierId];
        const contactPhone = toWesternDigitsServer(safePayload.contactPhone || '').trim().slice(0, 32);
        const channel = String(safePayload.channel || 'auto').trim().slice(0, 32);
        const purpose = String(safePayload.purpose || '').trim().slice(0, 240);
        const paymentRef = String(safePayload.paymentRef || '').trim().slice(0, 120);
        const joinUrl = String(safePayload.joinUrl || '').trim().slice(0, 300);
        const acceptedTerms = Boolean(safePayload.acceptedTerms);
        const requesterKey = normalizeRequesterKey(
            safePayload.requesterKey || contactPhone || applicantName || 'guest',
            normIdServer
        );

        if (!applicantName) {
            return { ok: false, status: 400, message: 'يرجى إدخال الاسم الكامل أو اسم الجهة في الاستمارة.' };
        }
        if (!acceptedTerms) {
            return { ok: false, status: 400, message: 'يرجى الموافقة على إقرار الالتزام بشروط منظومة سند.' };
        }

        if (tierId === 'gift_year1') {
            const existingGift = simState.giftClaimedBy[requesterKey];
            if (existingGift && simState.issuedSims[existingGift]) {
                const existingCard = simState.issuedSims[existingGift];
                return {
                    ok: true,
                    status: 200,
                    alreadyClaimed: true,
                    message: 'تم إصدار شريحة الهدية المجانية (رقم واحد) مسبقاً لهذا الطلب.',
                    simCard: existingCard,
                    guidanceMessage: buildRoutingGuidance({
                        applicantName,
                        simNumber: existingCard.simNumber,
                        tierLabel: tier.labelAr,
                        channel,
                        joinUrl
                    })
                };
            }
        }

        const isPaidTier = tier.requiresPaymentProof;
        const status = isPaidTier && !paymentRef ? 'pending_payment' : 'active';
        const simNumber = allocateNextSequentialNumber(tierId);

        if (!simNumber) {
            return { ok: false, status: 409, message: 'نفدت الأرقام التسلسلية المتاحة في هذه الفئة حالياً.' };
        }

        const nowIso = new Date().toISOString();
        const orderId = 'SIM-ORD-' + crypto.randomBytes(4).toString('hex').toUpperCase();

        const simCard = {
            simNumber,
            tierId,
            tierLabel: tier.labelAr,
            holderName: applicantName,
            roleType,
            contactPhone,
            purpose,
            status,
            paymentRef: paymentRef || null,
            issuedAt: nowIso,
            issuer: systemScientificName
        };

        simState.issuedSims[simNumber] = simCard;
        if (tierId === 'gift_year1') {
            simState.giftClaimedBy[requesterKey] = simNumber;
        }

        const orderRecord = {
            orderId,
            applicantName,
            roleType,
            tierId,
            tierLabel: tier.labelAr,
            contactPhone,
            channel,
            purpose,
            paymentRef: paymentRef || null,
            status,
            simNumber,
            createdAt: nowIso
        };
        simState.orders.unshift(orderRecord);
        if (simState.orders.length > 500) simState.orders.length = 500;

        persistStateSafe();

        return {
            ok: true,
            status: 200,
            order: orderRecord,
            simCard,
            guidanceMessage: buildRoutingGuidance({
                applicantName,
                simNumber,
                tierLabel: tier.labelAr,
                channel,
                joinUrl
            })
        };
    }

    function activatePaidSimOrder(orderId, paymentRef) {
        const cleanOrderId = String(orderId || '').trim();
        const ord = simState.orders.find((o) => o && o.orderId === cleanOrderId);
        if (!ord) return { ok: false, status: 404, message: 'الطلب غير موجود.' };

        const activatedAt = new Date().toISOString();
        const cleanPaymentRef = paymentRef ? String(paymentRef).trim().slice(0, 120) : ord.paymentRef || null;

        ord.status = 'active';
        if (cleanPaymentRef) ord.paymentRef = cleanPaymentRef;
        ord.activatedAt = activatedAt;

        if (ord.simNumber && simState.issuedSims[ord.simNumber]) {
            simState.issuedSims[ord.simNumber].status = 'active';
            if (cleanPaymentRef) simState.issuedSims[ord.simNumber].paymentRef = cleanPaymentRef;
            simState.issuedSims[ord.simNumber].activatedAt = activatedAt;
        }

        persistStateSafe();
        return { ok: true, status: 200, order: ord, simCard: simState.issuedSims[ord.simNumber] || null };
    }

    function getSimCard(simNumber) {
        const cleanNum = defaultToWesternDigits(simNumber).trim();
        return cleanNum && simState.issuedSims[cleanNum] ? Object.assign({}, simState.issuedSims[cleanNum]) : null;
    }

    function listRecentOrders(limit = 50) {
        const safeLimit = Math.min(200, Math.max(1, Number(limit) || 50));
        return simState.orders.slice(0, safeLimit).map((o) => Object.assign({}, o));
    }

    return {
        SIM_TIERS,
        exportState,
        importState,
        submitSimApplication,
        activatePaidSimOrder,
        getSimCard,
        listRecentOrders,
        buildRoutingGuidance
    };
}

module.exports = {
    SIM_TIERS,
    createSimProtocolEngine
};