// Cells: the cosmic web as a layout. The dense web between the voids is the page's orange, the voids are the
// cards: every entry is a cell of one tessellation (tessellate.js), larger the newer it is. Pointing at a cell
// gives it more area and its neighbours make room; on a touch screen the cell in the middle of the screen has
// it. A post has its contents as a column of cells, each as large as its section is long. Nothing is drawn over the
// field: where it shows, it shows on its own. Cells are for the work and the contents; the rest is set plainly.
import { me, timeline, work, GROUPS, groupOf, icons, esc, to, button, cv, foot, landing, bodyOf, metaOf, postAt } from './kit.js';
import { reducedMotion } from '../../../shared/site.js';
import { diagram, relax, seeds, outline, chord } from './tessellate.js';
import { ground } from './ground.js';

const newest = Math.max(...work.map((p) => p.year));
const sizeOf = (p) => [1.45, 1.1][newest - p.year] ?? 0.8;
let filter = 'All';

const cell = (p) => `
  <a class="cell" ${to(p.href)} data-size="${sizeOf(p)}" data-group="${esc(groupOf(p))}">
    ${p.image ? `<img src="${esc(p.image)}" alt="" decoding="async">` : ''}
    <span class="tag"><b>${esc(p.title)}</b><i>${esc(p.kind)} ${p.year}</i><span class="more">${esc(p.text)}</span></span>
  </a>`;
// The timeline: one bar per entry on an axis of years. 'YYYY-MM' is a month; it starts with its first day and ends
// with its last. A bare year is the middle of that year, or the whole year if the entry has no other.
const now = new Date(), today = now.getFullYear() + (now.getMonth() + now.getDate() / 31) / 12;
const inYears = (d, end) => { const [y, m] = d.split('-').map(Number); return m ? y + (m - (end ? 0 : 1)) / 12 : y + 0.5; };
const spanOf = ({ from, to: until }) => (from === until ? [+from, +from + 1] : [inYears(from), until ? inYears(until, true) : today]);
const axis = [Math.floor(Math.min(...timeline.map((t) => spanOf(t)[0]))), Math.ceil(today)];
const onAxis = (y) => +((y - axis[0]) / (axis[1] - axis[0]) * 100).toFixed(2);
const bar = (t) => {
  const [a, b] = spanOf(t).map(onAxis);           // the words stand on the side of the bar with more room
  return `<li class="${a >= 100 - b ? 'before' : 'after'}" style="--a: ${a}%; --b: ${b}%"><a ${to(t.href)}><span class="what"><b>${esc(t.place)}</b> <span>${esc(t.text)}</span></span><span class="sr">, ${esc(t.date)}</span><i></i></a></li>`;
};
const about = () => `
  <section class="about" id="about" data-text>
    <h2>About</h2>
    <div class="col">
      ${me.bio.map((b) => `<p class="bio">${esc(b)}</p>`).join('')}
      <p class="links"><a class="btn solid" ${cv}>${esc(me.cv.label)} ${icons.down}</a>${button(me.links[0])}</p>
    </div>
    <div class="time">
      <div class="years" aria-hidden="true">${Array.from({ length: axis[1] - axis[0] }, (_, i) => `<span style="left: ${onAxis(axis[0] + i)}%">${axis[0] + i}</span>`).join('')}</div>
      <ol>${timeline.map(bar).join('')}</ol>
    </div>
  </section>`;

export const home = () => `
  ${landing('<p class="legend mono" data-legend></p>')}
  <section class="web" id="work">
    <div class="lead"><header><h2>Work</h2><div class="chips" role="group" aria-label="Filter work">${['All', ...GROUPS.map(([g]) => g)].map((g) => `<button type="button" data-filter="${esc(g)}" aria-pressed="${g === filter}">${esc(g)}</button>`).join('')}</div></header>
    <ol class="index">${work.map((p, i) => `<li data-group="${esc(groupOf(p))}"><a ${to(p.href)} data-cell="${i}"><b>${esc(p.title)}</b><i class="mono">${p.year}</i></a></li>`).join('')}</ol></div>
    <div class="cells" >${work.map(cell).join('')}</div>
  </section>
  ${about()}
  ${foot()}`;

