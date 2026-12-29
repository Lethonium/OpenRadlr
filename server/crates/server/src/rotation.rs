//! One famous climb a week (ADR 0055): riders on five long roads of their own would hardly ever
//! meet, so one is open to everybody and the next takes over on Monday, 00:00 UTC.

const WEEK_S: f64 = 7.0 * 86_400.0;
/// 5 January 1970, the first Monday of Unix time.
const FIRST_MONDAY_S: f64 = 4.0 * 86_400.0;

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Opening {
    /// This week's climb: everybody rides it together.
    Open { until_s: f64 },
    /// Another climb's week: this one is ridden alone, on the rider's device.
    Closed { from_s: f64 },
}

/// When the climb at `index` of `count` is open; `None` if there is nothing to take turns with.
pub fn opening(index: usize, count: usize, now_s: f64) -> Option<Opening> {
    if count < 2 {
        return None;
    }
    let week = ((now_s - FIRST_MONDAY_S) / WEEK_S).floor();
    let turn = week.rem_euclid(count as f64);
    let weeks_ahead = (index as f64 - turn).rem_euclid(count as f64);
    let starts_s = FIRST_MONDAY_S + (week + weeks_ahead) * WEEK_S;
    Some(if weeks_ahead == 0.0 {
        Opening::Open {
            until_s: starts_s + WEEK_S,
        }
    } else {
        Opening::Closed { from_s: starts_s }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Monday, 21 December 2026, 00:00 UTC.
    const MONDAY_S: f64 = 1_797_811_200.0;

    fn open_at(now_s: f64) -> Vec<usize> {
        (0..3)
            .filter(|&i| matches!(opening(i, 3, now_s), Some(Opening::Open { .. })))
            .collect()
    }

    #[test]
    fn one_climb_is_open_all_week() {
        let open = open_at(MONDAY_S);
        assert_eq!(open.len(), 1);
        assert_eq!(open_at(MONDAY_S + WEEK_S - 1.0), open);
    }

    #[test]
    fn the_next_one_opens_on_monday() {
        let open = open_at(MONDAY_S - 1.0)[0];
        assert_eq!(open_at(MONDAY_S), [(open + 1) % 3]);
    }

    #[test]
    fn the_open_climb_closes_next_monday() {
        let open = open_at(MONDAY_S)[0];
        let until_s = MONDAY_S + WEEK_S;
        assert_eq!(opening(open, 3, MONDAY_S + 5.0), Some(Opening::Open { until_s }));
    }

    #[test]
    fn a_closed_climb_says_when_it_opens() {
        let last = (open_at(MONDAY_S)[0] + 2) % 3;
        let from_s = MONDAY_S + 2.0 * WEEK_S;
        assert_eq!(opening(last, 3, MONDAY_S + 5.0), Some(Opening::Closed { from_s }));
    }

    #[test]
    fn a_single_climb_never_closes() {
        assert_eq!(opening(0, 1, MONDAY_S), None);
    }
}
