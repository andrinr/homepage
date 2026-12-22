// The pictures of link previews, photographed from the pages themselves, and the sizes of the icon:
//
//   node tools/pictures/share.mjs [address of the local server]
//
// Writes assets/share.jpg and posts/<slug>/share.jpg (1200 x 630) and, from assets/icons/favicon.svg, the other files in
// assets/icons/. With --icons it writes only those. Needs Google Chrome, which it starts for itself, and the local server (tools/serve.mjs).
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { posts } from '../../shared/content.js';

const args = process.argv.slice(2), only = args.includes('--icons');
const server = args.find((a) => a.startsWith('http')) ?? 'http://127.0.0.1:5231', from = (path) => new URL(`../../${path}`, import.meta.url);
const profile = mkdtempSync(join(tmpdir(), 'share-'));
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--hide-scrollbars', '--use-angle=metal', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const socket = new WebSocket(await new Promise((found) => { let log = ''; chrome.stderr.on('data', (part) => { log += part; const [address] = log.match(/ws:\/\/\S+/) ?? []; if (address) found(address); }); }));
await new Promise((open) => { socket.onopen = open; });
const waiting = new Map(); let sent = 0, sessionId;
socket.onmessage = ({ data }) => { const { id, result, error } = JSON.parse(data); if (error) throw new Error(error.message); waiting.get(id)?.(result); };
const send = (method, params = {}) => new Promise((done) => { waiting.set(++sent, done); socket.send(JSON.stringify({ id: sent, method, params, sessionId })); });
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const run = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
({ sessionId } = await send('Target.attachToTarget', { targetId: (await send('Target.createTarget', { url: 'about:blank' })).targetId, flatten: true }));
const shoot = async (options) => Buffer.from((await send('Page.captureScreenshot', options)).data, 'base64');

// The field first loads all its particles and then averages a few seconds of frames
const STYLE = '.bar { display: none } .land h1 { font-size: 76px } .land .lede { font-size: 31px } .land, .open { padding: 0 56px 52px !important; min-height: 630px !important }';
await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 630, deviceScaleFactor: 1, mobile: false });
for (const [page, file] of only ? [] : [['/', 'assets/share.jpg'], ...posts.map((p) => [`/posts/${p.slug}/`, `posts/${p.slug}/share.jpg`])]) {
  await send('Page.navigate', { url: server + page });
  await pause(1500);
  await run(`document.head.append(Object.assign(document.createElement('style'), { textContent: ${JSON.stringify(STYLE)} }))`);
  for (let i = 0; i < 80 && !(await run('!!window.__sim?.done')); i++) await pause(250);
  await pause(6000);
  writeFileSync(from(file), await shoot({ format: 'jpeg', quality: 86 }));
  console.log(file);
}

const svg = readFileSync(from('assets/icons/favicon.svg'), 'utf8');
// The colours for dark tabs are visible on every ground, so all the pictures have them
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
async function icon(size, ground = 'transparent', margin = 0) {
  await send('Emulation.setDeviceMetricsOverride', { width: size, height: size, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `data:text/html,${encodeURIComponent(`<style>body{margin:0;background:${ground}}svg{display:block;box-sizing:border-box;width:${size}px;height:${size}px;padding:${margin * size}px}</style>${svg}`)}` });
  await pause(200);
  return shoot({ format: 'png' });
}
// Phones cut the corners off themselves and want no transparency: the cells on the black of the field
for (const [size, name] of [[180, 'apple-touch-icon'], [192, 'icon-192'], [512, 'icon-512']]) writeFileSync(from(`assets/icons/${name}.png`), await icon(size, '#0d0d09', 0.19));
// An .ico file is a list of sizes followed by their PNG files
const sizes = [16, 32, 48], images = [];
for (const size of sizes) images.push(await icon(size));
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
sizes.forEach((size, i) => {
  const at = 6 + 16 * i;
  head[at] = head[at + 1] = size; head.writeUInt16LE(1, at + 4); head.writeUInt16LE(32, at + 6); head.writeUInt32LE(images[i].length, at + 8);
  head.writeUInt32LE(head.length + images.slice(0, i).reduce((sum, image) => sum + image.length, 0), at + 12);
});
writeFileSync(from('assets/icons/favicon.ico'), Buffer.concat([head, ...images]));
console.log('assets/icons');

socket.close(); chrome.kill();
await new Promise((gone) => chrome.on('exit', gone));
rmSync(profile, { recursive: true, force: true });
