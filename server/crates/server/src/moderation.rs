//! Keeping chat and rider names civil (App Store guideline 1.2): a word filter that
//! masks offensive words, the riders' recent chat for reports, and the report itself.
//! Blocking a rider happens on the device (the client hides their chat).

use std::collections::{HashMap, VecDeque};
use std::sync::LazyLock;

use serde::Deserialize;

use openradlr_sim::RiderId;

/// Whole words that are masked wherever they stand alone.
const WORDS: &[&str] = &[
    // English
    "shit",
    "shitty",
    "bullshit",
    "bitch",
    "bitches",
    "asshole",
    "assholes",
    "arsehole",
    "pussy",
    "whore",
    "slut",
    "retard",
    "retarded",
    "bastard",
    "wanker",
    "twat",
    "nazi",
    "hitler",
    // German
    "scheisse",
    "scheiss",
    "arsch",
    "arschloch",
    "wichser",
    "fotze",
    "hure",
    "schlampe",
    "missgeburt",
    "spast",
    "spasti",
    "fick",
    "ficken",
    "fickt",
    "ficker",
    "neger",
    "kanake",
    "kanaken",
    // French
    "merde",
    "connard",
    "connasse",
    "salope",
    "pute",
    "putain",
    "encule",
    "batard",
    // Spanish
    "mierda",
    "puta",
    "puto",
    "cabron",
    "gilipollas",
    "cono",
    "pendejo",
    "maricon",
];

/// Stems that are masked with any ending ("fucking", "hurensohns").
const STEMS: &[&str] = &[
    "fuck",
    "motherfuck",
    "cunt",
    "nigger",
    "nigga",
    "faggot",
    "hurensohn",
    "schwuchtel",
    "wichs",
];

/// The form a word is compared in: lower case, without accents, digits read as the
/// letters they stand in for, and runs of one letter as one ("fuuuck" is "fuck").
fn normalise(word: &str) -> String {
    let mut out = String::with_capacity(word.len());
    for c in word.chars().flat_map(char::to_lowercase) {
        let mapped = match c {
            '0' => "o",
            '1' | '!' => "i",
            '3' => "e",
            '4' | '@' => "a",
            '5' | '$' => "s",
            '7' => "t",
            'ß' => "ss",
            'à' | 'á' | 'â' | 'ä' => "a",
            'è' | 'é' | 'ê' | 'ë' => "e",
            'ì' | 'í' | 'î' | 'ï' => "i",
            'ò' | 'ó' | 'ô' | 'ö' => "o",
            'ù' | 'ú' | 'û' | 'ü' => "u",
            'ñ' => "n",
            'ç' => "c",
            _ => {
                if !out.ends_with(c) {
                    out.push(c);
                }
                continue;
            }
        };
        for m in mapped.chars() {
            if !out.ends_with(m) {
                out.push(m);
            }
        }
    }
    out
}

/// The word and stem lists in their compared form, normalised once.
static LISTS: LazyLock<(Vec<String>, Vec<String>)> = LazyLock::new(|| {
    let normalised = |list: &[&str]| list.iter().map(|w| normalise(w)).collect();
    (normalised(WORDS), normalised(STEMS))
});

fn offensive(word: &str) -> bool {
    let word = normalise(word);
    let (words, stems) = &*LISTS;
    words.contains(&word) || stems.iter().any(|s| word.starts_with(s.as_str()))
}

/// Characters a word is made of: letters, digits and the symbols people put in for letters.
fn in_word(c: char) -> bool {
    c.is_alphanumeric() || matches!(c, '@' | '$' | '!')
}

/// `text` with every offensive word replaced by as many `*` as it has characters.
pub fn mask_offensive(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut word = String::new();
    let flush = |word: &mut String, out: &mut String| {
        // A trailing "!" ends a sentence rather than standing in for an "i".
        let trailing = word.len() - word.trim_end_matches('!').len();
        let (core, bangs) = word.split_at(word.len() - trailing);
        if !core.is_empty() && offensive(core) {
            out.extend(std::iter::repeat_n('*', core.chars().count()));
        } else {
            out.push_str(core);
        }
        out.push_str(bangs);
        word.clear();
    };
    for c in text.chars() {
        if in_word(c) {
            word.push(c);
        } else {
            flush(&mut word, &mut out);
            out.push(c);
        }
    }
    flush(&mut word, &mut out);
    out
}

/// What a report is about.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ReportReason {
    /// An offensive rider name.
    Name,
    /// Offensive or abusive chat.
    Chat,
    /// Anything else (cheating, harassment on the road).
    Other,
}

impl ReportReason {
    pub fn as_str(self) -> &'static str {
        match self {
            ReportReason::Name => "name",
            ReportReason::Chat => "chat",
            ReportReason::Other => "other",
        }
    }
}

/// A rider's report about another rider or somebody on foot, for the operator.
#[derive(Debug, Clone, PartialEq)]
pub struct Report {
    pub reporter_id: RiderId,
    pub reporter_name: String,
    /// The rider's id, or the walker's when `on_foot`.
    pub rider_id: u64,
    pub rider_name: String,
    pub on_foot: bool,
    pub reason: ReportReason,
    /// What the reported rider said last, as the server saw it (newest last).
    pub recent_chat: Vec<String>,
}

