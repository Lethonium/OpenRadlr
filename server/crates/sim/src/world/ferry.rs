//! Riders on the ferry (#337): waiting at a pier's end, on board, and ashore again.

use super::{OffRoute, Rider, RiderId, Roads, World, WorldError};
use crate::ferry::{boat_at, Whereabouts, BOATS, EVERY_S, ROUND_S};
use std::collections::BTreeMap;

/// Whoever stands this close to a pier's end waits for the boat (metres).
const AT_THE_END_M: f64 = 0.05;
/// After landing one rides off by pedalling this hard for this long.
const PUSH_W: f64 = 30.0;
const PUSH_S: f64 = 2.0;

/// A rider who takes the ferry.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct FerryRide {
    /// Which of the network's ferries.
    pub ferry: usize,
    /// The side whose pier they stand on, or left.
    pub side: usize,
    /// Counts from 0; the lowest one free on the pier, kept on board.
    pub place: u8,
    /// The boat they are on.
    pub boat: Option<u8>,
    /// Landed, and not ridden off yet.
    pub ashore: bool,
    /// How long they have been pedalling since they landed (seconds).
    pushed_s: f64,
}

impl Rider {
    /// Rides off after landing, or turns round on the pier; refused at sea.
    pub(super) fn leave_ferry(&mut self) -> Result<(), WorldError> {
        let Some(ferry) = self.ferry else {
            return Ok(());
        };
        if ferry.boat.is_some() {
            return Err(WorldError::OnBoard);
        }
        if let Some(off) = self.off_route.as_mut().filter(|_| !ferry.ashore) {
            (off.road.1, off.offset) = (-1, 0.0);
        }
        self.ferry = None;
        self.parked = false;
        Ok(())
    }

    /// Off the pier or the boat and back on their route, for an event that puts them on its start line.
    pub(super) fn fetch_from_ferry(&mut self) {
        if self.ferry.take().is_some() {
            self.off_route = None;
            self.parked = self.workout;
        }
    }

    /// Whether the rider stands for the ferry this tick. One who has landed and pedals leaves.
    pub(super) fn on_ferry(&mut self, dt: f64) -> bool {
        let Some(ferry) = &mut self.ferry else {
            return false;
        };
        (self.speed, self.accel) = (0.0, 0.0);
        ferry.pushed_s = if ferry.ashore && self.power >= PUSH_W {
            ferry.pushed_s + dt
        } else {
            0.0
        };
        if ferry.pushed_s >= PUSH_S {
            self.ferry = None;
            self.parked = false;
        }
        true
    }
}

impl World {
    /// The rider's app knows the ferry, so they may turn onto a pier.
    pub fn allow_ferry(&mut self, id: RiderId) {
        if let Some(rider) = self.riders.get_mut(&id) {
            rider.may_ferry = true;
        }
    }

    pub(super) fn takes_ferry(&self, rider: &Rider) -> bool {
        self.roads().takes_ferry(rider)
    }

    /// Seconds into the ferries' round, on a map that has any.
    pub fn ferry_time(&self) -> Option<f64> {
        let network = self.network.as_ref()?;
        self.ferry_round_s.filter(|_| !network.ferries().is_empty())
    }

    /// Tells the ferries the time (see [`crate::ferry::into_round`]): boats that leave meanwhile take
    /// along who waits, boats that arrive put their passengers ashore.
    pub fn set_ferry_time(&mut self, round_s: f64) {
        let before = self.ferry_round_s.replace(round_s);
        let slot = |t: f64| (t / EVERY_S) as usize;
        // A clock that is set back a little, or very far on, is no departure.
        let on = before.filter(|&t| (round_s - t).rem_euclid(ROUND_S) < EVERY_S);
        if on.is_some_and(|t| slot(t) != slot(round_s)) {
            for ferry in self.riders.values_mut().filter_map(|r| r.ferry.as_mut()) {
                if !ferry.ashore && ferry.boat.is_none() {
                    ferry.boat = Some(((slot(round_s) + ferry.side) % BOATS) as u8);
                }
            }
        }
        self.land(round_s);
    }

