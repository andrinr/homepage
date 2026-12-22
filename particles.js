// A worker that unpacks the simulation (tools/sim/pack.py), so that the page answers while it does. It gets one file:
//   { file, shape, divide, keyframes, perm, count, coarse }
// file: the lattice averaged over divide^3 sites, compressed; shape: the full lattice; count: how many single particles are
// wanted. It sends back { shape, psi, rho, low, points, count }:
//   psi     per saved state, the displacement of every site of the file, 3 x int8, in lattice order
//   rho     the density at each of them
//   low     the displacement of the first state averaged over coarse^3 sites of the full lattice
//   points  the first `count` particles of the shuffled lattice: per state 3 x int8, then the density
onmessage = async ({ data: { file, shape: full, divide, keyframes: K, perm, count, coarse } }) => {
  const shape = full.map((n) => n / divide), [nx, ny, nz] = shape, n = nx * ny * nz, P = K * 3 + 1;
  const data = new Uint8Array(await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const planes = Array.from({ length: P }, (_, i) => data.subarray(i * n, (i + 1) * n));
  // A value is the sum of the differences before it, along each axis in turn
  for (const p of planes) {
    for (let i = 0; i < n; i++) if (i % nz) p[i] += p[i - 1];
    for (let x = 0, i = 0; x < nx; x++) { i += nz; for (let k = nz; k < ny * nz; k++, i++) p[i] += p[i - nz]; }
    for (let i = ny * nz; i < n; i++) p[i] += p[i - ny * nz];
  }
  const signed = planes.map((p, i) => (i < P - 1 ? new Int8Array(p.buffer, p.byteOffset, n) : p));

  const psi = Array.from({ length: K }, (_, k) => {
    const out = new Int8Array(n * 3), [a, b, c] = signed.slice(k * 3);
    for (let i = 0, o = 0; i < n; i++) { out[o++] = a[i]; out[o++] = b[i]; out[o++] = c[i]; }
    return out;
  });
  const rho = planes[P - 1].slice();

  const c = coarse / divide, cy = ny / c, cz = nz / c, sum = new Float32Array(n / c ** 3 * 3);
  for (let x = 0, i = 0; x < nx; x++) for (let y = 0; y < ny; y++) {
    const row = (Math.floor(x / c) * cy + Math.floor(y / c)) * cz;
    for (let z = 0; z < nz; z++) { const o = (row + Math.floor(z / c)) * 3; for (let j = 0; j < 3; j++) sum[o + j] += psi[0][i++]; }
  }
  const low = Int8Array.from(sum, (v) => Math.round(v / c ** 3));

  // The site of particle i, as in the vertex shader (field.js)
  const points = new Int8Array(count * P), mask = 2 ** perm.bits - 1, [m1, m2, m3] = perm.mul, s1 = (perm.bits >> 1) + 1, s2 = (perm.bits >> 1) - 1;
  // A site of the full lattice between the sites of the file: the two on either side of it, and the share of the second
  const between = shape.map((size, axis) => Array.from({ length: full[axis] }, (_, i) => {
    const at = (i + 0.5) / divide - 0.5, low = Math.floor(at);
    return [(low + size) % size, (low + 1) % size, at - low];
  }));
  for (let i = 0, o = 0; i < count; i++) {
    let h = Math.imul(i, m1) & mask;
    h ^= h >>> s1; h = Math.imul(h, m2) & mask; h ^= h >>> s2; h = Math.imul(h, m3) & mask;
    if (divide === 1) { for (const p of planes) points[o++] = p[h]; continue; }
    const x = between[0][Math.floor(h / (full[1] * full[2]))], y = between[1][Math.floor(h / full[2]) % full[1]], z = between[2][h % full[2]];
    for (const p of signed) {
      let v = 0;
      for (let k = 0; k < 8; k++) v += p[(x[k >> 2] * ny + y[k >> 1 & 1]) * nz + z[k & 1]] * (k >> 2 ? x[2] : 1 - x[2]) * (k >> 1 & 1 ? y[2] : 1 - y[2]) * (k & 1 ? z[2] : 1 - z[2]);
      points[o++] = Math.round(v);
    }
  }
  postMessage({ shape, psi, rho, low, points, count }, [...psi.map((p) => p.buffer), rho.buffer, low.buffer, points.buffer]);
};
