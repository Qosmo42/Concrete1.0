pub mod assets;
pub mod auth;
pub mod bosses;
pub mod campaign;
pub mod combat;
pub mod roster;
pub mod world;

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineInfo {
    pub name: String,
    pub version: String,
    pub tile_size: u16,
    pub asset_count: usize,
}

pub fn engine_info() -> EngineInfo {
    let manifest = assets::AssetManifest::load_embedded().expect("embedded manifest must be valid");
    EngineInfo {
        name: "Eunioa".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        tile_size: manifest.tile_size,
        asset_count: manifest.entries.len(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn engine_info_reports_valid_metadata() {
        let info = engine_info();
        assert_eq!(info.name, "Eunioa");
        assert_eq!(info.tile_size, 32);
        assert!(info.asset_count >= 40);
    }
}
