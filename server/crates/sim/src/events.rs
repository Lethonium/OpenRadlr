//! Scheduled events on route worlds: a lobby, then a race, team time trial or group ride, then results.
//!
//! [`Events`] sits next to a [`World`]: call [`Events::sync`] after every
//! `world.tick(dt)`. It reserves the route for the lobby, fills the field with
//! bots matched to the entrants at the start, shares power in group rides and
//! decides when the event is over. Time comes in as `now_s` (Unix seconds).

use crate::bot::{pack_levels, BotProfile, DEFAULT_LEVEL_WKG};
use crate::category::{assign_waves, wave_starts, Category};
use crate::race::RacePhase;
use crate::schedule::{Occurrence, Phase, Schedule};
use crate::sharing::{Flow, Member, Sharing};
use crate::world::{RiderId, RouteIndex, World};
use std::collections::{BTreeMap, BTreeSet, HashMap, HashSet};

/// Power sharing is recomputed once this many seconds have accumulated.
const SHARE_INTERVAL_S: f64 = 1.0;
/// A race that has not ended this long after its schedule ends is stopped.
const RACE_GRACE_S: f64 = 600.0;
/// A late joiner of a group ride starts this far behind the last member.
const LATE_JOIN_GAP_M: f64 = 5.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EventKind {
    Race,
    TeamTimeTrial { nth: usize },
    GroupRide,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum EventLength {
    Laps(u32),
    Distance(f64),
}

#[derive(Debug, Clone, PartialEq)]
pub struct EventDef {
    pub id: String,
    pub name: String,
    pub kind: EventKind,
    pub route: RouteIndex,
    pub length: EventLength,
    pub schedule: Schedule,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EventError {
    Unknown,
    InvalidTeam,
    TeamFull,
    NotOpen,
    Closed,
    NotOnRoute,
    /// Seated in a vehicle.
    InVehicle,
}

impl EventError {
    /// The code the protocol carries.
    pub fn code(self) -> &'static str {
        match self {
            Self::Unknown => "unknown_event",
            Self::InvalidTeam => "invalid_team",
            Self::TeamFull => "team_full",
            Self::NotOpen => "event_not_open",
            Self::Closed => "event_closed",
            Self::NotOnRoute => "not_on_route",
            Self::InVehicle => "in_vehicle",
        }
    }
}

impl std::fmt::Display for EventError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::Unknown => "no such event",
            Self::InvalidTeam => "enter a team code of 2 to 8 letters or digits",
            Self::TeamFull => "this team already has six riders",
            Self::NotOpen => "the event's lobby is not open yet",
            Self::Closed => "the event has started and takes no more entrants",
            Self::NotOnRoute => "the event is on another route",
            Self::InVehicle => "riders in a vehicle can't join events",
        })
    }
}

impl std::error::Error for EventError {}

/// The next occurrence of an event, for the menu.
#[derive(Debug, Clone, PartialEq)]
pub struct EventInfo {
    pub id: String,
    pub name: String,
    pub kind: EventKind,
    pub route: RouteIndex,
    pub lobby_opens_at_s: f64,
    pub starts_at_s: f64,
    pub phase: Phase,
    /// Human entrants so far.
    pub entrants: usize,
    /// Only for riders with its link (see [`Events::add_unlisted`]).
    pub unlisted: bool,
}

/// The event in its lobby or running on a rider's route, as that rider sees it.
#[derive(Debug, Clone, PartialEq)]
pub struct EventView {
    pub id: String,
    pub name: String,
    pub kind: EventKind,
    pub phase: Phase,
    /// Seconds to the start; negative once running.
    pub starts_in_s: f64,
    pub length: EventLength,
    /// Human entrants.
    pub entrants: Vec<(RiderId, String)>,
    pub entered: bool,
    /// The rider's power sharing (group rides).
    pub sharing: Option<Flow>,
    pub team: Option<TeamStanding>,
    /// The waves of a race, strongest first; in the lobby as they would start now.
    pub waves: Vec<WaveView>,
    /// The rider's wave in a race; before they enter, the category of their level.
    pub category: Option<Category>,
}

/// One start of a race.
#[derive(Debug, Clone, PartialEq)]
pub struct WaveView {
    pub category: Category,
    /// Humans in it.
    pub riders: usize,
    /// Seconds to its start; negative once it rides.
    pub starts_in_s: f64,
}

