// Shared state, events, controller input, saving, speech.
import * as THREE from 'three';
import { BY_ID, statsAt, LEVEL_CAP, WAVES } from './data.js';
export const G = window.G = { THREE, time: 0, dt: 0, mode: 'title', offers: [] };
const L = {}; G.on = (n, f) => (L[n] ||= []).push(f); G.emit = (n, d) => { for (const f of L[n] || []) f(d); };

// ---- save ----
const KEY = 'wumble-wilds-2' /* version 2 is a much longer game, so everybody starts fresh */;
const fresh = () => ({ v: 2, stars: 1, given: {}, res: { wood: 0, stone: 0, berry: 0, gem: 0, treat: 0 }, buddies: [], party: [], active: 0, pieces: [], bosses: {}, seen: {}, tut: 0, pos: [0, 12], uid: 1, opts: { voice: true, music: 1, quality: 1, invertY: false } });
G.S = fresh();
G.hasSave = () => { try { return !!localStorage.getItem(KEY); } catch { return false; } };
// an old or damaged save must never stop the game: keep every good part, drop the rest
const num = (v, d, lo = -1e9, hi = 1e9) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d, obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {}, arr = v => Array.isArray(v) ? v.filter(o => o && typeof o === 'object') : [];
export function mend(s) { const f = fresh(), o = { ...f, ...s }; o.res = { ...f.res }; for (const k in f.res) o.res[k] = Math.floor(num(obj(s.res)[k], 0, 0)); o.opts = { ...f.opts, ...obj(s.opts) }; o.opts.quality = Math.round(num(o.opts.quality, 1, 0, 2)); for (const k of ['bosses', 'seen', 'tries', 'mercy']) if (k in o) o[k] = obj(o[k]);
  const ids = new Set(); let top = 0; const fresh1 = v => { v = Math.floor(num(v, 0, 0)); if (!v || ids.has(v)) v = top + 1; ids.add(v); top = Math.max(top, v); return v; };
  o.pieces = arr(s.pieces).filter(p => typeof p.pid === 'string' && [p.x, p.z].every(v => Number.isFinite(v) && Math.abs(v) < 120)); for (const p of o.pieces) { p.y = Math.round(num(p.y, 0, 0, 14)); p.r = Math.round(num(p.r, 0)) & 3; p.id = fresh1(p.id); } const pids = new Set(ids); if (o.pieces.length || 'pid' in o) o.pid = Math.max(num(o.pid, 0), top + 1);
  if ('rooms' in o) o.rooms = arr(s.rooms).filter(q => [q.x, q.z, q.y].every(Number.isFinite) && Math.hypot(q.x, q.z) < 120 && q.y >= 0 && q.y <= 14).map(q => ({ ...q, c: q.c ? 1 : 0, d: Math.round(num(q.d, 0)) & 3 }));
  ids.clear(); top = 0; o.buddies = arr(s.buddies).filter(b => Object.hasOwn(BY_ID, b.sp)); for (const b of o.buddies) { b.uid = fresh1(b.uid); b.lvl = Math.round(num(b.lvl, 1, 1, 50)); b.xp = num(b.xp, 0, 0); const m = statsAt(BY_ID[b.sp], b.lvl).hp; b.hp = num(b.hp, m, 0, m); if ('acc' in b) b.acc = num(b.acc, 0, 0, 1e6); if ('load' in b) b.load = num(b.load, 0, 0, 1e6); } o.uid = Math.max(num(o.uid, 1), top + 1);
  const by = new Map(o.buddies.map(b => [b.uid, b])); o.party = [...new Set(Array.isArray(s.party) ? s.party : [])].filter(u => by.has(u) && BY_ID[by.get(u).sp].role === 'fight').slice(0, 4); const inP = new Set(o.party); for (const b of o.buddies) b.at = inP.has(b.uid) ? 'party' : pids.has(b.at) ? b.at : 'box'; if (!o.party.length) { const b = o.buddies.find(b => BY_ID[b.sp].role === 'fight'); if (b) { b.at = 'party'; o.party = [b.uid]; } }
  o.active = Math.round(num(o.active, 0, 0, Math.max(0, o.party.length - 1))); o.tut = num(o.tut, 0, 0); o.stars = Math.round(num(o.stars, 1, 1, 10)); { const v = obj(s.given); o.given = {}; for (const k in f.res) if (v[k]) o.given[k] = Math.floor(num(v[k], 0, 0)); } if (o.goal && !Object.hasOwn(BY_ID, o.goal)) o.goal = null; const p = Array.isArray(s.pos) ? s.pos : []; o.pos = [num(p[0], 0, -2950, 2950), num(p[1], 12, -2950, 2950)]; return o; }
