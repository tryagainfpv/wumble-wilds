// Home: building, stations, workers, chest, hand gathering, treats, beds, toys. Owner: logic
import * as THREE from 'three';
import { PIECES, JOBS, RES, BY_ID, SPECIES, statsAt } from './data.js';
import { makeRes, makeChest, ghostTint } from './props.js';
import { makePiece, piecesFor, ROOM, MAXROOM } from './rooms.js';
import { makeCreature } from './creatures.js'; import { Rigged } from './anim.js';
import { icon, portrait, pieceIcon } from './icons.js';

export const DEF = Object.fromEntries(PIECES.map(p => [p.id, p]));
const CELL = 4, STOREY = 3, RANGE = 84, MAXL = 14, CHEST = { x: -4, z: 0 };
const TABS = [['work', 'hammer'], ['house', 'home'], ['castle', 'c_tower'], ['fun', 'slide'], ['trophy', 'crown']];
const CAP = { fence: 1, c_top: 1 }, DOOR = { door: 1, c_gate: 1 }, WIN = { window: 1, c_window: 1 };
const grp = pid => { const d = DEF[pid]; return pid === 'stairs' ? 'stairs' : d.kind === 'floor' || d.kind === 'edge' || d.kind === 'roof' ? d.kind : 'item'; };
const SX = [0, 1, 0, -1], SZ = [1, 0, -1, 0]; // side r points this way
const K = (x, z) => (Math.round(x / 2) + 512) * 1024 + Math.round(z / 2) + 512;
const snap = v => Math.round(v / CELL) * CELL || 0;

// ---- the building grid: pure data, no drawing, so it can be tested in Node ----
export class Grid {
  constructor(pieces) { this.pieces = pieces; this.map = new Map(); for (const p of pieces) this.put(p); }
  put(p) { const k = K(p.x, p.z), a = this.map.get(k); if (a) a.push(p); else this.map.set(k, [p]); }
  at(x, z) { return this.map.get(K(x, z)) || []; }
  find(x, z, g, y) { for (const p of this.at(x, z)) if (p.y === y && grp(p.pid) === g) return p; return null; }
  add(p) { this.pieces.push(p); this.put(p); }
  del(p) { let i = this.pieces.indexOf(p); if (i >= 0) this.pieces.splice(i, 1); const a = this.at(p.x, p.z); i = a.indexOf(p); if (i >= 0) a.splice(i, 1); }
  // highest storey reached by real walls round a cell, -1 = none
  walls(x, z) { let m = -1; for (let s = 0; s < 4; s++) for (const p of this.at(x + SX[s] * 2, z + SZ[s] * 2)) if (!CAP[p.pid] && p.y > m) m = p.y; return Math.max(m, this.tower(x, z)); }
  tower(x, z) { let m = -1; for (const p of this.at(x, z)) if (p.pid === 'c_tower' && p.y > m) m = p.y; return m; }
  topFloor(x, z) { let m = -1; for (const p of this.at(x, z)) if (grp(p.pid) === 'floor' && p.y > m) m = p.y; return m; }
  // where would this piece go? {x,z,y,r,ok,why,drop:[pieces it replaces]}
  plan(pid, cx, cz, r) {
    const g = grp(pid), out = { pid, x: cx, z: cz, y: 0, r, ok: false, why: '', drop: [] }, F = L => this.find(cx, cz, 'floor', L);
    const good = (y, ...drop) => { out.y = y; out.ok = y <= MAXL; out.why = out.ok ? '' : 'high'; out.drop = drop.filter(Boolean); return out; }, bad = (why, y = 0) => { out.why = why; out.y = y; return out; };
    if (g === 'edge') {
      const x = out.x = cx + SX[r] * 2, z = out.z = cz + SZ[r] * 2, nx = cx + SX[r] * 4, nz = cz + SZ[r] * 4, stack = this.at(x, z).slice().sort((a, b) => a.y - b.y), top = stack[stack.length - 1];
      const floorBy = L => L === 0 || this.find(cx, cz, 'floor', L) || this.find(nx, nz, 'floor', L);
      if (DOOR[pid] || WIN[pid]) for (let L = 0; L <= MAXL; L++) { const p = stack.find(q => q.y === L);
        if (!p) { if (DOOR[pid] && !floorBy(L)) return bad('same', Math.max(0, L - 1)); return good(L); }
        if (p.pid === pid || DOOR[p.pid] || (DOOR[pid] && !floorBy(L))) continue; return good(L, p); }
      if (!top) return good(0);
      if (CAP[top.pid]) return top.pid === pid ? bad('same', top.y) : good(top.y, top);
      return good(top.y + 1);
    }
    if (g === 'floor') { for (let L = 0; L <= MAXL; L++) { const old = F(L); if (old) { if (old.pid !== pid && !F(L + 1) && this.walls(cx, cz) < L) return good(L, old); continue; } if (L && this.find(cx, cz, 'stairs', L - 1)) continue;
        if (!L) { if (this.at(cx, cz).some(p => DEF[p.pid].job)) return bad('busy'); return good(0); }
        let sup = this.walls(cx, cz) >= L - 1; for (let s = 0; s < 4 && !sup; s++) sup = !!this.find(cx + SX[s] * 4, cz + SZ[s] * 4, 'floor', L); if (!sup) return bad('same', L - 1);
        return good(L, ...this.at(cx, cz).filter(p => grp(p.pid) === 'roof' && p.y <= L)); } return bad('high', MAXL); }
    if (g === 'roof') { let L = this.walls(cx, cz) + 1; const old = this.at(cx, cz).find(p => grp(p.pid) === 'roof'); if (!L) { L = Math.max(0, this.topFloor(cx, cz)); for (let s = 0; s < 4; s++) for (const p of this.at(cx + SX[s] * 4, cz + SZ[s] * 4)) if (grp(p.pid) === 'roof') L = Math.max(L, p.y); }
      if (old && old.pid === pid && old.y === L) return bad('same', L); return good(L, old); }
    if (g === 'stairs') { for (let L = 0; L <= MAXL; L++) { if (this.find(cx, cz, 'stairs', L)) continue; if (this.find(cx, cz, 'item', L)) return bad('busy', L); if (L && !F(L) && !this.find(cx, cz, 'stairs', L - 1)) return bad('same', L - 1); return good(L, F(L + 1), ...(this.at(cx, cz).filter(p => grp(p.pid) === 'roof' && p.y === L + 1 && 0))); } return bad('high', MAXL); }
    // things that stand on a floor: highest free floor first, ground last
    const free = L => !this.find(cx, cz, 'item', L) && !this.find(cx, cz, 'stairs', L) && !(L && this.find(cx, cz, 'stairs', L - 1));
    if (pid === 'c_tower') { const T = this.tower(cx, cz); if (T >= 0) return good(T + 1); }
    if (!DEF[pid].job) for (let L = this.topFloor(cx, cz); L > 0; L--) if (F(L) && free(L)) return good(L);
    if (!free(0)) return bad('busy'); return good(0);
  }
  // after a wall went up from cell (cx,cz), its roof hops up on top
  lift(cx, cz) { const moved = [], w = this.walls(cx, cz) + 1; const roof = (x, z) => this.at(x, z).find(p => grp(p.pid) === 'roof'); const r0 = roof(cx, cz); if (!r0 || r0.y >= w) return moved;
    const old = r0.y, q = [[cx, cz]], seen = new Set(); while (q.length) { const [x, z] = q.pop(), k = K(x, z); if (seen.has(k)) continue; seen.add(k); const r = roof(x, z); if (!r || r.y !== old || (r !== r0 && this.walls(x, z) >= 0)) continue; r.y = w; moved.push(r); for (let s = 0; s < 4; s++) q.push([x + SX[s] * 4, z + SZ[s] * 4]); } return moved; }
  // what X would take away, top one first
  pick(pid, cx, cz, r) { const top = a => a.reduce((m, p) => !m || p.y > m.y || (p.y === m.y && grp(m.pid) === 'floor') ? p : m, null), cell = () => top(this.at(cx, cz)), edge = s => top(this.at(cx + SX[s] * 2, cz + SZ[s] * 2)), g = grp(pid);
    return g === 'edge' ? edge(r) || cell() || edge((r + 1) % 4) || edge((r + 3) % 4) || edge((r + 2) % 4) : cell() || edge(r) || edge((r + 1) % 4) || edge((r + 3) % 4) || edge((r + 2) % 4); }
}

