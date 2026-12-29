import { getDB, save, dateKey, now as today, TEST_MODE, TEST_DAY_NAME } from '../store.js';
import { planFor, nextWorkout, CARDIO, DEFAULT_SETS, DEFAULT_REPS, DEFAULT_REST_SECONDS } from '../program.js';
import { lastFor, lastNoteFor, summarize } from '../progress.js';
import { startTimer } from '../timer.js';
import { shareBackup, restoreFromFile } from '../backup.js';
import { laDay, laDate, laTime, cachedWeather, loadWeather, weatherHTML } from '../weather.js';
import { driveUrl, setDriveUrl, lastSync, pendingSync, validDriveUrl, syncToDrive, retryPendingSync, lastSyncError } from '../drivesync.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const niceDate = d => `${DAY[d.getDay()]} · ${MON[d.getMonth()]} ${d.getDate()}`;

const ui = { open: (() => { try { return sessionStorage.getItem('gym.open'); } catch (e) { return null; } })(), editing: null, expanded: new Set(), adding: false, notes: new Set(), reviewing: false, driveSetup: false, driveMsg: '' };
let root = null;
let clockTimer = null;

function makeExercise(name, sets, reps) {
  const n = sets || DEFAULT_SETS;
  return {
    id: uid(), name, reps: reps || DEFAULT_REPS, weight: '',
    sets: Array.from({ length: n }, () => ({ reps: null, weight: null, done: false })),
    done: false, skipped: false, doneAt: null,
  };
}

function makeCardio(item) {
  return {
    id: uid(), kind: 'cardio', name: item.name, work: item.work, rest: item.rest, note: item.note,
    reps: null, weight: '',
    sets: Array.from({ length: item.rounds }, () => ({ reps: null, weight: null, done: false })),
    done: false, skipped: false, doneAt: null,
  };
}

function makeSwim() {
  return { id: uid(), kind: 'swim', name: 'Swim', reps: null, weight: '',
    sets: [{ reps: null, weight: null, done: false }], done: false, skipped: false, doneAt: null };
}

// A session counts as started once the day's start button was tapped
// (or, for days saved before that button existed, once anything was logged).
function isStarted(sess) {
  return !!sess && (sess.started || sess.exercises.some(e => e.done || e.skipped || e.sets.some(x => x.done)));
}

// Today's started session, or null.
function todaySession() {
  const sess = getDB().sessions[dateKey()];
  return isStarted(sess) ? sess : null;
}

// Called by the big start button(s): creates today's workout from the weekly program.
// On cardio days `choice` is jumprope, run or swim, and only one can be picked per day.
function startSession(choice) {
  const now = today();
  const key = dateKey(now);
  const db = getDB();
  const plan = planFor(now);
  if (!plan) return null;
  if (!isStarted(db.sessions[key])) {
    if (plan.cardio) {
      const opt = CARDIO[choice];
      if (!opt) return null;
      db.sessions[key] = {
        date: key, split: `Cardio · ${opt.label}`, cardio: choice, finished: false,
        exercises: choice === 'swim' ? [makeSwim()] : opt.items.map(makeCardio),
      };
    } else {
      db.sessions[key] = {
        date: key, split: plan.split, finished: false,
        exercises: plan.exercises.map(e => makeExercise(e.name, e.sets, e.reps)),
      };
    }
  }
  db.sessions[key].started = true;
  save();
  return db.sessions[key];
}

function resizeSets(ex, n) {
  n = Math.max(1, Math.min(12, n));
  while (ex.sets.length < n) ex.sets.push({ reps: null, weight: null, done: false });
  ex.sets.length = n;
}

function lastText(last) {
  if (!last) return '<span class="last-none">—</span>';
  return last.top ? `${last.top}<small> lb</small>` : 'BW';
}

// Notes belong to the whole card for that day (not to a set) and stay when sets are finished.
function notesBtn(ex) {
  const has = !!(ex.notes && ex.notes.trim());
  return `<button type="button" class="notes-btn ${has ? 'has' : ''}" data-action="notes" data-id="${ex.id}">${ui.notes.has(ex.id) ? 'Close notes' : (has ? 'Notes •' : 'Notes')}</button>`;
}
function notesBlock(ex) {
  if (ui.notes.has(ex.id)) {
    return `<textarea class="notes-box" data-field="notes" data-id="${ex.id}" rows="3" placeholder="Notes for this exercise today">${esc(ex.notes || '')}</textarea>`;
  }
  return ''; // closed notes stay hidden
}

