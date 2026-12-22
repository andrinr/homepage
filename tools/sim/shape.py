"""Initial conditions whose a = 1 density carries a faint torus, found by gradient descent through the PM run.

    .venv/bin/python shape.py --seed 5 --out out/torus

Free parameters: the phases of the white-noise Fourier modes with wavelength >= --lmin. Their amplitudes
stay as the seed drew them, so the power spectrum of the initial conditions does not change, and every
other mode is untouched. The realisation is the seed's draw on the --base-cell mesh (what run.py uses at
that resolution); the optimisation runs on the coarser --cell mesh, which holds the same large-scale modes.

Loss, per azimuthal sector of the torus: (mean log density inside the tube - mean around it - target)^2,
on the Gaussian-smoothed a = 1 density, plus penalty * mean(1 - cos(phase shift)). The target sets how
dense the ring is, the penalty how far the phases may move for it. The surroundings of the tube are the
shell from 1.8 to 4 tube radii around its centre line.

The gradient goes through 2LPT at --a0 and --steps fixed RK4 steps of the PM equations (uniform in sqrt(a));
plain Adam on the phases. The defaults are the settings of out/torus: target 1.0 gives a tube with about
2.8 times the mean density (3 times its surroundings) for an rms phase shift of 7 degrees; 0.7 gives a
ratio of 2, 1.4 a ratio of 5. More iterations reach the same target with smaller shifts.

Lengths are in Mpc/h. Writes <out>/modes.npz (read by run.py --modes) and before/after pictures.
"""
import argparse
import json
import pathlib
import time

import jax
import jax.numpy as jnp
import numpy as np
from jax.experimental.ode import odeint
from jaxpm.distributed import fft3d, ifft3d
from jaxpm.kernels import fftk
from jaxpm.painting import cic_paint_dx
from jaxpm.pm import lpt, make_ode_fn
from PIL import Image

import ics

ap = argparse.ArgumentParser()
ap.add_argument("--seed", type=int, default=5)
ap.add_argument("--box", type=float, nargs=3, default=[256.0, 128.0, 128.0])
ap.add_argument("--cell", type=float, default=2.0, help="cell size of the optimisation")
ap.add_argument("--base-cell", type=float, default=1.0, help="cell size of the mesh whose draw defines the realisation")
ap.add_argument("--lmin", type=float, default=16.0, help="shortest wavelength whose phase is free")
ap.add_argument("--centre", type=float, nargs=3, default=None, help="torus centre; default: box centre")
ap.add_argument("--major", type=float, default=22.0, help="major radius")
ap.add_argument("--tube", type=float, default=5.0, help="tube radius")
ap.add_argument("--tilt", type=float, default=35.0, help="tilt of the torus axis from z about x, degrees")
ap.add_argument("--text", default=None, help="capital letters (A, R) instead of the torus: their strokes as filaments, facing +z at --tilt 0")
ap.add_argument("--size", type=float, default=26.0, help="width of one letter; it is 1.5 times as high")
ap.add_argument("--gap", type=float, default=0.45, help="space between letters, in letter widths")
ap.add_argument("--chunk", type=float, default=10.0, help="letters: length of stroke per sector")
ap.add_argument("--shell", type=float, nargs=2, default=[1.8, 4.0], help="the surroundings of the tube, in tube radii")
ap.add_argument("--contrast", type=float, default=1.0, help="target: mean log density in the tube minus around it")
ap.add_argument("--penalty", type=float, default=2.0, help="weight of the phase-shift penalty")
ap.add_argument("--smooth", type=float, default=3.0, help="Gaussian smoothing of the density in the loss")
ap.add_argument("--sectors", type=int, default=10)
ap.add_argument("--steps", type=int, default=6, help="fixed RK4 steps from a0 to 1 in the optimisation")
ap.add_argument("--a0", type=float, default=0.1, help="scale factor of the 2LPT start in the optimisation")
ap.add_argument("--iters", type=int, default=50)
ap.add_argument("--lr", type=float, default=0.06)
ap.add_argument("--check-cell", type=float, default=1.0, help="cell size of the before/after pictures (0: none)")
ap.add_argument("--out", type=pathlib.Path, default=pathlib.Path("out/torus"))
args = ap.parse_args()

cosmo, pk_fn = ics.setup()
box = tuple(args.box)
mesh = tuple(int(round(L / args.cell)) for L in box)
base = tuple(int(round(L / args.base_cell)) for L in box)
centre = args.centre or [L / 2 for L in box]

# The coarse noise carries the large scales of the base draw; the free modes are a subset of those.
w0 = ics.transplant(ics.draw(args.seed, mesh), ics.draw(args.seed, base))
m = ics.low_modes(box, args.lmin)
amp0 = np.fft.fftn(w0.astype(np.float64))[m[:, 0], m[:, 1], m[:, 2]]
at, at_neg = tuple((m % mesh).T), tuple(((-m) % mesh).T)
print(f"{len(m)} free phases (wavelength >= {args.lmin:g} Mpc/h) of {np.prod(mesh) // 2:,} modes on {mesh}; realisation: seed {args.seed} on {base}")


