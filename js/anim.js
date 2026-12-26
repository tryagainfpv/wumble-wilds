// Procedural animation for every wumble and the kid. Owner: animator.
//   const a = new Rigged(group, speciesOrNull)
//   a.set('walk')                      looped state, cross-faded. Safe to call every frame.
//   const {dur, hit} = a.play('hurt', cb)   one-shot; cb runs when it ENDS; hit = seconds until the moment of impact. Bigger bodies are slower.
//   a.update(dt, speed01)              once per frame. Leg speed is matched to how fast the group really moves, so feet do not skate.
//   a.lunge = metres                   how far the next attack_bonk leaps forward (fx sets this)
//   a.seat(outVec3)                    rider's hip position in the group's space, moving with the body
//   a.timeOf(name) -> {dur,hit}        without playing
//   a.onWork = fn                      fires at each chop / clink / scoop of a work_* loop
//   'faint' holds its last pose until another play() or a CHANGE of state.
// Signs: facing +Z. +rx = nose down. side = +1 for joints at +X (the creature's left).
import * as THREE from 'three';

const CH = ['RP','RY','RR','PX','PY','PZ','SQ','SU','LD','LIE','HP','HY','HR','BP','BY','BR','BS','AF','AO','ALF','ALO','ARF','ARO','WU','WS','WO','LF','LFF','LBF','LO','LU','EU','TU','TW','JA','EY','LG','FD'];
const C = {}; CH.forEach((k, i) => C[k] = i); const NC = CH.length;
const { sin, cos, abs, min, max, PI } = Math, TAU = PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, smooth = t => t * t * (3 - 2 * t), fr = x => x - Math.floor(x);
const wob = (t, s) => sin(t + s) * .5 + sin(t * 1.73 + s * 2.1) * .3 + sin(t * .61 + s * 3.7) * .2; // smooth noise -1..1

