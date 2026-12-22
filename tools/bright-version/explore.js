import { F } from '../field.js';

// Temporary: a panel to combine typefaces, colours and layouts on the real pages. Goes once they are picked; what is
// picked moves into cells.css. ?type=, ?colour= and ?layout= set a combination by address.
const AXES = {
  type: { unbounded: 'Unbounded', mona: 'Mona Sans', host: 'Host Grotesk', news: 'Newsreader' },
  colour: { petrol: 'Petrol', night: 'Night', orange: 'Orange', paper: 'Paper', blue: 'Animation as before' },
  matter: { ink: 'Ink', dye: 'Dye', relief: 'Relief' },
  ground: { down: 'Down the page', dense: 'Density', halo: 'Pointer', flat: 'Flat' },
  layout: { cells: 'Cells', index: 'Index', poster: 'Poster' },
};
// What the field multiplies onto its colours: the farthest matter, and the light around near and far cores
const TINTS = {
  blue: { far: [0.55, 0.75, 0.95], glow: [[1, 0.86, 0.74], [1, 0.36, 0.26]] },
  night: { far: [0.72, 0.72, 0.74], glow: [[1, 0.6, 0.38], [1, 0.4, 0.2]] },
  orange: { far: [0.8, 0.62, 0.56], glow: [[1, 0.8, 0.66], [1, 0.42, 0.24]] },
  petrol: { far: [0.6, 0.76, 0.86], glow: [[1, 0.6, 0.38], [1, 0.4, 0.2]] },
  paper: { far: [1, 1, 1], glow: [[1, 1, 1], [1, 1, 1]] },
};
// What stands in for the light effects on a light page, each on its own (F.paper). ?effects=bleed,shadow,grain or ?effects=none
const EFFECTS = { bleed: 'Bleeding colour', shadow: 'Shadows', grain: 'Dark grains' };
const root = document.documentElement, params = new URLSearchParams(location.search);
const panel = Object.assign(document.createElement('div'), { className: 'explore' });
function set(axis, id) {
  root.dataset[axis] = id;
  sessionStorage.setItem(`explore-${axis}`, id);
  if (axis === 'colour') { const t = TINTS[id]; F.volume.far = t.far; [F.glow.near, F.glow.far] = t.glow; }
  if (axis === 'colour' || axis === 'matter') window.__palette?.();
  for (const b of panel.querySelectorAll(`[data-axis="${axis}"]`)) b.setAttribute('aria-pressed', b.dataset.id === id);
}
panel.innerHTML = Object.entries(AXES).map(([axis, options]) => `<div role="group" aria-label="${axis}">${Object.entries(options).map(([id, label]) => `<button type="button" data-axis="${axis}" data-id="${id}">${label}</button>`).join('')}</div>`).join('');
const row = Object.assign(document.createElement('div'), { role: 'group', ariaLabel: 'effects', innerHTML: Object.entries(EFFECTS).map(([id, label]) => `<button type="button" data-effect="${id}">${label}</button>`).join('') });
panel.querySelector('[aria-label="matter"]').after(row);
let effects = (params.get('effects') ?? sessionStorage.getItem('explore-effects') ?? Object.keys(EFFECTS).join()).split(',');
const effect = () => { for (const b of row.children) { const on = effects.includes(b.dataset.effect); F.paper[b.dataset.effect] = +on; b.setAttribute('aria-pressed', on); } };
effect();
for (const [axis, options] of Object.entries(AXES)) {
  const asked = [params.get(axis), sessionStorage.getItem(`explore-${axis}`)].find((v) => v in options);
  set(axis, asked ?? Object.keys(options)[0]);
}
panel.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b?.dataset.effect) {
  const id = b.dataset.effect;
  effects = effects.includes(id) ? effects.filter((v) => v !== id) : [...effects, id];
  sessionStorage.setItem('explore-effects', effects); effect();
} else if (b) { set(b.dataset.axis, b.dataset.id); dispatchEvent(new Event('relayout')); } });
if (!params.has('bare')) document.body.append(panel);
