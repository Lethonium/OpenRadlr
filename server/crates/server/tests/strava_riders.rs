//! Several riders of one browser, each with their own Strava account (#113): a real server whose
//! session store already holds two accounts, asked over HTTP and WebSocket.

use openradlr_server::auth::now_s;
use openradlr_server::config::{Config, EventsSetting};
use openradlr_server::session_store::SessionStore;
use openradlr_server::strava::{Account, Accounts, StravaConfig, MAX_EXTRA_SESSIONS};
use openradlr_server::{app, strava};
use reqwest::header::{COOKIE, LOCATION, SET_COOKIE};
use reqwest::{redirect, Client, Response, StatusCode};
use std::path::PathBuf;
use std::sync::atomic::{AtomicU32, Ordering};
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::client::IntoClientRequest;

const ROUTES_DIR: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../routes");
const SECRET_KEY: &str = "0123456789abcdef0123456789abcdef";
const BEN: &str = "k3x9q0ab";

struct Browser {
    base: String,
    http: Client,
    cookies: String,
}

fn account(athlete_id: u64, name: &str) -> Account {
    Account {
        athlete_id,
        name: name.into(),
        can_upload: false,
        access_token: "a".into(),
        refresh_token: "r".into(),
        expires_at: now_s() + 3600,
    }
}

/// A server that needs Strava, and a browser where Anna is the first rider and Ben the second.
async fn shared_browser() -> Browser {
    static NEXT: AtomicU32 = AtomicU32::new(0);
    let dir = std::env::temp_dir().join(format!(
        "openradlr-strava-riders-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    let store = SessionStore::open(&dir, SECRET_KEY).expect("store opens");
    let accounts = Accounts::with_store(store, now_s());
    let anna = accounts.insert(account(1, "Anna"), now_s());
    let ben = accounts.insert(account(2, "Ben"), now_s());
    drop(accounts);

    let config = Config {
        route_file: PathBuf::from(ROUTES_DIR).join("rolling-hills.json"),
        target_riders: 0,
        bot_seed: Some(1),
        events: EventsSetting::Off,
        strava: Some(StravaConfig {
            client_id: "1".into(),
            client_secret: "s".into(),
            redirect_uri: "http://localhost/auth/strava/callback".into(),
            public_url: "http://localhost".into(),
        }),
        require_strava: true,
        data_dir: Some(dir),
        secret_key: Some(SECRET_KEY.into()),
        ..Config::default()
    };
    let router = app::build(&config).expect("app builds");
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let base = listener.local_addr().unwrap().to_string();
    tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    Browser {
        base,
        http: Client::builder().redirect(redirect::Policy::none()).build().unwrap(),
        cookies: format!(
            "{}={anna}; {}_{BEN}={ben}",
            strava::SESSION_COOKIE,
            strava::SESSION_COOKIE
        ),
    }
}

impl Browser {
    async fn get(&self, path: &str) -> Response {
        let request = self.http.get(format!("http://{}{path}", self.base));
        request.header(COOKIE, &self.cookies).send().await.unwrap()
    }

    async fn post(&self, path: &str) -> Response {
        let request = self.http.post(format!("http://{}{path}", self.base));
        request.header(COOKIE, &self.cookies).send().await.unwrap()
    }

    /// The name of the account `path` answers with, None when it is not connected.
    async fn name(&self, path: &str) -> Option<String> {
        let response = self.get(path).await;
        if response.status() != StatusCode::OK {
            return None;
        }
        let me: serde_json::Value = serde_json::from_str(&response.text().await.unwrap()).unwrap();
        me["name"].as_str().map(str::to_owned)
    }

    /// Whether the server lets this rider open the ride's connection.
    async fn can_ride(&self, path: &str) -> bool {
        let mut request = format!("ws://{}{path}", self.base).into_client_request().unwrap();
        request.headers_mut().insert("cookie", self.cookies.parse().unwrap());
        connect_async(request).await.is_ok()
    }
}

fn set_cookies(response: &Response) -> Vec<String> {
    let values = response.headers().get_all(SET_COOKIE).iter();
    values.map(|value| value.to_str().unwrap().to_owned()).collect()
}

#[tokio::test]
async fn two_riders_are_connected_to_two_accounts_at_once() {
    let browser = shared_browser().await;
    assert_eq!(browser.name("/api/me").await.as_deref(), Some("Anna"));
    assert_eq!(
        browser.name(&format!("/api/me?rider={BEN}")).await.as_deref(),
        Some("Ben")
    );
}

#[tokio::test]
async fn a_rider_without_a_login_never_gets_someone_elses() {
    let browser = shared_browser().await;
    assert_eq!(browser.name("/api/me?rider=other").await, None);
    assert_eq!(browser.name("/api/me?rider=not%3Bvalid").await, None);
}

#[tokio::test]
async fn logging_out_one_rider_keeps_the_other_connected() {
    let browser = shared_browser().await;
    let response = browser.post(&format!("/auth/logout?rider={BEN}")).await;
    let cleared = set_cookies(&response);
    assert_eq!(cleared.len(), 1);
    assert!(
        cleared[0].starts_with(&format!("openradlr_session_{BEN}=; ")),
        "{cleared:?}"
    );
    assert_eq!(browser.name(&format!("/api/me?rider={BEN}")).await, None);
    assert_eq!(browser.name("/api/me").await.as_deref(), Some("Anna"));
}

#[tokio::test]
async fn a_ride_needs_the_login_of_the_rider_who_joins() {
    let browser = shared_browser().await;
    assert!(browser.can_ride(&format!("/ws?rider={BEN}")).await);
    assert!(!browser.can_ride("/ws?rider=other").await);
}

#[tokio::test]
async fn a_login_remembers_its_rider_on_the_way_through_strava() {
    let browser = shared_browser().await;
    let cookies = set_cookies(&browser.get("/auth/strava?rider=newrider").await);
    assert!(
        cookies
            .iter()
            .any(|c| c.starts_with("openradlr_login_rider=newrider; ")),
        "{cookies:?}"
    );
    let cookies = set_cookies(&browser.get("/auth/strava").await);
    assert!(
        cookies.iter().any(|c| c.starts_with("openradlr_login_rider=; ")),
        "{cookies:?}"
    );
}

#[tokio::test]
async fn one_browser_cannot_collect_any_number_of_logins() {
    let mut browser = shared_browser().await;
    for i in 0..MAX_EXTRA_SESSIONS {
        browser.cookies += &format!("; openradlr_session_r{i}=x");
    }
    let response = browser.get("/auth/strava?rider=newrider").await;
    assert_eq!(response.headers()[LOCATION], "/?strava=too_many");
    let response = browser.post("/auth/strava/app?rider=newrider").await;
    assert_eq!(response.status(), StatusCode::CONFLICT);
}
