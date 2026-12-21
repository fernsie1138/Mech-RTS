// Tunable numbers. Gameplay values (unit stats, damage, costs) will be added here as systems arrive.

// Map sizes (v72): New in the editor offers three. Cells are 0.5 units apart on every size.
export const MAP_SIZES = { small: 192, medium: 256, large: 512 };   // (v128: Small 192, was 128)
// World units across: the size of the map being played or edited (setMapSize, when a map loads; an ES module
// binding, so every module reading MAP_SIZE sees the new value).
export let MAP_SIZE = 256;
// The width (x) of the ground that can be played: MAP_SIZE, but on a Long map (v104, LONG_MAP) less, a strip down
// the middle of the square (the rest is outside the map: black, impassable, not drawn). Set with MAP_SIZE.
export let MAP_W = 256;
export function setMapSize(size, w = size) { MAP_SIZE = size; MAP_W = Math.min(size, w || size); }
// Long (v104, New Game -> Random Map): the length of the Large map (z, bases at either end), the width of the Medium.
export const LONG_MAP = { size: 512, width: 256 };
// Tile sets (v96): the kind of world a map is. Kept in the map as meta.tileset (old maps: 'farm'). TILESET is a live
// binding set by setTileset when a map is shown (view.setMap, main.js), like MAP_SIZE.
//   ground: the photo tiles for plain ground (terrain/chunks.js)   grey: draw the whole ground in greys
//   water: rivers and lakes hold water (else they are dry canyons)   river: what the editor calls them
//   trees / farms / hedges: whether they exist   canyonDepth: how deep the river tool carves
//   snow: snow on high ground   plain: the minimap's colour for plain ground (r, g, b)
//   ground2: plain ground's own colours, 0-1 [main, lighter], where its photo tiles fade out (default: the grass greens)
export const TILESETS = {
  farm: { name: 'Country Farmland', ground: 'assets/grass.jpg', grey: false, water: true, river: 'River', trees: true, farms: true, hedges: true, snow: true, plain: [86, 128, 60] },
  moon: { name: 'Moonscape', ground: 'assets/moon.jpg', grey: true, water: false, river: 'Canyon', trees: false, farms: false, hedges: false, canyonDepth: 6, snow: true, plain: [86, 128, 60] },
  // (v102) David's desert tiles; dry canyons like the Moonscape's, in its own colours (not greyed), no snow.
  desert: { name: 'Desert', ground: 'assets/desert.jpg', grey: false, water: false, river: 'Canyon', trees: false, farms: false, hedges: false, canyonDepth: 6, snow: false, plain: [190, 142, 88],
    ground2: [[0.70, 0.52, 0.34], [0.78, 0.60, 0.40]] },
};
export let TILESET = 'farm';
export function setTileset(id) { TILESET = TILESETS[id] ? id : 'farm'; return TILESET; }
export const tileset = () => TILESETS[TILESET];
// Mechs are ~3-6 units tall, ranges 18-32.

export const TERRAIN = {
  cells: 512,                         // height grid cells per side -> 0.5 world units per cell
  chunkCells: 64,                     // cells per chunk side -> 8 x 8 = 64 chunk meshes
  maxRebuildsPerFrame: 4,
  bedrock: -8,                        // nothing digs below this height
  maxSlope: 1.6,                      // rise/run; steeper slopes slide after a hit
  maxDig: 1.5,                        // in a match, craters never take the ground more than this below where it began
};

// Crater pictures baked into the ground (world/decals.js, assets/craters.png).
export const DECALS = {
  pxPerUnit: 8,                       // ground decal texture resolution: 2048 x 2048 over the map
  maxPx: 2048,                        // ... at most (a large map gets 4 texels per unit)
  scale: 3.4,                         // picture size = crater radius x this (the bowl fills about 60% of it)
  opacity: 0.95,
  minDepth: 0.2,                      // weapons that dig at least this deep leave a crater picture (not MG)
  rubbleOpacity: 0.92,                // rubble heap pictures round damaged buildings
  rubbleChance: 0.35,                 // per chip of a building that falls: chance of a small heap picture there
  // Scorch marks (v92, assets/scorch.png, 10 pictures by tools/make-scorch.mjs): one under every crater picture,
  // a little wider than it, and a smaller one where a burning weapon (scorch >= scorchFrom: the Flamethrower) hits on the
  // ground without cratering.
  scorchScale: [3.6, 4.8],            // scorch picture size = crater radius x (between these)
  scorchFrom: 0.5,
  scorchBurn: 2.4,                    // ... the burning weapons' scorch size = blast radius x this
  scorchOpacity: 0.8,
  craterChance: 0.5,                  // (v94) chance a blast's scorch mark gets a crater picture over it; else the scorch alone
  // Among trees (v93): a blast with any tree, standing or felled, within this x the scorch size of it leaves a
  // forest scorch mark (charred branches, assets/forest-scorch.png) instead.
  forestNear: 0.4,
  forestMin: 3,                       // ... but looking at least this far (small marks, e.g. the Flamethrower's)
};

// How each weapon damages the ground. radius/depth in world units.
//   rim: rim height as a fraction of depth   erode: how much a hit flattens peaks/ridges (0..1)
//   wear: damage added at the centre (1 = grass fully churned to dirt)   scorch: burn added (0..1)
//   wearRadius: wear/scorch radius as a multiple of crater radius   fxSize: explosion effect size
//   treeFall: trees within this radius are knocked flat (inner 45% shattered to stumps)   ignite: chance to set trees alight
export const TERRAIN_DAMAGE = {
  mg:     { radius: 0.7, depth: 0.03, rim: 0,   erode: 0,    wear: 0.35, scorch: 0.15, wearRadius: 1.4, fxSize: 0.35, treeFall: 0,   ignite: 0.03 },
  autocannon: { radius: 1.0, depth: 0.1, rim: 0.2, erode: 0.05, wear: 0.6, scorch: 0.2, wearRadius: 1.5, fxSize: 0.6, treeFall: 1.2, ignite: 0.06 },
  cannon: { radius: 1.8, depth: 0.3,  rim: 0.3, erode: 0.25, wear: 1.2,  scorch: 0.3,  wearRadius: 1.8, fxSize: 1.2,  treeFall: 3,   ignite: 0.15 },
  shell:  { radius: 3.6, depth: 0.8,  rim: 0.3, erode: 0.6,  wear: 1.6,  scorch: 0.45, wearRadius: 1.8, fxSize: 2.6,  treeFall: 6.5, ignite: 0.4 },
  rifle:  { radius: 0.4, depth: 0.01, rim: 0,   erode: 0,    wear: 0.12, scorch: 0.03, wearRadius: 1.2, fxSize: 0.18, treeFall: 0,   ignite: 0.005 },   // Infantry rifles
  missile: { radius: 1.6, depth: 0.25, rim: 0.25, erode: 0.15, wear: 0.9, scorch: 0.35, wearRadius: 1.6, fxSize: 0.9, treeFall: 2.5, ignite: 0.2 },   // the MLRS rockets (several per salvo)
  laser:  { radius: 0.6, depth: 0.02, rim: 0,   erode: 0,    wear: 0.2,  scorch: 0.6,  wearRadius: 1.2, fxSize: 0.25, treeFall: 0,   ignite: 0.15 },   // Pulse Laser: burns, hardly digs
  rail:   { radius: 1.2, depth: 0.15, rim: 0.2, erode: 0.1,  wear: 0.8,  scorch: 0.15, wearRadius: 1.6, fxSize: 0.5,  treeFall: 2,   ignite: 0.05 },
  flame:  { radius: 2,   depth: 0,    rim: 0,   erode: 0,    wear: 0.3,  scorch: 1,    wearRadius: 1.3, fxSize: 0.5,  treeFall: 0,   ignite: 0.9 },    // Flamethrower: scorches, sets trees alight
  atm:    { radius: 1.6, depth: 0.25, rim: 0.25, erode: 0.15, wear: 0.9, scorch: 0.35, wearRadius: 1.6, fxSize: 1,   treeFall: 2.5, ignite: 0.2 },
  mortar: { radius: 2.2, depth: 0.4,  rim: 0.3, erode: 0.3,  wear: 1.2,  scorch: 0.35, wearRadius: 1.7, fxSize: 1.3,  treeFall: 3.5, ignite: 0.2 },
  melee:  { radius: 0.6, depth: 0.02, rim: 0,   erode: 0,    wear: 0.3,  scorch: 0,    wearRadius: 1.3, fxSize: 0.3,  treeFall: 0,   ignite: 0 },      // (v109) Insectoid legs striking
};

export const RENDER = {
  maxPixelRatio: 2,
  shadowMapSize: 2048,
  shadowArea: 70,                     // half-size of the shadow camera box, follows the camera target
};

