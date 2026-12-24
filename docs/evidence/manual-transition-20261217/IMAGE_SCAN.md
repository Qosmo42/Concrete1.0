# Manual image security scan — 17 December 2026

Image: `sha256:0c94f6e836610ba07c535ee9d6da9e841f177eee423cc0a1c6a7185d6ff30e47` built locally from the canonical Dockerfile.

Trivy 0.67.2 scanned `collectiva-app:manual-review` with `--severity HIGH,CRITICAL --exit-code 1`. Result: **FAIL**, 1 CRITICAL and 79 HIGH findings. The full unfiltered JSON for the selected severities is in `trivy-manual-image.json.gz`.

The critical finding is CVE-2026-6653 in libxml2 `2.12.7+dfsg+really2.9.14-2.1+deb13u3`; Trivy lists no fixed version. [Debian Security Tracker](https://security-tracker.debian.org/tracker/CVE-2026-6653) marks Debian Trixie vulnerable. Findings require institutional security review; no exception has been approved. This scan does not establish production readiness.
