// The file around a page: what search engines, link previews and feed readers are told, the styles, the bar, the page and
// the script. Addresses of files in assets/, data/ and posts/ are written as they lie in the repository; tools/build.mjs
// puts the published ones in their place.
import { me, posts } from '../shared/content.js';
import { bar, esc, addressOf } from './kit.js';
import { home, post, missing } from './pages.js';

export const SITE = 'https://www.andrinrehmann.ch';
const url = (path) => SITE + path;

// ───────────────────────── For search engines: schema.org ─────────────────────────
const person = {
  '@type': 'Person', '@id': url('/#person'), name: me.name, url: url('/'), description: me.description, jobTitle: me.job.title,
  worksFor: { '@type': 'Organization', name: me.job.at, url: me.job.href }, alumniOf: { '@type': 'CollegeOrUniversity', name: me.studied.at, url: me.studied.href },
  knowsAbout: me.topics, sameAs: me.links.filter((l) => l.href.startsWith('http')).map((l) => l.href),
};
const site = { '@type': 'WebSite', '@id': url('/#site'), url: url('/'), name: me.name, inLanguage: 'en', publisher: { '@id': person['@id'] } };
const article = (p) => ({
  '@type': 'BlogPosting', '@id': url(`${addressOf(p)}#article`), headline: p.title, description: p.summary, url: url(addressOf(p)), mainEntityOfPage: url(addressOf(p)),
  datePublished: p.date, dateModified: p.updated ?? p.date, image: url(shareOf(p)), author: { '@id': person['@id'] }, publisher: { '@id': person['@id'] },
  isPartOf: { '@id': site['@id'] }, inLanguage: 'en', timeRequired: `PT${p.minutes}M`, wordCount: p.body.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length,
});

/** The picture of a link to a post, 1200 x 630 (tools/pictures/share.mjs). */
const shareOf = (p) => `/posts/${p.slug}/share.jpg`;

/** Every page: where it goes, how it is described, and its markup. */
export const pages = [
  { path: '/', title: `${me.name}: machine learning, simulations and graphics`, description: me.description, type: 'website', image: '/assets/share.jpg', alt: 'A simulated web of dark matter with the name Andrin Rehmann',
    graph: [site, { '@type': 'ProfilePage', '@id': url('/#page'), url: url('/'), name: me.name, isPartOf: { '@id': site['@id'] }, mainEntity: { '@id': person['@id'] } }, person], body: home() },
  ...posts.map((p) => ({ path: addressOf(p), title: `${p.title} – ${me.name}`, description: p.summary, type: 'article', image: shareOf(p), alt: `The title of the article over a simulated web of dark matter`, date: p.date, updated: p.updated ?? p.date,
    graph: [article(p), person, site, { '@type': 'BreadcrumbList', itemListElement: [[me.name, '/'], [p.title, addressOf(p)]].map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url(path) })) }], body: post(p) })),
  { path: '/404.html', title: `Page not found – ${me.name}`, hidden: true, body: missing() },
];

