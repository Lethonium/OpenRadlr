//! `openradlr-server players` — who is here right now, riding or on foot, for the Makefile's
//! guard before `update`, `restart` and `down`. Probes `/api/info` like
//! `healthcheck` does, so the runtime image still needs no curl.

use serde_json::Value;

/// Reads from an `/api/info` body how many people are here, riders and walkers.
///
/// Output: the total on the first line, then one `count<TAB>place` line per
/// route or studio with somebody there. `None` if the body is not an info reply.
pub fn summary(info: &str) -> Option<String> {
    let info: Value = serde_json::from_str(info).ok()?;
    let walkers = |place: &Value| place.get("walkers").and_then(Value::as_u64).unwrap_or(0);
    let total = info.get("players")?.as_u64()? + walkers(&info);
    let mut out = format!("{total}\n");
    let routes = info.get("routes").and_then(Value::as_array).into_iter().flatten();
    let studio = info.get("studio").filter(|studio| studio.is_object());
    for place in routes.chain(studio) {
        let count = place.get("players").and_then(Value::as_u64).unwrap_or(0) + walkers(place);
        let name = place
            .get("id")
            .or_else(|| place.get("name"))
            .and_then(Value::as_str)
            .unwrap_or("?");
        if count > 0 {
            out.push_str(&format!("{count}\t{name}\n"));
        }
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_riders_per_place() {
        let info = r#"{"players":3,"routes":[{"id":"rolling-hills","players":2},{"id":"alps","players":0}],
            "studio":{"id":"studio","players":1}}"#;
        assert_eq!(summary(info).unwrap(), "3\n2\trolling-hills\n1\tstudio\n");
    }

    #[test]
    fn people_on_foot_count_too() {
        let info = r#"{"players":1,"walkers":2,"routes":[{"id":"alps","players":1,"walkers":0},{"id":"bay","players":0,"walkers":2}]}"#;
        assert_eq!(summary(info).unwrap(), "3\n1\talps\n2\tbay\n");
    }

    #[test]
    fn empty_server_is_just_zero() {
        assert_eq!(summary(r#"{"players":0,"routes":[],"studio":null}"#).unwrap(), "0\n");
    }

    #[test]
    fn rejects_other_replies() {
        assert!(summary("not json").is_none());
        assert!(summary(r#"{"name":"x"}"#).is_none());
    }
}
