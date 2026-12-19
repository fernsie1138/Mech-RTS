// A match (CLAUDE.md §9): credits and income, build queues, capture points, and winning or losing.
// Pure: no three.js. Team 0 is the player, team 1 the enemy.
//
// Income = baseIncome + pointIncome x capture points held, every second. Units are made by buildings (PRODUCER):
// the HQ makes Engineers, a Mech Lab mechs and Artillery, Barracks Infantry. Engineers put up Mech Labs and Barracks
// near their HQ. Each of these buildings has its own queue (h.queue, h.prog) and makes its units one at a time
// (paid when queued), sending them to a rally point in front of it; a new order goes to the one with the shortest
// queue. If one is destroyed, what was waiting in its queue is refunded. A capture point has a control
// value from -1 (enemy) to +1 (player): mechs of one side alone in the ring push it their way; when it reaches
// +-1 that side owns it, and it is neutral again once control crosses 0. Destroying the other HQ wins.
// Battle Value (BV): every mech and turret has one (bigger ones more). A side's mechs alive and queued, and its
// turrets (standing, being built, or ordered), may add up to bvStart + bvPerPoint x capture points held. Losing a
// point lowers the limit but takes nothing away: the side just can't build more until it is under the limit.
import { ECONOMY, CAPTURE, UNIT_TYPES, PRODUCER, HQ_TYPE, INSECT_HQ_TYPE, HOME_SHIP_TYPE, RESEARCH, DIFFICULTY, TACTICS, FACTIONS } from '../config.js';
import { researched, addResearch, clearResearch } from './research.js';
import { Hideout, startBuilding } from './hideout.js';

// A queue item: a unit type, or research (v86: RESEARCH, at a Research Lab). Its price and how long it takes.
const costOf = k => UNIT_TYPES[k]?.cost ?? RESEARCH[k]?.cost ?? 0;
const timeOf = k => UNIT_TYPES[k]?.build ?? RESEARCH[k]?.time ?? 1;

// Level the ground under an HQ's pad (HQ_TYPE.pad) to the height at the HQ, blending into the land round it, so the
// pad sits flat on a slope. (The match's own copy of the ground: the map file is never changed.) P: another HQ's pad
// (the Insectoids' hive stands on a levelled square under its arms, v118).
// The player's (team 0) is the home dropship (v130, HOME_SHIP_TYPE), whatever the faction (but the PFL: a hideout).
export const hqTypeOf = (faction, team = 1) => team === 0 ? HOME_SHIP_TYPE : faction === 'insectoid' ? INSECT_HQ_TYPE : HQ_TYPE;
export function levelPad(hf, x, z, yaw, P = HQ_TYPE.pad) {
  const h0 = hf.heightAt(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
  const cx = x + P.z * s, cz = z + P.z * c, R = P.half * Math.SQRT2 + P.blend;
  const { i0, i1, j0, j1 } = hf.rect(cx, cz, R);
  const a = yaw + P.turn, ca = Math.cos(a), sa = Math.sin(a);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = hf.wx(i) - cx, dz = hf.wz(j) - cz;
    const u = dx * ca - dz * sa, v = dx * sa + dz * ca;               // in the pad's own (turned) frame
    const out = Math.max(Math.abs(u), Math.abs(v)) - P.half;
    if (out >= P.blend) continue;
    const t = out <= 0 ? 1 : 1 - out / P.blend, k = j * hf.verts + i, w = t * t * (3 - 2 * t);
    hf.h[k] += (h0 - hf.h[k]) * w;
  }
  hf.changed(i0, j0, i1, j1);
}

// Why a unit can't be queued, when the building that makes it is missing.
export const NEEDS = { hq: 'nohq', mechlab: 'nolab', barracks: 'nobarracks', reslab: 'noreslab' };

