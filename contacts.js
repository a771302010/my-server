(() => {
  'use strict';

  let isBound = false;
  let isSubscribed = false;

  function escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttr(str = '') {
    return escapeHtml(str);
  }

  function cleanPeerId(val) {
    if (window.SanadState && typeof window.SanadState.cleanId === 'function') {
      return window.SanadState.cleanId(val || '');
    }
    return String(val || '').trim().toLowerCase();
  }

  function getStateSafe() {
    if (!window.SanadState || typeof window.SanadState.getState !== 'function') {
      return { activeAccountId: '', selectedPeerId: '', accounts: [], contacts: [] };
    }
    return window.SanadState.getState() || { activeAccountId: '', selectedPeerId: '', accounts: [], contacts: [] };
  }

  function clearValidation() {
    const statusEl = document.getElementById('contacts-status-msg');
    if (statusEl) {
      statusEl.textContent = '';
      statusEl.style.display = 'none';
    }
  }

  function notifyValidation(msg, focusEl) {
    const statusEl = document.getElementById('contacts-status-msg');
    if (statusEl) {
      statusEl.textContent = msg;
      statusEl.style.display = 'block';
    } else if (typeof alert === 'function') {
      alert(msg);
    }
    if (focusEl && typeof focusEl.focus === 'function') {
      focusEl.focus();
    }
  }

  function renderAccountsAndContacts() {
    const st = getStateSafe();
    const activeId = cleanPeerId(st.activeAccountId);
    const accounts = Array.isArray(st.accounts) ? st.accounts : [];
    const contacts = Array.isArray(st.contacts) ? st.contacts : [];

    const accListEl = document.getElementById('accounts-list');
    if (accListEl) {
      accListEl.innerHTML = accounts.map((acc) => {
        if (!acc) return '';
        const aid = cleanPeerId(acc.id);
        const isCurrent = aid === activeId;
        const displayName = escapeHtml(acc.name || aid);
        const displayRole = escapeHtml(acc.role || 'مستخدم');
        const verifiedBadge = acc.verified ? ' • مفعّل ✓' : '';
        return `
          <div class="list-card ${isCurrent ? 'card-active' : ''}">
            <div>
              <strong>${displayName}</strong>
              <div class="muted">${escapeHtml(aid)} • ${displayRole}${verifiedBadge}</div>
            </div>
            <div class="card-actions">
              <button type="button" class="btn-secondary" data-switch-account="${escapeAttr(aid)}">${isCurrent ? 'الحساب النشط' : 'تفعيل الحساب'}</button>
            </div>
          </div>`;
      }).join('');
    }

    const contactsEl = document.getElementById('contacts-list');
    if (contactsEl) {
      contactsEl.innerHTML = contacts.map((c) => {
        if (!c) return '';
        const cid = cleanPeerId(c.id);
        const pres = (window.SanadState && typeof window.SanadState.getPresenceStatus === 'function')
          ? window.SanadState.getPresenceStatus(cid)
          : { online: false, label: 'غير متصل' };
        const dotClass = pres?.online ? 'online-dot' : 'offline-dot';
        return `
          <div class="list-card">
            <div>
              <strong>${escapeHtml(c.name || cid)}</strong>
              <div class="muted">${escapeHtml(cid)} • ${escapeHtml(c.role || 'جهة اتصال')} • <span class="${dotClass}">${escapeHtml(pres?.label || '')}</span></div>
            </div>
            <div class="card-actions">
              <button type="button" class="btn-primary btn-sm" data-chat-contact="${escapeAttr(cid)}">مراسلة</button>
              <button type="button" class="btn-secondary btn-sm" data-call-contact="${escapeAttr(cid)}">اتصال</button>
            </div>
          </div>`;
      }).join('');
    }
  }

  function addAccount() {
    const idInput = document.getElementById('new-account-id');
    const nameInput = document.getElementById('new-account-name');
    const roleInput = document.getElementById('new-account-role');

    const parsedId = cleanPeerId(idInput?.value || '');
    if (!parsedId) {
      notifyValidation('يرجى إدخال رقم هاتف أو معرّف صحيح للحساب.', idInput);
      return;
    }

    clearValidation();
    const name = (nameInput?.value || '').trim() || `حساب ${parsedId}`;
    const role = (roleInput?.value || '').trim() || 'مستخدم سند';

    window.SanadState?.setState?.((prev) => {
      const safePrev = prev && typeof prev === 'object' ? prev : {};
      const prevAccounts = Array.isArray(safePrev.accounts) ? safePrev.accounts : [];
      const exists = prevAccounts.some((a) => a && cleanPeerId(a.id) === parsedId);
      const nextAccounts = exists
        ? prevAccounts.map((a) => (a && cleanPeerId(a.id) === parsedId ? { ...a, name, role, verified: true } : a))
        : [...prevAccounts, { id: parsedId, name, role, verified: true }];

      const nextSelected = cleanPeerId(safePrev.selectedPeerId) === parsedId ? '' : safePrev.selectedPeerId;

      return {
        ...safePrev,
        accounts: nextAccounts,
        activeAccountId: parsedId,
        selectedPeerId: nextSelected
      };
    }, 'add-account');

    window.SanadRealtime?.registerCurrentPeer?.();
    if (idInput) idInput.value = '';
    if (nameInput) nameInput.value = '';
    renderAccountsAndContacts();
  }

  function addContact() {
    const idInput = document.getElementById('new-contact-id');
    const nameInput = document.getElementById('new-contact-name');
    const roleInput = document.getElementById('new-contact-role');

    const parsedId = cleanPeerId(idInput?.value || '');
    if (!parsedId) {
      notifyValidation('يرجى إدخال رقم أو معرّف صحيح لجهة الاتصال.', idInput);
      return;
    }

    clearValidation();
    const name = (nameInput?.value || '').trim() || parsedId;
    const role = (roleInput?.value || '').trim() || 'عميل / زميل';

    window.SanadState?.setState?.((prev) => {
      const safePrev = prev && typeof prev === 'object' ? prev : {};
      const prevContacts = Array.isArray(safePrev.contacts) ? safePrev.contacts : [];
      const filtered = prevContacts.filter((c) => c && cleanPeerId(c.id) !== parsedId);
      return {
        ...safePrev,
        contacts: [{ id: parsedId, name, role, blocked: false, favorite: false }, ...filtered],
        selectedPeerId: parsedId
      };
    }, 'add-contact');

    if (idInput) idInput.value = '';
    if (nameInput) nameInput.value = '';
    renderAccountsAndContacts();
  }

  function bindContacts() {
    if (!isBound) {
      isBound = true;

      document.getElementById('add-account-btn')?.addEventListener('click', addAccount);
      document.getElementById('add-contact-btn')?.addEventListener('click', addContact);

      document.getElementById('accounts-list')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-switch-account]');
        if (!btn) return;
        const aid = cleanPeerId(btn.getAttribute('data-switch-account'));
        if (!aid) return;
        clearValidation();
        window.SanadState?.setState?.((prev) => {
          const safePrev = prev && typeof prev === 'object' ? prev : {};
          const nextSelected = cleanPeerId(safePrev.selectedPeerId) === aid ? '' : safePrev.selectedPeerId;
          return { ...safePrev, activeAccountId: aid, selectedPeerId: nextSelected };
        }, 'switch-account');
        window.SanadRealtime?.registerCurrentPeer?.();
        renderAccountsAndContacts();
      });

      document.getElementById('contacts-list')?.addEventListener('click', (e) => {
        const chatBtn = e.target.closest('[data-chat-contact]');
        if (chatBtn) {
          const cid = cleanPeerId(chatBtn.getAttribute('data-chat-contact'));
          if (!cid) return;
          window.SanadState?.setState?.({ selectedPeerId: cid }, 'chat-contact');
          window.SanadNav?.setPane?.('chats');
          return;
        }
        const callBtn = e.target.closest('[data-call-contact]');
        if (callBtn) {
          const cid = cleanPeerId(callBtn.getAttribute('data-call-contact'));
          if (!cid) return;
          window.SanadState?.setState?.({ selectedPeerId: cid }, 'call-contact');
          window.SanadNav?.setPane?.('calls');
          const targetInput = document.getElementById('call-target-input');
          if (targetInput) targetInput.value = cid;
        }
      });
    }

    renderAccountsAndContacts();

    if (!isSubscribed && window.SanadState && typeof window.SanadState.subscribe === 'function') {
      isSubscribed = true;
      window.SanadState.subscribe(() => renderAccountsAndContacts());
    }
  }

  window.SanadContacts = { bindContacts, renderAccountsAndContacts };
})();