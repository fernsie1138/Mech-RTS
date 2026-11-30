// Enemy AI (CLAUDE.md §9), ported from the prototype. Pure: no three.js.
//   Base: keeps a Builder (or two once it is rich), which puts up a Mech Lab, then Barracks, beside the HQ (again if
//   they are destroyed) and mends the HQ when it is hurt. Only Builders come from the HQ, so without a Mech Lab it
//   can't make mechs.
//   Builds a mix of mechs and Infantry (more Assaults and Titans later in the match). It doesn't put Infantry in
//   buildings yet.
//   Defends: if player mechs come near its HQ, every idle mech and every mech near the base goes for them.
//   Attacks in waves: once enough mechs are waiting, they attack-move to the nearest capture point it doesn't hold
//   (sometimes the second nearest), and every third wave goes for the player's HQ. Waves grow by one each time.
import { AI, BUILD } from '../config.js';

export class EnemyAI {
  // construction: the Builders' Construction (without it, it can't put up buildings).
  constructor(match, team = 1, { construction = null } = {}) {
    this.match = match;
    this.construction = construction;
    this.units = match.units;
    this.team = team;
    this.timer = 2;
    this.wave = 0;
    this.waveSize = AI.firstWave;
    this.defending = false;
    this.events = [];                    // { type: 'wave', target: 'point' | 'hq', x, z, size }
  }

  step(dt) {
    const m = this.match, T = m.teams[this.team], me = T.hq, rng = this.units.rng;
    if (m.over || !me.alive) return;
    if ((this.timer -= dt) > 0) return;
    this.timer = AI.think;

    this._base();

    // Keep two units in the queues (of the kinds it has a building for).
    const queued = T.queue;
    if (queued.filter(k => k !== 'builder').length < 2 && (m.canMake(this.team, 'scout') || m.canMake(this.team, 'infantry'))) {
      const r = rng(), late = m.time > AI.lateGame;
      let pick = late ? (r < 0.15 ? 'scout' : r < 0.27 ? 'infantry' : r < 0.42 ? 'medium' : r < 0.65 ? 'assault' : r < 0.87 ? 'titan' : 'artillery')
        : (r < 0.3 ? 'scout' : r < 0.45 ? 'infantry' : r < 0.65 ? 'medium' : r < 0.88 ? 'assault' : 'titan');
      if (!m.canMake(this.team, pick)) pick = m.canMake(this.team, 'scout') ? 'scout' : 'infantry';
      const res = m.enqueue(this.team, pick);
      // At the Battle Value limit: something smaller, if it fits.
      if (res === 'bv') { for (const k of ['medium', 'infantry', 'scout']) if (k !== pick && m.enqueue(this.team, k) === true) break; }
      else if (res === 'poor' && rng() < 0.25) m.enqueue(this.team, m.canMake(this.team, 'scout') ? 'scout' : 'infantry');
    }

    // (Builders stay at home: they don't defend or go in waves.)
    const mine = this.units.list.filter(u => u.alive && u.team === this.team && !u.t.unarmed);
    const d2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

    // Defend the base.
    const intruder = this.units.list.find(u => u.alive && u.team !== this.team && d2(u, me) < AI.defendRadius);
    this.defending = !!intruder;
    if (intruder) {
      const near = mine.filter(u => u.order === 'idle' || d2(u, me) < AI.defendRadius + 13);
      const send = near.filter(u => u.order !== 'attack' && !(u.order === 'amove' && u.goal && d2(u.goal, intruder) < 8));
      if (send.length) this.units.order(send, 'amove', intruder.x, intruder.z);
      return;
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

  // The base: Builders, a Mech Lab and Barracks next to the HQ, and repairs.
  _base() {
    const m = this.match, T = m.teams[this.team], C = this.construction, me = T.hq;
    if (!C) return;
    const builders = this.units.list.filter(u => u.alive && u.team === this.team && u.jobs);
    const queuedB = T.queue.filter(k => k === 'builder').length;
    const want = T.credits > 900 && m.time > 120 ? 2 : 1;
    if (builders.length + queuedB < want) m.enqueue(this.team, 'builder');
    if (!builders.length) return;
    // What it has, or has started, of each building.
    const has = kind => this.units.structures.some(h => h.alive && h.team === this.team && h.type === kind)
      || C.jobs.some(j => !j.done && j.team === this.team && j.kind === kind);
    const free = builders.filter(u => u.order === 'idle' || (u.order === 'repair' && !u.repairTarget));
    for (const kind of ['mechlab', 'barracks']) {
      if (has(kind)) continue;
      if (T.credits < BUILD[kind].cost) return;                 // save up for it first
      const site = this._site(kind);
      if (!site) continue;
      const who = free.length ? free : builders;
      const r = C.order(who.slice(0, 1), [site]);
      if (r.jobs.length) return;
    }
    // A building left half-built (its Builder was busy or killed): back to work on it.
    const left = C.jobs.find(j => !j.done && j.team === this.team && !builders.some(u => u.jobs?.includes(j)));
    if (left && free.length) { C.assign(free, [left]); return; }
    // Mend the HQ when it is hurt.
    if (me.hp < me.maxHp * 0.75 && free.length) C.repair(free, me);
  }

  // A spot for a Mech Lab or Barracks within reach of the HQ: off to its sides and back (not where its units come out).
  _site(kind) {
    const C = this.construction, me = this.match.teams[this.team].hq;
    for (const d of [13, 16, 11, 18.5]) for (const a of [1.6, -1.6, 2.3, -2.3, 1.1, -1.1, Math.PI, 0.7, -0.7]) {
      const x = me.x + Math.sin(me.yaw + a) * d, z = me.z + Math.cos(me.yaw + a) * d;
      const p = C.plan(kind, x, z, null, null, 0, this.team)[0];
      if (p?.ok) return p;
    }
    return null;
  }
}
