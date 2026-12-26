// pictures of the ten Home Trees and the training yard: node tools/logic_tree.mjs
import fs from 'fs'; import { open } from './lib.mjs'; const { p, close } = await open({ url: 'tools/logic_tree.html', w: 1500, h: 900, ready: 'window.done' }); try { await p.screenshot({ path: 'shots/v2_home_trees.png' }); console.log(await p.evaluate(() => window.done)); } finally { await close(); }
