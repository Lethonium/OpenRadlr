//! Bots that belong to the roads of a map instead of to one route: they ride
//! every road a route rides and choose their way at the junctions (ADR 0063).
//! Such a bot is on some route at any moment; only which one changes.

use super::{distance, Controller, Rider, RiderId, RouteIndex, Step, World};
use crate::network::{Network, RoadKey};
use crate::route::Route;
use std::collections::{BTreeMap, VecDeque};

/// The lines of two routes meet to within a few metres at a junction. Where
/// they lie further apart than this, bots don't change from one to the other.
const MAX_STEP_M: f64 = 5.0;

/// How far before a junction a bot picks its way.
const PICK_M: f64 = 60.0;
/// How likely a bot (or its whole group) goes the way of a human near it.
const GO_ALONG: f64 = 2.0 / 3.0;
/// Picks a bot remembers for the mates of its group riding behind it.
const PICKS_KEPT: usize = 4;

/// A roaming bot's way through the junctions.
#[derive(Debug, Clone)]
pub(super) struct Way {
    /// Junctions ridden so far: tells this lap's pick from the last one's.
    nth: u32,
    road: RoadKey,
    /// Whether it has picked the way on from `road`.
    picked: bool,
    picks: VecDeque<Pick>,
}

#[derive(Debug, Clone, Copy)]
struct Pick {
    nth: u32,
    from: RoadKey,
    onto: RoadKey,
}

/// The roads roaming bots ride, each in the directions a route rides it.
#[derive(Debug, Clone, Default)]
pub struct Ridden {
    roads: Vec<(RoadKey, f64)>,
    onto: BTreeMap<RoadKey, Vec<RoadKey>>,
}

impl Ridden {
    /// From the routes' walks (`steps`, by route). `has_bots` tells which routes may have bots.
    pub(super) fn new(network: &Network, routes: &[Route], steps: &[Vec<Step>], has_bots: &[bool]) -> Self {
        let mut roads: BTreeMap<RoadKey, f64> = BTreeMap::new();
        for (walk, _) in steps.iter().zip(has_bots).filter(|(_, &bots)| bots) {
            for step in walk.iter().filter(|s| (s.key.0 as usize) < network.len()) {
                roads.insert(step.key, network.edge(step.key.0).length());
            }
        }
        let step_of = |route: usize, key: RoadKey| steps[route].iter().position(|s| s.key == key);
        // As `Roads::enter` chooses: a route's own road first, then the first route that rides it.
        let lands_on = |from: usize, next: RoadKey| {
            std::iter::once(from)
                .chain(0..routes.len())
                .find_map(|route| step_of(route, next).map(|step| (route, step)))
        };
        let meets = |from: RoadKey, next: RoadKey| {
            (0..routes.len())
                .filter(|&route| has_bots[route])
                .filter_map(|route| step_of(route, from).map(|step| (route, step)))
                .all(|(route, step)| {
                    if steps[route][(step + 1) % steps[route].len()].key == next {
                        return true;
                    }
                    lands_on(route, next).is_some_and(|(other, onto)| {
                        let end = routes[route].position_at(routes[route].walk()[step].to);
                        let start = routes[other].position_at(routes[other].walk()[onto].from);
                        has_bots[other] && distance(end, start) <= MAX_STEP_M
                    })
                })
        };
        let onto = roads
            .keys()
            .map(|&from| {
                let ways = network
                    .onward(from)
                    .filter(|next| roads.contains_key(next) && meets(from, *next))
                    .collect();
                (from, ways)
            })
            .collect();
        Self {
            roads: roads.into_iter().collect(),
            onto,
        }
    }

    /// Every road and direction with its length, once.
    pub fn roads(&self) -> &[(RoadKey, f64)] {
        &self.roads
    }

    /// All of them together, in metres.
    pub fn length_m(&self) -> f64 {
        self.roads.iter().map(|&(_, length)| length).sum()
    }

    /// The roads a bot at the end of `from` may take.
    pub fn ways_on(&self, from: RoadKey) -> &[RoadKey] {
        self.onto.get(&from).map_or(&[], Vec::as_slice)
    }
}

impl World {
    /// The roads the bots of this world roam; `None` where they keep to their route.
    pub fn ridden_roads(&self) -> Option<&Ridden> {
        self.ridden.as_ref()
    }

