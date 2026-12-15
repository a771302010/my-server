<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>سَنَد — منظومة سَنَد الذكية والراديو</title>
  <style>
    :root {
      --bg: #eef2f7;
      --surface: #ffffff;
      --surface-2: #e4eaf2;
      --border: rgba(15, 37, 68, 0.16);
      --text: #0d1b2a;
      --muted: #495e75;
      --accent: #143d6b;
      --accent-soft: rgba(20, 61, 107, 0.12);
      --danger: #b8292f;
      --danger-soft: rgba(184, 41, 47, 0.12);
      --ok: #0e7490;
      --ok-soft: rgba(14, 116, 144, 0.13);
      --gold: #9e6b14;
      --shadow: 0 4px 16px rgba(13, 27, 42, 0.06);
      --font: "Cairo", "Tajawal", "Noto Sans Arabic", system-ui, sans-serif;
    }
    body.theme-dark {
      --bg: #090e16;
      --surface: #111927;
      --surface-2: #182336;
      --border: rgba(158, 176, 199, 0.2);
      --text: #f3f6fa;
      --muted: #9eb0c7;
      --accent: #3b78c2;
      --accent-soft: rgba(59, 120, 194, 0.18);
      --danger: #e5535b;
      --danger-soft: rgba(229, 83, 91, 0.18);
      --ok: #38bdf8;
      --ok-soft: rgba(56, 189, 248, 0.14);
      --gold: #e0a942;
      --shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: var(--font);
      font-size: 15px;
      line-height: 1.6;
      min-height: 100dvh;
    }
    .app-shell {
      max-width: 820px;
      margin: 0 auto;
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      padding-bottom: 84px;
    }
    .topbar {
      position: sticky;
      top: 0;
      z-index: 20;
      background: var(--surface);
      border-bottom: 1px solid var(--border);
      box-shadow: var(--shadow);
      padding: 10px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .brand-title { font-weight: 900; font-size: 18px; color: var(--accent); }
    .badge {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 700;
      background: var(--accent-soft);
      color: var(--accent);
    }
    .badge.ok { background: var(--ok-soft); color: var(--ok); }
    .badge.gold { background: rgba(158, 107, 20, 0.15); color: var(--gold); }
    select, input, textarea, button {
      font-family: var(--font);
      font-size: 14px;
    }
    select, input, textarea {
      width: 100%;
      background: var(--surface-2);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 11px;
      padding: 9px 12px;
      outline: none;
      min-height: 40px;
    }
    select:focus, input:focus, textarea:focus { border-color: var(--accent); }
    button {
      cursor: pointer;
      border: none;
      border-radius: 11px;
      padding: 8px 13px;
      font-weight: 700;
      min-height: 40px;
    }
    .btn-primary { background: var(--accent); color: #fff; }
    .btn-secondary { background: var(--surface-2); color: var(--text); border: 1px solid var(--border); }
    .btn-danger { background: var(--danger-soft); color: var(--danger); border: 1px solid rgba(184, 41, 47, 0.35); }
    .main-view {
      flex: 1;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      box-shadow: var(--shadow);
      border-radius: 16px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .card-title {
      font-weight: 800;
      font-size: 15px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }
    .muted { color: var(--muted); font-size: 13px; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 8px; }
    .grid-3 { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 8px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 8px; }
    .kpi-box {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 9px 11px;
    }
    .kpi-box strong { display: block; font-size: 15px; color: var(--accent); }
    .list-box { display: flex; flex-direction: column; gap: 8px; max-height: 360px; overflow-y: auto; }
    .item-row {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .row-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .row-actions { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
    .dock {
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      z-index: 30;
      background: var(--surface);
      border-top: 1px solid var(--border);
      padding: 7px 8px;
    }
    .dock-inner {
      max-width: 820px;
      margin: 0 auto;
      display: flex;
      gap: 5px;
    }
    .tab-btn {
      flex: 1;
      min-width: 0;
      padding: 7px 4px;
      border-radius: 10px;
      background: var(--surface-2);
      color: var(--muted);
      border: 1px solid var(--border);
      font-size: 12px;
      font-weight: 800;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .tab-btn.active { background: var(--accent); color: #fff; border-color: var(--accent); }
    .toast {
      position: fixed;
      top: 66px;
      left: 50%;
      transform: translateX(-50%);
      background: var(--surface);
      border: 1px solid var(--accent);
      color: var(--text);
      padding: 7px 15px;
      border-radius: 999px;
      font-size: 13px;
      font-weight: 800;
      box-shadow: var(--shadow);
      z-index: 50;
      display: none;
    }
    .musnad-out {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 10px;
      font-size: 20px;
      letter-spacing: 2px;
      min-height: 44px;
    }
    .radio-box {
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
  </style>
</head>
<body>
  <div class="app-shell">
    <header class="topbar">
      <div class="row-actions">
        <span class="brand-title">سَنَد</span>
        <span class="badge gold" id="activeCodeBadge"></span>
        <span class="badge" id="wsStatusBadge"></span>
      </div>
      <div class="row-actions">
        <select id="langSel" aria-label="Language" style="width:auto;min-height:36px;padding:4px 10px;border-radius:999px;">
          <option value="ar">العربية</option>
          <option value="en">English</option>
        </select>
      </div>
    </header>

    <div class="toast" id="toastBox" role="status"></div>
    <main class="main-view" id="mainView"></main>
  </div>

  <nav class="dock" aria-label="Navigation">
    <div class="dock-inner" id="dockBar"></div>
  </nav>

  <script>
    const STORAGE_KEY = "sanad_server_radio_v1";
    const MAX_NUMBERS = 12;
    const TABS = [
      { id: "messages", ar: "الرسائل", en: "Messages" },
      { id: "contacts", ar: "الجهات", en: "Contacts" },
      { id: "radio", ar: "الراديو", en: "Radio" },
      { id: "rooms", ar: "الغرف", en: "Rooms" },
      { id: "ledger", ar: "الحسابات", en: "Ledger" },
      { id: "tools", ar: "الأدوات", en: "Tools" },
      { id: "settings", ar: "الإعدادات", en: "Settings" }
    ];

    const TIER_PREFIX = {
      TIER_1: "881",
      TIER_2: "882",
      TIER_2_5: "885",
      TIER_5: "887",
      TIER_10_VIP: "889"
    };

    const MUSNAD_MAP = {
      "ا": "𐩠", "أ": "𐩠", "إ": "𐩠", "آ": "𐩠", "ى": "𐩺",
      "ب": "𐩨", "ت": "𐩩", "ث": "𐩻", "ج": "𐩴", "ح": "𐩢", "خ": "𐩭",
      "د": "𐩵", "ذ": "𐩹", "ر": "𐩧", "ز": "𐩸", "س": "𐩯",
      "ش": "𐩪", "ص": "𐩮", "ض": "𐩲", "ط": "𐩷", "ظ": "𐩼",
      "ع": "𐩲", "غ": "𐩶", "ف": "𐩰", "ق": "𐩤",
      "ك": "𐩫", "ل": "𐩡", "م": "𐩣", "ن": "𐩬", "ه": "𐩠",
      "ة": "𐩠", "و": "𐩥", "ي": "𐩺"
    };

    const state = {
      lang: "ar",
      theme: "light",
      activeTab: "messages",
      activePeer: "",
      selectedTier: "TIER_2_5",
      userNumbers: [],
      activeNumberId: null,
      contacts: [],
      messages: [],
      rooms: [],
      ledgerDocs: [],
      inventory: [],
      musnadText: "",
      aiNotes: [],
      wsConnected: false,
      radio: { live: false, activeIndex: 0, tracks: [] },
      radioPlayingLocal: false,
      callState: { active: false, kind: "audio", target: "", muted: false }
    };

    let ws = null;
    let wsTimer = null;
    let radioPlayer = null;
    let localStream = null;
    let busChannel = null;
    const tabUid = "u-" + Math.random().toString(36).slice(2, 8);

    function esc(v) {
      return String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    function t(ar, en) {
      return state.lang === "en" ? en : ar;
    }

    function toast(msg) {
      const el = document.getElementById("toastBox");
      if (!el) return;
      el.textContent = msg;
      el.style.display = "block";
      clearTimeout(toast._t);
      toast._t = setTimeout(() => { el.style.display = "none"; }, 2400);
    }

    function makeSanad88Code(tier = state.selectedTier) {
      const pfx = TIER_PREFIX[tier] || "885";
      const rnd = String(Math.floor(10000 + Math.random() * 90000));
      return `${pfx}${rnd}`;
    }

    function activeNumber() {
      return state.userNumbers.find((n) => n.id === state.activeNumberId) || state.userNumbers[0] || null;
    }

    function activeCode() {
      const cur = activeNumber();
      return cur ? cur.code : "88510001";
    }

    function saveData() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          lang: state.lang,
          theme: state.theme,
          selectedTier: state.selectedTier,
          userNumbers: state.userNumbers,
          activeNumberId: state.activeNumberId,
          contacts: state.contacts,
          messages: state.messages.slice(-150),
          rooms: state.rooms,
          ledgerDocs: state.ledgerDocs,
          inventory: state.inventory,
          musnadText: state.musnadText,
          aiNotes: state.aiNotes.slice(-50)
        }));
      } catch (_) {}
    }

    function loadData() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const d = JSON.parse(raw);
          if (d.lang === "ar" || d.lang === "en") state.lang = d.lang;
          if (d.theme === "light" || d.theme === "dark") state.theme = d.theme;
          if (d.selectedTier && TIER_PREFIX[d.selectedTier]) state.selectedTier = d.selectedTier;
          if (Array.isArray(d.userNumbers)) state.userNumbers = d.userNumbers;
          if (d.activeNumberId) state.activeNumberId = d.activeNumberId;
          if (Array.isArray(d.contacts)) state.contacts = d.contacts;
          if (Array.isArray(d.messages)) state.messages = d.messages;
          if (Array.isArray(d.rooms)) state.rooms = d.rooms;
          if (Array.isArray(d.ledgerDocs)) state.ledgerDocs = d.ledgerDocs;
          if (Array.isArray(d.inventory)) state.inventory = d.inventory;
          if (typeof d.musnadText === "string") state.musnadText = d.musnadText;
          if (Array.isArray(d.aiNotes)) state.aiNotes = d.aiNotes;
        }
      } catch (_) {}

      const params = new URLSearchParams(window.location.search);
      const previewClient = (params.get("previewClient") || "").trim();
      if (previewClient) {
        const existing = state.userNumbers.find((u) => u.code === previewClient);
        if (existing) {
          state.activeNumberId = existing.id;
        } else {
          const id = "n-" + Date.now();
          state.userNumbers.unshift({ id, code: previewClient, label: previewClient, tier: state.selectedTier });
          state.activeNumberId = id;
        }
        saveData();
      }

      if (!state.userNumbers.length) {
        const id = "n-" + Date.now();
        state.userNumbers.push({ id, code: makeSanad88Code(), label: t("الرقم الأساسي", "Primary ID"), tier: state.selectedTier });
        state.activeNumberId = id;
        saveData();
      }
    }

    async function apiPost(route, payload) {
      try {
        const res = await fetch(route, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (res.ok) return await res.json().catch(() => null);
      } catch (_) {}
      return null;
    }

    function upsertContact(name, target, syncServer = true) {
      const n = String(name || "").trim();
      const c = String(target || "").trim();
      if (!n && !c) return;
      const finalName = n || c;
      const finalCode = c || n;
      const idx = state.contacts.findIndex((x) => x.code === finalCode || x.name === finalName);
      if (idx >= 0) {
        state.contacts[idx].name = finalName;
        state.contacts[idx].code = finalCode;
      } else {
        state.contacts.unshift({ id: "c-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5), name: finalName, code: finalCode });
      }
      saveData();
      if (syncServer) {
        apiPost("/api/contacts/upsert", { sanadCode: finalCode, name: finalName, tier: state.selectedTier }).catch(() => {});
      }
    }

    function broadcastLocal(payload) {
      if (!busChannel) return;
      try { busChannel.postMessage({ ...payload, _fromTab: tabUid }); } catch (_) {}
    }

    function initBus() {
      if (typeof BroadcastChannel === "undefined") return;
      try {
        busChannel = new BroadcastChannel("sanad_server_radio_bus");
        busChannel.onmessage = (ev) => {
          const pkt = ev.data;
          if (!pkt || pkt._fromTab === tabUid) return;
          if (pkt.type === "msg" && pkt.message && !state.messages.some((m) => m.id === pkt.message.id)) {
            state.messages.push(pkt.message);
            saveData();
            render();
          }
        };
      } catch (_) {}
    }

    function registerWsIdentity() {
      if (!ws || ws.readyState !== 1) return;
      try {
        ws.send(JSON.stringify({
          type: "register_sanad",
          sanadId: activeCode(),
          platform: "web",
          mode: "online",
          ts: Date.now()
        }));
      } catch (_) {}
    }

    function initWebSocket() {
      if (wsTimer) clearTimeout(wsTimer);
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      try {
        const socket = new WebSocket(`${proto}//${window.location.host}`);
        ws = socket;
        socket.onopen = () => {
          state.wsConnected = true;
          registerWsIdentity();
          render();
        };
        socket.onclose = () => {
          state.wsConnected = false;
          render();
          wsTimer = setTimeout(initWebSocket, 2500);
        };
        socket.onmessage = (ev) => {
          let pkt = null;
          try { pkt = JSON.parse(ev.data); } catch (_) { return; }
          if (!pkt || typeof pkt !== "object") return;
          if (pkt.type === "new_message" && pkt.message && !state.messages.some((m) => String(m.id) === String(pkt.message.id))) {
            state.messages.push(pkt.message);
            saveData();
            render();
          } else if (pkt.type === "radio_state" && pkt.radio) {
            state.radio = pkt.radio;
            syncRadioAudioElement();
            render();
          }
        };
      } catch (_) {}
    }

    async function hydrateFromServer() {
      try {
        const res = await fetch("/api/state", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data.radio) {
          state.radio = data.radio;
          syncRadioAudioElement();
        }
        if (Array.isArray(data.messages)) {
          data.messages.forEach((m) => {
            if (m && m.id && !state.messages.some((x) => String(x.id) === String(m.id))) {
              state.messages.push(m);
            }
          });
          saveData();
        }
        render();
      } catch (_) {}
    }

    function getCurrentRadioTrack() {
      const tracks = Array.isArray(state.radio?.tracks) ? state.radio.tracks : [];
      if (!tracks.length) return null;
      const idx = Math.max(0, Number(state.radio?.activeIndex || 0)) % tracks.length;
      return tracks[idx] || null;
    }

    function syncRadioAudioElement() {
      const track = getCurrentRadioTrack();
      if (!radioPlayer) {
        radioPlayer = new Audio();
        radioPlayer.addEventListener("ended", () => {
          const tracks = Array.isArray(state.radio?.tracks) ? state.radio.tracks : [];
          if (!tracks.length) return;
          const nextIdx = ((Number(state.radio?.activeIndex || 0)) + 1) % tracks.length;
          selectRadioTrack(nextIdx, state.radioPlayingLocal);
        });
      }
      if (track && track.url && radioPlayer.getAttribute("src") !== track.url) {
        radioPlayer.src = track.url;
      }
      if (state.radioPlayingLocal && track?.url) {
        radioPlayer.play().catch(() => {
          state.radioPlayingLocal = false;
          render();
        });
      } else {
        radioPlayer.pause();
      }
    }

    function startRadioPlayback() {
      const track = getCurrentRadioTrack();
      if (!track || !track.url) {
        return toast(t("لا توجد مقاطع صوتية في مجلد الراديو حالياً", "No radio tracks available yet"));
      }
      state.radioPlayingLocal = true;
      syncRadioAudioElement();
      render();
      toast(t("تم تشغيل بث راديو سَنَد", "SANAD Radio started"));
    }

    function stopRadioPlayback() {
      state.radioPlayingLocal = false;
      syncRadioAudioElement();
      render();
      toast(t("تم إيقاف بث الراديو", "Radio stopped"));
    }

    function selectRadioTrack(index, keepPlaying = state.radioPlayingLocal) {
      const tracks = Array.isArray(state.radio?.tracks) ? state.radio.tracks : [];
      if (!tracks.length) return;
      state.radio.activeIndex = ((Number(index) % tracks.length) + tracks.length) % tracks.length;
      state.radioPlayingLocal = Boolean(keepPlaying);
      syncRadioAudioElement();
      render();
    }

    function sendMsg(thread = "dm", inputId = "dmInput", peerOverride = "") {
      const inp = document.getElementById(inputId);
      const text = inp ? inp.value.trim() : "";
      if (!text) return;
      const peer = (peerOverride || state.activePeer || "").trim();
      if (thread === "dm" && peer) {
        state.activePeer = peer;
        upsertContact(peer, peer, true);
      }
      const cur = activeNumber();
      const msg = {
        id: "m-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
        threadId: thread === "dm" ? "general" : "closed_rooms",
        thread,
        sender: cur ? cur.label : activeCode(),
        senderId: activeCode(),
        recipientPhone: thread === "dm" && peer ? peer : undefined,
        peer: thread === "dm" ? peer : "",
        text,
        pinned: false,
        deliveryStatus: "sent",
        time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      };
      state.messages.push(msg);
      if (inp) inp.value = "";
      saveData();
      broadcastLocal({ type: "msg", message: msg });
      render();

      apiPost("/api/messages/send", {
        id: msg.id,
        threadId: msg.threadId,
        senderId: msg.senderId,
        senderName: msg.sender,
        recipientPhone: msg.recipientPhone,
        text: msg.text
      }).then((res) => {
        if (res?.message?.deliveryStatus) {
          msg.deliveryStatus = res.message.deliveryStatus;
          saveData();
          render();
        }
      }).catch(() => {});
    }

    function togglePinMsg(id) {
      const m = state.messages.find((x) => x.id === id);
      if (!m) return;
      m.pinned = !m.pinned;
      saveData();
      render();
    }

    function deleteMsg(id) {
      state.messages = state.messages.filter((x) => x.id !== id);
      saveData();
      render();
    }

    function addDoc() {
      const type = document.getElementById("docType").value;
      const party = document.getElementById("docParty").value.trim();
      const amount = Math.max(0, Number(document.getElementById("docAmount").value) || 0);
      const note = document.getElementById("docNote").value.trim();
      if (!party || amount <= 0) return;
      const settled = type === "RECEIPT" || type === "PAYMENT";
      state.ledgerDocs.unshift({
        id: "DOC-" + String(state.ledgerDocs.length + 1).padStart(4, "0"),
        type,
        party,
        amount,
        paid: settled ? amount : 0,
        balance: settled ? 0 : amount,
        approved: false,
        note
      });
      upsertContact(party, party, true);
      saveData();
      render();
      toast(t("تم توثيق المستند", "Document saved"));
    }

    function approveDoc(id) {
      const doc = state.ledgerDocs.find((d) => d.id === id);
      if (!doc) return;
      doc.approved = true;
      saveData();
      render();
    }

    function payDoc(id) {
      const doc = state.ledgerDocs.find((d) => d.id === id);
      const val = Math.max(0, Number(document.getElementById("pay_" + id)?.value) || 0);
      if (!doc || !doc.approved || val <= 0) return;
      doc.paid = Math.min(doc.amount, (doc.paid || 0) + val);
      doc.balance = Math.max(0, Number((doc.amount - doc.paid).toFixed(2)));
      saveData();
      render();
    }

    function calcStats() {
      const approved = state.ledgerDocs.filter((d) => d.approved);
      const sales = approved.filter((d) => d.type === "INVOICE").reduce((s, d) => s + d.amount, 0);
      const receipts = approved.filter((d) => d.type === "RECEIPT").reduce((s, d) => s + d.amount, 0);
      const payments = approved.filter((d) => d.type === "PAYMENT").reduce((s, d) => s + d.amount, 0);
      const receivables = state.ledgerDocs.reduce((s, d) => s + (d.balance || 0), 0);
      const stockVal = state.inventory.reduce((s, i) => s + (i.qty * i.price), 0);
      return { sales, receipts, payments, receivables, stockVal };
    }

    function toMusnad(str) {
      return Array.from(String(str || "")).map((ch) => (ch === " " ? " / " : (MUSNAD_MAP[ch] || ch))).join("");
    }

    async function startCall(kind) {
      const target = (document.getElementById("callTargetInp")?.value.trim() || state.activePeer || activeCode());
      state.callState = { active: true, kind, target, muted: false };
      if (navigator.mediaDevices?.getUserMedia) {
        try {
          localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: kind === "video" });
          const vid = document.getElementById("localVid");
          if (vid && kind === "video") vid.srcObject = localStream;
        } catch (_) {}
      }
      apiPost("/api/calls/signal", { action: "start", mode: "direct", callKind: kind, from: activeCode(), to: target }).catch(() => {});
      render();
    }

    function stopCall() {
      if (localStream) {
        localStream.getTracks().forEach((tr) => tr.stop());
        localStream = null;
      }
      const target = state.callState.target;
      state.callState = { active: false, kind: "audio", target: "", muted: false };
      apiPost("/api/calls/signal", { action: "end", mode: "direct", from: activeCode(), to: target }).catch(() => {});
      render();
    }

    function renderDock() {
      const el = document.getElementById("dockBar");
      if (!el) return;
      el.innerHTML = TABS.map((tb) => `
        <button type="button" class="tab-btn ${state.activeTab === tb.id ? "active" : ""}" onclick="state.activeTab='${tb.id}';render();">
          ${esc(state.lang === "en" ? tb.en : tb.ar)}
        </button>
      `).join("");
    }

    function renderMsgList(items) {
      if (!items.length) return `<div class="muted">${esc(t("لا توجد رسائل بعد", "No messages yet"))}</div>`;
      const sorted = [...items].sort((a, b) => Number(b.pinned) - Number(a.pinned));
      return sorted.map((m) => `
        <div class="item-row">
          <div class="row-top">
            <div>
              <strong>${esc(m.sender)}</strong>
              ${m.peer ? `<span class="muted">→ ${esc(m.peer)}</span>` : ""}
              ${m.pinned ? `<span class="badge gold">${esc(t("مثبت", "Pinned"))}</span>` : ""}
            </div>
            <span class="muted">${esc(m.time)}</span>
          </div>
          <div>${esc(m.text)}</div>
          <div class="row-actions">
            <button type="button" class="btn-secondary" style="min-height:30px;padding:3px 9px;font-size:12px;" onclick="togglePinMsg('${esc(m.id)}')">${esc(m.pinned ? t("إلغاء التثبيت", "Unpin") : t("تثبيت", "Pin"))}</button>
            <button type="button" class="btn-danger" style="min-height:30px;padding:3px 9px;font-size:12px;" onclick="deleteMsg('${esc(m.id)}')">${esc(t("حذف", "Delete"))}</button>
          </div>
        </div>
      `).join("");
    }

    function render() {
      document.documentElement.lang = state.lang;
      document.documentElement.dir = state.lang === "ar" ? "rtl" : "ltr";
      document.body.classList.toggle("theme-dark", state.theme === "dark");
      document.getElementById("langSel").value = state.lang;
      document.getElementById("activeCodeBadge").textContent = `${t("الرقم النشط", "Active")}: ${activeCode()}`;
      const wsBadge = document.getElementById("wsStatusBadge");
      wsBadge.textContent = state.wsConnected ? t("متصل بالخادم", "Server Live") : t("وضع محلي", "Local Mode");
      wsBadge.className = `badge ${state.wsConnected ? "ok" : ""}`;
      renderDock();

      const view = document.getElementById("mainView");
      if (!view) return;

      if (state.activeTab === "messages") {
        const list = state.messages.filter((m) => (m.thread === "dm" || m.threadId === "general") && (!state.activePeer || m.peer === state.activePeer || m.recipientPhone === state.activePeer || m.senderId === state.activePeer));
        view.innerHTML = `
          <div class="card">
            <div class="card-title">
              <span>${esc(t("المراسلة المباشرة", "Direct Messages"))}</span>
              ${state.activePeer ? `<button type="button" class="btn-secondary" style="min-height:32px;padding:4px 10px;font-size:12px;" onclick="state.activePeer='';render();">${esc(t("عرض الكل", "Show All"))}</button>` : ""}
            </div>
            <input id="peerInp" type="text" value="${esc(state.activePeer)}" oninput="state.activePeer=this.value.trim();" placeholder="${esc(t("رقم أو اسم المستلم (مثال 88500001)", "Recipient code or name (e.g. 88500001)"))}" />
            <div class="list-box">${renderMsgList(list)}</div>
            <div class="row-actions">
              <input id="dmInput" type="text" placeholder="${esc(t("اكتب رسالتك...", "Write your message..."))}" style="flex:1;" />
              <button type="button" class="btn-primary" onclick="sendMsg('dm','dmInput',document.getElementById('peerInp').value)">${esc(t("إرسال", "Send"))}</button>
            </div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "contacts") {
        view.innerHTML = `
          <div class="card">
            <div class="card-title"><span>${esc(t("جهات الاتصال", "Contacts"))}</span><span class="badge">${state.contacts.length}</span></div>
            <div class="grid-2">
              <input id="cName" type="text" placeholder="${esc(t("الاسم", "Name"))}" />
              <input id="cCode" type="text" placeholder="${esc(t("رقم سَنَد أو المعرّف", "SANAD code or ID"))}" />
            </div>
            <button type="button" class="btn-primary" onclick="const n=document.getElementById('cName').value;const c=document.getElementById('cCode').value;if(n||c){upsertContact(n,c,true);render();toast(t('تم الحفظ','Saved'));}">${esc(t("حفظ جهة اتصال", "Save Contact"))}</button>
            <div class="list-box">
              ${state.contacts.length ? state.contacts.map((c) => `
                <div class="item-row">
                  <div class="row-top">
                    <div><strong>${esc(c.name)}</strong> <span class="muted">${esc(c.code)}</span></div>
                    <div class="row-actions">
                      <button type="button" class="btn-primary" style="min-height:32px;padding:4px 10px;font-size:12px;" onclick="state.activePeer=${JSON.stringify(c.code)};state.activeTab='messages';render();">${esc(t("مراسلة", "Chat"))}</button>
                      <button type="button" class="btn-danger" style="min-height:32px;padding:4px 10px;font-size:12px;" onclick="state.contacts=state.contacts.filter(x=>x.id!=='${esc(c.id)}');saveData();render();">${esc(t("حذف", "Delete"))}</button>
                    </div>
                  </div>
                </div>
              `).join("") : `<div class="muted">${esc(t("لا توجد جهات اتصال", "No contacts yet"))}</div>`}
            </div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "radio") {
        const tracks = Array.isArray(state.radio?.tracks) ? state.radio.tracks : [];
        const currentTrack = getCurrentRadioTrack();
        view.innerHTML = `
          <div class="card">
            <div class="card-title">
              <span>${esc(t("راديو سَنَد المباشر", "SANAD Live Radio"))}</span>
              <span class="badge ${state.radioPlayingLocal ? "ok" : "gold"}">${esc(state.radioPlayingLocal ? t("قيد التشغيل", "Playing") : t("متوقف", "Stopped"))}</span>
            </div>
            <div class="radio-box">
              <div><strong>${esc(currentTrack ? currentTrack.title : t("بانتظار إضافة مقاطع إلى مجلد الراديو", "Waiting for tracks in radio folder"))}</strong></div>
              <div class="muted">${esc(currentTrack ? currentTrack.url : "/api/radio/state")}</div>
              <div class="row-actions">
                <button type="button" class="btn-primary" onclick="startRadioPlayback()">${esc(t("تشغيل الراديو", "Play Radio"))}</button>
                <button type="button" class="btn-danger" onclick="stopRadioPlayback()">${esc(t("إيقاف الراديو", "Stop Radio"))}</button>
                <button type="button" class="btn-secondary" onclick="hydrateFromServer()">${esc(t("تحديث القائمة", "Refresh Tracks"))}</button>
              </div>
            </div>
            <div class="list-box">
              ${tracks.length ? tracks.map((trItem, idx) => {
                const isCur = currentTrack && trItem.url === currentTrack.url;
                return `
                  <div class="item-row">
                    <div class="row-top">
                      <div><strong>${esc(trItem.title)}</strong> ${isCur ? `<span class="badge ok">${esc(t("المحدد", "Selected"))}</span>` : ""}</div>
                      <button type="button" class="btn-secondary" style="min-height:32px;padding:4px 10px;font-size:12px;" onclick="selectRadioTrack(${idx}, true)">${esc(t("اختيار وتشغيل", "Select & Play"))}</button>
                    </div>
                  </div>
                `;
              }).join("") : `<div class="muted">${esc(t("لا توجد مقاطع حالياً في /api/radio/state", "No tracks returned by /api/radio/state"))}</div>`}
            </div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "rooms") {
        const roomMsgs = state.messages.filter((m) => m.thread === "room" || m.threadId === "closed_rooms");
        view.innerHTML = `
          <div class="card">
            <div class="card-title"><span>${esc(t("الغرف المغلقة", "Closed Rooms"))}</span><span class="badge">${state.rooms.length}</span></div>
            <div class="row-actions">
              <input id="newRoomInp" type="text" placeholder="${esc(t("اسم الغرفة الجديدة", "New room name"))}" style="flex:1;" />
              <button type="button" class="btn-primary" onclick="const v=document.getElementById('newRoomInp').value.trim();if(v){state.rooms.unshift({id:'r-'+Date.now(),name:v});saveData();render();}">${esc(t("إنشاء", "Create"))}</button>
            </div>
            <div class="list-box">
              ${state.rooms.length ? state.rooms.map((r) => `<div class="item-row"><strong>${esc(r.name)}</strong></div>`).join("") : `<div class="muted">${esc(t("لا توجد غرف", "No rooms yet"))}</div>`}
            </div>
            <div class="list-box">${renderMsgList(roomMsgs)}</div>
            <div class="row-actions">
              <input id="roomMsgInp" type="text" placeholder="${esc(t("رسالة للغرفة...", "Message to room..."))}" style="flex:1;" />
              <button type="button" class="btn-primary" onclick="sendMsg('room','roomMsgInp')">${esc(t("إرسال", "Send"))}</button>
            </div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "ledger") {
        const st = calcStats();
        view.innerHTML = `
          <div class="card">
            <div class="card-title"><span>${esc(t("الحسابات والمستندات", "Ledger & Documents"))}</span></div>
            <div class="kpi-grid">
              <div class="kpi-box"><span class="muted">${esc(t("المبيعات المعتمدة", "Approved Sales"))}</span><strong>${st.sales.toFixed(2)}</strong></div>
              <div class="kpi-box"><span class="muted">${esc(t("المقبوضات", "Receipts"))}</span><strong>${st.receipts.toFixed(2)}</strong></div>
              <div class="kpi-box"><span class="muted">${esc(t("المصروفات", "Payments"))}</span><strong>${st.payments.toFixed(2)}</strong></div>
              <div class="kpi-box"><span class="muted">${esc(t("المتبقي", "Balance Due"))}</span><strong>${st.receivables.toFixed(2)}</strong></div>
              <div class="kpi-box"><span class="muted">${esc(t("المخزون", "Stock"))}</span><strong>${st.stockVal.toFixed(2)}</strong></div>
            </div>
            <div class="grid-2">
              <select id="docType">
                <option value="INVOICE">${esc(t("فاتورة", "Invoice"))}</option>
                <option value="RECEIPT">${esc(t("سند قبض", "Receipt"))}</option>
                <option value="PAYMENT">${esc(t("سند صرف", "Payment"))}</option>
              </select>
              <input id="docParty" type="text" placeholder="${esc(t("الطرف / العميل", "Party / Client"))}" />
              <input id="docAmount" type="number" step="0.01" placeholder="${esc(t("المبلغ", "Amount"))}" />
              <input id="docNote" type="text" placeholder="${esc(t("البيان", "Note"))}" />
            </div>
            <button type="button" class="btn-primary" onclick="addDoc()">${esc(t("إصدار المستند", "Issue Document"))}</button>
            <div class="list-box">
              ${state.ledgerDocs.length ? state.ledgerDocs.map((d) => `
                <div class="item-row">
                  <div class="row-top">
                    <div><strong>${esc(d.id)}</strong> — ${esc(d.party)} <span class="badge ${d.approved ? "ok" : "gold"}">${esc(d.approved ? t("معتمد", "Approved") : t("بانتظار الاعتماد", "Pending"))}</span></div>
                    <strong>${Number(d.balance).toFixed(2)} / ${Number(d.amount).toFixed(2)}</strong>
                  </div>
                  ${d.note ? `<div class="muted">${esc(d.note)}</div>` : ""}
                  <div class="row-actions">
                    ${!d.approved ? `<button type="button" class="btn-primary" style="min-height:30px;padding:3px 9px;font-size:12px;" onclick="approveDoc('${esc(d.id)}')">${esc(t("اعتماد", "Approve"))}</button>` : ""}
                    ${d.balance > 0 && d.approved ? `
                      <input id="pay_${esc(d.id)}" type="number" step="0.01" placeholder="0.00" style="width:95px;min-height:30px;padding:2px 8px;" />
                      <button type="button" class="btn-secondary" style="min-height:30px;padding:3px 9px;font-size:12px;" onclick="payDoc('${esc(d.id)}')">${esc(t("تسوية", "Settle"))}</button>
                    ` : ""}
                  </div>
                </div>
              `).join("") : `<div class="muted">${esc(t("لا توجد مستندات", "No documents yet"))}</div>`}
            </div>
          </div>

          <div class="card">
            <div class="card-title"><span>${esc(t("المخزون", "Inventory"))}</span></div>
            <div class="grid-3">
              <input id="invName" type="text" placeholder="${esc(t("الصنف", "Item"))}" />
              <input id="invQty" type="number" placeholder="${esc(t("الكمية", "Qty"))}" />
              <input id="invPrice" type="number" step="0.01" placeholder="${esc(t("السعر", "Price"))}" />
            </div>
            <button type="button" class="btn-primary" onclick="const n=document.getElementById('invName').value.trim();const q=Number(document.getElementById('invQty').value)||0;const p=Number(document.getElementById('invPrice').value)||0;if(n&&q>0){state.inventory.unshift({id:'i-'+Date.now(),name:n,qty:q,price:p});saveData();render();}">${esc(t("إضافة صنف", "Add Item"))}</button>
            <div class="list-box">
              ${state.inventory.map((i) => `<div class="item-row"><div class="row-top"><strong>${esc(i.name)}</strong><span>${i.qty} × ${i.price.toFixed(2)} = ${(i.qty * i.price).toFixed(2)}</span></div></div>`).join("") || `<div class="muted">${esc(t("المخزون فارغ", "Inventory is empty"))}</div>`}
            </div>
          </div>
        `;
        return;
      }

      if (state.activeTab === "tools") {
        view.innerHTML = `
          <div class="card">
            <div class="card-title"><span>${esc(t("المكالمات المباشرة", "Direct Calls"))}</span></div>
            <input id="callTargetInp" type="text" value="${esc(state.callState.target || state.activePeer)}" placeholder="${esc(t("رقم أو اسم الطرف", "Target name or code"))}" />
            <div class="grid-2">
              <button type="button" class="btn-primary" onclick="startCall('audio')">${esc(t("اتصال صوتي", "Voice Call"))}</button>
              <button type="button" class="btn-secondary" onclick="startCall('video')">${esc(t("اتصال مرئي", "Video Call"))}</button>
            </div>
            ${state.callState.active ? `
              <div class="item-row">
                <div class="row-top">
                  <strong>${esc(state.callState.target)} (${esc(state.callState.kind)})</strong>
                  <div class="row-actions">
                    <button type="button" class="btn-secondary" style="min-height:32px;padding:4px 10px;" onclick="state.callState.muted=!state.callState.muted;if(localStream)localStream.getAudioTracks().forEach(tr=>tr.enabled=!state.callState.muted);render();">${esc(state.callState.muted ? t("إلغاء الكتم", "Unmute") : t("كتم", "Mute"))}</button>
                    <button type="button" class="btn-danger" style="min-height:32px;padding:4px 10px;" onclick="stopCall()">${esc(t("إنهاء", "End"))}</button>
                  </div>
                </div>
                ${state.callState.kind === "video" ? `<video id="localVid" autoplay playsinline muted style="max-width:220px;border-radius:10px;background:#000;"></video>` : ""}
              </div>
            ` : ""}
          </div>

          <div class="card">
            <div class="card-title"><span>${esc(t("تحويل النص إلى خط المسند", "Arabic to Musnad Converter"))}</span></div>
            <input type="text" value="${esc(state.musnadText)}" oninput="state.musnadText=this.value;saveData();render();" placeholder="${esc(t("اكتب نصاً عربياً...", "Type Arabic text..."))}" />
            <div class="musnad-out">${esc(toMusnad(state.musnadText) || "—")}</div>
          </div>

          <div class="card">
            <div class="card-title"><span>${esc(t("تنظيم النصوص والملاحظات", "Notes & Text Organizer"))}</span></div>
            <div class="row-actions">
              <input id="noteInp" type="text" placeholder="${esc(t("اكتب فكرة أو ملاحظة...", "Write a note or point..."))}" style="flex:1;" />
              <button type="button" class="btn-primary" onclick="const v=document.getElementById('noteInp').value.trim();if(v){state.aiNotes.unshift({id:'n-'+Date.now(),text:v});saveData();render();}">${esc(t("حفظ", "Save"))}</button>
            </div>
            <div class="list-box">
              ${state.aiNotes.map((n, idx) => `<div class="item-row"><div>${idx + 1}. ${esc(n.text)}</div></div>`).join("") || `<div class="muted">${esc(t("لا توجد ملاحظات", "No notes yet"))}</div>`}
            </div>
          </div>
        `;
        return;
      }

      view.innerHTML = `
        <div class="card">
          <div class="card-title"><span>${esc(t("إدارة أرقام سَنَد (88)", "Manage SANAD Numbers (88)"))}</span><span class="badge">${state.userNumbers.length}/${MAX_NUMBERS}</span></div>
          <div class="grid-3">
            <input id="numLabelInp" type="text" placeholder="${esc(t("تسمية الرقم الجديد (اختياري)", "New number label (optional)"))}" />
            <select id="numTierSel" onchange="state.selectedTier=this.value;saveData();">
              <option value="TIER_1" ${state.selectedTier === "TIER_1" ? "selected" : ""}>TIER_1 (881)</option>
              <option value="TIER_2" ${state.selectedTier === "TIER_2" ? "selected" : ""}>TIER_2 (882)</option>
              <option value="TIER_2_5" ${state.selectedTier === "TIER_2_5" ? "selected" : ""}>TIER_2_5 (885)</option>
              <option value="TIER_5" ${state.selectedTier === "TIER_5" ? "selected" : ""}>TIER_5 (887)</option>
              <option value="TIER_10_VIP" ${state.selectedTier === "TIER_10_VIP" ? "selected" : ""}>TIER_10_VIP (889)</option>
            </select>
            <button type="button" class="btn-primary" onclick="if(state.userNumbers.length>=MAX_NUMBERS)return;const lbl=document.getElementById('numLabelInp').value.trim()||(t('رقم','Number')+' '+(state.userNumbers.length+1));const code=makeSanad88Code(state.selectedTier);const id='n-'+Date.now();state.userNumbers.push({id,code,label:lbl,tier:state.selectedTier});state.activeNumberId=id;upsertContact(lbl,code,true);saveData();registerWsIdentity();render();toast(t('تم توليد رقم جديد','New number generated'));">${esc(t("توليد رقم", "Generate"))}</button>
          </div>
          <div class="list-box">
            ${state.userNumbers.map((u) => {
              const isAct = u.id === state.activeNumberId;
              return `
                <div class="item-row">
                  <div class="row-top">
                    <div><strong>${esc(u.code)}</strong> — <span>${esc(u.label)}</span> ${isAct ? `<span class="badge ok">${esc(t("نشط", "Active"))}</span>` : ""}</div>
                    <div class="row-actions">
                      ${!isAct ? `<button type="button" class="btn-primary" style="min-height:30px;padding:3px 9px;font-size:12px;" onclick="state.activeNumberId='${esc(u.id)}';saveData();registerWsIdentity();render();">${esc(t("تفعيل", "Activate"))}</button>` : ""}
                      ${state.userNumbers.length > 1 ? `<button type="button" class="btn-danger" style="min-height:30px;padding:3px 9px;font-size:12px;" onclick="state.userNumbers=state.userNumbers.filter(x=>x.id!=='${esc(u.id)}');if(state.activeNumberId==='${esc(u.id)}')state.activeNumberId=state.userNumbers[0].id;saveData();registerWsIdentity();render();">${esc(t("حذف", "Delete"))}</button>` : ""}
                    </div>
                  </div>
                </div>
              `;
            }).join("")}
          </div>
        </div>

        <div class="card">
          <div class="card-title"><span>${esc(t("المظهر والبيانات", "Theme & Data"))}</span></div>
          <div class="grid-3">
            <button type="button" class="${state.theme === "light" ? "btn-primary" : "btn-secondary"}" onclick="state.theme='light';saveData();render();">${esc(t("نهاري", "Light"))}</button>
            <button type="button" class="${state.theme === "dark" ? "btn-primary" : "btn-secondary"}" onclick="state.theme='dark';saveData();render();">${esc(t("ليلي", "Dark"))}</button>
            <button type="button" class="btn-danger" onclick="localStorage.removeItem(STORAGE_KEY);location.reload();">${esc(t("إعادة ضبط", "Reset"))}</button>
          </div>
        </div>
      `;
    }

    document.getElementById("langSel").onchange = (e) => {
      state.lang = e.target.value;
      saveData();
      render();
    };

    window.addEventListener("beforeunload", () => {
      if (wsTimer) clearTimeout(wsTimer);
      if (localStream) localStream.getTracks().forEach((tr) => tr.stop());
      if (radioPlayer) radioPlayer.pause();
      if (busChannel) busChannel.close();
    });

    loadData();
    initBus();
    render();
    hydrateFromServer();
    initWebSocket();
  </script>
</body>
</html>
