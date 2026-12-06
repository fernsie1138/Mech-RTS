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

export const SURFACE = { GRASS: 0, DIRT: 1, MUD: 2, ROAD: 3, RUBBLE: 4, DESERT: 5, ROCKY: 6, INDUSTRIAL: 7 };
// Biomes the editor paints over the grass (the ground's base type).
export const BIOMES = [SURFACE.DESERT, SURFACE.ROCKY, SURFACE.INDUSTRIAL];

// Cliffs: slope (rise / run) at which steep ground turns to grey rock and becomes impassable, the slope below which
// a blasted cliff stops being one, and how far (samples) from water or road no cliff forms (river banks, cuttings).
export const CLIFF = { slope: 0.85, keep: 0.6, clearWater: 8, clearRoad: 3 };
// Sharp cliff edges (worked out with the cliffs, unlocked: the editor, a map being shown). Steep ground round a cliff
// is a band from where the slope rises above `gentle` to where it falls below it again; a band wider than `wide`
// units is squeezed into a face `face` units wide about its middle height: the ground above the middle rises to the
// top of the band (a level top edge), the ground below drops to its foot. Cliffs already that sharp are left alone,
// so working them out again changes nothing. `reach`: how far (samples) a band is followed each way; `near`: how
// far (samples) round an edit to look for bands; `minDrop`: bands with less height than this are left as they are.
export const CLIFF_EDGE = { gentle: 0.35, wide: 2.5, face: 0.75, reach: 16, near: 16, minDrop: 1 };

// Feature bits (from the map's feature layer). Trees, water and buildings are drawn from these in later
// milestones; until then they tint the ground so imported maps show their layout.
export const FEATURE = { WATER: 1, FOREST: 2, TREES: 4, BUILDING: 8, TRENCH: 16 };   // TRENCH: dug by Engineers in a match (cover)

// Linear RGB-ish colours (0..1). Tuned by eye; stylised low-poly palette.
const COL = {
  grass:  [0.36, 0.50, 0.22],
  grass2: [0.45, 0.55, 0.25],   // lighter grass variation
  dirt:   [0.47, 0.38, 0.25],
  mud:    [0.30, 0.25, 0.17],
  road:   [0.42, 0.42, 0.40],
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
  bed:    [0.36, 0.33, 0.26],   // riverbed
  lot:    [0.55, 0.50, 0.40],   // building lot (packed earth)
};

const _bw = [0, 0, 0], _bc = [0, 0, 0];
const BASE_COL = [COL.grass, COL.dirt, COL.mud, COL.road, COL.rubble, COL.sand, COL.gravel, COL.slab];

