// Start-up order and the frame loop. Owner: director
import * as THREE from 'three';
import { G } from './core.js';
import { initWorld } from './world.js'; import { initEnv } from './env.js'; import { initFx } from './fx.js'; import { initAudio } from './audio.js';
import { initPlayer } from './player.js'; import { initBattle } from './battle.js'; import { initBase } from './base.js'; import { initTutorial } from './tutorial.js'; import { makeCreature, creatureFlash, template } from './creatures.js'; import { makeRes, makeOrb } from './props.js'; import { makePiece } from './rooms.js'; import { portrait, pieceIcon } from './icons.js'; import { SPECIES, PIECES, RES } from './data.js'; import { initHud } from './hud.js';
const bar = document.getElementById('bar'), P = new URLSearchParams(location.search); G.test = P.has('test');
const step = async (p, k = .7) => { p *= k; bar.style.width = Math.round(p * 100) + '%'; await new Promise(r => setTimeout(r)); };
const errs = window.__errs = []; const safe = (n, f) => { try { return f(); } catch (e) { const m = n + ': ' + (e.stack || e); if (!errs.includes(m) && errs.length < 30) { errs.push(m); console.error(m); } } };
G.renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c'), antialias: true, powerPreference: 'high-performance' });
G.scene = new THREE.Scene(); G.camera = new THREE.PerspectiveCamera(62, 1, .3, 9000); if (P.has('q')) G.S.opts.quality = +P.get('q');
G.load(); if (P.has('new')) G.reset(); if (P.has('q')) G.S.opts.quality = +P.get('q');
await step(.05); G.world = await initWorld(G, p => step(.05 + p * .6)); await step(.68);
G.env = await initEnv(G); await step(.85); G.audio = initAudio(G); G.fx = initFx(G); G.hud = initHud(G); G.player = initPlayer(G); await step(.9);
G.base = initBase(G); G.battle = initBattle(G); G.tut = initTutorial(G); await step(1);
const size = () => { const w = innerWidth, h = innerHeight; G.camera.aspect = w / h; G.camera.updateProjectionMatrix(); G.env.resize(w, h); }; size(); addEventListener('resize', size);
// build every model, picture and shader behind the loading screen, so the first meeting with a wumble never stutters
G.warm = async () => { const N = SPECIES.length + PIECES.length, g = new THREE.Group(); let n = 0, t = performance.now(); const tick = async () => { n++; if (performance.now() - t > 40) { await step(.7 + .27 * n / N, 1); t = performance.now(); } };
  for (const s of SPECIES) { safe('warm', () => { template(s.id); portrait(s.id); }); await tick(); } for (const q of PIECES) { safe('warm', () => { pieceIcon(q.id); G.base.heights(q.id); g.add(makePiece(q.id), makePiece(q.id, true)); }); await tick(); }
  safe('warm', () => { for (const k in RES) g.add(makeRes(k)); g.add(makeOrb(), makeCreature(SPECIES[0].id)); const f = makeCreature(SPECIES[0].id); creatureFlash(f, 1); g.add(f); const seen = new Set(), inst = []; g.traverse(m => { if (m.isMesh && !m.isInstancedMesh && !seen.has(m.material)) { seen.add(m.material); inst.push(new THREE.InstancedMesh(m.geometry, m.material, 1)); } }); g.add(...inst); G.fx.warm(g); G.fx.ring(G.player.pos, 1, '#fff'); G.fx.pop(G.player.pos, '+1', '#fff'); const bm = G.fx.beam(G.player.pos.clone(), '#fff'); G.battle.warm(); g.position.set(0, G.world.height(0, 12), 12); G.scene.add(g); G.env.compile(); G.step(.016);
    const L = []; for (const o of [g, G.fx.root]) o.traverse(m => { L.push([m, m.visible, m.frustumCulled]); m.visible = true; m.frustumCulled = false; }); G.draw(); for (const [m, a, b] of L) { m.visible = a; m.frustumCulled = b; } bm.remove(); G.scene.remove(g); G.warmed = g; }); // kept: dropping the last user of a shader would delete it
  safe('warm', () => G.hud.warm()); await step(.98, 1); safe('warm', () => { G.step(.016); G.draw(); }); await step(1, 1); };
const music = () => { const p = G.player.pos, m = G.mode === 'title' ? 'title' : G.battle.music || (G.world.inCave(p.x, p.z, p.y) ? 'cave' : G.env.isNight ? 'night' : Math.hypot(p.x, p.z) < 110 ? 'home' : 'wild'); if (m !== G.track) { G.track = m; G.audio.music(m); } };
// one simulation step. Tests call G.step(dt) many times without drawing
G.step = dt => { G.dt = dt; G.time += dt; G.offers.length = 0; safe('input', () => G.pollInput(dt)); safe('hud', () => G.hud.update(dt));
  if (G.mode !== 'title' && !G.paused) { safe('battle', () => G.battle.update(dt)); safe('base', () => G.base.update(dt)); safe('player', () => G.player.update(dt)); safe('tut', () => G.tut.update(dt)); }
  else if (G.mode === 'title') safe('player', () => G.player.title(dt));
  safe('music', music); safe('offers', () => G.hud.offers(dt)); safe('fx', () => G.fx.update(dt)); safe('env', () => G.env.update(dt)); };
G.draw = () => safe('render', () => G.env.render());
if (!G.test || P.has('warm')) await G.warm();
if (G.test) document.getElementById('load').style.display = 'none'; document.getElementById('load').classList.add('gone'); setTimeout(() => document.getElementById('load').remove(), 700);
let last = performance.now(), saveT = 0;
const loop = t => { const dt = Math.min(.05, (t - last) / 1000); last = t; if (!G.frozen) { G.step(dt); G.draw(); if ((saveT += dt) > 10 && G.mode !== 'title') { saveT = 0; G.save(); } } requestAnimationFrame(loop); };
const keep = () => G.mode !== 'title' && G.save(); addEventListener('visibilitychange', () => document.hidden && keep());
document.getElementById('c').addEventListener('webglcontextlost', keep); document.getElementById('c').addEventListener('webglcontextrestored', () => location.reload());
addEventListener('pagehide', () => G.mode !== 'title' && G.save()); G.ready = true; G.frozen = G.test; requestAnimationFrame(loop);
