//! Per-connection protocol state machine.
//!
//! [`Session`] is pure: it gets each text frame plus the current time in
//! seconds and decides what to do (`AwaitingHello -> AwaitingJoin -> Joined`).
//! It also enforces the per-connection limits from [`ConnectionLimits`].
//! [`crate::connection::serve`] wires it to a real WebSocket.

use crate::afk::{AfkEvent, AfkWatch};
use crate::guard::{ConnectionLimits, TokenBucket};
use crate::moderation::ReportReason;
use crate::pair_codes::PAIR_CODE_TTL_S;
use crate::protocol::{
    valid_look, valid_rest_spot, valid_roam_mode, BuddyHint, ClientMessage, DeviceKind, Exercise, InputAction,
    ResumePoint, ServerMessage, Side, PROTOCOL_VERSION, ROAM_LIMIT, ROAM_MAX_SPEED,
};
use crate::screens::WatchView;
use crate::studio::STUDIO_ID;
use crate::ServerInfo;
use openradlr_id::rider_key;
use openradlr_sim::RiderId;
use std::sync::Arc;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    AwaitingHello,
    AwaitingJoin,
    Joined(RiderId),
    /// On foot in a world: the walker's id.
    Roaming(u64),
    /// A second screen watching a tablet's ride; it takes no seat.
    Watching,
}

/// A screen key: 32 lowercase hex characters.
fn valid_screen_key(key: &str) -> bool {
    key.len() == 32 && key.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
}

fn bad_screen_key() -> Action {
    Action::Reply(ServerMessage::error(
        "bad_screen_key",
        "a screen key is 32 lowercase hex characters",
    ))
}

/// The most a `display` message may weigh serialised.
const MAX_DISPLAY_BYTES: usize = 2048;

/// What the connection should do in response to a client message.
#[derive(Debug, PartialEq)]
pub enum Action {
    /// Nothing to do (e.g. a message dropped by the rate limit).
    Ignore,
    Reply(ServerMessage),
    /// Send the message, then close the connection.
    ReplyAndClose(ServerMessage),
    Join {
        name: String,
        weight_kg: f64,
        /// `None` joins the server's default route.
        route_id: Option<String>,
        pacer_wkg: Option<f64>,
        ftp_w: Option<f64>,
        level_w: Option<f64>,
        tan: Option<u8>,
        device: DeviceKind,
        /// The vehicle to board right away; its world replaces `route_id`.
        vehicle_code: Option<String>,
        /// Start beside the rider who made this invite link, if they still ride.
        invite_code: Option<String>,
        /// The token of an earlier `joined`: reattach that rider if the server still holds them.
        resume_token: Option<String>,
        /// Place the rider where the ride left off; ignored with a vehicle code.
        resume: Option<ResumePoint>,
        /// The tablet's second-screen key: its ride is relayed to the paired screens.
        screen_key: Option<String>,
        share_effort: bool,
        /// Optional extras the client asked for (see `ClientMessage::Join`).
        features: Vec<String>,
        buddy: Option<BuddyHint>,
        /// The rider's public key, if they proved holding it by signing this connection's
        /// challenge (ADR 0032); `None` for an unsigned join.
        rider_key: Option<String>,
    },
    /// Join the world of `route_id` on foot.
    RoamJoin {
        name: String,
        route_id: String,
        look: Option<String>,
    },
    /// A walker's checked position.
    Roam(Roam),
    /// A walker cheers for a rider.
    WalkerCheer {
        rider_id: RiderId,
    },
    /// Offer a pairing code for the screen `key`.
    PairOffer {
        key: String,
        name: String,
    },
    /// Claim a pairing code.
    PairClaim {
        code: String,
    },
    /// Watch the screen `key` (the phase is already `Watching`).
    Watch {
        key: String,
        view: WatchView,
    },
    /// Opaque display data to relay to the paired screens.
    Display(serde_json::Value),
    /// The rider answered an AFK warning with Stay.
    Stayed,
    /// Leave the game; the rider is removed and the connection is closed.
    Leave,
    Forward(PlayerCommand),
}

/// A walker's position as relayed: within the limits, speed clamped.
#[derive(Debug, Clone, PartialEq)]
pub struct Roam {
    pub x: f64,
    pub y: f64,
    pub z: f64,
    pub yaw: f64,
    pub mode: String,
    pub speed: f64,
}

/// Walker positions accepted per second; the rest are dropped.
const ROAM_PER_SECOND: f64 = 15.0;

/// A game command without the transport-specific parts.
#[derive(Debug, Clone, PartialEq)]
pub enum PlayerCommand {
    Telemetry {
        power: f64,
        cadence: Option<f64>,
    },
    Input(InputAction),
    StartRace {
        laps: u32,
    },
    JoinRace,
    LeaveRace,
    JoinEvent {
        event_id: String,
        team: Option<String>,
        category: Option<String>,
    },
    LeaveEvent,
    Turn {
        edge: Option<String>,
    },
    Chat {
        text: String,
    },
    /// A cheer for another rider (#260).
    Cheer {
        rider_id: RiderId,
    },
    Report {
        rider_id: RiderId,
        reason: ReportReason,
    },
    ReportWalker {
        walker_id: u64,
        reason: ReportReason,
    },
    CreateVehicle {
        kind: String,
        seats: u8,
        bots: bool,
    },
    /// The code of my invite link, refused to these names.
    Invite {
        blocked: Vec<String>,
    },
    BoardVehicle {
        code: String,
    },
    LeaveVehicle,
    /// Pause (`on`) or resume the ride (#89); `rest`: at this rest spot (#335).
    Pause {
        on: bool,
        rest: Option<String>,
    },
    /// The exercise a workout rider does now (`None`: rest, #77).
    Workout {
        exercise: Option<Exercise>,
        side: Option<Side>,
    },
    /// The rider's look code (#25), checked for its form.
    Look {
        look: String,
    },
}

/// Reports a connection may send at once.
const REPORT_BURST: f64 = 3.0;
/// Seconds until one more report is allowed.
const REPORT_INTERVAL_S: f64 = 20.0;

/// Cheers a connection may send at once: a small group in a row.
const CHEER_BURST: f64 = 5.0;
/// Seconds until one more cheer is allowed.
const CHEER_INTERVAL_S: f64 = 10.0;

pub struct Session {
    phase: Phase,
    info: Arc<ServerInfo>,
    limits: ConnectionLimits,
    messages: TokenBucket,
    chat: TokenBucket,
    vehicles: TokenBucket,
    display: TokenBucket,
    /// Reports: a few at once, then one every [`REPORT_INTERVAL_S`].
    reports: TokenBucket,
    cheers: TokenBucket,
    roams: TokenBucket,
    dropped: u32,
    opened_s: f64,
    last_message_s: f64,
    /// When this connection last offered a pairing code: it then waits for the claim.
    offered_s: Option<f64>,
    afk: AfkWatch,
    /// Where a walker is, and since when they have been standing there.
    stands: Option<(Roam, f64)>,
    /// What `join` signs (ADR 0032), sent in `welcome`; random per connection.
    challenge: String,
}

