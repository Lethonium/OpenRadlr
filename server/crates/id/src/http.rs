//! The account endpoints (see the crate docs and the design spec), mounted by the
//! game server at `/id`, on the client's own origin.
//!
//! - The session is an HttpOnly cookie, `Path=/id`, `SameSite=Lax`.
//! - Every request that changes something must be `application/json` from the
//!   service's own origin, which stops cross-site forms and scripts.
//! - Answers are never cached.

use crate::mailer::Language;
use crate::service::{IdError, IdService, Scope, SignedIn, SESSION_SECONDS};
use axum::extract::{DefaultBodyLimit, FromRequestParts, Path, Request, State};
use axum::http::request::Parts;
use axum::http::{header, HeaderMap, HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::{json, Value};
use std::convert::Infallible;
use std::net::IpAddr;
use std::sync::Arc;

pub const COOKIE: &str = "openradlr_id";
/// The largest snapshot (profile, goals, progress, settings, best laps).
pub const MAX_SNAPSHOT_BYTES: usize = 2 * 1024 * 1024;
/// The largest ride: a ride's summary, splits and power curve are a few KB.
pub const MAX_RIDE_BYTES: usize = 256 * 1024;
/// The largest workout sync write; canonical ZWO is at most about 44 KB.
pub const MAX_WORKOUT_BODY_BYTES: usize = 128 * 1024;
/// Everything else is small.
const MAX_BODY_BYTES: usize = 16 * 1024;

/// The client's address, put into the request's extensions by the server that
/// mounts the router (it knows whether to trust a proxy); `None` if it didn't.
#[derive(Debug, Clone, Copy, Default)]
pub struct ClientIp(pub Option<IpAddr>);

impl<S: Send + Sync> FromRequestParts<S> for ClientIp {
    type Rejection = Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        Ok(parts.extensions.get::<ClientIp>().copied().unwrap_or_default())
    }
}

/// The session id from the cookie, if any.
struct Session(Option<String>);

impl<S: Send + Sync> FromRequestParts<S> for Session {
    type Rejection = Infallible;

    async fn from_request_parts(parts: &mut Parts, _state: &S) -> Result<Self, Self::Rejection> {
        Ok(Session(session_cookie(&parts.headers)))
    }
}

fn session_cookie(headers: &HeaderMap) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(name, _)| *name == COOKIE)
        .map(|(_, value)| value.to_owned())
        .filter(|value| !value.is_empty() && value.len() <= 128)
}

impl IntoResponse for IdError {
    fn into_response(self) -> Response {
        let (status, code) = match self {
            IdError::BadRequest(code) => (StatusCode::BAD_REQUEST, code),
            IdError::Unauthorized(code) => (StatusCode::UNAUTHORIZED, code),
            IdError::NotFound => (StatusCode::NOT_FOUND, "not_found"),
            IdError::TooManyRequests => (StatusCode::TOO_MANY_REQUESTS, "too_many_requests"),
            IdError::Full(code) => (StatusCode::INSUFFICIENT_STORAGE, code),
            IdError::MailFailed => (StatusCode::BAD_GATEWAY, "mail_failed"),
            IdError::Internal => (StatusCode::INTERNAL_SERVER_ERROR, "internal"),
        };
        (status, Json(json!({ "error": code }))).into_response()
    }
}

type Answer = Result<Response, IdError>;

fn cookie(service: &IdService, value: &str, max_age: i64) -> HeaderValue {
    let secure = if service.settings().secure_cookies {
        "; Secure"
    } else {
        ""
    };
    HeaderValue::from_str(&format!(
        "{COOKIE}={value}; Path=/id; HttpOnly; SameSite=Lax; Max-Age={max_age}{secure}"
    ))
    .expect("session ids are hex")
}

fn signed_in(service: &IdService, signed_in: SignedIn) -> Answer {
    let mut body = service.me(&signed_in.account)?;
    body["created"] = signed_in.created.into();
    let mut response = Json(body).into_response();
    response
        .headers_mut()
        .insert(header::SET_COOKIE, cookie(service, &signed_in.session, SESSION_SECONDS));
    Ok(response)
}

fn signed_out(service: &IdService) -> Response {
    let mut response = StatusCode::NO_CONTENT.into_response();
    response
        .headers_mut()
        .insert(header::SET_COOKIE, cookie(service, "", 0));
    response
}

