//! What apps are told about the ferry (#337): where its boats are, and who waits, is on board or came ashore.

use futures_util::{SinkExt, StreamExt};
use openradlr_server::app;
use openradlr_server::config::{Config, EventsSetting};
use openradlr_server::game::{GameCore, GameSettings, MessageSink, SinkClosed};
use openradlr_server::map_file::load_maps;
use openradlr_server::protocol::ServerMessage;
use openradlr_server::route_file::RouteFile;
use openradlr_server::runtime::RideStart;
use openradlr_sim::ferry::CROSSING_S;
use openradlr_sim::rng::SplitMix64;
use openradlr_sim::world::{RiderId, SimConfig, World};
use serde_json::Value;
use std::cell::Cell;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;

const ROUTES_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../routes");
const PIER: &str = "beach-ferry:bay-jetty";

thread_local! {
    /// The wall clock of the test that runs on this thread.
    static NOW_S: Cell<f64> = const { Cell::new(0.0) };
}

fn clock() -> f64 {
    NOW_S.get()
}

/// A round of the ferry begins at this Unix time.
const ROUND_BEGINS_S: f64 = 1_800_000_000.0;

fn set_round(seconds: f64) {
    NOW_S.set(ROUND_BEGINS_S + seconds);
}

fn route(id: &str) -> RouteFile {
    RouteFile::load(&Path::new(ROUTES_DIR).join(format!("{id}.json"))).unwrap()
}

/// A game on the map `map` with its route `id`.
fn game_on(map: &str, id: &str) -> GameCore {
    game_with(map, &[id])
}

fn game_with(map: &str, ids: &[&str]) -> GameCore {
    let (maps, _) = load_maps(&Path::new(ROUTES_DIR).join("maps"));
    let config = SimConfig {
        target_riders: 0,
        bots_roam: map == "bay-island",
        ..SimConfig::default()
    };
    let network = maps.network(map).map(|n| (*n).clone());
    let routes = ids.iter().map(|id| route(id).to_route().unwrap()).collect();
    let world = World::with_network(routes, network, config, Box::new(SplitMix64::new(3)));
    GameCore::new(world, GameSettings::default()).with_ferry_clock(clock)
}

fn bay() -> GameCore {
    set_round(210.0);
    game_on("bay-island", "bay")
}

/// So far into the route `bay` its rider comes down to the junction at the jetty.
fn before_the_jetty() -> f64 {
    let bay = route("bay").to_route().unwrap();
    let (maps, _) = load_maps(&Path::new(ROUTES_DIR).join("maps"));
    let network = maps.network("bay-island").map(|n| (*n).clone());
    let world = World::with_network(vec![bay], network, SimConfig::default(), Box::new(SplitMix64::new(3)));
    let step = world
        .route(0)
        .walk()
        .iter()
        .find(|s| s.edge == "bay-shore" && s.dir == -1);
    step.expect("the bay's route comes along the shore").to - 60.0
}

/// Everything a client got, as the JSON on the wire.
#[derive(Clone, Default)]
struct Inbox(Arc<Mutex<Vec<Value>>>);

impl MessageSink for Inbox {
    fn deliver(&self, message: ServerMessage) -> Result<(), SinkClosed> {
        self.0
            .lock()
            .unwrap()
            .push(serde_json::from_str(&message.to_json()).unwrap());
        Ok(())
    }
}

impl Inbox {
    fn last(&self, kind: &str) -> Option<Value> {
        self.0.lock().unwrap().iter().rev().find(|m| m["type"] == kind).cloned()
    }

    fn rider(&self, id: RiderId) -> Option<Value> {
        let state = self.last("state").expect("a state");
        state["riders"]
            .as_array()
            .unwrap()
            .iter()
            .find(|r| r["id"] == id)
            .cloned()
    }
}

/// Joins shortly before the jetty; returns the resume token too.
fn join(game: &mut GameCore, name: &str) -> (RiderId, String, Inbox) {
    join_on(game, name, "bay", before_the_jetty())
}