/// How far (metres) and how much (radians) a walker may move and still stand: the sea rocks who treads water.
const STAND_M: f64 = 1.0;
const STAND_RAD: f64 = 0.1;

/// Whether a walker at `there` has not gone anywhere since `here` (the same rule as `stoodStill` in the client's roam.js).
fn stands_still(here: &Roam, there: &Roam) -> bool {
    let turned = (there.yaw - here.yaw).rem_euclid(std::f64::consts::TAU);
    here.mode == there.mode
        && (there.x - here.x).hypot(there.z - here.z) < STAND_M
        && turned.min(std::f64::consts::TAU - turned) < STAND_RAD
}

impl Session {
    /// `challenge` must be unguessable and fresh for each connection: it is what the rider signs.
    pub fn new(info: Arc<ServerInfo>, limits: ConnectionLimits, now_s: f64, challenge: String) -> Self {
        Self {
            phase: Phase::AwaitingHello,
            info,
            limits,
            messages: TokenBucket::new(limits.message_burst, limits.messages_per_second),
            chat: TokenBucket::new(limits.chat_burst, 1.0 / limits.chat_interval_s.max(0.001)),
            vehicles: TokenBucket::new(limits.vehicle_burst, 1.0 / limits.vehicle_interval_s.max(0.001)),
            display: TokenBucket::new(2.0, 2.0),
            reports: TokenBucket::new(REPORT_BURST, 1.0 / REPORT_INTERVAL_S),
            cheers: TokenBucket::new(CHEER_BURST, 1.0 / CHEER_INTERVAL_S),
            roams: TokenBucket::new(4.0, ROAM_PER_SECOND),
            dropped: 0,
            opened_s: now_s,
            last_message_s: now_s,
            offered_s: None,
            afk: AfkWatch::inert(),
            stands: None,
            challenge,
        }
    }

    pub fn phase(&self) -> Phase {
        self.phase
    }

    /// Marks the connection as joined and starts a fresh AFK clock (workouts are exempt).
    pub fn joined(&mut self, rider_id: RiderId, device: DeviceKind, now_s: f64) {
        self.phase = Phase::Joined(rider_id);
        self.afk = match device {
            DeviceKind::Workout => AfkWatch::inert(),
            _ => AfkWatch::new(
                self.limits.afk_timeout_s,
                self.limits.afk_reminder_s,
                self.limits.afk_answer_s,
                now_s,
            ),
        };
    }

    /// Marks the connection as a walker with the id the world gave it.
    pub fn roaming(&mut self, walker_id: u64, now_s: f64) {
        self.phase = Phase::Roaming(walker_id);
        self.stands = None;
        self.opened_s = now_s;
    }

    /// Whether a walker has stood still for as long as a rider may go without pedalling. Their
    /// client reports in the background too, so the silence limit alone never frees their place.
    fn stood_too_long(&self, now_s: f64) -> bool {
        let limit_s = self.limits.afk_timeout_s;
        let since_s = self.stands.as_ref().map_or(self.opened_s, |(_, since_s)| *since_s);
        limit_s > 0.0 && matches!(self.phase, Phase::Roaming(_)) && now_s - since_s > limit_s
    }

    /// Advances the AFK watch: a warning to send, or the end of the ride.
    pub fn poll_afk(&mut self, now_s: f64) -> Option<AfkEvent> {
        self.afk.poll(now_s)
    }

    pub fn afk_warning_open(&self) -> bool {
        self.afk.warning_open()
    }

    /// Why the connection should be closed at `now_s`, if it should.
    pub fn expired(&self, now_s: f64) -> Option<ServerMessage> {
        match self.phase {
            Phase::Joined(_) | Phase::Roaming(_) if now_s - self.last_message_s > self.limits.idle_timeout_s => {
                Some(ServerMessage::error("idle_timeout", "no messages for too long"))
            }
            Phase::Roaming(_) if self.stood_too_long(now_s) => {
                Some(ServerMessage::error("afk_timeout", "standing still for too long"))
            }
            Phase::AwaitingJoin if self.offered_s.is_some() => self
                .offered_s
                .filter(|offered_s| now_s - offered_s > PAIR_CODE_TTL_S)
                .map(|_| ServerMessage::error("pair_code_expired", "the pairing code has expired")),
            Phase::AwaitingHello | Phase::AwaitingJoin if now_s - self.opened_s > self.limits.handshake_timeout_s => {
                Some(ServerMessage::error(
                    "handshake_timeout",
                    "send hello and join right after connecting",
                ))
            }
            _ => None,
        }
    }

    /// The key a `join` proved to hold: `Some(None)` for an unsigned join (an older client,
    /// its key unverified and dropped), `None` for a signature that doesn't check out.
    fn rider_key(&self, public_key: Option<String>, signature: Option<String>) -> Option<Option<String>> {
        let Some(signature) = signature else { return Some(None) };
        let key = public_key?;
        rider_key::verify(&key, &rider_key::join_message(&self.challenge), &signature).ok()?;
        Some(Some(key))
    }

