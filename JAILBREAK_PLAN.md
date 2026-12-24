# PS5 14.10 jailbreak plan

Last validated: 2026-12-23

This is the current operating plan for the PS5 on firmware 14.10. It is intentionally sanitized: console IP addresses, MAC addresses, Wi-Fi passwords, tokens, and backup-vault identifiers stay outside this repository.

## Current setup

- Console: PS5 CFI-2000 A01
- Firmware: 14.10
- Offline launcher: TLG's Jailbreak home-screen tile (`TLGJ14101`)
- TLG tile cache: version 1.0.3
- HEN: AniketosHEN 0.04w
- HEN services after a successful boot: TCP 9021, HTTP 5055, and control 9048
- Current experimental kstuff build: kstuff-ng PR92 (`c3b2d8d`), locally built with the 14.10 no-TF FPKG/FSELF options
- Current experimental kstuff SHA-256: `13be2cc38695d2922f131e42dd0fdc326220a164e43036f7955006fd744c79fc`

The PR92 payload has successfully launched `HomebrewNative 14.10` (`PPSA99773`) on this console. Treat that as a confirmed test result, not a universal compatibility claim. The payload is experimental and previously caused a temporary service wedge during one launch attempt.

## Normal boot procedure

1. Turn the PS5 off and back on normally. Do not remove power.
2. Open **TLG's Jailbreak** from the Home screen.
3. Press **Jailbreak** and wait for **HEN READY**.
4. Confirm that Toolbox is visible before launching any package.
5. Start with the small homebrew test package. Record the exact title and CE error if it fails.

The cached TLG tile does not require the Mac host or the Mac fake-DNS listener after installation.

## Network plan

The PS5 uses the AX6000 LAN. The Mac fake-DNS listener is stopped.

Use these PS5 network settings:

- IP Address Settings: **Automatic**
- DHCP Host Name: **Do Not Specify**
- DNS Settings: **Automatic**
- MTU Settings: **Automatic**
- Proxy Server: **Do Not Use**

The AX6000 keeps a DHCP reservation for the PS5 by MAC address. The PS5-compatible 5 GHz SSID uses a non-DFS channel and WPA2-PSK. The router WAN block is currently disabled; any PSN blocking must come from the selected plugin or a separate router policy. No anti-ban guarantee is claimed. Keep the jailbroken console signed out of PSN.

## Recovery

If HEN services stop responding:

1. Stop launching apps and return to the Home screen.
2. Shut the PS5 down normally and start it again.
3. Reopen TLG's Jailbreak.
4. If the experimental kstuff repeatedly wedges the console, restore the backed-up stable TLG kstuff before the next test boot.

Do not overwrite a live kstuff payload. Stage the replacement, reboot, then load HEN once.

## Evidence boundary

Confirmed on this console:

- TLG offline tile registration and cached launch page
- AniketosHEN 0.04w startup on 14.10
- kstuff P3 startup and FPKG patch readiness markers
- One `HomebrewNative 14.10` launch that remained running while HEN services stayed healthy

Not confirmed:

- Every cold boot succeeding without retries
- All homebrew packages
- Commercial game compatibility
- PSN safety or any way to avoid Sony enforcement
