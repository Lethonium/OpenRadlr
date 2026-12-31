//! The ferry's timetable (#337): where its two boats are, from the time of day alone, so a restart changes
//! nothing and every server and client agrees. The client's copy is `js/ride/ferryTimetable.js`; the cases in
//! `client/test/ferryTimetable.json` test both.
//!
//! Side 0 is the harbour where the ferry's line begins, side 1 the one where it ends.

/// There and back, with the time in both harbours (seconds).
pub const ROUND_S: f64 = 600.0;
pub const CROSSING_S: f64 = 200.0;
pub const BOATS: usize = 2;
/// The second boat is half a round behind, so one leaves each side at the same moment.
pub const EVERY_S: f64 = ROUND_S / BOATS as f64;
/// From standing to full speed, and back.
const EASE_S: f64 = 12.0;

/// Where a boat is.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Whereabouts {
    /// In the harbour of a side.
    Moored { side: usize },
    /// On its way from one side to the other: the share of the way it has made, 0 to 1.
    Sailing { from: usize, share: f64 },
}

/// Seconds into the round at a Unix time.
pub fn into_round(unix_s: f64) -> f64 {
    unix_s.rem_euclid(ROUND_S)
}

pub fn boat_at(round_s: f64, boat: usize) -> Whereabouts {
    let t = (round_s - boat as f64 * EVERY_S).rem_euclid(ROUND_S);
    let from = usize::from(t >= EVERY_S);
    let sails = t - from as f64 * EVERY_S;
    if sails < CROSSING_S {
        Whereabouts::Sailing {
            from,
            share: share_at(sails),
        }
    } else {
        Whereabouts::Moored { side: 1 - from }
    }
}

/// How far across a boat is `t` seconds after it left.
fn share_at(t: f64) -> f64 {
    let full = 1.0 / (CROSSING_S - EASE_S);
    let left = CROSSING_S - t;
    if t < EASE_S {
        full * t * t / (2.0 * EASE_S)
    } else if left < EASE_S {
        1.0 - full * left * left / (2.0 * EASE_S)
    } else {
        full * (t - EASE_S / 2.0)
    }
}
