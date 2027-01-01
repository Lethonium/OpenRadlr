//! Bots that belong to the roads of a map instead of to one route: they ride
//! every road a route rides and choose their way at the junctions (ADR 0063).
//! Such a bot is on some route at any moment; only which one changes.

use super::{distance, Controller, Rider, RiderId, RouteIndex, Step, World};
use crate::network::{Network, RoadKey};
use crate::route::{EdgePosition, Route};
use std::collections::{BTreeMap, VecDeque};

/// The lines of two routes meet to within a few metres at a junction. Where
/// they lie further apart than this, bots don't change from one to the other.
const MAX_STEP_M: f64 = 5.0;

/// A route whose part of a road is shorter or longer than the road by more than this leaves or joins it on the way.
const CUT_M: f64 = 2.0;
/// How far before a junction a bot picks its way.
const PICK_M: f64 = 60.0;
/// How likely a bot (or its whole group) goes the way of a human near it.
const GO_ALONG: f64 = 2.0 / 3.0;
/// Picks a bot remembers for the mates of its group riding behind it.
const PICKS_KEPT: usize = 4;

/// `target_riders` ride for every this many metres of ridden road.
const ROAM_M: f64 = 8000.0;

/// Routes that share one population, and how many riders it has.
#[derive(Debug, Clone)]
pub(super) struct Pool {
    pub(super) routes: Vec<RouteIndex>,
    pub(super) target: usize,
}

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

    /// Where `rider` is on `route`: their own place if they ride it, else, where bots
    /// roam, the same spot of the road both routes ride. Of a road that `route` rides
    /// more than once it is the time nearest to the place `near` on the lap.
    pub fn place_on(&self, route: RouteIndex, near: f64, rider: &Rider) -> Option<f64> {
        if rider.off_route.is_some() {
            return None;
        }
        let own = (rider.route == route).then_some(rider.position);
        if self.ridden.is_none() || (own.is_some() && !self.repeats[route]) {
            return own;
        }
        let at = self.routes[rider.route].edge_at(rider.position)?;
        let key = self.steps[rider.route][at.step].key;
        if !self.repeats[route] {
            let step = self.steps[route].iter().position(|s| s.key == key)?;
            return self.place_at_step(route, step, rider, at);
        }
        let line = &self.routes[route];
        (0..self.steps[route].len())
            .filter(|&step| self.steps[route][step].key == key)
            .filter_map(|step| match own {
                Some(position) if step == at.step => Some(position),
                _ => self.place_at_step(route, step, rider, at),
            })
            .min_by(|&a, &b| line.loop_distance(a, near).total_cmp(&line.loop_distance(b, near)))
    }

    /// The spot of `rider`, who is at `at` on their own route, along walk step `step` of `route` on the same road.
    fn place_at_step(&self, route: RouteIndex, step: usize, rider: &Rider, at: EdgePosition) -> Option<f64> {
        let walk = &self.routes[route].walk()[step];
        let length = self.routes[rider.route].walk()[at.step].length;
        let span = walk.to - walk.from;
        let along = walk.from + (at.offset / length).clamp(0.0, 1.0) * span;
        if (span - length).abs() <= CUT_M {
            return Some(along);
        }
        // `route` cuts a corner at one end of the road: count from whichever end fits.
        let here = self.rider_xy(rider);
        [walk.from + at.offset, walk.to - (length - at.offset)]
            .into_iter()
            .map(|place| place.clamp(walk.from, walk.to))
            .map(|place| (distance(self.routes[route].position_at(place), here), place))
            .min_by(|a, b| a.0.total_cmp(&b.0))
            .filter(|&(off, _)| off <= MAX_STEP_M)
            .map(|(_, place)| place)
    }

    /// The route and the place on it that `viewer` is shown for `rider`: where bots
    /// roam, whoever is on a road of their route rides with them. `None` off every route.
    /// An app that doesn't know the ferry hears of no route with one in it, but of another one on that road.
    pub fn seen_on(&self, viewer: &Rider, rider: &Rider) -> Option<(RouteIndex, f64)> {
        if rider.off_route.is_some() {
            return None;
        }
        let shown = viewer.id != rider.id && viewer.off_route.is_none() && self.belongs_to_the_road(rider);
        let shared = shown.then(|| self.place_on(viewer.route, viewer.position, rider));
        let shared = shared.flatten().map(|place| (viewer.route, place));
        if shared.is_some() {
            return shared;
        }
        let has_gap = |route: RouteIndex| !self.routes[route].gaps().is_empty();
        let other = || {
            (0..self.routes.len())
                .filter(|&route| !has_gap(route))
                .find_map(|route| Some((route, self.place_on(route, 0.0, rider)?)))
        };
        let hidden = viewer.id != rider.id && !viewer.may_ferry && has_gap(rider.route);
        let told = if hidden { other() } else { None };
        Some(told.unwrap_or((rider.route, rider.position)))
    }

    /// Whether `rider` counts as riding every route of their road: nobody in a race, an event or a workout.
    pub(super) fn belongs_to_the_road(&self, rider: &Rider) -> bool {
        if rider.is_bot() {
            return self.roams(rider);
        }
        let held = rider.workout || rider.in_group_ride || rider.turns_locked || self.is_entered(rider.id);
        self.ridden.is_some() && !held
    }

    /// Who shares a population: every route its own, or all of them where bots roam.
    pub(super) fn pools(&self) -> Vec<Pool> {
        let target = self.config.target_riders;
        let (with_bots, without): (Vec<RouteIndex>, Vec<RouteIndex>) =
            (0..self.routes.len()).partition(|&route| self.has_bots(route));
        let one = |route: RouteIndex, target: usize| Pool {
            routes: vec![route],
            target,
        };
        let Some(ridden) = &self.ridden else {
            return (0..self.routes.len())
                .map(|route| one(route, if self.has_bots(route) { target } else { 0 }))
                .collect();
        };
        let all = Pool {
            target: (target as f64 * ridden.length_m() / ROAM_M).round() as usize,
            routes: with_bots,
        };
        std::iter::once(all)
            .chain(without.into_iter().map(|route| one(route, 0)))
            .collect()
    }

    /// A random spot on the ridden roads, every metre as likely as another:
    /// on the first route that rides the road.
    pub(super) fn random_spot(&mut self) -> Option<(RouteIndex, f64)> {
        let ridden = self.ridden.as_ref()?;
        let mut left = self.rng.range_f64(0.0, ridden.length_m());
        let &(key, length) = ridden.roads.iter().find(|(_, length)| {
            let here = left < *length;
            if !here {
                left -= length;
            }
            here
        })?;
        (0..self.routes.len())
            .filter(|&route| self.has_bots(route))
            .find_map(|route| {
                let step = self.steps[route].iter().position(|s| s.key == key)?;
                let walk = &self.routes[route].walk()[step];
                Some((route, walk.from + left / length * (walk.to - walk.from)))
            })
    }

    /// The emptiest of a few random spots on the ridden roads.
    pub(super) fn emptiest_spot(&mut self) -> Option<(RouteIndex, f64)> {
        let others: Vec<(f64, f64)> = self.riders.values().map(|r| self.rider_xy(r)).collect();
        let room = |world: &Self, (route, position): (RouteIndex, f64)| {
            let at = world.routes[route].position_at(position);
            others.iter().map(|&o| distance(o, at)).fold(f64::INFINITY, f64::min)
        };
        (0..Self::SPAWN_CANDIDATES)
            .filter_map(|_| self.random_spot().map(|spot| (room(self, spot), spot)))
            .max_by(|a, b| a.0.total_cmp(&b.0))
            .map(|(_, spot)| spot)
    }

    /// Moves the free bots on the roads of `route` onto it, for a race: the
    /// nearest to its start line first, as many as a route has riders.
    pub(super) fn gather_bots(&mut self, route: RouteIndex) -> Vec<RiderId> {
        if !self.has_bots(route) {
            return Vec::new();
        }
        let line = &self.routes[route];
        let mut near: Vec<(RiderId, f64)> = self
            .riders
            .values()
            .filter(|r| self.roams(r))
            .filter_map(|r| Some((r.id, self.place_on(route, 0.0, r)?)))
            .collect();
        near.sort_by(|a, b| line.loop_distance(a.1, 0.0).total_cmp(&line.loop_distance(b.1, 0.0)));
        near.truncate(self.config.target_riders);
        for &(id, position) in &near {
            if let Some(bot) = self.riders.get_mut(&id) {
                bot.route = route;
                bot.position = position;
            }
        }
        near.into_iter().map(|(id, _)| id).collect()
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
            let new = !self.ways.contains_key(&id);
            let way = self.ways.entry(id).or_insert_with(|| Way {
                nth: 0,
                road,
                picked: false,
                picks: VecDeque::new(),
            });
            let entered = new || way.road != road;
            if way.road != road {
                way.nth = way.nth.wrapping_add(1);
                way.road = road;
                way.picked = false;
            }
            if way.picked || !(entered || near_end) {
                continue;
            }
            let nth = way.nth;
            // Mates ahead have picked already; else the first one close to the end does, for all on this road.
            if let Some(onto) = self.mates_pick(id, nth, road) {
                self.take_way(id, Pick { nth, from: road, onto });
            } else if near_end {
                let Some(onto) = self.own_pick(id, road) else {
                    continue;
                };
                self.take_way(id, Pick { nth, from: road, onto });
                for (mate, mates_nth) in self.mates_on(id, nth, road) {
                    self.take_way(
                        mate,
                        Pick {
                            nth: mates_nth,
                            from: road,
                            onto,
                        },
                    );
                }
            }
        }
    }

    fn take_way(&mut self, id: RiderId, pick: Pick) {
        if let Some(way) = self.ways.get_mut(&id) {
            way.picked = true;
            way.picks.push_back(pick);
            if way.picks.len() > PICKS_KEPT {
                way.picks.pop_front();
            }
        }
        if let Some(rider) = self.riders.get_mut(&id) {
            rider.turn = Some(pick.onto);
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
                    let place = self.place_on(human.route, human.position, bot)?;
                    if !self.keeps_company(human.route, human.position, place) {
                        return None;
                    }
                    if road == from {
                        human.turn.or_else(|| roads.default_next(human, road))?
                    } else {
                        self.road_after(human.route, place)?
                    }
                };
                Some((distance(self.rider_xy(human), at), way))
            })
            .min_by(|a, b| a.0.total_cmp(&b.0))
            .map(|(_, way)| way)
            .filter(|way| ways.contains(way))
    }

    /// The road `route` takes after the one at `position`.
    pub(super) fn road_after(&self, route: RouteIndex, position: f64) -> Option<RoadKey> {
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
        self.mates(id)
            .flat_map(|(_, way)| &way.picks)
            .filter(|pick| pick.from == from && pick.nth.abs_diff(nth) <= 1)
            .max_by_key(|pick| pick.nth)
            .map(|pick| pick.onto)
    }

    /// The mates of bot `id` on the same road who haven't picked yet, with their counts.
    fn mates_on(&self, id: RiderId, nth: u32, road: RoadKey) -> Vec<(RiderId, u32)> {
        self.mates(id)
            .filter(|(mate, way)| {
                way.road == road && !way.picked && way.nth.abs_diff(nth) <= 1 && self.roams_now(*mate)
            })
            .map(|(mate, way)| (mate, way.nth))
            .collect()
    }

    fn roams_now(&self, id: RiderId) -> bool {
        self.riders.get(&id).is_some_and(|r| self.roams(r))
    }

    fn mates(&self, id: RiderId) -> impl Iterator<Item = (RiderId, &Way)> + '_ {
        let group = self.group_of(id);
        self.ways
            .iter()
            .filter(move |(mate, _)| group.is_some() && **mate != id && self.group_of(**mate) == group)
            .map(|(mate, way)| (*mate, way))
    }

    pub(super) fn group_of(&self, id: RiderId) -> Option<u32> {
        match &self.riders.get(&id)?.controller {
            Controller::Bot(brain) => brain.group(),
            Controller::Human { .. } => None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::{gap_of, group_of, junction_world_on, place, ride, surroundings_of};
    use super::super::{RiderId, SimConfig, World};
    use super::*;
    use crate::bot::BotProfile;
    use crate::rng::SplitMix64;
    use crate::route::tests::step;
    use crate::route::{Point, RouteSpec, WalkStep};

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
        let place = world.place_on(SQUARE, 0.0, world.rider(id).unwrap()).unwrap();
        assert!((place - 3400.0).abs() < 1.0, "{place}");
    }

    /// The routes of the square and the triangle in one: it rides a-b and d-a twice.
    fn twice_world() -> World {
        let diagonal = 1000.0 * 2f64.sqrt();
        let (a, b, c, d) = ((0.0, 0.0), (1000.0, 0.0), (1000.0, 1000.0), (0.0, 1000.0));
        let mut at = 0.0;
        let walk = ["ab", "bd", "da", "ab", "bc", "cd", "da"].map(|edge| {
            let length = if edge == "bd" { diagonal } else { 1000.0 };
            at += length;
            WalkStep {
                edge: edge.into(),
                dir: 1,
                from: at - length,
                to: at,
                length,
            }
        });
        let twice = Route::new(RouteSpec {
            id: "twice".into(),
            name: "twice".into(),
            lanes: 4,
            seed: 1,
            points: [a, b, d, a, b, c, d].map(|(x, y)| Point::new(x, y, 0.0)).to_vec(),
            markers: vec![],
            walk: walk.to_vec(),
            gaps: vec![],
        });
        junction_world_on(
            vec![twice.unwrap()],
            SimConfig {
                bots_roam: true,
                target_riders: 0,
                race_countdown_s: 5.0,
                ..SimConfig::default()
            },
        )
    }

    const TWICE: RouteIndex = 2;
    /// Where the second time round a-b begins.
    const AGAIN: f64 = 2000.0 + 1000.0 * std::f64::consts::SQRT_2;

    fn human_at(world: &mut World, route: RouteIndex, position: f64) -> RiderId {
        let id = world.join_human_on(route, "Me", 75.0).unwrap();
        place(world, id, position, 8.0);
        id
    }

    fn seen(world: &World, viewer: RiderId, other: RiderId) -> (RouteIndex, f64) {
        let [viewer, other] = [viewer, other].map(|id| world.rider(id).unwrap());
        world.seen_on(viewer, other).unwrap()
    }

    #[test]
    fn a_person_on_my_road_is_on_my_route_for_me() {
        let mut world = twice_world();
        let me = human_at(&mut world, SQUARE, 500.0);
        let other = human_at(&mut world, TRIANGLE, 400.0);
        assert_eq!(seen(&world, me, other), (SQUARE, 400.0));
        assert_eq!(seen(&world, other, me), (TRIANGLE, 500.0));
        assert_eq!(seen(&world, me, me), (SQUARE, 500.0));
        assert_eq!((world.count_on(SQUARE).0, world.count_on(TRIANGLE).0), (2, 2));
        place(&mut world, other, 1500.0, 8.0);
        assert_eq!(seen(&world, me, other), (TRIANGLE, 1500.0), "on another road");
    }

    #[test]
    fn a_racer_stays_on_their_own_route_for_everybody() {
        let mut world = twice_world();
        let me = human_at(&mut world, SQUARE, 500.0);
        let racer = human_at(&mut world, TRIANGLE, 400.0);
        world.start_race(1, Some(racer)).unwrap();
        assert_eq!(seen(&world, me, racer), (TRIANGLE, 400.0));
        let held = human_at(&mut world, TRIANGLE, 450.0);
        world.lock_turns(held, true);
        assert_eq!(seen(&world, me, held), (TRIANGLE, 450.0), "in an event");
    }

    #[test]
    fn on_a_road_ridden_twice_one_is_seen_beside_me() {
        let mut world = twice_world();
        let first = human_at(&mut world, TWICE, 500.0);
        let second = human_at(&mut world, TWICE, AGAIN + 450.0);
        let other = human_at(&mut world, SQUARE, 400.0);
        let at = |viewer, other| (seen(&world, viewer, other).1 * 10.0).round() / 10.0;
        let again = |m: f64| ((AGAIN + m) * 10.0).round() / 10.0;
        assert_eq!((at(first, other), at(second, other)), (400.0, again(400.0)));
        assert_eq!((at(first, second), at(second, first)), (450.0, again(500.0)));
    }

    #[test]
    fn two_riders_of_one_route_draft_on_a_road_it_rides_twice() {
        let mut world = twice_world();
        let behind = human_at(&mut world, TWICE, 500.0);
        let ahead = human_at(&mut world, TWICE, AGAIN + 505.0);
        let gap = gap_of(&world, behind).expect("a wheel to follow");
        assert!((gap - 5.0).abs() < 1e-6, "{gap}");
        // Over the junction too: from d-a into either a-b.
        place(&mut world, behind, AGAIN - 2.0, 8.0);
        place(&mut world, ahead, 3.0, 8.0);
        assert!((gap_of(&world, behind).unwrap() - 5.0).abs() < 1e-6);
    }

    #[test]
    fn a_bot_on_a_road_of_its_own_has_no_place_on_the_other_route() {
        let mut world = roaming_world(0);
        let id = bot_at(&mut world, TRIANGLE, 1500.0);
        assert_eq!(world.place_on(SQUARE, 0.0, world.rider(id).unwrap()), None);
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
        assert_eq!(world.place_on(SQUARE, 0.0, world.rider(id).unwrap()), None);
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

    /// Otherwise the one ahead would be over the junction on a road its mates know nothing of, and not wait.
    #[test]
    fn a_pick_holds_at_once_for_mates_further_back() {
        for seed in 0..10 {
            let mut world = quiet_world(seed);
            let ids = a_group_of(&mut world, 2, SQUARE, 960.0);
            place(&mut world, ids[1], 860.0, 8.0);
            world.pick_ways();
            let next: Vec<_> = ids
                .iter()
                .map(|&id| world.next_road_of(world.rider(id).unwrap()).unwrap().0.to_owned())
                .collect();
            assert_eq!(next[0], next[1], "seed {seed}");
        }
    }

    /// Two mates of a route that rides a b d c b a, one 5 m over `b` onto `bd`, the other 5 m before
    /// it, coming from `c`: 10 m apart, but the route leads from the one to the other the long way.
    fn mates_over_a_shortcut() -> (World, RiderId, RiderId) {
        let diagonal = 1000.0 * 2f64.sqrt();
        let back = Route::new(RouteSpec {
            id: "back".into(),
            name: "back".into(),
            lanes: 4,
            seed: 1,
            points: vec![
                Point::new(0.0, 0.0, 0.0),
                Point::new(1000.0, 0.0, 0.0),
                Point::new(0.0, 1000.0, 14.0),
                Point::new(1000.0, 1000.0, 0.0),
                Point::new(1000.0, 1.0, 0.0),
            ],
            markers: vec![],
            walk: vec![
                step("ab", 1, 0.0, 1000.0, 1000.0),
                step("bd", 1, 1000.0, 1000.0 + diagonal, diagonal),
                step("cd", -1, 1000.0 + diagonal, 2000.0 + diagonal, 1000.0),
                step("bc", -1, 2000.0 + diagonal, 3000.0 + diagonal, 1000.0),
                step("ab", -1, 3000.0 + diagonal, 4000.0 + diagonal, 1000.0),
            ],
            gaps: vec![],
        })
        .unwrap();
        let mut world = junction_world_on(
            vec![back],
            SimConfig {
                target_riders: 0,
                bots_roam: true,
                ..SimConfig::default()
            },
        );
        let ids = a_group_of(&mut world, 2, 2, 1500.0);
        place(&mut world, ids[0], 1005.0, 8.0);
        place(&mut world, ids[1], 2995.0 + diagonal, 8.0);
        let bd = key(&world, "bd", 1);
        for &id in &ids {
            let rider = world.riders.get_mut(&id).unwrap();
            rider.lane = 1.0;
            rider.target_lane = 1;
        }
        world.riders.get_mut(&ids[1]).unwrap().turn = Some(bd);
        (world, ids[0], ids[1])
    }

    #[test]
    fn a_bot_taking_a_shortcut_sees_the_rider_just_over_the_junction() {
        let (world, _, behind) = mates_over_a_shortcut();
        let gap = surroundings_of(&world, behind).gap_ahead_m.unwrap();
        assert!((gap - 10.0).abs() < 1.0, "{gap}");
    }

    #[test]
    fn a_group_stays_together_over_a_shortcut() {
        let (world, ahead, behind) = mates_over_a_shortcut();
        assert!(!surroundings_of(&world, ahead).leave_group);
        assert!(!surroundings_of(&world, behind).leave_group);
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

    #[test]
    fn the_map_gets_its_riders_by_the_kilometre() {
        // 24 for every 8 km, on 5.41 km.
        assert_eq!(roaming_world(24).bot_count(), 16);
    }

    #[test]
    fn a_route_on_the_same_roads_brings_no_more_bots() {
        let again = junction_world_on(vec![], SimConfig::default()).route(SQUARE).clone();
        let world = junction_world_on(
            vec![again],
            SimConfig {
                target_riders: 24,
                bots_roam: true,
                ..SimConfig::default()
            },
        );
        assert_eq!(world.bot_count(), 16);
    }

    #[test]
    fn no_target_means_no_bots() {
        let mut world = roaming_world(0);
        world.join_human("Anna", 70.0);
        ride(&mut world, 60.0, &[]);
        assert_eq!(world.bot_count(), 0);
    }

    #[test]
    fn a_route_without_bots_gets_none_while_the_others_roam() {
        let mut world = roaming_world_with(SimConfig {
            target_riders: 24,
            routes_without_bots: vec!["triangle".into()],
            ..SimConfig::default()
        });
        ride(&mut world, 300.0, &[]);
        assert!(world.bot_count() > 0);
        assert!(world.riders().all(|r| r.route == SQUARE));
    }

    #[test]
    fn bots_start_evenly_over_the_roads() {
        let mut world = roaming_world(0);
        let total = world.ridden_roads().unwrap().length_m();
        let mut starts: BTreeMap<String, f64> = BTreeMap::new();
        for _ in 0..4000 {
            let (route, position) = world.random_spot().unwrap();
            let step = world.routes[route].edge_at(position).unwrap().step;
            let road = world.steps[route][step].key.0 as usize;
            *starts.entry(world.road_names[road].clone()).or_default() += 1.0 / 4000.0;
        }
        for (road, share) in &starts {
            let length = if road == "bd" { 1000.0 * 2f64.sqrt() } else { 1000.0 };
            assert!((share / (length / total) - 1.0).abs() < 0.2, "{road}: {share}");
        }
        assert_eq!(starts.len(), 5);
    }

    #[test]
    fn a_rider_keeps_company_while_bots_come_and_go() {
        let mut world = roaming_world(60);
        let anna = world.join_human_on(TRIANGLE, "Anna", 70.0).unwrap();
        for minute in 0..12 {
            ride(&mut world, 60.0, &[(anna, 180.0)]);
            let (route, at) = world.rider(anna).map(|r| (r.route, r.position)).unwrap();
            let near = world.bots_near(route, at);
            assert!(near >= 4, "minute {minute}: {near} near");
            // 60 for every 8 km.
            assert!(
                world.riders().count() <= 41,
                "minute {minute}: {} riders",
                world.riders().count()
            );
        }
    }

    #[test]
    fn bots_of_another_route_on_my_road_are_company() {
        let mut world = quiet_world(1);
        bot_at(&mut world, TRIANGLE, 400.0);
        assert_eq!(world.bots_near(SQUARE, 300.0), 1);
    }

    #[test]
    fn more_humans_than_the_target_leave_no_room_for_bots() {
        let mut world = roaming_world_with(SimConfig {
            target_riders: 24,
            bot_despawn_distance_m: 0.0,
            ..SimConfig::default()
        });
        for k in 0..30 {
            world.join_human(&format!("Rider {k}"), 70.0);
        }
        ride(&mut world, 5.0, &[]);
        assert_eq!(world.bot_count(), 0);
    }

    /// A bot of the triangle 30 m before `b` that has picked `bd`, and a race called on the square.
    fn bot_called_to_a_race() -> (World, RiderId) {
        let mut world = quiet_world(1);
        world.config.bot_race_share = 1.0;
        world.config.target_riders = 8;
        let id = bot_at(&mut world, TRIANGLE, 970.0);
        world.pick_ways();
        world.riders.get_mut(&id).unwrap().turn = Some(key(&world, "bd", 1));
        world.start_race_on(SQUARE, 1, None).unwrap();
        (world, id)
    }

    #[test]
    fn a_race_asks_the_bots_on_its_roads() {
        let (world, id) = bot_called_to_a_race();
        assert!(world.is_entered(id));
        let bot = world.rider(id).unwrap();
        assert_eq!((bot.route, bot.position.round()), (SQUARE, 970.0));
    }

    #[test]
    fn a_bot_called_to_a_race_drops_its_turn() {
        let (mut world, id) = bot_called_to_a_race();
        ride(&mut world, 4.9, &[]);
        assert_eq!(road_of(&world, id), "bc");
    }

    #[test]
    fn a_race_asks_no_more_bots_than_the_target() {
        let mut world = quiet_world(1);
        world.config.bot_race_share = 1.0;
        for k in 0..20 {
            bot_at(&mut world, TRIANGLE, 20.0 * f64::from(k));
        }
        world.config.target_riders = 8;
        world.start_race_on(SQUARE, 1, None).unwrap();
        assert_eq!(world.entrants(SQUARE).count(), 8);
    }

    #[test]
    fn a_buddy_replaces_a_bot_of_any_route() {
        let mut world = quiet_world(1);
        world.config.target_riders = 1;
        let anna = world.join_human_on(SQUARE, "Anna", 70.0).unwrap();
        let bot = bot_at(&mut world, TRIANGLE, 1500.0);
        assert!(world.spawn_buddy(anna, "Gus Tailwind", None, 0).is_some());
        assert!(world.rider(bot).is_none());
    }

    #[test]
    fn a_bot_on_a_shared_road_counts_on_both_routes() {
        let mut world = quiet_world(1);
        bot_at(&mut world, TRIANGLE, 400.0);
        bot_at(&mut world, TRIANGLE, 1500.0);
        assert_eq!((world.count_on(SQUARE).1, world.count_on(TRIANGLE).1), (1, 2));
    }

    #[test]
    fn a_racing_bot_counts_on_its_own_route_only() {
        let mut world = quiet_world(1);
        let id = bot_at(&mut world, TRIANGLE, 400.0);
        world.start_scheduled_race(TRIANGLE, 1, &[id]).unwrap();
        assert_eq!((world.count_on(SQUARE).1, world.count_on(TRIANGLE).1), (0, 1));
    }

    #[test]
    fn a_bot_notices_a_rider_of_another_route_coming_past() {
        let mut world = quiet_world(1);
        let id = bot_at(&mut world, TRIANGLE, 400.0);
        let human = world.join_human("Ben", 70.0);
        place(&mut world, human, 404.0, 11.0);
        let around = surroundings_of(&world, id);
        assert!(around.passer.is_some_and(|p| p.human));
        assert!((around.human_m.unwrap() - 4.0).abs() < 0.1);
    }

    #[test]
    fn a_race_on_a_route_without_bots_asks_none() {
        let mut world = quiet_world(1);
        world.config.bot_race_share = 1.0;
        world.config.target_riders = 8;
        world.config.routes_without_bots = vec!["square".into()];
        bot_at(&mut world, TRIANGLE, 400.0);
        world.start_race_on(SQUARE, 1, None).unwrap();
        assert_eq!(world.entrants(SQUARE).count(), 0);
    }

    #[test]
    fn a_buddy_does_not_start_inside_a_bot_of_another_route() {
        let mut world = quiet_world(1);
        world.config.target_riders = 1;
        let anna = world.join_human_on(SQUARE, "Anna", 70.0).unwrap();
        place(&mut world, anna, 400.0, 0.0);
        let lane = (world.rider(anna).unwrap().target_lane + 1) % 4;
        let beside = bot_at(&mut world, TRIANGLE, 400.0);
        let rider = world.riders.get_mut(&beside).unwrap();
        (rider.lane, rider.target_lane) = (f64::from(lane), lane);
        bot_at(&mut world, TRIANGLE, 1500.0);
        let buddy = world.spawn_buddy(anna, "Gus Tailwind", None, 0).unwrap();
        let buddy = world.rider(buddy).unwrap();
        assert!(
            buddy.target_lane != lane || (buddy.position - 400.0).abs() > 1.0,
            "at {} in lane {lane}",
            buddy.position
        );
    }
}
