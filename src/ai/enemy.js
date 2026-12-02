// Enemy AI (CLAUDE.md §9), ported from the prototype. Pure: no three.js.
//   Base: keeps a Engineer (or two once it is rich), which puts up a Mech Lab, then Barracks, beside the HQ (again if
//   they are destroyed) and mends the HQ when it is hurt. Only Engineers come from the HQ, so without a Mech Lab it
//   can't make mechs. Then defences: a turret on each of the HQ's yellow pads (no Battle Value), 2-3 turrets in front
//   of the HQ, and trench sections across the approach, manned by a few units in Defend stance (guards).
//   Builds a mix of mechs and Infantry (more Assaults and Titans later in the match).
//   Each unit has a role (u.aiRole): none (the attack pool), 'guard' (in a trench, Defend stance), 'retreat' (gone
//   back to be repaired / resupplied) or 'ambush' (hidden on Hold Fire until an enemy comes close).
//   Defends: if player units come near its HQ, the pool's idle units and those near the base go for them (guards
//   hold their trenches and shoot).
//   Retreats: badly hurt units (AI.retreat of their health, costly ones sooner) go back to the HQ; Engineers mend the
//   most costly first; Infantry resupply. Healed, they rejoin the pool.
//   Holds: units of the pool resting on a capture point it owns crouch in Defend stance.
//   Ambushes: some Infantry hide in buildings (or rubble) near capture points on Hold Fire, and now and then a Light
//   or Medium Mech crouches in forest or rubble; they open fire when an enemy is on top of them.
//   Attacks in waves: once enough of the pool is waiting, they attack-move to the nearest capture point it doesn't
//   hold (sometimes the second nearest), and every third wave goes for the player's HQ. Waves grow by one each time.
import { AI, BUILD, HQ_TYPE, UNIT_TYPES, WEAPONS, VARIANT } from '../config.js';
import { addVariant, clearVariants, variantsOf, variantType } from '../units/variants.js';
import { weaponClass, loadoutSize } from '../units/weapons.js';
import { STRUCTURE_TYPES } from '../units/units.js';
import { anyIndirect } from '../units/weapons.js';
import { SURFACE, FEATURE } from '../terrain/surface.js';

export class EnemyAI {
  // construction: the Engineers' Construction (without it, it can't put up buildings).
  constructor(match, team = 1, { construction = null } = {}) {
    this.match = match;
    this.construction = construction;
    this.units = match.units;
    this.team = team;
    this.timer = 2;
    this.wave = 0;
    this.waveSize = AI.firstWave;
    this.defending = false;
    this.events = [];                    // { type: 'wave', target: 'point' | 'hq', x, z, size } / { type: 'ambush', ... }
    const [a, b] = AI.turretsAround;
    this.turretsWanted = a + Math.floor(this.units.rng() * (b - a + 1));
    this.trenchSpots = [];               // trench sections ordered: { x, z, ax, az, bx, bz, job }
    this.seen = new Set();               // units already considered for an ambush
    clearVariants(team);
    this.makeVariants();
  }

  // Its own variants (units/variants.js), as the player designs them in the Mech Lab and Barracks: for some units a
  // random loadout that fits (a mech sometimes trading armour for weapon rating or back).
  makeVariants() {
    const rng = this.units.rng;
    for (const base of [...VARIANT.mechs, ...VARIANT.infantry]) {
      if (rng() > AI.variantChance) continue;
      const armour = VARIANT.mechs.includes(base) ? Math.floor(rng() * 3) - 1 : 0;
      const T = variantType(base, '?', this.team, { loadout: [], armour }), rating = T.weaponRating;
      const pool = Object.keys(WEAPONS).filter(id => !WEAPONS[id].internal && !WEAPONS[id].turretOnly && WEAPONS[id].class === weaponClass(T));
      const loadout = [];
      for (let tries = 0; tries < 30; tries++) {
        const left = rating - loadoutSize(loadout), fit = pool.filter(id => WEAPONS[id].size <= left);
        if (!fit.length) break;
        loadout.push(fit[Math.floor(rng() * fit.length)]);
      }
      if (loadout.length) addVariant(this.team, base, { loadout, armour });
    }
  }

  get world() { return this.units.world; }
  d2(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }

