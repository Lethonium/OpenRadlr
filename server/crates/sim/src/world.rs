//! The world: every rider of a map, advanced in fixed time steps.
//!
//! The world is the single source of truth for positions and speeds. Humans
//! only contribute raw telemetry (power, cadence); bots contribute generated
//! power. Both run through identical physics.
//!
//! A world holds one or more routes (ADR 0010, #14): the routes of one map
//! share its roads. Each rider rides one route; where routes share a road,
//! riders going the same way draft each other whatever their route. Races,
//! markers and laps stay per route.
//!
//! With the map's road network, riders can turn at junctions (#15): onto a
//! road another route rides that way, they ride that route from there;
//! onto any other road they ride off-route, road by road, straight on unless
//! they pick another way.

use crate::bot::{
    pack_levels, BotBrain, BotProfile, BotSituation, BotTuning, LaneView, LineAhead, LineKind, Passer,
    DEFAULT_LEVEL_WKG,
};
use crate::category::{wave_starts, Category};
use crate::drafting::DraftParams;
use crate::names;
use crate::network::{Network, RoadKey};
use crate::physics::{self, Body, PhysicsParams, RiderPhysics, StepInput};
use crate::race::{Race, RaceError, RaceEvent, RacePhase, RaceWave};
use crate::rng::{RandomSource, SplitMix64};
use crate::route::{MarkerKind, Route};
use crate::sharing::SharingTuning;
use crate::spacing::SpacingParams;
use crate::vehicle::{Vehicle, VehicleId, VehicleKind, VehicleParams};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt;

use roam::Pool;
pub use roam::Ridden;

mod buddy;
mod crossing;
mod ferry;
mod roam;
mod vehicles;

pub use crossing::Bound;
pub use ferry::FerryRide;

pub type RiderId = u32;

/// A route of the world, by its place in [`World::routes`].
pub type RouteIndex = usize;

/// Tunables of the simulation. Everything has a sensible default.
#[derive(Debug, Clone, PartialEq)]
pub struct SimConfig {
    /// Humans plus bots the world keeps riding on every route
    /// (`OPENRADLR_TARGET_RIDERS`; 0: no bots at all).
    pub target_riders: usize,
    /// One loop on the server hosts the pace partners (#210).
    pub pacer_route: Option<String>,
    /// Ids of routes that never get bots, not even for events (tracks shared
    /// with other apps): their riders are humans only.
    pub routes_without_bots: Vec<String>,
    /// Bots belong to the map's roads instead of to one route: spread by the
    /// kilometre and choosing their way at junctions (ADR 0063).
    pub bots_roam: bool,
    /// Bots every human riding a route keeps around them: up to
    /// `company_radius_m` ahead or `company_behind_m` behind. They come out
    /// of the route's `target_riders`: far bots make room, the count stays.
    pub bots_near_human: usize,
    /// How far ahead along the route a bot keeps a human company.
    pub company_radius_m: f64,
    /// How far behind a bot still keeps a human company: those further back
    /// are passed and gone, and a new group takes their place ahead.
    pub company_behind_m: f64,
    /// New bots appear at least this far from every human (out of sight).
    pub spawn_clear_m: f64,
    pub physics: PhysicsParams,
    pub draft: DraftParams,
    /// How close riders get in a lane, passing, and start line-up rows.
    pub spacing: SpacingParams,
    pub bot_tuning: BotTuning,
    /// Seconds needed to move over by one lane.
    pub lane_change_s: f64,
    /// Without telemetry for this long, a human rider stops pedalling.
    pub telemetry_timeout_s: f64,
    pub race_countdown_s: f64,
    pub max_race_laps: u32,
    /// Surplus bots only leave when no human is closer than this.
    pub bot_despawn_distance_m: f64,
    pub max_power_watts: f64,
    /// Share of bots that enter a race when it is announced (the rest keep free riding).
    pub bot_race_share: f64,
    /// Bots an event adds per human entrant.
    pub bots_per_entrant: usize,
    /// Most bots an event adds (a bots-only event gets half of this).
    pub max_event_bots: usize,
    pub sharing: SharingTuning,
    pub vehicles: VehicleParams,
    /// Deceleration (m/s²) holding a parked rider at a stop, even downhill.
    pub park_brake_mps2: f64,
    /// How far past the rightmost lane (in lanes) a parked rider pulls over.
    pub park_lane_offset: f64,
}

impl Default for SimConfig {
    fn default() -> Self {
        Self {
            target_riders: 12,
            pacer_route: None,
            routes_without_bots: Vec::new(),
            bots_roam: false,
            bots_near_human: 6,
            company_radius_m: 1500.0,
            company_behind_m: 400.0,
            spawn_clear_m: 350.0,
            physics: PhysicsParams::default(),
            draft: DraftParams::default(),
            spacing: SpacingParams::default(),
            bot_tuning: BotTuning::default(),
            lane_change_s: 1.0,
            telemetry_timeout_s: 3.0,
            race_countdown_s: 10.0,
            max_race_laps: 20,
            bot_despawn_distance_m: 200.0,
            max_power_watts: 2500.0,
            bot_race_share: 0.6,
            bots_per_entrant: 4,
            max_event_bots: 24,
            sharing: SharingTuning::default(),
            vehicles: VehicleParams::default(),
            park_brake_mps2: 3.0,
            park_lane_offset: 0.7,
        }
    }
}

impl SimConfig {
    /// Whether `route` may have bots. They can't take a ferry, so never where one is part of the route.
    fn has_bots(&self, route: &Route) -> bool {
        route.gaps().is_empty() && !self.routes_without_bots.iter().any(|id| id == route.id())
    }
}

#[derive(Debug, Clone)]
pub enum Controller {
    Human { seconds_since_telemetry: f64 },
    Bot(Box<BotBrain>),
}

/// Where a parked rider takes a break: a rest spot the riders' clients know, and their seat there.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Rest {
    pub spot: String,
    /// Counts from 0; the lowest one free when the rider asked.
    pub seat: u8,
}

#[derive(Debug, Clone)]
pub struct Rider {
    pub id: RiderId,
    pub name: String,
    pub controller: Controller,
    pub mass_kg: f64,
    /// The route this rider rides.
    pub route: RouteIndex,
    /// Position on the route's lap, in `[0, route length)`.
    pub position: f64,
    /// Total distance ridden since joining.
    pub odometer: f64,
    /// Current, continuous lane position.
    pub lane: f64,
    pub target_lane: u8,
    pub speed: f64,
    pub power: f64,
    pub cadence: Option<f64>,
    /// Odometer reading at the race start, if this rider takes part in the race.
    pub race_start_odometer: Option<f64>,
    pub race_finished: bool,
    /// The wave this rider starts in; held on the line until its start.
    pub race_wave: Option<RaceWave>,
    /// The team's first entrant identifies its slipstream for this trial, even if they leave.
    pub draft_team: Option<RiderId>,
    /// Riding the network away from any route (`position` then counts the
    /// metres since leaving it).
    pub off_route: Option<OffRoute>,
    /// The road picked for the next junction, if not the default.
    pub turn: Option<RoadKey>,
    /// On the way across a gap of their route, by ferry or round by road: where it leads back to.
    pub bound: Option<Bound>,
    /// A human's riding level in W/kg; `None` for bots (and until set).
    pub level_wkg: Option<f64>,
    /// Riding in a group ride (bots then ride a steady pace; no despawning).
    pub in_group_ride: bool,
    /// Watts added to (or taken from) the power the physics sees; `power` stays the real one.
    pub power_adjust: f64,
    /// Turning is locked (an event holds the rider on the route).
    pub turns_locked: bool,
    /// Paused (#89): braked to a stop on the shoulder, power ignored, out of the draft.
    pub parked: bool,
    /// Taking the break at a rest spot (#335); only while parked.
    pub rest: Option<Rest>,
    /// Taking the ferry (#337): waits at its pier, is on board or has just landed. Parked meanwhile.
    pub ferry: Option<FerryRide>,
    /// Their app knows the ferry (see [`World::allow_ferry`]).
    pub may_ferry: bool,
    /// Doing a workout (#77): permanently parked at the start, never entered in a race.
    pub workout: bool,
    /// Seconds held behind a slower rider with no free lane to pass in (see [`SpacingParams::squeeze_after_s`]).
    pub boxed_s: f64,
    /// How much faster than the rider ahead this rider could ride out of its
    /// draft, averaged (m/s², see [`SpacingParams::pass_smooth_s`]).
    pub pass_urge: f64,
    /// Acceleration in the last tick (m/s²): what a rider behind compares itself with.
    pub accel: f64,
}

/// A rider off their route: the road they ride and how far into it.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct OffRoute {
    pub road: RoadKey,
    pub offset: f64,
}

impl Rider {
    pub fn is_bot(&self) -> bool {
        matches!(self.controller, Controller::Bot(_))
    }

    pub fn pacer_wkg(&self) -> Option<f64> {
        match &self.controller {
            Controller::Bot(brain) => brain.profile().pacer_wkg,
            Controller::Human { .. } => None,
        }
    }

    /// Whether the rider is still held on the line, `clock_s` into the race of their route.
    pub fn waits_for_wave(&self, clock_s: Option<f64>) -> bool {
        self.race_wave
            .zip(clock_s)
            .is_some_and(|(wave, clock)| clock < wave.starts_at_s)
    }

    /// Distance ridden in the current race, if participating.
    pub fn race_distance(&self) -> Option<f64> {
        self.race_start_odometer.map(|start| self.odometer - start)
    }
}

/// Where a rider is on the road network: the road, the riding direction
/// (1 along the road's points, -1 back) and the metres along the road from
/// where the rider entered it.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct RoadPosition<'a> {
    pub edge: &'a str,
    pub dir: i8,
    pub offset: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub enum WorldEvent {
    RiderJoined {
        rider_id: RiderId,
        name: String,
        is_bot: bool,
        route: RouteIndex,
    },
    RiderLeft {
        rider_id: RiderId,
        name: String,
        route: RouteIndex,
    },
    Race {
        route: RouteIndex,
        event: RaceEvent,
    },
    Vehicle {
        id: VehicleId,
        route: RouteIndex,
        change: VehicleChange,
    },
}

/// What happened to a vehicle.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VehicleChange {
    Created,
    Boarded(RiderId),
    Left(RiderId),
    CaptainChanged(RiderId),
    Dissolved { code: String },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum WorldError {
    UnknownRider(RiderId),
    UnknownRoute(RouteIndex),
    UnknownPacer,
    NotHuman(RiderId),
    Race(RaceError),
    /// No such road at the junction ahead (or the world has no network).
    NoSuchTurn,
    /// Race entrants stay on the route.
    Racing,
    /// Races are ridden on a route, not off it.
    OffRoute,
    /// An event is scheduled on the route: no manual races.
    EventScheduled,
    /// On a route with a ferry in it: nobody races there, and nobody gets on it whose app doesn't know the ferry.
    Crossing,
    NoSuchVehicle,
    VehicleFull,
    /// Only the captain steers.
    NotCaptain,
    AlreadyAboard,
    /// Entered in a race or event (or seated, when trying to enter one).
    InEvent,
    /// A vehicle kind with a seat count it can't have.
    BadSeatCount,
    /// Pausing isn't possible in a race, an event or a vehicle.
    PauseRejected,
    /// Nobody gets off the ferry at sea, or into a vehicle while taking it.
    OnBoard,
}

impl fmt::Display for WorldError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            WorldError::UnknownRider(id) => write!(f, "unknown rider {id}"),
            WorldError::UnknownRoute(index) => write!(f, "unknown route {index}"),
            WorldError::UnknownPacer => write!(f, "no pacer at this pace on this route"),
            WorldError::NotHuman(id) => write!(f, "rider {id} is not controlled by a human"),
            WorldError::Race(e) => write!(f, "{e}"),
            WorldError::NoSuchTurn => write!(f, "there is no such road at the next junction"),
            WorldError::Racing => write!(f, "race entrants can't turn off their route"),
            WorldError::OffRoute => write!(f, "races are ridden on a route: ride back onto one first"),
            WorldError::EventScheduled => write!(f, "an event is scheduled on this route"),
            WorldError::Crossing => write!(f, "not possible on a route with a ferry crossing"),
            WorldError::NoSuchVehicle => write!(f, "there is no such vehicle"),
            WorldError::VehicleFull => write!(f, "the vehicle has no free seat"),
            WorldError::NotCaptain => write!(f, "only the captain steers the vehicle"),
            WorldError::AlreadyAboard => write!(f, "already aboard a vehicle"),
            WorldError::InEvent => write!(f, "riders in a race or event can't use a vehicle"),
            WorldError::BadSeatCount => write!(f, "the vehicle has an invalid number of seats"),
            WorldError::PauseRejected => write!(f, "pausing isn't possible in a race, an event or a vehicle"),
            WorldError::OnBoard => write!(f, "not possible while taking the ferry"),
        }
    }
}

impl std::error::Error for WorldError {}

/// A route's walk step as the world needs it for drafting.
#[derive(Debug, Clone, Copy)]
struct Step {
    key: RoadKey,
    length: f64,
}

/// Snapshot of a rider's surroundings, taken before the physics step so that
/// every rider sees the same state regardless of iteration order.
#[derive(Debug, Clone, Copy)]
struct Slot {
    id: RiderId,
    route: RouteIndex,
    on_route: bool,
    position: f64,
    lane: f64,
    /// The lane it is moving to (its lane once settled).
    target_lane: f64,
    speed: f64,
    accel: f64,
    /// Lanes either side of `lane` that this slot blocks when others test
    /// whether they ride in its lane (`draft.lane_tolerance` for a rider).
    half_width: f64,
    /// A beer bike: lanes exactly `half_width` away count as its lane, both
    /// for riders behind it and for it behind others.
    wide: bool,
    /// The draft curve for riders behind this slot.
    draft: DraftParams,
    draft_team: Option<RiderId>,
    /// The road under the rider, how far along it, and the road after it.
    road: Option<(Step, f64, RoadKey)>,
    /// That next road is a pick, not the one its route takes.
    leaves_plan: bool,
    /// Its route rides the road under it, or the next, more than once.
    twice: bool,
    human: bool,
}

/// What a bot sees around it in one step (see `World::bot_surroundings`).
#[derive(Debug, Clone, Copy, Default)]
struct Surroundings {
    buddy_power: Option<f64>,
    line_ahead: Option<LineAhead>,
    passer: Option<Passer>,
    wheel_behind: bool,
    gap_ahead_m: Option<f64>,
    human_m: Option<f64>,
    waiting_for_group: bool,
    leave_group: bool,
}

/// The race of one route and who is entered in it.
struct RouteRace {
    race: Race,
    /// An event is scheduled: manual races are refused.
    reserved: bool,
    /// Riders entered in the announced or running race. Everybody else keeps free riding.
    entrants: BTreeSet<RiderId>,
}

/// Where a new rider enters the road, and how fast.
struct JoinSpot {
    position: f64,
    lane: f64,
    target_lane: u8,
    speed: f64,
}

pub struct World {
    routes: Vec<Route>,
    /// The map's road network; without one nobody can turn.
    network: Option<Network>,
    /// Road names by interned index (the network's roads first, in its order).
    road_names: Vec<String>,
    /// Per route, its walk's steps with interned roads (empty off the network).
    steps: Vec<Vec<Step>>,
    /// Per route, whether it rides any road twice in the same direction.
    repeats: Vec<bool>,
    /// Per route, the ferries that are part of it.
    crossings: Vec<Vec<crossing::Crossing>>,
    /// The roads the bots roam, where they do ([`SimConfig::bots_roam`]).
    ridden: Option<Ridden>,
    ways: BTreeMap<RiderId, roam::Way>,
    config: SimConfig,
    riders: BTreeMap<RiderId, Rider>,
    buddies: BTreeMap<RiderId, buddy::Buddy>,
    next_id: RiderId,
    races: Vec<RouteRace>,
    rng: Box<dyn RandomSource>,
    /// Draws boarding codes. Kept apart from `rng`, whose seed is logged and
    /// may be fixed: a server sets an unpredictable one (`set_code_source`).
    code_rng: Box<dyn RandomSource>,
    events: Vec<WorldEvent>,
    vehicles: BTreeMap<VehicleId, Vehicle>,
    /// The vehicle each seated rider (captain and bots included) sits in.
    seat_of: BTreeMap<RiderId, VehicleId>,
    next_vehicle_id: VehicleId,
    next_group: u32,
    /// Seconds into the ferries' round; `None` until the server says it.
    ferry_round_s: Option<f64>,
}

impl World {
    /// Creates a world on one route and immediately fills it with bots.
    pub fn new(route: Route, config: SimConfig, rng: Box<dyn RandomSource>) -> Self {
        Self::with_routes(vec![route], config, rng)
    }

    /// Creates a world on the routes of one map (they share roads by their
    /// walks' road ids) and fills every route with bots.
    ///
    /// # Panics
    /// If `routes` is empty.
    pub fn with_routes(routes: Vec<Route>, config: SimConfig, rng: Box<dyn RandomSource>) -> Self {
        Self::with_network(routes, None, config, rng)
    }

    /// Like [`World::with_routes`], on the map's road network: riders can
    /// turn at its junctions.
    ///
    /// # Panics
    /// If `routes` is empty.
    pub fn with_network(
        routes: Vec<Route>,
        network: Option<Network>,
        config: SimConfig,
        rng: Box<dyn RandomSource>,
    ) -> Self {
        assert!(!routes.is_empty(), "a world needs at least one route");
        let mut road_names: Vec<String> = network
            .iter()
            .flat_map(|net| (0..net.len() as u32).map(|i| net.edge(i).id().to_owned()))
            .collect();
        let steps = routes
            .iter()
            .map(|route| {
                route
                    .walk()
                    .iter()
                    .map(|step| {
                        let edge = match road_names.iter().position(|name| *name == step.edge) {
                            Some(index) => index as u32,
                            None => {
                                road_names.push(step.edge.clone());
                                road_names.len() as u32 - 1
                            }
                        };
                        Step {
                            key: (edge, step.dir),
                            length: step.length,
                        }
                    })
                    .collect()
            })
            .collect();
        let steps: Vec<Vec<Step>> = steps;
        let has_bots: Vec<bool> = routes.iter().map(|r| config.has_bots(r)).collect();
        let ridden = network
            .as_ref()
            .filter(|_| config.bots_roam)
            .map(|network| Ridden::new(network, &routes, &steps, &has_bots));
        let repeats = steps
            .iter()
            .map(|steps| steps.iter().map(|s| s.key).collect::<BTreeSet<_>>().len() < steps.len())
            .collect();
        let crossings = routes
            .iter()
            .zip(&steps)
            .map(|(route, steps)| {
                let network = network.as_ref();
                network.map_or_else(Vec::new, |network| crossing::Crossing::all(route, steps, network))
            })
            .collect();
        let races = routes
            .iter()
            .map(|_| RouteRace {
                race: Race::new(config.race_countdown_s, config.max_race_laps),
                reserved: false,
                entrants: BTreeSet::new(),
            })
            .collect();
        let mut world = Self {
            routes,
            network,
            road_names,
            steps,
            repeats,
            crossings,
            ridden,
            ways: BTreeMap::new(),
            config,
            riders: BTreeMap::new(),
            buddies: BTreeMap::new(),
            next_id: 1,
            races,
            rng,
            code_rng: Box::new(SplitMix64::new(0x0C0D_E5EE_D000_0001)),
            events: Vec::new(),
            vehicles: BTreeMap::new(),
            seat_of: BTreeMap::new(),
            next_vehicle_id: 1,
            next_group: 1,
            ferry_round_s: None,
        };
        if let Some(route) = world.config.pacer_route.as_deref().and_then(|id| world.route_index(id)) {
            world.spawn_pacers(route);
        }
        world.balance_population();
        world
    }

    pub fn routes(&self) -> &[Route] {
        &self.routes
    }

    /// # Panics
    /// If there is no route `index`.
    pub fn route(&self, index: RouteIndex) -> &Route {
        &self.routes[index]
    }

    /// The index of the route with `id`.
    pub fn route_index(&self, id: &str) -> Option<RouteIndex> {
        self.routes.iter().position(|route| route.id() == id)
    }

    pub fn config(&self) -> &SimConfig {
        &self.config
    }

    /// The race of route `index`.
    ///
    /// # Panics
    /// If there is no route `index`.
    pub fn race(&self, index: RouteIndex) -> &Race {
        &self.races[index].race
    }

    pub fn riders(&self) -> impl Iterator<Item = &Rider> {
        self.riders.values()
    }

    pub fn rider(&self, id: RiderId) -> Option<&Rider> {
        self.riders.get(&id)
    }

    /// The numbers a rider is ridden with on a solo bike.
    pub fn rider_physics(&self, id: RiderId) -> Option<RiderPhysics> {
        self.rider(id)
            .map(|r| physics::rider_physics(&self.config.physics, r.mass_kg))
    }

