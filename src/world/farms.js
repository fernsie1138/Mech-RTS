// Farms (v76; no three.js): fields, orchards, vineyards, greenhouses, barns, silos and the like, made of small pieces
// like every building (world/buildings.js), so they break apart bit by bit. Crops, trees, fences and other low or
// see-through parts are `detail` pieces: they block neither sight nor movement (mechs walk through a field, and
// blasts flatten it). Barns, sheds, silos, tanks and greenhouses are `structural`: they block movement and give cover.
// Each blueprint takes the building's rng, so the same spot always gets the same farm (crop colours, how many bales).
// Local frame as every building: x across, z depth (front -z), y up from the base.
//   farm (the original Farmland), farmwheat, farmcorn, farmveg, farmorchard, farmvine, farmgreen, farmbarn,
//   farmsilos, farmhydro, farmpaddock
export const FARMS = ['farm', 'farmwheat', 'farmcorn', 'farmveg', 'farmorchard', 'farmvine', 'farmgreen', 'farmbarn', 'farmsilos', 'farmhydro', 'farmpaddock'];
// Fields (crops) and farmyards (buildings): Random layout puts a field or two by a farmyard.
export const FARM_FIELDS = ['farm', 'farmwheat', 'farmcorn', 'farmveg', 'farmorchard', 'farmvine', 'farmgreen', 'farmhydro'];
export const FARM_YARDS = ['farmbarn', 'farmsilos', 'farmpaddock'];
export const FARM_NAMES = {
  farm: 'Farmland', farmwheat: 'Wheat field', farmcorn: 'Corn field', farmveg: 'Vegetable plots', farmorchard: 'Orchard',
  farmvine: 'Vineyard', farmgreen: 'Greenhouses', farmbarn: 'Barn and yard', farmsilos: 'Grain silos', farmhydro: 'Hydroponic farm',
  farmpaddock: 'Paddock and windpump',
};

// The farms' own colours.
const F = {
  soil: [0x5b4632, 0x664e36, 0x4f3d2b], soilDark: 0x433426, track: 0x7a6a50, grassy: 0x6a7a44,
  wheat: [[0xd6bd5c, 0xc9ac4c], [0xc8a848, 0xb89a40], [0xd9c477, 0xcbb262]], straw: 0xd8c06a, hay: [0xc9a94e, 0xb8994a, 0xd1b462],
  corn: [0x5f8f36, 0x6c9a3c, 0x557f30], tassel: 0xd9c46a,
  leaf: [0x5d8a3a, 0x6f9a3a, 0x7fa843, 0x4f7a32], cabbage: 0x8ab865, redCabbage: 0x7a3f6a, pumpkin: 0xd9822b, lettuce: 0xa6cf6a, carrot: 0x5f9a3a, bean: 0x4f8a36,
  fruit: [0xc8382e, 0xe0902a, 0xc9c44a], grape: [0x4a2550, 0x5e2f62, 0x3f2a4f], canopy: [0x4f7f34, 0x5d8a3a, 0x46722e],
  barn: [0x9a3b2e, 0x8a5a3a, 0x7a8a92, 0xb08a4a], wood: 0x7a5a3a, woodDark: 0x5a4130, post: 0x8a7458, rail: 0xa08a6a,
  tractor: [0x3f7a3a, 0xc23a2a, 0x2f6aa0, 0xd9a02a], tyre: 0x262a2e, trough: 0x6d7378, water: 0x4f8fa8, glow: 0x7fe08a, solar: 0x2a3d5a,
};

