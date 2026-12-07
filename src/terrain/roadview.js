// Road centre markings (v70): dashed white lines down the middle of country and main roads, drawn along the traced
// centrelines (roads.js) onto a canvas over the whole map (ROAD_MARKS.pxPerUnit), kept as a one-channel texture that
// the terrain shader (chunks.js) reads. Dashes stop short of junctions. Edge lines and the road surface itself are
// drawn in the shader from the distance to the road edge; craters wear them away there too.
import * as THREE from 'three';
import { roadUniforms } from './chunks.js';
import { ROAD_CLASS } from './roads.js';

export const ROAD_MARKS = {
  pxPerUnit: 8,
  maxPx: 2048,                                 // texture at most this wide (a large map gets 4 px per unit)
  road: { width: 0.16, dash: [1.6, 2.4] },     // country road: short dashes
  main: { width: 0.2, dash: [3.2, 2.6] },      // main road: longer dashes
  junction: 1.4,                               // dashes stop this many half widths short of a junction
};

export class RoadMarks {
  constructor(size) {
    this.size = size;
    this.N = Math.min(ROAD_MARKS.maxPx, Math.round(size * ROAD_MARKS.pxPerUnit));
    this.ppu = this.N / size;
    this.data = new Uint8Array(this.N * this.N);
    this.tex = new THREE.DataTexture(this.data, this.N, this.N, THREE.RedFormat, THREE.UnsignedByteType);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.tex.generateMipmaps = true;
    this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
    roadUniforms.roadMarks.value = this.tex;
    roadUniforms.roadSize.value = size;
    this.count = 0;                            // dashed lines drawn (tests)
  }

  draw(lines) {
    const N = this.N, ppu = this.ppu, half = this.size / 2;
    const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(N, N) : Object.assign(document.createElement('canvas'), { width: N, height: N });
    const g = cv.getContext('2d');
    g.setTransform(ppu, 0, 0, ppu, half * ppu, half * ppu);
    g.strokeStyle = '#fff';
    g.lineCap = 'butt'; g.lineJoin = 'round';
    this.count = 0;
    for (const L of lines) {
      if (L.cls === ROAD_CLASS.TRACK) continue;
      const st = L.cls === ROAD_CLASS.MAIN ? ROAD_MARKS.main : ROAD_MARKS.road;
      const pts = trim(L.pts, L.ends[0] ? L.w * ROAD_MARKS.junction : 0, L.ends[1] ? L.w * ROAD_MARKS.junction : 0);
      if (pts.length < 2) continue;
      g.lineWidth = st.width;
      g.setLineDash(st.dash);
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
      g.stroke();
      this.count++;
    }
    const img = g.getImageData(0, 0, N, N).data, D = this.data;
    for (let p = 0; p < N * N; p++) D[p] = img[p * 4 + 3];
    this.tex.needsUpdate = true;
  }

  dispose() { this.tex.dispose(); }
}

// The polyline with a0 units cut off its start and a1 off its end.
function trim(pts, a0, a1) {
  const seg = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(d); total += d; }
  if (total <= a0 + a1 + 0.5) return [];
  const at = t => {
    let acc = 0;
    for (let i = 0; i < seg.length; i++) {
      if (acc + seg[i] >= t) { const f = seg[i] ? (t - acc) / seg[i] : 0; return [i, [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * f, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * f]]; }
      acc += seg[i];
    }
    return [seg.length - 1, pts[pts.length - 1]];
  };
  const [i0, p0] = at(a0), [i1, p1] = at(total - a1);
  return [p0, ...pts.slice(i0 + 1, i1 + 1), p1];
}
