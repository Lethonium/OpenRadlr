//! Wall-clock schedules: a lobby, then a run, repeating or once.
//!
//! Pure functions of `now_s` (Unix seconds); no clocks, no I/O. The studio
//! timetable and scheduled events both sit on top of this.

const DAY_S: f64 = 86_400.0;

/// The clock a daily schedule goes by.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum Zone {
    #[default]
    Utc,
    /// Berlin, Paris, Madrid, Rome: UTC+1, and UTC+2 in summer time.
    CentralEurope,
}

/// Days since 1970-01-01 of the last Sunday of March or October (both have 31 days).
fn last_sunday(year: i64, month: i64) -> i64 {
    // Days before a civil date (Howard Hinnant's algorithm), for the 31st.
    let shifted = (month + 9) % 12;
    let era_day = (year.rem_euclid(400) * 365 + year.rem_euclid(400) / 4 - year.rem_euclid(400) / 100)
        + (153 * shifted + 2) / 5
        + 30;
    let day = year.div_euclid(400) * 146_097 + era_day - 719_468;
    // 1970-01-01 was a Thursday: day 3 was a Sunday.
    day - (day - 3).rem_euclid(7)
}

impl Zone {
    /// Seconds this clock is ahead of UTC at `now_s`.
    pub fn offset_s(self, now_s: f64) -> f64 {
        match self {
            Self::Utc => 0.0,
            Self::CentralEurope => {
                // The changes are far from New Year, so the average length of a year finds the right one.
                let year = 1970 + (now_s / (365.2425 * DAY_S)).floor() as i64;
                let change = |month| last_sunday(year, month) as f64 * DAY_S + 3600.0;
                if (change(3)..change(10)).contains(&now_s) {
                    7200.0
                } else {
                    3600.0
                }
            }
        }
    }
}

