// Body Stats page. Numbers come from Apple Health (where the Renpho app writes them)
// through an iPhone Shortcut that copies them to the clipboard; "Import from Health"
// reads the clipboard. Manual entry works too.
import { getDB, save } from '../store.js';

const TZ = 'America/Los_Angeles';
const FIELDS = [
  { key: 'weight', label: 'Weight', unit: 'lb', dp: 1 },
  { key: 'bodyFat', label: 'Body fat', unit: '%', dp: 1 },
  { key: 'bmi', label: 'BMI', unit: '', dp: 1 },
  { key: 'lean', label: 'Lean mass', unit: 'lb', dp: 1 },
];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const fmtDate = ms => new Date(ms).toLocaleString('en-US', { timeZone: TZ, month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

let root = null;
let ui = { manual: false, paste: false, msg: '' };

function stats() {
  const db = getDB();
  if (!Array.isArray(db.bodyStats)) db.bodyStats = [];
  return db.bodyStats;
}

// Reads text like:
//   Weight: 185.2 lb
//   Body Fat: 18.4%      (or 0.184)
//   BMI: 25.1
//   Lean: 151 lb         (kg is converted)
// Also accepts JSON with the same keys. Values Apple Health gives with units are fine.
export function parseHealthText(text) {
  const out = {};
  if (!text) return out;
  let obj = null;
  try { obj = JSON.parse(text); } catch (e) { /* not JSON */ }
  const pairs = obj && typeof obj === 'object'
    ? Object.entries(obj).map(([k, v]) => [k, String(v)])
    : text.split(/[\n;]+/).map(l => {
        const m = l.match(/^\s*([^:=]+?)\s*[:=]\s*(.+)$/);
        return m ? [m[1], m[2]] : null;
      }).filter(Boolean);
  for (const [rawKey, rawVal] of pairs) {
    const k = rawKey.toLowerCase().replace(/[^a-z]/g, '');
    const m = rawVal.replace(/,/g, '').match(/-?\d+(\.\d+)?/);
    if (!m) continue;
    let v = Number(m[0]);
    const isKg = /\bkg\b/i.test(rawVal);
    if (k.includes('fat')) { if (v > 0 && v <= 1 && !/%/.test(rawVal)) v *= 100; out.bodyFat = v; }
    else if (k.includes('bmi') || k.includes('massindex')) out.bmi = v;
    else if (k.includes('lean')) out.lean = isKg ? v * 2.20462 : v;
    else if (k.includes('weight') || k === 'bodymass' || k === 'mass') out.weight = isKg ? v * 2.20462 : v;
  }
  for (const f of FIELDS) if (out[f.key] != null) out[f.key] = Math.round(out[f.key] * 10) / 10;
  return out;
}

function addEntry(vals, source) {
  const has = FIELDS.some(f => vals[f.key] != null && !isNaN(vals[f.key]));
  if (!has) return false;
  stats().push({ id: uid(), at: Date.now(), source, ...vals });
  save();
  return true;
}

function changeHTML(cur, prev, key) {
  if (cur == null || prev == null) return '';
  const d = Math.round((cur - prev) * 10) / 10;
  if (d === 0) return '<span class="chg same">no change</span>';
  return `<span class="chg ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'} ${Math.abs(d)}</span>`;
}

function render() {
  const list = [...stats()].sort((a, b) => b.at - a.at);
  const [latest, prev] = list;

  const tiles = FIELDS.map(f => {
    const v = latest ? latest[f.key] : null;
    return `<div class="stat">
      <span class="stat-label">${f.label}</span>
      <span class="stat-val">${v != null ? v : '—'}<small>${v != null && f.unit ? ' ' + f.unit : ''}</small></span>
      ${latest && prev ? changeHTML(v, prev[f.key], f.key) : ''}
    </div>`;
  }).join('');

  const manual = ui.manual ? `
    <form class="add-form" data-form="manual">
      ${FIELDS.map(f => `<label class="mini-row">${f.label}<input name="${f.key}" inputmode="decimal" placeholder="${f.unit || '—'}"></label>`).join('')}
      <div class="add-btns"><button type="button" class="link" data-act="manual-cancel">Cancel</button><button type="submit" class="done-btn">Save</button></div>
    </form>` : '';

  const paste = ui.paste ? `
    <form class="add-form" data-form="paste">
      <p class="hint">Couldn't read the clipboard. Tap and hold in the box, choose Paste, then Import.</p>
      <textarea name="txt" rows="5" placeholder="Weight: 185.2 lb&#10;Body Fat: 18.4%&#10;BMI: 25.1&#10;Lean: 151 lb"></textarea>
      <div class="add-btns"><button type="button" class="link" data-act="paste-cancel">Cancel</button><button type="submit" class="done-btn">Import</button></div>
    </form>` : '';

  root.innerHTML = `
    <header class="page-head"><h1>Body Stats</h1>
      <p class="date">${latest ? `Latest: ${fmtDate(latest.at)}${prev ? ' · change vs previous' : ''}` : 'No measurements yet'}</p></header>
    <section class="stats-grid">${tiles}</section>
    ${ui.msg ? `<p class="msg">${esc(ui.msg)}</p>` : ''}
    <button type="button" class="start-btn import-btn" data-act="import">Import from Health</button>
    ${paste}
    ${ui.manual ? manual : `<button type="button" class="add" data-act="manual">+ Enter manually</button>`}
    ${list.length ? `<h2 class="sub">History</h2>
    <section class="history">${list.slice(0, 30).map(e => `
      <div class="hist-row">
        <div><b>${fmtDate(e.at)}</b><br><span class="muted">${FIELDS.filter(f => e[f.key] != null).map(f => `${f.label} ${e[f.key]}${f.unit ? ' ' + f.unit : ''}`).join(' · ')}</span></div>
        <button type="button" class="link" data-act="del" data-id="${e.id}">Delete</button>
      </div>`).join('')}</section>` : ''}`;
}

async function onClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b || !root.contains(b)) return;
  const act = b.dataset.act;
  ui.msg = '';
  if (act === 'import') {
    let text = '';
    try { text = await navigator.clipboard.readText(); } catch (err) { text = ''; }
    const vals = parseHealthText(text);
    if (addEntry(vals, 'health')) { ui.paste = false; ui.msg = 'Imported from Health.'; }
    else if (text) { ui.msg = 'The clipboard didn\u2019t have Health numbers. Run the Shortcut first, then tap Import.'; }
    else { ui.paste = true; }
  } else if (act === 'manual') ui.manual = true;
  else if (act === 'manual-cancel') ui.manual = false;
  else if (act === 'paste-cancel') ui.paste = false;
  else if (act === 'del') {
    if (!confirm('Delete this measurement?')) return;
    const db = getDB();
    db.bodyStats = stats().filter(x => x.id !== b.dataset.id);
    save();
  } else return;
  render();
}

function onSubmit(e) {
  const form = e.target.dataset.form;
  if (form !== 'manual' && form !== 'paste') return;
  e.preventDefault();
  const fd = new FormData(e.target);
  if (form === 'paste') {
    if (addEntry(parseHealthText(String(fd.get('txt') || '')), 'health')) { ui.paste = false; ui.msg = 'Imported from Health.'; }
    else ui.msg = 'No Health numbers found in that text.';
  } else {
    const vals = {};
    for (const f of FIELDS) {
      const v = String(fd.get(f.key) || '').trim();
      if (v !== '' && !isNaN(Number(v))) vals[f.key] = Number(v);
    }
    if (addEntry(vals, 'manual')) { ui.manual = false; ui.msg = 'Saved.'; }
    else ui.msg = 'Enter at least one number.';
  }
  render();
}

export default {
  id: 'bodystats',
  title: 'Body Stats',
  icon: '📊',
  render(el) {
    if (root !== el) {
      root = el;
      el.addEventListener('click', onClick);
      el.addEventListener('submit', onSubmit);
    }
    ui = { manual: false, paste: false, msg: '' };
    render();
  },
};
