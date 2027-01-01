//! Async runtime around a [`Game`] (a route's [`crate::game::GameCore`] or the
//! [`crate::studio::StudioCore`]): a single task owns the game and is driven
//! by a fixed-rate timer and a command channel. Connections never touch the
//! game directly; they send [`Command`]s through a [`GameHandle`].

use crate::game::{JoinError, MessageSink, SinkClosed};
use crate::moderation::{Report, ReportReason};
use crate::obn::remote::RemoteEvent;
use crate::protocol::{BuddyHint, DeviceKind, EventInfoWire, Exercise, InputAction, ServerMessage, Side};
use crate::resume::JoinedRider;
use crate::session::Roam;
use openradlr_sim::RiderId;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tokio::sync::mpsc::error::TrySendError;
use tokio::sync::{mpsc, oneshot};
use tokio::time::MissedTickBehavior;

/// Sink that forwards messages to a connection's writer task.
pub struct ChannelSink(pub mpsc::Sender<ServerMessage>);

impl MessageSink for ChannelSink {
    fn deliver(&self, message: ServerMessage) -> Result<(), SinkClosed> {
        match self.0.try_send(message) {
            // A full buffer means a slow client; dropping a message is fine
            // because the next state broadcast supersedes it.
            Ok(()) | Err(TrySendError::Full(_)) => Ok(()),
            Err(TrySendError::Closed(_)) => Err(SinkClosed),
        }
    }
}

/// A continued ride resumes at a fixed distance. A pace partner moves until the join tick.
/// An invite code starts beside its rider, or as usual once it no longer works.
#[derive(Debug, Clone)]
pub enum RideStart {
    Resume(f64),
    Pacer(f64),
    Invite(String),
}