  step(dt) {
    const m = this.match, T = m.teams[this.team], me = T.hq, rng = this.units.rng;
    if (m.over || !me.alive) return;
    if ((this.timer -= dt) > 0) return;
    this.timer = AI.think;

    const all = this.units.list.filter(u => u.alive && u.team === this.team && !u.t.unarmed);
    for (const u of all) if (u.aiRole === undefined) u.aiRole = null;
    this._retreats(all);
    this._ambushes(all);
    this._base();
    this._guards(all);

    // Keep two units in the queues (of the kinds it has a building for).
    const queued = T.queue;
    if (queued.filter(k => k !== 'builder').length < 2 && (m.canMake(this.team, 'scout') || m.canMake(this.team, 'infantry'))) {
      const r = rng(), late = m.time > AI.lateGame;
      let pick = late ? (r < 0.15 ? 'scout' : r < 0.27 ? 'infantry' : r < 0.42 ? 'medium' : r < 0.65 ? 'assault' : r < 0.87 ? 'titan' : 'artillery')
        : (r < 0.3 ? 'scout' : r < 0.45 ? 'infantry' : r < 0.65 ? 'medium' : r < 0.88 ? 'assault' : 'titan');
      if (!m.canMake(this.team, pick)) pick = m.canMake(this.team, 'scout') ? 'scout' : 'infantry';
      const vs = variantsOf(this.team, pick);                       // sometimes one of its own variants of it
      if (vs.length && rng() < AI.useVariant) pick = vs[Math.floor(rng() * vs.length)];
      // (Keeping back the Battle Value its base turrets still need, and the power for its defences.)
      const keep = this._turretsOwed();
      const res = keep && m.bvLeft(this.team) - (UNIT_TYPES[pick].bv || 0) < keep ? 'bv'
        : T.credits - this._reserve() < UNIT_TYPES[pick].cost ? 'saving' : m.enqueue(this.team, pick);
      // At the Battle Value limit: something smaller, if it fits.
      if (res === 'bv') { for (const k of ['medium', 'infantry', 'scout']) if (k !== pick && m.bvLeft(this.team) - (UNIT_TYPES[k].bv || 0) >= keep && m.enqueue(this.team, k) === true) break; }
      else if (res === 'poor' && rng() < 0.25) m.enqueue(this.team, m.canMake(this.team, 'scout') ? 'scout' : 'infantry');
    }

    // The attack pool: Engineers stay at home, and guards, retreating units and ambushers have their own jobs.
    const mine = all.filter(u => !u.aiRole);
    const d2 = (a, b) => this.d2(a, b);

    // Defend the base.
    const intruder = this.units.list.find(u => u.alive && u.team !== this.team && d2(u, me) < AI.defendRadius);
    this.defending = !!intruder;
    if (intruder) {
      const near = mine.filter(u => u.order === 'idle' || d2(u, me) < AI.defendRadius + 13);
      const send = near.filter(u => u.order !== 'attack' && !(u.order === 'amove' && u.goal && d2(u.goal, intruder) < 8));
      if (send.length) this.units.order(send, 'amove', intruder.x, intruder.z);
      return;
    }

    // Hold the capture points it owns: pool units resting on one crouch in Defend stance.
    for (const u of mine) {
      if (u.order !== 'idle' || u.defend || u.t.deploy || d2(u, me) < 30) continue;
      if (m.points.some(p => p.owner === this.team && d2(u, p) < 12)) this.units.defend([u], true);
    }

    // Units waiting for the next wave don't stand about in front of the HQ, where they'd be in the Engineers' way:
    // they gather a little way out.
    for (const u of mine) {
      if (u.order !== 'idle' || d2(u, me) > HQ_TYPE.radius + 12) continue;
      const a = me.yaw + (rng() - 0.5) * 1.2, d = AI.turretDist - 6 + rng() * 4;
      this.units.order([u], 'move', me.x + Math.sin(a) * d, me.z + Math.cos(a) * d);
    }

    // Attack in waves.
    const idle = mine.filter(u => u.order === 'idle');
    if (idle.length >= this.waveSize) {
      const open = m.points.filter(p => p.owner !== this.team).sort((a, b) => d2(a, me) - d2(b, me));
      let dest, target;
      if (!open.length || this.wave % 3 === 2) { dest = m.teams[1 - this.team].hq; target = 'hq'; }
      else { dest = open[Math.min(open.length - 1, rng() < 0.7 ? 0 : 1)]; target = 'point'; }
      this.units.order(idle, 'amove', dest.x, dest.z);
      this.events.push({ type: 'wave', target, x: dest.x, z: dest.z, size: idle.length });
      this.wave++;
      this.waveSize = Math.min(AI.maxWave, AI.firstWave + this.wave);
    }
  }

