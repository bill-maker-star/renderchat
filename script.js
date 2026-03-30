// script.js
// Resilient camera toggle (black both sides), lower-center controls, mobile taps fixed.

// Routing
const frontPage = document.getElementById('frontPage');
const mainPage  = document.getElementById('mainPage');
const nameInput = document.getElementById('nameInput');
const joinBtn   = document.getElementById('joinBtn');
const frontError = document.getElementById('frontError');

// Top / counts
const yourIdSpan = document.getElementById('yourId');
const onlineCount = document.getElementById('onlineCount');
const togglePeersBtn = document.getElementById('togglePeers');
const peersPanel = document.getElementById('peersPanel');

// Peers list
const peersList = document.getElementById('peersList');

// Video tiles & controls
const localTile = document.getElementById('localTile');
const remoteTile = document.getElementById('remoteTile');
const localVideoCard = localTile.closest('.video-card');
const localVideo = document.getElementById('localVideo');
const remoteVideo = document.getElementById('remoteVideo');
const toggleLocalMic = document.getElementById('toggleLocalMic');
const toggleLocalCam = document.getElementById('toggleLocalCam');
const toggleOverlayPreview = document.getElementById('toggleOverlayPreview');
const toggleRemoteAudio = document.getElementById('toggleRemoteAudio');
const remoteFullscreen = document.getElementById('remoteFullscreen');
const callStatus = document.getElementById('callStatus');
const deviceStatus = document.getElementById('deviceStatus');
const remoteEmptyState = document.getElementById('remoteEmptyState');
const miniOverlay = document.getElementById('miniOverlay');
const overlayVideo = document.getElementById('overlayVideo');
// CHAT ELEMENTS
const chatInput = document.getElementById('chatInput');
const sendBtn = document.getElementById('sendBtn');
const messagesDiv = document.getElementById('messages');

// State
let socket;
let currentPeerId = null;
let targetPeerId = null;
let peerConnection = null;
let localStream = null;

// Black placeholder stream
let BLACK = null; // { stream, track, stop() }
let usingBlack = false;
let overlayEnabled = false;
let overlayDrag = null;

const VIDEO_CONSTRAINTS = {
  width: { ideal: 640, max: 960 },
  height: { ideal: 360, max: 540 },
  frameRate: { ideal: 24, max: 24 },
  facingMode: 'user'
};

const AUDIO_CONSTRAINTS = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true
};

// ICE (add TURN for production)
const configuration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
  bundlePolicy: 'max-bundle',
  rtcpMuxPolicy: 'require',
  iceCandidatePoolSize: 10
};

// Init
showFront();
refreshRemoteState();

// Join
joinBtn.addEventListener('click', async () => {
  const name = nameInput.value.trim();
  currentPeerId = name || null;

  showMain();
  syncMobilePanels();

  try {
    localStream = await navigator.mediaDevices.getUserMedia({
      video: VIDEO_CONSTRAINTS,
      audio: AUDIO_CONSTRAINTS
    });
    localVideo.srcObject = localStream;
    setDeviceStatus('Mic and camera are ready', false);
  } catch (e) {
    frontError.textContent = 'Please allow mic/camera permissions (you can continue to view list).';
    setDeviceStatus('Mic or camera permission blocked', true);
    console.error('getUserMedia error:', e);
  }

  initSocket();

  setupTapControls(localTile);
  setupTapControls(remoteTile);
  syncOverlayPreview();
  initOverlayDragging();
  [toggleLocalMic, toggleLocalCam, toggleOverlayPreview, toggleRemoteAudio, remoteFullscreen].forEach(bindButtonForMobile);
});

// Collapse peers (mobile)
togglePeersBtn.addEventListener('click', () => {
  const hidden = peersPanel.hasAttribute('hidden');
  if (hidden) { peersPanel.removeAttribute('hidden'); togglePeersBtn.setAttribute('aria-expanded','true'); }
  else { peersPanel.setAttribute('hidden',''); togglePeersBtn.setAttribute('aria-expanded','false'); }
});
window.addEventListener('resize', syncMobilePanels);

