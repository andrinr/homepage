// The site on this computer, as it is published: node tools/serve.mjs [port]
//
// Builds dist/ (tools/build.mjs), again whenever a page is asked for after a file has changed, and answers like the
// server of the published site: an address without the slash at its end leads to the one with it, a missing one gets
// 404.html. data/ is served in full, for ?data=<name>.
import { spawnSync } from 'node:child_process';
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..'), port = +(process.argv[2] ?? 5231);
const SOURCES = ['app.js', 'base.css', 'field.js', 'fonts.css', 'cv.pdf', 'assets', 'data', 'designs', 'pages', 'posts', 'shared', 'tools/build.mjs'];
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', jpg: 'image/jpeg', png: 'image/png', avif: 'image/avif', ico: 'image/x-icon', woff2: 'font/woff2', pdf: 'application/pdf', xml: 'application/xml', txt: 'text/plain; charset=utf-8', webmanifest: 'application/manifest+json' };
const changed = (path) => { const s = statSync(path, { throwIfNoEntry: false }); return !s ? 0 : s.isDirectory() ? Math.max(s.mtimeMs, ...readdirSync(path).map((f) => changed(join(path, f)))) : s.mtimeMs; };
let built = 0;
function build() {
  const newest = Math.max(...SOURCES.map((path) => changed(join(ROOT, path))));
  if (newest > built && spawnSync(process.execPath, [join(ROOT, 'tools/build.mjs')], { stdio: 'inherit' }).status === 0) built = newest;
}

createServer((request, response) => {
  const { pathname, search } = new URL(request.url, 'http://localhost'), path = normalize(decodeURIComponent(pathname));
  if (!extname(path) && !path.endsWith('/')) return response.writeHead(301, { Location: `${path}/${search}` }).end();
  if (path.endsWith('/')) build();
  const file = [join(ROOT, 'dist', path.endsWith('/') ? `${path}index.html` : path), path.startsWith('/data/') && join(ROOT, path)].find((f) => f && existsSync(f));
  const answer = file ?? join(ROOT, 'dist/404.html');
  response.writeHead(file ? 200 : 404, { 'Content-Type': TYPES[extname(answer).slice(1)] ?? 'application/octet-stream', 'Content-Length': statSync(answer).size, 'Cache-Control': path.startsWith('/static/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
  request.method === 'HEAD' ? response.end() : createReadStream(answer).on('error', () => response.destroy()).pipe(response);
}).listen(port, '127.0.0.1', () => { build(); console.log(`http://127.0.0.1:${port}/`); });
