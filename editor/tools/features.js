// Editor tools for rivers, roads and trees (CLAUDE.md §7.2). Each stamp works at one point of a finger path
// and returns the changed sample rectangle (or null).
//   river: carves a channel (relative to the ground before the stroke, so repeated passes don't dig deeper)
//          and marks it as water.
//   road:  flattens toward the local average height and paints road; clears trees and forest tint.
//   forest: sprays trees (and forest-floor tint); tree: places single trees; erase: removes trees, water,
//          roads and forest tint (heights are left alone).
//   biome: paints desert, rocky or industrial ground over the grass (or grass back), with a ragged edge.
// Water and roads stop cliffs forming beside them, so stamps that change them re-check the cliffs round about.
const recheckCliffs = (surface, i0, j0, i1, j1) => {
  const r = Math.max(CLIFF.clearWater, CLIFF.clearRoad) + 1;
  surface.updateCliffs(i0 - r, j0 - r, i1 + r, j1 + r);
  surface.changed(i0 - r, j0 - r, i1 + r, j1 + r);          // redraw that much
};
import { SURFACE, FEATURE, CLIFF } from '../../src/terrain/surface.js';
import { FOREST } from '../../src/world/forest.js';
import { tileset } from '../../src/config.js';

export const RIVER_DEPTH = 3;
const smooth01 = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);

// Smooth value noise, -1..1 (fixed per place, so a stroke drawn twice over the same ground gives the same banks).
const vhash = (i, j) => { let h = (i * 374761393 + j * 668265263 + 977) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
const vnoise = (x, z) => {
  const i = Math.floor(x), j = Math.floor(z), tx = smooth01(x - i), tz = smooth01(z - j);
  return ((vhash(i, j) * (1 - tx) + vhash(i + 1, j) * tx) * (1 - tz) + (vhash(i, j + 1) * (1 - tx) + vhash(i + 1, j + 1) * tx) * tz) * 2 - 1;
};
const fbm = (x, z) => (vnoise(x, z) + 0.5 * vnoise(x * 2.03 + 17, z * 2.03) + 0.25 * vnoise(x * 4.1, z * 4.1 + 31)) / 1.75;
export const RIVER_BANK = { ragged: 0.22, wobble: 0.25 };    // (v139: edge noise as a share of the radius; width change)

export function riverStamp(hf, surface, x, z, radius, before) {
  const depth = tileset().water ? RIVER_DEPTH : tileset().canyonDepth;     // (Moonscape, v96: a dry canyon, deeper, cliff-walled)
  const dry = !tileset().water;
  // Natural banks (v139): the width and the grade come from where the stamp is (slow noise), so they change along a
  // stroke: gentle shelving banks in one stretch, steep cut banks (canyons: cliffs, and ledges) in the next; the
  // edge is ragged and the slopes broken.
  const g = smooth01(0.5 + 1.4 * fbm(x / 40 + 3, z / 40));
  const R = radius * (1 + RIVER_BANK.wobble * fbm(x / 28, z / 28 - 9));
  const inner = R * 0.65, bank = R * 0.3 + (1 - g) * Math.max(R * 0.45, depth * 1.6 - R * 0.3);
  const ledges = dry && fbm(x / 35 - 5, z / 35) > 0.1;
  const reach = inner + bank + R * RIVER_BANK.ragged * 1.2;
  const { i0, i1, j0, j1 } = hf.rect(x, z, reach);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const wx = hf.wx(i), wz = hf.wz(j), k = j * hf.verts + i;
    const d = Math.hypot(wx - x, wz - z) + R * RIVER_BANK.ragged * (fbm(wx / 6, wz / 6) + 0.45 * vnoise(wx / 2.2, wz / 2.2));
    let u = (d - inner) / bank;
    if (ledges && u > 0 && u < 1) { const v = u * 2, f = v - Math.floor(v); u = (Math.floor(v) + smooth01((f - 0.45) / 0.55)) / 2; }
    const p = u <= 0 ? 1 : u >= 1 ? 0 : 1 - (smooth01(u) * (0.35 + 0.65 * g) + u * (0.65 - 0.65 * g));
    if (p <= 0) continue;
    // The water level comes from the bank height, so the rough ground is kept off the water's edge and the floor.
    const rough = u > 0.4 && u < 1 ? Math.sin(Math.PI * u) * vnoise(wx / 2.6, wz / 2.6 + 50) * depth * 0.12 * (0.4 + g) : 0;
    const target = Math.max(hf.bedrock, before[k] - depth * p + rough);
    if (hf.h[k] > target) hf.h[k] = target;
    if (p > 0.4) surface.features[k] = (surface.features[k] | FEATURE.WATER) & ~(FEATURE.FOREST | FEATURE.TREES);
  }
  recheckCliffs(surface, i0, j0, i1, j1);
  hf.changed(i0, j0, i1, j1); surface.changed(i0, j0, i1, j1);
  return { i0, j0, i1, j1 };
}

