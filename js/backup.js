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

export function restoreFromFile(file, onDone) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const data = JSON.parse(reader.result);
      if (!data.sessions) throw new Error('bad');
      const n = Object.keys(data.sessions).length;
      if (!confirm(`Restore ${n} saved workout day(s) from this backup? This replaces the history on this device.`)) return;
      delete data.exportedAt;
      replaceDB(data);
      onDone && onDone();
    } catch (e) {
      alert('That file isn\u2019t a gym backup.');
    }
  };
  reader.readAsText(file);
}
