//! DIY Ceiling Presence Sensor — ESP32-C6 (Rust no_std, esp-hal + embassy).
//!
//! Hardware pinout (matches hardware/loxone-presence-sensor.kicad_sch):
//! - GPIO0  : I2C_SDA (VEML7700 0x10, SCD41 0x62, SGP41 0x59; 4.7k pull-ups on +3V3_SENS)
//! - GPIO1  : I2C_SCL (4.7k pull-ups on +3V3_SENS)
//! - GPIO2  : PIR_OUT (Panasonic EKMC1603111, rising-edge interrupt, powered from +3V3_SENS)
//! - GPIO3  : RADAR_OUT (HLK-LD2410C binary backup output)
//! - GPIO6  : UART1_TX -> 1k anti-backpower -> HLK-LD2410C RXD (256000 baud)
//! - GPIO7  : UART1_RX <- HLK-LD2410C TXD (256000 baud)
//! - GPIO18 : STATUS_LED (diagnostic, off during normal run)
//! - GPIO19 : WDT_WDI -> External HW Watchdog U10 (TPS3823-33DBVR, 1.6 s timeout, 2.93 V BOD)
//!            Remove physical jumper J2 (WDT_EN) to isolate U10 /RESET from EN during JTAG debug.
//! - GPIO20 : SENS_3V3_EN -> U9 TLV75533PDBV EN (+3V3_SENS with active output discharge)
//! - GPIO21 : RADAR_5V_EN -> Q2/Q1 high-side switch (+5V_RADAR with 10k discharge)
//!
//! External Silicon HW Watchdog + All-Task ALIVE Supervision:
//! 1. U10 (TPS3823-33DBVR): toggled on GPIO19 (WDT_WDI) every 400 ms while ALL 5 tasks
//!    (wifi, pir, radar, i2c, fusion) check into ALIVE_BITS within every 5 s window.
//!    If any task hangs, toggling stops -> U10 asserts 200 ms hard RESET on EN within 1.6 s.
//!    In ROM bootloader / USB-JTAG flashing, GPIO19 is Hi-Z so TPS3823 auto-pauses.
//! 2. Sensor-rail HW power-cycle watchdog (watchdog_task):
//!    - Power-cycles +3V3_SENS (GPIO20 Low 250 ms -> High) after 3 consecutive I2C errors.
//!    - Power-cycles +5V_RADAR (GPIO21 Low 300 ms -> High) if UART1 silent > 10 s.

#![no_std]
#![no_main]

mod air_quality;
mod fusion;
mod ld2410;
mod loxone_udp;
mod ota;
mod veml7700;

use core::net::Ipv4Addr;
use core::sync::atomic::{AtomicBool, AtomicU32, Ordering};

use embassy_executor::Spawner;
use embassy_futures::select::{select, Either};
use embassy_net::udp::{PacketMetadata, UdpSocket};
use embassy_net::{IpEndpoint, Runner, StackResources};
use embassy_sync::blocking_mutex::raw::CriticalSectionRawMutex;
use embassy_sync::signal::Signal;
use embassy_time::{Duration, Instant, Timer};
use esp_backtrace as _;
use esp_hal::clock::CpuClock;
use esp_hal::gpio::{Input, Level, Output, Pull};
use esp_hal::i2c::master::{Config as I2cConfig, I2c};
use esp_hal::rng::Rng;
use esp_hal::timer::timg::TimerGroup;
use esp_hal::uart::{Config as UartConfig, Uart};
use esp_wifi::wifi::{
    ClientConfiguration, Configuration, PowerSaveMode, WifiController, WifiDevice, WifiEvent,
    WifiStaDevice, WifiState,
};
use static_cell::StaticCell;

const WIFI_SSID: &str = env!("WIFI_SSID");
const WIFI_PASSWORD: &str = env!("WIFI_PASSWORD");
const ROOM_ID: &str = env!("ROOM_ID");
const OTA_PSK: &str = env!("OTA_PSK");
const LOXONE_PORT: u16 = 7000;
const LOXONE_IP: Ipv4Addr = Ipv4Addr::new(192, 168, 1, 10);

