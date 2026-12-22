// The grounds between two sections: sweeps through the colours of the field, in folds, each drawn once as a picture and laid
// over the place where they meet (cells.css). `dusk` leads from the white of an article down to the work listed below it,
// `flow` from the work down to the white of About, through the same colours.
// All grounds have a grain, which also hides the steps between neighbouring colours. It is mixed in as an overlay: a colour
// gets stronger or lighter instead of greyer, and white stays almost as it is. The sweeps are drawn with their grain, the
// flat grounds get theirs as a repeated picture: --grain-web for the blue, which has less of it, and --grain-white.

const root = document.documentElement, style = getComputedStyle(root);
const rgb = (name) => { const hex = style.getPropertyValue(`--c-${name}`).trim(); return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const deep = rgb('deep'), petrol = rgb('petrol'), teal = rgb('teal'), orange = rgb('orange'), cream = rgb('cream'), white = rgb('white');
const { sin, exp, PI, max, min, round } = Math;

// Places on the scales, 0 to END, each with its colour and the strength of the grain there, [r, g, b, grain]. Blue and
// orange never meet: mixed they are brown, so cream lies between them.
const GRAIN = 34, CALM = 14, END = 3.1;
const web = mix(deep, petrol, 0.6), sea = mix(petrol, teal, 0.42);
const dusk = [[0, white], [0.5, cream], [0.95, orange], [1.25, orange], [1.65, cream], [2, teal], [2.4, sea], [END, web]].map(([at, c]) => [at, [...c, c === web ? CALM : GRAIN]]);
const SCALES = { dusk, flow: dusk.map(([at, c]) => [END - at, c]).reverse() };
const colour = (scale, t) => {
  const i = scale.findIndex(([at]) => at > t);
  if (i < 1) return scale.at(i)[1];               // before the first place, or past the last
  const [a, from] = scale[i - 1], [b, to] = scale[i], s = (t - a) / (b - a);
  return mix(from, to, s * s * (3 - 2 * s));
};
/** The place on the scale at a point of a sweep; x to the right, y down, both 0..1. It starts and ends flat. Narrow screens
 *  show the middle `part`, down to half of it, so that the folds do not get steep. */
const partShown = () => max(0.5, min(1, root.clientWidth / 1100));
function placeAt(x, y, part) {
  x = 0.5 + (x - 0.5) * part;
  const depth = y + 0.1 * sin(2 * PI * (0.85 * x + 0.12) + 1.5 * y) + 0.045 * sin(3.8 * PI * x - 3 * y + 2) - 0.2;
  return depth / (0.19 + 0.08 * sin(1.4 * PI * x + 0.5)) + 14 * max(0, y - 0.7) ** 2 - 14 * max(0, 0.3 - y) ** 2;
}
/** The height of the sweeps in units of --fade, the part of `flow` that lies in the work. The same number is in cells.css. */
export const REACH = 2.2;
/** Whether dark text has a higher contrast than white at a point of a sweep. */
export const isLight = (name, x, y) => {
  const [r, g, b] = colour(SCALES[name], placeAt(x, y, partShown())).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18;
};

// Noise with a variance of 1. Random values one pixel wide look like dust. Mixed with their neighbours they form grains about
// two pixels wide, and taking off a wider mix keeps those from clumping into spots. It is repeated: its edges fit together.
const TILE = 512, wrap = (i) => i & (TILE - 1);
const dust = Float32Array.from({ length: TILE ** 2 }, () => Math.random() + Math.random() + Math.random() - 1.5);
const near = [-2, -1, 0, 1, 2].flatMap((y) => [-2, -1, 0, 1, 2].map((x) => ({ x, y, weight: exp(-(x * x + y * y) / 0.98) - 0.25 * exp(-(x * x + y * y) / 3.38) })));
const unit = 2 / Math.hypot(...near.map((n) => n.weight));
const noise = dust.map((_, i) => unit * near.reduce((sum, n) => sum + n.weight * dust[wrap((i >> 9) + n.y) * TILE + wrap(i + n.x)], 0));

/** Draws a picture and gives it to the styles as --name; at(x, y) is a pixel, packed. It is handed over as a bitmap file,
 *  a header and the bare pixels: compressing this much noise takes the browser seconds and saves little. */
const files = {};
function picture(name, width, height, at) {
  const header = new DataView(new ArrayBuffer(54)), pixels = new Uint32Array(width * height);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++) pixels[i++] = at(x, y);
  header.setUint16(0, 0x424d);                                                  // "BM"
  for (const [at, value] of [[2, 54 + pixels.byteLength], [10, 54], [14, 40], [18, width], [22, -height], [34, pixels.byteLength]]) header.setInt32(at, value, true);       // sizes; a negative height means from the top down
  header.setUint16(26, 1, true); header.setUint16(28, 32, true);                // one plane, 32 bits a pixel
  URL.revokeObjectURL(files[name]);
  files[name] = URL.createObjectURL(new Blob([header, pixels], { type: 'image/bmp' }));
  root.style.setProperty(`--${name}`, `url(${files[name]})`);
}
const pack = (r, g, b) => (255 << 24 | round(r) << 16 | round(g) << 8 | round(b)) >>> 0;
const greyOf = (strength, n) => max(0, min(255, 127.5 + strength * n));
const overlay = (v, grey) => (v < 127.5 ? 2 * v * grey / 255 : 255 - 2 * (255 - v) * (255 - grey) / 255);
for (const [name, strength] of [['grain-web', CALM], ['grain-white', GRAIN]]) picture(name, TILE, TILE, (x, y) => { const grey = greyOf(strength, noise[y * TILE + x]); return pack(grey, grey, grey); });

// A sweep looks its pixels up in a table: STEPS places on the scale, and for each the colour under LEVELS values of the noise, -4 to 4
const STEPS = 1024, LEVELS = 64;
const tables = Object.fromEntries(Object.entries(SCALES).map(([name, scale]) => {
  const table = new Uint32Array((STEPS + 1) * LEVELS);
  for (let i = 0; i <= STEPS; i++) {
    const [r, g, b, strength] = colour(scale, END * i / STEPS);
    for (let k = 0; k < LEVELS; k++) { const grey = greyOf(strength, 8 * (k + 0.5) / LEVELS - 4); table[i * LEVELS + k] = pack(overlay(r, grey), overlay(g, grey), overlay(b, grey)); }
  }
  return [name, table];
}));
const levels = Uint8Array.from(noise, (n) => max(0, min(LEVELS - 1, (n + 4) / 8 * LEVELS)));
// All pictures are shown at half their size, so the sweeps are drawn anew when their size on the page changes
const size = Object.assign(document.createElement('i'), { ariaHidden: 'true', style: 'position: fixed; inset: 0 0 auto; height: var(--high); visibility: hidden; pointer-events: none' });
document.body.append(size);
let wait;
new ResizeObserver(() => {
  clearTimeout(wait);
  wait = setTimeout(() => {
    const width = round(2 * size.clientWidth), height = round(2 * size.getBoundingClientRect().height), part = partShown();
    for (const [name, table] of Object.entries(tables)) picture(name, width, height, (x, y) => table[max(0, min(STEPS, round(STEPS / END * placeAt(x / width, y / height, part)))) * LEVELS + levels[wrap(y) * TILE + wrap(x)]]);
  }, wait ? 150 : 0);
}).observe(size);
