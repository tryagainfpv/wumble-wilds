# Version 2: a longer game (binding design)
Why: version 1 could be finished in one hour. Wumbles were caught without a real fight, bosses died to mashing in a minute, everything was open at once, and the base didn't matter.
Target: about 6 to 8 hours for a 6-year-old to catch all ten bosses, with something nice every 2-3 minutes. All golden rules in CONTRACT.md still hold: pictures not words, nothing is ever lost, no research tree, controller only, bright cel look.

**The loop (one picture sentence):** build home -> Home Tree grows -> friends get stronger -> beat the next boss -> new things for home.

1. **Home Tree** (`GROW`, `LEVEL_CAP` in data.js; `G.S.stars`, `G.S.given`, `G.cap()` in core.js). It stands at home and visibly grows with each star. It shows what it wants as pictures with ticks. X hands over things. Growing is a big celebration, and every friend may now get stronger.
2. **Getting stronger:** wumbles gain levels from fights (small), treats (cost grows: 1 + floor(level / 5) treats a level) and the training yard `st_gym` (fighters at a station: steady, also when away). Never above `G.cap()`. A wumble at the cap shows the Home Tree picture, so he knows home must grow.
3. **Catching is a real fight.** An orb thrown at a wumble with plenty of energy just bounces off with a sword picture. First you fight: it fights back, moves about, has clear warning circles and its own hearts. At low energy it gets dizzy and can be caught. Only the tutorial friends are given freely.
4. **Bosses:** mashing fails, dodging and the right type win. They wake in groups (`WAVES`, `G.awake(id)`).
Events: 'grew' {stars}, plus those in CONTRACT.md. `statsAt(sp, lvl, true)` is for a boss in its lair; without `true` it's a friend.
Shared numbers live in data.js. Changing one is fine if a simulation backs it: note it here.

## Home, as built (logic)
- **Home Tree** stands at (0,-12) and keeps its own 12 m square free. X = big picture panel. A gives everything he has that is wanted; with nothing to give, A opens building with the next wanted piece already picked. It grows by itself once all is ticked and he is within 60 m of it. Gift: 2 + stars treats, berries, later gems. API on `G.base`: `wishes() canGive() openTree() nextBuild() treePos treatCost(lvl) trainSecs(lvl) toGym(buddy, station) freeB(buddy)`. Pictures: `treeIcon(stars)` in icons.js.
- **Training yard**: the next level takes 40 + 8 x level seconds each, two friends a yard. `levelup` comes with `by: 'train'`. Somebody always stays in the team.
- **While the game is closed** (at most 2 h): workers do 10% of normal (about 12 minutes' worth a night), training 50%. A full night of normal work would have paid for several stars.
- **Changed numbers** (from `node tools/logic_econ.mjs`): job rates 6/6/6/2/2 -> 4/4/4/1.5/1.5, yard costs 10 stone, `GROW` wants much more from star 3 on. Cooks rest at 60 treats (or what the tree wants), so they do not eat all the berries.
- **Ideas in the corner** never name a boss, or set the arrow to one, unless somebody in the team is at least boss level - 3. The map still lets him choose any awake boss himself.

Timeline, average of 29 simulated children who do something useful half of the time (45-minute sessions, 4 to 10 workers over time):

| Star | took (min) | at (min) | bosses needed |
|---|---|---|---|
| 2 | 7 (after 9 min of guided start) | 16 | 0 |
| 3 | 15 | 30 | 0 |
| 4 | 25 | 55 | 1 |
| 5 | 40 | 95 | 2 |
| 6 | 47 | 142 | 3 |
| 7 | 54 | 195 | 5 |
| 8 | 50 | 245 | 6 |
| 9 | 68 | 313 | 8 |
| 10 | 58 | 370 | 9 |

All ten bosses: about 6.2 h (5.9 h busy child, 6.3 h dreamy one). Boss visits are simulated as 6 to 10 minutes: a won fight measured 2 to 5 minutes with the pretend child (equal level), plus the ride there and back and now and then a second try. Those children are simulated; no real child has timed this yet. To make it longer or shorter, scale `give` in `GROW` and run the simulation again.

## Shortcuts closed by playtesting
- Boss fights are on foot: he hops off when the boss wakes, and the strongest friend jumps out by itself if the one he rode is much weaker.
- B only helps when something is coming. A jump for nothing makes the buddy puff 1.3 s (`PUFF`), so hammering RB+B loses (`node tools/battle_test.mjs boss mossback both 3`).
- A buddy does not fight a boss when the child is more than 26 m away. From high in the sky nobody hits anybody. Swapping gives no free extra hit. Berries add 10% a berry, not 25%.
- Nothing tall stands within 48 m of a lair (`inArena` in world.js). `node tools/lairs.mjs` checks all ten from four sides and writes /tmp/lairs.jpg.
- Ideas: empty work places ask for a new helper (two each from star 4), treats go to small friends before a boss, and pickers start on a friend for whom A does something useful.
**Fight numbers** (js/battle.js top, tuned with `node tools/battle_test.mjs wild|boss`): damage is a share of energy, by level gap, not hp/atk. Buddy 5+ levels under a boss: hits do about a third. Right type x1.9, wrong x0.5. Boss = 22 plain hits, only while worn out (5.6 s), which only comes after its big trick misses. Hitting the shield makes the buddy dizzy. Events: 'dodge' {yaw}, 'bossWorn', 'bossLost' {species, weak}, 'bossesAwake' {ids}. A hurt child heals again after 4 s (was 6).
