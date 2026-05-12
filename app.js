const currentTimeEl = document.getElementById('current-time');
const currentDateEl = document.getElementById('current-date');
const alarmTimeInput = document.getElementById('alarm-time');
const alarmLabelInput = document.getElementById('alarm-label');
const addBtn = document.getElementById('add-btn');
const alarmList = document.getElementById('alarm-list');
const ringOverlay = document.getElementById('ring-overlay');
const ringLabel = document.getElementById('ring-label');
const ringTimeEl = document.getElementById('ring-time');
const stopBtn = document.getElementById('stop-btn');

const STORAGE_KEY = 'simple-alarms';

let alarms = loadAlarms();
let audioCtx = null;
let ringingNode = null;
let ringingId = null;

function loadAlarms() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
  } catch {
    return [];
  }
}

function saveAlarms() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(alarms));
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function updateClock() {
  const now = new Date();
  const h = pad(now.getHours());
  const m = pad(now.getMinutes());
  const s = pad(now.getSeconds());
  currentTimeEl.textContent = `${h}:${m}:${s}`;

  const days = ['日', '月', '火', '水', '木', '金', '土'];
  const dateStr = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日（${days[now.getDay()]}）`;
  currentDateEl.textContent = dateStr;

  const hhmm = `${h}:${m}`;
  if (s === '00') checkAlarms(hhmm);
}

function checkAlarms(hhmm) {
  alarms.forEach(alarm => {
    if (alarm.enabled && alarm.time === hhmm && ringingId === null) {
      triggerAlarm(alarm);
    }
  });
}

function triggerAlarm(alarm) {
  ringingId = alarm.id;
  ringLabel.textContent = alarm.label || 'アラーム！';
  ringTimeEl.textContent = alarm.time;
  ringOverlay.classList.remove('hidden');
  startBeep();
}

function startBeep() {
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();

  function beep() {
    if (ringingId === null) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, audioCtx.currentTime);
    gain.gain.setValueAtTime(0.4, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.5);
    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + 0.5);
    ringingNode = setTimeout(beep, 900);
  }

  beep();
}

function stopAlarm() {
  ringingId = null;
  clearTimeout(ringingNode);
  ringingNode = null;
  if (audioCtx) {
    audioCtx.close();
    audioCtx = null;
  }
  ringOverlay.classList.add('hidden');
}

stopBtn.addEventListener('click', stopAlarm);

function renderAlarms() {
  if (alarms.length === 0) {
    alarmList.innerHTML = '<li class="empty-msg">アラームがありません</li>';
    return;
  }

  alarmList.innerHTML = '';
  alarms
    .slice()
    .sort((a, b) => a.time.localeCompare(b.time))
    .forEach(alarm => {
      const li = document.createElement('li');
      li.className = `alarm-item ${alarm.enabled ? 'active' : 'inactive'}`;
      li.dataset.id = alarm.id;

      li.innerHTML = `
        <span class="alarm-time-text">${alarm.time}</span>
        <span class="alarm-label-text">${alarm.label || ''}</span>
        <label class="toggle-switch" title="オン/オフ">
          <input type="checkbox" ${alarm.enabled ? 'checked' : ''} />
          <span class="slider"></span>
        </label>
        <button class="delete-btn" title="削除">✕</button>
      `;

      li.querySelector('input[type="checkbox"]').addEventListener('change', e => {
        alarm.enabled = e.target.checked;
        li.className = `alarm-item ${alarm.enabled ? 'active' : 'inactive'}`;
        saveAlarms();
      });

      li.querySelector('.delete-btn').addEventListener('click', () => {
        alarms = alarms.filter(a => a.id !== alarm.id);
        saveAlarms();
        renderAlarms();
      });

      alarmList.appendChild(li);
    });
}

addBtn.addEventListener('click', () => {
  const time = alarmTimeInput.value;
  if (!time) {
    alarmTimeInput.focus();
    return;
  }
  alarms.push({
    id: Date.now(),
    time,
    label: alarmLabelInput.value.trim(),
    enabled: true,
  });
  saveAlarms();
  renderAlarms();
  alarmLabelInput.value = '';
  alarmTimeInput.value = '';
});

alarmTimeInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') addBtn.click();
});
alarmLabelInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') addBtn.click();
});

renderAlarms();
updateClock();
setInterval(updateClock, 1000);
