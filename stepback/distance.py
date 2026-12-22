from dataclasses import dataclass

import numpy as np

IRIS_MM = 11.7
IRIS_SD_MM = 0.46
LEFT_IRIS = (469, 471)
RIGHT_IRIS = (474, 476)


def iris_pixels(points):
    left = np.linalg.norm(points[..., LEFT_IRIS[0], :] - points[..., LEFT_IRIS[1], :], axis=-1)
    right = np.linalg.norm(points[..., RIGHT_IRIS[0], :] - points[..., RIGHT_IRIS[1], :], axis=-1)
    return left, right


@dataclass(frozen=True)
class Lens:
    a_mm: float
    b: float
    cov: np.ndarray
    pixel_noise: float
    inflate: float


def thin_lens_distance(focal_mm, focal_px, iris_px):
    magnification = iris_px / focal_px * focal_mm / IRIS_MM
    return focal_mm * (1.0 + 1.0 / magnification)


def fit_lens(focal_mm, focal_px, left, right, true_mm):
    iris = 0.5 * (left + right)
    pixel_noise = np.std((left - right) / (left + right) * 2.0) / np.sqrt(2.0) / np.sqrt(2.0)
    thin_lens = thin_lens_distance(focal_mm, focal_px, iris)
    u_rel = np.hypot(IRIS_SD_MM / IRIS_MM, pixel_noise)
    weight = 1.0 / (true_mm * u_rel) ** 2
    design = np.column_stack([np.ones_like(focal_mm), focal_mm])
    root = np.sqrt(weight)
    coef, *_ = np.linalg.lstsq(design * root[:, None], (true_mm - thin_lens) * root, rcond=None)
    chi2 = float(np.sum(weight * (true_mm - thin_lens - design @ coef) ** 2))
    nu = true_mm.size - 2
    inflate = max(1.0, np.sqrt(chi2 / nu))
    cov = np.linalg.inv(design.T @ (design * weight[:, None])) * inflate ** 2
    return Lens(float(coef[0]), float(coef[1]), cov, float(pixel_noise), float(inflate)), chi2 / nu


def scale_distance(lens, focal_mm, focal_px, left, right):
    iris = 0.5 * (left + right)
    thin_lens = thin_lens_distance(focal_mm, focal_px, iris)
    z = thin_lens + lens.a_mm + lens.b * focal_mm
    u_rel = np.hypot(IRIS_SD_MM / IRIS_MM, lens.pixel_noise) * lens.inflate
    gradient = np.array([1.0, focal_mm])
    u_offset = np.sqrt(gradient @ lens.cov @ gradient)
    u = np.hypot(thin_lens * u_rel, u_offset)
    return z, u


@dataclass(frozen=True)
class ShapeCalibration:
    intercept: float
    slope: float
    common: float


def calibrate_shape(estimates, true_w):
    design = np.column_stack([np.ones_like(estimates), estimates])
    coef, *_ = np.linalg.lstsq(design, true_w, rcond=None)
    residual = true_w - design @ coef
    common = float(np.sqrt(np.sum(residual ** 2) / (residual.size - 2)))
    return ShapeCalibration(float(coef[0]), float(coef[1]), common)


def shape_inverse_distance(calibration, raw_w, fit_sigma):
    w = calibration.intercept + calibration.slope * raw_w
    u = np.hypot(calibration.common, calibration.slope * fit_sigma)
    return w, u


def combine(w1, u1, w2, u2):
    a, b = 1.0 / u1 ** 2, 1.0 / u2 ** 2
    w = (a * w1 + b * w2) / (a + b)
    chi2 = (w1 - w2) ** 2 / (u1 ** 2 + u2 ** 2)
    u = np.sqrt(np.maximum(1.0, chi2) / (a + b))
    return w, u, chi2


def interval(w, u, rng, draws=200000, level=0.95):
    sample = w + u * rng.standard_normal(draws)
    sample = sample[sample > 0]
    z = np.sort(1000.0 / sample)
    k = int(np.ceil(level * z.size))
    widths = z[k - 1:] - z[: z.size - k + 1]
    i = int(np.argmin(widths))
    return z[i], z[i + k - 1]