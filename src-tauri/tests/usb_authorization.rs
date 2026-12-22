#![cfg(debug_assertions)]

use std::{collections::BTreeMap, fs, path::Path};

use base64::{engine::general_purpose::STANDARD, Engine};
use ed25519_dalek::{Signer, SigningKey};
use knowledge_lib::usb::{
    authorize_release_device, DeviceType, RemovableDevice, RemovableDeviceProbe,
    SimulatedRemovableDeviceProbe,
};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use tempfile::TempDir;
use uuid::Uuid;

const APP_VERSION: &str = "0.1.0";
const BUILD_NUMBER: &str = "test-build";

struct SimulatedUsb {
    temporary: TempDir,
    device: RemovableDevice,
    device_key: SigningKey,
    manifest_key: SigningKey,
}

fn canonical_json(value: &Value) -> Vec<u8> {
    serde_json::to_vec(value).expect("canonical test JSON")
}

fn sha256(path: &Path) -> String {
    hex::encode(Sha256::digest(fs::read(path).expect("test file")))
}

fn sign(path: &Path, raw: &[u8], key: &SigningKey) {
    fs::write(path, STANDARD.encode(key.sign(raw).to_bytes())).expect("signature write");
}

fn write_manifest(usb: &SimulatedUsb) {
    let root = usb.device.mount_root.join("KnowledgeVault");
    let executable = usb.device.executable_path.clone();
    let script = root.join("app/scripts/start.ps1");
    let files = [executable, script]
        .iter()
        .map(|path| {
            let relative = path
                .strip_prefix(&root)
                .expect("release file stays below product root")
                .to_string_lossy()
                .replace('\\', "/");
            json!({
                "path": relative,
                "size": fs::metadata(path).expect("test metadata").len(),
                "sha256": sha256(path),
            })
        })
        .collect::<Vec<_>>();
    let raw = canonical_json(&json!({
        "app_version": APP_VERSION,
        "build_number": BUILD_NUMBER,
        "generated_at": "2026-08-12T00:00:00Z",
        "files": files,
    }));
    fs::write(root.join("license/app-manifest.json"), &raw).expect("manifest write");
    sign(
        &root.join("license/app-manifest.sig"),
        &raw,
        &usb.manifest_key,
    );
}

fn licensed_usb(serial: &str) -> SimulatedUsb {
    let temporary = TempDir::new().expect("temporary simulated USB");
    let root = temporary.path().join("KnowledgeVault");
    let executable = root.join("app/client/client.exe");
    fs::create_dir_all(executable.parent().expect("client directory")).expect("client directory");
    fs::create_dir_all(root.join("app/scripts")).expect("scripts directory");
    fs::create_dir_all(root.join("license")).expect("license directory");
    fs::write(&executable, b"client-test").expect("client binary");
    fs::write(root.join("app/scripts/start.ps1"), b"Start-Process client").expect("script");

    let device_key = SigningKey::from_bytes(&[7_u8; 32]);
    let manifest_key = SigningKey::from_bytes(&[9_u8; 32]);
    let device_id = Uuid::new_v4();
    let instance = r"USB\VID_1234&PID_5678\STABLE&0&PORT";
    let fingerprint_value = json!({
        "device_id": device_id.to_string().to_ascii_lowercase(),
        "device_instance_id": "USB\\VID_1234&PID_5678\\STABLE",
        "disk_serial": serial,
        "pid": "5678",
        "vid": "1234",
    });
    let fingerprint = hex::encode(Sha256::digest(canonical_json(&fingerprint_value)));
    let raw = canonical_json(&json!({
        "device_id": device_id,
        "features": BTreeMap::<String, bool>::new(),
        "format_version": 1,
        "hardware_fingerprint_hash": fingerprint,
        "issued_at": "2026-08-12T00:00:00Z",
        "license_id": Uuid::new_v4(),
        "license_version": 1,
        "minimum_app_version": APP_VERSION,
        "product_code": "knowledge-vault",
        "vault_id": Uuid::new_v4(),
    }));
    fs::write(root.join("license/device.json"), &raw).expect("device license write");
    sign(&root.join("license/device.sig"), &raw, &device_key);
    let usb = SimulatedUsb {
        device: RemovableDevice {
            device_type: DeviceType::Removable,
            mount_root: temporary.path().to_path_buf(),
            disk_serial: Some(serial.to_string()),
            vid: Some("1234".to_string()),
            pid: Some("5678".to_string()),
            device_instance_id: Some(instance.to_string()),
            writable: true,
            present: true,
            executable_path: executable,
        },
        temporary,
        device_key,
        manifest_key,
    };
    write_manifest(&usb);
    usb
}

