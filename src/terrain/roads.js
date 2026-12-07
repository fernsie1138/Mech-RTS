// Roads seen as roads (v70). A map paints roads as samples (surface.base === ROAD); this works out, from that paint
// alone, what kind of road each one is and where it runs, so map files need nothing new:
//   s      signed distance to the road's edge in world units, per sample: + inside a road, - outside (to -REACH).
//   w      the half width of the road at or beside each sample (0 far from any road). Its class follows from it:
//          below ROADS.track a dirt track, from ROADS.main a main road, between them a country road.
//   lines  centrelines: [{ pts: [[x, z, w], ...], w (half width), cls, ends: [junction at start?, at end?] }],
//          traced from a thinned road mask, short spurs pruned, smoothed. Used for the centre markings (roadview.js)
//          and the fences and barriers along the roads (roadside.js).
// Pure (no three.js). Computed for the whole map at once (tens of ms); the editor computes it again after a road edit.
import { SURFACE, FEATURE } from './surface.js';

export const ROADS = {
  thin: 0.6,          // half width below which painted road is a stray speck of paint, not a road (no road look)
  track: 1.45,        // half width (units) below which a road is a dirt track
  main: 2.6,          // half width from which a road is a main road (edge lines, crash barriers)
  reach: 5,           // units outside a road that the field covers (verge, ditch, fences)
  widthWindow: 10,    // samples: the half width at a sample is the widest point of road within this many samples
  ditch: { depth: 0.35, from: 0.7, to: 2.4 },   // ditches beside country and main roads: depth, units outside the edge
  smooth: 2,          // centreline smoothing passes
  edgeSmooth: 4,      // blur passes over the edge distance (straighter, rounder road edges than the painted samples)
};

export const ROAD_CLASS = { TRACK: 0, ROAD: 1, MAIN: 2 };
export const roadClass = w => w < ROADS.track ? ROAD_CLASS.TRACK : w >= ROADS.main ? ROAD_CLASS.MAIN : ROAD_CLASS.ROAD;

export class RoadField {
  constructor(hf, surface) {
    this.hf = hf; this.surface = surface;
    const n = hf.verts * hf.verts;
    this.s = new Float32Array(n);
    this.w = new Float32Array(n);
    this.mask = new Uint8Array(n);
    this.lines = [];
    this.version = 0;
    this.compute();
  }

  // Has the road paint changed in this sample rectangle since the field was computed?
  differs(i0, j0, i1, j1) {
    const V = this.hf.verts, B = this.surface.base, M = this.mask;
    i0 = Math.max(0, i0); j0 = Math.max(0, j0); i1 = Math.min(V - 1, i1); j1 = Math.min(V - 1, j1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * V + i;
      if ((B[k] === SURFACE.ROAD ? 1 : 0) !== M[k]) return true;
    }
    return false;
  }

  sAt(i, j) { return this.s[j * this.hf.verts + i]; }
  wAt(i, j) { return this.w[j * this.hf.verts + i]; }

  compute() {
    const V = this.hf.verts, n = V * V, sp = this.hf.spacing, B = this.surface.base, M = this.mask;
    let any = false;
    for (let k = 0; k < n; k++) { M[k] = B[k] === SURFACE.ROAD ? 1 : 0; if (M[k]) any = true; }
    this.version++;
    if (!any) { this.s.fill(-ROADS.reach); this.w.fill(0); this.lines = []; return; }
    // Chamfer distances (in samples) to the nearest sample of the other kind, inside and outside.
    const BIG = 1e6, din = new Float32Array(n), dout = new Float32Array(n);
    for (let k = 0; k < n; k++) { din[k] = M[k] ? BIG : 0; dout[k] = M[k] ? 0 : BIG; }
    chamfer(din, V); chamfer(dout, V);
    const S = this.s, R = ROADS.reach;
    for (let k = 0; k < n; k++) S[k] = M[k] ? (din[k] - 0.5) * sp : Math.max(-R, -(dout[k] - 0.5) * sp);
    const raw = S.slice();                            // (widths from the unblurred distance: blurring lowers the ridge)
    for (let p = 0; p < ROADS.edgeSmooth; p++) blur3(S, V, -R);
    // Half width: the widest point of road near each sample.
    const W = this.w, r = ROADS.widthWindow;
    for (let k = 0; k < n; k++) W[k] = S[k] > -R ? Math.max(0, raw[k]) : 0;
    maxFilter(W, V, r);
    for (let k = 0; k < n; k++) { if (S[k] <= -R) W[k] = 0; else if (W[k] > 0) W[k] += sp * 0.5; }
    this.lines = traceLines(M, raw, V, this.hf, sp);
  }
}

