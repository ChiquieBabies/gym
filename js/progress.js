// Progress logic: compares a workout with the last time the same split was done.
// Rule: heavier top weight = stronger; same top weight with more reps at it = stronger;
// same weight and reps = on track; anything less = down.
import { getDB } from './store.js';

const num = v => (v === '' || v === null || v === undefined || isNaN(Number(v))) ? 0 : Number(v);
const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

export function effectiveSets(ex) {
  return ex.sets.map(s => ({
    reps: s.reps ?? ex.reps,
    weight: s.weight ?? ex.weight,
    done: s.done,
  }));
}

export function stats(ex) {
  if (!ex.done || ex.skipped) return null;
  const done = effectiveSets(ex).filter(s => s.done);
  if (!done.length) return null;
  const top = Math.max(...done.map(s => num(s.weight)));
  const repsAtTop = done.filter(s => num(s.weight) === top).reduce((a, s) => a + num(s.reps), 0);
  return { top, repsAtTop, setsDone: done.length };
}

export function compare(today, prev) {
  if (!prev) return 'new';
  if (today.top > prev.top) return 'up';
  if (today.top < prev.top) return 'down';
  if (today.repsAtTop > prev.repsAtTop) return 'up';
  if (today.repsAtTop < prev.repsAtTop) return 'down';
  return 'same';
}

function pastSessions(beforeKey) {
  return Object.values(getDB().sessions)
    .filter(s => s.date < beforeKey)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

// Last time this exercise was done (any day), for the reminder on the right of each row.
export function lastFor(name, beforeKey) {
  for (const s of pastSessions(beforeKey)) {
    const ex = s.exercises.find(e => same(e.name, name));
    const st = ex && stats(ex);
    if (st) return { ...st, date: s.date };
  }
  return null;
}

// The most recent note written on this exercise on an earlier day.
export function lastNoteFor(name, beforeKey) {
  for (const s of pastSessions(beforeKey)) {
    const ex = s.exercises.find(e => same(e.name, name) && e.notes && e.notes.trim());
    if (ex) return { text: ex.notes.trim(), date: s.date };
  }
  return null;
}

// Most recent earlier session of the same split with at least one completed exercise.
export function previousSession(split, beforeKey) {
  return pastSessions(beforeKey).find(s => s.split === split && s.exercises.some(e => stats(e))) || null;
}

const lb = w => (w ? `${w} lb` : 'bodyweight');

export function summarize(session) {
  const prev = previousSession(session.split, session.date);
  const lines = [];
  const count = { up: 0, same: 0, down: 0, new: 0, skipped: 0 };

  for (const ex of session.exercises) {
    if (ex.skipped) {
      count.skipped++;
      lines.push({ name: ex.name, kind: 'skipped', text: 'Skipped' });
      continue;
    }
    const t = stats(ex);
    if (!t) continue;
    const pEx = prev && prev.exercises.find(e => same(e.name, ex.name));
    const p = pEx && stats(pEx);
    const kind = compare(t, p);
    count[kind]++;
    let text;
    if (kind === 'new') text = `First time · baseline set at ${lb(t.top)}, ${t.repsAtTop} reps`;
    else if (t.top !== p.top) text = `${lb(p.top)} → ${lb(t.top)}`;
    else if (t.repsAtTop !== p.repsAtTop) text = `${lb(t.top)} · ${p.repsAtTop} → ${t.repsAtTop} reps`;
    else text = `${lb(t.top)} · ${t.repsAtTop} reps, same as last time`;
    lines.push({ name: ex.name, kind, text });
  }

  let headline, tone;
  if (!prev || (count.up + count.same + count.down === 0)) { headline = `First ${session.split} day logged. Baseline set.`; tone = 'new'; }
  else if (count.up > 0 && count.down === 0) { headline = 'Getting stronger. You moved up from last time.'; tone = 'up'; }
  else if (count.up === 0 && count.down === 0) { headline = 'On track. Same numbers as last time.'; tone = 'same'; }
  else if (count.up > 0) { headline = 'Mixed day. Some lifts up, some down.'; tone = 'mixed'; }
  else { headline = 'Down from last time on some lifts.'; tone = 'down'; }

  return { prevDate: prev ? prev.date : null, headline, tone, lines, count };
}