def noise_of(dphi):
    c = jnp.asarray(amp0, jnp.complex64) * (jnp.exp(1j * dphi) - 1.0)
    D = jnp.zeros(mesh, jnp.complex64).at[at].set(c).at[at_neg].set(jnp.conj(c))
    return jnp.asarray(w0) + jnp.fft.ifftn(D).real


def evolve(w):
    """White noise -> displacement at a = 1 (cells): 2LPT to a0, then fixed RK4 steps, uniform in sqrt(a)."""
    dx, p, _ = lpt(cosmo, ics.linear_field_from(w, mesh, box, pk_fn), a=args.a0, order=2)
    ode = make_ode_fn(mesh, paint_absolute_pos=False)
    grid = jnp.linspace(args.a0 ** 0.5, 1.0, args.steps + 1) ** 2
    move = lambda s, k, h: (s[0] + h * k[0], s[1] + h * k[1])

    def step(s, ab):
        a, h = ab[0], ab[1] - ab[0]
        k1 = ode(s, a, cosmo)
        k2 = ode(move(s, k1, h / 2), a + h / 2, cosmo)
        k3 = ode(move(s, k2, h / 2), a + h / 2, cosmo)
        k4 = ode(move(s, k3, h), a + h, cosmo)
        return (s[0] + h / 6 * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), s[1] + h / 6 * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])), None

    (dx, _), _ = jax.lax.scan(step, (dx, p), (grid[:-1], grid[1:]))
    return dx


def log_density(dx):
    rho_k = fft3d(cic_paint_dx(dx))                                # mean density is 1
    kk = sum(k ** 2 for k in fftk(rho_k))
    return jnp.log(jnp.maximum(ifft3d(rho_k * jnp.exp(-0.5 * kk * (args.smooth / args.cell) ** 2)), 1e-3))


# Tube and surround of every sector, as weights on the mesh.
if args.text:
    geometry = {"kind": "strokes", "unit": "Mpc/h", "text": args.text, "centre": list(centre), "size": args.size, "gap": args.gap, "tube": args.tube,
                "tilt_deg": args.tilt, "chunk": args.chunk, "shell": list(args.shell), "lines": ics.text_lines(args.text, args.size, args.gap)}
else:
    geometry = {"kind": "torus", "unit": "Mpc/h", "centre": list(centre), "major": args.major, "tube": args.tube, "tilt_deg": args.tilt,
                "shell": list(args.shell), "axis": ics.torus_frame(args.tilt)[0].tolist()}
nodes = np.stack(np.meshgrid(*[np.arange(n) * args.cell for n in mesh], indexing="ij"), -1)
dist, sector, _, sectors = ics.shape_coords(nodes.reshape(-1, 3), box, geometry, args.sectors)
dist, sector = dist.reshape(mesh), sector.reshape(mesh)
inside = np.clip((1.15 * args.tube - dist) / (0.3 * args.tube), 0, 1)
around = ((dist > args.shell[0] * args.tube) & (dist < args.shell[1] * args.tube)).astype(np.float32)
onehot = np.eye(sectors, dtype=np.float32)[sector]                 # (nx, ny, nz, sectors)
T, S = jnp.asarray(inside[..., None] * onehot), jnp.asarray(around[..., None] * onehot)
print(f"{sectors} sectors; mesh nodes per sector: tube {int(np.asarray(T.sum((0, 1, 2))).min())} to {int(np.asarray(T.sum((0, 1, 2))).max())}, "
      f"surroundings {int(np.asarray(S.sum((0, 1, 2))).min())} to {int(np.asarray(S.sum((0, 1, 2))).max())}", flush=True)
assert float(T.sum((0, 1, 2)).min()) > 0 and float(S.sum((0, 1, 2)).min()) > 0, "a sector has no tube or no surroundings on this mesh"


def contrasts(s):
    return jnp.einsum("xyzk,xyz->k", T, s) / T.sum((0, 1, 2)) - jnp.einsum("xyzk,xyz->k", S, s) / S.sum((0, 1, 2))


def loss(dphi):
    c = contrasts(log_density(evolve(noise_of(dphi))))
    return jnp.mean((c - args.contrast) ** 2) + args.penalty * jnp.mean(1 - jnp.cos(dphi)), c


@jax.jit
def update(dphi, mom, var, t):
    (value, c), g = jax.value_and_grad(loss, has_aux=True)(dphi)
    mom, var = 0.9 * mom + 0.1 * g, 0.999 * var + 0.001 * g ** 2
    return dphi - args.lr * (mom / (1 - 0.9 ** t)) / (jnp.sqrt(var / (1 - 0.999 ** t)) + 1e-8), mom, var, value, c