export const CAMERA = {
  fov: 45,
  pitchDeg: 55,                       // angle down from horizontal
  minDistance: 20,
  maxDistance: 240,
  startDistance: 120,
  minClearance: 4,                    // camera stays at least this far above the ground under it
  keyPanSpeed: 1.2,                   // fraction of camera distance per second
  keyRotateSpeed: 1.6,                // radians per second (Q / E)
  wheelZoomFactor: 0.0015,
  tapMaxMove: 12,                     // pixels: a touch that moves less than this is a tap
  tapMaxTime: 350,                    // ms
  holdMs: 450,                        // ms: a finger held this long without moving is a long press (v140: set a facing)
  facingMin: 24,                      // pixels: a long press dragged less than this sets no facing
  doubleTapMs: 400,                   // a second tap on the same type within this selects all of that type
  strokeHoldMs: 120,                  // editor: a finger held this long without moving starts painting
};

export const SIM = {
  stepSeconds: 1 / 60,                // fixed simulation step
  maxStepsPerFrame: 5,
};

// ---------------- units and combat (milestone 7) ----------------
// cls = nav size class (0 small, 1 medium, 2 large). hp, speed (from MOVE.speeds via cls), scale (model size),
//   turn (rad/s legs), sight, accuracy.
//   detect: detection factor, % (100 = normal). An enemy only spots this unit within its sight x detect / 100, so a
//   stealthy 50% unit is seen at half the usual distance. (The enemy still clears the fog of war as normal.)
//   bv: Battle Value. A side's units (alive and queued) and turrets may add up to ECONOMY.bvStart, plus bvPerPoint
//   for each capture point it holds, so nobody can field only the biggest mechs.
// Weapons are separate (WEAPONS, units/weapons.js): each unit has a weaponRating and carries a loadout of weapons
// whose sizes add up to no more than it (Infantry: per soldier). `loadout` is its stock one.
export const UNIT_TYPES = {
  scout:   { name: 'Light Mech', short: 'Light', cls: 0, detect: 45, bv: 1, cost: 100, build: 4,  hp: 140, sight: 50, scale: 0.8,  turn: 6, accuracy: 0.5, weaponRating: 4, mounts: 2, loadout: ['ac20', 'ac20'] },
  // Medium Mech (David's model, units/mediummech.js): between the Light and Heavy. Digitigrade legs.
  medium:  { name: 'Medium Mech', short: 'Medium', cls: 1, detect: 65, bv: 2, cost: 160, build: 5.5, hp: 250, sight: 40, scale: 1, turn: 5, accuracy: 0.5, speed: 1.25, weaponRating: 6, mounts: 2, loadout: ['c40', 'c40'] },
  assault: { name: 'Heavy Mech', short: 'Heavy', cls: 1, detect: 100, bv: 4, cost: 220, build: 7,  hp: 450, sight: 34, scale: 1.84, turn: 4, accuracy: 0.5, weaponRating: 8, mounts: 3, loadout: ['mlrs75'] },
  titan:   { name: 'Assault Mech', short: 'Assault', cls: 2, detect: 100, bv: 6, cost: 420, build: 12, hp: 950, sight: 36, scale: 1.6,  turn: 2, accuracy: 0.5, weaponRating: 10, mounts: 4, loadout: ['c120', 'c120'] },   // mounts: its model's weapon attach points (units/mounts.js)
  // Artillery (David's model, assets/artillery.gltf): a tracked gun with two states. Travel: it drives but can't fire.
  // Deployed (anchors down, barrel raised; `deploy` seconds to change): it fires long-range shells but can't move.
  artillery: { name: 'Artillery', short: 'Artillery', cls: 2, detect: 100, bv: 6, cost: 500, build: 12, hp: 300, sight: 40, scale: 1, turn: 2, accuracy: 0.5, speed: 3 / 3.6, deploy: 3, vehicle: true, weaponRating: 12, loadout: ['how155'] },
  // Bridging Tank (v111, David's model, assets/bridging-tank.gltf): the Artillery's chassis and stats (BV 2), unarmed.
  // Ordered to lay a bridge (units.js layBridge, world/bridging.js) it drives to the near bank, faces across and lays
  // its plates over the water or canyon in `layTime` s; then it is a bridge anyone can cross, both ways, and never
  // moves again. Humans only.
  bridger: { name: 'Bridging Tank', short: 'Bridger', cls: 2, detect: 100, bv: 2, cost: 500, build: 12, hp: 300, sight: 40, scale: 1, turn: 2, accuracy: 0.5, speed: 3 / 3.6, layTime: 3, vehicle: true, unarmed: true, bridger: true, weaponRating: 0, loadout: [] },
  // Infantry: a squad of `squad` soldiers moved and ordered as one unit. hp is the whole squad's (hp / squad per
  // soldier: a soldier falls at every 20% of the bar). The loadout is the squad's: a weapon of size n needs n
  // soldiers (weaponRating = the squad), the rest are unarmed. Soldiers fall smallest weapons first (the unarmed
  // before them); a weapon with fewer soldiers left than its size can't fire. Can't be repaired: they get soldiers back by resupplying at
  // their HQ (INFANTRY). They can go into buildings (INFANTRY.capacity).
  infantry: { name: 'Infantry', short: 'Infantry', cls: 0, detect: 30, bv: 2, cost: 150, build: 5, hp: 500, squad: 5, sight: 36, scale: 1 / 3, turn: 10, accuracy: 0.5, speed: 4 / 9, infantry: true, weaponRating: 5, loadout: ['rifle', 'rifle', 'rifle', 'rifle', 'rifle'] },
  // Mobile Infantry (v113): Infantry's stats with jump packs (JUMP): researched first (research: the RESEARCH id that
  // unlocks it), then made at the Barracks. Its own unit (its own variants), drawn with assets/mobile-infantry.gltf.
  minf: { name: 'Mobile Infantry', short: 'Mobile Inf', cls: 0, detect: 30, bv: 3, cost: 200, build: 5, hp: 500, squad: 5, sight: 36, scale: 1 / 3, turn: 10, accuracy: 0.5, speed: 4 / 9, infantry: true, jump: true, research: 'mobileinf', weaponRating: 5, loadout: ['rifle', 'rifle', 'rifle', 'rifle', 'rifle'] },
  // Engineer: unarmed. Builds walls, turrets and buildings, digs trenches, repairs (BUILD). Spots like any mech.
  builder: { name: 'Engineer', short: 'Engineer', cls: 0, detect: 100, bv: 3, cost: 150, build: 6,  hp: 220, sight: 30, scale: 0.85, turn: 5, accuracy: 0.5, unarmed: true, speed: 0.7, repair: 25, weaponRating: 0, loadout: [] },   // repair: hp per second it mends
  // The Insectoids (v109, FACTIONS): David's models (units/modelview.js MODELS.idrone / ibuller / iassault). Quad and
  // tripod walkers that never retreat and close in until they are right next to their enemy (closeIn). The Drone and
  // Buller fight only with their legs (melee weapons); the Assault carries a 120mm Cannon (a Rail Gun until v119) and
  // two Pulse Lasers.
  //   stride: world units walked per step cycle (the walk animation; others 2.4 x scale). noTorso: no torso of its own: the
  //   whole body turns to face what it fights (walking sideways if need be).
  idrone:   { name: 'Insectoid Drone', short: 'Drone', faction: 'insectoid', cls: 0, detect: 45, bv: 2, cost: 100, build: 4, hp: 300, sight: 50, scale: 0.5, turn: 10, accuracy: 0.5, speed: 1, stride: 2.6, closeIn: true, noTorso: true, weaponRating: 0, loadout: ['claw'] },
  ibuller:  { name: 'Insectoid Buller', short: 'Buller', faction: 'insectoid', cls: 1, detect: 70, bv: 6, cost: 260, build: 12, hp: 600, sight: 45, scale: 0.83, turn: 4, accuracy: 0.5, speed: 7.5 / 6, stride: 4.2, closeIn: true, noTorso: true, weaponRating: 0, loadout: ['ram'] },
  iassault: { name: 'Insectoid Assault', short: 'Insect Assault', faction: 'insectoid', cls: 2, detect: 100, bv: 8, cost: 520, build: 15, hp: 1200, sight: 36, scale: 1.78, turn: 2, accuracy: 0.5, speed: 4 / 3.6, stride: 5.5, closeIn: true, noTorso: true, weaponRating: 12, mounts: 3, loadout: ['c120', 'laser', 'laser'] },
  // Insectoid Bomber (v119, David's model, assets/insectoid-bomber.gltf): the Artillery's stats and ways (Travel: it
  // walks but can't fire; Deployed: legs splayed, body down, the launcher raised: it fires but can't move), with the
  // Insect Assault's strength. Its Fire Arc throws a stream of fire in an arc (proj 'flamearc'): the Howitzer's damage
  // and splash, and the fire burns on where it lands. Made at the Science Academy.
  // The Galactic Executive's own (v120, FACTIONS.galex): tracked vehicles in place of mechs. The Battle Tank (David's
  // model, assets/galex-battle-tank.gltf) replaces the Medium and Heavy Mechs: the Heavy Mech's stats, one weapon on
  // top of its turret. The Land Fortress (assets/galex-land-fortress.gltf) replaces the Assault Mech: the Assault Mech's
  // stats, three attach points: two 120mm Cannons in the turret, one on the hull. scale: their height (the models are
  // low: MECH_HEIGHT x scale is about the vehicle's height). tracked: no legs (it rocks a little as it drives).
  // (v121) The Mobile Mortar: a wheeled truck with a mortar on a turning mount. The Medium Mech's numbers but strength
  // 350 and speed 6 (cls 1's own); its one weapon, the infantry Mortar, can't be changed (fixedLoadout: no Lab variants,
  // not in the Dev loadouts). turret: its turret (or mount) turns all the way round, and the hull doesn't swing to aim.
  gmortar:   { name: 'Mobile Mortar', short: 'Mortar', faction: 'galex', wheeled: true, turret: true, cls: 1, detect: 65, bv: 2, cost: 160, build: 5.5, hp: 350, sight: 40, scale: 0.68, turn: 5, accuracy: 0.5, stride: 2.37, fixedLoadout: true, weaponRating: 6, loadout: ['mortar'] },
  gtank:     { name: 'Battle Tank', short: 'Battle Tank', faction: 'galex', tracked: true, turret: true, cls: 1, detect: 100, bv: 4, cost: 220, build: 7, hp: 450, sight: 34, scale: 0.75, turn: 4, accuracy: 0.5, weaponRating: 8, mounts: 1, loadout: ['mlrs75'] },
  gfortress: { name: 'Land Fortress', short: 'Fortress', faction: 'galex', tracked: true, turret: true, cls: 2, detect: 100, bv: 6, cost: 420, build: 12, hp: 950, sight: 36, scale: 0.85, turn: 2, accuracy: 0.5, weaponRating: 10, mounts: 3, loadout: ['c120', 'c120'] },
  // The People's Freedom League's Technical (v140, David's model, assets/technical.gltf): a pickup truck with a weapon
  // mount on the back (a pylon that turns all the way round) and one in front of the passenger seat; two of its crew in
  // the front seats. anyClass: it carries infantry and vehicle weapons alike (one on each mount). wheeled, turret: as
  // the Mobile Mortar. Made at the PFL's HQ.
  technical: { name: 'Technical', short: 'Technical', faction: 'pfl', wheeled: true, turret: true, anyClass: true, cls: 0, detect: 45, bv: 2, cost: 120, build: 5, hp: 150, sight: 50, scale: 0.7, turn: 6, accuracy: 0.5, speed: 8 / 9, stride: 4.6, weaponRating: 5, mounts: 2, loadout: ['atm', 'lmg'],
    crew: [[-0.6, 1.5, 0.95], [0.62, 1.5, 0.95]], crewSize: 1.15 },
  ibomber: { name: 'Insectoid Bomber', short: 'Bomber', faction: 'insectoid', cls: 2, detect: 100, bv: 6, cost: 500, build: 12, hp: 700, sight: 40, scale: 1.2, turn: 2, accuracy: 0.5, speed: 3 / 3.6, stride: 4.08, deploy: 3, vehicle: true, weaponRating: 12, loadout: ['firearc'] },
};