/// What the game loop needs from a world. Commands a world doesn't support
/// (races and lanes in the studio) are ignored by default.
pub trait Game: Send + 'static {
    fn tick_seconds(&self) -> f64;
    fn player_count(&self) -> usize;
    /// The routes this game rides, in order (none for the studio).
    fn route_ids(&self) -> Vec<String> {
        Vec::new()
    }
    /// Humans on each route of [`Game::route_ids`].
    fn players_per_route(&self) -> Vec<usize> {
        Vec::new()
    }
    /// Of those, the humans riding with phone paddles.
    fn phones_per_route(&self) -> Vec<usize> {
        Vec::new()
    }
    /// People without a trainer in the world of each route; not among the players.
    fn walkers_per_route(&self) -> Vec<usize> {
        Vec::new()
    }
    /// `ftp_w` is the rider's FTP and `level_w` their riding level, if the
    /// client sent them; `route_id` the
    /// route to ride (the game's first if `None`; the studio ignores it);
    /// `vehicle_code` the vehicle to board right away (the studio ignores it);
    /// `start` where to join on the route (ignored with a vehicle code and in the studio);
    /// `ferry` whether their app knows the ferry (the studio ignores it).
    #[allow(clippy::too_many_arguments)]
    fn join(
        &mut self,
        name: &str,
        weight_kg: f64,
        ftp_w: Option<f64>,
        level_w: Option<f64>,
        route_id: Option<&str>,
        vehicle_code: Option<&str>,
        start: Option<RideStart>,
        ferry: bool,
        sink: Box<dyn MessageSink>,
    ) -> Result<JoinedRider, JoinError>;
    fn leave(&mut self, rider_id: RiderId);
    /// Whether `epoch` is the rider's current connection; a connection that
    /// was taken over must not detach or remove the rider (#73).
    fn is_attached(&self, _rider_id: RiderId, _epoch: u64) -> bool {
        true
    }
    /// The rider's connection dropped; games without a grace period remove them.
    fn detach(&mut self, rider_id: RiderId) {
        self.leave(rider_id);
    }
    /// Hands the rider of a resume `token` to a new connection.
    fn reattach(&mut self, _token: &str, _sink: Box<dyn MessageSink>) -> Option<JoinedRider> {
        None
    }
    fn telemetry(&mut self, rider_id: RiderId, power: f64, cadence: Option<f64>);
    fn input(&mut self, _rider_id: RiderId, _action: InputAction) {}
    fn start_race(&mut self, _rider_id: RiderId, _laps: u32) {}
    fn join_race(&mut self, _rider_id: RiderId) {}
    fn leave_race(&mut self, _rider_id: RiderId) {}
    fn join_event(&mut self, _rider_id: RiderId, _event_id: &str, _team: Option<&str>, _category: Option<&str>) {}
    fn leave_event(&mut self, _rider_id: RiderId) {}
    /// The scheduled events of this game, for `/api/info`.
    fn event_infos(&self) -> Vec<EventInfoWire> {
        Vec::new()
    }
    /// The road to take at the next junction (`None`: the default).
    fn turn(&mut self, _rider_id: RiderId, _edge: Option<&str>) {}
    /// What the rider's power comes from (shown to others where it matters).
    fn set_device(&mut self, _rider_id: RiderId, _device: DeviceKind) {}
    /// Set during join and reattach, before a tick can send the next OpenBikeNet frame.
    fn set_share_effort(&mut self, _rider_id: RiderId, _share_effort: bool) {}
    /// Shows the spin studio's riders to this rider (the studio itself ignores it).
    fn set_buddy(&mut self, _rider_id: RiderId, _hint: BuddyHint) {}
    fn set_studio_riders(&mut self, _rider_id: RiderId) {}
    /// Starts a shared vehicle with the rider as captain.
    fn create_vehicle(&mut self, _rider_id: RiderId, _kind: &str, _seats: u8, _bots: bool) {}
    /// Answers with the code of the rider's invite link, refused to `blocked`.
    fn invite(&mut self, _rider_id: RiderId, _blocked: &[String]) {}
    fn board_vehicle(&mut self, _rider_id: RiderId, _code: &str) {}
    fn leave_vehicle(&mut self, _rider_id: RiderId) {}
    /// Parks (`on`) or unparks the rider (a pause, #89), at the rest spot `rest` if there is one (#335); the studio ignores it.
    fn pause(&mut self, _rider_id: RiderId, _on: bool, _rest: Option<&str>) {}
    /// The exercise a workout rider does now (`None`: rest); the studio ignores it.
    fn workout(&mut self, _rider_id: RiderId, _exercise: Option<Exercise>, _side: Option<Side>) {}
    /// The rider's look code (#25), passed on to others.
    fn set_look(&mut self, _rider_id: RiderId, _look: String) {}
    /// Cosmetic cycling tan from the join (#92).
    fn set_tan(&mut self, _rider_id: RiderId, _tan: u8) {}
    /// Puts a walker (on foot, no seat in the simulation) into the world of `route_id`;
    /// answers `roaming` through `sink` and returns the walker's id.
    fn roam_join(
        &mut self,
        _name: &str,
        _route_id: &str,
        _look: Option<String>,
        _sink: Box<dyn MessageSink>,
    ) -> Result<u64, JoinError> {
        Err(JoinError::UnknownRoute)
    }
    /// Where a walker is now.
    fn roam(&mut self, _walker_id: u64, _roam: Roam) {}
    /// A walker is gone.
    fn roam_leave(&mut self, _walker_id: u64) {}
    /// A walker's cheer for a rider, told to that rider only.
    fn walker_cheer(&mut self, _walker_id: u64, _cheered_id: RiderId) {}
    /// A rider's report about a walker, for the operator's log.
    fn report_walker(&mut self, _reporter_id: RiderId, _walker_id: u64, _reason: ReportReason) -> Option<Report> {
        None
    }
    /// Sends this rider the walkers of the world.
    fn set_walker_view(&mut self, _rider_id: RiderId) {}
    /// Lets this rider take the ferry.
    fn allow_ferry(&mut self, _rider_id: RiderId) {}
    fn chat(&mut self, rider_id: RiderId, text: &str);
    /// A cheer for one other rider (#260), told to that rider only.
    fn cheer(&mut self, rider_id: RiderId, cheered_id: RiderId);
    /// A rider's report about another rider, for the operator's log (App Store guideline 1.2).
    fn report(&mut self, reporter_id: RiderId, rider_id: RiderId, reason: ReportReason) -> Option<Report>;
    fn tick(&mut self);
    /// What the OpenBikeNet link reports; worlds without a shared route ignore it.
    fn remote(&mut self, _event: RemoteEvent) {}
}

