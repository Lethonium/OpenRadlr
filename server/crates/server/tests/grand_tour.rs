//! The Grand Tour: a route with a ferry crossing in it, on the bay's own map.

use futures_util::{SinkExt, StreamExt};
use openradlr_server::app;
use openradlr_server::config::{Config, EventsSetting};
use openradlr_server::map_file::load_maps;
use openradlr_server::route_file::RouteFile;
use openradlr_sim::ferry::ROUND_S;
use openradlr_sim::rng::SplitMix64;
use openradlr_sim::world::{RiderId, SimConfig, World};
use serde_json::Value;
use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;

const ROUTES_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../routes");
const TOUR: &str = "grand-tour";

/// A server with all the routes of this repository.
async fn start_server(events: EventsSetting) -> SocketAddr {
    let config = Config {
        route_file: PathBuf::from(ROUTES_DIR).join("bay.json"),
        routes_dir: Some(PathBuf::from(ROUTES_DIR)),
        target_riders: 3,
        bot_seed: Some(1),
        events,
        ..Config::default()
    };
    let router = app::build(&config).expect("app builds");
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    addr
}

async fn info(addr: SocketAddr) -> Value {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let mut stream = tokio::net::TcpStream::connect(addr).await.unwrap();
    let request = format!("GET /api/info HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n");
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut reply = String::new();
    stream.read_to_string(&mut reply).await.unwrap();
    serde_json::from_str(reply.split_once("\r\n\r\n").expect("a body").1).expect("JSON")
}

fn ids(routes: &Value) -> Vec<&str> {
    routes
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|r| r["id"].as_str())
        .collect()
}

/// Sends a hello and `messages`, and returns the first answer that `wanted` accepts.
async fn first_answer(addr: SocketAddr, messages: &[&str], wanted: impl Fn(&Value) -> bool) -> Value {
    let (mut socket, _) = connect_async(format!("ws://{addr}/ws")).await.unwrap();
    for json in [r#"{"type":"hello","protocol_version":2}"#].iter().chain(messages) {
        socket.send(Message::text(*json)).await.unwrap();
    }
    let answer = async {
        loop {
            let Message::Text(text) = socket.next().await.unwrap().unwrap() else {
                continue;
            };
            let message: Value = serde_json::from_str(text.as_str()).unwrap();
            if wanted(&message) {
                return message;
            }
        }
    };
    tokio::time::timeout(Duration::from_secs(10), answer)
        .await
        .expect("an answer in time")
}

const WITH_THE_FERRY: &str =
    r#"{"type":"join","name":"Anna","weight_kg":70,"route_id":"grand-tour","features":["ferry"]}"#;

#[tokio::test]
async fn a_route_with_a_crossing_is_listed_apart() {
    let info = info(start_server(EventsSetting::Off).await).await;
    assert!(ids(&info["routes"]).contains(&"bay"));
    assert!(!ids(&info["routes"]).contains(&TOUR), "an older app would offer it");
    assert_eq!(ids(&info["crossing_routes"]), [TOUR]);
}

#[tokio::test]
async fn an_app_that_does_not_know_the_ferry_cannot_join_it() {
    let addr = start_server(EventsSetting::Off).await;
    let joined = |m: &Value| m["type"] == "joined" || m["type"] == "error";
    for join in [
        r#"{"type":"join","name":"Anna","weight_kg":70,"route_id":"grand-tour"}"#,
        r#"{"type":"join","name":"Anna","weight_kg":70,"resume":{"route_id":"grand-tour","distance_m":900}}"#,
    ] {
        let answer = first_answer(addr, &[join], joined).await;
        assert_eq!(answer["code"], "unknown_route", "{answer}");
    }
    let answer = first_answer(addr, &[WITH_THE_FERRY], joined).await;
    assert_eq!(answer["type"], "joined", "{answer}");
}

#[tokio::test]
async fn nobody_races_on_it() {
    let addr = start_server(EventsSetting::Off).await;
    let race = r#"{"type":"start_race","laps":1}"#;
    let answer = first_answer(addr, &[WITH_THE_FERRY, race], |m| {
        m["type"] == "error" || m["race"]["phase"] == "countdown"
    })
    .await;
    assert_eq!(answer["code"], "race_rejected", "{answer}");
}

