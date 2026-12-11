:root {  --bg-app: #040d13;
;
  --bg-card: #0c2634  --bg-shell: #07182
1;
  --bg-card-hover: #103346;
  --bg-input: #081c27;
g: rgba(59, 130, 246, 0.48);
  --text  --border: rgba(56, 189, 248, 0.22);
  --border-stro
n: #f2f9fc;
  --text-sub: #95b8c9;
  --accent: #1d4ed8;
  --accent-deep: #1e3a8a;
  --cyan: #38bdf8;
html,
body {
  margi  --danger: #991b1b;
}

* {
  box-sizing: border-box;
  -webkit-tap-highlight-color: transparent;
}

n: 0;
  padding: 0;
  width: 100%;
t 85% 8%, rgba(2  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  direction: rtl;
  text-align: start;
  background:
    radial-gradient(circle 
a9, 78, 216, 0.16), transparent 40%),
    radial-gradient(circle at 12% 92%, rgba(14, 116, 144, 0.18), transparent 45%),
    var(--bg-app);
  color: var(--text);
ght: 100dvh;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  background: var(--bg-shell)  font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Tahoma, Arial, sans-serif;
}

.hub-frame {
  max-width: 980px;
  height: 100vh;
  he
i;
  border-inline: 1px solid var(--border);
  position: relative;
}

.hub-header {
  padding: 12px 16px;
  background: linear-gradient(135deg, #0b3c4e, #07212d);
  border-bottom: 1px solid var(--border-strong);
  display: flex;
  align-items: center;
  justify-content: space-between;
, 0.45);
  d  gap: 10px;
  flex-shrink: 0;
}

