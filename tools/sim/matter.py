"""Ordinary matter for the page, modelled from a dark-matter-only run. Run after export.py with the same name:

    .venv/bin/python matter.py out/fit --name fit-256

The run has no gas and no stars, so both are models laid over its particles.

Gas. Enthalpy gradient descent (Dai, Feng & Seljak 2018, arXiv:1804.00671): a particle counted as gas is moved
down the gradient of the specific enthalpy of a polytropic gas, S = -beta grad[(G * (1 + delta))^(gamma - 1)],
G a Gaussian of scale r_J. That takes gas out of the dense regions, the way pressure and feedback do. The paper
fits gamma and beta to Illustris and smooths at 0.1 Mpc/h; this run resolves about 1 Mpc/h, so r_J is set to
that order, gamma to 5/3, and beta is chosen so that the regions holding the densest 49% of the dark matter
hold --halo-share of the gas. In Illustris haloes hold 49% of the dark matter and 23% of the baryons, a
simulation whose feedback is known to be too strong (Haider et al. 2016, arXiv:1508.01525), hence a default
between the two. The page labels a share Omega_b / Omega_m of the particles as gas and adds S to them.
  <name>.gas.bin: S on a coarse grid, 3 x int8 per cell, x fastest. The page reads it as a 3D texture at the
                  particle's position at the last scale factor.

Galaxies. A PM run at this resolution has no haloes of galaxy mass, so galaxies are drawn among the particles by
local density, as quick mock catalogues do (QPM, White et al. 2014; PATCHY, Kitaura et al. 2014): none below a
density threshold, and fewer per unit mass towards the densest regions, where a smaller share of the mass has
turned into stars (the stellar-to-halo mass ratio peaks near 10^12 solar masses). Luminosities follow a
Schechter function, brighter galaxies in denser places.
  <name>.gal.bin: per galaxy, brightest first: uint32 lattice site, per keyframe 3 x int8 displacement (same
                  scales as <name>.bin), uint8 luminosity (log2 L/L*), padded to a multiple of four bytes.

Both are added to <name>.json under "gas" and "galaxies".
"""
import argparse
import json
import pathlib

import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("run", type=pathlib.Path)
ap.add_argument("--name", default="web")
ap.add_argument("--dest", type=pathlib.Path, default=pathlib.Path(__file__).parents[2] / "variants/e-cosmos/data")
ap.add_argument("--rj", type=float, default=1.5, help="smoothing scale of the enthalpy, Mpc/h")
ap.add_argument("--gamma", type=float, default=5 / 3, help="polytropic index of the gas")
ap.add_argument("--halo-share", type=float, default=0.3, help="share of the gas left in the regions that hold the densest 49%% of the dark matter")
ap.add_argument("--max-rms", type=float, default=3.0, help="stop raising beta at this rms gas displacement, Mpc/h")
ap.add_argument("--cell", type=float, default=2.0, help="cell of the gas displacement grid, Mpc/h")
ap.add_argument("--galaxies", type=float, default=0.02, help="galaxy number density, (h/Mpc)^3")
ap.add_argument("--occupied", type=float, default=0.35, help="share of the mass dense enough to host these galaxies")
ap.add_argument("--eta", type=float, default=0.25, help="galaxies per unit mass fall as density^-eta above the threshold")
ap.add_argument("--sigma", type=float, default=0.8, help="smoothing of the density at the particles, cells (as export.py)")
ap.add_argument("--seed", type=int, default=1)
args = ap.parse_args()

HALO, VOID = 0.49, 0.06          # shares of the dark matter in haloes and in voids, Haider et al. 2016
OMEGA_B, OMEGA_M = 0.0486, 0.3075  # Planck 2015
PHI_STAR, ALPHA = 0.0149, -1.05  # Schechter function of the r band, Blanton et al. 2003: (h/Mpc)^3, faint-end slope
rng = np.random.default_rng(args.seed)


def corners(pos, shape):
    """Cloud-in-cell: the eight cells around each position (in cells, periodic) and their weights."""
    nx, ny, nz = shape
    i0 = np.floor(pos).astype(np.int64)
    f = (pos - i0).astype(np.float32)
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[:, 0] if dx else 1 - f[:, 0]) * (f[:, 1] if dy else 1 - f[:, 1]) * (f[:, 2] if dz else 1 - f[:, 2])
                yield ((i0[:, 0] + dx) % nx) * (ny * nz) + ((i0[:, 1] + dy) % ny) * nz + (i0[:, 2] + dz) % nz, w