    pub fn on_text(&mut self, text: &str, now_s: f64) -> Action {
        self.last_message_s = now_s;
        if !self.messages.allow(now_s) {
            self.dropped += 1;
            if self.dropped > self.limits.max_dropped {
                return Action::ReplyAndClose(ServerMessage::error("rate_limited", "too many messages"));
            }
            return Action::Ignore;
        }

        let message = match ClientMessage::parse(text) {
            Ok(message) => message,
            Err(e) => return Action::Reply(ServerMessage::error("bad_message", e.to_string())),
        };

        match (self.phase, message) {
            (Phase::AwaitingHello, ClientMessage::Hello { protocol_version, .. }) => {
                if protocol_version != PROTOCOL_VERSION {
                    return Action::ReplyAndClose(ServerMessage::error(
                        "protocol_mismatch",
                        format!("server speaks protocol {PROTOCOL_VERSION}, client sent {protocol_version}"),
                    ));
                }
                self.phase = Phase::AwaitingJoin;
                Action::Reply(ServerMessage::Welcome {
                    protocol_version: PROTOCOL_VERSION,
                    server_name: self.info.name.clone(),
                    server_version: self.info.version.clone(),
                    auth_mode: self.info.auth_mode.clone(),
                    route_id: self.info.route_id.clone(),
                    grace_s: self.info.grace_s,
                    challenge: self.challenge.clone(),
                })
            }
            (Phase::AwaitingHello, _) => Action::Reply(ServerMessage::error("hello_required", "send hello first")),
            (
                Phase::AwaitingJoin,
                ClientMessage::Join {
                    name,
                    weight_kg,
                    route_id,
                    ftp_w,
                    level_w,
                    tan,
                    device,
                    pacer_wkg,
                    vehicle_code,
                    invite_code,
                    resume_token,
                    resume,
                    screen_key,
                    share_effort,
                    features,
                    buddy,
                    public_key,
                    signature,
                },
            ) => match self.rider_key(public_key, signature) {
                None => Action::Reply(ServerMessage::error(
                    "bad_signature",
                    "the join signature doesn't match the public key",
                )),
                Some(rider_key) => match device {
                    _ if screen_key.as_deref().is_some_and(|key| !valid_screen_key(key)) => bad_screen_key(),
                    DeviceKind::Sim if !self.info.allow_simulated_trainer => Action::Reply(ServerMessage::error(
                        "device_not_allowed",
                        "this server only accepts real trainers",
                    )),
                    DeviceKind::Paddle if !self.info.allow_paddle_mode => Action::Reply(ServerMessage::error(
                        "device_not_allowed",
                        "this server doesn't allow phone paddles",
                    )),
                    // A workout stays at the start café: no studio, no vehicle, no resume point.
                    DeviceKind::Workout if route_id.as_deref() == Some(STUDIO_ID) => Action::Reply(
                        ServerMessage::error("unknown_route", "workouts can't join the spin studio"),
                    ),
                    DeviceKind::Workout => Action::Join {
                        name,
                        weight_kg,
                        route_id,
                        ftp_w,
                        level_w,
                        tan,
                        device,
                        pacer_wkg: None,
                        vehicle_code: None,
                        invite_code: None,
                        resume_token,
                        resume: None,
                        screen_key,
                        share_effort,
                        features,
                        buddy: None,
                        rider_key,
                    },
                    _ => Action::Join {
                        name,
                        weight_kg,
                        route_id,
                        ftp_w,
                        level_w,
                        tan,
                        device,
                        pacer_wkg,
                        vehicle_code,
                        invite_code,
                        resume_token,
                        resume,
                        screen_key,
                        share_effort,
                        features,
                        buddy,
                        rider_key,
                    },
                },
            },
            (Phase::AwaitingJoin, ClientMessage::RoamJoin { name, route_id, look }) => match look {
                Some(look) if !valid_look(&look) => Action::Reply(ServerMessage::error(
                    "invalid_look",
                    "a look is 1-48 characters of 0-9 and a-z",
                )),
                look => Action::RoamJoin { name, route_id, look },
            },
            (Phase::AwaitingJoin, ClientMessage::PairOffer { key, name }) => {
                if valid_screen_key(&key) {
                    self.offered_s = Some(now_s);
                    Action::PairOffer { key, name }
                } else {
                    bad_screen_key()
                }
            }
            (Phase::AwaitingJoin, ClientMessage::PairClaim { code }) => Action::PairClaim { code },
            (Phase::AwaitingJoin, ClientMessage::Watch { key, view }) => {
                if valid_screen_key(&key) {
                    self.phase = Phase::Watching;
                    Action::Watch { key, view }
                } else {
                    bad_screen_key()
                }
            }
            (Phase::AwaitingJoin, _) => Action::Reply(ServerMessage::error("join_required", "send join first")),
            (Phase::Watching, ClientMessage::Leave) => Action::Leave,
            (Phase::Watching, _) => Action::Ignore,
            (
                Phase::Roaming(_),
                ClientMessage::Roam {
                    x,
                    y,
                    z,
                    yaw,
                    mode,
                    speed,
                },
            ) => {
                let finite = [x, y, z, yaw, speed].iter().all(|v| v.is_finite());
                let inside = [x, y, z].iter().all(|v| v.abs() <= ROAM_LIMIT);
                // Bad or surplus positions are dropped without an answer.
                if finite && inside && valid_roam_mode(&mode) && self.roams.allow(now_s) {
                    let roam = Roam {
                        x,
                        y,
                        z,
                        // Whole turns are taken off: a huge angle would not survive the way to the others.
                        yaw: yaw % std::f64::consts::TAU,
                        mode,
                        speed: speed.clamp(0.0, ROAM_MAX_SPEED),
                    };
                    let still = self
                        .stands
                        .as_ref()
                        .is_some_and(|(place, _)| stands_still(place, &roam));
                    if !still {
                        self.stands = Some((roam.clone(), now_s));
                    }
                    Action::Roam(roam)
                } else {
                    Action::Ignore
                }
            }
            (Phase::Roaming(_), ClientMessage::Leave) => Action::Leave,
            (Phase::Roaming(_), ClientMessage::Cheer { rider_id }) => {
                self.cheer_or_wait(now_s, Action::WalkerCheer { rider_id })
            }
            (
                Phase::Roaming(_) | Phase::Joined(_),
                ClientMessage::Hello { .. } | ClientMessage::Join { .. } | ClientMessage::RoamJoin { .. },
            ) => Action::Reply(ServerMessage::error(
                "already_joined",
                "this connection has already joined",
            )),
            (Phase::Roaming(_), _) | (Phase::Joined(_), ClientMessage::Roam { .. }) => Action::Ignore,
            (Phase::Joined(_), ClientMessage::Display { data }) => {
                if data.to_string().len() <= MAX_DISPLAY_BYTES && self.display.allow(now_s) {
                    Action::Display(data)
                } else {
                    Action::Ignore
                }
            }
            (
                Phase::Joined(_),
                ClientMessage::PairOffer { .. } | ClientMessage::PairClaim { .. } | ClientMessage::Watch { .. },
            ) => Action::Ignore,
            (Phase::Joined(_), ClientMessage::Stay) => {
                if self.afk.on_stay(now_s) {
                    Action::Stayed
                } else {
                    Action::Ignore
                }
            }
            (Phase::Joined(_), ClientMessage::Telemetry { power, cadence }) => {
                self.afk.on_power(power, now_s);
                Action::Forward(PlayerCommand::Telemetry { power, cadence })
            }
            (Phase::Joined(_), ClientMessage::Input { action }) => Action::Forward(PlayerCommand::Input(action)),
            (Phase::Joined(_), ClientMessage::StartRace { laps }) => Action::Forward(PlayerCommand::StartRace { laps }),
            (Phase::Joined(_), ClientMessage::JoinRace) => Action::Forward(PlayerCommand::JoinRace),
            (Phase::Joined(_), ClientMessage::LeaveRace) => Action::Forward(PlayerCommand::LeaveRace),
            (
                Phase::Joined(_),
                ClientMessage::JoinEvent {
                    event_id,
                    team,
                    category,
                },
            ) => Action::Forward(PlayerCommand::JoinEvent {
                event_id,
                team,
                category,
            }),
            (Phase::Joined(_), ClientMessage::LeaveEvent) => Action::Forward(PlayerCommand::LeaveEvent),
            (Phase::Joined(_), ClientMessage::Turn { edge }) => Action::Forward(PlayerCommand::Turn { edge }),
            (Phase::Joined(_), ClientMessage::CreateVehicle { .. } | ClientMessage::BoardVehicle { .. })
                if !self.vehicles.allow(now_s) =>
            {
                Action::Reply(ServerMessage::error(
                    "vehicle_rate_limited",
                    "wait a moment before trying again",
                ))
            }
            (Phase::Joined(_), ClientMessage::CreateVehicle { kind, seats, bots }) => {
                Action::Forward(PlayerCommand::CreateVehicle { kind, seats, bots })
            }
            (Phase::Joined(_), ClientMessage::Invite { blocked }) => Action::Forward(PlayerCommand::Invite { blocked }),
            (Phase::Joined(_), ClientMessage::BoardVehicle { code }) => {
                Action::Forward(PlayerCommand::BoardVehicle { code })
            }
            (Phase::Joined(_), ClientMessage::LeaveVehicle) => Action::Forward(PlayerCommand::LeaveVehicle),
            // An id that can't be one is a pause like any other.
            (Phase::Joined(_), ClientMessage::Pause { rest }) => Action::Forward(PlayerCommand::Pause {
                on: true,
                rest: rest.filter(|spot| valid_rest_spot(spot)),
            }),
            (Phase::Joined(_), ClientMessage::Resume) => {
                Action::Forward(PlayerCommand::Pause { on: false, rest: None })
            }
            (Phase::Joined(_), ClientMessage::Workout { exercise, side }) => match exercise {
                None => Action::Forward(PlayerCommand::Workout {
                    exercise: None,
                    side: None,
                }),
                Some(id) => match Exercise::from_id(&id) {
                    Some(exercise) => match side.as_deref().map(Side::from_id) {
                        Some(None) => Action::Reply(ServerMessage::error("unknown_side", "no such side")),
                        parsed => Action::Forward(PlayerCommand::Workout {
                            exercise: Some(exercise),
                            side: exercise.sided().then(|| parsed.flatten().unwrap_or(Side::Right)),
                        }),
                    },
                    None => Action::Reply(ServerMessage::error("unknown_exercise", "no such exercise")),
                },
            },
            (Phase::Joined(_), ClientMessage::Look { look }) => {
                if valid_look(&look) {
                    Action::Forward(PlayerCommand::Look { look })
                } else {
                    Action::Reply(ServerMessage::error(
                        "invalid_look",
                        "a look is 1-48 characters of 0-9 and a-z",
                    ))
                }
            }
            (Phase::Joined(_), ClientMessage::Leave) => Action::Leave,
            (Phase::Joined(_), ClientMessage::Cheer { rider_id }) => {
                self.cheer_or_wait(now_s, Action::Forward(PlayerCommand::Cheer { rider_id }))
            }
            (Phase::Joined(_), ClientMessage::Report { rider_id, reason }) => {
                self.report_or_wait(now_s, PlayerCommand::Report { rider_id, reason })
            }
            (Phase::Joined(_), ClientMessage::ReportWalker { walker_id, reason }) => {
                self.report_or_wait(now_s, PlayerCommand::ReportWalker { walker_id, reason })
            }
            (Phase::Joined(_), ClientMessage::Chat { text }) => {
                if self.chat.allow(now_s) {
                    Action::Forward(PlayerCommand::Chat { text })
                } else {
                    Action::Reply(ServerMessage::error("chat_rate_limited", "slow down a little"))
                }
            }
        }
    }