// Two-pass chamfer distance transform (weights 1 and sqrt 2) in place; 0 marks the seeds.
function chamfer(d, V) {
  const D = Math.SQRT2;
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
    const k = j * V + i;
    let v = d[k];
    if (!v) continue;
    if (i > 0) v = Math.min(v, d[k - 1] + 1);
    if (j > 0) {
      v = Math.min(v, d[k - V] + 1);
      if (i > 0) v = Math.min(v, d[k - V - 1] + D);
      if (i < V - 1) v = Math.min(v, d[k - V + 1] + D);
    }
    d[k] = v;
  }
  for (let j = V - 1; j >= 0; j--) for (let i = V - 1; i >= 0; i--) {
    const k = j * V + i;
    let v = d[k];
    if (!v) continue;
    if (i < V - 1) v = Math.min(v, d[k + 1] + 1);
    if (j < V - 1) {
      v = Math.min(v, d[k + V] + 1);
      if (i < V - 1) v = Math.min(v, d[k + V + 1] + D);
      if (i > 0) v = Math.min(v, d[k + V - 1] + D);
    }
    d[k] = v;
  }
}

// [1 2 1] blur in both directions, skipping samples at the floor value (far from roads).
function blur3(a, V, floor) {
  const t = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? t : a, dst = pass ? a : t, step = pass ? V : 1;
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const k = j * V + i, c = src[k];
      if (c <= floor) { dst[k] = c; continue; }
      const p = pass ? j : i;
      const lo = p > 0 ? src[k - step] : c, hi = p < V - 1 ? src[k + step] : c;
      dst[k] = (lo + 2 * c + hi) / 4;
    }
  }
}

// Square max filter of radius r (samples), separable, in place.
function maxFilter(a, V, r) {
  const t = new Float32Array(a.length);
  for (let pass = 0; pass < 2; pass++) {
    const src = pass ? t : a, dst = pass ? a : t;
    for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) {
      const p = pass ? j : i;
      let m = 0;
      const lo = Math.max(0, p - r), hi = Math.min(V - 1, p + r);
      if (pass) { for (let q = lo; q <= hi; q++) { const v = src[q * V + i]; if (v > m) m = v; } }
      else { const row = j * V; for (let q = lo; q <= hi; q++) { const v = src[row + q]; if (v > m) m = v; } }
      dst[j * V + i] = m;
    }
  }
}

// Zhang-Suen thinning of the road mask, then the skeleton traced into polylines between ends and junctions.
function traceLines(M, S, V, hf, sp) {
  const sk = new Uint8Array(M);
  let x0 = V, y0 = V, x1 = 0, y1 = 0;
  for (let j = 0; j < V; j++) for (let i = 0; i < V; i++) if (sk[j * V + i]) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j; }
  x0 = Math.max(1, x0); y0 = Math.max(1, y0); x1 = Math.min(V - 2, x1); y1 = Math.min(V - 2, y1);
  for (let k = 0; k < V; k++) { sk[k] = 0; sk[(V - 1) * V + k] = 0; sk[k * V] = 0; sk[k * V + V - 1] = 0; }
  const nb = (k, o) => sk[k + o];
  const O = [-V, -V + 1, 1, V + 1, V, V - 1, -1, -V - 1];        // P2..P9, clockwise from north
  const del = [];
  for (let changed = true, it = 0; changed && it < 200; it++) {
    changed = false;
    for (let step = 0; step < 2; step++) {
      del.length = 0;
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const k = j * V + i;
        if (!sk[k]) continue;
        let b = 0, a = 0;
        for (let q = 0; q < 8; q++) { const v = nb(k, O[q]); b += v; if (!v && nb(k, O[(q + 1) % 8])) a++; }
        if (b < 2 || b > 6 || a !== 1) continue;
        const p2 = nb(k, O[0]), p4 = nb(k, O[2]), p6 = nb(k, O[4]), p8 = nb(k, O[6]);
        if (step === 0 ? (p2 * p4 * p6 || p4 * p6 * p8) : (p2 * p4 * p8 || p2 * p6 * p8)) continue;
        del.push(k);
      }
      if (del.length) { changed = true; for (const k of del) sk[k] = 0; }
    }
  }
  const deg = k => { let d = 0; for (const o of O) d += sk[k + o]; return d; };
  const node = k => { const d = deg(k); return d !== 2; };
  const seen = new Set();                                         // edges walked: "a,b"
  const lines = [];
  const walk = (start, first) => {
    const path = [start];
    let prev = start, cur = first;
    seen.add(start + ',' + first);
    for (;;) {
      path.push(cur);
      if (node(cur) || cur === start) break;
      let next = -1;
      for (const o of O) { const q = cur + o; if (sk[q] && q !== prev && !path.includes(q, Math.max(0, path.length - 3))) { next = q; break; } }
      if (next < 0) break;
      seen.add(cur + ',' + next);
      prev = cur; cur = next;
    }
    seen.add(cur + ',' + prev);
    return path;
  };
  const starts = [];
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const k = j * V + i; if (sk[k] && node(k)) starts.push(k); }
  for (const a of starts) for (const o of O) {
    const b = a + o;
    if (!sk[b] || seen.has(a + ',' + b)) continue;
    lines.push(walk(a, b));
  }
  // Loops with no node on them.
  for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
    const k = j * V + i;
    if (!sk[k] || node(k)) continue;
    const o = O.find(o => sk[k + o]);
    if (o !== undefined && !seen.has(k + ',' + (k + o)) && !seen.has((k + o) + ',' + k)) lines.push(walk(k, k + o));
  }
  // To world polylines; prune spurs (a free end, shorter than the road is wide), smooth.
  const out = [];
  for (const p of lines) {
    if (p.length < 2) continue;
    const ws = p.map(k => Math.max(0, S[k]) + sp * 0.5).sort((a, b) => a - b), w = ws[ws.length >> 1];
    const da = deg(p[0]), db = deg(p[p.length - 1]);
    const len = (p.length - 1) * sp;
    const free = da <= 1 || db <= 1, junction = da >= 3 || db >= 3;
    if (free && junction && len < 2.2 * w + 1) continue;
    if (len < 1.5 || w < ROADS.thin) continue;
    let pts = p.map(k => { const i = k % V, j = (k - i) / V; return [hf.wx(i), hf.wz(j), Math.max(0, S[k]) + sp * 0.5]; });
    for (let s = 0; s < ROADS.smooth; s++) pts = pts.map((q, i) => {
      if (i === 0 || i === pts.length - 1) return q;
      const a = pts[Math.max(0, i - 2)], b = pts[i - 1], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)];
      return [(a[0] + 2 * b[0] + 2 * q[0] + 2 * c[0] + d[0]) / 8, (a[1] + 2 * b[1] + 2 * q[1] + 2 * c[1] + d[1]) / 8, q[2]];
    });
    out.push({ pts, w, cls: roadClass(w), ends: [da >= 3, db >= 3] });
  }
  return out;
}

