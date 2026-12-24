//! Recurring free-ride companions (#96). The name gives a buddy the same team
//! and riding style as any other appearance by that member of the cast.
use super::{BotProfile, Rider, RiderId, World, DEFAULT_LEVEL_WKG};

pub(super) struct Buddy {
    owner: RiderId,
    easy: bool,
}

impl World {
    /// Which rider sees this bot as their buddy? Names alone aren't unique.
    pub fn buddy_owner(&self, bot: RiderId) -> Option<RiderId> {
        self.buddies.get(&bot).map(|buddy| buddy.owner)
    }

    /// Ease off when ahead, close a small gap when behind. Use the same
    /// pre-step positions for both riders, including across the start line.
    pub(super) fn buddy_power(&self, bot: &Rider) -> Option<f64> {
        let buddy = self.buddies.get(&bot.id)?;
        let rider = self.rider(buddy.owner)?;
        if rider.parked || rider.power == 0.0 {
            return Some(0.0);
        }
        let road = self.route(bot.route);
        let ahead = road.forward_gap(bot.position, rider.position);
        let gap = if ahead > road.circuit() / 2.0 {
            ahead - road.circuit()
        } else {
            ahead
        };
        let correction = 4.0 * gap + 20.0 * (rider.speed - bot.speed);
        let matched = rider.power * bot.mass_kg / rider.mass_kg;
        let level = rider.level_wkg.unwrap_or(DEFAULT_LEVEL_WKG);
        let ceiling = if buddy.easy { 0.55 } else { 1.0 };
        Some((matched + correction).clamp(0.0, ceiling * level * bot.mass_kg))
    }

    /// When the rider leaves, takes another route or signs up for a race
    /// or group ride, release their bot before balancing the route again.
    pub(super) fn retire_buddies(&mut self) {
        let expired: Vec<_> = self
            .buddies
            .iter()
            .filter_map(|(&id, buddy)| {
                let pair = self.rider(buddy.owner).zip(self.rider(id));
                let active = pair.is_some_and(|(r, bot)| self.free_human(r) && r.route == bot.route);
                (!active).then_some(id)
            })
            .collect();
        for id in expired {
            self.buddies.remove(&id);
            self.leave_without_rebalance(id);
        }
    }