// ALIVE Supervision bitmask — every supervised task must set its bit within each 5 s window
const ALIVE_WIFI: u32 = 1 << 0;
const ALIVE_PIR: u32 = 1 << 1;
const ALIVE_RADAR: u32 = 1 << 2;
const ALIVE_I2C: u32 = 1 << 3;
const ALIVE_FUSION: u32 = 1 << 4;
const REQUIRED_ALIVE_MASK: u32 =
    ALIVE_WIFI | ALIVE_PIR | ALIVE_RADAR | ALIVE_I2C | ALIVE_FUSION;

// TPS3823-33DBVR timeout is 0.9 s min / 1.6 s typ -> toggle WDI every 400 ms
const WDI_TOGGLE_MS: u64 = 400;
const ALIVE_WINDOW_TICKS: u32 = 12; // 12 * 400 ms = 4.8 s supervision window
const I2C_FAIL_RESET_THRESHOLD: u32 = 3;
const RADAR_SILENCE_RESET_MS: u32 = 10_000;
const RADAR_RESET_COOLDOWN_MS: u32 = 15_000;

static PIR_TRIGGER: Signal<CriticalSectionRawMutex, ()> = Signal::new();
static LUX_IMMEDIATE: Signal<CriticalSectionRawMutex, ()> = Signal::new();
static I2C_REINIT: Signal<CriticalSectionRawMutex, ()> = Signal::new();

static PIR_STATE: AtomicBool = AtomicBool::new(false);
static RADAR_STATE: AtomicBool = AtomicBool::new(false);
static LUX_VALUE: AtomicU32 = AtomicU32::new(0);
static CO2_PPM: AtomicU32 = AtomicU32::new(0);
static VOC_RAW: AtomicU32 = AtomicU32::new(0);

// ALIVE Supervision & Sensor-Rail Watchdog telemetry
static ALIVE_BITS: AtomicU32 = AtomicU32::new(0);
static I2C_FAIL_STREAK: AtomicU32 = AtomicU32::new(0);
static RADAR_LAST_RX_MS: AtomicU32 = AtomicU32::new(0);

#[inline]
fn report_alive(bit: u32) {
    ALIVE_BITS.fetch_or(bit, Ordering::Release);
}

