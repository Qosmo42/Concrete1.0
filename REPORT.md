# Underwater Image Enhancement & Web-Based Visualization

## 1. Introduction

Underwater light is attenuated and scattered as it travels through water. The resulting images can show color casts, reduced contrast, haze, uneven illumination, noise and loss of fine detail. This project provides an interactive React application for examining images from UODD, RUOD and UDD, choosing an enhancement profile, and comparing the input with its processed output.

The implemented methods are image enhancement: they modify appearance to improve visibility. They do not estimate the original scene radiance or reconstruct details that were never recorded, so they should not be described as physical restoration.

## 2. Dataset descriptions

- **UODD:** The public repository describes an underwater object-detection dataset with MS COCO-format annotations.
- **RUOD (Real-world Underwater Object Detection Dataset):** The project repository links to the RUOD dataset and cites *Rethinking general underwater object detection: Datasets, challenges, and solutions*.
- **UDD:** The UDD Official project describes 2,227 real open-sea-farm images in three categories: sea cucumber, sea urchin and scallop. Its README also describes separate augmented and pre-training datasets.

Dataset images are distributed from their respective project links, rather than included in this source project. Load the images you use in the application and cite the source/version in the final submission.

## 3. Image problems to identify

Underwater datasets may contain color-channel attenuation, haze/backscatter, low local contrast, dim or uneven lighting, noise and soft details. These are inspection criteria, not verified conclusions for every image. For each selected image, note which issues are actually present and avoid generalizing a single example to an entire dataset.

| Dataset | Issues to inspect | How to verify on selected images |
| --- | --- | --- |
| UODD | Blue/green cast, compressed contrast, backscatter and object visibility | Compare neutral regions and object/background separation in representative frames. |
| RUOD | Veiling haze, uneven lighting, low contrast and color attenuation | Inspect distant regions, shadow visibility and color-channel balance. |
| UDD | Color cast, dim regions and visibility of small organisms/details | Inspect organism/background separation, edges and bright/dark regions. |

## 4. Selected techniques and rationale

The application provides dataset-specific starting profiles and lets the user choose a different profile for each selected dataset.

| Dataset | Starting profile | Rationale and limitations |
| --- | --- | --- |
| UODD | Gray-world white balance + luminance contrast stretch | Balances mean channel levels when a cast is visible and expands a narrow luminance range. Gray-world assumes the scene average should be neutral; it can create a wrong color shift in scenes dominated by one genuine color. |
| RUOD | Luminance percentile stretch + gamma lift | Expands the useful tonal range and brightens darker midtones without forcing channel neutrality. Global tone adjustment does not remove physical haze or backscatter. |
| UDD | White balance + gamma lift + mild sharpening | A cautious combined treatment for color imbalance, dark midtones and slightly soft object edges. Sharpening may emphasize noise and cannot restore missing detail. |

Other profiles are available in the app for cases where the image's observed problems differ from these initial assumptions. The final choice should be justified from the images, not merely from the dataset name.

## 5. Processing method

All processing is implemented in `src/lib/enhanceImage.js` and runs in the browser:

1. Decode the uploaded image into a canvas at its original dimensions.
2. Apply optional gray-world channel balancing.
3. Apply an optional 2nd-to-98th percentile luminance stretch.
4. Apply optional gamma and saturation adjustments.
5. Apply optional low-strength, four-neighbor edge sharpening.
6. Display and offer the processed image as a JPEG download.

The application computes before/after average luminance, luminance standard deviation, average channel range and Laplacian variance as an edge-activity/sharpness proxy. These measurements help describe pixel changes but do not establish that an image is perceptually better; edge activity can also rise with noise.

## 6. Original vs. enhanced results

The following UODD and UDD results come from the bundled sample pairs and the app's live image measurements. The visual notes are image-specific; metric changes are descriptive and do not by themselves establish improved perceptual quality. RUOD sample pairs have not yet been added.

