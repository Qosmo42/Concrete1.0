#!/usr/bin/env python3
"""Check production Compose topology and the shared local application image."""
import argparse
import ipaddress
import json
import pathlib
import subprocess
import sys

parser = argparse.ArgumentParser()
parser.add_argument("compose", type=pathlib.Path)
args = parser.parse_args()
command = ["docker", "compose", "--env-file", "/dev/null", "-f", str(args.compose), "config", "--no-env-resolution", "--format", "json"]
result = subprocess.run(command, text=True, capture_output=True, check=False)
if result.returncode:
    sys.exit(result.stderr)
configuration = json.loads(result.stdout)
services = configuration["services"]
expected = {"clamav", "database", "redis", "app", "queue", "scheduler"}
if set(services) != expected:
    sys.exit(f"Unexpected services: {set(services) ^ expected}")
for name, service in services.items():
    if service.get("ports") or service.get("network_mode") == "host" or service.get("privileged"):
        sys.exit(f"Unsafe port or privilege on {name}")
    if not service.get("healthcheck"):
        sys.exit(f"Missing service healthcheck on {name}")
dependencies = {
    "clamav": set(),
    "database": {"clamav"},
    "redis": {"database"},
    "app": {"clamav", "database", "redis"},
    "queue": {"app"},
    "scheduler": {"app"},
}
for name, required in dependencies.items():
    actual = services[name].get("depends_on", {})
    if set(actual) != required or any(item.get("condition") != "service_healthy" for item in actual.values()):
        sys.exit(f"Startup dependency graph changed for {name}")
root = args.compose.resolve().parent
mounts = {
    "clamav": (str(root / "data/clamav"), "/var/lib/clamav"),
    "database": ("postgres-data", "/var/lib/postgresql/data"),
    "redis": (str(root / "data/redis"), "/data"),
    "app": (str(root / "data/storage"), "/var/www/html/storage"),
    "queue": (str(root / "data/storage"), "/var/www/html/storage"),
    "scheduler": (str(root / "data/storage"), "/var/www/html/storage"),
}
for name, (source, target) in mounts.items():
    if not any(volume.get("source") == source and volume.get("target") == target for volume in services[name].get("volumes", [])):
        sys.exit(f"Persistent data mount missing on {name}")
if not any(volume.get("type") == "volume" and volume.get("target") == "/var/lib/postgresql/data" for volume in services["database"].get("volumes", [])):
    sys.exit("PostgreSQL must use its named volume")
for name in ("app", "queue", "scheduler"):
    image = services[name]["image"]
    if image != "collectiva-app:manual" or "build" not in services[name]:
        sys.exit(f"Application image or build configuration mismatch on {name}")
expected_networks = {"frontend": "172.30.10.0/24", "backend": "172.30.20.0/24"}
for name, subnet in expected_networks.items():
    actual = configuration["networks"][name]["ipam"]["config"][0]["subnet"]
    if ipaddress.ip_network(actual) != ipaddress.ip_network(subnet):
        sys.exit(f"Unexpected {name} subnet")
if not configuration["networks"]["backend"].get("internal"):
    sys.exit("Backend network must be internal")
if set(services["database"]["networks"]) != {"backend"}:
    sys.exit("Database network membership changed")
app_address = services["app"]["networks"]["frontend"]["ipv4_address"]
if app_address != "172.30.10.10" or services["app"]["environment"].get("TRUSTED_PROXIES") != "127.0.0.1":
    sys.exit("Nginx must forward requests to FPM over trusted loopback")
if any(services[name].get("user") != "33:33" or not services[name].get("read_only") for name in ("app", "queue", "scheduler")):
    sys.exit("Application services must remain non-root and read-only")
if any(token in args.compose.read_text() for token in ("DOCKER_SUBNET", "APP_IMAGE_TAG", "${")):
    sys.exit("Obsolete Compose environment variable")
print("Compose topology, subnet, port isolation and application image strategy validated")
