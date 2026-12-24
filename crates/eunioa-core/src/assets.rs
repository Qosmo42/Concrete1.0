use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

pub const RAW_MANIFEST_JSON: &str = include_str!("../../../assets/manifest.json");

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AssetCategory {
    Race,
    Class,
    Boss,
    Enemy,
    Companion,
    Biome,
    Hazard,
    Poi,
    Ui,
    Dice,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnimationSpec {
    pub row: u16,
    pub frames: u16,
    pub fps: u16,
    pub r#loop: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaceholderSpec {
    pub glyph: String,
    pub bg: String,
    pub border: String,
    pub fg: String,
    pub shape: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetEntry {
    pub id: String,
    pub category: AssetCategory,
    pub label: String,
    pub path: String,
    pub frame_width: u16,
    pub frame_height: u16,
    pub columns: u16,
    pub rows: u16,
    pub animations: BTreeMap<String, AnimationSpec>,
    pub placeholder: PlaceholderSpec,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetManifest {
    pub version: String,
    pub tile_size: u16,
    pub entries: Vec<AssetEntry>,
}

impl AssetManifest {
    pub fn load_embedded() -> Result<Self, serde_json::Error> {
        serde_json::from_str(RAW_MANIFEST_JSON)
    }

    pub fn get(&self, id: &str) -> Option<&AssetEntry> {
        self.entries.iter().find(|entry| entry.id == id)
    }

    pub fn by_category(&self, category: AssetCategory) -> Vec<&AssetEntry> {
        self.entries
            .iter()
            .filter(|entry| entry.category == category)
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn manifest_parses_with_unique_ids_and_paths() {
        let manifest = AssetManifest::load_embedded().expect("manifest json must parse");
        assert_eq!(manifest.tile_size, 32);
        assert!(!manifest.entries.is_empty());

        let mut ids = HashSet::new();
        let mut paths = HashSet::new();
        for entry in &manifest.entries {
            assert!(ids.insert(entry.id.as_str()), "duplicate id: {}", entry.id);
            assert!(
                paths.insert(entry.path.as_str()),
                "duplicate path: {}",
                entry.path
            );
            assert!(entry.path.starts_with("assets/"));
            assert!(entry.path.ends_with(".png"));
            assert!(entry.frame_width > 0 && entry.frame_height > 0);
            assert!(entry.columns > 0 && entry.rows > 0);
        }
    }

    #[test]
    fn manifest_contains_required_races_bosses_and_dice() {
        let manifest = AssetManifest::load_embedded().expect("manifest json must parse");

        for race_id in ["race_human", "race_elf", "race_dwarf", "race_goblin"] {
            assert!(manifest.get(race_id).is_some(), "missing {race_id}");
        }
        for boss_id in [
            "boss_theodore",
            "boss_reverie",
            "boss_heathestium",
            "boss_glukezy",
        ] {
            assert!(manifest.get(boss_id).is_some(), "missing {boss_id}");
        }
        for dice_id in ["dice_d20", "dice_d12", "dice_d8", "dice_d6"] {
            assert!(manifest.get(dice_id).is_some(), "missing {dice_id}");
        }

        assert_eq!(manifest.by_category(AssetCategory::Race).len(), 4);
        assert_eq!(manifest.by_category(AssetCategory::Boss).len(), 4);
        assert_eq!(manifest.by_category(AssetCategory::Dice).len(), 4);
        assert_eq!(manifest.by_category(AssetCategory::Class).len(), 5);
    }
}
