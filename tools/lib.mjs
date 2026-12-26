import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import { chromium } from 'playwright-core';
const root = fileURLToPath(new URL('..', import.meta.url)), T = { '.html': 'text/html', '.js': 'text/javascript', '.png': 'image/png' };
export async function open({ url = 'index.html?test&new&q=1', w = 960, h = 540, ready = 'window.G&&G.ready', timeout = 60000 } = {}) {
  const srv = http.createServer((q, r) => { const f = path.join(root, q.url.split('?')[0]); if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r); }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); const p = await b.newPage({ viewport: { width: w, height: h } });
  p.on('response', r => r.status() === 404 && console.log('404', r.url())); p.on('pageerror', e => console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 4).join(' | '))); p.on('console', m => (m.type() === 'error' || m.type() === 'log') && console.log(m.type() + ':', m.text().slice(0, 500)));
  await p.goto(`http://127.0.0.1:${srv.address().port}/${url}`); if (ready) await p.waitForFunction(ready, null, { timeout }); return { p, close: async () => { await b.close(); srv.close(); } };
}