// ---------------- one-shots: keyframed tracks [u, value, u, value...] over 0..1 ----------------
const raw = {
  attack_bonk: { dur: .66, hit: .5, mask: .7,
    all: { LG: [0,0,.3,-.22,.5,1,.62,.85,1,0], PY: [0,0,.3,-.02,.41,.16,.5,.03,.62,.1,1,0], SQ: [0,0,.28,-.24,.42,.18,.5,-.26,.64,.1,.8,-.05,1,0], RP: [0,0,.3,-.3,.5,.5,.68,-.12,1,0], HP: [0,0,.3,-.25,.48,.55,.66,-.25,1,0], AF: [0,0,.3,-.9,.48,.6,1,0], AO: [0,0,.3,.7,1,0], EU: [0,0,.3,-.5,.5,.7,1,0], TU: [0,0,.3,.6,.5,-.3,1,0], EY: [0,0,.4,0,.5,1,.62,1,.72,0], LF: [0,0,.3,-.3,.45,.6,.6,.2,1,0], WU: [0,0,.3,.9,.5,-.5,1,0] },
    biped: { ARF: [0,0,.3,-1.2,.44,1.6,.6,1.5,1,0], ALF: [0,0,.3,1.1,.46,-.5,1,0], RY: [0,0,.3,.6,.48,-.55,.66,-.4,1,0], ARO: [0,0,.3,.6,.48,.1,1,0] } },
  attack_shot: { dur: .72, hit: .46, mask: .55,
    all: { SQ: [0,0,.34,.17,.46,-.2,.62,.07,1,0], RP: [0,0,.34,-.34,.47,.3,.7,-.05,1,0], HP: [0,0,.34,-.4,.47,.2,.64,.05,1,0], PZ: [0,0,.34,-.12,.47,.13,.7,.04,1,0], JA: [0,0,.38,.1,.46,.9,.66,.7,.82,0], AF: [0,0,.34,-.6,.48,1.7,.66,1.4,1,0], AO: [0,0,.34,.8,.48,.2,1,0], EU: [0,0,.34,-.5,.48,.8,1,0], TU: [0,0,.34,.7,.5,0,1,0], WU: [0,0,.34,.8,.48,-.6,.7,.1,1,0], LFF: [0,0,.34,.3,.5,-.1,1,0], EY: [0,0,.2,.6,.38,.5,.46,0] } },
  attack_stomp: { dur: 1.02, hit: .6, mask: .85,
    all: { PY: [0,0,.2,-.05,.4,.5,.48,.54,.6,0,.7,.04,.78,0], SQ: [0,0,.18,-.3,.34,.22,.5,.1,.6,-.36,.72,.12,.84,-.05,1,0], RP: [0,0,.2,.1,.42,-.2,.6,.12,1,0], AO: [0,0,.2,.2,.44,2.1,.6,.5,.8,.3,1,0], LU: [0,0,.42,.5,.58,0], LO: [0,0,.4,.2,.6,.3,1,0], HP: [0,0,.2,.3,.44,-.3,.6,.45,.76,-.15,1,0], EU: [0,0,.42,-.4,.6,.9,1,0], WU: [0,0,.2,-.4,.44,1.1,.6,-.7,.8,.2,1,0], WS: [0,0,.3,-.7,.7,-.7,1,0], WO: [0,0,.3,-.9,.7,-.9,1,0], EY: [0,0,.54,0,.6,1,.7,.8,.8,0] },
    quad: { PY: [0,0,.18,-.04,.42,.22,.5,.24,.6,0,.7,.02,.78,0], RP: [0,0,.18,.12,.44,-.72,.52,-.74,.6,.1,.72,-.05,1,0], LFF: [0,0,.42,1.1,.52,1.2,.6,.05,1,0], LBF: [0,0,.42,-.55,.52,-.55,.6,0], LU: [0,0,1,0], HP: [0,0,.2,.2,.44,.3,.6,.4,.76,-.15,1,0] },
    dragon: 'quad' },
  hurt: { dur: .5, hit: .15, mask: .6,
    all: { SQ: [0,0,.14,-.3,.34,.2,.55,-.09,.8,.03,1,0], PZ: [0,0,.2,-.16,.5,-.12,1,0], PY: [0,0,.25,.09,.5,0], RP: [0,0,.16,-.42,.5,.1,1,0], RR: [0,0,.16,.22,.32,-.2,.5,.13,.7,-.06,1,0], HR: [0,0,.16,-.4,.34,.35,.55,-.2,1,0], EY: [0,0,.08,1,.62,1,.8,0], AO: [0,0,.18,1.2,1,0], EU: [0,0,.2,-.9,1,0], WU: [0,0,.2,.9,1,0], WS: [0,0,.2,-.5,1,0], TU: [0,0,.2,.8,1,0], JA: [0,0,.12,.5,.5,0] } },
  jump: { dur: .55, hit: .12, mask: .3, all: { SQ: [0,-.12,.12,-.2,.3,.24,.6,.1,1,0], AO: [0,0,.3,1.5,.7,1.1,1,0], AF: [0,0,.12,-.5,.35,.5,1,0], LU: [0,0,.4,.25,1,0], LF: [0,0,.3,-.4,.6,.35,1,0], HP: [0,0,.12,.2,.35,-.3,1,0], EU: [0,0,.3,-.8,.8,.5,1,0], TU: [0,0,.3,-.4,1,0], WU: [0,0,.12,.7,.35,-.6,1,0], WS: [0,0,.2,-.8,1,0] } },
  land: { dur: .42, hit: 0, mask: .3, all: { SQ: [0,-.04,.2,-.34,.48,.13,.74,-.05,1,0], HP: [0,0,.22,.35,.55,-.1,1,0], AO: [0,.6,.25,.8,.6,.1,1,0], AF: [0,.3,.25,-.4,1,0], LO: [0,0,.2,.25,.7,0], EU: [0,-.4,.3,.9,1,0], TU: [0,.4,.3,-.3,1,0], EY: [0,0,.16,.8,.36,.7,.5,0] } },
  hop: { dur: .5, hit: .75, mask: .4, all: { SQ: [0,0,.2,-.24,.38,.2,.6,.06,.76,-.22,.9,.06,1,0], PY: [0,0,.2,0,.5,.3,.76,0], AO: [0,0,.2,.1,.48,1.3,.8,.3,1,0], EU: [0,0,.4,-.6,.76,.8,1,0], HP: [0,0,.2,.15,.45,-.2,.76,.2,1,0], TU: [0,0,.4,.5,1,0], WU: [0,0,.3,.6,.5,-.4,1,0], WS: [0,0,.3,-.6,1,0], LU: [0,0,.5,.3,.74,0] } },
  faint: { dur: 1.25, hit: .7, mask: 1, hold: true,
    all: { RY: [0,0,.3,.7,.55,-.2,.7,0], RR: [0,0,.18,-.25,.36,.3,.5,.1,.68,1.45,.78,1.3,.88,1.42,1,1.38], LIE: [0,0,.48,0,.68,1], PY: [0,0,.36,.04,.52,.16,.68,0,.78,.05,.88,0], SQ: [0,0,.12,-.2,.3,.1,.5,.12,.68,-.2,.8,.08,1,-.05], EY: [0,0,.12,.6,.5,.7,.68,1], HR: [0,0,.2,.4,.38,-.4,.68,.25,1,.15], HP: [0,0,.4,.3,1,.1], AO: [0,0,.4,1.2,.7,1.5,1,1.1], LF: [0,0,.68,.1,.8,.5,1,.35], EU: [0,0,.6,-.4,.72,.9,1,.6], JA: [0,0,.6,.5,1,.25], WS: [0,0,.4,-.6,1,-.4], WU: [0,0,.5,.6,.75,.2,1,.3], TU: [0,0,.5,.5,1,-.2] },
    blob: { RR: [0,0,.18,-.3,.36,.35,.55,-.2,.7,0], LIE: [0,0,1,0], SQ: [0,0,.12,-.2,.3,.15,.5,.2,.72,-.62,.84,-.48,1,-.55] },
    serpent: { RR: [0,0,.18,-.25,.36,.3,.68,.5,1,.4], LIE: [0,0,.48,0,.68,.6,1,.6] } },
  cheer: { dur: 1.5, hit: .3, mask: .85, all: { PY: [0,0,.1,0,.23,.32,.36,0,.44,0,.57,.36,.7,0,.76,0,.85,.14,.94,0], SQ: [0,0,.09,-.24,.2,.18,.36,-.24,.52,.2,.7,-.26,.82,.12,.94,-.1,1,0], RY: [0,0,.4,0,.68,TAU,1,TAU], AO: [0,0,.12,.3,.24,2.5,.36,2.1,.55,2.7,.86,2.4,1,0], HR: [0,0,.22,.3,.5,-.3,.8,.25,1,0], HP: [0,0,.22,-.35,.8,-.3,1,0], TW: [0,0,.12,.7,.24,-.7,.36,.7,.48,-.7,.6,.7,.72,-.7,.84,.7,1,0], EU: [0,0,.23,-.7,.36,.7,.57,-.7,.7,.8,1,0], WS: [0,0,.1,-1,.9,-1,1,0], WO: [0,0,.1,-1,.9,-1,1,0], WU: [0,0,.12,.9,.24,-.3,.36,.9,.48,-.3,.6,.9,.72,-.3,.85,.7,1,0], EY: [0,0,.2,.85,.36,.85,.42,0,.55,0,.6,.85,.8,.85,.9,0], JA: [0,0,.2,.6,.8,.6,1,0], LU: [0,0,.23,.3,.36,0,.57,.3,.7,0] } },
  throw: { dur: .52, hit: .36, mask: .5, all: { ARF: [0,-.5,.2,-1.1,.36,2.5,.55,.9,1,0], ARO: [0,.9,.2,1.0,.36,.3,1,0], ALF: [0,1.2,.2,1.3,.4,-.8,1,0], RY: [0,-.4,.2,-.6,.4,.6,.6,.4,1,0], RP: [0,-.1,.2,-.2,.4,.35,1,0], PZ: [0,0,.2,-.08,.4,.14,1,0], SQ: [0,0,.2,-.1,.36,.12,.55,-.08,1,0], HP: [0,0,.4,-.25,1,0], EY: [0,0,.2,.35,.5,0] } },
  eat: { dur: 1.3, hit: .22, mask: .8, all: { HP: [0,0,.14,.55,.22,.5,.32,-.15,.42,.14,.52,-.1,.62,.14,.72,-.1,.84,-.3,1,0], RP: [0,0,.16,.3,.32,0], JA: [0,0,.12,.9,.22,0,.32,.4,.42,0,.52,.4,.62,0,.72,.35,.82,0], SQ: [0,0,.22,-.16,.32,.05,.42,-.07,.52,.04,.62,-.07,.72,.04,.82,-.12,.92,.12,1,0], AF: [0,0,.14,1.5,.7,1.4,.9,0], AO: [0,0,.14,-.15,.7,-.15,.86,1.2,1,0], EY: [0,0,.3,0,.36,1,.74,1,.8,0], TW: [0,0,.3,.6,.45,-.6,.6,.6,.75,-.6,.9,.4,1,0], EU: [0,0,.4,.3,.5,-.2,.6,.3,.7,-.2,1,0] } },
  spawn: { dur: .7, hit: .3, mask: .4, all: { SU: [0,-.98,.3,.16,.5,-.08,.7,.03,1,0], SQ: [0,.3,.3,.3,.48,-.26,.68,.12,.84,-.05,1,0], PY: [0,.25,.3,.3,.5,0], RY: [0,-2.6,.45,0], AO: [0,.4,.32,1.9,.7,.5,1,0], WS: [0,0,.2,-1,.6,-.6,1,0], WU: [0,.4,.35,.9,.55,-.4,1,0], EU: [0,.4,.4,-.8,.6,.6,1,0], EY: [0,1,.35,1,.5,0], TU: [0,0,.3,.7,1,0] } },
};
const PLANS = ['biped', 'golem', 'quad', 'bird', 'dragon', 'blob', 'bug', 'fish', 'serpent'], SHOTS = {};
for (const n in raw) { const r = raw[n]; SHOTS[n] = {}; for (const p of PLANS) { let o = r[p === 'golem' ? 'biped' : p]; if (typeof o === 'string') o = r[o]; const m = { ...r.all, ...(o || {}) }; SHOTS[n][p] = { ch: Object.keys(m).map(k => C[k]), tr: Object.values(m), dur: r.dur, hit: r.hit, mask: r.mask, hold: !!r.hold }; } }
const K = (a, u) => { const n = a.length; if (u <= a[0]) return a[1]; for (let i = 2; i < n; i += 2) if (u < a[i]) { const t = (u - a[i - 2]) / (a[i] - a[i - 2]); return a[i - 1] + (a[i + 1] - a[i - 1]) * smooth(t); } return a[n - 1]; };

