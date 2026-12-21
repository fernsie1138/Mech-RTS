// Yards round houses (v71): each house on the map gets a fenced yard, a garden shed in a back corner, and a gate on
// the side facing the nearest road; factories get a wire fence round their works. Placed from the map's building
// list alone (map files hold nothing new): the same map always gets the same yards. Fence kinds per house: wooden
// rails, a hedge or a low stone wall (white picket fences removed in v107). Fences are cut where they would cross a road, water, a cliff,
// another building or a neighbour's yard (so neighbours share one fence). Scenery like the roadside fences
// (roadside.js; drawn by roadsideview.js): no obstacle, no cover; blasts knock them down. Pure (no three.js).
import { FEATURE } from '../terrain/surface.js';
import { tileset } from '../config.js';
import { blueprint } from './buildings.js';

export const YARDS = {
  houses: ['house', 'house2', 'house3', 'house4', 'house5', 'house6', 'storey2', 'storey3', 'storey4', 'storey5'],
  works: ['factory'],
  margin: [3, 5],       // yard beyond the walls at the sides and front (random per house)
  back: [5.5, 8],          // ... and behind (room for the shed)
  worksMargin: 4,
  seg: 2.2,                 // fence section length (at most)
  gate: 2.6,                // gap in the front fence
  roadNear: 30,             // look this far for a road to face
  kinds: ['rails', 'hedge', 'stone'],
  dryKinds: ['rails', 'stone'],   // Moonscape (v96): no hedges
  shedChance: 0.85,
};

