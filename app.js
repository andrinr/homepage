// The page in a browser. Every page is a file that is complete without this (pages/, written by tools/build.mjs). Added
// here are the dark matter field behind it (field.js), the cells (designs/cells.js) and the way from page to page: a link
// within the site puts the content of the other file in place of this one, so the field goes on and the camera flies to
// the place of the new page.
//
// Hooks in the markup of the pages:
//   [data-field]   the field shows at full strength inside the element (see field.js)
//   [data-text]    text to read: the pointer does not pull the matter while it is over it
import { reducedMotion } from './shared/site.js';
import { glFallback } from './shared/gl.js';
import { startField } from './field.js';
import * as cells from './designs/cells.js';

const view = document.getElementById('view'), bar = document.getElementById('bar'), canvas = document.getElementById('field');

// ───────────────────────── State shared with the field ─────────────────────────
const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
// Every page looks from another point of the same box. Positions are fractions of the box; the view is along +z.
// Home looks along +z at the box centre, where the constrained run has its letters, from 72 Mpc/h away (z = 120 of
// 128) plus the distance the camera stands back (F.back in field.js). Other pages get a place from the
// hash of their address, and keep it: setting the same place twice starts no flight.
const PLACES = {
  '/': { p: [0.5, 0.5, 0.9375], yaw: 0, pitch: 0 },
  '/posts/rendering-dark-matter-in-the-browser/': { p: [0.6135, 0.2988, 0.2709], yaw: -0.0438, pitch: -0.0131 },
};
const placeOf = (path) => {
  const h = hash(path), f = (n) => ((h >>> n) % 251) / 251;
  return (PLACES[path] ??= { p: [f(0), f(8), f(16)], yaw: (f(5) - 0.5) * 0.4, pitch: (f(12) - 0.5) * 0.12 });
};
const S = { ptr: [0.5, 0.5], place: placeOf(location.pathname), a: 0, a0: 0.5, rate: 1, dim: 0, soft: 240, pull: null, targetA: () => 1 };

// A plain visit to the home page opens on the box at a = 0.5, the first saved state, and lets it grow to today
// in about four seconds (a steady 0.15 per second, then it settles). The camera does not move. Other visits start
// at the same state and catch up at once.
let opening = location.pathname === '/' && !location.hash && !history.state?.y && !reducedMotion();
if (opening) Object.assign(S, { rate: 1.2, speed: 0.15 });
function settle() { opening = false; S.rate = 1; S.speed = null; }

// ───────────────────────── Pages ─────────────────────────
let path = location.pathname, unmount = null, turn = 0;
function mount() {
  unmount = cells.mount(view);
  if (view.querySelector('line-plot')) import('./shared/plot.js');
}
/** Goes to a height of the page or, without one, to the section its address names. At once, on a page that is new. */
function arrive(y) {
  const section = document.getElementById(location.hash.slice(1));
  if (y == null && section) section.scrollIntoView({ behavior: 'instant' });
  else scrollTo({ top: y ?? 0, behavior: 'instant' });
}

const files = new Map();
const file = (path) => {
  if (!files.has(path)) files.set(path, fetch(path).then((r) => (r.ok ? r.text() : null)).catch(() => null).then((text) => { if (!text) files.delete(path); return text; }));
  return files.get(path);
};
const HEAD = 'title, link[rel="canonical"], meta[name="description"], meta[name="robots"], meta[property], script[type="application/ld+json"]';
const script = (page) => page.querySelector('script[type="module"]')?.getAttribute('src');
/** Shows another page of the site. y: the height it was left at, when the way leads back to it. */
async function show(url, { push = false, y = null } = {}) {
  const mine = ++turn, text = await file(new URL(url).pathname);
  if (mine !== turn) return;                                // another link was followed meanwhile
  const page = text && new DOMParser().parseFromString(text, 'text/html');
  // A page that is missing, or one from a newer version of the site, is loaded in full
  if (!page || script(page) !== script(document)) return push ? location.assign(url) : location.reload();
  if (push) { keep(); history.pushState(null, '', url); }
  settle();
  unmount();
  for (const el of document.head.querySelectorAll(HEAD)) el.remove();
  document.head.append(...page.head.querySelectorAll(HEAD));
  view.replaceChildren(...page.getElementById('view').childNodes);
  path = location.pathname;
  S.place = placeOf(path);
  mount();
  arrive(y);
  view.focus({ preventScroll: true });                      // a screen reader and the Tab key start at the new page
  onScroll();
}

