#!/usr/bin/env python3
"""
arp_detect.py - ARP-spoofing detector (run on the SERVER or WORKSTATION VM, needs sudo).
    sudo python3 tools/arp_detect.py -i eth0 --critical 192.168.56.10
Start it while the network is CLEAN: it first learns the trusted IP->MAC pairs from `ip neigh`.

THRESHOLD (detection vs false alarms):
  * CRITICAL IPs (the server): alert on the FIRST MAC change. Almost no legitimate reason for it
    to change, so this is low-noise and gives the fastest warning.
  * Every other IP: alert only after >= 2 MAC changes within 60 s. DHCP re-assignment causes one
    change; an active spoofer sends changes continuously.
  * Alerts per IP are rate-limited to one every 10 s so a flood doesn't bury the log.
"""
import argparse, subprocess, time, re, collections
from scapy.all import sniff, ARP

ap = argparse.ArgumentParser()
ap.add_argument("-i", "--iface", default=None)
ap.add_argument("--critical", default="", help="comma-separated IPs that must never change MAC")
ap.add_argument("--window", type=int, default=60)
ap.add_argument("--threshold", type=int, default=2)
ap.add_argument("--log", default="arp_alerts.log")
a = ap.parse_args()
critical = {x.strip() for x in a.critical.split(",") if x.strip()}
trusted, changes, last_alert = {}, collections.defaultdict(collections.deque), {}


def alert(msg):
    line = f"{time.strftime('%H:%M:%S')} [ALERT] {msg}"
    print("\033[91m" + line + "\033[0m", flush=True)
    open(a.log, "a").write(line + "\n")


# Learn trusted pairs from the current neighbour table
for l in subprocess.run(["ip", "neigh"], capture_output=True, text=True).stdout.splitlines():
    m = re.match(r"(\d+\.\d+\.\d+\.\d+) dev \S+ lladdr ([0-9a-f:]{17})", l)
    if m:
        trusted[m.group(1)] = m.group(2)
print("Trusted table:", trusted or "(empty - will learn from traffic)")
print("Critical IPs :", critical or "(none)", f"| threshold: {a.threshold} changes / {a.window}s for others\n")


def handle(pkt):
    if ARP not in pkt or pkt[ARP].op not in (1, 2):
        return
    ip, mac = pkt[ARP].psrc, pkt[ARP].hwsrc.lower()
    if ip == "0.0.0.0":
        return
    known = trusted.get(ip)
    if known is None:
        trusted[ip] = mac
        print(f"{time.strftime('%H:%M:%S')} [info] learned {ip} is at {mac}", flush=True)
        return
    if known == mac:
        return
    now = time.time()
    dq = changes[ip]; dq.append(now)
    while dq and now - dq[0] > a.window:
        dq.popleft()
    if ip in critical or len(dq) >= a.threshold:
        if now - last_alert.get(ip, 0) > 10:
            last_alert[ip] = now
            sev = "CRITICAL host" if ip in critical else "host"
            alert(f"ARP SPOOFING suspected: {sev} {ip} was {known}, now claimed by {mac} "
                  f"({len(dq)} change(s) in {a.window}s)")
    if ip not in critical:
        trusted[ip] = mac        # critical IPs keep their original trusted MAC so alerts keep firing


print("Listening for ARP packets... (Ctrl+C to stop)")
sniff(filter="arp", prn=handle, store=0, iface=a.iface)
