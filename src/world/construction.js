// Construction by Engineers: walls, auto turrets, trenches, Mech Labs and Barracks (see BUILD in config.js).
// Pure: no three.js.
//
// A job is one wall (10 units), one turret, or one 10-unit length of trench; a line drawn with a finger is split
// into several jobs. Jobs are paid for when ordered. Each Engineer works through its own list of jobs in order:
// it walks to the site and works on it; several Engineers on the same job share the work. New orders queue up
// behind the current ones. A job stays on the map
// as a site until it is finished, so if its Engineers are sent elsewhere (or destroyed), tapping the site with
// Engineers selected sets them back to work on it.
//   wall:   appears as a building (world.buildings) when finished; it blocks movement and line of sight.
//   turret: a structure (units.structures) that rises out of the ground as it is built and starts shooting
//           when finished. It can be shot at while being built.
//   trench: dug progressively as the Engineer works along it. The spoil is heaped on the side facing the enemy.
//           Small sandbags (v73) are laid two high along its front edge (the enemy side) as it is dug.
//   foxhole: a small round hole for a squad (v73), dug with a tap, ringed with two layers of sandbags. Heavy cover
//           for Infantry only (COMBAT.foxholeCover, los.js), and Infantry in it see further with rank.
//   Sandbags (this.bags: { x, z, rot, k: layer }) are scenery drawn by sandbagview.js; a blast knocks down those
//   within its reach (knockBags, from damage.js). They are kept in saved games.
//   ztrench: a zig-zag trench (v141): thinner than a trench and zig-zagging along its line (FEATURE.ZIGZAG), so a
//           blast reaches less of it. Cover for Infantry only (COMBAT.zigzagSplash, los.js). Sandbags along its front.
//   bunker: (v141) the map's concrete pillbox (world/buildings.js), a building (world.buildings) when finished, like a
//           wall; Infantry go into it. Placed like a Fighting Position; its side can demolish it.
//   fob:    a Forward Operating Base (v75): a structure like a Mech Lab, but anywhere on the map; Infantry resupply
//           at it, and a turret on its octagon pad costs no Battle Value (like the HQ's pads).
//   reslab: a Research Lab (v86): placed like a Mech Lab, but only once the side has a Mech Lab and Barracks standing
//           (STRUCTURE_TYPES.reslab.needs; order refuses with 'needs'). It researches upgrades (game/match.js research).
//   mechlab, barracks: production buildings (structures, like a turret: they rise as they are built and start
//           making units once finished). Their middle must be within BUILD.nearHQ of their side's HQ, and they
//           can't stand where the HQ's units come out.
// Kinds are a table (BUILD), so new things to build (e.g. factories) slot in the same way.
//
// Repair: a Engineer ordered to repair a friendly mech, turret or HQ walks over and mends it (UNIT_TYPES.builder.repair
// hp per second; several Engineers add up) until it is whole. Engineers only repair when ordered to (the player
// picks what to mend). Repairs are free.
// Infantry can't be repaired (they get lost soldiers back by resupplying at the HQ).
// Bridges can't be repaired (v111): a Bridging Tank lays a bridge of its own instead (units/units.js layBridge).
//
// Demolish: a Engineer ordered to take down one of its side's turrets, walls (ones Engineers made) or its FOB (v111)
// walks over and takes it apart (BUILD.demolish x its build time; several Engineers share the work). It is gone
// without rubble or a wreck, and BUILD.refund of its cost comes back. An unfinished turret or FOB can be taken down
// too. A FOB's pad turret (and one being built there) goes with it, with nothing back for it.
import { BUILD, MAP_SIZE, MAP_W, SITE_KINDS, POINT_KINDS, HQ_TYPE } from '../config.js';
import { FEATURE } from '../terrain/surface.js';
import { flattenFootprint } from './buildings.js';
import { STRUCTURE_TYPES, structureType, structureBlockers, faceMiddle } from '../units/units.js';
import { hasEquip } from '../units/weapons.js';

// What Infantry with Entrenching Tools (v74) can dig, like an Engineer.
export const DIG_KINDS = ['trench', 'ztrench', 'foxhole', 'fpos'];     // (fpos: a Fighting Position, v124; ztrench: v141)
// Dug along a line, section by section (a trench, or a zig-zag one, v141).
export const TRENCH_KINDS = ['trench', 'ztrench'];
// Buildings Engineers put up that become part of world.buildings when finished (v122 walls, v141 bunkers).
const isTr = k => TRENCH_KINDS.includes(k);

// (v141) A zig-zag trench's line: how far its middle swings off the straight line at distance t along a section
// of length len (a triangle wave, 0 at both ends so sections join), and the corners of that line as [along, across].
export function zigPeriod(len) { const P = BUILD.ztrench.period; return len / Math.max(1, Math.round(len / P)); }
export function zigAt(t, len) {
  const P = zigPeriod(len), f = ((t / P) % 1 + 1) % 1, A = BUILD.ztrench.amp;
  return A * (f < 0.25 ? 4 * f : f < 0.75 ? 2 - 4 * f : 4 * f - 4);
}
export function zigCorners(len) {
  const P = zigPeriod(len), out = [[0, 0]];
  for (let t = P / 4; t < len - 1e-6; t += P / 2) out.push([t, zigAt(t, len)]);
  out.push([len, 0]);
  return out;
}
// Distance from (along, across) to the zig-zag line, and the across offset of its nearest point (in section terms).
function zigDist(a, c, corners) {
  let best = Infinity;
  for (let k = 0; k + 1 < corners.length; k++) {
    const [a0, c0] = corners[k], [a1, c1] = corners[k + 1];
    if (a < a0 - 3 || a > a1 + 3) continue;
    const va = a1 - a0, vc = c1 - c0, L2 = va * va + vc * vc || 1, t = Math.max(0, Math.min(1, ((a - a0) * va + (c - c0) * vc) / L2));
    const d = Math.hypot(a - (a0 + va * t), c - (c0 + vc * t));
    if (d < best) best = d;
  }
  return best;
}

// A small sandbag: length (along the line), depth, height.
export const SANDBAG = { len: 0.62, wid: 0.34, h: 0.2, lip: 0.2 };   // lip: how far beyond the trench edge they sit

let nextJob = 1;
export const newJobId = () => nextJob++;

export class Construction {
  // world: { hf, surface, water, buildings, nav, units }   pay(team, cost): true if paid (sandbox: always)
  // onBuilding(): called after a wall is added to world.buildings (the view redraws them)
  // refund(team, credits): power given back (demolished things)
  constructor(world, { pay = () => true, refund = () => {}, onBuilding = () => {}, enemyDir = team => (team === 0 ? -1 : 1), allowed = null } = {}) {
    this.world = world;
    this.allowed = allowed;          // (team, kind): whether that side's faction may build it (v115)
    this.pay = pay;
    this.refund = refund;
    this.onBuilding = onBuilding;
    this.enemyDir = enemyDir;        // which way (z) the enemy is from a team: spoil banks face that way
    this.jobs = [];
    this.events = [];                // { type: 'built' | 'work', job, x, y, z } for the view and HUD
    this.bags = [];                  // sandbags along trenches and round foxholes: { x, z, rot, k (layer 0 / 1) }
    this.bagsVersion = 0;            // bumped when bags are laid or knocked down (the view redraws)
  }

  get units() { return this.world.units; }

  // Can unit u work on this kind of job? Engineers: anything. Infantry squads carrying Entrenching Tools (with
  // the soldier to use them, and not inside a building): trenches and foxholes.
  canBuild(u, kind) {
    if (!u?.alive) return false;
    if (u.t.repair) return true;                     // (an Engineer)
    return DIG_KINDS.includes(kind) && !!u.t.infantry && u.garrison == null && hasEquip(u, 'etool');
  }
  // Can it dig at all (the panel shows for it)?
  canDig(u) { return this.canBuild(u, 'trench'); }