// Socket
function initSocket() {
  socket = io();

  socket.on('connect', () => {
    if (!currentPeerId) currentPeerId = socket.id;
    yourIdSpan.textContent = currentPeerId;
    socket.emit('set-peer-id', currentPeerId);
  });

  socket.on('peer-list', (list) => {
    renderPeers(list);

    const activePeerStillOnline = targetPeerId && list.some(peer => peer.peerId === targetPeerId || peer.socketId === targetPeerId);
    if (targetPeerId && !activePeerStillOnline) {
      toast('Friend disconnected');
      hangup();
    }
  });

  socket.on('signal', async ({ from, data }) => {
    try {
      if (!peerConnection) {
        targetPeerId = from;
        createPeerConnection();
      }

      if (data?.type === 'offer') {
        // 👇 ADD THIS
const row = getPeerRowById(from);
if (row) {
  row.querySelector('.connect').style.display = 'none';
  row.querySelector('.disconnect').style.display = 'inline-block';
}
        await peerConnection.setRemoteDescription(new RTCSessionDescription(data));
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);
        socket.emit('signal', { to: from, data: peerConnection.localDescription });
      } else if (data?.type === 'answer') {
        await peerConnection.setRemoteDescription(new RTCSessionDescription(data));
      } else if (data?.candidate) {
        await peerConnection.addIceCandidate(new RTCIceCandidate(data));
      }
    } catch (e) {
      toast('Connection error');
      console.error('Signal handling error:', e);
    }
  });
  // RECEIVE CHAT MESSAGE
socket.on('chat-message', ({ from, message }) => {
  addMessage(`${from}: ${message}`, 'remote');
});
}

// Peers list
function renderPeers(list) {
  peersList.innerHTML = '';
  const others = list.filter(p => p.peerId !== currentPeerId);
  onlineCount.textContent = others.length;

  if (!others.length) {
    const li = document.createElement('li');
    li.className = 'peer-item';
    li.innerHTML = `
      <span class="peer-name">No friends online yet</span>
      <button class="btn connect" type="button" disabled>Waiting</button>
      <button class="btn disconnect" type="button" style="display:none">Disconnect</button>
    `;
    peersList.appendChild(li);
    return;
  }

  others.forEach(p => {
    const li = document.createElement('li');
    li.className = 'peer-item';
    li.innerHTML = `
      <span class="peer-name" title="${p.peerId}">${p.peerId}</span>
      <button class="btn connect" data-peer="${p.peerId}">Connect</button>
      <button class="btn disconnect" data-peer="${p.peerId}" style="display:none">Disconnect</button>
    `;
    peersList.appendChild(li);
  });

  peersList.querySelectorAll('.btn.connect').forEach(btn => {
    btn.onclick = () => {
  connectToPeer(btn.dataset.peer);

  const row = getPeerRowById(btn.dataset.peer);
  if(row){
    row.querySelector('.connect').style.display='none';
    row.querySelector('.disconnect').style.display='inline-block';
  }
};
  });
  peersList.querySelectorAll('.btn.disconnect').forEach(btn => {
    btn.onclick = () => {
  if (targetPeerId === btn.dataset.peer) {
    hangup();

    const row = getPeerRowById(btn.dataset.peer);
    if(row){
      row.querySelector('.connect').style.display='inline-block';
      row.querySelector('.disconnect').style.display='none';
    }
  }
};
  });
}

function getPeerRowById(peerId) {
  return Array.from(peersList.querySelectorAll('.peer-item'))
    .find(li => li.querySelector('.peer-name')?.textContent === peerId);
}

// PeerConnection
function createPeerConnection() {
  if (peerConnection) { try { peerConnection.close(); } catch {} }
  peerConnection = new RTCPeerConnection(configuration);
  setCallStatus(targetPeerId ? `Calling ${targetPeerId}` : 'Starting call', false);

  if (localStream) {
    localStream.getTracks().forEach(track => {
      const sender = peerConnection.addTrack(track, localStream);
      optimizeSenderForLowLatency(sender, track.kind);
    });
  }

  peerConnection.ontrack = (e) => {
    if (!remoteVideo.srcObject) remoteVideo.srcObject = e.streams[0];
    remoteTile.classList.add('has-stream');
    setCallStatus(targetPeerId ? `Connected with ${targetPeerId}` : 'Connected', false);
    if ('playoutDelayHint' in e.receiver) {
      try { e.receiver.playoutDelayHint = 0; } catch {}
    }
    refreshRemoteState();
  };

  peerConnection.onicecandidate = (e) => {
    if (e.candidate && targetPeerId) {
      socket.emit('signal', { to: targetPeerId, data: e.candidate });
    }
  };

  peerConnection.oniceconnectionstatechange = () => {
    const s = peerConnection.iceConnectionState;
    if (s === 'connected' || s === 'completed') {
      const row = getPeerRowById(targetPeerId);
      if (row) { row.style.background=''; row.classList.add('connected'); }
      setCallStatus(targetPeerId ? `Connected with ${targetPeerId}` : 'Connected', false);
    }
    if (s === 'disconnected' || s === 'failed' || s === 'closed') {
      const row = getPeerRowById(targetPeerId);
      if (row) row.classList.remove('connected');
      setCallStatus('Call ended', true);
      
      if (s !== 'connected' && s !== 'completed') hangup();
    }
  };
}

