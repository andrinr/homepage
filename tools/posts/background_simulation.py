"""Figures of the post "Rendering dark matter in the browser", measured from the run the page shows.

    tools/sim/.venv/bin/python tools/posts/background_simulation.py

Reads tools/sim/out/v-cut2-post, the run of the page's default export cut2-256 saved at four scale factors (disp.npy: displacement of every particle from its lattice site, in cells, at the
saved scale factors) and writes into posts/rendering-dark-matter-in-the-browser/, and prints the numbers that the text and the table of the post quote:
  figures.json           the plots, in the form <line-plot> reads (shared/plot.js)
  early.jpg, today.jpg   column density of a slab through the box centre at the first and last scale factor
  card.jpg               the picture on the card of the post, 16:10
  sharp.jpg, smooth.jpg  a quarter of that slab at the last scale factor, from the run without the smoothing of the
                         initial density (tools/sim/out/fit, same random numbers) and from the page's run
The three pictures of the renderer (render-*.jpg) are frames of the page itself, see the end of post.js.

Lengths are in Mpc/h, wavenumbers in h/Mpc, power in (Mpc/h)^3.
"""
import json
import pathlib

import jax.numpy as jnp
import jax_cosmo as jc
import numpy as np
from jaxpm.pm import growth_factor
from PIL import Image

SITE = pathlib.Path(__file__).parents[2]
RUN = SITE / "tools/sim/out/v-cut2-post"
PLAIN = SITE / "tools/sim/out/fit"                    # the same seed and box without --cut
OUT = SITE / "posts/rendering-dark-matter-in-the-browser"

SMOOTH = 2.0             # Gaussian smoothing of the density for its distribution, Mpc/h
K_GROWTH = 0.1           # modes below this wavenumber measure the growth
SLAB = 8.0               # thickness of the slab in the pictures, around the box centre
PX = 5                   # pixels per Mpc/h in the pictures
BLUR = 0.35              # smoothing of the pictures, Mpc/h
FINE = 4                 # tracers per particle and axis in the pictures


def deposit(pos, shape):
    """Cloud-in-cell deposit of unit masses at pos (in cells of the mesh `shape`, periodic)."""
    i0 = np.floor(pos).astype(np.int64)
    f = (pos - i0).astype(np.float32)
    nx, ny, nz = shape
    rho = np.zeros(nx * ny * nz)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                idx = ((i0[:, 0] + dx) % nx) * (ny * nz) + ((i0[:, 1] + dy) % ny) * nz + (i0[:, 2] + dz) % nz
                rho += np.bincount(idx, weights=w, minlength=rho.size)
    return rho.reshape(shape)


def wavenumbers(shape, spacing):
    k = [2 * np.pi * np.fft.fftfreq(shape[0], spacing), 2 * np.pi * np.fft.fftfreq(shape[1], spacing), 2 * np.pi * np.fft.rfftfreq(shape[2], spacing)]
    return k[0][:, None, None], k[1][None, :, None], k[2][None, None, :]


def power(delta, spacing):
    """|delta_k|^2 V / N^2 per mode of the real FFT, with the cloud-in-cell window divided out, and the weight
    of each mode (2 where the real FFT stores one of a conjugate pair)."""
    kx, ky, kz = wavenumbers(delta.shape, spacing)
    window = (np.sinc(kx * spacing / (2 * np.pi)) * np.sinc(ky * spacing / (2 * np.pi)) * np.sinc(kz * spacing / (2 * np.pi))) ** 2
    p = np.abs(np.fft.rfftn(delta)) ** 2 * spacing ** 3 / delta.size / window ** 2
    weight = np.full(p.shape, 2.0)
    weight[:, :, 0] = 1.0
    if delta.shape[2] % 2 == 0:
        weight[:, :, -1] = 1.0
    return np.sqrt(kx ** 2 + ky ** 2 + kz ** 2), p, weight


def smooth(rho, sigma):
    kx, ky, kz = wavenumbers(rho.shape, 1.0)
    return np.fft.irfftn(np.fft.rfftn(rho) * np.exp(-0.5 * (kx ** 2 + ky ** 2 + kz ** 2) * sigma ** 2), s=rho.shape, axes=(0, 1, 2))


# The colours of the field (field.js), ground to white.
RAMP = np.array([[0.098, 0.098, 0.071], [0.035, 0.188, 0.239], [0.012, 0.231, 0.322], [0.502, 0.173, 0.180], [0.718, 0.145, 0.110],
                 [0.922, 0.357, 0.149], [0.984, 0.722, 0.369], [0.980, 0.847, 0.576], [0.949, 0.949, 0.949]])
