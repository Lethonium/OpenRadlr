//! Race categories: riders of about the same riding level start together in a wave.
//!
//! A rider's W/kg gives the category. Whoever would be the only human in their wave rides
//! with the next one, so a quiet race is not cut into races against bots alone.

use std::collections::{BTreeMap, BTreeSet};

/// Seconds between the starts of two waves: enough that a wave is out of the next one's draft.
pub const WAVE_GAP_S: f64 = 15.0;
/// A wave with fewer humans joins its neighbour.
const MIN_HUMANS: usize = 2;

/// Strongest first, which is also the order the waves start in: nobody has to ride through a slower wave.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Category {
    A,
    B,
    C,
    D,
}

impl Category {
    pub const ALL: [Self; 4] = [Self::A, Self::B, Self::C, Self::D];

    /// The category of a riding level in W/kg.
    pub fn of(level_wkg: f64) -> Self {
        if level_wkg > 4.0 {
            Self::A
        } else if level_wkg >= 3.2 {
            Self::B
        } else if level_wkg >= 2.5 {
            Self::C
        } else {
            Self::D
        }
    }

    pub fn letter(self) -> &'static str {
        match self {
            Self::A => "A",
            Self::B => "B",
            Self::C => "C",
            Self::D => "D",
        }
    }

    pub fn parse(letter: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|c| c.letter() == letter)
    }

    /// The W/kg its bots are drawn from; the open ends stop where amateurs do.
    pub fn band(self) -> (f64, f64) {
        match self {
            Self::A => (4.0, 4.8),
            Self::B => (3.2, 4.0),
            Self::C => (2.5, 3.2),
            Self::D => (1.8, 2.5),
        }
    }
}

/// The wave each human starts in: their category's, or the next one's when they would be alone
/// there. The stronger neighbour is tried first, as riding up is fairer to the others than riding down.
/// With nobody in a neighbouring category a rider keeps their own wave and races its bots.
pub fn assign_waves<K: Copy + Ord>(riders: &[(K, Category)]) -> BTreeMap<K, Category> {
    let mut waves: BTreeMap<Category, Vec<K>> = BTreeMap::new();
    for &(id, category) in riders {
        waves.entry(category).or_default().push(id);
    }
    for i in (0..Category::ALL.len()).rev() {
        let category = Category::ALL[i];
        if waves.get(&category).is_none_or(|ids| ids.len() >= MIN_HUMANS) {
            continue;
        }
        let stronger = i.checked_sub(1).map(|j| Category::ALL[j]);
        let weaker = Category::ALL.get(i + 1).copied();
        let neighbour = [stronger, weaker].into_iter().flatten().find(|c| waves.contains_key(c));
        if let Some(neighbour) = neighbour {
            let alone = waves.remove(&category).unwrap_or_default();
            waves.entry(neighbour).or_default().extend(alone);
        }
    }
    waves
        .into_iter()
        .flat_map(|(category, ids)| ids.into_iter().map(move |id| (id, category)))
        .collect()
}

/// When each wave starts, in seconds after the race: one after the other, strongest first.
pub fn wave_starts(waves: &BTreeSet<Category>) -> BTreeMap<Category, f64> {
    waves
        .iter()
        .zip(0u8..)
        .map(|(&c, i)| (c, f64::from(i) * WAVE_GAP_S))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::Category::{A, B, C, D};
    use super::*;

    fn waves(categories: &[Category]) -> Vec<Category> {
        let riders: Vec<(usize, Category)> = categories.iter().copied().enumerate().collect();
        assign_waves(&riders).into_values().collect()
    }

    #[test]
    fn the_level_gives_the_category() {
        let of = [4.1, 4.0, 3.2, 3.19, 2.5, 2.49, 1.0].map(Category::of);
        assert_eq!(of, [A, B, B, C, C, D, D]);
    }

    #[test]
    fn a_category_has_a_letter_that_reads_back() {
        for category in Category::ALL {
            assert_eq!(Category::parse(category.letter()), Some(category));
        }
        assert_eq!(Category::parse("E"), None);
    }

    #[test]
    fn full_waves_stay_apart() {
        assert_eq!(waves(&[A, A, B, B, D, D]), [A, A, B, B, D, D]);
    }

    #[test]
    fn a_rider_alone_rides_up_with_the_next_wave() {
        assert_eq!(waves(&[B, B, C]), [B, B, B]);
    }

    #[test]
    fn a_rider_alone_at_the_top_joins_the_wave_below() {
        assert_eq!(waves(&[A, B, B]), [B, B, B]);
    }

    #[test]
    fn riders_alone_in_neighbouring_waves_end_up_together() {
        assert_eq!(waves(&[B, C, D]), [C, C, C]);
    }

    #[test]
    fn riders_far_apart_are_not_put_together() {
        assert_eq!(waves(&[A, D]), [A, D]);
        assert_eq!(waves(&[C]), [C]);
    }

    #[test]
    fn waves_start_one_after_the_other_without_gaps_for_empty_ones() {
        let starts = wave_starts(&BTreeSet::from([D, A]));
        assert_eq!(starts, BTreeMap::from([(A, 0.0), (D, WAVE_GAP_S)]));
    }
}
