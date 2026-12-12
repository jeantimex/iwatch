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


def motion_grid(surface):
    """Keep all snap destinations and smooth the rows halfway between them."""
    # The fine grid has 4 samples per row and 10 per column.
    grid = {name: field[::2, ::5].copy() for name, field in surface.items()}
    x, y, radius = grid["x"], grid["y"], grid["radius"]
    for j in range(1, len(y) - 1, 2):
        above, below = j - 1, j + 1
        # Bend inward and keep each radius between the two neighboring sizes.
        x[j] = np.minimum(x[above], (x[above] + x[below]) / 2)
        a, b = radius[above], radius[below]
        radius[j] = np.clip(radius[j], np.minimum(a, b), np.maximum(a, b))

        # Catmull-Rom at t = 1/2 has weights (-1, 9, 9, -1) / 16.
        before = y[j - 3] if j >= 3 else -y[below]
        after = y[j + 3] if j + 3 < len(y) else y[below]
        y[j] = (9 * (y[above] + y[below]) - before - after) / 16
    return grid


output = here.parent / "src/device/rect-surface.json"
surface = {name: fit(i) for i, name in enumerate(["x", "y", "radius"])}
profiles = {"still": surface, "motion": motion_grid(surface)}
output.write_text(json.dumps(profiles, default=np.ndarray.tolist, separators=(",", ":")) + "\n")
