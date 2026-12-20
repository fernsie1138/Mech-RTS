// The Industrial set (v138; no three.js): low industrial houses, multi-storey works blocks, a tank farm, a fusion
// core and a fabrication hall, in the same pieces as every building (world/buildings.js), with a sci-fi touch:
// glowing energy conduits, power cells and lamps (role 'glow': lit, buildingview.js paint class 6).
// Links: catwalks, conduits and pipe gantries that join two buildings. A link's def carries its length (`len`),
// its deck's height (`y`, absolute, like a spacecraft's) and the height of each support down to the ground (`legs`,
// worked out where it is placed: planLink in buildings.js), so it stands on its own legs between the two.
// Every blueprint also gives `link`: the height over its base where a link meets it (a roof edge or an upper
// floor), and `body`: the half sizes of its main walls (links meet those, not the yard round them).
//   houses: ihouse1-5   blocks (2-4 storeys, Infantry go up and down them): iblock2-4   others: itanks, ireactor, ihall
//   links: icatwalk, iconduit, igantry
export const IND_HOUSES = ['ihouse1', 'ihouse2', 'ihouse3', 'ihouse4', 'ihouse5'];
export const IND_BLOCKS = ['iblock2', 'iblock3', 'iblock4'];
export const IND_WORKS = ['itanks', 'ireactor', 'ihall'];
export const INDUSTRIAL = [...IND_HOUSES, ...IND_BLOCKS, ...IND_WORKS];
export const LINKS = ['icatwalk', 'iconduit', 'igantry'];
export const isLink = t => LINKS.includes(t);
export const INDUSTRIAL_NAMES = {
  ihouse1: 'Workshop', ihouse2: 'Twin-bay garage', ihouse3: 'Container hab', ihouse4: 'Pump house', ihouse5: 'Barrel hut',
  iblock2: 'Works block, 2 storeys', iblock3: 'Process plant, 3 storeys', iblock4: 'Refinery tower, 4 storeys',
  itanks: 'Tank farm', ireactor: 'Fusion core', ihall: 'Fabrication hall',
  icatwalk: 'Catwalk', iconduit: 'Conduit', igantry: 'Pipe gantry',
};
// Links: deck width, and the largest gap between supports.
export const LINK = { width: { icatwalk: 1.5, iconduit: 1.3, igantry: 2.6 }, span: { icatwalk: 8, iconduit: 9, igantry: 11 }, min: 3, max: 60, legH: 4 };
// Where along a link (length len) its supports stand: local x of each.
export function linkLegs(type, len) {
  const n = Math.max(1, Math.ceil((len - 1.2) / LINK.span[type])), out = [];
  for (let k = 0; k <= n; k++) out.push(-len / 2 + 0.6 + (len - 1.2) * k / n);
  return out;
}

