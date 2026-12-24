use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BossEncounterSpec {
    pub boss_id: String,
    pub name: String,
    pub race_label: String,
    pub biome_id: String,
    pub role_summary: String,
    pub max_hp: u32,
    pub attack: u32,
    pub armor: u32,
    pub armor_phase2: u32,
    pub speed_tenths: u32,
    pub phase2_threshold_pct: u32,
    pub exp_reward: u32,
    pub abilities: Vec<String>,
}

pub struct SeededRng {
    state: u64,
}

impl SeededRng {
    pub fn new(seed: u64) -> Self {
        Self { state: seed }
    }

    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.state;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        z ^ (z >> 31)
    }

    pub fn next_range(&mut self, upper: u64) -> u64 {
        if upper == 0 {
            return 0;
        }
        self.next_u64() % upper
    }
}

fn scale_boss_stat(base: u32, difficulty: &str, player_level: u32) -> u32 {
    let diff_pct: u32 = match difficulty {
        "wanderer" => 85,
        "calamity" => 130,
        _ => 100,
    };
    let level_pct: u32 = 100 + player_level.saturating_sub(1) * 16;
    ((base * diff_pct / 100) * level_pct / 100).max(1)
}

pub fn boss_for_biome(biome_id: &str, difficulty: &str, player_level: u32) -> BossEncounterSpec {
    match biome_id {
        "biome_whispering_glade" => BossEncounterSpec {
            boss_id: "boss_reverie".to_string(),
            name: "Reverie the Illusive Dark Elf".to_string(),
            race_label: "Elf".to_string(),
            biome_id: "biome_whispering_glade".to_string(),
            role_summary: "High-evasion skirmisher with shadow-steps, decoys, and flanking strikes".to_string(),
            max_hp: scale_boss_stat(185, difficulty, player_level),
            attack: scale_boss_stat(18, difficulty, player_level),
            armor: scale_boss_stat(8, difficulty, player_level),
            armor_phase2: scale_boss_stat(8, difficulty, player_level),
            speed_tenths: 28,
            phase2_threshold_pct: 65,
            exp_reward: scale_boss_stat(180, difficulty, player_level),
            abilities: vec![
                "shadow_step".to_string(),
                "decoy_split".to_string(),
                "flank_strike".to_string(),
            ],
        },
        "biome_sunken_forge" => BossEncounterSpec {
            boss_id: "boss_heathestium".to_string(),
            name: "Heathestium the Corrupt Dwarven King".to_string(),
            race_label: "Dwarf".to_string(),
            biome_id: "biome_sunken_forge".to_string(),
            role_summary: "Armored bruiser with seismic shockwaves, armor-break phase, and molten eruptions".to_string(),
            max_hp: scale_boss_stat(240, difficulty, player_level),
            attack: scale_boss_stat(21, difficulty, player_level),
            armor: scale_boss_stat(16, difficulty, player_level),
            armor_phase2: scale_boss_stat(7, difficulty, player_level),
            speed_tenths: 18,
            phase2_threshold_pct: 55,
            exp_reward: scale_boss_stat(200, difficulty, player_level),
            abilities: vec![
                "shockwave_knockback".to_string(),
                "armor_break".to_string(),
                "molten_eruption".to_string(),
            ],
        },
        "biome_fetid_mire" => BossEncounterSpec {
            boss_id: "boss_glukezy".to_string(),
            name: "Glukezy the Ancient Goblin Shaman".to_string(),
            race_label: "Goblin".to_string(),
            biome_id: "biome_fetid_mire".to_string(),
            role_summary: "Spirit ritualist deploying buff/debuff totems, hex zones, and frenzy chants".to_string(),
            max_hp: scale_boss_stat(195, difficulty, player_level),
            attack: scale_boss_stat(17, difficulty, player_level),
            armor: scale_boss_stat(9, difficulty, player_level),
            armor_phase2: scale_boss_stat(9, difficulty, player_level),
            speed_tenths: 23,
            phase2_threshold_pct: 60,
            exp_reward: scale_boss_stat(190, difficulty, player_level),
            abilities: vec![
                "ritual_totem".to_string(),
                "hex_zone".to_string(),
                "frenzy_heal_chant".to_string(),
            ],
        },
        _ => BossEncounterSpec {
            boss_id: "boss_theodore".to_string(),
            name: "Theodore the Dark Mage".to_string(),
            race_label: "Human".to_string(),
            biome_id: "biome_ashen_citadel".to_string(),
            role_summary: "Arcane controller conjuring AoE void zones, summons, and stamina-draining curses".to_string(),
            max_hp: scale_boss_stat(210, difficulty, player_level),
            attack: scale_boss_stat(19, difficulty, player_level),
            armor: scale_boss_stat(10, difficulty, player_level),
            armor_phase2: scale_boss_stat(10, difficulty, player_level),
            speed_tenths: 21,
            phase2_threshold_pct: 60,
            exp_reward: scale_boss_stat(185, difficulty, player_level),
            abilities: vec![
                "void_aoe".to_string(),
                "summon_cultist".to_string(),
                "drain_curse".to_string(),
            ],
        },
    }
}

