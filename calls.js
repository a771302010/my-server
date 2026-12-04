(() => {
  'use strict';

  const RTC_CONFIG = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  };

  let pc = null;
  let localStream = null;
  let remotePeerId = '';
  let callMode = 'audio'; // audio | video
  let pendingOffer = null;
  let pendingIceCandidates = [];
  let isIncomingRinging = false;
  let visibilityBound = false;

  function toAsciiDigits(value) {
    return String(value === undefined || value === null ? '' : value)
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776));
  }

  function stopRadioIfPlaying() {
    try {
      if (typeof stopRadioPlayback === 'function') {
        stopRadioPlayback();
      } else if (window.SanadRadio && typeof window.SanadRadio.stop === 'function') {
        window.SanadRadio.stop();
      }
    } catch (_) {}
  }

  function setCallStatus(txt) {
    const el = document.getElementById('call-status-text');
    if (el) el.textContent = txt;
  }

  function cleanPeerId(val) {
    const normalized = toAsciiDigits(val || '').trim();
    if (window.SanadState && typeof window.SanadState.cleanId === 'function') {
      return window.SanadState.cleanId(normalized);
    }
    return normalized.toLowerCase();
  }

  function getSelectedPeerId() {
    const input = document.getElementById('call-target-input');
    const st =
      window.SanadState && typeof window.SanadState.getState === 'function'
        ? window.SanadState.getState() || {}
        : {};
    return cleanPeerId(input?.value || st.selectedPeerId || '');
  }

  async function ensureLocalMedia(mode = 'audio') {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      throw new Error('المتصفح لا يدعم الوصول للكاميرا أو الميكروفون في هذا السياق.');
    }

    const wantVideo = mode === 'video';
    if (localStream) {
      const hasVideo = localStream.getVideoTracks().length > 0;
      if (!wantVideo || hasVideo) {
        const localVideo = document.getElementById('call-local-video');
        if (localVideo && wantVideo) {
          localVideo.srcObject = localStream;
          localVideo.style.display = 'block';
        }
        return localStream;
      }
      localStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch (_) {}
      });
      localStream = null;
    }

    const constraints = {
      audio: true,
      video: wantVideo ? { facingMode: 'user' } : false
    };
    localStream = await navigator.mediaDevices.getUserMedia(constraints);
    const localVideo = document.getElementById('call-local-video');
    if (localVideo && wantVideo) {
      localVideo.srcObject = localStream;
      localVideo.style.display = 'block';
    }
    return localStream;
  }

  async function flushPendingIce(conn) {
    if (!conn || !conn.remoteDescription || !pendingIceCandidates.length) return;
    const queue = pendingIceCandidates.slice();
    pendingIceCandidates = [];
    for (const cand of queue) {
      try {
        await conn.addIceCandidate(new RTCIceCandidate(cand));
      } catch (_) {}
    }
  }

  function createPeerConnection(targetId) {
    if (pc) {
      try {
        pc.close();
      } catch (_) {}
      pc = null;
    }
    const conn = new RTCPeerConnection(RTC_CONFIG);
    if (localStream) {
      localStream.getTracks().forEach((track) => conn.addTrack(track, localStream));
    }
    conn.ontrack = (event) => {
      const remoteVideo = document.getElementById('call-remote-video');
      const remoteAudio = document.getElementById('call-remote-audio');
      const stream = event.streams?.[0];
      if (stream) {
        if (remoteVideo && callMode === 'video') {
          remoteVideo.srcObject = stream;
          remoteVideo.style.display = 'block';
        }
        if (remoteAudio) {
          remoteAudio.srcObject = stream;
          remoteAudio.play().catch(() => {});
        }
      }
      setCallStatus(`متصل مع ${targetId}`);
    };
    conn.onicecandidate = (event) => {
      if (event.candidate && targetId) {
        window.SanadRealtime?.sendSignal?.({
          type: 'call_ice',
          to: targetId,
          candidate: event.candidate
        });
      }
    };
    conn.onconnectionstatechange = () => {
      if (
        conn.connectionState === 'disconnected' ||
        conn.connectionState === 'failed' ||
        conn.connectionState === 'closed'
      ) {
        endCall(false, 'call_end');
      }
    };
    pc = conn;
    return conn;
  }

  async function startCall(mode = 'audio') {
    const targetId = getSelectedPeerId();
    if (!targetId) {
      setCallStatus('يرجى إدخال رقم أو معرّف الطرف المطلوب للاتصال.');
      document.getElementById('call-target-input')?.focus();
      return;
    }
    callMode = mode === 'video' ? 'video' : 'audio';
    remotePeerId = targetId;
    pendingIceCandidates = [];
    isIncomingRinging = false;
    stopRadioIfPlaying();

    try {
      setCallStatus(
        `جاري تجهيز ${callMode === 'video' ? 'مكالمة مرئية' : 'مكالمة صوتية'} مع ${targetId}...`
      );
      await ensureLocalMedia(callMode);
      const conn = createPeerConnection(targetId);
      const offer = await conn.createOffer();
      await conn.setLocalDescription(offer);
      window.SanadRealtime?.sendSignal?.({
        type: 'call_invite',
        to: targetId,
        mode: callMode,
        sdp: offer
      });
      setCallStatus(`جاري الاتصال بـ ${targetId}...`);
    } catch (err) {
      setCallStatus(`تعذر بدء المكالمة: ${err?.message || 'خطأ في الوسائط'}`);
      cleanupResourcesOnly();
    }
  }

  async function acceptIncomingCall() {
    if (!pendingOffer || !remotePeerId) return;
    isIncomingRinging = false;
    stopRadioIfPlaying();
    try {
      await ensureLocalMedia(callMode);
      const conn = createPeerConnection(remotePeerId);
      await conn.setRemoteDescription(new RTCSessionDescription(pendingOffer));
      await flushPendingIce(conn);
      const answer = await conn.createAnswer();
      await conn.setLocalDescription(answer);
      window.SanadRealtime?.sendSignal?.({
        type: 'call_answer',
        to: remotePeerId,
        sdp: answer
      });
      pendingOffer = null;
      const box = document.getElementById('incoming-call-box');
      if (box) box.style.display = 'none';
      setCallStatus(`جاري الاتصال مع ${remotePeerId}...`);
    } catch (err) {
      setCallStatus(`تعذر الرد على المكالمة: ${err?.message || 'خطأ غير معروف'}`);
      endCall(true, 'call_reject');
    }
  }

  function cleanupResourcesOnly() {
    if (pc) {
      try {
        pc.close();
      } catch (_) {}
      pc = null;
    }
    if (localStream) {
      localStream.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch (_) {}
      });
      localStream = null;
    }
    const lv = document.getElementById('call-local-video');
    const rv = document.getElementById('call-remote-video');
    const ra = document.getElementById('call-remote-audio');
    if (lv) {
      lv.srcObject = null;
      lv.style.display = 'none';
    }
    if (rv) {
      rv.srcObject = null;
      rv.style.display = 'none';
    }
    if (ra) {
      ra.srcObject = null;
    }
    const box = document.getElementById('incoming-call-box');
    if (box) box.style.display = 'none';
    remotePeerId = '';
    pendingOffer = null;
    pendingIceCandidates = [];
    isIncomingRinging = false;
  }

  function endCall(notifyPeer = true, signalType = 'call_end') {
    if (notifyPeer && remotePeerId) {
      window.SanadRealtime?.sendSignal?.({
        type: signalType,
        to: remotePeerId
      });
    }
    cleanupResourcesOnly();
    setCallStatus('جاهز لإجراء مكالمة صوتية أو مرئية');
  }

  async function handleSignalMessage(msg) {
    if (!msg || !msg.type) return;
    const fromId = cleanPeerId(msg.from);

    if (msg.type === 'call_invite') {
      remotePeerId = fromId;
      callMode = msg.mode === 'video' ? 'video' : 'audio';
      pendingOffer = msg.sdp;
      pendingIceCandidates = [];
      isIncomingRinging = true;
      const box = document.getElementById('incoming-call-box');
      const label = document.getElementById('incoming-call-label');
      if (box && label) {
        label.textContent = `مكالمة ${callMode === 'video' ? 'مرئية' : 'صوتية'} واردة من ${fromId}`;
        box.style.display = 'flex';
      }
      setCallStatus(`مكالمة واردة من ${fromId}`);
      return;
    }

    if (msg.type === 'call_answer' && pc && msg.sdp) {
      await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp)).catch(() => {});
      await flushPendingIce(pc);
      setCallStatus(`متصل مع ${fromId || remotePeerId}`);
      return;
    }

    if (msg.type === 'call_ice' && msg.candidate) {
      if (pc && pc.remoteDescription) {
        await pc.addIceCandidate(new RTCIceCandidate(msg.candidate)).catch(() => {});
      } else {
        pendingIceCandidates.push(msg.candidate);
      }
      return;
    }

    if (msg.type === 'call_end' || msg.type === 'call_reject') {
      endCall(false, msg.type);
    }
  }

  function bindCalls() {
    document
      .getElementById('start-audio-call-btn')
      ?.addEventListener('click', () => startCall('audio'));
    document
      .getElementById('start-video-call-btn')
      ?.addEventListener('click', () => startCall('video'));
    document.getElementById('accept-call-btn')?.addEventListener('click', acceptIncomingCall);
    document.getElementById('reject-call-btn')?.addEventListener('click', () => {
      endCall(true, isIncomingRinging ? 'call_reject' : 'call_end');
    });
    document
      .getElementById('hangup-call-btn')
      ?.addEventListener('click', () => endCall(true, 'call_end'));

    if (!visibilityBound && typeof document !== 'undefined') {
      visibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && (pc || localStream || isIncomingRinging)) {
          endCall(true, isIncomingRinging ? 'call_reject' : 'call_end');
        }
      });
    }
  }

  window.SanadCalls = { bindCalls, handleSignalMessage, startCall, endCall };
})();