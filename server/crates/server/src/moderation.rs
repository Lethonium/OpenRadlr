//! Keeping chat and rider names civil (App Store guideline 1.2): a word filter that
//! masks offensive words, the riders' recent chat for reports, and the report itself.
//! Blocking a rider happens on the device (the client hides their chat).

use std::collections::{HashMap, VecDeque};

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

fn offensive(word: &str) -> bool {
    let word = normalise(word);
    WORDS.iter().any(|w| normalise(w) == word) || STEMS.iter().any(|s| word.starts_with(&normalise(s)))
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

/// A rider's report about another rider, for the operator.
#[derive(Debug, Clone, PartialEq)]
pub struct Report {
    pub reporter_id: RiderId,
    pub reporter_name: String,
    pub rider_id: RiderId,
    pub rider_name: String,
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
            reason = self.reason.as_str(),
            recent_chat = ?self.recent_chat,
            "rider reported"
        );
    }
}

/// How many of a rider's chat lines a report carries.
pub const RECENT_CHAT_LINES: usize = 5;

/// The last few chat lines of each rider, so a report shows what was said.
#[derive(Debug, Default)]
pub struct RecentChat {
    lines: HashMap<RiderId, VecDeque<String>>,
}

impl RecentChat {
    pub fn push(&mut self, rider_id: RiderId, text: &str) {
        let lines = self.lines.entry(rider_id).or_default();
        if lines.len() == RECENT_CHAT_LINES {
            lines.pop_front();
        }
        lines.push_back(text.to_owned());
    }

    pub fn of(&self, rider_id: RiderId) -> Vec<String> {
        self.lines
            .get(&rider_id)
            .map(|l| l.iter().cloned().collect())
            .unwrap_or_default()
    }

    pub fn forget(&mut self, rider_id: RiderId) {
        self.lines.remove(&rider_id);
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
            recent.push(1, &format!("line {n}"));
        }
        recent.push(2, "other rider");
        let lines = recent.of(1);
        assert_eq!(lines.len(), RECENT_CHAT_LINES);
        assert_eq!(lines.last().map(String::as_str), Some("line 6"));
    }

    #[test]
    fn a_forgotten_rider_has_no_recent_chat() {
        let mut recent = RecentChat::default();
        recent.push(1, "hello");
        recent.forget(1);
        assert!(recent.of(1).is_empty());
    }

    #[test]
    fn a_report_reason_reads_from_its_protocol_name() {
        let reason: ReportReason = serde_json::from_str(r#""chat""#).unwrap();
        assert_eq!(reason, ReportReason::Chat);
    }
}
