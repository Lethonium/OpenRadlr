# ADR 0056 — Local DirCon for the Peloton trainer

## Context

On a verified G700/Titan Bike+, Grupetto 0.0.93 supplies AfferFree telemetry
and advertises trainer control through its separate FTMS service. This release
intentionally withholds resistance control from its AfferFree Binder on G700.
The installed trainer exposes FTMS over DirCon when Network (DirCon) is enabled.

## Decision

Keep the AfferFree Binder as the source of ride telemetry and use Grupetto's
documented DirCon FTMS endpoint through the Android loopback address
`127.0.0.1:8081`. Gate this path on an explicit rider opt-in, a verified Bike+
with fresh AfferFree samples, and the FTMS control capabilities discovered at
runtime. The bundled Android preview exposes a read-only probe and an opt-in
hill simulation lease. The preview connects to the public OpenRadlr server
for rides.

Use Grupetto's FTMS simulation for hill feel and reserve FTMS target power for
ERG. Reuse OpenRadlr's FTMS parameter encoders and keep the existing road and
workout physics. Grupetto applies the trainer targets and enforces ownership,
motor limits, feedback, and physical knob override.

## Consequences

The trainer endpoint is optional. Its absence, failure or disconnect can leave
AfferFree telemetry and the ride running. DirCon's TCP acknowledgement only
acknowledges transport delivery. The control session subscribes to the FTMS
Control Point and matches the procedure result before accepting a target.
Closing that connection releases ownership. Rider approval remains necessary
for an on-bike control trial.
