export const datasets = [
  {
    id: "uodd",
    number: "01",
    name: "UODD",
    fullName: "Underwater Object Detection Dataset",
    description:
      "Underwater species-detection images with MS COCO-format object annotations.",
    source: "https://github.com/LehiChiang/Underwater-object-detection-dataset",
    knownProblems: ["Color cast", "Low contrast", "Backscatter"],
    defaultProfile: "balance",
    profiles: [
      {
        id: "balance",
        name: "Gray-world white balance + contrast stretch",
        shortName: "Color balance",
        description:
          "Balances the average RGB channel levels, then gently stretches luminance between its 2nd and 98th percentiles.",
        reason:
          "Useful when water absorbs colors unevenly and the image has a visible blue/green cast. The luminance stretch can also recover a compressed tonal range.",
        whiteBalance: true,
        stretch: true,
        gamma: 1,
        saturation: 1,
        sharpen: false,
      },
      {
        id: "contrast",
        name: "Luminance contrast stretch + gamma lift",
        shortName: "Contrast & brightness",
        description:
          "Expands the useful luminance range and applies a restrained gamma lift to darker tones.",
        reason:
          "Choose this when the uploaded image looks dim or its useful tones occupy only a narrow part of the range.",
        whiteBalance: false,
        stretch: true,
        gamma: 1.12,
        saturation: 1,
        sharpen: false,
      },
      {
        id: "detail",
        name: "Color balance + subtle detail sharpening",
        shortName: "Color & detail",
        description:
          "Applies gray-world channel balancing followed by a low-strength unsharp-style detail boost.",
        reason:
          "Use when a color cast and slightly soft edges are both visible. Sharpening is deliberately mild because it can emphasize noise.",
        whiteBalance: true,
        stretch: false,
        gamma: 1.04,
        saturation: 1,
        sharpen: true,
      },
    ],
  },
  {
    id: "ruod",
    number: "02",
    name: "RUOD",
    fullName: "Real-world Underwater Object Detection Dataset",
    description:
      "A real-world benchmark for underwater object detection, introduced to study dataset challenges and detection performance.",
    source: "https://github.com/dlut-dimt/RUOD",
    knownProblems: ["Haze", "Uneven illumination", "Low contrast"],
    defaultProfile: "visibility",
    profiles: [
      {
        id: "visibility",
        name: "Luminance stretch + gamma correction",
        shortName: "Visibility",
        description:
          "Stretches luminance percentiles and lifts darker tones with gamma correction while retaining the original chroma.",
        reason:
          "A practical first choice for a hazy-looking, low-contrast or underexposed frame. It changes tonal visibility without assuming the scene should be neutral gray.",
        whiteBalance: false,
        stretch: true,
        gamma: 1.16,
        saturation: 1,
        sharpen: false,
      },
      {
        id: "color",
        name: "Gray-world color correction + luminance stretch",
        shortName: "Color correction",
        description:
          "Balances channel averages and expands the image's luminance range.",
        reason:
          "Select when the frame has a strong color cast as well as a compressed tonal range.",
        whiteBalance: true,
        stretch: true,
        gamma: 1,
        saturation: 1,
        sharpen: false,
      },
      {
        id: "detail",
        name: "Gamma lift + subtle detail sharpening",
        shortName: "Brightness & detail",
        description:
          "Brightens midtones, then applies a low-strength sharpening pass to local edges.",
        reason:
          "Useful when the image is dark and slightly soft, but it does not remove haze or noise.",
        whiteBalance: false,
        stretch: false,
        gamma: 1.18,
        saturation: 1,
        sharpen: true,
      },
    ],
  },
  {
    id: "udd",
    number: "03",
    name: "UDD",
    fullName: "Underwater Open-sea Farm Dataset",
    description:
      "Real open-sea-farm imagery of sea cucumbers, sea urchins and scallops for underwater object detection.",
    source: "https://github.com/chongweiliu/UDD_Official",
    knownProblems: ["Color cast", "Low brightness", "Fine-detail loss"],
    defaultProfile: "balanced",
    profiles: [
      {
        id: "balanced",
        name: "White balance + gamma lift + mild sharpening",
        shortName: "Balanced enhancement",
        description:
          "Balances channel averages, gently brightens midtones and adds restrained edge sharpening.",
        reason:
          "A cautious starting profile for object-focused frames where color, visibility and small details all matter.",
        whiteBalance: true,
        stretch: false,
        gamma: 1.1,
        saturation: 1.02,
        sharpen: true,
      },
      {
        id: "color",
        name: "Gray-world white balance + saturation",
        shortName: "Color recovery",
        description:
          "Corrects channel imbalance and applies a small saturation adjustment around luminance.",
        reason:
          "Select when the dominant issue is a blue/green cast and colors appear washed out.",
        whiteBalance: true,
        stretch: false,
        gamma: 1,
        saturation: 1.12,
        sharpen: false,
      },
      {
        id: "brightness",
        name: "Luminance stretch + gamma lift",
        shortName: "Brightness & contrast",
        description:
          "Expands tonal range and lifts darker midtones without global channel balancing.",
        reason:
          "Choose for a dim or flat image where color correction is not the main need.",
        whiteBalance: false,
        stretch: true,
        gamma: 1.12,
        saturation: 1,
        sharpen: false,
      },
    ],
  },
];