    /// Replace an ordinary bot, furthest from the start point first. A route
    /// without bots, or with every bot already committed, offers no buddy.
    pub fn spawn_buddy(
        &mut self,
        owner: RiderId,
        name: &str,
        days_away: Option<u16>,
        recent_load: u16,
    ) -> Option<RiderId> {
        let rider = self.rider(owner)?;
        let (route, position, speed) = (rider.route, rider.position, rider.speed);
        if !matches!(name, "Gus Tailwind" | "Penny Farthing" | "Sally Sprocket")
            || !self.free_human(rider)
            || !self.has_bots(route)
            || self.config.target_riders == 0
            || self.buddies.values().any(|buddy| buddy.owner == owner)
        {
            return None;
        }
        let road = self.route(route);
        let replace = self
            .riders()
            .filter(|r| r.route == route && self.free_bot(r))
            .max_by(|a, b| {
                road.loop_distance(a.position, position)
                    .total_cmp(&road.loop_distance(b.position, position))
            })?
            .id;
        // Find a free spot alongside first. On a single lane or a busy
        // start, use the next row behind the rider instead of stacking bots.
        let lanes = road.lanes();
        let (lane, position) = (0..=self.riders.len()).find_map(|index| {
            let (column, back) = self.config.spacing.grid_slot(index, lanes);
            let lane = ((usize::from(rider.target_lane) + 1 + usize::from(column)) % usize::from(lanes)) as u8;
            let at = road.wrap(position - back);
            let occupied = self.riders().any(|other| {
                other.id != replace
                    && other.route == route
                    && other.off_route.is_none()
                    && self.config.draft.same_lane(other.lane, f64::from(lane))
                    && road.loop_distance(at, other.position) < self.config.spacing.min_gap
            });
            (!occupied).then_some((lane, at))
        })?;
        let level = rider.level_wkg.unwrap_or(DEFAULT_LEVEL_WKG);
        self.leave_without_rebalance(replace);
        let mut profile = BotProfile::character(name, self.rng.as_mut());
        profile.ftp_wkg = level;
        let id = self.spawn_bot_at(route, name, profile, position, lane, None);
        self.riders.get_mut(&id).unwrap().speed = speed;
        let easy = days_away.is_some_and(|days| days >= 7 || (days == 1 && recent_load >= 80));
        self.buddies.insert(id, Buddy { owner, easy });
        Some(id)
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::{ride, world_with};
    use crate::route::tests::{one_way_climb, square_loop};
    use crate::{SimConfig, World};

    fn populated() -> World {
        world_with(square_loop(), SimConfig::default())
    }

    #[test]
    fn a_buddy_starts_alongside_the_rider_out_of_the_existing_bot_budget() {
        let mut world = populated();
        let anna = world.join_human("Anna", 75.0);
        world.place_at(anna, 320.0);
        let before = world.bot_count();
        let buddy = world.spawn_buddy(anna, "Gus Tailwind", Some(1), 0).unwrap();
        let bot = world.rider(buddy).unwrap();
        assert_eq!(world.bot_count(), before);
        assert_eq!(bot.name, "Gus Tailwind");
        assert_eq!(bot.position, 320.0);
        assert_ne!(bot.lane, world.rider(anna).unwrap().lane);
        assert_eq!(world.buddy_owner(buddy), Some(anna));
    }

    #[test]
    fn buddies_wait_for_the_first_pedal_stroke_and_go_easy_on_a_comeback() {
        fn power(days: u16, load: u16) -> f64 {
            let mut world = populated();
            let anna = world.join_human("Anna", 75.0);
            world.set_level(anna, 3.0).unwrap();
            let buddy = world.spawn_buddy(anna, "Gus Tailwind", Some(days), load).unwrap();
            ride(&mut world, 3.0, &[]);
            assert_eq!(world.rider(buddy).unwrap().power, 0.0);
            ride(&mut world, 0.5, &[(anna, 190.0)]);
            let bot = world.rider(buddy).unwrap();
            bot.power / bot.mass_kg
        }
        assert!(power(6, 0) > 2.0);
        assert!(power(7, 0) <= 1.66);
        assert!(power(1, 100) <= 1.66);
    }

    #[test]
    fn a_buddy_ahead_on_a_climb_waits_for_its_rider() {
        let mut world = world_with(one_way_climb(), SimConfig::default());
        let anna = world.join_human("Anna", 75.0);
        let buddy = world.spawn_buddy(anna, "Gus Tailwind", None, 0).unwrap();
        world.place_at(anna, 100.0);
        world.place_at(buddy, 120.0);
        ride(&mut world, 0.5, &[(anna, 100.0)]);
        assert!(world.rider(buddy).unwrap().power < 100.0);
    }

    #[test]
    fn two_riders_can_pick_the_same_character_and_leave_independently() {
        let mut world = populated();
        let anna = world.join_human("Anna", 75.0);
        let ben = world.join_human("Ben", 75.0);
        let first = world.spawn_buddy(anna, "Penny Farthing", None, 0).unwrap();
        let second = world.spawn_buddy(ben, "Penny Farthing", None, 0).unwrap();
        assert_ne!(first, second);
        assert_ne!(world.rider(first).unwrap().lane, world.rider(second).unwrap().lane);
        assert_eq!(world.buddy_owner(first), Some(anna));
        assert_eq!(world.buddy_owner(second), Some(ben));
        world.leave(anna);
        assert!(world.rider(first).is_none());
        assert!(world.rider(second).is_some());
    }

    #[test]
    fn buddies_stay_out_of_races_and_leave_when_their_rider_enters() {
        let mut world = world_with(
            square_loop(),
            SimConfig {
                bot_race_share: 1.0,
                ..SimConfig::default()
            },
        );
        let anna = world.join_human("Anna", 75.0);
        let buddy = world.spawn_buddy(anna, "Sally Sprocket", None, 0).unwrap();
        world.start_race(1, None).unwrap();
        assert!(!world.is_entered(buddy));
        world.join_race(anna).unwrap();
        world.tick(0.05);
        assert!(world.rider(buddy).is_none());
    }

    #[test]
    fn a_buddy_needs_a_free_rider_a_cast_name_and_an_available_bot() {
        let mut world = populated();
        let anna = world.join_human("Anna", 75.0);
        assert!(world.spawn_buddy(anna, "Someone else", None, 0).is_none());
        world.set_group_ride(anna, true);
        assert!(world.spawn_buddy(anna, "Gus Tailwind", None, 0).is_none());
        let mut empty = world_with(
            square_loop(),
            SimConfig {
                target_riders: 0,
                ..SimConfig::default()
            },
        );
        let ben = empty.join_human("Ben", 75.0);
        assert!(empty.spawn_buddy(ben, "Gus Tailwind", None, 0).is_none());
    }
}
