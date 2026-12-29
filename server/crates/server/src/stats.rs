//! Community distance counters (#65): how far everyone has ridden on this
//! server, split by what the power came from, and how far people without a
//! trainer got, by how they went. Only kilometres are kept, no names, ids or keys.
//!
//! The totals live in memory, shared by all game loops, and are saved to one
//! small JSON file when a path is configured.

use crate::protocol::DeviceKind;
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::{Arc, Mutex};

/// Metres ridden, per kind of device, and metres without a trainer, per [`Way`].
#[derive(Debug, Clone, Copy, Default, PartialEq, Serialize, Deserialize)]
pub struct Distance {
    #[serde(default)]
    pub trainer_m: f64,
    #[serde(default)]
    pub paddle_m: f64,
    #[serde(default)]
    pub foot_m: f64,
    #[serde(default)]
    pub swim_m: f64,
    #[serde(default)]
    pub boat_m: f64,
    #[serde(default)]
    pub bike_m: f64,
}

/// How somebody without a trainer gets along.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Way {
    Foot,
    Swim,
    Boat,
    Bike,
}

impl Way {
    /// The way of a `roam` message's `mode`; `None` for standing, sitting, gestures and modes not known here.
    pub fn of(mode: &str) -> Option<Self> {
        match mode {
            "walk" | "run" | "jump" => Some(Self::Foot),
            "swim" | "tread" => Some(Self::Swim),
            "paddle" | "sail" => Some(Self::Boat),
            "ride" => Some(Self::Bike),
            _ => None,
        }
    }
}

/// Walkers place themselves, so not every step between two places is a way
/// gone: moving to another start is not, nor is what is faster than anything
/// here moves. Steps draw on an allowance that grows with the time.
#[derive(Debug, Clone, Copy)]
pub struct Steps {
    allowance_m: f64,
    at_s: f64,
}

impl Steps {
    /// Faster than a bicycle downhill or the catamaran (m/s).
    const FASTEST: f64 = 20.0;
    /// So much may come at once, after messages were held up (m).
    const AT_ONCE_M: f64 = 20.0;

    pub fn new(now_s: f64) -> Self {
        Self {
            allowance_m: Self::AT_ONCE_M,
            at_s: now_s,
        }
    }

    /// The metres that count of a step of `metres` at `now_s`: all or none.
    pub fn count(&mut self, metres: f64, now_s: f64) -> f64 {
        let grown = self.allowance_m + (now_s - self.at_s).max(0.0) * Self::FASTEST;
        self.allowance_m = grown.min(Self::AT_ONCE_M);
        self.at_s = now_s;
        if metres > self.allowance_m {
            return 0.0;
        }
        self.allowance_m -= metres;
        metres
    }
}

impl Distance {
    /// Adds `metres` to the counter of `device`. The simulated trainer (keyboard
    /// power) is no real effort and counts toward neither; nor does a
    /// non-positive or non-finite distance.
    pub fn add(&mut self, device: DeviceKind, metres: f64) {
        if !metres.is_finite() || metres <= 0.0 {
            return;
        }
        match device {
            DeviceKind::Trainer => self.trainer_m += metres,
            DeviceKind::Paddle => self.paddle_m += metres,
            // Neither keyboard nor estimated power is measured. Workouts stay parked.
            DeviceKind::Sim | DeviceKind::Hr | DeviceKind::Workout => {}
        }
    }

    /// Adds `metres` gone without a trainer.
    pub fn add_way(&mut self, way: Way, metres: f64) {
        if !metres.is_finite() || metres <= 0.0 {
            return;
        }
        match way {
            Way::Foot => self.foot_m += metres,
            Way::Swim => self.swim_m += metres,
            Way::Boat => self.boat_m += metres,
            Way::Bike => self.bike_m += metres,
        }
    }

    /// All metres without a trainer.
    pub fn without_trainer_m(&self) -> f64 {
        self.foot_m + self.swim_m + self.boat_m + self.bike_m
    }

    fn is_finite(&self) -> bool {
        (self.trainer_m + self.paddle_m + self.without_trainer_m()).is_finite()
    }
}

/// Cheap, cloneable handle to the server's totals.
#[derive(Debug, Clone, Default)]
pub struct DistanceStats {
    totals: Arc<Mutex<Distance>>,
}

impl DistanceStats {
    pub fn new(start: Distance) -> Self {
        Self {
            totals: Arc::new(Mutex::new(start)),
        }
    }

    pub fn add(&self, device: DeviceKind, metres: f64) {
        self.lock().add(device, metres);
    }

    pub fn add_way(&self, way: Way, metres: f64) {
        self.lock().add_way(way, metres);
    }