function hash(a, b, c) {
  let h = (Math.round(a * 100) * 374761393 + Math.round(b * 100) * 668265263 + c * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// Yard rectangles: [{ def, x, z, c, s (rotation), x0, x1, z0, z1 (local extent), front: 'x0'|'x1'|'z0'|'z1', kind, works }].
export function yardRects(hf, surface, defs, field) {
  const out = [];
  for (const def of defs) {
    const works = YARDS.works.includes(def.type);
    if (!works && !YARDS.houses.includes(def.type)) continue;
    let fp;
    try { fp = blueprint(def).footprint; } catch { continue; }
    const c = Math.cos(def.rot || 0), s = Math.sin(def.rot || 0);
    const m = YARDS.margin, b = YARDS.back, r = k => hash(def.x, def.z, k);
    const side = works ? YARDS.worksMargin : m[0] + (m[1] - m[0]) * r(1), front = works ? YARDS.worksMargin : m[0] + (m[1] - m[0]) * r(2);
    const back = works ? YARDS.worksMargin : b[0] + (b[1] - b[0]) * r(3);
    // The front faces the nearest road (or the house's local +z when there is none near).
    let fx = 0, fz = 1;
    const road = field ? nearestRoad(hf, field, def.x, def.z, YARDS.roadNear) : null;
    if (road) { const dx = road.x - def.x, dz = road.z - def.z; fx = dx * c - dz * s; fz = dx * s + dz * c; }
    const faceX = Math.abs(fx) > Math.abs(fz), pos = faceX ? fx > 0 : fz > 0;
    const ext = { x0: -fp.hw - side, x1: fp.hw + side, z0: -fp.hd - side, z1: fp.hd + side };
    const fk = faceX ? (pos ? 'x1' : 'x0') : (pos ? 'z1' : 'z0'), bk = { x0: 'x1', x1: 'x0', z0: 'z1', z1: 'z0' }[fk];
    ext[fk] = (fk.endsWith('1') ? 1 : -1) * ((faceX ? fp.hw : fp.hd) + front);
    ext[bk] = (bk.endsWith('1') ? 1 : -1) * ((faceX ? fp.hw : fp.hd) + back);
    // A house near the road: pull the front fence back off the road and its verge (not closer than 1.2 to the walls).
    if (field) {
      const sg = fk.endsWith('1') ? 1 : -1, wall = faceX ? fp.hw : fp.hd;
      const clear = () => {
        const pts = faceX ? [[ext[fk], ext.z0], [ext[fk], 0], [ext[fk], ext.z1]] : [[ext.x0, ext[fk]], [0, ext[fk]], [ext.x1, ext[fk]]];
        return pts.every(([u, v]) => { const x = def.x + u * c + v * s, z = def.z - u * s + v * c; return sAt(hf, field, x, z) < -0.8; });
      };
      while (!clear() && Math.abs(ext[fk]) - wall > 1.25) ext[fk] -= sg * 0.25;
    }
    out.push({ def, x: def.x, z: def.z, c, s, ...ext, front: fk, back: bk, works, fp,
      kind: works ? 'wire' : yardKind(r(4)) });
  }
  return out;
}

// Local (u, v) of a yard -> world.
const toWorld = (y, u, v) => [y.x + u * y.c + v * y.s, y.z - u * y.s + v * y.c];
// World -> is it inside yard y (shrunk by pad)?
function inside(y, x, z, pad = 0) {
  const dx = x - y.x, dz = z - y.z, u = dx * y.c - dz * y.s, v = dx * y.s + dz * y.c;
  return u > y.x0 + pad && u < y.x1 - pad && v > y.z0 + pad && v < y.z1 - pad;
}

function sAt(hf, field, x, z) {
  const i = Math.min(hf.verts - 1, Math.max(0, Math.round(hf.gx(x)))), j = Math.min(hf.verts - 1, Math.max(0, Math.round(hf.gz(z))));
  return field.s[j * hf.verts + i];
}

function nearestRoad(hf, field, x, z, r) {
  const V = hf.verts, ci = Math.round(hf.gx(x)), cj = Math.round(hf.gz(z)), q = Math.ceil(r / hf.spacing);
  let best = null, bd = Infinity;
  for (let dj = -q; dj <= q; dj += 2) for (let di = -q; di <= q; di += 2) {
    const i = ci + di, j = cj + dj;
    if (i < 0 || j < 0 || i >= V || j >= V) continue;
    const d = di * di + dj * dj;
    if (d < bd && d <= q * q && field.s[j * V + i] > 0 && field.w[j * V + i] >= 0.6) { bd = d; best = { x: hf.wx(i), z: hf.wz(j) }; }
  }
  return best;
}

// Footprints of the map's buildings (to keep fences and sheds off them): [{ def, contains(x, z, pad) }].
export function footprintsOf(defs) {
  const out = [];
  for (const def of defs) {
    let fp;
    try { fp = blueprint(def).footprint; } catch { continue; }
    const c = Math.cos(def.rot || 0), s = Math.sin(def.rot || 0);
    out.push({ def, contains(x, z, pad = 0) {
      const dx = x - def.x, dz = z - def.z, u = dx * c - dz * s, v = dx * s + dz * c;
      return Math.abs(u) < fp.hw + pad && Math.abs(v) < fp.hd + pad;
    } });
  }
  return out;
}

// Fence sections round every yard (same shape as roadside.js sections: { kind, x0, z0, x1, z1, y0, y1 }) and sheds
// ({ x, z, y, rot, w, d, h, tint }).
export function placeYards(hf, surface, defs, field, footprints = footprintsOf(defs)) {
  const yards = yardRects(hf, surface, defs, field), sections = [], sheds = [];
  const V = hf.verts, half = hf.size / 2 - 1;
  const blocked = (x, z, self) => {
    if (Math.abs(x) > half || Math.abs(z) > half) return true;
    const i = Math.round(hf.gx(x)), j = Math.round(hf.gz(z)), k = j * V + i;
    if (field && field.s[k] > -0.4) return true;
    if ((surface.features[k] & (FEATURE.WATER | FEATURE.TRENCH | FEATURE.ZIGZAG)) || surface.cliff[k] || surface.damage[k] >= 0.3) return true;
    for (const f of footprints) if (f !== self.fpw && f.contains(x, z, 0.4)) return true;
    for (const y of yards) if (y !== self && inside(y, x, z, 0.05) && yards.indexOf(y) < yards.indexOf(self)) return true;
    return false;
  };
  for (const y of yards) {
    y.fpw = footprints.find(f => f.def === y.def);
    const edges = { z0: [[y.x0, y.z0], [y.x1, y.z0]], x1: [[y.x1, y.z0], [y.x1, y.z1]], z1: [[y.x1, y.z1], [y.x0, y.z1]], x0: [[y.x0, y.z1], [y.x0, y.z0]] };
    for (const [name, [[ua, va], [ub, vb]]] of Object.entries(edges)) {
      const len = Math.hypot(ub - ua, vb - va), n = Math.max(1, Math.ceil(len / YARDS.seg));
      for (let q = 0; q < n; q++) {
        const t0 = q / n, t1 = (q + 1) / n, tm = (t0 + t1) / 2;
        if (name === y.front && Math.abs(tm - 0.5) * len < YARDS.gate / 2) continue;        // the gate
        const [x0, z0] = toWorld(y, ua + (ub - ua) * t0, va + (vb - va) * t0);
        const [x1, z1] = toWorld(y, ua + (ub - ua) * t1, va + (vb - va) * t1);
        const [xm, zm] = toWorld(y, ua + (ub - ua) * tm, va + (vb - va) * tm);
        if (blocked(x0, z0, y) || blocked(x1, z1, y) || blocked(xm, zm, y)) continue;
        const y0 = hf.heightAt(x0, z0), y1 = hf.heightAt(x1, z1);
        if (Math.abs(y1 - y0) > 1) continue;
        sections.push({ kind: y.kind, x0, z0, x1, z1, y0, y1 });
      }
    }
    // A shed in a back corner (houses), turned with the yard.
    if (y.works || hash(y.x, y.z, 9) > YARDS.shedChance) continue;
    const w = 1.6 + hash(y.x, y.z, 10) * 0.8, d = 1.4 + hash(y.x, y.z, 11) * 0.6, h = 1.5 + hash(y.x, y.z, 12) * 0.4;
    const left = hash(y.x, y.z, 13) < 0.5, bu = y.back[0] === 'x', bsign = y.back.endsWith('1') ? 1 : -1;
    // (along the back fence, in from one side)
    let u, v;
    if (bu) { u = bsign > 0 ? y.x1 - d / 2 - 0.6 : y.x0 + d / 2 + 0.6; v = left ? y.z0 + w / 2 + 0.6 : y.z1 - w / 2 - 0.6; }
    else { v = bsign > 0 ? y.z1 - d / 2 - 0.6 : y.z0 + d / 2 + 0.6; u = left ? y.x0 + w / 2 + 0.6 : y.x1 - w / 2 - 0.6; }
    const [sx, sz] = toWorld(y, u, v);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => toWorld(y, u + a * (bu ? d : w) / 2, v + b * (bu ? w : d) / 2));
    if (corners.some(([cx, cz]) => blocked(cx, cz, y)) || blocked(sx, sz, y)) continue;
    const hs = corners.map(([cx, cz]) => hf.heightAt(cx, cz));
    if (Math.max(...hs) - Math.min(...hs) > 0.8) continue;
    // Roof slopes down toward the back fence.
    // (turned so the shed's back, local -z, faces the back fence; its width w runs along that fence)
    sheds.push({ x: sx, z: sz, y: Math.min(...hs), y0: hf.heightAt(sx, sz), rot: (y.def.rot || 0) + (bu ? (bsign > 0 ? -Math.PI / 2 : Math.PI / 2) : (bsign > 0 ? Math.PI : 0)), w, d, h, tint: hash(y.x, y.z, 14) });
  }
  return { yards, sections, sheds };
}

// A house's fence kind from a random number 0..1 (no hedges on a tile set without plants: Moonscape, v96).
function yardKind(x) { const K = tileset().hedges ? YARDS.kinds : YARDS.dryKinds; return K[Math.floor(x * K.length)]; }
