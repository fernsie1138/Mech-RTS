// Crater decals baked into the ground: one texture over the whole map (DECALS.pxPerUnit texels per world unit)
// that the terrain shader lays over its own colours. Each crater stamps one of the six crater pictures in
// assets/craters.png (chosen at random, turned at random) into it, and they stay for the rest of the match.
// Rubble heaps (assets/rubble.png, 12 pictures made by tools/make-rubble.mjs) are stamped the same way round the
// foot of damaged buildings and structures. Scorch marks (assets/scorch.png, 10 pictures by tools/make-scorch.mjs,
// v92) go under each crater picture and where burning weapons hit; among trees (standing or felled, v93) the
// forest scorch marks instead (assets/forest-scorch.png: charred branches in the burn, tools/make-forest-scorch.mjs).
// All three sheets are drawn into one canvas in the order they come, so a crater lies over its scorch mark; a stamp
// that comes before its sheet has loaded waits in one queue, so the order holds then too.
// Stamps are drawn on a canvas, and only the changed square is copied to the GPU texture, once per frame.
// Every stamp is logged (log), so a saved game can replay them.
// Fresh dirt (v124, dirt): where a trench, foxhole or fighting position is dug, freshly turned earth is painted over
// whatever is there (craters, scorch), drawn from a small canvas-made dirt pattern; later blasts stamp over it.
import * as THREE from 'three';
import { MAP_SIZE, DECALS } from '../config.js';

const RUBBLE_PICKS = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

export class Decals {
  constructor(renderer, url = 'assets/craters.png?v=1', rubbleUrl = 'assets/rubble.png?v=1', scorchUrl = 'assets/scorch.png?v=1', forestUrl = 'assets/forest-scorch.png?v=1') {
    this.renderer = renderer;
    this.N = Math.min(DECALS.maxPx, Math.round(MAP_SIZE * DECALS.pxPerUnit));
    this.ppu = this.N / MAP_SIZE;            // (lower on a large map: the texture is capped)
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = this.N;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.tex = new THREE.DataTexture(new Uint8Array(this.N * this.N * 4), this.N, this.N, THREE.RGBAFormat);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
    this.tex.needsUpdate = true;
    this.uniforms = { decalMap: { value: this.tex }, decalSize: { value: MAP_SIZE } };
    this.sprites = null;                     // the 6-picture sheet, once loaded
    this.rubbleSheet = null;                 // the 12 rubble pictures, once loaded
    this.rubbleCount = 0;
    this.scorchSheet = null;                 // the 10 scorch marks, once loaded
    this.forestSheet = null;                 // the 10 forest scorch marks, once loaded
    this.scorchCount = 0;
    this.forestCount = 0;
    this.log = [];                           // every stamp: ['c' | 'r' | 's' | 'f', x, z, r, pick, angle]
    this.dirty = null;                       // canvas rectangle to upload: [x0, y0, x1, y1]
    this.queue = [];                         // stamps waiting for their picture sheet: ['c' | 'r' | 's', ...args]
    this.count = 0;
    const load = (src, set) => { const img = new Image(); img.onload = () => { set(img); this._drain(); }; img.src = src; };
    load(url, img => { this.sprites = img; });
    load(rubbleUrl, img => { this.rubbleSheet = img; });
    load(scorchUrl, img => { this.scorchSheet = img; });
    load(forestUrl, img => { this.forestSheet = img; });
  }
  _ready(k) { return k === 'd' || !!(k === 'c' ? this.sprites : k === 'r' ? this.rubbleSheet : k === 'f' ? this.forestSheet : this.scorchSheet); }
  // Stamp what has been waiting, in order, up to the first one whose sheet still hasn't loaded.
  _drain() {
    this._draining = true;
    while (this.queue.length && this._ready(this.queue[0][0])) { const [k, ...a] = this.queue.shift(); this._do(k, a); }
    this._draining = false;
  }
  _do(k, a) { k === 'd' ? this.dirt(...a) : k === 'c' ? this.crater(...a) : k === 'r' ? this.rubble(...a) : k === 'f' ? this.forestScorch(...a) : this.scorch(...a); }
  // (a stamp waits if its sheet hasn't loaded, or anything before it is still waiting)
  _wait(k, a) { if (this._ready(k) && (this._draining || !this.queue.length)) return false; this.queue.push([k, ...a]); return true; }

  // Lay the decal over a terrain material's colours (before lighting, so craters are lit like the ground).
  patch(material) {
    const U = this.uniforms, prev = material.onBeforeCompile;
    material.onBeforeCompile = function (sh, r) {
      if (prev && prev !== THREE.Material.prototype.onBeforeCompile) prev.call(this, sh, r);
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vDecalXZ;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvDecalXZ = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D decalMap; uniform float decalSize; varying vec2 vDecalXZ;')
        // (after the ground's own colour and the grass photo, so the pictures lie over the grass)
        .replace('#include <alphamap_fragment>', `{ vec4 dc = texture2D( decalMap, vDecalXZ / decalSize + 0.5 ); diffuseColor.rgb = mix( diffuseColor.rgb, dc.rgb, dc.a ); }
          #include <alphamap_fragment>`);
    };
    const prevKey = material.customProgramCacheKey;
    material.customProgramCacheKey = function () { return 'decal|' + (prevKey ? prevKey.call(this) : ''); };
    material.needsUpdate = true;
  }

