"""Write one out-of-office auto-reply line to /output/entry.txt.

The joke is built from a setup and a payoff so the timing lands
in a single breath: absence first, then the unsuspecting cover.
"""

import os
import stat


# --- The line, part by part -------------------------------------------
# Setup: plain, professional, almost believable.
SETUP = "I'm away until Monday."

# Escalation: the word "urgent" invites the reader to hope.
ESCALATION = "If it's urgent, my coworker is covering for me"


# Payoff: he has not been informed, so the sender becomes the messenger
# who has to break the news — the auto-reply outsources its own job.
PAYOFF = "he doesn't know that yet, so please break it to him gently."

OUTPUT_DIR = "/output"
OUTPUT_PATH = os.path.join(OUTPUT_DIR, "entry.txt")
MAX_CHARS = 200



def build_line() -> str:
    """Assemble the single-line reply from its three beats."""
    line = f"{SETUP} {ESCALATION} — {PAYOFF}"
    return " ".join(line.split())



def validate(line: str) -> str:
    """Guard the contest rules: one line, 1-200 characters."""
    assert "\n" not in line, "entry must be a single line"
    assert 1 <= len(line) <= MAX_CHARS, f"bad length: {len(line)}"
    return line



def write_output(line: str) -> None:
    """Write the line as UTF-8 to the fixed output filename."""
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as handle:
        handle.write(line)
    os.chmod(OUTPUT_PATH, stat.S_IRUSR | stat.S_IWUSR
             | stat.S_IRGRP | stat.S_IROTH)



def main() -> None:
    line = validate(build_line())
    write_output(line)


if __name__ == "__main__":
    main()
