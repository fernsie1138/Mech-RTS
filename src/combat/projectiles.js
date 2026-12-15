// Projectiles (CLAUDE.md §9). Pure: no three.js.
//   Direct fire (mg, cannon): flies straight. A shot that will hit homes onto its target; a miss flies at a point
//   beside it. If the line runs into the ground or a standing wall on the way, it bursts there instead.
//   Shells and missiles (Heavy Mechs): an arc to a fixed aim point (where the target was), so fast units can dodge
//   them. Missiles leave at COMBAT.missileAngle (30°), a flatter arc than shells.
// On impact, onImpact(p, x, y, z, unitHit) is called: the owner applies damage through combat/damage.js.

import { COMBAT } from '../config.js';

// A missile's arc height: the path is a sine bump over the ground distance D, so it leaves at atan(pi * arc / D);
// arc = D tan(angle) / pi starts it at COMBAT.missileAngle degrees up.
const arcFor = (o, deg) => Math.hypot(o.to.x - o.from.x, o.to.z - o.from.z) * Math.tan(deg * Math.PI / 180) / Math.PI;
const ARCING = new Set(['shell', 'missile', 'smoke', 'mortar', 'flamearc']);   // (flamearc: the Insectoid Bomber's Fire Arc, v119)
export const BEAM_TIME = 0.5;           // a Pulse Laser beam shows this long

export class Projectiles {
  constructor(world, onImpact) {
    this.world = world;
    this.onImpact = onImpact;
    this.list = [];
    this.beams = [];                    // Pulse Laser beams being shown: { from, to, t }
  }

  // o: { kind, team, dmg, splash, from: {x,y,z}, to: {x,y,z}, speed, target (unit or null), willHit, shooter }
  fire(o) {
    const d = Math.hypot(o.to.x - o.from.x, o.to.y - o.from.y, o.to.z - o.from.z);
    const arc = o.kind === 'shell' || o.kind === 'smoke' || o.kind === 'flamearc' ? d * 0.3 : o.kind === 'missile' ? arcFor(o, COMBAT.missileAngle) : o.kind === 'mortar' ? arcFor(o, COMBAT.mortarAngle) : 0;
    const p = { ...o, x: o.from.x, y: o.from.y, z: o.from.z, t: 0, dur: Math.max(0.05, d / (o.speed || 1)), arc, alive: true };
    // A Pulse Laser hits at once (hitscan); its beam is only something to see for BEAM_TIME.
    if (o.hitscan) {
      p.x = o.to.x; p.y = o.to.y; p.z = o.to.z;
      this.beams.push({ from: { ...o.from }, to: { ...o.to }, t: BEAM_TIME });
      const unit = o.willHit && o.target?.alive ? o.target : null;
      this._impact(p, o.to.x, unit ? o.to.y : Math.max(o.to.y, this.world.hf.heightAt(o.to.x, o.to.z)), o.to.z, unit);
      return p;
    }
    this.list.push(p);
    return p;
  }

  step(dt) {
    const { hf, buildings } = this.world;
    for (const b of this.beams) b.t -= dt;
    if (this.beams.length) this.beams = this.beams.filter(b => b.t > 0);
    for (const p of this.list) {
      if (ARCING.has(p.kind)) {
        p.t += dt;
        const k = Math.min(1, p.t / p.dur);
        p.px = p.x; p.py = p.y; p.pz = p.z;
        p.x = p.from.x + (p.to.x - p.from.x) * k;
        p.z = p.from.z + (p.to.z - p.from.z) * k;
        p.y = p.from.y + (p.to.y - p.from.y) * k + Math.sin(Math.PI * k) * p.arc;
        if (k >= 1) {
          // Aimed fire that arcs (a mortar bomb) and was going to hit: it lands on the target if it is still there.
          const e = p.willHit && p.target?.alive && Math.hypot(p.target.x - p.to.x, p.target.z - p.to.z) < p.target.radius + 1.5 ? p.target : null;
          this._impact(p, p.to.x, e ? p.to.y : hf.heightAt(p.to.x, p.to.z), p.to.z, e);
        }
        continue;
      }
      // Direct fire: home onto the target if this shot hits.
      if (p.willHit && p.target && p.target.alive) { p.to.x = p.target.x; p.to.y = p.target.y + p.target.height * 0.55; p.to.z = p.target.z; }
      const dx = p.to.x - p.x, dy = p.to.y - p.y, dz = p.to.z - p.z, d = Math.hypot(dx, dy, dz), s = p.speed * dt;
      const k = d <= s ? 1 : s / d;
      // Check the path this step for ground or walls (sampled every half unit).
      const n = Math.max(1, Math.ceil(Math.min(d, s) / 0.5));
      let blocked = null;
      for (let i = 1; i <= n && !blocked; i++) {
        const t = k * i / n, x = p.x + dx * t, y = p.y + dy * t, z = p.z + dz * t;
        let top = hf.heightAt(x, z);
        if (buildings) top = Math.max(top, buildings.topAt(x, z));
        if (y < top && Math.hypot(x - p.from.x, z - p.from.z) > 1.5) blocked = { x, y, z };
      }
      p.px = p.x; p.py = p.y; p.pz = p.z;
      if (blocked) { this._impact(p, blocked.x, blocked.y, blocked.z, null); continue; }
      p.x += dx * k; p.y += dy * k; p.z += dz * k;
      if (k >= 1) {
        const hitUnit = p.willHit && p.target && p.target.alive ? p.target : null;
        this._impact(p, p.x, hitUnit ? p.y : Math.max(p.y, hf.heightAt(p.x, p.z)), p.z, hitUnit);
      }
    }
    this.list = this.list.filter(p => p.alive);
  }

  _impact(p, x, y, z, unit) {
    p.alive = false;
    this.onImpact(p, x, y, z, unit);
  }
}
