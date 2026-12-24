use eunioa_core::{
    assets::RAW_MANIFEST_JSON,
    auth::{hash_password, validate_credentials, verify_password, AuthError},
    bosses::boss_for_biome,
    combat::{generate_scaled_enemy, resolve_dice_trigger, DiceRollRequest},
    engine_info,
    roster::{compute_build_stats, validate_custom_class, CustomClassSpec, RosterError},
    world::generate_chunk,
};
use serde::{Deserialize, Serialize};
use std::alloc::{alloc as std_alloc, dealloc as std_dealloc, Layout};
use std::cell::RefCell;
use std::sync::OnceLock;

static ENGINE_INFO_JSON: OnceLock<String> = OnceLock::new();

thread_local! {
    static LAST_RESPONSE: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
enum WasmCommand {
    ValidateCredentials {
        username: String,
        password: String,
    },
    HashPassword {
        username: String,
        password: String,
        salt: String,
    },
    VerifyPassword {
        username: String,
        password: String,
        salt: String,
        #[serde(rename = "expectedHash")]
        expected_hash: String,
    },
    ComputeBuildStats {
        #[serde(rename = "raceId")]
        race_id: String,
        #[serde(rename = "classId")]
        class_id: String,
        #[serde(rename = "customClass")]
        custom_class: Option<CustomClassSpec>,
    },
    ValidateCustomClass {
        spec: CustomClassSpec,
    },
    GenerateChunk {
        seed: u64,
        #[serde(rename = "startingBiome")]
        starting_biome: String,
        cx: i32,
        cy: i32,
    },
    GenerateEnemy {
        seed: u64,
        #[serde(rename = "biomeId")]
        biome_id: String,
        difficulty: String,
        #[serde(rename = "playerLevel")]
        player_level: u32,
        #[serde(rename = "spawnIndex")]
        spawn_index: u32,
    },
    RollDiceTrigger {
        request: DiceRollRequest,
    },
    GetBossEncounter {
        #[serde(rename = "biomeId")]
        biome_id: String,
        difficulty: String,
        #[serde(rename = "playerLevel")]
        player_level: u32,
    },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WasmResponse<T: Serialize> {
    ok: bool,
    data: Option<T>,
    error: Option<String>,
}

fn auth_error_code(err: AuthError) -> String {
    match err {
        AuthError::InvalidUsername => "invalid_username".to_string(),
        AuthError::PasswordTooShort => "password_too_short".to_string(),
        AuthError::PasswordTooLong => "password_too_long".to_string(),
        AuthError::EmptySalt => "empty_salt".to_string(),
        AuthError::DuplicateAccount => "duplicate_account".to_string(),
        AuthError::InvalidCredentials => "invalid_credentials".to_string(),
    }
}

fn roster_error_code(err: RosterError) -> String {
    match err {
        RosterError::UnknownRace => "unknown_race".to_string(),
        RosterError::UnknownClass => "unknown_class".to_string(),
        RosterError::CustomClassLocked => "custom_class_locked".to_string(),
        RosterError::MissingCustomClassSpec => "missing_custom_class_spec".to_string(),
        RosterError::InvalidCustomClassName => "invalid_custom_class_name".to_string(),
        RosterError::InvalidStatBudget => "invalid_stat_budget".to_string(),
        RosterError::StatAllocationExceeded => "stat_allocation_exceeded".to_string(),
        RosterError::InvalidSkillSelection => "invalid_skill_selection".to_string(),
    }
}

fn cached_engine_info() -> &'static str {
    ENGINE_INFO_JSON.get_or_init(|| {
        serde_json::to_string(&engine_info()).expect("engine info serialization must succeed")
    })
}

fn set_response(json: String) {
    LAST_RESPONSE.with(|buf| {
        let mut vec = buf.borrow_mut();
        vec.clear();
        vec.extend_from_slice(json.as_bytes());
    });
}

fn execute_command(input: &str) -> String {
    let command: WasmCommand = match serde_json::from_str(input) {
        Ok(cmd) => cmd,
        Err(_) => {
            return serde_json::to_string(&WasmResponse::<()> {
                ok: false,
                data: None,
                error: Some("invalid_payload".to_string()),
            })
            .unwrap_or_default();
        }
    };

    match command {
        WasmCommand::ValidateCredentials { username, password } => {
            match validate_credentials(&username, &password) {
                Ok(clean_username) => serde_json::to_string(&WasmResponse {
                    ok: true,
                    data: Some(clean_username),
                    error: None,
                })
                .unwrap_or_default(),
                Err(err) => serde_json::to_string(&WasmResponse::<String> {
                    ok: false,
                    data: None,
                    error: Some(auth_error_code(err)),
                })
                .unwrap_or_default(),
            }
        }
        WasmCommand::HashPassword {
            username,
            password,
            salt,
        } => match validate_credentials(&username, &password)
            .and_then(|clean| hash_password(&clean, &password, &salt))
        {
            Ok(hash) => serde_json::to_string(&WasmResponse {
                ok: true,
                data: Some(hash),
                error: None,
            })
            .unwrap_or_default(),
            Err(err) => serde_json::to_string(&WasmResponse::<String> {
                ok: false,
                data: None,
                error: Some(auth_error_code(err)),
            })
            .unwrap_or_default(),
        },
        WasmCommand::VerifyPassword {
            username,
            password,
            salt,
            expected_hash,
        } => {
            let valid = verify_password(&username, &password, &salt, &expected_hash);
            serde_json::to_string(&WasmResponse {
                ok: true,
                data: Some(valid),
                error: None,
            })
            .unwrap_or_default()
        }
        WasmCommand::ComputeBuildStats {
            race_id,
            class_id,
            custom_class,
        } => match compute_build_stats(&race_id, &class_id, custom_class.as_ref()) {
            Ok(stats) => serde_json::to_string(&WasmResponse {
                ok: true,
                data: Some(stats),
                error: None,
            })
            .unwrap_or_default(),
            Err(err) => serde_json::to_string(&WasmResponse::<()> {
                ok: false,
                data: None,
                error: Some(roster_error_code(err)),
            })
            .unwrap_or_default(),
        },
        WasmCommand::ValidateCustomClass { spec } => match validate_custom_class(&spec) {
            Ok(()) => serde_json::to_string(&WasmResponse {
                ok: true,
                data: Some(true),
                error: None,
            })
            .unwrap_or_default(),
            Err(err) => serde_json::to_string(&WasmResponse::<bool> {
                ok: false,
                data: None,
                error: Some(roster_error_code(err)),
            })
            .unwrap_or_default(),
        },
        WasmCommand::GenerateChunk {
            seed,
            starting_biome,
            cx,
            cy,
        } => {
            let chunk = generate_chunk(seed, &starting_biome, cx, cy);
            serde_json::to_string(&WasmResponse {
                ok: true,
                data: Some(chunk),
                error: None,
            })
            .unwrap_or_default()
        }
        WasmCommand::GenerateEnemy {
            seed,
            biome_id,
            difficulty,
            player_level,
            spawn_index,
        } => {
            let enemy =
                generate_scaled_enemy(seed, &biome_id, &difficulty, player_level, spawn_index);
            serde_json::to_string(&WasmResponse {
                ok: true,
                data: Some(enemy),
                error: None,
            })
            .unwrap_or_default()
        }
        WasmCommand::RollDiceTrigger { request } => {
            let outcome = resolve_dice_trigger(&request);
            serde_json::to_string(&WasmResponse {
                ok: true,
                data: Some(outcome),
                error: None,
            })
            .unwrap_or_default()
        }
        WasmCommand::GetBossEncounter {
            biome_id,
            difficulty,
            player_level,
        } => {
            let boss = boss_for_biome(&biome_id, &difficulty, player_level);
            serde_json::to_string(&WasmResponse {
                ok: true,
                data: Some(boss),
                error: None,
            })
            .unwrap_or_default()
        }
    }
}

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    if len == 0 {
        return std::ptr::null_mut();
    }
    let layout = Layout::from_size_align(len, 1).expect("valid layout");
    unsafe { std_alloc(layout) }
}

