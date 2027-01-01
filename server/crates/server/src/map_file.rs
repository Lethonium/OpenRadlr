//! Road network files (ADR 0010, #26): one per shared map, in `maps/` next
//! to the route files. Clients draw the map from it (terrain, every road,
//! the cafés) and get it unchanged at `/api/map`; the server reads its
//! places and roads, so riders can turn at junctions (#15).

use openradlr_sim::ferry::{EndSpec, FerrySpec};
use openradlr_sim::network::{EdgeSpec, Network, NodeSpec};
use openradlr_sim::route::Point;
use serde::Deserialize;
use std::collections::HashMap;
use std::path::Path;
use std::sync::Arc;

/// The parts of a network file the server reads; everything else is passed through.
#[derive(Debug, Deserialize)]
struct Outline {
    id: String,
    nodes: Vec<NodeFile>,
    edges: Vec<EdgeFile>,
    #[serde(default)]
    ferries: Vec<FerryFile>,
}

#[derive(Debug, Deserialize)]
struct FerryFile {
    id: String,
    name: String,
    ends: [EndFile; 2],
    /// `[x, y]` in metres.
    lines: [Vec<(f64, f64)>; 2],
}

#[derive(Debug, Deserialize)]
struct EndFile {
    place: String,
    onto: String,
    #[serde(default)]
    shared: f64,
    /// `[x, y, elevation]` in metres.
    pier: Vec<[f64; 3]>,
}

#[derive(Debug, Deserialize)]
struct NodeFile {
    id: String,
    x: f64,
    y: f64,
}

#[derive(Debug, Deserialize)]
struct EdgeFile {
    id: String,
    from: String,
    to: String,
    /// `[x, y, elevation]` in metres.
    points: Vec<[f64; 3]>,
}

/// A loaded map: its file as served and its roads for the simulation.
#[derive(Debug, Clone)]
struct MapEntry {
    json: Arc<str>,
    network: Arc<Network>,
}

/// Network files by map id.
#[derive(Debug, Default, Clone)]
pub struct Maps(HashMap<String, MapEntry>);

impl Maps {
    /// The map's file as served.
    pub fn get(&self, id: &str) -> Option<Arc<str>> {
        self.0.get(id).map(|entry| Arc::clone(&entry.json))
    }

    /// The map's roads.
    pub fn network(&self, id: &str) -> Option<Arc<Network>> {
        self.0.get(id).map(|entry| Arc::clone(&entry.network))
    }

    pub fn len(&self) -> usize {
        self.0.len()
    }

    pub fn is_empty(&self) -> bool {
        self.0.is_empty()
    }
}

fn points_of(points: &[[f64; 3]]) -> Vec<Point> {
    points.iter().map(|&[x, y, z]| Point::new(x, y, z)).collect()
}

/// Reads one network file: valid JSON with an id, places and roads between them.
fn parse(json: &str) -> Result<(String, Network), String> {
    let outline: Outline = serde_json::from_str(json).map_err(|e| format!("not a network file: {e}"))?;
    if outline.id.is_empty() || outline.nodes.is_empty() || outline.edges.is_empty() {
        return Err("a network needs an id, nodes and edges".to_owned());
    }
    let nodes: Vec<NodeSpec> = outline
        .nodes
        .into_iter()
        .map(|n| NodeSpec {
            id: n.id,
            x: n.x,
            y: n.y,
        })
        .collect();
    let edges = outline
        .edges
        .into_iter()
        .map(|e| EdgeSpec {
            id: e.id,
            from: e.from,
            to: e.to,
            points: points_of(&e.points),
        })
        .collect();
    let ferries = outline
        .ferries
        .into_iter()
        .map(|f| FerrySpec {
            id: f.id,
            name: f.name,
            ends: f.ends.map(|e| EndSpec {
                pier: points_of(&e.pier),
                place: e.place,
                onto: e.onto,
                shared: e.shared,
            }),
            lines: f.lines,
        })
        .collect();
    let network = Network::new(&nodes, edges)
        .and_then(|network| network.with_ferries(ferries))
        .map_err(|e| e.to_string())?;
    Ok((outline.id, network))
}