| Dataset / image filename | Visible original problems | Profile applied | Observed improvement or regression | Metrics (before → after) |
| --- | --- | --- | --- | --- |
| UODD / 000000.jpg | Strong green cast and low global contrast. | Gray-world white balance + contrast stretch | Animal/seabed separation is clearer; green remains and bright areas are more pronounced. | Brightness 62→80%; contrast 9→19%; color spread 46→32%; sharpness proxy 22→114. |
| UODD / 000020.jpg | Green cast, haze, low contrast. | Gray-world white balance + contrast stretch | Sea cucumbers and shadows separate more clearly; dark regions and highlights look harsher. | Brightness 62→65%; contrast 6→26%; color spread 46→26%; sharpness proxy 16→337. |
| UODD / 000980.jpg | Green haze and softened shell/urchin boundaries. | Gray-world white balance + contrast stretch | Shell and urchin separation increases; shells are brighter and the green cast persists. | Brightness 60→58%; contrast 12→25%; color spread 44→22%; sharpness proxy 22→109. |
| UODD / 001180.jpg | Green cast and subdued contrast. | Gray-world white balance + contrast stretch | Boundaries among urchins, shells, and sea cucumbers are easier to distinguish; green and stronger bright areas remain. | Brightness 56→56%; contrast 17→30%; color spread 42→23%; sharpness proxy 69→236. |
| UDD / 2045.jpg (sea cucumber) | Green cast, dim areas, and haze. | White balance + gamma lift + mild sharpening | Cast is reduced and nearby organism edges are easier to distinguish; deep shadows and haze remain. | Brightness 35→34%; contrast 13→11%; color spread 21→7%; sharpness proxy 24→27. |
| UDD / 2034.jpg (sea urchin) | Green-cyan cast, dimness, and low object/background separation. | White balance + gamma lift + mild sharpening | Cast is less dominant, but the result remains hazy and shadow detail is limited. | Brightness 37→35%; contrast 12→10%; color spread 23→8%; sharpness proxy 28→32. |
| UDD / 2030.jpg (scallop) | Strong green veil and poor visibility of small shells. | White balance + gamma lift + mild sharpening | Cast is slightly moderated, but visibility remains poor and missing detail is not recovered. | Brightness 47→43%; contrast 5→4%; color spread 37→19%; sharpness proxy 11→12. |
| UDD / 2102.jpg (sea cucumber) | Green cast, uneven illumination, and soft small-object boundaries. | White balance + gamma lift + mild sharpening | Cast is reduced and some edges gain definition; haze and low contrast remain. | Brightness 46→42%; contrast 10→9%; color spread 31→13%; sharpness proxy 37→41. |
| RUOD / _pending sample_ | _inspect actual image_ | _choose profile_ | _record visual result_ | _record app measurements_ |

## 7. React application screenshots

Capture screenshots of the running app with a sample selected from each dataset. Include the comparison slider and technique rationale in at least one. UODD and UDD samples are bundled; RUOD samples and final submission screenshots remain pending.

## 8. Results and observations

Complete after testing representative images:

- Which profile improved visibility most consistently?
- Did any profile cause color shifts, clipped highlights, stronger noise or edge halos?
- Compare the image measurements with visual inspection; explain when they disagree.
- Identify which dataset/image benefited most and provide a reason based on its visible conditions.

## 9. Conclusion

This project provides an interactive, local-first React tool to compare understandable enhancement operations. The tool supports image-by-image inspection and makes technique assumptions visible. Final conclusions about dataset-wide image problems or the best-performing technique require testing representative images from the actual dataset distributions; the application does not claim those results in advance.

## Viva / demonstration notes

1. **What problems were present?** Point to the selected original images and describe visible color cast, contrast, haze, illumination, noise or detail issues.
2. **Why select this technique?** Relate the chosen profile to the observed problem and explain assumptions such as gray-world neutrality.
3. **How did it improve the image?** Compare the same frame and refer to visual changes and the displayed measurements; also state any tradeoffs.
4. **Enhancement vs. restoration?** Enhancement improves perceived visibility; restoration estimates an underlying scene or degradation process and may need a physical/statistical model.
5. **How are processed images integrated?** The React app loads selected local files and passes pixel data through the browser canvas processor; the result is rendered and downloadable.
6. **How can users compare results?** The app supports a draggable before/after reveal and a side-by-side view, plus technique selection.
7. **Which technique was best?** Answer from your actual comparisons; there is no universally best profile for every underwater scene.