// Call flow
async function connectToPeer(peerId) {
  if (targetPeerId && targetPeerId !== peerId) {
    hangup();
  }

  targetPeerId = peerId;
  setCallStatus(`Calling ${peerId}`, false);
  clearChatMessages();

  const row = getPeerRowById(peerId);
  if (row) {
    row.classList.remove('connected');
    row.style.background = '#2b2508';
    setTimeout(() => {
      if (row && !row.classList.contains('connected') && targetPeerId !== peerId) row.style.background='';
    }, 4000);
  }

  createPeerConnection();

  try {
    const offer = await peerConnection.createOffer({
      offerToReceiveAudio: true,
      offerToReceiveVideo: true
    });
    await peerConnection.setLocalDescription(offer);
    socket.emit('signal', { to: peerId, data: peerConnection.localDescription });
  } catch (e) {
    toast('Failed to start call');
    console.error('Offer error:', e);
  }
}

function hangup() {
  if (peerConnection) { try { peerConnection.close(); } catch {} peerConnection = null; }
  if (remoteVideo.srcObject) {
    try { remoteVideo.srcObject.getTracks().forEach(t => t.stop()); } catch {}
    remoteVideo.srcObject = null;
  }
  remoteTile.classList.remove('has-stream');
  remoteTile.classList.remove('overlay-visible');
  localTile.classList.remove('preview-hidden');
  overlayEnabled = false;
  toggleOverlayPreview.classList.remove('active');
  toggleOverlayPreview.setAttribute('aria-pressed', 'false');
  resetOverlayPosition();
  refreshRemoteState();
  if (targetPeerId) {
    const row = getPeerRowById(targetPeerId);
    if (row) {
      row.classList.remove('connected');
      const connectBtn = row.querySelector('.connect');
      const disconnectBtn = row.querySelector('.disconnect');
      if (connectBtn) connectBtn.style.display = 'inline-block';
      if (disconnectBtn) disconnectBtn.style.display = 'none';
    }
  }
  targetPeerId = null;
  setCallStatus('Ready to connect', false);
  clearChatMessages();
}
document.querySelectorAll('.peer-item').forEach(row => {
  row.querySelector('.connect').style.display = 'inline-block';
  row.querySelector('.disconnect').style.display = 'none';
});

/* ---------- Black video pipeline and camera toggle ---------- */

function ensureBlackStream(width = 640, height = 480, fps = 15) {
  if (BLACK?.stream && BLACK?.track) return BLACK;
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const ctx = c.getContext('2d');
  let run = true;
  const draw = () => {
    if (!run) return;
    ctx.fillStyle = '#000';
    ctx.fillRect(0,0,width,height);
    requestAnimationFrame(draw);
  };
  draw();
  const stream = c.captureStream(fps);
  const track = stream.getVideoTracks()[0];
  BLACK = { stream, track, stop: () => { run = false; try { track.stop(); } catch {} } };
  return BLACK;
}

function getVideoSender(pc){
  if (!pc) return null;
  const withTrack = pc.getSenders().find(s => s.track && s.track.kind === 'video');
  if (withTrack) return withTrack;
  return pc.getSenders().find(s => s.track == null) || null;
}
function getVideoTransceiver(pc){
  if (!pc) return null;
  return pc.getTransceivers?.().find(t => t.sender && (t.sender.track?.kind === 'video' || t.sender)) || null;
}

async function ensureLocalContainer() {
  if (!localStream) {
    localStream = new MediaStream();
    localVideo.srcObject = localStream;
  }
}

function previewFrom(videoTrack) {
  return new MediaStream([
    ...(localStream ? localStream.getAudioTracks() : []),
    ...(videoTrack ? [videoTrack] : [])
  ]);
}

function syncOverlayPreview() {
  if (!overlayVideo) return;
  overlayVideo.srcObject = localVideo.srcObject || localStream || null;
}