/** The address of a link to another page or section of the site that a plain click follows. */
const within = (a) => a && a.origin === location.origin && a.pathname.endsWith('/') && !a.target && !a.hasAttribute('download');
addEventListener('click', (e) => {
  const a = e.target.closest?.('a[href]');
  if (!within(a) || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (a.pathname !== path) { e.preventDefault(); show(a.href, { push: true }); }
  else if (!a.hash) {                                       // to the top of this page; a section is left to the browser
    e.preventDefault();
    if (location.hash) history.pushState(null, '', a.href);
    scrollTo({ top: 0 });
  }
});
addEventListener('pointerover', (e) => { const a = e.target.closest?.('a[href]'); if (within(a) && a.pathname !== path) file(a.pathname); }, { passive: true });
addEventListener('popstate', (e) => { if (location.pathname !== path) show(location.href, { y: e.state?.y ?? null }); });
// The height a page is left at is kept with its entry in the history
const keep = () => history.replaceState({ y: Math.round(scrollY) }, '');
let resting = 0;
addEventListener('scroll', () => { clearTimeout(resting); resting = setTimeout(() => { if (location.pathname === path) keep(); }, 200); }, { passive: true });

// ───────────────────────── The email address ─────────────────────────
// It can be selected by dragging over it, and then the click that ends the drag does not open it. The button copies it.
view.addEventListener('click', async (e) => {
  if (e.target.closest('.mail a') && String(getSelection())) return e.preventDefault();
  const button = e.target.closest('[data-copy]'), label = button?.lastElementChild;
  if (!button) return;
  const done = await navigator.clipboard.writeText(button.dataset.copy).then(() => true, () => false);
  if (!done) getSelection().selectAllChildren(button.previousElementSibling);        // not allowed to copy: the address is selected instead
  label.textContent = done ? 'Copied' : 'Selected';
  setTimeout(() => { label.textContent = 'Copy'; }, 2000);
});

// The timeline starts in a later year than its first one; the button changes that
view.addEventListener('click', (e) => e.target.closest('[data-years]')?.parentElement.classList.toggle('all'));

// ───────────────────────── Pointer ─────────────────────────
// The pointer carries a mass that pulls the matter around it, and what it moves stays moved (field.js).
// Moving the mouse over the field pulls at well under half strength; pressing pulls at full strength. Field is everything
// inside a [data-field] element that is not a link, a button or text to read.
const HOVER = 0.4;
let holding = false, heldAt = 0, release = 0;
const at = (e) => { const { top, width, height } = canvas.getBoundingClientRect(); return [e.clientX / width, (e.clientY - top) / height]; };
const onField = (e) => !e.target.closest?.('a, button, [data-text]') && !!e.target.closest?.('[data-field]'), free = (e) => e.pointerType === 'mouse' && onField(e);
const letGo = (ms) => { clearTimeout(release); release = setTimeout(() => { S.pull = null; }, ms); };
addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !free(e)) return;
  clearTimeout(release);
  holding = true; heldAt = performance.now(); S.pull = [...at(e), 1];
  e.preventDefault();                                       // no text selection while pulling
});
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch') S.ptr = at(e);             // a finger has no resting position: the view would jump on every touch
  if (holding) S.pull = [...at(e), 1];
  else if (free(e)) { S.pull = [...at(e), HOVER]; letGo(140); }   // only while it moves
}, { passive: true });
for (const type of ['pointerup', 'pointercancel', 'blur']) {
  addEventListener(type, () => {
    if (!holding) return;
    holding = false;
    letGo(Math.max(0, 330 - (performance.now() - heldAt)));  // a short click still pulls for a third of a second
  });
}

