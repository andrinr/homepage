// A worker that draws the grounds of the page (flow.js), so that the page answers while it does. It gets { scales } once
// and then { width, height, part } for every new size, and sends back { name, file } for each picture.
import { CALM, END, GRAIN, colour, placeAt } from './sweep.js';

const { exp, max, min, round } = Math;

// Noise with a variance of 1. Random values one pixel wide look like dust. Mixed with their neighbours they form grains about
// two pixels wide, and taking off a wider mix keeps those from clumping into spots. It is repeated: its edges fit together.
const TILE = 512, wrap = (i) => i & (TILE - 1);
const dust = Float32Array.from({ length: TILE ** 2 }, () => Math.random() + Math.random() + Math.random() - 1.5);
const near = [-2, -1, 0, 1, 2].flatMap((y) => [-2, -1, 0, 1, 2].map((x) => ({ x, y, weight: exp(-(x * x + y * y) / 0.98) - 0.25 * exp(-(x * x + y * y) / 3.38) })));
const unit = 2 / Math.hypot(...near.map((n) => n.weight));
const noise = dust.map((_, i) => unit * near.reduce((sum, n) => sum + n.weight * dust[wrap((i >> 9) + n.y) * TILE + wrap(i + n.x)], 0));

/** Draws a picture; at(x, y) is a pixel, packed. It is handed over as a bitmap file, a header and the bare pixels:
 *  compressing this much noise takes the browser seconds and saves little. */
function picture(name, width, height, at) {
  const header = new DataView(new ArrayBuffer(54)), pixels = new Uint32Array(width * height);
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++) pixels[i++] = at(x, y);
  header.setUint16(0, 0x424d);                                                  // "BM"
  for (const [at, value] of [[2, 54 + pixels.byteLength], [10, 54], [14, 40], [18, width], [22, -height], [34, pixels.byteLength]]) header.setInt32(at, value, true);       // sizes; a negative height means from the top down
  header.setUint16(26, 1, true); header.setUint16(28, 32, true);                // one plane, 32 bits a pixel
  postMessage({ name, file: new Blob([header, pixels], { type: 'image/bmp' }) });
}
const pack = (r, g, b) => (255 << 24 | round(r) << 16 | round(g) << 8 | round(b)) >>> 0;
const greyOf = (strength, n) => max(0, min(255, 127.5 + strength * n));
const overlay = (v, grey) => (v < 127.5 ? 2 * v * grey / 255 : 255 - 2 * (255 - v) * (255 - grey) / 255);

// A sweep looks its pixels up in a table: STEPS places on the scale, and for each the colour under LEVELS values of the noise, -4 to 4
const STEPS = 1024, LEVELS = 64;
const tableOf = (scale) => {
  const table = new Uint32Array((STEPS + 1) * LEVELS);
  for (let i = 0; i <= STEPS; i++) {
    const [r, g, b, strength] = colour(scale, END * i / STEPS);
    for (let k = 0; k < LEVELS; k++) { const grey = greyOf(strength, 8 * (k + 0.5) / LEVELS - 4); table[i * LEVELS + k] = pack(overlay(r, grey), overlay(g, grey), overlay(b, grey)); }
  }
  return table;
};
const levels = Uint8Array.from(noise, (n) => max(0, min(LEVELS - 1, (n + 4) / 8 * LEVELS)));

let tables = {};
addEventListener('message', ({ data: { scales, width, height, part } }) => {
  if (scales) {
    tables = Object.fromEntries(Object.entries(scales).map(([name, scale]) => [name, tableOf(scale)]));
    for (const [name, strength] of [['grain-web', CALM], ['grain-white', GRAIN]]) picture(name, TILE, TILE, (x, y) => { const grey = greyOf(strength, noise[y * TILE + x]); return pack(grey, grey, grey); });
  }
  if (width) for (const [name, table] of Object.entries(tables)) picture(name, width, height, (x, y) => table[max(0, min(STEPS, round(STEPS / END * placeAt(x / width, y / height, part)))) * LEVELS + levels[wrap(y) * TILE + wrap(x)]]);
});