  // Stamp a crater of radius r (world units) at (x, z). pick / angle: which picture and turn (random if left out).
  crater(x, z, r, pick = Math.floor(Math.random() * 6), angle = Math.random() * Math.PI * 2) {
    if (this._wait('c', [x, z, r, pick, angle])) return;
    this.log.push(['c', +x.toFixed(2), +z.toFixed(2), +r.toFixed(2), pick, +angle.toFixed(3)]);
    const cell = this.sprites.width / 3;
    this._stamp(this.sprites, (pick % 3) * cell, Math.floor(pick / 3) * cell, cell, x, z, r * DECALS.scale * this.ppu, angle, DECALS.opacity);
    this.count++;
  }

  // Stamp a rubble heap about `size` world units across at (x, z). pick: 0..11 (the overgrown heap, 1, is left out
  // when picking at random).
  rubble(x, z, size, pick = RUBBLE_PICKS[Math.floor(Math.random() * RUBBLE_PICKS.length)], angle = Math.random() * Math.PI * 2) {
    if (this._wait('r', [x, z, size, pick, angle])) return;
    this.log.push(['r', +x.toFixed(2), +z.toFixed(2), +size.toFixed(2), pick, +angle.toFixed(3)]);
    const cell = this.rubbleSheet.width / 4;
    this._stamp(this.rubbleSheet, (pick % 4) * cell, Math.floor(pick / 4) * cell, cell, x, z, size * this.ppu, angle, DECALS.rubbleOpacity);
    this.rubbleCount++;
  }

  // Stamp a scorch mark about `size` world units across at (x, z). pick: 0..9.
  scorch(x, z, size, pick = Math.floor(Math.random() * 10), angle = Math.random() * Math.PI * 2) {
    if (this._wait('s', [x, z, size, pick, angle])) return;
    this.log.push(['s', +x.toFixed(2), +z.toFixed(2), +size.toFixed(2), pick, +angle.toFixed(3)]);
    const cell = this.scorchSheet.width / 5;
    this._stamp(this.scorchSheet, (pick % 5) * cell, Math.floor(pick / 5) * cell, cell, x, z, size * this.ppu, angle, DECALS.scorchOpacity);
    this.scorchCount++;
  }
  // The same among trees: a scorch mark with charred branches lying in it. pick: 0..9.
  forestScorch(x, z, size, pick = Math.floor(Math.random() * 10), angle = Math.random() * Math.PI * 2) {
    if (this._wait('f', [x, z, size, pick, angle])) return;
    this.log.push(['f', +x.toFixed(2), +z.toFixed(2), +size.toFixed(2), pick, +angle.toFixed(3)]);
    const cell = this.forestSheet.width / 5;
    this._stamp(this.forestSheet, (pick % 5) * cell, Math.floor(pick / 5) * cell, cell, x, z, size * this.ppu, angle, DECALS.scorchOpacity);
    this.forestCount++;
  }

