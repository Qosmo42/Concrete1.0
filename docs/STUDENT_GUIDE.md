# Student operator’s guide

[Install locally](../START_HERE.md) • [Follow a scripted demo](DEMO_WALKTHROUGH.md) • [Deploy in your own account](../DEPLOYMENT_GUIDE.md)

## Choose what counts as an error

Create one dataset per business concept. Name it clearly, for example “Monthly sales”. Use the same dataset for each month so history and comparisons have meaning. Search or sort the list, edit a name or archive an inactive dataset. Archiving hides the active entry and retains its files.

Start with STRICT when the column contract must stay fixed. COMPATIBLE permits selected safe changes. FLEXIBLE accepts wider differences. Always inspect removed columns before reusing a rule. For spreadsheets, check the sheet, heading row and starting position. Prefer UTF-8 CSV with a header. Try sales_clean.csv as a separate baseline.

Suggestions are proposals. Select checks grounded in business meaning. A unique order ID can be appropriate even when buyers repeat. Use simple patterns and explicit bounds. Save a new version after a change. Record the schema and rule versions when comparing runs. Changing a threshold can change the pass count even if the underlying row evidence is identical.

![Dashboard from a local run](../validation/overview.png)

## Read results

A blank dimension has no applicable test. A high weighted average can hide a failed critical rule, so read the table as well. Check quarantined rows against the source and correct mistakes upstream. Review anomalies using the sample row numbers, and investigate changes in file size or business mix before escalating drift. Download a fresh link if five minutes have passed. Open CSV exports as text when exact display matters.

![Comparing runs](../validation/compare.png)

## Present responsibly

Use synthetic records. Keep the browser on the correct local or live URL. Local verification simulates receipt, and local accounts do not transfer. Report measured Windows timings with file shape and method. Show the review queue separately from quarantine. Cite your sources, disclose assistance as required, and keep an unchanged copy of original evidence. For help see [viva preparation](VIVA.md) and [troubleshooting](../TROUBLESHOOTING.md).
