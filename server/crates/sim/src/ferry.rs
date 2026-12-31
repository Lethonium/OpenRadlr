//! The ferry (#337): its harbours and its line, and its timetable, which says where its two boats are from the
//! time of day alone, so a restart changes nothing and every server and client agrees. The client's copy is `js/ride/ferryTimetable.js`; the cases in
//! `client/test/ferryTimetable.json` test both.
//!
//! Side 0 is the harbour where the ferry's line begins, side 1 the one where it ends.

use crate::route::Point;

/// A ferry as the map file has it.
#[derive(Debug, Clone, PartialEq)]
pub struct FerrySpec {
    pub id: String,
    pub name: String,
    pub ends: [EndSpec; 2],
    /// The boats' way from side 0 to side 1, and back.
    pub lines: [Vec<(f64, f64)>; 2],
}

/// One of its harbours.
#[derive(Debug, Clone, PartialEq)]
pub struct EndSpec {
    /// The place where its pier leaves the road.
    pub place: String,
    /// The road that riders take from there unless they pick another.
    pub onto: String,
    /// So many metres of the pier run along that road: riders turn there, not on the spot at the place.
    pub shared: f64,
    /// From the place to where riders wait.
    pub pier: Vec<Point>,
}

/// A ferry of a [`crate::network::Network`], which has its piers.
#[derive(Debug, Clone)]
pub struct Ferry {
    id: String,
    name: String,
    lines: [Line; 2],
}

#[derive(Debug, Clone)]
struct Line {
    points: Vec<(f64, f64)>,
    /// Metres from the first point to each.
    cumulative: Vec<f64>,
}

impl Ferry {
    /// `None` if a line has no length.
    pub(crate) fn new(id: String, name: String, lines: [Vec<(f64, f64)>; 2]) -> Option<Self> {
        let lines = lines.map(|points| Line {
            cumulative: metres_along(&points),
            points,
        });
        let sails = |line: &Line| line.cumulative.last().is_some_and(|&length| length > 0.0);
        lines.iter().all(sails).then_some(Self { id, name, lines })
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn name(&self) -> &str {
        &self.name
    }

    /// Where a boat is that left side `from` and made `share` of its way (map coordinates).
    pub fn position(&self, from: usize, share: f64) -> (f64, f64) {
        let Line { points, cumulative } = &self.lines[from];
        let at = share.clamp(0.0, 1.0) * cumulative[cumulative.len() - 1];
        let i = cumulative.partition_point(|&c| c <= at).clamp(1, points.len() - 1);
        let ((ax, ay), (bx, by)) = (points[i - 1], points[i]);
        let span = cumulative[i] - cumulative[i - 1];
        let f = if span > 0.0 {
            (at - cumulative[i - 1]) / span
        } else {
            0.0
        };
        (ax + (bx - ax) * f, ay + (by - ay) * f)
    }
}

/// Metres from the first point to each.
pub(crate) fn metres_along(points: &[(f64, f64)]) -> Vec<f64> {
    let mut sum = 0.0;
    let mut out = Vec::with_capacity(points.len());
    for (i, &(x, y)) in points.iter().enumerate() {
        if i > 0 {
            sum += (x - points[i - 1].0).hypot(y - points[i - 1].1);
        }
        out.push(sum);
    }
    out
}

/// There and back, with the time in both harbours (seconds).
pub const ROUND_S: f64 = 600.0;
pub const CROSSING_S: f64 = 200.0;
pub const BOATS: usize = 2;
/// The second boat is half a round behind, so one leaves each side at the same moment.
pub const EVERY_S: f64 = ROUND_S / BOATS as f64;
/// From standing to full speed, and back.
const EASE_S: f64 = 30.0;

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
