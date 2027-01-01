//! Wire protocol between clients and the server (JSON over WebSocket).
//!
//! Every message is a JSON object with a `type` field. See `docs/protocol.md`
//! for the full description. Bump [`PROTOCOL_VERSION`] on breaking changes.

use crate::moderation::ReportReason;
use crate::obn::remote::RemoteRider;
use crate::screens::WatchView;
use crate::studio_mirror::StudioSeat;
use openradlr_sim::category::Category;
use openradlr_sim::events::{EventInfo, EventKind, EventLength, EventNotice, EventResult, EventView, TeamStanding};
use openradlr_sim::physics::RiderPhysics;
use openradlr_sim::race::{RaceEvent, RacePhase, RaceResult};
use openradlr_sim::schedule::Phase;
use openradlr_sim::sharing::Flow;
use openradlr_sim::studio::{Studio, StudioEvent};
use openradlr_sim::vehicle::Vehicle;
use openradlr_sim::vehicle::{shares, VehicleId};
use openradlr_sim::world::VehicleChange;
use openradlr_sim::world::{Controller, Rest, Rider};
use openradlr_sim::{RiderId, RouteIndex, World, WorldEvent};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// 2: one world per map (#14): riders carry their route and road, state is
/// culled to the riders around you.
pub const PROTOCOL_VERSION: u32 = 2;

// ---------------------------------------------------------------------------
// Client -> server
// ---------------------------------------------------------------------------

/// A cast member and a coarse hint for their pace. Never broadcast the history.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct BuddyHint {
    pub name: String,
    pub days_away: Option<u16>,
    #[serde(default)]
    pub recent_load: u16,
}

/// Where the ride left off: the road to sit back on and how far along it.
/// Applied only to a plain join; a vehicle code ignores it.
#[derive(Debug, Clone, PartialEq, Deserialize)]
pub struct ResumePoint {
    pub route_id: String,
    pub distance_m: f64,
}

#[derive(Debug, Clone, PartialEq, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
// `join` is the big one; a message lives only while it is handled, so boxing would buy nothing.
#[allow(clippy::large_enum_variant)]
pub enum ClientMessage {
    Hello {
        protocol_version: u32,
        #[serde(default)]
        client_version: String,
    },
    Join {
        name: String,
        weight_kg: f64,
        /// The rider's public key, base64 SPKI (ADR 0003).
        #[serde(default)]
        public_key: Option<String>,
        /// The rider's signature over `openradlr-join\n<challenge>` with that key, base64
        /// raw `r‖s` (ADR 0032). Without it the key is treated as unverified.
        #[serde(default)]
        signature: Option<String>,
        /// Which world to join (see `/api/info`); the default route if omitted.
        #[serde(default)]
        route_id: Option<String>,
        /// Join a pace partner on this route at the advertised W/kg.
        #[serde(default)]
        pacer_wkg: Option<f64>,
        /// The rider's FTP in watts; the spin studio sets targets from it.
        #[serde(default)]
        ftp_w: Option<f64>,
        /// The rider's riding level in watts; bots are matched to it.
        #[serde(default)]
        level_w: Option<f64>,
        /// Cosmetic cycling tan (#92). Older clients send nothing.
        #[serde(default)]
        tan: Option<u8>,
        /// What the power comes from; older clients send nothing (a trainer).
        #[serde(default)]
        device: DeviceKind,
        /// Board this vehicle on joining (the server picks the world from it).
        #[serde(default)]
        vehicle_code: Option<String>,
        /// The code of an invite link: start beside the rider who made it, if they still ride here.
        #[serde(default)]
        invite_code: Option<String>,
        /// A token an earlier `joined` gave out; reattach that rider if the
        /// server still holds it.
        #[serde(default)]
        resume_token: Option<String>,
        /// Where the ride left off; the server places the rider there.
        #[serde(default)]
        resume: Option<ResumePoint>,
        /// The second-screen key of this tablet: the ride is relayed to the
        /// screens watching it.
        #[serde(default)]
        screen_key: Option<String>,
        /// Whether OpenBikeNet may receive this rider's power and cadence.
        #[serde(default = "default_true")]
        share_effort: bool,
        /// Optional extras the client wants; `"studio_riders"` shows the spin studio's riders
        /// on the road, `"walkers"` the people on foot, and `"ferry"` lets the rider take the
        /// ferry (#337). Unknown entries are ignored.
        #[serde(default)]
        features: Vec<String>,
        buddy: Option<BuddyHint>,
    },
    Telemetry {
        power: f64,
        #[serde(default)]
        cadence: Option<f64>,
    },
    Input {
        action: InputAction,
    },
    StartRace {
        laps: u32,
    },
    /// Enter the race whose countdown is running.
    JoinRace,
    /// Withdraw from the announced or running race.
    LeaveRace,
    /// Enter the scheduled event whose lobby is open.
    JoinEvent {
        event_id: String,
        team: Option<String>,
        /// Racing up: a stronger category (`A` to `D`) than the rider's own.
        category: Option<String>,
    },
    /// Withdraw from the scheduled event.
    LeaveEvent,
    /// The road to take at the next junction (#15); `null` or no `edge`:
    /// the default (stay on the route, straight on off it).
    Turn {
        #[serde(default)]
        edge: Option<String>,
    },
    Chat {
        text: String,
    },
    /// A friendly "nice ride" for one other rider (#260); no reply.
    Cheer {
        rider_id: RiderId,
    },
    /// Reports another rider to the operator: an offensive name, abusive chat or
    /// anything else. Logged with that rider's last chat lines; no reply.
    Report {
        rider_id: RiderId,
        reason: ReportReason,
    },
    /// Reports somebody on foot, as `report` does a rider; their ids are counted apart from the riders'.
    ReportWalker {
        walker_id: u64,
        reason: ReportReason,
    },
    /// Start a shared vehicle with the sender as captain. A tandem ignores
    /// `seats`; a beer bike takes 5, 7 or 9.
    CreateVehicle {
        kind: String,
        #[serde(default)]
        seats: u8,
        /// Seat bots fill the empty seats.
        #[serde(default = "default_true")]
        bots: bool,
    },
    /// Asks for the code of my invite link (answered with `invite`). `blocked` replaces the
    /// names it is refused to.
    Invite {
        #[serde(default)]
        blocked: Vec<String>,
    },
    BoardVehicle {
        code: String,
    },
    LeaveVehicle,
    /// Pause (#89): the rider brakes to a stop and pulls over. Refused with
    /// `pause_rejected` in a race, an event or a vehicle. `rest` (#335): the rest
    /// spot to take the break at; without one a rider who rests there gets up.
    Pause {
        #[serde(default)]
        rest: Option<String>,
    },
    /// Ride on after a pause.
    Resume,
    /// The exercise a `workout` rider does now (#77); `null` or none is rest.
    /// The session checks the id.
    Workout {
        #[serde(default)]
        exercise: Option<String>,
        /// Which side a sided pose is held on (`right` or `left`); the session checks it.
        #[serde(default)]
        side: Option<String>,
    },
    /// The rider's look code (#25); the session checks its form, the server passes it on unread.
    Look {
        look: String,
    },
    /// Join a world on foot, as a walker, instead of `join`. The server only
    /// relays the position the client reports with `roam`.
    RoamJoin {
        name: String,
        route_id: String,
        #[serde(default)]
        look: Option<String>,
    },
    /// A walker's position: finite numbers within [`ROAM_LIMIT`], `mode` 1-16 of `[a-z_]`.
    Roam {
        x: f64,
        y: f64,
        z: f64,
        yaw: f64,
        mode: String,
        speed: f64,
    },
    /// Offer a pairing code for the second screen `key`, named `name`.
    PairOffer {
        key: String,
        name: String,
    },
    /// Claim a pairing code from a second screen.
    PairClaim {
        code: String,
    },
    /// Watch the screen `key` ride (no seat is taken).
    Watch {
        key: String,
        #[serde(default)]
        view: WatchView,
    },
    /// Opaque display data for the paired screens.
    Display {
        data: serde_json::Value,
    },
    /// Answer to an `afk_warning`: the rider is still there.
    Stay,
    /// Leave the game now; the server removes the rider and closes the
    /// connection.
    Leave,
}

