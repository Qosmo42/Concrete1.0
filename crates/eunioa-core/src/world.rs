use serde::{Deserialize, Serialize};

pub const CHUNK_SIZE: usize = 16;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TileKind {
    Floor,
    Path,
    Wall,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HazardPlacement {
    pub id: String,
    pub asset_id: String,
    pub local_x: u8,
    pub local_y: u8,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PoiPlacement {
    pub id: String,
    pub asset_id: String,
    pub kind: String,
    pub local_x: u8,
    pub local_y: u8,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldChunk {
    pub cx: i32,
    pub cy: i32,
    pub biome_id: String,
    pub size: usize,
    pub tiles: Vec<TileKind>,
    pub hazards: Vec<HazardPlacement>,
    pub pois: Vec<PoiPlacement>,
}

struct SplitMix64 {
    state: u64,
}

impl SplitMix64 {
    fn new(seed: u64) -> Self {
        Self { state: seed }
    }

    fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }

    fn next_range(&mut self, upper: u64) -> u64 {
        if upper == 0 {
            return 0;
        }
        self.next_u64() % upper
    }
}

fn chunk_seed(world_seed: u64, cx: i32, cy: i32) -> u64 {
    let ux = (cx as i64) as u64;
    let uy = (cy as i64) as u64;
    world_seed
        ^ ux.wrapping_mul(0x517c_c1b7_2722_0a95)
        ^ uy.wrapping_mul(0x94d0_49bb_1331_11eb)
        ^ 0xa24b_aed4_963e_e407
}

const BIOME_RING: [&str; 4] = [
    "biome_ashen_citadel",
    "biome_whispering_glade",
    "biome_sunken_forge",
    "biome_fetid_mire",
];

pub fn biome_for_chunk(world_seed: u64, starting_biome: &str, cx: i32, cy: i32) -> &'static str {
    let start_idx = BIOME_RING
        .iter()
        .position(|&b| b == starting_biome)
        .unwrap_or(0);

    if cx == 0 && cy == 0 {
        return BIOME_RING[start_idx];
    }

    let quadrant = match (cx >= 0, cy >= 0) {
        (true, false) => 0usize,
        (true, true) => 1usize,
        (false, true) => 2usize,
        (false, false) => 3usize,
    };
    let mut rng = SplitMix64::new(world_seed ^ 0x71d6_7fff_eda6_0000);
    let offset = (rng.next_u64() as usize) % 4;
    let dist = cx.abs().max(cy.abs());
    if dist <= 1 {
        return BIOME_RING[start_idx];
    }
    BIOME_RING[(start_idx + quadrant + offset) % 4]
}

fn biome_hazard(biome_id: &str) -> (&'static str, &'static str) {
    match biome_id {
        "biome_ashen_citadel" => ("hazard_void_sigil", "Void Drain Sigil"),
        "biome_whispering_glade" => ("hazard_briar_snare", "Shadow Briar Snare"),
        "biome_sunken_forge" => ("hazard_molten_fissure", "Molten Fissure"),
        "biome_fetid_mire" => ("hazard_hex_miasma", "Hex Miasma Pool"),
        _ => ("hazard_spike_trap", "Ruin Spike Trap"),
    }
}

fn biome_boss_gate_label(biome_id: &str) -> &'static str {
    match biome_id {
        "biome_ashen_citadel" => "Sanctum Gate: Theodore the Dark Mage",
        "biome_whispering_glade" => "Sanctum Gate: Reverie the Illusive Dark Elf",
        "biome_sunken_forge" => "Sanctum Gate: Heathestium the Corrupt Dwarven King",
        "biome_fetid_mire" => "Sanctum Gate: Glukezy the Ancient Goblin Shaman",
        _ => "Sealed Boss Sanctum Gate",
    }
}