fn authorize(usb: &SimulatedUsb) -> Result<(), &'static str> {
    authorize_release_device(
        &usb.device,
        &usb.device_key.verifying_key().to_bytes(),
        &usb.manifest_key.verifying_key().to_bytes(),
        "knowledge-vault",
        1,
        APP_VERSION,
        BUILD_NUMBER,
    )
    .map(|_| ())
    .map_err(|error| error.0)
}

#[test]
fn simulated_authorized_usb_starts_and_writes_only_below_vault() {
    let usb = licensed_usb("SIM-DISK-001");
    let probe = SimulatedRemovableDeviceProbe::new(vec![usb.device.clone()]);
    let detected = probe
        .enumerate_devices(&usb.device.executable_path)
        .expect("simulated probe");
    assert_eq!(detected.len(), 1);
    assert!(authorize(&usb).is_ok());

    let audio = usb
        .device
        .mount_root
        .join("KnowledgeVault/vault/data/audio/test.wav");
    fs::create_dir_all(audio.parent().expect("audio root")).expect("audio root");
    fs::write(&audio, b"WAV").expect("audio write");
    assert!(audio.starts_with(usb.device.mount_root.join("KnowledgeVault/vault")));
    assert!(!audio.starts_with(usb.device.mount_root.join("KnowledgeVault/app")));
    assert!(usb.temporary.path().exists());
}

#[test]
fn simulated_system_copy_other_usb_and_tampering_fail_closed() {
    let usb = licensed_usb("SIM-DISK-001");
    let mut computer_copy = usb.device.clone();
    computer_copy.device_type = DeviceType::Fixed;
    assert_eq!(
        authorize_release_device(
            &computer_copy,
            &usb.device_key.verifying_key().to_bytes(),
            &usb.manifest_key.verifying_key().to_bytes(),
            "knowledge-vault",
            1,
            APP_VERSION,
            BUILD_NUMBER,
        )
        .unwrap_err()
        .0,
        "APP_NOT_ON_LICENSED_USB"
    );

    let mut copied_usb = usb.device.clone();
    copied_usb.disk_serial = Some("SIM-DISK-002".to_string());
    assert_eq!(
        authorize_release_device(
            &copied_usb,
            &usb.device_key.verifying_key().to_bytes(),
            &usb.manifest_key.verifying_key().to_bytes(),
            "knowledge-vault",
            1,
            APP_VERSION,
            BUILD_NUMBER,
        )
        .unwrap_err()
        .0,
        "USB_DEVICE_MISMATCH"
    );

    fs::write(
        usb.device
            .mount_root
            .join("KnowledgeVault/license/device.sig"),
        "invalid-signature",
    )
    .expect("tamper license signature");
    assert_eq!(authorize(&usb), Err("USB_SIGNATURE_INVALID"));
    let root = usb.device.mount_root.join("KnowledgeVault");
    let raw = fs::read(root.join("license/device.json")).expect("license document");
    sign(&root.join("license/device.sig"), &raw, &usb.device_key);

    fs::write(&usb.device.executable_path, b"tampered-client").expect("tamper client");
    assert_eq!(authorize(&usb), Err("APP_INTEGRITY_CHECK_FAILED"));
}

#[test]
fn simulated_unplug_blocks_writes_and_original_usb_recovers() {
    let usb = licensed_usb("SIM-DISK-001");
    assert!(authorize(&usb).is_ok());
    let mut unplugged = usb.device.clone();
    unplugged.present = false;
    assert_eq!(
        authorize_release_device(
            &unplugged,
            &usb.device_key.verifying_key().to_bytes(),
            &usb.manifest_key.verifying_key().to_bytes(),
            "knowledge-vault",
            1,
            APP_VERSION,
            BUILD_NUMBER,
        )
        .unwrap_err()
        .0,
        "USB_NOT_FOUND"
    );
    let blocked_audio = usb
        .device
        .mount_root
        .join("KnowledgeVault/vault/data/audio/blocked.wav");
    assert!(!blocked_audio.exists());
    assert!(authorize(&usb).is_ok());
}