    fn cheer_or_wait(&mut self, now_s: f64, cheer: Action) -> Action {
        if self.cheers.allow(now_s) {
            cheer
        } else {
            Action::Reply(ServerMessage::error("cheer_rate_limited", "a few cheers at a time"))
        }
    }

    fn report_or_wait(&mut self, now_s: f64, report: PlayerCommand) -> Action {
        if self.reports.allow(now_s) {
            Action::Forward(report)
        } else {
            Action::Reply(ServerMessage::error("report_rate_limited", "one report at a time"))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn session() -> Session {
        session_with(ConnectionLimits::default())
    }

    fn session_with(limits: ConnectionLimits) -> Session {
        Session::new(
            Arc::new(ServerInfo {
                name: "Test".into(),
                version: "0.0.0".into(),
                build: crate::BuildInfo::new(None, None),
                auth_mode: "open".into(),
                route_id: "loop".into(),
                allow_simulated_trainer: true,
                allow_paddle_mode: true,
                analytics: None,
                privacy_url: None,
                discord_url: None,
                grace_s: 60.0,
            }),
            limits,
            0.0,
            CHALLENGE.into(),
        )
    }

    // A WebCrypto key and its signature over `join_message(CHALLENGE)` (see openradlr-id's rider_key tests).
    const CHALLENGE: &str = "00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff"; // pragma: allowlist secret (a public test vector)
    const RIDER_KEY: &str = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE2aVICCzovZqdsrfc9Jdz1KhS8saJOLk8J3UkA6Jooo/dagkdURAZWMWmANIuI81NxRQ/G/rOdo1ApRtk/aRkxQ=="; // pragma: allowlist secret (a public test vector)
    const SIGNATURE: &str = "LOqt43v6AZ+yrsvVZ7lqxcz9wLMsccqS5uAZHSEo5BTH5t/wHr8ujzLGjj1PP23hhhOUjHQgo9CPPABi1To8JQ=="; // pragma: allowlist secret (a public test vector)

    fn join_with(key: Option<&str>, signature: Option<&str>) -> String {
        let mut join = serde_json::json!({"type": "join", "name": "Anna", "weight_kg": 70});
        if let Some(key) = key {
            join["public_key"] = key.into();
        }
        if let Some(signature) = signature {
            join["signature"] = signature.into();
        }
        join.to_string()
    }

    fn joined_key(action: Action) -> Option<String> {
        match action {
            Action::Join { rider_key, .. } => rider_key,
            other => panic!("expected a join, got {other:?}"),
        }
    }

    #[test]
    fn welcome_carries_the_connection_challenge() {
        assert!(matches!(
            session().on_text(HELLO, 0.0),
            Action::Reply(ServerMessage::Welcome { challenge, .. }) if challenge == CHALLENGE
        ));
    }

    #[test]
    fn a_signed_join_carries_the_verified_key() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        assert_eq!(
            joined_key(s.on_text(&join_with(Some(RIDER_KEY), Some(SIGNATURE)), 0.1)),
            Some(RIDER_KEY.into())
        );
    }

    #[test]
    fn a_signature_over_another_challenge_is_refused() {
        let mut s = session_with(ConnectionLimits::default());
        s.challenge = "ff".repeat(32);
        s.on_text(HELLO, 0.0);
        assert!(is_error(
            &s.on_text(&join_with(Some(RIDER_KEY), Some(SIGNATURE)), 0.1),
            "bad_signature"
        ));
        assert_eq!(s.phase(), Phase::AwaitingJoin);
    }

    #[test]
    fn a_signature_without_a_key_is_refused() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        assert!(is_error(
            &s.on_text(&join_with(None, Some(SIGNATURE)), 0.1),
            "bad_signature"
        ));
    }