// A finger pulls as long as it is down, also while it scrolls the page: touch events go on then, pointer events do not.
let touched = 0;
addEventListener('touchstart', (e) => { if (onField(e)) { clearTimeout(release); touched = performance.now(); S.pull = [...at(e.touches[0]), 1]; } }, { passive: true });
addEventListener('touchmove', (e) => { if (touched) S.pull = [...at(e.touches[0]), 1]; }, { passive: true });
for (const type of ['touchend', 'touchcancel']) addEventListener(type, () => { if (touched) letGo(Math.max(0, 330 - (performance.now() - touched))); touched = 0; });

// ───────────────────────── Scroll ─────────────────────────
// The bar is solid where it does not stand on the field, and marks the section being read. So do the contents of an article.
function mark(links, line) {
  let now = null;
  for (const a of links) if (a.pathname === path && document.getElementById(a.hash.slice(1))?.getBoundingClientRect().top < line) now = a;
  for (const a of links) a === now ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current');
}
/** Puts a canvas that scrolls with the page (base.css) behind the section with the field that is in or next to the window. */
function carry() {
  if (getComputedStyle(canvas).position === 'fixed') return;
  const box = [...view.querySelectorAll('[data-field]')].map((el) => el.getBoundingClientRect()).find((b) => b.top < 1.5 * innerHeight && b.bottom > -0.5 * innerHeight);
  if (box) canvas.style.setProperty('--at', `${scrollY + Math.min(box.top, view.getBoundingClientRect().bottom - canvas.clientHeight)}px`);
}
function onScroll() {
  carry();
  const flow = cells.flow();
  bar.classList.toggle('solid', cells.solid());
  if (flow) {
    Object.assign(bar.dataset, { on: flow.on, sweep: flow.name });
    bar.style.setProperty('--seam', `${flow.seam}px`); bar.style.setProperty('--top', `${flow.top}px`);
    for (const part of bar.children) part.classList.toggle('dark', flow.dark(part.offsetLeft + part.offsetWidth / 2, 30));       // dark text where the ground behind it is light
  }
  mark(bar.querySelectorAll('nav a'), 0.4 * innerHeight);
  mark(view.querySelectorAll('.toc a'), 0.4 * innerHeight);
}

mount();
if (history.state?.y || location.hash) arrive(history.state?.y);
onScroll();
addEventListener('scroll', onScroll, { passive: true });
new ResizeObserver(onScroll).observe(view);                  // a filter changes the height of the work

// ───────────────────────── Field ─────────────────────────
// Written by tools/sim/export.py. ?n=<count> caps the single particles, ?finest=quarter, half or full
// the resolution; ?data=<name> loads another export from data/, on
// the local server only. Phones stop at half the resolution and with the data saver on it is a quarter.
const params = new URLSearchParams(location.search), other = params.get('data');
const small = Math.max(innerWidth, innerHeight) < 1000 || (navigator.deviceMemory ?? 8) <= 4;
// The field starts after the page has been painted once: until then the text comes first.
new Promise((painted) => requestAnimationFrame(() => setTimeout(painted))).then(() => startField(canvas, S, {
  // cut2-256: the initial density smoothed over 2 Mpc/h, so the web has fewer and larger knots. ar-256: the same
  // seed unsmoothed, its phases steered towards the letters AR at the box centre. fit-256: unsmoothed, unsteered.
  about: other ? `/data/${other}.json` : canvas.dataset.about,
  files: Object.fromEntries(['quarter', 'half', 'full'].map((level) => [level, other ? `/data/${other}-${level}.bin` : canvas.dataset[level]])),
  finest: params.get('finest') ?? (navigator.connection?.saveData ? 'quarter' : small ? 'half' : 'full'),
  limit: +params.get('n') || (small ? 2 ** 19 : Infinity),
  still: reducedMotion(),
})).then(() => {
  const grown = setInterval(() => { if (!opening || S.a > 0.995) { settle(); clearInterval(grown); } }, 250);
}).catch((e) => {
  if (!String(e.message).startsWith('data:')) return glFallback(e, 'dark');
  console.warn(e);                                   // the page stays readable without the simulation
});
