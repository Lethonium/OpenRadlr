//! The road network of a map (ADR 0010): places and the two-way roads
//! between them. Riders on a route follow its walk; riders who turn off it
//! at a junction (#15) ride the network road by road.

use crate::ferry::{metres_along, Ferry, FerrySpec};
use crate::route::{Point, GRADE_WINDOW_M};
use std::collections::HashMap;
use std::fmt;

/// A road in one riding direction: the road's index in the network and 1
/// (along its points) or -1 (back).
pub type RoadKey = (u32, i8);

/// Metres into a road its heading is measured over, so a junction's small
/// kinks don't decide which way is straight on.
const HEADING_REACH: f64 = 40.0;

#[derive(Debug, Clone, PartialEq)]
pub struct NodeSpec {
    pub id: String,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct EdgeSpec {
    pub id: String,
    pub from: String,
    pub to: String,
    pub points: Vec<Point>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum NetworkError {
    UnknownPlace { edge: String, place: String },
    TooFewPoints(String),
    DuplicateEdge(String),
}

impl fmt::Display for NetworkError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            NetworkError::UnknownPlace { edge, place } => write!(f, "road {edge} joins unknown place {place}"),
            NetworkError::TooFewPoints(edge) => write!(f, "road {edge} needs two points and a length"),
            NetworkError::DuplicateEdge(edge) => write!(f, "road {edge} is listed twice"),
        }
    }
}

impl std::error::Error for NetworkError {}

#[derive(Debug, Clone)]
pub struct Edge {
    id: String,
    from: usize,
    to: usize,
    points: Vec<Point>,
    cumulative: Vec<f64>,
    length: f64,
}

impl Edge {
    fn new(id: String, from: usize, to: usize, points: Vec<Point>) -> Result<Self, NetworkError> {
        let cumulative = metres_along(&points.iter().map(|p| (p.x, p.y)).collect::<Vec<_>>());
        match cumulative.last() {
            Some(&length) if length > 0.0 => Ok(Self {
                id,
                from,
                to,
                points,
                cumulative,
                length,
            }),
            _ => Err(NetworkError::TooFewPoints(id)),
        }
    }

    pub fn id(&self) -> &str {
        &self.id
    }

    pub fn length(&self) -> f64 {
        self.length
    }

    /// Segment index and fraction at `t` metres from the first point.
    fn locate(&self, t: f64) -> (usize, f64) {
        let t = t.clamp(0.0, self.length);
        let upper = self.cumulative.partition_point(|&c| c <= t);
        let segment = upper.saturating_sub(1).min(self.points.len() - 2);
        let start = self.cumulative[segment];
        let span = self.cumulative[segment + 1] - start;
        let f = if span > 0.0 { (t - start) / span } else { 0.0 };
        (segment, f.clamp(0.0, 1.0))
    }

    fn position_at(&self, t: f64) -> (f64, f64) {
        let (i, f) = self.locate(t);
        let (a, b) = (self.points[i], self.points[i + 1]);
        (a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f)
    }

    fn elevation_at(&self, t: f64) -> f64 {
        let (i, f) = self.locate(t);
        let (a, b) = (self.points[i].elevation, self.points[i + 1].elevation);
        a + (b - a) * f
    }

    /// Grade in percent along the points at `t` metres from the first point,
    /// over [`GRADE_WINDOW_M`] around it (shorter at the road's ends).
    fn grade_at(&self, t: f64) -> f64 {
        let half = GRADE_WINDOW_M / 2.0;
        let (a, b) = ((t - half).max(0.0), (t + half).min(self.length));
        if b <= a {
            return 0.0;
        }
        (self.elevation_at(b) - self.elevation_at(a)) / (b - a) * 100.0
    }
}

#[derive(Debug, Clone)]
pub struct Network {
    edges: Vec<Edge>,
    by_id: HashMap<String, u32>,
    /// Per place, the roads leaving it (in riding direction).
    leaving: Vec<Vec<RoadKey>>,
    /// Each place's index and where it stands, by id.
    places: HashMap<String, (usize, (f64, f64))>,
    ferries: Vec<Ferry>,
    piers: Vec<Pier>,
}

/// The way from a road down to a ferry.
#[derive(Debug, Clone)]
struct Pier {
    edge: u32,
    place: usize,
    /// The way on for riders who come from the ferry.
    onto: RoadKey,
    /// Metres of the pier along that road.
    shared: f64,
    ferry: usize,
    side: usize,
}

