// Campaign Mode (v127, game/campaign.js): the planet's regions and routes, which regions can be attacked, the
// veterans as unit types (price by rank, built at their unit's building, once a battle, coming out at their rank
// with their name), and what a won or lost battle does to the regions and the roster.
// Run: node tests/campaign-unit.mjs
import { Heightfield } from '../src/terrain/heightfield.js';
import { Surface } from '../src/terrain/surface.js';
import { Water } from '../src/terrain/water.js';
import { Forest } from '../src/world/forest.js';
import { Buildings } from '../src/world/buildings.js';
import { NavGrid } from '../src/nav/navgrid.js';
import { Movers } from '../src/units/movers.js';
import { Units } from '../src/units/units.js';
import { Damage } from '../src/combat/damage.js';
import { Match } from '../src/game/match.js';
import { TERRAIN, MAP_SIZE, UNIT_TYPES, PRODUCER, CAMPAIGN, TILESETS, MAP_SIZES } from '../src/config.js';
import { newCampaign, attackable, campaignDifficulty, untilHarder, registerVets, vetKey, vetCost, rankOf, entryOf, keepable, afterBattle, worldKey, WORLD_PREFIX, PLANETS, pickArt, planetArt } from '../src/game/campaign.js';
import { checker } from './harness.mjs';
import { existsSync } from 'node:fs';

const { check, done } = checker();

// ---------- the planet ----------
for (const seed of [1, 42, 977, 123456]) {
  const c = newCampaign(seed, ['galex', 'insectoid']);
  check(c.regions.length === CAMPAIGN.regions, `seed ${seed}: ${CAMPAIGN.regions} regions`, c.regions.length);
  // Every region can be reached from home along the routes.
  const seen = new Set([c.home]), todo = [c.home];
  while (todo.length) for (const j of c.regions[todo.pop()].links) if (!seen.has(j)) { seen.add(j); todo.push(j); }
  check(seen.size === c.regions.length, `seed ${seed}: every region joined to home`, seen.size);
  check(c.regions.every(r => r.links.every(j => c.regions[j].links.includes(r.id))), `seed ${seed}: routes go both ways`);
  check(c.regions.filter(r => r.owner === 0).length === 1 && c.regions[c.home].owner === 0, `seed ${seed}: the player holds just home`);
  check(c.regions.every(r => (r.size in MAP_SIZES || r.size === 'long') && TILESETS[r.tileset] && r.seed > 0), `seed ${seed}: each region has a size, tile set and seed`);
  const min = Math.min(...c.regions.flatMap(a => c.regions.filter(b => b !== a).map(b => Math.hypot(a.x - b.x, a.y - b.y))));
  check(min > 0.3 && c.regions.every(r => Math.hypot(r.x, r.y) < 0.9), `seed ${seed}: regions spread over the disc`, min.toFixed(2));
  check(JSON.stringify(newCampaign(seed, ['galex', 'insectoid'])) === JSON.stringify(c), `seed ${seed}: the same planet from the same seed`);
  const can = attackable(c);
  check(can.length >= 1 && can.every(id => c.regions[c.home].links.includes(id)), `seed ${seed}: the regions next to home can be attacked`, can);
}

// ---------- Enemy Difficulty: Normal, harder every 2 regions taken (v128) ----------
{
  const c = newCampaign(9), seen = [];
  const others = c.regions.filter(r => r.id !== c.home);
  for (let n = 0; n <= others.length; n++) {
    others.forEach((r, k) => { r.owner = k < n ? 0 : 1; });
    seen.push(`${campaignDifficulty(c)}/${untilHarder(c)}`);
  }
  check(seen.join() === 'normal/2,normal/1,advanced/2,advanced/1,expert/null,expert/null,expert/null,expert/null', 'difficulty by regions taken', seen.join());
  others.forEach(r => { r.owner = 1; });
  afterBattle(c, others[0].id, false, {}); afterBattle(c, others[0].id, false, {}); afterBattle(c, others[0].id, false, {});
  check(campaignDifficulty(c) === 'normal', 'lost battles leave it as it was');
}