pub enum Command {
    Join {
        name: String,
        pacer_wkg: Option<f64>,
        weight_kg: f64,
        ftp_w: Option<f64>,
        level_w: Option<f64>,
        route_id: Option<String>,
        vehicle_code: Option<String>,
        invite_code: Option<String>,
        start_m: Option<f64>,
        share_effort: bool,
        ferry: bool,
        sink: Box<dyn MessageSink>,
        reply: oneshot::Sender<Result<JoinedRider, JoinError>>,
    },
    /// The client left on purpose; ignored unless `epoch` is still current.
    Leave {
        rider_id: RiderId,
        epoch: u64,
    },
    /// The connection dropped; ignored unless `epoch` is still current.
    Detach {
        rider_id: RiderId,
        epoch: u64,
    },
    Reattach {
        token: String,
        share_effort: bool,
        sink: Box<dyn MessageSink>,
        reply: oneshot::Sender<Option<JoinedRider>>,
    },
    SetDevice {
        rider_id: RiderId,
        device: DeviceKind,
    },
    SetBuddy {
        rider_id: RiderId,
        hint: BuddyHint,
    },
    SetStudioRiders {
        rider_id: RiderId,
    },
    Telemetry {
        rider_id: RiderId,
        power: f64,
        cadence: Option<f64>,
    },
    Input {
        rider_id: RiderId,
        action: InputAction,
    },
    StartRace {
        rider_id: RiderId,
        laps: u32,
    },
    JoinRace {
        rider_id: RiderId,
    },
    LeaveRace {
        rider_id: RiderId,
    },
    JoinEvent {
        rider_id: RiderId,
        event_id: String,
        team: Option<String>,
        category: Option<String>,
    },
    LeaveEvent {
        rider_id: RiderId,
    },
    Turn {
        rider_id: RiderId,
        edge: Option<String>,
    },
    Chat {
        rider_id: RiderId,
        text: String,
    },
    Cheer {
        rider_id: RiderId,
        cheered_id: RiderId,
    },
    Report {
        reporter_id: RiderId,
        rider_id: RiderId,
        reason: ReportReason,
    },
    ReportWalker {
        reporter_id: RiderId,
        walker_id: u64,
        reason: ReportReason,
    },
    CreateVehicle {
        rider_id: RiderId,
        kind: String,
        seats: u8,
        bots: bool,
    },
    BoardVehicle {
        rider_id: RiderId,
        code: String,
    },
    Invite {
        rider_id: RiderId,
        blocked: Vec<String>,
    },
    LeaveVehicle {
        rider_id: RiderId,
    },
    Pause {
        rider_id: RiderId,
        on: bool,
        rest: Option<String>,
    },
    Workout {
        rider_id: RiderId,
        exercise: Option<Exercise>,
        side: Option<Side>,
    },
    /// The rider's look code (#25).
    Look {
        rider_id: RiderId,
        look: String,
    },
    SetTan {
        rider_id: RiderId,
        tan: u8,
    },
    /// Riders of other apps arriving or leaving on the shared route.
    Remote(RemoteEvent),
    RoamJoin {
        name: String,
        route_id: String,
        look: Option<String>,
        sink: Box<dyn MessageSink>,
        reply: oneshot::Sender<Result<u64, JoinError>>,
    },
    Roam {
        walker_id: u64,
        roam: Roam,
    },
    WalkerCheer {
        walker_id: u64,
        cheered_id: RiderId,
    },
    RoamLeave {
        walker_id: u64,
    },
    SetWalkerView {
        rider_id: RiderId,
    },
    AllowFerry {
        rider_id: RiderId,
    },
}