function hash(i, j) {
  let h = (i * 374761393 + j * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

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

  // Is there water or road within the clear distance of sample (i, j)? (No cliffs on river banks or road sides.)
  _nearWaterOrRoad(i, j) {
    const V = this.hf.verts, F = this.features, B = this.base;
    for (const [r, test] of [[CLIFF.clearRoad, k => B[k] === SURFACE.ROAD], [CLIFF.clearWater, k => F[k] & FEATURE.WATER]]) {
      const a0 = Math.max(0, i - r), a1 = Math.min(V - 1, i + r), b0 = Math.max(0, j - r), b1 = Math.min(V - 1, j + r);
      for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) if (test(b * V + a)) return true;
    }
    return false;
  }

  // Work out the cliffs in a sample rectangle (default: everywhere). Once locked (a match), only wears them away.
  // Unlocked, their edges are made sharp first (sharpenCliffs).
  updateCliffs(i0 = 0, j0 = 0, i1 = Infinity, j1 = Infinity) {
    const V = this.hf.verts, C = this.cliff;
    i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(V - 1, i1); j1 = Math.min(V - 1, j1);
    const mark = (a0, b0, a1, b1) => {
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
        const k = j * V + i;
        if (this.cliffsLocked) { if (C[k] && this.slopeAt(i, j) < CLIFF.keep) C[k] = 0; continue; }
        C[k] = this.slopeAt(i, j) > CLIFF.slope && !this._nearWaterOrRoad(i, j) ? 1 : 0;
      }
    };
    if (this.cliffsLocked || this._sharpening) { mark(i0, j0, i1, j1); return; }
    // The cliffs round about first (a band is found from the cliff samples near it), then the edges, then the cliffs
    // again where the ground changed (the height grid's change, below, marks them).
    const n = CLIFF_EDGE.near;
    mark(Math.max(0, i0 - n), Math.max(0, j0 - n), Math.min(V - 1, i1 + n), Math.min(V - 1, j1 + n));
    const r = this.sharpenCliffs(i0, j0, i1, j1);
    if (r) { this._sharpening = true; try { this.hf.changed(r.i0, r.j0, r.i1, r.j1); } finally { this._sharpening = false; } }
  }

  // Make the cliffs' edges sharp in a sample rectangle (CLIFF_EDGE): returns the rectangle that changed, or null.
  sharpenCliffs(i0, j0, i1, j1) {
    const hf = this.hf, V = hf.verts, H = hf.h, C = this.cliff, e = hf.spacing, E = CLIFF_EDGE;
    // Height and slope between samples (bilinear; f, g in samples).
    const at = (f, g) => {
      f = Math.max(0, Math.min(V - 1.001, f)); g = Math.max(0, Math.min(V - 1.001, g));
      const a = Math.floor(f), b = Math.floor(g), u = f - a, v = g - b, k = b * V + a;
      return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + V] * (1 - u) + H[k + V + 1] * u) * v;
    };
    const slope = (f, g) => Math.hypot(at(f + 0.5, g) - at(f - 0.5, g), at(f, g + 0.5) - at(f, g - 0.5)) / e;
    const out = [];
    let ri0 = Infinity, rj0 = Infinity, ri1 = -1, rj1 = -1;
    for (let j = Math.max(1, j0); j <= Math.min(V - 2, j1); j++) for (let i = Math.max(1, i0); i <= Math.min(V - 2, i1); i++) {
      const k = j * V + i, h = H[k];
      const gx = H[k + 1] - H[k - 1], gz = H[k + V] - H[k - V], gl = Math.hypot(gx, gz);
      if (gl / (2 * e) < E.gentle) continue;
      // Follow the steepest way up and down to the ends of the steep band.
      const dx = gx / gl, dz = gz / gl;
      let up = 0, down = 0, steepest = slope(i, j), at0 = 0;
      for (let s = 0.5; s <= E.reach; s += 0.5) { const sl = slope(i + dx * s, j + dz * s); if (sl < E.gentle) break; up = s; if (sl > steepest) { steepest = sl; at0 = s; } }
      for (let s = 0.5; s <= E.reach; s += 0.5) { const sl = slope(i - dx * s, j - dz * s); if (sl < E.gentle) break; down = s; if (sl > steepest) { steepest = sl; at0 = -s; } }
      // (the band has to be a cliff: its steepest point is one, so river banks and road sides are left alone)
      if (!C[Math.round(j + dz * at0) * V + Math.round(i + dx * at0)]) continue;
      const top = at(i + dx * (up + 0.5), j + dz * (up + 0.5)), foot = at(i - dx * (down + 0.5), j - dz * (down + 0.5));
      const width = (up + down + 1) * e;
      if (steepest < CLIFF.slope || width <= E.wide || top - foot < E.minDrop) continue;
      // Squeeze the band into the face: its height across the band, stretched about the middle.
      const t = Math.min(1, Math.max(0, 0.5 + ((h - foot) / (top - foot) - 0.5) * width / E.face));
      out.push(k, foot + (top - foot) * t);
      if (i < ri0) ri0 = i; if (i > ri1) ri1 = i; if (j < rj0) rj0 = j; if (j > rj1) rj1 = j;
    }
    if (!out.length) return null;
    for (let n = 0; n < out.length; n += 2) H[out[n]] = out[n + 1];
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

  // out[3]: how much of it is plain grass (0..1), where the terrain draws the grass photo tiles (chunks.js) instead.
  colorAt(i, j, slope, height, out) {
    const k = this.hf.index(i, j);
    const n = hash(i, j);
    const base = this.base[k];
    const biome = base >= SURFACE.DESERT;
    // The ground itself (under a road: grass; a biome starts as grass and is blended in below).
    let c = BASE_COL[base === SURFACE.ROAD || biome ? SURFACE.GRASS : base];
    let r = c[0], g = c[1], b = c[2];
    let gw = base === SURFACE.GRASS || base === SURFACE.ROAD || biome ? 1 : 0;     // grass left showing
    if (base === SURFACE.GRASS || base === SURFACE.ROAD || biome) {
      const t = hash(i >> 3, j >> 3) * 0.6 + n * 0.4;       // patchy light/dark grass
      r += (COL.grass2[0] - r) * t; g += (COL.grass2[1] - g) * t; b += (COL.grass2[2] - b) * t;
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
    // Roads blend into the land at their edges: a ragged fade over a unit or so, with a dusty verge.
    const rw = base === SURFACE.ROAD || base === SURFACE.GRASS || base === SURFACE.DIRT || biome ? this.roadWeight(i, j) : 0;
    if (rw > 0) {
      const verge = 4 * rw * (1 - rw) * (0.45 + 0.35 * hash(i * 3 + 1, j * 5 + 2));
      r += (COL.dirt[0] - r) * verge; g += (COL.dirt[1] - g) * verge; b += (COL.dirt[2] - b) * verge;
      const x = Math.min(1, Math.max(0, (rw - 0.3 + (n - 0.5) * 0.3) / 0.45)), t = x * x * (3 - 2 * x);
      r += (COL.road[0] - r) * t; g += (COL.road[1] - g) * t; b += (COL.road[2] - b) * t;
      gw *= (1 - verge) * (1 - t);
    }
    const f = this.features[k];
    if (f) {
      const blend = (c, t) => { r += (c[0] - r) * t; g += (c[1] - g) * t; b += (c[2] - b) * t; gw *= 1 - t; };
      if (f & FEATURE.FOREST) blend(COL.forest, 0.75);
      else if (f & FEATURE.TREES) blend(COL.forest, 0.4);
      if (f & FEATURE.BUILDING) blend(COL.lot, 0.6);
      if (f & FEATURE.WATER) blend(COL.bed, 0.85);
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
    }
    const snow = Math.min(1, Math.max(0, (height - 24) / 4)) * (this.cliff[k] ? 0.3 : 1);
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
    out[0] = r * v; out[1] = g * v; out[2] = b * v; out[3] = gw;
    return out;
  }
}
