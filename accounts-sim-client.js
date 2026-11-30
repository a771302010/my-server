/**
 * Sanad SIM & Identity Protocol (SSIP) Client Logic (Arabic / English)
 * Isolated so UI errors never disrupt touch handling or other app tabs.
 */
var lastIssuedSimCardText = '';

function onSimTierChange() {
    try {
        var sel = document.getElementById('sim-tier-select');
        var payWrap = document.getElementById('sim-payment-ref-wrap');
        if (!sel || !payWrap) return;
        var isPaid = sel.value !== 'gift_year1';
        payWrap.classList.toggle('hidden', !isPaid);
    } catch (_) {}
}

function submitOfficialSimRequest() {
    try {
        var nameEl = document.getElementById('sim-applicant-name');
        var roleEl = document.getElementById('sim-role-type');
        var tierEl = document.getElementById('sim-tier-select');
        var chanEl = document.getElementById('sim-channel-select');
        var phoneEl = document.getElementById('sim-contact-phone');
        var purposeEl = document.getElementById('sim-purpose');
        var payRefEl = document.getElementById('sim-payment-ref');
        var termsEl = document.getElementById('sim-accept-terms');

        var applicantName = nameEl ? nameEl.value.trim() : '';
        if (!applicantName) {
            return copyStringToClipboard('', 'يرجى إدخال الاسم أو الجهة | Name required');
        }

        var tierId = tierEl ? tierEl.value : 'gift_year1';
        var joinUrl = location.origin + '/?join=' + encodeURIComponent(applicantName);

        fetchClientWithTimeout('/api/sim/apply', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                applicantName: applicantName,
                roleType: roleEl ? roleEl.value : 'individual',
                tierId: tierId,
                channel: chanEl ? chanEl.value : 'auto',
                contactPhone: phoneEl ? cleanIdValue(phoneEl.value) : '',
                purpose: purposeEl ? purposeEl.value.trim() : '',
                paymentRef: payRefEl ? payRefEl.value.trim() : '',
                joinUrl: joinUrl,
                acceptedTerms: termsEl ? Boolean(termsEl.checked) : true,
                requesterKey: typeof activeAcct !== 'undefined' ? activeAcct : 'guest'
            })
        }, 3500)
        .then(function(r) { return r.json(); })
        .then(function(data) {
            if (!data || !data.ok || !data.simCard) {
                return copyStringToClipboard('', (data && data.message) || 'تعذر إصدار الشريحة | Issuance failed');
            }
            var card = data.simCard;
            var box = document.getElementById('sim-issued-card-box');
            var detailsEl = document.getElementById('sim-card-details');
            var guidanceEl = document.getElementById('sim-card-guidance');
            var badgeEl = document.getElementById('sim-card-status-badge');

            if (card.status === 'active' && card.simNumber && typeof myAccts !== 'undefined') {
                if (myAccts.indexOf(card.simNumber) === -1) myAccts.unshift(card.simNumber);
                activeAcct = card.simNumber;
                if (typeof persistState === 'function') persistState();
                if (typeof renderAccts === 'function') renderAccts();
                if (typeof renderActiveHeaderAcct === 'function') renderActiveHeaderAcct();
                if (typeof syncPresenceNow === 'function') syncPresenceNow();
                if (typeof saveContactToDeviceVcf === 'function') {
                    saveContactToDeviceVcf(card.simNumber, card.holderName, true);
                }
            }

            if (badgeEl) {
                badgeEl.textContent = card.status === 'active' ? 'ACTIVE • مُفعّلة' : 'PENDING • بانتظار السداد';
            }
            if (detailsEl) {
                detailsEl.innerHTML =
                    '<div>الاسم / الجهة | Holder: <b>' + escapeHtml(card.holderName) + '</b></div>' +
                    '<div>رقم الشريحة | SIM No.: <b class="font-mono text-[#7ad7be]">' + escapeHtml(card.simNumber) + '</b></div>' +
                    '<div>الفئة | Tier: <b>' + escapeHtml(card.tierLabel) + '</b> (' + escapeHtml(card.tierCode || '') + ')</div>';
            }
            if (guidanceEl) {
                guidanceEl.textContent = data.guidanceMessage || '';
            }
            if (box) box.classList.remove('hidden');

            lastIssuedSimCardText =
                'بطاقة شريحة سند الرسمية -- Sanad Official SIM Card\n' +
                'الاسم / الجهة | Holder: ' + card.holderName + '\n' +
                'رقم الشريحة | SIM No.: ' + card.simNumber + '\n' +
                'الفئة | Tier: ' + card.tierLabel + ' (' + (card.tierCode || '') + ')\n\n' +
                (data.guidanceMessage || '');

            copyStringToClipboard(
                card.simNumber,
                data.alreadyClaimed
                    ? 'تم عرض شريحة الهدية المسجّلة مسبقاً | Free gift SIM already issued'
                    : ('تم إصدار الشريحة ' + card.simNumber + ' | SIM Issued')
            );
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