impl Report {
    /// Writes the report to the log, where the operator reads it (docs/deploy.md, "Reports").
    pub fn log(&self) {
        tracing::warn!(
            target: "openradlr::report",
            reporter_id = self.reporter_id,
            reporter = %self.reporter_name,
            rider_id = self.rider_id,
            rider = %self.rider_name,
            on_foot = self.on_foot,
            reason = self.reason.as_str(),
            recent_chat = ?self.recent_chat,
            "rider reported"
        );
    }
}

/// How many of a rider's chat lines a report carries.
pub const RECENT_CHAT_LINES: usize = 5;

/// How long a rider's name and chat stay reportable after they left: someone who
/// says something abusive and leaves at once can still be reported.
pub const KEEP_AFTER_LEAVING_S: f64 = 300.0;

#[derive(Debug)]
struct Recent {
    name: String,
    lines: VecDeque<String>,
    /// When the rider left (the world's clock), or `None` while they ride.
    left_s: Option<f64>,
}

/// The last few chat lines of each rider, so a report shows what was said; kept for
/// [`KEEP_AFTER_LEAVING_S`] after the rider left.
#[derive(Debug, Default)]
pub struct RecentChat {
    riders: HashMap<RiderId, Recent>,
}

impl RecentChat {
    pub fn push(&mut self, rider_id: RiderId, name: &str, text: &str) {
        let recent = self.riders.entry(rider_id).or_insert_with(|| Recent {
            name: name.to_owned(),
            lines: VecDeque::new(),
            left_s: None,
        });
        if recent.lines.len() == RECENT_CHAT_LINES {
            recent.lines.pop_front();
        }
        recent.lines.push_back(text.to_owned());
    }

    pub fn of(&self, rider_id: RiderId) -> Vec<String> {
        self.riders
            .get(&rider_id)
            .map(|r| r.lines.iter().cloned().collect())
            .unwrap_or_default()
    }

    /// The name of a rider who chatted here, also after they left.
    pub fn name_of(&self, rider_id: RiderId) -> Option<&str> {
        self.riders.get(&rider_id).map(|r| r.name.as_str())
    }

    /// The rider left at `now_s`: what they said stays reportable for a while.
    pub fn left(&mut self, rider_id: RiderId, now_s: f64) {
        if let Some(recent) = self.riders.get_mut(&rider_id) {
            recent.left_s = Some(now_s);
        }
    }

    /// Forgets riders who left more than [`KEEP_AFTER_LEAVING_S`] before `now_s`.
    pub fn prune(&mut self, now_s: f64) {
        self.riders
            .retain(|_, r| r.left_s.is_none_or(|left| now_s - left < KEEP_AFTER_LEAVING_S));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_offensive_word_is_masked_with_one_star_per_character() {
        assert_eq!(mask_offensive("you shit"), "you ****");
    }

    #[test]
    fn clean_text_passes_unchanged() {
        assert_eq!(
            mask_offensive("Nice pull, Anna! See you at the café."),
            "Nice pull, Anna! See you at the café."
        );
    }

    #[test]
    fn case_accents_and_digits_do_not_hide_a_word() {
        assert_eq!(
            mask_offensive("SHIT Scheiße sh1t encul\u{e9}"),
            "**** ******* **** ******"
        );
    }

    #[test]
    fn stretched_letters_do_not_hide_a_word() {
        assert_eq!(mask_offensive("fuuuck"), "******");
    }

    #[test]
    fn a_stem_is_masked_with_any_ending() {
        assert_eq!(mask_offensive("fucking hill"), "******* hill");
    }

    #[test]
    fn words_that_only_contain_an_offensive_word_stay() {
        assert_eq!(
            mask_offensive("Scunthorpe assessment fickle Dickens"),
            "Scunthorpe assessment fickle Dickens"
        );
    }

    #[test]
    fn a_trailing_exclamation_mark_is_kept() {
        assert_eq!(mask_offensive("shit!"), "****!");
    }

    #[test]
    fn recent_chat_keeps_the_last_lines_of_each_rider() {
        let mut recent = RecentChat::default();
        for n in 0..RECENT_CHAT_LINES + 2 {
            recent.push(1, "Tom", &format!("line {n}"));
        }
        recent.push(2, "Anna", "other rider");
        let lines = recent.of(1);
        assert_eq!(lines.len(), RECENT_CHAT_LINES);
        assert_eq!(lines.last().map(String::as_str), Some("line 6"));
    }

    #[test]
    fn a_rider_who_left_stays_reportable_for_a_while() {
        let mut recent = RecentChat::default();
        recent.push(1, "Tom", "hello");
        recent.left(1, 10.0);
        recent.prune(10.0 + KEEP_AFTER_LEAVING_S - 1.0);
        assert_eq!((recent.name_of(1), recent.of(1).len()), (Some("Tom"), 1));
    }

    #[test]
    fn a_rider_who_left_long_ago_is_forgotten() {
        let mut recent = RecentChat::default();
        recent.push(1, "Tom", "hello");
        recent.left(1, 10.0);
        recent.prune(10.0 + KEEP_AFTER_LEAVING_S);
        assert_eq!(recent.name_of(1), None);
    }

    #[test]
    fn a_rider_still_riding_is_never_forgotten() {
        let mut recent = RecentChat::default();
        recent.push(1, "Tom", "hello");
        recent.prune(1.0e9);
        assert_eq!(recent.name_of(1), Some("Tom"));
    }

    #[test]
    fn a_report_reason_reads_from_its_protocol_name() {
        let reason: ReportReason = serde_json::from_str(r#""chat""#).unwrap();
        assert_eq!(reason, ReportReason::Chat);
    }
}
