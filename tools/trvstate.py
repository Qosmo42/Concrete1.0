#!/usr/bin/env python3
"""Read the patched regulator state from a running head over SWD (pyOCD).

usage: trvstate.py [--profile sea802|avatto|trv06] [--loop SECONDS]

Connects in 'attach' mode (no reset, no halt). If the MCU is in deep sleep the read may
fail with a transfer fault - turn the ring once to wake it and try again.
State offsets come from the build embedded in sea802_tool.py (shared core, common/trv_core.h).
"""
import os, sys, time
from pyocd.core.helpers import ConnectHelper

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sea802_tool as T  # noqa: E402


def read(target):
    ram = bytes(target.read_memory_block8(0x20000000, 0x2000))
    pt = T.decode_live_patch(ram)
    if not pt:
        print("patch state not valid (not running / other version)")
        return
    pt.pop("_f")
    print(" ".join(f"{k}={v}" for k, v in pt.items() if k != "running"))


def main():
    args = sys.argv[1:]
    prof = "sea802"
    if args[:1] == ["--profile"]:
        prof, args = args[1], args[2:]
    T.set_profile(prof)
    loop = float(args[1]) if len(args) > 1 and args[0] == "--loop" else 0
    with ConnectHelper.session_with_chosen_probe(target_override=T.PROF["target"],
                                                 options={"connect_mode": "attach"}) as s:
        t = s.target
        while True:
            try:
                read(t)
            except Exception as e:  # deep sleep etc.
                print("read failed:", e)
            if not loop:
                break
            time.sleep(loop)


if __name__ == "__main__":
    main()
