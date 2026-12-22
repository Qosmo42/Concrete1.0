# Packet-sniffing demo (proves why we need TLS)  - all on your private host-only network

**Server VM**
1. Plain HTTP (insecure, demo only):  `python app.py --http`      -> port 8080
2. Then later the real mode:           `python app.py`             -> HTTPS on port 8443

**Attacker VM (Kali)** - capture while the workstation logs in
```bash
sudo tcpdump -i eth0 -A -s0 'tcp port 8080 and host <server-ip>' | grep -i -E 'username|password'
#   or open Wireshark -> capture on eth0 -> filter: http.request.method == "POST"
```
Result A (HTTP): you can read `username=officer1&password=Officer%23Pass2026` in clear text.

Repeat with HTTPS (`tcp port 8443`). Result B: Wireshark shows "TLSv1.3 Application Data" - unreadable. Screenshot both.

# ARP-spoofing attack + detection demo
Terminal 1 (server or workstation):  `sudo python3 tools/arp_detect.py -i eth0 --critical <server-ip>`
Terminal 2 (Kali, attacker):
```bash
sudo sysctl -w net.ipv4.ip_forward=1                      # forward packets so the victim keeps working
sudo arpspoof -i eth0 -t <workstation-ip> <server-ip>     # pretend to be the server (package: dsniff)
```
Detector prints a red `[ALERT] ARP SPOOFING suspected: CRITICAL host ...`. Stop the attack with Ctrl+C, then run
`sudo ip neigh flush all` on the workstation to heal the ARP cache.
Mitigations to mention: static ARP entry for the server (`sudo arp -s <server-ip> <server-mac>`), TLS (attacker sees only ciphertext even when in the middle), switch-level Dynamic ARP Inspection on real networks.
