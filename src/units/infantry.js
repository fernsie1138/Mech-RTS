// Infantry squads (UNIT_TYPES.infantry): where each soldier of a squad stands. Pure: no three.js.
// A squad is one unit (one mover, one health bar). Its soldiers stand in a loose wedge round the unit's position,
// each drifting about its place on its own, so they move as a group without marching in lockstep. A soldier falls
// at every 1/squad of the health bar; the ones left keep their places. Used by the view (drawing them) and by
// Units (shots come from the soldiers' guns).

// Places in the squad's frame (x right, z forward), world units: a wedge with the leader in front.
// (The sixth: a squad of 6 after the squad-size research, v86, at the back.)
export const SLOTS = [[0, 0.75], [-0.95, 0.05], [0.95, 0.05], [-0.55, -0.9], [0.55, -0.9], [0, -1.7]];
// Inside a building: spread round the middle of the floor.
const INSIDE = [[0, 0], [-1.3, 0.6], [1.3, 0.6], [-0.8, -1.1], [0.8, -1.1], [0, 1.4]];

// Soldiers still standing (at least 1 while the squad is alive).
export function soldierCount(u) {
  const n = u.t.squad || 1;
  if (!u.alive) return 0;
  return Math.max(1, Math.min(n, Math.ceil(u.hp / (u.maxHp / n) - 1e-6)));
}

// Where soldier k stands now: { x, z, yaw }. time: the simulation clock (for the drift).
export function soldierPos(u, k, time) {
  const s = (u.garrison != null ? INSIDE : SLOTS)[k % SLOTS.length];
  const still = u.garrison != null ? 0.15 : 1;
  // Each soldier wanders a little round its place (slow, different rhythm per soldier).
  const ph = k * 2.1 + u.id * 0.37;
  const ox = s[0] + Math.sin(time * 0.55 + ph) * 0.28 * still, oz = s[1] + Math.cos(time * 0.43 + ph * 1.3) * 0.24 * still;
  const c = Math.cos(u.yaw), sn = Math.sin(u.yaw);
  // Each turns toward the squad's aim with its own small offset.
  const yaw = u.yaw + (u.torsoYaw || 0) + Math.sin(time * 0.7 + ph) * 0.12;
  return { x: u.x + ox * c + oz * sn, z: u.z - ox * sn + oz * c, yaw };
}

// The rifle's muzzle relative to a soldier's feet, for a soldier `h` tall (x right, y up, z forward).
export function rifleMuzzle(h) { return [0.12 * h, 0.62 * h, 0.66 * h]; }
