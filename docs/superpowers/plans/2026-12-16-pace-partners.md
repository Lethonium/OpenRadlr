# Pace partners implementation plan

[Design](../specs/2026-12-16-pace-partners-design.md)

- [x] Advance the simulation clock through a lap, a race and a climb. Check
  stable power and drafting, then add the pace role to the existing bots.
- [x] Exercise discovery and joining through a real WebSocket. Advertise
  paces on their route and resolve the chosen wheel inside the game loop.
- [x] Test the Ride menu and join message, then wire the selector into the
  route picker and translate it in all four locales.
- [x] Check the start screen at desktop, tablet and phone widths, join on a
  simulated trainer, and run `make check`.
