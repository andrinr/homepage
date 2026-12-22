"""Write a lattice of bytes in three resolutions, small enough to load on a phone.

Called by export.py. By itself it converts an older export, one shuffled file of all particles:

    python pack.py ../../data/fit-256

Writes <name>-quarter.bin, <name>-half.bin and <name>-full.bin: the lattice averaged over 4^3 and 2^3 sites, and as it
is. Each file holds one plane after the other (3 displacements per saved scale factor, then the density), in lattice
order, and is compressed with gzip. Neighbours on the lattice moved almost alike, so instead of a value a plane has the
difference to what its neighbours predict: the differences along x, y and z, one after the other, modulo 256. The page
undoes them by adding up along the three axes (particles.js).
"""
import gzip
import json
import pathlib
import sys

import numpy as np

LEVELS = {"quarter": 4, "half": 2, "full": 1}


def write(planes, dest, name):
    """planes: (n, nx, ny, nz), int8 values as uint8 except for the last plane"""
    for level, f in LEVELS.items():
        out = []
        for i, p in enumerate(planes):
            v = p if i == len(planes) - 1 else p.view(np.int8)
            if f > 1:
                nx, ny, nz = v.shape
                v = np.rint(v.reshape(nx // f, f, ny // f, f, nz // f, f).astype(np.float32).mean((1, 3, 5))).astype(v.dtype)
            r = v.astype(np.int16)
            for axis in range(3):
                r = np.diff(r, axis=axis, prepend=0)
            out.append(r.astype(np.uint8).tobytes())
        data = gzip.compress(b"".join(out), 9, mtime=0)
        (dest / f"{name}-{level}.bin").write_bytes(data)
        print(f"{name}-{level}: {len(data) / 1e6:.2f} MB")


if __name__ == "__main__":
    path = pathlib.Path(sys.argv[1])
    meta = json.loads(path.with_suffix(".json").read_text())
    n, stride = int(np.prod(meta["shape"])), meta["keyframes"] * 3 + 1
    q = np.fromfile(path.with_suffix(".bin"), np.uint8).reshape(-1, stride)
    assert len(q) == n, "the file has to hold the whole lattice"
    if meta["perm"]:
        bits, mul, m, h = meta["perm"]["bits"], [np.uint64(x) for x in meta["perm"]["mul"]], np.uint64(n - 1), np.arange(n, dtype=np.uint64)
        h = (h * mul[0]) & m
        h ^= h >> np.uint64(bits // 2 + 1)
        h = (h * mul[1]) & m
        h ^= h >> np.uint64(bits // 2 - 1)
        h = (h * mul[2]) & m
        lattice = np.empty_like(q)
        lattice[h.astype(np.int64)] = q
        q = lattice
    write(np.ascontiguousarray(q.T).reshape(stride, *meta["shape"]), path.parent, path.name)
