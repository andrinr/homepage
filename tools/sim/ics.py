"""Initial conditions from explicit white noise, shared by run.py, shape.py and compare.py.

jaxpm.pm.linear_field draws white noise w(x) ~ N(0, 1) from a PRNG key and shapes it with sqrt(P(k)).
Here the noise is an array, so single Fourier modes of it can be set:

  draw(seed, shape)          the noise linear_field draws for PRNGKey(seed) on that mesh
  transplant(w, w_base)      give w the modes that it shares with w_base: same large scales at any resolution
  low_modes(box, lmin)       integer wavevectors with wavelength >= lmin, one of each +-m pair
  mode_field(m, c, shape)    real field with Fourier coefficients c at m (numpy fftn convention)
  constrain(w, modes)        replace the saved low-k modes of w (modes.npz from shape.py)
  noise(seed, shape, modes)  the noise for a run, at any resolution of the same box
  linear_field_from(w, ..)   the body of jaxpm.pm.linear_field after the draw

Wavevector m has integer components in units of 2 pi / box length per axis. Mesh node j sits at j / n of the
box, so a mode is the same plane wave at every resolution; its white-noise coefficient scales as the square
root of the number of mesh cells (unnormalised FFT).
"""
import jax
import jax.numpy as jnp
import jax_cosmo as jc
import numpy as np
from jaxpm.distributed import fft3d, ifft3d
from jaxpm.kernels import fftk
from jaxpm.pm import growth_factor


def setup():
    """Cosmology and linear power spectrum, as in run.py."""
    cosmo = jc.Planck15()
    k = jnp.logspace(-4, 1.5, 512)
    pk = jc.power.linear_matter_power(cosmo, k)
    cosmo._workspace = {}                                          # jax_cosmo's growth cache lacks the entries JaxPM needs
    growth_factor(cosmo, jnp.atleast_1d(1.0))                      # fill JaxPM's cache outside jit, with concrete values
    return cosmo, lambda x: jnp.interp(x.reshape(-1), k, pk).reshape(x.shape)


def draw(seed, shape):
    return np.asarray(jax.random.normal(jax.random.PRNGKey(seed), tuple(int(s) for s in shape), dtype=float))


def transplant(w, w_base):
    if w.shape == w_base.shape:
        return w_base.copy()
    W, Wb = np.fft.fftn(w.astype(np.float64)), np.fft.fftn(w_base.astype(np.float64))
    idx = []
    for n, nb in zip(w.shape, w_base.shape):
        h = min(n, nb) // 2 - 1                                    # |m_i| <= h: on both meshes, below both Nyquist planes
        idx.append(np.r_[0:h + 1, -h:0])
    W[np.ix_(*idx)] = Wb[np.ix_(*idx)] * (w.size / w_base.size) ** 0.5
    return np.fft.ifftn(W).real.astype(np.float32)


