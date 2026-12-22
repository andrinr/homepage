// The grounds between two sections: sweeps through the colours of the field, in folds, each drawn once as a picture and laid
// over the place where they meet (cells.css). `dusk` leads from the white of an article down to the work listed below it,
// `flow` from the work down to the white of About, through the same colours (sweep.js).
// All grounds have a grain, which also hides the steps between neighbouring colours. It is mixed in as an overlay: a colour
// gets stronger or lighter instead of greyer, and white stays almost as it is. The sweeps are drawn with their grain, the
// flat grounds get theirs as a repeated picture: --grain-web for the blue, which has less of it, and --grain-white.
// A worker draws all of them (paint.js).
import { colour, placeAt, scalesOf } from './sweep.js';

const root = document.documentElement, style = getComputedStyle(root);
const rgb = (name) => { const hex = style.getPropertyValue(`--c-${name}`).trim(); return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); };
const scales = scalesOf(Object.fromEntries(['deep', 'petrol', 'teal', 'orange', 'cream', 'white'].map((name) => [name, rgb(name)])));
/** The part of a sweep that is shown: all of it on a wide screen, down to half on a narrow one. */
const partShown = () => Math.max(0.5, Math.min(1, root.clientWidth / 1100));
/** The height of the sweeps in units of --fade, the part of `flow` that lies in the work. The same number is in cells.css. */
export const REACH = 2.2;
/** Whether dark text has a higher contrast than white at a point of a sweep. */
export const isLight = (name, x, y) => {
  const [r, g, b] = colour(scales[name], placeAt(x, y, partShown())).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.18;
};

const files = {}, painter = new Worker(new URL('./paint.js', import.meta.url), { type: 'module' });
painter.addEventListener('message', ({ data: { name, file } }) => {
  URL.revokeObjectURL(files[name]);
  files[name] = URL.createObjectURL(file);
  root.style.setProperty(`--${name}`, `url(${files[name]})`);
});
painter.postMessage({ scales });
// All pictures are shown at half their size, so the sweeps are drawn anew when their size on the page changes
const size = Object.assign(document.createElement('i'), { ariaHidden: 'true', style: 'position: fixed; inset: 0 0 auto; height: var(--high); visibility: hidden; pointer-events: none' });
document.body.append(size);
let wait;
new ResizeObserver(() => {
  clearTimeout(wait);
  wait = setTimeout(() => painter.postMessage({ width: Math.round(2 * size.clientWidth), height: Math.round(2 * size.getBoundingClientRect().height), part: partShown() }), wait ? 150 : 0);
}).observe(size);