fn default_true() -> bool {
    true
}

/// What a rider's power comes from, as the client declares it. Shown to
/// others (phone paddlers get a badge); the server can't check it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum DeviceKind {
    #[default]
    Trainer,
    /// The simulated trainer: power from the keyboard.
    Sim,
    /// Phone paddles: power from tapping left and right.
    Paddle,
    /// Power estimated locally from a heart-rate strap.
    Hr,
    /// No bike: a bodyweight workout at the start café (#77).
    Workout,
}

impl DeviceKind {
    pub fn is_trainer(&self) -> bool {
        *self == DeviceKind::Trainer
    }
}

/// What a workout rider is doing, shown to others so their avatar can do it (#77).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Exercise {
    Squats,
    Situps,
    Pushups,
    JumpingJacks,
    Plank,
    Burpees,
    SunSalutation,
    ForwardFold,
    DownwardDog,
    Cobra,
    ChildPose,
    LowLunge,
    Pigeon,
}

impl Exercise {
    /// Whether the pose is held on one side, then the other.
    pub fn sided(self) -> bool {
        matches!(self, Exercise::LowLunge | Exercise::Pigeon)
    }

    /// The exercise with this wire id.
    pub fn from_id(id: &str) -> Option<Exercise> {
        serde_json::from_value(serde_json::Value::String(id.to_owned())).ok()
    }
}

/// Which side of a sided pose a rider holds; the view mirrors the left one.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Side {
    Right,
    Left,
}

impl Side {
    /// The side with this wire id.
    pub fn from_id(id: &str) -> Option<Side> {
        serde_json::from_value(serde_json::Value::String(id.to_owned())).ok()
    }
}

/// What others are told about a rider besides the sim's state.
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct RiderTags {
    pub device: DeviceKind,
    pub exercise: Option<Exercise>,
    pub side: Option<Side>,
    /// The rider's look code (#25), passed on unread.
    pub look: Option<String>,
    pub tan: Option<u8>,
}

/// The largest coordinate (m) a walker may report.
pub const ROAM_LIMIT: f64 = 20000.0;
/// The fastest speed (m/s) a walker is shown at.
pub const ROAM_MAX_SPEED: f64 = 30.0;

/// Whether `mode` is a walker mode: 1-16 characters of `[a-z_]`.
pub fn valid_roam_mode(mode: &str) -> bool {
    (1..=16).contains(&mode.len()) && mode.bytes().all(|b| b.is_ascii_lowercase() || b == b'_')
}

/// One walker as the others see them.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct WalkerWire {
    pub id: u64,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub look: Option<String>,
    pub x: f64,
    pub y: f64,
    pub z: f64,
    pub yaw: f64,
    pub mode: String,
    pub speed: f64,
}

/// Longest rider look code (#25) the server passes on.
pub const LOOK_MAX_LEN: usize = 48;

/// Whether this can be the id of a rest spot (#335). Which ones there are is up to the clients.
pub fn valid_rest_spot(spot: &str) -> bool {
    (1..=24).contains(&spot.len())
        && spot
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

/// Whether `look` is a look code the server passes on: 1–48 characters of `[0-9a-z]`.
pub fn valid_look(look: &str) -> bool {
    (1..=LOOK_MAX_LEN).contains(&look.len()) && look.bytes().all(|b| b.is_ascii_digit() || b.is_ascii_lowercase())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum InputAction {
    LaneLeft,
    LaneRight,
}

impl ClientMessage {
    pub fn parse(json: &str) -> Result<Self, serde_json::Error> {
        serde_json::from_str(json)
    }
}

// ---------------------------------------------------------------------------
// Server -> client
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerMessage {
    Welcome {
        protocol_version: u32,
        server_name: String,
        server_version: String,
        auth_mode: String,
        route_id: String,
        /// Seconds a rider lingers after their socket dies before being
        /// removed; `0` removes at once.
        grace_s: f64,
        /// Random per connection: what `join` signs to prove its `public_key` (ADR 0032).
        challenge: String,
    },
    /// The rider has sent 0 W for a long time. Answer with `stay` (if
    /// `can_stay`) or the ride ends in `leave_in_s` seconds with `afk_timeout`.
    AfkWarning {
        leave_in_s: u32,
        can_stay: bool,
    },
    Joined {
        rider_id: RiderId,
        /// Send it in a later `join` to come back as the same rider (#73).
        resume_token: String,
        /// What the server rides you with on a solo bike, for the client's
        /// virtual shifting (#22).
        physics: PhysicsWire,
        /// The rider an `invite_code` put you next to; absent if it wasn't used.
        #[serde(skip_serializing_if = "Option::is_none")]
        beside: Option<RiderId>,
    },
    /// A walker joined; `walker_id` is the id in other walkers' lists.
    Roaming {
        walker_id: u64,
    },
    /// The walkers of your world besides you, about 10 times a second.
    Walkers {
        walkers: Vec<WalkerWire>,
    },
    /// The code for your invite link; it works while you ride.
    Invite {
        code: String,
    },
    /// The riders around you (and everyone in your route's race), and your
    /// route's race.
    State {
        tick: u64,
        riders: Vec<RiderState>,
        race: RaceState,
        /// Everybody on your route, also those too far away to be in `riders`.
        route_riders: RouteRiders,
        /// The scheduled event of your route, while its lobby is open or it runs.
        #[serde(skip_serializing_if = "Option::is_none")]
        event: Option<Box<EventState>>,
        /// The viewer's own vehicle, while they sit in one.
        #[serde(skip_serializing_if = "Option::is_none")]
        vehicle: Option<VehicleState>,
        /// Seconds into the ferries' round (#337); left out on a map without any.
        #[serde(skip_serializing_if = "Option::is_none")]
        ferry: Option<f64>,
    },
    /// The spin studio's counterpart of `State`, for the rider's room only.
    StudioState {
        tick: u64,
        /// The rider's room (0-based) and how many rooms ride this class.
        room: usize,
        rooms: usize,
        class: ClassState,
        riders: Vec<SeatState>,
        /// What the room's windows show: riders on the road outside and in the other rooms.
        #[serde(skip_serializing_if = "Vec::is_empty")]
        road_riders: Vec<RiderState>,
    },
    Resistance {
        grade_percent: f64,
    },
    Event {
        event: GameEvent,
    },
    Chat {
        rider_id: RiderId,
        name: String,
        text: String,
    },
    /// Another rider (#260) or somebody on foot cheers for the receiver; one of the two ids says who.
    Cheer {
        #[serde(skip_serializing_if = "Option::is_none")]
        rider_id: Option<RiderId>,
        #[serde(skip_serializing_if = "Option::is_none")]
        walker_id: Option<u64>,
        name: String,
    },
    Error {
        code: String,
        message: String,
    },
    /// A second screen's pairing code, and how long it stays valid.
    PairCode {
        code: String,
        expires_in_s: f64,
    },
    /// The screen this connection is paired with (its key and name).
    Paired {
        key: String,
        name: String,
    },
    /// The offering connection's code was claimed by a second screen.
    PairClaimed,
    /// Whether a watched screen's tablet is riding, and its name.
    WatchStatus {
        live: bool,
        name: String,
    },
    /// Opaque display data the tablet sends for paired screens.
    Display {
        data: serde_json::Value,
    },
}

impl ServerMessage {
    pub fn error(code: &str, message: impl Into<String>) -> Self {
        ServerMessage::Error {
            code: code.to_owned(),
            message: message.into(),
        }
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string(self).expect("server messages always serialise")
    }
}

/// The viewer's vehicle with every seat (`None`: empty seat).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct VehicleState {
    pub id: VehicleId,
    pub code: String,
    pub kind: &'static str,
    pub captain: RiderId,
    pub bots: bool,
    pub seats: Vec<Option<VehicleSeatState>>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct VehicleSeatState {
    pub rider_id: RiderId,
    pub name: String,
    pub is_bot: bool,
    pub power: f64,
    /// Share of the vehicle's total power, rounded to 0.01.
    pub share: f64,
}

/// Where a rider takes a break (#335).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct RestJson {
    pub spot: String,
    pub seat: u8,
}

/// A rider on the ferry (#337).
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FerryJson {
    /// Their place on the pier and on deck, counted from 0.
    pub place: u8,
    /// The boat they are on; left out on a pier.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub boat: Option<u8>,
    /// Landed, and not ridden off yet.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub ashore: bool,
}

/// Where a rider sits, on the rider's own state.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SeatRef {
    pub id: VehicleId,
    pub kind: &'static str,
    pub seat: usize,
    pub seats: usize,
    /// True for the vehicle's current captain, who is not always seat 0.
    pub captain: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct RouteRiders {
    pub humans: usize,
    pub bots: usize,
    /// Riders of other apps on the shared route (OpenBikeNet); left out when none.
    #[serde(skip_serializing_if = "is_zero")]
    pub remote: usize,
}

fn is_zero(n: &usize) -> bool {
    *n == 0
}

/// The scheduled event of the viewer's route (lobby or running).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct EventState {
    pub id: String,
    pub name: String,
    /// `race`, `group_ride` or `ttt`.
    pub kind: String,
    /// `lobby` or `running`.
    pub phase: String,
    /// Seconds until the start; negative once running.
    pub starts_in_s: f64,
    pub laps: Option<u32>,
    pub distance_m: Option<f64>,
    pub entrants: Vec<EntrantState>,
    /// Whether the viewer is entered.
    pub entered: bool,
    pub sharing: Option<SharingState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nth: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub team: Option<TeamState>,
    /// The waves of a race, strongest first; left out for other events.
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub waves: Vec<WaveState>,
    /// The viewer's wave in a race (`A` to `D`); before they enter, their level's category.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub category: Option<&'static str>,
}

