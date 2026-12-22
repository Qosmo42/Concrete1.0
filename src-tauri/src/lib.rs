use std::{
    fs::File,
    io::{BufReader, Read, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex, OnceLock,
    },
};

use chrono::{Local, SecondsFormat};
use cpal::{
    traits::{DeviceTrait, HostTrait, StreamTrait},
    SampleFormat, Stream, StreamConfig,
};
use hound::{SampleFormat as WavSampleFormat, WavSpec, WavWriter};
use reqwest::{multipart, Client, Response};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tauri::{Manager, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};
use tokio_util::io::ReaderStream;
use uuid::Uuid;

pub mod usb;

const DEFAULT_API_BASE_URL: &str = "http://127.0.0.1:8000";
const DEFAULT_OPENAVATAR_GATEWAY_URL: &str = "http://127.0.0.1:8282";
const DEFAULT_OPENAVATAR_WEBUI_URL: &str = "http://127.0.0.1:5173";
const DIGITAL_AVATAR_WINDOW_LABEL: &str = "openavatar-chat";
#[cfg(debug_assertions)]
const VAULT_ID: &str = "11111111-1111-4111-8111-111111111111";
#[cfg(debug_assertions)]
const ACTOR_ID: &str = "22222222-2222-4222-8222-222222222222";
#[cfg(debug_assertions)]
const PROJECT_ID: &str = "33333333-3333-4333-8333-333333333333";
const MAX_AUDIO_BYTES: u64 = 500 * 1024 * 1024;
const MAX_VOICE_QUESTION_BYTES: u64 = 25 * 1024 * 1024;
const MAX_VOICE_QUESTION_SECONDS: u64 = 60;
const MAX_SECURE_EXPORT_BYTES: u64 = 2 * 1024 * 1024 * 1024;
static HTTP_CLIENT: OnceLock<Client> = OnceLock::new();
static BOOT_SESSION: OnceLock<Mutex<Option<String>>> = OnceLock::new();
static AUDIO_RECORDS_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
static ACTIVE_DIGITAL_AVATAR_RUNTIME: OnceLock<Mutex<Option<DigitalAvatarRuntime>>> =
    OnceLock::new();
#[cfg(debug_assertions)]
static DEV_AUTH_SESSION: OnceLock<Mutex<Option<String>>> = OnceLock::new();

#[derive(Clone)]
struct DigitalAvatarRuntime {
    gateway: reqwest::Url,
    runtime_id: String,
    project_id: String,
    authorization_profile_id: String,
    authorization_profile_version: u64,
    refresh_in_progress: Arc<AtomicBool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
enum RuntimeMode {
    DevLocal,
    UsbLicense,
    #[allow(dead_code)]
    Invalid,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "snake_case")]
enum AuthorizationState {
    Authorized,
    UsbMissing,
    LicenseUnauthorized,
    LicenseDamaged,
    #[allow(dead_code)]
    HardwareMismatch,
    ProgramOutsideUsb,
    IntegrityFailed,
    #[allow(dead_code)]
    SessionUnavailable,
    #[allow(dead_code)]
    InvalidRuntimeMode,
}

#[derive(Debug, Clone, Serialize)]
struct StartupStatus {
    mode: RuntimeMode,
    authorization: AuthorizationState,
    business_allowed: bool,
    message: String,
}

type SharedWriter = Arc<Mutex<Option<WavWriter<std::io::BufWriter<File>>>>>;

struct ActiveRecording {
    meeting_id: String,
    remote_created: bool,
    path: PathBuf,
    idempotency_key: String,
    created_at: String,
    capture_device_id: String,
    sample_rate: u32,
    channels: u16,
    samples_written: Arc<Mutex<u64>>,
    paused: Arc<AtomicBool>,
    writer: SharedWriter,
    stream: Stream,
}

#[derive(Default)]
struct RecorderState {
    active: Mutex<Option<ActiveRecording>>,
    starting: AtomicBool,
}

struct StartingGuard<'a>(&'a AtomicBool);

