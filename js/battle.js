// Wild wumbles, catching, party buddies, fights and bosses. Owner: battle
import * as THREE from 'three';
import { SPECIES, BY_ID, MOVES, TYPES, BIOMES, WAVES, typeMult, statsAt, TIER_LEVELS } from './data.js';
import { makeCreature, creatureFlash } from './creatures.js';
import { Rigged } from './anim.js';
import { icon, portrait } from './icons.js';
import { toonVC, paint, merge } from './look.js';

const PI = Math.PI, TAU = PI * 2, rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const HOVER = { bizzle: .7, glimmoth: .9, flutterfae: .8, gloomcap: .35, skysnake: .8, b_nightjester: .8, hootnaut: .5, voltick: .5, skelpup: .15 };
const WILD_MAX = 18, HOME_R = 52, NAP = 30, MAXLVL = 50;
// ---- fight numbers, tuned with tools/battle_test.mjs. Index = tier 1..5 ----
const HITS = [0, 9, 12, 15, 17, 19];              // plain hits a buddy of the same level needs to make a wild one dizzy
const BITE = [0, .13, .18, .21, .23, .25];        // share of a buddy's energy that one warning circle takes
const WARN = [0, 1.4, 1.3, 1.2, 1.15, 1.1];       // seconds a wild one's circle takes to fill
const DIZZY = [0, 13, 12, 11, 10, 10];            // seconds to throw the orb
const CATCH = [[.65, .9, 1], [.65, 1], [.55, .9, 1], [.4, .7, 1], [.2, .55, .85, 1], [.1, .5, .8, 1]]; // chance of throw 1, 2, 3... ([0] = bosses)
const PUFF = 1.3; // seconds a buddy needs after a jump for nothing
const BOSS_HITS = 22, BOSS_BITE = .125, WORN = 5.6; // hits for all three hearts, bite, seconds a boss is worn out
const match = m => m > 1 ? 1.9 : m < 1 ? .5 : 1;                              // right type is a lot better
const mightOf = d => d >= 0 ? Math.min(2.2, 1 + d * .06) : Math.max(.15, 1 + d * .13); // my hits, d = my level - its level
const biteOf = d => clamp(1 + d * .15, .4, 3);                                 // its hits, d = its level - my level
const BURST = { grass: 'leaf', water: 'splash', fire: 'flame', electric: 'spark', air: 'puff', rock: 'rock', ice: 'snow', bug: 'leaf', ghost: 'puff', fairy: 'star', steel: 'spark', dragon: 'flame', fight: 'star' };
// how each kind of wild one fights: hop = sidestep, back = jump away, shot = circle on you, dash = runs down a line, slam = big ring round itself, then it needs a breather
const STYLE = { curious: ['shot', 'hop', 'shot', 'slam'], playful: ['hop', 'dash', 'hop', 'shot', 'slam'], sleepy: ['shot', 'slam'], shy: ['back', 'shot', 'hop', 'back', 'slam'], grumpy: ['dash', 'shot', 'hop', 'dash', 'slam'] };
// each boss: the new trick of heart 1, 2 and 3
const TRICKS = { b_mossback: ['slam', 'rain', 'charge'], b_tidalord: ['lanes', 'rain', 'waves'], b_shellking: ['charge', 'waves', 'sweep'], b_gemgolem: ['cross', 'quarters', 'rain2'], b_sphinxy: ['fan', 'quarters', 'donut'], b_stormroc: ['chase', 'donut', 'cross'], b_nightjester: ['blink', 'chase', 'blink2'], b_ironrex: ['charge', 'sweep', 'charge2'], b_frostmammoth: ['lanes', 'waves', 'chargerain'], b_volcadragon: ['sweep', 'rain2', 'inferno'] };
const BOSSES = SPECIES.filter(s => s.boss), WILDS = SPECIES.filter(s => !s.boss);
const INK = '#2b2350';
export const xpNeed = lvl => 12 + lvl * 6;