fn join_on(game: &mut GameCore, name: &str, route: &str, at: f64) -> (RiderId, String, Inbox) {
    let inbox = Inbox::default();
    let start = Some(RideStart::Resume(at));
    let sink = Box::new(inbox.clone());
    let joined = game
        .join_at(name, 75.0, None, None, Some(route), None, start, true, sink)
        .unwrap();
    let token = inbox.last("joined").unwrap()["resume_token"]
        .as_str()
        .unwrap()
        .to_owned();
    (joined.rider_id, token, inbox)
}

/// Lets game time pass while the wall clock stands still.
fn pass(game: &mut GameCore, seconds: f64) {
    for _ in 0..(seconds / game.settings().tick_seconds()).ceil() as usize {
        game.tick();
    }
}

/// Sets the ferry's clock and sends everybody a state.
fn at_round(game: &mut GameCore, seconds: f64) {
    set_round(seconds);
    pass(game, 0.5);
}

/// Rides `id` down the pier until they wait at its end.
fn to_the_pier(game: &mut GameCore, id: RiderId, inbox: &Inbox) {
    game.allow_ferry(id);
    game.turn(id, Some(PIER));
    for _ in 0..200 {
        game.telemetry(id, 180.0, None);
        pass(game, 0.5);
        if inbox.rider(id).unwrap().get("ferry").is_some() {
            return;
        }
    }
    panic!("never at the pier's end: {:?}", inbox.rider(id));
}

#[test]
fn a_rider_crosses_and_everybody_sees_it() {
    let mut game = bay();
    let (anna, _, inbox) = join(&mut game, "Anna");
    let (_, _, ben) = join(&mut game, "Ben");
    to_the_pier(&mut game, anna, &inbox);
    let seen = ben.rider(anna).unwrap();
    assert_eq!(seen["ferry"], serde_json::json!({ "place": 0 }));
    assert_eq!(seen["road"]["edge"], PIER);

    at_round(&mut game, 299.9);
    at_round(&mut game, 300.1);
    let seen = ben.rider(anna).unwrap();
    assert_eq!(seen["ferry"]["place"], 0);
    assert!(seen["ferry"]["boat"].is_u64(), "on a boat: {seen}");
    assert!(
        seen.get("road").is_none() && seen["route"].is_null(),
        "on no road: {seen}"
    );
    assert_eq!(ben.last("state").unwrap()["ferry"], 300.1);

    at_round(&mut game, 300.1 + CROSSING_S);
    let seen = ben.rider(anna).unwrap();
    assert_eq!(seen["ferry"]["ashore"], true);
    assert!(seen["ferry"].get("boat").is_none());
    assert_eq!(seen["road"]["edge"], "beach-ferry:beach-harbour");
}

#[test]
fn nobody_rides_on_at_sea() {
    let mut game = bay();
    let (anna, _, inbox) = join(&mut game, "Anna");
    to_the_pier(&mut game, anna, &inbox);
    at_round(&mut game, 299.9);
    at_round(&mut game, 300.1);
    game.pause(anna, false, None);
    assert_eq!(inbox.last("error").expect("an answer")["code"], "pause_rejected");
}

#[test]
fn who_reconnects_at_sea_is_still_on_board() {
    let mut game = bay();
    let (anna, token, inbox) = join(&mut game, "Anna");
    to_the_pier(&mut game, anna, &inbox);
    at_round(&mut game, 299.9);
    at_round(&mut game, 300.1);
    game.detach(anna);
    at_round(&mut game, 330.0);
    let again = Inbox::default();
    let joined = game.reattach(&token, Box::new(again.clone())).unwrap();
    assert_eq!(joined.rider_id, anna);
    assert!(again.rider(anna).unwrap()["ferry"]["boat"].is_u64());
}

/// A game with the Grand Tour, and how far into it its ferry sails.
fn tour() -> (GameCore, f64) {
    set_round(210.0);
    let at = route("grand-tour").to_route().unwrap().gaps()[0].0;
    (game_on("bay-island", "grand-tour"), at)
}

