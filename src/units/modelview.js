// Units drawn from David's glTF models (assets/*.gltf, one mesh per named part): one InstancedMesh per part.
// Used for the Light Mech (assets/light-mech.gltf), Heavy Mech (assets/heavy-mech.gltf), Assault Mech
// (assets/assault-mech.gltf), the auto turret (assets/turret.gltf) and the Mech Lab and Barracks
// (assets/mech-lab.gltf, assets/barracks.gltf). (The Medium Mech, with its digitigrade legs, has its own view:
// mediummech.js. The HQ is drawn with the map markers, world/markers.js, from MODELS.hq.)
//
// A model spec says which node is which part, how big the model is in the world, where its feet are, which way it
// faces, and how each part moves:
//   group 'torso'  turns with the unit's torso (upper body, guns)
//   group 'body'   moves with the body (bobs, crouches) but doesn't turn with the torso (hips)
//   group 'root'   stays put (a turret's tower)
//   leg parts      'thigh0/1', 'calf0/1', 'foot0/1': normal (forward-bending) knees. Each joint is at the top of
//                  its part (hip = top of the thigh, knee = top of the calf, ankle = top of the foot: the middle of the
//                  part's highest points). The walk swings the thigh, bends the knee and keeps the foot flat. Works for
//                  backward (digitigrade) knees too, as on the Light Mech.
// The models have no textures: team colours, panel seams and grime are painted in the shader (paintedMaterial).
import * as THREE from 'three';
import { paintedMaterial } from './mediummech.js';
import { buildingMaterial } from '../world/buildingpaint.js';
import { WeaponMounts } from './weaponview.js';
import { militaryMaterial, milMesh, edgeData, MIL } from './milpaint.js';
import { chitinMaterial } from './insectpaint.js';
import { academyMaterial, tickAcademy } from '../world/academypaint.js';

const TEAM = [0x3d8fe0, 0xd9442e];
const WHITE = new THREE.Color(1, 0.95, 0.8);
const SHELL = new THREE.Color(0x4a3f30);

