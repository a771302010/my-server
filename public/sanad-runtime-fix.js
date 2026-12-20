// File: public/sanad-runtime-fix.js
(() => {
  "use strict";

  let lastRingToneAt = 0;

  const fixViewport = () => {
    const h = window.visualViewport ? window.visualViewport.height : window.innerHeight;
    document.documentElement.style.setProperty("--sanad-app-height", `${Math.round(h)}px`);
    const kb = window.visualViewport
      ? Math.max(0, window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop)
      : 0;
    document.documentElement.style.setProperty("--sanad-kb-offset", `${Math.round(kb)}px`);
    document.body.classList.toggle("sanad-keyboard-open", kb > 120);
    if (kb <= 20 && window.SanadRtcDiag?.unlockAndroidViewport) {
      window.SanadRtcDiag.unlockAndroidViewport();
    }
  };

  fixViewport();
  window.addEventListener("resize", fixViewport, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", fixViewport, { passive: true });
    window.visualViewport.addEventListener("scroll", fixViewport, { passive: true });
  }

  const style = document.createElement("style");
  style.textContent = `
    html, body { height: var(--sanad-app-height, 100dvh); max-width: 100%; }
    main.wrap { min-height: calc(var(--sanad-app-height, 100dvh) - 128px); }
    video { background: #050911; object-fit: cover; }
    .sanad-ring-banner {
      position: fixed; inset-inline: 12px; top: calc(env(safe-area-inset-top, 0px) + 64px);
      z-index: 80; background: #132033; color: #f8fafc; border: 1px solid #38bdf8;
      border-radius: 16px; padding: 12px 14px; display: flex; align-items: center;
      justify-content: space-between; gap: 10px; box-shadow: 0 12px 30px rgba(0, 0, 0, 0.45);
    }
  `;
  document.head.appendChild(style);

  let ringCtx = null;
  function playRingTone() {
    const now = Date.now();
    if (now - lastRingToneAt < 1800) return;
    lastRingToneAt = now;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ringCtx = ringCtx || new AC();
      if (ringCtx.state === "suspended") ringCtx.resume?.().catch(() => {});
      const osc = ringCtx.createOscillator();
      const gain = ringCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ringCtx.currentTime);
      gain.gain.setValueAtTime(0.08, ringCtx.currentTime);
      osc.connect(gain);
      gain.connect(ringCtx.destination);
      osc.start();
      osc.stop(ringCtx.currentTime + 0.35);
    } catch (_) {}
  }

  function removeRingBanner() {
    document.getElementById("sanadRingBanner")?.remove();
  }

  function showIncomingCallUI(sig) {
    const from = sig?.from || "";
    const kind = sig?.callKind || sig?.kind || "audio";
    const existing = document.getElementById("sanadRingBanner");
    if (existing) {
      playRingTone();
      return;
    }
    playRingTone();
    const el = document.createElement("div");
    el.id = "sanadRingBanner";
    el.className = "sanad-ring-banner";
    el.dataset.callId = String(sig?.callId || "");
    el.innerHTML = `
      <div><strong>مكالمة ${kind === "video" ? "فيديو" : "صوتية"} واردة</strong><div style="font-size:12px;color:#94a3b8;">${from || "رقم سند"}</div></div>
      <div style="display:flex;gap:8px;">
        <button type="button" id="sanadAcceptCall" style="background:#22c55e;color:#fff;border:0;border-radius:10px;padding:8px 12px;font-weight:800;">رد</button>
        <button type="button" id="sanadRejectCall" style="background:#ef4444;color:#fff;border:0;border-radius:10px;padding:8px 12px;font-weight:800;">رفض</button>
      </div>
    `;
    document.body.appendChild(el);

    el.querySelector("#sanadRejectCall")?.addEventListener("click", () => {
      if (typeof window.rejectCall === "function") {
        window.rejectCall(sig);
      } else if (typeof window.endCall === "function") {
        window.endCall(true);
      } else if (window.SanadRtcDiag?.sendSignalSafe && from) {
        window.SanadRtcDiag.sendSignalSafe(window.__SANAD_WS__ || null, {
          action: "reject",
          callId: sig?.callId,
          from: window.S?.myNum || "",
          to: from
        });
      }
      removeRingBanner();
    });

    el.querySelector("#sanadAcceptCall")?.addEventListener("click", () => {
      if (typeof window.acceptIncomingCall === "function") {
        window.acceptIncomingCall(sig);
      } else if (typeof window.answerCall === "function") {
        window.answerCall(sig);
      } else if (typeof window.acceptCall === "function") {
        window.acceptCall(sig);
      }
      removeRingBanner();
    });
  }

  function wrapCallSignalHandler() {
    const origHandle = window.handleCallSignal;
    if (typeof origHandle === "function" && !origHandle.__sanadRuntimeWrapped) {
      const wrapped = async function (sig) {
        if (sig && (sig.action === "offer" || sig.action === "ring" || sig.action === "start")) {
          showIncomingCallUI(sig);
          if (sig.from && window.SanadRtcDiag?.sendSignalSafe) {
            window.SanadRtcDiag.sendSignalSafe(window.__SANAD_WS__ || null, {
              action: "ringing_ack",
              callId: sig.callId,
              from: window.S?.myNum || "",
              to: sig.from
            });
          }
        }
        if (sig && (sig.action === "end" || sig.action === "reject" || sig.action === "timeout" || sig.action === "answer" || sig.action === "accept")) {
          removeRingBanner();
        }
        return origHandle.apply(this, arguments);
      };
      wrapped.__sanadRuntimeWrapped = true;
      window.handleCallSignal = wrapped;
    }
  }

  wrapCallSignalHandler();
  setTimeout(wrapCallSignalHandler, 1200);

  setInterval(async () => {
    try {
      const myNum = window.S?.myNum || localStorage.getItem("sanad_active_code") || "";
      if (typeof window.sendWs === "function" && myNum) {
        const presence = window.S?.presence || "online";
        window.sendWs({ type: "register_sanad", sanadId: myNum, presence, ts: Date.now() });
      }
      if (myNum && window.SanadRtcDiag?.pollPendingCallSignals && typeof window.handleCallSignal === "function") {
        wrapCallSignalHandler();
        const signals = await window.SanadRtcDiag.pollPendingCallSignals(myNum);
        for (const sig of signals) {
          await window.handleCallSignal(sig);
        }
      }
    } catch (_) {}
  }, 25000);
})();