/// One start of a race.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct WaveState {
    pub category: &'static str,
    /// Humans in it.
    pub riders: usize,
    /// Seconds until it starts; negative once it rides.
    pub starts_in_s: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TeamState {
    pub code: String,
    pub riders: Vec<RiderId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pull: Option<RiderId>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gap_m: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time_s: Option<f64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub place: Option<usize>,
}

impl From<TeamStanding> for TeamState {
    fn from(t: TeamStanding) -> Self {
        Self {
            code: t.code,
            riders: t.riders,
            pull: t.pull,
            gap_m: t.gap_m.map(round1),
            time_s: t.time_s.map(round2),
            place: t.place,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct EntrantState {
    pub rider_id: RiderId,
    pub name: String,
}

/// Power given and received in a group ride (watts, whole numbers).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SharingState {
    pub gap_s: f64,
    pub given_w: f64,
    pub to: Vec<String>,
    pub received_w: f64,
    pub from: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct EventResultState {
    pub rider_id: RiderId,
    pub name: String,
    pub is_bot: bool,
    /// The race's wave; `place` and `time_s` count within it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub category: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub place: Option<usize>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub time_s: Option<f64>,
    pub distance_m: f64,
    pub avg_wkg: f64,
    pub given_kj: f64,
    pub received_kj: f64,
}

/// A scheduled event in `/api/info`.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct EventInfoWire {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub route_id: String,
    pub lobby_opens_at_s: f64,
    pub starts_at_s: f64,
    /// `upcoming`, `lobby` or `running`.
    pub phase: String,
    pub entrants: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nth: Option<usize>,
}

/// A rider's physics numbers on the wire; `mass_kg` is rider plus bike.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct PhysicsWire {
    pub mass_kg: f64,
    pub cda_m2: f64,
    pub crr: f64,
    pub air_density: f64,
}

impl From<RiderPhysics> for PhysicsWire {
    fn from(p: RiderPhysics) -> Self {
        Self {
            mass_kg: p.mass_kg,
            cda_m2: p.cda_m2,
            crr: p.crr,
            air_density: p.air_density,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RiderState {
    pub id: RiderId,
    pub name: String,
    pub is_bot: bool,
    /// Visible only to the rider who picked this bot.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub is_buddy: bool,
    /// The id of the route the rider rides; `None` off every route (#15).
    pub route: Option<String>,
    /// Position on the lap of the rider's route in metres (off-route: metres
    /// since leaving it).
    pub distance: f64,
    /// The road under the rider, where the route lies on a road network.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub road: Option<RoadState>,
    /// Current lap in a race (1-based), `None` outside a race.
    pub lap: Option<u32>,
    /// The wave the rider races in (`A` to `D`); left out outside a race with waves.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub category: Option<&'static str>,
    /// Continuous lane position, 0 = leftmost lane.
    pub lane: f64,
    /// Speed in m/s.
    pub speed: f64,
    pub power: f64,
    /// Left out for trainers (and bots).
    #[serde(skip_serializing_if = "DeviceKind::is_trainer")]
    pub device: DeviceKind,
    /// The vehicle the rider sits in.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub vehicle: Option<SeatRef>,
    /// Pedalling rate of a seated rider, so each seat turns at its own pace.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cadence: Option<f64>,
    /// Pulled over for a pause (#89); left out otherwise.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub parked: bool,
    /// The rest spot of the break and the seat there (#335); left out otherwise.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rest: Option<RestJson>,
    /// On the ferry (#337), from waiting on the pier until riding off; left out otherwise.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub ferry: Option<FerryJson>,
    /// The exercise a workout rider does now (#77); left out at rest.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub exercise: Option<Exercise>,
    /// The app a rider from another app rides with (OpenBikeNet); left out for our own.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub app: Option<String>,
    /// The side of a sided pose; left out for any other.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub side: Option<Side>,
    /// Opaque drafting group during a team time trial.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub draft_team: Option<RiderId>,
    /// A bot's team (its kit colour); left out for humans.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub team: Option<&'static str>,
    /// A bot's riding type; left out for humans.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub style: Option<&'static str>,
    /// What a bot is doing (`pull`, `attack`, `answer`, `sprint`); left out while it just rides.
    #[serde(rename = "move", skip_serializing_if = "Option::is_none")]
    pub bot_move: Option<&'static str>,
    /// Where in the spin studio the rider sits, for studio riders shown on the road.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub studio: Option<StudioPlace>,
    /// The rider's look code (#25); left out when they chose none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub look: Option<String>,
    /// The rider's cycling tan (#92), absent at the base skin tone.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tan: Option<u8>,
}

/// A room and bike of the spin studio.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct StudioPlace {
    pub room: usize,
    pub seat: usize,
}

impl RiderState {
    /// A rider of another app on the shared route `route_id`, spread over `lanes` by id.
    pub fn remote(r: &RemoteRider, route_id: &str, lanes: u8) -> RiderState {
        RiderState {
            id: r.id,
            name: r.name.clone(),
            is_bot: false,
            route: Some(route_id.to_owned()),
            distance: round2(r.distance),
            road: None,
            lap: None,
            category: None,
            lane: f64::from(r.id % u32::from(lanes.max(1))),
            speed: round2(r.speed),
            power: r.power.round(),
            device: DeviceKind::Trainer,
            vehicle: None,
            cadence: r.cadence.map(f64::round),
            parked: false,
            rest: None,
            ferry: None,
            exercise: None,
            app: Some(r.app.clone()),
            side: None,
            draft_team: None,
            team: None,
            style: None,
            is_buddy: false,
            bot_move: None,
            studio: None,
            look: None,
            tan: None,
        }
    }

    /// A rider on a studio bike, as the road shows them: on no route, at rest.
    pub fn studio_seat(s: &StudioSeat) -> RiderState {
        RiderState {
            id: s.id,
            name: s.name.clone(),
            is_bot: s.is_bot,
            route: None,
            distance: 0.0,
            road: None,
            lap: None,
            category: None,
            lane: 0.0,
            speed: 0.0,
            power: s.power.round(),
            device: DeviceKind::Trainer,
            vehicle: None,
            cadence: s.cadence.map(f64::round),
            parked: false,
            rest: None,
            ferry: None,
            exercise: None,
            app: None,
            side: None,
            draft_team: None,
            team: None,
            style: None,
            is_buddy: false,
            bot_move: None,
            studio: Some(StudioPlace {
                room: s.room,
                seat: s.seat,
            }),
            look: s.look.clone(),
            tan: s.tan,
        }
    }
}

/// A position on the road network (ADR 0010): the road, the riding
/// direction (1 along its points, -1 back) and metres along it from where
/// the rider entered it.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RoadState {
    pub edge: String,
    pub dir: i8,
    pub offset: f64,
    /// Metres ridden since joining, only on the viewer's own road.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub odometer: Option<f64>,
    /// The road the rider takes at the next junction.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next: Option<NextRoad>,
    /// The id of the route that the viewer's way leads back to, while they cross a gap in it by ferry or go
    /// round by road; only on their own road.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bound: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct NextRoad {
    pub edge: String,
    pub dir: i8,
}

/// The class of the current slot (see `/api/studio` for its segments).
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ClassState {
    pub id: String,
    pub name: String,
    /// Unix time in seconds when the class starts.
    pub starts_at_s: f64,
    /// Seconds since the class started; negative during the lobby.
    pub elapsed_s: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct SeatState {
    pub id: RiderId,
    pub name: String,
    pub is_bot: bool,
    /// 0–7 front row, 8–15 back row.
    pub seat: usize,
    pub power: f64,
    pub cadence: Option<f64>,
    /// Flat-road speed in m/s and distance in metres, for the ride record.
    pub speed: f64,
    pub distance: f64,
    /// Share of the class ridden within 10 % of the target, in percent.
    pub on_target_pct: Option<f64>,
    /// Work during the class in kJ.
    pub class_kj: f64,
    /// The rider's look code (#25); left out when they chose none.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub look: Option<String>,
    /// The rider's cycling tan (#92), absent at the base skin tone.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub tan: Option<u8>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "phase", rename_all = "snake_case")]
pub enum RaceState {
    Idle,
    Countdown {
        laps: u32,
        remaining_s: f64,
        /// Riders entered so far (more may join until the start).
        entrants: Vec<RiderId>,
    },
    Running {
        laps: u32,
        elapsed_s: f64,
        results: Vec<RaceResultState>,
    },
    Finished {
        laps: u32,
        results: Vec<RaceResultState>,
    },
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RaceResultState {
    pub rider_id: RiderId,
    pub name: String,
    pub is_bot: bool,
    /// The rider's wave; `time_s` counts from its start.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub category: Option<&'static str>,
    pub time_s: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum GameEvent {
    RiderJoined {
        rider_id: RiderId,
        name: String,
        is_bot: bool,
    },
    RiderLeft {
        rider_id: RiderId,
        name: String,
    },
    RaceCountdown {
        laps: u32,
        seconds: f64,
    },
    RaceStarted {
        laps: u32,
    },
    RiderFinished {
        rider_id: RiderId,
        name: String,
        is_bot: bool,
        /// The rider's wave; `position` and `time_s` count within it.
        #[serde(skip_serializing_if = "Option::is_none")]
        category: Option<&'static str>,
        position: usize,
        time_s: f64,
    },
    RaceFinished,
    EventLobby {
        event_id: String,
        name: String,
        event_kind: String,
        starts_in_s: f64,
    },
    EventStarted {
        event_id: String,
        event_kind: String,
    },
    EventFinished {
        event_id: String,
        event_kind: String,
        results: Vec<EventResultState>,
        #[serde(skip_serializing_if = "Vec::is_empty")]
        teams: Vec<TeamState>,
    },
    VehicleBoarded {
        vehicle_id: VehicleId,
        rider_id: RiderId,
        name: String,
    },
    VehicleLeft {
        vehicle_id: VehicleId,
        rider_id: RiderId,
        name: String,
    },
    CaptainChanged {
        vehicle_id: VehicleId,
        rider_id: RiderId,
        name: String,
    },
}

// ---------------------------------------------------------------------------
// Mapping from the simulation
// ---------------------------------------------------------------------------

fn round2(x: f64) -> f64 {
    (x * 100.0).round() / 100.0
}

fn round1(x: f64) -> f64 {
    (x * 10.0).round() / 10.0
}

fn kind_str(kind: EventKind) -> String {
    match kind {
        EventKind::Race => "race",
        EventKind::TeamTimeTrial { .. } => "ttt",
        EventKind::GroupRide => "group_ride",
    }
    .to_owned()
}

fn scoring_rider(kind: EventKind) -> Option<usize> {
    match kind {
        EventKind::TeamTimeTrial { nth } => Some(nth),
        _ => None,
    }
}

fn phase_str(phase: Phase) -> String {
    match phase {
        Phase::Upcoming => "upcoming",
        Phase::Lobby => "lobby",
        Phase::Running => "running",
    }
    .to_owned()
}

fn event_results(results: &[EventResult]) -> Vec<EventResultState> {
    results
        .iter()
        .map(|r| EventResultState {
            rider_id: r.rider_id,
            name: r.name.clone(),
            is_bot: r.is_bot,
            category: r.category.map(Category::letter),
            place: r.place,
            time_s: r.time_s.map(round2),
            distance_m: r.distance_m.round(),
            avg_wkg: round1(r.avg_wkg),
            given_kj: round1(r.given_kj),
            received_kj: round1(r.received_kj),
        })
        .collect()
}

/// The wire form of an event as `viewer` sees it; `world` names the sharing partners.
pub fn event_state(world: &World, view: EventView) -> EventState {
    let names = |riders: &[(RiderId, f64)]| -> Vec<String> {
        riders
            .iter()
            .filter_map(|(id, _)| world.rider(*id).map(|r| r.name.clone()))
            .collect()
    };
    let (laps, distance_m) = match view.length {
        EventLength::Laps(laps) => (Some(laps), None),
        EventLength::Distance(m) => (None, Some(m)),
    };
    EventState {
        id: view.id,
        name: view.name,
        kind: kind_str(view.kind),
        nth: scoring_rider(view.kind),
        team: view.team.map(TeamState::from),
        phase: phase_str(view.phase),
        starts_in_s: round2(view.starts_in_s),
        laps,
        distance_m,
        entrants: view
            .entrants
            .into_iter()
            .map(|(rider_id, name)| EntrantState { rider_id, name })
            .collect(),
        entered: view.entered,
        waves: view
            .waves
            .into_iter()
            .map(|w| WaveState {
                category: w.category.letter(),
                riders: w.riders,
                starts_in_s: round2(w.starts_in_s),
            })
            .collect(),
        category: view.category.map(Category::letter),
        sharing: view.sharing.map(|flow: Flow| SharingState {
            gap_s: round1(flow.gap_s),
            given_w: flow.given_w.round(),
            to: names(&flow.to),
            received_w: flow.received_w.round(),
            from: names(&flow.from),
        }),
    }
}

pub fn event_info(world_route_ids: &[String], info: EventInfo) -> EventInfoWire {
    EventInfoWire {
        id: info.id,
        name: info.name,
        kind: kind_str(info.kind),
        nth: scoring_rider(info.kind),
        route_id: world_route_ids.get(info.route).cloned().unwrap_or_default(),
        lobby_opens_at_s: info.lobby_opens_at_s,
        starts_at_s: info.starts_at_s,
        phase: phase_str(info.phase),
        entrants: info.entrants,
    }
}

/// A scheduled-event notice and the route whose riders it concerns; `None`
/// for a quiet finish (nobody to announce it to).
pub fn event_notice_message(notice: EventNotice) -> Option<(RouteIndex, ServerMessage)> {
    let (route, event) = match notice {
        EventNotice::Lobby {
            route,
            id,
            name,
            kind,
            starts_in_s,
        } => (
            route,
            GameEvent::EventLobby {
                event_id: id,
                name,
                event_kind: kind_str(kind),
                starts_in_s: round2(starts_in_s),
            },
        ),
        EventNotice::Started { route, id, kind } => (
            route,
            GameEvent::EventStarted {
                event_id: id,
                event_kind: kind_str(kind),
            },
        ),
        EventNotice::Finished {
            route,
            id,
            kind,
            results,
            teams,
            announce,
        } => {
            if !announce {
                return None;
            }
            (
                route,
                GameEvent::EventFinished {
                    event_id: id,
                    event_kind: kind_str(kind),
                    results: event_results(&results),
                    teams: teams.into_iter().map(TeamState::from).collect(),
                },
            )
        }
    };
    Some((route, ServerMessage::Event { event }))
}

fn results(results: &[RaceResult]) -> Vec<RaceResultState> {
    results
        .iter()
        .map(|r| RaceResultState {
            rider_id: r.rider_id,
            name: r.name.clone(),
            is_bot: r.is_bot,
            category: r.category.map(Category::letter),
            time_s: round2(r.time_s),
        })
        .collect()
}

/// The race of route `route`.
pub fn race_state(world: &World, route: RouteIndex) -> RaceState {
    let race = world.race(route);
    match *race.phase() {
        RacePhase::Idle => RaceState::Idle,
        RacePhase::Countdown { laps, remaining_s } => RaceState::Countdown {
            laps,
            remaining_s: round2(remaining_s.max(0.0)),
            entrants: world.entrants(route).collect(),
        },
        RacePhase::Running { laps, elapsed_s } => RaceState::Running {
            laps,
            elapsed_s: round2(elapsed_s),
            results: results(race.results()),
        },
        RacePhase::Finished { laps } => RaceState::Finished {
            laps,
            results: results(race.results()),
        },
    }
}

fn rider_state(world: &World, r: &Rider, tags: RiderTags, viewer: Option<RiderId>) -> RiderState {
    let route = world.route(r.route);
    let lap = match (world.race(r.route).running_laps(), r.race_distance()) {
        (Some(laps), Some(done)) => Some(((done / route.length()).floor() as u32 + 1).min(laps)),
        _ => None,
    };
    let seat = world.vehicle_of(r.id).and_then(|v| {
        let seat = v.seats.iter().position(|s| *s == Some(r.id))?;
        Some((v, seat))
    });
    let bot = match &r.controller {
        Controller::Bot(brain) => Some(brain),
        Controller::Human { .. } => None,
    };
    // At sea there is no road under them.
    let at_sea = r.ferry.is_some_and(|ferry| ferry.boat.is_some());
    // On the viewer's route if they share the road, else on its own.
    let seen = world.seen_on(viewer.and_then(|id| world.rider(id)).unwrap_or(r), r);
    RiderState {
        id: r.id,
        name: r.name.clone(),
        is_bot: r.is_bot(),
        is_buddy: viewer.is_some_and(|id| world.buddy_owner(r.id) == Some(id)),
        route: seen.map(|(route, _)| world.route(route).id().to_owned()),
        distance: round2(seen.map_or(r.position, |(_, place)| place)),
        road: world.road_of(r).filter(|_| !at_sea).map(|road| RoadState {
            edge: road.edge.to_owned(),
            dir: road.dir,
            offset: round2(road.offset),
            odometer: (viewer == Some(r.id)).then(|| round2(r.odometer)),
            next: world.next_road_of(r).map(|(edge, dir)| NextRoad {
                edge: edge.to_owned(),
                dir,
            }),
            bound: (viewer == Some(r.id))
                .then(|| world.bound_for(r).map(str::to_owned))
                .flatten(),
        }),
        lap,
        category: r.race_wave.map(|w| w.category.letter()),
        lane: round2(r.lane),
        speed: round2(r.speed),
        power: r.power.round(),
        device: tags.device,
        vehicle: seat.map(|(vehicle, seat)| SeatRef {
            id: vehicle.id,
            kind: vehicle.kind.wire_name(),
            seat,
            seats: vehicle.seats.len(),
            captain: vehicle.captain == r.id,
        }),
        // The sim tracks a cadence per rider; fall back to a plausible one.
        cadence: seat.map(|_| r.cadence.unwrap_or(if r.power > 0.0 { 85.0 } else { 0.0 }).round()),
        parked: r.parked,
        rest: r.rest.clone().map(|Rest { spot, seat }| RestJson { spot, seat }),
        ferry: r.ferry.map(|ferry| FerryJson {
            place: ferry.place,
            boat: ferry.boat,
            ashore: ferry.ashore,
        }),
        exercise: tags.exercise,
        app: None,
        side: tags.side,
        draft_team: r.draft_team,
        team: bot.map(|b| b.profile().team.id()),
        style: bot.map(|b| b.profile().style.id()),
        bot_move: bot.and_then(|b| b.current_move().id()),
        studio: None,
        look: tags.look,
        tan: tags.tan,
    }
}

/// Humans before bots, then nearest to `at` first.
fn sort_nearest(world: &World, riders: &mut [&Rider], at: (f64, f64)) {
    let distance = |r: &Rider| {
        let (rx, ry) = world.rider_xy(r);
        (rx - at.0).hypot(ry - at.1)
    };
    riders.sort_by(|a, b| a.is_bot().cmp(&b.is_bot()).then(distance(a).total_cmp(&distance(b))));
}

/// The `max` riders nearest to the world position `at`, humans before bots.
pub fn nearest_riders(
    world: &World,
    at: (f64, f64),
    max: usize,
    tags_of: &dyn Fn(RiderId) -> RiderTags,
) -> Vec<RiderState> {
    let mut riders: Vec<&Rider> = world.riders().collect();
    sort_nearest(world, &mut riders, at);
    riders
        .into_iter()
        .take(max)
        .map(|r| rider_state(world, r, tags_of(r.id), None))
        .collect()
}

/// State as `viewer` sees it: at most `max_visible` riders, whatever their
/// route or distance. The viewer, their vehicle's seats and everyone in the
/// race of their route are always in; the rest fill up with humans (nearest
/// first) and then bots (nearest first). Nothing for an unknown viewer.
/// `tags_of` tells what each rider rides with and which exercise they do.
pub fn state_message(
    world: &World,
    tick: u64,
    viewer: RiderId,
    max_visible: usize,
    event: Option<Box<EventState>>,
    tags_of: &dyn Fn(RiderId) -> RiderTags,
) -> Option<ServerMessage> {
    let me = world.rider(viewer)?;
    let (x, y) = world.rider_xy(me);
    let own_vehicle = world.vehicle_of(viewer);
    let (mut always, mut others): (Vec<_>, Vec<_>) = world.riders().partition(|r| {
        r.id == viewer
            || own_vehicle.is_some_and(|v| v.seats.contains(&Some(r.id)))
            || (r.route == me.route && world.is_entered(r.id))
    });
    sort_nearest(world, &mut others, (x, y));
    others.truncate(max_visible.saturating_sub(always.len()));
    always.extend(others);
    let riders = always
        .into_iter()
        .map(|r| rider_state(world, r, tags_of(r.id), Some(viewer)))
        .collect();
    let (humans, bots) = world.count_on(me.route);
    Some(ServerMessage::State {
        tick,
        riders,
        race: race_state(world, me.route),
        route_riders: RouteRiders {
            humans,
            bots,
            remote: 0,
        },
        event,
        vehicle: own_vehicle.map(|v| vehicle_state(world, v)),
        ferry: world.ferry_time().map(round1),
    })
}

/// State as a walker sees the world of `route`: its riders (humans first, then the bots
/// nearest the world's origin, at most `max_visible`), no rider of their own.
pub fn spectator_state(
    world: &World,
    tick: u64,
    route: RouteIndex,
    max_visible: usize,
    tags_of: &dyn Fn(RiderId) -> RiderTags,
) -> ServerMessage {
    let mut riders: Vec<&Rider> = world.riders().collect();
    sort_nearest(world, &mut riders, (0.0, 0.0));
    let riders = riders
        .into_iter()
        .take(max_visible)
        .map(|r| rider_state(world, r, tags_of(r.id), None))
        .collect();
    let (humans, bots) = world.count_on(route);
    ServerMessage::State {
        tick,
        riders,
        race: race_state(world, route),
        route_riders: RouteRiders {
            humans,
            bots,
            remote: 0,
        },
        event: None,
        vehicle: None,
        ferry: world.ferry_time().map(round1),
    }
}

fn vehicle_state(world: &World, v: &Vehicle) -> VehicleState {
    let powers: Vec<f64> = v
        .seats
        .iter()
        .map(|s| s.and_then(|id| world.rider(id)).map_or(0.0, |r| r.power))
        .collect();
    let shares = shares(&powers);
    VehicleState {
        id: v.id,
        code: v.code.clone(),
        kind: v.kind.wire_name(),
        captain: v.captain,
        bots: v.bots_fill,
        seats: v
            .seats
            .iter()
            .enumerate()
            .map(|(i, seat)| {
                let rider = world.rider((*seat)?)?;
                Some(VehicleSeatState {
                    rider_id: rider.id,
                    name: rider.name.clone(),
                    is_bot: rider.is_bot(),
                    power: rider.power.round(),
                    share: round2(shares[i]),
                })
            })
            .collect(),
    }
}

/// State of one studio room with each rider's look and tan.
pub fn studio_state_message(
    studio: &Studio,
    room: usize,
    tick: u64,
    road: &[RiderState],
    tags_of: &dyn Fn(RiderId) -> RiderTags,
) -> ServerMessage {
    let clock = studio.clock();
    let class = studio.timetable().class(&clock);
    let riders = studio.rooms()[room]
        .riders()
        .map(|(seat, r)| {
            let tags = tags_of(r.id);
            SeatState {
                id: r.id,
                name: r.name.clone(),
                is_bot: r.is_bot(),
                seat,
                power: r.power.round(),
                cadence: r.cadence.map(f64::round),
                speed: round2(r.speed),
                distance: round2(r.distance),
                on_target_pct: r.on_target_share().map(|share| (share * 100.0).round()),
                class_kj: (r.class_joules / 1000.0).round(),
                look: tags.look,
                tan: tags.tan,
            }
        })
        .collect();
    ServerMessage::StudioState {
        tick,
        room,
        rooms: studio.rooms().len(),
        class: ClassState {
            id: class.id.clone(),
            name: class.name.clone(),
            starts_at_s: clock.starts_at_s,
            elapsed_s: round2(clock.elapsed_s),
        },
        riders,
        road_riders: road.to_vec(),
    }
}

/// A studio event and the room it concerns.
pub fn studio_event_message(event: &StudioEvent) -> (usize, ServerMessage) {
    let (room, event) = match event.clone() {
        StudioEvent::RiderJoined {
            room,
            rider_id,
            name,
            is_bot,
        } => (room, GameEvent::RiderJoined { rider_id, name, is_bot }),
        StudioEvent::RiderLeft { room, rider_id, name } => (room, GameEvent::RiderLeft { rider_id, name }),
    };
    (room, ServerMessage::Event { event })
}

/// A world event and the route whose riders it concerns.
/// `None` for events clients don't hear about (a vehicle appearing or
/// dissolving is for the game's code registry). `world` names the riders,
/// `departed` those who already left it.
pub fn event_message(
    world: &World,
    departed: &HashMap<RiderId, String>,
    event: &WorldEvent,
) -> Option<(RouteIndex, ServerMessage)> {
    let name_of = |id: RiderId| {
        world
            .rider(id)
            .map(|r| r.name.clone())
            .or_else(|| departed.get(&id).cloned())
            .unwrap_or_default()
    };
    let (route, event) = match event.clone() {
        WorldEvent::Vehicle { id, route, change } => (
            route,
            match change {
                VehicleChange::Created | VehicleChange::Dissolved { .. } => return None,
                VehicleChange::Boarded(rider_id) => GameEvent::VehicleBoarded {
                    vehicle_id: id,
                    rider_id,
                    name: name_of(rider_id),
                },
                VehicleChange::Left(rider_id) => GameEvent::VehicleLeft {
                    vehicle_id: id,
                    rider_id,
                    name: name_of(rider_id),
                },
                VehicleChange::CaptainChanged(rider_id) => GameEvent::CaptainChanged {
                    vehicle_id: id,
                    rider_id,
                    name: name_of(rider_id),
                },
            },
        ),
        WorldEvent::RiderJoined {
            rider_id,
            name,
            is_bot,
            route,
        } => (route, GameEvent::RiderJoined { rider_id, name, is_bot }),
        WorldEvent::RiderLeft { rider_id, name, route } => (route, GameEvent::RiderLeft { rider_id, name }),
        WorldEvent::Race { route, event } => (
            route,
            match event {
                RaceEvent::CountdownStarted { laps, seconds } => GameEvent::RaceCountdown { laps, seconds },
                RaceEvent::Started { laps } => GameEvent::RaceStarted { laps },
                RaceEvent::RiderFinished {
                    rider_id,
                    name,
                    is_bot,
                    category,
                    position,
                    time_s,
                } => GameEvent::RiderFinished {
                    rider_id,
                    name,
                    is_bot,
                    category: category.map(Category::letter),
                    position,
                    time_s: round2(time_s),
                },
                RaceEvent::Finished => GameEvent::RaceFinished,
            },
        ),
    };
    Some((route, ServerMessage::Event { event }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn json_parses_client_messages() {
        assert_eq!(
            ClientMessage::parse(r#"{"type":"hello","protocol_version":2,"client_version":"web-0.1"}"#).unwrap(),
            ClientMessage::Hello {
                protocol_version: 2,
                client_version: "web-0.1".into()
            }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"telemetry","power":231.5}"#).unwrap(),
            ClientMessage::Telemetry {
                power: 231.5,
                cadence: None
            }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"input","action":"lane_left"}"#).unwrap(),
            ClientMessage::Input {
                action: InputAction::LaneLeft
            }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"turn","edge":"hill-road"}"#).unwrap(),
            ClientMessage::Turn {
                edge: Some("hill-road".into())
            }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"turn","edge":null}"#).unwrap(),
            ClientMessage::Turn { edge: None }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"start_race","laps":2}"#).unwrap(),
            ClientMessage::StartRace { laps: 2 }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"join","name":"Anna","weight_kg":70,"route_id":"alpine"}"#).unwrap(),
            ClientMessage::Join {
                name: "Anna".into(),
                weight_kg: 70.0,
                public_key: None,
                signature: None,
                route_id: Some("alpine".into()),
                ftp_w: None,
                level_w: None,
                tan: None,
                device: DeviceKind::Trainer,
                pacer_wkg: None,
                vehicle_code: None,
                invite_code: None,
                resume_token: None,
                resume: None,
                screen_key: None,
                share_effort: true,
                features: vec![],
                buddy: None,
            }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"join","name":"Anna","weight_kg":70,"level_w":245}"#).unwrap(),
            ClientMessage::Join {
                name: "Anna".into(),
                weight_kg: 70.0,
                public_key: None,
                signature: None,
                route_id: None,
                ftp_w: None,
                level_w: Some(245.0),
                tan: None,
                device: DeviceKind::Trainer,
                pacer_wkg: None,
                vehicle_code: None,
                invite_code: None,
                resume_token: None,
                resume: None,
                screen_key: None,
                share_effort: true,
                features: vec![],
                buddy: None,
            }
        );
        let paddler =
            ClientMessage::parse(r#"{"type":"join","name":"Anna","weight_kg":70,"device":"paddle"}"#).unwrap();
        assert!(matches!(
            paddler,
            ClientMessage::Join {
                device: DeviceKind::Paddle,
                ..
            }
        ));
        assert!(ClientMessage::parse(r#"{"type":"join","name":"Anna","weight_kg":70,"device":"jetpack"}"#).is_err());
    }

    #[test]
    fn create_vehicle_parses() {
        assert_eq!(
            ClientMessage::parse(r#"{"type":"create_vehicle","kind":"beer_bike","seats":7}"#).unwrap(),
            ClientMessage::CreateVehicle {
                kind: "beer_bike".into(),
                seats: 7,
                bots: true
            }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"create_vehicle","kind":"tandem","bots":false}"#).unwrap(),
            ClientMessage::CreateVehicle {
                kind: "tandem".into(),
                seats: 0,
                bots: false
            }
        );
    }

    #[test]
    fn board_vehicle_parses() {
        assert_eq!(
            ClientMessage::parse(r#"{"type":"board_vehicle","code":"ABC234"}"#).unwrap(),
            ClientMessage::BoardVehicle { code: "ABC234".into() }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"leave_vehicle"}"#).unwrap(),
            ClientMessage::LeaveVehicle
        );
    }

    #[test]
    fn join_takes_a_vehicle_code() {
        let joined =
            ClientMessage::parse(r#"{"type":"join","name":"Anna","weight_kg":70,"vehicle_code":"ABC234"}"#).unwrap();
        assert!(matches!(joined, ClientMessage::Join { vehicle_code: Some(c), .. } if c == "ABC234"));
        let plain = ClientMessage::parse(r#"{"type":"join","name":"Anna","weight_kg":70}"#).unwrap();
        assert!(matches!(plain, ClientMessage::Join { vehicle_code: None, .. }));
    }

    #[test]
    fn join_parses_resume_fields() {
        let resume = ClientMessage::parse(
            r#"{"type":"join","name":"A","weight_kg":70,"resume_token":"ab","resume":{"route_id":"r","distance_m":1234.5}}"#,
        )
        .unwrap();
        assert!(matches!(&resume, ClientMessage::Join { resume_token, .. } if resume_token.as_deref() == Some("ab")));
        assert!(matches!(
            &resume,
            ClientMessage::Join { resume, .. }
                if resume.as_ref()
                    == Some(&ResumePoint {
                        route_id: "r".into(),
                        distance_m: 1234.5
                    })
        ));
        // Older joins without the fields parse with both `None`.
        let plain = ClientMessage::parse(r#"{"type":"join","name":"A","weight_kg":70}"#).unwrap();
        assert!(
            matches!(plain, ClientMessage::Join { resume_token, resume, .. } if resume_token.is_none() && resume.is_none())
        );
    }

    #[test]
    fn leave_parses() {
        assert_eq!(
            ClientMessage::parse(r#"{"type":"leave"}"#).unwrap(),
            ClientMessage::Leave
        );
    }

    fn rider_json(vehicle: Option<SeatRef>, cadence: Option<f64>) -> RiderState {
        RiderState {
            id: 1,
            name: "Anna".into(),
            is_bot: false,
            route: Some("loop".into()),
            distance: 0.0,
            road: None,
            lap: None,
            category: None,
            lane: 0.0,
            speed: 0.0,
            power: 0.0,
            device: DeviceKind::Trainer,
            vehicle,
            cadence,
            parked: false,
            rest: None,
            ferry: None,
            exercise: None,
            app: None,
            side: None,
            draft_team: None,
            team: None,
            style: None,
            is_buddy: false,
            bot_move: None,
            studio: None,
            look: None,
            tan: None,
        }
    }

    #[test]
    fn a_studio_seat_serialises_with_its_place_and_no_route() {
        let seat = StudioSeat {
            id: 7,
            name: "Anna".into(),
            is_bot: false,
            power: 150.0,
            cadence: Some(90.0),
            room: 1,
            seat: 4,
            look: None,
            tan: None,
        };
        let json = serde_json::to_string(&RiderState::studio_seat(&seat)).unwrap();
        assert!(json.contains(r#""studio":{"room":1,"seat":4}"#), "{json}");
        assert!(json.contains(r#""route":null"#), "{json}");
    }

    #[test]
    fn join_features_default_to_empty() {
        let plain = ClientMessage::parse(r#"{"type":"join","name":"Anna","weight_kg":70}"#).unwrap();
        assert!(matches!(plain, ClientMessage::Join { features, .. } if features.is_empty()));
        let asked = ClientMessage::parse(
            r#"{"type":"join","name":"Anna","weight_kg":70,"features":["studio_riders","future"]}"#,
        )
        .unwrap();
        assert!(matches!(asked, ClientMessage::Join { features, .. } if features == ["studio_riders", "future"]));
    }

    #[test]
    fn the_workout_device_and_exercises_parse() {
        assert!(matches!(
            ClientMessage::parse(r#"{"type":"join","name":"Anna","weight_kg":70,"device":"workout"}"#).unwrap(),
            ClientMessage::Join {
                device: DeviceKind::Workout,
                ..
            }
        ));
        let ids = [
            "squats",
            "situps",
            "pushups",
            "jumping_jacks",
            "plank",
            "burpees",
            "sun_salutation",
            "forward_fold",
            "downward_dog",
            "cobra",
            "child_pose",
            "low_lunge",
            "pigeon",
        ];
        for id in ids {
            let exercise = Exercise::from_id(id).unwrap_or_else(|| panic!("{id} parses"));
            assert_eq!(serde_json::to_string(&exercise).unwrap(), format!("\"{id}\""));
        }
        assert_eq!(Exercise::from_id("pullups"), None);
    }

    #[test]
    fn pause_and_resume_parse() {
        assert_eq!(
            ClientMessage::parse(r#"{"type":"pause"}"#).unwrap(),
            ClientMessage::Pause { rest: None }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"pause","rest":"quay"}"#).unwrap(),
            ClientMessage::Pause {
                rest: Some("quay".into())
            }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"resume"}"#).unwrap(),
            ClientMessage::Resume
        );
    }

    #[test]
    fn parked_is_only_serialised_when_true() {
        let mut rider = rider_json(None, None);
        assert!(!serde_json::to_string(&rider).unwrap().contains("parked"));
        rider.parked = true;
        assert!(serde_json::to_string(&rider).unwrap().contains(r#""parked":true"#));
    }

    #[test]
    fn a_rest_spots_id_is_short_and_plain() {
        assert!(valid_rest_spot("high-bridge") && valid_rest_spot("view-2"));
        for bad in ["", "Quay", "<b>", &"a".repeat(25)] {
            assert!(!valid_rest_spot(bad), "{bad}");
        }
    }

    #[test]
    fn a_break_at_a_rest_spot_is_only_serialised_while_it_lasts() {
        let mut rider = rider_json(None, None);
        assert!(!serde_json::to_string(&rider).unwrap().contains("rest"));
        rider.rest = Some(RestJson {
            spot: "quay".into(),
            seat: 1,
        });
        assert!(serde_json::to_string(&rider)
            .unwrap()
            .contains(r#""rest":{"spot":"quay","seat":1}"#));
    }

    #[test]
    fn state_with_a_vehicle_serialises() {
        let json = ServerMessage::State {
            tick: 1,
            riders: vec![rider_json(
                Some(SeatRef {
                    id: 3,
                    kind: "tandem",
                    seat: 1,
                    seats: 2,
                    captain: false,
                }),
                Some(85.0),
            )],
            race: RaceState::Idle,
            route_riders: RouteRiders {
                humans: 1,
                bots: 0,
                remote: 0,
            },
            event: None,
            vehicle: Some(VehicleState {
                id: 3,
                code: "ABC234".into(),
                kind: "tandem",
                captain: 1,
                bots: true,
                seats: vec![
                    Some(VehicleSeatState {
                        rider_id: 1,
                        name: "Anna".into(),
                        is_bot: false,
                        power: 200.0,
                        share: 0.5,
                    }),
                    None,
                ],
            }),
            ferry: None,
        }
        .to_json();
        assert!(json.contains(r#""vehicle":{"id":3,"code":"ABC234","kind":"tandem","captain":1,"bots":true,"seats":[{"rider_id":1,"name":"Anna","is_bot":false,"power":200.0,"share":0.5},null]}"#));
        assert!(json.contains(r#""vehicle":{"id":3,"kind":"tandem","seat":1,"seats":2,"captain":false}"#));
        assert!(json.contains(r#""cadence":85.0"#));
    }

    #[test]
    fn stay_parses() {
        assert_eq!(ClientMessage::parse(r#"{"type":"stay"}"#).unwrap(), ClientMessage::Stay);
    }

    #[test]
    fn afk_warning_serialises() {
        let json = ServerMessage::AfkWarning {
            leave_in_s: 120,
            can_stay: false,
        }
        .to_json();
        assert_eq!(json, r#"{"type":"afk_warning","leave_in_s":120,"can_stay":false}"#);
    }

    #[test]
    fn solo_riders_have_no_vehicle_field() {
        let json = ServerMessage::State {
            tick: 1,
            riders: vec![rider_json(None, None)],
            race: RaceState::Idle,
            route_riders: RouteRiders {
                humans: 1,
                bots: 0,
                remote: 0,
            },
            event: None,
            vehicle: None,
            ferry: None,
        }
        .to_json();
        assert!(!json.contains("vehicle"));
        assert!(!json.contains("cadence"));
    }

    #[test]
    fn joined_carries_the_rider_physics() {
        let json = ServerMessage::Joined {
            rider_id: 3,
            resume_token: "t".into(),
            physics: PhysicsWire {
                mass_kg: 100.0,
                cda_m2: 0.452,
                crr: 0.005,
                air_density: 1.225,
            },
            beside: None,
        }
        .to_json();
        let value: serde_json::Value = serde_json::from_str(&json).unwrap();
        assert_eq!(
            value["physics"],
            serde_json::json!({ "mass_kg": 100.0, "cda_m2": 0.452, "crr": 0.005, "air_density": 1.225 })
        );
    }

    #[test]
    fn joined_and_welcome_carry_the_new_fields() {
        let json = ServerMessage::Joined {
            rider_id: 3,
            resume_token: "t".into(),
            physics: PhysicsWire {
                mass_kg: 100.0,
                cda_m2: 0.452,
                crr: 0.005,
                air_density: 1.225,
            },
            beside: None,
        }
        .to_json();
        assert!(json.contains(r#""resume_token":"t""#));
        let json = ServerMessage::Welcome {
            protocol_version: PROTOCOL_VERSION,
            server_name: "Club".into(),
            server_version: "1.0.0".into(),
            auth_mode: "open".into(),
            route_id: "loop".into(),
            grace_s: 60.0,
            challenge: "c".into(),
        }
        .to_json();
        assert!(json.contains(r#""grace_s":60.0"#));
    }

    #[test]
    fn json_rejects_unknown_messages() {
        assert!(ClientMessage::parse(r#"{"type":"teleport"}"#).is_err());
        assert!(ClientMessage::parse(r#"{"type":"input","action":"fly"}"#).is_err());
        assert!(ClientMessage::parse("not json").is_err());
    }

    #[test]
    fn json_serialises_server_messages_with_type_tags() {
        let json = ServerMessage::Resistance { grade_percent: 4.5 }.to_json();
        assert_eq!(json, r#"{"type":"resistance","grade_percent":4.5}"#);

        let json = ServerMessage::Event {
            event: GameEvent::RaceStarted { laps: 3 },
        }
        .to_json();
        assert_eq!(json, r#"{"type":"event","event":{"kind":"race_started","laps":3}}"#);

        let json = ServerMessage::State {
            tick: 1,
            riders: vec![],
            race: RaceState::Idle,
            route_riders: RouteRiders {
                humans: 1,
                bots: 2,
                remote: 0,
            },
            event: None,
            vehicle: None,
            ferry: None,
        }
        .to_json();
        assert_eq!(
            json,
            r#"{"type":"state","tick":1,"riders":[],"race":{"phase":"idle"},"route_riders":{"humans":1,"bots":2}}"#
        );
    }

    #[test]
    fn json_parses_event_messages_and_serialises_event_news() {
        assert_eq!(
            ClientMessage::parse(r#"{"type":"join_event","event_id":"x"}"#).unwrap(),
            ClientMessage::JoinEvent {
                event_id: "x".into(),
                team: None,
                category: None,
            }
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"leave_event"}"#).unwrap(),
            ClientMessage::LeaveEvent
        );
        assert_eq!(
            ClientMessage::parse(r#"{"type":"join_event","event_id":"tt","team":"AB"}"#).unwrap(),
            ClientMessage::JoinEvent {
                event_id: "tt".into(),
                team: Some("AB".into()),
                category: None,
            }
        );
        let json = ServerMessage::Event {
            event: GameEvent::EventFinished {
                event_id: "x".into(),
                event_kind: "race".into(),
                results: vec![],
                teams: vec![],
            },
        }
        .to_json();
        assert_eq!(
            json,
            r#"{"type":"event","event":{"kind":"event_finished","event_id":"x","event_kind":"race","results":[]}}"#
        );
    }

    #[test]
    fn event_started_carries_the_event_kind() {
        let json = ServerMessage::Event {
            event: GameEvent::EventStarted {
                event_id: "x".into(),
                event_kind: "race".into(),
            },
        }
        .to_json();
        assert_eq!(
            json,
            r#"{"type":"event","event":{"kind":"event_started","event_id":"x","event_kind":"race"}}"#
        );
    }

    #[test]
    fn state_without_an_event_has_no_event_key() {
        let json = ServerMessage::State {
            tick: 1,
            riders: vec![],
            race: RaceState::Idle,
            route_riders: RouteRiders {
                humans: 0,
                bots: 0,
                remote: 0,
            },
            event: None,
            vehicle: None,
            ferry: None,
        }
        .to_json();
        assert!(!json.contains("event"));
    }

    #[test]
    fn bots_carry_their_team_style_and_move_and_humans_none() {
        use openradlr_sim::bot::{RidingStyle, Team};
        use openradlr_sim::rng::SplitMix64;
        use openradlr_sim::route::{Point, Route, RouteSpec};
        use openradlr_sim::SimConfig;
        let route = Route::new(RouteSpec {
            id: "r".into(),
            name: "R".into(),
            lanes: 4,
            seed: 1,
            points: vec![Point::new(0.0, 0.0, 0.0), Point::new(2000.0, 0.0, 0.0)],
            markers: vec![],
            walk: vec![],
            gaps: vec![],
        })
        .unwrap();
        let config = SimConfig {
            target_riders: 3,
            ..SimConfig::default()
        };
        let mut world = World::new(route, config, Box::new(SplitMix64::new(1)));
        let me = world.join_human("Anna", 70.0);
        let Some(ServerMessage::State { riders, .. }) =
            state_message(&world, 1, me, 50, None, &|_| RiderTags::default())
        else {
            panic!("no state");
        };
        let human = serde_json::to_string(riders.iter().find(|r| r.id == me).unwrap()).unwrap();
        for key in ["\"team\"", "\"style\"", "\"move\""] {
            assert!(!human.contains(key), "{human}");
        }
        let bot = riders.iter().find(|r| r.is_bot).unwrap();
        assert_eq!(bot.team, Some(Team::of_name(&bot.name).id()));
        assert_eq!(bot.style, Some(RidingStyle::of_name(&bot.name).id()));
        assert_eq!(bot.bot_move, None, "just riding");
        let json = serde_json::to_string(bot).unwrap();
        assert!(
            json.contains(&format!("\"team\":\"{}\"", Team::of_name(&bot.name).id())),
            "{json}"
        );
    }

    /// What a rider of `route` on the Bay Islands, where bots roam, is told about the others.
    fn seen_from(route: &str) -> (World, RiderId, Vec<RiderState>) {
        let mut world = crate::map_file::tests::bay_islands(12);
        let on = world.route_index(route).unwrap();
        let me = world.join_human_on(on, "Anna", 70.0).unwrap();
        world
            .join_human_on(world.route_index("bay").unwrap(), "Ben", 70.0)
            .unwrap();
        let Some(ServerMessage::State { riders, .. }) =
            state_message(&world, 1, me, 500, None, &|_| RiderTags::default())
        else {
            panic!("no state")
        };
        (world, me, riders)
    }

    #[test]
    fn a_bot_on_a_road_of_my_route_is_sent_on_my_route() {
        let (world, _, riders) = seen_from("island-hopping");
        let mine = world.route(world.route_index("island-hopping").unwrap());
        let mut shared = 0;
        for bot in riders.iter().filter(|r| r.is_bot) {
            let road = bot.road.as_ref().unwrap();
            // Island Hopping cuts the corner there: see `a_bot_seen_on_my_route_is_where_it_really_is`.
            if (road.edge.as_str(), road.dir) == ("forest-head", 1) {
                continue;
            }
            let on_mine = mine.walk().iter().any(|s| s.edge == road.edge && s.dir == road.dir);
            assert_eq!(
                bot.route.as_deref() == Some("island-hopping"),
                on_mine,
                "{} on {}",
                bot.name,
                road.edge
            );
            if on_mine {
                let at = mine.edge_at(bot.distance).unwrap();
                assert_eq!(mine.walk()[at.step].edge, road.edge);
                assert!((at.offset - road.offset).abs() < 1.0);
                shared +=
                    usize::from(world.rider(bot.id).unwrap().route != world.route_index("island-hopping").unwrap());
            }
        }
        assert!(shared > 3, "{shared} bots of other routes on mine");
    }

    #[test]
    fn people_on_a_road_of_my_route_are_sent_on_it() {
        // Ben starts on a road that the two routes share, and the third doesn't ride.
        for (route, sent) in [("island-hopping", "island-hopping"), ("beach-round", "bay")] {
            let (_, _, riders) = seen_from(route);
            let ben = riders.iter().find(|r| r.name == "Ben").unwrap();
            assert_eq!(ben.route.as_deref(), Some(sent));
        }
    }
}
