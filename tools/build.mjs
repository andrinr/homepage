// Writes the site to dist/:
//
//   node tools/build.mjs
//
// Every page becomes a finished HTML file (pages/). Scripts, styles, pictures and data are copied to dist/static/ with a
// part of their hash in the name, so a browser can keep them for good and still gets every new version. Nothing is
// bundled or minified, and nothing has to be installed.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { me } from '../shared/content.js';
import { document, extras, pages } from '../pages/document.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'), DIST = join(ROOT, 'dist');
const from = (...path) => join(ROOT, ...path);
function write(path, content) { mkdirSync(dirname(join(DIST, path)), { recursive: true }); writeFileSync(join(DIST, path), content); }

rmSync(DIST, { recursive: true, force: true });

// ───────────────────────── Files with a hash in their name ─────────────────────────
const published = new Map();
/** Copies a file of the repository, changed by `change` if given, and returns its address. */
function publish(path, change = (content) => content) {
  if (!published.has(path)) {
    const content = change(readFileSync(from(path))), ext = extname(path);
    const address = `/static/${basename(path, ext)}.${createHash('sha256').update(content).digest('hex').slice(0, 10)}${ext}`;
    write(address, content);
    published.set(path, address);
  }
  return published.get(path);
}
const FILE = /\/(?:assets|data|posts)\/[\w./-]+\.\w+/g;
const withFiles = (text) => text.replace(FILE, (path) => publish(path.slice(1)));

// A module, after those it imports. A worker or a module loaded later is published too, but not fetched in advance.
const IMPORT = /(\bfrom |\bimport |\bimport\(|\bnew URL\()'(\.\.?\/[^']+\.js)'/g;
function module(path, needed) {
  const address = publish(path, (source) => source.toString().replace(IMPORT, (_, how, file) => {
    const other = relative(ROOT, resolve(dirname(from(path)), file)), now = !how.endsWith('(');
    return `${how}'./${basename(module(other, now ? needed : new Set()))}'`;
  }));
  needed.add(address);
  return address;
}

// ───────────────────────── Pages ─────────────────────────
const needed = new Set(), script = module('app.js', needed);
needed.delete(script);
const fonts = ['assets/fonts/mona-sans.woff2'].map((f) => publish(f));
const css = withFiles(['fonts.css', 'base.css', 'designs/cells.css'].map((f) => readFileSync(from(f), 'utf8')).join('\n'));
const styles = `/static/site.${createHash('sha256').update(css).digest('hex').slice(0, 10)}.css`;
write(styles, css);
for (const p of pages) write(p.path.endsWith('/') ? `${p.path}index.html` : p.path, withFiles(document(p, { styles, script, modules: [...needed], fonts })));

// ───────────────────────── Files at fixed addresses ─────────────────────────
for (const [name, content] of Object.entries(extras)) write(name, content);
for (const name of readdirSync(from('assets/icons'))) cpSync(from('assets/icons', name), join(DIST, name));
// The CV has private contact details and is not in the repository. On GitHub it comes from a secret (publish.yml).
if (existsSync(from('cv.pdf'))) cpSync(from('cv.pdf'), join(DIST, me.cv.href));
else console.warn('cv.pdf is missing: the link to the CV will not work');

const count = readdirSync(DIST, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).length;
console.log(`dist/: ${pages.length} pages, ${count} files`);
