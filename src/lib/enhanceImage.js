function loadImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("The selected image could not be decoded."));
    image.src = source;
  });
}

function luminance(red, green, blue) {
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function measureSharpness(data, width, height) {
  if (width < 3 || height < 3) return 0;

  let total = 0;
  let totalSquared = 0;
  let count = 0;

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const center = (y * width + x) * 4;
      const value =
        4 * luminance(data[center], data[center + 1], data[center + 2]) -
        luminance(data[center - 4], data[center - 3], data[center - 2]) -
        luminance(data[center + 4], data[center + 5], data[center + 6]) -
        luminance(data[center - width * 4], data[center - width * 4 + 1], data[center - width * 4 + 2]) -
        luminance(data[center + width * 4], data[center + width * 4 + 1], data[center + width * 4 + 2]);

      total += value;
      totalSquared += value * value;
      count += 1;
    }
  }

  const mean = total / count;
  return Math.max(0, totalSquared / count - mean * mean);
}

function measure(data, width, height) {
  let totalLuminance = 0;
  let totalSquaredLuminance = 0;
  let totalSaturation = 0;
  const pixelCount = data.length / 4;

  for (let index = 0; index < data.length; index += 4) {
    const value = luminance(data[index], data[index + 1], data[index + 2]);
    totalLuminance += value;
    totalSquaredLuminance += value * value;
    totalSaturation +=
      Math.max(data[index], data[index + 1], data[index + 2]) -
      Math.min(data[index], data[index + 1], data[index + 2]);
  }

  const average = totalLuminance / pixelCount;
  return {
    brightness: average / 255,
    contrast: Math.sqrt(
      Math.max(0, totalSquaredLuminance / pixelCount - average * average),
    ) / 255,
    saturation: totalSaturation / pixelCount / 255,
    sharpness: measureSharpness(data, width, height),
  };
}

function grayWorld(data) {
  const sums = [0, 0, 0];
  const count = data.length / 4;

  for (let index = 0; index < data.length; index += 4) {
    sums[0] += data[index];
    sums[1] += data[index + 1];
    sums[2] += data[index + 2];
  }

  const means = sums.map((sum) => sum / count);
  const target = (means[0] + means[1] + means[2]) / 3;
  const gains = means.map((mean) =>
    mean > 0 ? Math.max(0.78, Math.min(1.28, target / mean)) : 1,
  );

  for (let index = 0; index < data.length; index += 4) {
    data[index] = Math.min(255, data[index] * gains[0]);
    data[index + 1] = Math.min(255, data[index + 1] * gains[1]);
    data[index + 2] = Math.min(255, data[index + 2] * gains[2]);
  }
}

function percentile(histogram, pixelCount, percentile) {
  const target = Math.floor(pixelCount * percentile);
  let cumulative = 0;

  for (let value = 0; value < histogram.length; value += 1) {
    cumulative += histogram[value];
    if (cumulative > target) return value;
  }

  return histogram.length - 1;
}

function stretchLuminance(data) {
  const histogram = new Uint32Array(256);
  const pixelCount = data.length / 4;

  for (let index = 0; index < data.length; index += 4) {
    histogram[Math.round(luminance(data[index], data[index + 1], data[index + 2]))] += 1;
  }

  const low = percentile(histogram, pixelCount, 0.02);
  const high = percentile(histogram, pixelCount, 0.98);
  if (high <= low) return;

  const scale = 255 / (high - low);
  for (let index = 0; index < data.length; index += 4) {
    const oldLuminance = luminance(data[index], data[index + 1], data[index + 2]);
    const newLuminance = Math.max(0, Math.min(255, (oldLuminance - low) * scale));
    const ratio = oldLuminance > 0 ? newLuminance / oldLuminance : 0;
    data[index] = Math.min(255, data[index] * ratio);
    data[index + 1] = Math.min(255, data[index + 1] * ratio);
    data[index + 2] = Math.min(255, data[index + 2] * ratio);
  }
}

function adjustGammaAndSaturation(data, gamma, saturation) {
  const gammaLut = new Uint8Array(256);
  for (let value = 0; value < 256; value += 1) {
    gammaLut[value] = Math.round(255 * (value / 255) ** (1 / gamma));
  }

  for (let index = 0; index < data.length; index += 4) {
    const red = gammaLut[Math.round(data[index])];
    const green = gammaLut[Math.round(data[index + 1])];
    const blue = gammaLut[Math.round(data[index + 2])];
    const gray = luminance(red, green, blue);
    data[index] = Math.max(0, Math.min(255, gray + (red - gray) * saturation));
    data[index + 1] = Math.max(0, Math.min(255, gray + (green - gray) * saturation));
    data[index + 2] = Math.max(0, Math.min(255, gray + (blue - gray) * saturation));
  }
}

function sharpen(data, width, height) {
  const original = new Uint8ClampedArray(data);
  const strength = 0.18;

  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const center = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel += 1) {
        const average =
          (original[center - 4 + channel] +
            original[center + 4 + channel] +
            original[center - width * 4 + channel] +
            original[center + width * 4 + channel]) /
          4;
        data[center + channel] = Math.max(
          0,
          Math.min(255, original[center + channel] + strength * (original[center + channel] - average)),
        );
      }
    }
  }
}

async function loadCanvasImageData(source) {
  const image = await loadImage(source);
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;

  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("This browser does not support image processing on canvas.");

  context.drawImage(image, 0, 0);
  return {
    canvas,
    context,
    imageData: context.getImageData(0, 0, canvas.width, canvas.height),
  };
}

export async function measureImage(source) {
  const { canvas, imageData } = await loadCanvasImageData(source);
  return {
    metrics: measure(imageData.data, canvas.width, canvas.height),
    width: canvas.width,
    height: canvas.height,
  };
}

export async function enhanceImage(source, profile) {
  const { canvas, context, imageData } = await loadCanvasImageData(source);
  const originalMetrics = measure(imageData.data, canvas.width, canvas.height);

  if (profile.whiteBalance) grayWorld(imageData.data);
  if (profile.stretch) stretchLuminance(imageData.data);
  if (profile.gamma !== 1 || profile.saturation !== 1) {
    adjustGammaAndSaturation(imageData.data, profile.gamma, profile.saturation);
  }
  if (profile.sharpen) sharpen(imageData.data, canvas.width, canvas.height);

  context.putImageData(imageData, 0, 0);
  return {
    src: canvas.toDataURL("image/jpeg", 0.94),
    originalMetrics,
    enhancedMetrics: measure(imageData.data, canvas.width, canvas.height),
    width: canvas.width,
    height: canvas.height,
  };
}