export function roadStamp(hf, surface, x, z, radius, before, forest) {
  const R = radius * 1.6;
  const { i0, i1, j0, j1 } = hf.rect(x, z, R);
  // Local average of the ground before the stroke (water samples excluded, so roads don't fill rivers).
  let s = 0, n = 0;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * hf.verts + i;
    if (!(surface.features[k] & FEATURE.WATER)) { s += before[k]; n++; }
  }
  if (!n) return null;
  const avg = s / n;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const d = Math.hypot(hf.wx(i) - x, hf.wz(j) - z), k = j * hf.verts + i;
    if (d > R || (surface.features[k] & FEATURE.WATER)) continue;
    const p = 1 - smooth01((d - radius) / (R - radius));
    hf.h[k] += (avg - hf.h[k]) * 0.5 * p;
    if (d < radius) { surface.base[k] = SURFACE.ROAD; surface.features[k] &= ~(FEATURE.FOREST | FEATURE.TREES); }
  }
  forest?.removeNear(x, z, radius + 0.5);
  recheckCliffs(surface, i0, j0, i1, j1);
  hf.changed(i0, j0, i1, j1); surface.changed(i0, j0, i1, j1);
  return { i0, j0, i1, j1 };
}

// Ground where a tree may stand.
export function treeOk(hf, surface, x, z) {
  if (!hf.inside(x, z)) return false;
  const k = hf.index(Math.round(hf.gx(x)), Math.round(hf.gz(z)));
  return !(surface.features[k] & FEATURE.WATER) && surface.base[k] !== SURFACE.ROAD && hf.slopeAt(x, z) <= FOREST.maxSlope;
}

export function forestStamp(hf, surface, x, z, radius, forest, attempts) {
  const { i0, i1, j0, j1 } = hf.rect(x, z, radius);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * hf.verts + i;
    if (Math.hypot(hf.wx(i) - x, hf.wz(j) - z) < radius && !(surface.features[k] & FEATURE.WATER) && surface.base[k] !== SURFACE.ROAD) {
      surface.features[k] |= FEATURE.FOREST;
    }
  }
  forest.spray(x, z, radius, attempts, (px, pz) => treeOk(hf, surface, px, pz));
  surface.changed(i0, j0, i1, j1);
  return { i0, j0, i1, j1 };
}

// Single tree (if the spot is free).
export function treeStamp(hf, surface, x, z, forest) {
  if (!treeOk(hf, surface, x, z) || forest.near(x, z, FOREST.denseSpacing * 0.8).length) return null;
  forest.add(x, z, 0.85 + 0.4 * forest.rng(), forest.rng() < 0.6 ? 0 : 1);
  const { i0, i1, j0, j1 } = hf.rect(x, z, 1);
  return { i0, j0, i1, j1 };
}

export function eraseStamp(hf, surface, x, z, radius, forest) {
  const { i0, i1, j0, j1 } = hf.rect(x, z, radius);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if (Math.hypot(hf.wx(i) - x, hf.wz(j) - z) >= radius) continue;
    const k = j * hf.verts + i;
    surface.features[k] &= ~(FEATURE.WATER | FEATURE.FOREST | FEATURE.TREES);
    if (surface.base[k] === SURFACE.ROAD) surface.base[k] = SURFACE.GRASS;
  }
  forest.removeNear(x, z, radius);
  recheckCliffs(surface, i0, j0, i1, j1);
  return { i0, j0, i1, j1 };
}

// Paint a biome (SURFACE.DESERT / ROCKY / INDUSTRIAL, or GRASS to paint it back) in a circle. Only grass and other
// biomes take it: roads, dirt, mud and rubble stay as they are. The edge is ragged, like a spray.
const hash2 = (i, j) => { let h = (i * 73856093 ^ j * 19349663) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export function biomeStamp(hf, surface, x, z, radius, type) {
  const { i0, i1, j0, j1 } = hf.rect(x, z, radius * 1.15);
  let any = false;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * hf.verts + i, b = surface.base[k];
    if (b !== SURFACE.GRASS && b < SURFACE.DESERT) continue;
    const d = Math.hypot(hf.wx(i) - x, hf.wz(j) - z) / radius;
    if (d > 0.85 + 0.3 * hash2(i >> 1, j >> 1)) continue;
    if (b !== type) { surface.base[k] = type; any = true; }
  }
  if (!any) return null;
  surface.changed(i0 - 2, j0 - 2, i1 + 2, j1 + 2);
  return { i0, j0, i1, j1 };
}