#[esp_hal_embassy::main]
async fn main(spawner: Spawner) {
    esp_println::logger::init_logger_from_env();
    let config = esp_hal::Config::default().with_cpu_clock(CpuClock::max());
    let peripherals = esp_hal::init(config);
    esp_alloc::heap_allocator!(size: 72 * 1024);

    let timg0 = TimerGroup::new(peripherals.TIMG0);
    let timg1 = TimerGroup::new(peripherals.TIMG1);
    esp_hal_embassy::init(timg0.timer0);

    // External HW Watchdog WDI pin (U10 TPS3823-33DBVR on GPIO19)
    // Remained Hi-Z during ROM boot (TPS3823 paused); driving it now arms the 1.6 s HW timer.
    let mut wdt_wdi = Output::new(peripherals.GPIO19, Level::Low);
    wdt_wdi.toggle();

    let mut status_led = Output::new(peripherals.GPIO18, Level::Low);
    status_led.set_low(); // Diagnostic LED off during normal operation

    // Power-enable pins for switched sensor rails (start OFF -> clean power-on reset)
    let mut sens_3v3_en = Output::new(peripherals.GPIO20, Level::Low);
    let mut radar_5v_en = Output::new(peripherals.GPIO21, Level::Low);
    Timer::after(Duration::from_millis(100)).await; // Ensure full discharge of +3V3_SENS & +5V_RADAR
    sens_3v3_en.set_high(); // Enable U9 (+3V3_SENS: PIR, VEML7700, SCD41, SGP41 + I2C pull-ups)
    radar_5v_en.set_high(); // Enable Q1/Q2 (+5V_RADAR: HLK-LD2410C)
    Timer::after(Duration::from_millis(50)).await; // Wait for rails & I2C pull-ups to stabilize
    wdt_wdi.toggle();

    // Wi-Fi init (strictly WIFI_PS_NONE for <5 ms UDP latency)
    let mut rng = Rng::new(peripherals.RNG);
    let wifi_init = esp_wifi::init(timg1.timer0, rng.clone(), peripherals.RADIO_CLK).unwrap();
    let (wifi_iface, mut wifi_ctrl) =
        esp_wifi::wifi::new_with_mode(&wifi_init, peripherals.WIFI, WifiStaDevice).unwrap();
    let _ = wifi_ctrl.set_power_saving(PowerSaveMode::None);
    wdt_wdi.toggle();

    let net_config = embassy_net::Config::dhcpv4(Default::default());
    let seed = (rng.random() as u64) << 32 | (rng.random() as u64);
    static RESOURCES: StaticCell<StackResources<3>> = StaticCell::new();
    let (stack, runner) = embassy_net::new(
        wifi_iface,
        net_config,
        RESOURCES.init(StackResources::new()),
        seed,
    );

    // Peripherals matching KiCad schematic pinout
    let pir_pin = Input::new(peripherals.GPIO2, Pull::Down);
    let radar_out_pin = Input::new(peripherals.GPIO3, Pull::Down);
    let uart1 = Uart::new(
        peripherals.UART1,
        UartConfig::default().with_baudrate(256_000),
    )
    .unwrap()
    .with_tx(peripherals.GPIO6)
    .with_rx(peripherals.GPIO7)
    .into_async();
    let i2c0 = I2c::new(peripherals.I2C0, I2cConfig::default())
        .unwrap()
        .with_sda(peripherals.GPIO0)
        .with_scl(peripherals.GPIO1);

    RADAR_LAST_RX_MS.store(Instant::now().as_millis() as u32, Ordering::Relaxed);

    spawner.spawn(wifi_connection_task(wifi_ctrl)).ok();
    spawner.spawn(net_runner_task(runner)).ok();
    spawner.spawn(pir_task(pir_pin)).ok();
    spawner.spawn(radar_task(uart1, radar_out_pin)).ok();
    spawner.spawn(i2c_sensors_task(i2c0)).ok();
    spawner.spawn(fusion_and_net_task(stack)).ok();
    spawner.spawn(ota_server_task(stack, rng)).ok();
    spawner
        .spawn(watchdog_task(wdt_wdi, sens_3v3_en, radar_5v_en))
        .ok();
}

/// Task 1: Wi-Fi connection supervisor (checks in to ALIVE_WIFI every <= 3 s).
#[embassy_executor::task]
async fn wifi_connection_task(mut ctrl: WifiController<'static>) {
    loop {
        report_alive(ALIVE_WIFI);
        if esp_wifi::wifi::wifi_state() == WifiState::StaConnected {
            match select(
                ctrl.wait_for_event(WifiEvent::StaDisconnected),
                Timer::after(Duration::from_secs(3)),
            )
            .await
            {
                Either::First(_) => {
                    Timer::after(Duration::from_secs(2)).await;
                }
                Either::Second(_) => continue,
            }
        }
        if !matches!(ctrl.is_started(), Ok(true)) {
            let client_cfg = Configuration::Client(ClientConfiguration {
                ssid: WIFI_SSID.try_into().unwrap(),
                password: WIFI_PASSWORD.try_into().unwrap(),
                ..Default::default()
            });
            ctrl.set_configuration(&client_cfg).unwrap();
            ctrl.start_async().await.unwrap();
        }
        let _ = select(ctrl.connect_async(), Timer::after(Duration::from_secs(3))).await;
    }
}

/// Task 2: embassy-net smoltcp driver.
#[embassy_executor::task]
async fn net_runner_task(mut runner: Runner<'static, WifiDevice<'static, WifiStaDevice>>) {
    runner.run().await;
}

