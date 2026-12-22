//! Authenticated PC-Push Wi-Fi OTA Receiver (TCP :8080, no_std).
//!
//! Security layers:
//! 1. Hardware TRNG 32-byte single-use nonce (challenge-response, zero replay attacks).
//! 2. Constant-time HMAC-SHA256(OTA_PSK, nonce || size_le32 || image_sha256) verified
//!    BEFORE erasing any flash sector (prevents unauthorized flash-wear DoS).
//! 3. Full-stream SHA-256 verification before flipping otadata to PendingVerify.
//! 4. Hardware Secure Boot V2 (ECDSA-P256 in ESP-IDF bootloader) verifies signature on boot;
//!    if new image fails to boot or crashes before 30 s ALIVE check, U10 TPS3823 resets MCU
//!    and bootloader automatically rolls back to the previous working slot.

use core::sync::atomic::{AtomicBool, Ordering};
use embassy_net::tcp::TcpSocket;
use embassy_time::{Duration, Timer};
use embedded_storage::{ReadStorage, Storage};
use esp_hal::rng::Rng;
use esp_storage::FlashStorage;
use hmac::{Hmac, Mac};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

type HmacSha256 = Hmac<Sha256>;

pub const OTA_PORT: u16 = 8080;
pub const OTA_MAGIC: [u8; 4] = *b"OTA1";
pub const OTADATA_OFFSET: u32 = 0x17000;
pub const OTA0_OFFSET: u32 = 0x20000;
pub const OTA1_OFFSET: u32 = 0x200000;
pub const OTA_SLOT_SIZE: u32 = 0x1E0000; // 1.875 MB per partitions.csv

/// Set true while flash erase/write is active so watchdog_task pauses ALIVE window expiry
/// while continuing to toggle external TPS3823 WDI.
pub static OTA_IN_PROGRESS: AtomicBool = AtomicBool::new(false);

const AUTH_FAIL_BACKOFF: Duration = Duration::from_secs(5);
const HEADER_LEN: usize = 4 + 4 + 32 + 32; // magic(4) + size(4) + sha256(32) + hmac(32) = 72 bytes

/// Determine which OTA slot is currently inactive (target for next update) by reading otadata seq.
fn select_inactive_slot(flash: &mut FlashStorage) -> (u32, u32) {
    let mut s0 = [0u8; 32];
    let mut s1 = [0u8; 32];
    let _ = flash.read(OTADATA_OFFSET, &mut s0);
    let _ = flash.read(OTADATA_OFFSET + 0x1000, &mut s1);
    let seq0 = u32::from_le_bytes([s0[0], s0[1], s0[2], s0[3]]);
    let seq1 = u32::from_le_bytes([s1[0], s1[1], s1[2], s1[3]]);
    let v0 = seq0 != 0xFFFF_FFFF;
    let v1 = seq1 != 0xFFFF_FFFF;
    match (v0, v1) {
        (true, true) if seq1 > seq0 => (OTA0_OFFSET, seq1.wrapping_add(1)),
        (true, _) => (OTA1_OFFSET, seq0.wrapping_add(1)),
        (false, true) => (OTA0_OFFSET, seq1.wrapping_add(1)),
        (false, false) => (OTA1_OFFSET, 1),
    }
}

/// Write minimal ESP-IDF otadata entry (state = 0x00 = ESP_OTA_IMG_NEW / PendingVerify).
/// Bootloader verifies ECDSA-P256 signature on reboot and rolls back if not marked valid.
fn commit_otadata_pending(flash: &mut FlashStorage, target_offset: u32, next_seq: u32) -> bool {
    let otadata_sector = if target_offset == OTA0_OFFSET {
        OTADATA_OFFSET
    } else {
        OTADATA_OFFSET + 0x1000
    };
    let mut entry = [0xFFu8; 32];
    entry[0..4].copy_from_slice(&next_seq.to_le_bytes());
    // Bytes 24..28: ota_state = 0x0000_0000 (ESP_OTA_IMG_NEW -> PendingVerify)
    entry[24..28].copy_from_slice(&0u32.to_le_bytes());
    // Bytes 28..32: ESP-IDF bootloader CRC32 of ota_seq:
    // esp_rom_crc32_le(UINT32_MAX, &ota_seq, 4) pre-inverts crc = ~UINT32_MAX = 0x0000_0000!
    let crc = esp_rom_crc32_le_u32_max(&entry[0..4]);
    entry[28..32].copy_from_slice(&crc.to_le_bytes());
    flash.write(otadata_sector, &entry).is_ok()
}

/// Mark currently booted OTA image as VALID (0x02 = ESP_OTA_IMG_VALID) after 30 s healthy run.
pub fn confirm_running_image_valid() {
    let mut flash = FlashStorage::new();
    let mut s0 = [0u8; 32];
    let mut s1 = [0u8; 32];
    let _ = flash.read(OTADATA_OFFSET, &mut s0);
    let _ = flash.read(OTADATA_OFFSET + 0x1000, &mut s1);
    let seq0 = u32::from_le_bytes([s0[0], s0[1], s0[2], s0[3]]);
    let seq1 = u32::from_le_bytes([s1[0], s1[1], s1[2], s1[3]]);
    let (active_sector, mut entry) = if seq1 != 0xFFFF_FFFF && (seq0 == 0xFFFF_FFFF || seq1 > seq0)
    {
        (OTADATA_OFFSET + 0x1000, s1)
    } else if seq0 != 0xFFFF_FFFF {
        (OTADATA_OFFSET, s0)
    } else {
        return;
    };
    let state = u32::from_le_bytes([entry[24], entry[25], entry[26], entry[27]]);
    if state == 0x0000_0000 || state == 0x0000_0001 {
        entry[24..28].copy_from_slice(&2u32.to_le_bytes()); // ESP_OTA_IMG_VALID
        let _ = flash.write(active_sector, &entry);
    }
}

