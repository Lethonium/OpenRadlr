//! Rides and races riders host themselves (#215, ADR 0054): a list next to the timetable, kept in a
//! small JSON file. An event is reached only by its code; the host's key calls it off. Both are
//! random, and the key is stored only as a hash.
//!
//! The list decides whether an event fits (one event per route at a time, like the timetable); the
//! games run it (see [`Events::add_unlisted`](openradlr_sim::events::Events::add_unlisted)).

use crate::events_file::EntryKind;
use crate::game::{sanitise_chat, sanitise_name};
use crate::guard::{one_connection, TokenBucket};
use crate::secure_random::{random_bytes, random_token};
use crate::session_store::hash_id;
use openradlr_sim::events::{EventDef, EventKind, EventLength};
use openradlr_sim::schedule::Schedule;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::net::IpAddr;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

/// Letters and digits nobody mixes up when reading a code aloud.
const CODE_CHARS: &[u8; 32] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LEN: usize = 8;
/// Events one server keeps at a time.
const MAX_EVENTS: usize = 500;
/// Events one address may host: this many at once, then one more every `HOST_INTERVAL_S`.
const HOST_BURST: f64 = 5.0;
const HOST_INTERVAL_S: f64 = 600.0;
const MAX_TITLE_CHARS: usize = 40;
const DISTANCE_M: std::ops::RangeInclusive<f64> = 5_000.0..=100_000.0;
const MAX_LAPS: f64 = 20.0;
/// The soonest and the latest start, from now.
const SOONEST_S: f64 = 60.0;
const LATEST_S: f64 = 28.0 * 86_400.0;
/// The time limit: the distance at 18 km/h and ten minutes on top.
const SLOWEST_MS: f64 = 5.0;
const SPARE_S: f64 = 600.0;
/// A free start is looked for in these steps, for a day.
const SEARCH_STEP_S: f64 = 300.0;
const SEARCH_S: f64 = 86_400.0;

fn duration_s(distance_m: f64) -> f64 {
    distance_m / SLOWEST_MS + SPARE_S
}

/// What a host asks for.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct HostRequest {
    pub host: String,
    pub title: Option<String>,
    pub kind: EntryKind,
    pub route_id: String,
    /// A race rides the whole laps closest to it.
    pub distance_m: f64,
    pub starts_at_s: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HostedEvent {
    pub code: String,
    key_hash: String,
    pub host: String,
    pub name: String,
    pub kind: EntryKind,
    pub route_id: String,
    /// Only for a race.
    pub laps: Option<u32>,
    pub distance_m: f64,
    pub starts_at_s: f64,
    pub lobby_s: f64,
    pub duration_s: f64,
}

impl HostedEvent {
    /// The event's id in the game's protocol.
    pub fn id(&self) -> String {
        format!("hosted-{}", self.code)
    }

    pub fn schedule(&self) -> Schedule {
        Schedule::Once {
            starts_at_s: self.starts_at_s,
            lobby_s: self.lobby_s,
            duration_s: self.duration_s,
        }
    }

    /// The definition for the world with these routes, `None` if it rides elsewhere.
    pub fn def<'a>(&self, world_routes: impl IntoIterator<Item = &'a str>) -> Option<EventDef> {
        Some(EventDef {
            id: self.id(),
            name: self.name.clone(),
            kind: if self.laps.is_some() {
                EventKind::Race
            } else {
                EventKind::GroupRide
            },
            route: world_routes.into_iter().position(|id| id == self.route_id)?,
            length: self
                .laps
                .map_or(EventLength::Distance(self.distance_m), EventLength::Laps),
            schedule: self.schedule(),
        })
    }
}

#[derive(Debug, Clone, PartialEq)]
pub enum HostError {
    /// A field that makes no sense; the text names it.
    Invalid(&'static str),
    /// Another event is on the route then; the next start that is free, within a day.
    RouteBusy {
        free_at_s: Option<f64>,
    },
    TooMany,
}

/// A route events can be on.
#[derive(Debug, Clone)]
pub struct HostRoute {
    pub id: String,
    pub name: String,
    pub length_m: f64,
}

pub struct HostedEvents {
    routes: Vec<HostRoute>,
    /// The routes whose timetable leaves room for the shortest event.
    open: HashSet<String>,
    /// Route and schedule of every event on the timetable.
    timetable: Vec<(String, Schedule)>,
    lobby_s: f64,
    file: Option<PathBuf>,
    list: Mutex<Vec<HostedEvent>>,
    hosts: Mutex<HashMap<Option<IpAddr>, TokenBucket>>,
}

fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|e| e.into_inner())
}

