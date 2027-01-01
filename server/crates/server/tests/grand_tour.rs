//! The Grand Tour: a route with a ferry crossing in it, on the bay's own map.

use futures_util::{SinkExt, StreamExt};
use openradlr_server::app;
use openradlr_server::config::{Config, EventsSetting};
use serde_json::Value;
use std::net::SocketAddr;
use std::path::PathBuf;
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
