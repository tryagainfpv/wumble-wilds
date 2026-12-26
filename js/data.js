// Wumble Wilds: all game content as plain data. Owner: director. Creatures are called "wumbles". All designs are original.
// World: metres. x east, z south, y up. Playable square is -3000..3000 on both axes. Home base is at (0,0). Sea level y=0.

export const TYPES = {
  grass:   { color: '#5cc14a', strong: ['water', 'rock'] },
  water:   { color: '#3aa0f0', strong: ['fire', 'rock'] },
  fire:    { color: '#ff6a2b', strong: ['grass', 'ice', 'bug', 'steel'] },
  electric:{ color: '#ffd021', strong: ['water', 'air'] },
  air:     { color: '#9fd8f5', strong: ['grass', 'bug', 'fight'] },
  rock:    { color: '#b08a5a', strong: ['fire', 'air', 'electric'] },
  ice:     { color: '#8ff0ff', strong: ['grass', 'dragon', 'air'] },
  bug:     { color: '#a6cc2a', strong: ['grass', 'ghost'] },
  ghost:   { color: '#8a63d6', strong: ['ghost', 'fight'] },
  fairy:   { color: '#ff8fcf', strong: ['dragon', 'ghost'] },
  steel:   { color: '#9aa7b8', strong: ['ice', 'fairy'] },
  dragon:  { color: '#5a55e0', strong: ['dragon', 'fire'] },
  fight:   { color: '#d8493a', strong: ['steel', 'rock', 'ice'] },
};
// 1.5 when strong, 0.7 when the defender is strong against the attacker, else 1
export const typeMult = (atk, def) => TYPES[atk].strong.includes(def) ? 1.5 : TYPES[def].strong.includes(atk) ? 0.7 : 1;

// Only five things to collect. icon = key in icons.js
export const RES = {
  wood:  { color: '#c98a4b', say: 'wood' },
  stone: { color: '#a9b2bd', say: 'stone' },
  berry: { color: '#e8476a', say: 'berries' },
  gem:   { color: '#46d6e8', say: 'gems' },
  treat: { color: '#ffb84d', say: 'treats' },   // cooked from berries. Feeding one to a wumble makes it level up
};
// Jobs. A job happens at a station the player builds. rate = items per minute for a worker with 1 star (2 stars x2, 3 stars x3)
export const JOBS = {
  chop: { res: 'wood',  station: 'st_wood',  rate: 4, say: 'chop wood' },
  mine: { res: 'stone', station: 'st_stone', rate: 4, say: 'dig stone' },
  farm: { res: 'berry', station: 'st_berry', rate: 4, say: 'grow berries' },
  dig:  { res: 'gem',   station: 'st_gem',   rate: 1.5, say: 'find gems' },
  cook: { res: 'treat', station: 'st_cook',  rate: 1.5, uses: { berry: 3 }, say: 'cook treats' },
};

// Biomes and where they are. tier = how strong wild wumbles are there (1 easy .. 5 hard). Environment shapes the land to match.
export const BIOMES = {
  plains:  { tier: 1, color: '#7ed957' },
  forest:  { tier: 1, color: '#3f9b46' },
  beach:   { tier: 2, color: '#f6dc9a' },
  lake:    { tier: 2, color: '#4cc3f0' },
  cave:    { tier: 3, color: '#6b5fa8' },
  desert:  { tier: 3, color: '#f0b45a' },
  spooky:  { tier: 4, color: '#7a5f9c' },
  mountain:{ tier: 4, color: '#9aa0a8' },
  snow:    { tier: 5, color: '#eef8ff' },
  volcano: { tier: 5, color: '#b0402c' },
};
// Rough map: centre and radius in metres. The whole land is an island: sea past ~2750 from the centre in every direction, beach all round.
export const REGIONS = [
  { biome: 'plains',  x: 0,     z: 0,     r: 750 },
  { biome: 'forest',  x: -1250, z: 150,   r: 650 },
  { biome: 'lake',    x: 1000,  z: -500,  r: 480 },
  { biome: 'beach',   x: 100,   z: 1950,  r: 800 },   // big sunny bay in the south
  { biome: 'desert',  x: 1850,  z: 950,   r: 850 },
  { biome: 'spooky',  x: -1850, z: 1450,  r: 700 },
  { biome: 'mountain',x: -500,  z: -1700, r: 900 },
  { biome: 'snow',    x: -900,  z: -2150, r: 500 },   // the high peaks
  { biome: 'volcano', x: 1950,  z: -1900, r: 650 },
];
export const CAVES = [ // walk-in caverns with a roof
  { x: 330,   z: -1000, r: 60 }, { x: -1900, z: -550, r: 80 }, { x: 1700, z: -150, r: 70 }, { x: -650, z: 950, r: 55 },
];

