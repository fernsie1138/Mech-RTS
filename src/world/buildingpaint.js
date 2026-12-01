// The Mech Lab's and Barracks' paint (as the HQ's, world/hqview.js): David's models have no texture coordinates,
// so the look is worked out in the shader from where a point is on the model (its own frame: the main building's
// middle on the ground, +z its front, world units). Instanced (units/modelview.js): each instance carries its team,
// whether it is a wreck, and a hit flash (the aState attribute).
//   main   olive armour plates with seams and rivets over a concrete plinth, a row of slit windows (some lit), a
//          blast door with hazard stripes and a lamp on the front, a team-coloured band with chevrons, grime, and
//          the building's name stencilled on the roof;
//   tank   hoops, a team band and rust;   crate  ribs and team stripes;   pad  concrete with hazard edges;
//   valve  hazard yellow and black.
// Each building's layout (spec.paint in MODELS): heights of the plinth, windows, band and roof, where the door is,
// and where the name goes on the roof.
import * as THREE from 'three';

const TEAM = [new THREE.Color(0x3d8fe0), new THREE.Color(0xd9442e)];
const BASE = { main: 0x6f766a, tank: 0xb6b5aa, crate: 0x56634a, pad: 0x6c6e6b, valve: 0xe0a428, plain: 0x7d848a };

// A name in stencil letters (white on transparent), drawn once per name. '*' is an emblem instead: a ring with a
// star, which reads the same from any side (for a roof too narrow and split for a name).
const labels = {};
function labelTexture(text) {
  if (labels[text]) return labels[text];
  const c = document.createElement('canvas');
  c.width = 512; c.height = text === '*' ? 512 : 128;
  const g = c.getContext('2d');
  if (text === '*') {
    g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 34;
    g.beginPath(); g.arc(256, 256, 214, 0, Math.PI * 2); g.stroke();
    g.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 72 : 170; g.lineTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r); }
    g.closePath(); g.fill();
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return (labels[text] = t);
  }
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = 'bold 92px Impact, "Arial Black", sans-serif';
  g.fillText(text, 256, 68, 492);
  g.globalCompositeOperation = 'destination-out';
  for (let x = 30; x < 512; x += 37) g.fillRect(x, 10, 5, 110);                 // stencil cuts
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return (labels[text] = t);
}

const LIB = `
  float bpHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float bpNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(bpHash(i), bpHash(i + vec2(1, 0)), f.x), mix(bpHash(i + vec2(0, 1)), bpHash(i + vec2(1, 1)), f.x), f.y);
  }
  float bpGrid(vec2 p, vec2 cell, float w) { vec2 f = abs(fract(p / cell) - 0.5); return 1.0 - smoothstep(0.5 - w, 0.5 - w * 0.4, max(f.x, f.y)); }
  vec2 bpFace(vec3 p, vec3 n) {
    if (abs(n.y) > 0.75) return p.xz;
    vec2 t = normalize(vec2(-n.z, n.x) + 1e-5);
    return vec2(dot(p.xz, t), p.y);
  }
  vec3 bpHazard(vec2 uv) { return mix(vec3(0.85, 0.66, 0.12), vec3(0.08), step(0.5, fract((uv.x + uv.y) * 0.9))); }
`;

