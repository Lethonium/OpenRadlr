//! Recorded videos (#174): `/video/*` from `OPENRADLR_VIDEO_DIR`, listed in `/api/info`.

use openradlr_server::app;
use openradlr_server::config::Config;
use serde_json::Value;
use std::net::SocketAddr;
use std::path::PathBuf;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

const ROUTES_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../routes");

/// A fresh video directory with the menu video and Rolling Hills' video and track.
fn video_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("openradlr-videos-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("menu")).unwrap();
    std::fs::create_dir_all(dir.join("routes/rolling-hills")).unwrap();
    std::fs::write(dir.join("menu/island.mp4"), vec![7u8; 4096]).unwrap();
    std::fs::write(dir.join("routes/rolling-hills/video-720.mp4"), vec![7u8; 4096]).unwrap();
    std::fs::write(
        dir.join("routes/rolling-hills/track.json"),
        format!("[{}]", "1.0,".repeat(2000) + "1.0"),
    )
    .unwrap();
    dir
}

async fn start(video_dir: Option<PathBuf>) -> SocketAddr {
    let config = Config {
        route_file: PathBuf::from(ROUTES_DIR).join("rolling-hills.json"),
        events: openradlr_server::config::EventsSetting::Off,
        video_dir,
        ..Config::default()
    };
    let router = app::build(&config).expect("app builds");
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    addr
}

/// Status, lower-cased head and body bytes of a GET with extra header lines.
async fn get(addr: SocketAddr, path: &str, headers: &str) -> (u16, String, Vec<u8>) {
    let mut stream = tokio::net::TcpStream::connect(addr).await.unwrap();
    let request = format!("GET {path} HTTP/1.1\r\nHost: test\r\nConnection: close\r\n{headers}\r\n");
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut response = Vec::new();
    stream.read_to_end(&mut response).await.unwrap();
    let split = response.windows(4).position(|w| w == b"\r\n\r\n").unwrap();
    let head = String::from_utf8_lossy(&response[..split]).to_lowercase();
    let status = head[9..12].parse().unwrap();
    (status, head, response[split + 4..].to_vec())
}

#[tokio::test]
async fn video_route_serves_ranges() {
    let addr = start(Some(video_dir("ranges"))).await;
    let (status, head, body) = get(addr, "/video/menu/island.mp4", "Range: bytes=0-9\r\n").await;
    assert_eq!(status, 206);
    assert!(head.contains("content-range: bytes 0-9/4096"), "{head}");
    assert_eq!(body.len(), 10);
}

#[tokio::test]
async fn video_is_not_compressed() {
    let addr = start(Some(video_dir("plain"))).await;
    let (status, head, _) = get(
        addr,
        "/video/routes/rolling-hills/video-720.mp4",
        "Accept-Encoding: br, gzip\r\n",
    )
    .await;
    assert_eq!(status, 200);
    assert!(!head.contains("content-encoding"), "{head}");
}

#[tokio::test]
async fn track_json_is_still_compressed() {
    let addr = start(Some(video_dir("track"))).await;
    let (status, head, _) = get(
        addr,
        "/video/routes/rolling-hills/track.json",
        "Accept-Encoding: br\r\n",
    )
    .await;
    assert_eq!(status, 200);
    assert!(head.contains("content-encoding: br"), "{head}");
}

#[tokio::test]
async fn no_video_dir_404s() {
    let addr = start(None).await;
    let (status, _, _) = get(addr, "/video/menu/island.mp4", "").await;
    assert_eq!(status, 404);
}

#[tokio::test]
async fn info_lists_videos() {
    let addr = start(Some(video_dir("info"))).await;
    let (_, _, body) = get(addr, "/api/info", "").await;
    let info: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(info["videos"]["menu"], Value::Bool(true));
    assert_eq!(
        info["videos"]["routes"],
        serde_json::json!([{"id": "rolling-hills", "qualities": [720]}])
    );
}

#[tokio::test]
async fn info_without_video_dir_lists_none() {
    let addr = start(None).await;
    let (_, _, body) = get(addr, "/api/info", "").await;
    let info: Value = serde_json::from_slice(&body).unwrap();
    assert_eq!(info["videos"], serde_json::json!({"menu": false, "routes": []}));
}