/// Refuses changes that don't come as JSON from the service's own origin.
async fn same_origin_json(State(service): State<Arc<IdService>>, request: Request, next: Next) -> Response {
    if request.method() != Method::GET && request.method() != Method::HEAD {
        let headers = request.headers();
        let origin_ok = headers
            .get(header::ORIGIN)
            .and_then(|value| value.to_str().ok())
            .is_some_and(|origin| origin.trim_end_matches('/') == service.settings().origin);
        let json = headers
            .get(header::CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .is_some_and(|value| value.to_ascii_lowercase().starts_with("application/json"));
        if !origin_ok {
            return IdError::BadRequest("wrong_origin").into_response();
        }
        if !json {
            return IdError::BadRequest("json_required").into_response();
        }
    }
    let mut response = next.run(request).await;
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}

/// The routes, for any outer state (the service brings its own).
pub fn router<S: Clone + Send + Sync + 'static>(service: Arc<IdService>) -> Router<S> {
    Router::new()
        .route("/v1/me", get(me))
        .route("/v1/email/start", post(email_start))
        .route("/v1/email/verify", post(email_verify))
        .route("/v1/logout", post(logout))
        .route("/v1/account", delete(delete_account))
        .route("/v1/passkeys/register/options", post(register_options))
        .route("/v1/passkeys/register", post(register))
        .route("/v1/passkeys/login/options", post(login_options))
        .route("/v1/passkeys/login", post(login))
        .route("/v1/passkeys/{id}", delete(delete_passkey))
        .route("/v1/tokens", get(tokens).post(create_token))
        .route("/v1/tokens/{id}", delete(revoke_token))
        .route("/v1/workouts", get(workouts))
        .route(
            "/v1/workouts/{id}",
            get(workout)
                .put(put_workout)
                .layer(DefaultBodyLimit::max(MAX_WORKOUT_BODY_BYTES)),
        )
        .route("/v1/riders/challenge", post(rider_challenge))
        .route("/v1/riders", post(link_rider))
        .route(
            "/v1/riders/{rider}/snapshot",
            put(put_snapshot)
                .get(get_snapshot)
                .layer(DefaultBodyLimit::max(MAX_SNAPSHOT_BYTES)),
        )
        .route("/v1/riders/{rider}/rides", get(ride_ids))
        .route(
            "/v1/riders/{rider}/heart-rate",
            put(allow_heart_rate).delete(withdraw_heart_rate),
        )
        .route(
            "/v1/riders/{rider}/rides/{ride}",
            put(put_ride)
                .get(get_ride)
                .delete(delete_ride)
                .layer(DefaultBodyLimit::max(MAX_RIDE_BYTES)),
        )
        .layer(DefaultBodyLimit::max(MAX_BODY_BYTES))
        .layer(middleware::from_fn_with_state(Arc::clone(&service), same_origin_json))
        .with_state(service)
}

fn json_text(body: String) -> Response {
    ([(header::CONTENT_TYPE, "application/json")], body).into_response()
}

async fn me(State(service): State<Arc<IdService>>, Session(session): Session) -> Answer {
    let account = service.account(session.as_deref())?;
    Ok(Json(service.me(&account)?).into_response())
}

#[derive(Deserialize)]
struct EmailStart {
    email: String,
    #[serde(default)]
    lang: Option<String>,
}

