// The content in the shape the pages use, and small pieces of markup.
import { me, projects, posts, timeline } from '../shared/content.js';

export { me, posts, timeline };
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const icon = (d) => `<svg viewBox="0 0 14 14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
export const icons = { out: icon('M4 10 10 4M5 4h5v5'), down: icon('M7 2v8M3.5 6.5 7 10l3.5-3.5M2.5 12.5h9'), next: icon('M2.5 7h9M8 3.5 11.5 7 8 10.5'), back: icon('M11.5 7h-9M6 3.5 2.5 7 6 10.5'), copy: icon('M5 5h7v7H5zM9 5V2H2v7h3') };

export const day = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
export const external = (href) => href.startsWith('http');
/** The attributes of a link: external ones open in a new tab. */
export const to = (href) => `href="${esc(href)}"${external(href) ? ' target="_blank" rel="noopener"' : ''}`;

/** A picture of the work, in the size it is shown in: a cell is at most about 420 px wide, on a phone as wide as the screen.
 *  `src` is a name in assets/work/, or the address of a post's picture, which is there in one size. */
export const picture = (src, how = '') => (src.startsWith('/') ? `<img src="${src}"` : `<img src="/assets/work/${src}.avif" srcset="/assets/work/${src}-600.avif 600w, /assets/work/${src}.avif 1200w" sizes="(min-width: 881px) 420px, 100vw"`) + ` alt="" loading="lazy" decoding="async"${how}>`;
/** The address of a post. */
export const addressOf = (p) => `/posts/${p.slug}/`;

// Work is one list: projects and posts, newest first. `when` is the month in words.
export const work = [
  ...projects.map((p) => ({ ...p, text: p.blurb })),
  ...posts.map((p) => ({ title: p.title, kind: 'Post', year: +p.date.slice(0, 4), month: +p.date.slice(5, 7), text: p.summary, href: addressOf(p), image: p.image, also: p.also })),
].map((p) => ({ ...p, when: `${new Date(p.year, p.month - 1).toLocaleDateString('en-GB', { month: 'short' }).slice(0, 3)} ${p.year}` }))
  .sort((a, b) => b.year - a.year || b.month - a.month);

export const email = me.links.find((l) => l.label === 'Email');
export const elsewhere = me.links.filter((l) => l !== email);

/** A pill link. */
export const button = (l, cls = '') => `<a class="btn ${cls}" ${to(l.href)}>${esc(l.label)}${external(l.href) ? ` ${icons.out}` : ''}</a>`;

// The text of a post. Its sections (h2) and their parts (h3) have addresses. Their names are unique within a post.
const SECTION = /<h([23])>(.*?)<\/h\1>/g;
export const idOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
/** The sections of a post with the names of their parts: [{ name, parts: [name] }]. */
export const sectionsOf = (p) => {
  const list = [];
  for (const [, level, name] of p.body.matchAll(SECTION)) level === '2' ? list.push({ name, parts: [] }) : list.at(-1).parts.push(name);
  return list;
};
export const bodyOf = (p) => `<div class="body">${p.body.replace(SECTION, (_, n, t) => `<h${n} id="${idOf(t)}">${t}</h${n}>`)}</div>`;
/** What stands beside a post: date, reading time, and its note if it has one. */
export const metaOf = (p) => [`<time datetime="${p.date}">${day(p.date)}</time>`, `${p.minutes} min`, p.note && esc(p.note)].filter(Boolean);

// The fixed bar: the name and the sections of the home view.
export const bar = `<header class="bar" id="bar"><a href="/">${esc(me.name)}</a><nav aria-label="Main"><a href="/#work">Work</a><a href="/#about">About</a><a href="/#contact">Contact</a></nav></header>`;

/** What the work can be filtered by, and the kinds of entry in each group. An entry can name more groups in `also`. */
export const GROUPS = [['Software', ['Software', 'Benchmark']], ['Research', ['Paper', 'Research', 'HPC', 'Showcase']], ['Web & graphics', ['Web', 'Game', 'Graphics', 'Visuals', 'Film', 'Press']], ['Writing', ['Post']]];
export const groupsOf = (p) => GROUPS.filter(([name, kinds]) => kinds.includes(p.kind) || p.also?.includes(name)).map(([name]) => name);

/** The attributes of a link to the CV: it is saved, not opened. */
export const cv = `href="${esc(me.cv.href)}" download`;
/** The end of the home view: the contact, over the field, as high as the screen. */
export const foot = () => `
  <footer class="foot" id="contact" data-field>
    <h2>Contact</h2>
    <p class="mail"><a href="${esc(email.href)}" draggable="false">${esc(email.text)}</a> <button type="button" class="btn" data-copy="${esc(email.text)}">${icons.copy}<span aria-live="polite">Copy</span></button></p>
    <p class="links">${elsewhere.map((l) => button(l)).join('')}</p>
  </footer>`;
/** The landing screen: the field with the name on it. */
export const landing = () => `
  <section class="land" data-field>
    <div class="name"><h1>${esc(me.name)}</h1><p class="lede">${esc(me.tagline)}</p></div>
  </section>`;
