"""Particle-mesh dark matter run for the page background (JaxPM).

One particle per mesh cell on a periodic slab. The state is the displacement of every particle
from its lattice site, in cells, saved at a few scale factors.

    .venv/bin/python run.py --shape 160 160 40 --spacing 1.0 --seed 3 --out out/s3

--cut <Mpc/h> smooths the initial density (P(k) times exp(-(k cut)^2)), --tilt <n> multiplies P(k) by
(k / 0.1 h/Mpc)^n. Both change what the box looks like and leave the rest of the run as it is.

--modes <modes.npz> (from shape.py) replaces the phases of the largest-scale modes of the initial white
noise, so that the a = 1 density carries a faint shape. The noise then comes from ics.noise: the seed's
draw on the mesh that modes.npz names, with its large scales kept at any other resolution of the same box.
"""
import argparse
import json
import pathlib
import time

import jax
import jax.numpy as jnp
import jax_cosmo as jc
import numpy as np
from jax.experimental.ode import odeint
from jaxpm.pm import growth_factor, linear_field, lpt, make_ode_fn
from PIL import Image

ap = argparse.ArgumentParser()
ap.add_argument("--shape", type=int, nargs=3, default=[160, 160, 40], help="particles = mesh cells per axis")
ap.add_argument("--spacing", type=float, default=1.0, help="cell size in Mpc/h")
ap.add_argument("--seed", type=int, default=0)
ap.add_argument("--a", type=float, nargs="+", default=[0.5, 1.0], help="scale factors to save")
ap.add_argument("--a0", type=float, default=0.05, help="scale factor of the 2LPT start")
ap.add_argument("--keep", type=int, default=1, help="save every keep-th particle per axis")
ap.add_argument("--modes", type=pathlib.Path, default=None, help="modes.npz from shape.py")
ap.add_argument("--cut", type=float, default=0.0, help="smooth the initial density with a Gaussian of this standard deviation, Mpc/h")
ap.add_argument("--tilt", type=float, default=0.0, help="extra slope of the initial power spectrum around k = 0.1 h/Mpc; negative moves power to large scales")
ap.add_argument("--out", type=pathlib.Path, default=pathlib.Path("out/run"))
args = ap.parse_args()

mesh = tuple(args.shape)
box = tuple(s * args.spacing for s in mesh)
cosmo = jc.Planck15()

k = jnp.logspace(-4, 1.5, 512)
pk = jc.power.linear_matter_power(cosmo, k)
# Variations of the initial conditions. --cut takes the small structures out, the way free streaming does for
# warm dark matter: what forms is larger and smoother. --tilt shifts power between large and small scales.
pk = pk * jnp.exp(-(k * args.cut) ** 2) * (k / 0.1) ** args.tilt
cosmo._workspace = {}                                              # jax_cosmo's growth cache lacks the entries JaxPM needs
growth_factor(cosmo, jnp.atleast_1d(1.0))                          # fill JaxPM's cache outside jit, with concrete values
pk_fn = lambda x: jnp.interp(x.reshape(-1), k, pk).reshape(x.shape)


def evolve(ic):
    dx, p, _ = lpt(cosmo, ic, a=args.a0, order=2)                 # displacement mode: particles sit on the mesh
    ode = make_ode_fn(mesh, paint_absolute_pos=False)
    ts = jnp.array([args.a0, *args.a])
    pos, _ = odeint(ode, [dx, p], ts, cosmo, rtol=1e-5, atol=1e-5)
    return pos[1:]                                                 # (len(a), nx, ny, nz, 3), in cells


@jax.jit
def run(key):
    return evolve(linear_field(mesh, box, pk_fn, seed=key))


t = time.time()
shape_meta = {}
if args.modes is None:
    disp = np.asarray(run(jax.random.PRNGKey(args.seed)))
else:
    import ics
    modes = dict(np.load(args.modes))
    if int(modes["seed"]) != args.seed or not np.allclose(modes["box"], box):
        raise SystemExit(f"{args.modes} is for seed {int(modes['seed'])} and box {modes['box'].tolist()} Mpc/h")
    noise = jnp.asarray(ics.noise(args.seed, mesh, modes))
    disp = np.asarray(jax.jit(lambda w: evolve(ics.linear_field_from(w, mesh, box, pk_fn)))(noise))
    del noise
    shape_meta = {"shape_constraint": json.loads(str(modes["shape"])), "modes": str(args.modes)}
print(f"{mesh} cells, {np.prod(mesh):,} particles, {time.time() - t:.1f} s")

s = args.keep
disp = disp[:, ::s, ::s, ::s]                                      # Lagrangian subsample keeps the mass sampling uniform
disp = disp / s                                                    # ... and the unit becomes the kept lattice spacing
shape = disp.shape[1:4]
growth = [float(growth_factor(cosmo, jnp.atleast_1d(a))[0]) for a in args.a]
for a, d in zip(args.a, disp):
    print(f"a={a:.2f}  rms |disp| {np.sqrt((d ** 2).sum(-1).mean()):.2f}  max {np.abs(d).max():.2f} cells")

args.out.mkdir(parents=True, exist_ok=True)
np.save(args.out / "disp.npy", disp.astype(np.float32))
(args.out / "meta.json").write_text(json.dumps({
    "shape": list(shape), "spacing": args.spacing * s, "seed": args.seed, "a": args.a, "growth": growth,
    "cosmology": "Planck15", "code": "JaxPM", "sim_shape": list(mesh), "cut": args.cut, "tilt": args.tilt, **shape_meta,
}, indent=1))

# Preview: projected density along z, log-scaled.
nx, ny, nz = shape
q = np.stack(np.meshgrid(np.arange(nx), np.arange(ny), np.arange(nz), indexing="ij"), -1).astype(np.float32)
px = 6                                                             # pixels per cell
for a, d in zip(args.a, disp):
    x = (q + d).reshape(-1, 3)
    h, _, _ = np.histogram2d(x[:, 0] % nx, x[:, 1] % ny, bins=(nx * px, ny * px), range=((0, nx), (0, ny)))
    img = 1 - np.exp(-h * 0.5)
    Image.fromarray((img.T * 255).astype(np.uint8)).save(args.out / f"preview_a{a:.2f}.png")
print("wrote", args.out)
