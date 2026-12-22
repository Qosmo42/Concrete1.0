//! Sensor Fusion state machine:
//! - Transition 0 -> 1 ONLY on PIR rising edge (eliminates through-wall radar false triggers).
//! - Hold state 1 while PIR OR 24 GHz mmWave radar detects presence.
//! - Clear 1 -> 0 after configurable holdover timeout (default 5 s) once both sensors are clear.

use embassy_time::{Duration, Instant};

pub const DEFAULT_HOLDOVER: Duration = Duration::from_secs(5);

pub struct PresenceFusion {
    occupied: bool,
    pir_active: bool,
    radar_active: bool,
    clear_since: Option<Instant>,
    holdover: Duration,
}

impl PresenceFusion {
    pub const fn new(holdover: Duration) -> Self {
        Self {
            occupied: false,
            pir_active: false,
            radar_active: false,
            clear_since: None,
            holdover,
        }
    }

    pub fn is_occupied(&self) -> bool {
        self.occupied
    }

    /// Triggered on PIR rising edge -> immediately enters occupied state.
    /// Returns `true` if `occupied` changed (`0 -> 1`).
    pub fn on_pir_rising(&mut self) -> bool {
        self.pir_active = true;
        self.clear_since = None;
        if !self.occupied {
            self.occupied = true;
            return true;
        }
        false
    }

    pub fn update_inputs(&mut self, pir_high: bool, radar_present: bool, now: Instant) -> bool {
        self.pir_active = pir_high;
        self.radar_active = radar_present;

        if !self.occupied {
            return false;
        }

        if self.pir_active || self.radar_active {
            self.clear_since = None;
            return false;
        }

        match self.clear_since {
            None => {
                self.clear_since = Some(now);
                false
            }
            Some(since) if now.saturating_duration_since(since) >= self.holdover => {
                self.occupied = false;
                self.clear_since = None;
                true // edge 1 -> 0
            }
            Some(_) => false,
        }
    }
}
