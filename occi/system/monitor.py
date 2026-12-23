"""Lightweight process CPU and memory monitor for the OCCI desktop status bar."""

from __future__ import annotations

import os
from dataclasses import dataclass

import psutil


def _proc_private_bytes(proc: psutil.Process) -> int:
    """Return Windows private commit / USS bytes safely, falling back to RSS."""
    try:
        full = proc.memory_full_info()
        return int(getattr(full, "private", full.uss))
    except (psutil.Error, AttributeError):
        return int(proc.memory_info().rss)


@dataclass(frozen=True)
class ProcessStats:
    """Snapshot of OCCI's current CPU %, parent/worker RSS, and private memory in MB."""

    cpu_percent: float
    ram_mb: float
    parent_rss_mb: float = 0.0
    worker_rss_mb: float = 0.0
    parent_private_mb: float = 0.0
    worker_private_mb: float = 0.0
    total_private_mb: float = 0.0


class ProcessMonitor:
    """Tracks CPU %, RSS, and private memory MB across OCCI parent and worker PIDs."""

    def __init__(self) -> None:
        self._process = psutil.Process(os.getpid())
        self._cpu_count = max(1, psutil.cpu_count(logical=True) or 1)
        self._child_cache: dict[int, psutil.Process] = {}
        # Prime psutil's internal CPU baseline so the next sample is meaningful.
        self._process.cpu_percent(interval=None)

    def _sync_children(self) -> list[tuple[psutil.Process, bool]]:
        """Return ``(child_proc, is_newly_primed)`` reusing cached Process objects."""
        live_children = self._process.children(recursive=True)
        live_pids = {child.pid for child in live_children}
        for stale_pid in list(self._child_cache):
            if stale_pid not in live_pids:
                del self._child_cache[stale_pid]

        tracked: list[tuple[psutil.Process, bool]] = []
        for child in live_children:
            cached = self._child_cache.get(child.pid)
            if cached is None:
                with_prime = child
                try:
                    with_prime.cpu_percent(interval=None)
                except psutil.Error:
                    continue
                self._child_cache[child.pid] = with_prime
                tracked.append((with_prime, True))
            else:
                tracked.append((cached, False))
        return tracked

    def sample(self) -> ProcessStats:
        """Return normalized CPU %, RSS MB, and private MB across parent and child PIDs."""
        mb = 1024.0 * 1024.0
        try:
            raw_cpu = float(self._process.cpu_percent(interval=None))
            parent_rss_b = int(self._process.memory_info().rss)
            parent_priv_b = _proc_private_bytes(self._process)
            worker_rss_b = 0
            worker_priv_b = 0
            for child, is_new in self._sync_children():
                try:
                    if not is_new:
                        raw_cpu += float(child.cpu_percent(interval=None))
                    worker_rss_b += int(child.memory_info().rss)
                    worker_priv_b += _proc_private_bytes(child)
                except psutil.Error:
                    self._child_cache.pop(child.pid, None)
                    continue
            cpu_pct = min(100.0, max(0.0, raw_cpu / self._cpu_count))
            parent_rss_mb = parent_rss_b / mb
            worker_rss_mb = worker_rss_b / mb
            parent_priv_mb = parent_priv_b / mb
            worker_priv_mb = worker_priv_b / mb
            return ProcessStats(
                cpu_percent=cpu_pct,
                ram_mb=parent_rss_mb + worker_rss_mb,
                parent_rss_mb=round(parent_rss_mb, 2),
                worker_rss_mb=round(worker_rss_mb, 2),
                parent_private_mb=round(parent_priv_mb, 2),
                worker_private_mb=round(worker_priv_mb, 2),
                total_private_mb=round(parent_priv_mb + worker_priv_mb, 2),
            )
        except psutil.Error:
            return ProcessStats(cpu_percent=0.0, ram_mb=0.0)
