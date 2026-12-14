(function attachSanadUiFixes() {
  'use strict';
  if (window.SanadUiFixes) return;

  const style = document.createElement('style');
  style.textContent = `
    html, body { max-width: 100vw !important; overflow-x: hidden !important; }
    .msg-bubble, .message-card, [data-msg-id] {
      max-width: min(100%, 560px) !important;
      overflow-wrap: anywhere !important;
    }
    .msg-bubble img, .message-card img, [data-msg-id] img {
      max-width: 72px !important;
      max-height: 72px !important;
      object-fit: cover !important;
      border-radius: 8px !important;
    }
    .sanad-tier-lit {
      outline: 2px solid #2dd4bf !important;
      box-shadow: 0 0 0 6px rgba(45, 212, 191, 0.22), 0 0 20px rgba(45, 212, 191, 0.35) !important;
      transition: box-shadow 0.25s ease, outline-color 0.25s ease !important;
    }
  `;
  document.head.appendChild(style);

  document.addEventListener('click', (ev) => {
    const tierEl = ev.target.closest('[data-tier], .tier-card');
    if (tierEl) {
      document.querySelectorAll('.sanad-tier-lit').forEach((el) => el.classList.remove('sanad-tier-lit'));
      tierEl.classList.add('sanad-tier-lit');
    }
  }, true);

  async function deleteMessageSafe(msgId, scope = 'both') {
    if (!msgId) return false;
    const el = document.querySelector(`[data-msg-id="${CSS.escape(String(msgId))}"]`);
    if (el) el.remove();

    try {
      if (typeof globalThis.state === 'object' && globalThis.state && Array.isArray(globalThis.state.messages)) {
        globalThis.state.messages = globalThis.state.messages.filter((m) => String(m.id) !== String(msgId));
      }
    } catch (_) {}

    try {
      await fetch('/api/messages/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messageId: msgId, id: msgId, scope })
      });
    } catch (_) {}

    return true;
  }

  window.SanadUiFixes = { deleteMessageSafe };
})();