    fn land(&mut self, round_s: f64) {
        let Some(network) = &self.network else {
            return;
        };
        let landed: Vec<RiderId> = self
            .riders
            .values()
            .filter(|r| {
                r.ferry
                    .is_some_and(|f| match f.boat.map(|boat| boat_at(round_s, boat.into())) {
                        Some(Whereabouts::Sailing { from, .. }) => from != f.side,
                        Some(Whereabouts::Moored { .. }) => true,
                        None => false,
                    })
            })
            .map(|r| r.id)
            .collect();
        for id in landed {
            let Some(ferry) = self.riders.get(&id).and_then(|r| r.ferry) else {
                continue;
            };
            let side = 1 - ferry.side;
            let place = self.free_place(ferry.ferry, side);
            if let (Some(rider), Some(pier)) = (self.riders.get_mut(&id), network.pier_of(ferry.ferry, side)) {
                rider.off_route = Some(OffRoute {
                    road: (pier, -1),
                    offset: 0.0,
                });
                rider.turn = None;
                rider.ferry = Some(FerryRide {
                    side,
                    place,
                    boat: None,
                    ashore: true,
                    pushed_s: 0.0,
                    ..ferry
                });
            }
        }
    }

    /// The lowest place that nobody has on a pier.
    fn free_place(&self, ferry: usize, side: usize) -> u8 {
        let on_pier = |f: &FerryRide| (f.ferry, f.side, f.boat) == (ferry, side, None);
        let taken: Vec<u8> = self
            .riders
            .values()
            .filter_map(|r| r.ferry.filter(on_pier))
            .map(|f| f.place)
            .collect();
        (0..u8::MAX).find(|place| !taken.contains(place)).unwrap_or(u8::MAX)
    }

    /// Whoever has reached a pier's end waits there from now on.
    pub(super) fn queue_at_piers(&mut self) {
        let Some(network) = self.network.as_ref().filter(|n| !n.ferries().is_empty()) else {
            return;
        };
        let arrived: BTreeMap<RiderId, (usize, usize)> = self
            .riders
            .values()
            .filter(|r| r.ferry.is_none() && self.takes_ferry(r))
            .filter_map(|r| {
                let off = r.off_route.filter(|off| off.road.1 > 0)?;
                let pier = network.pier(off.road.0)?;
                let left = network.edge(off.road.0).length() - off.offset;
                (left <= AT_THE_END_M).then_some((r.id, pier))
            })
            .collect();
        for (id, (ferry, side)) in arrived {
            let place = self.free_place(ferry, side);
            if let Some(rider) = self.riders.get_mut(&id) {
                rider.speed = 0.0;
                rider.parked = true;
                rider.rest = None;
                rider.turn = None;
                rider.ferry = Some(FerryRide {
                    ferry,
                    side,
                    place,
                    boat: None,
                    ashore: false,
                    pushed_s: 0.0,
                });
            }
        }
    }
}

impl Roads<'_> {
    /// The most a rider on their way out on a pier may ride, so that they stop at its end (m/s).
    pub(super) fn pier_hold(&self, rider: &Rider, brake_mps2: f64, dt: f64) -> Option<f64> {
        let (network, off) = (self.network?, rider.off_route.filter(|off| off.road.1 > 0)?);
        network.pier(off.road.0)?;
        let left = (network.edge(off.road.0).length() - off.offset - AT_THE_END_M / 2.0).max(0.0);
        Some((2.0 * brake_mps2 * left).sqrt().min(left / dt))
    }

    /// Where the boat is that the rider is on.
    pub(super) fn boat_xy(&self, rider: &Rider) -> Option<(f64, f64)> {
        let ferry = rider.ferry?;
        let line = self.network?.ferries().get(ferry.ferry)?;
        match boat_at(self.ferry_round_s?, ferry.boat?.into()) {
            Whereabouts::Sailing { from, share } => Some(line.position(from, share)),
            Whereabouts::Moored { side } => Some(line.position(side, 0.0)),
        }
    }

    /// Between a pier and the road it runs along at first, riders turn before the place where both begin
    /// (see [`crate::network::Network::corner`]). Whether the rider did.
    pub(super) fn turn_corner(&self, rider: &mut Rider, advance: f64) -> bool {
        let (Some(network), Some((key, at))) = (self.network, self.current(rider)) else {
            return false;
        };
        let next = rider.turn.or_else(|| self.default_next(rider, key));
        let Some((next, shared)) = next.and_then(|next| network.corner(key, next)) else {
            return false;
        };
        let left = self.length(rider, key) - shared - at;
        // Who picks it too late rides on to the place.
        if left < 0.0 || advance < left {
            return false;
        }
        let route = &self.routes[rider.route];
        let on_route = rider.off_route.is_none();
        let from = route.edge_at(rider.position).filter(|_| on_route).map(|at| at.step);
        rider.turn = None;
        rider.position += advance;
        self.enter(rider, next, shared + advance - left, from);
        true
    }
}