export class Match {
  // units: Units   markers: { playerHQ, enemyHQ, capturePoints }
  constructor(units, markers, { size = 256, difficulty = 'normal', tactics = 'cautious', faction = 'human', factions = null, hideouts = null, noLevel = [] } = {}) {
    this.markers = markers;
    this.units = units;
    this.difficulty = difficulty;
    // Factions (v109, FACTIONS; v115 either side any of them): [player's, enemy's], chosen at New Game (kept in saved
    // games). (`faction` alone: the enemy's, the player United Empire.)
    const ok = k => (FACTIONS[k] ? k : 'human');
    this.factions = factions ? [ok(factions[0]), ok(factions[1])] : ['human', ok(faction)];
    // (v109) On Advanced and Expert the enemy's units fire with a better accuracy (DIFFICULTY[..].accuracy, + rank).
    units.accuracyBase = team => (team === 1 ? DIFFICULTY[this._difficulty]?.accuracy ?? null : null);
    this.tactics = tactics;                // Enemy Tactics (v99, TACTICS): how the enemy AI fights
    this.time = 0;
    this.over = null;                    // { winner, time } once an HQ falls
    this.events = [];                    // { type: 'captured' | 'lost' | 'built' | 'hqHit' | 'end', ... } for the HUD
    this.producers = [];                 // every building with a queue (HQs, Mech Labs, Barracks, Research Labs)
    clearResearch(0); clearResearch(1);  // (a new match: nothing researched; a loaded game brings its own back)
    // (A faction's research from the start: the PFL's squads of 6.)
    this.factions.forEach((f, team) => { for (const id of FACTIONS[f].research || []) addResearch(team, id); });
    const hf = units.world?.hf;
    // Each side's HQ: an HQ structure on its levelled pad, or (the PFL, v115) one of the map's buildings (game/hideout.js).
    units.hideouts = [];
    this.addedBuilding = false;           // (a building was put down for a PFL HQ: the game redraws the buildings)
    const taken = [];
    const hqs = [markers.playerHQ, markers.enemyHQ].map((p, team) => {
      if (FACTIONS[this.factions[team]].hideout) {
        // (A loaded game: the building its HQ was in, hideouts[team].)
        const r = hideouts?.[team] != null ? { bi: hideouts[team], added: false } : startBuilding(units, p, taken);
        if (r.bi >= 0) {
          taken.push(r.bi);
          if (r.added) this.addedBuilding = true;
          const h = new Hideout(units, team, r.bi);
          units.hideouts.push(h);
          return h;
        }
      }
      const T = hqTypeOf(this.factions[team], team);
      // (noLevel[team]: not yet, v130: the player's dropship hasn't chosen where to land)
      if (hf && !units.world.keepGround && !noLevel[team]) levelPad(hf, p.x, p.z, Math.hypot(p.x, p.z) > 1 ? Math.atan2(-p.x, -p.z) : (team === 0 ? Math.PI : 0), T.pad);
      return units.addHQ(team, p.x, p.z, T);
    });
    this.teams = hqs.map((hq, team) => {
      this._prod(hq);
      const self = this;
      return {
        team, hq, credits: ECONOMY.startCredits, built: 0, lost: 0,
        // Where the HQ's units come out and gather (the Engineers it makes).
        get spawn() { return self.exitOf(hq).spawn; }, get rally() { return self.exitOf(hq).rally; },
        // Everything waiting in this side's queues (read only).
        get queue() { return self.queued(team); },
      };
    });
    this.points = (markers.capturePoints || []).map((p, index) => ({ index, x: p.x, z: p.z, control: 0, owner: null, count: [0, 0] }));
    this.size = size;
  }