/// Task 3: PIR rising-edge interrupt handler (sole authorized 0 -> 1 trigger, ALIVE_PIR <= 3 s).
#[embassy_executor::task]
async fn pir_task(mut pir: Input<'static>) {
    let mut high = pir.is_high();
    PIR_STATE.store(high, Ordering::Relaxed);
    loop {
        report_alive(ALIVE_PIR);
        if !high {
            match select(
                pir.wait_for_rising_edge(),
                Timer::after(Duration::from_secs(3)),
            )
            .await
            {
                Either::First(_) => {
                    high = true;
                    PIR_STATE.store(true, Ordering::Relaxed);
                    LUX_IMMEDIATE.signal(());
                    PIR_TRIGGER.signal(());
                }
                Either::Second(_) => {}
            }
        } else {
            match select(
                pir.wait_for_falling_edge(),
                Timer::after(Duration::from_secs(3)),
            )
            .await
            {
                Either::First(_) => {
                    high = false;
                    PIR_STATE.store(false, Ordering::Relaxed);
                }
                Either::Second(_) => {}
            }
        }
    }
}

/// Task 4: Async HLK-LD2410C binary UART parser (256000 baud, GPIO3 backup, ALIVE_RADAR <= 3 s).
#[embassy_executor::task]
async fn radar_task(mut uart: Uart<'static, esp_hal::Async>, radar_out: Input<'static>) {
    let mut parser = ld2410::Ld2410Parser::new();
    let mut buf = [0u8; 32];
    loop {
        report_alive(ALIVE_RADAR);
        match select(
            embedded_io_async::Read::read(&mut uart, &mut buf),
            Timer::after(Duration::from_secs(3)),
        )
        .await
        {
            Either::First(Ok(n)) if n > 0 => {
                for &b in &buf[..n] {
                    if let Some(target) = parser.push(b) {
                        RADAR_LAST_RX_MS
                            .store(Instant::now().as_millis() as u32, Ordering::Relaxed);
                        RADAR_STATE.store(
                            target.is_present() || radar_out.is_high(),
                            Ordering::Relaxed,
                        );
                    }
                }
            }
            _ => {
                RADAR_STATE.store(radar_out.is_high(), Ordering::Relaxed);
            }
        }
    }
}

/// Task 5: I2C0 sensors on +3V3_SENS (VEML6030 + optional SCD41/SGP41, ALIVE_I2C <= 3 s).
/// Re-initializes automatically when watchdog_task power-cycles +3V3_SENS.
#[embassy_executor::task]
async fn i2c_sensors_task(mut i2c: I2c<'static, esp_hal::Blocking>) {
    let mut scd41_present = false;
    let mut sgp41_present = false;
    let mut sgp41_cond_remaining: u8 = 0;
    let mut need_init = true;
    let mut raw2 = [0u8; 2];
    let mut raw3 = [0u8; 3];
    let mut raw6 = [0u8; 6];
    let mut raw9 = [0u8; 9];

    loop {
        report_alive(ALIVE_I2C);

        if need_init || I2C_REINIT.try_take().is_some() {
            let _ = i2c.write(veml7700::VEML7700_ADDR, &veml7700::init_cmd());
            scd41_present = i2c
                .write(air_quality::SCD41_ADDR, &air_quality::SCD41_START_PERIODIC)
                .is_ok();
            // SGP41 datasheet mandates running execute_conditioning (0x2612) for <= 10 s after power-on
            sgp41_present = i2c
                .write(
                    air_quality::SGP41_ADDR,
                    &air_quality::SGP41_EXECUTE_CONDITIONING,
                )
                .is_ok();
            sgp41_cond_remaining = if sgp41_present { 2 } else { 0 }; // +2 cycles x 3 s = 6..9 s <= 10 s
            Timer::after(Duration::from_millis(120)).await;
            need_init = false;
        }

        // Primary lux sensor (VEML6030 @ 0x10) — drives I2C bus health counter
        if i2c
            .write_read(veml7700::VEML7700_ADDR, &[veml7700::data_reg()], &mut raw2)
            .is_ok()
        {
            LUX_VALUE.store(veml7700::raw_to_lux(raw2), Ordering::Relaxed);
            I2C_FAIL_STREAK.store(0, Ordering::Relaxed);
        } else {
            I2C_FAIL_STREAK.fetch_add(1, Ordering::Relaxed);
        }

        // Optional SCD41 CO2 (0x62) — Sensirion Table 12 requires >= 1 ms between command write and read!
        if scd41_present
            && i2c
                .write(air_quality::SCD41_ADDR, &air_quality::SCD41_DATA_READY)
                .is_ok()
        {
            Timer::after(Duration::from_millis(2)).await;
            if i2c.read(air_quality::SCD41_ADDR, &mut raw3).is_ok()
                && air_quality::scd41_is_ready(raw3)
                && i2c
                    .write(air_quality::SCD41_ADDR, &air_quality::SCD41_READ_MEAS)
                    .is_ok()
            {
                Timer::after(Duration::from_millis(2)).await;
                if i2c.read(air_quality::SCD41_ADDR, &mut raw9).is_ok() {
                    if let Some(co2) = air_quality::scd41_decode_co2(raw9) {
                        CO2_PPM.store(co2 as u32, Ordering::Relaxed);
                    }
                }
            }
        }

        // Optional SGP41 VOC (0x59) — finish initial <= 10 s conditioning before measure_raw_signals
        if sgp41_present {
            if sgp41_cond_remaining > 0 {
                sgp41_cond_remaining -= 1;
                if i2c
                    .write(
                        air_quality::SGP41_ADDR,
                        &air_quality::SGP41_EXECUTE_CONDITIONING,
                    )
                    .is_ok()
                {
                    Timer::after(Duration::from_millis(50)).await;
                    let mut cond_voc = [0u8; 3];
                    let _ = i2c.read(air_quality::SGP41_ADDR, &mut cond_voc);
                }
            } else if i2c
                .write(air_quality::SGP41_ADDR, &air_quality::SGP41_MEASURE_RAW)
                .is_ok()
            {
                Timer::after(Duration::from_millis(50)).await;
                if i2c.read(air_quality::SGP41_ADDR, &mut raw6).is_ok() {
                    if let Some(voc) = air_quality::sgp41_decode_voc_raw(raw6) {
                        VOC_RAW.store(voc as u32, Ordering::Relaxed);
                    }
                }
            }
        }

        let _ = select(Timer::after(Duration::from_secs(3)), LUX_IMMEDIATE.wait()).await;
    }
}

