// Smoke screens (CLAUDE.md §9): clouds left by Artillery smoke shells. Pure: no three.js.
// A cloud grows to SMOKE.radius over SMOKE.grow seconds, hangs for 20-40 s and blocks line of sight through it
// (a cylinder SMOKE.height tall over the ground where it landed) until it thins out in its last SMOKE.thin seconds.
// Sight lines (combat/los.js) and the fog of war (game/vision.js) both test it. It doesn't stop shots.
import { SMOKE } from '../config.js';

export class Smoke {
  constructor(hf) { this.hf = hf; this.list = []; }

  // A new cloud at (x, z) lasting `life` seconds.
  add(x, z, life) {
    const c = { x, z, y: this.hf.heightAt(x, z), t: 0, life };
    this.list.push(c);
    return c;
  }
  step(dt) {
    for (const c of this.list) c.t += dt;
    if (this.list.some(c => c.t >= c.life)) this.list = this.list.filter(c => c.t < c.life);
  }
  radius(c) { return SMOKE.radius * Math.min(1, 0.25 + 0.75 * c.t / SMOKE.grow); }
  blocking(c) { return c.t < c.life - SMOKE.thin; }

  // Does the line from a to b pass through a cloud?
  blocks(ax, ay, az, bx, by, bz) {
    for (const c of this.list) {
      if (!this.blocking(c)) continue;
      const r = this.radius(c), vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz;
      // Nearest point of the line (seen from above) to the cloud's middle; the cloud is r wide there at most.
      const t = L2 > 1e-9 ? Math.max(0, Math.min(1, ((c.x - ax) * vx + (c.z - az) * vz) / L2)) : 0;
      const px = ax + vx * t, pz = az + vz * t, d = Math.hypot(px - c.x, pz - c.z);
      if (d >= r) continue;
      // Its half-length inside the circle, and the lowest height of the line over that stretch.
      const L = Math.sqrt(L2) || 1, half = Math.sqrt(r * r - d * d) / L;
      const t0 = Math.max(0, t - half), t1 = Math.min(1, t + half);
      const y = Math.min(ay + (by - ay) * t0, ay + (by - ay) * t1);
      if (y < c.y + SMOKE.height) return true;
    }
    return false;
  }
  // Top of the smoke over (x, z), or -Infinity (for the fog of war's sight rays).
  top(x, z) {
    let top = -Infinity;
    for (const c of this.list) if (this.blocking(c) && Math.hypot(x - c.x, z - c.z) < this.radius(c)) top = Math.max(top, c.y + SMOKE.height);
    return top;
  }
  clear() { this.list.length = 0; }
}
