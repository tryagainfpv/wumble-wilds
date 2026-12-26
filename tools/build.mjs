// One self-contained page: node tools/build.mjs -> dist/index.html
import { build } from 'esbuild'; import fs from 'fs';
const r = await build({ entryPoints: ['js/main.js'], bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', alias: { three: './vendor/three.module.min.js' }, legalComments: 'inline' });
let h = fs.readFileSync('index.html', 'utf8').replace(/<script type="importmap">.*?<\/script>/s, ''); const js = r.outputFiles[0].text.replace(/<\/script/g, '<\\/script').replace(/<head/g, '<\\x68ead').replace(/<!--/g, '<\\!--');
h = h.replace(/<script type="module" src="[^"]+"><\/script>/, () => `<script type="module">${js}</script>`); fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', h); console.log('dist/index.html', (h.length / 1e6).toFixed(2), 'MB');