  // A building that makes units: give it a queue.
  _prod(h) { if (!h.queue) { h.queue = []; h.prog = 0; this.producers.push(h); } return h; }
  // Where a building's units come out (in front of it, on the side facing the middle of the map) and gather.
  exitOf(h) {
    const fx = Math.sin(h.yaw), fz = Math.cos(h.yaw), out = h.t?.exit ?? h.radius + (h.isHQ ? 6 : 5.5);   // (t.exit: the hive's, past its front arm)
    return { spawn: { x: h.x + fx * out, z: h.z + fz * out }, rally: { x: h.x + fx * (out + 14), z: h.z + fz * (out + 14) } };
  }
  // A new unit out of a building stands where it has room to move (v88): its exit can be boxed in by the HQ or
  // another building close by (a Medium Mech came out into a pocket beside the HQ, couldn't move, and held up an
  // Engineer behind it); then the nearest spot where the ground round it is open for its size.
  _open(u) {
    const nav = this.units.world.nav, m = u.mover;
    if (!nav || !m) return;
    // (Open: its own cell passable and most of the ground 2 round it; a pocket has little or none.)
    const open = (x, z) => nav.passable(m.cls, x, z) && [[2, 0], [-2, 0], [0, 2], [0, -2], [1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5]].filter(([a, b]) => nav.passable(m.cls, x + a, z + b)).length >= 5;
    if (open(m.x, m.z)) return;
    for (let r = 1; r <= 16; r++) for (let k = 0; k < 16; k++) {
      const x = m.x + Math.cos(k / 8 * Math.PI) * r, z = m.z + Math.sin(k / 8 * Math.PI) * r;
      if (open(x, z)) { m.x = u.x = x; m.z = u.z = z; return; }
    }
  }
  // A side's finished buildings of a kind ('hq', 'mechlab', 'barracks') that can make units (a PFL HQ too).
  producersOf(team, kind) {
    const list = this.units.structures.filter(h => h.alive && h.team === team && h.type === kind && h.built >= 1);
    if (kind === 'hq') for (const h of this.units.hideouts || []) if (h.alive && h.team === team) list.push(h);
    return list;
  }
  // Which building makes this unit type for this side (PRODUCER; the PFL make everything at their HQ).
  producerKind(team, type) { return FACTIONS[this.factions[team]].producer || PRODUCER[String(type).split(':')[0]] || PRODUCER[type] || 'hq'; }
  // Can this side make this unit type now (has the building for it)?
  canMake(team, type) { return this.allows(team, type) && !this.locked(team, type) && this.producersOf(team, this.producerKind(team, type)).length > 0; }
  // The side's HQ in a building (the PFL), or null.
  hideout(team) { const h = this.teams[team]?.hq; return h?.hidden ? h : null; }
  // A unit type (or a variant of one) still waiting for its research (v113: Mobile Infantry).
  // (A campaign veteran is never locked: it already exists.)
  locked(team, type) { if (UNIT_TYPES[type]?.vet != null) return false; const r = UNIT_TYPES[String(type).split(':')[0]]?.research; return !!r && !researched(team, r); }
  // A campaign veteran (v127) already fielded this battle (on the map, killed, or queued): it can't be built again.
  vetOut(team, type) { const v = UNIT_TYPES[type]?.vet; return v != null && (!!this.units.vetsOut?.has(v) || this.queued(team).includes(type)); }
  // Is this unit type (or a variant of one) one of this side's faction's?
  // Whether a side's faction lets its Engineers build this (BUILD kind, v115): its own buildings only, turrets if it
  // has them; walls, trenches, foxholes and fighting positions always.
  allowsBuild(team, kind) {
    const F = FACTIONS[this.factions[team]];
    if (kind === 'turret') return F.turrets !== false;
    return !['mechlab', 'barracks', 'reslab', 'fob'].includes(kind) || F.buildings.includes(kind);
  }
  allows(team, type) { return !UNIT_TYPES[type] || FACTIONS[this.factions[team]].units.includes(String(type).split(':')[0]); }
  get faction() { return this.factions[1]; }
  // Everything this side has queued, in all its buildings: units (and with research true, research too).
  queued(team, research = false) { return this.producers.filter(h => h.alive && h.team === team).flatMap(h => research ? h.queue : h.queue.filter(k => UNIT_TYPES[k])); }