const CSS = `.bs{position:absolute;left:0;right:0;bottom:2.2vh;display:flex;flex-direction:column;align-items:center;gap:3.4vh;transition:transform .25s}
.bs .btabs,.bs .row{display:flex;gap:.7vw;align-items:center}.bs .tab{width:7vh;height:7vh;border-radius:2vh;background:#fff;border:.5vh solid #2b2350;display:grid;place-items:center;opacity:.75}.bs .tab.on{background:#ffcf33;transform:scale(1.25);opacity:1;margin:0 .6vw}.bs .tab svg,.bs .tab img{width:5.6vh;height:5.6vh}
.bs .tile{position:relative;width:15vh;height:18.4vh;border-radius:3.2vh;background:#fff;border:.6vh solid #2b2350;display:flex;flex-direction:column;align-items:center;justify-content:space-between;padding:.4vh;box-sizing:border-box}.bs .tile img{width:11.6vh;height:11.6vh;object-fit:contain}.bs .tile.on{background:#ffe88a;transform:translateY(-1.2vh) scale(1.14);z-index:2;margin:0 1vw}.bs .tile.no img{opacity:.5}
.bs .cost{display:flex;gap:.5vh;font-weight:900;font-size:3vh;line-height:3.4vh;align-items:center}.bs .cost:has(span+span){font-size:2.5vh;gap:.2vh;letter-spacing:-.05vh}.bs .cost:has(span+span) svg{width:2.8vh;height:2.8vh}.bs .cost span{display:flex;align-items:center}.bs .cost svg{width:3.6vh;height:3.6vh}.bs .cost .low{color:#e23b3b}.bs .shake{animation:bsh .35s}@keyframes bsh{25%{transform:translate(-1vh,-1.2vh) scale(1.14)}75%{transform:translate(1vh,-1.2vh) scale(1.14)}}
.bs .btabs>svg{width:6vh;height:6vh}.bs .keys{display:flex;gap:1vh;margin-left:2.4vw}.bs .keys span{display:flex;align-items:center;gap:.3vh;background:#fffaf0;border:.45vh solid #2b2350;border-radius:3vh;padding:.3vh .9vh}.bs .keys svg{width:5vh;height:5vh}.bs .more{font-size:4vh;color:#fff;-webkit-text-stroke:.3vh #2b2350;width:2vh}
.pk{position:absolute;inset:0;display:grid;place-items:center;background:#2b235066}.pk .box{background:#fff8e6;border:.8vh solid #2b2350;border-radius:4.5vh;padding:2.2vh 2.6vh;display:flex;flex-direction:column;align-items:center;gap:1.8vh;animation:pkin .25s}@keyframes pkin{from{transform:scale(.6)}60%{transform:scale(1.05)}}
.pk .top{display:flex;gap:1.6vh;align-items:center}.pk .top>svg,.pk .top>img{width:8vh;height:8vh}.pk .pslot{width:10vh;height:10vh;border-radius:50%;border:.6vh dashed #2b2350;background:#fff;display:grid;place-items:center;overflow:hidden}.pk .pslot.f{border-style:solid;background:#c9f5b0}.pk .pslot img{width:9vh;height:9vh;object-fit:contain}
.pk .pgrid{display:grid;grid-template-columns:repeat(auto-fit,15vh);width:81vh;justify-content:center;gap:1.2vh}.pk .c{position:relative;height:17.5vh;border-radius:3vh;border:.6vh solid #2b2350;background:#fff;display:flex;flex-direction:column;align-items:center}.pk .c img{width:11.5vh;height:11.5vh;object-fit:contain}.pk .c.on{background:#ffe88a;transform:scale(1.1);z-index:2}.pk .c.in{background:#b9f09a}.pk .c.in.on{background:#d9f56b}.pk .st{display:flex;height:3.6vh}.pk .st svg{width:3.6vh;height:3.6vh}.pk .bd{position:absolute;right:-.8vh;top:-.8vh;background:#fff;border:.4vh solid #2b2350;border-radius:50%;width:4.6vh;height:4.6vh;display:grid;place-items:center}.pk .bd svg{width:3.6vh;height:3.6vh}
.pk .rt{transform:rotate(90deg)}.pk .rt svg{width:5vh;height:5vh}.pk .btns{display:flex;gap:3vh}.pk .btns span{display:flex;align-items:center;gap:.6vh}.pk .btns svg{width:5.6vh;height:5.6vh}.pk .lv{position:absolute;left:-.8vh;top:-.8vh;background:#7b62ff;color:#fff;border:.4vh solid #2b2350;border-radius:2vh;font-weight:900;font-size:2.5vh;padding:0 .9vh}.pk .n{font-weight:900;font-size:5vh}`;