impl Network {
    pub fn new(nodes: &[NodeSpec], edges: Vec<EdgeSpec>) -> Result<Self, NetworkError> {
        let places: HashMap<&str, usize> = nodes.iter().enumerate().map(|(i, n)| (n.id.as_str(), i)).collect();
        let mut leaving = vec![Vec::new(); nodes.len()];
        let mut built = Vec::with_capacity(edges.len());
        let mut by_id = HashMap::new();
        for spec in edges {
            let place = |id: &str| {
                places.get(id).copied().ok_or_else(|| NetworkError::UnknownPlace {
                    edge: spec.id.clone(),
                    place: id.to_owned(),
                })
            };
            let (from, to) = (place(&spec.from)?, place(&spec.to)?);
            let edge = Edge::new(spec.id.clone(), from, to, spec.points)?;
            let index = built.len() as u32;
            if by_id.insert(spec.id.clone(), index).is_some() {
                return Err(NetworkError::DuplicateEdge(spec.id));
            }
            leaving[from].push((index, 1));
            leaving[to].push((index, -1));
            built.push(edge);
        }
        Ok(Self {
            edges: built,
            by_id,
            leaving,
            places: nodes
                .iter()
                .enumerate()
                .map(|(i, n)| (n.id.clone(), (i, (n.x, n.y))))
                .collect(),
            ferries: Vec::new(),
            piers: Vec::new(),
        })
    }

    /// The network with ferries: each pier becomes a road called `<ferry>:<place>`, direction 1 towards the
    /// sea, that no road goes on to by itself (see [`Network::pier_at`]).
    pub fn with_ferries(mut self, specs: Vec<FerrySpec>) -> Result<Self, NetworkError> {
        for spec in specs {
            for (side, end) in spec.ends.into_iter().enumerate() {
                let id = format!("{}:{}", spec.id, end.place);
                let unknown = |place: &str| NetworkError::UnknownPlace {
                    edge: id.clone(),
                    place: place.to_owned(),
                };
                let place = self.places.get(&end.place).ok_or_else(|| unknown(&end.place))?.0;
                let onto = [1, -1]
                    .into_iter()
                    .filter_map(|dir| Some((self.edge_index(&end.onto)?, dir)))
                    .find(|key| self.leaving[place].contains(key))
                    .ok_or_else(|| unknown(&end.onto))?;
                // Riders wait where nothing leaves from.
                self.leaving.push(Vec::new());
                let pier = Edge::new(id.clone(), place, self.leaving.len() - 1, end.pier)?;
                let edge = self.edges.len() as u32;
                if self.by_id.insert(id.clone(), edge).is_some() {
                    return Err(NetworkError::DuplicateEdge(id));
                }
                if !(0.0..pier.length.min(self.edge(onto.0).length)).contains(&end.shared) {
                    return Err(NetworkError::TooFewPoints(id));
                }
                self.edges.push(pier);
                self.piers.push(Pier {
                    edge,
                    place,
                    onto,
                    shared: end.shared,
                    ferry: self.ferries.len(),
                    side,
                });
            }
            let ferry =
                Ferry::new(spec.id.clone(), spec.name, spec.lines).ok_or(NetworkError::TooFewPoints(spec.id))?;
            self.ferries.push(ferry);
        }
        Ok(self)
    }

    pub fn ferries(&self) -> &[Ferry] {
        &self.ferries
    }

    /// The pier that can be picked at the end of `key`. [`Network::onward`] leaves it out.
    pub fn pier_at(&self, key: RoadKey) -> Option<RoadKey> {
        let place = self.exit_place(key);
        let pier = self.piers.iter().find(|p| p.place == place && p.edge != key.0)?;
        Some((pier.edge, 1))
    }

    /// Where a pier runs along the road it leads back to, riders turn before they reach the place: from
    /// `key`, with `turn` picked, onto the returned road and as many metres into it. They leave `key`
    /// that many metres before its end.
    pub fn corner(&self, key: RoadKey, turn: Option<RoadKey>) -> Option<(RoadKey, f64)> {
        let pier = self
            .piers
            .iter()
            .find(|p| p.shared > 0.0 && (p.edge == key.0 || turn == Some((p.edge, 1))))?;
        let next = match turn {
            None if key == (pier.edge, -1) => pier.onto,
            Some(_) if key == (pier.onto.0, -pier.onto.1) => (pier.edge, 1),
            _ => return None,
        };
        Some((next, pier.shared))
    }