const PAINT = {
  main: `
    vec2 uv = bpFace(vP, n); float y = vP.y;
    if (abs(n.y) < 0.6) {
      if (y < uL.x) col = vec3(0.30, 0.31, 0.30) * (0.9 + 0.2 * bpNoise(uv * 3.0));                // concrete plinth
      else {
        // Armour plates (staggered) with rivets at their corners.
        vec2 q = vec2(uv.x + step(0.5, fract(y / 1.9 * 0.5)) * 1.0, y - uL.x);
        col *= 1.0 - 0.42 * bpGrid(q, vec2(2.0, 0.95), 0.03);
        vec2 r = abs(fract(q / vec2(2.0, 0.95)) - 0.5) - vec2(0.42, 0.36);
        col *= 1.0 + 0.3 * step(0.0, min(r.x, r.y) + 0.07) * (1.0 - smoothstep(0.0, 0.05, length(max(r, 0.0) * vec2(2.0, 0.95)) - 0.06));
        // Slit windows, some lit.
        if (y > uW.x && y < uW.y) {
          float cell = floor(uv.x / 1.5), fx = fract(uv.x / 1.5);
          float win = step(0.22, fx) * step(fx, 0.78) * step(uW.x + 0.08, y) * step(y, uW.y - 0.08);
          col = mix(col, vec3(0.16), step(0.16, fx) * step(fx, 0.84) - win);
          if (win > 0.5) {
            col = vec3(0.05, 0.08, 0.11);
            glow = step(0.4, bpHash(vec2(cell, floor(n.x * 3.0 + n.z * 7.0)))) * mix(vec3(0.55, 0.75, 0.85), vec3(0.95, 0.8, 0.5), bpHash(vec2(cell, 5.0))) * 0.5;
          }
        }
        // A team-coloured band with white chevrons.
        if (y > uB.x && y < uB.y) {
          col = team * 0.95;
          col = mix(col, vec3(0.9), step(0.88, fract(uv.x * 0.6 + abs(y - (uB.x + uB.y) * 0.5) * 0.9)));
        }
        col *= 1.0 - 0.18 * smoothstep(0.55, 1.0, bpNoise(vec2(uv.x * 4.0, y * 0.4))) * step(y, uW.x);   // grime runs
      }
      // The blast door on the front: ribbed leaves in a hazard-striped frame, a lamp above.
      if (n.z > 0.85 && abs(vP.x - uD.x) < uD.y && y < uD.z + 0.3) {
        float ax = abs(vP.x - uD.x), top = uD.z;
        if (y > top + 0.05 && y < top + 0.25 && ax < 0.22) { col = vec3(1.0, 0.85, 0.5); glow = vec3(1.0, 0.75, 0.35) * 0.6; }
        else if (y > top) col *= 0.8;
        else if (ax > uD.y - 0.25 || y > top - 0.16) col = bpHazard(vec2(vP.x * 3.0, y * 3.0));
        else { col = vec3(0.26, 0.28, 0.29) * (1.0 - 0.5 * step(0.8, fract(y / 0.3))); col *= 1.0 - 0.7 * (1.0 - smoothstep(0.0, 0.04, ax)); }
      }
      col *= 0.82 + 0.18 * smoothstep(0.3, 2.0, y);                                                // dirt toward the ground
    } else {
      // Roofs: plates, and the building's name stencilled on the main roof.
      col *= 0.92 - 0.3 * bpGrid(vP.xz, vec2(1.8, 1.8), 0.025);
      vec2 m = vec2(0.5 - (vP.x - uN.x) / uN.z, 0.5 - (vP.z - uN.y) / uN.w);
      if (uHasLabel > 0.5 && n.y > 0.6 && y > uL.y && m.x > 0.0 && m.x < 1.0 && m.y > 0.0 && m.y < 1.0) col = mix(col, mix(vec3(0.92), team, 0.25), texture2D(uLabel, m).a * 0.9);
    }
  `,
  tank: `
    vec2 uv = bpFace(vP, n); float y = vP.y;
    if (abs(n.y) < 0.75) {
      col *= 1.0 - 0.4 * step(0.92, fract(y / 0.7));
      if (abs(y - uB.w) < 0.22) col = team;
      col = mix(col, vec3(0.42, 0.26, 0.15), 0.4 * smoothstep(0.6, 1.0, bpNoise(vec2(uv.x * 5.0, y * 0.7))) * step(y, uB.w));
    } else col *= 0.9;
    col *= 0.85 + 0.15 * smoothstep(0.3, 1.5, y);
  `,
  crate: `
    vec2 uv = bpFace(vP, n);
    col *= 1.0 - 0.3 * bpGrid(uv, vec2(0.8, 0.8), 0.05);
    if (abs(n.y) < 0.75 && fract(vP.y * 0.6) < 0.12) col = team * 0.9;
    col *= 0.85 + 0.2 * bpNoise(uv * 2.0);
  `,
  pad: `
    vec2 uv = bpFace(vP, n);
    if (abs(n.y) > 0.75) col *= 0.9 + 0.2 * bpNoise(vP.xz * 0.5) - 0.3 * bpGrid(vP.xz, vec2(2.0, 2.0), 0.03);
    else col = mix(col * 0.8, bpHazard(uv * 1.4), 0.85);
  `,
  valve: `
    vec2 uv = bpFace(vP, n);
    col = bpHazard(uv * 2.0);
  `,
  plain: `
    col *= 0.9 + 0.2 * bpNoise(vP.xz * 2.0 + vP.y);
  `,
};

// A material for one part (`kind`) of a building with layout `L` (spec.paint): instanced, team from aState.
export function buildingMaterial(kind, L) {
  const m = new THREE.MeshLambertMaterial({ color: BASE[kind] ?? BASE.plain, flatShading: true });
  const uniforms = {
    uTeam0: { value: TEAM[0] }, uTeam1: { value: TEAM[1] },
    uL: { value: new THREE.Vector2(L.plinth, L.roof) },                       // plinth top, roof height
    uW: { value: new THREE.Vector2(...L.windows) },                           // window band
    uB: { value: new THREE.Vector4(L.band[0], L.band[1], 0, L.tankBand ?? 1.4) }, // team band; tank band height (w)
    uD: { value: new THREE.Vector3(...L.door) },                              // door: middle x, half width, top
    uN: { value: new THREE.Vector4(...L.name) },                              // name: middle x, z, width, depth
    uLabel: { value: L.label ? labelTexture(L.label) : null }, uHasLabel: { value: L.label ? 1 : 0 },    // (no name: label null)
  };
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aState; varying vec3 vP; varying vec3 vN; varying vec3 vState;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN = normal; vState = aState;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uTeam0; uniform vec3 uTeam1; uniform vec2 uL; uniform vec2 uW; uniform vec4 uB; uniform vec3 uD; uniform vec4 uN; uniform sampler2D uLabel; uniform float uHasLabel;
        varying vec3 vP; varying vec3 vN; varying vec3 vState;
        ${LIB}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 bpGlow = vec3(0.0);
        {
          vec3 n = normalize(vN), col = diffuse, glow = vec3(0.0), team = vState.x > 0.5 ? uTeam1 : uTeam0;
          ${PAINT[kind] || PAINT.plain}
          // A wreck: burnt dark, nothing lit. A hit: a white flash.
          col = mix(col, col * 0.18, vState.y);
          col = mix(col, vec3(1.0, 0.95, 0.8), clamp(vState.z * 6.0, 0.0, 1.0));
          diffuseColor.rgb = col;
          bpGlow = glow * (1.0 - vState.y);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += bpGlow;');
  };
  m.customProgramCacheKey = () => 'bp-' + kind;
  return m;
}
