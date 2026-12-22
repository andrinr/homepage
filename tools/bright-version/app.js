// Variant E, Cosmos: the pages (designs/cells.js) over the dark matter field (field.js). This file holds what is
// between them: the state the field reads, the routes, the pointer and the bar.
//
// Hooks in the markup of the pages:
//   [data-field]                    the field shows at full strength inside the element (see field.js)
//   [data-text]                     text to read: the pointer does not pull the matter while it is over it
//   [data-legend]                   filled with what the field shows: quantity, box, particle count
//   [data-nav="about"]              marked aria-current while that section is read
//   [data-goto="x"], [data-sec="x"] a button that scrolls to a section, marked while the section is read
import { onRoute, mountSwitcher, esc, reducedMotion } from '../../shared/site.js';
import { glFallback } from '../../shared/gl.js';
import { startField } from './field.js';
import { bar, posts } from './designs/kit.js';
import * as pages from './designs/cells.js';
import './designs/explore.js';      // temporary: typefaces, colours and layouts to compare

const params = new URLSearchParams(location.search);
const view = document.getElementById('view');
const all = (selector) => document.querySelectorAll(selector);
const smoothly = () => ({ behavior: reducedMotion() ? 'auto' : 'smooth' });

// ───────────────────────── State shared with the field ─────────────────────────
const hash = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
// Every page looks from another point of the same box. Positions are fractions of the box; the view is along +z.
// Home looks along +z at the box centre, where the constrained run has its letters, from 72 Mpc/h away (z = 120 of
// 128) plus the distance the camera stands back (F.back in field.js). Other keys get a place from their hash,
// and keep it: setting the same place twice starts no flight.
const PLACES = { home: { p: [0.5, 0.5, 0.9375], yaw: 0, pitch: 0 } };
const placeOf = (key) => {
  const h = hash(key), f = (n) => ((h >>> n) % 251) / 251;
  return (PLACES[key] ??= { p: [f(0), f(8), f(16)], yaw: (f(5) - 0.5) * 0.4, pitch: (f(12) - 0.5) * 0.12 });
};
const S = {
  view: 'home', key: '', ptr: [0.5, 0.5], place: placeOf('home'), a: 0, a0: 0.5, rate: 1, dim: 0, soft: 240, pull: null,
  targetA: () => 1,
};
window.__S = S;

// ───────────────────────── Pages ─────────────────────────
// home() and post(slug) give the markup of a view. mount(view) wires a drawn view up and returns a function that
// undoes it. section(view, name) is called when a link asks for a section of the home view (#/work, #/writing,
// #/about). solid(view) is how far the page scrolls before the bar turns solid, in px.
let unmount = null;
let field = null;
document.getElementById('chrome').innerHTML = bar;

function legend() {
  if (!field) return '';
  const { shape, spacing_mpc_h: spacing, code } = field.meta;
  return `<span><b>Dark matter density</b></span><span>${Math.round(shape[0] * spacing[0])} Mpc/h box · ${esc(code)}</span><span>${(field.particles() / 1e6).toFixed(2)} M particles</span>`;
}
/** Writes what the field shows into the legend. */
function fill() { for (const el of all('[data-legend]')) el.innerHTML = legend(); }
function draw(route) {
  unmount?.();
  view.innerHTML = route.view === 'post' ? pages.post(route.slug) : pages.home();
  unmount = pages.mount(view);
  fill(); onScroll();
}

// ───────────────────────── Opening and routes ─────────────────────────
// A plain visit to the home page opens on the box at a = 0.5, the first saved state, and lets it grow to today
// in about four seconds (a steady 0.15 per second, then it settles). The camera does not move. Links to a
// section or a post start at the same state and catch up at once.
const OPENING = { rate: 1.2, speed: 0.15 };
let opening = /^#?\/?$/.test(location.hash) && !reducedMotion();
if (opening) Object.assign(S, OPENING);
function settle() { opening = false; S.rate = 1; S.speed = null; }

/** Scrolls to a section of the home view: at once on a page that has just been drawn. */
const goTo = (name, now = false) => document.getElementById(name === 'about' ? 'about' : 'work')?.scrollIntoView(now ? undefined : smoothly());
// A link to the section that is already in the address changes nothing there, so no route follows from it.
addEventListener('click', (e) => { const a = e.target.closest?.('a[href^="#/"]'); if (a && a.hash === location.hash && S.view === 'home') a.hash === '#/' ? scrollTo({ top: 0, ...smoothly() }) : goTo(a.hash.slice(2)); });

onRoute((route) => {
  if (route.view === 'post' && !posts.length) route = { view: 'home' };   // no posts: their addresses lead home
  if (route.view === 'about') route = { view: 'home', section: 'about' };
  const key = route.view === 'post' ? `post/${route.slug}` : route.view, other = key !== S.key;
  if (other) {
    if (S.key) settle();                                    // leaving the page it opened on
    Object.assign(S, { view: route.view, key, place: placeOf(key) });
    draw(route);
    scrollTo(0, 0);
  }
  if (route.section) {
    pages.section(view, route.section);
    goTo(route.section, other);
  }
});