#[cfg(test)]
mod tests {
    use crate::ferry::{EndSpec, FerrySpec, CROSSING_S};
    use crate::route::{Gap, Point, Route, RouteSpec, WalkStep};
    use crate::vehicle::VehicleKind;
    use crate::world::tests::{gap_of, junction_world, junction_world_over, place, ride, DT};
    use crate::world::{RiderId, SimConfig, World, WorldError};

    const PIER_M: f64 = 40.0;

    /// The square and the triangle with a ferry from b, straight on from a, to d.
    fn ferry_world() -> World {
        ferry_world_down(0.0)
    }

    /// The same with piers that go so many metres down to the water.
    fn ferry_world_down(drop: f64) -> World {
        ferry_world_with(drop, vec![])
    }

    /// The route number of the first extra route.
    const TOUR: usize = 2;

    fn route(id: &str, points: &[(f64, f64)], walk: &[(&str, i8)], gaps: Vec<Gap>) -> Route {
        let mut at = 0.0;
        let spec = RouteSpec {
            id: id.into(),
            name: id.into(),
            lanes: 4,
            seed: 1,
            points: points.iter().map(|&(x, y)| Point::new(x, y, 0.0)).collect(),
            markers: vec![],
            walk: walk
                .iter()
                .map(|&(edge, dir)| {
                    let length = if edge == "bd" { 1000.0 * 2f64.sqrt() } else { 1000.0 };
                    at += length;
                    WalkStep {
                        edge: edge.into(),
                        dir,
                        from: at - length,
                        to: at,
                        length,
                    }
                })
                .collect(),
            gaps,
        };
        Route::new(spec).unwrap()
    }

    /// From a to b, by ferry to d, and back over c and b: 4 km, by road along b-d.
    fn tour() -> Route {
        let gap = Gap {
            point: 1,
            ferry: "boat".into(),
            around: vec![("bd".into(), 1)],
        };
        route(
            "tour",
            &[
                (0.0, 0.0),
                (1000.0, 0.0),
                (0.0, 1000.0),
                (1000.0, 1000.0),
                (1000.0, 0.0),
            ],
            &[("ab", 1), ("cd", -1), ("bc", -1), ("ab", -1)],
            vec![gap],
        )
    }

    fn tour_world() -> World {
        ferry_world_with(0.0, vec![tour()])
    }

    /// A rider on the tour, 10 m before its ferry.
    fn on_tour(world: &mut World, name: &str) -> RiderId {
        let id = world.join_human_on(TOUR, name, 75.0).unwrap();
        world.allow_ferry(id);
        place(world, id, 990.0, 8.0);
        id
    }

    /// Next road, as the app is told.
    fn next(world: &World, id: RiderId) -> (String, i8) {
        let (edge, dir) = world.next_road_of(world.rider(id).unwrap()).unwrap();
        (edge.to_owned(), dir)
    }

    fn ferry_world_with(drop: f64, extra: Vec<Route>) -> World {
        let end = |place: &str, onto: &str, (x, y): (f64, f64), seawards: f64| EndSpec {
            place: place.into(),
            onto: onto.into(),
            shared: 0.0,
            pier: vec![Point::new(x, y, 0.0), Point::new(x + seawards, y, -drop)],
        };
        let spec = FerrySpec {
            id: "boat".into(),
            name: "Boat".into(),
            ends: [
                end("b", "bc", (1000.0, 0.0), PIER_M),
                end("d", "da", (0.0, 1000.0), -PIER_M),
            ],
            lines: [
                vec![(1050.0, 0.0), (1050.0, 1050.0), (-50.0, 1050.0)],
                vec![(-50.0, 1050.0), (1050.0, 0.0)],
            ],
        };
        let mut world = junction_world_over(
            |network| network.with_ferries(vec![spec]).unwrap(),
            extra,
            SimConfig {
                target_riders: 0,
                race_countdown_s: 5.0,
                ..SimConfig::default()
            },
        );
        world.set_ferry_time(210.0);
        world
    }