// Specs. height: the model's height in world units (or scale: world units per model unit); origin: model point that
// stands on the unit's position; yaw: turn the model so its front faces +z; parts: key -> [node name (or node
// number, where names repeat), group, colour ('team' or hex)].
// Heights match the old box models (3.6 x the unit's scale), so the game's sizes are unchanged; the Heavy Mech is
// 60% bigger (scale 1.84).
export const MODELS = {
  // The Light, Heavy and Assault Mechs are base models without weapons: the weapons are separate models (units/
  // mounts.js, weaponview.js), mounted on their attach points (mounts: the unit type in MOUNT_MODELS). scale: K,
  // kept from the models with built-in guns so the mechs stay the same size.
  // The Light Mech, v02: attach points on top of the body and the right hip.
  light: {
    url: 'assets/light-mech.gltf', scale: 1.679157, origin: [0, -1.3124, 0], yaw: 0,
    parts: {
      body: ['Body', 'torso', 'team'],
      thigh0: ['Left_thigh', 'leg', 0x59616a], calf0: ['Left_Calf', 'leg', 'team'], foot0: ['Left_Foot', 'leg', 0x2e3338],
      thigh1: ['Right_thigh', 'leg', 0x59616a], calf1: ['Right_calf', 'leg', 'team'], foot1: ['Right_foot', 'leg', 0x2e3338],
    },
    attach: ['Attach_Point_1', 'Attach_Point_2'], mounts: 'scout',
    // (A gun sits on top of the body: from above the side shows on the hip pods' team-coloured tops.)
    military: {
      kind: { body: 'CAMO', calf0: 'CAMO', calf1: 'CAMO', thigh0: 'FRAME', thigh1: 'FRAME', foot0: 'DARK', foot1: 'DARK' },
      marks: { body: { ring: 0.35 }, thigh0: { cap: true }, thigh1: { cap: true }, calf0: { ring: 0.6 }, calf1: { ring: 0.6 } },
    },
    walk: { bob: 0.12, hip: 0.45, knee: 0.7 }, crouch: { drop: 0.5, hip: 0.6, knee: 1.1 },
    torsoPivot: 'body',
  },
  // The Assault Mech, v03: four attach points (the outsides of the arms, then the tops of the shoulders). A part
  // [name, group, colour, primitive] can take one primitive of a node: the shoulders' armour (0) and their dark vents (1).
  assault: {
    url: 'assets/assault-mech.gltf', height: 5.76, origin: [0, -1.02879, 0], yaw: 0,
    parts: {
      body: ['Body', 'torso', 'team'], head: ['Head', 'torso', 0x8a949c],
      sh0: ['Left_shoulder', 'torso', 'team', 0], sh0v: ['Left_shoulder', 'torso', 0x23272b, 1],
      sh1: ['Right_shoulder', 'torso', 'team', 0], sh1v: ['Right_shoulder', 'torso', 0x23272b, 1],
      arm0: ['Left_Arm', 'torso', 0x59616a], arm1: ['Right_arm', 'torso', 0x59616a], hips: ['Hips', 'body', 0x2e3338],
      thigh0: ['Left_Thigh', 'leg', 0x59616a], calf0: ['Left_calf', 'leg', 'team'], foot0: ['Left_foot', 'leg', 0x2e3338],
      thigh1: ['Right_thigh', 'leg', 0x59616a], calf1: ['Right_calf', 'leg', 'team'], foot1: ['Right_Foot', 'leg', 0x2e3338],
    },
    attach: ['Attach_Point_1', 'Attach_Point_2', 'Attach_Point_3', 'Attach_Point_4'],
    mounts: 'titan',
    walk: { bob: 0.2, hip: 0.4, knee: 0.65 }, crouch: { drop: 1.0, hip: 0.75, knee: 1.4 },
    torsoPivot: 'body',
    // The Testing Area's military paint (v77, units/milpaint.js): each part's kind (camo armour, gunmetal frame,
    // dark) and its team markings (rings round it, a roundel or a stripe on top, seen from above).
    military: {
      kind: { body: 'CAMO', sh0: 'CAMO', sh1: 'CAMO', calf0: 'CAMO', calf1: 'CAMO', head: 'FRAME', arm0: 'FRAME', arm1: 'FRAME',
        thigh0: 'FRAME', thigh1: 'FRAME', sh0v: 'DARK', sh1v: 'DARK', hips: 'DARK', foot0: 'DARK', foot1: 'DARK' },
      marks: { sh0: { ring: 0.45, roundel: {} }, sh1: { ring: 0.45, roundel: {} }, calf0: { ring: 0.62 }, calf1: { ring: 0.62 }, head: { spine: true },
        body: { ring: 0.3 } },
    },
  },
  // The Heavy Mech, v02: attach points on top of the right and left arms and on top of the body. Its body's two
  // back vents are primitives 1 and 2.
  heavy: {
    url: 'assets/heavy-mech.gltf', scale: 0.186448, origin: [0, -23.55, 0], yaw: 0,
    parts: {
      body: ['Body', 'torso', 'team', 0], vent0: ['Body', 'torso', 0x3a3f45, 1], vent1: ['Body', 'torso', 0x3a3f45, 2],
      arm0: ['Left_Arm', 'torso', 0x59616a], arm1: ['Right_Arm', 'torso', 0x59616a],
      hips: ['Hips', 'body', 0x2e3338],
      thigh0: ['Left_Thigh', 'leg', 'team'], calf0: ['Left_Calf', 'leg', 0x8a949c], foot0: ['Left_Foot', 'leg', 0x2e3338],
      thigh1: ['Right_Thigh', 'leg', 'team'], calf1: ['Right_Calf', 'leg', 0x8a949c], foot1: ['Right_Foot', 'leg', 0x2e3338],
    },
    walk: { bob: 0.16, hip: 0.5, knee: 0.75 }, crouch: { drop: 0.8, hip: 0.8, knee: 1.5 },
    attach: ['Attach_Point_1', 'Attach_Point_2', 'Attach_Point_3'], mounts: 'assault',
    // (Guns on the arm tops and the middle of the body top: stripes down the arms and the body.)
    military: {
      kind: { body: 'CAMO', thigh0: 'CAMO', thigh1: 'CAMO', arm0: 'FRAME', arm1: 'FRAME', calf0: 'FRAME', calf1: 'FRAME', vent0: 'DARK', vent1: 'DARK', hips: 'DARK', foot0: 'DARK', foot1: 'DARK' },
      marks: { body: { ring: 0.4, spine: true }, arm0: { ring: 0.55, twin: { off: 0.55, w: 0.1 } }, arm1: { ring: 0.55, twin: { off: 0.55, w: 0.1 } }, thigh0: { ring: 0.55 }, thigh1: { ring: 0.55 } },
    },
    torsoPivot: 'body',
  },
  // The Engineer, v02 (assets/engineer.gltf; v86): a squat walker with a crane arm and claw reaching out in front, a
  // box on its right and a tower on top. (Its leg parts carry the Heavy Mech's names, two of them wrong: by number.)
  engineer: {
    url: 'assets/engineer.gltf', height: 3.06, origin: [0, -1.6518, 0], yaw: 0,
    parts: {
      body: [7, 'torso', 'team'], box: [8, 'torso', 0x8a949c], tower: [9, 'torso', 0x59616a], claw: [10, 'torso', 0x2e3338], arm: [11, 'torso', 0xe8b02a],
      thigh0: [1, 'leg', 0x59616a], calf0: [5, 'leg', 'team'], foot0: [6, 'leg', 0x2e3338],
      thigh1: [4, 'leg', 0x59616a], calf1: [2, 'leg', 'team'], foot1: [3, 'leg', 0x2e3338],
    },
    // (In military paint: khaki armour, the tower's and box's tops and the crane arm's in the team colour.)
    military: {
      kind: { body: 'CAMO', calf0: 'CAMO', calf1: 'CAMO', tower: 'CAMO', box: 'FRAME', arm: 'FRAME', thigh0: 'FRAME', thigh1: 'FRAME', claw: 'DARK', foot0: 'DARK', foot1: 'DARK' },
      marks: { body: { ring: 0.45 }, tower: { cap: true }, box: { cap: true }, arm: { cap: true }, calf0: { ring: 0.6 }, calf1: { ring: 0.6 } },
    },
    walk: { bob: 0.1, hip: 0.45, knee: 0.7 }, crouch: { drop: 0.45, hip: 0.6, knee: 1.1 },
    torsoPivot: 'body',
  },
  turret: {
    url: 'assets/turret.gltf', height: 3.4, origin: [0, -0.7674, 0], yaw: -Math.PI / 2,
    parts: {
      tower: ['Tower', 'root', 0x8a949c], head: ['Turret', 'torso', 'team'], gun0: ['Barrel_1', 'torso', 0x2e3338], gun1: ['Barrel_2', 'torso', 0x2e3338],
    },
    military: { kind: { tower: 'FRAME', head: 'CAMO', gun0: 'DARK', gun1: 'DARK' }, marks: { head: { roundel: { dz: -0.15 } }, tower: { ring: 0.8 } } },
    torsoPivot: 'head',
  },
  // The Insectoids (v109): many-legged walkers. legs: each leg's parts from the body out (they swing together about the
  // leg's hip, its inner upper end); gait: each leg's place in the step cycle (radians); walk.swing / walk.lift: how far
  // a leg swings round and lifts its foot; strike: how high the front leg rears up to strike (melee). Drawn in chitin
  // (units/insectpaint.js): the carapace in the team colour mixed into the shell's own (carapace: 'team' parts), the
  // legs dark. No torso: the whole body turns (UNIT_TYPES[..].noTorso).
  // The Drone: four legs in a cross (one ahead), the body four plates round the middle.
  idrone: {
    url: 'assets/insectoid-drone.gltf', scale: 1.5, origin: [0, 0.02, -1.42], yaw: 0, material: 'chitin',
    parts: {
      b1: ['body_1', 'body', 'team'], b2: ['body_2', 'body', 'team'], b3: ['body_3', 'body', 'team'], b4: ['body_4', 'body', 'team'],
      l1: ['Leg_1', 'leg', 0x5a5246], l2: ['Leg_2', 'leg', 0x5a5246], l3: ['Leg_3', 'leg', 0x5a5246], l4: ['Leg_4', 'leg', 0x5a5246],
      f1: ['Foot_1', 'leg', 0x2a2622], f2: ['Foot_2', 'leg', 0x2a2622], f3: ['Foot_3', 'leg', 0x2a2622], f4: ['Foot_4', 'leg', 0x2a2622],
    },
    legs: [['l1', 'f1'], ['l2', 'f2'], ['l3', 'f3'], ['l4', 'f4']], gait: [0, Math.PI, Math.PI, 0],
    walk: { bob: 0.08, swing: 0.32, lift: 0.4, strike: 0.9 },
  },
  // The Buller: a tripod, its lone leg ahead (the model's +x).
  ibuller: {
    url: 'assets/insectoid-buller.gltf', scale: 5.5, origin: [0, -0.43, 0], yaw: -Math.PI / 2, material: 'chitin',
    parts: {
      body: ['Body', 'body', 'team'],
      s1: ['shoulder_1', 'leg', 'team'], s2: ['shoulder_2', 'leg', 'team'], s3: ['shoulder_3', 'leg', 'team'],
      l1: ['leg_1', 'leg', 0x5a5246], l2: ['leg_2', 'leg', 0x5a5246], l3: ['leg_3', 'leg', 0x5a5246],
      f1: ['Foot_1', 'leg', 0x2a2622], f2: ['Foot_2', 'leg', 0x2a2622], f3: ['Foot_3', 'leg', 0x2a2622],
    },
    legs: [['s1', 'l1', 'f1'], ['s2', 'l2', 'f2'], ['s3', 'l3', 'f3']], gait: [0, Math.PI * 2 / 3, Math.PI * 4 / 3],
    walk: { bob: 0.16, swing: 0.28, lift: 0.3, strike: 0.75 },
  },
  // The Insectoid Engineer (v112, assets/insectoid-engineer.gltf): the Buller's tripod with a raised hump on top (the
  // Body_Copy node). An Insectoid side's Engineers (type 'builder') are drawn with it (units/mech.js viewOf).
  iengineer: {
    url: 'assets/insectoid-engineer.gltf', scale: 4.8, origin: [0, -0.43, 0], yaw: -Math.PI / 2, material: 'chitin',
    parts: {
      body: ['Body', 'body', 'team'], hump: ['Body_Copy', 'body', 0x8a7a5c],
      s1: ['shoulder_1', 'leg', 'team'], s2: ['shoulder_2', 'leg', 'team'], s3: ['shoulder_3', 'leg', 'team'],
      l1: ['leg_1', 'leg', 0x5a5246], l2: ['leg_2', 'leg', 0x5a5246], l3: ['leg_3', 'leg', 0x5a5246],
      f1: ['Foot_1', 'leg', 0x2a2622], f2: ['Foot_2', 'leg', 0x2a2622], f3: ['Foot_3', 'leg', 0x2a2622],
    },
    legs: [['s1', 'l1', 'f1'], ['s2', 'l2', 'f2'], ['s3', 'l3', 'f3']], gait: [0, Math.PI * 2 / 3, Math.PI * 4 / 3],
    walk: { bob: 0.12, swing: 0.3, lift: 0.3, strike: 0 },
  },
  // The Assault: four legs at the corners under armoured shoulders; three weapon attach points (units/mounts.js).
  // Its front is the model's +x (the cockpit bulge under the body), hence yaw.
  iassault: {
    url: 'assets/insectoid-assault.gltf', scale: 4.2, origin: [0, -0.629, 0], yaw: -Math.PI / 2, material: 'chitin',
    parts: {
      body: ['Body', 'body', 'team'], upper: ['Upper_Torso', 'body', 0x6b5e4c], box: ['Box', 'body', 0x8a7a5c],
      sh1: ['Shoulder_1', 'body', 'team'], sh2: ['Shoulder_2', 'body', 'team'], sh3: ['Shoulder_3', 'body', 'team'], sh4: ['Shoulder_4', 'body', 'team'],
      l1: ['Leg_1', 'leg', 0x4a4339], l2: ['Leg_2', 'leg', 0x4a4339], l3: ['Leg_3', 'leg', 0x4a4339], l4: ['Leg_4', 'leg', 0x4a4339],
    },
    legs: [['l1'], ['l2'], ['l3'], ['l4']], gait: [0, Math.PI, 0, Math.PI],
    walk: { bob: 0.22, swing: 0.22, lift: 0.22, strike: 0 },
    attach: ['Attach_Point_1', 'Attach_Point_2', 'Attach_Point_3'], mounts: 'iassault',
  },
  // The Galactic Executive's tracked vehicles (v120): a hull on tracks and a turret that turns (the torso). No legs:
  // walk.bob is a slight rock as it drives, crouch.drop how far it settles in Defend. Their weapons are separate models on
  // their attach points (units/mounts.js, same origin, K and yaw).
  // The Battle Tank: its front is the model's -z (the exhaust stack at the back), the turret over the rear half with its
  // weapon on top; sensors on the front deck.
  gtank: {
    url: 'assets/galex-battle-tank.gltf', scale: 4, origin: [0, -0.641, 0.3], yaw: Math.PI,
    parts: {
      hull: ['Chassis', 'body', 'team'], skirts: ['Box', 'body', 0x2e3338], turret: ['Turret', 'torso', 'team'],
      track0: ['Left_track', 'body', 0x23272b], track1: ['Right_track', 'body', 0x23272b],
      sensors: ['Sensors', 'body', 0x8a949c], exhaust: ['Exhaust', 'body', 0x3a3f45],
    },
    attach: ['Attach_Point'], mounts: 'gtank',
    walk: { bob: 0.05 }, crouch: { drop: 0.12 },
    torsoPivot: 'turret',
    military: {
      kind: { hull: 'CAMO', turret: 'CAMO', skirts: 'DARK', track0: 'DARK', track1: 'DARK', sensors: 'FRAME', exhaust: 'DARK' },
      marks: { hull: { roundel: { dx: 0.8, dz: 1.75, r: 0.7 } }, turret: { twin: { off: 0.78, w: 0.12 } } },
    },
  },
  // The Land Fortress: front +z (the hull gun's attach point there); a broad turret in the middle with a well where its
  // two 120mm Cannons sit side by side, four track units at the corners.
  gfortress: {
    url: 'assets/galex-land-fortress.gltf', scale: 6, origin: [0, -0.537, 0.12], yaw: 0,
    parts: {
      hull: ['Chassis', 'body', 'team'], turret: ['Turret', 'torso', 'team'],
      track0: ['TRack_2', 'body', 0x23272b], track1: ['Track', 'body', 0x23272b], track2: ['Track_3', 'body', 0x23272b], track3: ['Track_4', 'body', 0x23272b],
    },
    attach: ['Attach_Point', 'Attach_Point_Copy', 'Attach_Point_Copy_Copy'], mounts: 'gfortress',
    walk: { bob: 0.04 }, crouch: { drop: 0.15 },
    torsoPivot: 'turret',
    military: {
      kind: { hull: 'CAMO', turret: 'CAMO', track0: 'DARK', track1: 'DARK', track2: 'DARK', track3: 'DARK' },
      marks: { hull: { roundel: { dx: -1.3, dz: 2.4, r: 0.8 } }, turret: { ring: 0.55 } },
    },
  },
  // The Mobile Mortar (v121): a wheeled truck, front +z (the barrel leans that way). The mortar's box and tube turn
  // (the torso, about the box's middle, which is the model's origin in x and z); the four wheels (axles across the hull,
  // group 'wheel') roll as it drives: s.phase, with UNIT_TYPES.gmortar.stride = the wheel's rim, so one turn a stride.
  // Parts by node number: two nodes share each of the names Cylinder and Cylinder_Copy.
  gmortar: {
    url: 'assets/galex-mobile-mortar.gltf', scale: 3.2,   // (v123: 80% of v121's 4)
    origin: [0, -0.5, 0.209], yaw: 0,
    parts: {
      hull: [3, 'body', 'team'], mount: [1, 'torso', 'team'], tube: [2, 'torso', 0x3a3f45],
      wheel0: [4, 'wheel', 0x23272b], wheel1: [5, 'wheel', 0x23272b], wheel2: [6, 'wheel', 0x23272b], wheel3: [7, 'wheel', 0x23272b],
    },
    walk: { bob: 0.03 }, crouch: { drop: 0.1 },
    torsoPivot: 'mount',
    military: {
      kind: { hull: 'CAMO', mount: 'CAMO', tube: 'DARK', wheel0: 'DARK', wheel1: 'DARK', wheel2: 'DARK', wheel3: 'DARK' },
      marks: { hull: { roundel: { dx: 0, dz: -1.8, r: 0.55 } }, mount: { ring: 0.35 } },
    },
  },
  // The PFL's Technical (v140): a pickup truck, front +z, with a weapon pylon in the bed (the torso: it turns, with
  // the weapon on its attach point) and a second weapon on the dashboard in front of the passenger seat (a swivel
  // mount, units/mounts.js). Two soldiers sit on the seats (drawn by mech.js with the Infantry). The back wheels are
  // bigger than the front ones; all roll with s.phase (UNIT_TYPES.technical.stride: the back wheels' rim).
  technical: {
    url: 'assets/technical.gltf', scale: 2.2, origin: [0, -0.757, 0.098], yaw: 0,
    parts: {
      chassis: ['chassis', 'body', 'team'], pylon: ['Weapon_pylon_', 'torso', 0x3a3f45],
      seat0: ['Seat_1', 'body', 0x4a4038], seat1: ['Seat_2', 'body', 0x4a4038],
      wheel0: ['Left_back_wheel', 'wheel', 0x23272b], wheel1: ['Right_back_wheel', 'wheel', 0x23272b],
      wheel2: ['Left_front_wheel', 'wheel', 0x23272b], wheel3: ['Right_front_wheel', 'wheel', 0x23272b],
    },
    attach: ['Attach_Point_1', 'Attach_Point_2'], mounts: 'technical',
    walk: { bob: 0.03 }, crouch: { drop: 0.08 },
    torsoPivot: 'pylon',
    military: {
      kind: { chassis: 'CAMO', pylon: 'DARK', seat0: 'DARK', seat1: 'DARK', wheel0: 'DARK', wheel1: 'DARK', wheel2: 'DARK', wheel3: 'DARK' },
      marks: { chassis: { roundel: { dx: 0, dz: 2.2, r: 0.45 } } },
    },
  },
  // Buildings: every part stays put. Their front (+z) faces the middle of the map (units come out that way).
  // The HQ: the main building on a big pad that spreads out in front of it (the pad is open ground).
  hq: {
    url: 'assets/hq.gltf', scale: 7.5, origin: [0, -0.655, 0], yaw: Math.PI * 0.75,
    parts: {
      main: [1, 'root', 'team'], mast: [2, 'root', 0x3a3f45], crate: [3, 'root', 0x8a949c], pad: [4, 'root', 0x59616a],
      light0: [5, 'root', 0xe8b02a], light1: [6, 'root', 0xe8b02a], tank0: [7, 'root', 0x9aa3ab], tank1: [8, 'root', 0x9aa3ab],
    },
  },
  // The Insectoids' HQ (v118): the hive (node 2) and its stalk (node 1). Turned round so the tunnel in one arm faces
  // the HQ's front (+z, the middle of the map); about 17 across, its core 5.6 high, the stalk 9.3. Painted by
  // world/insecthqview.js.
  ihq: {
    url: 'assets/insectoid-hq.gltf', scale: 550, origin: [0, -0.005, 0], yaw: Math.PI,
    parts: { main: [2, 'root', 'team'], spire: [1, 'root', 'team'] },
  },
  // The Insectoids' Science Academy (v119): their Mech Lab. A long block (its ends +z / -z, the front +z) with a
  // raised ribbed middle, a hooded doorway at each end and an egg pod at each corner; about 12 long, 12 wide with the
  // pods, 4.2 high. Painted by world/academypaint.js (material 'academy': `kind` per part).
  iacademy: {
    url: 'assets/insectoid-academy.gltf', scale: 6, origin: [0, -0.5, 0], yaw: 0, material: 'academy',
    parts: { main: [1, 'root', 'team'], pod0: [2, 'root', 'team'], pod1: [3, 'root', 'team'], pod2: [4, 'root', 'team'], pod3: [5, 'root', 'team'] },
    kind: { main: 'main', pod0: 'pod', pod1: 'pod', pod2: 'pod', pod3: 'pod' },
  },
  mechlab: {
    url: 'assets/mech-lab.gltf', scale: 4.4, origin: [0.25, -0.6, 0.1], yaw: 0,
    parts: {
      valve: [1, 'root', 0xe8b02a], main: [2, 'root', 'team'], tank0: [3, 'root', 0x9aa3ab], tank1: [4, 'root', 0x9aa3ab],
      pad0: [5, 'root', 0x59616a], pad1: [6, 'root', 0x59616a],
    },
    // Painted as a military building (world/buildingpaint.js): which paint each part gets, and the layout.
    paint: {
      parts: { valve: 'valve', main: 'main', tank0: 'tank', tank1: 'tank', pad0: 'crate', pad1: 'crate' },
      label: null, plinth: 0.6, windows: [3.0, 3.8], band: [4.6, 5.1], roof: 5.4, door: [-0.25, 1.25, 2.6], name: [-0.25, 0.4, 5.5, 1.6], tankBand: 1.5,
    },
  },
  // The FOB (v75, assets/fob.gltf): an arched hut (its open end the front, +z) with a dish mast, an octagon turret pad
  // on its right (FOB_TYPE.turretPads), crates and two tanks. Drawn at 11 world units per model unit, so its octagon
  // is about the size of the HQ's.
  fob: {
    url: 'assets/fob.gltf', scale: 11, origin: [0, -0.03, 0.275], yaw: 0,
    parts: {
      main: [2, 'root', 'team'], dish: [1, 'root', 0x9aa3ab], pad: [6, 'root', 0x59616a],
      crate0: [3, 'root', 0x6f6a58], crate1: [4, 'root', 0x6f6a58], crate2: [5, 'root', 0x6f6a58],
      tank0: [7, 'root', 0x9aa3ab], tank1: [8, 'root', 0x9aa3ab],
    },
    paint: {
      parts: { main: 'main', dish: 'plain', pad: 'pad', crate0: 'crate', crate1: 'crate', crate2: 'crate', tank0: 'tank', tank1: 'tank' },
      label: 'FOB', plinth: 0.45, windows: [2.0, 2.7], band: [3.6, 4.1], roof: 5.6, door: [0, 2.2, 3.4], name: [0, -0.5, 4.5, 4.5], tankBand: 1.6,
    },
  },
  // The Research Lab (v86, assets/research-lab.gltf): an L-shaped block with a rooftop room and an aerial mast, its long
  // side running back; a round tank behind it. Front +z, the long side on its right.
  reslab: {
    url: 'assets/research-lab.gltf', scale: 4.4, origin: [0.3, -0.5358, 0.8], yaw: 0,
    parts: { main: [1, 'root', 'team'], tank: [2, 'root', 0x9aa3ab] },
    paint: {
      parts: { main: 'main', tank: 'tank' },
      label: 'R&D', plinth: 0.45, windows: [1.6, 2.3], band: [2.75, 3.15], roof: 3.6, door: [4.4, 1.0, 2.0], name: [-1.6, -2.5, 3.8, 1.0], tankBand: 1.0,
    },
  },
  barracks: {
    url: 'assets/barracks.gltf', scale: 5.8, origin: [0.1, -0.55, -0.06], yaw: 0,
    parts: {
      main: [1, 'root', 'team'], tank: [2, 'root', 0x9aa3ab], crate0: [3, 'root', 0x6f6a58], crate1: [4, 'root', 0x6f6a58],
    },
    paint: {
      parts: { main: 'main', tank: 'tank', crate0: 'crate', crate1: 'crate' },
      label: null, plinth: 0.35, windows: [1.2, 1.85], band: [1.95, 2.3], roof: 2.6, door: [-0.3, 1.0, 1.75], name: [-0.3, 0.2, 3.8, 3.8], tankBand: 2.0,   // (an emblem on the roof: label '*')
    },
  },
};