    #[test]
    fn an_unsigned_key_joins_unverified() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        assert_eq!(joined_key(s.on_text(&join_with(Some(RIDER_KEY), None), 0.1)), None);
    }

    const HELLO: &str = r#"{"type":"hello","protocol_version":2}"#;
    const JOIN: &str = r#"{"type":"join","name":"Anna","weight_kg":70}"#;

    fn is_error(action: &Action, wanted: &str) -> bool {
        matches!(action, Action::Reply(ServerMessage::Error { code, .. }) | Action::ReplyAndClose(ServerMessage::Error { code, .. }) if code == wanted)
    }

    #[test]
    fn json_handshake_then_join() {
        let mut s = session();
        assert!(matches!(
            s.on_text(HELLO, 0.0),
            Action::Reply(ServerMessage::Welcome { grace_s, .. }) if grace_s == 60.0
        ));
        assert_eq!(s.phase(), Phase::AwaitingJoin);
        assert_eq!(
            s.on_text(JOIN, 0.1),
            Action::Join {
                name: "Anna".into(),
                weight_kg: 70.0,
                route_id: None,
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
                rider_key: None,
            }
        );
        s.joined(5, DeviceKind::Trainer, 0.0);
        assert_eq!(
            s.on_text(r#"{"type":"input","action":"lane_right"}"#, 0.2),
            Action::Forward(PlayerCommand::Input(InputAction::LaneRight))
        );
    }

    #[test]
    fn join_tells_what_the_power_comes_from() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        assert!(matches!(
            s.on_text(r#"{"type":"join","name":"Anna","weight_kg":70,"device":"paddle"}"#, 0.1),
            Action::Join {
                device: DeviceKind::Paddle,
                ..
            }
        ));
    }

    #[test]
    fn servers_can_refuse_the_simulated_trainer_and_phone_paddles() {
        for (device, sim, paddle) in [("sim", false, true), ("paddle", true, false)] {
            let mut s = Session::new(
                Arc::new(ServerInfo {
                    name: "Test".into(),
                    version: "0.0.0".into(),
                    build: crate::BuildInfo::new(None, None),
                    auth_mode: "open".into(),
                    route_id: "loop".into(),
                    allow_simulated_trainer: sim,
                    allow_paddle_mode: paddle,
                    analytics: None,
                    privacy_url: None,
                    discord_url: None,
                    grace_s: 60.0,
                }),
                ConnectionLimits::default(),
                0.0,
                CHALLENGE.into(),
            );
            s.on_text(HELLO, 0.0);
            let join = format!(r#"{{"type":"join","name":"Anna","weight_kg":70,"device":"{device}"}}"#);
            assert!(is_error(&s.on_text(&join, 0.1), "device_not_allowed"), "{device}");
            // A real trainer still gets in.
            assert!(matches!(
                s.on_text(JOIN, 0.2),
                Action::Join {
                    device: DeviceKind::Trainer,
                    ..
                }
            ));
        }
    }

    #[test]
    fn join_can_pick_a_route_and_send_an_ftp() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        assert_eq!(
            s.on_text(
                r#"{"type":"join","name":"Anna","weight_kg":70,"route_id":"spin-studio","ftp_w":240}"#,
                0.1
            ),
            Action::Join {
                name: "Anna".into(),
                weight_kg: 70.0,
                route_id: Some("spin-studio".into()),
                ftp_w: Some(240.0),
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
                rider_key: None,
            }
        );
    }

    #[test]
    fn leave_after_join_is_an_action() {
        let mut s = session();
        assert!(is_error(&s.on_text(r#"{"type":"leave"}"#, 0.0), "hello_required"));
        s.on_text(HELLO, 0.1);
        assert!(is_error(&s.on_text(r#"{"type":"leave"}"#, 0.2), "join_required"));
        s.on_text(JOIN, 0.3);
        s.joined(5, DeviceKind::Trainer, 0.0);
        assert_eq!(s.on_text(r#"{"type":"leave"}"#, 0.4), Action::Leave);
    }

    #[test]
    fn join_can_carry_a_vehicle_code() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        assert!(matches!(
            s.on_text(
                r#"{"type":"join","name":"Anna","weight_kg":70,"vehicle_code":"abc234"}"#,
                0.1
            ),
            Action::Join { vehicle_code: Some(code), .. } if code == "abc234"
        ));
    }

    #[test]
    fn json_wrong_protocol_version_closes_the_connection() {
        let mut s = session();
        let action = s.on_text(r#"{"type":"hello","protocol_version":99}"#, 0.0);
        assert!(
            matches!(action, Action::ReplyAndClose(ServerMessage::Error { ref code, .. }) if code == "protocol_mismatch")
        );
    }

    #[test]
    fn json_messages_out_of_order_are_rejected() {
        let mut s = session();
        assert!(is_error(&s.on_text(JOIN, 0.0), "hello_required"));
        s.on_text(HELLO, 0.0);
        assert!(is_error(
            &s.on_text(r#"{"type":"telemetry","power":200}"#, 0.0),
            "join_required"
        ));
        s.joined(1, DeviceKind::Trainer, 0.0);
        assert!(is_error(&s.on_text(HELLO, 0.0), "already_joined"));
    }

    fn afk_session() -> Session {
        let mut s = session_with(ConnectionLimits {
            afk_timeout_s: 30.0,
            afk_reminder_s: 10.0,
            afk_answer_s: 5.0,
            ..ConnectionLimits::default()
        });
        s.on_text(HELLO, 0.0);
        s.on_text(JOIN, 0.0);
        s
    }

    fn warn(can_stay: bool) -> Option<AfkEvent> {
        Some(AfkEvent::Warn {
            leave_in_s: 5,
            can_stay,
        })
    }

    #[test]
    fn zero_power_telemetry_warns_after_the_timeout() {
        let mut s = afk_session();
        s.joined(1, DeviceKind::Trainer, 0.0);
        s.on_text(r#"{"type":"telemetry","power":0}"#, 10.0);
        assert_eq!(s.poll_afk(30.0), warn(true));
        assert!(s.afk_warning_open());
    }

    #[test]
    fn pedalling_postpones_the_warning() {
        let mut s = afk_session();
        s.joined(1, DeviceKind::Trainer, 0.0);
        s.on_text(r#"{"type":"telemetry","power":120}"#, 20.0);
        assert_eq!(s.poll_afk(30.0), None);
    }

    #[test]
    fn accepted_stay_is_reported() {
        let mut s = afk_session();
        s.joined(1, DeviceKind::Trainer, 0.0);
        assert_eq!(s.poll_afk(30.0), warn(true));
        assert_eq!(s.on_text(r#"{"type":"stay"}"#, 31.0), Action::Stayed);
        assert_eq!(s.on_text(r#"{"type":"stay"}"#, 32.0), Action::Ignore);
    }

    #[test]
    fn workout_riders_never_warn() {
        let mut s = afk_session();
        s.joined(1, DeviceKind::Workout, 0.0);
        assert_eq!(s.poll_afk(1e6), None);
    }

    #[test]
    fn reattached_rider_gets_a_fresh_clock() {
        let mut s = afk_session();
        s.joined(1, DeviceKind::Trainer, 0.0);
        s.joined(1, DeviceKind::Trainer, 100.0);
        assert_eq!(s.poll_afk(129.0), None);
        assert_eq!(s.poll_afk(130.0), warn(true));
    }

    #[test]
    fn json_garbage_is_answered_with_an_error() {
        let mut s = session();
        assert!(is_error(&s.on_text("{nope", 0.0), "bad_message"));
    }

    #[test]
    fn flooding_drops_messages_then_closes() {
        let mut s = session_with(ConnectionLimits {
            messages_per_second: 1.0,
            message_burst: 2.0,
            max_dropped: 3,
            ..ConnectionLimits::default()
        });
        s.on_text(HELLO, 0.0);
        s.on_text(JOIN, 0.0);
        s.joined(1, DeviceKind::Trainer, 0.0);
        let telemetry = r#"{"type":"telemetry","power":200}"#;
        for _ in 0..3 {
            assert_eq!(s.on_text(telemetry, 0.0), Action::Ignore);
        }
        assert!(is_error(&s.on_text(telemetry, 0.0), "rate_limited"));
    }

    #[test]
    fn a_steady_telemetry_stream_is_never_limited() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        s.on_text(JOIN, 0.0);
        s.joined(1, DeviceKind::Trainer, 0.0);
        for i in 0..10_000 {
            let action = s.on_text(r#"{"type":"telemetry","power":200}"#, 1.0 + f64::from(i) * 0.1);
            assert!(matches!(action, Action::Forward(_)), "message {i} was limited");
        }
    }

    /// A session that has joined on foot, as walker 3.
    fn on_foot() -> Session {
        let mut s = session();
        s.roaming(3, 0.0);
        s
    }

    fn yaw_after(yaw: &str) -> f64 {
        let text = format!(r#"{{"type":"roam","x":1,"y":2,"z":3,"yaw":{yaw},"mode":"walk","speed":1}}"#);
        match on_foot().on_text(&text, 1.0) {
            Action::Roam(roam) => roam.yaw,
            other => panic!("{other:?}"),
        }
    }

    #[test]
    fn a_walker_s_direction_is_passed_on_within_one_turn() {
        assert_eq!(yaw_after("-0.5"), -0.5);
        assert!((yaw_after("7") - (7.0 - std::f64::consts::TAU)).abs() < 1e-9);
        assert!(yaw_after("1e307").abs() < std::f64::consts::TAU);
    }

    #[test]
    fn a_silent_walker_is_closed_like_a_silent_rider() {
        let limits = ConnectionLimits::default();
        let s = on_foot();
        assert!(s.expired(limits.idle_timeout_s - 1.0).is_none());
        assert!(s.expired(limits.idle_timeout_s + 10.0).is_some());
    }

    /// A walker whose client reports `x` every five seconds until `until_s`.
    fn standing(until_s: f64, x: impl Fn(f64) -> f64) -> Session {
        let mut s = afk_session();
        s.roaming(3, 0.0);
        let mut now_s = 0.0;
        while now_s < until_s {
            let x = x(now_s);
            s.on_text(
                &format!(r#"{{"type":"roam","x":{x},"y":2,"z":3,"yaw":0,"mode":"stand","speed":0}}"#),
                now_s,
            );
            now_s += 5.0;
        }
        s
    }

    #[test]
    fn a_walker_who_stands_still_too_long_is_sent_away() {
        assert!(standing(25.0, |_| 1.0).expired(25.0).is_none());
        let end = standing(35.0, |_| 1.0).expired(35.0);
        assert!(matches!(end, Some(ServerMessage::Error { code, .. }) if code == "afk_timeout"));
    }

    #[test]
    fn a_walker_who_only_bobs_in_the_water_stands_still() {
        let end = standing(35.0, |now_s| 1.0 + 0.4 * now_s.sin()).expired(35.0);
        assert!(matches!(end, Some(ServerMessage::Error { code, .. }) if code == "afk_timeout"));
    }

    #[test]
    fn a_walker_who_moves_now_and_then_stays() {
        assert!(standing(100.0, |now_s| (now_s / 20.0).floor()).expired(100.0).is_none());
    }

    #[test]
    fn without_an_afk_limit_a_walker_may_stand_forever() {
        let mut s = standing(35.0, |_| 1.0);
        s.limits.afk_timeout_s = 0.0;
        assert!(s.expired(35.0).is_none());
    }

    #[test]
    fn surplus_positions_of_a_walker_are_dropped() {
        let mut s = on_foot();
        let text = r#"{"type":"roam","x":1,"y":2,"z":3,"yaw":0,"mode":"walk","speed":1}"#;
        let passed = (0..10)
            .filter(|_| matches!(s.on_text(text, 1.0), Action::Roam(_)))
            .count();
        assert_eq!(passed, 4);
    }

    #[test]
    fn a_walker_cheers_up_to_the_same_limit_as_a_rider() {
        let mut s = on_foot();
        let cheer = r#"{"type":"cheer","rider_id":7}"#;
        for _ in 0..CHEER_BURST as usize {
            assert_eq!(s.on_text(cheer, 1.0), Action::WalkerCheer { rider_id: 7 });
        }
        assert!(is_error(&s.on_text(cheer, 1.0), "cheer_rate_limited"));
    }

    #[test]
    fn reports_about_riders_and_walkers_share_one_limit() {
        let mut s = joined_session();
        let about_walker = r#"{"type":"report_walker","walker_id":4,"reason":"name"}"#;
        assert_eq!(
            s.on_text(about_walker, 1.0),
            Action::Forward(PlayerCommand::ReportWalker {
                walker_id: 4,
                reason: ReportReason::Name
            })
        );
        s.on_text(r#"{"type":"report","rider_id":7,"reason":"name"}"#, 1.0);
        s.on_text(about_walker, 1.0);
        assert!(is_error(&s.on_text(about_walker, 1.0), "report_rate_limited"));
    }

    #[test]
    fn a_report_is_forwarded_with_its_reason() {
        let mut s = joined_session();
        let report = r#"{"type":"report","rider_id":7,"reason":"name"}"#;
        assert!(matches!(
            s.on_text(report, 1.0),
            Action::Forward(PlayerCommand::Report {
                rider_id: 7,
                reason: ReportReason::Name
            })
        ));
    }

    #[test]
    fn cheers_are_forwarded_up_to_their_own_limit() {
        let mut s = joined_session();
        let cheer = r#"{"type":"cheer","rider_id":7}"#;
        for _ in 0..CHEER_BURST as usize {
            assert!(matches!(
                s.on_text(cheer, 1.0),
                Action::Forward(PlayerCommand::Cheer { rider_id: 7 })
            ));
        }
        assert!(is_error(&s.on_text(cheer, 1.0), "cheer_rate_limited"));
        assert!(matches!(s.on_text(cheer, 1.0 + CHEER_INTERVAL_S), Action::Forward(_)));
    }

    #[test]
    fn reports_have_their_own_slow_limit() {
        let mut s = joined_session();
        let report = r#"{"type":"report","rider_id":7,"reason":"chat"}"#;
        for _ in 0..REPORT_BURST as usize {
            assert!(matches!(s.on_text(report, 1.0), Action::Forward(_)));
        }
        assert!(is_error(&s.on_text(report, 1.0), "report_rate_limited"));
        assert!(matches!(s.on_text(report, 1.0 + REPORT_INTERVAL_S), Action::Forward(_)));
    }

    #[test]
    fn chat_has_its_own_slower_limit() {
        let mut s = session_with(ConnectionLimits {
            chat_burst: 2.0,
            chat_interval_s: 5.0,
            ..ConnectionLimits::default()
        });
        s.on_text(HELLO, 0.0);
        s.on_text(JOIN, 0.0);
        s.joined(1, DeviceKind::Trainer, 0.0);
        let chat = r#"{"type":"chat","text":"hi"}"#;
        assert!(matches!(s.on_text(chat, 1.0), Action::Forward(_)));
        assert!(matches!(s.on_text(chat, 1.0), Action::Forward(_)));
        assert!(is_error(&s.on_text(chat, 1.0), "chat_rate_limited"));
        assert!(matches!(s.on_text(chat, 6.5), Action::Forward(_)));
    }

    #[test]
    fn creating_and_boarding_vehicles_share_a_slow_limit() {
        // Against create/leave loops flooding the route and guessing boarding codes (#75).
        let mut s = session_with(ConnectionLimits {
            vehicle_burst: 2.0,
            vehicle_interval_s: 5.0,
            ..ConnectionLimits::default()
        });
        s.on_text(HELLO, 0.0);
        s.on_text(JOIN, 0.0);
        s.joined(1, DeviceKind::Trainer, 0.0);
        let create = r#"{"type":"create_vehicle","kind":"tandem"}"#;
        let board = r#"{"type":"board_vehicle","code":"ABC234"}"#;
        assert!(matches!(s.on_text(create, 1.0), Action::Forward(_)));
        assert!(matches!(s.on_text(board, 1.0), Action::Forward(_)));
        assert!(is_error(&s.on_text(board, 1.0), "vehicle_rate_limited"));
        assert!(is_error(&s.on_text(create, 1.0), "vehicle_rate_limited"));
        assert!(matches!(s.on_text(board, 6.5), Action::Forward(_)));
    }

    #[test]
    fn leaving_a_vehicle_is_never_limited() {
        let mut s = joined_session();
        let leave = r#"{"type":"leave_vehicle"}"#;
        for _ in 0..20 {
            assert!(matches!(s.on_text(leave, 1.0), Action::Forward(_)));
        }
    }

    fn joined_session() -> Session {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        s.on_text(JOIN, 0.1);
        s.joined(1, DeviceKind::Trainer, 0.0);
        s
    }

    #[test]
    fn a_workout_join_drops_vehicle_codes_and_resume_points() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        let join = r#"{"type":"join","name":"Anna","weight_kg":70,"device":"workout","pacer_wkg":2.2,"vehicle_code":"ABC","invite_code":"ABC","resume":{"route_id":"loop","distance_m":500}}"#;
        assert!(matches!(
            s.on_text(join, 0.1),
            Action::Join {
                device: DeviceKind::Workout,
                pacer_wkg: None,
                vehicle_code: None,
                invite_code: None,
                resume: None,
                ..
            }
        ));
    }

    #[test]
    fn a_workout_join_to_the_studio_is_refused() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        let join = r#"{"type":"join","name":"Anna","weight_kg":70,"device":"workout","route_id":"spin-studio"}"#;
        assert!(is_error(&s.on_text(join, 0.1), "unknown_route"));
    }

    #[test]
    fn an_unknown_exercise_is_refused() {
        let mut s = joined_session();
        assert!(is_error(
            &s.on_text(r#"{"type":"workout","exercise":"pullups"}"#, 0.2),
            "unknown_exercise"
        ));
    }

    #[test]
    fn a_look_is_forwarded_and_a_malformed_one_refused() {
        let mut s = joined_session();
        assert_eq!(
            s.on_text(r#"{"type":"look","look":"10a3z"}"#, 0.2),
            Action::Forward(PlayerCommand::Look {
                look: "10a3z".to_owned()
            })
        );
        for bad in [r#""""#, r#""Hello!""#, &format!(r#""{}""#, "a".repeat(49))] {
            let message = format!(r#"{{"type":"look","look":{bad}}}"#);
            assert!(is_error(&s.on_text(&message, 0.3), "invalid_look"), "{bad}");
        }
    }

    #[test]
    fn a_sided_exercise_forwards_its_side() {
        let mut s = joined_session();
        assert_eq!(
            s.on_text(r#"{"type":"workout","exercise":"pigeon","side":"left"}"#, 0.2),
            Action::Forward(PlayerCommand::Workout {
                exercise: Some(Exercise::Pigeon),
                side: Some(Side::Left)
            })
        );
    }

    #[test]
    fn a_sided_exercise_without_a_side_is_right() {
        let mut s = joined_session();
        assert_eq!(
            s.on_text(r#"{"type":"workout","exercise":"low_lunge"}"#, 0.2),
            Action::Forward(PlayerCommand::Workout {
                exercise: Some(Exercise::LowLunge),
                side: Some(Side::Right)
            })
        );
    }

    #[test]
    fn a_side_on_a_plain_exercise_or_rest_is_dropped() {
        let mut s = joined_session();
        assert_eq!(
            s.on_text(r#"{"type":"workout","exercise":"cobra","side":"left"}"#, 0.2),
            Action::Forward(PlayerCommand::Workout {
                exercise: Some(Exercise::Cobra),
                side: None
            })
        );
        assert_eq!(
            s.on_text(r#"{"type":"workout","exercise":null,"side":"left"}"#, 0.3),
            Action::Forward(PlayerCommand::Workout {
                exercise: None,
                side: None
            })
        );
    }

    #[test]
    fn an_unknown_side_is_refused() {
        let mut s = joined_session();
        assert!(is_error(
            &s.on_text(r#"{"type":"workout","exercise":"pigeon","side":"up"}"#, 0.2),
            "unknown_side"
        ));
    }

    #[test]
    fn a_known_exercise_and_null_are_forwarded() {
        let mut s = joined_session();
        assert_eq!(
            s.on_text(r#"{"type":"workout","exercise":"jumping_jacks"}"#, 0.2),
            Action::Forward(PlayerCommand::Workout {
                exercise: Some(Exercise::JumpingJacks),
                side: None
            })
        );
        assert_eq!(
            s.on_text(r#"{"type":"workout","exercise":null}"#, 0.3),
            Action::Forward(PlayerCommand::Workout {
                exercise: None,
                side: None
            })
        );
        assert_eq!(
            s.on_text(r#"{"type":"workout"}"#, 0.4),
            Action::Forward(PlayerCommand::Workout {
                exercise: None,
                side: None
            })
        );
    }

    #[test]
    fn slow_handshakes_and_idle_connections_expire() {
        let limits = ConnectionLimits {
            handshake_timeout_s: 10.0,
            idle_timeout_s: 30.0,
            ..ConnectionLimits::default()
        };
        let s = session_with(limits);
        assert_eq!(s.expired(5.0), None);
        assert!(matches!(s.expired(11.0), Some(ServerMessage::Error { ref code, .. }) if code == "handshake_timeout"));

        let mut s = session_with(limits);
        s.on_text(HELLO, 1.0);
        s.on_text(JOIN, 2.0);
        s.joined(1, DeviceKind::Trainer, 0.0);
        assert_eq!(s.expired(31.0), None, "joined connections only expire when idle");
        s.on_text(r#"{"type":"telemetry","power":0}"#, 40.0);
        assert_eq!(s.expired(69.0), None);
        assert!(matches!(s.expired(71.0), Some(ServerMessage::Error { ref code, .. }) if code == "idle_timeout"));
    }

    const KEY: &str = "0123456789abcdef0123456789abcdef"; // pragma: allowlist secret (a test placeholder)

    fn watch_json() -> String {
        format!(r#"{{"type":"watch","key":"{KEY}"}}"#)
    }

    #[test]
    fn pairing_needs_no_join() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        assert_eq!(
            s.on_text(
                &format!(r#"{{"type":"pair_offer","key":"{KEY}","name":"Tablet"}}"#),
                0.1
            ),
            Action::PairOffer {
                key: KEY.into(),
                name: "Tablet".into()
            }
        );
        assert_eq!(s.phase(), Phase::AwaitingJoin);
        assert_eq!(
            s.on_text(r#"{"type":"pair_claim","code":"ABC234"}"#, 0.2),
            Action::PairClaim { code: "ABC234".into() }
        );
        assert_eq!(s.phase(), Phase::AwaitingJoin);
    }

    #[test]
    fn an_offered_code_keeps_the_connection_open_until_it_expires() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        s.on_text(
            &format!(r#"{{"type":"pair_offer","key":"{KEY}","name":"Tablet"}}"#),
            1.0,
        );
        assert_eq!(s.expired(1.0 + PAIR_CODE_TTL_S), None);
        assert!(
            matches!(s.expired(1.0 + PAIR_CODE_TTL_S + 1.0), Some(ServerMessage::Error { ref code, .. }) if code == "pair_code_expired")
        );
    }

    #[test]
    fn watch_moves_to_watching() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        assert_eq!(
            s.on_text(&watch_json(), 0.1),
            Action::Watch {
                key: KEY.into(),
                view: WatchView::Data
            }
        );
        assert_eq!(s.phase(), Phase::Watching);
        let world = s.on_text(&format!(r#"{{"type":"watch","key":"{KEY}","view":"world"}}"#), 0.2);
        assert!(matches!(world, Action::Ignore));
    }

    #[test]
    fn a_watcher_cannot_ride() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        s.on_text(&watch_json(), 0.1);
        assert_eq!(s.on_text(r#"{"type":"telemetry","power":200}"#, 0.2), Action::Ignore);
        assert_eq!(s.on_text(JOIN, 0.3), Action::Ignore);
        assert_eq!(s.on_text(r#"{"type":"leave"}"#, 0.4), Action::Leave);
    }

    #[test]
    fn a_watcher_never_times_out() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        s.on_text(&watch_json(), 0.1);
        assert_eq!(s.expired(100_000.0), None);
        assert_eq!(s.poll_afk(100_000.0), None);
    }

    #[test]
    fn display_over_2048_bytes_is_dropped() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        s.on_text(JOIN, 0.1);
        s.joined(5, DeviceKind::Trainer, 0.0);
        let big = "x".repeat(2048);
        let too_big = format!(r#"{{"type":"display","data":{{"t":"{big}"}}}}"#);
        assert_eq!(s.on_text(&too_big, 1.0), Action::Ignore);
        let small = r#"{"type":"display","data":{"hr":120}}"#;
        assert_eq!(s.on_text(small, 2.0), Action::Display(serde_json::json!({"hr": 120})));
    }

    #[test]
    fn display_beyond_two_per_second_is_dropped() {
        let mut s = session();
        s.on_text(HELLO, 0.0);
        s.on_text(JOIN, 0.1);
        s.joined(5, DeviceKind::Trainer, 0.0);
        let display = r#"{"type":"display","data":{"hr":120}}"#;
        assert!(matches!(s.on_text(display, 1.0), Action::Display(_)));
        assert!(matches!(s.on_text(display, 1.0), Action::Display(_)));
        assert_eq!(s.on_text(display, 1.0), Action::Ignore);
        assert!(matches!(s.on_text(display, 1.5), Action::Display(_)));
    }

    #[test]
    fn a_bad_screen_key_is_refused() {
        for key in [
            "short",
            "0123456789ABCDEF0123456789ABCDEF", // pragma: allowlist secret (a test placeholder)
            "0123456789abcdef0123456789abcdeg",
        ] {
            let mut s = session();
            s.on_text(HELLO, 0.0);
            let offer = format!(r#"{{"type":"pair_offer","key":"{key}","name":"T"}}"#);
            assert!(is_error(&s.on_text(&offer, 0.1), "bad_screen_key"), "{key}");
            let watch = format!(r#"{{"type":"watch","key":"{key}"}}"#);
            assert!(is_error(&s.on_text(&watch, 0.2), "bad_screen_key"), "{key}");
            assert_eq!(s.phase(), Phase::AwaitingJoin);
            let join = format!(r#"{{"type":"join","name":"Anna","weight_kg":70,"screen_key":"{key}"}}"#);
            assert!(is_error(&s.on_text(&join, 0.3), "bad_screen_key"), "{key}");
        }
    }
}
