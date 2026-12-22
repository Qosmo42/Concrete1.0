# BlueDepth — Underwater Image Enhancement

A React application for inspecting underwater images from UODD, RUOD and UDD. It applies browser-side image enhancement, presents original/enhanced comparisons, reports simple image measurements, and downloads the enhanced image. 

## Run locally

```powershell
npm install
npm run dev
```

Open the local URL printed by Vite. To create a production build, run `npm run build`.

## Use the application

1. Select UODD, RUOD or UDD.
2. Select **Add images** and choose one or more image files from that dataset.
3. Use the image selector to choose a frame.
4. Choose an enhancement profile in **Technique notes**.
5. Compare using the draggable before/after slider or side-by-side view, zoom into details, and toggle the enhanced result. Download the enhanced image when ready.

The image processor works at the uploaded image's native dimensions. Very large images may take longer because processing happens on the device.

## Datasets and analysis

The dataset cards refer to the projects linked in the assignment:

| Dataset | Description | Relevant visual concerns to inspect |
| --- | --- | --- |
| UODD — Underwater Object Detection Dataset | Underwater species-detection images with MS COCO-format object annotations. | Color cast, compressed contrast, backscatter and object visibility. |
| RUOD — Real-world Underwater Object Detection Dataset | Real-world benchmark for underwater object detection and associated dataset challenges. | Haze/veiling light, uneven illumination, low contrast and color attenuation. |
| UDD — Underwater Open-sea Farm Dataset | Open-sea-farm object dataset with 2,227 images across sea cucumber, sea urchin and scallop classes. | Color cast, dim regions, and the visibility of small organism details. |

These are inspection prompts, not claims that every image in a dataset has each problem. Review the selected images and report the problems actually visible before deciding which profile is appropriate.

The image library displays the selected dataset's concerns as prompts while you inspect a frame. The app does not automatically classify image defects; confirm observations visually before recording them in the report.

## Bundled sample images

`public/data/manifest.json` registers four UODD and four UDD original/enhanced sample pairs, their source links, profiles, and visual observations. The RUOD manifest list is currently empty because its GitHub repository points to a separate large archive rather than individual image files. Add authorized originals and generated enhanced counterparts under `public/images/<dataset>/`, then register each pair in the manifest.

### Enhancement profiles

The profiles are intentionally conventional and interpretable:

- **Gray-world white balance** estimates a neutral average by bringing mean RGB channel values closer together. It can reduce a color cast, but may be inappropriate for naturally monochromatic scenes.
- **Luminance percentile stretch** maps the 2nd–98th percentile range to a wider display range to improve contrast while limiting the influence of extreme values.
- **Gamma correction** with gamma above 1 lifts darker tones; it can wash out highlights if overused.
- **Mild sharpening** accentuates local edges. It cannot restore information that was not captured and may emphasize noise or create halos.
- Saturation adjustment is kept small and should be checked for realistic colors.

The technique selector offers different combinations for each dataset as starting points. Choose the combination based on the actual image, and record the before/after observations. For each processed image, the app reports measured changes in mean luminance (brightness), luminance standard deviation (contrast), mean channel range (color spread), and Laplacian variance (an edge-activity/sharpness proxy). None of these statistics is a perceptual-quality score; edge activity can also rise with noise. Visual visibility and color realism still need human review.

## Processing and source layout

- `src/lib/enhanceImage.js` contains the enhancement algorithms and image statistics.
- `src/data/datasets.js` contains dataset information, explanations and profiles.
- `src/components/` contains the dataset picker, image selector, comparison and technique notes.
- `src/App.jsx` connects uploads, profile changes and image processing.

## Report and demonstration checklist

Use the accompanying `REPORT.md` as the report draft. It now includes measured UODD and UDD sample outcomes. RUOD still needs sample pairs, and final application screenshots should be captured after that dataset is added.

## References

- [UODD repository](https://github.com/LehiChiang/Underwater-object-detection-dataset)
- [RUOD repository](https://github.com/dlut-dimt/RUOD)
- [UDD Official repository and dataset description](https://github.com/chongweiliu/UDD_Official)