addEventListener('relayout', () => { const at = scrollY / document.body.scrollHeight; draw({ view: S.view, slug: S.key.replace('post/', '') }); scrollTo(0, at * document.body.scrollHeight); });   // explore.js

// ───────────────────────── Keys ─────────────────────────
// Rendering experiments, to compare by eye while the page runs. 1: the dark matter sheet with frame averaging
// (off: one sprite per particle). 2: depth of field. 3: glow. 4: contours.
const fxOff = { dof: 0, glow: 0, outline: null };
addEventListener('keydown', (e) => {
  const F = window.__F;
  if (!F || e.metaKey || e.ctrlKey || e.altKey || /^(input|textarea|select)$/i.test(e.target.tagName)) return;
  if (e.key === '1') F.sheet.on = !F.sheet.on;
  if (e.key === '2') [F.dof.aperture, fxOff.dof] = [fxOff.dof, F.dof.aperture];
  if (e.key === '3') [F.glow.gain, fxOff.glow] = [fxOff.glow, F.glow.gain];
  if (e.key === '4') { fxOff.outline ??= { ...F.outline, radius: 0, hard: 0, web: [0, 0, 0] }; [F.outline, fxOff.outline] = [fxOff.outline, F.outline]; }
});

// ───────────────────────── Pointer ─────────────────────────
view.addEventListener('click', (e) => {
  const go = e.target.closest?.('[data-goto]');
  if (go) [...all('[data-sec]')].find((h) => h.dataset.sec === go.dataset.goto)?.scrollIntoView(smoothly());
});
// The pointer carries a mass that pulls the matter around it, and what it moves stays moved (field.js).
// Moving the mouse over the field pulls at well under half strength; pressing pulls at full strength. Field is everything
// inside a [data-field] element that is not a link, a button or text to read.
const HOVER = 0.4;
let holding = false, heldAt = 0, release = 0;
const at = (e) => [e.clientX / innerWidth, e.clientY / innerHeight];
const free = (e) => e.pointerType === 'mouse' && !e.target.closest?.('a, button, [data-text]') && !!e.target.closest?.('[data-field]');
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

// ───────────────────────── Scroll ─────────────────────────
// The bar turns solid once the page is scrolled; a list of sections marks the one being read.
function onScroll() {
  document.getElementById('bar')?.classList.toggle('solid', scrollY > pages.solid(S.view));
  // The link of the section being read is marked; a post has neither section
  const top = (id) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity, line = 0.4 * innerHeight;
  const here = top('about') < line ? 'about' : top('work') < line ? 'work' : '';
  for (const a of all('[data-nav]')) a.dataset.nav === here ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current');
  const marks = all('[data-goto]');
  if (!marks.length) return;
  let now = '';
  for (const h of all('[data-sec]')) if (h.getBoundingClientRect().top < 0.4 * innerHeight) now = h.dataset.sec;
  for (const m of marks) m.dataset.goto === now ? m.setAttribute('aria-current', 'location') : m.removeAttribute('aria-current');
}
addEventListener('scroll', onScroll, { passive: true });

// ───────────────────────── Field ─────────────────────────
// Written by tools/sim/export.py. ?data=<name> loads another export, ?n=<count> caps the particle count.
// The file is a shuffled sample, so a device takes as long a prefix as it can draw at its display's frame rate:
// field.js stops the download when frames run long, or after a fixed time on a slow connection. Phones and
// data-saver mode get a fixed, smaller share. (navigator.connection.effectiveType is not used: it is an
// estimate from recent traffic and reported 3g on a local server.)
const small = Math.max(innerWidth, innerHeight) < 900 || (navigator.deviceMemory ?? 8) <= 4;
const cap = +params.get('n') || (navigator.connection?.saveData ? 2 ** 18 : small ? 2 ** 19 : Infinity);
mountSwitcher('e-cosmos', 'dark');
startField(document.getElementById('field'), S, {
  // cut2-256: the initial density smoothed over 2 Mpc/h, so the web has fewer and larger knots. ar-256: the same
  // seed unsmoothed, its phases steered towards the letters AR at the box centre. fit-256: unsmoothed, unsteered.
  data: `data/${params.get('data') ?? 'cut2-256'}`,
  limit: cap,
  still: reducedMotion(),
}).then((f) => {
  field = f; fill();
  const grown = setInterval(() => { if (!opening || S.a > 0.995) { settle(); clearInterval(grown); } }, 250);
  // The particle count in the legend follows the download until it stops.
  let seen = -1;
  const count = setInterval(() => { const n = f.particles(); if (n === seen) return clearInterval(count); seen = n; fill(); }, 700);
}).catch((e) => {
  if (!String(e.message).startsWith('data:')) return glFallback(e, 'dark');
  console.warn(e);                                   // the page stays readable without the simulation
});
