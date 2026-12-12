# Class recordings → Google Drive

`Code.gs` is an Apps Script web app in the folder owner's Google account (execute as: me, access: anyone,
protected by a secret). The website opens an upload through it, streams the recording to Drive during the class,
then adds an unpublished entry to Recorded classes.

Setup: fill `__SECRET__` and `__FOLDER_ID__`, add the Drive API service, run `authorize`, deploy as a web app.
Put the URL and secret in `/etc/mrseo/mrseo.env` as `DRIVE_BRIDGE_URL` and `DRIVE_BRIDGE_SECRET`, then restart `mrseo`.
