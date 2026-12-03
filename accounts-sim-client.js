/**
 * Sanad SIM & Identity Protocol (SSIP) Client Logic (Arabic / English)
 * Isolated so UI errors never disrupt touch handling or other app tabs.
 */
'use strict';

var SIM_REQUEST_TIMEOUT_MS = 3500;
var lastIssuedSimCardText = '';

function getElement(id) {
    return document.getElementById(id);
}

function getTrimmedValue(id) {
    var el = getElement(id);
    return el && typeof el.value === 'string' ? el.value.trim() : '';
}

function onSimTierChange() {
    try {
        var sel = getElement('sim-tier-select');
        var payWrap = getElement('sim-payment-ref-wrap');
        if (!sel || !payWrap) return;
        var isPaid = sel.value !== 'gift_year1';
        payWrap.classList.toggle('hidden', !isPaid);
    } catch (_) {}
}

function buildSimRequestPayload(applicantName) {
    var roleEl = getElement('sim-role-type');
    var tierEl = getElement('sim-tier-select');
    var chanEl = getElement('sim-channel-select');
    var phoneEl = getElement('sim-contact-phone');
    var termsEl = getElement('sim-accept-terms');

    var cleanPhone = '';
    if (phoneEl && typeof cleanIdValue === 'function') {
        cleanPhone = cleanIdValue(phoneEl.value);
    } else if (phoneEl) {
        cleanPhone = phoneEl.value.trim();
    }

    return {
        applicantName: applicantName,
        roleType: roleEl ? roleEl.value : 'individual',
        tierId: tierEl ? tierEl.value : 'gift_year1',
        channel: chanEl ? chanEl.value : 'auto',
        contactPhone: cleanPhone,
        purpose: getTrimmedValue('sim-purpose'),
        paymentRef: getTrimmedValue('sim-payment-ref'),
        joinUrl: location.origin + '/?join=' + encodeURIComponent(applicantName),
        acceptedTerms: termsEl ? Boolean(termsEl.checked) : true,
        requesterKey: typeof activeAcct !== 'undefined' ? activeAcct : 'guest'
    };
}

function activateLocalSimAccount(card) {
    if (!card || card.status !== 'active' || !card.simNumber) return;

    if (typeof myAccts !== 'undefined' && Array.isArray(myAccts)) {
        if (myAccts.indexOf(card.simNumber) === -1) {
            myAccts.unshift(card.simNumber);
        }
    }
    if (typeof activeAcct !== 'undefined') {
        activeAcct = card.simNumber;
    }
    if (typeof persistState === 'function') persistState();
    if (typeof renderAccts === 'function') renderAccts();
    if (typeof renderActiveHeaderAcct === 'function') renderActiveHeaderAcct();
    if (typeof syncPresenceNow === 'function') syncPresenceNow();
    if (typeof saveContactToDeviceVcf === 'function') {
        saveContactToDeviceVcf(card.simNumber, card.holderName, true);
    }
}

function appendLabeledLine(container, labelText, valueText, extraClass) {
    var line = document.createElement('div');
    line.appendChild(document.createTextNode(labelText + ': '));

    var strongEl = document.createElement('b');
    if (extraClass) strongEl.className = extraClass;
    strongEl.textContent = valueText || '';
    line.appendChild(strongEl);

    container.appendChild(line);
}

function formatSimCardSummary(card, guidanceMessage) {
    return (
        'بطاقة شريحة سند الرسمية -- Sanad Official SIM Card\n' +
        'الاسم / الجهة | Holder: ' + (card.holderName || '') + '\n' +
        'رقم الشريحة | SIM No.: ' + (card.simNumber || '') + '\n' +
        'الفئة | Tier: ' + (card.tierLabel || '') + ' (' + (card.tierCode || '') + ')\n\n' +
        (guidanceMessage || '')
    );
}

function renderIssuedSimCard(data) {
    var card = data.simCard;
    var box = getElement('sim-issued-card-box');
    var detailsEl = getElement('sim-card-details');
    var guidanceEl = getElement('sim-card-guidance');
    var badgeEl = getElement('sim-card-status-badge');

    activateLocalSimAccount(card);

    if (badgeEl) {
        badgeEl.textContent =
            card.status === 'active' ? 'ACTIVE • مُفعّلة' : 'PENDING • بانتظار السداد';
    }

    if (detailsEl) {
        detailsEl.textContent = '';
        appendLabeledLine(detailsEl, 'الاسم / الجهة | Holder', card.holderName);
        appendLabeledLine(detailsEl, 'رقم الشريحة | SIM No.', card.simNumber, 'font-mono');
        appendLabeledLine(
            detailsEl,
            'الفئة | Tier',
            (card.tierLabel || '') + ' (' + (card.tierCode || '') + ')'
        );
    }

    if (guidanceEl) {
        guidanceEl.textContent = data.guidanceMessage || '';
    }

    if (box) {
        box.classList.remove('hidden');
    }

    lastIssuedSimCardText = formatSimCardSummary(card, data.guidanceMessage);
}

function submitOfficialSimRequest() {
    try {
        var applicantName = getTrimmedValue('sim-applicant-name');
        if (!applicantName) {
            return copyStringToClipboard('', 'يرجى إدخال الاسم أو الجهة | Name required');
        }

        var payload = buildSimRequestPayload(applicantName);

        fetchClientWithTimeout('/api/sim/apply', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }, SIM_REQUEST_TIMEOUT_MS)
        .then(function(r) { return r.json(); })
        .then(function(data) {
            if (!data || !data.ok || !data.simCard) {
                return copyStringToClipboard(
                    '',
                    (data && data.message) || 'تعذر إصدار الشريحة | Issuance failed'
                );
            }

            renderIssuedSimCard(data);

            var cardNumber = data.simCard.simNumber || '';
            var copyNotice = data.alreadyClaimed
                ? 'تم عرض شريحة الهدية المسجّلة مسبقاً | Free gift SIM already issued'
                : 'تم إصدار الشريحة ' + cardNumber + ' | SIM Issued';

            copyStringToClipboard(cardNumber, copyNotice);
        })
        .catch(function() {
            copyStringToClipboard('', 'تعذر الاتصال بالخادم | Server connection error');
        });
    } catch (_) {}
}

function copyIssuedSimCardText() {
    try {
        if (!lastIssuedSimCardText) return;
        copyStringToClipboard(lastIssuedSimCardText, 'تم نسخ البطاقة | Card copied');
    } catch (_) {}
}