impl Drop for StartingGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
enum UploadStatus {
    Pending,
    Uploading,
    Succeeded,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct AudioRecord {
    meeting_id: String,
    #[serde(default)]
    remote_created: bool,
    local_path: String,
    filename: String,
    #[serde(default)]
    created_at: String,
    #[serde(default)]
    capture_device_id: String,
    ended_at: String,
    sealed: bool,
    size_bytes: u64,
    duration_seconds: f64,
    sample_rate: u32,
    #[serde(default)]
    channels: u16,
    sha256: String,
    idempotency_key: String,
    upload_status: UploadStatus,
    error_code: Option<String>,
    error_message: Option<String>,
    retryable: bool,
    audio_id: Option<String>,
    transcription_task_id: Option<String>,
    #[serde(default)]
    job_id: Option<String>,
    #[serde(default = "default_transcription_status")]
    transcription_status: String,
    #[serde(default)]
    transcription_error_code: Option<String>,
    #[serde(default)]
    transcription_error_message: Option<String>,
    #[serde(default)]
    updated_at: String,
    idempotent_replay: bool,
}

fn default_transcription_status() -> String {
    "queued".to_string()
}

#[derive(Debug, Serialize)]
struct AudioDevice {
    id: String,
    name: String,
    is_default: bool,
}

#[derive(Debug, Serialize)]
struct StartRecordingResult {
    meeting_id: String,
    local_path: String,
    started_at: String,
    sample_rate: u32,
    channels: u16,
    offline: bool,
    warning: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ApiEnvelope {
    success: bool,
    #[serde(default)]
    data: Value,
    error: Option<ApiError>,
    #[serde(rename = "meta")]
    _meta: ApiResponseMeta,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ApiError {
    code: String,
    message: String,
    #[serde(default)]
    retryable: bool,
    #[serde(default)]
    #[serde(rename = "details")]
    _details: Option<Value>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct ApiResponseMeta {
    #[serde(rename = "request_id")]
    _request_id: String,
    #[serde(rename = "timestamp")]
    _timestamp: String,
    #[serde(rename = "api_version")]
    _api_version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct SourceLocator {
    meeting_id: Option<String>,
    candidate_id: Option<String>,
    segment_id: Option<String>,
    start_ms: Option<u64>,
    end_ms: Option<u64>,
    page: Option<u64>,
    char_start: Option<u64>,
    char_end: Option<u64>,
    section: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct KnowledgeObjectResponse {
    id: String,
    vault_id: String,
    meeting_id: String,
    analysis_id: String,
    source_candidate_id: String,
    object_type: String,
    project_id: Option<String>,
    classification: String,
    title: String,
    content: String,
    owner: Option<String>,
    due_at: Option<String>,
    source_segment_ids: Vec<String>,
    source_candidate_version: u64,
    version: u64,
    index_status: String,
    index_task_id: Option<String>,
    embedding_model: Option<String>,
    index_error_code: Option<String>,
    indexed_at: Option<String>,
    is_active: bool,
    source_locator: SourceLocator,
    created_at: String,
    updated_at: String,
    #[serde(default)]
    idempotent_replay: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct MeetingAudioResponse {
    id: String,
    meeting_id: String,
    original_filename: String,
    content_type: String,
    size_bytes: u64,
    duration_ms: Option<u64>,
    sha256: String,
    created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct LatestMeetingTaskResponse {
    task_id: String,
    task_type: String,
    status: String,
    progress: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct MeetingResponse {
    id: String,
    vault_id: String,
    project_id: Option<String>,
    source_type: String,
    started_at: String,
    ended_at: Option<String>,
    source_timezone: String,
    classification: String,
    capture_device_id: String,
    client_version: String,
    participant_refs: Vec<Value>,
    capture_state: String,
    sync_state: String,
    ingest_status: String,
    audio_files: Vec<MeetingAudioResponse>,
    row_version: u64,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct MeetingStatusResponse {
    meeting_id: String,
    capture_state: String,
    sync_state: String,
    ingest_status: String,
    display_status: String,
    latest_task: Option<LatestMeetingTaskResponse>,
    requires_review: bool,
    row_version: u64,
    updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct MeetingListItemResponse {
    id: String,
    project_id: Option<String>,
    source_type: String,
    started_at: String,
    ended_at: Option<String>,
    source_timezone: String,
    classification: String,
    capture_state: String,
    sync_state: String,
    ingest_status: String,
    display_status: String,
    audio_count: u64,
    latest_task: Option<LatestMeetingTaskResponse>,
    requires_review: bool,
    row_version: u64,
    created_at: String,
    updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct MeetingListResponse {
    items: Vec<MeetingListItemResponse>,
    next_cursor: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(deny_unknown_fields)]
struct MeetingListFilters {
    capture_state: Option<String>,
    sync_state: Option<String>,
    ingest_status: Option<String>,
}

fn api_base_url() -> String {
    std::env::var("PKB_API_BASE_URL")
        .unwrap_or_else(|_| DEFAULT_API_BASE_URL.to_string())
        .trim_end_matches('/')
        .to_string()
}

fn validated_openavatar_loopback_url(raw: &str, invalid_error: &str) -> Result<reqwest::Url, String> {
    let parsed = reqwest::Url::parse(raw.trim())
        .map_err(|_| invalid_error.to_string())?;
    let host = parsed
        .host_str()
        .ok_or_else(|| invalid_error.to_string())?;
    let loopback = host.eq_ignore_ascii_case("localhost")
        || host
            .parse::<std::net::IpAddr>()
            .map(|address| address.is_loopback())
            .unwrap_or(false);
    if !loopback
        || !matches!(parsed.scheme(), "http" | "https")
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return Err(invalid_error.to_string());
    }
    Ok(parsed)
}

fn openavatar_gateway_url() -> Result<reqwest::Url, String> {
    let raw = std::env::var("PKB_OPENAVATAR_GATEWAY_URL")
        .unwrap_or_else(|_| DEFAULT_OPENAVATAR_GATEWAY_URL.to_string());
    validated_openavatar_loopback_url(
        &raw,
        "OPENAVATAR_GATEWAY_INVALID|false|0|OpenAvatarChat gateway is invalid",
    )
}

fn openavatar_webui_url() -> Result<reqwest::Url, String> {
    let raw = std::env::var("PKB_OPENAVATAR_WEBUI_URL")
        .unwrap_or_else(|_| DEFAULT_OPENAVATAR_WEBUI_URL.to_string());
    validated_openavatar_loopback_url(
        &raw,
        "OPENAVATAR_WEBUI_INVALID|false|0|OpenAvatarChat WebUI is invalid",
    )
}

async fn verify_openavatar_gateway(gateway: &reqwest::Url) -> Result<(), String> {
    let liveness = gateway
        .join("liveness")
        .map_err(|_| "OPENAVATAR_GATEWAY_INVALID|false|0|OpenAvatarChat gateway is invalid".to_string())?;
    let response = Client::builder()
        .no_proxy()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .map_err(|_| "OPENAVATAR_GATEWAY_UNAVAILABLE|true|0|OpenAvatarChat gateway is unavailable".to_string())?
        .get(liveness)
        .send()
        .await
        .map_err(|_| "OPENAVATAR_GATEWAY_UNAVAILABLE|true|0|OpenAvatarChat gateway is unavailable".to_string())?;
    if !response.status().is_success() {
        return Err("OPENAVATAR_GATEWAY_UNAVAILABLE|true|0|OpenAvatarChat gateway is unavailable".to_string());
    }
    Ok(())
}

async fn verify_openavatar_webui(webui: &reqwest::Url) -> Result<(), String> {
    let response = Client::builder()
        .no_proxy()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .map_err(|_| "OPENAVATAR_WEBUI_UNAVAILABLE|true|0|OpenAvatarChat WebUI is unavailable".to_string())?
        .get(webui.clone())
        .send()
        .await
        .map_err(|_| "OPENAVATAR_WEBUI_UNAVAILABLE|true|0|OpenAvatarChat WebUI is unavailable".to_string())?;
    if !response.status().is_success() {
        return Err(
            "OPENAVATAR_WEBUI_UNAVAILABLE|true|0|OpenAvatarChat WebUI is unavailable"
                .to_string(),
        );
    }
    Ok(())
}

fn digital_avatar_runtime_store() -> &'static Mutex<Option<DigitalAvatarRuntime>> {
    ACTIVE_DIGITAL_AVATAR_RUNTIME.get_or_init(|| Mutex::new(None))
}

async fn digital_avatar_runtime_status(runtime: &DigitalAvatarRuntime) -> Result<String, String> {
    let endpoint = runtime
        .gateway
        .join(&format!("openavatarchat/avatar-runtime/{}", runtime.runtime_id))
        .map_err(|_| "OPENAVATAR_GATEWAY_INVALID|false|0|OpenAvatarChat gateway is invalid".to_string())?;
    let response = Client::builder()
        .no_proxy()
        .timeout(std::time::Duration::from_secs(3))
        .build()
        .map_err(|_| "OPENAVATAR_GATEWAY_UNAVAILABLE|true|0|OpenAvatarChat gateway is unavailable".to_string())?
        .get(endpoint)
        .send()
        .await
        .map_err(|_| "OPENAVATAR_GATEWAY_UNAVAILABLE|true|0|OpenAvatarChat gateway is unavailable".to_string())?;
    if !response.status().is_success() {
        let payload = response.json::<Value>().await.unwrap_or(Value::Null);
        let code = payload
            .get("error")
            .and_then(|error| error.get("code"))
            .and_then(Value::as_str)
            .unwrap_or("");
        return match code {
            "USB_NOT_FOUND" => Ok("usb_removed".to_string()),
            "DIGITAL_AVATAR_TOKEN_EXPIRED"
            | "DIGITAL_AVATAR_TOKEN_INVALID"
            | "AUTHORIZATION_PROFILE_INACTIVE"
            | "AUTHORIZATION_VERSION_CHANGED"
            | "KNOWLEDGE_VAULT_LOGIN_REQUIRED" => Ok("authorization_expired".to_string()),
            _ => Err("OPENAVATAR_GATEWAY_UNAVAILABLE|true|0|OpenAvatarChat gateway is unavailable".to_string()),
        };
    }
    let payload = response
        .json::<Value>()
        .await
        .map_err(|_| "OPENAVATAR_GATEWAY_UNAVAILABLE|true|0|OpenAvatarChat gateway is unavailable".to_string())?;
    match payload.get("status").and_then(Value::as_str) {
        Some("connecting") => Ok("connecting".to_string()),
        Some("connected") => Ok("connected".to_string()),
        Some("refresh_required") => Ok("refresh_required".to_string()),
        _ => Err("OPENAVATAR_GATEWAY_UNAVAILABLE|true|0|OpenAvatarChat gateway is unavailable".to_string()),
    }
}

async fn refresh_digital_avatar_runtime(runtime: &DigitalAvatarRuntime) -> Result<(), String> {
    let grant = post_api_value(
        &format!("/digital-avatar/runtime/{}/refresh", runtime.runtime_id),
        &json!({
            "project_id": runtime.project_id,
            "authorization_profile_id": runtime.authorization_profile_id,
            "authorization_profile_version": runtime.authorization_profile_version,
        }),
        None,
    )
    .await?;
    let credential = grant
        .get("credential")
        .and_then(Value::as_str)
        .filter(|value| (32..=256).contains(&value.len()))
        .ok_or_else(|| {
            "DIGITAL_AVATAR_AUTHORIZATION_FAILED|false|0|Digital avatar authorization failed"
                .to_string()
        })?
        .to_string();
    if grant.get("runtime_id").and_then(Value::as_str) != Some(runtime.runtime_id.as_str())
        || grant.get("project_id").and_then(Value::as_str) != Some(runtime.project_id.as_str())
        || grant.get("authorization_profile_id").and_then(Value::as_str)
            != Some(runtime.authorization_profile_id.as_str())
        || grant
            .get("authorization_profile_version")
            .and_then(Value::as_u64)
            != Some(runtime.authorization_profile_version)
    {
        return Err(
            "DIGITAL_AVATAR_AUTHORIZATION_FAILED|false|0|Digital avatar authorization failed"
                .to_string(),
        );
    }
    let endpoint = runtime
        .gateway
        .join(&format!(
            "openavatarchat/avatar-runtime/{}/refresh",
            runtime.runtime_id
        ))
        .map_err(|_| {
            "OPENAVATAR_GATEWAY_INVALID|false|0|OpenAvatarChat gateway is invalid".to_string()
        })?;
    let response = Client::builder()
        .no_proxy()
        .timeout(std::time::Duration::from_secs(5))
        .build()
        .map_err(|_| {
            "OPENAVATAR_GATEWAY_UNAVAILABLE|true|0|OpenAvatarChat gateway is unavailable"
                .to_string()
        })?
        .post(endpoint)
        .json(&json!({"credential": credential}))
        .send()
        .await
        .map_err(|_| {
            "OPENAVATAR_GATEWAY_UNAVAILABLE|true|0|OpenAvatarChat gateway is unavailable"
                .to_string()
        })?;
    if response.status().is_success() {
        return Ok(());
    }
    let payload = response.json::<Value>().await.unwrap_or(Value::Null);
    let code = payload
        .get("error")
        .and_then(|error| error.get("code"))
        .and_then(Value::as_str)
        .unwrap_or("DIGITAL_AVATAR_AUTHORIZATION_FAILED");
    Err(format!("{code}|false|0|Digital avatar authorization failed"))
}

async fn end_digital_avatar_runtime(runtime: &DigitalAvatarRuntime) {
    let Ok(endpoint) = runtime
        .gateway
        .join(&format!("openavatarchat/avatar-runtime/{}", runtime.runtime_id))
    else {
        return;
    };
    let Ok(client) = Client::builder()
        .no_proxy()
        .timeout(std::time::Duration::from_secs(3))
        .build()
    else {
        return;
    };
    let _ = client.delete(endpoint).send().await;
}

fn digital_avatar_authorization_script(credential: &str, runtime_id: &str) -> Result<String, String> {
    let body = serde_json::to_string(&json!({"credential": credential}))
        .map_err(|_| "OPENAVATAR_LAUNCH_FAILED|false|0|OpenAvatarChat launch failed".to_string())?;
    let runtime_id = serde_json::to_string(runtime_id)
        .map_err(|_| "OPENAVATAR_LAUNCH_FAILED|false|0|OpenAvatarChat launch failed".to_string())?;
    Ok(format!(
        r#"(() => {{
  const authorization = fetch('/openavatarchat/avatar-authorization', {{
    method: 'POST',
    credentials: 'include',
    headers: {{ 'Content-Type': 'application/json' }},
    body: JSON.stringify({{...{body}, runtimeId: {runtime_id}}}),
  }}).then((response) => {{
    if (!response.ok) throw new Error('DIGITAL_AVATAR_AUTHORIZATION_FAILED');
  }}).catch(() => {{
    throw new Error('DIGITAL_AVATAR_AUTHORIZATION_FAILED');
  }});
  Object.defineProperty(window, '__knowledgeAvatarAuthorization', {{
    configurable: false,
    enumerable: false,
    writable: false,
    value: authorization,
  }});
  Object.defineProperty(window, '__knowledgeAvatarRuntimeId', {{
    configurable: false,
    enumerable: false,
    writable: false,
    value: {runtime_id},
  }});
}})();"#
    ))
}

#[cfg(debug_assertions)]
fn default_project_id() -> Option<&'static str> {
    Some(PROJECT_ID)
}

#[cfg(not(debug_assertions))]
fn default_project_id() -> Option<&'static str> {
    None
}

fn api_client() -> Result<&'static Client, String> {
    if let Some(client) = HTTP_CLIENT.get() {
        return Ok(client);
    }
    let client = Client::builder()
        .no_proxy()
        .cookie_store(true)
        .timeout(std::time::Duration::from_secs(120))
        .build()
        .map_err(|_| "CLIENT_INITIALIZATION_FAILED|false|0|HTTP client unavailable".to_string())?;
    let _ = HTTP_CLIENT.set(client);
    HTTP_CLIENT
        .get()
        .ok_or_else(|| "CLIENT_INITIALIZATION_FAILED|false|0|HTTP client unavailable".to_string())
}

fn add_identity_headers(builder: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
    #[cfg(debug_assertions)]
    let builder = {
        let builder = builder
            .header("X-Vault-ID", VAULT_ID)
            .header("X-Actor-ID", ACTOR_ID)
            .header("X-Actor-Role", "owner")
            .header("X-Classification-Ceiling", "L3")
            .header("X-Project-ID", PROJECT_ID);
        let dev_session = DEV_AUTH_SESSION
            .get_or_init(|| Mutex::new(None))
            .lock()
            .ok()
            .and_then(|guard| guard.clone());
        match dev_session {
            Some(token) => builder.header("Authorization", format!("DevSession {token}")),
            None => builder,
        }
    };
    #[cfg(not(debug_assertions))]
    let builder = builder;
    let session = BOOT_SESSION
        .get_or_init(|| Mutex::new(None))
        .lock()
        .ok()
        .and_then(|guard| guard.clone());
    match session {
        Some(token) => builder.header("X-Boot-Session", token),
        None => builder,
    }
}

async fn initialize_boot_session() -> Result<(), String> {
    let credential = match std::env::var("KNOWLEDGE_BOOT_CREDENTIAL") {
        Ok(value) if !value.is_empty() => value,
        _ if cfg!(debug_assertions) => return Ok(()),
        _ => return Err("BOOT_SESSION_REQUIRED".to_string()),
    };
    std::env::remove_var("KNOWLEDGE_BOOT_CREDENTIAL");
    let response = api_client()?
        .post(format!("{}/api/v1/boot-sessions/exchange", api_base_url()))
        .json(&json!({"component": "client", "credential": credential}))
        .send()
        .await
        .map_err(|_| "BOOT_SESSION_INVALID".to_string())?;
    let (_, envelope) = decode_response(response).await?;
    if !envelope.success {
        return Err(envelope
            .error
            .map(|error| error.code)
            .unwrap_or_else(|| "BOOT_SESSION_INVALID".to_string()));
    }
    let token = envelope
        .data
        .get("session_token")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "BOOT_SESSION_INVALID".to_string())?;
    *BOOT_SESSION
        .get_or_init(|| Mutex::new(None))
        .lock()
        .map_err(|_| "BOOT_SESSION_INVALID".to_string())? = Some(token.to_string());
    Ok(())
}

#[cfg(debug_assertions)]
#[tauri::command]
async fn dev_local_login(username: String, password: String) -> Result<Value, String> {
    if username.trim().is_empty() || password.is_empty() {
        return Err("DEV_AUTH_FAILED|false|401|用户名或密码无效，或账号暂时不可用。".to_string());
    }
    let response = api_client()?
        .post(format!("{}/api/v1/dev-auth/login", api_base_url()))
        .json(&json!({"username": username, "password": password}))
        .send()
        .await
        .map_err(|_| safe_network_error("本地登录失败"))?;
    let session_token = response
        .cookies()
        .find(|cookie| cookie.name() == "knowledge_dev_session")
        .map(|cookie| cookie.value().to_string());
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    let session_token = session_token
        .filter(|token| !token.is_empty())
        .ok_or_else(|| "DEV_AUTH_FAILED|false|401|本地登录会话创建失败".to_string())?;
    *DEV_AUTH_SESSION
        .get_or_init(|| Mutex::new(None))
        .lock()
        .map_err(|_| "DEV_AUTH_FAILED|false|401|本地登录会话创建失败".to_string())? =
        Some(session_token);
    Ok(envelope.data)
}

#[cfg(debug_assertions)]
#[tauri::command]
async fn dev_local_session() -> Result<Value, String> {
    let response = add_identity_headers(
        api_client()?.get(format!("{}/api/v1/dev-auth/session", api_base_url())),
    )
    .send()
    .await
    .map_err(|_| safe_network_error("读取登录会话失败"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

#[cfg(debug_assertions)]
#[tauri::command]
async fn dev_local_logout() -> Result<Value, String> {
    let response = add_identity_headers(
        api_client()?.post(format!("{}/api/v1/dev-auth/logout", api_base_url())),
    )
    .send()
    .await
    .map_err(|_| safe_network_error("退出登录失败"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    *DEV_AUTH_SESSION
        .get_or_init(|| Mutex::new(None))
        .lock()
        .map_err(|_| "DEV_AUTH_FAILED|false|401|本地退出失败".to_string())? = None;
    Ok(envelope.data)
}

#[cfg(not(debug_assertions))]
fn validate_release_usb() -> Result<(), String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    use usb::{authorize_release_device, RemovableDeviceProbe, WindowsRemovableDeviceProbe};

    let device_key = option_env!("KNOWLEDGE_USB_PUBLIC_KEY_B64")
        .ok_or_else(|| "USB_LICENSE_INVALID".to_string())?;
    let manifest_key = option_env!("KNOWLEDGE_APP_MANIFEST_PUBLIC_KEY_B64")
        .ok_or_else(|| "APP_MANIFEST_SIGNATURE_INVALID".to_string())?;
    let build_number = option_env!("KNOWLEDGE_BUILD_SHA")
        .ok_or_else(|| "APP_INTEGRITY_CHECK_FAILED".to_string())?;
    let device_public_key: [u8; 32] = STANDARD
        .decode(device_key)
        .map_err(|_| "USB_LICENSE_INVALID".to_string())?
        .try_into()
        .map_err(|_| "USB_LICENSE_INVALID".to_string())?;
    let manifest_public_key: [u8; 32] = STANDARD
        .decode(manifest_key)
        .map_err(|_| "APP_MANIFEST_SIGNATURE_INVALID".to_string())?
        .try_into()
        .map_err(|_| "APP_MANIFEST_SIGNATURE_INVALID".to_string())?;
    let executable = std::env::current_exe().map_err(|_| "APP_NOT_ON_LICENSED_USB".to_string())?;
    let devices = WindowsRemovableDeviceProbe
        .enumerate_devices(&executable)
        .map_err(|code| code.to_string())?;
    let mut last_code = "USB_NOT_FOUND";
    for device in devices {
        match authorize_release_device(
            &device,
            &device_public_key,
            &manifest_public_key,
            "knowledge-vault",
            1,
            env!("CARGO_PKG_VERSION"),
            build_number,
        ) {
            Ok(_) => return Ok(()),
            Err(error) => last_code = error.0,
        }
    }
    Err(last_code.to_string())
}

#[cfg(debug_assertions)]
fn validate_release_usb() -> Result<(), String> {
    Ok(())
}

async fn decode_response(response: Response) -> Result<(reqwest::StatusCode, ApiEnvelope), String> {
    let status = response.status();
    let body = response
        .text()
        .await
        .map_err(|_| format!("NETWORK_ERROR|true|{status}|读取服务端响应失败"))?;
    let envelope: ApiEnvelope = serde_json::from_str(&body)
        .map_err(|_| format!("INVALID_RESPONSE|true|{status}|服务端返回了无法解析的响应"))?;
    Ok((status, envelope))
}

fn safe_network_error(action: &str) -> String {
    format!("NETWORK_ERROR|true|0|{action}，请稍后重试")
}

fn decode_meeting_data<T: for<'de> Deserialize<'de>>(
    data: Value,
    message: &str,
) -> Result<T, String> {
    serde_json::from_value(data).map_err(|_| format!("INVALID_RESPONSE|false|200|{message}"))
}

fn validated_meeting_id(value: &str) -> Result<Uuid, String> {
    Uuid::parse_str(value).map_err(|_| "INVALID_MEETING_ID|false|400|会议标识无效".to_string())
}

fn validated_uuid(value: &str, field: &str) -> Result<Uuid, String> {
    Uuid::parse_str(value.trim())
        .map_err(|_| format!("INVALID_ID|false|400|{field} identifier is invalid"))
}

fn checked_cursor(cursor: &Option<String>) -> Result<(), String> {
    if let Some(value) = cursor {
        if value.trim().is_empty() || value.len() > 1024 {
            return Err("INVALID_CURSOR|false|400|Pagination cursor is invalid".to_string());
        }
    }
    Ok(())
}

fn validated_filter(
    value: Option<String>,
    allowed: &[&str],
    field: &str,
) -> Result<Option<String>, String> {
    let Some(value) = value else {
        return Ok(None);
    };
    if allowed.contains(&value.as_str()) {
        return Ok(Some(value));
    }
    Err(format!("INVALID_FILTER|false|400|{field} 筛选条件无效"))
}

fn meeting_list_query(
    cursor: Option<String>,
    filters: Option<MeetingListFilters>,
    limit: Option<u64>,
) -> Result<Vec<(&'static str, String)>, String> {
    let page_size = limit.unwrap_or(20);
    if !(1..=100).contains(&page_size) {
        return Err("INVALID_LIMIT|false|400|分页大小必须介于 1 和 100 之间".to_string());
    }
    let mut query = vec![("limit", page_size.to_string())];
    if let Some(cursor) = cursor {
        if cursor.trim().is_empty() || cursor.len() > 1024 {
            return Err("INVALID_CURSOR|false|400|分页游标无效".to_string());
        }
        query.push(("cursor", cursor));
    }
    let filters = filters.unwrap_or_default();
    if let Some(value) = validated_filter(
        filters.capture_state,
        &["idle", "recording", "paused", "sealed"],
        "录制状态",
    )? {
        query.push(("capture_state", value));
    }
    if let Some(value) = validated_filter(
        filters.sync_state,
        &["pending", "uploading", "frozen", "sync_failed"],
        "同步状态",
    )? {
        query.push(("sync_state", value));
    }
    if let Some(value) = validated_filter(
        filters.ingest_status,
        &["captured", "queued", "compiled", "needs_review", "archived"],
        "入库状态",
    )? {
        query.push(("ingest_status", value));
    }
    Ok(query)
}

fn api_failure(status: reqwest::StatusCode, envelope: &ApiEnvelope) -> String {
    envelope
        .error
        .as_ref()
        .map(|error| {
            format!(
                "{}|{}|{}|{}",
                error.code,
                error.retryable,
                status,
                safe_server_message(&error.message)
            )
        })
        .unwrap_or_else(|| format!("HTTP_ERROR|true|{status}|服务端请求失败"))
}

fn safe_server_message(message: &str) -> &str {
    let normalized = message.to_ascii_lowercase();
    if ["http://", "https://", "token", "api_key", "authorization"]
        .iter()
        .any(|needle| normalized.contains(needle))
    {
        "服务端请求失败"
    } else {
        message
    }
}

async fn get_api_value(path: &str, query: &Vec<(&str, String)>) -> Result<Value, String> {
    let response = add_identity_headers(
        api_client()?
            .get(format!("{}/api/v1{path}", api_base_url()))
            .query(query),
    )
    .send()
    .await
    .map_err(|_| safe_network_error("读取服务端数据失败"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

async fn post_api_value(
    path: &str,
    payload: &Value,
    idempotency: Option<String>,
) -> Result<Value, String> {
    let mut request = api_client()?
        .post(format!("{}/api/v1{path}", api_base_url()))
        .json(payload);
    if let Some(key) = idempotency {
        request = request.header("Idempotency-Key", key);
    }
    let response = add_identity_headers(request)
        .send()
        .await
        .map_err(|_| safe_network_error("提交服务端操作失败"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

async fn put_api_value(path: &str, payload: &Value) -> Result<Value, String> {
    let response = add_identity_headers(
        api_client()?
            .put(format!("{}/api/v1{path}", api_base_url()))
            .json(payload),
    )
    .send()
    .await
    .map_err(|_| safe_network_error("提交服务端操作失败"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

/// Use PATCH for partial, optimistic-lock protected edits.  PUT is reserved for
/// replacement-style endpoints such as speaker identity confirmation.
async fn patch_api_value(path: &str, payload: &Value) -> Result<Value, String> {
    let response = add_identity_headers(
        api_client()?
            .patch(format!("{}/api/v1{path}", api_base_url()))
            .json(payload),
    )
    .send()
    .await
    .map_err(|_| safe_network_error("Saving server changes failed"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

async fn delete_api_value(path: &str, payload: &Value) -> Result<Value, String> {
    let response = add_identity_headers(
        api_client()?
            .delete(format!("{}/api/v1{path}", api_base_url()))
            .json(payload),
    )
    .send()
    .await
    .map_err(|_| safe_network_error("提交服务端操作失败"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

fn checked_version(value: u64) -> Result<(), String> {
    if value == 0 {
        return Err("INVALID_VERSION|false|400|版本号无效".to_string());
    }
    Ok(())
}

fn checked_batch(items: &Value) -> Result<(), String> {
    let Some(items) = items.as_array() else {
        return Err("INVALID_BATCH|false|400|批量参数无效".to_string());
    };
    if items.is_empty() || items.len() > 50 {
        return Err("INVALID_BATCH|false|400|批量操作数量必须介于 1 和 50 之间".to_string());
    }
    for item in items {
        let Some(candidate_id) = item.get("candidate_id").and_then(Value::as_str) else {
            return Err("INVALID_BATCH|false|400|候选标识无效".to_string());
        };
        validated_meeting_id(candidate_id)?;
        checked_version(
            item.get("expected_version")
                .and_then(Value::as_u64)
                .unwrap_or(0),
        )?;
    }
    Ok(())
}

fn parse_failure(message: &str) -> (Option<String>, String, bool) {
    let parts: Vec<&str> = message.splitn(4, '|').collect();
    if parts.len() == 4 {
        return (
            Some(parts[0].to_string()),
            parts[3].to_string(),
            parts[1] == "true",
        );
    }
    (None, message.to_string(), true)
}

/// A separate CPAL recorder for short knowledge-Q&A questions.  It intentionally
/// does not share meeting recording state, so cancelling a question cannot affect
/// an ongoing meeting capture.
struct VoiceQuestionRecording {
    session_id: Uuid,
    turn_id: Uuid,
    path: PathBuf,
    sample_rate: u32,
    channels: u16,
    samples_written: Arc<Mutex<u64>>,
    peak_level: Arc<Mutex<f32>>,
    limit_reached: Arc<AtomicBool>,
    writer: SharedWriter,
    stream: Stream,
}

#[derive(Default)]
struct VoiceQuestionRecorderState {
    active: Mutex<Option<VoiceQuestionRecording>>,
    starting: AtomicBool,
}

#[derive(Debug, Serialize)]
struct VoiceQuestionRecordingStart {
    session_id: String,
    turn_id: String,
    started_at: String,
    max_duration_seconds: u64,
}

#[derive(Debug, Serialize)]
struct VoiceQuestionRecordingStatus {
    recording: bool,
    duration_ms: u64,
    volume: f32,
    max_duration_seconds: u64,
}

#[derive(Debug, Serialize)]
struct VoiceQuestionRecordingResult {
    session_id: String,
    turn_id: String,
    sha256: String,
    duration_ms: u64,
    has_voice: bool,
}

fn runtime_mode() -> RuntimeMode {
    if cfg!(debug_assertions) {
        RuntimeMode::DevLocal
    } else {
        RuntimeMode::UsbLicense
    }
}

fn authorization_state_from_code(code: &str) -> AuthorizationState {
    match code {
        "USB_NOT_FOUND" => AuthorizationState::UsbMissing,
        "USB_LICENSE_MISSING" | "USB_LICENSE_INVALID" | "USB_FORMAT_UNSUPPORTED" => {
            AuthorizationState::LicenseDamaged
        }
        "USB_SIGNATURE_INVALID" => AuthorizationState::LicenseUnauthorized,
        "USB_DEVICE_MISMATCH" | "USB_UNSUPPORTED_DEVICE" => AuthorizationState::HardwareMismatch,
        "APP_NOT_ON_LICENSED_USB" => AuthorizationState::ProgramOutsideUsb,
        "APP_INTEGRITY_FAILED"
        | "APP_INTEGRITY_CHECK_FAILED"
        | "APP_MANIFEST_MISSING"
        | "APP_MANIFEST_SIGNATURE_INVALID" => AuthorizationState::IntegrityFailed,
        "BOOT_SESSION_INVALID" | "BOOT_SESSION_REQUIRED" => AuthorizationState::SessionUnavailable,
        _ => AuthorizationState::LicenseUnauthorized,
    }
}

fn authorization_message(state: &AuthorizationState) -> &'static str {
    match state {
        AuthorizationState::Authorized => "授权校验通过。",
        AuthorizationState::UsbMissing => "未检测到授权U盘。",
        AuthorizationState::LicenseUnauthorized => "U盘未授权。",
        AuthorizationState::LicenseDamaged => "授权文件损坏。",
        AuthorizationState::HardwareMismatch => "硬件指纹不匹配。",
        AuthorizationState::ProgramOutsideUsb => "程序不在原授权U盘目录运行。",
        AuthorizationState::IntegrityFailed => "程序文件被篡改、完整性失效。",
        AuthorizationState::SessionUnavailable => "服务端授权校验未通过。",
        AuthorizationState::InvalidRuntimeMode => "客户端运行模式无效。",
    }
}

fn startup_status() -> StartupStatus {
    let mode = runtime_mode();
    if matches!(mode, RuntimeMode::DevLocal) {
        return StartupStatus {
            mode,
            authorization: AuthorizationState::Authorized,
            business_allowed: true,
            message: "本地开发模式已启用。".to_string(),
        };
    }
    match validate_release_usb() {
        Ok(()) => StartupStatus {
            mode,
            authorization: AuthorizationState::Authorized,
            business_allowed: true,
            message: "授权校验通过。".to_string(),
        },
        Err(code) => {
            let authorization = authorization_state_from_code(&code);
            StartupStatus {
                mode,
                message: authorization_message(&authorization).to_string(),
                authorization,
                business_allowed: false,
            }
        }
    }
}

fn ensure_business_access() -> Result<(), String> {
    let status = startup_status();
    if status.business_allowed {
        Ok(())
    } else {
        Err(format!(
            "AUTHORIZATION_REQUIRED|false|403|{}",
            status.message
        ))
    }
}

fn state_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let directory = portable_mutable_root(app, "state")?;
    std::fs::create_dir_all(&directory)
        .map_err(|error| format!("无法创建应用数据目录：{error}"))?;
    Ok(directory.join("latest-audio-upload.json"))
}

fn history_path(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    Ok(state_path(app)?
        .parent()
        .ok_or_else(|| "应用数据目录无效".to_string())?
        .join("audio-files.json"))
}

fn audio_records_lock() -> &'static Mutex<()> {
    AUDIO_RECORDS_LOCK.get_or_init(|| Mutex::new(()))
}

fn decode_audio_records(payload: &[u8]) -> Result<(Vec<AudioRecord>, bool), serde_json::Error> {
    match serde_json::from_slice(payload) {
        Ok(records) => Ok((records, false)),
        Err(original_error) => {
            // Older builds could interleave two read-modify-write operations and
            // leave duplicate closing brackets after an otherwise complete array.
            // Recover only that narrowly defined suffix; arbitrary trailing data
            // must continue to be treated as corruption.
            let mut stream =
                serde_json::Deserializer::from_slice(payload).into_iter::<Vec<AudioRecord>>();
            let Some(Ok(records)) = stream.next() else {
                return Err(original_error);
            };
            let trailing = &payload[stream.byte_offset()..];
            if trailing
                .iter()
                .all(|byte| byte.is_ascii_whitespace() || *byte == b']')
                && trailing.iter().any(|byte| *byte == b']')
            {
                Ok((records, true))
            } else {
                Err(original_error)
            }
        }
    }
}

fn load_audio_records(path: &Path) -> Result<Vec<AudioRecord>, String> {
    let payload = std::fs::read(path).map_err(|error| format!("无法读取音频记录：{error}"))?;
    let (records, repaired) =
        decode_audio_records(&payload).map_err(|error| format!("音频记录已损坏：{error}"))?;
    if repaired {
        let repaired_payload = serde_json::to_vec_pretty(&records)
            .map_err(|error| format!("无法修复音频记录：{error}"))?;
        std::fs::write(path, repaired_payload)
            .map_err(|error| format!("无法修复音频记录：{error}"))?;
    }
    Ok(records)
}

fn repair_audio_history_on_startup(app: &tauri::AppHandle) {
    let Ok(_guard) = audio_records_lock().lock() else {
        return;
    };
    let Ok(path) = history_path(app) else {
        return;
    };
    let mut records = if path.exists() {
        match load_audio_records(&path) {
            Ok(records) => records,
            Err(_) => return,
        }
    } else {
        Vec::new()
    };
    let Ok(latest_path) = state_path(app) else {
        return;
    };
    let Ok(payload) = std::fs::read(&latest_path) else {
        return;
    };
    let Ok(mut latest) = serde_json::from_slice::<AudioRecord>(&payload) else {
        return;
    };
    if records
        .iter()
        .any(|record| record.idempotency_key == latest.idempotency_key)
    {
        return;
    }

    if matches!(&latest.upload_status, UploadStatus::Pending) {
        latest.retryable = true;
        latest.error_code = Some("LOCAL_STATE_RECOVERED".to_string());
        latest.error_message = Some("录音记录已恢复，请使用原幂等键重试上传".to_string());
        latest.updated_at = Local::now().to_rfc3339_opts(SecondsFormat::Millis, false);
        if let Ok(payload) = serde_json::to_vec_pretty(&latest) {
            let _ = std::fs::write(&latest_path, payload);
        }
    }
    records.insert(0, latest);
    if let Ok(payload) = serde_json::to_vec_pretty(&records) {
        let _ = std::fs::write(path, payload);
    }
}

fn save_audio_record(app: &tauri::AppHandle, record: &AudioRecord) -> Result<(), String> {
    let _guard = audio_records_lock()
        .lock()
        .map_err(|_| "音频记录锁异常".to_string())?;
    let payload = serde_json::to_vec_pretty(record)
        .map_err(|error| format!("无法序列化上传状态：{error}"))?;
    std::fs::write(state_path(app)?, payload)
        .map_err(|error| format!("无法持久化上传状态：{error}"))?;

    let path = history_path(app)?;
    let mut records: Vec<AudioRecord> = if path.exists() {
        load_audio_records(&path)?
    } else {
        Vec::new()
    };
    records.retain(|item| item.idempotency_key != record.idempotency_key);
    records.insert(0, record.clone());
    let payload = serde_json::to_vec_pretty(&records)
        .map_err(|error| format!("无法序列化音频记录：{error}"))?;
    std::fs::write(path, payload).map_err(|error| format!("无法保存音频记录：{error}"))
}

fn recordings_dir(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let directory = portable_mutable_root(app, "data/audio")?;
    std::fs::create_dir_all(&directory).map_err(|error| format!("无法创建录音目录：{error}"))?;
    Ok(directory)
}

/// Resolve only the controlled voice-Q&A storage roots.  The caller receives an
/// opaque ID, never an arbitrary path supplied by the webview.
fn voice_qa_dir(app: &tauri::AppHandle, leaf: &str) -> Result<PathBuf, String> {
    #[cfg(not(debug_assertions))]
    let directory = portable_mutable_root(app, &format!("temp/voice-qa/{leaf}"))?;
    #[cfg(debug_assertions)]
    let directory = app
        .path()
        .app_local_data_dir()
        .map_err(|_| "VOICE_STORAGE_UNAVAILABLE|false|0|无法取得开发模式语音目录".to_string())?
        .join("voice-qa")
        .join(leaf);
    std::fs::create_dir_all(&directory)
        .map_err(|_| "VOICE_STORAGE_UNAVAILABLE|false|0|语音问答存储目录不可用".to_string())?;
    Ok(directory)
}

fn safe_voice_id(value: &str, field: &str) -> Result<Uuid, String> {
    Uuid::parse_str(value.trim())
        .map_err(|_| format!("INVALID_VOICE_QA_ID|false|400|{field} 必须是有效的会话标识"))
}

fn voice_question_path(
    app: &tauri::AppHandle,
    session_id: Uuid,
    turn_id: Uuid,
) -> Result<PathBuf, String> {
    let directory = voice_qa_dir(app, "questions")?;
    let prefix = format!("{session_id}_{turn_id}_");
    let mut entries = std::fs::read_dir(&directory)
        .map_err(|_| "VOICE_STORAGE_UNAVAILABLE|false|0|无法读取语音问题目录".to_string())?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.is_file()
                && path.extension().and_then(|value| value.to_str()) == Some("wav")
                && path
                    .file_name()
                    .and_then(|value| value.to_str())
                    .is_some_and(|name| name.starts_with(&prefix))
        })
        .collect::<Vec<_>>();
    entries.sort();
    entries
        .pop()
        .ok_or_else(|| "VOICE_QUESTION_NOT_FOUND|false|404|本地语音问题不存在".to_string())
}

fn voice_question_filename(session_id: Uuid, turn_id: Uuid, timestamp: &str) -> String {
    format!("{session_id}_{turn_id}_{timestamp}.wav")
}

fn voice_answer_path(app: &tauri::AppHandle, turn_id: Uuid) -> Result<PathBuf, String> {
    Ok(voice_qa_dir(app, "answers")?.join(format!("{turn_id}.wav")))
}

fn safe_recording_audio_key(idempotency_key: &str) -> Result<Uuid, String> {
    let Some(raw_id) = idempotency_key.strip_prefix("audio-upload-") else {
        return Err("INVALID_RECORDING_AUDIO_ID".to_string());
    };
    Uuid::parse_str(raw_id).map_err(|_| "INVALID_RECORDING_AUDIO_ID".to_string())
}

/// Meeting recordings are addressed by their opaque upload idempotency key.
/// The local state file is treated as untrusted input and the resolved file must
/// still live under the currently authorized recording directory.
fn recording_audio_path(app: &tauri::AppHandle, idempotency_key: &str) -> Result<PathBuf, String> {
    safe_recording_audio_key(idempotency_key)?;
    let records: Vec<AudioRecord> = {
        let _guard = audio_records_lock()
            .lock()
            .map_err(|_| "RECORDING_AUDIO_UNAVAILABLE".to_string())?;
        let path = history_path(app)?;
        if path.exists() {
            load_audio_records(&path).map_err(|_| "RECORDING_AUDIO_UNAVAILABLE".to_string())?
        } else {
            Vec::new()
        }
    };
    let record = records
        .into_iter()
        .find(|item| item.idempotency_key == idempotency_key)
        .ok_or_else(|| "RECORDING_AUDIO_NOT_FOUND".to_string())?;
    let root = recordings_dir(app)?
        .canonicalize()
        .map_err(|_| "RECORDING_AUDIO_UNAVAILABLE".to_string())?;
    let path = PathBuf::from(record.local_path)
        .canonicalize()
        .map_err(|_| "RECORDING_AUDIO_NOT_FOUND".to_string())?;
    if path.extension().and_then(|value| value.to_str()) != Some("wav") || !path.starts_with(root) {
        return Err("RECORDING_AUDIO_UNAVAILABLE".to_string());
    }
    Ok(path)
}

fn secure_export_path(app: &tauri::AppHandle, export_id: Uuid) -> Result<PathBuf, String> {
    Ok(portable_mutable_root(app, "data/exports")?.join(format!("{export_id}.zip")))
}

fn portable_mutable_root(_app: &tauri::AppHandle, relative: &str) -> Result<PathBuf, String> {
    #[cfg(not(debug_assertions))]
    {
        ensure_business_access()?;
        let executable = std::env::current_exe().map_err(|_| "USB_NOT_FOUND".to_string())?;
        let product_root = executable
            .ancestors()
            .find(|path| {
                path.file_name().and_then(|value| value.to_str()) == Some("KnowledgeVault")
            })
            .ok_or_else(|| "APP_NOT_ON_LICENSED_USB".to_string())?;
        let directory = product_root.join("vault").join(relative);
        std::fs::create_dir_all(&directory).map_err(|_| "USB_READ_ONLY".to_string())?;
        return Ok(directory);
    }
    #[cfg(debug_assertions)]
    {
        let directory = _app
            .path()
            .app_local_data_dir()
            .map_err(|error| format!("无法取得应用数据目录：{error}"))?
            .join(relative.replace('/', "-"));
        std::fs::create_dir_all(&directory)
            .map_err(|error| format!("无法创建应用数据目录：{error}"))?;
        Ok(directory)
    }
}

async fn create_meeting(device_name: &str, started_at: &str) -> Result<String, String> {
    let response = add_identity_headers(
        api_client()?
            .post(format!("{}/api/v1/meetings", api_base_url()))
            .json(&json!({
                "project_id": default_project_id(),
                "source_type": "meeting",
                "started_at": started_at,
                "ended_at": Value::Null,
                "source_timezone": "Asia/Shanghai",
                "classification": "L2",
                "capture_device_id": device_name,
                "client_version": env!("CARGO_PKG_VERSION"),
                "participants": []
            })),
    )
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|创建会议失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if status != reqwest::StatusCode::CREATED || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    envelope
        .data
        .get("id")
        .and_then(Value::as_str)
        .map(ToOwned::to_owned)
        .ok_or_else(|| "INVALID_RESPONSE|false|201|创建会议响应缺少 data.id".to_string())
}

fn build_stream_i16(
    device: &cpal::Device,
    config: &StreamConfig,
    writer: SharedWriter,
    paused: Arc<AtomicBool>,
    samples: Arc<Mutex<u64>>,
) -> Result<Stream, String> {
    device
        .build_input_stream(
            config,
            move |data: &[i16], _| write_samples(data.iter().copied(), &writer, &paused, &samples),
            |error| eprintln!("audio input stream error: {error}"),
            None,
        )
        .map_err(|error| format!("创建 i16 录音流失败：{error}"))
}

fn build_stream_u16(
    device: &cpal::Device,
    config: &StreamConfig,
    writer: SharedWriter,
    paused: Arc<AtomicBool>,
    samples: Arc<Mutex<u64>>,
) -> Result<Stream, String> {
    device
        .build_input_stream(
            config,
            move |data: &[u16], _| {
                write_samples(
                    data.iter().map(|sample| (*sample as i32 - 32768) as i16),
                    &writer,
                    &paused,
                    &samples,
                )
            },
            |error| eprintln!("audio input stream error: {error}"),
            None,
        )
        .map_err(|error| format!("创建 u16 录音流失败：{error}"))
}

fn build_stream_f32(
    device: &cpal::Device,
    config: &StreamConfig,
    writer: SharedWriter,
    paused: Arc<AtomicBool>,
    samples: Arc<Mutex<u64>>,
) -> Result<Stream, String> {
    device
        .build_input_stream(
            config,
            move |data: &[f32], _| {
                write_samples(
                    data.iter()
                        .map(|sample| (sample.clamp(-1.0, 1.0) * i16::MAX as f32) as i16),
                    &writer,
                    &paused,
                    &samples,
                )
            },
            |error| eprintln!("audio input stream error: {error}"),
            None,
        )
        .map_err(|error| format!("创建 f32 录音流失败：{error}"))
}

fn write_samples<I>(
    data: I,
    writer: &SharedWriter,
    paused: &Arc<AtomicBool>,
    samples: &Arc<Mutex<u64>>,
) where
    I: IntoIterator<Item = i16>,
{
    if paused.load(Ordering::Relaxed) {
        return;
    }
    if let Ok(mut writer_guard) = writer.lock() {
        if let Some(writer) = writer_guard.as_mut() {
            let mut written = 0_u64;
            for sample in data {
                if writer.write_sample(sample).is_ok() {
                    written += 1;
                }
            }
            if let Ok(mut count) = samples.lock() {
                *count += written;
            }
        }
    }
}

fn write_voice_samples<I>(
    data: I,
    writer: &SharedWriter,
    samples: &Arc<Mutex<u64>>,
    peak_level: &Arc<Mutex<f32>>,
    max_samples: u64,
    limit_reached: &Arc<AtomicBool>,
) where
    I: IntoIterator<Item = i16>,
{
    if let Ok(mut writer_guard) = writer.lock() {
        if let Some(writer) = writer_guard.as_mut() {
            let mut written = 0_u64;
            let mut peak = 0_f32;
            let current_samples = samples.lock().map(|count| *count).unwrap_or(max_samples);
            for sample in data {
                if current_samples.saturating_add(written) >= max_samples {
                    limit_reached.store(true, Ordering::Release);
                    break;
                }
                peak = peak.max((sample as f32).abs() / i16::MAX as f32);
                if writer.write_sample(sample).is_ok() {
                    written += 1;
                }
            }
            if let Ok(mut count) = samples.lock() {
                *count += written;
            }
            if let Ok(mut current_peak) = peak_level.lock() {
                // Retain a short-lived peak rather than a permanent raw sample.
                *current_peak = peak.max(*current_peak * 0.8);
            }
        }
    }
}

fn build_voice_stream_i16(
    device: &cpal::Device,
    config: &StreamConfig,
    writer: SharedWriter,
    samples: Arc<Mutex<u64>>,
    peak_level: Arc<Mutex<f32>>,
    max_samples: u64,
    limit_reached: Arc<AtomicBool>,
) -> Result<Stream, String> {
    device
        .build_input_stream(
            config,
            move |data: &[i16], _| {
                write_voice_samples(
                    data.iter().copied(),
                    &writer,
                    &samples,
                    &peak_level,
                    max_samples,
                    &limit_reached,
                )
            },
            |_| {},
            None,
        )
        .map_err(|_| "MICROPHONE_BUSY|false|0|麦克风被占用或系统拒绝访问".to_string())
}

fn build_voice_stream_u16(
    device: &cpal::Device,
    config: &StreamConfig,
    writer: SharedWriter,
    samples: Arc<Mutex<u64>>,
    peak_level: Arc<Mutex<f32>>,
    max_samples: u64,
    limit_reached: Arc<AtomicBool>,
) -> Result<Stream, String> {
    device
        .build_input_stream(
            config,
            move |data: &[u16], _| {
                write_voice_samples(
                    data.iter().map(|sample| (*sample as i32 - 32768) as i16),
                    &writer,
                    &samples,
                    &peak_level,
                    max_samples,
                    &limit_reached,
                )
            },
            |_| {},
            None,
        )
        .map_err(|_| "MICROPHONE_BUSY|false|0|麦克风被占用或系统拒绝访问".to_string())
}

fn build_voice_stream_f32(
    device: &cpal::Device,
    config: &StreamConfig,
    writer: SharedWriter,
    samples: Arc<Mutex<u64>>,
    peak_level: Arc<Mutex<f32>>,
    max_samples: u64,
    limit_reached: Arc<AtomicBool>,
) -> Result<Stream, String> {
    device
        .build_input_stream(
            config,
            move |data: &[f32], _| {
                write_voice_samples(
                    data.iter()
                        .map(|sample| (sample.clamp(-1.0, 1.0) * i16::MAX as f32) as i16),
                    &writer,
                    &samples,
                    &peak_level,
                    max_samples,
                    &limit_reached,
                )
            },
            |_| {},
            None,
        )
        .map_err(|_| "MICROPHONE_BUSY|false|0|麦克风被占用或系统拒绝访问".to_string())
}

#[tauri::command]
fn list_audio_devices() -> Result<Vec<AudioDevice>, String> {
    let host = cpal::default_host();
    let default_name = host
        .default_input_device()
        .and_then(|device| device.name().ok());
    let devices = host
        .input_devices()
        .map_err(|error| format!("无法枚举麦克风设备：{error}"))?
        .enumerate()
        .filter_map(|(index, device)| {
            let name = device.name().ok()?;
            Some(AudioDevice {
                id: index.to_string(),
                is_default: default_name.as_deref() == Some(name.as_str()),
                name,
            })
        })
        .collect();
    Ok(devices)
}

#[tauri::command]
fn get_voice_question_recording_status(
    state: State<'_, VoiceQuestionRecorderState>,
) -> Result<VoiceQuestionRecordingStatus, String> {
    ensure_business_access()?;
    let guard = state
        .active
        .lock()
        .map_err(|_| "录音状态锁异常".to_string())?;
    let Some(recording) = guard.as_ref() else {
        return Ok(VoiceQuestionRecordingStatus {
            recording: false,
            duration_ms: 0,
            volume: 0.0,
            max_duration_seconds: MAX_VOICE_QUESTION_SECONDS,
        });
    };
    let samples = *recording
        .samples_written
        .lock()
        .map_err(|_| "录音状态锁异常")?;
    let denominator = u64::from(recording.sample_rate) * u64::from(recording.channels.max(1));
    let duration_ms = samples.saturating_mul(1_000) / denominator.max(1);
    let volume = *recording.peak_level.lock().map_err(|_| "录音状态锁异常")?;
    Ok(VoiceQuestionRecordingStatus {
        recording: !recording.limit_reached.load(Ordering::Acquire),
        duration_ms: duration_ms.min(MAX_VOICE_QUESTION_SECONDS * 1_000),
        volume: volume.clamp(0.0, 1.0),
        max_duration_seconds: MAX_VOICE_QUESTION_SECONDS,
    })
}

#[tauri::command]
async fn start_voice_question_recording(
    app: tauri::AppHandle,
    state: State<'_, VoiceQuestionRecorderState>,
    session_id: String,
    turn_id: String,
    device_id: Option<String>,
) -> Result<VoiceQuestionRecordingStart, String> {
    ensure_business_access()?;
    let session_id = safe_voice_id(&session_id, "会话 ID")?;
    let turn_id = safe_voice_id(&turn_id, "轮次 ID")?;
    if state
        .starting
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err(
            "VOICE_RECORDING_IN_PROGRESS|false|409|正在启动语音录制，请勿重复操作".to_string(),
        );
    }
    let _starting_guard = StartingGuard(&state.starting);
    if state.active.lock().map_err(|_| "录音状态锁异常")?.is_some() {
        return Err("VOICE_RECORDING_IN_PROGRESS|false|409|当前语音录制尚未结束".to_string());
    }

    let host = cpal::default_host();
    let device = if let Some(id) = device_id {
        let index = id
            .parse::<usize>()
            .map_err(|_| "INVALID_MICROPHONE|false|400|所选麦克风标识无效".to_string())?;
        host.input_devices()
            .map_err(|_| "MICROPHONE_UNAVAILABLE|false|0|无法枚举麦克风设备".to_string())?
            .nth(index)
            .ok_or_else(|| "MICROPHONE_UNAVAILABLE|false|0|所选麦克风已断开".to_string())?
    } else {
        host.default_input_device().ok_or_else(|| {
            "MICROPHONE_UNAVAILABLE|false|0|未检测到可用麦克风，请连接设备并检查权限".to_string()
        })?
    };
    let supported = device.default_input_config().map_err(|_| {
        "MICROPHONE_PERMISSION_DENIED|false|0|无法访问麦克风，请检查系统权限或设备占用".to_string()
    })?;
    let sample_format = supported.sample_format();
    let config: StreamConfig = supported.into();
    let timestamp = Local::now().format("%Y%m%dT%H%M%S%3f").to_string();
    let path = voice_qa_dir(&app, "questions")?
        .join(voice_question_filename(session_id, turn_id, &timestamp));
    let writer = WavWriter::create(
        &path,
        WavSpec {
            channels: config.channels,
            sample_rate: config.sample_rate.0,
            bits_per_sample: 16,
            sample_format: WavSampleFormat::Int,
        },
    )
    .map_err(|_| "VOICE_STORAGE_UNAVAILABLE|false|0|无法创建语音问题 WAV 文件".to_string())?;
    let writer: SharedWriter = Arc::new(Mutex::new(Some(writer)));
    let samples_written = Arc::new(Mutex::new(0_u64));
    let peak_level = Arc::new(Mutex::new(0_f32));
    let max_samples = u64::from(config.sample_rate.0)
        * u64::from(config.channels.max(1))
        * MAX_VOICE_QUESTION_SECONDS;
    let limit_reached = Arc::new(AtomicBool::new(false));
    let stream = match sample_format {
        SampleFormat::I16 => build_voice_stream_i16(
            &device,
            &config,
            writer.clone(),
            samples_written.clone(),
            peak_level.clone(),
            max_samples,
            limit_reached.clone(),
        ),
        SampleFormat::U16 => build_voice_stream_u16(
            &device,
            &config,
            writer.clone(),
            samples_written.clone(),
            peak_level.clone(),
            max_samples,
            limit_reached.clone(),
        ),
        SampleFormat::F32 => build_voice_stream_f32(
            &device,
            &config,
            writer.clone(),
            samples_written.clone(),
            peak_level.clone(),
            max_samples,
            limit_reached.clone(),
        ),
        _ => Err("MICROPHONE_UNAVAILABLE|false|0|当前麦克风格式不受支持".to_string()),
    }?;
    stream
        .play()
        .map_err(|_| "MICROPHONE_BUSY|false|0|无法启动麦克风录制".to_string())?;
    *state.active.lock().map_err(|_| "录音状态锁异常")? = Some(VoiceQuestionRecording {
        session_id,
        turn_id,
        path,
        sample_rate: config.sample_rate.0,
        channels: config.channels,
        samples_written,
        peak_level,
        limit_reached,
        writer,
        stream,
    });
    Ok(VoiceQuestionRecordingStart {
        session_id: session_id.to_string(),
        turn_id: turn_id.to_string(),
        started_at: Local::now().to_rfc3339_opts(SecondsFormat::Millis, false),
        max_duration_seconds: MAX_VOICE_QUESTION_SECONDS,
    })
}

#[tauri::command]
async fn stop_voice_question_recording(
    app: tauri::AppHandle,
    state: State<'_, VoiceQuestionRecorderState>,
) -> Result<VoiceQuestionRecordingResult, String> {
    ensure_business_access()?;
    let recording = state
        .active
        .lock()
        .map_err(|_| "录音状态锁异常")?
        .take()
        .ok_or_else(|| {
            "VOICE_RECORDING_NOT_ACTIVE|false|409|当前没有进行中的语音录制".to_string()
        })?;
    drop(recording.stream);
    recording
        .writer
        .lock()
        .map_err(|_| "录音状态锁异常")?
        .take()
        .ok_or_else(|| "VOICE_RECORDING_IO_ERROR|false|0|语音问题文件已关闭".to_string())?
        .finalize()
        .map_err(|_| "VOICE_RECORDING_IO_ERROR|false|0|无法完成语音问题 WAV 文件".to_string())?;
    let sample_count = *recording
        .samples_written
        .lock()
        .map_err(|_| "录音状态锁异常")?;
    let denominator = u64::from(recording.sample_rate) * u64::from(recording.channels.max(1));
    let duration_ms = sample_count.saturating_mul(1_000) / denominator.max(1);
    if duration_ms < 500 {
        let _ = std::fs::remove_file(&recording.path);
        return Err("VOICE_AUDIO_TOO_SHORT|false|400|录音时间过短，请重新录制".to_string());
    }
    if duration_ms > MAX_VOICE_QUESTION_SECONDS * 1_000 {
        let _ = std::fs::remove_file(&recording.path);
        return Err("VOICE_AUDIO_TOO_LONG|false|400|录音超过 60 秒限制".to_string());
    }
    let peak = *recording.peak_level.lock().map_err(|_| "录音状态锁异常")?;
    if peak < 0.01 {
        let _ = std::fs::remove_file(&recording.path);
        return Err("VOICE_AUDIO_SILENT|false|400|没有检测到有效声音".to_string());
    }
    let size = std::fs::metadata(&recording.path)
        .map_err(|_| "VOICE_RECORDING_IO_ERROR|false|0|无法读取语音问题文件".to_string())?
        .len();
    if size > MAX_VOICE_QUESTION_BYTES {
        let _ = std::fs::remove_file(&recording.path);
        return Err("VOICE_AUDIO_TOO_LARGE|false|400|语音问题文件超过允许大小".to_string());
    }
    let sha256 = sha256_file(&recording.path)?;
    let _ = app; // The app handle enforces storage resolution above.
    Ok(VoiceQuestionRecordingResult {
        session_id: recording.session_id.to_string(),
        turn_id: recording.turn_id.to_string(),
        sha256,
        duration_ms,
        has_voice: true,
    })
}

#[tauri::command]
fn cancel_voice_question_recording(
    state: State<'_, VoiceQuestionRecorderState>,
) -> Result<(), String> {
    let recording = state
        .active
        .lock()
        .map_err(|_| "录音状态锁异常")?
        .take()
        .ok_or_else(|| {
            "VOICE_RECORDING_NOT_ACTIVE|false|409|当前没有进行中的语音录制".to_string()
        })?;
    drop(recording.stream);
    if let Ok(mut writer) = recording.writer.lock() {
        if let Some(writer) = writer.take() {
            let _ = writer.finalize();
        }
    }
    std::fs::remove_file(&recording.path)
        .map_err(|_| "VOICE_RECORDING_IO_ERROR|false|0|无法取消本次语音录制".to_string())
}

#[tauri::command]
fn get_startup_status() -> StartupStatus {
    startup_status()
}

#[tauri::command]
async fn get_diagnostics() -> Value {
    let startup = startup_status();
    let service = match get_api_value("/health", &vec![]).await {
        Ok(_) => "connected",
        Err(_) => "unavailable",
    };
    json!({
        "runtime_mode": startup.mode,
        "authorization": startup.authorization,
        "business_allowed": startup.business_allowed,
        "client_version": env!("CARGO_PKG_VERSION"),
        "service": service,
        "worker": "unknown",
        "database": if service == "connected" { "healthy" } else { "unknown" },
        "pgvector": "unknown",
        "data_directory": if startup.business_allowed { "writable_check_pending" } else { "blocked" },
        "asr": "configuration_not_exposed",
        "model": "configuration_not_exposed"
    })
}

#[tauri::command]
async fn start_recording(
    app: tauri::AppHandle,
    state: State<'_, RecorderState>,
    device_id: Option<String>,
) -> Result<StartRecordingResult, String> {
    ensure_business_access()?;
    if state
        .starting
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("正在启动录音，请勿重复操作".to_string());
    }
    let _starting_guard = StartingGuard(&state.starting);
    if state.active.lock().map_err(|_| "录音状态锁异常")?.is_some() {
        return Err("已有录音正在进行".to_string());
    }

    let host = cpal::default_host();
    let device = if let Some(id) = device_id {
        let index = id
            .parse::<usize>()
            .map_err(|_| "所选麦克风标识无效，请刷新设备列表".to_string())?;
        host.input_devices()
            .map_err(|error| format!("无法枚举麦克风设备：{error}"))?
            .nth(index)
            .ok_or_else(|| "所选麦克风已断开，请刷新设备列表".to_string())?
    } else {
        host.default_input_device()
            .ok_or_else(|| "未找到可用麦克风，请连接设备并检查系统权限".to_string())?
    };
    let device_name = device
        .name()
        .unwrap_or_else(|_| "windows-microphone".to_string());
    let supported = device
        .default_input_config()
        .map_err(|error| format!("无法读取麦克风配置：{error}"))?;
    let sample_format = supported.sample_format();
    let config: StreamConfig = supported.into();
    let started_at = Local::now().to_rfc3339_opts(SecondsFormat::Secs, false);
    let (meeting_id, remote_created, warning) =
        match create_meeting(&device_name, &started_at).await {
            Ok(meeting_id) => (meeting_id, true, None),
            Err(error) => (
                Uuid::new_v4().to_string(),
                false,
                Some(format!(
                    "服务端不可用，已切换为本地录音：{}",
                    parse_failure(&error).1
                )),
            ),
        };
    let filename = format!(
        "{}_{}.wav",
        meeting_id,
        Local::now().format("%Y%m%dT%H%M%S")
    );
    let path = recordings_dir(&app)?.join(filename);
    let spec = WavSpec {
        channels: config.channels,
        sample_rate: config.sample_rate.0,
        bits_per_sample: 16,
        sample_format: WavSampleFormat::Int,
    };
    let writer = Arc::new(Mutex::new(Some(
        WavWriter::create(&path, spec).map_err(|error| format!("无法创建 WAV：{error}"))?,
    )));
    let paused = Arc::new(AtomicBool::new(false));
    let samples = Arc::new(Mutex::new(0_u64));
    let stream = match sample_format {
        SampleFormat::I16 => build_stream_i16(
            &device,
            &config,
            writer.clone(),
            paused.clone(),
            samples.clone(),
        )?,
        SampleFormat::U16 => build_stream_u16(
            &device,
            &config,
            writer.clone(),
            paused.clone(),
            samples.clone(),
        )?,
        SampleFormat::F32 => build_stream_f32(
            &device,
            &config,
            writer.clone(),
            paused.clone(),
            samples.clone(),
        )?,
        other => return Err(format!("暂不支持麦克风采样格式：{other:?}")),
    };
    stream
        .play()
        .map_err(|error| format!("启动录音失败：{error}"))?;

    let result = StartRecordingResult {
        meeting_id: meeting_id.clone(),
        local_path: path.to_string_lossy().into_owned(),
        started_at: started_at.clone(),
        sample_rate: config.sample_rate.0,
        channels: config.channels,
        offline: !remote_created,
        warning,
    };
    *state.active.lock().map_err(|_| "录音状态锁异常")? = Some(ActiveRecording {
        meeting_id,
        remote_created,
        path,
        idempotency_key: format!("audio-upload-{}", Uuid::new_v4()),
        created_at: started_at,
        capture_device_id: device_name,
        sample_rate: config.sample_rate.0,
        channels: config.channels,
        samples_written: samples,
        paused,
        writer,
        stream,
    });
    Ok(result)
}

#[tauri::command]
fn pause_recording(state: State<'_, RecorderState>) -> Result<(), String> {
    let guard = state.active.lock().map_err(|_| "录音状态锁异常")?;
    let session = guard.as_ref().ok_or_else(|| "当前没有录音".to_string())?;
    session.paused.store(true, Ordering::Relaxed);
    Ok(())
}

#[tauri::command]
fn resume_recording(state: State<'_, RecorderState>) -> Result<(), String> {
    let guard = state.active.lock().map_err(|_| "录音状态锁异常")?;
    let session = guard.as_ref().ok_or_else(|| "当前没有录音".to_string())?;
    session.paused.store(false, Ordering::Relaxed);
    Ok(())
}

fn sha256_file(path: &Path) -> Result<String, String> {
    let file = File::open(path)
        .map_err(|_| "AUDIO_FILE_UNAVAILABLE|false|0|无法读取 WAV 文件".to_string())?;
    let mut reader = BufReader::new(file);
    let mut hasher = Sha256::new();
    let mut buffer = [0_u8; 64 * 1024];
    loop {
        let count = reader
            .read(&mut buffer)
            .map_err(|_| "AUDIO_FILE_UNAVAILABLE|false|0|无法读取 WAV 文件".to_string())?;
        if count == 0 {
            break;
        }
        hasher.update(&buffer[..count]);
    }
    Ok(format!("{:x}", hasher.finalize()))
}

#[tauri::command]
async fn create_voice_qa_session(
    project_id: Option<String>,
    meeting_id: Option<String>,
) -> Result<Value, String> {
    ensure_business_access()?;
    let project_id = project_id
        .filter(|value| !value.trim().is_empty())
        .map(|value| safe_voice_id(&value, "项目 ID").map(|id| id.to_string()))
        .transpose()?;
    let meeting_id = meeting_id
        .filter(|value| !value.trim().is_empty())
        .map(|value| safe_voice_id(&value, "会议 ID").map(|id| id.to_string()))
        .transpose()?;
    post_api_value(
        "/voice-qa/sessions",
        &json!({
            "project_id": project_id,
            "meeting_id": meeting_id,
            "classification_max": "L2",
            "provider_policy": "allow_approved_third_party"
        }),
        None,
    )
    .await
}

#[tauri::command]
async fn start_digital_avatar(
    app: tauri::AppHandle,
    project_id: String,
    authorization_profile_id: String,
) -> Result<Value, String> {
    ensure_business_access()?;
    if app.get_webview_window(DIGITAL_AVATAR_WINDOW_LABEL).is_some() {
        return get_digital_avatar_status(app).await;
    }
    let project_id = validated_uuid(&project_id, "project")?;
    let authorization_profile_id = validated_uuid(&authorization_profile_id, "authorization profile")?;
    let gateway = openavatar_gateway_url()?;
    let webui = openavatar_webui_url()?;
    verify_openavatar_gateway(&gateway).await?;
    verify_openavatar_webui(&webui).await?;
    let runtime_id = Uuid::new_v4().to_string();

    // The credential is one-time and only remains in this command while the
    // new webview receives it through an in-memory initialization script.
    let grant = post_api_value(
        "/digital-avatar/grants",
        &json!({
            "project_id": project_id,
            "authorization_profile_id": authorization_profile_id,
            "runtime_id": runtime_id,
        }),
        None,
    )
    .await?;
    let credential = grant
        .get("credential")
        .and_then(Value::as_str)
        .filter(|value| (32..=256).contains(&value.len()))
        .ok_or_else(|| {
            "DIGITAL_AVATAR_AUTHORIZATION_FAILED|false|0|Digital avatar authorization failed"
                .to_string()
        })?;
    let authorization_profile_version = grant
        .get("authorization_profile_version")
        .and_then(Value::as_u64)
        .filter(|value| *value > 0)
        .ok_or_else(|| {
            "DIGITAL_AVATAR_AUTHORIZATION_FAILED|false|0|Digital avatar authorization failed"
                .to_string()
        })?;
    if grant.get("runtime_id").and_then(Value::as_str) != Some(runtime_id.as_str())
        || grant.get("project_id").and_then(Value::as_str)
            != Some(project_id.to_string().as_str())
        || grant.get("authorization_profile_id").and_then(Value::as_str)
            != Some(authorization_profile_id.to_string().as_str())
    {
        return Err(
            "DIGITAL_AVATAR_AUTHORIZATION_FAILED|false|0|Digital avatar authorization failed"
                .to_string(),
        );
    }
    let script = digital_avatar_authorization_script(credential, &runtime_id)?;
    let runtime = DigitalAvatarRuntime {
        gateway: gateway.clone(),
        runtime_id: runtime_id.clone(),
        project_id: project_id.to_string(),
        authorization_profile_id: authorization_profile_id.to_string(),
        authorization_profile_version,
        refresh_in_progress: Arc::new(AtomicBool::new(false)),
    };
    let cleanup_runtime = runtime.clone();
    let mut launch_url = webui
        .join("/")
        .map_err(|_| "OPENAVATAR_WEBUI_INVALID|false|0|OpenAvatarChat WebUI is invalid".to_string())?;
    launch_url.query_pairs_mut().append_pair("mode", "knowledge-avatar");
    let window = WebviewWindowBuilder::new(&app, DIGITAL_AVATAR_WINDOW_LABEL, WebviewUrl::External(launch_url))
        .title("OpenAvatarChat · 3D 数字人")
        .inner_size(1180.0, 780.0)
        .min_inner_size(820.0, 560.0)
        .initialization_script(script)
        .build()
        .map_err(|_| "OPENAVATAR_LAUNCH_FAILED|false|0|OpenAvatarChat launch failed".to_string())?;
    window.on_window_event(move |event| {
        if matches!(event, WindowEvent::Destroyed) {
            if let Ok(mut active) = digital_avatar_runtime_store().lock() {
                if active
                    .as_ref()
                    .is_some_and(|current| current.runtime_id == cleanup_runtime.runtime_id)
                {
                    *active = None;
                }
            }
            let runtime = cleanup_runtime.clone();
            tauri::async_runtime::spawn(async move {
                end_digital_avatar_runtime(&runtime).await;
            });
        }
    });
    let mut active = digital_avatar_runtime_store()
        .lock()
        .map_err(|_| "OPENAVATAR_LAUNCH_FAILED|false|0|OpenAvatarChat launch failed".to_string())?;
    *active = Some(runtime);
    Ok(json!({"status": "connecting"}))
}

#[tauri::command]
async fn get_digital_avatar_status(app: tauri::AppHandle) -> Result<Value, String> {
    if app.get_webview_window(DIGITAL_AVATAR_WINDOW_LABEL).is_none() {
        if let Ok(mut active) = digital_avatar_runtime_store().lock() {
            *active = None;
        }
        return Ok(json!({"status": "idle"}));
    }
    let runtime = digital_avatar_runtime_store()
        .lock()
        .ok()
        .and_then(|active| active.clone());
    let Some(runtime) = runtime else {
        // A surviving child window without its in-memory runtime context cannot
        // prove gateway connectivity or safely retain a one-time credential.
        return Ok(json!({"status": "disconnected"}));
    };
    match digital_avatar_runtime_status(&runtime).await {
        Ok(status) if status == "refresh_required" => {
            if runtime.refresh_in_progress.swap(true, Ordering::AcqRel) {
                return Ok(json!({"status": "connecting"}));
            }
            match refresh_digital_avatar_runtime(&runtime).await {
                Ok(()) => {
                    runtime.refresh_in_progress.store(false, Ordering::Release);
                    Ok(json!({"status": "connected"}))
                }
                Err(error) => {
                    end_digital_avatar_runtime(&runtime).await;
                    if let Ok(mut active) = digital_avatar_runtime_store().lock() {
                        if active
                            .as_ref()
                            .is_some_and(|current| current.runtime_id == runtime.runtime_id)
                        {
                            *active = None;
                        }
                    }
                    if let Some(window) = app.get_webview_window(DIGITAL_AVATAR_WINDOW_LABEL) {
                        let _ = window.close();
                    }
                    let status = if error.starts_with("USB_NOT_FOUND|") {
                        "usb_removed"
                    } else {
                        "authorization_expired"
                    };
                    Ok(json!({"status": status}))
                }
            }
        }
        Ok(status) => Ok(json!({"status": status})),
        Err(_) => Ok(json!({"status": "disconnected"})),
    }
}

#[tauri::command]
async fn end_digital_avatar(app: tauri::AppHandle) -> Result<Value, String> {
    let runtime = digital_avatar_runtime_store()
        .lock()
        .ok()
        .and_then(|mut active| active.take());
    if let Some(window) = app.get_webview_window(DIGITAL_AVATAR_WINDOW_LABEL) {
        window
            .close()
            .map_err(|_| "OPENAVATAR_LAUNCH_FAILED|false|0|OpenAvatarChat close failed".to_string())?;
    }
    if let Some(runtime) = runtime.as_ref() {
        end_digital_avatar_runtime(runtime).await;
    }
    Ok(json!({"status": "idle"}))
}

#[tauri::command]
async fn get_voice_qa_session(session_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let session_id = safe_voice_id(&session_id, "会话 ID")?;
    get_api_value(&format!("/voice-qa/sessions/{session_id}"), &vec![]).await
}

#[tauri::command]
async fn end_voice_qa_session(session_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let session_id = safe_voice_id(&session_id, "会话 ID")?;
    post_api_value(
        &format!("/voice-qa/sessions/{session_id}/end"),
        &json!({}),
        None,
    )
    .await
}

#[tauri::command]
async fn submit_voice_question(
    app: tauri::AppHandle,
    session_id: String,
    turn_id: String,
    sha256: String,
    duration_ms: u64,
) -> Result<Value, String> {
    ensure_business_access()?;
    let session_id = safe_voice_id(&session_id, "会话 ID")?;
    let turn_id = safe_voice_id(&turn_id, "轮次 ID")?;
    if sha256.len() != 64 || !sha256.bytes().all(|value| value.is_ascii_hexdigit()) {
        return Err("INVALID_VOICE_SHA256|false|400|语音问题完整性校验值无效".to_string());
    }
    if !(500..=MAX_VOICE_QUESTION_SECONDS * 1_000).contains(&duration_ms) {
        return Err("INVALID_VOICE_DURATION|false|400|语音问题时长无效，请重新录制".to_string());
    }
    let path = voice_question_path(&app, session_id, turn_id)?;
    let size = std::fs::metadata(&path)
        .map_err(|_| "VOICE_QUESTION_NOT_FOUND|false|404|本地语音问题不存在".to_string())?
        .len();
    if size == 0 || size > MAX_VOICE_QUESTION_BYTES {
        return Err("INVALID_VOICE_WAV|false|400|语音问题文件大小无效".to_string());
    }
    if sha256_file(&path)? != sha256.to_ascii_lowercase() {
        return Err(
            "VOICE_AUDIO_HASH_MISMATCH|false|400|语音问题完整性校验失败，请重新录制".to_string(),
        );
    }
    let file = tokio::fs::File::open(&path)
        .await
        .map_err(|_| "VOICE_QUESTION_NOT_FOUND|false|404|本地语音问题不存在".to_string())?;
    let filename = path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("voice-question.wav")
        .to_string();
    // ReaderStream keeps question audio out of a single in-memory buffer.
    let part = multipart::Part::stream_with_length(
        reqwest::Body::wrap_stream(ReaderStream::new(file)),
        size,
    )
    .file_name(filename)
    .mime_str("audio/wav")
    .map_err(|_| "VOICE_UPLOAD_FAILED|true|0|无法准备语音问题上传".to_string())?;
    let form = multipart::Form::new()
        .part("file", part)
        .text("sha256", sha256.to_ascii_lowercase())
        .text("client_duration_ms", duration_ms.to_string())
        .text("client_version", env!("CARGO_PKG_VERSION").to_string());
    let idempotency_key = format!("voice-qa-{session_id}-{turn_id}");
    let response = add_identity_headers(
        api_client()?
            .post(format!(
                "{}/api/v1/voice-qa/sessions/{session_id}/turns",
                api_base_url()
            ))
            .header("Idempotency-Key", idempotency_key)
            .multipart(form),
    )
    .send()
    .await
    .map_err(|_| safe_network_error("提交语音问题失败"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

#[tauri::command]
async fn get_voice_qa_turn(turn_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let turn_id = safe_voice_id(&turn_id, "轮次 ID")?;
    get_api_value(&format!("/voice-qa/turns/{turn_id}"), &vec![]).await
}

#[tauri::command]
async fn cancel_voice_qa_turn(turn_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let turn_id = safe_voice_id(&turn_id, "轮次 ID")?;
    post_api_value(
        &format!("/voice-qa/turns/{turn_id}/cancel"),
        &json!({}),
        None,
    )
    .await
}

#[tauri::command]
async fn retry_voice_qa_turn(turn_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let turn_id = safe_voice_id(&turn_id, "轮次 ID")?;
    post_api_value(
        &format!("/voice-qa/turns/{turn_id}/retry"),
        &json!({}),
        Some(format!("voice-qa-retry-{turn_id}")),
    )
    .await
}

#[tauri::command]
async fn get_voice_answer_audio(app: tauri::AppHandle, turn_id: String) -> Result<String, String> {
    ensure_business_access()?;
    let turn_id = safe_voice_id(&turn_id, "轮次 ID")?;
    let destination = voice_answer_path(&app, turn_id)?;
    let cached = File::open(&destination)
        .and_then(|mut file| {
            let mut header = [0_u8; 12];
            file.read_exact(&mut header)?;
            Ok(header)
        })
        .is_ok_and(|header| &header[0..4] == b"RIFF" && &header[8..12] == b"WAVE");
    if cached {
        return Ok(turn_id.to_string());
    }
    let temporary = destination.with_extension("downloading");
    let response = add_identity_headers(api_client()?.get(format!(
        "{}/api/v1/voice-qa/turns/{turn_id}/answer-audio",
        api_base_url()
    )))
    .send()
    .await
    .map_err(|_| safe_network_error("获取回答语音失败"))?;
    if !response.status().is_success() {
        let (status, envelope) = decode_response(response).await?;
        return Err(api_failure(status, &envelope));
    }
    let mut source = response;
    let mut output = File::create(&temporary)
        .map_err(|_| "VOICE_STORAGE_UNAVAILABLE|false|0|无法写入回答语音缓存".to_string())?;
    let mut written = 0_u64;
    while let Some(chunk) = source
        .chunk()
        .await
        .map_err(|_| safe_network_error("下载回答语音失败"))?
    {
        written = written.saturating_add(chunk.len() as u64);
        if written > MAX_VOICE_QUESTION_BYTES {
            let _ = std::fs::remove_file(&temporary);
            return Err("VOICE_ANSWER_AUDIO_INVALID|false|0|回答语音文件超过允许大小".to_string());
        }
        output
            .write_all(&chunk)
            .map_err(|_| "VOICE_STORAGE_UNAVAILABLE|false|0|无法写入回答语音缓存".to_string())?;
    }
    output
        .flush()
        .map_err(|_| "VOICE_STORAGE_UNAVAILABLE|false|0|无法完成回答语音缓存".to_string())?;
    let mut header = [0_u8; 12];
    let valid_wav = File::open(&temporary)
        .and_then(|mut file| file.read_exact(&mut header))
        .is_ok()
        && &header[0..4] == b"RIFF"
        && &header[8..12] == b"WAVE";
    if !valid_wav {
        let _ = std::fs::remove_file(&temporary);
        return Err("VOICE_ANSWER_AUDIO_INVALID|false|0|回答语音格式无效".to_string());
    }
    std::fs::rename(&temporary, &destination)
        .map_err(|_| "VOICE_STORAGE_UNAVAILABLE|false|0|无法保存回答语音缓存".to_string())?;
    // The frontend converts this opaque key to the platform-specific controlled protocol URL.
    Ok(turn_id.to_string())
}

fn voice_audio_protocol_response(
    app: &tauri::AppHandle,
    request: &tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    let failure = |status: u16| {
        tauri::http::Response::builder()
            .status(status)
            .header("Content-Type", "text/plain; charset=utf-8")
            .body(Vec::new())
            .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()))
    };
    if ensure_business_access().is_err() {
        return failure(403);
    }
    let turn_id = request.uri().path().trim_start_matches('/');
    let Ok(turn_id) = Uuid::parse_str(turn_id) else {
        return failure(400);
    };
    let Ok(path) = voice_answer_path(app, turn_id) else {
        return failure(403);
    };
    let Ok(data) = std::fs::read(path) else {
        return failure(404);
    };
    audio_protocol_response(data, request, "audio/wav")
}

fn parse_audio_byte_range(value: &str, size: usize) -> Result<Option<(usize, usize)>, ()> {
    if size == 0 {
        return Err(());
    }
    let Some(specification) = value.trim().strip_prefix("bytes=") else {
        return Err(());
    };
    if specification.contains(',') {
        return Err(());
    }
    let Some((left, right)) = specification.split_once('-') else {
        return Err(());
    };
    if left.is_empty() {
        let suffix = right.parse::<usize>().map_err(|_| ())?;
        if suffix == 0 {
            return Err(());
        }
        let length = suffix.min(size);
        return Ok(Some((size - length, size - 1)));
    }
    let start = left.parse::<usize>().map_err(|_| ())?;
    if start >= size {
        return Err(());
    }
    let end = if right.is_empty() {
        size - 1
    } else {
        right.parse::<usize>().map_err(|_| ())?.min(size - 1)
    };
    if end < start {
        return Err(());
    }
    Ok(Some((start, end)))
}

fn audio_protocol_response(
    data: Vec<u8>,
    request: &tauri::http::Request<Vec<u8>>,
    content_type: &str,
) -> tauri::http::Response<Vec<u8>> {
    let size = data.len();
    let requested_range = match request.headers().get("range") {
        Some(value) => match value.to_str() {
            Ok(value) => match parse_audio_byte_range(value, size) {
                Ok(range) => range,
                Err(()) => {
                    return tauri::http::Response::builder()
                        .status(416)
                        .header("Content-Range", format!("bytes */{size}"))
                        .header("Cache-Control", "no-store")
                        .body(Vec::new())
                        .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()));
                }
            },
            Err(_) => {
                return tauri::http::Response::builder()
                    .status(416)
                    .header("Content-Range", format!("bytes */{size}"))
                    .header("Cache-Control", "no-store")
                    .body(Vec::new())
                    .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()));
            }
        },
        None => None,
    };
    let (status, start, end) = requested_range
        .map(|(start, end)| (206, start, end))
        .unwrap_or_else(|| (200, 0, size.saturating_sub(1)));
    if size == 0 {
        return tauri::http::Response::builder()
            .status(404)
            .body(Vec::new())
            .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()));
    }
    let body = data[start..=end].to_vec();
    let mut response = tauri::http::Response::builder()
        .status(status)
        .header("Content-Type", content_type)
        .header("Cache-Control", "no-store")
        .header("Accept-Ranges", "bytes")
        .header("Content-Length", body.len().to_string());
    if status == 206 {
        response = response.header("Content-Range", format!("bytes {start}-{end}/{size}"));
    }
    response
        .body(body)
        .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()))
}

fn recording_audio_protocol_response(
    app: &tauri::AppHandle,
    request: &tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    let failure = |status: u16| {
        tauri::http::Response::builder()
            .status(status)
            .header("Content-Type", "text/plain; charset=utf-8")
            .body(Vec::new())
            .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()))
    };
    if ensure_business_access().is_err() {
        return failure(403);
    }
    let idempotency_key = request.uri().path().trim_start_matches('/');
    let Ok(path) = recording_audio_path(app, idempotency_key) else {
        return failure(404);
    };
    let Ok(data) = std::fs::read(path) else {
        return failure(404);
    };
    audio_protocol_response(data, request, "audio/wav")
}

fn secure_export_protocol_response(
    app: &tauri::AppHandle,
    request: &tauri::http::Request<Vec<u8>>,
) -> tauri::http::Response<Vec<u8>> {
    let failure = |status: u16| {
        tauri::http::Response::builder()
            .status(status)
            .header("Content-Type", "text/plain; charset=utf-8")
            .body(Vec::new())
            .unwrap_or_else(|_| tauri::http::Response::new(Vec::new()))
    };
    if ensure_business_access().is_err() {
        return failure(403);
    }
    let export_id = request.uri().path().trim_start_matches('/');
    let Ok(export_id) = Uuid::parse_str(export_id) else {
        return failure(400);
    };
    let Ok(path) = secure_export_path(app, export_id) else {
        return failure(403);
    };
    let Ok(data) = std::fs::read(path) else {
        return failure(404);
    };
    tauri::http::Response::builder()
        .status(200)
        .header("Content-Type", "application/zip")
        .header(
            "Content-Disposition",
            "attachment; filename=knowledge-export.zip",
        )
        .header("Cache-Control", "no-store")
        .body(data)
        .unwrap_or_else(|_| failure(500))
}

#[tauri::command]
fn delete_local_voice_question(
    app: tauri::AppHandle,
    session_id: String,
    turn_id: String,
) -> Result<(), String> {
    ensure_business_access()?;
    let session_id = safe_voice_id(&session_id, "会话 ID")?;
    let turn_id = safe_voice_id(&turn_id, "轮次 ID")?;
    let path = voice_question_path(&app, session_id, turn_id)?;
    std::fs::remove_file(path)
        .map_err(|_| "VOICE_STORAGE_UNAVAILABLE|false|0|无法删除本地语音问题文件".to_string())
}

async fn seal_meeting(meeting_id: &str, ended_at: &str) -> Result<(), String> {
    let response = add_identity_headers(
        api_client()?
            .post(format!(
                "{}/api/v1/meetings/{meeting_id}/seal",
                api_base_url()
            ))
            .json(&json!({ "ended_at": ended_at })),
    )
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|封存会议失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(())
}

#[tauri::command]
async fn stop_recording(
    app: tauri::AppHandle,
    state: State<'_, RecorderState>,
) -> Result<AudioRecord, String> {
    let session = state
        .active
        .lock()
        .map_err(|_| "录音状态锁异常")?
        .take()
        .ok_or_else(|| "当前没有录音".to_string())?;
    drop(session.stream);
    let writer = session
        .writer
        .lock()
        .map_err(|_| "WAV 写入状态异常")?
        .take()
        .ok_or_else(|| "WAV 已被关闭".to_string())?;
    writer
        .finalize()
        .map_err(|error| format!("生成 WAV 失败：{error}"))?;

    let size_bytes = std::fs::metadata(&session.path)
        .map_err(|error| format!("无法读取 WAV 信息：{error}"))?
        .len();
    if size_bytes <= 44 {
        return Err("录音为空，未调用封存和上传".to_string());
    }
    if size_bytes > MAX_AUDIO_BYTES {
        return Err("录音超过 500 MiB，未调用封存和上传".to_string());
    }
    let sample_count = *session
        .samples_written
        .lock()
        .map_err(|_| "录音采样计数异常")?;
    let duration_seconds =
        sample_count as f64 / (session.sample_rate as f64 * session.channels as f64);
    let ended_at = Local::now().to_rfc3339_opts(SecondsFormat::Secs, false);
    let sha256 = sha256_file(&session.path)?;
    let mut record = AudioRecord {
        meeting_id: session.meeting_id,
        remote_created: session.remote_created,
        local_path: session.path.to_string_lossy().into_owned(),
        filename: session
            .path
            .file_name()
            .unwrap_or_default()
            .to_string_lossy()
            .into_owned(),
        created_at: session.created_at,
        capture_device_id: session.capture_device_id,
        ended_at: ended_at.clone(),
        sealed: false,
        size_bytes,
        duration_seconds,
        sample_rate: session.sample_rate,
        channels: session.channels,
        sha256,
        idempotency_key: session.idempotency_key,
        upload_status: UploadStatus::Pending,
        error_code: None,
        error_message: None,
        retryable: false,
        audio_id: None,
        transcription_task_id: None,
        job_id: None,
        transcription_status: "queued".to_string(),
        transcription_error_code: None,
        transcription_error_message: None,
        updated_at: ended_at.clone(),
        idempotent_replay: false,
    };
    save_audio_record(&app, &record)?;
    if !record.remote_created {
        record.upload_status = UploadStatus::Pending;
        record.error_code = Some("MEETING_SYNC_PENDING".to_string());
        record.error_message = Some("录音已保存在本地，服务恢复后可重试上传".to_string());
        record.retryable = true;
        save_audio_record(&app, &record)?;
        return Ok(record);
    }
    if let Err(error) = seal_meeting(&record.meeting_id, &record.ended_at).await {
        let (code, message, retryable) = parse_failure(&error);
        record.upload_status = UploadStatus::Failed;
        record.error_code = code;
        record.error_message = Some(message);
        record.retryable = retryable;
        save_audio_record(&app, &record)?;
        return Ok(record);
    }
    record.sealed = true;
    save_audio_record(&app, &record)?;
    Ok(record)
}

async fn upload_audio_inner(app: &tauri::AppHandle, record: &mut AudioRecord) {
    record.upload_status = UploadStatus::Uploading;
    record.error_code = None;
    record.error_message = None;
    if let Err(error) = save_audio_record(app, record) {
        record.upload_status = UploadStatus::Failed;
        record.error_message = Some(error);
        return;
    }

    let result = async {
        let file = tokio::fs::File::open(&record.local_path)
            .await
            .map_err(|error| format!("LOCAL_FILE_ERROR|false|0|无法读取待上传 WAV：{error}"))?;
        let part = multipart::Part::stream_with_length(
            reqwest::Body::wrap_stream(ReaderStream::new(file)),
            record.size_bytes,
        )
        .file_name(record.filename.clone())
        .mime_str("audio/wav")
        .map_err(|error| format!("LOCAL_FILE_ERROR|false|0|无法设置 WAV 类型：{error}"))?;
        let form = multipart::Form::new()
            .part("file", part)
            .text("sha256", record.sha256.clone());
        let response = add_identity_headers(
            api_client()?
                .post(format!(
                    "{}/api/v1/meetings/{}/audio",
                    api_base_url(),
                    record.meeting_id
                ))
                .header("Idempotency-Key", &record.idempotency_key)
                .multipart(form),
        )
        .send()
        .await
        .map_err(|error| format!("NETWORK_ERROR|true|0|上传音频失败：{error}"))?;
        let (status, envelope) = decode_response(response).await?;
        if !(status == reqwest::StatusCode::OK || status == reqwest::StatusCode::CREATED)
            || !envelope.success
        {
            return Err(api_failure(status, &envelope));
        }
        Ok::<Value, String>(envelope.data)
    }
    .await;

    match result {
        Ok(data) => {
            record.upload_status = UploadStatus::Succeeded;
            record.audio_id = data
                .pointer("/audio/id")
                .and_then(Value::as_str)
                .map(ToOwned::to_owned);
            record.transcription_task_id = data
                .pointer("/transcription_task/id")
                .and_then(Value::as_str)
                .map(ToOwned::to_owned);
            record.job_id = data
                .get("job_id")
                .or_else(|| data.pointer("/transcription_task/id"))
                .and_then(Value::as_str)
                .map(ToOwned::to_owned);
            record.transcription_status = data
                .get("transcription_status")
                .or_else(|| data.pointer("/transcription_task/status"))
                .and_then(Value::as_str)
                .unwrap_or("queued")
                .to_string();
            if let Some(created_at) = data
                .pointer("/audio/created_at")
                .or_else(|| data.pointer("/transcription_task/created_at"))
                .and_then(Value::as_str)
            {
                record.created_at = created_at.to_string();
            }
            record.updated_at = data
                .pointer("/transcription_task/updated_at")
                .or_else(|| data.pointer("/audio/updated_at"))
                .and_then(Value::as_str)
                .map(ToOwned::to_owned)
                .unwrap_or_else(|| Local::now().to_rfc3339_opts(SecondsFormat::Millis, false));
            record.idempotent_replay = data
                .get("idempotent_replay")
                .and_then(Value::as_bool)
                .unwrap_or(false);
            record.retryable = false;
        }
        Err(error) => {
            let (code, message, retryable) = parse_failure(&error);
            record.upload_status = UploadStatus::Failed;
            record.error_code = code;
            record.error_message = Some(message);
            record.retryable = retryable;
        }
    }
    let _ = save_audio_record(app, record);
}

#[tauri::command]
async fn retry_upload(app: tauri::AppHandle) -> Result<AudioRecord, String> {
    ensure_business_access()?;
    let payload = {
        let _guard = audio_records_lock()
            .lock()
            .map_err(|_| "音频记录锁异常".to_string())?;
        std::fs::read(state_path(&app)?)
            .map_err(|error| format!("没有可重试的上传记录：{error}"))?
    };
    let mut record: AudioRecord =
        serde_json::from_slice(&payload).map_err(|error| format!("上传记录已损坏：{error}"))?;
    if !Path::new(&record.local_path).exists() {
        return Err("本地 WAV 文件不存在，无法重试".to_string());
    }
    if !record.remote_created {
        let device_id = if record.capture_device_id.is_empty() {
            "windows-microphone"
        } else {
            &record.capture_device_id
        };
        let meeting_id = match create_meeting(device_id, &record.created_at).await {
            Ok(meeting_id) => meeting_id,
            Err(error) => {
                let (code, message, retryable) = parse_failure(&error);
                record.upload_status = UploadStatus::Failed;
                record.error_code = code;
                record.error_message = Some(message);
                record.retryable = retryable;
                save_audio_record(&app, &record)?;
                return Ok(record);
            }
        };
        let old_path = PathBuf::from(&record.local_path);
        let timestamp = record
            .filename
            .split_once('_')
            .map(|(_, suffix)| suffix.to_string())
            .unwrap_or_else(|| format!("{}.wav", Local::now().format("%Y%m%dT%H%M%S")));
        let new_filename = format!("{meeting_id}_{timestamp}");
        let new_path = old_path.with_file_name(&new_filename);
        std::fs::rename(&old_path, &new_path)
            .map_err(|error| format!("会议同步成功，但按服务端会议 ID 重命名 WAV 失败：{error}"))?;
        record.meeting_id = meeting_id;
        record.remote_created = true;
        record.filename = new_filename;
        record.local_path = new_path.to_string_lossy().into_owned();
        record.error_code = None;
        record.error_message = None;
        save_audio_record(&app, &record)?;
    }
    if !record.sealed {
        if let Err(error) = seal_meeting(&record.meeting_id, &record.ended_at).await {
            let (code, message, retryable) = parse_failure(&error);
            record.upload_status = UploadStatus::Failed;
            record.error_code = code;
            record.error_message = Some(message);
            record.retryable = retryable;
            save_audio_record(&app, &record)?;
            return Ok(record);
        }
        record.sealed = true;
        save_audio_record(&app, &record)?;
    }
    upload_audio_inner(&app, &mut record).await;
    Ok(record)
}

#[tauri::command]
fn latest_upload(app: tauri::AppHandle) -> Result<Option<AudioRecord>, String> {
    let _guard = audio_records_lock()
        .lock()
        .map_err(|_| "音频记录锁异常".to_string())?;
    let path = state_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    let payload = std::fs::read(path).map_err(|error| format!("无法读取上传记录：{error}"))?;
    serde_json::from_slice(&payload)
        .map(Some)
        .map_err(|error| format!("上传记录已损坏：{error}"))
}

#[tauri::command]
fn list_audio_files(app: tauri::AppHandle) -> Result<Vec<AudioRecord>, String> {
    let _guard = audio_records_lock()
        .lock()
        .map_err(|_| "音频记录锁异常".to_string())?;
    let path = history_path(&app)?;
    if !path.exists() {
        return Ok(Vec::new());
    }
    let records = load_audio_records(&path)?;
    // Keep records even when the local WAV was moved or deleted. The job id and
    // server-side transcription must remain recoverable after a client restart.
    Ok(records)
}

#[tauri::command]
async fn list_meetings(
    cursor: Option<String>,
    filters: Option<MeetingListFilters>,
    limit: Option<u64>,
) -> Result<MeetingListResponse, String> {
    let query = meeting_list_query(cursor, filters, limit)?;
    let response = add_identity_headers(
        api_client()?
            .get(format!("{}/api/v1/meetings", api_base_url()))
            .query(&query),
    )
    .send()
    .await
    .map_err(|_| safe_network_error("读取会议列表失败"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    decode_meeting_data(envelope.data, "会议列表响应不符合严格契约")
}

#[tauri::command]
async fn get_dashboard() -> Result<Value, String> {
    get_api_value("/dashboard", &vec![]).await
}

#[tauri::command]
async fn list_analysis_candidates(
    cursor: Option<String>,
    meeting_id: Option<String>,
    category: Option<String>,
    review_status: Option<String>,
    limit: Option<u64>,
) -> Result<Value, String> {
    let page_size = limit.unwrap_or(20);
    if !(1..=100).contains(&page_size) {
        return Err("INVALID_LIMIT|false|400|分页大小必须介于 1 和 100 之间".to_string());
    }
    let mut query = vec![("limit", page_size.to_string())];
    if let Some(value) = cursor {
        if value.is_empty() || value.len() > 32 {
            return Err("INVALID_CURSOR|false|400|分页游标无效".to_string());
        }
        query.push(("cursor", value));
    }
    if let Some(value) = meeting_id {
        query.push(("meeting_id", validated_meeting_id(&value)?.to_string()));
    }
    if let Some(value) = validated_filter(
        category,
        &["key_point", "decision", "action_item"],
        "候选类型",
    )? {
        query.push(("category", value));
    }
    if let Some(value) = validated_filter(
        review_status,
        &["needs_review", "approved", "rejected"],
        "审核状态",
    )? {
        query.push(("review_status", value));
    }
    get_api_value("/analysis-candidates", &query).await
}

#[tauri::command]
async fn batch_confirm_candidates(items: Value) -> Result<Value, String> {
    ensure_business_access()?;
    checked_batch(&items)?;
    post_api_value(
        "/analysis-candidates/batch-confirm",
        &json!({"items": items}),
        None,
    )
    .await
}

#[tauri::command]
async fn batch_reject_candidates(items: Value) -> Result<Value, String> {
    ensure_business_access()?;
    checked_batch(&items)?;
    post_api_value(
        "/analysis-candidates/batch-reject",
        &json!({"items": items}),
        None,
    )
    .await
}

#[tauri::command]
async fn list_knowledge_objects(
    cursor: Option<String>,
    meeting_id: Option<String>,
    object_type: Option<String>,
    index_status: Option<String>,
    include_inactive: Option<bool>,
    limit: Option<u64>,
) -> Result<Value, String> {
    let page_size = limit.unwrap_or(20);
    if !(1..=100).contains(&page_size) {
        return Err("INVALID_LIMIT|false|400|分页大小必须介于 1 和 100 之间".to_string());
    }
    let mut query = vec![("limit", page_size.to_string())];
    if let Some(value) = cursor {
        if value.is_empty() || value.len() > 32 {
            return Err("INVALID_CURSOR|false|400|分页游标无效".to_string());
        }
        query.push(("cursor", value));
    }
    if let Some(value) = meeting_id {
        query.push(("meeting_id", validated_meeting_id(&value)?.to_string()));
    }
    if let Some(value) = validated_filter(
        object_type,
        &["key_point", "decision", "action_item"],
        "对象类型",
    )? {
        query.push(("object_type", value));
    }
    if let Some(value) = validated_filter(
        index_status,
        &["pending", "queued", "indexing", "indexed", "failed"],
        "索引状态",
    )? {
        query.push(("index_status", value));
    }
    if include_inactive.unwrap_or(false) {
        query.push(("include_inactive", "true".to_string()));
    }
    get_api_value("/knowledge-objects", &query).await
}

#[tauri::command]
async fn deactivate_knowledge_object(
    knowledge_object_id: String,
    expected_version: u64,
) -> Result<Value, String> {
    ensure_business_access()?;
    checked_version(expected_version)?;
    let id = validated_meeting_id(&knowledge_object_id)?;
    post_api_value(
        &format!("/knowledge-objects/{id}/deactivate"),
        &json!({"expected_version": expected_version}),
        None,
    )
    .await
}

#[tauri::command]
async fn reactivate_knowledge_object(
    knowledge_object_id: String,
    expected_version: u64,
) -> Result<Value, String> {
    ensure_business_access()?;
    checked_version(expected_version)?;
    let id = validated_meeting_id(&knowledge_object_id)?;
    post_api_value(
        &format!("/knowledge-objects/{id}/reactivate"),
        &json!({"expected_version": expected_version}),
        None,
    )
    .await
}

#[tauri::command]
async fn list_processing_tasks(
    cursor: Option<String>,
    meeting_id: Option<String>,
    task_type: Option<String>,
    status: Option<String>,
    limit: Option<u64>,
) -> Result<Value, String> {
    let page_size = limit.unwrap_or(25);
    if !(1..=200).contains(&page_size) {
        return Err("INVALID_LIMIT|false|400|分页大小必须介于 1 和 200 之间".to_string());
    }
    let mut query = vec![("limit", page_size.to_string())];
    if let Some(value) = cursor {
        if value.is_empty() || value.len() > 512 {
            return Err("INVALID_CURSOR|false|400|分页游标无效".to_string());
        }
        query.push(("cursor", value));
    }
    if let Some(value) = meeting_id {
        query.push(("meeting_id", validated_meeting_id(&value)?.to_string()));
    }
    if let Some(value) = validated_filter(
        task_type,
        &[
            "transcribe",
            "diarize",
            "summarize",
            "extract_knowledge",
            "embed",
            "compile_meeting",
            "qa",
        ],
        "任务类型",
    )? {
        query.push(("task_type", value));
    }
    if let Some(value) = validated_filter(
        status,
        &[
            "queued",
            "submitting",
            "running",
            "retrying",
            "succeeded",
            "failed",
            "cancelled",
        ],
        "任务状态",
    )? {
        query.push(("status", value));
    }
    get_api_value("/processing-tasks", &query).await
}

#[tauri::command]
async fn list_people(
    cursor: Option<String>,
    keyword: Option<String>,
    organization: Option<String>,
    project_id: Option<String>,
    classification: Option<String>,
    limit: Option<u64>,
) -> Result<Value, String> {
    let page_size = limit.unwrap_or(20);
    if !(1..=100).contains(&page_size) {
        return Err("INVALID_LIMIT|false|400|分页大小必须介于 1 和 100 之间".to_string());
    }
    let mut query = vec![("limit", page_size.to_string())];
    if let Some(value) = cursor {
        query.push(("cursor", value));
    }
    if let Some(value) = keyword.filter(|value| !value.trim().is_empty()) {
        query.push(("keyword", value));
    }
    if let Some(value) = organization.filter(|value| !value.trim().is_empty()) {
        query.push(("organization", value));
    }
    if let Some(value) = project_id {
        query.push(("project_id", validated_meeting_id(&value)?.to_string()));
    }
    if let Some(value) = validated_filter(classification, &["L0", "L1", "L2", "L3"], "密级")? {
        query.push(("classification", value));
    }
    get_api_value("/people", &query).await
}

#[tauri::command]
async fn create_person(payload: Value) -> Result<Value, String> {
    ensure_business_access()?;
    let name = payload
        .get("display_name")
        .and_then(Value::as_str)
        .unwrap_or("")
        .trim();
    if name.is_empty() {
        return Err("INVALID_PERSON|false|400|人物姓名不能为空".to_string());
    }
    post_api_value("/people", &payload, None).await
}

#[tauri::command]
async fn get_person(person_id: String) -> Result<Value, String> {
    let id = validated_meeting_id(&person_id)?;
    get_api_value(&format!("/people/{id}"), &vec![]).await
}

#[tauri::command]
async fn list_person_appearances(
    person_id: String,
    cursor: Option<String>,
) -> Result<Value, String> {
    let id = validated_meeting_id(&person_id)?;
    let mut query = vec![("limit", "20".to_string())];
    if let Some(value) = cursor {
        query.push(("cursor", value));
    }
    get_api_value(&format!("/people/{id}/appearances"), &query).await
}

#[tauri::command]
async fn list_meeting_speakers(meeting_id: String) -> Result<Value, String> {
    let id = validated_meeting_id(&meeting_id)?;
    get_api_value(&format!("/meetings/{id}/speakers"), &vec![]).await
}

#[tauri::command]
async fn update_person(person_id: String, payload: Value) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_meeting_id(&person_id)?;
    checked_version(
        payload
            .get("expected_version")
            .and_then(Value::as_u64)
            .unwrap_or(0),
    )?;
    patch_api_value(&format!("/people/{id}"), &payload).await
}

#[tauri::command]
async fn delete_person(person_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_meeting_id(&person_id)?;
    delete_api_value(&format!("/people/{id}"), &json!({})).await
}

#[tauri::command]
async fn confirm_speaker_identity(
    meeting_id: String,
    speaker_label: String,
    person_id: String,
    expected_version: u64,
) -> Result<Value, String> {
    ensure_business_access()?;
    let meeting = validated_meeting_id(&meeting_id)?;
    let person = validated_meeting_id(&person_id)?;
    checked_version(expected_version)?;
    if !speaker_label.starts_with("speaker_") && !speaker_label.starts_with("unknown_") {
        return Err("INVALID_SPEAKER|false|400|说话人标签无效".to_string());
    }
    put_api_value(
        &format!("/meetings/{meeting}/speakers/{speaker_label}/identity"),
        &json!({"person_id": person, "expected_version": expected_version}),
    )
    .await
}

#[tauri::command]
async fn rebind_speaker_identity(
    meeting_id: String,
    speaker_label: String,
    person_id: String,
    expected_version: u64,
) -> Result<Value, String> {
    ensure_business_access()?;
    confirm_speaker_identity(meeting_id, speaker_label, person_id, expected_version).await
}

#[tauri::command]
async fn unbind_speaker_identity(
    meeting_id: String,
    speaker_label: String,
    expected_version: u64,
) -> Result<Value, String> {
    let meeting = validated_meeting_id(&meeting_id)?;
    checked_version(expected_version)?;
    delete_api_value(
        &format!("/meetings/{meeting}/speakers/{speaker_label}/identity"),
        &json!({"expected_version": expected_version}),
    )
    .await
}

#[tauri::command]
async fn list_person_relationships(
    person_id: String,
    cursor: Option<String>,
    limit: Option<u64>,
) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&person_id, "person")?;
    checked_cursor(&cursor)?;
    let page_size = limit.unwrap_or(20);
    if !(1..=100).contains(&page_size) {
        return Err("INVALID_LIMIT|false|400|Page size must be between 1 and 100".to_string());
    }
    let mut query = vec![
        ("limit", page_size.to_string()),
        ("person_id", id.to_string()),
    ];
    if let Some(value) = cursor {
        query.push(("cursor", value));
    }
    get_api_value("/relationships", &query).await
}

#[tauri::command]
async fn list_relationships(
    cursor: Option<String>,
    person_keyword: Option<String>,
    project_id: Option<String>,
    relationship_type: Option<String>,
    status: Option<String>,
    confirmed_only: Option<bool>,
    created_from: Option<String>,
    created_to: Option<String>,
    limit: Option<u64>,
) -> Result<Value, String> {
    ensure_business_access()?;
    checked_cursor(&cursor)?;
    let page_size = limit.unwrap_or(20);
    if !(1..=100).contains(&page_size) {
        return Err("INVALID_LIMIT|false|400|Page size must be between 1 and 100".to_string());
    }
    let mut query = vec![("limit", page_size.to_string())];
    if let Some(value) = cursor {
        query.push(("cursor", value));
    }
    if let Some(value) = person_keyword.filter(|value| !value.trim().is_empty()) {
        if value.len() > 255 {
            return Err("INVALID_FILTER|false|400|Person search is too long".to_string());
        }
        query.push(("person_keyword", value));
    }
    if let Some(value) = project_id {
        query.push(("project_id", validated_uuid(&value, "project")?.to_string()));
    }
    if let Some(value) = relationship_type.filter(|value| !value.trim().is_empty()) {
        if value.len() > 64
            || !value.bytes().all(|item| {
                item.is_ascii_lowercase() || item.is_ascii_digit() || item == b'_' || item == b'-'
            })
        {
            return Err("INVALID_FILTER|false|400|Relationship type is invalid".to_string());
        }
        query.push(("relationship_type", value));
    }
    if let Some(value) = validated_filter(
        status,
        &["needs_review", "confirmed", "rejected"],
        "relationship status",
    )? {
        query.push(("status", value));
    }
    if confirmed_only.unwrap_or(false) {
        query.push(("confirmed_only", "true".to_string()));
    }
    if let Some(value) = created_from.filter(|value| !value.trim().is_empty()) {
        query.push(("created_from", value));
    }
    if let Some(value) = created_to.filter(|value| !value.trim().is_empty()) {
        query.push(("created_to", value));
    }
    get_api_value("/relationships", &query).await
}

#[tauri::command]
async fn get_person_relationship(relationship_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&relationship_id, "relationship")?;
    get_api_value(&format!("/relationships/{id}"), &vec![]).await
}

fn checked_relationship_create(payload: &Value) -> Result<(), String> {
    for field in ["source_person_id", "target_person_id", "project_id"] {
        let value = payload.get(field).and_then(Value::as_str).unwrap_or("");
        validated_uuid(value, field)?;
    }
    let evidence = payload
        .get("evidence")
        .and_then(Value::as_array)
        .ok_or_else(|| {
            "INVALID_EVIDENCE|false|400|Relationship evidence is required".to_string()
        })?;
    if evidence.is_empty() || evidence.len() > 20 {
        return Err(
            "INVALID_EVIDENCE|false|400|Evidence count must be between 1 and 20".to_string(),
        );
    }
    for item in evidence {
        validated_uuid(
            item.get("meeting_id").and_then(Value::as_str).unwrap_or(""),
            "evidence meeting",
        )?;
        validated_uuid(
            item.get("candidate_id")
                .and_then(Value::as_str)
                .unwrap_or(""),
            "evidence candidate",
        )?;
        validated_uuid(
            item.get("segment_id").and_then(Value::as_str).unwrap_or(""),
            "evidence segment",
        )?;
        let source_hash = item
            .get("source_content_hash")
            .and_then(Value::as_str)
            .unwrap_or("");
        if source_hash.len() != 64 || !source_hash.bytes().all(|value| value.is_ascii_hexdigit()) {
            return Err(
                "INVALID_EVIDENCE|false|400|Evidence source hash must be SHA-256".to_string(),
            );
        }
    }
    Ok(())
}

fn checked_export_payload(payload: &Value) -> Result<(), String> {
    let scope = payload
        .get("scope")
        .and_then(Value::as_object)
        .ok_or_else(|| "INVALID_EXPORT_SCOPE|false|400|Export scope is required".to_string())?;
    match scope.get("scope_type").and_then(Value::as_str) {
        Some("meeting") => {
            validated_uuid(
                scope
                    .get("meeting_id")
                    .and_then(Value::as_str)
                    .unwrap_or(""),
                "export meeting",
            )?;
        }
        Some("project") => {
            validated_uuid(
                scope
                    .get("project_id")
                    .and_then(Value::as_str)
                    .unwrap_or(""),
                "export project",
            )?;
        }
        Some("person") => {
            validated_uuid(
                scope.get("person_id").and_then(Value::as_str).unwrap_or(""),
                "export person",
            )?;
        }
        Some("knowledge") => {
            let ids = scope
                .get("knowledge_object_ids")
                .and_then(Value::as_array)
                .filter(|ids| !ids.is_empty() && ids.len() <= 1000)
                .ok_or_else(|| {
                    "INVALID_EXPORT_SCOPE|false|400|Knowledge export IDs are invalid".to_string()
                })?;
            for value in ids {
                validated_uuid(value.as_str().unwrap_or(""), "export knowledge")?;
            }
        }
        Some("time_range") => {
            for field in ["started_at", "ended_at"] {
                if scope
                    .get(field)
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .is_empty()
                {
                    return Err(
                        "INVALID_EXPORT_SCOPE|false|400|Export time range is incomplete"
                            .to_string(),
                    );
                }
            }
        }
        _ => {
            return Err("INVALID_EXPORT_SCOPE|false|400|Export scope type is invalid".to_string());
        }
    }
    if let Some(format) = payload.get("export_format").and_then(Value::as_str) {
        if !matches!(format, "json" | "markdown" | "csv") {
            return Err("INVALID_EXPORT_FORMAT|false|400|Export format is invalid".to_string());
        }
    }
    Ok(())
}

#[tauri::command]
async fn create_person_relationship(payload: Value) -> Result<Value, String> {
    ensure_business_access()?;
    checked_relationship_create(&payload)?;
    let source_person_id = payload
        .get("source_person_id")
        .and_then(Value::as_str)
        .ok_or_else(|| "INVALID_ID|false|400|Source person is required".to_string())?;
    let target_person_id = payload
        .get("target_person_id")
        .and_then(Value::as_str)
        .ok_or_else(|| "INVALID_ID|false|400|Target person is required".to_string())?;
    let project_id = payload
        .get("project_id")
        .and_then(Value::as_str)
        .ok_or_else(|| "INVALID_ID|false|400|Project is required".to_string())?;
    post_api_value(
        "/relationships",
        &payload,
        Some(format!(
            "relationship-create-{source_person_id}-{target_person_id}-{project_id}"
        )),
    )
    .await
}

#[tauri::command]
async fn update_person_relationship(
    relationship_id: String,
    payload: Value,
) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&relationship_id, "relationship")?;
    checked_version(
        payload
            .get("expected_version")
            .and_then(Value::as_u64)
            .unwrap_or(0),
    )?;
    patch_api_value(&format!("/relationships/{id}"), &payload).await
}

async fn set_person_relationship_status(
    relationship_id: String,
    expected_version: u64,
    action: &str,
) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&relationship_id, "relationship")?;
    checked_version(expected_version)?;
    post_api_value(
        &format!("/relationships/{id}/{action}"),
        &json!({"expected_version": expected_version}),
        Some(format!("relationship-{action}-{id}-{expected_version}")),
    )
    .await
}

