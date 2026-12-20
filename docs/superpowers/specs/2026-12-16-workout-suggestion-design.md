# Today's cycling workout (#213)

The Ride tab offers a workout for the selected road. The rider can swap it for
another suggestion or start it through the normal ride checks. The main Ride
button still starts a free ride. Studio classes and café exercises keep their
own plans.

## Local inputs

The card shares the active rider's existing history read with the advent
calendar. It uses the profile FTP and the saved season goals. The rules run
without an account, send no requests and store no selection. A cached client
can show and switch suggestions offline. Joining a route still needs the game
server.

## Selection

Use local calendar days and Monday weeks. Ignore future entries, café workouts,
phone paddles and simulator sessions. Intensity means weighted power of at
least 85% of the current FTP or a five-minute effort at FTP or above.
Apply the first matching rule.

| Recent riding | Suggestion | Alternative |
| --- | --- | --- |
| Intensity or a combined load of at least 75 today and yesterday | Recovery ride, 20 min | Gentle return, 30 min |
| No ride in the last 14 local dates including today | Gentle return, 30 min | Recovery ride, 20 min |
| Behind a weekly volume step | Long endurance, 60 min | Endurance 45 |
| No intensity since Monday | Sweet Spot 3×8, 51 min | Endurance 45 |
| Otherwise | Endurance 45 | Gentle return, 30 min |

Compare the fraction of the step completed with the fraction of the goal's
active week elapsed. Skip lap targets, recovery weeks and completed steps.

## Difficulty

The same estimate labels presets and imported workouts. Add each block's
duration in hours times the square of its mean FTP fraction times 100. Also
check the peak target so short efforts above FTP count as hard. The first
rule in the table lowers the thresholds for moderate and hard sessions.
These labels leave the trainer's actual targets unchanged.
