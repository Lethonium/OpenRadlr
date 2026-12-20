# Ride sounds implementation plan

1. Exercise the effort, coasting, draft and passing rules with plain Node tests.
2. Inject a browser context and rider storage into the mixer. Test its inputs,
   switching riders, the first-ride hint and the workout cue with fakes.
3. Synthesize the loops and short effects. Follow fresh trainer readings on
   server ticks. Stop active sources on pause, disconnect, hiding or leaving.
4. Wire localized controls into both menus and bind U through the keyboard map.
5. Check the menus and simulated trainer in Chromium and run `make check`.