// Read a glTF file's mesh nodes: node (by name or number) -> BufferGeometry in model space (node transform applied).
// A node may hold several primitives sharing one vertex list (one per material): they are drawn as one.
export async function loadGltf(url) {
  const g = await (await fetch(url)).json();
  const bin = Uint8Array.from(atob(g.buffers[0].uri.split(',')[1]), c => c.charCodeAt(0)).buffer;
  const acc = i => {
    const a = g.accessors[i], bv = g.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
    return new T(bin, (bv.byteOffset || 0) + (a.byteOffset || 0), a.count * n);
  };
  return {
    json: g,
    // prim: just that one primitive (one material) of the node's mesh, so a part can be coloured in two colours.
    node(name, prim = null) {
      const node = this.find(name);
      if (!node || node.mesh === undefined) throw new Error(`${url}: no part "${name}"`);
      const all = g.meshes[node.mesh].primitives, prims = prim === null ? all : [all[prim]], p0 = prims[0];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(acc(p0.attributes.POSITION)), 3));
      if (p0.indices !== undefined) geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(prims.flatMap(p => [...acc(p.indices)])), 1));
      geo.applyMatrix4(this.matrix(node));
      return geo;
    },
    find(name) { return typeof name === 'number' ? g.nodes[name] : g.nodes.find(n => n.name === name); },
    // An attach point: the middle of its marker (a small cube), in model units.
    attachPoint(name) { const geo = this.node(name); geo.computeBoundingBox(); return geo.boundingBox.getCenter(new THREE.Vector3()); },
    matrix(node) { return new THREE.Matrix4().compose(new THREE.Vector3(...(node.translation || [0, 0, 0])), new THREE.Quaternion(...(node.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(node.scale || [1, 1, 1]))); },
  };
}