    fn join(world: &mut World, name: &str) -> RiderId {
        let id = world.join_human(name, 75.0);
        world.allow_ferry(id);
        id
    }

    /// A rider who waits at the end of the pier at b.
    fn waiting(world: &mut World, name: &str) -> RiderId {
        let id = join(world, name);
        place(world, id, 990.0, 8.0);
        world.choose_turn(id, Some("boat:b")).unwrap();
        ride(world, 20.0, &[(id, 200.0)]);
        assert!(world.rider(id).unwrap().ferry.is_some(), "{name} waits");
        id
    }

    fn road(world: &World, id: RiderId) -> (String, i8, f64) {
        let at = world.road_of(world.rider(id).unwrap()).unwrap();
        (at.edge.to_owned(), at.dir, at.offset)
    }
    fn boat(world: &World, id: RiderId) -> Option<u8> {
        world.rider(id).unwrap().ferry.and_then(|f| f.boat)
    }

    #[test]
    fn the_trainer_feels_no_slope_from_the_piers_end_until_riding_off() {
        let mut world = ferry_world_down(2.0);
        let me = join(&mut world, "Me");
        place(&mut world, me, 990.0, 8.0);
        world.choose_turn(me, Some("boat:b")).unwrap();
        ride(&mut world, 3.0, &[(me, 200.0)]);
        assert!(world.grade_for(me).unwrap() < -4.0, "down the pier");
        ride(&mut world, 17.0, &[(me, 200.0)]);
        assert_eq!(world.grade_for(me), Some(0.0), "waiting");
        world.set_ferry_time(301.0);
        assert_eq!(world.grade_for(me), Some(0.0), "on board");
        world.set_ferry_time(505.0);
        assert_eq!(world.grade_for(me), Some(0.0), "ashore");
        world.unpark(me).unwrap();
        ride(&mut world, 3.0, &[(me, 200.0)]);
        assert!(world.grade_for(me).unwrap() > 4.0, "up the pier");
    }

    #[test]
    fn nobody_ends_up_on_the_pier_without_picking_it() {
        let mut world = ferry_world();
        let me = join(&mut world, "Me");
        // Off every route: back along b-c, then straight on, round and round.
        let stray = join(&mut world, "Stray");
        place(&mut world, stray, 1990.0, 8.0);
        world.choose_turn(stray, Some("cd")).unwrap();
        for _ in 0..(1500.0 / 1.0) as usize {
            ride(&mut world, 1.0, &[(me, 300.0), (stray, 300.0)]);
            for id in [me, stray] {
                assert!(!road(&world, id).0.starts_with("boat"));
            }
        }
        assert!(world.rider(me).unwrap().odometer > 8000.0, "two laps");
    }

    #[test]
    fn the_ferry_is_refused_for_bots_old_apps_races_events_and_vehicles() {
        let mut world = ferry_world();
        let me = world.join_human("Me", 75.0);
        place(&mut world, me, 900.0, 8.0);
        assert_eq!(
            world.choose_turn(me, Some("boat:b")),
            Err(WorldError::NoSuchTurn),
            "an old app"
        );
        world.allow_ferry(me);
        assert_eq!(
            world.choose_turn(me, Some("boat:d")),
            Err(WorldError::NoSuchTurn),
            "the other side"
        );
        world.choose_turn(me, Some("boat:b")).unwrap();
        world.lock_turns(me, true);
        assert_eq!(world.rider(me).unwrap().turn, None, "an event drops the pick");
        assert_eq!(world.choose_turn(me, Some("boat:b")), Err(WorldError::Racing));
        world.lock_turns(me, false);
        world
            .create_vehicle(me, VehicleKind::Tandem, false, &|_| false)
            .unwrap();
        assert_eq!(
            world.choose_turn(me, Some("boat:b")),
            Err(WorldError::NoSuchTurn),
            "a tandem"
        );
        world.leave_vehicle(me);
        world.start_race(1, Some(me)).unwrap();
        assert_eq!(world.choose_turn(me, Some("boat:b")), Err(WorldError::Racing));
    }

