// The People's Freedom League's HQ (v115, FACTIONS.pfl.hideout; numbers in PFL_HQ in config.js). Pure: no three.js.
//
// It isn't a structure: it is one of the map's own buildings that squads can go into (world/buildings.js), and stands
// in for an HQ (match.teams[team].hq) wherever the game needs one: its units are made there (a producer with a queue,
// the PFL's units come out in front of it), its squads resupply beside it or inside it, and the side loses when the
// building is reduced to rubble. It isn't in units.structures, so nothing targets it, draws it or shows it on the
// minimap: its owner sees a flag on it (world/markers.js), the enemy nothing. The enemy AI learns which building it is
// only once one of its units has come within PFL_HQ.reveal of its walls (`known`, forgotten again after a transfer).
// Transfer HQ: a squad of the side inside another building it can enter, PFL_HQ.transfer seconds (the squad must stay
// in; it is called off if none is left inside or the building falls); then that building is the HQ.
import { PFL_HQ } from '../config.js';
import { faceMiddle } from '../units/units.js';
import { flattenFootprint } from '../world/buildings.js';

export class Hideout {
  constructor(units, team, bi) {
    this.units = units;
    this.team = team;
    this.bi = bi;                       // the building (index in world.buildings.list)
    this.type = 'hq'; this.isHQ = true; this.isStructure = true; this.hidden = true;
    this.t = { name: 'HQ', radius: 4, hp: PFL_HQ.hp, unarmed: true, bv: 0, cls: 2, sight: 0 };
    this.maxHp = PFL_HQ.hp;
    this.built = 1; this.torsoYaw = 0; this.weapons = []; this.hitT = 0;
    this.known = [false, false];        // which sides' AI know it is the HQ
    this.transfer = null;               // { bi, t } while moving to another building
    this.events = [];                   // { type: 'transferred' | 'transferCancelled' | 'hqHit', team }
    this._hp = this.hp;
  }
  get b() { return this.units.world.buildings?.list[this.bi] || null; }
  get alive() { const b = this.b; return !!b && b.state !== 'rubble'; }
  get x() { return this.b?.def.x ?? 0; }
  get z() { return this.b?.def.z ?? 0; }
  get y() { return this.b?.y ?? 0; }
  get yaw() { return faceMiddle(this.x, this.z, this.team); }
  get radius() { const f = this.b?.footprint; return f ? Math.max(f.hw, f.hd) : 4; }
  get height() { return roofOf(this.units.world.buildings, this.bi) - this.y; }
  // Its strength: the share of its building's structural pieces still standing.
  get hp() {
    const B = this.units.world.buildings, b = this.b;
    if (!b) return 0;
    let n = 0, up = 0;
    for (let i = b.first; i < b.first + b.count; i++) { const p = B.pieces[i]; if (!p.structural) continue; n++; if (p.alive) up++; }
    return n ? this.maxHp * up / n : this.maxHp;
  }
  set hp(v) { /* (its building's pieces say how strong it is) */ }

  // Can a transfer to building bi start (a squad of this side inside it, a building squads can go into)?
  canTransfer(bi) {
    const U = this.units, b = U.world.buildings?.list[bi];
    if (!this.alive || bi === this.bi || !U.capacity(b)) return false;
    return U.occupants(bi).some(u => u.team === this.team);
  }
  startTransfer(bi) {
    if (!this.canTransfer(bi)) return false;
    this.transfer = { bi, t: 0 };
    return true;
  }
  // Seconds left of a transfer, or null.
  get transferLeft() { return this.transfer ? Math.max(0, PFL_HQ.transfer - this.transfer.t) : null; }

  step(dt) {
    const U = this.units;
    if (!this.alive) return;
    // Hit: its building lost a wall (the HUD warns its owner).
    const hp = this.hp;
    if (hp < this._hp - 1e-6) this.events.push({ type: 'hqHit', team: this.team });
    this._hp = hp;
    if (this.transfer) {
      const bi = this.transfer.bi, b = U.world.buildings?.list[bi];
      if (!b || b.state === 'rubble' || !U.occupants(bi).some(u => u.team === this.team)) {
        this.transfer = null;
        this.events.push({ type: 'transferCancelled', team: this.team });
      } else if ((this.transfer.t += dt) >= PFL_HQ.transfer) {
        this.bi = bi; this.transfer = null;
        this.known = [false, false];
        this._hp = this.hp;
        this.events.push({ type: 'transferred', team: this.team, bi });
      }
    }
    // The other side finds it out by coming right up to it.
    const r = this.radius + PFL_HQ.reveal;
    for (const u of U.list) {
      if (!u.alive || u.team === this.team || this.known[u.team]) continue;
      if (Math.hypot(u.x - this.x, u.z - this.z) < r) this.known[u.team] = true;
    }
  }

  save() { return { bi: this.bi, known: [...this.known], transfer: this.transfer && { ...this.transfer } }; }
  load(s) {
    if (!s) return;
    if (s.bi != null) this.bi = s.bi;
    this.known = [!!s.known?.[0], !!s.known?.[1]];
    this.transfer = s.transfer ? { bi: s.transfer.bi, t: s.transfer.t || 0 } : null;
    this._hp = this.hp;
  }
}

// The highest standing piece of building bi (world y), for the owner's flag.
export function roofOf(B, bi) {
  const b = B?.list[bi];
  if (!b) return 0;
  let top = b.y;
  for (let i = b.first; i < b.first + b.count; i++) { const p = B.pieces[i]; if (p.alive && !p.detail) top = Math.max(top, p.py + p.sy / 2); }
  return top;
}

// The building a PFL side starts in: the one squads can enter nearest its HQ spot p (within PFL_HQ.near, not taken by
// another side's HQ), else a PFL_HQ.place house put down there (its ground flattened). Returns its index, and
// whether one was added.
export function startBuilding(units, p, taken = []) {
  const W = units.world, B = W.buildings;
  if (!B) return { bi: -1, added: false };
  let best = -1, bd = PFL_HQ.near;
  B.list.forEach((b, bi) => {
    if (taken.includes(bi) || !units.capacity(b)) return;
    const d = Math.hypot(b.def.x - p.x, b.def.z - p.z);
    if (d < bd) { bd = d; best = bi; }
  });
  if (best >= 0) return { bi: best, added: false };
  const def = { type: PFL_HQ.place, x: p.x, z: p.z, rot: faceMiddle(p.x, p.z, 0) };
  if (W.hf && !W.keepGround) flattenFootprint(W.hf, def, 1.5);
  B._add(def);
  const bi = B.list.length - 1;
  W.nav?.markDirty(p.x, p.z, 14);
  return { bi, added: true };
}