#[test]
fn the_own_road_says_where_the_way_leads_back_to() {
    let (mut game, ferry_at) = tour();
    let (anna, _, inbox) = join_on(&mut game, "Anna", "grand-tour", ferry_at - 40.0);
    let (_, _, ben) = join_on(&mut game, "Ben", "grand-tour", ferry_at - 60.0);
    pass(&mut game, 0.5);
    assert!(inbox.rider(anna).unwrap()["road"].get("bound").is_none(), "still on it");
    to_the_pier(&mut game, anna, &inbox);
    assert_eq!(inbox.rider(anna).unwrap()["road"]["bound"], "grand-tour");
    assert!(
        ben.rider(anna).unwrap()["road"].get("bound").is_none(),
        "nobody else's business"
    );
}

/// A game with The Climb, The Bay and the Grand Tour, and Anna on the tour where it follows the bay's path.
fn bay_and_tour() -> (GameCore, RiderId, Inbox) {
    set_round(210.0);
    let mut game = game_with("bay-island", &["the-climb", "bay", "grand-tour"]);
    let (anna, _, inbox) = join_on(&mut game, "Anna", "grand-tour", 2400.0);
    (game, anna, inbox)
}

/// Joins The Climb's start with an app from before the ferry.
fn join_old(
    game: &mut GameCore,
    code: Option<&str>,
    start: Option<RideStart>,
) -> Result<(RiderId, Inbox), &'static str> {
    let inbox = Inbox::default();
    let sink = Box::new(inbox.clone());
    game.join_at("Ben", 75.0, None, None, Some("the-climb"), code, start, false, sink)
        .map(|joined| (joined.rider_id, inbox))
        .map_err(|error| error.code())
}

fn route_of(game: &GameCore, id: RiderId) -> &str {
    game.world().route(game.world().rider(id).unwrap().route).id()
}

#[test]
fn an_old_app_cannot_board_a_tandem_on_the_tour() {
    let (mut game, anna, inbox) = bay_and_tour();
    game.create_vehicle(anna, "tandem", 2, false);
    let code = inbox.last("state").unwrap()["vehicle"]["code"]
        .as_str()
        .unwrap()
        .to_owned();
    assert_eq!(join_old(&mut game, Some(&code), None).err(), Some("invalid_vehicle"));

    let (ben, told) = join_old(&mut game, None, None).unwrap();
    game.board_vehicle(ben, &code);
    assert_eq!(told.last("error").unwrap()["code"], "invalid_vehicle");
    assert_eq!(route_of(&game, ben), "the-climb");

    let sink = Box::new(Inbox::default());
    let carla = game.join_at("Carla", 75.0, None, None, None, Some(&code), None, true, sink);
    assert_eq!(route_of(&game, carla.unwrap().rider_id), "grand-tour");
}

#[test]
fn an_old_app_invited_to_the_tour_starts_as_usual() {
    let (mut game, anna, inbox) = bay_and_tour();
    game.invite(anna, &[]);
    let code = inbox.last("invite").unwrap()["code"].as_str().unwrap().to_owned();
    let (ben, _) = join_old(&mut game, None, Some(RideStart::Invite(code))).unwrap();
    assert_eq!(route_of(&game, ben), "the-climb");
}

#[test]
fn an_old_app_never_hears_of_the_tour() {
    let (mut game, anna, _) = bay_and_tour();
    let (_, old) = join_old(&mut game, None, None).unwrap();
    let (_, _, new) = join_on(&mut game, "Carla", "the-climb", 0.0);
    pass(&mut game, 0.5);
    assert_eq!(new.rider(anna).unwrap()["route"], "grand-tour");
    assert_eq!(old.rider(anna).unwrap()["route"], "bay");
    let way = route("bay").to_route().unwrap();
    let shown = old.rider(anna).unwrap()["distance"].as_f64().unwrap();
    let at = way.edge_at(shown).unwrap();
    assert_eq!(way.walk()[at.step].edge, "bay-south");
}

