// Random layout (v75): the editor's New -> Random layout. A random map (maps/random.js: hills, mountains, ridges,
// mesas, the HQs and capture points) with everything else on it, all at random:
//   rivers    a meandering river across the map between the HQs, in a valley of its own (so its water lies flat),
//             and on bigger maps a lake or two;
//   roads     a main road from HQ to HQ, country roads to the capture points and towns, dirt tracks to farms,
//             industry and the spaceport; routed round steep ground (A* on a coarse grid), bridges where they
//             cross water (world/buildings.js autoBridges), ditches beside the paved ones;
//   towns     houses and towers along the roads (each gets a yard, world/yards.js), a factory, now and then a bunker;
//   farms     a field (wheat, corn, vegetables, orchard, vineyard, greenhouses...), a farmyard (barn, silos or a
//             paddock) and a farmhouse, out in the open (world/farms.js);
//   industry  a yard of gas tanks, a crane, crates and a factory on industrial ground;
//   spaceport a large landing pad with a ship on it, and a gantry, fuel depot, radar and the like round it;
//   biomes    desert and rocky patches;
// then the forests grow round all of it (random.js). Every map can still be crossed (random.js checks, bridges
// included). Pure (no three.js, no DOM).
import { SURFACE, FEATURE } from '../terrain/surface.js';
import { RoadField, carveDitches } from '../terrain/roads.js';
import { Water } from '../terrain/water.js';
import { blueprint, flattenFootprint, autoBridges, planLink } from '../world/buildings.js';
import { LINKS } from '../world/industrial.js';
import { PAD_TOP, INFRA, SPACECRAFT } from '../world/infrastructure.js';
import { FARM_FIELDS, FARM_YARDS } from '../world/farms.js';
import { tileset } from '../config.js';
import { randomMap, smoothstep } from './random.js';

export const LAYOUT = {
  river: { depth: 3, halfWidth: [4, 6], valley: 34, wall: 0.32, wobble: 0.35, ragged: 1.6 },   // (wobble: width change along it; ragged: edge noise, units)
  road: { main: 3.0, country: 2.0, track: 1.1, cell: 4 },
  houses: { gap: 11, back: 4 },
};

// The Industrial set (v138, world/industrial.js): a town is built in it now and then (more often on the dry tile sets).
const IND_HOUSES = [['ihouse1', 3], ['ihouse2', 2], ['ihouse3', 2], ['ihouse4', 1], ['ihouse5', 2], ['iblock2', 1.6], ['iblock3', 0.7], ['iblock4', 0.35]];
const IND_TOWN = { wet: 0.35, dry: 0.55, link: 0.55, linkNear: 26 };
const HOUSES = [['house', 3], ['house2', 2], ['house3', 2], ['house4', 1], ['house5', 2], ['house6', 1], ['storey2', 2], ['storey3', 1.2], ['storey4', 0.6], ['storey5', 0.3]];
const weighted = (R, list) => { let t = R() * list.reduce((a, [, w]) => a + w, 0); for (const [v, w] of list) if ((t -= w) <= 0) return v; return list[0][0]; };