function resetOverlayPosition() {
  if (!miniOverlay) return;
  miniOverlay.style.left = '';
  miniOverlay.style.top = '';
  miniOverlay.style.right = '';
  miniOverlay.style.bottom = '';
  miniOverlay.style.transform = 'translate(0, 0)';
}

function applyOverlayVisibility() {
  remoteTile.classList.toggle('overlay-visible', overlayEnabled);
  localVideoCard?.classList.toggle('collapsed-preview', overlayEnabled);
  toggleOverlayPreview.classList.toggle('active', overlayEnabled);
  toggleOverlayPreview.setAttribute('aria-pressed', String(overlayEnabled));

  if (!overlayEnabled) {
    resetOverlayPosition();
  }
}

function initOverlayDragging() {
  if (!miniOverlay || miniOverlay.dataset.dragReady === 'true') return;
  miniOverlay.dataset.dragReady = 'true';

  miniOverlay.addEventListener('pointerdown', (event) => {
    if (!overlayEnabled) return;

    const overlayRect = miniOverlay.getBoundingClientRect();
    const remoteRect = remoteTile.getBoundingClientRect();

    overlayDrag = {
      offsetX: event.clientX - overlayRect.left,
      offsetY: event.clientY - overlayRect.top,
      maxX: remoteRect.width - overlayRect.width,
      maxY: remoteRect.height - overlayRect.height
    };

    miniOverlay.classList.add('dragging');
    miniOverlay.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  miniOverlay.addEventListener('pointermove', (event) => {
    if (!overlayDrag || !overlayEnabled) return;

    const remoteRect = remoteTile.getBoundingClientRect();
    const nextLeft = Math.min(Math.max(0, event.clientX - remoteRect.left - overlayDrag.offsetX), Math.max(0, overlayDrag.maxX));
    const nextTop = Math.min(Math.max(0, event.clientY - remoteRect.top - overlayDrag.offsetY), Math.max(0, overlayDrag.maxY));

    miniOverlay.style.left = `${nextLeft}px`;
    miniOverlay.style.top = `${nextTop}px`;
    miniOverlay.style.right = 'auto';
    miniOverlay.style.bottom = 'auto';
    miniOverlay.style.transform = 'translate(0, 0)';
  });

  const finishDrag = (event) => {
    if (!overlayDrag) return;
    overlayDrag = null;
    miniOverlay.classList.remove('dragging');
    if (event.pointerId != null && miniOverlay.hasPointerCapture(event.pointerId)) {
      miniOverlay.releasePointerCapture(event.pointerId);
    }
  };

  miniOverlay.addEventListener('pointerup', finishDrag);
  miniOverlay.addEventListener('pointercancel', finishDrag);
}

function setCallStatus(text, subtle = false) {
  if (!callStatus) return;
  callStatus.textContent = text;
  callStatus.classList.toggle('subtle', subtle);
}

function setDeviceStatus(text, subtle = true) {
  if (!deviceStatus) return;
  deviceStatus.textContent = text;
  deviceStatus.classList.toggle('subtle', subtle);
}

function refreshRemoteState() {
  if (!remoteTile || !remoteEmptyState) return;
  const hasTracks = !!remoteVideo.srcObject && remoteVideo.srcObject.getTracks().some(track => track.readyState === 'live');
  remoteTile.classList.toggle('has-stream', hasTracks);
}

function clearChatMessages() {
  messagesDiv.innerHTML = '<div class="message system">Messages will appear here after you connect and start chatting.</div>';
}

async function optimizeSenderForLowLatency(sender, kind) {
  if (!sender?.track || !sender.getParameters || !sender.setParameters) return;

  try {
    const params = sender.getParameters() || {};
    params.encodings = params.encodings?.length ? params.encodings : [{}];

    if (kind === 'video') {
      sender.track.contentHint = 'motion';
      params.degradationPreference = 'maintain-framerate';
      params.encodings[0].maxBitrate = 550000;
      params.encodings[0].maxFramerate = 24;
      if ('networkPriority' in params.encodings[0]) params.encodings[0].networkPriority = 'high';
      if ('priority' in params.encodings[0]) params.encodings[0].priority = 'high';
    }

    if (kind === 'audio') {
      if ('priority' in params.encodings[0]) params.encodings[0].priority = 'high';
      params.encodings[0].maxBitrate = 64000;
    }

    await sender.setParameters(params);
  } catch (error) {
    console.warn('Sender optimization skipped:', error);
  }
}

// Mic toggle
toggleLocalMic.addEventListener('click', async (ev) => {
  ev.stopPropagation();
  try {
    if (!localStream) return;
    let audio = localStream.getAudioTracks()[0];

    if (!audio) {
      const s = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS });
      const a = s.getAudioTracks()[0];
      if (a) {
        localStream.addTrack(a);
        if (peerConnection) {
          const sender = peerConnection.getSenders().find(s => s.track && s.track.kind === 'audio');
          if (sender) {
            await sender.replaceTrack(a);
            optimizeSenderForLowLatency(sender, 'audio');
          } else {
            const newSender = peerConnection.addTrack(a, localStream);
            optimizeSenderForLowLatency(newSender, 'audio');
          }
        }
        audio = a;
      }
    }

    if (!audio) return;

    const willMute = audio.enabled;
    audio.enabled = !willMute;

    toggleLocalMic.classList.toggle('active', willMute);
    toggleLocalMic.setAttribute('aria-pressed', String(willMute));
    setDeviceStatus(willMute ? 'Microphone muted' : 'Microphone active', !willMute);
    syncOverlayPreview();
    showControlsForMoment(localTile);
  } catch (e) {
    toast('Microphone toggle failed');
    console.error(e);
  }
}, { passive: false });