/// The viewer's team in the lobby and on the road, or one row in the final standings.
#[derive(Debug, Clone, PartialEq)]
pub struct TeamStanding {
    pub code: String,
    pub riders: Vec<RiderId>,
    pub pull: Option<RiderId>,
    pub gap_m: Option<f64>,
    pub time_s: Option<f64>,
    pub place: Option<usize>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct EventResult {
    pub rider_id: RiderId,
    pub name: String,
    pub is_bot: bool,
    /// The wave of a race the rider started in.
    pub category: Option<Category>,
    /// Finishing place in the wave (races); `None` for a DNF and in group rides.
    pub place: Option<usize>,
    /// Race time, or the time a group ride member covered the length; `None` if not finished.
    pub time_s: Option<f64>,
    pub distance_m: f64,
    pub avg_wkg: f64,
    pub given_kj: f64,
    pub received_kj: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub enum EventNotice {
    Lobby {
        route: RouteIndex,
        id: String,
        name: String,
        kind: EventKind,
        starts_in_s: f64,
    },
    Started {
        route: RouteIndex,
        id: String,
        kind: EventKind,
        /// An unlisted event is news for these riders only; `None` is everybody on the route.
        only: Option<Vec<RiderId>>,
    },
    Finished {
        route: RouteIndex,
        id: String,
        kind: EventKind,
        results: Vec<EventResult>,
        teams: Vec<TeamStanding>,
        /// Whether any human took part (bots-only events finish quietly).
        announce: bool,
        /// As in [`EventNotice::Started`].
        only: Option<Vec<RiderId>>,
    },
    /// The host called an unlisted event off while these riders waited in its lobby.
    Cancelled { riders: Vec<RiderId> },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Stage {
    Lobby,
    Running,
}

/// One rider of the event being handled.
#[derive(Debug)]
struct Entrant {
    id: RiderId,
    name: String,
    is_bot: bool,
    mass_kg: f64,
    team: Option<String>,
    /// In a race: the category entered, from the start on the wave ridden in.
    category: Option<Category>,
    start_odometer: f64,
    distance_m: f64,
    energy_j: f64,
    time_s: f64,
    given_j: f64,
    received_j: f64,
    /// Event time at which a group ride member covered the length.
    covered_at_s: Option<f64>,
    /// Done riding for the tallies: finished the race or covered the length.
    frozen: bool,
    /// Disconnected: a DNF, and no longer part of the sharing.
    gone: bool,
}

/// The occurrence of one definition that is in its lobby or running.
#[derive(Debug)]
struct Active {
    index: u64,
    stage: Stage,
    starts_at_s: f64,
    ends_at_s: f64,
    elapsed_s: f64,
    entrants: Vec<Entrant>,
    sharing: Sharing,
    share_acc_s: f64,
    flows: HashMap<RiderId, Flow>,
}

#[derive(Debug)]
pub struct Events {
    defs: Vec<EventDef>,
    /// Per definition: the occurrence in its lobby or running.
    active: Vec<Option<Active>>,
    /// Per definition: the last occurrence that finished.
    done: Vec<Option<u64>>,
    /// Per definition: the occurrence already running when the server booted.
    /// A group ride of it starts when the first rider joins.
    booted_over: Vec<Option<u64>>,
    /// Ids of the events riders host themselves (#215): shown to entrants only, gone once over.
    unlisted: HashSet<String>,
    notices: Vec<EventNotice>,
    /// Whether `sync` has run: occurrences already running at the first call are skipped.
    synced: bool,
}

/// A rider's riding level in W/kg.
fn level_of(world: &World, id: RiderId) -> f64 {
    world.rider(id).and_then(|r| r.level_wkg).unwrap_or(DEFAULT_LEVEL_WKG)
}

impl Entrant {
    fn of(world: &World, id: RiderId) -> Option<Self> {
        let rider = world.rider(id)?;
        Some(Self {
            id,
            name: rider.name.clone(),
            is_bot: rider.is_bot(),
            mass_kg: rider.mass_kg,
            team: None,
            category: None,
            start_odometer: rider.odometer,
            distance_m: 0.0,
            energy_j: 0.0,
            time_s: 0.0,
            given_j: 0.0,
            received_j: 0.0,
            covered_at_s: None,
            frozen: false,
            gone: false,
        })
    }

    fn avg_wkg(&self) -> f64 {
        if self.time_s > 0.0 && self.mass_kg > 0.0 {
            self.energy_j / self.time_s / self.mass_kg
        } else {
            0.0
        }
    }

    fn result(&self, place: Option<usize>, time_s: Option<f64>) -> EventResult {
        EventResult {
            rider_id: self.id,
            name: self.name.clone(),
            is_bot: self.is_bot,
            category: self.category,
            place,
            time_s,
            distance_m: self.distance_m,
            avg_wkg: self.avg_wkg(),
            given_kj: self.given_j / 1000.0,
            received_kj: self.received_j / 1000.0,
        }
    }
}

impl Active {
    fn new(occurrence: &Occurrence) -> Self {
        Self {
            index: occurrence.index,
            stage: Stage::Lobby,
            starts_at_s: occurrence.starts_at_s,
            ends_at_s: occurrence.ends_at_s,
            elapsed_s: 0.0,
            entrants: Vec::new(),
            sharing: Sharing::default(),
            share_acc_s: 0.0,
            flows: HashMap::new(),
        }
    }

    // Joining keeps the trial field grouped by code, in join order within each team.
    fn teams(&self) -> impl Iterator<Item = &[Entrant]> {
        self.entrants.chunk_by(|a, b| a.team == b.team)
    }

    // Live gaps compare the Nth riders. Once a team has a time, its marker stays on the line.
    // Final results omit the live pull and gap.
    fn standings(&self, kind: EventKind, finish_m: Option<f64>) -> Vec<TeamStanding> {
        let EventKind::TeamTimeTrial { nth } = kind else {
            return Vec::new();
        };
        let live = self.stage == Stage::Running && finish_m.is_some();
        let mut standings = Vec::new();
        for team in self.teams() {
            let mut times: Vec<_> = team.iter().filter_map(|e| e.covered_at_s).collect();
            times.sort_by(f64::total_cmp);
            let mut riding: Vec<_> = team.iter().filter(|e| !e.frozen && !e.gone).collect();
            riding.sort_by(|a, b| b.distance_m.total_cmp(&a.distance_m));
            let time_s = nth.checked_sub(1).and_then(|i| times.get(i)).copied();
            let scoring = nth.checked_sub(times.len() + 1).and_then(|i| riding.get(i));
            let progress = if time_s.is_some() {
                finish_m
            } else {
                scoring.map(|e| e.distance_m)
            };
            let pulling = live && scoring.is_some();
            standings.push((
                progress,
                TeamStanding {
                    code: team[0].team.clone().unwrap_or_default(),
                    riders: team.iter().map(|e| e.id).collect(),
                    pull: riding.first().filter(|_| pulling).map(|e| e.id),
                    gap_m: None,
                    time_s,
                    place: None,
                },
            ));
        }
        standings.sort_by(|a, b| {
            a.1.time_s
                .unwrap_or(f64::INFINITY)
                .total_cmp(&b.1.time_s.unwrap_or(f64::INFINITY))
        });
        let leader = standings
            .iter()
            .filter_map(|(distance, _)| *distance)
            .max_by(f64::total_cmp);
        let mut last = None;
        let mut place = 0;
        standings
            .into_iter()
            .enumerate()
            .map(|(i, (distance, mut team))| {
                if team.time_s.is_some() {
                    if team.time_s != last {
                        place = i + 1;
                        last = team.time_s;
                    }
                    team.place = Some(place);
                } else if live {
                    team.gap_m = leader.zip(distance).map(|(lead, d)| lead - d);
                }
                team
            })
            .collect()
    }

    fn humans(&self) -> impl Iterator<Item = &Entrant> {
        self.entrants.iter().filter(|e| !e.is_bot && !e.gone)
    }

    /// The wave each human of a race starts in; once it runs, the one they started in.
    fn waves(&self) -> BTreeMap<RiderId, Category> {
        let entered: Vec<_> = self.humans().filter_map(|e| Some((e.id, e.category?))).collect();
        match self.stage {
            Stage::Lobby => assign_waves(&entered),
            Stage::Running => entered.into_iter().collect(),
        }
    }

    fn wave_views(&self, now_s: f64) -> Vec<WaveView> {
        let waves = self.waves();
        // Also a wave whose last human left still holds its place in the order of starts.
        let mut started: BTreeSet<Category> = waves.values().copied().collect();
        if self.stage == Stage::Running {
            started.extend(self.entrants.iter().filter_map(|e| e.category));
        }
        wave_starts(&started)
            .into_iter()
            .map(|(category, after_s)| WaveView {
                category,
                riders: waves.values().filter(|&&c| c == category).count(),
                starts_in_s: self.starts_at_s + after_s - now_s,
            })
            .collect()
    }

    fn has(&self, id: RiderId) -> bool {
        self.entrants.iter().any(|e| e.id == id && !e.gone)
    }

    fn remove(&mut self, id: RiderId) {
        self.entrants.retain(|e| e.id != id);
    }

    /// Forgets the power shared so far (someone left): everybody rides on their own again.
    fn reset_sharing(&mut self, world: &mut World) {
        self.sharing = Sharing::default();
        self.share_acc_s = 0.0;
        self.flows.clear();
        for e in &self.entrants {
            world.set_power_adjust(e.id, 0.0);
        }
    }

    /// Distance of the event so far, per living member, for the sharing.
    fn members(&self, world: &World) -> Vec<Member> {
        self.entrants
            .iter()
            .filter(|e| !e.gone)
            .filter_map(|e| {
                let rider = world.rider(e.id)?;
                Some(Member {
                    id: e.id,
                    distance_m: rider.odometer - e.start_odometer,
                    speed: rider.speed,
                    power: rider.power,
                })
            })
            .collect()
    }

    /// Adds `dt` of riding to everybody's tallies and notes who is done.
    fn accumulate(&mut self, world: &World, def: &EventDef, length_m: f64, dt: f64) {
        self.elapsed_s += dt;
        for e in self.entrants.iter_mut().filter(|e| !e.gone && !e.frozen) {
            let Some(rider) = world.rider(e.id) else {
                continue;
            };
            // Pedalling on the line while the waves ahead start is not part of the race.
            if rider.waits_for_wave(world.race(def.route).elapsed_s()) {
                continue;
            }
            e.distance_m = rider.odometer - e.start_odometer;
            e.energy_j += rider.power * dt;
            e.time_s += dt;
            match def.kind {
                EventKind::Race => e.frozen = rider.race_finished,
                EventKind::GroupRide | EventKind::TeamTimeTrial { .. } if e.distance_m >= length_m => {
                    e.covered_at_s = Some(self.elapsed_s);
                    e.frozen = true;
                }
                EventKind::GroupRide | EventKind::TeamTimeTrial { .. } => {}
            }
        }
    }

    fn share(&mut self, world: &mut World, tuning: &crate::sharing::SharingTuning, dt: f64) {
        self.share_acc_s += dt;
        if self.share_acc_s < SHARE_INTERVAL_S {
            return;
        }
        let interval = std::mem::take(&mut self.share_acc_s);
        let members = self.members(world);
        let flows = self.sharing.update(&members, tuning, interval);
        self.flows.clear();
        for flow in flows {
            world.set_power_adjust(flow.id, flow.received_w - flow.given_w);
            if let Some(e) = self.entrants.iter_mut().find(|e| e.id == flow.id) {
                e.given_j += flow.given_w * interval;
                e.received_j += flow.received_w * interval;
            }
            self.flows.insert(flow.id, flow);
        }
    }
}

impl Events {
    pub fn new(defs: Vec<EventDef>) -> Self {
        let n = defs.len();
        Self {
            defs,
            active: (0..n).map(|_| None).collect(),
            done: vec![None; n],
            booted_over: vec![None; n],
            unlisted: HashSet::new(),
            notices: Vec::new(),
            synced: false,
        }
    }

    /// Adds an event a rider hosts: nobody hears of it but those who join by its id. Without
    /// entrants it does not start, a group ride then starts with its first late rider. The caller
    /// keeps the route's events apart (see [`Schedule::overlaps`]).
    pub fn add_unlisted(&mut self, def: EventDef) {
        self.unlisted.insert(def.id.clone());
        self.defs.push(def);
        self.active.push(None);
        self.done.push(None);
        self.booted_over.push(None);
    }

    /// Calls an unlisted event off, before it starts. False if there is none, or it runs already.
    pub fn cancel_unlisted(&mut self, world: &mut World, id: &str) -> bool {
        let Some(i) = self
            .defs
            .iter()
            .position(|def| def.id == id && self.unlisted.contains(id))
        else {
            return false;
        };
        match &self.active[i] {
            Some(active) if active.stage == Stage::Running => return false,
            Some(_) => self.call_off(i, world),
            None => {}
        }
        self.forget(i);
        true
    }

    fn forget(&mut self, i: usize) {
        let def = self.defs.remove(i);
        self.unlisted.remove(&def.id);
        self.active.remove(i);
        self.done.remove(i);
        self.booted_over.remove(i);
    }

    /// Drops the occurrence in its lobby or running: its riders are free, and the route if no other event is on it.
    fn close(&mut self, i: usize, world: &mut World) -> Option<Active> {
        let active = self.active[i].take()?;
        for e in &active.entrants {
            if e.team.is_some() {
                world.set_draft_team(e.id, None);
            }
            world.set_group_ride(e.id, false);
            world.set_power_adjust(e.id, 0.0);
            world.lock_turns(e.id, false);
        }
        let route = self.defs[i].route;
        let mut others = 0..self.defs.len();
        if !others.any(|j| self.active[j].is_some() && self.defs[j].route == route && self.holds_route(j)) {
            world.reserve_route(route, false);
        }
        Some(active)
    }

    /// Whether event `i` keeps races of riders off its route. A group ride riders host does not: it
    /// needs no race, and the others can't see why theirs is refused.
    fn holds_route(&self, i: usize) -> bool {
        self.defs[i].kind != EventKind::GroupRide || !self.unlisted.contains(&self.defs[i].id)
    }

    /// Whether an event only its entrants see keeps races off the rider's route.
    pub fn has_route_from(&self, world: &World, rider: RiderId) -> bool {
        let route = world.rider(rider).map(|r| r.route);
        self.active.iter().enumerate().any(|(i, active)| {
            Some(self.defs[i].route) == route
                && self.unlisted.contains(&self.defs[i].id)
                && self.holds_route(i)
                && active.as_ref().is_some_and(|active| !active.has(rider))
        })
    }

    /// Who hears about event `i`: everybody on the route, or only its entrants.
    fn audience(&self, i: usize, active: &Active) -> Option<Vec<RiderId>> {
        self.unlisted
            .contains(&self.defs[i].id)
            .then(|| active.humans().map(|e| e.id).collect())
    }

    /// Advances the events to `now_s`; call it after every `world.tick(dt)`.
    pub fn sync(&mut self, world: &mut World, now_s: f64, dt: f64) {
        if !std::mem::replace(&mut self.synced, true) {
            // A server that boots mid-event does not start it with a bots-only field.
            for (i, def) in self.defs.iter().enumerate() {
                if let Some(occurrence) = def.schedule.at(now_s).filter(|o| o.phase == Phase::Running) {
                    self.done[i] = Some(occurrence.index);
                    self.booted_over[i] = Some(occurrence.index);
                }
            }
        }
        for i in 0..self.defs.len() {
            if self.defs[i].route >= world.routes().len() {
                continue;
            }
            if self.active[i].is_none() {
                let Some(occurrence) = self.defs[i].schedule.at(now_s) else {
                    continue;
                };
                if occurrence.phase == Phase::Upcoming || self.done[i].is_some_and(|done| done >= occurrence.index) {
                    continue;
                }
                self.open_lobby(i, world, &occurrence, now_s);
            }
            let Some(active) = self.active[i].as_ref() else {
                continue;
            };
            if active.stage == Stage::Lobby && now_s >= active.starts_at_s {
                if self.waits(i, world, now_s) {
                    continue;
                }
                self.start(i, world);
                if matches!(self.defs[i].kind, EventKind::TeamTimeTrial { .. }) {
                    // This tick moved the lobby riders before they lined up. Start the clock at zero.
                    self.step(i, world, now_s, 0.0);
                    continue;
                }
            }
            if self.active[i].as_ref().is_some_and(|a| a.stage == Stage::Running) {
                self.step(i, world, now_s, dt);
            }
        }
        for i in (0..self.defs.len()).rev() {
            let over = self.active[i].is_none() && self.defs[i].schedule.at(now_s).is_none();
            if over && self.unlisted.contains(&self.defs[i].id) {
                self.forget(i);
            }
        }
    }

    /// A race riders host does not stop a race others ride: it starts when that one is over, with its
    /// whole time ahead, and is called off if its time runs out before.
    fn waits(&mut self, i: usize, world: &mut World, now_s: f64) -> bool {
        let unlisted_race = self.defs[i].kind == EventKind::Race && self.unlisted.contains(&self.defs[i].id);
        let Some(active) = self.active[i].as_mut().filter(|_| unlisted_race) else {
            return false;
        };
        if !world.is_race_ridden(self.defs[i].route) {
            active.ends_at_s += now_s - active.starts_at_s;
            active.starts_at_s = now_s;
            return false;
        }
        if now_s >= active.ends_at_s {
            let index = active.index;
            self.call_off(i, world);
            self.done[i] = Some(index);
        }
        true
    }

    /// Closes the event in its lobby and tells the riders in it.
    fn call_off(&mut self, i: usize, world: &mut World) {
        let riders: Vec<RiderId> = self.active[i].iter().flat_map(Active::humans).map(|e| e.id).collect();
        if !riders.is_empty() {
            self.notices.push(EventNotice::Cancelled { riders });
        }
        self.close(i, world);
    }

    fn open_lobby(&mut self, i: usize, world: &mut World, occurrence: &Occurrence, now_s: f64) {
        // A race of the same route still in its grace period ends now, results out.
        let route = self.defs[i].route;
        for j in 0..self.defs.len() {
            let running = self.active[j].as_ref().is_some_and(|a| a.stage == Stage::Running);
            if j != i && running && self.defs[j].route == route && self.defs[j].kind == EventKind::Race {
                world.complete_race(route);
                self.finish(j, world);
            }
        }
        if self.holds_route(i) {
            world.reserve_route(route, true);
        }
        let def = &self.defs[i];
        if !self.unlisted.contains(&def.id) {
            self.notices.push(EventNotice::Lobby {
                route: def.route,
                id: def.id.clone(),
                name: def.name.clone(),
                kind: def.kind,
                starts_in_s: occurrence.starts_at_s - now_s,
            });
        }
        self.active[i] = Some(Active::new(occurrence));
    }

    fn length_m(&self, i: usize, world: &World) -> f64 {
        let def = &self.defs[i];
        match def.length {
            EventLength::Laps(laps) => f64::from(laps) * world.route(def.route).length(),
            EventLength::Distance(m) => m,
        }
    }

    fn start(&mut self, i: usize, world: &mut World) {
        let route = self.defs[i].route;
        if self.unlisted.contains(&self.defs[i].id) {
            let nobody = |a: &Active| !a.humans().any(|e| world.rider(e.id).is_some());
            if let Some(index) = self.active[i].as_ref().filter(|a| nobody(a)).map(|a| a.index) {
                self.close(i, world);
                self.done[i] = Some(index);
                self.booted_over[i] = Some(index);
                return;
            }
        }
        let Some(mut active) = self.active[i].take() else {
            return;
        };
        active.entrants.retain(|e| world.rider(e.id).is_some());
        if let EventKind::TeamTimeTrial { nth } = self.defs[i].kind {
            // Only complete teams line up. Never fill a team with bots.
            for team in active.teams() {
                for e in team {
                    if team.len() < nth {
                        world.lock_turns(e.id, false);
                    } else {
                        world.set_draft_team(e.id, Some(team[0].id));
                    }
                }
            }
            active
                .entrants
                .retain(|e| world.rider(e.id).is_some_and(|r| r.draft_team.is_some()));
        } else {
            // Each wave gets a field of its own; a group ride and a race without humans are one field.
            let waves = active.waves();
            for e in &mut active.entrants {
                e.category = waves.get(&e.id).copied();
            }
            let mut fields: BTreeMap<Option<Category>, Vec<f64>> = BTreeMap::new();
            for e in active.humans() {
                fields.entry(e.category).or_default().push(level_of(world, e.id));
            }
            let most = world.config().max_event_bots;
            if fields.is_empty() {
                for id in world.spawn_event_bots(route, most / 2, &[], BotProfile::SPREAD_WKG) {
                    active.entrants.extend(Entrant::of(world, id));
                }
            }
            let most_each = most / fields.len().max(1);
            for (category, levels) in fields {
                let count = (world.config().bots_per_entrant * levels.len()).min(most_each);
                let spread = category.map_or(BotProfile::SPREAD_WKG, Category::band);
                for id in world.spawn_event_bots(route, count, &pack_levels(&levels), spread) {
                    active
                        .entrants
                        .extend(Entrant::of(world, id).map(|e| Entrant { category, ..e }));
                }
            }
        }

        let ids: Vec<RiderId> = active.entrants.iter().map(|e| e.id).collect();
        // How far behind the line each entrant stands (a race keeps it in its odometer).
        let mut behind = BTreeMap::new();
        let ok = match self.defs[i].kind {
            EventKind::Race => {
                let laps = match self.defs[i].length {
                    EventLength::Laps(laps) => laps,
                    EventLength::Distance(m) => (m / world.route(route).length()).round() as u32,
                };
                let laps = laps.clamp(1, world.config().max_race_laps.max(1));
                let waves = active
                    .entrants
                    .iter()
                    .filter_map(|e| Some((e.id, e.category?)))
                    .collect();
                world.start_race_in_waves(route, laps, &ids, &waves).is_ok()
            }
            EventKind::GroupRide | EventKind::TeamTimeTrial { .. } => {
                // A manual race still running on the route stops for the ride, or loses its riders to it.
                if self.holds_route(i) {
                    world.complete_race(route);
                }
                for &id in &ids {
                    world.clear_race(id);
                }
                behind = world.line_up(route, &ids);
                if self.defs[i].kind == EventKind::GroupRide {
                    for &id in &ids {
                        world.set_group_ride(id, true);
                    }
                }
                true
            }
        };
        for &id in &ids {
            world.lock_turns(id, true);
        }
        // Distances count from the start line, wherever the odometers stood
        // and also for the rows behind it.
        for e in &mut active.entrants {
            if let Some(rider) = world.rider(e.id) {
                e.start_odometer = rider
                    .race_start_odometer
                    .unwrap_or(rider.odometer + behind.get(&e.id).copied().unwrap_or(0.0));
            }
        }
        active.stage = Stage::Running;
        let only = self.audience(i, &active);
        self.notices.push(EventNotice::Started {
            route,
            id: self.defs[i].id.clone(),
            kind: self.defs[i].kind,
            only,
        });
        self.active[i] = Some(active);
        if !ok {
            self.finish(i, world);
        }
    }

    fn step(&mut self, i: usize, world: &mut World, now_s: f64, dt: f64) {
        let length_m = self.length_m(i, world);
        let route = self.defs[i].route;
        let kind = self.defs[i].kind;
        let tuning = world.config().sharing;
        let Some(active) = self.active[i].as_mut() else {
            return;
        };
        active.accumulate(world, &self.defs[i], length_m, dt);
        let over = match kind {
            EventKind::Race => {
                let ended = matches!(world.race(route).phase(), RacePhase::Finished { .. } | RacePhase::Idle);
                if !ended && now_s >= active.ends_at_s + RACE_GRACE_S {
                    world.complete_race(route);
                    true
                } else {
                    ended
                }
            }
            EventKind::TeamTimeTrial { nth } => {
                // Done when every team has a time or can no longer get one.
                now_s >= active.ends_at_s
                    || active.teams().all(|team| {
                        let finished = team.iter().filter(|e| e.frozen).count();
                        finished >= nth || team.iter().filter(|e| !e.gone || e.frozen).count() < nth
                    })
            }
            EventKind::GroupRide => {
                active.share(world, &tuning, dt);
                let mut humans = active.humans().peekable();
                let all_covered = humans.peek().is_some() && humans.all(|e| e.covered_at_s.is_some());
                all_covered || now_s >= active.ends_at_s
            }
        };
        if over {
            self.finish(i, world);
        }
    }

    fn finish(&mut self, i: usize, world: &mut World) {
        let Some(active) = self.close(i, world) else {
            return;
        };
        let only = self.audience(i, &active);
        let def = &self.defs[i];
        let mut results = Vec::new();
        match def.kind {
            EventKind::Race => {
                let finished = world.race(def.route).results();
                for e in active
                    .entrants
                    .iter()
                    .filter(|e| !e.is_bot || world.rider(e.id).is_some())
                {
                    // Places count within the wave, whose finishers are in order here.
                    let mut wave = finished.iter().filter(|r| r.category == e.category).zip(1..);
                    let done = wave.find(|(r, _)| r.rider_id == e.id);
                    results.push(e.result(done.map(|(_, place)| place), done.map(|(r, _)| r.time_s)));
                }
                results.sort_by(|a, b| {
                    let in_wave = match (a.place, b.place) {
                        (Some(x), Some(y)) => x.cmp(&y),
                        (Some(_), None) => std::cmp::Ordering::Less,
                        (None, Some(_)) => std::cmp::Ordering::Greater,
                        (None, None) => b.distance_m.total_cmp(&a.distance_m),
                    };
                    a.category.cmp(&b.category).then(in_wave)
                });
            }
            EventKind::GroupRide | EventKind::TeamTimeTrial { .. } => {
                for e in active
                    .entrants
                    .iter()
                    .filter(|e| !e.is_bot || world.rider(e.id).is_some())
                {
                    results.push(e.result(None, e.covered_at_s));
                }
                results.sort_by(|a, b| match (a.time_s, b.time_s) {
                    (Some(x), Some(y)) => x.total_cmp(&y),
                    (Some(_), None) => std::cmp::Ordering::Less,
                    (None, Some(_)) => std::cmp::Ordering::Greater,
                    (None, None) => b.distance_m.total_cmp(&a.distance_m),
                });
            }
        }
        let announce = active.entrants.iter().any(|e| !e.is_bot);
        self.notices.push(EventNotice::Finished {
            route: def.route,
            id: def.id.clone(),
            kind: def.kind,
            results,
            teams: active.standings(def.kind, None),
            announce,
            only,
        });
        self.done[i] = Some(active.index);
    }

    /// Enters a rider in the event `id`: in its lobby, or late in a running group ride.
    pub fn join(&mut self, world: &mut World, rider: RiderId, id: &str, now_s: f64) -> Result<(), EventError> {
        self.join_team(world, rider, id, now_s, None)
    }

    /// [`Events::join`] a race in a stronger category than the rider's own; a weaker one is ignored.
    pub fn join_race_up(
        &mut self,
        world: &mut World,
        rider: RiderId,
        id: &str,
        now_s: f64,
        category: Category,
    ) -> Result<(), EventError> {
        self.join(world, rider, id, now_s)?;
        for (def, active) in self.defs.iter().zip(&mut self.active) {
            let entrants = active.iter_mut().filter(|a| def.id == id && a.stage == Stage::Lobby);
            for e in entrants.flat_map(|a| &mut a.entrants).filter(|e| e.id == rider) {
                e.category = e.category.map(|_| category.min(Category::of(level_of(world, rider))));
            }
        }
        Ok(())
    }

    /// The optional team code is required only for a team time trial.
    pub fn join_team(
        &mut self,
        world: &mut World,
        rider: RiderId,
        id: &str,
        now_s: f64,
        team: Option<&str>,
    ) -> Result<(), EventError> {
        let i = self.defs.iter().position(|d| d.id == id).ok_or(EventError::Unknown)?;
        if world.is_seated(rider) {
            return Err(EventError::InVehicle);
        }
        let (def_route, kind) = (self.defs[i].route, self.defs[i].kind);
        let route = world.rider(rider).map(|r| r.route);
        if route != Some(def_route) || world.rider(rider).is_some_and(|r| r.off_route.is_some()) {
            return Err(EventError::NotOnRoute);
        }
        let mut start_now = false;
        // A ride that was already running when the server booted starts with its first rider.
        if self.active[i].is_none() && kind == EventKind::GroupRide {
            let booted = self.booted_over[i];
            let occurrence = self.defs[i]
                .schedule
                .at(now_s)
                .filter(|o| o.phase == Phase::Running && Some(o.index) == booted);
            if let Some(occurrence) = occurrence {
                self.booted_over[i] = None;
                self.open_lobby(i, world, &occurrence, now_s);
                start_now = true;
            }
        }
        let Some(active) = self.active[i].as_mut() else {
            // An unlisted event that is over, or started without anybody.
            let over = self.unlisted.contains(id) && self.done[i].is_some();
            return Err(if over { EventError::Closed } else { EventError::NotOpen });
        };
        if active.has(rider) {
            return Ok(());
        }
        let Some(mut entrant) = Entrant::of(world, rider) else {
            return Err(EventError::NotOnRoute);
        };
        match (active.stage, kind) {
            (Stage::Lobby, EventKind::TeamTimeTrial { .. }) => {
                let code = team.unwrap_or_default().trim();
                if !(2..=8).contains(&code.len()) || !code.bytes().all(|b| b.is_ascii_alphanumeric()) {
                    return Err(EventError::InvalidTeam);
                }
                let code = code.to_ascii_uppercase();
                if active.humans().filter(|e| e.team.as_ref() == Some(&code)).count() >= 6 {
                    return Err(EventError::TeamFull);
                }
                entrant.team = Some(code);
            }
            (Stage::Lobby, EventKind::Race) => entrant.category = Some(Category::of(level_of(world, rider))),
            (Stage::Lobby, EventKind::GroupRide) => {}
            (Stage::Running, EventKind::Race | EventKind::TeamTimeTrial { .. }) => return Err(EventError::Closed),
            (Stage::Running, EventKind::GroupRide) => {
                let last = active
                    .members(world)
                    .into_iter()
                    .min_by(|a, b| a.distance_m.total_cmp(&b.distance_m));
                if let Some(last) = last {
                    let position = world.rider(last.id).map_or(0.0, |r| r.position);
                    world.place_at(rider, position - LATE_JOIN_GAP_M);
                    let odometer = world.rider(rider).map_or(0.0, |r| r.odometer);
                    entrant.start_odometer = odometer - last.distance_m;
                    entrant.distance_m = last.distance_m;
                }
                world.clear_race(rider);
                world.set_group_ride(rider, true);
            }
        }
        world.lock_turns(rider, true);
        active.entrants.retain(|e| e.id != rider);
        active.entrants.push(entrant);
        if matches!(kind, EventKind::TeamTimeTrial { .. }) {
            active.entrants.sort_by(|a, b| a.team.cmp(&b.team));
        }
        if start_now {
            self.start(i, world);
        }
        Ok(())
    }

    /// Withdraws a rider. A trial keeps its starting roster and any completed crossings.
    pub fn leave(&mut self, world: &mut World, rider: RiderId) {
        for (i, slot) in self.active.iter_mut().enumerate() {
            let Some(active) = slot.as_mut().filter(|a| a.has(rider)) else {
                continue;
            };
            world.lock_turns(rider, false);
            if active.stage == Stage::Running {
                match self.defs[i].kind {
                    EventKind::Race => world.leave_race(rider),
                    EventKind::TeamTimeTrial { .. } => {
                        // Preserve the roster and any crossing the team has already earned.
                        world.set_draft_team(rider, None);
                        if let Some(e) = active.entrants.iter_mut().find(|e| e.id == rider) {
                            e.gone = true;
                        }
                        continue;
                    }
                    EventKind::GroupRide => {
                        world.set_group_ride(rider, false);
                        active.reset_sharing(world);
                    }
                }
            }
            active.remove(rider);
        }
    }

    /// A rider disconnects: a DNF in a running race. Call before `world.leave`.
    pub fn rider_gone(&mut self, world: &mut World, rider: RiderId) {
        for slot in &mut self.active {
            let Some(active) = slot.as_mut().filter(|a| a.has(rider)) else {
                continue;
            };
            if active.stage == Stage::Lobby {
                active.remove(rider);
                continue;
            }
            if let Some(e) = active.entrants.iter_mut().find(|e| e.id == rider) {
                e.gone = true;
            }
            active.reset_sharing(world);
        }
    }

    /// The event in its lobby or running on the rider's route.
    pub fn view_for(&self, world: &World, rider: RiderId, now_s: f64) -> Option<EventView> {
        let route = world.rider(rider)?.route;
        let (i, active) = self
            .active
            .iter()
            .enumerate()
            .find_map(|(i, active)| active.as_ref().filter(|_| self.defs[i].route == route).map(|a| (i, a)))?;
        let def = &self.defs[i];
        let entered = active.has(rider);
        if !entered && self.unlisted.contains(&def.id) {
            return None;
        }
        let team = if entered && matches!(def.kind, EventKind::TeamTimeTrial { .. }) {
            active
                .standings(def.kind, Some(self.length_m(i, world)))
                .into_iter()
                .find(|t| t.riders.contains(&rider))
        } else {
            None
        };
        Some(EventView {
            id: def.id.clone(),
            name: def.name.clone(),
            kind: def.kind,
            phase: match active.stage {
                Stage::Lobby => Phase::Lobby,
                Stage::Running => Phase::Running,
            },
            starts_in_s: active.starts_at_s - now_s,
            length: def.length,
            entrants: active.humans().map(|e| (e.id, e.name.clone())).collect(),
            entered,
            sharing: active.flows.get(&rider).cloned(),
            team,
            waves: active.wave_views(now_s),
            category: (def.kind == EventKind::Race).then(|| {
                let wave = active.waves().get(&rider).copied();
                wave.unwrap_or_else(|| Category::of(level_of(world, rider)))
            }),
        })
    }

    pub fn is_group_ride(&self, id: &str) -> bool {
        self.defs
            .iter()
            .any(|def| def.id == id && def.kind == EventKind::GroupRide)
    }

    /// The next occurrence of each event.
    pub fn infos(&self, now_s: f64) -> Vec<EventInfo> {
        self.defs
            .iter()
            .zip(&self.active)
            .filter_map(|(def, active)| {
                let occurrence = def.schedule.at(now_s)?;
                let live = active.as_ref().filter(|a| a.index == occurrence.index);
                // A race riders host can wait past its planned start (`waits`): still open to latecomers.
                let waiting = live.is_some_and(|a| a.stage == Stage::Lobby);
                Some(EventInfo {
                    id: def.id.clone(),
                    name: def.name.clone(),
                    kind: def.kind,
                    route: def.route,
                    lobby_opens_at_s: occurrence.lobby_opens_at_s,
                    starts_at_s: occurrence.starts_at_s,
                    phase: if waiting { Phase::Lobby } else { occurrence.phase },
                    entrants: live.map_or(0, |a| a.humans().count()),
                    unlisted: self.unlisted.contains(&def.id),
                })
            })
            .collect()
    }

    pub fn drain_notices(&mut self) -> Vec<EventNotice> {
        std::mem::take(&mut self.notices)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rng::SplitMix64;
    use crate::route::tests::flat_loop;
    use crate::world::{Controller, SimConfig, WorldError};

    const DT: f64 = 0.05;
    /// A 2 km loop.
    const LAP_M: f64 = 2000.0;

    struct Rig {
        world: World,
        events: Events,
        now: f64,
        notices: Vec<EventNotice>,
    }

    impl Rig {
        fn new(defs: Vec<EventDef>) -> Self {
            let config = SimConfig {
                target_riders: 0,
                ..SimConfig::default()
            };
            Self {
                world: World::new(flat_loop(LAP_M), config, Box::new(SplitMix64::new(77))),
                events: Events::new(defs),
                now: 0.0,
                notices: Vec::new(),
            }
        }

        fn human(&mut self, name: &str, level: f64) -> RiderId {
            let id = self.world.join_human_on(0, name, 70.0).unwrap();
            self.world.set_level(id, level).unwrap();
            id
        }

        fn tick(&mut self, powers: &[(RiderId, f64)]) {
            for &(id, power) in powers {
                self.world.set_telemetry(id, power, Some(90.0)).unwrap();
            }
            self.world.tick(DT);
            self.now += DT;
            self.events.sync(&mut self.world, self.now, DT);
            self.notices.extend(self.events.drain_notices());
        }

        fn run_to(&mut self, until: f64, powers: &[(RiderId, f64)]) {
            while self.now < until {
                self.tick(powers);
            }
        }

        fn finished(&self) -> Option<&EventNotice> {
            self.notices.iter().find(|n| matches!(n, EventNotice::Finished { .. }))
        }

        fn remove_bots(&mut self) {
            let bots: Vec<RiderId> = self.world.riders().filter(|r| r.is_bot()).map(|r| r.id).collect();
            for id in bots {
                self.world.leave(id);
            }
        }
    }

    fn race_def() -> EventDef {
        EventDef {
            id: "race".into(),
            name: "Test race".into(),
            kind: EventKind::Race,
            route: 0,
            length: EventLength::Laps(1),
            schedule: Schedule::Every {
                every_s: 600.0,
                offset_s: 300.0,
                lobby_s: 120.0,
                duration_s: 300.0,
            },
        }
    }

    fn ride_def() -> EventDef {
        EventDef {
            id: "ride".into(),
            name: "Test ride".into(),
            kind: EventKind::GroupRide,
            route: 0,
            length: EventLength::Distance(3000.0),
            schedule: Schedule::Once {
                starts_at_s: 300.0,
                lobby_s: 120.0,
                duration_s: 1500.0,
            },
        }
    }

    fn trial(nth: usize) -> Rig {
        let mut rig = Rig::new(vec![EventDef {
            kind: EventKind::TeamTimeTrial { nth },
            length: EventLength::Distance(100.0),
            ..race_def()
        }]);
        rig.now = 199.0;
        rig.tick(&[]);
        rig
    }

    impl Rig {
        fn enter_team(&mut self, code: &str) -> RiderId {
            let id = self.human(code, 3.0);
            self.events
                .join_team(&mut self.world, id, "race", self.now, Some(code))
                .unwrap();
            id
        }
    }

    #[test]
    fn trial_lobby_requires_a_code_and_limits_each_team_to_six() {
        let mut rig = trial(2);
        let id = rig.human("Me", 3.0);
        assert_eq!(
            rig.events.join(&mut rig.world, id, "race", rig.now),
            Err(EventError::InvalidTeam)
        );
        for code in ["", "!!", "LONGCODE1"] {
            assert_eq!(
                rig.events.join_team(&mut rig.world, id, "race", rig.now, Some(code)),
                Err(EventError::InvalidTeam)
            );
        }
        for _ in 0..6 {
            rig.enter_team("blue");
        }
        assert_eq!(
            rig.events.join_team(&mut rig.world, id, "race", rig.now, Some("BLUE")),
            Err(EventError::TeamFull)
        );
        assert!(!rig.world.rider(id).unwrap().turns_locked);
    }

    #[test]
    fn trial_starts_complete_teams_only_and_closes_entry() {
        let mut rig = trial(2);
        let a = rig.enter_team("AA");
        let b = rig.enter_team("aa");
        let solo = rig.enter_team("BB");
        rig.now = 300.0;
        rig.tick(&[]);
        let team = rig.world.rider(a).unwrap().draft_team;
        assert!(team.is_some());
        assert_eq!(rig.world.rider(b).unwrap().draft_team, team);
        assert!(!rig.world.rider(solo).unwrap().turns_locked);
        assert!(bot_levels(&rig.world).is_empty());
        assert_eq!(
            rig.events.join_team(&mut rig.world, solo, "race", rig.now, Some("AA")),
            Err(EventError::Closed)
        );
    }

    #[test]
    fn trial_scores_the_third_crossing_even_if_the_fourth_rider_stops() {
        let mut rig = trial(3);
        let fast = rig.enter_team("ONE");
        let middle = rig.enter_team("ONE");
        let third = rig.enter_team("ONE");
        let slow = rig.enter_team("ONE");
        let others = [rig.enter_team("TWO"), rig.enter_team("TWO"), rig.enter_team("TWO")];
        rig.now = 300.0;
        let power = [
            (fast, 600.0),
            (middle, 450.0),
            (third, 300.0),
            (others[0], 180.0),
            (others[1], 180.0),
            (others[2], 180.0),
        ];
        rig.run_to(307.0, &power);
        let view = rig.events.view_for(&rig.world, others[0], rig.now).unwrap();
        let team = view.team.unwrap();
        assert!(team.gap_m.unwrap() > 0.0);
        assert_eq!(
            rig.events
                .view_for(&rig.world, slow, rig.now)
                .unwrap()
                .team
                .unwrap()
                .pull,
            Some(fast)
        );
        rig.run_to(350.0, &power);
        let Some(EventNotice::Finished { results, teams, .. }) = rig.finished() else {
            panic!("no finish")
        };
        let time = |id| results.iter().find(|r| r.rider_id == id).unwrap().time_s;
        assert!(time(third).is_some() && time(third) > time(middle));
        assert_eq!(time(slow), None);
        assert_eq!(teams.len(), 2);
        assert_eq!(teams[0].code, "ONE");
        assert_eq!(teams[0].time_s, time(third));
        assert_eq!(teams[0].place, Some(1));
        assert_eq!(teams[1].place, Some(2));
        assert!(rig.world.riders().all(|r| r.draft_team.is_none() && !r.turns_locked));
    }

    #[test]
    fn the_trial_gap_stays_relative_to_the_winner_after_their_finish() {
        let mut rig = trial(2);
        let (a, b) = (rig.enter_team("AA"), rig.enter_team("AA"));
        let (c, d) = (rig.enter_team("BB"), rig.enter_team("BB"));
        rig.now = 300.0;
        rig.run_to(320.0, &[(a, 500.0), (b, 500.0), (c, 100.0)]);
        assert!(rig
            .events
            .view_for(&rig.world, a, rig.now)
            .unwrap()
            .team
            .unwrap()
            .time_s
            .is_some());
        let chasing = rig.events.view_for(&rig.world, d, rig.now).unwrap().team.unwrap();
        assert!(chasing.gap_m.unwrap() >= 100.0);
        rig.now = 600.0;
        rig.tick(&[]);
        let Some(EventNotice::Finished { teams, .. }) = rig.finished() else {
            panic!("no finish")
        };
        assert_eq!(teams[1].code, "BB");
        assert_eq!(teams[1].time_s, None);
        assert_eq!(teams[1].pull, None);
    }

    #[test]
    fn a_finisher_still_counts_if_they_disconnect_while_waiting_for_the_team() {
        let mut rig = trial(2);
        let (a, b) = (rig.enter_team("AA"), rig.enter_team("AA"));
        rig.now = 300.0;
        rig.run_to(320.0, &[(a, 500.0)]);
        rig.events.rider_gone(&mut rig.world, a);
        rig.world.leave(a);
        rig.run_to(350.0, &[(b, 400.0)]);
        let Some(EventNotice::Finished { teams, results, .. }) = rig.finished() else {
            panic!("no finish")
        };
        assert_eq!(teams[0].place, Some(1));
        assert_eq!(teams[0].time_s, results[1].time_s);
    }

    #[test]
    fn a_trial_team_cannot_lower_the_threshold_by_withdrawing() {
        let mut rig = trial(2);
        let a = rig.enter_team("AA");
        let b = rig.enter_team("AA");
        rig.now = 300.0;
        rig.tick(&[]);
        rig.events.leave(&mut rig.world, a);
        assert!(rig.world.rider(a).unwrap().draft_team.is_none());
        rig.tick(&[(b, 250.0)]);
        let Some(EventNotice::Finished { teams, .. }) = rig.finished() else {
            panic!("no finish")
        };
        assert_eq!(teams[0].place, None);
        assert_eq!(teams[0].time_s, None);
    }

    fn bot_levels(world: &World) -> Vec<f64> {
        world
            .riders()
            .filter_map(|r| match &r.controller {
                Controller::Bot(brain) => Some(brain.profile().ftp_wkg),
                Controller::Human { .. } => None,
            })
            .collect()
    }

    fn sharing_balance(rig: &Rig) -> (f64, f64) {
        let flows = rig.events.active[0].as_ref().map(|a| &a.flows);
        flows.map_or((0.0, 0.0), |f| {
            (
                f.values().map(|f| f.given_w).sum(),
                f.values().map(|f| f.received_w).sum(),
            )
        })
    }

    #[test]
    fn lobby_then_race_with_matched_bots() {
        let mut rig = Rig::new(vec![race_def()]);
        let me = rig.human("Anna", 3.0);
        rig.run_to(200.0, &[(me, 250.0)]);
        assert!(matches!(
            rig.notices.as_slice(),
            [EventNotice::Lobby { id, starts_in_s, kind: EventKind::Race, .. }] if id == "race" && (*starts_in_s - 120.0).abs() < 0.1
        ));
        assert_eq!(rig.events.join(&mut rig.world, me, "race", rig.now), Ok(()));
        rig.run_to(301.0, &[(me, 250.0)]);
        assert!(rig
            .notices
            .iter()
            .any(|n| matches!(n, EventNotice::Started { id, .. } if id == "race")));
        let levels = bot_levels(&rig.world);
        assert_eq!(levels.len(), 4);
        assert!(levels.iter().all(|l| (2.0..=4.5).contains(l)), "{levels:?}");
        assert!(rig.world.rider(me).unwrap().position < 20.0);

        while rig.finished().is_none() && rig.now < 1500.0 {
            rig.tick(&[(me, 250.0)]);
        }
        let Some(EventNotice::Finished {
            results,
            announce,
            kind,
            ..
        }) = rig.finished()
        else {
            panic!("no finish")
        };
        assert!(*announce);
        assert_eq!(*kind, EventKind::Race);
        let mine = results.iter().find(|r| r.rider_id == me).unwrap();
        assert!(mine.place.is_some() && mine.time_s.is_some());
        assert!((mine.avg_wkg - 250.0 / 70.0).abs() < 0.05, "{}", mine.avg_wkg);
        assert!(mine.distance_m >= LAP_M);
        assert!(results.iter().any(|r| r.is_bot));
        assert!(!rig.world.rider(me).unwrap().turns_locked);
    }

    /// A race about to start with riders of these levels in its lobby.
    fn race_lobby(levels: &[f64]) -> (Rig, Vec<RiderId>) {
        let mut rig = Rig::new(vec![race_def()]);
        let ids: Vec<RiderId> = levels.iter().map(|&level| rig.human("Rider", level)).collect();
        rig.run_to(200.0, &[]);
        for &id in &ids {
            rig.events.join(&mut rig.world, id, "race", rig.now).unwrap();
        }
        (rig, ids)
    }

    fn category_of(rig: &Rig, id: RiderId) -> Option<Category> {
        rig.events.view_for(&rig.world, id, rig.now).unwrap().category
    }

    #[test]
    fn the_lobby_shows_each_rider_their_wave_and_when_it_starts() {
        let (mut rig, ids) = race_lobby(&[3.5, 3.6, 2.0, 2.1, 2.2]);
        let onlooker = rig.human("Cara", 4.5);
        let view = rig.events.view_for(&rig.world, ids[2], rig.now).unwrap();
        let waves: Vec<_> = view
            .waves
            .iter()
            .map(|w| (w.category, w.riders, (w.starts_in_s - view.starts_in_s).round()))
            .collect();
        assert_eq!(waves, [(Category::B, 2, 0.0), (Category::D, 3, 15.0)]);
        assert_eq!(view.category, Some(Category::D));
        assert_eq!(category_of(&rig, onlooker), Some(Category::A));
    }

    #[test]
    fn a_rider_can_race_up_but_not_down() {
        let (mut rig, ids) = race_lobby(&[2.8, 2.8, 3.5, 3.5]);
        rig.events
            .join_race_up(&mut rig.world, ids[0], "race", rig.now, Category::B)
            .unwrap();
        rig.events
            .join_race_up(&mut rig.world, ids[2], "race", rig.now, Category::D)
            .unwrap();
        assert_eq!(
            rig.events.active[0].as_ref().unwrap().entrants[0].category,
            Some(Category::B)
        );
        assert_eq!(category_of(&rig, ids[2]), Some(Category::B));
    }

    #[test]
    fn a_later_wave_is_held_on_the_line_until_its_start() {
        let (mut rig, ids) = race_lobby(&[3.5, 3.5, 2.8, 2.8]);
        let power: Vec<_> = ids.iter().map(|&id| (id, 200.0)).collect();
        rig.run_to(310.0, &power);
        assert!(rig.world.rider(ids[0]).unwrap().speed > 3.0);
        assert_eq!(rig.world.rider(ids[2]).unwrap().speed, 0.0);
        rig.run_to(320.0, &power);
        assert!(rig.world.rider(ids[2]).unwrap().speed > 3.0);
    }

    #[test]
    fn a_rider_who_leaves_before_their_wave_starts_rides_off() {
        let (mut rig, ids) = race_lobby(&[3.5, 3.5, 2.8, 2.8]);
        rig.run_to(302.0, &[]);
        rig.events.leave(&mut rig.world, ids[2]);
        rig.run_to(308.0, &[(ids[2], 200.0)]);
        assert!(rig.world.rider(ids[2]).unwrap().speed > 1.0);
    }

    #[test]
    fn each_wave_races_bots_of_its_own_level() {
        let (mut rig, _) = race_lobby(&[4.5, 4.5, 2.0, 2.0]);
        rig.run_to(301.0, &[]);
        let bots = |category| {
            let field = rig.events.active[0].as_ref().unwrap().entrants.iter();
            let ids: Vec<RiderId> = field
                .filter(|e| e.is_bot && e.category == Some(category))
                .map(|e| e.id)
                .collect();
            ids.iter()
                .map(|&id| match &rig.world.rider(id).unwrap().controller {
                    Controller::Bot(brain) => brain.profile().ftp_wkg,
                    Controller::Human { .. } => panic!("not a bot"),
                })
                .collect::<Vec<_>>()
        };
        let (strong, easy) = (bots(Category::A), bots(Category::D));
        assert_eq!((strong.len(), easy.len()), (8, 8));
        assert!(strong.iter().all(|&l| l >= 4.0), "{strong:?}");
        assert!(easy.iter().all(|&l| l <= 2.5), "{easy:?}");
    }

    #[test]
    fn results_count_places_and_time_within_the_wave() {
        let (mut rig, ids) = race_lobby(&[3.5, 3.5, 2.0, 2.0]);
        rig.run_to(301.0, &[]);
        rig.remove_bots();
        let power = [(ids[0], 250.0), (ids[1], 245.0), (ids[2], 250.0), (ids[3], 150.0)];
        while rig.finished().is_none() && rig.now < 1500.0 {
            rig.tick(&power);
        }
        let Some(EventNotice::Finished { results, .. }) = rig.finished() else {
            panic!("no finish")
        };
        let humans: Vec<_> = results.iter().map(|r| (r.rider_id, r.category, r.place)).collect();
        let (b, d) = (Some(Category::B), Some(Category::D));
        assert_eq!(
            humans,
            [
                (ids[0], b, Some(1)),
                (ids[1], b, Some(2)),
                (ids[2], d, Some(1)),
                (ids[3], d, Some(2))
            ]
        );
        // The same power, 15 seconds later: about the same time and the same average.
        let time = |i: usize| results[i].time_s.unwrap();
        assert!((time(0) - time(2)).abs() < 12.0, "{} {}", time(0), time(2));
        assert!(
            (results[2].avg_wkg - 250.0 / 70.0).abs() < 0.05,
            "{}",
            results[2].avg_wkg
        );
    }

    #[test]
    fn race_is_closed_once_running() {
        let mut rig = Rig::new(vec![race_def()]);
        let (a, b) = (rig.human("Anna", 3.0), rig.human("Ben", 3.0));
        rig.run_to(100.0, &[]);
        assert_eq!(
            rig.events.join(&mut rig.world, a, "race", rig.now),
            Err(EventError::NotOpen)
        );
        rig.run_to(200.0, &[]);
        rig.events.join(&mut rig.world, a, "race", rig.now).unwrap();
        rig.run_to(310.0, &[(a, 200.0), (b, 200.0)]);
        assert_eq!(
            rig.events.join(&mut rig.world, b, "race", rig.now),
            Err(EventError::Closed)
        );
        assert_eq!(
            rig.events.join(&mut rig.world, b, "nope", rig.now),
            Err(EventError::Unknown)
        );
    }

    #[test]
    fn stuck_race_is_force_finished() {
        let mut rig = Rig::new(vec![race_def()]);
        let me = rig.human("Anna", 3.0);
        rig.run_to(200.0, &[(me, 0.0)]);
        rig.events.join(&mut rig.world, me, "race", rig.now).unwrap();
        rig.run_to(301.0, &[(me, 0.0)]);
        rig.remove_bots();
        rig.run_to(1199.0, &[(me, 0.0)]);
        assert!(rig.finished().is_none());
        rig.run_to(1201.0, &[(me, 0.0)]);
        let Some(EventNotice::Finished { results, .. }) = rig.finished() else {
            panic!("not force-finished")
        };
        let mine = results.iter().find(|r| r.rider_id == me).unwrap();
        assert_eq!((mine.place, mine.time_s), (None, None));
        assert!(rig.world.rider(me).is_some());
    }

    #[test]
    fn group_ride_distances_count_from_the_start_line_also_for_the_back_rows() {
        let mut rig = Rig::new(vec![ride_def()]);
        let (a, b) = (rig.human("A", 3.0), rig.human("B", 3.0));
        let powers = [(a, 200.0), (b, 200.0)];
        rig.run_to(200.0, &powers);
        rig.events.join(&mut rig.world, a, "ride", rig.now).unwrap();
        rig.events.join(&mut rig.world, b, "ride", rig.now).unwrap();
        rig.run_to(300.0 + DT, &powers);

        let active = rig.events.active[0].as_ref().expect("running");
        let route = rig.world.route(0);
        for e in &active.entrants {
            // Metres still to ride to the line: negative ridden distance.
            let to_line = route.forward_gap(rig.world.rider(e.id).unwrap().position, 0.0) % route.length();
            let to_line = if to_line > route.length() / 2.0 {
                to_line - route.length()
            } else {
                to_line
            };
            assert!(
                (e.distance_m + to_line).abs() < 0.5,
                "{}: {} vs {to_line}",
                e.name,
                e.distance_m
            );
        }
        assert!(
            active.entrants.iter().any(|e| e.distance_m < -2.0),
            "a back row starts behind the line"
        );
    }

    #[test]
    fn group_ride_shares_and_finishes() {
        let mut rig = Rig::new(vec![ride_def()]);
        let (strong, weak) = (rig.human("Strong", 5.0), rig.human("Weak", 1.8));
        let powers = [(strong, 400.0), (weak, 120.0)];
        rig.run_to(200.0, &powers);
        rig.events.join(&mut rig.world, strong, "ride", rig.now).unwrap();
        rig.events.join(&mut rig.world, weak, "ride", rig.now).unwrap();
        rig.run_to(301.0, &powers);
        assert!(rig.world.rider(strong).unwrap().in_group_ride);
        let (mut gave, mut got) = (false, false);
        while rig.finished().is_none() && rig.now < 1800.0 {
            rig.tick(&powers);
            let (given, received) = sharing_balance(&rig);
            assert!((given - received).abs() < 1e-6, "{given} vs {received}");
            gave |= rig
                .events
                .view_for(&rig.world, strong, rig.now)
                .and_then(|v| v.sharing)
                .is_some_and(|f| f.given_w > 0.0);
            got |= rig
                .events
                .view_for(&rig.world, weak, rig.now)
                .and_then(|v| v.sharing)
                .is_some_and(|f| f.received_w > 0.0);
        }
        assert!(gave && got);
        let Some(EventNotice::Finished { results, kind, .. }) = rig.finished() else {
            panic!("no finish")
        };
        assert_eq!(*kind, EventKind::GroupRide);
        let find = |id| results.iter().find(|r| r.rider_id == id).unwrap();
        assert!(find(strong).given_kj > 0.0);
        assert!(find(weak).received_kj > 0.0);
        assert!(find(strong).time_s.is_some() && find(weak).time_s.is_some());
        assert_eq!(rig.world.rider(weak).unwrap().power_adjust, 0.0);
        assert!(!rig.world.rider(weak).unwrap().in_group_ride);
    }

    #[test]
    fn late_joiner_starts_at_the_back() {
        let mut rig = Rig::new(vec![ride_def()]);
        let (a, b, c) = (rig.human("A", 3.0), rig.human("B", 3.0), rig.human("C", 3.0));
        let powers = [(a, 250.0), (b, 220.0), (c, 200.0)];
        rig.run_to(200.0, &powers);
        rig.events.join(&mut rig.world, a, "ride", rig.now).unwrap();
        rig.events.join(&mut rig.world, b, "ride", rig.now).unwrap();
        rig.run_to(360.0, &powers);
        let last = rig
            .world
            .riders()
            .filter(|r| r.in_group_ride)
            .min_by(|x, y| x.odometer.total_cmp(&y.odometer))
            .unwrap();
        let last_position = last.position;
        assert_eq!(rig.events.join(&mut rig.world, c, "ride", rig.now), Ok(()));
        let joiner = rig.world.rider(c).unwrap();
        assert!((joiner.position - (last_position - 5.0).rem_euclid(LAP_M)).abs() < 1e-9);
        assert!(joiner.in_group_ride && joiner.turns_locked);
        let view = rig.events.view_for(&rig.world, c, rig.now).unwrap();
        assert!(view.entered);
        assert_eq!(view.entrants.len(), 3);
        rig.run_to(362.0, &powers);
        let gap = rig
            .events
            .view_for(&rig.world, c, rig.now)
            .unwrap()
            .sharing
            .unwrap()
            .gap_s;
        assert!(gap.abs() < 15.0);
    }

    #[test]
    fn disconnect_clears_sharing() {
        let mut rig = Rig::new(vec![ride_def()]);
        let (strong, weak, mid) = (rig.human("Strong", 5.0), rig.human("Weak", 1.8), rig.human("Mid", 3.5));
        let powers = [(strong, 400.0), (weak, 120.0), (mid, 250.0)];
        rig.run_to(200.0, &powers);
        for id in [strong, weak, mid] {
            rig.events.join(&mut rig.world, id, "ride", rig.now).unwrap();
        }
        rig.run_to(301.0, &powers);
        rig.remove_bots();
        let receiving = |rig: &Rig| {
            let view = rig.events.view_for(&rig.world, weak, rig.now);
            view.and_then(|v| v.sharing).is_some_and(|f| f.received_w > 0.0)
        };
        while rig.now < 700.0 && !receiving(&rig) {
            rig.tick(&powers);
        }
        assert!(
            rig.world.rider(strong).unwrap().power_adjust < 0.0,
            "sharing never started"
        );
        rig.events.rider_gone(&mut rig.world, weak);
        rig.world.leave(weak);
        let powers = [(strong, 400.0), (mid, 250.0)];
        rig.tick(&powers);
        assert_eq!(rig.world.rider(strong).unwrap().power_adjust, 0.0);
        assert_eq!(rig.world.rider(mid).unwrap().power_adjust, 0.0);
        let view = rig.events.view_for(&rig.world, strong, rig.now).unwrap();
        assert_eq!(view.entrants.len(), 2);
    }

    #[test]
    fn gaps_use_event_distance() {
        let mut rig = Rig::new(vec![ride_def()]);
        let (a, b) = (rig.human("A", 3.0), rig.human("B", 3.0));
        let powers = [(a, 200.0), (b, 200.0)];
        rig.run_to(200.0, &powers);
        rig.events.join(&mut rig.world, a, "ride", rig.now).unwrap();
        rig.events.join(&mut rig.world, b, "ride", rig.now).unwrap();
        rig.run_to(310.0, &powers);
        // Either side of the start/finish line of the lap: 20 m apart on the road.
        rig.world.place_at(a, LAP_M - 10.0);
        rig.world.place_at(b, 10.0);
        rig.run_to(313.0, &powers);
        for id in [a, b] {
            let flow = rig.events.view_for(&rig.world, id, rig.now).unwrap().sharing.unwrap();
            assert!(flow.gap_s.abs() < 15.0, "{flow:?}");
            assert_eq!((flow.given_w, flow.received_w), (0.0, 0.0));
        }
    }

    #[test]
    fn entrants_cannot_turn() {
        let mut rig = Rig::new(vec![ride_def()]);
        let me = rig.human("Anna", 3.0);
        rig.run_to(200.0, &[(me, 200.0)]);
        // No junctions on this route: a free rider gets "no such turn", an entrant "racing".
        assert_eq!(rig.world.choose_turn(me, None), Err(WorldError::NoSuchTurn));
        rig.events.join(&mut rig.world, me, "ride", rig.now).unwrap();
        assert_eq!(rig.world.choose_turn(me, None), Err(WorldError::Racing));
        rig.events.leave(&mut rig.world, me);
        assert_eq!(rig.world.choose_turn(me, None), Err(WorldError::NoSuchTurn));
        assert!(rig.events.view_for(&rig.world, me, rig.now).is_some_and(|v| !v.entered));
    }

    #[test]
    fn bots_only_event_runs_quietly() {
        let mut rig = Rig::new(vec![race_def()]);
        rig.run_to(301.0, &[]);
        assert_eq!(rig.world.bot_count(), 12);
        while rig.finished().is_none() && rig.now < 1500.0 {
            rig.tick(&[]);
        }
        let Some(EventNotice::Finished { announce, results, .. }) = rig.finished() else {
            panic!("no finish")
        };
        assert!(!announce);
        assert!(results.iter().all(|r| r.is_bot));
    }

    fn late_ride_def(starts_at_s: f64) -> EventDef {
        let mut def = ride_def();
        def.schedule = Schedule::Once {
            starts_at_s,
            lobby_s: 120.0,
            duration_s: 1500.0,
        };
        def
    }

    #[test]
    fn race_in_grace_is_finished_when_a_ride_lobby_opens_and_route_stays_reserved() {
        let mut rig = Rig::new(vec![race_def(), late_ride_def(1000.0)]);
        let me = rig.human("Anna", 3.0);
        rig.run_to(200.0, &[(me, 0.0)]);
        rig.events.join(&mut rig.world, me, "race", rig.now).unwrap();
        rig.run_to(301.0, &[(me, 0.0)]);
        rig.remove_bots();
        rig.run_to(870.0, &[(me, 0.0)]);
        assert!(rig.finished().is_none());
        assert_eq!(rig.world.start_race(1, Some(me)), Err(WorldError::EventScheduled));
        rig.run_to(890.0, &[(me, 0.0)]);
        assert!(
            rig.notices
                .iter()
                .any(|n| matches!(n, EventNotice::Finished { id, .. } if id == "race")),
            "race not finished when the ride lobby opened"
        );
        // Past the race's old grace end the ride's lobby and ride keep the route reserved.
        for until in [1100.0, 1300.0] {
            rig.run_to(until, &[(me, 0.0)]);
            assert_eq!(
                rig.world.start_race(1, Some(me)),
                Err(WorldError::EventScheduled),
                "t={until}"
            );
        }
    }

    #[test]
    fn group_ride_start_stops_a_manual_race() {
        let mut rig = Rig::new(vec![ride_def()]);
        let me = rig.human("Anna", 3.0);
        rig.world.start_race(20, Some(me)).unwrap();
        rig.run_to(200.0, &[(me, 200.0)]);
        assert!(
            rig.world.race(0).running_laps().is_some(),
            "{:?}",
            rig.world.race(0).phase()
        );
        rig.events.join(&mut rig.world, me, "ride", rig.now).unwrap();
        rig.run_to(301.0, &[(me, 200.0)]);
        assert!(
            rig.world.race(0).running_laps().is_none(),
            "{:?}",
            rig.world.race(0).phase()
        );
        assert!(rig.world.rider(me).unwrap().in_group_ride);
    }

    #[test]
    fn off_route_riders_cannot_join() {
        let mut rig = Rig::new(vec![ride_def()]);
        let me = rig.human("Anna", 3.0);
        rig.run_to(200.0, &[(me, 200.0)]);
        rig.world.force_off_route(me);
        assert_eq!(
            rig.events.join(&mut rig.world, me, "ride", rig.now),
            Err(EventError::NotOnRoute)
        );
    }

    #[test]
    fn seated_riders_cannot_join() {
        let mut rig = Rig::new(vec![ride_def()]);
        let me = rig.human("Anna", 3.0);
        rig.world
            .create_vehicle(me, crate::vehicle::VehicleKind::Tandem, false, &|_| false)
            .unwrap();
        rig.run_to(200.0, &[(me, 200.0)]);
        assert_eq!(
            rig.events.join(&mut rig.world, me, "ride", rig.now),
            Err(EventError::InVehicle)
        );
    }

    #[test]
    fn an_event_running_at_boot_waits_for_its_next_slot() {
        let mut rig = Rig::new(vec![race_def()]);
        rig.now = 400.0;
        rig.run_to(401.0, &[]);
        assert!(rig.notices.is_empty(), "{:?}", rig.notices);
        assert_eq!(rig.world.bot_count(), 0);
        let me = rig.human("Anna", 3.0);
        assert_eq!(rig.world.start_race(1, Some(me)), Ok(()), "route was reserved");
    }

    #[test]
    fn a_group_ride_running_at_boot_can_be_joined() {
        let mut rig = Rig::new(vec![ride_def()]);
        rig.now = 400.0;
        rig.run_to(401.0, &[]);
        assert!(rig.notices.is_empty(), "{:?}", rig.notices);
        let infos = rig.events.infos(rig.now);
        assert_eq!(infos[0].phase, Phase::Running);
        let me = rig.human("Anna", 3.0);
        assert_eq!(rig.events.join(&mut rig.world, me, "ride", rig.now), Ok(()));
        rig.run_to(402.0, &[(me, 200.0)]);
        assert!(rig.world.rider(me).unwrap().in_group_ride);
        assert_eq!(rig.events.infos(rig.now)[0].entrants, 1);
        // Leaving and a second join work on the same, already running ride.
        rig.events.leave(&mut rig.world, me);
        assert_eq!(rig.events.join(&mut rig.world, me, "ride", rig.now), Ok(()));
    }

    #[test]
    fn the_occurrence_after_a_boot_mid_run_works() {
        let mut rig = Rig::new(vec![race_def()]);
        rig.now = 400.0;
        rig.run_to(800.0, &[]);
        assert!(matches!(rig.notices.as_slice(), [EventNotice::Lobby { .. }]));
        rig.run_to(901.0, &[]);
        assert!(rig.notices.iter().any(|n| matches!(n, EventNotice::Started { .. })));
    }

    #[test]
    fn a_zero_lobby_event_still_opens_after_boot() {
        let mut def = race_def();
        def.schedule = Schedule::Every {
            every_s: 600.0,
            offset_s: 300.0,
            lobby_s: 0.0,
            duration_s: 300.0,
        };
        let mut rig = Rig::new(vec![def]);
        rig.run_to(301.0, &[]);
        assert!(rig.notices.iter().any(|n| matches!(n, EventNotice::Started { .. })));
    }

    #[test]
    fn infos_show_the_next_occurrence() {
        let rig = Rig::new(vec![race_def()]);
        let infos = rig.events.infos(0.0);
        assert_eq!(infos.len(), 1);
        assert_eq!((infos[0].starts_at_s, infos[0].lobby_opens_at_s), (300.0, 180.0));
        assert_eq!((infos[0].phase, infos[0].entrants), (Phase::Upcoming, 0));
    }

    // --- events riders host themselves (#215) --------------------------------

    /// A rig where a rider hosts `def`, with its lobby from 180 s and its start at 300 s.
    fn hosted(def: EventDef) -> Rig {
        let mut rig = Rig::new(Vec::new());
        rig.tick(&[]);
        rig.events.add_unlisted(def);
        rig
    }

    fn once(def: EventDef) -> EventDef {
        EventDef {
            schedule: ride_def().schedule,
            ..def
        }
    }

    #[test]
    fn an_unlisted_event_shows_only_to_its_entrants() {
        let mut rig = hosted(ride_def());
        let guest = rig.human("Guest", 3.0);
        let onlooker = rig.human("Onlooker", 3.0);
        rig.run_to(200.0, &[]);
        rig.events.join(&mut rig.world, guest, "ride", rig.now).unwrap();
        assert!(rig
            .events
            .view_for(&rig.world, guest, rig.now)
            .is_some_and(|v| v.entered));
        assert_eq!(rig.events.view_for(&rig.world, onlooker, rig.now), None);
        assert!(rig.notices.is_empty(), "{:?}", rig.notices);
    }

    #[test]
    fn an_unlisted_event_is_announced_to_its_entrants_alone() {
        let mut rig = hosted(once(race_def()));
        let guest = rig.human("Guest", 3.0);
        rig.human("Onlooker", 3.0);
        rig.run_to(200.0, &[]);
        rig.events.join(&mut rig.world, guest, "race", rig.now).unwrap();
        rig.run_to(800.0, &[(guest, 300.0)]);
        let audiences: Vec<_> = rig
            .notices
            .iter()
            .filter_map(|n| match n {
                EventNotice::Started { only, .. } | EventNotice::Finished { only, .. } => Some(only.clone()),
                _ => None,
            })
            .collect();
        assert_eq!(audiences, [Some(vec![guest]), Some(vec![guest])]);
    }

    #[test]
    fn an_unlisted_event_nobody_joined_stays_away() {
        let mut rig = hosted(ride_def());
        rig.run_to(301.0, &[]);
        assert!(rig.world.riders().all(|r| !r.is_bot()));
        assert!(rig.notices.is_empty(), "{:?}", rig.notices);
    }

    #[test]
    fn a_late_guest_starts_an_unlisted_group_ride_nobody_was_on() {
        let mut rig = hosted(ride_def());
        rig.run_to(400.0, &[]);
        let guest = rig.human("Guest", 3.0);
        assert_eq!(rig.events.join(&mut rig.world, guest, "ride", rig.now), Ok(()));
        assert!(rig.world.rider(guest).unwrap().in_group_ride);
    }

    #[test]
    fn an_unlisted_race_is_closed_once_its_start_has_passed() {
        let mut rig = hosted(once(race_def()));
        rig.run_to(301.0, &[]);
        let guest = rig.human("Guest", 3.0);
        assert_eq!(
            rig.events.join(&mut rig.world, guest, "race", rig.now),
            Err(EventError::Closed)
        );
    }

    /// `rider` calls a race of 10 km.
    fn call_race(rig: &mut Rig, rider: RiderId) {
        rig.world.start_race(5, Some(rider)).unwrap();
    }

    #[test]
    fn an_unlisted_group_ride_leaves_races_to_the_others() {
        let mut rig = hosted(ride_def());
        let guest = rig.human("Guest", 3.0);
        let onlooker = rig.human("Onlooker", 3.0);
        rig.run_to(200.0, &[]);
        rig.events.join(&mut rig.world, guest, "ride", rig.now).unwrap();
        call_race(&mut rig, onlooker);
        rig.run_to(310.0, &[(guest, 200.0)]);
        assert!(rig.world.race(0).running_laps().is_some(), "the race goes on");
        assert!(rig.world.rider(guest).unwrap().in_group_ride);
        assert!(rig.world.is_entered(onlooker) && !rig.world.is_entered(guest));
    }

    #[test]
    fn a_racer_who_is_in_an_unlisted_group_ride_leaves_the_race_for_it() {
        let mut rig = hosted(ride_def());
        let guest = rig.human("Guest", 3.0);
        rig.run_to(200.0, &[]);
        rig.events.join(&mut rig.world, guest, "ride", rig.now).unwrap();
        call_race(&mut rig, guest);
        rig.run_to(301.0, &[(guest, 200.0)]);
        let rider = rig.world.rider(guest).unwrap();
        assert!(!rig.world.is_entered(guest) && rider.race_start_odometer.is_none());
        let ridden = rig.events.active[0].as_ref().unwrap().entrants[0].distance_m;
        assert!(
            (0.0..50.0).contains(&ridden),
            "distances count from the ride's start: {ridden}"
        );
    }

    #[test]
    fn a_group_ride_does_not_race_on_the_side() {
        let mut rig = hosted(ride_def());
        let guest = rig.human("Guest", 3.0);
        let onlooker = rig.human("Onlooker", 3.0);
        rig.run_to(200.0, &[]);
        rig.events.join(&mut rig.world, guest, "ride", rig.now).unwrap();
        rig.run_to(301.0, &[]);
        assert_eq!(rig.world.start_race(1, Some(guest)), Err(WorldError::InEvent));
        call_race(&mut rig, onlooker);
        assert_eq!(rig.world.join_race(guest), Err(WorldError::InEvent));
        let racers: Vec<_> = rig.world.entrants(0).collect();
        assert_eq!(racers, [onlooker], "its bots stay with the ride");
    }

    #[test]
    fn an_unlisted_race_waits_for_the_race_on_its_route() {
        let mut rig = hosted(once(race_def()));
        let guest = rig.human("Guest", 3.0);
        let onlooker = rig.human("Onlooker", 3.0);
        call_race(&mut rig, onlooker);
        rig.run_to(200.0, &[(onlooker, 30.0)]);
        rig.events.join(&mut rig.world, guest, "race", rig.now).unwrap();
        rig.run_to(320.0, &[(onlooker, 30.0)]);
        assert!(rig.world.is_entered(onlooker) && !rig.world.is_entered(guest));
        assert_eq!(
            rig.events.view_for(&rig.world, guest, rig.now).unwrap().phase,
            Phase::Lobby
        );
        assert_eq!(
            rig.events.infos(rig.now)[0].phase,
            Phase::Lobby,
            "latecomers can still join"
        );
        rig.world.leave_race(onlooker);
        rig.tick(&[]);
        assert!(rig.world.is_entered(guest) && !rig.world.is_entered(onlooker));
        let ends_at_s = rig.events.active[0].as_ref().unwrap().ends_at_s;
        assert!((ends_at_s - 1820.0).abs() < 1.0, "it has its whole time: {ends_at_s}");
    }

    #[test]
    fn an_unlisted_race_does_not_wait_for_a_race_nobody_rides_any_more() {
        let mut rig = hosted(once(race_def()));
        let guest = rig.human("Guest", 3.0);
        let gone = rig.human("Gone", 3.0);
        call_race(&mut rig, gone);
        rig.run_to(200.0, &[]);
        rig.events.join(&mut rig.world, guest, "race", rig.now).unwrap();
        rig.run_to(301.0, &[]);
        assert!(rig.world.is_entered(guest));
    }

    #[test]
    fn an_unlisted_race_starts_in_waves_also_after_a_late_start() {
        let mut rig = hosted(once(race_def()));
        let ids = [3.5, 3.5, 2.8, 2.8].map(|level| rig.human("Guest", level));
        let onlooker = rig.human("Onlooker", 3.0);
        call_race(&mut rig, onlooker);
        rig.run_to(200.0, &[(onlooker, 30.0)]);
        for id in ids {
            rig.events.join(&mut rig.world, id, "race", rig.now).unwrap();
        }
        rig.run_to(320.0, &[(onlooker, 30.0)]);
        rig.world.leave_race(onlooker);
        let power = ids.map(|id| (id, 200.0));
        rig.run_to(330.0, &power);
        assert!(rig.world.rider(ids[0]).unwrap().speed > 3.0);
        assert_eq!(rig.world.rider(ids[2]).unwrap().speed, 0.0);
        rig.run_to(340.0, &power);
        assert!(rig.world.rider(ids[2]).unwrap().speed > 3.0);
    }

    #[test]
    fn an_unlisted_race_is_called_off_if_the_route_never_gets_free() {
        let mut rig = hosted(once(race_def()));
        let guest = rig.human("Guest", 3.0);
        let onlooker = rig.human("Onlooker", 3.0);
        call_race(&mut rig, onlooker);
        rig.run_to(200.0, &[(onlooker, 30.0)]);
        rig.events.join(&mut rig.world, guest, "race", rig.now).unwrap();
        rig.run_to(1801.0, &[(onlooker, 30.0)]);
        assert_eq!(rig.notices, [EventNotice::Cancelled { riders: vec![guest] }]);
        assert!(!rig.world.rider(guest).unwrap().turns_locked);
        assert!(rig.world.is_entered(onlooker));
    }

    #[test]
    fn strangers_hear_that_an_unlisted_race_has_the_route() {
        let mut rig = hosted(once(race_def()));
        let guest = rig.human("Guest", 3.0);
        let onlooker = rig.human("Onlooker", 3.0);
        assert!(!rig.events.has_route_from(&rig.world, onlooker));
        rig.run_to(200.0, &[]);
        rig.events.join(&mut rig.world, guest, "race", rig.now).unwrap();
        assert!(rig.events.has_route_from(&rig.world, onlooker));
        assert!(
            !rig.events.has_route_from(&rig.world, guest),
            "its entrants see the event itself"
        );
    }

    #[test]
    fn an_unlisted_event_is_forgotten_after_its_end() {
        let mut rig = hosted(ride_def());
        rig.run_to(1801.0, &[]);
        let guest = rig.human("Guest", 3.0);
        assert_eq!(
            rig.events.join(&mut rig.world, guest, "ride", rig.now),
            Err(EventError::Unknown)
        );
    }

    #[test]
    fn a_cancelled_event_frees_the_riders_in_its_lobby_and_tells_them() {
        let mut rig = hosted(ride_def());
        let guest = rig.human("Guest", 3.0);
        rig.run_to(200.0, &[]);
        rig.events.join(&mut rig.world, guest, "ride", rig.now).unwrap();
        assert!(rig.events.cancel_unlisted(&mut rig.world, "ride"));
        rig.tick(&[]);
        assert!(!rig.world.rider(guest).unwrap().turns_locked);
        assert_eq!(rig.notices, [EventNotice::Cancelled { riders: vec![guest] }]);
    }

    #[test]
    fn a_running_or_listed_event_cannot_be_cancelled() {
        let mut rig = hosted(ride_def());
        let guest = rig.human("Guest", 3.0);
        rig.run_to(200.0, &[]);
        rig.events.join(&mut rig.world, guest, "ride", rig.now).unwrap();
        rig.run_to(301.0, &[]);
        assert!(!rig.events.cancel_unlisted(&mut rig.world, "ride"));
        let mut rig = Rig::new(vec![ride_def()]);
        assert!(!rig.events.cancel_unlisted(&mut rig.world, "ride"));
    }
}