    #[test]
    fn a_fast_rider_stops_on_the_pier() {
        let mut world = ferry_world();
        let me = join(&mut world, "Me");
        place(&mut world, me, 999.0, 15.0);
        world.choose_turn(me, Some("boat:b")).unwrap();
        for _ in 0..400 {
            world.set_telemetry(me, 600.0, None).unwrap();
            world.tick(DT);
            let (edge, dir, offset) = road(&world, me);
            assert!(
                edge == "ab" || (edge == "boat:b" && dir == 1 && offset <= PIER_M),
                "{edge} {offset}"
            );
        }
        let rider = world.rider(me).unwrap();
        assert!(rider.speed == 0.0 && rider.parked);
        assert!(road(&world, me).2 > PIER_M - 0.1);
        let ferry = rider.ferry.unwrap();
        assert_eq!(
            (ferry.ferry, ferry.side, ferry.place, ferry.boat, ferry.ashore),
            (0, 0, 0, None, false)
        );
    }

    #[test]
    fn the_boat_takes_along_who_stands_there() {
        for (departure, boat_no) in [(300.0, 1), (0.0, 0)] {
            let mut world = ferry_world();
            let me = waiting(&mut world, "Me");
            world.set_ferry_time(departure - 0.05 + if departure == 0.0 { 600.0 } else { 0.0 });
            assert_eq!(boat(&world, me), None, "not yet");
            world.set_ferry_time(departure + 0.05);
            assert_eq!(boat(&world, me), Some(boat_no));
            world.set_ferry_time(departure + CROSSING_S / 2.0);
            let (x, y) = world.rider_xy(world.rider(me).unwrap());
            assert!(
                (x - 1050.0).abs() < 60.0 && (y - 1050.0).abs() < 60.0,
                "half-way: {x}, {y}"
            );
            world.set_ferry_time(departure + CROSSING_S + 0.05);
            let ferry = world.rider(me).unwrap().ferry.unwrap();
            assert_eq!((ferry.boat, ferry.side, ferry.ashore), (None, 1, true));
            assert_eq!(road(&world, me), ("boat:d".into(), -1, 0.0));
        }
    }

    #[test]
    fn from_the_other_side_the_other_boat_leaves() {
        let mut world = ferry_world();
        let me = waiting(&mut world, "Me");
        world.set_ferry_time(300.05);
        world.set_ferry_time(505.0);
        // Out of the boat and straight back into the queue: round on the pier is no way, so ride off and on again.
        ride(&mut world, 15.0, &[(me, 200.0)]);
        assert_eq!(road(&world, me).0, "da");
        let d = world.riders.get_mut(&me).unwrap();
        (d.position, d.route, d.off_route) = (2990.0, 0, None);
        world.choose_turn(me, Some("boat:d")).unwrap();
        ride(&mut world, 20.0, &[(me, 200.0)]);
        assert_eq!(world.rider(me).unwrap().ferry.unwrap().side, 1);
        world.set_ferry_time(599.0);
        world.set_ferry_time(0.05);
        assert_eq!(boat(&world, me), Some(1));
    }

    #[test]
    fn who_still_rolls_takes_the_next_boat() {
        let mut world = ferry_world();
        let me = join(&mut world, "Me");
        place(&mut world, me, 999.0, 6.0);
        world.choose_turn(me, Some("boat:b")).unwrap();
        ride(&mut world, 2.0, &[(me, 200.0)]);
        assert_eq!(road(&world, me).0, "boat:b");
        world.set_ferry_time(299.9);
        world.set_ferry_time(300.1);
        ride(&mut world, 20.0, &[(me, 200.0)]);
        assert_eq!(boat(&world, me), None);
        assert!(world.rider(me).unwrap().ferry.is_some(), "waits now");
        for t in [400.0, 599.0, 0.1] {
            world.set_ferry_time(t);
        }
        assert_eq!(boat(&world, me), Some(0));
    }

    #[test]
    fn places_are_filled_from_the_lowest() {
        let mut world = ferry_world();
        let [_, second, _] = ["A", "B", "C"].map(|name| waiting(&mut world, name));
        let places = |world: &World| -> Vec<u8> { world.riders().filter_map(|r| r.ferry).map(|f| f.place).collect() };
        assert_eq!(places(&world), [0, 1, 2]);
        world.unpark(second).unwrap();
        ride(&mut world, 1.0, &[]);
        assert_eq!(places(&world), [0, 2]);
        let next = waiting(&mut world, "D");
        assert_eq!(world.rider(next).unwrap().ferry.unwrap().place, 1);
    }

