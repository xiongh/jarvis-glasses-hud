# Universal App Framework — physical acceptance pending

Staging: https://jarvis-hud-staging.hlao-xiong.workers.dev/
Expected build: f25d03792f4b (full f25d03792f4bcc485488012b4a2700c3bacbee6c).
No owner physical result is recorded for this release.

1. Use CHECK UPDATES / RELOAD LATEST and verify buildf25d03792f4b. Use the normal
   phone-approved unlock. No new pairing, Google login or code should be required.
2. Gmail: open personal and HTML newsletter messages. Verify sender, subject,
   formatting, tables and safe [Image] placeholders. Focus the reader; scroll with
   Up/Down, exit focus and reach Back/Refresh/Main Menu. For a long message, use
   MORE CONTENT and PREVIOUS CONTENT and verify later text/backward restoration.
3. Calendar: verify hourly AM/PM timeline, day controls, overlapping/all-day events,
   event and task selection/details, Back and scrolling. Compare today's times
   with the phone; no timezone setting was changed.
4. Contacts, Docs/Word, Tasks: open a real item in each. Verify actual details,
   document headings/lists/tables, long-document continuation, readable content,
   focus exit, Refresh and Back. Unsupported images must not load external sites.
5. Slack: verify channels/history, transparent reader, scroll/Refresh/Back to
   Channels/Media/Main Menu. Verify YouTube and Weather still work unchanged.
6. Start a read then manually LOCK; protected content must disappear immediately.
   Unlock normally: old details must not reappear until a fresh authorized read.
   Phone logout must lock/clear glasses. Refresh/reopen phone and glasses while
   valid and verify existing session restoration; expired/revoked sessions must
   fail closed. Do not send content, codes, cookies or credentials in reports.
7. Confirm Drive and Sheets remain TEMPORARILY UNAVAILABLE. Do NOT re-enable them.
   Their PDF/range/grid1000-row suites passed automatically; direct hardware tests
   remain deferred until the owner separately approves access to those launchers.

Report app, action, visible diagnostic code, build and approximate time for any
failure; do not include private email/document content. Physical acceptance is
not inferred from CI or the passive locked-screen staging browser test.
