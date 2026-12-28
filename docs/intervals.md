# Sending rides to Intervals.icu

A rider can send their rides to their own training log at
[Intervals.icu](https://intervals.icu). It needs nothing from the server's operator: no
app registration, no settings, and no limit on how many riders use it.

## For riders

1. On intervals.icu, open Settings → Developer Settings: your athlete ID (like `i123456`)
   and your API key are there.
2. In OpenRadlr, open Settings → Connections, enter both and choose Connect. The key is
   tried at once; a wrong one is not kept.
3. Send a ride from its summary or later from Profile → Rides, or turn on "Send each ride
   when I finish".

The FIT file goes, the same one the summary offers as a download. Only rides with measured
power go, as for Strava, and never a ride on your own GPX file: it can start at your home.
A sent ride is marked and links to its activity. Sending the same file again adds nothing:
Intervals.icu recognises it.

## The API key

The key opens the rider's whole Intervals.icu account, so it is treated as a secret:

- It is kept in the rider's storage in this browser (`openradlr.intervals`) and sent only
  to `https://intervals.icu`, by the browser itself. The game server never sees it.
- It is in neither the export file nor the account backup (`SECRET_KEYS` in
  `profile/localData.js`), so each device is connected on its own.
- Disconnect removes it. "Delete everything on this device" does too.

## In the code

`net/intervals.js` holds the connection, the client (`fetch` injected) and the uploads with
their receipts; `view/intervalsView.js` the settings page and the send button. The server
only allows the connection in its Content-Security-Policy (`headers.rs`). See
[ADR 0051](adr/0051-intervals-from-the-browser.md).