#[tauri::command]
async fn confirm_person_relationship(
    relationship_id: String,
    expected_version: u64,
) -> Result<Value, String> {
    set_person_relationship_status(relationship_id, expected_version, "confirm").await
}

#[tauri::command]
async fn reject_person_relationship(
    relationship_id: String,
    expected_version: u64,
) -> Result<Value, String> {
    set_person_relationship_status(relationship_id, expected_version, "reject").await
}

#[tauri::command]
async fn delete_person_relationship(
    relationship_id: String,
    expected_version: u64,
) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&relationship_id, "relationship")?;
    checked_version(expected_version)?;
    delete_api_value(
        &format!("/relationships/{id}"),
        &json!({"expected_version": expected_version}),
    )
    .await
}

#[tauri::command]
async fn get_relationship_graph(
    person_keyword: Option<String>,
    project_id: Option<String>,
    relationship_type: Option<String>,
    status: Option<String>,
    confirmed_only: Option<bool>,
    created_from: Option<String>,
    created_to: Option<String>,
) -> Result<Value, String> {
    ensure_business_access()?;
    let mut query = Vec::new();
    // The graph endpoint deliberately does not perform free-text person search:
    // searching names is a presentation concern and must not broaden the server
    // permission scope. Keep the validation so an oversized UI value fails safely.
    if let Some(value) = person_keyword.filter(|value| !value.trim().is_empty()) {
        if value.len() > 255 {
            return Err("INVALID_FILTER|false|400|Person search is too long".to_string());
        }
    }
    if let Some(value) = project_id {
        query.push(("project_id", validated_uuid(&value, "project")?.to_string()));
    }
    if let Some(value) = relationship_type.filter(|value| !value.trim().is_empty()) {
        if value.len() > 64
            || !value.bytes().all(|item| {
                item.is_ascii_lowercase() || item.is_ascii_digit() || item == b'_' || item == b'-'
            })
        {
            return Err("INVALID_FILTER|false|400|Relationship type is invalid".to_string());
        }
        query.push(("relationship_type", value));
    }
    let requested_status = validated_filter(
        status,
        &["needs_review", "confirmed", "rejected"],
        "relationship status",
    )?;
    // Server contract uses review_status. "Confirmed only" takes precedence over
    // a stale status selector, matching the label shown in the client.
    if confirmed_only.unwrap_or(false) {
        query.push(("review_status", "confirmed".to_string()));
    } else if let Some(value) = requested_status {
        query.push(("review_status", value));
    }
    if let Some(value) = created_from.filter(|value| !value.trim().is_empty()) {
        query.push(("occurred_from", value));
    }
    if let Some(value) = created_to.filter(|value| !value.trim().is_empty()) {
        query.push(("occurred_until", value));
    }
    get_api_value("/relationships/relationship-graph", &query).await
}

