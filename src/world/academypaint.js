// The Insectoids' Science Academy (v119): David's model (assets/insectoid-academy.gltf, MODELS.iacademy) painted in its
// shader as a living building in the same chitin as their units and HQ hive (units/insectpaint.js, world/insecthqview.js).
// It is drawn instanced (units/modelview.js), like the Mech Lab it stands in for: per instance the shell colour (the
// team colour worked into the chitin's brown; darkened for a ruin, white in a hit flash) and aState (team, ruined,
// flash). The model has no texture coordinates, so the look comes from where a point is in the building's own frame
// (its middle on the ground, +z its front, world units):
//   main  the block: overlapping scales and growth bands, mottling, pale where it faces up, mud near the ground and
//         veins of the team colour pulsing out from the middle. The raised middle is ribbed, with two rows of glowing
//         amber cells (its study chambers) and a glowing crown on top. At each end, under the raised hood, a doorway
//         with a glowing membrane (the front one, where its units come out, brighter).
//   pod   the four egg pods at the corners: pale shells lit amber from inside, dark veins, each breathing in its turn.
// A ruin is charred, cracked and dark.
import * as THREE from 'three';

const TIME = { value: 0 };
const TEAM = [new THREE.Color(0x3d8fe0), new THREE.Color(0xd9442e)];

const GLSL = `
  uniform float uTime; uniform vec3 uTeam[2];
  varying vec3 vP; varying vec3 vN; varying vec3 vState;
  float iaHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float iaNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(iaHash(i), iaHash(i + vec3(1, 0, 0)), f.x), mix(iaHash(i + vec3(0, 1, 0)), iaHash(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(iaHash(i + vec3(0, 0, 1)), iaHash(i + vec3(1, 0, 1)), f.x), mix(iaHash(i + vec3(0, 1, 1)), iaHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  vec2 iaFace(vec3 p, vec3 n) {
    if (abs(n.y) > 0.8) return p.xz;
    vec2 t = normalize(vec2(-n.z, n.x) + 1e-5);
    return vec2(dot(p.xz, t), p.y / max(0.35, length(n.xz)));
  }
  float iaBreath(float k) { return 0.72 + 0.28 * sin(uTime * 1.6 + k); }
`;

