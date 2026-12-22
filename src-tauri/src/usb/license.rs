use std::{
    collections::{BTreeMap, BTreeSet},
    fs,
    path::{Component, Path, PathBuf},
};

use base64::{engine::general_purpose::STANDARD, Engine};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use super::device_probe::{DeviceType, RemovableDevice};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UsbAuthorizationError(pub &'static str);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub struct DeviceLicense {
    pub license_id: Uuid,
    pub product_code: String,
    pub vault_id: Uuid,
    pub device_id: Uuid,
    pub hardware_fingerprint_hash: String,
    pub format_version: u32,
    pub license_version: u32,
    pub issued_at: String,
    pub minimum_app_version: String,
    pub features: BTreeMap<String, bool>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct AppManifestFile {
    path: String,
    size: u64,
    sha256: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct AppManifest {
    app_version: String,
    build_number: String,
    #[allow(dead_code)]
    generated_at: String,
    files: Vec<AppManifestFile>,
}

fn product_root(device: &RemovableDevice) -> PathBuf {
    device.mount_root.join("KnowledgeVault")
}

fn canonical_json(value: &Value) -> Result<Vec<u8>, UsbAuthorizationError> {
    serde_json::to_vec(value).map_err(|_| UsbAuthorizationError("USB_LICENSE_INVALID"))
}

fn normalize(value: Option<&str>) -> String {
    value
        .unwrap_or_default()
        .split_whitespace()
        .collect::<String>()
        .to_ascii_uppercase()
}

fn stable_instance(value: Option<&str>) -> String {
    normalize(value)
        .split("&0&")
        .next()
        .unwrap_or_default()
        .to_string()
}

pub fn hardware_fingerprint(
    device: &RemovableDevice,
    device_id: Uuid,
) -> Result<String, UsbAuthorizationError> {
    let serial = normalize(device.disk_serial.as_deref());
    let vid = normalize(device.vid.as_deref());
    let pid = normalize(device.pid.as_deref());
    let instance = stable_instance(device.device_instance_id.as_deref());
    if ["", "0", "00000000", "UNKNOWN", "NONE", "N/A", "DEFAULT"].contains(&serial.as_str())
        || vid.is_empty()
        || pid.is_empty()
        || instance.is_empty()
    {
        return Err(UsbAuthorizationError("USB_UNSUPPORTED_DEVICE"));
    }
    let value = json!({
        "device_id": device_id.to_string().to_ascii_lowercase(),
        "device_instance_id": instance,
        "disk_serial": serial,
        "pid": pid,
        "vid": vid,
    });
    Ok(hex::encode(Sha256::digest(canonical_json(&value)?)))
}

fn is_within(path: &Path, root: &Path) -> bool {
    match (path.canonicalize(), root.canonicalize()) {
        (Ok(path), Ok(root)) => path.starts_with(root),
        _ => false,
    }
}

fn sha256_file(path: &Path) -> Result<String, UsbAuthorizationError> {
    let bytes = fs::read(path).map_err(|_| UsbAuthorizationError("APP_INTEGRITY_CHECK_FAILED"))?;
    Ok(hex::encode(Sha256::digest(bytes)))
}

fn manifest_file_path(root: &Path, value: &str) -> Result<PathBuf, UsbAuthorizationError> {
    let relative = Path::new(value);
    if value.is_empty()
        || relative.is_absolute()
        || relative
            .components()
            .any(|component| !matches!(component, Component::Normal(_)))
        || value.ends_with(".env")
        || value.starts_with("vault/")
        || value.starts_with("runtime/")
        || value.starts_with("license/")
    {
        return Err(UsbAuthorizationError("APP_INTEGRITY_CHECK_FAILED"));
    }
    Ok(root.join(relative))
}

fn verify_application_manifest(
    device: &RemovableDevice,
    public_key: &[u8; 32],
    expected_app_version: &str,
    expected_build_number: &str,
) -> Result<(), UsbAuthorizationError> {
    let root = product_root(device);
    let manifest_path = root.join("license/app-manifest.json");
    let signature_path = root.join("license/app-manifest.sig");
    let raw =
        fs::read(&manifest_path).map_err(|_| UsbAuthorizationError("APP_MANIFEST_MISSING"))?;
    let signature_text = fs::read_to_string(signature_path)
        .map_err(|_| UsbAuthorizationError("APP_MANIFEST_MISSING"))?;
    let signature_bytes = STANDARD
        .decode(signature_text.trim())
        .map_err(|_| UsbAuthorizationError("APP_MANIFEST_SIGNATURE_INVALID"))?;
    let signature = Signature::from_slice(&signature_bytes)
        .map_err(|_| UsbAuthorizationError("APP_MANIFEST_SIGNATURE_INVALID"))?;
    let key = VerifyingKey::from_bytes(public_key)
        .map_err(|_| UsbAuthorizationError("APP_MANIFEST_SIGNATURE_INVALID"))?;
    key.verify(&raw, &signature)
        .map_err(|_| UsbAuthorizationError("APP_MANIFEST_SIGNATURE_INVALID"))?;

    let value: Value = serde_json::from_slice(&raw)
        .map_err(|_| UsbAuthorizationError("APP_INTEGRITY_CHECK_FAILED"))?;
    if canonical_json(&value)? != raw {
        return Err(UsbAuthorizationError("APP_INTEGRITY_CHECK_FAILED"));
    }
    let manifest: AppManifest = serde_json::from_value(value)
        .map_err(|_| UsbAuthorizationError("APP_INTEGRITY_CHECK_FAILED"))?;
    if manifest.app_version != expected_app_version
        || manifest.build_number != expected_build_number
        || manifest.files.is_empty()
    {
        return Err(UsbAuthorizationError("APP_INTEGRITY_CHECK_FAILED"));
    }

    let mut paths = BTreeSet::new();
    let executable_relative = device
        .executable_path
        .canonicalize()
        .ok()
        .and_then(|path| {
            root.canonicalize().ok().and_then(|root| {
                path.strip_prefix(root)
                    .ok()
                    .map(|value| value.to_path_buf())
            })
        })
        .map(|path| path.to_string_lossy().replace('\\', "/"));
    let mut contains_executable = false;
    for file in &manifest.files {
        let path = manifest_file_path(&root, &file.path)?;
        if !paths.insert(file.path.as_str())
            || file.sha256.len() != 64
            || !file
                .sha256
                .chars()
                .all(|character| character.is_ascii_hexdigit())
            || !path.is_file()
            || fs::metadata(&path)
                .map_err(|_| UsbAuthorizationError("APP_INTEGRITY_CHECK_FAILED"))?
                .len()
                != file.size
            || sha256_file(&path)? != file.sha256
        {
            return Err(UsbAuthorizationError("APP_INTEGRITY_CHECK_FAILED"));
        }
        contains_executable |= executable_relative.as_deref() == Some(file.path.as_str());
    }
    if !contains_executable {
        return Err(UsbAuthorizationError("APP_INTEGRITY_CHECK_FAILED"));
    }
    Ok(())
}

pub fn authorize_device(
    device: &RemovableDevice,
    public_key: &[u8; 32],
    product_code: &str,
    supported_format_version: u32,
) -> Result<DeviceLicense, UsbAuthorizationError> {
    if !device.present {
        return Err(UsbAuthorizationError("USB_NOT_FOUND"));
    }
    let root = product_root(device);
    let document_path = root.join("license/device.json");
    let signature_path = root.join("license/device.sig");
    let raw = fs::read(document_path).map_err(|_| UsbAuthorizationError("USB_LICENSE_MISSING"))?;
    let signature_text = fs::read_to_string(signature_path)
        .map_err(|_| UsbAuthorizationError("USB_LICENSE_MISSING"))?;
    let value: Value =
        serde_json::from_slice(&raw).map_err(|_| UsbAuthorizationError("USB_LICENSE_INVALID"))?;
    if canonical_json(&value)? != raw {
        return Err(UsbAuthorizationError("USB_LICENSE_INVALID"));
    }
    let license: DeviceLicense =
        serde_json::from_value(value).map_err(|_| UsbAuthorizationError("USB_LICENSE_INVALID"))?;
    if license.format_version != supported_format_version {
        return Err(UsbAuthorizationError("USB_FORMAT_UNSUPPORTED"));
    }
    if license.product_code != product_code {
        return Err(UsbAuthorizationError("USB_LICENSE_INVALID"));
    }
    let signature_bytes = STANDARD
        .decode(signature_text.trim())
        .map_err(|_| UsbAuthorizationError("USB_SIGNATURE_INVALID"))?;
    let signature = Signature::from_slice(&signature_bytes)
        .map_err(|_| UsbAuthorizationError("USB_SIGNATURE_INVALID"))?;
    let key = VerifyingKey::from_bytes(public_key)
        .map_err(|_| UsbAuthorizationError("USB_SIGNATURE_INVALID"))?;
    key.verify(&raw, &signature)
        .map_err(|_| UsbAuthorizationError("USB_SIGNATURE_INVALID"))?;
    if device.device_type != DeviceType::Removable || !is_within(&device.executable_path, &root) {
        return Err(UsbAuthorizationError("APP_NOT_ON_LICENSED_USB"));
    }
    if hardware_fingerprint(device, license.device_id)? != license.hardware_fingerprint_hash {
        return Err(UsbAuthorizationError("USB_DEVICE_MISMATCH"));
    }
    if !device.writable {
        return Err(UsbAuthorizationError("USB_READ_ONLY"));
    }
    Ok(license)
}

/// Validates both immutable release evidence sets after the shared device probe
/// located the candidate USB. Production code must call this instead of using
/// only the device-license check.
pub fn authorize_release_device(
    device: &RemovableDevice,
    device_public_key: &[u8; 32],
    manifest_public_key: &[u8; 32],
    product_code: &str,
    supported_format_version: u32,
    expected_app_version: &str,
    expected_build_number: &str,
) -> Result<DeviceLicense, UsbAuthorizationError> {
    if device_public_key == manifest_public_key {
        return Err(UsbAuthorizationError("APP_MANIFEST_SIGNATURE_INVALID"));
    }
    let license = authorize_device(
        device,
        device_public_key,
        product_code,
        supported_format_version,
    )?;
    verify_application_manifest(
        device,
        manifest_public_key,
        expected_app_version,
        expected_build_number,
    )?;
    Ok(license)
}
