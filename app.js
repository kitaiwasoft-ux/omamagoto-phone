// ===== STATE =====
let currentScreen = 'home';
let activeCallContact = null;
let callState = null; // 'calling' | 'connected' | 'declined'
let callTimerSec = 0;
let callTimerInterval = null;
let incomingContact = null;
let incomingTimeout = null;
let audioCtx = null;
let dialNodes = [];
let incomingNodes = [];
let voiceAudio = null;
let selectedPhotoDataUrl = null;
let voiceModalContactId = null;
let mediaRecorder = null;
let recordedChunks = [];
let recordedDataUrl = null;
let isRecording = false;

// ===== AUDIO CONTEXT =====
function getAudioCtx() {
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function stopNodes(nodes) {
  nodes.forEach(n => { try { n.stop(); } catch(e) {} });
  nodes.length = 0;
}

// 発信音（ピポパ風）
let dialIntervalId = null;
function startDialTone() {
  stopDialTone();
  function beep() {
    const ctx = getAudioCtx();
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    gain.connect(ctx.destination);
    [[440, 0], [480, 0.2]].forEach(([freq, delay]) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      osc.connect(gain);
      osc.start(ctx.currentTime + delay);
      osc.stop(ctx.currentTime + 1.0);
      dialNodes.push(osc);
    });
  }
  beep();
  dialIntervalId = setInterval(beep, 3000);
}
function stopDialTone() {
  clearInterval(dialIntervalId);
  dialIntervalId = null;
  stopNodes(dialNodes);
}

// 着信音（きれいなメロディ）
let incomingIntervalId = null;
function startIncomingTone() {
  stopIncomingTone();
  const notes = [523, 659, 784, 659]; // ド・ミ・ソ・ミ
  function ring() {
    const ctx = getAudioCtx();
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      const t = ctx.currentTime + i * 0.15;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.35);
      incomingNodes.push(osc);
    });
  }
  ring();
  incomingIntervalId = setInterval(ring, 2000);
}
function stopIncomingTone() {
  clearInterval(incomingIntervalId);
  incomingIntervalId = null;
  stopNodes(incomingNodes);
}

// つながった音
function playConnectSound() {
  const ctx = getAudioCtx();
  [523, 659, 784].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    const t = ctx.currentTime + i * 0.12;
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  });
}

// 録音された声を再生
function playContactVoice(contact) {
  if (!contact.voice) return;
  try {
    if (voiceAudio) { voiceAudio.pause(); voiceAudio = null; }
    voiceAudio = new Audio(contact.voice);
    voiceAudio.play().catch(() => {});
  } catch(e) {}
}

function stopContactVoice() {
  if (voiceAudio) { voiceAudio.pause(); voiceAudio = null; }
}

// ===== SCREEN =====
function showScreen(name) {
  document.querySelectorAll('.screen').forEach(s => {
    s.classList.remove('active');
  });
  document.getElementById('screen-' + name).classList.add('active');
  currentScreen = name;

  if (name === 'settings') renderSettings();
  if (name === 'home') renderContacts();
}

// ===== HOME =====
function renderContacts() {
  const grid = document.getElementById('contacts-grid');
  const contacts = loadContacts();
  grid.innerHTML = contacts.map(c => `
    <div class="contact-card" onclick="startCall('${c.id}')">
      <div class="contact-avatar">${avatarHTML(c)}</div>
      <div class="contact-name">${esc(c.name)}</div>
      <div class="call-icon">📞</div>
    </div>
  `).join('');
}

function avatarHTML(c) {
  if (c.photo) return `<img src="${c.photo}" alt="${esc(c.name)}">`;
  return c.emoji || '😊';
}

// ===== OUTGOING CALL =====
function startCall(contactId) {
  getAudioCtx(); // resume context on user gesture
  const contact = getContact(contactId);
  if (!contact) return;

  activeCallContact = contact;
  callState = 'calling';

  // セット画面
  setCallUI('out', contact);
  document.getElementById('call-status-out').textContent = 'よびだしちゅう...';
  document.getElementById('call-timer').classList.add('hidden');
  document.getElementById('pulse-rings-out').style.display = 'flex';

  showScreen('calling');
  startDialTone();

  // 4〜7秒後に結果を決める（75% つながる）
  const delay = 4000 + Math.random() * 3000;
  setTimeout(() => {
    if (callState !== 'calling') return;
    if (Math.random() < 0.75) {
      connectCall();
    } else {
      noAnswer();
    }
  }, delay);
}

function setCallUI(dir, contact) {
  const avatarEl = document.getElementById('call-avatar-' + dir);
  const nameEl   = document.getElementById('call-name-' + dir);
  avatarEl.innerHTML = avatarHTML(contact);
  nameEl.textContent = contact.name;
}

