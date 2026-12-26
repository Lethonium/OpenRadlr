# World projects

The kilometres everyone rides on a server wake up parts of the island, one after the other (#91). It gives
riders a shared reason to ride that has nothing to do with their own fitness: there is one pot and no ranking.

| Id | Before | After |
| --- | --- | --- |
| `windmills` | The sails stand still | They turn |
| `lighthouse` | Dark at night | Lamp and beam at night |
| `balloons` | No balloons | Hot-air balloons fly over the island |

## Setting

`OPENRADLR_PROJECTS`:

- `off` (the default): no projects, the whole island is awake as before.
- `default`: windmills after 500 km, then the lighthouse after 1500 km more, then the balloons after 3000 km more.
- The path of a JSON file with your own order and targets. Each target counts from the end of the project
  before it. A project you leave out is awake from the start.

```json
[
  { "id": "lighthouse", "km": 800 },
  { "id": "windmills", "km": 400 }
]
```

## How it counts

- The total is the community distance of `/api/info` (trainers and phone paddles). The simulated trainer,
  estimated power and bots add nothing.
- What was ridden before the projects were switched on counts too. Nothing resets.
- The totals are kept in `OPENRADLR_STATS_FILE`; without it a restart starts again at zero.
- Riders see the active project with its progress on the start menu, and everyone in a ride reads one line in
  the ticker when it is finished.
