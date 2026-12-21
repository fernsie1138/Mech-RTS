// Single entry point for all damage, to units and to the world (CLAUDE.md §4).
// Terrain (craters, wear, flooding), trees, buildings and units take damage here. Every change is
// reported to the nav grid (world.nav) so paths re-plan around new craters, rubble and fallen trees.
import { TERRAIN_DAMAGE, COMBAT, DECALS } from '../config.js';
import { BUILDING_DAMAGE, addRubble } from '../world/buildings.js';
import { FEATURE } from '../terrain/surface.js';
import { inFoxhole, inZigzag } from './los.js';
import { isBridge } from '../world/bridging.js';

// Is (x, z) in a trench dug by a Engineer?
function inTrench(world, x, z) {
  const { hf, surface } = world;
  return (surface.features[hf.index(Math.round(hf.gx(x)), Math.round(hf.gz(z)))] & FEATURE.TRENCH) !== 0;
}

export class Damage {
  constructor(world) {
    this.world = world;        // { hf, surface, effects, water?, forest?, buildings?, nav?, units? }
    this.log = [];             // recent impacts, for tests/debugging
  }

  // A scorch mark `size` across at (x, z): among trees (any, standing or felled: trees stay in the list) one with
  // charred branches in it.
  _scorch(x, z, size) {
    const d = this.world.decals;
    if (!d) return;
    if (this.world.forest?.near(x, z, Math.max(DECALS.forestMin, size * DECALS.forestNear)).length) d.forestScorch(x, z, size);
    else d.scorch(x, z, size);
  }