// The parts of a model spec as geometries in world units (origin on the ground, front +z). Returns
// { geos, scale, attach }: attach, the model's weapon attach points (spec.attach: node names, in order: weapon 1 goes
// on the first) in the same world units, as [{ x, y, z }]. The attach point markers themselves aren't drawn.
export async function modelGeometries(spec, base = '') {
  const file = await loadGltf(base + spec.url), geos = {}, all = new THREE.Box3();
  const place = new THREE.Matrix4().makeRotationY(spec.yaw || 0).multiply(new THREE.Matrix4().makeTranslation(-spec.origin[0], -spec.origin[1], -spec.origin[2]));
  for (const [key, [name, , , prim]] of Object.entries(spec.parts)) {
    const geo = file.node(name, prim ?? null);
    geo.applyMatrix4(place);
    geo.computeBoundingBox();
    all.union(geo.boundingBox);
    geos[key] = geo;
  }
  const K = spec.scale || spec.height / (all.max.y - all.min.y);
  for (const geo of Object.values(geos)) { geo.applyMatrix4(new THREE.Matrix4().makeScale(K, K, K)); geo.computeBoundingBox(); }
  const raw = (spec.attach || []).map(name => {
    if (!file.find(name)) throw new Error(`${spec.url}: no attach point "${name}"`);
    return file.attachPoint(name);
  });
  const attach = raw.map(p => { const v = p.clone().applyMatrix4(place).multiplyScalar(K); return { x: v.x, y: v.y, z: v.z }; });
  // (raw: in the model's own units; place: model -> standing on the origin, facing +z, before scaling by K)
  return { geos, scale: K, attach, raw, place };
}


