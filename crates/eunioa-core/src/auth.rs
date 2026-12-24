use crate::campaign::{CampaignSlot, Difficulty};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::BTreeMap;

const HASH_DOMAIN: &[u8] = b"eunioa:auth:v1";
const HASH_ROUNDS: u32 = 4096;
pub const MAX_ACTIVE_CAMPAIGNS: usize = 5;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AuthError {
    InvalidUsername,
    PasswordTooShort,
    PasswordTooLong,
    EmptySalt,
    DuplicateAccount,
    InvalidCredentials,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AccountMilestones {
    pub custom_class_unlocked: bool,
    pub dev_unlock_custom_class: bool,
    pub bosses_defeated: Vec<String>,
    pub total_runs_completed: u32,
    pub total_runs_attempted: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunHistoryRecord {
    pub run_id: String,
    pub campaign_name: String,
    pub seed: u64,
    pub race_id: String,
    pub class_id: String,
    pub class_label: String,
    pub difficulty: Difficulty,
    pub outcome: String,
    pub bosses_defeated: Vec<String>,
    pub final_level: u32,
    pub ended_at_ms: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountRecord {
    pub username: String,
    pub normalized_username: String,
    pub password_salt: String,
    pub password_hash: String,
    pub created_at_ms: u64,
    pub milestones: AccountMilestones,
    pub active_campaigns: Vec<CampaignSlot>,
    pub run_history: Vec<RunHistoryRecord>,
}

pub fn normalize_username(username: &str) -> String {
    username.trim().to_ascii_lowercase()
}

pub fn validate_credentials(username: &str, password: &str) -> Result<String, AuthError> {
    let trimmed = username.trim();
    if trimmed.len() < 3 || trimmed.len() > 24 {
        return Err(AuthError::InvalidUsername);
    }
    let mut chars = trimmed.chars();
    let Some(first) = chars.next() else {
        return Err(AuthError::InvalidUsername);
    };
    if !first.is_ascii_alphanumeric() {
        return Err(AuthError::InvalidUsername);
    }
    if !chars.all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Err(AuthError::InvalidUsername);
    }
    if password.len() < 8 {
        return Err(AuthError::PasswordTooShort);
    }
    if password.len() > 128 {
        return Err(AuthError::PasswordTooLong);
    }
    Ok(trimmed.to_string())
}

fn to_hex(bytes: &[u8]) -> String {
    const HEX: &[u8; 16] = b"0123456789abcdef";
    let mut out = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        out.push(HEX[(b >> 4) as usize] as char);
        out.push(HEX[(b & 0x0f) as usize] as char);
    }
    out
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

pub fn hash_password(username: &str, password: &str, salt: &str) -> Result<String, AuthError> {
    if salt.trim().is_empty() {
        return Err(AuthError::EmptySalt);
    }
    let norm_user = normalize_username(username);
    let mut hasher = Sha256::new();
    hasher.update(HASH_DOMAIN);
    hasher.update(b":");
    hasher.update(norm_user.as_bytes());
    hasher.update(b":");
    hasher.update(salt.as_bytes());
    hasher.update(b":");
    hasher.update(password.as_bytes());
    let mut digest: [u8; 32] = hasher.finalize().into();

    for round in 0..HASH_ROUNDS {
        let mut iter = Sha256::new();
        iter.update(digest);
        iter.update(salt.as_bytes());
        iter.update(round.to_le_bytes());
        digest = iter.finalize().into();
    }

    Ok(to_hex(&digest))
}

pub fn verify_password(username: &str, password: &str, salt: &str, expected_hash: &str) -> bool {
    match hash_password(username, password, salt) {
        Ok(computed) => constant_time_eq(computed.as_bytes(), expected_hash.as_bytes()),
        Err(_) => false,
    }
}

impl AccountRecord {
    pub fn create(
        username: &str,
        password: &str,
        salt: &str,
        created_at_ms: u64,
    ) -> Result<Self, AuthError> {
        let clean_username = validate_credentials(username, password)?;
        let normalized_username = normalize_username(&clean_username);
        let password_hash = hash_password(&clean_username, password, salt)?;

        Ok(Self {
            username: clean_username,
            normalized_username,
            password_salt: salt.to_string(),
            password_hash,
            created_at_ms,
            milestones: AccountMilestones::default(),
            active_campaigns: Vec::new(),
            run_history: Vec::new(),
        })
    }

    pub fn verify(&self, password: &str) -> bool {
        verify_password(
            &self.username,
            password,
            &self.password_salt,
            &self.password_hash,
        )
    }
}

#[derive(Debug, Default)]
pub struct InMemoryAccountStore {
    accounts: BTreeMap<String, AccountRecord>,
}

impl InMemoryAccountStore {
    pub fn register(
        &mut self,
        username: &str,
        password: &str,
        salt: &str,
        created_at_ms: u64,
    ) -> Result<&AccountRecord, AuthError> {
        let record = AccountRecord::create(username, password, salt, created_at_ms)?;
        if self.accounts.contains_key(&record.normalized_username) {
            return Err(AuthError::DuplicateAccount);
        }
        let key = record.normalized_username.clone();
        self.accounts.insert(key.clone(), record);
        Ok(self.accounts.get(&key).expect("inserted account exists"))
    }

    pub fn sign_in(&self, username: &str, password: &str) -> Result<&AccountRecord, AuthError> {
        let key = normalize_username(username);
        let account = self
            .accounts
            .get(&key)
            .ok_or(AuthError::InvalidCredentials)?;
        if account.verify(password) {
            Ok(account)
        } else {
            Err(AuthError::InvalidCredentials)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_invalid_usernames_and_short_passwords() {
        assert_eq!(
            validate_credentials("ab", "strongpass123"),
            Err(AuthError::InvalidUsername)
        );
        assert_eq!(
            validate_credentials("_badstart", "strongpass123"),
            Err(AuthError::InvalidUsername)
        );
        assert_eq!(
            validate_credentials("has@email.com", "strongpass123"),
            Err(AuthError::InvalidUsername)
        );
        assert_eq!(
            validate_credentials("valid_hero", "short"),
            Err(AuthError::PasswordTooShort)
        );
        assert_eq!(
            validate_credentials("Valid_Hero-9", "iron-prophecy-99"),
            Ok("Valid_Hero-9".to_string())
        );
    }

    #[test]
    fn hashes_with_salt_and_never_stores_plaintext() {
        let secret = "deliberate-blade-42";
        let record = AccountRecord::create("Arden", secret, "salt_alpha_01", 1_700_000_000)
            .expect("valid account");
        assert_eq!(record.password_hash.len(), 64);
        assert_ne!(record.password_hash, secret);
        let serialized = serde_json::to_string(&record).expect("serialize");
        assert!(!serialized.contains(secret));
        assert!(record.verify(secret));
        assert!(!record.verify("wrong-password-42"));

        let other_salt =
            hash_password("Arden", secret, "salt_beta_02").expect("hash with different salt");
        assert_ne!(record.password_hash, other_salt);
    }

    #[test]
    fn store_prevents_duplicates_and_isolates_accounts() {
        let mut store = InMemoryAccountStore::default();
        let first = store
            .register("Lyra", "moonlit-veil-88", "salt-1", 100)
            .expect("first register");
        assert!(!first.milestones.custom_class_unlocked);
        assert!(first.active_campaigns.is_empty());
        assert!(first.run_history.is_empty());

        let dup = store.register("lyra", "another-pass-99", "salt-2", 200);
        assert_eq!(dup, Err(AuthError::DuplicateAccount));

        let signed_in = store.sign_in("LYRA", "moonlit-veil-88").expect("sign in");
        assert_eq!(signed_in.username, "Lyra");

        assert_eq!(
            store.sign_in("Lyra", "incorrect-pass"),
            Err(AuthError::InvalidCredentials)
        );
        assert_eq!(
            store.sign_in("Unknown", "moonlit-veil-88"),
            Err(AuthError::InvalidCredentials)
        );
    }
}
