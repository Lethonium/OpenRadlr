# 45. Estimate power on the rider's device

2026-12-16 · Proposed for #214

## Context

A heart-rate strap can already supply the HUD. Riding still requires a trainer,
a power meter, phone paddles or the keyboard. A rider should be able to use a
strap alone without giving the game server their pulse or calibration.

## Decision

Adapt the paired monitor to the trainer interface. Keep the two calibration
points in the active rider's local settings and read FTP from their profile.
Declare `hr` on join and send watts through the existing telemetry path.
The server enforces race eligibility for the declared device, including when
the rider resumes with a different power source.

## Consequences

Peers can identify estimated effort in a group. The estimate can lag behind
short changes in effort and cannot determine when the rider stops pedalling.
The ride stays in history, marked as an estimate. It cannot earn achievements,
advance goals, set a best lap, change riding level or produce a ride file.
As with paddles, the server relies on the source the client declares.