fn new_code() -> String {
    let mut bytes = [0u8; CODE_LEN];
    random_bytes(&mut bytes);
    // 32 characters: every byte value maps evenly.
    bytes
        .iter()
        .map(|b| char::from(CODE_CHARS[usize::from(*b) % CODE_CHARS.len()]))
        .collect()
}

impl HostedEvents {
    /// The events kept in `file` (without one they are gone after a restart). What no longer fits,
    /// because its route is gone or the timetable changed, is dropped with a warning.
    pub fn new(
        routes: Vec<HostRoute>,
        timetable: Vec<(String, Schedule)>,
        lobby_s: f64,
        file: Option<PathBuf>,
        now_s: f64,
    ) -> Self {
        let saved = file.as_deref().map(std::fs::read_to_string);
        let saved: Vec<HostedEvent> = match saved {
            Some(Ok(text)) => serde_json::from_str(&text).unwrap_or_else(|e| {
                tracing::warn!(error = %e, "hosted events unreadable, starting without them");
                Vec::new()
            }),
            Some(Err(e)) if e.kind() != std::io::ErrorKind::NotFound => {
                tracing::warn!(error = %e, "hosted events unreadable, starting without them");
                Vec::new()
            }
            _ => Vec::new(),
        };
        let mut hosted = Self {
            routes,
            open: HashSet::new(),
            timetable,
            // A race can only be joined in its lobby.
            lobby_s: lobby_s.max(120.0),
            file,
            list: Mutex::default(),
            hosts: Mutex::default(),
        };
        let open = hosted.routes.iter().map(|r| &r.id).filter(|id| hosted.has_gap(id));
        hosted.open = open.cloned().collect();
        {
            let mut list = lock(&hosted.list);
            for event in saved {
                if event.schedule().at(now_s).is_none() {
                    continue;
                }
                if hosted.routes.iter().any(|r| r.id == event.route_id)
                    && hosted.is_free(&list, &event.route_id, &event.schedule())
                {
                    list.push(event);
                } else {
                    tracing::warn!(code = %event.code, route = %event.route_id, "hosted event no longer fits, dropped");
                }
            }
        }
        hosted
    }

    /// Creates an event. Returns it with the key that calls it off.
    pub fn host(
        &self,
        request: &HostRequest,
        from: Option<IpAddr>,
        now_s: f64,
    ) -> Result<(HostedEvent, String), HostError> {
        let route = self
            .routes
            .iter()
            .find(|r| r.id == request.route_id)
            .ok_or(HostError::Invalid("route_id"))?;
        let host = sanitise_name(&request.host).ok_or(HostError::Invalid("host"))?;
        let title = request.title.as_deref().and_then(sanitise_chat);
        if title.as_ref().is_some_and(|t| t.chars().count() > MAX_TITLE_CHARS) {
            return Err(HostError::Invalid("title"));
        }
        if !DISTANCE_M.contains(&request.distance_m) {
            return Err(HostError::Invalid("distance_m"));
        }
        let ahead_s = request.starts_at_s - now_s;
        if !(SOONEST_S..=LATEST_S).contains(&ahead_s) {
            return Err(HostError::Invalid("starts_at_s"));
        }
        let laps = match request.kind {
            EntryKind::Race => Some((request.distance_m / route.length_m).round().clamp(1.0, MAX_LAPS) as u32),
            EntryKind::GroupRide => None,
            EntryKind::Ttt => return Err(HostError::Invalid("kind")),
        };
        let distance_m = laps.map_or(request.distance_m, |laps| f64::from(laps) * route.length_m);
        let mut event = HostedEvent {
            code: new_code(),
            key_hash: String::new(),
            name: title.unwrap_or_else(|| format!("{host} · {}", route.name)),
            host,
            kind: request.kind,
            route_id: route.id.clone(),
            laps,
            distance_m,
            starts_at_s: request.starts_at_s,
            lobby_s: self.lobby_s.min(ahead_s),
            duration_s: duration_s(distance_m),
        };

        let mut list = lock(&self.list);
        list.retain(|e| e.schedule().at(now_s).is_some());
        if !self.is_free(&list, &event.route_id, &event.schedule()) {
            let steps = (SEARCH_S / SEARCH_STEP_S) as u32;
            let free_at_s = (1..=steps)
                .map(|step| request.starts_at_s + f64::from(step) * SEARCH_STEP_S)
                .find(|&starts_at_s| {
                    let later = HostedEvent {
                        starts_at_s,
                        lobby_s: self.lobby_s,
                        ..event.clone()
                    };
                    self.is_free(&list, &later.route_id, &later.schedule())
                });
            return Err(HostError::RouteBusy { free_at_s });
        }
        if list.len() >= MAX_EVENTS || !self.may_host(from, now_s) {
            return Err(HostError::TooMany);
        }
        while list.iter().any(|e| e.code == event.code) {
            event.code = new_code();
        }
        let key = random_token();
        event.key_hash = hash_id(&key);
        list.push(event.clone());
        self.save(&list);
        Ok((event, key))
    }