  // Where its units gather to be repaired: in front of the HQ.
  _home() {
    const me = this.match.teams[this.team].hq, f = HQ_TYPE.radius + 9;
    return { x: me.x + Math.sin(me.yaw) * f, z: me.z + Math.cos(me.yaw) * f };
  }

  // ---------- retreat and repair ----------
  _retreats(all) {
    const home = this._home(), U = this.units;
    for (const u of all) {
      const frac = u.hp / u.maxHp, costly = (u.t.cost || 0) >= AI.costly;
      if (u.aiRole === 'retreat') {
        // Healed (or, for Infantry, back to full strength): back to the pool.
        if (frac >= AI.healed) { u.aiRole = null; U.stop([u]); continue; }
        u.retreatT = (u.retreatT || 0) + AI.think;
        // Nobody to mend it (no Engineer) for a long while: back to the fight anyway.
        if (!u.t.infantry && u.retreatT > 45 && !this.units.list.some(b => b.alive && b.team === this.team && b.jobs)) { u.aiRole = null; continue; }
        if (u.order === 'idle' && this.d2(u, home) > 12) {
          if (u.t.infantry) U.resupply([u]); else U.order([u], 'move', home.x + (U.rng() - 0.5) * 8, home.z + (U.rng() - 0.5) * 8);
        }
        continue;
      }
      if (u.aiRole === 'ambush' && u.garrison != null) continue;     // (safe inside: the building takes the hits)
      if (frac < (costly ? AI.retreatCostly : AI.retreat)) {
        if (u.aiRole === 'guard') this._freeGuard(u);
        u.aiRole = 'retreat'; u.retreatT = 0;
        this._conceal(u, false);
        if (u.t.deploy) U.deploy([u], false);
        if (u.t.infantry) U.resupply([u]); else U.order([u], 'move', home.x + (U.rng() - 0.5) * 8, home.z + (U.rng() - 0.5) * 8);
      }
    }
  }

  // ---------- the base: Engineers, buildings, defences, repairs ----------
  _base() {
    const m = this.match, T = m.teams[this.team], C = this.construction, me = T.hq;
    if (!C) return;
    const builders = this.units.list.filter(u => u.alive && u.team === this.team && u.jobs);
    const queuedB = T.queue.filter(k => k === 'builder').length;
    // Two Engineers once the Mech Lab stands: one can mend units while the other builds the defences.
    const labUp = this.units.structures.some(h => h.alive && h.team === this.team && h.type === 'mechlab' && h.built >= 1);
    const want = labUp || (T.credits > 900 && m.time > 120) ? 2 : 1;
    if (builders.length + queuedB < want) m.enqueue(this.team, 'builder');
    if (!builders.length) return;
    // What it has, or has started, of each building.
    const has = kind => this.units.structures.some(h => h.alive && h.team === this.team && h.type === kind)
      || C.jobs.some(j => !j.done && j.team === this.team && j.kind === kind);
    let free = builders.filter(u => u.order === 'idle' || (u.order === 'repair' && !u.repairTarget));
    for (const kind of ['mechlab', 'barracks']) {
      if (has(kind)) continue;
      if (T.credits < BUILD[kind].cost) return;                 // save up for it first
      const site = this._site(kind);
      if (!site) continue;
      const who = free.length ? free : builders;
      const r = C.order(who.slice(0, 1), [site]);
      if (r.jobs.length) return;
    }
    // Then always a turret on each yellow pad by the HQ (power is kept back for them: _reserve).
    if (free.length) {
      for (const q of this._pads()) {
        const p = C.plan('turret', q.x, q.z, null, null, 0, this.team)[0];
        if (!p.pad || !p.ok) continue;
        if (T.credits >= BUILD.turret.cost && C.order(free.slice(0, 1), [p]).jobs.length) free = free.slice(1);
        break;
      }
    }
    // A building left half-built (its Engineer was busy or killed): back to work on it.
    const left = C.jobs.find(j => !j.done && j.team === this.team && !builders.some(u => u.jobs?.includes(j)));
    if (left && free.length) { C.assign(free, [left]); return; }
    // Mend the HQ when it is hurt, then units that came back to be repaired (the most costly first).
    if (me.hp < me.maxHp * 0.6 && free.length) { C.repair(free, me); return; }
    const home = this._home();
    const hurt = this.units.list.filter(u => u.alive && u.team === this.team && u.aiRole === 'retreat' && !u.t.infantry && this.d2(u, home) < 25 && u.hp < u.maxHp)
      .sort((a, b) => (b.t.cost || 0) - (a.t.cost || 0));
    if (hurt.length) {
      const busy = builders.filter(b => b.order === 'repair' && b.repairTarget?.alive);
      const idleB = builders.filter(b => !busy.includes(b) && (b.order === 'idle' || b.order === 'build'));
      if (idleB.length) { C.repair(idleB.slice(0, 1), hurt[0]); free = free.filter(b => b !== idleB[0]); }
    }
    if (!free.length) return;
    this._defences(free[0]);
  }

