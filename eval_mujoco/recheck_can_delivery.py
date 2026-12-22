"""Recheck cached native inference profiles against archived fixed-noise commands."""

import argparse
import json
from pathlib import Path
import sys

import h5py
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "csrc"))
sys.path.insert(0, str(ROOT / "python_export"))
from can_delivery import CanDelivery, MANIFEST, verify_artifact
from validate_can import inputs_at


def check_imports():
    forbidden = sorted(set(sys.modules) & {"torch", "polygraphy", "tensorrt"})
    if forbidden:
        raise RuntimeError(f"Unexpected Python runtime imports: {forbidden}")
    mapped = set()
    for line in Path("/proc/self/maps").read_text().splitlines():
        parts = line.split(maxsplit=5)
        if len(parts) == 6:
            path = Path(parts[5])
            if path.name.startswith(("libcan_plugins.so", "libnvinfer_plugin.so")):
                mapped.add(str(path))
    if mapped:
        raise RuntimeError(f"Unexpected plugin libraries mapped: {sorted(mapped)}")


def check_rows(delivery, h5, reference, rows):
    output = np.empty((8, 7), dtype=np.float32)
    for row in rows:
        obs = inputs_at(h5, row)
        delivery.predict_into(*obs.values(), output, h5["inputs/x_T"][row][None])
        if output.tobytes() != reference[row].tobytes():
            raise ValueError(f"{delivery.profile} env_action differs bytewise at row {row}")


def random_command(delivery, h5):
    output = np.empty((8, 7), dtype=np.float32)
    delivery.predict_into(*inputs_at(h5, 0).values(), output)
    if not np.isfinite(output).all():
        raise ValueError(f"{delivery.profile} generated a nonfinite command")
    return output.tobytes()


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("profile", nargs="?", default="both", choices=("fp16", "arm3-fp8", "both"))
    args = cli.parse_args()
    manifest = json.loads(MANIFEST.read_text())
    profiles = tuple(manifest["profiles"]) if args.profile == "both" else (args.profile,)
    seed = 4300000
    rows = np.arange(400)
    golden = verify_artifact(manifest["replay_inputs"])
    expected = {}
    for profile in profiles:
        path = verify_artifact(manifest["profiles"][profile]["replay"])
        with np.load(path, allow_pickle=False) as archive:
            np.testing.assert_array_equal(archive["sample_ids"], rows)
            expected[profile] = archive["env_action"]
            if (
                expected[profile].shape != (400, 8, 7)
                or expected[profile].dtype != np.float32
                or not np.isfinite(expected[profile]).all()
            ):
                raise ValueError(f"Invalid archived env_action in {path}")

    check_imports()
    counts, first_commands, switches = {}, {}, []
    with h5py.File(golden) as h5:
        delivery = CanDelivery(profiles[0], seed=seed)
        check_imports()
        for profile in profiles:
            if delivery.profile != profile:
                old = delivery.profile
                delivery.begin_episode(profile=profile, seed=seed)
                switches.append([old, profile])
                check_imports()
            first_commands[profile] = random_command(delivery, h5)
            delivery.begin_episode(seed=seed)
            if random_command(delivery, h5) != first_commands[profile]:
                raise ValueError(f"{profile} changed the first generated command after reseeding")
            check_rows(delivery, h5, expected[profile], rows)
            counts[profile] = len(rows)
            check_imports()
        if len(profiles) == 2:
            first, last = profiles
            delivery.begin_episode(profile=first, seed=seed)
            switches.append([last, first])
            check_imports()
            if random_command(delivery, h5) != first_commands[first]:
                raise ValueError("Switch-back changed the first generated command for the same seed")
            check_rows(delivery, h5, expected[first], (0, 399))
        check_imports()

    print(
        json.dumps(
            {
                "passed": True,
                "fixed_noise_rows_bytewise": counts,
                "rng_reseed_replayed": list(first_commands),
                "switches": switches,
                "switch_back_fixed_noise_rows_bytewise": [0, 399] if switches else [],
                "switch_back_rng_reseed_replayed": True if switches else None,
                "plugin_libraries_mapped": [],
                "verified_sha256": {
                    key: manifest[key]["sha256"] for key in ("runtime", "vision", "metadata", "replay_inputs")
                }
                | {
                    profile: {
                        key: artifact["sha256"] for key, artifact in manifest["profiles"][profile].items()
                    }
                    for profile in profiles
                },
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