// Camera toggle (resilient)
toggleLocalCam.addEventListener('click', async (ev) => {
  ev.stopPropagation();
  try {
    await ensureLocalContainer();

    const sender = getVideoSender(peerConnection);
    const xcv   = getVideoTransceiver(peerConnection);
    const real  = localStream.getVideoTracks()[0];

    if (!usingBlack) {
      // OFF: show/send black
      const { track: blackTrack } = ensureBlackStream();

      if (real) {
        try { real.stop(); } catch {}
        try { localStream.removeTrack(real); } catch {}
      }

      // Local preview mirrors what we send
      localVideo.srcObject = previewFrom(blackTrack);
      syncOverlayPreview();

      let replaced = false;
      if (peerConnection) {
        try {
          if (sender) { await sender.replaceTrack(blackTrack); replaced = true; }
          else { peerConnection.addTrack(blackTrack, new MediaStream([blackTrack])); replaced = true; }
        } catch (e) { replaced = false; }

        if (!replaced && xcv) {
          try { xcv.direction = 'inactive'; } catch {}
        }
      }

      usingBlack = true;
      localTile.classList.add('cam-off');
      toggleLocalCam.classList.add('active');
      toggleLocalCam.setAttribute('aria-pressed','true');
      setDeviceStatus('Camera paused', true);
    } else {
      // ON: reacquire camera
      const realStream = await navigator.mediaDevices.getUserMedia({ video: VIDEO_CONSTRAINTS });
      const realTrack  = realStream.getVideoTracks()[0];

      try { localStream.addTrack(realTrack); } catch {}

      localVideo.srcObject = previewFrom(realTrack);
      syncOverlayPreview();

      let replaced = false;
      if (peerConnection) {
        try {
          const s = getVideoSender(peerConnection);
          if (s) {
            await s.replaceTrack(realTrack);
            optimizeSenderForLowLatency(s, 'video');
            replaced = true;
          }
          else {
            const newSender = peerConnection.addTrack(realTrack, new MediaStream([realTrack]));
            optimizeSenderForLowLatency(newSender, 'video');
            replaced = true;
          }
        } catch (e) { replaced = false; }

        if (!replaced && xcv) {
          try { xcv.direction = 'sendonly'; } catch {}
          try {
            const s2 = getVideoSender(peerConnection);
            if (s2) {
              await s2.replaceTrack(realTrack);
              optimizeSenderForLowLatency(s2, 'video');
            }
            else {
              const retrySender = peerConnection.addTrack(realTrack, new MediaStream([realTrack]));
              optimizeSenderForLowLatency(retrySender, 'video');
            }
          } catch {}
        }
      }

      usingBlack = false;
      localTile.classList.remove('cam-off');
      toggleLocalCam.classList.remove('active');
      toggleLocalCam.setAttribute('aria-pressed','false');
      setDeviceStatus('Camera active', false);
    }

    showControlsForMoment(localTile);
  } catch (e) {
    // Emergency fallback: just flip transceiver direction so remote changes state
    try {
      const xcv = getVideoTransceiver(peerConnection);
      if (!usingBlack) { xcv && (xcv.direction = 'inactive'); usingBlack = true; localTile.classList.add('cam-off'); toggleLocalCam.classList.add('active'); toggleLocalCam.setAttribute('aria-pressed','true'); }
      else { xcv && (xcv.direction = 'sendonly'); usingBlack = false; localTile.classList.remove('cam-off'); toggleLocalCam.classList.remove('active'); toggleLocalCam.setAttribute('aria-pressed','false'); }
    } catch {}
    toast('Camera toggle failed');
    console.error('Camera toggle error:', e);
  }
}, { passive: false });