pub fn generate_chunk(world_seed: u64, starting_biome: &str, cx: i32, cy: i32) -> WorldChunk {
    let biome_id = biome_for_chunk(world_seed, starting_biome, cx, cy);
    let mut rng = SplitMix64::new(chunk_seed(world_seed, cx, cy));
    let mut tiles = vec![TileKind::Floor; CHUNK_SIZE * CHUNK_SIZE];

    for y in 0..CHUNK_SIZE {
        for x in 0..CHUNK_SIZE {
            let idx = y * CHUNK_SIZE + x;
            let on_corridor = x == 7 || x == 8 || y == 7 || y == 8;
            if on_corridor {
                tiles[idx] = TileKind::Path;
                continue;
            }

            let is_origin_clearing =
                cx == 0 && cy == 0 && (4..=11).contains(&x) && (4..=11).contains(&y);
            if is_origin_clearing {
                tiles[idx] = TileKind::Floor;
                continue;
            }

            let is_border = x == 0 || y == 0 || x == CHUNK_SIZE - 1 || y == CHUNK_SIZE - 1;
            let roll = rng.next_range(100);
            if (is_border && roll < 38) || (!is_border && roll < 14) {
                tiles[idx] = TileKind::Wall;
            }
        }
    }

    let mut hazards = Vec::new();
    let mut pois = Vec::new();

    if cx == 0 && cy == 0 {
        pois.push(PoiPlacement {
            id: "poi_0_0_campfire".to_string(),
            asset_id: "poi_campfire".to_string(),
            kind: "campfire".to_string(),
            local_x: 8,
            local_y: 6,
            label: "Wayfarer Campfire".to_string(),
        });
        pois.push(PoiPlacement {
            id: "poi_0_0_vitality".to_string(),
            asset_id: "poi_shrine_vitality".to_string(),
            kind: "shrine_vitality".to_string(),
            local_x: 5,
            local_y: 9,
            label: "Shrine of Vitality".to_string(),
        });
        let (haz_asset, haz_label) = biome_hazard(biome_id);
        hazards.push(HazardPlacement {
            id: "haz_0_0_edge".to_string(),
            asset_id: haz_asset.to_string(),
            local_x: 12,
            local_y: 4,
            label: haz_label.to_string(),
        });
        tiles[4 * CHUNK_SIZE + 12] = TileKind::Floor;
    } else {
        let hazard_count = 2 + (rng.next_range(3) as usize);
        let (primary_hazard, primary_label) = biome_hazard(biome_id);

        for h in 0..hazard_count {
            let hx = 2 + (rng.next_range(12) as usize);
            let hy = 2 + (rng.next_range(12) as usize);
            if (hx == 7 || hx == 8) && (hy == 7 || hy == 8) {
                continue;
            }
            if tiles[hy * CHUNK_SIZE + hx] == TileKind::Wall {
                tiles[hy * CHUNK_SIZE + hx] = TileKind::Floor;
            }
            let use_spike = rng.next_range(4) == 0;
            hazards.push(HazardPlacement {
                id: format!("haz_{cx}_{cy}_{h}"),
                asset_id: if use_spike {
                    "hazard_spike_trap".to_string()
                } else {
                    primary_hazard.to_string()
                },
                local_x: hx as u8,
                local_y: hy as u8,
                label: if use_spike {
                    "Ruin Spike Trap".to_string()
                } else {
                    primary_label.to_string()
                },
            });
        }

        let is_boss_sanctum = (cx.abs() == 2 && cy == 0) || (cx == 0 && cy.abs() == 2);
        if is_boss_sanctum {
            tiles[7 * CHUNK_SIZE + 7] = TileKind::Path;
            pois.push(PoiPlacement {
                id: format!("poi_{cx}_{cy}_boss_gate"),
                asset_id: "poi_boss_gate".to_string(),
                kind: "boss_gate".to_string(),
                local_x: 7,
                local_y: 7,
                label: biome_boss_gate_label(biome_id).to_string(),
            });
        } else {
            let px = if rng.next_range(2) == 0 { 4 } else { 11 };
            let py = if rng.next_range(2) == 0 { 4 } else { 11 };
            tiles[py * CHUNK_SIZE + px] = TileKind::Floor;
            let (asset_id, kind, label) = match rng.next_range(5) {
                0 => ("poi_shrine_vitality", "shrine_vitality", "Shrine of Vitality"),
                1 => ("poi_shrine_fate", "shrine_fate", "Shrine of Fate"),
                2 => ("poi_cursed_altar", "cursed_altar", "Cursed Bargain Altar"),
                3 => ("poi_relic_chest", "relic_chest", "Ancient Relic Cache"),
                _ => ("poi_campfire", "campfire", "Wayfarer Campfire"),
            };
            pois.push(PoiPlacement {
                id: format!("poi_{cx}_{cy}_{kind}"),
                asset_id: asset_id.to_string(),
                kind: kind.to_string(),
                local_x: px as u8,
                local_y: py as u8,
                label: label.to_string(),
            });
        }
    }

    WorldChunk {
        cx,
        cy,
        biome_id: biome_id.to_string(),
        size: CHUNK_SIZE,
        tiles,
        hazards,
        pois,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn generates_identical_chunks_for_same_seed_and_coordinates() {
        let a = generate_chunk(123_456, "biome_ashen_citadel", 1, -2);
        let b = generate_chunk(123_456, "biome_ashen_citadel", 1, -2);
        assert_eq!(a, b);
        assert_eq!(a.tiles.len(), CHUNK_SIZE * CHUNK_SIZE);

        let c = generate_chunk(999_999, "biome_ashen_citadel", 1, -2);
        assert_ne!(a.tiles, c.tiles);
    }

    #[test]
    fn keeps_origin_clearing_safe_with_campfire_and_corridors_passable() {
        let origin = generate_chunk(4242, "biome_sunken_forge", 0, 0);
        assert_eq!(origin.biome_id, "biome_sunken_forge");
        assert!(origin.pois.iter().any(|p| p.asset_id == "poi_campfire"));

        for i in 0..CHUNK_SIZE {
            assert_ne!(origin.tiles[7 * CHUNK_SIZE + i], TileKind::Wall);
            assert_ne!(origin.tiles[i * CHUNK_SIZE + 7], TileKind::Wall);
        }
    }

    #[test]
    fn outer_quadrants_span_all_four_interconnected_biomes_and_boss_gates() {
        let mut biomes = HashSet::new();
        for (cx, cy) in [(2, -2), (2, 2), (-2, 2), (-2, -2)] {
            let chunk = generate_chunk(777, "biome_ashen_citadel", cx, cy);
            biomes.insert(chunk.biome_id);
        }
        assert_eq!(biomes.len(), 4);

        let gate_chunk = generate_chunk(777, "biome_ashen_citadel", 2, 0);
        assert!(gate_chunk
            .pois
            .iter()
            .any(|p| p.asset_id == "poi_boss_gate"));
    }
}
