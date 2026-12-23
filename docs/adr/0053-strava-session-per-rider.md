# 0053: One Strava session per rider of a device

## Context

A device can hold several riders ([ADR 0028](0028-rider-scoped-storage.md)), but the Strava login was one cookie per
browser ([ADR 0008](0008-strava-as-optional-account.md)): a second login replaced the first, and everyone on a shared
tablet uploaded to the same account (#113).

## Decision

- **One HttpOnly cookie per rider.** The first rider (`main`) keeps `openradlr_session`, so existing logins stay. Every
  other rider has `openradlr_session_<rider id>`. Tokens never reach the page's scripts.
- **`?rider=<id>` says who asks**, on the login, the app login and its claim, logout, `/api/me`, the uploads and `/ws`.
  A query parameter works for all of them; a header can't be set on a redirect or a WebSocket. Without it the request is
  the first rider's, so older clients keep working. The id is random and says nothing about the person.
- **An unknown or invalid id is never the first rider**: it is simply not connected. Ids are 1 to 16 characters of
  `[a-z0-9]`, because they become part of a cookie name.
- **On the way through Strava** the id waits in a short-lived cookie next to the OAuth state. In the app the page that
  started the login names the rider again when it claims the session.
- **At most 8 riders besides the first** can be connected in one browser: every cookie travels with every request.
- A client object belongs to one rider. An upload or a login that is still running stays with the rider who started it
  when the device switches to another one.
- Deleting a rider logs out their Strava session.

## Consequences

- No new storage: sessions were already keyed by a random id, not by browser.
- Upload receipts stay keyed by Strava athlete ([ADR 0023](0023-strava-upload-receipts.md)), which already keeps two
  accounts apart, and two riders with the same account still can't upload a ride twice.
- Riders added before this change were all seen as connected through the first rider's login. They now connect once
  themselves.
- Offline, a deleted rider's session can't be logged out. It expires after 30 days, and the id is not given out again.
