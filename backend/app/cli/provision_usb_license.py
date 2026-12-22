from __future__ import annotations

import argparse
import json
from collections.abc import Sequence
from pathlib import Path
from uuid import UUID

from app.portable.crypto import load_private_key
from app.portable.device import WindowsRemovableDeviceProbe
from app.portable.provisioning import provision_device_license, provision_report
from app.release import APP_VERSION


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="provision-usb-license",
        description="Provision one explicitly selected removable Knowledge Vault device.",
    )
    parser.add_argument("--list", action="store_true", help="List removable devices only")
    parser.add_argument("--mount-root", help="Exact mount root returned by --list")
    parser.add_argument(
        "--confirm-mount-root",
        help="Second confirmation; must exactly match --mount-root",
    )
    parser.add_argument("--private-key", type=Path, help="External Ed25519 private key")
    parser.add_argument("--product-code", default="knowledge-vault")
    parser.add_argument("--vault-id", type=UUID)
    parser.add_argument("--minimum-app-version", default=APP_VERSION)
    parser.add_argument("--feature", action="append", default=[])
    parser.add_argument("--replace-existing", action="store_true")
    return parser


def _normalize_mount(value: str) -> str:
    return str(Path(value).resolve()).rstrip("\\/").casefold()


def main(argv: Sequence[str] | None = None) -> None:
    args = build_parser().parse_args(argv)
    probe = WindowsRemovableDeviceProbe()
    executable = Path(__file__).resolve()
    devices = probe.enumerate_devices(executable_path=executable)
    if args.list:
        print(
            json.dumps(
                [
                    {
                        "mount_root": str(item.mount_root),
                        "device_type": item.device_type,
                        "present": item.present,
                        "writable": item.writable,
                        "stable_serial_available": bool(item.disk_serial),
                    }
                    for item in devices
                ],
                ensure_ascii=False,
            )
        )
        return
    required = {
        "--mount-root": args.mount_root,
        "--confirm-mount-root": args.confirm_mount_root,
        "--private-key": args.private_key,
        "--vault-id": args.vault_id,
    }
    missing = [name for name, value in required.items() if value is None]
    if missing:
        raise SystemExit(f"missing required arguments: {', '.join(missing)}")
    if _normalize_mount(args.mount_root) != _normalize_mount(args.confirm_mount_root):
        raise SystemExit("second confirmation does not match the selected mount root")
    matches = [
        item
        for item in devices
        if _normalize_mount(str(item.mount_root)) == _normalize_mount(args.mount_root)
    ]
    if len(matches) != 1:
        raise SystemExit("selected mount root is not one enumerated removable device")
    private_key_path = args.private_key.resolve()
    mount_root = matches[0].mount_root.resolve()
    try:
        private_key_path.relative_to(mount_root)
    except ValueError:
        pass
    else:
        raise SystemExit("private key must not be stored on the target USB")
    features: dict[str, bool] = {}
    for item in args.feature:
        name, separator, raw_value = item.partition("=")
        if not separator or raw_value.casefold() not in {"true", "false"}:
            raise SystemExit("--feature values must use name=true or name=false")
        features[name] = raw_value.casefold() == "true"
    document, paths = provision_device_license(
        matches[0],
        private_key=load_private_key(private_key_path),
        product_code=args.product_code,
        vault_id=args.vault_id,
        minimum_app_version=args.minimum_app_version,
        features=features,
        confirmed=True,
        replace_existing=args.replace_existing,
    )
    print(json.dumps(provision_report(document, paths), ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    main()
