// <line-plot src="figures.json" name="spectrum"></line-plot>
// A plot of lines, areas and points, drawn as SVG at the width of the element. The file at `src` holds figures
// by name:
//   { x: { label, scale, domain }, y: { label, scale, domain }, series: [{ name, kind, color, x: [..], y: [..] }] }
//   scale    'log', or left out for a linear axis
//   domain   [lo, hi]; an end that is null or left out comes from the data
//   kind     'line' (default) · 'area': a line with a wash down to the axis · 'points' · 'ref': a dashed reference
//   color    1 to 4: a step of the ramp, for series with an order · 'accent' · left out: the main colour
// Pointing at the plot, or the arrow keys while it has the focus, reads every series at one x. The Table button
// shows all the numbers. Lines whose ends stand apart carry their name at the end; the others are in the legend.
// Colours are the custom properties --plot-* of the page (base.css); text takes --ink and --mute.

const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs = {}, text) => {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
};
const html = (tag, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
};

const files = new Map();
const load = (url) => {
  if (!files.has(url)) files.set(url, fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status} ${url}`)))));
  return files.get(url);
};

const TICK = '12px "Geist Mono", ui-monospace, monospace', LABEL = '13px "Mona Sans", Geist, system-ui, sans-serif';
const pen = document.createElement('canvas').getContext('2d');
const widthOf = (text, font) => { pen.font = font; return pen.measureText(text).width; };

const numbers = new Intl.NumberFormat('en-GB', { maximumSignificantDigits: 3 });
const fmt = (v) => (v == null || !Number.isFinite(v) ? '—' : numbers.format(v));
const colourOf = (s) => (s.kind === 'ref' ? 'var(--p-mute)' : s.color ? `var(--p-${s.color})` : 'var(--p-main)');
const isLog = (axis) => axis.scale === 'log';
const along = (axis) => (isLog(axis) ? Math.log10 : (v) => v);

/** Ticks of a linear axis: multiples of 1, 2 or 5 times a power of ten, about `want` of them. */
function linearTicks(lo, hi, want) {
  const raw = (hi - lo) / want, mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  const digits = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks = [];
  for (let i = Math.ceil(lo / step - 1e-9); i * step <= hi + step * 1e-9; i++) ticks.push(+(i * step).toFixed(12));
  return { step, major: ticks, minor: [], text: (v) => (v === 0 ? '0' : v.toFixed(digits)) };
}
/** Ticks of a logarithmic axis: the decades carry a label; a short axis also labels 2 and 5 times each. */
function logTicks(lo, hi) {
  const major = [], minor = [], short = Math.log10(hi / lo) < 2.2;
  for (let e = Math.floor(Math.log10(lo)); e <= Math.ceil(Math.log10(hi)); e++) {
    for (let m = 1; m < 10; m++) {
      const v = +(m * 10 ** e).toPrecision(12);
      if (v < lo * (1 - 1e-9) || v > hi * (1 + 1e-9)) continue;
      (m === 1 || (short && (m === 2 || m === 5)) ? major : minor).push(v);
    }
  }
  const powers = !short && major.some((v) => v >= 1e4 || v <= 1e-3);       // one style per axis
  return { major, minor, text: (v) => (powers ? ['10', String(Math.round(Math.log10(v)))] : String(+v.toPrecision(3))) };
}

function domainOf(series, key, axis, want) {
  let lo = Infinity, hi = -Infinity;
  for (const s of series) for (const v of s[key]) if (Number.isFinite(v) && (!isLog(axis) || v > 0)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  const [lo0, hi0] = axis.domain ?? [];
  if (isLog(axis)) { const pad = (hi / lo) ** 0.03; return [lo0 ?? lo / pad, hi0 ?? hi * pad]; }
  lo = lo0 ?? lo; hi = hi0 ?? hi;
  if (key === 'x') return [lo, hi];
  const { step } = linearTicks(lo, hi, want);                               // the value axis ends on a tick
  return [lo0 ?? Math.floor(lo / step + 1e-9) * step, hi0 ?? Math.ceil(hi / step - 1e-9) * step];
}

/** The value of a series at x: a sample, or for a line the point on the segment drawn between two samples. */
function valueAt(s, x, fx, fy, back) {
  const i = s.x.findIndex((v) => v >= x * (1 - 1e-12) - 1e-300);
  if (i < 0) return null;
  if (Math.abs(s.x[i] - x) <= Math.abs(x) * 1e-9) return s.y[i];
  if (s.kind === 'points' || i === 0) return null;
  const t = (fx(x) - fx(s.x[i - 1])) / (fx(s.x[i]) - fx(s.x[i - 1]));
  return back(fy(s.y[i - 1]) + t * (fy(s.y[i]) - fy(s.y[i - 1])));
}

const CSS = `
:host { display: block; position: relative; font: 14px/1.3 'Mona Sans', Geist, system-ui, sans-serif; color: var(--p-mute); outline: none;
  --p-ink: var(--ink, currentColor); --p-mute: var(--mute, currentColor); --p-surface: var(--plot-surface, Canvas);
  --p-grid: var(--plot-grid, color-mix(in srgb, currentColor 20%, transparent)); --p-axis: var(--plot-axis, color-mix(in srgb, currentColor 55%, transparent));
  --p-main: var(--plot-main, currentColor); --p-accent: var(--plot-accent, currentColor);
  --p-1: var(--plot-1, currentColor); --p-2: var(--plot-2, currentColor); --p-3: var(--plot-3, currentColor); --p-4: var(--plot-4, currentColor); }
:host(:focus-visible) .stage { outline: 2px solid var(--p-accent); outline-offset: 6px; border-radius: 4px; }
.head { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 18px; min-height: 30px; margin-bottom: 4px; }
.key { display: inline-flex; align-items: center; gap: 8px; }
.key svg { flex: none; width: 18px; height: 10px; overflow: visible; }
button { margin: 0 -11px 0 auto; padding: 7px 11px; border: 0; border-radius: 999px; background: none; color: inherit; font: inherit; cursor: pointer; }
button:hover, button[aria-pressed="true"] { color: var(--p-ink); }
button[aria-pressed="true"] { box-shadow: inset 0 0 0 1px var(--p-axis); }
.stage { position: relative; min-height: 250px; }
svg.plot { display: block; max-width: 100%; overflow: visible; touch-action: pan-y; }
text { fill: var(--p-mute); font: ${LABEL}; }
text.tick { font: ${TICK}; font-variant-numeric: tabular-nums; }
text.end { fill: var(--p-ink); }
.grid { stroke: var(--p-grid); } .axis { stroke: var(--p-axis); }
.line { fill: none; stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.ref { fill: none; stroke-width: 1.5; stroke-dasharray: 6 4; }
.wash { stroke: none; opacity: .1; }
.dot { stroke: var(--p-surface); stroke-width: 2; }
.cross { stroke: var(--p-axis); }
.tip { position: absolute; top: 0; left: 0; z-index: 2; display: grid; gap: 5px; padding: 10px 12px; border-radius: 10px; pointer-events: none; white-space: nowrap;
  background: var(--p-surface); box-shadow: 0 0 0 1px var(--p-axis), 0 8px 24px var(--plot-shadow, transparent); }
.tip[hidden] { display: none; }
.tip .row { display: grid; grid-template-columns: 18px auto 1fr; align-items: center; gap: 8px; }
.tip .row svg { width: 18px; height: 10px; overflow: visible; }
.tip b { color: var(--p-ink); font-weight: 500; font-variant-numeric: tabular-nums; }
.scroll { max-height: 380px; overflow: auto; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { padding: 7px 0 7px 18px; text-align: right; white-space: nowrap; border-bottom: 1px solid var(--p-grid); }
th { position: sticky; top: 0; background: var(--p-surface); font-weight: 500; }
td { color: var(--p-ink); }
th:first-child, td:first-child { padding-left: 0; text-align: left; }
.none { padding: 20px 0; }
`;

/** A short piece of a series as it is drawn: the key in the legend and in the readout. */
function keyOf(s) {
  const k = svg('svg', { viewBox: '0 0 18 10', 'aria-hidden': 'true' });
  if (s.kind === 'points') k.append(svg('circle', { cx: 9, cy: 5, r: 4.5, fill: colourOf(s) }));
  else k.append(svg('path', { d: 'M1 5H17', class: s.kind === 'ref' ? 'ref' : 'line', stroke: colourOf(s) }));
  return k;
}

class LinePlot extends HTMLElement {
  static observedAttributes = ['src', 'name'];
  #figure = null;
  #table = false;
  #frame = 0;
  #read = null;          // points the readout at an x; set by the last drawing
  #sizes = new ResizeObserver(() => this.#queue());

  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>${CSS}</style><div class="head"></div><div class="stage"></div>`;
    this.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, Home: -Infinity, End: Infinity }[e.key];
      if (e.key === 'Escape') this.#read?.(null);
      if (step && this.#read) { this.#read({ step }); e.preventDefault(); }
    });
    this.addEventListener('blur', () => this.#read?.(null));
  }
  connectedCallback() {
    this.tabIndex = 0;
    this.#sizes.observe(this);
    document.fonts?.ready.then(() => this.#queue());     // label widths are measured in the page's fonts
    this.#load();
  }
  disconnectedCallback() { this.#sizes.disconnect(); cancelAnimationFrame(this.#frame); }
  attributeChangedCallback() { if (this.isConnected) this.#load(); }

  async #load() {
    const src = this.getAttribute('src'), name = this.getAttribute('name');
    if (!src) return;
    try {
      this.#figure = (await load(new URL(src, document.baseURI).href))[name] ?? null;
      if (!this.#figure) throw new Error(`no figure "${name}" in ${src}`);
    } catch (e) {
      console.warn(e);
      this.shadowRoot.querySelector('.stage').replaceChildren(html('p', { className: 'none', textContent: 'The data of this plot did not load.' }));
      return;
    }
    this.#draw();
  }
  #queue() { cancelAnimationFrame(this.#frame); this.#frame = requestAnimationFrame(() => this.#draw()); }

  #draw() {
    const fig = this.#figure, W = Math.floor(this.clientWidth);
    if (!fig || W < 60) return;
    const root = this.shadowRoot, head = root.querySelector('.head'), stage = root.querySelector('.stage');
    const H = Math.round(Math.min(430, Math.max(250, W * 0.58)));
    const top = 30, bottom = H - 46;
    const marks = fig.series.filter((s) => s.kind !== 'ref');
    const lines = fig.series.filter((s) => s.kind !== 'points');

    const [y0, y1] = domainOf(fig.series, 'y', fig.y, Math.max(3, Math.round((bottom - top) / 62)));
    const ty = isLog(fig.y) ? logTicks(y0, y1) : linearTicks(y0, y1, Math.max(3, Math.round((bottom - top) / 62)));
    const tickWidth = (t) => (Array.isArray(t) ? widthOf(t[0], TICK) + widthOf(t[1], TICK) * 0.8 : widthOf(t, TICK));
    const left = Math.ceil(Math.max(...ty.major.map((v) => tickWidth(ty.text(v)))) + 12);
    const fy = along(fig.y), py = (v) => bottom - (fy(v) - fy(y0)) / (fy(y1) - fy(y0)) * (bottom - top);

    // Names at the ends of the lines, if every mark is a line and the ends stand apart; else the legend has them.
    const [x0, x1] = domainOf(fig.series, 'x', fig.x);
    const ends = marks.map((s) => py(s.y.at(-1))).sort((a, b) => a - b);
    const named = marks.length > 1 && marks.every((s) => s.kind !== 'points' && s.x.at(-1) === marks[0].x.at(-1))
      && ends.every((y, i) => i === 0 || y - ends[i - 1] >= 15);
    const right = W - (named ? Math.ceil(Math.max(...marks.map((s) => widthOf(s.name, LABEL))) + 12) : 14);
    const fx = along(fig.x), px = (v) => left + (fx(v) - fx(x0)) / (fx(x1) - fx(x0)) * (right - left);
    const tx = isLog(fig.x) ? logTicks(x0, x1) : linearTicks(x0, x1, Math.max(3, Math.round((right - left) / 110)));

    // Legend and the switch to the table.
    const listed = named ? fig.series.filter((s) => s.kind === 'ref') : fig.series.length > 1 ? fig.series : [];
    const toggle = html('button', { type: 'button', textContent: 'Table' });
    toggle.setAttribute('aria-pressed', this.#table);
    toggle.addEventListener('click', () => { this.#table = !this.#table; this.#draw(); });
    head.replaceChildren(...listed.map((s) => html('span', { className: 'key' }, keyOf(s), s.name)), toggle);

    this.#read = null;
    if (this.#table) return stage.replaceChildren(this.#tableOf(fig));

    const g = svg('svg', { class: 'plot', viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img',
      'aria-label': `${fig.y.label} against ${fig.x.label}: ${fig.series.map((s) => s.name).join(', ')}` });
    const tick = (t, attrs) => {
      const e = svg('text', { class: 'tick', ...attrs });
      if (Array.isArray(t)) e.append(t[0], svg('tspan', { dy: -5, 'font-size': 9.5 }, t[1])); else e.textContent = t;
      return e;
    };
    g.append(svg('text', { x: 0, y: 12 }, fig.y.label), svg('text', { x: (left + right) / 2, y: H - 6, 'text-anchor': 'middle' }, fig.x.label));
    for (const v of ty.major) g.append(svg('path', { class: 'grid', d: `M${left} ${py(v)}H${right}` }), tick(ty.text(v), { x: left - 10, y: py(v) + 4, 'text-anchor': 'end' }));
    for (const v of ty.minor) g.append(svg('path', { class: 'axis', d: `M${left} ${py(v)}h4` }));
    g.append(svg('path', { class: 'axis', d: `M${left} ${bottom}H${right}` }));
    for (const v of tx.major) g.append(svg('path', { class: 'axis', d: `M${px(v)} ${bottom}v5` }), tick(tx.text(v), { x: px(v), y: bottom + 20, 'text-anchor': 'middle' }));
    for (const v of tx.minor) g.append(svg('path', { class: 'axis', d: `M${px(v)} ${bottom}v3` }));

    const ok = (s, i) => Number.isFinite(s.x[i]) && Number.isFinite(s.y[i]) && (!isLog(fig.x) || s.x[i] > 0) && (!isLog(fig.y) || s.y[i] > 0);
    const path = (s) => s.x.map((_, i) => i).filter((i) => ok(s, i)).map((i, n) => `${n ? 'L' : 'M'}${px(s.x[i]).toFixed(1)} ${py(s.y[i]).toFixed(1)}`).join('');
    for (const s of fig.series.filter((s) => s.kind === 'area')) {
      g.append(svg('path', { class: 'wash', fill: colourOf(s), d: `${path(s)}L${px(s.x.at(-1)).toFixed(1)} ${bottom}L${px(s.x[0]).toFixed(1)} ${bottom}Z` }));
    }
    for (const s of [...lines.filter((s) => s.kind === 'ref'), ...lines.filter((s) => s.kind !== 'ref')]) {
      g.append(svg('path', { class: s.kind === 'ref' ? 'ref' : 'line', stroke: colourOf(s), d: path(s) }));
    }
    for (const s of fig.series.filter((s) => s.kind === 'points')) {
      for (let i = 0; i < s.x.length; i++) if (ok(s, i)) g.append(svg('circle', { class: 'dot', cx: px(s.x[i]), cy: py(s.y[i]), r: 5, fill: colourOf(s) }));
    }
    if (named) for (const s of marks) g.append(svg('text', { class: 'end', x: right + 8, y: py(s.y.at(-1)) + 4 }, s.name));

    // Readout: a hairline at the sample nearest to the pointer, a dot on every series, and their values.
    const xs = [...new Set(fig.series.flatMap((s) => s.x))].filter((v) => v >= x0 && v <= x1).sort((a, b) => a - b);
    const back = isLog(fig.y) ? (v) => 10 ** v : (v) => v;
    const cross = svg('path', { class: 'cross', visibility: 'hidden' });
    const dots = fig.series.map((s) => svg('circle', { class: 'dot', r: 4.5, fill: colourOf(s), visibility: 'hidden' }));
    const tip = html('div', { className: 'tip', hidden: true });
    g.append(cross, ...dots);
    let at = -1;
    this.#read = (to) => {
      if (to === null) { at = -1; tip.hidden = true; for (const e of [cross, ...dots]) e.setAttribute('visibility', 'hidden'); return; }
      if ('step' in to) at = Math.min(xs.length - 1, Math.max(0, at < 0 ? (to.step > 0 ? 0 : xs.length - 1) : at + to.step));
      else at = xs.reduce((best, v, i) => (Math.abs(px(v) - to.x) < Math.abs(px(xs[best]) - to.x) ? i : best), 0);
      const x = xs[at], values = fig.series.map((s) => valueAt(s, x, fx, fy, back));
      cross.setAttribute('d', `M${px(x)} ${top}V${bottom}`);
      cross.setAttribute('visibility', 'visible');
      dots.forEach((d, i) => {
        const shown = values[i] != null && fig.series[i].kind !== 'points';      // the points are drawn already
        d.setAttribute('visibility', shown ? 'visible' : 'hidden');
        if (shown) { d.setAttribute('cx', px(x)); d.setAttribute('cy', py(values[i])); }
      });
      tip.replaceChildren(
        html('span', {}, `${fig.x.label} `, html('b', { textContent: fmt(x) })),
        ...fig.series.map((s, i) => html('span', { className: 'row' }, keyOf(s), html('b', { textContent: fmt(values[i]) }), s.name)),
      );
      tip.hidden = false;
      const w = tip.offsetWidth, room = px(x) + 14 + w <= W;
      tip.style.translate = `${Math.max(0, room ? px(x) + 14 : px(x) - 14 - w)}px ${top + 4}px`;
    };
    const point = (e) => { const box = g.getBoundingClientRect(); this.#read({ x: (e.clientX - box.left) * W / box.width }); };
    g.addEventListener('pointermove', point);
    g.addEventListener('pointerdown', point);
    g.addEventListener('pointerleave', () => this.#read?.(null));
    stage.replaceChildren(g, tip);
  }

  /** Every number of the figure: one row per x, one column per series. */
  #tableOf(fig) {
    const xs = [...new Set(fig.series.flatMap((s) => s.x))].sort((a, b) => a - b);
    const cell = (tag, text) => html(tag, { textContent: text });
    const rows = xs.map((x) => html('tr', {}, cell('td', fmt(x)), ...fig.series.map((s) => { const i = s.x.indexOf(x); return cell('td', fmt(i < 0 ? null : s.y[i])); })));
    const table = html('table', {},
      html('caption', { textContent: fig.y.label, style: 'text-align: left; padding-bottom: 8px' }),
      html('thead', {}, html('tr', {}, cell('th', fig.x.label), ...fig.series.map((s) => cell('th', s.name)))),
      html('tbody', {}, ...rows));
    return html('div', { className: 'scroll' }, table);
  }
}

if (!customElements.get('line-plot')) customElements.define('line-plot', LinePlot);
