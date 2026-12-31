//! Events riders host themselves (#215), over HTTP and the game's WebSocket on a real server.

use futures_util::{SinkExt, StreamExt};
use openradlr_server::app;
use openradlr_server::config::{Config, EventsSetting};
use reqwest::{Client, StatusCode};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};

type Socket = WebSocketStream<MaybeTlsStream<tokio::net::TcpStream>>;

const ROUTES_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../routes");

struct Server {
    addr: String,
    http: Client,
}

/// A server whose own timetable has one race, a year from now, so every slot is free to host in.
async fn start_server() -> Server {
    let far = now_s() + 365.0 * 86_400.0;
    start_with(
        json!([{ "id": "far", "name": "Far", "kind": "race", "route_id": "rolling-hills", "laps": 1,
        "every_s": far, "offset_s": 0, "lobby_s": 60, "duration_s": 600 }]),
    )
    .await
}

async fn start_with(timetable: Value) -> Server {
    static NEXT: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
    let n = NEXT.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
    let dir = std::env::temp_dir().join(format!("openradlr-hosted-e2e-{}-{n}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("events.json");
    std::fs::write(&file, timetable.to_string()).unwrap();
    let config = Config {
        route_file: PathBuf::from(ROUTES_DIR).join("rolling-hills.json"),
        target_riders: 0,
        bot_seed: Some(1),
        events: EventsSetting::File(file),
        ..Config::default()
    };
    let router = app::build(&config).expect("app builds");
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap().to_string();
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    Server {
        addr,
        http: Client::new(),
    }
}

fn now_s() -> f64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_secs_f64()
}

impl Server {
    async fn host(&self, starts_in_s: f64) -> (StatusCode, Value) {
        self.host_a("group_ride", starts_in_s).await
    }

    async fn host_a(&self, kind: &str, starts_in_s: f64) -> (StatusCode, Value) {
        let request = json!({ "host": "Anna", "kind": kind, "route_id": "rolling-hills",
            "distance_m": 20_000, "starts_at_s": now_s() + starts_in_s });
        let response = self
            .http
            .post(format!("http://{}/api/events/hosted", self.addr))
            .json(&request)
            .send()
            .await
            .unwrap();
        (response.status(), response.json().await.unwrap())
    }

    async fn get(&self, path: &str) -> Value {
        let response = self.http.get(format!("http://{}{path}", self.addr)).send().await;
        response.unwrap().json().await.unwrap()
    }

    async fn cancel(&self, code: &str, key: &str) -> StatusCode {
        let request = self
            .http
            .delete(format!("http://{}/api/events/hosted/{code}", self.addr))
            .header("x-host-key", key);
        request.send().await.unwrap().status()
    }

    async fn rider(&self, name: &str) -> Socket {
        let (mut socket, _) = connect_async(format!("ws://{}/ws", self.addr)).await.unwrap();
        send(&mut socket, json!({ "type": "hello", "protocol_version": 2 })).await;
        send(&mut socket, json!({ "type": "join", "name": name, "weight_kg": 70 })).await;
        until(&mut socket, |m| m["type"] == "joined").await;
        socket
    }
}

async fn send(socket: &mut Socket, message: Value) {
    socket.send(Message::text(message.to_string())).await.unwrap();
}

/// Reads messages until one fits.
async fn until(socket: &mut Socket, fits: impl Fn(&Value) -> bool) -> Value {
    let read = async {
        loop {
            let Message::Text(text) = socket.next().await.expect("open").expect("a frame") else {
                continue;
            };
            let message: Value = serde_json::from_str(&text).unwrap();
            if fits(&message) {
                return message;
            }
        }
    };
    tokio::time::timeout(Duration::from_secs(10), read)
        .await
        .expect("the message arrives in time")
}

#[tokio::test]
async fn a_hosted_ride_is_reached_by_its_code_only() {
    let server = start_server().await;
    let (status, created) = server.host(300.0).await;
    assert_eq!(status, StatusCode::CREATED);
    let code = created["event"]["code"].as_str().unwrap();
    let listed = server.get(&format!("/api/events/hosted?codes={code},NOSUCHCD")).await;
    assert_eq!(listed["events"].as_array().unwrap().len(), 1);
    assert_eq!(listed["events"][0]["host"], "Anna");
    assert_eq!(listed["events"][0].get("key"), None);

    let info = server.get("/api/info").await;
    assert_eq!(info["hosting"], true);
    assert!(!info["events"].to_string().contains(code));
}

#[tokio::test]
async fn a_guest_joins_the_lobby_and_the_host_calls_it_off() {
    let server = start_server().await;
    let (_, created) = server.host(300.0).await;
    let (code, id) = (created["event"]["code"].as_str().unwrap(), &created["event"]["id"]);
    let mut guest = server.rider("Ben").await;
    // The lobby opens with the game's next tick: ask until it lets the guest in.
    let state = loop {
        send(&mut guest, json!({ "type": "join_event", "event_id": id })).await;
        let answer = until(&mut guest, |m| m["type"] == "error" || m["event"]["entered"] == true).await;
        if answer["type"] == "state" {
            break answer;
        }
        // Once per server update: asked faster, the rate limit drops the question unanswered.
        until(&mut guest, |m| m["type"] == "state").await;
    };
    assert_eq!(state["event"]["name"], "Anna · Rolling Hills");

    assert_eq!(server.cancel(code, "guess").await, StatusCode::NOT_FOUND);
    assert_eq!(
        server.cancel(code, created["key"].as_str().unwrap()).await,
        StatusCode::NO_CONTENT
    );
    until(&mut guest, |m| m["type"] == "error" && m["code"] == "event_cancelled").await;
    until(&mut guest, |m| m["type"] == "state" && m.get("event").is_none()).await;
}

#[tokio::test]
async fn a_taken_time_names_a_free_one() {
    let server = start_server().await;
    server.host(3600.0).await;
    let (status, refused) = server.host(3900.0).await;
    assert_eq!(status, StatusCode::CONFLICT);
    assert_eq!(refused["code"], "route_busy");
    assert!(refused["detail"]["free_at_s"].as_f64().unwrap() > now_s() + 3900.0);
}

#[tokio::test]
async fn a_server_without_a_gap_in_its_timetable_offers_no_hosting() {
    let server = start_with(
        json!([{ "id": "all-day", "name": "All day", "kind": "race", "route_id": "rolling-hills",
        "laps": 1, "every_s": 1800, "offset_s": 0, "lobby_s": 600, "duration_s": 1200 }]),
    )
    .await;
    let info = server.get("/api/info").await;
    assert_eq!(info["hosting"], false);
    assert_eq!(info["routes"][0]["no_hosting"], true);
}

#[tokio::test]
async fn strangers_can_race_beside_a_hosted_ride_but_hear_that_a_hosted_race_has_the_route() {
    for (kind, taken) in [("group_ride", false), ("race", true)] {
        let server = start_server().await;
        let (_, created) = server.host_a(kind, 300.0).await;
        let code = created["event"]["code"].as_str().unwrap();
        let mut stranger = server.rider("Cem").await;
        // The lobby opens with one of the game's next ticks.
        for _ in 0..4 {
            until(&mut stranger, |m| m["type"] == "state").await;
        }
        let state = until(&mut stranger, |m| m["type"] == "state").await;
        assert_eq!(state["route_taken"] == true, taken, "{kind}");
        assert!(!state.to_string().contains(code));
        send(&mut stranger, json!({ "type": "start_race", "laps": 1 })).await;
        let answer = until(&mut stranger, |m| {
            m["type"] == "error" || m["race"]["phase"] == "countdown"
        });
        assert_eq!(answer.await["type"] == "error", taken, "{kind}");
    }
}