/// When something happens: a lobby opens `lobby_s` before the start and the
/// occurrence lasts `duration_s` from the start.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Schedule {
    /// Occurrence `k` starts at `k * every_s + offset_s`.
    Every {
        every_s: f64,
        offset_s: f64,
        lobby_s: f64,
        duration_s: f64,
    },
    Once {
        starts_at_s: f64,
        lobby_s: f64,
        duration_s: f64,
    },
    /// At the same time of day on some weekdays, `at_s` after midnight on the clock of `zone`.
    /// An occurrence's index is its local day since 1970-01-01.
    Daily {
        /// Monday first.
        days: [bool; 7],
        at_s: f64,
        zone: Zone,
        lobby_s: f64,
        duration_s: f64,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    Upcoming,
    Lobby,
    Running,
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Occurrence {
    pub index: u64,
    pub lobby_opens_at_s: f64,
    pub starts_at_s: f64,
    pub ends_at_s: f64,
    pub phase: Phase,
}

/// Overlaps of repeating schedules are checked over this many seconds from Unix 0, and again half a
/// year later, when the clocks of a [`Zone`] show summer time.
const WEEK_S: f64 = 7.0 * DAY_S;
const SUMMER_S: f64 = 26.0 * WEEK_S;

impl Occurrence {
    fn phase_at(mut self, now_s: f64) -> Self {
        self.phase = if now_s < self.lobby_opens_at_s {
            Phase::Upcoming
        } else if now_s < self.starts_at_s {
            Phase::Lobby
        } else {
            Phase::Running
        };
        self
    }
}

impl Schedule {
    /// The occurrence whose window `[lobby opens, end)` contains `now_s`,
    /// else the next one. `None` for a `Once` after its end, or for a repeating
    /// schedule whose interval is not a positive number.
    pub fn at(&self, now_s: f64) -> Option<Occurrence> {
        match *self {
            Self::Every {
                every_s,
                offset_s,
                lobby_s,
                ..
            } => {
                let current = ((now_s - offset_s + lobby_s) / every_s).floor().max(0.0) as u64;
                let occurrence = self.occurrence(current)?;
                let index = if now_s >= occurrence.ends_at_s {
                    current + 1
                } else {
                    current
                };
                Some(self.occurrence(index)?.phase_at(now_s))
            }
            Self::Daily { zone, .. } => {
                // From the day before (it may run past midnight) to the same weekday a week on.
                let today = ((now_s + zone.offset_s(now_s)) / DAY_S).floor().max(0.0) as u64;
                (today.saturating_sub(1)..=today + 8)
                    .filter_map(|day| self.occurrence(day))
                    .find(|o| now_s < o.ends_at_s)
                    .map(|o| o.phase_at(now_s))
            }
            Self::Once { .. } => {
                let occurrence = self.occurrence(0)?;
                (now_s < occurrence.ends_at_s).then(|| occurrence.phase_at(now_s))
            }
        }
    }

    /// Occurrence `index` (`Once` has only 0, `Daily` only those on its weekdays), `Upcoming` relative to its own start.
    pub fn occurrence(&self, index: u64) -> Option<Occurrence> {
        let (starts_at_s, lobby_s, duration_s) = match *self {
            Self::Every {
                every_s,
                offset_s,
                lobby_s,
                duration_s,
            } => (index as f64 * every_s + offset_s, lobby_s, duration_s),
            Self::Once {
                starts_at_s,
                lobby_s,
                duration_s,
            } => (starts_at_s, lobby_s, duration_s),
            Self::Daily {
                days,
                at_s,
                zone,
                lobby_s,
                duration_s,
            } => {
                // Day 0 was a Thursday.
                if !days[((index + 3) % 7) as usize] {
                    return None;
                }
                let local = index as f64 * DAY_S + at_s;
                (local - zone.offset_s(local), lobby_s, duration_s)
            }
        };
        match self {
            Self::Once { .. } if index != 0 => return None,
            Self::Every { every_s, .. } if !(every_s.is_finite() && *every_s > 0.0) => return None,
            _ => {}
        }
        Some(Occurrence {
            index,
            lobby_opens_at_s: starts_at_s - lobby_s,
            starts_at_s,
            ends_at_s: starts_at_s + duration_s,
            phase: Phase::Upcoming,
        })
    }

    /// Whether the windows `[lobby opens, end)` of the two schedules intersect.
    /// Two repeating schedules are compared within one week from Unix 0 and one in summer; a
    /// `Once` is compared at its own time, wherever that is.
    pub fn overlaps(&self, other: &Schedule) -> bool {
        let once = [self, other].into_iter().find_map(|schedule| match schedule {
            Self::Once { .. } => schedule.occurrence(0).map(|o| (o.lobby_opens_at_s, o.ends_at_s)),
            Self::Every { .. } | Self::Daily { .. } => None,
        });
        let ranges = match once {
            Some(range) => vec![range],
            None => vec![(0.0, WEEK_S), (SUMMER_S, SUMMER_S + WEEK_S)],
        };
        ranges.into_iter().any(|range| {
            let others = other.windows(range);
            self.windows(range)
                .iter()
                .any(|a| others.iter().any(|b| a.0 < b.1 && b.0 < a.1))
        })
    }

    /// Windows that may intersect `range`; a repeating schedule with a
    /// non-positive or non-finite interval has none.
    fn windows(&self, range: (f64, f64)) -> Vec<(f64, f64)> {
        if let Self::Daily { duration_s, .. } = *self {
            // A day more on either side covers the zone and the lobby.
            let first = ((range.0 - duration_s) / DAY_S - 1.0).floor().max(0.0) as u64;
            let last = (range.1 / DAY_S + 1.0).ceil().max(0.0) as u64;
            return (first..=last)
                .filter_map(|day| self.occurrence(day))
                .map(|o| (o.lobby_opens_at_s, o.ends_at_s))
                .collect();
        }
        let Self::Every {
            every_s,
            offset_s,
            lobby_s,
            duration_s,
        } = *self
        else {
            return self
                .occurrence(0)
                .map(|o| (o.lobby_opens_at_s, o.ends_at_s))
                .into_iter()
                .collect();
        };
        if !(every_s.is_finite() && every_s > 0.0) {
            return Vec::new();
        }
        let first = ((range.0 - offset_s - duration_s) / every_s).floor().max(0.0) as u64;
        let last = ((range.1 - offset_s + lobby_s) / every_s).ceil().max(0.0) as u64;
        (first..=last)
            .filter_map(|index| self.occurrence(index))
            .map(|o| (o.lobby_opens_at_s, o.ends_at_s))
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const HOURLY: Schedule = Schedule::Every {
        every_s: 3600.0,
        offset_s: 0.0,
        lobby_s: 600.0,
        duration_s: 2700.0,
    };

    #[test]
    fn every_reports_lobby_running_and_next() {
        let lobby = HOURLY.at(3000.0).unwrap();
        assert_eq!((lobby.index, lobby.phase, lobby.starts_at_s), (1, Phase::Lobby, 3600.0));
        assert_eq!(HOURLY.at(3600.0).unwrap().phase, Phase::Running);
        assert_eq!(HOURLY.at(6299.0).unwrap().phase, Phase::Running);
        let next = HOURLY.at(6300.0).unwrap();
        assert_eq!(
            (next.index, next.phase, next.lobby_opens_at_s),
            (2, Phase::Upcoming, 6600.0)
        );
    }

    #[test]
    fn offset_moves_the_start() {
        let schedule = Schedule::Every {
            every_s: 3600.0,
            offset_s: 1800.0,
            lobby_s: 600.0,
            duration_s: 2700.0,
        };
        let first = schedule.at(0.0).unwrap();
        assert_eq!(
            (first.index, first.phase, first.starts_at_s),
            (0, Phase::Upcoming, 1800.0)
        );
        assert_eq!(schedule.at(1300.0).unwrap().phase, Phase::Lobby);
    }

    #[test]
    fn once_ends() {
        let schedule = Schedule::Once {
            starts_at_s: 1000.0,
            lobby_s: 100.0,
            duration_s: 50.0,
        };
        assert_eq!(schedule.at(0.0).unwrap().phase, Phase::Upcoming);
        assert_eq!(schedule.at(950.0).unwrap().phase, Phase::Lobby);
        assert_eq!(schedule.at(1049.0).unwrap().phase, Phase::Running);
        assert_eq!(schedule.at(1050.0), None);
        assert_eq!(schedule.occurrence(1), None);
    }

    #[test]
    fn overlap_detection() {
        let every = |every_s, offset_s, duration_s| Schedule::Every {
            every_s,
            offset_s,
            lobby_s: 600.0,
            duration_s,
        };
        let even_hours = every(7200.0, 0.0, 2700.0);
        assert!(HOURLY.overlaps(&every(7200.0, 1800.0, 1500.0)));
        assert!(!even_hours.overlaps(&every(7200.0, 3600.0, 2700.0)));
        let once = Schedule::Once {
            starts_at_s: 3700.0,
            lobby_s: 100.0,
            duration_s: 50.0,
        };
        assert!(HOURLY.overlaps(&once));
        assert!(!even_hours.overlaps(&once));
    }

    #[test]
    fn a_once_at_a_real_unix_time_overlaps_the_repeating_schedule_there() {
        // 1_700_002_800 = 472_223 h exactly: an hour start of HOURLY.
        let hour = 1_700_002_800.0;
        let once = |starts_at_s| Schedule::Once {
            starts_at_s,
            lobby_s: 100.0,
            duration_s: 50.0,
        };
        assert!(HOURLY.overlaps(&once(hour + 100.0)), "inside the running window");
        assert!(once(hour + 100.0).overlaps(&HOURLY));
        assert!(
            !HOURLY.overlaps(&once(hour + 2900.0)),
            "in the gap before the next lobby"
        );
    }

    #[test]
    fn a_non_positive_or_non_finite_interval_has_no_occurrences() {
        for every_s in [0.0, -3600.0, f64::NAN, f64::INFINITY] {
            let broken = Schedule::Every {
                every_s,
                offset_s: 0.0,
                lobby_s: 600.0,
                duration_s: 2700.0,
            };
            assert_eq!(broken.at(1000.0), None);
            assert!(!broken.overlaps(&HOURLY) && !HOURLY.overlaps(&broken));
        }
    }

    // 2026-12-23 00:00 UTC, a Wednesday, and 2026-07-01, a Wednesday in summer time.
    const WINTER: f64 = 1_797_984_000.0;
    const SUMMER: f64 = 1_782_864_000.0;
    const HOUR: f64 = 3600.0;

    fn evening(days: [bool; 7]) -> Schedule {
        Schedule::Daily {
            days,
            at_s: 18.5 * HOUR,
            zone: Zone::CentralEurope,
            lobby_s: 600.0,
            duration_s: 2700.0,
        }
    }

    #[test]
    fn the_test_dates_are_what_they_say() {
        assert_eq!((WINTER / 86_400.0 + 3.0) % 7.0, 2.0);
        assert_eq!((SUMMER / 86_400.0 + 3.0) % 7.0, 2.0);
    }

    #[test]
    fn a_daily_event_keeps_its_local_time_in_winter_and_summer() {
        let daily = evening([true; 7]);
        assert_eq!(daily.at(WINTER).unwrap().starts_at_s, WINTER + 17.5 * HOUR);
        assert_eq!(daily.at(SUMMER).unwrap().starts_at_s, SUMMER + 16.5 * HOUR);
    }

    #[test]
    fn summer_time_changes_at_one_utc_on_the_last_sundays_of_march_and_october() {
        // 2026-03-29 and 2026-10-25, 01:00 UTC.
        for (change, before, after) in [(1_774_746_000.0, 3600.0, 7200.0), (1_792_890_000.0, 7200.0, 3600.0)] {
            let offset = |at| Zone::CentralEurope.offset_s(at);
            assert_eq!((offset(change - 1.0), offset(change)), (before, after), "{change}");
        }
    }

    #[test]
    fn a_daily_event_waits_for_its_weekday() {
        let mut sunday = [false; 7];
        sunday[6] = true;
        let next = evening(sunday).at(WINTER).unwrap();
        assert_eq!(
            (next.starts_at_s, next.phase),
            (WINTER + 4.0 * 24.0 * HOUR + 17.5 * HOUR, Phase::Upcoming)
        );
        let later = evening(sunday).at(next.ends_at_s).unwrap();
        assert_eq!(later.starts_at_s, next.starts_at_s + 7.0 * 24.0 * HOUR);
    }

    #[test]
    fn a_daily_event_has_a_lobby_and_runs_past_midnight() {
        let late = Schedule::Daily {
            days: [true; 7],
            at_s: 23.5 * HOUR,
            zone: Zone::Utc,
            lobby_s: 600.0,
            duration_s: 2.0 * HOUR,
        };
        assert_eq!(late.at(WINTER + 23.4 * HOUR).unwrap().phase, Phase::Lobby);
        let running = late.at(WINTER + 24.5 * HOUR).unwrap();
        assert_eq!(
            (running.phase, running.starts_at_s),
            (Phase::Running, WINTER + 23.5 * HOUR)
        );
    }

    #[test]
    fn overlaps_are_looked_for_in_winter_and_in_summer() {
        // 18:30 in Berlin is 17:30 UTC in winter and 16:30 UTC in summer.
        let utc = |at_s| Schedule::Daily {
            days: [true; 7],
            at_s,
            zone: Zone::Utc,
            lobby_s: 60.0,
            duration_s: 600.0,
        };
        let daily = evening([true; 7]);
        assert!(daily.overlaps(&utc(17.5 * HOUR)));
        assert!(daily.overlaps(&utc(16.5 * HOUR)) && utc(16.5 * HOUR).overlaps(&daily));
        assert!(!daily.overlaps(&utc(19.0 * HOUR)));
    }
}