// Weapons (units/weapons.js). class: 'vehicle' (mechs, Artillery, turrets) or 'infantry'. size: how much of a
// unit's weaponRating it takes. dmg per hit (a salvo: all its missiles together), rof: seconds between shots,
// range / minRange (can't fire at anything closer), splash: radius of damage round the hit, projSpeed,
// indirect: arcs over cover at anything its side has spotted. proj: how it looks and what it does to the ground
// (a TERRAIN_DAMAGE profile): mg a small tracer, autocannon a medium tracer with a smoke trail, cannon a large one,
// missile rockets with smoke trails (salvo of them, salvoGap s apart, arcing up COMBAT.missileAngle), shell a large
// arcing tracer, rifle a rifle round, laser a flickering green beam (hitscan: hits at once), rail a blue streak with a
// shockwave where it hits, flame a stream of fire, atm a missile with a smoke trail, mortar a small bomb arcing up
// COMBAT.mortarAngle with a smoke trail (arcing fire). internal: not offered for loadouts (the HQ's own gun). artilleryOnly: only the Artillery carries it. turretOnly:
// turrets only. icon: an Infantry squad carrying it, or a mech variant (v88: calibre / letters), shows this by its health bar and in its name.
// Infantry: weaponRating is the squad's size; a weapon's size is how many soldiers carry it (the rest unarmed).
export const WEAPONS = {
  ac20:   { name: '20mm Autocannon', icon: '20', class: 'vehicle', size: 2, dmg: 4, rof: 0.22, range: 18, minRange: 0, splash: 0, projSpeed: 90, indirect: false, proj: 'mg' },
  c40:    { name: '40mm Cannon', icon: '40', class: 'vehicle', size: 3, dmg: 8, rof: 0.45, range: 25, minRange: 0, splash: 0.6, projSpeed: 75, indirect: false, proj: 'autocannon' },
  mlrs75: { name: '75mm MLRS Rack', icon: '75', class: 'vehicle', size: 8, dmg: 75, rof: 2.6, range: 32, minRange: 10, splash: 4, projSpeed: 38, indirect: true, proj: 'missile', salvo: 6, salvoGap: 0.12 },
  c120:   { name: '120mm Cannon', icon: '120', class: 'vehicle', size: 5, dmg: 20, rof: 0.9, range: 23, minRange: 0, splash: 2, projSpeed: 60, indirect: false, proj: 'cannon' },
  how155: { name: '155mm Howitzer', class: 'vehicle', size: 12, dmg: 200, rof: 3, range: 50, minRange: 15, splash: 5, projSpeed: 45, indirect: true, proj: 'shell', artilleryOnly: true },
  // (v119) The Insectoid Bomber's: the Howitzer's numbers, a stream of fire in an arc (flamearc) that lands like a shell.
  firearc: { name: 'Fire Arc', class: 'vehicle', size: 12, dmg: 200, rof: 3, range: 50, minRange: 15, splash: 5, projSpeed: 45, indirect: true, proj: 'flamearc', artilleryOnly: true },
  ac30:   { name: '30mm Autocannon', class: 'vehicle', size: 3, dmg: 5, rof: 0.16, range: 35, minRange: 0, splash: 0, projSpeed: 90, indirect: false, proj: 'mg', turretOnly: true },
  laser:  { name: 'Pulse Laser', icon: 'PL', class: 'vehicle', size: 3, dmg: 12, rof: 1, range: 30, minRange: 3, splash: 0, projSpeed: 0, indirect: false, proj: 'laser', hitscan: true },
  rail:   { name: 'Rail Gun', icon: 'RG', class: 'vehicle', size: 6, dmg: 50, rof: 2.5, range: 45, minRange: 5, splash: 0, projSpeed: 100, indirect: false, proj: 'rail' },
  rifle:  { name: 'Assault Rifle', class: 'infantry', size: 1, dmg: 1, rof: 0.1, range: 15, minRange: 0, splash: 0, projSpeed: 100, indirect: false, proj: 'rifle' },
  lmg:    { name: 'Light Machine Gun', class: 'infantry', size: 2, dmg: 3, rof: 0.1, range: 22, minRange: 0, splash: 0, projSpeed: 100, indirect: false, proj: 'mg', icon: 'L' },
  hmg:    { name: 'Heavy Machine Gun', class: 'infantry', size: 3, dmg: 4, rof: 0.1, range: 25, minRange: 0, splash: 0, projSpeed: 100, indirect: false, proj: 'mg', icon: 'H' },
  flamer: { name: 'Flamethrower', class: 'infantry', size: 3, dmg: 150, rof: 3, range: 10, minRange: 0, splash: 2, projSpeed: 10, indirect: false, proj: 'flame', icon: 'F' },
  atm:    { name: 'AT Missile', class: 'infantry', size: 3, dmg: 100, rof: 6, range: 35, minRange: 0, splash: 3, projSpeed: 30, indirect: false, proj: 'atm', icon: 'AT' },
  mortar: { name: 'Mortar', class: 'infantry', size: 4, dmg: 75, rof: 5, range: 50, minRange: 15, splash: 4, projSpeed: 25, indirect: true, proj: 'mortar', icon: 'M' },
  // Equipment (v74): carried like a weapon (it takes weapon rating; an Infantry squad needs `size` soldiers to carry
  // it), never fires. equip: what it does (units/weapons.js hasEquip; numbers in SENSORS).
  //   etool:  the squad can dig foxholes and trenches like an Engineer.
  //   sensor: sight x SENSORS.sight; and blips: every enemy unit within the carrier's stock sight is shown as a
  //           blip, even without a line of sight (not a target).
  //   ecm:    enemies see this unit with SENSORS.ecmSight of their sight, and their sensors don't work on it.
  etool:   { name: 'Entrenching Tools', class: 'infantry', size: 1, equip: 'etool', icon: 'E', dmg: 0, rof: 1, range: 0, minRange: 0, splash: 0, projSpeed: 0, indirect: false, proj: null },
  sensor:  { name: 'Sensor Unit', class: 'infantry', size: 4, equip: 'sensor', icon: 'S', dmg: 0, rof: 1, range: 0, minRange: 0, splash: 0, projSpeed: 0, indirect: false, proj: null },
  vsensor: { name: 'Sensor Unit', class: 'vehicle', size: 3, equip: 'sensor', icon: 'S', dmg: 0, rof: 1, range: 0, minRange: 0, splash: 0, projSpeed: 0, indirect: false, proj: null },
  ecm:     { name: 'ECM', class: 'vehicle', size: 3, equip: 'ecm', icon: 'ECM', dmg: 0, rof: 1, range: 0, minRange: 0, splash: 0, projSpeed: 0, indirect: false, proj: null },
  // Melee (v109): an Insectoid's legs. Strikes a target within `range` (from its middle to the target's edge: right
  // next to it) and hits at once, with the unit's hit chance; damage per second = dmg / rof.
  claw:   { name: 'Leg Strike (Drone)', class: 'vehicle', size: 0, dmg: 40, rof: 0.5, range: 3, minRange: 0, splash: 0, projSpeed: 0, indirect: false, proj: 'melee', melee: true, internal: true },
  ram:    { name: 'Leg Strike (Buller)', class: 'vehicle', size: 0, dmg: 80, rof: 0.5, range: 3.6, minRange: 0, splash: 0, projSpeed: 0, indirect: false, proj: 'melee', melee: true, internal: true },
  hqgun:  { name: 'HQ gun', class: 'vehicle', size: 0, dmg: 26, rof: 0.7, range: 26, minRange: 0, splash: 1.5, projSpeed: 60, indirect: false, proj: 'cannon', internal: true },
};
export const WEAPON_KEYS = Object.keys(WEAPONS).filter(k => !WEAPONS[k].internal && !WEAPONS[k].equip);
export const EQUIP_KEYS = Object.keys(WEAPONS).filter(k => WEAPONS[k].equip);
// Sensors and ECM (v74).
export const SENSORS = {
  sight: 1.5,                // a Sensor Unit: sight x this (stacks with rank, storeys, foxholes)
  ecmSight: 0.6,             // an enemy looks at a unit with ECM with this much of its sight (and no sensor bonus)
  blipTime: 1.0,             // a blip stays this long after the last sensor sweep that found it
};