// Ditches beside country and main roads (not tracks): ground ROADS.ditch.from..to units outside the edge is lowered
// toward the road's level less depth (deepest in the middle of the band). The road's level is the average of
// the road samples nearby. Only where the ground is about level with the road (not up a cutting); carving again
// changes little (it settles on the same ditch). Not by water or buildings, not on
// cliffs. Returns the changed rectangle or null.
export function carveDitches(hf, surface, field, i0 = 0, j0 = 0, i1 = hf.verts - 1, j1 = hf.verts - 1) {
  const V = hf.verts, sp = hf.spacing, D = ROADS.ditch, S = field.s, W = field.w, F = surface.features, B = surface.base;
  const r = Math.ceil(D.to / sp) + 2;
  i0 = Math.max(0, i0 - r); j0 = Math.max(0, j0 - r); i1 = Math.min(V - 1, i1 + r); j1 = Math.min(V - 1, j1 + r);
  let ch = null;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const k = j * V + i, s = -S[k];
    if (s <= D.from || s >= D.to || W[k] < ROADS.track || B[k] === SURFACE.ROAD) continue;
    if ((F[k] & (FEATURE.WATER | FEATURE.BUILDING)) || surface.cliff[k]) continue;
    // Road level: road samples within reach.
    let sum = 0, cnt = 0, wet = false;
    const q = Math.ceil((D.to + 1) / sp);
    for (let dj = -q; dj <= q; dj++) for (let di = -q; di <= q; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= V || jj >= V) continue;
      const kk = jj * V + ii;
      if (F[kk] & FEATURE.WATER) wet = true;
      if (B[kk] === SURFACE.ROAD && S[kk] < 0.6) { sum += hf.h[kk]; cnt++; }
    }
    if (!cnt || wet) continue;
    const lvl = sum / cnt, t = (s - D.from) / (D.to - D.from), prof = Math.sin(Math.PI * t);
    const target = lvl - D.depth * prof, above = hf.h[k] - lvl;
    // Only beside a road at about its own level: not up a hillside cutting (faded out from 0.15 to 0.5 above it).
    const f = above <= 0.15 ? 1 : above >= 0.5 ? 0 : (0.5 - above) / 0.35;
    if (hf.h[k] > target + 1e-3 && f > 0) {
      hf.h[k] += (target - hf.h[k]) * f;
      if (!ch) ch = { i0: i, j0: j, i1: i, j1: j };
      else { ch.i0 = Math.min(ch.i0, i); ch.j0 = Math.min(ch.j0, j); ch.i1 = Math.max(ch.i1, i); ch.j1 = Math.max(ch.j1, j); }
    }
  }
  return ch;
}