/// Cheap, cloneable handle to the running game.
#[derive(Clone)]
pub struct GameHandle {
    commands: mpsc::Sender<Command>,
    players: Arc<AtomicUsize>,
    /// The game's routes and who is on each.
    routes: Arc<[RouteCount]>,
    /// The game's scheduled events, refreshed about once a second.
    events: Arc<Mutex<Vec<EventInfoWire>>>,
}

/// Route id, humans on it, phone riders among them, and people without a trainer.
type RouteCount = (String, AtomicUsize, AtomicUsize, AtomicUsize);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct GameStopped;

/// A join targets the game alone or a specific pace partner within it.
/// Only the game loop can resolve the partner's current position.
pub struct JoinTarget<'a> {
    pub game: &'a GameHandle,
    pub pacer_wkg: Option<f64>,
    /// The code of an invite link, to start beside its rider.
    pub invite_code: Option<String>,
}

impl JoinTarget<'_> {
    #[allow(clippy::too_many_arguments)]
    pub async fn join(
        &self,
        name: String,
        weight_kg: f64,
        ftp_w: Option<f64>,
        level_w: Option<f64>,
        route_id: Option<String>,
        vehicle_code: Option<String>,
        start_m: Option<f64>,
        share_effort: bool,
        ferry: bool,
        sink: Box<dyn MessageSink>,
    ) -> Result<Result<JoinedRider, JoinError>, GameStopped> {
        let (reply, response) = oneshot::channel();
        let command = Command::Join {
            name,
            pacer_wkg: self.pacer_wkg,
            invite_code: self.invite_code.clone(),
            weight_kg,
            ftp_w,
            level_w,
            route_id,
            vehicle_code,
            start_m,
            share_effort,
            ferry,
            sink,
            reply,
        };
        self.game.send(command).await?;
        response.await.map_err(|_| GameStopped)
    }
}

impl GameHandle {
    /// Hands the rider of `token` to a new connection; `None` if the game
    /// doesn't hold them (any more).
    pub async fn reattach(
        &self,
        token: String,
        share_effort: bool,
        sink: Box<dyn MessageSink>,
    ) -> Result<Option<JoinedRider>, GameStopped> {
        let (reply, response) = oneshot::channel();
        self.send(Command::Reattach {
            token,
            share_effort,
            sink,
            reply,
        })
        .await?;
        response.await.map_err(|_| GameStopped)
    }

    /// Puts a walker into the world; the walker's id, or why not.
    pub async fn roam_join(
        &self,
        name: String,
        route_id: String,
        look: Option<String>,
        sink: Box<dyn MessageSink>,
    ) -> Result<Result<u64, JoinError>, GameStopped> {
        let (reply, response) = oneshot::channel();
        self.send(Command::RoamJoin {
            name,
            route_id,
            look,
            sink,
            reply,
        })
        .await?;
        response.await.map_err(|_| GameStopped)
    }

    pub async fn send(&self, command: Command) -> Result<(), GameStopped> {
        self.commands.send(command).await.map_err(|_| GameStopped)
    }

    pub fn player_count(&self) -> usize {
        self.players.load(Ordering::Relaxed)
    }

    /// The game's scheduled events (as of the last refresh).
    pub fn events(&self) -> Vec<EventInfoWire> {
        self.events.lock().map(|events| events.clone()).unwrap_or_default()
    }

    /// Whether both handles belong to the same game.
    pub fn same_game(&self, other: &GameHandle) -> bool {
        Arc::ptr_eq(&self.players, &other.players)
    }

    /// Humans riding route `route_id` in this game.
    pub fn players_on(&self, route_id: &str) -> usize {
        self.routes
            .iter()
            .find(|(id, ..)| id == route_id)
            .map_or(0, |(_, players, ..)| players.load(Ordering::Relaxed))
    }

