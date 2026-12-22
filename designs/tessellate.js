// Cells with a given area each. A power diagram of the sites whose weights are adjusted until every cell has the
// area asked for, while the sites move to the centroids of their cells: semi-discrete optimal transport, the
// method that is used to trace the matter of today's universe back to where it started.

/** The part of a convex polygon where nx x + ny y <= c. */
export function cut(poly, nx, ny, c) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], a = nx * p[0] + ny * p[1] - c, b = nx * q[0] + ny * q[1] - c;
    if (a <= 0) out.push(p);
    if ((a < 0 && b > 0) || (a > 0 && b < 0)) { const t = a / (a - b); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
  }
  return out;
}
/** Area and centroid. */
export function measure(poly) {
  let A = 0, x = 0, y = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length], k = p[0] * q[1] - q[0] * p[1];
    A += k; x += (p[0] + q[0]) * k; y += (p[1] + q[1]) * k;
  }
  return Math.abs(A) < 1 ? { area: 0, x: 0, y: 0 } : { area: A / 2, x: x / (3 * A), y: y / (3 * A) };
}

/** sites: [{ x, y, w }] in a W x H box. wide: how much wider than tall the cells are. */
export function diagram(sites, W, H, { gap = 0, wide = 1.3 } = {}) {
  const k = 1 / (wide * wide);
  return sites.map((s) => {
    let poly = [[0, 0], [W, 0], [W, H], [0, H]];
    for (const o of sites) {
      if (o === s) continue;
      const nx = (o.x - s.x) * k, ny = o.y - s.y, L = Math.hypot(nx, ny) || 1e-6;
      poly = cut(poly, nx / L, ny / L, ((o.x * o.x - s.x * s.x) * k + o.y * o.y - s.y * s.y + s.w - o.w) / 2 / L - gap / 2);
      if (!poly.length) break;
    }
    return poly;
  });
}
/** Whether a point lies in a polygon of a diagram. */
export const holds = (poly, x, y) => poly.length > 2 && poly.every((p, i) => { const q = poly[(i + 1) % poly.length]; return (q[0] - p[0]) * (y - p[1]) >= (q[1] - p[1]) * (x - p[0]); });
/** One step towards the areas asked for. Returns the largest error, as a share of the area. held: a site that stays where
 *  it is, so that its cell grows around it. */
export function relax(sites, areas, W, H, { wide = 1.3, move = 0.2, rate = 0.45, held = -1 } = {}) {
  let worst = 0;
  diagram(sites, W, H, { wide }).forEach((poly, i) => {
    const s = sites[i], m = measure(poly), miss = areas[i] - m.area;
    worst = Math.max(worst, Math.abs(miss) / areas[i]);
    s.w += rate * miss;
    if (m.area && i !== held) { s.x += move * (m.x - s.x); s.y += move * (m.y - s.y); }
  });
  return worst;
}
/** n sites in reading order, a little off the grid so that no two rows line up. */
export function seeds(n, W, H, columns) {
  const rows = Math.ceil(n / columns), out = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / columns), inRow = Math.min(columns, n - r * columns);
    out.push({ x: W * ((i % columns) + 0.5 + (r % 2 ? 0.2 : -0.2)) / inRow, y: H * (r + 0.5 + 0.16 * Math.sin(2.4 * i)) / rows, w: 0 });
  }
  return out;
}
/** A convex polygon with every edge moved inwards by d. */
export function inset(poly, d) {
  const turn = Math.sign(measure(poly).area);
  return poly.reduce((out, p, i) => {
    const q = poly[(i + 1) % poly.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 1e-3) return out;
    const nx = turn * (q[1] - p[1]) / L, ny = -turn * (q[0] - p[0]) / L;      // outwards
    return cut(out, nx, ny, nx * p[0] + ny * p[1] - d);
  }, poly);
}
/** The core of a polygon: what is left r inside its edges, with r at most `radius` and less where the polygon is small. */
export function coreOf(poly, radius) {
  for (let r = radius; r > 1; r *= 0.7) { const core = inset(poly, r); if (core.length > 2 && Math.abs(measure(core).area) > 4) return { core, r }; }
  return null;
}
/** Everything within r of a core, as an SVG path: its corners are arcs. Two of these from one core run side by side. */
export function around(core, r) {
  const f = (v) => v.toFixed(1), edges = core.flatMap((p, i) => {
    const q = core[(i + 1) % core.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 0.01) return [];
    const x = r * (q[1] - p[1]) / L, y = r * (p[0] - q[0]) / L;             // outwards: the corners go clockwise
    return [[`${f(p[0] + x)} ${f(p[1] + y)}`, `${f(q[0] + x)} ${f(q[1] + y)}`]];
  }), arc = `A${f(r)} ${f(r)} 0 0 1 `;
  return edges.length ? `M${edges.map(([from, to]) => `${from}L${to}`).join(arc)}${arc}${edges[0][0]}Z` : '';
}
