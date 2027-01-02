"""Repeats the filters and spectra of the app with SciPy and prints the largest difference.

    python dsp-check.py FILE.json        needs numpy and scipy; NeuroBridge itself does not
"""
import json
import sys
import numpy as np
from scipy import signal

data = json.load(open(sys.argv[1]))
worst = 0.0


def report(name, difference, scale):
    global worst
    relative = difference / scale
    worst = max(worst, relative)
    print(f"{name:58s} largest difference {difference:9.2e}   relative {relative:8.1e}")


def run(sections, x):
    """Every section starts as if the first value had always been there."""
    y = np.asarray(x, float)
    for b, a in sections:
        y, _ = signal.lfilter(b, a, y, zi=signal.lfilter_zi(b, a) * y[0])
    return y


for c in data["cases"]:
    fs = c["fs"]
    x = np.asarray(data["x"][str(fs)], float)
    if c["what"] == "spectrum":
        size, segments = c["size"], c["segments"]
        used = x[len(x) - size - (segments - 1) * (size // 2):]
        f, p = signal.welch(used, fs, window=signal.get_window(c["window"], size, fftbins=True), nperseg=size, noverlap=size // 2, detrend="linear", scaling="density")
        _, q = signal.welch(used, fs, window=signal.get_window(c["window"], size, fftbins=True), nperseg=size, noverlap=size // 2, detrend="linear", scaling="spectrum")
        # The first and last line have one side only.
        height = np.sqrt(q * np.where((f == 0) | (f == fs / 2), 1, 2))
        report(f"{fs}/s {c['window']} {size}, {segments} segments, density", np.max(np.abs(p - c["density"])), np.max(p))
        report(f"{fs}/s {c['window']} {size}, amplitude", np.max(np.abs(height - c["amplitude"])), np.max(height))
        df = fs / size
        for band in c["bands"]:
            low, high = np.maximum(f - df / 2, band["low"]), np.minimum(f + df / 2, band["high"])
            report(f"{fs}/s {c['window']} {size}, power {band['low']}-{band['high']} Hz", abs(np.sum(p * np.clip(high - low, 0, None)) - band["power"]), np.sum(p) * df)
        continue
    sections = []
    if c["what"] == "display":
        if c["highPassHz"]:
            sections.append(signal.butter(2, c["highPassHz"], "high", fs=fs))
        if c["notchHz"]:
            sections.append(signal.iirnotch(c["notchHz"], c["notchHz"] / c["notchWidthHz"], fs=fs))
        if c["band"]:
            sections.append(signal.butter(2, c["band"]["hz"], c["band"]["kind"], fs=fs))
        name = f"{fs}/s picture: high-pass {c['highPassHz']}, notch {c['notchHz']}, {c['band']['name'] if c['band'] else 'no band'}"
    else:
        w = 2 * np.pi * c["notchHz"] / fs
        alpha = np.sin(w) / (2 * c["notchQ"])  # the usual formula with a quality instead of a width
        b, a = np.array([1, -2 * np.cos(w), 1]), np.array([1 + alpha, -2 * np.cos(w), 1 - alpha])
        sections = [(b / a[0], a / a[0]), signal.butter(2, c["lowPassHz"], "low", fs=fs)]
        name = f"{fs}/s recognition: notch 50, low-pass 20"
    ours = np.array([[k["b0"], k["b1"], k["b2"], 1, k["a1"], k["a2"]] for k in c["coefficients"]])
    report(name + ", coefficients", np.max(np.abs(ours - np.array([[*b, *a] for b, a in sections]))), 1)
    y = run(sections, x)
    report(name + ", output", np.max(np.abs(y - c["y"])), np.max(np.abs(y)))
print(f"\nLargest relative difference of all: {worst:.1e}")