    /// Sets a human's riding level in W/kg; new bots are matched to it.
    pub fn set_level(&mut self, id: RiderId, level_wkg: f64) -> Result<(), WorldError> {
        let rider = self.riders.get_mut(&id).ok_or(WorldError::UnknownRider(id))?;
        if rider.is_bot() {
            return Err(WorldError::NotHuman(id));
        }
        rider.level_wkg = Some(level_wkg);
        if let Some(vehicle) = self.seat_of.get(&id).copied() {
            self.relevel_seat_bots(vehicle);
        }
        Ok(())
    }

    /// The riding levels (W/kg) of the humans who have one.
    pub fn human_levels(&self) -> Vec<f64> {
        self.riders.values().filter_map(|r| r.level_wkg).collect()
    }

    pub fn human_count(&self) -> usize {
        self.riders.values().filter(|r| !r.is_bot()).count()
    }

    pub fn bot_count(&self) -> usize {
        self.riders.values().filter(|r| r.is_bot()).count()
    }

    /// Horizontal position of a rider (metres east and north, map coordinates).
    pub fn rider_xy(&self, rider: &Rider) -> (f64, f64) {
        self.roads().xy(rider)
    }

    fn roads(&self) -> Roads<'_> {
        Roads {
            routes: &self.routes,
            steps: &self.steps,
            network: self.network.as_ref(),
            ferry_round_s: self.ferry_round_s,
            crossings: &self.crossings,
            seat_of: &self.seat_of,
        }
    }

    /// The road under a rider, if its route lies on a road network (or the
    /// rider rides off-route).
    pub fn road_of(&self, rider: &Rider) -> Option<RoadPosition<'_>> {
        let (key, offset) = self.roads().current(rider)?;
        Some(RoadPosition {
            edge: &self.road_names[key.0 as usize],
            dir: key.1,
            offset,
        })
    }

    /// The road a rider takes at the next junction: the one they picked, or
    /// their route's (straight on off-route). `None` off the network.
    pub fn next_road_of(&self, rider: &Rider) -> Option<(&str, i8)> {
        let next = self.next_key(rider)?;
        Some((&self.road_names[next.0 as usize], next.1))
    }

    fn next_key(&self, rider: &Rider) -> Option<RoadKey> {
        let roads = self.roads();
        let (key, _) = roads.current(rider)?;
        rider.turn.or_else(|| roads.default_next(rider, key))
    }

    /// The id of the route a rider's way leads back to, while they cross a gap in it by ferry or go round by road.
    pub fn bound_for(&self, rider: &Rider) -> Option<&str> {
        rider.bound.map(|bound| self.routes[bound.route].id())
    }

    /// Picks the road to take at the next junction (`None`: the default, i.e.
    /// stay on the route or straight on off it). Race entrants can't turn.
    pub fn choose_turn(&mut self, id: RiderId, edge: Option<&str>) -> Result<(), WorldError> {
        let rider = self.riders.get(&id).ok_or(WorldError::UnknownRider(id))?;
        self.require_captain(id)?;
        if rider.turns_locked || self.races[rider.route].entrants.contains(&id) {
            return Err(WorldError::Racing);
        }
        let roads = self.roads();
        let (Some(network), Some((key, _))) = (self.network.as_ref(), roads.current(rider)) else {
            return Err(WorldError::NoSuchTurn);
        };
        let turn = match edge {
            None => None,
            Some(edge) => {
                let index = network.edge_index(edge).ok_or(WorldError::NoSuchTurn)?;
                let next = network
                    .onward(key)
                    .chain(network.pier_at(key).filter(|_| self.takes_ferry(rider)))
                    .find(|next| next.0 == index)
                    .ok_or(WorldError::NoSuchTurn)?;
                // Picking the default is no pick: the route stays the plan.
                (Some(next) != roads.default_next(rider, key)).then_some(next)
            }
        };
        if let Some(rider) = self.riders.get_mut(&id) {
            rider.turn = turn;
        }
        Ok(())
    }

    /// Grade in percent under the given rider, used for trainer resistance.
    pub fn grade_for(&self, id: RiderId) -> Option<f64> {
        self.riders.get(&id).map(|r| self.roads().grade(r))
    }

    /// Returns and clears all events produced since the last call.
    pub fn drain_events(&mut self) -> Vec<WorldEvent> {
        std::mem::take(&mut self.events)
    }

    /// Adds a human rider at the start line of the first route.
    pub fn join_human(&mut self, name: &str, weight_kg: f64) -> RiderId {
        self.join_human_on(0, name, weight_kg)
            .expect("a world always has a first route")
    }

    /// Adds a human rider at the start line of route `route`, in the middle lane.
    pub fn join_human_on(&mut self, route: RouteIndex, name: &str, weight_kg: f64) -> Result<RiderId, WorldError> {
        self.join_human_at(route, name, weight_kg, None)
    }

    /// Start behind the chosen wheel at its road speed, or at the line for a free start.
    pub fn join_human_at(
        &mut self,
        route: RouteIndex,
        name: &str,
        weight_kg: f64,
        pacer_wkg: Option<f64>,
    ) -> Result<RiderId, WorldError> {
        let road = self.routes.get(route).ok_or(WorldError::UnknownRoute(route))?;
        let spot = if let Some(wkg) = pacer_wkg {
            let pacer = self
                .riders
                .values()
                .find(|r| r.route == route && r.pacer_wkg() == Some(wkg))
                .ok_or(WorldError::UnknownPacer)?;
            // Several people can pick the same wheel together. File in behind the last one.
            JoinSpot {
                position: self.free_spot(route, pacer.lane, pacer.position - self.config.spacing.grid_row),
                lane: pacer.lane,
                target_lane: pacer.target_lane,
                speed: pacer.speed,
            }
        } else {
            let lane = road.lanes() / 2;
            JoinSpot {
                position: 0.0,
                lane: f64::from(lane),
                target_lane: lane,
                speed: 0.0,
            }
        };
        Ok(self.add_human(route, name, weight_kg, spot))
    }

    /// Adds a human rider next to `friend`, on their route and at their speed: in the lane
    /// beside them, or on their wheel where the road has one lane. `None` if they aren't riding,
    /// or are off-route: their position is then no place on the route.
    pub fn join_human_beside(&mut self, friend: RiderId, name: &str, weight_kg: f64) -> Option<RiderId> {
        let friend = self.riders.get(&friend).filter(|friend| friend.off_route.is_none())?;
        let route = friend.route;
        let (target_lane, back) = match friend.target_lane {
            lane if lane + 1 < self.routes[route].lanes() => (lane + 1, 0.0),
            0 => (0, self.config.spacing.grid_row),
            lane => (lane - 1, 0.0),
        };
        let lane = f64::from(target_lane);
        let spot = JoinSpot {
            position: self.free_spot(route, lane, friend.position - back),
            lane,
            target_lane,
            speed: friend.speed,
        };
        Some(self.add_human(route, name, weight_kg, spot))
    }

    /// The first free spot in `lane` at `position` or behind it, a row at a time.
    fn free_spot(&self, route: RouteIndex, lane: f64, position: f64) -> f64 {
        let road = &self.routes[route];
        let mut at = road.wrap(position);
        for _ in 0..self.riders.len() {
            if !self.riders.values().any(|r| {
                r.route == route
                    && !r.parked
                    && r.off_route.is_none()
                    && self.config.draft.same_lane(r.lane, lane)
                    && road.loop_distance(at, r.position) < self.config.spacing.min_gap
            }) {
                break;
            }
            at = road.wrap(at - self.config.spacing.grid_row);
        }
        at
    }

    fn add_human(&mut self, route: RouteIndex, name: &str, weight_kg: f64, spot: JoinSpot) -> RiderId {
        let JoinSpot {
            position,
            lane,
            target_lane,
            speed,
        } = spot;
        let id = self.allocate_id();
        self.riders.insert(
            id,
            Rider {
                id,
                name: name.to_owned(),
                controller: Controller::Human {
                    seconds_since_telemetry: 0.0,
                },
                mass_kg: weight_kg,
                route,
                position,
                odometer: 0.0,
                lane,
                target_lane,
                speed,
                power: 0.0,
                cadence: None,
                race_start_odometer: None,
                race_finished: false,
                race_wave: None,
                draft_team: None,
                off_route: None,
                turn: None,
                level_wkg: None,
                in_group_ride: false,
                power_adjust: 0.0,
                turns_locked: false,
                parked: false,
                rest: None,
                ferry: None,
                may_ferry: false,
                bound: None,
                workout: false,
                boxed_s: 0.0,
                pass_urge: 0.0,
                accel: 0.0,
            },
        );
        self.events.push(WorldEvent::RiderJoined {
            rider_id: id,
            name: name.to_owned(),
            is_bot: false,
            route,
        });
        self.balance_population();
        id
    }

    /// Removes a rider. Returns `false` if the rider did not exist.
    pub fn leave(&mut self, id: RiderId) -> bool {
        if !self.riders.contains_key(&id) {
            return false;
        }
        self.unseat(id);
        let Some(rider) = self.riders.remove(&id) else {
            return false;
        };
        self.races[rider.route].entrants.remove(&id);
        self.events.push(WorldEvent::RiderLeft {
            rider_id: id,
            name: rider.name,
            route: rider.route,
        });
        self.balance_population();
        true
    }

    pub fn set_telemetry(&mut self, id: RiderId, power: f64, cadence: Option<f64>) -> Result<(), WorldError> {
        let max_power = self.config.max_power_watts;
        let rider = self.riders.get_mut(&id).ok_or(WorldError::UnknownRider(id))?;
        let Controller::Human {
            seconds_since_telemetry,
        } = &mut rider.controller
        else {
            return Err(WorldError::NotHuman(id));
        };
        *seconds_since_telemetry = 0.0;
        rider.power = if power.is_finite() {
            power.clamp(0.0, max_power)
        } else {
            0.0
        };
        rider.cadence = cadence.filter(|c| c.is_finite()).map(|c| c.clamp(0.0, 250.0));
        Ok(())
    }

    /// Moves the rider's target lane by `delta` (negative = left), clamped to the road.
    pub fn shift_lane(&mut self, id: RiderId, delta: i8) -> Result<u8, WorldError> {
        if !self.riders.contains_key(&id) {
            return Err(WorldError::UnknownRider(id));
        }
        self.require_captain(id)?;
        let rider = self.riders.get_mut(&id).ok_or(WorldError::UnknownRider(id))?;
        let max_lane = i16::from(self.routes[rider.route].lanes()) - 1;
        let target = (i16::from(rider.target_lane) + i16::from(delta)).clamp(0, max_lane);
        rider.target_lane = target as u8;
        Ok(rider.target_lane)
    }

    /// Announces a race on the `starter`'s route (the first route without
    /// one). Only entrants race: the `starter`, riders of that route who join
    /// during the countdown and a share of its bots. Everyone else keeps free
    /// riding and is never moved.
    pub fn start_race(&mut self, laps: u32, starter: Option<RiderId>) -> Result<(), WorldError> {
        let starter_rider = starter.and_then(|id| self.riders.get(&id));
        if starter_rider.is_some_and(|r| r.off_route.is_some()) {
            return Err(WorldError::OffRoute);
        }
        let route = starter_rider.map_or(0, |r| r.route);
        self.start_race_on(route, laps, starter)
    }

    /// Announces a race on route `route`; see [`World::start_race`].
    pub fn start_race_on(&mut self, route: RouteIndex, laps: u32, starter: Option<RiderId>) -> Result<(), WorldError> {
        if starter.is_some_and(|id| self.seat_of.contains_key(&id) || self.is_workout(id)) {
            return Err(WorldError::InEvent);
        }
        let Some(state) = self.races.get_mut(route) else {
            return Err(WorldError::UnknownRoute(route));
        };
        if state.reserved {
            return Err(WorldError::EventScheduled);
        }
        if !self.routes[route].gaps().is_empty() {
            return Err(WorldError::Crossing);
        }
        let event = state.race.request_start(laps).map_err(WorldError::Race)?;
        state.entrants.clear();
        if let Some(id) = starter.filter(|id| self.riders.get(id).is_some_and(|r| r.route == route)) {
            state.entrants.insert(id);
            // Entrants ride the route: a picked turn is dropped.
            if let Some(rider) = self.riders.get_mut(&id) {
                (rider.turn, rider.bound) = (None, None);
                rider.parked = false;
                rider.rest = None;
            }
        }
        let bots = match &self.ridden {
            Some(_) => self.gather_bots(route),
            None => self
                .riders
                .values()
                .filter(|r| {
                    r.is_bot() && r.pacer_wkg().is_none() && r.route == route && !self.seat_of.contains_key(&r.id)
                })
                .map(|r| r.id)
                .filter(|id| !self.buddies.contains_key(id))
                .collect(),
        };
        for id in bots {
            if self.rng.next_f64() < self.config.bot_race_share {
                self.races[route].entrants.insert(id);
                if let Some(bot) = self.riders.get_mut(&id) {
                    bot.turn = None;
                }
            }
        }
        self.events.push(WorldEvent::Race { route, event });
        Ok(())
    }

    /// Parks a rider (a pause, #89): it brakes to a stop and pulls over to the
    /// shoulder. Not possible in a race, an event or a vehicle.
    pub fn park(&mut self, id: RiderId) -> Result<(), WorldError> {
        let entered = self.is_entered(id);
        let seated = self.seat_of.contains_key(&id);
        let rider = self.riders.get_mut(&id).ok_or(WorldError::UnknownRider(id))?;
        if entered || seated || rider.turns_locked {
            return Err(WorldError::PauseRejected);
        }
        rider.rest = None;
        if rider.ferry.is_some() {
            // Whoever takes the ferry stands already.
            return Ok(());
        }
        rider.parked = true;
        // Unparking merges back from the shoulder into the rightmost lane, not across every lane.
        rider.target_lane = self.routes[rider.route].lanes().saturating_sub(1);
        Ok(())
    }

    /// Parks a rider for a break at a rest spot (#335), on the lowest seat nobody has there.
    /// Without a spot (`park`) a rider who rests gets up and stays parked.
    pub fn park_at(&mut self, id: RiderId, spot: &str) -> Result<(), WorldError> {
        let kept = self
            .rider(id)
            .and_then(|r| r.rest.clone())
            .filter(|rest| rest.spot == spot);
        self.park(id)?;
        let taken: Vec<u8> = self
            .riders
            .values()
            .filter_map(|r| r.rest.as_ref().filter(|rest| rest.spot == spot).map(|rest| rest.seat))
            .collect();
        let free = (0..u8::MAX).find(|seat| !taken.contains(seat)).unwrap_or(u8::MAX);
        if let Some(rider) = self.riders.get_mut(&id).filter(|r| r.ferry.is_none()) {
            rider.rest = Some(kept.unwrap_or(Rest {
                spot: spot.to_owned(),
                seat: free,
            }));
        }
        Ok(())
    }

    /// Lets a parked rider ride on again (a no-op when not parked, or for a workout rider). Who waits
    /// for the ferry turns round; at sea it is refused.
    pub fn unpark(&mut self, id: RiderId) -> Result<(), WorldError> {
        let rider = self.riders.get_mut(&id).ok_or(WorldError::UnknownRider(id))?;
        rider.leave_ferry()?;
        if !rider.workout {
            rider.parked = false;
            rider.rest = None;
        }
        Ok(())
    }

    /// Starts a workout (#77): the rider is flagged and parked for good (until it leaves).
    /// Not possible in a race, an event or a vehicle.
    pub fn start_workout(&mut self, id: RiderId) -> Result<(), WorldError> {
        if self.riders.get(&id).is_some_and(|r| r.ferry.is_some()) {
            return Err(WorldError::PauseRejected);
        }
        self.park(id)?;
        if let Some(rider) = self.riders.get_mut(&id) {
            rider.workout = true;
        }
        Ok(())
    }

    fn is_workout(&self, id: RiderId) -> bool {
        self.riders.get(&id).is_some_and(|r| r.workout)
    }

    /// Enters a rider in the race counting down on its route.
    pub fn join_race(&mut self, id: RiderId) -> Result<(), WorldError> {
        let rider = self.riders.get_mut(&id).ok_or(WorldError::UnknownRider(id))?;
        if self.seat_of.contains_key(&id) || rider.workout {
            return Err(WorldError::InEvent);
        }
        if rider.off_route.is_some() {
            return Err(WorldError::OffRoute);
        }
        let state = &mut self.races[rider.route];
        if !matches!(state.race.phase(), RacePhase::Countdown { .. }) {
            return Err(WorldError::Race(RaceError::NotOpen));
        }
        state.entrants.insert(id);
        (rider.turn, rider.bound) = (None, None);
        rider.parked = false;
        rider.rest = None;
        Ok(())
    }

    /// Withdraws a rider: before the start, or mid-race (no result then).
    pub fn leave_race(&mut self, id: RiderId) {
        let Some(rider) = self.riders.get_mut(&id) else {
            return;
        };
        if !self.races[rider.route].entrants.remove(&id) {
            return;
        }
        rider.race_wave = None;
        if !rider.race_finished {
            rider.race_start_odometer = None;
        }
    }

    /// True if the rider is entered in the announced or running race of its route.
    pub fn is_entered(&self, id: RiderId) -> bool {
        self.riders
            .get(&id)
            .is_some_and(|r| self.races[r.route].entrants.contains(&id))
    }

    /// Riders entered in the race of route `route`.
    pub fn entrants(&self, route: RouteIndex) -> impl Iterator<Item = RiderId> + '_ {
        self.races
            .get(route)
            .into_iter()
            .flat_map(|state| state.entrants.iter().copied())
    }

    /// Humans and bots riding route `route`. Where bots roam, whoever is free counts on every route of their road.
    pub fn count_on(&self, route: RouteIndex) -> (usize, usize) {
        let on = self
            .riders
            .values()
            .filter(|r| r.off_route.is_none())
            .filter(|r| r.route == route || self.belongs_to_the_road(r) && self.place_on(route, 0.0, r).is_some());
        // Workout riders stand at the café, not on the road: they are not counted.
        on.filter(|r| !r.workout).fold((0, 0), |(humans, bots), r| {
            if r.is_bot() {
                (humans, bots + 1)
            } else {
                (humans + 1, bots)
            }
        })
    }

    /// Advances the whole world by `dt` seconds.
    pub fn tick(&mut self, dt: f64) {
        for route in 0..self.routes.len() {
            if let Some(event) = self.races[route].race.advance(dt) {
                if matches!(event, RaceEvent::Started { .. }) {
                    self.line_up_for_race(route);
                }
                self.events.push(WorldEvent::Race { route, event });
            }
        }

        self.pick_ways();
        let own_slots: Vec<Slot> = self.riders.values().map(|r| self.slot(r)).collect();
        // A vehicle is one slot, at its captain: the other seats have none.
        let slots: Vec<Slot> = own_slots
            .iter()
            .filter(|s| self.seat_of.get(&s.id).is_none_or(|v| self.vehicles[v].captain == s.id))
            // A parked rider is off the road: nobody drafts or is blocked by it.
            .filter(|s| !self.riders.get(&s.id).is_some_and(|r| r.parked))
            .copied()
            .collect();
        let race_laps: Vec<Option<u32>> = self.races.iter().map(|r| r.race.running_laps()).collect();
        let race_clocks: Vec<Option<f64>> = self.races.iter().map(|r| r.race.elapsed_s()).collect();
        let lane_step = dt / self.config.lane_change_s.max(1e-6);
        let roads = Roads {
            routes: &self.routes,
            steps: &self.steps,
            network: self.network.as_ref(),
            ferry_round_s: self.ferry_round_s,
            crossings: &self.crossings,
            seat_of: &self.seat_of,
        };
        let field = Field {
            routes: &self.routes,
            slots: &slots,
            roaming: self.ridden.is_some(),
        };

        let around = self.bot_surroundings(&field, &own_slots);

        // The draft each vehicle gets from the gap ahead of its captain.
        let vehicle_drafts: Vec<(VehicleId, f64)> = self
            .vehicles
            .values()
            .filter_map(|v| {
                let me = slots.iter().find(|s| s.id == v.captain)?;
                let factor = field
                    .draft_ahead(me, me.lane)
                    .filter(|(_, ahead)| ahead.draft_team == me.draft_team)
                    .map_or(1.0, |(gap, ahead)| ahead.draft.cda_factor(gap));
                Some((v.id, factor))
            })
            .collect();

        for (rider, me) in self.riders.values_mut().zip(&own_slots) {
            let seated = self.seat_of.contains_key(&rider.id);
            let route = &self.routes[rider.route];
            let grade = roads.grade(rider);
            let race_distance = rider.race_distance();

            // 1. Decide power.
            match &mut rider.controller {
                Controller::Human {
                    seconds_since_telemetry,
                } => {
                    *seconds_since_telemetry += dt;
                    if *seconds_since_telemetry > self.config.telemetry_timeout_s {
                        rider.power = 0.0;
                        rider.cadence = None;
                    }
                }
                Controller::Bot(brain) => {
                    let distance_to_finish = match (race_laps[rider.route], race_distance) {
                        (Some(laps), Some(done)) if !rider.race_finished => {
                            Some(f64::from(laps) * route.length() - done)
                        }
                        _ => None,
                    };
                    let near = around.get(&rider.id).copied().unwrap_or_default();
                    if near.leave_group {
                        brain.leave_group();
                    }
                    let situation = BotSituation {
                        grade_percent: grade,
                        racing: distance_to_finish.is_some(),
                        group_ride: rider.in_group_ride,
                        distance_to_finish,
                        free: !seated && rider.off_route.is_none(),
                        line_ahead: near.line_ahead,
                        passer: near.passer,
                        wheel_behind: near.wheel_behind,
                        gap_ahead_m: near.gap_ahead_m,
                        human_m: near.human_m,
                        waiting_for_group: near.waiting_for_group,
                    };
                    rider.power = near
                        .buddy_power
                        .unwrap_or_else(|| brain.power(&situation, self.rng.as_mut(), dt));
                    rider.cadence = Some(85.0);

                    if !seated {
                        let view = field.lane_view(me);
                        if let Some(lane) = brain.choose_lane(&view, dt) {
                            rider.target_lane = lane;
                        }
                    }
                }
            }
            if rider.on_ferry(dt) {
                continue;
            }
            if seated {
                // Seats move with their vehicle, see `step_vehicles`.
                continue;
            }

            // 2. Physics with drafting.
            let ahead = if rider.parked {
                None
            } else {
                field.draft_ahead(me, me.lane)
            };
            // A rival still occupies the lane but gives no shelter.
            let cda_factor = ahead
                .filter(|(_, other)| other.draft_team == me.draft_team)
                .map_or(1.0, |(gap, ahead)| ahead.draft.cda_factor(gap));
            let power_watts = if rider.parked {
                0.0
            } else {
                (rider.power + rider.power_adjust).max(0.0)
            };
            let input = StepInput {
                rider_mass_kg: rider.mass_kg,
                body: Body::bike(&self.config.physics, rider.mass_kg),
                speed: rider.speed,
                power_watts,
                grade_percent: grade,
                cda_factor,
            };
            let speed_before = rider.speed;
            rider.speed = physics::step_speed(&self.config.physics, &input, dt);
            // Keep off the wheel ahead; pull out to pass when strong enough to
            // ride faster than it even out of its draft, for a moment at least.
            // Boxed in with every lane taken, it slips through after a while.
            if let Some((gap, ahead)) = ahead {
                let spacing = &self.config.spacing;
                let settled = (rider.lane - f64::from(rider.target_lane)).abs() < 1e-9;
                let at_their_speed = StepInput {
                    speed: ahead.speed,
                    cda_factor: 1.0,
                    ..input
                };
                // Compared with what the leader really does: riders speeding up
                // together at equal power stay in the draft.
                // A spike counts for no more than about 40 W, so only a surplus
                // that lasts adds up to a pass.
                let cap = 5.0 * spacing.pass_accel;
                let surplus =
                    (physics::acceleration(&self.config.physics, &at_their_speed) - ahead.accel).clamp(-cap, cap);
                rider.pass_urge = if gap < spacing.pass_look {
                    rider.pass_urge + (surplus - rider.pass_urge) * (dt / spacing.pass_smooth_s.max(dt))
                } else {
                    0.0
                };
                let wants_past = rider.pass_urge > spacing.pass_accel;
                let mut boxed = false;
                // Moving over while the rider ahead moves into the same lane:
                // back into the lane just left, instead of weaving out and back.
                if !settled {
                    if let Some(back) = field.turn_back_lane(me, rider.target_lane, spacing) {
                        rider.target_lane = back;
                    }
                }
                if wants_past && settled {
                    match field.passing_lane(me, spacing) {
                        Some(lane) => {
                            rider.target_lane = lane;
                            if let Controller::Bot(brain) = &mut rider.controller {
                                brain.hold_lane();
                            }
                        }
                        None => boxed = true,
                    }
                }
                rider.boxed_s = match (boxed, wants_past) {
                    (true, _) => rider.boxed_s + dt,
                    (false, true) => rider.boxed_s,
                    (false, false) => 0.0,
                };
                if rider.boxed_s < spacing.squeeze_after_s {
                    rider.speed = spacing.hold(rider.speed, speed_before, spacing.speed_limit(gap, ahead.speed), dt);
                }
            } else {
                rider.boxed_s = 0.0;
                rider.pass_urge = 0.0;
            }
            if rider.parked {
                // The brake holds a parked rider at a stop, even on a descent.
                rider.speed = (rider.speed - self.config.park_brake_mps2 * dt).max(0.0);
            }
            if rider.waits_for_wave(race_clocks[rider.route]) {
                rider.speed = 0.0;
            }
            if let Some(most) = roads.pier_hold(rider, self.config.park_brake_mps2, dt) {
                rider.speed = rider.speed.min(most);
            }
            rider.accel = (rider.speed - speed_before) / dt;
            let advance = rider.speed * dt;
            roads.advance(rider, advance);
            rider.odometer += advance;

            // 3. Lane movement towards the target lane.
            let target = if rider.parked {
                f64::from(route.lanes().saturating_sub(1)) + self.config.park_lane_offset
            } else {
                f64::from(rider.target_lane)
            };
            let delta = (target - rider.lane).clamp(-lane_step, lane_step);
            rider.lane += delta;
        }

        self.step_vehicles(dt, &vehicle_drafts);
        self.queue_at_piers();

        for route in 0..self.routes.len() {
            self.update_race_progress(route);
        }
        self.balance_population();
    }

    fn slot(&self, rider: &Rider) -> Slot {
        let roads = self.roads();
        let (mut leaves_plan, mut twice) = (false, false);
        let ridden_twice = |key: RoadKey| self.steps[rider.route].iter().filter(|s| s.key == key).count() > 1;
        let road = roads.current(rider).map(|(key, offset)| {
            let planned = roads.default_next(rider, key);
            leaves_plan = rider.turn.is_some() && rider.turn != planned;
            let next = rider.turn.or(planned).unwrap_or(key);
            twice = self.repeats[rider.route] && rider.off_route.is_none() && (ridden_twice(key) || ridden_twice(next));
            let length = roads.length(rider, key);
            (Step { key, length }, offset, next)
        });
        let wide = self
            .vehicle_of(rider.id)
            .is_some_and(|v| v.captain == rider.id && matches!(v.kind, VehicleKind::BeerBike { .. }));
        let (half_width, draft) = match self.vehicle_of(rider.id).filter(|v| v.captain == rider.id) {
            Some(v) => (
                match v.kind {
                    VehicleKind::Tandem => self.config.draft.lane_tolerance,
                    VehicleKind::BeerBike { .. } => self.config.vehicles.beer_bike_lane_half_width,
                },
                self.config.vehicles.draft(v.kind, &self.config.draft),
            ),
            None => (self.config.draft.lane_tolerance, self.config.draft),
        };
        Slot {
            id: rider.id,
            route: rider.route,
            on_route: rider.off_route.is_none(),
            position: rider.position,
            lane: rider.lane,
            target_lane: f64::from(rider.target_lane),
            speed: rider.speed,
            accel: rider.accel,
            half_width,
            wide,
            draft,
            draft_team: rider.draft_team,
            road,
            leaves_plan,
            twice,
            human: !rider.is_bot(),
        }
    }

    /// `NotCaptain` for a seated rider who isn't their vehicle's captain.
    fn require_captain(&self, id: RiderId) -> Result<(), WorldError> {
        match self.vehicle_of(id) {
            Some(v) if v.captain != id => Err(WorldError::NotCaptain),
            _ => Ok(()),
        }
    }

    /// Puts the route's entrants on its start line; nobody else is moved. The
    /// race counts from the line, also for riders in the rows behind it.
    fn line_up_for_race(&mut self, route: RouteIndex) {
        let mut ids: Vec<RiderId> = self.races[route].entrants.iter().copied().collect();
        // Waves stand in the order they start in, the first one on the line.
        ids.sort_by_key(|id| self.riders.get(id).and_then(|r| r.race_wave).map(|w| w.category));
        let behind = self.line_up(route, &ids);
        for rider in self.riders.values_mut().filter(|r| ids.contains(&r.id)) {
            rider.race_start_odometer = Some(rider.odometer + behind.get(&rider.id).copied().unwrap_or(0.0));
            rider.race_finished = false;
        }
    }

    /// Puts the given riders of route `route` on its start line, standing, in
    /// rows across the lanes (see [`SpacingParams::grid_slot`]). Others are not
    /// moved. Returns how far behind the line each rider stands.
    pub fn line_up(&mut self, route: RouteIndex, ids: &[RiderId]) -> BTreeMap<RiderId, f64> {
        let Some(route_ref) = self.routes.get(route) else {
            return BTreeMap::new();
        };
        let (lanes, length) = (route_ref.lanes(), route_ref.length());
        let lined_up = ids
            .iter()
            .filter_map(|id| self.riders.get(id).filter(|r| r.route == route).map(|r| r.id))
            .collect::<Vec<_>>();
        let mut behind = BTreeMap::new();
        for (index, id) in lined_up.into_iter().enumerate() {
            let (lane, back) = self.config.spacing.grid_slot(index, lanes);
            if let Some(rider) = self.riders.get_mut(&id) {
                rider.fetch_from_ferry();
                rider.position = (-back).rem_euclid(length);
                rider.speed = 0.0;
                rider.lane = f64::from(lane);
                rider.target_lane = lane;
                behind.insert(id, back);
            }
        }
        behind
    }

    /// Puts a rider at `position` metres on its route's lap (a late joiner at the back).
    pub fn place_at(&mut self, id: RiderId, position: f64) {
        let Some(rider) = self.riders.get_mut(&id) else {
            return;
        };
        let length = self.routes[rider.route].length();
        rider.position = position.rem_euclid(length);
    }

    fn update_race_progress(&mut self, route: RouteIndex) {
        let state = &mut self.races[route];
        let Some(laps) = state.race.running_laps() else {
            return;
        };
        let race_length = f64::from(laps) * self.routes[route].length();

        let mut finishers: Vec<&mut Rider> = self
            .riders
            .values_mut()
            .filter(|r| r.route == route && !r.race_finished && r.race_distance().is_some_and(|d| d >= race_length))
            .collect();
        // Whoever is furthest past the line crossed it first within this tick.
        finishers.sort_by(|a, b| {
            b.race_distance()
                .unwrap_or(0.0)
                .total_cmp(&a.race_distance().unwrap_or(0.0))
        });
        for rider in finishers {
            rider.race_finished = true;
            if let Some(event) = state
                .race
                .record_finish(rider.id, &rider.name, rider.is_bot(), rider.race_wave)
            {
                self.events.push(WorldEvent::Race { route, event });
            }
        }

        let still_racing = self
            .riders
            .values()
            .any(|r| r.route == route && r.race_start_odometer.is_some() && !r.race_finished);
        if !still_racing {
            self.end_race(route);
        }
    }

    /// Completes the race of `route` (if running) and clears its race state.
    fn end_race(&mut self, route: RouteIndex) {
        let state = &mut self.races[route];
        if let Some(event) = state.race.complete() {
            self.events.push(WorldEvent::Race { route, event });
        }
        for rider in self.riders.values_mut().filter(|r| r.route == route) {
            rider.race_start_odometer = None;
            rider.race_finished = false;
            rider.race_wave = None;
        }
        state.entrants.clear();
    }

    /// Force-finishes the running race of `route`: whoever has not finished gets no result.
    pub fn complete_race(&mut self, route: RouteIndex) {
        if self.races.get(route).is_some_and(|s| s.race.running_laps().is_some()) {
            self.end_race(route);
        }
    }

    /// Puts a rider off their route without a road network (tests only).
    #[cfg(test)]
    pub(crate) fn force_off_route(&mut self, id: RiderId) {
        if let Some(rider) = self.riders.get_mut(&id) {
            rider.off_route = Some(OffRoute {
                road: (0, 1),
                offset: 0.0,
            });
        }
    }

    /// Reserves (or frees) a route for a scheduled event: manual races are refused meanwhile.
    pub fn reserve_route(&mut self, route: RouteIndex, reserved: bool) {
        if let Some(state) = self.races.get_mut(route) {
            state.reserved = reserved;
        }
    }

    /// Starts a race of `laps` laps on `route` at once with exactly `entrants`
    /// (riders of that route), replacing any manual race.
    pub fn start_scheduled_race(
        &mut self,
        route: RouteIndex,
        laps: u32,
        entrants: &[RiderId],
    ) -> Result<(), WorldError> {
        self.start_race_in_waves(route, laps, entrants, &BTreeMap::new())
    }

    /// [`World::start_scheduled_race`] with one start per category in `waves`, strongest
    /// first: the later ones are held on the line (see [`wave_starts`]). Entrants without a
    /// category start with the race.
    pub fn start_race_in_waves(
        &mut self,
        route: RouteIndex,
        laps: u32,
        entrants: &[RiderId],
        waves: &BTreeMap<RiderId, Category>,
    ) -> Result<(), WorldError> {
        if route >= self.races.len() {
            return Err(WorldError::UnknownRoute(route));
        }
        // Validate before disturbing a manual race.
        let mut probe = self.races[route].race.clone();
        probe.abort();
        probe.start_now(laps).map_err(WorldError::Race)?;

        self.races[route].race.abort();
        self.end_race(route);
        let valid: BTreeSet<RiderId> = entrants
            .iter()
            .copied()
            .filter(|id| {
                self.riders
                    .get(id)
                    .is_some_and(|r| r.route == route && r.off_route.is_none())
            })
            .collect();
        let starts = wave_starts(&waves.values().copied().collect());
        for id in &valid {
            if let Some(rider) = self.riders.get_mut(id) {
                (rider.turn, rider.bound) = (None, None);
                rider.race_wave = waves.get(id).map(|&category| RaceWave {
                    category,
                    starts_at_s: starts[&category],
                });
            }
        }
        let state = &mut self.races[route];
        state.entrants = valid;
        let event = state.race.start_now(laps).map_err(WorldError::Race)?;
        self.line_up_for_race(route);
        self.events.push(WorldEvent::Race { route, event });
        Ok(())
    }

    /// Spawns `count` bots on `route` matched to `levels_wkg` (they stay while
    /// entered or in a group ride), the ones beyond the pack over `spread_wkg`. Returns their ids.
    pub fn spawn_event_bots(
        &mut self,
        route: RouteIndex,
        count: usize,
        levels_wkg: &[f64],
        spread_wkg: (f64, f64),
    ) -> Vec<RiderId> {
        if route >= self.routes.len() || !self.has_bots(route) {
            return Vec::new();
        }
        (0..count)
            .map(|_| self.spawn_bot_matched(route, levels_wkg, spread_wkg))
            .collect()
    }

    pub(crate) fn set_draft_team(&mut self, id: RiderId, team: Option<RiderId>) {
        if let Some(rider) = self.riders.get_mut(&id) {
            rider.draft_team = team;
        }
    }

    pub fn set_group_ride(&mut self, id: RiderId, on: bool) {
        if let Some(rider) = self.riders.get_mut(&id) {
            rider.in_group_ride = on;
            if !on {
                rider.power_adjust = 0.0;
            }
        }
    }

    pub fn set_power_adjust(&mut self, id: RiderId, watts: f64) {
        if let Some(rider) = self.riders.get_mut(&id) {
            rider.power_adjust = watts;
        }
    }

    /// Locks or unlocks turning; locking drops a picked turn.
    pub fn lock_turns(&mut self, id: RiderId, locked: bool) {
        if let Some(rider) = self.riders.get_mut(&id) {
            rider.turns_locked = locked;
            if locked {
                rider.fetch_from_ferry();
                (rider.turn, rider.bound) = (None, None);
                rider.parked = rider.workout;
                rider.rest = None;
            }
        }
    }

    /// Riders of `pool` that count towards its population: everyone but seated riders.
    fn population(&self, pool: &Pool) -> usize {
        self.riders
            .values()
            .filter(|r| pool.routes.contains(&r.route) && !self.seat_of.contains_key(&r.id))
            .count()
    }

    fn free_human(&self, r: &Rider) -> bool {
        !r.is_bot()
            && r.off_route.is_none()
            && !r.workout
            && !r.in_group_ride
            && !r.turns_locked
            && !self.is_entered(r.id)
            && !self.is_seated(r.id)
    }

    /// Humans riding `route` freely, who keep bots around them: on the route,
    /// not in a workout, a vehicle, a race or an event. Their position and level.
    fn company_humans(&self, route: RouteIndex) -> Vec<(f64, f64)> {
        self.riders
            .values()
            .filter(|r| self.free_human(r))
            .filter_map(|r| {
                let (on, at) = self.company_place(r)?;
                (on == route).then_some((at, r.level_wkg.unwrap_or(DEFAULT_LEVEL_WKG)))
            })
            .collect()
    }

    /// Where a human keeps bots around them: on their route or, where a ferry keeps bots off it, on one
    /// with bots that rides their road, if possible the next one as well.
    fn company_place(&self, r: &Rider) -> Option<(RouteIndex, f64)> {
        if self.routes[r.route].gaps().is_empty() {
            return Some((r.route, r.position));
        }
        let next = self.next_key(r);
        (0..self.routes.len())
            .filter(|&route| self.has_bots(route))
            .filter_map(|route| Some((route, self.place_on(route, 0.0, r)?)))
            .min_by_key(|&(route, at)| self.road_after(route, at) != next)
    }

    /// A bot that may leave: not pacing, seated, racing or in a group ride.
    fn free_bot(&self, r: &Rider) -> bool {
        r.is_bot()
            && r.pacer_wkg().is_none()
            && !r.in_group_ride
            && !self.races[r.route].entrants.contains(&r.id)
            && !self.buddies.contains_key(&r.id)
            && !self.seat_of.contains_key(&r.id)
    }

    /// Whether `route` may have bots (see [`SimConfig::routes_without_bots`]).
    fn has_bots(&self, route: RouteIndex) -> bool {
        self.config.has_bots(&self.routes[route])
    }

    /// Keeps every route at `target_riders` (where bots roam: the whole map at
    /// so many by the kilometre): company for its humans first (far bots making
    /// room), then groups where it is emptiest; surplus bots leave once no human
    /// is nearby.
    fn balance_population(&mut self) {
        self.retire_buddies();
        for pool in self.pools() {
            self.keep_company(&pool);
            while self.population(&pool) < pool.target {
                let room = pool.target - self.population(&pool);
                if self.spawn_somewhere(&pool, room) == 0 {
                    break;
                }
            }
            while self.population(&pool) > pool.target {
                // Humans anywhere on the map: a bot on a shared road can be in someone's view.
                let humans: Vec<(f64, f64)> = self
                    .riders
                    .values()
                    .filter(|r| !r.is_bot())
                    .map(|r| self.rider_xy(r))
                    .collect();
                let candidate = self
                    .riders
                    .values()
                    .filter(|r| pool.routes.contains(&r.route) && self.free_bot(r))
                    .map(|bot| {
                        let at = self.rider_xy(bot);
                        let nearest = humans.iter().map(|&h| distance(h, at)).fold(f64::INFINITY, f64::min);
                        (bot.id, nearest)
                    })
                    .max_by(|a, b| a.1.total_cmp(&b.1));

                match candidate {
                    Some((id, distance)) if distance >= self.config.bot_despawn_distance_m => {
                        self.leave_without_rebalance(id);
                    }
                    _ => break,
                }
            }
        }
    }

    /// Whether a rider at route position `bot` keeps a human at `at` company.
    fn keeps_company(&self, route: RouteIndex, at: f64, bot: f64) -> bool {
        let line = &self.routes[route];
        let ahead = line.forward_gap(at, bot);
        ahead <= self.config.company_radius_m.min(line.length() / 2.0)
            || line.length() - ahead <= self.config.company_behind_m
    }

    /// Bots on `route` keeping the human at route position `at` company.
    fn bots_near(&self, route: RouteIndex, at: f64) -> usize {
        self.riders
            .values()
            .filter(|r| r.is_bot() && !self.seat_of.contains_key(&r.id))
            .filter(|r| {
                self.place_on(route, at, r)
                    .is_some_and(|place| self.keeps_company(route, at, place))
            })
            .count()
    }

    /// Spawns a group for every human of `pool` with too few bots around,
    /// making room first where it is full.
    fn keep_company(&mut self, pool: &Pool) {
        if self.config.bots_near_human == 0 || pool.target == 0 {
            return;
        }
        for (route, (at, level)) in self.pool_company(pool) {
            loop {
                let near = self.bots_near(route, at);
                let Some(missing) = self.config.bots_near_human.checked_sub(near).filter(|&m| m > 0) else {
                    break;
                };
                while self.population(pool) >= pool.target && self.make_room(pool) {}
                let room = pool.target.saturating_sub(self.population(pool));
                if room == 0 || self.spawn_group(route, Some((at, level)), missing.min(room)) == 0 {
                    break;
                }
            }
        }
    }

    /// The humans of every route of `pool` who keep bots around them, with their route.
    fn pool_company(&self, pool: &Pool) -> Vec<(RouteIndex, (f64, f64))> {
        pool.routes
            .iter()
            .flat_map(|&route| self.company_humans(route).into_iter().map(move |human| (route, human)))
            .collect()
    }

    /// Removes the bot of `pool` furthest from every human, if it is out of
    /// sight and keeps nobody company. Returns whether one left.
    fn make_room(&mut self, pool: &Pool) -> bool {
        let humans: Vec<(f64, f64)> = self
            .riders
            .values()
            .filter(|r| !r.is_bot())
            .map(|r| self.rider_xy(r))
            .collect();
        let company = self.pool_company(pool);
        let candidate = self
            .riders
            .values()
            .filter(|r| pool.routes.contains(&r.route) && self.free_bot(r))
            .filter(|r| {
                company.iter().all(|&(route, (at, _))| {
                    !self
                        .place_on(route, at, r)
                        .is_some_and(|place| self.keeps_company(route, at, place))
                })
            })
            .map(|bot| {
                let at = self.rider_xy(bot);
                (
                    bot.id,
                    humans.iter().map(|&h| distance(h, at)).fold(f64::INFINITY, f64::min),
                )
            })
            .filter(|&(_, nearest)| nearest >= self.config.bot_despawn_distance_m)
            .max_by(|a, b| a.1.total_cmp(&b.1));
        match candidate {
            Some((id, _)) => {
                self.leave_without_rebalance(id);
                true
            }
            None => false,
        }
    }

    fn leave_without_rebalance(&mut self, id: RiderId) {
        if let Some(rider) = self.riders.remove(&id) {
            self.events.push(WorldEvent::RiderLeft {
                rider_id: id,
                name: rider.name,
                route: rider.route,
            });
        }
    }

    /// Candidate start points a new group picks from: the one furthest from
    /// everybody, so bots spread over the map instead of piling up where
    /// routes share a road.
    const SPAWN_CANDIDATES: usize = 6;
    /// Rows of a group, one bike length and a bit apart.
    const GROUP_ROW_M: f64 = 2.5;

    /// The emptiest of a few random points of `route`.
    fn emptiest_position(&mut self, route: RouteIndex) -> f64 {
        let length = self.routes[route].length();
        let others: Vec<(f64, f64)> = self.riders.values().map(|r| self.rider_xy(r)).collect();
        let mut position = self.rng.range_f64(0.0, length);
        let mut best = f64::NEG_INFINITY;
        for _ in 0..Self::SPAWN_CANDIDATES {
            let candidate = self.rng.range_f64(0.0, length);
            let at = self.routes[route].position_at(candidate);
            let room = others.iter().map(|&o| distance(o, at)).fold(f64::INFINITY, f64::min);
            if room > best {
                best = room;
                position = candidate;
            }
        }
        position
    }

    /// Where a group for a human at route position `at` of level `level`
    /// starts and at what level: 70% ahead and a bit slower (a group to
    /// chase), else behind and a bit faster (a wheel coming by). Out of sight
    /// of every human, or `None`.
    fn company_spot(&mut self, route: RouteIndex, at: f64, level: f64) -> Option<(f64, f64)> {
        let humans: Vec<(f64, f64)> = self
            .riders
            .values()
            .filter(|r| !r.is_bot())
            .map(|r| self.rider_xy(r))
            .collect();
        let ahead = self.rng.next_f64() < 0.7;
        let factor = if ahead {
            self.rng.range_f64(0.85, 0.95)
        } else {
            self.rng.range_f64(1.05, 1.15)
        };
        for _ in 0..Self::SPAWN_CANDIDATES {
            let offset = if ahead {
                self.rng.range_f64(350.0, 800.0)
            } else {
                -self.rng.range_f64(350.0, 600.0)
            };
            let position = self.routes[route].wrap(at + offset);
            let xy = self.routes[route].position_at(position);
            if humans.iter().all(|&h| distance(h, xy) >= self.config.spawn_clear_m) {
                return Some((position, level * factor));
            }
        }
        None
    }

    /// Spawns a group of up to `max` bots on `route` (2–5, now and then one):
    /// for a human (`company`: their route position and level) or where the
    /// route is emptiest, matched to the humans online. Returns how many.
    fn spawn_group(&mut self, route: RouteIndex, company: Option<(f64, f64)>, max: usize) -> usize {
        let size = self.group_size(max);
        if size == 0 {
            return 0;
        }
        let (lead, level) = match company {
            Some((at, level)) => match self.company_spot(route, at, level) {
                Some((position, level)) => (position, Some(level)),
                None => return 0,
            },
            None => (self.emptiest_position(route), None),
        };
        self.start_group(route, lead, level, size);
        size
    }

    /// Spawns a group of up to `max` bots where `pool` is emptiest. Returns how many.
    fn spawn_somewhere(&mut self, pool: &Pool, max: usize) -> usize {
        if self.ridden.is_none() {
            return self.spawn_group(pool.routes[0], None, max);
        }
        let size = self.group_size(max);
        match self.emptiest_spot() {
            Some((route, lead)) if size > 0 => {
                self.start_group(route, lead, None, size);
                size
            }
            _ => 0,
        }
    }

    /// How many ride in a new group: 2–5, now and then one, at most `max`.
    fn group_size(&mut self, max: usize) -> usize {
        if self.rng.next_f64() < 0.2 {
            1
        } else {
            2 + self.rng.index(4)
        }
        .min(max)
    }

    /// Puts `size` new bots on `route`, the first at `lead`: at about `level`
    /// W/kg, or matched to the humans online.
    fn start_group(&mut self, route: RouteIndex, lead: f64, level: Option<f64>, size: usize) {
        let group = (size > 1).then(|| {
            let id = self.next_group;
            self.next_group = self.next_group.wrapping_add(1).max(1);
            id
        });
        let levels = pack_levels(&self.human_levels());
        let lanes = usize::from(self.routes[route].lanes());
        let first_lane = self.rng.index(lanes);
        let mut base = level;
        for k in 0..size {
            let name = self.unique_name();
            let mut profile = BotProfile::matched(&name, &levels, self.rng.as_mut());
            match base {
                Some(base) if k == 0 && level.is_some() => profile.ftp_wkg = base,
                Some(level) => profile.ftp_wkg = level * self.rng.range_f64(0.97, 1.03),
                None => {}
            }
            base.get_or_insert(profile.ftp_wkg);
            let row = (k / lanes) as f64;
            let position = self.routes[route].wrap(lead - row * Self::GROUP_ROW_M);
            let lane = ((first_lane + k) % lanes) as u8;
            self.spawn_bot_at(route, &name, profile, position, lane, group);
        }
    }

    /// A permanent part of the route's population. Keep a slot for the rider on small servers.
    fn spawn_pacers(&mut self, route: RouteIndex) {
        if !self.has_bots(route) {
            return;
        }
        let cast = [("Bea", 1.5), ("Kai", 2.2), ("Liv", 3.0), ("Teo", 4.0)];
        let lane = self.routes[route].lanes() / 2;
        for (name, pace) in cast.into_iter().take(self.config.target_riders.saturating_sub(1)) {
            let tag = format!("{name} {pace:.1} W/kg");
            let mut profile = BotProfile::character(name, self.rng.as_mut());
            profile.pacer_wkg = Some(pace);
            let position = self.emptiest_position(route);
            self.spawn_bot_at(route, &tag, profile, position, lane, None);
        }
    }

    fn unique_name(&mut self) -> String {
        let taken: Vec<&str> = self.riders.values().map(|r| r.name.as_str()).collect();
        names::generate_unique(self.rng.as_mut(), &taken)
    }

    fn spawn_bot_matched(&mut self, route: RouteIndex, levels: &[f64], spread: (f64, f64)) -> RiderId {
        let name = self.unique_name();
        let profile = BotProfile::matched_within(&name, levels, spread, self.rng.as_mut());
        let lanes = self.routes[route].lanes();
        let lane = self.rng.index(usize::from(lanes)) as u8;
        let position = self.emptiest_position(route);
        self.spawn_bot_at(route, &name, profile, position, lane, None)
    }

    fn spawn_bot_at(
        &mut self,
        route: RouteIndex,
        name: &str,
        profile: BotProfile,
        position: f64,
        lane: u8,
        group: Option<u32>,
    ) -> RiderId {
        let id = self.allocate_id();
        let mass_kg = profile.weight_kg;
        let cruising_speed = 8.0;
        let brain = BotBrain::new(profile, self.config.bot_tuning).in_group(group);

        self.riders.insert(
            id,
            Rider {
                id,
                name: name.to_owned(),
                controller: Controller::Bot(Box::new(brain)),
                mass_kg,
                route,
                position,
                odometer: 0.0,
                lane: f64::from(lane),
                target_lane: lane,
                speed: cruising_speed,
                power: 0.0,
                cadence: None,
                race_start_odometer: None,
                race_finished: false,
                race_wave: None,
                draft_team: None,
                off_route: None,
                turn: None,
                level_wkg: None,
                in_group_ride: false,
                power_adjust: 0.0,
                turns_locked: false,
                parked: false,
                rest: None,
                ferry: None,
                may_ferry: false,
                bound: None,
                workout: false,
                boxed_s: 0.0,
                pass_urge: 0.0,
                accel: 0.0,
            },
        );
        self.events.push(WorldEvent::RiderJoined {
            rider_id: id,
            name: name.to_owned(),
            is_bot: true,
            route,
        });
        id
    }

    /// What every bot on its route sees around it this step.
    fn bot_surroundings(&self, field: &Field<'_>, slots: &[Slot]) -> BTreeMap<RiderId, Surroundings> {
        const WHEEL_M: f64 = 4.0;
        const PASSING_M: f64 = 8.0;
        const GROUP_WAIT_M: f64 = 25.0;
        const GROUP_SPLIT_M: f64 = 300.0;
        let groups: Vec<(u32, &Slot)> = self
            .riders
            .values()
            .zip(slots)
            .filter(|(r, _)| r.off_route.is_none())
            .filter_map(|(r, slot)| match &r.controller {
                Controller::Bot(brain) => brain.group().map(|g| (g, slot)),
                Controller::Human { .. } => None,
            })
            .collect();
        let mut around = BTreeMap::new();
        for (rider, me) in self.riders.values().zip(slots) {
            if !rider.is_bot() || rider.off_route.is_some() || self.seat_of.contains_key(&rider.id) {
                continue;
            }
            let route = &self.routes[rider.route];
            let line_ahead = route
                .markers()
                .iter()
                .enumerate()
                .filter_map(|(index, marker)| {
                    let (kind, length) = match marker.kind {
                        MarkerKind::Sprint { length } => (LineKind::Sprint, length),
                        MarkerKind::Climb { length } => (LineKind::Summit, length),
                        MarkerKind::StartFinish => return None,
                    };
                    let line = route.wrap(marker.distance + length);
                    Some(LineAhead {
                        kind,
                        index,
                        distance_m: route.forward_gap(rider.position, line),
                    })
                })
                .min_by(|a, b| a.distance_m.total_cmp(&b.distance_m));
            // Riders along its route; where bots roam, also those of other routes on its road.
            let along = |s: &Slot| {
                let same_route = s.route == me.route && s.on_route;
                (s.id != me.id && (same_route || self.ridden.is_some()))
                    .then(|| field.gap_to(me, s))
                    .flatten()
            };
            let passer = slots
                .iter()
                .filter(|s| s.speed > me.speed && along(s).is_some_and(|gap| gap > 0.0 && gap <= PASSING_M))
                .map(|s| Passer {
                    human: s.human,
                    speed_gain: s.speed - me.speed,
                    lane: s.lane.round().max(0.0) as u8,
                })
                .max_by(|a, b| a.speed_gain.total_cmp(&b.speed_gain));
            let wheel_behind = field.gap_behind(me, me.lane).is_some_and(|gap| gap <= WHEEL_M);
            let human_m = slots
                .iter()
                .filter(|s| s.human)
                .filter_map(|s| along(s).map(f64::abs))
                .min_by(f64::total_cmp);
            let mut waiting_for_group = false;
            let mut leave_group = false;
            if let Some(group) = self.group_of(rider.id) {
                // Over a junction a mate may be on another route already: seen from either side.
                let mates: Vec<(f64, bool)> = groups
                    .iter()
                    .filter(|(g, s)| *g == group && s.id != rider.id)
                    .filter(|(_, s)| s.route == rider.route || self.ridden.is_some())
                    .map(|(_, s)| {
                        [field.gap_to(me, s), field.gap_to(s, me).map(|gap| -gap)]
                            .into_iter()
                            .flatten()
                            .min_by(|a, b| a.abs().total_cmp(&b.abs()))
                            .map_or_else(|| (self.apart(rider.id, s.id), false), |gap| (gap.abs(), gap <= 0.0))
                    })
                    .collect();
                let nearest = mates.iter().map(|m| m.0).fold(f64::INFINITY, f64::min);
                if nearest > GROUP_SPLIT_M {
                    leave_group = true;
                } else {
                    waiting_for_group = nearest > GROUP_WAIT_M && mates.iter().all(|m| m.1);
                }
            }
            around.insert(
                rider.id,
                Surroundings {
                    buddy_power: self.buddy_power(rider),
                    line_ahead,
                    passer,
                    wheel_behind,
                    gap_ahead_m: field.gap_ahead(me, me.lane),
                    human_m,
                    waiting_for_group,
                    leave_group,
                },
            );
        }
        around
    }

    /// Metres between two riders as the crow flies.
    fn apart(&self, a: RiderId, b: RiderId) -> f64 {
        match (self.riders.get(&a), self.riders.get(&b)) {
            (Some(a), Some(b)) => distance(self.rider_xy(a), self.rider_xy(b)),
            _ => f64::INFINITY,
        }
    }

    fn allocate_id(&mut self) -> RiderId {
        let id = self.next_id;
        self.next_id = self.next_id.wrapping_add(1).max(1);
        id
    }
}