#[tokio::test]
async fn no_event_runs_on_it() {
    let on_the_tour = |info: &Value| {
        let events = info["events"].as_array().unwrap();
        let there = events.iter().filter(|e| e["route_id"] == TOUR).count();
        (there, events.len())
    };
    let (there, all) = on_the_tour(&info(start_server(EventsSetting::Default).await).await);
    assert!(there == 0 && all > 0, "{there} of {all}");

    let file = std::env::temp_dir().join(format!("openradlr-tour-events-{}.json", std::process::id()));
    let event = |id: &str, route: &str| {
        format!(
            r#"{{"id":"{id}","name":"{id}","kind":"group_ride","route_id":"{route}","distance_m":9000,"every_s":7200,"duration_s":600}}"#
        )
    };
    std::fs::write(&file, format!("[{},{}]", event("a", TOUR), event("b", "bay"))).unwrap();
    let info = info(start_server(EventsSetting::File(file.clone())).await).await;
    std::fs::remove_file(file).unwrap();
    let (there, all) = on_the_tour(&info);
    assert!(there == 0 && all > 0, "the other event still runs: {there} of {all}");
}

/// The islands with the tour among their routes, without bots.
struct Islands {
    world: World,
    clock_s: f64,
}

const DT: f64 = 0.1;
const HARBOUR_PIER: &str = "beach-ferry:beach-harbour";
const JETTY_PIER: &str = "beach-ferry:bay-jetty";

impl Islands {
    fn new() -> Self {
        let dir = Path::new(ROUTES_DIR);
        let (maps, _) = load_maps(&dir.join("maps"));
        let ids = [
            "bay",
            "the-climb",
            "over-the-bridge",
            "forest-round",
            "beach-round",
            "island-hopping",
            TOUR,
        ];
        let routes = ids.map(|id| {
            RouteFile::load(&dir.join(format!("{id}.json")))
                .unwrap()
                .to_route()
                .unwrap()
        });
        let config = SimConfig {
            target_riders: 0,
            ..SimConfig::default()
        };
        let network = maps.network("bay-island").map(|n| (*n).clone());
        let mut world = World::with_network(routes.to_vec(), network, config, Box::new(SplitMix64::new(3)));
        world.set_ferry_time(0.0);
        Self { world, clock_s: 0.0 }
    }

    /// A rider on the tour, so many metres into it.
    fn join(&mut self, at: f64) -> RiderId {
        let id = self
            .world
            .join_human_on(self.world.route_index(TOUR).unwrap(), "Me", 75.0)
            .unwrap();
        self.world.allow_ferry(id);
        self.world.place_at(id, at);
        id
    }

    /// How far into the tour the ferry sails.
    fn ferry_at(&self) -> f64 {
        self.world.route(self.world.route_index(TOUR).unwrap()).gaps()[0].0
    }

    fn tick(&mut self, id: RiderId) {
        self.world.set_telemetry(id, 300.0, None).unwrap();
        self.world.tick(DT);
        self.clock_s += DT;
        self.world.set_ferry_time(self.clock_s.rem_euclid(ROUND_S));
    }

    fn road(&self, id: RiderId) -> (String, i8) {
        let at = self.world.road_of(self.world.rider(id).unwrap()).unwrap();
        (at.edge.to_owned(), at.dir)
    }

    fn next(&self, id: RiderId) -> (String, i8) {
        let (edge, dir) = self.world.next_road_of(self.world.rider(id).unwrap()).unwrap();
        (edge.to_owned(), dir)
    }