// Variants (units/variants.js): a player (or the enemy AI) builds its own versions of the mechs in the Mech Lab and of
// the Infantry squad in the Barracks: their own loadout, and for mechs up to maxArmour units of armour traded for
// weapon rating (each: armourHp strength for 1 weapon rating, either way). Named A, B, C... per unit.
// vehicles (v140): no armour trade, no research; designed at the Barracks (the PFL: at its HQ, with its squads).
export const VARIANT = { armourHp: 75, maxArmour: 1, mechs: ['scout', 'medium', 'assault', 'titan', 'gtank', 'gfortress'], infantry: ['infantry', 'minf'], vehicles: ['technical'] };

// Research (v86, game/research.js): upgrades a Research Lab works on, one at a time, for its side. cost: power, paid
// when ordered (refunded if the lab falls first). time: seconds. unit: the unit type it improves (its variants too).
//   squad: Infantry squads of this many soldiers (strength and weapon rating grow with it; stock rifles fill the new
//          places). Squads already in the field get it when they next resupply.
//   rating: + weapon rating (for designing variants in the Mech Lab, and Dev loadouts).   speed: + world units a second.
// Done is done: losing the lab takes nothing away.
export const RESEARCH = {
  squad6: { name: 'Infantry Squad Size', short: 'Squad Size', cost: 750, time: 40, unit: 'infantry', units: ['infantry', 'minf'], squad: 6, what: '6 soldiers, strength 600 (Mobile Infantry too)' },
  // unlock: makes its unit (UNIT_TYPES[..].research) buildable. (Research ids must not be unit keys: queues hold both.)
  mobileinf: { name: 'Mobile Infantry', short: 'Mobile Inf', cost: 500, time: 60, unit: 'minf', unlock: true, what: 'jump-pack squads at the Barracks' },
};
for (const k of VARIANT.mechs) {
  const n = UNIT_TYPES[k].short;
  RESEARCH[`weapon:${k}`] = { name: `${UNIT_TYPES[k].name} Weapon Upgrade`, short: `${n} Weapons`, cost: 1200, time: 60, unit: k, rating: 1, what: 'weapon rating +1' };
  RESEARCH[`engine:${k}`] = { name: `${UNIT_TYPES[k].name} Engine Upgrade`, short: `${n} Engine`, cost: 1000, time: 60, unit: k, speed: 1, what: 'speed +1' };
}
export const RESEARCH_KEYS = Object.keys(RESEARCH);
// Internal keys stay as they were (saved stats, tests); the names shown are in `name` / `short`:
//   scout = Light Mech, medium = Medium Mech, assault = Heavy Mech, titan = Assault Mech.
export const UNIT_KEYS = ['scout', 'medium', 'assault', 'titan', 'artillery', 'bridger', 'builder', 'infantry', 'minf'];
// The Insectoids' units (v109).
export const INSECT_KEYS = ['idrone', 'ibuller', 'iassault', 'ibomber'];   // (the Bomber: v119)
// The Galactic Executive's own units (v120).
export const GALEX_KEYS = ['gmortar', 'gtank', 'gfortress'];
// The People's Freedom League's own (v140).
export const PFL_KEYS = ['technical'];
// Factions (v109; v115: either side plays any of them, chosen on the New Game screen; kept in saved games).
// Internal keys stay as they were: 'human' is the United Empire (UE).
//   name / short: shown.   units: what it can make (the Engineer from the HQ, the rest from its Mech Lab / Barracks).
//   buildings: what its Engineers put up.   turrets: whether it builds turrets (and other defences).
//   infantry: whether it has Infantry.   start: its units at the start of a match.   retreat: false, never retreats.
//   mix: its build chances [early, late] per unit type.   claim: the fast unit it sends first to take capture points.
//   producer (PFL): every unit it makes comes from this building (its HQ).   hideout (PFL): its HQ is one of the map's
//   own buildings (game/hideout.js, PFL_HQ) instead of an HQ structure.   research: researched from the start.
//   ambush: its AI sets ambushes even where the other factions' overrides say no.
export const FACTIONS = {
  human: { name: 'United Empire', short: 'UE', units: [...UNIT_KEYS], buildings: ['mechlab', 'barracks', 'reslab', 'fob'], turrets: true, infantry: true,
    start: ['scout', 'assault', 'titan', 'builder'], claim: 'scout',
    note: 'Mechs, Infantry, Mobile Infantry, Artillery, Bridging Tanks and turrets, built by Engineers from Mech Labs, Barracks and a Research Lab.' },
  // (v115) The Galactic Executive: the UE's units for now; its own come in later updates.
  // (v120) Its Battle Tank replaces the Medium and Heavy Mechs, its Land Fortress the Assault Mech; the rest are the
  // UE's for now. swap: the UE unit its own takes the place of (the enemy AI's build choices).
  galex: { name: 'Galactic Executive', short: 'GalEx', units: [...UNIT_KEYS.filter(k => !['scout', 'medium', 'assault', 'titan'].includes(k)), ...GALEX_KEYS], buildings: ['mechlab', 'barracks', 'reslab', 'fob'], turrets: true, infantry: true,
    start: ['gmortar', 'gtank', 'gfortress', 'builder'], claim: 'gmortar', swap: { scout: 'gmortar', medium: 'gtank', assault: 'gtank', titan: 'gfortress' },
    note: 'Vehicles instead of mechs: Mobile Mortars, Battle Tanks and Land Fortresses; otherwise the UE\'s Infantry, Artillery and buildings for now.' },
  insectoid: { name: 'Insectoids', short: 'Insectoids', units: [...INSECT_KEYS, 'builder'], buildings: ['mechlab'], turrets: false, infantry: false, retreat: false,
    start: ['idrone', 'ibuller', 'iassault', 'builder'], claim: 'idrone',
    mix: [{ idrone: 0.5, ibuller: 0.35, iassault: 0.15 }, { idrone: 0.3, ibuller: 0.35, iassault: 0.25, ibomber: 0.1 }],
    tactics: 'insect',
    note: 'Drones, Bullers, Insectoid Assaults and Bombers: walkers that never retreat and close in to strike, and fire-throwing Bombers. Only a Science Academy: no Infantry, Barracks or turrets. As the enemy they change strategy every 5 to 10 minutes (Rush, Bombardment, Divert).' },
  // (v115) The People's Freedom League: rebel guerrillas. Infantry and (v140) the Technical, made at its HQ,
  // which is one of the map's buildings and can be moved (Transfer HQ, PFL_HQ). No Engineers, buildings or turrets.
  // (v140) And Technicals: pickups with two weapon mounts. mix: its AI's build chances; the Technical claims points.
  pfl: { name: "People's Freedom League", short: 'PFL', units: ['infantry', 'technical'], buildings: [], turrets: false, infantry: true,
    start: ['infantry', 'infantry', 'infantry', 'infantry'], claim: 'technical', producer: 'hq', hideout: true, research: ['squad6'], ambush: true,
    mix: [{ infantry: 0.6, technical: 0.4 }, { infantry: 0.6, technical: 0.4 }],
    note: 'Rebel guerrillas: Infantry in squads of 6 and Technicals (armed pickups), designed and made at their HQ. No Engineers, buildings or turrets. Their HQ is an ordinary building (a flag only they can see) and can be moved to another one: put a squad inside and tap Transfer HQ (60 s).' },
};
// The PFL's HQ (v115, game/hideout.js): one of the map's buildings that squads can go into. At the start the one
// nearest the map's HQ spot within `near` (else a `place` building is put there). Transfer HQ: a squad of its side
// inside another such building, `transfer` seconds, the squad staying in. Lost when the building is rubble. The
// enemy AI knows which building it is only once one of its units has been within `reveal` of its walls (since the last
// transfer). `hp`: the strength shown for it (its building's standing walls).
export const PFL_HQ = { near: 40, place: 'house3', transfer: 60, reveal: 12, hp: 1000, flagColor: 0x3a8cff };
// The Insectoids' strategies (v110, ai/enemy.js _insectWaves): they don't use Enemy Tactics; they change strategy
// every INSECT_MIXED.every seconds (never the same twice running). Each has its own build mix (`mix`) and waves:
//   rush: groups of `drones` [min, max] Drones with up to `bullers` Bullers; they gather at a jump-off point out of
//     range of every player weapon (each player unit's and turret's own reach + `jumpMargin`) near the target, then
//     attack. (At the Battle Value limit, `cappedDrones` Drones will do.)
//   bombard: `assaults` [min, max] Insectoid Assaults with the Bullers waiting (and up to `bombers` Bombers, v119);
//     jump-off as Rush. The Assaults stand
//     off at their Pulse Lasers' range (their shortest gun's range - 1, Units.closeDist with u.standOff) and come no
//     closer; the Bullers go right in. (At the Battle Value limit, `cappedAssaults` will do.)
//   divert: every kind; a wave of `size` [min, max] splits: `front` of it (the slower units first) attacks the player's
//     front line (its capture point nearest the Insectoids' HQ, else its units nearest), from a jump-off point; the
//     rest sneak round (move orders: they don't stop to fight) by a waypoint off to one side of the map, out of sight of
//     the player's units where it can (sight + `sneakMargin`), then attack the player's base (its other buildings
//     first, then the HQ).
export const INSECT_TACTICS = {
  rush: { name: 'Rush', mix: { idrone: 0.8, ibuller: 0.2 }, drones: [10, 15], bullers: 3, cappedDrones: 6 },
  bombard: { name: 'Bombardment', mix: { iassault: 0.45, ibuller: 0.4, ibomber: 0.15 }, assaults: [4, 5], cappedAssaults: 2, bullers: 6, bombers: 2 },
  divert: { name: 'Divert', mix: { idrone: 0.4, ibuller: 0.35, iassault: 0.2, ibomber: 0.05 }, size: [8, 12], cappedSize: 5, front: 0.55, sneakMargin: 10 },
};
export const INSECT_TACTICS_KEYS = Object.keys(INSECT_TACTICS);
export const INSECT_MIXED = { every: [300, 600], jumpMargin: 6 };
export const FACTION_KEYS = Object.keys(FACTIONS);
// Which faction a unit type belongs to ('builder' to both).
export const factionOf = type => UNIT_TYPES[String(type).split(':')[0]]?.faction || 'human';
// Infantry squads (UNIT_TYPES.infantry).
//   resupply: next to their HQ (within `resupplyRange` of its edge) they get a lost soldier back every
//   `resupplyTime` seconds (free). capacity: squads that fit in a building of each type; inside, they can't be
//   hurt (shots and blasts hit the building), and they come out when it is reduced to rubble.
export const INFANTRY = {
  resupplyRange: 8,
  resupplyTime: 4,
  capacity: { house: 2, storey2: 3, storey3: 4, storey4: 5, storey5: 6, house2: 2, house3: 3, house4: 2, house5: 2, house6: 2, bunker: 2, factory: 4, biodome: 3,
    ihouse1: 2, ihouse2: 2, ihouse3: 2, ihouse4: 2, ihouse5: 2, iblock2: 3, iblock3: 4, iblock4: 5, ihall: 4 },     // (v138: the Industrial set)
  enterDist: 3,              // a squad goes in once this close to the building's wall
  windowHeight: 1.6,         // soldiers inside fire (and are seen) from windows this high above the floor
  storeySight: 0.07,         // in a multi-storey house: +7% sight for each storey up
};
// Mobile Infantry's jump (v113, Units.jump): range (world units, to the landing spot), flight time base + per unit
// of distance, apex height base + per unit (at most maxHeight), cooldown (seconds after landing before the next).
export const JUMP = { range: 40, time: 0.6, timePer: 0.045, height: 3, heightPer: 0.22, maxHeight: 12, cooldown: 10, spread: 3.2 };
export const COMBAT_KEYS = ['scout', 'medium', 'assault', 'titan'];

