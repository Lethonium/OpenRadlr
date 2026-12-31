//! `/api/v1` exists only when accounts are enabled (`OPENRADLR_ID=on`).

use openradlr_server::app;
use openradlr_server::config::Config;
use std::net::SocketAddr;
use std::path::PathBuf;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

const ROUTES_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../routes");

async fn start() -> SocketAddr {
    let config = Config {
        route_file: PathBuf::from(ROUTES_DIR).join("rolling-hills.json"),
        events: openradlr_server::config::EventsSetting::Off,
        ..Config::default()
    };
    let router = app::build(&config).expect("app builds");
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    addr
}

async fn status(addr: SocketAddr, path: &str) -> u16 {
    let mut stream = tokio::net::TcpStream::connect(addr).await.unwrap();
    let request = format!("GET {path} HTTP/1.1\r\nHost: test\r\nConnection: close\r\n\r\n");
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut response = Vec::new();
    stream.read_to_end(&mut response).await.unwrap();
    let head = String::from_utf8_lossy(&response);
    head[9..12].parse().unwrap()
}

#[tokio::test]
async fn api_v1_is_not_found_without_accounts() {
    let addr = start().await;
    assert_eq!(status(addr, "/api/v1/me").await, 404);
    assert_eq!(status(addr, "/api/v1/workouts").await, 404);
}
