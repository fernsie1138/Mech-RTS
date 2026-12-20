// Weapon mounts (no three.js): vehicles drawn as a base model plus one model per weapon (CLAUDE.md §9, "Vehicle and
// weapon models"). A base model has attach points (nodes Attach_Point_1, 2, ...); each weapon model (all in
// assets/weapons.gltf, David's weapon master file) has its own attach point. Weapon k of a unit's loadout is mounted
// with its attach point on the vehicle's attach point k; a vehicle carries at most as many weapons as it has attach
// points.
//
// Each attach point sits on a face of the vehicle (its `normal`, pointing out of it: an arm's side, the top of the
// body or a shoulder, a sloped face). Each weapon's own attach point is on one of its faces (`face`: the side, x+,
// for most; the bottom, y-, for the MLRS rack). The weapon is turned about its barrel (forward stays forward) so
// that face lies against the vehicle's: on a side it hangs outward (mirrored on the vehicle's left, x > 0, rather
// than turned upside down), on top it sits upright.
//
// The weapons are modelled at the Assault Mech's scale and are the same size in the world on every vehicle; each
// vehicle's file has its own units (K: world units per model unit). Numbers are in the files' own units. A model whose
// front isn't +z has `yaw` (as MODELS[..].yaw in modelview.js): the weapons are laid out facing its front. The view
// (units/weaponview.js) draws the shapes from the file; the numbers here are for the game rules too (where a shot
// leaves: the muzzle) and are checked against the files by tests/weapons-models.mjs.

import { UNIT_TYPES } from '../config.js';

// World units per weapon-model unit (the Assault Mech model's K).
export const WEAPON_K = 3.140217;

// Vehicles with attach points (by unit type): how the model is placed in the game (origin: the model point on the
// ground; K: world units per model unit), its attach points (model units) and the faces they sit on.
export const MOUNT_MODELS = {
  scout: {         // Light Mech v02: on top of the body, the right hip
    origin: [0, -1.3124, 0], K: 1.679157,
    attach: [[0, 0.224719, 0], [-0.471218, -0.033198, -0.006844]],
    normal: [[0, 1, 0], [-1, 0, 0]],
  },
  medium: {        // Medium Mech v02: on top of the body (left), the sloped top right edge
    origin: [-0.076, -1.65, -0.3], K: 1.45,
    attach: [[0.550591, 0.659317, -0.679495], [-0.387771, 0.387771, -0.616667]],
    normal: [[0, 1, 0], [-0.707107, 0.707107, 0]],
  },
  assault: {       // Heavy Mech v02: on top of the right and left arms (sloping forward), on top of the body
    origin: [0, -23.55, 0], K: 0.186448,
    attach: [[-6.210982, 7.782708, -1.991003], [6.204621, 7.782708, -1.991003], [0, 5, 0]],
    normal: [[0.035, 0.84, 0.541], [-0.035, 0.84, 0.541], [0, 1, 0]],
  },
  titan: {         // Assault Mech v03: the outsides of the right and left arms, the tops of the left and right shoulders
    origin: [0, -1.02879, 0], K: WEAPON_K,
    attach: [[-0.882472, 0.330112, -0.043512], [0.88212, 0.330112, -0.043512], [0.468743, 0.805483, -0.302791], [-0.468743, 0.805483, -0.302791]],
    normal: [[-1, 0, 0], [1, 0, 0], [0, 1, 0], [0, 1, 0]],
  },
  iassault: {      // Insectoid Assault (v109): on top of the upper torso, on top of the post, under the cockpit (the bulge
                   // under the body, at the front: its front is the model's +x, so yaw turns it to face +z)
    origin: [0, -0.629, 0], K: 4.2, yaw: -Math.PI / 2,
    attach: [[-0.123112, 0.75, -0.198905], [-0.563248, 0.847458, 0.123014], [0.379202, 0.217725, 0.125056]],
    normal: [[0, 1, 0], [0, 1, 0], [0, -0.92, -0.38]],
  },
  // The Galactic Executive's tracked vehicles (v120). Their fronts are the models' -z (the Battle Tank: its exhaust
  // stack at the back) and +z (the Land Fortress: its hull gun at the front). pivot: the middle of the turret ([x, z],
  // model units), which the turret (and the guns on it) turns about.
  gtank: {         // Battle Tank: on top of the turret
    origin: [0, -0.641, 0.3], K: 4, yaw: Math.PI, pivot: [0, 0.5685],
    attach: [[0, -0.067883, 0.643968]],
    normal: [[0, 1, 0]],
  },
  gfortress: {     // Land Fortress: the two 120mm Cannons side by side on the floor of the turret's well, a third on the
                   // hull's sloping front
    origin: [0, -0.537, 0.12], K: 6, pivot: [0.003, -0.0025],
    attach: [[-0.092246, -0.173292, 0.054054], [0.089049, -0.173292, 0.054054], [0.102059, -0.272291, 0.605293]],
    normal: [[0, 1, 0], [0, 1, 0], [0, 0.96, 0.28]],
  },
  // The PFL's Technical (v140): a pickup truck, front +z. Attach point 1 on top of the weapon pylon in the bed (it
  // turns with the pylon, the torso), 2 on the dashboard in front of the passenger seat: that one swivels about its own
  // attach point (swivel), the truck's body under it staying put. Its weapons are infantry weapons as well.
  technical: {
    origin: [0, -0.757, 0.098], K: 2.2, pivot: [0, -0.5225],
    attach: [[0, 0.77793, -0.51894], [-0.277706, 0.174158, 1.187816]],
    normal: [[0, 1, 0], [0, 0.65, 0.76]],     // (the dashboard slopes up to the windscreen: the gun still stands upright)
    swivel: [false, true],
  },
};

