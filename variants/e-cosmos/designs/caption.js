// The label of a cell: the cell itself, smaller by a margin, cut off above the words and on one side of them. The lines
// share one left edge and end where the cell does; the words stand as low as they fit.
import { coreOf, cut, measure } from './tessellate.js';

export const CORNER = 26;        // px, the radius of the corners of a cell
const RIM = 9;                   // px from the edge of the cell to that of the label, the same all along
const STEEP = 0.5;               // edges more than 30 degrees from the horizontal are sides that the lines run along; the others are floor and ceiling

/** The edges of a convex polygon moved inwards by d, as half planes nx x + ny y <= c. */
function wallsOf(poly, d) {
  const turn = Math.sign(measure(poly).area);
  return poly.flatMap((p, i) => {
    const q = poly[(i + 1) % poly.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (L < 1e-3) return [];
    const nx = turn * (q[1] - p[1]) / L, ny = -turn * (q[0] - p[0]) / L;
    return [{ nx, ny, c: nx * p[0] + ny * p[1] - d, side: Math.abs(nx) > STEEP }];
  });
}
/** What the sides leave between two heights: [left, right]. */
function between(walls, y0, y1) {
  let l = -Infinity, r = Infinity;
  for (const w of walls) {
    if (!w.side) continue;
    const a = (w.c - w.ny * y0) / w.nx, b = (w.c - w.ny * y1) / w.nx;
    if (w.nx > 0) r = Math.min(r, a, b); else l = Math.max(l, a, b);
  }
  return [l, r];
}
/** The line of a given height that starts at y: { x0, r, end }, its start, the side of the cell and the end of the words. */
function room(walls, y, high, most, from) {
  const [l, r] = between(walls, y + 0.15 * high, y + 0.85 * high), x0 = Math.max(l, from);
  return { x0, r, end: Math.min(r, x0 + most) + 0.5 };
}
/** How many words go on each line so that little is missing on every one of them, the last included. length: that of
 *  the nth line. Returns null if a word is too long. */
function breaks(words, space, length) {
  const known = new Map();
  const from = (i, n) => {               // the best way to set the words from i on, starting with line n
    if (i === words.length) return { cost: 0, counts: [] };
    const key = i * 64 + n;
    if (known.has(key)) return known.get(key);
    let best = null, wide = -space;
    for (let k = i; k < words.length && n < 40; k++) {
      wide += space + words[k].wide;
      const spare = length(n) - wide;
      if (spare < 0) break;
      const rest = from(k + 1, n + 1), cost = rest && rest.cost + (spare / Math.max(1, k - i)) ** 2;
      if (rest && (!best || cost < best.cost)) best = { cost, counts: [k + 1 - i, ...rest.counts] };
    }
    known.set(key, best);
    return best;
  };
  return from(0, 0)?.counts ?? null;
}
/** Breaks the blocks into lines from y down, none longer than `most` and none starting left of `from`. Returns the lines
 *  and how far they reach, or null if they do not fit. */
function along(blocks, walls, y, most, from = -Infinity) {
  const lines = [];
  for (const { words, high, space, gap, fill, tail = 0 } of blocks) {
    y += gap;
    const top = y, sides = [], side = (n) => sides[n] ??= room(walls, top + n * high, high, most, from);
    const counts = fill ? breaks(words, space, (n) => { const { x0, end } = side(n); return end - x0; }) : null;
    if (fill && !counts) return null;
    for (let i = 0, n = 0; i < words.length; y += high, n++) {
      const { x0, r, end } = side(n), first = i;
      let x = x0 - space;
      for (; i < words.length && (counts ? i - first < counts[n] : x + space + words[i].wide <= end); i++) x += space + words[i].wide;
      if (i === first) return null;
      if (tail && i === words.length - tail && i - first > 1) x -= space + words[--i].wide;        // the end does not stand on a line of its own
      for (const w of walls) if (!w.side && Math.max(w.nx * x0, w.nx * x) + w.ny * (w.ny > 0 ? y + high : y) > w.c) return null;
      lines.push({ words: words.slice(first, i), x0, x, r, y, high, space, fill, tail: i === words.length ? tail : 0 });
    }
  }
  return { lines, left: Math.min(...lines.map((v) => v.x0)), right: Math.max(...lines.map((v) => v.x)) };
}
/** The same with one left edge for all lines. */
function set(blocks, walls, y, most, from) {
  let text = along(blocks, walls, y, most, from);
  while (text) {
    const at = Math.max(...text.lines.map((v) => v.x0));
    if (at - text.left < 0.5) break;
    text = along(blocks, walls, y, most, at);
  }
  return text;
}
/** The place of every word; the last `tail` words of a block stand at the side of the label, `edge` or the slanted one.
 *  Also the corners of the lines, and what is missing on the shortest line of a block to `fill`, px. */
function spread(lines, edge) {
  const put = [], corners = [];
  let short = 0;
  for (const { words, x0, x, r, y, high, space, fill, tail } of lines) {
    const slack = Math.max(0, Math.min(r, edge) - x);
    let at = x0;
    words.forEach((w, i) => {
      if (tail && i === words.length - tail) at += slack;
      put.push([w.el, at, y, w.scale]);
      at += w.wide + space;
    });
    for (const v of [y + 0.15 * high, y + 0.85 * high]) corners.push([x0, v], [tail ? x + slack : x, v]);
    if (fill) short = Math.max(short, slack);
  }
  return { put, corners, short };
}
/** How far a point is from a convex polygon; 0 inside. */
function distance(poly, [x, y]) {
  let near = Infinity, inside = true;
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], ex = q[0] - p[0], ey = q[1] - p[1], dx = x - p[0], dy = y - p[1];
    const t = Math.min(1, Math.max(0, (dx * ex + dy * ey) / (ex * ex + ey * ey || 1)));
    near = Math.min(near, Math.hypot(dx - t * ex, dy - t * ey));
    if (ex * dy - ey * dx < 0) inside = false;
  });
  return inside ? 0 : near;
}
/** The label for a cell. blocks: [{ words: [{ el, wide, scale }], high, space, gap, fill, tail }], the height of a line, the
 *  width of a space, the room above the block in px, whether its lines are to be about equally long, and how many of its
 *  words stand at the other side of the label. most: the longest line. was: the side
 *  the label was on. pad: px from the edge of the label to the words. search: whether shorter lines are tried too, for
 *  the length at which they fill best. Returns null if the words do not fit, else { put: [[el, x, y, scale]], most, side, r, core,
 *  shape, top, edge }: the label is what lies within r of `shape`, which is the core of the cell cut at `top` and, on one
 *  side, at `edge` (null: not cut there). */
