// The HQ's look (CLAUDE.md §9): David's model (assets/hq.gltf, MODELS.hq) painted in its shader to read as a
// sci-fi military command post. The model has no texture coordinates, so everything is worked out from where a
// point is on the model (its own frame: the main building's middle on the ground, +z its front):
//   main building  olive-grey armour plates with seams and rivets on the lower wall, a blast door with hazard
//                  stripes on the front, a row of lit slit windows on the upper storey, a team-coloured band below
//                  the roof, grime streaks, and "HQ" stencilled on the roof;
//   pad            concrete slabs with joints and oil stains, hazard stripes on its raised edges, and a landing
//                  circle in the low part in front;
//   mast           dark steel with red and white bands at the top and a blinking red light;
//   crate, tanks   painted equipment: ribs, hoops, team stripes, rust;
//   lights         amber landing lights that pulse.
// Pipes from the tanks into the building and units on the roof are extra geometry made here.
// One set of materials per HQ (team colour, ruined or not); uTime makes the lights pulse.
import * as THREE from 'three';

const COLORS = {
  main: 0x6f766a, mast: 0x3a3f44, crate: 0x56634a, pad: 0x6c6e6b, light: 0xe8a42a, tank: 0xb6b5aa, pipe: 0x7d848a, unit: 0x5b6168,
};
// Which kind of paint each part of MODELS.hq gets.
const KIND = { main: 'main', mast: 'mast', crate: 'crate', pad: 'pad', light0: 'light', light1: 'light', tank0: 'tank', tank1: 'tank' };

// Markings drawn once into a canvas: the left half "HQ" in stencil letters, the right half a landing circle with an H.
let marks = null;
function markTexture() {
  if (marks) return marks;
  const c = document.createElement('canvas');
  c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 512, 256);
  g.fillStyle = '#fff';
  g.font = 'bold 170px Impact, "Arial Black", sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('HQ', 128, 134);
  // Stencil gaps: thin vertical cuts through the letters.
  g.globalCompositeOperation = 'destination-out';
  for (const x of [72, 109, 160, 196]) g.fillRect(x, 40, 7, 190);
  g.fillRect(20, 128, 216, 6);
  g.globalCompositeOperation = 'source-over';
  // Landing circle with an H.
  g.strokeStyle = '#fff'; g.lineWidth = 14;
  g.beginPath(); g.arc(384, 128, 108, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 5;
  g.beginPath(); g.arc(384, 128, 88, 0, Math.PI * 2); g.stroke();
  g.fillRect(334, 70, 22, 116); g.fillRect(412, 70, 22, 116); g.fillRect(334, 117, 100, 22);
  marks = new THREE.CanvasTexture(c);
  marks.colorSpace = THREE.SRGBColorSpace;
  return marks;
}

const GLSL = `
  uniform vec3 uTeam; uniform float uTime; uniform float uDead; uniform sampler2D uMarks;
  varying vec3 vP; varying vec3 vN;
  float hqHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float hqNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hqHash(i), hqHash(i + vec2(1, 0)), f.x), mix(hqHash(i + vec2(0, 1)), hqHash(i + vec2(1, 1)), f.x), f.y);
  }
  // Seam lines on a grid (1 on the line), w: line half-width in cells.
  float hqGrid(vec2 p, vec2 cell, float w) { vec2 f = abs(fract(p / cell) - 0.5); return 1.0 - smoothstep(0.5 - w, 0.5 - w * 0.4, max(f.x, f.y)); }
  // Coordinates on a face: across it (horizontal) and up it; on top faces the ground plane.
  vec2 hqFace(vec3 p, vec3 n) {
    if (abs(n.y) > 0.75) return p.xz;
    vec2 t = normalize(vec2(-n.z, n.x));
    return vec2(dot(p.xz, t), p.y);
  }
  // Diagonal hazard stripes (yellow / black) along u.
  vec3 hqHazard(vec2 uv) { return mix(vec3(0.85, 0.66, 0.12), vec3(0.08), step(0.5, fract((uv.x + uv.y) * 0.9))); }
`;