toggleOverlayPreview.addEventListener('click', (ev) => {
  ev.stopPropagation();
  if (!localVideo.srcObject) {
    toast('Camera preview is not ready yet');
    return;
  }

  overlayEnabled = !overlayEnabled;
  syncOverlayPreview();
  applyOverlayVisibility();
}, { passive: true });

// Remote audio mute
toggleRemoteAudio.addEventListener('click', (ev) => {
  ev.stopPropagation();
  const willMute = !remoteVideo.muted;
  remoteVideo.muted = willMute;

  toggleRemoteAudio.classList.toggle('active', willMute);
  toggleRemoteAudio.setAttribute('aria-pressed', String(willMute));
  showControlsForMoment(remoteTile);
}, { passive: true });

// Fullscreen
remoteFullscreen.addEventListener('click', async (ev) => {
  ev.stopPropagation();
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await remoteVideo.requestFullscreen();
  } catch {}
  showControlsForMoment(remoteTile);
}, { passive: true });

// Tap-to-show controls
function setupTapControls(tile) {
  let hideTimer = null;
  const show = () => {
    tile.classList.add('show-controls');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => tile.classList.remove('show-controls'), 3000);
  };
  tile.addEventListener('click', (e) => {
    if ((e.target instanceof HTMLElement) && e.target.classList.contains('icon-btn')) return;
    show();
  });
  tile.addEventListener('touchstart', (e) => {
    if ((e.target instanceof HTMLElement) && e.target.classList.contains('icon-btn')) return;
    show();
  }, { passive: true });
}
function bindButtonForMobile(btn){
  if (!btn) return;
  btn.addEventListener('touchstart', (e) => { e.stopPropagation(); }, { passive: true });
  btn.addEventListener('click', (e) => { e.stopPropagation(); });
}
function showControlsForMoment(tile) {
  tile.classList.add('show-controls');
  setTimeout(() => tile.classList.remove('show-controls'), 1800);
}

// Page helpers
function showFront(){ frontPage.classList.add('visible'); mainPage.classList.remove('visible'); }
function showMain(){ mainPage.classList.add('visible'); frontPage.classList.remove('visible'); }
function syncMobilePanels() {
  if (window.innerWidth < 980) {
    peersPanel.setAttribute('hidden', '');
    togglePeersBtn.setAttribute('aria-expanded', 'false');
    return;
  }

  peersPanel.removeAttribute('hidden');
  togglePeersBtn.setAttribute('aria-expanded', 'true');
}

// Toast
function toast(msg){
  const d=document.createElement('div');
  d.textContent=msg;
  Object.assign(d.style,{
    position:'fixed',bottom:'16px',right:'16px',background:'#10203a',color:'#f8fbff',
    padding:'11px 15px',borderRadius:'14px',border:'1px solid #24456e',zIndex:9999,
    boxShadow:'0 18px 40px rgba(16,32,58,.22)'
  });
  document.body.appendChild(d); setTimeout(()=>d.remove(),2500);
}
// SEND MESSAGE
sendBtn.onclick = () => {
  const msg = chatInput.value.trim();
  if (!msg || !targetPeerId) {
    if (msg) toast('Connect to a friend before sending a message');
    return;
  }

  socket.emit('chat-message', {
    message: msg,
    to: targetPeerId
  });

  addMessage(msg, 'self');
  chatInput.value = '';
};
chatInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    event.preventDefault();
    sendBtn.click();
  }
});
function addMessage(text, type = 'remote') {
  const placeholder = messagesDiv.querySelector('.message.system');
  if (placeholder) placeholder.remove();

  const div = document.createElement('div');
  div.className = `message ${type}`;
  div.textContent = text;
  messagesDiv.appendChild(div);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

// Cleanup
window.addEventListener('beforeunload', () => {
  try { if (peerConnection) peerConnection.close(); } catch {}
  try { if (socket) socket.disconnect(); } catch {}
  if (localStream) { try { localStream.getTracks().forEach(t => t.stop()); } catch {} }
});
