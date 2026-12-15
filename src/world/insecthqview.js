// The Insectoids' HQ (v118): David's hive (assets/insectoid-hq.gltf, MODELS.ihq) painted in its shader as a living
// nest, in the same chitin as their units (units/insectpaint.js). The model has no texture coordinates, so the look
// comes from where a point is in the hive's own frame (its middle on the ground, +z its front, world units):
//   shell   the side's carapace (the team colour worked into the shell's brown, as on the units): overlapping
//           scales, growth bands, mottling, pale ridges where it faces up, mud near the ground, and veins of the
//           team colour that glow and pulse outward from the core;
//   pit     the hollow on top of the core: an amber glow that breathes, brightest at the bottom;
//   tunnel  the cut in the front arm where its units come out: dark, a glowing membrane at the far end;
//   stalk   ringed segments, paler toward the top, ending in a pulsing amber bulb.
// A ruin is charred black with nothing alight, the hive slumped and the stalk toppled (world/markers.js, setRuined).
import * as THREE from 'three';

const SHELL = new THREE.Color(0x4a3f30);
const GLSL = `
  uniform vec3 uShell; uniform vec3 uVein; uniform float uTime; uniform float uDead;
  varying vec3 vP; varying vec3 vN;
  float ihHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float ihNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(ihHash(i), ihHash(i + vec3(1, 0, 0)), f.x), mix(ihHash(i + vec3(0, 1, 0)), ihHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(ihHash(i + vec3(0, 0, 1)), ihHash(i + vec3(1, 0, 1)), f.x), mix(ihHash(i + vec3(0, 1, 1)), ihHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  // Coordinates on a face: along it and up it (on faces looking up, the ground plane).
  vec2 ihFace(vec3 p, vec3 n) {
    if (abs(n.y) > 0.8) return p.xz;
    vec2 t = normalize(vec2(-n.z, n.x) + 1e-5);
    return vec2(dot(p.xz, t), p.y / max(0.35, length(n.xz)));
  }
  // The breathing amber of the core.
  float ihBreath(float k) { return 0.75 + 0.25 * sin(uTime * 1.7 + k); }
`;

const PAINT = {
  main: `
    vec3 p = vP; float y = p.y, r = length(p.xz);
    vec2 uv = ihFace(p, n);
    // Overlapping scales: rows up the face, each staggered, darker at its lower rim.
    vec2 q = uv * vec2(0.85, 1.25); q.x += step(0.5, fract(q.y * 0.5)) * 0.5;
    vec2 c = fract(q) - vec2(0.5, 0.65);
    float scale = smoothstep(0.30, 0.52, length(c * vec2(1.0, 1.4)));
    float band = smoothstep(0.42, 0.49, abs(fract(y * 1.3 + ihNoise(p * 0.9) * 0.5) - 0.5));
    float mott = ihNoise(p * 1.3) * 0.25 + ihNoise(p * 4.5) * 0.1;
    col = uShell * (0.80 + mott) * (1.0 - 0.22 * scale) * (1.0 - 0.25 * band);
    // Pale ridges up top, dark crevices below; dried mud near the ground.
    col *= 0.78 + 0.34 * smoothstep(-0.5, 0.9, n.y);
    col += vec3(0.06, 0.05, 0.035) * smoothstep(0.7, 0.98, n.y) * (1.0 - scale);
    col = mix(col, vec3(0.20, 0.16, 0.11) * (0.8 + mott), smoothstep(0.9, 0.1, y) * 0.7);
    // Veins of the side's colour, pulsing out from the core.
    float vr = 1.0 - abs(ihNoise(vec3(p.x * 0.9, p.y * 1.1, p.z * 0.9)) * 2.0 - 1.0);
    float vein = smoothstep(0.955, 0.99, vr) * smoothstep(0.3, 1.2, y);
    float pulse = 0.5 + 0.5 * sin(uTime * 2.2 - r * 0.9);
    col = mix(col, uVein * 0.5, vein * 0.85);
    glow += uVein * vein * pulse * 0.4;
    // The pit in the core: glowing, brightest at the bottom.
    float pit = step(max(abs(p.x), abs(p.z)), 1.68) * step(4.3, y);
    if (pit > 0.5) {
      // Walls glistening, a bed of glowing eggs at the bottom (dark between them).
      float deep = smoothstep(5.6, 4.5, y);
      vec2 e = p.xz * 2.1; e.x += step(0.5, fract(e.y * 0.5)) * 0.5;
      float egg = smoothstep(0.46, 0.30, length(fract(e) - 0.5)) * step(0.8, n.y);
      float lit = 0.25 + 0.75 * egg;
      col = mix(vec3(0.22, 0.13, 0.06), mix(vec3(0.30, 0.17, 0.06), vec3(0.95, 0.66, 0.22), egg), deep);
      glow += vec3(1.0, 0.52, 0.10) * (0.15 + 0.75 * deep * lit) * ihBreath(dot(floor(e), vec2(1.7, 2.3)));
    }
    // The tunnel in the front arm: dark walls and floor, a glowing membrane at its far end.
    if (abs(p.x) < 1.56 && p.z > 3.6 && y < 4.05 && (abs(n.x) > 0.7 || n.y > 0.7 || n.z > 0.7)) {
      float end = smoothstep(6.0, 3.9, p.z);
      col = vec3(0.10, 0.08, 0.06) * (0.8 + mott);
      if (n.z > 0.7 && p.z < 4.1) {
        float web = smoothstep(0.85, 0.98, 1.0 - abs(ihNoise(vec3(p.x * 2.5, p.y * 2.5, uTime * 0.2)) * 2.0 - 1.0));
        col = vec3(0.45, 0.28, 0.10);
        glow += vec3(1.0, 0.55, 0.12) * (0.55 + 0.35 * web) * ihBreath(1.3);
      } else glow += vec3(1.0, 0.5, 0.1) * 0.22 * end * ihBreath(1.3);
    }
  `,
  spire: `
    vec3 p = vP; float y = p.y;
    float k = clamp((y - 4.0) / 5.3, 0.0, 1.0);                         // 0 at its foot, 1 at the tip
    float ring = smoothstep(0.36, 0.48, abs(fract(y * 1.6) - 0.5));
    float mott = ihNoise(p * 3.0) * 0.18;
    col = mix(uShell, vec3(0.62, 0.55, 0.42), 0.25 + 0.45 * k) * (0.85 + mott) * (1.0 - 0.4 * ring);
    col *= 0.8 + 0.3 * smoothstep(-0.5, 0.9, n.y);
    // Team-coloured bands low down, the amber bulb at the top.
    float tb = step(abs(fract(y * 0.5 + 0.25) - 0.5), 0.06) * step(y, 7.4);
    col = mix(col, uVein * 0.7, tb * 0.8);
    glow += uVein * tb * 0.35 * (0.6 + 0.4 * sin(uTime * 2.2 - y));
    float bulb = smoothstep(8.6, 9.2, y);
    col = mix(col, vec3(0.95, 0.65, 0.22), bulb);
    glow += vec3(1.0, 0.6, 0.15) * bulb * (0.5 + 0.6 * (0.5 + 0.5 * sin(uTime * 3.1)));
  `,
};

