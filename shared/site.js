// Routes and small helpers.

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