// ---------------- leg cycle: p 0..1, lA = -1 (reaching forward) .. 1 (pushed back), lU = lift 0..1 ----------------
let lA = 0, lU = 0;
const step = (p, duty) => { p = fr(p); if (p < duty) { lA = -1 + 2 * p / duty; lU = 0; } else { const q = (p - duty) / (1 - duty); lA = 1 - 2 * smooth(q); lU = sin(q * PI); } };

const FLOATERS = new Set(['bizzle', 'glimmoth', 'flutterfae', 'gloomcap', 'b_nightjester', 'skysnake']), HOPPERS = new Set(['emberoo', 'bashkaroo', 'snowbun']);

// ---------------- looped states. a.w is the weight, add() writes a channel, rot()/pos() a joint ----------------
const breathe = (a, k = 1) => { const b = sin(a.t * 2.1 * a.tk); a.add('SQ', b * .022 * k); a.add('BS', b * .02 * k); a.add('HP', -b * .03 * k); a.add('AO', .1 + b * .05); };
const look = (a, k = 1) => { const t = a.t * .55 * a.tk, s = a.seed; a.add('HY', clamp(wob(t, s) * 2.2, -1, 1) * .45 * k); a.add('HR', wob(t * .8, s + 5) * .16 * k); a.add('HP', wob(t * .7, s + 9) * .1 * k); };
const wag = (a, f, amp) => a.add('TW', sin(a.t * f * a.tk) * amp);
const fold = (a, k = 1) => { if (a.plan === 'bird') { a.add('WU', -1.5 * k); a.add('WS', .42 * k); a.add('WO', .5 * k); a.add('FD', k); } else { a.add('WU', -1.18 * k); a.add('WS', .75 * k); a.add('WO', 1.25 * k); } };           // wings tucked against the sides
const flap = (a, f, amp, up = .15) => { const p = a.flap, s = sin(p + .5 * sin(p)); a.add('WU', up + s * amp); a.outer(-cos(p - .5) * amp * .75); a.add('WS', max(0, s) * .22); a.add('PY', -sin(p - .5) * .05 * amp); a.flapRate = max(a.flapRate, f); };
const hover = a => { a.add('PY', .2 + sin(a.t * 2.3 * a.tk + a.seed) * .06); a.add('RP', .04 * sin(a.t * 1.7)); if (a.wings) flap(a, a.bugWing ? 9 : 2.6, a.bugWing ? .7 : .62, .25); a.add('LF', .25 * sin(a.t * 2 + 1)); };
const legsCycle = (a, amp, duty, lift, mode) => { const p = a.ph; for (let i = 0; i < a.legs.length; i++) { const L = a.legs[i]; step(p + (mode < 1 ? lerp(L.walk, L.trot, mode) : lerp(L.trot, L.gallop, mode - 1)), duty); if (L.bug) a.rot(L.j, 0, L.side * lA * amp * .8, L.side * lU * lift * 1.6); else { a.rot(L.j, lA * amp, 0, 0); a.pos(L.j, 0, lU * lift * L.len * .55, 0); } } };
const armsSwing = (a, amp, bend = 0) => { const s = sin(a.ph * TAU); a.add('ALF', s * amp + bend); a.add('ARF', -s * amp + bend); };
const hopCycle = (a, h, lean) => { // one hop per cycle: squash, spring, float, land
  const p = fr(a.ph), g = .3; if (p < g) { const q = p / g, d = sin(q * PI); a.add('SQ', -.26 * d + (q > .75 ? (q - .75) * .5 : 0)); a.add('RP', lean * (1 - 2 * q)); a.add('LF', lerp(.8, -.7, smooth(q))); a.add('EU', .5 * d); }
  else { const q = (p - g) / (1 - g), y = 4 * q * (1 - q); a.add('PY', h * y); a.add('SQ', .125 * (1 - q) + .1 * sin(q * PI)); a.add('RP', lean * (q * 2 - 1)); a.add('LF', lerp(-.7, .8, smooth(q))); a.add('LU', .35 * y); a.add('AO', .8 * y); a.add('AF', lerp(-.4, .5, q) * y); a.add('HP', -lean * (q * 2 - 1) * .6); a.add('EU', lerp(-.7, .5, q) * y); a.add('TU', lerp(-.3, .6, q) * y); } };
const ripple = (a, f, ay, ax, grow = .5) => { const n = a.segs.length; for (let i = 0; i < n; i++) { const k = 1 - grow + grow * (i / max(1, n - 1)) * 2, p = a.ph * TAU * f - i * (TAU / max(5, n) * 1.1); a.rot(a.segs[i], cos(p) * ax * k, sin(p) * ay * k, 0); } };

