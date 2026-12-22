"""Compare a shape-constrained run with the unconstrained run of the same seed.

    .venv/bin/python compare.py out/fit out/fit-torus --modes out/torus/modes.npz

Two unconstrained runs with different seeds give the scatter between ordinary realisations for (b) and (c).

Prints
  (a) the power spectrum of the initial conditions, constrained over unconstrained, per k bin
  (b) the matter power spectrum at the last saved scale factor, constrained over unconstrained
  (c) quantiles of log(1 + delta) of the density smoothed with a Gaussian (--smooth Mpc/h)
  and how much denser the torus tube is than its surroundings in both runs,
and writes pictures into the constrained run's directory, unconstrained first (top or left):
  compare_proj.png   column density along z through the whole box, log scale
  compare_view.png   sum of density^2 along z over the depth the torus spans: closer to what a renderer
                     with density-weighted emission and depth fade shows from the front
  compare_slab.png   slab in the torus plane, seen along the torus axis
  compare_camera.png perspective view like the page's: camera at --camera looking along +z (periodic box),
                     16:10 window with vertical tan(half field of view) --fov, depths --near to --far,
                     fog with e-fold --fog; weights, fades and kernel sizes follow the page's deposit
                     pass (field.js), the tone mapping does not
"""
import argparse
import json
import pathlib

import numpy as np
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("plain", type=pathlib.Path)
ap.add_argument("shaped", type=pathlib.Path)
ap.add_argument("--modes", type=pathlib.Path, default=None, help="modes.npz: also compare the initial conditions")
ap.add_argument("--smooth", type=float, default=2.0)
ap.add_argument("--bins", type=int, default=14)
ap.add_argument("--camera", type=float, nargs=3, default=[128.0, 64.0, 120.0])
ap.add_argument("--fov", type=float, default=0.418)
ap.add_argument("--near", type=float, default=16.0)
ap.add_argument("--near-end", type=float, default=34.0)
ap.add_argument("--far", type=float, default=144.0)
ap.add_argument("--fog", type=float, default=64.0)
args = ap.parse_args()


def load(run):
    meta = json.loads((run / "meta.json").read_text())
    d = np.load(run / "disp.npy", mmap_mode="r")[int(np.argmax(meta["a"]))]
    return meta, np.asarray(d)


def positions(d):
    """Particle positions in cells, wrapped into the box."""
    q = np.stack(np.meshgrid(*[np.arange(n, dtype=np.float32) for n in d.shape[:3]], indexing="ij"), -1)
    return ((q + d) % np.array(d.shape[:3], np.float32)).reshape(-1, 3)


def density(x, shape):
    """Cloud-in-cell density over the mean."""
    i0 = np.floor(x).astype(np.int64)
    f = x - i0
    rho = np.zeros(int(np.prod(shape)))
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                idx = ((i0[:, 0] + dx) % shape[0]) * (shape[1] * shape[2]) + ((i0[:, 1] + dy) % shape[1]) * shape[2] + (i0[:, 2] + dz) % shape[2]
                rho += np.bincount(idx, weights=w, minlength=rho.size)
    return rho.reshape(shape) * (np.prod(shape) / len(x))


def kgrid(shape, cell):
    k = [2 * np.pi * np.fft.fftfreq(n, cell) for n in shape[:2]] + [2 * np.pi * np.fft.rfftfreq(shape[2], cell)]
    return np.sqrt(k[0][:, None, None] ** 2 + k[1][None, :, None] ** 2 + k[2][None, None, :] ** 2)


def spectrum(field, cell, edges):
    """Mean |F|^2 per k bin (arbitrary normalisation; only ratios are used)."""
    p = np.abs(np.fft.rfftn(field)) ** 2
    k = kgrid(field.shape, cell)
    which = np.digitize(k.ravel(), edges)
    s = np.bincount(which, weights=p.ravel(), minlength=len(edges) + 1)[1:-1]
    c = np.bincount(which, minlength=len(edges) + 1)[1:-1]
    return s / np.maximum(c, 1), c


