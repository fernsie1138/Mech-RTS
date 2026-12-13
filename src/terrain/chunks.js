// Chunked terrain meshes. Each chunk is one Mesh covering chunkCells x chunkCells cells.
// Changes to the heightfield or surface mark chunks dirty; update() rebuilds at most a few per frame.
// Rebuilds write into the existing vertex buffers (no new geometry), and normals come from the
// global heightfield, so chunk seams stay invisible.
// Detail by distance (v107, TERRAIN_LOD): every chunk keeps its full grid of vertices, but a chunk far from the camera
// is drawn with a coarser index (every 2nd or 4th vertex inside, its edges still at full detail, zipped to the coarse
// inside), so neighbouring chunks at different detail always meet without cracks. Swapping is only an index change
// (the index buffers are shared by every chunk of the same size), so it costs nothing to rebuild.
// Grass is drawn from photo tiles (assets/grass.jpg: ten 256 x 256 tiles from David's sheet, tools/make-grass.mjs):
// each vertex says how much plain grass shows there (aGrass, from Surface.colorAt), and the shader lays the tiles
// over the ground in GRASS.cell-unit cells, a random tile per cell. Four grids of cells offset by half a cell are
// blended, each tile fading out toward its cell's edges, so tiles blend into each other with no visible seams.
// Cliffs are drawn from David's rock photos (assets/cliff.jpg: four 768 x 512 tiles, tools/make-cliff.mjs): each vertex
// says whether it is cliff (aCliff), and the shader projects the tiles onto the ground from the side it faces most
// (from above on the flatter bits), CLIFF_TEX.w x CLIFF_TEX.h-unit cells, a random tile per cell, blended the same way.
import * as THREE from 'three';
import { ROADS } from './roads.js';

export const CLIFF_TEX = { url: 'assets/cliff.jpg', w: 9, h: 6, tiles: 4, cols: 2, rows: 2, tint: 0.95 };
export const GRASS = { url: 'assets/grass.jpg', cell: 10, tiles: 10, cols: 4, rows: 3, sharp: 3.0, tint: 0.92 };

// The grass tiles (loaded once; drawn once they arrive). Off on a software renderer (no graphics chip, e.g. the
// headless test browser), where they would halve the frame rate; ?grass=1 turns them on regardless.
const grassUniforms = { grassMap: { value: null }, grassOn: { value: 0 }, cliffMap: { value: null }, cliffOn: { value: 0 }, groundGrey: { value: 0 } };
// The tile set's ground (v96, TILESETS in config.js): which photo tiles plain ground is drawn with (grass, or the
// Moonscape's regolith), and whether the whole ground (dirt, roads, decals) is drawn in greys.
const groundTex = new Map();
let groundUrl = GRASS.url;
export function setGround(url, grey = false) {
  groundUrl = url || GRASS.url;
  grassUniforms.groundGrey.value = grey ? 1 : 0;
  if (grassUniforms.grassMap.value) { grassUniforms.grassOn.value = 0; grassUniforms.grassMap.value = groundTexture(groundUrl); }
}
function groundTexture(url) {
  let t = groundTex.get(url);
  if (t) { if (t.userData.ready && url === groundUrl) grassUniforms.grassOn.value = grassAllowed ? 1 : 0; return t; }
  t = new THREE.TextureLoader().load(url, () => { t.userData.ready = true; if (url === groundUrl) grassUniforms.grassOn.value = grassAllowed ? 1 : 0; });
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 1;
  groundTex.set(url, t);
  return t;
}
// Road centre markings (roadview.js fills them in: one channel over the whole map).
const blankMarks = new THREE.DataTexture(new Uint8Array(4), 1, 1, THREE.RGBAFormat);
blankMarks.needsUpdate = true;
export const roadUniforms = { roadMarks: { value: blankMarks }, roadSize: { value: 256 } };
let grassAllowed = true;
export function allowGrass(renderer) {
  try {
    if (typeof location !== 'undefined' && new URLSearchParams(location.search).get('grass') === '1') return;
    const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    if (/swiftshader|llvmpipe|software/i.test(String(name))) { grassAllowed = false; grassUniforms.grassOn.value = 0; grassUniforms.cliffOn.value = 0; }
  } catch { /* keep the default */ }
}
function loadGrass() {
  if (grassUniforms.grassMap.value || typeof document === 'undefined') return;
  grassUniforms.grassMap.value = groundTexture(groundUrl);
  const c = new THREE.TextureLoader().load(CLIFF_TEX.url, () => { grassUniforms.cliffOn.value = grassAllowed ? 1 : 0; });
  c.colorSpace = THREE.SRGBColorSpace;
  c.anisotropy = 1;
  grassUniforms.cliffMap.value = c;
}

