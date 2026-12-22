"""Run a single evaluation process and sample its GPU memory from the parent via NVML."""

import argparse
import ctypes as C
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import time
from tempfile import NamedTemporaryFile

SENSORS = ("gpu_temp_c", "gpu_power_w", "gpu_sm_mhz", "gpu_mem_mhz")


class ProcessInfo(C.Structure):
    # nvmlProcessInfo_t in nvml.h, used by both v3 process-list calls.
    _fields_ = [
        ("pid", C.c_uint),
        ("usedGpuMemory", C.c_ulonglong),
        ("gpuInstanceId", C.c_uint),
        ("computeInstanceId", C.c_uint),
    ]


class NvmlDevice:
    def __init__(self, index):
        self.lib = C.CDLL("libnvidia-ml.so.1")
        self.lib.nvmlErrorString.restype = C.c_char_p
        self.check(self.lib.nvmlInit_v2())
        self.device = C.c_void_p()
        self.check(self.lib.nvmlDeviceGetHandleByIndex_v2(C.c_uint(index), C.byref(self.device)))
        uuid = C.create_string_buffer(96)
        self.check(self.lib.nvmlDeviceGetUUID(self.device, uuid, len(uuid)))
        self.uuid = uuid.value.decode()
        self.buffer = (ProcessInfo * 32)()

    def check(self, code):
        if code:
            raise RuntimeError(self.lib.nvmlErrorString(code).decode())

    def process_bytes(self, pid, query):
        # NVML reports whole-process bytes in each list (CUDA processes may also own EGL).
        while True:
            count = C.c_uint(len(self.buffer))
            result = query(self.device, C.byref(count), self.buffer)
            if result == 7:  # NVML_ERROR_INSUFFICIENT_SIZE
                self.buffer = (ProcessInfo * max(count.value + 8, 2 * len(self.buffer)))()
                continue
            self.check(result)
            break
        for i in range(count.value):
            item = self.buffer[i]
            if item.pid == pid:
                if item.usedGpuMemory == C.c_ulonglong(-1).value:
                    raise RuntimeError(f"NVML did not expose memory for PID {pid}")
                return item.usedGpuMemory
        return None

    def sample(self, pid):
        return (
            self.process_bytes(pid, self.lib.nvmlDeviceGetComputeRunningProcesses_v3),
            self.process_bytes(pid, self.lib.nvmlDeviceGetGraphicsRunningProcesses_v3),
        )

    def sensors(self):
        # Device-wide NVML readings. Unsupported sensors stay null, never zero-filled.
        def read(query, *args, divisor=1):
            value = C.c_uint()
            if query(self.device, *args, C.byref(value)):
                return None
            return value.value / divisor

        return [
            read(self.lib.nvmlDeviceGetTemperature, 0),  # NVML_TEMPERATURE_GPU
            read(self.lib.nvmlDeviceGetPowerUsage, divisor=1000),
            read(self.lib.nvmlDeviceGetClockInfo, 1),  # NVML_CLOCK_SM
            read(self.lib.nvmlDeviceGetClockInfo, 2),
        ]  # NVML_CLOCK_MEM

    def close(self):
        self.check(self.lib.nvmlShutdown())


def measure(args):
    command = args.command[1:] if args.command[:1] == ["--"] else args.command
    if not command or args.interval_ms <= 0:
        raise ValueError("Supply a positive sampling interval and a direct executable command")
    if args.output.exists():
        raise FileExistsError(f"Use a fresh output file for this run: {args.output}")
    args.output.parent.mkdir(parents=True, exist_ok=True)
    device = NvmlDevice(args.gpu)
    try:
        device.sample(0)  # Confirm both APIs are available before starting the benchmark.
        started_utc = datetime.now(timezone.utc).isoformat()
        start = time.monotonic()
        child = subprocess.Popen(command)
        changes = []
        readings = [] if getattr(args, "telemetry", False) else None
        samples = visible = both = peak = 0
        last_ts = start
        max_gap = 0.0
        try:
            while child.poll() is None:
                ts = time.monotonic()
                max_gap = max(max_gap, ts - last_ts)
                last_ts = ts
                compute, graphics = device.sample(child.pid)
                if readings is not None:
                    readings.append([round(ts - start, 5), *device.sensors()])
                samples += 1
                visible += compute is not None or graphics is not None
                both += compute is not None and graphics is not None
                used = max(compute or 0, graphics or 0)
                peak = max(peak, used)
                if not changes or changes[-1][1] != used:
                    changes.append([round(ts - start, 5), used])
                time.sleep(max(0, ts + args.interval_ms / 1000 - time.monotonic()))
        finally:
            if child.poll() is None:
                child.terminate()
                child.wait()
        result = dict(
            complete=child.returncode == 0 and peak > 0,
            child_exit_code=child.returncode,
            child_pid=child.pid,
            command=command,
            gpu_uuid=device.uuid,
            gpu_index=args.gpu,
            scope="Direct benchmark PID lifetime, including policy load, CUDA contexts, EGL, warm-up and rollouts",
            method="NVML compute and graphics process lists v3; deduplicated by PID using larger byte count",
            started_utc=started_utc,
            duration_s=round(time.monotonic() - start, 3),
            sampling_interval_ms=args.interval_ms,
            max_sample_gap_ms=round(max_gap * 1000, 3),
            samples=samples,
            samples_with_pid=visible,
            samples_with_pid_in_both_lists=both,
            peak_process_bytes=peak,
            peak_process_mib=peak / 2**20,
            peak_process_mb=peak / 1e6,
            sampled_changes_time_s_bytes=changes,
        )
        if readings is not None:
            result["device_telemetry"] = dict(
                columns=["elapsed_s", *SENSORS],
                samples=readings,
                scope="Whole GPU during child lifetime, including initialization",
            )
        with NamedTemporaryFile("w", dir=args.output.parent, delete=False) as f:
            json.dump(result, f, indent=2)
            f.write("\n")
        Path(f.name).replace(args.output)
        if child.returncode:
            return child.returncode if child.returncode > 0 else 128 - child.returncode
        if peak == 0:
            raise RuntimeError(f"No GPU memory was observed for PID {child.pid}")
        return 0
    finally:
        device.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--gpu", type=int, default=0)
    parser.add_argument("--interval-ms", type=int, default=20)
    parser.add_argument("command", nargs=argparse.REMAINDER, help="Direct GPU executable and arguments")
    raise SystemExit(measure(parser.parse_args()))


if __name__ == "__main__":
    main()
