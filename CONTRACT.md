# Wumble Wilds: crew blueprint
A bright cel-shaded open-world creature-catching game for a child who is just learning to read, played ONLY with an Xbox controller, in a desktop browser (three.js, ES modules, no downloads, everything made by code).
Read `js/data.js` (all content), `js/core.js` and `js/main.js` first. All designs must be ORIGINAL: nothing that resembles a named creature, ball, logo or UI from an existing game.

## Golden rules
0. TOP RULE: fully 3D open world, BRIGHT VIBRANT colours, CEL-SHADED textures on everything: clear 2-3 step light bands, tinted (blue/violet) shade, crisp ink lines, painted-looking surface detail, saturated candy palette. Nothing dull, muddy, washed out or realistic. The director rejects work that breaks this.
1. A 5-year-old can play. Pictures not words. Any on-screen text is at most 1-3 short words, big and round, and also spoken with `G.say('...')`. Never paragraphs.
2. Nobody loses anything. No death: hearts empty = nap, wake at home. No timers, hunger, weight, breakage, research or tech tree.
3. Forgiving: huge aim assist, big interaction radius, no precision needed.
4. Juice: things squash, pop, sparkle and make a sound.
5. No input except controller. Never print keyboard keys. (`window.__pad` is a test-only fake pad, see core.js.)
6. Cel look: use `toon()` / `toonVC()` from js/look.js for every lit surface. Bright, saturated, tinted shadows. No grey mush.
7. Speed: 60 fps on a normal gaming PC, OK on a laptop. Merge geometry with vertex colours, instance repeats, no per-frame allocations in hot loops, dispose what you drop. Whole frame under ~500 draw calls and ~1.5M triangles.

## Who owns which file (edit ONLY your own; need a change elsewhere? message the owner or `main` with SendMessage)
| Agent | Files |
|---|---|
| director (`main`) | data.js, core.js, main.js, look.js, player.js, hud.js, index.html, tools/ |
| `artist` | creatures.js (models), props.js (base pieces, stations, items, orb), icons.js |
| `animator` | anim.js, fx.js, audio.js |
| `logic` | base.js, tutorial.js |
| `world` | world.js, env.js |
| `battle` | battle.js |
Stubs with the right exports already exist, so the game boots now. Keep the exports and signatures below; add more if you like. Replace a stub's file wholesale. Keep the game booting at all times: check after each save.
You may put a private test page/script in tools/<yourname>*. Put screenshots in shots/<yourname>_*.png. LEAVE AT LEAST ONE GOOD-LOOKING FRESH SCREENSHOT there about every 8 minutes.

## G (from core.js): the shared object
G.scene, G.camera, G.renderer, G.THREE, G.time (s), G.dt, G.mode ('title'|'play'|'build'|'menu'|'cut'), G.S (saved state), G.input, G.player, G.world, G.env, G.base, G.battle, G.fx, G.audio, G.hud, G.tut
Events: G.on(name,fn), G.emit(name,data): 'caught'{species,buddy}, 'bossCaught'{species}, 'fainted'{actor}, 'placed'{piece}, 'gathered'{res,n}, 'assigned'{buddy,station}, 'threw', 'mounted'{actor}, 'dismounted', 'levelup'{buddy}, 'nap', 'biome'{biome}, 'swapped'{buddy}
G.addRes(res,n) adds (negative takes) and emits. G.canPay(cost), G.pay(cost).
G.say(text) speaks aloud. G.save() is automatic; only G.S is saved, so keep G.S plain JSON.
G.offer({prio,icon,pos,run,hold}) : call EVERY FRAME while an X-button action is available. The highest prio one shows an X bubble with that icon at pos (Vector3); X runs it. Never read X yourself in play mode.
G.S = {res:{wood,stone,berry,gem,treat}, buddies:[{uid,sp,lvl,xp,hp,at}], party:[uid..] (max 4 fighters), active:0, pieces:[{id,pid,x,z,y,r}], bosses:{spId:true}, seen:{spId:true}, tut:0, pos:[x,z], ...}. buddy.at = 'box' | 'party' | station piece id. G.newBuddy(spId,lvl) makes and adds one.

