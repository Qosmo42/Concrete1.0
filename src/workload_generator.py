from __future__ import annotations
import csv
import random
from pathlib import Path
from typing import Iterator
from .models import Transaction


def save_workload_csv(transactions: list[Transaction], path: Path) -> None:
    """Simpan daftar transaksi workload ke file CSV yang rapi dan reproducible."""
    path.parent.mkdir(parents=True, exist_ok=True)
    sorted_tx = sorted(transactions, key=lambda t: (t.arrival_cycle, t.master_id, t.tx_id))
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["tx_id", "arrival_cycle", "master_id", "burst_len", "label"])
        for tx in sorted_tx:
            writer.writerow([tx.tx_id, tx.arrival_cycle, tx.master_id, tx.burst_len, tx.label])


def load_workload_csv(path: Path, num_masters: int = 4) -> list[Transaction]:
    """Muat workload dari CSV dengan validasi input ketat."""
    txs: list[Transaction] = []
    with path.open("r", newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        required = {"tx_id", "arrival_cycle", "master_id", "burst_len"}
        if not reader.fieldnames or not required.issubset(reader.fieldnames):
            raise ValueError(f"Header CSV {path} tidak lengkap. Wajib memuat {sorted(required)}")
        for row in reader:
            mid = int(row["master_id"])
            if not (0 <= mid < num_masters):
                raise ValueError(f"master_id {mid} di luar rentang [0, {num_masters - 1}]")
            txs.append(
                Transaction(
                    tx_id=int(row["tx_id"]),
                    master_id=mid,
                    arrival_cycle=int(row["arrival_cycle"]),
                    burst_len=int(row["burst_len"]),
                    label=row.get("label", ""),
                )
            )
    return sorted(txs, key=lambda t: (t.arrival_cycle, t.master_id, t.tx_id))


def generate_workload_light(total_cycles: int = 80, seed: int = 42) -> list[Transaction]:
    """Workload 1: trafik ringan/jarang; menguji overhead arbitrasi saat kontensi rendah."""
    rng = random.Random(seed)
    txs: list[Transaction] = []
    tx_id = 1
    cycle = 2
    while cycle < total_cycles - 6:
        mid = rng.choice([0, 1, 2, 3])
        burst = {0: 2, 1: 3, 2: 2, 3: 2}[mid]
        txs.append(Transaction(tx_id=tx_id, master_id=mid, arrival_cycle=cycle, burst_len=burst, label="light"))
        tx_id += 1
        cycle += rng.randint(6, 10)
    return txs


def generate_workload_burst(total_cycles: int = 120, seed: int = 42) -> list[Transaction]:
    """Workload 2: lonjakan permintaan serentak dari seluruh master + burst DMA."""
    rng = random.Random(seed + 100)
    txs: list[Transaction] = []
    tx_id = 1
    burst_windows = [0, 22, 48, 76]
    for w_idx, start in enumerate(burst_windows):
        # Tabrakan simultan seluruh 4 master pada awal setiap jendela burst
        for mid in [0, 1, 2, 3]:
            burst = {0: 2, 1: 5, 2: 3, 3: 2}[mid]
            txs.append(Transaction(tx_id=tx_id, master_id=mid, arrival_cycle=start, burst_len=burst, label=f"burst_w{w_idx+1}"))
            tx_id += 1
        # Gelombang susulan acak rapat di dalam jendela burst
        for offset in range(2, 14, 3):
            cyc = start + offset
            if cyc >= total_cycles - 8:
                break
            chosen = rng.sample([0, 1, 2, 3], k=rng.randint(1, 2))
            for mid in chosen:
                burst = {0: 2, 1: 4, 2: 3, 3: 2}[mid]
                txs.append(Transaction(tx_id=tx_id, master_id=mid, arrival_cycle=cyc, burst_len=burst, label=f"burst_sub_w{w_idx+1}"))
                tx_id += 1
    return sorted(txs, key=lambda t: (t.arrival_cycle, t.master_id, t.tx_id))


def generate_workload_skewed(total_cycles: int = 150, seed: int = 42) -> list[Transaction]:
    """Workload 3: trafik timpang (asymmetric) untuk menguji starvation M2/M3 oleh M0/M1."""
    txs: list[Transaction] = []
    tx_id = 1
    # M0 (CPU) terus mengirim burst 2 siklus hampir setiap 3 siklus
    for cyc in range(0, total_cycles - 20, 3):
        txs.append(Transaction(tx_id=tx_id, master_id=0, arrival_cycle=cyc, burst_len=2, label="skew_m0_flood"))
        tx_id += 1
    # M1 (DMA) mengirim burst panjang secara berkala
    for cyc in range(1, total_cycles - 25, 9):
        txs.append(Transaction(tx_id=tx_id, master_id=1, arrival_cycle=cyc, burst_len=4, label="skew_m1_dma"))
        tx_id += 1
    # M2 (Disk I/O) dan M3 (Network I/O) meminta akses sesekali
    for cyc in [2, 18, 36, 56, 78, 98, 118]:
        if cyc < total_cycles - 20:
            txs.append(Transaction(tx_id=tx_id, master_id=2, arrival_cycle=cyc, burst_len=3, label="skew_m2_disk"))
            tx_id += 1
    for cyc in [0, 15, 32, 50, 68, 86, 104, 122]:
        if cyc < total_cycles - 20:
            txs.append(Transaction(tx_id=tx_id, master_id=3, arrival_cycle=cyc, burst_len=2, label="skew_m3_net"))
            tx_id += 1
    return sorted(txs, key=lambda t: (t.arrival_cycle, t.master_id, t.tx_id))


def live_request_stream(
    total_cycles: int,
    transactions: list[Transaction],
) -> Iterator[tuple[int, list[Transaction]]]:
    """Generator otomatis per siklus clock untuk menghubungkan workload ke simulator."""
    by_cycle: dict[int, list[Transaction]] = {}
    for tx in transactions:
        by_cycle.setdefault(tx.arrival_cycle, []).append(tx)
    for cycle in range(total_cycles):
        yield cycle, by_cycle.get(cycle, [])


def generate_all_standard_workloads(workloads_dir: Path, config: dict) -> dict[str, Path]:
    """Bangkitkan dan ekspor seluruh 3 workload standar dari konfigurasi JSON."""
    seed = int(config["project"]["seed"])
    wl_cfg = config["workloads"]
    mapping = {
        "workload_1_light": generate_workload_light(wl_cfg["workload_1_light"]["total_cycles"], seed),
        "workload_2_burst": generate_workload_burst(wl_cfg["workload_2_burst"]["total_cycles"], seed),
        "workload_3_skewed": generate_workload_skewed(wl_cfg["workload_3_skewed"]["total_cycles"], seed),
    }
    paths: dict[str, Path] = {}
    for key, txs in mapping.items():
        target = workloads_dir / f"{key}.csv"
        save_workload_csv(txs, target)
        paths[key] = target
    return paths
