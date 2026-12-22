# Cat Action Classifier — can a web-trained model be trusted on my own phone photos?

DSSC5113 Final Project, Option A. Author: Artyom Maiorov.

## Research question

How much macro-F1 does a cat-activity image classifier trained on public web images lose
when it is tested on my own phone photos of my cats, and can it tell when it is unsure?

## Hypothesis (written before any training, committed together with the test set)

1. The fine-tuned pretrained model (ResNet-18, ImageNet weights) has higher macro-F1 on the
   phone test set than the from-scratch CNN baseline, and the paired-bootstrap 95% CI of the
   difference excludes 0.
2. Both models lose macro-F1 when moving from the web validation split to the phone set;
   the drop is larger for the from-scratch model.
3. Temperature scaling fitted on web validation data lowers ECE on validation, but lowers it
   less on the phone set, because the phone set is shifted.
4. The most frequent confusion is `sleeping` vs `lying_awake` (the classes differ only by
   whether the eyes are open).

## Classes

| Class | Definition |
|---|---|
| `sleeping` | Both eyes visibly closed, body at rest (curled or stretched). |
| `lying_awake` | Lying on belly or side, at least one eye visibly open. |
| `sitting` | Upright on haunches or standing still, eyes open, no other action. |
| `eating` | Head at or in a food/water bowl, or chewing food or a treat. Drinking counts as eating. |
| `grooming` | Tongue or paw actively cleaning its own fur or face. |
| `playing` | Interacting with a toy, pouncing, swatting or mid-jump. |

## Labeling rules

Every photo was labeled by hand by me, one key press per photo, with `label_tool.py`.
The label depends only on what is visible in the photo.

- **Action beats posture.** If two classes apply, the priority is
  `grooming > eating > playing > sitting / lying_awake / sleeping`.
  Example: a cat lying down and licking its paw is `grooming`.
- **Half-closed or sleepy eyes count as open** → `lying_awake` (or `sitting`).
- **Eyes not visible** (face hidden, turned away, too dark) → **excluded**, unless the action
  class is clear regardless of the eyes (e.g. head in the bowl → `eating`).
- **Both cats in one frame**, or two actions with no clear winner → **excluded**.
- **Privacy:** any photo with a person's face, a document, or anything showing the address
  → **excluded**. No photo was blurred; such photos were dropped.
- Every excluded photo and its reason is listed in `data/test/excluded.csv`.

Labeled examples of each class and of the ambiguous cases: see
`data/test/<class>/` and the examples section of the report.

## Own phone test set (`data/test/`)

- Photos of my two cats, taken by me with my own phone at home: existing camera-roll photos
  plus staged sessions on 19–20 Dec 2026 to fill the thin classes (`eating`, `grooming`).
- **No synthetic data and no images from the training sources.**
- **Only original phone files.** Photos without EXIF capture metadata (images forwarded through
  messengers, frames taken from videos) were removed, because the original file with its
  metadata must be shown at the defense.
- **Duplicates removed**: visually identical images (64-bit difference hash differing in ≤ 2 bits) are removed 
with `dedupe.py --seconds 0 --hamming 2`. Near-duplicates (same cat, same session, a few seconds
apart, visibly different pose) are kept, as the task allows; all of them are in the test
split, so none can leak into training. Because photos from one burst are correlated, 
`manifest.csv` has a `burst_id` (photos ≤ 10 s apart share one), and the main comparison
is reported both with the required photo-level paired bootstrap and with a burst-level 
cluster bootstrap as a robustness check.
- **Repository copies** are made by `prepare_test_set.py`: rotated upright, resized to a long
  side of 1024 px, re-saved as JPEG **with all EXIF removed** (no GPS in the repo).
  `data/test/manifest.csv` stores, for each photo, the label, the original file name, the
  original's capture time and camera model, and the **sha256 of the original file**, so every
  repo photo can be matched to its original.
- The test set is frozen at this commit and is used once, for the final evaluation.
  All model, threshold and hyperparameter choices are made on the web validation split.

## Training data

Public web images of cats, under licenses that allow reuse; each source and license is
listed in `data/train_sources.csv` (added after this commit). Train/validation are split by
source image, with duplicates removed and cross-checked against the test set.

## Reproducing

```
python label_tool.py --src <photo folder>            # label
python label_tool.py --src <photo folder> --apply    # copy originals into raw/<class>/
python dedupe.py --raw raw --apply                   # remove burst/near-identical duplicates
python prepare_test_set.py --raw raw --out data/test # EXIF-free repo copies + manifest
```
`raw/` (the originals) is kept locally and is not in the repository.

## Weights

Weights can be downloaded at https://drive.google.com/file/d/14gIB_5f6xV-R2xq1yjV-wbdDUZoxzXKy/view?usp=sharing.

Then run:
```
python src/demo.py data/test/playing
```
