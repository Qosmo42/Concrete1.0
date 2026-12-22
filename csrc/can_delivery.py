"""Load and switch frozen native Can profiles at policy episode boundaries."""

from hashlib import sha256
import importlib
import json
from pathlib import Path
import sys
from threading import Lock


ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "artifacts/can_delivery.json"


def fingerprint(path):
    digest = sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(4 << 20), b""):
            digest.update(block)
    return {"path": str(path.relative_to(ROOT)), "sha256": digest.hexdigest()}


def verify_artifact(artifact):
    path = ROOT / artifact["path"]
    if fingerprint(path) != artifact:
        raise ValueError(f"Delivery fingerprint mismatch for {path}")
    return path


class CanDelivery:
    """A single active native runtime with serialized inference and episode changes."""

    def __init__(self, profile=None, *, seed):
        self._manifest = json.loads(MANIFEST.read_text())
        self._lock = Lock()
        self._active = None
        path = verify_artifact(self._manifest["runtime"]).resolve()
        sys.path.insert(0, str(path.parent))
        try:
            self._native = importlib.import_module("can_native")
        finally:
            sys.path.remove(str(path.parent))
        if not self._native.__file__ or Path(self._native.__file__).resolve() != path:
            raise RuntimeError(f"Expected pinned native extension at {path}")
        self.begin_episode(seed=seed, profile=profile)

    @property
    def profile(self):
        with self._lock:
            if self._active is None:
                raise RuntimeError("No active inference profile")
            return self._active[0]

    def begin_episode(self, *, seed, profile=None):
        """Reseed the current graph, or load and commit a new graph before retiring it."""
        with self._lock:
            current = self._active
            requested = profile
            if requested is None:
                requested = self._manifest["default_profile"] if current is None else current[0]
            if requested not in self._manifest["profiles"]:
                raise ValueError(f"Unknown delivery profile: {requested}")
            if current and requested == current[0]:
                current[1].reseed(seed)
                return

            engine = verify_artifact(self._manifest["profiles"][requested]["unet"])
            vision = verify_artifact(self._manifest["vision"])
            metadata = verify_artifact(self._manifest["metadata"])
            replacement = self._native.Runtime(
                str(vision), str(engine), str(metadata), **self._manifest["runtime_options"]
            )
            replacement.reseed(seed)
            self._active = (requested, replacement)
            # Drop the old graph while the switch still owns the lock.
            del current

    def predict_into(self, agentview, wrist, pos, quat, grip, env_action, x_T=None):
        with self._lock:
            if self._active is None:
                raise RuntimeError("No active inference profile")
            self._active[1].predict_into(agentview, wrist, pos, quat, grip, env_action, x_T)


def build_manifest(include_arm3):
    """Pin local binary and replay files after running the full offline checks."""
    (runtime,) = (ROOT / "build/stage3").glob("can_native.*.so")
    plan = {
        "default_profile": "fp16",
        "runtime": fingerprint(runtime),
        "vision": fingerprint(ROOT / "artifacts/can-stage2/vision_rgb.engine"),
        "metadata": fingerprint(ROOT / "artifacts/can-stage2/runtime_meta.json"),
        "runtime_options": {"external_proprio": True, "cuda_graph": True},
        "replay_inputs": fingerprint(ROOT / "calibration/can-ddim10/golden.h5"),
        "profiles": {},
    }
    profiles = {"fp16": ("can-onnx/trt-fp16", "can-stage4-quant/fp16")}
    if include_arm3:
        profiles["arm3-fp8"] = ("can-stage5/arm3", "can-stage5/arm3")
    for name, (model, replay) in profiles.items():
        unet = fingerprint(ROOT / "artifacts" / model / "noise_pred_net.engine")
        archive = ROOT / "results" / replay / "offline.npz"
        report = json.loads(archive.with_suffix(".json").read_text())
        if report["runtime_sha256"] != plan["runtime"]["sha256"]:
            raise ValueError(f"Offline check used a different runtime for {name}")
        for item in (unet, plan["vision"], plan["metadata"], plan["replay_inputs"]):
            if report["input_sha256"][item["path"]] != item["sha256"]:
                raise ValueError(f"Offline check used different artifacts for {name}")
        plan["profiles"][name] = {"unet": unet, "replay": fingerprint(archive)}
    if MANIFEST.exists() and json.loads(MANIFEST.read_text()) != plan:
        raise ValueError(f"Move the previous manifest before re-pinning {MANIFEST}")
    MANIFEST.write_text(json.dumps(plan, indent=2) + "\n")
    print(MANIFEST)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(
        description="Create a manifest for locally validated inference artifacts"
    )
    parser.add_argument("--with-arm3", action="store_true", help="Also pin the experimental FP8 profile")
    build_manifest(parser.parse_args().with_arm3)
