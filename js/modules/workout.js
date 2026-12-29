import { getDB, save, dateKey } from '../store.js';
import { planFor, nextWorkout, DEFAULT_SETS, DEFAULT_REPS, DEFAULT_REST_SECONDS } from '../program.js';
import { lastFor, summarize } from '../progress.js';
import { startTimer } from '../timer.js';
import { shareBackup, restoreFromFile } from '../backup.js';

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const niceDate = d => `${DAY[d.getDay()]} · ${MON[d.getMonth()]} ${d.getDate()}`;

const ui = { open: null, editing: null, expanded: new Set(), adding: false };
let root = null;

function makeExercise(name, sets, reps) {
  const n = sets || DEFAULT_SETS;
  return {
    id: uid(), name, reps: reps || DEFAULT_REPS, weight: '',
    sets: Array.from({ length: n }, () => ({ reps: null, weight: null, done: false })),
    done: false, skipped: false, doneAt: null,
  };
}

// Today's session, created from the weekly program the first time it's opened.
function todaySession() {
  const now = new Date();
  const key = dateKey(now);
  const db = getDB();
  if (!db.sessions[key]) {
    const plan = planFor(now);
    if (!plan) return null;
    db.sessions[key] = {
      date: key, split: plan.split, finished: false,
      exercises: plan.exercises.map(e => makeExercise(e.name, e.sets, e.reps)),
    };
    save();
  }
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

function rowHTML(ex, todayKey) {
  const last = lastFor(ex.name, todayKey);
  const expanded = ui.expanded.has(ex.id);
  const editing = ui.editing === ex.id;
  const cls = ['row', ex.done && 'done', ex.skipped && 'skipped'].filter(Boolean).join(' ');
  const bubbles = ex.sets.map((s, i) =>
    `<span class="bubble ${s.done ? 'on' : ''}" aria-label="Set ${i + 1}${s.done ? ' done' : ''}">${i + 1}</span>`).join('');
  const doneCount = ex.sets.filter(s => s.done).length;
  const allSets = doneCount === ex.sets.length;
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
        <span class="bubble sm ${s.done ? 'on' : ''}">✓</span>
      </div>`).join('')}</div>` : '';

  const editor = editing ? `
    <div class="editor">
      <div class="stepper"><span>Sets</span>
        <button type="button" data-action="sets-" data-id="${ex.id}">−</button><b>${ex.sets.length}</b><button type="button" data-action="sets+" data-id="${ex.id}">+</button></div>
      <div class="stepper"><span>Reps</span>
        <button type="button" data-action="reps-" data-id="${ex.id}">−</button><b>${ex.reps}</b><button type="button" data-action="reps+" data-id="${ex.id}">+</button></div>
      <button type="button" class="link" data-action="edit" data-id="${ex.id}">Close</button>
    </div>` : '';

  // Cards are collapsed to just the name until tapped; one card open at a time.
  if (!ex.skipped && ui.open !== ex.id) {
    return `<article class="${cls} collapsed">
      <button type="button" class="card-head" data-action="open" data-id="${ex.id}">
        <h3>${esc(ex.name)}</h3><span class="chev">${ex.done ? '✓' : '›'}</span>
      </button></article>`;
  }

  if (ex.skipped) {
    return `<article class="${cls}"><div class="row-top"><h3>${esc(ex.name)}</h3>
      <button type="button" class="chip" data-action="unskip" data-id="${ex.id}">Skipped · undo</button></div></article>`;
  }

  return `
  <article class="${cls}">
    <div class="row-top">
      <button type="button" class="card-title" data-action="open" data-id="${ex.id}"><h3>${esc(ex.name)}</h3></button>
      <div class="last" title="Last time"><span class="last-label">Last</span><span class="last-val">${lastText(last)}</span></div>
    </div>
    <div class="row-mid">
      <button type="button" class="scheme" data-action="edit" data-id="${ex.id}">${ex.sets.length} × ${ex.reps}</button>
      <label class="weight"><input inputmode="decimal" data-field="weight" data-id="${ex.id}" value="${esc(ex.weight)}" placeholder="weight"><span>lb</span></label>
    </div>
    ${editor}
    <div class="bubbles">${bubbles}</div>
    ${setControls}
    ${perSet}
    <div class="row-actions">
      <button type="button" class="link" data-action="expand" data-id="${ex.id}">${expanded ? 'Hide sets ▴' : 'Each set ▾'}</button>
      ${ex.done ? '' : `<button type="button" class="link" data-action="skip" data-id="${ex.id}">Skip</button>`}
      <button type="button" class="done-btn" data-action="done" data-id="${ex.id}">${ex.done ? 'Undo' : 'Done ✓'}</button>
    </div>
  </article>`;
}

function summaryHTML(session) {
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

function dataHTML() {
  return `
  <section class="data">
    <button type="button" class="link" data-action="backup">Save backup</button>
    <button type="button" class="link" data-action="reset-today">Reset today</button>
    <label class="link">Restore backup<input type="file" accept="application/json,.json" data-field="restore" hidden></label>
  </section>`;
}

function render() {
  const el = root;
  const now = new Date();
  const session = todaySession();

  if (!session) {
    const nx = nextWorkout(now);
    el.innerHTML = `
      <header class="page-head"><p class="date">${niceDate(now)}</p><h1>Rest day</h1></header>
      <section class="rest">
        <p>Recover today.</p>
        ${nx ? `<p class="next">Next: <b>${DAY[nx.date.getDay()]}</b> · ${esc(nx.plan.split)}</p>` : ''}
      </section>${dataHTML()}`;
    return;
  }

  const active = session.exercises.filter(e => !e.done && !e.skipped);
  const finishedRows = session.exercises.filter(e => e.done || e.skipped)
    .sort((a, b) => (a.doneAt || 0) - (b.doneAt || 0));

  el.innerHTML = `
    <header class="page-head"><p class="date">${niceDate(now)}</p><h1>${esc(session.split)}</h1></header>
    ${session.finished ? summaryHTML(session) : ''}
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
  const session = todaySession();
  const ex = session && session.exercises.find(x => x.id === b.dataset.id);
  let justFinished = false;

  switch (action) {
    case 'finish-set': {
      // Always checks off the next set in order, so a stray tap can't untick one.
      const next = ex.sets.find(s => !s.done);
      if (!next) return;
      next.done = true;
      startTimer(DEFAULT_REST_SECONDS);
      break;
    }
    case 'undo-set': {
      const last = [...ex.sets].reverse().find(s => s.done);
      if (!last) return;
      last.done = false;
      break;
    }
    case 'open':
      ui.open = ui.open === ex.id ? null : ex.id;
      ui.editing = null;
      break;
    case 'edit': ui.editing = ui.editing === ex.id ? null : ex.id; break;
    case 'sets-': resizeSets(ex, ex.sets.length - 1); break;
    case 'sets+': resizeSets(ex, ex.sets.length + 1); break;
    case 'reps-': ex.reps = Math.max(1, ex.reps - 1); break;
    case 'reps+': ex.reps = Math.min(100, ex.reps + 1); break;
    case 'expand': ui.expanded.has(ex.id) ? ui.expanded.delete(ex.id) : ui.expanded.add(ex.id); break;
    case 'skip': ex.skipped = true; ex.doneAt = Date.now(); if (ui.open === ex.id) ui.open = null; justFinished = checkFinished(session); break;
    case 'unskip': ex.skipped = false; ex.doneAt = null; checkFinished(session); break;
    case 'done':
      if (ex.done) { ex.done = false; ex.doneAt = null; }
      else {
        if (!ex.sets.some(s => s.done)) ex.sets.forEach(s => { s.done = true; });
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
      ui.open = null; ui.editing = null; ui.expanded.clear(); ui.adding = false;
      save(); render();
      return;
    }
    default: return;
  }
  save();
  render();
  if (justFinished) {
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
  const v = t.value.replace(/[^0-9.]/g, '');
  if (f === 'weight') ex.weight = v;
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
  onResume() { render(); },
};