// The previous note for the same exercise follows it to later days, always visible.
const shortDate = key => { const [y, m, d] = key.split('-').map(Number); return `${DAY[new Date(y, m - 1, d).getDay()].slice(0, 3)}, ${MON[m - 1]} ${d}`; };
function prevNoteHTML(ex, todayKey, compact) {
  const n = lastNoteFor(ex.name, todayKey);
  if (!n) return '';
  return compact
    ? `<p class="prev-note compact">📝 ${esc(shortDate(n.date))}: ${esc(n.text)}</p>`
    : `<div class="prev-note"><span class="prev-note-label">Last note · ${esc(shortDate(n.date))}</span>${esc(n.text)}</div>`;
}

function rowHTML(ex, todayKey) {
  const last = lastFor(ex.name, todayKey);
  const expanded = ui.expanded.has(ex.id);
  const cls = ['row', ex.done && 'done', ex.skipped && 'skipped'].filter(Boolean).join(' ');
  const doneCount = ex.sets.filter(s => s.done).length;
  const allSets = doneCount === ex.sets.length;
  const activeIdx = allSets ? -1 : ex.sets.findIndex(s => !s.done);
  const wTxt = w => (w === '' || w === null || w === undefined) ? '—' : `${w} lb`;

  // Each set shows its own reps and weight: finished sets keep what was logged,
  // upcoming sets show what's in the boxes above (the active set's values).
  const setTiles = ex.sets.map((s, i) => {
    const reps = s.done ? (s.reps ?? ex.reps) : ex.reps;
    const weight = s.done ? (s.weight ?? ex.weight) : ex.weight;
    const state = s.done ? 'on' : (i === activeIdx && !ex.done ? 'active' : '');
    return `<div class="set-tile ${state}"><span class="bubble ${s.done ? 'on' : ''}">${i + 1}</span>
      <span class="set-vals"><b>${reps}</b> reps<br>${wTxt(weight)}</span></div>`;
  }).join('');

  const setControls = ex.done ? '' : `
    <div class="set-controls">
      ${doneCount ? `<button type="button" class="link" data-action="undo-set" data-id="${ex.id}">↶ Undo set</button>` : ''}
      <button type="button" class="finish-set" data-action="finish-set" data-id="${ex.id}" ${allSets ? 'disabled' : ''}>${allSets ? 'All sets done' : `Finish set ${doneCount + 1} of ${ex.sets.length}`}</button>
    </div>`;

  const perSet = expanded ? `<div class="sets-detail">${ex.sets.map((s, i) => `
      <div class="set-line">
        <span class="set-n">Set ${i + 1}</span>
        <label class="mini"><input inputmode="numeric" data-field="set-reps" data-id="${ex.id}" data-i="${i}" value="${s.reps ?? ''}" placeholder="${ex.reps}"><span>reps</span></label>
        <label class="mini"><input inputmode="decimal" data-field="set-weight" data-id="${ex.id}" data-i="${i}" value="${s.weight ?? ''}" placeholder="${ex.weight || '—'}"><span>lb</span></label>
      </div>`).join('')}</div>` : '';

  // Cards are collapsed to just the name until tapped; one card open at a time.
  if (!ex.skipped && ui.open !== ex.id) {
    return `<article class="${cls} collapsed">
      <button type="button" class="card-head" data-action="open" data-id="${ex.id}">
        <h3>${esc(ex.name)}</h3><span class="chev">${ex.notes && ex.notes.trim() ? '<span class="note-dot">📝</span>' : ''}${ex.done ? '✓' : '›'}</span>
      </button>${ex.done ? '' : prevNoteHTML(ex, todayKey, true)}</article>`;
  }

  if (ex.skipped) {
    return `<article class="${cls}"><div class="row-top"><h3>${esc(ex.name)}</h3>
      <button type="button" class="chip" data-action="unskip" data-id="${ex.id}">Skipped · undo</button></div></article>`;
  }

  if (ex.kind === 'swim') {
    return `
    <article class="${cls}">
      <div class="row-top"><button type="button" class="card-title" data-action="open" data-id="${ex.id}"><h3>Swim</h3></button>${notesBtn(ex)}</div>
      ${prevNoteHTML(ex, todayKey)}
      ${notesBlock(ex)}
      <p class="cardio-note">Swim at a steady pace for at least 30 minutes.</p>
      ${ex.done
        ? `<div class="row-actions"><button type="button" class="done-btn" data-action="done" data-id="${ex.id}">Undo</button></div>`
        : `<button type="button" class="start-btn swim-btn" data-action="done" data-id="${ex.id}">Completed</button>`}
    </article>`;
  }

  if (ex.kind === 'cardio') {
    const rounds = ex.sets.length;
    const tiles = ex.sets.map((st, i) => `<div class="set-tile ${st.done ? 'on' : (i === activeIdx && !ex.done ? 'active' : '')}"><span class="bubble ${st.done ? 'on' : ''}">${i + 1}</span></div>`).join('');
    const btn = ex.done ? '' : `
      <div class="set-controls">
        ${doneCount ? `<button type="button" class="link" data-action="undo-set" data-id="${ex.id}">↶ Undo round</button>` : ''}
        <button type="button" class="finish-set" data-action="finish-set" data-id="${ex.id}" ${allSets ? 'disabled' : ''}>${allSets ? 'All rounds done' : (rounds === 1 ? 'Finish' : `Finish round ${doneCount + 1} of ${rounds}`)}</button>
      </div>`;
    return `
    <article class="${cls}">
      <div class="row-top"><button type="button" class="card-title" data-action="open" data-id="${ex.id}"><h3>${esc(ex.name)}</h3></button>${notesBtn(ex)}</div>
      ${prevNoteHTML(ex, todayKey)}
      ${notesBlock(ex)}
      <p class="cardio-plan"><b>${rounds > 1 ? `${rounds} rounds` : '1 round'}</b> · ${esc(ex.work)}${ex.rest ? ` · ${ex.rest} s rest` : ''}</p>
      ${ex.note ? `<p class="cardio-note">${esc(ex.note)}</p>` : ''}
      ${rounds > 1 ? `<div class="set-tiles">${tiles}</div>` : ''}
      ${btn}
      <div class="row-actions">
        ${ex.done ? '' : `<button type="button" class="link" data-action="skip" data-id="${ex.id}">Skip</button>`}
        <button type="button" class="done-btn" data-action="done" data-id="${ex.id}">${ex.done ? 'Undo' : 'Done ✓'}</button>
      </div>
    </article>`;
  }

  const forSet = activeIdx >= 0 ? `<p class="for-set">Set ${activeIdx + 1}</p>` : '';
  const editor = ui.editing === ex.id ? `
    <div class="editor">
      <div class="stepper"><span>Sets</span>
        <button type="button" data-action="sets-" data-id="${ex.id}">−</button><b>${ex.sets.length}</b><button type="button" data-action="sets+" data-id="${ex.id}">+</button></div>
      <div class="stepper"><span>Reps</span>
        <button type="button" data-action="reps-" data-id="${ex.id}">−</button><b>${ex.reps}</b><button type="button" data-action="reps+" data-id="${ex.id}">+</button></div>
      <button type="button" class="link" data-action="edit" data-id="${ex.id}">Close</button>
    </div>` : '';
  const controls = ex.done ? '' : `
    ${forSet}
    <div class="row-mid">
      <button type="button" class="scheme" data-action="edit" data-id="${ex.id}">
        <span class="scheme-line"><b>${ex.sets.length}</b> sets</span>
        <span class="scheme-line"><b>${ex.reps}</b> reps</span>
      </button>
      <label class="weight"><input inputmode="decimal" data-field="weight" data-id="${ex.id}" value="${esc(ex.weight)}" placeholder="weight"><span>lb</span></label>
    </div>
    ${editor}`;

  return `
  <article class="${cls}">
    <div class="row-top">
      <button type="button" class="card-title" data-action="open" data-id="${ex.id}"><h3>${esc(ex.name)}</h3></button>
      <div class="top-right">${notesBtn(ex)}</div>
    </div>
    ${prevNoteHTML(ex, todayKey)}
    ${notesBlock(ex)}
    ${controls}
    <div class="set-tiles">${setTiles}</div>
    ${setControls}
    ${perSet}
    <div class="row-actions">
      <button type="button" class="link" data-action="expand" data-id="${ex.id}">${expanded ? 'Hide set edits ▴' : 'Edit sets ▾'}</button>
      ${ex.done ? '' : `<button type="button" class="link" data-action="skip" data-id="${ex.id}">Skip</button>`}
      <button type="button" class="done-btn" data-action="done" data-id="${ex.id}">${ex.done ? 'Undo' : 'Done ✓'}</button>
    </div>
  </article>`;
}