  // Enemy Difficulty (v95, DIFFICULTY): the extra the enemy (team 1) gets on the HQ's and each point's power and
  // Battle Value. The player never gets any.
  get difficulty() { return this._difficulty; }
  set difficulty(k) { this._difficulty = DIFFICULTY[k] ? k : 'normal'; }
  // Enemy Tactics (v99): the setting (Mixed included); the AI works out what it does under it (ai/enemy.js).
  get tactics() { return this._tactics; }
  set tactics(k) { this._tactics = TACTICS[k] ? k : 'cautious'; }
  extra(team) { return team === 1 ? DIFFICULTY[this._difficulty].extra : 0; }
  income(team) { const e = this.extra(team); return ECONOMY.baseIncome + e + (ECONOMY.pointIncome + e) * this.held(team); }
  held(team) { return this.points.filter(p => p.owner === team).length; }
  army(team) { return this.units.list.filter(u => u.alive && u.team === team).length + this.queued(team).length; }
  // Battle Value: the limit, what is used, and what is left.
  bvCap(team) { const e = this.extra(team); return ECONOMY.bvStart + e + (ECONOMY.bvPerPoint + e) * this.held(team); }
  bvUsed(team) {
    let n = this.pendingBV(team);
    for (const u of this.units.list) if (u.alive && u.team === team) n += u.t.bv || 0;
    for (const s of this.units.structures) if (s.alive && s.team === team && !s.isHQ && !s.free) n += s.t.bv || 0;     // (free: a turret on an HQ pad)
    for (const k of this.queued(team)) n += UNIT_TYPES[k].bv || 0;
    return n;
  }
  bvLeft(team) { return this.bvCap(team) - this.bvUsed(team); }
  // BV of things ordered but not yet on the map (turret jobs not started). Set by the game (main.js).
  pendingBV() { return 0; }

  // Queue a unit at the building that makes it (the one with the shortest queue). Returns true, or the reason it
  // can't: 'nolab' / 'nobarracks' / 'nohq' (no such building), 'poor', 'full' (queue), 'bv' (Battle Value), 'over'.
  enqueue(team, type) {
    const T = this.teams[team], cost = UNIT_TYPES[type].cost;
    if (this.over || !T.hq.alive) return 'over';
    if (!this.allows(team, type)) return 'faction';
    if (this.locked(team, type)) return 'research';
    if (this.vetOut(team, type)) return 'fielded';
    const kind = this.producerKind(team, type), ps = this.producersOf(team, kind).map(h => this._prod(h));
    if (!ps.length) return NEEDS[kind];
    const h = ps.reduce((a, b) => (b.queue.length < a.queue.length ? b : a));
    if (h.queue.length >= ECONOMY.queueMax) return 'full';
    if (this.bvLeft(team) < (UNIT_TYPES[type].bv || 0)) return 'bv';
    if (T.credits < cost) return 'poor';
    T.credits -= cost;
    h.queue.push(type);
    return true;
  }
  // Research (v86): queue it at the side's Research Lab (the one with the shortest queue). Returns true, or why not:
  // 'noreslab', 'done' (researched already), 'queued' (already on the way), 'poor', 'full', 'over'.
  research(team, id) {
    const T = this.teams[team], R = RESEARCH[id];
    if (this.over || !T.hq.alive) return 'over';
    if (!R) return 'none';
    if (researched(team, id)) return 'done';
    if (this.queued(team, true).includes(id)) return 'queued';
    const ps = this.producersOf(team, 'reslab').map(h => this._prod(h));
    if (!ps.length) return 'noreslab';
    const h = ps.reduce((a, b) => (b.queue.length < a.queue.length ? b : a));
    if (h.queue.length >= ECONOMY.queueMax) return 'full';
    if (T.credits < R.cost) return 'poor';
    T.credits -= R.cost;
    h.queue.push(id);
    return true;
  }
  // Take the last queued unit of a type back off a queue, with a refund (one not started yet, if there is one).
  dequeue(team, type) {
    const T = this.teams[team];
    const ps = this.producers.filter(h => h.alive && h.team === team && h.queue.includes(type));
    if (!ps.length) return false;
    const h = ps.find(p => p.queue.lastIndexOf(type) > 0) || ps[ps.length - 1], i = h.queue.lastIndexOf(type);
    h.queue.splice(i, 1);
    if (i === 0) h.prog = 0;
    T.credits = Math.min(ECONOMY.maxCredits, T.credits + costOf(type));
    return true;
  }
  // How far along the first unit of this type being made is (0..1), or -1 if none is.
  progress(team, type) {
    let best = -1;
    for (const h of this.producers) if (h.alive && h.team === team && h.queue[0] === type) best = Math.max(best, Math.min(1, h.prog / timeOf(type)));
    return best;
  }