// plan = body plan, decides the rig (see CONTRACT.md). size = height in metres. role: work | fight. jobs: stars 1..3. ride: ground | fly | swim | null
const S = (id, name, type, plan, size, biomes, tier, role, extra) => ({ id, name, type, plan, size, biomes, tier, role, jobs: null, ride: null, boss: false, ...extra });
const work = (id, name, type, plan, size, biomes, tier, jobs, look, colors) => S(id, name, type, plan, size, biomes, tier, 'work', { jobs, look, colors });
const fight = (id, name, type, plan, size, biomes, tier, moves, ride, look, colors) => S(id, name, type, plan, size, biomes, tier, 'fight', { moves, ride, look, colors });
export const SPECIES = [
  // ---- workers (18) ----
  work('twigsy','Twigsy','grass','biped',.8,['plains','forest'],1,{chop:1,farm:1},'walking acorn with stick arms and a leaf sprout',['#a8713c','#6fcf4f','#f3dcae']),
  work('pebbo','Pebbo','rock','biped',.7,['plains','beach'],1,{mine:1},'round grey pebble baby with stubby feet and a moss cap',['#a9adb5','#7ac25a','#e9ebee']),
  work('plumpkin','Plumpkin','grass','blob',.8,['plains','forest'],1,{farm:2},'fat purple plum with a leaf bow and tiny feet',['#9a4fc0','#5fbf4a','#f5d2ff']),
  work('bizzle','Bizzle','bug','bug',.6,['plains','forest'],1,{farm:1,cook:1},'fuzzy round bumble bug wearing a tiny flower hat, floats',['#ffc933','#5a3a28','#ffffff']),
  work('gnawbert','Gnawbert','grass','biped',1.0,['forest','lake'],1,{chop:2},'chunky beaver-like fellow with a big saw-edged leaf tail',['#8d5a34','#7bbf3c','#fff3d6']),
  work('snipclaw','Snipclaw','water','bug',.8,['beach'],2,{chop:2,dig:1},'side-stepping crab with a seashell bowl on its head',['#ff7a5c','#ffe2c4','#4cc3f0']),
  work('dribblet','Dribblet','water','blob',.7,['lake','beach'],1,{farm:2},'wobbly water drop with a lily pad umbrella',['#4db4ff','#69cf5c','#e8f8ff']),
  work('toastle','Toastle','fire','biped',.8,['desert','plains'],2,{cook:2},'marshmallow creature with a toasty flame on its head',['#fff0dc','#ff8a3a','#c97b46']),
  work('moldrick','Moldrick','rock','quad',.9,['cave','mountain'],2,{mine:2,dig:1},'velvety mole with shovel hands and a lamp nose',['#5c4a6b','#ffb3a0','#ffe066']),
  work('glimmoth','Glimmoth','bug','bird',.8,['cave','spooky'],3,{dig:2},'plush moth with glowing lantern wings',['#cfc1ff','#ffe58a','#7b62c9']),
  work('cogsworthy','Tinkabot','steel','biped',1.0,['mountain','cave'],3,{mine:2,cook:1},'little wind-up kettle robot with a turning key on its back',['#c2ccd8','#ffb347','#5e6b7d']),
  work('sandwick','Sandwick','rock','golem',1.3,['desert'],3,{mine:3},'walking sandcastle with a flag on its tower',['#ecc67e','#ff6b5e','#c99a50']),
  work('cactapus','Cactapus','grass','biped',1.1,['desert'],3,{farm:3},'dancing cactus with many round arms and a pink flower',['#4fae5c','#ff83b5','#f7f0b8']),
  work('frizzle','Frizzle','electric','quad',.8,['desert','mountain'],3,{dig:2,cook:1},'static-puffed lamb with zigzag horns',['#fff2a8','#ffcf1a','#6b5a4a']),
  work('gloomcap','Gloomcap','ghost','blob',.9,['spooky'],4,{cook:3},'shy floating mushroom ghost with a stewpot hat',['#a58ae0','#f3ecff','#5d3f94']),
  work('chompine','Chompine','grass','quad',1.4,['spooky','forest'],4,{chop:3},'woodsy hog with a pinecone back and log tusks',['#6e4a2f','#3f8a45','#e9cfa0']),
  work('snowbun','Snowbun','ice','biped',.9,['snow'],4,{farm:2,dig:2},'snowball rabbit with icicle ears and a scarf',['#f3fbff','#7fd7ff','#ff6f7d']),
  work('emberoo','Emberoo','fire','biped',1.3,['volcano'],5,{dig:3,cook:2},'coal hopper with a pouch full of glowing gems',['#4a3a3c','#ff6e2e','#ffd166']),
  // ---- fighters (22) ----
  fight('puffin','Fluffwing','air','bird',.7,['plains'],1,['gust','peck'],null,'cotton-ball chick with propeller head feathers',['#ffffff','#8fd0f2','#ffb03a']),
  fight('sproutle','Sproutle','grass','quad',.7,['plains','forest'],1,['leaf','bonk'],null,'puppy with floppy leaf ears and a daisy tail',['#8fdc62','#ffffff','#ffd84a']),
  fight('sizzlet','Sizzlet','fire','quad',.7,['plains'],1,['ember','bonk'],null,'tiny red panda-like cub with a candle tail',['#f2683a','#fff0d8','#5b2f28']),
  fight('splashy','Paddlepup','water','quad',.8,['lake','plains'],1,['bubble','bonk'],null,'otter pup wearing a bubble ring collar',['#4b8fd6','#dff2ff','#ffdf6b']),
  fight('hornet','Bonkhorn','bug','bug',.9,['forest'],1,['stomp','bonk'],null,'shiny beetle with a boxing-glove horn',['#3e9e6b','#ff5a4d','#d8f2a0']),
  fight('galloper','Clovergallop','grass','quad',1.9,['plains'],2,['stomp','leaf'],'ground','sturdy pony-deer with a clover mane and leafy hooves',['#b98a58','#66c94f','#fff2d9']),
  fight('surfin','Surfluff','water','fish',1.8,['beach','lake'],2,['wave','bonk'],'swim','smiling ray-seal with surfboard-shaped back',['#37b6c9','#fff3da','#ff8a5c']),
  fight('voltick','Voltick','electric','bird',.9,['lake','mountain'],2,['zap','peck'],null,'spiky bird with lightning bolt tail feathers',['#ffd633','#3b4a86','#ffffff']),
  fight('pinchy','Dunejaw','rock','serpent',1.5,['desert'],3,['rockthrow','stomp'],null,'friendly sand worm with donut mouth',['#e0a75c','#b35c3a','#fff0cf']),
  fight('mirage','Camelot','rock','quad',2.4,['desert'],3,['stomp','rockthrow'],'ground','camel knight with stone armour humps',['#d9a35c','#9c7a5a','#4ec5c1']),
  fight('flutterfae','Flutterfae','fairy','bird',1.0,['forest','lake'],2,['sparkle','gust'],null,'bunny with big butterfly wings',['#ffc2e6','#b78bff','#ffffff']),
  fight('bashkaroo','Slamaroo','fight','biped',1.6,['desert','plains'],3,['punch','stomp'],null,'boxing kangaroo mouse with bandage wraps',['#d9774a','#ffffff','#3f4d7a']),
  fight('skelpup','Bonebark','ghost','quad',1.1,['spooky'],4,['spook','bonk'],null,'cute ghost puppy with a bone helmet and wispy legs',['#cdbcff','#ffffff','#6a48b8']),
  fight('hootnaut','Hootnight','ghost','bird',2.4,['spooky'],4,['spook','gust'],'fly','huge soft owl with starry-night wings and moon eyes',['#3d3a7a','#ffe37a','#8d86d9']),
  fight('ironhog','Ironbristle','steel','quad',1.8,['mountain'],4,['spikes','stomp'],'ground','boar with steel plate back and bolt eyes',['#8896a8','#ffb03a','#4a5566']),
  fight('cragwing','Cragwing','rock','dragon',2.8,['mountain'],4,['rockthrow','gust'],'fly','stocky stone gargoyle-dragon with a kind face',['#8d8f98','#ff9c4a','#d9dbe0']),
  fight('yettle','Yettle','ice','golem',2.2,['snow'],5,['icebreath','punch'],null,'big woolly ice yeti with mitten hands',['#eaf7ff','#59b7e8','#4a6fa5']),
  fight('frostfox','Glacielle','ice','quad',2.0,['snow'],5,['icebreath','sparkle'],'ground','elegant snow fox with crystal tail fan',['#dff6ff','#8fb8ff','#ffffff']),
  fight('cinderwolf','Cinderhowl','fire','quad',2.1,['volcano'],5,['ember','stomp'],'ground','big wolf with a smoke mane and lava cracks',['#4b3136','#ff5a26','#ffc04a']),
  fight('skysnake','Ribbondrake','dragon','serpent',2.6,['mountain','lake'],4,['dragonfire','gust'],'fly','long ribbon sky serpent with streamer whiskers',['#4fd0b8','#ffdf6b','#ff7fae']),
  fight('drakelet','Drakelet','dragon','dragon',1.3,['cave','volcano'],3,['dragonfire','bonk'],null,'round baby dragon with too-small wings',['#6f6bf0','#ffd27a','#f2f0ff']),
  fight('thundercrest','Thundercrest','electric','bird',3.0,['snow','mountain'],5,['zap','gust'],'fly','giant storm eagle with a glowing crest',['#2f4aa0','#ffe03a','#ffffff']),
];
// ---- 10 bosses: huge, one each, stay near their lair, all rideable once caught ----
const boss = (id, name, type, plan, size, biome, x, z, level, moves, ride, look, colors) =>
  SPECIES.push(S(id, name, type, plan, size, [biome], 5, 'fight', { moves, ride, look, colors, boss: true, x, z, level }));