// piece(o): a piece with defaults (buildings.js)   C: the building palette   pick(rng, list)
export function farmBlueprints({ piece, C, pick }) {
  const add = (out, o) => out.push(piece(o)) - 1;
  const rr = (rng, a, b) => a + rng() * (b - a);

  // Ground under a field: a flat, low slab (walked over; it breaks up under fire like the rest).
  const soil = (out, w, d, color, x = 0, z = 0) => add(out, { role: 'floor', flat: true, detail: true, x, y: 0.04, z, sx: w, sy: 0.08, sz: d, color, hp: 200 });
  // A round hay bale lying on its side (yaw: which way its axis runs), or a square one.
  const bale = (out, rng, x, z, yaw = 0, y = 0.6) => add(out, { kind: 'hcyl', role: 'bale', detail: true, x, y, z, sx: 1.2, sy: 1.2, sz: 1.2, yaw, color: pick(rng, F.hay), hp: 25 });
  const sbale = (out, rng, x, z, y = 0.35, below = -1) => add(out, { role: 'bale', x, y, z, sx: 1.4, sy: 0.7, sz: 0.8, yaw: (rng() - 0.5) * 0.2, color: pick(rng, F.hay), hp: 25,
    structural: true, supports: below >= 0 ? [below] : [] });
  // A post-and-rail fence from (ax, az) to (bx, bz): posts every 2.5 or so, two rails.
  function fence(out, ax, az, bx, bz, color = F.post) {
    const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 2.5)), yaw = Math.atan2(-(bz - az), bx - ax), posts = [];
    for (let k = 0; k <= n; k++) posts.push(add(out, { role: 'post', detail: true, x: ax + (bx - ax) * k / n, y: 0.55, z: az + (bz - az) * k / n, sx: 0.16, sy: 1.1, sz: 0.16, color, hp: 15 }));
    for (const y of [0.45, 0.9]) add(out, { role: 'rail', detail: true, x: (ax + bx) / 2, y, z: (az + bz) / 2, sx: L, sy: 0.08, sz: 0.06, yaw, color: F.rail, hp: 12, supports: posts, need: 0.4 });
  }
  // A shed: a box body with a mono-pitch roof and a door at the front (-z). Returns the body.
  function shed(out, rng, { x, z, w, d, h, yaw = 0, color = pick(rng, F.barn), roof = pick(rng, C.roof), hp = 160, door = C.door }) {
    const c = Math.cos(yaw), s = Math.sin(yaw), at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const body = add(out, { role: 'wall', x, y: h / 2, z, sx: w, sy: h, sz: d, yaw, color, hp, structural: true });
    add(out, { kind: 'wedge', role: 'roof', flat: true, x, y: h + 0.4, z, sx: w + 0.5, sy: 0.8, sz: d + 0.5, yaw: yaw + Math.PI / 2, color: roof, hp: hp * 0.5, supports: [body] });
    const [dx, dz] = at(0, -d / 2 - 0.03);
    add(out, { role: 'door', detail: true, x: dx, y: Math.min(h * 0.4, 1.1), z: dz, sx: Math.min(w * 0.4, 2), sy: Math.min(h * 0.8, 2.2), sz: 0.08, yaw, color: door, hp: 30, supports: [body] });
    return body;
  }
  // A small farm tractor (body, cab, big back wheels) facing +x.
  function tractor(out, rng, x, z, yaw = 0) {
    const col = pick(rng, F.tractor), c = Math.cos(yaw), s = Math.sin(yaw), at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const body = add(out, { role: 'wall', x, y: 0.95, z, sx: 2.6, sy: 0.8, sz: 1.1, yaw, color: col, hp: 60, structural: true });
    const [cx, cz] = at(-0.5, 0);
    add(out, { role: 'cab', detail: true, x: cx, y: 1.85, z: cz, sx: 1.1, sy: 1.0, sz: 1.1, yaw, color: C.glass, hp: 20, supports: [body] });
    for (const [lx, lz, r] of [[-0.6, -0.75, 1.3], [-0.6, 0.75, 1.3], [0.9, -0.65, 0.8], [0.9, 0.65, 0.8]]) {
      const [wx, wz] = at(lx, lz);
      add(out, { kind: 'hcyl', role: 'wheel', detail: true, x: wx, y: r / 2, z: wz, sx: 0.4, sy: r, sz: r, yaw: yaw + Math.PI / 2, color: F.tyre, hp: 20, supports: [body] });
    }
  }
  // A cylindrical tank or bin on the ground, with a dome top.
  function silo(out, rng, x, z, r, h, color = pick(rng, C.tank), hp = 160) {
    const body = add(out, { kind: 'cyl', role: 'wall', x, y: h / 2, z, sx: r * 2, sy: h, sz: r * 2, color, hp, structural: true });
    add(out, { kind: 'dome', role: 'roof', flat: true, x, y: h + r * 0.25, z, sx: r * 2, sy: r * 0.5, sz: r * 2, color: C.roof[0], hp: hp * 0.4, supports: [body] });
    for (const y of [h * 0.3, h * 0.65]) add(out, { kind: 'cyl', role: 'band', detail: true, x, y, z, sx: r * 2 + 0.08, sy: 0.15, sz: r * 2 + 0.08, color: C.steel, hp: 20, supports: [body] });
    return body;
  }
  // A small fruit tree: trunk and round canopy, with fruit dotted on it.
  function fruitTree(out, rng, x, z, fruit) {
    const h = rr(rng, 1.2, 1.7), s = rr(rng, 2.1, 2.7);
    const trunk = add(out, { kind: 'cyl', role: 'trunk', detail: true, x, y: h / 2, z, sx: 0.3, sy: h, sz: 0.3, color: F.woodDark, hp: 20 });
    const top = add(out, { kind: 'sphere', role: 'canopy', detail: true, x, y: h + s * 0.38, z, sx: s, sy: s * 0.8, sz: s, color: pick(rng, F.canopy), hp: 20, supports: [trunk] });
    if (fruit != null) for (let k = 0; k < 4; k++) {
      const a = rng() * Math.PI * 2, e = rr(rng, -0.2, 0.5);
      add(out, { kind: 'sphere', role: 'fruit', detail: true, x: x + Math.cos(a) * s * 0.47, y: h + s * 0.38 + e * s * 0.4, z: z + Math.sin(a) * s * 0.47, sx: 0.28, sy: 0.28, sz: 0.28, color: fruit, hp: 5, supports: [top] });
    }
  }

  // A cow (facing +x): body on four legs, head, now and then a patch.
  function cow(out, rng, x, z, yaw) {
    const col = rng() < 0.5 ? 0xe8e6e0 : 0x7a4a2e, c = Math.cos(yaw), s = Math.sin(yaw), at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    const body = add(out, { role: 'animal', detail: true, x, y: 0.95, z, sx: 1.5, sy: 0.7, sz: 0.65, yaw, color: col, hp: 10 });
    for (const [lx, lz] of [[-0.55, -0.22], [-0.55, 0.22], [0.55, -0.22], [0.55, 0.22]]) { const [lxx, lzz] = at(lx, lz); add(out, { role: 'animal', detail: true, x: lxx, y: 0.32, z: lzz, sx: 0.16, sy: 0.64, sz: 0.16, yaw, color: 0x3a332c, hp: 5, supports: [body] }); }
    const [hx, hz] = at(0.9, 0);
    add(out, { role: 'animal', detail: true, x: hx, y: 1.05, z: hz, sx: 0.45, sy: 0.42, sz: 0.38, yaw, color: col === 0x7a4a2e ? 0x6a3e26 : 0x2c2a28, hp: 5, supports: [body] });
    if (col !== 0x7a4a2e) { const [px, pz] = at(-0.1, 0); add(out, { role: 'animal', detail: true, x: px, y: 1.1, z: pz, sx: 0.6, sy: 0.5, sz: 0.68, yaw, color: 0x2c2a28, hp: 5, supports: [body] }); }
  }

  return {
    // Wheat: golden rows in two blocks either side of a cart track, round bales on the cut strip, a grain bin.
    farmwheat(rng) {
      const out = [], crop = pick(rng, F.wheat);
      soil(out, 18, 14, pick(rng, F.soil));
      add(out, { role: 'floor', flat: true, detail: true, x: 0, y: 0.06, z: 0, sx: 1.6, sy: 0.08, sz: 14, color: F.track, hp: 200 });
      for (const side of [-1, 1]) for (let r = 0; r < 10; r++) {
        if (side > 0 && r >= 7) continue;                                   // (the cut strip)
        add(out, { role: 'crop', detail: true, x: side * 4.6, y: 0.45, z: -6.2 + r * 1.3, sx: 7, sy: 0.9, sz: 0.85, color: crop[r % 2], hp: 8 });
      }
      for (let k = 0, n = 2 + Math.floor(rng() * 3); k < n; k++) bale(out, rng, rr(rng, 1.8, 7.6), rr(rng, 3.6, 6.2), rng() * Math.PI);
      silo(out, rng, -7.6, 6.2, 1, 3.4, 0xb8bcb6, 110);
      return { pieces: out, footprint: { hw: 9, hd: 7 } };
    },
    // Corn: tall green stalks in rows, tassels on top, and a scarecrow in the middle.
    farmcorn(rng) {
      const out = [];
      soil(out, 16, 14, pick(rng, F.soil));
      for (let r = 0; r < 9; r++) for (let s = 0; s < 5; s++) {
        if (r === 4 && s === 2) continue;                                   // (room for the scarecrow)
        const x = -6.4 + s * 3.2 + (rng() - 0.5) * 0.3, z = -5.6 + r * 1.4, h = rr(rng, 1.9, 2.4);
        const st = add(out, { role: 'crop', detail: true, x, y: h / 2, z, sx: 2.7, sy: h, sz: 0.5, color: pick(rng, F.corn), hp: 8 });
        add(out, { role: 'crop', detail: true, x, y: h + 0.12, z, sx: 2.4, sy: 0.24, sz: 0.3, color: F.tassel, hp: 4, supports: [st] });
      }
      const pole = add(out, { role: 'post', detail: true, x: 0, y: 1.2, z: 0, sx: 0.14, sy: 2.4, sz: 0.14, color: F.wood, hp: 10 });
      add(out, { role: 'post', detail: true, x: 0, y: 1.8, z: 0, sx: 1.6, sy: 0.12, sz: 0.12, color: F.wood, hp: 8, supports: [pole] });
      add(out, { role: 'cloth', detail: true, x: 0, y: 1.5, z: 0, sx: 0.7, sy: 0.8, sz: 0.3, color: 0x6a4a8a, hp: 6, supports: [pole] });
      add(out, { kind: 'cone', role: 'hat', detail: true, x: 0, y: 2.6, z: 0, sx: 0.8, sy: 0.4, sz: 0.8, color: F.straw, hp: 4, supports: [pole] });
      return { pieces: out, footprint: { hw: 8, hd: 7 } };
    },
    // Vegetable plots: six beds of different crops (cabbages, pumpkins, carrots, lettuce, red cabbage, beans on
    // poles), paths between them, a tool shed and a water tank.
    farmveg(rng) {
      const out = [], beds = ['cabbage', 'pumpkin', 'carrot', 'lettuce', 'red', 'bean'].sort(() => rng() - 0.5);
      soil(out, 16, 13, F.track);
      for (let b = 0; b < 6; b++) {
        const cx = -4.6 + (b % 3) * 4.4, cz = -3.6 + Math.floor(b / 3) * 4.2, kind = beds[b];
        soil(out, 3.8, 3.4, F.soilDark, cx, cz);
        if (kind === 'carrot' || kind === 'lettuce') for (let r = 0; r < 4; r++)
          add(out, { role: 'crop', detail: true, x: cx, y: 0.2, z: cz - 1.2 + r * 0.8, sx: 3.4, sy: kind === 'lettuce' ? 0.35 : 0.3, sz: kind === 'lettuce' ? 0.5 : 0.3, color: kind === 'lettuce' ? F.lettuce : F.carrot, hp: 5 });
        else if (kind === 'bean') for (let r = 0; r < 3; r++) for (let s = 0; s < 4; s++) {
          const x = cx - 1.3 + s * 0.87, z = cz - 1.1 + r * 1.1;
          const p = add(out, { role: 'post', detail: true, x, y: 0.8, z, sx: 0.06, sy: 1.6, sz: 0.06, color: F.wood, hp: 4 });
          add(out, { kind: 'cone', role: 'crop', detail: true, x, y: 0.75, z, sx: 0.5, sy: 1.4, sz: 0.5, color: F.bean, hp: 5, supports: [p] });
        }
        else {
          const n = kind === 'pumpkin' ? 2 : 3, sz = kind === 'pumpkin' ? 0.75 : 0.55, col = kind === 'pumpkin' ? F.pumpkin : kind === 'red' ? F.redCabbage : F.cabbage;
          for (let r = 0; r < 3; r++) for (let s = 0; s < n + 1; s++) {
            const x = cx - 1.3 + s * 2.6 / n + (rng() - 0.5) * 0.3, z = cz - 1.1 + r * 1.1;
            if (kind === 'pumpkin') add(out, { role: 'crop', detail: true, x: x + 0.3, y: 0.08, z: z + 0.2, sx: 0.9, sy: 0.12, sz: 0.5, yaw: rng() * 3, color: F.leaf[1], hp: 3 });
            add(out, { kind: 'sphere', role: 'crop', detail: true, x, y: sz * 0.4, z, sx: sz, sy: sz * 0.8, sz, color: col, hp: 5 });
          }
        }
      }
      shed(out, rng, { x: 5.6, z: 4.6, w: 3, d: 2.4, h: 2.2, color: F.wood, hp: 90 });
      silo(out, rng, -6.4, 4.8, 0.8, 1.8, 0x5a7a8a, 80);
      return { pieces: out, footprint: { hw: 8, hd: 6.5 } };
    },
    // An orchard: fruit trees in rows (apples, oranges or pears), crates of fruit by the gate.
    farmorchard(rng) {
      const out = [], fruit = pick(rng, F.fruit);
      soil(out, 18, 16, F.grassy);
      for (let r = 0; r < 4; r++) for (let s = 0; s < 5; s++) fruitTree(out, rng, -7 + s * 3.5 + (r % 2) * 0.6, -5.4 + r * 3.6, rng() < 0.85 ? fruit : null);
      for (const [x, z] of [[-1.2, -7.4], [0, -7.5], [1.2, -7.3]]) {
        const b = add(out, { role: 'crate', x, y: 0.3, z, sx: 1, sy: 0.6, sz: 0.8, color: F.wood, hp: 30, structural: true });
        add(out, { role: 'fruit', detail: true, x, y: 0.65, z, sx: 0.85, sy: 0.12, sz: 0.65, color: fruit, hp: 5, supports: [b] });
      }
      return { pieces: out, footprint: { hw: 9, hd: 8 } };
    },
    // A vineyard: long trellis rows, leafy bands on wires, bunches of grapes, and a small press house.
    farmvine(rng) {
      const out = [], grape = pick(rng, F.grape);
      soil(out, 17, 14, pick(rng, F.soil));
      for (let r = 0; r < 7; r++) {
        const z = -6 + r * 1.75, posts = [];
        for (const x of [-7, -2.4, 2.2]) posts.push(add(out, { role: 'post', detail: true, x, y: 0.75, z, sx: 0.12, sy: 1.5, sz: 0.12, color: F.post, hp: 10 }));
        add(out, { role: 'wire', detail: true, x: -2.4, y: 1.4, z, sx: 9.2, sy: 0.03, sz: 0.03, color: C.fence, hp: 6, supports: posts, need: 0.4 });
        // Leafy clumps along the wire (gaps between them), bunches of grapes hanging under.
        for (let k = 0; k < 7; k++) {
          const x = -6.5 + k * 1.37 + (rng() - 0.5) * 0.3, h = rr(rng, 0.55, 0.8);
          const leaf = add(out, { kind: 'sphere', role: 'crop', detail: true, x, y: 1.25 - h * 0.2, z, sx: rr(rng, 1.0, 1.3), sy: h, sz: 0.6, color: pick(rng, F.leaf), hp: 6, supports: posts, need: 0.4 });
          if (rng() < 0.7) add(out, { kind: 'sphere', role: 'fruit', detail: true, x: x + (rng() - 0.5) * 0.4, y: 0.72, z: z + (rng() < 0.5 ? -0.24 : 0.24), sx: 0.26, sy: 0.4, sz: 0.26, color: grape, hp: 3, supports: [leaf] });
        }
      }
      shed(out, rng, { x: 6, z: 0, w: 3.6, d: 5, h: 2.8, color: 0xc9b89a, roof: 0x9a5a3a, hp: 120 });
      for (const z of [-4, -2.8]) add(out, { kind: 'hcyl', role: 'barrel', x: 6, y: 0.45, z, sx: 1.1, sy: 0.9, sz: 0.9, color: F.wood, hp: 25, structural: true });
      return { pieces: out, footprint: { hw: 8.5, hd: 7 } };
    },
    // Greenhouses: three glass tunnels with crops inside, a water tank at the end.
    farmgreen(rng) {
      const out = [];
      soil(out, 16, 15, F.track);
      for (let t = 0; t < 3; t++) {
        const x = -5 + t * 5;
        const tun = add(out, { kind: 'hcyl', role: 'roof', x, y: 0, z: 0, sx: 12, sy: 4.2, sz: 3.8, yaw: Math.PI / 2, color: C.glass, hp: 60, structural: true });
        for (const dx of [-0.8, 0.8]) add(out, { role: 'crop', detail: true, x: x + dx, y: 0.25, z: 0, sx: 0.7, sy: 0.5, sz: 11, color: pick(rng, F.leaf), hp: 5 });
        add(out, { role: 'door', detail: true, x, y: 0.9, z: -6.05, sx: 1.2, sy: 1.8, sz: 0.08, color: C.panel[1], hp: 20, supports: [tun] });
      }
      silo(out, rng, 6.6, 6.6, 0.8, 2.2, 0x5a7a8a, 80);
      return { pieces: out, footprint: { hw: 8, hd: 7.5 } };
    },
    // A barn and its yard: a big barn with a lean-to, a stack of square bales, round bales, a tractor and a trough.
    farmbarn(rng) {
      const out = [], col = pick(rng, F.barn);
      soil(out, 17, 15, F.track);
      shed(out, rng, { x: -2.5, z: 1.5, w: 8, d: 7, h: 4.6, color: col, hp: 260 });
      add(out, { role: 'door', detail: true, x: -2.5, y: 3.6, z: -2.06, sx: 1.2, sy: 1, sz: 0.08, color: C.door, hp: 20 });
      shed(out, rng, { x: 3.3, z: 2.5, w: 3.4, d: 5, h: 2.6, color: col, hp: 120 });
      // Square bales stacked two or three high, round bales by them.
      for (let s = 0; s < 4; s++) {
        let below = -1;
        for (let k = 0, n = 1 + Math.floor(rng() * 3); k < n; k++) below = sbale(out, rng, 5.4 + (s % 2) * 1.5, -4.6 + Math.floor(s / 2) * 0.9, 0.35 + k * 0.7, below);
      }
      for (let k = 0; k < 3; k++) bale(out, rng, -7 + k * 1.4, -5.6, Math.PI / 2);
      tractor(out, rng, 1.4, -4.4, rng() * 0.6 - 0.3);
      add(out, { role: 'trough', x: -6.6, y: 0.35, z: 5.4, sx: 2.4, sy: 0.7, sz: 0.8, color: F.trough, hp: 40, structural: true });
      add(out, { role: 'water', detail: true, x: -6.6, y: 0.66, z: 5.4, sx: 2.2, sy: 0.04, sz: 0.6, color: F.water, hp: 5 });
      return { pieces: out, footprint: { hw: 8.5, hd: 7.5 } };
    },
    // Grain silos: three tall silos, a conveyor up to the tallest, a hopper house and a truck bay.
    farmsilos(rng) {
      const out = [];
      soil(out, 15, 13, C.concrete);
      const col = pick(rng, C.tank), hs = [8 + rng() * 2, 6.5 + rng() * 2, 5.5 + rng() * 1.5];
      const tall = silo(out, rng, -4, 2.4, 1.7, hs[0], col, 220);
      silo(out, rng, -0.4, 2.4, 1.7, hs[1], col, 220);
      silo(out, rng, 3.2, 2.4, 1.5, hs[2], col, 200);
      const hop = shed(out, rng, { x: 3.8, z: -3.6, w: 4, d: 3, h: 2.8, color: C.panel[1], roof: C.roof[1], hp: 140 });
      const L = Math.hypot(7.8, hs[0] - 2.6), ang = Math.atan2(hs[0] - 2.6, 7.8);
      add(out, { role: 'conveyor', detail: true, x: -0.1, y: (hs[0] + 2.6) / 2, z: -0.9, sx: L, sy: 0.45, sz: 0.7, rz: ang, color: C.steel, hp: 40, supports: [hop, tall], need: 0.5 });
      add(out, { role: 'mark', detail: true, x: -3, y: 0.1, z: -4.4, sx: 4.4, sy: 0.04, sz: 0.3, color: C.hazard, hp: 50 });
      return { pieces: out, footprint: { hw: 7.5, hd: 6.5 } };
    },
    // A hydroponic farm: two long growing houses (low walls, glass roofs, glowing racks inside), nutrient tanks and
    // a bank of solar panels.
    farmhydro(rng) {
      const out = [];
      soil(out, 17, 15, C.concrete);
      for (const z of [-3.6, 1.4]) {
        const wall = add(out, { role: 'wall', x: -2, y: 0.5, z, sx: 11, sy: 1, sz: 3.6, color: C.panel[0], hp: 150, structural: true });
        add(out, { kind: 'frustum', role: 'roof', flat: true, x: -2, y: 1.6, z, sx: 11, sy: 1.2, sz: 3.6, color: C.glass, hp: 60, supports: [wall] });
        for (let k = 0; k < 4; k++) add(out, { role: 'crop', detail: true, x: -6.4 + k * 2.9, y: 1.2, z, sx: 2.4, sy: 0.25, sz: 2.8, color: F.glow, hp: 5, supports: [wall] });
      }
      for (let k = 0; k < 3; k++) {
        const t = add(out, { kind: 'cyl', role: 'tank', x: 5.6, y: 1.3, z: -5 + k * 2.4, sx: 1.8, sy: 2.6, sz: 1.8, color: 0x3fb6a4, hp: 90, structural: true });
        add(out, { kind: 'cyl', role: 'band', detail: true, x: 5.6, y: 1.9, z: -5 + k * 2.4, sx: 1.86, sy: 0.18, sz: 1.86, color: C.trim, hp: 15, supports: [t] });
      }
      for (let s = 0; s < 4; s++) {
        const x = -6.4 + s * 3, p = add(out, { role: 'post', detail: true, x, y: 0.5, z: 5.6, sx: 0.15, sy: 1, sz: 0.15, color: C.steel, hp: 15 });
        add(out, { role: 'panel', detail: true, x, y: 1.1, z: 5.6, sx: 2.6, sy: 0.08, sz: 1.6, rx: -0.5, color: F.solar, hp: 20, supports: [p] });
      }
      return { pieces: out, footprint: { hw: 8.5, hd: 7.5 } };
    },
    // A paddock: a fenced field with an open field shelter, a trough, feed bins, hay, and a windpump.
    farmpaddock(rng) {
      const out = [];
      soil(out, 18, 16, F.grassy);
      const W = 8.6, D = 7.6;
      fence(out, -W, -D, W, -D); fence(out, W, -D, W, D); fence(out, W, D, -W, D); fence(out, -W, D, -W, 1.5); fence(out, -W, -1.5, -W, -D);
      // The open shelter: four posts and a sloping roof.
      const posts = [[-1.8, -1.2], [1.8, -1.2], [1.8, 1.2], [-1.8, 1.2]].map(([x, z]) => add(out, { role: 'leg', x: x + 4, y: 1.2, z: z + 4.4, sx: 0.25, sy: 2.4, sz: 0.25, color: F.wood, hp: 40, structural: true }));
      add(out, { kind: 'wedge', role: 'roof', flat: true, x: 4, y: 2.6, z: 4.4, sx: 4.4, sy: 0.6, sz: 3.2, yaw: Math.PI / 2, color: C.roof[2], hp: 60, supports: posts, need: 0.5 });
      add(out, { role: 'trough', x: -2, y: 0.3, z: 0.5, sx: 2.6, sy: 0.6, sz: 0.8, color: F.trough, hp: 40, structural: true });
      add(out, { role: 'water', detail: true, x: -2, y: 0.56, z: 0.5, sx: 2.4, sy: 0.04, sz: 0.6, color: F.water, hp: 5 });
      for (const z of [3.6, 5.2]) bale(out, rng, 4 + (rng() - 0.5), z, 0);
      silo(out, rng, -6.4, 5.4, 0.7, 2.4, 0x9a9f9a, 70);
      // The windpump: four splayed legs, a rotor and a tail vane.
      const wx = -5, wz = -4.4, legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => add(out, { role: 'leg', detail: true, x: wx + a * 0.55, y: 2.6, z: wz + b * 0.55, sx: 0.14, sy: 5.2, sz: 0.14,
        rx: b * 0.1, rz: -a * 0.1, color: C.steel, hp: 30 }));
      const hub = add(out, { kind: 'cyl', role: 'rotor', detail: true, x: wx, y: 5.6, z: wz - 0.3, sx: 1.9, sy: 0.08, sz: 1.9, rx: Math.PI / 2, color: 0xc9cdd0, hp: 15, supports: legs, need: 0.5 });
      add(out, { role: 'vane', detail: true, x: wx, y: 5.6, z: wz + 1.1, sx: 0.06, sy: 0.9, sz: 1.6, color: 0xc9cdd0, hp: 10, supports: [hub] });
      // A few cows grazing (black and white, or brown).
      const clear = (x, z) => !(x > -4.4 && x < 0.4 && z > -0.8 && z < 1.8) && !(x > 1 && z > 2) && !(x < -3 && z < -2.4) && !(x < -5 && z > 3.6);
      for (let k = 0, n = 2 + Math.floor(rng() * 3), tries = 0; k < n && tries < 40; tries++) {
        const x = rr(rng, -6.8, 6.8), z = rr(rng, -6.2, 5.8);
        if (clear(x, z)) { cow(out, rng, x, z, rng() * Math.PI * 2); k++; }
      }
      return { pieces: out, footprint: { hw: 9, hd: 8 } };
    },
  };
}