function summaryHTML(session) {
  if (session.cardio) {
    const done = session.exercises.filter(e => e.done).length;
    const total = session.exercises.length;
    return `
    <section class="summary tone-up">
      <h2>Cardio complete</h2>
      <p class="headline">${session.cardio === 'swim' ? 'Swam 30+ minutes.' : `${esc(CARDIO[session.cardio].label)}: ${done} of ${total} done.`}</p>
      ${session.cardio === 'swim' ? '' : `<ul>${session.exercises.map(e => `<li class="k-${e.done ? 'up' : 'skipped'}"><span class="k">${e.done ? '✓' : '–'}</span><b>${esc(e.name)}</b><span>${e.done ? `${e.sets.filter(x => x.done).length} of ${e.sets.length} round(s)` : 'Skipped'}</span></li>`).join('')}</ul>`}
      <button type="button" class="secondary" data-action="backup">Save backup again</button>
    </section>`;
  }
  const s = summarize(session);
  const icon = { up: '▲', same: '●', down: '▼', new: '★', skipped: '–' };
  return `
  <section class="summary tone-${s.tone}">
    <h2>Workout complete</h2>
    <p class="headline">${esc(s.headline)}</p>
    ${s.prevDate ? `<p class="vs">Compared with your last ${esc(session.split)} day (${s.prevDate})</p>` : ''}
    <ul>${s.lines.map(l => `<li class="k-${l.kind}"><span class="k">${icon[l.kind]}</span><b>${esc(l.name)}</b><span>${esc(l.text)}</span></li>`).join('')}</ul>
    <button type="button" class="secondary" data-action="backup">Save backup again</button>
  </section>`;
}

