# Slip Intake

An "add my tax docs" flow that runs entirely in the browser. Drop a Canadian T4, T4A or T5
(a filled PDF or a photo), and it classifies the slip, reads each supported box, checks the
amounts against CRA rules, flags questionable amounts for the person to confirm, skips
duplicates, and lists the slip amounts for review. When something fails (a blurry photo, a US
W-2, last year's slip, a payroll import that times out), it says so and offers a way forward.

## The finding

On CRA's fillable T5 (`t5-fill-26e.pdf`, also the 2024 and 2025 files), the field names in the
"other information" row don't match the boxes they sit beside:

| Printed slot | Box code field (leaf name) | Amount field beside it (leaf name) |
| --- | --- | --- |
| 1 | `Slip1Box1` | `Slip1Amount1` |
| 2 | `Slip1Box2` | `Slip1Amount3` |
| 3 | `Slip1Box3` | `Slip1Amount2` |

On copies 2 and 3 of the page the full field paths cross too
(`Slip2[0].OtherInformation[0].Amount2[0]` sits beside Box 3). Each field's tooltip names the
right slot, and the XFA template binds each field by its leaf name (`match="global"`), so all
three copies stay consistent with what's printed. Only software that pairs "Box N" with
"Amount N" by name gets it wrong. The T4 and T4A fillable slips don't have this problem.

`scripts/check_field_names.py` reproduces this from the CRA files:
`python scripts/check_field_names.py t5-fill-26e.pdf t4-fill-26e.pdf t4a-fill-26e.pdf`.

## What's real and what's sample

Real, running in your browser:

- PDF reading with pdf.js: form fields, their positions and tooltips. Amounts are paired with
  the box printed beside them, not by field name. Identical copies on one page count once.
- Photo reading with tesseract.js: a sharpness check (variance of the Laplacian), OCR to
  classify the slip, then lining the photo up against the CRA form's own layout from words
  printed once on the form. Each box is cut out, cleaned of printed lines, and read on its own.
  Low OCR confidence becomes a question for the person.
- Checks: T5 dividend formulas from the T5 Guide (box 25 = 138% of box 24, box 26 = 15.0198%
  of box 25, box 11 = 115% of box 10, box 12 = 9.0301% of box 11), the 2026 CPP and EI
  maximums, tax deducted above income, foreign tax paid above foreign income, wrong tax year,
  and amounts that aren't clean numbers.
- De-duplication across sources (PDF, photo, import, typed): same form, year and payer, and
  at least half of the amounts agree.
- Retry logic for the import: a 2.5 s timeout per try, backoff of 0.6 s then 1.2 s, three tries,
  then a hand-back to upload.
- The test set: 24 labelled cases (one is the same T5 added twice) run through the same code,
  live, under both pairings. By position all 24 are handled right (the T4 photo also asks a
  question). By field name, 3 T5 slips come out with 6 wrong values accepted without a question.
- The event log: what a team dashboard would receive. It stays in the tab.

Sample or simulated:

- Every person, payer, address and amount on the sample slips is made up. The slips are CRA's
  public 2026 fillable forms, filled by `scripts/make_samples.py` (fields are filled by leaf
  name, the way the forms' own XFA binding copies values across copies).
- The "photos" are renders of those PDFs on a drawn table, not camera shots.
- The payroll service is simulated (normal, slow or down). The timeout and retry code around
  it is real.
- The panel lists slip amounts for review, not return lines: where an amount goes on a return
  (for example, foreign tax paid feeds the foreign tax credit calculation) depends on the
  person's situation. Nothing is filed and nothing is tax advice.

Limits: only T4, T4A and T5, and only the boxes listed in `src/pipeline/forms.ts`; photos need
to be flat and straight-on (a slip it can't line up gets the "type the main boxes" fallback; a
photo that isn't a slip, like a receipt, gets a retake prompt); a PDF whose values live only in XFA data, with empty form
fields, reads as blank.

Not affiliated with the CRA or any tax software company.

## Run it

```
npm install
npm run dev        # http://localhost:5173
npm test           # pdf.js against the sample and labelled PDFs, plus the checks
npm run build
```

`npm run samples` rebuilds the samples and the test set (Python 3 with PyMuPDF and Pillow;
pass IRS `fw2.pdf` as an argument to include the W-2 sample).

Built by Abdallah Safi.
