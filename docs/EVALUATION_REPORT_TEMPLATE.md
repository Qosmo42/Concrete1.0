# Evaluation Report Template (CareGesture)

> Replace placeholders **only** with metrics computed from real consented participant data. Do **not** substitute synthetic smoke-test numbers.

## 1. Dataset Summary
- Participants: `[N]` (pseudonymous codes `P01..PN`)
- Sessions: `[M]`
- Total valid frames: `[K]` (after dropping missing/degenerate rows)
- Handedness split: Left `[%]` / Right `[%]`
- Split method: `[participant_id GroupShuffleSplit + GroupKFold / session_id fallback]`

## 2. Feature-Set Comparison (Same Grouped Split)
| Feature Set | Dims | Best Classifier | Macro-F1 | False-Alert Rate | Missed-Request Rate | Latency (ms) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| FS-A (x,y,z) | 63 | `[Model]` | `[—]` | `[—]` | `[—]` | `[—]` |
| FS-B (x,y) | 42 | `[Model]` | `[—]` | `[—]` | `[—]` | `[—]` |
| FS-C (FS-A + geom) | 77 | `[Model]` | `[—]` | `[—]` | `[—]` | `[—]` |

## 3. Classifier Comparison (Primary Feature Set)
| Model | Accuracy | Macro-F1 | GroupKFold F1 | False Alerts | Missed Rate | Wrong Req | Rejected | Size (KB) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| Dummy Majority Baseline | `[—]` | `[—]` | N/A | `[—]` | `[—]` | `[—]` | `0` | `[—]` |
| KNN (`k=5`) | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` |
| RBF SVM (`C=1.5`) | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` |
| Random Forest | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` | `[—]` |

## 4. Request-Level Live Trial Results
- Total trials: `[—]`
- Correct requests: `[—]`
- Missed requests: `[—]`
- False alerts per minute: `[—]`
- Wrong requests: `[—]`
- Duplicate requests: `[—]`
- Mean time from gesture hold start to displayed request (ms): `[—]`

## 5. Limitations
- Small non-clinical participant pool; not validated for medical or emergency use.
- Sensitive to severe occlusion and very low lighting.
