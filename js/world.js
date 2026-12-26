// The island as plain data: heights, biomes, paths, plants, caves, big props. No drawing here (env.js draws it). Owner: world
import { REGIONS, CAVES, SPECIES, BIOMES } from './data.js';
export const N = 2048, CELL = 3, HALF = N * CELL / 2, TC = 32, TN = Math.ceil(2 * HALF / TC);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function makeNoise(seed) {
  const r = rng(seed), p = new Uint8Array(512), gx = new Float32Array(256), gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) { p[i] = i; const a = r() * Math.PI * 2; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
  for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0, t = p[i]; p[i] = p[j]; p[j] = t; } for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const n = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = p[X + p[Y]], b = p[(X + 1 & 255) + p[Y]], c = p[X + p[Y + 1]], d = p[(X + 1 & 255) + p[Y + 1]];
    const A = gx[a] * fx + gy[a] * fy, B = gx[b] * (fx - 1) + gy[b] * fy, C = gx[c] * fx + gy[c] * (fy - 1), D = gx[d] * (fx - 1) + gy[d] * (fy - 1); return (A + (B - A) * u + ((C + (D - C) * u) - (A + (B - A) * u)) * v) * 1.5; };
  n.fbm = (x, y, o) => { let s = 0, a = .5, f = 1; for (let i = 0; i < o; i++) { s += a * n(x * f + i * 17.3, y * f - i * 9.1); a *= .5; f *= 2.03; } return s; }; return n;
}
export const BI = Object.keys(BIOMES); const bi = Object.fromEntries(BI.map((b, i) => [b, i]));
const nA = makeNoise(4021), nB = makeNoise(77), nC = makeNoise(913), BOSS = SPECIES.filter(s => s.boss), VX = 1950, VZ = -1900;
export const HOME_Y = 7, CRATER_Y = 118;
// ---- things you can collect. t = index. kind, res, hits, collision radius (x scale)
export const OBJ = [
  { n: 'round', kind: 'tree', res: 'wood', hits: 3, r: .55, h: 7 }, { n: 'pine', kind: 'tree', res: 'wood', hits: 3, r: .5, h: 9 }, { n: 'blossom', kind: 'tree', res: 'wood', hits: 3, r: .45, h: 6 },
  { n: 'palm', kind: 'tree', res: 'wood', hits: 3, r: .4, h: 7 }, { n: 'cactus', kind: 'tree', res: 'wood', hits: 3, r: .6, h: 4 }, { n: 'spooky', kind: 'tree', res: 'wood', hits: 3, r: .5, h: 6 },
  { n: 'snowpine', kind: 'tree', res: 'wood', hits: 3, r: .5, h: 9 }, { n: 'char', kind: 'tree', res: 'wood', hits: 3, r: .45, h: 5 },
  { n: 'bush', kind: 'bush', res: 'berry', hits: 1, r: .5, h: 1.3 }, { n: 'rock', kind: 'rock', res: 'stone', hits: 3, r: .95, h: 1.4 }, { n: 'crystal', kind: 'crystal', res: 'gem', hits: 3, r: .7, h: 2.2 },
];
const T = Object.fromEntries(OBJ.map((o, i) => [o.n, i]));
// ---- paths: a child can follow one from home to every region. to = lantern colour
const PATHS = [
  { to: 'forest', p: [[0, 0], [-180, 30], [-480, -30], [-820, 60], [-1150, 130], [-1500, 250]] },
  { to: 'cave', p: [[-1500, 250], [-1720, 60], [-1840, -160], [-1900, -330], [-1900, -550]] },
  { to: 'lake', p: [[0, 0], [170, -60], [330, -190], [480, -330], [585, -470]] },
  { to: 'cave', p: [[0, 0], [60, -190], [130, -430], [240, -700], [330, -840], [330, -1000]] },
  { to: 'mountain', p: [[0, 0], [-90, -200], [-150, -480], [-330, -800], [-520, -1080], [-420, -1330], [-250, -1480], [-350, -1650]] },
  { to: 'snow', p: [[-350, -1650], [-500, -1760], [-520, -1920], [-680, -2020], [-760, -2170], [-950, -2250]] },
  { to: 'beach', p: [[0, 0], [30, 200], [90, 420], [-40, 700], [20, 980], [170, 1300], [120, 1650], [220, 1980], [250, 2270]] },
  { to: 'cave', p: [[-40, 700], [-230, 830], [-440, 950], [-650, 950]] },
  { to: 'desert', p: [[0, 0], [190, 80], [430, 160], [800, 300], [1150, 560], [1500, 760], [1800, 960], [2050, 1050]] },
  { to: 'desert', p: [[1500, 760], [1800, 640], [2100, 560], [2350, 350]] },
  { to: 'cave', p: [[800, 300], [1080, 200], [1350, -40], [1540, -150], [1700, -150]] },
  { to: 'spooky', p: [[0, 0], [-160, 150], [-420, 360], [-800, 560], [-1200, 880], [-1560, 1220], [-1950, 1550]] },
  { to: 'volcano', p: [[585, -470], [560, -760], [760, -1060], [1120, -1180], [1450, -1290], [1660, -1480], [1590, -1760], [1640, -2020], [1790, -2120], [1890, -2030], [1950, -1900]] },
];
const RIVER = [[1380, -560], [1600, -720], [1850, -900], [2150, -860], [2400, -960], [2700, -900], [3050, -960]];
const PONDS = [[190, -165, 27], [1690, 1190, 42], [-1650, 1650, 30], [-1500, 1330, 24], [-250, 420, 24], [-1080, 330, 26], [430, 1750, 40], [-330, 1700, 34], [-1290, -150, 22]];
const ISLES = [[840, -640, 52, 7], [1190, -650, 44, 6], [1130, -330, 40, 6], [860, -350, 30, 4], [1010, -760, 24, 3.5]];
// cave door directions (radians, 0 = +x, 90 deg = +z). Every cave has a front and a back door
export const DOORS = [[Math.PI / 2, -Math.PI / 2 - .5], [Math.PI / 2, -.35], [Math.PI, .45], [0, Math.PI * .8]];
export const DOORW = 9.5, DOORH = 11, WALL = 15;