boss('b_mossback','Big Mossback','grass','quad',6,'forest',-1500,250,10,['stomp','leaf','rockthrow'],'ground','giant gentle turtle-bear with a whole garden and a little tree on its back',['#6b8f4a','#a8713c','#ffd84a']);
boss('b_tidalord','Whalebert','water','fish',7,'lake',1000,-520,13,['wave','bubble','bonk'],'swim','enormous happy whale with a fountain and coral crown',['#2f7fd0','#e8f8ff','#ff8a7a']);
boss('b_shellking','King Clampo','water','bug',6,'beach',250,2300,17,['wave','spikes','stomp'],'ground','colossal hermit crab living in a sandcastle palace',['#ff7a5c','#ffe2a8','#45c9d8']);
boss('b_gemgolem','Gemgantua','rock','golem',7,'cave',-1900,-550,20,['rockthrow','punch','sparkle'],'ground','cave golem studded with rainbow crystals',['#5a4f7a','#46e6e8','#ff7fd0']);
boss('b_sphinxy','Sandphinx','fairy','quad',7,'desert',2050,1050,22,['sparkle','rockthrow','stomp'],'ground','regal cat statue come alive with golden headdress',['#f0c060','#3f7fd8','#ff9ac8']);
boss('b_stormroc','Stormroc','electric','bird',7,'mountain',-350,-1650,26,['zap','gust','stomp'],'fly','thunderbird with cloud wings that crackle',['#5b6bd0','#ffe03a','#eef2ff']);
boss('b_nightjester','Boo Regard','ghost','blob',7,'spooky',-1950,1550,29,['spook','sparkle','gust'],'fly','king-size ghost with a crooked crown and patched cloak',['#6a48b8','#f3ecff','#ffd34a']);
boss('b_ironrex','Clankasaur','steel','biped',8,'desert',2350,350,32,['spikes','punch','stomp'],'ground','toy-like robot dinosaur with big rivets and a wind-up key',['#93a2b5','#ff6b4a','#ffd34a']);
boss('b_frostmammoth','Frostusk','ice','quad',8,'snow',-950,-2250,38,['icebreath','stomp','spikes'],'ground','snowy mammoth with giant icicle tusks',['#e6f6ff','#6fb2e8','#5a6fa0']);
boss('b_volcadragon','Emberwyrm','dragon','dragon',9,'volcano',1950,-1900,45,['dragonfire','ember','gust','stomp'],'fly','the great lava dragon with glowing belly and huge wings',['#a02c2a','#ff9a2e','#ffe08a']);
export const BY_ID = Object.fromEntries(SPECIES.map(s => [s.id, s]));

