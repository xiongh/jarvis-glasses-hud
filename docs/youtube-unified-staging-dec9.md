# YouTube unified staging integration — December 9, 2026

Separate Application Integration Roadmap milestone. Connect, Universal App
Framework and Phase12 remain COMPLETE — OWNER VERIFIED; they are not reopened.
YouTube integration: implemented/automated-tested; staging deployment and physical
acceptance pending at this checkpoint. Earlier scope blocker was resolved by the
owner's explicit approval of ONLY youtube.readonly in the existing staging flow.

## Implementation

- Reviewed YouTube connector/tool definitions: subscriptions, channel videos,
  public/popular videos, search, selected-video metadata. All read-only.
- One generic Settings/account page, independent ON/OFF, existing Google OAuth
  callback and trusted phone parent session; no additional Hub/glasses login.
- Existing Google OAuth/renewal implementation reused with a domain-separated,
  owner-bound supplemental YouTube grant in new isolated table. This deliberately
  prevents selecting another YouTube/Brand account or denied consent from
  replacing Gmail/Calendar/other existing tokens. No credential transfer between
  Workers, new authentication mechanism, secret provisioning or client change.
- Exact additional requested scope https://www.googleapis.com/auth/youtube.readonly,
  include_granted_scopes=true; unrelated app grants/preferences unchanged.
- Reusing a prior supplemental refresh token after an OAuth response omits a new
  one requires a matching verified YouTube channel identity. Account label shown
  only when the authorized API supplies it. Tokens/private channel references
  stay server-side; validated public video IDs are delivered only for embedding.
- Individual Log Out blocks only YouTube at shared policy; saved visibility stays.
  Shared provider-wide revoke requires names of ALL affected applications; old
  provider-wide interface cannot silently revoke YouTube. No YouTube writes.
- GoogleApplications private RPC validates existing approved device/parent and
  shared entitlement before/after provider calls. No public provider proxy route.
- Connect execution engine/GLM tool discovery reuse same policy; encrypted
  selections bind owner/device/revision and reject OFF, logout and stale results.
- New staging HUD uses registry menu and shared UAF media viewer wrapping existing
  official YouTube controller. It bypasses neither policy nor phone authorization.
  Legacy client/session restoration is not invoked in this staging mode, even if
  a previous non-staging credential is saved. Production/default legacy path is
  unchanged; existing non-staging YouTube Worker is not modified or redeployed.
- OFF/LOCK/Back dispose pending and active players. Delayed API initialization
  cannot start playback after OFF. All existing media controls remain supported.
- Removed redundant main Hub Other Services cards. Verified its only actionable
  Weather location link remains on Weather's account page. Existing authorization,
  OAuth callbacks and hidden compatibility handlers retained. Settings is the
  main management entry; unavailable placeholders never had working setup links.

## Resource/security limits and compatibility

Up to15 results per request; opaque bounded cursors/selections; streaming provider
responses capped128KiB; identity response16KiB; provider timeouts5–10s. Exact HTTPS
API host/path/operation allowlist, no caller URLs, no credential forwarding,
manual redirects rejected. Workerd initially rejected redirect:error under the
existing compatibility date; manual+reject preserves both compatibility/security.
No compatibility-date downgrade or dependency change. Search additionally capped
20 calls/owner/day; existing framework hard quotas remain. No paid services.

## Test evidence

Connect92/92; Auth64/64 serial; HUD156/156; main final full run pending at checkpoint
(previous final baseline813 plus new sixth focused test passed). Connect runtime
browser/Workerd/D1 11/11, including real cross-Worker consent and subscription
provider boundary. Five older focused YouTube tests plus sixth identity-reuse
regression pass. New HUD browser600x600/480x480 verifies real visible subscriptions,
selected video, original player control invocation, OFF disposal, delayed player
script rejection, menu and no legacy pairing/Worker requests with a saved legacy
credential. Actual YouTube IFrame API is a controlled boundary fixture; no claim
of real Google authorization, live private reads or physical playback yet.
Existing HUD Google/CSP, PDF/grid, Office, Weather, Slack and generic app browser
gates retained. Publication/history audits retain only existing exact exceptions.

## Rollout / recovery

New isolated Google migration0013_youtube_supplemental_grant.sql is additive;
previous migration numbering verified through0012. Apply only0013 after inspecting
remote schema. New reviewed registry definition must be seeded exactly from
source after review; no provider grants or owner preferences seeded/changed.

Deploy isolated Google service first, then HUD through protected staging CI, then
activate reviewed Connect YouTube flag/registry so management cannot become
functional while the old pinned legacy HUD is the served release. Verify versions,
health, CORS/unauthorized rejection and all HUD asset hashes. No Auth redeployment
required. Keep enforcing backends; disable CONNECT_YOUTUBE_ENABLED failclosed if
necessary. Do NOT roll back to an unmanaged legacy/pinned HUD after owners save
YouTube OFF preferences. Preserve existing non-staging Worker and its data.

## Owner acceptance (after verified deployment)

Phone Hub: https://jarvis-hud-staging.hlao-xiong.workers.dev/staging-apps-connect
YouTube account: https://jarvis-connect-staging.hlao-xiong.workers.dev/phone/settings/apps/youtube
Glasses: https://jarvis-hud-staging.hlao-xiong.workers.dev/

1. Confirm deployed stamps. Hub shows Application Settings, no Other Services.
2. Open YouTube account page, choose Log In/Reconnect and complete official Google
   consent for ONLY YouTube read access. Cancel once if desired; other Google
   apps must stay connected. Do not use provider-wide disconnect for this test.
3. Verify connected status and channel identity when supplied. Refresh/reopen
   preserves phone session. Saved OFF is not changed by login/reconnect.
4. Turn YouTube ON if desired. It appears automatically on glasses without any
   additional login/code/pairing. Open private subscriptions and a channel/video.
5. Test Play/Pause, Seek, Volume, scrolling, Refresh, Back and Main Menu. Official
   embed restrictions still apply; private/nonembeddable videos are not promised.
6. Turn OFF during playback/loading: player stops, content clears and tile
   disappears within normal synchronization target7s. It cannot reappear from a
   late response. Refresh/restart retains preference; ON restores authorized use.
7. Individual YouTube Log Out/Reconnect preserves OFF and unrelated Google apps.
   Test LOCK/phone logout/Face ID and existing app/AI/Vision smoke behavior.

Remaining: owner Google consent/private live read and physical playback testing;
Google project API/consent-screen restrictions if encountered require legitimate
owner action. No credentials requested in chat. Existing non-staging history and
favorites are not migrated; new staging interface supplies approved read browsing
and playback only. No official watch history, recommendations or full Shorts feed
is claimed. Drive/Sheets stay disabled; writes/live webhooks/production unchanged.