def low_modes(box, lmin):
    r = [np.arange(-int(L // lmin), int(L // lmin) + 1) for L in box]
    m = np.stack(np.meshgrid(*r, indexing="ij"), -1).reshape(-1, 3)
    k2 = ((m / np.asarray(box, float)) ** 2).sum(1)                # (1 / wavelength)^2
    m = m[(k2 > 0) & (k2 <= 1 / lmin ** 2 * (1 + 1e-9))]
    half = (m[:, 2] > 0) | ((m[:, 2] == 0) & (m[:, 1] > 0)) | ((m[:, 2] == 0) & (m[:, 1] == 0) & (m[:, 0] > 0))
    return m[half]


def mode_field(m, c, shape):
    D = np.zeros(tuple(shape), np.complex128)
    D[m[:, 0], m[:, 1], m[:, 2]] = c
    D[-m[:, 0], -m[:, 1], -m[:, 2]] = np.conj(c)
    return np.fft.ifftn(D).real


def constrain(w, modes):
    """w with the saved low-k modes: w + field of (new - old) coefficients. Zero phase shift returns w bit for bit.
    Raises if w does not carry the old coefficients, e.g. because the PRNG stream differs on this machine."""
    m = modes["m"]
    s = (w.size / np.prod(modes["shape_lo"])) ** 0.5
    W = np.fft.fftn(w.astype(np.float64))[m[:, 0], m[:, 1], m[:, 2]]
    err = np.abs(W - modes["amp0"] * s).max() / np.abs(modes["amp0"] * s).max()
    if err > 1e-3:
        raise SystemExit(f"the noise for seed {int(modes['seed'])} does not match modes.npz (relative error {err:.2g})")
    return w + mode_field(m, (modes["amp"] - modes["amp0"]) * s, w.shape).astype(np.float32)


def noise(seed, shape, modes=None):
    """White noise for a run. With modes: the large scales of the base draw (modes['shape_base']) at any
    resolution of the same box, and the saved low-k modes on top."""
    shape = tuple(int(s) for s in shape)
    if modes is None:
        return draw(seed, shape)
    base = tuple(int(s) for s in modes["shape_base"])
    w = draw(seed, shape) if shape == base else transplant(draw(seed, shape), draw(seed, base))
    return constrain(w, modes)


def linear_field_from(w, mesh, box, pk):
    field = fft3d(w)
    kvec = fftk(field)
    kmesh = sum((kk / box[i] * mesh[i]) ** 2 for i, kk in enumerate(kvec)) ** 0.5
    pkmesh = pk(kmesh) * (mesh[0] * mesh[1] * mesh[2]) / (box[0] * box[1] * box[2])
    return ifft3d(field * jnp.sqrt(pkmesh))


def torus_frame(tilt_deg):
    """Axis of the torus (z tilted about x) and two unit vectors spanning its plane."""
    t = np.deg2rad(tilt_deg)
    axis = np.array([0.0, np.sin(t), np.cos(t)])
    e1 = np.array([1.0, 0.0, 0.0])
    return axis, e1, np.cross(axis, e1)


def torus_coords(x, box, centre, major, tilt_deg):
    """For points x (Mpc/h) in a periodic box: distance from the torus' centre circle, azimuth around its
    axis, and the coordinates (in plane, in plane, along the axis) relative to the centre."""
    axis, e1, e2 = torus_frame(tilt_deg)
    box = np.asarray(box, float)
    v = x - np.asarray(centre, float)
    v = v - box * np.round(v / box)                                # nearest periodic image
    h = v @ axis
    a, b = v @ e1, v @ e2
    return np.sqrt((np.hypot(a, b) - major) ** 2 + h ** 2), np.arctan2(b, a), (a, b, h)


# Capital letters as polylines on a cell 1 wide and 1.5 high: the centre lines of their strokes.
LETTERS = {
    "A": [[(0.0, 0.0), (0.5, 1.5), (1.0, 0.0)], [(0.183, 0.55), (0.817, 0.55)]],
    "R": [[(0.0, 0.0), (0.0, 1.5), (0.6, 1.5), (0.88, 1.32), (0.88, 0.93), (0.6, 0.75), (0.0, 0.75)], [(0.45, 0.75), (1.0, 0.0)]],
}


def text_lines(text, size, gap=0.45):
    """Centre lines of a word, as polylines in the plane of the shape (Mpc/h), centred on the origin.
    size: width of one letter; a letter is 1.5 times as high; gap: space between letters in letter widths."""
    width = len(text) + gap * (len(text) - 1)
    lines = []
    for i, ch in enumerate(text):
        for line in LETTERS[ch]:
            lines.append([[(i * (1 + gap) + u - width / 2) * size, (v - 0.75) * size] for u, v in line])
    return lines


def line_points(lines, chunk, step=0.5):
    """Points every `step` along the polylines, the number of the sector each belongs to (a polyline is cut
    into pieces about `chunk` long), and the total length."""
    pts, ids, total, first = [], [], 0.0, 0
    for line in lines:
        line = np.asarray(line, float)
        seg = np.hypot(*np.diff(line, axis=0).T)
        n = max(1, int(round(seg.sum() / chunk)))
        at = np.arange(0.0, seg.sum() + 1e-9, step)
        ends = np.concatenate([[0.0], np.cumsum(seg)])
        pts.append(np.stack([np.interp(at, ends, line[:, 0]), np.interp(at, ends, line[:, 1])], -1))
        ids.append(first + np.minimum((at / seg.sum() * n).astype(int), n - 1))
        total += seg.sum(); first += n
    return np.concatenate(pts), np.concatenate(ids), total


def shape_coords(x, box, g, sectors=12):
    """For points x (Mpc/h) in a periodic box and a shape g (a torus, or strokes in a plane): distance from
    the centre line, sector number, coordinates (in plane, in plane, along the axis), number of sectors."""
    if g["kind"] == "torus":
        d, az, abh = torus_coords(x, box, g["centre"], g["major"], g["tilt_deg"])
        return d, np.floor((az + np.pi) / (2 * np.pi) * sectors).astype(int) % sectors, abh, sectors
    from scipy.spatial import cKDTree
    pts, ids, _ = line_points(g["lines"], g["chunk"])
    axis, e1, e2 = torus_frame(g["tilt_deg"])
    box = np.asarray(box, float)
    v = x - np.asarray(g["centre"], float)
    v = v - box * np.round(v / box)
    a, b, h = v @ e1, v @ e2, v @ axis
    d, j = cKDTree(pts).query(np.stack([a, b], -1))
    return np.hypot(d, h), ids[j], (a, b, h), int(ids.max()) + 1


def shape_depth(g):
    """How far the shape reaches along z on either side of its centre, tube included."""
    reach = g["major"] if g["kind"] == "torus" else max(abs(b) for line in g["lines"] for _, b in line)
    return reach * np.sin(np.radians(g["tilt_deg"])) + 2 * g["tube"]
