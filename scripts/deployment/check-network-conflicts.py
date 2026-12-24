#!/usr/bin/env python3
"""Run on the authorized target before deployment, never against a guessed host."""
import ipaddress
import json
import subprocess
import sys

planned = [ipaddress.ip_network("172.30.10.0/24"), ipaddress.ip_network("172.30.20.0/24")]

def run(*command):
    result = subprocess.run(command, capture_output=True, text=True, check=False)
    if result.returncode:
        sys.exit(f"Cannot inspect {' '.join(command)}: {result.stderr.strip()}")
    return json.loads(result.stdout)

networks = []
ids = subprocess.run(["docker", "network", "ls", "-q"], capture_output=True, text=True, check=False)
if ids.returncode:
    sys.exit("Cannot inspect Docker networks")
inspected = run("docker", "network", "inspect", *ids.stdout.split()) if ids.stdout.strip() else []
if inspected:
    for network in inspected:
        for config in (network.get("IPAM") or {}).get("Config") or []:
            if config and config.get("Subnet"):
                subnet = ipaddress.ip_network(config["Subnet"], strict=False)
                labels = network.get("Labels") or {}
                expected_name = labels.get("com.docker.compose.network")
                owned = labels.get("com.docker.compose.project") == "collectiva" and expected_name in {"frontend", "backend"}
                if owned and subnet == planned[0 if expected_name == "frontend" else 1]:
                    continue
                networks.append(subnet)
for route in run("ip", "-j", "route", "show", "table", "all"):
    try:
        subnet = ipaddress.ip_network(route["dst"], strict=False)
    except (KeyError, ValueError):
        continue
    # A route installed by an already approved COLLECTIVA bridge is expected on upgrades.
    device = route.get("dev", "")
    if subnet in planned and device.startswith("br-") and inspected:
        matching = [n for n in inspected
                    if device == "br-" + n.get("Id", "")[:12]
                    and (n.get("Labels") or {}).get("com.docker.compose.project") == "collectiva"]
        if matching:
            continue
    networks.append(subnet)
for desired in planned:
    if any(desired.overlaps(existing) for existing in networks):
        sys.exit(f"Network conflict: {desired}")
print("No route or existing Docker network conflicts with approved internal subnets")
