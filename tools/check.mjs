// Checks the site in dist/ before it is published: node tools/check.mjs [--complete]
//
// Every address within the site leads to a file and every #section to an element; every page has what search engines and
// link previews need; nothing is loaded from other sites; the private details in the CV are nowhere else.
// --complete: the CV has to be there too.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { extname, join, posix, resolve } from 'node:path';
import { SITE, pages } from '../pages/document.js';
import { me } from '../shared/content.js';

const DIST = resolve(import.meta.dirname, '../dist'), complete = process.argv.includes('--complete');
const faults = [], fault = (where, what) => faults.push(`${where}: ${what}`);
const files = readdirSync(DIST, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name).slice(DIST.length));
const read = (path) => readFileSync(join(DIST, path), 'utf8'), plain = (text) => text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const attributes = (html, name) => [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, 'g'))].map((m) => plain(m[1]));
const fileOf = (path) => (path.endsWith('/') ? `${path}index.html` : path);
const idsOf = (path) => new Set(attributes(read(fileOf(path)), 'id'));

function lead(where, address, page) {
  const { origin, pathname, hash } = new URL(address, SITE + page);
  if (origin !== SITE) return;
  if (pathname === me.cv.href && !complete) return;
  if (!existsSync(join(DIST, fileOf(pathname)))) return fault(where, `${address} does not exist`);
  if (hash && !idsOf(pathname).has(hash.slice(1))) fault(where, `${address} has no such section`);
}

const titles = new Set(), descriptions = new Set();
for (const { path, hidden } of pages) {
  const html = read(fileOf(path)), one = (pattern) => plain(html.match(pattern)?.[1] ?? ''), meta = (name) => one(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`));
  for (const name of ['href', 'src', 'data-about', 'data-quarter', 'data-half', 'data-full']) attributes(html, name).forEach((a) => lead(path, a, path));
  attributes(html, 'srcset').forEach((set) => set.split(',').forEach((part) => lead(path, part.trim().split(' ')[0], path)));
  for (const [, tag, address] of html.matchAll(/<(img|script|link rel="(?:stylesheet|preload|modulepreload|icon)"|iframe|source)[^>]*?\s(?:src|href)="(https?:[^"]*)"/g)) fault(path, `${tag} from another site: ${address}`);
  const headings = html.match(/<h1[\s>]/g)?.length ?? 0, ids = attributes(html, 'id'), title = one(/<title>([^<]*)</);
  if (headings !== 1) fault(path, `${headings} h1`);
  if (new Set(ids).size !== ids.length) fault(path, `repeated id ${ids.find((id, i) => ids.indexOf(id) !== i)}`);
  if (/<img(?![^>]*\salt=)/.test(html)) fault(path, 'picture without alt');
  if (title.length < 10 || title.length > 65 || titles.has(title)) fault(path, `title of ${title.length} characters: ${title}`);
  titles.add(title);
  if (hidden) { if (meta('robots') !== 'noindex') fault(path, 'should not be indexed'); continue; }
  const description = meta('description');
  if (description.length < 70 || description.length > 165 || descriptions.has(description)) fault(path, `description of ${description.length} characters`);
  descriptions.add(description);
  if (one(/<link rel="canonical" href="([^"]*)"/) !== SITE + path || meta('og:url') !== SITE + path) fault(path, 'canonical address');
  lead(path, meta('og:image'), path);
  const image = readFileSync(join(DIST, new URL(meta('og:image')).pathname)); let at = 2;      // the size stands in the first frame header of a JPEG
  while (at < image.length && !(image[at + 1] >= 0xc0 && image[at + 1] <= 0xc2)) at += 2 + image.readUInt16BE(at + 2);
  if (image.readUInt16BE(at + 7) !== 1200 || image.readUInt16BE(at + 5) !== 630) fault(path, 'share picture is not 1200 x 630');
  try { if (!JSON.parse(one(/<script type="application\/ld\+json">([^]*?)<\/script>/))['@graph'].length) fault(path, 'empty structured data'); } catch (e) { fault(path, `structured data: ${e.message}`); }
  if (!read('/sitemap.xml').includes(`<loc>${SITE}${path}</loc>`)) fault(path, 'not in the sitemap');
}
for (const file of files) {
  const type = extname(file);
  if (type === '.css') for (const [, address] of read(file).matchAll(/url\(["']?([^"')]+)["']?\)/g)) if (!address.startsWith('data:') && !address.startsWith('#')) lead(file, address, file);
  if (type === '.js') for (const [, address] of read(file).matchAll(/(?:\bfrom |\bimport |\bimport\(|\bnew URL\()'(\.[^']+)'/g)) lead(file, posix.join(posix.dirname(file), address), file);
  if (['.html', '.js', '.css', '.json', '.xml', '.txt'].includes(type) && /(?:\+41|0041|\b07\d)[\s().-]*(?:\d[\s().-]*){7,}/.test(type === '.json' ? '' : read(file).replace(/\d+\.\d+|#[\da-f]+/gi, ''))) fault(file, 'looks like a phone number');
}
if (complete && !existsSync(join(DIST, me.cv.href))) fault('dist/', 'the CV is missing');

console.log(faults.length ? faults.join('\n') : `dist/: ${pages.length} pages and ${files.length} files checked, no faults`);
process.exit(faults.length ? 1 : 0);