// ---------- veterans as unit types ----------
const v1 = { id: 1, base: 'scout', loadout: [...UNIT_TYPES.scout.loadout], armour: 0, kills: 13, name: 'Ada Brennan', portrait: 7 };
const v2 = { id: 2, base: 'infantry', loadout: [...UNIT_TYPES.infantry.loadout], armour: 0, kills: 0, name: 'Tom Okafor', portrait: 12 };
const v3 = { id: 3, base: 'minf', loadout: [...UNIT_TYPES.minf.loadout], armour: 0, kills: 5, name: 'Ivo Marsh', portrait: 30 };
const keys = registerVets([v1, v2, v3]);
check(keys.join() === 'scout:V1:0,infantry:V2:0,minf:V3:0', 'vet keys', keys);
const T1 = UNIT_TYPES[keys[0]];
check(rankOf(13) === 2 && T1.cost === Math.round(UNIT_TYPES.scout.cost * 1.5), 'rank 2 veteran costs +50%', T1.cost);
check(UNIT_TYPES[keys[1]].cost === UNIT_TYPES.infantry.cost, 'a recruit veteran costs the same', UNIT_TYPES[keys[1]].cost);
check(PRODUCER[keys[0]] === 'mechlab' && PRODUCER[keys[1]] === 'barracks', 'veterans are built where their units are');
check(T1.variant === null && T1.name.includes('Ada Brennan') && T1.short.includes('Brennan'), 'named after the soldier, no marks for a stock loadout', T1.short);
registerVets([v1]);
check(!UNIT_TYPES['infantry:V2:0'] && UNIT_TYPES['scout:V1:0'], 'registering again forgets the old ones');
registerVets([v1, v2, v3]);

