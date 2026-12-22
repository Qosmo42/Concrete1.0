//! Loxone Miniserver Virtual UDP Input payload formatter.
//! Base format: `<room_id>_p=<0|1>;<room_id>_l=<lux>`
//! With optional AQ sensors: `;<room_id>_co2=<ppm>;<room_id>_voc=<raw>`

use core::fmt::Write;
use embassy_time::Duration;
use heapless::String;

pub const EDGE_DUPLICATE_DELAY: Duration = Duration::from_millis(40);
pub const HEARTBEAT_INTERVAL: Duration = Duration::from_secs(20);

pub fn format_loxone_datagram(
    room_id: &str,
    occupied: bool,
    lux: u32,
    co2_ppm: u32,
    voc_raw: u32,
) -> String<128> {
    let mut out: String<128> = String::new();
    let p = u8::from(occupied);
    let _ = write!(&mut out, "{room_id}_p={p};{room_id}_l={lux}");
    if co2_ppm > 0 {
        let _ = write!(&mut out, ";{room_id}_co2={co2_ppm}");
    }
    if voc_raw > 0 {
        let _ = write!(&mut out, ";{room_id}_voc={voc_raw}");
    }
    out
}
