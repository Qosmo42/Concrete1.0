"""Check the observations cited by the sample report, including its known gap."""
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
EXPECTED = [
    "authorized, retry, changed amount: accepted existing conflict",
    "view only, other tenant: denied denied",
    "pending applicant: accepted",
    "revoked: denied",
    "accepted records: 2",
]

if __name__ == "__main__":
    run = subprocess.run(
        [sys.executable, str(ROOT / "examples/review_fixture.py")],
        check=True, capture_output=True, text=True,
    )
    if run.stdout.splitlines() != EXPECTED:
        sys.exit(f"Fixture observations differ from the sample review:\n{run.stdout}")
    print("Verified all five observations used in the sample review.")