function connectCall() {
  callState = 'connected';
  stopDialTone();
  playConnectSound();

  document.getElementById('call-status-out').textContent = '✅ つながりました！';
  document.getElementById('pulse-rings-out').style.display = 'none';

  // タイマー開始
  callTimerSec = 0;
  document.getElementById('call-timer').classList.remove('hidden');
  callTimerInterval = setInterval(() => {
    callTimerSec++;
    const m = Math.floor(callTimerSec / 60);
    const s = String(callTimerSec % 60).padStart(2, '0');
    document.getElementById('call-timer').textContent = `${m}:${s}`;
  }, 1000);

  // 録音した声を再生
  if (activeCallContact) playContactVoice(activeCallContact);
}

function noAnswer() {
  callState = 'declined';
  stopDialTone();
  document.getElementById('call-status-out').textContent = 'でませんでした 😢';
  document.getElementById('pulse-rings-out').style.display = 'none';
  setTimeout(() => {
    if (callState === 'declined') hangUp();
  }, 2500);
}

function hangUp() {
  stopDialTone();
  stopContactVoice();
  clearInterval(callTimerInterval);
  callTimerInterval = null;
  callState = null;
  activeCallContact = null;
  showScreen('home');
  scheduleIncomingCall();
}

// ===== INCOMING CALL =====
function scheduleIncomingCall() {
  clearTimeout(incomingTimeout);
  // 30〜90秒後にランダム着信
  const delay = 30000 + Math.random() * 60000;
  incomingTimeout = setTimeout(triggerIncomingCall, delay);
}

function triggerIncomingCall() {
  if (currentScreen !== 'home') {
    scheduleIncomingCall();
    return;
  }
  const contacts = loadContacts();
  if (!contacts.length) { scheduleIncomingCall(); return; }
  incomingContact = contacts[Math.floor(Math.random() * contacts.length)];

  setCallUI('in', incomingContact);
  showScreen('incoming');
  startIncomingTone();

  // 20秒で自動切断
  setTimeout(() => {
    if (currentScreen === 'incoming') declineCall();
  }, 20000);
}

function answerCall() {
  if (!incomingContact) return;
  stopIncomingTone();
  activeCallContact = incomingContact;
  callState = 'connected';

  // 発信画面を使いまわし
  setCallUI('out', incomingContact);
  document.getElementById('call-status-out').textContent = '✅ つながりました！';
  document.getElementById('pulse-rings-out').style.display = 'none';
  document.getElementById('call-timer').classList.remove('hidden');

  callTimerSec = 0;
  callTimerInterval = setInterval(() => {
    callTimerSec++;
    const m = Math.floor(callTimerSec / 60);
    const s = String(callTimerSec % 60).padStart(2, '0');
    document.getElementById('call-timer').textContent = `${m}:${s}`;
  }, 1000);

  playConnectSound();
  playContactVoice(incomingContact);
  showScreen('calling');
  incomingContact = null;
}

function declineCall() {
  stopIncomingTone();
  incomingContact = null;
  showScreen('home');
  scheduleIncomingCall();
}

// ===== ADD CONTACT =====
function handlePhotoSelect(e) {
  const file = e.target.files[0];
  if (!file) return;
  resizePhoto(file).then(dataUrl => {
    selectedPhotoDataUrl = dataUrl;
    const preview = document.getElementById('photo-preview');
    preview.innerHTML = `<img src="${dataUrl}" style="width:100%;height:100%;border-radius:50%;object-fit:cover;">`;
  });
}

function saveNewContact() {
  const name = document.getElementById('new-name').value.trim();
  if (!name) { showToast('なまえをいれてね！'); return; }
  addContact(name, selectedPhotoDataUrl);
  selectedPhotoDataUrl = null;
  document.getElementById('new-name').value = '';
  document.getElementById('photo-preview').innerHTML = '📷';
  document.getElementById('photo-file').value = '';
  showToast(`「${name}」をついかしたよ！`);
  showScreen('home');
}

// ===== SETTINGS =====
function renderSettings() {
  const contacts = loadContacts();

  // 声一覧
  document.getElementById('voice-list').innerHTML = contacts.map(c => `
    <div class="voice-item">
      <div class="voice-avatar">${avatarHTML(c)}</div>
      <div style="flex:1">
        <div class="voice-name">${esc(c.name)}</div>
        <div class="voice-status">${c.voice ? '🎤 とうろくずみ' : '（みとうろく）'}</div>
      </div>
      <button class="record-voice-btn" onclick="openVoiceModal('${c.id}')">
        ${c.voice ? '🔄 とりなおす' : '🎤 とうろく'}
      </button>
    </div>
  `).join('');

  // 連絡先一覧
  document.getElementById('contact-list-settings').innerHTML = contacts.map(c => `
    <div class="contact-settings-item">
      <div class="voice-avatar">${avatarHTML(c)}</div>
      <div class="voice-name">${esc(c.name)}</div>
      <button class="delete-contact-btn" onclick="confirmDelete('${c.id}', '${esc(c.name)}')">削除</button>
    </div>
  `).join('');
}