    pub fn snapshot(&self) -> Distance {
        *self.lock()
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Distance> {
        self.totals.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Reads the saved totals; a missing or unreadable file starts from zero
    /// (the error is returned for the caller to log).
    pub fn load(path: &Path) -> (Self, Option<String>) {
        match std::fs::read_to_string(path) {
            Ok(text) => match serde_json::from_str::<Distance>(&text) {
                Ok(distance) if distance.is_finite() => (Self::new(distance), None),
                Ok(_) => (
                    Self::default(),
                    Some(format!("{}: totals are not numbers", path.display())),
                ),
                Err(e) => (Self::default(), Some(format!("{}: {e}", path.display()))),
            },
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (Self::default(), None),
            Err(e) => (Self::default(), Some(format!("{}: {e}", path.display()))),
        }
    }

    /// Writes the totals to `path` (via a temporary file, so a crash never leaves half a file).
    pub fn save(&self, path: &Path) -> std::io::Result<()> {
        if let Some(dir) = path.parent().filter(|d| !d.as_os_str().is_empty()) {
            std::fs::create_dir_all(dir)?;
        }
        let text = serde_json::to_string(&self.snapshot()).map_err(std::io::Error::other)?;
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, text)?;
        std::fs::rename(&tmp, path)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("openradlr-stats-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir.join("stats.json")
    }

    #[test]
    fn trainer_and_paddle_distance_are_counted_separately() {
        let stats = DistanceStats::default();
        stats.add(DeviceKind::Trainer, 1000.0);
        stats.add(DeviceKind::Trainer, 500.0);
        stats.add(DeviceKind::Paddle, 250.0);
        assert_eq!(
            stats.snapshot(),
            Distance {
                trainer_m: 1500.0,
                paddle_m: 250.0,
                ..Distance::default()
            }
        );
    }

    #[test]
    fn the_simulated_trainer_adds_nothing() {
        let stats = DistanceStats::default();
        stats.add(DeviceKind::Sim, 10_000.0);
        stats.add(DeviceKind::Hr, 10_000.0);
        assert_eq!(stats.snapshot(), Distance::default());
    }

    #[test]
    fn nonsense_distances_add_nothing() {
        let stats = DistanceStats::default();
        stats.add(DeviceKind::Trainer, -5.0);
        stats.add(DeviceKind::Trainer, f64::NAN);
        stats.add(DeviceKind::Paddle, f64::INFINITY);
        assert_eq!(stats.snapshot(), Distance::default());
    }

    #[test]
    fn a_way_without_a_trainer_counts_for_how_one_went() {
        let stats = DistanceStats::default();
        for (mode, metres) in [
            ("walk", 10.0),
            ("run", 5.0),
            ("swim", 3.0),
            ("paddle", 20.0),
            ("sail", 30.0),
            ("ride", 40.0),
        ] {
            stats.add_way(Way::of(mode).expect(mode), metres);
        }
        let expected = Distance {
            foot_m: 15.0,
            swim_m: 3.0,
            boat_m: 50.0,
            bike_m: 40.0,
            ..Distance::default()
        };
        assert_eq!(stats.snapshot(), expected);
        assert_eq!(expected.without_trainer_m(), 108.0);
    }

    #[test]
    fn standing_sitting_and_waving_are_no_way() {
        for mode in ["stand", "sit", "wave", "something_new"] {
            assert_eq!(Way::of(mode), None, "{mode}");
        }
    }

    #[test]
    fn every_step_of_a_run_counts() {
        let mut steps = Steps::new(0.0);
        let counted: f64 = (1..=600).map(|i| steps.count(0.8, f64::from(i) * 0.1)).sum();
        assert!((counted - 480.0).abs() < 1e-6, "{counted}");
    }

    #[test]
    fn going_to_another_start_place_counts_nothing_and_the_steps_after_it_count() {
        let mut steps = Steps::new(0.0);
        assert_eq!(steps.count(1500.0, 1.0), 0.0);
        assert_eq!(steps.count(1.0, 1.1), 1.0);
    }

    #[test]
    fn nobody_gets_further_than_the_fastest_thing_here() {
        let mut steps = Steps::new(0.0);
        let counted: f64 = (1..=1000).map(|i| steps.count(10.0, f64::from(i) * 0.1)).sum();
        assert!(counted <= 20.0 + 100.0 * 20.0, "{counted}");
    }

    #[test]
    fn totals_saved_before_walkers_were_counted_are_kept() {
        let path = temp_path("older");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, r#"{"trainer_m":1000.0,"paddle_m":20.0}"#).unwrap();
        let (stats, problem) = DistanceStats::load(&path);
        assert_eq!(problem, None);
        assert_eq!(stats.snapshot().trainer_m, 1000.0);
        assert_eq!(stats.snapshot().foot_m, 0.0);
    }

    #[test]
    fn handles_share_one_total() {
        let stats = DistanceStats::default();
        stats.clone().add(DeviceKind::Paddle, 100.0);
        assert_eq!(stats.snapshot().paddle_m, 100.0);
    }

    #[test]
    fn totals_survive_a_save_and_load() {
        let path = temp_path("roundtrip");
        let stats = DistanceStats::default();
        stats.add(DeviceKind::Trainer, 12_345.5);
        stats.add(DeviceKind::Paddle, 678.0);
        stats.add_way(Way::Boat, 90.0);
        stats.save(&path).unwrap();

        let (loaded, problem) = DistanceStats::load(&path);
        assert_eq!(problem, None);
        assert_eq!(loaded.snapshot(), stats.snapshot());
    }

    #[test]
    fn a_missing_file_starts_from_zero_without_complaint() {
        let (stats, problem) = DistanceStats::load(&temp_path("missing"));
        assert_eq!(stats.snapshot(), Distance::default());
        assert_eq!(problem, None);
    }

    #[test]
    fn a_broken_file_starts_from_zero_and_says_why() {
        let path = temp_path("broken");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, "not json").unwrap();
        let (stats, problem) = DistanceStats::load(&path);
        assert_eq!(stats.snapshot(), Distance::default());
        assert!(problem.is_some());
    }
}
