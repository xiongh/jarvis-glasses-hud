# Universal App Framework implementation — December 9, 2026

Work started 2026-12-09 07:20 UTC (America/Chicago December 9).
Branch: codex/universal-app-framework-dec9.
Worktree: jarvis-hud-universal-framework. Base: 1027924.

Preserve Connect closure 3be957c, deployed source 95ebed3, Worker
83340bfa-c731-44dc-b745-dd3dee6a8ec0. Preserve HUD artifact
c94f016975e8e9513cecf81fc24b0216a21ca386 and its existing Auth/Google grants.
No new provider account, OAuth scope, secret, external write, production or paid
service is authorized. Drive/Sheets remain unavailable until their gates and
the owner's explicit restriction/reactivation boundary are resolved.

## Stage 1 checkpoint

- Closed, bounded provider-neutral visual JSON contract for 11 content families
  covering all 14 requirements with shared lifecycle/navigation/loading.
- Renderer registry enforces a common mount/update/refresh/dispose interface and
  checks existing authorization before and after async mount.
- Explicit Connect presentation adapter leaves its completed public API intact;
  tool previews are labelled partial instead of inventing complete content.
- Gmail/Outlook, Docs/Notion, contacts/tasks/messages/files adapters have synthetic
  tests. Provider IDs are not copied; only approved opaque selections may pass.
- Existing application runtime is unchanged at this checkpoint. Contract and
  adapter code is not counted as a deployed complete viewer yet.
- Focused 6/6; full HUD unit regressions 143/143, no skips/failures.
- Not deployed. Next: session-scoped shell, cancellation, focus/scroll interface,
  resource policy and Google protected-state cleanup; then shared viewers.

## Recovery

Each stage has its own local commit. Until protected staging CI passes, do not
deploy or re-enable paused launchers. Original worktrees and unrelated untracked
files are preserved. No Connect/Auth Worker deployment has been made.

## Stage 2 checkpoint

- Added bounded session Scope, cancellation/deduplication/timeouts, isolated scroll
  positions, invalidation/disposal hooks and a shared viewer shell/state machine.
- HTML resource policy uses inert parsing plus a fresh DOM allowlist; CSSOM values
  are copied only from a resource-free value grammar. Links have no destination;
  scripts/forms/foreign namespaces and remote images cannot execute/load.
- Existing JSON Google command reads accept optional AbortSignal. Authentication,
  credential issuance, scopes and server authorization remain unchanged.
- LOCK invalidates pending viewer requests, clears every Google presentation model
  and DOM, disposes content, stops embedded playback and prevents late responses
  from restoring previous-session content. New unlock requires a fresh read.
- Added lifecycle/security units and actual browser tests at 600x600/480x480.
  Existing Google browser now executes LOCK/unlock cleanup against the real HUD.
- 146 HUD unit tests passed; universal shell and five enabled Google app browser
  tests passed. Browser runtime uses the installed Chromium-1248 via the existing
  supported executable override; no test skipped or application dependency changed.
- Global CSP is not enabled blindly: existing YouTube/player and relay scripts need
  a compatibility-tested policy. The new HTML path already forbids remote resource
  construction. CSP compatibility remains a release gate before final acceptance.
- Binary/document transport cancellation and aggregate limits continue in Stage 4.
  No component is yet claimed fully complete/deployed. No staging deployment yet.

## Stage 3 checkpoint

- One renderer registry now implements rich email, document blocks, Calendar,
  contacts, tasks and messages. Existing Google details/email/calendar and Slack
  messages mount these renderers through their existing authorized transports.
- Native app containers and controls remain; shared renderers reuse existing CSS
  classes. Calendar layout/timezone/AM-PM algorithms are reused, not rewritten.
- Word parsing remains intact behind its existing format-specific reader; binary
  document integration follows Stage 4. No fidelity reduction is claimed.
- Browser reuse tests execute 13 provider-shaped models (Gmail/Outlook, Docs/Notion,
  Google/Microsoft contacts, three task providers, Slack/Teams, two calendars) at
  600x600 and 480x480 through the SAME registered renderers, with visible content
  and disposal assertions. No new provider connection or external request.
- 146 HUD unit tests pass; universal, five-app Google, Slack and Office browser
  regressions pass. Publication scan covers 37 assets. No deployment yet.
- Initial Gmail fixture exposed an adapter mismatch: legacy image blocks lacked
  the new explicit alt/resource field. Fixed the adapter without weakening the
  resource policy or browser assertions.
- Provider previews remain labelled partial. Complete provider pagination,
  attachment loading and final content traversal/resource gates remain Stages 4-6;
  no renderer is marked fully COMPLETE on the basis of short fixture success.

## Stage 4 checkpoint

- Owner explicitly chose KEEP DRIVE AND SHEETS LAUNCHERS DISABLED. This overrides
  conditional reactivation: neither tile may be enabled by this implementation.
  Their framework paths are exercised through synthetic/authorized test adapters.
- Shared file/folder renderer handles provider-shaped metadata and opaque
  selection callbacks; bounded owner-scoped history/breadcrumb and Back APIs.
- Shared image renderer validates signatures/dimensions/pixels before decoding,
  supports bounded zoom, revokes Blob URLs and removes image resources on disposal.
- Common media capability adapter wraps the existing YouTube controller without
  replacing it; the registry also accepts a synthetic media provider. Unsupported
  controls are disabled; close/LOCK stops playback. No Spotify or DRM changes.
- Delivery validates exact ranges, MIME, content signatures, aggregate byte/request
  budgets, bounded LRU cache and owner scope before/after each async read. Existing
  device binary transport now accepts AbortSignal and validates streamed length,
  actual Content-Range offsets and totals through one bounded client implementation.
- Office preflight verifies actual decompressed stream byte counts against central
  directory declarations, expanded-size/entry/path limits and time cancellation.
  Malicious size metadata cannot turn a small ZIP into an unbounded parser input.
- Actual shared DOCX rendering, PNG/JPEG/WEBP decoding, three provider-shaped folder
  lists and media cleanup exercised at both display sizes. DS deflate-raw support
  is verified in current Chromium; glasses compatibility remains owner acceptance.
- 150 unit tests; shared-viewer, enabled Google, Slack and existing Office browser
  tests pass. Publication audit 38 assets passes. No deployment yet.
- Next: shared PDF and spreadsheet registration, bounded continuation engine,
  meaningful large-file/grid tests, then full release/security/compatibility gates.
