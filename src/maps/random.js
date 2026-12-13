// A random map for the editor's New -> Random terrain: rolling ground, mountains (clusters of peaks) and winding
// ridges with spurs, all with crests and gullies (their steepest faces grey cliffs), a ragged mesa or two with cliff walls, forests and scattered trees, an HQ for each side on open ground
// and capture points between them. Every map can be crossed: the generator checks with the nav grid that the
// HQs and capture points are joined, and tries another layout if not. Pure (no three.js, no DOM).
// Random layout (v75, maps/layout.js) runs on top of it through `hook`: rivers, lakes, roads, bridges, towns,
// farms, industry, a spaceport and biomes, before the forests (which keep clear of them).
import { Heightfield } from '../terrain/heightfield.js';
import { Surface, FEATURE } from '../terrain/surface.js';
import { generateTrees, FOREST } from '../world/forest.js';
import { TILESET, tileset } from '../config.js';
import { NavGrid } from '../nav/navgrid.js';
import { emptyMarkers } from './format.js';
import { TERRAIN } from '../config.js';

export function rng(seed) {
  let s = (seed >>> 0) % 2147483647 || 1;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

// Value noise with octaves, -1..1.
export function makeNoise(seed) {
  const hash = (i, j) => {
    let h = (i * 374761393 + j * 668265263 + seed * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const sm = t => t * t * (3 - 2 * t);
  const value = (x, z) => {
    const i = Math.floor(x), j = Math.floor(z), tx = sm(x - i), tz = sm(z - j);
    const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  };
  return (x, z, oct = 4) => {
    let s = 0, amp = 1, f = 1, norm = 0;
    for (let o = 0; o < oct; o++) { s += (value(x * f, z * f) * 2 - 1) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
    return s / norm;
  };
}

export const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
  return { d: Math.hypot(px - (ax + dx * t), pz - (az + dz * t)), t };
}

// One attempt. Returns the map, or null if its HQs and capture points aren't all joined up.
// hook(ctx): more on top of the terrain (maps/layout.js); returns { buildings, clear (per sample: 1 = no trees), meta }.
function attempt(seed, name, size, force = false, hook = null, width = size) {
  const R = rng(seed), noise = makeNoise(seed), half = size / 2, hx = Math.min(half, width / 2);   // hx: half the width (x) played (Long map, v104)
  // k: size against the medium map. Distances between HQs and points scale with it, how many hills and ridges with
  // the area (k * k); their sizes stay the same.
  // (A Long map counts by its area: as many as a square of the same area.)
  const k = Math.sqrt(size * hx * 2) / 256, many = (a, b) => Math.round((a + Math.floor(R() * b)) * k * k);
  const hf = new Heightfield({ size, cells: size * 2, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope }).setWidth(hx * 2);
  const surface = new Surface(hf);
  const rand = (a, b) => a + (b - a) * R();

  // HQs at opposite ends (north-south or east-west), capture points spread between them.
  // (A Long map: always at the ends of its long axis, z.)
  const ns = hx < half || R() < 0.5, flip = R() < 0.5 ? 1 : -1;
  const end = half - 20, side = Math.max(-hx + 30, Math.min(hx - 30, rand(-50, 50) * k));
  const P = ns ? { x: side, z: end * flip } : { x: end * flip, z: side };
  const E = ns ? { x: -side * 0.6 + rand(-20, 20) * k, z: -end * flip } : { x: -end * flip, z: -side * 0.6 + rand(-20, 20) * k };
  const caps = [];
  const nCaps = k < 1 ? 2 + Math.floor(R() * 2) : k > 1 ? 5 + Math.floor(R() * 4) : 3 + Math.floor(R() * 3);
  const edge = 30 * Math.min(1, k * 1.4);
  for (let n = 0, tries = 0; caps.length < nCaps && tries < 200; tries++) {
    const c = { x: rand(-hx + edge, hx - edge), z: rand(-half + edge, half - edge) };
    if (Math.hypot(c.x - P.x, c.z - P.z) < 55 * k || Math.hypot(c.x - E.x, c.z - E.z) < 55 * k) continue;
    if (caps.some(o => Math.hypot(o.x - c.x, o.z - c.z) < 45 * k)) continue;
    caps.push(c); n++;
  }
  const keep = [{ ...P, r: 22 }, { ...E, r: 22 }, ...caps.map(c => ({ ...c, r: 12 }))];   // kept flat and open

  // Mountains, ridges and mesas, away from the kept spots (v103: no plain shapes). A mountain is a cluster of
  // peaks of their own heights, sizes and stretch; a ridge a winding spine with peaks and saddles along it and
  // spurs off its sides; a mesa a ragged outline, its top cracked and sometimes stepped. Then every slope gets
  // the same detail: crests and gullies (ridged noise on warped ground), so no two faces look alike.
  const clearOf = (x, z, r) => keep.every(k => Math.hypot(k.x - x, k.z - z) > k.r + r);
  const segsClear = (segs, w) => segs.every(g => keep.every(k => segDist(k.x, k.z, g.ax, g.az, g.bx, g.bz).d > k.r + w));
  const mountains = [], ridges = [], mesas = [];
  for (let tries = 0; mountains.length < many(2, 3) && tries < 100 * k * k; tries++) {
    const x = rand(-hx + 20, hx - 20), z = rand(-half + 20, half - 20), r = rand(22, 45);
    if (!clearOf(x, z, r * 1.05)) continue;
    const peaks = [], top = rand(14, 32), n = 3 + Math.floor(R() * 5);
    for (let p = 0; p < n; p++) {
      const a = rand(0, Math.PI * 2), o = p ? rand(0.2, 0.65) * r : 0;
      peaks.push({ x: x + Math.cos(a) * o, z: z + Math.sin(a) * o, r: rand(0.35, 0.65) * r, h: top * (p ? rand(0.45, 0.9) : 1),
        a: rand(0, Math.PI), e: rand(1, 1.8) });            // e: how stretched along angle a
    }
    mountains.push({ x, z, r, peaks });
  }
  // A winding spine: segments that turn as they go, its height rising and falling along it (peaks and saddles).
  const spine = (x, z, a, len, n, w, h, turn) => {
    const segs = []; let t = 0;
    for (let q = 0; q < n; q++) {
      a += rand(-turn, turn);
      const l = len / n, bx = x + Math.cos(a) * l, bz = z + Math.sin(a) * l;
      segs.push({ ax: x, az: z, bx, bz, t0: t, t1: t + l, w: w * rand(0.75, 1.25), h: h * rand(0.6, 1), w1: w * rand(0.75, 1.25), h1: h * rand(0.6, 1) });
      x = bx; z = bz; t += l;
    }
    for (let q = 1; q < n; q++) { segs[q].w = segs[q - 1].w1; segs[q].h = segs[q - 1].h1; }   // joined smoothly
    segs[0].h *= 0.35; segs[n - 1].h1 *= 0.35;                // the ends die down
    return segs;
  };
  for (let tries = 0; ridges.length < many(1, 3) && tries < 100 * k * k; tries++) {
    const a = rand(0, Math.PI * 2), len = rand(40, 90), x = rand(-hx + 30, hx - 30), z = rand(-half + 30, half - 30);
    const w = rand(8, 14), h = rand(9, 18);
    const segs = spine(x - Math.cos(a) * len / 2, z - Math.sin(a) * len / 2, a, len, 4 + Math.floor(R() * 3), w, h, 0.45);
    for (let sp = Math.floor(rand(1, 4)); sp > 0; sp--) {    // spurs off the sides
      const g = segs[Math.floor(R() * segs.length)], f = R(), sx = g.ax + (g.bx - g.ax) * f, sz = g.az + (g.bz - g.az) * f;
      const ga = Math.atan2(g.bz - g.az, g.bx - g.ax) + (R() < 0.5 ? 1 : -1) * rand(0.7, 1.4);
      const s = spine(sx, sz, ga, rand(12, 28), 2, w * 0.6, h * 0.6, 0.4);
      s[0].h = s[0].h * 2.5;                                  // (joins the spine at its height)
      segs.push(...s);
    }
    if (segsClear(segs, w * 1.3)) ridges.push({ segs });
  }
  for (let tries = 0; mesas.length < many(0, 3) && tries < 100 * k * k; tries++) {
    const m = { x: rand(-hx + 25, hx - 25), z: rand(-half + 25, half - 25), r: rand(9, 18), h: rand(5, 9),
      a: rand(0, Math.PI), e: rand(1, 1.5), s: rand(0, 100), tier: R() < 0.5 ? rand(0.3, 0.6) : 0 };
    if (clearOf(m.x, m.z, m.r * m.e + 6)) mesas.push(m);
  }
  // Ridged noise, 0..1: sharp crests where the noise crosses zero.
  const ridged = (x, z, oct) => {
    let s = 0, amp = 1, f = 1, norm = 0;
    for (let o = 0; o < oct; o++) { const v = 1 - Math.abs(noise(x * f + o * 17.3, z * f - o * 9.1, 1)); s += v * v * amp; norm += amp; amp *= 0.5; f *= 2.1; }
    return s / norm;
  };
  const stretched = (x, z, p) => {                         // distance over r, p stretched e times along angle a
    const c = Math.cos(p.a), sn = Math.sin(p.a), dx = x - p.x, dz = z - p.z;
    return Math.hypot((dx * c + dz * sn) / p.e, -dx * sn + dz * c) / p.r;
  };

  hf.generate((x, z) => {
    let h = noise(x / 45, z / 45, 4) * 3 + noise(x / 11, z / 11, 2) * 0.45;
    // The warped point the shapes are read at, so their outlines are ragged.
    const wx = x + noise(x / 23 + 50, z / 23, 2) * 7, wz = z + noise(x / 23, z / 23 - 50, 2) * 7;
    let mass = 0;                                            // mountain and ridge height before the detail
    for (const m of mountains) {
      if (Math.hypot(x - m.x, z - m.z) > m.r * 1.9) continue;
      let top = 0, sum = 0;
      for (const p of m.peaks) {
        const d = stretched(wx, wz, p);
        if (d >= 1) continue;
        const v = p.h * (1 - d) ** 1.6 * (1 + d * 0.6);        // a peak: steep near the top, a long foot
        top = Math.max(top, v); sum += v;
      }
      mass = Math.max(mass, top + (sum - top) * 0.3);        // the peaks joined by saddles
    }
    for (const r of ridges) for (const g of r.segs) {
      const s = segDist(wx, wz, g.ax, g.az, g.bx, g.bz), w = g.w + (g.w1 - g.w) * s.t;
      if (s.d >= w) continue;
      const along = g.t0 + (g.t1 - g.t0) * s.t;
      const hh = (g.h + (g.h1 - g.h) * s.t) * (0.75 + 0.5 * Math.abs(noise(along / 14 + 7, 3.7, 2)));   // peaks and saddles
      mass = Math.max(mass, hh * (1 - s.d / w) ** 1.4);
    }
    if (mass > 0) {
      const crest = ridged(wx / 22, wz / 22, 3), fine = ridged(x / 6, z / 6, 2);
      const gully = 1 - ridged(wx / 9 + 31, wz / 9, 2);          // gullies down the faces, spurs between
      h += mass * (0.7 + 0.45 * crest) - Math.min(mass, 14) * 0.3 * gully + Math.min(1, mass / 5) * (fine - 0.5) * 1.2;
    }
    for (const m of mesas) {
      const p = { x: m.x, z: m.z, r: 1, a: m.a, e: m.e };
      const d = stretched(x, z, p) + noise((x + m.s) / 6, z / 6, 2) * 2.5 + (ridged((x + m.s) / 9, z / 9, 1) - 0.5) * 3;
      let v = (1 - smoothstep(m.r - 1.2, m.r + 1.2, d)) * m.h;            // sheer cliff sides
      if (m.tier) v += (1 - smoothstep(m.r * m.tier - 1, m.r * m.tier + 1, d)) * m.h * 0.45;   // a second step
      h += v ? v + (ridged((x - m.s) / 7, z / 7, 2) - 0.5) * 1.2 * v / m.h : 0;   // cracked top
    }
    // Kept spots are gently levelled; the map edge fades to flat.
    for (const k of keep) h *= 0.25 + 0.75 * smoothstep(k.r * 0.5, k.r * 1.3, Math.hypot(x - k.x, z - k.z));
    return h * smoothstep(0, 14, Math.min(hx - Math.abs(x), half - Math.abs(z)));
  });
  // (Random layout: rivers, roads, buildings... on the terrain, before the cliffs are found and the forests grown.)
  const extra = hook ? hook({ hf, surface, R, rand, noise, P, E, caps, keep, half, hx, k, size, seed }) : null;
  if (extra === false) return null;
  const clear = extra?.clear;
  // A Long map (v104): nothing outside its strip (a river carved past the edge leaves no water there).
  if (hx < half) {
    const V0 = hf.verts;
    for (let j = 0; j < V0; j++) for (let i = 0; i < V0; i++) {
      if (Math.abs(hf.wx(i)) <= hx + 1) continue;
      const q = j * V0 + i; hf.h[q] = 0; surface.features[q] = 0; surface.base[q] = 0;
    }
  }
  surface.findCliffs();

  // Forests where a slow noise field is high, scattered trees round them; none on kept spots or steep ground.
  const V = hf.verts;
  // (none on a tile set without trees: Moonscape, v96)
  if (tileset().trees) for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const x = hf.wx(i), z = hf.wz(j), k = j * V + i;
    if (keep.some(o => Math.hypot(o.x - x, o.z - z) < o.r) || clear?.[k] || Math.abs(x) > hx - 2) continue;
    const f = noise((x + 300) / 32, (z - 200) / 32, 3) + noise(x / 9, z / 9, 1) * 0.12;
    if (f > 0.3) surface.features[k] |= FEATURE.FOREST;
    else if (f > 0.14) surface.features[k] |= FEATURE.TREES;
  }
  const trees = generateTrees(hf, surface, seed & 0xffff).filter(t => !surface.cliffAt(t.x, t.z) && hf.slopeAt(t.x, t.z) <= FOREST.maxSlope && !clear?.[hf.index(Math.round(hf.gx(t.x)), Math.round(hf.gz(t.z)))])
    .map(t => ({ x: t.x, z: t.z, s: t.s, t: t.t }));

  // Joined up? Flood the nav grid (largest mechs, ignoring trees, which they push through) from the player HQ.
  const nav = new NavGrid({ hf, surface });
  const n = nav.n, cost = nav.cost[2].slice(), seen = new Uint8Array(n * n), stack = [nav.idx(P.x, P.z)];
  // (Bridges: the deck is a way across.)
  for (const b of extra?.buildings || []) {
    if (b.type !== 'bridge') continue;
    const dx = Math.cos(b.rot), dz = -Math.sin(b.rot);
    for (let t = -b.len / 2; t <= b.len / 2; t += 0.5) for (const o of [-1.5, 0, 1.5]) cost[nav.idx(b.x + dx * t - dz * o, b.z + dz * t + dx * o)] = 1;
  }
  seen[stack[0]] = 1;
  while (stack.length) {
    const k = stack.pop(), i = k % n, j = (k - i) / n;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj, q = b * n + a;
      if (a < 0 || b < 0 || a >= n || b >= n || seen[q] || cost[q] === Infinity) continue;
      seen[q] = 1; stack.push(q);
    }
  }
  if (!force && ![E, ...caps].every(p => seen[nav.idx(p.x, p.z)])) return null;

  const markers = emptyMarkers();
  markers.playerHQ = { x: Math.round(P.x), z: Math.round(P.z) };
  markers.enemyHQ = { x: Math.round(E.x), z: Math.round(E.z) };
  markers.capturePoints = caps.map(c => ({ x: Math.round(c.x), z: Math.round(c.z) }));
  return { name, hf, surface, markers, trees, buildings: extra?.buildings || [], meta: { random: seed, tileset: TILESET, ...(hx < half ? { width: hx * 2 } : {}), ...(extra?.meta || {}) } };
}

// A random map. `seed` picks it (the same seed gives the same map).
// `size`: world units across (MAP_SIZES: 128, 256, 512).
// hook: see attempt (maps/layout.js: randomLayout).
// `width`: the width played (x), less than `size` on a Long map (v104, LONG_MAP).
export function randomMap(seed = Math.floor(Math.random() * 1e9), name = 'Random map', size = 256, hook = null, width = size) {
  for (let k = 0; k < 8; k++) {
    const m = attempt(seed + k * 7919, name, size, false, hook, width);
    if (m) return m;
  }
  return attempt(seed, name, size, true, hook, width);          // (very unlikely: the first layout, unchecked)
}