// The paint for each kind of part (sets col, and glow for lit windows and lights).
const PAINT = {
  main: `
    vec2 uv = hqFace(vP, n); float y = vP.y;
    bool side = abs(n.y) < 0.75;
    if (side) {
      if (y < 1.25) col = vec3(0.30, 0.31, 0.30) * (0.9 + 0.2 * hqNoise(uv * 3.0));            // concrete plinth
      else if (y < 3.13) {
        // Lower wall: big armour plates, staggered, with rivets at the corners.
        vec2 q = vec2(uv.x + step(0.5, fract(y / 1.9 * 0.5)) * 1.1, y - 1.25);
        float seam = hqGrid(q, vec2(2.2, 0.95), 0.03);
        vec2 r = abs(fract(q / vec2(2.2, 0.95)) - 0.5) - vec2(0.42, 0.36);
        float rivet = 1.0 - smoothstep(0.0, 0.05, length(max(r, 0.0) * vec2(2.2, 0.95)) - 0.06);
        col *= 1.0 - 0.45 * seam;
        col = mix(col, col * 1.35, rivet * step(0.0, min(r.x, r.y) + 0.07));
        // The blast door, in the recess in the front face: two ribbed leaves, a hazard-striped frame, a lamp above.
        if (n.z > 0.85 && abs(vP.x) < 0.75) {
          float ax = abs(vP.x), top = 2.75;
          if (y > top + 0.05 && y < top + 0.22 && ax < 0.18) { col = vec3(1.0, 0.85, 0.5); glow = vec3(1.0, 0.75, 0.35) * 0.6; }
          else if (y > top) col *= 0.8;
          else if (ax > 0.56 || y > top - 0.14) col = hqHazard(vec2(vP.x * 3.0, y * 3.0));
          else {
            col = vec3(0.26, 0.28, 0.29) * (1.0 - 0.5 * step(0.8, fract(y / 0.3)));
            col *= 1.0 - 0.7 * (1.0 - smoothstep(0.0, 0.04, ax));                                  // the split between the leaves
          }
        }
      } else if (y < 3.3) col *= 0.7;                                                              // ledge
      else if (y < 4.55) {
        // Upper storey: a row of slit windows, some lit.
        float cell = floor(uv.x / 1.6), fx = fract(uv.x / 1.6);
        float win = step(0.2, fx) * step(fx, 0.8) * step(3.55, y) * step(y, 4.3);
        float frame = step(0.14, fx) * step(fx, 0.86) * step(3.48, y) * step(y, 4.37) - win;
        col *= 1.0 - 0.35 * hqGrid(vec2(uv.x, y - 3.3), vec2(1.6, 1.25), 0.04);
        col = mix(col, vec3(0.16), frame);
        if (win > 0.5) {
          float lit = step(0.35, hqHash(vec2(cell, floor(n.x * 3.0 + n.z * 7.0))));
          vec3 glass = mix(vec3(0.05, 0.08, 0.11), vec3(0.35, 0.65, 0.8), smoothstep(4.3, 3.55, y) * 0.35);
          col = glass;
          glow = lit * mix(vec3(0.55, 0.75, 0.85), vec3(0.95, 0.8, 0.5), hqHash(vec2(cell, 3.0))) * 0.55;
        }
        // Grime runs down from the window sills.
        col *= 1.0 - 0.18 * smoothstep(0.55, 1.0, hqNoise(vec2(uv.x * 4.0, y * 0.4))) * step(y, 3.55);
      } else if (y < 5.25) {
        // A team-coloured band with white chevrons.
        col = uTeam * 0.95;
        float ch = fract(uv.x * 0.6 + abs(y - 4.93) * 0.9);
        col = mix(col, vec3(0.9), step(0.88, ch) * step(abs(y - 4.93), 0.22));
      } else col *= 0.85;
      col *= 0.82 + 0.18 * smoothstep(0.6, 2.2, y);                                               // dirt toward the ground
    } else if (y > 5.6) {
      // The roof: plates, a walkway border, and HQ stencilled in the team colour's light.
      col *= 0.92 - 0.3 * hqGrid(vP.xz, vec2(1.8, 1.8), 0.025);
      vec2 m = vec2(0.5 - vP.x / 5.0, 0.5 - (vP.z - 1.7) / 2.5);        // (reads the right way up from behind the HQ, as its own side sees it)
      if (m.x > 0.0 && m.x < 1.0 && m.y > 0.0 && m.y < 1.0) {
        float a = texture2D(uMarks, vec2(m.x * 0.5, m.y)).a;
        col = mix(col, mix(vec3(0.92), uTeam, 0.25), a * 0.9);
      }
    }
  `,
  pad: `
    vec2 uv = hqFace(vP, n);
    if (abs(n.y) > 0.75) {
      // Concrete slabs with joints, weathering and oil stains.
      col *= 0.9 + 0.2 * hqNoise(vP.xz * 0.35) - 0.35 * hqGrid(vP.xz, vec2(3.0, 3.0), 0.02);
      col *= 1.0 - 0.35 * smoothstep(0.7, 0.95, hqNoise(vP.xz * 0.5 + 7.0));
      // The landing circle in the low part, and a yellow line out to it.
      vec2 m = (vP.xz - vec2(2.6, 14.2)) / 13.5 + 0.5;
      if (vP.y < 0.7 && m.x > 0.0 && m.x < 1.0 && m.y > 0.0 && m.y < 1.0) {
        float a = texture2D(uMarks, vec2(0.5 + m.x * 0.5, m.y)).a;
        col = mix(col, vec3(0.9, 0.86, 0.75), a * 0.85);
      }
      if (vP.y < 0.7 && abs(vP.x - 2.6) < 0.18 && vP.z < 7.5 && vP.z > 3.6) col = mix(col, vec3(0.85, 0.66, 0.12), step(0.4, fract(vP.z * 0.8)));
      // The raised apron round the building: a hazard border where it drops to the low part.
      if (vP.y > 1.2 && vP.z > 6.6) col = hqHazard(vec2(vP.x, vP.z));
    } else col = mix(col * 0.8, hqHazard(uv * 1.4), 0.85);                                           // edges: hazard stripes
  `,
  mast: `
    float y = vP.y;
    col *= 0.9 + 0.2 * hqNoise(vec2(y * 3.0, 0.0));
    if (n.y > 0.75) col *= 0.8;                                                                  // flat tops: plain steel
    else if (y > 9.6) col = mix(vec3(0.85), vec3(0.75, 0.12, 0.1), step(0.5, fract(y * 1.6)));
    if (y > 10.9) { col = vec3(0.9, 0.15, 0.1); glow = vec3(1.0, 0.1, 0.05) * step(0.5, fract(uTime * 0.8)); }
  `,
  crate: `
    vec2 uv = hqFace(vP, n);
    col *= 1.0 - 0.3 * hqGrid(uv, vec2(0.9, 0.9), 0.05);
    if (abs(n.y) < 0.75 && fract(vP.y * 0.5) < 0.12) col = uTeam * 0.9;
    col *= 0.85 + 0.2 * hqNoise(uv * 2.0);
  `,
  tank: `
    vec2 uv = hqFace(vP, n); float y = vP.y;
    if (abs(n.y) < 0.75) {
      col *= 1.0 - 0.4 * step(0.92, fract(y / 0.8));                                               // hoops
      if (y > 2.0 && y < 2.45) col = uTeam;
      col = mix(col, vec3(0.42, 0.26, 0.15), 0.4 * smoothstep(0.6, 1.0, hqNoise(vec2(uv.x * 5.0, y * 0.7))) * step(y, 2.0));   // rust runs
    } else col *= 0.9;
    col *= 0.85 + 0.15 * smoothstep(0.5, 2.0, y);
  `,
  light: `
    col = vec3(0.8, 0.55, 0.16) * (0.85 + 0.15 * step(0.5, fract(atan(vP.z - 7.5, vP.x) * 1.27)));
    glow = vec3(1.0, 0.6, 0.15) * (0.12 + 0.12 * sin(uTime * 3.0));
  `,
};