// Weapon models: the weapon's node, its attach point's node, the face its attach point is on ([x, y]: side or
// bottom), the muzzle (the middle of the barrel's front end) relative to the attach point, and its colour. The 30mm
// Autocannon (turrets only) and the 155mm Howitzer (Artillery only) are part of those vehicles' own models.
export const WEAPON_MODELS = {
  ac20:   { node: '20mm_Autocannon', attach: '20mm_Autocannon_Attach_point', face: [1, 0], tip: [-0.035, 0, 0.24], color: 0x4a5058 },
  c40:    { node: '40mm_Cannon', attach: '40mm_Cannon_Attach_Point', face: [1, 0], tip: [-0.086, 0, 0.433], color: 0x4a5058 },
  mlrs75: { node: '75mm_MLRS', attach: '75mm_MLRS_Attach_Point', face: [0, -1], tip: [0, 0.187, 0.249], color: 0x59616a },
  c120:   { node: '120mm_Cannon', attach: '120mm_Cannon_Attach_Point', face: [1, 0], tip: [-0.11, 0, 0.87], color: 0x3a3f45 },
  laser:  { node: 'Pulse_Laser', attach: 'Pulse_Laser_Attach_Point', face: [1, 0], tip: [-0.076, 0.011, 0.496], color: 0x6a7480 },
  rail:   { node: 'Rail_Gun', attach: 'Rail_Gun_Attach_Point', face: [1, 0], tip: [-0.066, -0.042, 0.986], color: 0x56606a },
};

// Infantry weapons on a vehicle's mounts (v140, the Technical): the Infantry file's weapon models (assets/infantry.gltf,
// nodes: merged into one shape), each standing on its underside (face [0, -1]) on the mount, larger than a soldier
// carries them (k: world units per file unit; a soldier's is about 0.59). base: the middle of the weapon's underside,
// tip: the muzzle from it (file units). Checked against the file by tests/technical-unit.mjs.
export const INF_WEAPON_K = 0.75;
const INF = (nodes, base, tip, color) => ({ file: 'infantry', nodes, base, tip, color, face: [0, -1], k: INF_WEAPON_K });
export const INF_MOUNT_WEAPONS = {
  rifle:  INF(['Assault_Rifle'], [0.245, -0.089, 1.621], [0, 0.313, 0.415], 0x2a2e33),
  lmg:    INF(['Light_Machine_Gun'], [1.37, -0.089, 1.951], [0, 0.451, 0.745], 0x2a2e33),
  flamer: INF(['Light_Machine_Gun'], [1.37, -0.089, 1.951], [0, 0.451, 0.745], 0x4a4038),
  hmg:    INF(['Heavy_Machine_Gun'], [2.667, -0.753, 2.167], [0, 1.115, 0.962], 0x2a2e33),
  atm:    INF(['AT_launcher', 'AT_Missile'], [-1.043, 0.25, 1.202], [0.021, 1.046, 1.893], 0x4a5240),   // (its grip post half sunk in the mount)
  mortar: INF(['Mortar'], [-2.72, -1.144, 1.478], [0, 0.012, 1.11], 0x3a3f36),
};
// A weapon's model on a mount: the weapon file's, else the Infantry file's.
export const weaponModel = id => WEAPON_MODELS[id] ?? INF_MOUNT_WEAPONS[id] ?? null;

