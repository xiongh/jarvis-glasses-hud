# Google Apps phase checkpoint — 2026-12-03

## Staging recovery point

The last full viewer release before this availability gate is HUD commit
`2721fdb3d1e4cdd46be06c341aea076325f88328` with isolated Connected Apps
Worker version `2b93cab6-38ab-4b5d-b616-b93b1c6e7d19`.

This checkpoint only pauses the Drive and Sheets launcher tiles. It does not
delete or alter their read-only Google grants, device approval, pairing,
selection context, Workers, document endpoints, or viewer code. Re-enable by
changing the two `MEDIA_APPS` records in `app.js` from `experience: 'status'`
to `experience: 'google-app'` after a separately tested viewer release.

## Deferred work

- Drive PDF: verify real approved-device Drive Range responses and PDF.js
  transport end-to-end; retain bounded memory/range constraints.
- Sheets: complete continuous, virtualized row/column retrieval beyond the
  current bounded windows.
- Gmail: resolve selected-message transient provider failures and evaluate a
  separately reviewed CID/remote-image delivery path. Current rich HTML uses
  safe image placeholders.

## Preserved available apps

Gmail, Calendar, Contacts, Docs, and Tasks remain available. Authentication,
Face ID, manual LOCK, phone approval, relay authorization, account isolation,
and OAuth scopes are unchanged.
