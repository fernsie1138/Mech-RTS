// Military paint for the vehicles (v77-78, the Testing Area): khaki / olive / grey / brown camo on the armour,
// gunmetal frame, dark joints, panel lines, paint chipped off the model's real edges down to bare steel, scratches,
// streaks and mud toward the feet, and team markings in bright blue or red: stripes round parts, roundels with a
// star, stripes and whole team-coloured tops, placed so every vehicle shows its side from above too.
// All worked out in the shader from the part's own coordinates (no texture files). Instanced: per instance the
// aState attribute (team, wreck, flash), as the painted buildings (world/buildingpaint.js).
import * as THREE from 'three';

export const MIL_TEAM = [0x3d8fe0, 0xd9442e];
// Part kinds: 0 camo armour, 1 gunmetal frame, 2 dark (joints, feet, vents), 3 gun (its instance colour).
// 4 (v132): grey hull paint, heavily worn (the dropship): faded grey panels, soot from its engines, streaks, chips.
export const MIL = { CAMO: 0, FRAME: 1, DARK: 2, GUN: 3, GREY: 4 };

// Per-triangle data the shader needs for edge wear: barycentrics (aBary), the triangle's three heights (aHt) and
// which of its edges are real edges of the model (aSharp) rather than diagonals splitting a flat face.
// geo: non-indexed. Returns geo (attributes added).
export function edgeData(geo) {
  const P = geo.attributes.position, n = P.count, tri = n / 3;
  const v = k => new THREE.Vector3().fromBufferAttribute(P, k);
  const key = p => `${p.x.toFixed(4)},${p.y.toFixed(4)},${p.z.toFixed(4)}`;
  const ekey = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
  const faceN = [], edges = new Map(), pts = [], keys = [];
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  for (let t = 0; t < tri; t++) {
    const p = [v(3 * t), v(3 * t + 1), v(3 * t + 2)], ks = p.map(key);
    pts.push(p); keys.push(ks);
    faceN.push(new THREE.Vector3().crossVectors(e1.subVectors(p[1], p[0]), e2.subVectors(p[2], p[0])).normalize());
    for (let e = 0; e < 3; e++) {
      const ek = ekey(ks[(e + 1) % 3], ks[(e + 2) % 3]);       // the edge opposite vertex e
      (edges.get(ek) || edges.set(ek, []).get(ek)).push(t);
    }
  }
  const bary = new Float32Array(n * 3), hts = new Float32Array(n * 3), sharp = new Float32Array(n * 3);
  for (let t = 0; t < tri; t++) {
    const p = pts[t], ks = keys[t];
    const area2 = e1.subVectors(p[1], p[0]).cross(e2.subVectors(p[2], p[0])).length();
    const h = [], s = [];
    for (let e = 0; e < 3; e++) {
      const A = p[(e + 1) % 3], B = p[(e + 2) % 3];
      h.push(area2 / Math.max(1e-6, A.distanceTo(B)));
      const ts = edges.get(ekey(ks[(e + 1) % 3], ks[(e + 2) % 3]));
      let d = 1;
      for (const o of ts) if (o !== t) d = Math.min(d, faceN[t].dot(faceN[o]));
      s.push(ts.length < 2 || d < 0.96 ? 1 : 0);
    }
    for (let k = 0; k < 3; k++) {
      const i = 3 * t + k;
      bary[i * 3 + k] = 1;
      hts.set(h, i * 3); sharp.set(s, i * 3);
    }
  }
  geo.setAttribute('aBary', new THREE.BufferAttribute(bary, 3));
  geo.setAttribute('aHt', new THREE.BufferAttribute(hts, 3));
  geo.setAttribute('aSharp', new THREE.BufferAttribute(sharp, 3));
  return geo;
}

