# A livelier rider: effort rock, hand changes, tuck

## Why
The 3D rider pedals well but otherwise holds still: the hands never leave one
grip, the bike only rocks out of the saddle, and nothing changes at speed. The
owner wants riders to feel alive, subtly and naturally.

## Already there (kept)
Hip sway and torso roll with the stroke, standing on climbs (seeded) with bike
rock, glances, a small steering wobble, coasting.

## Goals
- **Effort rock:** seated, the bike rocks with the stroke by power: none below
  200 W, up to 0.035 rad (2°) at 400 W and above; the torso counter-rolls by
  60 % of it, so the bike moves more than the rider. Watts, not W/kg: other
  riders' weight is not sent to the client.
- **Hand changes:** every 20–60 s (seeded per rider) the hands move among the
  bike's grips (`hoods`, `tops`, `drops`): tops likelier at low effort
  (< 120 W) or on climbs (> 4 %), drops likelier at high power; gliding over
  0.5 s. Flat bars (one grip) and TT (`aero`) keep their grip.
- **Tuck:** eased in from 10 to 12.5 m/s (36–45 km/h): on drop bars the hands
  go to the drops, the elbows bend more (shorter reach, lower back), the head
  looks up the road. Flat and aero bikes tuck through the elbows only.
- My rider gets the same, from my power and speed.

## Non-goals / anti-goals
No change to far (cheap) riders, the 2D views or the server. Nothing jerky or
constant: every motion eases, and a rider at 150 W on the flat looks nearly as
before.

## Approaches
1. **Extend the cyclist's state machine and `poseRide` (chosen):** small new
   inputs (`power`; `gripFrom`/`gripMix`, `tuck`, `counterRoll`) on the existing IK.
2. Authored pose clips blended per state (as the workout athletes): more
   art work, fights the IK that keeps hands on bars and feet on pedals.

## Left to the builder
The exact grip-choice weights within the bounds above.