fn distance(a: (f64, f64), b: (f64, f64)) -> f64 {
    (a.0 - b.0).hypot(a.1 - b.1)
}

/// The roads riders ride: their routes' walks and the network beneath.
struct Roads<'a> {
    routes: &'a [Route],
    steps: &'a [Vec<Step>],
    network: Option<&'a Network>,
    ferry_round_s: Option<f64>,
    crossings: &'a [Vec<crossing::Crossing>],
    /// Who sits in a vehicle.
    seat_of: &'a BTreeMap<RiderId, VehicleId>,
}

impl Roads<'_> {
    /// The road under the rider and the metres into it, if known.
    fn current(&self, rider: &Rider) -> Option<(RoadKey, f64)> {
        if let Some(off) = rider.off_route {
            return Some((off.road, off.offset));
        }
        let at = self.routes[rider.route].edge_at(rider.position)?;
        Some((self.steps[rider.route][at.step].key, at.offset))
    }

    /// The length of road `key` as the rider measures it.
    fn length(&self, rider: &Rider, key: RoadKey) -> f64 {
        match (rider.off_route, self.network) {
            (Some(_), Some(network)) => network.edge(key.0).length(),
            _ => self.routes[rider.route]
                .edge_at(rider.position)
                .map_or(0.0, |at| self.routes[rider.route].walk()[at.step].length),
        }
    }

    /// The road after `key` without a pick: the route's next (at a gap in it, the way across), straight on off it.
    fn default_next(&self, rider: &Rider, key: RoadKey) -> Option<RoadKey> {
        if let Some(next) = self.way_back(rider, key) {
            return Some(next);
        }
        if rider.off_route.is_some() {
            return self.network.map(|network| network.straight_on(key));
        }
        let steps = &self.steps[rider.route];
        let at = self.routes[rider.route].edge_at(rider.position)?;
        self.way_across(rider, at.step)
            .or(Some(steps[(at.step + 1) % steps.len()].key))
    }

    fn xy(&self, rider: &Rider) -> (f64, f64) {
        if let Some(at_sea) = self.boat_xy(rider) {
            return at_sea;
        }
        match (rider.off_route, self.network) {
            (Some(off), Some(network)) => network.position(off.road, off.offset),
            _ => self.routes[rider.route].position_at(rider.position),
        }
    }

    fn grade(&self, rider: &Rider) -> f64 {
        // On a boat, or standing for one, the trainer isn't on the pier's slope.
        if rider.ferry.is_some() {
            return 0.0;
        }
        match (rider.off_route, self.network) {
            (Some(off), Some(network)) => network.grade(off.road, off.offset),
            _ => self.routes[rider.route].grade_at(rider.position),
        }
    }

    /// Moves the rider `advance` metres on, turning at a junction where they
    /// picked another road.
    fn advance(&self, rider: &mut Rider, advance: f64) {
        let Some(network) = self.network else {
            let route = &self.routes[rider.route];
            rider.position = route.wrap(rider.position + advance);
            return;
        };
        if self.turn_corner(rider, advance) {
            return;
        }
        if let Some(mut off) = rider.off_route {
            rider.position += advance;
            off.offset += advance;
            rider.off_route = Some(off);
            let length = network.edge(off.road.0).length();
            if off.offset >= length {
                let next = rider.turn.take().or_else(|| self.default_next(rider, off.road));
                let next = next.unwrap_or_else(|| network.straight_on(off.road));
                self.enter(rider, next, off.offset - length, None);
            }
            return;
        }
        let route = &self.routes[rider.route];
        let before = route.edge_at(rider.position).map(|at| at.step);
        let to = route.wrap(rider.position + advance);
        let after = route.edge_at(to);
        let (Some(from), Some(after)) = (before, after.filter(|after| before != Some(after.step))) else {
            rider.position = to;
            return;
        };
        // Over a junction: onto the picked road, or the way across a gap, if it isn't the route's next.
        let next = rider.turn.take().or_else(|| {
            let way_back = self.way_back(rider, self.steps[rider.route][from].key);
            way_back.or_else(|| self.way_across(rider, from))
        });
        let planned = self.steps[rider.route][after.step].key;
        rider.position = to;
        match next.filter(|next| (next.0 as usize) < network.len()) {
            Some(next) if next != planned || rider.bound.is_some() => self.enter(rider, next, after.offset, Some(from)),
            _ => {}
        }
    }

    /// Puts the rider `offset` metres into road `key`: on a route that rides it that way, else off-route.
    /// On their own, the next time it does after the walk step `from` they come from. Nobody gets onto another
    /// route with a ferry in it by turning, or back onto their own by leaving the way across its gap.
    fn enter(&self, rider: &mut Rider, key: RoadKey, offset: f64, from: Option<usize>) {
        let was_bound = rider.bound.is_some();
        let across = self.cross(rider, key, from);
        let own = || {
            let steps = &self.steps[rider.route];
            let first = from.map_or(0, |from| from + 1);
            let step = (0..steps.len())
                .map(|i| (first + i) % steps.len())
                .find(|&i| steps[i].key == key)?;
            Some((rider.route, step))
        };
        let crosses = |route: usize| !self.routes[route].gaps().is_empty();
        let mut others = (0..self.routes.len())
            .filter(|&route| !crosses(route))
            .filter_map(|route| Some((route, self.steps[route].iter().position(|s| s.key == key)?)));
        let found = across
            .map(|bound| (bound.route, bound.onto))
            .or_else(|| own().filter(|_| rider.bound.is_none() && !(was_bound && crosses(rider.route))))
            .or_else(|| others.next());
        if let Some((route, step)) = found {
            let walk = &self.routes[route].walk()[step];
            rider.route = route;
            rider.position = walk.from + (offset / walk.length).clamp(0.0, 1.0) * (walk.to - walk.from);
            rider.off_route = None;
            return;
        }
        if rider.off_route.is_none() {
            rider.position = offset;
        }
        rider.off_route = Some(OffRoute { road: key, offset });
    }
}

