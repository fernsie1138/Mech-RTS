// Where the player's home dropship lands (v130): before the match starts the player taps a spot in their landing
// zone (v133: a circle round the middle of their end of the map, its radius picked at random between LANDING.zoneMin
// and zoneMax; never over the halfway line between the two HQ markers). Pure: no three.js. The game (main.js) shows
// the choice, then flies the ship in and starts the match there.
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

// The middle of the player's end of the map: the edge on their HQ marker's side (from the enemy's marker), at its
// middle (a Long map's played strip: hf.hx).
export function endMiddle(markers, hf) {
  const P = markers.playerHQ || { x: 0, z: hf.half }, E = markers.enemyHQ || { x: -P.x, z: -P.z };
  const dx = P.x - E.x, dz = P.z - E.z;
  return Math.abs(dz) >= Math.abs(dx) ? { x: 0, z: Math.sign(dz || 1) * hf.half } : { x: Math.sign(dx) * hf.hx, z: 0 };
}
// The landing zone (v133): { x, z, r } round the middle of the player's end, r random in [zoneMin, zoneMax]
// (rand: 0..1). If the ship couldn't land anywhere in it, it grows (up to zoneMax, then without limit), so there is
// always somewhere to land. W as siteProblem's.
export function landingZone(W, rand = Math.random(), T = HOME_SHIP_TYPE) {
  const c = endMiddle(W.markers, W.hf);
  let r = LANDING.zoneMin + rand * (LANDING.zoneMax - LANDING.zoneMin);
  for (let k = 0; k < 12; k++, r += 15) { const z = { ...c, r: Math.round(r) }; if (anySite({ ...W, zone: z }, T)) return z; }
  return { ...c, r: Math.round(r) };
}
// Is there any spot in W.zone the ship can land on? (A grid of tries.)
function anySite(W, T) {
  const Z = W.zone;
  for (let v = -Z.r; v <= Z.r; v += 6) for (let u = -Z.r; u <= Z.r; u += 6) if (Math.hypot(u, v) <= Z.r && !siteProblem(W, Z.x + u, Z.z + v, T)) return true;
  return false;
}

// Can the ship land at (x, z)? W: { hf, nav, water, markers, zone }. Returns null if it can, else why not:
// 'edge' (too near the edge of the map), 'zone' (outside the landing zone W.zone, v133), 'half' (not in your half),
// 'point' (on a capture point),
// 'ground' (cliffs, buildings, water or steep ground under the pad).
export function siteProblem(W, x, z, T = HOME_SHIP_TYPE) {
  const { hf, nav, water, markers } = W, P = T.pad, R = P.half + P.blend;
  if (!hf.inPlay(x, z, R * 0.75)) return 'edge';
  if (W.zone && Math.hypot(x - W.zone.x, z - W.zone.z) > W.zone.r) return 'zone';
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
// Where the camera looks while the player chooses (v133): the part of the landing zone inside the map.
export function zoneView(zone, hf) {
  const ux = -Math.sign(zone.x), uz = -Math.sign(zone.z), k = Math.min(zone.r * 0.45, hf.half * 0.9);
  return { x: zone.x + ux * k, z: zone.z + uz * k, yaw: Math.atan2(-ux, -uz), span: zone.r * 2.2 };
}
// The middle of the player's half (where the camera looked while they chose, before v133) and how far it reaches.
export function halfView(markers, hf) {
  const P = markers.playerHQ, E = markers.enemyHQ;
  if (!P || !E) return { x: 0, z: 0, yaw: 0, span: hf.size };
  const dx = P.x - E.x, dz = P.z - E.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
  // (From the halfway line to the map's edge on that side, along the line between the markers.)
  let far = 0;
  for (let t = 0; t < hf.size; t += 4) { const x = (P.x + E.x) / 2 + ux * t, z = (P.z + E.z) / 2 + uz * t; if (!hf.inPlay(x, z)) break; far = t; }
  return { x: (P.x + E.x) / 2 + ux * far / 2, z: (P.z + E.z) / 2 + uz * far / 2, yaw: Math.atan2(ux, uz), span: Math.max(far, hf.hx * 2 * 0.8) };
}