    /// The event with this code (in any case), until it is over.
    pub fn get(&self, code: &str, now_s: f64) -> Option<HostedEvent> {
        let list = lock(&self.list);
        list.iter()
            .find(|e| e.code.eq_ignore_ascii_case(code) && e.schedule().at(now_s).is_some())
            .cloned()
    }

    /// Calls an event off with its host's key, before it starts.
    pub fn cancel(&self, code: &str, key: &str, now_s: f64) -> Option<HostedEvent> {
        let mut list = lock(&self.list);
        let key_hash = hash_id(key);
        let i = list
            .iter()
            .position(|e| e.code.eq_ignore_ascii_case(code) && e.key_hash == key_hash && now_s < e.starts_at_s)?;
        let event = list.remove(i);
        self.save(&list);
        Some(event)
    }

    /// Every event that is not over.
    pub fn all(&self) -> Vec<HostedEvent> {
        lock(&self.list).clone()
    }

    /// Whether the route can ever take an event; its timetable may fill it around the clock.
    pub fn takes(&self, route_id: &str) -> bool {
        self.open.contains(route_id)
    }

    /// Whether any route takes events.
    pub fn takes_any(&self) -> bool {
        !self.open.is_empty()
    }

    /// Looks for room for the shortest event in the week the timetable repeats in.
    fn has_gap(&self, route_id: &str) -> bool {
        let steps = (7.0 * SEARCH_S / SEARCH_STEP_S) as u32;
        (0..steps).any(|step| {
            let shortest = Schedule::Once {
                starts_at_s: SEARCH_S + f64::from(step) * SEARCH_STEP_S,
                lobby_s: self.lobby_s,
                duration_s: duration_s(*DISTANCE_M.start()),
            };
            self.is_free(&[], route_id, &shortest)
        })
    }

    fn is_free(&self, list: &[HostedEvent], route_id: &str, schedule: &Schedule) -> bool {
        let timetable = self.timetable.iter().filter(|(id, _)| id == route_id).map(|(_, s)| *s);
        let hosted = list
            .iter()
            .filter(|e| e.route_id == route_id)
            .map(HostedEvent::schedule);
        !timetable.chain(hosted).any(|other| other.overlaps(schedule))
    }

    fn may_host(&self, from: Option<IpAddr>, now_s: f64) -> bool {
        let mut hosts = lock(&self.hosts);
        // Forgetting everybody now and then is good enough against a flood of addresses.
        if hosts.len() > 10_000 {
            hosts.clear();
        }
        hosts
            .entry(from.map(one_connection))
            .or_insert_with(|| TokenBucket::new(HOST_BURST, 1.0 / HOST_INTERVAL_S))
            .allow(now_s)
    }