function material(kind, team) {
  const color = kind === 'main' ? COLORS.main : COLORS[kind];
  const m = new THREE.MeshLambertMaterial({ color, flatShading: true });
  const uniforms = { uTeam: { value: new THREE.Color(team) }, uTime: { value: 0 }, uDead: { value: 0 }, uMarks: { value: markTexture() } };
  m.userData.uniforms = uniforms;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vP; varying vec3 vN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 hqGlow = vec3(0.0);
        {
          vec3 n = normalize(vN), col = diffuseColor.rgb, glow = vec3(0.0);
          ${PAINT[kind]}
          // A ruin: burnt dark, nothing lit.
          diffuseColor.rgb = mix(col, col * 0.15, uDead);
          hqGlow = glow * (1.0 - uDead);
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += hqGlow;');
  };
  m.customProgramCacheKey = () => 'hq-' + kind;
  return m;
}

// Extra parts: pipes from the tanks into the building, and units on the roof. In the HQ's own frame.
// Straight out of each tank's side into the building's lower wall (two runs, at different heights).
const tankPipe = (cx, cz, y) => { const d = Math.hypot(cx, cz), ux = cx / d, uz = cz / d;
  return [[cx, y, cz], [ux * (d - 1.0), y, uz * (d - 1.0)], [ux * 3.3, y, uz * 3.3]]; };
