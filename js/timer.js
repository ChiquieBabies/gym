// Rest timer: starts when a set is checked, flashes the screen 3 times
// (1 second apart) when it runs out. Uses an end timestamp so it stays
// correct if the phone is locked or the app is in the background.
const KEY = 'gym.timerEnd';
let tick = null;

const el = () => document.getElementById('timer');
const timeEl = () => document.getElementById('timer-time');

export function startTimer(seconds) {
  const end = Date.now() + seconds * 1000;
  localStorage.setItem(KEY, String(end));
  run(end);
}

export function stopTimer() {
  localStorage.removeItem(KEY);
  clearInterval(tick);
  tick = null;
  el().classList.add('hidden');
}

function fmt(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function run(end) {
  clearInterval(tick);
  el().classList.remove('hidden');
  const update = () => {
    const left = end - Date.now();
    timeEl().textContent = fmt(left);
    if (left <= 0) {
      stopTimer();
      flash();
    }
  };
  update();
  tick = setInterval(update, 250);
}

export function flash() {
  const f = document.getElementById('flash');
  const FLASH_MS = 400;   // how long each flash stays on
  const GAP_MS = 1000;    // 1 second between flashes
  for (let i = 0; i < 3; i++) {
    const at = i * (FLASH_MS + GAP_MS);
    setTimeout(() => f.classList.add('on'), at);
    setTimeout(() => f.classList.remove('on'), at + FLASH_MS);
  }
}

export function initTimer() {
  document.getElementById('timer-skip').addEventListener('click', stopTimer);
  const end = Number(localStorage.getItem(KEY));
  if (end && end > Date.now()) run(end);
  else localStorage.removeItem(KEY);
}
