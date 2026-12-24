use crate::auth::{AccountRecord, RunHistoryRecord, MAX_ACTIVE_CAMPAIGNS};
use crate::roster::{
    compute_build_stats, is_custom_class_unlocked, CharacterStats, CustomClassSpec, RosterError,
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Difficulty {
    Wanderer,
    Oathsworn,
    Calamity,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldPosition {
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompanionRecord {
    pub companion_id: String,
    pub name: String,
    pub hp: u32,
    pub max_hp: u32,
    pub attack: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CampaignSlot {
    pub slot_id: String,
    pub campaign_name: String,
    pub seed: u64,
    pub biome: String,
    pub position: WorldPosition,
    pub race_id: String,
    pub class_id: String,
    pub custom_class: Option<CustomClassSpec>,
    pub companions: Vec<CompanionRecord>,
    pub stats: CharacterStats,
    pub level: u32,
    pub exp: u32,
    pub difficulty: Difficulty,
    pub bosses_defeated: Vec<String>,
    pub created_at_ms: u64,
    pub updated_at_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCampaignRequest {
    pub slot_id: String,
    pub campaign_name: String,
    pub seed: u64,
    pub starting_biome: String,
    pub race_id: String,
    pub class_id: String,
    pub custom_class: Option<CustomClassSpec>,
    pub difficulty: Difficulty,
    pub now_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CampaignError {
    MaxActiveCampaignsReached,
    InvalidCampaignName,
    InvalidBiome,
    SlotNotFound,
    CustomClassLocked,
    Roster(RosterError),
}

const VALID_BIOMES: [&str; 4] = [
    "biome_ashen_citadel",
    "biome_whispering_glade",
    "biome_sunken_forge",
    "biome_fetid_mire",
];

pub fn create_campaign_slot(
    account: &mut AccountRecord,
    req: CreateCampaignRequest,
) -> Result<CampaignSlot, CampaignError> {
    if account.active_campaigns.len() >= MAX_ACTIVE_CAMPAIGNS {
        return Err(CampaignError::MaxActiveCampaignsReached);
    }

    let trimmed_name = req.campaign_name.trim();
    if trimmed_name.len() < 2 || trimmed_name.len() > 32 {
        return Err(CampaignError::InvalidCampaignName);
    }
    if !VALID_BIOMES.contains(&req.starting_biome.as_str()) {
        return Err(CampaignError::InvalidBiome);
    }

    if req.class_id == "class_custom" && !is_custom_class_unlocked(&account.milestones) {
        return Err(CampaignError::CustomClassLocked);
    }

    let stats = compute_build_stats(&req.race_id, &req.class_id, req.custom_class.as_ref())
        .map_err(CampaignError::Roster)?;

    let slot = CampaignSlot {
        slot_id: req.slot_id,
        campaign_name: trimmed_name.to_string(),
        seed: req.seed,
        biome: req.starting_biome,
        position: WorldPosition { x: 0, y: 0 },
        race_id: req.race_id,
        class_id: req.class_id,
        custom_class: req.custom_class,
        companions: Vec::new(),
        stats,
        level: 1,
        exp: 0,
        difficulty: req.difficulty,
        bosses_defeated: Vec::new(),
        created_at_ms: req.now_ms,
        updated_at_ms: req.now_ms,
    };

    account.milestones.total_runs_attempted += 1;
    account.active_campaigns.push(slot.clone());
    Ok(slot)
}

pub fn delete_campaign_slot(
    account: &mut AccountRecord,
    slot_id: &str,
) -> Result<(), CampaignError> {
    let idx = account
        .active_campaigns
        .iter()
        .position(|slot| slot.slot_id == slot_id)
        .ok_or(CampaignError::SlotNotFound)?;
    account.active_campaigns.remove(idx);
    Ok(())
}

pub fn archive_campaign_slot(
    account: &mut AccountRecord,
    slot_id: &str,
    outcome: &str,
    ended_at_ms: u64,
) -> Result<RunHistoryRecord, CampaignError> {
    let idx = account
        .active_campaigns
        .iter()
        .position(|slot| slot.slot_id == slot_id)
        .ok_or(CampaignError::SlotNotFound)?;
    let slot = account.active_campaigns.remove(idx);

    for boss_id in &slot.bosses_defeated {
        if !account.milestones.bosses_defeated.contains(boss_id) {
            account.milestones.bosses_defeated.push(boss_id.clone());
        }
    }
    if outcome == "victory" {
        account.milestones.total_runs_completed += 1;
    }
    if is_custom_class_unlocked(&account.milestones)
        && (!account.milestones.bosses_defeated.is_empty()
            || account.milestones.total_runs_completed >= 1)
    {
        account.milestones.custom_class_unlocked = true;
    }

    let class_label = slot
        .custom_class
        .as_ref()
        .map(|c| c.name.clone())
        .unwrap_or_else(|| slot.class_id.clone());

    let history = RunHistoryRecord {
        run_id: format!("run_{}_{}", slot.slot_id, ended_at_ms),
        campaign_name: slot.campaign_name,
        seed: slot.seed,
        race_id: slot.race_id,
        class_id: slot.class_id,
        class_label,
        difficulty: slot.difficulty,
        outcome: outcome.to_string(),
        bosses_defeated: slot.bosses_defeated,
        final_level: slot.level,
        ended_at_ms,
    };
    account.run_history.insert(0, history.clone());
    Ok(history)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_account() -> AccountRecord {
        AccountRecord::create("Warden", "iron-oath-99", "salt-c1", 1000).expect("valid account")
    }

    fn base_request(slot_id: &str, name: &str) -> CreateCampaignRequest {
        CreateCampaignRequest {
            slot_id: slot_id.to_string(),
            campaign_name: name.to_string(),
            seed: 4242,
            starting_biome: "biome_ashen_citadel".to_string(),
            race_id: "race_human".to_string(),
            class_id: "class_warden".to_string(),
            custom_class: None,
            difficulty: Difficulty::Oathsworn,
            now_ms: 2000,
        }
    }

    #[test]
    fn enforces_max_five_active_campaigns_and_frees_slots_on_archive_or_delete() {
        let mut account = test_account();
        for i in 1..=5 {
            create_campaign_slot(
                &mut account,
                base_request(&format!("slot_{i}"), &format!("Expedition {i}")),
            )
            .expect("slot creation within cap");
        }
        assert_eq!(account.active_campaigns.len(), 5);

        let sixth = create_campaign_slot(&mut account, base_request("slot_6", "Overflow"));
        assert_eq!(sixth, Err(CampaignError::MaxActiveCampaignsReached));

        let archived =
            archive_campaign_slot(&mut account, "slot_2", "abandoned", 5000).expect("archive slot");
        assert_eq!(archived.outcome, "abandoned");
        assert_eq!(account.active_campaigns.len(), 4);
        assert_eq!(account.run_history.len(), 1);

        delete_campaign_slot(&mut account, "slot_1").expect("delete slot");
        assert_eq!(account.active_campaigns.len(), 3);

        create_campaign_slot(&mut account, base_request("slot_6", "Reclaimed"))
            .expect("slot creation succeeds after freeing space");
        assert_eq!(account.active_campaigns.len(), 4);
    }

    #[test]
    fn locks_custom_class_until_milestone_or_dev_toggle() {
        let mut account = test_account();
        let custom_spec = CustomClassSpec {
            name: "Ruin Stalker".to_string(),
            vitality: 2,
            endurance: 2,
            guard: 1,
            might: 2,
            agility: 2,
            crit_setup: 1,
            primary_skill: "expose_vein".to_string(),
            tactical_skill: "shadow_feint".to_string(),
        };
        let mut req = base_request("slot_c", "Custom Run");
        req.class_id = "class_custom".to_string();
        req.custom_class = Some(custom_spec);

        assert_eq!(
            create_campaign_slot(&mut account, req.clone()),
            Err(CampaignError::CustomClassLocked)
        );

        account.milestones.dev_unlock_custom_class = true;
        let created = create_campaign_slot(&mut account, req).expect("dev toggle unlocks custom");
        assert_eq!(created.class_id, "class_custom");
    }
}
