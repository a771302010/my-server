/**
 * Sanad SIM & Identity Protocol (SSIP) Client Logic (Arabic / English)
 * Isolated so UI errors never disrupt touch handling or other app tabs.
 */
'use strict';

var SIM_REQUEST_TIMEOUT_MS = 3500;
var lastIssuedSimCardText = '';
var isSubmittingSimRequest = false;

function toAsciiDigits(value) {
    return String(value === undefined || value === null ? '' : value)
        .replace(/[٠-٩]/g, function(d) { return String(d.charCodeAt(0) - 1632); })
        .replace(/[۰-۹]/g, function(d) { return String(d.charCodeAt(0) - 1776); });
}

function getElement(id) {
    try {
        return document.getElementById(id);
    } catch (_) {
        return null;
    }
}

function getTrimmedValue(id) {
    var el = getElement(id);
    return el && typeof el.value === 'string' ? el.value.trim() : '';
}

function notifySimStatus(textToCopy, message) {
    try {
        if (typeof copyStringToClipboard === 'function') {
            copyStringToClipboard(textToCopy || '', message || '');
        }
    } catch (_) {}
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
    if (phoneEl) {
        var asciiPhone = toAsciiDigits(phoneEl.value || '').trim();
        if (typeof cleanIdValue === 'function') {
            cleanPhone = toAsciiDigits(cleanIdValue(asciiPhone)).trim();
        } else {
            cleanPhone = asciiPhone;
        }
    }

    var safeName = String(applicantName || '').trim();
    var origin = typeof location !== 'undefined' && location.origin ? location.origin : '';

    return {
        applicantName: safeName,
        roleType: roleEl ? roleEl.value : 'individual',
        tierId: tierEl ? tierEl.value : 'gift_year1',
        channel: chanEl ? chanEl.value : 'auto',
        contactPhone: cleanPhone,
        purpose: getTrimmedValue('sim-purpose'),
        paymentRef: toAsciiDigits(getTrimmedValue('sim-payment-ref')),
        joinUrl: origin ? origin + '/?join=' + encodeURIComponent(safeName) : '/?join=' + encodeURIComponent(safeName),
        acceptedTerms: termsEl ? Boolean(termsEl.checked) : true,
        requesterKey: typeof activeAcct !== 'undefined' ? activeAcct : 'guest'
    };
}

function activateLocalSimAccount(card) {
    if (!card || card.status !== 'active' || !card.simNumber) return;

    var normalizedSim = toAsciiDigits(card.simNumber).replace(/\D/g, '').trim();
    if (!normalizedSim) return;

    if (typeof myAccts !== 'undefined' && Array.isArray(myAccts)) {
        if (myAccts.indexOf(normalizedSim) === -1) {
            myAccts.unshift(normalizedSim);
        }
    }
    if (typeof activeAcct !== 'undefined') {
        activeAcct = normalizedSim;
    }
    if (typeof persistState === 'function') persistState();
    if (typeof renderAccts === 'function') renderAccts();
    if (typeof renderActiveHeaderAcct === 'function') renderActiveHeaderAcct();
    if (typeof syncPresenceNow === 'function') syncPresenceNow();
    if (typeof saveContactToDeviceVcf === 'function') {
        saveContactToDeviceVcf(normalizedSim, card.holderName, true);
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
    var simNo = toAsciiDigits((card && card.simNumber) || '');
    return (
        'بطاقة شريحة سند الرسمية -- Sanad Official SIM Card\n' +
        'الاسم / الجهة | Holder: ' + ((card && card.holderName) || '') + '\n' +
        'رقم الشريحة | SIM No.: ' + simNo + '\n' +
        'الفئة | Tier: ' + ((card && card.tierLabel) || '') + ' (' + ((card && card.tierCode) || '') + ')\n\n' +
        (guidanceMessage || '')
    );
}

function renderIssuedSimCard(data) {
    if (!data || !data.simCard) return;
    var card = data.simCard;
    var normalizedSim = toAsciiDigits(card.simNumber || '');
    var box = getElement('sim-issued-card-box');
    var detailsEl = getElement('sim-card-details');
    var guidanceEl = getElement('sim-card-guidance');
    var badgeEl = getElement('sim-card-status-badge');

    activateLocalSimAccount(Object.assign({}, card, { simNumber: normalizedSim }));

    if (badgeEl) {
        badgeEl.textContent =
            card.status === 'active' ? 'ACTIVE • مُفعّلة' : 'PENDING • بانتظار السداد';
    }

    if (detailsEl) {
        detailsEl.textContent = '';
        appendLabeledLine(detailsEl, 'الاسم / الجهة | Holder', card.holderName);
        appendLabeledLine(detailsEl, 'رقم الشريحة | SIM No.', normalizedSim, 'font-mono');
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

    lastIssuedSimCardText = formatSimCardSummary(
        Object.assign({}, card, { simNumber: normalizedSim }),
        data.guidanceMessage
    );
}

function postSimApplyRequest(payload, timeoutMs) {
    var reqInit = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    };

    if (typeof fetchClientWithTimeout === 'function') {
        return fetchClientWithTimeout('/api/sim/apply', reqInit, timeoutMs);
    }

    if (typeof fetch === 'function') {
        if (typeof AbortController !== 'undefined') {
            var controller = new AbortController();
            var timer = setTimeout(function() { controller.abort(); }, timeoutMs);
            reqInit.signal = controller.signal;
            return fetch('/api/sim/apply', reqInit).finally(function() {
                clearTimeout(timer);
            });
        }
        return fetch('/api/sim/apply', reqInit);
    }

    return Promise.reject(new Error('FETCH_UNAVAILABLE'));
}

function submitOfficialSimRequest() {
    try {
        if (isSubmittingSimRequest) return;

        var applicantName = getTrimmedValue('sim-applicant-name');
        if (!applicantName) {
            notifySimStatus('', 'يرجى إدخال الاسم أو الجهة | Name required');
            return;
        }

        var payload = buildSimRequestPayload(applicantName);
        var submitBtn = getElement('sim-submit-btn');
        isSubmittingSimRequest = true;
        if (submitBtn) submitBtn.disabled = true;

        postSimApplyRequest(payload, SIM_REQUEST_TIMEOUT_MS)
            .then(function(r) {
                if (!r || !r.ok) {
                    return r && typeof r.json === 'function'
                        ? r.json().catch(function() { return null; })
                        : null;
                }
                return r.json();
            })
            .then(function(data) {
                if (!data || !data.ok || !data.simCard) {
                    notifySimStatus(
                        '',
                        (data && data.message) || 'تعذر إصدار الشريحة | Issuance failed'
                    );
                    return;
                }

                renderIssuedSimCard(data);

                var cardNumber = toAsciiDigits(data.simCard.simNumber || '');
                var copyNotice = data.alreadyClaimed
                    ? 'تم عرض شريحة الهدية المسجّلة مسبقاً | Free gift SIM already issued'
                    : 'تم إصدار الشريحة ' + cardNumber + ' | SIM Issued';

                notifySimStatus(cardNumber, copyNotice);
            })
            .catch(function() {
                notifySimStatus('', 'تعذر الاتصال بالخادم | Server connection error');
            })
            .finally(function() {
                isSubmittingSimRequest = false;
                if (submitBtn) submitBtn.disabled = false;
            });
    } catch (_) {
        isSubmittingSimRequest = false;
    }
}

function copyIssuedSimCardText() {
    try {
        if (!lastIssuedSimCardText) return;
        notifySimStatus(lastIssuedSimCardText, 'تم نسخ البطاقة | Card copied');
    } catch (_) {}
}