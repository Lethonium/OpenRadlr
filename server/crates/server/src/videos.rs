//! Recorded videos (#174): which ones a video directory holds, for `/api/info`.
//!
//! Layout: `menu/island.mp4` (the start menu's island flight) and `routes/<route id>/video-<height>.mp4` (one per
//! quality, the same frames) with its camera track `routes/<route id>/track.json`. Read on every call, so a new recording shows up without a restart.

use serde::Serialize;
use std::path::Path;

/// The heights a route's video may come in (720p, 1080p, 4K).
pub const QUALITIES: [u32; 3] = [720, 1080, 2160];

/// A route's recording: the qualities (heights) its video comes in, ascending.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RouteVideos {
    pub id: String,
    pub qualities: Vec<u32>,
}

/// The videos a client may play.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct VideoSummary {
    /// Whether the start menu's island video exists.
    pub menu: bool,
    /// Routes with a track and a video in at least one quality, in the order given.
    pub routes: Vec<RouteVideos>,
}

/// What `dir` holds for the routes `route_ids` (nothing without a directory).
pub fn video_summary(dir: Option<&Path>, route_ids: &[&str]) -> VideoSummary {
    let Some(dir) = dir else { return VideoSummary::default() };
    let routes = route_ids
        .iter()
        .filter_map(|id| {
            let route = dir.join("routes").join(id);
            let qualities: Vec<u32> = QUALITIES
                .into_iter()
                .filter(|h| route.join(format!("video-{h}.mp4")).is_file())
                .collect();
            (!qualities.is_empty() && route.join("track.json").is_file()).then(|| RouteVideos {
                id: (*id).to_owned(),
                qualities,
            })
        })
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

    fn ids(summary: VideoSummary) -> Vec<String> {
        summary.routes.into_iter().map(|r| r.id).collect()
    }

    #[test]
    fn route_needs_video_and_track() {
        let d = dir("route");
        touch(d.join("routes/a/video-720.mp4"));
        assert!(video_summary(Some(&d), &["a"]).routes.is_empty());
        touch(d.join("routes/a/track.json"));
        assert_eq!(ids(video_summary(Some(&d), &["a"])), vec!["a"]);
    }

    #[test]
    fn qualities_are_the_heights_there_ascending() {
        let d = dir("qualities");
        touch(d.join("routes/a/track.json"));
        touch(d.join("routes/a/video-1080.mp4"));
        touch(d.join("routes/a/video-720.mp4"));
        touch(d.join("routes/a/video.mp4"));
        touch(d.join("routes/a/video-480.mp4"));
        assert_eq!(
            video_summary(Some(&d), &["a"]).routes,
            vec![RouteVideos {
                id: "a".into(),
                qualities: vec![720, 1080]
            }]
        );
    }

    #[test]
    fn routes_keep_the_given_order_and_skip_unknown_dirs() {
        let d = dir("order");
        for id in ["a", "b", "stray"] {
            touch(d.join(format!("routes/{id}/video-1080.mp4")));
            touch(d.join(format!("routes/{id}/track.json")));
        }
        assert_eq!(ids(video_summary(Some(&d), &["b", "a", "c"])), vec!["b", "a"]);
    }
}