STOPS = np.array([0.0, 0.16, 0.36, 0.52, 0.62, 0.72, 0.82, 0.91, 1.0])


def tracers(d):
    """Positions of FINE^3 tracers per particle, one offset of their grid at a time: the displacement field d
    (nx, ny, nz, 3) interpolated between the lattice sites, as the page does it. With the particles alone the
    voids show the lattice they started on."""
    site = np.stack(np.meshgrid(*[np.arange(s, dtype=np.float32) for s in d.shape[:3]], indexing="ij"), -1)
    next_to = {c: np.roll(d, [-x for x in c], axis=(0, 1, 2)) for c in np.ndindex(2, 2, 2)}
    for o in np.ndindex(FINE, FINE, FINE):
        f = (np.array(o, dtype=np.float32) + 0.5) / FINE
        psi = sum(np.float32(np.prod([f[x] if c[x] else 1 - f[x] for x in range(3)])) * n for c, n in next_to.items())
        yield (site + f + psi).reshape(-1, 3)


def picture(d, px=PX):
    """Column density of the slab around the box centre along z, log scale, in the colours of the field. x runs
    to the right and y up. px: pixels per Mpc/h."""
    nx, ny, nz = d.shape[:3]
    w, h = nx * px, ny * px
    img = np.zeros(w * h)
    for pos in tracers(d):
        p = pos[np.abs(pos[:, 2] % nz - nz / 2) < SLAB / 2]
        u, v = (p[:, 0] % nx) * px, (p[:, 1] % ny) * px
        i, j = np.floor(u).astype(np.int64), np.floor(v).astype(np.int64)
        fu, fv = u - i, v - j
        for du in (0, 1):
            for dv in (0, 1):
                img += np.bincount(((i + du) % w) * h + (j + dv) % h, weights=(fu if du else 1 - fu) * (fv if dv else 1 - fv), minlength=w * h)
    img = img.reshape(w, h)
    k = [2 * np.pi * np.fft.fftfreq(w)[:, None], 2 * np.pi * np.fft.rfftfreq(h)[None, :]]
    img = np.fft.irfft2(np.fft.rfft2(img) * np.exp(-0.5 * (k[0] ** 2 + k[1] ** 2) * (BLUR * px) ** 2), s=(w, h))
    tone = np.clip(np.log2(1 + np.maximum(img, 0) / img.mean() * 0.9) / 6.2, 0, 1)
    rgb = np.stack([np.interp(tone, STOPS, RAMP[:, c]) for c in range(3)], -1)
    return Image.fromarray((rgb.transpose(1, 0, 2)[::-1] * 255).astype(np.uint8))


meta = json.loads((RUN / "meta.json").read_text())
disp = np.load(RUN / "disp.npy", mmap_mode="r")
shape, spacing = tuple(meta["shape"]), meta["spacing"]
assert spacing == 1.0, "the mesh of the measurement is the particle lattice: one cell is 1 Mpc/h"
lattice = np.stack(np.meshgrid(*[np.arange(s, dtype=np.float32) for s in shape], indexing="ij"), -1).reshape(-1, 3)

cosmo = jc.Planck15()
edges = np.logspace(np.log10(0.045), np.log10(1.6), 17)
OUT.mkdir(parents=True, exist_ok=True)

