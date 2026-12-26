//! World projects (#91): the kilometres everyone rides on this server wake up parts of the island, one after
//! the other. Only the shared total counts; nobody's share is kept or shown.

use crate::config::{ConfigError, ProjectsSetting};
use crate::stats::Distance;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;

/// What a project wakes up. Clients draw each of these, so the list is fixed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProjectId {
    /// The windmills turn again.
    Windmills,
    /// The lighthouse shines at night.
    Lighthouse,
    /// Hot-air balloons fly over the island.
    Balloons,
}

/// One step of the chain: `km` ridden since the step before it was finished.
#[derive(Debug, Clone, Copy, PartialEq, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Project {
    pub id: ProjectId,
    pub km: f64,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct ActiveProject {
    pub id: ProjectId,
    pub ridden_m: f64,
    pub target_m: f64,
}

/// Where the chain stands, as in `/api/info` and the `project_finished` event.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct ProjectStatus {
    pub finished: Vec<ProjectId>,
    /// The project being worked on; absent once all are finished.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub active: Option<ActiveProject>,
    /// Those after it, in order.
    pub later: Vec<ProjectId>,
}

/// The server's chain of projects; empty when switched off.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct Projects(Vec<Project>);

impl Projects {
    pub fn new(chain: Vec<Project>) -> Self {
        Self(chain)
    }

    pub fn load(setting: &ProjectsSetting) -> Result<Self, ConfigError> {
        match setting {
            ProjectsSetting::Off => Ok(Self::default()),
            ProjectsSetting::Default => Ok(Self::built_in()),
            ProjectsSetting::File(path) => std::fs::read_to_string(path)
                .map_err(|e| format!("cannot read the projects file: {e}"))
                .and_then(|text| Self::parse(&text))
                .map_err(|reason| ConfigError {
                    key: "OPENRADLR_PROJECTS",
                    value: path.display().to_string(),
                    reason,
                }),
        }
    }

    fn built_in() -> Self {
        let step = |id, km| Project { id, km };
        Self::new(vec![
            step(ProjectId::Windmills, 500.0),
            step(ProjectId::Lighthouse, 1500.0),
            step(ProjectId::Balloons, 3000.0),
        ])
    }

    fn parse(text: &str) -> Result<Self, String> {
        let projects: Vec<Project> = serde_json::from_str(text).map_err(|e| e.to_string())?;
        let mut seen = HashSet::new();
        for project in &projects {
            if !(project.km.is_finite() && project.km > 0.0) {
                return Err(format!("{:?} needs km above zero", project.id));
            }
            if !seen.insert(project.id) {
                return Err(format!("{:?} is there twice", project.id));
            }
        }
        Ok(Self(projects))
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }

    pub fn status(&self, total: Distance) -> ProjectStatus {
        let mut left_m = total.trainer_m + total.paddle_m;
        let mut status = ProjectStatus::default();
        for &Project { id, km } in &self.0 {
            let target_m = km * 1000.0;
            if status.active.is_some() {
                status.later.push(id);
            } else if left_m >= target_m {
                left_m -= target_m;
                status.finished.push(id);
            } else {
                status.active = Some(ActiveProject {
                    id,
                    ridden_m: left_m.floor(),
                    target_m,
                });
            }
        }
        status
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn km(trainer: f64, paddle: f64) -> Distance {
        Distance {
            trainer_m: trainer * 1000.0,
            paddle_m: paddle * 1000.0,
        }
    }

    fn chain() -> Projects {
        Projects::parse(r#"[{"id":"windmills","km":10},{"id":"lighthouse","km":20},{"id":"balloons","km":5}]"#).unwrap()
    }

    #[test]
    fn a_new_server_works_on_the_first_project() {
        let status = chain().status(km(0.0, 0.0));
        assert_eq!(status.finished, []);
        assert_eq!(status.active.unwrap().id, ProjectId::Windmills);
        assert_eq!(status.later, [ProjectId::Lighthouse, ProjectId::Balloons]);
    }

    #[test]
    fn trainer_and_phone_kilometres_go_into_one_pot() {
        assert_eq!(chain().status(km(4.0, 3.0)).active.unwrap().ridden_m, 7000.0);
    }

    #[test]
    fn the_next_project_starts_from_zero() {
        let status = chain().status(km(12.0, 0.0));
        assert_eq!(status.finished, [ProjectId::Windmills]);
        assert_eq!(
            status.active,
            Some(ActiveProject {
                id: ProjectId::Lighthouse,
                ridden_m: 2000.0,
                target_m: 20_000.0
            })
        );
    }

    #[test]
    fn a_finished_chain_has_no_active_project() {
        let status = chain().status(km(35.0, 0.0));
        assert_eq!((status.finished.len(), status.active), (3, None));
    }

    #[test]
    fn a_file_with_an_unknown_twice_named_or_empty_project_is_refused() {
        for text in [
            r#"[{"id":"volcano","km":10}]"#,
            r#"[{"id":"windmills","km":10},{"id":"windmills","km":10}]"#,
            r#"[{"id":"windmills","km":0}]"#,
            r#"[{"id":"windmills","miles":3}]"#,
        ] {
            assert!(Projects::parse(text).is_err(), "{text}");
        }
    }
}