def deposit(pos, shape):
    """Density over the mean on the mesh."""
    n = shape[0] * shape[1] * shape[2]
    rho = np.zeros(n)
    for idx, w in corners(pos, shape):
        rho += np.bincount(idx, weights=w, minlength=n)
    return (rho * (n / len(pos))).reshape(shape)


def read(grid, pos):
    """A mesh field (scalar or vector) at the positions."""
    flat = grid.reshape(grid.shape[0] * grid.shape[1] * grid.shape[2], -1)
    out = np.zeros((len(pos), flat.shape[1]), np.float32)
    for idx, w in corners(pos, grid.shape[:3]):
        out += flat[idx] * w[:, None]
    return out


def smooth(grid, sigma):
    """Gaussian smoothing, sigma in cells."""
    nx, ny, nz = grid.shape
    k = [2 * np.pi * np.fft.fftfreq(nx), 2 * np.pi * np.fft.fftfreq(ny), 2 * np.pi * np.fft.rfftfreq(nz)]
    k2 = k[0][:, None, None] ** 2 + k[1][None, :, None] ** 2 + k[2][None, None, :] ** 2
    return np.fft.irfftn(np.fft.rfftn(grid) * np.exp(-0.5 * k2 * sigma ** 2), s=grid.shape, axes=(0, 1, 2))


run = json.loads((args.run / "meta.json").read_text())
web_path = args.dest / f"{args.name}.json"
web = json.loads(web_path.read_text())
shape, h = tuple(run["shape"]), float(run["spacing"])
assert list(shape) == web["shape"], f"{web_path} was exported with --keep, which this script does not follow"
nx, ny, nz = shape
N = nx * ny * nz
box = np.array(shape) * h
disp = np.load(args.run / "disp.npy", mmap_mode="r")                 # (K, nx, ny, nz, 3), in cells
last = int(np.argmax(run["a"]))
site = np.stack(np.meshgrid(*[np.arange(s, dtype=np.float32) for s in shape], indexing="ij"), -1).reshape(N, 3)
pos = site + np.asarray(disp[last]).reshape(N, 3)
del site
rho = deposit(pos, shape)

# ── Gas ──────────────────────────────────────────────────────────────────────────────────────────────────────
# Regions by dark matter density: the densest cells that hold 49% of the mass, the emptiest that hold 6%.
order = np.argsort(rho, axis=None)
cum = np.cumsum(rho.ravel()[order]) / N
region = np.ones(N, np.int8)                                         # 0 void, 1 filament, 2 halo
region[order[cum <= VOID]] = 0
region[order[cum > 1 - HALO]] = 2
names = ["voids", "filaments", "haloes"]
volume = [float(np.mean(region == r)) for r in range(3)]


def shares(p):
    w = deposit(p, shape).ravel()
    return [float(w[region == r].sum() / w.sum()) for r in range(3)]


