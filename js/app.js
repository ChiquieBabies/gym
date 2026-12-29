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
