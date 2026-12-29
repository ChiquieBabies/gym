// App shell. Each page is a self-contained module with { id, title, icon, render(el) }.
// To add a page later, create js/modules/<name>.js and add it to MODULES.
import workout from './modules/workout.js';
import nutrition from './modules/nutrition.js';
import bodystats from './modules/bodystats.js';
import { initTimer } from './timer.js';
import { requestPersistence } from './store.js';

const MODULES = [workout, nutrition, bodystats];
const TAB_KEY = 'gym.tab';

const page = document.getElementById('page');
const tabs = document.getElementById('tabs');

function current() {
  const id = sessionStorage.getItem(TAB_KEY);
  return MODULES.find(m => m.id === id) || MODULES[0];
}

function show(mod) {
  sessionStorage.setItem(TAB_KEY, mod.id);
  page.innerHTML = '';
  page.scrollTop = 0;
  mod.render(page);
  for (const b of tabs.children) b.classList.toggle('active', b.dataset.id === mod.id);
}

function buildTabs() {
  for (const m of MODULES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'tab';
    b.dataset.id = m.id;
    b.innerHTML = `<span class="tab-icon">${m.icon}</span><span class="tab-label">${m.title}</span>`;
    b.addEventListener('click', () => show(m));
    tabs.appendChild(b);
  }
}


// ---- Updates -------------------------------------------------------------
// The clock ticks because code that's already running updates it; it never asks the
// server for new code. Home-screen apps on iPhone are frozen in the background, not
// reloaded, so new versions only arrive when the app reloads. These make that happen.
const loadedVersion = localStorage.getItem('gym.ver');
let updateBar = null;
async function latestVersion() {
  try { return (await (await fetch('version.json', { cache: 'no-store' })).json()).v; } catch (e) { return null; }
}
function reloadKeepingPlace() {
  try { sessionStorage.setItem('gym.scroll', String(window.scrollY)); } catch (e) { /* ignore */ }
  location.reload();
}
async function checkForUpdate(reloadNow) {
  const v = await latestVersion();
  if (!v || !loadedVersion || v === loadedVersion) return;
  if (reloadNow) { reloadKeepingPlace(); return; }
  if (!updateBar) {
    updateBar = document.createElement('button');
    updateBar.type = 'button';
    updateBar.className = 'update-bar';
    updateBar.textContent = 'New version available · tap to update';
    updateBar.addEventListener('click', reloadKeepingPlace);
    document.body.appendChild(updateBar);
  }
}
// Coming back to the app: update right away (your data is saved as you go).
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkForUpdate(true); });
// While the app is open: check every 2 minutes and offer an update bar instead of
// reloading in the middle of a set.
setInterval(() => { if (document.visibilityState === 'visible') checkForUpdate(false); }, 120000);

// ---- Pull down to refresh -----------------------------------------------
const pull = document.createElement('div');
pull.className = 'pull-refresh';
pull.textContent = '↓ Pull to refresh';
document.body.prepend(pull);
let pullStart = null, pullDist = 0;
const PULL_TRIGGER = 90;
window.addEventListener('touchstart', e => {
  pullStart = window.scrollY <= 0 && !(e.target.closest && e.target.closest('textarea, input')) ? e.touches[0].clientY : null;
  pullDist = 0;
}, { passive: true });
window.addEventListener('touchmove', e => {
  if (pullStart === null) return;
  pullDist = Math.max(0, e.touches[0].clientY - pullStart);
  if (pullDist <= 0) return;
  const shown = Math.min(pullDist, 140);
  pull.style.transform = `translate(-50%, ${shown - 60}px)`;
  pull.style.opacity = String(Math.min(1, pullDist / PULL_TRIGGER));
  pull.textContent = pullDist >= PULL_TRIGGER ? '↻ Release to refresh' : '↓ Pull to refresh';
}, { passive: true });
window.addEventListener('touchend', () => {
  if (pullStart !== null && pullDist >= PULL_TRIGGER) {
    pull.textContent = 'Refreshing…';
    reloadKeepingPlace();
  } else {
    pull.style.transform = 'translate(-50%, -60px)';
    pull.style.opacity = '0';
  }
  pullStart = null; pullDist = 0;
});

buildTabs();
initTimer();
requestPersistence();
show(current());
try { const y = Number(sessionStorage.getItem('gym.scroll')); if (y) { sessionStorage.removeItem('gym.scroll'); setTimeout(() => window.scrollTo(0, y), 50); } } catch (e) { /* ignore */ }

// Re-render when coming back to the app (e.g. the next morning) so the day is right.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    const m = current();
    if (m.onResume) m.onResume(page); else show(m);
  }
});

if ('serviceWorker' in navigator) {
  // When a new version takes over, reload once so the new files are used right away.
  const hadController = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloaded) { reloaded = true; location.reload(); }
  });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
    .then(reg => reg.update())
    .catch(() => {});
}