// Moves. kind: melee (needs to be close) | shot (projectile) | wave (ring/cone around or ahead). power is a base number.
export const MOVES = {
  bonk:{type:null,kind:'melee',power:10,cd:1.2}, peck:{type:'air',kind:'melee',power:9,cd:1}, punch:{type:'fight',kind:'melee',power:16,cd:1.4}, stomp:{type:'rock',kind:'wave',power:14,cd:2.2,r:5},
  gust:{type:'air',kind:'wave',power:12,cd:2,r:8}, leaf:{type:'grass',kind:'shot',power:12,cd:1.4}, ember:{type:'fire',kind:'shot',power:12,cd:1.4}, bubble:{type:'water',kind:'shot',power:11,cd:1.3},
  wave:{type:'water',kind:'wave',power:17,cd:2.4,r:9}, zap:{type:'electric',kind:'shot',power:15,cd:1.6}, rockthrow:{type:'rock',kind:'shot',power:15,cd:1.9}, sparkle:{type:'fairy',kind:'shot',power:13,cd:1.4},
  spook:{type:'ghost',kind:'shot',power:15,cd:1.6}, spikes:{type:'steel',kind:'wave',power:16,cd:2.2,r:6}, icebreath:{type:'ice',kind:'wave',power:17,cd:2.2,r:8}, dragonfire:{type:'dragon',kind:'shot',power:19,cd:1.9},
};