    /// Rides so many roads on and returns them; each must be the one that was announced, without a jump.
    fn ride(&mut self, id: RiderId, roads: usize) -> Vec<(String, i8)> {
        let mut ridden = vec![self.road(id)];
        let mut before = (self.world.rider_xy(self.world.rider(id).unwrap()), self.next(id));
        for _ in 0..(3.0 * 3600.0 / DT) as usize {
            self.tick(id);
            let rider = self.world.rider(id).unwrap();
            let (at, ferry) = (self.world.rider_xy(rider), rider.ferry);
            let now = self.road(id);
            if ferry.is_none() {
                let step = (at.0 - before.0 .0).hypot(at.1 - before.0 .1);
                assert!(step < 4.0, "{step:.1} m at once on {now:?}");
            }
            if now != *ridden.last().unwrap() {
                // The boat isn't announced: one waits for it at the pier's end.
                assert!(
                    now == before.1 || now == (JETTY_PIER.into(), -1),
                    "{now:?}, not {:?}",
                    before.1
                );
                ridden.push(now);
                if ridden.len() == roads + 1 {
                    return ridden;
                }
            }
            before = (at, self.next(id));
        }
        panic!("only {ridden:?}");
    }
}

#[test]
fn the_grand_tour_is_ridden_road_by_road_with_one_ferry() {
    let mut islands = Islands::new();
    let me = islands.join(0.0);
    let tour = islands.world.route(islands.world.route_index(TOUR).unwrap()).clone();
    let mut expected: Vec<(String, i8)> = Vec::new();
    for (step, road) in tour.walk().iter().enumerate() {
        expected.push((road.edge.clone(), road.dir));
        if tour.gap_after(step).is_some() {
            expected.extend([(HARBOUR_PIER.into(), 1), (JETTY_PIER.into(), -1)]);
        }
    }
    expected.push(expected[0].clone());
    assert_eq!(islands.ride(me, expected.len() - 1), expected);
    let rider = islands.world.rider(me).unwrap();
    assert_eq!(rider.route, islands.world.route_index(TOUR).unwrap());
    let off = (rider.odometer - tour.length()).abs() / tour.length();
    assert!(off < 0.01, "{} of {} m", rider.odometer, tour.length());
}

#[test]
fn who_takes_the_road_is_led_round_to_the_far_side() {
    let mut islands = Islands::new();
    let (ferry_at, around) = (
        islands.ferry_at(),
        [
            ("beach-west", -1),
            ("stone-bridges", -1),
            ("forest-head", -1),
            ("forest-north", -1),
            ("timber-bridge", -1),
            ("bay-south", -1),
            ("bay-shore", 1),
        ],
    );
    let me = islands.join(ferry_at - 50.0);
    islands.world.choose_turn(me, Some("beach-west")).unwrap();
    let ridden = islands.ride(me, around.len());
    assert_eq!(ridden[1..], around.map(|(edge, dir)| (edge.to_owned(), dir)));
    let rider = islands.world.rider(me).unwrap();
    assert_eq!(
        (rider.route, rider.bound),
        (islands.world.route_index(TOUR).unwrap(), None)
    );
    assert!(
        (ferry_at..ferry_at + 5.0).contains(&rider.position),
        "{}",
        rider.position
    );
    assert!((3650.0..3950.0).contains(&rider.odometer), "{}", rider.odometer);
}

#[test]
fn who_turns_off_on_the_way_round_has_left_the_route() {
    let mut islands = Islands::new();
    let me = islands.join(islands.ferry_at() - 50.0);
    islands.world.choose_turn(me, Some("beach-west")).unwrap();
    islands.ride(me, 2);
    assert_eq!(islands.next(me), ("forest-head".into(), -1));
    islands.world.choose_turn(me, Some("forest-east")).unwrap();
    islands.ride(me, 1);
    let rider = islands.world.rider(me).unwrap();
    assert_eq!(rider.bound, None);
    assert_ne!(rider.route, islands.world.route_index(TOUR).unwrap());
}

#[test]
fn who_turns_the_other_way_after_landing_has_left_the_route() {
    let mut islands = Islands::new();
    let me = islands.join(islands.ferry_at() - 50.0);
    islands.ride(me, 2);
    assert_eq!(islands.next(me), ("bay-shore".into(), 1));
    // The tour rode this road, too: 15 km ago.
    islands.world.choose_turn(me, Some("bay-south")).unwrap();
    islands.ride(me, 1);
    let rider = islands.world.rider(me).unwrap();
    assert_eq!((islands.road(me).0.as_str(), rider.bound), ("bay-south", None));
    assert_ne!(rider.route, islands.world.route_index(TOUR).unwrap());
}
