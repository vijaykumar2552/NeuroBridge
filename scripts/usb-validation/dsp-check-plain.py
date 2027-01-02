"""Repeats the filters and spectra of the app from their definitions, with nothing but Python itself, and prints the
largest difference. For computers on which SciPy is missing or blocked; dsp-check.py does the same with SciPy.

    npx tsx scripts/usb-validation/dsp-dump.ts FILE.json
    python dsp-check-plain.py FILE.json

Filters: the analogue prototype, moved to the cutoff and turned into a digital filter by the bilinear transform.
Spectrum: the sum that defines the Fourier transform, no fast algorithm. Segments above 1024 samples are left out for time.
Also prints how late and how large an eye movement comes out of the filters.
"""
import json
import math
import sys

data = json.load(open(sys.argv[1]))
worst = 0.0


def report(name, difference, scale):
    global worst
    worst = max(worst, difference / scale)
    print(f"{name:62s} largest difference {difference:9.2e}   relative {difference / scale:8.1e}")


def bilinear(b, a, k):
    """b and a are [s², s, 1]. s = (1 - z⁻¹) / (1 + z⁻¹) / k, with k = tan(pi * cutoff / rate)."""
    def turn(p):
        s2, s1, s0 = p[0] / k**2, p[1] / k, p[2]
        return [s2 + s1 + s0, 2 * s0 - 2 * s2, s2 - s1 + s0]
    b, a = turn(b), turn(a)
    return [v / a[0] for v in b], [v / a[0] for v in a]


def butterworth(kind, hz, fs):
    top = [0, 0, 1] if kind == "low" else [1, 0, 0]
    return bilinear(top, [1, math.sqrt(2), 1], math.tan(math.pi * hz / fs))


def notch(hz, fs, width=None, q=None):
    """Zeros on the unit circle; `width` between the points at half power, or the quality of the usual formula."""
    w = 2 * math.pi * hz / fs
    beta = math.tan(math.pi * width / fs) if width else math.sin(w) / (2 * q)
    g = 1 / (1 + beta)
    return [g, -2 * g * math.cos(w), g], [1, -2 * g * math.cos(w), 2 * g - 1]


def run(sections, x, rest=True):
    for b, a in sections:
        # As if the first value had always been there.
        x1 = x2 = x[0] if rest else 0.0
        y1 = y2 = x1 * sum(b) / sum(a)
        out = []
        for v in x:
            y = b[0] * v + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2
            x2, x1, y2, y1 = x1, v, y1, y
            out.append(y)
        x = out
    return x


COSINES = {"boxcar": [1], "hann": [0.5, 0.5], "hamming": [0.54, 0.46], "blackman": [0.42, 0.5, 0.08], "blackmanharris": [0.35875, 0.48829, 0.14128, 0.01168], "flattop": [0.21557895, 0.41663158, 0.277263158, 0.083578947, 0.006947368]}


def spectrum(x, fs, size, segments, name):
    window = [sum((-1) ** j * c * math.cos(2 * math.pi * j * n / size) for j, c in enumerate(COSINES[name])) for n in range(size)]
    wave = [(math.cos(2 * math.pi * n / size), math.sin(2 * math.pi * n / size)) for n in range(size)]
    power = [0.0] * (size // 2 + 1)
    for g in range(segments):
        end = len(x) - g * (size // 2)
        part = x[end - size:end]
        # Without its straight trend.
        mid = (size - 1) / 2
        mean = sum(part) / size
        slope = sum((n - mid) * v for n, v in enumerate(part)) / sum((n - mid) ** 2 for n in range(size))
        part = [(v - mean - slope * (n - mid)) * w for (n, v), w in zip(enumerate(part), window)]
        for k in range(size // 2 + 1):
            re = sum(v * wave[k * n % size][0] for n, v in enumerate(part))
            im = sum(v * wave[k * n % size][1] for n, v in enumerate(part))
            power[k] += (re * re + im * im) / segments
    both = [1 if k in (0, size // 2) else 2 for k in range(size // 2 + 1)]
    squares = sum(w * w for w in window)
    return [p * s / fs / squares for p, s in zip(power, both)], [math.sqrt(p) * s / sum(window) for p, s in zip(power, both)]


left_out = []
for c in data["cases"]:
    fs = c["fs"]
    x = [float(v) for v in data["x"][str(fs)]]
    if c["what"] == "spectrum":
        label = f"{fs}/s {c['window']} {c['size']}, {c['segments']} segments"
        if c["size"] > 1024 or c["window"] not in COSINES:
            left_out.append(label)
            continue
        density, height = spectrum(x, fs, c["size"], c["segments"], c["window"])
        report(label + ", density", max(abs(p - q) for p, q in zip(density, c["density"])), max(density))
        report(label + ", amplitude", max(abs(p - q) for p, q in zip(height, c["amplitude"])), max(height))
        continue
    sections = []
    if c["what"] == "display":
        if c["highPassHz"]:
            sections.append(butterworth("high", c["highPassHz"], fs))
        if c["notchHz"]:
            sections.append(notch(c["notchHz"], fs, width=c["notchWidthHz"]))
        if c["band"]:
            sections.append(butterworth(c["band"]["kind"], c["band"]["hz"], fs))
        label = f"{fs}/s picture: high-pass {c['highPassHz']}, notch {c['notchHz']}, {c['band']['name'] if c['band'] else 'no band'}"
    else:
        sections = [notch(c["notchHz"], fs, q=c["notchQ"]), butterworth("low", c["lowPassHz"], fs)]
        label = f"{fs}/s recognition: notch 50, low-pass 20"
    ours = [v for k in c["coefficients"] for v in (k["b0"], k["b1"], k["b2"], 1, k["a1"], k["a2"])]
    report(label + ", coefficients", max(abs(p - q) for p, q in zip(ours, [v for b, a in sections for v in [*b, *a]])), 1)
    y = run(sections, x)
    report(label + ", output", max(abs(p - q) for p, q in zip(y, c["y"])), max(map(abs, y)))

    if c["what"] == "recognition" or len(sections) == 3:
        def turned(f):
            """Phase of the whole chain in radians."""
            total = 0.0
            for b, a in sections:
                z = complex(math.cos(2 * math.pi * f / fs), -math.sin(2 * math.pi * f / fs))
                h = (b[0] + b[1] * z + b[2] * z * z) / (a[0] + a[1] * z + a[2] * z * z)
                total += math.atan2(h.imag, h.real)
            return total
        delays = {f: round(-(turned(f + 1e-4) - turned(f - 1e-4)) / (2e-4 * 2 * math.pi) * 1000, 1) for f in (0.5, 1, 2, 5, 8)}
        pulse = [math.exp(-(((n / fs) - 1) / 0.08) ** 2) for n in range(4 * fs)]
        out = run(sections, pulse, rest=False)
        print(f"    delay in ms by frequency {delays}; a bump 130 ms wide comes {(out.index(max(out)) - fs) / fs * 1000:.0f} ms later with {max(out) * 100:.1f} % of its height")

print(f"\nLeft out: {len(left_out)} spectra ({', '.join(left_out)})" if left_out else "")
print(f"Largest relative difference of all: {worst:.1e}")