#[tauri::command]
async fn list_project_authorization_profiles(
    cursor: Option<String>,
    project_id: Option<String>,
    include_inactive: Option<bool>,
    limit: Option<u64>,
) -> Result<Value, String> {
    ensure_business_access()?;
    checked_cursor(&cursor)?;
    let page_size = limit.unwrap_or(20);
    if !(1..=100).contains(&page_size) {
        return Err("INVALID_LIMIT|false|400|Page size must be between 1 and 100".to_string());
    }
    let mut query = vec![("limit", page_size.to_string())];
    if let Some(value) = cursor {
        query.push(("cursor", value));
    }
    if let Some(value) = project_id {
        query.push(("project_id", validated_uuid(&value, "project")?.to_string()));
    }
    if include_inactive.unwrap_or(false) {
        query.push(("include_inactive", "true".to_string()));
    }
    get_api_value("/project-authorizations", &query).await
}

fn checked_authorization_profile_create(payload: &Value) -> Result<(), String> {
    let object = payload.as_object().ok_or_else(|| {
        "INVALID_AUTHORIZATION_PROFILE|false|400|Authorization profile payload is invalid"
            .to_string()
    })?;
    validated_uuid(
        object
            .get("project_id")
            .and_then(Value::as_str)
            .unwrap_or(""),
        "project",
    )?;
    let name = object.get("name").and_then(Value::as_str).unwrap_or("").trim();
    if name.is_empty() || name.len() > 255 {
        return Err(
            "INVALID_AUTHORIZATION_PROFILE|false|400|Authorization profile name is invalid"
                .to_string(),
        );
    }
    let object_types = object
        .get("allowed_object_types")
        .and_then(Value::as_array)
        .ok_or_else(|| {
            "INVALID_AUTHORIZATION_PROFILE|false|400|At least one allowed object type is required"
                .to_string()
        })?;
    if object_types.is_empty() || object_types.len() > 32 {
        return Err(
            "INVALID_AUTHORIZATION_PROFILE|false|400|Allowed object type count is invalid"
                .to_string(),
        );
    }
    for item in object_types {
        let value = item.as_str().unwrap_or("");
        if value.is_empty()
            || value.len() > 64
            || !value
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
        {
            return Err(
                "INVALID_AUTHORIZATION_PROFILE|false|400|Allowed object type is invalid"
                    .to_string(),
            );
        }
    }
    if let Some(people) = object.get("allowed_person_ids").and_then(Value::as_array) {
        if people.len() > 500 {
            return Err(
                "INVALID_AUTHORIZATION_PROFILE|false|400|Allowed person count is invalid"
                    .to_string(),
            );
        }
        for item in people {
            validated_uuid(item.as_str().unwrap_or(""), "allowed person")?;
        }
    }
    match object.get("allowed_provider_policy").and_then(Value::as_str) {
        Some("private_only") | Some("allow_approved_third_party") => Ok(()),
        _ => Err(
            "INVALID_AUTHORIZATION_PROFILE|false|400|Provider policy is invalid".to_string(),
        ),
    }
}

