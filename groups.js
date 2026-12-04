(() => {
  'use strict';

  let isBound = false;
  let isSubscribed = false;
  let lastRenderedGroupId = '';
  let lastRenderedMsgCount = -1;

  function toAsciiDigits(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
  }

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
    const normalized = toAsciiDigits(val || '').trim();
    if (window.SanadState && typeof window.SanadState.cleanId === 'function') {
      return window.SanadState.cleanId(normalized);
    }
    return normalized.toLowerCase();
  }

  function getStateSafe() {
    if (!window.SanadState || typeof window.SanadState.getState !== 'function') {
      return { activeAccountId: '', selectedGroupId: '', groups: [], messages: [] };
    }
    return (
      window.SanadState.getState() || {
        activeAccountId: '',
        selectedGroupId: '',
        groups: [],
        messages: []
      }
    );
  }

  function formatTime(ts) {
    if (!ts) return '';
    const n = Number(toAsciiDigits(ts));
    if (!Number.isFinite(n)) return '';
    return new Date(n).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
  }

  function statusMark(status) {
    if (status === 'pending') return '🕒';
    if (status === 'sent') return '✓';
    if (status === 'delivered' || status === 'read') return '✓✓';
    return '✓';
  }

  function notifyGroupMessage(msg, focusEl) {
    const infoEl = document.getElementById('group-members-info');
    if (infoEl) {
      infoEl.textContent = msg;
    } else if (typeof alert === 'function') {
      alert(msg);
    }
    if (focusEl && typeof focusEl.focus === 'function') {
      focusEl.focus();
    }
  }

  function getActiveGroup() {
    const st = getStateSafe();
    const groups = Array.isArray(st.groups) ? st.groups : [];
    if (!groups.length) return null;
    const targetId = String(st.selectedGroupId || '').trim();
    return groups.find((g) => g && g.id === targetId) || groups[0] || null;
  }

  function renderGroups(forceScrollToBottom = false) {
    const select = document.getElementById('group-select');
    const membersEl = document.getElementById('group-members-info');
    const msgsEl = document.getElementById('group-messages-list');
    const st = getStateSafe();
    const myId = cleanPeerId(st.activeAccountId);
    const groups = Array.isArray(st.groups) ? st.groups : [];
    const messages = Array.isArray(st.messages) ? st.messages : [];
    const activeGrp = getActiveGroup();

    if (select) {
      select.innerHTML = groups
        .filter(Boolean)
        .map((g) => {
          const membersCount = Array.isArray(g.members) ? g.members.length : 0;
          const selected = activeGrp && g.id === activeGrp.id ? 'selected' : '';
          return `<option value="${escapeAttr(g.id)}" ${selected}>${escapeHtml(g.name || g.id)} (${membersCount} أعضاء)</option>`;
        })
        .join('');
    }

    if (membersEl && activeGrp) {
      const membersList =
        Array.isArray(activeGrp.members) && activeGrp.members.length
          ? activeGrp.members.map((m) => escapeHtml(m)).join(' ، ')
          : 'لا يوجد';
      const descText = activeGrp.description ? ` -- ${escapeHtml(activeGrp.description)}` : '';
      membersEl.innerHTML = `الأعضاء: ${membersList}${descText}`;
    }

    if (!msgsEl) return;
    if (!activeGrp) {
      lastRenderedGroupId = '';
      lastRenderedMsgCount = 0;
      msgsEl.innerHTML =
        '<div class="empty-hint">لا توجد مجموعة محددة. أنشئ مجموعة جديدة للبدء.</div>';
      return;
    }

    const gMsgs = messages.filter((m) => m && m.groupId === activeGrp.id);
    if (!gMsgs.length) {
      lastRenderedGroupId = activeGrp.id;
      lastRenderedMsgCount = 0;
      msgsEl.innerHTML = '<div class="empty-hint">لا توجد رسائل في هذه المجموعة بعد.</div>';
      return;
    }

    const groupChanged = lastRenderedGroupId !== activeGrp.id;
    const countIncreased = gMsgs.length > lastRenderedMsgCount;

    msgsEl.innerHTML = gMsgs
      .map((m) => {
        const mine = Boolean(myId && cleanPeerId(m.from) === myId);
        const timeStr = formatTime(m.timestamp || Date.now());
        const bodyText = m.deletedForAll
          ? '<span class="msg-deleted">تم حذف هذه الرسالة</span>'
          : escapeHtml(m.text || '');
        return `
        <div class="msg-row ${mine ? 'msg-mine' : 'msg-theirs'}">
          <div class="msg-bubble">
            <div class="msg-sender">${escapeHtml(m.fromName || m.from || '')}</div>
            <div class="msg-text">${bodyText}</div>
            <div class="msg-footer">
              <span>${timeStr}</span>
              ${mine && !m.deletedForAll ? `<span class="msg-status">${statusMark(m.status)}</span>` : ''}
            </div>
          </div>
        </div>`;
      })
      .join('');

    if (forceScrollToBottom || groupChanged || countIncreased) {
      msgsEl.scrollTop = msgsEl.scrollHeight;
    }

    lastRenderedGroupId = activeGrp.id;
    lastRenderedMsgCount = gMsgs.length;
  }

  function createGroup() {
    const nameInput = document.getElementById('new-group-name');
    const membersInput = document.getElementById('new-group-members');
    const descInput = document.getElementById('new-group-desc');
    const name = (nameInput?.value || '').trim();
    if (!name) {
      notifyGroupMessage('يرجى إدخال اسم المجموعة.', nameInput);
      return;
    }

    const st = getStateSafe();
    const myId = cleanPeerId(st.activeAccountId);
    const extraMembers = toAsciiDigits(membersInput?.value || '')
      .split(/[,،\s]+/)
      .map((x) => cleanPeerId(x))
      .filter(Boolean);

    const groupObj = {
      id: `grp-${Date.now()}`,
      name,
      description: (descInput?.value || '').trim() || 'مجموعة عمل وتواصل في سند AI',
      members: Array.from(new Set([myId, ...extraMembers].filter(Boolean))),
      admins: myId ? [myId] : []
    };

    window.SanadState?.setState?.((prev) => {
      const safePrev = prev && typeof prev === 'object' ? prev : {};
      const prevGroups = Array.isArray(safePrev.groups) ? safePrev.groups : [];
      return {
        ...safePrev,
        groups: [...prevGroups, groupObj],
        selectedGroupId: groupObj.id
      };
    }, 'create-group');

    window.SanadRealtime?.sendGroupSync?.(groupObj);
    if (nameInput) nameInput.value = '';
    if (membersInput) membersInput.value = '';
    if (descInput) descInput.value = '';
    renderGroups(true);
  }

  function addMemberToCurrentGroup() {
    const input = document.getElementById('group-add-member-input');
    const memberId = cleanPeerId(input?.value || '');
    const grp = getActiveGroup();
    if (!grp) {
      notifyGroupMessage('يرجى تحديد مجموعة أولاً.', input);
      return;
    }
    if (!memberId) {
      notifyGroupMessage('يرجى إدخال رقم أو معرّف العضو المراد إضافته.', input);
      return;
    }

    const updated = {
      ...grp,
      members: Array.from(new Set([...(Array.isArray(grp.members) ? grp.members : []), memberId]))
    };

    window.SanadState?.setState?.((prev) => {
      const safePrev = prev && typeof prev === 'object' ? prev : {};
      const prevGroups = Array.isArray(safePrev.groups) ? safePrev.groups : [];
      return {
        ...safePrev,
        groups: prevGroups.map((g) => (g && g.id === updated.id ? updated : g))
      };
    }, 'group-member-add');

    window.SanadRealtime?.sendGroupSync?.(updated);
    if (input) input.value = '';
    renderGroups(false);
  }

  function sendGroupMessage() {
    const input = document.getElementById('group-message-input');
    const grp = getActiveGroup();
    const text = (input?.value || '').trim();
    if (!grp) {
      notifyGroupMessage('يرجى تحديد مجموعة قبل إرسال الرسالة.', input);
      return;
    }
    if (!text) return;

    const st = getStateSafe();
    const acc =
      window.SanadState && typeof window.SanadState.getActiveAccount === 'function'
        ? window.SanadState.getActiveAccount()
        : { id: st.activeAccountId, name: st.activeAccountId };
    const from = cleanPeerId(acc?.id);
    if (!from) {
      notifyGroupMessage('يرجى تفعيل حساب أولاً قبل إرسال رسالة للمجموعة.', input);
      return;
    }

    const msgId = `gmsg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    window.SanadRealtime?.enqueueAndSendMessage?.({
      id: msgId,
      clientMsgId: msgId,
      from,
      fromName: acc?.name || from,
      to: '',
      groupId: grp.id,
      channel: 'group',
      kind: 'text',
      text,
      status: 'pending',
      timestamp: Date.now()
    });
    if (input) input.value = '';
    renderGroups(true);
  }

  function bindGroups() {
    if (!isBound) {
      isBound = true;

      document.getElementById('group-select')?.addEventListener('change', (e) => {
        window.SanadState?.setState?.({ selectedGroupId: e.target.value }, 'group-select');
        renderGroups(true);
      });
      document.getElementById('create-group-btn')?.addEventListener('click', createGroup);
      document
        .getElementById('group-add-member-btn')
        ?.addEventListener('click', addMemberToCurrentGroup);
      document.getElementById('group-send-btn')?.addEventListener('click', sendGroupMessage);
      document.getElementById('group-message-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          sendGroupMessage();
        }
      });
    }

    renderGroups(false);

    if (!isSubscribed && window.SanadState && typeof window.SanadState.subscribe === 'function') {
      isSubscribed = true;
      window.SanadState.subscribe(() => renderGroups(false));
    }
  }

  window.SanadGroups = { bindGroups, renderGroups };
})();