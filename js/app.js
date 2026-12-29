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

// TEMP: update test. A cat at the top of every page (remove after the test).
const cat = document.createElement('div');
cat.className = 'test-cat';
cat.innerHTML = `<svg viewBox="0 0 200 170" width="150" aria-label="Cat">
  <polygon points="45,70 60,15 90,55" fill="#f59e0b"/><polygon points="155,70 140,15 110,55" fill="#f59e0b"/>
  <polygon points="55,62 63,32 80,55" fill="#fcd9a8"/><polygon points="145,62 137,32 120,55" fill="#fcd9a8"/>
  <ellipse cx="100" cy="95" rx="65" ry="58" fill="#f59e0b"/>
  <ellipse cx="75" cy="88" rx="11" ry="14" fill="#fff"/><ellipse cx="125" cy="88" rx="11" ry="14" fill="#fff"/>
  <ellipse cx="77" cy="90" rx="5" ry="9" fill="#111"/><ellipse cx="123" cy="90" rx="5" ry="9" fill="#111"/>
  <polygon points="93,110 107,110 100,118" fill="#f472b6"/>
  <path d="M100 118 q-8 10 -18 4 M100 118 q8 10 18 4" stroke="#111" stroke-width="3" fill="none" stroke-linecap="round"/>
  <g stroke="#111" stroke-width="2.5" stroke-linecap="round"><line x1="40" y1="108" x2="80" y2="112"/><line x1="40" y1="122" x2="80" y2="118"/>
  <line x1="160" y1="108" x2="120" y2="112"/><line x1="160" y1="122" x2="120" y2="118"/></g></svg>
  <p>Update test: if you can see this cat, the new version loaded.</p>`;
document.body.insertBefore(cat, page);

buildTabs();
initTimer();
requestPersistence();
show(current());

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