/// Everybody's position before the step, to find who rides ahead of whom.
struct Field<'a> {
    routes: &'a [Route],
    slots: &'a [Slot],
    /// Bots roam: two riders of a route may meet where it doesn't lead from one road to the other.
    roaming: bool,
}

/// Whether `s` rides in `lane` as `me` sees it. Plain riders keep the strict
/// rule; only a beer bike's width reaches a whole lane over.
fn in_lane(me: &Slot, s: &Slot, lane: f64) -> bool {
    let offset = (s.lane - lane).abs();
    let reach = s.half_width.max(me.half_width);
    if s.wide || me.wide {
        offset <= reach + 1e-9
    } else {
        offset < reach
    }
}

impl Field<'_> {
    /// Gap to the closest rider ahead of `me` in `lane`, if any: on the same
    /// route along it, or on another route where both ride the same road the
    /// same way (on that road, or on the road `me` turns onto next).
    fn gap_ahead(&self, me: &Slot, lane: f64) -> Option<f64> {
        self.draft_ahead(me, lane).map(|(gap, _)| gap)
    }

    /// The closest rider ahead of `me` in `lane` and the gap to them.
    fn draft_ahead(&self, me: &Slot, lane: f64) -> Option<(f64, &Slot)> {
        self.slots
            .iter()
            .filter(|s| s.id != me.id && in_lane(me, s, lane))
            .filter_map(|s| self.gap_to(me, s).filter(|&gap| gap > 0.0).map(|gap| (gap, s)))
            .min_by(|a, b| a.0.total_cmp(&b.0))
    }

    /// Gap to the closest rider behind `me` in `lane` on its route, if any.
    fn gap_behind(&self, me: &Slot, lane: f64) -> Option<f64> {
        let route = &self.routes[me.route];
        self.slots
            .iter()
            .filter(|s| s.id != me.id && s.route == me.route && s.on_route && me.on_route)
            .filter(|s| (s.lane - lane).abs() < s.half_width.max(me.half_width))
            .map(|s| route.forward_gap(s.position, me.position))
            .filter(|&gap| gap > 0.0 && gap < route.length() / 2.0)
            .min_by(f64::total_cmp)
    }

    /// Signed gap from `me` to `s` (negative: `s` is behind): on the same
    /// route along it, or on another route where both ride the same road the
    /// same way (on that road, or on the road `me` turns onto next).
    fn gap_to(&self, me: &Slot, s: &Slot) -> Option<f64> {
        if s.route == me.route && s.on_route && me.on_route {
            let route = &self.routes[me.route];
            let gap = route.forward_gap(me.position, s.position);
            let along = if gap < route.length() / 2.0 {
                gap
            } else {
                gap - route.length()
            };
            // Turning onto another part of the route, which itself leads there the long way round, or on a
            // road that it rides more than once.
            let shortcut = self.roaming && (me.leaves_plan || me.twice);
            if !shortcut && route.gaps().is_empty() {
                return Some(along);
            }
            return self.gap_by_road(me, s, along, shortcut);
        }
        self.road_gap(me, s)
    }

    /// The gap between two riders of a route who are `along` metres apart on it, the shorter way by road if
    /// they have a `shortcut`. The far side of a ferry is no place ahead.
    fn gap_by_road(&self, me: &Slot, s: &Slot, along: f64, shortcut: bool) -> Option<f64> {
        let across = if shortcut { self.road_gap(me, s) } else { None };
        let route = &self.routes[me.route];
        let behind = if along < 0.0 { s.position } else { me.position };
        let at_sea = |&(gap, _): &(f64, _)| route.forward_gap(behind, gap) < along.abs();
        let along = (!route.gaps().iter().any(at_sea)).then_some(along);
        across
            .into_iter()
            .chain(along)
            .min_by(|a, b| a.abs().total_cmp(&b.abs()))
    }

    /// Signed gap from `me` to `s` on the same road or the one `me` takes next.
    fn road_gap(&self, me: &Slot, s: &Slot) -> Option<f64> {
        let ((step, offset, next), (theirs, their_offset, _)) = (me.road?, s.road?);
        if theirs.key == step.key {
            Some(their_offset - offset)
        } else if theirs.key == next {
            Some(step.length - offset + their_offset)
        } else {
            None
        }
    }

    /// A neighbouring lane to pull out into, the left one first: nobody in or
    /// moving through it from `min_gap` behind `me` to `pass_look` ahead.
    fn passing_lane(&self, me: &Slot, spacing: &SpacingParams) -> Option<u8> {
        let lanes = f64::from(self.routes[me.route].lanes());
        let current = me.lane.round();
        [current - 1.0, current + 1.0]
            .into_iter()
            .filter(|&lane| (0.0..lanes).contains(&lane))
            .find(|&lane| self.free_to_pass_in(me, lane, spacing))
            .map(|lane| lane as u8)
    }

    /// Whether `lane` is clear around `me` for passing: nobody in it, or on
    /// the way into it, from just behind to `pass_look` ahead. A rider ahead
    /// already leaving it doesn't count.
    fn free_to_pass_in(&self, me: &Slot, lane: f64, spacing: &SpacingParams) -> bool {
        !self.slots.iter().any(|s| {
            if s.id == me.id {
                return false;
            }
            let Some(gap) = self
                .gap_to(me, s)
                .filter(|&gap| gap > -spacing.min_gap && gap < spacing.pass_look)
            else {
                return false;
            };
            let in_it = (s.lane - lane).abs() < s.half_width.max(me.half_width) + 0.5;
            let leaving = s.target_lane != lane && gap > 0.0;
            s.target_lane == lane || (in_it && !leaving)
        })
    }

    /// While `me` moves over to `target`: the lane it came from, when a rider
    /// just ahead is moving into `target` too and that lane is clear again.
    fn turn_back_lane(&self, me: &Slot, target: u8, spacing: &SpacingParams) -> Option<u8> {
        let target = f64::from(target);
        let from = if target > me.lane {
            me.lane.floor()
        } else {
            me.lane.ceil()
        };
        let cut_in = self.slots.iter().any(|s| {
            s.id != me.id
                && s.target_lane == target
                && (s.lane - target).abs() > 1e-9
                && self
                    .gap_to(me, s)
                    .is_some_and(|gap| gap > 0.0 && gap < spacing.pass_look)
        });
        (cut_in && from != target && self.free_to_pass_in(me, from, spacing)).then_some(from as u8)
    }

    fn lane_view(&self, me: &Slot) -> LaneView {
        let lanes = self.routes[me.route].lanes();
        LaneView {
            current_lane: me.lane.round().clamp(0.0, f64::from(lanes - 1)) as u8,
            gap_ahead: (0..lanes).map(|l| self.gap_ahead(me, f64::from(l))).collect(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::rng::SplitMix64;
    use crate::route::tests::{flat_loop, square_loop, step};
    use crate::route::{Marker, Point, RouteSpec, WalkStep};

    pub(super) const DT: f64 = 0.05;

    pub(super) fn world_with(route: Route, config: SimConfig) -> World {
        World::new(route, config, Box::new(SplitMix64::new(1234)))
    }

    pub(super) fn empty_world(route: Route) -> World {
        world_with(
            route,
            SimConfig {
                target_riders: 0,
                ..SimConfig::default()
            },
        )
    }

    pub(super) fn ride(world: &mut World, seconds: f64, riders: &[(RiderId, f64)]) {
        let steps = (seconds / DT).round() as usize;
        for _ in 0..steps {
            for &(id, power) in riders {
                world.set_telemetry(id, power, Some(90.0)).unwrap();
            }
            world.tick(DT);
        }
    }

    fn paced_world(target_riders: usize) -> World {
        world_with(
            flat_loop(500.0),
            SimConfig {
                pacer_route: Some("flat".into()),
                bot_race_share: 1.0,
                target_riders,
                ..SimConfig::default()
            },
        )
    }

    #[test]
    fn pacers_hold_their_wkg_across_laps_even_with_no_humans() {
        let mut world = paced_world(5);
        assert_eq!(world.bot_count(), 5);
        let pacers: Vec<_> = world.riders().filter_map(|r| Some((r.id, r.pacer_wkg()?))).collect();
        assert_eq!(pacers.len(), 4);
        for _ in 0..120 {
            ride(&mut world, 1.0, &[]);
            for &(id, wkg) in &pacers {
                let pacer = world.rider(id).unwrap();
                assert!((pacer.power / pacer.mass_kg - wkg).abs() < 1e-9);
            }
        }
        assert!(pacers
            .iter()
            .all(|&(id, _)| world.rider(id).unwrap().odometer > world.route(0).length()));
    }

    #[test]
    fn the_pacer_survives_population_changes_and_sits_out_manual_races() {
        let mut world = paced_world(2);
        let pacer = world.riders().find(|r| r.pacer_wkg().is_some()).unwrap().id;
        let me = world.join_human("Anna", 75.0);
        world.start_race(1, Some(me)).unwrap();
        assert!(!world.entrants(0).any(|id| id == pacer));
        world.leave(me);
        assert!(world.rider(pacer).is_some());
    }

    #[test]
    fn a_pacer_eases_on_climbs() {
        let mut world = world_with(
            square_loop(),
            SimConfig {
                pacer_route: Some("square".into()),
                ..SimConfig::default()
            },
        );
        let id = world.riders().find(|r| r.pacer_wkg().is_some()).unwrap().id;
        world.place_at(id, 375.0);
        world.tick(DT);
        let rider = world.rider(id).unwrap();
        assert!((rider.power / rider.mass_kg - 0.95 * rider.pacer_wkg().unwrap()).abs() < 1e-9);
    }

    #[test]
    fn riders_joining_the_same_pacer_line_up_in_the_draft() {
        let mut world = paced_world(5);
        let first = world.join_human_at(0, "Anna", 71.0, Some(2.2)).unwrap();
        let next = world.join_human_at(0, "Ben", 72.0, Some(2.2)).unwrap();
        let gap = gap_between(&world, next, first);
        assert!(gap >= world.config().spacing.min_gap && gap < world.config().draft.max_gap);
    }

    #[test]
    fn joining_a_pacer_gives_the_rider_a_draft_across_the_lap_line() {
        let mut world = paced_world(2);
        let pacer = world.riders().find(|r| r.pacer_wkg() == Some(1.5)).unwrap().id;
        let kg = world.rider(pacer).unwrap().mass_kg;
        world.place_at(pacer, 1.0);
        let me = world.join_human_at(0, "Anna", kg, Some(1.5)).unwrap();
        assert_eq!(world.rider(me).unwrap().odometer, 0.0);
        let gap = gap_between(&world, me, pacer);
        assert!(gap > 0.0 && gap < world.config().draft.max_gap);
        ride(&mut world, 1.0, &[(me, kg * 1.5)]);
        assert!(
            gap_between(&world, me, pacer) < gap,
            "the draft closes the gap at equal power"
        );
    }

    #[test]
    fn a_new_world_is_filled_with_bots() {
        let world = world_with(square_loop(), SimConfig::default());
        assert_eq!(world.riders().count(), 12);
        assert!(world.riders().all(Rider::is_bot));
    }

    fn bot_profiles(world: &World) -> std::collections::BTreeMap<RiderId, f64> {
        world
            .riders()
            .filter_map(|r| match &r.controller {
                Controller::Bot(brain) => Some((r.id, brain.profile().ftp_wkg)),
                Controller::Human { .. } => None,
            })
            .collect()
    }

    fn world_with_leveled_human(level: f64) -> (World, RiderId) {
        let mut world = world_with(square_loop(), SimConfig::default());
        let human = world.join_human_on(0, "Anna", 70.0).unwrap();
        world.set_level(human, level).unwrap();
        (world, human)
    }

    /// Anna riding at 300 m, and Ben joining beside her.
    fn joined_beside(world: &mut World) -> (Rider, Rider) {
        let anna = world.join_human("Anna", 70.0);
        world.place_at(anna, 300.0);
        world.riders.get_mut(&anna).unwrap().speed = 8.0;
        let ben = world.join_human_beside(anna, "Ben", 70.0).unwrap();
        (world.rider(anna).unwrap().clone(), world.rider(ben).unwrap().clone())
    }

    #[test]
    fn an_invited_rider_starts_in_the_lane_beside_their_friend() {
        let (anna, ben) = joined_beside(&mut world_with(square_loop(), SimConfig::default()));
        assert_eq!(ben.position, anna.position);
        assert_eq!(ben.target_lane.abs_diff(anna.target_lane), 1);
    }

    #[test]
    fn an_invited_rider_starts_at_their_friends_speed() {
        let (anna, ben) = joined_beside(&mut world_with(square_loop(), SimConfig::default()));
        assert_eq!(ben.speed, anna.speed);
    }

    #[test]
    fn a_second_invited_rider_lines_up_behind_the_first() {
        let mut world = world_with(square_loop(), SimConfig::default());
        let (anna, ben) = joined_beside(&mut world);
        let carla = world.join_human_beside(anna.id, "Carla", 70.0).unwrap();
        let gap = ben.position - world.rider(carla).unwrap().position;
        assert!(gap >= world.config.spacing.min_gap, "{gap}");
    }

    #[test]
    fn nobody_starts_beside_a_rider_who_left() {
        let mut world = world_with(square_loop(), SimConfig::default());
        let anna = world.join_human("Anna", 70.0);
        world.leave(anna);
        assert_eq!(world.join_human_beside(anna, "Ben", 70.0), None);
    }

    #[test]
    fn nobody_starts_beside_a_rider_who_is_off_route() {
        let mut world = world_with(square_loop(), SimConfig::default());
        let anna = world.join_human("Anna", 70.0);
        world.force_off_route(anna);
        assert_eq!(world.join_human_beside(anna, "Ben", 70.0), None);
    }

    #[test]
    fn new_bots_match_the_humans() {
        let (mut world, _) = world_with_leveled_human(2.0);
        let mut known = bot_profiles(&world);
        let mut spawned = Vec::new();
        for _ in 0..60 {
            let leaving = *known.keys().next().unwrap();
            assert!(world.leave(leaving));
            known.remove(&leaving);
            for (id, ftp) in bot_profiles(&world) {
                if let std::collections::btree_map::Entry::Vacant(e) = known.entry(id) {
                    e.insert(ftp);
                    spawned.push(ftp);
                }
            }
        }
        assert_eq!(spawned.len(), 60);
        let near = spawned.iter().filter(|w| (1.9..=2.2).contains(*w)).count();
        assert!(near as f64 >= 0.6 * 60.0, "{near} of 60 near the human");
    }

    #[test]
    fn existing_bots_keep_their_profile() {
        let mut world = world_with(square_loop(), SimConfig::default());
        let human = world.join_human_on(0, "Anna", 70.0).unwrap();
        let before = bot_profiles(&world);
        world.set_level(human, 6.0).unwrap();
        let after = bot_profiles(&world);
        assert_eq!(before, after);
    }

    #[test]
    fn levels_belong_to_humans() {
        let mut world = world_with(square_loop(), SimConfig::default());
        let bot = world.riders().next().unwrap().id;
        assert_eq!(world.set_level(bot, 3.0), Err(WorldError::NotHuman(bot)));
        assert_eq!(world.set_level(9999, 3.0), Err(WorldError::UnknownRider(9999)));
    }

    #[test]
    fn bot_names_are_unique() {
        let world = world_with(square_loop(), SimConfig::default());
        let mut names: Vec<&str> = world.riders().map(|r| r.name.as_str()).collect();
        names.sort_unstable();
        names.dedup();
        assert_eq!(names.len(), 12);
    }

    #[test]
    fn bots_ride_on_their_own() {
        let mut world = world_with(square_loop(), SimConfig::default());
        let before: f64 = world.riders().map(|r| r.odometer).sum();
        for _ in 0..200 {
            world.tick(DT);
        }
        let after: f64 = world.riders().map(|r| r.odometer).sum();
        assert!(after > before + 100.0);
    }

    #[test]
    fn routes_without_bots_stay_free_of_them_while_the_others_fill_up() {
        let config = SimConfig {
            target_riders: 3,
            routes_without_bots: vec!["flat".into()],
            ..SimConfig::default()
        };
        let mut world = World::with_network(
            vec![square_loop(), flat_loop(250.0)],
            None,
            config,
            Box::new(SplitMix64::new(7)),
        );
        let me = world.join_human_on(1, "Anna", 70.0).unwrap();
        world.spawn_event_bots(1, 4, &[], BotProfile::SPREAD_WKG);
        ride(&mut world, 5.0, &[(me, 200.0)]);
        let bots_on = |route| world.riders().filter(|r| r.route == route && r.is_bot()).count();
        assert_eq!(bots_on(0), 3);
        assert_eq!(bots_on(1), 0);
        assert_eq!(world.rider(me).unwrap().route, 1);
    }

    #[test]
    fn joining_humans_replace_far_away_bots() {
        let config = SimConfig {
            target_riders: 3,
            bot_despawn_distance_m: 0.0,
            bots_near_human: 0,
            ..SimConfig::default()
        };
        let mut world = world_with(square_loop(), config);
        let id = world.join_human("Anna", 70.0);
        assert_eq!(world.riders().count(), 3);
        assert_eq!(world.human_count(), 1);
        assert!(!world.rider(id).unwrap().is_bot());
    }

    #[test]
    fn surplus_bots_wait_while_a_human_is_close() {
        let config = SimConfig {
            target_riders: 1,
            bot_despawn_distance_m: 10_000.0,
            bots_near_human: 0,
            ..SimConfig::default()
        };
        let mut world = world_with(square_loop(), config);
        world.join_human("Anna", 70.0);
        assert_eq!(world.riders().count(), 2, "bot is still in sight and stays");
    }

    #[test]
    fn leaving_humans_are_replaced_by_bots() {
        let config = SimConfig {
            target_riders: 2,
            bot_despawn_distance_m: 0.0,
            ..SimConfig::default()
        };
        let mut world = world_with(square_loop(), config);
        let id = world.join_human("Anna", 70.0);
        assert!(world.leave(id));
        assert_eq!(world.bot_count(), 2);
        assert!(!world.leave(id));
    }

    #[test]
    fn join_and_leave_produce_events() {
        let mut world = empty_world(square_loop());
        let id = world.join_human("Anna", 70.0);
        world.leave(id);
        let events = world.drain_events();
        assert_eq!(
            events,
            vec![
                WorldEvent::RiderJoined {
                    rider_id: id,
                    name: "Anna".into(),
                    is_bot: false,
                    route: 0,
                },
                WorldEvent::RiderLeft {
                    rider_id: id,
                    name: "Anna".into(),
                    route: 0,
                },
            ]
        );
        assert!(world.drain_events().is_empty());
    }

    #[test]
    fn human_power_moves_the_rider() {
        let mut world = empty_world(flat_loop(10_000.0));
        let id = world.join_human("Anna", 75.0);
        ride(&mut world, 60.0, &[(id, 200.0)]);
        let rider = world.rider(id).unwrap();
        assert!(rider.speed > 8.0, "speed {}", rider.speed);
        assert!(rider.odometer > 300.0);
    }

    #[test]
    fn telemetry_is_sanitised() {
        let mut world = empty_world(square_loop());
        let id = world.join_human("Anna", 75.0);
        world.set_telemetry(id, -50.0, Some(f64::NAN)).unwrap();
        assert_eq!(world.rider(id).unwrap().power, 0.0);
        assert_eq!(world.rider(id).unwrap().cadence, None);
        world.set_telemetry(id, 99_999.0, None).unwrap();
        assert_eq!(world.rider(id).unwrap().power, 2500.0);
        assert_eq!(
            world.set_telemetry(999, 100.0, None),
            Err(WorldError::UnknownRider(999))
        );
    }

    #[test]
    fn stale_telemetry_stops_pedalling() {
        let mut world = empty_world(flat_loop(10_000.0));
        let id = world.join_human("Anna", 75.0);
        ride(&mut world, 30.0, &[(id, 250.0)]);
        for _ in 0..(5.0 / DT) as usize {
            world.tick(DT);
        }
        assert_eq!(world.rider(id).unwrap().power, 0.0);
    }

    #[test]
    fn a_time_trial_rider_only_saves_drag_behind_a_teammate() {
        let follow = |teammate: Option<bool>| {
            let mut world = empty_world(flat_loop(10_000.0));
            let leader = world.join_human("Leader", 75.0);
            let follower = world.join_human("Follower", 75.0);
            put(&mut world, leader, 13.0, 0, 10.0);
            put(&mut world, follower, 10.0, 0, 10.0);
            world.set_draft_team(leader, teammate.map(|same| if same { follower } else { leader }));
            world.set_draft_team(follower, Some(follower));
            ride(&mut world, 1.0, &[(leader, 200.0), (follower, 200.0)]);
            world.rider(follower).unwrap().speed - world.rider(leader).unwrap().speed
        };
        assert_eq!(follow(None), 0.0);
        assert_eq!(follow(Some(false)), 0.0);
        assert!(follow(Some(true)) > 0.0);
    }

    #[test]
    fn drafting_rider_closes_the_gap_at_equal_power() {
        let mut world = empty_world(flat_loop(10_000.0));
        let leader = world.join_human("Leader", 75.0);
        let follower = world.join_human("Follower", 75.0);
        // Get both up to speed side by side, then put the follower 3 m behind.
        world.shift_lane(follower, 1).unwrap();
        ride(&mut world, 60.0, &[(leader, 200.0), (follower, 200.0)]);
        world.riders.get_mut(&follower).unwrap().position = world.rider(leader).unwrap().position - 3.0;
        world.shift_lane(follower, -1).unwrap();
        world.riders.get_mut(&follower).unwrap().lane = world.rider(leader).unwrap().lane;
        ride(&mut world, 10.0, &[(leader, 200.0), (follower, 200.0)]);

        let gap = world.route(0).forward_gap(
            world.rider(follower).unwrap().position,
            world.rider(leader).unwrap().position,
        );
        assert!(gap < 3.0, "gap should shrink in the draft, was {gap}");
    }

    /// Puts a rider in `lane` at `position`, already riding at `speed`.
    fn put(world: &mut World, id: RiderId, position: f64, lane: u8, speed: f64) {
        let rider = world.riders.get_mut(&id).unwrap();
        rider.position = position;
        rider.speed = speed;
        rider.lane = f64::from(lane);
        rider.target_lane = lane;
    }

    /// Signed gap from `from` to `to` along the loop (negative = `to` is behind).
    fn gap_between(world: &World, from: RiderId, to: RiderId) -> f64 {
        let route = world.route(0);
        let gap = route.forward_gap(world.rider(from).unwrap().position, world.rider(to).unwrap().position);
        if gap > route.length() / 2.0 {
            gap - route.length()
        } else {
            gap
        }
    }

    /// Rides like `ride`; returns the smallest distance between the two riders while they share a lane.
    fn closest_in_lane(world: &mut World, seconds: f64, riders: &[(RiderId, f64)], a: RiderId, b: RiderId) -> f64 {
        let mut closest = f64::INFINITY;
        for _ in 0..(seconds / DT).round() as usize {
            for &(id, power) in riders {
                world.set_telemetry(id, power, Some(90.0)).unwrap();
            }
            world.tick(DT);
            if (world.rider(a).unwrap().lane - world.rider(b).unwrap().lane).abs() < 0.5 {
                closest = closest.min(gap_between(world, a, b).abs());
            }
        }
        closest
    }

    #[test]
    fn a_rider_closing_in_sits_on_the_wheel_instead_of_riding_through() {
        let mut world = empty_world(flat_loop(10_000.0));
        let leader = world.join_human("Leader", 75.0);
        let follower = world.join_human("Follower", 75.0);
        put(&mut world, leader, 106.0, 1, 10.0);
        put(&mut world, follower, 100.0, 1, 10.0);

        let riders = [(leader, 200.0), (follower, 200.0)];
        let closest = closest_in_lane(&mut world, 30.0, &riders, follower, leader);

        let gap = gap_between(&world, follower, leader);
        let min_gap = SpacingParams::default().min_gap;
        assert!(
            closest > min_gap - 0.1,
            "never closer than a bike length, came to {closest}"
        );
        assert!(gap < min_gap + 0.5, "closed in on the wheel, gap {gap}");
    }

    #[test]
    fn a_much_stronger_rider_pulls_out_and_passes() {
        let mut world = empty_world(flat_loop(10_000.0));
        let leader = world.join_human("Leader", 75.0);
        let follower = world.join_human("Follower", 75.0);
        put(&mut world, leader, 106.0, 1, 9.0);
        put(&mut world, follower, 100.0, 1, 9.0);

        let riders = [(leader, 150.0), (follower, 400.0)];
        let closest = closest_in_lane(&mut world, 30.0, &riders, follower, leader);

        assert!(
            closest > SpacingParams::default().min_gap - 0.1,
            "passed beside, not through: {closest}"
        );
        assert!(gap_between(&world, leader, follower) > 10.0, "went past");
    }

    /// `follower` on `leader`'s wheel in lane 1, both settled at 200 W.
    fn on_the_wheel(world: &mut World) -> (RiderId, RiderId) {
        let leader = world.join_human("Leader", 75.0);
        let follower = world.join_human("Follower", 75.0);
        put(world, leader, 102.0, 1, 8.7);
        put(world, follower, 100.0, 1, 8.7);
        ride(world, 20.0, &[(leader, 200.0), (follower, 200.0)]);
        (leader, follower)
    }

    #[test]
    fn riders_speeding_up_together_at_equal_power_stay_in_the_draft() {
        let mut world = empty_world(flat_loop(10_000.0));
        let leader = world.join_human("Leader", 75.0);
        let follower = world.join_human("Follower", 75.0);
        put(&mut world, leader, 102.2, 1, 5.0);
        put(&mut world, follower, 100.0, 1, 5.0);

        ride(&mut world, 30.0, &[(leader, 200.0), (follower, 200.0)]);

        assert_eq!(
            world.rider(follower).unwrap().target_lane,
            1,
            "not pulled out of the draft"
        );
        assert!(gap_between(&world, follower, leader) < 2.5, "still on the wheel");
    }

    #[test]
    fn a_rider_a_tenth_stronger_passes_instead_of_waiting_on_the_wheel() {
        let mut world = empty_world(flat_loop(10_000.0));
        let (leader, follower) = on_the_wheel(&mut world);

        ride(&mut world, 90.0, &[(leader, 200.0), (follower, 220.0)]);

        assert!(gap_between(&world, leader, follower) > 2.0, "went past");
    }

    #[test]
    fn on_the_wheel_a_rider_keeps_up_with_a_fifth_less_power() {
        let mut world = empty_world(flat_loop(10_000.0));
        let (leader, follower) = on_the_wheel(&mut world);

        ride(&mut world, 60.0, &[(leader, 200.0), (follower, 160.0)]);

        assert_eq!(world.rider(follower).unwrap().lane, 1.0, "still in the leader's lane");
        assert!(gap_between(&world, follower, leader) < 2.5, "held the wheel");
    }

    #[test]
    fn a_moments_surge_does_not_pull_a_rider_out_of_the_draft() {
        let mut world = empty_world(flat_loop(10_000.0));
        let (leader, follower) = on_the_wheel(&mut world);

        ride(&mut world, 0.5, &[(leader, 200.0), (follower, 320.0)]);
        ride(&mut world, 10.0, &[(leader, 200.0), (follower, 200.0)]);

        assert_eq!(world.rider(follower).unwrap().target_lane, 1, "stayed on the wheel");
    }

    #[test]
    fn a_trainers_jittery_power_does_not_pull_a_rider_out_of_the_draft() {
        let mut world = empty_world(flat_loop(10_000.0));
        let (leader, follower) = on_the_wheel(&mut world);
        // A new reading every second, up to 25 W either side of the leader's 200 W.
        let mut seed = 7u64;
        for _ in 0..60 {
            seed = seed
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1_442_695_040_888_963_407);
            let jitter = ((seed >> 33) as f64 / f64::from(u32::MAX >> 1) * 2.0 - 1.0) * 25.0;
            ride(&mut world, 1.0, &[(leader, 200.0), (follower, 200.0 + jitter)]);
        }

        assert_eq!(world.rider(follower).unwrap().target_lane, 1, "stayed on the wheel");
    }

    #[test]
    fn a_rider_suddenly_too_close_drops_back_gently() {
        let mut world = empty_world(flat_loop(10_000.0));
        let leader = world.join_human("Leader", 75.0);
        let follower = world.join_human("Follower", 75.0);
        put(&mut world, leader, 100.5, 1, 8.7);
        put(&mut world, follower, 100.0, 1, 8.7);

        let mut hardest: f64 = 0.0;
        for _ in 0..(8.0 / DT) as usize {
            let before = world.rider(follower).unwrap().speed;
            ride(&mut world, DT, &[(leader, 200.0), (follower, 200.0)]);
            hardest = hardest.max((before - world.rider(follower).unwrap().speed) / DT);
        }

        let max_brake = SpacingParams::default().max_brake;
        assert!(hardest <= max_brake + 0.2, "no jolt: braked at {hardest:.1} m/s²");
        assert!(
            gap_between(&world, follower, leader) > SpacingParams::default().min_gap - 0.1,
            "made room again"
        );
    }

    #[test]
    fn a_rider_ridden_through_keeps_its_speed() {
        let mut world = empty_world(
            Route::new(RouteSpec {
                id: "one".into(),
                name: "One lane".into(),
                lanes: 1,
                seed: 1,
                points: vec![Point::new(0.0, 0.0, 0.0), Point::new(5000.0, 0.0, 0.0)],
                markers: vec![],
                walk: vec![],
                gaps: vec![],
            })
            .unwrap(),
        );
        let leader = world.join_human("Leader", 75.0);
        let follower = world.join_human("Follower", 75.0);
        put(&mut world, leader, 110.0, 0, 8.6);
        put(&mut world, follower, 100.0, 0, 8.6);

        let mut slowest = f64::INFINITY;
        for _ in 0..(90.0 / DT) as usize {
            ride(&mut world, DT, &[(leader, 200.0), (follower, 260.0)]);
            slowest = slowest.min(world.rider(leader).unwrap().speed);
        }

        assert!(gap_between(&world, leader, follower) > 2.0, "slipped through");
        assert!(
            slowest > 8.6 - 0.6,
            "not braked by the rider going through: {:.1} km/h",
            slowest * 3.6
        );
    }

    #[test]
    fn pulling_out_a_rider_turns_back_when_the_rider_ahead_moves_into_the_same_lane() {
        let mut world = empty_world(flat_loop(10_000.0));
        let leader = world.join_human("Leader", 75.0);
        let follower = world.join_human("Follower", 75.0);
        // Both just set off from lane 1 towards lane 2, the leader 4 m ahead.
        put(&mut world, leader, 104.0, 1, 8.5);
        put(&mut world, follower, 100.0, 1, 8.5);
        for id in [leader, follower] {
            let rider = world.riders.get_mut(&id).unwrap();
            rider.lane = 1.1;
            rider.target_lane = 2;
        }

        let mut widest: f64 = 0.0;
        for _ in 0..(10.0 / DT) as usize {
            ride(&mut world, DT, &[(leader, 150.0), (follower, 400.0)]);
            widest = widest.max(world.rider(follower).unwrap().lane);
        }

        assert!(
            widest < 1.3,
            "turned back at once instead of weaving: reached lane {widest:.2}"
        );
        assert!(
            gap_between(&world, leader, follower) > 2.0,
            "went past on the side the leader left"
        );
    }

    /// A wall across all four lanes: `leader` in lane 1 ahead of `follower`,
    /// riders alongside the follower in lanes 0 and 2 and one in lane 3.
    fn boxed_in(world: &mut World) -> (RiderId, RiderId, [(RiderId, f64); 5]) {
        let leader = world.join_human("Leader", 75.0);
        let follower = world.join_human("Follower", 75.0);
        let wall = [0u8, 2, 3].map(|lane| world.join_human(&format!("Lane {lane}"), 75.0));
        put(world, leader, 103.0, 1, 9.0);
        put(world, follower, 100.0, 1, 9.0);
        for (id, lane) in wall.iter().zip([0u8, 2, 3]) {
            put(world, *id, 100.5, lane, 9.0);
        }
        let riders = [
            (leader, 150.0),
            (follower, 400.0),
            (wall[0], 150.0),
            (wall[1], 150.0),
            (wall[2], 150.0),
        ];
        (leader, follower, riders)
    }

    #[test]
    fn boxed_in_a_stronger_rider_first_waits_behind() {
        let mut world = empty_world(flat_loop(10_000.0));
        let (leader, follower, riders) = boxed_in(&mut world);

        let closest = closest_in_lane(&mut world, 2.5, &riders, follower, leader);

        assert!(
            closest > SpacingParams::default().min_gap - 0.1,
            "stayed off the wheel ahead: {closest}"
        );
        assert_eq!(world.rider(follower).unwrap().target_lane, 1, "nowhere to pull out to");
        assert!(gap_between(&world, follower, leader) > 0.0, "still behind");
    }

    #[test]
    fn boxed_in_for_a_while_a_stronger_rider_slips_through() {
        let mut world = empty_world(flat_loop(10_000.0));
        let (leader, follower, riders) = boxed_in(&mut world);

        ride(&mut world, 20.0, &riders);

        assert!(gap_between(&world, leader, follower) > 5.0, "got past the wall");
    }

    #[test]
    fn a_line_up_puts_the_riders_in_rows_behind_the_line() {
        let mut world = empty_world(flat_loop(10_000.0));
        let ids: Vec<RiderId> = (0..6).map(|i| world.join_human(&format!("R{i}"), 75.0)).collect();

        let behind = world.line_up(0, &ids);

        let length = world.route(0).length();
        let spots: Vec<(f64, f64, f64)> = ids
            .iter()
            .map(|id| {
                let r = world.rider(*id).unwrap();
                (r.lane, (length - r.position) % length, behind[id])
            })
            .collect();
        assert_eq!(
            spots,
            vec![
                (0.0, 0.0, 0.0),
                (1.0, 0.0, 0.0),
                (2.0, 0.0, 0.0),
                (3.0, 0.0, 0.0),
                (0.0, 2.5, 2.5),
                (1.0, 2.5, 2.5)
            ]
        );
    }

    #[test]
    fn a_race_counts_from_the_line_also_for_the_back_rows() {
        let mut world = empty_world(flat_loop(10_000.0));
        let ids: Vec<RiderId> = (0..6).map(|i| world.join_human(&format!("R{i}"), 75.0)).collect();

        world.start_scheduled_race(0, 1, &ids).unwrap();

        assert_eq!(world.rider(ids[0]).unwrap().race_distance(), Some(0.0));
        assert_eq!(world.rider(ids[5]).unwrap().race_distance(), Some(-2.5));
    }

    #[test]
    fn lane_changes_take_about_a_second() {
        let mut world = empty_world(square_loop());
        let id = world.join_human("Anna", 70.0);
        let start = world.rider(id).unwrap().lane;
        world.shift_lane(id, 1).unwrap();
        world.tick(0.5);
        assert!((world.rider(id).unwrap().lane - (start + 0.5)).abs() < 1e-9);
        world.tick(0.5);
        assert!((world.rider(id).unwrap().lane - (start + 1.0)).abs() < 1e-9);
    }

    #[test]
    fn lanes_are_clamped_to_the_road() {
        let mut world = empty_world(square_loop());
        let id = world.join_human("Anna", 70.0);
        for _ in 0..10 {
            world.shift_lane(id, -1).unwrap();
        }
        assert_eq!(world.rider(id).unwrap().target_lane, 0);
        for _ in 0..10 {
            world.shift_lane(id, 1).unwrap();
        }
        assert_eq!(world.rider(id).unwrap().target_lane, 3);
    }

    /// 100 m on the square loop's descent (-4 %, 750..1000 m), in the rightmost lane.
    fn parked_on_a_descent(speed: f64) -> (World, RiderId) {
        let mut world = empty_world(square_loop());
        let id = world.join_human("Anna", 70.0);
        let rider = world.riders.get_mut(&id).unwrap();
        rider.position = 850.0;
        rider.speed = speed;
        (world, id)
    }

    #[test]
    fn a_parked_rider_brakes_to_a_stop_on_a_descent() {
        let (mut world, id) = parked_on_a_descent(10.0);
        assert!(world.grade_for(id).unwrap() < -1.0);
        world.park(id).unwrap();
        ride(&mut world, 10.0, &[(id, 0.0)]);
        assert_eq!(world.rider(id).unwrap().speed, 0.0);
        let stopped_at = world.rider(id).unwrap().position;
        ride(&mut world, 10.0, &[(id, 0.0)]);
        assert_eq!(world.rider(id).unwrap().speed, 0.0);
        assert_eq!(world.rider(id).unwrap().position, stopped_at);
    }

    #[test]
    fn power_is_ignored_while_parked() {
        let mut world = empty_world(flat_loop(2000.0));
        let id = world.join_human("Anna", 70.0);
        world.park(id).unwrap();
        ride(&mut world, 5.0, &[(id, 300.0)]);
        assert_eq!(world.rider(id).unwrap().speed, 0.0);
        world.unpark(id).unwrap();
        ride(&mut world, 5.0, &[(id, 300.0)]);
        assert!(world.rider(id).unwrap().speed > 1.0);
    }

    #[test]
    fn a_parked_rider_moves_onto_the_shoulder_and_back() {
        let mut world = empty_world(flat_loop(2000.0));
        let id = world.join_human("Anna", 70.0);
        world.park(id).unwrap();
        ride(&mut world, 3.0, &[(id, 0.0)]);
        assert!((world.rider(id).unwrap().lane - 3.7).abs() < 1e-9);
        world.unpark(id).unwrap();
        ride(&mut world, 3.0, &[(id, 0.0)]);
        let rider = world.rider(id).unwrap();
        assert!((rider.lane - f64::from(rider.target_lane)).abs() < 1e-9);
    }

    #[test]
    fn unparking_merges_back_into_the_rightmost_lane() {
        let mut world = empty_world(flat_loop(2000.0));
        let id = world.join_human("Anna", 70.0);
        world.riders.get_mut(&id).unwrap().target_lane = 0;
        world.park(id).unwrap();
        world.unpark(id).unwrap();
        assert_eq!(world.rider(id).unwrap().target_lane, 3);
    }

    #[test]
    fn riders_who_rest_at_one_spot_take_the_free_seats_in_turn() {
        let mut world = empty_world(square_loop());
        let ids: Vec<RiderId> = ["Anna", "Ben", "Cleo"]
            .iter()
            .map(|n| world.join_human(n, 70.0))
            .collect();
        for &id in &ids[..2] {
            world.park_at(id, "quay").unwrap();
        }
        let seat = |world: &World, id| world.rider(id).unwrap().rest.clone().map(|rest| rest.seat);
        assert_eq!((seat(&world, ids[0]), seat(&world, ids[1])), (Some(0), Some(1)));
        world.unpark(ids[0]).unwrap();
        world.park_at(ids[2], "quay").unwrap();
        assert_eq!((seat(&world, ids[0]), seat(&world, ids[2])), (None, Some(0)));
    }

    #[test]
    fn asking_for_the_same_spot_again_keeps_the_seat() {
        let mut world = empty_world(square_loop());
        let (anna, ben) = (world.join_human("Anna", 70.0), world.join_human("Ben", 70.0));
        world.park_at(anna, "quay").unwrap();
        world.park_at(ben, "quay").unwrap();
        world.unpark(anna).unwrap();
        world.park_at(ben, "quay").unwrap();
        assert_eq!(world.rider(ben).unwrap().rest.as_ref().unwrap().seat, 1);
    }

    #[test]
    fn a_plain_pause_gets_a_resting_rider_up_but_not_onto_the_road() {
        let mut world = empty_world(square_loop());
        let anna = world.join_human("Anna", 70.0);
        world.park_at(anna, "quay").unwrap();
        world.park(anna).unwrap();
        let rider = world.rider(anna).unwrap();
        assert!(rider.parked && rider.rest.is_none());
    }

    #[test]
    fn nobody_drafts_behind_a_parked_rider() {
        let follower_speed = |parked_ahead: bool| {
            let mut world = empty_world(flat_loop(2000.0));
            let follower = world.join_human("Bea", 70.0);
            if parked_ahead {
                let ahead = world.join_human("Anna", 70.0);
                world.place_at(ahead, 2.0);
                world.park(ahead).unwrap();
                // Same lane as the follower, as if just parked.
                world.riders.get_mut(&ahead).unwrap().lane = world.riders[&follower].lane;
            }
            ride(&mut world, 5.0, &[(follower, 250.0)]);
            world.rider(follower).unwrap().speed
        };
        // With a parked rider 2 m ahead the follower rides exactly as if alone.
        assert_eq!(follower_speed(true), follower_speed(false));
    }

    #[test]
    fn park_is_rejected_in_a_race_an_event_and_a_vehicle() {
        let mut world = empty_world(flat_loop(2000.0));
        let racer = world.join_human("Anna", 70.0);
        world.start_race(1, None).unwrap();
        world.join_race(racer).unwrap();
        assert_eq!(world.park(racer), Err(WorldError::PauseRejected));

        let eventer = world.join_human("Bea", 70.0);
        world.lock_turns(eventer, true);
        assert_eq!(world.park(eventer), Err(WorldError::PauseRejected));

        let mut world = empty_world(flat_loop(2000.0));
        let captain = world.join_human("Cy", 70.0);
        world
            .create_vehicle(captain, VehicleKind::Tandem, false, &|_| false)
            .unwrap();
        assert_eq!(world.park(captain), Err(WorldError::PauseRejected));
        assert_eq!(world.park(9999), Err(WorldError::UnknownRider(9999)));
    }

    #[test]
    fn joining_a_race_or_event_unparks() {
        let mut world = empty_world(flat_loop(2000.0));
        let racer = world.join_human("Anna", 70.0);
        world.park(racer).unwrap();
        world.start_race(1, None).unwrap();
        world.join_race(racer).unwrap();
        assert!(!world.rider(racer).unwrap().parked);

        let eventer = world.join_human("Bea", 70.0);
        world.park(eventer).unwrap();
        world.lock_turns(eventer, true);
        assert!(!world.rider(eventer).unwrap().parked);
    }

    #[test]
    fn a_workout_rider_is_parked_and_stays_parked() {
        let mut world = empty_world(flat_loop(2000.0));
        let id = world.join_human("Anna", 70.0);
        let start = world.rider(id).unwrap().position;
        world.start_workout(id).unwrap();
        world.unpark(id).unwrap();
        ride(&mut world, 5.0, &[(id, 300.0)]);
        let rider = world.rider(id).unwrap();
        assert!(rider.parked);
        assert_eq!(rider.speed, 0.0);
        assert_eq!(rider.position, start);
    }

    #[test]
    fn workout_riders_are_not_counted_as_humans() {
        let mut world = empty_world(flat_loop(2000.0));
        world.join_human("Anna", 70.0);
        let ben = world.join_human("Ben", 70.0);
        world.start_workout(ben).unwrap();
        assert_eq!(world.count_on(0).0, 1);
    }

    #[test]
    fn a_race_started_by_another_rider_leaves_a_workout_rider_alone() {
        let mut world = empty_world(flat_loop(2000.0));
        let anna = world.join_human("Anna", 70.0);
        let ben = world.join_human("Ben", 70.0);
        world.start_workout(anna).unwrap();
        world.start_race(1, Some(ben)).unwrap();
        assert!(!world.is_entered(anna));
        assert!(world.rider(anna).unwrap().parked);
        assert_eq!(world.join_race(anna), Err(WorldError::InEvent));
        assert!(!world.is_entered(anna));
        assert!(world.rider(anna).unwrap().parked);
    }

    #[test]
    fn a_workout_rider_cannot_start_a_race_or_be_unparked_by_an_event() {
        let mut world = empty_world(flat_loop(2000.0));
        let anna = world.join_human("Anna", 70.0);
        world.start_workout(anna).unwrap();
        assert_eq!(world.start_race(1, Some(anna)), Err(WorldError::InEvent));
        world.lock_turns(anna, true);
        assert!(world.rider(anna).unwrap().parked);
    }

    #[test]
    fn start_workout_is_rejected_in_a_race() {
        let mut world = empty_world(flat_loop(2000.0));
        let anna = world.join_human("Anna", 70.0);
        world.start_race(1, None).unwrap();
        world.join_race(anna).unwrap();
        assert_eq!(world.start_workout(anna), Err(WorldError::PauseRejected));
        assert!(!world.rider(anna).unwrap().workout);
    }

    #[test]
    fn grade_follows_the_route() {
        let mut world = empty_world(square_loop());
        let id = world.join_human("Anna", 70.0);
        world.riders.get_mut(&id).unwrap().position = 100.0;
        assert_eq!(world.grade_for(id), Some(0.0));
        world.riders.get_mut(&id).unwrap().position = 300.0;
        assert!((world.grade_for(id).unwrap() - 4.0).abs() < 1e-9);
    }

    #[test]
    fn a_full_race_produces_ordered_results() {
        let config = SimConfig {
            target_riders: 0,
            race_countdown_s: 1.0,
            ..SimConfig::default()
        };
        let mut world = world_with(flat_loop(1000.0), config);
        let strong = world.join_human("Strong", 70.0);
        let weak = world.join_human("Weak", 70.0);
        world.riders.get_mut(&strong).unwrap().position = 500.0;
        world.start_race(1, Some(strong)).unwrap();
        world.join_race(weak).unwrap();
        world.drain_events();

        ride(&mut world, 1.0, &[(strong, 300.0), (weak, 150.0)]);
        assert_eq!(
            world.rider(strong).unwrap().position,
            world.rider(strong).unwrap().speed * DT
        );
        assert!(matches!(world.race(0).phase(), RacePhase::Running { .. }));

        ride(&mut world, 300.0, &[(strong, 300.0), (weak, 150.0)]);
        assert!(matches!(world.race(0).phase(), RacePhase::Finished { laps: 1 }));
        let results: Vec<&str> = world.race(0).results().iter().map(|r| r.name.as_str()).collect();
        assert_eq!(results, vec!["Strong", "Weak"]);
        assert!(world.race(0).results()[0].time_s < world.race(0).results()[1].time_s);

        let events = world.drain_events();
        assert!(events.contains(&WorldEvent::Race {
            route: 0,
            event: RaceEvent::Started { laps: 1 }
        }));
        assert!(events.contains(&WorldEvent::Race {
            route: 0,
            event: RaceEvent::Finished
        }));
        assert!(world.riders().all(|r| r.race_start_odometer.is_none()));
    }

    #[test]
    fn bots_race_too_and_are_marked_in_results() {
        let config = SimConfig {
            target_riders: 3,
            race_countdown_s: 0.0,
            bot_race_share: 1.0,
            ..SimConfig::default()
        };
        let mut world = world_with(flat_loop(1000.0), config);
        world.start_race(1, None).unwrap();
        for _ in 0..(400.0 / DT) as usize {
            world.tick(DT);
        }
        assert_eq!(world.race(0).results().len(), 3);
        assert!(world.race(0).results().iter().all(|r| r.is_bot));
    }

    #[test]
    fn riders_joining_mid_race_do_not_take_part() {
        let config = SimConfig {
            target_riders: 0,
            race_countdown_s: 0.0,
            ..SimConfig::default()
        };
        let mut world = world_with(flat_loop(1000.0), config);
        let early = world.join_human("Early", 70.0);
        world.start_race(1, Some(early)).unwrap();
        world.tick(DT);
        let late = world.join_human("Late", 70.0);
        ride(&mut world, 200.0, &[(early, 300.0), (late, 300.0)]);
        let names: Vec<&str> = world.race(0).results().iter().map(|r| r.name.as_str()).collect();
        assert_eq!(names, vec!["Early"]);
    }

    #[test]
    fn same_seed_gives_the_same_world() {
        let run = || {
            let mut world = world_with(square_loop(), SimConfig::default());
            for _ in 0..500 {
                world.tick(DT);
            }
            world.riders().map(|r| (r.name.clone(), r.position)).collect::<Vec<_>>()
        };
        assert_eq!(run(), run());
    }

    #[test]
    fn only_entrants_race_and_everyone_else_keeps_riding() {
        let config = SimConfig {
            target_riders: 0,
            race_countdown_s: 1.0,
            ..SimConfig::default()
        };
        let mut world = world_with(flat_loop(1000.0), config);
        let racer = world.join_human("Racer", 70.0);
        let tourist = world.join_human("Tourist", 70.0);
        let late = world.join_human("Late", 70.0);
        world.riders.get_mut(&tourist).unwrap().position = 400.0;
        world.start_race(1, Some(racer)).unwrap();
        assert!(world.is_entered(racer));
        assert!(!world.is_entered(tourist));
        world.join_race(late).unwrap();

        ride(&mut world, 1.0, &[(racer, 200.0), (tourist, 200.0), (late, 200.0)]);
        assert!(matches!(world.race(0).phase(), RacePhase::Running { .. }));
        assert!(world.rider(racer).unwrap().race_start_odometer.is_some());
        assert!(world.rider(late).unwrap().race_start_odometer.is_some());
        assert!(
            world.rider(tourist).unwrap().race_start_odometer.is_none(),
            "not dragged into the race"
        );
        assert!(
            world.rider(tourist).unwrap().position > 400.0,
            "not moved to the start line"
        );
        assert_eq!(
            world.join_race(tourist),
            Err(WorldError::Race(RaceError::NotOpen)),
            "the field closes at the start"
        );

        // Withdrawing mid-race: no result; the race ends with the remaining racer.
        world.leave_race(late);
        assert!(world.rider(late).unwrap().race_start_odometer.is_none());
        ride(&mut world, 300.0, &[(racer, 300.0), (tourist, 200.0), (late, 200.0)]);
        let results: Vec<&str> = world.race(0).results().iter().map(|r| r.name.as_str()).collect();
        assert_eq!(results, vec!["Racer"]);
        assert!(matches!(world.race(0).phase(), RacePhase::Finished { .. }));
        assert_eq!(world.entrants(0).count(), 0);
    }

    #[test]
    fn a_share_of_the_bots_enters_and_entered_bots_stay_until_the_finish() {
        let config = SimConfig {
            target_riders: 20,
            race_countdown_s: 5.0,
            ..SimConfig::default()
        };
        let mut world = world_with(flat_loop(1000.0), config);
        world.start_race(1, None).unwrap();
        let entered = world.entrants(0).count();
        assert!((6..=18).contains(&entered), "about 60 % of 20 bots, got {entered}");
        // Humans joining push surplus bots out, but never entered ones.
        let entered_ids: Vec<RiderId> = world.entrants(0).collect();
        for i in 0..10 {
            world.join_human(&format!("Human {i}"), 70.0);
        }
        assert!(entered_ids.iter().all(|id| world.rider(*id).is_some()));
    }

    #[test]
    fn joining_needs_an_open_race_and_a_known_rider() {
        let mut world = world_with(
            flat_loop(1000.0),
            SimConfig {
                target_riders: 0,
                ..SimConfig::default()
            },
        );
        let id = world.join_human("Anna", 70.0);
        assert_eq!(world.join_race(id), Err(WorldError::Race(RaceError::NotOpen)));
        world.start_race(2, None).unwrap();
        assert_eq!(world.join_race(999), Err(WorldError::UnknownRider(999)));
        world.join_race(id).unwrap();
        world.leave_race(id);
        assert!(!world.is_entered(id));
        world.leave(id);
        assert_eq!(world.entrants(0).count(), 0);
    }

    // --- one world, several routes (#14) ------------------------------------

    /// A flat loop that rides the 1000 m road `shared` (west to east, or back
    /// with `dir` -1) and returns on its own road `side` metres to the north
    /// (south when negative).
    fn loop_over_shared(id: &str, dir: i8, side: f64) -> Route {
        let mut points = vec![
            Point::new(0.0, 0.0, 0.0),
            Point::new(1000.0, 0.0, 0.0),
            Point::new(1000.0, side, 0.0),
            Point::new(0.0, side, 0.0),
        ];
        if dir < 0 {
            points = vec![
                Point::new(1000.0, 0.0, 0.0),
                Point::new(0.0, 0.0, 0.0),
                Point::new(0.0, side, 0.0),
                Point::new(1000.0, side, 0.0),
            ];
        }
        let length = 2000.0 + 2.0 * side.abs();
        Route::new(RouteSpec {
            id: id.into(),
            name: id.into(),
            lanes: 4,
            seed: 1,
            points,
            markers: vec![],
            walk: vec![
                step("shared", dir, 0.0, 1000.0, 1000.0),
                step(&format!("{id}-back"), 1, 1000.0, length, length - 1000.0),
            ],
            gaps: vec![],
        })
        .unwrap()
    }

    fn map_world(target_riders: usize) -> World {
        World::with_routes(
            vec![
                loop_over_shared("north", 1, 400.0),
                loop_over_shared("south", 1, -400.0),
                loop_over_shared("back", -1, -200.0),
            ],
            SimConfig {
                target_riders,
                race_countdown_s: 0.0,
                ..SimConfig::default()
            },
            Box::new(SplitMix64::new(99)),
        )
    }

    pub(super) fn place(world: &mut World, id: RiderId, position: f64, speed: f64) {
        let rider = world.riders.get_mut(&id).unwrap();
        rider.position = position;
        rider.speed = speed;
        rider.lane = 1.0;
        rider.target_lane = 1;
    }

    pub(super) fn gap_of(world: &World, id: RiderId) -> Option<f64> {
        let slots: Vec<Slot> = world.riders().map(|r| world.slot(r)).collect();
        let field = Field {
            routes: &world.routes,
            slots: &slots,
            roaming: world.ridden.is_some(),
        };
        let me = slots.iter().find(|s| s.id == id).unwrap();
        field.gap_ahead(me, me.lane)
    }

    #[test]
    fn every_route_of_a_map_gets_its_bots() {
        let world = map_world(4);
        for route in 0..3 {
            assert_eq!(world.count_on(route), (0, 4));
        }
        assert_eq!(world.route_index("south"), Some(1));
        assert_eq!(world.route_index("nowhere"), None);
    }

    #[test]
    fn bot_groups_spread_out_instead_of_piling_up() {
        let world = map_world(10);
        // One rider of each group (a bot riding alone is a group of its own).
        let mut seen = BTreeSet::new();
        let at: Vec<(f64, f64)> = world
            .riders()
            .filter(|r| match &r.controller {
                Controller::Bot(brain) => brain.group().is_none_or(|g| seen.insert(g)),
                Controller::Human { .. } => true,
            })
            .map(|r| world.rider_xy(r))
            .collect();
        let closest = at
            .iter()
            .enumerate()
            .flat_map(|(i, &a)| at[i + 1..].iter().map(move |&b| distance(a, b)))
            .fold(f64::INFINITY, f64::min);
        // 30 bots in groups on 7.6 km of road: random starts would put some within a few metres.
        assert!(at.len() >= 6, "{} groups", at.len());
        assert!(closest > 25.0, "two groups start {closest:.1} m apart");
    }

    #[test]
    fn riders_of_different_routes_draft_each_other_on_a_shared_road() {
        let mut world = map_world(0);
        let leader = world.join_human_on(0, "Leader", 75.0).unwrap();
        let follower = world.join_human_on(1, "Follower", 75.0).unwrap();
        place(&mut world, leader, 400.0, 9.0);
        place(&mut world, follower, 397.0, 9.0);
        assert_eq!(gap_of(&world, follower), Some(3.0));
        assert_eq!(gap_of(&world, leader), None, "nobody ahead of the leader");
        ride(&mut world, 10.0, &[(leader, 200.0), (follower, 200.0)]);
        let gap = world.rider(leader).unwrap().position - world.rider(follower).unwrap().position;
        assert!(gap < 3.0, "the follower should close up in the draft, gap {gap}");
        let road = world.road_of(world.rider(follower).unwrap()).unwrap();
        assert_eq!((road.edge, road.dir), ("shared", 1));
    }

    #[test]
    fn no_draft_from_riders_going_the_other_way_or_on_another_road() {
        let mut world = map_world(0);
        let me = world.join_human_on(0, "Me", 75.0).unwrap();
        let oncoming = world.join_human_on(2, "Oncoming", 75.0).unwrap();
        let elsewhere = world.join_human_on(1, "Elsewhere", 75.0).unwrap();
        place(&mut world, me, 400.0, 9.0);
        // 597 m along the road from its east end: 3 m east of me, riding west.
        place(&mut world, oncoming, 597.0, 9.0);
        // On the south route's own road, near my position on the map's other side.
        place(&mut world, elsewhere, 1500.0, 9.0);
        assert_eq!(gap_of(&world, me), None);
    }

    #[test]
    fn races_and_their_events_stay_on_their_route() {
        let mut world = map_world(0);
        let north = world.join_human_on(0, "North", 75.0).unwrap();
        let south = world.join_human_on(1, "South", 75.0).unwrap();
        world.start_race(1, Some(south)).unwrap();
        world.tick(DT);
        assert!(matches!(world.race(1).phase(), RacePhase::Running { .. }));
        assert!(matches!(world.race(0).phase(), RacePhase::Idle));
        assert!(world.is_entered(south) && !world.is_entered(north));
        assert_eq!(world.join_race(north), Err(WorldError::Race(RaceError::NotOpen)));
        let events = world.drain_events();
        assert!(events.contains(&WorldEvent::Race {
            route: 1,
            event: RaceEvent::Started { laps: 1 }
        }));
        assert!(events.iter().all(|e| !matches!(e, WorldEvent::Race { route: 0, .. })));
        assert_eq!(world.join_human_on(7, "Lost", 70.0), Err(WorldError::UnknownRoute(7)));
    }

    // --- turning at junctions (#15) -----------------------------------------

    /// A 1 km square a→b→c→d with a diagonal b→d. Route 0 rides the square,
    /// route 1 the triangle a→b→d→a. The diagonal climbs 14 m.
    pub(super) fn junction_world() -> World {
        junction_world_with(vec![])
    }

    /// [`junction_world`] with `extra` routes after the square and the triangle.
    fn junction_world_with(extra: Vec<Route>) -> World {
        junction_world_on(
            extra,
            SimConfig {
                target_riders: 0,
                race_countdown_s: 5.0,
                ..SimConfig::default()
            },
        )
    }

    /// The same roads and routes with another `config`.
    pub(super) fn junction_world_on(extra: Vec<Route>, config: SimConfig) -> World {
        junction_world_over(|network| network, extra, config)
    }

    /// [`junction_world_on`] on a network that `change` adds to.
    pub(super) fn junction_world_over(
        change: impl FnOnce(Network) -> Network,
        extra: Vec<Route>,
        config: SimConfig,
    ) -> World {
        use crate::network::{EdgeSpec, NodeSpec};
        let node = |id: &str, x: f64, y: f64| NodeSpec { id: id.into(), x, y };
        let edge = |id: &str, from: &str, to: &str, a: (f64, f64, f64), b: (f64, f64, f64)| EdgeSpec {
            id: id.into(),
            from: from.into(),
            to: to.into(),
            points: vec![Point::new(a.0, a.1, a.2), Point::new(b.0, b.1, b.2)],
        };
        let network = Network::new(
            &[
                node("a", 0.0, 0.0),
                node("b", 1000.0, 0.0),
                node("c", 1000.0, 1000.0),
                node("d", 0.0, 1000.0),
            ],
            vec![
                edge("ab", "a", "b", (0.0, 0.0, 0.0), (1000.0, 0.0, 0.0)),
                edge("bc", "b", "c", (1000.0, 0.0, 0.0), (1000.0, 1000.0, 0.0)),
                edge("cd", "c", "d", (1000.0, 1000.0, 0.0), (0.0, 1000.0, 14.0)),
                edge("da", "d", "a", (0.0, 1000.0, 14.0), (0.0, 0.0, 0.0)),
                edge("bd", "b", "d", (1000.0, 0.0, 0.0), (0.0, 1000.0, 14.0)),
            ],
        )
        .unwrap();
        let diagonal = 1000.0 * 2f64.sqrt();
        let route = |id: &str, points: Vec<Point>, walk: Vec<WalkStep>| {
            Route::new(RouteSpec {
                id: id.into(),
                name: id.into(),
                lanes: 4,
                seed: 1,
                points,
                markers: vec![],
                walk,
                gaps: vec![],
            })
            .unwrap()
        };
        let square = route(
            "square",
            vec![
                Point::new(0.0, 0.0, 0.0),
                Point::new(1000.0, 0.0, 0.0),
                Point::new(1000.0, 1000.0, 0.0),
                Point::new(0.0, 1000.0, 14.0),
            ],
            vec![
                step("ab", 1, 0.0, 1000.0, 1000.0),
                step("bc", 1, 1000.0, 2000.0, 1000.0),
                step("cd", 1, 2000.0, 3000.0, 1000.0),
                step("da", 1, 3000.0, 4000.0, 1000.0),
            ],
        );
        let triangle = route(
            "triangle",
            vec![
                Point::new(0.0, 0.0, 0.0),
                Point::new(1000.0, 0.0, 0.0),
                Point::new(0.0, 1000.0, 14.0),
            ],
            vec![
                step("ab", 1, 0.0, 1000.0, 1000.0),
                step("bd", 1, 1000.0, 1000.0 + diagonal, diagonal),
                step("da", 1, 1000.0 + diagonal, 2000.0 + diagonal, 1000.0),
            ],
        );
        World::with_network(
            [vec![square, triangle], extra].concat(),
            Some(change(network)),
            config,
            Box::new(SplitMix64::new(5)),
        )
    }

    fn cruise(world: &mut World, id: RiderId, seconds: f64) {
        ride(world, seconds, &[(id, 250.0)]);
    }

    #[test]
    fn a_turn_onto_another_routes_road_rides_that_route_from_there() {
        let mut world = junction_world();
        let me = world.join_human("Me", 75.0);
        place(&mut world, me, 990.0, 10.0);
        assert_eq!(world.next_road_of(world.rider(me).unwrap()), Some(("bc", 1)));
        world.choose_turn(me, Some("bd")).unwrap();
        assert_eq!(world.next_road_of(world.rider(me).unwrap()), Some(("bd", 1)));
        cruise(&mut world, me, 2.0);
        let rider = world.rider(me).unwrap();
        assert_eq!(rider.route, 1, "on the triangle now");
        assert!(rider.off_route.is_none() && rider.turn.is_none());
        assert!(
            (1005.0..1030.0).contains(&rider.position),
            "just past b: {}",
            rider.position
        );
        assert_eq!(world.count_on(1), (1, 0));
        // Once the grade's window lies on it.
        cruise(&mut world, me, 4.0);
        assert!(world.grade_for(me).unwrap() > 0.9, "the diagonal climbs");
    }

    #[test]
    fn a_track_off_the_network_is_ridden_round_and_round_without_turns() {
        // An oval with no walk, like the velodromes beside the island's roads.
        let track = Route::new(RouteSpec {
            id: "track".into(),
            name: "track".into(),
            lanes: 4,
            seed: 1,
            points: vec![
                Point::new(2000.0, 0.0, 0.0),
                Point::new(2100.0, 0.0, 0.0),
                Point::new(2100.0, 50.0, 0.0),
                Point::new(2000.0, 50.0, 0.0),
            ],
            markers: vec![],
            walk: vec![],
            gaps: vec![],
        })
        .unwrap();
        let mut world = junction_world_with(vec![track]);
        let me = world.join_human_on(2, "Me", 75.0).unwrap();
        place(&mut world, me, 290.0, 10.0);
        assert_eq!(world.next_road_of(world.rider(me).unwrap()), None);
        assert_eq!(world.choose_turn(me, Some("ab")), Err(WorldError::NoSuchTurn));
        cruise(&mut world, me, 2.0);
        let rider = world.rider(me).unwrap();
        assert_eq!((rider.route, rider.off_route), (2, None));
        assert!(rider.position < 30.0, "round the lap: {}", rider.position);
        assert_eq!(world.grade_for(me), Some(0.0));
    }

    #[test]
    fn without_a_pick_riders_stay_on_their_route() {
        let mut world = junction_world();
        let me = world.join_human("Me", 75.0);
        place(&mut world, me, 990.0, 10.0);
        // Picking the route's own road is no pick.
        world.choose_turn(me, Some("bc")).unwrap();
        assert_eq!(world.rider(me).unwrap().turn, None);
        cruise(&mut world, me, 2.0);
        let rider = world.rider(me).unwrap();
        assert_eq!(rider.route, 0);
        assert_eq!(world.road_of(rider).map(|r| r.edge), Some("bc"));
    }

    #[test]
    fn a_road_no_route_rides_that_way_is_ridden_off_route() {
        let mut world = junction_world();
        let me = world.join_human_on(1, "Me", 75.0).unwrap();
        // On the diagonal, 10 m before d; back along c-d is no route's way.
        let diagonal = 1000.0 * 2f64.sqrt();
        place(&mut world, me, 990.0 + diagonal, 10.0);
        world.choose_turn(me, Some("cd")).unwrap();
        cruise(&mut world, me, 2.0);
        let rider = world.rider(me).unwrap();
        let road = world.road_of(rider).unwrap();
        assert_eq!((road.edge, road.dir), ("cd", -1));
        assert!(rider.off_route.is_some());
        assert!(world.grade_for(me).unwrap() < -1.0, "c-d falls riding back");
        let (x, y) = world.rider_xy(rider);
        assert!(
            x > 0.0 && x < 40.0 && (y - 1000.0).abs() < 1e-6,
            "just east of d: {x}, {y}"
        );
        assert_eq!(world.count_on(1), (0, 0), "off every route");
        // Straight on at c is back down b-c; at b back west towards a.
        assert_eq!(world.next_road_of(rider), Some(("bc", -1)));
        assert_eq!(world.start_race(1, Some(me)), Err(WorldError::OffRoute));
    }

    #[test]
    fn riding_back_onto_a_routes_road_rejoins_it() {
        let mut world = junction_world();
        let me = world.join_human("Me", 75.0);
        // Off-route, back down b-c, 10 m before b.
        let bc = world.network.as_ref().unwrap().edge_index("bc").unwrap();
        {
            let rider = world.riders.get_mut(&me).unwrap();
            rider.off_route = Some(OffRoute {
                road: (bc, -1),
                offset: 990.0,
            });
            rider.position = 5000.0;
            rider.speed = 10.0;
        }
        // At b: on towards d rides the triangle that way.
        world.choose_turn(me, Some("bd")).unwrap();
        cruise(&mut world, me, 2.0);
        let rider = world.rider(me).unwrap();
        assert!(rider.off_route.is_none());
        assert_eq!(rider.route, 1);
        assert!((1005.0..1030.0).contains(&rider.position));
    }

    #[test]
    fn turns_are_checked_and_race_entrants_cannot_turn() {
        let mut world = junction_world();
        let me = world.join_human("Me", 75.0);
        place(&mut world, me, 500.0, 10.0);
        assert_eq!(
            world.choose_turn(me, Some("da")),
            Err(WorldError::NoSuchTurn),
            "da doesn't leave b"
        );
        assert_eq!(
            world.choose_turn(me, Some("ab")),
            Err(WorldError::NoSuchTurn),
            "no turning back"
        );
        assert_eq!(world.choose_turn(me, Some("nowhere")), Err(WorldError::NoSuchTurn));
        world.choose_turn(me, Some("bd")).unwrap();
        world.start_race(1, Some(me)).unwrap();
        assert_eq!(world.rider(me).unwrap().turn, None, "entering drops the pick");
        assert_eq!(world.choose_turn(me, Some("bd")), Err(WorldError::Racing));
        assert_eq!(world.choose_turn(999, None), Err(WorldError::UnknownRider(999)));

        let mut plain = map_world(0);
        let other = plain.join_human("Other", 75.0);
        assert_eq!(
            plain.choose_turn(other, Some("shared")),
            Err(WorldError::NoSuchTurn),
            "no network"
        );
    }

    #[test]
    fn reserved_route_refuses_manual_races() {
        let mut world = empty_world(flat_loop(1000.0));
        let me = world.join_human("Me", 70.0);
        world.reserve_route(0, true);
        assert_eq!(world.start_race(3, Some(me)), Err(WorldError::EventScheduled));
        world.reserve_route(0, false);
        assert_eq!(world.start_race(3, Some(me)), Ok(()));
    }

    #[test]
    fn scheduled_race_aborts_a_manual_one_and_starts_at_once() {
        let mut world = empty_world(flat_loop(1000.0));
        let me = world.join_human("Me", 70.0);
        let other = world.join_human("Other", 70.0);
        world.riders.get_mut(&me).unwrap().position = 400.0;
        world.start_race(1, Some(other)).unwrap();
        world.drain_events();
        world.start_scheduled_race(0, 2, &[me]).unwrap();
        assert!(matches!(world.race(0).phase(), RacePhase::Running { laps: 2, .. }));
        assert_eq!(world.entrants(0).collect::<Vec<_>>(), vec![me]);
        assert_eq!(world.rider(me).unwrap().position, 0.0);
        assert!(world.rider(me).unwrap().race_start_odometer.is_some());
        assert!(world.rider(other).unwrap().race_start_odometer.is_none());
        assert!(world.race(0).results().is_empty());
        assert_eq!(
            world.drain_events(),
            vec![WorldEvent::Race {
                route: 0,
                event: RaceEvent::Started { laps: 2 }
            }]
        );
        assert_eq!(
            world.start_scheduled_race(0, 0, &[me]),
            Err(WorldError::Race(RaceError::InvalidLaps {
                max: world.config().max_race_laps
            }))
        );
        assert!(matches!(world.race(0).phase(), RacePhase::Running { laps: 2, .. }));
    }

    #[test]
    fn complete_race_force_finishes_and_clears() {
        let mut world = empty_world(flat_loop(1000.0));
        let me = world.join_human("Me", 70.0);
        world.start_scheduled_race(0, 1, &[me]).unwrap();
        world.drain_events();
        world.complete_race(0);
        assert!(matches!(world.race(0).phase(), RacePhase::Finished { .. }));
        assert_eq!(world.entrants(0).count(), 0);
        assert!(world.rider(me).unwrap().race_start_odometer.is_none());
        assert_eq!(
            world.drain_events(),
            vec![WorldEvent::Race {
                route: 0,
                event: RaceEvent::Finished
            }]
        );
        world.complete_race(0);
        assert!(world.drain_events().is_empty());
    }

    #[test]
    fn power_adjust_changes_speed_not_power() {
        let mut world = empty_world(flat_loop(5000.0));
        let a = world.join_human("A", 70.0);
        let b = world.join_human("B", 70.0);
        world.riders.get_mut(&a).unwrap().lane = 0.0;
        world.riders.get_mut(&a).unwrap().target_lane = 0;
        world.riders.get_mut(&b).unwrap().lane = 2.0;
        world.riders.get_mut(&b).unwrap().target_lane = 2;
        world.set_power_adjust(b, 100.0);
        ride(&mut world, 30.0, &[(a, 200.0), (b, 200.0)]);
        let (ra, rb) = (world.rider(a).unwrap(), world.rider(b).unwrap());
        assert!(rb.odometer > ra.odometer);
        assert_eq!((ra.power, rb.power), (200.0, 200.0));
    }

    #[test]
    fn event_bots_stay_while_in_the_event() {
        let config = SimConfig {
            target_riders: 2,
            ..SimConfig::default()
        };
        let mut world = world_with(square_loop(), config);
        let bots = world.spawn_event_bots(0, 6, &[3.0], BotProfile::SPREAD_WKG);
        assert_eq!(bots.len(), 6);
        for &id in &bots {
            world.set_group_ride(id, true);
        }
        for _ in 0..1200 {
            world.tick(DT);
        }
        assert!(bots.iter().all(|&id| world.rider(id).is_some()));
        for &id in &bots {
            world.set_group_ride(id, false);
        }
        world.tick(DT);
        assert!(world.bot_count() < 8, "surplus bots may go once the event is over");
    }

    #[test]
    fn locked_riders_cannot_turn() {
        let mut world = junction_world();
        let me = world.join_human("Me", 75.0);
        place(&mut world, me, 500.0, 10.0);
        world.choose_turn(me, Some("bd")).unwrap();
        world.lock_turns(me, true);
        assert_eq!(world.rider(me).unwrap().turn, None);
        assert_eq!(world.choose_turn(me, Some("bd")), Err(WorldError::Racing));
        world.lock_turns(me, false);
        world.choose_turn(me, Some("bd")).unwrap();
    }

    #[test]
    fn rider_physics_adds_the_bike_to_the_rider() {
        let mut world = empty_world(flat_loop(1000.0));
        let id = world.join_human("Anna", 90.0);
        assert_eq!(world.rider_physics(id).unwrap().mass_kg, 100.0);
    }

    #[test]
    fn rider_physics_of_an_unknown_rider_is_none() {
        let world = empty_world(flat_loop(1000.0));
        assert_eq!(world.rider_physics(9_999), None);
    }

    // --- bots: population, company, groups and what they see -------------------------

    fn company_world(config: SimConfig, seed: u64) -> World {
        World::new(flat_loop(20_000.0), config, Box::new(SplitMix64::new(seed)))
    }

    fn bot_level(rider: &Rider) -> f64 {
        match &rider.controller {
            Controller::Bot(brain) => brain.profile().ftp_wkg,
            Controller::Human { .. } => panic!("{} is no bot", rider.name),
        }
    }

    pub(super) fn group_of(rider: &Rider) -> Option<u32> {
        match &rider.controller {
            Controller::Bot(brain) => brain.group(),
            Controller::Human { .. } => None,
        }
    }

    fn joined_bots(world: &mut World) -> Vec<RiderId> {
        world
            .drain_events()
            .into_iter()
            .filter_map(|e| match e {
                WorldEvent::RiderJoined {
                    rider_id, is_bot: true, ..
                } => Some(rider_id),
                _ => None,
            })
            .filter(|id| world.rider(*id).is_some())
            .collect()
    }

    pub(super) fn surroundings_of(world: &World, id: RiderId) -> Surroundings {
        let slots: Vec<Slot> = world.riders().map(|r| world.slot(r)).collect();
        let field = Field {
            routes: &world.routes,
            slots: &slots,
            roaming: world.ridden.is_some(),
        };
        world.bot_surroundings(&field, &slots)[&id]
    }

    #[test]
    fn a_route_keeps_its_target_however_many_humans_want_company() {
        let config = SimConfig {
            target_riders: 12,
            bot_despawn_distance_m: 0.0,
            ..SimConfig::default()
        };
        let mut world = company_world(config, 1);
        for name in ["Anna", "Ben", "Cleo", "Dan", "Eva"] {
            world.join_human(name, 70.0);
            world.tick(DT);
            assert_eq!(world.riders().count(), 12, "after {name} joined");
        }
    }

    #[test]
    fn a_world_without_bots_stays_without_bots() {
        let mut world = company_world(
            SimConfig {
                target_riders: 0,
                ..SimConfig::default()
            },
            1,
        );
        world.join_human("Anna", 70.0);
        world.tick(DT);
        assert_eq!(world.bot_count(), 0);
    }

    #[test]
    fn every_human_gets_company_that_appears_out_of_sight() {
        for seed in 0..8 {
            let mut world = company_world(
                SimConfig {
                    target_riders: 7,
                    ..SimConfig::default()
                },
                seed,
            );
            world.drain_events();
            let anna = world.join_human("Anna", 70.0);
            for _ in 0..20 {
                world.tick(DT);
            }
            let me = world.rider(anna).unwrap();
            let (at, xy) = (me.position, world.rider_xy(me));
            let route = world.route(0);
            let near = world
                .riders()
                .filter(|r| r.is_bot() && route.loop_distance(at, r.position) <= 1500.0)
                .count();
            assert!(near >= 6, "seed {seed}: {near} bots near");
            for id in joined_bots(&mut world) {
                let bot = world.rider(id).unwrap();
                // Spawned at least 350 m away; a second of riding since.
                assert!(
                    distance(world.rider_xy(bot), xy) >= 330.0,
                    "seed {seed}: {} appeared in sight",
                    bot.name
                );
            }
        }
    }

    #[test]
    fn company_ahead_is_a_bit_slower_and_company_behind_a_bit_faster() {
        let (mut ahead, mut behind) = (0, 0);
        for seed in 0..16 {
            // One human and their company fill the route: every new bot is company.
            let mut world = company_world(
                SimConfig {
                    target_riders: 7,
                    ..SimConfig::default()
                },
                seed,
            );
            world.drain_events();
            world.join_human("Anna", 70.0);
            let level = DEFAULT_LEVEL_WKG;
            for id in joined_bots(&mut world) {
                let bot = world.rider(id).unwrap();
                let wkg = bot_level(bot);
                if world.route(0).forward_gap(0.0, bot.position) < 10_000.0 {
                    ahead += 1;
                    assert!(
                        (level * 0.85 * 0.97..=level * 0.95 * 1.03).contains(&wkg),
                        "ahead at {wkg}"
                    );
                } else {
                    behind += 1;
                    assert!(
                        (level * 1.05 * 0.97..=level * 1.15 * 1.03).contains(&wkg),
                        "behind at {wkg}"
                    );
                }
            }
        }
        assert!(ahead > behind && behind > 0, "{ahead} ahead, {behind} behind");
    }

    #[test]
    fn a_full_route_brings_its_far_bots_to_a_lonely_human() {
        let config = SimConfig {
            target_riders: 6,
            ..SimConfig::default()
        };
        let mut world = company_world(config, 3);
        let bots: Vec<RiderId> = world.riders().map(|r| r.id).collect();
        for (k, id) in bots.iter().enumerate() {
            place(&mut world, *id, 9000.0 + 10.0 * k as f64, 8.0);
        }
        let anna = world.join_human("Anna", 70.0);
        for _ in 0..40 {
            world.tick(DT);
        }
        assert_eq!(world.riders().count(), 6);
        let at = world.rider(anna).unwrap().position;
        let near = world
            .riders()
            .filter(|r| r.is_bot() && world.route(0).loop_distance(at, r.position) <= 1500.0)
            .count();
        assert_eq!(near, 5, "every bot moved to Anna");
    }

    #[test]
    fn humans_in_a_race_bring_no_company() {
        let mut world = company_world(
            SimConfig {
                target_riders: 1,
                race_countdown_s: 30.0,
                ..SimConfig::default()
            },
            1,
        );
        let anna = world.join_human("Anna", 70.0);
        assert_eq!(world.company_humans(0).len(), 1);
        world.start_race(1, Some(anna)).unwrap();
        assert!(world.company_humans(0).is_empty());
    }

    fn spawn_a_group(world: &mut World, at_least: usize) -> Vec<RiderId> {
        loop {
            world.drain_events();
            let n = world.spawn_group(0, None, 5);
            let ids = joined_bots(world);
            assert_eq!(ids.len(), n);
            if n >= at_least {
                return ids;
            }
        }
    }

    #[test]
    fn a_group_starts_together_in_rows_at_about_one_level() {
        let mut world = empty_world(flat_loop(10_000.0));
        let ids = spawn_a_group(&mut world, 5);
        let members: Vec<&Rider> = ids.iter().map(|id| world.rider(*id).unwrap()).collect();
        let group = group_of(members[0]);
        assert!(group.is_some());
        assert!(members.iter().all(|r| group_of(r) == group));
        let route = world.route(0);
        for r in &members {
            assert!(
                route.loop_distance(members[0].position, r.position) <= 2.5 + 1e-9,
                "rows 2.5 m apart"
            );
        }
        let lanes: BTreeSet<u8> = members[..4].iter().map(|r| r.target_lane).collect();
        assert_eq!(lanes.len(), 4, "the first row spans the lanes");
        let levels: Vec<f64> = members.iter().map(|r| bot_level(r)).collect();
        let (low, high) = levels
            .iter()
            .fold((f64::MAX, f64::MIN), |(l, h), &w| (l.min(w), h.max(w)));
        assert!(high / low <= 1.03 / 0.97 + 1e-9, "levels {levels:?}");
    }

    #[test]
    fn a_bot_ahead_of_its_group_waits_and_one_far_away_rides_alone() {
        // No bots of its own, and the group's bots never leave.
        let config = SimConfig {
            target_riders: 0,
            bot_despawn_distance_m: f64::INFINITY,
            ..SimConfig::default()
        };
        let mut world = world_with(flat_loop(10_000.0), config);
        world.join_human("Anna", 70.0);
        let ids = spawn_a_group(&mut world, 3);
        let (a, b, c) = (ids[0], ids[1], ids[2]);
        place(&mut world, a, 1000.0, 8.0);
        place(&mut world, b, 970.0, 8.0);
        place(&mut world, c, 965.0, 8.0);
        for &id in &ids[3..] {
            place(&mut world, id, 960.0, 8.0);
        }
        assert!(surroundings_of(&world, a).waiting_for_group);
        assert!(!surroundings_of(&world, b).waiting_for_group);
        place(&mut world, a, 980.0, 8.0);
        assert!(!surroundings_of(&world, a).waiting_for_group, "close enough");
        place(&mut world, a, 1500.0, 8.0);
        assert!(surroundings_of(&world, a).leave_group);
        world.tick(DT);
        assert_eq!(group_of(world.rider(a).unwrap()), None);
    }

    fn marked_loop() -> Route {
        Route::new(RouteSpec {
            id: "marked".into(),
            name: "Marked".into(),
            lanes: 4,
            seed: 1,
            points: vec![Point::new(0.0, 0.0, 0.0), Point::new(5000.0, 0.0, 0.0)],
            markers: vec![
                Marker {
                    kind: MarkerKind::StartFinish,
                    distance: 0.0,
                },
                Marker {
                    kind: MarkerKind::Climb { length: 1000.0 },
                    distance: 500.0,
                },
                Marker {
                    kind: MarkerKind::Sprint { length: 300.0 },
                    distance: 2000.0,
                },
            ],
            walk: vec![],
            gaps: vec![],
        })
        .expect("valid route")
    }

    #[test]
    fn a_bot_sees_the_next_line_the_human_and_who_comes_past() {
        let mut world = empty_world(marked_loop());
        let anna = world.join_human("Anna", 70.0);
        let bot = world.spawn_bot_matched(0, &[], BotProfile::SPREAD_WKG);
        place(&mut world, bot, 1200.0, 8.0);
        place(&mut world, anna, 1205.0, 10.0);
        let seen = surroundings_of(&world, bot);
        assert_eq!(
            seen.line_ahead,
            Some(LineAhead {
                kind: LineKind::Summit,
                index: 1,
                distance_m: 300.0
            })
        );
        assert_eq!(
            seen.passer,
            Some(Passer {
                human: true,
                speed_gain: 2.0,
                lane: 1
            })
        );
        assert_eq!(seen.human_m, Some(5.0));
        assert_eq!(seen.gap_ahead_m, Some(5.0));
        assert!(!seen.wheel_behind);

        place(&mut world, anna, 1197.0, 8.0);
        let seen = surroundings_of(&world, bot);
        assert!(seen.wheel_behind);
        assert_eq!(seen.passer, None);

        place(&mut world, bot, 1600.0, 8.0);
        assert_eq!(
            surroundings_of(&world, bot).line_ahead.map(|l| (l.kind, l.distance_m)),
            Some((LineKind::Sprint, 700.0))
        );
    }
}
