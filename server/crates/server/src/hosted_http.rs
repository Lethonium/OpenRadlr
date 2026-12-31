//! HTTP side of events riders host themselves (#215; [`crate::hosted`]).
//!
//! | Route                             | Purpose                                                 |
//! |-----------------------------------|---------------------------------------------------------|
//! | `POST /api/events/hosted`         | Host an event: its code and the host's key              |
//! | `GET /api/events/hosted?codes=…`  | The events with these codes (comma separated), as far as they still exist |
//! | `DELETE /api/events/hosted/{code}`| Call one off, with the key in `x-host-key`              |

use crate::app::unix_now_s;
use crate::guard::client_ip;
use crate::hosted::{HostError, HostRequest, HostedEvent};
use crate::http::AppState;
use crate::protocol::EventInfoWire;
use crate::runtime::Command;
use axum::extract::{ConnectInfo, Path, Query, State};
use axum::http::{Extensions, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::Json;
use openradlr_sim::schedule::Phase;
use serde::{Deserialize, Serialize};
use std::net::SocketAddr;

/// Codes one request may ask for.
const MAX_CODES: usize = 20;

/// A hosted event for riders with its code: the timetable's fields and what the link's page shows.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct HostedEventWire {
    pub code: String,
    pub host: String,
    pub distance_m: f64,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub laps: Option<u32>,
    #[serde(flatten)]
    pub event: EventInfoWire,
}

#[derive(Debug, Serialize)]
pub struct HostedResponse {
    /// Server clock (Unix seconds), to read the start times against.
    pub now_s: f64,
    pub events: Vec<HostedEventWire>,
}

#[derive(Debug, Serialize)]
pub struct CreatedResponse {
    pub event: HostedEventWire,
    /// Calls the event off. Only the host ever gets it.
    pub key: String,
}

fn error(status: StatusCode, code: &str, detail: serde_json::Value) -> Response {
    (status, Json(serde_json::json!({ "code": code, "detail": detail }))).into_response()
}

/// The phase a friend sees: the schedule's, but past its planned start an event may still wait in the
/// lobby (`live`, the world's own phase) for another race.
fn phase_name(scheduled: Option<Phase>, live: Option<&str>) -> &'static str {
    match scheduled {
        Some(Phase::Running) if live != Some("lobby") => "running",
        Some(Phase::Lobby | Phase::Running) => "lobby",
        _ => "upcoming",
    }
}

fn wire(state: &AppState, event: HostedEvent, now_s: f64) -> HostedEventWire {
    let id = event.id();
    let live = state
        .worlds
        .get(Some(&event.route_id))
        .and_then(|world| world.game.events().into_iter().find(|e| e.id == id));
    let phase = phase_name(
        event.schedule().at(now_s).map(|o| o.phase),
        live.as_ref().map(|e| e.phase.as_str()),
    );
    HostedEventWire {
        code: event.code,
        host: event.host,
        distance_m: event.distance_m,
        laps: event.laps,
        event: EventInfoWire {
            id,
            name: event.name,
            kind: if event.laps.is_some() { "race" } else { "group_ride" }.into(),
            route_id: event.route_id,
            lobby_opens_at_s: event.starts_at_s - event.lobby_s,
            starts_at_s: event.starts_at_s,
            phase: phase.into(),
            entrants: live.map_or(0, |e| e.entrants),
            nth: None,
            unlisted: true,
        },
    }
}

/// Tells the world the event rides in.
async fn tell_world(state: &AppState, event: &HostedEvent, cancel: bool) {
    if let Some(world) = state.worlds.get(Some(&event.route_id)) {
        let event = Box::new(event.clone());
        let _ = world.game.send(Command::HostedEvent { event, cancel }).await;
    }
}

pub async fn host(
    State(state): State<AppState>,
    headers: HeaderMap,
    extensions: Extensions,
    Json(request): Json<HostRequest>,
) -> Response {
    let Some(hosted) = state.hosted.as_deref() else {
        return error(StatusCode::NOT_FOUND, "hosting_off", serde_json::Value::Null);
    };
    let peer = extensions.get::<ConnectInfo<SocketAddr>>().map(|info| info.0);
    let forwarded_for = headers.get("x-forwarded-for").and_then(|value| value.to_str().ok());
    let from = client_ip(peer, forwarded_for, state.protection.trust_proxy);
    let now_s = unix_now_s();
    match hosted.host(&request, from, now_s) {
        Ok((event, key)) => {
            tell_world(&state, &event, false).await;
            let event = wire(&state, event, now_s);
            (StatusCode::CREATED, Json(CreatedResponse { event, key })).into_response()
        }
        Err(HostError::Invalid(field)) => error(StatusCode::BAD_REQUEST, "invalid", field.into()),
        Err(HostError::RouteBusy { free_at_s }) => {
            let detail = serde_json::json!({ "free_at_s": free_at_s, "now_s": now_s });
            error(StatusCode::CONFLICT, "route_busy", detail)
        }
        Err(HostError::TooMany) => error(StatusCode::TOO_MANY_REQUESTS, "too_many", serde_json::Value::Null),
    }
}

#[derive(Debug, Deserialize)]
pub struct CodesQuery {
    pub codes: String,
}

pub async fn list(State(state): State<AppState>, Query(query): Query<CodesQuery>) -> Response {
    let now_s = unix_now_s();
    let hosted = state.hosted.as_deref();
    let events = query
        .codes
        .split(',')
        .take(MAX_CODES)
        .filter_map(|code| hosted?.get(code.trim(), now_s))
        .map(|event| wire(&state, event, now_s))
        .collect();
    Json(HostedResponse { now_s, events }).into_response()
}

pub async fn cancel(State(state): State<AppState>, headers: HeaderMap, Path(code): Path<String>) -> Response {
    let key = headers.get("x-host-key").and_then(|value| value.to_str().ok());
    let cancelled = state
        .hosted
        .as_deref()
        .zip(key)
        .and_then(|(hosted, key)| hosted.cancel(&code, key, unix_now_s()));
    match cancelled {
        Some(event) => {
            tell_world(&state, &event, true).await;
            StatusCode::NO_CONTENT.into_response()
        }
        None => error(StatusCode::NOT_FOUND, "unknown_event", serde_json::Value::Null),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_race_that_waits_past_its_start_is_still_in_the_lobby() {
        assert_eq!(phase_name(Some(Phase::Running), Some("lobby")), "lobby");
        assert_eq!(phase_name(Some(Phase::Running), Some("running")), "running");
        assert_eq!(phase_name(Some(Phase::Running), None), "running");
        assert_eq!(phase_name(Some(Phase::Lobby), None), "lobby");
        assert_eq!(phase_name(Some(Phase::Upcoming), None), "upcoming");
    }
}