    /// Humans on route `route_id` who ride with phone paddles.
    pub fn phones_on(&self, route_id: &str) -> usize {
        self.routes
            .iter()
            .find(|(id, ..)| id == route_id)
            .map_or(0, |(_, _, phones, _)| phones.load(Ordering::Relaxed))
    }

    /// People without a trainer in the world of route `route_id`.
    pub fn walkers_on(&self, route_id: &str) -> usize {
        self.routes
            .iter()
            .find(|(id, ..)| id == route_id)
            .map_or(0, |(.., walkers)| walkers.load(Ordering::Relaxed))
    }
}

/// Starts the game loop on the current Tokio runtime.
pub fn spawn_game(core: impl Game) -> GameHandle {
    let (commands, receiver) = mpsc::channel(1024);
    let players = Arc::new(AtomicUsize::new(0));
    let routes: Arc<[RouteCount]> = core
        .route_ids()
        .into_iter()
        .map(|id| (id, AtomicUsize::new(0), AtomicUsize::new(0), AtomicUsize::new(0)))
        .collect();
    let events = Arc::new(Mutex::new(core.event_infos()));
    tokio::spawn(run(
        core,
        receiver,
        Arc::clone(&players),
        Arc::clone(&routes),
        Arc::clone(&events),
    ));
    GameHandle {
        commands,
        players,
        routes,
        events,
    }
}

async fn run<G: Game>(
    mut core: G,
    mut commands: mpsc::Receiver<Command>,
    players: Arc<AtomicUsize>,
    routes: Arc<[RouteCount]>,
    events: Arc<Mutex<Vec<EventInfoWire>>>,
) {
    let mut since_refresh_s = 0.0;
    let mut interval = tokio::time::interval(Duration::from_secs_f64(core.tick_seconds()));
    interval.set_missed_tick_behavior(MissedTickBehavior::Skip);

    loop {
        tokio::select! {
            _ = interval.tick() => {
                core.tick();
                since_refresh_s += core.tick_seconds();
                if since_refresh_s >= 1.0 {
                    since_refresh_s = 0.0;
                    if let Ok(mut snapshot) = events.lock() {
                        *snapshot = core.event_infos();
                    }
                }
            }
            command = commands.recv() => match command {
                Some(command) => apply(&mut core, command),
                None => break,
            },
        }
        players.store(core.player_count(), Ordering::Relaxed);
        if !routes.is_empty() {
            let phones = core.phones_per_route();
            let walkers = core.walkers_per_route();
            for (i, ((_, slot, phone_slot, walker_slot), count)) in
                routes.iter().zip(core.players_per_route()).enumerate()
            {
                slot.store(count, Ordering::Relaxed);
                phone_slot.store(phones.get(i).copied().unwrap_or(0), Ordering::Relaxed);
                walker_slot.store(walkers.get(i).copied().unwrap_or(0), Ordering::Relaxed);
            }
        }
    }
    tracing::info!("game loop stopped");
}