    /// The ferry and its side whose pier the road `index` is.
    pub fn pier(&self, index: u32) -> Option<(usize, usize)> {
        let pier = self.piers.iter().find(|p| p.edge == index)?;
        Some((pier.ferry, pier.side))
    }

    /// The road that is the pier of a ferry's side.
    pub fn pier_of(&self, ferry: usize, side: usize) -> Option<u32> {
        let pier = self.piers.iter().find(|p| (p.ferry, p.side) == (ferry, side))?;
        Some(pier.edge)
    }

    /// Where the place called `id` stands.
    pub fn place_xy(&self, id: &str) -> Option<(f64, f64)> {
        self.places.get(id).map(|&(_, xy)| xy)
    }

    pub fn len(&self) -> usize {
        self.edges.len()
    }

    pub fn is_empty(&self) -> bool {
        self.edges.is_empty()
    }

    pub fn edge_index(&self, id: &str) -> Option<u32> {
        self.by_id.get(id).copied()
    }

    /// # Panics
    /// If there is no road `index`.
    pub fn edge(&self, index: u32) -> &Edge {
        &self.edges[index as usize]
    }

    /// Metres along the road's points at `offset` metres in riding direction.
    fn along(&self, (edge, dir): RoadKey, offset: f64) -> f64 {
        let length = self.edge(edge).length;
        if dir > 0 {
            offset
        } else {
            length - offset
        }
    }

    /// Where a rider `offset` metres into road `key` is (map coordinates).
    pub fn position(&self, key: RoadKey, offset: f64) -> (f64, f64) {
        self.edge(key.0).position_at(self.along(key, offset))
    }

    /// Grade in percent in riding direction.
    pub fn grade(&self, key: RoadKey, offset: f64) -> f64 {
        self.edge(key.0).grade_at(self.along(key, offset)) * f64::from(key.1)
    }

    /// The place road `key` leads to.
    pub fn exit_place(&self, (edge, dir): RoadKey) -> usize {
        let edge = self.edge(edge);
        if dir > 0 {
            edge.to
        } else {
            edge.from
        }
    }

    /// Heading (radians, counter-clockwise from east) at `offset` metres in
    /// riding direction, over the next few metres.
    fn heading(&self, key: RoadKey, offset: f64, reach: f64) -> f64 {
        let (x0, y0) = self.position(key, offset);
        let (x1, y1) = self.position(key, offset + reach);
        (y1 - y0).atan2(x1 - x0)
    }

    /// How far a rider turns going from the end of `from` onto `onto`
    /// (radians, positive to the left).
    pub fn turn(&self, from: RoadKey, onto: RoadKey) -> f64 {
        let length = self.edge(from.0).length;
        let reach = HEADING_REACH.min(length / 2.0);
        let arriving = self.heading(from, length - reach, reach);
        let leaving = self.heading(onto, 0.0, HEADING_REACH.min(self.edge(onto.0).length / 2.0));
        let turn = leaving - arriving;
        turn.sin().atan2(turn.cos())
    }