  // Plan jobs for a line from a to b (or a single piece at a when b is null / too close). Returns
  // [{ kind, x, z, rot, ax, az, bx, bz, len, ok }]: ok = false where it can't be built.
  // team: whose (a Mech Lab or Barracks must be near that side's HQ).
  plan(kind, ax, az, bx = null, bz = null, defaultRot = 0, team = 0) {
    const spec = BUILD[kind], out = [];
    if (kind === 'turret') {
      // On one of the yellow octagons on the HQ's pad (HQ_TYPE.turretPads): it snaps onto it, and costs no Battle Value.
      const pad = this.turretPad(ax, az, team);
      if (pad) { out.push({ kind, x: pad.x, z: pad.z, rot: 0, pad: true, lift: pad.lift, ok: !this._padTaken(pad) }); return out; }
      out.push({ kind, x: ax, z: az, rot: 0, ok: this._siteOk(kind, ax, az) });
      return out;
    }
    if (kind === 'foxhole') {
      out.push({ kind, x: ax, z: az, rot: 0, ok: this._siteOk(kind, ax, az) });
      return out;
    }
    if (SITE_KINDS.includes(kind)) {
      const rot = faceMiddle(ax, az, team), why = this._buildingSite(kind, ax, az, rot, team);
      out.push({ kind, x: ax, z: az, rot, ok: !why, why });
      return out;
    }
    if (kind === 'wall') return this._planWall(ax, az, bx, bz, defaultRot);
    if (kind === 'fpos' || kind === 'bunker') {
      // One, centred on the line drawn (or the tap), its front across it; it isn't stretched by a longer line.
      const L0 = bx === null ? 0 : Math.hypot(bx - ax, bz - az), rot = L0 >= 2 ? Math.atan2(-(bz - az), bx - ax) : defaultRot;
      const x = L0 >= 2 ? (ax + bx) / 2 : ax, z = L0 >= 2 ? (az + bz) / 2 : az, dx = Math.cos(rot), dz = -Math.sin(rot), hw = spec.hw;
      const item = { kind, x, z, rot, ax: x - dx * hw, az: z - dz * hw, bx: x + dx * hw, bz: z + dz * hw, len: 2 * hw };
      item.ok = kind === 'fpos' ? this._fposOk(item) : this._bunkerOk(item);
      out.push(item);
      return out;
    }
    let dx = bx === null ? 0 : bx - ax, dz = bz === null ? 0 : bz - az, L = Math.hypot(dx, dz);
    if (L < spec.len * 0.5) {
      // A single piece centred on a, across the view (defaultRot).
      dx = Math.cos(defaultRot); dz = -Math.sin(defaultRot); L = spec.len;
      ax -= dx * L / 2; az -= dz * L / 2;
    } else { dx /= L; dz /= L; }
    const n = Math.max(1, Math.round(L / spec.len)), seg = L / n, rot = Math.atan2(-dz, dx);
    for (let k = 0; k < n; k++) {
      const sx = ax + dx * seg * k, sz = az + dz * seg * k, ex = sx + dx * seg, ez = sz + dz * seg;
      const x = (sx + ex) / 2, z = (sz + ez) / 2;
      out.push({ kind, x, z, rot, ax: sx, az: sz, bx: ex, bz: ez, len: seg, capA: k === 0, capB: k === n - 1, ok: this._siteOk(kind, x, z, sx, sz, ex, ez) });
    }
    return out;
  }

  // A wall line (v122): it starts (and ends) on a wall's end tower within BUILD.wall.snap, then runs along the line
  // wherever there's room, stopping right against whatever is in its way (_wallFree) and going on beyond it; each free
  // stretch is split into pieces about BUILD.wall.len long (at most 1.25 x). Nothing free: one piece, ok false.
  _planWall(ax, az, bx, bz, defaultRot) {
    const W = BUILD.wall, out = [];
    let dx = bx === null ? 0 : bx - ax, dz = bz === null ? 0 : bz - az, L = Math.hypot(dx, dz);
    if (L < W.len * 0.5) { dx = Math.cos(defaultRot); dz = -Math.sin(defaultRot); L = W.len; ax -= dx * L / 2; az -= dz * L / 2; }
    else { dx /= L; dz /= L; }
    let ex = ax + dx * L, ez = az + dz * L;
    const ends = this.wallEnds(), near = (x, z, not) => {
      let best = null, bd = W.snap;
      for (const e of ends) { const d = Math.hypot(e.x - x, e.z - z); if (e !== not && d < bd) { bd = d; best = e; } }
      return best;
    };
    const ja = near(ax, az, null), jb = near(ex, ez, ja);
    if (ja) { ax = ja.x; az = ja.z; }
    if (jb) { ex = jb.x; ez = jb.z; }
    dx = ex - ax; dz = ez - az; L = Math.hypot(dx, dz);
    const rot = L > 1e-6 ? Math.atan2(-dz, dx) : defaultRot;
    const bad = () => [{ kind: 'wall', x: (ax + ex) / 2, z: (az + ez) / 2, rot, ax, az, bx: ex, bz: ez, len: Math.max(L, W.min), ok: false, why: 'site' }];
    if (L < W.min) return bad();
    dx /= L; dz /= L;
    const joins = [ja, jb].filter(Boolean), n = Math.max(1, Math.ceil(L / W.step)), free = [];
    for (let k = 0; k <= n; k++) free.push(this._wallFree(ax + dx * L * k / n, az + dz * L * k / n, joins));
    let s0 = -1;
    for (let k = 0; k <= n + 1; k++) {
      const f = k <= n && free[k];
      if (f && s0 < 0) s0 = k;
      else if (!f && s0 >= 0) {
        const t0 = L * s0 / n, t1 = L * (k - 1) / n, R = t1 - t0;
        s0 = -1;
        if (R < W.min) continue;
        const m = Math.max(1, Math.round(R / W.len), Math.ceil(R / (W.len * 1.25) - 1e-6)), seg = R / m;   // (pieces about len long, at most 1.25 x)
        for (let q = 0; q < m; q++) {
          const a = t0 + seg * q, sx = ax + dx * a, sz = az + dz * a, bx2 = sx + dx * seg, bz2 = sz + dz * seg;
          out.push({ kind: 'wall', x: (sx + bx2) / 2, z: (sz + bz2) / 2, rot, ax: sx, az: sz, bx: bx2, bz: bz2, len: seg, ok: true });
        }
      }
    }
    return out.length ? out : bad();
  }
  // Room for a wall (and the tower at its end) at this point of its line? On the map, out of water, clear of
  // buildings and walls, HQs and structures, cliffs and too-steep ground, and other sites; the tower it starts or
  // ends on (joins) doesn't count.
  _wallFree(px, pz, joins) {
    const { water, buildings, nav, surface, hf, blockers } = this.world, E = BUILD.wall.tower;
    if (Math.abs(px) > MAP_W / 2 - E || Math.abs(pz) > MAP_SIZE / 2 - E) return false;
    if (water && water.depthAt(px, pz) > 0.05) return false;
    if (joins.some(j => Math.hypot(j.x - px, j.z - pz) < E + 1.4)) return true;   // (clear of the tower, with its pad)
    if (buildings && (buildings.blockedAt(px, pz, E - 0.1) || buildings.withinAt(px, pz, E - 0.4))) return false;
    if (blockers) for (const o of blockers) if (Math.hypot(px - o.x, pz - o.z) < o.r + E) return false;
    if (nav && nav.slope && nav.slope[nav.idx(px, pz)] > 1.2) return false;
    if (surface?.cliff && hf) { const V = hf.verts, i = Math.round(hf.gx(px)), j = Math.round(hf.gz(pz)); if (i >= 0 && j >= 0 && i < V && j < V && surface.cliff[j * V + i]) return false; }
    for (const j of this.jobs) {
      if (j.done) continue;
      const d = segDist(px, pz, j);
      const r = j.kind === 'wall' ? E + 0.4 : isTr(j.kind) ? BUILD[j.kind].halfWidth + (j.kind === 'ztrench' ? BUILD.ztrench.amp : 0) + E : j.kind === 'bunker' ? E + 0.5 : j.kind === 'turret' ? 2.5 : j.kind === 'foxhole' ? BUILD.foxhole.radius + 1.2 + E : SITE_KINDS.includes(j.kind) ? STRUCTURE_TYPES[j.kind].radius + 1 + E : 1.5;
      if (d < r) return false;
    }
    return true;
  }
  // The ends of walls a new wall can start or end on (v122): standing walls' and wall sites', as { x, z }.
  wallEnds() {
    const out = [];
    for (const b of this.world.buildings?.list || []) {
      if (b.def.type !== 'wall' || !this._wallAlive(b)) continue;
      const L = b.def.len || BUILD.wall.len, dx = Math.cos(b.def.rot || 0), dz = -Math.sin(b.def.rot || 0);
      out.push({ x: b.def.x - dx * L / 2, z: b.def.z - dz * L / 2 }, { x: b.def.x + dx * L / 2, z: b.def.z + dz * L / 2 });
    }
    for (const j of this.jobs) if (!j.done && j.kind === 'wall') out.push({ x: j.ax, z: j.az }, { x: j.bx, z: j.bz });
    return out;
  }
  // Is a wall's end tower standing at (x, z)?
  _towerAt(x, z) {
    const B = this.world.buildings;
    return !!B?.pieces.some(p => p.alive && p.kind === 'tower' && Math.hypot(p.px - x, p.pz - z) < 0.6);
  }