const PAINT = {
  main: `
    vec3 p = vP; float y = p.y, r = length(p.xz);
    vec2 uv = iaFace(p, n);
    vec2 q = uv * vec2(0.9, 1.3); q.x += step(0.5, fract(q.y * 0.5)) * 0.5;
    float scale = smoothstep(0.30, 0.52, length((fract(q) - vec2(0.5, 0.65)) * vec2(1.0, 1.4)));
    float band = smoothstep(0.42, 0.49, abs(fract(y * 1.4 + iaNoise(p * 0.9) * 0.5) - 0.5));
    float mott = iaNoise(p * 1.3) * 0.25 + iaNoise(p * 4.5) * 0.1;
    col = base * (0.82 + mott) * (1.0 - 0.2 * scale) * (1.0 - 0.22 * band);
    col *= 0.78 + 0.34 * smoothstep(-0.5, 0.9, n.y);
    col += vec3(0.06, 0.05, 0.035) * smoothstep(0.7, 0.98, n.y) * (1.0 - scale);
    col = mix(col, vec3(0.20, 0.16, 0.11) * (0.8 + mott), smoothstep(0.8, 0.05, y) * 0.7);
    // Veins of the side's colour, pulsing out from the middle.
    float vr = 1.0 - abs(iaNoise(vec3(p.x * 1.0, p.y * 1.2, p.z * 1.0)) * 2.0 - 1.0);
    float vein = smoothstep(0.955, 0.99, vr) * smoothstep(0.2, 1.0, y);
    col = mix(col, team * 0.5, vein * 0.85);
    glow += team * vein * (0.5 + 0.5 * sin(uTime * 2.2 - r * 0.8)) * 0.4;
    // The raised middle: ribs running up its faces, two rows of glowing cells, a glowing crown.
    if (y > 1.9 && max(abs(p.x), abs(p.z)) < 3.05) {
      float a = atan(p.z, p.x) * 8.0 / 3.14159;
      float rib = smoothstep(0.38, 0.5, abs(fract(a * 1.5) - 0.5));
      col *= 1.0 - 0.3 * rib;
      for (int k = 0; k < 2; k++) {
        float yc = k == 0 ? 2.55 : 3.3, h = k == 0 ? 0.22 : 0.16;
        float cell = smoothstep(0.42, 0.25, abs(fract(a * (k == 0 ? 1.5 : 1.0) + 0.5) - 0.5)) * smoothstep(h, h * 0.4, abs(y - yc));
        col = mix(col, vec3(0.35, 0.2, 0.06), cell);
        glow += vec3(1.0, 0.58, 0.14) * cell * 0.85 * iaBreath(floor(a * 1.5) * 1.7 + float(k));
      }
      float crown = smoothstep(4.0, 4.2, y);
      col = mix(col, vec3(0.9, 0.62, 0.22), crown);
      glow += mix(vec3(1.0, 0.6, 0.15), team, 0.35) * crown * (0.55 + 0.45 * sin(uTime * 2.6));
    }
    // The doorways at each end, under the raised hood.
    if (abs(p.z) > 5.25 && abs(p.x) < 1.72 && y > 0.9 && y < 2.55 && abs(n.z) > 0.5) {
      float front = step(0.0, p.z);
      float web = smoothstep(0.85, 0.98, 1.0 - abs(iaNoise(vec3(p.x * 2.5, p.y * 2.5, uTime * 0.2)) * 2.0 - 1.0));
      float edge = smoothstep(1.72, 1.45, abs(p.x)) * smoothstep(0.9, 1.1, y) * smoothstep(2.55, 2.3, y);
      col = mix(vec3(0.12, 0.08, 0.05), vec3(0.5, 0.3, 0.1), edge);
      glow += vec3(1.0, 0.55, 0.12) * edge * (0.35 + 0.45 * front + 0.3 * web) * iaBreath(1.3 + front);
    }
  `,
  pod: `
    vec3 p = vP; float y = p.y;
    vec3 c = vec3(sign(p.x) * 4.53, 1.33, sign(p.z) * 3.95);           // its middle (the pods are at the corners)
    vec3 d = p - c;
    float h = clamp(y / 2.7, 0.0, 1.0);
    float mott = iaNoise(p * 2.2) * 0.15;
    col = mix(base, vec3(0.78, 0.68, 0.48), 0.55) * (0.85 + mott);
    float vr = 1.0 - abs(iaNoise(vec3(d.x * 2.4, d.y * 1.4, d.z * 2.4)) * 2.0 - 1.0);
    float vein = smoothstep(0.9, 0.98, vr);
    col = mix(col, vec3(0.22, 0.12, 0.06), vein * 0.7);
    float inner = (1.0 - abs(h - 0.5) * 1.6) * (1.0 - vein * 0.8);
    glow += vec3(1.0, 0.55, 0.14) * inner * 0.45 * iaBreath(c.x * 0.7 + c.z * 1.3);
    col = mix(col, vec3(0.18, 0.14, 0.1), smoothstep(0.35, 0.0, y));
  `,
};

// One material per part kind ('main' or 'pod'), shared by every Science Academy (instanced).
export function academyMaterial(kind) {
  const m = new THREE.MeshPhongMaterial({ color: 0xffffff, flatShading: true, shininess: 34, specular: 0x3a3a3a });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = TIME;
    sh.uniforms.uTeam = { value: TEAM };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aState; varying vec3 vP; varying vec3 vN; varying vec3 vState;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN = normal; vState = aState;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 iaGlow = vec3(0.0);
        {
          vec3 n = normalize(vN), base = diffuseColor.rgb, col = base, glow = vec3(0.0);
          vec3 team = vState.x > 0.5 ? uTeam[1] : uTeam[0];
          ${PAINT[kind]}
          float dead = step(0.5, vState.y);
          float crack = smoothstep(0.93, 0.99, 1.0 - abs(iaNoise(vP * 1.4) * 2.0 - 1.0));
          diffuseColor.rgb = mix(col, vec3(0.05, 0.045, 0.04) * (1.0 - 0.6 * crack), dead);
          iaGlow = glow * (1.0 - dead) * (1.0 - clamp(vState.z * 6.0, 0.0, 1.0));
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += iaGlow;');
  };
  m.customProgramCacheKey = () => 'iacademy-' + kind;
  return m;
}
// The shared clock for the glow (seconds), set each time one is drawn.
export function tickAcademy() { TIME.value = performance.now() / 1000; }