G.load = () => { let raw = null; try { raw = localStorage.getItem(KEY); if (!raw) return false; const s = JSON.parse(raw); if (s?.v === 2) { G.S = mend(s); return true; } } catch {} try { if (raw) localStorage.setItem(KEY + '-old', raw); } catch {} return false; };
G.save = () => { try { if (G.player) G.S.pos = [G.player.pos.x, G.player.pos.z]; localStorage.setItem(KEY, JSON.stringify(G.S)); } catch {} };
G.reset = () => { const o = G.S.opts; G.S = fresh(); G.S.opts = o; };
G.canPay = c => Object.entries(c).every(([k, n]) => G.S.res[k] >= n);
G.addRes = (k, n) => { G.S.res[k] = Math.max(0, (G.S.res[k] || 0) + n); if (n > 0) G.emit('gathered', { res: k, n }); };
G.pay = c => { if (!G.canPay(c)) return false; for (const k in c) G.addRes(k, -c[k]); return true; };
// how strong home lets everybody be, and which bosses are awake
G.cap = () => LEVEL_CAP[G.S.stars] || 5;
G.caught = () => Object.keys(G.S.bosses).length;
G.awake = id => { const w = WAVES.find(w => w.ids.includes(id)); return !w || G.caught() >= w.need; };
G.newBuddy = (sp, lvl = 1) => { lvl = Math.min(lvl, G.cap()); const s = BY_ID[sp], b = { uid: G.S.uid++, sp, lvl, xp: 0, hp: statsAt(s, lvl).hp, at: 'box' }; G.S.buddies.push(b); if (s.role === 'fight' && G.S.party.length < 4) { b.at = 'party'; G.S.party.push(b.uid); } G.S.seen[sp] = true; return b; };
G.maxHp = b => statsAt(BY_ID[b.sp], b.lvl).hp;
G.buddy = uid => G.S.buddies.find(b => b.uid === uid);

// ---- X action bubble ----
G.offer = o => { G.offers.push(o); };

// ---- speech: the game talks so players don't have to read ----
let lastSay = '', lastT = 0;
G.say = (t, force) => { const now = performance.now(); if (!G.S.opts.voice || !window.speechSynthesis || (t === lastSay && now - lastT < 4000 && !force)) return; lastSay = t; lastT = now;
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.rate = .95; u.pitch = 1.25; const v = speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)); u.voice = v.find(v => /natural|aria|jenny|samantha|google us/i.test(v.name)) || v[0] || null; speechSynthesis.speak(u); } catch {} };

// ---- Xbox controller. Tests may set window.__pad = {ls:[x,y],rs:[x,y],b:{A:1,...}} ----
const NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'MENU', 'LS', 'RS', 'UP', 'DOWN', 'LEFT', 'RIGHT'];
const now = {}, was = {}, eaten = {}, dz = (x, y) => { const m = Math.hypot(x, y); if (m < .18) return [0, 0]; const k = Math.min(1, (m - .18) / .78) / m; return [x * k, y * k]; };
let pad = null;
const I = G.input = { connected: false, move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, nav: null,
  down: b => !!now[b] && !eaten[b], pressed: b => !!now[b] && !was[b] && !eaten[b], released: b => !now[b] && !!was[b], eat: b => { if (now[b]) eaten[b] = true; }, eatAll: () => { for (const n of NAMES) if (now[n]) eaten[n] = true; },
  rumble(s = .5, w = .5, ms = 120) { try { pad?.vibrationActuator?.playEffect('dual-rumble', { duration: ms, strongMagnitude: s, weakMagnitude: w }); } catch {} } };
let navT = 0, navD = '';
G.pollInput = dt => {
  Object.assign(was, now); const t = window.__pad; pad = null;
  try { const all = [...(navigator.getGamepads?.() || [])].filter(p => p && p.connected); pad = all.find(p => p.mapping === 'standard') || all[0] || null; } catch {}
  I.connected = !!(pad || t);
  for (let i = 0; i < 16; i++) { const n = NAMES[i]; now[n] = !!(t?.b?.[n] || (pad?.buttons[i]?.value > .35) || pad?.buttons[i]?.pressed); if (!now[n]) eaten[n] = false; }
  const a = pad?.axes || [], [mx, my] = dz(t?.ls?.[0] ?? a[0] ?? 0, t?.ls?.[1] ?? a[1] ?? 0), [lx, ly] = dz(t?.rs?.[0] ?? a[2] ?? 0, t?.rs?.[1] ?? a[3] ?? 0);
  I.move.x = mx; I.move.y = -my || 0; I.look.x = lx; I.look.y = ly;
  // nav: one-shot menu direction with auto repeat, from D-pad or left stick
  let d = now.UP ? 'up' : now.DOWN ? 'down' : now.LEFT ? 'left' : now.RIGHT ? 'right' : Math.abs(mx) > .55 && Math.abs(mx) > Math.abs(my) ? (mx < 0 ? 'left' : 'right') : Math.abs(my) > .55 ? (my < 0 ? 'up' : 'down') : '';
  I.nav = null; if (d !== navD) { navD = d; navT = .38; I.nav = d || null; } else if (d && (navT -= dt) <= 0) { navT = .13; I.nav = d; }
};
G.clamp = (v, a, b) => v < a ? a : v > b ? b : v; G.lerpAngle = (a, b, t) => { let d = (b - a) % 6.28318530718; if (d > Math.PI) d -= 6.28318530718; if (d < -Math.PI) d += 6.28318530718; return a + d * t; };
