// Snapping into foxholes and trenches (v85): a move order on or next to a dug foxhole or trench puts the units into
// it, rather than in a ring round the spot. Infantry take the foxholes first (one squad each: the cover is theirs),
// then everyone fills places along the trenches, spaced so they don't stand on each other, nearest the spot first.
// (v141) Infantry also take places along zig-zag trenches (FEATURE.ZIGZAG: theirs only), after the foxholes.
// Places already held by one of the side's other units are skipped. Units with no place left move as usual.
// The holes are read from the ground itself (surface.features: FEATURE.FOXHOLE / TRENCH), so this works for
// anything dug, finished or not, in a loaded game too. No three.js.
import { FEATURE } from '../terrain/surface.js';

export const SNAP = {
  near: 4,          // the order's spot must be this close to a foxhole or trench
  search: 14,       // places are looked for this far round it
  zcore: 0.6,       // ... a zig-zag trench's (it is thinner)
  core: 1.0,        // a trench place: every sample this close is trench too (the middle of the trench, not its edge)
  held: 1.6,        // a place this close to another unit of the side (not in the order) is taken
  // Settling in (v131): an Infantry squad that has stopped with a foxhole's edge within `settle` slides into its
  // middle at `speed` (Units._foxhole), unless another unit stands within `taken` of the middle.
  settle: 2.5, speed: 2.5, taken: 1.4,
};

// The middle of the foxhole nearest (x, z), if any of it lies within r: { x, z }, else null.
export function foxholeNear(world, x, z, r) {
  const { hf, surface } = world;
  if (!surface || !hf.inside(x, z)) return null;
  const F = surface.features, R = hf.rect(x, z, r);
  let best = null, bd = Infinity;
  for (let gj = R.j0; gj <= R.j1; gj++) for (let gi = R.i0; gi <= R.i1; gi++) {
    if (!(F[gj * hf.verts + gi] & FEATURE.FOXHOLE)) continue;
    const d = Math.hypot(hf.wx(gi) - x, hf.wz(gj) - z);
    if (d <= r && d < bd) { bd = d; best = [gi, gj]; }
  }
  if (!best) return null;
  // The joined patch of foxhole samples round it (kept within 3 of where it was found: one hole).
  const seen = new Set([best[1] * hf.verts + best[0]]), stack = [best], lim = Math.ceil(3 / hf.spacing);
  let sx = 0, sz = 0, n = 0;
  while (stack.length) {
    const [gi, gj] = stack.pop(); sx += hf.wx(gi); sz += hf.wz(gj); n++;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = gi + di, j = gj + dj, k = j * hf.verts + i;
      if (i < 0 || j < 0 || i >= hf.verts || j >= hf.verts || seen.has(k) || Math.abs(i - best[0]) > lim || Math.abs(j - best[1]) > lim) continue;
      if (F[k] & FEATURE.FOXHOLE) { seen.add(k); stack.push([i, j]); }
    }
  }
  return { x: sx / n, z: sz / n };
}

// The foxholes (their middles) and trench places round (x, z), each sorted nearest the spot first.
// spacing: how far apart trench places must be. null if there is no foxhole or trench near the spot.
export function dugPlaces(world, x, z, spacing) {
  const { hf, surface } = world;
  if (!surface) return null;
  const F = surface.features, r = hf.rect(x, z, SNAP.search);
  const fox = [], tr = [], zz = [];
  let near = false;
  for (let gj = r.j0; gj <= r.j1; gj++) for (let gi = r.i0; gi <= r.i1; gi++) {
    const f = F[gj * hf.verts + gi];
    if (!(f & (FEATURE.FOXHOLE | FEATURE.TRENCH | FEATURE.ZIGZAG))) continue;
    const wx = hf.wx(gi), wz = hf.wz(gj), d = Math.hypot(wx - x, wz - z);
    if (d > SNAP.search) continue;
    if (d <= SNAP.near) near = true;
    (f & FEATURE.FOXHOLE ? fox : f & FEATURE.TRENCH ? tr : zz).push({ gi, gj, x: wx, z: wz, d });
  }
  if (!near) return null;
  // Foxholes: each joined patch of foxhole samples is one hole; its place is the middle.
  const seen = new Set(), key = (i, j) => j * hf.verts + i, holes = [];
  const inFox = new Set(fox.map(c => key(c.gi, c.gj)));
  for (const c of fox) {
    if (seen.has(key(c.gi, c.gj))) continue;
    let sx = 0, sz = 0, n = 0;
    const stack = [c]; seen.add(key(c.gi, c.gj));
    while (stack.length) {
      const p = stack.pop(); sx += p.x; sz += p.z; n++;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = key(p.gi + di, p.gj + dj);
        if (inFox.has(k) && !seen.has(k)) { seen.add(k); stack.push({ gi: p.gi + di, gj: p.gj + dj, x: hf.wx(p.gi + di), z: hf.wz(p.gj + dj) }); }
      }
    }
    const hx = sx / n, hz = sz / n;
    holes.push({ x: hx, z: hz, d: Math.hypot(hx - x, hz - z) });
  }
  holes.sort((a, b) => a.d - b.d);
  // Trench places: samples in the middle of a trench (all round within `core` is trench), nearest the spot first,
  // no two closer than `spacing`.
  const along = (cells, R) => {
    const cr = Math.ceil(R / hf.spacing), inTr = new Set(cells.map(c => key(c.gi, c.gj)));
    const core = cells.filter(c => {
      for (let dj = -cr; dj <= cr; dj++) for (let di = -cr; di <= cr; di++) {
        if (Math.hypot(di, dj) * hf.spacing > R) continue;
        if (!inTr.has(key(c.gi + di, c.gj + dj))) return false;
      }
      return true;
    }).sort((a, b) => a.d - b.d);
    const out = [];
    for (const c of core) if (out.every(p => Math.hypot(p.x - c.x, p.z - c.z) >= spacing)) out.push({ x: c.x, z: c.z, d: c.d });
    return out;
  };
  return { holes, places: along(tr, SNAP.core), zig: along(zz, SNAP.zcore) };
}

// Where each of these units goes, for a move to (x, z): Map unit -> { x, z } (only the units that snap), or null if
// the spot is nowhere near a foxhole or trench. others: the side's units not in the order (their places are taken).
export function snapPlaces(world, units, x, z, others = []) {
  const spacing = 2 * Math.max(...units.map(u => u.radius || 0.5)) + 0.6;
  const dug = dugPlaces(world, x, z, spacing);
  if (!dug) return null;
  const free = p => !others.some(o => o.alive && Math.hypot(o.x - p.x, o.z - p.z) < Math.max(SNAP.held, (o.radius || 0.5) + 0.8));
  const holes = dug.holes.filter(free), places = dug.places.filter(free), zig = dug.zig.filter(free);
  const out = new Map(), byDist = [...units].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  for (const u of byDist) if (u.t?.infantry && holes.length) out.set(u, holes.shift());
  for (const u of byDist) if (u.t?.infantry && !out.has(u) && zig.length) out.set(u, zig.shift());
  for (const u of byDist) if (!out.has(u) && places.length) out.set(u, places.shift());
  for (const p of out.values()) delete p.d;
  return out;
}
