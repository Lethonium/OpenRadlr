# Heart-rate power implementation plan

2026-12-16 · [Design](../specs/2026-12-16-heart-rate-power-design.md) · #214

1. Test the two calibration points, smoothing, stale data and invalid inputs
   in `client/test/heartPower.test.js`. Feed a fake strap through the real
   ride session and check the telemetry.
2. Add the source to device setup, the four dictionaries, the rider's local
   settings and the history. Test the live and saved progress filters.
3. Exercise manual and scheduled races, group entry and reconnects in the
   game core and WebSocket tests. Add the protocol tag and race checks.
4. Regenerate the client preloads. Run `make check`, then exercise pairing,
   calibration, the HUD and loss of signal against the local server.