/** The sections of a post, each with its length: characters, and 500 for a figure or a table. */
const sectionsOf = (p) => {
  const parts = p.body.split(/<h2>(.*?)<\/h2>/), out = [];
  for (let i = 1; i < parts.length; i += 2) out.push([parts[i], parts[i + 1].replace(/<[^>]*>/g, '').length + 500 * (parts[i + 1].match(/<figure|<line-plot|<table/g)?.length ?? 0)]);
  return out;
};
export const post = (slug) => {
  const { post: p, after } = postAt(slug), sections = sectionsOf(p), most = Math.max(...sections.map(([, n]) => n));
  return `
  <article class="post">
    <div class="open" data-field="0"></div>
    <header data-text><a class="back" href="#/work">← Work</a><h1>${esc(p.title)}</h1><p class="lede">${esc(p.summary)}</p><p class="meta mono">${metaOf(p)}</p></header>
    <div class="read" data-text>
      ${sections.length > 1 ? `<nav class="cells toc" aria-label="Sections">${sections.map(([t, n]) => `<button type="button" class="cell text" data-goto="${esc(t)}" data-size="${Math.max(0.35, n / most).toFixed(2)}"><span class="tag"><b>${t}</b></span></button>`).join('')}</nav>` : ''}
      ${bodyOf(p)}
    </div>
    ${after === p ? '' : `<a class="btn solid" href="#/post/${esc(after.slug)}">${esc(after.title)} ${icons.next}</a>`}
  </article>`;
};

const touch = matchMedia('(hover: none)');
const SETTLE = 200;       // ms the cells take to a new layout

/** Lays the children of a .cells element out and keeps them laid out. --area is the area of a cell of size 1 and
 *  --columns the width of a column; the element gets the height that takes. The contents of a post (.toc) share the
 *  height the element has, in one column. Returns { refresh, heat, stop }; `heat` gives a cell more room. */