rows, spectra, pdfs, low = [], [], [], []
centres = np.linspace(-1.3, 1.7, 76)
half = (centres[1] - centres[0]) / 2
for i, a in enumerate(meta["a"]):
    d = np.asarray(disp[i]).reshape(-1, 3)
    pos = lattice + d
    rho = deposit(pos, shape)
    rho /= rho.mean()

    k, p, weight = power(rho - 1, spacing)
    which = np.digitize(k.ravel(), edges)
    count = np.bincount(which, weights=weight.ravel(), minlength=edges.size + 1)[1:-1]
    kb = np.bincount(which, weights=(weight * k).ravel(), minlength=edges.size + 1)[1:-1] / count
    pb = np.bincount(which, weights=(weight * p).ravel(), minlength=edges.size + 1)[1:-1] / count
    spectra.append((kb, pb, count))
    big = (k > 0) & (k < K_GROWTH)
    low.append(float((weight * p)[big].sum()))

    s = smooth(rho, SMOOTH / spacing)
    assert s.min() > 0
    lg = np.log10(s)
    hist, _ = np.histogram(lg, bins=np.append(centres - half, centres[-1] + half))
    pdfs.append(hist / hist.sum() / (2 * half))
    rows.append({
        "a": a,
        "rms": float(np.sqrt((d.astype(np.float64) ** 2).sum(-1).mean()) * spacing),
        "below": float((s < 1).mean()),
        "dense": float(s[s > 5].sum() / s.sum()),
        "peak": float(s.max()),
    })
    print(f"a={a:.2f}  rms displacement {rows[-1]['rms']:.2f}  volume below the mean {rows[-1]['below']:.3f}  mass above 5x {rows[-1]['dense']:.3f}  "
          f"densest {rows[-1]['peak']:.1f}  log10 range {lg.min():.2f} .. {lg.max():.2f}")
    if a in (meta["a"][0], meta["a"][-1]):
        img = picture(np.asarray(disp[i]))
        img.save(OUT / ("early.jpg" if a == meta["a"][0] else "today.jpg"), quality=88, progressive=True)
        if a == meta["a"][-1]:
            w, h = img.size
            img.crop(((w - h * 16 // 10) // 2, 0, (w + h * 16 // 10) // 2, h)).save(OUT / "card.jpg", quality=88, progressive=True)

# What the smoothing of the initial density does: the same quarter of the slab with and without it.
plain = json.loads((PLAIN / "meta.json").read_text())
assert plain["seed"] == meta["seed"] and plain["shape"] == meta["shape"] and plain.get("cut", 0) == 0 and plain["a"][-1] == 1
free, last = np.asarray(np.load(PLAIN / "disp.npy", mmap_mode="r")[-1]), np.asarray(disp[-1])
print(f"displacements at a = 1 with and without the smoothing: correlation {np.corrcoef(free.ravel(), last.ravel())[0, 1]:.3f}")
for file, d in (("sharp.jpg", free), ("smooth.jpg", last)):
    img = picture(d, 2 * PX)
    w, h = img.size
    img.crop((w // 4, h // 4, 3 * w // 4, 3 * h // 4)).save(OUT / file, quality=88, progressive=True)

# What the page adds to the run: rounding to int8, and straight lines in D between its two saved states.
state = {a: np.asarray(disp[i], dtype=np.float32) for i, a in enumerate(meta["a"])}
rms = lambda e: float(np.sqrt((e.astype(np.float64) ** 2).sum(-1).mean()) * spacing)
for a in (0.5, 1.0):
    top = float(np.abs(state[a]).max())
    print(f"int8 at a = {a}: step {top / 127 * spacing:.3f} Mpc/h, rms error {rms(np.rint(state[a] / top * 127) / 127 * top - state[a]):.3f} Mpc/h")
gr = dict(zip(meta["a"], meta["growth"]))
t = (gr[0.75] - gr[0.5]) / (gr[1.0] - gr[0.5])
miss = state[0.5] + t * (state[1.0] - state[0.5]) - state[0.75]
away = np.sqrt((miss ** 2).sum(-1)) * spacing
print(f"between the states, at a = 0.75: rms error {rms(miss):.2f}, median {np.median(away):.3f}, 99% below {np.quantile(away, 0.99):.1f} Mpc/h; rms path from a = 0.5 to 1 {rms(state[1.0] - state[0.5]):.1f} Mpc/h")
here = deposit(lattice + state[0.75].reshape(-1, 3), shape)
here = smooth(here / here.mean(), 1.0).ravel()                         # density of the cell a particle is in, smoothed over 1 Mpc/h
cell = np.floor(lattice + state[0.75].reshape(-1, 3)).astype(np.int64) % np.array(shape)
own = here[(cell[:, 0] * shape[1] + cell[:, 1]) * shape[2] + cell[:, 2]]
for lo, hi in ((0, 1), (1, 10), (10, 1e9)):
    at = (own >= lo) & (own < hi)
    print(f"  at {lo} to {hi:g} times the mean density: {at.mean():.0%} of the particles, rms error {np.sqrt((away.ravel()[at] ** 2).mean()):.2f} Mpc/h")
del state, miss, away, here, cell, own

# Masses and times. 2.775e11 h^2 Msun / Mpc^3 is the critical density; the radiation is left out of the age.
Om, hub = float(cosmo.Omega_m), float(cosmo.h)
unit = 2.775e11 * Om * spacing ** 3 / hub
print(f"Omega_m {Om:.4f}, h {hub:.4f}: one particle {unit:.3g} Msun, box {unit * lattice.shape[0]:.2g} Msun, {shape[0] * spacing / hub * 3.26156e-3:.2f} x {shape[1] * spacing / hub * 3.26156e-3:.2f} billion light years")
for a in (0.05, *meta["a"]):
    x = np.linspace(1e-6, a, 400001)
    f = 1 / (x * np.sqrt(Om / x ** 3 + 1 - Om))
    print(f"  a = {a}: redshift {1 / a - 1:.2f}, age {((f[1:] + f[:-1]) / 2 * np.diff(x)).sum() * 9.7779 / hub:.1f} billion years")

# Linear theory. jax_cosmo's growth cache lacks the entries JaxPM needs, hence the reset (as in run.py).
kb = spectra[-1][0]
linear = np.asarray(jc.power.linear_matter_power(cosmo, jnp.asarray(kb), a=1.0))
linear = linear * np.exp(-(kb * meta.get("cut", 0.0)) ** 2) * (kb / 0.1) ** meta.get("tilt", 0.0)   # the run's initial spectrum (run.py)
cosmo._workspace = {}
ta = np.round(np.arange(0.05, 1.0001, 0.025), 3)
growth = lambda x: np.asarray(growth_factor(cosmo, jnp.asarray(np.atleast_1d(x)))) / float(growth_factor(cosmo, jnp.atleast_1d(1.0))[0])
tg = growth(ta)
measured = np.sqrt(np.array(low) / low[-1])
for r, m, g in zip(rows, measured, growth(np.array(meta["a"]))):
    r["growth"], r["measured"] = float(g), float(m)
print("growth, linear theory", np.round([r["growth"] for r in rows], 4), "measured below k =", K_GROWTH, np.round(measured, 4))
print("table (a, growth, measured, rms displacement, volume below the mean, mass above 5x the mean):")
for r in rows:
    print(f"  {r['a']:.2f}  {r['growth']:.3f}  {r['measured']:.3f}  {r['rms']:.1f}  {100 * r['below']:.0f}%  {100 * r['dense']:.1f}%")
print("modes per bin", spectra[-1][2].astype(int).tolist())
print("k", np.round(kb, 3).tolist())
print("P(a=1) over linear", np.round(spectra[-1][1] / linear, 2).tolist())
print("P(a=0.33) over linear * D^2", np.round(spectra[0][1] / (linear * rows[0]["growth"] ** 2), 2).tolist())

shown = linear >= 0.5 * min(p_.min() for _, p_, _ in spectra)       # where the smoothed spectrum falls below the plot it is left out
sig = lambda v, n=4: [float(f"{x:.{n}g}") for x in np.asarray(v, dtype=np.float64)]
name = lambda a: f"a = {a:g}"
figures = {
    "growth": {
        "x": {"label": "Scale factor a", "domain": [0, 1]},
        "y": {"label": "Growth factor D(a) / D(1)", "domain": [0, 1]},
        "series": [
            {"name": "Linear theory", "kind": "line", "x": sig(ta), "y": sig(tg)},
            {"name": f"Run, modes below k = {K_GROWTH:g} h/Mpc", "kind": "points", "color": "accent", "x": meta["a"], "y": sig(measured)},
        ],
    },
    "spectrum": {
        "x": {"label": "Wavenumber k [h/Mpc]", "scale": "log"},
        "y": {"label": "Power P(k) [(Mpc/h)³]", "scale": "log"},
        "series": [
            *[{"name": name(a), "kind": "line", "color": i + 1, "x": sig(k_), "y": sig(p_)} for i, (a, (k_, p_, _)) in enumerate(zip(meta["a"], spectra))],
            {"name": "Linear theory, a = 1", "kind": "ref", "x": sig(kb[shown]), "y": sig(linear[shown])},
        ],
    },
    "density": {
        "x": {"label": "Density over the mean", "scale": "log"},
        "y": {"label": "Share of the volume per decade of density", "domain": [0, None]},
        "series": [{"name": name(a), "kind": "area", "color": i + 1, "x": sig(10 ** centres, 3), "y": sig(p_, 3)} for i, (a, p_) in enumerate(zip(meta["a"], pdfs))],
    },
}
(OUT / "figures.json").write_text(json.dumps(figures, ensure_ascii=False, separators=(",", ":")))
print("wrote", OUT, f"figures.json {(OUT / 'figures.json').stat().st_size / 1e3:.1f} KB")
