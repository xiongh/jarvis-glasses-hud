# YouTube integration and phone Hub cleanup — December 9, 2026

Separate application integration; all three reusable foundations remain CLOSED,
COMPLETE — OWNER VERIFIED. Phase12 closure commits: Connectc63bcb5,
backendd5f063d, HUDb1ae7a1. Owner9/9 acceptance and existing deployment preserved.

## Completed safe preparation

Removed the redundant Other Services placeholder section/cards from phone Hub.
Its only actionable link was Weather location settings, independently verified
accessible through the Weather account page (/phone/settings/apps/weather ->
/phone/weather). Other cards were unavailable informational placeholders, not
working provider setup flows. Application Settings remains the main management
entry. Existing hidden Google/YouTube compatibility markup and authorization
handlers remain; no backend authorization or OAuth callback routes removed.

Regression assertions now require absent redundant cards and present Settings
entry, plus Weather account-page location link. HUD156/156 and production-handler
Hub/Settings/two-approved-device browser scenarios2/2 passed. Synchronization
measured4797ms. Preferences/provider tokens not changed by these fixture tests.

## Confirmed authorization blocker — no permission expansion performed

Read-only schema/source inspection: isolated Google Worker APPS mapping supports
seven Google apps, no YouTube grant. Privacy-safe remote aggregate query found
one active staging Google grant and ZERO grants containing a YouTube scope.
No grant values, subject identifiers, credentials or tokens were read or printed.
Existing non-staging YouTube Worker uses a different encrypted account/device
schema, not the canonical Hub owner. It has no Connect policy binding and cannot
be used as an unreviewed credential/account migration route. No modification,
redeployment, token transfer or provider request to that Worker was performed.

Official Google documentation verified December9:
https://developers.google.com/youtube/data/reference/rest/v3/subscriptions/list
https://developers.google.com/youtube/data/guides/authentication
Private subscriptions require user OAuth (youtube.readonly is the minimum
appropriate scope). Public metadata or embedded playback alone does not implement
owner account login, subscriptions and complete account-management integration.
Existing approved-device authorization proves Hub identity, not Google permission.

Next owner decision: approve requesting ONLY
https://www.googleapis.com/auth/youtube.readonly through the existing isolated
staging Google phone OAuth flow, retaining the seven existing app grants and
independent app preferences. No new client secret/key or independent auth system
is proposed. Owner must complete official Google consent when ready. If not
approved, retain deferred account management and existing playback; do not claim
private integration complete or expose a cosmetic toggle.

No new YouTube implementation, scope, credential, account connection, database
mutation, deployment, external write, paid service or production change made.
Hub cleanup is committed as a candidate, NOT DEPLOYED, to include in the combined
YouTube staging release after the permission boundary and all release gates.
Drive/Sheets stay disabled. Framework closure remains complete.