function confirmDelete(id, name) {
  if (confirm(`「${name}」をさくじょしますか？`)) {
    deleteContact(id);
    renderSettings();
    showToast('さくじょしました');
  }
}

// ===== VOICE RECORDING =====
function openVoiceModal(contactId) {
  voiceModalContactId = contactId;
  const c = getContact(contactId);
  document.getElementById('voice-modal-name').textContent = c ? c.name : '';
  document.getElementById('record-status').textContent = 'ボタンをおしてろくおんかいし';
  document.getElementById('record-icon').textContent = '🎙️';
  document.getElementById('record-icon').classList.remove('recording');
  document.getElementById('rec-btn').textContent = '🔴 ろくおんかいし';
  document.getElementById('rec-btn').classList.remove('recording');
  document.getElementById('play-rec-btn').classList.add('hidden');
  document.getElementById('save-voice-btn').classList.add('hidden');
  recordedChunks = [];
  recordedDataUrl = null;
  isRecording = false;
  document.getElementById('voice-modal').classList.remove('hidden');
}

function closeVoiceModal() {
  if (isRecording) stopRecording();
  document.getElementById('voice-modal').classList.add('hidden');
  voiceModalContactId = null;
}

async function toggleRecording() {
  if (isRecording) {
    stopRecording();
  } else {
    await startRecording();
  }
}

async function startRecording() {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    recordedChunks = [];

    // iOSはaudio/mp4、その他はaudio/webm
    const mimeType = MediaRecorder.isTypeSupported('audio/webm')
      ? 'audio/webm'
      : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';

    mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

    mediaRecorder.ondataavailable = e => {
      if (e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(recordedChunks, { type: mediaRecorder.mimeType || 'audio/mp4' });
      const reader = new FileReader();
      reader.onloadend = () => {
        recordedDataUrl = reader.result;
        document.getElementById('play-rec-btn').classList.remove('hidden');
        document.getElementById('save-voice-btn').classList.remove('hidden');
        document.getElementById('record-status').textContent = 'とうろくできたよ！きいてみよう♪';
        document.getElementById('record-icon').textContent = '✅';
        document.getElementById('record-icon').classList.remove('recording');
      };
      reader.readAsDataURL(blob);
    };
    mediaRecorder.start();
    isRecording = true;

    document.getElementById('rec-btn').textContent = '⏹ ろくおんていし';
    document.getElementById('rec-btn').classList.add('recording');
    document.getElementById('record-status').textContent = 'ろくおんちゅう...🔴';
    document.getElementById('record-icon').textContent = '🎙️';
    document.getElementById('record-icon').classList.add('recording');

    // 最大15秒で自動停止
    setTimeout(() => { if (isRecording) stopRecording(); }, 15000);
  } catch(e) {
    showToast('マイクをつかえませんでした');
  }
}

function stopRecording() {
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
  }
  isRecording = false;
  document.getElementById('rec-btn').textContent = '🔴 ろくおんかいし';
  document.getElementById('rec-btn').classList.remove('recording');
}

function playRecorded() {
  if (!recordedDataUrl) return;
  const audio = new Audio(recordedDataUrl);
  audio.play().catch(() => showToast('さいせいできませんでした'));
}

function saveVoice() {
  if (!recordedDataUrl || !voiceModalContactId) return;
  setContactVoice(voiceModalContactId, recordedDataUrl);
  closeVoiceModal();
  renderSettings();
  showToast('こえをとうろくしました！🎤');
}

// ===== CLOCK =====
function updateClock() {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  const el = document.getElementById('clock');
  if (el) el.textContent = `${h}:${m}`;
}

// ===== TOAST =====
function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  void t.offsetWidth; // reflow
  t.style.animation = 'none';
  void t.offsetWidth;
  t.style.animation = 'toastIn 2.5s ease forwards';
  setTimeout(() => t.classList.add('hidden'), 2500);
}

// ===== UTILS =====
function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ===== INIT =====
function init() {
  renderContacts();
  updateClock();
  setInterval(updateClock, 10000);
  scheduleIncomingCall();

  // Service Worker 登録
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
}

init();
