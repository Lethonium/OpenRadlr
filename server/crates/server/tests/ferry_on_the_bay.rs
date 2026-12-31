//! Riders who take the ferry on the bay's own map (#337): from which road they reach its piers, and where
//! they ride on.

use openradlr_server::map_file::load_maps;
use openradlr_server::route_file::RouteFile;
use openradlr_sim::ferry::CROSSING_S;
use openradlr_sim::rng::SplitMix64;
use openradlr_sim::world::{RiderId, SimConfig, World};
use std::path::Path;

const ROUTES: [&str; 4] = ["bay", "over-the-bridge", "beach-round", "island-hopping"];
const DT: f64 = 0.1;

fn bay() -> World {
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../routes");
    let (maps, _) = load_maps(&dir.join("maps"));
    let routes = ROUTES
        .iter()
        .map(|id| {
            RouteFile::load(&dir.join(format!("{id}.json")))
                .unwrap()
                .to_route()
                .unwrap()
        })
        .collect();
    let config = SimConfig {
        target_riders: 0,
        ..SimConfig::default()
    };
    let network = maps.network("bay-island").map(|n| (*n).clone());
    let mut world = World::with_network(routes, network, config, Box::new(SplitMix64::new(3)));
    world.set_ferry_time(210.0);
    world
}

/// The road under a rider.
fn road(world: &World, id: RiderId) -> (String, i8) {
    let at = world.road_of(world.rider(id).unwrap()).unwrap();
    (at.edge.to_owned(), at.dir)
}

/// Rides until `there`, 400 s at most.
fn ride_until(world: &mut World, id: RiderId, there: impl Fn(&World) -> bool) {
    for _ in 0..4000 {
        world.set_telemetry(id, 180.0, None).unwrap();
        world.tick(DT);
        if there(world) {
            return;
        }
    }
    panic!("still on {:?}", road(world, id));
}

/// A rider who comes along `route` on road `edge` (in direction `dir`) and takes the ferry at its end.
fn cross(world: &mut World, route: &str, edge: &str, dir: i8) -> RiderId {
    let index = world.route_index(route).unwrap();
    let id = world.join_human_on(index, "Me", 75.0).unwrap();
    world.allow_ferry(id);
    let step = world
        .route(index)
        .walk()
        .iter()
        .find(|s| s.edge == edge && s.dir == dir);
    let end = step.unwrap_or_else(|| panic!("{route} rides {edge} {dir}")).to;
    world.place_at(id, end - 60.0);
    let place = if edge.starts_with("bay") {
        "bay-jetty"
    } else {
        "beach-harbour"
    };
    world.choose_turn(id, Some(&format!("beach-ferry:{place}"))).unwrap();
    // Nobody jumps on the way down.
    let mut before = world.rider_xy(world.rider(id).unwrap());
    while world.rider(id).unwrap().ferry.is_none() {
        world.set_telemetry(id, 180.0, None).unwrap();
        world.tick(DT);
        let at = world.rider_xy(world.rider(id).unwrap());
        assert!((at.0 - before.0).hypot(at.1 - before.1) < 3.0, "{before:?} to {at:?}");
        before = at;
    }
    world.set_ferry_time(300.1);
    assert!(world.rider(id).unwrap().ferry.unwrap().boat.is_some());
    world.set_ferry_time(300.1 + CROSSING_S);
    assert!(world.rider(id).unwrap().ferry.unwrap().ashore);
    id
}

#[test]
fn who_leaves_island_hopping_on_beach_island_is_on_its_way_home() {
    let mut world = bay();
    let me = cross(&mut world, "island-hopping", "beach-shore", -1);
    ride_until(&mut world, me, |w| w.rider(me).unwrap().off_route.is_none());
    assert_eq!(world.route(world.rider(me).unwrap().route).id(), "island-hopping");
    assert_eq!(road(&world, me), ("bay-shore".into(), 1), "towards the high bridge");
}

#[test]
fn from_beach_round_one_comes_to_the_bay() {
    let mut world = bay();
    let me = cross(&mut world, "beach-round", "beach-west", 1);
    ride_until(&mut world, me, |w| w.rider(me).unwrap().off_route.is_none());
    assert_eq!(world.route(world.rider(me).unwrap().route).id(), "bay");
}

#[test]
fn from_the_bay_one_comes_to_beach_round() {
    for (edge, dir) in [("bay-shore", -1), ("bay-south", -1)] {
        let mut world = bay();
        let me = cross(&mut world, "bay", edge, dir);
        ride_until(&mut world, me, |w| w.rider(me).unwrap().off_route.is_none());
        assert_eq!(world.route(world.rider(me).unwrap().route).id(), "beach-round");
        assert_eq!(road(&world, me), ("beach-shore".into(), 1));
    }
}

#[test]
fn off_the_jetty_one_turns_onto_the_path_before_its_junction() {
    let mut world = bay();
    let me = cross(&mut world, "beach-round", "beach-west", 1);
    let mut before = world.rider_xy(world.rider(me).unwrap());
    ride_until(&mut world, me, |w| w.rider(me).unwrap().off_route.is_none());
    let network_xy = world.rider_xy(world.rider(me).unwrap());
    // 13 m west of the junction at (-116.8, -191.9), and never closer to it.
    assert!((network_xy.0 - -128.9).abs() < 3.0, "{network_xy:?}");
    for _ in 0..50 {
        world.tick(DT);
        let at = world.rider_xy(world.rider(me).unwrap());
        assert!(at.0 <= before.0.max(-126.0), "not back towards the junction: {at:?}");
        before = at;
    }
}

#[test]
fn the_other_road_can_be_picked_on_the_jetty() {
    let mut world = bay();
    let me = cross(&mut world, "beach-round", "beach-west", 1);
    world.choose_turn(me, Some("bay-south")).unwrap();
    ride_until(&mut world, me, |w| road(w, me).0 == "bay-south");
}

#[test]
fn who_picks_the_ferry_too_late_to_turn_rides_on_to_the_junction_first() {
    let mut world = bay();
    let bay = world.route_index("bay").unwrap();
    let me = world.join_human_on(bay, "Me", 75.0).unwrap();
    world.allow_ferry(me);
    let shore = world
        .route(bay)
        .walk()
        .iter()
        .find(|s| s.edge == "bay-shore" && s.dir == -1)
        .unwrap()
        .to;
    world.place_at(me, shore - 8.0);
    world.choose_turn(me, Some("beach-ferry:bay-jetty")).unwrap();
    ride_until(&mut world, me, |w| road(w, me).0.starts_with("beach-ferry"));
    let at = world.road_of(world.rider(me).unwrap()).unwrap();
    assert!(at.offset < 3.0, "from its beginning: {}", at.offset);
}
