# Team time trial implementation plan (#216)

1. Exercise equal-power drafting, team entry, departures and Nth crossings
   in the deterministic simulation. Reuse the event grid and distance tally.
2. Test the events file, carry an optional code through the join command and
   serialize live and final standings. Keep existing race messages unchanged.
3. Test the client draft indicator, event rows and results. Wire the lobby
   and HUD, translate the strings, then ride a short trial on a local server.
4. Document the host settings and protocol. Run the full check.