  // Defences, one thing at a time with a free Engineer: HQ pad turrets, turrets in front of the HQ, trenches.
  _defences(builder) {
    const m = this.match, T = m.teams[this.team], C = this.construction, me = T.hq;
    if (!this.units.structures.some(h => h.alive && h.team === this.team && h.type === 'mechlab' && h.built >= 1)) return;
    const spare = T.credits - AI.saveFor;                          // (keep some power for units)
    const order = plan => C.order([builder], [plan]).jobs.length > 0;
    // 1. A turret on each yellow pad by the HQ (no Battle Value).
    for (const q of this._pads()) {
      const p = C.plan('turret', q.x, q.z, null, null, 0, this.team)[0];
      if (p.pad && p.ok) { if (spare >= BUILD.turret.cost && order(p)) return; return; }
    }
    // 2. 2-3 turrets in front of the HQ.
    if (this._turretsOwed() && spare >= BUILD.turret.cost && m.bvLeft(this.team) >= 1) {
      for (const a of [0, 0.55, -0.55, 1.0, -1.0, 0.3, -0.3]) for (const d of [AI.turretDist, AI.turretDist + 5, AI.turretDist - 4]) {
        const x = me.x + Math.sin(me.yaw + a) * d, z = me.z + Math.cos(me.yaw + a) * d;
        const p = C.plan('turret', x, z, null, null, 0, this.team)[0];
        if (p.ok && !p.pad && !this.units.structures.some(h => h.type === 'turret' && h.alive && this.d2(h, p) < 9)) { if (order(p)) return; }
      }
    }
    // 3. Trench sections across the approach.
    this.trenchSpots = this.trenchSpots.filter(t => t.job && (!t.job.done || this._dug(t)));
    if (this.trenchSpots.length < AI.trenches && spare >= BUILD.trench.cost) {
      const fx = Math.sin(me.yaw), fz = Math.cos(me.yaw), sx = fz, sz = -fx;            // forward and across
      for (const off of [-6, 6, -18, 18, 0]) for (const d of [AI.trenchDist, AI.trenchDist + 6, AI.trenchDist - 6]) {
        const cx = me.x + fx * d + sx * off, cz = me.z + fz * d + sz * off;
        if (this.trenchSpots.some(t => Math.hypot(t.x - cx, t.z - cz) < 9)) continue;
        const [p] = C.plan('trench', cx - sx * 5, cz - sz * 5, cx + sx * 5, cz + sz * 5, 0, this.team);
        if (!p?.ok) continue;
        const r = C.order([builder], [p]);
        if (r.jobs.length) { this.trenchSpots.push({ x: cx, z: cz, ax: p.ax, az: p.az, bx: p.bx, bz: p.bz, job: r.jobs[0] }); return; }
      }
    }
  }
  // Power kept back from making units: both HQ pad turrets (once its Mech Lab and Barracks are started); then, once it
  // has AI.armyFirst units, one turret's worth while it still wants turrets in front of the HQ, or a trench section.
  _reserve() {
    const C = this.construction;
    if (!C) return 0;
    const started = kind => this.units.structures.some(h => h.alive && h.team === this.team && h.type === kind) || C.jobs.some(j => !j.done && j.team === this.team && j.kind === kind);
    if (!started('mechlab') || !started('barracks')) return 0;
    const pads = this._pads().filter(q => { const p = C.plan('turret', q.x, q.z, null, null, 0, this.team)[0]; return p.pad && p.ok; }).length;
    if (pads) return pads * BUILD.turret.cost;
    // (The rest of its defences only once it has a small army: its first wave isn't held up by them.)
    if (this.units.list.filter(u => u.alive && u.team === this.team && !u.t.unarmed).length < AI.armyFirst) return 0;
    if (this._turretsOwed() && this.match.bvLeft(this.team) >= 1) return BUILD.turret.cost + AI.saveFor;
    if (this.trenchSpots.length < AI.trenches) return BUILD.trench.cost + AI.saveFor;
    return 0;
  }

