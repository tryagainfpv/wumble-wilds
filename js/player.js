// The kid: walking, jumping, swimming, riding, flying, camera, hearts. Owner: director
import * as THREE from 'three';
import { makePlayer, makeCreature } from './creatures.js'; import { Rigged } from './anim.js'; import { icon } from './icons.js'; import { BY_ID } from './data.js';
export function initPlayer(G) {
  const model = makePlayer(), anim = new Rigged(model, null); G.scene.add(model);
  const P = { pos: new THREE.Vector3(G.S.pos[0], 0, G.S.pos[1]), vel: new THREE.Vector3(), yaw: 0, hearts: 5, maxHearts: 5, ride: null, onGround: true, model, anim, camYaw: Math.PI, camPitch: .3, aiming: false, swimming: false, gliding: false };
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), camPos = new THREE.Vector3(), look = new THREE.Vector3(), W = G.world, I = G.input, seatQ = new THREE.Quaternion(), seatE = new THREE.Euler(0, 0, 0, 'YXZ');
  let hurtT = 0, healT = 0, stepT = 0, dodgeT = 0, coyote = 0, jumpBuf = 0, napT = 0, dist = 6, lean = 0, biome = '', airT = 0, titleT = 0, squash = 0, idleLook = 0, camFloor = 0, stam = 0;
  const floor = (x, z, y) => Math.max(W.height(x, z, y), G.base?.floorAt?.(x, z, y) ?? -Infinity);
  P.teleport = (x, z) => { dismount(true); const g = W.height(x, z), w = W.water(x, z); P.pos.set(x, Math.max(g, w > g ? w - .7 : g), z); P.vel.set(0, 0, 0); snapCam(); };
  const snapCam = () => { dist = 6; camPos.set(1e9, 0, 0); };
  const fwd = (o, yaw) => o.set(Math.sin(yaw), 0, Math.cos(yaw));

  function mount() {
    const bz = G.battle.boss && G.battle.active; if (bz) { bz.anim.play('cheer'); G.audio.sfx('fail', { vol: .4 }); G.hud.toast(icon('sword', 64), 0); return; }
    const a = G.battle.getMount(); if (!a) { G.hud.toast(icon('ride', 64), 0); G.audio.sfx('fail'); return; }
    P.ride = a; a.ridden = true; a.vel?.set(0, 0, 0); P.vel.set(0, 0, 0); if (Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) > 12 || Math.abs(a.pos.y - P.pos.y) > 6) a.pos.copy(P.pos);
    a.yaw = P.yaw; anim.set('sit'); G.audio.sfx('mount'); G.input.rumble(.4, .4, 120); G.fx.burst(a.pos, { color: '#ffffff', n: 10, kind: 'puff' }); G.emit('mounted', { actor: a });
  }
  function dismount(quiet) {
    const a = P.ride; if (!a) return; P.ride = null; a.ridden = false; model.scale.setScalar(1); a.model.rotation.set(0, a.yaw, 0);
    const side = a.radius + .8; P.pos.set(a.pos.x + Math.cos(a.yaw) * side, a.pos.y + .4, a.pos.z - Math.sin(a.yaw) * side); W.collide(P.pos, .4, 1.5); P.vel.set(0, 3, 0); model.rotation.set(0, P.yaw, 0);
    if (!quiet) { anim.play('hop'); G.audio.sfx('jump'); } G.emit('dismounted', {});
  }
  P.dismount = dismount;
  P.hurt = (n, from) => { if (hurtT > 0 || G.mode !== 'play' || napT > 0) return; hurtT = 1.3; healT = 4; if (P.ride) n *= .5; P.hearts = Math.max(0, P.hearts - n); anim.play('hurt'); G.audio.sfx('hurt'); G.input.rumble(.8, .5, 200); G.fx.shake(.35);
    if (from) { tmp.copy(P.pos).sub(from).setY(0).normalize(); P.vel.addScaledVector(tmp, 7); P.vel.y = Math.max(P.vel.y, 3.5); } if (P.hearts <= 0) P.nap(); };
  // out of hearts: fall asleep, wake up cosy at home with everything still there
  P.nap = () => { if (napT > 0) return; napT = 3.4; dismount(true); G.mode = 'cut'; anim.set('sleep'); G.audio.sfx('nap'); G.say('Nap time!'); G.hud.fade(1, 1.4); G.emit('nap', {}); };

  // ---- shared bits ----
  const wish = new THREE.Vector3();
  function wishDir() { const m = I.move, s = Math.sin(P.camYaw), c = Math.cos(P.camYaw); wish.set(s * m.y - c * m.x, 0, c * m.y + s * m.x); return Math.min(1, wish.length()); }
  function bounds(p) { const r = Math.hypot(p.x, p.z), M = 2960; if (r > M) { p.x *= M / r; p.z *= M / r; } }
  function look2(dt) { const k = P.aiming ? .55 : 1; P.camYaw -= I.look.x * Math.abs(I.look.x) ** .4 * 2.9 * k * dt; P.camPitch = G.clamp(P.camPitch + (G.battle?.boss && idleLook < 0 && !P.aiming ? (.42 - P.camPitch) * .9 * dt : 0) + I.look.y * (G.S.opts.invertY ? -1 : 1) * 1.7 * k * dt, -.75, 1.25); idleLook = Math.abs(I.look.x) + Math.abs(I.look.y) > .02 ? 1.6 : idleLook - dt; }
  function autoCam(yaw, k, dt) { if (!G.build && idleLook < 0 && !P.aiming && Math.hypot(I.move.x, I.move.y) > .3 && I.move.y > -.55) P.camYaw = G.lerpAngle(P.camYaw, yaw, 1 - Math.exp(-dt * k)); }

  function walk(dt) {
    const p = P.pos, v = P.vel, mag = wishDir(), g0 = floor(p.x, p.z, p.y), wy = W.water(p.x, p.z), sw = wy > W.height(p.x, p.z, p.y) + 1.05 && p.y < wy - .55 && g0 < wy - 1; 
    if (sw && !P.swimming) { G.audio.sfx('splash'); G.fx.burst(p, { color: '#dff6ff', n: 16, kind: 'splash' }); } P.swimming = sw;
    const run = mag > .85 ? 8.6 : 7.2, max = (sw ? 5.2 : P.aiming ? 3 : run) * mag, acc = P.onGround || sw ? 13 : 5;
    if (I.pressed('B') && dodgeT < -.45 && !(P.onGround || sw) && !G.build) { dodgeT = 0; G.emit('dodge', { yaw: P.yaw }); } /* in the air only the buddy jumps clear */
    if (I.pressed('B') && dodgeT < -.45 && (P.onGround || sw) && !G.build) { dodgeT = .34; if (mag < .1) fwd(wish, P.yaw); else wish.normalize(); v.x = wish.x * 15; v.z = wish.z * 15; hurtT = Math.max(hurtT, .45); anim.play('hop'); G.audio.sfx('whoosh'); G.fx.burst(p, { color: '#fff', n: 6, kind: 'puff' }); G.emit('dodge', { yaw: Math.atan2(wish.x, wish.z) }); } dodgeT -= dt;
    if (dodgeT <= 0) { const t = 1 - Math.exp(-acc * dt); v.x += (wish.x * (mag ? max / mag : 0) - v.x) * t; v.z += (wish.z * (mag ? max / mag : 0) - v.z) * t; }
    if (P.aiming) P.yaw = G.lerpAngle(P.yaw, P.camYaw, 1 - Math.exp(-14 * dt)); else if (mag > .1) P.yaw = G.lerpAngle(P.yaw, Math.atan2(wish.x, wish.z), 1 - Math.exp(-13 * dt));
    if (!P.aiming) autoCam(P.yaw, .9, dt);
    jumpBuf = I.pressed('A') && G.mode === 'play' ? .15 : jumpBuf - dt; coyote = P.onGround ? .14 : coyote - dt;
    if (jumpBuf > 0 && (coyote > 0 || sw)) { v.y = sw ? 8.5 : 9.4; jumpBuf = coyote = 0; P.onGround = false; airT = .01; anim.play('jump'); G.audio.sfx('jump'); }
    if (sw) { const target = wy - .78; v.y += ((target - p.y) * 9 - v.y * 4) * dt; if (v.y > 4 && p.y > target - .1) { /* leaping out */ } }
    else { v.y -= (v.y > 0 && I.down('A') ? 17 : 27) * dt; P.gliding = !P.onGround && v.y < -4 && I.down('A') && airT > .5; if (P.gliding) v.y = Math.max(v.y, -3.2); v.y = Math.max(v.y, -38); }
    // steep ground: slide gently rather than stick
    const ox = p.x, oz = p.z; p.x += v.x * dt; p.z += v.z * dt; p.y += v.y * dt;
    W.collide(p, .42, 1.5); G.base.collide(p, .42, 1.5); bounds(p);
    let g = floor(p.x, p.z, p.y); const rise = g - floor(ox, oz, p.y), run2 = Math.hypot(p.x - ox, p.z - oz);
    if (P.onGround && run2 > .001 && g === W.height(p.x, p.z, p.y) && rise / run2 > 1.7) { p.x = ox; p.z = oz; g = floor(p.x, p.z, p.y); W.normal(p.x, p.z, tmp); p.x += tmp.x * dt * 3; p.z += tmp.z * dt * 3; }
    const c = W.ceiling(p.x, p.z, p.y); if (p.y + 1.6 > c) { p.y = Math.max(g, c - 1.6); v.y = Math.min(v.y, 0); }
    if (p.y <= g || (P.onGround && v.y <= 0 && p.y - g < .55)) { if (!P.onGround && v.y < -5) { anim.play('land'); G.audio.sfx('land', { vol: Math.min(1, -v.y / 20) }); G.fx.burst(p, { color: '#fff7e0', n: 7, kind: 'puff' }); } p.y = g; v.y = 0; P.onGround = true; airT = 0; P.gliding = false; } else { P.onGround = false; airT += dt; }
    const sp = Math.hypot(v.x, v.z); anim.set(sw ? 'swim' : P.aiming ? 'aim' : P.gliding ? 'glide' : !P.onGround ? (airT > .12 ? 'fly' : anim.state) : sp > 5.5 ? 'run' : sp > .5 ? 'walk' : 'idle'); P.speed = sp;
    if (P.onGround && sp > 1 && (stepT -= dt * sp) < 0) { stepT = 2.3; G.audio.sfx('step', { vol: .35 }); if (sp > 6) G.fx.burst(p, { color: '#fff4d6', n: 1, kind: 'puff' }); }
    model.position.copy(p); model.rotation.y = P.yaw; anim.update(dt, Math.min(1, sp / 8.6));
    if (I.pressed('Y')) mount();
  }

  function rideMove(dt) {
    const a = P.ride, sp = a.sp, p = a.pos, v = a.vel, mag = wishDir(), h = W.height(p.x, p.z, p.y), wy = W.water(p.x, p.z), kind = sp.ride, big = sp.size;
    if (I.pressed('Y') || !a.model.parent) { dismount(); return; }
    const inWater = wy > h + .4 && p.y < wy + .3, flying = kind === 'fly' && !P.onGround;
    const max = (kind === 'fly' ? (flying ? 24 + big * 1.1 : 11) : kind === 'swim' ? (inWater ? 21 : 7) : 15.5 + big * .7) * (inWater && kind === 'ground' ? .5 : 1);
    if (I.pressed('B') && dodgeT < -.45 && !G.build) { dodgeT = .34; hurtT = Math.max(hurtT, .45); if (P.onGround || inWater) { const y = mag > .1 ? Math.atan2(wish.x, wish.z) : a.yaw; a.yaw = y; v.x = Math.sin(y) * 25; v.z = Math.cos(y) * 25; a.anim.play('hop'); G.audio.sfx('whoosh'); } G.emit('dodge', { yaw: a.yaw }); } dodgeT -= dt;
    const cur = Math.hypot(v.x, v.z), want = mag * max; let s = cur + (want - cur) * (1 - Math.exp(-(want > cur ? 2.2 : 3.4) * dt)), turn = 0;
    if (mag > .1) { const ty = Math.atan2(wish.x, wish.z), y0 = a.yaw; a.yaw = G.lerpAngle(a.yaw, ty, 1 - Math.exp(-(flying ? 2.6 : 4.4) * dt)); turn = (a.yaw - y0) / Math.max(dt, .001); }
    lean += (G.clamp(-turn * .16, -.45, .45) * Math.min(1, s / 10) - lean) * (1 - Math.exp(-6 * dt)); v.x = Math.sin(a.yaw) * s; v.z = Math.cos(a.yaw) * s; autoCam(a.yaw, flying ? 1.5 : 1.2, dt);
    if (kind === 'fly') {
      if (P.onGround && I.pressed('A')) { v.y = 9; P.onGround = false; a.anim.play('jump'); G.audio.sfx('whoosh'); }
      else if (!P.onGround) { const up = I.down('A') ? 13 : I.down('B') ? -15 : Math.sin(G.time * 2) * .35; v.y += (up - v.y) * (1 - Math.exp(-3 * dt)); }
    } else {
      if (I.pressed('A') && (P.onGround || inWater)) { v.y = inWater ? 9 : 12.5; P.onGround = false; a.anim.play('jump'); G.audio.sfx('jump', { pitch: .7 }); }
      if (inWater) { const t = wy - (kind === 'swim' ? a.height * .3 : a.height * .45); v.y += ((t - p.y) * 9 - v.y * 4) * dt; } else v.y -= 25 * dt;
    }
    const ox = p.x, oz = p.z; p.x += v.x * dt; p.y += v.y * dt; p.z += v.z * dt; const r = Math.min(a.radius, 2); W.collide(p, r, Math.min(a.height, 3)); G.base.collide(p, Math.min(r, .8), 2); bounds(p);
    let g = floor(p.x, p.z, p.y); const w2 = W.water(p.x, p.z); if (kind === 'fly' && w2 > g) g = w2;
    const run = Math.hypot(p.x - ox, p.z - oz); if (kind !== 'fly' && P.onGround && run > .001 && (g - floor(ox, oz, p.y)) / run > 2.3) { p.x = ox; p.z = oz; g = floor(ox, oz, p.y); v.x *= .5; v.z *= .5; }
    const c = W.ceiling(p.x, p.z, p.y), hh = a.height + .6; if (p.y + hh > c && c > g) { p.y = Math.max(g, c - hh); v.y = Math.min(0, v.y); } if (p.y > 900) p.y = 900;
    if (p.y <= g || (P.onGround && v.y <= 0 && p.y - g < .8)) { if (!P.onGround && v.y < -6) { a.anim.play('land'); G.audio.sfx('land', { pitch: .7 }); G.fx.burst(p, { color: '#fff7e0', n: 10, kind: 'puff' }); if (big > 4) G.fx.shake(.25); } p.y = g; v.y = 0; P.onGround = true; } else P.onGround = false;
    P.swimming = inWater; P.speed = s; const f = Math.min(1, s / max);
    a.anim.set(kind === 'fly' && !P.onGround ? (v.y < 2 && s > 14 ? 'glide' : 'fly') : inWater ? 'swim' : s > 6 ? 'run' : s > .6 ? 'walk' : 'idle');
    if (P.onGround && s > 7 && (stepT -= dt * s) < 0) { stepT = 4 + big; G.audio.sfx('step', { vol: .6, pitch: 1 / (1 + big * .15) }); G.fx.burst(p, { color: '#fff4d6', n: 2, kind: 'puff' }); } if (inWater && s > 6 && (stepT -= dt * s) < 0) { stepT = 5; G.fx.burst(p, { color: '#eafaff', n: 4, kind: 'splash' }); }
    a.model.position.copy(p); W.normal(p.x, p.z, tmp); let pitch = 0; if (P.onGround) pitch = -Math.asin(G.clamp(tmp.x * Math.sin(a.yaw) + tmp.z * Math.cos(a.yaw), -.6, .6)) * -.8; else if (kind === 'fly') pitch = G.clamp(-v.y * .025, -.4, .4);
    a.pitch = (a.pitch || 0) + (pitch - (a.pitch || 0)) * (1 - Math.exp(-7 * dt)); a.model.rotation.set(a.pitch, a.yaw, lean, 'YXZ'); a.anim.update(dt, f);
    // sit the kid on the seat, following the creature's body
    a.model.updateMatrixWorld(true); const seat = a.model.userData.seat || tmp2.set(0, a.height, 0); if (a.anim.seat) a.anim.seat(tmp); else tmp.copy(seat); a.model.localToWorld(tmp);
    P.pos.copy(tmp); P.yaw = a.yaw; const ks = sp.size > 4 ? 1.5 : 1; model.scale.setScalar(ks); /* a bit bigger on giants, so the child can find himself */ model.position.set(tmp.x, tmp.y - .62 * ks, tmp.z); model.rotation.set(a.pitch * .6, a.yaw, lean * .8, 'YXZ'); anim.set(P.aiming ? 'aim' : 'sit'); anim.update(dt, f);
  }

  // step the camera aside after a throw so the wobbling orb is not hidden behind the child
  let catchT = 0, bossUp = 0; G.on('threw', d => { if (d?.target) catchT = 4; });
  function camera(dt) {
    const a = P.ride, big = a ? a.sp.size : 1.5, fl = a && a.sp.ride === 'fly' && !P.onGround, cave = W.inCave(P.pos.x, P.pos.z, P.pos.y);
    let want = P.aiming ? (a ? 4 + big * 1.2 : 4.1) : G.camDist || (a ? 6 + big * (big > 4 ? 1.35 : 1.9) + (fl ? 2 : 0) : G.battle?.boss ? 12.5 + G.battle.boss.height * .25 : G.battle?.inFight ? 7.8 : 6.6 + Math.min(3, Math.max(0, (G.battle?.active?.height || 0) - 2) * .7)); if (cave) want = Math.min(want, 9); dist += (want - dist) * (1 - Math.exp(-5 * dt));
    bossUp += ((G.battle?.boss && !P.aiming ? 2.2 : 0) - bossUp) * (1 - Math.exp(-2.5 * dt)); /* a boss fight: look higher, so its head stays clear of the hearts */
    const hy = (a ? 1.2 + (big > 4 ? big * .25 : 0) : 1.35) + bossUp, side = P.aiming ? .9 : ((catchT -= dt) > 0 || G.battle?.inFight) && !a ? 1.3 : 0, y = P.camYaw, pi = P.camPitch, cp = Math.cos(pi), sp = Math.sin(pi);
    const bf = G.build ? 2 : 0, fx = P.pos.x - Math.cos(y) * side + (Math.sin(P.yaw) - Math.sin(y) * 1.2) * bf, fz = P.pos.z + Math.sin(y) * side + (Math.cos(P.yaw) - Math.cos(y) * 1.2) * bf /* building: keep the ghost piece clear of the picture strip */, fy = P.pos.y + hy; if (Math.hypot(look.x - fx, look.z - fz) > 30 || camPos.x > 1e8) look.set(fx, fy, fz); const k = 1 - Math.exp(-(a ? 16 : 18) * dt); look.x += (fx - look.x) * (a ? 1 : k); look.z += (fz - look.z) * (a ? 1 : k); look.y += (fy - look.y) * (1 - Math.exp(-(P.onGround ? 9 : 14) * dt)); if (Math.abs(look.y - fy) > 3) look.y = fy + Math.sign(look.y - fy) * 3;
    // pull in when ground or roof is in the way
    let d = dist; for (let i = 1; i <= 7; i++) { const t = dist * i / 7, x = look.x - Math.sin(y) * cp * t, z = look.z - Math.cos(y) * cp * t, yy = look.y + sp * t; if (yy < W.height(x, z, look.y) + .3 && sp > -.2 || yy > W.ceiling(x, z, look.y) - .4) { d = Math.max(1.6, dist * (i - 1) / 7); break; } }
    tmp.set(look.x - Math.sin(y) * cp * d, look.y + sp * d, look.z - Math.cos(y) * cp * d); const ground = Math.max(W.height(tmp.x, tmp.z, look.y), W.water(tmp.x, tmp.z)) + .45; if (tmp.y < ground) tmp.y = ground; const roof = W.ceiling(tmp.x, tmp.z, look.y) - .4; if (tmp.y > roof && roof > ground) tmp.y = roof;
    if (camPos.x > 1e8) camPos.copy(tmp); else { const kk = 1 - Math.exp(-22 * dt); camPos.x = tmp.x; camPos.z = tmp.z; camPos.y = Math.max(camPos.y + (tmp.y - camPos.y) * kk, ground - .15); }
    G.camera.position.copy(camPos); tmp.copy(look); if (d < 2.6) tmp.y += .3; G.camera.lookAt(tmp); const fov = 62 + (a ? Math.min(12, P.speed * .4) : 0) - (P.aiming ? 8 : 0); if (Math.abs(G.camera.fov - fov) > .05) { G.camera.fov += (fov - G.camera.fov) * (1 - Math.exp(-5 * dt)); G.camera.updateProjectionMatrix(); }
    model.visible = d > 1.3;
  }

  P.update = dt => {
    hurtT -= dt; if ((healT -= dt) < 0 && P.hearts < P.maxHearts) { healT = 2.5; P.hearts = Math.min(P.maxHearts, P.hearts + 1); }
    if (napT > 0) { const was = napT; napT -= dt; if (was > 1.7 && napT <= 1.7) { P.teleport(0, 12); P.hearts = P.maxHearts; anim.set('idle'); G.hud.fade(0, 1.2); G.audio.sfx('door'); } if (napT <= 0) { G.mode = 'play'; anim.play('cheer'); } anim.update(dt, 0); model.position.copy(P.pos); camera(dt); return; }
    if (G.mode === 'menu') { anim.update(dt, 0); camera(dt); return; }
    if (G.mode === 'cut') { if (P.ride) { P.ride.anim.set('idle'); P.ride.anim.update(dt, 0); } anim.update(dt, 0); camera(dt); return; }
    P.aiming = G.mode === 'play' && I.down('RT'); look2(dt); if (P.ride) rideMove(dt); else walk(dt); camera(dt);
    const bl = hurtT > 0 && hurtT < 1.25 && dodgeT < 0 && Math.sin(hurtT * 40) > .3; if (bl) model.visible = false;
    if ((stam -= dt) < 0) { stam = .5; const b = W.biome(P.pos.x, P.pos.z); if (b !== biome) { biome = P.biome = b; G.emit('biome', { biome: b }); } }
  };
  // title: slow fly-around of home with the kid waving
  P.title = dt => { titleT += dt; const h = W.height(0, 12); P.pos.set(0, h, 12); model.position.copy(P.pos); model.rotation.y = 0; anim.set('idle'); if (titleT % 6 < dt) anim.play('cheer'); anim.update(dt, 0); const t = Math.sin(titleT * .12) * .5; G.camera.position.set(Math.sin(t) * 9 - .6, h + 2.3, 12 + Math.cos(t) * 8.5); G.camera.position.y = Math.max(G.camera.position.y, W.height(G.camera.position.x, G.camera.position.z) + .8); G.camera.lookAt(-.9, h + 2, 12); P.castUpdate(dt); snapCam(); };
  // friends standing with the kid on the title
  const cast = []; for (const [id, x, z, sc] of [['b_mossback', 5.5, -7, 1], ['sproutle', 1.5, .3, 1], ['bizzle', -1.3, .5, 1], ['toastle', 2.7, 1.1, 1], ['splashy', -2.3, -.5, 1], ['flutterfae', .8, -1.6, 1], ['galloper', 3.4, -1.8, 1], ['drakelet', 4.3, .1, 1]]) { try { const m = makeCreature(id), a = new Rigged(m, BY_ID[id]); G.scene.add(m); cast.push({ m, a, x, z, t: Math.random() * 5 }); a.set('idle'); } catch (e) { console.error(e); } }
  P.castUpdate = dt => { for (const c of cast) { const x = c.x, z = 12 + c.z; c.m.position.set(x, W.height(x, z), z); c.m.rotation.y = -.12 * x * .6; if ((c.t -= dt) < 0) { c.t = 3 + Math.random() * 5; c.a.play(Math.random() < .5 ? 'cheer' : 'hop'); } c.a.update(dt, 0); } };
  P.endTitle = () => { for (const c of cast) G.scene.remove(c.m); cast.length = 0; };
  P.begin = () => { P.teleport(G.S.pos[0], G.S.pos[1]); P.camYaw = P.yaw = Math.PI; P.camPitch = .3; };
  return P;
}
