// App shell. Each page is a self-contained module with { id, title, icon, render(el) }.
// To add a page later, create js/modules/<name>.js and add it to MODULES.
import workout from './modules/workout.js';
// Nutrition and Body Stats are paused for now (files kept in js/modules for later).
import { initTimer } from './timer.js';
import { requestPersistence } from './store.js';

const MODULES = [workout];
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
  // With a single page there's nothing to switch between, so hide the tab bar.
  if (MODULES.length < 2) { tabs.remove(); document.body.classList.add('no-tabs'); return; }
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

// ---- Pull down to refresh (dumbbell animation) ---------------------------
// Pulling lowers a wireframe dumbbell from the top. Letting go hides the page,
// drops the dumbbell to a floor in the middle of the screen (it rocks left/right and
// settles), fills it with sky blue from the bottom up, then reloads. The new page
// starts with the same filled dumbbell and fades it out, so there's no flicker.
const DB_SHAPES = `
  <rect x="44" y="35" width="112" height="10" rx="3"/>
  <rect x="34" y="20" width="12" height="40" rx="3"/>
  <rect x="18" y="10" width="16" height="60" rx="4"/>
  <rect x="154" y="20" width="12" height="40" rx="3"/>
  <rect x="166" y="10" width="16" height="60" rx="4"/>`;
const dumbbellSVG = () => `
  <svg viewBox="0 0 200 80" width="200" height="80" aria-hidden="true">
    <defs><clipPath id="db-fill-clip"><rect id="db-fill-rect" x="0" y="80" width="200" height="0"/></clipPath></defs>
    <g fill="#38bdf8" clip-path="url(#db-fill-clip)">${DB_SHAPES}</g>
    <g fill="none" stroke="#7dd3fc" stroke-width="3">${DB_SHAPES}</g>
  </svg>`;
const overlay = document.createElement('div');
overlay.className = 'refresh-overlay';
document.body.appendChild(overlay);
const db = document.createElement('div');
db.className = 'pull-db';
db.innerHTML = dumbbellSVG() + '<div class="db-floor"></div>';
document.body.appendChild(db);

const PULL_TRIGGER = 110;
const START_Y = -100;          // hidden above the top
let pullStart = null, pullDist = 0, refreshing = false;
const pullY = d => START_Y + Math.min(d, 220) * 0.9;

window.addEventListener('touchstart', e => {
  if (refreshing) return;
  pullStart = window.scrollY <= 0 && !(e.target.closest && e.target.closest('textarea, input')) ? e.touches[0].clientY : null;
  pullDist = 0;
}, { passive: true });
window.addEventListener('touchmove', e => {
  if (pullStart === null || refreshing) return;
  pullDist = Math.max(0, e.touches[0].clientY - pullStart);
  db.style.transition = 'none';
  db.style.transform = `translate(-50%, ${pullY(pullDist)}px)`;
  db.style.opacity = String(Math.min(1, pullDist / 60));
  db.classList.toggle('ready', pullDist >= PULL_TRIGGER);
}, { passive: true });
window.addEventListener('touchend', () => {
  if (pullStart !== null && pullDist >= PULL_TRIGGER && !refreshing) playRefresh(pullY(pullDist));
  else if (!refreshing) {
    db.style.transition = 'transform 220ms ease, opacity 220ms ease';
    db.style.transform = `translate(-50%, ${START_Y}px)`;
    db.style.opacity = '0';
  }
  pullStart = null; pullDist = 0;
});

function playRefresh(fromY) {
  refreshing = true;
  db.classList.remove('ready');
  db.style.transition = 'none';
  overlay.classList.add('on');                       // the rest of the page fades away
  const floorY = window.innerHeight / 2 - 40;        // dumbbell rests on a floor mid-screen
  const T = y => `translate(-50%, ${y}px)`;
  const drop = db.animate(
    [{ transform: T(fromY) }, { transform: T(floorY) }],
    { duration: 450, easing: 'cubic-bezier(.55,0,1,.45)', fill: 'forwards' });
  drop.onfinish = () => {
    db.classList.add('landed');
    // Only the dumbbell rocks; the floor line stays still under it.
    const rock = db.querySelector('svg').animate([
      { transform: 'translateY(0) rotate(0deg)' },
      { transform: 'translateY(-10px) rotate(-9deg)', offset: 0.2 },
      { transform: 'translateY(0) rotate(7deg)', offset: 0.45 },
      { transform: 'translateY(-3px) rotate(-4deg)', offset: 0.65 },
      { transform: 'translateY(0) rotate(2deg)', offset: 0.82 },
      { transform: 'translateY(0) rotate(0deg)' },
    ], { duration: 700, easing: 'ease-out', fill: 'forwards' });
    rock.onfinish = fillUp;
  };
}

function fillUp() {
  const r = document.getElementById('db-fill-rect');
  const start = performance.now(), DUR = 900;
  const step = now => {
    const t = Math.min(1, (now - start) / DUR);
    const h = 80 * (1 - Math.pow(1 - t, 2));        // ease-out
    r.setAttribute('y', String(80 - h));
    r.setAttribute('height', String(h));
    if (t < 1) requestAnimationFrame(step);
    else {
      try { sessionStorage.setItem('gym.refreshing', '1'); } catch (e) { /* ignore */ }
      setTimeout(reloadKeepingPlace, 120);
    }
  };
  requestAnimationFrame(step);
}

// Coming back from a pull-to-refresh: fade out the filled dumbbell the loader showed.
function finishRefreshSplash() {
  const splash = document.getElementById('refresh-splash');
  try { sessionStorage.removeItem('gym.refreshing'); } catch (e) { /* ignore */ }
  if (!splash) return;
  splash.classList.add('out');
  setTimeout(() => splash.remove(), 350);
}

buildTabs();
initTimer();
requestPersistence();
show(current());
requestAnimationFrame(() => setTimeout(finishRefreshSplash, 150));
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
