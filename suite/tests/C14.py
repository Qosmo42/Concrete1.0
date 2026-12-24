from dtest import case, eq, run, sol

@case
def single_frame_multi_pid():
    r = sol().decode_obd(["7E8 06 41 0C 1A F8 0D 32 00"])
    eq(r, {"ecus": {"7E8": {"rpm": 1726.0, "speed_kph": 50}}, "errors": []})

@case
def multi_frame():
    frames = ["7E8 10 0C 41 05 7B 0C 0F", "7E8 21 A0 11 80 2F 66 46 41"]
    eq(sol().decode_obd(frames), {"ecus": {"7E8": {"coolant_c": 83, "rpm": 1000.0, "throttle_pct": 50.2, "fuel_pct": 40.0, "ambient_c": 25}}, "errors": []})

@case
def interleaved_ecus_and_flow_control_ignored():
    frames = ["7E8 10 08 41 0C 0F A0 0D 64", "7E9 03 41 0D 28 00 00 00 00", "7E0 30 00 00 00 00 00 00 00",
              "7E8 21 05 99 00 00 00 00 00"]
    r = sol().decode_obd(frames)
    eq(r, {"ecus": {"7E8": {"rpm": 1000.0, "speed_kph": 100, "coolant_c": 113}, "7E9": {"speed_kph": 40}}, "errors": []})

@case
def later_value_overwrites():
    eq(sol().decode_obd(["7E8 03 41 0D 10 00 00 00 00", "7E8 03 41 0D 20 00 00 00 00"])["ecus"]["7E8"], {"speed_kph": 32})

@case
def sequence_error_discards():
    frames = ["7E8 10 09 41 0C 0F A0 0D 64", "7E8 22 50 05 99 00 00 00 00", "7E8 03 41 0D 11 00 00 00 00"]
    eq(sol().decode_obd(frames), {"ecus": {"7E8": {"speed_kph": 17}}, "errors": ["SEQUENCE_ERROR:7E8"]})

@case
def cf_without_ff_is_sequence_error():
    eq(sol().decode_obd(["7E9 21 00 00 00 00 00 00 00"])["errors"], ["SEQUENCE_ERROR:7E9"])

@case
def incomplete_at_end_and_on_new_frame():
    frames = ["7E8 10 0A 41 0C 0F A0 0D 01", "7E8 03 41 0D 05 00 00 00 00", "7EA 10 08 41 0D 01 0D 02 0D"]
    r = sol().decode_obd(frames)
    eq(r, {"ecus": {"7E8": {"speed_kph": 5}}, "errors": ["INCOMPLETE:7E8", "INCOMPLETE:7EA"]})

@case
def unknown_pid_stops_payload():
    r = sol().decode_obd(["7E8 06 41 0D 0A 99 01 0C 00"])
    eq(r, {"ecus": {"7E8": {"speed_kph": 10}}, "errors": ["UNKNOWN_PID:7E8:99"]})

@case
def non_mode01_and_foreign_ids_ignored():
    eq(sol().decode_obd(["7E8 03 7F 01 12 00 00 00 00", "123 03 41 0D 10 00 00 00 00"]), {"ecus": {}, "errors": []})

@case
def sequence_wraps_after_15():
    payload = [0x41] + [0x0D, 0x07] * 55  # 111 bytes
    frames = [f"7E8 10 {len(payload):02X} " + " ".join(f"{b:02X}" for b in payload[:6])]
    rest, seq = payload[6:], 1
    while rest:
        chunk, rest = rest[:7], rest[7:]
        chunk = chunk + [0] * (7 - len(chunk))
        frames.append(f"7E8 2{seq:X} " + " ".join(f"{b:02X}" for b in chunk))
        seq = (seq + 1) % 16
    eq(sol().decode_obd(frames), {"ecus": {"7E8": {"speed_kph": 7}}, "errors": []})

@case
def lowercase_hex():
    eq(sol().decode_obd(["7e8 03 41 0d 2a 00 00 00 00"])["ecus"], {"7E8": {"speed_kph": 42}})

run()
