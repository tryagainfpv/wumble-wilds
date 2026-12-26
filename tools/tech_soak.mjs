import fs from 'fs'; import { open } from './lib.mjs'; const { p, close } = await open({ url: 'index.html?test&new&q=1&warm' }); const inj = fs.readFileSync(new URL('./tech_inj.js', import.meta.url), 'utf8');
const ev = (f, a) => p.evaluate(f, a); try { await p.evaluate(inj); await ev(() => { T.install(); G.hud.start(true); for (let i = 0; i < 30; i++) { T.pad(); G.step(1 / 30); } G.draw(); });
  console.log('start', await ev(() => T.count()));
  const places = await ev(() => { const ids = (window.__sp = null, []); return [[0, 12], ...G.world.landmarks.map(l => [l.x, l.z])]; });
  const bosses = await ev(async () => (await import('./js/data.js')).SPECIES.filter(s => s.boss).map(s => [s.x + 16, s.z + 4]));
  const spots = process.argv[4] === 'boss' ? [...bosses, [0, 12], [330, -1000], [-700, 300]] : [...places, [1950, -1900], [1200, 1200], [-1500, 1500], [-1500, -1500], [0, -2300], [2300, 300], [-2500, 0], [300, 2600]];
  const mins = +(process.argv[2] || 3), stock = process.argv[3] !== 'fresh';
  if (stock) await ev(() => { for (const id of ['drakelet', 'galloper', 'splashy', 'toastle', 'bizzle', 'sproutle']) try { G.newBuddy(id, 12); } catch (e) { console.log('nb ' + id + e.message); } G.S.res = { wood: 300, stone: 300, berry: 100, gem: 100, treat: 50 }; });
  for (let s = 0; s < spots.length; s++) { const [x, z] = spots[s]; await ev(([x, z, s]) => { T.rnd = s * 977 + 3; T.note = 'spot ' + s; if (G.mode === 'play') G.player.teleport(x, z); }, [x, z, s]);
    for (let m = 0; m < mins * 2; m++) await ev(() => T.run(30)), await p.waitForTimeout(20); await ev(() => { G.draw(); G.draw(); });
    console.log(s, x | 0, z | 0, await ev(() => `${T.count()} mode=${G.mode} calls=${G.renderer.info.render.calls} buddies=${G.S.buddies.length} pieces=${G.S.pieces.length} biome=${G.player.biome}`)); }
  console.log(await ev(() => T.report())); console.log('BAD', JSON.stringify(await ev(() => T.bad), null, 1)); console.log('ERRS', await ev(() => __errs.join('\n')));
} finally { await close(); }