#[tauri::command]
async fn create_project_authorization_profile(payload: Value) -> Result<Value, String> {
    ensure_business_access()?;
    checked_authorization_profile_create(&payload)?;
    post_api_value("/project-authorizations", &payload, None).await
}

#[tauri::command]
async fn get_project_authorization_profile(profile_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&profile_id, "authorization profile")?;
    get_api_value(&format!("/project-authorizations/{id}"), &vec![]).await
}

#[tauri::command]
async fn update_project_authorization_profile(
    profile_id: String,
    payload: Value,
) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&profile_id, "authorization profile")?;
    checked_version(
        payload
            .get("expected_version")
            .and_then(Value::as_u64)
            .unwrap_or(0),
    )?;
    patch_api_value(&format!("/project-authorizations/{id}"), &payload).await
}

async fn set_project_authorization_profile_state(
    profile_id: String,
    expected_version: u64,
    action: &str,
) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&profile_id, "authorization profile")?;
    checked_version(expected_version)?;
    post_api_value(
        &format!("/project-authorizations/{id}/{action}"),
        &json!({"expected_version": expected_version}),
        Some(format!("profile-{action}-{id}-{expected_version}")),
    )
    .await
}

#[tauri::command]
async fn enable_project_authorization_profile(
    profile_id: String,
    expected_version: u64,
) -> Result<Value, String> {
    // The public API deliberately uses activate/deactivate. Keep the Tauri
    // command names user-oriented, but never manufacture a different route.
    set_project_authorization_profile_state(profile_id, expected_version, "activate").await
}