export async function initWorld(G, progress) {
  const tick = async p => { await progress?.(p); };
  const H = new Float32Array(N * N), PD = new Float32Array(N * N).fill(99), CN = 513, CC = 2 * HALF / 512; // coarse 12 m
  const reg = REGIONS.map(r => ({ ...r, i: bi[r.biome] })), nr = reg.length, ra = new Float32Array(nr);
  const coarse = new Float32Array(CN * CN), Bm = new Uint8Array(CN * CN);
  const seaDist = (x, z) => { const a = Math.atan2(z, x); return Math.min(Math.max(2660 + 250 * nA(Math.cos(a) * 2.6 + 4, Math.sin(a) * 2.6) + 110 * nB(x / 330, z / 330) - Math.hypot(x, z), 330 + 50 * nB(x / 200, z / 200) - Math.hypot(x - VX, z - VZ), 420 + 50 * nB(x / 200, z / 200) - Math.hypot(x + 1950, z - 1550), 400 - Math.hypot(x + 950, z + 2250)), Math.hypot(x - 160, z - 2720) - 425 + 26 * nB(x / 150, z / 150)); };
  const ridge = (x, z, o) => { let s = 0, a = .55, f = 1; for (let i = 0; i < o; i++) { const v = 1 - Math.abs(nC(x * f + i * 7.7, z * f - i * 3.1)) * 1.7; s += a * v * v; a *= .45; f *= 2.1; } return s; };
  const segD = (x, z, L) => { let b = 1e9; for (let i = 0; i < L.length - 1; i++) { const [ax, az] = L[i], [bx, bz] = L[i + 1], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(x - ax - dx * t, z - az - dz * t); if (d < b) b = d; } return b; };
  const land = (b, x, z) => { switch (b) {
    case 'forest': return 13 + 17 * nA.fbm(x / 420, z / 420, 2) + 3 * nB(x / 95, z / 95);
    case 'lake': return 5 + 5 * nA(x / 260, z / 260);
    case 'beach': return 2.6 + 2.2 * nA(x / 170, z / 170) + 1.1 * nB(x / 48, z / 48);
    case 'desert': { const t = (x * .8 + z * .6) / 105 + 1.5 * nA(x / 330, z / 330), f = t - Math.floor(t), d = f < .72 ? ss(0, .72, f) : 1 - ss(.72, 1, f), m = nC.fbm(x / 360 + 5, z / 360, 2);
      return 9 + 6 * nA(x / 500, z / 500) + 8 * d * ss(-.35, .2, nB(x / 260, z / 260)) + 24 * ss(.17, .225, m) + 17 * ss(.3, .34, m); }
    case 'spooky': return 6 + 11 * nA.fbm(x / 250, z / 250, 2) + 3.6 * nB(x / 62, z / 62);
    case 'mountain': return 34 + 440 * Math.pow(ridge(x / 760, z / 760, 3), 1.7);
    case 'snow': return 104 + 640 * Math.pow(ridge(x / 640 + 3, z / 640, 3), 1.6);
    case 'volcano': { const d = Math.hypot(x - VX, z - VZ), a = Math.atan2(z - VZ, x - VX), g = nB(Math.cos(a) * 4 + 9, Math.sin(a) * 4); const cone = 14 + 158 * Math.exp(-Math.max(0, d - 108) / (215 + 40 * g)) + g * 16 * ss(130, 300, d) * ss(760, 400, d);
      return lerp(CRATER_Y, cone, ss(66, 104, d)); }
    default: { const k = ss(120, 420, Math.hypot(x, z)); const v = nA.fbm(x / 330, z / 330, 2), w = nB(x / 125, z / 125); return 9 + 11 * v + 2.2 * w + k * (6 + 24 * ss(-.12, .42, v) + 11 * ss(-.1, .7, w)); } } };
  let lastB = 0;
  const macro = (x, z) => {
    const wx = x + 190 * nA(x / 520, z / 520) + 60 * nB(x / 170, z / 170), wz = z + 190 * nA(x / 520 + 50, z / 520) + 60 * nB(x / 170 + 50, z / 170); let m = 1e9;
    for (let i = 0; i < nr; i++) { const r = reg[i]; let q = Math.hypot(wx - r.x, wz - r.z) / r.r; if (r.biome === 'lake' && q > 1.12) q += (q - 1.12) * 6; if (r.biome === 'plains') q = Math.min(q, Math.hypot(x, z) / 330); if (r.biome === 'volcano') q = Math.min(q * 1.22, Math.hypot(x - VX, z - VZ) / 480); if (r.biome === 'snow') q *= .78; if (r.biome === 'beach' && z < 1700) q *= 1.25; if (r.biome === 'spooky') q *= .95; ra[i] = q; if (q < m) { m = q; lastB = r.i; } }
    let s = 0, h = 0; for (let i = 0; i < nr; i++) { const w = Math.exp(-13 * (ra[i] - m)); if (w > .015) { s += w; h += w * land(reg[i].biome, x, z); } } h /= s;
    // lake bowl, isles, river, ponds
    const ld = Math.hypot((x - 1000) * .95, z + 500) + 60 * nA(x / 210 + 9, z / 210) + 14 * nB(x / 50, z / 50); h = lerp(-6.2, h, ss(330, 455, ld));
    for (const [ix, iz, r, y] of ISLES) { const d = Math.hypot(x - ix, z - iz) + 6 * nB(x / 22, z / 22); if (d < r) h = Math.max(h, lerp(y, -5, ss(0, r, d))); }
    if (x > 1250) { const d = segD(x, z, RIVER) + 8 * nB(x / 60, z / 60); h = lerp(Math.min(h, -2.4), h, ss(10, 62, d)); }
    for (const [px, pz, r] of PONDS) { const d = Math.hypot(x - px, z - pz) + r * .2 * nB(x / 20, z / 20); if (d < r * 3) h = lerp(-1.7, h, ss(r * .55, r * (h > 8 ? 2.8 : 1.9), d)); }
    // the sea
    const sd = seaDist(x, z), hard = lastB === bi.mountain || lastB === bi.snow || lastB === bi.volcano; if ((!hard && sd < 85 && h < 9) || sd < 0) lastB = bi.beach;
    for (const b of BOSS) if (b.biomes[0] !== 'cave' && (x - b.x) ** 2 + (z - b.z) ** 2 < 14400) lastB = bi[b.biomes[0]]; if (sd < 420) h = sd < 0 ? Math.max(-14, sd * .05) : lerp(Math.min(h, sd * .028), h, ss(24, hard ? 190 : 300, sd));
    return h; };
  // flat places: home, boss lairs, caves
  const flats = [{ x: 0, z: 0, r0: 94, r1: 190, y: HOME_Y }];
  for (const b of BOSS) if (b.id !== 'b_gemgolem') flats.push({ x: b.x, z: b.z, r0: 30, r1: b.id === 'b_volcadragon' ? 48 : 95, y: { b_tidalord: -5.5, b_shellking: -.55, b_volcadragon: CRATER_Y, b_stormroc: 92, b_frostmammoth: 150 }[b.id] });
  CAVES.forEach(c => flats.push({ x: c.x, z: c.z, r0: c.r + 26, r1: c.r + 120 }));
  for (const f of flats) if (f.y === undefined) f.y = clamp(macro(f.x, f.z), 4, 60);
  for (let j = 0; j < CN; j++) { const z = j * CC - HALF; for (let i = 0; i < CN; i++) { const x = i * CC - HALF; let h = macro(x, z); const b = lastB; for (const f of flats) { const d = Math.hypot(x - f.x, z - f.z); if (d < f.r1) h = lerp(f.y, h, ss(f.r0, f.r1, d)); } coarse[j * CN + i] = h; Bm[j * CN + i] = b; } if (j % 128 === 0) await tick(.35 * j / CN); }
  // smooth upsample plus small bumps
  const cw = new Float32Array(16); for (let k = 0; k < 4; k++) { const t = k / 4, t2 = t * t, t3 = t2 * t; cw[k * 4] = (1 - 3 * t + 3 * t2 - t3) / 6; cw[k * 4 + 1] = (4 - 6 * t2 + 3 * t3) / 6; cw[k * 4 + 2] = (1 + 3 * t + 3 * t2 - 3 * t3) / 6; cw[k * 4 + 3] = t3 / 6; }
  const row = new Float32Array(CN);
  for (let j = 0; j < N; j++) { const cj = j >> 2, kj = (j & 3) * 4, z = j * CELL - HALF;
    for (let i = 0; i < CN; i++) { let s = 0; for (let q = 0; q < 4; q++) s += cw[kj + q] * coarse[clamp(cj - 1 + q, 0, CN - 1) * CN + i]; row[i] = s; }
    for (let i = 0; i < N; i++) { const ci = i >> 2, ki = (i & 3) * 4; let h = cw[ki] * row[ci ? ci - 1 : 0] + cw[ki + 1] * row[ci] + cw[ki + 2] * row[Math.min(ci + 1, CN - 1)] + cw[ki + 3] * row[Math.min(ci + 2, CN - 1)]; const x = i * CELL - HALF;
      if (h > -4) { let a = .5; if (h > 40) a = Math.min(3.6, .5 + (h - 40) * .05); h += a * nB(x / 31, z / 31) + a * .4 * nC(x / 12, z / 12); } H[j * N + i] = h; }
    if (j % 512 === 0) await tick(.35 + .15 * j / N); }
  for (const f of flats) { const R = f.r0 + 14, i0 = Math.floor((f.x - R + HALF) / CELL), j0 = Math.floor((f.z - R + HALF) / CELL), n = Math.ceil(2 * R / CELL) + 1; for (let j = j0; j <= j0 + n; j++) for (let i = i0; i <= i0 + n; i++) { const d = Math.hypot(i * CELL - HALF - f.x, j * CELL - HALF - f.z); if (d < R) H[j * N + i] = lerp(f.y, H[j * N + i], ss(f.r0 - 4, R, d)); } }
  const height0 = (x, z) => { let u = (x + HALF) / CELL, v = (z + HALF) / CELL; if (!(u > 0 && v > 0 && u < N - 1.01 && v < N - 1.01)) return -14; const i = u | 0, j = v | 0, k = j * N + i; u -= i; v -= j; const a = H[k] + (H[k + 1] - H[k]) * u, b = H[k + N] + (H[k + N + 1] - H[k + N]) * u; return a + (b - a) * v; };
  // ---- paths: smooth line, limited steepness, then shape the land to it
  const PY = new Float32Array(N * N), PW = new Float32Array(N * N), PR = new Uint8Array(N * N).fill(84), paths = [], G0 = .17;
  const nearPath = (x, z) => { let b = 25, y = null; for (const p of paths) for (const q of p.pts) { const d = Math.hypot(q[0] - x, q[2] - z); if (d < b) { b = d; y = q[1]; } } return y; };
  for (const P of PATHS) { const L = P.p, pts = [], z0 = L[0], z1 = L.at(-1);
    for (let i = 0; i < L.length - 1; i++) { const a = L[Math.max(0, i - 1)], b = L[i], c = L[i + 1], d = L[Math.min(L.length - 1, i + 2)], n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 4); for (let k = 0; k < n; k++) { const t = k / n, f = q => .5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t), x = f(0), z = f(1), e = ss(0, 120, Math.hypot(x - z1[0], z - z1[1])) * ss(0, 120, Math.hypot(x - z0[0], z - z0[1])); pts.push([x + 9 * e * nB(x / 60, z / 60), 0, z + 9 * e * nB(x / 60 + 40, z / 60)]); } }
    pts.push([z1[0], 0, z1[1]]); const n = pts.length, y = pts.map(p => Math.max(height0(p[0], p[2]), P.to === 'beach' && p[2] > 2000 ? -.6 : 1.3)), s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][2] - pts[i - 1][2]));
    const y0 = nearPath(z0[0], z0[1]) ?? y[0], y1 = height0(z1[0], z1[1]), g = Math.max(G0, Math.abs(y1 - y0) / s[n - 1] * 1.15), up = [...y], lo = [...y];
    for (let i = 1; i < n; i++) { const d = g * (s[i] - s[i - 1]); up[i] = Math.max(up[i], up[i - 1] - d); lo[i] = Math.min(lo[i], lo[i - 1] + d); } for (let i = n - 2; i >= 0; i--) { const d = g * (s[i + 1] - s[i]); up[i] = Math.max(up[i], up[i + 1] - d); lo[i] = Math.min(lo[i], lo[i + 1] + d); }
    for (let i = 0; i < n; i++) pts[i][1] = clamp((up[i] + lo[i]) / 2, Math.max(y0 - g * s[i], y1 - g * (s[n - 1] - s[i])), Math.min(y0 + g * s[i], y1 + g * (s[n - 1] - s[i])));
    for (const q of pts) { const lim = Math.max(0, Math.hypot(q[0], q[2]) - 94) * .3; q[1] = clamp(q[1], HOME_Y - lim, HOME_Y + lim); } // paths stay level on the home plateau: it is for building
    paths.push({ to: P.to, pts });
    const R = /mountain|snow|volcano/.test(P.to) ? 170 : 84, rc = Math.ceil(R / CELL); for (const p of pts) { const ci = Math.round((p[0] + HALF) / CELL), cj = Math.round((p[2] + HALF) / CELL); for (let j = Math.max(0, cj - rc); j <= Math.min(N - 1, cj + rc); j++) for (let i = Math.max(0, ci - rc); i <= Math.min(N - 1, ci + rc); i++) { const dx = i * CELL - HALF - p[0], dz = j * CELL - HALF - p[2], d2 = dx * dx + dz * dz; if (d2 > R * R) continue; const k = j * N + i, w = 1 / ((d2 + 6) * (d2 + 6)); if (R > PR[k]) PR[k] = R; PW[k] += w; PY[k] += w * p[1]; if (d2 < PD[k] * PD[k]) PD[k] = Math.sqrt(d2); } } }
  for (let k = 0; k < N * N; k++) if (PW[k] > 0) { const y = PY[k] / PW[k], dh = Math.abs(y - H[k]); H[k] = lerp(y, H[k], ss(4, Math.min(13 + 2.1 * dh, PR[k] - 3), PD[k])); }
  for (let j = Math.floor((HALF - 106) / CELL); j * CELL - HALF < 106; j++) for (let i = Math.floor((HALF - 106) / CELL); i * CELL - HALF < 106; i++) { const d = Math.hypot(i * CELL - HALF, j * CELL - HALF); if (d < 106) H[j * N + i] = lerp(HOME_Y, H[j * N + i], ss(88, 106, d)); }
  await tick(.65);
  // ---- caves: a hill with a hollow inside and two arched doors
  const caves = CAVES.map((c, i) => ({ ...c, y: height0(c.x, c.z), ro: c.r + WALL, top: 15 + c.r * .3, doors: DOORS[i], i }));
  const wrap = q => { q %= 6.2831853; return q > Math.PI ? q - 6.2831853 : q < -Math.PI ? q + 6.2831853 : q; };
  const arch = (c, a) => { let best = 0; for (const d of c.doors) { const q = wrap(a - d); if (Math.abs(q) > 1.2) continue; const s = Math.abs(Math.sin(q) * (c.r + WALL * .5)) / DOORW; if (s < 1) best = Math.max(best, DOORH * Math.sqrt(1 - s * s * s * s)); } return best; };
  // roof underside and hill top at radius r (metres) and angle a, above the cave floor
  const roofIn = (c, a, r) => { const t = clamp(r / c.r, 0, 1); return Math.max((c.top - 3.5) * Math.pow(1 - Math.pow(t, 3.2), .55) * (1 + .1 * nB(Math.cos(a) * r / 13 + 3, Math.sin(a) * r / 13)), arch(c, a)); };
  const roofOut = (c, a, r) => { const t = clamp(r / (c.ro + 1), 0, 1), d = (c.top + 3) * Math.pow(1 - Math.pow(t, 3), .62) * (1 + .2 * nC(Math.cos(a) * 1.6 + c.i * 9, Math.sin(a) * 1.6) * t) + 3 * nB(Math.cos(a) * r / 17, Math.sin(a) * r / 17) * (1 - t * t); return Math.max(d, roofIn(c, a, r) + 2.2 * (1 - ss(.9, 1, t)), 0); };
  const caveAt = (x, z) => { for (let i = 0; i < 4; i++) { const c = caves[i], dx = x - c.x, dz = z - c.z; if (dx * dx + dz * dz < c.ro * c.ro) return c; } return null; };
  // ceiling(x,z,y): give y so that being on top of the hill does not count as being under it
  const ceiling = (x, z, y) => { const c = caveAt(x, z); if (!c) return Infinity; const r = Math.hypot(x - c.x, z - c.z), a = Math.atan2(z - c.z, x - c.x); if (y !== undefined && y > c.y + roofOut(c, a, r) - 3 && y > c.y + 6) return Infinity; return c.y + (r < c.r ? roofIn(c, a, r) : Math.max(3, arch(c, a))); };
  const top = (x, z) => { const c = caveAt(x, z); return c ? c.y + roofOut(c, Math.atan2(z - c.z, x - c.x), Math.hypot(x - c.x, z - c.z)) : -Infinity; };
  // height(x,z) = the ground. height(x,z,y) also lets you stand on a cave hill if y is above its roof
  const height = (x, z, y) => { const h = height0(x, z); if (y !== undefined && y > h + 6) { const t = top(x, z); if (t > h && y > t - 3) return t; } return h; };
  const normal = (x, z, o) => { const e = 1.5, a = height0(x - e, z) - height0(x + e, z), b = height0(x, z - e) - height0(x, z + e), c = 2 * e, l = 1 / Math.sqrt(a * a + b * b + c * c); o.x = a * l; o.y = c * l; o.z = b * l; return o; };
  const slopeY = (x, z) => { const a = (height0(x + 2, z) - height0(x - 2, z)) / 4, b = (height0(x, z + 2) - height0(x, z - 2)) / 4; return 1 / Math.sqrt(1 + a * a + b * b); };
  const biomeI = (x, z) => { if (caveAt(x, z)) return bi.cave; const i = clamp(Math.round((x + HALF) / CC), 0, CN - 1), j = clamp(Math.round((z + HALF) / CC), 0, CN - 1); return Bm[j * CN + i]; }, biome = (x, z) => BI[biomeI(x, z)];
  const pathDist = (x, z) => { const i = Math.round((x + HALF) / CELL), j = Math.round((z + HALF) / CELL); return i < 0 || j < 0 || i >= N || j >= N ? 99 : PD[j * N + i]; };
  const water = (x, z) => height0(x, z) < 0 ? 0 : -Infinity;
  const inCave = (x, z, y) => { const c = caveAt(x, z); return !!c && Math.hypot(x - c.x, z - c.z) < c.ro - 3 && (y === undefined || y < ceiling(x, z) + 1); };
  const caveNear = (x, z, m) => caves.some(c => Math.hypot(x - c.x, z - c.z) < c.ro + m);
  // ---- big props and landmarks (env.js draws each kind; solids = round things you bump into)
  const props = [], sg = new Map(), R = rng(9), ang = () => R() * 6.283;
  const solid = (x, z, r, y1, y0 = -99) => { const o = { x, z, r, y0, y1 }; for (let j = Math.floor((z - r - 3) / TC); j <= Math.floor((z + r + 3) / TC); j++) for (let i = Math.floor((x - r - 3) / TC); i <= Math.floor((x + r + 3) / TC); i++) { const k = i * 4096 + j; (sg.get(k) || sg.set(k, []).get(k)).push(o); } };
  const RR = { mush: .42, stone: 1.1, ice: 1, obelisk: 1.3, bigtree: 5.2, shell: 2, pumpkin: 1.15, spire: 1.3, gear: 1.6, lighthouse: 5, snowman: 1, bigrock: 1.05, pinwheel: .7, bigflower: .55, bigcrystal: .8 }, HH = { pinwheel: 16, bigflower: 12, bigcrystal: 2.6, mush: 5, stone: 5, ice: 6, obelisk: 11, bigtree: 26, shell: 2.4, pumpkin: 1.7, spire: 8, gear: 5, lighthouse: 28, snowman: 2.6, bigrock: 1.3 };
  // boss arenas stay open: nothing tall within 48 m, or the pulled-back fight camera would end up behind it
  const inArena = (x, z) => BOSS.some(b => (x - b.x) ** 2 + (z - b.z) ** 2 < 48 * 48);
  const prop = (k, x, z, s = 1, rot = 0, extra) => { if (k !== 'lily' && inArena(x, z)) return; const y = height0(x, z), c = Math.cos(rot), q = Math.sin(rot); props.push({ k, x, y, z, s, rot, ...extra }); if (RR[k]) solid(x, z, RR[k] * s, y + HH[k] * s);
    const e = { arch: [9, 3, 9], rib: [5, .7, 6], gate: [5, .7, 6] }[k]; if (e) for (const m of [-e[0], e[0]]) solid(x + m * c * s, z - m * q * s, e[1] * s, y + e[2] * s); };
  const ring = (k, x, z, r, n, s) => { r = Math.max(r, 53); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + .2, px = x + Math.cos(a) * r * (1 + .06 * (R() - .5)), pz = z + Math.sin(a) * r * (1 + .06 * (R() - .5)); if (pathDist(px, pz) < 4 + s * 1.4) continue; prop(k, px, pz, s * (.8 + R() * .45), Math.atan2(x - px, z - pz)); } };
  const scatter = (k, bm, n, rmin, smin, smax, test) => { const g = reg.find(q => q.biome === bm); for (let t = 0, c = 0; t < n * 30 && c < n; t++) { const a = ang(), r = g.r * 1.15 * Math.sqrt(R()), x = g.x + Math.cos(a) * r, z = g.z + Math.sin(a) * r; if (biome(x, z) !== bm || pathDist(x, z) < rmin || caveNear(x, z, 30) || Math.hypot(x, z) < 130 || BOSS.some(q => Math.hypot(q.x - x, q.z - z) < 48)) continue; const h = height0(x, z); if (test ? !test(h, x, z) : (h < 1 || slopeY(x, z) < .88)) continue; prop(k, x, z, smin + R() * (smax - smin), ang()); c++; } };
  prop('bigtree', -135, -120); prop('lighthouse', -560, 2310); // big friendly things you can see from home
  for (const [k, x, z, s] of [['pinwheel', 150, -250, 1.15], ['pinwheel', 190, -285, .8], ['pinwheel', -330, 230, 1], ['pinwheel', 420, 60, .9], ['bigflower', 40, -300, 1.2], ['bigflower', 58, -318, .85], ['bigflower', 22, -322, 1], ['bigflower', 250, 130, 1.1], ['bigflower', 268, 118, .8], ['bigflower', -230, 60, 1.1], ['bigflower', -120, 240, 1], ['bigflower', -138, 252, .75], ['bigflower', 170, 330, 1.2], ['bigflower', 520, -120, 1], ['bigflower', -480, -300, 1.1]]) { let a = x, b = z; for (let i = 0; i < 12 && (pathDist(a, b) < 9 || height0(a, b) < 1); i++) { a += 5; b += 3; } prop(k, a, b, s, Math.atan2(-a, -b)); }
  for (const c of caves) { for (let i = 0; i < 15; i++) { const a = i / 15 * 6.283 + R() * .3, r = c.r * (.76 + .1 * R()); if (arch(c, a - .16) + arch(c, a + .16) + arch(c, a) > 0) continue; prop('bigcrystal', c.x + Math.cos(a) * r, c.z + Math.sin(a) * r, 2.2 + R() * 2.6, R() * 6.283); }
    for (let i = 0; i < c.r * .75; i++) { const a = R() * 6.283, r = c.r * .85 * Math.sqrt(R()), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, y = c.y + roofIn(c, a, r); if (y - c.y > 9) prop('drip', x, z, .8 + R() * .9, R() * 6.283, { y: y + .4 }); } }
  for (const b of BOSS) { const { x, z } = b; switch (b.id) { case 'b_mossback': ring('mush', x, z, 40, 11, 1.3); ring('bigrock', x, z, 46, 8, 3); break; case 'b_shellking': ring('shell', x, z, 40, 7, 1.6); break; case 'b_sphinxy': ring('obelisk', x, z, 40, 8, 1.15); prop('arch', x - 62, z - 28, 1.6, 1.2); break; case 'b_ironrex': ring('gear', x, z, 40, 9, 1.3); break;
    case 'b_stormroc': ring('stone', x, z, 28, 10, 1.5); break; case 'b_frostmammoth': ring('ice', x, z, 30, 11, 1.5); break; case 'b_nightjester': ring('pumpkin', x, z, 27, 10, 1.5); ring('stone', x, z, 38, 9, 1); break; case 'b_volcadragon': ring('spire', x, z, 33, 9, 1.3); } }
  const steep = (h, x, z) => h > 1 && slopeY(x, z) > .7;
  scatter('arch', 'desert', 9, 32, .9, 2.2); scatter('rib', 'desert', 10, 14, .8, 1.5); scatter('gate', 'spooky', 6, 16, 1, 1.4); scatter('mush', 'spooky', 70, 6, .7, 2.4); scatter('mush', 'forest', 40, 5, .4, 1.1); scatter('pumpkin', 'spooky', 45, 5, .6, 1.5); scatter('ice', 'snow', 60, 7, .6, 2, steep); scatter('snowman', 'snow', 9, 5, .9, 1.3);
  scatter('shell', 'beach', 34, 6, .5, 1.3, h => h > .3 && h < 4); scatter('spire', 'volcano', 70, 7, .7, 2, (h, x, z) => steep(h, x, z) && Math.hypot(x - VX, z - VZ) > 130); scatter('stone', 'mountain', 26, 6, .7, 1.5); scatter('lily', 'lake', 150, 0, .7, 2.6, h => h < -.7 && h > -5.5);
  scatter('bigrock', 'mountain', 60, 9, 1.6, 4, steep); scatter('bigrock', 'desert', 36, 9, 1.4, 3.4); scatter('bigrock', 'beach', 22, 8, 1, 2.6, h => h > -2.5 && h < 3); scatter('bigrock', 'plains', 14, 10, 1, 2);
  for (const p of paths) { let s = 0; for (let i = 24; i < p.pts.length - 9; i += 11) { const q = p.pts[i], e = p.pts[i + 1], l = Math.hypot(e[0] - q[0], e[2] - q[2]) || 1, sd = (s++ & 1) ? 1 : -1, x = q[0] + (e[2] - q[2]) / l * 4.8 * sd, z = q[2] - (e[0] - q[0]) / l * 4.8 * sd; if (Math.hypot(x, z) < 88 || caveNear(x, z, 2) || pathDist(x, z) < 3 || height0(x, z) < .3 || inArena(x, z)) continue; prop('lamp', x, z, 1, Math.atan2(q[0] - x, q[2] - z), { to: p.to }); solid(x, z, .25, height0(x, z) + 3); } }
  await tick(.75);
  // ---- trees, bushes, rocks, crystals. All of them can be collected
  const X = [], Q = rng(31), add = (x, z, t, s, c) => X.push([x, z, t, s, c]);
  add(4, 47, T.round, .85, .3); add(10, 45, T.round, .8, .7); add(15, 48.5, T.blossom, .9, .5); add(-4, 44, T.bush, 1.1, .5); add(-9, 47, T.rock, 1, .4); // the first things he sees
  const h0 = X.length; for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283 + .15 + Q() * .2, r = 66 + Q() * 22; add(Math.cos(a) * r, Math.sin(a) * r, i % 3 === 2 ? T.blossom : T.round, .8 + Q() * .25, Q()); } for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + .5, r = 64 + Q() * 24; add(Math.cos(a) * r, Math.sin(a) * r, T.rock, .9 + Q() * .4, Q()); } for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283 + .8, r = 63 + Q() * 24; add(Math.cos(a) * r, Math.sin(a) * r, T.bush, 1 + Q() * .3, Q()); }
  for (let i = X.length - 1; i >= h0; i--) if (pathDist(X[i][0], X[i][1]) < 4.5) X.splice(i, 1);
  const G1 = 8, n1 = Math.floor(5700 / G1);
  for (let j = 0; j < n1; j++) { for (let i = 0; i < n1; i++) { const q0 = Q(), q1 = Q(), q2 = Q(), q3 = Q(), q4 = Q(), x = -2850 + (i + q0) * G1, z = -2850 + (j + q1) * G1, r2 = x * x + z * z; if (r2 > 2900 * 2900 || r2 < 9800) continue;
    const h = height0(x, z); if (h < .5) continue; const bb = biomeI(x, z), pd = pathDist(x, z); if (bb === bi.cave || pd < 5) continue;
    const g = nA.fbm(x / 150 + 30, z / 150, 2); let t = -1, s = 1.05 + q3 * .6, d = 0, rk = .012, bu = .014; // d = chance of a tree here, then small chances of a rock or a bush
    switch (BI[bb]) {
      case 'plains': d = .03 + .5 * ss(.1, .2, g); t = q4 < .3 ? T.blossom : T.round; bu = .022; break;
      case 'forest': d = .24 + .46 * ss(-.2, .14, g); if (pd < 9) d *= .4; t = q4 < .42 + g ? T.pine : q4 > .95 ? T.blossom : T.round; s *= 1.18; bu = .03; break;
      case 'lake': d = .06 + .3 * ss(.05, .25, g); t = q4 < .55 ? T.blossom : T.round; bu = .03; break;
      case 'beach': d = h < 1.1 ? 0 : .05 + .16 * ss(0, .22, g); t = T.palm; rk = .008; break;
      case 'desert': d = .035 + .07 * ss(0, .3, g); t = T.cactus; rk = .02; bu = .004; { const p = PONDS[1]; if (Math.hypot(x - p[0], z - p[1]) < p[2] * 2.2) { t = T.palm; d = .5; } } break;
      case 'spooky': d = .22 + .4 * ss(-.1, .2, g); t = T.spooky; s *= 1.15; bu = .012; break;
      case 'mountain': d = h < 190 ? .1 + .5 * ss(0, .25, g) : .03; t = h > 150 ? T.snowpine : T.pine; rk = .035; break;
      case 'snow': d = .1 + .3 * ss(.05, .3, g); t = T.snowpine; rk = .02; bu = .006; break;
      case 'volcano': d = .05 + .1 * ss(0, .3, g); t = T.char; rk = .04; bu = .003; if (Math.hypot(x - VX, z - VZ) < 125) d = 0; break; }
    if (q2 < d) { } else if (q2 < d + rk) { t = T.rock; s = .8 + q3; } else if (q2 < d + rk + bu) { t = T.bush; s = .9 + q3 * .5; } else if (h > 60 && q2 > .996) { t = T.crystal; s = .8 + q3 * .7; } else continue;
    if (slopeY(x, z) < (t === T.rock || t === T.crystal ? .7 : t === T.pine || t === T.snowpine ? .78 : .87)) continue;
    let bad = caveNear(x, z, 4); if (inArena(x, z)) bad = true; const L = sg.get(Math.floor(x / TC) * 4096 + Math.floor(z / TC)); if (L) for (const o of L) if (Math.hypot(o.x - x, o.z - z) < o.r + 2.5) { bad = true; break; } if (bad) continue;
    add(x, z, t, s, q4); } if (j % 120 === 0) await tick(.75 + .2 * j / n1); }
  for (const c of caves) for (let i = 0; i < c.r * .85; i++) { const a = Q() * 6.283, r = c.r * (.5 + .42 * Math.sqrt(Q())), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; if (pathDist(x, z) < 6 || arch(c, a) > 0 || inArena(x, z)) continue; const m = Q(); add(x, z, m < .62 ? T.crystal : T.rock, .8 + Q() * 1.1, Q()); }
  const n = X.length, objs = { n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), s: new Float32Array(n), r: new Float32Array(n), c: new Float32Array(n), t: new Uint8Array(n), g: new Float32Array(n).fill(1), start: new Uint32Array(TN * TN + 1) }, cell = (x, z) => clamp(Math.floor((z + HALF) / TC), 0, TN - 1) * TN + clamp(Math.floor((x + HALF) / TC), 0, TN - 1);
  for (const o of X) objs.start[cell(o[0], o[1]) + 1]++; for (let i = 0; i < TN * TN; i++) objs.start[i + 1] += objs.start[i]; const fill = objs.start.slice();
  for (const [x, z, t, s, c] of X) { const k = fill[cell(x, z)]++; objs.x[k] = x; objs.z[k] = z; objs.y[k] = height0(x, z) - .08; objs.t[k] = t; objs.s[k] = s; objs.c[k] = c; objs.r[k] = Math.abs(x * 12.9898 + z * 78.233) % 6.283; }
  // ---- collecting
  const nodes = new Map(), broken = new Map(); let ver = 0, ut = 0;
  const node = k => { let o = nodes.get(k); if (!o) { const d = OBJ[objs.t[k]]; nodes.set(k, o = { id: k, kind: d.kind, type: d.n, res: d.res, x: objs.x[k], y: objs.y[k], z: objs.z[k], s: objs.s[k], h: d.h * objs.s[k], hits: d.hits, left: d.hits }); } return o; };
  const cl = v => clamp(Math.floor((v + HALF) / TC), 0, TN - 1);
  // nearest thing to collect within r. res (optional) = only that resource
  const nodeNear = (x, z, r, res) => { let b = r, best = -1; const i1 = cl(x + r + 2), j1 = cl(z + r + 2); for (let j = cl(z - r - 2); j <= j1; j++) for (let i = cl(x - r - 2); i <= i1; i++) { const c = j * TN + i; for (let k = objs.start[c]; k < objs.start[c + 1]; k++) { const o = OBJ[objs.t[k]]; if (objs.g[k] === 0 || (res && o.res !== res)) continue; const d = Math.hypot(objs.x[k] - x, objs.z[k] - z) - o.r * objs.s[k]; if (d < b) { b = d; best = k; } } } return best < 0 ? null : node(best); };
  const hitNode = o => { if (!o || broken.has(o.id)) return true; o.left--; W.hit = { x: o.x, y: o.y, z: o.z, id: o.id, n: (W.hit?.n || 0) + 1 }; if (o.left > 0) return false; o.left = o.hits; broken.set(o.id, (G?.time || 0) + 180); objs.g[o.id] = 0; ver++; return true; };
  const update = t => { if (t - ut < 1) return; ut = t; for (const [k, e] of broken) if (t > e) { if (G?.S?.pieces?.some(p => Math.abs(p.x - objs.x[k]) < 3.5 && Math.abs(p.z - objs.z[k]) < 3.5)) continue; broken.delete(k); objs.g[k] = 1; ver++; } };
  const collide = (p, rad = .4, tall = 1.5) => { let hit = false; const push = (cx, cz, r) => { const dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz, m = r + rad; if (d2 < m * m) { const d = Math.sqrt(d2); if (d < 1e-4) p.x += m; else { p.x = cx + dx / d * m; p.z = cz + dz / d * m; } hit = true; } };
    const rr = rad + 2.5, i0 = cl(p.x - rr), i1 = cl(p.x + rr), j0 = cl(p.z - rr), j1 = cl(p.z + rr);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * TN + i; for (let k = objs.start[c]; k < objs.start[c + 1]; k++) { if (objs.g[k] === 0) continue; const o = OBJ[objs.t[k]], s = objs.s[k]; if (p.y > objs.y[k] + o.h * s * .8 || p.y + tall < objs.y[k]) continue; push(objs.x[k], objs.z[k], o.r * s); } }
    const L = sg.get(Math.floor(p.x / TC) * 4096 + Math.floor(p.z / TC)); if (L) for (const o of L) if (p.y < o.y1 && p.y + tall > o.y0) push(o.x, o.z, o.r);
    for (const c of caves) { const dx = p.x - c.x, dz = p.z - c.z, r = Math.hypot(dx, dz); if (r > c.ro + rad || r < c.r - rad - 4) continue; const a = Math.atan2(dz, dx); if (p.y > c.y + roofOut(c, a, Math.min(r, c.ro)) - 2.5) continue; const w = (DOORW - Math.min(rad, 4)) / (c.r + WALL * .5); let q = 9; for (const d of c.doors) { const e = wrap(a - d); if (Math.abs(e) < Math.abs(q)) q = e; }
      if (Math.abs(q) < w) continue; hit = true; if (Math.abs(q) < w * 1.9 && r > c.r - 1.5 && r < c.ro - .5) { const na = a - q + Math.sign(q) * w; p.x = c.x + Math.cos(na) * r; p.z = c.z + Math.sin(na) * r; } else { const m = r < c.r + WALL * .5 ? Math.min(r, c.r - 2.5 - rad) : Math.max(r, c.ro + rad); p.x = c.x + dx / r * m; p.z = c.z + dz / r * m; } }
    const e = 2990; if (Math.abs(p.x) > e || Math.abs(p.z) > e) { p.x = clamp(p.x, -e, e); p.z = clamp(p.z, -e, e); hit = true; } return hit; };
  const spawnPoint = (cx, cz, rmin, rmax, rnd = Math.random) => { let x = cx, z = cz; for (let t = 0; t < 24; t++) { const r = Math.sqrt(lerp(rmin * rmin, rmax * rmax, rnd())), a = rnd() * 6.283; x = cx + Math.cos(a) * r; z = cz + Math.sin(a) * r; if (Math.hypot(x, z) > 2800 || x * x + z * z < 5600) continue; const h = height0(x, z), b = biome(x, z); if (h < -.4 && !(b === 'lake' || (b === 'beach' && h > -3.5))) continue; if (slopeY(x, z) < .8) continue; const c = caveAt(x, z); if (c && Math.hypot(x - c.x, z - c.z) > c.r - 5) continue; if (collide({ x, z, y: h }, 1.2, 2)) continue; return { x, z, biome: b }; } return { x, z, biome: biome(x, z), bad: true }; };
  // painted map for the map screen
  const mapCanvas = (size = 512) => { const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), im = x.createImageData(size, size), o = [0, 0, 0, 0], e = 6000 / size; for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const wx = (i + .5) * e - 3000, wz = (j + .5) * e - 3000, h = height0(wx, wz), k = (j * size + i) * 4; if (h < 0) { const d = h > -1 ? 0 : h > -4 ? 1 : 2; o[0] = [150, 82, 46][d]; o[1] = [236, 208, 174][d]; o[2] = [244, 246, 238][d]; } else { groundColor(W, wx, wz, o); if (pathDist(wx, wz) < Math.max(5, e)) { o[0] = 246; o[1] = 216; o[2] = 150; } const l = clamp(1 + (h - height0(wx + e, wz + e)) * .035, .72, 1.25); for (let q = 0; q < 3; q++) o[q] = Math.min(255, o[q] * l); if (Math.hypot(wx - VX, wz - VZ) < 60) { o[0] = 255; o[1] = 130; o[2] = 40; } } im.data[k] = o[0]; im.data[k + 1] = o[1]; im.data[k + 2] = o[2]; im.data[k + 3] = 255; } x.putImageData(im, 0, 0); return c; };
  const W = { height, normal, biome, water, ceiling, top, inCave, collide, nodeNear, hitNode, spawnPoint, mapCanvas, pathDist, slope: slopeY, landmarks: [{ icon: 'home', x: 0, z: 0 }, ...CAVES.map(c => ({ icon: 'cave', x: c.x, z: c.z }))], H, PD, objs, props, paths, caves, roofIn, roofOut, archH: arch, broken, biomeI, get ver() { return ver; }, hit: null, coarseBiome: Bm, CN, CC, seaDist, update };
  await tick(1); return W;
}
// ---- soft ground colour (0..255 sRGB) with biome edges blended. Also fills o[3] = how grassy (0..1)
const GC = { plains: [112, 206, 82], forest: [62, 170, 84], beach: [255, 226, 148], lake: [92, 206, 112], cave: [132, 108, 200], desert: [255, 205, 122], spooky: [138, 98, 196], mountain: [104, 190, 104], snow: [238, 248, 255], volcano: [176, 46, 84] };
const GG = { plains: 1, forest: 1, beach: 0, lake: 1, cave: 0, desert: 0, spooky: .85, mountain: .95, snow: 0, volcano: 0 };
const PAL = BI.map(b => [...GC[b], GG[b]]);
export function groundColor(W, x, z, o) {
  const a1 = nB(x / 9, z / 9), u = clamp((x + HALF) / W.CC + .5 * a1 + .5 * nC(x / 30, z / 30), 0, W.CN - 2), v = clamp((z + HALF) / W.CC + .5 * nB(x / 9 + 70, z / 9), 0, W.CN - 2), i = u | 0, j = v | 0, fx = ss(.1, .9, u - i), fz = ss(.1, .9, v - j), B = W.coarseBiome, k = j * W.CN + i, a = PAL[B[k]], b = PAL[B[k + 1]], c = PAL[B[k + W.CN]], d = PAL[B[k + W.CN + 1]];
  for (let q = 0; q < 4; q++) o[q] = (a[q] * (1 - fx) + b[q] * fx) * (1 - fz) + (c[q] * (1 - fx) + d[q] * fx) * fz; return o; }
