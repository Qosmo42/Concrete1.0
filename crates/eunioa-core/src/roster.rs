use crate::auth::AccountMilestones;
use serde::{Deserialize, Serialize};

pub const CUSTOM_CLASS_POINT_BUDGET: u16 = 10;
pub const CUSTOM_CLASS_MAX_PER_STAT: u16 = 5;

pub const ALLOWED_PRIMARY_SKILLS: [&str; 4] = [
    "stagger_cleave",
    "piercing_shot",
    "void_lance",
    "expose_vein",
];

pub const ALLOWED_TACTICAL_SKILLS: [&str; 4] = [
    "shield_guard",
    "evasive_step",
    "stasis_ward",
    "shadow_feint",
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum RosterError {
    UnknownRace,
    UnknownClass,
    CustomClassLocked,
    MissingCustomClassSpec,
    InvalidCustomClassName,
    InvalidStatBudget,
    StatAllocationExceeded,
    InvalidSkillSelection,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CharacterStats {
    pub max_hp: u32,
    pub hp: u32,
    pub max_stamina: u32,
    pub stamina: u32,
    pub armor: u32,
    pub attack: u32,
    pub agility: u32,
    pub perception: u32,
    pub crit_setup: u32,
    pub hazard_resist: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomClassSpec {
    pub name: String,
    pub vitality: u16,
    pub endurance: u16,
    pub guard: u16,
    pub might: u16,
    pub agility: u16,
    pub crit_setup: u16,
    pub primary_skill: String,
    pub tactical_skill: String,
}

pub fn is_custom_class_unlocked(milestones: &AccountMilestones) -> bool {
    milestones.custom_class_unlocked
        || milestones.dev_unlock_custom_class
        || !milestones.bosses_defeated.is_empty()
        || milestones.total_runs_completed >= 1
}

pub fn validate_custom_class(spec: &CustomClassSpec) -> Result<(), RosterError> {
    let trimmed = spec.name.trim();
    if trimmed.len() < 3 || trimmed.len() > 24 {
        return Err(RosterError::InvalidCustomClassName);
    }
    if !trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == ' ' || c == '-' || c == '_')
    {
        return Err(RosterError::InvalidCustomClassName);
    }

    let values = [
        spec.vitality,
        spec.endurance,
        spec.guard,
        spec.might,
        spec.agility,
        spec.crit_setup,
    ];
    if values.iter().any(|&v| v > CUSTOM_CLASS_MAX_PER_STAT) {
        return Err(RosterError::StatAllocationExceeded);
    }
    let total: u16 = values.iter().sum();
    if total != CUSTOM_CLASS_POINT_BUDGET {
        return Err(RosterError::InvalidStatBudget);
    }
    if !ALLOWED_PRIMARY_SKILLS.contains(&spec.primary_skill.as_str())
        || !ALLOWED_TACTICAL_SKILLS.contains(&spec.tactical_skill.as_str())
    {
        return Err(RosterError::InvalidSkillSelection);
    }
    Ok(())
}

pub fn compute_build_stats(
    race_id: &str,
    class_id: &str,
    custom: Option<&CustomClassSpec>,
) -> Result<CharacterStats, RosterError> {
    let mut stats = CharacterStats {
        max_hp: 100,
        hp: 100,
        max_stamina: 80,
        stamina: 80,
        armor: 6,
        attack: 12,
        agility: 8,
        perception: 8,
        crit_setup: 6,
        hazard_resist: 10,
    };

    match race_id {
        "race_human" => {
            stats.max_hp += 10;
            stats.max_stamina += 10;
            stats.armor += 2;
            stats.attack += 2;
            stats.agility += 2;
            stats.perception += 2;
            stats.hazard_resist += 5;
        }
        "race_elf" => {
            stats.max_stamina += 10;
            stats.agility += 6;
            stats.perception += 6;
            stats.crit_setup += 3;
        }
        "race_dwarf" => {
            stats.max_hp += 25;
            stats.armor += 6;
            stats.attack += 2;
            stats.hazard_resist += 25;
        }
        "race_goblin" => {
            stats.max_stamina += 15;
            stats.agility += 5;
            stats.perception += 4;
            stats.crit_setup += 6;
        }
        _ => return Err(RosterError::UnknownRace),
    }

    match class_id {
        "class_warden" => {
            stats.max_hp += 20;
            stats.armor += 6;
            stats.attack += 4;
            stats.hazard_resist += 10;
        }
        "class_ranger" => {
            stats.max_stamina += 15;
            stats.attack += 4;
            stats.agility += 4;
            stats.perception += 5;
        }
        "class_arcanist" => {
            stats.max_stamina += 20;
            stats.attack += 6;
            stats.perception += 4;
            stats.crit_setup += 3;
        }
        "class_shadowblade" => {
            stats.max_stamina += 10;
            stats.attack += 5;
            stats.agility += 5;
            stats.crit_setup += 6;
        }
        "class_custom" => {
            let spec = custom.ok_or(RosterError::MissingCustomClassSpec)?;
            validate_custom_class(spec)?;
            stats.max_hp += u32::from(spec.vitality) * 8;
            stats.max_stamina += u32::from(spec.endurance) * 6;
            stats.armor += u32::from(spec.guard) * 2;
            stats.attack += u32::from(spec.might) * 2;
            stats.agility += u32::from(spec.agility) * 2;
            stats.crit_setup += u32::from(spec.crit_setup) * 2;
        }
        _ => return Err(RosterError::UnknownClass),
    }

    stats.hp = stats.max_hp;
    stats.stamina = stats.max_stamina;
    Ok(stats)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn computes_deterministic_stats_for_races_and_starters() {
        let dwarf_warden =
            compute_build_stats("race_dwarf", "class_warden", None).expect("valid build");
        assert_eq!(dwarf_warden.max_hp, 145);
        assert_eq!(dwarf_warden.armor, 18);
        assert_eq!(dwarf_warden.hazard_resist, 45);

        let goblin_blade =
            compute_build_stats("race_goblin", "class_shadowblade", None).expect("valid build");
        assert_eq!(goblin_blade.crit_setup, 18);
        assert_eq!(goblin_blade.agility, 18);
    }

    #[test]
    fn validates_custom_class_budget_and_caps() {
        let valid = CustomClassSpec {
            name: "Ash Seeker".to_string(),
            vitality: 2,
            endurance: 2,
            guard: 1,
            might: 2,
            agility: 2,
            crit_setup: 1,
            primary_skill: "void_lance".to_string(),
            tactical_skill: "evasive_step".to_string(),
        };
        assert_eq!(validate_custom_class(&valid), Ok(()));
        let stats = compute_build_stats("race_human", "class_custom", Some(&valid))
            .expect("custom build stats");
        assert_eq!(stats.max_hp, 126);
        assert_eq!(stats.attack, 18);

        let over_budget = CustomClassSpec {
            vitality: 5,
            ..valid.clone()
        };
        assert_eq!(
            validate_custom_class(&over_budget),
            Err(RosterError::InvalidStatBudget)
        );

        let single_stat_cap = CustomClassSpec {
            vitality: 6,
            endurance: 4,
            guard: 0,
            might: 0,
            agility: 0,
            crit_setup: 0,
            ..valid
        };
        assert_eq!(
            validate_custom_class(&single_stat_cap),
            Err(RosterError::StatAllocationExceeded)
        );
    }

    #[test]
    fn milestone_unlock_respects_boss_completion_or_dev_toggle() {
        let mut milestones = AccountMilestones::default();
        assert!(!is_custom_class_unlocked(&milestones));

        milestones.dev_unlock_custom_class = true;
        assert!(is_custom_class_unlocked(&milestones));

        milestones.dev_unlock_custom_class = false;
        assert!(!is_custom_class_unlocked(&milestones));

        milestones.bosses_defeated.push("boss_theodore".to_string());
        assert!(is_custom_class_unlocked(&milestones));
    }
}