dphi = jnp.zeros(len(m), jnp.float32)
mom, var = jnp.zeros_like(dphi), jnp.zeros_like(dphi)
t0 = time.time()
for it in range(1, args.iters + 1):
    dphi, mom, var, value, c = update(dphi, mom, var, it)
    if it == 1 or it % 10 == 0 or it == args.iters:
        print(f"iter {it:4d}  loss {float(value):.4f}  sector contrast mean {float(c.mean()):+.2f} min {float(c.min()):+.2f}  "
              f"rms shift {float(jnp.sqrt(jnp.mean(dphi ** 2)) * 180 / np.pi):5.1f} deg  ({time.time() - t0:.0f} s)", flush=True)
dphi = np.asarray(dphi, np.float64)
wrapped = (dphi + np.pi) % (2 * np.pi) - np.pi
c0, c1 = (np.asarray(contrasts(log_density(evolve(noise_of(jnp.asarray(d, jnp.float32)))))) for d in (np.zeros_like(dphi), dphi))
print("sector contrasts before", np.round(c0, 2))
print("sector contrasts after ", np.round(c1, 2))
print(f"phase shift: rms {np.sqrt((wrapped ** 2).mean()) * 180 / np.pi:.1f} deg, median |shift| {np.median(np.abs(wrapped)) * 180 / np.pi:.1f} deg, "
      f"{(np.abs(wrapped) > np.pi / 2).mean() * 100:.1f}% beyond 90 deg, mean(1 - cos) {np.mean(1 - np.cos(dphi)):.3f}", flush=True)

args.out.mkdir(parents=True, exist_ok=True)
np.savez(args.out / "modes.npz", m=m, amp=amp0 * np.exp(1j * dphi), amp0=amp0, shape_lo=np.array(mesh), shape_base=np.array(base),
         box=np.array(box), seed=args.seed, lmin=args.lmin, shape=json.dumps(geometry),
         settings=json.dumps({k: (str(v) if isinstance(v, pathlib.Path) else v) for k, v in vars(args).items()}))
print("wrote", args.out / "modes.npz", flush=True)

# Pictures at a finer resolution, with the adaptive integrator that run.py uses.
if args.check_cell:
    cmesh = tuple(int(round(L / args.check_cell)) for L in box)
    modes = dict(np.load(args.out / "modes.npz"))

    @jax.jit
    def run(w):
        dx, p, _ = lpt(cosmo, ics.linear_field_from(w, cmesh, box, pk_fn), a=0.05, order=2)
        pos, _ = odeint(make_ode_fn(cmesh, paint_absolute_pos=False), [dx, p], jnp.array([0.05, 1.0]), cosmo, rtol=1e-4, atol=1e-4)
        return pos[-1]

    lattice = np.stack(np.meshgrid(*[np.arange(n) for n in cmesh], indexing="ij"), -1).reshape(-1, 3)
    px = 3.0                                                       # pixels per Mpc/h
    tube_share = float((ics.shape_coords(lattice * args.check_cell, box, geometry)[0] < args.tube).mean())      # of the volume

    def pictures(tag, modes):
        x = ((lattice + np.asarray(run(jnp.asarray(ics.noise(args.seed, cmesh, modes)))).reshape(-1, 3)) * args.check_cell) % np.asarray(box)
        d, _, (a, b, h), _ = ics.shape_coords(x, box, geometry)
        z, _, _ = np.histogram2d(x[:, 0], x[:, 1], bins=(int(box[0] * px), int(box[1] * px)), range=((0, box[0]), (0, box[1])))
        thin = np.abs(h) < 1.5 * args.tube
        half = min(box) / 2
        s, _, _ = np.histogram2d(a[thin], b[thin], bins=int(2 * half * px), range=((-half, half), (-half, half)))
        out = []
        for name, img, depth in (("proj", z, box[2]), ("slab", s, 3 * args.tube)):
            v = np.log1p(img / (depth / args.check_cell ** 3 / px ** 2) * 0.6)      # in units of the mean column
            im = (np.clip(v / np.log1p(40), 0, 1).T[::-1] * 255).astype(np.uint8)
            Image.fromarray(im).save(args.out / f"{name}_{tag}.png")
            out.append(im)
        return out, float((d < args.tube).mean() / tube_share)

    (pb, sb), fb = pictures("before", {**modes, "amp": modes["amp0"]})
    (pa, sa), fa = pictures("after", modes)
    Image.fromarray(np.vstack([pb, pa])).save(args.out / "sheet_proj.png")
    Image.fromarray(np.hstack([sb, sa])).save(args.out / "sheet_slab.png")
    print(f"mass in the tube over the mean on {cmesh}: before {fb:.2f}, after {fa:.2f}")
    print("wrote", args.out / "sheet_proj.png", "(projection along z: top before, bottom after) and sheet_slab.png (slab in the torus plane: left before, right after)")