  // How many of the turrets it wants in front of its HQ are neither built nor started.
  _turretsOwed() {
    const me = this.match.teams[this.team].hq, C = this.construction;
    if (!C) return 0;
    const around = this.units.structures.filter(h => h.alive && h.team === this.team && h.type === 'turret' && !h.free && this.d2(h, me) < AI.turretDist + 12).length
      + C.jobs.filter(j => !j.done && !j.structure && j.team === this.team && j.kind === 'turret' && !j.pad).length;
    return Math.max(0, this.turretsWanted - around);
  }
  // Is the trench at this spot dug (its ground marked as trench)?
  _dug(t) {
    const S = this.world.surface, hf = this.world.hf;
    return !!(S.features[hf.index(Math.round(hf.gx(t.x)), Math.round(hf.gz(t.z)))] & FEATURE.TRENCH);
  }

  // ---------- trench guards ----------
  _guards(all) {
    const U = this.units;
    const dug = this.trenchSpots.filter(t => t.job?.done && this._dug(t));
    // Each dug section takes up to two guards (one at each side of its middle), AI.guards in all.
    const slots = [];
    for (const t of dug) for (const k of [-1, 1]) slots.push({ x: t.x + (t.bx - t.ax) / 10 * 2.5 * k, z: t.z + (t.bz - t.az) / 10 * 2.5 * k });
    const want = Math.min(AI.guards, slots.length);
    const guards = all.filter(u => u.aiRole === 'guard');
    // Fill empty slots from the pool's idle units (sturdy ones first; no Artillery or Assault Mechs).
    if (guards.length < want) {
      const free = slots.filter(s => !guards.some(g => g.guardSlot && Math.hypot(g.guardSlot.x - s.x, g.guardSlot.z - s.z) < 1));
      const pick = all.filter(u => !u.aiRole && u.order === 'idle' && !u.t.deploy && !anyIndirect(u))
        .sort((a, b) => (b.t.infantry ? 2 : b.type === 'assault' || b.type === 'medium' ? 1 : 0) - (a.t.infantry ? 2 : a.type === 'assault' || a.type === 'medium' ? 1 : 0));
      for (const u of pick) {
        if (guards.length >= want || !free.length) break;
        const s = free.shift();
        u.aiRole = 'guard'; u.guardSlot = s;
        U.order([u], 'move', s.x, s.z);
        guards.push(u);
      }
    }
    // In place: crouch (Defend) in the trench. Pushed off it: back to the slot.
    for (const g of guards) {
      if (!g.guardSlot) { g.aiRole = null; continue; }
      const d = Math.hypot(g.x - g.guardSlot.x, g.z - g.guardSlot.z);
      if (d < 2.5 && !g.defend && g.mover?.state === 'idle') U.defend([g], true);
      else if (d > 6 && g.order === 'idle') U.order([g], 'move', g.guardSlot.x, g.guardSlot.z);
    }
  }
  _freeGuard(u) { u.guardSlot = null; u.defend = false; }

  // ---------- ambushes ----------
  _ambushes(all) {
    const U = this.units, foes = U.list.filter(e => e.alive && e.team !== this.team);
    const ambushers = all.filter(u => u.aiRole === 'ambush');
    for (const u of ambushers) {
      const near = foes.some(e => this.d2(e, u) < AI.ambushTrigger);
      if (u.t.infantry && !u.ambush && !u.holdFire && !u.ambushSprung) { u.ambushSprung = true; this.events.push({ type: 'ambush', x: u.x, z: u.z, unit: u }); }   // (shot at: it opened up by itself)
      if (u.holdFire && near) {
        // Sprung: open fire (from the windows, or where it lies).
        this._conceal(u, false);
        u.ambushSprung = true;
        this.events.push({ type: 'ambush', x: u.x, z: u.z, unit: u });
      } else if (u.ambushSprung && !foes.some(e => this.d2(e, u) < 40)) {
        u.quietT = (u.quietT || 0) + AI.think;
        if (u.quietT > 30) { u.ambushSprung = false; u.quietT = 0; this._conceal(u, true); }     // quiet again: hide once more
      } else u.quietT = 0;
      // A mech (or squad) lying low: crouched in Defend stance once it is there.
      if (u.lieLow && !u.defend && u.order === 'idle' && u.ambushSpot && this.d2(u, u.ambushSpot) < 4) U.defend([u], true);
      // Lost its hiding place (the building was destroyed or taken): back to the pool.
      if (u.garrison == null && u.order === 'idle' && u.ambushSpot && this.d2(u, u.ambushSpot) > 6) { u.aiRole = null; u.ambushSpot = null; this._conceal(u, false); }
    }
    // New units: some go into hiding.
    let count = ambushers.length;
    for (const u of all) {
      if (this.seen.has(u)) continue;
      this.seen.add(u);
      if (u.aiRole || count >= AI.maxAmbush) continue;
      const chance = u.t.infantry ? AI.ambushChance : (u.type === 'scout' || u.type === 'medium') ? AI.mechAmbush : 0;
      if (U.rng() >= chance) continue;
      if (this._hide(u)) count++;
    }
  }

