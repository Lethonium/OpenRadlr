# Ride with a heart-rate strap

2026-12-16 · #214

## Rider flow

On a Bluetooth device, choose **HR strap**, pair the strap and wait for a live
reading. A rider can start with defaults of 60 and 160 bpm, or open **Calibrate
with your strap** before the ride. Save the resting pulse while seated, warm
up and save the steady pulse at the rider's usual FTP effort. Each button
shows its current saved value. The points must be at least 30 bpm apart.

## Model

The pure step in `ride/heartPower.js` takes the previous state, the time,
the new reading and the calibration. At steady effort, scale watts linearly
from zero at rest to FTP at threshold. Smooth with a five-second exponential
average. To follow changes sooner, add half the gap from the average to the
latest reading, limited to five beats either way. Clamp to zero through 150%
of FTP. These are game defaults for steady efforts.

Ignore readings outside 30–230 bpm and reset the filter after a gap over
five seconds. The session sends zero watts on a lost or stale signal.
A strap cannot report cadence or control resistance.

## Group rides

Show the estimate in the HUD, rider list, road labels and history. Keep
group rides open and disable racing. See [ADR 45](../../adr/0045-heart-rate-power.md)
for eligibility and [the protocol](../../protocol.md#client--server) for
the declared source.