// ───────────────────────── The file ─────────────────────────
const meta = (name, content) => `<meta ${name.includes(':') && !name.startsWith('twitter:') ? 'property' : 'name'}="${name}" content="${esc(content)}">`;
const about = (p) => (p.hidden ? [meta('robots', 'noindex')] : [
  meta('description', p.description), meta('robots', 'index, follow, max-image-preview:large'), `<link rel="canonical" href="${url(p.path)}">`,
  meta('og:type', p.type), meta('og:site_name', me.name), meta('og:locale', 'en_GB'), meta('og:title', p.type === 'article' ? p.title.replace(` – ${me.name}`, '') : p.title), meta('og:description', p.description), meta('og:url', url(p.path)),
  meta('og:image', url(p.image)), meta('og:image:width', 1200), meta('og:image:height', 630), meta('og:image:alt', p.alt),
  ...(p.type === 'article' ? [meta('article:published_time', p.date), meta('article:modified_time', p.updated), meta('article:author', url('/'))] : []),
  meta('twitter:card', 'summary_large_image'),
  `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': p.graph }).replace(/</g, '\\u003c')}</script>`,
]);
// Everything comes from the site itself. Styles in the markup carry the bars of the timeline, blobs the drawn grounds (designs/flow.js).
const POLICY = "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'";
// Without a script the cells are a plain grid with their titles below the pictures
const PLAIN = `.cells{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(260px,100%),1fr));gap:12px}.cell{position:relative;inset:auto;border-radius:20px}.cells .cell img{position:static;display:block!important;width:100%;aspect-ratio:1.6}.tag{position:static;display:block;padding:12px 16px 16px;background:var(--c-petrol)}.tag :is(span,b span,i span){position:static;white-space:normal}.tag i,.go,.space{display:none}.more{display:block;margin-top:6px;opacity:1;font-weight:400}.chips,[data-copy],[data-years]{display:none}.time{--start:var(--first)!important}.time .past a{height:auto!important;min-height:46px;visibility:visible!important;opacity:1!important}`;

/** styles, script: addresses; modules: those the script needs, for the browser to fetch at once; fonts: those of the first screen. */
export const document = (p, { styles, script, modules, fonts }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${POLICY}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(p.title)}</title>
${about(p).join('\n')}
<meta name="author" content="${esc(me.name)}">
<meta name="theme-color" content="#0d0d09">
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="alternate" type="application/atom+xml" title="${esc(me.name)}" href="/feed.xml">
${fonts.map((f) => `<link rel="preload" href="${f}" as="font" type="font/woff2" crossorigin>`).join('\n')}
<link rel="stylesheet" href="${styles}">
<script type="module" src="${script}"></script>
${modules.map((m) => `<link rel="modulepreload" href="${m}">`).join('\n')}
<link rel="preload" href="/data/cut2-256.json" as="fetch" crossorigin fetchpriority="low">
<link rel="preload" href="/data/cut2-256-quarter.bin" as="fetch" crossorigin fetchpriority="low">
<noscript><style>${PLAIN}</style></noscript>
</head>
<body>
<canvas id="field" aria-hidden="true" data-about="/data/cut2-256.json" data-quarter="/data/cut2-256-quarter.bin" data-half="/data/cut2-256-half.bin" data-full="/data/cut2-256-full.bin"></canvas>
${bar}
<main id="view" tabindex="-1">${p.body}
</main>
</body>
</html>
`;

// ───────────────────────── Files beside the pages ─────────────────────────
export const extras = {
  'robots.txt': `User-agent: *\nAllow: /\n\nSitemap: ${url('/sitemap.xml')}\n`,
  'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.filter((p) => !p.hidden).map((p) => `  <url><loc>${url(p.path)}</loc>${p.updated ? `<lastmod>${p.updated}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`,
  'feed.xml': `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">
  <title>${esc(me.name)}</title>
  <id>${url('/')}</id>
  <link href="${url('/')}"/>
  <link rel="self" href="${url('/feed.xml')}"/>
  <updated>${posts.map((p) => p.updated ?? p.date).sort().at(-1)}T00:00:00Z</updated>
  <author><name>${esc(me.name)}</name><uri>${url('/')}</uri></author>
${posts.map((p) => `  <entry>
    <title>${esc(p.title)}</title>
    <id>${url(addressOf(p))}</id>
    <link href="${url(addressOf(p))}"/>
    <published>${p.date}T00:00:00Z</published>
    <updated>${p.updated ?? p.date}T00:00:00Z</updated>
    <summary>${esc(p.summary)}</summary>
  </entry>`).join('\n')}
</feed>\n`,
  'site.webmanifest': JSON.stringify({ name: me.name, short_name: me.name, start_url: '/', display: 'browser', background_color: '#0d0d09', theme_color: '#0d0d09',
    icons: [192, 512].map((size) => ({ src: `/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png' })) }),
};
