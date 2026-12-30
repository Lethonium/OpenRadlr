//! End-to-end tests of walkers: people on foot in a world, whose client owns the position.

use futures_util::{SinkExt, StreamExt};
use openradlr_server::app;
use openradlr_server::config::Config;
use serde_json::Value;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::time::Duration;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

type Socket = WebSocketStream<MaybeTlsStream<tokio::net::TcpStream>>;

const ROUTES_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../routes");
const LOOK: &str = "1021210w108a1cda3a03610ed";

async fn start_server(target_riders: usize) -> SocketAddr {
    let config = Config {
        route_file: PathBuf::from(ROUTES_DIR).join("rolling-hills.json"),
        target_riders,
        bot_seed: Some(1),
        events: openradlr_server::config::EventsSetting::Off,
        ..Config::default()
    };
    let router = app::build(&config).expect("app builds");
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    addr
}

async fn connect(addr: SocketAddr) -> Socket {
    let (mut socket, _) = connect_async(format!("ws://{addr}/ws"))
        .await
        .expect("websocket connects");
    send(&mut socket, r#"{"type":"hello","protocol_version":2}"#).await;
    expect_type(&mut socket, "welcome").await;
    socket
}

async fn send(socket: &mut Socket, json: &str) {
    socket.send(Message::text(json)).await.unwrap();
}

/// Reads messages until one of the given type arrives.
async fn expect_type(socket: &mut Socket, wanted: &str) -> Value {
    next_matching(socket, Duration::from_secs(5), |m| m["type"] == wanted)
        .await
        .unwrap_or_else(|| panic!("no {wanted} message in time"))
}

async fn next_matching(socket: &mut Socket, within: Duration, matches: impl Fn(&Value) -> bool) -> Option<Value> {
    tokio::time::timeout(within, async {
        loop {
            let message = socket.next().await?.ok()?;
            let Message::Text(text) = message else { continue };
            let value: Value = serde_json::from_str(text.as_str()).expect("server sends JSON");
            if matches(&value) {
                return Some(value);
            }
        }
    })
    .await
    .ok()
    .flatten()
}

/// Joins on foot and returns the walker id.
async fn walk(addr: SocketAddr, name: &str) -> (Socket, u64) {
    let mut socket = connect(addr).await;
    let join = format!(r#"{{"type":"roam_join","name":"{name}","route_id":"rolling-hills","look":"{LOOK}"}}"#);
    send(&mut socket, &join).await;
    let roaming = expect_type(&mut socket, "roaming").await;
    let id = roaming["walker_id"].as_u64().expect("a numeric walker id");
    (socket, id)
}

async fn ride(addr: SocketAddr, name: &str, features: &str) -> (Socket, u64) {
    let mut socket = connect(addr).await;
    let join = format!(r#"{{"type":"join","name":"{name}","weight_kg":70,"features":{features}}}"#);
    send(&mut socket, &join).await;
    let joined = expect_type(&mut socket, "joined").await;
    (socket, joined["rider_id"].as_u64().unwrap())
}

async fn roam(socket: &mut Socket, x: f64, z: f64) {
    let json = format!(r#"{{"type":"roam","x":{x},"y":1.5,"z":{z},"yaw":0.5,"mode":"walk","speed":1.4}}"#);
    send(socket, &json).await;
}

/// Reads `walkers` messages until one has a walker `id`; returns that walker.
async fn sees_walker(socket: &mut Socket, id: u64) -> Option<Value> {
    let message = next_matching(socket, Duration::from_secs(5), |m| {
        m["type"] == "walkers" && m["walkers"].as_array().unwrap().iter().any(|w| w["id"] == id)
    })
    .await?;
    message["walkers"]
        .as_array()
        .unwrap()
        .iter()
        .find(|w| w["id"] == id)
        .cloned()
}

/// Reads `walkers` messages until one no longer has walker `id`.
async fn sees_walker_leave(socket: &mut Socket, id: u64) -> bool {
    next_matching(socket, Duration::from_secs(5), |m| {
        m["type"] == "walkers" && !m["walkers"].as_array().unwrap().iter().any(|w| w["id"] == id)
    })
    .await
    .is_some()
}

#[tokio::test]
async fn a_walker_sees_the_riders_of_the_world_in_state() {
    let addr = start_server(0).await;
    let (_rider, rider_id) = ride(addr, "Anna", "[]").await;
    let (mut walker, _) = walk(addr, "Wanda").await;
    let state = next_matching(&mut walker, Duration::from_secs(5), |m| {
        m["type"] == "state" && m["riders"].as_array().unwrap().iter().any(|r| r["id"] == rider_id)
    })
    .await
    .expect("the walker sees the rider");
    assert!(state.get("you").is_none() && state.get("vehicle").is_none());
    assert_eq!(
        state["route_riders"]["humans"], 1,
        "the walker is no human on the route"
    );
}

#[tokio::test]
async fn bots_live_on_when_only_walkers_are_there() {
    let addr = start_server(5).await;
    let (mut walker, _) = walk(addr, "Wanda").await;
    let first = expect_type(&mut walker, "state").await;
    let bots = |state: &Value| -> Vec<(u64, f64)> {
        state["riders"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|r| r["is_bot"] == true)
            .map(|r| (r["id"].as_u64().unwrap(), r["distance"].as_f64().unwrap()))
            .collect()
    };
    let before = bots(&first);
    assert!(!before.is_empty(), "bots are in the world");
    let moved = next_matching(&mut walker, Duration::from_secs(5), |m| {
        m["type"] == "state"
            && bots(m)
                .iter()
                .any(|(id, d)| before.iter().any(|(b, was)| b == id && (d - was).abs() > 0.5))
    })
    .await;
    assert!(moved.is_some(), "the bots keep moving");
}

async fn info(addr: SocketAddr) -> Value {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let mut stream = tokio::net::TcpStream::connect(addr).await.unwrap();
    let request = format!("GET /api/info HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n");
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut reply = String::new();
    stream.read_to_string(&mut reply).await.unwrap();
    let body = reply.split_once("\r\n\r\n").expect("a body").1;
    serde_json::from_str(body).expect("JSON")
}

#[tokio::test]
async fn the_server_info_counts_walkers_apart_from_the_riders() {
    let addr = start_server(0).await;
    let (_anna, _) = ride(addr, "Anna", "[]").await;
    let (mut ben, _) = walk(addr, "Ben").await;
    roam(&mut ben, 0.0, 0.0).await;
    roam(&mut ben, 3.0, 4.0).await;
    // A list after Ben's own place came in: the loop has taken all of the above.
    let (mut cleo, _) = walk(addr, "Cleo").await;
    expect_type(&mut cleo, "walkers").await;
    let info = info(addr).await;
    assert_eq!((info["players"].as_u64(), info["walkers"].as_u64()), (Some(1), Some(2)));
    let route = &info["routes"][0];
    assert_eq!(
        (route["players"].as_u64(), route["walkers"].as_u64()),
        (Some(1), Some(2))
    );
    assert_eq!(info["distance_m"]["walker"], 5.0);
}

#[tokio::test]
async fn two_walkers_see_each_others_position_and_not_their_own() {
    let addr = start_server(0).await;
    let (mut anna, anna_id) = walk(addr, "Anna").await;
    let (mut ben, ben_id) = walk(addr, "Ben").await;
    assert_ne!(anna_id, ben_id);
    roam(&mut anna, 12.345, -7.0).await;
    roam(&mut ben, 1.0, 2.0).await;
    let seen = sees_walker(&mut ben, anna_id).await.expect("Ben sees Anna");
    assert_eq!(seen["name"], "Anna");
    assert_eq!(seen["look"], LOOK);
    assert_eq!(seen["x"], 12.35, "rounded to 0.01 (12.345 may round either way)");
    assert_eq!(seen["z"], -7.0);
    assert_eq!(seen["mode"], "walk");
    assert_eq!(seen["speed"], 1.4);
    let seen = sees_walker(&mut anna, ben_id).await.expect("Anna sees Ben");
    assert_eq!(seen["x"], 1.0);
    // Never themselves.
    let own = next_matching(&mut anna, Duration::from_millis(600), |m| {
        m["type"] == "walkers" && m["walkers"].as_array().unwrap().iter().any(|w| w["id"] == anna_id)
    })
    .await;
    assert!(own.is_none());
}

#[tokio::test]
async fn a_rider_with_the_walkers_feature_sees_walkers() {
    let addr = start_server(0).await;
    let (mut anna, anna_id) = walk(addr, "Anna").await;
    let (mut rider, _) = ride(addr, "Rita", r#"["walkers"]"#).await;
    roam(&mut anna, 3.0, 4.0).await;
    let seen = sees_walker(&mut rider, anna_id)
        .await
        .expect("the rider sees the walker");
    assert_eq!((seen["x"].as_f64(), seen["z"].as_f64()), (Some(3.0), Some(4.0)));
}

#[tokio::test]
async fn a_rider_without_the_feature_gets_no_walkers() {
    let addr = start_server(0).await;
    let (mut anna, _) = walk(addr, "Anna").await;
    let (mut rider, _) = ride(addr, "Rita", "[]").await;
    roam(&mut anna, 3.0, 4.0).await;
    let message = next_matching(&mut rider, Duration::from_millis(1500), |m| m["type"] == "walkers").await;
    assert!(message.is_none(), "old clients get nothing: {message:?}");
}

#[tokio::test]
async fn bad_positions_are_dropped_and_hurt_nobody() {
    let addr = start_server(0).await;
    let (mut anna, anna_id) = walk(addr, "Anna").await;
    let (mut ben, ben_id) = walk(addr, "Ben").await;
    roam(&mut anna, 5.0, 5.0).await;
    for bad in [
        r#"{"type":"roam","x":1e9,"y":0,"z":0,"yaw":0,"mode":"walk","speed":1}"#,
        r#"{"type":"roam","x":0,"y":-20001,"z":0,"yaw":0,"mode":"walk","speed":1}"#,
        r#"{"type":"roam","x":0,"y":0,"z":0,"yaw":0,"mode":"Walk!","speed":1}"#,
        r#"{"type":"roam","x":0,"y":0,"z":0,"yaw":0,"mode":"","speed":1}"#,
        r#"{"type":"roam","x":0,"y":0,"z":0,"yaw":0,"mode":"abcdefghijklmnopq","speed":1}"#,
        r#"{"type":"roam","x":"a","y":0,"z":0,"yaw":0,"mode":"walk","speed":1}"#,
        "not json",
    ] {
        send(&mut ben, bad).await;
    }
    // A speed beyond the limit is clamped, not refused.
    send(
        &mut ben,
        r#"{"type":"roam","x":9,"y":0,"z":0,"yaw":0,"mode":"run","speed":500}"#,
    )
    .await;
    let seen = sees_walker(&mut anna, ben_id)
        .await
        .expect("Ben's good position got through");
    assert_eq!(seen["speed"], 30.0);
    assert_eq!(seen["x"], 9.0);
    assert!(
        sees_walker(&mut ben, anna_id).await.is_some(),
        "Ben's connection lives on"
    );
}

#[tokio::test]
async fn a_walker_who_leaves_or_drops_disappears_from_the_lists() {
    let addr = start_server(0).await;
    let (mut anna, _) = walk(addr, "Anna").await;
    let (mut leaver, leaver_id) = walk(addr, "Lea").await;
    let (mut dropper, dropper_id) = walk(addr, "Dora").await;
    let (mut rider, _) = ride(addr, "Rita", r#"["walkers"]"#).await;
    for (socket, x) in [(&mut anna, 1.0), (&mut leaver, 2.0), (&mut dropper, 3.0)] {
        roam(socket, x, 0.0).await;
    }
    assert!(sees_walker(&mut rider, leaver_id).await.is_some());
    assert!(sees_walker(&mut rider, dropper_id).await.is_some());
    assert!(sees_walker(&mut anna, leaver_id).await.is_some());
    assert!(sees_walker(&mut anna, dropper_id).await.is_some());
    send(&mut leaver, r#"{"type":"leave"}"#).await;
    assert!(sees_walker_leave(&mut anna, leaver_id).await);
    drop(dropper);
    assert!(sees_walker_leave(&mut anna, dropper_id).await);
    assert!(sees_walker_leave(&mut rider, dropper_id).await);
}

#[tokio::test]
async fn after_the_last_walker_has_gone_a_rider_hears_it_once() {
    let addr = start_server(0).await;
    let (mut rider, _) = ride(addr, "Rita", r#"["walkers"]"#).await;
    let (mut anna, anna_id) = walk(addr, "Anna").await;
    roam(&mut anna, 1.0, 0.0).await;
    assert!(sees_walker(&mut rider, anna_id).await.is_some());
    send(&mut anna, r#"{"type":"leave"}"#).await;
    let empty = |m: &Value| m["type"] == "walkers" && m["walkers"].as_array().unwrap().is_empty();
    assert!(next_matching(&mut rider, Duration::from_secs(5), empty).await.is_some());
    // The list is due ten times a second: half a second without one means no more come.
    assert!(
        next_matching(&mut rider, Duration::from_millis(500), |m| m["type"] == "walkers")
            .await
            .is_none()
    );
}

#[tokio::test]
async fn a_walker_gets_the_others_nearest_first() {
    let addr = start_server(0).await;
    let (mut anna, _) = walk(addr, "Anna").await;
    roam(&mut anna, 100.0, 0.0).await;
    let mut others = Vec::new();
    for (name, x) in [("Far", 0.0), ("Near", 95.0), ("Between", 130.0)] {
        let (mut socket, id) = walk(addr, name).await;
        roam(&mut socket, x, 0.0).await;
        others.push((socket, id));
    }
    let all = next_matching(&mut anna, Duration::from_secs(5), |m| {
        m["type"] == "walkers" && m["walkers"].as_array().unwrap().len() == 3
    })
    .await
    .expect("all three are listed");
    let order: Vec<u64> = all["walkers"]
        .as_array()
        .unwrap()
        .iter()
        .map(|w| w["id"].as_u64().unwrap())
        .collect();
    assert_eq!(order, [others[1].1, others[2].1, others[0].1]);
}

#[tokio::test]
async fn a_walker_s_cheer_reaches_the_rider_with_the_walker_s_name() {
    let addr = start_server(0).await;
    let (mut anna, anna_id) = walk(addr, "Anna").await;
    let (mut rider, rider_id) = ride(addr, "Rita", "[]").await;
    send(&mut anna, &format!(r#"{{"type":"cheer","rider_id":{rider_id}}}"#)).await;
    let cheer = expect_type(&mut rider, "cheer").await;
    assert_eq!(
        (cheer["name"].as_str(), cheer["walker_id"].as_u64()),
        (Some("Anna"), Some(anna_id))
    );
    assert!(cheer.get("rider_id").is_none(), "no rider sent it");
}

#[tokio::test]
async fn joining_on_foot_checks_route_name_and_look() {
    let addr = start_server(0).await;
    let error = |json: &'static str| async move {
        let mut socket = connect(addr).await;
        send(&mut socket, json).await;
        expect_type(&mut socket, "error").await["code"]
            .as_str()
            .unwrap()
            .to_owned()
    };
    assert_eq!(
        error(r#"{"type":"roam_join","name":"Wanda","route_id":"nowhere"}"#).await,
        "unknown_route"
    );
    assert_eq!(
        error(r#"{"type":"roam_join","name":"  ","route_id":"rolling-hills"}"#).await,
        "invalid_name"
    );
    assert_eq!(
        error(r#"{"type":"roam_join","name":"Wanda","route_id":"rolling-hills","look":"NOT OK"}"#).await,
        "invalid_look"
    );
}

#[tokio::test]
async fn a_world_takes_fifty_walkers() {
    let addr = start_server(0).await;
    let mut walkers = Vec::new();
    for i in 0..50 {
        walkers.push(walk(addr, &format!("W{i}")).await);
    }
    let mut late = connect(addr).await;
    send(
        &mut late,
        r#"{"type":"roam_join","name":"Late","route_id":"rolling-hills"}"#,
    )
    .await;
    assert_eq!(expect_type(&mut late, "error").await["code"], "server_full");
}
