# 51. Send rides to Intervals.icu from the browser

2026-12-23 · Proposed for #208

## Context

Strava was the only place a ride could go, and its limit on connected athletes stops new
riders on a server. Intervals.icu lets each rider create an API key for their own account,
and it accepts requests from browsers on other sites (CORS). With Strava the server holds
the app's secret and the riders' tokens (ADR 0008).

## Decision

The browser sends the FIT file to Intervals.icu itself, signed in with the rider's own key.
The key stays in that rider's storage on that device: not in the export file, not in the
account backup, and never on our server. The server's Content-Security-Policy allows
`https://intervals.icu` as the one other place the page may connect to.

## Consequences

Nothing to register, configure or store for operators, and no athlete limit. A rider enters
the key once per device, since the account backup cannot carry secrets. If Intervals.icu
stops accepting browser requests, uploads fail until they go through the server. Code
injected into the page could read the key; the policy still allows only our own scripts.
Garmin Connect needs an approved app and a server-held secret, so it will not follow this
pattern.
