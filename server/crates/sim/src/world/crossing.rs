//! Ferries that are part of a route (docs/adr/0064): the way on at a route's gap, across the water or round by road,
//! and back onto the route behind it.

use super::{Rider, RiderId, RoadKey, Roads, RouteIndex, Step, World};
use crate::network::Network;
use crate::route::Route;

/// A route's gap on the road network.
#[derive(Debug, Clone, PartialEq)]
pub(super) struct Crossing {
    /// The walk step that ends at the gap.
    step: usize,
    /// Out onto the pier this side, and ashore from the one on the other.
    pier: RoadKey,
    ashore: RoadKey,
    /// The roads to the other side for who doesn't take the ferry.
    around: Vec<RoadKey>,
    /// The walk step behind the gap.
    onto: usize,
}

/// A rider on their way across a route's gap: the walk step their way leads back to.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Bound {
    pub route: RouteIndex,
    pub onto: usize,
}

impl Crossing {
    /// The crossings of `route`, whose walk is `steps`. One whose ferry or roads the map doesn't have is left out:
    /// its riders go straight on behind the gap.
    pub(super) fn all(route: &Route, steps: &[Step], network: &Network) -> Vec<Self> {
        let find = |step: usize| {
            let gap = route.gap_after(step)?;
            let pier = network.pier_at(steps[step].key)?;
            let (ferry, side) = network.pier(pier.0)?;
            let around = gap.around.iter();
            Some(Self {
                step,
                pier,
                ashore: (network.pier_of(ferry, 1 - side)?, -1),
                around: around
                    .map(|(edge, dir)| Some((network.edge_index(edge)?, *dir)))
                    .collect::<Option<Vec<_>>>()
                    .filter(|around| !around.is_empty() && network.ferries()[ferry].id() == gap.ferry)?,
                onto: (step + 1) % steps.len(),
            })
        };
        (0..steps.len()).filter_map(find).collect()
    }
}

impl World {
    /// Whether `rider` is on a route with a ferry in it, or on their way back onto one: no place for an app
    /// that doesn't know the ferry.
    pub fn rides_a_crossing(&self, rider: RiderId) -> bool {
        let rider = self.riders.get(&rider);
        rider.is_some_and(|r| r.bound.is_some() || !self.routes[r.route].gaps().is_empty())
    }
}

impl Roads<'_> {
    /// Whether a rider may turn onto a pier: their app knows the ferry, and no vehicle fits on it.
    pub(super) fn takes_ferry(&self, rider: &Rider) -> bool {
        rider.may_ferry && !rider.is_bot() && !self.seat_of.contains_key(&rider.id)
    }

    fn crossing_after(&self, route: RouteIndex, step: usize) -> Option<&Crossing> {
        self.crossings[route].iter().find(|c| c.step == step)
    }

    /// The way on at the gap behind walk step `step`, if there is one: the ferry, or round for who can't take it.
    pub(super) fn way_across(&self, rider: &Rider, step: usize) -> Option<RoadKey> {
        let crossing = self.crossing_after(rider.route, step)?;
        Some(if self.takes_ferry(rider) {
            crossing.pier
        } else {
            crossing.around[0]
        })
    }

    /// The way on from `key` for a rider on their way across a gap.
    pub(super) fn way_back(&self, rider: &Rider, key: RoadKey) -> Option<RoadKey> {
        let bound = rider.bound?;
        let crossing = self.crossings[bound.route].iter().find(|c| c.onto == bound.onto)?;
        let onto = self.steps[bound.route][bound.onto].key;
        // Turned round on the pier, they give the ferry up.
        if key == (crossing.pier.0, -1) {
            return Some(crossing.around[0]);
        }
        if key == crossing.ashore {
            return Some(onto);
        }
        let at = crossing.around.iter().position(|&road| road == key)?;
        Some(crossing.around.get(at + 1).copied().unwrap_or(onto))
    }

    /// Notes that a rider who leaves walk step `from` for road `key` is on their way across the gap there, and
    /// forgets it where `key` leads elsewhere. Returns the walk step to put them on once they are across.
    pub(super) fn cross(&self, rider: &mut Rider, key: RoadKey, from: Option<usize>) -> Option<Bound> {
        if let Some(c) = from.and_then(|step| self.crossing_after(rider.route, step)) {
            rider.bound = (key == c.pier || key == c.around[0]).then_some(Bound {
                route: rider.route,
                onto: c.onto,
            });
            return None;
        }
        let bound = rider.bound?;
        let across = self.steps[bound.route][bound.onto].key == key;
        let crossing = self.crossings[bound.route].iter().find(|c| c.onto == bound.onto);
        let on_the_way = crossing.is_some_and(|c| key.0 == c.pier.0 || key == c.ashore || c.around.contains(&key));
        if across || !on_the_way {
            rider.bound = None;
        }
        across.then_some(bound)
    }
}