.hub-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.hub-mark {
  width: 40px;
  height: 40px;
  border-radius: 12px;
  background: linear-gradient(145deg, var(--accent), #0c4a60);
  border: 1px solid rgba(147, 197, 25
3isplay: grid;
  place-items: center;
  font-weight: 900;
  font-size: 18px;
  color: #ffffff;
  flex-shrink: 0;
}

.hub-title {
  margin: 0;
  font-size: 16.5px;
  font-weight: 800;
  color: #e0f2fe;
}

.hub-sub {
  font-size: 11px;
  color: var(--text-sub);
  margin-top: 2px;
  white-space: nowrap;
er;
  display: grid  overflow: hidden;
  text-overflow: ellipsis;
}

.hub-actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.round-btn {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  border: 1px solid var(--border);
  background: var(--bg-card);
  color: var(--text);
  font-size: 15px;
  cursor: poin
t;
  place-items: center;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.round-btn:hover {
  background: var(--bg-card-hover);
  border-color: var(--cyan);
}

.hub-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  background: #08202b;
  border-bottom: 1px solid var(--border);
  flex-shrink: 0;
c}

.hub-tab {
  padding: 10px 6px;
  background: transparent;
  border: none;
  border-bottom: 2px solid transparent;
  color: var(--text-sub);
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
  transition: color 0.15s ease, background 0.15s ease, border-color 0.15s ease;
}

.hub-tab.active {
 
 olor: #e0f2fe;
  border-bottom-color: var(--cyan);
  background: rgba(29, 78, 216, 0.14);
}

.hub-search {
  padding: 10px 14px;
  background: var(--bg-shell);
  border-bottom: 1px solid rgba(56, 189, 248, 0.12);
  flex-shrink: 0;
}

.hub-search input {
  width: 100%;
  padding: 9px 14px;
  border-radius: 999px;
  border: 1px solid var(--border);
center;
  gap: 12px;
  padding  background: var(--bg-input);
  color: var(--text);
  font-size: 13.5px;
  outline: none;
  font-family: inherit;
}

.hub-view {
  flex: 1;
  min-height: 0;
  display: none;
  flex-direction: column;
  overflow-y: auto;
  padding: 12px 14px 22px;
  gap: 10px;
}

.hub-view.active {
  display: flex;
}

.thread-item {
  display: flex;
  align-items:
 : 11px 13px;
  border-radius: 15px;
  background: var(--bg-card);
  border: 1px solid rgba(56, 189, 248, 0.16);
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.thread-item:hover {
  background: var(--bg-card-hover);
  border-color: var(--border-strong);
}

.circle-avatar {
  width: 46px;
  height: 46px;
  border-radius: 50%;
  background: linear-gradient(145deg, var(--accent-deep), #0c4a60);
lipsis;
}

.thread-time {
  font-size: 11px;
   border: 1px solid rgba(147, 197, 253, 0.35);
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 16px;
  color: #eff6ff;
  flex-shrink: 0;
}

.thread-body {
  flex: 1;
  min-width: 0;
}

.thread-top {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.thread-name {
  font-size: 14.5px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: e
l color: var(--text-sub);
  flex-shrink: 0;
}

.thread-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
}

.thread-preview {
  font-size: 12.5px;
  color: var(--text-sub);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.unread-pill {
  background: var(--accent);
  color: #ffffff;
  font-size: 11px;
  font-weight: 800;
  min-width: 20px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
ition: opacity 0.15s ea  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
}

.card-box {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: 15px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.btn {
  border: none;
  border-radius: 11px;
  padding: 9px 13px;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  font-family: inherit;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  tran
sse, background 0.15s ease, border-color 0.15s ease;
}

.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--accent);
  color: #ffffff;
}

.btn-secondary {
  background: var(--bg-card-hover);
  color: var(--text);
  border: 1px solid var(--border);
}

.btn-danger {
  background: var(--danger);
  color: #ffffff;
}

.row-controls {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}

input,
textarea {
  background: var(--bg-input);
  color: var(--text);
ne;
  flex-direction: column;
}

.  border: 1px solid var(--border);
  border-radius: 11px;
  padding: 9px 12px;
  font-size: 13.5px;
  font-family: inherit;
  outline: none;
}

input:focus,
textarea:focus {
  border-color: var(--cyan);
}

button:focus-visible,
input:focus-visible,
textarea:focus-visible {
  outline: 2px solid var(--cyan);
  outline-offset: 2px;
}

.chat-stage {
  position: fixed;
  inset: 0;
  max-width: 980px;
  margin: 0 auto;
  background: var(--bg-shell);
  border-inline: 1px solid var(--border);
  z-index: 40;
  display: n
ochat-stage.open {
  display: flex;
}

.call-strip {
  display: none;
  padding: 10px 14px;
  background: #0a2b3d;
  border-bottom: 1px solid var(--border-strong);
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12.5px;
}

.call-strip.active {
  display: flex;
}

.msg-stream {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 9px;
  background: #051219;
}

.msg-bubble {
  max-width: min(82%, 620px);
  padding: 10px 13px;
  border-radius: 15px;
-top: 4px;
}

.ai-  font-size: 14px;
  line-height: 1.65;
  border: 1px solid var(--border);
  background: var(--bg-card);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.msg-bubble.mine {
  align-self: flex-start;
  background: linear-gradient(135deg, #173b63, #0c3648);
  border-color: rgba(147, 197, 253, 0.35);
}

.msg-bubble.theirs {
  align-self: flex-end;
  background: #0c2533;
}

.msg-bubble.ai {
  border-color: rgba(56, 189, 248, 0.45);
}

.msg-meta {
  display: flex;
  justify-content: flex-end;
  gap: 5px;
  font-size: 10.5px;
  color: var(--text-sub);
  margi
nbar {
  padding: 7px 12px;
  background: #081e29;
  border-top: 1px solid var(--border);
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
}

.msg-composer {
  padding: 10px 12px;
  background: var(--bg-card);
  border-top: 1px solid var(--border);
  display: flex;
  gap: 8px;
  align-items: flex-end;
  flex-shrink: 0;
}

.msg-composer textarea {
  flex: 1;
  min-height: 44px;
  max-height: 150px;
  resize: none;
}

.hub-toast {
  position: fixed;
  bottom: 22px;
  left: 50%;
  transform: translateX(-50%);
  background: #0e3a4d;
  color: #ffffff;
  border: 1px solid var(--cyan);
  padding: 8px 16px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease;
  z-index: 80;
  max-width: 90vw;
  text-align: center;
}

.hub-toast.show {
  opacity: 1;
}

@media (max-width: 600px) {
  .hub-header {
    padding: 10px 12px;
  }

  .hub-title {
    font-size: 15px;
  }

  .hub-tab {
    font-size: 11.5px;
    padding: 9px 4px;
  }

  .msg-bubble {
    max-width: 90%;
    font-size: 13.5px;
  }
}