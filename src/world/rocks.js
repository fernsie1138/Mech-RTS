// Boulders (v69): rocky outcrops, scree at the foot of cliffs, and now and then a lone boulder in a field. Pure
// placement (no three.js): which rocks stand where follows from the ground alone, so a map file needs nothing new
// and the same map always gets the same rocks. They are scenery: no obstacle, no cover (the nav grid ignores them).
//
// The map is split into tiles of ROCKS.tile samples; each tile's rocks are placed together, so the editor can place
// again just the tiles an edit touched. In a match rocks are placed once and only re-seated when craters move the
// ground under them.
import { SURFACE, FEATURE } from '../terrain/surface.js';

export const ROCKS = {
  tile: 32,                    // samples per tile side
  step: 2,                     // samples between candidate spots (one per unit)
  outcrop: 0.5,                // rock weight (Surface.rockWeight) from which boulders lie on rocky ground
  outcropChance: 0.3,          // per spot on rocky ground (more where it is rockier)
  outcropSize: [0.35, 1.15],
  screeChance: 0.32,           // per spot at the foot of a cliff (within screeReach samples of one, below it)
  screeReach: 4,
  screeSize: [0.15, 0.5],
  loneChance: 0.0035,          // per spot on open grass
  loneSize: [0.4, 0.95],
};

function hash(i, j, salt) {
  let h = (i * 374761393 + j * 668265263 + salt * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// The rocks of one tile (tx, tz): [{ x, z, s (size), sx, sy, sz (shape), yaw, tilt, kind: 'outcrop' | 'scree' | 'lone' }].
export function placeTile(hf, surface, tx, tz) {
  const out = [], V = hf.verts, T = ROCKS.tile, st = ROCKS.step, R = ROCKS.screeReach;
  const i0 = tx * T, j0 = tz * T, i1 = Math.min(V - 1, i0 + T), j1 = Math.min(V - 1, j0 + T);
  for (let j = j0; j < j1; j += st) for (let i = i0; i < i1; i += st) {
    const k = j * V + i, f = surface.features[k], base = surface.base[k];
    if (surface.cliff[k] || (f & (FEATURE.WATER | FEATURE.BUILDING)) || base === SURFACE.ROAD || base === SURFACE.INDUSTRIAL) continue;
    const roll = hash(i, j, 1);
    let kind = null;
    // At the foot of a cliff: a cliff sample nearby that stands well above this one.
    const h = hf.h[k];
    let foot = false;
    if (roll < ROCKS.screeChance) {
      for (let dj = -R; dj <= R && !foot; dj += 2) for (let di = -R; di <= R; di += 2) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= V || jj >= V) continue;
        const kk = jj * V + ii;
        if (surface.cliff[kk] && hf.h[kk] > h + 1) { foot = true; break; }
      }
    }
    if (foot) kind = 'scree';
    else {
      const rw = surface.rockWeight(i, j);
      if (rw > ROCKS.outcrop && roll < ROCKS.outcropChance * rw) kind = 'outcrop';
      else if (base === SURFACE.GRASS && !f && roll < ROCKS.loneChance) kind = 'lone';
    }
    if (!kind) continue;
    if (surface.roadWeight(i, j) > 0) continue;
    const [a, b] = ROCKS[kind + 'Size'], r = hash(i, j, 2);
    out.push({
      x: hf.wx(i) + (hash(i, j, 3) - 0.5) * st * hf.spacing, z: hf.wz(j) + (hash(i, j, 4) - 0.5) * st * hf.spacing,
      s: a + (b - a) * r * r, sx: 0.8 + 0.5 * hash(i, j, 5), sy: 0.5 + 0.45 * hash(i, j, 6), sz: 0.8 + 0.5 * hash(i, j, 7),
      yaw: hash(i, j, 8) * Math.PI * 2, tilt: (hash(i, j, 9) - 0.5) * 0.5, kind,
    });
  }
  return out;
}

// Every tile's rocks: { tiles: [[rock...] per tile], n (tiles per side) }.
export function placeRocks(hf, surface) {
  const n = Math.ceil((hf.verts - 1) / ROCKS.tile), tiles = [];
  for (let tz = 0; tz < n; tz++) for (let tx = 0; tx < n; tx++) tiles.push(placeTile(hf, surface, tx, tz));
  return { tiles, n };
}