  step(dt) {
    if (this.over) return;
    this.time += dt;
    for (const T of this.teams) T.credits = Math.min(ECONOMY.maxCredits, T.credits + this.income(T.team) * dt);
    for (const h of this.producers) {
      const T = this.teams[h.team];
      if (!h.alive) {
        // Destroyed: what was waiting is refunded.
        for (const k of h.queue) T.credits = Math.min(ECONOMY.maxCredits, T.credits + costOf(k));
        h.queue.length = 0; h.prog = 0;
        continue;
      }
      h.prodFrac = h.queue.length ? Math.min(1, h.prog / timeOf(h.queue[0])) : null;     // (v124: its status bar, mech.js)
      if (!h.queue.length || h.built < 1 || !T.hq.alive) continue;
      h.prog += dt;
      const type = h.queue[0];
      if (h.prog >= timeOf(type)) {
        h.prog = 0; h.queue.shift();
        if (RESEARCH[type]) {
          // Research done: the side's units have it now (and every one built from now on).
          addResearch(T.team, type);
          this.units.applyResearch?.(T.team);
          this.events.push({ type: 'researched', team: T.team, id: type, at: h });
          continue;
        }
        const { spawn, rally } = this.exitOf(h);
        const u = this.units.spawn(type, T.team, spawn.x, spawn.z, h.yaw);
        this._open(u);
        T.built++;
        // Spread out round the rally point so a stream of new units doesn't pile up.
        const a = this.units.rng() * Math.PI * 2, r = 3 + this.units.rng() * 7;
        this.units.order([u], 'amove', rally.x + Math.cos(a) * r, rally.z + Math.sin(a) * r);
        this.events.push({ type: 'built', team: T.team, unit: u, at: h });
      }
    }
    this.producers = this.producers.filter(h => h.alive || h.isHQ);
    // A PFL HQ: its transfer, the enemy finding it, and hits on it.
    for (const T of this.teams) if (T.hq.hidden) { T.hq.step(dt); this.events.push(...T.hq.events); T.hq.events.length = 0; }
    this._capture(dt);
    for (const T of this.teams) if (!T.hq.alive && !this.over) {
      this.over = { winner: 1 - T.team, time: this.time };
      this.events.push({ type: 'end', winner: 1 - T.team });
    }
  }

  _capture(dt) {
    const R2 = CAPTURE.radius * CAPTURE.radius;
    for (const p of this.points) {
      const n = p.count; n[0] = n[1] = 0;
      for (const u of this.units.list) if (u.alive && (u.x - p.x) ** 2 + (u.z - p.z) ** 2 < R2) n[u.team]++;
      if (n[0] && !n[1]) p.control += CAPTURE.rate * Math.min(CAPTURE.maxCount, n[0]) * dt;
      else if (n[1] && !n[0]) p.control -= CAPTURE.rate * Math.min(CAPTURE.maxCount, n[1]) * dt;
      else if (!n[0] && !n[1]) {
        const rest = p.owner === 0 ? 1 : p.owner === 1 ? -1 : 0;
        p.control += Math.max(-CAPTURE.decay * dt, Math.min(CAPTURE.decay * dt, rest - p.control));
      }
      p.control = Math.max(-1, Math.min(1, p.control));
      const was = p.owner;
      if (p.owner === 0 && p.control <= 0) p.owner = null;
      if (p.owner === 1 && p.control >= 0) p.owner = null;
      if (p.control >= 1) p.owner = 0;
      if (p.control <= -1) p.owner = 1;
      if (was !== p.owner) {
        if (was !== null) this.events.push({ type: 'lost', team: was, point: p });
        if (p.owner !== null) this.events.push({ type: 'captured', team: p.owner, point: p });
      }
    }
  }

  // Count kills against each side (called from the game when a mech dies).
  unitLost(u) { if (!u.isStructure && this.teams[u.team]) this.teams[u.team].lost++; }
}
