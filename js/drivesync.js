// Sends finished workouts to the owner's Google Drive through their own Apps Script
// web app. The web app address is saved ONLY on this device (never in the code on
// GitHub), so nobody else using the app can send anything to your Drive.
import { getDB, dateKey, TEST_MODE } from './store.js';

const URL_KEY = 'gym.driveUrl';
const LAST_KEY = 'gym.driveLast';
const PENDING_KEY = 'gym.drivePending';
const SECRET_KEY = 'gym.driveKey';

// A private random key made on this phone. The Drive script locks to it on the first
// upload and refuses uploads without it, so the URL alone isn't enough.
function syncKey() {
  let k = localStorage.getItem(SECRET_KEY);
  if (!k) {
    const b = new Uint8Array(24);
    crypto.getRandomValues(b);
    k = Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(SECRET_KEY, k);
  }
  return k;
}

export const driveUrl = () => { try { return localStorage.getItem(URL_KEY) || ''; } catch (e) { return ''; } };
export function setDriveUrl(u) {
  if (u) localStorage.setItem(URL_KEY, u.trim()); else { localStorage.removeItem(URL_KEY); localStorage.removeItem(PENDING_KEY); }
}
let lastError = '';
export const lastSyncError = () => lastError;
export const lastSync = () => Number(localStorage.getItem(LAST_KEY)) || 0;
export const pendingSync = () => localStorage.getItem(PENDING_KEY);
export const validDriveUrl = u => /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test((u || '').trim());

// Returns true if Drive confirmed it saved. Test mode never syncs.
export async function syncToDrive(day = dateKey()) {
  const url = driveUrl();
  if (!url || TEST_MODE) return false;
  const db = getDB();
  const payload = { app: 'gym', key: syncKey(), date: day, session: db.sessions[day] || null, backup: { ...db, exportedAt: new Date().toISOString() } };
  lastError = '';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // simple request: no CORS preflight
      body: JSON.stringify(payload),
    });
    const out = await res.json();
    if (!out.ok) { lastError = out.error || 'Drive refused'; throw new Error(lastError); }
    localStorage.setItem(LAST_KEY, String(Date.now()));
    localStorage.removeItem(PENDING_KEY);
    return true;
  } catch (e) {
    localStorage.setItem(PENDING_KEY, day); // try again later (e.g. no signal at the gym)
    return false;
  }
}

// Retry a sync that didn't go through earlier.
export function retryPendingSync() {
  const day = pendingSync();
  if (day && navigator.onLine !== false) return syncToDrive(day);
  return Promise.resolve(false);
}