// Rank: a unit that did more than `share` of the damage to an enemy unit that dies gets the kill. At kills[0], [1]
// and [2] kills it gains a rank (one, two, three chevrons). Each rank adds (Dev -> Stats can change these):
export const RANK = {
  share: 0.5,
  kills: [5, 12, 20],
  dmg: 0.10,                 // +10% damage per shot, so +10% damage per second (rounded up)
  range: 0.05,               // +5% range (rounded up)
  minRange: 1,               // 1 less minimum range (not below 0)
  sight: 3,                  // +3 sight
  hp: 10,                    // +10 strength
  accuracy: 0.1,             // +0.1 accuracy (at most 1)
  deploy: 0.5,               // deploys / packs up 0.5 s faster (never quicker than 0.5 s)
};

// Campaign Mode (v127, game/campaign.js, ui/campaign.js): battles across a planet of regions joined by routes.
//   regions: how many; sizes: the random map sizes a region can be (picked per region); rankCost: a veteran costs
//   this much more per rank (+25%: a rank 2 Light Mech costs 1.5 x a Light Mech); keep: at most this many veterans
//   on the roster.
export const CAMPAIGN = {
  regions: 8,
  sizes: ['small', 'medium', 'medium', 'medium', 'large', 'long'],
  rankCost: 0.25,
  keep: 12,
  harderEvery: 2,           // (v128) the enemy gets one Enemy Difficulty step harder every this many regions taken: Normal, then Advanced, then Expert
};

// Retreat (v129, game/dropship.js): in a campaign battle the player can call a dropship to pull their forces out.
export const DROPSHIP = {
  arrive: 15,               // seconds from the call to touchdown
  launch: 5,                // seconds from Launch until it is gone (the battle ends then)
  pad: 6.5,                 // radius of open, level ground it needs to land
  flat: 2.2,                // most the ground may rise or fall across that
  search: 40,               // how far from the spot tapped it looks for such ground
  board: 7.5,               // a unit sent aboard boards once this close to its middle
  ramp: 4,                  // ... or this close to the foot of its ramp (behind it)
  rampAt: 8.5,              // the ramp's foot, this far behind its middle
  confirm: 3,               // seconds the second tap on Launch has to come in
};