function driveHTML() {
  if (TEST_MODE) return '<p class="drive-line">Google Drive sync is off in test mode.</p>';
  const url = driveUrl();
  const when = lastSync() ? new Date(lastSync()).toLocaleString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
  const msg = ui.driveMsg ? `<p class="drive-msg">${esc(ui.driveMsg)}</p>` : '';
  if (ui.driveSetup) {
    return `<form class="add-form drive-form" data-form="drive">
      <p class="hint">Paste your Google Apps Script <b>Web app URL</b>. It's saved only on this phone.</p>
      <input name="url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(url)}" autocomplete="off" autocapitalize="off">
      <div class="add-btns">${url ? '<button type="button" class="link" data-action="drive-off">Turn off</button>' : ''}<button type="button" class="link" data-action="drive-cancel">Cancel</button><button type="submit" class="done-btn">Save</button></div>
    </form>${msg}`;
  }
  if (!url) return `<p class="drive-line">Google Drive sync: off · <button type="button" class="link inline" data-action="drive-setup">Set up</button></p>${msg}`;
  return `<p class="drive-line">Google Drive sync: <b class="on">on</b>${pendingSync() ? ' · waiting to send' : (when ? ` · last sent ${esc(when)}` : '')}
    · <button type="button" class="link inline" data-action="drive-sync">Send now</button> · <button type="button" class="link inline" data-action="drive-setup">Change</button></p>${msg}`;
}