  // An explosion of weapon type `weapon` (a key of TERRAIN_DAMAGE) at (x, z), at height y (default: the ground).
  // A blast well above the ground (e.g. on a roof or bridge deck) doesn't crater the ground.
  // unitHit: { dmg, splash, team, exclude } damages enemy units (not `team`) within `splash` of the blast.
  explode(x, z, weapon, y = null, unitHit = null) {
    const p = TERRAIN_DAMAGE[weapon];
    if (!p) throw new Error(`unknown weapon terrain profile: ${weapon}`);
    const { hf, surface, effects } = this.world;
    if (!hf.inside(x, z)) return null;
    const y0 = hf.heightAt(x, z);
    const by = y ?? y0 + 0.3;
    const onGround = by - y0 < p.radius * 0.5;        // only bursts near the ground dig craters
    let result = { removed: 0, maxDelta: 0 };
    if (onGround && p.depth > 0) result = hf.crater(x, z, { radius: p.radius, depth: p.depth, rim: p.rim, erode: p.erode });
    // Ground pictures: a scorch mark, then a crater over it (or only the scorch for a burning weapon).
    if (onGround && p.depth >= DECALS.minDepth) {
      const [a, b] = DECALS.scorchScale;
      this._scorch(x, z, p.radius * (a + Math.random() * (b - a)));
      if (Math.random() < DECALS.craterChance) this.world.decals?.crater(x, z, p.radius);   // (half the time the scorch alone)
    } else if (onGround && p.scorch >= DECALS.scorchFrom) this._scorch(x, z, p.radius * DECALS.scorchBurn * (0.85 + Math.random() * 0.3));
    if (onGround) surface.wear(x, z, p.radius * p.wearRadius, p.wear, p.scorch);
    const { water, forest, buildings } = this.world;
    let flooded = 0, trees = 0, rubble = [];
    if (buildings && BUILDING_DAMAGE[weapon]) {
      rubble = buildings.blast(x, by, z, BUILDING_DAMAGE[weapon]);
      for (const r of rubble) {
        addRubble(hf, surface, r);
        effects?.dust(r.x, hf.heightAt(r.x, r.z), r.z, Math.min(3, r.r * 0.7));
        if (effects && Math.random() < 0.3) effects.burn(r.x, hf.heightAt(r.x, r.z) + 0.3, r.z, 0.7, 10 + Math.random() * 8);   // smouldering rubble
      }
      // Hit buildings catch fire for a while and shed pieces in their colours.
      if (effects && weapon !== 'mg' && weapon !== 'rifle' && buildings.lastHit.length) {
        const pieces = buildings.lastHit.map(i => [i, buildings.pieces[i]]);
        for (const [, p] of pieces.slice(0, 6)) effects.rubble(p.px, p.py, p.pz, p.color, weapon === 'shell' ? 3 : 2, 1);
        const standing = pieces.filter(([, p]) => p.alive && p.role !== 'deck' && p.role !== 'pillar');
        for (const [i, p] of standing.sort(() => Math.random() - 0.5).slice(0, weapon === 'shell' ? 2 : 1)) {
          effects.burn(p.px, p.py - p.sy * 0.2, p.pz, weapon === 'shell' ? 1.3 : 0.9, 14 + Math.random() * 10, () => buildings.pieces[i].alive);
        }
      }
    }
    if (buildings && onGround && p.depth > 0) buildings.clearChunks(x, z, p.radius * 1.1);
    // Sandbags along trenches and round foxholes in its reach are knocked down.
    if (onGround && p.depth > 0) this.world.construction?.knockBags(x, z, p.radius * 1.1);
    // Gas tanks destroyed by this blast go up a moment later: a big explosion that hurts everyone near it.
    if (buildings?.blown?.length) for (const i of buildings.blown.splice(0)) {
      const t = buildings.pieces[i], boom = () => {
        this.explode(t.px, t.pz, 'shell', t.py, { dmg: 160, splash: 8, team: -1 });
        effects?.burn(t.px, hf.heightAt(t.px, t.pz) + 0.5, t.pz, 2.2, 40, null, true);
      };
      if (effects?.delayed) effects.delayed.push({ t: 0.25 + Math.random() * 0.4, fn: boom }); else boom();
    }
    // Rubble heap pictures round damaged buildings, baked into the ground.
    if (buildings?.heaps?.length) for (const h of buildings.heaps.splice(0)) this.world.decals?.rubble(h.x, h.z, h.size);
    if (water && onGround && p.depth > 0) {
      const r = hf.rect(x, z, p.radius * 1.5 + 4 * hf.spacing);
      flooded = water.flood(r.i0, r.j0, r.i1, r.j1);
    }
    if (forest && onGround) trees = forest.blast(x, z, { fallR: p.treeFall, ignite: p.ignite });
    if (effects) effects.explosion(x, onGround ? hf.heightAt(x, z) : by, z, p.fxSize, (a, b) => hf.heightAt(a, b));
    this._embers(x, z, p);
    // Terrain and water changes reach the nav grid through their own change events; trees and buildings don't.
    if (this.world.nav && (trees || rubble.length || p.treeFall)) {
      const fall = buildings && rubble.length ? Math.max(...rubble.map(r => Math.hypot(r.x - x, r.z - z) + r.r)) : 0;
      this.world.nav.markDirty(x, z, Math.max(p.treeFall || 0, fall) + 2);
    }
    let unitsHit = 0;
    if (unitHit && this.world.units) {
      for (const u of [...this.world.units.list, ...this.world.units.structures]) {
        if (!u.alive || u.team === unitHit.team || u === unitHit.exclude || u.garrison != null) continue;   // (infantry in a building: the building takes it)
        if (isBridge(u) && unitHit.target !== u) continue;   // (a laid bridge: only a shot aimed at it, v117)
        const d = Math.hypot(u.x - x, u.z - z) - u.radius;
        if (d < unitHit.splash && Math.abs(u.y + u.height / 2 - by) < u.height + unitHit.splash) {
          // Braced (Defend) and dug in (trench): less hurt by the blast.
          let k = 1 - 0.6 * Math.max(0, d) / unitHit.splash;
          if (u.defend) k *= COMBAT.defendSplash;
          if (inTrench(this.world, u.x, u.z)) k *= COMBAT.trenchSplash;
          else if (u.t?.infantry && inFoxhole(this.world, u.x, u.z)) k *= COMBAT.foxholeSplash;
          else if (u.t?.infantry && inZigzag(this.world, u.x, u.z)) k *= COMBAT.zigzagSplash;      // (v141)
          this.hitUnit(u, unitHit.dmg * k, unitHit.by);
          unitsHit++;
        }
      }
    }
    const hit = { x, z, y: by, weapon, y0, y1: hf.heightAt(x, z), flooded, trees, pieces: rubble.length, unitsHit, ...result };
    this.log.push(hit);
    if (this.log.length > 50) this.log.shift();
    return hit;
  }