export const COMBAT = {
  ambushSpot: 15,            // Infantry in Ambush can't be spotted further away than this (whatever their detection)
  missileAngle: 30,
  mortarAngle: 60,           // mortar bombs (Infantry) go up at this many degrees          // missiles (the Heavy Mech's) leave the launcher at this many degrees up: the arc over cover
  retarget: 0.35,            // seconds between target searches
  eyeHeight: 0.8,            // line-of-sight eye height, as a fraction of the mech's height
  forestCover: 0.45,         // hit chance x (1 - cover) inside full forest
  rubbleCover: 0.3,          // ... on a rubble heap / against a ruined wall
  highGround: 0.15,          // +hit chance per 4 units of height above the target (capped at 2x this)
  shellSpread: 1.5,          // Titan shells land within this of the aim point
  sightRange: 40,            // how far a mech spots enemies (for itself and for friendly Titans)
  chaseRange: 12,            // attack-move / idle units go after enemies within range + this
  guardRadius: 30,           // idle units chase this far from where they were left
  wreckTime: 40,             // seconds a wreck stays before sinking away
  trenchCover: 0.5,          // hit chance x (1 - this) for a mech standing in a trench
  trenchDetect: 0.8,         // detection factor x this for a unit in a trench (on top of its own)
  minDetect: 0.4,            // a trench never takes a unit's detection factor below this (a unit's own factor may be lower)
  fireReveal: 5,             // seconds after firing that a unit's detection factor is doubled (muzzle flash)
  defendHit: 0.55,           // Defend stance: incoming hit chance x this (on top of cover, e.g. a trench)
  defendSplash: 0.6,         // ... and splash damage (shells, cannon bursts) x this
  trenchSplash: 0.5,         // splash damage x this for a unit in a trench or Fighting Position
  foxholeCover: 0.7,         // Infantry in a foxhole (v73): heavy cover, hit chance x (1 - this). Other units get none
  foxholeSplash: 0.4,        // ... splash damage x this (Infantry only); detection x trenchDetect as in a trench
  foxholeSight: 0.08,        // ... and their sight +8% per rank (rank 0: none)
  zigzagSplash: 0.45,        // Infantry in a zig-zag trench (v141): splash damage x this (it also gives them a trench's cover and
                             // detection); other units get nothing from one
  infantryRough: 1,          // Infantry on ground worn this much (cratered, torn up) or on rubble: full cover (as a trench)
  goodCover: 0.4,            // icons over units: cover this good shows a green C (less: yellow)
  someHigh: 2,               // ... standing this much higher than its enemy: a yellow H
  goodHigh: 6,               // ... this much higher: a green H
};

// ---------------- match: economy, HQs, capture points, enemy AI (milestone 8) ----------------
export const ECONOMY = {
  startCredits: 400,
  baseIncome: 4,             // credits per second
  pointIncome: 2,            // + per capture point held
  queueMax: 8,               // build queue length per HQ
  bvStart: 30,               // Battle Value a side may field at the start (units alive + queued + turrets)
  bvPerPoint: 5,             // + per capture point held
  maxCredits: 2000,          // power can't be stored beyond this (income stops at the cap)
};
// Enemy Difficulty (v95; Pause menu, can change any time; remembered on the device, kept in saved games).
// The enemy (team 1) gets `extra` added to baseIncome and to pointIncome (power per second for its HQ and for each
// capture point it holds), and the same to bvStart and to bvPerPoint (Battle Value). Normal is the game as it was.
// (v109) accuracy: the enemy's units fire with this accuracy at rank 0 (instead of their own, 0.5), plus RANK.accuracy
// per rank as usual (Advanced 0.6, 0.7, 0.8, 0.9; Expert 0.7 ... 1.0).
export const DIFFICULTY = {
  normal:   { name: 'Normal',   extra: 0, accuracy: null },
  advanced: { name: 'Advanced', extra: 1, accuracy: 0.6 },
  expert:   { name: 'Expert',   extra: 2, accuracy: 0.7 },
};
export const DIFFICULTY_KEYS = Object.keys(DIFFICULTY);
// Enemy Tactics (v99, ai/enemy.js, ui/tactics.js): how the enemy AI fights. Chosen with the HQ at New Game and in the
// Pause menu (any time), remembered on the device, kept in saved games. Each profile overrides some of AI's numbers:
//   retreat: share of health (red on the health bar) below which a unit goes home to be mended (false: never);
//     retreatRanked: the same for ranked units, kept alive to rank up. finish: the finishing blow goes to the unit
//     nearest its next rank (AI._finish). ambush: it sets ambushes.
//   firstWave / minWave / maxWave: attack waves (AI's numbers); push: chance a wave is a massive push of pushSize
//     [min, max] units. pointsOnly: waves go only for capture points (never the player's base while a point is open).
//   rush: no waves; every free unit goes at once, in ones and twos, straight for the player's points and base.
//   defences: turrets in front of its HQ and trenches (false: only the HQ pad turrets).
//   fortify: each capture point it holds gets `fort` turrets, a trench section and foxholes, manned by guards
//     (Infantry in the foxholes), with Artillery deployed behind it (`posts` per point); expanders / expandMax:
//     units sent to take each free capture point. guards / perGuard: trench and foxhole guards (AI's numbers).
//   mix: build chances [Light, Infantry, Medium, Heavy, Assault, Artillery] (null: AI's own mix).
//   assemble (v101): a wave gathers first at the capture point it owns nearest the target (at least `assembleMin`
//     from it; none: the usual staging point short of the target), as one group, waits there for its units (most of
//     them, or `assembleWait` s at most), then marches on together at its slowest unit's pace, so all arrive at once.
//     sameType: chance a wave is all one unit type (the most numerous), when it has at least minWave of one type
//     waiting, so it doesn't string out (the rest wait for the next wave); otherwise every unit waiting goes.
export const TACTICS = {
  aggressive: { name: 'Aggressive', retreat: false, finish: false, ambush: true, defences: true,
    firstWave: 5, minWave: 5, maxWave: 16, push: 0.3, pushSize: [10, 14], mix: null,
    assemble: true, assembleMin: 25, assembleWait: 90, sameType: 0.6 },
  cautious: { name: 'Cautious', retreat: 0.3, retreatRanked: 0.5, finish: true, ambush: true, defences: true,
    firstWave: 5, minWave: 5, maxWave: 16, push: 0, mix: null,
    assemble: true, assembleMin: 25, assembleWait: 90, sameType: 0.6 },
  defensive: { name: 'Defensive', retreat: 0.3, retreatRanked: 0.5, finish: true, ambush: true, defences: true,
    firstWave: 8, minWave: 8, maxWave: 16, push: 0, pointsOnly: true, fortify: true,
    fort: { turrets: 1, trench: 1, foxholes: 2, dist: 8 }, posts: 1, expanders: 2, expandMax: 8, guards: 12, perGuard: 2,
    mix: [0.15, 0.35, 0.15, 0.1, 0.1, 0.15] },
  rush: { name: 'Rush', retreat: false, finish: false, ambush: false, defences: false, rush: true,
    mix: [0.35, 0.3, 0.25, 0.1, 0, 0] },
  mixed: { name: 'Mixed', mixed: true },
};
export const TACTICS_KEYS = Object.keys(TACTICS);
// Mixed: a new tactic (one of `pick`, never the same twice running) every `every` [min, max] seconds of match time.
export const MIXED = { every: [600, 900], pick: ['aggressive', 'cautious', 'defensive', 'rush'] };
// The HQ (David's model, assets/hq.gltf): produces Engineers, defends itself with its gun, and losing it loses the
// match. Mechs come from a Mech Lab and Infantry from Barracks, which Engineers put up near the HQ (BUILD).
// radius / height: the main building (what is shot at and repaired); the pad in front of it is open ground.
// blockers: more obstacles round a structure besides the main building, [x, z, r] in its own frame (+z = its front,
// which faces the middle of the map): tanks, crates.
export const HQ_TYPE = { name: 'HQ', cls: 2, detect: 100, hp: 8000, sight: 40, weaponRating: 0, loadout: ['hqgun'],
  scale: 1, turn: 2.5, accuracy: 0.5, radius: 4.8, height: 5.5, blockers: [[-3.8, 4.7, 3.3], [-6.4, 9.2, 2.8]],
  pad: { z: 7.4, half: 12.4, turn: Math.PI / 4, blend: 4 },
  // The two yellow octagons on the pad (in the HQ's frame): a turret built on one costs power but no Battle Value.
  turretPads: [[-13.3, 7.5], [13.55, 7.45]], padTop: 1.5, padSnap: 3 };   // the pad: a square (turned 45°) in front; the ground under it is levelled for a match