function world() {
  const hf = new Heightfield({ size: MAP_SIZE, cells: TERRAIN.cells, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  hf.generate(() => 0);
  const surface = new Surface(hf);
  const w = { hf, surface, water: new Water(hf, surface), forest: new Forest([], MAP_SIZE, 1), buildings: new Buildings([], hf) };
  w.nav = new NavGrid(w);
  hf.onChange((a, b, c, d) => w.nav.markSamples(a, b, c, d));
  w.movers = new Movers(w.nav);
  w.damage = new Damage(w);
  w.units = new Units(w, w.movers, w.damage, 7);
  w.match = new Match(w.units, { playerHQ: { x: 0, z: 110 }, enemyHQ: { x: 0, z: -110 }, capturePoints: [] }, {});
  w.nav.flush();
  w.run = secs => { for (let t = 0; t < secs; t += 1 / 30) { w.nav.update(); w.movers.step(1 / 30); w.units.step(1 / 30); w.match.step(1 / 30); } };
  return w;
}
{
  const w = world(), m = w.match;
  m.teams[0].credits = 2000;
  check(m.enqueue(0, keys[0]) === 'nolab', 'needs a Mech Lab like any Light Mech');
  w.units.addStructure('mechlab', 0, 30, 80);
  w.units.addStructure('barracks', 0, -30, 80);
  check(m.canMake(0, keys[2]) && !m.locked(0, keys[2]), 'a Mobile Infantry veteran needs no research');
  check(!m.canMake(0, 'minf'), '(new Mobile Infantry still do)');
  check(m.enqueue(0, keys[0]) === true, 'veteran queued');
  check(m.vetOut(0, keys[0]) && m.enqueue(0, keys[0]) === 'fielded', 'only once while queued');
  check(m.dequeue(0, keys[0]) && !m.vetOut(0, keys[0]), 'taken off the queue: on offer again');
  const before = m.teams[0].credits;
  m.enqueue(0, keys[0]);
  check(Math.abs(before - m.teams[0].credits - T1.cost) < 1e-6, 'paid the veteran price', before - m.teams[0].credits);
  w.run(UNIT_TYPES.scout.build + 1);
  const u = w.units.list.find(x => x.vet === 1);
  check(u && u.type === 'scout' && u.rank === 2 && u.kills === 13 && u.name === 'Ada Brennan' && u.portrait === 7, 'comes out at its rank with its name', u && [u.type, u.rank, u.kills, u.name]);
  check(u && u.maxHp === UNIT_TYPES.scout.hp + 20 && u.hp === u.maxHp, 'its rank strength', u?.maxHp);
  check(m.vetOut(0, keys[0]) && m.enqueue(0, keys[0]) === 'fielded', 'fielded: not offered again');
  u.hp = 0; w.units.kill?.(u); u.alive = false;
  check(m.enqueue(0, keys[0]) === 'fielded', 'killed: still not offered again this battle');
  // Infantry veteran.
  m.enqueue(0, keys[1]);
  w.run(UNIT_TYPES.infantry.build + 1);
  const sq = w.units.list.find(x => x.vet === 2);
  check(sq && sq.t.infantry && sq.name === 'Tom Okafor' && sq.rank === 0, 'an Infantry veteran squad', sq?.name);
  // A new unit that came through, as a roster entry.
  const nu = w.units.spawn('assault', 0, 10, 60);
  w.units.setKills(nu, 6, false);
  const e = entryOf(nu);
  check(e.id === null && e.base === 'assault' && e.kills === 6 && e.loadout.join() === UNIT_TYPES.assault.loadout.join() && e.name === nu.name, 'a new unit as a roster entry', e);
  check(entryOf(sq).id === 2, "a veteran's entry keeps its id");
  check(keepable(nu) && keepable(sq) && !keepable(w.units.spawn('builder', 0, 0, 60)) && !keepable(u), 'Engineers and the dead are not kept');
}

// ---------- after a battle ----------
{
  const c = newCampaign(5, ['human', 'human']);
  c.roster = [v1, v2, v3].map(v => ({ ...v })); c.nextVet = 4;
  const target = attackable(c)[0];
  // Lost: v1 killed, v2 came through with 3 kills, v3 sat it out.
  afterBattle(c, target, false, { out: [1, 2], alive: [{ ...v2, kills: 3 }] });
  check(c.regions[target].owner === 1 && c.losses === 1, 'a loss takes nothing');
  check(c.roster.map(v => v.id).join() === '2,3' && c.roster[0].kills === 3, 'the dead veteran is gone, the survivor keeps its kills', c.roster);
  // Won: v2 fought and is kept, plus two new units; v3 sat it out and stays.
  afterBattle(c, target, true, { out: [2], alive: [{ ...v2, kills: 4 }], kept: [{ ...v2, kills: 4 }, { id: null, base: 'assault', loadout: [], kills: 6, name: 'A B', portrait: 1 }, { id: null, base: 'medium', loadout: [], kills: 0, name: 'C D', portrait: 2 }] });
  check(c.regions[target].owner === 0 && c.wins === 1, 'a win takes the region');
  check(c.roster.map(v => v.id).join() === '3,2,4,5' && c.nextVet === 6, 'kept units join the roster with new ids', c.roster.map(v => v.id));
  check(attackable(c).every(id => c.regions[id].owner === 1), 'attackable: only the enemy\'s');
  // The roster limit.
  const many = Array.from({ length: 20 }, (_, k) => ({ id: null, base: 'scout', loadout: [], kills: k, name: `N ${k}`, portrait: k }));
  afterBattle(c, attackable(c)[0], true, { kept: many });
  check(c.roster.length === CAMPAIGN.keep, `no more than ${CAMPAIGN.keep} on the roster`, c.roster.length);
  // Take everything: the campaign is won.
  for (const r of c.regions) afterBattle(c, r.id, true, {});
  check(c.won, 'every region taken: campaign won');
}
// A retreat (v129): v1 got away (kept, with new kills), v2 left behind, v3 sat it out; one new unit got away too.
{
  const c = newCampaign(6, ['human', 'human']);
  c.roster = [v1, v2, v3].map(v => ({ ...v })); c.nextVet = 4;
  const target = attackable(c)[0];
  afterBattle(c, target, false, { retreat: true, out: [1, 2], alive: [{ ...v1, kills: 9 }], kept: [{ ...v1, kills: 9 }, { id: null, base: 'scout', loadout: [], kills: 1, name: 'E F', portrait: 5 }] });
  check(c.regions[target].owner === 1 && c.losses === 1 && c.wins === 0 && c.retreats === 1, 'a retreat: the region stays the enemy\'s, a loss');
  check(c.roster.map(v => v.id).join() === '3,1,4' && c.roster.find(v => v.id === 1).kills === 9, 'a retreat: those aboard kept (new kills, new ids), the one left behind gone', c.roster.map(v => v.id));
}
// The whole roster picked at the debrief (v132): v1 fought and came through, v2 killed, v3 sat it out.
{
  const c = newCampaign(7, ['human', 'human']);
  c.roster = [v1, v2, v3].map(v => ({ ...v })); c.nextVet = 4;
  const target = attackable(c)[0];
  // Won: dismiss v3 (who didn't fight), keep v1 (new kills) and one new unit; v2 (killed) can't be picked.
  afterBattle(c, target, true, { out: [1, 2], alive: [{ ...v1, kills: 11 }], pick: [{ ...v1, kills: 11 }, { ...v2 }, { id: null, base: 'scout', loadout: [], kills: 2, name: 'G H', portrait: 6 }] });
  check(c.roster.map(v => v.id).join() === '1,4' && c.roster[0].kills === 11, 'pick: a veteran who sat it out can be dismissed; the dead can\'t be kept', c.roster.map(v => v.id));
  // Lost: keep v4 (sat out) only; new units can't be kept after a loss; v1 (survived) dismissed.
  c.roster.push({ ...v3 });
  afterBattle(c, attackable(c)[0], false, { out: [1], alive: [{ ...c.roster[0], kills: 12 }], pick: [{ ...c.roster[1] }, { id: null, base: 'scout', loadout: [], kills: 0, name: 'I J', portrait: 7 }] });
  check(c.roster.map(v => v.id).join() === '4' && c.losses === 1, 'pick after a loss: the chosen veterans only, no new units', c.roster.map(v => v.id));
  // The limit holds.
  afterBattle(c, attackable(c)[0], true, { pick: Array.from({ length: 20 }, (_, k) => ({ id: null, base: 'scout', loadout: [], kills: k, name: `N ${k}`, portrait: k })) });
  check(c.roster.length === CAMPAIGN.keep, 'pick: no more than the roster limit', c.roster.length);
}
// Battlefields are kept per campaign and region.
// (v135) Planet pictures: every image and quarter can come up; a new campaign keeps one.
{
  const seen = new Set();
  for (let i = 0; i < 4000; i++) { const a = pickArt(i / 4000); seen.add(`${a.img}:${a.quarter}`); }
  check(seen.size === PLANETS.length * 4 && pickArt(0.999999).img === PLANETS.length - 1, `pickArt: all ${PLANETS.length * 4} looks`, seen.size);
  const c = newCampaign(99, ['human', 'human']);
  check(c.art && PLANETS[c.art.img] && c.art.quarter >= 0 && c.art.quarter < 4, 'a new campaign has a planet picture', c.art);
  const old = { ...c }; delete old.art;
  check(planetArt(old) === old.art && PLANETS[old.art.img], 'an older campaign gets one');
  for (const P of PLANETS) check(existsSync(new URL('../' + P.url, import.meta.url)), `${P.url} is there`);
}
check(worldKey(77, 3) === 'campaign-world:77:3' && worldKey(77, 3).startsWith(WORLD_PREFIX), 'worldKey');
done();
