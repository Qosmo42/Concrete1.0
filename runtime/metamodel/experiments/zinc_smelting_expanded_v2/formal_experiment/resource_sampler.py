"""被测程序的 CPU 与内存采样（只读 /proc，不影响被测程序）。

每隔 interval 秒读取一次：
- 各被测进程 /proc/<pid>/stat 的 utime+stime，换算为该间隔内的 CPU 占用，单位为单个核心的百分比；
- 各被测进程 /proc/<pid>/status 的 VmRSS，即常驻内存，单位 MB（1 MB = 1024 × 1024 字节）；
- /proc/stat 的整机 CPU 占用，为全部核心合计的百分比（0 至 100），用于核对测试期间有无其他负载。
逐条写入 CSV，结束后给出均值、第 95 百分位与最大值。采样在测试编排进程的后台线程中进行，
不向被测程序发送任何请求，也不改变其优先级。
"""
from __future__ import annotations

import csv
import os
import threading
import time
from pathlib import Path

CLK_TCK = os.sysconf("SC_CLK_TCK") if hasattr(os, "sysconf") else 100
MB = 1024 * 1024


def _proc_ticks(pid):
    with open(f"/proc/{pid}/stat", "rb") as fh:
        data = fh.read().decode("ascii", "replace")
    fields = data[data.rindex(")") + 2:].split()      # 跳过可能含空格的进程名
    return int(fields[11]) + int(fields[12])           # utime + stime，即原第 14、15 字段


def _proc_rss_bytes(pid):
    with open(f"/proc/{pid}/status", encoding="ascii", errors="replace") as fh:
        for line in fh:
            if line.startswith("VmRSS:"):
                return int(line.split()[1]) * 1024
    return None


def _system_ticks():
    with open("/proc/stat", encoding="ascii") as fh:
        parts = fh.readline().split()[1:]
    vals = [int(x) for x in parts]
    idle = vals[3] + (vals[4] if len(vals) > 4 else 0)   # idle + iowait
    return sum(vals), idle


def _stats(xs):
    xs = sorted(x for x in xs if x is not None)
    if not xs:
        return {"n": 0, "mean": None, "p95": None, "max": None}
    k = min(len(xs) - 1, int(round(0.95 * (len(xs) - 1))))
    return {"n": len(xs), "mean": round(sum(xs) / len(xs), 3), "p95": round(xs[k], 3), "max": round(xs[-1], 3)}


def device_info():
    info = {"platform": os.uname().sysname, "machine": os.uname().machine, "release": os.uname().release,
            "cpu_count": os.cpu_count()}
    for p in ("/proc/device-tree/model", "/sys/firmware/devicetree/base/model"):
        try:
            info["model"] = Path(p).read_bytes().rstrip(b"\x00").decode("utf-8", "replace")
            break
        except OSError:
            continue
    try:
        info["mem_total_mb"] = round(os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / MB, 1)
    except (ValueError, OSError, AttributeError):
        pass
    return info


class ResourceSampler(threading.Thread):
    def __init__(self, pids: dict, out_csv, interval: float = 1.0):
        super().__init__(daemon=True)
        self.pids = dict(pids)                      # {"converter": pid, ...}
        self.out_csv = Path(out_csv)
        self.interval = interval
        self._halt = threading.Event()
        self.samples = {name: {"cpu": [], "rss": []} for name in self.pids}
        self.system_cpu = []
        self.errors = {}
        self.available = os.path.exists("/proc/self/stat")
        self.started_at = self.stopped_at = None

    def run(self):
        if not self.available:
            return
        self.out_csv.parent.mkdir(parents=True, exist_ok=True)
        with open(self.out_csv, "w", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh)
            w.writerow(["t_s", "name", "pid", "cpu_percent_of_one_core", "rss_mb", "system_cpu_percent_all_cores"])
            prev = {}
            for name, pid in self.pids.items():
                try:
                    prev[name] = _proc_ticks(pid)
                except OSError as e:
                    self.errors[name] = str(e)
            sys_prev = _system_ticks()
            t_prev = t0 = time.monotonic()
            self.started_at = time.time()
            while not self._halt.wait(self.interval):
                t = time.monotonic()
                dt = t - t_prev
                tot, idle = _system_ticks()
                dtot, didle = tot - sys_prev[0], idle - sys_prev[1]
                sys_cpu = round(100.0 * (dtot - didle) / dtot, 2) if dtot > 0 else None
                sys_prev = (tot, idle)
                self.system_cpu.append(sys_cpu)
                for name, pid in self.pids.items():
                    try:
                        ticks = _proc_ticks(pid)
                        rss = _proc_rss_bytes(pid)
                    except OSError as e:
                        self.errors[name] = str(e)
                        continue
                    cpu = None
                    if name in prev and dt > 0:
                        cpu = round(100.0 * (ticks - prev[name]) / CLK_TCK / dt, 2)
                    prev[name] = ticks
                    rss_mb = round(rss / MB, 2) if rss is not None else None
                    self.samples[name]["cpu"].append(cpu)
                    self.samples[name]["rss"].append(rss_mb)
                    w.writerow([round(t - t0, 3), name, pid, cpu, rss_mb, sys_cpu])
                fh.flush()
                t_prev = t
            self.stopped_at = time.time()

    def stop(self):
        self._halt.set()
        self.join(timeout=10)

    def summary(self):
        return {"available": self.available, "interval_s": self.interval, "csv": str(self.out_csv),
                "cpu_unit": "percent of one core", "rss_unit": "MB (1024*1024 bytes)",
                "device": device_info(),
                "processes": {name: {"pid": self.pids[name], "cpu_percent": _stats(v["cpu"]),
                                     "rss_mb": _stats(v["rss"])} for name, v in self.samples.items()},
                "system_cpu_percent_all_cores": _stats(self.system_cpu),
                "errors": self.errors}