    /// Where `rider` is on `route`: their own place if they ride it, else, for a
    /// bot of a roaming world, the same spot of the road both routes ride.
    pub fn place_on(&self, route: RouteIndex, rider: &Rider) -> Option<f64> {
        if rider.off_route.is_some() {
            return None;
        }
        if rider.route == route {
            return Some(rider.position);
        }
        if self.ridden.is_none() || !rider.is_bot() {
            return None;
        }
        let at = self.routes[rider.route].edge_at(rider.position)?;
        let key = self.steps[rider.route][at.step].key;
        let step = self.steps[route].iter().position(|s| s.key == key)?;
        let walk = &self.routes[route].walk()[step];
        let length = self.routes[rider.route].walk()[at.step].length;
        Some(walk.from + (at.offset / length).clamp(0.0, 1.0) * (walk.to - walk.from))
    }

    /// Whether `r` is a bot that chooses its way: in a roaming world, and free.
    pub(super) fn roams(&self, r: &Rider) -> bool {
        self.ridden.is_some() && r.off_route.is_none() && !r.turns_locked && self.free_bot(r)
    }

    /// Lets every roaming bot close to a junction pick its way on.
    pub(super) fn pick_ways(&mut self) {
        if self.ridden.is_none() {
            return;
        }
        let riders = &self.riders;
        self.ways.retain(|id, _| riders.contains_key(id));
        let near: Vec<(RiderId, RoadKey, bool)> = self
            .riders
            .values()
            .filter(|r| self.roams(r))
            .filter_map(|r| {
                let roads = self.roads();
                let (key, offset) = roads.current(r)?;
                Some((r.id, key, roads.length(r, key) - offset <= PICK_M))
            })
            .collect();
        for (id, road, near_end) in near {
            let way = self.ways.entry(id).or_insert_with(|| Way {
                nth: 0,
                road,
                picked: false,
                picks: VecDeque::new(),
            });
            if way.road != road {
                way.nth = way.nth.wrapping_add(1);
                way.road = road;
                way.picked = false;
            }
            if !near_end || way.picked {
                continue;
            }
            way.picked = true;
            let nth = way.nth;
            let Some(onto) = self.mates_pick(id, nth, road).or_else(|| self.own_pick(id, road)) else {
                continue;
            };
            if let Some(way) = self.ways.get_mut(&id) {
                way.picks.push_back(Pick { nth, from: road, onto });
                if way.picks.len() > PICKS_KEPT {
                    way.picks.pop_front();
                }
            }
            if let Some(rider) = self.riders.get_mut(&id) {
                rider.turn = Some(onto);
            }
        }
    }

    /// Mostly the way of a human near bot `id`, else any.
    fn own_pick(&mut self, id: RiderId, from: RoadKey) -> Option<RoadKey> {
        match self.human_way(self.riders.get(&id)?, from) {
            Some(way) if self.rng.next_f64() < GO_ALONG => Some(way),
            _ => self.any_way(from),
        }
    }

    /// The road the nearest free human in whose company `bot` rides takes from
    /// the end of `from`, if bots may take it.
    fn human_way(&self, bot: &Rider, from: RoadKey) -> Option<RoadKey> {
        let ways = self.ridden.as_ref()?.ways_on(from);
        let roads = self.roads();
        let at = self.rider_xy(bot);
        self.riders
            .values()
            .filter(|human| self.free_human(human))
            .filter_map(|human| {
                let (road, offset) = roads.current(human)?;
                let way = if ways.contains(&road) && offset <= self.config.company_behind_m {
                    // Just turned off there.
                    road
                } else {
                    let place = self.place_on(human.route, bot)?;
                    if !self.keeps_company(human.route, human.position, place) {
                        return None;
                    }
                    let picked = human.turn.filter(|_| road == from);
                    picked.or_else(|| self.road_after(human.route, place))?
                };
                Some((distance(self.rider_xy(human), at), way))
            })
            .min_by(|a, b| a.0.total_cmp(&b.0))
            .map(|(_, way)| way)
            .filter(|way| ways.contains(way))
    }

    /// The road `route` takes after the one at `position`.
    fn road_after(&self, route: RouteIndex, position: f64) -> Option<RoadKey> {
        let steps = &self.steps[route];
        let at = self.routes[route].edge_at(position)?;
        Some(steps[(at.step + 1) % steps.len()].key)
    }

