/* MrSEO.pk → Google Drive. Runs in the owner's Google account and lets the website
   add class recordings to ONE folder. The website must send the secret below. */
var SECRET = '__SECRET__';
var FOLDER_ID = '__FOLDER_ID__';

function doPost(e) {
  var out;
  try {
    var b = JSON.parse(e.postData.contents);
    if (b.secret !== SECRET) throw new Error('Not allowed');
    if (b.action === 'ping') out = ping();
    else if (b.action === 'start') out = start(b.name, b.mime);
    else if (b.action === 'finish') out = finish(b.fileId);
    else throw new Error('Unknown action');
    out.ok = true;
  } catch (err) {
    out = { ok: false, error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function ping() {
  return { folder: DriveApp.getFolderById(FOLDER_ID).getName(), freeBytes: DriveApp.getStorageLimit() - DriveApp.getStorageUsed() };
}

// Opens a resumable upload that can only create this one file.
function start(name, mime) {
  var r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id', {
    method: 'post',
    contentType: 'application/json; charset=UTF-8',
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': mime },
    payload: JSON.stringify({ name: name, parents: [FOLDER_ID], copyRequiresWriterPermission: true }),
    muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) throw new Error('Drive ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
  var h = r.getHeaders();
  return { uploadUrl: h.Location || h.location };
}

// Lets the website's player show the finished video (view only). Only files in the folder.
function finish(fileId) {
  var file = DriveApp.getFileById(fileId), parents = file.getParents(), inside = false;
  while (parents.hasNext()) if (parents.next().getId() === FOLDER_ID) inside = true;
  if (!inside) throw new Error('File is not in the recordings folder');
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { url: 'https://drive.google.com/file/d/' + fileId + '/view', size: file.getSize() };
}

// Run this once in the editor to grant permission.
function authorize() {
  Logger.log(ping());
  UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/about?fields=user', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  Logger.log('Ready');
}
