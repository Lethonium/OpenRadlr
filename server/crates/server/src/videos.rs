//! Recorded videos (#174): which ones a video directory holds, for `/api/info`.
//!
//! Layout: `menu/island.mp4` (the start menu's island flight) and `routes/<route id>/video.mp4` with its camera track
//! `routes/<route id>/track.json`. Read on every call, so a new recording shows up without a restart.

use serde::Serialize;
use std::path::Path;

/// The videos a client may play.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct VideoSummary {
    /// Whether the start menu's island video exists.
    pub menu: bool,
    /// Routes with a video and its track, in the order given.
    pub routes: Vec<String>,
}

/// What `dir` holds for the routes `route_ids` (nothing without a directory).
pub fn video_summary(dir: Option<&Path>, route_ids: &[&str]) -> VideoSummary {
    let Some(dir) = dir else { return VideoSummary::default() };
    let routes = route_ids
        .iter()
        .filter(|id| {
            let route = dir.join("routes").join(id);
            route.join("video.mp4").is_file() && route.join("track.json").is_file()
        })
        .map(|id| (*id).to_owned())
        .collect();
    VideoSummary {
        menu: dir.join("menu/island.mp4").is_file(),
        routes,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("openradlr-video-summary-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn touch(path: PathBuf) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, b"x").unwrap();
    }

    #[test]
    fn no_dir_lists_nothing() {
        assert_eq!(video_summary(None, &["rolling-hills"]), VideoSummary::default());
    }

    #[test]
    fn menu_needs_island_mp4() {
        let d = dir("menu");
        touch(d.join("menu/island.jpg"));
        assert!(!video_summary(Some(&d), &[]).menu);
        touch(d.join("menu/island.mp4"));
        assert!(video_summary(Some(&d), &[]).menu);
    }

    #[test]
    fn route_needs_video_and_track() {
        let d = dir("route");
        touch(d.join("routes/a/video.mp4"));
        assert!(video_summary(Some(&d), &["a"]).routes.is_empty());
        touch(d.join("routes/a/track.json"));
        assert_eq!(video_summary(Some(&d), &["a"]).routes, vec!["a"]);
    }

    #[test]
    fn routes_keep_the_given_order_and_skip_unknown_dirs() {
        let d = dir("order");
        for id in ["a", "b", "stray"] {
            touch(d.join(format!("routes/{id}/video.mp4")));
            touch(d.join(format!("routes/{id}/track.json")));
        }
        assert_eq!(video_summary(Some(&d), &["b", "a", "c"]).routes, vec!["b", "a"]);
    }
}