## Controller (fixed; director owns it)
Play: LS move, RS camera, A jump (hold = go up when flying), X the action bubble, Y ride / hop off, RT hold = aim orb, let go = throw, RB buddy attack, LB next buddy, B dodge roll / fly down, D-pad UP = build, MENU = my wumbles, VIEW = map.
Build and menus: LS or D-pad moves, A yes, B back, X remove, Y turn, LB/RB change tab.
G.input: move{x,y}(y+ = forward), look{x,y}, down(b), pressed(b), released(b), eat(b), rumble(strong,weak,ms). Buttons: A B X Y LB RB LT RT VIEW MENU LS RS UP DOWN LEFT RIGHT.

## Module interfaces
**creatures.js** (artist): `makeCreature(spId) -> THREE.Group` standing on y=0 facing +Z, height about species.size, with `userData = { rig:{...}, height, radius, seat:Vector3 (rider's hip position, if rideable), mouth:Vector3, headTop:Vector3 }`. `makePlayer(look?) -> Group` (kid explorer with backpack, 1.5 m, biped rig + rig.handR as orb attach point).
 Rig = named Object3D pivots at the joint, each holding ONE merged vertex-coloured mesh (`toonVC()`), so about 6-16 draws a creature. Rest pose = zero rotation. Names per plan:
 all: root (hips/centre, moves whole body), body, head, eyes (holds both eyes, blink = scale.y), optional jaw, ears[] , extra[] (floppy or glowing bits to wobble)
 biped/golem: armL, armR (shoulder; hang down at rest), legL, legR (hip), tail[] | quad: legFL, legFR, legBL, legBR, tail[] | bird: wingL, wingR (spread sideways at rest; rotate z to flap), wingL2/wingR2 outer half for big ones, legL, legR, tail[] | dragon: quad legs + wingL/R(+2) + tail[]
 blob: root/body only (squash and stretch) + extra[] | bug: legs[] , wingL/R if it flies, armL/armR if claws | fish: tail[], finL, finR | serpent: seg[] (chain, each a child of the previous, head at front)
 Clone-friendly: cache geometry per species; `G.scene` will hold ~30 at once. `creatureFlash(group, amount)` whitens it when hit. Eyes big, glossy and cute; use inverted-hull or similar outline only if cheap (merged into the same mesh group).