function material(kind, team) {
  const m = new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true, shininess: 34, specular: 0x3a3a3a });
  const tc = new THREE.Color(team);
  const uniforms = {
    uShell: { value: tc.clone().lerp(SHELL, 0.74) }, uVein: { value: tc.clone() },
    uTime: { value: 0 }, uDead: { value: 0 },
  };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position + aOff; vN = normal;')
      .replace('#include <common>', '#include <common>\nattribute vec3 aOff;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 ihGlow = vec3(0.0);
        {
          vec3 n = normalize(vN), col = diffuseColor.rgb, glow = vec3(0.0);
          ${PAINT[kind]}
          // A ruin: charred, cracked, nothing alight.
          float crack = smoothstep(0.93, 0.99, 1.0 - abs(ihNoise(vP * 1.4) * 2.0 - 1.0));
          diffuseColor.rgb = mix(col, vec3(0.05, 0.045, 0.04) * (1.0 - 0.6 * crack), uDead);
          ihGlow = glow * (1.0 - uDead);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += ihGlow;');
  };
  m.customProgramCacheKey = () => 'ihq-' + kind;
  return m;
}

// Build a hive's meshes into group g. parts: [{ key, geo }] from MODELS.ihq; team: its colour. The stalk is moved
// to stand on its own foot (so a ruin can topple it). Returns what markers.js needs (meshes, tick, setRuined).
export function buildInsectHQ(g, parts, team) {
  const mats = [], meshes = {};
  for (const { key, geo: g0 } of parts) {
    const geo = g0.clone(), m = material(key === 'spire' ? 'spire' : 'main', team);
    geo.computeBoundingBox();
    const b = geo.boundingBox, foot = key === 'spire' ? new THREE.Vector3((b.min.x + b.max.x) / 2, b.min.y, (b.min.z + b.max.z) / 2) : new THREE.Vector3();
    geo.translate(-foot.x, -foot.y, -foot.z);
    // (aOff: back to the hive's frame for the paint)
    const n = geo.attributes.position.count, off = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { off[i * 3] = foot.x; off[i * 3 + 1] = foot.y; off[i * 3 + 2] = foot.z; }
    geo.setAttribute('aOff', new THREE.BufferAttribute(off, 3));
    const o = new THREE.Mesh(geo, m);
    o.position.copy(foot);
    o.userData.foot = foot.clone();
    o.castShadow = o.receiveShadow = true;
    g.add(o);
    mats.push(m); meshes[key] = o;
  }
  return {
    meshes,
    tick(time) { for (const m of mats) m.userData.uniforms.uTime.value = time; },
    setRuined(dead) {
      for (const m of mats) m.userData.uniforms.uDead.value = dead ? 1 : 0;
      const s = meshes.spire;
      if (s) { s.rotation.set(dead ? 0.25 : 0, 0, dead ? -1.25 : 0); s.position.y = s.userData.foot.y * (dead ? 0.55 : 1); }
    },
  };
}