/// Loads every `*.json` in `dir` (a missing directory just means no maps).
/// Broken or duplicate files are skipped and reported as warnings.
pub fn load_maps(dir: &Path) -> (Maps, Vec<String>) {
    let mut maps = Maps::default();
    let mut warnings = Vec::new();
    let Ok(entries) = std::fs::read_dir(dir) else {
        return (maps, warnings);
    };
    let mut paths: Vec<_> = entries
        .filter_map(|entry| entry.ok().map(|e| e.path()))
        .filter(|path| path.extension().and_then(|e| e.to_str()) == Some("json"))
        .collect();
    paths.sort();
    for path in paths {
        let loaded = std::fs::read_to_string(&path)
            .map_err(|e| e.to_string())
            .and_then(|json| parse(&json).map(|(id, network)| (id, network, json)));
        match loaded {
            Ok((id, _, _)) if maps.0.contains_key(&id) => {
                warnings.push(format!("skipping {}: map id {id:?} is already used", path.display()));
            }
            Ok((id, network, json)) => {
                maps.0.insert(
                    id,
                    MapEntry {
                        json: Arc::from(json),
                        network: Arc::new(network),
                    },
                );
            }
            Err(error) => warnings.push(format!("skipping {}: {error}", path.display())),
        }
    }
    (maps, warnings)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;

    fn tiny(id: &str) -> String {
        format!(
            r#"{{"id":"{id}","extra":1,"nodes":[{{"id":"a","x":0,"y":0}},{{"id":"b","x":9,"y":0}}],
            "edges":[{{"id":"r","from":"a","to":"b","points":[[0,0,0],[9,0,0]]}}]}}"#
        )
    }

    #[test]
    fn parse_needs_an_id_nodes_and_edges() {
        let (id, network) = parse(&tiny("m")).unwrap();
        assert_eq!(id, "m");
        assert_eq!(network.edge_index("r"), Some(0));
        assert!(parse(r#"{"id":"m","nodes":[],"edges":[]}"#).is_err());
        assert!(
            parse(&tiny("m").replace(r#""to":"b""#, r#""to":"z""#)).is_err(),
            "unknown place"
        );
        assert!(parse(r#"{"nodes":[],"edges":[]}"#).is_err());
        assert!(parse("garbage").is_err());
    }

    #[test]
    fn a_ferry_is_read_with_its_piers_and_lines() {
        let json = tiny("m").replacen(
            '{',
            r#"{"ferries":[{"id":"f","name":"F","ends":[
                {"place":"a","onto":"r","pier":[[0,0,0],[0,30,0]]},{"place":"b","onto":"r","pier":[[9,0,0],[9,40,0]]}],
                "lines":[[[0,31],[9,41]],[[9,41],[0,31]]]}],"#,
            1,
        );
        let (_, network) = parse(&json).unwrap();
        assert_eq!(network.ferries().len(), 1);
        assert_eq!(network.edge(network.edge_index("f:b").unwrap()).length(), 40.0);
        assert!(parse(&json.replace(r#""place":"b""#, r#""place":"z""#)).is_err());
    }

    #[test]
    fn a_map_without_ferries_still_loads() {
        let (_, network) = parse(&tiny("m")).unwrap();
        assert!(network.ferries().is_empty());
    }

    #[test]
    fn load_maps_keeps_good_files_and_skips_the_rest() {
        let dir = std::env::temp_dir().join(format!("openradlr-maps-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a.json"), tiny("valley")).unwrap();
        std::fs::write(dir.join("b.json"), tiny("valley")).unwrap();
        std::fs::write(dir.join("c.json"), "{").unwrap();
        std::fs::write(dir.join("notes.txt"), "ignored").unwrap();
        let (maps, warnings) = load_maps(&dir);
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(maps.len(), 1);
        assert!(maps.get("valley").unwrap().contains("\"valley\""));
        assert_eq!(warnings.len(), 2, "{warnings:?}");
    }

    #[test]
    fn a_missing_directory_means_no_maps() {
        let (maps, warnings) = load_maps(Path::new("/nonexistent/openradlr/maps"));
        assert!(maps.is_empty());
        assert!(warnings.is_empty());
    }

    #[test]
    fn the_bundled_network_loads() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../routes/maps");
        let (maps, warnings) = load_maps(&dir);
        assert!(warnings.is_empty(), "{warnings:?}");
        assert!(maps.get("valley").is_some());
        assert!(maps.network("valley").unwrap().edge_index("valley-east").is_some());
    }

    #[test]
    fn the_bay_island_map_loads_with_all_its_routes() {
        let routes = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../routes");
        let (maps, warnings) = load_maps(&routes.join("maps"));
        assert!(warnings.is_empty(), "{warnings:?}");
        let network = maps.network("bay-island").expect("routes/maps/bay-island.json");
        assert_eq!(network.ferries()[0].id(), "beach-ferry");
        for pier in ["beach-ferry:bay-jetty", "beach-ferry:beach-harbour"] {
            assert!(network.edge_index(pier).is_some(), "{pier}");
        }
        for name in [
            "bay.json",
            "the-climb.json",
            "over-the-bridge.json",
            "forest-round.json",
            "beach-round.json",
            "island-hopping.json",
        ] {
            let file = crate::route_file::RouteFile::load(&routes.join(name)).unwrap();
            assert_eq!(file.map.as_ref().unwrap().id, "bay-island");
            assert!(!file.walk.is_empty(), "{name}");
            for step in &file.walk {
                let index = network.edge_index(&step.edge).expect("a road of the map");
                assert!(
                    (network.edge(index).length() - step.length).abs() < 1.0,
                    "{name}: {}",
                    step.edge
                );
            }
            let route = file.to_route().unwrap();
            assert!(route.edge_at(route.length() - 1.0).is_some(), "{name}");
        }
    }

    /// The Bay Islands with all their routes and bots that roam.
    pub(crate) fn bay_islands(target_riders: usize) -> openradlr_sim::World {
        let routes = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../routes");
        let (maps, _) = load_maps(&routes.join("maps"));
        let network = maps.network("bay-island").unwrap();
        let on_it = [
            "bay",
            "the-climb",
            "over-the-bridge",
            "forest-round",
            "beach-round",
            "island-hopping",
            "grand-tour",
        ]
        .map(|id| {
            crate::route_file::RouteFile::load(&routes.join(format!("{id}.json")))
                .unwrap()
                .to_route()
                .unwrap()
        });
        openradlr_sim::World::with_network(
            on_it.to_vec(),
            Some((*network).clone()),
            openradlr_sim::SimConfig {
                target_riders,
                bots_roam: true,
                ..Default::default()
            },
            Box::new(openradlr_sim::rng::SplitMix64::new(7)),
        )
    }

    #[test]
    fn bots_find_a_way_on_from_every_road_of_the_bay_islands() {
        let routes = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../routes");
        let (maps, _) = load_maps(&routes.join("maps"));
        let network = maps.network("bay-island").unwrap();
        let world = bay_islands(0);
        let ridden = world.ridden_roads().unwrap();
        assert!(
            (48_000.0..50_500.0).contains(&ridden.length_m()),
            "{}",
            ridden.length_m()
        );
        for &(road, _) in ridden.roads() {
            assert!(
                !ridden.ways_on(road).is_empty(),
                "{} {}",
                network.edge(road.0).id(),
                road.1
            );
        }
        // All but the ferry's piers, which bots leave alone.
        for index in (0..network.len() as u32).filter(|&i| network.pier(i).is_none()) {
            assert!(
                ridden.roads().iter().any(|(road, _)| road.0 == index),
                "{}",
                network.edge(index).id()
            );
        }
    }

    /// Half an hour with the default number of bots, after ten minutes to settle.
    #[test]
    fn every_road_of_the_bay_islands_stays_busy() {
        const STEP_S: f64 = 0.5;
        let mut world = bay_islands(12);
        for _ in 0..(600.0 / STEP_S) as usize {
            world.tick(STEP_S);
        }
        let roads = world.ridden_roads().unwrap().roads().to_vec();
        let routes = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../routes");
        let (maps, _) = load_maps(&routes.join("maps"));
        let network = maps.network("bay-island").unwrap();
        let mut met = vec![0usize; roads.len()];
        let samples = 30;
        for _ in 0..samples {
            for _ in 0..(60.0 / STEP_S) as usize {
                world.tick(STEP_S);
            }
            assert_eq!(world.bot_count(), 74);
            for rider in world.riders() {
                let road = world.road_of(rider).unwrap();
                let key = (network.edge_index(road.edge).unwrap(), road.dir);
                met[roads.iter().position(|r| r.0 == key).expect("a ridden road")] += 1;
            }
        }
        for ((key, length), met) in roads.iter().zip(met) {
            let per_km = met as f64 / samples as f64 / (length / 1000.0);
            assert!(
                *length < 300.0 || per_km > 0.1,
                "{} {}: {per_km} a km",
                network.edge(key.0).id(),
                key.1
            );
        }
    }

    /// Nobody else's bots ride the Grand Tour, as they can't take its ferry.
    #[test]
    fn bots_keep_a_rider_of_the_grand_tour_company() {
        let mut world = bay_islands(12);
        let tour = world.route_index("grand-tour").unwrap();
        let me = world.join_human_on(tour, "Me", 75.0).unwrap();
        let mut counts = Vec::new();
        for second in 0..720 {
            for _ in 0..2 {
                world.set_telemetry(me, 180.0, None).unwrap();
                world.tick(0.5);
            }
            if second % 60 == 59 {
                let rider = world.rider(me).unwrap();
                let (line, at) = (world.route(tour), rider.position);
                let near = |place: f64| line.forward_gap(at, place) <= 1500.0 || line.forward_gap(place, at) <= 400.0;
                let bots = world.riders().filter(|r| r.is_bot());
                let places = bots.filter_map(|bot| world.place_on(tour, at, bot));
                counts.push(places.filter(|&place| near(place)).count());
            }
        }
        assert!(counts.iter().all(|&n| n >= 5), "{counts:?}");
        assert_eq!(world.bot_count(), 74);
    }

    /// One route may cut a corner of a road the other rides to its end.
    #[test]
    fn a_bot_seen_on_my_route_is_where_it_really_is() {
        let world = bay_islands(200);
        let (mut seen, mut on_the_cut_road) = (0, 0);
        for route in 0..world.routes().len() {
            for bot in world.riders() {
                let Some(place) = world.place_on(route, 0.0, bot).filter(|_| route != bot.route) else {
                    continue;
                };
                let (x, y) = world.route(route).position_at(place);
                let (bx, by) = world.rider_xy(bot);
                let road = world.road_of(bot).unwrap();
                let off = (x - bx).hypot(y - by);
                assert!(
                    off < 5.0,
                    "{} {} on {}: {off:.1} m off",
                    road.edge,
                    road.dir,
                    world.route(route).id()
                );
                seen += 1;
                on_the_cut_road += usize::from((road.edge, road.dir) == ("forest-head", 1));
            }
        }
        assert!(seen > 100 && on_the_cut_road > 3, "{seen} {on_the_cut_road}");
    }

    #[test]
    fn bots_leave_out_the_turn_where_two_lines_lie_far_apart() {
        let routes = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../routes");
        let (maps, _) = load_maps(&routes.join("maps"));
        let network = maps.network("bay-island").unwrap();
        let world = bay_islands(0);
        let gorge = (network.edge_index("forest-gorge").unwrap(), -1);
        let north = (network.edge_index("forest-north").unwrap(), -1);
        assert!(!world.ridden_roads().unwrap().ways_on(gorge).contains(&north));
    }
}