**props.js** (artist): `makePiece(pid, ghost?) -> Group` centred on its cell at floor level (grid 4 m, wall 3 m high; 'edge' pieces run along X centred on z=0; 'roof' sits at y=0 of its own level). Stations have userData.spots:[Vector3 x2] (where workers stand), userData.moving (optional part to animate). Trophies `trophy_*` are a gold small statue of the boss on a plinth. `makeRes(res)` pickup item; `makeOrb()` the catching orb: an original round glass lantern-ball with a star latch; `makeChest()` home storage. `ghostTint(group, ok)`.
**icons.js** (artist): `icon(name, size=48) -> string` inline SVG (chunky, dark outline, sticker look). Names: every RES key, every job key, every TYPES key, every PIECES id (or `pieceIcon(pid)` rendered image), btn_A btn_B btn_X btn_Y btn_LB btn_RB btn_LT btn_RT btn_LS btn_RS btn_DU btn_DD btn_MENU btn_VIEW, heart, heart_empty, star, star_empty, orb, home, hammer, turn, trash, check, cross, ride, fly, swim, sword, zzz, map, paw, arrow, crown, face_happy, face_ok, face_hard, hand, cave, sun, moon. `portrait(spId) -> dataURL` 160 px render of the creature on transparent (own small offscreen renderer, cached, lazy); `pieceIcon(pid) -> dataURL` likewise.
**anim.js** (animator): `new Rigged(group, species|null) ` with `.set(state)` looped: idle walk run fly glide swim sleep sit work_chop work_mine work_farm work_dig work_cook carry stunned aim, cross-faded; `.play(name, cb)` one-shots: attack_bonk attack_shot attack_stomp hurt jump land faint cheer throw eat spawn hop; `.update(dt, speed01)`. Everything procedural from the rig, by body plan and size (big = slow and heavy, small = bouncy). Includes blinking, breathing, ear and tail follow-through. Must tolerate missing joints.
**fx.js** (animator): `initFx(G) -> fx`: attack({move, from:actor, to:actor|null, dir, onHit}) plays wind-up on from.anim, then projectile/wave/lunge visuals, calling onHit() at impact; one distinct look for every move in MOVES; `burst(pos,{color,n,kind:'star'|'puff'|'leaf'|'spark'|'heart'|'splash'})`, `throwOrb({from:Vector3,to:Vector3|actor,onLand})`, `capture({actor,wobbles:1..3,success,onDone})` (creature shrinks into orb, orb wobbles, then star fanfare or pops out), `pop(pos, text, color)` floating big number/icon, `beam(pos,color)->handle{remove()}` tall sky pillar marking bosses, `trail`, `shake(amount)`, `ring(pos,r,color)`, `update(dt)`.
**audio.js** (animator): `initAudio(G) -> {sfx(name,{pos,vol,pitch}), music(name), cry(spId), unlock()}` WebAudio synth, no files. Music: mellow lo-fi beats, one gentle loop each for home, wild, night, cave, battle, boss, title; crossfaded, quiet. sfx: jump land step chop clink pluck pop throw wobble catch fail hit bighit super hurt levelup place remove ui_move ui_ok ui_back mount gather splash whoosh fanfare door nap.
**world.js** (world, pure data, no DOM/three drawing so it runs in Node): `initWorld(G, progress) -> Promise<world>`: `height(x,z)` ground, `normal(x,z,out)`, `biome(x,z)` id, `water(x,z)` surface height or -Infinity, `ceiling(x,z)` cave roof height or Infinity, `inCave(x,z)`, `collide(pos, radius, height)` pushes a Vector3-like out of trees/rocks/walls (mutates), `nodeNear(x,z,r) -> node|null` nearest harvestable {id,kind:'tree'|'rock'|'bush'|'crystal',res,x,y,z,hits,left}, `hitNode(node)` -> true when it breaks (regrows in ~3 min), `spawnPoint(cx,cz,rmin,rmax,rng) -> {x,z,biome}`, `landmarks:[{icon,x,z}]`, `mapCanvas(size)->canvas` pretty painted map for the map screen. Home: a flat plateau of about 90 m radius at (0,0) with no trees or rocks in the middle 60 m; a few harvestable trees, rocks and bushes at 40-90 m.
**env.js** (world): `initEnv(G)` -> {update(dt), render(), setQuality(0..2), time (0..24), isNight, resize(w,h)}: terrain mesh (LOD to the horizon), water, sky, sun, day/night (15 min day, 4 min bright moonlit night), clouds, trees, rocks, wind-blown grass and flowers, biome props, caves with glowing crystals, volcano glow, snow, butterflies/fireflies, shadows, fog, final ink-line pass. env.render() draws the frame. NO visible ring of grass popping in around the player and no patchy grass: it must fade or shrink in and match the ground colour. Trees sway. Everything feels alive.
**battle.js** (battle): `initBattle(G)` -> {update(dt), actors:[], active (current buddy actor or null), getMount() -> actor|null (brings out a rideable party buddy if the current one isn't), nearestWild(pos,r), aimTarget (what the orb would hit), swap(dir), whistle()}. actor = {sp, buddy|null, wild, boss, lvl, hp, maxHp, pos:Vector3, vel, yaw, model, anim:Rigged, height, radius, state, ridden:false}. Owns wild spawning and AI, party buddy following and fighting, orb aim, throw and catching, bosses, XP and levelling, and in-world health bars / catch faces.
**base.js** (logic): `initBase(G)` -> {update(dt), openBuild(), closeBuild(), stations(), collide(pos,r,h) , floorAt(x,z,y) -> top of the highest walkable piece at or below y+0.6 (or -Infinity), openAssign(station)}. Building mode, stations, workers, chest, hand gathering of world nodes, treats.
**tutorial.js** (logic): `initTutorial(G)` -> {update(dt)} picture-only guided start.
**hud.js** (director): hearts, resource counters, party, boss radar, title, map, my wumbles. `G.hud.toast(iconHtml, n)`, `G.hud.point(Vector3|null, icon)` big bouncing arrow in the world and at the screen edge, `G.hud.card({img,icon,title,say,ms})` big celebration card, `G.hud.controls([{btn,icon}])` the hint strip, `G.hud.layer(name) -> div` a full-screen DOM layer for your own UI.
**player.js** (director): walking, swimming, riding, flying, camera, hearts. G.player = {pos,vel,yaw,hearts,maxHearts,ride:actor|null,onGround,model,anim,camYaw,aiming,hurt(n,fromPos),teleport(x,z)}.

## Units
yaw 0 faces +Z; forward = (sin yaw, cos yaw).

## Testing
`node tools/shot.mjs <script.json|-> ` drives the real game in headless Chrome (no GPU, SLOW, 2 CPU cores shared by the whole crew: keep to few frames, 960x540, never leave Chrome running, never run a second while one of yours is open). Test logic in Node without graphics where possible. `node tools/check.mjs` boots the game and prints errors.