function tessellation(box) {
  const items = [...box.children], tall = items[0].classList.contains('text'), column = box.classList.contains('toc');
  const setting = (name) => parseFloat(getComputedStyle(box).getPropertyValue(name));
  let rest = null, sites = null, W = 0, H = 0, hot = null, frame = 0;      // rest: the layout with no cell pointed at and no filter
  const solved = new Map(), under = ground(box);
  const areas = (hot, filter) => {
    const want = items.map((el) => +el.dataset.size * (el === hot ? (column ? 1.25 : touch.matches ? 2.3 : 1.9) : 1) * (filter === 'All' || !el.dataset.group || el.dataset.group === filter ? 1 : 0.22));
    const all = want.reduce((a, b) => a + b, 0);
    return want.map((v) => v / all * W * H);
  };
  const place = () => {
    under.paint(sites);
    diagram(sites, W, H, { gap: column ? 9 : Math.min(12, W / 60) }).forEach((poly, i) => {
      const el = items[i];
      if (poly.length < 3) { el.style.visibility = 'hidden'; return; }
      const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
      el.style.visibility = ''; el.style.clipPath = `path('${outline(poly, 26)}')`;
      if (el.firstElementChild.tagName === 'IMG') el.firstElementChild.style.cssText = `left:${x0}px;top:${y0}px;width:${w}px;height:${h}px`;
      // The label sits where the cell is wide: at its middle, or in its lower part under the picture.
      const tag = el.lastElementChild, at = y0 + h * (tall ? 0.5 : 0.7), c = [-26, 0, 26].map((d) => chord(poly, at + d)).filter(Boolean);
      const l = Math.max(...c.map((v) => v[0])), r = Math.min(...c.map((v) => v[1]));
      tag.style.left = `${(l + r) / 2}px`; tag.style.top = `${at}px`; tag.style.maxWidth = `${Math.max(60, (r - l) * 0.92)}px`;
    });
  };
  /** The layout for the cell pointed at and the filter. It always starts from the one at rest, so leaving a cell leads back to it. */
  const solve = () => {
    const key = `${items.indexOf(hot)} ${filter}`;
    if (!solved.has(key)) {
      const to = rest.map((s) => ({ ...s })), goal = areas(hot, filter);
      for (let i = 0; i < 160 && relax(to, goal, W, H, { move: 0.06, rate: 0.4 }) > 0.01; i++);
      solved.set(key, to);
    }
    return solved.get(key);
  };
  const run = () => {
    if (!rest) return;                            // not on screen, nothing laid out yet
    cancelAnimationFrame(frame);
    const from = sites, to = solve(), start = performance.now(), at = items.indexOf(hot);
    under.aim(to[at], areas(hot, filter)[at]);
    const step = (now) => {
      const t = reducedMotion() ? 1 : Math.min(1, Math.max(0, now - start) / SETTLE), k = 1 - (1 - t) ** 3, mix = (a, b) => a + (b - a) * k;
      sites = from.map((a, i) => ({ x: mix(a.x, to[i].x), y: mix(a.y, to[i].y), w: mix(a.w, to[i].w) }));
      place();
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  const fit = () => {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || (w === W && (!column || h === H))) return;
    W = w; H = column ? h : Math.round(items.reduce((a, el) => a + +el.dataset.size, 0) * Math.min(setting('--area'), W * W * 0.21) / W);
    if (!column) box.style.height = `${H}px`;
    rest = seeds(items.length, W, H, column ? 1 : Math.max(2, Math.round(W / setting('--columns'))));
    const goal = areas(null, 'All');
    for (let i = 0; i < 260; i++) relax(rest, goal, W, H);
    cancelAnimationFrame(frame); solved.clear();
    sites = solve();
    place();
  };
  fit();                                          // at once: a link to a section has to find it where it will be
  const resize = new ResizeObserver(fit);
  resize.observe(box);
  const heat = (el) => { if (el === hot) return; hot?.classList.remove('hot'); hot = el; hot?.classList.add('hot'); run(); box.dispatchEvent(new CustomEvent('heat', { detail: items.indexOf(el) })); };
  const point = (e) => { if (e.pointerType !== 'touch') heat(e.target.closest?.('.cell') ?? null); };
  const leave = (e) => { if (e.pointerType !== 'touch') heat(null); };
  box.addEventListener('pointerover', point); box.addEventListener('focusin', point); box.addEventListener('pointerleave', leave); box.addEventListener('focusout', leave);
  // Without a pointer that hovers: the cell nearest the middle of the screen, while the screen is over the cells.
  const middle = () => {
    if (!sites || !touch.matches || column) return;
    const y = 0.45 * innerHeight - box.getBoundingClientRect().top;
    if (y < 0 || y > H) return heat(null);
    const far = sites.map((s) => Math.abs(s.y - y) + 0.35 * Math.abs(s.x - W / 2)), near = Math.min(...far);
    if (!hot || far[items.indexOf(hot)] > near + 40) heat(items[far.indexOf(near)]);       // 40 px of play, so that two cells do not take turns
  };
  addEventListener('scroll', middle, { passive: true });
  return { refresh: run, heat: (i) => heat(items[i] ?? null), stop() { resize.disconnect(); cancelAnimationFrame(frame); removeEventListener('scroll', middle); } };
}
/** Wires a drawn view up; returns a function that undoes it. */
export function mount(view) {
  const parts = [...view.querySelectorAll('.cells')].map(tessellation);
  const pick = (e) => {
    const b = e.target.closest('[data-filter]');
    if (!b) return;
    filter = b.dataset.filter;
    for (const o of view.querySelectorAll('[data-filter]')) o.setAttribute('aria-pressed', o === b);
    for (const li of view.querySelectorAll('.index li')) li.classList.toggle('off', filter !== 'All' && li.dataset.group !== filter);
    parts.forEach((p) => p.refresh());
  };
  view.addEventListener('click', pick);
  // The list and the pictures point at each other
  const index = view.querySelector('.index');
  index?.addEventListener('pointerover', (e) => { if (e.pointerType !== 'touch') parts[0].heat(+(e.target.closest('a')?.dataset.cell ?? -1)); });
  index?.addEventListener('pointerleave', () => parts[0].heat(-1));
  view.querySelector('#work .cells')?.addEventListener('heat', (e) => index.querySelectorAll('a').forEach((a, i) => a.classList.toggle('on', i === e.detail)));
  return () => { parts.forEach((p) => p.stop()); view.removeEventListener('click', pick); };
}

/** #/writing is the work with the posts picked. */
export const section = (view, name) => { if (name === 'writing') view.querySelector('[data-filter="Writing"]')?.click(); };

export const solid = (view) => (view === 'home' ? innerHeight - 64 : 0.4 * innerHeight);