function dataHTML() {
  return `
  <section class="data">
    <button type="button" class="link" data-action="backup">Save backup</button>
    <button type="button" class="link" data-action="reset-today">Reset today</button>
    <label class="link">Restore backup<input type="file" accept="application/json,.json" data-field="restore" hidden></label>
  </section>
  ${driveHTML()}
  <p class="app-version">App version ${esc(localStorage.getItem('gym.ver') || '?')}</p>`;
}

// Start screen: shown until the day's split button is tapped (once a day).
function startHTML(now, plan, completed) {
  const nx = plan ? null : nextWorkout(now);
  return `
    <section class="start">
      <p class="start-day">${laDay(now)}</p>
      <p class="start-date">${laDate(now)}</p>
      <p class="start-time" id="la-clock">${laTime(now)}</p>
      <div class="weather" id="weather">${weatherHTML(cachedWeather())}</div>
      ${completed
        ? `<button type="button" class="start-btn completed-btn" disabled>Completed</button>`
        : plan && plan.cardio
        ? `<p class="choose-label">Cardio day · pick one</p>
           <div class="cardio-choices">
             <button type="button" class="start-btn" data-action="start" data-choice="jumprope">Jump Rope</button>
             <button type="button" class="start-btn" data-action="start" data-choice="run">Run</button>
             <button type="button" class="start-btn" data-action="start" data-choice="swim">Swim</button>
           </div>`
        : plan
        ? `<button type="button" class="start-btn" data-action="start">${esc(plan.split)}</button>`
        : `<div class="rest"><p class="rest-title">Rest day</p>
             ${nx ? `<p class="next">Next: <b>${DAY[nx.date.getDay()]}</b> · ${esc(nx.plan.split)}</p>` : ''}</div>`}
    </section>`;
}

function testBanner() {
  return TEST_MODE ? `<p class="test-banner">TEST MODE · pretending it's ${TEST_DAY_NAME} · separate test data</p>` : '';
}

function render() {
  try { ui.open ? sessionStorage.setItem('gym.open', ui.open) : sessionStorage.removeItem('gym.open'); } catch (e) { /* ignore */ }
  const el = root;
  const now = today();
  const session = todaySession();
  clearInterval(clockTimer);

  // After "Completed Today's Workout": back to the start screen with a grayed-out Completed button.
  if (!session || session.closed) {
    el.innerHTML = testBanner() + startHTML(now, planFor(now), !!(session && session.closed)) + dataHTML();
    clockTimer = setInterval(() => {
      const c = document.getElementById('la-clock');
      if (c) c.textContent = laTime(new Date()); else clearInterval(clockTimer);
    }, 1000);
    loadWeather().then(w => {
      const box = document.getElementById('weather');
      if (box && w) box.innerHTML = weatherHTML(w);
    });
    return;
  }

  // Everything finished: the summary takes the whole screen, exercises hidden.
  if (session.finished && !ui.reviewing) {
    el.innerHTML = testBanner() + `
      <header class="page-head"><p class="date date-center">${niceDate(now)}</p><h1>${esc(session.split)}</h1></header>
      <div class="summary-screen">
        ${summaryHTML(session)}
        <button type="button" class="link back-link" data-action="review">← Back to exercises</button>
        <button type="button" class="start-btn close-day-btn" data-action="close-day">Completed Today's Workout</button>
      </div>`;
    return;
  }

  const active = session.exercises.filter(e => !e.done && !e.skipped);
  const finishedRows = session.exercises.filter(e => e.done || e.skipped)
    .sort((a, b) => (a.doneAt || 0) - (b.doneAt || 0));

  el.innerHTML = testBanner() + `
    <header class="page-head"><p class="date date-center">${niceDate(now)}</p><h1>${esc(session.split)}</h1></header>
    ${session.finished ? `<button type="button" class="secondary" data-action="review-done">View summary</button>` : ''}
    <section class="list">${[...active, ...finishedRows].map(e => rowHTML(e, session.date)).join('')}</section>
    ${ui.adding ? `
      <form class="add-form" data-form="add">
        <input name="name" placeholder="Exercise name" required autocomplete="off">
        <div class="add-nums">
          <label>Sets <input name="sets" inputmode="numeric" value="${DEFAULT_SETS}"></label>
          <label>Reps <input name="reps" inputmode="numeric" value="${DEFAULT_REPS}"></label>
        </div>
        <div class="add-btns"><button type="button" class="link" data-action="add-cancel">Cancel</button><button type="submit" class="done-btn">Add</button></div>
      </form>` : `<button type="button" class="add" data-action="add">+ Add exercise</button>`}
    ${dataHTML()}`;
}

