//! The REST API v1 (`/api/v1`), mounted by the game server only when accounts are
//! enabled (ADR 0061). It authenticates only with `Authorization: Bearer …` (ADR 0059),
//! never cookies or query parameters, sends JSON errors and is never cached.

use crate::bearer;
use crate::service::{IdError, IdService, Scope, TokenAuth};
use axum::extract::rejection::JsonRejection;
use axum::extract::{DefaultBodyLimit, Path, Query, Request, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;

/// The largest API request body (a workout block model from the editor is far smaller).
pub const MAX_API_BODY_BYTES: usize = 128 * 1024;
/// Rides per page, and the most a client may ask for.
const DEFAULT_RIDE_LIMIT: usize = 50;
const MAX_RIDE_LIMIT: usize = 200;

async fn no_store(request: Request, next: Next) -> Response {
    let mut response = next.run(request).await;
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

fn authed(service: &IdService, headers: &HeaderMap, scopes: &[Scope]) -> Result<TokenAuth, crate::bearer::BearerError> {
    bearer::authenticate(service, headers, scopes)
}

fn answer(result: crate::service::Result<Value>) -> Response {
    match result {
        Ok(body) => Json(body).into_response(),
        Err(error) => error.into_response(),
    }
}

fn json_rejection(rejection: JsonRejection) -> Response {
    let status = rejection.status();
    let (status, code) = if status == StatusCode::PAYLOAD_TOO_LARGE {
        (status, "payload_too_large")
    } else if status == StatusCode::UNSUPPORTED_MEDIA_TYPE {
        (StatusCode::BAD_REQUEST, "json_required")
    } else {
        (StatusCode::BAD_REQUEST, "bad_json")
    };
    (status, Json(json!({ "error": code }))).into_response()
}

/// The routes for any outer state (the service brings its own).
pub fn router<S: Clone + Send + Sync + 'static>(service: Arc<IdService>) -> Router<S> {
    Router::new()
        .route("/me", get(me))
        .route("/riders/{rider}", get(rider))
        .route("/rides", get(rides))
        .route("/rides/{ride}", get(ride))
        .route("/workouts", get(workouts).post(create_workout))
        .route("/workouts/{workout}", get(workout))
        .layer(DefaultBodyLimit::max(MAX_API_BODY_BYTES))
        .layer(middleware::from_fn(no_store))
        .with_state(service)
}

async fn me(State(service): State<Arc<IdService>>, headers: HeaderMap) -> Response {
    let auth = match authed(&service, &headers, &[Scope::Read]) {
        Ok(auth) => auth,
        Err(error) => return error.into_response(),
    };
    answer(service.api_me(&auth.account))
}

async fn rider(State(service): State<Arc<IdService>>, headers: HeaderMap, Path(rider): Path<String>) -> Response {
    let auth = match authed(&service, &headers, &[Scope::Read]) {
        Ok(auth) => auth,
        Err(error) => return error.into_response(),
    };
    answer(service.api_rider(&auth.account, &rider))
}

fn rides_page(
    service: &IdService,
    account: &crate::store::Account,
    query: HashMap<String, String>,
) -> Result<Value, IdError> {
    let limit = match query.get("limit") {
        None => DEFAULT_RIDE_LIMIT,
        Some(value) => value
            .parse::<usize>()
            .ok()
            .filter(|limit| (1..=MAX_RIDE_LIMIT).contains(limit))
            .ok_or(IdError::BadRequest("bad_limit"))?,
    };
    let before = match query.get("before") {
        None => None,
        Some(value) => Some(value.parse::<i64>().map_err(|_| IdError::BadRequest("bad_before"))?),
    };
    service.api_rides(account, limit, before)
}

async fn rides(
    State(service): State<Arc<IdService>>,
    headers: HeaderMap,
    query: Query<HashMap<String, String>>,
) -> Response {
    let auth = match authed(&service, &headers, &[Scope::Read]) {
        Ok(auth) => auth,
        Err(error) => return error.into_response(),
    };
    answer(rides_page(&service, &auth.account, query.0))
}

async fn ride(State(service): State<Arc<IdService>>, headers: HeaderMap, Path(ride): Path<String>) -> Response {
    let auth = match authed(&service, &headers, &[Scope::Read]) {
        Ok(auth) => auth,
        Err(error) => return error.into_response(),
    };
    answer(service.api_ride(&auth.account, &ride))
}

async fn workouts(State(service): State<Arc<IdService>>, headers: HeaderMap) -> Response {
    let auth = match authed(&service, &headers, &[Scope::Read]) {
        Ok(auth) => auth,
        Err(error) => return error.into_response(),
    };
    answer(service.api_workouts(&auth.account))
}

async fn workout(State(service): State<Arc<IdService>>, headers: HeaderMap, Path(workout): Path<String>) -> Response {
    let auth = match authed(&service, &headers, &[Scope::Read]) {
        Ok(auth) => auth,
        Err(error) => return error.into_response(),
    };
    answer(service.api_workout(&auth.account, &workout))
}

async fn create_workout(
    State(service): State<Arc<IdService>>,
    headers: HeaderMap,
    payload: Result<Json<Value>, JsonRejection>,
) -> Response {
    let auth = match authed(&service, &headers, &[Scope::WorkoutsWrite]) {
        Ok(auth) => auth,
        Err(error) => return error.into_response(),
    };
    let Json(body) = match payload {
        Ok(json) => json,
        Err(rejection) => return json_rejection(rejection),
    };
    match service.api_create_workout(&auth.account, &body) {
        Ok(body) => (StatusCode::CREATED, Json(body)).into_response(),
        Err(error) => error.into_response(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::service::testing::{fixture, Fixture};
    use axum::body::Body;
    use axum::http::{Method, Request as HttpRequest};
    use base64::engine::general_purpose::STANDARD;
    use base64::Engine as _;
    use http_body_util::BodyExt as _;
    use p256::ecdsa::signature::Signer as _;
    use p256::pkcs8::EncodePublicKey as _;
    use tower::ServiceExt as _;

    struct Reply {
        status: StatusCode,
        headers: HeaderMap,
        body: Value,
    }

    async fn call(
        app: &Router,
        method: Method,
        path: &str,
        token: Option<&str>,
        cookie: Option<&str>,
        body: Option<Value>,
    ) -> Reply {
        let mut request = HttpRequest::builder().method(method).uri(path);
        if let Some(token) = token {
            request = request.header(header::AUTHORIZATION, format!("Bearer {token}"));
        }
        if let Some(cookie) = cookie {
            request = request.header(header::COOKIE, format!("openradlr_id={cookie}"));
        }
        let request = match body {
            Some(body) => request
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(body.to_string())),
            None => request.body(Body::empty()),
        }
        .unwrap();
        let response = app.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let headers = response.headers().clone();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        Reply { status, headers, body }
    }

    fn app(service: Arc<IdService>) -> Router {
        router(service)
    }

    async fn token(f: &Fixture, account: &crate::store::Account, scopes: &[Scope]) -> String {
        f.service
            .create_token(account, "API", scopes)
            .unwrap()
            .secret
            .expose()
            .to_owned()
    }

    fn link_rider(f: &Fixture, account: &crate::store::Account, seed: u8) -> String {
        let key = p256::ecdsa::SigningKey::from_slice(&[seed; 32]).unwrap();
        let public = STANDARD.encode(key.verifying_key().to_public_key_der().unwrap().as_bytes());
        let challenge = f.service.rider_challenge(account);
        let signature: p256::ecdsa::Signature = key.sign(crate::rider_key::link_message(&challenge).as_bytes());
        f.service
            .link_rider(
                account,
                &public,
                &challenge,
                &STANDARD.encode(signature.to_bytes()),
                "Anna",
            )
            .unwrap()
    }

    #[tokio::test]
    async fn api_needs_a_bearer_token_not_a_cookie() {
        let f = fixture();
        let signed_in = f.sign_in("anna@example.org").await;
        let app = app(Arc::clone(&f.service));
        let no_auth = call(&app, Method::GET, "/me", None, None, None).await;
        assert_eq!(no_auth.status, StatusCode::UNAUTHORIZED);
        assert_eq!(no_auth.headers[header::CACHE_CONTROL], "no-store");
        assert!(no_auth.headers.get(header::WWW_AUTHENTICATE).is_some());
        assert!(!no_auth.headers.contains_key(header::ACCESS_CONTROL_ALLOW_ORIGIN));
        let cookie_only = call(&app, Method::GET, "/me", None, Some(&signed_in.session), None).await;
        assert_eq!(cookie_only.status, StatusCode::UNAUTHORIZED);
        let read = token(&f, &signed_in.account, &[Scope::Read]).await;
        let ok = call(&app, Method::GET, "/me", Some(&read), None, None).await;
        assert_eq!(ok.status, StatusCode::OK);
        assert_eq!(ok.headers[header::CACHE_CONTROL], "no-store");
        assert!(!ok.headers.contains_key(header::ACCESS_CONTROL_ALLOW_ORIGIN));
    }

    #[tokio::test]
    async fn scopes_are_enforced_per_endpoint() {
        let f = fixture();
        let signed_in = f.sign_in("anna@example.org").await;
        let app = app(Arc::clone(&f.service));
        let write = token(&f, &signed_in.account, &[Scope::WorkoutsWrite]).await;
        let read = token(&f, &signed_in.account, &[Scope::Read]).await;
        for path in ["/me", "/workouts"] {
            let reply = call(&app, Method::GET, path, Some(&write), None, None).await;
            assert_eq!(reply.status, StatusCode::FORBIDDEN);
            assert_eq!(reply.body["error"], "insufficient_scope");
            assert!(reply.headers[header::WWW_AUTHENTICATE]
                .to_str()
                .unwrap()
                .contains("scope=\"read\""));
        }
        let body = json!({"name": "Test", "blocks": [{"kind": "steady", "durationS": 60, "from": 1}]});
        let refused = call(&app, Method::POST, "/workouts", Some(&read), None, Some(body.clone())).await;
        assert_eq!(refused.status, StatusCode::FORBIDDEN);
        let created = call(&app, Method::POST, "/workouts", Some(&write), None, Some(body)).await;
        assert_eq!(created.status, StatusCode::CREATED);
    }

    #[tokio::test]
    async fn me_and_rider_profile_hide_email_secrets_and_other_riders() {
        let f = fixture();
        let signed_in = f.sign_in("anna@example.org").await;
        let app = app(Arc::clone(&f.service));
        let read = token(&f, &signed_in.account, &[Scope::Read]).await;
        let rider_id = link_rider(&f, &signed_in.account, 9);
        let snapshot = json!({
            "profile": {
                "name": "Anna", "weightKg": 67, "units": "metric", "ftp": 240,
                "ftpSource": "tested", "ftpDate": 100, "levelW": null,
                "publicKey": "pk", "privateKeyJwk": {"kty": "EC"}
            },
            "goals": [{"name": "Climb"}],
            "settings": {"openradlr.workouts": "secret"},
        });
        f.service
            .put_snapshot(&signed_in.account, &rider_id, &snapshot)
            .unwrap();
        let me = call(&app, Method::GET, "/me", Some(&read), None, None).await;
        assert_eq!(me.status, StatusCode::OK);
        assert_eq!(me.body["riders"][0]["rider_id"], rider_id.as_str());
        assert!(me.body.get("email").is_none());
        assert!(me.body.get("passkeys").is_none());
        let profile = call(
            &app,
            Method::GET,
            &format!("/riders/{rider_id}"),
            Some(&read),
            None,
            None,
        )
        .await;
        assert_eq!(profile.status, StatusCode::OK);
        assert_eq!(profile.body["profile"]["ftp"], 240);
        assert_eq!(profile.body["goals"], json!([{"name": "Climb"}]));
        assert!(profile.body["profile"].get("publicKey").is_none());
        assert!(profile.body["profile"].get("privateKeyJwk").is_none());
        assert!(profile.body.get("settings").is_none());
        assert_eq!(
            call(&app, Method::GET, "/riders/not-ours", Some(&read), None, None)
                .await
                .status,
            StatusCode::NOT_FOUND
        );
    }

    #[tokio::test]
    async fn rides_are_deduplicated_newest_first_without_splits_and_deleted_ones_are_gone() {
        let f = fixture();
        let signed_in = f.sign_in("anna@example.org").await;
        let app = app(Arc::clone(&f.service));
        let read = token(&f, &signed_in.account, &[Scope::Read]).await;
        let one = link_rider(&f, &signed_in.account, 9);
        let two = link_rider(&f, &signed_in.account, 10);
        let ride = |id: i64, power: i32| json!({"id": id.to_string(), "startedAt": id, "avgPower": power, "splits": [{"avgPower": power}], "curve": [1, 2]});
        f.service
            .put_ride(&signed_in.account, &one, "3000", &ride(3000, 200))
            .unwrap();
        f.service
            .put_ride(&signed_in.account, &two, "1000", &ride(1000, 150))
            .unwrap();
        f.service
            .put_ride(&signed_in.account, &one, "2000", &ride(2000, 180))
            .unwrap();
        f.advance(1);
        f.service
            .put_ride(&signed_in.account, &two, "2000", &ride(2000, 190))
            .unwrap();
        let listed = call(&app, Method::GET, "/rides?limit=2", Some(&read), None, None).await;
        assert_eq!(listed.status, StatusCode::OK);
        let list = listed.body["rides"].as_array().unwrap();
        assert_eq!(list.len(), 2);
        assert_eq!(list[0]["id"], "3000");
        assert_eq!(list[1]["id"], "2000");
        assert!(list[0].get("splits").is_none() && list[0].get("curve").is_none());
        let next = listed.body["next_before"].as_i64().unwrap();
        assert_eq!(next, 2000);
        let next_page = call(
            &app,
            Method::GET,
            &format!("/rides?before={next}"),
            Some(&read),
            None,
            None,
        )
        .await;
        assert_eq!(next_page.body["rides"].as_array().unwrap().len(), 1);
        assert_eq!(next_page.body["rides"][0]["id"], "1000");
        let detail = call(&app, Method::GET, "/rides/2000", Some(&read), None, None).await;
        assert_eq!(detail.status, StatusCode::OK);
        assert_eq!(detail.body["splits"], json!([{"avgPower": 190}]));
        assert_eq!(detail.body["curve"], json!([1, 2]));

        f.service.delete_ride(&signed_in.account, &one, "3000").unwrap();
        assert_eq!(
            call(&app, Method::GET, "/rides/3000", Some(&read), None, None)
                .await
                .status,
            StatusCode::NOT_FOUND
        );
        let listed = call(&app, Method::GET, "/rides", Some(&read), None, None).await;
        assert!(!listed.body["rides"]
            .as_array()
            .unwrap()
            .iter()
            .any(|r| r["id"] == "3000"));
        for query in ["?limit=0", "?limit=201", "?before=nope"] {
            let reply = call(&app, Method::GET, &format!("/rides{query}"), Some(&read), None, None).await;
            assert_eq!(reply.status, StatusCode::BAD_REQUEST, "{query}");
        }
    }

    #[tokio::test]
    async fn workouts_are_created_listed_read_and_not_returned_once_deleted() {
        let f = fixture();
        let signed_in = f.sign_in("anna@example.org").await;
        let app = app(Arc::clone(&f.service));
        let write = token(&f, &signed_in.account, &[Scope::WorkoutsWrite]).await;
        let read = token(&f, &signed_in.account, &[Scope::Read]).await;
        let body = json!({
            "name": "Ana & Jo",
            "description": "Build",
            "blocks": [
                {"kind": "warmup", "durationS": 300, "from": 0.45, "to": 0.75},
                {"kind": "steady", "durationS": 600, "from": 0.8, "cadence": 90},
            ],
        });
        let created = call(&app, Method::POST, "/workouts", Some(&write), None, Some(body)).await;
        assert_eq!(created.status, StatusCode::CREATED);
        let id = created.body["id"].as_str().unwrap().to_owned();
        assert_eq!(created.body["name"], "Ana & Jo");
        assert!(created.body["xml"]
            .as_str()
            .unwrap()
            .contains("<name>Ana &amp; Jo</name>"));
        assert_eq!(created.body["blocks"].as_array().unwrap().len(), 2);
        let listed = call(&app, Method::GET, "/workouts", Some(&read), None, None).await;
        assert_eq!(listed.status, StatusCode::OK);
        assert_eq!(listed.body["workouts"][0]["id"], id.as_str());
        assert_eq!(listed.body["workouts"][0]["name"], "Ana & Jo");
        let detail = call(&app, Method::GET, &format!("/workouts/{id}"), Some(&read), None, None).await;
        assert_eq!(detail.status, StatusCode::OK);
        assert_eq!(detail.body["xml"], created.body["xml"]);
        assert_eq!(detail.body["blocks"], created.body["blocks"]);

        // Bad input is rejected with a stable code and JSON.
        let bad = call(
            &app,
            Method::POST,
            "/workouts",
            Some(&write),
            None,
            Some(json!({"name": "Bad", "blocks": [{"kind": "steady", "durationS": 60, "from": 5}]})),
        )
        .await;
        assert_eq!(
            (bad.status, bad.body["error"].as_str()),
            (StatusCode::BAD_REQUEST, Some("bad_power"))
        );
        let malformed = call(&app, Method::POST, "/workouts", Some(&write), None, Some(json!([]))).await;
        assert_eq!(
            (malformed.status, malformed.body["error"].as_str()),
            (StatusCode::BAD_REQUEST, Some("bad_workout"))
        );

        let tombstoned = f
            .service
            .put_workout(
                &signed_in.account,
                &id,
                created.body["at"].as_i64().unwrap() + 1000,
                None,
            )
            .unwrap();
        assert_eq!(tombstoned["xml"], Value::Null);
        assert_eq!(
            call(&app, Method::GET, &format!("/workouts/{id}"), Some(&read), None, None)
                .await
                .status,
            StatusCode::NOT_FOUND
        );
        let listed = call(&app, Method::GET, "/workouts", Some(&read), None, None).await;
        assert_eq!(listed.body["workouts"], json!([]));
    }

    #[tokio::test]
    async fn unknown_tokens_and_other_accounts_see_nothing() {
        let f = fixture();
        let anna = f.sign_in("anna@example.org").await;
        let bert = f.sign_in("bert@example.org").await;
        let app = app(Arc::clone(&f.service));
        let unknown = format!("orad_pat_{}", "A".repeat(43));
        let reply = call(&app, Method::GET, "/me", Some(&unknown), None, None).await;
        assert_eq!(reply.status, StatusCode::UNAUTHORIZED);
        assert_eq!(reply.body["error"], "invalid_token");
        let token = token(&f, &bert.account, &[Scope::Read]).await;
        let created = f
            .service
            .api_create_workout(
                &anna.account,
                &json!({"name": "Anna's", "blocks": [{"kind": "steady", "durationS": 60, "from": 1}]}),
            )
            .unwrap();
        let id = created["id"].as_str().unwrap();
        assert_eq!(
            call(&app, Method::GET, &format!("/workouts/{id}"), Some(&token), None, None)
                .await
                .status,
            StatusCode::NOT_FOUND
        );
        let listed = call(&app, Method::GET, "/workouts", Some(&token), None, None).await;
        assert_eq!(listed.body["workouts"], json!([]));
    }
}
