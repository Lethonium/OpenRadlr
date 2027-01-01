# Peloton Bike+ DirCon trainer transport

The Android preview can probe the local Grupetto trainer without starting a
ride or acquiring control. The probe discovers FTMS characteristics, checks
Control Point properties, and reads feature flags and the advertised ERG range.
It closes the connection after inspection and leaves the existing AfferFree
connection independent.

On the G700/Titan with Grupetto 0.0.93 the read-only device probe returned target
flags `0x0000200c`, target resistance 0–100 in whole levels, and target power
25–1000 W in one-watt steps. The Control Point supports writes and indications.
The observed Indoor Bike Data frame also carried cadence, power, speed, and
resistance. With Affernet, the FTMS resistance field is the target echo. Keep
AfferFree as the source of actual and target resistance and all ride telemetry.

An opted-in session sends Indoor Bike Simulation Parameters. Map the change
from the initial flat-road load to an equivalent grade using Grupetto's 85 kg
reference, apply OpenRadlr's Climb feel preference, and limit the result to
±3 percentage points. The existing road calculation includes mass, rolling
resistance, speed, drag and drafting. Neutral FTMS rolling, wind and drag values
leave that change entirely in the grade field. Grupetto applies its own
incline sensitivity, resistance limits and motor cadence. ERG can later
reuse the confirmed FTMS procedure exchange and reported watt range.

The native session owns the socket and its lifetime. Acquire FTMS control
only in an active foreground road session with fresh AfferFree data and after
the rider chooses to start. Observe the deployed Android permission and the
in-app opt-in before opening a control session. Only one transport may own
control. Handle rejection, loss of ownership, manual override and stale
telemetry by closing the socket and returning to manual mode. On pause, ride
end, or backgrounding, closing the socket releases the lease. A new session
requires explicit opt-in and does not restore an old target.

See [ADR 0056](../../adr/0056-peloton-dircon-transport.md) and
[Grupetto FTMS](https://github.com/doudar/grupetto/blob/v0.0.93/docs/bike-control.md#ftms).