function checkFinished(session) {
  const all = session.exercises.every(e => e.done || e.skipped);
  const any = session.exercises.some(e => e.done);
  const was = session.finished;
  session.finished = all && any;
  return session.finished && !was;
}

function onClick(e) {
  const b = e.target.closest('[data-action]');
  if (!b || !root.contains(b)) return;
  const action = b.dataset.action;
  if (action === 'start') {
    startSession(b.dataset.choice);
    window.scrollTo({ top: 0 });
    render();
    return;
  }
  const session = todaySession();
  const ex = session && session.exercises.find(x => x.id === b.dataset.id);
  let justFinished = false;

  switch (action) {
    case 'finish-set': {
      // Always checks off the next set in order, so a stray tap can't untick one.
      const next = ex.sets.find(s => !s.done);
      if (!next) return;
      // Lock in this set's reps and weight so later changes only affect upcoming sets.
      next.done = true;
      next.reps = ex.reps;
      next.weight = ex.weight === '' ? null : ex.weight;
      const rest = ex.rest ?? DEFAULT_REST_SECONDS;
      if (rest > 0) startTimer(rest);
      break;
    }
    case 'undo-set': {
      const last = [...ex.sets].reverse().find(s => s.done);
      if (!last) return;
      last.done = false;
      // Put that set's numbers back in the boxes so it can be redone.
      if (last.reps != null) ex.reps = last.reps;
      if (last.weight != null) ex.weight = last.weight;
      last.reps = null; last.weight = null;
      break;
    }
    case 'notes': {
      const opening = !ui.notes.has(ex.id);
      opening ? ui.notes.add(ex.id) : ui.notes.delete(ex.id);
      save(); render();
      if (opening) {
        const box = root.querySelector(`textarea[data-field=notes][data-id="${ex.id}"]`);
        if (box) { box.focus(); box.setSelectionRange(box.value.length, box.value.length); }
      }
      return;
    }
    case 'drive-setup': ui.driveSetup = true; ui.driveMsg = ''; break;
    case 'drive-cancel': ui.driveSetup = false; ui.driveMsg = ''; break;
    case 'drive-off': setDriveUrl(''); ui.driveSetup = false; ui.driveMsg = 'Google Drive sync turned off.'; break;
    case 'drive-sync':
      ui.driveMsg = 'Sending…'; render();
      syncToDrive(dateKey()).then(ok => { ui.driveMsg = ok ? 'Sent to Google Drive.' : (lastSyncError() === 'Wrong sync key' ? 'Drive refused this phone\u2019s key. If you switched phones, run resetKey in the script.' : 'Couldn\u2019t reach Google Drive. It will try again later.'); render(); });
      return;
    case 'review': ui.reviewing = true; break;
    case 'review-done': ui.reviewing = false; break;
    case 'close-day':
      session.closed = true; ui.reviewing = false; ui.open = null;
      save(); syncToDrive(session.date).then(() => render());
      break;
    case 'edit': ui.editing = ui.editing === ex.id ? null : ex.id; break;
    case 'open':
      ui.open = ui.open === ex.id ? null : ex.id;
      ui.editing = null;
      break;
    case 'sets-': resizeSets(ex, Math.max(ex.sets.filter(s => s.done).length, ex.sets.length - 1)); break;
    case 'sets+': resizeSets(ex, ex.sets.length + 1); break;
    case 'reps-': ex.reps = Math.max(1, ex.reps - 1); break;
    case 'reps+': ex.reps = Math.min(100, ex.reps + 1); break;
    case 'expand': ui.expanded.has(ex.id) ? ui.expanded.delete(ex.id) : ui.expanded.add(ex.id); break;
    case 'skip': ex.skipped = true; ex.doneAt = Date.now(); if (ui.open === ex.id) ui.open = null; justFinished = checkFinished(session); break;
    case 'unskip': ex.skipped = false; ex.doneAt = null; checkFinished(session); break;
    case 'done':
      if (ex.done) { ex.done = false; ex.doneAt = null; }
      else {
        if (!ex.sets.some(s => s.done)) ex.sets.forEach(s => {
          s.done = true; s.reps = s.reps ?? ex.reps; s.weight = s.weight ?? (ex.weight === '' ? null : ex.weight);
        });
        ex.done = true; ex.doneAt = Date.now();
        ui.expanded.delete(ex.id);
        if (ui.open === ex.id) ui.open = null;
        if (ui.editing === ex.id) ui.editing = null;
      }
      justFinished = checkFinished(session);
      break;
    case 'add': ui.adding = true; break;
    case 'add-cancel': ui.adding = false; break;
    case 'backup': shareBackup(); return;
    case 'reset-today': {
      if (!confirm('Clear everything logged today and start this workout over?')) return;
      delete getDB().sessions[dateKey()];
      ui.open = null; ui.editing = null; ui.expanded.clear(); ui.adding = false; ui.reviewing = false;
      save(); render();
      return;
    }
    default: return;
  }
  save();
  render();
  if (justFinished) {
    ui.reviewing = false; render();
    syncToDrive(session.date);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    shareBackup(); // share sheet with the backup file, straight from the tap
  }
  if (action === 'add') root.querySelector('.add-form input[name=name]')?.focus();
}