/// Task 6: Sensor Fusion state machine + UDP sender (25 ms tick, ALIVE_FUSION).
#[embassy_executor::task]
async fn fusion_and_net_task(stack: embassy_net::Stack<'static>) {
    let mut rx_meta = [PacketMetadata::EMPTY; 2];
    let mut rx_buf = [0u8; 128];
    let mut tx_meta = [PacketMetadata::EMPTY; 4];
    let mut tx_buf = [0u8; 256];
    let mut socket = UdpSocket::new(stack, &mut rx_meta, &mut rx_buf, &mut tx_meta, &mut tx_buf);
    let _ = socket.bind(0);
    let endpoint = IpEndpoint::new(LOXONE_IP.into(), LOXONE_PORT);

    let mut fsm = fusion::PresenceFusion::new(fusion::DEFAULT_HOLDOVER);
    let mut last_heartbeat = Instant::now();

    loop {
        report_alive(ALIVE_FUSION);

        let edge = if PIR_TRIGGER.try_take().is_some() {
            fsm.on_pir_rising()
        } else {
            fsm.update_inputs(
                PIR_STATE.load(Ordering::Relaxed),
                RADAR_STATE.load(Ordering::Relaxed),
                Instant::now(),
            )
        };

        let now = Instant::now();
        let heartbeat_due =
            now.saturating_duration_since(last_heartbeat) >= loxone_udp::HEARTBEAT_INTERVAL;

        if edge || heartbeat_due {
            let msg = loxone_udp::format_loxone_datagram(
                ROOM_ID,
                fsm.is_occupied(),
                LUX_VALUE.load(Ordering::Relaxed),
                CO2_PPM.load(Ordering::Relaxed),
                VOC_RAW.load(Ordering::Relaxed),
            );
            let _ = socket.send_to(msg.as_bytes(), endpoint).await;
            if edge {
                Timer::after(loxone_udp::EDGE_DUPLICATE_DELAY).await;
                let _ = socket.send_to(msg.as_bytes(), endpoint).await;
            }
            last_heartbeat = Instant::now();
        }

        Timer::after(Duration::from_millis(25)).await;
    }
}

