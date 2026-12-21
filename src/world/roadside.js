// Fences and barriers along the roads (v70). Placed from the road centrelines (terrain/roads.js), so map files need
// nothing new and the same map always gets the same ones:
//   guardrail  steel crash barrier on the shoulder of main roads: where the ground drops away beside the road, near
//              water (bridge approaches) and on bends;
//   fence      wooden post-and-rail fence beyond the ditch of country roads, in runs with gaps;
//   wire       posts and wire beside dirt tracks, in runs;
//   jersey     concrete barrier blocks beside main and country roads through industrial ground.
// Each is a list of sections (straight pieces between two posts). Scenery: no obstacle, no cover. In a match a
// section is knocked down when a blast moves or churns the ground at either end (roadsideview.js); placing skips
// churned ground, so a loaded game shows the same gaps. Pure (no three.js).
import { SURFACE, FEATURE } from '../terrain/surface.js';
import { ROAD_CLASS } from '../terrain/roads.js';

export const ROADSIDE = {
  guardrail: { off: 0.45, seg: 2.0, h: 0.75 },
  fence: { off: 2.7, seg: 2.6, h: 1.0, run: 26, chance: 0.6 },
  wire: { off: 0.9, seg: 3.2, h: 1.0, run: 22, chance: 0.4 },
  jersey: { off: 0.4, seg: 1.7, h: 0.6 },
  drop: 0.9,            // guardrail where the ground 3 units out is this much below the road
  waterNear: 14,        // ... or water this near (units)
  bend: 0.09,           // ... or the road turns this much (radians) per unit
  railChance: 0.35,     // ... or now and then on a straight (per run)
  maxStep: 0.9,         // no section across a step in the ground bigger than this
  churned: 0.3,         // surface damage at which a section is down
};

