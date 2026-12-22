//! Zero-allocation binary protocol parser for Hi-Link HLK-LD2410C (24 GHz mmWave radar, 256000 baud).

pub const HEADER: [u8; 4] = [0xF4, 0xF3, 0xF2, 0xF1];
pub const FOOTER: [u8; 4] = [0xF8, 0xF7, 0xF6, 0xF5];

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct RadarTarget {
    pub target_state: u8,       // 0=none, 1=moving, 2=static, 3=moving+static
    pub moving_dist_cm: u16,
    pub moving_energy: u8,
    pub static_dist_cm: u16,
    pub static_energy: u8,
    pub detect_dist_cm: u16,
}

impl RadarTarget {
    pub fn is_present(&self) -> bool {
        self.target_state != 0
    }
}

pub struct Ld2410Parser {
    buf: [u8; 64],
    len: usize,
    in_frame: bool,
    hdr_match: usize,
}

impl Ld2410Parser {
    pub const fn new() -> Self {
        Self {
            buf: [0; 64],
            len: 0,
            in_frame: false,
            hdr_match: 0,
        }
    }

    /// Feed one UART byte; returns `Some(RadarTarget)` when a complete valid frame is parsed.
    pub fn push(&mut self, byte: u8) -> Option<RadarTarget> {
        if !self.in_frame {
            if byte == HEADER[self.hdr_match] {
                self.hdr_match += 1;
                if self.hdr_match == HEADER.len() {
                    self.in_frame = true;
                    self.len = 0;
                    self.hdr_match = 0;
                }
            } else {
                self.hdr_match = usize::from(byte == HEADER[0]);
            }
            return None;
        }

        if self.len >= self.buf.len() {
            self.in_frame = false;
            self.len = 0;
            return None;
        }
        self.buf[self.len] = byte;
        self.len += 1;

        if self.len >= 4 && self.buf[self.len - 4..self.len] == FOOTER {
            let payload_len = self.len - 4;
            let res = Self::decode_payload(&self.buf[..payload_len]);
            self.in_frame = false;
            self.len = 0;
            return res;
        }
        None
    }

    fn decode_payload(p: &[u8]) -> Option<RadarTarget> {
        // Basic reporting frame layout after F4 F3 F2 F1:
        // [0..2]: data_len (LE), [2]: data_type (0x02=normal, 0x01=eng), [3]: head (0xAA),
        // [4]: target_state, [5..7]: moving_dist, [7]: moving_energy,
        // [8..10]: static_dist, [10]: static_energy, [11..13]: detect_dist
        if p.len() < 13 || p[3] != 0xAA {
            return None;
        }
        Some(RadarTarget {
            target_state: p[4],
            moving_dist_cm: u16::from_le_bytes([p[5], p[6]]),
            moving_energy: p[7],
            static_dist_cm: u16::from_le_bytes([p[8], p[9]]),
            static_energy: p[10],
            detect_dist_cm: u16::from_le_bytes([p[11], p[12]]),
        })
    }
}
