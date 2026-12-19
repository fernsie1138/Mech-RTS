// Where the player's home dropship lands (v130): before the match starts the player taps a spot anywhere in their
// half of the map (the half on their HQ marker's side of the line halfway between the two HQ markers). Pure: no
// three.js. The game (main.js) shows the choice, then flies the ship in and starts the match there.
import { HOME_SHIP_TYPE, LANDING } from '../config.js';

// How far (x, z) is inside the player's half: + on their side of the halfway line, - over it.
export function intoHalf(markers, x, z) {
  const P = markers.playerHQ, E = markers.enemyHQ;
  if (!P || !E) return Infinity;
  const dx = P.x - E.x, dz = P.z - E.z, d = Math.hypot(dx, dz) || 1;
  return ((x - (P.x + E.x) / 2) * dx + (z - (P.z + E.z) / 2) * dz) / d;
}
// The way the ship faces on a spot: toward the middle of the map (as every HQ: units.addStructure's faceMiddle).
export const yawAt = (x, z) => (Math.hypot(x, z) > 1 ? Math.atan2(-x, -z) : Math.PI);

// Can the ship land at (x, z)? W: { hf, nav, water, markers }. Returns null if it can, else why not:
// 'edge' (too near the edge of the map), 'half' (not in your half), 'point' (on a capture point),
// 'ground' (cliffs, buildings, water or steep ground under the pad).
export function siteProblem(W, x, z, T = HOME_SHIP_TYPE) {
  const { hf, nav, water, markers } = W, P = T.pad, R = P.half + P.blend;
  if (!hf.inPlay(x, z, R * 0.75)) return 'edge';
  if (intoHalf(markers, x, z) < LANDING.half + P.half) return 'half';
  if ((markers.capturePoints || []).some(c => Math.hypot(c.x - x, c.z - z) < LANDING.point + P.half * 0.5)) return 'point';
  const yaw = yawAt(x, z), c = Math.cos(yaw), s = Math.sin(yaw), last = nav.cost.length - 1;
  let lo = Infinity, hi = -Infinity;
  for (let v = -P.half; v <= P.half + 0.01; v += LANDING.step) for (let u = -P.half; u <= P.half + 0.01; u += LANDING.step) {
    const lz = v + P.z, px = x + u * c + lz * s, pz = z - u * s + lz * c;
    if (!nav.passable(last, px, pz)) return 'ground';            // (the biggest class: trees don't count, the landing flattens them)
    const g = hf.heightAt(px, pz);
    if (water && water.levelAt(px, pz) > g - 0.05) return 'ground';
    lo = Math.min(lo, g); hi = Math.max(hi, g);
  }
  return hi - lo > LANDING.flat ? 'ground' : null;
}

// The site for a tap at (x, z): there if the ship can land there, else the nearest spot within LANDING.search that it
// can; { x, z, yaw } or { why } (the tapped spot's problem) if there is none.
export function siteNear(W, x, z, T = HOME_SHIP_TYPE) {
  const why = siteProblem(W, x, z, T);
  if (!why) return { x, z, yaw: yawAt(x, z) };
  for (let r = 3; r <= LANDING.search; r += 3) {
    const n = Math.ceil(r * 0.8) + 6;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (!siteProblem(W, px, pz, T)) return { x: px, z: pz, yaw: yawAt(px, pz) };
    }
  }
  return { why };
}
// The middle of the player's half (where the camera looks while they choose) and how far it reaches.
export function halfView(markers, hf) {
  const P = markers.playerHQ, E = markers.enemyHQ;
  if (!P || !E) return { x: 0, z: 0, yaw: 0, span: hf.size };
  const dx = P.x - E.x, dz = P.z - E.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
  // (From the halfway line to the map's edge on that side, along the line between the markers.)
  let far = 0;
  for (let t = 0; t < hf.size; t += 4) { const x = (P.x + E.x) / 2 + ux * t, z = (P.z + E.z) / 2 + uz * t; if (!hf.inPlay(x, z)) break; far = t; }
  return { x: (P.x + E.x) / 2 + ux * far / 2, z: (P.z + E.z) / 2 + uz * far / 2, yaw: Math.atan2(ux, uz), span: Math.max(far, hf.hx * 2 * 0.8) };
}