function hash(a, b, c) {
  let h = (a * 374761393 + b * 668265263 + c * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// All sections: [{ kind, x0, z0, x1, z1, y0, y1 (ground heights when placed) }].
export function placeRoadside(hf, surface, field) {
  const out = [];
  field.lines.forEach((L, li) => {
    if (L.pts.length < 2) return;
    // Arc length and unit tangent along the line.
    const P = L.pts, acc = [0];
    for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    const total = acc[acc.length - 1];
    if (total < 4) return;
    const at = t => {
      let i = 1;
      while (i < P.length - 1 && acc[i] < t) i++;
      const a = P[i - 1], b = P[i], d = acc[i] - acc[i - 1] || 1, f = Math.min(1, Math.max(0, (t - acc[i - 1]) / d));
      const ia = Math.max(0, i - 3), ib = Math.min(P.length - 1, i + 2);
      let tx = P[ib][0] - P[ia][0], tz = P[ib][1] - P[ia][1];
      const l = Math.hypot(tx, tz) || 1;
      return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, tx: tx / l, tz: tz / l };
    };
    const turn = t => {                                    // how fast the road turns at t (radians per unit)
      const a = at(Math.max(0, t - 3)), b = at(Math.min(total, t + 3));
      return Math.acos(Math.max(-1, Math.min(1, a.tx * b.tx + a.tz * b.tz))) / 6;
    };
    for (const side of [-1, 1]) {
      const kinds = L.cls === ROAD_CLASS.MAIN ? ['guardrail', 'jersey'] : L.cls === ROAD_CLASS.ROAD ? ['fence', 'jersey'] : ['wire'];
      for (const kind of kinds) {
        const K = ROADSIDE[kind], off = L.w + K.off;
        for (let t = 0; t + K.seg <= total; t += K.seg) {
          const run = Math.floor(t / (K.run || 20));
          const a = at(t), b = at(t + K.seg);
          const x0 = a.x - a.tz * off * side, z0 = a.z + a.tx * off * side;
          const x1 = b.x - b.tz * off * side, z1 = b.z + b.tx * off * side;
          const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
          if (!want(kind, K, li, side, run, hf, surface, field, (a.x + b.x) / 2, (a.z + b.z) / 2, mx, mz, a, side, turn(t + K.seg / 2))) continue;
          if (!ok(hf, surface, field, x0, z0) || !ok(hf, surface, field, x1, z1) || !ok(hf, surface, field, mx, mz)) continue;
          const y0 = hf.heightAt(x0, z0), y1 = hf.heightAt(x1, z1);
          if (Math.abs(y1 - y0) > ROADSIDE.maxStep) continue;
          out.push({ kind, x0, z0, x1, z1, y0, y1 });
        }
      }
    }
  });
  return out;
}

// Does this kind of section belong here (before checking the ground under it)?
function want(kind, K, li, side, run, hf, surface, field, cx, cz, mx, mz, a, side_, turn) {
  const ind = near(hf, surface, mx, mz, 4, k => surface.base[k] === SURFACE.INDUSTRIAL);
  if (kind === 'jersey') return ind;
  if (ind) return false;
  if (kind === 'guardrail') {
    const out = 3.2, ox = cx - a.tz * (field.wAt(...ij(hf, cx, cz)) + out) * side_, oz = cz + a.tx * (field.wAt(...ij(hf, cx, cz)) + out) * side_;
    const drop = hf.heightAt(cx, cz) - hf.heightAt(ox, oz);
    return drop > ROADSIDE.drop || turn > ROADSIDE.bend || near(hf, surface, mx, mz, ROADSIDE.waterNear, k => surface.features[k] & FEATURE.WATER)
      || hash(li, run, 7 + side) < ROADSIDE.railChance;
  }
  if (near(hf, surface, mx, mz, 5, k => surface.features[k] & FEATURE.BUILDING)) return false;   // (yards have their own)
  return hash(li * 2 + (side > 0 ? 1 : 0), run, kind === 'fence' ? 3 : 5) < K.chance;
}

const ij = (hf, x, z) => [Math.min(hf.verts - 1, Math.max(0, Math.round(hf.gx(x)))), Math.min(hf.verts - 1, Math.max(0, Math.round(hf.gz(z))))];

// Any sample within r units of (x, z) passing test?
function near(hf, surface, x, z, r, test) {
  const V = hf.verts, [ci, cj] = ij(hf, x, z), q = Math.ceil(r / hf.spacing), st = Math.max(1, q >> 2);
  for (let dj = -q; dj <= q; dj += st) for (let di = -q; di <= q; di += st) {
    const i = ci + di, j = cj + dj;
    if (i < 0 || j < 0 || i >= V || j >= V || di * di + dj * dj > q * q) continue;
    if (test(j * V + i)) return true;
  }
  return false;
}

// Ground a fence post may stand on: on the map, off the road (and every other road), not water, a building lot, a
// cliff, forest or churned ground.
function ok(hf, surface, field, x, z) {
  const h = hf.size / 2 - 1;
  if (Math.abs(x) > h || Math.abs(z) > h) return false;
  const [i, j] = ij(hf, x, z), k = j * hf.verts + i;
  if (field.s[k] > -0.25 || surface.cliff[k] || surface.damage[k] >= ROADSIDE.churned) return false;
  return !(surface.features[k] & (FEATURE.WATER | FEATURE.BUILDING | FEATURE.FOREST | FEATURE.TREES | FEATURE.TRENCH | FEATURE.ZIGZAG));
}

// Is a placed section still standing on the ground as it is now?
export function standing(hf, surface, s) {
  for (const [x, z, y] of [[s.x0, s.z0, s.y0], [s.x1, s.z1, s.y1]]) {
    if (Math.abs(hf.heightAt(x, z) - y) > 0.15) return false;
    const [i, j] = ij(hf, x, z);
    if (surface.damage[j * hf.verts + i] >= ROADSIDE.churned) return false;
  }
  return true;
}