const STATES = {
  idle(a) {
    look(a); breathe(a); const t = a.t * a.tk, s = a.seed, H = a.heavy;
    if (a.floats) hover(a); else fold(a);
    switch (a.plan) {
      case 'biped': case 'golem': { const w = sin(t * 1.05 + s); a.add('RR', w * .045); a.add('PX', -w * .018); a.add('AF', .05 + sin(t * 1.05 + s + 1) * .12); a.add('BY', wob(t * .5, s) * .1); wag(a, 2.4, .2); break; }
      case 'quad': case 'dragon': a.add('RR', sin(t * .8 + s) * .025); a.add('PX', sin(t * .8 + s) * .012); wag(a, H > .55 ? 1.6 : 5.5, H > .55 ? .22 : .42); a.add('TU', .15); break;
      case 'bird': a.add('RP', sin(t * 1.3 + s) * .03); a.add('TU', sin(t * 1.3) * .1); if (!a.floats) { const q = fr(t * .13 + s); if (q > .9) a.add('WU', sin((q - .9) * 10 * PI) * abs(sin(t * 14)) * .4); } break;
      case 'blob': a.add('SQ', sin(t * 2.6 + s) * .055); a.add('RR', sin(t * 1.3 + s) * .06); break;
      case 'bug': for (let i = 0; i < a.legs.length; i++) a.rot(a.legs[i].j, 0, sin(t * 1.4 + i * 1.7) * .06, 0); a.add('RR', sin(t * 1.9 + s) * .04); a.add('PY', sin(t * 2) * .012); a.add('AF', sin(t * 1.6 + s) * .15); a.add('AO', sin(t * 1.1) * .12); break;
      case 'fish': a.add('RP', sin(t * 1.4) * .05 - .04); a.add('TU', sin(t * 1.4 + 1) * .22); wag(a, 1.2, .2); a.add('AO', sin(t * 1.4 + 2) * .15); break;
      case 'serpent': { const n = a.segs.length; for (let i = 0; i < n; i++) a.rot(a.segs[i], sin(t * 1.5 - i * .8 + s) * (a.floats ? .16 : .05), sin(t * 1.1 - i * .7 + s) * .15, 0); a.add('RR', sin(t * 1.1) * .06); break; }
    }
  },
  walk(a) { a.gait(false); }, run(a) { a.gait(true); },
  fall(a) { a.add('AO', 1.9 + sin(a.t * 13) * .2); a.add('LF', .25); a.add('LO', .2); a.add('LU', .15 + sin(a.t * 9) * .05); a.kick(sin(a.t * 9) * .25); a.add('HP', .2); a.add('SQ', .07); a.add('EU', -.5); if (a.wings) flap(a, 4, .7, .3); },
  fly(a) { const t = a.t * a.tk, big = a.heavy, burst = big > .3 ? .55 + .45 * smooth(clamp(wob(t * .55, a.seed) * 1.6 + .6 + a.climb * .6, 0, 1)) : 1;
    if (a.wings) flap(a, a.bugWing ? 10 : lerp(3.4, 1.15, big), (a.bugWing ? .75 : .85) * burst, .12 + (1 - burst) * .25);
    a.add('RP', .12 + a.spd * .16 - a.climb * .3); a.add('HP', -.1 - a.spd * .1); a.add('LF', -.9); a.add('LU', .2); a.add('AF', -.5); a.add('TU', -.05 + sin(a.flap - 1) * .1); wag(a, 1.5, .12); a.add('EU', .3 * a.spd);
    if (a.segs.length) ripple(a, 1, .15, .14); if (a.plan === 'blob') { a.add('PY', .1 + sin(t * 2.2) * .05); a.add('RR', sin(t * 1.4) * .08); a.add('AO', .4); } if (!a.wings && a.plan !== 'serpent') a.add('PY', sin(t * 2) * .04); },
  glide(a) { const t = a.t * a.tk; a.add('WU', .16 + sin(t * 1.3) * .05); a.outer(.1 + sin(t * 1.3 - .8) * .07); a.add('WS', .1); a.add('RP', (a.kid ? .75 : .14) - a.climb * .35); a.add('HP', a.kid ? -.6 : -.12); a.add('LF', (a.kid ? -.25 : -1.1) + sin(t * 3) * .06); a.add('AO', 1.45 + sin(t * 2.2) * .06); a.add('PY', sin(t * 1.3) * .03); a.add('TU', sin(t * 1.3 - 1) * .08); a.add('EU', .5); if (a.segs.length) ripple(a, .6, .1, .14); },
  swim(a) { const p = a.ph * TAU, s = sin(p), f = .4 + a.spd * .6;
    if (a.kid) { a.add('RP', .25 + .95 * a.spd); a.add('HP', -.2 - .75 * a.spd); a.add('ALF', 1.5 + s * 1.25 * f); a.add('ARF', 1.5 - s * 1.25 * f); a.add('AO', .35 + .2 * cos(p * 2)); a.kick(sin(p * 2) * .5 * f); a.add('PY', sin(p * 2) * .025); a.add('RR', s * .12 * f); return; }
    if (a.plan === 'fish') { a.add('RP', -cos(p) * .1 * f + .03); a.add('PY', s * .05 * f); for (let i = 0; i < a.tail.length; i++) a.rot(a.tail[i], sin(p - .9 - i * .9) * .42 * f, sin(a.t * .8 - i * .5) * .08, 0); a.add('AO', .1 + sin(p - .7) * .4 * f); a.add('AF', cos(p - .7) * .3 * f); a.add('HP', cos(p - .4) * .1 * f); return; }
    if (a.segs.length) { ripple(a, 1, .3, .06); a.add('PY', sin(p) * .03); return; }
    if (a.plan === 'blob') { a.add('SQ', sin(p * 2) * .09); a.add('PY', sin(p) * .04); a.add('RR', s * .12); return; }
    fold(a, .8); a.add('RP', -.12); a.add('HP', -.18); a.add('PY', sin(p * 2) * .025); a.add('RR', s * .07); legsCycle(a, .9, .45, .4, 1); armsSwing(a, .9, .8); a.add('TW', sin(p - 1) * .5); },
  sleep(a) { const b = sin(a.t * 1.35 * lerp(1, .6, a.heavy) + a.seed); a.add('EY', 1); a.add('SQ', -.07 + b * .045); a.add('BS', b * .05); fold(a, 1.05); a.add('EU', .45); a.add('AO', .15); a.add('HP', .3 + b * .05);
    switch (a.plan) { case 'quad': case 'dragon': a.add('LD', .8); a.add('LFF', 1.38); a.add('LBF', -1.3); a.add('LO', .25); a.add('HP', .12); a.add('HR', .16); a.add('TU', -.15); a.add('TW', .35); break;
      case 'biped': case 'golem': a.add('LD', .72); a.add('LF', 1.4); a.add('LO', .3); a.add('RP', .08 + b * .02); a.add('HP', .15); a.add('HR', .22); break;
      case 'bird': a.add('LD', .75); a.add('HP', .1); a.add('SQ', -.04); break; case 'bug': a.add('LD', .4); for (let k = 0; k < a.legs.length; k++) a.rot(a.legs[k].j, 0, 0, a.legs[k].side * .4); break;
      case 'blob': a.add('SQ', -.16); a.add('RR', .08); break; case 'serpent': for (let k = 0; k < a.segs.length; k++) a.rot(a.segs[k], 0, .5, 0); break; case 'fish': a.add('RR', .25); a.add('TU', -.1); break; } },
  sit(a) { breathe(a, .8); fold(a);
    if (a.kid) { a.add('LF', 1.25); a.add('LO', .55); a.add('AF', .95 + sin(a.t * 3) * .04 + a.spd * .15); a.add('AO', .02); a.add('RP', .06 + a.spd * .2); a.add('HP', -.08 - a.spd * .15); a.add('PY', abs(sin(a.ph * TAU)) * .03 * a.spd); look(a, .6); return; }
    look(a); if (a.plan === 'quad' || a.plan === 'dragon') { a.add('RP', -.5); a.add('HP', .42); a.add('LFF', -.48); a.add('LBF', 1.5); a.add('LO', .12); a.add('LD', .28); a.add('PZ', -.05); wag(a, 6, .5); a.add('TU', .45); }
    else if (a.legs.length && a.plan !== 'bug') { a.add('LD', .78); a.add('LF', 1.45); a.add('LO', .3); a.add('RP', -.06); a.add('AF', .2); a.kick(sin(a.t * 2.4) * .12); } else a.add('SQ', -.12 + sin(a.t * 2) * .03); },
  // ---- jobs: p = work cycle ----
  work_chop(a) { const p = fr(a.wk * .95), up = p < .55 ? smooth(p / .55) : max(0, 1 - (p - .55) / .11), hit = p > .66 ? sin((p - .66) / .34 * PI) * (1 - (p - .66) / .34) : 0; a.cyc(p, .66); a.workWing();
    a.add('AF', .35 + 2.35 * up - hit * .2); a.add('AO', .12 - .2 * up); a.add('RP', lerp(.4, -.28, up) - hit * .1); a.add('SQ', .12 * up - .22 * hit); a.add('HP', a.arms ? -.05 + up * .1 : lerp(.55, -.5, up)); a.add('PZ', a.arms ? 0 : lerp(.12, -.06, up)); a.add('EU', lerp(.5, -.4, up)); a.add('LO', .15); a.add('TU', up * .5); a.add('EY', hit); a.add('BY', up * .25); if (a.plan === 'quad') a.add('LFF', up * .4); },
  work_mine(a) { const p = fr(a.wk * .9), up = p < .5 ? smooth(p / .5) : max(0, 1 - (p - .5) / .12), hit = p > .62 ? sin((p - .62) / .38 * PI) * (1 - (p - .62) / .38) : 0; a.cyc(p, .62); a.workWing();
    a.add('PY', up * .1 * (1 - a.heavy)); a.add('ARF', .3 + 2.6 * up); a.add('ALF', .5 + 1.5 * up); a.add('AO', .1); a.add('RY', up * -.35); a.add('RP', lerp(.42, -.25, up)); a.add('SQ', .14 * up - .26 * hit); a.add('HP', a.arms ? 0 : lerp(.6, -.45, up)); a.add('RR', hit * .06); a.add('EU', lerp(.5, -.5, up)); a.add('EY', hit); if (a.plan === 'quad') { a.add('RP', -up * .3); a.add('LFF', up * 1.2); } },
  work_farm(a) { const p = a.wk * .62 * TAU, s = sin(p), h = abs(s); a.cyc(fr(a.wk * 1.24), .5); a.workWing(); // a happy watering dance
    a.add('RR', s * .16); a.add('PY', h * .07); a.add('SQ', (h - .5) * .14); a.add('ALF', 1.0 + s * .45); a.add('ARF', 1.0 - s * .45); a.add('AO', .3); a.add('HR', -s * .28); a.add('HP', .22); a.add('RP', .12); a.add('TW', s * .7); a.add('RY', sin(p * .5) * .35); a.add('EU', (h - .5) * .7); a.kick(s * .18); },
  work_dig(a) { const p = a.wk * 2.1 * TAU, s = sin(p); a.cyc(fr(a.wk * 2.1), .25); a.workWing(); const rest = smooth(clamp(sin(a.wk * .9) * 4 - 2.7, 0, 1)), k = 1 - rest; a.add('RP', .42 * k - .12 * rest); a.add('HP', -.05 + .25 * abs(s) * k - rest * .3); a.add('SQ', -.06 + abs(s) * .07 * k); a.add('HR', rest * .3);
    a.add('ALF', .9 + s * .8 * k); a.add('ARF', .9 - s * .8 * k); if (a.plan === 'quad' || a.plan === 'dragon') { a.add('PY', .02); for (let i = 0; i < a.legs.length; i++) if (a.legs[i].front) a.rot(a.legs[i].j, -.5 * k + s * a.legs[i].side * .75 * k, 0, 0); } a.add('TW', sin(p * .5) * .5); a.add('TU', .5); a.add('EU', s * .25); a.add('RY', sin(a.wk * 1.3) * .12); },
  work_cook(a) { const p = a.wk * .85 * TAU, s = sin(p), c = cos(p); a.cyc(fr(a.wk * .85), .5); a.workWing(); a.add('ARF', 1.25 + c * .3); a.add('ARO', s * .4 - .1); a.add('ALF', .5 + sin(p * .5) * .12); a.add('ALO', .45); a.add('RR', s * .08); a.add('RP', .12 + c * .07); a.add('BY', s * .14); a.add('HP', .22 + sin(p * .5) * .08); a.add('HR', sin(p * .5) * .22); a.add('SQ', sin(p * 2) * .035); wag(a, 5, .35); if (!a.arms) { a.add('RP', c * .1); a.add('RR', s * .12); a.add('HY', s * .4); } },
  carry(a) { a.gait(false, true); a.add('AF', a.kid ? 1.55 : 1.75); a.add('AO', -.08); a.add('RP', -.12); a.add('HP', .05); },
  stunned(a) { const t = a.t * 3.2 * lerp(1, .6, a.heavy); fold(a, .6); a.add('RR', sin(t) * .16); a.add('RP', cos(t) * .12); a.add('HR', sin(t - .8) * .42); a.add('HP', .2 + cos(t - .8) * .2); a.add('EY', .55 + sin(t * 1.4) * .15); a.add('AO', .25 + sin(t) * .15); a.add('AF', .1 + cos(t) * .2); a.add('LO', .16); a.add('EU', .7); a.add('SQ', -.05 + sin(t * 2) * .03); a.add('TU', -.4); a.add('JA', .25); for (let i = 0; i < a.segs.length; i++) a.rot(a.segs[i], 0, sin(t - i) * .14, 0); },
  aim(a) { a.gait(false, true); a.add('RY', -.45); a.add('HY', .42); a.add('ARF', -.75 + sin(a.t * 5) * .05); a.add('ARO', 1.15); a.add('ALF', 1.35); a.add('ALO', .1); a.add('RP', -.08); a.add('SQ', -.04); a.add('LO', .16); if (!a.arms) { a.add('SQ', -.1); a.add('HP', .15); } },
};
const SN = Object.keys(STATES), SF = SN.map(k => STATES[k]), NS = SN.length;
const V = new THREE.Vector3();

