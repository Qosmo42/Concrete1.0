# ESPHome TODO & Notes

**Created:** 2026-01-25
**Last Updated:** 2026-01-25

---

## 🔴 Offline Devices (Require Physical Attention)

All 4 devices went offline simultaneously at **20:47 UTC on Jan 25, 2026**. Other ESPHome devices recovered but these did not.

### 1. Master Shower Light (entity: living_room_globe)
- **Device ID:** 40617bf7d2e613b248adc9f6b217d8cb
- **Location:** Master Bathroom
- **Hardware:** Athom RGBCCT Bulb
- **Firmware:** v1.1.4 (ESPHome 2026.1.1) - Current
- **Used by:** automation.master_shower_motion_lighting
- **Likely Issue:** Physical wall switch turned OFF (cuts power to smart bulb)
- **Action:** Turn wall switch ON
- **Note:** Entity IDs say "living_room_globe" but device renamed to "Master Shower Light"

### 2. Living Room Drum Lamp
- **Device ID:** a114b0bcd9e0bd156957fc9ed44f47dd
- **Location:** Living Room
- **Hardware:** Athom RGBCCT Bulb
- **Firmware:** v1.1.2 (ESPHome 2024.8.1) - NEEDS UPDATE
- **Likely Issue:** Lamp unplugged or switch turned OFF
- **Action:** Check lamp power and switch
- **Note:** Firmware is ~6 months old, update after restoring power

### 3. Master Bathroom Presence Sensor
- **Device ID:** cd80b888a1e66a250bd879ed710eb9a7
- **Location:** Master Bathroom
- **Hardware:** Screek Human Presence Sensor (mmWave)
- **Firmware:** 1W (ESPHome 2023.5.1) - VERY OUTDATED (2.5 years!)
- **Likely Issue:** USB power adapter unplugged or failed
- **Action:** Check USB power connection
- **Note:** No local ESPHome config - uses stock Screek firmware. Must adopt in ESPHome dashboard to update.

### 4. Screek Kitchen Presence Sensor
- **Device ID:** 6368e2b3c32f3a71339c7525ed427f29
- **Location:** Kitchen (no area assigned in HA)
- **Hardware:** Screek Human Presence Sensor 1W (mmWave)
- **Firmware:** 2023.5.1 (Jun 17 2023) - VERY OUTDATED (2.5 years!)
- **Used by:** automation.manage_kitchen_lights_based_on_motion
- **Likely Issue:** USB power adapter unplugged or failed
- **Action:** Check USB power connection
- **Note:** No local ESPHome config - uses stock Screek firmware. Must adopt in ESPHome dashboard to update.

---

## 🟡 Firmware Updates Needed

| Device | Current Version | Latest | Priority |
|--------|-----------------|--------|----------|
| Master Bathroom Presence | ESPHome 2023.5.1 | 2026.1.x | HIGH - Security/stability |
| Screek Kitchen Presence | ESPHome 2023.5.1 | 2026.1.x | HIGH - Security/stability |
| Living Room Drum Lamp | ESPHome 2024.8.1 | 2026.1.x | MEDIUM |
| Guest Bath Screek | Unknown | 2026.1.x | Check version |

### Devices with Current Firmware (No action needed)
- Master Shower Light: v1.1.4 (ESPHome 2026.1.1) ✓
- Bed Presence Sensor: Current ✓
- Apollo MSR-1: Current ✓
- Athom SW04 Switch: Current ✓
- HVAC Monitor: Check version
- ratgdo Garage Door: Check version

---

## 🟡 Devices Without Local Configs

These devices were adopted directly and run manufacturer stock firmware. To customize or update via ESPHome dashboard, they need to be "adopted" which creates a local YAML config.

| Device | Manufacturer | Action |
|--------|--------------|--------|
| Master Bathroom Presence | Screek | Adopt to enable updates |
| Screek Kitchen Presence | Screek | Adopt to enable updates |
| Guest Bath Screek | Screek | Adopt to enable updates |
| Living Room Drum Lamp | Athom | Adopt to enable updates |
| Master Shower Light | Athom | Already current, adopt if customization needed |

---

## 🔵 Incomplete/WIP Configs

These configs exist but have no functional components defined:

### epaper1.yaml & epaper2.yaml
- Board: esp32-c3-devkitm-1
- Status: Bare config, no display components
- Action: Add display configuration or delete if abandoned

### office-m5stack-echo.yaml
- Board: esp32dev
- Status: Bare config, no voice assistant components
- Action: Add voice assistant config or delete if abandoned

---

## ✅ Fixes Applied (2026-01-25)

1. **hvac-monitor.yaml** - Fixed hardcoded WiFi credentials (security issue)
   - Changed to use !secret wifi_ssid and !secret wifi_password

2. **scale1.yaml** - Fixed invalid GPIO pin names
   - Changed D0 → GPIO32, D1 → GPIO26

3. **ns2.yaml** - Fixed placeholder friendly_name
   - Changed "friendly" → "NSPanel Stats"

4. **garage-alarm-6.yaml** - Fixed placeholder substitution
   - Changed "alarm-panel-xxxxxx" → "garage-alarm-panel"

5. **Device naming in Home Assistant**
   - Renamed "Shower light" device → "Master Shower Light"
   - Renamed "Living room drum lamp???" → "Living Room Drum Lamp"
   - Set entity names for clarity

---

## 📁 Archive Cleanup

The /config/esphome/archive/ folder contains 20 old configs that may no longer be needed:

### Can likely be deleted:
- hvac-mon5.yaml, hvac-monitor.yaml, hvac-monitor1.yaml (old versions, current in main folder)
- ns-test.yaml (old version, current in main folder)
- nspanel-tall1.yaml, nspaneltall-2.yaml, nspanel1.yaml (old NSPanel configs)
- office-voice-atom.yaml, office-voice.yaml (replaced by other voice assistants)
- m5stack-atom-echo-803014.yaml (old voice config)
- wled1.yaml (WLED config, likely not using ESPHome for WLED)
- s3cam1.yaml, s3cam2.yaml (camera configs, check if in use)

### Keep for reference:
- esphome-web-*.yaml (various adopted devices, may have useful calibration data)
- front-porch-light-builder.yaml (might be planned project)
- marc-orig-yaml.yaml (reference config)

---

## 📋 Action Checklist

### Immediate (Physical)
- [ ] Check Master Bathroom wall switch for shower light
- [ ] Check Living Room drum lamp power
- [ ] Check Master Bathroom presence sensor USB power
- [ ] Check Kitchen presence sensor USB power

### After Devices Online
- [ ] Update Living Room Drum Lamp firmware
- [ ] Adopt and update Master Bathroom Presence sensor
- [ ] Adopt and update Kitchen Presence sensor
- [ ] Check Guest Bath Screek firmware version

### Cleanup
- [x] Archive or delete incomplete configs (DONE 2026-01-25) (epaper1, epaper2, office-m5stack-echo)
- [ ] Clean up /config/esphome/archive/ folder
- [ ] Assign Kitchen presence sensor to Kitchen area in HA

