// ===== CONTACTS MANAGER =====

const STORAGE_KEY = 'omamagoto_contacts';

const DEFAULT_CONTACTS = [
  { id: 'mama', name: 'まま',  emoji: '👩', photo: null, voice: null },
  { id: 'papa', name: 'ぱぱ',  emoji: '👨', photo: null, voice: null },
  { id: 'jiji', name: 'じじ',  emoji: '👴', photo: null, voice: null },
  { id: 'baba', name: 'ばば',  emoji: '👵', photo: null, voice: null },
];

function loadContacts() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch(e) {}
  // 初回：デフォルト連絡先を保存
  saveContacts(DEFAULT_CONTACTS);
  return DEFAULT_CONTACTS.map(c => ({ ...c }));
}

function saveContacts(contacts) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(contacts));
  } catch(e) {
    console.warn('storage error', e);
  }
}

function addContact(name, photoDataUrl) {
  const contacts = loadContacts();
  const id = 'c_' + Date.now();
  contacts.push({ id, name, emoji: '😊', photo: photoDataUrl || null, voice: null });
  saveContacts(contacts);
  return id;
}

function deleteContact(id) {
  const contacts = loadContacts().filter(c => c.id !== id);
  saveContacts(contacts);
}

function setContactVoice(id, voiceDataUrl) {
  const contacts = loadContacts();
  const c = contacts.find(c => c.id === id);
  if (c) {
    c.voice = voiceDataUrl;
    saveContacts(contacts);
  }
}

function setContactPhoto(id, photoDataUrl) {
  const contacts = loadContacts();
  const c = contacts.find(c => c.id === id);
  if (c) {
    c.photo = photoDataUrl;
    saveContacts(contacts);
  }
}

function getContact(id) {
  return loadContacts().find(c => c.id === id) || null;
}

// 写真をリサイズして base64 に変換
function resizePhoto(file, maxSize = 300) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const canvas = document.createElement('canvas');
      let w = img.width, h = img.height;
      if (w > h) { if (w > maxSize) { h = h * maxSize / w; w = maxSize; } }
      else       { if (h > maxSize) { w = w * maxSize / h; h = maxSize; } }
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.75));
    };
    img.src = url;
  });
}