export function initBattle(G) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), t1 = V(), t2 = V(), camF = V(), orbFrom = V(), lastP = V(1e9, 0, 0);
  const actors = [], nap = new Map(), timers = [], bossOf = {}, beams = {};
  const after = (t, f) => timers.push({ t, f });
  const sfx = (n, a, o) => G.audio?.sfx?.(n, { pos: a?.pos, ...o });
  const mode = () => G.mode === 'play';
  let active = null, camYaw = 0, frame = 0, spawnT = 0, fill = 0, throwCd = 0, aiming = false, fightT = 0, foe = null, bossFight = null, wantAttack = 0, kidSafe = 0, dodges = 0;

  // ---------- helpers ----------
  const S = () => G.S, P = () => G.player;
  const dist2 = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2, dist = (a, b) => Math.sqrt(dist2(a, b));
  const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
  const adiff = (a, b) => { let d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return Math.abs(d); };
  const homeD = p => Math.hypot(p.x, p.z);
  const inView = (x, z) => { const dx = x - G.camera.position.x, dz = z - G.camera.position.z, d = Math.hypot(dx, dz); return d < 4 || (dx * camF.x + dz * camF.z) / d > .5 * Math.hypot(camF.x, camF.z); };
  const surface = (x, z) => { const h = G.world.height(x, z), w = G.world.water(x, z); return w > h ? w : h; };
  const alive = a => a && !a.gone && a.hp > 0;
  const nearWater = (x, z) => G.world.water(x, z) > G.world.height(x, z) + .5;
  const wetOk = a => a.sp.type === 'water' || a.sp.plan === 'fish' || a.hover > 0 || a.sp.ride === 'fly';

  const isFlyer = a => a.hover > 0 || a.sp.ride === 'fly' || a.sp.plan === 'bird';
  function makeActor(sp, lvl, x, z, o = {}) {
    const model = makeCreature(sp.id), u = model.userData, st = statsAt(sp, lvl);
    model.traverse(m => { if (m.isMesh) m.castShadow = true; });
    const a = { sp, buddy: null, wild: false, boss: false, lvl, hp: st.hp, maxHp: st.hp, atk: st.atk, speed: st.speed, pos: V(x, 0, z), vel: V(), yaw: rnd(-PI, PI), model, anim: new Rigged(model, sp),
      height: u.height || sp.size, radius: u.radius || sp.size * .5, state: 'idle', ridden: false, t: rnd(1, 3), acc: 0, cd: 0, busy: 0, mi: 0, flash: 0, grow: 1, lift: 0, hover: HOVER[sp.id] || 0, swimming: false, spd: 0,
      home: V(x, 0, z), goal: V(x, 0, z), friend: 0, tries: 0, calm: 0, foe: null, dizzy: 0, sinceHit: 9, bar: 0, emote: null, si: 0, rest: 0, puff: 0, grace: 0, safe: 0, daze: 0, dash: 0, hop: 1, off: Math.random() * 16 | 0, ...o };
    a.pos.y = 1e4; a.pos.y = restY(a); sync(a); G.scene.add(model); actors.push(a); return a;
  }
  function drop(a) { if (a.gone) return; a.gone = true; for (const k of ['dome', 'bubble']) if (a[k]) { G.scene.remove(a[k]); a[k] = null; } G.scene.remove(a.model); const i = actors.indexOf(a); if (i >= 0) actors.splice(i, 1); if (B.aimTarget === a) B.aimTarget = null; if (foe === a) foe = null; }
  function restY(a) {
    const x = a.pos.x, z = a.pos.z; let h = G.world.height(x, z); const w = G.world.water(x, z);
    if (a.buddy && a.pos.y < 9e3) { const f = G.base?.floorAt?.(x, z, a.pos.y) ?? -Infinity; if (f > h) h = f; }
    const fly = a.hover + a.lift; a.airy = w > h + a.height * .3 && isFlyer(a); a.swimming = w > h + a.height * .3 && !a.airy;
    if (a.airy) return w + Math.max(fly, .5 + a.height * .22) + Math.sin(G.time * 2 + a.off) * .12;
    if (a.swimming) return Math.max(h, w - a.height * (a.sp.plan === 'fish' ? (a.boss ? .16 : .3) : .45));
    return Math.max(h, w) + fly;
  }
  function sync(a) { a.model.position.copy(a.pos); a.model.rotation.set(0, a.yaw, 0); if (a.state !== 'capture') a.model.scale.setScalar(a.grow * (a.shrink || 1)); }
  function face(a, yaw, dt, k = 7) { a.yaw = G.lerpAngle(a.yaw, yaw, Math.min(1, dt * k)); }
  // walk towards x,z. true when there
  function go(a, x, z, speed, dt, stop = .5) {
    const dx = x - a.pos.x, dz = z - a.pos.z, d = Math.hypot(dx, dz);
    if (d < stop) { halt(a, dt); return true; }
    face(a, Math.atan2(dx, dz), dt, 8); a.spd += (speed - a.spd) * Math.min(1, dt * 5);
    const s = Math.min(a.spd * dt, d); a.pos.x += dx / d * s; a.pos.z += dz / d * s; return false;
  }
  const halt = (a, dt) => { a.spd *= Math.max(0, 1 - dt * 8); if (a.spd < .05) a.spd = 0; };
  function gait(a) {
    if (a.busy > 0 && a.spd < .3) return;
    const m = a.spd > .35; a.anim.set(a.swimming ? 'swim' : a.airy ? 'fly' : a.lift > 1 ? (m ? 'fly' : 'glide') : a.hover ? (m ? 'fly' : 'idle') : m ? (a.spd > a.speed * .62 ? 'run' : 'walk') : 'idle');
  }

  // ---------- spawning ----------
  function speciesFor(biome, d) {
    const cap = d < 260 ? 1 : d < 520 ? 2 : 5; let tot = 0; const c = [];
    for (const s of WILDS) if (s.tier <= cap && (s.biomes.includes(biome) || (d < 260 && s.biomes.includes('plains')))) { const w = (S().seen[s.id] ? 1 : 2.2) * (s.tier <= 1 || d > 900 ? 1 : .6) * (s.tier > BIOMES[biome]?.tier + 1 ? .25 : 1); c.push([s, w]); tot += w; }
    if (!c.length) return null; let r = Math.random() * tot; for (const [s, w] of c) if ((r -= w) <= 0) return s; return c[0][0];
  }
  function levelFor(sp, d) { const [lo, hi] = TIER_LEVELS[sp.tier]; return d < 300 ? clamp(Math.round(rnd(1, 2.4)), lo, hi) : clamp(Math.round(lo + (hi - lo) * clamp(d / 2700, 0, 1) + rnd(-1.4, 1.4)), lo, hi); }
  const wildCount = () => { let n = 0; for (const a of actors) if (a.wild && !a.boss && !a.keep) n++; return n; };
  function spawnSome(first) {
    const p = P().pos, q = G.world.spawnPoint(p.x, p.z, first ? 22 : 42, first ? 75 : 88); if (!q) return;
    const d = Math.hypot(q.x, q.z); if (d < HOME_R + 2 || dist(q, p) < 18) return;
    if (!first && inView(q.x, q.z) && dist(q, G.camera.position) < 48) return;
    for (const s of BOSSES) if (!S().bosses[s.id] && Math.hypot(s.x - q.x, s.z - q.z) < 45) return;
    const wet = nearWater(q.x, q.z), sp = speciesFor(q.biome || G.world.biome(q.x, q.z), d); if (!sp) return;
    if (sp.plan === 'fish' && !wet) return; if (wet && sp.type !== 'water' && !HOVER[sp.id]) return;
    const n = sp.size < 1.05 && Math.random() < .4 ? 2 + (Math.random() < .3) : 1;
    for (let i = 0; i < n; i++) {
      const x = q.x + (i ? rnd(-4, 4) : 0), z = q.z + (i ? rnd(-4, 4) : 0); if (i && (nearWater(x, z) !== wet || Math.hypot(x, z) < HOME_R)) continue;
      addWild(sp, levelFor(sp, d), x, z);
    }
  }
  function addWild(sp, lvl, x, z, o) {
    const moods = sp.tier >= 3 ? ['curious', 'playful', 'sleepy', 'shy', 'grumpy', 'grumpy'] : ['curious', 'curious', 'playful', 'playful', 'sleepy', 'shy'];
    const a = makeActor(sp, lvl, x, z, { wild: true, mood: pick(moods), grow: .02, ...o }); if (a.mood === 'sleepy' && Math.random() < .5) { a.state = 'sleep'; a.t = rnd(10, 30); } return a;
  }

  // ---------- wild behaviour ----------
  function choose(a) {
    const r = Math.random(), m = a.mood;
    if (a.keep) { a.state = r < .4 ? 'graze' : 'walk'; a.t = rnd(3, 6); const y = Math.random() * TAU; a.goal.set(a.home.x + Math.sin(y) * 2.5, 0, a.home.z + Math.cos(y) * 2.5); return; }
    if ((m === 'sleepy' && r < .5) || (G.env?.isNight && a.sp.type !== 'ghost' && r < .5) || r < .05) { a.state = 'sleep'; a.t = rnd(12, 30); return; }
    if (m === 'playful' && r < .45) { let f = null, bd = 144; for (const b of actors) if (b !== a && b.wild && !b.boss) { const d = dist2(a.pos, b.pos); if (d < bd) { bd = d; f = b; } } a.state = 'play'; a.pal = f; a.t = rnd(4, 8); a.hop = 0; return; }
    if (a.sp.ride === 'fly' && r > .72) { a.state = 'soar'; a.t = rnd(7, 12); a.ang = Math.random() * TAU; return; }
    if (r < .3) { a.state = 'graze'; a.t = rnd(3, 6); a.hop = .5; return; }
    if (r < .42) { a.state = 'sit'; a.t = rnd(4, 9); return; }
    a.state = 'walk'; a.t = rnd(4, 9);
    for (let i = 0; i < 4; i++) { const an = Math.random() * TAU, d = rnd(4, 14); a.goal.set(a.home.x + Math.sin(an) * d, 0, a.home.z + Math.cos(an) * d); const wet = nearWater(a.goal.x, a.goal.z); if (homeD(a.goal) > HOME_R && (wet ? wetOk(a) : a.sp.plan !== 'fish')) return; }
    a.goal.copy(a.pos);
  }
  const wake = a => { if (a.state === 'sleep') { a.state = 'idle'; a.t = rnd(1, 2); } };
  function thinkWild(a, dt) {
    const p = P(), d = dist(a.pos, p.pos), pv = p.speed || 0;
    a.t -= dt; a.calm -= dt; a.cd -= dt; a.busy -= dt; a.sinceHit += dt; a.bar -= dt; a.emote = null; if (a.state !== 'soar') a.lift = Math.max(0, a.lift - dt * 3);
    if (a.state === 'capture') { if ((a.capT -= dt) < 0) { a.state = 'idle'; a.model.visible = true; } return; }
    if (a.dizzy > 0) { a.dizzy -= dt; a.emote = 'star'; halt(a, dt); a.anim.set('stunned'); if (a.dizzy <= 0) { a.hp = Math.ceil(a.maxHp * .5); a.tries = 0; a.state = 'idle'; a.t = 1; if (alive(active)) startFight(a, active); else quit(a); } return; }
    if (a.sinceHit > 8 && a.hp < a.maxHp && a.state !== 'fight') a.hp = Math.min(a.maxHp, a.hp + a.maxHp * .05 * dt);
    if (a.held > 0 && a.state !== 'fight') { a.held -= dt; halt(a, dt); if (d < 25 && a.state !== 'sleep') face(a, yawTo(a.pos, p.pos), dt, 4); if (a.state === 'sleep') { a.anim.set('sleep'); a.emote = 'zzz'; } else gait(a); return; }
    // reactions to the player
    if (mode() && a.state !== 'fight' && a.state !== 'flee' && a.state !== 'tired') {
      const up = a.state !== 'sleep';
      if (a.friend > 0 && d < 14 && d > 3) { a.state = 'approach'; a.t = 2; }
      else if (up && a.mood === 'curious' && d < 11 && a.calm < 0) { a.state = 'approach'; a.t = rnd(5, 9); a.calm = 22; a.anim.play('hop'); }
      else if (up && a.mood === 'shy' && !a.friend && d < 7 && pv > 3.2 && a.calm < 0 && !p.aiming) { a.state = 'flee'; a.t = rnd(1.6, 2.6); a.anim.play('jump'); }
      else if (up && a.mood === 'grumpy' && a.sp.tier >= 3 && !a.friend && d < 9 && a.calm < 0 && homeD(a.pos) > 200 && !B.peace && alive(active) && a.lvl < active.lvl + 9 && !bossFight && fightT <= 0) { startFight(a, alive(active) && !active.ridden && dist(active.pos, a.pos) < 15 ? active : p); sfx('hurt', a, { pitch: .7, vol: .5 }); }
      else if (!up && d < 3 && pv > 6.5 && Math.random() < dt * .8) wake(a);
    }
    switch (a.state) {
      case 'sleep': halt(a, dt); a.anim.set('sleep'); a.emote = 'zzz'; if (a.t < 0) { a.state = 'idle'; a.t = 2; } return;
      case 'sit': case 'tired': halt(a, dt); a.anim.set('sit'); break;
      case 'graze': halt(a, dt); if ((a.hop -= dt) < 0) { a.hop = rnd(1.6, 2.6); a.anim.play('eat'); } gait(a); break;
      case 'walk': if (go(a, a.goal.x, a.goal.z, a.speed * .32, dt)) a.t = Math.min(a.t, .3); gait(a); break;
      case 'play': {
        if (alive(a.pal)) { a.ang2 = (a.ang2 || a.off) + dt * 1.6; go(a, a.pal.pos.x + Math.sin(a.ang2) * 2.6, a.pal.pos.z + Math.cos(a.ang2) * 2.6, a.speed * .6, dt); if (dist2(a.pos, a.home) > 900 || (!wetOk(a) && a.swimming)) a.t = 0; } else halt(a, dt);
        if ((a.hop -= dt) < 0) { a.hop = rnd(1, 2); a.anim.play('hop'); } gait(a); break; }
      case 'soar': a.ang += dt * .45; a.lift = Math.min(7, a.lift + dt * 2.6); go(a, a.home.x + Math.sin(a.ang) * 14, a.home.z + Math.cos(a.ang) * 14, a.speed * .8, dt); gait(a); if (d < 9) a.t = 0; break;
      case 'approach': {
        const keep = 2.6 + a.radius, tied = (a.keep && Math.hypot(p.pos.x - a.home.x, p.pos.z - a.home.z) > 4.5 && dist(a.pos, a.home) > 4) || (!wetOk(a) && p.swimming);
        if (d > keep && !tied) go(a, p.pos.x, p.pos.z, a.speed * (a.friend ? .6 : .4), dt, keep); else { halt(a, dt); face(a, yawTo(a.pos, p.pos), dt); if ((a.hop -= dt) < 0) { a.hop = rnd(1.4, 2.6); a.anim.play(a.friend ? 'cheer' : 'hop'); } }
        if (d < 5) a.emote = 'heart'; if (d > 20) a.t = 0; gait(a); break; }
      case 'flee': { const y = yawTo(p.pos, a.pos) + Math.sin(a.off) * .5, gx = a.pos.x + Math.sin(y) * 6, gz = a.pos.z + Math.cos(y) * 6;
        if (!wetOk(a) && nearWater(gx, gz)) { a.t = 0; halt(a, dt); } else go(a, gx, gz, Math.min(5.2, a.speed * .85), dt); gait(a); if (a.t <= 0) { a.state = 'tired'; a.t = 6; a.calm = 14; a.home.copy(a.pos); } return; }
      case 'fight': return fightWild(a, dt);
      default: halt(a, dt); gait(a);
    }
    if (a.t < 0) choose(a);
  }
  function startFight(a, who) { a.state = 'fight'; a.foe = who; a.sinceHit = 0; a.lost = 0; a.si = 0; a.rest = 0; a.hopT = 0; a.held = 0; a.cd = 1; a.anim.play('hop'); }
  // it goes back to its day, all energy back. Nobody lost anything
  const quit = (a, happy) => { a.tok = (a.tok || 0) + 1; endZones(a); a.state = 'idle'; a.t = 1.5; a.calm = 25; a.foe = null; a.rest = 0; a.hopT = 0; if (happy) { a.anim.play('cheer'); a.wave = 3; a.friend = 0; const y = yawTo(P().pos, a.pos); a.state = 'walk'; a.t = 8; a.goal.set(a.pos.x + Math.sin(y) * 14, 0, a.pos.z + Math.cos(y) * 14); a.home.copy(a.goal); t1.copy(a.pos); t1.y += a.height; G.fx.burst(t1, { color: '#ff8fcf', n: 8, kind: 'heart' }); } };
  function fightWild(a, dt) {
    const p = P(); let f = a.foe; if (!f || f.sp && !alive(f)) f = a.foe = alive(active) ? active : null;
    if (!f && active?.leave > 0) { halt(a, dt); gait(a); face(a, yawTo(a.pos, p.pos), dt); a.sinceHit = Math.min(a.sinceHit, 5); return; } // politely waits for the next friend
    if (!f || p.napping || G.mode === 'build' || a.sinceHit > 26 || (a.lost = dist(a.pos, f.pos) > 25 ? a.lost + dt : 0) > 2.5) return quit(a);
    fightT = Math.max(fightT, 3); const d = dist(a.pos, f.pos), tier = a.spar ? 1 : a.sp.tier;
    if (a.hopT > 0) { a.hopT -= dt; const x = a.pos.x + a.hx * dt, z = a.pos.z + a.hz * dt; if (wetOk(a) || !nearWater(x, z)) { a.pos.x = x; a.pos.z = z; } return; } // a quick dash or hop
    if (a.rest > 0) { a.rest -= dt; a.emote = 'sword'; halt(a, dt); a.anim.set('stunned'); if (a.rest <= 0) { a.anim.play('hop'); a.cd = .5; } return; } // out of breath: hits count double
    if (a.busy > 0) { halt(a, dt); if (!a.lock) face(a, yawTo(a.pos, f.pos), dt, 3); return; }
    const seq = STYLE[a.mood] || STYLE.curious, act = seq[a.si % seq.length], slow = a.mood === 'sleepy' ? 1.2 : 1, T = WARN[tier] * slow;
    if (a.cd > 0 && !(act === 'slam' && d > a.radius + 3.2)) { if (d > a.radius + f.radius + 4.5) go(a, f.pos.x, f.pos.z, a.speed * .55, dt, 3); else { halt(a, dt); face(a, yawTo(a.pos, f.pos), dt); } gait(a); return; }
    const y = yawTo(a.pos, f.pos), hop = (yy, len, t) => { a.hopT = t; a.hx = Math.sin(yy) * len / t; a.hz = Math.cos(yy) * len / t; a.spd = 0; a.anim.play('hop'); }, mv = a.sp.moves ? a.sp.moves[a.mi++ % a.sp.moves.length] : 'bonk';
    if (act === 'hop' || act === 'back') { a.si++; hop(act === 'hop' ? y + (Math.random() < .5 ? 1.4 : -1.4) : y + PI, act === 'hop' ? 3.4 : 4, .32); sfx('jump', a, { vol: .5, pitch: 1.3 }); a.cd = .45; return; }
    if (act === 'shot') { a.si++; const both = tier >= 3 && f !== p && dist(a.pos, p.pos) < 16 && !p.ride, z = [C(f.pos.x, f.pos.z, 1.9 + f.radius * .5)]; if (both) z.push(C(p.pos.x, p.pos.z, 1.9)); a.busy = T + .35; a.cd = tier > 2 ? .7 : 1; blast(a, mv, z, T); return; }
    if (act === 'dash') { a.si++; const len = Math.min(15, d + 4.5); a.yaw = y; a.lock = true; a.busy = T + .5; a.cd = .8; blast(a, mv, [L(a.pos.x, a.pos.z, y, len, 1.8 + a.radius * 1.3)], T, { quiet: true, boom: () => { a.lock = false; hop(y, len - 1, .34); sfx('whoosh', a); } }); after(T + .6, () => { a.lock = false; }); return; }
    const r = a.radius + 3.6 + tier * .25; if (d > r - .6) { go(a, f.pos.x, f.pos.z, a.speed * .8, dt, r * .7); gait(a); if ((a.chase = (a.chase || 0) + dt) < 2.5) return; }
    a.chase = 0; a.si++; a.busy = T + .5; a.cd = .6; blast(a, mv, [C(a.pos.x, a.pos.z, r)], T + .25, { self: true, end: () => { if (a.state === 'fight') { a.rest = tier < 2 ? 3.6 : 3.1; a.busy = 0; t1.copy(a.pos); t1.y += a.height + .5; G.fx.pop?.(t1, icon('sword', 64), '#ffe14a'); } } });
  }
  const range = (a, b, mv) => { const m = MOVES[mv], r = a.radius + (b.radius || .4); return m.kind === 'melee' ? r + 1.1 : m.kind === 'wave' ? r + (m.r || 5) * .45 : r + 8; };

  // ---------- warning shapes on the ground: circles, rings, slices and lines. Outside the shape is always safe ----------
  const zones = [], SEG = 36, RNG = 6;
  const C = (x, z, r) => ({ x, z, r0: 0, r1: r, yaw: 0, half: PI }), R = (x, z, r0, r1) => ({ x, z, r0, r1, yaw: 0, half: PI }), Q = (x, z, yaw, half, r0, r1) => ({ x, z, r0, r1, yaw, half }), L = (x, z, yaw, len, w) => ({ x, z, yaw, len, w });
  function inZone(q, x, z, pad = 0) {
    const dx = x - q.x, dz = z - q.z; if (q.len) { const s = Math.sin(q.yaw), c = Math.cos(q.yaw), al = dx * s + dz * c; return al > -pad && al < q.len + pad && Math.abs(dx * c - dz * s) < q.w / 2 + pad; }
    const d = Math.hypot(dx, dz); return d < q.r1 + pad && (q.r0 <= 0 || d > q.r0 - pad) && (q.half >= PI || adiff(q.yaw, Math.atan2(dx, dz)) < q.half + pad / Math.max(d, 1)); }
  const danger = (x, z, pad) => { for (const k of zones) if (k.on && k.end < 0 && inZone(k, x, z, pad)) return k; return null; };
  function wayOut(x, z, pad) { for (let r = 1.5; r < 26; r += 1.5) { const o = Math.random() * TAU; for (let i = 0; i < 16; i++) { const y = o + i / 16 * TAU, X = x + Math.sin(y) * r, Z = z + Math.cos(y) * r; if (!danger(X, Z, pad)) return { x: X, z: Z, r, yaw: y }; } } return { x, z, r: 0, yaw: 0 }; }
  function zone(q, color, time) {
    let d = zones.find(d => !d.on);
    if (!d) {
      if (zones.length > 19) return null; const n = (SEG + 1) * (RNG + 1), ix = [];
      for (let i = 0; i < RNG; i++) for (let j = 0; j < SEG; j++) { const k = i * (SEG + 1) + j; ix.push(k, k + SEG + 1, k + 1, k + 1, k + SEG + 1, k + SEG + 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('edge', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); g.setIndex(ix);
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { p: { value: 0 }, c: { value: new THREE.Color() }, o: { value: 1 }, k: { value: .3 } },
        vertexShader: 'attribute vec2 edge;varying vec2 r;void main(){r=edge;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'uniform float p,o,k;uniform vec3 c;varying vec2 r;void main(){float rim=step(r.y,k),w=step(r.y,k*1.45)-rim,f=step(r.x,p),l=step(p-.05,r.x)*f;float a=max(max(rim*.95,w*.9),f*.38+.42+l*.2);vec3 b=mix(vec3(1.,.62,.05),c,max(f,rim));gl_FragColor=vec4(mix(mix(b,vec3(1.),f*.18+l*.5),vec3(1.),w),a*o);\n#include <colorspace_fragment>\n}' });
      d = { mesh: new THREE.Mesh(g, m), on: false }; d.mesh.frustumCulled = false; d.mesh.renderOrder = 3; zones.push(d); G.scene.add(d.mesh);
    }
    const a = d.mesh.geometry.attributes.position, e = d.mesh.geometry.attributes.edge, s = Math.sin(q.yaw), c = Math.cos(q.yaw); let k = 0;
    for (let i = 0; i <= RNG; i++) for (let j = 0; j <= SEG; j++, k++) { const u = i / RNG, v = j / SEG; let px, pz, near;
      if (q.len) { const lat = (u - .5) * q.w, al = v * q.len; px = q.x + s * al + c * lat; pz = q.z + c * al - s * lat; near = Math.min(q.w / 2 - Math.abs(lat), al, q.len - al); e.setXY(k, v, near); }
      else { const r = q.r0 + (q.r1 - q.r0) * u, y = q.yaw + (v * 2 - 1) * q.half; px = q.x + Math.sin(y) * r; pz = q.z + Math.cos(y) * r; near = Math.min(q.r1 - r, q.r0 > 0 ? r - q.r0 : 99, q.half < PI ? r * Math.sin(Math.min(PI / 2, (1 - Math.abs(v * 2 - 1)) * q.half)) : 99); e.setXY(k, u, near); }
      a.setXYZ(k, px, surface(px, pz) + .28, pz); }
    a.needsUpdate = e.needsUpdate = true; const U = d.mesh.material.uniforms; Object.assign(d, { len: 0, w: 0, r0: 0, r1: 0, half: PI, yaw: 0 }, q, { on: true, t: 0, time, end: -1, own: null }); d.mesh.visible = true; U.c.value.set(color); U.o.value = 1; U.p.value = 0; U.k.value = .2 + Math.min(.35, (q.len ? q.w : q.r1 - q.r0) * .035); return d;
  }
  const endZones = a => { for (const k of zones) if (k.on && k.own === a && k.end < 0) k.end = 0; }, clearZones = () => { for (const k of zones) { k.on = false; k.mesh.visible = false; } };
  function updZones(dt) {
    for (const d of zones) if (d.on) { const u = d.mesh.material.uniforms; d.t += dt; u.p.value = Math.min(1, d.t / d.time); if (d.end >= 0) { d.end += dt * 5; u.o.value = Math.max(0, 1 - d.end); if (d.end >= 1) { d.on = false; d.mesh.visible = false; } } else if (d.t > d.time + .6) d.end = 0; }
  }
  function splash(q, type, big) { // the shape goes off: a few bursts spread over it
    const col = TYPES[type].color, kind = BURST[type] || 'star', at = (x, z, r) => { t1.set(x, surface(x, z) + .3, z); G.fx.burst(t1, { color: col, n: big ? 9 : 7, kind, size: big ? 1.5 : 1 }); if (r) G.fx.ring(t1, r, col); };
    if (q.len) { for (let i = 0; i < 5; i++) { const l = q.len * (i + .5) / 5; at(q.x + Math.sin(q.yaw) * l, q.z + Math.cos(q.yaw) * l, i % 2 ? 0 : q.w * .6); } }
    else if (q.r0 <= 0 && q.half >= PI) at(q.x, q.z, q.r1); else { const n = q.half < PI ? 4 : 8, m = (q.r0 + q.r1) / 2; for (let i = 0; i < n; i++) { const y = q.yaw + ((i + .5) / n * 2 - 1) * q.half, r = q.half < PI ? q.r0 + (q.r1 - q.r0) * (.35 + .3 * (i % 2)) : m; at(q.x + Math.sin(y) * r, q.z + Math.cos(y) * r, q.half < PI ? 3 : 0); } if (q.half >= PI) { t1.set(q.x, surface(q.x, q.z) + .3, q.z); G.fx.ring(t1, q.r1, col); } }
  }
  const canHit = a => !a.gone && !(a.dizzy > 0) && a.state !== 'capture' && (a.boss ? a.woke && !(a.worn > 0) : a.state === 'fight');
  // one attack: the shapes fill up, then boom. o.g counts who was hit, o.boom runs at the boom, o.end after it
  function blast(a, mv, list, time, o = {}) {
    const tok = a.tok || 0, type = MOVES[mv].type || a.sp.type, on = list.map(q => { const d = zone(q, '#ff3d3d', time); if (d) d.own = a; return d; }), ok = () => canHit(a) && (a.tok || 0) === tok, m = list[0];
    const mx = m.len ? m.x + Math.sin(m.yaw) * m.len * .6 : m.r0 > 0 || m.half < PI ? m.x + Math.sin(m.yaw) * (m.r0 + m.r1) / 2 : m.x, mz = m.len ? m.z + Math.cos(m.yaw) * m.len * .6 : m.r0 > 0 || m.half < PI ? m.z + Math.cos(m.yaw) * (m.r0 + m.r1) / 2 : m.z;
    if (!o.quiet) after(Math.max(.05, time - (MOVES[mv].kind === 'shot' ? .85 : .5)), () => { if (ok()) G.fx.attack({ move: o.self && MOVES[mv].kind === 'shot' ? 'stomp' : mv, from: a, to: { pos: V(mx, surface(mx, mz), mz), height: .6, radius: .4, sp: a.sp, dummy: true }, dir: yawTo(a.pos, { x: mx, z: mz }) }); });
    after(time, () => {
      for (const d of on) if (d) d.end = Math.max(d.end, 0); if (!ok()) { if (o.g) o.g.off = true; return; }
      for (const q of list) splash(q, type, a.boss); sfx(a.boss ? 'bighit' : 'stomp', { pos: V(mx, a.pos.y, mz) }, { vol: a.boss ? .7 : .5 }); if (a.boss) G.fx.shake?.(.3); let hit = false;
      const p = P(), hi = p.pos.y - surface(p.pos.x, p.pos.z), k = o.g?.hits ? .5 : 1 /* one trick, one big bite */, into = (x, z, pad) => list.some(q => inZone(q, x, z, pad));
      if (!p.napping && into(p.pos.x, p.pos.z, p.ride ? p.ride.radius * .4 : .1) && hi < (p.ride ? p.ride.height + (a.boss ? 99 : 9) : 2.1) && kidSafe <= 0) { hit = true; if (p.ride?.sp) strike(a, p.ride, mv, k); else p.hurt?.(a.boss ? .5 : 1, a.pos); }
      if (alive(active) && !active.ridden && active.safe <= 0 && into(active.pos.x, active.pos.z, active.radius * .4)) { hit = true; strike(a, active, mv, k); }
      if (hit && o.g) o.g.hits++; o.boom?.(hit); o.end?.(hit); });
  }

  // ---------- damage: every hit takes a share, so a fight feels the same early and late ----------
  const bestLvl = () => { let m = 0; for (const u of S().party) { const b = G.buddy(u); if (b && b.lvl > m) m = b.lvl; } return m; };
  function strike(a, b, mv, k = 1) {
    if (!b || b.gone || b.hp <= 0 || b.dizzy > 0 || b.state === 'capture' || b.asleep) return; const m = MOVES[mv], mult = typeMult(m.type || a.sp.type, b.sp.type), d = a.lvl - b.lvl; let part;
    if (b.boss && !b.buddy && !(b.worn > 0)) { // the shield: the hit bounces and the buddy sees stars for a moment
      if (!b.woke) { if (ready(b)) wakeBoss(b); return; } if (b.bubble) b.bubble.hit = 1; t1.copy(b.pos).lerp(a.pos, clamp(b.radius / Math.max(1, dist(a.pos, b.pos)), 0, 1)); t1.y = b.pos.y + Math.min(b.height * .4, 2.5); G.fx.burst(t1, { color: '#bfefff', n: 9, kind: 'spark' }); sfx('bonk', b, { pitch: 1.9 }); if (a.buddy) { G.input.rumble(.1, .3, 80); if (!a.ridden) { a.daze = 1.3; a.cd = Math.max(a.cd, 1.6); } } return; }
    if (b.buddy) part = (a.boss ? BOSS_BITE * (1 - mercy(a) * .05) : BITE[a.spar ? 1 : a.sp.tier]) * (mult > 1 ? 1.2 : mult < 1 ? .75 : 1) * biteOf(d) * (b.sp.boss ? .8 : 1);
    else part = (m.power / 13) ** .6 / (b.boss ? BOSS_HITS : b.spar || b.sure ? 5 : HITS[b.sp.tier]) * match(mult) * mightOf(d) * (1 + (a.sp.tier - 1) * .03) * (a.sp.boss ? 1.1 : 1) * (b.state === 'sleep' ? 3 : b.rest > 0 ? 2 : 1) * (b.boss ? 1 : 1 + b.friend * .1);
    const dmg = b.maxHp * Math.min(b.buddy ? .7 : b.boss ? .17 : .6, part * k * rnd(.9, 1.1)), big = b.rest > 0 || b.worn > 0;
    b.hp -= dmg; b.flash = 1; b.sinceHit = 0; b.bar = 6; if (!big || b.buddy) b.anim.play('hurt'); t1.copy(b.pos); t1.y += b.height * .6;
    if (mult > 1) { G.fx.burst(t1, { color: '#ffe14a', n: 26, kind: 'star', size: 1.4 }); t1.y += b.height * .35; G.fx.pop?.(t1, icon('star', 64), '#ffe14a'); sfx('super', b); if (a.buddy) { G.input.rumble(.5, .7, 160); G.fx.shake?.(.2); } }
    else if (mult < 1) { G.fx.burst(t1, { color: '#c3cad6', n: 6, kind: 'puff' }); sfx('hit', b, { vol: .4, pitch: .6 }); }
    else { G.fx.burst(t1, { color: '#ffffff', n: big ? 16 : 9, kind: 'spark' }); sfx('hit', b); if (a.buddy) G.input.rumble(.2, .35, 90); }
    if (b.buddy) { b.daze = 0; b.buddy.hp = Math.max(0, Math.round(b.hp)); if (b.hp <= 0) sleepy(b); }
    else if (b.boss) bossHurt(b);
    else if (b.hp <= 0) { b.hp = .01; b.tok = (b.tok || 0) + 1; endZones(b); b.rest = 0; b.hopT = 0; b.lock = false; b.dizzy = b.dizzy0 = DIZZY[b.sp.tier]; b.state = 'dizzy'; b.foe = null; b.anim.play('faint'); sfx('wobble', b); G.say('Throw!'); G.emit('fainted', { actor: b }); if (!b.paid) { b.paid = true; reward(b, 1); } if (foe === b) foe = null; G.input.rumble(.4, .4, 200); }
    else { wake(b); if (b.state !== 'fight') startFight(b, a); }
  }
  // small steps: a level every few fights, and never above what the Home Tree allows
  function reward(w, k) { const n = (4 + w.lvl * 1.6) * k; for (const uid of S().party) { const b = G.buddy(uid); if (b) giveXp(b, Math.ceil(n * (uid === active?.buddy?.uid ? 1 : .5) * clamp(1 + (w.lvl - b.lvl) * .08, .25, 1.6))); } }
  function giveXp(b, n) { const cap = Math.min(MAXLVL, G.cap()); b.xp += n; let up = false; while (b.lvl < cap && b.xp >= xpNeed(b.lvl)) { b.xp -= xpNeed(b.lvl); b.lvl++; up = true; } if (b.lvl >= cap) b.xp = Math.min(b.xp, xpNeed(b.lvl) - 1); if (up) { b.hp = statsAt(BY_ID[b.sp], b.lvl).hp; nap.delete(b.uid); refresh(true); G.emit('levelup', { buddy: b }); } return up; }
  function refresh(cheer) { // active actor picks up level or health changes made to its buddy record
    const a = active; if (!a) return; const b = a.buddy; if (a.lvl === b.lvl) return; const st = statsAt(a.sp, b.lvl); a.lvl = b.lvl; a.maxHp = st.hp; a.atk = st.atk; a.hp = b.hp = st.hp; if (a.leave > 0) { a.leave = 0; a.state = 'follow'; }
    if (cheer) { a.anim.play('cheer'); t1.copy(a.pos); t1.y += a.height; G.fx.burst(t1, { color: '#ffe14a', n: 26, kind: 'star' }); G.fx.pop?.(t1, icon('arrow', 56), '#7dff6a'); sfx('levelup', a); } }
  function sleepy(a) { a.hp = 0; a.buddy.hp = 0; a.state = 'sleep'; a.anim.play('faint'); nap.set(a.buddy.uid, NAP); a.daze = a.dash = 0; if (a.ridden) { P().dismount?.(); a.ridden = false; } G.emit('fainted', { actor: a }); sfx('fail', a, { vol: .6 }); a.leave = 7; if (!S().party.some(u => G.buddy(u)?.hp > 0)) allAsleep(); else after(.7, () => { if (a.leave > 0 && !a.gone) G.say('Next friend!'); }); }
  function allAsleep() { // nobody left to fight: the wild ones wander off happy, a boss goes back to its nap
    foe = null; fightT = 0; wantAttack = 0; for (const w of actors) if (w.wild && !w.boss && w.state === 'fight') quit(w, true);
    if (bossFight) lose(bossFight, 1.6); else G.say('They need a nap!'); for (const u of S().party) if (nap.has(u)) nap.set(u, 9);
  }
  function lose(a, wait) { const weak = a.lvl - bestLvl() >= 5; a.fought = true; restBoss(a, 1); a.rest = G.time + wait + 9; a.anim.play('cheer');
    after(wait, () => G.hud.card?.(weak ? { icon: 'tree_home', title: '', say: 'Grow your home first!', ms: 4200 } : { icon: 'btn_B', title: '', say: 'Good try! Press B to jump away!', ms: 3200 })); G.emit('bossLost', { species: a.sp.id, weak }); }


  // ---------- party buddy ----------
  // a spot beside the child as the camera sees it (side2: 1 left, -1 right), a little ahead for big ones: never in the camera's way
  const sp2 = V(); const sidePos = (a, off) => { const c = Math.cos(camYaw), s = Math.sin(camYaw), f = a.height > 1.6 ? .6 + a.radius * .6 : -.5, k = a.side2 || -1, p = P().pos; return sp2.set(p.x + c * off * k + s * f, p.y, p.z - s * off * k + c * f); };
  function inTheWay(a) { // how much it covers the line from the camera to the child, 0..1
    const c = G.camera.position, p = P().pos, dx = p.x - c.x, dz = p.z - c.z, L = Math.hypot(dx, dz) || 1, ax = a.pos.x - c.x, az = a.pos.z - c.z, al = (ax * dx + az * dz) / L; if (al < -a.radius || al > L - .1) return 0;
    const lat = (ax * dz - az * dx) / L; a.side2 = lat >= 0 ? 1 : -1; if (Math.abs(lat) < .05 && a.lat0) a.side2 = a.lat0; else a.lat0 = a.side2; const need = a.radius * 1.05 + .35; return clamp((need - Math.abs(lat)) / need * 1.6, 0, 1); }
  const partyB = i => G.buddy(S().party[i]);
  function bringOut(i, near) {
    const b = partyB(i); if (!b) return null; const p = P(); if (active && active.buddy === b && !active.gone) return active; if (active) putAway(active);
    S().active = i; const sp = BY_ID[b.sp], r = 2 + sp.size * .6, y = camYaw - 1.45, st = statsAt(sp, b.lvl);
    active = makeActor(sp, b.lvl, p.pos.x + Math.sin(y) * r, p.pos.z + Math.cos(y) * r, { buddy: b, yaw: p.yaw, grow: .05, state: 'follow' }); active.pos.y = p.pos.y + .3; active.pos.y = restY(active); active.hp = clamp(b.hp ?? st.hp, 1, st.hp); sync(active);
    t1.copy(active.pos); t1.y += .5; G.fx.burst(t1, { color: TYPES[sp.type].color, n: 14, kind: 'puff' }); active.anim.play('spawn'); G.audio?.cry?.(sp.id); B.active = active; return active;
  }
  function putAway(a) { if (!a || a.gone) return; a.buddy.hp = Math.round(a.hp); t1.copy(a.pos); t1.y += a.height * .4; G.fx.burst(t1, { color: '#ffffff', n: 12, kind: 'puff' }); drop(a); if (active === a) B.active = active = null; }
  function swap(dir = 1) {
    if (active?.ridden) return false; const n = S().party.length;
    for (let k = 1; k <= n; k++) { const i = ((S().active + dir * k) % n + n) % n, b = partyB(i); if (!b || b.hp <= 0) continue; if (active?.buddy === b) { active.anim.play('cheer'); return false; } bringOut(i, true); if (fightT > 0) active.cd = .9; /* no hit-swap-hit-swap */ sfx('whoosh', active); G.emit('swapped', { buddy: b }); return true; }
    return false;
  }
  function getMount() {
    const p = P(), wet = nearWater(p.pos.x, p.pos.z), ok = sp => sp.ride && (sp.ride !== 'swim' || wet || nearWater(p.pos.x + Math.sin(p.yaw) * 5, p.pos.z + Math.cos(p.yaw) * 5));
    if (alive(active) && ok(active.sp)) { active.grow = active.shrink = 1; sync(active); return active; } let best = -1, bs = 0;
    S().party.forEach((u, i) => { const b = G.buddy(u); if (!b || b.hp <= 0) return; const sp = BY_ID[b.sp]; if (!ok(sp)) return; const s = (wet && sp.ride !== 'ground' ? 5 : 0) + (sp.ride === 'fly' ? 2 : 1); if (s > bs) { bs = s; best = i; } });
    if (best < 0) return null; const a = bringOut(best, true); a.grow = 1; sync(a); return a;
  }
  function pickFoe() { // who should the buddy hit?
    if (B.aimTarget && !(B.aimTarget.dizzy > 0) && !B.aimTarget.asleep && (!B.aimTarget.keep || B.aimTarget.spar)) return B.aimTarget; if (bossFight && dist(bossFight.pos, P().pos) < 45 && !(bossFight.dizzy > 0 && bossFight.phase >= 3)) return bossFight;
    let best = null, bs = 1e9; const p = P();
    for (const a of actors) if (a.wild && !(a.dizzy > 0) && !a.asleep && a.state !== 'capture' && (!a.keep || a.spar)) { const d = dist(a.pos, p.pos) - a.radius; if (d > 22) continue; const s = d + adiff(p.yaw, yawTo(p.pos, a.pos)) * 6 - (a.state === 'fight' ? 14 : 0) - (a === foe ? 5 : 0); if (s < bs) { bs = s; best = a; } }
    return best;
  }
  const badFoe = f => f.gone || f.asleep || f.state === 'capture' || (f.dizzy > 0 && (!f.boss || f.phase >= 3)) || dist(f.pos, P().pos) > 48;
  function updBuddy(dt) {
    const st = S(), p = P(), atHome = homeD(p.pos) < 85;
    for (const u of st.party) { const b = G.buddy(u); if (b && b.hp <= 0 && !nap.has(u)) nap.set(u, NAP); } // sleepy ones wake up again
    for (const [u, t] of nap) { const b = G.buddy(u); if (!b || b.hp > 0) nap.delete(u); else if (bossFight) continue; else if (t - dt <= 0 || atHome) { nap.delete(u); b.hp = statsAt(BY_ID[b.sp], b.lvl).hp; } else nap.set(u, t - dt); }
    if (active) { const i = st.party.indexOf(active.buddy.uid); if (i >= 0) { if (st.active !== i) st.active = i; } else if (!active.ridden) putAway(active); }
    if (active?.leave > 0 && (active.leave -= dt) <= 0) { putAway(active); swap(1); }
    if (!active && st.party.length && mode()) { if (partyB(st.active)?.hp > 0) bringOut(st.active); else { const i = st.party.findIndex(u => G.buddy(u)?.hp > 0); if (i >= 0) bringOut(i); } }
    const a = active; if (!a) { wantAttack = 0; return; } if (a.leave > 0) { a.anim.set('sleep'); a.emote = 'zzz'; halt(a, dt); wantAttack = 0; return; }
    refresh(false); a.cd -= dt; a.busy -= dt; a.sinceHit += dt; a.bar -= dt; a.emote = null; wantAttack -= dt; a.safe -= dt; a.dash -= dt; a.puff -= dt; a.grace -= dt;
    if (a.sinceHit > 5 && a.hp < a.maxHp) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * (atHome ? .3 : bossFight ? .008 : fightT > 0 ? .02 : .06) * dt); a.buddy.hp = Math.max(1, Math.round(a.hp));
    if (foe && badFoe(foe)) foe = null;
    if (!foe && fightT > 0) { let bd = 400; for (const w of actors) if (w.wild && w.state === 'fight') { const d = dist2(w.pos, p.pos); if (d < bd) { bd = d; foe = w; } } if (!foe && bossFight && !badFoe(bossFight)) foe = bossFight; }
    const pd = dist(a.pos, p.pos), trap = !a.ridden && foe && pd < 40 ? danger(a.pos.x, a.pos.z, a.radius * .4) : null; a.trap = !!trap && !(a.puff > 0); if (a.puff > 0) a.emote = 'face_hard';
    if (a.dash > 0 && !a.ridden) { const dx = a.goal.x - a.pos.x, dz = a.goal.z - a.pos.z, l = Math.hypot(dx, dz), s = Math.min(l, 19 * dt); a.shrink = 1; if (l > .2) { a.pos.x += dx / l * s; a.pos.z += dz / l * s; a.yaw = Math.atan2(dx, dz); a.spd = 8; gait(a); wantAttack = Math.min(wantAttack, .5); return; } a.dash = 0; }
    if (a.daze > 0 && !a.ridden) { a.daze -= dt; a.emote = 'star'; halt(a, dt); a.anim.set('stunned'); wantAttack = 0; return; }
    if (trap && a.busy <= 0) { halt(a, dt); face(a, yawTo(a.pos, foe.pos), dt); a.anim.set('idle'); wantAttack = 0; a.shrink = 1; return; } // "help!" it waits for B
    const far = !a.ridden && bossFight && dist(p.pos, bossFight.pos) - bossFight.radius > 26; if (far) { wantAttack = 0; foe = null; } // it does not fight a boss alone: stay close and it is brave
    if (wantAttack > 0) { const f = pickFoe(); if (f) foe = f; else if (!foe && a.cd <= 0) { wantAttack = 0; attack(a, null); } }
    if (foe && (wantAttack > 0 || a.cd < -2.6 && !(foe.boss && !(foe.worn > 0))) && a.cd <= 0) {
      const reach = range(a, foe, a.sp.moves[a.mi % a.sp.moves.length]), d = dist(a.pos, foe.pos);
      if (a.ridden ? d < 26 && a.pos.y - foe.pos.y < foe.height + 6 : d <= reach + .3) { /* from high in the sky nobody hits anybody */ attack(a, foe); wantAttack = 0; }
      else if (!a.ridden) { if (wantAttack > 0) wantAttack = Math.max(wantAttack, .5); go(a, foe.pos.x, foe.pos.z, Math.max(11, a.speed * 1.5), dt, reach * .85); gait(a); return; }
    }
    if (a.ridden) { a.shrink = 1; return; }
    const fit = foe ? 1 : Math.min(1, 3.6 / a.height); // giants walk along at a size that leaves room for the picture, and grow back to fight or be ridden
    a.blk = inTheWay(a); a.shrink = (a.shrink || 1) + ((a.blk > 0 && a.height > 1.1 ? Math.min(fit, Math.max(.3, 1 - a.blk)) : fit) - (a.shrink || 1)) * Math.min(1, dt * (a.blk > 0 ? 14 : 5));
    if (a.busy > 0) { halt(a, dt); if (foe) face(a, yawTo(a.pos, foe.pos), dt); return; }
    if (foe && pd < 32) { // circle the foe between hits, and step out of warning rings
      const w = yawTo(foe.pos, a.pos) + .5, r = foe.radius + a.radius + (foe.boss ? 5 : 3.5); if (danger(foe.pos.x + Math.sin(w) * r, foe.pos.z + Math.cos(w) * r, a.radius * .5)) { halt(a, dt); face(a, yawTo(a.pos, foe.pos), dt); gait(a); return; } go(a, foe.pos.x + Math.sin(w) * r, foe.pos.z + Math.cos(w) * r, a.speed * .5, dt, 1); if (a.spd < 1) face(a, yawTo(a.pos, foe.pos), dt); gait(a); return;
    }
    // follow: just behind and to the side, never in the way
    const blk = p.ride ? 0 : a.blk || 0; if (!a.side2) a.side2 = -1; sidePos(a, 1.5 + a.radius * 1.25); const gx = sp2.x, gz = sp2.z, gd = Math.hypot(gx - a.pos.x, gz - a.pos.z), pv = p.speed || 0;
    if (pd > 26 && (!inView(a.pos.x, a.pos.z) || pd > 90)) { const y = camYaw + PI + rnd(-.4, .4), r = dist(G.camera.position, p.pos) + 4 + a.radius; a.pos.x = p.pos.x + Math.sin(y) * r; a.pos.z = p.pos.z + Math.cos(y) * r; a.pos.y = p.pos.y; a.pos.y = restY(a); a.spd = pv; a.yaw = p.yaw; return; }
    if (blk > 0) go(a, gx, gz, 14, dt, .3); // hurry out of the picture
    else if (pd < a.radius + .9) { const y = yawTo(p.pos, a.pos); go(a, a.pos.x + Math.sin(y) * 2, a.pos.z + Math.cos(y) * 2, 4, dt, .1); }
    else if (gd > 2.2 || (a.spd > 1 && gd > .7)) go(a, gx, gz, gd > 14 ? 17 : gd > 5 ? Math.max(pv * 1.35, 8) : Math.max(pv, 2.5) * clamp(gd / 2.5, .4, 1.1), dt, .7);
    else { halt(a, dt); if (pv < .5) { a.idle = (a.idle || 0) + dt; face(a, yawTo(a.pos, p.pos), dt, 2); if (a.idle > 7) { a.idle = rnd(-4, 0); a.anim.play(pick(['hop', 'cheer', 'eat'])); a.love = 1.5; } } else a.idle = 0; }
    if ((a.love = (a.love || 0) - dt) > 0) a.emote = 'heart';
    gait(a);
  }
  function attack(a, target) {
    const mv = a.sp.moves[a.mi++ % a.sp.moves.length]; a.cd = a.cd0 = .8 + MOVES[mv].cd * .6; a.busy = .45; a.spd = a.ridden ? a.spd : 0; if (target) { if (!a.ridden) a.yaw = yawTo(a.pos, target.pos); fightT = 7; }
    let done = false; const hit = () => { if (done) return; done = true; if (target && !target.gone && !a.gone) strike(a, target, mv); };
    G.fx.attack({ move: mv, from: a, to: target, dir: a.yaw, onHit: hit }); if (target) after(1.8, hit); B.lastMove = mv;
  }

  // ---------- catching ----------
  function ease(a) { // chance that the next orb works. Only a dizzy wumble can be caught
    if (a.sure || (!S().buddies.length && !a.boss)) return 1; if (!(a.dizzy > 0) || a.boss && a.phase < 3) return 0;
    const c = CATCH[a.boss ? 0 : a.sp.tier]; return c[Math.min(a.tries, c.length - 1)]; }
  const faceOf = e => e >= .7 ? 'face_happy' : e >= .4 ? 'face_ok' : 'face_hard';
  function pickAim() {
    const p = P(), cur = B.aimTarget; let best = null, bs = 1e9;
    for (const a of actors) if (a.wild && a.state !== 'capture' && !a.gone && !a.asleep) {
      const d = dist(a.pos, p.pos) - a.radius; if (d > (a.boss ? 38 : 30)) continue; const an = adiff(camYaw, yawTo(p.pos, a.pos)); if (an > 1.25 && d > 9) continue;
      const s = d * .045 + an * 1.3 - (a === cur ? .4 : 0) - (a.dizzy > 0 ? 1.2 : 0) - (a.keep ? .6 : 0); if (s < bs) { bs = s; best = a; } }
    return best;
  }
  function updAim(dt) {
    const p = P(), can = mode() && !p.napping; throwCd -= dt;
    if (can && G.input.down('RT')) { aiming = true; B.aimTarget = pickAim(); } else if (aiming) { aiming = false; const t = B.aimTarget; if (can && throwCd <= 0) throwOrb(t); B.aimTarget = null; }
  }
  function throwOrb(t) {
    const p = P(); throwCd = .5; p.anim?.play('throw'); sfx('throw', p); G.input.rumble(.2, .4, 90); G.emit('threw', { target: t });
    const y = t ? yawTo(p.pos, t.pos) : camYaw; if (!p.ride) p.yaw = y; orbFrom.set(p.pos.x + Math.sin(y) * .5, p.pos.y + 1.35, p.pos.z + Math.cos(y) * .5);
    if (!t) { const to = V(p.pos.x + Math.sin(y) * 13, 0, p.pos.z + Math.cos(y) * 13); to.y = surface(to.x, to.z) + .2; G.fx.throwOrb({ from: orbFrom.clone(), to, onLand: () => G.fx.burst(to, { color: '#ffffff', n: 8, kind: nearWater(to.x, to.z) ? 'splash' : 'puff' }) }); return; }
    t.held = 2.5; let done = false; const land = () => { if (done) return; done = true; tryCatch(t); }; G.fx.throwOrb({ from: orbFrom.clone(), to: t, onLand: land }); after(3, land);
  }
  function tryCatch(a) {
    if (a.gone || a.state === 'capture') return; a.held = 0; const e = ease(a);
    if (e <= 0) { // still full of energy: the orb just bounces off
      t1.copy(a.pos); t1.y += a.height * .7; G.fx.burst(t1, { color: '#ffffff', n: 9, kind: 'puff' }); t1.y += a.height * .5 + .3; G.fx.pop?.(t1, icon('sword', 64), '#ffffff'); after(.35, () => { if (!a.gone) { t1.copy(a.pos); t1.y += a.height * 1.2 + .3; G.fx.pop?.(t1, icon('face_hard', 64), '#ffffff'); } });
      sfx('bonk', a, { pitch: 1.7 }); G.input.rumble(.3, .2, 120); if (a.bubble) a.bubble.hit = 1; if (!(a.boss && !a.woke)) a.anim.play('hop'); if (a.boss) { if (!a.woke && ready(a)) wakeBoss(a); } else { wake(a); G.say(a.lvl > bestLvl() + 6 ? 'Too strong!' : 'Fight first!'); } return; }
    const ok = Math.random() < e, back = a.dizzy; a.state = 'capture'; a.capT = 9; a.spd = 0; a.lift = 0; let done = false;
    const end = () => {
      if (done || a.gone) return; done = true; if (ok) return caught(a);
      a.tries++; a.model.visible = true; a.dizzy = back > 0 ? Math.max(3.6, back) : 0; a.state = back > 0 ? 'dizzy' : 'idle'; a.t = 2; a.held = 1.2; a.calm = 5; a.grow = 1; sync(a); if (!(back > 0)) a.anim.play('hop'); };
    G.fx.capture({ actor: a, wobbles: ok ? 3 : 1 + (Math.random() * 2 | 0), success: ok, onDone: end }); after(7, end);
  }
  function caught(a) {
    const st = S(), sp = a.sp, first = !st.seen[sp.id]; if (!a.paid || a.boss) reward(a, a.boss ? 3 : 1);
    if (a.boss) { st.bosses[sp.id] = true; if (bossFight === a) bossFight = null; beams[sp.id]?.remove(); delete beams[sp.id]; delete bossOf[sp.id]; fightT = 0; }
    const b = G.newBuddy(sp.id, a.lvl); // never above G.cap()
    if (a.boss && b.at !== 'party') { // a full team makes room: the weakest one goes to rest at home
      let wi = 0, w = 1e9; st.party.forEach((u, i) => { const o = G.buddy(u), v = o ? o.lvl + (BY_ID[o.sp].boss ? 100 : 0) + (active?.ridden && active.buddy === o ? 1e4 : 0) : -1; if (v < w) { w = v; wi = i; } });
      const out = G.buddy(st.party[wi]); if (out) out.at = 'box'; b.at = 'party'; st.party[wi] = b.uid; }
    const pos = V(a.pos.x, a.pos.y + 1, a.pos.z); drop(a); G.fx.burst(pos, { color: '#ffe14a', n: a.boss ? 60 : 24, kind: 'star' }); G.fx.burst(pos, { color: '#ff8fcf', n: 12, kind: 'heart' }); G.input.rumble(.6, .8, 300); sfx(a.boss ? 'fanfare' : 'catch', { pos }); P().anim?.play('cheer');
    if (a.boss) { for (let i = 1; i < 6; i++) after(i * .35, () => G.fx.burst(t1.set(pos.x + rnd(-6, 6), pos.y + rnd(2, 7), pos.z + rnd(-6, 6)), { color: pick(['#ffe14a', '#ff8fcf', '#6fd3ff', '#8dff7a']), n: 30, kind: 'star' })); after(1.2, () => { const i = st.party.indexOf(b.uid); if (!active?.ridden && i >= 0) bringOut(i, true); }); }
    if (first || a.boss) G.hud.card?.({ img: portrait(sp.id), icon: a.boss ? 'crown' : sp.type, title: sp.name, say: a.boss ? `Wow! You caught ${sp.name}!` : `You caught ${sp.name}!`, ms: a.boss ? 5000 : 2600 }); else { G.hud.toast?.(`<img src="${portrait(sp.id)}" width="64" height="64">`, 1); G.say(sp.name + '!'); }
    G.emit('caught', { species: sp.id, buddy: b, first }); if (a.boss) { G.emit('bossCaught', { species: sp.id, buddy: b }); }
  }
  function feeding() { // offer a berry to the wumble next to you
    const p = P(); if (!mode() || aiming || p.ride || fightT > 0) return; const r = S().res, k = r.berry > 0 ? 'berry' : r.treat > 0 ? 'treat' : null; if (!k) return; let best = null, bd = 4.5;
    for (const a of actors) if (a.wild && !a.boss && !a.keep && a.friend < 3 && !(a.dizzy > 0) && a.state !== 'capture' && a.state !== 'fight' && !(a.held > 0)) { const d = dist(a.pos, p.pos) - a.radius; if (d < bd && adiff(p.yaw, yawTo(p.pos, a.pos)) < 1.7) { bd = d; best = a; } }
    if (!best) return; const a = best;
    G.offer({ prio: 4, icon: k, pos: V(a.pos.x, a.pos.y + a.height + .5, a.pos.z), run: () => {
      G.addRes(k, -1); a.friend += k === 'treat' ? 2 : 1; wake(a); a.held = 1.4; a.state = 'idle'; a.t = 2; a.anim.play('eat'); sfx('pluck', a);
      after(.6, () => { if (a.gone) return; a.anim.play('cheer'); t1.copy(a.pos); t1.y += a.height; G.fx.burst(t1, { color: '#ff6f9f', n: 9, kind: 'heart' }); G.audio?.cry?.(a.sp.id); }); G.emit('fed', { actor: a }); } });
  }

  // ---------- bosses ----------
  const mercy = a => (S().mercy ||= {})[a.sp.id] || 0, bossHp = a => statsAt(a.sp, a.lvl, true).hp;
  const ready = a => !a.asleep && mode() && alive(active) && G.time > (a.rest || 0);
  function makeBoss(s) { const a = makeActor(s, s.level, s.x, s.z, { wild: true, boss: true, phase: 0, woke: false, worn: 0, n: 0, mood: 'boss', asleep: !G.awake(s.id), yaw: Math.atan2(-s.x, -s.z) }); a.maxHp = a.hp = bossHp(a); bossOf[s.id] = a; if (a.asleep) { a.model.visible = false; a.dome = makeDome(a); } return a; }
  // the ones whose turn has not come sleep inside a mossy stone dome
  function makeDome(a) {
    const r = a.domeR = Math.max(a.radius * 1.15, a.height * .62), h = a.height * .95, col = TYPES[a.sp.type].color, gs = [], add = (g, c, x = 0, y = 0, z = 0) => { g = g.index ? g.toNonIndexed() : g; g.translate(x, y, z); g.computeVertexNormals(); gs.push(paint(g, c)); };
    const g = new THREE.IcosahedronGeometry(1, 3), q = g.attributes.position; for (let i = 0; i < q.count; i++) { t2.fromBufferAttribute(q, i); const n = 1 + .05 * Math.sin(t2.x * 7 + t2.y * 5) + .045 * Math.sin(t2.z * 9 - t2.y * 6); q.setXYZ(i, t2.x * n * r, Math.max(-.12, t2.y) * n * h, t2.z * n * r); } add(g, '#a99bd8');
    for (let i = 0; i < 11; i++) { const y = i / 11 * TAU + .2, s = r * (.13 + .07 * (i * 7 % 5) / 5), b = new THREE.IcosahedronGeometry(s, 0); add(b, i % 3 ? '#8f7fc4' : '#c4b8ee', Math.sin(y) * r * 1.02, s * .4, Math.cos(y) * r * 1.02); }
    for (let i = 0; i < 9; i++) { const y = i * 2.4, e = .55 + (i % 4) * .22, s = r * .16, b = new THREE.SphereGeometry(s, 8, 6).scale(1.5, .5, 1.5); add(b, i % 2 ? '#6fd35a' : '#9be86a', Math.sin(y) * r * Math.cos(e), h * Math.sin(e), Math.cos(y) * r * Math.cos(e)); }
    const st = new THREE.Shape(); for (let i = 0; i < 10; i++) { const y = PI / 2 + i * PI / 5, k = r * (i % 2 ? .17 : .36); st[i ? 'lineTo' : 'moveTo'](Math.cos(y) * k, Math.sin(y) * k); } add(new THREE.ExtrudeGeometry(st, { depth: r * .16, bevelEnabled: false }), col, 0, h * .42, r * .87);
    const m = new THREE.Mesh(merge(gs), toonVC()); m.castShadow = m.receiveShadow = true; m.position.copy(a.pos); m.position.y = surface(a.pos.x, a.pos.z) - .1; m.rotation.y = a.yaw; G.scene.add(m); return m;
  }
  function crack(a) { a.asleep = false; a.model.visible = true; if (a.dome) { t1.copy(a.pos); for (let i = 0; i < 4; i++) { t1.y += a.height * .22; G.fx.burst(t1, { color: '#a99bd8', n: 18, kind: 'rock', size: 2 }); G.fx.burst(t1, { color: '#ffffff', n: 10, kind: 'puff', size: 2 }); } G.scene.remove(a.dome); a.dome.geometry.dispose(); a.dome = null; } a.anim.play('cheer'); sfx('crumble', a); }
  // a new group wakes: one card with all their pictures
  let newsT = 1; function news(dt) {
    if ((newsT -= dt) > 0 || !mode() || bossFight) return; newsT = 1; const n = G.caught(), w = WAVES.filter(w => w.need <= n).length; if (S().waves === undefined || S().waves > w) S().waves = w; if (S().waves >= w) return;
    newsT = 5; if (n && !P().ride && fightT > 0) return; S().waves++; const ids = WAVES[S().waves - 1].ids, cv = document.createElement('canvas'), x = cv.getContext('2d'); cv.width = cv.height = 480; let left = ids.length;
    const show = () => { G.audio?.sfx?.('fanfare'); G.fx.shake?.(.4); G.input.rumble(.6, .6, 500); G.hud.card?.({ img: cv.toDataURL(), icon: 'crown', title: 'Wake up!', say: ids.length > 2 ? 'Three big ones woke up!' : 'Two big ones woke up!', ms: 5200 }); G.emit('bossesAwake', { ids }); };
    const spot = ids.length > 2 ? [[.27, .3], [.73, .3], [.5, .72]] : [[.3, .36], [.68, .66]], size = ids.length > 2 ? 235 : 275;
    ids.forEach((id, i) => { const im = new Image(), end = () => { if (!--left) show(); }; im.onload = () => { x.drawImage(im, spot[i][0] * 480 - size / 2, spot[i][1] * 480 - size / 2, size, size); end(); }; im.onerror = end; im.src = portrait(id); });
  }
  // a bright ring under the buddy's feet in a fight, so a small one is easy to find
  let foot = null; const up1 = V(0, 1, 0); function footRing() {
    if (!foot) { const gs = [[.72, 1.12, INK], [.8, 1.04, '#ffe03a'], [.88, .96, '#ffffff']].map(([a, b, c], i) => paint(new THREE.RingGeometry(a, b, 40).rotateX(-PI / 2).translate(0, i * .012, 0), c)); foot = new THREE.Mesh(merge(gs), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 })); foot.renderOrder = 4; G.scene.add(foot); }
    const a = active; foot.visible = !!a && !a.ridden && !a.gone && (fightT > 0 || !!bossFight); if (!foot.visible) return; const x = a.pos.x, z = a.pos.z; foot.position.set(x, surface(x, z) + .32, z); if (a.swimming || a.airy) foot.quaternion.identity(); else foot.quaternion.setFromUnitVectors(up1, G.world.normal(x, z, t1) || t1); foot.scale.setScalar(Math.max(.75, a.radius * 1.35) * (1 + Math.sin(G.time * 6) * .06));
  }
  // the shield: a clear candy bubble that flashes when a hit bounces off
  let bubGeo = null; function shield(a) {
    bubGeo ||= new THREE.SphereGeometry(1, 40, 24); const m = new THREE.Mesh(bubGeo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: { value: new THREE.Color(TYPES[a.sp.type].color).lerp(new THREE.Color('#6fdcff'), .55) }, h: { value: 0 }, o: { value: 0 }, t: { value: 0 } },
      vertexShader: 'varying vec3 n,v,q;void main(){q=position;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
      fragmentShader: 'uniform vec3 c;uniform float h,o,t;varying vec3 n,v,q;void main(){float f=1.-abs(dot(n,v));float rim=smoothstep(.70,.73,f),mid=step(.45,f)*.3,band=step(.93,sin(q.y*9.-t*2.6))*.32;float hi=step(.955,dot(normalize(n),normalize(vec3(-.45,.6,.66))));float a=max(max(rim*.9,mid+band),.2)+h*.4;a=max(a,hi*.95);gl_FragColor=vec4(mix(c,vec3(1.),max(max(rim*.45,hi),h*.6)),a*o);\n#include <colorspace_fragment>\n}' }));
    m.renderOrder = 5; m.hit = 0; m.k = 0; m.r = Math.max(a.radius * 1.22, a.height * .55); m.hh = a.height * .66; G.scene.add(m); return m; }
  function updShields(dt) { for (const id in bossOf) { const a = bossOf[id], want = a.woke && !a.asleep && !(a.worn > 0) && !(a.dizzy > 0) && a.state !== 'capture'; if (!want && !a.bubble) continue; const m = a.bubble ||= shield(a), u = m.material.uniforms;
    m.k = clamp(m.k + (want ? dt * 3 : -dt * 7), 0, 1); m.hit = Math.max(0, m.hit - dt * 3.5); m.visible = m.k > 0; const s = m.k * (2 - m.k) * (1 + m.hit * .07 + Math.sin(G.time * 2.4) * .012) * (want ? 1 : 1.5 - m.k * .5); m.position.set(a.pos.x, a.pos.y + a.height * .42, a.pos.z); m.scale.set(Math.max(.01, m.r * s), Math.max(.01, m.hh * s), Math.max(.01, m.r * s)); u.h.value = m.hit; u.o.value = want ? 1 : m.k; u.t.value = G.time; } }

  function wakeBoss(a) { if (P().ride) { P().dismount?.(); G.say('Hop off!'); } /* a boss fight is on foot: the friend needs its paws free */ Object.assign(a, { woke: true, fought: false, phase: 0, dizzy: 0, worn: 0, n: 0, step: 0, fail: 0, tries: 0, cd: 2.2, busy: 0, state: 'idle', hopT: 0 }); a.maxHp = a.hp = bossHp(a); bossFight = a; { // he often arrives on a small pony: the strongest friend jumps out by itself
    let bi = -1, bl = (active?.lvl || 0) + 3; S().party.forEach((u, i) => { const b = G.buddy(u); if (b && b.hp > 0 && b.lvl > bl) { bl = b.lvl; bi = i; } }); if (bi >= 0) after(.5, () => { if (bossFight === a && !(active?.leave > 0) && partyB(bi)?.hp > 0) { bringOut(bi, true); sfx('whoosh', active); } }); }
    a.anim.play('cheer'); G.audio?.cry?.(a.sp.id); G.fx.shake?.(.5); G.input.rumble(.8, .5, 500); G.say(a.sp.name + '!'); G.emit('bossWake', { actor: a }); }
  // every new try is a tiny bit gentler
  function restBoss(a, k) { a.woke = false; a.phase = 0; a.dizzy = a.worn = 0; a.tok = (a.tok || 0) + 1; endZones(a); a.rest = G.time + 6; if (bossFight === a) bossFight = null; if (a.fought) { const m = S().mercy ||= {}; m[a.sp.id] = Math.min(5, (m[a.sp.id] || 0) + k); } a.fought = false; if (foe === a) foe = null; }
  function wearOut(a, t) { a.worn = a.worn0 = t; a.busy = 0; a.cd = 0; endZones(a); a.anim.play('faint'); sfx('wobble', a, { pitch: .6 }); t1.copy(a.pos); t1.y += a.height * .5; G.fx.burst(t1, { color: '#bfefff', n: 34, kind: 'spark', size: 1.6 }); G.fx.ring(a.pos, a.radius + 4, '#ffe14a'); G.input.rumble(.4, .7, 260); G.say('Now! Hit!', true); G.emit('bossWorn', { actor: a }); if (active) active.cd = Math.min(active.cd, .1); }
  function bossHurt(a) {
    a.fought = true; const next = a.maxHp * (1 - (a.phase + 1) / 3); if (a.hp > next + .01) return;
    a.hp = Math.max(next, .01); a.phase++; a.worn = 0; a.step = 0; a.n = 0; a.tok = (a.tok || 0) + 1; endZones(a); G.fx.shake?.(.5); sfx('bighit', a); G.input.rumble(.8, .8, 350); t1.copy(a.pos); t1.y += a.height * .8; G.fx.burst(t1, { color: '#ff4d6d', n: 26, kind: 'heart', size: 1.8 }); G.fx.burst(t1, { color: '#ffe14a', n: 30, kind: 'star' });
    if (a.phase >= 3) { a.dizzy = a.dizzy0 = 22; a.state = 'dizzy'; a.anim.play('faint'); G.emit('bossDizzy', { actor: a }); G.say('Throw!', true); if (foe === a) foe = null; wantAttack = 0; }
    else { a.busy = 2.2; a.cd = 2.2; a.anim.play('cheer'); after(.7, () => { G.audio?.cry?.(a.sp.id); }); } // a heart is gone: shield back up, new trick
  }

  // ---------- boss tricks: each gives stages {at, T, z: () => shapes, pre, boom}. The first stage always covers the buddy, so standing still never works ----------
  function trick(a, name, T) {
    const p = P().pos, main = alive(active) && !active.ridden ? active.pos : p, ax = a.pos.x, az = a.pos.z, rad = a.radius, y0 = yawTo(a.pos, main), Rz = () => rnd(0, TAU), here = z => { for (const q of [main, p]) if (!z.some(k => inZone(k, q.x, q.z, -.4))) z.push(C(q.x, q.z, 3)); return z; };
    const run = (yaw, len) => () => { a.hopT = .5; a.hx = Math.sin(yaw) * len / .5; a.hz = Math.cos(yaw) * len / .5; sfx('whoosh', a, { pitch: .6 }); };
    const charge = at => { let yaw = y0; const len = 24; return { at, T: T + .1, quiet: true, z: () => { yaw = yawTo(a.pos, main); a.yaw = yaw; a.lock = true; return here([L(a.pos.x, a.pos.z, yaw, len, rad * 1.4 + 2.4)]); }, boom: () => { run(yaw, Math.min(len - 4, dist(a.pos, main) + 5))(); a.lock = false; } }; };
    const rain = (at, n) => ({ at, T, z: () => { const z = [C(main.x, main.z, 3.3)]; if (main !== p) z.push(C(p.x, p.z, 3)); for (let i = 0; i < n; i++) { const y = i / n * TAU + rnd(-.3, .3), r = rnd(7, 12); z.push(C(p.x + Math.sin(y) * r, p.z + Math.cos(y) * r, 2.7)); } return z; } });
    const donut = at => ({ at, T: T + .55, self: true, z: () => here([R(a.pos.x, a.pos.z, rad + 3.2, rad + 17)]) });
    const waves = () => [0, 1, 2, 3].map(i => ({ at: i * .42, T: T + .1, self: !i, quiet: i > 0, z: () => [R(ax, az, rad + i * 4.4, rad + (i + 1) * 4.4)] }));
    const sweep = n => { const s = Math.random() < .5 ? 1 : -1; return Array.from({ length: n }, (_, i) => ({ at: i * .5, T: T + .1, z: () => { const z = [Q(ax, az, y0 + s * i * .72, .4, 0, rad + 19)]; return i ? z : here(z); } })); };
    const slam = at => ({ at, T: T + .4, self: true, z: () => here([C(a.pos.x, a.pos.z, rad + 7.5)]) });
    const blink = at => ({ at, T: T + .35, self: true, pre: () => { t1.copy(a.pos); t1.y += a.height * .5; G.fx.burst(t1, { color: '#b07aff', n: 30, kind: 'puff', size: 2 }); const y = Rz(), r = rad + 4; let x = main.x + Math.sin(y) * r, z = main.z + Math.cos(y) * r; const l = Math.hypot(x - a.home.x, z - a.home.z); if (l > 22) { x = a.home.x + (x - a.home.x) * 22 / l; z = a.home.z + (z - a.home.z) * 22 / l; } a.pos.set(x, a.pos.y, z); a.pos.y = restY(a); a.yaw = yawTo(a.pos, main); a.grow = .1; sfx('boo', a); }, z: () => here([C(a.pos.x, a.pos.z, rad + 6)]) });
    switch (name) {
      case 'slam': return [slam(0)];
      case 'rain': return [rain(0, 5)]; case 'rain2': return [rain(0, 5), rain(1.5, 6)];
      case 'charge': return [charge(0)]; case 'charge2': return [charge(0), charge(T + 1.1)]; case 'chargerain': return [rain(0, 5), charge(1.5)];
      case 'lanes': { const s = Math.sin(y0), c = Math.cos(y0), lane = (o) => L(ax + c * o - s * 4, az - s * o - c * 4, y0, 32, 5); return [{ at: 0, T: T + .2, z: () => here([lane(0), lane(-10.5), lane(10.5)]) }, { at: 1.7, T: T, quiet: true, z: () => [lane(-5.25), lane(5.25)] }]; }
      case 'waves': return waves(); case 'donut': return [donut(0)]; case 'sweep': return sweep(4);
      case 'fan': return [{ at: 0, T: T + .1, z: () => here([-1, 0, 1].map(i => L(ax, az, y0 + i * .55, rad + 22, 4.4))) }, { at: 1.6, T, quiet: true, z: () => [-.5, .5].map(i => L(ax, az, y0 + i * .55, rad + 22, 4)) }];
      case 'quarters': return [{ at: 0, T: T + .5, z: () => here([Q(ax, az, y0, PI / 4, 0, rad + 18), Q(ax, az, y0 + PI, PI / 4, 0, rad + 18)]) }, { at: 2.2, T: T + .4, quiet: true, z: () => [Q(ax, az, y0 + PI / 2, PI / 4, 0, rad + 18), Q(ax, az, y0 - PI / 2, PI / 4, 0, rad + 18)] }];
      case 'cross': return [0, 1].map(i => ({ at: i * 1.7, T: T + .1, z: () => { const y = y0 + i * PI / 4; return here([0, PI / 2].map(o => L(main.x - Math.sin(y + o) * 15, main.z - Math.cos(y + o) * 15, y + o, 30, 4))); } }));
      case 'chase': return [0, 1, 2].map(i => ({ at: i * 1.15, T, z: () => { const z = [C(main.x, main.z, 3.1)]; if (main !== p) z.push(C(p.x, p.z, 2.9)); return z; } }));
      case 'blink': return [blink(0)]; case 'blink2': return [blink(0), blink(T + .9)];
      case 'inferno': return [...waves(), slam(2.6)];
    }
    return [slam(0)];
  }
  function perform(a, name) { // one signature attack. If it misses everybody the boss is worn out
    const m = mercy(a), T = 1.6 - a.phase * .08 + m * .06, st = trick(a, name, T), g = { hits: 0, off: false }, d0 = dodges, tok = a.tok || 0, ok = () => canHit(a) && (a.tok || 0) === tok; let end = 0;
    a.trick = name; a.anim.play('cheer'); G.audio?.cry?.(a.sp.id);
    for (const s of st) { end = Math.max(end, s.at + s.T); const go1 = () => { if (!ok()) return; s.pre?.(); const mv = a.sp.moves[a.mi++ % a.sp.moves.length]; blast(a, mv, s.z(), s.T, { g, quiet: s.quiet, self: s.self, boom: s.boom }); }; if (s.at > 0) after(s.at, go1); else go1(); }
    a.busy = end + .9; a.cd = end + 1;
    after(end + .55, () => { if (!ok() || g.off) return; a.lock = false; const w = WORN + m * .2; if (!g.hits) wearOut(a, w); else if (g.hits * 2 <= st.length && dodges > d0) wearOut(a, w * .65); else { a.fail++; a.anim.play('cheer'); } });
  }
  function updBoss(a, dt) {
    const p = P(), d = dist(a.pos, p.pos) - a.radius, lair = a.home; a.emote = null; a.sinceHit += dt; a.busy -= dt; a.cd -= dt; a.held = 0;
    if (a.asleep) { a.emote = 'zzz'; if (d < 24 && mode() && G.time > (a.told || 0)) { a.told = G.time + 45; G.hud.toast?.(`<img src="${portrait(a.sp.id)}" width="64" height="64">${icon('zzz', 56)}`, 0); G.say('Shh! Still sleeping.'); } return; }
    if (a.state === 'capture') { if ((a.capT -= dt) < 0) { a.state = 'dizzy'; a.model.visible = true; } return; }
    if (a.woke && (d > 50 || p.pos.y - a.pos.y > a.height + 45 || p.napping)) restBoss(a, .5);
    if (a.dizzy > 0) { a.dizzy -= dt; a.emote = 'star'; a.anim.set('stunned'); halt(a, dt); if (a.dizzy <= 0) { a.state = 'idle'; a.phase = 2; a.tries = 0; a.hp = a.maxHp / 6; a.cd = 2; a.anim.play('hop'); } return; }
    if (!a.woke) { a.hp = Math.min(a.maxHp, a.hp + a.maxHp * .2 * dt); if (go(a, lair.x, lair.z, 3, dt, 1) && d < 45) face(a, yawTo(a.pos, p.pos), dt, 1.5); const zz = d > 50 || G.time < (a.rest || 0); a.anim.set(a.spd > .3 ? (a.swimming ? 'swim' : 'walk') : zz ? 'sleep' : a.swimming ? 'swim' : 'idle'); if (zz) a.emote = 'zzz'; if (d < 18 && ready(a) && !p.napping && p.pos.y - a.pos.y < a.height + 9) wakeBoss(a); return; }
    fightT = Math.max(fightT, 2);
    if (a.hopT > 0) { a.hopT -= dt; const x = a.pos.x + a.hx * dt, z = a.pos.z + a.hz * dt; if (a.sp.plan !== 'fish' || nearWater(x, z)) { a.pos.x = x; a.pos.z = z; } a.anim.set(a.swimming ? 'swim' : 'run'); return; }
    if (a.worn > 0) { a.worn -= dt; a.anim.set('stunned'); halt(a, dt); a.emote = 'sword'; if (a.worn <= 0) { a.cd = 1.4; a.busy = .8; a.anim.play('hop'); sfx('whoosh', a, { pitch: .6 }); } return; }
    if (a.busy > 0 || !mode()) { halt(a, dt); a.anim.set(a.swimming ? 'swim' : a.hover ? 'fly' : 'idle'); return; }
    const b = alive(active) && !active.ridden ? active : null, f = b && a.n % 2 === 0 ? b : p, off = dist(a.pos, lair); face(a, yawTo(a.pos, f.pos), dt, 1.8);
    if (off > 16) go(a, lair.x, lair.z, 5, dt, 3); else if (d > 8 && (a.sp.plan !== 'fish' || nearWater(a.pos.x + Math.sin(a.yaw) * 9, a.pos.z + Math.cos(a.yaw) * 9))) go(a, f.pos.x, f.pos.z, 3.4, dt, a.radius + 6); else halt(a, dt);
    a.anim.set(a.swimming ? 'swim' : a.spd > .4 ? 'walk' : a.hover ? 'fly' : 'idle');
    if (a.cd <= 0) { // a small attack or two, then the big trick
      const small = a.phase ? 2 : 1, T = 1.45 - a.phase * .06 + mercy(a) * .05, mv = a.sp.moves[a.mi % a.sp.moves.length];
      if (a.step < small) { a.step++; a.n++; a.mi++; const z = [C(f.pos.x, f.pos.z, 3)]; if (f !== p && a.phase) z.push(C(p.pos.x, p.pos.z, 2.6)); a.busy = T + .4; a.cd = T + .8; blast(a, mv, z, T); }
      else { a.step = 0; const L3 = TRICKS[a.sp.id], k = a.phase; a.big = (a.big || 0) + 1; perform(a, L3[a.big % 3 === 0 && k ? Math.random() * k | 0 : k]); } }
  }
  function bossesFar() {
    const p = P().pos;
    for (const s of BOSSES) {
      const a = bossOf[s.id]; if (a && a.asleep && G.awake(s.id)) crack(a); if (S().bosses[s.id]) { if (beams[s.id]) { beams[s.id].remove(); delete beams[s.id]; } if (a) { drop(a); delete bossOf[s.id]; } continue; }
      const bd = Math.hypot(s.x - p.x, s.z - p.z); if (bd < 60 || !G.awake(s.id)) { if (beams[s.id]) { beams[s.id].remove(); delete beams[s.id]; } } else if (!beams[s.id] && bd > 75) beams[s.id] = G.fx.beam(V(s.x, surface(s.x, s.z), s.z), TYPES[s.type].color) || { remove() {} };
      const d = bd; if (!a && d < 300) return makeBoss(s); if (a && d > 380) { if (bossFight === a) restBoss(a, .5); drop(a); delete bossOf[s.id]; } }
  }

  // ---------- picture layer: faces, bars, feelings ----------
  let ui = null, W = 1, H = 1, lastFace = '', lastBossImg = ''; const pool = {};
  const el = (k, i, html, css) => { const id = k + i; let e = pool[id]; if (!e) { e = pool[id] = document.createElement('div'); e.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform;display:none;' + css; e.innerHTML = html; ui.appendChild(e); } return e; };
  const hide = e => { if (e.on) { e.on = false; e.style.display = 'none'; } }, show = e => { if (!e.on) { e.on = true; e.style.display = 'block'; } };
  const place = (e, v, s = 1) => { e.style.transform = `translate(${((v.x * .5 + .5) * W).toFixed(1)}px,${((-v.y * .5 + .5) * H).toFixed(1)}px) scale(${s.toFixed(3)}) translate(-50%,-50%)`; };
  const headPos = (a, up) => { t2.copy(a.pos); t2.y += a.height + up; t2.project(G.camera); return t2.z < 1; };
  const HEART = 'M24 43C5 30 3 21 3 15 3 8 8 4 14 4c5 0 8 3 10 7 2-4 5-7 10-7 6 0 11 4 11 11 0 6-2 15-21 28z', heart = i => `<svg viewBox="0 0 48 48" width="74" height="74"><clipPath id="bh${i}"><rect x="0" y="0" width="48" height="48"/></clipPath><path d="${HEART}" fill="#4a3a6b"/><path d="${HEART}" fill="#ff4d6d" clip-path="url(#bh${i})"/><path d="${HEART}" fill="none" stroke="${INK}" stroke-width="4" stroke-linejoin="round"/></svg>`;
  function draw() {
    if (!ui) { ui = G.hud?.layer?.('battle'); if (!ui) return; }
    W = innerWidth; H = innerHeight; const on = mode(), px = Math.min(W, H) / 900, t = aiming && on ? B.aimTarget : null; G.camera.updateMatrixWorld();
    // big ring and face on the target
    const ring = el('ring', 0, `<svg viewBox="-60 -60 120 120" width="240" height="240" style="overflow:visible"><g class="btl-s"><circle r="50" fill="none" stroke="${INK}" stroke-width="13" stroke-dasharray="56 22.540"/><circle class="btl-c" r="50" fill="none" stroke="#fff" stroke-width="7" stroke-dasharray="52 26.540" stroke-dashoffset="-2"/></g></svg>`, 'z-index:2'), fc = el('face', 0, '', 'z-index:3;filter:drop-shadow(0 4px 0 #2b235055)');
    let seen = false; if (t) {
      const e = ease(t), fn = faceOf(e), col = fn === 'face_happy' ? '#6fe04a' : fn === 'face_ok' ? '#ffd12e' : '#ff6a4a'; t2.copy(t.pos); t2.y += t.height * .5; const d = Math.max(1, G.camera.position.distanceTo(t2)), hpx = t.height * 1.5 / (2 * Math.tan(G.camera.fov * PI / 360) * d) * H; t2.project(G.camera);
      if (t2.z < 1) { seen = true; const s = clamp(hpx / 180, .62 * Math.max(.7, px), 2.6 * px); show(ring); place(ring, t2, s * (1 + Math.sin(G.time * 6) * .05)); ring.querySelector('.btl-s').setAttribute('transform', `rotate(${(G.time * 70 % 360).toFixed(1)})`); ring.querySelector('.btl-c').setAttribute('stroke', col); if (lastFace !== fn) { lastFace = fn; fc.innerHTML = icon(fn, 96); } show(fc); t2.y = Math.min(.8, t2.y + (s * 100 + 58 * px) / H * 2); place(fc, t2, Math.max(.7, px) * (1 + Math.sin(G.time * 6) * .08)); } }
    if (!seen) { hide(ring); hide(fc); }
    // health bars and feelings
    let bi = 0, ei = 0, hi = 0, gi = 0; const best = bestLvl(), mark = (a, name, k, spin) => { const e = el('mk', gi++, '', 'z-index:3;filter:drop-shadow(0 4px 0 #2b235066)'); if (e.k !== name) { e.k = name; e.innerHTML = icon(name, 92); } show(e); t2.y += .1; place(e, t2, Math.max(.7, px) * k * (1 + Math.sin(G.time * (spin || 9)) * .12)); };
    if (on) for (const a of actors) {
      if (a.state === 'capture') continue; const isB = a === active; if (a.ridden) continue; const d = dist(a.pos, P().pos); if (d > 34 + a.radius) continue; const sc = clamp(17 / (d + 5), .55, 1.1) * Math.max(.75, px) * (a.boss ? 1.7 : 1), bar = !a.boss && a.hp > 0 && !(a.dizzy > 0) && (a.bar > 0 || a.state === 'fight' || isB && fightT > 0);
      if (bar && a.buddy && bi < 5 && headPos(a, .4)) { const e = el('bar', bi++, `<div style="width:112px;height:20px;border:5px solid ${INK};border-radius:16px;background:#fff;overflow:hidden"><i style="display:block;height:100%;border-radius:9px"></i></div>`, 'z-index:1'); show(e); t2.y += .05; place(e, t2, sc); const f = a.hp / a.maxHp, i = e.firstChild.firstChild; i.style.width = (f * 100 | 0) + '%'; i.style.background = f > .35 ? '#5ed13f' : '#ffb02e'; }
      const tough = a.wild && !a.boss && !a.sure && best && a.lvl >= best + 5; // a wild one shows hearts: more when it is stronger than your team
      if (a.wild && bar && hi < 4 && headPos(a, .45)) { const n = clamp(Math.round(3 + (a.lvl - best) / 3), 2, 7), e = el('hrt', hi++, '', 'z-index:1'); if (e.k !== n) { e.k = n; const row = c => `<div style="display:flex;width:${n * 38}px">${`<svg viewBox="0 0 48 48" width="38" height="38" style="flex:none"><path d="${HEART}" fill="${c}" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/></svg>`.repeat(n)}</div>`; e.innerHTML = `<div style="position:relative;width:${n * 38}px;height:38px">${row('#fff')}<div style="position:absolute;left:0;top:0;height:38px;overflow:hidden">${row('#ff4d6d')}</div></div>`; } show(e); place(e, t2, sc); e.firstChild.lastChild.style.width = (a.hp / a.maxHp * 100).toFixed(0) + '%'; }
      if (a.dizzy > 0 && (!a.boss || a.phase >= 3) && a !== t && headPos(a, 1.1 + a.height * .12)) { const e = el('orb', 0, `<div style="width:104px;height:104px;border-radius:50%;border:6px solid ${INK};display:grid;place-items:center"><div style="width:78px;height:78px;border-radius:50%;background:#fffbe8;display:grid;place-items:center">${icon('orb', 66)}</div></div>`, 'z-index:2'); e.at = frame; show(e); place(e, t2, Math.max(.7, px) * (1 + Math.sin(G.time * 7) * .07)); const f = a.dizzy / (a.dizzy0 || 12) * 360; e.firstChild.style.background = `conic-gradient(${f > 110 ? '#6fe04a' : '#ff6a4a'} ${f | 0}deg,#fff 0)`; }
      if (isB) { if (a.leave > 0) { if (S().party.some(u => G.buddy(u)?.hp > 0) && headPos(a, .9)) mark(a, 'btn_LB', 1.1); } else if (a.trap && headPos(a, 1)) mark(a, 'btn_B', 1.05, 16); else if (foe && foe.wild && (foe.rest > 0 || foe.worn > 0) && a.cd <= .1 && a.busy <= 0 && headPos(a, 1)) mark(a, 'btn_RB', 1); }
      const em = a.emote || (tough && d < 20 ? 'face_hard' : a.wave > 0 ? 'heart' : null); if (a.wave > 0) a.wave -= G.dt;
      if (em && a !== t && ei < 8 && headPos(a, .35)) { const e = el('emo', ei++, '', 'z-index:1;white-space:nowrap'); if (e.k !== em) { e.k = em; e.innerHTML = em === 'star' ? `<div style="display:flex">${icon('star', 46).repeat(3)}</div>` : icon(em, em === 'sword' ? 78 : 54); } show(e); t2.y += Math.sin(G.time * (em === 'sword' ? 11 : 3) + a.off) * .012 + (bar ? .12 : .03); if (em === 'star') t2.x += Math.sin(G.time * 5) * .012; if (a.boss) t2.y = Math.min(t2.y, .52); place(e, t2, sc * (1 + Math.sin(G.time * 5 + a.off) * .08)); } }
    for (const [k, n] of [['bar', bi], ['emo', ei], ['hrt', hi], ['mk', gi]]) for (let i = n; pool[k + i]; i++) hide(pool[k + i]); if (pool.orb0 && pool.orb0.at !== frame) hide(pool.orb0);
    // boss: portrait and three big hearts
    const b = bossFight; if (!b || !on || t === b) { if (pool.boss0) hide(pool.boss0); return; }
    const e = el('boss', 0, `<div style="display:flex;align-items:center;gap:6px;background:#fffbe8;border:6px solid ${INK};border-radius:60px;padding:4px 22px 4px 4px;box-shadow:0 6px 0 #2b235066"><img alt="" width="96" height="96" style="border-radius:50%;background:#ffd76a;border:5px solid ${INK}">${heart(0)}${heart(1)}${heart(2)}</div>`, 'left:50%;top:1.6vh;transform-origin:top left');
    show(e); if (lastBossImg !== b.sp.id) { lastBossImg = b.sp.id; e.querySelector('img').src = portrait(b.sp.id); } e.style.transform = `scale(${(Math.max(.56, px * .9) * (b.sinceHit < .15 ? 1.08 : 1)).toFixed(3)}) translateX(-50%)`; const f = b.phase >= 3 ? 0 : b.hp / b.maxHp * 3; e.querySelectorAll('rect').forEach((r, i) => r.setAttribute('y', 4 + (1 - clamp(f - i, 0, 1)) * 40));
  }

  // ---------- main loop ----------
  function update(dt) {
    const p = P(); if (!p?.pos) return; frame++; G.camera.getWorldDirection(camF); camYaw = p.camYaw ?? Math.atan2(camF.x, camF.z); p.napping = G.mode === 'cut';
    if (dist(p.pos, lastP) > 60) { for (let i = actors.length - 1; i >= 0; i--) { const a = actors[i]; if (a.wild && !a.boss && !a.keep && dist(a.pos, p.pos) > 90) drop(a); } fill = 40; if (active && !active.ridden && dist(active.pos, p.pos) > 40) { sidePos(active, 4 + active.radius); active.pos.set(sp2.x, p.pos.y, sp2.z); active.side2 = -1; active.yaw = p.yaw; active.pos.y = restY(active); } } lastP.copy(p.pos);
    for (let i = timers.length - 1; i >= 0; i--) { const t = timers[i]; if ((t.t -= dt) <= 0) { timers.splice(i, 1); t.f(); } }
    fightT = Math.max(0, fightT - dt);
    if (mode()) { if (G.input.pressed('RB') && !(active?.cd > .3)) wantAttack = 1.6; if (G.input.pressed('LB')) swap(1); }
    updAim(dt); if (!B.noSpawn) { const n = wildCount(); if (fill > 0) { fill--; if (n < 13) spawnSome(true); } else if ((spawnT -= dt) < 0) { spawnT = .45; if (n < WILD_MAX) spawnSome(false); } }
    if (frame % 30 === 1) bossesFar();
    kidSafe -= dt; news(dt); updBuddy(dt);
    for (let i = actors.length - 1; i >= 0; i--) {
      const a = actors[i]; if (!a) continue; if (a.ridden) { flash(a, dt); continue; } // player.js moves it
      const d = a === active ? 0 : dist(a.pos, p.pos), sh = d < 26 + a.radius * 4; if (a.sh !== sh) { a.sh = sh; a.model.traverse(m => { if (m.isMesh) { m.castShadow = sh; m.userData.sh = 1; m.receiveShadow = true; } }); } const step = d < 38 ? 1 : d < 70 ? 3 : 8; a.acc += dt;
      if (a.wild && !a.boss && !a.keep && (d > 135 || (d > 66 && !inView(a.pos.x, a.pos.z)))) { drop(a); continue; }
      if (step > 1 && !a.boss && (frame + a.off) % step) continue; const D = Math.min(.3, a.acc); a.acc = 0;
      if (a.wild) (a.boss ? updBoss : thinkWild)(a, D); if (a.gone) continue;
      if (a.state !== 'capture') {
        if (a.grow < 1) a.grow = Math.min(1, a.grow + D * 3);
        if (a.spd > .1 && d < 60 && !a.boss) { G.world.collide(a.pos, Math.min(a.radius, 1.6), a.height); if (a.wild && !a.keep && homeD(a.pos) < HOME_R) { const k = HOME_R / Math.max(1, homeD(a.pos)); a.pos.x *= k; a.pos.z *= k; } }
        const dy = restY(a) - a.pos.y; a.pos.y += Math.abs(dy) > 12 ? dy : dy * Math.min(1, D * 10); sync(a); if (a.airy && !(a.dizzy > 0)) a.anim.set('fly'); a.vel.set(Math.sin(a.yaw) * a.spd, 0, Math.cos(a.yaw) * a.spd); a.anim.update(D, clamp(a.spd / a.speed, 0, 1)); }
      flash(a, D);
    }
    // keep them from standing inside each other, and nobody stands inside a boss
    if (frame & 1) for (let i = 0; i < actors.length; i++) { const a = actors[i]; if (a.ridden || a.state === 'capture') continue; for (let j = i + 1; j < actors.length; j++) { const b = actors[j]; if (b.ridden || b.state === 'capture') continue; const m = (a.radius + b.radius) * .8, dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, q = dx * dx + dz * dz; if (q > m * m || q < 1e-6) continue; const l = Math.sqrt(q), o = (m - l) / l * .3, wa = a.boss ? 0 : b.boss ? 1 : .5; a.pos.x -= dx * o * wa; a.pos.z -= dz * o * wa; b.pos.x += dx * o * (1 - wa); b.pos.z += dz * o * (1 - wa); } }
    if (!p.ride) for (const id in bossOf) { const b = bossOf[id]; if (b.state === 'capture') continue; const m = b.asleep ? b.domeR + .3 : b.radius * .85 + .4, dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z, q = Math.hypot(dx, dz); if (q < m && q > .01 && p.pos.y < b.pos.y + b.height * .8) { p.pos.x = b.pos.x + dx / q * m; p.pos.z = b.pos.z + dz / q * m; } }
    updZones(dt); updShields(dt); footRing(); feeding(); draw();
    B.inFight = fightT > 0; B.music = bossFight ? 'boss' : fightT > 0 ? 'battle' : null; B.boss = bossFight; B.foe = foe;
  }
  function flash(a, dt) { if (a.flash > 0) { a.flash = Math.max(0, a.flash - dt * 6); creatureFlash(a.model, a.flash); } }
  G.on('nap', () => {
    if (bossFight) lose(bossFight, 4.2); fightT = 0; foe = null; for (const a of actors) if (a.wild && a.state === 'fight') quit(a);
    nap.clear(); for (const u of S().party) { const b = G.buddy(u); if (b) b.hp = statsAt(BY_ID[b.sp], b.lvl).hp; } if (active) { active.hp = active.maxHp; active.leave = 0; active.state = 'follow'; } });
  G.on('dodge', ({ yaw } = {}) => { // B: the kid and the buddy jump clear together
    kidSafe = .5; const a = active; if (!a || a.gone || a.leave > 0 || a.hp <= 0) return; if (a.ridden) { a.safe = .5; dodges++; return; }
    // jumping when nothing is coming makes it puff for a moment, so hammering B does not dodge everything. Pressing when the B shows always works
    const hot = danger(a.pos.x, a.pos.z, a.radius * .5); if (fightT > 0 || bossFight) { if (a.puff > 0) { a.puff = PUFF; a.anim.play('hurt'); return; } if (!hot && !(a.grace > 0)) { a.puff = PUFF; a.anim.play('hop'); return; } if (hot) a.grace = 1.2; }
    a.safe = .5; if (hot) dodges++; a.daze = 0; a.busy = 0; a.anim.play('hop'); t1.copy(a.pos); G.fx.burst(t1, { color: '#fff', n: 7, kind: 'puff' });
    if (hot) { const q = wayOut(a.pos.x, a.pos.z, a.radius * .5 + .4); a.goal.set(q.x, 0, q.z); a.dash = 1.1; } else if (fightT > 0 && yaw !== undefined) { a.goal.set(a.pos.x + Math.sin(yaw) * 4, 0, a.pos.z + Math.cos(yaw) * 4); a.dash = .35; } });

  const spawnFriend = (id, x, z, lvl = 1, o) => addWild(BY_ID[id], lvl, x, z, { mood: 'curious', keep: true, sure: true, friend: 1, state: 'idle', ...o }); // o.spar: a friend to practise a fight with
  const B = { warm() { zone(C(0, 12, 1), '#ffffff', .01); clearZones(); const m = shield({ radius: 1, height: 1, sp: { type: 'fairy' } }); m.position.set(0, G.world.height(0, 12) - 6, 12); after(2, () => G.scene.remove(m)); }, update, actors, active: null, aimTarget: null, getMount, swap, giveXp, xpNeed, inFight: false, music: null, boss: null, foe: null, peace: false, noSpawn: false,
    nearestWild(pos, r = 30, f) { let b = null, bd = r * r; for (const a of actors) if (a.wild && !a.boss && a.state !== 'capture' && (!f || f(a))) { const d = dist2(a.pos, pos); if (d < bd) { bd = d; b = a; } } return b; },
    whistle() { foe = null; wantAttack = 0; if (active && !active.ridden) { active.anim.play('hop'); active.idle = 0; } },
    // tutorial helper: a calm wumble that stays within 5 m of its spot and is always caught by the first orb
    spawnFriend, spawnFriendly: spawnFriend, dismiss: a => a && drop(a), ease, bossActor: id => bossOf[id] || null, napLeft: uid => nap.get(uid) || 0,
    _dbg: { strike, tryCatch, addWild, makeBoss, bossOf, zones, danger, wayOut, inZone, perform, wearOut, wakeBoss, startFight, bringOut, timers } };
  return B;
}
