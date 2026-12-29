import { getDB, replaceDB, dateKey } from './store.js';

function backupFile() {
  const json = JSON.stringify({ ...getDB(), exportedAt: new Date().toISOString() }, null, 2);
  return new File([json], `gym-backup-${dateKey()}.json`, { type: 'application/json' });
}

// Must be called straight from a tap so iOS allows the share sheet.
export function shareBackup() {
  const file = backupFile();
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'Gym backup' }).catch(() => {});
    return;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

const nice = d => d.toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: 'long', day: 'numeric', year: 'numeric' });
const niceKey = k => { const [y, m, d] = k.split('-').map(Number); return nice(new Date(y, m - 1, d, 12)); };

// True if anything has been logged today on this device.
function hasDataToday() {
  const s = getDB().sessions[dateKey()];
  return !!s && s.exercises.some(e => e.done || e.skipped || e.sets.some(x => x.done));
}

export function restoreFromFile(file, onDone) {
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try {
      data = JSON.parse(reader.result);
      if (!data || !data.sessions) throw new Error('bad');
    } catch (e) {
      alert('That file isn\u2019t a gym backup.');
      return;
    }
    const days = Object.keys(data.sessions).sort();
    const lastWorkout = days.length ? niceKey(days[days.length - 1]) : null;
    const savedOn = data.exportedAt ? nice(new Date(data.exportedAt)) : lastWorkout;
    const detail = `${days.length} workout day(s)${lastWorkout ? `, last workout ${lastWorkout}` : ''}`;
    const today = nice(new Date());

    const msg = hasDataToday()
      ? `You already have data logged today (${today}). Restoring replaces everything on this device with the backup saved ${savedOn} (${detail}). Continue?`
      : `No data found for today (${today}). Would you like to restore data from ${savedOn}? (${detail})`;
    if (!confirm(msg)) return;
    delete data.exportedAt;
    replaceDB(data);
    onDone && onDone();
  };
  reader.readAsText(file);
}