#[test]
fn a_reconnected_rider_lands_on_the_route_too() {
    let (mut game, ferry_at) = tour();
    let (anna, token, inbox) = join_on(&mut game, "Anna", "grand-tour", ferry_at - 40.0);
    to_the_pier(&mut game, anna, &inbox);
    at_round(&mut game, 299.9);
    at_round(&mut game, 300.1);
    game.detach(anna);
    at_round(&mut game, 330.0);
    let again = Inbox::default();
    game.reattach(&token, Box::new(again.clone())).unwrap();
    at_round(&mut game, 300.1 + CROSSING_S);
    for _ in 0..60 {
        game.telemetry(anna, 200.0, None);
        pass(&mut game, 0.5);
    }
    let me = again.rider(anna).unwrap();
    let distance = me["distance"].as_f64().unwrap();
    assert_eq!(me["route"], "grand-tour");
    assert!((ferry_at..ferry_at + 300.0).contains(&distance), "{me}");
}

#[test]
fn who_stays_away_too_long_is_gone_from_the_boat() {
    let mut game = bay();
    let (anna, _, inbox) = join(&mut game, "Anna");
    let (_, _, ben) = join(&mut game, "Ben");
    to_the_pier(&mut game, anna, &inbox);
    at_round(&mut game, 299.9);
    at_round(&mut game, 300.1);
    game.detach(anna);
    pass(&mut game, GameSettings::default().grace_s + 1.0);
    assert_eq!(ben.rider(anna), None);
}

#[test]
fn somebody_on_foot_knows_where_the_boats_are() {
    let mut game = bay();
    let inbox = Inbox::default();
    game.roam_join("Wanda", "bay", None, Box::new(inbox.clone())).unwrap();
    at_round(&mut game, 123.44);
    assert_eq!(inbox.last("state").unwrap()["ferry"], 123.4);
}

#[test]
fn other_maps_say_nothing_of_a_ferry() {
    set_round(10.0);
    let mut game = game_on("valley", "rolling-hills");
    let inbox = Inbox::default();
    let sink = Box::new(inbox.clone());
    game.join("Anna", 75.0, None, None, None, None, sink).unwrap();
    pass(&mut game, 0.5);
    assert!(inbox.last("state").unwrap().get("ferry").is_none());
}

/// Joins shortly before the jetty with an app that knows `features`, picks the ferry, and returns the first
/// answer: an error, or a state with the pier as the next road.
async fn pick_the_ferry(features: &str) -> Value {
    let config = Config {
        route_file: PathBuf::from(ROUTES_DIR).join("bay.json"),
        target_riders: 0,
        bot_seed: Some(1),
        events: EventsSetting::Off,
        ..Config::default()
    };
    let router = app::build(&config).expect("app builds");
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    let (mut socket, _) = connect_async(format!("ws://{addr}/ws")).await.unwrap();
    let resume = format!(r#"{{"route_id":"bay","distance_m":{}}}"#, before_the_jetty());
    for json in [
        r#"{"type":"hello","protocol_version":2}"#.to_owned(),
        format!(r#"{{"type":"join","name":"Anna","weight_kg":70,"features":{features},"resume":{resume}}}"#),
        format!(r#"{{"type":"turn","edge":"{PIER}"}}"#),
    ] {
        socket.send(Message::text(json)).await.unwrap();
    }
    let answer = async {
        loop {
            let Message::Text(text) = socket.next().await.unwrap().unwrap() else {
                continue;
            };
            let message: Value = serde_json::from_str(text.as_str()).unwrap();
            if message["type"] == "error" || message["riders"][0]["road"]["next"]["edge"] == PIER {
                return message;
            }
        }
    };
    tokio::time::timeout(Duration::from_secs(5), answer)
        .await
        .expect("an answer in time")
}

#[tokio::test]
async fn an_app_that_knows_the_ferry_can_pick_it() {
    let answer = pick_the_ferry(r#"["studio_riders","walkers","ferry"]"#).await;
    assert_eq!(answer["type"], "state", "{answer}");
    assert!(answer["ferry"].is_number(), "the ferry runs on the server's clock");
}

#[tokio::test]
async fn an_app_without_the_feature_is_turned_away() {
    let answer = pick_the_ferry(r#"["studio_riders","walkers"]"#).await;
    assert_eq!(answer["code"], "turn_rejected", "{answer}");
}
