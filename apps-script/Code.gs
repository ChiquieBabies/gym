/**
 * Gym app → Google Drive sync.
 * Paste this into a new Apps Script project (script.google.com), then
 * Deploy → New deployment → Web app → Execute as: Me, Who has access: Anyone.
 * Copy the Web app URL into the Gym app (Workout page → bottom → Google Drive sync).
 *
 * Saves into a Drive folder named "Gym Backups":
 *   gym-session-YYYY-MM-DD.json  (that day's workout, replaced if sent again)
 *   gym-backup-latest.json       (your full history, replaced each time)
 */
const FOLDER_NAME = 'Gym Backups';

function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    if (!data || data.app !== 'gym' || !data.backup || !data.backup.sessions) {
      return json_({ ok: false, error: 'Not a gym app upload' });
    }
    const folder = getFolder_();
    if (data.date && data.session) {
      putFile_(folder, 'gym-session-' + data.date + '.json', JSON.stringify(data.session, null, 2));
    }
    putFile_(folder, 'gym-backup-latest.json', JSON.stringify(data.backup, null, 2));
    return json_({ ok: true, savedAt: new Date().toISOString() });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  }
}

function doGet() {
  return json_({ ok: true, message: 'Gym sync is set up. The app sends workouts here.' });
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
