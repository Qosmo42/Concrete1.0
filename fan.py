"""HP ZBook Studio G8 用の一時的な冷却制御。"""
import argparse
from contextlib import contextmanager
import os
import select
from pathlib import Path
import signal
import subprocess
import sys
import time

AUTO, MAX = 2, 0
LABEL = {AUTO: "自動", MAX: "最大冷却"}
MODEL = "HP ZBook Studio 15.6 inch G8 Mobile Workstation PC"
BIOS = Path("/sys/class/firmware-attributes/hp-bioscfg/attributes")
AC_FAN = BIOS / "Fan Always on while on AC Power/current_value"
EC = Path("/sys/kernel/debug/ec/ec0/io")
EC_MODULE = Path("/sys/module/ec_sys")


def rpm(period):
    return (0x3C000 + period // 2) // period if period else 0


def sample_ec(stream):
    def byte(offset):
        stream.seek(offset)
        data = stream.read(1)
        if len(data) != 1:
            raise OSError("EC読み取り失敗")
        return data[0]

    return byte(0x2D), rpm(byte(0x2E)), rpm(byte(0x35))


@contextmanager
def ec_access(write=False):
    if read(Path("/sys/class/dmi/id/bios_version")) != "T92 Ver. 01.25.00":
        raise RuntimeError("未確認のBIOSです")
    if os.geteuid() != 0:
        raise RuntimeError("ECの読み取りには管理者権限が必要です")
    loaded_here = not EC_MODULE.exists()
    if write and not loaded_here:
        raise RuntimeError("ec_sys 使用中のため切り替えを中止しました")
    if loaded_here:
        subprocess.run(["/usr/bin/modprobe", "--first-time", "ec_sys",
                        f"write_support={int(write)}"], check=True)
    try:
        with EC.open("r+b" if write else "rb", buffering=0) as stream:
            yield stream
    finally:
        if loaded_here:
            subprocess.run(["/usr/bin/modprobe", "-r", "ec_sys"], check=True)


def report(stream, sensors):
    setting, first, second = sample_ec(stream)
    temp = temperature(sensors)
    print(f"CPU {temp:.1f} °C  FAN1 {first} RPM  "
          f"FAN2 {second} RPM  AFAN=0x{setting:02x}", flush=True)
    return setting, temp


def set_ec(stream, maximum):
    write_mode(stream, 0x11 if maximum else 0)


def write_mode(stream, mode_byte):
    if mode_byte not in (0x00, 0x01, 0x02, 0x10, 0x11, 0x12, 0x20, 0x21, 0x22):
        raise ValueError("不明なファンモード")
    value = bytes([mode_byte])
    stream.seek(0x2D)
    if stream.write(value) != 1:
        raise OSError("AFAN書き込み失敗")
    stream.seek(0x2D)
    if stream.read(1) != value:
        raise RuntimeError("AFAN読み戻し不一致")


def control_ec(stream, sensors, args):
    setting, temp = report(stream, sensors)
    if setting != 0:
        raise RuntimeError("ECが自動モードではありません")
    deadline = time.monotonic() + 15 if args.command == "ec-boost" else None
    owned = False
    try:
        while True:
            maximum = deadline is not None or decide(
                MAX if owned else AUTO, temp, args.high, args.low) == MAX
            if maximum != owned:
                owned = True
                set_ec(stream, maximum)
                owned = maximum
            remaining = deadline - time.monotonic() if deadline else 2
            if remaining <= 0:
                break
            time.sleep(min(2, remaining))
            if deadline and time.monotonic() >= deadline:
                break
            setting, temp = report(stream, sensors)
            if setting != (0x11 if owned else 0):
                raise RuntimeError("ECモードが変化しました")
    finally:
        if owned:
            set_ec(stream, False)
            report(stream, sensors)


def read(path):
    return path.read_text().strip()


def discover(root=Path("/sys")):
    dmi = root / "class/dmi/id"
    if read(dmi / "product_name") != MODEL or read(dmi / "board_name") != "8873":
        raise RuntimeError("対象機種と一致しません")
    devices = list((root / "class/hwmon").glob("hwmon*"))
    hp = [h / "pwm1_enable" for h in devices if read(h / "name") == "hp"
          and (h / "device").resolve() == root / "devices/platform/hp-wmi"
          and (h / "pwm1_enable").is_file()]
    if len(hp) != 1:
        raise RuntimeError("hp-wmi の制御端子を特定できません")
    sensors = [p.with_name(p.name.replace("_label", "_input"))
               for h in devices if read(h / "name") == "coretemp"
               for p in h.glob("temp*_label") if read(p).startswith("Package id")]
    return hp[0], sensors


def temperature(sensors):
    values = [int(read(p)) for p in sensors]
    if not values or any(v <= 0 or v > 125000 for v in values):
        raise RuntimeError("CPU温度が取得できないか範囲外です")
    return max(values) / 1000


def mode(control):
    current = int(read(control))
    if current not in LABEL:
        raise RuntimeError(f"未対応モード {current}。他の制御ソフトを確認してください")
    return current


def set_mode(control, target):
    if target not in LABEL:
        raise ValueError("未対応モード")
    try:
        control.write_text(f"{target}\n")
    except OSError as error:
        raise RuntimeError(f"hp-wmi が{LABEL[target]}の要求を拒否しました ({error})") from error
    if mode(control) != target:
        raise RuntimeError("ドライバーのモードが要求と一致しません")


def decide(current, temp, high, low):
    if temp >= high:
        return MAX
    if temp <= low:
        return AUTO
    return current


def gpu_temp():
    try:
        output = subprocess.check_output(
            ["/usr/bin/nvidia-smi", "--query-gpu=temperature.gpu",
             "--format=csv,noheader,nounits"], timeout=1, stderr=subprocess.DEVNULL)
        value = max(float(line) for line in output.splitlines())
        if 0 < value <= 125:
            return value
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return None


def check_mid(stream, sensors):
    """One short trial from firmware auto, never retry an aborted write."""
    stable = 0
    for _ in range(30):
        mode_byte, first, second = sample_ec(stream)
        temp = temperature(sensors)
        if mode_byte:
            raise RuntimeError("両方のファンを自動に戻してください")
        stable = stable + 1 if temp <= 82 and min(first, second) >= 1800 else 0
        if stable >= 3:
            gpu = gpu_temp()
            if gpu is None or gpu >= 70:
                raise RuntimeError("GPU温度が高いか取得できません")
            if temperature(sensors) <= 82:
                break
        time.sleep(1)
    else:
        raise RuntimeError("CPUが82°C以下で安定しません。負荷が下がってから再試行してください")
    print("BASE", temp, gpu, first, second, flush=True)
    samples = []
    start = time.monotonic()
    try:
        write_mode(stream, 0x22)
        while time.monotonic() - start < 13:
            time.sleep(0.8)
            mode_byte, a, b = sample_ec(stream)
            current = temperature(sensors)
            if mode_byte != 0x22 or min(a, b) < 1800 or current >= 90:
                raise RuntimeError(f"中速確認を中断 CPU {current}°C / {a}, {b} RPM")
            if len(samples) % 3 == 0:
                gpu = gpu_temp()
                if gpu is None or gpu >= 75:
                    raise RuntimeError("GPU温度の確認で中断しました")
            samples.append((a,b))
            print("SAMPLE", current, gpu, a, b, flush=True)
    finally:
        write_mode(stream, 0)
        print("RESTORED", *sample_ec(stream), flush=True)
    tail = samples[-4:]
    if len(tail) < 4 or any(max(col) > min(col)*1.12 for col in zip(*tail)):
        raise RuntimeError("中速の回転数が安定しませんでした")
    print("VERIFIED", *(round(sum(col)/len(col)) for col in zip(*tail)), flush=True)


# GUI profiles. EC nibble values are 0=auto, 2=medium, 1=maximum.
CURVE, FIRMWARE, MEDIUM, FULL, LEGACY = range(5)
MODES = (0, 1, 2)


def fan_level(profile, previous, temp, low, high):
    if profile == FIRMWARE:
        return 0
    if profile == MEDIUM:
        return 2
    if profile == FULL:
        return 1
    if profile == LEGACY:
        return int(temp >= high or (previous == 1 and temp > low))
    if temp >= high or (previous == 1 and temp > high - 3):
        return 1
    if temp >= low or (previous != 0 and temp > low - 3):
        return 2
    return 0


def curve_mode(profiles, previous, temp, gpu, low, high):
    if temp >= 90 or (gpu is not None and gpu >= 80):
        return 0x11
    levels = [fan_level(profile, (previous >> shift) & 15, temp, low, high)
              for profile, shift in zip(profiles, (0, 4))]
    if gpu is None:
        levels = [0 if level == 2 else level for level in levels]
    return levels[0] | (levels[1] << 4)


def gui_session(stream, sensors, fd):
    """One atomic pipe message per GUI tick. EOF or lost heartbeat releases EC."""
    owned = 0
    try:
        while True:
            if not select.select([fd], [], [], 8)[0]:
                raise RuntimeError("画面との通信が途切れました")
            data = os.read(fd, 512)
            if not data:
                return
            if not data.endswith(b"\n"):
                raise ValueError("不正な入力")
            low, high, *profiles = map(int, data.splitlines()[-1].split())
            if not 30 <= low < high <= 100:
                raise ValueError("温度の範囲が不正です")
            if profiles and (len(profiles) != 2 or any(p not in range(5) for p in profiles)):
                raise ValueError("不正なプロファイル")
            gpu = gpu_temp() if profiles else None
            setting, first, second = sample_ec(stream)
            if setting != owned:
                owned = 0
                raise RuntimeError("ECモードが競合しています。ほかの制御を終了してください")
            temp = temperature(sensors)
            if profiles:
                target = curve_mode(profiles, owned, temp, gpu, low, high)
            else:
                target = 0x11 if decide(MAX if owned else AUTO, temp, high, low) == MAX else 0
            if target != owned:
                owned = target or owned
                write_mode(stream, target)
                owned = target
            if profiles:
                print("CURVE", owned, first, second, temp, gpu, flush=True)
            else:
                print("DATA", int(bool(owned)), first, second, temp, flush=True)
    finally:
        if owned:
            write_mode(stream, 0)


def run(control, sensors, args):
    if args.command == "check-mid":
        with ec_access(write=True) as stream:
            check_mid(stream, sensors)
        return
    if args.command == "gui":
        # Wait for a live client before enabling writes, even after slow auth.
        print("READY", flush=True)
        if not select.select([0], [], [], 8)[0] or os.read(0, 1) != b"!":
            return
        with ec_access(write=True) as stream:
            gui_session(stream, sensors, 0)
        return
    if args.command == "rpm":
        with ec_access() as stream:
            for index in range(args.count):
                if index:
                    time.sleep(2)
                report(stream, sensors)
        return
    if args.command == "ec-auto":
        with ec_access(write=True) as stream:
            setting = sample_ec(stream)[0]
            if setting and setting >> 4 in MODES and setting & 15 in MODES:
                set_ec(stream, False)
            elif setting != 0:
                raise RuntimeError("未知のECモードのため変更しません")
            report(stream, sensors)
        return
    if args.command in ("ec-boost", "ec-watch"):
        with ec_access(write=True) as stream:
            control_ec(stream, sensors, args)
            if args.command == "ec-boost":
                time.sleep(5)
                report(stream, sensors)
        return
    if args.command == "ac":
        value = {"on": "Enable", "off": "Disable"}[args.setting]
        if read(AC_FAN) != value:
            AC_FAN.write_text(value + "\n")
        print(f"AC接続時の常時運転 BIOS設定 = {read(AC_FAN)}")
        print(f"再起動待ち = {read(BIOS / 'pending_reboot')}")
        if read(AC_FAN) != value:
            raise RuntimeError("設定の反映を確認できません。再起動後に status で確認してください")
        return
    current = mode(control)
    if args.command == "status":
        print(f"{MODEL}\nhp-wmi表示（ECモードはrpmで確認） {control} = {current} ({LABEL[current]})")
        print(f"CPU {temperature(sensors):.1f} °C")
        if AC_FAN.exists():
            print(f"AC接続時の常時運転 BIOS設定 = {read(AC_FAN)}")
            print(f"再起動待ち = {read(BIOS / 'pending_reboot')}")
        return
    if args.command == "auto":
        set_mode(control, AUTO)
        print("自動制御に戻しました")
        return
    if current != AUTO:
        raise RuntimeError("開始時に自動制御が必要です。auto で戻せます")
    simulate = args.dry_run
    owned = False
    deadline = time.monotonic() + args.seconds if args.command == "boost" else None
    try:
        while True:
            if not simulate and mode(control) != current:
                owned = False
                raise RuntimeError("外部からモードが変更されたため終了します")
            temp = temperature(sensors)
            target = MAX if deadline else decide(current, temp, args.high, args.low)
            if target != current:
                if not simulate:
                    # The driver can cache the requested mode even on firmware error.
                    owned = True
                    set_mode(control, target)
                    owned = target == MAX
                current = target
            prefix = "[試行] " if simulate else ""
            print(f"{prefix}CPU {temp:.1f} °C  {LABEL[current]}", flush=True)
            if deadline:
                time.sleep(min(2, max(0, deadline - time.monotonic())))
                if time.monotonic() >= deadline:
                    break
            else:
                time.sleep(2)
    finally:
        if owned:
            try:
                set_mode(control, AUTO)
            except (OSError, RuntimeError, ValueError):
                print("自動復帰を確認できません。status で表示を確認してください", file=sys.stderr)
                raise
            print("自動制御に戻しました")


def stop(*_):
    raise KeyboardInterrupt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="command")
    sub.add_parser("status", help="現在の設定とCPU温度を表示（既定）")
    sub.add_parser("check-mid", help="中速を短時間確認して自動へ戻す")
    sub.add_parser("gui", help="デスクトップアプリ用")
    sub.add_parser("auto", help="自動制御に戻す")
    tach = sub.add_parser("rpm", help="ECから2基の回転数を読み取る")
    tach.add_argument("--count", type=int, default=5, help="計測回数（2秒間隔）")
    ac = sub.add_parser("ac", help="AC接続中のファン常時運転をBIOSに保存")
    ac.add_argument("setting", choices=["on", "off"])
    watch = sub.add_parser("watch", help="CPU温度に応じて最大冷却")
    sub.add_parser("ec-auto", help="ECの両ファン最大設定を自動へ戻す")
    sub.add_parser("ec-boost", help="ECで15秒だけ最大冷却")
    ec_watch = sub.add_parser("ec-watch", help="ECでCPU温度に応じて最大冷却")
    ec_watch.add_argument("--high", type=int, default=85)
    ec_watch.add_argument("--low", type=int, default=75)
    watch.add_argument("--high", type=int, default=85)
    watch.add_argument("--low", type=int, default=75)
    boost = sub.add_parser("boost", help="指定秒数だけ最大冷却")
    boost.add_argument("--seconds", type=int, default=15)
    for command in (watch, boost):
        command.add_argument("--dry-run", action="store_true", help="書き込みなし")
    parser.set_defaults(command="status")
    args = parser.parse_args()
    if args.command == "rpm" and args.count < 1:
        parser.error("計測回数は1以上です")
    if args.command in ("watch", "ec-watch") and not 30 <= args.low < args.high <= 100:
        parser.error("30 <= low < high <= 100 を指定してください")
    if args.command == "boost" and not 1 <= args.seconds <= 3600:
        parser.error("1〜3600秒を指定してください")
    for sig in (signal.SIGINT, signal.SIGTERM, signal.SIGHUP):
        signal.signal(sig, stop)
    try:
        control, sensors = discover()
        if args.command in ("auto", "watch", "boost", "ac") and not getattr(args, "dry_run", False):
            dest = AC_FAN if args.command == "ac" else control
            if os.statvfs(dest).f_flag & os.ST_RDONLY:
                raise RuntimeError("/sys が読み取り専用です。ホスト側の端末で実行してください")
            if not os.access(dest, os.W_OK):
                raise RuntimeError("書き込みには sudo が必要です")
        run(control, sensors, args)
    except KeyboardInterrupt:
        return 130
    except (OSError, ValueError, RuntimeError, subprocess.CalledProcessError) as exc:
        print(f"エラー　{exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