async fn email_start(
    State(service): State<Arc<IdService>>,
    ClientIp(ip): ClientIp,
    Json(body): Json<EmailStart>,
) -> Answer {
    service
        .start_email(&body.email, Language::from_tag(body.lang.as_deref()), ip)
        .await?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

#[derive(Deserialize)]
struct EmailVerify {
    email: String,
    code: String,
}

async fn email_verify(
    State(service): State<Arc<IdService>>,
    ClientIp(ip): ClientIp,
    Json(body): Json<EmailVerify>,
) -> Answer {
    let result = service.verify_email(&body.email, &body.code, ip)?;
    signed_in(&service, result)
}

async fn logout(State(service): State<Arc<IdService>>, Session(session): Session) -> Answer {
    service.sign_out(session.as_deref())?;
    Ok(signed_out(&service))
}

/// The language a change's notice mail is written in (`{"lang": "de"}`; English without).
#[derive(Deserialize, Default)]
struct Lang {
    #[serde(default)]
    lang: Option<String>,
}

async fn delete_account(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    body: axum::body::Bytes,
) -> Answer {
    let account = service.account(session.as_deref())?;
    // An empty body (or one without `lang`) writes the notice in English.
    let lang = serde_json::from_slice::<Lang>(&body).unwrap_or_default().lang;
    service
        .delete_account(&account, Language::from_tag(lang.as_deref()))
        .await?;
    Ok(signed_out(&service))
}

async fn register_options(State(service): State<Arc<IdService>>, Session(session): Session) -> Answer {
    let account = service.account(session.as_deref())?;
    Ok(Json(service.passkey_register_options(&account)?).into_response())
}

#[derive(Deserialize)]
struct Register {
    challenge: String,
    credential_id: String,
    client_data_json: String,
    authenticator_data: String,
    public_key: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    lang: Option<String>,
}

async fn register(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Json(body): Json<Register>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    service
        .passkey_register(
            &account,
            &body.challenge,
            &body.credential_id,
            &body.client_data_json,
            &body.authenticator_data,
            &body.public_key,
            &body.name,
            Language::from_tag(body.lang.as_deref()),
        )
        .await?;
    Ok(Json(service.me(&account)?).into_response())
}

async fn login_options(State(service): State<Arc<IdService>>, ClientIp(ip): ClientIp) -> Answer {
    Ok(Json(service.passkey_login_options(ip)?).into_response())
}

#[derive(Deserialize)]
struct Login {
    challenge: String,
    credential_id: String,
    client_data_json: String,
    authenticator_data: String,
    signature: String,
}

async fn login(State(service): State<Arc<IdService>>, ClientIp(ip): ClientIp, Json(body): Json<Login>) -> Answer {
    let result = service.passkey_login(
        &body.challenge,
        &body.credential_id,
        &body.client_data_json,
        &body.authenticator_data,
        &body.signature,
        ip,
    )?;
    signed_in(&service, result)
}

async fn delete_passkey(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Path(id): Path<String>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    service.delete_passkey(&account, &id)?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

async fn tokens(State(service): State<Arc<IdService>>, Session(session): Session) -> Answer {
    let account = service.account(session.as_deref())?;
    let tokens: Vec<Value> = service
        .tokens(&account)?
        .iter()
        .map(crate::service::TokenInfo::to_json)
        .collect();
    Ok(Json(json!({ "tokens": tokens })).into_response())
}

#[derive(Deserialize)]
struct CreateToken {
    name: String,
    scopes: Vec<String>,
}

async fn create_token(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Json(body): Json<CreateToken>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    let mut scopes = Vec::with_capacity(body.scopes.len());
    for name in &body.scopes {
        scopes.push(Scope::parse(name).ok_or(IdError::BadRequest("unknown_scope"))?);
    }
    let created = service.create_token(&account, &body.name, &scopes)?;
    let mut info = created.info.to_json();
    info["secret"] = json!(created.secret.expose());
    Ok((StatusCode::CREATED, Json(info)).into_response())
}

async fn revoke_token(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Path(id): Path<String>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    service.revoke_token(&account, &id)?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

async fn workouts(State(service): State<Arc<IdService>>, Session(session): Session) -> Answer {
    let account = service.account(session.as_deref())?;
    Ok(Json(service.workouts(&account)?).into_response())
}

async fn workout(State(service): State<Arc<IdService>>, Session(session): Session, Path(id): Path<String>) -> Answer {
    let account = service.account(session.as_deref())?;
    Ok(Json(service.workout_entry(&account, &id)?).into_response())
}

async fn put_workout(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Path(id): Path<String>,
    Json(body): Json<Value>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    let at = body
        .get("at")
        .and_then(Value::as_i64)
        .ok_or(IdError::BadRequest("bad_at"))?;
    let xml = match body.get("xml") {
        Some(Value::Null) => None,
        Some(Value::String(text)) => Some(text.as_str()),
        _ => return Err(IdError::BadRequest("bad_workout")),
    };
    Ok(Json(service.put_workout(&account, &id, at, xml)?).into_response())
}

async fn rider_challenge(State(service): State<Arc<IdService>>, Session(session): Session) -> Answer {
    let account = service.account(session.as_deref())?;
    Ok(Json(json!({ "challenge": service.rider_challenge(&account) })).into_response())
}

#[derive(Deserialize)]
struct Link {
    public_key: String,
    challenge: String,
    signature: String,
    #[serde(default)]
    name: String,
}

async fn link_rider(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Json(body): Json<Link>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    let rider_id = service.link_rider(&account, &body.public_key, &body.challenge, &body.signature, &body.name)?;
    Ok(Json(json!({ "rider_id": rider_id })).into_response())
}

async fn put_snapshot(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Path(rider): Path<String>,
    Json(body): Json<Value>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    service.put_snapshot(&account, &rider, &body)?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

async fn get_snapshot(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Path(rider): Path<String>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    Ok(json_text(service.snapshot(&account, &rider)?))
}

async fn ride_ids(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Path(rider): Path<String>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    let ids = service.ride_ids(&account, &rider)?;
    let deleted = service.deleted_ride_ids(&account, &rider)?;
    Ok(Json(json!({ "ids": ids, "deleted": deleted })).into_response())
}

#[derive(Deserialize)]
struct HeartRateConsent {
    terms: String,
}

async fn allow_heart_rate(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Path(rider): Path<String>,
    Json(body): Json<HeartRateConsent>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    service.allow_heart_rate(&account, &rider, &body.terms)?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

async fn withdraw_heart_rate(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Path(rider): Path<String>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    service.withdraw_heart_rate(&account, &rider)?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

async fn put_ride(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Path((rider, ride)): Path<(String, String)>,
    Json(body): Json<Value>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    service.put_ride(&account, &rider, &ride, &body)?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

async fn delete_ride(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Path((rider, ride)): Path<(String, String)>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    service.delete_ride(&account, &rider, &ride)?;
    Ok(StatusCode::NO_CONTENT.into_response())
}

async fn get_ride(
    State(service): State<Arc<IdService>>,
    Session(session): Session,
    Path((rider, ride)): Path<(String, String)>,
) -> Answer {
    let account = service.account(session.as_deref())?;
    Ok(json_text(service.ride(&account, &rider, &ride)?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::service::testing::{fixture, Fixture, ORIGIN};
    use axum::body::Body;
    use http_body_util::BodyExt as _;
    use tower::ServiceExt as _;

    struct Reply {
        status: StatusCode,
        headers: HeaderMap,
        body: Value,
    }

    async fn call(app: &Router, method: Method, path: &str, cookie: Option<&str>, body: Option<Value>) -> Reply {
        let mut request = axum::http::Request::builder()
            .method(method)
            .uri(path)
            .header(header::ORIGIN, ORIGIN);
        if let Some(cookie) = cookie {
            request = request.header(header::COOKIE, format!("{COOKIE}={cookie}"));
        }
        let request = match body {
            Some(body) => request
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(body.to_string())),
            None => request
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::empty()),
        }
        .unwrap();
        let response = app.clone().oneshot(request).await.unwrap();
        let status = response.status();
        let headers = response.headers().clone();
        let bytes = response.into_body().collect().await.unwrap().to_bytes();
        let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        Reply { status, headers, body }
    }

    fn session_from(reply: &Reply) -> String {
        let set = reply.headers[header::SET_COOKIE].to_str().unwrap();
        set.split(';').next().unwrap().split_once('=').unwrap().1.to_owned()
    }

    async fn signed_in_app() -> (Fixture, Router, String) {
        let f = fixture();
        let app: Router = router(Arc::clone(&f.service));
        let start = call(
            &app,
            Method::POST,
            "/v1/email/start",
            None,
            Some(json!({"email": "anna@example.org"})),
        )
        .await;
        assert_eq!(start.status, StatusCode::NO_CONTENT);
        let verify = call(
            &app,
            Method::POST,
            "/v1/email/verify",
            None,
            Some(json!({"email": "anna@example.org", "code": f.inbox.last_code()})),
        )
        .await;
        assert_eq!(verify.status, StatusCode::OK);
        let session = session_from(&verify);
        (f, app, session)
    }

    #[tokio::test]
    async fn signing_in_by_code_sets_an_http_only_cookie_scoped_to_id() {
        let f = fixture();
        let app: Router = router(Arc::clone(&f.service));
        call(
            &app,
            Method::POST,
            "/v1/email/start",
            None,
            Some(json!({"email": "anna@example.org"})),
        )
        .await;
        let reply = call(
            &app,
            Method::POST,
            "/v1/email/verify",
            None,
            Some(json!({"email": "anna@example.org", "code": f.inbox.last_code()})),
        )
        .await;
        let set = reply.headers[header::SET_COOKIE].to_str().unwrap();
        assert!(
            set.contains("HttpOnly")
                && set.contains("Path=/id")
                && set.contains("SameSite=Lax")
                && set.contains("Secure")
        );
        assert_eq!(
            (reply.body["email"].as_str(), reply.body["created"].as_bool()),
            (Some("anna@example.org"), Some(true))
        );
    }

    #[tokio::test]
    async fn me_answers_with_the_account_or_401() {
        let (_f, app, session) = signed_in_app().await;
        let reply = call(&app, Method::GET, "/v1/me", Some(&session), None).await;
        assert_eq!(reply.body["email"], "anna@example.org");
        let signed_out = call(&app, Method::GET, "/v1/me", None, None).await;
        assert_eq!(
            (signed_out.status, signed_out.body["error"].as_str()),
            (StatusCode::UNAUTHORIZED, Some("signed_out"))
        );
    }

    #[tokio::test]
    async fn answers_are_not_cached() {
        let (_f, app, session) = signed_in_app().await;
        let reply = call(&app, Method::GET, "/v1/me", Some(&session), None).await;
        assert_eq!(reply.headers[header::CACHE_CONTROL], "no-store");
    }

    #[tokio::test]
    async fn a_change_from_another_origin_is_refused() {
        let (_f, app, session) = signed_in_app().await;
        let request = axum::http::Request::builder()
            .method(Method::DELETE)
            .uri("/v1/account")
            .header(header::ORIGIN, "https://evil.example")
            .header(header::CONTENT_TYPE, "application/json")
            .header(header::COOKIE, format!("{COOKIE}={session}"))
            .body(Body::empty())
            .unwrap();
        assert_eq!(
            app.clone().oneshot(request).await.unwrap().status(),
            StatusCode::BAD_REQUEST
        );
        assert_eq!(
            call(&app, Method::GET, "/v1/me", Some(&session), None).await.status,
            StatusCode::OK
        );
    }

    #[tokio::test]
    async fn a_form_post_is_refused() {
        let f = fixture();
        let app: Router = router(Arc::clone(&f.service));
        let request = axum::http::Request::builder()
            .method(Method::POST)
            .uri("/v1/email/start")
            .header(header::ORIGIN, ORIGIN)
            .header(header::CONTENT_TYPE, "application/x-www-form-urlencoded")
            .body(Body::from("email=anna@example.org"))
            .unwrap();
        let response = app.oneshot(request).await.unwrap();
        assert_eq!(response.status(), StatusCode::BAD_REQUEST);
        assert!(f.inbox.mails.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn signing_out_clears_the_cookie_and_ends_the_session() {
        let (_f, app, session) = signed_in_app().await;
        let reply = call(&app, Method::POST, "/v1/logout", Some(&session), Some(json!({}))).await;
        assert!(reply.headers[header::SET_COOKIE]
            .to_str()
            .unwrap()
            .contains("Max-Age=0"));
        assert_eq!(
            call(&app, Method::GET, "/v1/me", Some(&session), None).await.status,
            StatusCode::UNAUTHORIZED
        );
    }

    #[tokio::test]
    async fn a_wrong_code_is_401() {
        let f = fixture();
        let app: Router = router(Arc::clone(&f.service));
        call(
            &app,
            Method::POST,
            "/v1/email/start",
            None,
            Some(json!({"email": "anna@example.org"})),
        )
        .await;
        let code = if f.inbox.last_code() == "000000" {
            "000001"
        } else {
            "000000"
        };
        let reply = call(
            &app,
            Method::POST,
            "/v1/email/verify",
            None,
            Some(json!({"email": "anna@example.org", "code": code})),
        )
        .await;
        assert_eq!(
            (reply.status, reply.body["error"].as_str()),
            (StatusCode::UNAUTHORIZED, Some("wrong_code"))
        );
        assert!(!reply.headers.contains_key(header::SET_COOKIE));
    }

    #[tokio::test]
    async fn a_passkey_registered_over_http_signs_in_over_http() {
        use crate::webauthn::soft::Authenticator;
        let (_f, app, session) = signed_in_app().await;
        let authenticator = Authenticator::new(6);
        let options = call(
            &app,
            Method::POST,
            "/v1/passkeys/register/options",
            Some(&session),
            Some(json!({})),
        )
        .await;
        assert_eq!(options.body["rp"]["id"], "app.openradlr.com");
        let challenge = options.body["challenge"].as_str().unwrap().to_owned();
        let r = authenticator.register(&challenge, ORIGIN, "app.openradlr.com");
        let registered = call(
            &app,
            Method::POST,
            "/v1/passkeys/register",
            Some(&session),
            Some(
                json!({"challenge": challenge, "credential_id": r.credential_id, "client_data_json": r.client_data_json,
                        "authenticator_data": r.authenticator_data, "public_key": r.public_key, "name": "Phone"}),
            ),
        )
        .await;
        assert_eq!(registered.body["passkeys"][0]["name"], "Phone");

        let options = call(&app, Method::POST, "/v1/passkeys/login/options", None, Some(json!({}))).await;
        let challenge = options.body["challenge"].as_str().unwrap().to_owned();
        let a = authenticator.assert(&challenge, ORIGIN, "app.openradlr.com");
        let login = call(
            &app,
            Method::POST,
            "/v1/passkeys/login",
            None,
            Some(
                json!({"challenge": challenge, "credential_id": a.credential_id, "client_data_json": a.client_data_json,
                        "authenticator_data": a.authenticator_data, "signature": a.signature}),
            ),
        )
        .await;
        assert_eq!(
            (login.status, login.body["email"].as_str()),
            (StatusCode::OK, Some("anna@example.org"))
        );
        assert!(login.headers.contains_key(header::SET_COOKIE));
    }

    #[tokio::test]
    async fn a_ride_too_large_is_refused() {
        let (_f, app, session) = signed_in_app().await;
        let big = json!({"samples": "x".repeat(MAX_RIDE_BYTES)});
        let reply = call(&app, Method::PUT, "/v1/riders/r1/rides/1", Some(&session), Some(big)).await;
        assert_eq!(reply.status, StatusCode::PAYLOAD_TOO_LARGE);
    }

    #[tokio::test]
    async fn heart_rate_consent_is_given_and_withdrawn_only_for_own_riders() {
        let (_f, app, session) = signed_in_app().await;
        let allow = call(
            &app,
            Method::PUT,
            "/v1/riders/r1/heart-rate",
            Some(&session),
            Some(json!({"terms": "hr-1"})),
        )
        .await;
        assert_eq!(allow.status, StatusCode::NOT_FOUND);
        let withdraw = call(&app, Method::DELETE, "/v1/riders/r1/heart-rate", Some(&session), None).await;
        assert_eq!(withdraw.status, StatusCode::NOT_FOUND);
        let signed_out = call(&app, Method::DELETE, "/v1/riders/r1/heart-rate", None, None).await;
        assert_eq!(signed_out.status, StatusCode::UNAUTHORIZED);
    }

    #[tokio::test]
    async fn deleting_a_ride_of_a_rider_not_on_the_account_is_not_found() {
        let (_f, app, session) = signed_in_app().await;
        let reply = call(&app, Method::DELETE, "/v1/riders/r1/rides/1", Some(&session), None).await;
        assert_eq!(reply.status, StatusCode::NOT_FOUND);
    }

    #[tokio::test]
    async fn deleting_the_account_signs_out() {
        let (_f, app, session) = signed_in_app().await;
        let reply = call(&app, Method::DELETE, "/v1/account", Some(&session), None).await;
        assert_eq!(reply.status, StatusCode::NO_CONTENT);
        assert_eq!(
            call(&app, Method::GET, "/v1/me", Some(&session), None).await.status,
            StatusCode::UNAUTHORIZED
        );
    }

    #[test]
    fn the_session_cookie_is_found_among_others() {
        let mut headers = HeaderMap::new();
        headers.insert(header::COOKIE, HeaderValue::from_static("a=1; openradlr_id=abc; b=2"));
        assert_eq!(session_cookie(&headers).as_deref(), Some("abc"));
        headers.insert(header::COOKIE, HeaderValue::from_static("openradlr_idx=abc"));
        assert_eq!(session_cookie(&headers), None);
    }

    #[tokio::test]
    async fn token_management_needs_the_session_cookie() {
        let f = fixture();
        let app: Router = router(Arc::clone(&f.service));
        assert_eq!(
            call(&app, Method::GET, "/v1/tokens", None, None).await.status,
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(
            call(
                &app,
                Method::POST,
                "/v1/tokens",
                None,
                Some(json!({"name": "Laptop", "scopes": ["read"]}))
            )
            .await
            .status,
            StatusCode::UNAUTHORIZED
        );
        assert_eq!(
            call(&app, Method::DELETE, "/v1/tokens/t1", None, None).await.status,
            StatusCode::UNAUTHORIZED
        );
    }

    #[tokio::test]
    async fn creating_a_token_returns_the_secret_once_and_lists_only_metadata_afterwards() {
        let (f, app, session) = signed_in_app().await;
        let created = call(
            &app,
            Method::POST,
            "/v1/tokens",
            Some(&session),
            Some(json!({"name": "MCP server", "scopes": ["workouts:write", "read"]})),
        )
        .await;
        assert_eq!(created.status, StatusCode::CREATED);
        assert_eq!(created.headers[header::CACHE_CONTROL], "no-store");
        let secret = created.body["secret"].as_str().unwrap();
        assert!(secret.starts_with("orad_pat_") && secret.len() == 52);
        assert_eq!(created.body["name"], "MCP server");
        assert_eq!(created.body["scopes"], json!(["read", "workouts:write"]));
        assert_eq!(created.body["last_used_s"], Value::Null);
        assert_eq!(created.body["prefix"], secret[..17]);
        let id = created.body["id"].as_str().unwrap().to_owned();

        let listed = call(&app, Method::GET, "/v1/tokens", Some(&session), None).await;
        assert_eq!(listed.status, StatusCode::OK);
        assert_eq!(listed.headers[header::CACHE_CONTROL], "no-store");
        assert_eq!(listed.body["tokens"].as_array().unwrap().len(), 1);
        assert_eq!(listed.body["tokens"][0]["id"], id.as_str());
        assert!(!listed.body.to_string().contains(secret));
        assert!(!listed.body.to_string().contains("secret"));

        // The secret is a working bearer token and deletion revokes it immediately.
        let auth = crate::bearer::authenticate(&f.service, &authorization(secret), &[Scope::Read]).unwrap();
        assert_eq!(auth.account.email, "anna@example.org");
        let deleted = call(&app, Method::DELETE, &format!("/v1/tokens/{id}"), Some(&session), None).await;
        assert_eq!(deleted.status, StatusCode::NO_CONTENT);
        assert_eq!(deleted.headers[header::CACHE_CONTROL], "no-store");
        assert_eq!(
            crate::bearer::authenticate(&f.service, &authorization(secret), &[Scope::Read]).unwrap_err(),
            crate::bearer::BearerError::Invalid
        );
        assert!(listed.body["tokens"][0]["last_used_s"].is_null());
        let listed = call(&app, Method::GET, "/v1/tokens", Some(&session), None).await;
        assert_eq!(listed.body["tokens"], json!([]));
    }

    fn authorization(token: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::AUTHORIZATION,
            HeaderValue::from_str(&format!("Bearer {token}")).unwrap(),
        );
        headers
    }

    #[tokio::test]
    async fn token_changes_need_json_from_the_origin() {
        let (_f, app, session) = signed_in_app().await;
        let request = axum::http::Request::builder()
            .method(Method::POST)
            .uri("/v1/tokens")
            .header(header::ORIGIN, "https://evil.example")
            .header(header::CONTENT_TYPE, "application/json")
            .header(header::COOKIE, format!("{COOKIE}={session}"))
            .body(Body::from(r#"{"name":"Laptop","scopes":["read"]}"#))
            .unwrap();
        assert_eq!(
            app.clone().oneshot(request).await.unwrap().status(),
            StatusCode::BAD_REQUEST
        );
        let request = axum::http::Request::builder()
            .method(Method::DELETE)
            .uri("/v1/tokens/t1")
            .header(header::ORIGIN, ORIGIN)
            .header(header::CONTENT_TYPE, "text/plain")
            .header(header::COOKIE, format!("{COOKIE}={session}"))
            .body(Body::empty())
            .unwrap();
        assert_eq!(
            app.clone().oneshot(request).await.unwrap().status(),
            StatusCode::BAD_REQUEST
        );
        let listed = call(&app, Method::GET, "/v1/tokens", Some(&session), None).await;
        assert_eq!(listed.body["tokens"], json!([]));
    }

    #[tokio::test]
    async fn token_creation_rejects_bad_names_scopes_and_the_twenty_first_token() {
        let (_f, app, session) = signed_in_app().await;
        for (body, code) in [
            (json!({"name": "", "scopes": ["read"]}), "bad_name"),
            (json!({"name": "Laptop", "scopes": []}), "no_scopes"),
            (json!({"name": "Laptop", "scopes": ["admin"]}), "unknown_scope"),
        ] {
            let reply = call(&app, Method::POST, "/v1/tokens", Some(&session), Some(body)).await;
            assert_eq!(
                (reply.status, reply.body["error"].as_str()),
                (StatusCode::BAD_REQUEST, Some(code))
            );
        }
        for i in 0..crate::service::MAX_TOKENS {
            let reply = call(
                &app,
                Method::POST,
                "/v1/tokens",
                Some(&session),
                Some(json!({"name": format!("Token {i}"), "scopes": ["read"]})),
            )
            .await;
            assert_eq!(reply.status, StatusCode::CREATED);
        }
        let full = call(
            &app,
            Method::POST,
            "/v1/tokens",
            Some(&session),
            Some(json!({"name": "One more", "scopes": ["read"]})),
        )
        .await;
        assert_eq!(
            (full.status, full.body["error"].as_str()),
            (StatusCode::INSUFFICIENT_STORAGE, Some("too_many_tokens"))
        );
    }

    #[tokio::test]
    async fn revoking_another_accounts_token_is_idempotent_and_leaves_it_working() {
        let f = fixture();
        let app: Router = router(Arc::clone(&f.service));
        let anna = f.sign_in("anna@example.org").await;
        let bert = f.sign_in("bert@example.org").await;
        let created = f.service.create_token(&anna.account, "Anna's", &[Scope::Read]).unwrap();
        let reply = call(
            &app,
            Method::DELETE,
            &format!("/v1/tokens/{}", created.info.id),
            Some(&bert.session),
            None,
        )
        .await;
        assert_eq!(reply.status, StatusCode::NO_CONTENT);
        assert!(f.service.authenticate_token(created.secret.expose()).unwrap().is_some());
        let unknown = call(&app, Method::DELETE, "/v1/tokens/missing", Some(&bert.session), None).await;
        assert_eq!(unknown.status, StatusCode::NO_CONTENT);
    }

    #[tokio::test]
    async fn deleting_the_account_removes_its_tokens() {
        let (f, app, session) = signed_in_app().await;
        let created = call(
            &app,
            Method::POST,
            "/v1/tokens",
            Some(&session),
            Some(json!({"name": "Laptop", "scopes": ["read"]})),
        )
        .await;
        let secret = created.body["secret"].as_str().unwrap().to_owned();
        let deleted = call(&app, Method::DELETE, "/v1/account", Some(&session), None).await;
        assert_eq!(deleted.status, StatusCode::NO_CONTENT);
        assert!(f.service.authenticate_token(&secret).unwrap().is_none());
    }

    const WORKOUT_XML: &str =
        "<workout_file><name>Ana</name><workout><SteadyState Duration=\"60\" Power=\"1\"/></workout></workout_file>";

    #[tokio::test]
    async fn workout_sync_needs_a_session_and_returns_entries() {
        let (_f, app, session) = signed_in_app().await;
        assert_eq!(
            call(&app, Method::GET, "/v1/workouts", None, None).await.status,
            StatusCode::UNAUTHORIZED
        );
        let put = call(
            &app,
            Method::PUT,
            "/v1/workouts/w1",
            Some(&session),
            Some(json!({"at": 5_000, "xml": WORKOUT_XML})),
        )
        .await;
        assert_eq!(put.status, StatusCode::OK);
        assert_eq!(put.headers[header::CACHE_CONTROL], "no-store");
        assert_eq!(put.body["id"], "w1");
        assert_eq!(put.body["at"], 5_000);
        assert!(put.body["xml"].as_str().unwrap().contains("<name>Ana</name>"));
        let listed = call(&app, Method::GET, "/v1/workouts", Some(&session), None).await;
        assert_eq!(listed.status, StatusCode::OK);
        assert_eq!(listed.body["entries"][0]["id"], "w1");
        assert_eq!(listed.body["entries"][0]["deleted"], false);
        let one = call(&app, Method::GET, "/v1/workouts/w1", Some(&session), None).await;
        assert_eq!(one.status, StatusCode::OK);
        assert_eq!(one.body["xml"], put.body["xml"]);
        assert_eq!(
            call(&app, Method::GET, "/v1/workouts/missing", Some(&session), None)
                .await
                .status,
            StatusCode::NOT_FOUND
        );

        let tombstone = call(
            &app,
            Method::PUT,
            "/v1/workouts/w1",
            Some(&session),
            Some(json!({"at": 6_000, "xml": null})),
        )
        .await;
        assert_eq!(tombstone.status, StatusCode::OK);
        assert_eq!(tombstone.body["xml"], Value::Null);
        let listed = call(&app, Method::GET, "/v1/workouts", Some(&session), None).await;
        assert_eq!(listed.body["entries"][0]["deleted"], true);
    }

    #[tokio::test]
    async fn workout_sync_rejects_bad_bodies_with_codes() {
        let (_f, app, session) = signed_in_app().await;
        for (body, code) in [
            (json!({"xml": WORKOUT_XML}), "bad_at"),
            (json!({"at": 1_000}), "bad_workout"),
            (json!({"at": 1_000, "xml": "not a workout"}), "not_zwo"),
            (json!({"at": 1_000, "xml": WORKOUT_XML}), "ok"),
        ] {
            let reply = call(&app, Method::PUT, "/v1/workouts/w1", Some(&session), Some(body)).await;
            if code == "ok" {
                assert_eq!(reply.status, StatusCode::OK);
            } else {
                assert_eq!(
                    (reply.status, reply.body["error"].as_str()),
                    (StatusCode::BAD_REQUEST, Some(code))
                );
            }
        }
        let too_many = call(
            &app,
            Method::PUT,
            "/v1/workouts/w2",
            Some(&session),
            Some(json!({"at": 1_000, "xml": "<workout_file><name>Long</name><workout><IntervalsT Repeat=\"251\" OnDuration=\"30\" OffDuration=\"30\" OnPower=\"1\" OffPower=\"0.5\"/></workout></workout_file>"})),
        )
        .await;
        assert_eq!(
            (too_many.status, too_many.body["error"].as_str()),
            (StatusCode::BAD_REQUEST, Some("too_many_segments"))
        );
    }

    #[tokio::test]
    async fn workout_changes_need_json_from_the_origin() {
        let (_f, app, session) = signed_in_app().await;
        let request = axum::http::Request::builder()
            .method(Method::PUT)
            .uri("/v1/workouts/w1")
            .header(header::ORIGIN, "https://evil.example")
            .header(header::CONTENT_TYPE, "application/json")
            .header(header::COOKIE, format!("{COOKIE}={session}"))
            .body(Body::from(r#"{"at":1000,"xml":null}"#))
            .unwrap();
        assert_eq!(
            app.clone().oneshot(request).await.unwrap().status(),
            StatusCode::BAD_REQUEST
        );
    }
}
