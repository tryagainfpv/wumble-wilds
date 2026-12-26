// Shared cel look. Every lit surface uses these so light, fog and shadow match.
import * as THREE from 'three';
const ramp = new THREE.DataTexture(new Uint8Array([150, 215, 255, 255]), 4, 1, THREE.RedFormat);
ramp.minFilter = ramp.magFilter = THREE.NearestFilter; ramp.needsUpdate = true;
export const RAMP = ramp;
export const toon = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: ramp, ...o });
let vc; export const toonVC = (o) => o ? new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp, ...o }) : (vc ||= new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: ramp }));
// paint a geometry one colour so it can be merged
export function paint(geo, color) { const c = new THREE.Color(color), n = geo.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3); geo.setAttribute('color', new THREE.BufferAttribute(a, 3)); return geo; }
// merge painted geometries (position, normal, color)
export function merge(list) {
  const gs = list.map(g => g.index ? g.toNonIndexed() : g); let n = 0; for (const g of gs) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const k of ['position', 'normal', 'color']) { const a = new Float32Array(n * 3); let o = 0; for (const g of gs) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, 3)); }
  return out;
}