// The grass shader: patched into the terrain material before anything else (decals and fog draw over it).
// everywhere: the whole surface is grass (the ground beyond the map edge), with no per-vertex weights.
export function patchGrass(material, everywhere = false) {
  loadGrass();
  const G = GRASS;
  material.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, grassUniforms, roadUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${everywhere ? '' : 'attribute float aGrass; attribute float aCliff; attribute float aRock; attribute vec3 aRoad;'} varying vec3 vRoad; varying float vGrass; varying vec2 vGrassXZ; varying float vCliff; varying float vRock; varying vec3 vCliffP;`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvGrass = ${everywhere ? '1.0' : 'aGrass'}; vCliffP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; vGrassXZ = vCliffP.xz; vCliff = ${everywhere ? '0.0' : 'aCliff'}; vRock = ${everywhere ? '0.0' : 'aRock'}; vRoad = ${everywhere ? 'vec3(-9.0, 0.0, 0.0)' : 'aRoad'};`);
    const C = CLIFF_TEX;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D grassMap; uniform float grassOn; varying float vGrass; varying vec2 vGrassXZ;
        uniform sampler2D cliffMap; uniform float cliffOn; varying float vCliff; varying float vRock; varying vec3 vCliffP;
        uniform sampler2D roadMarks; uniform float roadSize; varying vec3 vRoad; uniform float groundGrey;
        // Smooth value noise (for the grain of bare ground).
        float gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float gNoise(vec2 p) {
          vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
          return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }
        // Rock tiles on a plane (p: across, up, in world units), a random tile per cell, cells blended at their edges.
        vec3 cliffTiles(vec2 p, float seed) {
          vec2 q = p / vec2(${C.w.toFixed(1)}, ${C.h.toFixed(1)}), dx = dFdx(q), dy = dFdy(q), sc = vec2(${(0.96 / C.cols).toFixed(5)}, ${(0.96 / C.rows).toFixed(5)});
          vec3 acc = vec3(0.0); float ws = 0.0;
          for (int L = 0; L < 4; L++) {
            vec2 off = vec2(float(L - (L / 2) * 2), float(L / 2)) * 0.5;
            vec2 qq = q + off, cell = floor(qq), f = qq - cell;
            vec2 tri = 1.0 - abs(f * 2.0 - 1.0);
            float w = tri.x * tri.y; w = w * w;
            if (w < 0.01) continue;
            float t = floor(fract(sin(dot(cell + off * 13.0 + seed, vec2(269.5, 183.3))) * 43758.5453) * ${C.tiles.toFixed(1)});
            vec2 tile = vec2(mod(t, ${C.cols.toFixed(1)}), floor(t / ${C.cols.toFixed(1)}));
            vec2 uv = vec2((tile.x + 0.02 + f.x * 0.96) / ${C.cols.toFixed(1)}, 1.0 - (tile.y + 0.02 + (1.0 - f.y) * 0.96) / ${C.rows.toFixed(1)});
            acc += textureGrad(cliffMap, uv, dx * sc * vec2(1.0, -1.0), dy * sc * vec2(1.0, -1.0)).rgb * w;
            ws += w;
          }
          return acc / ws;
        }
        // The rock on a cliff: from the sides it faces (x, z) and from above, weighted by its face's slope.
        vec3 cliffRock(vec3 P) {
          vec3 n = abs(normalize(cross(dFdx(P), dFdy(P))));
          vec3 b = n * n * n * n; b /= (b.x + b.y + b.z);
          vec3 acc = vec3(0.0);
          if (b.x > 0.02) acc += cliffTiles(vec2(P.z, P.y), 1.0) * b.x;
          if (b.z > 0.02) acc += cliffTiles(vec2(P.x, P.y), 2.0) * b.z;
          if (b.y > 0.02) acc += cliffTiles(P.xz * vec2(1.0, ${(C.h / C.w).toFixed(4)}), 3.0) * b.y;
          return acc / max(0.001, (b.x > 0.02 ? b.x : 0.0) + (b.z > 0.02 ? b.z : 0.0) + (b.y > 0.02 ? b.y : 0.0));
        }
        vec3 grassTiles(vec2 p) {
          vec2 q = p / ${G.cell.toFixed(1)}, dx = dFdx(q), dy = dFdy(q), sc = vec2(${(0.96 / G.cols).toFixed(5)}, ${(0.96 / G.rows).toFixed(5)});
          vec3 acc = vec3(0.0); float ws = 0.0;
          for (int L = 0; L < 4; L++) {
            vec2 off = vec2(float(L - (L / 2) * 2), float(L / 2)) * 0.5;
            vec2 qq = q + off, cell = floor(qq), f = qq - cell;
            vec2 tri = 1.0 - abs(f * 2.0 - 1.0);                      // 1 in the middle of the cell, 0 at its edges
            float w = tri.x * tri.y; w = w * w * w;                       // (sharpened: mostly one tile, blended edges)
            if (w < 0.01) continue;                                     // (most places need one or two tiles; never all four skipped: each is >= 1/64 where they are equal)
            float t = floor(fract(sin(dot(cell + off * 13.0, vec2(127.1, 311.7))) * 43758.5453) * ${G.tiles.toFixed(1)});
            vec2 tile = vec2(mod(t, ${G.cols.toFixed(1)}), floor(t / ${G.cols.toFixed(1)}));
            vec2 uv = vec2((tile.x + 0.02 + f.x * 0.96) / ${G.cols.toFixed(1)}, 1.0 - (tile.y + 0.02 + f.y * 0.96) / ${G.rows.toFixed(1)});
            acc += textureGrad(grassMap, uv, dx * sc * vec2(1.0, -1.0), dy * sc * vec2(1.0, -1.0)).rgb * w;
            ws += w;
          }
          return acc / ws;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (grassOn > 0.5 && vGrass > 0.01) diffuseColor.rgb = mix(diffuseColor.rgb, grassTiles(vGrassXZ) * ${G.tint.toFixed(2)}, vGrass);
        // Bare ground (not grass, not rock): a fine grain of clods and pebbles.
        { float bare = (1.0 - vGrass) * (1.0 - vCliff) * (1.0 - vRock);
          if (grassOn > 0.5 && bare > 0.05) diffuseColor.rgb *= 1.0 + bare * ((gNoise(vGrassXZ * 2.7) - 0.5) * 0.28 + (gNoise(vGrassXZ * 9.0) - 0.5) * 0.18); }
        // Walkable rock (slopes, outcrops): the rock photos, warmer and lighter than a cliff's.
        if (cliffOn > 0.5 && vRock > 0.01 && vCliff < 0.99) diffuseColor.rgb = mix(diffuseColor.rgb, cliffRock(vCliffP) * vec3(${(C.tint * 1.18).toFixed(3)}, ${(C.tint * 1.04).toFixed(3)}, ${(C.tint * 0.82).toFixed(3)}), smoothstep(0.0, 0.8, vRock) * (1.0 - vCliff));
        if (cliffOn > 0.5 && vCliff > 0.01) diffuseColor.rgb = mix(diffuseColor.rgb, cliffRock(vCliffP) * ${C.tint.toFixed(2)}, vCliff);
        // Roads (roads.js): vRoad = (distance inside the edge, half width, how intact). Dirt tracks: earth with two
        // wheel ruts and grass up the middle. Paved roads: mottled asphalt with a gravel shoulder; centre markings
        // from the marks texture (roadview.js); main roads also have edge lines. Worn away where the ground is.
        if (vRoad.y > ${ROADS.thin.toFixed(2)} && vRoad.x > -0.8 && vRoad.z > 0.02) {
          float s = vRoad.x, w = vRoad.y, fw = max(fwidth(s), 0.01);
          vec2 P = vGrassXZ;
          float n1 = gNoise(P * 1.4), n2 = gNoise(P * 6.0), n3 = gNoise(P * 0.33);
          float edge = s + (n1 - 0.5) * 0.14 + (n2 - 0.5) * 0.06;
          vec3 col; float cover;
          if (w < ${ROADS.track.toFixed(2)}) {
            vec3 dirt = vec3(0.47, 0.39, 0.28) * (0.82 + 0.3 * n2 + 0.12 * (n3 - 0.5));
            float ru = 1.0 - smoothstep(0.08, 0.26 + fw, abs(s - w * 0.36));
            dirt *= 1.0 - 0.3 * ru;
            vec3 grassC = grassOn > 0.5 ? grassTiles(P) * ${G.tint.toFixed(2)} : vec3(0.33, 0.42, 0.19);
            float mid = smoothstep(w * 0.62, w * 0.86, s + (n2 - 0.5) * 0.35);
            col = mix(dirt, grassC, mid * 0.85);
            cover = smoothstep(-0.05, 0.25, edge + (n2 - 0.5) * 0.3);
          } else {
            vec3 asph = vec3(0.25, 0.25, 0.26) * (0.84 + 0.24 * n3 + 0.12 * (n2 - 0.5));
            asph *= 1.0 - 0.13 * smoothstep(0.74, 0.8, gNoise(P * 0.5 + 17.0));          // darker repair patches
            asph = mix(asph, vec3(0.13), (1.0 - smoothstep(0.0, 0.04, abs(gNoise(P * 0.8 + 3.0) - 0.5))) * 0.5 * smoothstep(0.55, 0.7, n2));   // cracks
            vec3 shoulder = vec3(0.42, 0.40, 0.36) * (0.8 + 0.35 * n2);
            col = mix(shoulder, asph, smoothstep(-0.02, 0.06, edge));
            float wear = smoothstep(0.15, 0.55, gNoise(P * 0.7 + 9.0)) * 0.6 + 0.35;
            if (w >= ${ROADS.main.toFixed(2)}) {
              float el = 1.0 - smoothstep(0.07, 0.07 + fw, abs(s - 0.45));
              col = mix(col, vec3(0.86, 0.86, 0.82), el * wear * min(1.0, 0.14 / fw));
            }
            float cm = texture2D(roadMarks, P / roadSize + 0.5).r;
            col = mix(col, vec3(0.9, 0.88, 0.8), cm * wear);
            cover = smoothstep(-0.42, -0.28, edge) * mix(0.7, 1.0, smoothstep(-0.12, 0.0, edge));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, col, cover * vRoad.z);
        }`)
      // Moonscape (v96): everything on the ground in greys, the decals (laid over just before this) included.
      .replace('#include <alphamap_fragment>', `#include <alphamap_fragment>
        if (groundGrey > 0.5) diffuseColor.rgb = vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))) * vec3(1.0, 0.99, 0.97);`);
  };
  material.customProgramCacheKey = () => everywhere ? 'grass-all' : 'grass';
}


// A chunk is drawn coarser only while what that would lose (its largest height error, worked out on every rebuild,
// so a fresh crater brings the detail back) over its distance from the camera stays under `tol` (about 2-3 screen
// pixels on an iPad); never closer than `near`.
export const TERRAIN_LOD = { tol: 0.0025, near: 40 };

// Index for a w x d vertex grid drawn every `s` vertices inside, full detail round the edge (s = 1: the full grid).
// Triangles wound as the full grid's (a, c, b: clockwise seen from above in (i, j)).
const lodCache = new Map();
function gridIndex(w, d, s) {
  const key = `${w},${d},${s}`;
  if (lodCache.has(key)) return lodCache.get(key);
  const N = w - 1, M = d - 1, idx = [], v = (i, j) => j * w + i;
  const tri = (p, q, r) => {
    const cr = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
    if (cr === 0) return;
    if (cr < 0) idx.push(v(...p), v(...q), v(...r)); else idx.push(v(...p), v(...r), v(...q));
  };
  if (s === 1 || N % s || M % s || N < 2 * s || M < 2 * s) {
    for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
      const a = [i, j], b = [i + 1, j], c = [i, j + 1], e = [i + 1, j + 1];
      if ((i + j) & 1) { tri(a, c, b); tri(b, c, e); } else { tri(a, c, e); tri(a, e, b); }
    }
  } else {
    for (let j = s; j < M - s; j += s) for (let i = s; i < N - s; i += s) {     // coarse inside
      const a = [i, j], b = [i + s, j], c = [i, j + s], e = [i + s, j + s];
      if (((i + j) / s) & 1) { tri(a, c, b); tri(b, c, e); } else { tri(a, c, e); tri(a, e, b); }
    }
    // Each side: zip the full-detail edge to the first coarse row inside (corners shared with the next side).
    const side = (outer, inner) => {
      let a = 0, b = 0;
      while (a < outer.length - 1 || b < inner.length - 1) {
        if (a < outer.length - 1 && (b >= inner.length - 1 || outer[a + 1].t <= inner[b + 1].t)) { tri(outer[a].p, outer[a + 1].p, inner[b].p); a++; }
        else { tri(outer[a].p, inner[b].p, inner[b + 1].p); b++; }
      }
    };
    const run = (n, f) => { const o = []; for (let k = 0; k <= n; k++) o.push(f(k)); return o; };
    const step = (from, to, f) => { const o = []; for (let k = from; k <= to; k += s) o.push(f(k)); return o; };
    side(run(N, i => ({ t: i, p: [i, 0] })), step(s, N - s, i => ({ t: i, p: [i, s] })));
    side(run(N, i => ({ t: i, p: [i, M] })), step(s, N - s, i => ({ t: i, p: [i, M - s] })));
    side(run(M, j => ({ t: j, p: [0, j] })), step(s, M - s, j => ({ t: j, p: [s, j] })));
    side(run(M, j => ({ t: j, p: [N, j] })), step(s, M - s, j => ({ t: j, p: [N - s, j] })));
  }
  const attr = w * d > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1);
  lodCache.set(key, attr);
  return attr;
}

export class TerrainMesh {
  constructor(hf, surface, { chunkCells, maxRebuildsPerFrame }) {
    this.hf = hf;
    this.surface = surface;
    this.chunkCells = chunkCells;
    this.maxRebuilds = maxRebuildsPerFrame;
    this.n = Math.ceil(hf.cells / chunkCells);        // chunks per side
    this.group = new THREE.Group();
    this.group.name = 'terrain';
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true });
    patchGrass(this.material);
    this.chunks = [];
    this.dirty = new Set();
    this.rebuildCount = 0;                             // total rebuilds (for tests)
    for (let cz = 0; cz < this.n; cz++) for (let cx = 0; cx < this.n; cx++) this._makeChunk(cx, cz);
    this._makeSkirt();
    const mark = (i0, j0, i1, j1) => this.markDirty(i0, j0, i1, j1);
    hf.onChange(mark);
    surface.onChange(mark);
    this.rebuildAll();
  }

  // The grass photo tiles have loaded (and are drawn).
  get grassReady() { return grassUniforms.grassOn.value === 1; }
  get cliffReady() { return grassUniforms.cliffOn.value === 1; }
  get grassAllowed() { return grassAllowed; }
  // (tests: turn the grass photos off and on)
  setGrass(on) { if (grassUniforms.grassMap.value) grassUniforms.grassOn.value = on && grassAllowed ? 1 : 0; }

  _makeChunk(cx, cz) {
    const C = this.chunkCells, hf = this.hf;
    const i0 = cx * C, j0 = cz * C;
    const i1 = Math.min(hf.cells, i0 + C), j1 = Math.min(hf.cells, j0 + C);
    const w = i1 - i0 + 1, d = j1 - j0 + 1;
    const pos = new Float32Array(w * d * 3), nrm = new Float32Array(w * d * 3), col = new Float32Array(w * d * 3);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) {
      const k = (j * w + i) * 3;
      pos[k] = hf.wx(i0 + i); pos[k + 2] = hf.wz(j0 + j);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aGrass', new THREE.BufferAttribute(new Float32Array(w * d), 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aCliff', new THREE.BufferAttribute(new Float32Array(w * d), 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aRock', new THREE.BufferAttribute(new Float32Array(w * d), 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('aRoad', new THREE.BufferAttribute(new Float32Array(w * d * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(gridIndex(w, d, 1));
    geo.boundingBox = new THREE.Box3();
    geo.boundingSphere = new THREE.Sphere();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.matrixAutoUpdate = false;
    mesh.name = `chunk ${cx},${cz}`;
    // (Off a Long map's strip, v104: never drawn or rebuilt.)
    const off = hf.wx(i0) >= hf.hx - 1e-6 || hf.wx(i1) <= -hf.hx + 1e-6;
    if (off) mesh.visible = false;
    const chunk = { cx, cz, i0, j0, i1, j1, w, d, mesh, geo, off, lod: 1, err: [0, 1e9, 1e9] };
    this.chunks.push(chunk);
    this.group.add(mesh);
  }

  // A vertical earth wall around the map edge, from the edge heights down below bedrock, so maps with
  // hills at the border don't float above the ground outside.
  _makeSkirt() {
    const V = this.hf.verts, n = 4 * (V - 1);          // edge samples going round the border
    const pos = new Float32Array(n * 2 * 3), idx = [];
    for (let e = 0; e < n; e++) {
      const a = e * 2, b = ((e + 1) % n) * 2;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setIndex(idx);
    const mat = new THREE.MeshLambertMaterial({ color: 0x4a3c2c, side: THREE.DoubleSide });
    this.skirt = new THREE.Mesh(geo, mat);
    this.skirt.name = 'skirt';
    this.skirt.frustumCulled = false;
    this.group.add(this.skirt);
    if (this.hf.hx < this.hf.half) this.skirt.visible = false;   // (a Long map: its strip fades to flat at the sides)
    this.skirtDirty = true;
  }

  // Edge sample e (0 .. 4*(V-1)-1) walking round the border -> [i, j].
  _edge(e) {
    const L = this.hf.verts - 1;
    if (e < L) return [e, 0];
    if (e < 2 * L) return [L, e - L];
    if (e < 3 * L) return [3 * L - e, L];
    return [0, 4 * L - e];
  }

  _rebuildSkirt() {
    const hf = this.hf, pos = this.skirt.geometry.attributes.position.array;
    const n = 4 * (hf.verts - 1), bottom = hf.bedrock - 4;
    for (let e = 0; e < n; e++) {
      const [i, j] = this._edge(e), x = hf.wx(i), z = hf.wz(j), k = e * 6;
      pos[k] = x; pos[k + 1] = hf.h[hf.index(i, j)]; pos[k + 2] = z;
      pos[k + 3] = x; pos[k + 4] = bottom; pos[k + 5] = z;
    }
    this.skirt.geometry.attributes.position.needsUpdate = true;
    this.skirt.geometry.computeVertexNormals();
    this.skirtDirty = false;
  }

  // Mark every chunk overlapping the sample rectangle. Expanded by one sample because a chunk's
  // edge normals depend on its neighbour's heights.
  markDirty(i0, j0, i1, j1) {
    const C = this.chunkCells, n = this.n;
    const cx0 = Math.max(0, Math.floor((i0 - 1) / C)), cx1 = Math.min(n - 1, Math.floor((i1 + 1) / C));
    const cz0 = Math.max(0, Math.floor((j0 - 1) / C)), cz1 = Math.min(n - 1, Math.floor((j1 + 1) / C));
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) this.dirty.add(cz * n + cx);
    const v = this.hf.verts - 1;
    if (i0 <= 0 || j0 <= 0 || i1 >= v || j1 >= v) this.skirtDirty = true;
  }

  // Draw each chunk at the detail its distance from the camera calls for (TERRAIN_LOD). Returns the triangle count.
  lod(camera) {
    const p = camera.position, L = TERRAIN_LOD;
    let tris = 0;
    for (const c of this.chunks) {
      if (c.off) continue;
      const b = c.geo.boundingBox;
      const dx = Math.max(b.min.x - p.x, 0, p.x - b.max.x), dy = Math.max(b.min.y - p.y, 0, p.y - b.max.y), dz = Math.max(b.min.z - p.z, 0, p.z - b.max.z);
      const dist = Math.max(Math.hypot(dx, dy, dz), 1), e = c.err;
      const s = this.fullDetail || dist < L.near ? 1 : e[2] < L.tol * dist ? 4 : e[1] < L.tol * dist ? 2 : 1;
      if (s !== c.lod) { c.lod = s; c.geo.setIndex(gridIndex(c.w, c.d, s)); }
      tris += c.geo.index.count / 3;
    }
    return tris;
  }

  rebuildAll() {
    for (const c of this.chunks) this._rebuild(c);
    this.dirty.clear();
    this._rebuildSkirt();
  }

  // Rebuild up to maxRebuilds dirty chunks. Returns how many were rebuilt.
  update(limit = this.maxRebuilds) {
    let done = 0;
    for (const id of this.dirty) {
      if (done >= limit) break;
      this.dirty.delete(id);
      this._rebuild(this.chunks[id]);
      done++;
    }
    if (this.skirtDirty && this.dirty.size === 0) this._rebuildSkirt();
    return done;
  }

  _rebuild(c) {
    if (c.off) return;
    const hf = this.hf, sf = this.surface, H = hf.h, V = hf.verts, e2 = 2 * hf.spacing;
    const pos = c.geo.attributes.position.array, nrm = c.geo.attributes.normal.array, col = c.geo.attributes.color.array;
    const grass = c.geo.attributes.aGrass.array, cliff = c.geo.attributes.aCliff.array, rock = c.geo.attributes.aRock.array;
    const road = c.geo.attributes.aRoad.array, RF = sf.roads;
    const rgb = [0, 0, 0, 0, 0];
    let minY = Infinity, maxY = -Infinity;
    for (let j = 0; j < c.d; j++) {
      const gj = c.j0 + j;
      const jm = gj > 0 ? gj - 1 : gj, jp = gj < V - 1 ? gj + 1 : gj;
      for (let i = 0; i < c.w; i++) {
        const gi = c.i0 + i;
        const im = gi > 0 ? gi - 1 : gi, ip = gi < V - 1 ? gi + 1 : gi;
        const y = H[gj * V + gi];
        const k = (j * c.w + i) * 3;
        pos[k + 1] = y;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        const dx = (H[gj * V + ip] - H[gj * V + im]) * (2 / ((ip - im) || 1));
        const dz = (H[jp * V + gi] - H[jm * V + gi]) * (2 / ((jp - jm) || 1));
        // Normal of the surface y = h(x, z): (-dh/dx, 1, -dh/dz), with dh/dx = dx / (2*spacing).
        let nx = -dx, ny = e2, nz = -dz;
        const l = Math.hypot(nx, ny, nz);
        nrm[k] = nx / l; nrm[k + 1] = ny / l; nrm[k + 2] = nz / l;
        const slope = Math.hypot(dx, dz) / e2;
        sf.colorAt(gi, gj, slope, y, rgb);
        grass[j * c.w + i] = rgb[3];
        cliff[j * c.w + i] = sf.cliff[gj * V + gi];
        rock[j * c.w + i] = rgb[4];
        if (RF) {
          const q = gj * V + gi, r3 = (j * c.w + i) * 3;
          road[r3] = RF.s[q]; road[r3 + 1] = RF.w[q]; road[r3 + 2] = RF.w[q] > 0 ? sf.roadLook(q) : 0;
        }
        if (this.overlay) {                                // debug tint (e.g. the nav grid): no photos where tinted
          const r0 = rgb[0]; this.overlay(gi, gj, rgb);
          if (rgb[0] !== r0) grass[j * c.w + i] = cliff[j * c.w + i] = rock[j * c.w + i] = road[(j * c.w + i) * 3 + 2] = 0;
        }
        // Palette is authored in sRGB; vertex colours are linear in three.js.
        col[k] = rgb[0] ** 2.2; col[k + 1] = rgb[1] ** 2.2; col[k + 2] = rgb[2] ** 2.2;
      }
    }
    const g = c.geo;
    g.attributes.position.needsUpdate = true;
    g.attributes.normal.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.aGrass.needsUpdate = true;
    g.attributes.aCliff.needsUpdate = true;
    g.attributes.aRock.needsUpdate = true;
    g.attributes.aRoad.needsUpdate = true;
    g.boundingBox.min.set(hf.wx(c.i0), minY, hf.wz(c.j0));
    g.boundingBox.max.set(hf.wx(c.i1), maxY, hf.wz(c.j1));
    g.boundingBox.getBoundingSphere(g.boundingSphere);
    c.err = [0, this._lodError(c, 2), this._lodError(c, 4)];
    this.rebuildCount++;
  }

  // The largest height a chunk would lose drawn every `s` vertices: each sample against the plane through the
  // corners of its coarse cell (bilinear).
  _lodError(c, s) {
    const N = c.w - 1, M = c.d - 1;
    if (N % s || M % s || N < 2 * s || M < 2 * s) return 1e9;
    const P = c.geo.attributes.position.array, y = (i, j) => P[(j * c.w + i) * 3 + 1];
    let err = 0;
    for (let j = 0; j <= M; j++) for (let i = 0; i <= N; i++) {
      if (i % s === 0 && j % s === 0) continue;
      const i0 = Math.min(N - s, i - i % s), j0 = Math.min(M - s, j - j % s), u = (i - i0) / s, v = (j - j0) / s;
      const b = (y(i0, j0) * (1 - u) + y(i0 + s, j0) * u) * (1 - v) + (y(i0, j0 + s) * (1 - u) + y(i0 + s, j0 + s) * u) * v;
      const e = Math.abs(y(i, j) - b);
      if (e > err) err = e;
    }
    return err;
  }

  dispose() {
    for (const c of this.chunks) { c.geo.index = null; c.geo.dispose(); }
    this.material.dispose();
  }
}
