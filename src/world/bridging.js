// The Bridging Tank's bridge (v111): where a tank can lay one, and the deck it makes. Pure: no three.js.
//
// The tank drives up to the near bank, faces the far one and lays its six plates end to end along its own forward
// line (units/units.js layBridge). The deck's shape comes from David's model (assets/bridging-tank.gltf, drawn by
// units/artilleryview.js BRIDGE_TANK): along the tank's forward axis, `s` world units from its middle,
//   s0 .. s1  a ramp from the ground behind the hull up to the deck,
//   s1 .. s2  the flat deck, `top` above the ground under the tank (over the hull and across the gap),
//   s2 .. s3  a ramp down onto the far bank,
// `hw` either side of the line. Once laid it is a deck like a bridge's (Buildings.deckAt, the nav grid): anyone can
// cross it, both ways. It goes when the tank is destroyed.

// Model units (the glTF): the deployed plates run from z -1.48 to 4.79, the deck top at y 0, half width 0.53; the
// ground (bottom of the treads) at y -0.5563; the hull from z -0.5 to 0.75 (its middle at 0.125).
const M = { z: [-1.48, -0.48, 3.77, 4.79], top: 0, ground: -0.5563, half: 0.53, front: 0.75, mid: 0.125 };

export const BRIDGING = {
  K: 4,                              // model units -> world units (the tank is about 5 long, 4 wide: an Artillery's size)
  origin: [0, M.ground, M.mid],      // the model point on the unit's position (the middle of the hull, on the ground)
  search: 8,                         // a tap this close to water or a canyon counts as on it
  maxBack: 4,                        // how far back from the bank edge the tank may stand
  climb: 2.5,                        // the far bank may be at most this much higher or lower than the near one
};
const K = BRIDGING.K;
export const DECK = {
  s0: (M.z[0] - M.mid) * K, s1: (M.z[1] - M.mid) * K, s2: (M.z[2] - M.mid) * K, s3: (M.z[3] - M.mid) * K,
  top: (M.top - M.ground) * K, hw: M.half * K, front: (M.front - M.mid) * K,
};
// The widest gap one can span: from just ahead of the hull to partway down the far ramp.
DECK.maxGap = Math.floor(DECK.s2 + 1.5 - DECK.front - 0.5);

// A laid bridge's deck: { x, z, yaw (the tank's facing), gy (ground under the tank), rearY, farY (ground at its two
// ends) }. Height of the deck at (x, z), or null off it. pad: widen it (the nav grid's cells).
export function spanHeight(s, x, z, pad = 0) {
  const dx = x - s.x, dz = z - s.z, fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
  const along = dx * fx + dz * fz, side = dx * fz - dz * fx;
  if (Math.abs(side) > DECK.hw + pad || along < DECK.s0 - pad || along > DECK.s3 + pad) return null;
  const top = s.gy + DECK.top;
  if (along < DECK.s1) return s.rearY + (top - s.rearY) * Math.max(0, (along - DECK.s0) / (DECK.s1 - DECK.s0));
  if (along > DECK.s2) return top + (s.farY - top) * Math.min(1, (along - DECK.s2) / (DECK.s3 - DECK.s2));
  return top;
}

// The deck a tank standing at (x, z) facing yaw lays.
export function spanAt(hf, x, z, yaw) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  return { x, z, yaw, gy: hf.heightAt(x, z), rearY: hf.heightAt(x + fx * DECK.s0, z + fz * DECK.s0), farY: hf.heightAt(x + fx * DECK.s3, z + fz * DECK.s3) };
}
// Its middle and how far it reaches from there (to mark the nav grid).
export function spanReach(s) {
  const m = (DECK.s0 + DECK.s3) / 2;
  return { x: s.x + Math.sin(s.yaw) * m, z: s.z + Math.cos(s.yaw) * m, r: (DECK.s3 - DECK.s0) / 2 + DECK.hw + 2 };
}

// A Bridging Tank with its bridge down (v117): no unit picks it as a target by itself (and blasts aimed at others
// leave it be), so both sides cross it; an order to attack it still destroys it, and the bridge with it.
export const isBridge = u => u?.lay?.state === 'laid';