export function caption(cell, blocks, most, was, { pad = 14, search = false } = {}) {
  const walls = wallsOf(cell, RIM + pad), ys = cell.map((p) => p[1]), low = Math.max(...ys) - RIM, high = Math.min(...ys) + RIM;
  const long = blocks.map((b) => b.words.reduce((a, w) => a + w.wide + b.space, -b.space));
  const tallOf = (wide) => blocks.reduce((a, b, i) => a + b.gap + b.high * Math.ceil(long[i] / wide), 0);        // the least the words need
  const cores = [[1, 28], [0.7, 28], [0.4, Infinity]].map(([k, rise]) => ({ ...coreOf(cell, k * CORNER), rise }));       // smaller corners where that keeps the label low
  const make = (side, most, top, { core, r: round }) => {
    const wide = Math.min(most, Math.max(...long)), tall = tallOf(wide);
    const text = set(blocks, walls, top + pad, most, side === 'right' ? between(walls, top + pad, top + pad + tall)[1] - wide : undefined);
    if (!text) return null;
    const r = round - RIM, xs = core.map((p) => p[0]);
    let shape = cut(core, 0, -1, -top - r), edge = null;
    // A strip of the picture beside the label, unless it would be a sliver
    if (side === 'left' && Math.max(...xs) + r - text.right > pad + 34) shape = cut(shape, 1, 0, (edge = text.right + pad - r));
    if (side === 'right' && text.left - Math.min(...xs) + r > pad + 34) shape = cut(shape, -1, 0, -(edge = text.left - pad + r));
    const area = shape.length > 2 ? Math.abs(measure(shape).area) : 0, { put, corners, short } = spread(text.lines, side === 'left' && edge !== null ? text.right : Infinity);
    return area > 4 && corners.every((p) => distance(shape, p) < r - 2) ? { put, most, short, rows: text.lines.filter((v) => v.fill).length, side, r, core, shape, top: top + r, edge, area } : null;
  };
  const on = (side, most) => {
    const start = low - 2 * pad - tallOf(most);
    if (start < high) return null;
    let first = start;                   // where the words alone fit
    while (first > high && !set(blocks, walls, first + pad, most)) first -= 4;
    for (const c of cores) {
      if (!c.core || c.r <= RIM + 3) continue;
      for (let top = start; top > high && top > first - c.rise; top -= 4) {
        const found = make(side, most, top, c);
        if (found) return make(side, most, top + 2, c) ?? found;
      }
    }
    return null;
  };
  const within = (most) => {
    const left = on('left', most), right = on('right', most);
    if (!left || !right || right.edge === null) return left ?? right;       // over the whole width, the words start at the left
    const kept = was === 'right' ? right : left, other = was === 'right' ? left : right;
    return other.area < 0.75 * kept.area ? other : kept;             // it changes sides only for a clearly smaller label
  };
  if (!search) return within(most);
  const either = (most) => { const right = on('right', most); return [on('left', most), right?.edge == null ? null : right]; };
  // Small, with lines of about one length, and not a long text in a narrow column
  const looks = (c) => c.short / 12 + c.area / 25000 + 0.7 * Math.max(0, c.rows - 6);
  return Array.from({ length: 9 }, (_, i) => either(most * (1 - 0.065 * i))).flat().reduce((a, c) => (c && (!a || looks(c) < looks(a)) ? c : a), null);
}
/** A label between its closed and its open form: every side goes straight from its place in the one to that in the other,
 *  and none beyond the margin to the cell. s: 0 closed, 1 open. Without a closed
 *  label it grows from the lowest point of the open one. Returns { shape, r }, see caption. */
export function morph(cell, closed, open, s) {
  if (!open || s <= 0) return closed;
  const whole = coreOf(cell, CORNER), a = closed ?? { shape: [open.shape.reduce((a, p) => (p[1] > a[1] ? p : a))], r: 1 };
  if (!whole) return closed;
  const reach = (poly, [x, y]) => Math.max(...poly.map((p) => x * p[0] + y * p[1])), r = a.r + (open.r - a.r) * s;
  const normals = (poly) => poly.flatMap((p, i) => { const q = poly[(i + 1) % poly.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); return L > 0.01 ? [[(q[1] - p[1]) / L, (p[0] - q[0]) / L]] : []; });
  let shape = [[-1e5, -1e5], [1e5, -1e5], [1e5, 1e5], [-1e5, 1e5]];
  for (const n of [...normals(a.shape), ...normals(open.shape)]) { const from = reach(a.shape, n) + a.r, to = reach(open.shape, n) + open.r; shape = cut(shape, ...n, from + (to - from) * s - r); }
  for (const n of normals(whole.core)) shape = cut(shape, ...n, reach(whole.core, n) + whole.r - RIM - r);
  return shape.length > 2 ? { shape, r } : closed;
}