// The Insectoids' HQ (v118): David's hive (assets/insectoid-hq.gltf, MODELS.ihq): a cross of four sloped arms round a
// raised core with a glowing pit, a tunnel in the arm facing the middle of the map (where its units come out) and a
// stalk at the back. The HQ's stats (live: edits to HQ_TYPE carry over), its own shape: the core and the four arms
// as obstacles, the ground levelled under the whole cross (pad), no turret pads, and its gun fires from the pit.
export const INSECT_HQ_TYPE = Object.assign(Object.create(HQ_TYPE), {
  radius: 3.4, height: 5.6, blockers: [[0, 6.0, 2.7], [0, -6.0, 2.7], [6.0, 0, 2.7], [-6.0, 0, 2.7]],
  pad: { z: 0, half: 9.2, turn: 0, blend: 4 }, turretPads: [], exit: 12.5, muzzles: [[0, 2.95, 0], [0, 2.95, 0.3]],
});
// The player's home base (v130): no HQ building; a big dropship lands where the player chooses, anywhere in their half of
// the map, before the match starts (game/landing.js; drawn by world/dropshipview.js at HOME_SHIP.scale). The HQ's
// stats (live: edits to HQ_TYPE carry over) and its job (Engineers, resupply, lose it and you lose), its own shape:
// the hull and the two wing engines as obstacles (in the HQ's frame: +z toward the middle of the map, where the
// ramp faces), the ground levelled under it (pad), two turret pads beside it (a turret there costs no Battle Value),
// its gun on the spine, units out down the ramp (exit).
export const HOME_SHIP_TYPE = Object.assign(Object.create(HQ_TYPE), {
  // (v132: David's Tiger Class model at DROP_MODEL.homeK: hull about 19 square, lift engines at the corners, main
  // engines behind, the ramp in front; the turret pads are its two turret bases, slid out to the sides)
  name: 'Dropship', home: true, radius: 9.5, height: 13,
  blockers: [[0, 0, 8.6], [6.5, 6, 3.6], [-6.5, 6, 3.6], [6.5, -6, 3.6], [-6.5, -6, 3.6], [11, 11, 2.6], [-11, 11, 2.6], [11, -11, 2.6], [-11, -11, 2.6], [0, -11, 3.6]],
  pad: { z: 0, half: 18, turn: 0, blend: 5 }, turretPads: [[-11.93, 0], [12.22, 0]], padTop: 0.78, exit: 17,
  muzzles: [[-0.35, 14.3, 3.4], [0.35, 14.3, 3.4]],
});
// Choosing where it lands (v130, game/landing.js): the pad's ground passable for every class, no water, level
// within `flat` before it is levelled, at least `half` in from the line between the two halves of the map, `point`
// from any capture point; a tap off a good site moves to the nearest good one within `search`. `arrive`: seconds
// from the choice to touchdown.
export const LANDING = { flat: 6, half: 12, point: 20, search: 24, step: 3, arrive: 7, zoneMin: 50, zoneMax: 100 };   // zoneMin / zoneMax (v133): the landing zone's radius, picked at random
// Production buildings, put up by Engineers within BUILD.nearHQ of their HQ (David's models, assets/mech-lab.gltf and
// assets/barracks.gltf). Unarmed. A side needs a Mech Lab to build mechs (and Artillery) and Barracks to train
// Infantry; with more than one, each has its own queue.
export const MECHLAB_TYPE = { name: 'Mech Lab', cls: 2, detect: 100, hp: 3000, sight: 24, weaponRating: 0, loadout: [],
  scale: 1, turn: 0, accuracy: 0.5, radius: 4.6, height: 6, unarmed: true, blockers: [[-2.4, 5.3, 2.6], [2.6, -5.0, 2.2], [6.0, -0.4, 2.2]] };
// The Insectoids' Science Academy (v119; David's model, assets/insectoid-academy.gltf, MODELS.iacademy): their Mech
// Lab (the same structure, 'mechlab', and stats; live: edits to MECHLAB_TYPE carry over), where all their fighting
// units are made. Its own name and shape: a long hive block with a raised middle and four egg pods at the corners.
export const INSECT_LAB_TYPE = Object.assign(Object.create(MECHLAB_TYPE), {
  name: 'Science Academy', academy: true, radius: 4.4, height: 4.3, exit: 11.5,   // (exit: where its units come out, in front: Match.exitOf)
  blockers: [[0, 3.0, 3.9], [0, -3.0, 3.9], [-4.5, 4.0, 1.5], [4.55, 4.0, 1.5], [-4.5, -3.9, 1.5], [4.55, -3.9, 1.5]],
});
// The name of what Engineers build, for a side's faction (the Insectoids' Mech Lab is their Science Academy).
export const buildName = (kind, faction) => (faction === 'insectoid' && kind === 'mechlab' ? INSECT_LAB_TYPE.name : BUILD[kind]?.name || kind);
export const BARRACKS_TYPE = { name: 'Barracks', cls: 2, detect: 100, hp: 2000, sight: 24, weaponRating: 0, loadout: [],
  scale: 1, turn: 0, accuracy: 0.5, radius: 3.8, height: 5, unarmed: true, blockers: [[-5.3, 0.35, 1.4], [-4.2, 4.2, 1.9]] };
// Forward Operating Base (v75; David's model, assets/fob.gltf): put up by Engineers anywhere on the map. Infantry
// resupply at it as at the HQ (whichever is nearer), and a turret on its octagon (turretPads, in its frame) costs no
// Battle Value. Since v111 it costs no Battle Value, a side may have only one (`one`: standing or being built), and
// its Engineers can demolish it (its pad turret goes with it) to build it again elsewhere. Makes no units.
export const FOB_TYPE = { name: 'FOB', cls: 2, detect: 100, bv: 0, one: true, hp: 4000, sight: 32, weaponRating: 0, loadout: [],
  scale: 1, turn: 0, accuracy: 0.5, radius: 3.6, height: 7, unarmed: true, supply: true,
  blockers: [[0, 3.6, 3.3], [0, -3.4, 3.3], [-4.2, 0.2, 1.1], [10.1, -3.0, 1.2], [12.8, 0.6, 1.2], [7.4, 5.1, 1.0], [-5.9, 4.7, 1.0], [4.85, 8.1, 1.0]],
  turretPads: [[5.8, 0.2]], padTop: 1.05 };
// Research Lab (v86; David's model, assets/research-lab.gltf): put up by Engineers near their HQ (like a Mech Lab),
// once the side has a Mech Lab and Barracks standing (needs). It researches upgrades (RESEARCH), one at a time, from
// the console when tapped. Losing it takes nothing away that is already researched, but nothing more is researched
// until another stands. Makes no units.
export const RESLAB_TYPE = { name: 'Research Lab', cls: 2, detect: 100, hp: 2500, sight: 24, weaponRating: 0, loadout: [],
  scale: 1, turn: 0, accuracy: 0.5, radius: 3.6, height: 6, unarmed: true, needs: ['mechlab', 'barracks'],
  blockers: [[-1.6, -4.2, 2.4], [-1.6, 3.6, 2.6], [4.4, 4.4, 2.2], [-1.3, -9.5, 2.3]] };
// Which building makes each unit type.
export const PRODUCER = { builder: 'hq', infantry: 'barracks', minf: 'barracks', scout: 'mechlab', medium: 'mechlab', assault: 'mechlab', titan: 'mechlab', artillery: 'mechlab', bridger: 'mechlab',
  idrone: 'mechlab', ibuller: 'mechlab', iassault: 'mechlab', ibomber: 'mechlab', gtank: 'mechlab', gfortress: 'mechlab', gmortar: 'mechlab', technical: 'barracks' };
// Auto turret, built by Engineers: twin machine guns on a pivot. Shoots enemies in range by itself.
export const TURRET_TYPE = { name: 'Turret', isTurret: true, cls: 1, detect: 100, bv: 1, hp: 700, sight: 30, weaponRating: 6, loadout: ['ac30', 'ac30'],
  scale: 1, turn: 3, accuracy: 0.5, radius: 1.7, height: 3.4 };

