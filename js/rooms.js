// "Rooms": one press puts down a whole finished room. Works out which ordinary pieces a set of rooms needs, so rooms side by side open into each other and rooms on top make storeys.
import * as THREE from 'three';
import { makePiece as make, ghostTint } from './props.js';
export const ROOM = { room: 0, c_room: 1 }, MAXROOM = 5;
const SX = [0, 1, 0, -1], SZ = [1, 0, -1, 0], key = (x, z, y) => x + ',' + z + ',' + y;
// rooms: [{x,z,y,c:1 castle|0 house,d:door side}]; doorAt(x,z) = the child already put a door on that edge. Returns the wanted pieces
export function piecesFor(rooms, doorAt = () => false) {
  const R = new Map(rooms.map(r => [key(r.x, r.z, r.y), r])), at = (x, z, y) => R.get(key(x, z, y)), out = [], put = (pid, x, z, y, r = 0) => out.push({ pid, x, z, y, r }), edges = new Map();
  for (const r of rooms) { const up = at(r.x, r.z, r.y + 1); put(r.c ? 'c_floor' : 'floor', r.x, r.z, r.y); if (!up) put(r.c ? 'c_floor' : 'roof', r.x, r.z, r.y + 1);
    for (let s = 0; s < 4; s++) { const nx = r.x + SX[s] * 4, nz = r.z + SZ[s] * 4, x = r.x + SX[s] * 2, z = r.z + SZ[s] * 2, n = at(nx, nz, r.y);
      if (!n) { const plain = s === 2 && r.d !== 2 || (s & 1) && ((r.x + r.z) / 4 & 1); const p = { pid: (r.c ? 'c_' : '') + (plain ? 'wall' : 'window'), x, z, y: r.y, r: s }; out.push(p); edges.set(r.x + ',' + r.z + ',' + r.y + ',' + s, p); }
      if (r.c && !up && !at(nx, nz, r.y + 1) && !(n && n.c)) put('c_top', x, z, r.y + 1, s); } }
  // every joined-up group of ground rooms gets one door, on the side the child was standing
  const seen = new Set(); for (const r0 of rooms) if (!r0.y && !seen.has(r0)) { const g = [r0]; seen.add(r0); let has = false, best = null, spare = null;
    for (let i = 0; i < g.length; i++) { const r = g[i]; for (let s = 0; s < 4; s++) { const n = at(r.x + SX[s] * 4, r.z + SZ[s] * 4, 0); if (n) { if (!seen.has(n)) { seen.add(n); g.push(n); } continue; } const e = { r, s }; if (doorAt(r.x + SX[s] * 2, r.z + SZ[s] * 2)) has = true; if (s === r.d) best ||= e; else if (!spare || s === 0) spare ||= e; } }
    const e = best || spare; if (!has && e) edges.get(e.r.x + ',' + e.r.z + ',0,' + e.s).pid = e.r.c ? 'c_gate' : 'door'; }
  return out;
}
// models: ordinary pieces, or a small finished building for the picture and the ghost
export function makePiece(pid, ghost) {
  if (!(pid in ROOM)) return make(pid, ghost); const g = new THREE.Group();
  for (const p of piecesFor([{ x: 0, z: 0, y: 0, c: ROOM[pid], d: 0 }])) { const m = make(p.pid); m.position.set(p.x, p.y * 3, p.z); m.rotation.y = p.r * Math.PI / 2; g.add(m); }
  if (ghost) ghostTint(g, true); return g;
}
