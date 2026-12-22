// Routing and the variant switcher, shared by every design variant.

export const variants = [
  { id: 'a-lattice', key: 'A', name: 'Lattice' },
  { id: 'b-descent', key: 'B', name: 'Descent' },
  { id: 'c-solid', key: 'C', name: 'Solid' },
  { id: 'd-medium', key: 'D', name: 'Medium' },
  { id: 'e-cosmos', key: 'E', name: 'Cosmos' },
];

// #/            -> { view: 'home' }
// #/work        -> { view: 'home', section: 'work' }
// #/writing     -> { view: 'home', section: 'writing' }
// #/contact     -> { view: 'home', section: 'contact' }
// #/post/<slug> -> { view: 'post', slug }
// #/about       -> { view: 'about' }
export function route() {
  const [a = '', b = ''] = location.hash.replace(/^#\/?/, '').split('/');
  if (a === 'post') return { view: 'post', slug: b };
  if (a === 'about') return { view: 'about' };
  if (['work', 'writing', 'contact'].includes(a)) return { view: 'home', section: a };
  return { view: 'home' };
}

export function onRoute(fn) {
  addEventListener('hashchange', () => fn(route()));
  fn(route());
}

export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// Small fixed control to jump between variants. theme: 'dark' | 'light'.
export function mountSwitcher(current, theme = 'dark') {
  const white = '242,242,242', ground = '25,25,18';       // the two ends of the site's palette (variants/e-cosmos/base.css)
  const [fg, bg] = theme === 'dark' ? [white, ground] : [ground, white];
  const nav = document.createElement('nav');
  nav.setAttribute('aria-label', 'Design variants');
  nav.style.cssText = `position:fixed;right:16px;bottom:16px;z-index:50;display:flex;gap:2px;padding:4px;border-radius:999px;
    background:rgba(${bg},.82);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);
    font:500 12px/1 ui-monospace,SFMono-Regular,Menlo,monospace;box-shadow:0 0 0 1px rgba(${fg},.14)`;
  const item = (href, label, title, on) =>
    `<a href="${href}" title="${title}" ${on ? 'aria-current="page"' : ''} style="display:block;padding:8px 11px;border-radius:999px;text-decoration:none;
      color:rgba(${on ? bg : fg},${on ? 1 : 0.75});background:${on ? `rgba(${fg},.92)` : 'transparent'}">${label}</a>`;
  nav.innerHTML =
    item('../../index.html', 'All', 'All variants', false) +
    variants.map((v) => item(`../${v.id}/index.html`, v.key, `${v.key} · ${v.name}`, v.id === current)).join('');
  document.body.appendChild(nav);
}
