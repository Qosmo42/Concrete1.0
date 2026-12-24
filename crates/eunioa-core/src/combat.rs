use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DiceTriggerKind {
    TrueCrit,
    CompanionContract,
    FateBreach,
    RelicAwakening,
    CursedBargain,
    LastStand,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScaledEnemySpec {
    pub asset_id: String,
    pub label: String,
    pub max_hp: u32,
    pub attack: u32,
    pub armor: u32,
    pub speed_tenths: u32,
    pub aggro_range_tenths: u32,
    pub exp_reward: u32,
    pub is_elite: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiceRollRequest {
    pub trigger: DiceTriggerKind,
    pub seed: u64,
    pub modifier: i32,
    pub dc: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiceRollOutcome {
    pub trigger: DiceTriggerKind,
    pub die_asset_id: String,
    pub die_sides: u32,
    pub raw_roll: u32,
    pub bonus_die_sides: Option<u32>,
    pub bonus_roll: Option<u32>,
    pub modifier: i32,
    pub total: i32,
    pub dc: u32,
    pub success: bool,
    pub tier: String,
    pub multiplier_pct: u32,
    pub effect_code: String,
    pub summary: String,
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

    fn roll_die(&mut self, sides: u32) -> u32 {
        ((self.next_u64() % u64::from(sides)) as u32) + 1
    }
}

pub fn calculate_deterministic_damage(
    attack: u32,
    target_armor: u32,
    armor_pierce: u32,
    guarding: bool,
) -> u32 {
    let effective_armor = target_armor.saturating_sub(armor_pierce);
    let base = attack.saturating_sub(effective_armor / 2).max(2);
    if guarding {
        (base / 2).max(1)
    } else {
        base
    }
}

pub fn exp_for_next_level(level: u32) -> u32 {
    level.max(1) * 100
}

pub fn generate_scaled_enemy(
    seed: u64,
    biome_id: &str,
    difficulty: &str,
    player_level: u32,
    spawn_index: u32,
) -> ScaledEnemySpec {
    let mut rng = SplitMix64::new(
        seed ^ u64::from(spawn_index).wrapping_mul(0x517c_c1b7_2722_0a95) ^ 0x4f1b_bcd1_2390_0001,
    );

    let pick_second = (rng.next_u64() % 100) < 42;
    let (asset_id, label, base_hp, base_atk, base_arm, speed_tenths, aggro_tenths, is_elite) =
        match biome_id {
            "biome_ashen_citadel" => {
                if pick_second {
                    ("enemy_hollow_sentinel", "Hollow Sentinel", 64, 13, 8, 17, 52, false)
                } else {
                    ("enemy_ash_cultist", "Ash Cultist", 48, 12, 4, 20, 58, false)
                }
            }
            "biome_whispering_glade" => {
                if pick_second {
                    ("enemy_dusk_archer", "Dusk Archer", 46, 13, 4, 21, 64, false)
                } else {
                    ("enemy_veil_stalker", "Veil Stalker", 52, 14, 5, 23, 56, false)
                }
            }
            "biome_sunken_forge" => {
                if pick_second {
                    ("enemy_forge_golem", "Forge Golem", 88, 16, 10, 15, 48, true)
                } else {
                    ("enemy_iron_husk", "Iron Husk", 58, 13, 7, 18, 50, false)
                }
            }
            "biome_fetid_mire" => {
                if pick_second {
                    ("enemy_hex_totem_bearer", "Hex Totem Bearer", 54, 12, 5, 19, 58, false)
                } else {
                    ("enemy_bog_raider", "Bog Raider", 46, 13, 4, 22, 54, false)
                }
            }
            _ => ("enemy_ash_cultist", "Ash Cultist", 48, 12, 4, 20, 55, false),
        };

    let diff_pct: u32 = match difficulty {
        "wanderer" => 85,
        "calamity" => 125,
        _ => 100,
    };
    let level_pct: u32 = 100 + player_level.saturating_sub(1) * 18;

    let scale = |val: u32| -> u32 { ((val * diff_pct / 100) * level_pct / 100).max(1) };
    let exp_base = if is_elite { 65 } else { 35 };

    ScaledEnemySpec {
        asset_id: asset_id.to_string(),
        label: label.to_string(),
        max_hp: scale(base_hp),
        attack: scale(base_atk),
        armor: scale(base_arm),
        speed_tenths,
        aggro_range_tenths: aggro_tenths,
        exp_reward: scale(exp_base),
        is_elite,
    }
}

pub fn resolve_dice_trigger(req: &DiceRollRequest) -> DiceRollOutcome {
    let mut rng = SplitMix64::new(req.seed ^ 0xd1ce_5eed_a110_c47e);

    match req.trigger {
        DiceTriggerKind::TrueCrit => {
            let raw = rng.roll_die(12);
            let total = (raw as i32) + req.modifier;
            let (tier, mult, effect, summary) = if raw == 12 || total >= 14 {
                (
                    "critical_success",
                    240,
                    "sunder_stagger",
                    format!("True Crit d12({raw}) + {} = {total}: Devastating 2.4x strike + Armor Sunder!", req.modifier),
                )
            } else if total >= 8 {
                (
                    "success",
                    185,
                    "stamina_surge",
                    format!("True Crit d12({raw}) + {} = {total}: Clean 1.85x strike + 12 Stamina Surge.", req.modifier),
                )
            } else {
                (
                    "partial",
                    150,
                    "exposed_bleed",
                    format!("True Crit d12({raw}) + {} = {total}: Focused 1.5x flanking blow.", req.modifier),
                )
            };
            DiceRollOutcome {
                trigger: req.trigger,
                die_asset_id: "dice_d12".to_string(),
                die_sides: 12,
                raw_roll: raw,
                bonus_die_sides: None,
                bonus_roll: None,
                modifier: req.modifier,
                total,
                dc: req.dc,
                success: true,
                tier: tier.to_string(),
                multiplier_pct: mult,
                effect_code: effect.to_string(),
                summary,
            }
        }
        DiceTriggerKind::CompanionContract => {
            let raw = rng.roll_die(20);
            let total = (raw as i32) + req.modifier;
            let dc = req.dc.max(1);
            let success = raw == 20 || (raw != 1 && total >= dc as i32);
            let (tier, effect, summary) = if raw == 20 {
                (
                    "critical_success",
                    "contract_empowered",
                    format!("Companion Contract Nat 20! Bound with +25% companion vigor (total {total} vs DC {dc})."),
                )
            } else if success {
                (
                    "success",
                    "contract_bound",
                    format!("Companion Contract d20({raw}) + {} = {total} vs DC {dc}: Pact sealed!", req.modifier),
                )
            } else {
                (
                    "failure",
                    "contract_declined",
                    format!("Companion Contract d20({raw}) + {} = {total} vs DC {dc}: The wanderer declined the pact.", req.modifier),
                )
            };
            DiceRollOutcome {
                trigger: req.trigger,
                die_asset_id: "dice_d20".to_string(),
                die_sides: 20,
                raw_roll: raw,
                bonus_die_sides: None,
                bonus_roll: None,
                modifier: req.modifier,
                total,
                dc,
                success,
                tier: tier.to_string(),
                multiplier_pct: if raw == 20 { 125 } else { 100 },
                effect_code: effect.to_string(),
                summary,
            }
        }
        DiceTriggerKind::FateBreach => {
            let raw = rng.roll_die(20);
            let bonus = rng.roll_die(6);
            let total = (raw as i32) + req.modifier;
            let dc = req.dc.max(1);
            let success = raw == 20 || (raw != 1 && total >= dc as i32);
            let (tier, effect, summary) = if success {
                (
                    if raw == 20 { "critical_success" } else { "success" },
                    "hazard_override_boon",
                    format!(
                        "Fate Breach d20({raw}) + {} = {total} vs DC {dc} & d6({bonus}): Nearby hazards dispelled (+{} EXP & ward).",
                        req.modifier,
                        bonus * 12
                    ),
                )
            } else {
                (
                    "failure",
                    "fate_backlash",
                    format!(
                        "Fate Breach d20({raw}) + {} = {total} vs DC {dc} & d6({bonus}): Fate snapped back (-{} HP).",
                        req.modifier,
                        bonus * 2
                    ),
                )
            };
            DiceRollOutcome {
                trigger: req.trigger,
                die_asset_id: "dice_d20".to_string(),
                die_sides: 20,
                raw_roll: raw,
                bonus_die_sides: Some(6),
                bonus_roll: Some(bonus),
                modifier: req.modifier,
                total,
                dc,
                success,
                tier: tier.to_string(),
                multiplier_pct: 100,
                effect_code: effect.to_string(),
                summary,
            }
        }
        DiceTriggerKind::RelicAwakening => {
            let raw = rng.roll_die(8);
            let total = (raw as i32) + req.modifier;
            let (tier, effect, summary) = match raw {
                7..=8 => (
                    "critical_success",
                    "relic_might",
                    format!("Relic Awakening d8({raw}): Ancient edge awakened (+3 Attack, +40 EXP)."),
                ),
                4..=6 => (
                    "success",
                    "relic_ward",
                    format!("Relic Awakening d8({raw}): Runic plating awakened (+2 Armor, +10 Max HP)."),
                ),
                _ => (
                    "partial",
                    "relic_focus",
                    format!("Relic Awakening d8({raw}): Echo shard awakened (+2 Crit Setup, +25 EXP)."),
                ),
            };
            DiceRollOutcome {
                trigger: req.trigger,
                die_asset_id: "dice_d8".to_string(),
                die_sides: 8,
                raw_roll: raw,
                bonus_die_sides: None,
                bonus_roll: None,
                modifier: req.modifier,
                total,
                dc: req.dc,
                success: true,
                tier: tier.to_string(),
                multiplier_pct: 100,
                effect_code: effect.to_string(),
                summary,
            }
        }
        DiceTriggerKind::CursedBargain => {
            let raw = rng.roll_die(8);
            let total = (raw as i32) + req.modifier;
            let success = raw >= 4;
            let (tier, effect, summary) = if success {
                (
                    "success",
                    "bargain_power",
                    format!("Cursed Bargain d8({raw}): Blood pact accepted (+5 Attack, -15 HP)."),
                )
            } else {
                (
                    "failure",
                    "bargain_tax",
                    format!("Cursed Bargain d8({raw}): Heavy toll demanded (+2 Attack, -22 HP)."),
                )
            };
            DiceRollOutcome {
                trigger: req.trigger,
                die_asset_id: "dice_d8".to_string(),
                die_sides: 8,
                raw_roll: raw,
                bonus_die_sides: None,
                bonus_roll: None,
                modifier: req.modifier,
                total,
                dc: req.dc,
                success,
                tier: tier.to_string(),
                multiplier_pct: 100,
                effect_code: effect.to_string(),
                summary,
            }
        }
        DiceTriggerKind::LastStand => {
            let raw = rng.roll_die(20);
            let total = (raw as i32) + req.modifier;
            let dc = req.dc.max(1);
            let success = raw == 20 || (raw != 1 && total >= dc as i32);
            let (tier, effect, summary) = if raw == 20 {
                (
                    "critical_success",
                    "defy_death_surge",
                    format!("Last Stand Nat 20! Defied Death's Door at 40% HP with full Stamina!"),
                )
            } else if success {
                (
                    "success",
                    "defy_death",
                    format!("Last Stand d20({raw}) + {} = {total} vs DC {dc}: Clung to life at 25% HP!", req.modifier),
                )
            } else {
                (
                    "failure",
                    "deaths_door_fallen",
                    format!("Last Stand d20({raw}) + {} = {total} vs DC {dc}: Succumbed at Death's Door.", req.modifier),
                )
            };
            DiceRollOutcome {
                trigger: req.trigger,
                die_asset_id: "dice_d20".to_string(),
                die_sides: 20,
                raw_roll: raw,
                bonus_die_sides: None,
                bonus_roll: None,
                modifier: req.modifier,
                total,
                dc,
                success,
                tier: tier.to_string(),
                multiplier_pct: 100,
                effect_code: effect.to_string(),
                summary,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deterministic_damage_obeys_armor_pierce_and_guard() {
        assert_eq!(calculate_deterministic_damage(20, 10, 0, false), 15);
        assert_eq!(calculate_deterministic_damage(20, 10, 6, false), 18);
        assert_eq!(calculate_deterministic_damage(20, 10, 0, true), 7);
        assert_eq!(calculate_deterministic_damage(4, 30, 0, false), 2);
        assert_eq!(calculate_deterministic_damage(4, 30, 0, true), 1);
    }

    #[test]
    fn enemy_scaling_increases_with_difficulty_and_player_level() {
        let low = generate_scaled_enemy(101, "biome_sunken_forge", "wanderer", 1, 0);
        let mid = generate_scaled_enemy(101, "biome_sunken_forge", "oathsworn", 1, 0);
        let high = generate_scaled_enemy(101, "biome_sunken_forge", "calamity", 4, 0);

        assert_eq!(low.asset_id, mid.asset_id);
        assert!(mid.max_hp > low.max_hp);
        assert!(high.max_hp > mid.max_hp);
        assert!(high.attack > mid.attack);
        assert!(high.exp_reward > mid.exp_reward);
    }

    #[test]
    fn all_five_dice_triggers_roll_within_valid_bounds_deterministically() {
        let cases = [
            (DiceTriggerKind::TrueCrit, "dice_d12", 12, None),
            (DiceTriggerKind::CompanionContract, "dice_d20", 20, None),
            (DiceTriggerKind::FateBreach, "dice_d20", 20, Some(6)),
            (DiceTriggerKind::RelicAwakening, "dice_d8", 8, None),
            (DiceTriggerKind::CursedBargain, "dice_d8", 8, None),
            (DiceTriggerKind::LastStand, "dice_d20", 20, None),
        ];

        for (trigger, expected_asset, sides, bonus_sides) in cases {
            let req = DiceRollRequest {
                trigger,
                seed: 987_654,
                modifier: 3,
                dc: 12,
            };
            let first = resolve_dice_trigger(&req);
            let second = resolve_dice_trigger(&req);
            assert_eq!(first, second);
            assert_eq!(first.die_asset_id, expected_asset);
            assert_eq!(first.die_sides, sides);
            assert!((1..=sides).contains(&first.raw_roll));
            assert_eq!(first.bonus_die_sides, bonus_sides);
            if let Some(bs) = bonus_sides {
                let br = first.bonus_roll.expect("bonus roll present");
                assert!((1..=bs).contains(&br));
            }
        }
    }
}
