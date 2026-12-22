// The colours of the sweeps between two sections (flow.js) and where they lie. Used by the page and by the worker that
// draws the sweeps (paint.js).
const { sin, PI, max } = Math;
export const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Places on the scales, 0 to END, each with its colour and the strength of the grain there, [r, g, b, grain]. Blue and
// orange never meet: mixed they are brown, so cream lies between them.
export const GRAIN = 34, CALM = 14, END = 3.1;
/** The two scales, made of the colours of the palette. */
export const scalesOf = ({ deep, petrol, teal, orange, cream, white }) => {
  const web = mix(deep, petrol, 0.6), sea = mix(petrol, teal, 0.42);
  const dusk = [[0, white], [0.5, cream], [0.95, orange], [1.25, orange], [1.65, cream], [2, teal], [2.4, sea], [END, web]].map(([at, c]) => [at, [...c, c === web ? CALM : GRAIN]]);
  return { dusk, flow: dusk.map(([at, c]) => [END - at, c]).reverse() };
};
/** The colour and the grain at a place on a scale. */
export const colour = (scale, t) => {
  const i = scale.findIndex(([at]) => at > t);
  if (i < 1) return scale.at(i)[1];               // before the first place, or past the last
  const [a, from] = scale[i - 1], [b, to] = scale[i], s = (t - a) / (b - a);
  return mix(from, to, s * s * (3 - 2 * s));
};
/** The place on the scale at a point of a sweep; x to the right, y down, both 0..1. It starts and ends flat. Narrow screens
 *  show the middle `part`, so that the folds do not get steep. */
export function placeAt(x, y, part) {
  x = 0.5 + (x - 0.5) * part;
  const depth = y + 0.1 * sin(2 * PI * (0.85 * x + 0.12) + 1.5 * y) + 0.045 * sin(3.8 * PI * x - 3 * y + 2) - 0.2;
  return depth / (0.19 + 0.08 * sin(1.4 * PI * x + 0.5)) + 14 * max(0, y - 0.7) ** 2 - 14 * max(0, 0.3 - y) ** 2;
}
