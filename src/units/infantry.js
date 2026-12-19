// Infantry squads (UNIT_TYPES.infantry): where each soldier of a squad stands. Pure: no three.js.
// A squad is one unit (one mover, one health bar). Its soldiers stand in a loose wedge round the unit's position,
// each drifting about its place on its own, so they move as a group without marching in lockstep. A soldier falls
// at every 1/squad of the health bar; the ones left keep their places. Used by the view (drawing them) and by
// Units (shots come from the soldiers' guns).

import { WEAPONS } from '../config.js';

// Places in the squad's frame (x right, z forward), world units: a wedge with the leader in front.
// (The sixth: a squad of 6 after the squad-size research, v86, at the back.)
export const SLOTS = [[0, 0.75], [-0.95, 0.05], [0.95, 0.05], [-0.55, -0.9], [0.55, -0.9], [0, -1.7]];
// Inside a building: spread round the middle of the floor.
const INSIDE = [[0, 0], [-1.3, 0.6], [1.3, 0.6], [-0.8, -1.1], [0.8, -1.1], [0, 1.4]];
// In a foxhole (v131, u.inFox): bunched up in the bottom of the hole, facing out over the sandbags.
const FOXHOLE = [[0, 0.5], [-0.5, 0.1], [0.5, 0.1], [-0.3, -0.45], [0.3, -0.45], [0, -0.05]];

// Soldiers still standing (at least 1 while the squad is alive).
export function soldierCount(u) {
  const n = u.t.squad || 1;
  if (!u.alive) return 0;
  return Math.max(1, Math.min(n, Math.ceil(u.hp / (u.maxHp / n) - 1e-6)));
}

// Where soldier k stands now: { x, z, yaw }. time: the simulation clock (for the drift).
export function soldierPos(u, k, time) {
  const fox = u.inFox && u.garrison == null;
  const s = (u.garrison != null ? INSIDE : fox ? FOXHOLE : SLOTS)[k % SLOTS.length];
  const still = u.garrison != null ? 0.15 : fox ? 0.25 : 1;
  // Each soldier wanders a little round its place (slow, different rhythm per soldier).
  const ph = k * 2.1 + u.id * 0.37;
  const ox = s[0] + Math.sin(time * 0.55 + ph) * 0.28 * still, oz = s[1] + Math.cos(time * 0.43 + ph * 1.3) * 0.24 * still;
  const c = Math.cos(u.yaw), sn = Math.sin(u.yaw);
  // Each turns toward the squad's aim with its own small offset.
  const yaw = u.yaw + (u.torsoYaw || 0) + Math.sin(time * 0.7 + ph) * 0.12;
  return { x: u.x + ox * c + oz * sn, z: u.z - ox * sn + oz * c, yaw };
}

// The rifle's muzzle relative to a soldier's feet, for a soldier `h` tall (x right, y up, z forward).
export function rifleMuzzle(h) { return weaponMuzzle('rifle', h); }
// Each infantry weapon's muzzle (v90, assets/infantry.gltf: the weapon on the soldier's attach point), as fractions
// of the soldier's height: x right, y above the feet, z forward. The Flamethrower is the LMG model with a flame.
export const INF_MUZZLE = {
  rifle: [0.248, 0.733, 0.504], lmg: [0.228, 0.801, 0.828], flamer: [0.228, 0.801, 0.828],
  hmg: [0.228, 0.801, 1.04], atm: [0.253, 1.26, 1.024], mortar: [0.167, 1.064, 0.592],
};
export function weaponMuzzle(id, h) { const m = INF_MUZZLE[id] || INF_MUZZLE.rifle; return [m[0] * h, m[1] * h, m[2] * h]; }

// Who carries what: one entry per soldier still standing, { id, slot } (slot: the weapon's index in u.weapons) or
// null (unarmed: a crew member of a bigger weapon, or carrying equipment). The squad's weapons go out biggest
// first (as weapons.js usable: the biggest are kept manned), each to one soldier, with the next size - 1 soldiers
// as its crew. u.weapons: [{ id, w }] or plain ids (unit pictures).
export function soldierWeapons(u) {
  const n = u.soldiers ?? u.t?.squad ?? 0, ws = u.weapons || [];
  if (u._carryN === n && u._carryW === ws) return u._carry;
  const list = ws.map((wi, slot) => { const id = typeof wi === 'string' ? wi : wi.id; return { id, slot, w: WEAPONS[id] }; })
    .filter(e => e.w).sort((a, b) => (b.w.size || 1) - (a.w.size || 1));
  const out = new Array(n).fill(null);
  let pos = 0;
  for (const e of list) {
    const size = e.w.size || 1;
    if (pos + size > n) break;
    if (!e.w.equip) out[pos] = { id: e.id, slot: e.slot };
    pos += size;
  }
  u._carryN = n; u._carryW = ws; u._carry = out;
  return out;
}
