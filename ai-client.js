(() => {
  'use strict';

  let isRunningAiAction = false;

  function toAsciiDigits(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
  }

  function getStateSafe() {
    if (!window.SanadState || typeof window.SanadState.getState !== 'function') {
      return { aiHistory: [], messages: [], selectedPeerId: '', selectedGroupId: '' };
    }
    return (
      window.SanadState.getState() || {
        aiHistory: [],
        messages: [],
        selectedPeerId: '',
        selectedGroupId: ''
      }
    );
  }

  function setStateSafe(updater, reason) {
    if (!window.SanadState || typeof window.SanadState.setState !== 'function') return;
    window.SanadState.setState((prev) => {
      const safePrev = prev && typeof prev === 'object' ? prev : {};
      const next = typeof updater === 'function' ? updater(safePrev) : updater;
      return {
        ...safePrev,
        ...next,
        aiHistory: Array.isArray(next?.aiHistory)
          ? next.aiHistory
          : Array.isArray(safePrev.aiHistory)
            ? safePrev.aiHistory
            : []
      };
    }, reason);
  }

  function cleanPeerId(val) {
    const normalized = toAsciiDigits(val || '').trim();
    if (window.SanadState && typeof window.SanadState.cleanId === 'function') {
      return window.SanadState.cleanId(normalized);
    }
    return normalized.toLowerCase();
  }

  function escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function setAiButtonsDisabled(disabled) {
    const ids = ['ai-ask-btn', 'ai-summarize-btn', 'ai-draft-btn', 'ai-classify-btn'];
    for (const id of ids) {
      const btn = document.getElementById(id);
      if (btn) btn.disabled = Boolean(disabled);
    }
  }

  function renderAiHistory() {
    const listEl = document.getElementById('ai-messages-list');
    if (!listEl) return;
    const st = getStateSafe();
    const history = Array.isArray(st.aiHistory) ? st.aiHistory : [];
    listEl.innerHTML = history
      .map((item) => {
        const isUser = item && item.role === 'user';
        return `
        <div class="msg-row ${isUser ? 'msg-mine' : 'msg-theirs'}">
          <div class="msg-bubble">
            <div class="msg-sender">${isUser ? 'أنت' : 'مساعد سند AI'}</div>
            <div class="msg-text" style="white-space:pre-line">${escapeHtml(item?.text || '')}</div>
          </div>
        </div>`;
      })
      .join('');
    listEl.scrollTop = listEl.scrollHeight;
  }

  async function fetchWithTimeout(url, options = {}, timeoutMs = 12000) {
    if (typeof AbortController === 'undefined') {
      return await fetch(url, options);
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  async function callAiEndpoint(payload) {
    const res = await fetchWithTimeout(
      '/api/ai/assistant',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      },
      12000
    );

    if (res.status === 404) {
      const fallbackUrl = payload.mode === 'summarize' ? '/api/ai/summarize' : '/api/ai/chat';
      const fallbackBody =
        payload.mode === 'summarize'
          ? { messages: payload.messages, peerLabel: payload.peerLabel || '' }
          : { prompt: payload.text, mode: payload.mode };
      const fbRes = await fetchWithTimeout(
        fallbackUrl,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(fallbackBody)
        },
        12000
      );
      const fbData = await fbRes.json().catch(() => ({}));
      if (!fbRes.ok) {
        throw new Error(fbData?.message || fbData?.error || `HTTP ${fbRes.status}`);
      }
      return {
        answer: fbData.answer || fbData.reply || fbData.summary || 'تم تنفيذ الطلب.',
        actionItems: Array.isArray(fbData.actionItems) ? fbData.actionItems : []
      };
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.message || data?.error || `HTTP ${res.status}`);
    }
    return data;
  }

  function selectContextMessages(st) {
    const allMsgs = Array.isArray(st.messages) ? st.messages : [];
    const selectedGroup = cleanPeerId(st.selectedGroupId);
    if (selectedGroup) {
      return allMsgs
        .filter((m) => m && cleanPeerId(m.groupId) === selectedGroup)
        .slice(-20);
    }

    const selectedPeer = cleanPeerId(st.selectedPeerId);
    if (selectedPeer) {
      return allMsgs
        .filter(
          (m) =>
            m &&
            !m.groupId &&
            (cleanPeerId(m.from) === selectedPeer || cleanPeerId(m.to) === selectedPeer)
        )
        .slice(-20);
    }

    return allMsgs.slice(-20);
  }

  async function runAiAction(mode = 'ask') {
    if (isRunningAiAction) return;

    const input = document.getElementById('ai-prompt-input');
    const toneSelect = document.getElementById('ai-tone-select');
    const promptText = toAsciiDigits(input?.value || '').trim();
    const rawPrompt = String(input?.value || '').trim();
    const tone = toneSelect?.value || 'ودّي';

    if (!rawPrompt && mode !== 'summarize') {
      setStateSafe(
        (prev) => ({
          ...prev,
          aiHistory: [
            ...(Array.isArray(prev.aiHistory) ? prev.aiHistory : []),
            { role: 'assistant', text: 'يرجى كتابة سؤال أو رسالة أو نص للتحليل أولاً.', ts: Date.now() }
          ]
        }),
        'ai-validation'
      );
      renderAiHistory();
      input?.focus();
      return;
    }

    const st = getStateSafe();
    const userLabel =
      rawPrompt ||
      (mode === 'summarize' ? 'تلخيص المحادثة الحالية واستخراج الإسناد' : 'تحليل الطلب');

    isRunningAiAction = true;
    setAiButtonsDisabled(true);

    setStateSafe(
      (prev) => ({
        ...prev,
        aiHistory: [
          ...(Array.isArray(prev.aiHistory) ? prev.aiHistory : []),
          { role: 'user', text: userLabel, ts: Date.now() }
        ]
      }),
      'ai-user'
    );
    if (input) input.value = '';
    renderAiHistory();

    try {
      const relevantMsgs = selectContextMessages(st);
      const data = await callAiEndpoint({
        mode,
        text: rawPrompt || promptText,
        tone,
        peerId: st.selectedPeerId || '',
        groupId: st.selectedGroupId || '',
        messages: relevantMsgs
      });

      let replyText = data?.answer || 'تم تنفيذ الطلب.';
      if (Array.isArray(data?.actionItems) && data.actionItems.length) {
        replyText += `\n\nخطوات المتابعة والإسناد:\n- ${data.actionItems.join('\n- ')}`;
      }

      setStateSafe(
        (prev) => ({
          ...prev,
          aiHistory: [
            ...(Array.isArray(prev.aiHistory) ? prev.aiHistory : []),
            { role: 'assistant', text: replyText, ts: Date.now() }
          ]
        }),
        'ai-reply'
      );
      renderAiHistory();
    } catch (err) {
      const errMsg =
        err?.name === 'AbortError'
          ? 'انتهت مهلة انتظار الاستجابة من مساعد الذكاء، يرجى المحاولة مرة أخرى.'
          : `تعذر الاتصال بمساعد الذكاء حالياً: ${err?.message || 'خطأ غير معروف'}`;
      setStateSafe(
        (prev) => ({
          ...prev,
          aiHistory: [
            ...(Array.isArray(prev.aiHistory) ? prev.aiHistory : []),
            { role: 'assistant', text: errMsg, ts: Date.now() }
          ]
        }),
        'ai-error'
      );
      renderAiHistory();
    } finally {
      isRunningAiAction = false;
      setAiButtonsDisabled(false);
    }
  }

  function bindAi() {
    document.getElementById('ai-ask-btn')?.addEventListener('click', () => runAiAction('ask'));
    document
      .getElementById('ai-summarize-btn')
      ?.addEventListener('click', () => runAiAction('summarize'));
    document.getElementById('ai-draft-btn')?.addEventListener('click', () => runAiAction('draft'));
    document
      .getElementById('ai-classify-btn')
      ?.addEventListener('click', () => runAiAction('classify'));
    renderAiHistory();
  }

  window.SanadAi = { bindAi, renderAiHistory, runAiAction };
})();