#[no_mangle]
pub extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    if ptr.is_null() || len == 0 {
        return;
    }
    let layout = Layout::from_size_align(len, 1).expect("valid layout");
    unsafe { std_dealloc(ptr, layout) }
}

#[no_mangle]
pub extern "C" fn engine_info_ptr() -> *const u8 {
    cached_engine_info().as_ptr()
}

#[no_mangle]
pub extern "C" fn engine_info_len() -> usize {
    cached_engine_info().len()
}

#[no_mangle]
pub extern "C" fn manifest_ptr() -> *const u8 {
    RAW_MANIFEST_JSON.as_ptr()
}

#[no_mangle]
pub extern "C" fn manifest_len() -> usize {
    RAW_MANIFEST_JSON.len()
}

#[no_mangle]
pub extern "C" fn dispatch_command(ptr: *const u8, len: usize) -> i32 {
    if ptr.is_null() || len == 0 {
        set_response("{\"ok\":false,\"data\":null,\"error\":\"empty_payload\"}".to_string());
        return 1;
    }
    let bytes = unsafe { std::slice::from_raw_parts(ptr, len) };
    let input = match std::str::from_utf8(bytes) {
        Ok(s) => s,
        Err(_) => {
            set_response("{\"ok\":false,\"data\":null,\"error\":\"invalid_utf8\"}".to_string());
            return 1;
        }
    };
    set_response(execute_command(input));
    0
}

#[no_mangle]
pub extern "C" fn last_response_ptr() -> *const u8 {
    LAST_RESPONSE.with(|buf| buf.borrow().as_ptr())
}

#[no_mangle]
pub extern "C" fn last_response_len() -> usize {
    LAST_RESPONSE.with(|buf| buf.borrow().len())
}