    /// The roads a rider at the end of `key` can take: every road leaving
    /// that place except turning back.
    pub fn onward(&self, key: RoadKey) -> impl Iterator<Item = RoadKey> + '_ {
        self.leaving[self.exit_place(key)]
            .iter()
            .copied()
            .filter(move |&next| next != (key.0, -key.1))
    }

    /// The straightest way on from the end of `key` (back the way it came at
    /// a dead end), or from a pier the one that its ferry says.
    pub fn straight_on(&self, key: RoadKey) -> RoadKey {
        if let Some(pier) = self.piers.iter().find(|p| key == (p.edge, -1)) {
            return pier.onto;
        }
        self.onward(key)
            .min_by(|&a, &b| self.turn(key, a).abs().total_cmp(&self.turn(key, b).abs()))
            .unwrap_or((key.0, -key.1))
    }
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::ferry::EndSpec;

    fn node(id: &str, x: f64, y: f64) -> NodeSpec {
        NodeSpec { id: id.into(), x, y }
    }

    fn road(id: &str, from: &str, to: &str, points: &[(f64, f64, f64)]) -> EdgeSpec {
        EdgeSpec {
            id: id.into(),
            from: from.into(),
            to: to.into(),
            points: points.iter().map(|&(x, y, e)| Point::new(x, y, e)).collect(),
        }
    }

    /// A junction `j` at (1000, 0): `in` arrives from the west; `ahead`
    /// carries on east, `left` climbs north 10 m over 500 m, `right` goes
    /// south-east.
    pub(crate) fn crossroads() -> Network {
        Network::new(
            &[
                node("w", 0.0, 0.0),
                node("j", 1000.0, 0.0),
                node("e", 2000.0, 0.0),
                node("n", 1000.0, 500.0),
                node("s", 1700.0, -700.0),
            ],
            vec![
                road("in", "w", "j", &[(0.0, 0.0, 0.0), (1000.0, 0.0, 0.0)]),
                road("ahead", "j", "e", &[(1000.0, 0.0, 0.0), (2000.0, 0.0, 0.0)]),
                road("left", "j", "n", &[(1000.0, 0.0, 0.0), (1000.0, 500.0, 10.0)]),
                road("right", "s", "j", &[(1700.0, -700.0, 0.0), (1000.0, 0.0, 0.0)]),
            ],
        )
        .unwrap()
    }

    #[test]
    fn places_are_found_by_id() {
        let net = crossroads();
        assert_eq!(net.place_xy("s"), Some((1700.0, -700.0)));
        assert_eq!(net.place_xy("nowhere"), None);
    }

    #[test]
    fn positions_and_grades_follow_the_riding_direction() {
        let net = crossroads();
        let left = net.edge_index("left").unwrap();
        assert_eq!(net.position((left, 1), 100.0), (1000.0, 100.0));
        assert_eq!(net.position((left, -1), 100.0), (1000.0, 400.0));
        assert!((net.grade((left, 1), 100.0) - 2.0).abs() < 1e-9);
        assert!((net.grade((left, -1), 100.0) + 2.0).abs() < 1e-9);
    }

    #[test]
    fn onward_roads_leave_the_junction_without_turning_back() {
        let net = crossroads();
        let id = |name| net.edge_index(name).unwrap();
        let arriving = (id("in"), 1);
        let mut onward: Vec<RoadKey> = net.onward(arriving).collect();
        onward.sort_unstable();
        assert_eq!(onward, vec![(id("ahead"), 1), (id("left"), 1), (id("right"), -1)]);
        assert_eq!(net.straight_on(arriving), (id("ahead"), 1));
        assert!(net.turn(arriving, (id("left"), 1)) > 1.5, "north is a left turn");
        assert!(
            net.turn(arriving, (id("right"), -1)) < -0.7,
            "south-east is a right turn"
        );
        // From the dead end in the north the only way is back.
        assert_eq!(net.straight_on((id("left"), 1)), (id("left"), -1));
    }

    fn end(place: &str, onto: &str, pier: &[(f64, f64, f64)]) -> EndSpec {
        EndSpec {
            place: place.into(),
            onto: onto.into(),
            shared: 0.0,
            pier: pier.iter().map(|&(x, y, e)| Point::new(x, y, e)).collect(),
        }
    }

    /// A ferry between the crossroads' junction and its place in the north;
    /// its pier at the junction carries straight on from `in`.
    pub(crate) fn boat() -> FerrySpec {
        FerrySpec {
            id: "boat".into(),
            name: "Boat".into(),
            ends: [
                end("j", "right", &[(1000.0, 0.0, 0.0), (1060.0, 0.0, 0.0)]),
                end("n", "left", &[(1000.0, 500.0, 10.0), (1000.0, 540.0, 10.0)]),
            ],
            lines: [
                vec![(1070.0, 0.0), (1070.0, 300.0), (1070.0, 550.0)],
                vec![(1000.0, 550.0), (1000.0, 0.0)],
            ],
        }
    }

    #[test]
    fn a_pier_is_never_a_way_on() {
        let net = crossroads().with_ferries(vec![boat()]).unwrap();
        let id = |name| net.edge_index(name).unwrap();
        let pier = id("boat:j");
        for road in ["in", "ahead", "left", "right"] {
            for key in [(id(road), 1), (id(road), -1)] {
                assert!(net.onward(key).all(|(next, _)| next != pier));
                assert_ne!(net.straight_on(key).0, pier);
            }
        }
        assert_eq!(net.pier_at((id("in"), 1)), Some((pier, 1)));
        assert_eq!(net.pier_at((id("left"), 1)), Some((id("boat:n"), 1)));
        assert_eq!(net.pier_at((id("ahead"), 1)), None, "no ferry in the east");
        assert_eq!(net.pier(pier), Some((0, 0)));
        assert_eq!(net.pier(id("in")), None);
        assert_eq!(net.edge(pier).length(), 60.0);
    }

    #[test]
    fn from_the_pier_the_road_goes_the_ferrys_way() {
        let net = crossroads().with_ferries(vec![boat()]).unwrap();
        let id = |name| net.edge_index(name).unwrap();
        let back = (id("boat:j"), -1);
        assert_eq!(net.straight_on(back), (id("right"), -1), "away from the junction");
        assert_eq!(net.onward(back).count(), 4, "every road can be picked");
        assert_eq!(net.pier_at(back), None, "not the one that one comes from");
        assert_eq!(net.straight_on((id("boat:j"), 1)), back, "its end is a dead end");
        assert_eq!(net.onward((id("boat:j"), 1)).count(), 0);
        assert_eq!(net.pier_at((id("boat:j"), 1)), None);
    }

    #[test]
    fn a_pier_can_leave_its_road_before_the_place() {
        let mut spec = boat();
        // Back along `left` for 20 m, then east.
        spec.ends[1] = EndSpec {
            shared: 20.0,
            ..end(
                "n",
                "left",
                &[(1000.0, 500.0, 10.0), (1000.0, 480.0, 9.6), (1040.0, 480.0, 9.6)],
            )
        };
        let net = crossroads().with_ferries(vec![spec]).unwrap();
        let id = |name| net.edge_index(name).unwrap();
        let (left, pier) = (id("left"), id("boat:n"));
        assert_eq!(net.corner((left, 1), Some((pier, 1))), Some(((pier, 1), 20.0)));
        assert_eq!(net.corner((pier, -1), None), Some(((left, -1), 20.0)));
        assert_eq!(net.corner((left, 1), None), None, "nobody turns without picking it");
        assert_eq!(net.corner((pier, 1), None), None);
        assert_eq!(
            net.corner((id("in"), 1), Some((id("boat:j"), 1))),
            None,
            "shares no road"
        );
        assert!(matches!(
            crossroads().with_ferries(vec![FerrySpec {
                ends: [
                    EndSpec {
                        shared: 60.0,
                        ..boat().ends[0].clone()
                    },
                    boat().ends[1].clone()
                ],
                ..boat()
            }]),
            Err(NetworkError::TooFewPoints(_))
        ));
    }

    #[test]
    fn a_boat_is_where_the_share_of_its_line_says() {
        let net = crossroads().with_ferries(vec![boat()]).unwrap();
        let ferry = &net.ferries()[0];
        assert_eq!(ferry.name(), "Boat");
        assert_eq!(ferry.position(0, 0.0), (1070.0, 0.0));
        assert_eq!(ferry.position(0, 0.5), (1070.0, 275.0));
        assert_eq!(ferry.position(1, 1.0), (1000.0, 0.0));
    }

    #[test]
    fn a_ferry_needs_places_and_roads_that_exist() {
        let with = |change: fn(&mut FerrySpec)| {
            let mut spec = boat();
            change(&mut spec);
            crossroads().with_ferries(vec![spec])
        };
        assert!(matches!(
            with(|f| f.ends[0].place = "nowhere".into()),
            Err(NetworkError::UnknownPlace { .. })
        ));
        assert!(matches!(
            with(|f| f.ends[1].onto = "ahead".into()),
            Err(NetworkError::UnknownPlace { .. })
        ));
        assert!(matches!(
            with(|f| f.ends[1].pier.truncate(1)),
            Err(NetworkError::TooFewPoints(_))
        ));
        assert!(matches!(
            with(|f| f.lines[0].truncate(1)),
            Err(NetworkError::TooFewPoints(_))
        ));
        assert!(matches!(
            crossroads().with_ferries(vec![boat(), boat()]),
            Err(NetworkError::DuplicateEdge(_))
        ));
    }

    #[test]
    fn broken_networks_are_refused() {
        let unknown = Network::new(
            &[node("a", 0.0, 0.0)],
            vec![road("r", "a", "b", &[(0.0, 0.0, 0.0), (1.0, 0.0, 0.0)])],
        );
        assert!(matches!(unknown, Err(NetworkError::UnknownPlace { .. })));
        let short = Network::new(&[node("a", 0.0, 0.0)], vec![road("r", "a", "a", &[(0.0, 0.0, 0.0)])]);
        assert_eq!(short.unwrap_err(), NetworkError::TooFewPoints("r".into()));
    }
}
