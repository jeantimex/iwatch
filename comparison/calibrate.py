"""Rebuild the rectangular projection from the measured circles. Requires NumPy."""
import json
from pathlib import Path

import numpy as np

here = Path(__file__).resolve().parent
frames = json.loads((here / "frames.json").read_text())
slots = np.array(json.loads((here / "slots.json").read_text()))
seed = np.array(json.loads((here / "seed.json").read_text()))
coordinates, measurements = [], []
for frame in frames:
    for slot, circle in zip(slots, frame["circles"], strict=True):
        if circle:
            coordinates.append(slot + frame["pan"])
            measurements.append(circle)
x, y = np.array(coordinates).T
target = np.array(measurements) - [211, 257, 0]


def basis(values, size, odd):
    """Catmull-Rom weights, mirrored through the center and clamped at the rim."""
    position = np.minimum(abs(values), size - 1)
    i = position.astype(int)
    t = position - i
    weights = np.array([
        -t * (1 - t)**2, 2 - 5*t*t + 3*t**3, t + 4*t*t - 3*t**3, -t*t*(1 - t)
    ]).T / 2
    indices = i[:, None] + np.arange(-1, 3)
    if odd:
        weights[indices < 0] *= -1
        weights *= np.sign(values[:, None])
    return (np.eye(size)[np.minimum(abs(indices), size - 1)] * weights[:, :, None]).sum(axis=1)


def covariance(size, width, odd):
    # Nearby controls should move together. Mirror the correction across each axis.
    i = np.arange(size)
    local = np.exp(-((i[:, None] - i) / width)**2)
    mirror = np.exp(-((i[:, None] + i) / width)**2)
    return local - mirror if odd else local + mirror


def fit(channel):
    # Start with a half-slot surface so unobserved regions retain a smooth bend.
    coarse = seed[channel]
    columns, rows = 26, 15
    horizontal, vertical = channel == 0, channel == 1
    u = basis(np.arange(columns) / 5, coarse.shape[1], horizontal)
    v = basis(np.arange(rows) / 2, coarse.shape[0], vertical)
    surface = v @ coarse @ u.T

    # Fit smooth local corrections to the observed errors via kernel ridge regression.
    a = basis(x * 10, columns, horizontal)
    b = basis(y * 4, rows, vertical)
    residual = target[:, channel] - (b @ surface * a).sum(axis=1)
    left = a @ covariance(columns, 1.8, horizontal)
    top = b @ covariance(rows, 1.68, vertical)
    kernel = (left @ a.T) * (top @ b.T)
    weights = np.linalg.solve(kernel + 0.0012 * np.eye(len(kernel)), residual)
    surface += (top.T * weights) @ left
    if channel == 2:
        # Beyond the last measured column, taper to zero before the next neighbor.
        surface[:, 23:] = 0
        surface[-1] = np.minimum(surface[-1], 0)
    return surface.round(2)


def motion_anchors(surface):
    """Keep whole rows plus the rim for centers, and half rows for radii."""
    centers = [0, 4, 8, 12, 14]  # rows 0, 1, 2, 3 and the boundary at 3.5
    radius = surface["radius"][::2, :-1:5].copy()
    # Keep each intermediate size between the two neighboring sizes.
    a, b = radius[0:6:2], radius[2:8:2]
    radius[1:6:2] = np.clip(radius[1:6:2], np.minimum(a, b), np.maximum(a, b))
    # Omit the zero column of X, zero row of Y and zero radius at the rim.
    return {
        "x": surface["x"][centers, 5::5],
        "y": surface["y"][centers[1:], ::5],
        "radius": radius,
    }


output = here.parent / "src/device/rect-surface.json"
surface = {name: fit(i) for i, name in enumerate(["x", "y", "radius"])}
profiles = {"still": surface, "anchors": motion_anchors(surface)}
output.write_text(json.dumps(profiles, default=np.ndarray.tolist, separators=(",", ":")) + "\n")
