// Cells: the cosmic web as a layout. The voids are the cards: every entry of the work is a cell of one tessellation
// (tessellate.js), larger the newer it is, and the web between them is the ground of the page, which turns from petrol
// to white where About starts (flow.js). Pointing at a cell gives it more area and its neighbours make room; on a touch
// screen the first tap does that, and the second follows the link. Everything else is set plainly: a post is an article
// on white with its contents beside it.
import { me, timeline, work, GROUPS, groupsOf, icons, esc, to, external, button, cv, foot, landing, bodyOf, sectionsOf, metaOf, postAt } from './kit.js';
import { reducedMotion } from '../../../shared/site.js';
import { diagram, relax, seeds, coreOf, around } from './tessellate.js';
import { isLight, REACH } from './flow.js';
import { caption, morph, CORNER } from './caption.js';

const newest = Math.max(...work.map((p) => p.year));
const sizeOf = (p) => [1.45, 1.1][newest - p.year] ?? 0.8;
let filter = 'All';
const outside = (el) => filter !== 'All' && !!el.dataset.groups && !el.dataset.groups.split('|').includes(filter);        // not of the group picked

// Every word is an element of its own, and after them comes a space, to be measured: caption.js sets them in lines
const words = (text) => `${text.split(' ').map((w) => `<span>${esc(w)}</span>`).join('')}<span class="space"> </span>`;
const cell = (p) => `
  <a class="cell" ${to(p.href)} aria-label="${esc(`${p.title}, ${p.kind} ${p.when}. ${p.text}`)}" data-size="${sizeOf(p)}" data-groups="${esc(groupsOf(p).join('|'))}">
    ${p.image ? `<img src="${esc(p.image)}" alt="" decoding="async">` : ''}
    <span class="tag" aria-hidden="true"><b>${words(p.title)}<span class="go">${external(p.href) ? icons.out : icons.next}</span></b><i><span>${esc(p.kind)}</span><span>${esc(p.when)}</span><span class="space"> </span></i><span class="more">${words(p.text)}</span></span>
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
  return `<li class="${a >= 100 - b ? 'before' : 'after'}${t.to ? '' : ' now'}" style="--a: ${a}%; --b: ${b}%"><a ${t.href ? to(t.href) : ''}><span class="what"><b>${esc(t.place)}</b> <span>${esc(t.text)}</span></span><span class="sr">, ${esc(t.date)}</span><i></i></a></li>`;
};
const about = () => `
  <section class="about" id="about" data-text>
    <h2>About</h2>
    <div class="col">
      ${me.bio.map((b) => `<p class="bio">${b}</p>`).join('')}
      <ul class="bio">${me.highlights.map((h) => `<li>${h}</li>`).join('')}</ul>
      <p class="bio">${me.freeTime}</p>
      <p class="links"><a class="btn solid" ${cv}>${esc(me.cv.label)} ${icons.down}</a>${button(me.links[0])}</p>
    </div>
    <div class="time">
      <div class="years" aria-hidden="true">${Array.from({ length: axis[1] - axis[0] }, (_, i) => `<span style="left: ${onAxis(axis[0] + i)}%">${axis[0] + i}</span>`).join('')}</div>
      <ol>${timeline.map(bar).join('')}</ol>
    </div>
  </section>`;

export const home = () => `
  ${landing()}
  <section class="web" id="work">
    <div class="lead"><header><h2>Work</h2><div class="chips" role="group" aria-label="Filter work">${['All', ...GROUPS.map(([g]) => g)].map((g) => `<button type="button" data-filter="${esc(g)}" aria-pressed="${g === filter}">${esc(g)}</button>`).join('')}</div></header>
    <ol class="index">${work.map((p, i) => `<li data-groups="${esc(groupsOf(p).join('|'))}"><a ${to(p.href)} data-cell="${i}"><b>${esc(p.title)}</b><i class="mono">${p.when}</i></a></li>`).join('')}</ol></div>
    <div class="cells" >${work.map(cell).join('')}</div>
  </section>
  ${about()}
  ${foot()}`;

const goto = (name) => `<button type="button" data-goto="${esc(name)}">${name}</button>`;
/** The contents of an article: its sections, and the parts of the one being read. */
const contents = (sections) => `<nav class="toc" aria-label="Sections"><ul>${sections.map(({ name, parts }) => `<li>${goto(name)}${parts.length ? `<div class="parts"><ul>${parts.map((part) => `<li>${goto(part)}</li>`).join('')}</ul></div>` : ''}</li>`).join('')}</ul></nav>`;
const card = (p) => `
  <li><a ${to(p.href)}><span class="pic">${p.image ? `<img src="${esc(p.image)}" alt="" loading="lazy" decoding="async">` : ''}</span><b>${esc(p.title)}</b><i class="mono"><span>${esc(p.kind)}</span><span>${esc(p.when)}</span></i></a></li>`;
/** An article: its title on the field, then the text on white with the contents beside it, and four other entries. */
export const post = (slug) => {
  const p = postAt(slug), sections = sectionsOf(p);
  const more = work.filter((w) => w.title !== p.title).sort((a, b) => (b.kind === 'Post') - (a.kind === 'Post')).slice(0, 4);       // other posts first, then the newest
  return `
  <article class="post">
    <header class="open" data-field="0"><h1>${esc(p.title)}</h1></header>
    <div class="read" data-text>
      <aside>
        <p class="meta mono">${metaOf(p).map((m) => `<span>${esc(m)}</span>`).join('')}</p>
        ${sections.length > 1 ? contents(sections) : ''}
      </aside>
      <div class="text"><p class="lede">${esc(p.summary)}</p>${bodyOf(p)}</div>
    </div>
    <footer class="next" data-text>
      <div><h2>More work</h2><a class="btn" href="#/work">All ${work.length} entries ${icons.next}</a></div>
      <ol>${more.map(card).join('')}</ol>
    </footer>
  </article>`;
};

const SETTLE = 200;       // ms the cells take to a new layout
const OPEN = 340, CLOSE = 260;       // ms a label takes to open and to close
const LARGER = 1.3;       // the title of an open label over that of a closed one

/** Lays the children of a .cells element out and keeps them laid out. --area is the area of a cell of size 1 and
 *  --columns the width of a column; the element gets the height that takes. Returns { refresh, heat, close, stop }; `heat` gives a cell more room, `close` takes
 *  it back from one opened by a tap. */
function tessellation(box) {
  const items = [...box.children];
  const setting = (name) => parseFloat(getComputedStyle(box).getPropertyValue(name));
  let rest = null, full = 0, least = 0;           // the layout with no cell pointed at and no filter, its height, and the height the list beside the cells needs
  let sites = null, W = 0, H = 0, hot = null, frame = 0;
  let cells = [];                                 // as they are drawn
  // How far the label of every cell is open, and the open form it goes to or comes from
  const growth = items.map(() => ({ from: 0, to: 0, since: -Infinity, done: true })), opened = [];
  const timeOf = ({ to, since }) => (reducedMotion() ? 1 : Math.min(1, (performance.now() - since) / (to ? OPEN : CLOSE)));
  const grown = (i) => { const g = growth[i], t = timeOf(g); return g.from + (g.to - g.from) * (1 - (1 - t) ** 3); };
  const turn = (el, to) => { const i = items.indexOf(el); if (i >= 0) growth[i] = { from: grown(i), to, since: performance.now() }; };
  let tapped = false;                             // the cell was opened by a finger, and stays open until the next tap
  const solved = new Map(), sides = [], gap = () => Math.min(12, W / 60), unit = () => Math.min(setting('--area'), W * W * 0.21);
  const size = (el) => +el.dataset.size, sum = (list) => list.reduce((a, b) => a + b, 0);
  /** The area of every cell and the height they fill. most: how much of its room the open cell gets. */
  const areas = (most = 1) => {
    const one = W * full / sum(items.map(size)), off = items.map(outside);
    let area = items.map((el) => size(el) * one), h = full;
    if (off.includes(true)) {
      // A group is picked: its entries get somewhat larger, the others small. Beside the list they share the height it needs.
      area = area.map((v, i) => v * (off[i] ? 0.06 : least ? 1.25 : 1.7));
      const all = sum(area), small = sum(area.filter((_, i) => off[i]));
      h = Math.min(full, Math.max(least, Math.round(all / W)));
      const spare = W * h - all;
      area = area.map((v, i) => (spare < 0 ? v * W * h / all : off[i] ? v * (1 + spare / small) : v));
    }
    const i = items.indexOf(hot);
    if (i < 0) return { area, h };
    // The cell pointed at takes room from all others. One opened by a tap is there to be read: on a phone it gets the
    // width of the screen, with its picture above its words.
    const room = most * (tapped ? Math.min(0.74 * W * W, 135000) : 105000);
    const open = Math.min(0.6 * W * h, Math.max(1.3 * area[i], room)), less = (W * h - open) / (W * h - area[i]);
    return { area: area.map((v, j) => (j === i ? open : v * less)), h };
  };
  // The words of every cell, measured: { closed, open }. A closed label has the title. An open one has it larger, with the
  // arrow of the link across from it, below it the kind and across from that the month, and then the description.
  let measured = null;
  const blocks = () => measured ??= items.map((el) => {
    for (const w of el.querySelectorAll('.tag b > span')) w.style.scale = '';
    const wide = (w) => w.getBoundingClientRect().width, block = (el, { scale = 1, ...how }) => ({
      words: [...el.children].filter((w) => w.className !== 'space').map((w) => ({ el: w, wide: scale * wide(w), scale })),
      high: scale * parseFloat(getComputedStyle(el).lineHeight), space: scale * wide(el.querySelector('.space')), gap: 0, ...how,
    });
    const [title, kind, text] = el.lastElementChild.children, short = block(title, {});
    return {
      closed: [{ ...short, words: short.words.filter((w) => w.el.className !== 'go') }],
      open: [block(title, { scale: LARGER, tail: 1 }), block(kind, { gap: 5, tail: 1 }), block(text, { gap: 11, fill: true })],
    };
  });
  const captionOf = (i, poly, blocks) => {
    if (poly.length < 3) return null;
    const xs = poly.map((p) => p[0]), width = Math.max(...xs) - Math.min(...xs), search = blocks.some((b) => b.fill);
    return caption(poly, blocks, search ? Math.min(380, width) : Math.min(330, 0.8 * width), sides[i], { search, pad: search ? 18 : 14 }) ?? caption(poly, blocks, width, sides[i], { pad: search ? 10 : 7 });       // the second for a small cell
  };
  const label = (i) => {
    const tag = items[i].lastElementChild, s = grown(i), closed = outside(items[i]) ? null : captionOf(i, cells[i], blocks()[i].closed), open = s > 0 ? opened[i] : null;
    const c = morph(cells[i], closed, open, s);
    tag.style.visibility = c ? '' : 'hidden';
    if (!c) return;
    if (closed) sides[i] = closed.side;
    tag.style.clipPath = `path('${around(c.shape, c.r)}')`;
    tag.style.setProperty('--shown', open ? Math.min(1, Math.max(0, 3 * s - 2)).toFixed(2) : 0);        // the description comes last and goes first
    const was = new Map(closed?.put.map(([el, ...at]) => [el, at]));
    for (const [el, x, y, scale] of open?.put ?? closed.put) {
      const [x0, y0, scale0] = was.get(el) ?? [x, y, scale];                   // the words of the title move to their new place
      el.style.translate = `${(x0 + (x - x0) * s).toFixed(1)}px ${(y0 + (y - y0) * s).toFixed(1)}px`;
      el.style.scale = (scale0 + (scale - scale0) * s).toFixed(3);
    }
  };
  const place = () => {
    blocks();                                     // read before anything is moved
    cells = diagram(sites, W, H, { gap: gap() });
    cells.forEach((poly, i) => {
      const el = items[i];
      const whole = poly.length > 2 && coreOf(poly, CORNER);
      if (!whole) { el.style.visibility = 'hidden'; return; }
      const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0;
      el.style.visibility = ''; el.style.clipPath = `path('${around(whole.core, whole.r)}')`;
      if (el.firstElementChild.tagName === 'IMG') el.firstElementChild.style.cssText = `left:${x0}px;top:${y0}px;width:${w}px;height:${h}px`;
      label(i);
    });
  };
  /** The layout for the cell pointed at and the filter. It always starts from the one at rest, so leaving a cell leads back to it. */
  const solve = () => {
    const key = `${items.indexOf(hot)} ${tapped} ${filter}`;
    if (!solved.has(key)) {
      const at = items.indexOf(hot), named = (polys) => polys.every((poly, i) => i === at || outside(items[i]) || captionOf(i, poly, blocks()[i].closed));
      let to = null;
      // The words of the open cell have to fit, and if possible the titles of all others
      for (const most of [1, 0.9, 0.8, 0.7, 1.15, 1.35]) {
        const { area, h } = areas(most), next = { sites: rest.map((s) => ({ ...s, y: s.y * h / full })), h };
        for (let i = 0; i < 160 && relax(next.sites, area, W, h, { move: 0.06, rate: 0.4 }) > 0.01; i++);
        if (at < 0) { to = next; break; }
        const polys = diagram(next.sites, W, h, { gap: gap() });
        next.open = captionOf(at, polys[at], blocks()[at].open);
        if (!to?.open) to = next;
        if (next.open && named(polys)) { to = next; break; }
      }
      solved.set(key, to);
    }
    return solved.get(key);
  };
  const run = () => {
    if (!rest) return;                            // not on screen, nothing laid out yet
    cancelAnimationFrame(frame);
    const from = sites, high = H, to = solve(), start = performance.now();
    if (hot) opened[items.indexOf(hot)] = to.open;
    let moving = true;
    const step = (now) => {
      const t = reducedMotion() ? 1 : Math.min(1, Math.max(0, now - start) / SETTLE), k = 1 - (1 - t) ** 3, mix = (a, b) => a + (b - a) * k;
      sites = from.map((a, i) => { const b = to.sites[i]; return { x: mix(a.x, b.x), y: mix(a.y, b.y), w: mix(a.w, b.w) }; });
      if (H !== to.h) { H = mix(high, to.h); box.style.height = `${H}px`; }
      const busy = growth.flatMap((g, i) => (g.done ? [] : [i]));       // the labels that open or close
      if (moving) place(); else busy.forEach(label);
      moving = t < 1;
      for (const i of busy) growth[i].done = timeOf(growth[i]) === 1;
      if (moving || busy.length) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  const fit = () => {
    const w = box.clientWidth;
    if (!w || w === W) return;
    const lead = box.previousElementSibling;
    W = w; least = getComputedStyle(lead).position === 'sticky' ? lead.offsetHeight : 0;
    full = Math.max(Math.round(sum(items.map(size)) * unit() / W), least);
    rest = seeds(items.length, W, full, Math.max(2, Math.round(W / setting('--columns'))));
    const goal = items.map((el) => size(el) * W * full / sum(items.map(size)));
    for (let i = 0; i < 260; i++) relax(rest, goal, W, full);
    cancelAnimationFrame(frame); solved.clear(); measured = null; sides.length = opened.length = 0;
    const now = solve();
    ({ sites, h: H } = now);
    if (hot) opened[items.indexOf(hot)] = now.open;
    box.style.height = `${H}px`;
    place();
  };
  fit();                                          // at once: a link to a section has to find it where it will be
  document.fonts.ready.then(() => { measured = null; solved.clear(); place(); });        // the words have other widths in their own font
  const resize = new ResizeObserver(fit);
  resize.observe(box);
  const heat = (el, tap = false) => {
    if (el === hot) return;
    hot?.classList.remove('hot'); turn(hot, 0); hot = el; tapped = tap; hot?.classList.add('hot'); turn(hot, 1);
    run();
    box.dispatchEvent(new CustomEvent('heat', { detail: items.indexOf(el) }));
  };
  // A mouse opens the cell it is over and the keyboard the one in focus; both leave it again.
  const mouse = (e) => e.pointerType === 'mouse', leave = () => { if (!tapped) heat(null); };
  box.addEventListener('pointerover', (e) => { if (mouse(e)) heat(e.target.closest('.cell')); });
  box.addEventListener('pointerleave', (e) => { if (mouse(e)) leave(); });
  box.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) heat(e.target.closest('.cell')); });
  box.addEventListener('focusout', leave);
  // A finger opens a cell with the first tap and follows its link with the second.
  let finger = false;
  box.addEventListener('pointerdown', (e) => { finger = !mouse(e); });
  box.addEventListener('click', (e) => {
    const el = e.target.closest('.cell');
    if (!finger || !el || el === hot) return;
    e.preventDefault();
    heat(el, true);
    // All of it on the screen, below the bar
    const to = solve(), ys = diagram(to.sites, W, to.h, { gap: gap() })[items.indexOf(el)].map((p) => p[1]), y = box.getBoundingClientRect().top;
    const above = y + Math.min(...ys) - 72, below = y + Math.max(...ys) + 16 - innerHeight;
    const by = above < 0 ? above : Math.max(0, Math.min(above, below));
    if (by) scrollBy({ top: by, behavior: reducedMotion() ? 'auto' : 'smooth' });
  });
  return { refresh: run, close() { if (tapped) heat(null); }, heat: (i) => heat(items[i] ?? null), stop() { resize.disconnect(); cancelAnimationFrame(frame); } };
}
/** Wires a drawn view up; returns a function that undoes it. */
export function mount(view) {
  const parts = [...view.querySelectorAll('.cells')].map(tessellation);
  const mark = () => { for (const el of view.querySelectorAll('[data-groups]')) el.classList.toggle('off', outside(el)); };
  mark();
  const pick = (e) => {
    if (!e.target.closest('.cell')) parts.forEach((p) => p.close());       // a tap beside the cells closes the open one
    const b = e.target.closest('[data-filter]');
    if (!b) return;
    filter = b.dataset.filter;
    for (const o of view.querySelectorAll('[data-filter]')) o.setAttribute('aria-pressed', o === b);
    mark();
    parts.forEach((p) => p.refresh());
    // The work gets shorter: from further down, back to its start
    const all = view.querySelector('#work');
    if (all.getBoundingClientRect().top < 0 && getComputedStyle(all.firstElementChild).position === 'sticky') all.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth' });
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

/** Whether the bar needs a ground: not where it stands on the field, at the start of a page and over the contact. */
export const solid = (view) => (view === 'home' ? scrollY > innerHeight - 64 && document.getElementById('contact').getBoundingClientRect().top > 30 : document.querySelector('.open').getBoundingClientRect().bottom < 62);
/** The sweep of the view in the window, for the piece of it the bar shows: { name, top, seam, on, dark }: the sweep and
 *  where it starts, px; from where the grain is counted; what the bar lies on, the ground 'before' the sweep, the 'sweep'
 *  or the one 'after' it; and whether the text at a point needs to be dark. */
export const flow = () => {
  const article = document.querySelector('.next'), work = document.getElementById('work');
  if (!article && !work) return null;
  const box = (article ?? work).getBoundingClientRect(), { paddingTop, paddingBottom } = getComputedStyle(article ?? work);
  // An article's sweep fills the space above the list; the one of the work starts below the cells and goes on into About
  const [name, seam, top, high] = article ? ['dusk', box.top, box.top, article.clientTop + parseFloat(paddingTop)] : ['flow', box.bottom, box.bottom - parseFloat(paddingBottom), REACH * parseFloat(paddingBottom)];
  return { name, top, seam, on: top > 61 ? 'before' : top + high > 61 ? 'sweep' : 'after', dark: (x, y) => isLight(name, x / innerWidth, (y - top) / high) };
};