  // Hiding (on) or opening up (off): Hold Fire, and Infantry in Ambush (hard to spot: Units.ambush).
  _conceal(u, on) { if (u.t.infantry) this.units.ambush([u], on); else this.units.holdFire([u], on); }

  // Send a unit into hiding near a capture point: Infantry into a building (else rubble), a mech into rubble or forest.
  _hide(u) {
    const U = this.units, m = this.match, me = m.teams[this.team].hq, them = m.teams[1 - this.team].hq;
    const B = this.world.buildings, S = this.world.surface, hf = this.world.hf;
    // Capture points on its side of the map, or contested: where the player will come.
    const points = m.points.filter(p => this.d2(p, them) > 45).sort((a, b) => this.d2(a, me) - this.d2(b, me));
    if (!points.length) return false;
    const pick = points[Math.floor(U.rng() * Math.min(points.length, 3))];
    if (u.t.infantry && B) {
      let best = -1, bd = Infinity;
      B.list.forEach((b, bi) => {
        if (!U.canEnter(u, bi) || U.occupants(bi).length) return;
        const d = Math.hypot(b.def.x - pick.x, b.def.z - pick.z);
        if (d < 35 && d < bd) { bd = d; best = bi; }
      });
      if (best >= 0 && U.enter([u], best)) {
        u.aiRole = 'ambush'; u.ambushSpot = { x: B.list[best].def.x, z: B.list[best].def.z };
        this._conceal(u, true);
        return true;
      }
    }
    // Rubble (or, for a mech, forest) near the point: lie low there, crouched.
    let spot = null, sd = Infinity;
    for (let k = 0; k < 60; k++) {
      const a = U.rng() * Math.PI * 2, r = 6 + U.rng() * 22, x = pick.x + Math.cos(a) * r, z = pick.z + Math.sin(a) * r;
      if (!hf.inside(x, z)) continue;
      const i = hf.index(Math.round(hf.gx(x)), Math.round(hf.gz(z)));
      const cover = S.base[i] === SURFACE.RUBBLE || (!u.t.infantry && (S.features[i] & FEATURE.FOREST)) || (u.t.infantry && S.damage[i] >= 1);
      if (!cover || !this.world.nav?.passable(u.t.cls, x, z)) continue;
      const d = Math.hypot(x - pick.x, z - pick.z);
      if (d < sd) { sd = d; spot = { x, z }; }
    }
    if (!spot) return false;
    u.aiRole = 'ambush'; u.ambushSpot = spot;
    U.order([u], 'move', spot.x, spot.z);
    this._conceal(u, true);
    u.lieLow = true;                       // (crouches in Defend stance once there: see _settle)
    return true;
  }

  // A spot for a Mech Lab or Barracks within reach of the HQ: off to its sides and back (not where its units come out).
  _pads() {
    const me = this.match.teams[this.team].hq, c = Math.cos(me.yaw), s = Math.sin(me.yaw);
    return HQ_TYPE.turretPads.map(([lx, lz]) => ({ x: me.x + lx * c + lz * s, z: me.z - lx * s + lz * c }));
  }
  _site(kind) {
    const C = this.construction, me = this.match.teams[this.team].hq;
    for (const d of [19, 22, 25, 16]) for (const a of [1.6, -1.6, 2.3, -2.3, 1.1, -1.1, Math.PI, 0.7, -0.7]) {
      const x = me.x + Math.sin(me.yaw + a) * d, z = me.z + Math.cos(me.yaw + a) * d;
      const p = C.plan(kind, x, z, null, null, 0, this.team)[0];
      // (Well clear of the yellow turret pads, so the turrets on them can't wall a Engineer in.)
      if (p?.ok && this._pads().every(q => Math.hypot(q.x - p.x, q.z - p.z) > STRUCTURE_TYPES[kind].radius + 7)) return p;
    }
    return null;
  }
}