    #[test]
    fn those_who_land_get_places_beside_those_who_wait_there() {
        let mut world = ferry_world();
        let [me, other] = ["Me", "Other"].map(|name| waiting(&mut world, name));
        world.set_ferry_time(300.05);
        // Meanwhile somebody waits at d.
        let there = join(&mut world, "There");
        place(&mut world, there, 2990.0, 6.0);
        world.choose_turn(there, Some("boat:d")).unwrap();
        ride(&mut world, 25.0, &[(there, 200.0)]);
        assert_eq!(world.rider(there).unwrap().ferry.unwrap().place, 0);
        world.set_ferry_time(505.0);
        assert_eq!(
            [me, other].map(|id| world.rider(id).unwrap().ferry.unwrap().place),
            [1, 2]
        );
    }

    #[test]
    fn sixty_riders_are_all_taken_along() {
        let mut world = ferry_world();
        let all: Vec<RiderId> = (0..60).map(|i| join(&mut world, &format!("R{i}"))).collect();
        for &id in &all {
            place(&mut world, id, 995.0, 5.0);
            world.choose_turn(id, Some("boat:b")).unwrap();
        }
        let pedal: Vec<(RiderId, f64)> = all.iter().map(|&id| (id, 150.0)).collect();
        ride(&mut world, 60.0, &pedal);
        let mut places: Vec<u8> = world.riders().map(|r| r.ferry.expect("waits").place).collect();
        places.sort_unstable();
        assert_eq!(places, (0..60).collect::<Vec<u8>>());
        world.set_ferry_time(300.05);
        assert!(all.iter().all(|&id| boat(&world, id) == Some(1)));
    }

    #[test]
    fn nothing_is_counted_on_the_way() {
        let mut world = ferry_world();
        let me = waiting(&mut world, "Me");
        let (position, odometer) = {
            let r = world.rider(me).unwrap();
            (r.position, r.odometer)
        };
        for t in [299.0, 300.1, 350.0, 400.0, 499.0, 501.0] {
            world.set_ferry_time(t);
            ride(&mut world, 1.0, &[(me, 200.0)]);
            let r = world.rider(me).unwrap();
            assert_eq!((r.position, r.odometer, r.speed), (position, odometer, 0.0), "at {t}");
        }
        assert!(world.rider(me).unwrap().ferry.unwrap().ashore);
    }

    #[test]
    fn unpark_on_the_pier_turns_round_and_on_board_is_refused() {
        let mut world = ferry_world();
        let me = waiting(&mut world, "Me");
        world.unpark(me).unwrap();
        assert_eq!(road(&world, me), ("boat:b".into(), -1, 0.0));
        let rider = world.rider(me).unwrap();
        assert!(!rider.parked && rider.ferry.is_none());
        ride(&mut world, 20.0, &[(me, 200.0)]);
        assert_eq!(road(&world, me).0, "bc", "back on the square");

        let mut world = ferry_world();
        let me = waiting(&mut world, "Me");
        world.set_ferry_time(300.05);
        assert_eq!(world.unpark(me), Err(WorldError::OnBoard));
        assert_eq!(world.choose_turn(me, Some("bc")), Err(WorldError::NoSuchTurn));
        assert_eq!(boat(&world, me), Some(1));
    }

    #[test]
    fn after_landing_one_rides_off_by_pedalling() {
        let mut world = ferry_world();
        let me = waiting(&mut world, "Me");
        world.set_ferry_time(300.05);
        world.set_ferry_time(505.0);
        ride(&mut world, 5.0, &[(me, 10.0)]);
        assert!(world.rider(me).unwrap().parked, "legs that hardly turn");
        ride(&mut world, 1.0, &[(me, 150.0)]);
        assert!(world.rider(me).unwrap().parked, "a first push");
        ride(&mut world, 1.5, &[(me, 150.0)]);
        let rider = world.rider(me).unwrap();
        assert!(!rider.parked && rider.ferry.is_none() && rider.speed > 0.0);
        ride(&mut world, 20.0, &[(me, 200.0)]);
        assert_eq!(road(&world, me).0, "da");
        assert_eq!(world.rider(me).unwrap().off_route, None, "on the square again");
    }

    #[test]
    fn after_landing_one_can_also_press_ride_on_or_pick_the_other_road() {
        let mut world = ferry_world();
        let me = waiting(&mut world, "Me");
        world.set_ferry_time(300.05);
        world.set_ferry_time(505.0);
        world.choose_turn(me, Some("cd")).unwrap();
        world.unpark(me).unwrap();
        assert!(!world.rider(me).unwrap().parked);
        ride(&mut world, 20.0, &[(me, 200.0)]);
        assert_eq!(road(&world, me).0, "cd");
    }

