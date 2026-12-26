import fs from 'fs'; import { open } from './lib.mjs'; const { p, close } = await open(); await p.evaluate(fs.readFileSync(new URL('./logic_bot.js', import.meta.url), 'utf8'));
const ev = async (n, f, a) => { const r = await p.evaluate(f, a); console.log(n, JSON.stringify(r)); return r; }, shot = async n => { await p.evaluate(() => G.draw()); await p.screenshot({ path: `shots/${n}.png`, timeout: 120000 }); };
const catchIt = sp => { for (let k = 0; k < 8; k++) { const a = G.battle.actors.find(a => a.wild && a.sp.id === sp); if (!a) { if (G.S.buddies.some(b => b.sp === sp)) break; B.step(60); continue; } B.walk(a.pos.x, a.pos.z, 6, 30); const P = G.player; P.camYaw = Math.atan2(a.pos.x - P.pos.x, a.pos.z - P.pos.z); P.camPitch = .15; B.step(25, { b: { RT: 1 } }); B.step(220); if (G.S.buddies.some(b => b.sp === sp)) break; } return B.st(); };
try { await ev('start', () => { G.hud.start(true); B.step(30, {}); B.step(50, { ls: [0, -1] }); B.step(40); return B.st(); }); await shot('logic_t_look');
  await ev('look', () => { B.step(30, { rs: [1, 0] }); B.step(40); return B.st(); });
  await ev('wood', () => { const r = B.gather("wood", 5); B.step(60); return [r, B.st()]; }); await shot('logic_t_wood');
  await ev('twigsy', catchIt, 'twigsy'); await ev('st', () => { B.walk(8, -8, 1); B.tap('UP'); B.step(20); return [G.mode, G.base.pick, G.base.plan, B.st()]; }); await shot('logic_t_build');
  await ev('place', () => { B.tap('A'); B.step(40); return B.st(); }); await ev('job', () => { if (G.mode === 'build') B.tap('B'); const s = G.base.stations()[0]; if (!s) return 'no station'; B.walk(s.pos.x, s.pos.z, 3.2, 10); B.step(10); B.tap('X'); B.step(5); return [G.mode, G.offers.length]; }); await shot('logic_t_pick');
  await ev('assign', () => { B.tap('A'); B.step(40); if (G.mode === 'menu') B.tap('B'); B.step(60); return B.st(); });
  await ev('house', () => { B.walk(16, 0, 1.5, 10); B.tap('UP'); B.step(10); const a = [G.base.pick, G.mode]; B.tap('A'); B.step(40); a.push(G.base.pick); B.tap('A'); B.step(30); if (G.mode === 'build') B.tap('B'); B.step(20); return [a, B.st()]; });
  await ev('sproutle', catchIt, 'sproutle'); await ev('after', () => { B.step(200); return B.st(); }); await shot('logic_t_after');
  await ev('work60', () => { const w = G.S.res.wood; B.step(1800); return [w, G.S.res.wood, B.st()]; });
  await ev('save', () => { G.save(); const s = JSON.parse(localStorage.getItem('wumble-wilds-1')); s.baseT -= 3600e3; localStorage.setItem('wumble-wilds-1', JSON.stringify(s)); G.load(); B.step(3); const a = B.st(); B.step(150); return [a, B.st()]; }); await shot('logic_t_back');
  console.log('ERRS', await p.evaluate(() => __errs)); } finally { await close(); }
