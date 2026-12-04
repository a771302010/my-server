(() => {
  'use strict';

  let mediaRecorder = null;
  let audioChunks = [];
  let recordStartTs = 0;
  let replyDraft = null;
  let typingTimer = null;
  let visibilityBound = false;
  const sentReadReceipts = new Set();

  function toAsciiDigits(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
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
    if (status === 'delivered') return '✓✓';
    if (status === 'read') return '✓✓ مقروء';
    return '✓';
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
      return { activeAccountId: '', selectedPeerId: '', contacts: [], messages: [] };
    }
    return (
      window.SanadState.getState() || {
        activeAccountId: '',
        selectedPeerId: '',
        contacts: [],
        messages: []
      }
    );
  }

  function getDirectMessages(peerId) {
    const cleanPeer = cleanPeerId(peerId);
    if (!cleanPeer) return [];
    const st = getStateSafe();
    const msgs = Array.isArray(st.messages) ? st.messages : [];
    return msgs.filter(
      (m) =>
        m &&
        !m.groupId &&
        (cleanPeerId(m.from) === cleanPeer || cleanPeerId(m.to) === cleanPeer)
    );
  }

  function renderPeerSelector() {
    const select = document.getElementById('chat-peer-select');
    const st = getStateSafe();
    const activeId = cleanPeerId(st.activeAccountId);
    if (!select) return;

    const contacts = Array.isArray(st.contacts) ? st.contacts : [];
    const selectedPeer = cleanPeerId(st.selectedPeerId);

    const options = contacts
      .filter((c) => c && !c.blocked && cleanPeerId(c.id) !== activeId)
      .map((c) => {
        const cid = cleanPeerId(c.id);
        const pres =
          window.SanadState && typeof window.SanadState.getPresenceStatus === 'function'
            ? window.SanadState.getPresenceStatus(cid)
            : { label: 'متصل' };
        const selected = cid === selectedPeer ? 'selected' : '';
        return `<option value="${escapeAttribute(cid)}" ${selected}>${escapeHtml(c.name || cid)} (${escapeHtml(cid)}) -- ${escapeHtml(pres.label || '')}</option>`;
      });

    select.innerHTML =
      options.join('') ||
      `<option value="+967770000002">عبدالله عسيلو (+967770000002)</option>`;
  }

  function renderMessages() {
    renderPeerSelector();
    const listEl = document.getElementById('chat-messages-list');
    const headerPeerEl = document.getElementById('chat-active-peer-info');
    if (!listEl) return;

    const st = getStateSafe();
    const myId = cleanPeerId(st.activeAccountId);
    const peerId = cleanPeerId(st.selectedPeerId);
    const contacts = Array.isArray(st.contacts) ? st.contacts : [];
    const contact = contacts.find((c) => c && cleanPeerId(c.id) === peerId);
    const pres =
      window.SanadState && typeof window.SanadState.getPresenceStatus === 'function'
        ? window.SanadState.getPresenceStatus(peerId)
        : { label: 'متصل' };

    if (headerPeerEl) {
      headerPeerEl.textContent = `${contact?.name || peerId || 'محادثة'} • ${pres.label || ''}`;
    }

    const msgs = getDirectMessages(peerId);
    if (!msgs.length) {
      listEl.innerHTML =
        '<div class="empty-hint">لا توجد رسائل بعد في هذه المحادثة. ابدأ بإرسال رسالة نصية أو صوتية أو مرفق.</div>';
      return;
    }

    listEl.innerHTML = msgs
      .map((m) => {
        const senderClean = cleanPeerId(m.from);
        const mine = Boolean(myId && senderClean === myId);
        const bubbleClass = mine ? 'msg-row msg-mine' : 'msg-row msg-theirs';
        const replyHtml = m.replyTo
          ? `<div class="msg-reply-box">رد على: ${escapeHtml(m.replyTo.text || 'رسالة')}</div>`
          : '';

        let bodyHtml = '';
        if (m.deletedForAll) {
          bodyHtml = `<div class="msg-deleted">تم حذف هذه الرسالة</div>`;
        } else if (m.kind === 'audio' && m.mediaUrl) {
          const sec = Number(toAsciiDigits(m.durationSec || 0)) || 0;
          bodyHtml = `
          <div class="msg-audio">
            <audio controls preload="metadata" src="${escapeAttribute(m.mediaUrl)}"></audio>
            <span class="msg-meta-tag">رسالة صوتية ${sec ? `(${sec}ث)` : ''}</span>
          </div>`;
        } else if (m.kind === 'image' && m.mediaUrl) {
          bodyHtml = `
          <div class="msg-image">
            <img src="${escapeAttribute(m.mediaUrl)}" alt="${escapeAttribute(m.mediaName || 'صورة')}" loading="lazy" />
            ${m.text ? `<div class="msg-caption">${escapeHtml(m.text)}</div>` : ''}
          </div>`;
        } else if (m.kind === 'file' && m.mediaUrl) {
          bodyHtml = `
          <div class="msg-file">
            <a href="${escapeAttribute(m.mediaUrl)}" target="_blank" rel="noopener">📎 ${escapeHtml(m.mediaName || 'ملف مرفق')}</a>
            ${m.text ? `<div class="msg-caption">${escapeHtml(m.text)}</div>` : ''}
          </div>`;
        } else {
          bodyHtml = `<div class="msg-text">${escapeHtml(m.text || '')}</div>`;
        }

        const editedTag = m.editedAt ? ' <span class="msg-edited">(معدّلة)</span>' : '';
        const actionsHtml = !m.deletedForAll
          ? `
        <div class="msg-actions">
          <button type="button" class="btn-mini" data-chat-action="reply" data-msg-id="${escapeAttribute(m.id)}">رد</button>
          <button type="button" class="btn-mini" data-chat-action="copy" data-msg-id="${escapeAttribute(m.id)}">نسخ</button>
          ${
            mine
              ? `
            <button type="button" class="btn-mini" data-chat-action="edit" data-msg-id="${escapeAttribute(m.id)}">تعديل</button>
            <button type="button" class="btn-mini btn-danger-mini" data-chat-action="delete" data-msg-id="${escapeAttribute(m.id)}">حذف</button>
          `
              : ''
          }
        </div>`
          : '';

        return `
        <div class="${bubbleClass}" data-id="${escapeAttribute(m.id)}">
          <div class="msg-bubble">
            <div class="msg-sender">${escapeHtml(m.fromName || m.from || '')}</div>
            ${replyHtml}
            ${bodyHtml}
            <div class="msg-footer">
              <span>${formatTime(m.timestamp)}${editedTag}</span>
              ${mine ? `<span class="msg-status">${statusMark(m.status)}</span>` : ''}
            </div>
            ${actionsHtml}
          </div>
        </div>`;
      })
      .join('');

    listEl.scrollTop = listEl.scrollHeight;

    // إرسال إشعارات القراءة للرسائل الواردة مرة واحدة لكل رسالة
    msgs.forEach((m) => {
      const senderClean = cleanPeerId(m.from);
      const isIncoming = Boolean(senderClean && senderClean !== myId);
      if (isIncoming && m.status !== 'read' && m.id && !sentReadReceipts.has(m.id)) {
        sentReadReceipts.add(m.id);
        window.SanadRealtime?.sendReceipt?.(m.id, senderClean, 'read');
      }
    });
  }

  function escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeAttribute(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function setReplyBanner(msgObj = null) {
    replyDraft = msgObj
      ? {
          id: msgObj.id,
          text: msgObj.text || 'مرفق',
          fromName: msgObj.fromName || msgObj.from || ''
        }
      : null;
    const banner = document.getElementById('chat-reply-banner');
    const textEl = document.getElementById('chat-reply-text');
    if (!banner || !textEl) return;
    if (replyDraft) {
      banner.style.display = 'flex';
      textEl.textContent = `رد على ${replyDraft.fromName}: ${replyDraft.text}`;
    } else {
      banner.style.display = 'none';
      textEl.textContent = '';
    }
  }

  async function uploadMediaPayload(dataUrl, fileName, mimeType) {
    const upRes = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl, fileName, mimeType })
    });
    const upJson = await upRes.json().catch(() => ({}));
    if (!upRes.ok || !upJson.ok) {
      throw new Error(upJson.error || upJson.message || `فشل رفع الملف (${upRes.status})`);
    }
    return upJson;
  }

  async function sendTextMessage() {
    const input = document.getElementById('chat-message-input');
    if (!input) return;
    const text = input.value.trim();
    if (!text) return;

    const st = getStateSafe();
    const acc =
      window.SanadState && typeof window.SanadState.getActiveAccount === 'function'
        ? window.SanadState.getActiveAccount()
        : { id: st.activeAccountId, name: st.activeAccountId };
    const to = cleanPeerId(st.selectedPeerId);
    const from = cleanPeerId(acc?.id);
    if (!from || !to) {
      alert('يرجى تحديد الحساب النشط والطرف المستهدف قبل إرسال الرسالة.');
      return;
    }

    const msgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const msgObj = {
      id: msgId,
      clientMsgId: msgId,
      from,
      fromName: acc?.name || from,
      to,
      groupId: '',
      channel: 'direct',
      kind: 'text',
      text,
      replyTo: replyDraft,
      status: 'pending',
      timestamp: Date.now()
    };

    input.value = '';
    setReplyBanner(null);
    window.SanadRealtime?.enqueueAndSendMessage?.(msgObj);
    renderMessages();
  }

  async function toggleVoiceRecording() {
    const btn = document.getElementById('chat-voice-btn');
    if (!mediaRecorder) {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function' ||
        typeof MediaRecorder === 'undefined'
      ) {
        alert('المتصفح لا يدعم التسجيل الصوتي المباشر.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        audioChunks = [];
        mediaRecorder = new MediaRecorder(stream);
        recordStartTs = Date.now();
        mediaRecorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) audioChunks.push(e.data);
        };
        mediaRecorder.onstop = async () => {
          stream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch (_) {}
          });
          const durationSec = Math.max(1, Math.round((Date.now() - recordStartTs) / 1000));
          const mimeType = mediaRecorder?.mimeType || 'audio/webm';
          const blob = new Blob(audioChunks, { type: mimeType });
          mediaRecorder = null;
          if (btn) btn.textContent = '🎤 تسجيل صوت';

          if (!blob.size) return;
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              const upJson = await uploadMediaPayload(
                reader.result,
                `voice-${Date.now()}.webm`,
                blob.type || mimeType
              );
              const st = getStateSafe();
              const acc =
                window.SanadState && typeof window.SanadState.getActiveAccount === 'function'
                  ? window.SanadState.getActiveAccount()
                  : { id: st.activeAccountId, name: st.activeAccountId };
              const msgId = `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              window.SanadRealtime?.enqueueAndSendMessage?.({
                id: msgId,
                clientMsgId: msgId,
                from: cleanPeerId(acc?.id),
                fromName: acc?.name || cleanPeerId(acc?.id),
                to: cleanPeerId(st.selectedPeerId),
                channel: 'direct',
                kind: 'audio',
                mediaUrl: upJson.mediaUrl,
                mediaName: upJson.mediaName,
                mediaType: upJson.mediaType,
                mediaSize: upJson.mediaSize,
                durationSec,
                status: 'pending',
                timestamp: Date.now()
              });
              renderMessages();
            } catch (err) {
              alert(`تعذر إرسال الرسالة الصوتية: ${err?.message || 'خطأ غير معروف'}`);
            }
          };
          reader.readAsDataURL(blob);
        };
        mediaRecorder.start();
        if (btn) btn.textContent = '⏹ إيقاف وإرسال';
      } catch (err) {
        alert(`تعذر تشغيل الميكروفون: ${err?.message || 'خطأ غير معروف'}`);
      }
    } else {
      try {
        mediaRecorder.stop();
      } catch (_) {}
    }
  }

  async function handleFileSelected(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const upJson = await uploadMediaPayload(
          reader.result,
          file.name,
          file.type || 'application/octet-stream'
        );
        const isImg = (file.type || '').startsWith('image/');
        const st = getStateSafe();
        const acc =
          window.SanadState && typeof window.SanadState.getActiveAccount === 'function'
            ? window.SanadState.getActiveAccount()
            : { id: st.activeAccountId, name: st.activeAccountId };
        const msgId = `file-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const captionInput = document.getElementById('chat-message-input');
        const caption = captionInput?.value.trim() || '';
        if (captionInput) captionInput.value = '';

        window.SanadRealtime?.enqueueAndSendMessage?.({
          id: msgId,
          clientMsgId: msgId,
          from: cleanPeerId(acc?.id),
          fromName: acc?.name || cleanPeerId(acc?.id),
          to: cleanPeerId(st.selectedPeerId),
          channel: 'direct',
          kind: isImg ? 'image' : 'file',
          text: caption,
          mediaUrl: upJson.mediaUrl,
          mediaName: upJson.mediaName,
          mediaType: upJson.mediaType,
          mediaSize: upJson.mediaSize,
          status: 'pending',
          timestamp: Date.now()
        });
        renderMessages();
      } catch (err) {
        alert(`تعذر إرسال الملف: ${err?.message || 'خطأ غير معروف'}`);
      }
    };
    reader.readAsDataURL(file);
  }

  function bindChats() {
    document.getElementById('chat-peer-select')?.addEventListener('change', (e) => {
      const peerId = cleanPeerId(e.target.value);
      window.SanadState?.setState?.({ selectedPeerId: peerId }, 'peer-select');
      window.SanadRealtime?.requestSync?.();
      renderMessages();
    });

    document.getElementById('chat-send-btn')?.addEventListener('click', sendTextMessage);
    document.getElementById('chat-message-input')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendTextMessage();
      }
      clearTimeout(typingTimer);
      const st = getStateSafe();
      const targetPeer = cleanPeerId(st.selectedPeerId);
      if (targetPeer) {
        window.SanadRealtime?.sendTyping?.(targetPeer, true);
        typingTimer = setTimeout(() => {
          window.SanadRealtime?.sendTyping?.(targetPeer, false);
        }, 1200);
      }
    });

    document
      .getElementById('chat-cancel-reply-btn')
      ?.addEventListener('click', () => setReplyBanner(null));
    document.getElementById('chat-voice-btn')?.addEventListener('click', toggleVoiceRecording);
    document.getElementById('chat-file-input')?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) handleFileSelected(file);
      e.target.value = '';
    });

    document.getElementById('chat-messages-list')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-chat-action]');
      if (!btn) return;
      const action = btn.getAttribute('data-chat-action');
      const msgId = btn.getAttribute('data-msg-id');
      const st = getStateSafe();
      const msgs = Array.isArray(st.messages) ? st.messages : [];
      const target = msgs.find((m) => m && m.id === msgId);
      if (!target) return;

      if (action === 'reply') {
        setReplyBanner(target);
        document.getElementById('chat-message-input')?.focus();
      } else if (action === 'copy') {
        navigator.clipboard?.writeText(target.text || target.mediaUrl || '').catch(() => {});
      } else if (action === 'edit') {
        const nextText = prompt('تعديل نص الرسالة:', target.text || '');
        if (nextText !== null && nextText.trim()) {
          window.SanadRealtime?.sendEditOrDelete?.({
            action: 'edit',
            msgId: target.id,
            to: target.to,
            text: nextText.trim()
          });
        }
      } else if (action === 'delete') {
        if (confirm('هل تريد حذف هذه الرسالة؟')) {
          window.SanadRealtime?.sendEditOrDelete?.({
            action: 'delete',
            msgId: target.id,
            to: target.to
          });
        }
      }
    });

    if (!visibilityBound && typeof document !== 'undefined') {
      visibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && mediaRecorder && mediaRecorder.state === 'recording') {
          try {
            mediaRecorder.stop();
          } catch (_) {}
        }
      });
    }

    renderMessages();
    if (window.SanadState && typeof window.SanadState.subscribe === 'function') {
      window.SanadState.subscribe(() => renderMessages());
    }
  }

  window.SanadChats = { bindChats, renderMessages };
})();