// Building. Everything snaps to a 4 m grid (walls sit on cell edges, wall height 3 m). cost = resources. No unlocks except boss trophies.
export const PIECES = [
  // work stations (tab 1)
  { id:'st_wood', tab:'work', size:[4,4], cost:{wood:5}, job:'chop', slots:2 }, { id:'st_stone', tab:'work', size:[4,4], cost:{wood:10}, job:'mine', slots:2 },
  { id:'st_berry', tab:'work', size:[4,4], cost:{wood:10}, job:'farm', slots:2 }, { id:'st_gem', tab:'work', size:[4,4], cost:{wood:15,stone:15}, job:'dig', slots:2 },
  { id:'st_cook', tab:'work', size:[4,4], cost:{wood:10,stone:20}, job:'cook', slots:2 },
  { id:'st_gym', tab:'work', size:[4,4], cost:{wood:20,stone:10}, job:'train', slots:2 }, // fighters train here, up to the Home Tree's limit
  // house parts (tab 2)
  { id:'room', tab:'house', cost:{wood:14}, kind:'cell' }, // a whole little house in one press, made of the pieces below
  { id:'floor', tab:'house', cost:{wood:2}, kind:'floor' }, { id:'wall', tab:'house', cost:{wood:2}, kind:'edge' }, { id:'window', tab:'house', cost:{wood:3}, kind:'edge' }, { id:'door', tab:'house', cost:{wood:3}, kind:'edge' },
  { id:'roof', tab:'house', cost:{wood:3}, kind:'roof' }, { id:'stairs', tab:'house', cost:{wood:4}, kind:'cell' }, { id:'fence', tab:'house', cost:{wood:1}, kind:'edge' },
  // castle parts (tab 3)
  { id:'c_room', tab:'castle', cost:{stone:20}, kind:'cell' },
  { id:'c_floor', tab:'castle', cost:{stone:3}, kind:'floor' }, { id:'c_wall', tab:'castle', cost:{stone:3}, kind:'edge' }, { id:'c_window', tab:'castle', cost:{stone:4}, kind:'edge' }, { id:'c_gate', tab:'castle', cost:{stone:6}, kind:'edge' },
  { id:'c_tower', tab:'castle', cost:{stone:12}, kind:'cell' }, { id:'c_roof', tab:'castle', cost:{stone:4,gem:1}, kind:'roof' }, { id:'c_top', tab:'castle', cost:{stone:2}, kind:'edge' },
  // fun things (tab 4)
  { id:'bed', tab:'fun', cost:{wood:5,berry:5}, kind:'cell' }, { id:'lamp', tab:'fun', cost:{wood:2,gem:1}, kind:'cell' }, { id:'slide', tab:'fun', cost:{wood:15}, kind:'cell' }, { id:'trampoline', tab:'fun', cost:{wood:10,berry:10}, kind:'cell' },
  { id:'fountain', tab:'fun', cost:{stone:20,gem:3}, kind:'cell' }, { id:'flowers', tab:'fun', cost:{berry:4}, kind:'cell' }, { id:'tree', tab:'fun', cost:{wood:4}, kind:'cell' }, { id:'flag', tab:'fun', cost:{wood:3}, kind:'cell' },
  { id:'campfire', tab:'fun', cost:{wood:6}, kind:'cell' }, { id:'balloon', tab:'fun', cost:{gem:6,berry:20}, kind:'cell' }, { id:'crystal_arch', tab:'fun', cost:{gem:12}, kind:'cell' }, { id:'swing', tab:'fun', cost:{wood:12}, kind:'cell' },
];
for (const s of SPECIES) if (s.boss) PIECES.push({ id: 'trophy_' + s.id, tab: 'trophy', cost: { stone: 10 }, kind: 'cell', needsBoss: s.id }); // golden statue