function onInput(e) {
  const t = e.target;
  const f = t.dataset.field;
  if (!f || f === 'restore') return;
  const session = todaySession();
  const ex = session && session.exercises.find(x => x.id === t.dataset.id);
  if (!ex) return;
  if (f === 'notes') { ex.notes = t.value; save(); return; }
  const v = t.value.replace(/[^0-9.]/g, '');
  if (f === 'weight') {
    ex.weight = v;
    // Update the upcoming set tiles live without redrawing (keeps the keyboard open).
    const card = t.closest('article');
    card && card.querySelectorAll('.set-tile:not(.on) .set-vals').forEach(el => {
      el.innerHTML = `<b>${ex.reps}</b> reps<br>${v === '' ? '—' : v + ' lb'}`;
    });
  }
  else if (f === 'set-weight') ex.sets[Number(t.dataset.i)].weight = v === '' ? null : v;
  else if (f === 'set-reps') ex.sets[Number(t.dataset.i)].reps = v === '' ? null : Number(v);
  save();
}

function onChange(e) {
  if (e.target.dataset.field === 'restore' && e.target.files[0]) {
    restoreFromFile(e.target.files[0], render);
    e.target.value = '';
  }
}

function onSubmit(e) {
  if (e.target.dataset.form === 'drive') {
    e.preventDefault();
    const url = String(new FormData(e.target).get('url') || '').trim();
    if (!validDriveUrl(url)) { ui.driveMsg = 'That doesn\u2019t look like an Apps Script Web app URL (it ends in /exec).'; render(); return; }
    setDriveUrl(url); ui.driveSetup = false; ui.driveMsg = 'Checking…'; render();
    syncToDrive(dateKey()).then(ok => { ui.driveMsg = ok ? 'Connected. Workouts will be sent to Google Drive.' : 'Saved, but couldn\u2019t reach it yet. Check the setup steps, then tap Send now.'; render(); });
    return;
  }
  if (e.target.dataset.form !== 'add') return;
  e.preventDefault();
  const fd = new FormData(e.target);
  const name = String(fd.get('name') || '').trim();
  if (!name) return;
  const session = todaySession();
  session.exercises.push(makeExercise(name, Number(fd.get('sets')) || DEFAULT_SETS, Number(fd.get('reps')) || DEFAULT_REPS));
  session.finished = false;
  ui.adding = false;
  save();
  render();
}

export default {
  id: 'workout',
  title: 'Workout',
  icon: '🏋️',
  render(el) {
    if (root !== el) {
      root = el;
      el.addEventListener('click', onClick);
      el.addEventListener('input', onInput);
      el.addEventListener('change', onChange);
      el.addEventListener('submit', onSubmit);
    }
    render();
  },
  onResume() { retryPendingSync().then(render); render(); },
};