// Team markings for one part, from its bounding box (world units, the unit's frame). spec:
//   ring: a stripe round it at that share of its height     roundel: { dx, dz, r } a roundel with a star on its top
//   spine: a stripe front to back down its top              twin: { off, w } two stripes front to back, off to each side
//   cap: its whole top in the team colour
export function milMarks(box, spec = {}) {
  const cx = (box.min.x + box.max.x) / 2, cz = (box.min.z + box.max.z) / 2, w = box.max.x - box.min.x, d = box.max.z - box.min.z, h = box.max.y - box.min.y;
  const m = { ring: new THREE.Vector3(), top: new THREE.Vector4(), top2: new THREE.Vector4(), cap: spec.cap ? 1 : 0 };
  if (spec.ring != null) m.ring.set(box.min.y + h * spec.ring, Math.max(0.055, h * 0.085), 1);
  if (spec.roundel) { const r = spec.roundel; m.top.set(cx + (r.dx || 0), cz + (r.dz || 0), r.r || Math.min(w, d) * 0.42, 1); }
  else if (spec.spine) m.top.set(cx, cz, Math.max(0.07, w * 0.09), 2);
  else if (spec.twin) { m.top.set(cx, cz, spec.twin.off, 3); m.top2.set(spec.twin.w, 0, 0, 0); }
  return m;
}

// One instanced part in military paint: geo (non-indexed, world units) gets the edge data and a per-instance aState
// (team, wreck, flash: milState). spec: milMarks spec; opts: militaryMaterial options.
export function milMesh(geo, kind, spec, max, opts = {}) {
  edgeData(geo);
  geo.computeBoundingBox();
  geo.setAttribute('aState', new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage));
  return new THREE.InstancedMesh(geo, militaryMaterial(kind, spec ? milMarks(geo.boundingBox, spec) : null, opts), max);
}
export function milState(mesh, i, team, wreck, flash) {
  const a = mesh.geometry.attributes.aState;
  a.setXYZ(i, team, wreck ? 1 : 0, Math.max(0, flash || 0));
  a.needsUpdate = true;
}

export const NOISE = `
  float mh31(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float mvn(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(mh31(i), mh31(i + vec3(1,0,0)), f.x), mix(mh31(i + vec3(0,1,0)), mh31(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(mh31(i + vec3(0,0,1)), mh31(i + vec3(1,0,1)), f.x), mix(mh31(i + vec3(0,1,1)), mh31(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float mfbm(vec3 p) { float s = 0.0, a = 0.5; for (int k = 0; k < 4; k++) { s += a * mvn(p); p *= 2.03; a *= 0.5; } return s; }
  // a five-pointed star (distance, < 0 inside), point toward +y
  float mstar(vec2 p, float r) {
    const vec2 k1 = vec2(0.809016994375, -0.587785252292), k2 = vec2(-k1.x, k1.y);
    p.x = abs(p.x); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x);
    p.y -= r; vec2 ba = 0.4 * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
    float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
    return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
  }
`;