export class ModelView {
  // opts.military: draw it with the military paint (spec.military; the Testing Area).
  constructor(group, spec, max = 200, opts = {}) {
    this.group = group;
    this.spec = spec;
    this.mil = !!(opts.military && spec.military);
    this.max = max;
    this.ready = false;
    this.meshes = {};
    this.material = spec.material === 'chitin' ? chitinMaterial() : paintedMaterial();
    this._t = new THREE.Matrix4(); this._rm = new THREE.Matrix4(); this._c = new THREE.Color(); this._e = new THREE.Euler(); this._e2 = new THREE.Euler();
    this._p = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3();
    this.g = {};
    for (const k of ['root', 'body', 'torso', 'thigh0', 'thigh1', 'calf0', 'calf1', 'foot0', 'foot1']) this.g[k] = new THREE.Matrix4();
  }

  async load(base = '') {
    const S = this.spec;
    // Model -> world: stand the origin on the ground, face +z, scale to the unit's height.
    const { geos, scale: K, attach, place } = await modelGeometries(S, base);
    this.attach = attach;                 // weapon attach points (world units, unit frame)
    // Weapon models on the attach points (units/weaponview.js), for a vehicle built that way (spec.mounts: its type).
    this.weapons = null;
    if (S.mounts) {
      const wmat = this.mil ? militaryMaterial(MIL.GUN, null, { instanced: false }) : this.material;
      this.weapons = new WeaponMounts(this.group, wmat, S.mounts, new THREE.Matrix4().makeScale(K, K, K).multiply(place), this.max);
      if (this.mil) this.weapons.prep = edgeData;
      await this.weapons.load(base, loadGltf);
    }
    this.joints = {};
    for (const [key, geo] of Object.entries(geos)) {
      const b = geo.boundingBox;
      // Joint: the middle of the part's highest points (the top 12% of its height).
      const pos = geo.attributes.position, top = b.max.y - (b.max.y - b.min.y) * 0.12, j = new THREE.Vector3();
      let n = 0;
      for (let k = 0; k < pos.count; k++) if (pos.getY(k) >= top) { j.x += pos.getX(k); j.z += pos.getZ(k); n++; }
      this.joints[key] = new THREE.Vector3(j.x / n, b.max.y - (b.max.y - b.min.y) * 0.06, j.z / n);
      let flat = geo.toNonIndexed();
      flat.computeVertexNormals();
      // A painted building: its own material per part, and per instance its team / wreck / flash (aState).
      // Military paint (the Testing Area): its own material per part (kind, team marks), aState per instance too.
      let mesh;
      if (this.mil) mesh = milMesh(flat, MIL[S.military.kind[key] || 'FRAME'], S.military.marks[key], this.max);
      else {
        const mat = S.paint ? buildingMaterial(S.paint.parts[key] || 'plain', S.paint) : S.material === 'academy' ? academyMaterial(S.kind[key]) : this.material;
        if (S.paint || S.material === 'academy') flat.setAttribute('aState', new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3).setUsage(THREE.DynamicDrawUsage));
        mesh = new THREE.InstancedMesh(flat, mat, this.max);
      }
      mesh.count = 0;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.setColorAt(0, this._c.setHex(0xffffff));
      if (S.material === 'academy') mesh.onBeforeRender = tickAcademy;     // (its glow's clock)
      this.group.add(mesh);
      this.meshes[key] = mesh;
    }
    // The torso turns about the middle of the body (or the turret head).
    const tb = new THREE.Box3();
    for (const [key, [, grp]] of Object.entries(S.parts)) if (grp === 'torso' && (!S.torsoPivot || key === S.torsoPivot)) tb.union(this.meshes[key].geometry.boundingBox || (this.meshes[key].geometry.computeBoundingBox(), this.meshes[key].geometry.boundingBox));
    this.torsoPivot = tb.isEmpty() ? new THREE.Vector3() : tb.getCenter(new THREE.Vector3());
    // Many legs (spec.legs): each leg's hip, the middle of its first part's innermost points in its upper half (seen
    // from the middle of the body), and the way it points out (for the lift).
    if (S.legs) {
      const mid = new THREE.Box3();
      for (const [key, [, grp]] of Object.entries(S.parts)) if (grp !== 'leg') mid.union(geos[key].boundingBox);
      const c = mid.getCenter(new THREE.Vector3());
      this.hips = S.legs.map(chain => {
        const geo = geos[chain[0]], b = geo.boundingBox, pos = geo.attributes.position, half = (b.min.y + b.max.y) / 2;
        const o = b.getCenter(new THREE.Vector3()).sub(c).setY(0).normalize();
        let lo = Infinity;
        for (let k = 0; k < pos.count; k++) if (pos.getY(k) >= half) lo = Math.min(lo, (pos.getX(k) - c.x) * o.x + (pos.getZ(k) - c.z) * o.z);
        const h = new THREE.Vector3(); let n = 0, span = Math.max(b.max.x - b.min.x, b.max.z - b.min.z);
        for (let k = 0; k < pos.count; k++) if (pos.getY(k) >= half && (pos.getX(k) - c.x) * o.x + (pos.getZ(k) - c.z) * o.z <= lo + span * 0.12) { h.x += pos.getX(k); h.y += pos.getY(k); h.z += pos.getZ(k); n++; }
        return { at: h.divideScalar(n), out: o, axis: new THREE.Vector3(-o.z, 0, o.x) };
      });
      this.front = this.hips.reduce((best, h, i) => (h.out.z > this.hips[best].out.z ? i : best), 0);   // (the leg that rears up to strike)
      this.legOf = {};
      S.legs.forEach((chain, i) => { for (const key of chain) this.legOf[key] = i; });
      this.legM = S.legs.map(() => new THREE.Matrix4());
    }
    // Wheels (group 'wheel'): each turns about its own axle (the middle of its part, across the hull).
    this.wheels = {};
    for (const [key, [, grp]] of Object.entries(S.parts)) if (grp === 'wheel') this.wheels[key] = { at: geos[key].boundingBox.getCenter(new THREE.Vector3()), m: new THREE.Matrix4() };
    this.scale = K;
    this.ready = true;
  }

  begin() { this.n = 0; this.weapons?.begin(); }

  // Pose one unit (or wreck). s: { x, y, z, yaw, torsoYaw, phase, amp, flash, crouch, tiltX, tiltZ, sink, wreck,
  // weapons }: weapons, its loadout (weapon ids, or u.weapons) for a vehicle drawn with weapon models.
  pose(team, s) {
    if (!this.ready || this.n >= this.max) return;
    const S = this.spec, g = this.g, T = this._t, i = this.n++;
    const amp = s.amp || 0, cr = s.crouch || 0, W = S.walk || {}, C = S.crouch || {};
    this._e.set(s.tiltX || 0, s.yaw, s.tiltZ || 0, 'YXZ');
    g.root.compose(this._p.set(s.x, s.y - (s.sink || 0), s.z), this._q.setFromEuler(this._e), this._s.set(1, 1, 1));
    g.body.multiplyMatrices(g.root, T.makeTranslation(0, -Math.abs(Math.cos(s.phase || 0)) * (W.bob || 0) * amp - (C.drop || 0) * cr, 0));
    const P = this.torsoPivot;
    g.torso.copy(g.body).multiply(T.makeTranslation(P.x, 0, P.z)).multiply(this._r(0, s.torsoYaw || 0)).multiply(T.makeTranslation(-P.x, 0, -P.z));
    if (W.hip && !S.legs) for (const k of [0, 1]) {
      const ph = (s.phase || 0) + k * Math.PI;
      const hip = -Math.sin(ph) * W.hip * amp - (C.hip || 0) * cr;                     // + swings the foot back
      const knee = (0.15 + Math.max(0, Math.cos(ph))) * W.knee * amp + (C.knee || 0) * cr;
      this._joint(g[`thigh${k}`], g.body, this.joints[`thigh${k}`], hip);
      this._joint(g[`calf${k}`], g[`thigh${k}`], this.joints[`calf${k}`], knee);
      this._joint(g[`foot${k}`], g[`calf${k}`], this.joints[`foot${k}`], -(hip + knee));    // foot stays flat
    }
    // Many legs: each swings round its hip and lifts its foot in turn (gait); the front one rears up to strike.
    if (S.legs) {
      const st = s.strike > 0 ? Math.sin((1 - s.strike) * Math.PI) : 0;
      this.hips.forEach((h, k) => {
        const ph = (s.phase || 0) + S.gait[k];
        const swing = Math.sin(ph) * (W.swing || 0) * amp, lift = Math.max(0, Math.cos(ph)) * (W.lift || 0) * amp + (k === this.front ? st * (W.strike || 0) : 0) - 0.25 * cr;
        const M = this.legM[k], a = h.at;
        M.copy(g.body).multiply(T.makeTranslation(a.x, a.y, a.z)).multiply(this._rm.makeRotationY(swing)).multiply(T.makeRotationAxis(h.axis, lift)).multiply(T.makeTranslation(-a.x, -a.y, -a.z));
      });
    }
    for (const w of Object.values(this.wheels)) w.m.copy(g.body).multiply(T.makeTranslation(w.at.x, w.at.y, w.at.z)).multiply(this._rm.makeRotationX(s.phase || 0)).multiply(T.makeTranslation(-w.at.x, -w.at.y, -w.at.z));
    const flash = s.flash || 0;
    for (const [key, [, grp, color]] of Object.entries(S.parts)) {
      const mesh = this.meshes[key];
      mesh.setMatrixAt(i, grp === 'leg' ? (S.legs ? this.legM[this.legOf[key]] : g[key]) : grp === 'wheel' ? this.wheels[key].m : g[grp]);
      this._c.setHex(color === 'team' ? TEAM[team] : color);
      if (color === 'team' && (S.material === 'chitin' || S.material === 'academy')) this._c.lerp(SHELL, 0.6);     // (an Insectoid's carapace: the team colour in the shell's own)
      if (s.wreck) this._c.multiplyScalar(0.25).offsetHSL(0, -0.3, 0);
      if (flash > 0) this._c.lerp(WHITE, Math.min(1, flash * 6));
      mesh.setColorAt(i, this._c);
      if (S.paint || this.mil || S.material === 'academy') mesh.geometry.attributes.aState.setXYZ(i, team, s.wreck ? 1 : 0, Math.max(0, flash));
    }
    // Its weapons, on its attach points in order (they turn with the torso).
    if (s.weapons) this.weapons?.add(s.weapons, g.torso, s.wreck, flash, g.body, s.torsoYaw || 0);
  }

  end() {
    if (!this.ready) return;
    this.weapons?.end();
    for (const mesh of Object.values(this.meshes)) {
      mesh.count = this.n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      if (mesh.geometry.attributes.aState) mesh.geometry.attributes.aState.needsUpdate = true;
    }
  }

  _joint(out, parent, j, a) {
    const T = this._t;
    out.copy(parent).multiply(T.makeTranslation(j.x, j.y, j.z)).multiply(this._r(a, 0)).multiply(T.makeTranslation(-j.x, -j.y, -j.z));
  }
  _r(ax, ay) { return this._rm.makeRotationFromEuler(this._e2.set(ax, ay, 0, 'YXZ')); }
}