pub(crate) fn apply<G: Game>(core: &mut G, command: Command) {
    match command {
        Command::Join {
            name,
            pacer_wkg,
            invite_code,
            weight_kg,
            ftp_w,
            level_w,
            route_id,
            vehicle_code,
            start_m,
            share_effort,
            ferry,
            sink,
            reply,
        } => {
            let result = core.join(
                &name,
                weight_kg,
                ftp_w,
                level_w,
                route_id.as_deref(),
                vehicle_code.as_deref(),
                start_m
                    .map(RideStart::Resume)
                    .or_else(|| invite_code.map(RideStart::Invite))
                    .or_else(|| pacer_wkg.map(RideStart::Pacer)),
                ferry,
                sink,
            );
            if let Ok(joined) = result {
                core.set_share_effort(joined.rider_id, share_effort);
                tracing::info!(rider_id = joined.rider_id, name = %name, "rider joined");
            }
            let _ = reply.send(result);
        }
        Command::Leave { rider_id, epoch } => {
            if core.is_attached(rider_id, epoch) {
                core.leave(rider_id);
                tracing::info!(rider_id, "rider left");
            }
        }
        Command::Detach { rider_id, epoch } => {
            if core.is_attached(rider_id, epoch) {
                core.detach(rider_id);
                tracing::info!(rider_id, "rider detached");
            }
        }
        Command::Reattach {
            token,
            share_effort,
            sink,
            reply,
        } => {
            let joined = core.reattach(&token, sink);
            if let Some(joined) = joined {
                core.set_share_effort(joined.rider_id, share_effort);
                tracing::info!(rider_id = joined.rider_id, "rider reattached");
            }
            let _ = reply.send(joined);
        }
        Command::SetDevice { rider_id, device } => core.set_device(rider_id, device),
        Command::SetBuddy { rider_id, hint } => core.set_buddy(rider_id, hint),
        Command::SetStudioRiders { rider_id } => core.set_studio_riders(rider_id),
        Command::Telemetry {
            rider_id,
            power,
            cadence,
        } => core.telemetry(rider_id, power, cadence),
        Command::Input { rider_id, action } => core.input(rider_id, action),
        Command::StartRace { rider_id, laps } => core.start_race(rider_id, laps),
        Command::JoinRace { rider_id } => core.join_race(rider_id),
        Command::LeaveRace { rider_id } => core.leave_race(rider_id),
        Command::JoinEvent {
            rider_id,
            event_id,
            team,
            category,
        } => core.join_event(rider_id, &event_id, team.as_deref(), category.as_deref()),
        Command::LeaveEvent { rider_id } => core.leave_event(rider_id),
        Command::Turn { rider_id, edge } => core.turn(rider_id, edge.as_deref()),
        Command::Chat { rider_id, text } => core.chat(rider_id, &text),
        Command::Cheer { rider_id, cheered_id } => core.cheer(rider_id, cheered_id),
        Command::Report {
            reporter_id,
            rider_id,
            reason,
        } => {
            if let Some(report) = core.report(reporter_id, rider_id, reason) {
                report.log();
            }
        }
        Command::ReportWalker {
            reporter_id,
            walker_id,
            reason,
        } => {
            if let Some(report) = core.report_walker(reporter_id, walker_id, reason) {
                report.log();
            }
        }
        Command::CreateVehicle {
            rider_id,
            kind,
            seats,
            bots,
        } => core.create_vehicle(rider_id, &kind, seats, bots),
        Command::BoardVehicle { rider_id, code } => core.board_vehicle(rider_id, &code),
        Command::Invite { rider_id, blocked } => core.invite(rider_id, &blocked),
        Command::LeaveVehicle { rider_id } => core.leave_vehicle(rider_id),
        Command::Pause { rider_id, on, rest } => core.pause(rider_id, on, rest.as_deref()),
        Command::Workout {
            rider_id,
            exercise,
            side,
        } => core.workout(rider_id, exercise, side),
        Command::Look { rider_id, look } => core.set_look(rider_id, look),
        Command::SetTan { rider_id, tan } => core.set_tan(rider_id, tan),
        Command::Remote(event) => core.remote(event),
        Command::RoamJoin {
            name,
            route_id,
            look,
            sink,
            reply,
        } => {
            let result = core.roam_join(&name, &route_id, look, sink);
            if let Ok(walker_id) = result {
                tracing::info!(walker_id, name = %name, "walker joined");
            }
            let _ = reply.send(result);
        }
        Command::Roam { walker_id, roam } => core.roam(walker_id, roam),
        Command::WalkerCheer { walker_id, cheered_id } => core.walker_cheer(walker_id, cheered_id),
        Command::RoamLeave { walker_id } => {
            core.roam_leave(walker_id);
            tracing::info!(walker_id, "walker left");
        }
        Command::SetWalkerView { rider_id } => core.set_walker_view(rider_id),
        Command::AllowFerry { rider_id } => core.allow_ferry(rider_id),
    }
}
