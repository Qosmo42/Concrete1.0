# Validation protocol

Class labels are hypotheses. To estimate **per-class precision**:

1. Open the dashboard → **Validation** tab and keep *Blind mode* on (the predicted class is hidden and events are shuffled).
2. For each sampled event inspect imagery (Google satellite, Sentinel-2 via EO Browser around the event dates, FIRMS) and choose what you see.
3. Label **at least 30 events per class**. The answer is compared with a fixed compatibility map (e.g. cropland burning ↔ burning/burn scar on cropland).
4. Labels are saved to `data/classified_10y/validation_labels.csv`; the tab reports precision with Wilson 95 % intervals and a confusion table.
5. Report precision per class; do **not** present class composition as fact before this step.

Suggested focus: May events in Khuzestan (crop residue?), Zagros "rangeland" in summer (oak woodland?), Khuzestan "tree cover" (orchards/palms?),
"suspect" sources (flares/facilities?) and water-pixel events (offshore platforms?).
