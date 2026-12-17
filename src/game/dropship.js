// Retreat (v129): a dropship the player calls into a campaign battle to pull their forces out (no three.js).
//
// call(x, z): it comes down on open, level ground near the spot (DROPSHIP.pad across, every class able to stand there)
// DROPSHIP.arrive seconds later. Once it has landed, units sent aboard (board: a move order to the foot of its ramp,
// u.boarding) are taken off the field when they reach it (Units.withdraw: no wreck, no kill), each kept as an entry in
// `aboard`. launch(): it takes off with them (DROPSHIP.launch s), then 'gone': the battle ends (main.js campaignEnd)
// and only the units aboard come through; anyone left behind is lost. It can't be shot at (it isn't a unit).
// Saved games keep it (save / load) and each unit's u.boarding.
import { DROPSHIP } from '../config.js';
import { entryOf, keepable } from './campaign.js';

export class Dropship {
  // units: Units; nav: NavGrid; hf: the heightfield; team: whose it is.
  constructor(units, nav, hf, team = 0) {
    Object.assign(this, { units, nav, hf, team });
    this.state = null;            // null | 'inbound' | 'landed' | 'launch' | 'gone'
    this.t = 0;                   // seconds in this state
    this.x = 0; this.z = 0; this.yaw = 0;
    this.aboard = [];             // { entry (a campaign roster entry), keep (can be kept as a veteran), vet, name, type }
    this.events = [];
  }
  get busy() { return !!this.state; }
  // The foot of its ramp (units walk there to board).
  get ramp() { return { x: this.x - Math.sin(this.yaw) * DROPSHIP.rampAt, z: this.z - Math.cos(this.yaw) * DROPSHIP.rampAt }; }
  // Seconds until touchdown (inbound).
  get eta() { return this.state === 'inbound' ? Math.max(0, DROPSHIP.arrive - this.t) : 0; }

  // Can it land with its middle at (x, z)?
  siteOk(x, z) {
    const hf = this.hf, R = DROPSHIP.pad;
    if (!hf.inPlay(x, z, R + 2)) return false;
    const last = this.nav.cost.length - 1, h0 = hf.heightAt(x, z);
    for (let r = 0; r <= R; r += R / 3) {
      const n = r ? Math.ceil(r * 1.4) + 4 : 1;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (!this.nav.passable(last, px, pz) || !this.nav.passable(Math.max(0, last - 1), px, pz) ||   // (the biggest class pushes through trees: the next one doesn't)
           Math.abs(hf.heightAt(px, pz) - h0) > DROPSHIP.flat) return false;
      }
    }
    return true;
  }
  // The nearest spot to (x, z) it can land on (rings out to DROPSHIP.search), or null.
  site(x, z) {
    if (this.siteOk(x, z)) return { x, z };
    for (let r = 2; r <= DROPSHIP.search; r += 2) {
      const n = Math.ceil(r * 1.2) + 6, a0 = Math.atan2(z, x);
      for (let k = 0; k < n; k++) {
        const a = a0 + (k / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (this.siteOk(px, pz)) return { x: px, z: pz };
      }
    }
    return null;
  }
  // Call it in to land near (x, z). Returns { x, z } or { error: 'busy' | 'nosite' }.
  call(x, z) {
    if (this.state) return { error: 'busy' };
    const s = this.site(x, z);
    if (!s) return { error: 'nosite' };
    this.x = s.x; this.z = s.z;
    // Nose toward the middle of the map, so the ramp faces away from it (toward home, mostly).
    this.yaw = Math.atan2(-s.x, -s.z);
    this.state = 'inbound'; this.t = 0;
    this.events.push({ type: 'shipCalled', x: s.x, z: s.z, eta: DROPSHIP.arrive });
    return { x: s.x, z: s.z, eta: DROPSHIP.arrive };
  }
  // Can this unit go aboard? (Not a structure, a laid bridge, or Mobile Infantry in the air.)
  canBoard(u) { return u.alive && u.team === this.team && !u.isStructure && !this.units.committed(u); }
  // Send units aboard (it must have landed). Returns how many were sent.
  board(list) {
    if (this.state !== 'landed') return 0;
    const go = list.filter(u => this.canBoard(u));
    if (!go.length) return 0;
    const r = this.ramp;
    for (const u of go) { this.units.order([u], 'move', r.x, r.z); u.boarding = true; }     // (each straight to the ramp, no formation)
    return go.length;
  }
  // Take off with whoever is aboard.
  launch() {
    if (this.state !== 'landed') return false;
    this.state = 'launch'; this.t = 0;
    for (const u of this.units.list) if (u.boarding) u.boarding = false;
    this.events.push({ type: 'shipLaunch', aboard: this.aboard.length });
    return true;
  }
  // Is (x, z) on it (a tap there sends the selection aboard)?
  near(x, z, extra = 1.5) { return !!this.state && Math.hypot(x - this.x, z - this.z) < DROPSHIP.pad + extra; }

  step(dt) {
    if (!this.state || this.state === 'gone') return;
    this.t += dt;
    if (this.state === 'inbound' && this.t >= DROPSHIP.arrive) {
      this.state = 'landed'; this.t = 0;
      this.events.push({ type: 'shipLanded', x: this.x, z: this.z });
    } else if (this.state === 'landed') {
      const r = this.ramp;
      for (const u of [...this.units.list]) {
        if (!u.boarding) continue;
        const rr = u.t.radius || 0, dShip = Math.hypot(u.x - this.x, u.z - this.z), dRamp = Math.hypot(u.x - r.x, u.z - r.z);
        // Close enough: aboard. (Stopped short in a crowd by the ramp: aboard too.)
        if (dShip < DROPSHIP.board + rr || dRamp < DROPSHIP.ramp + rr || (u.order !== 'move' && dRamp < DROPSHIP.pad + 4 + rr)) { this._embark(u); continue; }
        // (Another order since: no longer boarding.)
        if ((u.order !== 'move' && u.order !== 'idle') || (u.order === 'idle' && !u.goal)) u.boarding = false;
        else if (u.goal && Math.hypot(u.goal.x - r.x, u.goal.z - r.z) > DROPSHIP.pad) u.boarding = false;
      }
    } else if (this.state === 'launch' && this.t >= DROPSHIP.launch) {
      this.state = 'gone'; this.t = 0;
      this.events.push({ type: 'shipGone', aboard: this.aboard.length });
    }
  }
  _embark(u) {
    const keep = keepable(u);
    this.aboard.push({ entry: entryOf(u), keep, vet: u.vet ?? null, name: u.name, type: u.type });
    u.boarding = false;
    this.units.withdraw(u);
    this.events.push({ type: 'boarded', unit: u, aboard: this.aboard.length });
  }

  save() { return this.state ? { state: this.state, t: Math.round(this.t * 100) / 100, x: this.x, z: this.z, yaw: this.yaw, aboard: this.aboard.map(a => ({ ...a })) } : null; }
  load(s) {
    if (!s) return;
    Object.assign(this, { state: s.state, t: s.t || 0, x: s.x, z: s.z, yaw: s.yaw || 0, aboard: (s.aboard || []).map(a => ({ ...a })) });
    if (this.state === 'gone') { this.state = 'launch'; this.t = DROPSHIP.launch; }      // (ends again at once)
  }
}