#[tauri::command]
async fn disable_project_authorization_profile(
    profile_id: String,
    expected_version: u64,
) -> Result<Value, String> {
    set_project_authorization_profile_state(profile_id, expected_version, "deactivate").await
}

#[tauri::command]
async fn delete_project_authorization_profile(
    profile_id: String,
    expected_version: u64,
) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&profile_id, "authorization profile")?;
    checked_version(expected_version)?;
    delete_api_value(
        &format!("/project-authorizations/{id}"),
        &json!({"expected_version": expected_version}),
    )
    .await
}

#[tauri::command]
async fn preview_project_authorization_profile(profile_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&profile_id, "authorization profile")?;
    // Preview performs permission-filtered counting on the server, therefore it
    // is intentionally a POST action rather than a cacheable resource GET.
    post_api_value(
        &format!("/project-authorizations/{id}/preview"),
        &json!({}),
        None,
    )
    .await
}

#[tauri::command]
async fn get_privacy_settings() -> Result<Value, String> {
    ensure_business_access()?;
    get_api_value("/privacy/settings", &vec![]).await
}

#[tauri::command]
async fn update_privacy_settings(payload: Value) -> Result<Value, String> {
    ensure_business_access()?;
    checked_version(
        payload
            .get("expected_version")
            .and_then(Value::as_u64)
            .unwrap_or(0),
    )?;
    let response = add_identity_headers(
        api_client()?
            .patch(format!("{}/api/v1/privacy/settings", api_base_url()))
            .json(&payload),
    )
    .send()
    .await
    .map_err(|_| safe_network_error("Saving privacy settings failed"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

#[tauri::command]
async fn preview_privacy_cleanup() -> Result<Value, String> {
    ensure_business_access()?;
    post_api_value("/privacy/cleanup/preview", &json!({}), None).await
}

#[tauri::command]
async fn execute_privacy_cleanup(cleanup_token: String) -> Result<Value, String> {
    ensure_business_access()?;
    if cleanup_token.len() < 32 || cleanup_token.len() > 512 {
        return Err("INVALID_CLEANUP_TOKEN|false|400|Cleanup preview token is invalid".to_string());
    }
    post_api_value(
        "/privacy/cleanup/execute",
        &json!({"cleanup_token": cleanup_token}),
        None,
    )
    .await
}

#[tauri::command]
async fn create_encrypted_backup(password: String) -> Result<Value, String> {
    ensure_business_access()?;
    if password.len() < 12 || password.len() > 256 {
        return Err(
            "INVALID_BACKUP_PASSWORD|false|400|Backup password length is invalid".to_string(),
        );
    }
    post_api_value("/backups", &json!({"password": password}), None).await
}

#[tauri::command]
async fn list_encrypted_backups(
    cursor: Option<String>,
    limit: Option<u64>,
) -> Result<Value, String> {
    ensure_business_access()?;
    checked_cursor(&cursor)?;
    let page_size = limit.unwrap_or(20);
    if !(1..=100).contains(&page_size) {
        return Err("INVALID_LIMIT|false|400|Page size must be between 1 and 100".to_string());
    }
    let mut query = vec![("limit", page_size.to_string())];
    if let Some(value) = cursor {
        query.push(("cursor", value));
    }
    get_api_value("/backups", &query).await
}

async fn password_backup_action(
    backup_id: String,
    password: String,
    action: &str,
) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&backup_id, "backup")?;
    if password.len() < 12 || password.len() > 256 {
        return Err(
            "INVALID_BACKUP_PASSWORD|false|400|Backup password length is invalid".to_string(),
        );
    }
    post_api_value(
        &format!("/backups/{id}/{action}"),
        &json!({"password": password}),
        None,
    )
    .await
}

#[tauri::command]
async fn verify_encrypted_backup(backup_id: String, password: String) -> Result<Value, String> {
    password_backup_action(backup_id, password, "verify").await
}

#[tauri::command]
async fn preview_encrypted_backup_restore(
    backup_id: String,
    password: String,
) -> Result<Value, String> {
    password_backup_action(backup_id, password, "restore/preview").await
}

#[tauri::command]
async fn restore_encrypted_backup(
    backup_id: String,
    password: String,
    preview_token: String,
) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&backup_id, "backup")?;
    if password.len() < 12 || password.len() > 256 {
        return Err(
            "INVALID_BACKUP_PASSWORD|false|400|Backup password length is invalid".to_string(),
        );
    }
    if preview_token.len() < 32 || preview_token.len() > 512 {
        return Err(
            "INVALID_RESTORE_PREVIEW|false|400|Restore preview token is invalid".to_string(),
        );
    }
    post_api_value(
        &format!("/backups/{id}/restore"),
        &json!({
            "password": password,
            "preview_token": preview_token,
            "confirmed": true,
        }),
        None,
    )
    .await
}

