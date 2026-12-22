"""Pack a run for the web page.

    .venv/bin/python export.py out/t2 --a 0.5 1.0 --name web-128

Writes <dest>/<name>.json and the particles in three resolutions, <name>-quarter.bin, -half.bin and -full.bin (pack.py).
  bin:  per particle, per saved scale factor, 3 x int8 displacement (lattice site -> position), normalised by
        that keyframe's largest component, then 1 x uint8 local density at the last scale factor (log2 of the
        density over the mean, mapped from [-4, 12] to [0, 255]). The page sizes each particle's kernel and
        its brightness from that density. The files are in lattice order, so the sites are not stored.
  json: shape, scale factors, growth factors, the int8 scales, a growth table a -> D(a)/D(1), and a shuffle (site = perm(index)):
        the page draws single particles in that order, so any first part of them is a uniform sample of the box.
"""
import argparse
import json
import pathlib

import jax.numpy as jnp
import jax_cosmo as jc
import numpy as np
import pack
from jaxpm.pm import growth_factor

ap = argparse.ArgumentParser()
ap.add_argument("run", type=pathlib.Path)
ap.add_argument("--a", type=float, nargs="+", default=None, help="subset of the saved scale factors")
ap.add_argument("--keep", type=int, nargs=3, default=[1, 1, 1], help="keep every n-th particle per axis")
ap.add_argument("--name", default="web")
ap.add_argument("--sigma", type=float, default=0.8, help="smoothing of the density estimate, in simulation cells")
ap.add_argument("--dest", type=pathlib.Path, default=pathlib.Path(__file__).parents[2] / "data")
args = ap.parse_args()

LG_LO, LG_HI = -4.0, 12.0


def particle_density(d, sigma):
    """Density at every particle over the mean: cloud-in-cell deposit of all particles, Gaussian smoothing
    (sigma in cells), cloud-in-cell read-back at the particle positions."""
    nx, ny, nz = d.shape[:3]
    n = nx * ny * nz
    pos = d + np.stack(np.meshgrid(*[np.arange(s, dtype=np.float32) for s in (nx, ny, nz)], indexing="ij"), -1)
    i0 = np.floor(pos).astype(np.int64)
    f = (pos - i0).astype(np.float32)
    del pos

    def corners():
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                    idx = ((i0[..., 0] + dx) % nx) * (ny * nz) + ((i0[..., 1] + dy) % ny) * nz + (i0[..., 2] + dz) % nz
                    yield idx.ravel(), w.ravel()

    rho = np.zeros(n)
    for idx, w in corners():
        rho += np.bincount(idx, weights=w, minlength=n)
    k = [2 * np.pi * np.fft.fftfreq(nx), 2 * np.pi * np.fft.fftfreq(ny), 2 * np.pi * np.fft.rfftfreq(nz)]
    k2 = k[0][:, None, None] ** 2 + k[1][None, :, None] ** 2 + k[2][None, None, :] ** 2
    rho = np.fft.irfftn(np.fft.rfftn(rho.reshape(nx, ny, nz)) * np.exp(-0.5 * k2 * sigma ** 2), s=(nx, ny, nz)).ravel()
    out = np.zeros(n)
    for idx, w in corners():
        out += rho[idx] * w
    return out.reshape(nx, ny, nz)


meta = json.loads((args.run / "meta.json").read_text())
disp = np.load(args.run / "disp.npy", mmap_mode="r")                # (K, nx, ny, nz, 3), in cells
pick = [meta["a"].index(a) for a in (args.a or meta["a"])]
kx, ky, kz = args.keep
rho = particle_density(np.asarray(disp[int(np.argmax(meta["a"]))]), args.sigma)[::kx, ::ky, ::kz]
print(f"density over mean at the particles: median {np.median(rho):.2f}, 99% {np.quantile(rho, 0.99):.0f}, max {rho.max():.0f}")
lg = np.clip(np.log2(np.maximum(rho, 2.0 ** LG_LO)), LG_LO, LG_HI)
code = np.rint((lg - LG_LO) / (LG_HI - LG_LO) * 255).astype(np.uint8).ravel()
disp = np.stack([np.asarray(disp[i][::kx, ::ky, ::kz]) for i in pick])
disp = disp / np.array([kx, ky, kz], np.float32)                    # unit: kept lattice spacing per axis
K, nx, ny, nz, _ = disp.shape

scales = [float(np.abs(d).max()) for d in disp]
q = np.stack([np.clip(np.rint(d / s * 127), -127, 127).astype(np.int8) for d, s in zip(disp, scales)], axis=-2)
planes = np.concatenate([np.moveaxis(q.reshape(nx, ny, nz, K * 3), -1, 0).view(np.uint8), code.reshape(1, nx, ny, nz)])       # k0.x k0.y k0.z k1.x ... density

# Shuffle: a bijection on `bits`-bit integers built from odd multiplications and xor-shifts.
# field.js runs the same steps in the vertex shader.
N = nx * ny * nz
perm = None
if N & (N - 1) == 0:
    bits, mul = N.bit_length() - 1, [0x9E3779B1, 0x85EBCA6B, 0xC2B2AE35]
    m = np.uint64(N - 1)
    h = np.arange(N, dtype=np.uint64)
    h = (h * np.uint64(mul[0])) & m
    h ^= h >> np.uint64(bits // 2 + 1)
    h = (h * np.uint64(mul[1])) & m
    h ^= h >> np.uint64(bits // 2 - 1)
    h = (h * np.uint64(mul[2])) & m
    assert np.unique(h).size == N
    perm = {"bits": bits, "mul": mul}

cosmo = jc.Planck15()
ta = np.linspace(0.0, 1.0, 65)
tg = np.asarray(growth_factor(cosmo, jnp.asarray(np.maximum(ta, 1e-3))))
tg = tg / tg[-1]
tg[0] = 0.0

args.dest.mkdir(parents=True, exist_ok=True)
pack.write(planes, args.dest, args.name)
(args.dest / f"{args.name}.json").write_text(json.dumps({
    "shape": [nx, ny, nz], "keyframes": K, "a": [meta["a"][i] for i in pick],
    "growth": [float(np.interp(meta["a"][i], ta, tg)) for i in pick],
    "scale": scales, "perm": perm,
    "density": {"lo": LG_LO, "hi": LG_HI, "hist": np.bincount(code, minlength=256).tolist()},
    "growth_table": [round(float(g), 5) for g in tg],
    "spacing_mpc_h": [meta["spacing"] * k for k in (kx, ky, kz)],
    "seed": meta["seed"], "cosmology": meta["cosmology"], "code": meta["code"], "sim_shape": meta["sim_shape"],
}))
print(f"{args.name}: {nx}x{ny}x{nz} = {N:,} particles, {K} keyframes, scales {np.round(scales, 2)}")