    fn save(&self, list: &[HostedEvent]) {
        let Some(path) = &self.file else { return };
        let write = || -> std::io::Result<()> {
            if let Some(dir) = path.parent().filter(|d| !d.as_os_str().is_empty()) {
                std::fs::create_dir_all(dir)?;
            }
            let tmp = path.with_extension("json.tmp");
            std::fs::write(&tmp, serde_json::to_string(list).map_err(std::io::Error::other)?)?;
            std::fs::rename(&tmp, path)
        };
        if let Err(e) = write() {
            tracing::warn!(error = %e, path = %path.display(), "hosted events not saved");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOUR: f64 = 3600.0;

    /// A 7 km loop with an event of the timetable every day from 11:50 to 12:45.
    fn hosted_in(file: Option<PathBuf>) -> HostedEvents {
        let route = HostRoute {
            id: "hills".into(),
            name: "Rolling Hills".into(),
            length_m: 7000.0,
        };
        let noon = Schedule::Every {
            every_s: 24.0 * HOUR,
            offset_s: 12.0 * HOUR,
            lobby_s: 600.0,
            duration_s: 2700.0,
        };
        HostedEvents::new(vec![route], vec![("hills".into(), noon)], 600.0, file, 0.0)
    }

    fn hosted() -> HostedEvents {
        hosted_in(None)
    }

    fn ride(starts_at_s: f64) -> HostRequest {
        HostRequest {
            host: "Anna".into(),
            title: None,
            kind: EntryKind::GroupRide,
            route_id: "hills".into(),
            distance_m: 20_000.0,
            starts_at_s,
        }
    }

    #[test]
    fn a_hosted_ride_is_found_by_its_code_in_any_case() {
        let hosted = hosted();
        let (event, _) = hosted.host(&ride(6.0 * HOUR), None, 0.0).unwrap();
        assert_eq!(event.name, "Anna · Rolling Hills");
        assert_eq!(hosted.get(&event.code.to_lowercase(), 0.0), Some(event));
        assert_eq!(hosted.get("NOSUCHCD", 0.0), None);
    }

    #[test]
    fn a_race_rides_whole_laps() {
        let request = HostRequest {
            kind: EntryKind::Race,
            ..ride(6.0 * HOUR)
        };
        let (event, _) = hosted().host(&request, None, 0.0).unwrap();
        assert_eq!((event.laps, event.distance_m), (Some(3), 21_000.0));
    }

    #[test]
    fn a_busy_route_names_the_next_free_start() {
        let refused = hosted().host(&ride(12.0 * HOUR), None, 0.0);
        // The timetable's event ends at 12:45; the lobby needs ten minutes before the start.
        let free_at_s = Some(12.0 * HOUR + 55.0 * 60.0);
        assert_eq!(refused, Err(HostError::RouteBusy { free_at_s }));
    }

    #[test]
    fn a_route_whose_timetable_never_leaves_a_gap_takes_no_hosted_events() {
        let route = |id: &str| HostRoute {
            id: id.into(),
            name: id.into(),
            length_m: 7000.0,
        };
        // Fifty minutes of event and lobby, every hour or every second hour.
        let event = |every_s| Schedule::Every {
            every_s,
            offset_s: 0.0,
            lobby_s: 600.0,
            duration_s: 2400.0,
        };
        let timetable = vec![("full".into(), event(HOUR)), ("gaps".into(), event(2.0 * HOUR))];
        let hosted = HostedEvents::new(vec![route("full"), route("gaps")], timetable, 600.0, None, 0.0);
        assert_eq!((hosted.takes("full"), hosted.takes("gaps")), (false, true));
    }

    #[test]
    fn two_hosted_events_cannot_share_a_route_at_a_time() {
        let hosted = hosted();
        hosted.host(&ride(6.0 * HOUR), None, 0.0).unwrap();
        assert!(matches!(
            hosted.host(&ride(6.5 * HOUR), None, 0.0),
            Err(HostError::RouteBusy { .. })
        ));
    }

    #[test]
    fn a_start_within_the_lobby_time_opens_the_lobby_at_once() {
        let (event, _) = hosted().host(&ride(300.0), None, 0.0).unwrap();
        assert_eq!(event.lobby_s, 300.0);
    }

    #[test]
    fn nonsense_is_refused_by_field() {
        let field = |request: HostRequest| match hosted().host(&request, None, 1000.0) {
            Err(HostError::Invalid(field)) => field,
            other => panic!("{other:?}"),
        };
        let good = ride(6.0 * HOUR);
        assert_eq!(field(ride(900.0)), "starts_at_s");
        assert_eq!(field(ride(30.0 * 24.0 * HOUR)), "starts_at_s");
        assert_eq!(field(ride(f64::NAN)), "starts_at_s");
        assert_eq!(
            field(HostRequest {
                host: "  ".into(),
                ..good.clone()
            }),
            "host"
        );
        assert_eq!(
            field(HostRequest {
                route_id: "moon".into(),
                ..good.clone()
            }),
            "route_id"
        );
        assert_eq!(
            field(HostRequest {
                distance_m: 1.0,
                ..good.clone()
            }),
            "distance_m"
        );
        assert_eq!(
            field(HostRequest {
                kind: EntryKind::Ttt,
                ..good.clone()
            }),
            "kind"
        );
        assert_eq!(
            field(HostRequest {
                title: Some("x".repeat(41)),
                ..good
            }),
            "title"
        );
    }

    #[test]
    fn only_the_host_calls_an_event_off_and_only_before_the_start() {
        let hosted = hosted();
        let (event, key) = hosted.host(&ride(6.0 * HOUR), None, 0.0).unwrap();
        assert_eq!(hosted.cancel(&event.code, "guess", 0.0), None);
        assert_eq!(hosted.cancel(&event.code, &key, 6.0 * HOUR), None);
        assert_eq!(hosted.cancel(&event.code, &key, 0.0), Some(event.clone()));
        assert_eq!(hosted.get(&event.code, 0.0), None);
    }

    #[test]
    fn an_event_is_gone_after_its_end() {
        let hosted = hosted();
        let (event, _) = hosted.host(&ride(HOUR), None, 0.0).unwrap();
        let end = event.starts_at_s + event.duration_s;
        assert!(hosted.get(&event.code, end - 1.0).is_some());
        assert!(hosted.get(&event.code, end).is_none());
    }

    #[test]
    fn one_address_cannot_fill_the_calendar() {
        let hosted = hosted();
        let from = Some("203.0.113.9".parse().unwrap());
        for i in 1..=5 {
            hosted.host(&ride(f64::from(i) * 2.0 * HOUR), from, 0.0).unwrap();
        }
        let next = ride(16.0 * HOUR);
        assert_eq!(hosted.host(&next, from, 0.0), Err(HostError::TooMany));
        assert!(hosted.host(&next, Some("203.0.113.10".parse().unwrap()), 0.0).is_ok());
    }

    #[test]
    fn one_ipv6_connection_counts_as_one_address() {
        let hosted = hosted();
        let from = |last: i32| Some(format!("2001:db8:1:2::{last}").parse().unwrap());
        for i in 1..=5 {
            hosted.host(&ride(f64::from(i) * 2.0 * HOUR), from(i), 0.0).unwrap();
        }
        let next = ride(16.0 * HOUR);
        assert_eq!(hosted.host(&next, from(6), 0.0), Err(HostError::TooMany));
        let neighbour = Some("2001:db8:1:3::1".parse().unwrap());
        assert!(hosted.host(&next, neighbour, 0.0).is_ok());
    }

    #[test]
    fn events_survive_a_restart_without_the_hosts_key_in_the_file() {
        let dir = std::env::temp_dir().join(format!("openradlr-hosted-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let file = dir.join("hosted-events.json");
        let (event, key) = hosted_in(Some(file.clone()))
            .host(&ride(6.0 * HOUR), None, 0.0)
            .unwrap();
        assert!(!std::fs::read_to_string(&file).unwrap().contains(&key));
        let restarted = hosted_in(Some(file));
        assert_eq!(restarted.get(&event.code, 0.0), Some(event.clone()));
        assert!(restarted.cancel(&event.code, &key, 0.0).is_some());
    }
}