// When the tank is destroyed its plates fall (v117): the ground along the bridge's line, every `step` from s0 to
// s3, relative to the ground under the tank (the bed of the river or canyon below the gap). Kept on its wreck.
export const BED_STEP = 0.5;
export function bedProfile(hf, s) {
  const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw), out = [];
  for (let a = DECK.s0; a <= DECK.s3 + 1e-6; a += BED_STEP) out.push(Math.round((hf.heightAt(s.x + fx * a, s.z + fz * a) - s.gy) * 100) / 100);
  return out;
}
// Ground (relative) at `along` on a bed profile.
export function bedAt(bed, along) {
  const f = Math.max(0, Math.min(bed.length - 1, (along - DECK.s0) / BED_STEP)), i = Math.min(bed.length - 2, Math.floor(f));
  return bed[i] + (bed[i + 1] - bed[i]) * (f - i);
}

// Where a tank at `from` should lay a bridge for a tap at (x, z): across the water or canyon there, by the shortest
// line, from the bank nearer the tank. world: { hf, water, nav }. cls: the tank's nav class.
// Returns { x, z, yaw, gap } (where it stands and which way it faces) or { error: 'nowater' | 'wide' | 'bank', gap }.
export function planBridge(world, from, x, z, cls = 2) {
  const { hf, water, nav } = world;
  const wet = (px, pz) => !!water?.crossing(px, pz);
  // A crossing at the tap, or the nearest one close by.
  let c = wet(x, z) ? { x, z } : null;
  for (let r = 1; !c && r <= BRIDGING.search; r++) {
    for (let k = 0; k < 24 && !c; k++) { const a = k * Math.PI / 12, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (wet(px, pz)) c = { x: px, z: pz }; }
  }
  if (!c) return { error: 'nowater' };
  // The shortest line across through it.
  let best = null;
  for (let k = 0; k < 24; k++) {
    const a = k * Math.PI / 24, dx = Math.cos(a), dz = Math.sin(a);
    let t1 = 0, t2 = 0;
    while (t1 < 60 && wet(c.x + dx * t1, c.z + dz * t1)) t1 += 0.5;
    while (t2 < 60 && wet(c.x - dx * t2, c.z - dz * t2)) t2 += 0.5;
    if (!best || t1 + t2 < best.gap) best = { gap: t1 + t2, a: { x: c.x + dx * t1, z: c.z + dz * t1 }, b: { x: c.x - dx * t2, z: c.z - dz * t2 } };
  }
  const gap = best.gap;
  if (gap > DECK.maxGap) return { error: 'wide', gap };
  // From the bank nearer the tank to the other.
  const da = Math.hypot(best.a.x - from.x, best.a.z - from.z), db = Math.hypot(best.b.x - from.x, best.b.z - from.z);
  const near = da <= db ? best.a : best.b, far = da <= db ? best.b : best.a;
  const L = Math.hypot(far.x - near.x, far.z - near.z) || 1, fx = (far.x - near.x) / L, fz = (far.z - near.z) / L, yaw = Math.atan2(fx, fz);
  for (let back = 0.5; back <= BRIDGING.maxBack; back += 0.5) {
    const s = DECK.front + back;                       // the tank's middle, this far back from the near edge
    if (s + gap > DECK.s2 + 1.5) break;                // (any further back and the far ramp lands in the water)
    const px = near.x - fx * s, pz = near.z - fz * s;
    // Room for the hull: its middle, front and back corners on open ground it can stand on.
    const ok = [[0, 0], [DECK.front, 0], [-DECK.front, 0], [DECK.front, 1.6], [DECK.front, -1.6], [-DECK.front, 1.6], [-DECK.front, -1.6]].every(([a, b]) => {
      const qx = px + fx * a + fz * b, qz = pz + fz * a - fx * b;
      return !wet(qx, qz) && (!nav || nav.passable(cls, qx, qz)) && Math.abs(qx) < hf.hx - 2 && Math.abs(qz) < hf.size / 2 - 2;
    });
    if (!ok) continue;
    // The far ramp lands on dry ground not too far above or below.
    const span = spanAt(hf, px, pz, yaw), lx = px + fx * DECK.s3, lz = pz + fz * DECK.s3;
    if (wet(lx, lz) || Math.abs(span.farY - span.gy) > BRIDGING.climb) continue;
    return { x: px, z: pz, yaw, gap };
  }
  return { error: 'bank', gap };
}