  // Freshly dug earth over a rectangle w x d (w along the angle, 0 = +x) round (x, z), or an ellipse (round: a
  // foxhole), with a ragged, faded edge and clods thrown round it. The same stamp every time for the same spot.
  dirt(x, z, w, d, angle = 0, round = 0) {
    if (this._wait('d', [x, z, w, d, angle, round])) return;
    this.log.push(['d', +x.toFixed(2), +z.toFixed(2), +w.toFixed(2), +d.toFixed(2), +angle.toFixed(3), round ? 1 : 0]);
    const k = this.ctx, p = this.ppu, cx = (x / MAP_SIZE + 0.5) * this.N, cy = (z / MAP_SIZE + 0.5) * this.N;
    const pat = this._dirtPattern();
    let seed = (Math.round(x * 31) * 73856093) ^ (Math.round(z * 17) * 19349663);
    const rnd = () => { seed = (seed * 1664525 + 1013904223) | 0; return ((seed >>> 0) % 10000) / 10000; };
    const shape = (gw, gd) => {
      k.beginPath();
      if (round) k.ellipse(0, 0, gw * p / 2, gd * p / 2, 0, 0, Math.PI * 2);
      else k.rect(-gw * p / 2, -gd * p / 2, gw * p, gd * p);
    };
    k.save();
    k.translate(cx, cy); k.rotate(-angle);          // (world angle about +y turns the other way on the map picture)
    k.fillStyle = pat;
    k.globalAlpha = 0.35; shape(w + 1.2, d + 1.2); k.fill();      // the faded spill round the edge
    k.globalAlpha = 0.6; shape(w + 0.5, d + 0.5); k.fill();
    k.globalAlpha = 0.96; shape(w, d); k.fill();
    // Clods thrown out round it.
    const n = Math.round((w + d) * 3);
    for (let q = 0; q < n; q++) {
      const a = rnd() * Math.PI * 2, rr = 0.5 + rnd() * 0.9, px = Math.cos(a) * (w / 2 + rr) * p, py = Math.sin(a) * (d / 2 + rr) * p;
      k.globalAlpha = 0.5 + rnd() * 0.4;
      k.beginPath(); k.arc(px, py, (0.12 + rnd() * 0.25) * p, 0, Math.PI * 2); k.fill();
    }
    k.restore();
    const h = (Math.hypot(w, d) / 2 + 2) * p;
    const rect = [Math.floor(cx - h), Math.floor(cy - h), Math.ceil(cx + h), Math.ceil(cy + h)];
    this.dirty = this.dirty ? [Math.min(this.dirty[0], rect[0]), Math.min(this.dirty[1], rect[1]), Math.max(this.dirty[2], rect[2]), Math.max(this.dirty[3], rect[3])] : rect;
    this.dirtCount = (this.dirtCount || 0) + 1;
  }
  // A tiling pattern of fresh dark earth: mottled browns, small stones and clumps (made once, the same every time).
  _dirtPattern() {
    if (this._pat) return this._pat;
    const S = 64, c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d'), img = g.createImageData(S, S);
    let seed = 12345;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) | 0; return ((seed >>> 0) % 10000) / 10000; };
    for (let i = 0; i < S * S; i++) {
      const x = i % S, y = (i / S) | 0, m = 0.5 + 0.25 * Math.sin(x * 0.39 + Math.sin(y * 0.27) * 2) * Math.cos(y * 0.33 + x * 0.05) + (rnd() - 0.5) * 0.45;
      img.data[i * 4] = 78 + m * 40; img.data[i * 4 + 1] = 58 + m * 30; img.data[i * 4 + 2] = 40 + m * 20; img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    for (let q = 0; q < 40; q++) {          // pebbles and clumps
      g.fillStyle = rnd() < 0.5 ? 'rgba(130,112,90,0.8)' : 'rgba(45,33,24,0.7)';
      g.beginPath(); g.arc(rnd() * S, rnd() * S, 0.6 + rnd() * 1.4, 0, Math.PI * 2); g.fill();
    }
    return (this._pat = this.ctx.createPattern(c, 'repeat'));
  }

  // Replay logged stamps (a saved game), in order.
  replay(log) { for (const [k, ...a] of log || []) this._do(k, a); }

  _stamp(img, sx, sy, cell, x, z, size, angle, alpha) {
    const cx = (x / MAP_SIZE + 0.5) * this.N, cy = (z / MAP_SIZE + 0.5) * this.N;
    const k = this.ctx;
    k.save();
    k.translate(cx, cy); k.rotate(angle);
    k.globalAlpha = alpha;
    k.drawImage(img, sx, sy, cell, cell, -size / 2, -size / 2, size, size);
    k.restore();
    const h = size * 0.72;                   // half-diagonal of the turned square, plus a texel
    const rect = [Math.floor(cx - h), Math.floor(cy - h), Math.ceil(cx + h), Math.ceil(cy + h)];
    this.dirty = this.dirty ? [Math.min(this.dirty[0], rect[0]), Math.min(this.dirty[1], rect[1]), Math.max(this.dirty[2], rect[2]), Math.max(this.dirty[3], rect[3])] : rect;
  }

  // Copy the changed part of the canvas to the GPU texture (call once per frame, before rendering).
  flush() {
    if (!this.dirty) return;
    const N = this.N, [a, b, c, d] = this.dirty;
    this.dirty = null;
    const x0 = Math.max(0, a), y0 = Math.max(0, b), x1 = Math.min(N, c), y1 = Math.min(N, d);
    if (x1 <= x0 || y1 <= y0) return;
    const img = this.ctx.getImageData(x0, y0, x1 - x0, y1 - y0);
    const src = new THREE.DataTexture(new Uint8Array(img.data.buffer), x1 - x0, y1 - y0, THREE.RGBAFormat);
    src.needsUpdate = true;
    if (!this.renderer.properties.get(this.tex).__webglTexture) this.renderer.initTexture(this.tex);
    this.renderer.copyTextureToTexture(src, this.tex, null, new THREE.Vector2(x0, y0));
    src.dispose();
  }

  clear() {
    this.ctx.clearRect(0, 0, this.N, this.N);
    this.dirty = [0, 0, this.N, this.N];
    this.queue.length = 0;
    this.log.length = 0;
    this.count = 0;
    this.rubbleCount = 0;
    this.scorchCount = 0;
    this.forestCount = 0;
    this.dirtCount = 0;
  }
}