#[tauri::command]
async fn delete_encrypted_backup(backup_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&backup_id, "backup")?;
    delete_api_value(&format!("/backups/{id}"), &json!({"confirmed": true})).await
}

#[tauri::command]
async fn preview_secure_export(payload: Value) -> Result<Value, String> {
    ensure_business_access()?;
    checked_export_payload(&payload)?;
    post_api_value("/exports/preview", &payload, None).await
}

#[tauri::command]
async fn create_secure_export(payload: Value) -> Result<Value, String> {
    ensure_business_access()?;
    checked_export_payload(&payload)?;
    post_api_value(
        "/exports",
        &payload,
        Some(format!("desktop-export-{}", Uuid::new_v4())),
    )
    .await
}

#[tauri::command]
async fn get_secure_export(export_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&export_id, "export")?;
    get_api_value(&format!("/exports/{id}"), &vec![]).await
}

#[tauri::command]
async fn download_secure_export(
    app: tauri::AppHandle,
    export_id: String,
) -> Result<String, String> {
    ensure_business_access()?;
    let export_id = validated_uuid(&export_id, "export")?;
    let destination = secure_export_path(&app, export_id)?;
    let temporary = destination.with_extension("downloading");
    let response = add_identity_headers(api_client()?.get(format!(
        "{}/api/v1/exports/{export_id}/download",
        api_base_url()
    )))
    .send()
    .await
    .map_err(|_| safe_network_error("Downloading the secure export failed"))?;
    if !response.status().is_success() {
        let (status, envelope) = decode_response(response).await?;
        return Err(api_failure(status, &envelope));
    }
    let mut source = response;
    let mut output = File::create(&temporary).map_err(|_| {
        "EXPORT_STORAGE_UNAVAILABLE|false|0|Unable to write controlled export".to_string()
    })?;
    let mut written = 0_u64;
    while let Some(chunk) = source
        .chunk()
        .await
        .map_err(|_| safe_network_error("Downloading the secure export failed"))?
    {
        written = written.saturating_add(chunk.len() as u64);
        if written > MAX_SECURE_EXPORT_BYTES {
            let _ = std::fs::remove_file(&temporary);
            return Err(
                "EXPORT_TOO_LARGE|false|0|Secure export exceeds the allowed size".to_string(),
            );
        }
        output.write_all(&chunk).map_err(|_| {
            "EXPORT_STORAGE_UNAVAILABLE|false|0|Unable to write controlled export".to_string()
        })?;
    }
    output.flush().map_err(|_| {
        "EXPORT_STORAGE_UNAVAILABLE|false|0|Unable to finalize controlled export".to_string()
    })?;
    std::fs::rename(&temporary, &destination).map_err(|_| {
        "EXPORT_STORAGE_UNAVAILABLE|false|0|Unable to save controlled export".to_string()
    })?;
    // The frontend converts this opaque key to the platform-specific controlled protocol URL.
    Ok(export_id.to_string())
}

#[tauri::command]
async fn list_secure_exports(cursor: Option<String>, limit: Option<u64>) -> Result<Value, String> {
    ensure_business_access()?;
    checked_cursor(&cursor)?;
    let page_size = limit.unwrap_or(20);
    if !(1..=100).contains(&page_size) {
        return Err("INVALID_LIMIT|false|400|Page size must be between 1 and 100".to_string());
    }
    let mut query = vec![("limit", page_size.to_string())];
    if let Some(value) = cursor {
        query.push(("cursor", value));
    }
    get_api_value("/exports", &query).await
}

#[tauri::command]
async fn delete_secure_export(export_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_uuid(&export_id, "export")?;
    delete_api_value(&format!("/exports/{id}"), &json!({})).await
}

#[tauri::command]
async fn create_external_voice_qa_session(
    project_id: String,
    meeting_id: Option<String>,
    authorization_profile_id: String,
) -> Result<Value, String> {
    ensure_business_access()?;
    let project_id = validated_uuid(&project_id, "project")?;
    let authorization_profile_id =
        validated_uuid(&authorization_profile_id, "authorization profile")?;
    let meeting_id = meeting_id
        .filter(|value| !value.trim().is_empty())
        .map(|value| validated_uuid(&value, "meeting").map(|id| id.to_string()))
        .transpose()?;
    post_api_value(
        "/voice-qa/sessions",
        &json!({
            "project_id": project_id,
            "meeting_id": meeting_id,
            "external_mode": true,
            "authorization_profile_id": authorization_profile_id,
        }),
        None,
    )
    .await
}

#[tauri::command]
async fn ask_external_knowledge_question(
    question: String,
    project_id: String,
    authorization_profile_id: String,
) -> Result<Value, String> {
    ensure_business_access()?;
    if question.trim().is_empty() {
        return Err("INVALID_QUESTION|false|400|Question must not be empty".to_string());
    }
    let project_id = validated_uuid(&project_id, "project")?;
    let authorization_profile_id =
        validated_uuid(&authorization_profile_id, "authorization profile")?;
    post_api_value(
        "/qa",
        &json!({
            "question": question.trim(),
            "project_id": project_id,
            "external_mode": true,
            "authorization_profile_id": authorization_profile_id,
            "authorization_decision_id": Uuid::new_v4(),
            "top_k": 5,
            "filters": {},
        }),
        None,
    )
    .await
}

#[tauri::command]
async fn retry_processing_task(task_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_meeting_id(&task_id)?;
    post_api_value(
        &format!("/processing-tasks/{id}/retry"),
        &json!({}),
        Some(format!("desktop-task-retry-{id}")),
    )
    .await
}

#[tauri::command]
async fn cancel_processing_task(task_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let id = validated_meeting_id(&task_id)?;
    post_api_value(
        &format!("/processing-tasks/{id}/cancel"),
        &json!({}),
        Some(format!("desktop-task-cancel-{id}")),
    )
    .await
}