// How many weapons a vehicle type can carry (its attach points), or null if it isn't built that way.
export const mountCount = type => MOUNT_MODELS[type]?.attach.length ?? null;

// How weapon `id` sits on attach point k of a `type`: a = the attach point, s = its scale (vehicle model units per
// weapon model unit), mirror (x flipped), then turned by `roll` radians about the forward axis (cos c, sin sn).
// A weapon point p (relative to its attach point) goes to a + s * Rz(roll) * (mirror ? (-x, y, z) : p).
export function mountPlace(type, k, id) {
  const M = MOUNT_MODELS[type], W = weaponModel(id);
  if (!M || !W || k == null || k >= M.attach.length) return null;
  const a = M.attach[k], yaw = M.yaw || 0, af = turnY(a, yaw);   // (af, nx, ny: in the frame facing its front)
  let [nx, ny] = turnY(M.normal[k], yaw);
  const L = Math.hypot(nx, ny);
  if (L < 0.3) { nx = af[0] > 0 ? 1 : -1; ny = 0; } else { nx /= L; ny /= L; }   // (a face to the front or back: as a side)
  const ang = (fx, fy) => { let r = Math.atan2(-ny, -nx) - Math.atan2(fy, fx); while (r > Math.PI) r -= 2 * Math.PI; while (r <= -Math.PI) r += 2 * Math.PI; return r; };
  let mirror = false, roll = ang(W.face[0], W.face[1]);
  if (Math.abs(roll) > Math.PI * 0.56) { mirror = true; roll = ang(-W.face[0], W.face[1]); }   // not upside down: mirrored
  return { a, s: (W.k ?? WEAPON_K) / M.K, mirror, roll, c: Math.cos(roll), sn: Math.sin(roll), yaw };
}
// A point turned by `yaw` about y (as three.js makeRotationY).
export function turnY(p, yaw) {
  if (!yaw) return p;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}

// A weapon point (relative to its attach point, weapon model units) on the vehicle, in vehicle model units.
export function mountPoint(P, p) {
  const x = P.mirror ? -p[0] : p[0], y = p[1];
  const r = turnY([P.s * (x * P.c - y * P.sn), P.s * (x * P.sn + y * P.c), P.s * p[2]], -(P.yaw || 0));
  return [P.a[0] + r[0], P.a[1] + r[1], P.a[2] + r[2]];
}

// Where a shot from the weapon on attach point `slot` leaves, in the unit's torso frame as units.js MUZZLES are
// (x right, y up from the torso pivot at TORSO_Y, z forward; units of the unit's scale). null if there's no model.
export function mountMuzzle(type, slot, id, torsoY) {
  const P = mountPlace(type, slot, id);
  if (!P) return null;
  const M = MOUNT_MODELS[type], q = mountPoint(P, weaponModel(id).tip), k = M.K / UNIT_TYPES[type].scale;
  const d = turnY([q[0] - M.origin[0], q[1] - M.origin[1], q[2] - M.origin[2]], M.yaw || 0);
  return [d[0] * k, d[1] * k - torsoY, d[2] * k];
}

// Where a turret turns (v120, MOUNT_MODELS[..].pivot): [x, z] in the unit's frame in units of its scale (as
// mountMuzzle), or null (it turns about the unit's middle). A swivel mount (v140, given its slot) turns about its own
// attach point instead.
export function mountPivot(type, slot = null) {
  const M = MOUNT_MODELS[type];
  const p = slot != null && M?.swivel?.[slot] ? [M.attach[slot][0], M.attach[slot][2]] : M?.pivot;
  if (!p) return null;
  const k = M.K / UNIT_TYPES[type].scale, d = turnY([p[0] - M.origin[0], 0, p[1] - M.origin[2]], M.yaw || 0);
  return [d[0] * k, d[2] * k];
}
