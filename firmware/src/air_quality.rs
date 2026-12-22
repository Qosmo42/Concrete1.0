//! Optional I2C air-quality sensors on I2C0 (+3V3_SENS rail):
//! - Sensirion SCD41 (0x62): CO2 in ppm (periodic 5 s measurement)
//! - Sensirion SGP41 (0x59): raw VOC & NOx indices (measure_raw)
//!
//! Both sensors are auto-probed at boot / after +3V3_SENS power-cycle; if DNP
//! (not populated on the board), they are silently skipped.

pub const SCD41_ADDR: u8 = 0x62;
pub const SGP41_ADDR: u8 = 0x59;

/// SCD41 command: start_periodic_measurement (0x21B1)
pub const SCD41_START_PERIODIC: [u8; 2] = [0x21, 0xB1];
/// SCD41 command: get_data_ready_status (0xE4B8)
pub const SCD41_DATA_READY: [u8; 2] = [0xE4, 0xB8];
/// SCD41 command: read_measurement (0xEC05) -> 9 bytes (CO2+CRC, T+CRC, RH+CRC)
pub const SCD41_READ_MEAS: [u8; 2] = [0xEC, 0x05];

/// SGP41 command: execute_conditioning (0x2612) — mandatory for <= 10 s after power-on / reset
/// before calling measure_raw_signals (0x2619), with default 50% RH (0x8000, CRC 0xA2) & 25 C (0x6666, CRC 0x93).
pub const SGP41_EXECUTE_CONDITIONING: [u8; 8] = [0x26, 0x12, 0x80, 0x00, 0xA2, 0x66, 0x66, 0x93];

/// SGP41 command: measure_raw_signals (0x2619) with default 50% RH (0x8000, CRC 0xA2)
/// and 25 C (0x6666, CRC 0x93) compensation parameters.
pub const SGP41_MEASURE_RAW: [u8; 8] = [0x26, 0x19, 0x80, 0x00, 0xA2, 0x66, 0x66, 0x93];

/// Sensirion CRC-8 (polynomial 0x31, init 0xFF).
pub fn sensirion_crc8(bytes: [u8; 2]) -> u8 {
    let mut crc: u8 = 0xFF;
    for b in bytes {
        crc ^= b;
        for _ in 0..8 {
            crc = if (crc & 0x80) != 0 {
                (crc << 1) ^ 0x31
            } else {
                crc << 1
            };
        }
    }
    crc
}

/// Decode SCD41 get_data_ready_status (3 bytes: MSB, LSB, CRC).
pub fn scd41_is_ready(raw: [u8; 3]) -> bool {
    if sensirion_crc8([raw[0], raw[1]]) != raw[2] {
        return false;
    }
    let word = u16::from_be_bytes([raw[0], raw[1]]);
    (word & 0x07FF) != 0
}

/// Decode CO2 ppm from SCD41 read_measurement (first 3 bytes: MSB, LSB, CRC).
pub fn scd41_decode_co2(raw: [u8; 9]) -> Option<u16> {
    if sensirion_crc8([raw[0], raw[1]]) != raw[2] {
        return None;
    }
    Some(u16::from_be_bytes([raw[0], raw[1]]))
}

/// Decode raw VOC ticks from SGP41 measure_raw (6 bytes: sraw_voc+CRC, sraw_nox+CRC).
pub fn sgp41_decode_voc_raw(raw: [u8; 6]) -> Option<u16> {
    if sensirion_crc8([raw[0], raw[1]]) != raw[2] {
        return None;
    }
    Some(u16::from_be_bytes([raw[0], raw[1]]))
}
