// Surface paint layers: what the ground looks like at each height sample.
// Pure data (no three.js).
//
// Per sample:
//   base   - painted ground type from the map (grass, dirt, mud, road, rubble)
//   damage - cumulative wear, 0 = pristine. Never decreases: the landscape never heals.
//            0..1 grass/road churns to dirt, 1..3 dirt to torn, cratered earth.
//   scorch - burn marks 0..1, also permanent.
//   char   - grey ash where embers from explosions landed 0..1 (permanent).
//   cliff  - 1 = grey rock cliff, impassable (CLIFF). Found from the slope of the map's own ground: steeper than
//            CLIFF.slope, and not a river bank or road side. Found once when a map is shown (findCliffs); after that,
//            unless unlocked (the editor), craters never make new ones, but a cliff blasted below CLIFF.keep stops being one.
//
// The visible surface is derived from these: grass -> dirt -> scorched/cratered.

import { ROADS } from './roads.js';
import { tileset } from '../config.js';
// The WATER feature bit where rivers hold water; 0 on a dry tile set (Moonscape, v96), whose rivers are canyons: their
// floors look like any other ground, and their walls may be cliffs.
const wetBit = () => tileset().water ? FEATURE.WATER : 0;   // (they import each other; each uses the other's values only inside functions)

export const SURFACE = { GRASS: 0, DIRT: 1, MUD: 2, ROAD: 3, RUBBLE: 4, DESERT: 5, ROCKY: 6, INDUSTRIAL: 7 };
// Biomes the editor paints over the grass (the ground's base type).
export const BIOMES = [SURFACE.DESERT, SURFACE.ROCKY, SURFACE.INDUSTRIAL];

// Cliffs: slope (rise / run) at which steep ground turns to grey rock and becomes impassable, the slope below which
// a blasted cliff stops being one, and how far (samples) from water or road no cliff forms (river banks, cuttings).
export const CLIFF = { slope: 0.85, keep: 0.6, clearWater: 8, clearRoad: 3 };
// Sharp cliff edges (the editor: a Raise or Lower stroke that makes a cliff, Surface.sharpen). Steep ground round a cliff
// is a band from where the slope rises above `gentle` to where it falls below it again; a band wider than `wide`
// units is squeezed into a face `face` units wide about its middle height: the ground above the middle rises to the
// top of the band (a level top edge), the ground below drops to its foot. Cliffs already that sharp are left alone,
// so sharpening again changes nothing. `near`: how far (samples) round an edit bands are reshaped (a band
// reaching further is cut there); `minDrop`: bands with less height than this are left as they are.
export const CLIFF_EDGE = { gentle: 0.35, wide: 2.5, face: 0.75, near: 32, minDrop: 1 };

// Feature bits (from the map's feature layer). Trees, water and buildings are drawn from these in later
// milestones; until then they tint the ground so imported maps show their layout.
export const FEATURE = { WATER: 1, FOREST: 2, TREES: 4, BUILDING: 8, TRENCH: 16, FOXHOLE: 32, ZIGZAG: 64 };   // FOXHOLE: v73, dug by Engineers (cover for Infantry); ZIGZAG: a zig-zag trench (v141, Infantry only)
// TRENCH: dug by Engineers in a match (cover)

// Linear RGB-ish colours (0..1). Tuned by eye; stylised low-poly palette.
const COL = {
  grass:  [0.36, 0.50, 0.22],
  grass2: [0.45, 0.55, 0.25],   // lighter grass variation
  dirt:   [0.47, 0.38, 0.25],
  mud:    [0.30, 0.25, 0.17],
  road:   [0.42, 0.42, 0.40],
  track:  [0.47, 0.39, 0.28],
  rubble: [0.50, 0.47, 0.43],
  torn:   [0.30, 0.24, 0.17],   // heavily cratered earth
  scorch: [0.17, 0.15, 0.13],
  ash:    [0.47, 0.465, 0.45],  // charred by embers: grey
  rock:   [0.46, 0.44, 0.41],
  rock2:  [0.36, 0.35, 0.33],   // darker strata in cliffs
  steep:  [0.40, 0.36, 0.25],   // steep earth (not yet a cliff)
  sand:   [0.80, 0.69, 0.47],   // desert
  sand2:  [0.72, 0.58, 0.38],   // dune shadows
  gravel: [0.52, 0.50, 0.46],   // rocky ground
  stone:  [0.38, 0.37, 0.35],   // stones in it
  slab:   [0.47, 0.47, 0.46],   // industrial concrete
  seam:   [0.30, 0.30, 0.30],   // joints between slabs
  stain:  [0.22, 0.21, 0.20],   // oil stains
  snow:   [0.88, 0.90, 0.92],
  forest: [0.20, 0.33, 0.14],   // forest floor
  bare:   [0.50, 0.42, 0.30],   // bare earth patches
  outcrop:[0.60, 0.51, 0.39],   // rock that isn't a cliff (walkable): warm, never a cliff's grey
  bed:    [0.36, 0.33, 0.26],   // riverbed
  lot:    [0.55, 0.50, 0.40],   // building lot (packed earth)
};

