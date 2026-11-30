const crypto = require('crypto');

const SIM_TIERS = {
    gift_year1: {
        id: 'gift_year1',
        labelAr: 'شريحة سند المجانية (رقم واحد -- السنة الأولى)',
        prefix: '88',
        startSeq: 100001,
        endSeq: 499999,
        requiresPaymentProof: false
    },
    silver: {
        id: 'silver',
        labelAr: 'شريحة سند الفضية (Silver)',
        prefix: '88',
        startSeq: 500001,
        endSeq: 799999,
        requiresPaymentProof: true
    },
    gold: {
        id: 'gold',
        labelAr: 'شريحة سند الذهبية (Gold)',
        prefix: '88',
        startSeq: 800001,
        endSeq: 899999,
        requiresPaymentProof: true
    },
    enterprise_888: {
        id: 'enterprise_888',
        labelAr: 'شريحة سند المؤسسية 888 (VIP / Enterprise)',
        prefix: '888',
        startSeq: 100001,
        endSeq: 999999,
        requiresPaymentProof: true
    }
};

function createSimProtocolEngine(deps) {
    const {
        normIdServer,
        toWesternDigitsServer,
        issuedCodesSet,
        reservedCodesSet,
        scheduleServerStateSave,
        systemScientificName = 'منظومة سند الذكية الموزّعة للاتصال الفوري والرصد الرقمي'
    } = deps;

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
            Object.keys(simState.counters).forEach(k => {
                const v = Number(saved.counters[k]);
                if (Number.isFinite(v) && v >= SIM_TIERS[k].startSeq) {
                    simState.counters[k] = v;
                }
            });
        }
        if (saved.issuedSims && typeof saved.issuedSims === 'object') {
            Object.assign(simState.issuedSims, saved.issuedSims);
        }
        if (saved.giftClaimedBy && typeof saved.giftClaimedBy === 'object') {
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
        while (seq <= tier.endSeq) {
            const candidate = `${tier.prefix}${seq}`;
            const normC = normIdServer(candidate);
            seq += 1;
            if (!issuedCodesSet.has(normC) && !reservedCodesSet.has(normC) && !simState.issuedSims[candidate]) {
                simState.counters[tierId] = seq;
                issuedCodesSet.add(normC);
                reservedCodesSet.add(normC);
                return candidate;
            }
        }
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

    function submitSimApplication(payload) {
        const applicantName = String(payload.applicantName || '').trim();
        const roleType = String(payload.roleType || 'individual').trim();
        const tierId = SIM_TIERS[payload.tierId] ? payload.tierId : 'gift_year1';
        const tier = SIM_TIERS[tierId];
        const contactPhone = toWesternDigitsServer(payload.contactPhone || '').trim();
        const channel = String(payload.channel || 'auto').trim();
        const purpose = String(payload.purpose || '').trim();
        const paymentRef = String(payload.paymentRef || '').trim();
        const joinUrl = String(payload.joinUrl || '').trim();
        const acceptedTerms = Boolean(payload.acceptedTerms);
        const requesterKey = normIdServer(payload.requesterKey || contactPhone || applicantName || 'guest');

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

        scheduleServerStateSave();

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
        const ord = simState.orders.find(o => o.orderId === orderId);
        if (!ord) return { ok: false, status: 404, message: 'الطلب غير موجود.' };
        ord.status = 'active';
        if (paymentRef) ord.paymentRef = String(paymentRef).trim();
        ord.activatedAt = new Date().toISOString();

        if (ord.simNumber && simState.issuedSims[ord.simNumber]) {
            simState.issuedSims[ord.simNumber].status = 'active';
            simState.issuedSims[ord.simNumber].activatedAt = ord.activatedAt;
        }
        scheduleServerStateSave();
        return { ok: true, status: 200, order: ord, simCard: simState.issuedSims[ord.simNumber] || null };
    }

    return {
        SIM_TIERS,
        exportState,
        importState,
        submitSimApplication,
        activatePaidSimOrder,
        buildRoutingGuidance
    };
}

module.exports = {
    SIM_TIERS,
    createSimProtocolEngine
};
