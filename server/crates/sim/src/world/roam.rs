//! Bots that belong to the roads of a map instead of to one route: they ride
//! every road a route rides and choose their way at the junctions (ADR 0063).
//! Such a bot is on some route at any moment; only which one changes.

use super::{distance, Rider, RouteIndex, Step, World};
use crate::network::{Network, RoadKey};
use crate::route::Route;
use std::collections::BTreeMap;

/// The lines of two routes meet to within a few metres at a junction. Where
/// they lie further apart than this, bots don't change from one to the other.
const MAX_STEP_M: f64 = 5.0;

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
}

#[cfg(test)]
mod tests {
    use super::super::tests::{junction_world_on, place};
    use super::super::{SimConfig, World};
    use super::*;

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

    /// A lone bot at `position` of `route`.
    fn bot_at(world: &mut World, route: RouteIndex, position: f64) -> crate::world::RiderId {
        let id = world.spawn_bot_matched(route, &[2.5], (0.0, 0.0));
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
}