function layout(ctx) {
  const { hf, surface, R, rand, noise, P, E, caps, keep, half, hx, k, size } = ctx;   // (hx: half the width played, v104)
  const V = hf.verts, N = V * V, h = hf.h, F = surface.features, B = surface.base;
  const clear = new Uint8Array(N);                 // no trees here (roads, water, buildings and round them)
  const buildings = [];                            // placed defs (bridges added at the end)
  const placed = [];                               // { x, z, r } of every building, for spacing
  const idx = (x, z) => hf.index(Math.max(0, Math.min(V - 1, Math.round(hf.gx(x)))), Math.max(0, Math.min(V - 1, Math.round(hf.gz(z)))));
  const inMap = (x, z, m = 0) => Math.abs(x) < hx - m && Math.abs(z) < half - m;
  const wet = (x, z) => !!(F[idx(x, z)] & FEATURE.WATER);
  const markClear = (x, z, r) => { const { i0, i1, j0, j1 } = hf.rect(x, z, r); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(hf.wx(i) - x, hf.wz(j) - z) <= r) clear[j * V + i] = 1; };
  const dir = { x: E.x - P.x, z: E.z - P.z }, dPE = Math.hypot(dir.x, dir.z); dir.x /= dPE; dir.z /= dPE;
  const meta = { layout: { rivers: 0, lakes: 0, roads: 0, towns: 0, houses: 0, farms: 0, industry: 0, spaceport: 0, industrialTowns: 0, links: 0 } };
  // Style choices (v138: Frontier or Industrial towns, links) from their own numbers, so the rest of the layout
  // made from R stays as it was for a seed.
  let s2 = (Math.floor(Math.abs(P.x * 7919 + P.z * 104729 + E.x * 1299709 + E.z * 15485863 + size * 31)) % 2147483646) + 1;
  const S = () => { s2 = (s2 * 16807) % 2147483647; return s2 / 2147483647; };
  const ys = new Map();                            // building def -> its base height once levelled (for links)

  // ---------- rivers ----------
  // A path across the map, roughly square to the line between the HQs, meandering; clear of the HQs and points.
  const nRivers = size < 256 ? (R() < 0.5 ? 1 : 0) : size >= 512 ? 1 + (R() < 0.5 ? 1 : 0) : (R() < 0.8 ? 1 : 0);
  const rivers = [];
  for (let r = 0, tries = 0; rivers.length < nRivers && tries < 30; tries++) {
    const a = Math.atan2(dir.z, dir.x) + Math.PI / 2 + rand(-0.45, 0.45), ux = Math.cos(a), uz = Math.sin(a);
    const t0 = rand(-0.22, 0.22) * dPE + (rivers.length ? (R() < 0.5 ? -1 : 1) * dPE * 0.3 : 0);
    const cx = (P.x + E.x) / 2 + dir.x * t0, cz = (P.z + E.z) / 2 + dir.z * t0, W = rand(...LAYOUT.river.halfWidth), s = rand(0, 1000);
    const pts = [];
    for (let t = -half * 1.6; t <= half * 1.6; t += 4) {
      const off = noise((t + s) / 70, s / 70, 3) * 26 * Math.sqrt(k) + noise((t - s) / 16, s, 2) * 4;
      const x = cx + ux * t + dir.x * off, z = cz + uz * t + dir.z * off;
      if (inMap(x, z, -12)) pts.push({ x, z });
    }
    if (pts.length < 8) continue;
    const far = (o, m) => pts.every(p => Math.hypot(p.x - o.x, p.z - o.z) > m);
    if (!keep.every(o => far(o, o.r + W + 10)) || !rivers.every(rv => rv.pts.every(p => far(p, 40)))) continue;
    rivers.push({ pts, W, s: s / 10 });
  }
  // Lakes: a round pond or two in open ground (medium and large maps).
  const lakes = [];
  for (let tries = 0; lakes.length < (size >= 512 ? 2 : size >= 256 ? (R() < 0.5 ? 1 : 0) : 0) && tries < 40; tries++) {
    const l = { x: rand(-hx + 30, hx - 30), z: rand(-half + 30, half - 30), r: rand(6, 12) };
    if (keep.every(o => Math.hypot(o.x - l.x, o.z - l.z) > o.r + l.r + 14) && rivers.every(rv => rv.pts.every(p => Math.hypot(p.x - l.x, p.z - l.z) > l.r + 30))) lakes.push(l);
  }
  // Distance from each sample to a polyline (rasterised segment by segment, within `reach`); with `T`, also how far
  // along the line its nearest point lies (world units), so a river can change as it goes.
  const distField = (pts, reach, T = null) => {
    const D = new Float32Array(N).fill(Infinity);
    for (let n = 0, run = 0; n + 1 < pts.length; n++) {
      const a = pts[n], b = pts[n + 1], dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1, len = Math.sqrt(L2);
      const { i0, i1, j0, j1 } = hf.rect((a.x + b.x) / 2, (a.z + b.z) / 2, len / 2 + reach);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = hf.wx(i), z = hf.wz(j), t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / L2));
        const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t), q = j * V + i;
        if (d < D[q]) { D[q] = d; if (T) T[q] = run + t * len; }
      }
      run += len;
    }
    return D;
  };
  const sm01 = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
  // (Moonscape, v96: dry canyons instead, deeper, their walls steep enough to be cliffs; lakes are dry basins)
  const riverDepth = tileset().water ? LAYOUT.river.depth : tileset().canyonDepth;
  const RV = LAYOUT.river, dry = !tileset().water;
  for (const rv of rivers) {
    const T = new Float32Array(N), D = distField(rv.pts, rv.W * (1 + RV.wobble) + RV.valley + RV.ragged, T), W = rv.W, s = rv.s;
    // The valley floor: low ground along the river (its 20th percentile), so the water lies flat all the way.
    const along = rv.pts.filter(p => inMap(p.x, p.z, 4)).map(p => hf.heightAt(p.x, p.z)).sort((a, b) => a - b);
    const L = along.length ? along[Math.floor(along.length * 0.2)] : 0;
    for (let q = 0; q < N; q++) {
      if (D[q] === Infinity) continue;
      const x = hf.wx(q % V), z = hf.wz((q - q % V) / V), t = T[q];
      // Natural banks (v139): the width swells and narrows along the river, the edge is ragged (noise on the
      // distance), and the grade changes from stretch to stretch: gentle shelving banks, steep cut banks, and
      // (canyons) stepped ledges, with broken rock on the slopes.
      const Wq = W * (1 + RV.wobble * noise(t / 30 + s, s * 0.37, 2));
      const d = D[q] + RV.ragged * (noise(x / 7 + s, z / 7, 3) + 0.45 * noise(x / 2.3, z / 2.3 + s, 2));
      const g = sm01(0.5 + 1.4 * noise(t / 46 - s, s * 0.71 + 5, 2));        // 0 gentle .. 1 steep
      // Valley walls rise from the bank (RV.wall a unit, steeper on steep stretches), blended back into the land.
      const wall = L + Math.max(0, d - Wq) * RV.wall * (0.55 + 0.9 * g), w = 1 - smoothstep(RV.valley * 0.55, RV.valley, d - Wq);
      if (h[q] > wall) h[q] += (wall - h[q]) * w;
      else if (d < Wq * 1.4) h[q] += (Math.max(h[q], L) - h[q]) * (1 - sm01((d - Wq) / (Wq * 0.4)));   // (low ground beside it: banks at the floor)
      // The channel: full depth in the middle, out to a bank as wide as the grade asks.
      const inner = Wq * 0.6, bank = Wq * 0.3 + (1 - g) * Math.max(Wq * 0.7, riverDepth * 1.9 - Wq * 0.3);
      let u = (d - inner) / bank;
      // Ledges on a canyon's steeper stretches: two flat-ish steps on the way down.
      if (dry && u > 0 && u < 1 && noise(t / 38 + s * 1.3, 2.5, 2) > 0.1) { const v = u * 2, f = v - Math.floor(v); u = (Math.floor(v) + sm01((f - 0.45) / 0.55)) / 2; }
      const prof = u <= 0 ? 1 : u >= 1 ? 0 : 1 - (sm01(u) * (0.35 + 0.65 * g) + u * (0.65 - 0.65 * g));
      if (prof > 0) {
        // Broken ground on the slope (not at the water's edge or on the floor, so the water still lies flat).
        const rough = u > 0.4 && u < 1 ? Math.sin(Math.PI * u) * noise(x / 2.6 - s, z / 2.6, 2) * riverDepth * 0.12 * (0.4 + g) : 0;
        const floor = dry && u <= 0 ? noise(x / 5, z / 5 - s, 2) * 0.35 : 0;
        h[q] = Math.min(h[q], Math.max(hf.bedrock, L - riverDepth * prof + rough + floor));
      }
      if (prof > 0.4) F[q] = (F[q] | FEATURE.WATER) & ~(FEATURE.FOREST | FEATURE.TREES);
      if (d < inner + bank + 2) clear[q] = 1;
    }
    meta.layout.rivers++;
  }
  for (const l of lakes) {
    const { i0, i1, j0, j1 } = hf.rect(l.x, l.z, l.r + 10);
    let lo = Infinity;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.hypot(hf.wx(i) - l.x, hf.wz(j) - l.z) < l.r + 4) lo = Math.min(lo, h[j * V + i]);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      // (v139: a ragged shore, and shores that shelve gently on one side and drop steeply on another)
      const x = hf.wx(i), z = hf.wz(j), q = j * V + i;
      const d = Math.hypot(x - l.x, z - l.z) * (1 + 0.2 * noise(x / 8, z / 8, 3)) + 1.2 * noise(x / 2.4, z / 2.4 + l.r, 2);
      const g = sm01(0.5 + 1.4 * noise(Math.atan2(z - l.z, x - l.x) * 1.3 + l.x, l.z, 2));
      const bank = 1 - sm01((d - l.r) / (5 + 8 * (1 - g)));
      if (h[q] > lo) h[q] += (lo - h[q]) * bank;
      const p = 1 - sm01((d - l.r * 0.65) / (l.r * (0.25 + 0.4 * (1 - g))));
      if (p > 0) h[q] = Math.min(h[q], Math.max(hf.bedrock, lo - 2.5 * (riverDepth / LAYOUT.river.depth) * p));
      if (d < l.r * 0.92) F[q] = (F[q] | FEATURE.WATER) & ~(FEATURE.FOREST | FEATURE.TREES);
      if (d < l.r + 2) clear[q] = 1;
    }
    meta.layout.lakes++;
  }

  // ---------- roads ----------
  // A* on a coarse grid (LAYOUT.road.cell): cheap on level ground, dear up slopes and across water, and round the HQs.
  const C = LAYOUT.road.cell, n = Math.round(size / C), cellX = c => -half + (c + 0.5) * C;
  const H = new Float32Array(n * n), Wt = new Uint8Array(n * n), onRoad = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { H[j * n + i] = hf.heightAt(cellX(i), cellX(j)); Wt[j * n + i] = wet(cellX(i), cellX(j)) ? 1 : 0; }
  const cellOf = (x, z) => Math.max(0, Math.min(n - 1, Math.floor((z + half) / C))) * n + Math.max(0, Math.min(n - 1, Math.floor((x + half) / C)));
  const hqNear = (x, z) => [P, E].some(o => Math.hypot(o.x - x, o.z - z) < 16);
  const route = (from, toCells) => {
    const s = cellOf(from.x, from.z), g = new Float32Array(n * n).fill(Infinity), prev = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n);
    const heap = [[0, s]]; g[s] = 0;
    const push = (f, c) => { heap.push([f, c]); let a = heap.length - 1; while (a > 0) { const p = (a - 1) >> 1; if (heap[p][0] <= heap[a][0]) break; [heap[p], heap[a]] = [heap[a], heap[p]]; a = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let a = 0; for (;;) { const l = 2 * a + 1, r = l + 1; let m = a; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === a) break; [heap[m], heap[a]] = [heap[a], heap[m]]; a = m; } } return top; };
    const goal = toCells.target, tx = toCells.x, tz = toCells.z;
    while (heap.length) {
      const [, c] = pop();
      if (done[c]) continue;
      done[c] = 1;
      if (goal(c)) { const out = []; for (let q = c; q >= 0; q = prev[q]) out.push(q); return out.reverse(); }
      const ci = c % n, cj = (c - ci) / n;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = ci + di, b = cj + dj;
        if (a < 1 || b < 1 || a >= n - 1 || b >= n - 1 || Math.abs(cellX(a)) > hx - C) continue;   // (on the map: a Long map's strip)
        const q = b * n + a, len = Math.hypot(di, dj) * C, grade = Math.abs(H[q] - H[c]) / len;
        let cost = len * (1 + 14 * grade + (grade > 0.45 ? 60 : 0)) + (Wt[q] ? 45 : 0) + (hqNear(cellX(a), cellX(b)) ? 400 : 0);
        if (onRoad[q]) cost *= 0.55;                                     // (join the roads already there)
        const ng = g[c] + cost;
        if (ng < g[q]) { g[q] = ng; prev[q] = c; push(ng + (tx === undefined ? 0 : Math.hypot(cellX(a) - tx, cellX(b) - tz)), q); }
      }
    }
    return null;
  };
  const roads = [];                                // { pts, radius }
  const smooth = pts => {
    let p = pts;
    for (let it = 0; it < 3; it++) { const q = [p[0]]; for (let a = 0; a + 1 < p.length; a++) { const A = p[a], Bp = p[a + 1]; q.push({ x: A.x * 0.75 + Bp.x * 0.25, z: A.z * 0.75 + Bp.z * 0.25 }, { x: A.x * 0.25 + Bp.x * 0.75, z: A.z * 0.25 + Bp.z * 0.75 }); } q.push(p[p.length - 1]); p = q; }
    return p;
  };
  const addRoad = (cells, radius, from, to) => {
    if (!cells || cells.length < 2) return null;
    let pts = cells.map(c => ({ x: cellX(c % n), z: cellX(Math.floor(c / n)) }));
    if (from) pts[0] = from;
    if (to) pts.push(to);
    pts = smooth(pts);
    for (const c of cells) onRoad[c] = 1;
    const r = { pts, radius };
    roads.push(r);
    return r;
  };
  // In front of each HQ (toward the other), where its road starts.
  const gate = (o, t) => { const dx = t.x - o.x, dz = t.z - o.z, d = Math.hypot(dx, dz) || 1; return { x: o.x + dx / d * 21, z: o.z + dz / d * 21 }; };
  const gP = gate(P, E), gE = gate(E, P);
  const toPoint = p => { const c = cellOf(p.x, p.z); return { target: q => q === c, x: p.x, z: p.z }; };
  const toNetwork = () => ({ target: q => onRoad[q] === 1 });
  addRoad(route(gP, toPoint(gE)), LAYOUT.road.main, gP, gE);
  for (const c of caps) if (!onRoad[cellOf(c.x, c.z)]) addRoad(route(c, toNetwork()), LAYOUT.road.country, c, null);
  // Towns: on the roads, away from the HQs and points; more on bigger maps.
  const nTowns = size < 256 ? 1 : size >= 512 ? 4 + Math.floor(R() * 3) : 2 + Math.floor(R() * 2);
  const towns = [];
  const roadPts = () => roads.flatMap(r => r.pts.map(p => ({ ...p, r })));
  for (let tries = 0; towns.length < nTowns && tries < 80; tries++) {
    // A spot near a road, or (for every other town) somewhere new, joined to the roads by a country road.
    let c;
    if (towns.length % 2 === 0 || tries > 60) { const rp = roadPts(); c = rp[Math.floor(R() * rp.length)]; c = c && { x: c.x + rand(-12, 12), z: c.z + rand(-12, 12) }; }
    else c = { x: rand(-hx + 30, hx - 30), z: rand(-half + 30, half - 30) };
    if (!c || !inMap(c.x, c.z, 26 * Math.min(1, k)) || wet(c.x, c.z) || hf.slopeAt(c.x, c.z) > 0.3) continue;
    if (!keep.every(o => Math.hypot(o.x - c.x, o.z - c.z) > o.r + 22 * Math.min(1, k)) || !towns.every(t => Math.hypot(t.x - c.x, t.z - c.z) > 70 * Math.min(1, k))) continue;
    if (!onRoad[cellOf(c.x, c.z)]) addRoad(route(c, toNetwork()), LAYOUT.road.country, c, null);
    // A street through it.
    const a = rand(0, Math.PI), L = rand(18, 32), s0 = { x: c.x - Math.cos(a) * L, z: c.z - Math.sin(a) * L }, s1 = { x: c.x + Math.cos(a) * L, z: c.z + Math.sin(a) * L };
    if (inMap(s0.x, s0.z, 10) && inMap(s1.x, s1.z, 10) && !wet(s0.x, s0.z) && !wet(s1.x, s1.z)) roads.push({ pts: smooth([s0, c, s1]), radius: LAYOUT.road.country, street: true });
    towns.push({ ...c, r: rand(28, 42) * Math.min(1, 0.4 + 0.6 * k) });
  }
  meta.layout.towns = towns.length;

  // Free ground for a building: on the map, dry, not on a road, gentle, clear of the kept spots and other buildings.
  const roadMask = () => { const m = new Uint8Array(N); for (let q = 0; q < N; q++) if (B[q] === SURFACE.ROAD) m[q] = 1; return m; };
  let roadsDone = null;
  const fits = (def, gapToo = 3, rough = 2.6) => {
    const fp = blueprint(def).footprint, rr = Math.hypot(fp.hw, fp.hd), c = Math.cos(def.rot || 0), s = Math.sin(def.rot || 0);
    if (!inMap(def.x, def.z, rr + 4)) return false;
    if (!keep.every(o => Math.hypot(o.x - def.x, o.z - def.z) > o.r + rr + 2)) return false;
    if (placed.some(p => Math.hypot(p.x - def.x, p.z - def.z) < p.r + rr + gapToo)) return false;
    let lo = Infinity, hi = -Infinity;
    for (let u = -1; u <= 1; u += 0.5) for (let v = -1; v <= 1; v += 0.5) {
      const lx = u * (fp.hw + 1.5), lz = v * (fp.hd + 1.5), x = def.x + lx * c + lz * s, z = def.z - lx * s + lz * c, q = idx(x, z);
      if ((F[q] & FEATURE.WATER) || (roadsDone ? roadsDone[q] : B[q] === SURFACE.ROAD)) return false;
      const y = h[q]; lo = Math.min(lo, y); hi = Math.max(hi, y);
    }
    return hi - lo < rough;
  };
  const place = (def, margin = 3) => {
    const fp = blueprint(def).footprint, rr = Math.hypot(fp.hw, fp.hd);
    const y = def.type === 'bridge' ? null : flattenFootprint(hf, def, margin);
    if (y !== null) ys.set(def, y);
    buildings.push(def);
    placed.push({ x: def.x, z: def.z, r: rr });
    markClear(def.x, def.z, rr + 4);
    meta.layout.houses += /^(house|storey|ihouse|iblock)/.test(def.type) ? 1 : 0;
    return y;
  };
  // Join some of these buildings to their neighbours with catwalks, conduits and pipe gantries (v138): each pair
  // nearer than maxD, by chance, if the line between them crosses no other building and the decks fit.
  const footIn = (d, x, z, pad) => { const fp = blueprint(d).footprint, c = Math.cos(d.rot || 0), s = Math.sin(d.rot || 0), dx = x - d.x, dz = z - d.z;
    return Math.abs(dx * c - dz * s) < fp.hw + pad && Math.abs(dx * s + dz * c) < fp.hd + pad; };
  const linkUp = (defs, maxD, chance, kinds = LINKS) => {
    const done = new Set();
    for (const a of defs) for (const b of defs) {
      if (a === b || done.has(b) || !ys.has(a) || !ys.has(b) || Math.hypot(a.x - b.x, a.z - b.z) > maxD || S() > chance) continue;
      const def = planLink(hf, kinds[Math.floor(S() * kinds.length)], { ...a, y: ys.get(a) }, { ...b, y: ys.get(b) });
      if (def.error || def.legs.some(h => h > 9)) continue;
      const ux = Math.cos(def.rot), uz = -Math.sin(def.rot);
      let clearLine = true;
      for (let t = -def.len / 2; t <= def.len / 2 && clearLine; t += 1) {
        const x = def.x + ux * t, z = def.z + uz * t;
        if (buildings.some(o => o !== a && o !== b && o.type !== 'bridge' && Math.hypot(o.x - x, o.z - z) < 40 && footIn(o, x, z, 0.8))) clearLine = false;
      }
      if (!clearLine) continue;
      buildings.push(def); meta.layout.links++; done.add(a);
    }
  };

  // Farms, industry and the spaceport: their spots first (so a track can reach them), built after the roads.
  const open = (r, away = 30) => {
    for (let tries = 0; tries < 150; tries++) {
      const c = { x: rand(-hx + r + 10, hx - r - 10), z: rand(-half + r + 10, half - r - 10) };
      if (wet(c.x, c.z) || hf.slopeAt(c.x, c.z) > 0.2) continue;
      if (!keep.every(o => Math.hypot(o.x - c.x, o.z - c.z) > o.r + r + away * 0.5) || !towns.every(t => Math.hypot(t.x - c.x, t.z - c.z) > t.r + r + 10)) continue;
      if (rivers.some(rv => rv.pts.some(p => Math.hypot(p.x - c.x, p.z - c.z) < r + rv.W + 6)) || lakes.some(l => Math.hypot(l.x - c.x, l.z - c.z) < l.r + r + 6)) continue;
      if (sites.some(s => Math.hypot(s.x - c.x, s.z - c.z) < s.r + r + 12)) continue;
      return c;
    }
    return null;
  };
  const sites = [];
  const spaceport = size >= 512 || (size >= 256 && R() < 0.6) ? (size >= 512 ? open(30, 60) : open(22, 12)) : null;
  if (spaceport) sites.push({ ...spaceport, r: 30, kind: 'spaceport' });
  for (let m = 0, want = size < 256 ? 0 : size >= 512 ? 2 : (R() < 0.6 ? 1 : 0); m < want; m++) { const s = open(20); if (s) sites.push({ ...s, r: 20, kind: 'industry' }); }
  for (let m = 0, want = tileset().farms ? Math.round((2 + R() * 3) * k) : 0; m < want; m++) { const s = open(14, 20); if (s) sites.push({ ...s, r: 14, kind: 'farm' }); }
  for (const s of sites) {
    // A track to the roads, ending at the site's edge.
    const r = s.kind === 'farm' ? LAYOUT.road.track : LAYOUT.road.country, rd = addRoad(route(s, toNetwork()), r, null, null);
    if (rd) rd.pts = rd.pts.filter(p => Math.hypot(p.x - s.x, p.z - s.z) > s.r * 0.9);      // (it stops at the site's edge)
  }

  // Paint the roads: flatten toward the local ground (not over water) and paint; over water just paint (a bridge
  // goes there: autoBridges), with the trees kept back from the edge.
  for (const rd of roads) {
    const before = Float32Array.from(h), rad = rd.radius, Rr = rad * 1.6;
    const pts = [];
    for (let a = 0; a + 1 < rd.pts.length; a++) {
      const A = rd.pts[a], Bp = rd.pts[a + 1], L = Math.hypot(Bp.x - A.x, Bp.z - A.z), m = Math.max(1, Math.ceil(L / 1.2));
      for (let t = 0; t < m; t++) pts.push({ x: A.x + (Bp.x - A.x) * t / m, z: A.z + (Bp.z - A.z) * t / m });
    }
    for (const p of pts) {
      if (!inMap(p.x, p.z, 2)) continue;
      const { i0, i1, j0, j1 } = hf.rect(p.x, p.z, Rr);
      let s = 0, cnt = 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * V + i; if (!(F[q] & FEATURE.WATER)) { s += before[q]; cnt++; } }
      const avg = cnt ? s / cnt : null;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const d = Math.hypot(hf.wx(i) - p.x, hf.wz(j) - p.z), q = j * V + i;
        if (d > Rr + 2) continue;
        if (d < rad + 2.2) clear[q] = 1;
        if (d > Rr) continue;
        if (!(F[q] & FEATURE.WATER) && avg !== null) h[q] += (avg - h[q]) * 0.5 * (1 - sm01((d - rad) / (Rr - rad)));
        if (d < rad) { B[q] = SURFACE.ROAD; F[q] &= ~(FEATURE.FOREST | FEATURE.TREES); }
      }
    }
    meta.layout.roads++;
  }
  roadsDone = roadMask();

  // ---------- towns: houses along the roads ----------
  for (const t of towns) {
    let n0 = buildings.length;
    const ind = S() < (tileset().water ? IND_TOWN.wet : IND_TOWN.dry), list = ind ? IND_HOUSES : HOUSES;
    for (const rd of roads) {
      let walked = rand(0, LAYOUT.houses.gap);
      for (let a = 0; a + 1 < rd.pts.length; a++) {
        const A = rd.pts[a], Bp = rd.pts[a + 1], L = Math.hypot(Bp.x - A.x, Bp.z - A.z) || 1, ux = (Bp.x - A.x) / L, uz = (Bp.z - A.z) / L;
        for (let s = walked; s < L; s += LAYOUT.houses.gap) {
          const x0 = A.x + ux * s, z0 = A.z + uz * s;
          if (Math.hypot(x0 - t.x, z0 - t.z) > t.r) continue;
          for (const side of [-1, 1]) {
            if (R() < 0.2) continue;
            const type = weighted(R, list), fp = blueprint({ type, x: 0, z: 0 }).footprint;
            const rot = Math.atan2(-uz, ux) + (R() < 0.5 ? 0 : Math.PI), off = rd.radius + fp.hd + LAYOUT.houses.back + rand(0, 2);
            const def = { type, x: x0 - uz * side * off, z: z0 + ux * side * off, rot };
            if (fits(def)) place(def);
          }
        }
        walked = Math.max(0, walked - L);
      }
    }
    // A factory on the edge of town, and now and then a bunker.
    for (const [kind, chance] of [['factory', 0.7], ['bunker', 0.35]]) {
      const type = ind && kind === 'factory' ? 'ihall' : kind;
      if (R() > chance) continue;
      for (let tries = 0; tries < 20; tries++) {
        const a = rand(0, Math.PI * 2), d = t.r * rand(0.7, 1.1), def = { type, x: t.x + Math.cos(a) * d, z: t.z + Math.sin(a) * d, rot: Math.round(rand(0, 4)) * Math.PI / 2 };
        if (fits(def, 5)) { place(def); break; }
      }
    }
    if (buildings.length === n0) meta.layout.towns--;
    if (ind && buildings.length > n0) {
      meta.layout.industrialTowns++;
      linkUp(buildings.slice(n0).filter(d => /^(iblock|ihall|ihouse1|ihouse2)/.test(d.type)), IND_TOWN.linkNear, IND_TOWN.link);
    }
  }
  // A bunker by some of the capture points.
  for (const c of caps) {
    if (R() > 0.35) continue;
    for (let tries = 0; tries < 12; tries++) {
      const a = rand(0, Math.PI * 2), d = rand(15, 22), def = { type: 'bunker', x: c.x + Math.cos(a) * d, z: c.z + Math.sin(a) * d, rot: a };
      if (fits(def)) { place(def); break; }
    }
  }

  // ---------- farms, industry, the spaceport ----------
  const near = (s, type, rMin, rMax, rotTo = null) => {
    for (let tries = 0; tries < 24; tries++) {
      const a = rand(0, Math.PI * 2), d = rand(rMin, rMax), x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
      const def = { type, x, z, rot: rotTo === null ? Math.round(rand(0, 8)) * Math.PI / 4 : rotTo };
      if (fits(def, 2)) { place(def); return def; }
    }
    return null;
  };
  const paint = (s, r, type) => {
    const { i0, i1, j0, j1 } = hf.rect(s.x, s.z, r * 1.3);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = hf.wx(i), z = hf.wz(j), q = j * V + i, d = Math.hypot(x - s.x, z - s.z) / r;
      if (d < 0.85 + 0.35 * (noise(x / 5, z / 5, 2) * 0.5 + 0.5) && (B[q] === SURFACE.GRASS || B[q] >= SURFACE.DESERT)) B[q] = type;
    }
  };
  for (const s of sites) {
    if (s.kind === 'farm') {
      // A field in the middle (wheat, corn, vegetables, an orchard, a vineyard...), its farmyard (barn, silos or a
      // paddock) and farmhouse beside it, now and then a second, different field (world/farms.js).
      const field = FARM_FIELDS[Math.floor(R() * FARM_FIELDS.length)];
      const f = near(s, field, 0, 4, Math.round(rand(0, 4)) * Math.PI / 2);
      if (f) {
        meta.layout.farms++;
        near(s, FARM_YARDS[Math.floor(R() * FARM_YARDS.length)], 15, 21, f.rot);
        near(s, weighted(R, [['house', 3], ['house3', 2], ['house5', 2]]), 15, 22);
        if (R() < 0.5) { const other = FARM_FIELDS.filter(t => t !== field); near(s, other[Math.floor(R() * other.length)], 18, 24, f.rot); }
      }
    } else if (s.kind === 'industry') {
      paint(s, s.r, SURFACE.INDUSTRIAL);
      // v138: most industry sites are an Industrial works: a process plant, tanks, a fusion core or hall, joined up.
      const works = S() < 0.65, list = works ? ['itanks', 'iblock2', 'crane', 'crates', 'ireactor', 'fence', R() < 0.5 ? 'ihall' : 'iblock4']
        : ['gastank', 'gastank', 'crane', 'crates', 'crates', 'fence', R() < 0.5 ? 'generator' : 'cargo'];
      const here = [near(s, works ? 'iblock3' : 'factory', 0, 6)];
      for (const type of list) here.push(works ? near(s, type, 13, s.r + 10) : near(s, type, 8, s.r));
      if (works) linkUp(here.filter(d => d && !['crane', 'crates', 'fence'].includes(d.type)), 30, 0.8);
      meta.layout.industry++;
    } else if (s.kind === 'spaceport') {
      paint(s, s.r, SURFACE.INDUSTRIAL);
      // The pad at the spot, or a little off it if a house or the track got there first.
      let pad = null;
      for (let t = 0; t < 24 && !pad; t++) {
        const a = t * 2.4, d = t ? 4 + t * 1.2 : 0, p = { type: 'bigpad', x: s.x + Math.cos(a) * d, z: s.z + Math.sin(a) * d, rot: Math.round(rand(0, 4)) * Math.PI / 2 };
        if (fits(p, 2, 8)) pad = p;
      }
      if (pad) {
        const y = place(pad, 4);
        // A ship on the pad (SPACECRAFT: nose along the pad), and round it the port's buildings.
        buildings.push({ type: SPACECRAFT[Math.floor(R() * SPACECRAFT.length)], x: pad.x, z: pad.z, rot: pad.rot, y: y + PAD_TOP.bigpad });
        for (const type of ['gantry', 'fueldepot', 'radar', 'mast', 'generator', 'cargo'].filter(() => R() < 0.75)) near(s, type, 22, 34);
        const lp = near(s, 'landingpad', 24, 34);
        if (lp && R() < 0.6) buildings.push({ type: R() < 0.5 ? 'lander' : 'shuttle', x: lp.x, z: lp.z, rot: lp.rot, y: hf.heightAt(lp.x, lp.z) + PAD_TOP.landingpad });
        meta.layout.spaceport++;
      }
    }
  }
  // A bio-dome or two out in the country.
  for (let m = 0; m < (size >= 256 ? 1 : 0) + (R() < 0.4 ? 1 : 0); m++) { const s = open(10, 20); if (s) near(s, 'biodome', 0, 3); }
  void INFRA;

  // ---------- biomes: desert and rocky patches ----------
  const desert = R() < 0.45, ds = rand(0, 500);
  for (let q = 0; q < N; q++) {
    if (B[q] !== SURFACE.GRASS || (F[q] & FEATURE.WATER)) continue;
    const i = q % V, j = (q - i) / V, x = hf.wx(i), z = hf.wz(j);
    if (keep.some(o => Math.hypot(o.x - x, o.z - z) < o.r)) continue;
    if (desert && noise((x + ds) / 60, (z - ds) / 60, 3) > 0.32) { B[q] = SURFACE.DESERT; clear[q] = 1; }
    else if (h[q] > 9 && noise((x - ds) / 25, (z + ds) / 25, 2) > 0.1) B[q] = SURFACE.ROCKY;
  }

  // Ditches beside the paved roads, then bridges where the roads cross water.
  carveDitches(hf, surface, new RoadField(hf, surface));
  for (const b of autoBridges(hf, surface, new Water(hf, surface))) buildings.push(b);
  hf.changed(0, 0, V - 1, V - 1); surface.changed(0, 0, V - 1, V - 1);
  return { buildings, clear, meta };
}

// A random map with everything on it. `seed` picks it (the same seed gives the same map); `size` as randomMap.
// `width`: the width played, less than `size` on a Long map (v104).
export function randomLayout(seed = Math.floor(Math.random() * 1e9), name = 'Random layout', size = 256, width = size) {
  return randomMap(seed, name, size, layout, width);
}
