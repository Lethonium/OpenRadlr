//! Invite links: a short code that starts a friend beside the rider who made it.
//! A code works while that rider rides, in their world only, and never for the
//! riders they blocked. Kept in memory; nothing about a refused code is told.

use crate::pair_codes::{os_random, random_code};
use openradlr_sim::RiderId;
use std::collections::{HashMap, HashSet};

/// Names a rider can keep out; more than anyone blocks by hand.
const MAX_BLOCKED: usize = 200;

struct Invite {
    host: RiderId,
    blocked: HashSet<String>,
}

pub struct Invites {
    codes: HashMap<String, Invite>,
    /// Source of random bytes; the OS in production, a fake in tests.
    random: Box<dyn FnMut() -> u8 + Send>,
}

impl Default for Invites {
    fn default() -> Self {
        Self::with(os_random)
    }
}

impl Invites {
    pub fn with(random: impl FnMut() -> u8 + Send + 'static) -> Self {
        Self {
            codes: HashMap::new(),
            random: Box::new(random),
        }
    }

    /// The code of `host`'s link, the same one for the whole ride. `blocked`
    /// replaces the names it is refused to.
    pub fn open(&mut self, host: RiderId, blocked: &[String]) -> String {
        let blocked = blocked.iter().take(MAX_BLOCKED).map(|name| key_of(name)).collect();
        if let Some((code, invite)) = self.codes.iter_mut().find(|(_, invite)| invite.host == host) {
            invite.blocked = blocked;
            return code.clone();
        }
        let code = loop {
            let code = random_code(&mut *self.random);
            if !self.codes.contains_key(&code) {
                break code;
            }
        };
        self.codes.insert(code.clone(), Invite { host, blocked });
        code
    }

    /// The rider to start beside, unless the code is unknown or `name` is blocked.
    pub fn host_for(&self, code: &str, name: &str) -> Option<RiderId> {
        let invite = self.codes.get(&code.trim().to_ascii_uppercase())?;
        (!invite.blocked.contains(&key_of(name))).then_some(invite.host)
    }

    /// The rider is gone, and their link with them.
    pub fn close(&mut self, host: RiderId) {
        self.codes.retain(|_, invite| invite.host != host);
    }
}

/// Names compare as in the client's blocklist (`ride/blocklist.js`).
fn key_of(name: &str) -> String {
    name.trim().to_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn invites() -> Invites {
        let mut byte = 0u8;
        Invites::with(move || {
            byte = byte.wrapping_add(1);
            byte
        })
    }

    #[test]
    fn a_code_leads_to_its_rider() {
        let mut invites = invites();
        let code = invites.open(7, &[]);
        assert_eq!(invites.host_for(&code, "Ben"), Some(7));
        assert_eq!(invites.host_for(&format!(" {} ", code.to_lowercase()), "Ben"), Some(7));
    }

    #[test]
    fn an_unknown_code_leads_nowhere() {
        assert_eq!(invites().host_for("ABC234", "Ben"), None);
    }

    #[test]
    fn each_rider_keeps_one_code() {
        let mut invites = invites();
        let anna = invites.open(7, &[]);
        assert_ne!(invites.open(8, &[]), anna);
        assert_eq!(invites.open(7, &[]), anna);
    }

    #[test]
    fn a_blocked_name_is_refused_however_it_is_written() {
        let mut invites = invites();
        let code = invites.open(7, &["ben".into()]);
        assert_eq!(invites.host_for(&code, " BEN "), None);
        assert_eq!(invites.host_for(&code, "Carla"), Some(7));
    }

    #[test]
    fn asking_again_replaces_the_blocked_names() {
        let mut invites = invites();
        let code = invites.open(7, &["ben".into()]);
        invites.open(7, &["carla".into()]);
        assert_eq!(invites.host_for(&code, "Ben"), Some(7));
        assert_eq!(invites.host_for(&code, "Carla"), None);
    }

    #[test]
    fn the_code_ends_with_the_ride() {
        let mut invites = invites();
        let code = invites.open(7, &[]);
        invites.close(7);
        assert_eq!(invites.host_for(&code, "Ben"), None);
    }
}
