// Weapon mounts (no three.js): vehicles drawn as a base model plus one model per weapon (CLAUDE.md §9, "Vehicle and
// weapon models"). A base model has attach points (nodes Attach_Point_1, 2, ...); each weapon model (all in
// assets/weapons.gltf, David's weapon master file) has its own attach point. Weapon k of a unit's loadout is mounted
// with its attach point on the vehicle's attach point k; a vehicle carries at most as many weapons as it has attach
// points. The weapons are modelled for the left side (their attach point on their inner, +x, face): on an attach
// point right of the middle (x > 0) a weapon is mirrored, so it hangs outward on both sides.
//
// Numbers are in the model files' own units (the weapons are modelled at the Assault Mech's scale). The view
// (units/modelview.js) reads the shapes from the files; these copies are for the game rules (where a shot leaves:
// the muzzle) and are checked against the files by tests/weapons-models.mjs.
import { UNIT_TYPES } from '../config.js';

// Vehicles with attach points: the attach points (model units), and how the model is placed in the game (origin:
// the model point on the ground; K: world units per model unit; the model's height is UNIT_TYPES[..].scale x 3.6).
export const MOUNT_MODELS = {
  titan: {
    origin: [0, -1.02879, 0], K: 3.140217,
    attach: [[-0.882472, 0.330112, -0.043512], [0.88212, 0.330112, -0.043512], [0.468743, 0.805483, -0.302791], [-0.468743, 0.805483, -0.302791]],
  },
};

// Weapon models: the weapon's node, its attach point's node, the muzzle (the middle of the barrel's front end)
// relative to the attach point as modelled (for the left side), and its colour. The 30mm Autocannon (turrets only)
// and the 155mm Howitzer (Artillery only) are part of those vehicles' own models.
export const WEAPON_MODELS = {
  ac20:   { node: '20mm_Autocannon', attach: '20mm_Autocannon_Attach_point', tip: [-0.035, 0, 0.24], color: 0x4a5058 },
  c40:    { node: '40mm_Cannon', attach: '40mm_Cannon_Attach_Point', tip: [-0.086, 0, 0.433], color: 0x4a5058 },
  mlrs75: { node: '75mm_MLRS', attach: '75mm_MLRS_Attach_Point', tip: [0, 0.187, 0.249], color: 0x59616a },
  c120:   { node: '120mm_Cannon', attach: '120mm_Cannon_Attach_Point', tip: [-0.11, 0, 0.87], color: 0x3a3f45 },
  laser:  { node: 'Pulse_Laser', attach: 'Pulse_Laser_Attach_Point', tip: [-0.076, 0.011, 0.496], color: 0x6a7480 },
  rail:   { node: 'Rail_Gun', attach: 'Rail_Gun_Attach_Point', tip: [-0.066, -0.042, 0.986], color: 0x56606a },
};

// How many weapons a vehicle type can carry (its attach points), or null if it isn't built that way.
export const mountCount = type => MOUNT_MODELS[type]?.attach.length ?? null;
// Is the weapon on attach point k mirrored (right of the middle)?
export const mirrored = (type, k) => MOUNT_MODELS[type].attach[k][0] > 0;

// Where a shot from the weapon on attach point `slot` leaves, in the unit's torso frame as units.js MUZZLES are
// (x right, y up from the torso pivot at TORSO_Y, z forward; units of the unit's scale). null if there's no model.
export function mountMuzzle(type, slot, id, torsoY) {
  const M = MOUNT_MODELS[type], W = WEAPON_MODELS[id];
  if (!M || !W || slot == null || slot >= M.attach.length) return null;
  const a = M.attach[slot], s = UNIT_TYPES[type].scale, k = M.K / s, mx = a[0] > 0 ? -1 : 1;
  return [(a[0] + W.tip[0] * mx - M.origin[0]) * k, (a[1] + W.tip[1] - M.origin[1]) * k - torsoY, (a[2] + W.tip[2] - M.origin[2]) * k];
}
