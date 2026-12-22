// The ground between the cells in the colours of the animation: the density scale of the field as it is at a = 1
// (ramp() in field.js), from its darkest colour to its brightest. What the scale stands for is set by data-ground:
//   down   the place on the page: dark where the animation ends, white where the next section starts
//   dense  how closely the cells are packed. Small cells, and cells pushed aside by a larger one, are warm
//   halo   the distance to the cell pointed at
//   flat   nothing: one colour
const COLOURS = ['void', 'deep', 'petrol', 'rust', 'red', 'orange', 'amber', 'cream', 'white'];
const SPANS = [[0, 0.14], [0.14, 0.27], [0.27, 0.39], [0.39, 0.47], [0.47, 0.57], [0.69, 0.83], [0.83, 0.92], [0.92, 1]];      // where each colour after the first moves in
const STEPS = 255, TEXEL = 14;             // TEXEL: page px per pixel of the density picture

/** The scale as STEPS + 1 colours. --g-<name> is a colour for the page only, --f-<name> the field's, --c-<name> the palette's. */
function scale() {
  const styles = getComputedStyle(document.documentElement);
  const colours = COLOURS.map((name) => {
    const hex = ['g', 'f', 'c'].map((k) => styles.getPropertyValue(`--${k}-${name}`).trim()).find(Boolean);
    return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  });
  return Array.from({ length: STEPS + 1 }, (_, i) => SPANS.reduce((c, [a, b], k) => {
    const x = Math.min(1, Math.max(0, (i / STEPS - a) / (b - a))), s = x * x * (3 - 2 * x);
    return c.map((v, j) => v + (colours[k + 1][j] - v) * s);
  }, colours[0]));
}
/** CSS colour stops for the scale between two of its tones. */
const stops = (lut, from, to) => Array.from({ length: 41 }, (_, i) => `rgb(${lut[Math.round((from + (to - from) * i / 40) * STEPS)].map(Math.round).join(' ')}) ${i * 2.5}%`).join(', ');

/** The ground of a .cells element. paint(sites) follows the layout, aim(site) the cell pointed at. */
export function ground(box) {
  const kind = document.documentElement.dataset.ground ?? 'flat';
  if (kind === 'flat') return { paint() {}, aim() {} };
  const toc = box.classList.contains('toc'), host = toc ? box : box.parentElement, lut = scale();
  const el = document.createElement(kind === 'dense' ? 'canvas' : 'div');
  el.className = `ground ${kind}`;
  el.style.setProperty('--scale', kind === 'halo' ? stops(lut, 0.88, 0) : stops(lut, 0, 1));
  host.prepend(el);
  const offset = () => (toc ? [0, 0] : [box.offsetLeft, box.offsetTop]);

  const paint = (sites) => {
    const [left, top] = offset();
    el.style.setProperty('--left', `${left}px`); el.style.setProperty('--top', `${top}px`);
    if (kind !== 'dense') return;
    const w = Math.max(2, Math.ceil(host.clientWidth / TEXEL)), h = Math.max(2, Math.ceil(host.clientHeight / TEXEL));
    if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
    // The density of the sites, over a distance of about half a cell, in units of their mean density
    const area = box.clientWidth * box.clientHeight / sites.length, reach = 0.3 * area;
    const fall = (n, at) => Float32Array.from({ length: n }, (_, i) => Math.exp(-(((i + 0.5) * TEXEL - at) ** 2) / (2 * reach)));
    const across = sites.map((s) => fall(w, left + s.x)), down = sites.map((s) => fall(h, top + s.y));
    const g = el.getContext('2d'), picture = g.createImageData(w, h), unit = area / (2 * Math.PI * reach);
    for (let y = 0, at = 0; y < h; y++) for (let x = 0; x < w; x++, at += 4) {
      let sum = 0;
      for (let i = 0; i < sites.length; i++) sum += across[i][x] * down[i][y];
      const c = lut[Math.round(Math.min(1, Math.max(0, 0.4 + 0.42 * Math.log2(sum * unit + 1e-6))) * STEPS)];
      picture.data[at] = c[0]; picture.data[at + 1] = c[1]; picture.data[at + 2] = c[2]; picture.data[at + 3] = 255;
    }
    g.putImageData(picture, 0, 0);
  };
  const aim = (site, area) => {
    if (kind !== 'halo') return;
    el.classList.toggle('on', !!site);
    if (!site) return;
    const [left, top] = offset();
    el.style.setProperty('--x', `${left + site.x}px`); el.style.setProperty('--y', `${top + site.y}px`); el.style.setProperty('--r', `${1.8 * Math.sqrt(area)}px`);
  };
  return { paint, aim };
}
