// Local, on-device storage. Everything lives under one key so it can be
// backed up, restored, and later synced as a single document.
// Test mode: add ?day=tue (sun..sat) to the address to pretend it's that day.
// Test mode keeps its own separate data, so real history is never touched.
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const TEST_DAY = (() => {
  try { const d = new URLSearchParams(location.search).get('day'); return d ? DAYS.indexOf(d.slice(0, 3).toLowerCase()) : -1; }
  catch (e) { return -1; }
})();
export const TEST_MODE = TEST_DAY >= 0;
export const TEST_DAY_NAME = TEST_MODE ? ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][TEST_DAY] : '';

// The current date and time, or in test mode the same time on the next matching weekday.
export function now() {
  const d = new Date();
  if (TEST_MODE) d.setDate(d.getDate() + ((TEST_DAY - d.getDay() + 7) % 7));
  return d;
}

const KEY = TEST_MODE ? 'gym.test.v1' : 'gym.v1';

function empty() {
  return { version: 1, sessions: {} };
}

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY));
    if (data && typeof data === 'object' && data.sessions) return data;
  } catch (e) { /* fall through */ }
  return empty();
}

let db = load();

// One-time wipe of test data. Changing RESET_ID clears the device's history once.
const RESET_ID = 'test-reset-2026-12-28';
if (!TEST_MODE && localStorage.getItem('gym.resetId') !== RESET_ID) {
  db = empty();
  localStorage.removeItem('gym.timerEnd');
  localStorage.setItem('gym.resetId', RESET_ID);
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* ignore */ }
}

export function getDB() { return db; }

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.error('Save failed', e); }
}

export function replaceDB(data) {
  if (!data || typeof data !== 'object' || !data.sessions) throw new Error('Not a gym backup file');
  db = data;
  save();
}

// Local date as YYYY-MM-DD (not UTC, so late-night workouts stay on the right day).
export function dateKey(d = now()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Ask the browser not to clear our data under storage pressure.
export function requestPersistence() {
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }
}
