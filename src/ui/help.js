// "How combat works": a reference page (Pause menu). It is written from the live numbers in config.js each time it
// opens, so it stays right when stats change (Dev -> Stats changes included).
import { UNIT_TYPES, UNIT_KEYS, INSECT_KEYS, GALEX_KEYS, PFL_KEYS, INSECT_TACTICS, INSECT_MIXED, TURRET_TYPE, HQ_TYPE, FOB_TYPE, RESEARCH, RESEARCH_KEYS, JUMP, COMBAT, BUILD, INFANTRY, SMOKE, AI, RANK, WEAPONS, WEAPON_KEYS, SENSORS, TACTICS, MIXED, DIFFICULTY, FACTIONS, PFL_HQ } from '../config.js';
import { DECK } from '../world/bridging.js';
import { loadoutNames, loadoutSize, loadoutStats } from '../units/weapons.js';

import { MOVE } from '../units/movers.js';

const MOVE_SPEEDS = MOVE.speeds;
const pct = v => `${Math.round(v * 100)}%`;
const num = v => (Math.round(v * 100) / 100).toString();

export function helpHTML() {
  const C = COMBAT, acc = [...new Set([...UNIT_KEYS.map(k => UNIT_TYPES[k]), TURRET_TYPE, HQ_TYPE].filter(t => !t.unarmed).map(t => t.accuracy))];
  const heavy = UNIT_TYPES.assault, light = UNIT_TYPES.scout;
  const rows = [...UNIT_KEYS, ...GALEX_KEYS, ...PFL_KEYS].map(k => UNIT_TYPES[k]).concat([TURRET_TYPE, HQ_TYPE])
    .map(t => `<tr><td>${t.name}</td><td>${t.sight}</td><td>${t.detect ?? 100}%</td></tr>`).join('');
  const lightTrench = Math.max(C.minDetect, light.detect / 100 * C.trenchDetect);
  const inf = UNIT_TYPES.infantry, rifle = WEAPONS[inf.loadout[0]] || WEAPONS.rifle, art = loadoutStats(UNIT_TYPES.artillery);
  const wrows = WEAPON_KEYS.map(k => WEAPONS[k]).map(w => `<tr><td>${w.name}</td><td>${w.size}</td><td>${w.dmg}${w.salvo ? ` (${w.salvo} missiles)` : ''}</td><td>${w.rof}</td><td>${num(w.dmg / w.rof)}</td><td>${w.range}</td><td>${w.minRange || '–'}</td><td>${w.splash || '–'}</td><td>${w.indirect ? 'yes' : ''}</td></tr>`).join('');
  const lrows = [...UNIT_KEYS, ...GALEX_KEYS, ...PFL_KEYS].map(k => UNIT_TYPES[k]).concat([TURRET_TYPE]).filter(t => !t.unarmed)
    .map(t => `<tr><td>${t.name}</td><td>${t.weaponRating}${t.infantry ? ' soldiers' : ''}</td><td>${loadoutNames(t.loadout)} (${loadoutSize(t.loadout)})</td><td>${num(loadoutStats(t).dps)}</td></tr>`).join('');
  // The Insectoids (v109): their units, and their leg strikes.
  const irows = INSECT_KEYS.map(k => UNIT_TYPES[k]).map(t => {
    const ws = t.loadout.map(id => WEAPONS[id]), melee = ws.find(w => w.melee);
    return `<tr><td>${t.name}</td><td>${t.bv}</td><td>${t.hp}</td><td>${num(MOVE_SPEEDS[t.cls] * (t.speed || 1))}</td><td>${t.sight}</td><td>${melee ? `legs, ${num(melee.dmg / melee.rof)} damage a second` : loadoutNames(t.loadout)}</td></tr>`;
  }).join('');
  return `
  <h2>How combat works</h2>
  <p class="sub">The numbers here are the game's current settings.</p>

  <h3>Weapons and loadouts</h3>
  <p>Every unit has a <b>weapon rating</b> and carries weapons whose sizes add up to no more than it. An Infantry squad's rating is its soldiers: a weapon of size n needs n of them, the rest go unarmed; soldiers fall smallest weapons first, and a weapon with fewer soldiers left than its size can't fire. Each weapon fires on its own, with its own range: a unit fires the weapons that can reach its target, and not the others. Arcing weapons fire over cover at anything your side has spotted; the rest need their own clear line.</p>
  <table class="grid"><tr><th></th><th>Size</th><th>Damage</th><th>Every (s)</th><th>DPS</th><th>Range</th><th>Min</th><th>Splash</th><th>Arcing</th></tr>${wrows}</table>
  <table class="grid"><tr><th></th><th>Rating</th><th>Loadout (size)</th><th>DPS</th></tr>${lrows}</table>

  <h3>Status icons</h3>
  <p class="icons"><span class="ic g">D</span> Defend &nbsp; <span class="ic g">C</span><span class="ic y">C</span> in cover &nbsp; <span class="ic g">H</span><span class="ic y">H</span> high ground</p>
  <p>Shown above a unit's health bar. <b>Green</b> is good, <b>yellow</b> moderate. C is green in a trench or deep forest (cover ${num(C.goodCover)} or more), yellow on rubble, by a wall or in thin forest. H is yellow ${C.someHigh}+ units higher than the enemy it's fighting, green ${C.goodHigh}+.</p>

  <h3>Rank</h3>
  <p>A unit that does more than ${Math.round(RANK.share * 100)}% of the damage to an enemy unit that is destroyed gets the kill. At <b>${RANK.kills[0]}</b>, <b>${RANK.kills[1]}</b> and <b>${RANK.kills[2]}</b> kills it gains a rank (one, two, three gold chevrons left of its health bar: Private First Class, Corporal, Sergeant). Each rank adds: damage +${Math.round(RANK.dmg * 100)}% and range +${Math.round(RANK.range * 100)}% (both rounded up), minimum range &minus;${RANK.minRange}, sight +${RANK.sight}, strength +${RANK.hp}, accuracy +${RANK.accuracy}, and Artillery deploy ${RANK.deploy} s faster. A Sergeant (rank ${RANK.kills.length}) no longer takes kills: its damage still counts against the enemy, but the kill goes to whichever other unit did more than ${Math.round(RANK.share * 100)}% of the rest, so the others can rank up too.</p>
  <h3>Being hit by direct fire</h3>
  <p>Infantry, Light, Medium and Heavy Mechs, turrets and the HQ fire direct shots that hit or miss:</p>
  <p class="formula">hit chance = accuracy &times; (1 &minus; cover) + high ground, then &times; ${num(C.defendHit)} if the target is in Defend</p>
  <ul>
    <li><b>Accuracy:</b> ${acc.join(' / ')} (all units).</li>
    <li><b>Cover</b> (only the best counts): trench ${num(C.trenchCover)} (Infantry get this too in cratered, torn-up ground and on rubble), deep forest up to ${num(C.forestCover)}, rubble ${num(C.rubbleCover)}, next to a standing wall or building ${num(C.rubbleCover)}.</li>
    <li><b>High ground:</b> +${num(C.highGround)} for every 4 units above the target, up to +${num(2 * C.highGround)}; shooting uphill up to &minus;${num(C.highGround)}.</li>
    <li>Never below 3% or above 98%.</li>
  </ul>
  <p class="eg">A Heavy Mech firing at a mech in a trench: ${pct(heavy.accuracy * (1 - C.trenchCover))}. In Defend too: ${pct(heavy.accuracy * (1 - C.trenchCover) * C.defendHit)}.</p>

  <h3>Splash</h3>
  <p>Heavy Mech missiles, Artillery shells and cannon rounds also hurt everything near where they burst. Splash is &times; ${num(C.defendSplash)} in Defend, &times; ${num(C.trenchSplash)} in a trench or Fighting Position (&times; ${num(C.defendSplash * C.trenchSplash)} both), and for Infantry &times; ${num(C.foxholeSplash)} in a foxhole and &times; ${num(C.zigzagSplash)} in a zig-zag trench. Forest, rubble and walls don't lessen it. Cover doesn't stop arcing fire (Heavy Mech, Artillery): it lands where the target was, a little scattered, so moving dodges it.</p>

  <h3>Defend</h3>
  <p>Selected mechs crouch and hold their ground, still firing but not chasing. Hit &times; ${num(C.defendHit)}, splash &times; ${num(C.defendSplash)}; stacks with a trench. Any move or attack order stands them up.</p>

  <h3>Making units</h3>
  <p>Your HQ only makes <b>Engineers</b>. A Engineer can put up a <b>Mech Lab</b> (⚡${BUILD.mechlab.cost}; it makes mechs and Artillery) and <b>Barracks</b> (⚡${BUILD.barracks.cost}; they train Infantry), each within ${BUILD.nearHQ} of your HQ (a yellow ring shows how far). A turret on one of the two yellow pads by your HQ costs power but no Battle Value. Until you have one, those buttons are locked. Each building makes its units one at a time; with two Mech Labs you make two mechs at once. If one is destroyed, what was waiting in its queue is refunded.</p>
  <p>An Engineer can also put up a <b>Forward Operating Base</b> (FOB, ⚡${BUILD.fob.cost}, no Battle Value) <b>anywhere</b> on the map, one at a time. Once it is finished, your Infantry resupply at it as at the HQ (they go to whichever is nearer), and a turret on its octagon pad costs no Battle Value, like the HQ's pads. To move it, an Engineer can <b>Demolish</b> it (half its cost back; the turret on its pad goes with it) and build it again elsewhere.</p>
  <p><b>Mobile Infantry</b> (Barracks, ⚡${UNIT_TYPES.minf.cost}, ${UNIT_TYPES.minf.bv} Battle Value): research <b>${RESEARCH.mobileinf.name}</b> at a Research Lab first (⚡${RESEARCH.mobileinf.cost}, ${RESEARCH.mobileinf.time} s). Infantry with jump packs: the same strength, sight and squad (the Squad Size research makes them 6 too) and their own variants in the Barracks. Select them, tap <b>Jump</b>, then where to land, at most ${JUMP.range} away: they fly there in an arc, over rivers, cliffs and walls, and can't shoot in the air. Then the packs recharge for ${JUMP.cooldown} s.</p>
  <p><b>Bridging Tank</b> (Mech Lab, ⚡${UNIT_TYPES.bridger.cost}, ${UNIT_TYPES.bridger.bv} Battle Value; the Artillery's chassis, unarmed): select it, tap <b>Lay Bridge</b>, then a river or canyon at most ${DECK.maxGap} across. It drives to the near bank, turns to face across and lays its bridge in ${UNIT_TYPES.bridger.layTime} s. Then any unit, yours or the enemy's, can cross on it both ways, and the tank can never move again. If it is destroyed its bridge goes with it. (Bridges can't be repaired.) The Insectoids have none.</p>
  <p><b>Enemy Difficulty</b> (Pause menu, change it any time): on Normal the enemy has the same income and Battle Value as you. On Advanced it gets +1 power a second and +1 Battle Value for its HQ and for each capture point it holds; on Expert +2 of each.</p>
  <p>On Advanced and Expert the enemy's units also shoot straighter: accuracy ${DIFFICULTY.advanced.accuracy} on Advanced and ${DIFFICULTY.expert.accuracy} on Expert (instead of ${UNIT_TYPES.scout.accuracy}), still +${RANK.accuracy} for each rank.</p>
  <p><b>Factions</b> (chosen for you and for the enemy on the New Game screen; either side can be any of them): the <b>United Empire</b> (UE): mechs, Infantry, Mobile Infantry, Artillery, Bridging Tanks and turrets, built by Engineers from Mech Labs, Barracks and a Research Lab. The <b>Galactic Executive</b> (GalEx): vehicles in place of the mechs (no Light Mechs): the <b>Mobile Mortar</b> (a wheeled truck: the Medium Mech's numbers but strength ${UNIT_TYPES.gmortar.hp} and slower, with one fixed weapon, the infantry ${loadoutNames(UNIT_TYPES.gmortar.loadout)}, firing in a high arc over cover), the <b>Battle Tank</b> (in place of the Medium and Heavy Mechs: the Heavy Mech's numbers, ${loadoutNames(UNIT_TYPES.gtank.loadout)} on its turret) and the <b>Land Fortress</b> (in place of the Assault Mech: its numbers, ${loadoutNames(UNIT_TYPES.gfortress.loadout)} in the turret and a third weapon on the hull for variants); their turrets turn all the way round, so they fire on the move. Otherwise the UE's units and buildings for now. The <b>Insectoids</b>: only an HQ (their hive: it makes Engineers) and a <b>Science Academy</b> (their Mech Lab: it makes all their fighting units): no Infantry, no Barracks and no turrets. Their walkers never retreat, whatever the Enemy Tactics, and they close in until they are right next to their target, firing as they come. The Drone and the Buller fight with their legs: a strike lands at once when they are next to their target (with the usual hit chance). The <b>Insectoid Bomber</b> works like the Artillery (Travel to walk, Deploy to fire, it can't move while deployed, it needs spotters, it fires smoke), with strength ${UNIT_TYPES.ibomber.hp}: its Fire Arc throws a stream of fire in a high arc that hits as hard as a Howitzer shell, with the same splash, and leaves a fire burning where it lands.</p>
  <p><b>People's Freedom League</b> (PFL): rebel guerrillas with Infantry, in squads of ${UNIT_TYPES.infantry.squad + 1} from the start, ${FACTIONS.pfl.start.length} squads to begin with, and the <b>Technical</b>: a pickup truck with a gun on a pylon in the back and a second on the dashboard, two fighters in the front seats (BV ${UNIT_TYPES.technical.bv}, strength ${UNIT_TYPES.technical.hp}, fast, built in ${UNIT_TYPES.technical.build} s, ${loadoutNames(UNIT_TYPES.technical.loadout)} as stock; it takes infantry and vehicle weapons alike, two of them, rating ${UNIT_TYPES.technical.weaponRating}). No Engineers, buildings or turrets. Their HQ is one of the map's ordinary buildings (a house is put down if none stands near their HQ spot): only they see the flag on it; the enemy has to find it. Tap it to make squads there and design them (Lab). To move it, put a squad in another building, select the squad and tap <b>Transfer HQ</b>: ${PFL_HQ.transfer} s, the squad staying inside (it is called off if they leave). Their squads resupply at or inside the HQ. If the HQ building is reduced to rubble, the PFL lose.</p>
  <p><b>Insectoid strategies</b> (Enemy Tactics doesn't apply to them): every ${INSECT_MIXED.every[0] / 60} to ${INSECT_MIXED.every[1] / 60} minutes they change to another of three. <b>${INSECT_TACTICS.rush.name}</b>: packs of ${INSECT_TACTICS.rush.drones.join('-')} Drones with a few Bullers gather at a jump-off point near your forces, just out of range of every one of your weapons, then charge. <b>${INSECT_TACTICS.bombard.name}</b>: ${INSECT_TACTICS.bombard.assaults.join('-')} Insectoid Assaults (fewer while their Battle Value is short) with Bullers; the Assaults stop at the range of their shortest gun and come no closer, the Bullers go right in, and a Bomber or two may come along to shell you from far back. <b>${INSECT_TACTICS.divert.name}</b>: every kind of unit; the slower ones attack your front line (your capture point nearest them) while the faster ones sneak round, out of your units' sight where they can, and hit your base.</p>
  <table class="grid"><tr><th></th><th>BV</th><th>Strength</th><th>Speed</th><th>Sight</th><th>Weapons</th></tr>${irows}</table>
  <p><b>Enemy Tactics</b> (with the HQ choice at New Game, and in the Pause menu, change it any time):</p>
  <ul>
    <li><b>Aggressive</b>: the enemy never retreats. It attacks in groups of at least ${TACTICS.aggressive.minWave}, and about one wave in ${Math.round(1 / TACTICS.aggressive.push)} is a massive push of ${TACTICS.aggressive.pushSize[0]}–${TACTICS.aggressive.pushSize[1]}.</li>
    <li><b>Cautious</b>: waves as Aggressive, but a unit pulls back for repairs (Infantry: resupply) once its health bar is red (below ${pct(TACTICS.cautious.retreat)}), a ranked one below ${pct(TACTICS.cautious.retreatRanked)}, and nearly dead enemies are left to the unit closest to its next rank.</li>
    <li>Under <b>Aggressive</b> and <b>Cautious</b> a wave keeps together: often all of one type, else everyone waiting. It first gathers at the enemy's own capture point nearest the target, waits there for its units (at most ${TACTICS.cautious.assembleWait} s; a unit that hasn't arrived stays behind for the next wave), then marches on as one group at its slowest unit's pace, so they all arrive together.</li>
    <li><b>Defensive</b>: it takes as many capture points as it can (${TACTICS.defensive.expanders} units to each) and fortifies each one it holds on the side facing you: ${TACTICS.defensive.fort.turrets} turret, a trench, ${TACTICS.defensive.fort.foxholes} foxholes with Infantry in them, and Artillery deployed behind. Its waves (${TACTICS.defensive.firstWave}+) go only for capture points. Retreats as Cautious.</li>
    <li><b>Rush</b>: every unit is sent at you as soon as it is free, in ones and twos, at your capture points, then your base. No retreat, no defences beyond the HQ's pad turrets.</li>
    <li><b>Mixed</b>: a different one of the four every ${MIXED.every[0] / 60}–${MIXED.every[1] / 60} minutes.</li>
  </ul>
  <p>Once your Mech Lab and Barracks stand, an Engineer can put up a <b>Research Lab</b> (⚡${BUILD.reslab.cost}, ${BUILD.reslab.work} s, near your HQ). Tap it to research upgrades, one at a time: ${RESEARCH_KEYS.filter(k => k === 'squad6' || k.endsWith(':scout')).map(k => `<b>${RESEARCH[k].name.replace('Light Mech ', '')}</b> (⚡${RESEARCH[k].cost}, ${RESEARCH[k].time} s: ${RESEARCH[k].what})`).join(', ')}; the Weapon and Engine Upgrades are bought for each mech on its own. Weapon and Engine Upgrades apply to that mech's units at once (the extra weapon rating is for designing variants in the Mech Lab). New squads have the bigger squad; squads already in the field get it when they next resupply. Losing the lab takes nothing researched away, but you need a new one to research more.</p>
  <p><b>Repair</b> (Engineers): tap one of your mechs, turrets or the HQ to send the selected Engineers to mend it (${UNIT_TYPES.builder.repair} strength a second each; free).</p>

  <h3>Walls</h3>
  <p>A wall is five segments. Each shows its damage: below two thirds of its strength it is battered, below a third it is knocked down to half height, low enough to see and shoot over (but still in the way).</p>

  <h3>Trenches</h3>
  <p>Dug by Engineers, 10 units a section (⚡${BUILD.trench.cost}), about ${num(BUILD.trench.depth)} deep with a bank on the enemy's side. In a trench: cover ${num(C.trenchCover)}, splash &times; ${num(C.trenchSplash)}, detection &times; ${num(C.trenchDetect)}, and it stands lower behind the bank. Every mech can cross them.</p>
  <h3>Zig-zag Trenches</h3>
  <p>Dug by Engineers (and Infantry with Entrenching Tools) like a trench, 10 units a section (⚡${BUILD.ztrench.cost}): thinner (${num(2 * BUILD.ztrench.halfWidth)} across) and shallower (${num(BUILD.ztrench.depth)}), zig-zagging ${num(BUILD.ztrench.amp)} to each side of its line, so a blast reaches less of it. <b>Infantry only</b>: cover ${num(C.trenchCover)}, splash &times; ${num(C.zigzagSplash)}, detection &times; ${num(C.trenchDetect)}. Mechs and vehicles get nothing from one, but can cross it.</p>

  <h3>Walls</h3>
  <p>Walls block movement, sight and direct fire. Most enemy attacks go round them, but about ${Math.round(AI.breachChance * 100)}% of attack groups will, finding a wall in their way, shoot a hole in it wide enough for their biggest unit and go through (they give up after ${AI.breachGiveUp} s). Insectoids break walls with their legs.</p>
  <h3>Fighting Positions</h3>
  <p>Dug by Engineers (and Infantry with Entrenching Tools) with a tap, or a drag across it to turn it (⚡${BUILD.fpos.cost}): a square dugout, ${num(2 * BUILD.fpos.hw)} by ${num(2 * BUILD.fpos.hd)}, room for a tank, about ${num(BUILD.fpos.depth)} deep, with a ramp down at the back and an earth berm topped with sandbags along the front (the enemy's side). Anything in it gets a trench's cover: ${num(C.trenchCover)}, splash &times; ${num(C.trenchSplash)}, detection &times; ${num(C.trenchDetect)}. Every side can dig one.</p>
  <h3>Bunkers</h3>
  <p>Put up by Engineers with a tap, or a drag across it to turn it (⚡${BUILD.bunker.cost}, ${BUILD.bunker.work} s): a small concrete pillbox, ${num(2 * BUILD.bunker.hw)} across. Up to ${INFANTRY.capacity.bunker} squads go in and fire from it, and can't be hurt until it is broken down; it blocks movement and sight like any building. Its Engineers can demolish it (half the cost back).</p>
  <h3>Foxholes</h3>
  <p>Dug by Engineers with a tap (⚡${BUILD.foxhole.cost}): a small round hole ringed with sandbags, for a squad. <b>Infantry only</b>: in a foxhole they get heavy cover ${num(C.foxholeCover)}, splash &times; ${num(C.foxholeSplash)} and detection &times; ${num(C.trenchDetect)}, and see further the more experienced they are: sight +${pct(C.foxholeSight)} per rank. Mechs get nothing from one. A squad that stops right beside a free foxhole steps into it and crouches in the bottom (a green marker shows it). Blasts knock the sandbags down (trenches have them too, along the front edge); the hole still gives its cover.</p>

  <h3>Equipment</h3>
  <p>Equipment goes in a loadout like a weapon and takes weapon rating, but never fires and needs no mount (an Infantry squad needs as many soldiers standing as its size to carry it). The letter shows right of the health bar.</p>
  <p>Your own designs (Mech Lab and Barracks) are named by their marks, which show right of the health bar: a mech's guns by calibre (<b>20</b>, <b>40</b>, <b>75</b>, <b>120</b>), <b>PL</b> Pulse Laser, <b>RG</b> Rail Gun, then any equipment; a squad's special weapons (<b>L</b>, <b>H</b>, <b>F</b>, <b>AT</b>, <b>M</b>, <b>E</b>, <b>S</b>). A weapon carried twice shows twice: <b>HH</b> is two Heavy Machine Guns, <b>2×AT</b> two AT Missiles, <b>2×20</b> two 20mm Autocannons. Two designs of a unit that would show the same marks can't both be saved.</p>
  <ul>
    <li><b>Entrenching Tools</b> (Infantry, rating ${WEAPONS.etool.size}, E): the squad can dig Trenches, Foxholes and Fighting Positions like an Engineer.</li>
    <li><b>Sensor Unit</b> (Infantry rating ${WEAPONS.sensor.size}, vehicles ${WEAPONS.vsensor.size}; S): sight &times; ${num(SENSORS.sight)}, on top of every other bonus. It also finds every enemy unit within the unit's normal (unranked, unmodified) sight, even without a line of sight: those show as red blips on the ground and the minimap, and can't be targeted.</li>
    <li><b>ECM</b> (vehicles, rating ${WEAPONS.ecm.size}): enemy Sensor Units do nothing against this unit (no bonus, no blip), and every enemy sees it only at ${pct(SENSORS.ecmSight)} of their sight.</li>
  </ul>
  <h3>Sight and line of sight</h3>
  <p>A unit sees enemies within its sight range, if nothing is in the way. Lines of sight run from its "eyes" (${pct(C.eyeHeight)} of its height): hills, walls and buildings block them, trees don't. Taller mechs see over more.</p>

  <h3>Smoke</h3>
  <p>Artillery can fire a smoke shell by hand (<b>Smoke</b>, then tap a spot; once every ${SMOKE.cooldown} s per gun). It leaves a cloud about ${2 * SMOKE.radius} wide and ${SMOKE.height} tall for ${SMOKE.lifeMin}&ndash;${SMOKE.lifeMax} s. Nothing can see through it, or out of it: no spotting, no direct fire, and the fog of war stays dark behind it. Shells and missiles still land: arcing fire at targets spotted before the smoke came down goes where they were.</p>

  <h3>Target Ground</h3>
  <p><b>Facing</b>: press and hold one of your units (about half a second), then drag: an arrow follows your finger. Let go and the unit (or all the selected units, if it is one of them) turns on the spot to face that way, and keeps facing it. Press and hold open ground with units selected, then drag: they go there and then turn to face the arrow. A unit with an enemy in its sights fights first; any other order forgets the facing.</p>
  <p><b>Target Ground</b>, then tap a spot: the selected units fire at that spot (moving into range first) until you give them another order. Use it to shell where you think the enemy is, knock down a building or wall, or dig up the ground.</p>

  <h3>Detection: how hard a unit is to spot</h3>
  <p>An enemy spots a unit only within <b>its own sight &times; the unit's detection</b>, with a clear line of sight. In a trench detection is &times; ${num(C.trenchDetect)}, never below ${pct(C.minDetect)} (or the unit's own, if lower). <b>Firing doubles it for ${C.fireReveal} s</b> (muzzle flash). Hold Fire keeps a unit hidden.</p>
  <table class="grid"><tr><th></th><th>Sight</th><th>Detection</th></tr>${rows}</table>
  <p class="eg">A Heavy Mech (sight ${heavy.sight}) spots a Light Mech (${light.detect}%) within ${num(heavy.sight * light.detect / 100)}; in a trench within ${num(heavy.sight * lightTrench)}; for ${C.fireReveal} s after it fires within ${num(heavy.sight * light.detect / 100 * 2)}.</p>

  <h3>Infantry</h3>
  <p>A squad of ${inf.squad} soldiers, ordered as one unit. Each soldier carries a share of the squad's weapons (stock: an ${rifle.name} each, ${rifle.dmg} damage a shot), so a squad does less as it loses men: one falls for every ${num(inf.hp / inf.squad)} damage (each 20% of its bar). Infantry can't be repaired: near their HQ or a finished FOB (within ${INFANTRY.resupplyRange} of it; the <b>Resupply</b> button sends them to the nearer one) they get a soldier back every ${INFANTRY.resupplyTime} s.</p>
  <p><b>Ambush</b> (button): the squad can't be spotted further away than ${C.ambushSpot}, even after firing, and holds its fire until it is shot at (or you order an attack). A green boxed A shows by its health bar.</p>
  <p><b>Cover:</b> in cratered, torn-up ground or on rubble Infantry get full cover (${num(C.trenchCover)}, as in a trench).</p>
  <p><b>In a building</b> (tap it with Infantry selected; a house or bunker holds ${INFANTRY.capacity.house}, a factory ${INFANTRY.capacity.factory} squads): they fire from the windows and can't be hurt: shots and blasts hit the building instead. Yours show as green outlines, enemies you can see as red. When the building is reduced to rubble they are out in the open again. A move order brings them out.</p>
  <p><b>Tall houses</b> (2 to 5 storeys) hold more squads (${INFANTRY.capacity.storey2} to ${INFANTRY.capacity.storey5}). With a squad inside selected, <b>▲ Up</b> and <b>▼ Down</b> move it between storeys: each storey up it sees ${pct(INFANTRY.storeySight)} further. From inside they look out of the windows, so their own house never blocks their sight (other buildings still do). Each wall panel is broken on its own; when every wall of one storey is gone, that storey and all those above it collapse, and any squad up there is killed.</p>

  <h3>Spotting for each other</h3>
  <p>When any of your units spots an enemy, your whole side knows where it is. A unit may fire at any spotted enemy in its range, even one it can't see itself; direct fire still needs its own clear line. Arcing fire (Heavy Mech, Artillery, Mortar) only needs the target spotted. The Artillery's range (${art.range}) is beyond its sight (${UNIT_TYPES.artillery.sight}): it needs spotters. Engineers are unarmed but spot too.</p>`;
}

export class HelpPage {
  constructor() { this.el = null; }
  open() {
    if (!this.el) {
      const el = this.el = document.createElement('div');
      el.id = 'helpScreen';
      el.className = 'screen';
      el.innerHTML = '<div class="box panel help-page"><div class="scroll" id="helpBody"></div><div class="actions"><div class="btn go" id="helpClose">Close</div></div></div>';
      document.body.appendChild(el);
      for (const t of ['pointerdown', 'pointerup', 'touchstart', 'wheel']) el.addEventListener(t, e => e.stopPropagation());
      el.querySelector('#helpClose').addEventListener('pointerup', () => this.close());
    }
    this.el.querySelector('#helpBody').innerHTML = helpHTML();
    this.el.style.display = 'flex';
  }
  close() { if (this.el) this.el.style.display = 'none'; }
  get isOpen() { return !!this.el && this.el.style.display === 'flex'; }
}
