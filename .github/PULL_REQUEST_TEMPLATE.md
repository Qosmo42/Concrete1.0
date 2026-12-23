## Summary (in your own words)
<!-- What changes and why. -->

## Type
- [ ] Fix
- [ ] New check / behaviour
- [ ] Docs
- [ ] Other:

## How was it verified?
<!-- Be specific. Tick only what you actually did. -->
- [ ] `python -m unittest discover -s tests` passes
- [ ] Added a test (and a negative case if it is a safety guard)
- [ ] Opened the generated PBIP in Power BI Desktop
- [ ] Ran the tester with DAX against a live model

## Checklist
- [ ] The source model stays read-only
- [ ] No real data, customer names, corporate paths or connection strings
- [ ] `docs/limitations.md` updated if what is verified changes
- [ ] `CHANGELOG.md` updated under "Unreleased"
