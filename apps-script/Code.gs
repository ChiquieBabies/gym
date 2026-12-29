/**
 * Gym app → Google Drive sync.
 * Paste this into a new Apps Script project (script.google.com), then
 * Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone.
 * Copy the Web app URL into the Gym app (Workout page → bottom → Google Drive sync).
 *
 * Saves into a Drive folder named "Gym Backups":
 *   gym-session-YYYY-MM-DD.json  that day's workout (replaced if sent again that day)
 *   gym-backup-YYYY-MM-DD.json   your full history as of that day (one per day, kept)
 *   gym-backup-latest.json       your full history, newest copy
 *
 * Security: the first upload locks this script to your phone's private sync key.
 * After that, uploads without that key are refused, even from someone who has the URL.
 * This script only writes to the Gym Backups folder and never sends any file back.
 * New phone? Open this project, pick "resetKey" in the toolbar and click Run.
 * The next upload from the new phone locks it again.
 */
const FOLDER_NAME = 'Gym Backups';

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    if (!data || data.app !== 'gym' || !data.backup || !data.backup.sessions) {
      return json_({ ok: false, error: 'Not a gym app upload' });
    }
    const key = String(data.key || '');
    if (key.length < 32) return json_({ ok: false, error: 'Missing sync key' });
    const props = PropertiesService.getScriptProperties();
    const saved = props.getProperty('SYNC_KEY');
    if (!saved) props.setProperty('SYNC_KEY', key);            // first upload locks the key
    else if (saved !== key) return json_({ ok: false, error: 'Wrong sync key' });

    const folder = getFolder_();
    const day = /^\d{4}-\d{2}-\d{2}$/.test(data.date || '') ? data.date : Utilities.formatDate(new Date(), 'America/Los_Angeles', 'yyyy-MM-dd');
    const backup = JSON.stringify(data.backup, null, 2);
    if (data.session) putFile_(folder, 'gym-session-' + day + '.json', JSON.stringify(data.session, null, 2));
    putFile_(folder, 'gym-backup-' + day + '.json', backup);
    putFile_(folder, 'gym-backup-latest.json', backup);
    return json_({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function doGet() {
  return json_({ ok: true, message: 'Gym sync is set up.' });
}

// Run this from the editor if you switch phones.
function resetKey() {
  PropertiesService.getScriptProperties().deleteProperty('SYNC_KEY');
}

function getFolder_() {
  const it = DriveApp.getFoldersByName(FOLDER_NAME);
  return it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
}

function putFile_(folder, name, text) {
  const it = folder.getFilesByName(name);
  if (it.hasNext()) it.next().setContent(text);
  else folder.createFile(name, text, 'application/json');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
