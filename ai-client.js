(() => {
  function getStateSafe() {
    if (!window.SanadState || typeof window.SanadState.getState !== 'function') {
      return { aiHistory: [], messages: [], selectedPeerId: '' };
    }
    return window.SanadState.getState() || { aiHistory: [], messages: [], selectedPeerId: '' };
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
          : (Array.isArray(safePrev.aiHistory) ? safePrev.aiHistory : [])
      };
    }, reason);
  }

  function cleanPeerId(val) {
    if (window.SanadState && typeof window.SanadState.cleanId === 'function') {
      return window.SanadState.cleanId(val || '');
    }
    return String(val || '').trim().toLowerCase();
  }

  function renderAiHistory() {
    const listEl = document.getElementById('ai-messages-list');
    if (!listEl) return;
    const st = getStateSafe();
    const history = Array.isArray(st.aiHistory) ? st.aiHistory : [];
    listEl.innerHTML = history.map((item) => {
      const isUser = item && item.role === 'user';
      return `
        <div class="msg-row ${isUser ? 'msg-mine' : 'msg-theirs'}">
          <div class="msg-bubble">
            <div class="msg-sender">${isUser ? 'أنت' : 'مساعد سند AI'}</div>
            <div class="msg-text" style="white-space:pre-line">${escapeHtml(item?.text || '')}</div>
          </div>
        </div>`;
    }).join('');
    listEl.scrollTop = listEl.scrollHeight;
  }

  function escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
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
    const res = await fetchWithTimeout('/api/ai/assistant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, 12000);

    if (res.status === 404) {
      const fallbackUrl = payload.mode === 'summarize' ? '/api/ai/summarize' : '/api/ai/chat';
      const fallbackBody = payload.mode === 'summarize'
        ? { messages: payload.messages, peerLabel: payload.peerLabel || '' }
        : { prompt: payload.text, mode: payload.mode };
      const fbRes = await fetchWithTimeout(fallbackUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fallbackBody)
      }, 12000);
      const fbData = await fbRes.json();
      return {
        answer: fbData.answer || fbData.reply || fbData.summary || 'تم تنفيذ الطلب.',
        actionItems: Array.isArray(fbData.actionItems) ? fbData.actionItems : []
      };
    }

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.message || data?.error || `HTTP ${res.status}`);
    }
    return data;
  }

  async function runAiAction(mode = 'ask') {
    const input = document.getElementById('ai-prompt-input');
    const toneSelect = document.getElementById('ai-tone-select');
    const promptText = input?.value.trim() || '';
    const tone = toneSelect?.value || 'ودّي';

    if (!promptText && mode !== 'summarize') {
      setStateSafe((prev) => ({
        ...prev,
        aiHistory: [
          ...(Array.isArray(prev.aiHistory) ? prev.aiHistory : []),
          { role: 'assistant', text: 'يرجى كتابة سؤال أو رسالة أو نص للتحليل أولاً.', ts: Date.now() }
        ]
      }), 'ai-validation');
      renderAiHistory();
      input?.focus();
      return;
    }

    const st = getStateSafe();
    const userLabel = promptText || (mode === 'summarize' ? 'تلخيص المحادثة الحالية واستخراج الإسناد' : 'تحليل الطلب');

    setStateSafe((prev) => ({
      ...prev,
      aiHistory: [
        ...(Array.isArray(prev.aiHistory) ? prev.aiHistory : []),
        { role: 'user', text: userLabel, ts: Date.now() }
      ]
    }), 'ai-user');
    if (input) input.value = '';
    renderAiHistory();

    try {
      const selectedPeer = cleanPeerId(st.selectedPeerId);
      const allMsgs = Array.isArray(st.messages) ? st.messages : [];
      const relevantMsgs = selectedPeer
        ? allMsgs.filter(
            (m) => m && !m.groupId && (cleanPeerId(m.from) === selectedPeer || cleanPeerId(m.to) === selectedPeer)
          )
        : allMsgs.slice(-20);

      const data = await callAiEndpoint({
        mode,
        text: promptText,
        tone,
        peerId: st.selectedPeerId || '',
        messages: relevantMsgs.slice(-20)
      });

      let replyText = data?.answer || 'تم تنفيذ الطلب.';
      if (Array.isArray(data?.actionItems) && data.actionItems.length) {
        replyText += `\n\nخطوات المتابعة والإسناد:\n- ${data.actionItems.join('\n- ')}`;
      }

      setStateSafe((prev) => ({
        ...prev,
        aiHistory: [
          ...(Array.isArray(prev.aiHistory) ? prev.aiHistory : []),
          { role: 'assistant', text: replyText, ts: Date.now() }
        ]
      }), 'ai-reply');
      renderAiHistory();
    } catch (err) {
      const errMsg = err?.name === 'AbortError'
        ? 'انتهت مهلة انتظار الاستجابة من مساعد الذكاء، يرجى المحاولة مرة أخرى.'
        : `تعذر الاتصال بمساعد الذكاء حالياً: ${err?.message || 'خطأ غير معروف'}`;
      setStateSafe((prev) => ({
        ...prev,
        aiHistory: [
          ...(Array.isArray(prev.aiHistory) ? prev.aiHistory : []),
          { role: 'assistant', text: errMsg, ts: Date.now() }
        ]
      }), 'ai-error');
      renderAiHistory();
    }
  }

  function bindAi() {
    document.getElementById('ai-ask-btn')?.addEventListener('click', () => runAiAction('ask'));
    document.getElementById('ai-summarize-btn')?.addEventListener('click', () => runAiAction('summarize'));
    document.getElementById('ai-draft-btn')?.addEventListener('click', () => runAiAction('draft'));
    document.getElementById('ai-classify-btn')?.addEventListener('click', () => runAiAction('classify'));
    renderAiHistory();
  }

  window.SanadAi = { bindAi, renderAiHistory, runAiAction };
})();
