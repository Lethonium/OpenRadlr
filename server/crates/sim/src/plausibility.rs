//! Checks the power of a race result: marks what is hard to believe, bans nobody.
//!
//! A trainer that is not calibrated, a wrong weight or a wrong FTP explain most doubts, so
//! the limits sit well above what the rider's level or a human body suggests.

/// The best W/kg known from the strongest professionals, by seconds held (Coggan's power profile).
const HUMAN_LIMITS: [(usize, f64); 4] = [(5, 24.0), (60, 11.5), (300, 7.6), (1200, 6.4)];
/// How far above their riding level (about what they hold for an hour) a rider may be, by seconds held.
/// Strong sprinters hold 1.3 times their level for 5 minutes, and a level can be months old.
const LEVEL_LIMITS: [(usize, f64); 2] = [(300, 1.7), (1200, 1.4)];
/// Below this W/kg nobody gains by a wrong level: beginners get stronger quickly.
const LEVEL_FLOOR_WKG: f64 = 3.0;
/// Pushing this hard for this long with still legs is not riding.
const STILL_WATTS: f64 = 100.0;
const STILL_S: f64 = 20.0;

/// Why a result is marked as unverified.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Doubt {
    /// More than the strongest riders in the world hold.
    AboveHuman,
    /// Power without turning the cranks, from a trainer that does report cadence.
    NoCadence,
    /// Far above the rider's own riding level.
    AboveLevel,
}

impl Doubt {
    pub fn key(self) -> &'static str {
        match self {
            Self::AboveHuman => "above_human",
            Self::NoCadence => "no_cadence",
            Self::AboveLevel => "above_level",
        }
    }
}

/// Follows one rider's power through a race.
#[derive(Debug, Clone, Default)]
pub struct PowerCheck {
    /// Work up to the end of each whole second (J).
    work_j: Vec<f64>,
    second_j: f64,
    second_s: f64,
    /// The best average over each window of the limits so far (W).
    best_human_w: [f64; HUMAN_LIMITS.len()],
    best_level_w: [f64; LEVEL_LIMITS.len()],
    cadence_seen: bool,
    still_s: f64,
    longest_still_s: f64,
}

impl PowerCheck {
    /// Adds `dt` seconds of riding.
    pub fn sample(&mut self, power: f64, cadence: Option<f64>, dt: f64) {
        self.cadence_seen |= cadence.is_some_and(|c| c > 0.0);
        self.still_s = if cadence == Some(0.0) && power >= STILL_WATTS {
            self.still_s + dt
        } else {
            0.0
        };
        self.longest_still_s = self.longest_still_s.max(self.still_s);

        self.second_j += power * dt;
        self.second_s += dt;
        // A tick is far shorter than a second; the tolerance is for sums such as 20 × 0.05.
        if self.second_s < 1.0 - 1e-6 {
            return;
        }
        let total = self.work_j.last().copied().unwrap_or(0.0) + self.second_j / self.second_s;
        self.work_j.push(total);
        self.second_j = 0.0;
        self.second_s = 0.0;
        for (best, (seconds, _)) in self.best_human_w.iter_mut().zip(HUMAN_LIMITS) {
            *best = best.max(average(&self.work_j, seconds));
        }
        for (best, (seconds, _)) in self.best_level_w.iter_mut().zip(LEVEL_LIMITS) {
            *best = best.max(average(&self.work_j, seconds));
        }
    }

    /// The strongest doubt about this ride, if any. `level_wkg` is the rider's riding level.
    pub fn verdict(&self, mass_kg: f64, level_wkg: f64) -> Option<Doubt> {
        let above_human = self
            .best_human_w
            .iter()
            .zip(HUMAN_LIMITS)
            .any(|(best, (_, limit))| best / mass_kg > limit);
        let above_level = self
            .best_level_w
            .iter()
            .zip(LEVEL_LIMITS)
            .any(|(best, (_, factor))| best / mass_kg > (level_wkg * factor).max(LEVEL_FLOOR_WKG));
        if above_human {
            Some(Doubt::AboveHuman)
        } else if self.cadence_seen && self.longest_still_s >= STILL_S {
            Some(Doubt::NoCadence)
        } else if above_level {
            Some(Doubt::AboveLevel)
        } else {
            None
        }
    }
}

/// The average power of the last `seconds`; 0 while the ride is shorter.
fn average(work_j: &[f64], seconds: usize) -> f64 {
    let n = work_j.len();
    if n < seconds {
        return 0.0;
    }
    let before = if n == seconds { 0.0 } else { work_j[n - seconds - 1] };
    (work_j[n - 1] - before) / seconds as f64
}

#[cfg(test)]
mod tests {
    use super::*;

    const MASS_KG: f64 = 75.0;

    /// Rides `(watts, cadence, seconds)` blocks at 20 ticks a second.
    fn ride(blocks: &[(f64, Option<f64>, u32)]) -> PowerCheck {
        let mut check = PowerCheck::default();
        for &(watts, cadence, seconds) in blocks {
            for _ in 0..seconds * 20 {
                check.sample(watts, cadence, 0.05);
            }
        }
        check
    }

    #[test]
    fn a_hard_race_with_attacks_and_a_sprint_is_fine() {
        // Level 3.6 W/kg (270 W): pulls over it, coasts, attacks and sprints at 1 150 W.
        let mut blocks = vec![];
        for _ in 0..8 {
            blocks.extend([
                (285.0, Some(92.0), 120),
                (520.0, Some(104.0), 25),
                (0.0, Some(0.0), 15),
                (240.0, Some(88.0), 60),
            ]);
        }
        blocks.push((1150.0, Some(118.0), 12));
        assert_eq!(ride(&blocks).verdict(MASS_KG, 3.6), None);
    }

    #[test]
    fn a_good_day_above_an_old_level_is_fine() {
        let check = ride(&[(330.0, Some(95.0), 300), (290.0, Some(90.0), 1200)]);
        assert_eq!(check.verdict(MASS_KG, 3.0), None);
    }

    #[test]
    fn a_beginner_who_got_stronger_is_fine() {
        let check = ride(&[(215.0, Some(80.0), 1200)]);
        assert_eq!(check.verdict(MASS_KG, 1.5), None);
    }

    #[test]
    fn more_than_the_best_riders_hold_is_marked() {
        let check = ride(&[(620.0, Some(95.0), 300)]);
        assert_eq!(check.verdict(MASS_KG, 6.0), Some(Doubt::AboveHuman));
    }

    #[test]
    fn a_short_spike_of_the_sensor_is_fine() {
        let check = ride(&[
            (250.0, Some(90.0), 60),
            (2000.0, Some(90.0), 1),
            (250.0, Some(90.0), 60),
        ]);
        assert_eq!(check.verdict(MASS_KG, 3.6), None);
    }

    #[test]
    fn far_above_the_own_level_is_marked() {
        let check = ride(&[(340.0, Some(90.0), 1200)]);
        assert_eq!(check.verdict(MASS_KG, 2.8), Some(Doubt::AboveLevel));
    }

    #[test]
    fn power_with_still_legs_is_marked() {
        let check = ride(&[(200.0, Some(85.0), 60), (200.0, Some(0.0), 25)]);
        assert_eq!(check.verdict(MASS_KG, 2.8), Some(Doubt::NoCadence));
    }

    #[test]
    fn a_trainer_without_a_cadence_sensor_is_fine() {
        assert_eq!(ride(&[(200.0, Some(0.0), 600)]).verdict(MASS_KG, 2.8), None);
        assert_eq!(ride(&[(200.0, None, 600)]).verdict(MASS_KG, 2.8), None);
    }
}