/// Exact bit-for-bit match to ESP32-C6 ROM `esp_rom_crc32_le(UINT32_MAX, buf, len)` used by
/// ESP-IDF's `bootloader_common_ota_select_crc` to validate `otadata` sectors.
/// Note: ROM `esp_rom_crc32_le(crc, buf, len)` starts with `crc = ~crc`, so passing
/// `UINT32_MAX` (`0xFFFF_FFFF`) initializes the internal shift register to `0x0000_0000`.
fn esp_rom_crc32_le_u32_max(data: &[u8]) -> u32 {
    let mut crc: u32 = !0xFFFF_FFFFu32; // 0x0000_0000
    for &b in data {
        crc ^= b as u32;
        for _ in 0..8 {
            crc = if (crc & 1) != 0 {
                (crc >> 1) ^ 0xEDB8_8320
            } else {
                crc >> 1
            };
        }
    }
    !crc
}

async fn read_exact(socket: &mut TcpSocket<'_>, mut dst: &mut [u8]) -> Result<(), ()> {
    while !dst.is_empty() {
        match socket.read(dst).await {
            Ok(0) | Err(_) => return Err(()),
            Ok(n) => dst = &mut dst[n..],
        }
    }
    Ok(())
}

/// Handle one incoming authenticated PC-push OTA connection.
/// Returns `true` if a new signed image was verified, written, and committed (caller should reboot).
pub async fn handle_ota_session(
    socket: &mut TcpSocket<'_>,
    rng: &mut Rng,
    ota_psk: &[u8],
) -> bool {
    // 1. Generate fresh 32-byte hardware TRNG challenge nonce and send to PC
    let mut nonce = [0u8; 32];
    rng.read(&mut nonce);
    if socket.write(&nonce).await.is_err() {
        return false;
    }

    // 2. Receive 72-byte authenticated header: magic(4) | size_le32(4) | sha256(32) | hmac(32)
    let mut hdr = [0u8; HEADER_LEN];
    if read_exact(socket, &mut hdr).await.is_err() {
        return false;
    }
    if hdr[0..4] != OTA_MAGIC {
        let _ = socket.write(b"ERR_MAGIC\n").await;
        Timer::after(AUTH_FAIL_BACKOFF).await;
        return false;
    }

    let img_size = u32::from_le_bytes([hdr[4], hdr[5], hdr[6], hdr[7]]);
    if img_size == 0 || img_size > OTA_SLOT_SIZE {
        let _ = socket.write(b"ERR_SIZE\n").await;
        Timer::after(AUTH_FAIL_BACKOFF).await;
        return false;
    }
    let expected_sha = &hdr[8..40];
    let provided_hmac = &hdr[40..72];

    // 3. Constant-time HMAC-SHA256 verification BEFORE touching flash
    let Ok(mut mac) = HmacSha256::new_from_slice(ota_psk) else {
        return false;
    };
    mac.update(&nonce);
    mac.update(&hdr[4..40]); // size_le32 || expected_sha256
    let expected_hmac = mac.finalize().into_bytes();
    if !bool::from(expected_hmac.as_slice().ct_eq(provided_hmac)) {
        let _ = socket.write(b"ERR_AUTH\n").await;
        Timer::after(AUTH_FAIL_BACKOFF).await;
        return false;
    }
    if socket.write(b"READY\n").await.is_err() {
        return false;
    }

    // 4. Stream image into inactive OTA flash slot while computing running SHA-256
    OTA_IN_PROGRESS.store(true, Ordering::Release);
    let mut flash = FlashStorage::new();
    let (target_offset, next_seq) = select_inactive_slot(&mut flash);
    let mut hasher = Sha256::new();
    let mut written: u32 = 0;
    let mut buf = [0u8; 4096]; // 4 KB NOR flash sector-aligned streaming writes

    while written < img_size {
        let remaining = (img_size - written) as usize;
        let to_read = remaining.min(buf.len());
        if read_exact(socket, &mut buf[..to_read]).await.is_err() {
            OTA_IN_PROGRESS.store(false, Ordering::Release);
            let _ = socket.write(b"ERR_IO\n").await;
            return false;
        }
        hasher.update(&buf[..to_read]);
        if flash
            .write(target_offset + written, &buf[..to_read])
            .is_err()
        {
            OTA_IN_PROGRESS.store(false, Ordering::Release);
            let _ = socket.write(b"ERR_FLASH\n").await;
            return false;
        }
        written += to_read as u32;
    }

    // 5. Verify full-image SHA-256 before committing otadata
    let computed_sha = hasher.finalize();
    if !bool::from(computed_sha.as_slice().ct_eq(expected_sha)) {
        OTA_IN_PROGRESS.store(false, Ordering::Release);
        let _ = socket.write(b"ERR_SHA256\n").await;
        return false;
    }

    if !commit_otadata_pending(&mut flash, target_offset, next_seq) {
        OTA_IN_PROGRESS.store(false, Ordering::Release);
        let _ = socket.write(b"ERR_OTADATA\n").await;
        return false;
    }

    let _ = socket.write(b"OK_REBOOT\n").await;
    let _ = socket.flush().await;
    Timer::after(Duration::from_millis(250)).await;
    OTA_IN_PROGRESS.store(false, Ordering::Release);
    true
}
