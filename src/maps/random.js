// A random map for the editor's New -> Random terrain: rolling ground, mountains and ridges (their steepest faces
// grey cliffs), a mesa or two with cliff walls, forests and scattered trees, an HQ for each side on open ground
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
function attempt(seed, name, size, force = false, hook = null) {
  const R = rng(seed), noise = makeNoise(seed), half = size / 2;
  // k: size against the medium map. Distances between HQs and points scale with it, how many hills and ridges with
  // the area (k * k); their sizes stay the same.
  const k = size / 256, many = (a, b) => Math.round((a + Math.floor(R() * b)) * k * k);
  const hf = new Heightfield({ size, cells: size * 2, bedrock: TERRAIN.bedrock, maxSlope: TERRAIN.maxSlope });
  const surface = new Surface(hf);
  const rand = (a, b) => a + (b - a) * R();

  // HQs at opposite ends (north-south or east-west), capture points spread between them.
  const ns = R() < 0.5, flip = R() < 0.5 ? 1 : -1;
  const end = half - 20, side = rand(-50, 50) * k;
  const P = ns ? { x: side, z: end * flip } : { x: end * flip, z: side };
  const E = ns ? { x: -side * 0.6 + rand(-20, 20) * k, z: -end * flip } : { x: -end * flip, z: -side * 0.6 + rand(-20, 20) * k };
  const caps = [];
  const nCaps = k < 1 ? 2 + Math.floor(R() * 2) : k > 1 ? 5 + Math.floor(R() * 4) : 3 + Math.floor(R() * 3);
  const edge = 30 * Math.min(1, k * 1.4);
  for (let n = 0, tries = 0; caps.length < nCaps && tries < 200; tries++) {
    const c = { x: rand(-half + edge, half - edge), z: rand(-half + edge, half - edge) };
    if (Math.hypot(c.x - P.x, c.z - P.z) < 55 * k || Math.hypot(c.x - E.x, c.z - E.z) < 55 * k) continue;
    if (caps.some(o => Math.hypot(o.x - c.x, o.z - c.z) < 45 * k)) continue;
    caps.push(c); n++;
  }
  const keep = [{ ...P, r: 22 }, { ...E, r: 22 }, ...caps.map(c => ({ ...c, r: 12 }))];   // kept flat and open

  // Mountains, ridges and mesas, away from the kept spots.
  const clearOf = (x, z, r) => keep.every(k => Math.hypot(k.x - x, k.z - z) > k.r + r);
  const mountains = [], ridges = [], mesas = [];
  for (let tries = 0; mountains.length < many(2, 3) && tries < 100 * k * k; tries++) {
    const m = { x: rand(-half + 20, half - 20), z: rand(-half + 20, half - 20), r: rand(22, 45), h: rand(14, 32), s: rand(0, 100) };
    if (clearOf(m.x, m.z, m.r * 0.8)) mountains.push(m);
  }
  for (let tries = 0; ridges.length < many(1, 3) && tries < 100 * k * k; tries++) {
    const a = rand(0, Math.PI * 2), len = rand(40, 90), x = rand(-half + 30, half - 30), z = rand(-half + 30, half - 30);
    const g = { ax: x - Math.cos(a) * len / 2, az: z - Math.sin(a) * len / 2, bx: x + Math.cos(a) * len / 2, bz: z + Math.sin(a) * len / 2, w: rand(7, 13), h: rand(8, 16) };
    if (keep.every(k => segDist(k.x, k.z, g.ax, g.az, g.bx, g.bz).d > k.r + g.w)) ridges.push(g);
  }
  for (let tries = 0; mesas.length < many(0, 3) && tries < 100 * k * k; tries++) {
    const m = { x: rand(-half + 25, half - 25), z: rand(-half + 25, half - 25), r: rand(9, 18), h: rand(5, 9) };
    if (clearOf(m.x, m.z, m.r + 6)) mesas.push(m);
  }

  hf.generate((x, z) => {
    let h = noise(x / 45, z / 45, 4) * 3 + noise(x / 11, z / 11, 2) * 0.45;
    for (const m of mountains) {
      const d = Math.hypot(x - m.x, z - m.z) / m.r;
      if (d >= 1.3) continue;
      const wob = 1 + 0.25 * noise((x + m.s) / 13, z / 13, 2);            // ragged outline
      const t = Math.max(0, 1 - d * wob);
      h += t * t * (3 - 2 * t) * m.h * (0.75 + 0.4 * Math.abs(noise((x - m.s) / 9, z / 9, 3)));
    }
    for (const g of ridges) {
      const s = segDist(x, z, g.ax, g.az, g.bx, g.bz);
      h += Math.max(0, 1 - (s.d / g.w) ** 2) * g.h * (0.6 + 0.4 * Math.sin(s.t * Math.PI));
    }
    for (const m of mesas) {
      const d = Math.hypot(x - m.x, z - m.z) + noise(x / 6, z / 6, 2) * 2.5;
      h += (1 - smoothstep(m.r - 1.2, m.r + 1.2, d)) * m.h;               // flat top, sheer cliff sides
    }
    // Kept spots are gently levelled; the map edge fades to flat.
    for (const k of keep) h *= 0.25 + 0.75 * smoothstep(k.r * 0.5, k.r * 1.3, Math.hypot(x - k.x, z - k.z));
    return h * smoothstep(0, 14, half - Math.max(Math.abs(x), Math.abs(z)));
  });
  // (Random layout: rivers, roads, buildings... on the terrain, before the cliffs are found and the forests grown.)
  const extra = hook ? hook({ hf, surface, R, rand, noise, P, E, caps, keep, half, k, size, seed }) : null;
  if (extra === false) return null;
  const clear = extra?.clear;
  surface.findCliffs();

  // Forests where a slow noise field is high, scattered trees round them; none on kept spots or steep ground.
  const V = hf.verts;
  // (none on a tile set without trees: Moonscape, v96)
  if (tileset().trees) for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const x = hf.wx(i), z = hf.wz(j), k = j * V + i;
    if (keep.some(o => Math.hypot(o.x - x, o.z - z) < o.r) || clear?.[k]) continue;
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
  return { name, hf, surface, markers, trees, buildings: extra?.buildings || [], meta: { random: seed, tileset: TILESET, ...(extra?.meta || {}) } };
}

// A random map. `seed` picks it (the same seed gives the same map).
// `size`: world units across (MAP_SIZES: 128, 256, 512).
// hook: see attempt (maps/layout.js: randomLayout).
export function randomMap(seed = Math.floor(Math.random() * 1e9), name = 'Random map', size = 256, hook = null) {
  for (let k = 0; k < 8; k++) {
    const m = attempt(seed + k * 7919, name, size, false, hook);
    if (m) return m;
  }
  return attempt(seed, name, size, true, hook);          // (very unlikely: the first layout, unchecked)
}