/// Task 7: Authenticated PC-Push Wi-Fi OTA Server (TCP :8080, HMAC-SHA256 + TRNG nonce).
#[embassy_executor::task]
async fn ota_server_task(stack: embassy_net::Stack<'static>, mut rng: Rng) {
    let mut rx_buf = [0u8; 4096];
    let mut tx_buf = [0u8; 256];
    loop {
        let mut socket = embassy_net::tcp::TcpSocket::new(stack, &mut rx_buf, &mut tx_buf);
        socket.set_timeout(Some(Duration::from_secs(15)));
        if socket.accept(ota::OTA_PORT).await.is_ok() {
            if ota::handle_ota_session(&mut socket, &mut rng, OTA_PSK.as_bytes()).await {
                esp_hal::reset::software_reset();
            }
        }
        socket.close();
        Timer::after(Duration::from_millis(200)).await;
    }
}

/// Task 8: External TPS3823-33DBVR HW Watchdog driver + All-Task ALIVE Supervision + Rail Recovery.
#[embassy_executor::task]
async fn watchdog_task(
    mut wdt_wdi: Output<'static>,
    mut sens_3v3_en: Output<'static>,
    mut radar_5v_en: Output<'static>,
) {
    let mut ticks: u32 = 0;
    let mut healthy_windows: u32 = 0;
    let mut ota_confirmed = false;
    let mut system_healthy = true;
    let mut last_radar_reset_ms: u32 = 0;

    loop {
        Timer::after(Duration::from_millis(WDI_TOGGLE_MS)).await;
        ticks += 1;

        // Evaluate All-Task ALIVE Supervision every 4.8 s (12 * 400 ms)
        if ticks >= ALIVE_WINDOW_TICKS {
            ticks = 0;
            let seen = ALIVE_BITS.swap(0, Ordering::AcqRel);
            if ota::OTA_IN_PROGRESS.load(Ordering::Acquire) {
                system_healthy = true;
            } else {
                system_healthy = (seen & REQUIRED_ALIVE_MASK) == REQUIRED_ALIVE_MASK;
                if system_healthy && !ota_confirmed {
                    healthy_windows += 1;
                    // After ~30 s (6 healthy windows) confirm OTA image valid (cancels rollback)
                    if healthy_windows >= 6 {
                        ota::confirm_running_image_valid();
                        ota_confirmed = true;
                    }
                }
            }
        }

        // Toggle external TPS3823-33DBVR WDI ONLY while all 5 tasks are alive!
        // If any task stalls, toggling stops -> U10 asserts 200 ms hard RESET within 1.6 s.
        if system_healthy {
            wdt_wdi.toggle();
        }

        // Hard power-cycle +3V3_SENS (U9 active discharge) if I2C bus stalls
        if I2C_FAIL_STREAK.load(Ordering::Relaxed) >= I2C_FAIL_RESET_THRESHOLD {
            sens_3v3_en.set_low();
            Timer::after(Duration::from_millis(250)).await;
            sens_3v3_en.set_high();
            if system_healthy {
                wdt_wdi.toggle();
            }
            Timer::after(Duration::from_millis(50)).await;
            I2C_FAIL_STREAK.store(0, Ordering::Relaxed);
            I2C_REINIT.signal(());
        }

        // Hard power-cycle +5V_RADAR (Q1/Q2 + 10k bleed) if radar UART stops
        let now_ms = Instant::now().as_millis() as u32;
        let last_rx = RADAR_LAST_RX_MS.load(Ordering::Relaxed);
        if now_ms.wrapping_sub(last_rx) > RADAR_SILENCE_RESET_MS
            && now_ms.wrapping_sub(last_radar_reset_ms) > RADAR_RESET_COOLDOWN_MS
        {
            radar_5v_en.set_low();
            Timer::after(Duration::from_millis(300)).await;
            radar_5v_en.set_high();
            if system_healthy {
                wdt_wdi.toggle();
            }
            Timer::after(Duration::from_millis(100)).await;
            let t = Instant::now().as_millis() as u32;
            RADAR_LAST_RX_MS.store(t, Ordering::Relaxed);
            last_radar_reset_ms = t;
        }
    }
}