#[tauri::command]
async fn get_meeting(meeting_id: String) -> Result<MeetingResponse, String> {
    let meeting_id = validated_meeting_id(&meeting_id)?;
    let response = add_identity_headers(
        api_client()?.get(format!("{}/api/v1/meetings/{meeting_id}", api_base_url())),
    )
    .send()
    .await
    .map_err(|_| safe_network_error("读取会议详情失败"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    decode_meeting_data(envelope.data, "会议详情响应不符合严格契约")
}

#[tauri::command]
async fn get_meeting_status(meeting_id: String) -> Result<MeetingStatusResponse, String> {
    let meeting_id = validated_meeting_id(&meeting_id)?;
    let response = add_identity_headers(api_client()?.get(format!(
        "{}/api/v1/meetings/{meeting_id}/status",
        api_base_url()
    )))
    .send()
    .await
    .map_err(|_| safe_network_error("读取会议状态失败"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    decode_meeting_data(envelope.data, "会议状态响应不符合严格契约")
}

fn update_transcription_record(
    app: &tauri::AppHandle,
    job_id: &str,
    data: &Value,
) -> Result<(), String> {
    let _guard = audio_records_lock()
        .lock()
        .map_err(|_| "音频记录锁异常".to_string())?;
    let path = history_path(app)?;
    if !path.exists() {
        return Ok(());
    }
    let mut records = load_audio_records(&path)?;
    let Some(record) = records.iter_mut().find(|record| {
        record.job_id.as_deref() == Some(job_id)
            || record.transcription_task_id.as_deref() == Some(job_id)
    }) else {
        return Ok(());
    };
    record.job_id = Some(job_id.to_string());
    if let Some(created_at) = data.get("created_at").and_then(Value::as_str) {
        record.created_at = created_at.to_string();
    }
    if let Some(status) = data
        .get("transcription_status")
        .or_else(|| data.get("status"))
        .and_then(Value::as_str)
    {
        record.transcription_status = status.to_string();
    }
    record.updated_at = data
        .get("updated_at")
        .and_then(Value::as_str)
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| Local::now().to_rfc3339_opts(SecondsFormat::Millis, false));
    record.transcription_error_code = data
        .pointer("/error/code")
        .or_else(|| data.get("error_code"))
        .and_then(Value::as_str)
        .map(ToOwned::to_owned);
    record.transcription_error_message = data
        .pointer("/error/message")
        .or_else(|| data.get("error_message"))
        .and_then(Value::as_str)
        .map(ToOwned::to_owned);

    let updated = record.clone();
    let payload = serde_json::to_vec_pretty(&records)
        .map_err(|error| format!("无法序列化本地音频记录：{error}"))?;
    std::fs::write(path, payload).map_err(|error| format!("无法保存转写任务状态：{error}"))?;
    let latest = std::fs::read(state_path(app)?).ok();
    if latest
        .and_then(|value| serde_json::from_slice::<AudioRecord>(&value).ok())
        .is_some_and(|item| item.idempotency_key == updated.idempotency_key)
    {
        let payload = serde_json::to_vec_pretty(&updated)
            .map_err(|error| format!("无法序列化最新任务状态：{error}"))?;
        std::fs::write(state_path(app)?, payload)
            .map_err(|error| format!("无法保存最新任务状态：{error}"))?;
    }
    Ok(())
}

#[tauri::command]
async fn get_transcription_job(app: tauri::AppHandle, job_id: String) -> Result<Value, String> {
    let response =
        add_identity_headers(api_client()?.get(format!("{}/api/v1/jobs/{job_id}", api_base_url())))
            .send()
            .await
            .map_err(|error| format!("NETWORK_ERROR|true|0|查询转写任务失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    let job = envelope.data.get("job").cloned().unwrap_or(envelope.data);
    update_transcription_record(&app, &job_id, &job)?;
    Ok(job)
}

#[tauri::command]
async fn get_meeting_transcript(meeting_id: String) -> Result<Value, String> {
    let response = add_identity_headers(api_client()?.get(format!(
        "{}/api/v1/meetings/{meeting_id}/transcript",
        api_base_url()
    )))
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|查询逐字稿失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

#[tauri::command]
async fn retry_transcription_job(app: tauri::AppHandle, job_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let response = add_identity_headers(
        api_client()?
            .post(format!("{}/api/v1/jobs/{job_id}/retry", api_base_url()))
            .header(
                "Idempotency-Key",
                format!("desktop-retry-{}", Uuid::new_v4()),
            )
            .json(&serde_json::json!({"reason": "desktop_user_requested"})),
    )
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|重新转写请求失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    let job = envelope.data.get("job").cloned().unwrap_or(envelope.data);
    update_transcription_record(&app, &job_id, &job)?;
    Ok(job)
}

#[tauri::command]
async fn create_meeting_analysis(meeting_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let response = add_identity_headers(api_client()?.post(format!(
        "{}/api/v1/meetings/{meeting_id}/analysis",
        api_base_url()
    )))
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|创建会议分析失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

#[tauri::command]
async fn get_analysis_job(job_id: String) -> Result<Value, String> {
    let response = add_identity_headers(
        api_client()?.get(format!("{}/api/v1/analysis-jobs/{job_id}", api_base_url())),
    )
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|查询分析任务失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

#[tauri::command]
async fn get_meeting_analysis(meeting_id: String) -> Result<Value, String> {
    let response = add_identity_headers(api_client()?.get(format!(
        "{}/api/v1/meetings/{meeting_id}/analysis",
        api_base_url()
    )))
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|读取会议分析失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

#[tauri::command]
async fn retry_analysis_job(job_id: String) -> Result<Value, String> {
    ensure_business_access()?;
    let response = add_identity_headers(
        api_client()?
            .post(format!(
                "{}/api/v1/analysis-jobs/{job_id}/retry",
                api_base_url()
            ))
            .header(
                "Idempotency-Key",
                format!("analysis-retry-{}", Uuid::new_v4()),
            )
            .json(&json!({ "reason": "user_requested" })),
    )
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|重新分析请求失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

#[tauri::command]
async fn update_analysis_candidate(candidate_id: String, payload: Value) -> Result<Value, String> {
    ensure_business_access()?;
    let expected_version = payload
        .get("version")
        .and_then(Value::as_u64)
        .ok_or_else(|| "INVALID_VERSION|false|400|编辑候选项必须携带当前版本号".to_string())?;
    let body = json!({
        "expected_version": expected_version,
        "title": payload.get("title").cloned().unwrap_or(Value::Null),
        "content": payload.get("content").cloned().unwrap_or(Value::Null),
        "owner": payload.get("owner").cloned().unwrap_or(Value::Null),
        "due_at": payload.get("due_at").cloned().unwrap_or(Value::Null),
    });
    let response = add_identity_headers(api_client()?.patch(format!(
        "{}/api/v1/analysis-candidates/{candidate_id}",
        api_base_url()
    )))
    .json(&body)
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|编辑候选项失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

#[tauri::command]
async fn review_analysis_candidate(
    candidate_id: String,
    action: String,
    version: u64,
) -> Result<Value, String> {
    ensure_business_access()?;
    if action != "confirm" && action != "reject" {
        return Err("INVALID_REVIEW_ACTION|false|400|不支持的审核操作".to_string());
    }
    let response = add_identity_headers(api_client()?.post(format!(
        "{}/api/v1/analysis-candidates/{candidate_id}/{action}",
        api_base_url()
    )))
    .json(&json!({ "expected_version": version }))
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|审核候选项失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

fn decode_knowledge_object(data: Value) -> Result<KnowledgeObjectResponse, String> {
    serde_json::from_value(data).map_err(|error| {
        format!("INVALID_RESPONSE|false|200|正式知识对象响应不符合严格契约：{error}")
    })
}

#[tauri::command]
async fn publish_analysis_candidate(
    candidate_id: String,
) -> Result<KnowledgeObjectResponse, String> {
    ensure_business_access()?;
    let response = add_identity_headers(api_client()?.post(format!(
        "{}/api/v1/analysis-candidates/{candidate_id}/publish",
        api_base_url()
    )))
    .header(
        "Idempotency-Key",
        format!("knowledge-publish-{}", Uuid::new_v4()),
    )
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|发布正式知识对象失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    decode_knowledge_object(envelope.data)
}

#[tauri::command]
async fn get_meeting_knowledge_objects(
    meeting_id: String,
) -> Result<Vec<KnowledgeObjectResponse>, String> {
    let response = add_identity_headers(api_client()?.get(format!(
        "{}/api/v1/meetings/{meeting_id}/knowledge-objects",
        api_base_url()
    )))
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|读取正式知识对象失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    serde_json::from_value(envelope.data).map_err(|error| {
        format!("INVALID_RESPONSE|false|200|正式知识对象列表不符合严格契约：{error}")
    })
}

#[tauri::command]
async fn get_knowledge_object(
    knowledge_object_id: String,
) -> Result<KnowledgeObjectResponse, String> {
    let response = add_identity_headers(api_client()?.get(format!(
        "{}/api/v1/knowledge-objects/{knowledge_object_id}",
        api_base_url()
    )))
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|读取正式知识对象失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    decode_knowledge_object(envelope.data)
}

#[tauri::command]
async fn reindex_knowledge_object(
    knowledge_object_id: String,
    version: u64,
    force: bool,
) -> Result<KnowledgeObjectResponse, String> {
    ensure_business_access()?;
    let response = add_identity_headers(api_client()?.post(format!(
        "{}/api/v1/knowledge-objects/{knowledge_object_id}/reindex",
        api_base_url()
    )))
    .header(
        "Idempotency-Key",
        format!("knowledge-reindex-{}", Uuid::new_v4()),
    )
    .json(&json!({"expected_version": version, "force": force}))
    .send()
    .await
    .map_err(|error| format!("NETWORK_ERROR|true|0|重建正式知识索引失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    decode_knowledge_object(envelope.data)
}

#[tauri::command]
async fn search_meeting_knowledge(meeting_id: String, query: String) -> Result<Value, String> {
    if query.trim().is_empty() {
        return Err("INVALID_QUERY|false|400|检索关键词不能为空".to_string());
    }
    let response =
        add_identity_headers(api_client()?.post(format!("{}/api/v1/search", api_base_url())))
            .json(&json!({
                "query": query,
                "top_k": 10,
                "provider_policy": "private_only",
                "authorization_decision_id": Uuid::new_v4(),
                "filters": { "meeting_ids": [meeting_id] }
            }))
            .send()
            .await
            .map_err(|error| format!("NETWORK_ERROR|true|0|检索正式知识失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

#[tauri::command]
async fn ask_knowledge_question(question: String) -> Result<Value, String> {
    let question = question.trim();
    if question.is_empty() {
        return Err("INVALID_QUESTION|false|400|问题不能为空".to_string());
    }
    let response =
        add_identity_headers(api_client()?.post(format!("{}/api/v1/qa", api_base_url())))
            .json(&json!({
                "question": question,
                "authorization_decision_id": Uuid::new_v4(),
                "provider_policy": "allow_approved_third_party",
                "top_k": 5,
                "filters": {}
            }))
            .send()
            .await
            .map_err(|error| format!("NETWORK_ERROR|true|0|知识问答请求失败：{error}"))?;
    let (status, envelope) = decode_response(response).await?;
    if !status.is_success() || !envelope.success {
        return Err(api_failure(status, &envelope));
    }
    Ok(envelope.data)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        .manage(RecorderState::default())
        .manage(VoiceQuestionRecorderState::default())
        .register_uri_scheme_protocol("voice-audio", |context, request| {
            voice_audio_protocol_response(context.app_handle(), &request)
        })
        .register_uri_scheme_protocol("recording-audio", |context, request| {
            recording_audio_protocol_response(context.app_handle(), &request)
        })
        .register_uri_scheme_protocol("secure-export", |context, request| {
            secure_export_protocol_response(context.app_handle(), &request)
        })
        .setup(|app| {
            validate_release_usb().map_err(std::io::Error::other)?;
            tauri::async_runtime::block_on(initialize_boot_session())
                .map_err(std::io::Error::other)?;
            repair_audio_history_on_startup(app.handle());
            Ok(())
        });
    install_invoke_handler(builder)
        .run(tauri::generate_context!())
        .expect("error while running Knowledge");
}

#[cfg(debug_assertions)]
fn install_invoke_handler(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder.invoke_handler(tauri::generate_handler![
        get_startup_status,
        get_diagnostics,
        list_audio_devices,
        start_recording,
        pause_recording,
        resume_recording,
        stop_recording,
        retry_upload,
        latest_upload,
        list_audio_files,
        list_meetings,
        get_dashboard,
        list_analysis_candidates,
        batch_confirm_candidates,
        batch_reject_candidates,
        list_knowledge_objects,
        deactivate_knowledge_object,
        reactivate_knowledge_object,
        list_processing_tasks,
        list_people,
        create_person,
        get_person,
        list_person_appearances,
        list_meeting_speakers,
        update_person,
        delete_person,
        confirm_speaker_identity,
        rebind_speaker_identity,
        unbind_speaker_identity,
        list_person_relationships,
        list_relationships,
        get_person_relationship,
        create_person_relationship,
        update_person_relationship,
        confirm_person_relationship,
        reject_person_relationship,
        delete_person_relationship,
        get_relationship_graph,
        list_project_authorization_profiles,
        create_project_authorization_profile,
        get_project_authorization_profile,
        update_project_authorization_profile,
        enable_project_authorization_profile,
        disable_project_authorization_profile,
        delete_project_authorization_profile,
        preview_project_authorization_profile,
        get_privacy_settings,
        update_privacy_settings,
        preview_privacy_cleanup,
        execute_privacy_cleanup,
        create_encrypted_backup,
        list_encrypted_backups,
        verify_encrypted_backup,
        preview_encrypted_backup_restore,
        restore_encrypted_backup,
        delete_encrypted_backup,
        preview_secure_export,
        create_secure_export,
        list_secure_exports,
        get_secure_export,
        download_secure_export,
        delete_secure_export,
        create_external_voice_qa_session,
        ask_external_knowledge_question,
        retry_processing_task,
        cancel_processing_task,
        get_meeting,
        get_meeting_status,
        get_transcription_job,
        get_meeting_transcript,
        retry_transcription_job,
        create_meeting_analysis,
        get_analysis_job,
        get_meeting_analysis,
        retry_analysis_job,
        update_analysis_candidate,
        review_analysis_candidate,
        publish_analysis_candidate,
        get_meeting_knowledge_objects,
        get_knowledge_object,
        reindex_knowledge_object,
        search_meeting_knowledge,
        ask_knowledge_question,
        create_voice_qa_session,
        get_voice_qa_session,
        end_voice_qa_session,
        start_voice_question_recording,
        get_voice_question_recording_status,
        stop_voice_question_recording,
        cancel_voice_question_recording,
        submit_voice_question,
        get_voice_qa_turn,
        cancel_voice_qa_turn,
        retry_voice_qa_turn,
        get_voice_answer_audio,
        delete_local_voice_question,
        start_digital_avatar,
        get_digital_avatar_status,
        end_digital_avatar,
        dev_local_login,
        dev_local_session,
        dev_local_logout
    ])
}

#[cfg(not(debug_assertions))]
fn install_invoke_handler(builder: tauri::Builder<tauri::Wry>) -> tauri::Builder<tauri::Wry> {
    builder.invoke_handler(tauri::generate_handler![
        get_startup_status,
        get_diagnostics,
        list_audio_devices,
        start_recording,
        pause_recording,
        resume_recording,
        stop_recording,
        retry_upload,
        latest_upload,
        list_audio_files,
        list_meetings,
        get_dashboard,
        list_analysis_candidates,
        batch_confirm_candidates,
        batch_reject_candidates,
        list_knowledge_objects,
        deactivate_knowledge_object,
        reactivate_knowledge_object,
        list_processing_tasks,
        list_people,
        create_person,
        get_person,
        list_person_appearances,
        list_meeting_speakers,
        update_person,
        delete_person,
        confirm_speaker_identity,
        rebind_speaker_identity,
        unbind_speaker_identity,
        list_person_relationships,
        list_relationships,
        get_person_relationship,
        create_person_relationship,
        update_person_relationship,
        confirm_person_relationship,
        reject_person_relationship,
        delete_person_relationship,
        get_relationship_graph,
        list_project_authorization_profiles,
        create_project_authorization_profile,
        get_project_authorization_profile,
        update_project_authorization_profile,
        enable_project_authorization_profile,
        disable_project_authorization_profile,
        delete_project_authorization_profile,
        preview_project_authorization_profile,
        get_privacy_settings,
        update_privacy_settings,
        preview_privacy_cleanup,
        execute_privacy_cleanup,
        create_encrypted_backup,
        list_encrypted_backups,
        verify_encrypted_backup,
        preview_encrypted_backup_restore,
        restore_encrypted_backup,
        delete_encrypted_backup,
        preview_secure_export,
        create_secure_export,
        list_secure_exports,
        get_secure_export,
        download_secure_export,
        delete_secure_export,
        create_external_voice_qa_session,
        ask_external_knowledge_question,
        retry_processing_task,
        cancel_processing_task,
        get_meeting,
        get_meeting_status,
        get_transcription_job,
        get_meeting_transcript,
        retry_transcription_job,
        create_meeting_analysis,
        get_analysis_job,
        get_meeting_analysis,
        retry_analysis_job,
        update_analysis_candidate,
        review_analysis_candidate,
        publish_analysis_candidate,
        get_meeting_knowledge_objects,
        get_knowledge_object,
        reindex_knowledge_object,
        search_meeting_knowledge,
        ask_knowledge_question,
        create_voice_qa_session,
        get_voice_qa_session,
        end_voice_qa_session,
        start_voice_question_recording,
        get_voice_question_recording_status,
        stop_voice_question_recording,
        cancel_voice_question_recording,
        submit_voice_question,
        get_voice_qa_turn,
        cancel_voice_qa_turn,
        retry_voice_qa_turn,
        get_voice_answer_audio,
        delete_local_voice_question,
        start_digital_avatar,
        get_digital_avatar_status,
        end_digital_avatar
    ])
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_audio_record() -> AudioRecord {
        AudioRecord {
            meeting_id: Uuid::new_v4().to_string(),
            remote_created: true,
            local_path: "controlled.wav".to_string(),
            filename: "controlled.wav".to_string(),
            created_at: "2026-08-17T00:00:00+08:00".to_string(),
            capture_device_id: "test-microphone".to_string(),
            ended_at: "2026-08-17T00:00:01+08:00".to_string(),
            sealed: true,
            size_bytes: 48,
            duration_seconds: 1.0,
            sample_rate: 16_000,
            channels: 1,
            sha256: "0".repeat(64),
            idempotency_key: format!("audio-upload-{}", Uuid::new_v4()),
            upload_status: UploadStatus::Succeeded,
            error_code: None,
            error_message: None,
            retryable: false,
            audio_id: Some(Uuid::new_v4().to_string()),
            transcription_task_id: Some(Uuid::new_v4().to_string()),
            job_id: Some(Uuid::new_v4().to_string()),
            transcription_status: "queued".to_string(),
            transcription_error_code: None,
            transcription_error_message: None,
            updated_at: "2026-08-17T00:00:01+08:00".to_string(),
            idempotent_replay: false,
        }
    }

    #[test]
    fn audio_record_history_recovers_only_duplicate_closing_brackets() {
        let record = sample_audio_record();
        let mut payload = serde_json::to_vec_pretty(&vec![record.clone()])
            .expect("test record history must serialize");
        payload.extend_from_slice(b"\n]\n");

        let (records, repaired) =
            decode_audio_records(&payload).expect("duplicate closing bracket must be recoverable");

        assert!(repaired);
        assert_eq!(records.len(), 1);
        assert_eq!(records[0].idempotency_key, record.idempotency_key);
    }

    #[test]
    fn audio_record_history_rejects_arbitrary_trailing_content() {
        let mut payload = serde_json::to_vec_pretty(&vec![sample_audio_record()])
            .expect("test record history must serialize");
        payload.extend_from_slice(b"\n{}\n");

        assert!(decode_audio_records(&payload).is_err());
    }

    #[test]
    fn windows_audio_device_enumeration_is_safe() {
        let result = list_audio_devices();
        assert!(
            result.is_ok(),
            "设备枚举应返回设备列表或空列表，不应崩溃：{result:?}"
        );
    }

    #[test]
    fn structured_api_error_keeps_retryability() {
        let (code, message, retryable) =
            parse_failure("DATABASE_UNAVAILABLE|true|503|数据库暂时不可用");
        assert_eq!(code.as_deref(), Some("DATABASE_UNAVAILABLE"));
        assert_eq!(message, "数据库暂时不可用");
        assert!(retryable);
    }

    #[tokio::test]
    async fn candidate_update_requires_current_version() {
        let error = update_analysis_candidate(
            "candidate-1".to_string(),
            json!({
                "title": "标题",
                "content": "内容"
            }),
        )
        .await
        .expect_err("缺少版本号必须在请求前失败");
        assert!(error.starts_with("INVALID_VERSION|"));
    }

    #[tokio::test]
    async fn candidate_review_rejects_illegal_action_before_request() {
        let error =
            review_analysis_candidate("candidate-1".to_string(), "overwrite".to_string(), 2)
                .await
                .expect_err("非法审核状态必须在请求前失败");
        assert!(error.starts_with("INVALID_REVIEW_ACTION|"));
    }

    #[tokio::test]
    async fn knowledge_qa_rejects_empty_question_before_request() {
        let error = ask_knowledge_question("   ".to_string())
            .await
            .expect_err("空问题必须在网络请求前失败");
        assert!(error.starts_with("INVALID_QUESTION|false|400|"));
    }

    #[test]
    fn voice_question_filename_is_opaque_and_isolated() {
        let session = Uuid::parse_str("11111111-1111-4111-8111-111111111111").unwrap();
        let turn = Uuid::parse_str("22222222-2222-4222-8222-222222222222").unwrap();
        let filename = voice_question_filename(session, turn, "20260813T120000000");
        assert_eq!(
            filename,
            "11111111-1111-4111-8111-111111111111_22222222-2222-4222-8222-222222222222_20260813T120000000.wav"
        );
        assert!(!filename.contains(['/', '\\']));
    }

    #[test]
    fn voice_question_ids_reject_path_input() {
        assert!(safe_voice_id("../question.wav", "会话 ID").is_err());
        assert!(safe_voice_id("", "会话 ID").is_err());
    }

    #[test]
    fn voice_audio_ranges_support_media_probing_without_leaking_other_bytes() {
        assert_eq!(parse_audio_byte_range("bytes=0-11", 100), Ok(Some((0, 11))));
        assert_eq!(parse_audio_byte_range("bytes=90-", 100), Ok(Some((90, 99))));
        assert_eq!(parse_audio_byte_range("bytes=-8", 100), Ok(Some((92, 99))));
        assert_eq!(parse_audio_byte_range("bytes=100-101", 100), Err(()));
        assert_eq!(parse_audio_byte_range("bytes=0-1,4-5", 100), Err(()));
    }

    #[test]
    fn recording_audio_protocol_accepts_only_opaque_upload_keys() {
        let id = Uuid::new_v4();
        assert!(safe_recording_audio_key(&format!("audio-upload-{id}")).is_ok());
        assert!(safe_recording_audio_key("../recording.wav").is_err());
        assert!(safe_recording_audio_key("audio-upload-not-a-uuid").is_err());
    }

    #[test]
    fn governance_commands_reject_unbounded_or_incomplete_client_payloads() {
        assert!(checked_export_payload(&json!({"scope": {}})).is_err());
        assert!(checked_export_payload(&json!({
            "scope": {
                "scope_type": "knowledge",
                "knowledge_object_ids": vec![Uuid::new_v4().to_string(); 1001],
            },
        }))
        .is_err());
        assert!(checked_export_payload(&json!({
            "scope": {
                "scope_type": "meeting",
                "meeting_id": Uuid::new_v4().to_string(),
            },
            "export_format": "json",
        }))
        .is_ok());
        assert!(checked_relationship_create(&json!({
            "source_person_id": Uuid::new_v4().to_string(),
            "target_person_id": Uuid::new_v4().to_string(),
            "project_id": Uuid::new_v4().to_string(),
            "relationship_type": "reports_to",
            "evidence": [],
        }))
        .is_err());

        let project_id = Uuid::new_v4().to_string();
        assert!(checked_authorization_profile_create(&json!({
            "project_id": project_id,
            "name": "对外回答",
            "classification_max": "L2",
            "allowed_object_types": ["decision"],
            "allowed_person_ids": [],
            "forbidden_topics": [],
            "allowed_provider_policy": "private_only",
            "require_citations": true,
            "require_confirmation": false,
        }))
        .is_ok());
        assert!(checked_authorization_profile_create(&json!({
            "project_id": "111",
            "name": "对外回答",
            "allowed_object_types": [],
            "allowed_provider_policy": "private_only",
        }))
        .is_err());
    }

    #[test]
    fn source_locator_accepts_candidate_and_segment_but_rejects_unknown_fields() {
        let locator: SourceLocator = serde_json::from_value(json!({
            "meeting_id": Uuid::new_v4().to_string(),
            "candidate_id": Uuid::new_v4().to_string(),
            "segment_id": Uuid::new_v4().to_string()
        }))
        .expect("the D6 source locator fields must deserialize");
        assert!(locator.candidate_id.is_some());
        assert!(locator.segment_id.is_some());

        let invalid = serde_json::from_value::<SourceLocator>(json!({
            "meeting_id": Uuid::new_v4().to_string(),
            "transcript_text": "must never enter locator metadata"
        }));
        assert!(invalid.is_err());
    }

    #[test]
    fn knowledge_object_contract_accepts_is_active() {
        let response = decode_knowledge_object(json!({
            "id": "object-1",
            "vault_id": "vault-1",
            "meeting_id": "meeting-1",
            "analysis_id": "analysis-1",
            "source_candidate_id": "candidate-1",
            "object_type": "decision",
            "project_id": "project-1",
            "classification": "L2",
            "title": "Reviewed decision",
            "content": "Ship the reviewed design.",
            "owner": null,
            "due_at": null,
            "source_segment_ids": ["segment-1"],
            "source_candidate_version": 1,
            "version": 1,
            "index_status": "queued",
            "index_task_id": "task-1",
            "embedding_model": null,
            "index_error_code": null,
            "indexed_at": null,
            "is_active": true,
            "source_locator": {
                "meeting_id": "meeting-1",
                "candidate_id": "candidate-1",
                "segment_id": "segment-1"
            },
            "created_at": "2026-08-11T00:00:00Z",
            "updated_at": "2026-08-11T00:00:00Z",
            "idempotent_replay": false
        }))
        .expect("the active-state field is part of the strict knowledge-object contract");

        assert!(response.is_active);
    }

    #[test]
    fn meeting_list_validates_pagination_and_status_filters_before_request() {
        let error =
            meeting_list_query(None, None, Some(101)).expect_err("过大的分页大小必须被拒绝");
        assert!(error.starts_with("INVALID_LIMIT|false|400|"));

        let error = meeting_list_query(
            None,
            Some(MeetingListFilters {
                capture_state: Some("finished".to_string()),
                ..MeetingListFilters::default()
            }),
            None,
        )
        .expect_err("未知状态不能发送到服务端");
        assert!(error.starts_with("INVALID_FILTER|false|400|"));

        let query = meeting_list_query(
            Some("cursor-token".to_string()),
            Some(MeetingListFilters {
                capture_state: Some("sealed".to_string()),
                sync_state: Some("frozen".to_string()),
                ingest_status: Some("queued".to_string()),
            }),
            Some(25),
        )
        .expect("合法游标和筛选条件必须保留");
        assert_eq!(
            query,
            vec![
                ("limit", "25".to_string()),
                ("cursor", "cursor-token".to_string()),
                ("capture_state", "sealed".to_string()),
                ("sync_state", "frozen".to_string()),
                ("ingest_status", "queued".to_string()),
            ]
        );
    }

    #[test]
    fn meeting_id_is_validated_before_network_access() {
        let error =
            validated_meeting_id("not-a-meeting-id").expect_err("非法会议标识不能触发网络请求");
        assert_eq!(error, "INVALID_MEETING_ID|false|400|会议标识无效");
    }

    #[test]
    fn batch_commands_reject_invalid_versions_and_oversized_requests() {
        let candidate_id = Uuid::new_v4().to_string();
        let missing_version = checked_batch(&json!([{"candidate_id": candidate_id}]))
            .expect_err("批量审核必须携带候选当前版本");
        assert!(missing_version.starts_with("INVALID_VERSION|"));

        let oversized = checked_batch(&Value::Array(
            (0..51)
                .map(|_| json!({"candidate_id": Uuid::new_v4(), "expected_version": 1}))
                .collect(),
        ))
        .expect_err("超限批量请求必须在网络调用前失败");
        assert!(oversized.starts_with("INVALID_BATCH|"));
    }

    #[test]
    fn server_errors_never_expose_addresses_or_tokens() {
        assert_eq!(
            safe_server_message("上游地址 https://internal.example/token=secret"),
            "服务端请求失败"
        );
        assert_eq!(safe_server_message("会议不存在"), "会议不存在");
    }

    #[test]
    fn digital_avatar_authorization_uses_an_in_memory_request_body() {
        let script = digital_avatar_authorization_script(
            "one-time-credential-value",
            "11111111-1111-4111-8111-111111111111",
        )
            .expect("authorization script must serialize");
        assert!(script.contains("avatar-authorization"));
        assert!(script.contains("body: JSON.stringify"));
        assert!(script.contains("__knowledgeAvatarRuntimeId"));
        assert!(!script.contains("localStorage"));
        assert!(!script.contains("sessionStorage"));
        assert!(!script.contains("?credential="));
        assert!(!script.contains("commandLine"));
    }

    #[test]
    fn digital_avatar_endpoints_must_be_clean_loopback_urls() {
        let error = "OPENAVATAR_WEBUI_INVALID|false|0|invalid";
        assert!(validated_openavatar_loopback_url("http://127.0.0.1:5173", error).is_ok());
        assert!(validated_openavatar_loopback_url("http://localhost:5173", error).is_ok());
        assert!(validated_openavatar_loopback_url("https://example.com", error).is_err());
        assert!(validated_openavatar_loopback_url(
            "http://127.0.0.1:5173/?token=secret",
            error,
        )
        .is_err());
        assert!(validated_openavatar_loopback_url("http://user@127.0.0.1:5173", error).is_err());
    }
}
