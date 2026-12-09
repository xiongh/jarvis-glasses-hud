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
