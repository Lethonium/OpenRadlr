//! The ferry's timetable, checked with the cases that the client's test reads as well.

use openradlr_sim::ferry::{boat_at, into_round, Whereabouts, BOATS, ROUND_S};

type Case = (f64, usize, Option<usize>, Option<usize>, Option<f64>);

#[test]
fn the_boats_are_where_the_client_draws_them() {
    let cases: Vec<Case> = serde_json::from_str(include_str!("../../../../client/test/ferryTimetable.json")).unwrap();
    for (round_s, boat, moored, sails_from, across) in cases {
        match boat_at(round_s, boat) {
            Whereabouts::Moored { side } => assert_eq!(Some(side), moored, "boat {boat} at {round_s} s"),
            Whereabouts::Sailing { from, share } => {
                assert_eq!(Some(from), sails_from, "boat {boat} at {round_s} s");
                assert!(
                    (share - across.unwrap()).abs() < 1e-6,
                    "boat {boat} at {round_s} s: {share}"
                );
            }
        }
    }
}

#[test]
fn a_round_begins_every_ten_minutes_of_the_clock() {
    assert_eq!(into_round(1_798_761_600.0 + 42.0), 42.0);
}

#[test]
fn a_clock_from_before_1970_still_has_a_round() {
    assert!((0.0..ROUND_S).contains(&into_round(-1.0)));
}

#[test]
fn every_boat_is_somewhere_at_any_time() {
    for boat in 0..BOATS {
        for second in 0..600 {
            if let Whereabouts::Sailing { share, .. } = boat_at(f64::from(second), boat) {
                assert!((0.0..=1.0).contains(&share));
            }
        }
    }
}
