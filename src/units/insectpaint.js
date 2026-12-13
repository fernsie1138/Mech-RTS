// The Insectoids' look (v109): a chitin shell instead of the human mechs' painted armour. Flat-shaded, a little glossy,
// with growth bands across each part, mottling, pale ridges along the top and darker crevices. The colour per instance
// (team-tinted carapace, dark legs; the hit flash and the wreck's charring) comes from the instance colour, as on the
// other models (units/modelview.js).
import * as THREE from 'three';

export function chitinMaterial() {
  const m = new THREE.MeshPhongMaterial({ flatShading: true, shininess: 38, specular: 0x3a3a3a });
  m.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPartPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPartPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vPartPos;
        float chHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float chNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(chHash(i), chHash(i + vec3(1, 0, 0)), f.x), mix(chHash(i + vec3(0, 1, 0)), chHash(i + vec3(1, 1, 0)), f.x), f.y),
                     mix(mix(chHash(i + vec3(0, 0, 1)), chHash(i + vec3(1, 0, 1)), f.x), mix(chHash(i + vec3(0, 1, 1)), chHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec3 p = vPartPos;
          // Growth bands: thin dark lines across the shell, a little wavy.
          float w = p.y * 2.6 + (p.x + p.z) * 0.9 + chNoise(p * 1.7) * 0.6;
          float band = smoothstep(0.40, 0.49, abs(fract(w) - 0.5));
          // Mottling, and fine pitting.
          float mott = chNoise(p * 2.2) * 0.22 + chNoise(p * 7.0) * 0.08;
          // Pale ridges where the shell faces up, darker crevices where it faces down.
          float up = normalize(cross(dFdx(p), dFdy(p))).y;
          diffuseColor.rgb *= (1.0 - 0.35 * band) * (0.84 + mott) * (0.78 + 0.32 * smoothstep(-0.6, 0.9, up));
          diffuseColor.rgb += vec3(0.05, 0.045, 0.03) * smoothstep(0.75, 0.98, up) * (1.0 - band);
        }`);
  };
  m.customProgramCacheKey = () => 'insect-chitin';
  return m;
}