    #[test]
    fn a_race_or_an_event_fetches_its_rider_from_the_boat() {
        let mut world = ferry_world();
        let me = waiting(&mut world, "Me");
        world.set_ferry_time(300.05);
        assert_eq!(world.join_race(me), Err(WorldError::OffRoute));
        world.lock_turns(me, true);
        world.line_up(0, &[me]);
        let rider = world.rider(me).unwrap();
        assert!(rider.ferry.is_none() && rider.off_route.is_none() && !rider.parked);
        assert_eq!(road(&world, me).0, "ab");
    }

    #[test]
    fn a_pause_on_the_pier_changes_nothing() {
        let mut world = ferry_world();
        let me = waiting(&mut world, "Me");
        let before = world.rider(me).unwrap().ferry;
        world.park(me).unwrap();
        world.park_at(me, "bench").unwrap();
        let rider = world.rider(me).unwrap();
        assert_eq!((rider.ferry, rider.rest.clone()), (before, None));
        world.set_ferry_time(300.05);
        assert_eq!(boat(&world, me), Some(1));
        assert_eq!(world.start_workout(me), Err(WorldError::PauseRejected));
        assert_eq!(
            world.create_vehicle(me, VehicleKind::Tandem, false, &|_| false),
            Err(WorldError::OnBoard)
        );
    }

    #[test]
    fn a_jump_of_the_clock_lands_everybody() {
        let mut world = ferry_world();
        let me = waiting(&mut world, "Me");
        world.set_ferry_time(300.05);
        world.set_ferry_time(590.0);
        assert!(world.rider(me).unwrap().ferry.unwrap().ashore);
        // Over the departure and the landing at once, too.
        let mut world = ferry_world();
        let me = waiting(&mut world, "Me");
        world.set_ferry_time(504.0);
        assert!(world.rider(me).unwrap().ferry.unwrap().ashore);
    }

    #[test]
    fn a_clock_set_back_a_moment_takes_nobody_along() {
        let mut world = ferry_world();
        world.set_ferry_time(300.2);
        let me = waiting(&mut world, "Me");
        world.set_ferry_time(299.9);
        assert_eq!(boat(&world, me), None);
        assert!(!world.rider(me).unwrap().ferry.unwrap().ashore);
    }

    #[test]
    fn at_the_gap_the_ferry_is_the_way_without_a_pick() {
        let mut world = tour_world();
        let me = on_tour(&mut world, "Me");
        assert_eq!(next(&world, me), ("boat:b".into(), 1));
        ride(&mut world, 20.0, &[(me, 200.0)]);
        assert_eq!(world.rider(me).unwrap().ferry.map(|f| f.side), Some(0), "waits");
    }

    #[test]
    fn after_landing_one_is_on_the_route_behind_the_gap() {
        let mut world = tour_world();
        let me = on_tour(&mut world, "Me");
        ride(&mut world, 20.0, &[(me, 200.0)]);
        world.set_ferry_time(300.05);
        world.set_ferry_time(505.0);
        assert_eq!(next(&world, me), ("cd".into(), -1), "not the way the pier leads");
        while road(&world, me).0 != "cd" {
            ride(&mut world, DT, &[(me, 200.0)]);
        }
        let into = road(&world, me).2;
        ride(&mut world, 3.0, &[(me, 200.0)]);
        let rider = world.rider(me).unwrap();
        assert!(into < 1.0 && (rider.route, rider.off_route) == (TOUR, None));
        assert!((1000.0..1040.0).contains(&rider.position), "{}", rider.position);
        assert_eq!(next(&world, me), ("bc".into(), -1));
    }

    #[test]
    fn nobody_drafts_over_the_sea() {
        let mut world = tour_world();
        let me = on_tour(&mut world, "Me");
        let other = on_tour(&mut world, "Other");
        assert!(
            gap_of(&world, other).is_none() && gap_of(&world, me).is_none(),
            "side by side"
        );
        place(&mut world, other, 995.0, 8.0);
        assert!(gap_of(&world, me).is_some());
        place(&mut world, other, 1005.0, 8.0);
        assert_eq!(gap_of(&world, me), None);
        place(&mut world, me, 1001.0, 8.0);
        assert!(gap_of(&world, me).is_some(), "both across");
    }

