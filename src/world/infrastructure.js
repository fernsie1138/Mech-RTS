// Spaceport infrastructure and spacecraft (v59; no three.js): blueprints made of small pieces, like every building
// (world/buildings.js), so they break apart bit by bit. Each piece: kind (shapes.js), position and size in the
// building's frame (front -z), yaw, and optionally a tilt in its own frame (rx, rz); `supports` (what holds it up),
// `structural` (walls, legs, hulls: they block movement near the ground and count towards ruin / rubble), `detail`
// (high, thin or see-through parts: they block neither sight nor movement) and `explosive` (fuel tanks, a reactor
// core: they blow up when destroyed, damage.js).
//   infrastructure: bigpad, gantry, fueldepot, cargo, mast, radar, generator
//   spacecraft (set down on a landing pad in the editor: PAD_TOP): shuttle, lander, freighter (the rocket's blueprint
//   stays below so older maps and saved games holding one still load, but it is no longer offered: v137)
export const SPACECRAFT = ['shuttle', 'lander', 'freighter'];
export const INFRA = ['bigpad', 'gantry', 'fueldepot', 'cargo', 'mast', 'radar', 'generator'];
// Landing pads: how high their deck is over the ground (a ship set down on one stands on it).
export const PAD_TOP = { landingpad: 0.5, bigpad: 0.6 };
export const INFRA_NAMES = {
  bigpad: 'Large landing pad', gantry: 'Cargo gantry', fueldepot: 'Refuelling depot', cargo: 'Cargo terminal',
  mast: 'Servicing mast', radar: 'Radar station', generator: 'Power generator',
  shuttle: 'Shuttle', lander: 'Lander', freighter: 'Freighter', rocket: 'Rocket',
};