pub fn evaluate_boss_phase(spec: &BossEncounterSpec, current_hp: u32) -> (u8, u32) {
    let threshold_hp = (spec.max_hp * spec.phase2_threshold_pct) / 100;
    if current_hp <= threshold_hp {
        (2, spec.armor_phase2)
    } else {
        (1, spec.armor)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::combat::{resolve_dice_trigger, DiceRollRequest, DiceTriggerKind};
    use crate::world::generate_chunk;

    #[test]
    fn maps_all_four_sovereign_bosses_and_heathestium_armor_break() {
        let theodore = boss_for_biome("biome_ashen_citadel", "oathsworn", 1);
        let reverie = boss_for_biome("biome_whispering_glade", "oathsworn", 1);
        let heathestium = boss_for_biome("biome_sunken_forge", "oathsworn", 1);
        let glukezy = boss_for_biome("biome_fetid_mire", "oathsworn", 1);

        assert_eq!(theodore.boss_id, "boss_theodore");
        assert_eq!(reverie.boss_id, "boss_reverie");
        assert_eq!(heathestium.boss_id, "boss_heathestium");
        assert_eq!(glukezy.boss_id, "boss_glukezy");

        let (p1, arm1) = evaluate_boss_phase(&heathestium, heathestium.max_hp);
        let (p2, arm2) = evaluate_boss_phase(&heathestium, heathestium.max_hp / 2);
        assert_eq!(p1, 1);
        assert_eq!(p2, 2);
        assert!(arm2 < arm1);
    }

    #[test]
    fn seeded_rng_is_reproducible_across_world_dice_and_sequences() {
        let mut rng_a = SeededRng::new(2026_0042);
        let mut rng_b = SeededRng::new(2026_0042);
        let mut rng_c = SeededRng::new(2026_0043);

        let seq_a: Vec<u64> = (0..16).map(|_| rng_a.next_range(20)).collect();
        let seq_b: Vec<u64> = (0..16).map(|_| rng_b.next_range(20)).collect();
        let seq_c: Vec<u64> = (0..16).map(|_| rng_c.next_range(20)).collect();

        assert_eq!(seq_a, seq_b);
        assert_ne!(seq_a, seq_c);

        let chunk_a = generate_chunk(2026_0042, "biome_fetid_mire", -2, 0);
        let chunk_b = generate_chunk(2026_0042, "biome_fetid_mire", -2, 0);
        assert_eq!(chunk_a, chunk_b);

        let roll_a = resolve_dice_trigger(&DiceRollRequest {
            trigger: DiceTriggerKind::LastStand,
            seed: 2026_0042,
            modifier: 2,
            dc: 11,
        });
        let roll_b = resolve_dice_trigger(&DiceRollRequest {
            trigger: DiceTriggerKind::LastStand,
            seed: 2026_0042,
            modifier: 2,
            dc: 11,
        });
        assert_eq!(roll_a, roll_b);
    }
}