def camera_view(x, rho, box, cell, width=800, height=500, layers=20):
    """x: positions in cells, rho: density over the mean on the mesh. Returns a uint8 image.
    Follows the page's deposit pass (variants/e-cosmos/field.js): flux ~ density^0.4 / depth^2, fade-in from
    --near to --near-end, fade-out over the last 28% of the window, fog exp(-(depth - near) / fog), kernel
    radius 0.42 particle spacings at mean density, shrinking as density^(-1/3), between 0.04 and 0.55."""
    ramp = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
    v = x * cell - np.asarray(args.camera, np.float32)
    depth = v[:, 2] % box[2]
    depth = np.where(depth < args.near, depth + box[2], depth)               # the far end shows the next periodic image
    v = v[:, :2] - np.asarray(box[:2], np.float32) * np.round(v[:, :2] / np.asarray(box[:2], np.float32))
    i = np.floor(x).astype(np.int64) % np.array(rho.shape)
    dens = np.maximum(rho[i[:, 0], i[:, 1], i[:, 2]], 0.05)
    fade = ramp((depth - args.near) / (args.near_end - args.near)) * ramp((args.far - depth) / (0.28 * (args.far - args.near)))
    w = dens ** 0.4 * np.exp(-(depth - args.near) / args.fog) * fade / depth ** 2
    radius = np.clip(0.42 * dens ** (-1 / 3), 0.04, 0.55) * cell           # Mpc/h
    sx, sy = v[:, 0] / (depth * args.fov * width / height), v[:, 1] / (depth * args.fov)
    ok = (depth < args.far) & (np.abs(sx) < 1) & (np.abs(sy) < 1) & (w > 0)
    fx, fy = np.fft.fftfreq(width)[:, None], np.fft.rfftfreq(height)[None, :]
    img = np.zeros((width, height))
    zs, rs = np.geomspace(args.near, args.far, layers + 1), np.array([0.0, 0.08, 0.16, 0.3, 1.0]) * cell
    for lo, hi in zip(zs[:-1], zs[1:]):
        for rlo, rhi in zip(rs[:-1], rs[1:]):
            sel = ok & (depth >= lo) & (depth < hi) & (radius >= rlo) & (radius < rhi)
            if not sel.any():
                continue
            h, _, _ = np.histogram2d(sx[sel], sy[sel], bins=(width, height), range=((-1, 1), (-1, 1)), weights=w[sel])
            sigma = 0.5 * radius[sel].mean() * (height / 2) / (args.fov * np.sqrt(lo * hi))      # pixels
            img += np.fft.irfft2(np.fft.rfft2(h) * np.exp(-2 * np.pi ** 2 * sigma ** 2 * (fx ** 2 + fy ** 2)), s=(width, height))
    img = np.maximum(img, 0)
    v = np.log1p(img / np.percentile(img, 50)) / np.log1p(np.percentile(img, 99.9) / np.percentile(img, 50))
    return (np.clip(v, 0, 1).T[::-1] * 255).astype(np.uint8)


meta0, d0 = load(args.plain)
meta1, d1 = load(args.shaped)
assert meta0["shape"] == meta1["shape"] and meta0["spacing"] == meta1["spacing"]
if meta0["seed"] != meta1["seed"]:
    print("different seeds: this is the scatter between two unrelated realisations")
shape, cell = tuple(meta0["shape"]), meta0["spacing"]
box = [n * cell for n in shape]
print(f"{args.plain} vs {args.shaped}: {shape} particles, {cell:g} Mpc/h cells, a = {max(meta0['a'])}")
edges = np.geomspace(2 * np.pi / max(box) * 0.99, np.pi / cell, args.bins + 1)
centres = np.sqrt(edges[1:] * edges[:-1])

if args.modes:
    import jax.numpy as jnp

    import ics
    modes = dict(np.load(args.modes))
    cosmo, pk_fn = ics.setup()
    fields = [np.asarray(ics.linear_field_from(jnp.asarray(ics.noise(meta0["seed"], shape, m)), shape, box, pk_fn))
              for m in ({**modes, "amp": modes["amp0"]}, modes)]
    (p0, count), (p1, _) = spectrum(fields[0], cell, edges), spectrum(fields[1], cell, edges)
    print("\n(a) initial conditions, P_constrained / P_unconstrained per k bin")
    for k, c, r in zip(centres, count, p1 / p0):
        print(f"    k = {k:6.3f} h/Mpc  ({c:8d} modes)  ratio {r:.6f}")
    print(f"    largest change of a free mode's amplitude: {np.abs(np.abs(modes['amp']) / np.abs(modes['amp0']) - 1).max():.2e}")
    dphi = np.angle(modes["amp"] / modes["amp0"])
    print(f"    {len(dphi)} free modes; phase shift rms {np.degrees(np.sqrt((dphi ** 2).mean())):.1f} deg, median |shift| {np.degrees(np.median(np.abs(dphi))):.1f} deg")
    print(f"    correlation of the two initial fields: {np.corrcoef(fields[0].ravel(), fields[1].ravel())[0, 1]:.4f}")

x0, x1 = positions(d0), positions(d1)
rho0, rho1 = density(x0, shape), density(x1, shape)
(p0, count), (p1, _) = spectrum(rho0 - 1, cell, edges), spectrum(rho1 - 1, cell, edges)
print(f"\n(b) matter power at a = {max(meta0['a'])}, P_constrained / P_unconstrained per k bin")
for k, c, r in zip(centres, count, p1 / p0):
    print(f"    k = {k:6.3f} h/Mpc  ({c:8d} modes)  ratio {r:.3f}")

