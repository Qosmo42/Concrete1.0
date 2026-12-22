//! Minimal async/blocking I2C driver for Vishay VEML6030 / VEML7700 top-view ambient light sensor
//! (I2C address 0x10 with ADDR tied to GND; identical registers 0x00 ALS_CONF & 0x04 ALS_DATA
//! and identical 0.2304 lux/count resolution at Gain = 1/4, IT = 100 ms).

pub const VEML7700_ADDR: u8 = 0x10;
const REG_ALS_CONF: u8 = 0x00;
const REG_ALS_DATA: u8 = 0x04;

/// Configuration: Gain = 1/4 (bits 12:11 = 11), Integration Time = 100 ms (bits 9:6 = 0000),
/// Power on (bit 0 = 0). Resolution = 0.2304 lux/count -> covers 0..15,099 lux cleanly.
pub const ALS_CONF_GAIN_1_4_IT_100MS: [u8; 3] = [REG_ALS_CONF, 0x00, 0x18];
const LUX_PER_COUNT_MILLI: u32 = 230; // 0.2304 lux/count

pub fn init_cmd() -> [u8; 3] {
    ALS_CONF_GAIN_1_4_IT_100MS
}

pub fn data_reg() -> u8 {
    REG_ALS_DATA
}

/// Convert raw 16-bit ALS reading to integer lux.
pub fn raw_to_lux(raw_le: [u8; 2]) -> u32 {
    let counts = u16::from_le_bytes(raw_le) as u32;
    (counts * LUX_PER_COUNT_MILLI) / 1000
}
