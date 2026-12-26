// Wild wumbles, catching, party buddies, fights and bosses. Owner: battle
import * as THREE from 'three';
import { SPECIES, BY_ID, MOVES, TYPES, BIOMES, typeMult, statsAt, TIER_LEVELS } from './data.js';
import { makeCreature, creatureFlash } from './creatures.js';
import { Rigged } from './anim.js';
import { icon, portrait } from './icons.js';

const PI = Math.PI, TAU = PI * 2, rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.random() * a.length | 0];
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const HOVER = { bizzle: .7, glimmoth: .9, flutterfae: .8, gloomcap: .35, skysnake: .8, b_nightjester: .8, hootnaut: .5, voltick: .5, skelpup: .15 };
const WILD_MAX = 18, HOME_R = 52, NAP = 30, DIZZY = 15, MAXLVL = 50;
const BOSSES = SPECIES.filter(s => s.boss), WILDS = SPECIES.filter(s => !s.boss);
const BASE_EASE = { 1: .85, 2: .6, 3: .42, 4: .3, 5: .22 };
export const xpNeed = lvl => 12 + lvl * 6;

export function initBattle(G) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), t1 = V(), t2 = V(), camF = V(), orbFrom = V(), lastP = V(1e9, 0, 0);
  const actors = [], nap = new Map(), timers = [], bossOf = {}, beams = {};
  const after = (t, f) => timers.push({ t, f });
  const sfx = (n, a, o) => G.audio?.sfx?.(n, { pos: a?.pos, ...o });
  const mode = () => G.mode === 'play';
  let active = null, camYaw = 0, frame = 0, spawnT = 0, fill = 0, throwCd = 0, aiming = false, fightT = 0, foe = null, bossFight = null, wantAttack = 0;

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
      home: V(x, 0, z), goal: V(x, 0, z), friend: 0, tries: 0, calm: 0, foe: null, dizzy: 0, sinceHit: 9, bar: 0, emote: null, hop: 1, off: Math.random() * 16 | 0, ...o };
    a.pos.y = 1e4; a.pos.y = restY(a); sync(a); G.scene.add(model); actors.push(a); return a;
  }
  function drop(a) { if (a.gone) return; a.gone = true; G.scene.remove(a.model); const i = actors.indexOf(a); if (i >= 0) actors.splice(i, 1); if (B.aimTarget === a) B.aimTarget = null; if (foe === a) foe = null; }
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
    for (const s of BOSSES) if (!S().bosses[s.id] && Math.hypot(s.x - q.x, s.z - q.z) < 34) return;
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
    if (a.dizzy > 0) { a.dizzy -= dt; a.emote = 'star'; halt(a, dt); a.anim.set('stunned'); if (a.dizzy <= 0) { a.hp = Math.ceil(a.maxHp * .6); a.state = 'idle'; a.t = 1; a.calm = 25; a.foe = null; } return; }
    if (a.sinceHit > 8 && a.hp < a.maxHp && a.state !== 'fight') a.hp = Math.min(a.maxHp, a.hp + a.maxHp * .05 * dt);
    if (a.held > 0) { a.held -= dt; halt(a, dt); if (d < 25 && a.state !== 'sleep') face(a, yawTo(a.pos, p.pos), dt, 4); if (a.state === 'sleep') { a.anim.set('sleep'); a.emote = 'zzz'; } else gait(a); return; }
    // reactions to the player
    if (mode() && a.state !== 'fight' && a.state !== 'flee' && a.state !== 'tired') {
      const up = a.state !== 'sleep';
      if (a.friend > 0 && d < 14 && d > 3) { a.state = 'approach'; a.t = 2; }
      else if (up && a.mood === 'curious' && d < 11 && a.calm < 0) { a.state = 'approach'; a.t = rnd(5, 9); a.calm = 22; a.anim.play('hop'); }
      else if (up && a.mood === 'shy' && !a.friend && d < 7 && pv > 3.2 && a.calm < 0 && !p.aiming) { a.state = 'flee'; a.t = rnd(1.6, 2.6); a.anim.play('jump'); }
      else if (up && a.mood === 'grumpy' && a.sp.tier >= 3 && !a.friend && d < 9 && a.calm < 0 && homeD(a.pos) > 200 && !B.peace && !bossFight && fightT <= 0) { startFight(a, alive(active) && !active.ridden && dist(active.pos, a.pos) < 15 ? active : p, 12); sfx('hurt', a, { pitch: .7, vol: .5 }); }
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
  function startFight(a, who, t) { a.state = 'fight'; a.foe = who; a.t = t; a.cd = Math.max(a.cd, 1.2); a.anim.play('hop'); }
  const quit = a => { a.state = 'idle'; a.t = 1.5; a.calm = 25; a.foe = null; };
  function fightWild(a, dt) {
    let f = a.foe; if (!f || (f.sp && (f.gone || f.hp <= 0))) f = a.foe = alive(active) ? active : null;
    if (!f || a.t < 0 || dist(a.pos, f.pos) > 24 || homeD(a.pos) < 100 && f === P() || P().napping || G.mode === 'build') return quit(a);
    fightT = Math.max(fightT, 3); const mv = a.sp.moves ? a.sp.moves[a.mi % a.sp.moves.length] : 'bonk', reach = range(a, f, mv), d = dist(a.pos, f.pos);
    if (a.busy > 0) { halt(a, dt); face(a, yawTo(a.pos, f.pos), dt, 3); return; }
    if (d > reach) go(a, f.pos.x, f.pos.z, a.speed * .6, dt, reach * .9); else { halt(a, dt); face(a, yawTo(a.pos, f.pos), dt); if (a.cd <= 0) { a.cd = MOVES[mv].cd + rnd(1.8, 2.8); a.busy = 1.3; a.mi++; windup(a, mv, f, 1.6 + a.radius * .4, .75); } }
    gait(a);
  }
  const range = (a, b, mv) => { const m = MOVES[mv], r = a.radius + (b.radius || .4); return m.kind === 'melee' ? r + 1.1 : m.kind === 'wave' ? r + (m.r || 5) * .45 : r + 8; };

  // ---------- warning circles the child can walk out of ----------
  const discs = [], SEG = 30, RNG = 6;
  function disc(x, z, r, color, time) {
    let d = discs.find(d => !d.on);
    if (!d) {
      if (discs.length > 11) return null; const n = (SEG + 1) * (RNG + 1), pos = new Float32Array(n * 3), rad = new Float32Array(n), ix = [];
      for (let i = 0; i <= RNG; i++) for (let j = 0; j <= SEG; j++) { rad[i * (SEG + 1) + j] = i / RNG; if (i < RNG && j < SEG) { const k = i * (SEG + 1) + j; ix.push(k, k + SEG + 1, k + 1, k + 1, k + SEG + 1, k + SEG + 2); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('rad', new THREE.BufferAttribute(rad, 1)); g.setIndex(ix);
      const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { p: { value: 0 }, c: { value: new THREE.Color() }, o: { value: 1 } },
        vertexShader: 'attribute float rad;varying float r;void main(){r=rad;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: 'uniform float p,o;uniform vec3 c;varying float r;void main(){float rim=step(.9,r),w=step(.86,r)-rim,f=step(r,p);float a=max(max(rim*.95,w*.9),f*.55+.2);gl_FragColor=vec4(mix(mix(c,vec3(1.),f*.25),vec3(1.),w),a*o);\n#include <colorspace_fragment>\n}' });
      d = { mesh: new THREE.Mesh(g, m), on: false }; d.mesh.frustumCulled = false; d.mesh.renderOrder = 3; discs.push(d); G.scene.add(d.mesh);
    }
    const a = d.mesh.geometry.attributes.position; let k = 0;
    for (let i = 0; i <= RNG; i++) for (let j = 0; j <= SEG; j++, k++) { const t = j / SEG * TAU, px = x + Math.cos(t) * r * i / RNG, pz = z + Math.sin(t) * r * i / RNG; a.setXYZ(k, px, surface(px, pz) + .28, pz); }
    a.needsUpdate = true; Object.assign(d, { on: true, t: 0, time, end: -1, x, z, r }); d.mesh.visible = true; d.mesh.material.uniforms.c.value.set(color); d.mesh.material.uniforms.o.value = 1; d.mesh.material.uniforms.p.value = 0; return d;
  }
  function updDiscs(dt) {
    for (const d of discs) if (d.on) { const u = d.mesh.material.uniforms; d.t += dt; u.p.value = Math.min(1, d.t / d.time); if (d.end >= 0) { d.end += dt * 4; u.o.value = Math.max(0, 1 - d.end); if (d.end >= 1) { d.on = false; d.mesh.visible = false; } } else if (d.t > d.time + 3) d.end = 0; }
  }
  // a wild or boss attack: the circle fills up, then boom. Being outside the circle is always safe
  function windup(a, mv, f, r, time, at) {
    const spot = V().copy(at || f.pos); spot.y = surface(spot.x, spot.z); const d = disc(spot.x, spot.z, r, '#ff5230', time);
    after(time, () => {
      if (a.gone || a.dizzy > 0 || a.state === 'capture') { if (d) d.end = 0; return; }
      let done = false; const boom = () => {
        if (done) return; done = true; if (d) d.end = 0; if (a.gone || a.dizzy > 0 || a.state === 'capture') return; const p = P(), on = Math.abs(p.pos.y - spot.y) < (p.ride ? p.ride.height + 1.5 : 2.2);
        if (on && dist(p.pos, spot) < r + .1 && !p.napping) { if (p.ride?.sp) strike(a, p.ride, mv, .5); else p.hurt?.(1, a.pos); }
        if (alive(active) && !active.ridden && dist(active.pos, spot) < r + active.radius * .5) strike(a, active, mv);
        if (a.boss) { G.fx.shake?.(.35); sfx('bighit', { pos: spot }, { vol: .7 }); } };
      G.fx.attack({ move: mv, from: a, to: { pos: spot, height: .6, radius: .4, sp: a.sp, dummy: true }, dir: yawTo(a.pos, spot), onHit: boom }); after(1.6, boom);
    });
  }

  // ---------- damage ----------
  function strike(a, b, mv, k = 1) {
    if (!b || b.gone || b.hp <= 0 || b.dizzy > 0 && !b.boss || b.state === 'capture') return; const m = MOVES[mv], mult = typeMult(m.type || a.sp.type, b.sp.type);
    let dmg = m.power * a.atk * mult * rnd(.9, 1.1) * k;
    if (b.buddy) dmg = Math.min(dmg, b.maxHp * (a.boss ? (b.lvl < a.lvl * .4 ? .3 - mercy(a) * .04 : .17 - mercy(a) * .018) : .13)); // never one-shots a friend
    else dmg = Math.max(dmg, b.maxHp * (b.boss ? (a.lvl < b.lvl * .4 ? .007 + mercy(b) * .0026 : .02) : .13) * mult) * (b.tired > 0 ? 1.5 : 1);
    // later bosses are a longer show: one hit only takes so much, more for the right type, for stronger friends and after each lost try
    if (b.boss && !b.buddy) dmg = Math.min(dmg, b.maxHp * (.055 - .036 * clamp((b.lvl - 8) / 24, 0, 1)) * Math.min(1, Math.max(.35, a.lvl / b.lvl) ** .8) * (mult > 1 ? 1.5 : mult < 1 ? .8 : 1) * (1 + mercy(b) * .3) * (1 + clamp((a.lvl - b.lvl) / 12, 0, 1.5)) * (b.tired > 0 ? 1.4 : 1));
    b.hp -= dmg; b.flash = 1; b.sinceHit = 0; b.bar = 5; b.anim.play('hurt'); t1.copy(b.pos); t1.y += b.height * .6;
    if (mult > 1) { G.fx.burst(t1, { color: '#ffe14a', n: 22, kind: 'star' }); G.fx.pop?.(t1, icon('star', 64), '#ffe14a'); sfx('super', b); if (a.buddy) { G.input.rumble(.5, .7, 160); if (b.boss) G.fx.shake?.(.2); } }
    else if (mult < 1) { G.fx.burst(t1, { color: '#dfe6ee', n: 5, kind: 'puff' }); sfx('hit', b, { vol: .4, pitch: .7 }); }
    else { G.fx.burst(t1, { color: '#ffffff', n: 9, kind: 'spark' }); sfx('hit', b); if (a.buddy) G.input.rumble(.2, .35, 90); }
    if (b.buddy) { if (b.ridden) b.hp = Math.max(1, b.hp); b.buddy.hp = Math.max(0, Math.round(b.hp)); if (b.hp <= 0) sleepy(b); }
    else if (b.boss) bossHurt(b);
    else if (b.hp <= 0) { b.hp = .01; b.dizzy = DIZZY; b.state = 'dizzy'; b.foe = null; b.anim.play('faint'); sfx('wobble', b); G.emit('fainted', { actor: b }); if (!b.paid) { b.paid = true; reward(b, 1); } if (foe === b) foe = null; G.input.rumble(.4, .4, 200); }
    else { wake(b); if (b.state !== 'fight') startFight(b, a, 11); }
  }
  function reward(w, k) { const n = Math.round((10 + w.lvl * 4) * k); for (const uid of S().party) { const b = G.buddy(uid); if (b) giveXp(b, uid === active?.buddy?.uid ? n : Math.ceil(n * .5)); } }
  function giveXp(b, n) { b.xp += n; let up = false; while (b.lvl < MAXLVL && b.xp >= xpNeed(b.lvl)) { b.xp -= xpNeed(b.lvl); b.lvl++; up = true; } if (up) { b.hp = statsAt(BY_ID[b.sp], b.lvl).hp; nap.delete(b.uid); refresh(true); G.emit('levelup', { buddy: b }); } return up; }
  function refresh(cheer) { // active actor picks up level or health changes made to its buddy record
    const a = active; if (!a) return; const b = a.buddy; if (a.lvl === b.lvl) return; const st = statsAt(a.sp, b.lvl); a.lvl = b.lvl; a.maxHp = st.hp; a.atk = st.atk; a.hp = b.hp = st.hp; if (a.leave > 0) { a.leave = 0; a.state = 'follow'; }
    if (cheer) { a.anim.play('cheer'); t1.copy(a.pos); t1.y += a.height; G.fx.burst(t1, { color: '#ffe14a', n: 26, kind: 'star' }); G.fx.pop?.(t1, icon('arrow', 56), '#7dff6a'); sfx('levelup', a); } }
  function sleepy(a) { a.hp = 0; a.buddy.hp = 0; a.state = 'sleep'; a.anim.play('faint'); nap.set(a.buddy.uid, NAP); G.emit('fainted', { actor: a }); sfx('fail', a, { vol: .6 }); a.leave = 1.8; if (bossFight) bossFight.slept = true; }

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
    for (let k = 1; k <= n; k++) { const i = ((S().active + dir * k) % n + n) % n, b = partyB(i); if (!b || b.hp <= 0) continue; if (active?.buddy === b) { active.anim.play('cheer'); return false; } bringOut(i, true); sfx('whoosh', active); G.emit('swapped', { buddy: b }); return true; }
    return false;
  }
  function getMount() {
    const p = P(), wet = nearWater(p.pos.x, p.pos.z), ok = sp => sp.ride && (sp.ride !== 'swim' || wet || nearWater(p.pos.x + Math.sin(p.yaw) * 5, p.pos.z + Math.cos(p.yaw) * 5));
    if (alive(active) && ok(active.sp)) { active.grow = active.shrink = 1; sync(active); return active; } let best = -1, bs = 0;
    S().party.forEach((u, i) => { const b = G.buddy(u); if (!b || b.hp <= 0) return; const sp = BY_ID[b.sp]; if (!ok(sp)) return; const s = (wet && sp.ride !== 'ground' ? 5 : 0) + (sp.ride === 'fly' ? 2 : 1); if (s > bs) { bs = s; best = i; } });
    if (best < 0) return null; const a = bringOut(best, true); a.grow = 1; sync(a); return a;
  }
  function pickFoe() { // who should the buddy hit?
    if (B.aimTarget && !(B.aimTarget.dizzy > 0) && (!B.aimTarget.keep || B.aimTarget.spar)) return B.aimTarget; if (bossFight && dist(bossFight.pos, P().pos) < 45 && !(bossFight.dizzy > 0 && bossFight.phase >= 3)) return bossFight;
    let best = null, bs = 1e9; const p = P();
    for (const a of actors) if (a.wild && !(a.dizzy > 0) && a.state !== 'capture' && (!a.keep || a.spar)) { const d = dist(a.pos, p.pos) - a.radius; if (d > 22) continue; const s = d + adiff(p.yaw, yawTo(p.pos, a.pos)) * 6 - (a.state === 'fight' ? 14 : 0) - (a === foe ? 5 : 0); if (s < bs) { bs = s; best = a; } }
    return best;
  }
  const badFoe = f => f.gone || f.state === 'capture' || (f.dizzy > 0 && (!f.boss || f.phase >= 3)) || dist(f.pos, P().pos) > 48;
  function updBuddy(dt) {
    const st = S(), p = P(), atHome = homeD(p.pos) < 85;
    for (const u of st.party) { const b = G.buddy(u); if (b && b.hp <= 0 && !nap.has(u)) nap.set(u, NAP); } // sleepy ones wake up again
    for (const [u, t] of nap) { const b = G.buddy(u); if (!b || b.hp > 0) nap.delete(u); else if (t - dt <= 0 || atHome) { nap.delete(u); b.hp = statsAt(BY_ID[b.sp], b.lvl).hp; } else nap.set(u, t - dt); }
    if (active) { const i = st.party.indexOf(active.buddy.uid); if (i >= 0) { if (st.active !== i) st.active = i; } else if (!active.ridden) putAway(active); }
    if (active?.leave > 0 && (active.leave -= dt) <= 0) { putAway(active); swap(1); }
    if (!active && st.party.length && mode()) { if (partyB(st.active)?.hp > 0) bringOut(st.active); else { const i = st.party.findIndex(u => G.buddy(u)?.hp > 0); if (i >= 0) bringOut(i); } }
    const a = active; if (!a) { wantAttack = 0; return; } if (a.leave > 0) { a.anim.set('sleep'); a.emote = 'zzz'; halt(a, dt); wantAttack = 0; return; }
    refresh(false); a.cd -= dt; a.busy -= dt; a.sinceHit += dt; a.bar -= dt; a.emote = null; wantAttack -= dt;
    if (a.sinceHit > 5 && a.hp < a.maxHp) a.hp = Math.min(a.maxHp, a.hp + a.maxHp * (atHome ? .3 : .05) * dt); a.buddy.hp = Math.max(1, Math.round(a.hp));
    if (foe && badFoe(foe)) foe = null;
    if (!foe && fightT > 0) { let bd = 400; for (const w of actors) if (w.wild && w.state === 'fight') { const d = dist2(w.pos, p.pos); if (d < bd) { bd = d; foe = w; } } if (!foe && bossFight && bossFight.fought && !badFoe(bossFight)) foe = bossFight; }
    const pd = dist(a.pos, p.pos);
    if (wantAttack > 0) { const f = pickFoe(); if (f) foe = f; else if (!foe && a.cd <= 0) { wantAttack = 0; attack(a, null); } }
    if (foe && (wantAttack > 0 || a.cd < -1.1) && a.cd <= 0) {
      const reach = range(a, foe, a.sp.moves[a.mi % a.sp.moves.length]), d = dist(a.pos, foe.pos);
      if (d <= reach + .3 || (a.ridden && d < 26)) { attack(a, foe); wantAttack = 0; }
      else if (!a.ridden) { if (wantAttack > 0) wantAttack = Math.max(wantAttack, .5); go(a, foe.pos.x, foe.pos.z, Math.max(11, a.speed * 1.5), dt, reach * .85); gait(a); return; }
    }
    if (a.ridden) { a.shrink = 1; return; }
    const fit = foe ? 1 : Math.min(1, 3.6 / a.height); // giants walk along at a size that leaves room for the picture, and grow back to fight or be ridden
    a.blk = inTheWay(a); a.shrink = (a.shrink || 1) + ((a.blk > 0 && a.height > 1.1 ? Math.min(fit, Math.max(.3, 1 - a.blk)) : fit) - (a.shrink || 1)) * Math.min(1, dt * (a.blk > 0 ? 14 : 5));
    if (a.busy > 0) { halt(a, dt); if (foe) face(a, yawTo(a.pos, foe.pos), dt); return; }
    if (foe && pd < 32) { // circle the foe between hits, and step out of warning rings
      for (const k of discs) if (k.on && k.end < 0 && k.t > k.time * .45 && Math.hypot(a.pos.x - k.x, a.pos.z - k.z) < k.r + .5) { const y = Math.atan2(a.pos.x - k.x, a.pos.z - k.z); go(a, a.pos.x + Math.sin(y) * 4, a.pos.z + Math.cos(y) * 4, a.speed * .55, dt); gait(a); return; }
      const w = yawTo(foe.pos, a.pos) + .5, r = foe.radius + a.radius + 3.5; go(a, foe.pos.x + Math.sin(w) * r, foe.pos.z + Math.cos(w) * r, a.speed * .5, dt, 1); if (a.spd < 1) face(a, yawTo(a.pos, foe.pos), dt); gait(a); return;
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
    const mv = a.sp.moves[a.mi++ % a.sp.moves.length]; a.cd = MOVES[mv].cd * .55; a.busy = .45; a.spd = a.ridden ? a.spd : 0; if (target) { if (!a.ridden) a.yaw = yawTo(a.pos, target.pos); fightT = 7; }
    let done = false; const hit = () => { if (done) return; done = true; if (target && !target.gone) strike(a, target, mv); };
    G.fx.attack({ move: mv, from: a, to: target, dir: a.yaw, onHit: hit }); if (target) after(1.8, hit); B.lastMove = mv;
  }

  // ---------- catching ----------
  const triesOf = a => a.tries + ((S().tries ||= {})[a.sp.id] || 0) * .5;
  function ease(a) {
    if (a.sure || (!S().buddies.length && !a.boss)) return 1;
    if (a.boss) return a.dizzy > 0 ? (a.phase >= 3 ? Math.min(1, .8 + a.tries * .2) : Math.min(.6, .12 * a.phase + a.tries * .08)) : 0;
    let e = BASE_EASE[a.sp.tier]; if (a.sp.tier === 1 && homeD(a.pos) < 450) e = .96;
    e += (1 - a.hp / a.maxHp) * .5 + a.friend * .22 + (a.state === 'sleep' ? .25 : 0) + triesOf(a) * .15; if (a.dizzy > 0) e = Math.max(e, .97); return clamp(e, 0, 1);
  }
  const faceOf = e => e >= .7 ? 'face_happy' : e >= .4 ? 'face_ok' : 'face_hard';
  function pickAim() {
    const p = P(), cur = B.aimTarget; let best = null, bs = 1e9;
    for (const a of actors) if (a.wild && a.state !== 'capture' && !a.gone) {
      const d = dist(a.pos, p.pos) - a.radius; if (d > (a.boss ? 38 : 30)) continue; const an = adiff(camYaw, yawTo(p.pos, a.pos)); if (an > 1.25 && d > 9) continue;
      const s = d * .045 + an * 1.3 - (a === cur ? .4 : 0) - (a.dizzy > 0 ? .7 : 0) - (a.keep ? .6 : 0); if (s < bs) { bs = s; best = a; } }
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
    if (a.boss && !(a.dizzy > 0)) { t1.copy(a.pos); t1.y += a.height * .6; G.fx.burst(t1, { color: '#ffffff', n: 10, kind: 'puff' }); sfx('hit', a, { pitch: 1.6 }); if (!a.woke) wakeBoss(a); return; }
    const ok = Math.random() < e, back = a.dizzy; a.state = 'capture'; a.capT = 9; a.spd = 0; a.lift = 0; let done = false;
    const end = () => {
      if (done || a.gone) return; done = true; if (ok) return caught(a);
      a.tries++; const T = S().tries ||= {}; T[a.sp.id] = Math.min(6, (T[a.sp.id] || 0) + 1); a.model.visible = true; a.dizzy = back > 0 ? Math.max(6, back) : 0; a.state = back > 0 ? 'dizzy' : 'idle'; a.t = 2; a.held = 1.2; a.calm = 5; a.grow = 1; sync(a); if (!(back > 0)) a.anim.play('hop'); };
    G.fx.capture({ actor: a, wobbles: ok ? 3 : 1 + (Math.random() * 2 | 0), success: ok, onDone: end }); after(7, end);
  }
  function caught(a) {
    const st = S(), sp = a.sp, first = !st.seen[sp.id]; if (st.tries) st.tries[sp.id] = 0; if (!a.paid || a.boss) reward(a, a.boss ? 3 : 1);
    if (a.boss) { st.bosses[sp.id] = true; if (bossFight === a) bossFight = null; beams[sp.id]?.remove(); delete beams[sp.id]; delete bossOf[sp.id]; fightT = 0; }
    const b = G.newBuddy(sp.id, a.lvl);
    if (a.boss && b.at !== 'party') { // a full team makes room: the weakest one goes to rest at home
      let wi = 0, w = 1e9; st.party.forEach((u, i) => { const o = G.buddy(u), v = o ? o.lvl + (BY_ID[o.sp].boss ? 100 : 0) + (active?.ridden && active.buddy === o ? 1e4 : 0) : -1; if (v < w) { w = v; wi = i; } });
      const out = G.buddy(st.party[wi]); if (out) out.at = 'box'; b.at = 'party'; st.party[wi] = b.uid; }
    const pos = V(a.pos.x, a.pos.y + 1, a.pos.z); drop(a); G.fx.burst(pos, { color: '#ffe14a', n: a.boss ? 60 : 24, kind: 'star' }); G.fx.burst(pos, { color: '#ff8fcf', n: 12, kind: 'heart' }); G.input.rumble(.6, .8, 300); sfx(a.boss ? 'fanfare' : 'catch', { pos }); P().anim?.play('cheer');
    if (a.boss) { for (let i = 1; i < 6; i++) after(i * .35, () => G.fx.burst(t1.set(pos.x + rnd(-6, 6), pos.y + rnd(2, 7), pos.z + rnd(-6, 6)), { color: pick(['#ffe14a', '#ff8fcf', '#6fd3ff', '#8dff7a']), n: 30, kind: 'star' })); after(1.2, () => { const i = st.party.indexOf(b.uid); if (!active?.ridden && i >= 0) bringOut(i, true); }); }
    if (first || a.boss) G.hud.card?.({ img: portrait(sp.id), icon: a.boss ? 'crown' : sp.type, title: sp.name, say: a.boss ? `Wow! You caught ${sp.name}!` : `You caught ${sp.name}!`, ms: a.boss ? 5000 : 2600 }); else { G.hud.toast?.(`<img src="${portrait(sp.id)}" width="64" height="64">`, 1); G.say(sp.name + '!'); }
    G.emit('caught', { species: sp.id, buddy: b, first }); if (a.boss) G.emit('bossCaught', { species: sp.id, buddy: b });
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
  const mercy = a => (S().mercy ||= {})[a.sp.id] || 0, bossHp = a => Math.round(statsAt(a.sp, a.lvl).hp * 1.25 * Math.max(.4, 1 - mercy(a) * .12));
  function makeBoss(s) { const a = makeActor(s, s.level, s.x, s.z, { wild: true, boss: true, phase: 0, woke: false, tired: 0, n: 0, mood: 'boss', yaw: Math.atan2(-s.x, -s.z) }); a.maxHp = a.hp = bossHp(a); bossOf[s.id] = a; return a; }
  function wakeBoss(a) { Object.assign(a, { woke: true, fought: false, slept: false, phase: 0, dizzy: 0, tired: 0, n: 0, tries: 0, cd: 3, busy: 0, state: 'idle' }); a.maxHp = a.hp = bossHp(a); bossFight = a; a.anim.play('cheer'); G.audio?.cry?.(a.sp.id); G.fx.shake?.(.5); G.input.rumble(.8, .5, 500); G.say(a.sp.name + '!'); G.emit('bossWake', { actor: a }); }
  // every new try is a little gentler
  function restBoss(a, k) { a.woke = false; a.phase = 0; a.dizzy = 0; a.rest = G.time + 6; if (bossFight === a) bossFight = null; if (a.fought) { const m = S().mercy ||= {}; m[a.sp.id] = Math.min(5, (m[a.sp.id] || 0) + k); } a.fought = false; if (foe === a) foe = null; }
  function bossHurt(a) {
    if (!a.woke) { const h = a.hp; wakeBoss(a); a.hp = Math.min(h, a.maxHp); } a.fought = true; const next = a.maxHp * (1 - (a.phase + 1) / 3); if (a.hp > next + .01 || a.phase >= 3) { a.hp = Math.max(a.hp, .01); return; }
    a.hp = Math.max(next, .01); a.phase++; a.dizzy = a.phase >= 3 ? 22 : 7; a.tired = a.phase >= 3 ? 0 : 7; a.busy = 0; a.state = 'dizzy'; a.anim.play('faint'); G.fx.shake?.(.5); sfx('bighit', a); G.input.rumble(.8, .8, 350); t1.copy(a.pos); t1.y += a.height * .8; G.fx.burst(t1, { color: '#ffe14a', n: 40, kind: 'star' });
    if (a.phase >= 3) { G.emit('bossDizzy', { actor: a }); G.say('Throw!', true); if (foe === a) foe = null; wantAttack = 0; }
  }
  function updBoss(a, dt) {
    const p = P(), d = dist(a.pos, p.pos) - a.radius, lair = a.home; a.emote = null; a.sinceHit += dt; a.busy -= dt; a.cd -= dt; a.held = 0;
    if (a.state === 'capture') { if ((a.capT -= dt) < 0) { a.state = 'dizzy'; a.model.visible = true; } return; }
    if (d > 50 && a.woke || p.napping) { if (a.woke) restBoss(a, a.slept ? 1 : .5); }
    if (a.dizzy > 0) { a.dizzy -= dt; a.emote = 'star'; a.anim.set('stunned'); halt(a, dt); if (a.dizzy <= 0) { a.state = 'idle'; a.tired = 0; if (a.phase >= 3) { a.phase = 2; a.hp = a.maxHp * .15; } a.cd = 2; a.anim.play('hop'); } return; }
    a.tired = Math.max(0, a.tired - dt);
    if (!a.woke) { a.hp = Math.min(a.maxHp, a.hp + a.maxHp * .2 * dt); if (go(a, lair.x, lair.z, 3, dt, 1) && d < 45) face(a, yawTo(a.pos, p.pos), dt, 1.5); const zz = d > 50; a.anim.set(a.spd > .3 ? (a.swimming ? 'swim' : 'walk') : zz ? 'sleep' : a.swimming ? 'swim' : 'idle'); if (zz) a.emote = 'zzz'; if (d < 21 && mode() && !p.napping && G.time > (a.rest || 0) && p.pos.y - a.pos.y < a.height + 9) wakeBoss(a); return; }
    fightT = Math.max(fightT, 2);
    if (a.tired > 0) { a.anim.set('sit'); halt(a, dt); a.emote = 'star'; return; }
    if (a.busy > 0 || !mode()) { halt(a, dt); return; }
    const f = alive(active) && !active.ridden && a.n % 3 === 1 ? active : p; face(a, yawTo(a.pos, f.pos), dt, 1.6);
    if (d > 9 && dist(a.pos, lair) < 20 && (a.sp.plan !== 'fish' || nearWater(a.pos.x + Math.sin(a.yaw) * 9, a.pos.z + Math.cos(a.yaw) * 9))) go(a, p.pos.x, p.pos.z, 2.4, dt, a.radius + 6); else halt(a, dt);
    a.anim.set(a.swimming ? 'swim' : a.spd > .4 ? 'walk' : a.hover ? 'fly' : 'idle');
    if (a.cd <= 0) { // slow, big and easy to read
      const T = 1.7 + mercy(a) * .15 - a.phase * .12, mv = a.sp.moves[a.n % a.sp.moves.length]; a.busy = T + .7; a.cd = T + 3.1 - a.phase * .35 + mercy(a) * .3; a.n++;
      if (MOVES[mv].kind !== 'shot' && d < 9) windup(a, mv, a, a.radius + 5 + a.phase * .7, T + .3, a.pos);
      else {
        windup(a, mv, f, 3.6 + a.phase * .3, T);
        if (a.phase >= 1) { const y = Math.random() * TAU; windup(a, mv, f, 3.2, T + .35, V(f.pos.x + Math.sin(y) * 8, 0, f.pos.z + Math.cos(y) * 8)); }
        if (a.phase >= 2) after(T * .8, () => { if (a.woke && !(a.dizzy > 0) && !a.gone) windup(a, mv, P(), 3.2, T); }); }
      if (a.n % 3 === 0) after(T + 1.3, () => { if (a.woke && !(a.dizzy > 0) && a.state !== 'capture' && !a.gone) { a.tired = 3.6; a.cd = Math.max(a.cd, 4.6); } });
    }
  }
  function bossesFar() {
    const p = P().pos;
    for (const s of BOSSES) {
      const a = bossOf[s.id]; if (S().bosses[s.id]) { if (beams[s.id]) { beams[s.id].remove(); delete beams[s.id]; } if (a) { drop(a); delete bossOf[s.id]; } continue; }
      const bd = Math.hypot(s.x - p.x, s.z - p.z); if (bd < 60) { if (beams[s.id]) { beams[s.id].remove(); delete beams[s.id]; } } else if (!beams[s.id] && bd > 75) beams[s.id] = G.fx.beam(V(s.x, surface(s.x, s.z), s.z), TYPES[s.type].color) || { remove() {} };
      const d = bd; if (!a && d < 300) return makeBoss(s); if (a && d > 380) { if (bossFight === a) restBoss(a, .5); drop(a); delete bossOf[s.id]; } }
  }

  // ---------- picture layer: faces, bars, feelings ----------
  let ui = null, W = 1, H = 1, lastFace = '', lastBossImg = ''; const pool = {}, INK = '#2b2350';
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
    let bi = 0, ei = 0; if (on) for (const a of actors) {
      if (a.state === 'capture' || a.ridden) continue; const d = dist(a.pos, P().pos); if (d > 34 + a.radius) continue; const sc = clamp(17 / (d + 5), .55, 1.1) * Math.max(.75, px) * (a.boss ? 1.7 : 1), bar = !a.boss && a.bar > 0 && !(a.dizzy > 0) && a.hp > 0;
      if (bar && bi < 5 && headPos(a, .4)) { const e = el('bar', bi++, `<div style="width:112px;height:20px;border:5px solid ${INK};border-radius:16px;background:#fff;overflow:hidden"><i style="display:block;height:100%;border-radius:9px"></i></div>`, 'z-index:1'); show(e); place(e, t2, sc); const f = a.hp / a.maxHp, i = e.firstChild.firstChild; i.style.width = (f * 100 | 0) + '%'; i.style.background = a.buddy ? '#5ed13f' : f > .5 ? '#ffb02e' : '#ff5a4a'; }
      if (a.emote && a !== t && ei < 8 && headPos(a, .35)) { const e = el('emo', ei++, '', 'z-index:1;white-space:nowrap'); if (e.k !== a.emote) { e.k = a.emote; e.innerHTML = a.emote === 'star' ? `<div style="display:flex">${icon('star', 46).repeat(3)}</div>` : icon(a.emote, 54); } show(e); t2.y += Math.sin(G.time * 3 + a.off) * .012 + (bar ? .1 : .03); if (a.emote === 'star') t2.x += Math.sin(G.time * 5) * .012; place(e, t2, sc * (1 + Math.sin(G.time * 5 + a.off) * .08)); } }
    for (let i = bi; pool['bar' + i]; i++) hide(pool['bar' + i]); for (let i = ei; pool['emo' + i]; i++) hide(pool['emo' + i]);
    // boss: portrait and three big hearts
    const b = bossFight; if (!b || !on || t === b) { if (pool.boss0) hide(pool.boss0); return; }
    const e = el('boss', 0, `<div style="display:flex;align-items:center;gap:6px;background:#fffbe8;border:6px solid ${INK};border-radius:60px;padding:4px 22px 4px 4px;box-shadow:0 6px 0 #2b235066"><img alt="" width="96" height="96" style="border-radius:50%;background:#ffd76a;border:5px solid ${INK}">${heart(0)}${heart(1)}${heart(2)}</div>`, 'left:50%;top:10.5vh;transform-origin:top left');
    show(e); if (lastBossImg !== b.sp.id) { lastBossImg = b.sp.id; e.querySelector('img').src = portrait(b.sp.id); } e.style.transform = `scale(${(Math.max(.62, px) * (b.sinceHit < .15 ? 1.08 : 1)).toFixed(3)}) translateX(-50%)`; const f = b.phase >= 3 ? 0 : b.hp / b.maxHp * 3; e.querySelectorAll('rect').forEach((r, i) => r.setAttribute('y', 4 + (1 - clamp(f - i, 0, 1)) * 40));
  }

  // ---------- main loop ----------
  function update(dt) {
    const p = P(); if (!p?.pos) return; frame++; G.camera.getWorldDirection(camF); camYaw = p.camYaw ?? Math.atan2(camF.x, camF.z); p.napping = G.mode === 'cut';
    if (dist(p.pos, lastP) > 60) { for (let i = actors.length - 1; i >= 0; i--) { const a = actors[i]; if (a.wild && !a.boss && !a.keep && dist(a.pos, p.pos) > 90) drop(a); } fill = 40; if (active && !active.ridden && dist(active.pos, p.pos) > 40) { sidePos(active, 4 + active.radius); active.pos.set(sp2.x, p.pos.y, sp2.z); active.side2 = -1; active.yaw = p.yaw; active.pos.y = restY(active); } } lastP.copy(p.pos);
    for (let i = timers.length - 1; i >= 0; i--) { const t = timers[i]; if ((t.t -= dt) <= 0) { timers.splice(i, 1); t.f(); } }
    fightT = Math.max(0, fightT - dt);
    if (mode()) { if (G.input.pressed('RB')) wantAttack = 1.6; if (G.input.pressed('LB')) swap(1); }
    updAim(dt); if (!B.noSpawn) { const n = wildCount(); if (fill > 0) { fill--; if (n < 13) spawnSome(true); } else if ((spawnT -= dt) < 0) { spawnT = .45; if (n < WILD_MAX) spawnSome(false); } }
    if (frame % 30 === 1) bossesFar();
    updBuddy(dt);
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
    if (!p.ride) for (const id in bossOf) { const b = bossOf[id]; if (b.state === 'capture') continue; const m = b.radius * .85 + .4, dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z, q = Math.hypot(dx, dz); if (q < m && q > .01 && p.pos.y < b.pos.y + b.height * .8) { p.pos.x = b.pos.x + dx / q * m; p.pos.z = b.pos.z + dz / q * m; } }
    updDiscs(dt); feeding(); draw();
    B.inFight = fightT > 0; B.music = bossFight ? 'boss' : fightT > 0 ? 'battle' : null; B.boss = bossFight; B.foe = foe;
  }
  function flash(a, dt) { if (a.flash > 0) { a.flash = Math.max(0, a.flash - dt * 6); creatureFlash(a.model, a.flash); } }
  G.on('nap', () => {
    if (bossFight) { bossFight.fought = true; restBoss(bossFight, 1); } fightT = 0; foe = null; for (const a of actors) if (a.wild && a.state === 'fight') quit(a);
    nap.clear(); for (const u of S().party) { const b = G.buddy(u); if (b) b.hp = statsAt(BY_ID[b.sp], b.lvl).hp; } if (active) { active.hp = active.maxHp; active.leave = 0; active.state = 'follow'; } });

  const spawnFriend = (id, x, z, lvl = 1, o) => addWild(BY_ID[id], lvl, x, z, { mood: 'curious', keep: true, sure: true, friend: 1, state: 'idle', ...o }); // o.spar: a friend to practise a fight with
  const B = { warm() { const d = disc(0, 12, 1, '#ffffff', .01); if (d) { d.end = 1; d.mesh.material.uniforms.o.value = 0; } }, update, actors, active: null, aimTarget: null, getMount, swap, giveXp, xpNeed, inFight: false, music: null, boss: null, foe: null, peace: false, noSpawn: false,
    nearestWild(pos, r = 30, f) { let b = null, bd = r * r; for (const a of actors) if (a.wild && !a.boss && a.state !== 'capture' && (!f || f(a))) { const d = dist2(a.pos, pos); if (d < bd) { bd = d; b = a; } } return b; },
    whistle() { foe = null; wantAttack = 0; if (active && !active.ridden) { active.anim.play('hop'); active.idle = 0; } },
    // tutorial helper: a calm wumble that stays within 5 m of its spot and is always caught by the first orb
    spawnFriend, spawnFriendly: spawnFriend, dismiss: a => a && drop(a), ease, bossActor: id => bossOf[id] || null, napLeft: uid => nap.get(uid) || 0,
    _dbg: { strike, tryCatch, addWild, makeBoss, bossOf, discs, wakeBoss, bringOut, timers } };
  return B;
}
