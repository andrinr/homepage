// The pages as markup: home, a post, and the one for a missing address. tools/build.mjs writes them to files; in the
// browser designs/cells.js lays the cells out.
import { me, timeline, work, GROUPS, groupsOf, icons, esc, to, external, picture, button, cv, foot, landing, bodyOf, idOf, sectionsOf, metaOf } from './kit.js';

const newest = Math.max(...work.map((p) => p.year));
const sizeOf = (p) => [1.45, 1.1][newest - p.year] ?? 0.8;

// Every word is an element of its own, and after them comes a space, to be measured: designs/caption.js sets them in lines
const words = (text) => `${text.split(' ').map((w) => `<span>${esc(w)}</span>`).join(' ')}<span class="space"> </span>`;
const cell = (p) => `
  <a class="cell" ${to(p.href)} aria-label="${esc(`${p.title}, ${p.kind} ${p.when}. ${p.text}`)}" data-size="${sizeOf(p)}" data-groups="${esc(groupsOf(p).join('|'))}">
    ${p.image ? picture(p.image) : ''}
    <span class="tag" aria-hidden="true"><b>${words(p.title)}<span class="go">${external(p.href) ? icons.out : icons.next}</span></b><i><span>${esc(p.kind)}</span> <span>${esc(p.when)}</span><span class="space"> </span></i><span class="more">${words(p.text)}</span></span>
  </a>`;
// The timeline: one bar per entry on an axis of years. 'YYYY-MM' is a month; it starts with its first day and ends
// with its last. A bare year is the middle of that year, or the whole year if the entry has no other.
const now = new Date(), today = now.getFullYear() + (now.getMonth() + now.getDate() / 31) / 12;
const inYears = (d, end) => { const [y, m] = d.split('-').map(Number); return m ? y + (m - (end ? 0 : 1)) / 12 : y + 0.5; };
const spanOf = ({ from, to: until }) => (from === until ? [+from, +from + 1] : [inYears(from), until ? inYears(until, true) : today]);
// The axis starts with OPEN; its button starts it with FIRST, and adds the entries that ended before OPEN. Where a year is
// on the axis is worked out in cells.css, from --from and --to.
const FIRST = 2016, OPEN = 2020, LAST = Math.ceil(today);
const bar = (t) => {
  const [start, end] = spanOf(t), past = end <= OPEN;
  const kinds = [!past && start - OPEN >= LAST - end ? 'before' : 'after', !t.to && 'now', past && 'past'];      // the words stand on the side with more room
  return `<li class="${kinds.filter(Boolean).join(' ')}" style="--from: ${+start.toFixed(3)}; --to: ${+end.toFixed(3)}"><a ${t.href ? to(t.href) : ''}><span class="what"><b>${esc(t.place)}</b> <span>${esc(t.text)}</span></span><span class="sr">, ${esc(t.date)}</span><i></i></a></li>`;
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
    <div class="time" style="--open: ${OPEN}; --first: ${FIRST}; --last: ${LAST}">
      <div class="years" aria-hidden="true">${Array.from({ length: LAST - FIRST }, (_, i) => `<span style="--from: ${FIRST + i}">${FIRST + i}</span>`).join('')}</div>
      <ol>${timeline.map(bar).join('')}</ol>
      <button type="button" class="btn" data-years><span>${icons.back}From ${FIRST}</span><span>From ${OPEN}${icons.next}</span></button>
    </div>
  </section>`;

export const home = () => `
  ${landing()}
  <section class="web" id="work">
    <div class="lead"><header><h2>Work</h2><div class="chips" role="group" aria-label="Filter work">${['All', ...GROUPS.map(([g]) => g)].map((g) => `<button type="button" data-filter="${esc(g)}" aria-pressed="${g === 'All'}">${esc(g)}</button>`).join('')}</div></header>
    <ol class="index">${work.map((p, i) => `<li data-groups="${esc(groupsOf(p).join('|'))}"><a ${to(p.href)} data-cell="${i}"><b>${esc(p.title)}</b><i class="mono">${p.when}</i></a></li>`).join('')}</ol></div>
    <div class="cells">${work.map(cell).join('')}</div>
  </section>
  ${about()}
  ${foot()}`;

const goto = (name) => `<a href="#${idOf(name)}">${name}</a>`;
/** The contents of an article: its sections, and the parts of the one being read. */
const contents = (sections) => `<nav class="toc" aria-label="Sections"><ul>${sections.map(({ name, parts }) => `<li>${goto(name)}${parts.length ? `<div class="parts"><ul>${parts.map((part) => `<li>${goto(part)}</li>`).join('')}</ul></div>` : ''}</li>`).join('')}</ul></nav>`;
const card = (p) => `
  <li><a ${to(p.href)}><span class="pic">${p.image ? picture(p.image) : ''}</span><b>${esc(p.title)}</b><i class="mono"><span>${esc(p.kind)}</span><span>${esc(p.when)}</span></i></a></li>`;
/** An article: its title on the field, then the text on white with the contents beside it, and four other entries. */
export const post = (p) => {
  const sections = sectionsOf(p);
  const more = work.filter((w) => w.title !== p.title).sort((a, b) => (b.kind === 'Post') - (a.kind === 'Post')).slice(0, 4);       // other posts first, then the newest
  return `
  <article class="post">
    <header class="open" data-field="0"><h1>${esc(p.title)}</h1></header>
    <div class="read" data-text>
      <aside>
        <p class="meta mono">${metaOf(p).map((m) => `<span>${m}</span>`).join('')}</p>
        ${sections.length > 1 ? contents(sections) : ''}
      </aside>
      <div class="text"><p class="lede">${esc(p.summary)}</p>${bodyOf(p)}</div>
    </div>
    <footer class="next" data-text>
      <div><h2>More work</h2><a class="btn" href="/#work">All ${work.length} entries ${icons.next}</a></div>
      <ol>${more.map(card).join('')}</ol>
    </footer>
  </article>`;
};

/** What the server shows for an address that does not exist. */
export const missing = () => `
  <section class="land" data-field>
    <div class="name"><h1>Page not found</h1><p class="lede">There is no page at this address.</p><p class="links"><a class="btn" href="/">Home</a></p></div>
  </section>`;