  // A Fighting Position's frame (v124): its centre, the unit vector across its front (l) and the one toward the enemy
  // (e), the same way a trench picks its front.
  fposFrame(j) {
    const lx = Math.cos(j.rot), lz = -Math.sin(j.rot);
    const side = (Math.abs(lx) < 1e-6 ? 1 : Math.sign(lx)) === this.enemyDir(j.team ?? this.team ?? 0) ? 1 : -1;
    return { lx, lz, ex: -lz * side, ez: lx * side };
  }
  // Room for a Fighting Position: its pit and berm on the map, out of water, clear of buildings, structures, cliffs
  // and other sites.
  _fposOk(p) {
    const S = BUILD.fpos, { lx, lz, ex, ez } = this.fposFrame(p), { water, buildings, nav, surface, hf } = this.world;
    for (let a = -S.hw - 0.5; a <= S.hw + 0.5 + 1e-6; a += (2 * S.hw + 1) / 7) for (let f = -S.hd; f <= S.hd + S.bermW + 1e-6; f += (2 * S.hd + S.bermW) / 8) {
      const px = p.x + lx * a + ex * f, pz = p.z + lz * a + ez * f;
      if (Math.abs(px) > MAP_W / 2 - 2 || Math.abs(pz) > MAP_SIZE / 2 - 2) return false;
      if (water && water.depthAt(px, pz) > 0.05) return false;
      if (buildings && (buildings.blockedAt(px, pz, 0.5) || buildings.withinAt?.(px, pz, 0.3))) return false;
      if (nav?._blocker(px, pz)) return false;
      if (surface?.cliff && hf) { const V = hf.verts, i = Math.round(hf.gx(px)), jj = Math.round(hf.gz(pz)); if (i >= 0 && jj >= 0 && i < V && jj < V && surface.cliff[jj * V + i]) return false; }
      for (const j of this.jobs) if (!j.done && segDist(px, pz, j) < 1.5) return false;
    }
    return true;
  }

  // Room for a bunker (v141): its square on the map, out of water, clear of buildings, structures, cliffs, steep ground
  // and other sites.
  _bunkerOk(p) {
    const R = BUILD.bunker.hw + 0.5, { water, buildings, nav, surface, hf } = this.world, c = Math.cos(p.rot), sn = Math.sin(p.rot);
    for (let a = -R; a <= R + 1e-6; a += R / 3) for (let f = -R; f <= R + 1e-6; f += R / 3) {
      const px = p.x + a * c + f * sn, pz = p.z - a * sn + f * c;
      if (Math.abs(px) > MAP_W / 2 - 2 || Math.abs(pz) > MAP_SIZE / 2 - 2) return false;
      if (water && water.depthAt(px, pz) > 0.05) return false;
      if (buildings && (buildings.blockedAt(px, pz, 0.5) || buildings.withinAt?.(px, pz, 0.3) || buildings.bridgeAt?.(px, pz, 1))) return false;
      if (nav?._blocker(px, pz)) return false;
      if (nav && nav.slope && nav.slope[nav.idx(px, pz)] > 1.0) return false;
      if (surface?.cliff && hf) { const V = hf.verts, i = Math.round(hf.gx(px)), jj = Math.round(hf.gz(pz)); if (i >= 0 && jj >= 0 && i < V && jj < V && surface.cliff[jj * V + i]) return false; }
      for (const j of this.jobs) if (!j.done && segDist(px, pz, j) < 1.5) return false;
    }
    return true;
  }

