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
//   Expands: every capture point it doesn't hold gets a unit or two (fast ones first) sent to take it ('expand').
//   Attacks in waves: once enough of the pool is waiting (or every AI.attackEvery seconds with a few, or at once when
//   it can't build more), they attack-move to the nearest capture point the player holds (else one it doesn't),
//   and every third wave goes for the player's HQ. Waves grow by one each time.
//   Ranks up: a nearly dead enemy is finished off by the unit nearest its next rank; ranked units pull back early to
//   be mended. Engineers mend any hurt unit, turret or building near the base.
//   Enemy Tactics (v99, TACTICS in config.js, the match's `tactics`): Aggressive (no retreat, waves of 5+, now and
//   then a push of 10+), Cautious (retreat in the red, mended, ranked units kept alive), Defensive (take every point
//   and fortify it: turrets, trench, foxholes with Infantry, Artillery deployed behind), Rush (no waves: every unit
//   goes at once in ones and twos, no retreat), Mixed (a new one of those every 10-15 minutes). this.P: the one now.
//   Factions (v109, FACTIONS in config.js; this.F): as Insectoids it builds only its Mech Lab (no Barracks, Research
//   Lab, turrets, trenches or Infantry), makes Drones, Bullers and Insectoid Assaults (FACTIONS.insectoid.mix), never
//   retreats and sets no ambushes; its units close in on their own (UNIT_TYPES[..].closeIn).
//   Insectoid strategies (v110, INSECT_TACTICS): the Insectoids ignore Enemy Tactics and change between Rush (packs of
//   Drones), Bombardment (Insectoid Assaults standing off at Pulse Laser range, Bullers going in) and Divert (one part
//   at the front line, the rest sneaking round to the player's base) every 5-10 minutes (_insectWaves).
import { AI, BUILD, HQ_TYPE, UNIT_TYPES, WEAPONS, VARIANT, RANK, MAP_SIZE, MAP_W, RESEARCH, RESEARCH_KEYS, TACTICS, MIXED, FACTIONS, INSECT_TACTICS, INSECT_TACTICS_KEYS, INSECT_MIXED } from '../config.js';
import { MOVE } from '../units/movers.js';
import { researched } from '../game/research.js';
import { addVariant, clearVariants, variantsOf, variantType } from '../units/variants.js';
import { offered, fits } from '../units/weapons.js';
import { STRUCTURE_TYPES } from '../units/units.js';
import { anyIndirect, reach } from '../units/weapons.js';
import { SURFACE, FEATURE } from '../terrain/surface.js';
import { isBridge } from '../world/bridging.js';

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
    this.lastWave = 0;                   // match time of the last wave
    // Attack groups (formations) out on a wave: { id, wave, x, z, kind, legs: [{ x, z }], leg, t, ready }. Their units
    // have aiRole 'wave' and waveG = the group's id.
    this.groups = [];
    this.nextGroup = 1;
    // Enemy Tactics (v99): the tactic it is on (tacticNow), under Mixed the one picked and when it changes; a big push
    // waiting to go (pushing); its forts at capture points (fortSpots: { pt, kind: 'trench' | 'foxhole', x, z, ..., job }).
    this.tacticNow = null;
    this.mixedNow = null;
    this.mixedUntil = 0;
    this.pushing = false;
    this.fortSpots = [];
    clearVariants(team);
    if (this.F.infantry) this.makeVariants();          // (the Insectoids design no variants yet)
  }

  // Its own variants (units/variants.js), as the player designs them in the Mech Lab and Barracks: for some units a
  // random loadout that fits (a mech sometimes trading armour for weapon rating or back).
  makeVariants() {
    const rng = this.units.rng;
    for (const base of [...VARIANT.mechs, ...VARIANT.infantry, ...VARIANT.vehicles]) {
      if (UNIT_TYPES[base].research || !this.match.allows(this.team, base) || rng() > AI.variantChance) continue;   // (its own faction's units only, v120)     // (not Mobile Infantry: it doesn't use them yet)
      const armour = VARIANT.mechs.includes(base) ? Math.floor(rng() * 3) - 1 : 0;
      const T = variantType(base, '?', this.team, { loadout: [], armour });
      const pool = Object.keys(WEAPONS).filter(id => !WEAPONS[id].equip && offered(WEAPONS[id], T));   // (no equipment: v74)
      const loadout = [];
      for (let tries = 0; tries < 30; tries++) {
        const fit = pool.filter(id => fits(T, loadout, WEAPONS[id]));
        if (!fit.length) break;
        loadout.push(fit[Math.floor(rng() * fit.length)]);
      }
      if (loadout.length) addVariant(this.team, base, { loadout, armour });
    }
  }

  get world() { return this.units.world; }
  // Its faction (v109): what it can make and build.
  get F() { return FACTIONS[this.match.factions?.[this.team]] || FACTIONS.human; }
  // Can it make any armed unit now (it has the building for one)?
  _canMakeAny() { const m = this.match; return this.F.units.some(k => k !== 'builder' && m.canMake(this.team, k)); }
  // A unit to build: the faction's mix (Insectoids), else the tactic's or its own.
  _pick(P, late, all) {
    const m = this.match, rng = this.units.rng, r = rng(), F = this.F;
    if (F.mix) {
      const mix = P.imix || F.mix[late ? 1 : 0], keys = Object.keys(mix), total = keys.reduce((a, k) => a + mix[k], 0);
      let acc = 0, pick = keys[keys.length - 1];
      for (const k of keys) { acc += mix[k] / total; if (r < acc) { pick = k; break; } }
      if (!late && this._unclaimed(all).length && (all.length < AI.claimFirst || rng() < 0.7)) pick = F.claim;
      return m.canMake(this.team, pick) ? pick : F.claim;
    }
    let pick = P.mix ? this._fromMix(P.mix, r) : late ? (r < 0.15 ? 'scout' : r < 0.27 ? 'infantry' : r < 0.42 ? 'medium' : r < 0.65 ? 'assault' : r < 0.87 ? 'titan' : 'artillery')
      : (r < 0.3 ? 'scout' : r < 0.45 ? 'infantry' : r < 0.65 ? 'medium' : r < 0.88 ? 'assault' : 'titan');
    // (Light Mechs first, fast enough to claim every capture point, until it has a claim on all of them.)
    if (!late && this._unclaimed(all).length && (all.length < AI.claimFirst || rng() < 0.7)) pick = 'scout';
    pick = F.swap?.[pick] || pick;                               // (GalEx: its tanks in place of the UE's mechs, v120)
    if (!m.canMake(this.team, pick)) pick = m.canMake(this.team, 'scout') ? 'scout' : 'infantry';
    const vs = variantsOf(this.team, pick);                       // sometimes one of its own variants of it
    if (vs.length && rng() < AI.useVariant) pick = vs[Math.floor(rng() * vs.length)];
    return pick;
  }
  d2(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  // The player's HQ as far as this AI knows (v115): a PFL HQ is one of the map's buildings, unknown until one of its
  // units has come close to it (Hideout.known); then null.
  _foeHQ() { const h = this.match.teams[1 - this.team].hq; return !h.hidden || h.known[this.team] ? h : null; }
  // Where the player's HQ is, or failing that where their side of the map is (their HQ spot on the map): for which way
  // to face, not a target.
  _foeSide() { return this._foeHQ() || this.match.markers?.[this.team === 1 ? 'playerHQ' : 'enemyHQ'] || this.match.teams[1 - this.team].hq; }
  // Somewhere to look for a hidden HQ: the middle of the player's units (nearest this HQ's half), else their HQ spot.
  _foeGuess() {
    const foe = this.units.list.filter(u => u.alive && u.team === 1 - this.team);
    if (!foe.length) return this._foeSide();
    const me = this.match.teams[this.team].hq;
    foe.sort((a, b) => this.d2(b, me) - this.d2(a, me));            // (the furthest half: nearer their base)
    const h = foe.slice(0, Math.ceil(foe.length / 2));
    return { x: h.reduce((a, u) => a + u.x, 0) / h.length, z: h.reduce((a, u) => a + u.z, 0) / h.length };
  }
  // A known hidden HQ: units of this side near it shell its building (Target Ground), as nothing else would.
  _hitHideout(all) {
    const h = this._foeHQ();
    if (!h?.hidden || !h.alive) return;
    const r = h.radius + 22;
    const near = all.filter(u => u.aiRole !== 'retreat' && !u.t.unarmed && this.d2(u, h) < r && !(u.order === 'attack' && u.attackTarget && !u.attackTarget.isGround));
    const go = near.filter(u => !(u.order === 'attack' && u.attackTarget?.isGround && this.d2(u.attackTarget, h) < 3));
    if (go.length) this.units.attackGround(go, h.x, h.z);
  }

  step(dt) {
    const m = this.match, T = m.teams[this.team], me = T.hq, rng = this.units.rng;
    if (m.over || !me.alive) return;
    if ((this.timer -= dt) > 0) return;
    this.timer = AI.think;
    const P = this._tactics();

    const all = this.units.list.filter(u => u.alive && u.team === this.team && !u.t.unarmed);
    for (const u of all) {
      if (u.aiRole === undefined || (u.aiRole === 'expand' && u.expandPoint == null)
        || (u.aiRole === 'wave' && !this.groups.some(g => g.id === u.waveG))) u.aiRole = null;
      if (u.aiRole !== 'wave') { u.waveG = null; if (u.mover?.pace != null) u.mover.pace = null; }
    }
    this._retreats(all);
    this._hitHideout(all);
    this._ambushes(all);
    this._base();
    this._guards(all);
    this._posts(all);

    // Keep two units in the queues (of the kinds it has a building for).
    const queued = T.queue;
    if (queued.filter(k => k !== 'builder').length < 2 && this._canMakeAny()) {
      const pick = this._pick(P, m.time > AI.lateGame, all);
      // (Keeping back the Battle Value its base turrets still need, and the power for its defences.)
      const keep = this._turretsOwed();
      const res = keep && m.bvLeft(this.team) - (UNIT_TYPES[pick].bv || 0) < keep ? 'bv'
        : T.credits - this._reserve() < UNIT_TYPES[pick].cost ? 'saving' : m.enqueue(this.team, pick);
      // At the Battle Value limit: something smaller, if it fits.
      if (res === 'bv') { for (const k of (this.F.infantry ? ['medium', 'infantry', 'scout'] : ['ibuller', 'idrone']).map(k => this.F.swap?.[k] || k)) if (k !== pick && m.bvLeft(this.team) - (UNIT_TYPES[k].bv || 0) >= keep && m.enqueue(this.team, k) === true) break; }
      else if (res === 'poor' && rng() < 0.25) m.enqueue(this.team, !this.F.infantry ? this.F.claim : m.canMake(this.team, this.F.claim || 'scout') ? this.F.claim || 'scout' : 'infantry');
    }

    // The attack pool: Engineers stay at home, and guards, retreating units, ambushers and expanders have their own jobs.
    const d2 = (a, b) => this.d2(a, b);
    if (P.finish) this._finish(all);
    this._expand(all);
    this._groupsStep(all);
    const mine = all.filter(u => !u.aiRole);

    // Defend the base.
    const intruder = this.units.list.find(u => u.alive && u.team !== this.team && !isBridge(u) && d2(u, me) < AI.defendRadius);
    this.defending = !!intruder;
    if (intruder) {
      const near = mine.filter(u => u.order === 'idle' || d2(u, me) < AI.defendRadius + 13);
      const send = near.filter(u => u.order !== 'attack' && !(u.order === 'amove' && u.goal && d2(u.goal, intruder) < 8));
      if (send.length) this.units.order(send, 'amove', intruder.x, intruder.z);
      return;
    }

    // Rush: no waves, no waiting; every free unit goes at once, in ones and twos.
    if (P.rush) { this._rush(mine.filter(u => u.order === 'idle')); return; }
    // The Insectoids' own strategies (v110).
    if (P.insect) this._insectWaves(mine);

    // Hold the capture points it owns: pool units resting on one crouch in Defend stance.
    for (const u of mine) {
      if (u.order !== 'idle' || u.defend || u.t.deploy || d2(u, me) < 30) continue;
      if (m.points.some(p => p.owner === this.team && d2(u, p) < 12)) this.units.defend([u], true);
    }

    // Attack in waves, as formations: a full wave, or every AI.attackEvery seconds once most of one is waiting, or when
    // it can't build more and most of its army is waiting (so it never waits for a wave it can't field).
    const idle = mine.filter(u => u.order === 'idle');
    const capped = m.bvLeft(this.team) < 2 || !this._canMakeAny();
    const due = m.time - this.lastWave >= AI.attackEvery;
    const minWave = P.minWave ?? AI.minWave;
    const minNow = this.pushing ? P.pushSize[0] : Math.max(minWave, Math.ceil(this.waveSize * AI.minShare));
    if (P.insect) { /* (above) */ }
    else if (idle.length >= this.waveSize || (idle.length >= minNow && due)
      || (capped && idle.length >= Math.max(minWave, Math.ceil(mine.length * AI.cappedShare)))) {
      const go = this._pickWave(idle);
      {
        const theirs = m.points.filter(p => p.owner === 1 - this.team).sort((a, b) => d2(a, me) - d2(b, me));
        const open = m.points.filter(p => p.owner !== this.team).sort((a, b) => d2(a, me) - d2(b, me));
        let dest, target;
        // Every third wave (or with nothing left to take) goes for the player's base: its Mech Lab, Barracks and
        // turrets first, the HQ itself only with a big wave.
        // (Defensive: only capture points, while any is left to take.)
        if (!open.length || (!P.pointsOnly && this.wave % 3 === 2)) {
          const foe = this._foeHQ() || this._foeGuess();
          const big = go.length >= Math.max(AI.minWave + 4, Math.ceil(this.waveSize * 0.75));
          const outer = this.units.structures.filter(h => h.alive && h.team === 1 - this.team && !h.isHQ).sort((a, b) => d2(a, me) - d2(b, me));
          if (big || !outer.length) { dest = foe; target = 'hq'; } else { dest = outer[0]; target = 'base'; }
        }
        else { const list = theirs.length ? theirs : open; dest = list[Math.min(list.length - 1, rng() < 0.7 ? 0 : 1)]; target = 'point'; }
        const n = this._launch(go, dest, target);
        this.events.push({ type: 'wave', target, x: dest.x, z: dest.z, size: go.length, groups: n, push: this.pushing,
          types: [...new Set(go.map(u => u.type))], at: this.groups.at(-1)?.at ?? null });
        this.wave++;
        this.lastWave = m.time;
        this._nextWave();
      }
    }

    // Units waiting for the next wave gather at the rally point beside the HQ (out of the Engineers' way), unless
    // they are holding a capture point it owns.
    const rally = this._rally();
    for (const u of mine) {
      if (u.order !== 'idle' || d2(u, rally) < AI.rallyRadius || (u.rallyT && m.time - u.rallyT < 20)) continue;
      if (u.t.closeIn && u.target?.alive) continue;          // (an Insectoid in a fight stays in it)
      if (d2(u, me) > HQ_TYPE.radius + 12 && m.points.some(p => p.owner === this.team && d2(u, p) < 12)) continue;
      const a = rng() * Math.PI * 2, r = rng() * AI.rallyRadius * 0.6;
      u.rallyT = m.time;
      if (u.defend) this.units.defend([u], false);
      this.units.order([u], 'move', rally.x + Math.sin(a) * r, rally.z + Math.cos(a) * r);
    }
  }

  // ---------- Enemy Tactics (v99) ----------
  // The tactic it fights by now: the match's setting, or under Mixed the one it is on (a new one, never the same twice
  // running, every MIXED.every seconds). Switching tidies up what the old one left (_switch).
  _tactics() {
    const m = this.match, set = TACTICS[m.tactics] ? m.tactics : 'cautious', rng = this.units.rng;
    let now = set;
    if (this.F.tactics === 'insect') {
      // (v110) The Insectoids: a new strategy of their own every INSECT_MIXED.every seconds, never the same twice.
      const cur = String(this.mixedNow || '').slice(2);
      if (!INSECT_TACTICS[cur] || !String(this.mixedNow).startsWith('i:') || m.time >= this.mixedUntil) {
        const opts = INSECT_TACTICS_KEYS.filter(k => k !== cur);
        this.mixedNow = 'i:' + opts[Math.floor(rng() * opts.length)];
        const [a, b] = INSECT_MIXED.every;
        this.mixedUntil = m.time + a + rng() * (b - a);
        this.waveWant = null;
        this.events.push({ type: 'tactic', tactic: this.mixedNow });
      }
      now = this.mixedNow;
    } else if (TACTICS[set].mixed) {
      if (!TACTICS[this.mixedNow] || m.time >= this.mixedUntil) {
        const opts = MIXED.pick.filter(k => k !== this.mixedNow);
        this.mixedNow = opts[Math.floor(rng() * opts.length)];
        const [a, b] = MIXED.every;
        this.mixedUntil = m.time + a + rng() * (b - a);
        this.events.push({ type: 'tactic', tactic: this.mixedNow });
      }
      now = this.mixedNow;
    }
    if (now !== this.tacticNow) { const was = this.tacticNow; this.tacticNow = now; this._switch(was); }
    return this.P;
  }
  get P() {
    const F = this.F;
    if (F.tactics === 'insect') {
      // (v110) An Insectoid strategy: their own waves (_insectWaves) and build mix (imix); no retreat, ambushes,
      // defences, forts, posts or finishing blows.
      const k = String(this.tacticNow || '').slice(2), I = INSECT_TACTICS[k] || INSECT_TACTICS.rush;
      if (this._pKey !== this.tacticNow) {
        this._pKey = this.tacticNow;
        this._pF = { ...I, insect: INSECT_TACTICS[k] ? k : 'rush', imix: I.mix, mix: null, retreat: false, ambush: false, defences: false,
          fortify: false, posts: 0, finish: false, assemble: false, sameType: 0, push: 0 };
      }
      return this._pF;
    }
    const P = TACTICS[this.tacticNow] || TACTICS.cautious;
    if (F.infantry && F.turrets) return P;
    // (v109) The Insectoids: never retreat, no ambushes (the PFL do ambush, v115), no defences or forts (no turrets, no Infantry), their own mix.
    const key = this.tacticNow + ':' + F.name;
    if (this._pKey !== key) { this._pKey = key; this._pF = { ...P, retreat: F.retreat ?? P.retreat, ambush: !!F.ambush, defences: false, fortify: false, posts: 0, mix: null }; }
    return this._pF;
  }
  // A new tactic: waves sized to it; units on jobs it doesn't have go back to the pool.
  _switch(was) {
    const P = this.P, U = this.units;
    if (was && !P.rush) this.lastWave = this.match.time;            // (a moment to gather before the first wave)
    this.pushing = false;
    if (P.firstWave && (was || this.waveSize === AI.firstWave)) this.waveSize = Math.min(P.maxWave, P.firstWave + this.wave);
    for (const u of U.list) {
      if (!u.alive || u.team !== this.team) continue;
      if (u.aiRole === 'retreat' && !P.retreat) u.aiRole = null;
      if (!P.fortify && (u.aiRole === 'post' || (u.aiRole === 'guard' && u.guardSlot?.fort))) {
        u.aiRole = null; u.guardSlot = null; u.postPt = null;
        if (u.defend) U.defend([u], false);
        if (u.t.deploy) U.deploy([u], false);
      }
    }
  }
  // After a wave: the next one a little bigger; now and then (P.push) a massive push of P.pushSize units.
  _nextWave() {
    const P = this.P, rng = this.units.rng;
    this.waveSize = Math.min(P.maxWave ?? AI.maxWave, (P.firstWave ?? AI.firstWave) + this.wave);
    this.pushing = !!P.push && rng() < P.push;
    if (this.pushing) { const [a, b] = P.pushSize; this.waveSize = Math.max(this.waveSize, a + Math.floor(rng() * (b - a + 1))); }
  }
  // A unit to build from a tactic's mix (chances for Light, Infantry, Medium, Heavy, Assault, Artillery).
  _fromMix(mix, r) {
    const kinds = ['scout', 'infantry', 'medium', 'assault', 'titan', 'artillery'], total = mix.reduce((a, b) => a + b, 0);
    let acc = 0;
    for (let k = 0; k < kinds.length; k++) { acc += mix[k] / total; if (r < acc) return kinds[k]; }
    return 'scout';
  }
  // Rush: idle units go now, two at a time (one if that is all there is), each pair straight for the player's
  // capture point nearest it (one of the nearest two), else a point nobody holds, else the player's base: its other
  // buildings, then the HQ. Attack-move: they fight what they meet, and go on from there once it is theirs.
  _rush(idle) {
    const m = this.match, U = this.units, foe = 1 - this.team, rng = U.rng;
    for (let i = 0; i < idle.length; i += 2) {
      const pair = idle.slice(i, i + 2), u = pair[0];
      const near = list => list.slice().sort((a, b) => this.d2(a, u) - this.d2(b, u));
      let dests = near(m.points.filter(p => p.owner === foe));
      if (!dests.length) dests = near(m.points.filter(p => p.owner == null));
      if (!dests.length) dests = near(U.structures.filter(h => h.alive && h.team === foe && !h.isHQ));
      if (!dests.length) dests = [this._foeHQ() || this._foeGuess()];
      const d = dests[Math.min(dests.length - 1, rng() < 0.7 ? 0 : 1)];
      for (const v of pair) if (v.defend) U.defend([v], false);
      U.order(pair, 'amove', d.x + (rng() - 0.5) * 6, d.z + (rng() - 0.5) * 6);
      this.events.push({ type: 'rush', x: d.x, z: d.z, size: pair.length });
    }
  }
  // Defensive: each capture point it holds gets P.posts Artillery, deployed behind it (on its own side).
  _posts(all) {
    const P = this.P, U = this.units, m = this.match, me = m.teams[this.team].hq;
    const held = m.points.filter(p => p.owner === this.team);
    for (const u of all) if (u.aiRole === 'post' && (!P.fortify || !held.some(p => p.index === u.postPt))) {
      u.aiRole = null; u.guardSlot = null; u.postPt = null;
    }
    if (!P.fortify) return;
    for (const p of held.sort((a, b) => this.d2(a, me) - this.d2(b, me))) {
      if (all.filter(u => u.aiRole === 'post' && u.postPt === p.index).length >= (P.posts || 0)) continue;
      const u = all.find(u => !u.aiRole && u.t.deploy && u.order === 'idle');
      if (!u) break;
      let dx = me.x - p.x, dz = me.z - p.z; const L = Math.hypot(dx, dz) || 1;
      const spot = this._ground(p.x + dx / L * 10, p.z + dz / L * 10);
      if (!spot) continue;
      u.aiRole = 'post'; u.postPt = p.index; u.guardSlot = { x: spot.x, z: spot.z };
      U.order([u], 'move', spot.x, spot.z);
    }
    // There: deploy (and stay deployed; it fires at whatever its side spots in range).
    for (const u of all) {
      if (u.aiRole !== 'post' || !u.guardSlot || u.order !== 'idle' || u.deployWant) continue;
      if (this.d2(u, u.guardSlot) < 6) U.deploy([u], true);
      else U.order([u], 'move', u.guardSlot.x, u.guardSlot.z);
    }
  }
  // Defensive: fortify the capture points it holds, nearest its HQ first, each on the side facing the player's HQ:
  // P.fort.turrets turrets, then a trench section, then foxholes (one job at a time). True if it ordered one.
  _fortify(builder, spare) {
    const P = this.P, F = P.fort, m = this.match, C = this.construction, me = m.teams[this.team].hq, them = this._foeSide();
    this.fortSpots = this.fortSpots.filter(t => t.job && (!t.job.done || t.kind !== 'trench' || this._dug(t)));
    const order = plan => C.order([builder], [plan]).jobs;
    for (const p of m.points.filter(p => p.owner === this.team).sort((a, b) => this.d2(a, me) - this.d2(b, me))) {
      let fx = them.x - p.x, fz = them.z - p.z; const L = Math.hypot(fx, fz) || 1; fx /= L; fz /= L;
      const sx = fz, sz = -fx, at = (f, s) => ({ x: p.x + fx * f + sx * s, z: p.z + fz * f + sz * s });
      const turrets = this.units.structures.filter(h => h.alive && h.team === this.team && h.type === 'turret' && this.d2(h, p) < F.dist + 8).length
        + C.jobs.filter(j => !j.done && j.team === this.team && j.kind === 'turret' && this.d2(j, p) < F.dist + 8).length;
      if (turrets < F.turrets && spare >= BUILD.turret.cost && m.bvLeft(this.team) >= 1) {
        for (const s of [0, 4, -4, 8, -8]) for (const f of [F.dist - 2, F.dist - 5]) {
          const q = at(f, s), pl = C.plan('turret', q.x, q.z, null, null, 0, this.team)[0];
          if (pl.ok && !pl.pad && order(pl).length) return true;
        }
      }
      const mine = kind => this.fortSpots.filter(t => t.pt === p.index && t.kind === kind).length;
      if (mine('trench') < F.trench && spare >= BUILD.trench.cost) {
        for (const s of [0, 5, -5]) for (const f of [F.dist + 2, F.dist + 5, F.dist - 1]) {
          const c = at(f, s);
          const [pl] = C.plan('trench', c.x - sx * 5, c.z - sz * 5, c.x + sx * 5, c.z + sz * 5, 0, this.team);
          if (!pl?.ok) continue;
          const jobs = order(pl);
          if (jobs.length) { this.fortSpots.push({ pt: p.index, kind: 'trench', x: c.x, z: c.z, ax: pl.ax, az: pl.az, bx: pl.bx, bz: pl.bz, job: jobs[0] }); return true; }
        }
      }
      if (mine('foxhole') < F.foxholes && spare >= BUILD.foxhole.cost) {
        for (const s of [-10, 10, -13, 13, -7, 7]) for (const f of [F.dist, F.dist - 3, F.dist + 3]) {
          const c = at(f, s);
          if (this.fortSpots.some(t => t.kind === 'foxhole' && Math.hypot(t.x - c.x, t.z - c.z) < 5)) continue;
          const pl = C.plan('foxhole', c.x, c.z, null, null, 0, this.team)[0];
          if (!pl?.ok) continue;
          const jobs = order(pl);
          if (jobs.length) { this.fortSpots.push({ pt: p.index, kind: 'foxhole', x: c.x, z: c.z, job: jobs[0] }); return true; }
        }
      }
    }
    return false;
  }

  // Which of the waiting units go (v101, Aggressive and Cautious: P.sameType): often all of one type (the most numerous,
  // at least the tactic's minWave of it), so the wave keeps together; otherwise everyone waiting (they gather and
  // march at the slowest one's pace).
  _pickWave(idle) {
    const P = this.P, rng = this.units.rng, min = this.pushing ? P.pushSize[0] : P.minWave ?? AI.minWave;   // (a push keeps its numbers)
    if (!P.sameType) return idle;
    const byType = new Map();
    for (const u of idle) byType.set(u.type, [...(byType.get(u.type) || []), u]);
    const big = [...byType.values()].filter(l => l.length >= min).sort((a, b) => b.length - a.length);
    return big.length && rng() < P.sameType ? big[0] : idle;
  }
  // The capture point it owns where a wave gathers before it attacks (v101, P.assemble): the one nearest the target,
  // at least P.assembleMin from it. Null: none (the usual staging point).
  _assembly(dest) {
    const m = this.match, P = this.P;
    if (!P.assemble) return null;
    const pts = m.points.filter(p => p.owner === this.team && this.d2(p, dest) >= P.assembleMin)
      .sort((a, b) => this.d2(a, dest) - this.d2(b, dest));
    return pts.length ? this._ground(pts[0].x, pts[0].z) : null;
  }

  // ---------- the Insectoids' strategies (v110) ----------
  // Waves by the strategy in force (P.insect): Rush, Bombardment or Divert (INSECT_TACTICS). this.waveWant: the size
  // the next wave waits for (picked at random in the strategy's range). At the Battle Value limit, with too few of the
  // strategy's units to go, everyone waiting goes for the front line instead (so it never sits capped).
  _insectWaves(mine) {
    const m = this.match, P = this.P, rng = this.units.rng;
    const idle = mine.filter(u => u.order === 'idle');
    const capped = m.bvLeft(this.team) < 2 || !this._canMakeAny();
    const of = k => idle.filter(u => u.type === k);
    const want = r => (this.waveWant ??= r[0] + Math.floor(rng() * (r[1] - r[0] + 1)));
    let groups = null;
    if (P.insect === 'rush') {
      const dr = of('idrone'), need = capped ? Math.min(P.cappedDrones, want(P.drones)) : want(P.drones);
      if (dr.length >= need) {
        const go = [...dr.slice(0, Math.max(need, Math.min(dr.length, P.drones[1]))), ...of('ibuller').slice(0, P.bullers)];
        const dest = this._frontDest();
        groups = [{ units: go, dest, stage: this._jumpOff(dest), kind: 'front' }];
      }
    } else if (P.insect === 'bombard') {
      const as = of('iassault'), need = capped ? Math.min(P.cappedAssaults, want(P.assaults)) : want(P.assaults);
      if (as.length >= need) {
        const go = [...as.slice(0, Math.max(need, Math.min(as.length, P.assaults[1]))), ...of('ibuller').slice(0, P.bullers), ...of('ibomber').slice(0, P.bombers || 0)];   // (Bombers: v119)
        const dest = this._frontDest();
        groups = [{ units: go, dest, stage: this._jumpOff(dest), kind: 'front', standOff: true }];
      }
    } else if (P.insect === 'divert') {
      const need = capped ? Math.min(P.cappedSize, want(P.size)) : want(P.size);
      if (idle.length >= need) {
        // The slower units hold the front; the faster ones sneak round.
        const go = idle.slice().sort((a, b) => this._speed(a) - this._speed(b)).slice(0, Math.max(need, Math.min(idle.length, P.size[1])));
        const nf = go.length < 2 ? go.length : Math.min(go.length - 1, Math.max(1, Math.round(go.length * P.front)));
        const front = go.slice(0, nf), sneak = go.slice(nf);
        const fd = this._frontDest(), bd = this._baseDest();
        groups = [{ units: front, dest: fd, stage: this._jumpOff(fd), kind: 'front' }];
        if (sneak.length) groups.push({ units: sneak, dest: bd, stage: this._sneakPoint(bd), kind: 'base', sneak: true });
      }
    }
    // (Capped, with not enough of what the strategy wants: everyone waiting goes for the front line.)
    if (!groups && capped && idle.length >= (P.cappedSize ?? 5)) {
      const dest = this._frontDest();
      groups = [{ units: idle, dest, stage: this._jumpOff(dest), kind: 'front' }];
    }
    if (!groups) return;
    const wave = this.wave, U = this.units;
    for (const G of groups) {
      const st = G.stage || this._ground(G.dest.x, G.dest.z) || G.dest;
      const g = { id: this.nextGroup++, wave, x: G.dest.x, z: G.dest.z, kind: G.kind, legs: [{ x: st.x, z: st.z }], leg: 0, t: 0, ready: false,
        at: 'jump', wait: G.sneak ? 120 : 60, standOff: !!G.standOff, sneak: !!G.sneak, tactic: P.insect };
      this.groups.push(g);
      for (const u of G.units) {
        u.aiRole = 'wave'; u.waveG = g.id; u.stageTry = 0; u.stageT = null; u.standOff = false;
        if (u.defend) U.defend([u], false);
      }
      U.order(G.units, G.sneak ? 'move' : 'amove', st.x, st.z);
      this.events.push({ type: 'wave', tactic: P.insect, target: G.kind === 'base' ? 'base' : 'point', x: G.dest.x, z: G.dest.z, size: G.units.length,
        jump: { x: st.x, z: st.z }, sneak: !!G.sneak, types: [...new Set(G.units.map(u => u.type))] });
    }
    this.wave++;
    this.lastWave = m.time;
    this.waveWant = null;
  }
  // The player's front line: their capture point nearest this HQ, else a point nobody holds, else their buildings, HQ.
  _frontDest() {
    const m = this.match, me = m.teams[this.team].hq, foe = 1 - this.team, U = this.units;
    const near = list => list.sort((a, b) => this.d2(a, me) - this.d2(b, me))[0];
    return near(m.points.filter(p => p.owner === foe)) || near(m.points.filter(p => p.owner == null))
      || near(U.structures.filter(h => h.alive && h.team === foe && !h.isHQ)) || this._foeHQ() || this._foeGuess();
  }
  // The player's base: their buildings round their HQ (within AI.baseRadius; producers first: Mech Lab, Barracks,
  // Research Lab, then the rest, nearest this HQ first), else the HQ itself.
  _baseDest() {
    const m = this.match, me = m.teams[this.team].hq, foe = 1 - this.team, home = this._foeHQ() || this._foeGuess();
    const near = this.units.structures.filter(h => h.alive && h.team === foe && !h.isHQ && this.d2(h, home) < (AI.baseRadius ?? 60))
      .sort((a, b) => (a.t.unarmed ? 0 : 1) - (b.t.unarmed ? 0 : 1) || this.d2(a, me) - this.d2(b, me));
    return near[0] || home;
  }
  // The player's armed units and structures, each with its reach and sight.
  _foes() {
    const foe = 1 - this.team;
    return [...this.units.list, ...this.units.structures].filter(f => f.alive && f.team === foe && !f.t.unarmed && f.weapons)
      .map(f => ({ x: f.x, z: f.z, reach: reach(f), sight: f.t.sight || 0 }));
  }
  // A jump-off point for an attack on dest: on the way from this side's rally point, as near dest as it can be while
  // out of range of every player weapon (each one's own reach, + INSECT_MIXED.jumpMargin and a unit's width).
  _jumpOff(dest) {
    const from = this._rally(), foes = this._foes(), margin = INSECT_MIXED.jumpMargin + 3;
    let dx = from.x - dest.x, dz = from.z - dest.z;
    const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    for (let d = 8; d < L; d += 3) {
      const p = this._ground(dest.x + dx * d, dest.z + dz * d);
      if (p && foes.every(f => Math.hypot(f.x - p.x, f.z - p.z) > f.reach + margin)) return { x: p.x, z: p.z };
    }
    return { x: from.x, z: from.z };
  }
  // Where the sneaking part of a Divert goes first: off to one side of the line from this HQ to the player's base, as
  // far from the player's units' sight as it can be (the side and the spot that keep it most hidden).
  _sneakPoint(dest) {
    const me = this.match.teams[this.team].hq, foes = this._foes(), P = this.P;
    let dx = dest.x - me.x, dz = dest.z - me.z;
    const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    let best = null, bestS = -Infinity;
    for (const f of [0.65, 0.75, 0.55])
      for (const side of [1, -1])
        for (const off of [0.36, 0.28, 0.2]) {
          const w = off * MAP_W;
          const p = this._ground(me.x + dx * L * f + dz * side * w, me.z + dz * L * f - dx * side * w);
          if (!p) continue;
          const hid = foes.length ? Math.min(...foes.map(e => Math.hypot(e.x - p.x, e.z - p.z) - e.sight)) : 99;
          const sc = Math.min(hid, P.sneakMargin ?? 10) + off * 10;     // (hidden enough, then further out to the side)
          if (sc > bestS) { bestS = sc; best = p; }
        }
    return best ? { x: best.x, z: best.z } : this._ground(dest.x, dest.z);
  }

  // ---------- formations ----------
  // Where units wait for the next wave: AI.rallyDist from the HQ, off to one side (clear of the turrets and trenches
  // in front of it, and of its other buildings). Looked for again every 20 s.
  _rally() {
    const m = this.match, me = m.teams[this.team].hq;
    if (this.rallyPt && m.time - this.rallyPt.t < 20) return this.rallyPt;
    const clear = p => p && !this.units.structures.some(h => h.alive && h.team === this.team && !h.isHQ && this.d2(h, p) < 14)
      && !this.trenchSpots.some(t => this.d2(t, p) < 14)
      && this._walkable(p);
    let best = null;
    for (const a of [1.4, -1.4, 1.9, -1.9, 1.0, -1.0, 2.4, -2.4]) {
      const p = this._ground(me.x + Math.sin(me.yaw + a) * AI.rallyDist, me.z + Math.cos(me.yaw + a) * AI.rallyDist);
      if (clear(p)) { best = p; break; }
      if (!best && p && this._walkable(p)) best = p;
    }
    best ||= { x: me.x, z: me.z };
    this.rallyPt = { x: best.x, z: best.z, t: m.time };
    return this.rallyPt;
  }
  // Can units walk to p from beside the HQ by a short way? (A rally point across a river from the HQ, say, would
  // send everyone waiting for a wave the long way round, and back again.)
  _walkable(p) {
    const nav = this.world.nav, F = this.units.movers?.finder, me = this.match.teams[this.team].hq;
    if (!nav || !F) return true;
    const s = nav.nearestPassable(2, me.x, me.z, 20);
    if (!s) return true;
    const path = F.find(2, s.x, s.z, p.x, p.z);
    if (!path || !path.reached) return false;
    let len = 0;
    for (let i = 1; i < path.points.length; i++) len += Math.hypot(path.points[i].x - path.points[i - 1].x, path.points[i].z - path.points[i - 1].z);
    return len <= Math.hypot(p.x - s.x, p.z - s.z) * 1.6 + 10;
  }
  // A spot on the map that every unit can stand on, near (x, z).
  _ground(x, z) {
    const h = MAP_SIZE / 2 - 10, hx = MAP_W / 2 - 10;   // (a Long map's strip, v104)
    x = Math.max(-hx, Math.min(hx, x)); z = Math.max(-h, Math.min(h, z));
    const nav = this.world.nav;
    return nav ? nav.nearestPassable(2, x, z, 6) : { x, z };
  }
  // Split a wave into groups: one head-on, one or two from the flanks. Each forms up at its own staging point first.
  _launch(units, dest, kind) {
    const U = this.units, rally = this._rally();
    // (Aggressive / Cautious: one group, gathered at its own capture point nearest the target first.)
    const at = this._assembly(dest);
    if (at) {
      const g = { id: this.nextGroup++, wave: this.wave, x: dest.x, z: dest.z, kind, legs: [{ x: at.x, z: at.z }], leg: 0, t: 0, ready: false,
        at: 'point', wait: this.P.assembleWait };
      this.groups.push(g);
      for (const u of units) {
        u.aiRole = 'wave'; u.waveG = g.id; u.stageTry = 0; u.stageT = null;
        if (u.defend) U.defend([u], false);
      }
      U.order(units, 'move', at.x, at.z);
      return 1;
    }
    const n = units.length >= AI.split[1] ? 3 : units.length >= AI.split[0] ? 2 : 1;
    let dx = dest.x - rally.x, dz = dest.z - rally.z;
    const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    const back = Math.min(AI.stageDist, L * 0.6);
    // Staging points: head-on, then left and right of the line to the target (closer in, swung out to the side).
    const stages = [this._ground(dest.x - dx * back, dest.z - dz * back)];
    for (const side of [1, -1]) {
      if (stages.length >= n) break;
      const f = Math.min(AI.flankDist, L * 0.7);
      stages.push(this._ground(dest.x - dx * back * 0.4 + dz * side * f, dest.z - dz * back * 0.4 - dx * side * f));
    }
    const legs = stages.filter(Boolean);
    if (!legs.length) legs.push({ x: dest.x, z: dest.z });
    // Each group gets a fair share of the strong and the weak (dealt out, most costly first).
    const sorted = units.slice().sort((a, b) => (b.t.cost || 0) - (a.t.cost || 0));
    const wave = this.wave;
    legs.forEach((st, k) => {
      const g = { id: this.nextGroup++, wave, x: dest.x, z: dest.z, kind, legs: [{ x: st.x, z: st.z }], leg: 0, t: 0, ready: false };
      const mine = sorted.filter((_, i) => i % legs.length === k);
      if (!mine.length) return;
      this.groups.push(g);
      for (const u of mine) {
        u.aiRole = 'wave'; u.waveG = g.id; u.stageTry = 0; u.stageT = null;
        if (u.defend) U.defend([u], false);
      }
      U.order(mine, 'amove', st.x, st.z);
    });
    return legs.length;
  }
  // Marching together: the group keeps to its slowest unit's pace, and units well ahead of its rear (nearer the
  // target by more than 2 x AI.keepUp) slow to half that, so the group closes up on its last units. (A straggler far
  // behind, more than 40 from the middle, doesn't hold the rest up.)
  _pace(g) {
    const slow = Math.min(...g.units.map(u => this._speed(u)));
    const dist = u => Math.hypot(u.x - g.x, u.z - g.z);
    const ds = g.units.map(dist).sort((a, b) => a - b), mid = ds[ds.length >> 1];
    const rear = Math.max(...ds.filter(d => d <= mid + 40));
    for (const u of g.units) {
      if (!u.mover) continue;
      const gap = rear - dist(u);
      u.mover.pace = gap > AI.keepUp * 2 ? slow * 0.5 : gap > AI.keepUp ? slow : null;
    }
  }
  // Groups on the move: form up at the staging point, wait for the wave's other groups, then attack together at the
  // slowest member's pace; done once they have stopped at the target (or taken too long).
  _groupsStep(all) {
    const U = this.units, m = this.match;
    const members = g => all.filter(u => u.aiRole === 'wave' && u.waveG === g.id);
    const release = list => { for (const u of list) { u.aiRole = null; u.waveG = null; u.standOff = false; if (u.mover) u.mover.pace = null; } };
    for (const g of this.groups) {
      g.units = members(g);
      // (v110: a Bombardment's Insectoid Assaults, the units with guns, stand off at their Pulse Lasers' range.)
      for (const u of g.units) u.standOff = !!g.standOff && u.weapons.some(wi => !wi.w.melee);
      g.t += AI.think;
      if (g.leg === 0) {
        const st = g.legs[0];
        // (Anyone who stopped short of it, e.g. after a fight on the way, carries on to it: twice more at most, 10 s
        // apart; after that it counts as there, as near as it can get.)
        for (const u of g.units) {
          if (u.order !== 'idle' || this.d2(u, st) <= AI.stageRadius || (u.stageTry || 0) >= 2 || m.time - (u.stageT || -99) < 10) continue;
          u.stageTry = (u.stageTry || 0) + 1; u.stageT = m.time;
          U.order([u], g.sneak ? 'move' : 'amove', st.x, st.z);     // (sneaking round: on, not stopping to fight)
        }
        const there = g.units.filter(u => this.d2(u, st) < AI.stageRadius || (u.order === 'idle' && (u.stageTry || 0) >= 2)).length;
        if (!g.ready && (there >= Math.ceil(g.units.length * AI.formShare) || g.t > (g.wait ?? AI.stageWait))) { g.ready = true; g.readyT = 0; }
        if (g.ready) g.readyT += AI.think;
      } else {
        this._pace(g);
      }
    }
    this.groups = this.groups.filter(g => g.units.length);
    // A wave whose groups are all formed up (or one that has waited long enough for the others) attacks.
    for (const w of new Set(this.groups.map(g => g.wave))) {
      const gs = this.groups.filter(g => g.wave === w && g.leg === 0);
      if (!gs.length || !gs.some(g => g.ready)) continue;
      if (!gs.every(g => g.ready) && !gs.some(g => g.readyT > AI.syncWait)) continue;
      for (const g of gs) {
        // (Gathered at its own capture point: a unit that hasn't got there stays behind for the next wave, rather than
        // trailing in alone after the rest.)
        if (g.at === 'point' || g.at === 'jump') {
          const st = g.legs[0], late = g.units.filter(u => this.d2(u, st) > AI.stageRadius * 1.5);
          if (late.length < g.units.length) { release(late); g.units = g.units.filter(u => !late.includes(u)); }
        }
        g.leg = 1; g.t = 0;
        g.breach = this.units.rng() < (this.P.breachChance ?? AI.breachChance);     // (v126: this one breaks through walls)
        this._pace(g);
        if (g.units.some(u => u.defend)) U.defend(g.units.filter(u => u.defend), false);
        U.order(g.units, 'amove', g.x, g.z);
      }
    }
    for (const g of this.groups) if (g.leg === 1) this._breach(g);
    // Attacking: done when every unit has stopped (at the target, or fought its way there), or after AI.waveGiveUp.
    this.groups = this.groups.filter(g => {
      if (g.leg !== 1) return true;
      if (g.t > AI.waveGiveUp || g.units.every(u => u.order === 'idle')) { release(g.units); return false; }
      return true;
    });
    for (const g of this.groups) delete g.units;
  }

  // ---------- breaching walls (v126) ----------
  // A group out to breach (g.breach) that finds a wall of the other side's across its way (the line from its middle
  // to its target, within AI.breachLook) fires at the wall segment there (Target Ground on it) until it falls, then
  // attack-moves on through the gap. Most groups don't: they go round (the path finder does that). g.bw: the wall
  // segment it is breaching ({ i: piece index, x, z, t: seconds at it }); after AI.breachGiveUp it gives up and goes
  // round, and breaches no more.
  _breach(g) {
    const U = this.units, B = U.world?.buildings, nav = U.world?.nav;
    if (!B || !g.units.length) return;
    const shooters = g.units.filter(u => !u.t.unarmed);
    if (g.bw) {
      const bw = g.bw, p = B.pieces[bw.i];
      bw.t += AI.think;
      // The hole must be wide enough for the group's biggest unit: while the ground where the line crossed the wall
      // is still closed to it, the next standing segment of that wall nearest there is shot down too.
      if (!p?.alive) {
        const cls = Math.max(...g.units.map(u => u.t.cls ?? 0));
        const open = !nav || nav.passable(cls, bw.cx, bw.cz);
        const next = open ? -1 : this._nextSeg(bw);
        if (next >= 0) { bw.i = next; this._aimAt(shooters, bw); return; }
        this.events.push({ type: 'breached', x: bw.cx, z: bw.cz, team: bw.team });
        g.bw = null;
        U.order(shooters, 'amove', g.x, g.z);
        return;
      }
      if (bw.t > AI.breachGiveUp) {
        this.events.push({ type: 'breachFailed', x: bw.cx, z: bw.cz, team: bw.team });
        g.bw = null; g.breach = false;
        U.order(shooters, 'amove', g.x, g.z);
        return;
      }
      // (Anyone who has stopped, or come along late, joins in.)
      const idle = shooters.filter(u => u.order === 'idle' || u.order === 'amove');
      if (idle.length) this._aimAt(idle, bw);
      return;
    }
    if (!g.breach || !shooters.length) return;
    const cx = g.units.reduce((a, u) => a + u.x, 0) / g.units.length, cz = g.units.reduce((a, u) => a + u.z, 0) / g.units.length;
    const hit = this._wallAcross(cx, cz, g.x, g.z);
    if (!hit) return;
    g.bw = { ...hit, t: 0 };
    this.events.push({ type: 'breach', x: hit.cx, z: hit.cz, size: shooters.length, team: hit.team });
    this._aimAt(shooters, g.bw);
  }
  // Fire at the segment bw.i: at the foot of its near face (the group's side, bw.nx / nz), so the wall itself doesn't
  // hide the spot from direct fire; a shot there blasts the segment.
  _aimAt(units, bw) {
    const p = this.units.world.buildings.pieces[bw.i], off = p.sz / 2 + 0.5;
    this.units.attackGround(units, p.px + bw.nx * off, p.pz + bw.nz * off);
  }
  // The standing segment of the wall being breached nearest the breach (within 8), or -1.
  _nextSeg(bw) {
    const B = this.units.world.buildings, b = B.list[bw.b];
    let best = -1, bd = 8;
    for (let i = b.first; i < b.first + b.count; i++) {
      const p = B.pieces[i];
      if (!p.alive || p.kind !== 'wallseg') continue;
      const d = Math.hypot(p.px - bw.cx, p.pz - bw.cz);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  // The first standing wall segment of another side's wall across the line from (ax, az) toward (bx, bz), within
  // AI.breachLook: { i, b, cx, cz, nx, nz, team } (its piece index, the wall's building index, where the line
  // crosses, the wall's normal toward (ax, az), the wall's side), or null. A gap in the wall where the line crosses: null.
  _wallAcross(ax, az, bx, bz) {
    const B = this.units.world.buildings;
    let ux = bx - ax, uz = bz - az;
    const L = Math.min(Math.hypot(ux, uz), AI.breachLook);
    if (L < 1) return null;
    const l0 = Math.hypot(ux, uz); ux /= l0; uz /= l0;
    let best = null, bt = Infinity;
    for (const b of B.list) {
      const d = b.def;
      if (d.type !== 'wall' || d.team === this.team) continue;
      const len = d.len || BUILD.wall.len, wx = Math.cos(d.rot || 0), wz = -Math.sin(d.rot || 0);
      // Where the line crosses the wall's line: a + t u = w0 + s w, |s| <= len / 2, 0 < t < L.
      const den = ux * wz - uz * wx;
      if (Math.abs(den) < 1e-6) continue;
      const qx = d.x - ax, qz = d.z - az;
      const t = (qx * wz - qz * wx) / den, sp = (qx * uz - qz * ux) / den;
      if (t <= 0 || t >= L || Math.abs(sp) > len / 2 + 0.5 || t >= bt) continue;
      const x = ax + ux * t, z = az + uz * t;
      // The standing segment there (not a tower: they are the strong points), if any.
      let pi = -1, pd = Infinity;
      for (let i = b.first; i < b.first + b.count; i++) {
        const p = B.pieces[i];
        if (!p.alive || p.kind !== 'wallseg') continue;
        const dd = Math.hypot(p.px - x, p.pz - z);
        if (dd < p.sx / 2 + 0.6 && dd < pd) { pd = dd; pi = i; }
      }
      if (pi < 0) continue;
      bt = t;
      const side = Math.sign(-wz * (ax - d.x) + wx * (az - d.z)) || 1;      // (the wall's normal, (-wz, wx), toward the group)
      best = { i: pi, b: B.list.indexOf(b), cx: x, cz: z, nx: -wz * side, nz: wx * side, team: d.team ?? null };
    }
    return best;
  }

  // ---------- expansion: take every capture point ----------
  // Capture points it doesn't hold, nearest first, with how many units each wants.
  _unclaimed(all) {
    const m = this.match, me = m.teams[this.team].hq;
    return m.points.filter(p => p.owner !== this.team).sort((a, b) => this.d2(a, me) - this.d2(b, me))
      .filter(p => all.filter(u => u.aiRole === 'expand' && u.expandPoint === p.index).length < (p.owner === null ? this.P.expanders ?? AI.expanders : AI.expandersHeld));
  }
  _expand(all) {
    const m = this.match, U = this.units;
    // Done (the point is its own), lost, or taking too long: back to the pool (holding the point it took).
    for (const u of all.filter(u => u.aiRole === 'expand')) {
      const p = m.points[u.expandPoint];
      u.expandT = (u.expandT || 0) + AI.think;
      if (!p || p.owner === this.team || u.expandT > AI.expandGiveUp || (u.order === 'idle' && this.d2(u, p) > 14)) { u.aiRole = null; u.expandPoint = null; u.expandT = 0; }
    }
    let count = all.filter(u => u.aiRole === 'expand').length;
    for (const p of this._unclaimed(all)) {
      if (count >= (this.P.expandMax ?? AI.expandMax)) break;
      const want = (p.owner === null ? this.P.expanders ?? AI.expanders : AI.expandersHeld) - all.filter(u => u.aiRole === 'expand' && u.expandPoint === p.index).length;
      // Idle pool units (and ones gathering at home), fastest and nearest first; no deployed guns.
      const pick = all.filter(u => !u.aiRole && (u.order === 'idle' || u.order === 'move') && !u.t.deploy)
        .sort((a, b) => (this._speed(b) - this._speed(a)) * 20 + this.d2(a, p) - this.d2(b, p));
      for (const u of pick.slice(0, Math.max(0, want))) {
        u.aiRole = 'expand'; u.expandPoint = p.index; u.expandT = 0;
        if (u.defend) U.defend([u], false);
        U.order([u], 'amove', p.x + (U.rng() - 0.5) * 4, p.z + (U.rng() - 0.5) * 4);
        count++;
      }
    }
  }

  _speed(u) { return (MOVE.speeds?.[u.t.cls] ?? 1) * (u.t.speed || 1); }

  // ---------- ranking up: the finishing blow goes to the unit nearest its next rank ----------
  _finish(all) {
    const U = this.units, top = RANK.kills.length;
    const prey = U.list.filter(e => e.alive && e.team !== this.team && !e.isStructure && !isBridge(e) && e.garrison == null && e.hp < e.maxHp * AI.finishHp);
    for (const e of prey) {
      // Its units that can hit it (in reach, not on another job), and can still rank up.
      const can = all.filter(u => (!u.aiRole || u.aiRole === 'expand') && (u.rank || 0) < top && !u.holdFire && !u.t.unarmed
        && (u.order === 'idle' || u.order === 'amove' || u.order === 'move') && !(u.t.deploy && u.deploy < 1) && this.d2(u, e) <= reach(u));
      if (!can.length || can.some(u => u.attackTarget === e)) continue;
      const need = u => { const next = RANK.kills[u.rank || 0]; return next - (u.kills || 0); };
      can.sort((a, b) => need(a) - need(b));
      U.attack([can[0]], e);
    }
  }

  // Where its units gather to be repaired: in front of the HQ.
  _home() {
    const me = this.match.teams[this.team].hq, f = HQ_TYPE.radius + 9;
    return { x: me.x + Math.sin(me.yaw) * f, z: me.z + Math.cos(me.yaw) * f };
  }

  // ---------- retreat and repair ----------
  // (Enemy Tactics: P.retreat false, never; else in the red, P.retreat, ranked units at P.retreatRanked.)
  _retreats(all) {
    const home = this._home(), U = this.units, P = this.P;
    if (!P.retreat) { for (const u of all) if (u.aiRole === 'retreat') u.aiRole = null; return; }
    for (const u of all) {
      const frac = u.hp / u.maxHp, ranked = (u.rank || 0) >= 1;   // (veterans are kept alive)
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
      if (frac < (ranked ? P.retreatRanked : P.retreat)) {
        if (u.aiRole === 'guard') this._freeGuard(u);
        u.aiRole = 'retreat'; u.retreatT = 0; u.expandPoint = null;
        this._conceal(u, false);
        if (u.t.deploy) U.deploy([u], false);
        if (u.t.infantry) U.resupply([u]); else U.order([u], 'move', home.x + (U.rng() - 0.5) * 8, home.z + (U.rng() - 0.5) * 8);
      }
    }
  }

  // ---------- the base: Engineers, buildings, defences, repairs ----------
  // Research (v86): with a Research Lab and power to spare (AI.researchSpare over the price), one upgrade at a time,
  // picked at random among those not done: Infantry squad size, a mech's weapons or engine.
  _research() {
    const m = this.match, T = m.teams[this.team];
    if (m.queued(this.team, true).some(k => RESEARCH[k]) || !m.producersOf(this.team, 'reslab').length) return;
    const left = RESEARCH_KEYS.filter(id => !RESEARCH[id].unlock && m.allows(this.team, RESEARCH[id].unit) && !researched(this.team, id) && T.credits >= RESEARCH[id].cost + AI.researchSpare);
    if (left.length) m.research(this.team, left[Math.floor(this.units.rng() * left.length)]);
  }

  _base() {
    this._research();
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
    let saving = false;
    for (const kind of ['mechlab', 'barracks'].filter(k => this.F.buildings.includes(k))) {
      if (has(kind)) continue;
      if (T.credits < BUILD[kind].cost) { saving = true; break; }   // save up for it first (_reserve), still mending
      const site = this._site(kind);
      if (!site) continue;
      const who = free.length ? free : builders;
      const r = C.order(who.slice(0, 1), [site]);
      if (r.jobs.length) return;
    }
    // A Research Lab (v86) once both stand and its army is going, with power to spare.
    const army = this.units.list.filter(u => u.alive && u.team === this.team && !u.t.unarmed).length;
    if (!saving && free.length && this.F.buildings.includes('reslab') && !has('reslab') && !C.missing('reslab', this.team).length && army >= AI.researchArmy && T.credits >= BUILD.reslab.cost + AI.saveFor) {
      const site = this._site('reslab');
      if (site && C.order(free.slice(0, 1), [site]).jobs.length) return;
    }
    // Then always a turret on each yellow pad by the HQ (power is kept back for them: _reserve).
    if (free.length && !saving && this.F.turrets) {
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
    // Then any of its units, turrets or buildings that is hurt near the base: retreating ones first, then veterans
    // and the most costly.
    const home = this._home();
    const hurt = [...this.units.list, ...this.units.structures].filter(u => u.alive && u.team === this.team && !u.isHQ && !u.t?.infantry && !u.jobs
      && (u.built ?? 1) >= 1 && u.hp < u.maxHp * (u.aiRole === 'retreat' ? 1 : AI.repairAt) && this.d2(u, u.aiRole === 'retreat' ? home : me) < (u.aiRole === 'retreat' ? 25 : AI.repairRadius))
      .sort((a, b) => (b.aiRole === 'retreat') - (a.aiRole === 'retreat') || (b.rank || 0) - (a.rank || 0) || (b.t.cost || 0) - (a.t.cost || 0));
    if (hurt.length) {
      const busy = builders.filter(b => b.order === 'repair' && b.repairTarget?.alive);
      const idleB = builders.filter(b => !busy.includes(b) && (b.order === 'idle' || b.order === 'build'));
      const target = hurt.find(h => !busy.some(b => b.repairTarget === h));
      if (idleB.length && target) { C.repair(idleB.slice(0, 1), target); free = free.filter(b => b !== idleB[0]); }
    }
    if (!free.length || saving) return;
    this._defences(free[0]);
  }

  // Defences, one thing at a time with a free Engineer: HQ pad turrets, turrets in front of the HQ, trenches.
  _defences(builder) {
    const m = this.match, T = m.teams[this.team], C = this.construction, me = T.hq;
    if (!this.F.turrets || !this.units.structures.some(h => h.alive && h.team === this.team && h.type === 'mechlab' && h.built >= 1)) return;
    const spare = T.credits - AI.saveFor;                          // (keep some power for units)
    const order = plan => C.order([builder], [plan]).jobs.length > 0;
    // 1. A turret on each yellow pad by the HQ (no Battle Value).
    for (const q of this._pads()) {
      const p = C.plan('turret', q.x, q.z, null, null, 0, this.team)[0];
      if (p.pad && p.ok) { if (spare >= BUILD.turret.cost && order(p)) return; return; }
    }
    // (Defensive: the capture points it holds come first.)
    if (this.P.fortify && this._fortify(builder, spare)) return;
    if (!this.P.defences) return;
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
  // Power kept back from making units: the Barracks once the Mech Lab is started (and AI.claimFirst units made); both HQ pad turrets (once its Mech Lab
  // and Barracks are started); then, once it
  // has AI.armyFirst units, one turret's worth while it still wants turrets in front of the HQ, or a trench section.
  _reserve() {
    const C = this.construction;
    if (!C) return 0;
    const started = kind => this.units.structures.some(h => h.alive && h.team === this.team && h.type === kind) || C.jobs.some(j => !j.done && j.team === this.team && j.kind === kind);
    if (!started('mechlab')) return 0;
    const army = this.units.list.filter(u => u.alive && u.team === this.team && !u.t.unarmed).length;
    // (Its Mech Lab is started: two Light Mechs first, to go and claim capture points, then the Barracks.)
    if (!this.F.turrets) return 0;                                  // (the Insectoids: nothing to save up for once the Mech Lab is going)
    if (!started('barracks')) return army + this.match.teams[this.team].queue.filter(k => k !== 'builder').length >= AI.claimFirst ? BUILD.barracks.cost : 0;
    const pads = this._pads().filter(q => { const p = C.plan('turret', q.x, q.z, null, null, 0, this.team)[0]; return p.pad && p.ok; }).length;
    if (pads) return pads * BUILD.turret.cost;
    // (The rest of its defences only once it has a small army: its first wave isn't held up by them.)
    if (army < AI.armyFirst || !this.P.defences) return 0;
    if (this.P.fortify && this._fortsOwed()) return BUILD.turret.cost + AI.saveFor;
    if (this._turretsOwed() && this.match.bvLeft(this.team) >= 1) return BUILD.turret.cost + AI.saveFor;
    if (this.trenchSpots.length < AI.trenches) return BUILD.trench.cost + AI.saveFor;
    return 0;
  }

  // Defensive: does a capture point it holds still lack its fort (turret, trench or foxholes)?
  _fortsOwed() {
    const F = this.P.fort, m = this.match;
    return m.points.some(p => p.owner === this.team && (this.fortSpots.filter(t => t.pt === p.index).length < F.trench + F.foxholes
      || this.units.structures.filter(h => h.alive && h.team === this.team && h.type === 'turret' && this.d2(h, p) < F.dist + 8).length < F.turrets));
  }
  // How many of the turrets it wants in front of its HQ are neither built nor started.
  _turretsOwed() {
    const me = this.match.teams[this.team].hq, C = this.construction;
    if (!C || !this.F.turrets) return 0;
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
    const U = this.units, P = this.P, m = this.match;
    // Slots: { x, z, inf (Infantry only: a foxhole), fort (at a capture point: Defensive) }. Defensive forts first
    // (foxholes, then trenches at the points it holds), then the trenches by its HQ.
    const slots = [];
    const trenchSlots = (t, fort) => { for (const k of [-1, 1]) slots.push({ x: t.x + (t.bx - t.ax) / 10 * 2.5 * k, z: t.z + (t.bz - t.az) / 10 * 2.5 * k, fort }); };
    if (P.fortify) {
      const held = this.fortSpots.filter(t => t.job?.done && m.points[t.pt]?.owner === this.team);
      for (const t of held) if (t.kind === 'foxhole') slots.push({ x: t.x, z: t.z, inf: true, fort: true });
      for (const t of held) if (t.kind === 'trench' && this._dug(t)) trenchSlots(t, true);
    }
    // Each dug section takes up to two guards (one at each side of its middle).
    for (const t of this.trenchSpots.filter(t => t.job?.done && this._dug(t))) trenchSlots(t, false);
    const same = (a, b) => a && b && Math.hypot(a.x - b.x, a.z - b.z) < 1;
    // (A guard whose slot is gone, e.g. its capture point was lost: back to the pool.)
    for (const g of all) if (g.aiRole === 'guard' && g.guardSlot && !slots.some(s => same(s, g.guardSlot))) {
      g.aiRole = null; g.guardSlot = null;
      if (g.defend) U.defend([g], false);
    }
    // (One guard per `perGuard` units in its army: a small army goes out in the waves.)
    const want = Math.min(P.guards ?? AI.guards, slots.length, Math.floor(all.length / (P.perGuard ?? AI.perGuard)));
    const guards = all.filter(u => u.aiRole === 'guard');
    // Fill empty slots from the pool's idle units (Infantry first, then sturdy ones; no Artillery or Heavy Mechs).
    if (guards.length < want) {
      const free = slots.filter(s => !guards.some(g => same(g.guardSlot, s)));
      const rank = u => (u.t.infantry ? 2 : u.type === 'assault' || u.type === 'medium' || u.type === 'gtank' ? 1 : 0);
      const pick = all.filter(u => !u.aiRole && u.order === 'idle' && !u.t.deploy && !anyIndirect(u)).sort((a, b) => rank(b) - rank(a));
      for (const s of free) {
        if (guards.length >= want) break;
        const i = pick.findIndex(u => !s.inf || u.t.infantry);
        if (i < 0) continue;
        const u = pick.splice(i, 1)[0];
        u.aiRole = 'guard'; u.guardSlot = s;
        U.order([u], 'move', s.x, s.z);
        guards.push(u);
      }
    }
    // In place: crouch (Defend) in the trench. Pushed off it: back to the slot.
    for (const g of guards) {
      if (!g.guardSlot) { g.aiRole = null; continue; }
      const d = Math.hypot(g.x - g.guardSlot.x, g.z - g.guardSlot.z);
      if (g.defend || g.order !== 'idle' || g.mover?.state !== 'idle') continue;
      // (Short of the slot, crowded off it: a few more tries, then it crouches where it is.)
      if (d < 2.5 || (d < 4 && (g.guardTry || 0) >= 3)) { U.defend([g], true); g.guardTry = 0; }
      else { g.guardTry = (g.guardTry || 0) + 1; U.order([g], 'move', g.guardSlot.x, g.guardSlot.z); }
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
      if (u.aiRole || count >= AI.maxAmbush || !this.P.ambush) continue;
      // (Mechs hide only once it has an army: its first mechs go and take the capture points.)
      const chance = u.t.infantry ? AI.ambushChance : (u.type === 'scout' || u.type === 'medium') && all.length >= AI.perGuard * 2 ? AI.mechAmbush : 0;
      if (U.rng() >= chance) continue;
      if (this._hide(u)) count++;
    }
  }

  // Hiding (on) or opening up (off): Hold Fire, and Infantry in Ambush (hard to spot: Units.ambush).
  _conceal(u, on) { if (u.t.infantry) this.units.ambush([u], on); else this.units.holdFire([u], on); }

  // Send a unit into hiding near a capture point: Infantry into a building (else rubble), a mech into rubble or forest.
  _hide(u) {
    const U = this.units, m = this.match, me = m.teams[this.team].hq, them = this._foeSide();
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