export function initBase(G) {
  const W = G.world, I = G.input, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), tmp = V(), tmp2 = V(), M4 = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = V(0, 1, 0), SC = V(1, 1, 1), H = W.height(0, 0);
  const root = new THREE.Group(); root.name = 'base'; G.scene.add(root); document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
  const uiB = G.hud.layer('build'), uiP = G.hud.layer('picker'); let S = null, grid = null, stationsC = [], rt = new Map(), playT = 0;
  const sfx = (n, o) => G.audio.sfx(n, o), pop = (p, t, c) => G.fx.pop(p, t, c), wy = p => H + p.y * STOREY;

  // ---- chest ----
  const chest = makeChest(); chest.position.set(CHEST.x, H, CHEST.z); root.add(chest); shade(chest); let chestHop = 0; const chestPos = V(CHEST.x, H, CHEST.z);
  function shade(o) { o.traverse(m => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } }); return o; }

  // ---- drawing pieces: one instanced batch per kind of piece, real models for things that move ----
  const batches = new Map(), solo = new Map(), HF = new Map();
  // weld points into little cubes: far fewer triangles, same colours and light
  function simplify(parts, size) { const ids = new Map(), sum = [], tri = [], seen = new Set(), v = V(), nm = new THREE.Matrix3();
    for (const q of parts) { const g = q.geo, A = g.attributes, ix = g.index?.array, n = ix ? ix.length : A.position.count; nm.getNormalMatrix(q.mx); const id = new Int32Array(A.position.count); for (let i = 0; i < id.length; i++) { v.fromBufferAttribute(A.position, i).applyMatrix4(q.mx); const k = (Math.round(v.x / size) + 500) * 1e6 + (Math.round(v.y / size) + 500) * 1e3 + Math.round(v.z / size) + 500; let c = ids.get(k); if (c === undefined) { ids.set(k, c = sum.length); sum.push([0, 0, 0, 0]); } const s = sum[c]; s[0] += v.x; s[1] += v.y; s[2] += v.z; s[3]++; id[i] = c; }
      for (let i = 0; i < n; i += 3) { const a = ix ? ix[i] : i, b = ix ? ix[i + 1] : i + 1, c = ix ? ix[i + 2] : i + 2, x = id[a], y = id[b], z = id[c]; if (x === y || y === z || x === z) continue; const lo = Math.min(x, y, z), hi = Math.max(x, y, z), k = (lo * 1e5 + x + y + z - lo - hi) * 1e5 + hi; if (seen.has(k)) continue; seen.add(k); tri.push([A, nm.clone(), a, x], [A, null, b, y], [A, null, c, z]); tri[tri.length - 2][1] = tri[tri.length - 1][1] = tri[tri.length - 3][1]; } }
    const n = tri.length, o = { n, position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3), glow: new Float32Array(n) }; tri.forEach(([A, N, i, c], k) => { const s = sum[c]; o.position.set([s[0] / s[3], s[1] / s[3], s[2] / s[3]], k * 3); v.fromBufferAttribute(A.normal, i).applyMatrix3(N).normalize(); o.normal.set([v.x, v.y, v.z], k * 3); o.color.set([A.color.getX(i), A.color.getY(i), A.color.getZ(i)], k * 3); o.glow[k] = A.glow ? A.glow.getX(i) : 0; }); return o; }
  const SIZE = { position: 3, normal: 3, color: 3, glow: 1 }, toGeo = o => { const g = new THREE.BufferGeometry(); for (const k in SIZE) g.setAttribute(k, new THREE.BufferAttribute(o[k], SIZE[k])); return g; };
  function proto(pid) { let b = batches.get(pid); if (b) return b; const g = makePiece(pid); g.updateMatrixWorld(true); let parts = [], tris = 0; g.traverse(m => { if (m.isMesh && !m.isInstancedMesh) { parts.push({ geo: m.geometry, mat: m.material, mx: m.matrixWorld.clone(), im: null }); tris += (m.geometry.index?.count || m.geometry.attributes.position.count) / 3; } });
    const lo = simplify(parts, WIN[pid] || pid === 'door' ? .13 : .2), moving = !!(DEF[pid].job || g.userData.moving); if (!moving && tris > 1200) parts = [{ geo: toGeo(simplify(parts, .06)), mat: parts[0].mat, mx: new THREE.Matrix4(), im: null }];
    b = { pid, parts, lo, cap: 0, list: [], moving, spots: g.userData.spots || [V(-1.5, 0, 2), V(1.5, 0, 2)] }; batches.set(pid, b); return b; }
  // far away, and for shadows, each 16 m patch of base is one light merged mesh; close up you get the real pieces
  const chunks = new Map(), CH = 16, ckey = p => Math.floor((p.x + 2) / CH) + ',' + Math.floor((p.z + 2) / CH); let nearT = 0;
  function chunkOf(p) { const k = ckey(p); let c = chunks.get(k); if (!c) { const [a, b] = k.split(',').map(Number); chunks.set(k, c = { x: a * CH + 6, z: b * CH + 6, near: true, dirty: true, mesh: null }); } return c; }
  const touch = p => { chunkOf(p).dirty = true; };
  function buildChunk(c) { c.dirty = false; const list = S.pieces.filter(p => chunkOf(p) === c && !(run(p).want > 0)); let n = 0; for (const p of list) n += proto(p.pid).lo.n; if (c.mesh) { root.remove(c.mesh); c.mesh.geometry.dispose(); c.mesh = null; } if (!n) return; const o = { position: new Float32Array(n * 3), normal: new Float32Array(n * 3), color: new Float32Array(n * 3), glow: new Float32Array(n) }; let at = 0;
    for (const p of list) { const l = proto(p.pid).lo, r = p.r & 3, C = [1, 0, -1, 0][r], N = [0, 1, 0, -1][r], y = wy(p); for (let i = 0; i < l.n; i++) { const a = i * 3, b = (at + i) * 3, x = l.position[a], z = l.position[a + 2], u = l.normal[a], w = l.normal[a + 2]; o.position[b] = p.x + x * C + z * N; o.position[b + 1] = y + l.position[a + 1]; o.position[b + 2] = p.z - x * N + z * C; o.normal[b] = u * C + w * N; o.normal[b + 1] = l.normal[a + 1]; o.normal[b + 2] = -u * N + w * C; } o.color.set(l.color, at * 3); o.glow.set(l.glow, at); at += l.n; }
    const g = toGeo(o), m = c.mesh = new THREE.Mesh(g, proto(list[0].pid).parts[0].mat), main = () => g.setDrawRange(0, c.near ? 0 : Infinity); m.castShadow = m.receiveShadow = true; m.matrixAutoUpdate = false; m.onBeforeShadow = () => g.setDrawRange(0, Infinity); m.onAfterShadow = main; main(); c.main = main; root.add(m); }
  function chunkUpdate(dt) { if ((nearT -= dt) < 0) { nearT = .25; const c = G.camera.position; let d = null, sum = 0; const L = [...chunks.values()]; for (const k of L) { k.n = 0; k.q = Math.hypot(c.x - k.x, c.z - k.z); } for (const p of S.pieces) chunkOf(p).n++; L.sort((a, b) => a.q - b.q); for (const k of L) { sum += k.n; const n = k.q < (k.near ? 29 : 24) && (sum < (k.near ? 260 : 220) || k === L[0]); if (n !== k.near) { k.near = n; k.main?.(); for (const p of S.pieces) if (chunkOf(p) === k) (d ||= new Set()).add(p.pid); } } if (d) for (const pid of d) redraw(pid); } let n = 0; for (const c of chunks.values()) if (c.dirty && n++ < 2) buildChunk(c); }
  // heights of the real model on a small grid, so walking on it matches what you see
  const HN = 15; function heights(pid) { let h = HF.get(pid); if (h) return h; h = new Float32Array(HN * HN).fill(-1e9); const g = makePiece(pid), a = V(), b = V(), c = V(), st = 3.92 / (HN - 1); g.updateMatrixWorld(true); let max = 0;
    g.traverse(m => { if (!m.isMesh || m.isInstancedMesh) return; const q = m.geometry.attributes.position, ix = m.geometry.index, n = ix ? ix.count : q.count, two = m.material.side === THREE.DoubleSide, at = (o, k) => o.fromBufferAttribute(q, ix ? ix.getX(k) : k).applyMatrix4(m.matrixWorld);
      for (let k = 0; k + 2 < n; k += 3) { at(a, k); at(b, k + 1); at(c, k + 2); const ar = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z); if (two ? Math.abs(ar) < 1e-9 : ar < 1e-9) continue; // drop each up-facing triangle onto the grid, keep the highest
        const I = v => v / st + (HN - 1) / 2, i0 = Math.max(0, Math.ceil(I(Math.min(a.x, b.x, c.x)) - 1e-4)), i1 = Math.min(HN - 1, Math.floor(I(Math.max(a.x, b.x, c.x)) + 1e-4)), j0 = Math.max(0, Math.ceil(I(Math.min(a.z, b.z, c.z)) - 1e-4)), j1 = Math.min(HN - 1, Math.floor(I(Math.max(a.z, b.z, c.z)) + 1e-4));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = (i - (HN - 1) / 2) * st, z = (j - (HN - 1) / 2) * st, u = ((z - a.z) * (c.x - a.x) - (x - a.x) * (c.z - a.z)) / ar, v = ((b.z - a.z) * (x - a.x) - (b.x - a.x) * (z - a.z)) / ar; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue; const y = a.y + (b.y - a.y) * u + (c.y - a.y) * v, o = j * HN + i; if (y > h[o]) h[o] = y; } } });
    for (let i = 0; i < h.length; i++) { if (h[i] < -1e8) h[i] = 0; if (h[i] > max) max = h[i]; } h.max = max; HF.set(pid, h); return h; }
  function local(p, x, z, o) { const dx = x - p.x, dz = z - p.z, r = p.r & 3; o.x = r === 0 ? dx : r === 1 ? -dz : r === 2 ? -dx : dz; o.z = r === 0 ? dz : r === 1 ? dx : r === 2 ? -dz : -dx; return o; }
  function heightAt(p, x, z) { const h = heights(p.pid); local(p, x, z, tmp2); const u = G.clamp((tmp2.x / 3.92 + .5) * (HN - 1), 0, HN - 1.001), v = G.clamp((tmp2.z / 3.92 + .5) * (HN - 1), 0, HN - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * HN + i; return (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + HN] * (1 - a) + h[k + HN + 1] * a) * b; }
  const popping = new Set(), popIt = (p, v) => { run(p).pop = v; popping.add(p); };
  const run = p => { let r = rt.get(p.id); if (!r) rt.set(p.id, r = { pop: 0, hide: 0, want: 0 }); return r; };
  function scaleOf(p) { const r = run(p), t = r.pop; let s = 1; if (t > 0) { const u = 1 - t / .42; s = u < .6 ? .2 + u / .6 * 1.05 : 1.25 - (u - .6) / .4 * .25; } if (r.hide > .97) return SC.set(0, 0, 0); SC.set(s, (t > 0 ? s : 1) * (1 - r.hide), s); return SC; }
  function matrixOf(p) { return M4.compose(tmp.set(p.x, wy(p), p.z), Q.setFromAxisAngle(UP, p.r * Math.PI / 2), scaleOf(p)); }
  const full = new THREE.Matrix4();
  function redraw(pid) {
    const b = proto(pid); const all = S.pieces.filter(p => p.pid === pid), lone = b.moving && (DEF[pid].job || all.length <= 8); b.list = lone ? all : all.filter(p => chunkOf(p).near);
    if (!lone && b.moving) for (const p of all) { const s = solo.get(p.id); if (s) { root.remove(s); solo.delete(p.id); } }
    for (const p of b.list) { const s = solo.get(p.id); if (lone && !s) { const g = shade(makePiece(pid)); g.traverse(m => { m.castShadow = false; }); root.add(g); solo.set(p.id, g); } else if (!lone && s) { root.remove(s); solo.delete(p.id); } if (lone) placeSolo(p); }
    if (lone) { for (const q of b.parts) if (q.im) q.im.count = 0; return; }
    if (b.list.length > b.cap) { b.cap = Math.max(16, Math.ceil(b.list.length * 1.6)); for (const q of b.parts) { if (q.im) { root.remove(q.im); q.im.dispose(); } q.im = new THREE.InstancedMesh(q.geo, q.mat, b.cap); q.im.receiveShadow = true; q.im.frustumCulled = false; root.add(q.im); } }
    b.list.forEach((p, i) => { const m = matrixOf(p); for (const q of b.parts) q.im.setMatrixAt(i, full.multiplyMatrices(m, q.mx)); }); for (const q of b.parts) if (q.im) { q.im.count = b.list.length; q.im.instanceMatrix.needsUpdate = true; }
  }
  function placeSolo(p) { const g = solo.get(p.id); if (!g) return; g.position.set(p.x, wy(p), p.z); g.rotation.y = p.r * Math.PI / 2; g.scale.copy(scaleOf(p)); g.visible = run(p).hide < .99 && chunkOf(p).near; }
  function dropRt(p) { const s = solo.get(p.id); if (s) { root.remove(s); solo.delete(p.id); } rt.delete(p.id); }

  // new game or loaded game: G.S was swapped, rebuild everything
  function sync() {
    if (S === G.S) return; S = G.S; for (const s of solo.values()) root.remove(s); solo.clear(); rt.clear(); for (const b of batches.values()) for (const q of b.parts) if (q.im) q.im.count = 0;
    for (const c of chunks.values()) if (c.mesh) { root.remove(c.mesh); c.mesh.geometry.dispose(); } chunks.clear();
    S.pieces = S.pieces.filter(p => DEF[p.pid]); grid = new Grid(S.pieces); S.pid ??= S.pieces.reduce((m, p) => Math.max(m, p.id), 0) + 1; for (const w of vis.values()) hideW(w); vis.clear(); for (const it of items) root.remove(it.m); items.length = 0;
    const ids = new Set(S.pieces.map(p => p.id)); for (const b of S.buddies) if (typeof b.at === 'number' && !ids.has(b.at)) b.at = 'box'; for (const pid of new Set(S.pieces.map(p => p.pid))) redraw(pid); restation(); playT = 0;
  }
  function restation() { stationsC = S.pieces.filter(p => DEF[p.pid].job).map(p => { const d = DEF[p.pid], sp = proto(p.pid).spots, c = Math.cos(p.r * Math.PI / 2), s = Math.sin(p.r * Math.PI / 2), st = { id: p.id, pid: p.pid, job: d.job, slots: d.slots || 2, piece: p, pos: V(p.x, wy(p), p.z), spots: sp.map(v => V(p.x + v.x * c + v.z * s, wy(p), p.z - v.x * s + v.z * c)) }; Object.defineProperty(st, 'workers', { get: () => S.buddies.filter(b => b.at === p.id) }); return st; }); }

  // ---- walking on and bumping into buildings ----
  function push(p, cx, cz, hx, hz, r) { const dx = p.x - cx, dz = p.z - cz, ax = Math.abs(dx), az = Math.abs(dz); if (ax >= hx + r || az >= hz + r) return false;
    if (ax > hx && az > hz) { const ex = ax - hx, ez = az - hz, d = Math.hypot(ex, ez); if (d >= r || d < 1e-5) return false; const k = (r - d) / d; p.x += Math.sign(dx) * ex * k; p.z += Math.sign(dz) * ez * k; return true; }
    if (hx + r - ax < hz + r - az) p.x = cx + (dx < 0 ? -1 : 1) * (hx + r); else p.z = cz + (dz < 0 ? -1 : 1) * (hz + r); return true; }
  const ROUND = { lamp: .3, tree: .5, flag: .25, campfire: .6, fountain: 1.5, balloon: 1.1 }, SOFT = { flowers: 1, trampoline: 1, slide: 1, swing: 1, crystal_arch: 1 };
  let through = 0; const hitInfo = { p: null };
  function collide(pos, r, h = 1.5) {
    if (!grid || G.build) return; if (Math.abs(pos.x) > RANGE + 8 || Math.abs(pos.z) > RANGE + 8) return; r = Math.min(r, .9); const me = pos === G.player?.pos; if (me) hitInfo.p = null; if (me && through > 0) return;
    push2(pos, CHEST.x, CHEST.z, .9, .7, r, H, 1.2);
    if (!S.pieces.length) return; const gx = Math.round(pos.x / 2), gz = Math.round(pos.z / 2);
    for (let i = gx - 2; i <= gx + 2; i++) for (let j = gz - 2; j <= gz + 2; j++) { const a = grid.map.get((i + 512) * 1024 + j + 512); if (!a) continue;
      for (const p of a) { const y = wy(p); if (pos.y + h < y + .1 || pos.y > y + 9) continue; const g = grp(p.pid), od = p.r & 1; let hit = false;
        if (g === 'edge') { const top = CAP[p.pid] ? 1.1 : STOREY; if (pos.y > y + top - .35) continue; const T = p.pid[0] === 'c' ? .3 : .16;
          if (DOOR[p.pid]) { const w = p.pid === 'door' ? 1 : 1.35, u = od ? pos.z - p.z : pos.x - p.x, n = od ? pos.x - p.x : pos.z - p.z; if (Math.abs(n) < T + r && Math.abs(u) < w + .35) { const lim = Math.max(0, w - r); const nu = G.clamp(u, -lim, lim); if (od) pos.z = p.z + nu; else pos.x = p.x + nu; } else for (const s of [-1, 1]) { const c = s * (w + 2) / 2, hw = (2 - w) / 2; if (od) push(pos, p.x, p.z + c, T, hw, r); else push(pos, p.x + c, p.z, hw, T, r); } }
          else hit = od ? push(pos, p.x, p.z, T, 2, r) : push(pos, p.x, p.z, 2, T, r);
        } else if (g === 'item') { if (SOFT[p.pid]) continue; const R = ROUND[p.pid], top = heights(p.pid).max; if (pos.y > y + top - .35) continue; const s = R || (p.pid === 'c_tower' ? 1.9 : p.pid === 'bed' ? 1.1 : 1.25); push(pos, p.x, p.z, s, p.pid === 'bed' ? 1.5 : s, r); }
        else if (g === 'stairs' && me && Math.abs(pos.x - p.x) < 2 && Math.abs(pos.z - p.z) < 2) { const t = y + heightAt(p, pos.x, pos.z); if (t > pos.y + .9 && pos.y >= y - .3) push(pos, p.x, p.z, 1.95, 1.95, .1); }
        if (hit && me) hitInfo.p = p; } }
  }
  function push2(pos, x, z, hx, hz, r, y, top) { if (pos.y < y + top - .3 && pos.y > y - 2) push(pos, x, z, hx, hz, r); }
  function floorAt(x, z, y) {
    if (!grid || !S.pieces.length || Math.abs(x) > RANGE + 4 || Math.abs(z) > RANGE + 4) return -Infinity; const a = grid.at(snap(x), snap(z)); let best = -Infinity;
    for (const p of a) { const b = wy(p); if (b > y + .6) continue; const t = b + (grp(p.pid) === 'floor' ? heights(p.pid).max : heightAt(p, x, z)); if (t <= y + .6 && t > best && t > b + .05) best = t; } return best;
  }
  // is the child shut in? flood over cells at this storey
  function shutIn(x, z, L) { const q = [[snap(x), snap(z)]], seen = new Set(); while (q.length) { const [cx, cz] = q.pop(), k = K(cx, cz); if (seen.has(k)) continue; seen.add(k); if (seen.size > 60) return false; if (L && !grid.find(cx, cz, 'floor', L)) return false; if (grid.find(cx, cz, 'stairs', L) || (L && grid.find(cx, cz, 'stairs', L - 1))) return false;
      for (let s = 0; s < 4; s++) { const e = grid.at(cx + SX[s] * 2, cz + SZ[s] * 2).find(p => p.y === L); if (!e || DOOR[e.pid] || CAP[e.pid]) q.push([cx + SX[s] * 4, cz + SZ[s] * 4]); } } return true; }
  let pushT = 0; function squeeze(dt) { through -= dt; const P = G.player, mv = Math.hypot(I.move.x, I.move.y); if (hitInfo.p && mv > .4 && !P.ride) pushT += dt; else pushT = Math.max(0, pushT - dt * 2);
    if (pushT > .9) { pushT = 0; const p = hitInfo.p; if (shutIn(P.pos.x, P.pos.z, Math.max(0, Math.round((P.pos.y - H) / STOREY)))) { G.fx.burst(P.pos, { color: '#fff', n: 14, kind: 'puff' }); sfx('pop'); through = .5; const n = p.r & 1 ? 'x' : 'z'; const s = Math.sign(p[n] - P.pos[n]) || 1; P.pos[n] = p[n] + s * 1.1; P.vel.y = 5; P.onGround = false; P.anim.play('hop'); } } }

  // ---- see inside: hide roofs above and the walls between camera and child ----
  let cutT = 0, fading = false, wasIn = false; function cutaway(dt) {
    if ((cutT -= dt) < 0) { cutT = .15; const P = G.player, p = P.pos, cx = snap(p.x), cz = snap(p.z), L = Math.round((p.y - H) / STOREY); let inside = false; if (S.pieces.length && G.mode !== 'build' && !P.ride) for (const q of grid.at(cx, cz)) if (q.y > L && q.y >= 1 && (grp(q.pid) === 'floor' || grp(q.pid) === 'roof')) inside = true; if (inside && Math.hypot(P.vel.x, P.vel.z) < 0) inside = false;
      const c = G.camera.position, dx = c.x - p.x, dz = c.z - p.z, dl = Math.hypot(dx, dz) || 1; if (inside || wasIn) for (const q of S.pieces) { const r = run(q), g = grp(q.pid); let w = 0; if (inside) { const ex = q.x - p.x, ez = q.z - p.z, d = Math.hypot(ex, ez); if (d < 30) { if (q.y > L) w = 1; else if (g === 'edge' && q.y === L) { const f = (ex * dx + ez * dz) / dl; if (f > .3 && f < dl + 2 && d < 14) w = .86; } } } if (r.want !== w) { if (!r.want !== !w) touch(q); r.want = w; fading = true; } } wasIn = inside; }
    if (fading) { fading = false; const d = new Set(); for (const q of S.pieces) { const r = run(q); if (r.hide !== r.want) { r.hide = r.hide < r.want ? Math.min(r.want, r.hide + dt * 6) : Math.max(r.want, r.hide - dt * 6); d.add(q.pid); if (r.hide !== r.want) fading = true; } } for (const pid of d) redraw(pid); }
  }

  // ---- build mode ----
  let tab = 0, sel = {}, rot = 0, ghost = null, ghostPid = '', ghostOk = null, plan = null, drag = null, turnCell = 0, edgeTurn = 0, shake = 0, uiKey = '', oldPitch = .3, sayT = 0; const gpos = V(), frame = makeFrame();
  function makeFrame() { const g = new THREE.Group(), m = new THREE.MeshBasicMaterial({ color: '#5dff6a', transparent: true, opacity: .9, depthWrite: false }); for (let s = 0; s < 4; s++) { const b = new THREE.Mesh(new THREE.BoxGeometry(4.2, .1, .18), m); b.position.set(SX[s] * 2, .08, SZ[s] * 2); b.rotation.y = s & 1 ? Math.PI / 2 : 0; g.add(b); } const c = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: '#5dff6a', transparent: true, opacity: .22, depthWrite: false })); c.rotation.x = -Math.PI / 2; c.position.y = .06; g.add(c); g.visible = false; root.add(g); g.tint = ok => { m.color.set(ok ? '#5dff6a' : '#ff5a5a'); c.material.color.copy(m.color); }; return g; }
  const tabList = t => PIECES.filter(p => p.tab === TABS[t][0] && (!p.needsBoss || S.bosses[p.needsBoss])), tabsOn = () => TABS.map((_, i) => i).filter(i => tabList(i).length);
  const curPid = () => { const l = tabList(tab); return l[G.clamp(sel[tab] || 0, 0, l.length - 1)].id; };
  function setPick(pid) { const t = TABS.findIndex(q => q[0] === DEF[pid].tab), i = tabList(t).findIndex(p => p.id === pid); if (i < 0) return; tab = t; sel[t] = i; uiKey = ''; drag = null; }
  const hideParty = on => { const e = document.querySelector('#ly-play .party'); if (e) e.style.visibility = on ? 'hidden' : ''; };
  function openBuild(pid) {
    sync(); if (G.mode === 'build') { if (pid) setPick(pid); return true; } const P = G.player; if (Math.hypot(P.pos.x, P.pos.z) > RANGE + 1) { sfx('fail'); G.hud.toast(icon('home', 64), 0); G.say('Go home to build!'); return false; }
    if (P.ride) P.dismount(true); P.gliding = false; G.mode = 'build'; G.build = true; G.camDist = 13; oldPitch = P.camPitch; P.camPitch = .72; P.camYaw = Math.round(P.camYaw / (Math.PI / 2)) * Math.PI / 2; /* look straight along the grid, and hold still */ if (pid) setPick(pid); uiKey = ''; drag = null; sfx('ui_ok'); G.say('Build!'); I.eatAll(); G.hud.controls([]); hideParty(true); return true;
  }
  function closeBuild() { if (G.mode !== 'build') return; G.mode = 'play'; G.build = false; G.camDist = null; G.player.camPitch = Math.min(oldPitch, .45); uiB.innerHTML = ''; if (ghost) root.remove(ghost); ghost = null; ghostPid = ''; frame.visible = false; I.eatAll(); sfx('ui_back'); hideParty(false); unstick(); G.save(); }
  // never leave the child inside something solid
  function unstick() { const P = G.player, p = P.pos; for (let k = 0; k < 12; k++) { const x = p.x, z = p.z; collide(p, .42, 1.5); if (Math.hypot(p.x - x, p.z - z) < .01) return; } for (let r = 2; r < 40; r += 2) for (let a = 0; a < 8; a++) { tmp.set(p.x + Math.cos(a * .785) * r, H, p.z + Math.sin(a * .785) * r); const x = tmp.x, z = tmp.z, t = V(x, H, z); collide(t, .42, 1.5); if (Math.hypot(t.x - x, t.z - z) < .01) { p.set(x, H, z); return; } } }
  function aim() { // where the piece goes: a spot just in front of the child
    const P = G.player, pid = curPid(), g = grp(pid), d = 4.2, x = P.pos.x + Math.sin(P.yaw) * d, z = P.pos.z + Math.cos(P.yaw) * d; let cx = snap(x), cz = snap(z), r = rot; const k = K(cx, cz); if (k !== turnCell) { turnCell = k; edgeTurn = 0; }
    if (g === 'edge') { const ox = x - cx, oz = z - cz; if (drag?.line) { // drawing a line: stay on it until the child clearly turns a corner
        const l = drag.line, along = l.ax === 'x' ? x : z, off = (l.ax === 'x' ? z : x) - l.c; if (Math.abs(off) > 2.3) { const v = Math.round((along - 2) / 4) * 4 + 2; l.ax = l.ax === 'x' ? 'z' : 'x'; l.c = v; } if (l.ax === 'x') { cx = snap(x); r = l.r & 1 ? 0 : l.r; cz = l.c - SZ[r] * 2; } else { cz = snap(z); r = l.r & 1 ? l.r : 1; cx = l.c - SX[r] * 2; } }
      else { r = Math.abs(ox) > Math.abs(oz) ? (ox > 0 ? 1 : 3) : oz > 0 ? 0 : 2; r = (r + edgeTurn) & 3; } }
    const tryAt = (cx, cz) => { const plan = pid in ROOM ? planRoom(pid, cx, cz) : grid.plan(pid, cx, cz, r); plan.cx = cx; plan.cz = cz; if (Math.hypot(cx, cz) > RANGE - 2) { plan.ok = false; plan.why = 'far'; } if (cx === CHEST.x && cz === CHEST.z && g !== 'edge') { plan.ok = false; plan.why = 'busy'; } if (plan.ok && !plan.y && Math.hypot(cx, cz) > 34 && W.nodeNear(plan.x, plan.z, g === 'edge' ? 1.4 : 2.8)) { plan.ok = false; plan.why = 'tree'; } return plan; };
    plan = tryAt(cx, cz); plan.ax = cx; plan.az = cz;
    // spot taken: slide to the nearest free one, so the ghost is nearly always green (not while painting a line, or right after building)
    if (!plan.ok && g !== 'edge' && !drag && !(justAt && justAt.x === cx && justAt.z === cz)) { let best = null, bd = 7; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (i || j) { const X = cx + i * 4, Z = cz + j * 4, dd = Math.hypot(X - x, Z - z); if (dd < bd) { const q = tryAt(X, Z); if (q.ok) { bd = dd; best = q; } } } if (best) { best.ax = cx; best.az = cz; plan = best; } }
  }
  const costLeft = (c, drop) => { const o = { ...c }; for (const p of drop) for (const k in DEF[p.pid].cost) o[k] = (o[k] || 0) - DEF[p.pid].cost[k]; return o; };
  const lacks = c => Object.keys(c).find(k => c[k] > S.res[k]);
  function refund(p) { for (const [k, n] of Object.entries(DEF[p.pid].cost)) S.res[k] += n; }
  function removePiece(p, quiet) { grid.del(p); touch(p); if (DEF[p.pid].job) { for (const b of S.buddies) if (b.at === p.id) b.at = 'box'; } dropRt(p); redraw(p.pid); if (DEF[p.pid].job) restation(); refund(p); if (!quiet) { G.fx.burst(tmp.set(p.x, wy(p) + 1, p.z), { color: '#fff', n: 10, kind: 'puff' }); sfx('remove'); I.rumble(.2, .3, 80); } }
  // ---- whole rooms. S.rooms is the truth; their pieces carry m:1 and are worked out again after every change ----
  const roomAt = (x, z) => (S.rooms ||= []).reduce((m, q) => q.x === x && q.z === z && (!m || q.y > m.y) ? q : m, null); // the top one
  const SMALL = { bed: 1, lamp: 1, flowers: 1, campfire: 1 };
  function planRoom(pid, cx, cz) { const t = roomAt(cx, cz), y = t ? t.y + 1 : 0, dx = G.player.pos.x - cx, dz = G.player.pos.z - cz, out = { pid, x: cx, z: cz, y, r: Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 0 : 2, ok: true, why: '', drop: [] };
    if (y > MAXROOM) { out.ok = false; out.why = 'high'; out.y = MAXROOM; } else if (!y && grid.at(cx, cz).some(p => { const g = grp(p.pid); return g === 'stairs' || g === 'item' && !SMALL[p.pid] || p.y > 0; })) { out.ok = false; out.why = 'busy'; } return out; }
  function rebuildRooms() { const want = piecesFor(S.rooms ||= [], (x, z) => grid.at(x, z).some(p => !p.m && !p.y && DOOR[p.pid])), id = p => grp(p.pid) + '|' + p.x + '|' + p.z + '|' + p.y, W2 = new Map(want.map(p => [id(p), p])), dirty = new Set();
    for (const p of S.pieces.filter(p => p.m)) { const w = W2.get(id(p)); if (w && w.pid === p.pid) { W2.delete(id(p)); if (w.r !== p.r && grp(p.pid) !== 'edge') { p.r = w.r; touch(p); dirty.add(p.pid); } continue; } grid.del(p); touch(p); dropRt(p); dirty.add(p.pid); }
    for (const w of W2.values()) { if (grid.find(w.x, w.z, grp(w.pid), w.y)) continue; const p = { id: S.pid++, ...w, m: 1 }; grid.add(p); touch(p); popIt(p, .42); dirty.add(p.pid); } for (const pid of dirty) redraw(pid); }
  function addRoom(pid, x, z, y, r) { S.rooms.push({ x, z, y, c: ROOM[pid], d: r }); rebuildRooms(); }
  function removeRoom(q) { S.rooms.splice(S.rooms.indexOf(q), 1); const c = DEF[q.c ? 'c_room' : 'room'].cost; for (const k in c) S.res[k] += c[k]; // walls the child had swapped for something else go too, unless a neighbour room still uses them
    for (let s = 0; s < 4; s++) if (!S.rooms.some(o => o.y === q.y && o.x === q.x + SX[s] * 4 && o.z === q.z + SZ[s] * 4)) for (const p of grid.at(q.x + SX[s] * 2, q.z + SZ[s] * 2).filter(p => !p.m && p.y === q.y)) removePiece(p, true);
    rebuildRooms(); G.fx.burst(tmp.set(q.x, H + q.y * STOREY + 1.5, q.z), { color: '#fff', n: 24, kind: 'puff' }); sfx('remove'); I.rumble(.3, .4, 120); }
  function place() {
    const pid = curPid(), d = DEF[pid], q = plan; const cost = costLeft(d.cost, q.drop); if (!q.ok) return q.why; const need = lacks(cost); if (need) return 'need:' + need;
    if (pid in ROOM) { for (const k in d.cost) S.res[k] -= d.cost[k]; addRoom(pid, q.x, q.z, q.y, q.r); G.fx.burst(tmp.set(q.x, wy(q) + 1, q.z), { color: '#fff3b0', n: 26, kind: 'star' }); G.fx.burst(tmp, { color: '#fff', n: 16, kind: 'puff' }); sfx('place', { pitch: .8 + q.y * .08 }); I.rumble(.5, .5, 140); G.emit('placed', { piece: { pid, x: q.x, z: q.z, y: q.y, r: q.r } }); return ''; }
    for (const p of q.drop) removePiece(p, true); for (const k in d.cost) S.res[k] -= d.cost[k]; const p = { id: S.pid++, pid, x: q.x, z: q.z, y: q.y, r: q.r }; grid.add(p); popIt(p, .42); touch(p); for (const m of (grp(pid) === 'edge' && !CAP[pid]) || pid === 'c_tower' ? grid.lift(q.cx, q.cz) : []) { popIt(m, .42); touch(m); redraw(m.pid); } redraw(pid); if (d.job) restation();
    G.fx.burst(tmp.set(p.x, wy(p) + .4, p.z), { color: '#fff3b0', n: 8, kind: d.job || d.tab === 'fun' ? 'star' : 'puff' }); sfx('place', { pitch: 1 + p.y * .08 }); I.rumble(.35, .35, 80); G.emit('placed', { piece: p }); justAt = p; if (d.job) { G.say('Now pick a helper!'); if (S.buddies.some(b => b.at === 'box' && stars(b, d.job))) assignT = .8, assignId = p.id; } return '';
  }
  let justAt = null, assignT = 0, assignId = 0; // a new work place asks for its helper straight away
  function buildUpdate(dt) {
    if (assignT > 0 && (assignT -= dt) <= 0) { closeBuild(); const st = stationsC.find(s => s.id === assignId); if (st) openAssign(st); return; }
    if (I.pressed('B') || I.pressed('UP') || I.pressed('MENU')) { closeBuild(); return; } if (Math.hypot(G.player.pos.x, G.player.pos.z) > RANGE + 6) { closeBuild(); return; }
    const ts = tabsOn(); if (!ts.includes(tab)) tab = ts[0]; const step = I.pressed('RB') ? 1 : I.pressed('LB') ? -1 : 0; if (step) { tab = ts[(ts.indexOf(tab) + step + ts.length) % ts.length]; sfx('ui_move'); drag = null; }
    const l = tabList(tab), nv = I.down('LEFT') || I.down('RIGHT') ? I.nav : null; if (nv === 'left' || nv === 'right') { sel[tab] = ((sel[tab] || 0) + (nv === 'left' ? -1 : 1) + l.length) % l.length; sfx('ui_move'); drag = null; }
    aim(); const pid = curPid(), g = grp(pid); if (I.pressed('Y')) { if (g === 'edge') edgeTurn = (edgeTurn + 1) & 3; else rot = (rot + 1) & 3; sfx('ui_move'); aim(); }
    if (I.pressed('X')) { const p = grid.pick(pid, plan.ax, plan.az, plan.r); const q = pid in ROOM && roomAt(plan.ax, plan.az) || p?.m && S.rooms.filter(q => Math.abs(q.x - p.x) + Math.abs(q.z - p.z) <= 2).sort((a, b) => b.y - a.y)[0]; if (q) removeRoom(q); else if (p && !p.m) removePiece(p); else sfx('fail', { vol: .4 }); aim(); }
    const key = grp(pid) === 'edge' ? K(plan.x, plan.z) : K(plan.cx, plan.cz);
    if (I.pressed('A')) { const why = place(); if (why) { shake = .35; sfx('fail'); if (why.startsWith('need:')) { const r = why.slice(5); if (sayT <= 0) { G.say('You need more ' + RES[r].say); sayT = 3; } G.hud.toast(icon(r, 64), 0); } } else drag = { seen: new Set([key]), line: g === 'edge' ? { ax: plan.r & 1 ? 'z' : 'x', c: plan.r & 1 ? plan.x : plan.z, r: plan.r } : null }; }
    else if (I.down('A') && drag && (pid in ROOM || g === 'edge' || g === 'floor' || g === 'roof')) { if (!drag.seen.has(key)) { drag.seen.add(key); if (plan.ok) place(); } } else if (!I.down('A')) drag = null;
    I.eat('Y'); I.eat('X'); sayT -= dt; aim(); const ok = plan.ok && !lacks(costLeft(DEF[pid].cost, plan.drop));
    if (ghostPid !== pid) { if (ghost) root.remove(ghost); ghost = makePiece(pid, true); root.add(ghost); if (!ghostPid) gpos.set(plan.x, wy(plan), plan.z); ghostPid = pid; ghostOk = null; } if (ghostOk !== ok) { ghostOk = ok; ghostTint(ghost, ok); frame.tint(ok); }
    if (justAt && (justAt.pid !== pid || plan.ok || !S.pieces.includes(justAt) || justAt.x !== plan.x || justAt.z !== plan.z)) justAt = null; ghost.visible = !justAt; frame.tint(ok || !!justAt); // what was just built must not look wrong
    tmp.set(plan.x, wy(plan), plan.z); gpos.lerp(tmp, 1 - Math.exp(-22 * dt)); ghost.position.copy(gpos); ghost.position.y += .04; ghost.rotation.y = G.lerpAngle(ghost.rotation.y, plan.r * Math.PI / 2, 1 - Math.exp(-20 * dt)); const s = 1.01 + Math.sin(G.time * 6) * .015; ghost.scale.set(s, s, s); frame.visible = true; frame.position.set(plan.cx, wy(plan) + .15, plan.cz);
    drawStrip(dt, pid, l, ts, !!grid.pick(pid, plan.cx, plan.cz, plan.r));
  }
  const costHtml = c => Object.entries(c).map(([k, n]) => `<span class="${S.res[k] < n ? 'low' : ''}">${icon(k, 24)}${n}</span>`).join('');
  function drawStrip(dt, pid, l, ts) { if (shake > 0 && (shake -= dt) <= 0) uiKey = ''; const key = [tab, pid, shake > 0, S.res.wood, S.res.stone, S.res.berry, S.res.gem, ts.length].join(); if (key === uiKey) return; uiKey = key; const i = l.findIndex(p => p.id === pid), n = 7, a = G.clamp(i - 3, 0, Math.max(0, l.length - n));
    uiB.innerHTML = `<div class="bs"><div class="btabs">${icon('btn_LB', 44)}${ts.map(t => `<div class="tab ${t === tab ? 'on' : ''}">${DEF[TABS[t][1]] ? `<img src="${pieceIcon(TABS[t][1])}">` : icon(TABS[t][1], 40)}</div>`).join('')}${icon('btn_RB', 44)}<div class="keys">${[['A', 'check'], ['X', 'trash'], ['Y', 'turn'], ['B', 'cross']].map(k => `<span>${icon('btn_' + k[0], 40)}${icon(k[1], 40)}</span>`).join('')}</div></div><div class="row"><span class="more">${a > 0 ? '◀' : ''}</span>${l.slice(a, a + n).map(p => `<div class="tile ${p.id === pid ? 'on' + (shake > 0 ? ' shake' : '') : ''} ${lacks(p.cost) ? 'no' : ''}"><img src="${pieceIcon(p.id)}"><div class="cost">${costHtml(p.cost)}</div></div>`).join('')}<span class="more">${a + n < l.length ? '▶' : ''}</span></div></div>`; }

  // ---- picture picker: helpers for a job, or who gets a treat ----
  let pk = null, pkKey = '';
  const stars = (b, job) => BY_ID[b.sp].jobs?.[job] || 0;
  function openPick(o) { sync(); if (G.player.ride) G.player.dismount(true); pk = { sel: 0, ...o }; pk.list = pk.make(); pkKey = ''; G.mode = 'menu'; G.menuOwner = 'base'; I.eatAll(); sfx('ui_ok'); if (pk.say) G.say(pk.say); if (!pk.list.length && pk.emptySay) G.say(pk.emptySay); }
  function closePick() { pk = null; uiP.innerHTML = ''; G.mode = 'play'; G.menuOwner = null; I.eatAll(); sfx('ui_back'); }
  function openAssign(st) { st = stationsC.find(s => s.id === (st.id ?? st)) || st; const job = st.job;
    openPick({ kind: 'job', st, job, say: 'Who will ' + JOBS[job].say + '?', emptySay: 'Catch a helper first!', make: () => S.buddies.filter(b => stars(b, job)).sort((a, b) => stars(b, job) - stars(a, job) || b.lvl - a.lvl || a.uid - b.uid), pick(b) {
      if (b.at === st.id) { b.at = 'box'; sfx('ui_back'); return; } const w = st.workers; if (w.length >= st.slots) w.sort((a, c) => stars(a, job) - stars(c, job))[0].at = 'box'; b.at = st.id; b.acc ??= 0; sfx('levelup'); G.audio.cry(b.sp); I.rumble(.4, .4, 120); G.emit('assigned', { buddy: b, station: st }); G.say('Yay!'); pk.closeT = .9; } }); }
  function openFeed() { openPick({ kind: 'feed', say: S.res.treat > 0 ? 'Who wants a treat?' : 'Cook more treats!', make: () => S.buddies.slice().sort((a, b) => (b.at === 'party') - (a.at === 'party') || b.lvl - a.lvl), pick(b) {
      if (S.res.treat < 1) { sfx('fail'); G.say('Cook more treats!'); return; } if (b.lvl >= 50) { sfx('fail'); return; } G.addRes('treat', -1); b.lvl++; b.xp = 0; b.hp = statsAt(BY_ID[b.sp], b.lvl).hp; pk.flash = b.uid; pk.flashT = .5; sfx('levelup'); G.audio.cry(b.sp); I.rumble(.5, .5, 160); G.emit('levelup', { buddy: b, by: 'treat' }); const v = vis.get(b.uid); if (v) { v.anim.play('cheer'); G.fx.burst(v.pos, { color: '#ffcf33', n: 16, kind: 'star' }); } } }); }
  function pickUpdate(dt) {
    if (pk.flashT > 0 && (pk.flashT -= dt) <= 0) pkKey = ''; if (pk.closeT > 0 && (pk.closeT -= dt) <= 0) return closePick(); if (pk.closeT > 0) I.eatAll(); if (I.pressed('B') || I.pressed('MENU')) return closePick(); const n = pk.list.length, C = 5;
    if (n && I.nav) { const o = pk.sel; if (I.nav === 'left') pk.sel = (pk.sel + n - 1) % n; if (I.nav === 'right') pk.sel = (pk.sel + 1) % n; if (I.nav === 'up' && pk.sel >= C) pk.sel -= C; if (I.nav === 'down' && ((pk.sel / C) | 0) < (((n - 1) / C) | 0)) pk.sel = Math.min(n - 1, pk.sel + C); if (o !== pk.sel) sfx('ui_move'); }
    if (I.pressed('A')) { if (n) { pk.pick(pk.list[pk.sel]); pkKey = ''; } else return closePick(); } if (!pk) return;
    const key = pk.sel + '|' + pk.flashT + S.res.treat + pk.list.map(b => b.at + b.lvl).join(); if (key === pkKey) return; pkKey = key; const row = G.clamp(((pk.sel / C) | 0) - 1, 0, Math.max(0, Math.ceil(n / C) - 3)), st = pk.st, job = pk.job;
    const card = (b, i) => { const at = typeof b.at === 'number' ? stationsC.find(s => s.id === b.at) : null, here = st && b.at === st.id; return `<div class="c ${i === pk.sel ? 'on' : ''} ${here ? 'in' : ''}"><img src="${portrait(b.sp)}">${job ? `<div class="st">${icon('star', 34).repeat(stars(b, job))}</div>` : `<div class="st">${pk.flash === b.uid && pk.flashT > 0 ? icon('star', 34) + icon('arrow', 34) : icon('treat', 34)}</div>`}${here ? `<div class="bd">${icon('check', 34)}</div>` : at ? `<div class="bd">${icon(at.job, 34)}</div>` : ''}${job ? '' : `<div class="lv">${b.lvl}</div>`}</div>`; };
    let head = '', body = ''; if (st) { const w = st.workers; head = `<img src="${pieceIcon(st.pid)}">${icon(job, 70)}<i class="rt">${icon('arrow', 50)}</i>${icon(JOBS[job].res, 70)}` + [...Array(st.slots)].map((_, i) => `<div class="pslot ${w[i] ? 'f' : ''}">${w[i] ? `<img src="${portrait(w[i].sp)}">` : icon('paw', 44)}</div>`).join(''); } else head = `${icon('treat', 80)}<span class="n">${S.res.treat}</span>`;
    if (n) body = `<div class="pgrid">${pk.list.slice(row * C, row * C + C * 3).map((b, i) => card(b, i + row * C)).join('')}</div>`; else if (st) body = `<div class="top">${icon('orb', 70)}<i class="rt">${icon('arrow', 50)}</i></div><div class="pgrid" >${SPECIES.filter(s => s.jobs?.[job]).sort((a, b) => a.tier - b.tier).slice(0, 3).map(s => `<div class="c"><img src="${portrait(s.id)}"><div class="st">${icon('star', 34).repeat(s.jobs[job])}</div></div>`).join('')}</div>`; else body = `<div class="top">${icon('orb', 70)}${icon('paw', 70)}</div>`;
    uiP.innerHTML = `<div class="pk"><div class="box"><div class="top">${head}</div>${body}<div class="btns">${n ? `<span>${icon('btn_A', 50)}${icon(st ? 'check' : 'treat', 50)}</span>` : ''}<span>${icon('btn_B', 50)}${icon('cross', 50)}</span></div></div></div>`;
  }

  // ---- little things that fly out and zoom to the child ----
  const items = [], pool = {};
  function drop(res, n, from, o = {}) { if (items.length > 70) { G.addRes(res, n); return; } const m = (pool[res] ||= []).pop() || shade(makeRes(res)); m.visible = true; root.add(m); const a = Math.random() * 6.283, s = o.spread ?? 2.6; items.push({ m, res, n, t: -(o.delay || 0), vx: Math.cos(a) * s, vy: o.vy ?? 6, vz: Math.sin(a) * s, wait: o.wait ?? .55, to: o.to || null, done: o.done, q: 0 }); m.position.copy(from); m.scale.setScalar(o.delay ? .001 : 1); }
  function itemsUpdate(dt) { for (let i = items.length - 1; i >= 0; i--) { const it = items[i], p = it.m.position; it.t += dt; if (it.t < 0) continue; it.m.scale.setScalar(1); it.m.rotation.y += dt * 5; if (it.t < it.wait) { it.vy -= 20 * dt; p.x += it.vx * dt; p.y += it.vy * dt; p.z += it.vz * dt; const g = Math.max(W.height(p.x, p.z), floorAt(p.x, p.z, p.y)) + .1; if (p.y < g) { p.y = g; it.vy = Math.abs(it.vy) * .45; it.vx *= .6; it.vz *= .6; } continue; }
      it.q = Math.min(40, it.q + dt * 45); tmp.copy(it.to || G.player.pos); tmp.y += it.to ? .8 : 1; const d = tmp.distanceTo(p); if (d < .6 + it.q * dt || it.t > 4) { root.remove(it.m); pool[it.res].push(it.m); items.splice(i, 1); if (it.done) it.done(); else { G.addRes(it.res, it.n); sfx('pluck', { pitch: .9 + Math.random() * .4 }); I.rumble(0, .2, 40); } } else p.addScaledVector(tmp.sub(p), (it.q * dt) / d); } }

  // ---- workers ----
  // who works where, looked up once a frame (st.workers searches every buddy: fine for menus, not for hot loops)
  const crewM = new Map(), stM = new Map(), NONE = []; const recrew = () => { for (const a of crewM.values()) a.length = 0; stM.clear(); for (const s of stationsC) stM.set(s.id, s); for (const b of S.buddies) if (typeof b.at === 'number') { let a = crewM.get(b.at); if (!a) crewM.set(b.at, a = []); a.push(b); } }, crew = st => crewM.get(st.id) || NONE;
  const vis = new Map(), rate = b => { const st = stationsC.find(s => s.id === b.at); return st ? JOBS[st.job].rate * stars(b, st.job) * (1 + .05 * (b.lvl - 1)) / 60 : 0; };
  // make things for dt seconds; returns how many finished. Treats need berries
  function produce(b, st, dt) { const j = JOBS[st.job]; b.acc = (b.acc || 0) + rate(b) * dt; let n = Math.floor(b.acc); if (j.uses && n) { for (const k in j.uses) n = Math.min(n, Math.floor(S.res[k] / j.uses[k])); if (n) for (const k in j.uses) S.res[k] -= n * j.uses[k]; b.hungry = n < Math.floor(b.acc); if (b.hungry) b.acc = n + .999; } else b.hungry = false; b.acc -= n; return n; }
  function away(sec) { const got = {}; const order = stationsC.slice().sort((a, b) => !!JOBS[a.job].uses - !!JOBS[b.job].uses); for (const st of order) for (const b of st.workers) { const n = produce(b, st, sec); if (n) { const r = JOBS[st.job].res; got[r] = (got[r] || 0) + n; if (!JOBS[st.job].uses && order.some(s => JOBS[s.job].uses?.[r])) { S.res[r] += n; got['_' + r] = n; } } }
    for (const r in got) if (r[0] === '_') { const k = r.slice(1), all = got[k]; delete got[r]; const short = Math.max(0, all - S.res[k]); got[k] -= short; S.res[k] = Math.max(0, S.res[k] - all); } return got; }
  function shower(got) { const l = Object.entries(got).filter(e => e[1] > 0); if (!l.length) return; G.hud.card({ icon: l[0][0], title: l.map(([k, n]) => '+' + n).join('  '), say: 'Welcome back! Look what your friends made!', ms: 3200 }); sfx('fanfare'); let d = .3; for (const [k, n] of l) { const c = Math.min(12, n), each = Math.floor(n / c); for (let i = 0; i < c; i++) { tmp.copy(G.player.pos); tmp.x += (Math.random() - .5) * 7; tmp.z += (Math.random() - .5) * 7; tmp.y += 7 + Math.random() * 3; drop(k, i ? each : n - each * (c - 1), tmp, { delay: d, vy: 0, spread: .5, wait: 1.3 }); d += .06; } } }
  function showW(b, near) { const m = shade(makeCreature(b.sp)), st = stationsC.find(s => s.id === b.at), a = Math.random() * 6.283, r = 6 + Math.random() * 14, p = V(Math.cos(a) * r, H, Math.sin(a) * r); if (near) { p.copy(G.player.pos); p.x += Math.cos(a) * 3; p.z += Math.sin(a) * 3; p.y = H; } root.add(m); const v = { b, model: m, anim: new Rigged(m, BY_ID[b.sp]), pos: p, yaw: a, st: 'idle', t: 1 + Math.random() * 3, tgt: V(), stuck: 0, ghostT: 0, carry: null, job: null, last: V(), h: m.userData.height, vy: 0 }; if (st) v.pos.copy(st.spots[st.workers.indexOf(b) % st.spots.length]); m.position.copy(v.pos); vis.set(b.uid, v); return v; }
  function hideW(v) { root.remove(v.model); if (v.carry) { v.model.remove(v.carry); v.carry = null; } }
  function go(v, x, z, sp, dt) { const dx = x - v.pos.x, dz = z - v.pos.z, d = Math.hypot(dx, dz); if (d < .35) return true; v.yaw = G.lerpAngle(v.yaw, Math.atan2(dx, dz), 1 - Math.exp(-9 * dt)); const s = Math.min(sp * dt, d); v.pos.x += dx / d * s; v.pos.z += dz / d * s; const wx = v.pos.x, wz = v.pos.z; if (v.ghostT > 0) v.ghostT -= dt; else collide(v.pos, .35, 1); if (Math.hypot(v.pos.x - v.last.x, v.pos.z - v.last.z) < s * .35) { v.stuck += dt; if (v.stuck > .7) { v.stuck = 0; v.ghostT = 1.3; v.anim.play('hop'); } } else v.stuck = Math.max(0, v.stuck - dt); v.last.copy(v.pos); return false; }
  const thinkE = new Map(); let visT = 0;
  function workersUpdate(dt) { recrew();
    const P = G.player.pos, near = Math.hypot(P.x, P.z) < 170;
    for (const st of stationsC) for (const b of crew(st)) { const n = produce(b, st, dt); if (!n) continue; if (near && vis.has(b.uid)) b.load = (b.load || 0) + n; else G.addRes(JOBS[st.job].res, n); }
    if ((visT -= dt) < 0) { visT = .5; if (!near) { for (const [u, v] of vis) { if (v.b.load) { const s = stM.get(v.b.at); if (s) G.addRes(JOBS[s.job].res, v.b.load); v.b.load = 0; } hideW(v); vis.delete(u); } } else { const list = S.buddies.filter(b => typeof b.at === 'number').concat(S.buddies.filter(b => b.at === 'box').reverse()).slice(0, 18), set = new Set(list.map(b => b.uid)); for (const [u, v] of vis) if (!set.has(u) || v.b !== G.buddy(u)) { hideW(v); vis.delete(u); } let c = 0; for (const b of list) if (!vis.has(b.uid) && c++ < 1) { showW(b, playT > 3 && b.fresh); delete b.fresh; visT = .12; } } }
    if (!near) return; for (const v of vis.values()) { const sh = P.distanceToSquared(v.pos) < 200; if (sh !== v.sh) { v.sh = sh; v.model.traverse(m => { if (m.isMesh) { m.castShadow = sh; m.userData.sh = 1; } }); } const st = typeof v.b.at === 'number' ? stM.get(v.b.at) : null; let speed = 0, state = 'idle'; if (st !== v.job) { v.job = st; v.st = st ? 'goto' : 'idle'; v.t = 1; if (v.carry) { v.model.remove(v.carry); v.carry = null; } if (!st && v.b.load) { v.b.load = 0; } }
      if (st) { const spot = st.spots[Math.max(0, crew(st).indexOf(v.b)) % st.spots.length], res = JOBS[st.job].res;
        if (v.st === 'goto') { speed = 3.6; state = 'walk'; if (go(v, spot.x, spot.z, speed, dt)) { v.st = 'work'; v.t = 0; } }
        else if (v.st === 'work') { v.yaw = G.lerpAngle(v.yaw, Math.atan2(st.pos.x - v.pos.x, st.pos.z - v.pos.z), 1 - Math.exp(-8 * dt)); state = v.b.hungry ? 'sit' : 'work_' + st.job; v.t += dt; if (v.b.hungry && (v.th = (v.th || 0) - dt) < 0) { v.th = 2.5; pop(tmp.set(v.pos.x, v.pos.y + v.h + .5, v.pos.z), icon('berry', 40), '#fff'); } else if (!v.b.hungry && (v.tick = (v.tick || 0) - dt) < 0) { v.tick = .8; if (P.distanceTo(v.pos) < 26) sfx({ chop: 'chop', mine: 'clink', farm: 'pluck', dig: 'clink', cook: 'pluck' }[st.job], { pos: v.pos, vol: .3 }); G.fx.burst(tmp.set((v.pos.x + st.pos.x) / 2, v.pos.y + .9, (v.pos.z + st.pos.z) / 2), { color: RES[res].color, n: 3, kind: st.job === 'farm' ? 'leaf' : st.job === 'cook' ? 'puff' : 'spark' }); }
          if (v.b.load > 0 && v.t > 5) { v.st = 'carry'; v.carry = makeRes(res); v.carry.position.y = v.h + .15; v.model.add(v.carry); sfx('pop', { pos: v.pos, vol: .5 }); v.anim.play('hop'); } }
        else if (v.st === 'carry') { speed = 3.4; state = 'carry'; const a = Math.atan2(v.pos.x - CHEST.x, v.pos.z - CHEST.z); if (go(v, CHEST.x + Math.sin(a) * 1.7, CHEST.z + Math.cos(a) * 1.7, speed, dt)) { const n = v.b.load; v.b.load = 0; v.model.remove(v.carry); v.carry = null; if (n) { G.addRes(res, n); pop(tmp.set(CHEST.x, H + 1.9, CHEST.z), '+' + n, RES[res].color); chestHop = .4; sfx('gather', { pos: chestPos, vol: .6 }); } v.st = 'goto'; } }
      } else { v.t -= dt; if (v.pet > 0) { v.pet -= dt; v.yaw = G.lerpAngle(v.yaw, Math.atan2(P.x - v.pos.x, P.z - v.pos.z), 1 - Math.exp(-8 * dt)); state = 'idle'; } else if (v.st === 'walk') { speed = 2.2; state = 'walk'; if (go(v, v.tgt.x, v.tgt.z, speed, dt) || v.t < -9) { v.st = 'idle'; v.t = 1 + Math.random() * 3; if (Math.random() < .4) v.anim.play(Math.random() < .5 ? 'hop' : 'cheer'); } } else if (v.st === 'sleep') { state = 'sleep'; if ((v.z = (v.z || 0) - dt) < 0) { v.z = 2.6; pop(tmp.set(v.pos.x, v.pos.y + v.h + .4, v.pos.z), icon('zzz', 34), '#fff'); } if (v.t < 0) { v.st = 'idle'; v.t = 2; } }
        else if (v.t < 0) { if (Math.random() < (G.env.isNight ? .5 : .13)) { v.st = 'sleep'; v.t = 8 + Math.random() * 10; } else { v.st = 'walk'; v.t = 0; const a = Math.random() * 6.283, r = 5 + Math.random() * 17; v.tgt.set(Math.cos(a) * r, 0, Math.sin(a) * r); } } }
      const g = Math.max(H, floorAt(v.pos.x, v.pos.z, v.pos.y)); v.pos.y += (g - v.pos.y) * (1 - Math.exp(-14 * dt)); v.model.position.copy(v.pos); v.model.rotation.y = v.yaw; v.anim.set(state); v.anim.update(dt, Math.min(1, speed / 5)); }
  }
  G.on('caught', d => { if (d?.buddy && d.buddy.at === 'box') d.buddy.fresh = 1; });

  // ---- hand gathering ----
  let swingT = 0, swing = null; const KICON = { tree: 'wood', rock: 'stone', bush: 'berry', crystal: 'gem' };
  function gatherUpdate(dt) { const P = G.player; swingT -= dt; if (swing && swingT < .22) { const n = swing; swing = null; again = hitNode(n) ? null : n; }
    if (again && swingT <= 0) { const n = again; again = null; if (Math.hypot(I.move.x, I.move.y) < .2 && !P.aiming && Math.hypot(n.x - P.pos.x, n.z - P.pos.z) < 5) startSwing(n); }
    if (P.aiming || swing) return; const n = W.nodeNear(P.pos.x, P.pos.z, P.ride ? 4.5 : 3.4); if (!n || Math.abs((n.y ?? P.pos.y) - P.pos.y) > 4) return; tmp.set(n.x, (n.y ?? P.pos.y) + 1.7, n.z); G.offer({ prio: 3, icon: n.res || KICON[n.kind], pos: n._v ||= tmp.clone(), hold: true, run: () => { if (swingT <= 0) startSwing(n); } }); }
  let again = null; // one press keeps swinging until it breaks, unless the child walks off
  function startSwing(n) { const P = G.player; swingT = .5; swing = n; if (!P.ride) { P.yaw = Math.atan2(n.x - P.pos.x, n.z - P.pos.z); P.anim.play('attack_bonk'); } else P.ride.anim.play('attack_bonk'); sfx('whoosh', { vol: .4 }); }
  function hitNode(n) { const broke = W.hitNode(n), res = n.res || KICON[n.kind]; sfx(n.kind === 'tree' ? 'chop' : n.kind === 'bush' ? 'pluck' : 'clink', { pitch: .9 + Math.random() * .25 }); I.rumble(.5, .3, 90); G.fx.shake(.08); tmp.set(n.x, (n.y ?? G.player.pos.y) + 1, n.z); const from = tmp.clone(); G.fx.burst(from, { color: RES[res].color, n: 8, kind: n.kind === 'tree' || n.kind === 'bush' ? 'leaf' : 'spark' }); const gem = res === 'gem'; for (let i = 0, c = broke ? (gem ? 2 : 3) : 1; i < c; i++) drop(res, 1, from); if (broke) { sfx('pop'); G.fx.burst(from, { color: '#fff', n: 10, kind: 'puff' }); G.emit('nodeBroke', { node: n, res }); } return broke; }

  // ---- toys and rides ----
  let ride = null, toyT = 0; function startRide(dur, f, end) { const P = G.player; ride = { t: 0, dur, f, end }; G.mode = 'cut'; P.vel.set(0, 0, 0); I.eatAll(); }
  function rideUpdate(dt) { const P = G.player, r = ride; r.t += dt; const u = Math.min(1, r.t / r.dur); r.f(u, r.t); P.model.position.copy(P.pos); P.model.rotation.set(0, P.yaw, 0); if (u >= 1 || (r.t > .4 && I.pressed('B'))) { ride = null; toyT = .5; G.mode = 'play'; I.eatAll(); P.model.rotation.set(0, P.yaw, 0); P.onGround = false; r.end?.(); P.anim.set('idle'); unstick(); } }
  const wrld = (p, lx, lz, o) => { const c = Math.cos(p.r * Math.PI / 2), s = Math.sin(p.r * Math.PI / 2); o.x = p.x + lx * c + lz * s; o.z = p.z - lx * s + lz * c; return o; };
  function toy(p) { const P = G.player, y = wy(p); if (p.pid === 'slide') { const h = heights('slide'), m = (HN - 1) / 2; let best = 0, bi = 0, ax = 'z', a0 = 0, a1 = 0; const line = (axis, i) => axis === 'z' ? h[i * HN + m] : h[m * HN + i]; for (const axis of ['z', 'x']) for (let i = 0; i < HN; i++) if (line(axis, i) > best + .01) { best = line(axis, i); bi = i; ax = axis; } const hi = (bi / (HN - 1) - .5) * 3.92, dir = hi > 0 ? -1 : 1, pt = v => ax === 'z' ? wrld(p, 0, v, P.pos) : wrld(p, v, 0, P.pos); const yaw = p.r * Math.PI / 2 + (ax === 'z' ? (dir > 0 ? 0 : Math.PI) : (dir > 0 ? Math.PI / 2 : -Math.PI / 2)); let whee = false; P.yaw = yaw; startRide(1.9, u => { if (u < .42) { const k = u / .42; pt(hi - dir * .5 * (1 - k)); P.pos.y = y + best * k; P.anim.set('walk'); } else { const k = ((u - .42) / .58) ** 1.6, v = hi + (dir * 2.7 - hi) * k; if (!whee) { whee = true; sfx('whoosh'); G.say('Wheee!'); } pt(v); const i = G.clamp(Math.round((v / 3.92 + .5) * (HN - 1)), 0, HN - 1); P.pos.y += (y + (Math.abs(v) < 1.96 ? line(ax, i) : 0) + .1 - P.pos.y) * .5; P.anim.set('sit'); } }, () => { P.vel.set(Math.sin(yaw) * 6, 3, Math.cos(yaw) * 6); P.anim.play('cheer'); G.fx.burst(P.pos, { color: '#ffcf33', n: 12, kind: 'star' }); }); }
    else if (p.pid === 'swing') { P.yaw = p.r * Math.PI / 2; G.say('Wheee!'); startRide(5, (u, t) => { const a = Math.sin(t * 2.6) * .75 * Math.min(1, t) * (u > .85 ? (1 - u) / .15 : 1); wrld(p, 0, Math.sin(a) * 1.9, P.pos); P.pos.y = y + 2.55 - Math.cos(a) * 1.95 - .2; P.anim.set('sit'); const m = solo.get(p.id)?.userData.moving; if (m) m.rotation.x = -a; }, () => { const m = solo.get(p.id)?.userData.moving; if (m) m.rotation.x = 0; wrld(p, 0, 2.6, P.pos); P.pos.y = y + .3; }); }
    else if (p.pid === 'balloon') { const g = solo.get(p.id), m = g?.userData.moving, m0 = m?.position.clone(), tk = m?.userData.tick; if (m) m.userData.tick = null; G.say('Up, up, up!'); sfx('whoosh'); startRide(11, (u, t) => { const k = Math.sin(Math.PI * u) ** .7 * 22; P.pos.set(p.x, y + .45 + k, p.z); if (m) m.position.y = m0.y + k; P.anim.set(u > .3 && u < .7 ? 'cheer' : 'idle'); P.yaw += dtNow * .25; P.camYaw += dtNow * .35; }, () => { if (m) { m.position.copy(m0); m.userData.tick = tk; } P.pos.set(p.x, y + .2, p.z + 2.4); }); } }
  let dtNow = 0;
  function nap(p) { if (p) { G.player.pos.set(p.x, wy(p) + .7, p.z + 1.6); } G.player.nap(); }
  G.on('nap', () => { napWait = 1.75; }); let napWait = 0;
  function napUpdate(dt) { if (napWait > 0 && (napWait -= dt) <= 0) { for (const b of S.buddies) b.hp = statsAt(BY_ID[b.sp], b.lvl).hp; try { G.env.time = 7; } catch {} G.emit('healed', {}); G.say('Good morning!'); } }

  // ---- what X does near home things ----
  function offers(dt) {
    const P = G.player, p = P.pos; if (Math.abs(p.x) > 100 || Math.abs(p.z) > 100) return; toyT -= dt;
    if (Math.hypot(p.x - CHEST.x, p.z - CHEST.z) < 3 && S.buddies.length && S.res.treat > 0) G.offer({ prio: 5, icon: 'treat', pos: chestTop, run: openFeed });
    let bs = null, bd = 4.6; for (const s of stationsC) { const d = Math.hypot(p.x - s.pos.x, p.z - s.pos.z); if (d < bd) { bd = d; bs = s; } } if (bs) G.offer({ prio: bs.workers.length ? 4 : 6, icon: bs.job, pos: bs.top ||= bs.pos.clone().setY(bs.pos.y + 2.6), run: () => openAssign(bs) });
    if (S.pieces.length) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.at(snap(p.x) + i * 4, snap(p.z) + j * 4)) { const id = q.pid; if (id !== 'bed' && id !== 'campfire' && id !== 'slide' && id !== 'swing' && id !== 'balloon' && id !== 'trampoline') continue; const d = Math.hypot(p.x - q.x, p.z - q.z), y = wy(q); if (Math.abs(p.y - y) > 2.2) continue; if (id === 'trampoline') { if (d < 1.7 && P.onGround && !P.ride && P.vel.y <= 0 && p.y > y + .1) { P.vel.y = I.down('A') ? 19 : 15; P.onGround = false; sfx('jump', { pitch: 1.3 }); P.anim.play('jump'); popIt(q, .3); redraw(id); I.rumble(.3, .5, 90); } continue; }
      if (d < 3.3 && !P.ride && toyT <= 0) { const o = run(q); o.v ||= V(q.x, y + 2.3, q.z); G.offer(id === 'bed' ? { prio: 5, icon: 'zzz', pos: o.v, run: () => nap(q) } : id === 'campfire' ? { prio: 2, icon: 'treat', pos: o.v, run: openFeed } : { prio: 4, icon: id === 'balloon' ? 'fly' : id, pos: o.v, run: () => toy(q) }); } }
    let bv = null, d0 = 2.6; for (const v of vis.values()) { const d = Math.hypot(p.x - v.pos.x, p.z - v.pos.z); if (d < d0 && !(v.pet > 0)) { d0 = d; bv = v; } } if (bv && !P.ride) G.offer({ prio: 1, icon: 'heart', pos: (bv.top ||= V()).set(bv.pos.x, bv.pos.y + bv.h + .7, bv.pos.z), run: () => { bv.pet = 1.8; if (bv.st === 'sleep') bv.st = 'idle'; bv.anim.play('cheer'); G.audio.cry(bv.b.sp); G.fx.burst(tmp.set(bv.pos.x, bv.pos.y + bv.h, bv.pos.z), { color: '#ff6fa5', n: 10, kind: 'heart' }); I.rumble(.2, .3, 120); G.emit('petted', { buddy: bv.b }); } });
  }
  const chestTop = V(CHEST.x, H + 2.3, CHEST.z);

  function update(dt) {
    dtNow = dt; sync(); const first = playT === 0; playT += dt;
    if (first) { const s = S.baseT ? Math.min(7200, (Date.now() - S.baseT) / 1000) : 0; if (s > 60) { const got = away(s); setTimeout(() => S === G.S && 0); pending = got; } } if (pending && playT > .8) { shower(pending); pending = null; } S.baseT = Date.now();
    if (ride) rideUpdate(dt); if (pk) pickUpdate(dt); else if (G.mode === 'build') buildUpdate(dt); else if (G.mode === 'play') { if (I.pressed('UP')) openBuild(); else { gatherUpdate(dt); offers(dt); squeeze(dt); } }
    napUpdate(dt); workersUpdate(dt); itemsUpdate(dt); chunkUpdate(dt); if (S.pieces.length) { cutaway(dt); let d = null; for (const p of popping) { const r = rt.get(p.id); if (r?.pop > 0) { r.pop = Math.max(0, r.pop - dt); (d ||= new Set()).add(p.pid); } if (!(r?.pop > 0)) popping.delete(p); } if (d) for (const pid of d) redraw(pid); }
    for (const st of stationsC) { const m = solo.get(st.id)?.userData.moving; if (m && crew(st).length) { if (!m.userData.tick) m.rotation.y += dt * 2; } } for (const [id, g] of solo) { const m = g.userData.moving; if (m?.userData.tick) m.userData.tick(dt); } if (chestHop > 0) { chestHop -= dt; const k = Math.max(0, chestHop / .4); chest.scale.set(1 + Math.sin(k * 9) * .12 * k, 1 - Math.sin(k * 9) * .16 * k, 1 + Math.sin(k * 9) * .12 * k); }
  }
  let pending = null; sync();
  return { update, openBuild, closeBuild, stations: () => stationsC, collide, floorAt, openAssign, openFeed, setPick, drop, get picking() { return pk; }, get plan() { return plan; }, get pick() { return G.mode === 'build' ? curPid() : null; }, chest: chestPos, cost: pid => DEF[pid].cost, home: H, heights, workers: vis, away, place: () => (aim(), place()), get grid() { return grid; } };
}