    /// Every way on from `from` is as likely as another.
    fn any_way(&mut self, from: RoadKey) -> Option<RoadKey> {
        let ways = self.ridden.as_ref()?.ways_on(from);
        if ways.is_empty() {
            return None;
        }
        Some(ways[self.rng.index(ways.len())])
    }

    /// What a mate of bot `id` picked at this junction. A group may start
    /// across one, so their counts may differ by one.
    fn mates_pick(&self, id: RiderId, nth: u32, from: RoadKey) -> Option<RoadKey> {
        let group_of = |id: &RiderId| match &self.riders.get(id)?.controller {
            Controller::Bot(brain) => brain.group(),
            Controller::Human { .. } => None,
        };
        let group = group_of(&id)?;
        self.ways
            .iter()
            .filter(|(mate, _)| **mate != id && group_of(mate) == Some(group))
            .flat_map(|(_, way)| &way.picks)
            .filter(|pick| pick.from == from && pick.nth.abs_diff(nth) <= 1)
            .max_by_key(|pick| pick.nth)
            .map(|pick| pick.onto)
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::{group_of, junction_world_on, place, ride};
    use super::super::{RiderId, SimConfig, World};
    use super::*;
    use crate::bot::BotProfile;
    use crate::rng::SplitMix64;

    /// The square and the triangle of `junction_world`, with bots that roam.
    fn roaming_world(target_riders: usize) -> World {
        roaming_world_with(SimConfig {
            target_riders,
            ..SimConfig::default()
        })
    }

    fn roaming_world_with(config: SimConfig) -> World {
        junction_world_on(
            vec![],
            SimConfig {
                bots_roam: true,
                race_countdown_s: 5.0,
                ..config
            },
        )
    }

    const SQUARE: RouteIndex = 0;
    const TRIANGLE: RouteIndex = 1;

    fn key(world: &World, edge: &str, dir: i8) -> RoadKey {
        (world.network.as_ref().unwrap().edge_index(edge).unwrap(), dir)
    }

    fn names(world: &World, ways: &[RoadKey]) -> Vec<String> {
        let mut names: Vec<String> = ways.iter().map(|k| world.road_names[k.0 as usize].clone()).collect();
        names.sort();
        names
    }

    /// A bot's profile with a level of 2.5 W/kg.
    fn steady(world: &mut World, name: &str) -> BotProfile {
        let mut profile = BotProfile::matched(name, &[], world.rng.as_mut());
        profile.ftp_wkg = 2.5;
        profile
    }

    /// A lone bot at `position` of `route`.
    fn bot_at(world: &mut World, route: RouteIndex, position: f64) -> RiderId {
        let name = world.unique_name();
        let profile = steady(world, &name);
        let id = world.spawn_bot_at(route, &name, profile, position, 1, None);
        place(world, id, position, 8.0);
        id
    }

    #[test]
    fn bots_ride_each_road_in_the_directions_the_routes_do() {
        let world = roaming_world(0);
        let ridden = world.ridden_roads().unwrap();
        assert_eq!(ridden.roads().len(), 5);
        assert!((ridden.length_m() - (4000.0 + 1000.0 * 2f64.sqrt())).abs() < 1.0);
    }

    #[test]
    fn a_bot_may_take_the_roads_on_that_a_route_rides_that_way() {
        let world = roaming_world(0);
        let ridden = world.ridden_roads().unwrap();
        assert_eq!(names(&world, ridden.ways_on(key(&world, "ab", 1))), ["bc", "bd"]);
        assert_eq!(names(&world, ridden.ways_on(key(&world, "cd", 1))), ["da"]);
    }

    #[test]
    fn a_bot_on_a_shared_road_has_a_place_on_both_routes() {
        let mut world = roaming_world(0);
        let id = bot_at(&mut world, TRIANGLE, 1000.0 + 1000.0 * 2f64.sqrt() + 400.0);
        let place = world.place_on(SQUARE, world.rider(id).unwrap()).unwrap();
        assert!((place - 3400.0).abs() < 1.0, "{place}");
    }

    #[test]
    fn a_bot_on_a_road_of_its_own_has_no_place_on_the_other_route() {
        let mut world = roaming_world(0);
        let id = bot_at(&mut world, TRIANGLE, 1500.0);
        assert_eq!(world.place_on(SQUARE, world.rider(id).unwrap()), None);
    }

    #[test]
    fn without_the_switch_bots_have_a_place_on_their_own_route_only() {
        let mut world = junction_world_on(
            vec![],
            SimConfig {
                target_riders: 0,
                ..SimConfig::default()
            },
        );
        let id = bot_at(&mut world, TRIANGLE, 400.0);
        assert!(world.ridden_roads().is_none());
        assert_eq!(world.place_on(SQUARE, world.rider(id).unwrap()), None);
    }

    /// A roaming world whose bots stay: a resting rider far from `b` is there to see them.
    fn quiet_world(seed: u64) -> World {
        let mut world = roaming_world_with(SimConfig {
            target_riders: 0,
            bot_despawn_distance_m: f64::INFINITY,
            ..SimConfig::default()
        });
        world.rng = Box::new(SplitMix64::new(seed));
        let anna = world.join_human("Anna", 70.0);
        world.start_workout(anna).unwrap();
        world
    }

    fn a_group_of(world: &mut World, size: usize, route: RouteIndex, lead: f64) -> Vec<RiderId> {
        (0..size)
            .map(|k| {
                let name = world.unique_name();
                let profile = steady(world, &name);
                let id = world.spawn_bot_at(route, &name, profile, lead - 4.0 * k as f64, (k % 4) as u8, Some(1));
                place(world, id, lead - 4.0 * k as f64, 8.0);
                id
            })
            .collect()
    }

    fn road_of(world: &World, id: RiderId) -> String {
        world.road_of(world.rider(id).unwrap()).unwrap().edge.to_owned()
    }

    #[test]
    fn bots_take_every_way_on_at_a_junction() {
        let mut world = quiet_world(1);
        let ids: Vec<RiderId> = (0..40)
            .map(|k| bot_at(&mut world, SQUARE, 700.0 + 5.0 * f64::from(k)))
            .collect();
        ride(&mut world, 70.0, &[]);
        let on = |road: &str| ids.iter().filter(|&&id| road_of(&world, id) == road).count();
        assert!(on("bc") >= 10 && on("bd") >= 10, "bc {} bd {}", on("bc"), on("bd"));
        assert!(ids.iter().all(|&id| world.rider(id).unwrap().off_route.is_none()));
    }

    #[test]
    fn a_group_turns_together_and_stays_a_group() {
        let mut seen = std::collections::BTreeSet::new();
        for seed in 0..20 {
            let mut world = quiet_world(seed);
            let ids = a_group_of(&mut world, 4, SQUARE, 850.0);
            ride(&mut world, 60.0, &[]);
            let roads: Vec<String> = ids.iter().map(|&id| road_of(&world, id)).collect();
            assert!(roads.iter().all(|r| *r == roads[0]), "seed {seed}: {roads:?}");
            assert!(
                ids.iter().all(|&id| group_of(world.rider(id).unwrap()).is_some()),
                "seed {seed}"
            );
            seen.insert(roads[0].clone());
        }
        assert_eq!(seen.len(), 2, "{seen:?}");
    }

    #[test]
    fn a_group_decides_afresh_on_every_lap() {
        let mut world = quiet_world(3);
        let id = a_group_of(&mut world, 3, SQUARE, 850.0)[0];
        let mut seen = std::collections::BTreeSet::new();
        for _ in 0..120 {
            ride(&mut world, 30.0, &[]);
            seen.insert(road_of(&world, id));
        }
        assert!(seen.contains("bc") && seen.contains("bd"), "{seen:?}");
    }

    #[test]
    fn a_group_started_across_a_junction_does_not_wait_for_ever() {
        for seed in 0..10 {
            let mut world = quiet_world(seed);
            let ids = a_group_of(&mut world, 4, SQUARE, 1006.0);
            ride(&mut world, 600.0, &[]);
            for id in ids {
                let rider = world.rider(id).unwrap();
                assert!(
                    rider.speed > 2.0 && rider.odometer > 2000.0,
                    "seed {seed}: {} m",
                    rider.odometer
                );
            }
        }
    }

    /// The routes the bot was on over 20 minutes.
    fn routes_over_time(world: &mut World, id: RiderId) -> std::collections::BTreeSet<RouteIndex> {
        (0..120)
            .map(|_| {
                ride(world, 10.0, &[]);
                world.rider(id).unwrap().route
            })
            .collect()
    }

    #[test]
    fn a_bot_in_a_group_ride_keeps_its_route() {
        let mut world = quiet_world(4);
        let id = bot_at(&mut world, SQUARE, 700.0);
        world.set_group_ride(id, true);
        assert_eq!(routes_over_time(&mut world, id).len(), 1);
    }

    #[test]
    fn a_bot_in_a_race_keeps_its_route() {
        let mut world = quiet_world(4);
        let id = bot_at(&mut world, SQUARE, 700.0);
        world.start_scheduled_race(SQUARE, 20, &[id]).unwrap();
        assert_eq!(routes_over_time(&mut world, id).len(), 1);
    }

    #[test]
    fn a_bot_with_locked_turns_keeps_its_route() {
        let mut world = quiet_world(4);
        let id = bot_at(&mut world, SQUARE, 700.0);
        world.lock_turns(id, true);
        assert_eq!(routes_over_time(&mut world, id).len(), 1);
    }

    #[test]
    fn a_pace_partner_keeps_its_route() {
        let mut world = roaming_world_with(SimConfig {
            target_riders: 12,
            pacer_route: Some("square".into()),
            ..SimConfig::default()
        });
        let id = world.riders().find(|r| r.pacer_wkg().is_some()).unwrap().id;
        assert_eq!(routes_over_time(&mut world, id).len(), 1);
    }

    #[test]
    fn a_free_bot_changes_its_route_now_and_then() {
        let mut world = quiet_world(4);
        let id = bot_at(&mut world, SQUARE, 700.0);
        assert_eq!(routes_over_time(&mut world, id).len(), 2);
    }

    #[test]
    fn without_the_switch_bots_keep_their_route() {
        let mut world = junction_world_on(
            vec![],
            SimConfig {
                target_riders: 0,
                bot_despawn_distance_m: f64::INFINITY,
                ..SimConfig::default()
            },
        );
        let anna = world.join_human("Anna", 70.0);
        world.start_workout(anna).unwrap();
        let id = bot_at(&mut world, SQUARE, 700.0);
        assert_eq!(routes_over_time(&mut world, id).len(), 1);
    }

    /// Of 300 lone bots that pick at `b` on their own, each near a rider placed by `rider`, the share that took `road`.
    fn share_onto(road: &str, bot_m: f64, rider: impl Fn(&mut World, RiderId)) -> f64 {
        let taken = (0..300)
            .filter(|&seed| {
                let mut world = quiet_world(seed);
                let human = world.join_human("Ben", 70.0);
                rider(&mut world, human);
                let id = bot_at(&mut world, SQUARE, bot_m);
                world.pick_ways();
                let (next, _) = world.next_road_of(world.rider(id).unwrap()).unwrap();
                next == road
            })
            .count();
        taken as f64 / 300.0
    }

    #[test]
    fn most_bots_near_a_rider_go_the_riders_way() {
        // Two thirds, and half of the rest by chance.
        let share = share_onto("bc", 960.0, |world, human| place(world, human, 760.0, 8.0));
        assert!((0.75..0.92).contains(&share), "{share}");
    }

    #[test]
    fn bots_follow_the_turn_a_rider_picked() {
        let share = share_onto("bd", 960.0, |world, human| {
            place(world, human, 760.0, 8.0);
            world.choose_turn(human, Some("bd")).unwrap();
        });
        assert!((0.75..0.92).contains(&share), "{share}");
    }

    #[test]
    fn bots_behind_follow_a_rider_who_has_just_turned() {
        let share = share_onto("bd", 960.0, |world, human| {
            place(world, human, 1050.0, 8.0);
            world.riders.get_mut(&human).unwrap().route = TRIANGLE;
        });
        assert!((0.75..0.92).contains(&share), "{share}");
    }

    #[test]
    fn bots_further_ahead_go_the_way_of_the_riders_route() {
        // The rider is still on `da`, one road back.
        let share = share_onto("bc", 960.0, |world, human| place(world, human, 3700.0, 8.0));
        assert!((0.75..0.92).contains(&share), "{share}");
    }

    #[test]
    fn bots_far_from_every_rider_toss_a_coin() {
        let share = share_onto("bc", 960.0, |world, human| place(world, human, 2500.0, 8.0));
        assert!((0.4..0.6).contains(&share), "{share}");
    }
}
