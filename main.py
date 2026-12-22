#!/usr/bin/env python3
"""Write the entry sentence for One Packet, One Genius Upgrade."""
import os

ENTRY = (
    "One spoonful of mayu, garlic fried in sesame oil until mahogany-dark, "
    "slicks springy noodles in a smoky, toasted-garlic gloss and turns "
    "thin packet broth into ramen-shop richness."
)


def main() -> None:
    os.makedirs("/output", exist_ok=True)
    with open("/output/entry.txt", "w", encoding="utf-8") as fh:
        fh.write(ENTRY)
    os.chmod("/output/entry.txt", 0o644)


if __name__ == "__main__":
    main()