// piece(o): a piece with defaults (buildings.js)   C: the building palette   pick(rng, list)
export function infraBlueprints({ piece, C, pick }) {
  const add = (out, o) => out.push(piece(o)) - 1;
  const WHITE = 0xc2c4bf, DARK = 0x2e3439, GLOW = 0x6a7c7b, FOIL = 0xa88c4e;     // (v106: muted)

  // A lattice tower: n sections of four corner legs with cross braces on every face. Returns each section's legs.
  function lattice(out, { x = 0, z = 0, y0 = 0, w, h, n, color, hp = 60, leg = 0.32, base = [] }) {
    const sh = h / n, corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]], sections = [];
    const ang = Math.atan2(sh, w), len = Math.hypot(sh, w);
    let below = null;
    for (let k = 0; k < n; k++) {
      const yc = y0 + sh * (k + 0.5);
      const legs = corners.map(([cx, cz], c) => add(out, { role: 'leg', x: x + cx * w / 2, y: yc, z: z + cz * w / 2, sx: leg, sy: sh, sz: leg,
        color, hp, structural: true, supports: below ? [below[c]] : base, need: below ? 1 : 0.5 }));
      for (let f = 0; f < 4; f++) {
        const a = corners[f], b = corners[(f + 1) % 4];
        add(out, { role: 'brace', detail: true, x: x + (a[0] + b[0]) * w / 4, y: yc, z: z + (a[1] + b[1]) * w / 4, sx: len, sy: 0.12, sz: 0.12,
          yaw: f % 2 ? Math.PI / 2 : 0, rz: (k + f) % 2 ? ang : -ang, color, hp: hp * 0.4, supports: [legs[f], legs[(f + 1) % 4]], need: 0.5 });
      }
      sections.push(legs);
      below = legs;
    }
    return sections;
  }
  // A shipping container (or a stack of them).
  const container = (out, rng, x, y, z, o = {}) => add(out, { role: 'container', x, y, z, sx: 6, sy: 2.6, sz: 2.4, color: pick(rng, C.crate), hp: 140, structural: true, ...o });

  return {
    // ---------- infrastructure ----------
    // A large landing pad: a wide octagonal deck with a landing ring, chevrons and edge lights, blast deflectors
    // along the back and a control tower with a glass cab at the front corner.
    bigpad(rng) {
      const out = [], acc = C.hazard;
      const pad = add(out, { kind: 'frustum', role: 'floor', flat: true, x: 0, y: 0.3, z: 0, sx: 26, sy: 0.6, sz: 26, color: C.pad, hp: 1500 });
      add(out, { kind: 'cyl', role: 'mark', detail: true, x: 0, y: 0.62, z: 0, sx: 19, sy: 0.04, sz: 19, color: acc, hp: 300, supports: [pad] });
      add(out, { kind: 'cyl', role: 'mark', detail: true, x: 0, y: 0.64, z: 0, sx: 18, sy: 0.04, sz: 18, color: C.pad, hp: 300, supports: [pad] });
      add(out, { kind: 'cyl', role: 'mark', detail: true, x: 0, y: 0.66, z: 0, sx: 4, sy: 0.04, sz: 4, color: acc, hp: 300, supports: [pad] });
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI / 2 + Math.PI / 4;
        add(out, { role: 'mark', detail: true, x: Math.cos(a) * 10.6, y: 0.63, z: Math.sin(a) * 10.6, sx: 2.6, sy: 0.04, sz: 0.5, yaw: -a + Math.PI / 4, color: acc, hp: 300, supports: [pad] });
        add(out, { role: 'mark', detail: true, x: Math.cos(a) * 10.6, y: 0.63, z: Math.sin(a) * 10.6, sx: 2.6, sy: 0.04, sz: 0.5, yaw: -a - Math.PI / 4, color: acc, hp: 300, supports: [pad] });
      }
      for (let k = 0; k < 12; k++) {
        const a = (k + 0.5) / 12 * Math.PI * 2;
        add(out, { kind: 'cyl', role: 'light', detail: true, x: Math.cos(a) * 11.8, y: 0.75, z: Math.sin(a) * 11.8, sx: 0.4, sy: 0.3, sz: 0.4, color: k % 2 ? GLOW : acc, hp: 15, supports: [pad] });
      }
      // Blast deflectors behind the deck.
      for (const x of [-7.2, 0, 7.2]) add(out, { kind: 'batter', role: 'wall', x, y: 1.6, z: 14.2, sx: 7, sy: 3.2, sz: 1.3, color: C.concrete, hp: 220, structural: true });
      // Control tower.
      const tw = add(out, { kind: 'frustum', role: 'wall', x: 15.5, y: 3, z: -11, sx: 3.2, sy: 6, sz: 3.2, color: C.panel[0], hp: 260, structural: true });
      const cab = add(out, { kind: 'frustum', role: 'wall', x: 15.5, y: 7, z: -11, sx: 4.2, sy: 2, sz: 4.2, color: C.glass, hp: 90, supports: [tw] });
      const roof = add(out, { kind: 'frustum', role: 'roof', flat: true, x: 15.5, y: 8.2, z: -11, sx: 4.6, sy: 0.4, sz: 4.6, color: C.trim, hp: 70, supports: [cab] });
      add(out, { role: 'antenna', detail: true, x: 16.2, y: 9.6, z: -10.6, sx: 0.12, sy: 2.4, sz: 0.12, color: C.steel, hp: 15, supports: [roof] });
      add(out, { kind: 'cyl', role: 'light', detail: true, x: 14.8, y: 8.6, z: -11.4, sx: 0.5, sy: 0.4, sz: 0.5, color: 0xd9442e, hp: 15, supports: [roof] });
      // Fuel hydrants at two corners of the deck.
      for (const [x, z] of [[-9.5, -11.2], [9.5, 11.2]]) add(out, { role: 'hydrant', detail: true, x, y: 0.95, z, sx: 1, sy: 0.7, sz: 0.8, color: acc, hp: 30, supports: [pad] });
      return { pieces: out, footprint: { hw: 17.4, hd: 15.4 } };
    },

    // A gantry crane over a cargo yard: four legs on rails, a pair of girders, a trolley with its cab, a spreader
    // carrying a container, and containers stacked below.
    gantry(rng) {
      const out = [], col = pick(rng, C.crane);
      for (const z of [-3, 3]) add(out, { role: 'rail', detail: true, x: 0, y: 0.1, z, sx: 20, sy: 0.2, sz: 0.5, color: C.steel, hp: 200 });
      const ties = [];
      for (const x of [-8, 8]) {
        const legs = [-3, 3].map(z => {
          const bogie = add(out, { role: 'bogie', x, y: 0.45, z, sx: 1.8, sy: 0.9, sz: 1.2, color: C.trim, hp: 120, structural: true });
          return add(out, { role: 'leg', x, y: 0.9 + 4.4, z, sx: 0.8, sy: 8.8, sz: 0.8, color: col, hp: 150, structural: true, supports: [bogie] });
        });
        add(out, { role: 'brace', detail: true, x, y: 5, z: 0, sx: 0.3, sy: Math.hypot(6, 7.6), sz: 0.3, rx: Math.atan2(6, 7.6), color: col, hp: 60, supports: legs, need: 0.5 });
        ties.push(add(out, { role: 'tie', detail: true, x, y: 10.1, z: 0, sx: 1, sy: 0.9, sz: 7, color: col, hp: 120, supports: legs, need: 0.5 }));
      }
      const girders = [-1.1, 1.1].map(z => add(out, { role: 'girder', detail: true, x: 0, y: 11, z, sx: 17, sy: 1, sz: 0.7, color: col, hp: 140, supports: ties, need: 0.5 }));
      const trolley = add(out, { role: 'trolley', detail: true, x: 2, y: 12, z: 0, sx: 2.6, sy: 1, sz: 3.2, color: C.trim, hp: 60, supports: girders, need: 0.5 });
      add(out, { role: 'cab', detail: true, x: 2, y: 9.7, z: -2.4, sx: 1.7, sy: 1.5, sz: 1.6, color: C.glass, hp: 40, supports: [trolley] });
      const cables = [1.2, 2.8].map(x => add(out, { role: 'cable', detail: true, x, y: 8.8, z: 0, sx: 0.08, sy: 5.8, sz: 0.08, color: C.steel, hp: 10, supports: [trolley] }));
      const spreader = add(out, { role: 'spreader', detail: true, x: 2, y: 5.8, z: 0, sx: 6.2, sy: 0.3, sz: 2.6, color: C.hazard, hp: 30, supports: cables, need: 0.5 });
      container(out, rng, 2, 4.35, 0, { detail: true, structural: false, supports: [spreader] });
      const c0 = container(out, rng, -4.2, 1.3, 0);
      container(out, rng, -4.2, 3.9, 0, { supports: [c0] });
      return { pieces: out, footprint: { hw: 9.2, hd: 3.8 } };
    },

    // A refuelling depot: two long tanks on saddles, a tall tank with a domed top (they blow up), a pipe rack, a
    // pump house and a fuelling arm.
    fueldepot(rng) {
      const out = [], acc = pick(rng, C.accent);
      add(out, { role: 'floor', flat: true, x: 0, y: 0.15, z: 0, sx: 18.4, sy: 0.3, sz: 13, color: C.concrete, hp: 400 });
      for (const z of [-3.6, 0.4]) {
        const saddles = [-6.5, -1.5].map(x => add(out, { role: 'saddle', x, y: 0.9, z, sx: 0.8, sy: 1.2, sz: 2.4, color: C.steel, hp: 90, structural: true }));
        const tank = add(out, { kind: 'hcyl', role: 'tank', x: -4, y: 2.7, z, sx: 7.6, sy: 2.9, sz: 2.9, color: pick(rng, C.tank), hp: 200, structural: true, explosive: true, supports: saddles, need: 0.5 });
        for (const x of [-6.6, -1.4]) add(out, { kind: 'hcyl', role: 'band', detail: true, x, y: 2.7, z, sx: 0.35, sy: 3, sz: 3, color: C.hazard, hp: 30, supports: [tank] });
      }
      const ring = add(out, { kind: 'cyl', role: 'wall', x: 4.5, y: 0.6, z: -2.6, sx: 5.2, sy: 0.6, sz: 5.2, color: C.concrete, hp: 300, structural: true });
      const tall = add(out, { kind: 'cyl', role: 'tank', x: 4.5, y: 3.9, z: -2.6, sx: 4.4, sy: 6, sz: 4.4, color: pick(rng, C.tank), hp: 260, structural: true, explosive: true, supports: [ring] });
      add(out, { kind: 'dome', role: 'roof', flat: true, x: 4.5, y: 7.5, z: -2.6, sx: 4.4, sy: 1.2, sz: 4.4, color: C.roof[0], hp: 80, supports: [tall] });
      add(out, { kind: 'cyl', role: 'band', detail: true, x: 4.5, y: 5.4, z: -2.6, sx: 4.5, sy: 0.4, sz: 4.5, color: acc, hp: 30, supports: [tall] });
      add(out, { role: 'ladder', detail: true, x: 6.8, y: 3.9, z: -2.6, sx: 0.15, sy: 6.6, sz: 0.6, color: C.steel, hp: 15, supports: [tall] });
      // Pipe rack.
      const posts = [-7, -2, 3].map(x => add(out, { role: 'post', x, y: 1.9, z: 4.4, sx: 0.3, sy: 3.2, sz: 0.3, color: C.steel, hp: 60, structural: true }));
      for (const [k, x] of [-7, -2, 3].entries()) add(out, { role: 'beam', detail: true, x, y: 3.4, z: 4.4, sx: 0.3, sy: 0.3, sz: 1.8, color: C.steel, hp: 30, supports: [posts[k]] });
      for (const [z, c] of [[4.0, C.steel], [4.8, acc]]) add(out, { kind: 'hcyl', role: 'pipe', detail: true, x: -2, y: 3.8, z, sx: 11, sy: 0.5, sz: 0.5, color: c, hp: 40, supports: posts, need: 0.34 });
      // Pump house.
      const ph = add(out, { role: 'wall', x: 6.6, y: 1.6, z: 3.8, sx: 3.2, sy: 2.6, sz: 2.6, color: C.panel[1], hp: 140, structural: true });
      add(out, { kind: 'frustum', role: 'roof', flat: true, x: 6.6, y: 3.1, z: 3.8, sx: 3.6, sy: 0.4, sz: 3, color: C.trim, hp: 60, supports: [ph] });
      add(out, { role: 'door', detail: true, x: 6.6, y: 1.3, z: 2.47, sx: 1, sy: 1.9, sz: 0.1, color: C.door, hp: 30, supports: [ph] });
      // Fuelling arm.
      const arm = add(out, { kind: 'cyl', role: 'post', x: 8.4, y: 2.8, z: -5.4, sx: 0.55, sy: 5.2, sz: 0.55, color: C.hazard, hp: 80, structural: true });
      const boom = add(out, { role: 'boom', detail: true, x: 8.4, y: 5.25, z: -3, sx: 0.35, sy: 0.35, sz: 5, color: C.hazard, hp: 30, supports: [arm] });
      add(out, { kind: 'cyl', role: 'hose', detail: true, x: 8.4, y: 3.9, z: -0.7, sx: 0.25, sy: 2.6, sz: 0.25, color: DARK, hp: 10, supports: [boom] });
      return { pieces: out, footprint: { hw: 9.2, hd: 6.5 } };
    },

    // A cargo terminal: a shed with three cargo doors behind a loading dock, a conveyor feeding a container, a
    // container stack and a cargo loader.
    cargo(rng) {
      const out = [], acc = pick(rng, C.accent), wallc = pick(rng, C.hangar);
      add(out, { role: 'floor', flat: true, x: 0, y: 0.3, z: 2.7, sx: 14, sy: 0.6, sz: 6.6, color: C.floor, hp: 400 });
      const walls = [
        add(out, { role: 'wall', x: 0, y: 2.8, z: 5.7, sx: 14, sy: 5, sz: 0.6, color: wallc, hp: 220, structural: true }),
        add(out, { role: 'wall', x: -7, y: 2.8, z: 2.7, sx: 0.6, sy: 5, sz: 6, color: wallc, hp: 160, structural: true }),
        add(out, { role: 'wall', x: 7, y: 2.8, z: 2.7, sx: 0.6, sy: 5, sz: 6, color: wallc, hp: 160, structural: true }),
        ...[-2.35, 2.35].map(x => add(out, { role: 'wall', x, y: 2.8, z: -0.3, sx: 0.8, sy: 5, sz: 0.8, color: C.trim, hp: 120, structural: true })),
      ];
      for (const x of [-4.65, 0, 4.65]) add(out, { role: 'door', x, y: 2.1, z: -0.25, sx: 3.8, sy: 3.6, sz: 0.3, color: C.door, hp: 70, structural: true, supports: walls, need: 0.2 });
      const lintel = add(out, { role: 'wall', x: 0, y: 4.6, z: -0.3, sx: 14.4, sy: 1.4, sz: 0.7, color: wallc, hp: 140, structural: true, supports: walls, need: 0.4 });
      add(out, { role: 'mark', detail: true, x: 0, y: 4.6, z: -0.68, sx: 10, sy: 0.35, sz: 0.06, color: acc, hp: 20, supports: [lintel] });
      const roof = add(out, { kind: 'frustum', role: 'roof', flat: true, x: 0, y: 5.6, z: 2.7, sx: 15, sy: 0.6, sz: 7.4, color: pick(rng, C.roof), hp: 150, supports: [...walls, lintel], need: 0.5 });
      for (const x of [-4, 3]) add(out, { kind: 'cyl', role: 'vent', detail: true, x, y: 6.2, z: 3, sx: 1, sy: 0.6, sz: 1, color: C.trim, hp: 25, supports: [roof] });
      // Loading dock, with a hazard edge.
      const dock = add(out, { role: 'dock', x: 0, y: 0.55, z: -2.1, sx: 14, sy: 1.1, sz: 3, color: C.concrete, hp: 300, structural: true });
      add(out, { role: 'mark', detail: true, x: 0, y: 1.12, z: -3.45, sx: 14, sy: 0.04, sz: 0.3, color: C.hazard, hp: 50, supports: [dock] });
      // Containers: a stack of two and one fed by the conveyor.
      const c0 = container(out, rng, 4.2, 1.3, -6.9);
      container(out, rng, 4.2, 3.9, -6.9, { supports: [c0] });
      container(out, rng, -2.6, 1.3, -6.9);
      const legs = [[-8.5, 0.9], [-4.5, 2.3]].map(([x, h]) => add(out, { kind: 'cyl', role: 'leg', x, y: h / 2, z: -6.9, sx: 0.3, sy: h, sz: 0.3, color: C.steel, hp: 40, structural: true }));
      add(out, { role: 'belt', detail: true, x: -6.2, y: 2, z: -6.9, sx: 6.6, sy: 0.3, sz: 1.2, rz: Math.atan2(2.2, 6), color: DARK, hp: 40, supports: legs, need: 0.5 });
      // Cargo loader.
      const ch = add(out, { role: 'vehicle', x: 8.6, y: 0.75, z: -6, sx: 2.2, sy: 0.9, sz: 3.2, color: C.hazard, hp: 70, structural: true });
      add(out, { role: 'cab', detail: true, x: 8.6, y: 1.9, z: -6.7, sx: 1.6, sy: 1.4, sz: 1.4, color: C.glass, hp: 30, supports: [ch] });
      for (const x of [7.9, 9.3]) add(out, { role: 'mast', detail: true, x, y: 2.1, z: -4.5, sx: 0.2, sy: 3.2, sz: 0.2, color: DARK, hp: 20, supports: [ch] });
      add(out, { role: 'forks', detail: true, x: 8.6, y: 0.5, z: -3.6, sx: 1.4, sy: 0.12, sz: 1.6, color: DARK, hp: 20, supports: [ch] });
      return { pieces: out, footprint: { hw: 10, hd: 8.4 } };
    },

    // A spacecraft servicing mast: a tall lattice tower on a plinth with service arms (umbilicals hanging from
    // them) at three levels, an elevator, a top platform with a beacon and a dish.
    mast(rng) {
      const out = [], col = pick(rng, [0xb8412e, 0xc9ccc8, 0x4f86b0]);
      const plinth = add(out, { role: 'base', x: 0, y: 0.5, z: 0, sx: 5, sy: 1, sz: 5, color: C.concrete, hp: 600, structural: true });
      const S = lattice(out, { y0: 1, w: 2.6, h: 21, n: 6, color: col, hp: 240, leg: 0.4, base: [plinth] });
      const top = add(out, { role: 'platform', detail: true, x: 0, y: 22.2, z: 0, sx: 3.8, sy: 0.4, sz: 3.8, color: C.trim, hp: 80, supports: S[5], need: 0.5 });
      for (const [k, y] of [[1, 7], [3, 12.8], [4, 18.4]]) {
        const sec = S[k];
        add(out, { role: 'platform', detail: true, x: 0, y: y - 0.5, z: 0, sx: 3.4, sy: 0.15, sz: 3.4, color: C.steel, hp: 40, supports: sec, need: 0.5 });
        const arm = add(out, { role: 'arm', detail: true, x: 4.6, y, z: 0, sx: 6.6, sy: 0.6, sz: 0.9, color: k === 3 ? C.hazard : col, hp: 60, supports: [sec[1], sec[2]], need: 0.5 });
        add(out, { role: 'hinge', detail: true, x: 1.5, y, z: 0, sx: 0.7, sy: 1.1, sz: 1.3, color: DARK, hp: 40, supports: [arm] });
        add(out, { kind: 'cyl', role: 'umbilical', detail: true, x: 7.6, y: y - 1.6, z: 0, sx: 0.3, sy: 2.6, sz: 0.3, color: k === 3 ? DARK : C.hazard, hp: 15, supports: [arm] });
      }
      for (const z of [-0.5, 0.5]) add(out, { role: 'rail', detail: true, x: -1.55, y: 11.5, z, sx: 0.12, sy: 21, sz: 0.12, color: C.steel, hp: 30, supports: [plinth] });
      add(out, { role: 'lift', detail: true, x: -2, y: 9, z: 0, sx: 1.2, sy: 2, sz: 1.4, color: C.panel[2], hp: 40, supports: S[2], need: 0.5 });
      const ant = add(out, { kind: 'cyl', role: 'antenna', detail: true, x: 0, y: 24.4, z: 0, sx: 0.2, sy: 4, sz: 0.2, color: C.steel, hp: 20, supports: [top] });
      add(out, { kind: 'cyl', role: 'light', detail: true, x: 0, y: 26.5, z: 0, sx: 0.5, sy: 0.4, sz: 0.5, color: 0xd9442e, hp: 10, supports: [ant] });
      add(out, { kind: 'dish', role: 'dish', detail: true, x: 1.1, y: 23, z: 1.1, sx: 1.6, sy: 0.5, sz: 1.6, rx: -0.7, color: WHITE, hp: 20, supports: [top] });
      return { pieces: out, footprint: { hw: 2.6, hd: 2.6 } };
    },

    // A radar station: a big tracking dish on a pedestal and yoke, a radome on a tower, a phased-array panel and
    // an equipment hut.
    radar(rng) {
      const out = [], acc = pick(rng, C.accent);
      add(out, { role: 'floor', flat: true, x: 0, y: 0.15, z: 0, sx: 14.8, sy: 0.3, sz: 10.6, color: C.concrete, hp: 400 });
      const hut = add(out, { role: 'wall', x: -4.2, y: 1.8, z: 2.4, sx: 5, sy: 3, sz: 4, color: C.panel[0], hp: 200, structural: true });
      add(out, { kind: 'frustum', role: 'roof', flat: true, x: -4.2, y: 3.5, z: 2.4, sx: 5.4, sy: 0.4, sz: 4.4, color: C.trim, hp: 70, supports: [hut] });
      add(out, { role: 'door', detail: true, x: -3, y: 1.3, z: 0.37, sx: 1, sy: 1.9, sz: 0.1, color: C.door, hp: 30, supports: [hut] });
      add(out, { role: 'light', detail: true, x: -3, y: 2.45, z: 0.35, sx: 0.9, sy: 0.14, sz: 0.2, color: acc, hp: 10, supports: [hut] });
      const ped = add(out, { kind: 'cyl', role: 'pedestal', x: 2, y: 2.3, z: -0.5, sx: 2, sy: 4, sz: 2, color: C.steel, hp: 200, structural: true });
      const tt = add(out, { kind: 'cyl', role: 'turntable', x: 2, y: 4.6, z: -0.5, sx: 3, sy: 0.6, sz: 3, color: C.trim, hp: 120, supports: [ped] });
      const yoke = [0.6, 3.4].map(x => add(out, { role: 'yoke', detail: true, x, y: 6, z: -0.5, sx: 0.4, sy: 2.6, sz: 0.5, color: C.trim, hp: 60, supports: [tt] }));
      const a = -0.7, nx = 0, ny = Math.cos(a), nz = Math.sin(a);         // the dish faces up and to the front
      const dish = add(out, { kind: 'dish', role: 'dish', x: 2, y: 7.4, z: -0.5, sx: 7.6, sy: 2, sz: 7.6, rx: a, color: WHITE, hp: 160, supports: yoke, need: 0.5 });
      add(out, { role: 'feed', detail: true, x: 2 + nx * 2.4, y: 7.4 + ny * 2.4, z: -0.5 + nz * 2.4, sx: 0.15, sy: 3.4, sz: 0.15, rx: a, color: C.steel, hp: 15, supports: [dish] });
      add(out, { kind: 'cyl', role: 'horn', detail: true, x: 2 + nx * 4.2, y: 7.4 + ny * 4.2, z: -0.5 + nz * 4.2, sx: 0.7, sy: 0.8, sz: 0.7, rx: a, color: acc, hp: 15, supports: [dish] });
      const tower = add(out, { kind: 'cyl', role: 'tower', x: 5.6, y: 2.8, z: 3, sx: 1.3, sy: 5, sz: 1.3, color: C.trim, hp: 160, structural: true });
      add(out, { kind: 'sphere', role: 'radome', x: 5.6, y: 7, z: 3, sx: 3.6, sy: 3.6, sz: 3.6, color: 0xe8e6dd, hp: 120, supports: [tower] });
      const legs = [-5.8, -3.2].map(x => add(out, { role: 'leg', x, y: 1.2, z: -3.6, sx: 0.3, sy: 2.2, sz: 0.3, color: C.steel, hp: 40, structural: true }));
      const panel = add(out, { role: 'array', x: -4.5, y: 2.9, z: -3.4, sx: 4, sy: 3.6, sz: 0.4, rx: 0.35, color: 0x3e4a57, hp: 110, structural: true, supports: legs, need: 0.5 });
      add(out, { role: 'mark', detail: true, x: -4.5, y: 2.9, z: -3.62, sx: 3.6, sy: 0.12, sz: 0.06, rx: 0.35, color: GLOW, hp: 10, supports: [panel] });
      return { pieces: out, footprint: { hw: 7.6, hd: 5.4 } };
    },

    // A fusion power generator: a reactor core in glowing bands under a domed cap (it blows up), two cooling
    // towers, a transformer yard with a pylon, and a control hut.
    generator(rng) {
      const out = [];
      add(out, { role: 'floor', flat: true, x: 0, y: 0.15, z: 0, sx: 18.4, sy: 0.3, sz: 15, color: C.concrete, hp: 400 });
      const base = add(out, { kind: 'cyl', role: 'wall', x: 1, y: 0.8, z: 0, sx: 7, sy: 1, sz: 7, color: C.trim, hp: 400, structural: true });
      const core = add(out, { kind: 'cyl', role: 'core', x: 1, y: 3.8, z: 0, sx: 5.2, sy: 5, sz: 5.2, color: C.panel[3], hp: 350, structural: true, explosive: true, supports: [base] });
      for (const y of [2.4, 4, 5.6]) add(out, { kind: 'cyl', role: 'band', detail: true, x: 1, y, z: 0, sx: 5.5, sy: 0.35, sz: 5.5, color: GLOW, hp: 40, supports: [core] });
      const cap = add(out, { kind: 'dome', role: 'roof', flat: true, x: 1, y: 7.1, z: 0, sx: 5.2, sy: 1.6, sz: 5.2, color: C.roof[0], hp: 120, supports: [core] });
      add(out, { kind: 'cyl', role: 'vent', detail: true, x: 1, y: 8.1, z: 0, sx: 1.2, sy: 0.8, sz: 1.2, color: GLOW, hp: 20, supports: [cap] });
      for (const z of [-3.6, 3.6]) {
        const t = add(out, { kind: 'hyper', role: 'tower', x: -5.5, y: 4.3, z, sx: 5, sy: 8, sz: 5, color: 0xb7b4aa, hp: 300, structural: true });
        add(out, { kind: 'cyl', role: 'band', detail: true, x: -5.5, y: 7.6, z, sx: 4.05, sy: 0.4, sz: 4.05, color: 0xd9442e, hp: 30, supports: [t] });
      }
      // Transformer yard.
      for (const z of [-4, -1.5, 1]) {
        const tr = add(out, { role: 'transformer', x: 6.6, y: 1.1, z, sx: 1.8, sy: 1.6, sz: 1.4, color: 0x4f5a52, hp: 90, structural: true });
        for (const dz of [-0.4, 0, 0.4]) add(out, { kind: 'cyl', role: 'insulator', detail: true, x: 6.6, y: 2.3, z: z + dz, sx: 0.2, sy: 0.8, sz: 0.2, color: 0xc8c2b0, hp: 10, supports: [tr] });
      }
      add(out, { kind: 'hcyl', role: 'conduit', detail: true, x: 5, y: 1.2, z: -1.5, sx: 2.2, sy: 0.7, sz: 0.7, color: GLOW, hp: 30, supports: [base] });
      const pyl = lattice(out, { x: 7, z: 4.8, y0: 0.3, w: 1.2, h: 8, n: 3, color: C.steel, hp: 60 });
      const arm = add(out, { role: 'crossarm', detail: true, x: 7, y: 8.5, z: 4.8, sx: 0.3, sy: 0.3, sz: 4.4, color: C.steel, hp: 30, supports: pyl[2], need: 0.5 });
      for (const dz of [-1.8, 0, 1.8]) add(out, { kind: 'cyl', role: 'insulator', detail: true, x: 7, y: 7.9, z: 4.8 + dz, sx: 0.2, sy: 0.9, sz: 0.2, color: 0xc8c2b0, hp: 10, supports: [arm] });
      const hut = add(out, { role: 'wall', x: 6.4, y: 1.5, z: -6.2, sx: 3.2, sy: 2.4, sz: 2.2, color: C.panel[1], hp: 120, structural: true });
      add(out, { kind: 'frustum', role: 'roof', flat: true, x: 6.4, y: 2.9, z: -6.2, sx: 3.6, sy: 0.4, sz: 2.6, color: C.trim, hp: 50, supports: [hut] });
      return { pieces: out, footprint: { hw: 9.2, hd: 7.5 } };
    },

    // ---------- spacecraft (front: +x is the nose; set down on a landing pad in the editor) ----------
    // A delta-wing shuttle on three landing legs: cabin and fuel sections (the fuel section blows up), nose cone,
    // canopy, wings, tail fin, three engine bells and two engine pods.
    shuttle(rng) {
      const out = [], hull = WHITE, acc = pick(rng, C.accent);
      const legs = [[4.2, 0], [-2.2, -1.5], [-2.2, 1.5]].map(([x, z]) => {
        const s = add(out, { kind: 'cyl', role: 'leg', x, y: 0.9, z, sx: 0.4, sy: 1.8, sz: 0.4, color: C.steel, hp: 180, structural: true });
        add(out, { kind: 'cyl', role: 'foot', detail: true, x, y: 0.08, z, sx: 0.9, sy: 0.15, sz: 0.9, color: DARK, hp: 20, supports: [s] });
        return s;
      });
      const fwd = add(out, { kind: 'hcyl', role: 'hull', x: 1.75, y: 2.9, z: 0, sx: 5.5, sy: 2.6, sz: 2.6, color: hull, hp: 160, structural: true, supports: legs, need: 0.34 });
      const aft = add(out, { kind: 'hcyl', role: 'hull', x: -3.25, y: 2.95, z: 0, sx: 4.5, sy: 2.8, sz: 2.8, color: hull, hp: 160, structural: true, explosive: true, supports: legs, need: 0.34 });
      add(out, { kind: 'xcone', role: 'nose', x: 5.9, y: 2.9, z: 0, sx: 2.8, sy: 2.6, sz: 2.6, color: hull, hp: 80, supports: [fwd] });
      add(out, { kind: 'xcone', role: 'nose', detail: true, x: 6.95, y: 2.9, z: 0, sx: 0.75, sy: 0.72, sz: 0.72, color: DARK, hp: 30, supports: [fwd] });
      add(out, { role: 'belly', detail: true, x: 0, y: 1.62, z: 0, sx: 9, sy: 0.2, sz: 1.8, color: DARK, hp: 60, supports: [fwd, aft], need: 0.5 });
      add(out, { kind: 'dome', role: 'canopy', detail: true, x: 3.6, y: 4, z: 0, sx: 1.9, sy: 0.9, sz: 1.5, color: C.glass, hp: 30, supports: [fwd] });
      add(out, { kind: 'hcyl', role: 'band', detail: true, x: 0.5, y: 2.9, z: 0, sx: 0.4, sy: 2.66, sz: 2.66, color: acc, hp: 30, supports: [fwd] });
      for (const [kind, z] of [['wingR', 3.7], ['wingL', -3.7]]) {
        const w = add(out, { kind, role: 'wing', x: -1.8, y: 2.1, z, sx: 6.5, sy: 0.3, sz: 4.8, color: hull, hp: 90, supports: [fwd, aft], need: 0.5 });
        add(out, { role: 'tip', detail: true, x: -4.6, y: 2.1, z: Math.sign(z) * 5.95, sx: 0.8, sy: 0.4, sz: 0.3, color: z > 0 ? 0x3fbf5a : 0xd9442e, hp: 10, supports: [w] });
      }
      add(out, { kind: 'wedge', role: 'fin', x: -4.3, y: 5.6, z: 0, sx: 0.3, sy: 3, sz: 3.4, yaw: -Math.PI / 2, color: hull, hp: 60, supports: [aft] });
      add(out, { role: 'mark', detail: true, x: -4.3, y: 5.2, z: 0, sx: 1.4, sy: 0.35, sz: 0.34, color: acc, hp: 10, supports: [aft] });
      for (const [y, z] of [[3.5, 0], [2.4, -0.8], [2.4, 0.8]]) add(out, { kind: 'xcone', role: 'engine', detail: true, x: -6.1, y, z, sx: 1.4, sy: 1.2, sz: 1.2, color: DARK, hp: 40, supports: [aft] });
      for (const z of [-0.95, 0.95]) add(out, { kind: 'hcyl', role: 'pod', detail: true, x: -4.6, y: 4.2, z, sx: 2.4, sy: 0.9, sz: 0.9, color: hull, hp: 40, supports: [aft] });
      return { pieces: out, footprint: { hw: 7.4, hd: 6.2 } };
    },

    // A lander: a gold-foil descent stage on four splayed legs with fuel spheres (they blow up) and an engine
    // bell, a cabin with windows, a docking hatch, a dish and thruster quads.
    lander(rng) {
      const out = [], hull = 0xd6d9db;
      const legs = [];
      for (const [dx, dz] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) {
        const ux = dx / Math.SQRT2, uz = dz / Math.SQRT2, yaw = Math.atan2(-uz, ux), tilt = 0.45;
        legs.push(add(out, { kind: 'cyl', role: 'leg', x: ux * 2.6, y: 1.5, z: uz * 2.6, sx: 0.36, sy: 3.2, sz: 0.36, yaw, rz: tilt, color: C.steel, hp: 140, structural: true }));
        add(out, { kind: 'cyl', role: 'foot', detail: true, x: ux * 3.3, y: 0.08, z: uz * 3.3, sx: 1, sy: 0.15, sz: 1, color: DARK, hp: 20, supports: [legs.at(-1)] });
      }
      const ds = add(out, { kind: 'frustum', role: 'hull', x: 0, y: 3.2, z: 0, sx: 4.6, sy: 2, sz: 4.6, color: FOIL, hp: 200, structural: true, supports: legs, need: 0.5 });
      for (const [x, z] of [[2.2, 0], [-2.2, 0], [0, 2.2], [0, -2.2]]) add(out, { kind: 'sphere', role: 'tank', x, y: 3.2, z, sx: 1.4, sy: 1.4, sz: 1.4, color: hull, hp: 60, explosive: true, supports: [ds] });
      add(out, { kind: 'bell', role: 'engine', detail: true, x: 0, y: 1.6, z: 0, sx: 1.6, sy: 1.4, sz: 1.6, color: DARK, hp: 40, supports: [ds] });
      const cab = add(out, { kind: 'frustum', role: 'hull', x: 0, y: 5.5, z: 0, sx: 3.4, sy: 2.6, sz: 3.4, color: hull, hp: 150, structural: true, supports: [ds] });
      for (const x of [-0.6, 0.6]) add(out, { role: 'window', detail: true, x, y: 5.9, z: -1.5, sx: 0.8, sy: 0.5, sz: 0.1, color: C.glass, hp: 10, supports: [cab] });
      add(out, { kind: 'cyl', role: 'hatch', detail: true, x: 0, y: 7, z: 0, sx: 1, sy: 0.4, sz: 1, color: C.trim, hp: 30, supports: [cab] });
      add(out, { kind: 'dish', role: 'dish', detail: true, x: 1.2, y: 7.3, z: 0.6, sx: 1, sy: 0.35, sz: 1, rx: -0.8, color: WHITE, hp: 10, supports: [cab] });
      add(out, { role: 'antenna', detail: true, x: -1, y: 7.6, z: 0.8, sx: 0.08, sy: 1.6, sz: 0.08, color: C.steel, hp: 8, supports: [cab] });
      for (const [x, z] of [[1.5, 1.5], [1.5, -1.5], [-1.5, -1.5], [-1.5, 1.5]]) add(out, { role: 'rcs', detail: true, x, y: 6.3, z, sx: 0.45, sy: 0.45, sz: 0.45, color: DARK, hp: 10, supports: [cab] });
      return { pieces: out, footprint: { hw: 3.8, hd: 3.8 } };
    },

    // A freighter (for a large pad): a long spine on four struts, three cargo pods each side, a bridge with a
    // window band, a wedge nose, two engine nacelles and a fuel tank (it blows up), a sensor mast.
    freighter(rng) {
      const out = [], hull = pick(rng, [0x8b96a0, 0x9a948a, 0x7d8c84]), acc = pick(rng, C.accent);
      const struts = [[7, 3.2], [7, -3.2], [-7, 3.2], [-7, -3.2]].map(([x, z]) => {
        const s = add(out, { role: 'leg', x, y: 1.2, z, sx: 0.7, sy: 2.4, sz: 0.7, color: C.steel, hp: 200, structural: true });
        add(out, { role: 'foot', detail: true, x, y: 0.1, z, sx: 1.4, sy: 0.2, sz: 1.4, color: DARK, hp: 30, supports: [s] });
        return s;
      });
      const spine = add(out, { role: 'hull', x: 0, y: 3.7, z: 0, sx: 18, sy: 2.6, sz: 4, color: hull, hp: 300, structural: true, supports: struts, need: 0.5 });
      add(out, { role: 'mark', detail: true, x: 0, y: 4.5, z: 0, sx: 17.6, sy: 0.3, sz: 4.06, color: acc, hp: 40, supports: [spine] });
      for (const z of [-4.1, 4.1]) for (const x of [-5.6, 0, 5.6]) add(out, { role: 'pod', x, y: 3.6, z, sx: 5.2, sy: 2.4, sz: 2.4, color: pick(rng, C.crate), hp: 110, structural: true, supports: [spine] });
      const br = add(out, { role: 'bridge', x: 6.5, y: 5.8, z: 0, sx: 4.5, sy: 1.6, sz: 3.4, color: hull, hp: 120, supports: [spine] });
      add(out, { role: 'window', detail: true, x: 8.78, y: 5.9, z: 0, sx: 0.12, sy: 0.45, sz: 3, color: C.glass, hp: 15, supports: [br] });
      add(out, { kind: 'wedge', role: 'nose', x: 10.5, y: 3.7, z: 0, sx: 4, sy: 2.6, sz: 3, yaw: -Math.PI / 2, color: hull, hp: 120, supports: [spine] });
      for (const z of [-1.7, 1.7]) {
        const n = add(out, { kind: 'hcyl', role: 'engine', x: -8.6, y: 5.9, z, sx: 7, sy: 2, sz: 2, color: C.trim, hp: 120, supports: [spine] });
        add(out, { kind: 'xcone', role: 'engine', detail: true, x: -12.6, y: 5.9, z, sx: 1.6, sy: 1.8, sz: 1.8, color: DARK, hp: 40, supports: [n] });
        add(out, { kind: 'hcyl', role: 'band', detail: true, x: -6, y: 5.9, z, sx: 0.4, sy: 2.05, sz: 2.05, color: acc, hp: 20, supports: [n] });
      }
      add(out, { kind: 'hcyl', role: 'tank', x: 0.5, y: 5.6, z: 0, sx: 8, sy: 1.6, sz: 1.5, color: pick(rng, C.tank), hp: 120, explosive: true, supports: [spine] });
      const mast = add(out, { role: 'mast', detail: true, x: 4, y: 7.6, z: 0, sx: 0.2, sy: 2.4, sz: 0.2, color: C.steel, hp: 15, supports: [br] });
      add(out, { kind: 'dish', role: 'dish', detail: true, x: 4, y: 8.9, z: 0, sx: 1.4, sy: 0.4, sz: 1.4, rx: -0.6, color: WHITE, hp: 10, supports: [mast] });
      for (const [x, z, c] of [[9, 2.1, 0x3fbf5a], [9, -2.1, 0xd9442e], [-12.1, 0, 0xffffff]]) add(out, { role: 'light', detail: true, x, y: 4.6, z, sx: 0.3, sy: 0.3, sz: 0.3, color: c, hp: 5, supports: [spine] });
      return { pieces: out, footprint: { hw: 13.4, hd: 5.4 } };
    },

    // A rocket standing on its four fins: a first stage (it blows up) with four engine bells, black roll bands,
    // an interstage, a second stage, a payload fairing and a nose cone.
    rocket(rng) {
      const out = [], acc = pick(rng, C.accent);
      const fins = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dz]) =>
        add(out, { kind: 'wedge', role: 'fin', x: dx * 3.1, y: 2, z: dz * 3.1, sx: 0.35, sy: 4, sz: 2.6, yaw: Math.atan2(-dx, -dz), color: DARK, hp: 120, structural: true }));
      const s1 = add(out, { kind: 'cyl', role: 'hull', x: 0, y: 6.6, z: 0, sx: 3.6, sy: 10, sz: 3.6, color: WHITE, hp: 260, structural: true, explosive: true, supports: fins, need: 0.5 });
      for (const [x, z] of [[0.8, 0.8], [0.8, -0.8], [-0.8, -0.8], [-0.8, 0.8]]) add(out, { kind: 'bell', role: 'engine', detail: true, x, y: 0.9, z, sx: 1, sy: 1.4, sz: 1, color: DARK, hp: 30, supports: [s1] });
      for (const y of [3.2, 10.2]) add(out, { kind: 'cyl', role: 'band', detail: true, x: 0, y, z: 0, sx: 3.66, sy: 1.2, sz: 3.66, color: DARK, hp: 30, supports: [s1] });
      const inter = add(out, { kind: 'cyl', role: 'hull', x: 0, y: 12.1, z: 0, sx: 3.4, sy: 1, sz: 3.4, color: DARK, hp: 120, supports: [s1] });
      const s2 = add(out, { kind: 'cyl', role: 'hull', x: 0, y: 15.6, z: 0, sx: 3, sy: 6, sz: 3, color: WHITE, hp: 180, supports: [inter] });
      add(out, { kind: 'cyl', role: 'band', detail: true, x: 0, y: 17.2, z: 0, sx: 3.06, sy: 0.5, sz: 3.06, color: acc, hp: 20, supports: [s2] });
      const fair = add(out, { kind: 'cyl', role: 'hull', x: 0, y: 20.1, z: 0, sx: 3.2, sy: 3, sz: 3.2, color: WHITE, hp: 120, supports: [s2] });
      const nose = add(out, { kind: 'cone', role: 'nose', x: 0, y: 23.4, z: 0, sx: 3.2, sy: 3.6, sz: 3.2, color: WHITE, hp: 80, supports: [fair] });
      add(out, { kind: 'cyl', role: 'tip', detail: true, x: 0, y: 25.6, z: 0, sx: 0.2, sy: 1.2, sz: 0.2, color: DARK, hp: 10, supports: [nose] });
      return { pieces: out, footprint: { hw: 4.6, hd: 4.6 } };
    },
  };
}