const PIPES = [
  tankPipe(-4.85, 3.55, 2.5), tankPipe(-4.85, 3.55, 1.6),
  tankPipe(-2.65, 5.85, 2.5), tankPipe(-2.65, 5.85, 1.6),
  [[-4.4, 0.9, 4.6], [-3.9, 1.0, 5.0], [-3.3, 0.9, 5.4]],
  [[-6.1, 0.55, 7.9], [-5.8, 0.6, 6.4], [-5.5, 0.6, 5.0]],
];
function extras(team) {
  const out = [];
  const pipeMat = new THREE.MeshLambertMaterial({ color: COLORS.pipe, flatShading: true });
  for (const pts of PIPES) {
    const curve = new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p)));
    out.push(new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.17, 6), pipeMat));
  }
  // Roof units: an air plant and a fan housing, dark steel.
  const unitMat = new THREE.MeshLambertMaterial({ color: COLORS.unit, flatShading: true });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 1.0), unitMat);
  box.position.set(2.0, 6.15, -1.4);
  const fan = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.6, 0.45, 10), unitMat);
  fan.position.set(2.2, 6.08, 0.4);
  const grille = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.05, 10), new THREE.MeshLambertMaterial({ color: 0x24282c }));
  grille.position.set(2.2, 6.32, 0.4);
  out.push(box, fan, grille);
  for (const o of out) o.castShadow = o.receiveShadow = true;
  return { meshes: out, mats: [pipeMat, unitMat] };
}

// Build an HQ's meshes into group g. parts: [{ key, geo }] from MODELS.hq. Returns what setRuined / tick need.
export function buildHQ(g, parts, team) {
  const mats = [], meshes = {};
  for (const { key, geo } of parts) {
    const m = material(KIND[key] || 'main', team);
    const o = new THREE.Mesh(geo, m);
    o.castShadow = o.receiveShadow = true;
    g.add(o);
    mats.push(m); meshes[key] = o;
  }
  const ex = extras(team);
  for (const o of ex.meshes) g.add(o);
  const plain = ex.mats.map(m => ({ m, c: m.color.clone() }));
  return {
    meshes,
    tick(time) { for (const m of mats) m.userData.uniforms.uTime.value = time; },
    setRuined(dead) {
      for (const m of mats) m.userData.uniforms.uDead.value = dead ? 1 : 0;
      for (const { m, c } of plain) m.color.copy(c).multiplyScalar(dead ? 0.18 : 1);
      for (const o of ex.meshes) o.visible = !dead;                // (the building slumps: its pipes and roof units go with it)
    },
  };
}