export class Rigged {
  constructor(g, sp) {
    this.g = g; this.sp = sp || null; this.kid = !sp; const ud = g.userData || {}, r = ud.rig || {}; this.rig = r;
    this.plan = sp?.plan || 'biped'; this.H = ud.height || sp?.size || 1.5; this.R = ud.radius || this.H * .4; const size = sp?.size || 1.1;
    this.heavy = clamp(Math.log2(size / .75) / 3.3, 0, 1); this.tk = lerp(1.12, .5, this.heavy); this.shotK = lerp(1.08, .62, this.heavy);
    this.floats = FLOATERS.has(sp?.id) || (this.plan === 'bug' && !!r.wingL && !/horn|clamp/i.test(sp?.name)); this.hops = HOPPERS.has(sp?.id); this.crab = sp?.id === 'snipclaw';
    // joint table
    this.J = []; const map = new Map(), list = [];
    const reg = o => { if (!o || !o.isObject3D) return -1; if (map.has(o)) return map.get(o); const i = this.J.length; this.J.push(o); map.set(o, i); list.push(o.position.x, o.position.y, o.position.z, o.rotation.x, o.rotation.y, o.rotation.z, o.scale.x, o.scale.y, o.scale.z); return i; };
    const arr = v => (Array.isArray(v) ? v : v ? [v] : []).map(reg).filter(i => i >= 0);
    this.root = reg(r.root || g.children[0]); this.body = reg(r.body); this.head = reg(r.head); this.eyes = reg(r.eyes); this.jaw = reg(r.jaw);
    if (this.root >= 0) this.J[this.root].rotation.order = 'YXZ'; if (this.head >= 0) this.J[this.head].rotation.order = 'YXZ';
    this.aL = reg(r.armL || r.finL); this.aR = reg(r.armR || r.finR); this.fin = !r.armL && !!r.finL; this.arms = this.aL >= 0 && !this.fin;
    this.wL = reg(r.wingL); this.wR = reg(r.wingR); this.wL2 = reg(r.wingL2); this.wR2 = reg(r.wingR2); this.wings = this.wL >= 0; this.bugWing = this.plan === 'bug';
    for (const w of [this.wL, this.wR, this.wL2, this.wR2]) if (w >= 0) this.J[w].rotation.order = 'ZYX';
    this.ears = arr(r.ears); this.tail = arr(r.tail); this.extra = arr(r.extra); this.segs = arr(r.seg);
    const at = o => { V.set(0, 0, 0); for (let p = o; p && p !== g; p = p.parent) V.add(p.position); return V; };
    this.rootY = this.root >= 0 ? this.J[this.root].position.y : 0;
    this.legs = []; const leg = (o, front, side, walk, trot, gallop) => { const j = reg(o); if (j < 0) return; const p = at(o); this.legs.push({ j, front, side: Math.sign(p.x) || side, len: max(.05, p.y), walk, trot, gallop, bug: false }); };
    if (r.legFL || r.legBL) { leg(r.legBL, false, 1, 0, 0, 0); leg(r.legFL, true, 1, .25, .5, .46); leg(r.legBR, false, -1, .5, .5, .13); leg(r.legFR, true, -1, .75, 0, .6); }
    else if (r.legL || r.legR) { leg(r.legL, false, 1, 0, 0, 0); leg(r.legR, false, -1, .5, .5, .5); }
    if (Array.isArray(r.legs)) { const o = r.legs.filter(x => x?.isObject3D).map(l => ({ l, x: at(l).x, z: at(l).z })); for (const s of [1, -1]) o.filter(q => (Math.sign(q.x) || 1) === s).sort((a, b) => b.z - a.z).forEach((q, i) => { const ph = fr((s > 0 ? 0 : .5) + i * .5); leg(q.l, false, s, ph, ph, ph); this.legs[this.legs.length - 1].bug = true; }); }
    this.legLen = this.legs.length ? this.legs.reduce((s, l) => s + l.len, 0) / this.legs.length : 0;
    const sd = j => j < 0 ? 1 : Math.sign(at(this.J[j]).x) || 1; this.sL = this.aL >= 0 ? sd(this.aL) : 1; this.sR = this.aR >= 0 ? sd(this.aR) : -1; this.swL = this.wings ? sd(this.wL) : 1; this.swR = -this.swL;
    this.spin = sp?.id === 'puffin' && this.extra.length ? this.extra[0] : -1; this.spinA = 0; this.lie = this.R * .72 - this.rootY;
    const n = this.J.length; this.b0 = Float32Array.from(list); this.buf = new Float32Array(n * 9); this.c = new Float32Array(NC);
    // springy bits: ears, tails, extras. value and speed on two axes
    this.sp2 = [...this.ears.map((j, i) => ({ j, k: 130, d: 9, side: sd(j), i, kind: 0 })), ...this.tail.map((j, i) => ({ j, k: 90 / (1 + i * .3), d: 8, side: 1, i, kind: 1 })), ...this.extra.map((j, i) => ({ j, k: 160, d: 8, side: sd(j), i, kind: 2 }))].map(o => ({ ...o, a: 0, av: 0, b: 0, bv: 0 }));
    this.W = new Float32Array(NS); this.state = 'idle'; this.W[0] = 1; this.seed = Math.random() * 30;
    this.t = Math.random() * 9; this.ph = Math.random(); this.wk = Math.random(); this.flap = 0; this.flapRate = 0; this.w = 1; this.spd = 0; this.v = 0; this.climb = 0; this.bank = 0; this.lunge = 0; this.lungeNow = 0; this.onWork = null; this.lastP = 0;
    this.blinkT = 1 + Math.random() * 3; this.s0 = { d: null, t: 0, len: 1, cb: null, w: 0, name: '' }; this.s1 = { d: null, t: 0, len: 1, cb: null, w: 0, name: '' };
    this.px = g.position.x; this.py = g.position.y; this.pz = g.position.z; this.pyaw = g.rotation.y; this.lastRY = 0; this.lastRP = 0; this.first = true;
  }
  // ---- helpers used by the states ----
  add(k, v) { this.c[C[k]] += v * this.w; }
  rot(j, x, y, z) { if (j < 0) return; const b = this.buf, w = this.w; j *= 9; b[j + 3] += x * w; b[j + 4] += y * w; b[j + 5] += z * w; }
  pos(j, x, y, z) { if (j < 0) return; const b = this.buf, w = this.w; j *= 9; b[j] += x * w; b[j + 1] += y * w; b[j + 2] += z * w; }
  outer(a) { this.rot(this.wL2, 0, 0, a * this.swL); this.rot(this.wR2, 0, 0, a * this.swR); }
  kick(a) { for (let i = 0; i < this.legs.length; i++) this.rot(this.legs[i].j, a * this.legs[i].side, 0, 0); }
  workWing() { if (this.floats) hover(this); else fold(this); }
  cyc(p, at) { if (this.w > .6 && this.lastP < at && p >= at && this.onWork) this.onWork(); this.lastP = p; }
  gait(run, soft) {
    const H = this.heavy, a = this, w0 = this.w, p = this.ph * TAU, bob = lerp(.055, .028, H);
    if (soft) { const k = smooth(clamp(max(this.v * 1.2, this.spd * 3), 0, 1)); this.w = w0 * (1 - k); breathe(this, .6); this.w = w0 * k; if (k < .01) { this.w = w0; fold(this); return; } }
    if (this.floats) { hover(this); a.add('RP', run ? .3 : .16); a.add('HP', run ? -.2 : -.1); a.add('RR', sin(p) * .07); if (this.segs.length) ripple(this, 1, .16, .2); a.add('TU', .3); this.w = w0; return; }
    fold(this);
    switch (this.plan) {
      case 'quad': case 'dragon':
        if (run) { legsCycle(this, lerp(.95, .6, H), .38, .9, lerp(2, 1.55, H)); a.add('PY', lerp(.1, .035, H) * (sin(p - 1.2) + .7)); a.add('RP', sin(p + .5) * lerp(.2, .08, H)); a.add('HP', -sin(p + .1) * lerp(.24, .12, H)); a.add('SQ', -sin(p + 1.6) * .06); a.add('EU', .45 + sin(p - .6) * .3); a.add('TU', .3 - sin(p) * .25); a.add('PZ', sin(p + 1.2) * .03); }
        else { const m = clamp(this.spd * 1.6 - .25, 0, 1) * (1 - H * .7); legsCycle(this, lerp(.55, .42, H), .58, .75, m); a.add('PY', bob * abs(sin(p + .6))); a.add('RR', sin(p) * lerp(.05, .085, H)); a.add('PX', sin(p) * lerp(.01, .03, H)); a.add('RY', cos(p) * .05); a.add('HP', sin(p * 2 + .4) * .07 + .03); a.add('HR', -sin(p) * .06); a.add('HY', -cos(p) * .06); a.add('SQ', -cos(p * 2) * .025); a.add('TW', sin(p - .8) * .35); a.add('TU', .1); a.add('EU', sin(p * 2) * .15); }
        break;
      case 'biped': case 'golem':
        if (this.hops) { hopCycle(this, run ? .42 : .24, run ? .3 : .18); break; }
        if (run) { legsCycle(this, lerp(.95, .6, H), .42, 1.0, 1); a.add('PY', lerp(.09, .035, H) * abs(sin(p + .5))); a.add('RP', lerp(.24, .14, H)); a.add('HP', -.16 + sin(p * 2) * .05); armsSwing(this, lerp(1.15, .7, H), this.kid ? .25 : .05); a.add('AO', .28); a.add('RY', sin(p) * .14); a.add('HY', -sin(p) * .12); a.add('RR', cos(p) * lerp(.05, .1, H)); a.add('SQ', -cos(p * 2 + 1) * .05); a.add('EU', .4 + sin(p * 2) * .3); a.add('TW', sin(p) * .35); }
        else { legsCycle(this, lerp(.6, .42, H), .56, .85, 1); a.add('PY', bob * abs(sin(p + .5))); a.add('RR', cos(p - .4) * lerp(.075, .11, H)); a.add('PX', cos(p - .4) * lerp(.012, .035, H)); armsSwing(this, lerp(.65, .4, H)); a.add('AO', .16); a.add('RY', sin(p) * .1); a.add('HY', -sin(p) * .08); a.add('HR', -cos(p - .4) * .08); a.add('HP', sin(p * 2) * .05); a.add('SQ', -cos(p * 2 + 1) * .03); a.add('RP', .05); a.add('TW', sin(p) * .3); a.add('EU', sin(p * 2) * .2); }
        break;
      case 'bird': if (run && H < .3) { hopCycle(this, .3, .2); flap(this, 4.5, .6, .5); a.add('WS', -.7); a.add('WO', -1.1); } else { legsCycle(this, .7, .52, .9, 1); a.add('RR', cos(p - .3) * lerp(.17, .09, H)); a.add('PY', bob * abs(sin(p + .5))); a.add('HP', sin(p * 2) * .16); a.add('PZ', cos(p * 2) * .012); a.add('TW', -cos(p) * .3); a.add('SQ', -cos(p * 2) * .035); if (run) { a.add('WS', -.5); a.add('WU', .5 + abs(sin(p * 2)) * .3); } } break;
      case 'blob': hopCycle(this, lerp(run ? .42 : .24, .12, H), run ? .26 : .15); break;
      case 'bug': legsCycle(this, run ? .62 : .45, .54, .5, 1); a.add('PY', bob * abs(sin(p)) * .8); a.add('RR', sin(p) * lerp(.09, .05, H)); a.add('RP', sin(p * 2) * .03); a.add('AF', .3 + sin(p) * .2); a.add('AO', .2 + cos(p * 2) * .12); a.add('HP', sin(p * 2) * .06); a.add('EU', sin(p * 2) * .3); if (this.crab) { a.add('RY', .95); a.add('HY', -.35); } break;
      case 'fish': { const q = fr(this.ph), u = sin(q * PI); a.add('PY', .13 * u); a.add('RP', cos(q * TAU) * -.2); a.add('SQ', .09 * u - .07); a.add('AF', cos(q * TAU) * .7); a.add('AO', .3 + u * .5); a.add('TU', -cos(q * TAU - .8) * .45); a.add('HP', cos(q * TAU) * .16); break; } // seal gallumph
      case 'serpent': ripple(this, 1, run ? .42 : .32, .03, .3); a.add('RY', -sin(p) * (run ? .2 : .14)); a.add('HY', sin(p) * .1); a.add('PY', abs(sin(p)) * .025); a.add('HP', sin(p * 2) * .06); break;
    }
    this.w = w0;
  }
  // ---- public ----
  set(s) { if (this.kid && s === 'fly') s = 'fall'; if (s === this.state || !STATES[s]) return; this.state = s; if (this.s0.d?.hold && this.s0.t >= this.s0.len) this.release(); }
  release() { const s = this.s1, o = this.s0; if (!o.d) return; s.d = o.d; s.t = o.t; s.len = o.len; s.w = 1; o.d = null; }
  timeOf(n) { const d = SHOTS[n]?.[this.plan] || SHOTS.hop[this.plan], len = d.dur / this.shotK; return { dur: len, hit: len * d.hit }; }
  play(n, cb) {
    const d = SHOTS[n]?.[this.plan]; if (!d) { cb?.(); return { dur: 0, hit: 0 }; }
    const o = this.s0, f = o.d ? o.cb : null; o.cb = null; this.release();
    o.d = d; o.t = 0; o.len = d.dur / this.shotK; o.cb = cb || null; o.name = n; if (n === 'attack_bonk') { this.lungeNow = clamp(this.lunge || this.H * .7, .2, max(3.5, this.H)); this.lunge = 0; }
    if (n === 'spawn') this.update(.001, this.spd); f?.(); return { dur: d.dur / this.shotK, hit: d.dur / this.shotK * d.hit };
  }
  get busy() { return !!this.s0.d; }
  get playing() { return this.s0.d ? this.s0.name : null; }
  seat(out) { const s = this.g.userData.seat; if (!s || this.root < 0) return out.set(0, this.H, 0); const j = this.J[this.root], b = this.b0, i = this.root * 9; return out.set(s.x - b[i], s.y - b[i + 1], s.z - b[i + 2]).multiply(j.scale).applyEuler(j.rotation).add(j.position); }
  _shot(s, w) { const u = clamp(s.t / s.len, 0, 1), d = s.d, c = this.c; for (let i = 0; i < d.ch.length; i++) c[d.ch[i]] += K(d.tr[i], u) * w; }
  update(dt, speed01 = 0) {
    if (!(dt > 0)) return; dt = min(dt, .1); const g = this.g; this.t += dt; this.c.fill(0); this.buf.fill(0);
    // how the group really moves
    const dx = g.position.x - this.px, dy = g.position.y - this.py, dz = g.position.z - this.pz; let dw = g.rotation.y - this.pyaw; dw -= Math.round(dw / TAU) * TAU; this.px = g.position.x; this.py = g.position.y; this.pz = g.position.z; this.pyaw = g.rotation.y;
    let v = Math.hypot(dx, dz) / dt, vy = dy / dt, yr = clamp(dw / dt, -8, 8); if (this.first || v > 60) { v = this.v; vy = 0; yr = 0; this.first = false; }
    const e = 1 - Math.exp(-dt * 10); this.v += (v - this.v) * e; this.spd += (clamp(speed01, 0, 1.3) - this.spd) * e; this.climb += (clamp(vy / 6, -1, 1) - this.climb) * e; this.bank += (clamp(-yr * .22, -.5, .5) - this.bank) * (1 - Math.exp(-dt * 6));
    // step rate from true speed and leg length
    const run = this.state === 'run', L = this.legLen || this.H * .35, stride = this.plan === 'blob' || this.hops || this.plan === 'fish' ? this.H * (run ? 2.2 : 1.4) : this.plan === 'serpent' ? this.H * 1.1 : 4 * L * sin(run ? .85 : .5) / (run ? .8 : 1.1), sp = this.v > .15 ? this.v : (.25 + this.spd) * stride * (run ? 2 : 1.5) * this.tk;
    let rate = clamp(sp / max(.12, stride), .5 * this.tk, (run ? 3.3 : 2.5) * lerp(1, .62, this.heavy)); if (this.state === 'swim') rate = (.65 + this.spd) * this.tk; else if (this.state === 'fly' || this.state === 'glide') rate = (.75 + this.spd * .5) * this.tk;
    this.ph = (this.ph + rate * dt) % 1000; this.wk += dt * lerp(1.1, .75, this.heavy);
    // blend the looped states
    const W = this.W; let sum = 0; for (let i = 0; i < NS; i++) { W[i] = clamp(W[i] + (SN[i] === this.state ? dt / .16 : -dt / .2), 0, 1); sum += smooth(W[i]); } sum = max(sum, .001);
    const s0 = this.s0, s1 = this.s1; let m0 = 0; if (s0.d) { s0.t += dt; const u = s0.t / s0.len; s0.w = s0.name === 'spawn' ? 1 : min(1, s0.t / .05); m0 = s0.d.mask * smooth(clamp(s0.t / .09, 0, 1)) * (s0.d.hold ? 1 : smooth(clamp((1 - u) / .25, 0, 1))); }
    if (s1.d) { s1.w -= dt / .13; if (s1.w <= 0) s1.d = null; else { s1.t = min(s1.t + dt, s1.len); if (s1.d.hold) m0 = max(m0, s1.w); } }
    const fr0 = this.flapRate; this.flapRate = 0;
    for (let i = 0; i < NS; i++) if (W[i] > .001) { this.w = smooth(W[i]) / sum * (1 - m0); SF[i](this); }
    if (m0 > 0 && this.wings && !this.floats && this.state !== 'fly' && this.state !== 'glide') { this.w = m0; fold(this); } this.w = 1; // stay tucked while a one-shot masks the loop
    this.flap = (this.flap + TAU * max(fr0, .5) * this.tk * dt) % (TAU * 1000);
    if (s1.d) this._shot(s1, s1.w); let done = null; if (s0.d) { this._shot(s0, s0.w); if (s0.t >= s0.len) { done = s0.cb; s0.cb = null; if (s0.d.hold) s0.t = s0.len; else s0.d = null; } }
    this.blinkT -= dt; if (this.blinkT < 0) this.blinkT = Math.random() < .2 ? .28 : 1.8 + Math.random() * 3.6;
    this._apply(dt, this.blinkT < .17 ? max(0, sin(this.blinkT / .17 * PI)) : 0, yr, vy); done?.();
  }
  _apply(dt, bk, yr, vy) {
    const c = this.c, B = this.buf, b0 = this.b0, H = this.H, r = this.root * 9; this.w = 1; const go = max(this.spd, min(1, this.v / 4));
    if (this.root >= 0) { const sq = clamp(c[C.SQ], -.7, .5), su = max(.02, 1 + c[C.SU]), sy = (1 + sq) * su, sx = (1 - sq * .5) * su;
      B[r + 3] += c[C.RP]; B[r + 4] += c[C.RY]; B[r + 5] += c[C.RR] + this.bank * go; B[r] += c[C.PX] * H; B[r + 2] += c[C.PZ] * H + c[C.LG] * (this.lungeNow || H * .6);
      B[r + 1] += c[C.PY] * H - c[C.LD] * this.legLen + c[C.LIE] * this.lie - this.rootY * (1 - sy); B[r + 6] += sx - 1; B[r + 7] += sy - 1; B[r + 8] += sx - 1; }
    if (this.body >= 0) { const j = this.body * 9; B[j + 3] += c[C.BP]; B[j + 4] += c[C.BY]; B[j + 5] += c[C.BR]; if (this.body !== this.root) { B[j + 6] += c[C.BS]; B[j + 8] += c[C.BS]; } }
    if (this.head !== this.root) this.rot(this.head, c[C.HP], c[C.HY] + clamp(yr * .1, -.35, .35), c[C.HR]); this.rot(this.jaw, c[C.JA] * .6, 0, 0);
    const f = this.fin ? .5 : 1; this.rot(this.aL, -(c[C.AF] + c[C.ALF]) * f, 0, (c[C.AO] + c[C.ALO]) * this.sL * f); this.rot(this.aR, -(c[C.AF] + c[C.ARF]) * f, 0, (c[C.AO] + c[C.ARO]) * this.sR * f);
    if (this.wings) { const u = clamp(c[C.WU], this.plan === 'bird' ? -1.6 : -1.35, 1.5), s = max(0, c[C.WS]), o = max(0, c[C.WO]); this.rot(this.wL, 0, s * this.swL, u * this.swL); this.rot(this.wR, 0, s * this.swR, u * this.swR); this.rot(this.wL2, 0, o * this.swL, 0); this.rot(this.wR2, 0, o * this.swR, 0); const fd = clamp(c[C.FD], 0, 1); if (fd > 0 && this.wL2 >= 0) { B[this.wL * 9 + 6] -= .22 * fd; B[this.wR * 9 + 6] -= .22 * fd; B[this.wL2 * 9 + 6] -= .3 * fd; B[this.wR2 * 9 + 6] -= .3 * fd; } }
    for (let i = 0; i < this.legs.length; i++) { const l = this.legs[i]; if (l.bug) { this.rot(l.j, 0, -l.side * c[C.LF] * .4, l.side * (c[C.LO] + c[C.LU]) * .8); continue; } this.rot(l.j, -(c[C.LF] + (l.front ? c[C.LFF] : c[C.LBF])), 0, c[C.LO] * l.side); this.pos(l.j, 0, max(0, c[C.LU]) * l.len, 0); }
    if (this.eyes >= 0) { const j = this.eyes * 9, k = clamp(max(c[C.EY], bk), 0, 1); B[j + 7] -= .9 * k; B[j + 6] += .08 * k; }
    // springy follow-through, driven by vertical speed, turning and pitching
    const ry = c[C.PY] * H, vyr = (ry - this.lastRY) / dt + clamp(vy, -9, 9) * .6, rp = c[C.RP] + c[C.HP], vp = clamp((rp - this.lastRP) / dt, -9, 9); this.lastRY = ry; this.lastRP = rp; const vn = clamp(vyr / max(.5, H), -5, 5), wind = go * .3, slow = lerp(1, .45, this.heavy), sl2 = Math.sqrt(slow);
    for (let i = 0; i < this.sp2.length; i++) { const s = this.sp2[i], k = s.k * slow, d = s.d * sl2; let ta, tb;
      if (s.kind === 0) { ta = clamp(c[C.EU] * .35 + vn * .12 - vp * .05, -1, 1) + wind * .6; tb = clamp(-yr * .08, -.3, .3) + sin(this.t * .9 + s.i * 2 + this.seed) * .03; }
      else if (s.kind === 1) { const u = 1 / (1 + s.i * .25); ta = (c[C.TU] * .5 - vn * .09) * u + sin(this.t * 1.7 - s.i * .7) * .03; tb = (c[C.TW] - clamp(yr * .16, -.6, .6)) * u; }
      else { ta = vn * .07 - vp * .03 + sin(this.t * 2.1 + s.i * 1.9) * .05; tb = clamp(-yr * .06, -.25, .25) + sin(this.t * 1.7 + s.i * 2.7) * .05; }
      for (let q = dt; q > .0001; q -= .02) { const h = min(q, .02); s.av += ((ta - s.a) * k - s.av * d) * h; s.a += s.av * h; s.bv += ((tb - s.b) * k - s.bv * d) * h; s.b += s.bv * h; } s.a = clamp(s.a, -1.2, 1.2); s.b = clamp(s.b, -1.2, 1.2);
      if (s.kind === 0) this.rot(s.j, -s.a, 0, s.b - s.a * .35 * s.side); else if (s.kind === 1) this.rot(s.j, s.a, s.b, 0); else this.rot(s.j, s.a, 0, s.b); }
    if (this.spin >= 0) { this.spinA = (this.spinA + dt * (this.sp.id === 'puffin' ? 5 + go * 16 + (this.state === 'fly' ? 14 : 0) : 2)) % TAU; B[this.spin * 9 + 4] += this.spinA; }
    // write out
    const J = this.J; for (let i = 0, k = 0; i < J.length; i++, k += 9) { const o = J[i]; o.position.set(b0[k] + B[k], b0[k + 1] + B[k + 1], b0[k + 2] + B[k + 2]); o.rotation.set(b0[k + 3] + B[k + 3], b0[k + 4] + B[k + 4], b0[k + 5] + B[k + 5]); o.scale.set(b0[k + 6] * max(.01, 1 + B[k + 6]), b0[k + 7] * max(.01, 1 + B[k + 7]), b0[k + 8] * max(.01, 1 + B[k + 8])); }
  }
}
export const ANIM_STATES = SN, ANIM_SHOTS = Object.keys(SHOTS);