// The material for one kind of part. marks: milMarks(...) (or none). instanced: per-instance aState.
// opts: instanced (per-instance aState; else team 0, no wreck or flash), deploy (the Artillery's aDelta x aDeploy).
export function militaryMaterial(kind, marks = null, { instanced = true, deploy = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.8, metalness: 0.1 });
  const mk = marks || milMarks(new THREE.Box3(new THREE.Vector3(), new THREE.Vector3()));
  const key = 'mil-paint-' + (instanced ? 'i' : 'n') + (deploy ? 'd' : '');
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, {
      uKind: { value: kind }, uTeams: { value: MIL_TEAM.map(c => new THREE.Color(c)) },
      uRing: { value: mk.ring }, uTop: { value: mk.top }, uTop2: { value: mk.top2 }, uCap: { value: mk.cap },
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aBary; attribute vec3 aHt; attribute vec3 aSharp; ${instanced ? 'attribute vec3 aState;' : ''}
        ${deploy ? 'attribute vec3 aDelta; attribute float aDeploy;' : ''}
        varying vec3 vBary; varying vec3 vHt; varying vec3 vSharp; varying vec3 vMP; varying vec3 vMN; varying vec3 vState;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vBary = aBary; vHt = aHt; vSharp = aSharp; vMP = position; vMN = normal; vState = ${instanced ? 'aState' : 'vec3(0.0)'};
        ${deploy ? 'transformed += aDelta * aDeploy;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uKind; uniform vec3 uTeams[2]; uniform vec3 uRing; uniform vec4 uTop; uniform vec4 uTop2; uniform float uCap;
        varying vec3 vBary; varying vec3 vHt; varying vec3 vSharp; varying vec3 vMP; varying vec3 vMN; varying vec3 vState;
        float gRough; float gMetal;
        ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 p = vMP + vState.x * 7.3;                  // (the two sides' camo differs)
          vec3 N = normalize(vMN);
          vec3 team = vState.x < 0.5 ? uTeams[0] : uTeams[1];
          // distance (world units) to the nearest real edge of the model
          vec3 d3 = vBary * vHt + (1.0 - vSharp) * 99.0;
          float ed = min(min(d3.x, d3.y), d3.z);
          vec3 khaki = vec3(0.40, 0.36, 0.24), olive = vec3(0.21, 0.23, 0.14), grey = vec3(0.30, 0.31, 0.30), brown = vec3(0.19, 0.15, 0.10);
          vec3 base;
          if (uKind < 0.5) {
            float c1 = mfbm(p * 0.55 + 3.1), c2 = mfbm(p * 0.6 + 17.0), c3 = mfbm(p * 0.9 - 8.0);
            base = mix(khaki, olive, smoothstep(0.50, 0.53, c1));
            base = mix(base, grey, smoothstep(0.55, 0.58, c2) * (1.0 - smoothstep(0.50, 0.53, c1) * 0.6));
            base = mix(base, brown, smoothstep(0.60, 0.62, c3));
          } else if (uKind < 1.5) base = vec3(0.25, 0.26, 0.25);
          else if (uKind < 2.5) base = vec3(0.12, 0.12, 0.115);
          else if (uKind > 3.5) {
            // grey hull: panels repainted at different times (blocky patches of slightly different greys), faded
            vec3 cell = floor(p * vec3(0.36, 0.42, 0.36));
            float pc = mh31(cell + 3.7), fade = mfbm(p * 0.35 + 21.0);
            base = mix(vec3(0.44, 0.45, 0.46), vec3(0.36, 0.37, 0.385), pc) * (0.9 + 0.2 * fade);
            base = mix(base, vec3(0.30, 0.31, 0.32), smoothstep(0.55, 0.6, mfbm(p * 0.8 - 4.0)) * 0.6);
          }
          else base = diffuseColor.rgb;                    // a gun: its own colour (instance colour)
          if (uKind < 2.5 || uKind > 3.5) base *= 0.66;                    // (the game has no tone mapping: darker paint under its bright lights)
          // panel seams on the armour and frame
          vec3 q = abs(fract(p * (uKind > 3.5 ? vec3(0.36, 0.42, 0.36) : vec3(1.15, 0.95, 1.15))) - 0.5), aN = abs(N);
          float sx = aN.x > max(aN.y, aN.z) ? max(q.y, q.z) : aN.y > aN.z ? max(q.x, q.z) : max(q.x, q.y);
          float seam = uKind > 3.5 ? smoothstep(0.488, 0.496, sx) : uKind < 1.5 ? smoothstep(0.475, 0.492, sx) : 0.0;
          // team markings, chipped
          float chipM = smoothstep(0.14, 0.3, mfbm(vMP * 7.0 + 40.0));
          float mark = 0.0, dark = 0.0;
          if (uRing.z > 0.5) mark = 1.0 - smoothstep(uRing.y - 0.012, uRing.y, abs(vMP.y - uRing.x));
          if (uTop.w > 0.5 && N.y > 0.55 && (uKind < 3.5 || vMP.y > uRing.x)) {   // (grey hull: only on its roof, above uRing.x)
            vec2 c = vMP.xz - uTop.xy;
            if (uTop.w < 1.5) {
              float r = length(c);
              dark = 1.0 - smoothstep(uTop.z - 0.015, uTop.z, r);
              float ring = dark * smoothstep(uTop.z * 0.8 - 0.015, uTop.z * 0.8, r);
              float star = 1.0 - smoothstep(-0.012, 0.0, mstar(vec2(c.x, c.y), uTop.z * 0.62));
              mark = max(mark, max(ring, star));
            } else if (uTop.w < 2.5) mark = max(mark, 1.0 - smoothstep(uTop.z - 0.012, uTop.z, abs(c.x)));
            else mark = max(mark, 1.0 - smoothstep(uTop2.x - 0.012, uTop2.x, abs(abs(c.x) - uTop.z)));
          }
          if (uCap > 0.5) mark = max(mark, smoothstep(0.5, 0.6, N.y));
          base = mix(base, vec3(0.08, 0.085, 0.08), dark * chipM * 0.85);
          base = mix(base, team * 1.05 + 0.04, mark * chipM);
          // metal grain, grime streaks running down, mud toward the feet, darker seams
          float fine = mvn(p * vec3(40.0, 8.0, 40.0));
          base *= 0.92 + 0.16 * mfbm(p * 3.0) + 0.05 * fine;
          float streak = mfbm(vec3(p.x * 6.0, p.y * 0.6, p.z * 6.0));
          float down = 1.0 - smoothstep(0.0, 1.8, vMP.y);
          base *= 1.0 - 0.22 * smoothstep(0.45, 0.8, streak) - 0.25 * down * mfbm(p * 2.5 + 9.0);
          base = mix(base, vec3(0.16, 0.13, 0.10), down * 0.35 * smoothstep(0.35, 0.7, mfbm(p * 4.0)));
          base *= 1.0 - 0.35 * seam;
          if (uKind > 3.5) {
            // hard use: long rust and oil streaks down the sides, soot round the bottom and the engines, dents
            float st2 = mfbm(vec3(p.x * 3.5, p.y * 0.35, p.z * 3.5) + 30.0);
            base = mix(base, vec3(0.20, 0.14, 0.09), smoothstep(0.5, 0.72, st2) * 0.7 * (1.0 - smoothstep(0.6, 0.95, N.y)));
            // rust blooms and scorched, blistered patches; dirt caked on the tops
            base = mix(base, vec3(0.30, 0.17, 0.08), smoothstep(0.64, 0.72, mfbm(p * 1.7 + 70.0)) * 0.75);
            base = mix(base, vec3(0.07, 0.065, 0.06), smoothstep(0.66, 0.74, mfbm(p * 0.9 - 33.0)) * 0.8);
            base = mix(base, vec3(0.24, 0.2, 0.15), smoothstep(0.75, 0.95, N.y) * smoothstep(0.45, 0.7, mfbm(p * 1.1 + 12.0)) * 0.6);
            float soot = (1.0 - smoothstep(1.0, 5.5, vMP.y)) * smoothstep(0.3, 0.7, mfbm(p * 1.3 + 2.0));
            base = mix(base, vec3(0.05, 0.05, 0.05), soot * 0.7);
            base *= 1.0 - 0.18 * smoothstep(0.62, 0.7, mfbm(p * 2.2 + 50.0));
          }
          // worn edges and scratches: bare steel
          float chip = mfbm(p * 14.0 + 5.0);
          float wear = (1.0 - smoothstep(0.004, (uKind > 3.5 ? 0.06 : 0.02) + (uKind > 3.5 ? 0.12 : 0.05) * chip, ed)) * smoothstep(uKind > 3.5 ? 0.34 : 0.42, 0.62, chip);
          float sc = mvn(vec3(p.x * 3.0 + p.y * 30.0, p.y * 3.0, p.z * 3.0 - p.y * 30.0));
          wear = max(wear, smoothstep(0.93, 0.97, sc) * step(0.55, mvn(p * 2.0 + 11.0)) * 0.8);
          base = mix(base, vec3(0.42, 0.41, 0.39) * (0.85 + 0.3 * fine), wear * (uKind < 2.5 || uKind > 3.5 ? 0.9 : 0.6));
          gRough = 0.8 - 0.1 * fine - 0.3 * wear + 0.1 * down;
          gMetal = (uKind < 0.5 ? 0.05 : 0.15) + 0.25 * wear;
          // a wreck: burnt dark; a hit: a white flash
          if (vState.y > 0.5) base = mix(vec3(dot(base, vec3(0.3, 0.5, 0.2))), base, 0.4) * 0.3;
          base = mix(base, vec3(1.0, 0.95, 0.8), clamp(vState.z * 6.0, 0.0, 1.0));
          diffuseColor.rgb = base;
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = gMetal;');
  };
  m.customProgramCacheKey = () => key;
  return m;
}
