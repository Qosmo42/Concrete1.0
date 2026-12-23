The packaging job builds only from tiles/, tools/, lockfiles, ci/ and format/. It excludes handbook/ and site/. The publishing job for those last two directories runs link and spelling checks in 40 seconds.

An encoder upgrade once corrupted a platform-specific tile. An emergency fix enabled full decoding on all six clients for every commit. We have since added a 90-second cross-format smoke test. It checks representative inputs on one platform. Full decoding remains the only cross-platform coverage. The job scheduler supports path filters but has no default behavior for unclassified changes.