    #[test]
    fn the_pick_can_change_until_the_turn() {
        let mut world = tour_world();
        let me = on_tour(&mut world, "Me");
        for (pick, told) in [("bd", ("bd", 1)), ("boat:b", ("boat:b", 1)), ("bd", ("bd", 1))] {
            world.choose_turn(me, Some(pick)).unwrap();
            assert_eq!(next(&world, me), (told.0.into(), told.1));
        }
        ride(&mut world, 5.0, &[(me, 200.0)]);
        assert_eq!(road(&world, me).0, "bd");
    }

    #[test]
    fn who_gives_up_waiting_on_the_pier_goes_round_by_road() {
        let mut world = tour_world();
        let me = on_tour(&mut world, "Me");
        ride(&mut world, 20.0, &[(me, 200.0)]);
        world.unpark(me).unwrap();
        assert_eq!(next(&world, me), ("bd".into(), 1));
        ride(&mut world, 300.0, &[(me, 200.0)]);
        assert_eq!(world.rider(me).unwrap().route, TOUR);
        assert!(world.rider(me).unwrap().position > 1000.0, "behind the ferry");
    }

    #[test]
    fn who_may_not_take_the_ferry_goes_round_by_road() {
        let mut world = tour_world();
        let me = on_tour(&mut world, "Me");
        world
            .create_vehicle(me, VehicleKind::Tandem, false, &|_| false)
            .unwrap();
        assert_eq!(next(&world, me), ("bd".into(), 1));
        ride(&mut world, 10.0, &[(me, 200.0)]);
        assert_eq!(road(&world, me).0, "bd");
    }

    #[test]
    fn a_rider_back_on_an_own_road_goes_on_at_the_next_time_it_is_ridden() {
        let (a, b, c, d) = ((0.0, 0.0), (1000.0, 0.0), (1000.0, 1000.0), (0.0, 1000.0));
        let twice = route(
            "twice",
            &[a, b, d, a, b, c, d, b, c, d],
            &[
                ("ab", 1),
                ("bd", 1),
                ("da", 1),
                ("ab", 1),
                ("bc", 1),
                ("cd", 1),
                ("bd", -1),
                ("bc", 1),
                ("cd", 1),
                ("da", 1),
            ],
            vec![],
        );
        let second = (twice.walk()[5].to, twice.walk()[9].from);
        let mut world = ferry_world_with(0.0, vec![twice]);
        let me = world.join_human_on(TOUR, "Me", 75.0).unwrap();
        place(&mut world, me, second.0 - 5.0, 8.0);
        world.choose_turn(me, Some("da")).unwrap();
        ride(&mut world, 2.0, &[(me, 200.0)]);
        let position = world.rider(me).unwrap().position;
        assert!((second.1..second.1 + 30.0).contains(&position), "{position}");
    }

    #[test]
    fn nobody_is_put_on_a_route_with_a_crossing_by_turning() {
        let mut world = tour_world();
        let me = world.join_human_on(1, "Me", 75.0).unwrap();
        place(&mut world, me, 1000.0 + 1000.0 * 2f64.sqrt() - 5.0, 8.0);
        world.choose_turn(me, Some("cd")).unwrap();
        ride(&mut world, 2.0, &[(me, 200.0)]);
        assert_eq!(road(&world, me).0, "cd");
        let rider = world.rider(me).unwrap();
        assert!(rider.route == 1 && rider.off_route.is_some(), "on the road only");
    }

    #[test]
    fn a_race_on_the_way_round_is_ridden_to_its_end() {
        let mut world = tour_world();
        let me = on_tour(&mut world, "Me");
        world.choose_turn(me, Some("bd")).unwrap();
        ride(&mut world, 5.0, &[(me, 200.0)]);
        assert_eq!(next(&world, me), ("cd".into(), -1));
        world.start_race(1, Some(me)).unwrap();
        assert_eq!(next(&world, me), ("da".into(), 1), "the triangle's");
    }

    #[test]
    fn a_map_without_a_ferry_has_no_ferry_time() {
        let mut world = junction_world();
        world.set_ferry_time(10.0);
        assert_eq!(world.ferry_time(), None);
        let mut world = ferry_world();
        world.set_ferry_time(10.0);
        assert_eq!(world.ferry_time(), Some(10.0));
    }
}