// What Engineers make. cost: credits, paid when ordered. work: builder-seconds to finish one (two Engineers take half).
//   wall: a 10-unit stone wall (cover; blocks movement and line of sight; can be shot down).
//   turret: an auto turret (TURRET_TYPE).
//   trench: a 10-unit length of trench, ~1.4 deep, with a spoil bank on the side facing the enemy. Mechs in it
//   are harder to hit and partly hidden behind the bank. Longer lines are split into 10-unit pieces.
//   foxhole (v73): a small round hole for a squad, ringed with sandbags. Heavy cover for Infantry only
//   (COMBAT.foxholeCover); Infantry in it see further with rank (COMBAT.foxholeSight). Placed with a tap.
//   mechlab / barracks: production buildings (MECHLAB_TYPE, BARRACKS_TYPE); their middle must be within `nearHQ`
//   of their side's HQ.
export const BUILD = {
  // (v122) A wall line runs as far as it can and stops right against what's in its way (a building, a cliff, water,
  // the map's edge); its pieces are about len long (at most 1.25 x), at least min, priced and built by length (cost, work per len).
  // tower: the radius kept clear round each end (the end tower's); snap: a line's end this close to a wall's end
  // starts (or ends) on that end's tower; step: how finely the line is checked.
  wall:   { name: 'Wall',   cost: 60,  work: 8,  len: 10, min: 2, tower: 0.8, snap: 3, step: 0.25 },
  turret: { name: 'Turret', cost: 180, work: 12 },
  trench: { name: 'Trench', cost: 30,  work: 7,  len: 10, depth: 1.4, halfWidth: 1.7, bank: 0.7 },
  foxhole: { name: 'Foxhole', cost: 20, work: 5, radius: 1.4, depth: 1.1 },
  // (v124) Fighting Position: a big square dugout a vehicle backs into (just bigger than a Land Fortress), dug like a
  // trench with the same cover, a ramp at the back, an earth berm along the front (the enemy side) topped with two
  // rows of sandbags. hw: half its width (across the front), hd: half its length (front to back); wall / ramp: how
  // wide its side walls and back ramp are (no steeper than a crater wall, so it never traps or walls in a unit); berm: the front bank's height and width.
  // (v141: 75% of its first size, 9.6 x 12.4)
  fpos: { name: 'Fighting Position', cost: 60, work: 16, len: 7.2, hw: 3.6, hd: 4.65, depth: 1.4, wall: 1.4, front: 1.4, ramp: 2.6, berm: 0.8, bermW: 2.4 },
  // (v141) Zig-zag trench: thinner than a trench, its line zig-zagging (period: one zig and zag, amp: how far it swings
  // to each side), so a blast reaches less of it. Infantry only: a trench's cover and detection, splash x
  // COMBAT.zigzagSplash (other units get nothing from it). Shallower, so its narrow sides are no steeper than a crater's.
  ztrench: { name: 'Zig-zag Trench', cost: 40, work: 9, len: 10, depth: 1.1, halfWidth: 1.1, bank: 0.5, period: 10, amp: 3 },   // (v141b: zigs twice as long: period 5, amp 1.5 before)
  // (v141) Bunker: the map's concrete pillbox (world/buildings.js bunker), put up by Engineers; Infantry go into it.
  // hw: half its width (its footprint), for the site.
  bunker: { name: 'Bunker', cost: 250, work: 25, len: 6, hw: 3 },
  mechlab:  { name: 'Mech Lab', cost: 200, work: 20 },
  barracks: { name: 'Barracks', cost: 200, work: 15 },
  fob:      { name: 'FOB', cost: 1000, work: 40 },   // anywhere on the map (FOB_TYPE)
  reslab:   { name: 'Research Lab', cost: 1200, work: 50 },   // near the HQ, once a Mech Lab and Barracks stand (RESLAB_TYPE)
  nearHQ: 100,               // a Mech Lab or Barracks must stand within this of its HQ (middle to middle)
  reach: 3,                  // a Engineer works from this close to the site
  demolish: 0.5,             // taking down your own turret, wall or FOB takes this x its build time (Engineer-seconds)
  refund: 0.5,               // ... and gives back this much of its cost
};
export const BUILD_KEYS = ['wall', 'turret', 'trench', 'ztrench', 'foxhole', 'fpos', 'bunker', 'mechlab', 'barracks', 'fob', 'reslab'];
// Things placed with a single tap (not drawn as a line): the structures, and foxholes.
// Things Engineers put up as a structure (a point site, not a line).
export const SITE_KINDS = ['turret', 'mechlab', 'barracks', 'fob', 'reslab'];
// Buildings Engineers put up (not turrets): placed facing the middle of the map, a marked-out square while planned.
export const BUILDING_KINDS = ['mechlab', 'barracks', 'fob', 'reslab'];
export const POINT_KINDS = [...SITE_KINDS, 'foxhole'];

export const CAPTURE = {
  radius: 8,                 // mechs inside this ring capture it
  rate: 0.12,                // control per second per mech (up to 3 mechs)
  maxCount: 3,
  decay: 0.05,               // an empty point drifts back to its owner's side at this rate
};
export const AI = {
  think: 1,                  // seconds between decisions
  // Breaching walls (v126): a wave group that sets off on its attack has breachChance of being one that, finding a
  // wall of the other side's across its way within breachLook ahead, shoots a hole in it (Target Ground on the wall
  // segment in the way) and goes through, instead of going round. It gives up after breachGiveUp seconds on one wall.
  breachChance: 0.3, breachLook: 30, breachGiveUp: 45,
  armyFirst: 5,              // it holds back power for turrets in front and trenches only once it has this many units
  variantChance: 0.7,        // at the start, for each mech and the squad: chance it designs a variant of it
  useVariant: 0.5,           // choosing a unit to build: chance it builds its variant instead
  firstWave: 5,              // mechs in the first attack wave; each wave adds one, up to maxWave
  maxWave: 16,
  defendRadius: 42,          // enemies this close to its HQ make it defend
  baseRadius: 60,            // (v110) the player's base: their buildings this close to their HQ (an Insectoid Divert's target)
  lateGame: 180,             // seconds: after this it builds more Assaults and Titans
  // Base defences (once its Mech Lab and Barracks are up): a turret on each HQ pad, 2-3 turrets in front of the HQ
  // (`turretDist` from it), and `trenches` 10-unit trench sections across the approach (`trenchDist` out), manned by
  // up to `guards` units in Defend stance.
  turretsAround: [2, 3], turretDist: 26, trenches: 2, trenchDist: 36, guards: 3, saveFor: 120,
  researchArmy: 8,           // a Research Lab (v86) once it has this many armed units (and both buildings, power to spare)
  researchSpare: 300,        // ... and research only with this much power over the price
  perGuard: 4,               // at most one trench guard per this many units in its army
  // Retreat (when the tactic has it: TACTICS[..].retreat / retreatRanked): hurt units go back to the HQ to be repaired
  // (Infantry: resupplied), back to the fight at `healed`.
  healed: 0.9,
  // Ambushes: a new Infantry squad hides on Hold Fire in a building (or rubble) near a capture point with this
  // chance (and now and then a Light or Medium Mech, crouched in forest or rubble: `mechAmbush`), at most
  // `maxAmbush` at a time. They open fire when an enemy comes within `ambushTrigger`.
  ambushChance: 0.45, mechAmbush: 0.12, maxAmbush: 3, ambushTrigger: 14,
  // Pressure: a wave also goes out every `attackEvery` seconds once `minShare` of a full wave (at least `minWave`) is
  // waiting, or when it can't build more (Battle Value or power) and `cappedShare` of its free army is waiting.
  attackEvery: 45, minWave: 4, minShare: 0.6, cappedShare: 0.75,
  // Formations: units waiting for a wave gather at a rally point `rallyDist` from the HQ, to one side of it (within `rallyRadius`).
  // A wave of `split[0]`+ units attacks in two groups, `split[1]`+ in three: one head-on from a staging point
  // `stageDist` short of the target, the others from the flanks (`flankDist` to each side). Each group forms up at its
  // staging point (`formShare` of it within `stageRadius`, or after `stageWait` s), the groups wait for each other
  // (at most `syncWait` s after the first is ready), then all attack together, each marching at its slowest unit's
  // pace. A wave is over when its units have stopped at the target, or after `waveGiveUp` s.
  rallyDist: 28, rallyRadius: 12,
  split: [7, 12], stageDist: 30, flankDist: 34, stageRadius: 14, formShare: 0.85, stageWait: 60, syncWait: 30, waveGiveUp: 150,
  keepUp: 5,                 // marching: units more than this ahead of the group's rear keep to its slowest unit's pace, twice this slow to half
  // Expansion: capture points nobody holds each get `expanders` units (fast ones first; `expandersHeld` for one the
  // player holds: 0, those are taken by waves), at most `expandMax` at a time; given up on after `expandGiveUp` s.
  // Until it has a claim on every neutral point, its first mechs are Light Mechs.
  claimFirst: 2,       // units made (Light Mechs, to claim capture points) before it saves for its Barracks
  expanders: 1, expandersHeld: 0, expandMax: 5, expandGiveUp: 90,
  // Repairs: Engineers mend any of its units, turrets or buildings below `repairAt` of their health within
  // `repairRadius` of the HQ. (Under Cautious and Defensive ranked units pull back early: TACTICS retreatRanked.)
  repairAt: 0.8, repairRadius: 45,
  // Rank: an enemy below `finishHp` of its health in reach of its units is finished off by the one nearest its next
  // rank (only units that can still rank up get kills).
  finishHp: 0.35,
};

// Artillery smoke shells (combat/smoke.js): fired by hand (the Smoke button), once every `cooldown` seconds per gun.
// The cloud: `radius` wide, `height` tall, grows over `grow` s, lasts lifeMin..lifeMax s; it stops blocking sight
// `thin` s before it is gone.
export const SMOKE = { cooldown: 60, radius: 8, height: 7, grow: 3, lifeMin: 20, lifeMax: 40, thin: 3 };

// Fog of war (game/vision.js). sight (per unit type above): how far a unit sees, given a clear line of sight.
export const VISION = {
  cell: 2,                   // ground grid cell size (world units): 128 x 128 over the map
  update: 0.25,              // seconds between ground-grid updates
  targetHeight: 1.6,         // a cell counts as seen if something this tall standing there would be in view
  defaultSight: 36,
  explored: 0.45,            // brightness of ground seen before but not now
  hidden: 0.07,              // ... of ground never seen
};