kk = kgrid(shape, cell)
smooth = lambda rho: np.fft.irfftn(np.fft.rfftn(rho) * np.exp(-0.5 * (kk * args.smooth) ** 2), s=shape)
s0, s1 = (np.log(np.maximum(smooth(r), 1e-4)) for r in (rho0, rho1))
qs = [0.01, 0.05, 0.25, 0.5, 0.75, 0.95, 0.99, 0.999]
print(f"\n(c) log(1 + delta), Gaussian smoothing {args.smooth:g} Mpc/h: quantiles")
print("    quantile       " + "  ".join(f"{q:7.3f}" for q in qs))
print("    unconstrained  " + "  ".join(f"{v:7.3f}" for v in np.quantile(s0, qs)))
print("    constrained    " + "  ".join(f"{v:7.3f}" for v in np.quantile(s1, qs)))
print(f"    mean {s0.mean():.4f} vs {s1.mean():.4f}, std {s0.std():.4f} vs {s1.std():.4f}; variance of delta {np.var(np.exp(s0)):.3f} vs {np.var(np.exp(s1)):.3f}")
print(f"    correlation of the two smoothed log densities: {np.corrcoef(s0.ravel(), s1.ravel())[0, 1]:.3f}")

geometry = meta1.get("shape_constraint")
if geometry:
    import ics
    px = 3.0
    sheets = {"proj": [], "slab": [], "view": []}
    r, (s0, s1) = geometry["tube"], geometry.get("shell", [1.8, 4.0])
    # Volumes of the tube, the shell and each sector of the tube, from points spread evenly over the box.
    even = (np.stack(np.meshgrid(*[np.arange(n) for n in shape], indexing="ij"), -1).reshape(-1, 3) + 0.5) * cell
    de, se, _, ns = ics.shape_coords(even, box, geometry)
    vol_tube, vol_shell, vol_sect = (de < r).mean(), ((de > s0 * r) & (de < s1 * r)).mean(), np.bincount(se[de < r], minlength=ns) / len(de)
    print(f"\nshape: mass in the tube over the mean, and over the mass density in the shell around it ({s0:g} to {s1:g} tube radii)")
    for tag, x, rho in (("unconstrained", x0, rho0), ("constrained", x1, rho1)):
        xm = x * cell
        d, sect, (a, b, h), _ = ics.shape_coords(xm, box, geometry)
        tube = (d < r).mean() / vol_tube
        shell = ((d > s0 * r) & (d < s1 * r)).mean() / vol_shell
        per = np.bincount(sect[d < r], minlength=ns) / len(d) / vol_sect
        print(f"    {tag:14s} tube {tube:5.2f}  shell {shell:5.2f}  ratio {tube / shell:5.2f}   density per sector over the mean: {np.round(per, 1).tolist()}")
        z, _, _ = np.histogram2d(xm[:, 0], xm[:, 1], bins=(int(box[0] * px), int(box[1] * px)), range=((0, box[0]), (0, box[1])))
        thin = np.abs(h) < 1.5 * r
        half = min(box) / 2
        s, _, _ = np.histogram2d(a[thin], b[thin], bins=int(2 * half * px), range=((-half, half), (-half, half)))
        for name, img, depth in (("proj", z, box[2]), ("slab", s, 3 * r)):
            v = np.log1p(img / (depth / cell ** 3 / px ** 2) * 0.6)
            sheets[name].append((np.clip(v / np.log1p(40), 0, 1).T[::-1] * 255).astype(np.uint8))
        depth = ics.shape_depth(geometry)
        zc = (np.arange(shape[2]) + 0.5) * cell - geometry["centre"][2]
        em = (smooth(rho)[:, :, np.abs(zc) < depth] ** 2).sum(2)
        v = np.clip(np.log1p(em / np.median(em)) / np.log1p(60), 0, 1)
        sheets["view"].append(np.asarray(Image.fromarray((v.T[::-1] * 255).astype(np.uint8)).resize((int(box[0] * px), int(box[1] * px)), Image.BICUBIC)))
    Image.fromarray(np.vstack([camera_view(x0, rho0, box, cell), camera_view(x1, rho1, box, cell)])).save(args.shaped / "compare_camera.png")
    Image.fromarray(np.vstack(sheets["view"])).save(args.shaped / "compare_view.png")
    Image.fromarray(np.vstack(sheets["proj"])).save(args.shaped / "compare_proj.png")
    Image.fromarray(np.hstack(sheets["slab"])).save(args.shaped / "compare_slab.png")
    print("wrote compare_proj.png, compare_view.png, compare_camera.png and compare_slab.png in", args.shaped)