  // Can this be built here? Not in water, not off the map, not on buildings, HQs, turrets or other sites.
  _siteOk(kind, x, z, ax = x, az = z, bx = x, bz = z) {
    const { water, buildings, nav } = this.world, L = MAP_SIZE / 2 - 3, LX = MAP_W / 2 - 3;   // (LX: a Long map's strip, v104)
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
    // (A foxhole: its middle and points round its sandbag ring.)
    const R = BUILD.foxhole.radius + 0.6, pts = kind === 'foxhole' ? [[x, z], ...[...Array(8)].map((_, k) => [x + Math.cos(k * Math.PI / 4) * R, z + Math.sin(k * Math.PI / 4) * R])]
      : [...Array(n + 1)].map((_, k) => [ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
    for (const [px, pz] of pts) {
      if (Math.abs(px) > LX || Math.abs(pz) > L) return false;
      if (water && water.depthAt(px, pz) > 0.05) return false;
      if (!isTr(kind) && buildings && buildings.blockedAt(px, pz, 0.5)) return false;
      if (nav?._blocker(px, pz)) return false;
      if (nav && nav.slope && nav.slope[nav.idx(px, pz)] > 1.2 && !isTr(kind)) return false;
    }
    for (const j of this.jobs) {
      if (j.done) continue;
      const d = j.kind === 'turret' || kind === 'turret' ? 3.5 : j.kind === 'foxhole' || kind === 'foxhole' ? 3.4 : 1.5;
      if (segDist(x, z, j) < d && (!isTr(kind) || !isTr(j.kind))) return false;
      if (j.kind !== 'turret' && SITE_KINDS.includes(j.kind) && segDist(x, z, j) < STRUCTURE_TYPES[j.kind].radius + 2) return false;
    }
    return true;
  }

  // Every free-turret pad of a side: the yellow octagons on its HQ's pad and on its finished FOBs (v75), as
  // { x, z, lift (how high the octagon's top is) }.
  turretPads(team) {
    const out = [];
    for (const h of this.units?.structures || []) {
      if (!h.alive || h.team !== team || !h.t.turretPads || (!h.isHQ && h.built < 1)) continue;
      const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
      for (const [lx, lz] of h.t.turretPads) out.push({ x: h.x + lx * c + lz * s, z: h.z - lx * s + lz * c, lift: h.t.padTop, on: h });
    }
    return out;
  }
  // The turret pad within HQ_TYPE.padSnap of (x, z), or null.
  turretPad(x, z, team) {
    return this.turretPads(team).find(p => Math.hypot(p.x - x, p.z - z) < HQ_TYPE.padSnap) || null;
  }
  // Is a turret already standing, or ordered, on this pad?
  _padTaken(p) {
    return this.units.structures.some(h => h.alive && h.type === 'turret' && Math.hypot(h.x - p.x, h.z - p.z) < 1) ||
      this.jobs.some(j => !j.done && j.kind === 'turret' && Math.hypot(j.x - p.x, j.z - p.z) < 1);
  }

  // A Mech Lab or Barracks at (x, z) facing `rot`: null if it can go there, else why not: 'far' (more than
  // BUILD.nearHQ from its HQ), 'nohq', or 'site' (water, steep ground, buildings, other structures in the way).
  // (A FOB, v75: anywhere, HQ or not.)
  _buildingSite(kind, x, z, rot, team) {
    const hq = this.units?.structures.find(h => h.isHQ && h.team === team && h.alive);
    if (kind !== 'fob') {
      if (!hq) return 'nohq';
      if (Math.hypot(x - hq.x, z - hq.z) > BUILD.nearHQ) return 'far';
    }
    const { water, buildings, nav } = this.world, L = MAP_SIZE / 2 - 3, LX = MAP_W / 2 - 3;   // (LX: a Long map's strip, v104)
    const circles = structureBlockers(structureType(kind, this.units?.factionOf?.(team)), x, z, rot);
    // Keep clear of where the HQ's units come out. (Other structures: their nav blockers, below.)
    const exit = [];
    if (hq) {
      const fx = Math.sin(hq.yaw), fz = Math.cos(hq.yaw), out = hq.radius + 6;
      exit.push({ x: hq.x + fx * out, z: hq.z + fz * out, r: 4 }, { x: hq.x + fx * (out + 7), z: hq.z + fz * (out + 7), r: 4 });
    }
    for (const c of circles) {
      if (exit.some(e => Math.hypot(c.x - e.x, c.z - e.z) < c.r + e.r)) return 'site';
      const pts = [[c.x, c.z], ...[...Array(8)].map((_, k) => [c.x + Math.cos(k * Math.PI / 4) * c.r, c.z + Math.sin(k * Math.PI / 4) * c.r])];
      for (const [px, pz] of pts) {
        if (Math.abs(px) > LX || Math.abs(pz) > L) return 'site';
        if (water && water.depthAt(px, pz) > 0.05) return 'site';
        if (buildings && buildings.blockedAt(px, pz, 0.5)) return 'site';
        if (buildings?.bridgeAt?.(px, pz, 2)) return 'site';
        if (nav?._blocker(px, pz)) return 'site';
        if (nav && ((nav.slope && nav.slope[nav.idx(px, pz)] > 1.0) || nav.cliff?.[nav.idx(px, pz)])) return 'site';
      }
    }
    for (const j of this.jobs) {
      if (j.done) continue;
      const r = SITE_KINDS.includes(j.kind) && j.kind !== 'turret' ? STRUCTURE_TYPES[j.kind].radius + 2 : 2;
      if (segDist(x, z, j) < STRUCTURE_TYPES[kind].radius + r) return 'site';
    }
    return null;
  }

  // The buildings a side still needs before it can put this up (STRUCTURE_TYPES[kind].needs, finished and standing).
  // Has the side one of these, standing or being built (a FOB, v111: only one at a time)?
  hasOne(kind, team) {
    return !!this.units?.structures.some(h => h.alive && h.team === team && h.type === kind) || this.jobs.some(j => !j.done && j.team === team && j.kind === kind);
  }

  missing(kind, team) {
    return (STRUCTURE_TYPES[kind]?.needs || []).filter(k => !this.units?.structures.some(h => h.alive && h.team === team && h.type === k && h.built >= 1));
  }

  // Order Engineers to build a planned line. Pays for as many pieces as can be afforded.
  // Returns { jobs, refused: 'poor' | 'bv' | 'site' | null }. pay(team, cost, kind) returns true, false (too poor)
  // or a reason ('bv': over the Battle Value limit).
  order(builders, plan) {
    const kind = plan[0]?.kind;
    builders = builders.filter(u => this.canBuild(u, kind));
    if (!builders.length) return { jobs: [], refused: null };
    const team = builders[0].team, jobs = [];
    if (this.allowed && !this.allowed(team, kind)) return { jobs: [], refused: 'faction' };   // (not for this side's faction, v115)
    if (this.missing(kind, team).length) return { jobs: [], refused: 'needs' };     // (a Research Lab: needs a Mech Lab and Barracks)
    if (STRUCTURE_TYPES[kind]?.one && this.hasOne(kind, team)) return { jobs: [], refused: 'onefob' };   // (one FOB a side, v111)
    let refused = null;
    for (const p of plan) {
      if (!p.ok) { refused = refused || p.why || 'site'; continue; }
      const paid = this.pay(team, costOf(p), p.kind, p);
      if (paid !== true) { refused = paid || 'poor'; break; }
      const j = { id: nextJob++, ...p, team, progress: 0, done: false, structure: null, dug: 0, bagT: 0 };
      if (isTr(j.kind)) this._trenchRef(j);
      if (j.kind === 'foxhole' || j.kind === 'fpos') j.h0 = this.world.hf.heightAt(j.x, j.z);
      this.jobs.push(j);
      jobs.push(j);
    }
    if (jobs.length) this.assign(builders, jobs, true);
    return { jobs, refused };
  }

  // Put Engineers to work on these jobs. append: after the work they are already doing (new orders queue up);
  // otherwise these first (a tapped site), then the rest of their list.
  assign(builders, jobs, append = false) {
    for (const u of builders) {
      const mine = jobs.filter(j => !j.done && this.canBuild(u, j.kind));
      if (!u.alive || !mine.length) continue;
      const had = u.order === 'build' && u.jobs ? u.jobs.filter(j => !j.done && !jobs.includes(j)) : [];
      u.jobs = append ? [...had, ...mine] : [...mine, ...had];      // (a digging squad gets a job list here)
      u.order = 'build'; u.goal = null; u.attackTarget = null;
      u.workT = 0;
    }
  }

  // The unfinished site under (x, z) for a team, or null.
  siteAt(x, z, team) {
    let best = null, bd = 3;
    for (const j of this.jobs) {
      if (j.done || j.team !== team) continue;
      const d = segDist(x, z, j);
      if (d < bd) { bd = d; best = j; }
    }
    return best;
  }

  step(dt) {
    const units = this.units;
    for (const u of units.list) {
      if (!u.jobs || !u.alive) continue;
      if (u.order === 'repair') { this._repair(u, dt); continue; }
      if (u.order === 'demolish') { this._demolish(u, dt); continue; }
      if (u.order !== 'build') {
        if (u.jobs.length) u.jobs = [];
        u.working = false;
        continue;
      }
      while (u.jobs.length && u.jobs[0].done) u.jobs.shift();
      // A squad that lost its entrenching tools (or went into a building) stops digging.
      if (u.jobs.length && !this.canBuild(u, u.jobs[0].kind)) { u.jobs = []; u.working = false; if (u.garrison == null) units.stop([u]); continue; }
      const j = u.jobs[0];
      u.working = false;
      if (!j) { units.stop([u]); continue; }
      const spot = this._spot(j, u);
      const d = Math.hypot(spot.x - u.x, spot.z - u.z);
      // (By a big building: close enough once beside it, wherever its tanks and crates put the Engineer.)
      const near = SITE_KINDS.includes(j.kind) && j.kind !== 'turret' && Math.hypot(j.x - u.x, j.z - u.z) - u.radius < STRUCTURE_TYPES[j.kind].radius + 3.2;
      if (d > BUILD.reach && !near) {
        // Walk there (re-plan now and then in case it was pushed away).
        if ((u.workT -= dt) <= 0 || u.mover.state === 'idle') { u.workT = 2; units.movers.order([u.mover], spot.x, spot.z); }
        continue;
      }
      if (u.mover.state !== 'idle') units.movers.stop(u.mover);
      u.working = true;
      // Face the work.
      const tx = isTr(j.kind) || j.kind === 'fpos' ? spot.wx ?? j.x : j.x, tz = isTr(j.kind) || j.kind === 'fpos' ? spot.wz ?? j.z : j.z;
      u.yaw = Math.atan2(tx - u.x, tz - u.z);
      u.torsoYaw = Math.sin(units.time * 5 + u.id) * 0.35;
      this._work(j, dt / (BUILD[j.kind].work * sizeOf(j)));
      if (Math.random() < dt * 4) this.events.push({ type: 'work', job: j, x: tx, y: this.world.hf.heightAt(tx, tz) + 0.4, z: tz, kind: j.kind });
    }
  }

  // Order Engineers to repair a friendly unit or structure.
  repair(builders, target) {
    if (!this.canRepair(target)) return false;
    for (const u of builders) {
      if (!u.alive || !u.jobs || u === target || u.team !== target.team) continue;
      u.order = 'repair'; u.repairTarget = target; u.goal = null; u.attackTarget = null; u.workT = 0; u.defend = false;
      u.jobs = [];
    }
    return true;
  }
  canRepair(target) {
    return !!target?.t && !target.t.infantry;
  }

  // ---------- demolish ----------
  // What can be taken down: a turret of this team (finished or not), or a wall its Engineers made (a building with
  // def.team). target: a structure, or { building } (an entry of world.buildings.list).
  canDemolish(target, team) {
    if (!target) return false;
    if (target.building) { const d = target.building.def; return (d.type === 'wall' || d.type === 'bunker') && d.team === team && this._wallAlive(target.building) && target.building.state !== 'rubble'; }
    return target.isStructure && (target.type === 'turret' || target.type === 'fob') && target.alive && target.team === team;
  }
  demolish(builders, target) {
    const team = builders.find(u => u.alive && u.jobs)?.team;
    if (team === undefined || !this.canDemolish(target, team)) return false;
    // One shared record per thing being taken down (several Engineers add up).
    const key = target.building || target;
    key.demolishing ||= { progress: 0 };
    for (const u of builders) {
      if (!u.alive || !u.jobs || u.team !== team) continue;
      u.order = 'demolish'; u.demolishTarget = target; u.goal = null; u.attackTarget = null; u.repairTarget = null; u.workT = 0; u.defend = false;
      u.jobs = [];
    }
    return true;
  }
  _wallAlive(b) { const B = this.world.buildings; for (let i = b.first; i < b.first + b.count; i++) if (B.pieces[i].alive) return true; return false; }

  _demolish(u, dt) {
    const tg = u.demolishTarget, units = this.units;
    u.working = false;
    const wall = tg?.building;
    if (!tg || (wall ? !this._wallAlive(wall) : !tg.alive)) { u.demolishTarget = null; units.stop([u]); return; }
    // Where to stand: beside the wall (its nearest point) or by the turret.
    let tx, tz, d;
    if (wall && wall.def.type === 'bunker') {
      // (v141) a bunker: its nearest side
      tx = wall.def.x; tz = wall.def.z;
      d = Math.hypot(u.x - tx, u.z - tz) - BUILD.bunker.hw * 1.1 - u.radius;
    } else if (wall) {
      const df = wall.def, L = df.len || BUILD.wall.len, dx = Math.cos(df.rot || 0), dz = -Math.sin(df.rot || 0);
      const j = { ax: df.x - dx * L / 2, az: df.z - dz * L / 2, bx: df.x + dx * L / 2, bz: df.z + dz * L / 2 };
      const vx = j.bx - j.ax, vz = j.bz - j.az, t = Math.max(0, Math.min(1, ((u.x - j.ax) * vx + (u.z - j.az) * vz) / (vx * vx + vz * vz)));
      tx = j.ax + vx * t; tz = j.az + vz * t;
      d = Math.hypot(u.x - tx, u.z - tz) - u.radius;
    } else {
      // (A FOB is several circles: the nearest one.)
      let best = { x: tg.x, z: tg.z, r: tg.radius };
      d = Infinity;
      for (const c of structureBlockers(tg.t, tg.x, tg.z, tg.yaw)) { const dc = Math.hypot(u.x - c.x, u.z - c.z) - c.r - u.radius; if (dc < d) { d = dc; best = c; } }
      tx = best.x; tz = best.z; tg.rDemo = best.r;
    }
    if (d > (wall ? 2.8 : 1.6)) {
      if ((u.workT -= dt) <= 0 || u.mover.state === 'idle') {
        u.workT = 1;
        const a = Math.atan2(u.x - tx, u.z - tz), r = (wall ? (wall.def.type === 'bunker' ? BUILD.bunker.hw * 1.1 : 1.2) : tg.rDemo ?? tg.radius) + u.radius + 0.8;
        units.movers.order([u.mover], tx + Math.sin(a) * r, tz + Math.cos(a) * r);
      }
      return;
    }
    if (u.mover.state !== 'idle') units.movers.stop(u.mover);
    u.working = true;
    u.yaw = Math.atan2(tx - u.x, tz - u.z);
    u.torsoYaw = Math.sin(units.time * 5 + u.id) * 0.35;
    const kind = wall ? wall.def.type : tg.type, rec = (wall || tg).demolishing ||= { progress: 0 };
    const size = wall ? sizeOf(wall.def) : 1;
    rec.progress = Math.min(1, rec.progress + dt / (BUILD[kind].work * size * BUILD.demolish));
    // A turret sinks back into the ground as it is taken apart (and stops shooting).
    if (!wall) tg.built = Math.min(tg.built, 1 - rec.progress);
    if (Math.random() < dt * 5) this.events.push({ type: 'work', kind: 'demolish', x: tx + (Math.random() - 0.5), y: this.world.hf.heightAt(tx, tz) + 0.8 + Math.random(), z: tz + (Math.random() - 0.5) });
    if (rec.progress < 1) return;
    // Gone.
    if (wall) {
      this.world.buildings.remove(wall);
      this.world.nav?.markDirty(wall.def.x, wall.def.z, (wall.def.type === 'bunker' ? BUILD.bunker.hw * 1.5 : (wall.def.len || BUILD.wall.len) / 2) + 3);
      this.onBuilding();
    } else {
      // (A FOB: the turret on its pad, or being built there, goes too.)
      const c = Math.cos(tg.yaw), sn = Math.sin(tg.yaw), pads = tg.type === 'fob' ? (tg.t.turretPads || []).map(([lx, lz]) => ({ x: tg.x + lx * c + lz * sn, z: tg.z - lx * sn + lz * c })) : [];
      const onPad = o => pads.some(p => Math.hypot(o.x - p.x, o.z - p.z) < 1);
      const gone = [tg, ...units.structures.filter(h => h.alive && h.type === 'turret' && h.team === tg.team && onPad(h))];
      for (const j of this.jobs) if (gone.includes(j.structure) || (j.kind === 'turret' && j.pad && onPad(j))) j.done = true;
      this.jobs = this.jobs.filter(j => !j.done);
      for (const h of gone) units.removeStructure(h);
      for (const o of units.list) if (o.jobs) o.jobs = o.jobs.filter(j => !j.done);
    }
    this.refund(u.team, BUILD[kind].cost * size * BUILD.refund);
    this.events.push({ type: 'demolished', kind, team: u.team, x: tx, z: tz });
    for (const o of units.list) if (o.demolishTarget === tg) { o.demolishTarget = null; units.stop([o]); }
  }


  _repair(u, dt) {
    const t = u.repairTarget, units = this.units;
    u.working = false;
    if (!t || !t.alive || t.hp >= t.maxHp) {
      // Done (or it was destroyed): it holds there.
      u.repairTarget = null;
      units.stop([u]);
      return;
    }
    // How far from it: a structure (the HQ, a Mech Lab...) is several circles (its blockers); go to the nearest.
    const circles = t.isStructure ? structureBlockers(t.t, t.x, t.z, t.yaw) : [{ x: t.x, z: t.z, r: t.radius }];
    let c = circles[0], d = Infinity;
    for (const k of circles) { const dk = Math.hypot(k.x - u.x, k.z - u.z) - k.r - u.radius; if (dk < d) { d = dk; c = k; } }
    if (d > 1.6) {
      if ((u.workT -= dt) <= 0 || u.mover.state === 'idle') {
        u.workT = 1;
        // (The last spot couldn't be reached: try another side; after a few tries it can't get to it at all, e.g.
        // a unit standing past a trench, and holds rather than ask for the same path every frame.)
        const failed = u.mover.state === 'idle' && u.mover.doneGoal != null;   // (stopped, still not close enough)
        u.repairFail = failed ? (u.repairFail || 0) + 1 : 0;
        if (u.repairFail > 6) { u.repairFail = 0; u.repairTarget = null; units.stop([u]); return; }
        const turn = failed ? (Math.random() - 0.5) * 2.4 : 0;
        // A unit: head for it (the path finds a way round walls; it stops once close enough), or a spot beside it
        // once that failed. A structure: a spot beside its nearest part (it can't be walked into).
        if (!t.isStructure && !failed) units.movers.order([u.mover], t.x, t.z);
        else if (!t.isStructure) {
          const a = Math.random() * Math.PI * 2, r = t.radius + u.radius + 0.8;
          units.movers.order([u.mover], t.x + Math.sin(a) * r, t.z + Math.cos(a) * r);
        }
        else {
          const a = Math.atan2(u.x - c.x, u.z - c.z) + turn, r = c.r + u.radius + 0.8;
          units.movers.order([u.mover], c.x + Math.sin(a) * r, c.z + Math.cos(a) * r);
        }
      }
      return;
    }
    if (u.mover.state !== 'idle') units.movers.stop(u.mover);
    u.working = true;
    u.yaw = Math.atan2(t.x - u.x, t.z - u.z);
    u.torsoYaw = Math.sin(units.time * 5 + u.id) * 0.35;
    t.hp = Math.min(t.maxHp, t.hp + u.t.repair * dt);
    if (Math.random() < dt * 10) this.events.push({ type: 'work', kind: 'repair', x: t.x + (Math.random() - 0.5) * t.radius, y: t.y + t.height * (0.3 + Math.random() * 0.5), z: t.z + (Math.random() - 0.5) * t.radius });
  }

  // Where a Engineer stands to work: beside the wall (on its side of it), by the turret, or along the trench
  // at the point being dug (on the side away from the spoil bank).
  _spot(j, u) {
    if (POINT_KINDS.includes(j.kind)) {
      const a = Math.atan2(u.x - j.x, u.z - j.z), r = j.kind === 'turret' ? 2.6 : j.kind === 'foxhole' ? BUILD.foxhole.radius + 1.9 : STRUCTURE_TYPES[j.kind].radius + 1.6;
      return { x: j.x + Math.sin(a) * r, z: j.z + Math.cos(a) * r };
    }
    const dx = (j.bx - j.ax) / j.len, dz = (j.bz - j.az) / j.len;
    let nx = -dz, nz = dx;                                   // normal to the line
    if (j.kind === 'bunker') {
      // (v141) beside it, on the Engineer's side
      const a = Math.atan2(u.x - j.x, u.z - j.z), r = BUILD.bunker.hw * 1.1 + 1.6;
      return { x: j.x + Math.sin(a) * r, z: j.z + Math.cos(a) * r };
    }
    if (j.kind === 'fpos') {
      // At the back, by the ramp, a little to the side the Engineer is on; facing into the pit.
      const { lx, lz, ex, ez } = this.fposFrame(j), S = BUILD.fpos, a = Math.max(-1, Math.min(1, ((u.x - j.x) * lx + (u.z - j.z) * lz) / S.hw)) * (S.hw - 1);
      const x = j.x - ex * (S.hd + 1.6) + lx * a, z = j.z - ez * (S.hd + 1.6) + lz * a;
      return { x, z, wx: j.x - ex * (S.hd - 1.5) + lx * a, wz: j.z - ez * (S.hd - 1.5) + lz * a };
    }
    if (isTr(j.kind)) {
      if (Math.sign(nz) === this.enemyDir(j.team)) { nx = -nx; nz = -nz; }     // stand on the home side
      const t = Math.min(j.len, j.dug + 1.5), wx = j.ax + dx * t, wz = j.az + dz * t;
      return { x: wx + nx * 2.6, z: wz + nz * 2.6, wx, wz };
    }
    if ((u.x - j.x) * nx + (u.z - j.z) * nz < 0) { nx = -nx; nz = -nz; }
    return { x: j.x + nx * 2.2, z: j.z + nz * 2.2 };
  }

  _work(j, amount) {
    if (j.done) return;
    j.progress = Math.min(1, j.progress + amount);
    if (SITE_KINDS.includes(j.kind)) {
      if (!j.structure) {
        j.structure = this.units.addStructure(j.kind, j.team, j.x, j.z, 0, j.kind === 'turret' ? null : j.rot);
        if (j.pad) { j.structure.free = true; j.structure.lift = j.lift ?? HQ_TYPE.padTop; }      // on an HQ or FOB pad: no BV, stands on the octagon
      }
      const s = j.structure;
      if (!s.alive) { j.done = true; return; }                      // shot down while being built
      const before = s.built;
      s.built = j.progress;
      s.hp = Math.min(s.maxHp, s.hp + (s.built - before) * s.maxHp * 0.9);
    } else if (isTr(j.kind)) {
      const to = j.progress * j.len;
      if (to > j.dug + 0.25 || j.progress >= 1) { this._dig(j, j.dug, to); j.dug = to; }
    } else if (j.kind === 'foxhole') {
      if (j.progress >= j.dug + 0.1 || j.progress >= 1) { j.dug = j.progress; this._digFoxhole(j); }
    } else if (j.kind === 'fpos') {
      if (j.progress >= j.dug + 0.08 || j.progress >= 1) { j.dug = j.progress; this._digFpos(j); }
    }
    if (j.progress >= 1) this._finish(j);
  }

  _finish(j) {
    j.done = true;
    if (j.kind === 'wall') {
      const { hf, buildings, nav } = this.world;
      // (v122) its length, and a tower at each end where none stands already (a wall it joins has it)
      const def = { type: 'wall', x: j.x, z: j.z, rot: j.rot, team: j.team, len: Math.round(j.len * 1000) / 1000, ta: !this._towerAt(j.ax, j.az), tb: !this._towerAt(j.bx, j.bz) };     // team: its side can demolish it
      // (The ground is levelled under it, but never a cliff or ground under a building it stands against.)
      const { surface } = this.world;
      flattenFootprint(hf, def, 0.8, (k, x, z) => !!surface?.cliff?.[k] || buildings.blockedAt(x, z, 0.2));
      buildings._add(def);
      nav?.markDirty(j.x, j.z, def.len / 2 + 3);
      this.onBuilding();
    } else if (j.kind === 'bunker') {
      // (v141) the pillbox, its ground levelled (but never a cliff); team: its side can demolish it
      const { hf, buildings, nav, surface } = this.world, def = { type: 'bunker', x: j.x, z: j.z, rot: j.rot, team: j.team };
      flattenFootprint(hf, def, 0.8, k => !!surface?.cliff?.[k]);
      buildings._add(def);
      nav?.markDirty(j.x, j.z, BUILD.bunker.hw * 1.5 + 3);
      this.onBuilding();
    }
    this.events.push({ type: 'built', job: j, x: j.x, z: j.z });
    this.jobs = this.jobs.filter(o => o !== j);
  }

  // Trench: remember the ground line it is dug relative to (so digging twice doesn't go deeper).
  _trenchRef(j) {
    const hf = this.world.hf;
    j.h0 = hf.heightAt(j.ax, j.az); j.h1 = hf.heightAt(j.bx, j.bz);
  }

  // Dig the part of trench j between distances t0 and t1 along it.
  _dig(j, t0, t1) {
    const { hf, surface } = this.world, spec = BUILD[j.kind], W = spec.halfWidth, B = spec.bank;
    const zig = j.kind === 'ztrench', corners = zig ? zigCorners(j.len) : null, A = zig ? spec.amp : 0;   // (v141: a zig-zag one)
    const bit = zig ? FEATURE.ZIGZAG : FEATURE.TRENCH;
    const dx = (j.bx - j.ax) / j.len, dz = (j.bz - j.az) / j.len;
    const side = (Math.abs(dx) < 1e-6 ? 1 : Math.sign(dx)) === this.enemyDir(j.team) ? 1 : -1;   // (-dz, dx) * side points at the enemy
    const ex = -dz * side, ez = dx * side;
    const x0 = j.ax + dx * t0, z0 = j.az + dz * t0, x1 = j.ax + dx * t1, z1 = j.az + dz * t1;
    const R = W + 2.5 + A;
    const r = hf.rect((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + R);
    for (let gj = r.j0; gj <= r.j1; gj++) for (let gi = r.i0; gi <= r.i1; gi++) {
      const x = hf.wx(gi), z = hf.wz(gj);
      const along = (x - j.ax) * dx + (z - j.az) * dz;
      if (along < t0 - 0.6 || along > t1 + 0.6 || along < -0.6 || along > j.len + 0.6) continue;
      const across = (x - j.ax) * ex + (z - j.az) * ez;                 // + toward the enemy
      const ref = j.h0 + (j.h1 - j.h0) * Math.max(0, Math.min(1, along / j.len));
      // Slope the two ends of the whole line (not the joins between sections) rather than leave walls.
      const endFade = Math.min(1, j.capA === false ? 1 : (along + 0.6) / 1.2, j.capB === false ? 1 : (j.len + 0.6 - along) / 1.2);
      const k = gj * hf.verts + gi;
      // (Zig-zag: the distance to its zig-zag line; the bank runs straight along the enemy side, past the zigs.)
      // (v141b: the bank follows the zig-zag too, heaped along its enemy side: `side` is the signed distance from the
      // zig-zag line, + toward the enemy.)
      const a = zig ? zigDist(along, across, corners) : Math.abs(across);
      const side = zig ? Math.sign(across - zigAt(along, j.len) || 1) * a : across;
      if (a < W) {
        const target = ref - spec.depth * endFade * 0.5 * (1 + Math.cos(Math.PI * a / W));
        if (hf.h[k] > target) hf.h[k] = Math.max(hf.bedrock, target);
        surface.features[k] |= bit;
        surface.damage[k] = Math.max(surface.damage[k], 0.9);
      } else if (side > W && side < W + 2.4) {
        // Spoil bank on the enemy side.
        const u = (side - W) / 2.4, target = ref + B * endFade * Math.sin(Math.PI * u);
        if (hf.h[k] < target) hf.h[k] = target;
        surface.damage[k] = Math.max(surface.damage[k], 0.6);
      }
    }
    hf.changed(r.i0, r.j0, r.i1, r.j1);
    surface.changed(r.i0, r.j0, r.i1, r.j1);
    // Fresh dirt (v124) over what has been dug since the last stamp, and its spoil bank: every 2 units or at the end.
    j.dirtT ??= 0;
    if (t1 - j.dirtT >= 2 || (t1 >= j.len - 1e-6 && t1 > j.dirtT)) {
      if (zig) {
        // (v141b) along each zig dug since the last stamp: a strip over the cut and its bank, turned along the zig
        // (a little longer, so the corners are covered)
        for (let k = 0; k + 1 < corners.length; k++) {
          const [a0, c0] = corners[k], [a1, c1] = corners[k + 1], s0 = Math.max(a0, j.dirtT), s1 = Math.min(a1, t1);
          if (s1 - s0 < 0.05) continue;
          const sl = (c1 - c0) / (a1 - a0), n = Math.hypot(1, sl), vx = (dx + ex * sl) / n, vz = (dz + ez * sl) / n, nx = (ex - dx * sl) / n, nz = (ez - dz * sl) / n;
          const m = (s0 + s1) / 2, c = c0 + sl * (m - a0), off = 1.15;
          this.world.decals?.dirt(j.ax + dx * m + ex * c + nx * off, j.az + dz * m + ez * c + nz * off, (s1 - s0) * n + 1.6, 2 * W + 2.4 + 0.5, Math.atan2(-vz, vx));
        }
      } else {
        const m = (j.dirtT + t1) / 2, off = 1.2;
        this.world.decals?.dirt(j.ax + dx * m + ex * off, j.az + dz * m + ez * off, t1 - j.dirtT + 1, 2 * W + 2.4 + 0.4, j.rot);
      }
      j.dirtT = t1;
    }
    // Sandbags along the front edge (the enemy side) of what has been dug: a bottom row, and a top row over the
    // joins between them (staggered like brickwork). j.bagT: how far along they have been laid.
    // (A zig-zag trench: along its zig-zag front edge, each bag turned along it; spaced by the length of that edge.)
    const L = j.len / Math.max(1, Math.round(j.len / SANDBAG.len)), off = W + SANDBAG.lip, rot = Math.atan2(-dz, dx);   // (spaced to fit the section)
    const zigK = zig ? Math.hypot(1, 4 * A / zigPeriod(j.len)) : 1, step = L / zigK;
    const bagAt = (t, k) => {
      if (!zig) { this.bags.push({ x: j.ax + dx * t + ex * off, z: j.az + dz * t + ez * off, rot, k }); return; }
      const c = zigAt(t, j.len), s = (zigAt(t + 0.05, j.len) - zigAt(t - 0.05, j.len)) / 0.1, n = Math.hypot(1, s);
      const vx = (dx + ex * s) / n, vz = (dz + ez * s) / n, nx = (ex - dx * s) / n, nz = (ez - dz * s) / n;   // (along the zig, and square to it toward the enemy)
      const px = j.ax + dx * t + ex * c, pz = j.az + dz * t + ez * c;
      this.bags.push({ x: px + nx * off, z: pz + nz * off, rot: Math.atan2(-vz, vx), k });
    };
    while (j.bagT + step <= Math.min(t1, j.len) + 1e-6) {
      bagAt(j.bagT + step / 2, 0);
      if (j.bagT + step * 1.5 <= j.len + 1e-6) bagAt(j.bagT + step, 1);
      j.bagT += step;
    }
    this.bagsVersion++;
  }

  // Dig a foxhole to its progress (a round bowl), and lay its ring of sandbags: the bottom ring once it is half
  // dug, the top one when it is finished (j.bagT: rings laid).
  _digFoxhole(j) {
    const { hf, surface } = this.world, spec = BUILD.foxhole, R = spec.radius;
    const r = hf.rect(j.x, j.z, R + 0.5);
    for (let gj = r.j0; gj <= r.j1; gj++) for (let gi = r.i0; gi <= r.i1; gi++) {
      const a = Math.hypot(hf.wx(gi) - j.x, hf.wz(gj) - j.z);
      if (a >= R) continue;
      const k = gj * hf.verts + gi, target = j.h0 - spec.depth * j.progress * 0.5 * (1 + Math.cos(Math.PI * a / R));
      if (hf.h[k] > target) hf.h[k] = Math.max(hf.bedrock, target);
      surface.features[k] |= FEATURE.FOXHOLE;
      surface.damage[k] = Math.max(surface.damage[k], 0.9);
    }
    hf.changed(r.i0, r.j0, r.i1, r.j1);
    surface.changed(r.i0, r.j0, r.i1, r.j1);
    if (j.dirtAt === undefined || j.progress - j.dirtAt >= 0.5 || (j.progress >= 1 && j.dirtAt < 1)) { j.dirtAt = j.progress; this.world.decals?.dirt(j.x, j.z, 2 * R + 0.6, 2 * R + 0.6, 0, 1); }   // (fresh dirt, v124)
    const ring = (k, shift) => {
      const rr = R + SANDBAG.lip, n = Math.max(6, Math.round(2 * Math.PI * rr / SANDBAG.len));
      for (let q = 0; q < n; q++) {
        const a = (q + shift) / n * Math.PI * 2;
        this.bags.push({ x: j.x + Math.cos(a) * rr, z: j.z + Math.sin(a) * rr, rot: -a + Math.PI / 2, k });
      }
    };
    if (j.bagT < 1 && j.progress >= 0.5) { ring(0, 0); j.bagT = 1; }
    if (j.bagT < 2 && j.progress >= 1) { ring(1, 0.5); j.bagT = 2; }
    this.bagsVersion++;
  }

  // Dig a Fighting Position to its progress (v124): a flat-floored pit, steep at the front and sides, a ramp up at
  // the back, the spoil heaped into a berm along the front; the front row of sandbags once it is half dug, the top
  // row when it is finished. Fresh dirt is painted over the ground (and any craters) as it goes.
  _digFpos(j) {
    const { hf, surface, decals } = this.world, S = BUILD.fpos, { lx, lz, ex, ez } = this.fposFrame(j);
    const sm = t => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    const r = hf.rect(j.x, j.z, Math.hypot(S.hw + 1, S.hd + S.bermW) + 1);
    for (let gj = r.j0; gj <= r.j1; gj++) for (let gi = r.i0; gi <= r.i1; gi++) {
      const dx = hf.wx(gi) - j.x, dz = hf.wz(gj) - j.z, a = dx * lx + dz * lz, f = dx * ex + dz * ez, k = gj * hf.verts + gi;
      const side = sm((S.hw - Math.abs(a)) / S.wall);
      if (Math.abs(a) < S.hw && f > -S.hd && f < S.hd) {
        const frac = side * sm((S.hd - f) / S.front) * sm((f + S.hd) / S.ramp);
        const target = j.h0 - S.depth * j.progress * frac;
        if (hf.h[k] > target) hf.h[k] = Math.max(hf.bedrock, target);
        if (frac > 0.3) surface.features[k] |= FEATURE.TRENCH;
        surface.damage[k] = Math.max(surface.damage[k], 0.9);
      } else if (f >= S.hd && f < S.hd + S.bermW && Math.abs(a) < S.hw + 0.6) {
        const target = j.h0 + S.berm * j.progress * Math.sin(Math.PI * (f - S.hd) / S.bermW) * sm((S.hw + 0.6 - Math.abs(a)) / 1.2);
        if (hf.h[k] < target) hf.h[k] = target;
        surface.damage[k] = Math.max(surface.damage[k], 0.6);
      }
    }
    hf.changed(r.i0, r.j0, r.i1, r.j1);
    surface.changed(r.i0, r.j0, r.i1, r.j1);
    // Fresh dirt over the pit and its berm (painted again as it goes, so it lies over anything that hit it meanwhile).
    if (j.dirtAt === undefined || j.progress - j.dirtAt >= 0.25 || j.progress >= 1) {
      j.dirtAt = j.progress;
      decals?.dirt(j.x + ex * S.bermW / 2, j.z + ez * S.bermW / 2, 2 * S.hw + 0.6, 2 * S.hd + S.bermW, j.rot);
    }
    // Sandbags along the top of the berm: a bottom row at half dug, a top row over the joins when finished.
    const row = (k, shift) => {
      const n = Math.max(2, Math.round(2 * S.hw / SANDBAG.len)), L = 2 * S.hw / n, f = S.hd + S.bermW * 0.45, rot = j.rot;
      for (let q = 0; q < n - (shift ? 1 : 0); q++) {
        const a = -S.hw + L * (q + 0.5 + shift);
        this.bags.push({ x: j.x + lx * a + ex * f, z: j.z + lz * a + ez * f, rot, k });
      }
    };
    if (j.bagT < 1 && j.progress >= 0.5) { row(0, 0); j.bagT = 1; }
    if (j.bagT < 2 && j.progress >= 1) { row(1, 0.5); j.bagT = 2; }
    this.bagsVersion++;
  }

  // A blast at (x, z) knocks down the sandbags within r (called from damage.js). Returns how many fell.
  knockBags(x, z, r) {
    const before = this.bags.length;
    this.bags = this.bags.filter(b => Math.hypot(b.x - x, b.z - z) > r);
    const n = before - this.bags.length;
    if (n) this.bagsVersion++;
    return n;
  }

  clear() { this.jobs.length = 0; this.events.length = 0; this.bags.length = 0; this.bagsVersion++; }
}

// A wall's share of a full one (v122: walls are priced and built by length); anything else 1.
const sizeOf = j => (j.kind === 'wall' || j.type === 'wall') && j.len ? Math.max(0.2, j.len / BUILD.wall.len) : 1;
const costOf = p => Math.round(BUILD[p.kind].cost * sizeOf(p));

// Distance from (x, z) to a job: its line, or its centre for a turret, Mech Lab or Barracks.

function segDist(x, z, j) {
  if (j.kind === 'fpos') {
    // (v124) to its pit and berm: a rectangle, as long as the berm both ways (whichever way its front is)
    const S = BUILD.fpos, lx = Math.cos(j.rot), lz = -Math.sin(j.rot), dx = x - j.x, dz = z - j.z;
    const a = Math.max(0, Math.abs(dx * lx + dz * lz) - S.hw), f = Math.max(0, Math.abs(-dx * lz + dz * lx) - S.hd - S.bermW);
    return Math.hypot(a, f);
  }
  if (j.kind === 'bunker') return Math.max(0, Math.hypot(x - j.x, z - j.z) - BUILD.bunker.hw * 1.1);   // (v141: its square, roughly)
  if (POINT_KINDS.includes(j.kind) || j.ax === undefined) return Math.hypot(x - j.x, z - j.z);
  const vx = j.bx - j.ax, vz = j.bz - j.az, L2 = vx * vx + vz * vz || 1;
  const t = Math.max(0, Math.min(1, ((x - j.ax) * vx + (z - j.az) * vz) / L2));
  return Math.hypot(x - (j.ax + vx * t), z - (j.az + vz * t));
}

