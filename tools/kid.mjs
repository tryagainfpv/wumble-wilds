// kidtest driver: keeps one game page open. node tools/kid.mjs serve  |  node tools/kid.mjs '[steps]'
import http from 'http'; import { open } from './lib.mjs';
if (process.argv[2] !== 'serve') { const r = await fetch('http://127.0.0.1:7788', { method: 'POST', body: process.argv[2] }); console.log(await r.text()); process.exit(); }
let g = await open({ url: process.argv[3] || 'index.html?test&new&q=1' });
await g.p.evaluate(() => { window.__said = []; const o = G.say; G.say = (t, f) => { if (__said.at(-1) !== t) __said.push(t); o(t, f); };
  window.run = (pad, t, hold) => { window.__pad = pad || {}; for (let i = 0; i < Math.max(1, Math.round(t * 30)); i++) G.step(1 / 30); if (hold) return; window.__pad = {}; G.step(1 / 30); };
  // walk toward a point, steering like a child holding the stick
  window.go = (x, z, near = 2.5, max = 60) => { let t = 0; const P = G.player; while (t < max) { const dx = x - P.pos.x, dz = z - P.pos.z; if (Math.hypot(dx, dz) < near) break; const a = Math.atan2(dx, dz) - P.camYaw; window.__pad = { ls: [-Math.sin(a), -Math.cos(a)] }; G.step(1 / 30); t += 1 / 30; } window.__pad = {}; G.step(1 / 30); return +t.toFixed(1); };
  window.face = (x, z) => { const P = G.player; let i = 0; while (i++ < 120) { const a = Math.atan2(x - P.pos.x, z - P.pos.z) - P.camYaw, d = Math.atan2(Math.sin(a), Math.cos(a)); if (Math.abs(d) < .06) break; window.__pad = { rs: [-Math.sign(d) * Math.min(1, Math.abs(d) * 2 + .25), 0] }; G.step(1 / 30); } window.__pad = {}; G.step(1 / 30); };
  window.st = () => ({ mode: G.mode, tut: G.S.tut, idea: G.tut.idea, pos: [G.player.pos.x | 0, G.player.pos.z | 0], h: G.player.hearts, res: { ...G.S.res }, b: G.S.buddies.map(b => b.sp + b.lvl + ':' + b.at).join(' '), time: G.env.time.toFixed(1), said: __said.splice(0) }); });
console.log('ready');
http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', async () => { let out = ''; try { if (b === 'quit') { r.end('bye'); await g.close(); process.exit(); }
  for (const s of JSON.parse(b)) { if (s.e) out += JSON.stringify(await g.p.evaluate(s.e)) + '\n'; if (s.pad || s.t) await g.p.evaluate(([p, t, h]) => run(p, t, h), [s.pad, s.t || .1, s.hold]); if (s.shot) { out += JSON.stringify(await g.p.evaluate(() => { G.draw(); return [G.renderer.info.render.calls, G.renderer.info.render.triangles]; })) + '\n'; await g.p.screenshot({ path: `shots/${s.shot}.png`, timeout: 120000 }); } }
  out += JSON.stringify(await g.p.evaluate(() => [st(), __errs.splice(0)])); } catch (e) { out += 'ERR ' + e.message.slice(0, 400); } r.end(out); }); }).listen(7788, '127.0.0.1');