  // Embers from a blast land round it a moment later and char the ground grey where they fall (bigger blasts
  // throw more, further). Small arms (machine guns, rifles) throw none.
  _embers(x, z, p) {
    const n = p.fxSize < 0.5 ? 0 : Math.round(3 + p.fxSize * 4);
    if (!n) return;
    const { surface, effects, hf } = this.world;
    for (let k = 0; k < n; k++) {
      const a = Math.random() * Math.PI * 2, d = p.radius * (0.7 + Math.random() * 1.9), ex = x + Math.cos(a) * d, ez = z + Math.sin(a) * d;
      if (!hf.inside(ex, ez)) continue;
      const land = () => surface.charSpot(ex, ez, 0.7 + Math.random() * 0.6 * Math.min(2, p.fxSize), 0.8 + Math.random() * 0.4);
      if (effects?.delayed) effects.delayed.push({ t: 0.3 + Math.random() * 0.9, fn: land }); else land();
    }
  }

  // Damage a unit. At 0 hp it is destroyed: a big explosion and a scorched patch where it fell.
  // Infantry inside a building can't be hurt (the building takes the hits).
  // by: the unit that did it (if any): who did how much is kept, for the kill (Units.creditKill; rank).
  hitUnit(u, amount, by = null) {
    if (!u.alive || u.garrison != null) return false;
    if (!u.isStructure && amount > 0) {
      const d = Math.min(amount, Math.max(0, u.hp));
      u.dmgTotal = (u.dmgTotal || 0) + d;
      if (by && !by.isStructure && by.team !== u.team) { u.dmgBy ??= new Map(); u.dmgBy.set(by, (u.dmgBy.get(by) || 0) + d); }
    }
    u.hp -= amount;
    u.hitT = 0.15;
    if (u.ambush && amount > 0) this.world.units?.springAmbush(u);      // under fire: an ambush opens up
    // Hits knock bits off turrets and HQs: rubble heaps gather round their base.
    if (u.isStructure && this.world.decals && Math.random() < Math.min(1, amount / u.maxHp * (u.isHQ ? 40 : 6))) {
      const a = Math.random() * Math.PI * 2, r = u.radius * (0.9 + Math.random() * 0.4);
      this.world.decals.rubble(u.x + Math.cos(a) * r, u.z + Math.sin(a) * r, (u.isHQ ? 2.5 : 1.4) + Math.random() * 1.5);
    }
    if (u.hp > 0) return false;
    const { surface, effects, units } = this.world;
    units?.creditKill?.(u);              // (first, so the kill counts by the time the death is reported)
    units?.kill(u);
    if (u.isHQ) {
      // The HQ goes up in a chain of blasts and burns for a long time.
      surface.wear(u.x, u.z, 14, 1, 1);
      for (let k = 0; k < 10; k++) { const a = k / 10 * Math.PI * 2 + Math.random() * 0.5, r = u.radius * (0.3 + Math.random() * 0.9); this.world.decals?.rubble(u.x + Math.cos(a) * r, u.z + Math.sin(a) * r, 4 + Math.random() * 4); }
      for (let k = 0; k < 5; k++) effects?.explosion(u.x + (Math.random() - 0.5) * 8, u.y + 2 + Math.random() * 6, u.z + (Math.random() - 0.5) * 8, 2.2);
      effects?.burn(u.x, u.y + 3, u.z, 3, 90, null, true);
      return true;
    }
    if (u.t.infantry) { effects?.dust(u.x, u.y + 0.3, u.z, 0.8); return true; }    // the last soldier falls: no wreck to burn
    surface.wear(u.x, u.z, 3 * u.t.scale, 0.6, 0.7);
    effects?.mechDeath(u.x, u.y + u.height * 0.45, u.z, (u.isStructure ? 1.2 : 1) * u.t.scale, u.team);
    effects?.burn(u.x, u.y + 0.5, u.z, 0.9 * u.t.scale, 20 + Math.random() * 12, null, true);   // black smoke
    return true;
  }

  // Per simulation step: fires burn and spread; burnt-out trees scorch the ground under them.
  update(dt) {
    const { forest, surface, effects, hf } = this.world;
    if (!forest) return;
    // Burning trees give off smoke that drifts away.
    if (effects) for (const i of forest.burning) {
      if (Math.random() > dt * 2.5) continue;
      const t = forest.trees[i];
      effects.plume(t.x, hf.heightAt(t.x, t.z) + (t.state === 0 ? 3.5 : 1) * t.s, t.z, 1.1 * t.s);
    }
    for (const i of forest.update(dt)) {
      const t = forest.trees[i];
      surface.wear(t.x, t.z, 2.4 * t.s, 0.4, 0.6);
      this.world.nav?.markDirty(t.x, t.z, 2);        // a burnt-out tree no longer blocks
    }
  }
}