const _bw = [0, 0, 0], _bc = [0, 0, 0];
const BASE_COL = [COL.grass, COL.dirt, COL.mud, COL.road, COL.rubble, COL.sand, COL.gravel, COL.slab];
const PLAIN = [COL.grass, COL.grass2];

function hash(i, j) {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
// Smooth value noise over a grid of `scale` samples (0..1), two octaves; `salt` picks an unrelated pattern.
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
export function fbm(i, j, scale, salt = 0) {
  return 0.65 * vnoise(i / scale + salt * 31.7, j / scale - salt * 17.3) + 0.35 * vnoise(i / scale * 2.3 - salt * 9.1, j / scale * 2.3 + salt * 5.9);
}
const smooth01 = x => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// The natural look of open ground (v69): bare patches of earth, rock on steep slopes (more and more of it toward a
// cliff, so a hillside turns gradually into a cliff face) and scattered rocky outcrops, and snow only on high ground.
// Rock that isn't a cliff can be walked on: it is drawn with the same rock photos as cliffs, but warmer and lighter.
export const GROUND = {
  bareScale: 22, bareFrom: 0.6, bareWidth: 0.14, bareMax: 0.8,          // bare earth patches (scale in samples)
  rockSlope: [0.4, 0.85], rockScale: 10,                                // rock on slopes: from, to (a cliff)
  outcropScale: 30, outcropFrom: 0.72, outcropWidth: 0.1,               // rocky outcrops on the flat
  snowFrom: 27, snowWidth: 5,                                           // snow: height where it starts, fade
};

export class Surface {
  constructor(hf) {
    this.hf = hf;
    const n = hf.verts * hf.verts;
    this.base = new Uint8Array(n);
    this.damage = new Float32Array(n);
    this.scorch = new Float32Array(n);
    this.char = new Float32Array(n);
    this.features = new Uint8Array(n);
    this.cliff = new Uint8Array(n);
    this.cliffsLocked = true;              // false in the editor: cliffs follow every edit (view setMap)
    this.listeners = [];
    this.roads = null;                     // RoadField (roads.js), set when the map is shown (view setMap)
    // Cliffs follow the ground: they come first among the height grid's listeners, so the terrain and the nav
    // grid see them up to date.
    hf.onChange((i0, j0, i1, j1) => this.updateCliffs(i0 - 1, j0 - 1, i1 + 1, j1 + 1));
  }

  // Slope (rise / run) at sample (i, j), as the terrain mesh works it out.
  slopeAt(i, j) {
    const hf = this.hf, V = hf.verts, H = hf.h, e = hf.spacing;
    const im = i > 0 ? i - 1 : i, ip = i < V - 1 ? i + 1 : i, jm = j > 0 ? j - 1 : j, jp = j < V - 1 ? j + 1 : j;
    const dx = (H[j * V + ip] - H[j * V + im]) / ((ip - im) * e || 1);
    const dz = (H[jp * V + i] - H[jm * V + i]) / ((jp - jm) * e || 1);
    return Math.hypot(dx, dz);
  }

  // _nearWaterOrRoad for every sample of a rectangle at once (box counts from running sums): a function (i, j).
  _clearMask(i0, j0, i1, j1) {
    const V = this.hf.verts, F = this.features, B = this.base, w = i1 - i0 + 1, n = w * (j1 - j0 + 1);
    const near = new Uint8Array(n);
    for (const [r, test] of [[CLIFF.clearRoad, k => B[k] === SURFACE.ROAD], [CLIFF.clearWater, k => F[k] & wetBit()]]) {
      const a0 = Math.max(0, i0 - r), b0 = Math.max(0, j0 - r), a1 = Math.min(V - 1, i1 + r), b1 = Math.min(V - 1, j1 + r);
      const W = a1 - a0 + 2, P = new Int32Array(W * (b1 - b0 + 2));      // P[(b+1)*W + (a+1)]: count in [a0..a, b0..b]
      for (let b = b0; b <= b1; b++) {
        let row = 0;
        for (let a = a0; a <= a1; a++) {
          if (test(b * V + a)) row++;
          P[(b - b0 + 1) * W + (a - a0 + 1)] = P[(b - b0) * W + (a - a0 + 1)] + row;
        }
      }
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x0 = Math.max(a0, i - r) - a0, x1 = Math.min(a1, i + r) - a0 + 1, y0 = Math.max(b0, j - r) - b0, y1 = Math.min(b1, j + r) - b0 + 1;
        if (P[y1 * W + x1] - P[y0 * W + x1] - P[y1 * W + x0] + P[y0 * W + x0] > 0) near[(j - j0) * w + (i - i0)] = 1;
      }
    }
    return (i, j) => near[(j - j0) * w + (i - i0)] === 1;
  }

  // Is there water or road within the clear distance of sample (i, j)? (No cliffs on river banks or road sides.)
  _nearWaterOrRoad(i, j) {
    const V = this.hf.verts, F = this.features, B = this.base;
    for (const [r, test] of [[CLIFF.clearRoad, k => B[k] === SURFACE.ROAD], [CLIFF.clearWater, k => F[k] & wetBit()]]) {
      const a0 = Math.max(0, i - r), a1 = Math.min(V - 1, i + r), b0 = Math.max(0, j - r), b1 = Math.min(V - 1, j + r);
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) if (test(b * V + a)) return true;
    }
    return false;
  }

  // Work out the cliffs in a sample rectangle (default: everywhere). Once locked (a match), only wears them away.
  updateCliffs(i0 = 0, j0 = 0, i1 = Infinity, j1 = Infinity) {
    const V = this.hf.verts, C = this.cliff;
    i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(V - 1, i1); j1 = Math.min(V - 1, j1);
    const mark = (a0, b0, a1, b1) => {
      const clear = this.cliffsLocked ? null : this._clearMask(a0, b0, a1, b1);
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
        const k = j * V + i;
        if (this.cliffsLocked) { if (C[k] && this.slopeAt(i, j) < CLIFF.keep) C[k] = 0; continue; }
        C[k] = this.slopeAt(i, j) > CLIFF.slope && !clear(i, j) ? 1 : 0;
      }
    };
    mark(i0, j0, i1, j1);
  }

  // The editor, at the end of a Raise or Lower stroke over a sample rectangle: give the cliffs it touched sharp edges
  // (sharpenCliffs) and update everything that follows the ground. Returns the rectangle that changed, or null.
  sharpen(i0, j0, i1, j1) {
    if (this.cliffsLocked) return null;
    const V = this.hf.verts, n = CLIFF_EDGE.near;
    this.updateCliffs(i0 - n, j0 - n, i1 + n, j1 + n);
    const r = this.sharpenCliffs(i0 - n, j0 - n, i1 + n, j1 + n, { i0, j0, i1, j1 });
    if (r) this.hf.changed(r.i0, r.j0, r.i1, r.j1);
    return r;
  }

  // Make the cliffs' edges sharp in a sample rectangle (CLIFF_EDGE): returns the rectangle that changed, or null.
  // Steep ground (slope >= gentle, not by water or a road) forms bands; a band holding a cliff is reshaped. Every
  // band sample finds its distance to the band's top edge and its foot, and their heights (distance fields grown
  // from the edges, so neighbours agree), and its height across the band is stretched about the middle.
  // touch: only bands with a sample in this rectangle are reshaped (the edit); default: all.
  sharpenCliffs(i0, j0, i1, j1, touch = null) {
    const hf = this.hf, V = hf.verts, H = hf.h, C = this.cliff, e = hf.spacing, E = CLIFF_EDGE;
    i0 = Math.max(1, i0); j0 = Math.max(1, j0); i1 = Math.min(V - 2, i1); j1 = Math.min(V - 2, j1);
    if (i0 > i1 || j0 > j1) return null;
    const w = i1 - i0 + 1, n = w * (j1 - j0 + 1), K = (i, j) => (j - j0) * w + (i - i0);
    // 1. The steep band samples.
    const S = new Uint8Array(n), clear = this._clearMask(i0, j0, i1, j1);
    let any = false;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * V + i;
      if (Math.hypot(H[k + 1] - H[k - 1], H[k + V] - H[k - V]) / (2 * e) >= E.gentle && !clear(i, j)) { S[K(i, j)] = 1; any = true; }
    }
    if (!any) return null;
    // 2. Bands (connected) that hold a cliff.
    const lab = new Int32Array(n).fill(-1), keep = [], stack = [];
    for (let q0 = 0; q0 < n; q0++) {
      if (!S[q0] || lab[q0] >= 0) continue;
      const id = keep.length; let cliff = false, hit = !touch;
      lab[q0] = id; stack.push(q0);
      while (stack.length) {
        const q = stack.pop(), i = q % w + i0, j = Math.floor(q / w) + j0;
        if (C[j * V + i]) cliff = true;
        if (!hit && i >= touch.i0 && i <= touch.i1 && j >= touch.j0 && j <= touch.j1) hit = true;
        if (i < i1 && S[q + 1] && lab[q + 1] < 0) { lab[q + 1] = id; stack.push(q + 1); }
        if (i > i0 && S[q - 1] && lab[q - 1] < 0) { lab[q - 1] = id; stack.push(q - 1); }
        if (j < j1 && S[q + w] && lab[q + w] < 0) { lab[q + w] = id; stack.push(q + w); }
        if (j > j0 && S[q - w] && lab[q - w] < 0) { lab[q - w] = id; stack.push(q - w); }
      }
      keep.push(cliff && hit);
    }
    if (!keep.some(Boolean)) return null;
    // (each band's highest and lowest samples: a raised bump with no level top still has a top edge, its peak)
    const hi = new Int32Array(keep.length).fill(-1), lo = new Int32Array(keep.length).fill(-1);
    for (let q = 0; q < n; q++) {
      if (!S[q]) continue;
      const id = lab[q], k = (Math.floor(q / w) + j0) * V + q % w + i0;
      if (hi[id] < 0 || H[k] > H[hi[id]]) hi[id] = k;
      if (lo[id] < 0 || H[k] < H[lo[id]]) lo[id] = k;
    }
    // 3. Distance to the top edge and to the foot (and their heights), grown through the band from the samples
    //    just outside it: above the band (higher than the band beside them) or below it.
    const grow = upper => {
      const D = new Float32Array(n).fill(Infinity), Hs = new Float32Array(n);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const q = K(i, j);
        if (S[q]) continue;
        let s = 0, c = 0;
        for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
          if (a < i0 || a > i1 || b < j0 || b > j1 || !S[K(a, b)]) continue;
          s += H[b * V + a]; c++;
        }
        if (c && (H[j * V + i] > s / c) === upper) { D[q] = 0; Hs[q] = H[j * V + i]; }
      }
      for (const k of upper ? hi : lo) if (k >= 0) { const q = K(k % V, Math.floor(k / V)); D[q] = 0; Hs[q] = H[k]; }
      // (two rounds of a chamfer pass each way, neighbours as flat offsets: this is the hot loop of a brush dab)
      const R2 = Math.SQRT2, hgt = j1 - j0 + 1;
      for (let round = 0; round < 2; round++) for (const dir of [1, -1]) {
        const di = [-dir, -dir, 0, dir], dj = [0, -dir, -dir, -dir], dd = [1, R2, 1, R2], off = di.map((x, m) => x + dj[m] * w);
        for (let jj = 0; jj < hgt; jj++) {
          const y = dir > 0 ? jj : hgt - 1 - jj;
          for (let ii = 0; ii < w; ii++) {
            const x = dir > 0 ? ii : w - 1 - ii, q = y * w + x;
            if (!S[q]) continue;
            let best = D[q], hb = Hs[q];
            for (let m = 0; m < 4; m++) {
              const xa = x + di[m], yb = y + dj[m];
              if (xa < 0 || xa >= w || yb < 0 || yb >= hgt) continue;
              const r = q + off[m], v = D[r] + dd[m];
              if (v < best) { best = v; hb = Hs[r]; }
            }
            D[q] = best; Hs[q] = hb;
          }
        }
      }
      return [D, Hs];
    };
    const [DU, HU] = grow(true), [DL, HL] = grow(false);
    // 4. Across the band (0 at the foot, 1 at the top edge), its width, top and foot heights: smoothed within the
    //    band, so bumps and dips in the old slope can't make spikes or holes once stretched.
    const T = new Float32Array(n), W = new Float32Array(n), TOP = new Float32Array(n), FOOT = new Float32Array(n), ok = new Uint8Array(n);
    for (let q = 0; q < n; q++) {
      if (!S[q] || !keep[lab[q]] || DU[q] === Infinity || DL[q] === Infinity) continue;
      ok[q] = 1; T[q] = DL[q] / (DL[q] + DU[q]); W[q] = (DL[q] + DU[q]) * e; TOP[q] = HU[q]; FOOT[q] = HL[q];
    }
    const F = [W, TOP, FOOT, T], tmp = F.map(() => new Float32Array(n)), hgt = j1 - j0 + 1;
    for (let it = 0; it < 3; it++) {
      for (let q = 0; q < n; q++) {
        if (!ok[q]) continue;
        const i = q % w, j = (q - i) / w;
        let s0 = 0, s1 = 0, s2 = 0, s3 = 0, c = 0;
        for (let b = Math.max(0, j - 1); b <= Math.min(hgt - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(w - 1, i + 1); a++) {
          const r = b * w + a;
          if (!ok[r]) continue;
          s0 += W[r]; s1 += TOP[r]; s2 += FOOT[r]; s3 += T[r]; c++;
        }
        tmp[0][q] = s0 / c; tmp[1][q] = s1 / c; tmp[2][q] = s2 / c; tmp[3][q] = s3 / c;
      }
      for (let q = 0; q < n; q++) if (ok[q]) for (let f = 0; f < 4; f++) F[f][q] = tmp[f][q];
    }
    // 5. Squeeze each band into a face `face` wide about its middle.
    const out = [];
    let ri0 = Infinity, rj0 = Infinity, ri1 = -1, rj1 = -1;
    for (let q = 0; q < n; q++) {
      if (!ok[q] || TOP[q] - FOOT[q] < E.minDrop || W[q] <= E.wide) continue;
      const i = q % w + i0, j = Math.floor(q / w) + j0, k = j * V + i;
      const t = Math.min(1, Math.max(0, 0.5 + (T[q] - 0.5) * W[q] / E.face)), v = FOOT[q] + (TOP[q] - FOOT[q]) * t;
      if (v === H[k]) continue;
      out.push(k, v);
      if (i < ri0) ri0 = i; if (i > ri1) ri1 = i; if (j < rj0) rj0 = j; if (j > rj1) rj1 = j;
    }
    if (!out.length) return null;
    for (let m = 0; m < out.length; m += 2) H[out[m]] = out[m + 1];
    // 6. (A safety net: a sample left standing up or sunk down on its own, among the reshaped ones, goes to its
    //    neighbours' middle.)
    ri0 = Math.max(1, ri0 - 1); rj0 = Math.max(1, rj0 - 1); ri1 = Math.min(V - 2, ri1 + 1); rj1 = Math.min(V - 2, rj1 + 1);
    const nb = [0, 0, 0, 0];
    for (let pass = 0; pass < 2; pass++) for (let j = rj0; j <= rj1; j++) for (let i = ri0; i <= ri1; i++) {
      const k = j * V + i;
      nb[0] = H[k - 1]; nb[1] = H[k + 1]; nb[2] = H[k - V]; nb[3] = H[k + V]; nb.sort((a, b) => a - b);
      if (H[k] > nb[3] + 1 || H[k] < nb[0] - 1) H[k] = (nb[1] + nb[2]) / 2;
    }
    return { i0: ri0, j0: rj0, i1: ri1, j1: rj1 };
  }
  // Fix the cliffs as they are now (start of a match). findCliffs: work them out afresh (unlocked), e.g. after a reset.
  lockCliffs() { this.cliffsLocked = true; }
  findCliffs() { const l = this.cliffsLocked; this.cliffsLocked = false; this.updateCliffs(); this.cliffsLocked = l; }
  // Is world point (x, z) on a cliff?
  cliffAt(x, z) { const hf = this.hf; return this.cliff[hf.index(Math.round(hf.gx(x)), Math.round(hf.gz(z)))] === 1; }

  onChange(fn) { this.listeners.push(fn); }
  changed(i0, j0, i1, j1) { for (const fn of this.listeners) fn(i0, j0, i1, j1); }

  // Paint a base type in a circle (used by map generation, later by the editor).
  paint(x, z, radius, type) {
    const hf = this.hf, { i0, i1, j0, j1 } = hf.rect(x, z, radius);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (Math.hypot(hf.wx(i) - x, hf.wz(j) - z) <= radius) this.base[hf.index(i, j)] = type;
    }
    this.changed(i0, j0, i1, j1);
  }

  // Clear everything (before loading a map).
  clear() { this.base.fill(0); this.damage.fill(0); this.scorch.fill(0); this.char.fill(0); this.features.fill(0); this.cliff.fill(0); }

  // An ember landing at (x, z): a small patch of grey ash, ragged at the edge.
  charSpot(x, z, radius, amount) {
    const hf = this.hf, { i0, i1, j0, j1 } = hf.rect(x, z, radius);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(hf.wx(i) - x, hf.wz(j) - z) / radius;
      if (d >= 1) continue;
      const k = hf.index(i, j), f = (1 - d * d) * (0.6 + 0.8 * hash(i * 7, j * 3));
      this.char[k] = Math.min(1, this.char[k] + amount * f);
    }
    this.changed(i0, j0, i1, j1);
  }

  // Blast wear around (x, z). `amount` adds to damage at the centre, `burn` to scorch; both fall off to the edge.
  wear(x, z, radius, amount, burn) {
    const hf = this.hf, { i0, i1, j0, j1 } = hf.rect(x, z, radius);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(hf.wx(i) - x, hf.wz(j) - z) / radius;
      if (d >= 1) continue;
      const f = 1 - d * d;
      const k = hf.index(i, j);
      this.damage[k] += amount * f;
      // Scorch is strongest in the middle and noisy at the edge.
      const s = burn * f * (0.75 + 0.5 * hash(i, j));
      this.scorch[k] = Math.min(1, this.scorch[k] + s);
    }
    this.changed(i0, j0, i1, j1);
  }

  // Road gives a movement bonus only where it is still intact.
  roadIntact(x, z) {
    const hf = this.hf;
    const k = hf.index(Math.round(hf.gx(x)), Math.round(hf.gz(z)));
    return this.base[k] === SURFACE.ROAD && this.damage[k] < 0.5;
  }

  // How much of a road's own look (roads.js, the terrain shader) survives at sample k (0..1): worn by damage and
  // scorch, none under water, on rubble or on a cliff.
  roadLook(k) {
    if ((this.features[k] & wetBit()) || this.base[k] === SURFACE.RUBBLE || this.cliff[k]) return 0;
    return Math.max(0, 1 - this.damage[k] * 1.3) * (1 - this.scorch[k] * 0.7);
  }

  // Colour of sample k. `slope` (rise/run) and `height` let steep ground show rock and peaks show snow.
  // How much road is round sample (i, j): 0..1, weighted toward the middle of a 7 x 7 patch. 1 deep in a road,
  // about 0.5 on its edge, fading to 0 three samples (1.5 units) off it.
  roadWeight(i, j) {
    const V = this.hf.verts, B = this.base;
    let w = 0, sum = 0;
    for (let dj = -3; dj <= 3; dj++) {
      const jj = j + dj;
      if (jj < 0 || jj >= V) continue;
      for (let di = -3; di <= 3; di++) {
        const ii = i + di;
        if (ii < 0 || ii >= V) continue;
        const f = 4 - Math.max(Math.abs(di), Math.abs(dj));       // 4 in the middle, 1 at the rim
        sum += f;
        if (B[jj * V + ii] === SURFACE.ROAD) w += f;
      }
    }
    return sum ? w / sum : 0;
  }

  // How much of each biome is round sample (i, j): weights (0..1) for desert, rocky and industrial over a 5 x 5
  // patch, heavier in the middle, so biome edges blend over a unit or so. Null when there is none nearby.
  biomeWeights(i, j, out) {
    const V = this.hf.verts, B = this.base;
    let sum = 0, any = false;
    out[0] = out[1] = out[2] = 0;
    for (let dj = -2; dj <= 2; dj++) {
      const jj = j + dj;
      if (jj < 0 || jj >= V) continue;
      for (let di = -2; di <= 2; di++) {
        const ii = i + di;
        if (ii < 0 || ii >= V) continue;
        const f = 3 - Math.max(Math.abs(di), Math.abs(dj)), t = B[jj * V + ii];
        sum += f;
        if (t >= SURFACE.DESERT && t <= SURFACE.INDUSTRIAL) { out[t - SURFACE.DESERT] += f; any = true; }
      }
    }
    if (!any) return null;
    out[0] /= sum; out[1] /= sum; out[2] /= sum;
    return out;
  }

  // The colour of a biome at sample (i, j), with its pattern (dunes, stones, concrete slabs).
  biomeColor(type, i, j, out) {
    const n = hash(i * 5 + 3, j * 7 + 1);
    const mix = (a, b, t) => { out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t; out[2] = a[2] + (b[2] - a[2]) * t; };
    const over = (c, t) => { out[0] += (c[0] - out[0]) * t; out[1] += (c[1] - out[1]) * t; out[2] += (c[2] - out[2]) * t; };
    if (type === SURFACE.DESERT) {
      // Dune ripples: long waves, bent by patchy noise.
      const w = Math.sin(i * 0.33 + j * 0.11 + hash(i >> 4, j >> 4) * 5 + hash(i >> 2, j >> 2) * 1.2);
      mix(COL.sand, COL.sand2, Math.max(0, w) * 0.55 + n * 0.12);
    } else if (type === SURFACE.ROCKY) {
      mix(COL.gravel, COL.steep, hash(i >> 3, j >> 3) * 0.35);
      const st = hash(i >> 1, j >> 1);
      if (st > 0.72) over(COL.stone, 0.55 + 0.4 * n);
      else if (st < 0.08) over(COL.rock, 0.5);
    } else {
      // Concrete slabs 3 units across, each a slightly different shade, with dark joints and oil stains.
      const si = Math.floor(i / 6), sj = Math.floor(j / 6);
      mix(COL.slab, COL.road, hash(si + 17, sj + 5) * 0.6);
      if (i % 6 === 0 || j % 6 === 0) over(COL.seam, 0.55);
      if (hash(i >> 2, j >> 2) > 0.9) over(COL.stain, 0.45 + 0.3 * n);
    }
    return out;
  }

  // How much walkable rock shows at sample (i, j) (0..1; 0 on a cliff, which is drawn as cliff): on steep slopes,
  // patchy, more of it the steeper; and outcrops on open ground. Only on grass, plain dirt and the rocky biome, not
  // on roads, water or building lots.
  rockWeight(i, j, slope = this.slopeAt(i, j)) {
    const k = this.hf.index(i, j), base = this.base[k], f = this.features[k];
    if (this.cliff[k]) return 0;
    const plain = base === SURFACE.GRASS && !(f & (wetBit() | FEATURE.BUILDING));
    if (!(plain || (base === SURFACE.DIRT && !f) || base === SURFACE.ROCKY)) return 0;
    const rn = fbm(i, j, GROUND.rockScale, 2), [s0, s1] = GROUND.rockSlope;
    const rk = Math.min(1, smooth01((slope - s0) / (s1 - s0)) * (0.45 + 0.9 * rn));
    const crop = smooth01((fbm(i, j, GROUND.outcropScale, 3) - GROUND.outcropFrom) / GROUND.outcropWidth) * smooth01((rn - 0.3) / 0.3);
    return Math.max(rk, crop * 0.95) * (1 - this.roadWeight(i, j));
  }

  // out[3]: how much of it is plain grass (0..1), where the terrain draws the grass photo tiles (chunks.js) instead.
  // out[4]: how much walkable rock shows (0..1; the rock photos, warmer than a cliff's).
  colorAt(i, j, slope, height, out) {
    const k = this.hf.index(i, j);
    const n = hash(i, j);
    const base = this.base[k];
    const biome = base >= SURFACE.DESERT;
    // The ground itself (under a road: grass; a biome starts as grass and is blended in below).
    // (A tile set's own plain ground, v102: the Desert's sand rather than green where its photo tiles fade out.)
    const own = tileset().ground2 || PLAIN;
    let c = base === SURFACE.GRASS || base === SURFACE.ROAD || biome ? own[0] : BASE_COL[base];
    let r = c[0], g = c[1], b = c[2];
    let gw = base === SURFACE.GRASS || base === SURFACE.ROAD || biome ? 1 : 0;     // grass left showing
    if (base === SURFACE.GRASS || base === SURFACE.ROAD || biome) {
      const t = hash(i >> 3, j >> 3) * 0.6 + n * 0.4;       // patchy light/dark grass
      r += (own[1][0] - r) * t; g += (own[1][1] - g) * t; b += (own[1][2] - b) * t;
    }
    // Biomes painted over the grass (desert, rocky, industrial), blended at their edges.
    if (base === SURFACE.GRASS || base === SURFACE.ROAD || biome) {
      const w = this.biomeWeights(i, j, _bw);
      if (w) {
        let tw = 0, br = 0, bg = 0, bb = 0;
        for (let t = 0; t < 3; t++) {
          if (!w[t]) continue;
          // The middle sample's own biome counts fully at the centre of a patch; edges fade into the grass.
          const bc = this.biomeColor(SURFACE.DESERT + t, i, j, _bc);
          br += bc[0] * w[t]; bg += bc[1] * w[t]; bb += bc[2] * w[t]; tw += w[t];
        }
        // Sharpen the fade a little (a ragged edge rather than a wide smear).
        const e = Math.min(1, Math.max(0, (tw - 0.25 + (n - 0.5) * 0.25) / 0.5)), s = e * e * (3 - 2 * e);
        r += (br / tw - r) * s; g += (bg / tw - g) * s; b += (bb / tw - b) * s;
        gw *= 1 - s;
      }
    }
    // Bare patches of earth on open grass.
    const plain = base === SURFACE.GRASS && !(this.features[k] & (wetBit() | FEATURE.BUILDING));
    if (plain) {
      // (ragged edges: a finer noise breaks the outline, and grass shows through in tufts)
      const bn = fbm(i, j, GROUND.bareScale, 1) + (fbm(i, j, 4, 5) - 0.5) * 0.22;
      const bare = smooth01((bn - GROUND.bareFrom) / GROUND.bareWidth) * GROUND.bareMax * (0.7 + 0.45 * n);
      if (bare > 0) {
        const dk = fbm(i, j, 7, 6) * 0.6;                   // darker, damper earth here and there
        const cr = COL.bare[0] + (COL.mud[0] - COL.bare[0]) * dk, cg = COL.bare[1] + (COL.mud[1] - COL.bare[1]) * dk, cb = COL.bare[2] + (COL.mud[2] - COL.bare[2]) * dk;
        r += (cr - r) * bare; g += (cg - g) * bare; b += (cb - b) * bare; gw *= 1 - bare;
      }
    }
    // Roads blend into the land at their edges: a ragged fade over a unit or so, with a dusty verge.
    const rw = base === SURFACE.ROAD || base === SURFACE.GRASS || base === SURFACE.DIRT || biome ? this.roadWeight(i, j) : 0;
    if (rw > 0) {
      const verge = 4 * rw * (1 - rw) * (0.45 + 0.35 * hash(i * 3 + 1, j * 5 + 2));
      r += (COL.dirt[0] - r) * verge; g += (COL.dirt[1] - g) * verge; b += (COL.dirt[2] - b) * verge;
      const x = Math.min(1, Math.max(0, (rw - 0.3 + (n - 0.5) * 0.3) / 0.45)), t = x * x * (3 - 2 * x);
      // (a dirt track is earth, not grey; roads.js says which roads are tracks)
      const rw2 = this.roads ? this.roads.w[k] : ROADS.track, rc = rw2 < ROADS.track ? COL.track : COL.road;
      r += (rc[0] - r) * t; g += (rc[1] - g) * t; b += (rc[2] - b) * t;
      gw *= (1 - verge) * (1 - t);
    }
    const f = this.features[k];
    let rock = 0;
    if (f) {
      const blend = (c, t) => { r += (c[0] - r) * t; g += (c[1] - g) * t; b += (c[2] - b) * t; gw *= 1 - t; };
      if (f & FEATURE.FOREST) blend(COL.forest, 0.75);
      else if (f & FEATURE.TREES) blend(COL.forest, 0.4);
      if (f & FEATURE.BUILDING) blend(COL.lot, 0.6);
      if (f & wetBit()) blend(COL.bed, 0.85);
    }
    // Cliffs are grey rock with darker strata; they and only they are impassable. Steep ground that isn't a cliff
    // shows bare earth instead, so grey always means "can't climb this".
    if (this.cliff[k]) {
      const t = 0.5 + 0.5 * Math.sin(height * 2.3 + hash(i >> 2, j >> 2) * 2);
      const cr = COL.rock[0] + (COL.rock2[0] - COL.rock[0]) * t * 0.7, cg = COL.rock[1] + (COL.rock2[1] - COL.rock[1]) * t * 0.7, cb = COL.rock[2] + (COL.rock2[2] - COL.rock[2]) * t * 0.7;
      r += (cr - r) * 0.95; g += (cg - g) * 0.95; b += (cb - b) * 0.95;
      gw = 0;
    } else {
      const st = Math.min(1, Math.max(0, (slope - 0.45) / 0.4)) * 0.55;
      if (st > 0) { r += (COL.steep[0] - r) * st; g += (COL.steep[1] - g) * st; b += (COL.steep[2] - b) * st; gw *= 1 - st; }
      // Rock: on steep slopes, patchy, more of it the steeper (all rock at a cliff's slope); and outcrops on open
      // ground. Not on roads, water or building lots.
      const rk = this.rockWeight(i, j, slope);
      if (rk > 0) { r += (COL.outcrop[0] - r) * rk; g += (COL.outcrop[1] - g) * rk; b += (COL.outcrop[2] - b) * rk; gw *= 1 - rk; rock = rk; }
    }
    const snow = !tileset().snow ? 0 : smooth01((height - GROUND.snowFrom - 4 * fbm(i, j, 14, 4)) / GROUND.snowWidth) * (this.cliff[k] ? 0.3 : 1) * (1 - smooth01((slope - 0.6) / 0.4) * 0.6);
    rock *= 1 - snow;
    if (snow > 0) { r += (COL.snow[0] - r) * snow; g += (COL.snow[1] - g) * snow; b += (COL.snow[2] - b) * snow; gw *= 1 - snow; }

    // Wear: toward dirt, then torn earth.
    const d = this.damage[k];
    if (d > 0) {
      const t1 = Math.min(1, d);
      r += (COL.dirt[0] - r) * t1; g += (COL.dirt[1] - g) * t1; b += (COL.dirt[2] - b) * t1;
      gw *= 1 - t1;
      if (d > 1) {
        const t2 = Math.min(1, (d - 1) / 2);
        r += (COL.torn[0] - r) * t2; g += (COL.torn[1] - g) * t2; b += (COL.torn[2] - b) * t2;
      }
    }
    const a = this.char[k];
    if (a > 0) {
      const t = Math.min(1, a) * 0.9;
      r += (COL.ash[0] - r) * t; g += (COL.ash[1] - g) * t; b += (COL.ash[2] - b) * t;
      gw *= 1 - t;
    }
    const s = this.scorch[k];
    if (s > 0) {
      const t = s * 0.8;
      r += (COL.scorch[0] - r) * t; g += (COL.scorch[1] - g) * t; b += (COL.scorch[2] - b) * t;
      gw *= 1 - t;
    }
    const v = 0.93 + n * 0.14;                                // per-sample brightness noise
    out[0] = r * v; out[1] = g * v; out[2] = b * v; out[3] = gw; out[4] = rock * (1 - Math.min(1, d)) * (1 - Math.min(1, s * 1.5));
    return out;
  }
}