enthalpy = np.maximum(smooth(rho, args.rj / h), 1e-3) ** (args.gamma - 1)
S0 = -np.stack([(np.roll(enthalpy, -1, i) - np.roll(enthalpy, 1, i)) / (2 * h) for i in range(3)], -1)   # per unit beta
f = max(1, round(args.cell / h))                                     # mesh cells per cell of the page's grid
assert all(s % f == 0 for s in shape)
g = tuple(s // f for s in shape)
S0 = S0.reshape(g[0], f, g[1], f, g[2], f, 3).mean(axis=(1, 3, 5)).astype(np.float32)
del enthalpy

sample = pos if N <= 2 ** 22 else pos[rng.choice(N, 2 ** 22, replace=False)]    # enough for the shares
# The page reads the grid with linear filtering; cell i of it is centred on mesh coordinate f i + (f - 1) / 2.
step = read(S0, (sample - (f - 1) / 2) / f)                          # Mpc/h per unit beta
rms0 = float(np.sqrt((step ** 2).sum(-1).mean()))
gas_share = lambda beta: shares(sample + beta * step / h)
print(f"regions by dark matter density: {', '.join(f'{n} {100 * v:.1f}% of the volume' for n, v in zip(names, volume))}")
print(f"dark matter   {' '.join(f'{n} {100 * s:5.1f}%' for n, s in zip(names, shares(sample)))}")
lo, hi = 0.0, args.max_rms / rms0
if gas_share(hi)[2] > args.halo_share:
    beta = hi
    print(f"the gas share of {args.halo_share} is out of reach at an rms displacement of {args.max_rms} Mpc/h")
else:
    for _ in range(18):
        beta = 0.5 * (lo + hi)
        lo, hi = (beta, hi) if gas_share(beta)[2] > args.halo_share else (lo, beta)
got = gas_share(beta)
moved = np.sqrt(((beta * step) ** 2).sum(-1))
print(f"gas           {' '.join(f'{n} {100 * s:5.1f}%' for n, s in zip(names, got))}")
print(f"gas displacement: rms {np.sqrt((moved ** 2).mean()):.2f}, median {np.median(moved):.2f}, 99% {np.quantile(moved, 0.99):.2f}, max {moved.max():.2f} Mpc/h")
del sample, step, moved

S = beta * S0
gas_scale = float(np.abs(S).max())
(args.dest / f"{args.name}.gas.bin").write_bytes(np.rint(S / gas_scale * 127).astype(np.int8).transpose(2, 1, 0, 3).tobytes())
web["gas"] = {
    "file": f"{args.name}.gas.bin", "shape": list(g), "scale_mpc_h": gas_scale, "fraction": OMEGA_B / OMEGA_M,
    "method": "enthalpy gradient descent, arXiv:1804.00671", "gamma": args.gamma, "rj_mpc_h": args.rj, "beta": float(beta),
    "shares": {"regions": names, "volume": volume, "dark_matter": [VOID, 1 - VOID - HALO, HALO], "gas": got},
}

# ── Galaxies ─────────────────────────────────────────────────────────────────────────────────────────────────
at = read(smooth(rho, args.sigma)[..., None], pos)[:, 0]             # density over the mean at every particle
del pos, rho
lg = np.log2(np.maximum(at, 1e-3))
threshold = float(np.quantile(lg, 1 - args.occupied))
rate = np.exp2(-args.eta * np.maximum(lg - threshold, 0)) / (1 + np.exp2(-(lg - threshold) / 0.35))
count = int(round(args.galaxies * float(np.prod(box))))
# Weighted sample without replacement: the `count` smallest of independent exponential waiting times.
wait = rng.exponential(size=N) / np.maximum(rate, 1e-30)
chosen = np.argpartition(wait, count)[:count]
del wait, rate

# Luminosities above the limit that gives this number density, from the Schechter function.
x = np.exp(np.linspace(np.log(1e-3), np.log(30.0), 4000))
above = np.concatenate([np.cumsum((PHI_STAR * x ** ALPHA * np.exp(-x) * np.gradient(x))[::-1])[::-1], [0.0]])   # n(> x)
x = np.concatenate([x, [x[-1]]])
lum = np.sort(np.interp(rng.uniform(0, args.galaxies, count), above[::-1], x[::-1]))[::-1]        # brightest first
x_min = float(np.interp(args.galaxies, above[::-1], x[::-1]))
chosen = chosen[np.argsort(-(lg[chosen] + rng.normal(0, 1.0, count)))]   # brighter in denser places, with scatter
L_LO, L_HI = float(np.log2(x_min)), 3.0
lum8 = np.rint(np.clip((np.log2(lum) - L_LO) / (L_HI - L_LO), 0, 1) * 255).astype(np.uint8)

pick = [run["a"].index(a) for a in web["a"]]
K = len(pick)
stride = -(-(4 + 3 * K + 1) // 4) * 4
rec = np.zeros((count, stride), np.uint8)
rec[:, :4] = chosen.astype("<u4").view(np.uint8).reshape(count, 4)
for j, (k, s) in enumerate(zip(pick, web["scale"])):
    d = np.asarray(disp[k]).reshape(N, 3)[chosen]
    rec[:, 4 + 3 * j:7 + 3 * j] = np.clip(np.rint(d / s * 127), -127, 127).astype(np.int8).view(np.uint8)
rec[:, 4 + 3 * K] = lum8
(args.dest / f"{args.name}.gal.bin").write_bytes(rec.tobytes())
dense = lg[chosen]
web["galaxies"] = {
    "file": f"{args.name}.gal.bin", "count": count, "stride": stride, "density_h3_mpc3": args.galaxies,
    "luminosity": {"offset": 4 + 3 * K, "lo": L_LO, "hi": L_HI, "unit": "log2 L/L*"},
    "threshold": float(2 ** threshold), "occupied": args.occupied, "eta": args.eta,
}
web_path.write_text(json.dumps(web))
print(f"galaxies: {count:,} at {args.galaxies} (h/Mpc)^3, L > {x_min:.2f} L*, hosts above {2 ** threshold:.1f} times the mean density; "
      f"their density: median {2 ** np.median(dense):.0f}, 90% {2 ** np.quantile(dense, 0.9):.0f} (all particles: median {2 ** np.median(lg):.1f})")
print(f"{args.name}: gas grid {g[0]}x{g[1]}x{g[2]} ({S.size / 1e6:.2f} MB, beta {beta:.3g}), {count:,} galaxies ({rec.nbytes / 1e6:.2f} MB)")