// piece(o), C (palette), pick(rng, list), wallRing (walls round a box), strut (a buttress on a wall tile).
export function industrialBlueprints({ piece, C, pick, wallRing, strut }) {
  const add = (out, o) => out.push(piece(o)) - 1;
  const GLOW = [0x52d4e6, 0x6fe0c8], AMBER = 0xf0a040, DARK = 0x353b40, RAIL = 0xb8963c, CLAD = [0x7d827c, 0x767d79, 0x838680, 0x6f7672];
  const glow = (out, o) => add(out, { role: 'glow', detail: true, hp: 15, ...o, color: o.color ?? GLOW[0] });

  // Floor slab and upright walls in rows round a w x d box (ch: chamfer). Returns the ring.
  function shell(out, { w, d, rows, colW = 2.5, ch = 0, floor = C.concrete }) {
    add(out, { role: 'floor', flat: true, x: 0, y: 0.15, z: 0, sx: w + 0.4, sy: 0.3, sz: d + 0.4, color: floor, hp: 300 });
    return wallRing(out, { w, d, ch, colW, y0: 0.3, rows });
  }
  // A flat roof with a low parapet; returns the roof's index.
  function flatRoof(out, rng, { w, d, y, sup, parapet = true }) {
    const roof = add(out, { role: 'roof', flat: true, x: 0, y: y + 0.18, z: 0, sx: w + 0.4, sy: 0.36, sz: d + 0.4, color: pick(rng, C.roof), hp: 100, supports: sup, need: 0.5 });
    if (parapet) for (const [x, z, sx, sz] of [[0, -d / 2, w + 0.4, 0.22], [0, d / 2, w + 0.4, 0.22], [-w / 2, 0, 0.22, d + 0.4], [w / 2, 0, 0.22, d + 0.4]]) {
      add(out, { role: 'roof', detail: true, x, y: y + 0.55, z, sx, sy: 0.4, sz, color: C.trim, hp: 30, supports: [roof] });
    }
    return roof;
  }
  // A pipe from (x0, z0) to (x1, z1) at height y (level), dia across; returns its index.
  function pipe(out, x0, z0, x1, z1, y, dia, color, supports = [], o = {}) {
    const L = Math.hypot(x1 - x0, z1 - z0);
    return add(out, { kind: 'hcyl', role: 'pipe', detail: true, x: (x0 + x1) / 2, y, z: (z0 + z1) / 2, sx: L, sy: dia, sz: dia,
      yaw: Math.atan2(-(z1 - z0), x1 - x0), color, hp: 30, supports, need: 0.5, ...o });
  }
  // A riser: a vertical pipe from y0 to y1.
  const riser = (out, x, z, y0, y1, dia, color, supports = [], o = {}) =>
    add(out, { kind: 'cyl', role: 'pipe', detail: true, x, y: (y0 + y1) / 2, z, sx: dia, sy: y1 - y0, sz: dia, color, hp: 25, supports, ...o });
  // An energy conduit: a dark sleeve with a glowing core showing through slots, from y0 up to y1.
  function conduitUp(out, x, z, y0, y1, supports = []) {
    const s = riser(out, x, z, y0, y1, 0.34, DARK, supports);
    for (let y = y0 + 0.5; y < y1 - 0.3; y += 0.9) glow(out, { kind: 'cyl', x, y, z, sx: 0.4, sy: 0.18, sz: 0.4, supports: [s] });
    return s;
  }
  // A vertical storage tank on a plinth: shell, domed top, bands; returns the shell's index.
  function vtank(out, rng, { x, z, r, h, y0 = 0, explosive = false, hp = 160, sup = [] }) {
    const col = pick(rng, C.tank);
    const t = add(out, { kind: 'cyl', role: 'tank', x, y: y0 + h / 2, z, sx: 2 * r, sy: h, sz: 2 * r, color: col, hp, structural: true, explosive, supports: sup });
    add(out, { kind: 'dome', role: 'roof', flat: true, x, y: y0 + h + r * 0.2, z, sx: 2 * r, sy: r * 0.4, sz: 2 * r, color: col, hp: 40, supports: [t] });
    for (const f of [0.3, 0.7]) add(out, { kind: 'cyl', role: 'band', detail: true, x, y: y0 + h * f, z, sx: 2 * r + 0.08, sy: 0.16, sz: 2 * r + 0.08, color: C.trim, hp: 20, supports: [t] });
    return t;
  }
  // Railing along a straight edge (two bars and posts), at deck height y, from (x0, z0) to (x1, z1).
  function railing(out, x0, z0, x1, z1, y, supports, color = RAIL) {
    const L = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0);
    for (const hy of [0.55, 1.05]) add(out, { role: 'rail', detail: true, x: (x0 + x1) / 2, y: y + hy, z: (z0 + z1) / 2, sx: L, sy: 0.06, sz: 0.06, yaw, color, hp: 10, supports, need: 0.5 });
    const n = Math.max(1, Math.round(L / 1.6));
    for (let k = 0; k <= n; k++) add(out, { role: 'rail', detail: true, x: x0 + (x1 - x0) * k / n, y: y + 0.55, z: z0 + (z1 - z0) * k / n, sx: 0.07, sy: 1.1, sz: 0.07, color, hp: 10, supports });
  }
  // A balcony catwalk along one or more sides of a box (w x d) at floor height y: grating on brackets, a railing.
  // sides: any of 'f' (front, -z), 'b', 'l' (+x), 'r' (-x). sup: the wall tiles it hangs on.
  function balcony(out, { w, d, y, sides, sup, depth = 1.1 }) {
    for (const sd of sides) {
      const alongX = sd === 'f' || sd === 'b', sg = sd === 'f' || sd === 'r' ? -1 : 1;
      const L = (alongX ? w : d) + 2 * depth, off = (alongX ? d : w) / 2 + depth / 2;
      const x = alongX ? 0 : sg * off, z = alongX ? sg * off : 0;
      const g = add(out, { role: 'platform', detail: true, x, y: y - 0.06, z, sx: alongX ? L : depth, sy: 0.12, sz: alongX ? depth : L, color: DARK, hp: 30, supports: sup, need: 0.3 });
      const e = (alongX ? d : w) / 2 + depth;
      if (alongX) railing(out, -L / 2, sg * e, L / 2, sg * e, y, [g]); else railing(out, sg * e, -L / 2, sg * e, L / 2, y, [g]);
      for (let k = 0; k < Math.max(2, Math.round(L / 3)); k++) {
        const t = -L / 2 + 0.5 + (L - 1) * k / (Math.max(2, Math.round(L / 3)) - 1);
        add(out, { kind: 'wedge', role: 'strut', detail: true, x: alongX ? t : sg * ((alongX ? d : w) / 2 + 0.3), y: y - 0.45, z: alongX ? sg * (d / 2 + 0.3) : t,
          sx: 0.14, sy: 0.7, sz: 0.6, yaw: alongX ? (sg < 0 ? 0 : Math.PI) : (sg < 0 ? -Math.PI / 2 : Math.PI / 2), color: C.trim, hp: 15, supports: [g] });
      }
    }
  }
  // A steel stair flight up the outside of a wall, from the ground at (x0, z0) to height h at (x1, z1).
  function stair(out, x0, z0, x1, z1, h, sup = []) {
    const run = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0), ang = Math.atan2(h, run);
    const s = add(out, { role: 'stair', detail: true, x: (x0 + x1) / 2, y: h / 2, z: (z0 + z1) / 2, sx: Math.hypot(run, h), sy: 0.12, sz: 1.0, yaw, rz: ang, color: DARK, hp: 25, supports: sup, need: 0 });
    const nx = Math.sin(yaw) * 0.5, nz = Math.cos(yaw) * 0.5;          // across the flight
    for (const sg of [-1, 1]) add(out, { role: 'rail', detail: true, x: (x0 + x1) / 2 + sg * nx, y: h / 2 + 0.8, z: (z0 + z1) / 2 + sg * nz, sx: Math.hypot(run, h), sy: 0.06, sz: 0.06, yaw, rz: ang, color: RAIL, hp: 10, supports: [s] });
    return s;
  }
  // Storeys: tag every piece with the storey its middle is in (as the multi-storey houses).
  function tagStoreys(out, storeys) {
    const n = storeys.length;
    for (const p of out) { let k = 0; while (k < n - 1 && p.y >= storeys[k + 1].y0) k++; p.storey = k; }
  }
  // A multi-storey works block: n storeys of upright walls (a concrete course, cladding, a window band), floor slabs
  // between them. Returns { ring, storeys, top (roof y), floors }.
  function block(out, rng, { w, d, n, colW = 2.5, clad }) {
    const rows = [{ kind: 'box', h: 1.0, t: 0.6, color: C.concrete, hp: 110 }, { kind: 'box', h: 2.0, t: 0.4, color: [clad, clad, C.glass, clad], hp: 80 }];
    for (let k = 1; k < n; k++) rows.push({ kind: 'box', h: 1.5, t: 0.35, color: [clad, C.trim, clad], hp: 70 }, { kind: 'box', h: 1.2, t: 0.3, color: [C.glass, clad, C.glass], hp: 55 });
    const ring = shell(out, { w, d, rows, colW });
    const storeys = [];
    let y = 0.3;
    for (let k = 0; k < n; k++) { const h = rows[2 * k].h + rows[2 * k + 1].h; storeys.push({ y0: y, h }); y += h; }
    const floors = [];
    for (let k = 1; k < n; k++) floors.push(add(out, { role: 'floor', flat: true, x: 0, y: storeys[k].y0 - 0.1, z: 0, sx: w - 0.8, sy: 0.2, sz: d - 0.8, color: C.floor, hp: 120, supports: ring.tiles[2 * k - 1].flat(), need: 0.3 }));
    // A glowing strip under the eaves of each upper floor.
    return { ring, storeys, top: ring.y, floors };
  }
  // A roller-shutter door over wall tiles (lower and upper rows), with ribs and a hazard header.
  function shutter(out, lower, upper, z, hy = 2.6) {
    for (const t of [...lower, ...upper]) out[t].color = C.door;
    const xs = lower.map(t => out[t].x), x0 = Math.min(...xs) - out[lower[0]].sx / 2, x1 = Math.max(...xs) + out[lower[0]].sx / 2, x = (x0 + x1) / 2, W = x1 - x0 - 0.3;
    for (let k = 0; k < 6; k++) add(out, { role: 'light', detail: true, x, y: 0.55 + k * 0.33, z: z - 0.04, sx: W - 0.2, sy: 0.05, sz: 0.08, color: C.trim, hp: 15, supports: lower });
    add(out, { role: 'mark', detail: true, x, y: hy, z: z - 0.06, sx: W, sy: 0.22, sz: 0.12, color: C.hazard, hp: 25, supports: upper });
  }

  return {
    // ---------- low industrial houses ----------
    // A workshop: a concrete course under corrugated cladding, a sawtooth skylight run on a flat roof, a roller-shutter
    // bay, an extractor stack, a duct, a lean-to store, a small tank, and a power cell by the door.
    ihouse1(rng) {
      const w = 10, d = 7, out = [], clad = pick(rng, CLAD), accent = pick(rng, C.accent);
      const ring = shell(out, { w, d, rows: [{ kind: 'box', h: 0.8, t: 0.6, color: C.concrete, hp: 90 }, { kind: 'box', h: 1.7, t: 0.35, color: [clad, clad, C.panel[1]], hp: 60 }] });
      const f0 = ring.tiles[0][0], f1 = ring.tiles[1][0];
      shutter(out, [f0[0], f0[1]], [f1[0], f1[1]], -d / 2);
      out[f0[3]].color = C.door; out[f1[2]].color = C.glass;
      glow(out, { x: out[f0[3]].x, y: 2.35, z: -d / 2 - 0.07, sx: 1.0, sy: 0.1, sz: 0.12, supports: [f1[3]] });
      const roof = flatRoof(out, rng, { w, d, y: ring.y, sup: ring.top, parapet: false }), ry = ring.y + 0.36;
      for (let k = 0; k < 3; k++) {
        const z = -1.9 + k * 1.9;
        const t = add(out, { kind: 'wedge', role: 'roof', flat: true, x: -1, y: ry + 0.4, z, sx: 6.4, sy: 0.8, sz: 1.7, yaw: Math.PI, color: C.trim, hp: 50, supports: [roof] });
        add(out, { role: 'window', detail: true, x: -1, y: ry + 0.38, z: z + 0.84, sx: 6.0, sy: 0.6, sz: 0.06, color: C.glass, hp: 15, supports: [t] });
      }
      add(out, { kind: 'cyl', role: 'vent', detail: true, x: 3.6, y: ry + 1.3, z: 2.2, sx: 0.6, sy: 2.6, sz: 0.6, color: C.steel, hp: 30, supports: [roof] });
      add(out, { kind: 'cyl', role: 'band', detail: true, x: 3.6, y: ry + 2.3, z: 2.2, sx: 0.68, sy: 0.18, sz: 0.68, color: accent, hp: 20, supports: [roof] });
      add(out, { role: 'vent', detail: true, x: 3.3, y: ry + 0.3, z: -1.6, sx: 1.4, sy: 0.6, sz: 1.2, color: C.panel[2], hp: 30, supports: [roof] });
      add(out, { kind: 'cyl', role: 'vent', detail: true, x: 3.3, y: ry + 0.64, z: -1.6, sx: 0.9, sy: 0.1, sz: 0.9, color: C.steel, hp: 20, supports: [roof] });
      const side = ring.tiles[1][1];
      pipe(out, w / 2 + 0.35, -d / 2 + 0.4, w / 2 + 0.35, d / 2 - 0.4, 2.2, 0.4, accent, side);
      riser(out, w / 2 + 0.35, d / 2 - 0.6, 0.3, 2.2, 0.4, accent, side);
      const lean = add(out, { role: 'wall', x: -w / 2 - 1.3, y: 1.15, z: 0.6, sx: 2.4, sy: 1.7, sz: 4.0, color: C.panel[3], hp: 50, structural: true });
      add(out, { kind: 'wedge', role: 'roof', flat: true, x: -w / 2 - 1.3, y: 2.2, z: 0.6, sx: 4.4, sy: 0.4, sz: 2.6, yaw: Math.PI / 2, color: pick(rng, C.roof), hp: 40, supports: [lean] });
      const sad = [-1, 1].map(x => add(out, { role: 'leg', x: -2 + x, y: 0.55, z: d / 2 + 1.3, sx: 0.3, sy: 0.5, sz: 1.2, color: C.concrete, hp: 40 }));
      add(out, { kind: 'hcyl', role: 'tank', x: -2, y: 1.35, z: d / 2 + 1.3, sx: 3.2, sy: 1.3, sz: 1.3, color: pick(rng, C.tank), hp: 60, supports: sad, need: 0.5 });
      // Power cell: a cabinet with a glowing slot, a conduit up into the wall.
      const cell = add(out, { role: 'vent', detail: true, x: 1.7, y: 0.9, z: -d / 2 - 0.31, sx: 0.9, sy: 1.2, sz: 0.6, color: DARK, hp: 30, supports: [f0[2]] });
      glow(out, { x: 1.7, y: 1.1, z: -d / 2 - 0.62, sx: 0.5, sy: 0.6, sz: 0.04, supports: [cell] });
      return { pieces: out, footprint: { hw: w / 2 + 2.6, hd: d / 2 + 2.1 }, body: { hw: w / 2, hd: d / 2 }, link: ring.y };
    },
    // A twin-bay garage: two roller doors and a man-door, a parapet roof with a condenser unit and an antenna array
    // with glowing tips, a charging pylon in front.
    ihouse2(rng) {
      const w = 11, d = 6.5, out = [], clad = pick(rng, CLAD), accent = pick(rng, C.accent);
      const ring = shell(out, { w, d, colW: 2.2, rows: [{ kind: 'box', h: 0.8, t: 0.6, color: C.concrete, hp: 90 }, { kind: 'box', h: 1.9, t: 0.35, color: [clad, C.panel[0], clad], hp: 60 }] });
      const f0 = ring.tiles[0][0], f1 = ring.tiles[1][0];
      shutter(out, [f0[0], f0[1]], [f1[0], f1[1]], -d / 2, 2.8);
      shutter(out, [f0[3], f0[4]], [f1[3], f1[4]], -d / 2, 2.8);
      out[f0[2]].color = C.door;
      glow(out, { x: out[f0[2]].x, y: 2.45, z: -d / 2 - 0.07, sx: 0.9, sy: 0.1, sz: 0.12, supports: [f1[2]] });
      const roof = flatRoof(out, rng, { w, d, y: ring.y, sup: ring.top }), ry = ring.y + 0.36;
      const cu = add(out, { role: 'vent', detail: true, x: -2.6, y: ry + 0.5, z: 0.6, sx: 3.2, sy: 1.0, sz: 2.0, color: C.panel[2], hp: 35, supports: [roof] });
      for (const x of [-3.4, -1.8]) add(out, { kind: 'cyl', role: 'vent', detail: true, x, y: ry + 1.04, z: 0.6, sx: 1.3, sy: 0.1, sz: 1.3, color: DARK, hp: 15, supports: [cu] });
      for (const [x, z, h] of [[3.2, 1.5, 2.6], [3.9, 1.9, 1.9], [3.5, 0.6, 1.5]]) {
        const m = add(out, { role: 'antenna', detail: true, x, y: ry + h / 2, z, sx: 0.1, sy: h, sz: 0.1, color: C.steel, hp: 12, supports: [roof] });
        glow(out, { kind: 'sphere', x, y: ry + h + 0.08, z, sx: 0.22, sy: 0.22, sz: 0.22, supports: [m] });
      }
      // Charging pylon by the right bay.
      const py = add(out, { kind: 'cyl', role: 'vent', detail: true, x: -w / 2 + 0.2, y: 1.1, z: -d / 2 - 1.4, sx: 0.5, sy: 2.0, sz: 0.5, color: DARK, hp: 30 });
      for (const y of [0.7, 1.2, 1.7]) glow(out, { kind: 'cyl', x: -w / 2 + 0.2, y, z: -d / 2 - 1.4, sx: 0.56, sy: 0.12, sz: 0.56, supports: [py] });
      pipe(out, -w / 2 - 0.3, -d / 2 + 0.6, -w / 2 - 0.3, d / 2 - 0.6, 2.3, 0.32, accent, ring.tiles[1][3]);
      return { pieces: out, footprint: { hw: w / 2 + 0.6, hd: d / 2 + 1.8 }, body: { hw: w / 2, hd: d / 2 }, link: ring.y };
    },
    // A container hab: three ribbed cargo modules in a U, solar panels on top, a dish, a lit airlock.
    ihouse3(rng) {
      const out = [], H = 2.7;
      add(out, { role: 'floor', flat: true, x: 0, y: 0.15, z: 0, sx: 11, sy: 0.3, sz: 8, color: C.concrete, hp: 300 });
      const mods = [[0, -2.6, 9.6, 2.6, 0], [-3.4, 1.2, 2.6, 5, 0], [3.4, 1.2, 2.6, 5, 0]].map(([x, z, sx, sz]) =>
        add(out, { role: 'wall', x, y: 0.3 + H / 2, z, sx, sy: H, sz, color: pick(rng, C.crate), hp: 110, structural: true }));
      // Ribs down the long faces.
      for (let k = 0; k < 11; k++) for (const sg of [-1, 1]) add(out, { role: 'rib', detail: true, x: -4.5 + k * 0.9, y: 0.3 + H / 2, z: -2.6 + sg * 1.33, sx: 0.08, sy: H - 0.2, sz: 0.06, color: C.trim, hp: 8, supports: [mods[0]] });
      // An airlock between the arms (front) with a glowing frame, and a door at the end of each arm.
      const lock = add(out, { role: 'wall', x: 0, y: 1.45, z: 0.2, sx: 4.2, sy: 2.3, sz: 2.2, color: C.panel[1], hp: 70, structural: true, supports: [mods[0]] });
      add(out, { role: 'wall', x: 0, y: 1.25, z: 1.32, sx: 1.2, sy: 1.9, sz: 0.06, color: C.door, hp: 30, detail: true, supports: [lock] });
      for (const x of [-0.7, 0.7]) glow(out, { x, y: 1.25, z: 1.34, sx: 0.1, sy: 1.9, sz: 0.06, supports: [lock] });
      glow(out, { x: 0, y: 2.25, z: 1.34, sx: 1.5, sy: 0.1, sz: 0.06, supports: [lock] });
      for (const x of [-3.4, 3.4]) add(out, { role: 'wall', x, y: 1.25, z: 3.72, sx: 1.0, sy: 1.8, sz: 0.06, color: C.door, hp: 30, detail: true, supports: [mods[x < 0 ? 1 : 2]] });
      for (let k = 0; k < 4; k++) add(out, { role: 'window', detail: true, x: -3.3 + k * 2.2, y: 0.3 + H + 0.35, z: -2.6, sx: 1.9, sy: 0.06, sz: 2.2, rx: 0.35, color: 0x2a3a4e, hp: 12, supports: [mods[0]] });
      const dish = add(out, { kind: 'dish', role: 'dish', detail: true, x: 3.4, y: 0.3 + H + 0.6, z: 2.4, sx: 1.4, sy: 0.7, sz: 1.4, rx: -0.5, color: C.steel, hp: 15, supports: [mods[2]] });
      glow(out, { kind: 'sphere', x: 3.4, y: 0.3 + H + 1.0, z: 2.2, sx: 0.14, sy: 0.14, sz: 0.14, supports: [dish] });
      return { pieces: out, footprint: { hw: 5.5, hd: 4 }, body: { hw: 4.8, hd: 3.7 }, link: 0.3 + H };
    },
    // A pump house: a concrete block under a flat roof, a water tower on legs beside it, pipes into the house, and
    // a glowing filter column.
    ihouse4(rng) {
      const w = 7, d = 6, out = [], accent = pick(rng, C.accent);
      const ring = shell(out, { w, d, colW: 2.3, rows: [{ kind: 'box', h: 2.6, t: 0.6, color: [C.concrete, C.concrete, C.door], hp: 120 }] });
      out[ring.tiles[0][0][1]].color = C.door;
      const roof = flatRoof(out, rng, { w, d, y: ring.y, sup: ring.top });
      add(out, { role: 'vent', detail: true, x: -1.5, y: ring.y + 0.75, z: 0.8, sx: 1.6, sy: 0.7, sz: 1.2, color: C.steel, hp: 25, supports: [roof] });
      // Water tower on four legs at the right.
      const tx = -w / 2 - 3.2, legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => add(out, { kind: 'cyl', role: 'leg', x: tx + a * 1.3, y: 2.2, z: b * 1.3, sx: 0.28, sy: 4.4, sz: 0.28, color: C.steel, hp: 60, structural: true }));
      for (let f = 0; f < 4; f++) {
        const [a, b] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][f], [c, e] = [[-1, -1], [1, -1], [1, 1], [-1, 1]][(f + 1) % 4];
        add(out, { role: 'brace', detail: true, x: tx + (a + c) * 0.65, y: 2.2, z: (b + e) * 0.65, sx: 3.4, sy: 0.1, sz: 0.1, yaw: f % 2 ? Math.PI / 2 : 0, rz: f % 2 ? 0.9 : -0.9, color: C.steel, hp: 15, supports: [legs[f], legs[(f + 1) % 4]] });
      }
      const tank = vtank(out, rng, { x: tx, z: 0, r: 1.7, h: 2.6, y0: 4.4, sup: legs });
      riser(out, tx + 0.6, 0.6, 0.3, 4.4, 0.32, accent, [tank]);
      pipe(out, tx + 0.6, 0.6, -w / 2, 0.6, 1.4, 0.32, accent, [tank]);
      // Filter column: a glass tube with a glowing core in a frame, by the front.
      const fc = add(out, { kind: 'cyl', role: 'vent', detail: true, x: 2.0, y: 0.5, z: -d / 2 - 1.0, sx: 1.0, sy: 0.4, sz: 1.0, color: DARK, hp: 30 });
      glow(out, { kind: 'cyl', x: 2.0, y: 1.6, z: -d / 2 - 1.0, sx: 0.4, sy: 1.8, sz: 0.4, supports: [fc] });
      add(out, { kind: 'cyl', role: 'window', detail: true, x: 2.0, y: 1.6, z: -d / 2 - 1.0, sx: 0.75, sy: 1.8, sz: 0.75, color: C.glass, hp: 15, supports: [fc] });
      add(out, { kind: 'cyl', role: 'vent', detail: true, x: 2.0, y: 2.6, z: -d / 2 - 1.0, sx: 0.9, sy: 0.2, sz: 0.9, color: DARK, hp: 15, supports: [fc] });
      return { pieces: out, footprint: { hw: w / 2 + 2.6, hd: d / 2 + 1.6 }, body: { hw: w / 2, hd: d / 2 }, link: ring.y };
    },
    // A barrel hut: low walls under a half-round ribbed roof, a lit door at the front end, a vent.
    ihouse5(rng) {
      const w = 11, d = 6, out = [], clad = pick(rng, CLAD);
      const ring = shell(out, { w, d, colW: 2.75, rows: [{ kind: 'box', h: 1.1, t: 0.5, color: C.concrete, hp: 100 }] });
      const roof = add(out, { kind: 'hcyl', role: 'roof', x: 0, y: ring.y, z: 0, sx: w, sy: d, sz: d, color: clad, hp: 110, structural: true, supports: ring.top, need: 0.5 });
      for (let k = 0; k < 6; k++) add(out, { kind: 'hcyl', role: 'band', detail: true, x: -w / 2 + 0.6 + k * (w - 1.2) / 5, y: ring.y, z: 0, sx: 0.18, sy: d + 0.12, sz: d + 0.12, color: C.trim, hp: 20, supports: [roof] });
      // The door at the -x end, a lit frame round it.
      const door = add(out, { role: 'wall', x: -w / 2 - 0.05, y: 1.5, z: 0, sx: 0.12, sy: 2.4, sz: 1.8, color: C.door, hp: 40, detail: true, supports: [roof] });
      for (const z of [-1.0, 1.0]) glow(out, { x: -w / 2 - 0.1, y: 1.5, z, sx: 0.08, sy: 2.4, sz: 0.1, supports: [door] });
      glow(out, { x: -w / 2 - 0.1, y: 2.75, z: 0, sx: 0.08, sy: 0.1, sz: 2.1, supports: [door] });
      add(out, { kind: 'cyl', role: 'vent', detail: true, x: 2.5, y: ring.y + d / 2 + 0.3, z: 0, sx: 0.7, sy: 0.8, sz: 0.7, color: C.steel, hp: 20, supports: [roof] });
      add(out, { role: 'window', detail: true, x: 0, y: ring.y + 1.3, z: -d / 2 + 0.75, sx: 3.0, sy: 0.7, sz: 0.06, rx: -0.75, color: C.glass, hp: 12, supports: [roof] });
      return { pieces: out, footprint: { hw: w / 2 + 0.3, hd: d / 2 + 0.2 }, body: { hw: w / 2, hd: d / 2 }, link: ring.y + 0.4 };
    },

    // ---------- multi-storey works blocks (Infantry go up and down them, as in the tall houses) ----------
    // Works block: two storeys, an outside stair up to a balcony along the front, pipes up the side, a roof tank.
    iblock2(rng) {
      const w = 10, d = 8, out = [], clad = pick(rng, CLAD), accent = pick(rng, C.accent);
      const { ring, storeys, top } = block(out, rng, { w, d, n: 2, clad });
      const f0 = ring.tiles[0][0], f1 = ring.tiles[1][0];
      shutter(out, [f0[1], f0[2]], [f1[1], f1[2]], -d / 2);
      const roof = flatRoof(out, rng, { w, d, y: top, sup: ring.top });
      balcony(out, { w, d, y: storeys[1].y0, sides: ['f'], sup: ring.tiles[2][0] });
      stair(out, -w / 2 - 1.1 + 0.5, -d / 2 + 3.6, -w / 2 - 1.1 + 0.5, -d / 2 - 0.4, storeys[1].y0, [ring.tiles[0][3][0]]);
      for (const z of [-1.2, -0.6]) riser(out, w / 2 + 0.3, z, 0.3, top + 0.6, 0.3, accent, ring.tiles[0][1]);
      conduitUp(out, w / 2 + 0.3, 1.6, 0.3, top, ring.tiles[0][1]);
      for (let k = 0; k < 2; k++) glow(out, { x: -2.5 + k * 5, y: storeys[1].y0 + 2.2, z: -d / 2 - 0.07, sx: 1.6, sy: 0.08, sz: 0.1, supports: ring.tiles[3][0] });
      const sad = [-1, 1].map(x => add(out, { role: 'leg', detail: true, x: -1.5 + x * 1.1, y: top + 0.6, z: 1.5, sx: 0.3, sy: 0.5, sz: 1.4, color: C.concrete, hp: 30, supports: [roof] }));
      add(out, { kind: 'hcyl', role: 'tank', detail: true, x: -1.5, y: top + 1.45, z: 1.5, sx: 3.6, sy: 1.4, sz: 1.4, color: pick(rng, C.tank), hp: 50, supports: sad, need: 0.5 });
      add(out, { role: 'vent', detail: true, x: 2.8, y: top + 0.7, z: -1.6, sx: 1.6, sy: 0.7, sz: 1.4, color: C.panel[2], hp: 25, supports: [roof] });
      tagStoreys(out, storeys);
      return { pieces: out, footprint: { hw: w / 2 + 1.6, hd: d / 2 + 1.6 }, body: { hw: w / 2, hd: d / 2 }, link: storeys[1].y0, storeys };
    },
    // Process plant: three storeys, two storage tanks on a pad at the side joined by a pipe rack, a balcony round two
    // sides of the top storey, an energy conduit up the corner, an extractor hood and stack.
    iblock3(rng) {
      const w = 10, d = 9, out = [], clad = pick(rng, CLAD), accent = pick(rng, C.accent);
      const { ring, storeys, top } = block(out, rng, { w, d, n: 3, colW: 2.5, clad });
      const f0 = ring.tiles[0][0], f1 = ring.tiles[1][0];
      shutter(out, [f0[0], f0[1]], [f1[0], f1[1]], -d / 2);
      out[f0[3]].color = C.door;
      const roof = flatRoof(out, rng, { w, d, y: top, sup: ring.top });
      balcony(out, { w, d, y: storeys[2].y0, sides: ['f', 'r'], sup: ring.tiles[4].flat() });
      stair(out, -w / 2 - 0.55, d / 2 - 0.5, -w / 2 - 0.55, -d / 2 + 2.5, storeys[1].y0, [ring.tiles[0][3][0]]);
      // Tanks on a pad at the left (+x), a pipe rack from them into the second storey.
      const pad = add(out, { role: 'floor', flat: true, x: w / 2 + 3.4, y: 0.2, z: 0, sx: 5.6, sy: 0.4, sz: d, color: C.concrete, hp: 200 });
      const tanks = [-2.2, 2.2].map(z => vtank(out, rng, { x: w / 2 + 3.4, z, r: 1.8, h: 6.2, y0: 0.4, explosive: true, sup: [pad] }));
      for (const [z, c, y] of [[-0.4, accent, storeys[1].y0 + 0.6], [0.4, C.steel, storeys[1].y0 + 0.6], [0, DARK, storeys[1].y0 + 1.1]]) pipe(out, w / 2, z, w / 2 + 3.4, z, y, 0.34, c, tanks);
      add(out, { role: 'pillar', detail: true, x: w / 2 + 1.4, y: (storeys[1].y0 + 0.4) / 2, z: 0, sx: 0.3, sy: storeys[1].y0 + 0.4, sz: 0.3, color: C.steel, hp: 30, supports: [pad] });
      conduitUp(out, w / 2 + 0.25, -d / 2 + 0.3, 0.3, top + 0.4, ring.tiles[0][0]);
      for (let k = 1; k < 3; k++) glow(out, { x: 0, y: storeys[k].y0 - 0.25, z: -d / 2 - 0.06, sx: w - 1, sy: 0.08, sz: 0.08, supports: ring.tiles[2 * k - 1][0] });
      const hood = add(out, { kind: 'taper', role: 'vent', detail: true, x: -2, y: top + 1.0, z: 1.5, sx: 3.2, sy: 1.2, sz: 2.4, color: C.panel[2], hp: 40, supports: [roof] });
      add(out, { kind: 'cyl', role: 'vent', detail: true, x: -2, y: top + 2.8, z: 1.5, sx: 0.8, sy: 2.6, sz: 0.8, color: C.steel, hp: 30, supports: [hood] });
      add(out, { kind: 'cyl', role: 'band', detail: true, x: -2, y: top + 3.9, z: 1.5, sx: 0.9, sy: 0.2, sz: 0.9, color: C.hazard, hp: 15, supports: [hood] });
      tagStoreys(out, storeys);
      return { pieces: out, footprint: { hw: w / 2 + 3.4, hd: d / 2 + 1.6 }, body: { hw: w / 2, hd: d / 2 }, link: storeys[1].y0, storeys };
    },
    // Refinery tower: four storeys, a distillation column with ring platforms beside it, a flare stack with a
    // glowing tip, balconies on the second and fourth storeys, conduits up two corners.
    iblock4(rng) {
      const w = 8, d = 8, out = [], clad = pick(rng, CLAD), accent = pick(rng, C.accent);
      const { ring, storeys, top } = block(out, rng, { w, d, n: 4, colW: 2.7, clad });
      out[ring.tiles[0][0][1]].color = C.door;
      const roof = flatRoof(out, rng, { w, d, y: top, sup: ring.top });
      balcony(out, { w, d, y: storeys[1].y0, sides: ['f'], sup: ring.tiles[2][0] });
      balcony(out, { w, d, y: storeys[3].y0, sides: ['f', 'l', 'b', 'r'], sup: ring.tiles[6].flat() });
      stair(out, -w / 2 - 0.55, d / 2 - 0.4, -w / 2 - 0.55, -d / 2 + 1.8, storeys[1].y0, [ring.tiles[0][3][0]]);
      // Distillation column on a base at the back left.
      const cx = w / 2 + 2.2, cz = 1.5;
      const base = add(out, { kind: 'cyl', role: 'floor', flat: true, x: cx, y: 0.3, z: cz, sx: 3.4, sy: 0.6, sz: 3.4, color: C.concrete, hp: 200 });
      const col = add(out, { kind: 'cyl', role: 'tank', x: cx, y: 0.6 + 8, z: cz, sx: 2.2, sy: 16, sz: 2.2, color: pick(rng, C.tank), hp: 220, structural: true, supports: [base] });
      add(out, { kind: 'dome', role: 'roof', flat: true, x: cx, y: 16.9, z: cz, sx: 2.2, sy: 0.6, sz: 2.2, color: C.trim, hp: 40, supports: [col] });
      for (const y of [4.5, 9, 13.5]) {
        add(out, { kind: 'cyl', role: 'platform', detail: true, x: cx, y, z: cz, sx: 3.6, sy: 0.12, sz: 3.6, color: DARK, hp: 25, supports: [col] });
        add(out, { kind: 'cyl', role: 'rail', detail: true, x: cx, y: y + 1.0, z: cz, sx: 3.6, sy: 0.06, sz: 3.6, color: RAIL, hp: 8, supports: [col] });
      }
      riser(out, cx - 1.25, cz - 0.4, 0.6, 15.5, 0.3, accent, [col]);
      pipe(out, w / 2, cz - 0.4, cx - 1.25, cz - 0.4, storeys[2].y0 + 0.5, 0.3, accent, [col]);
      // Flare stack at the back right with a glowing tip.
      const fx = -w / 2 - 1.2, fz = d / 2 - 0.8;
      const fs = add(out, { kind: 'cyl', role: 'vent', detail: true, x: fx, y: 7, z: fz, sx: 0.5, sy: 14, sz: 0.5, color: C.steel, hp: 40 });
      glow(out, { kind: 'cone', x: fx, y: 14.5, z: fz, sx: 0.6, sy: 1.0, sz: 0.6, color: AMBER, supports: [fs] });
      conduitUp(out, w / 2 + 0.25, -d / 2 + 0.25, 0.3, top + 0.3, ring.tiles[0][0]);
      conduitUp(out, -w / 2 - 0.25, -d / 2 + 0.25, 0.3, top + 0.3, ring.tiles[0][0]);
      add(out, { role: 'antenna', detail: true, x: -1.5, y: top + 1.8, z: 1.5, sx: 0.12, sy: 3.2, sz: 0.12, color: C.steel, hp: 12, supports: [roof] });
      add(out, { role: 'vent', detail: true, x: 1.4, y: top + 0.75, z: 0.8, sx: 2.2, sy: 0.8, sz: 2.0, color: C.panel[2], hp: 25, supports: [roof] });
      tagStoreys(out, storeys);
      return { pieces: out, footprint: { hw: w / 2 + 3.9, hd: d / 2 + 1.6 }, body: { hw: w / 2, hd: d / 2 }, link: storeys[2].y0, storeys };
    },

    // ---------- works ----------
    // Tank farm: four tanks in a bund, a manifold, a catwalk across their tops with a stair. The tanks explode.
    itanks(rng) {
      const out = [], accent = pick(rng, C.accent);
      add(out, { role: 'floor', flat: true, x: 0, y: 0.15, z: 0, sx: 15, sy: 0.3, sz: 12, color: C.concrete, hp: 300 });
      for (const [x, z, sx, sz] of [[0, -6, 15, 0.5], [0, 6, 15, 0.5], [-7.5, 0, 0.5, 12], [7.5, 0, 0.5, 12]]) add(out, { role: 'wall', x, y: 0.7, z, sx, sy: 0.8, sz, color: C.concrete, hp: 120, structural: true });
      const tanks = [[-3.6, -2.7], [3.6, -2.7], [-3.6, 2.7], [3.6, 2.7]].map(([x, z]) => vtank(out, rng, { x, z, r: 2.2, h: 5.2, y0: 0.3, explosive: true, hp: 180 }));
      const ty = 0.3 + 5.2 + 0.5;
      for (const z of [-2.7, 2.7]) {
        const g = add(out, { role: 'platform', detail: true, x: 0, y: ty, z, sx: 11.6, sy: 0.12, sz: 1.0, color: DARK, hp: 30, supports: tanks.filter((_, k) => (k < 2) === (z < 0)), need: 0.5 });
        railing(out, -5.8, z - 0.5, 5.8, z - 0.5, ty, [g]); railing(out, -5.8, z + 0.5, 5.8, z + 0.5, ty, [g]);
      }
      const span = add(out, { role: 'platform', detail: true, x: 0, y: ty, z: 0, sx: 1.0, sy: 0.12, sz: 4.4, color: DARK, hp: 30, supports: tanks, need: 0.25 });
      stair(out, 0, -6.9, 0, -3.2, ty, [span]);
      for (const z of [-0.4, 0.4]) pipe(out, -7.4, z, 7.4, z, 0.8, 0.4, z < 0 ? accent : C.steel, tanks);
      for (const x of [-3.6, 3.6]) riser(out, x, 0.4, 0.8, 0.3 + 4.6, 0.3, accent, tanks);
      for (const x of [-7.2, 7.2]) glow(out, { kind: 'cyl', x, y: 1.6, z: -6, sx: 0.2, sy: 0.25, sz: 0.2, color: AMBER });
      return { pieces: out, footprint: { hw: 7.5, hd: 7 }, body: { hw: 7.5, hd: 6 }, link: ty };
    },
    // Fusion core: a squat containment drum with glowing rings and a glowing cap, cooling fins, four conduits out to
    // transformer boxes. The core explodes.
    ireactor(rng) {
      const out = [];
      add(out, { role: 'floor', flat: true, x: 0, y: 0.2, z: 0, sx: 13, sy: 0.4, sz: 13, color: C.concrete, hp: 300 });
      const plinth = add(out, { kind: 'frustum', role: 'wall', x: 0, y: 1.0, z: 0, sx: 7.6, sy: 1.2, sz: 7.6, color: C.concrete, hp: 200, structural: true });
      const core = add(out, { kind: 'cyl', role: 'tank', x: 0, y: 3.8, z: 0, sx: 5.2, sy: 4.4, sz: 5.2, color: DARK, hp: 260, structural: true, explosive: true, supports: [plinth] });
      for (const y of [2.4, 3.8, 5.2]) glow(out, { kind: 'cyl', x: 0, y, z: 0, sx: 5.36, sy: 0.22, sz: 5.36, supports: [core] });
      const cap = add(out, { kind: 'dome', role: 'roof', flat: true, x: 0, y: 6.45, z: 0, sx: 5.2, sy: 1.3, sz: 5.2, color: C.steel, hp: 60, supports: [core] });
      glow(out, { kind: 'cyl', x: 0, y: 7.15, z: 0, sx: 1.4, sy: 0.3, sz: 1.4, supports: [cap] });
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4;
        add(out, { role: 'fin', detail: true, x: Math.cos(a) * 2.85, y: 3.8, z: Math.sin(a) * 2.85, sx: 0.12, sy: 3.6, sz: 0.9, yaw: -a, color: C.trim, hp: 20, supports: [core] });
      }
      for (let k = 0; k < 4; k++) {
        const a = Math.PI / 8 + k * Math.PI / 2, bx = Math.cos(a) * 5.2, bz = Math.sin(a) * 5.2;
        const box = add(out, { role: 'wall', x: bx, y: 1.2, z: bz, sx: 1.6, sy: 2.0, sz: 1.4, yaw: -a, color: C.panel[k % 4], hp: 80, structural: true });
        glow(out, { x: bx + Math.cos(a) * 0.72, y: 1.5, z: bz + Math.sin(a) * 0.72, sx: 0.1, sy: 0.5, sz: 0.9, yaw: -a, supports: [box] });
        const c = pipe(out, Math.cos(a) * 2.7, Math.sin(a) * 2.7, bx, bz, 1.9, 0.42, DARK, [core, box]);
        glow(out, { kind: 'hcyl', x: Math.cos(a) * 3.6, y: 1.9, z: Math.sin(a) * 3.6, sx: 0.4, sy: 0.5, sz: 0.5, yaw: -a, supports: [c] });
      }
      return { pieces: out, footprint: { hw: 6.5, hd: 6.5 }, body: { hw: 3.8, hd: 3.8 }, link: 4.6 };
    },
    // Fabrication hall: a tall hall with a glazed sawtooth roof, two loading doors, an overhead gantry crane over the
    // yard at the front on two lattice legs, power conduits up the walls.
    ihall(rng) {
      const w = 18, d = 12, out = [], clad = pick(rng, CLAD), accent = pick(rng, C.accent);
      const ring = shell(out, { w, d, colW: 3, rows: [{ kind: 'box', h: 1.2, t: 0.7, color: C.concrete, hp: 160 }, { kind: 'box', h: 2.8, t: 0.45, color: [clad, clad, C.trim], hp: 120 }, { kind: 'box', h: 1.4, t: 0.4, color: [C.glass, clad], hp: 90 }] });
      const f0 = ring.tiles[0][0], f1 = ring.tiles[1][0];
      shutter(out, [f0[1]], [f1[1]], -d / 2, 3.9);
      shutter(out, [f0[4]], [f1[4]], -d / 2, 3.9);
      for (const t of [f0[1], f0[4]]) for (const sg of [-1, 1]) strut(out, t, sg * (out[t].sx / 2 - 0.2), 3.6, 0.9, 0.5, 60);
      const roof = flatRoof(out, rng, { w, d, y: ring.y, sup: ring.top, parapet: false }), ry = ring.y + 0.36;
      for (let k = 0; k < 4; k++) {
        const z = -4.2 + k * 2.8;
        const t = add(out, { kind: 'wedge', role: 'roof', flat: true, x: 0, y: ry + 0.65, z, sx: w - 1, sy: 1.3, sz: 2.6, yaw: Math.PI, color: pick(rng, C.roof), hp: 60, supports: [roof] });
        add(out, { role: 'window', detail: true, x: 0, y: ry + 0.62, z: z + 1.28, sx: w - 1.6, sy: 1.0, sz: 0.06, color: C.glass, hp: 15, supports: [t] });
      }
      for (const x of [-w / 2 + 0.3, w / 2 - 0.3]) conduitUp(out, x, -d / 2 - 0.25, 0.3, ring.y, f0);
      // Gantry crane over the yard in front.
      const gz = -d / 2 - 4.5, GH = 7.5, legs = [];
      for (const x of [-7, 7]) for (const z of [gz - 0.8, gz + 0.8]) legs.push(add(out, { role: 'leg', x, y: GH / 2, z, sx: 0.35, sy: GH, sz: 0.35, color: C.crane[0], hp: 70, structural: true }));
      for (const x of [-7, 7]) add(out, { role: 'brace', detail: true, x, y: GH / 2, z: gz, sx: 0.12, sy: GH * 1.05, sz: 0.12, rx: 0.2, color: C.crane[0], hp: 20, supports: legs });
      const beam = add(out, { role: 'beam', detail: true, x: 0, y: GH + 0.35, z: gz, sx: 15.2, sy: 0.7, sz: 2.0, color: pick(rng, C.crane), hp: 80, supports: legs, need: 0.5 });
      const trolley = add(out, { role: 'cab', detail: true, x: 2.5, y: GH - 0.3, z: gz, sx: 1.6, sy: 0.7, sz: 1.6, color: C.trim, hp: 30, supports: [beam] });
      add(out, { role: 'cable', detail: true, x: 2.5, y: GH - 2.2, z: gz, sx: 0.06, sy: 3.2, sz: 0.06, color: DARK, hp: 8, supports: [trolley] });
      glow(out, { kind: 'sphere', x: 2.5, y: GH - 0.75, z: gz, sx: 0.3, sy: 0.2, sz: 0.3, color: AMBER, supports: [trolley] });
      add(out, { role: 'crate', x: -3, y: 1.0, z: gz, sx: 2.6, sy: 1.4, sz: 1.6, color: pick(rng, C.crate), hp: 60, structural: true });
      pipe(out, -w / 2 + 0.5, d / 2 + 0.35, w / 2 - 0.5, d / 2 + 0.35, 3.2, 0.45, accent, ring.tiles[1][2]);
      return { pieces: out, footprint: { hw: w / 2 + 0.4, hd: d / 2 + 3.3 }, body: { hw: w / 2, hd: d / 2 }, link: 5.4 };
    },

    // ---------- links (catwalks, conduits, pipe gantries) ----------
    // Each runs along local x, len long, its deck (or pipe bed) at the def's y; supports down to the ground (legs).
    icatwalk(rng, def) { return linkPieces('icatwalk', def); },
    iconduit(rng, def) { return linkPieces('iconduit', def); },
    igantry(rng, def) { return linkPieces('igantry', def); },
  };

  function linkPieces(type, def) {
    const len = Math.max(LINK.min, def.len || 10), W = LINK.width[type], out = [], xs = linkLegs(type, len);
    const legH = xs.map((_, k) => Math.max(0.3, def.legs?.[k] ?? LINK.legH));
    // Supports: a post (catwalk), a T-post (conduit) or a lattice tower (gantry) at each x.
    const sup = xs.map((x, k) => {
      const h = legH[k];
      if (type === 'igantry') {
        const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => add(out, { role: 'pillar', x: x + a * 0.55, y: -h / 2, z: b * (W / 2 - 0.1), sx: 0.22, sy: h, sz: 0.22, color: C.crane[1], hp: 60, structural: true }));
        for (let s = 0; s < Math.max(1, Math.round(h / 2.2)); s++) for (const b of [-1, 1]) {
          const sh = h / Math.max(1, Math.round(h / 2.2));
          add(out, { role: 'brace', detail: true, x, y: -h + sh * (s + 0.5), z: b * (W / 2 - 0.1), sx: Math.hypot(1.1, sh), sy: 0.09, sz: 0.09, rz: (s % 2 ? 1 : -1) * Math.atan2(sh, 1.1), color: C.crane[1], hp: 15, supports: legs });
        }
        return legs;
      }
      const p = add(out, { role: 'pillar', x, y: -h / 2, z: 0, sx: 0.28, sy: h, sz: 0.28, color: C.steel, hp: 50, structural: true });
      add(out, { role: 'foot', detail: true, x, y: -h + 0.15, z: 0, sx: 0.7, sy: 0.3, sz: 0.7, color: C.concrete, hp: 40, supports: [p] });
      add(out, { role: 'beam', detail: true, x, y: -0.2, z: 0, sx: 0.2, sy: 0.2, sz: W + 0.1, color: C.steel, hp: 30, supports: [p] });
      return [p];
    });
    // Between each pair of supports: the deck / pipe bed and what rides on it.
    for (let k = 0; k + 1 < xs.length; k++) {
      const x0 = xs[k], x1 = xs[k + 1], L = x1 - x0 + 0.02, x = (x0 + x1) / 2, holds = [...sup[k], ...sup[k + 1]];
      if (type === 'icatwalk') {
        const g = add(out, { role: 'platform', detail: true, x, y: 0, z: 0, sx: L, sy: 0.12, sz: W, color: DARK, hp: 30, supports: holds, need: 0.5 });
        for (const b of [-1, 1]) add(out, { role: 'beam', detail: true, x, y: -0.15, z: b * (W / 2 - 0.08), sx: L, sy: 0.22, sz: 0.1, color: C.trim, hp: 25, supports: [g] });
        railing(out, x0, -W / 2, x1, -W / 2, 0, [g]); railing(out, x0, W / 2, x1, W / 2, 0, [g]);
        glow(out, { x, y: 0.08, z: -W / 2 + 0.12, sx: L - 0.4, sy: 0.03, sz: 0.05, supports: [g] });
      } else if (type === 'iconduit') {
        const bed = add(out, { role: 'beam', detail: true, x, y: -0.05, z: 0, sx: L, sy: 0.12, sz: 0.3, color: C.steel, hp: 25, supports: holds, need: 0.5 });
        pipe(out, x0, -0.4, x1, -0.4, 0.25, 0.4, C.tank[0], [bed]);
        pipe(out, x0, 0.42, x1, 0.42, 0.22, 0.34, C.accent[1], [bed]);
        const core = pipe(out, x0, 0, x1, 0, 0.3, 0.34, DARK, [bed]);
        for (let t = x0 + 0.8; t < x1 - 0.3; t += 1.4) glow(out, { kind: 'hcyl', x: t, y: 0.3, z: 0, sx: 0.25, sy: 0.4, sz: 0.4, supports: [core] });
      } else {
        // A box truss: four chords, a walkway inside, braces on the sides, pipes on top.
        const chords = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([u, v]) => add(out, { role: 'beam', detail: true, x, y: u < 0 ? -0.1 : 1.6, z: v * (W / 2 - 0.1), sx: L, sy: 0.18, sz: 0.18, color: C.crane[1], hp: 40, supports: holds, need: 0.5 }));
        const g = add(out, { role: 'platform', detail: true, x, y: 0, z: 0, sx: L, sy: 0.1, sz: W - 0.5, color: DARK, hp: 25, supports: chords });
        const n = Math.max(1, Math.round(L / 1.8)), seg = L / n;
        for (let s = 0; s < n; s++) for (const v of [-1, 1]) add(out, { role: 'brace', detail: true, x: x0 + seg * (s + 0.5), y: 0.75, z: v * (W / 2 - 0.1), sx: Math.hypot(seg, 1.7), sy: 0.08, sz: 0.08, rz: (s % 2 ? 1 : -1) * Math.atan2(1.7, seg), color: C.crane[1], hp: 12, supports: chords });
        pipe(out, x0, -0.5, x1, -0.5, 1.95, 0.42, C.tank[1], chords);
        pipe(out, x0, 0.5, x1, 0.5, 1.95, 0.42, C.accent[0], chords);
        const core = pipe(out, x0, 0, x1, 0, 2.0, 0.3, DARK, chords);
        for (let t = x0 + 0.7; t < x1 - 0.3; t += 1.2) glow(out, { kind: 'hcyl', x: t, y: 2.0, z: 0, sx: 0.22, sy: 0.36, sz: 0.36, supports: [core] });
        glow(out, { x, y: 0.07, z: 0, sx: L - 0.3, sy: 0.03, sz: 0.06, supports: [g] });
      }
    }
    return { pieces: out, footprint: { hw: len / 2, hd: W / 2 + 0.2 }, link: 0 };
  }
}