// Stats at a level. Used by battle and menus
// wildBoss: a boss guarding its lair is far stronger than the same one as a friend
export const statsAt = (sp, lvl, wildBoss) => { const b = !sp.boss ? 1 : wildBoss ? 3.2 : 1.5; const t = 1 + (sp.tier - 1) * .12; return { hp: Math.round((34 + lvl * 7) * t * b), atk: (1 + lvl * .085) * t * (sp.boss ? wildBoss ? 1.25 : 1.1 : 1), speed: 5 + sp.size * .5 }; };
export const TIER_LEVELS = { 1: [1, 4], 2: [5, 9], 3: [10, 16], 4: [17, 25], 5: [26, 36] };

// ---- The Home Tree: the one thing that makes everybody stronger ----
// It stands in the middle of home and grows from 1 to 10 stars. Wumbles can never be a higher level than LEVEL_CAP of its stars.
// GROW[stars] = what it wants for the next star: build = pieces standing at home, bosses = bosses caught so far, give = things handed to the tree
export const LEVEL_CAP = [0, 5, 10, 14, 18, 22, 26, 31, 36, 42, 50];
export const GROW = [null,
  { build: { st_wood: 1, room: 2 }, give: { wood: 60, berry: 25 } },
  { build: { st_stone: 1, st_berry: 1, st_gym: 1, campfire: 1 }, give: { wood: 120, stone: 100 } },
  { build: { st_cook: 1, bed: 1, flowers: 2 }, bosses: 1, give: { stone: 220, berry: 160 } },
  { build: { c_room: 3, slide: 1, tree: 2 }, bosses: 2, give: { wood: 550, stone: 550, treat: 15 } },
  { build: { st_gem: 1, lamp: 2, trampoline: 1 }, bosses: 3, give: { berry: 800, gem: 120 } },
  { build: { c_tower: 2, fountain: 1, room: 6 }, bosses: 5, give: { wood: 1750, gem: 290, treat: 70 } },
  { build: { swing: 1, flag: 3, c_room: 6 }, bosses: 6, give: { stone: 2600, berry: 1200, gem: 410 } },
  { build: { c_room: 10, balloon: 1, st_gym: 2 }, bosses: 8, give: { wood: 3300, gem: 480, treat: 140 } },
  { build: { crystal_arch: 1, fountain: 2, c_tower: 4 }, bosses: 9, give: { stone: 3000, berry: 2500, gem: 600, treat: 150 } },
];
// Bosses wake up in groups. need = bosses caught before this group wakes
export const WAVES = [
  { need: 0, ids: ['b_mossback', 'b_tidalord'] }, { need: 2, ids: ['b_shellking', 'b_gemgolem', 'b_sphinxy'] },
  { need: 5, ids: ['b_stormroc', 'b_nightjester', 'b_ironrex'] }, { need: 8, ids: ['b_frostmammoth', 'b_volcadragon'] },
];
