// Mechs: orders, targeting, line of sight, firing, torso aim and death (CLAUDE.md §9). Pure: no three.js.
// Movement is done by the Movers (nav grid paths); this layer decides where each mech goes and what it shoots.
//
// Orders:
//   amove  (default) walk to a point, stopping to fight anything met on the way
//   move   walk to a point regardless, shooting at targets in range while walking (torso turns independently)
//   attack go after one target and shoot it. The target can be a spot on the ground (Target Ground: groundTarget),
//          fired at until another order. Artillery can fire a smoke shell at a spot the same way (fireSmoke): once,
//          then it holds; a smoke shell can be fired every SMOKE.cooldown seconds.
// Stance: Defend (u.defend) crouches the mech where it stands: harder to hit and less hurt by splash, still firing.
// Any move or attack order stands it up again.
//   idle   hold position; shoot what comes in range, chase it a little, then return (guard). After a move order
//          or Stop it holds its ground instead (u.hold): it shoots what is in range but never chases.
// Direct-fire weapons need a clear line of sight. Titans lob shells over obstacles at anything their side can
// see. Hit chance falls with the target's cover (forest, rubble, ruins) and rises with height advantage.
//
// Infantry (u.t.infantry): a squad of soldiers as one unit. Its damage is per soldier standing (u.soldiers); a
// soldier falls at every 1/squad of its health (events 'soldierDown'). Next to its HQ it gets soldiers back
// (resupply). Ordered onto a building it goes in (u.garrison = the building's index): its mover is put away, it
// fires from the windows, and it can't be hurt (shots at it hit the building). Any move order brings it out; so does
// the building being reduced to rubble ('exposed').
import { nameUnit } from './names.js';
import { snapPlaces, foxholeNear, SNAP } from './dugin.js';
import { UNIT_TYPES, COMBAT, HQ_TYPE, TURRET_TYPE, MECHLAB_TYPE, INSECT_LAB_TYPE, BARRACKS_TYPE, FOB_TYPE, RESLAB_TYPE, INFANTRY, SMOKE, RANK, SENSORS, JUMP } from '../config.js';
import { soldierCount, soldierPos, soldierWeapons, weaponMuzzle } from './infantry.js';

// A unit's stats at a rank: its type's stats (read live, so Dev -> Stats changes still apply) plus the bonuses
// in RANK for each rank. Rank 0: the type itself. (Its weapons get their part of the bonus: weapons.js rankedWeapon.)
export function rankedType(base, r) {
  if (!r) return base;
  const def = (key, fn) => (base[key] !== undefined ? { [key]: { get: fn, enumerable: true } } : {});
  return Object.create(base, {
    ...def('sight', () => base.sight + RANK.sight * r),
    ...def('hp', () => base.hp + RANK.hp * r),
    ...def('accuracy', () => Math.min(1, base.accuracy + RANK.accuracy * r)),
    ...(base.deploy ? def('deploy', () => Math.max(0.5, base.deploy - RANK.deploy * r)) : {}),
  });
}
// The rank (0-3) for a number of kills.
export const rankFor = kills => RANK.kills.filter(k => kills >= k).length;

export const STRUCTURE_TYPES = { hq: HQ_TYPE, turret: TURRET_TYPE, mechlab: MECHLAB_TYPE, barracks: BARRACKS_TYPE, fob: FOB_TYPE, reslab: RESLAB_TYPE };
// A structure's type for a side's faction (v119: the Insectoids' Mech Lab is their Science Academy, INSECT_LAB_TYPE).
export const structureType = (kind, faction) => (kind === 'mechlab' && faction === 'insectoid' ? INSECT_LAB_TYPE : STRUCTURE_TYPES[kind]);
// A structure's obstacles in the world: its main building (radius) and any others round it (t.blockers, in its own
// frame, turned by its yaw).
export function structureBlockers(t, x, z, yaw) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [{ x, z, r: t.radius + 0.5 }, ...(t.blockers || []).map(([dx, dz, r]) => ({ x: x + dx * c + dz * s, z: z - dx * s + dz * c, r }))];
}
// Which way a building faces: toward the middle of the map (its front, where units come out).
export function faceMiddle(x, z, team) { return Math.hypot(x, z) > 1 ? Math.atan2(-x, -z) : (team === 0 ? Math.PI : 0); }
import { NAV_CLASSES } from '../nav/navgrid.js';
import { lineOfSight, coverAt, inFoxhole } from '../combat/los.js';
import { FEATURE } from '../terrain/surface.js';
import { Projectiles } from '../combat/projectiles.js';
import { arm, rerank, reach, minReach, anyIndirect, usable, hasEquip, guns } from './weapons.js';
import { mountMuzzle, mountPivot, mountCount } from './mounts.js';
import { researchedType, bonusFor, fillLoadout } from '../game/research.js';
import { planBridge, spanAt, spanReach, isBridge, bedProfile } from '../world/bridging.js';

// The mover already finished a path to this goal (arrived, or stopped as close as it could get), and is still
// near it: one shoved well away since (by mechs walking past) goes back. One that gave the goal up (it couldn't get
// anywhere toward it) is done with it too, wherever it is, rather than try the same way again and again.
const doneWith = (m, g) => m.state === 'idle' && m.doneGoal && Math.hypot(m.doneGoal.x - g.x, m.doneGoal.z - g.z) < 0.5 &&
  (Math.hypot(m.x - g.x, m.z - g.z) < 6 || (m.gaveUp && Math.hypot(m.gaveUp.x - g.x, m.gaveUp.z - g.z) < 0.5));
const wrap = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const turnToward = (cur, target, step) => { const d = wrap(target - cur); return Math.abs(d) <= step ? target : cur + Math.sign(d) * step; };

// Muzzles in the mech's torso frame (x right, y up from the torso pivot, z forward), from the prototype models.
export const MUZZLES = {
  // The Light, Medium, Heavy and Assault Mechs: each weapon fires from the barrel of its own model (mounts.js,
  // mountMuzzle). These (where their old built-in guns were) are only for a weapon with no model.
  scout: [[0, 0.98, 1.64]],
  assault: [[-0.91, -0.12, 0.12], [0.91, -0.12, 0.12]],
  titan: [[-1.732, 0.217, 0.2], [1.731, 0.217, 0.2]],
  hq: [[-0.4, 10.3, 2.9], [0.4, 10.3, 2.9]],          // the HQ's roof turret
  turret: [[0.22, 0.62, 1.55], [-0.22, 0.62, 1.55]],          // the two barrels of David's model (assets/turret.gltf)
  builder: [[0.85, 0.4, 1.6]],
  infantry: [[0, 0, 0]],                           // (from the soldiers' rifles: Units.muzzle)
  medium: [[0.91, 0.73, 0.91]],
  artillery: [[-0.59, 1.75, 3.05]],                // the end of the barrel, deployed (units/artilleryview.js muzzle(): 4.2 up = TORSO_Y + 1.75)
  ibomber: [[0, 1.6, 1.4]],
  gtank: [[0, 0.2, 1]], gfortress: [[0, 0.2, 1.5]], gmortar: [[0, 0.98, 1.88]], technical: [[0, 1.4, -0.5], [-0.6, 0.6, 2.6]],      // (v120: their guns fire from their own models)                        // (v119) the launcher's mouth, deployed (set from the model: mech.js loadModels)
};
export const TORSO_Y = 2.45;          // torso pivot height in model units (x scale)
export const MECH_HEIGHT = 3.6;       // model height in model units

let nextId = 1;

export class Units {
  // world: { hf, surface, water?, forest?, buildings?, nav }   movers: Movers   damage: Damage
  constructor(world, movers, damage, seed = 1) {
    this.world = world;
    this.movers = movers;
    this.damage = damage;
    this.list = [];            // mechs
    this.structures = [];      // HQs: targets with hit points that don't move (their turret shoots)
    this.factionOf = () => 'human';   // (v119) each side's faction (the game: match.factions): its structures' types
    this.hideouts = [];        // (v115) PFL HQs: buildings standing in for an HQ (game/hideout.js; set by the Match)
    this.wrecks = [];
    this.events = [];          // for the view: { type: 'fire' | 'hit' | 'death', ... } (cleared by whoever reads them)
    this.time = 0;
    let s = seed >>> 0 || 1;
    this.rng = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    this.projectiles = new Projectiles(world, (p, x, y, z, unit) => this._impact(p, x, y, z, unit));
    this.stats = { shots: 0, hits: 0, kills: 0 };
    this.usedPortraits = [new Set(), new Set()];   // portraits in use per side (units/names.js)
  }

  // type: a unit type key, or a variant's (e.g. 'scout:A:0', units/variants.js): the unit's `type` is then the base
  // type (its model and muzzles), `vkey` the variant, `t` the variant's stats.
  // Its side's research applies (game/research.js): an Infantry squad built after the squad-size upgrade is big.
  spawn(type, team, x, z, yaw = team === 0 ? Math.PI : 0) {
    const t0 = UNIT_TYPES[type], big = !!t0.infantry && bonusFor(team, type.split(':')[0]).squad > (t0.squad || 0);
    const t = researchedType(t0, type, team, big), nav = this.world.nav, vkey = type.includes(':') ? type : null;
    type = type.split(':')[0];
    const p = nav.nearestPassable(t.cls, x, z, 30) || { x, z };
    const mover = this.movers.add(p.x, p.z, t.cls);
    const u = {
      id: nextId++, type, vkey, variant: t.variant || null, t, team, alive: true, hp: t.hp, maxHp: t.hp, mover,
      x: p.x, z: p.z, y: mover.y, yaw, torsoYaw: 0, radius: NAV_CLASSES[t.cls].radius, height: MECH_HEIGHT * t.scale,
      order: 'idle', goal: null, guard: { x: p.x, z: p.z }, attackTarget: null, target: null, near: null,
      retargetT: this.rng() * COMBAT.retarget, chaseT: 0, gun: 0,
      seenBy: [0, 0], hitT: 0, phase: this.rng() * 6, amp: 0, kills: 0, rank: 0,
    };
    mover.unit = u;
    mover.speedMult = t.speed || 1;
    arm(u, t.loadout, this.rng);                    // its weapons (units/weapons.js)
    if (t.unarmed && !t.bridger) u.jobs = [];         // (an Engineer; not a Bridging Tank)
    if (t.deploy) { u.deploy = 0; u.deployWant = false; u.idleT = 0; }    // Artillery: 0 = Travel .. 1 = Deployed
    if (t.bridger) { u.deploy = 0; u.lay = null; }                          // Bridging Tank: 0 = Travel .. 1 = bridge laid
    if (t.infantry) { u.soldiers = t.squad; u.garrison = null; u.big = big; }
    nameUnit(u, this.usedPortraits[team] ||= new Set());   // its name and portrait (an Infantry squad's commander's)
    // A campaign veteran (v127, game/campaign.js): its name, portrait, kills and rank come with it; fielded once a battle.
    const V = t0.veteran;
    if (V) {
      u.vet = V.id;
      (this.vetsOut ||= new Set()).add(V.id);
      if (V.name) { this.usedPortraits[team]?.delete(u.portrait); u.name = V.name; u.portrait = V.portrait; this.usedPortraits[team]?.add(u.portrait); }
      if (V.kills) this.setKills(u, V.kills, false);
    }
    this.list.push(u);
    return u;
  }

  // An HQ at (x, z): blocks movement (world.blockers), has a turret, and is a target.
  // (t: its faction's HQ type, v118: the Insectoids' hive has its own shape)
  addHQ(team, x, z, t = null) { return this.addStructure('hq', team, x, z, 1, null, t); }

  // A structure (HQ, auto turret, Mech Lab, Barracks): doesn't move, blocks movement; an armed one (HQ, turret)
  // shoots what comes in range. built: 0..1 while under construction (it only works once finished). yaw: which way
  // it faces (default: a turret toward the enemy, a building toward the middle of the map).
  addStructure(type, team, x, z, built = 1, yaw = null, tt = null) {
    const t = tt || structureType(type, this.factionOf(team)), y = this.world.hf.heightAt(x, z);
    yaw ??= type === 'turret' ? (team === 0 ? Math.PI : 0) : faceMiddle(x, z, team);
    const h = {
      id: nextId++, type, isHQ: type === 'hq', isStructure: true, t, team, alive: true, hp: t.hp * Math.max(0.1, built), maxHp: t.hp,
      x, z, y, yaw, torsoYaw: 0, radius: t.radius, height: t.height, built,
      target: null, near: null, retargetT: 0, gun: 0, seenBy: [0, 0], hitT: 0,
    };
    arm(h, t.loadout, () => 0);
    this.structures.push(h);
    h.blockers = structureBlockers(t, x, z, yaw);
    h.blocker = h.blockers[0];
    (this.world.blockers ||= []).push(...h.blockers);
    this.world.nav?.markDirty(x, z, this._reach(h) + 4);
    return h;
  }
  // How far a structure's obstacles reach from its middle.
  _reach(h) { return Math.max(...h.blockers.map(b => Math.hypot(b.x - h.x, b.z - h.z) + b.r)); }
  _unblock(h) {
    const b = this.world.blockers;
    if (b) for (const o of h.blockers || [h.blocker]) { const i = b.indexOf(o); if (i >= 0) b.splice(i, 1); }
    this.world.nav?.markDirty(h.x, h.z, (h.blockers ? this._reach(h) : h.radius) + 4);
  }

  // Take a structure off the map without a fight (a demolished turret): no wreck, the ground is free again.
  removeStructure(h) {
    h.alive = false;
    this.structures = this.structures.filter(o => o !== h);
    this._unblock(h);
  }

  // ---------- orders ----------
  // opts.snap (the player's orders): on or next to a foxhole or trench, the units take places in it (units/dugin.js).
  order(units, kind, x, z, opts = {}) {
    const live = units.filter(u => u.alive && !this.committed(u));        // (a Bridging Tank laying or laid stays put)
    for (const u of live) if (u.garrison != null) this._exit(u, x, z);      // infantry leave the building
    // (opts.face, v140: the way to face on arriving: a long press and drag; any other order forgets it)
    for (const u of live) { u.order = kind; u.goal = { x, z }; u.attackTarget = null; u.hold = false; u.defend = false; u.face = opts.face ?? null; if (u.t.deploy) { u.deployWant = false; u.idleT = 0; } }
    const seats = opts.snap && live.length ? snapPlaces(this.world, live, x, z, this.list.filter(o => o.team === live[0].team && o.garrison == null && !live.includes(o))) : null;
    const rest = seats ? live.filter(u => !seats.has(u)) : live;
    if (rest.length) this.movers.order(rest.map(u => u.mover), x, z);
    if (seats) for (const [u, p] of seats) this.movers.goTo(u.mover, p.x, p.z);
    // Remember each unit's formation slot as its goal.
    for (const u of live) if (u.mover.goal) u.goal = { ...u.mover.goal };
  }
  // Turn in place to face `yaw` (v140: a long press on the units, then drag the arrow): they stop where they are and
  // turn (the hull and its legs; the torso follows once nothing is in its sights), then keep that facing.
  face(units, yaw) {
    for (const u of units) {
      if (!u.alive || u.isStructure || this.committed(u) || u.garrison != null) continue;
      u.order = 'idle'; u.goal = null; u.attackTarget = null; u.guard = { x: u.x, z: u.z }; u.hold = true; u.face = yaw;
      if (u.mover) this.movers.stop(u.mover);
    }
  }
  attack(units, target) {
    for (const u of units) {
      if (!u.alive || u.team === target.team) continue;
      u.order = 'attack'; u.attackTarget = target; u.goal = null; u.face = null; u.chaseT = 0; u.hold = false; u.defend = false; u.holdFire = false; u.ambush = false;
    }
  }
  // A spot on the ground to fire at (Target Ground): looks like a unit that is always spotted and can't be hurt.
  groundTarget(x, z) {
    return { isGround: true, x, z, y: this.world.hf.heightAt(x, z), alive: true, team: -1, radius: 0, height: 0.6, seenBy: [Infinity, Infinity], t: {} };
  }
  // Target Ground: the armed units fire at the spot (x, z) until given another order, moving into range if need be.
  attackGround(units, x, z) {
    const g = this.groundTarget(x, z), sent = [];
    for (const u of units) {
      if (!u.alive || u.isStructure || u.t.unarmed) continue;
      u.order = 'attack'; u.attackTarget = g; u.goal = null; u.face = null; u.chaseT = 0; u.hold = false; u.defend = false; u.holdFire = false; u.ambush = false; u.smokeShot = false;
      sent.push(u);
    }
    return sent;
  }
  // Artillery smoke shell at (x, z): each gun whose smoke is ready (u.smokeCool) deploys in range and fires one,
  // which leaves a cloud that blocks sight (combat/smoke.js). Returns { sent, wait }: the guns that will fire, and
  // the seconds until the first of the others is ready (0 if none are waiting).
  fireSmoke(units, x, z) {
    const arts = units.filter(u => u.alive && u.t.deploy);
    const ready = arts.filter(u => !(u.smokeCool > 0));
    for (const u of this.attackGround(ready, x, z)) u.smokeShot = true;
    const waiting = arts.filter(u => u.smokeCool > 0).map(u => u.smokeCool);
    return { sent: ready, wait: waiting.length ? Math.min(...waiting) : 0 };
  }

  // Defend stance on or off: on also stops them where they are (they hold their ground and keep firing).
  defend(units, on = true) {
    for (const u of units) {
      if (!u.alive || u.isStructure || u.t.deploy) continue;
      if (on) this.stop([u]);
      u.defend = on;
    }
  }
  // Artillery: deploy (on) or pack up for travel (off). Deploying also stops it where it is.
  deploy(units, on = true) {
    for (const u of units) {
      if (!u.alive || !u.t.deploy) continue;
      if (on) this.stop([u]);
      u.deployWant = on;
    }
  }
  // Ambush (Infantry): spotted only within COMBAT.ambushSpot, and holding fire until they come under fire themselves
  // (springAmbush) or are ordered to attack.
  ambush(units, on = true) { for (const u of units) if (u.alive && u.t.infantry) { u.ambush = on; u.holdFire = on; } }
  springAmbush(u) {
    if (!u.ambush) return;
    u.ambush = false; u.holdFire = false;
    this.events.push({ type: 'ambushSprung', unit: u, x: u.x, y: u.y, z: u.z });
  }
  // Hold fire on or off: the units keep their orders but don't shoot (an attack order lifts it).
  holdFire(units, on = true) { for (const u of units) if (u.alive && !u.isStructure && !u.t.unarmed) u.holdFire = on; }
  stop(units) { for (const u of units) { if (this.committed(u)) continue; u.order = 'idle'; u.goal = null; u.attackTarget = null; u.guard = { x: u.x, z: u.z }; u.hold = true; u.enterB = null; u.face = null; if (u.mover) this.movers.stop(u.mover); } }

  // ---------- Mobile Infantry's jump (v113, JUMP in config.js) ----------
  // Jump the selected Mobile Infantry squads to (x, z): each one ready (not in the air, its jump recharged) flies in
  // an arc to a spot round it (spread like a move order), at most JUMP.range from where it is (a further tap: as far
  // as it can toward it), on ground it can stand on (cliffs, water and walls in between don't matter). Returns
  // { sent, wait, none }: the squads jumping, the seconds until the first of the others is ready, none: no squad
  // could land anywhere there.
  jump(units, x, z) {
    const sq = units.filter(u => u.alive && u.t.jump && !u.jump);
    const ready = sq.filter(u => !(u.jumpCool > 0)), sent = [];
    const nav = this.world.nav, hf = this.world.hf;
    ready.forEach((u, k) => {
      // Spots on rings round the tap (1, 6, 12, ...), as movers.order spreads a group.
      let ring = 0, first = 0, size = 1;
      while (k >= first + size) { first += size; ring++; size = ring * 6; }
      const a = ring ? (k - first) / size * Math.PI * 2 : 0;
      let gx = x + Math.cos(a) * ring * JUMP.spread, gz = z + Math.sin(a) * ring * JUMP.spread;
      if (u.garrison != null) this._exit(u, gx, gz);
      const d = Math.hypot(gx - u.x, gz - u.z);
      if (d > JUMP.range) { gx = u.x + (gx - u.x) / d * JUMP.range; gz = u.z + (gz - u.z) / d * JUMP.range; }
      let p = nav ? nav.nearestPassable(u.t.cls, gx, gz, 6) : { x: gx, z: gz };
      if (p && Math.hypot(p.x - u.x, p.z - u.z) > JUMP.range + 0.5) p = null;
      if (!p || Math.hypot(p.x - u.x, p.z - u.z) < 1) return;
      const dist = Math.hypot(p.x - u.x, p.z - u.z), y1 = nav ? nav.standHeight(p.x, p.z) : hf.heightAt(p.x, p.z);
      u.jump = { x0: u.x, z0: u.z, y0: u.y, x1: p.x, z1: p.z, y1, t: 0, T: JUMP.time + JUMP.timePer * dist,
        h: Math.min(JUMP.maxHeight, JUMP.height + JUMP.heightPer * dist) };
      u.yaw = Math.atan2(p.x - u.x, p.z - u.z); u.torsoYaw = 0;
      u.order = 'idle'; u.goal = null; u.attackTarget = null; u.target = u.near = null; u.defend = false; u.hold = true;
      if (u.mover) { this.movers.stop(u.mover); this.movers.remove(u.mover); }       // (back on the ground when it lands)
      this.events.push({ type: 'jumpOff', unit: u, x: u.x, y: u.y, z: u.z });
      sent.push(u);
    });
    const waiting = sq.filter(u => u.jumpCool > 0).map(u => u.jumpCool);
    return { sent, wait: waiting.length ? Math.min(...waiting) : 0, none: !sent.length && ready.length > 0 };
  }
  // Each step for a squad in the air: along its arc (no walking, no shooting). True while it flies.
  _jumping(u, dt) {
    const J = u.jump;
    if (u.hitT > 0) u.hitT -= dt;
    J.t = Math.min(J.T, J.t + dt);
    const k = J.t / J.T, e = k * k * (3 - 2 * k);           // (eased along the ground: a slow lift-off and landing)
    u.x = J.x0 + (J.x1 - J.x0) * e; u.z = J.z0 + (J.z1 - J.z0) * e;
    u.y = J.y0 + (J.y1 - J.y0) * e + 4 * J.h * k * (1 - k);
    u.amp = 0; u.target = u.near = null;
    if (J.t < J.T) return true;
    this._land(u);
    return false;
  }
  _land(u) {
    const J = u.jump, m = u.mover;
    u.jump = null; u.jumpCool = JUMP.cooldown;
    u.x = m.x = J.x1; u.z = m.z = J.z1; u.y = m.y = J.y1;
    m.goal = null; m.path = null; m.state = 'idle';
    if (!this.movers.list.includes(m)) this.movers.list.push(m);
    this.movers.stop(m);
    u.guard = { x: u.x, z: u.z };
    this.events.push({ type: 'jumpLand', unit: u, x: u.x, y: u.y, z: u.z });
  }

  // ---------- Bridging Tank (v111, world/bridging.js) ----------
  // Laying its bridge, or laid: it takes no more orders and never moves again.
  committed(u) { return (!!u.lay && u.lay.state !== 'go') || !!u.jump; }       // (or Mobile Infantry in the air)
  // Lay a bridge across the water or canyon at (x, z): the selected tank nearest it (not one already laying) drives to
  // the near bank, faces across and lays it. Returns { unit, plan } or { error: 'none' | 'nowater' | 'wide' | 'bank', gap }.
  layBridge(units, x, z) {
    const tanks = units.filter(u => u.alive && u.t.bridger && !this.committed(u)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
    if (!tanks.length) return { error: 'none' };
    let fail = null;
    for (const u of tanks) {
      const plan = planBridge(this.world, u, x, z, u.t.cls);
      if (plan.error) { fail ||= plan; if (plan.error !== 'bank') return plan; continue; }
      u.order = 'lay'; u.goal = { x: plan.x, z: plan.z }; u.attackTarget = null; u.hold = false; u.defend = false;
      u.lay = { x: plan.x, z: plan.z, yaw: plan.yaw, gap: plan.gap, tx: x, tz: z, state: 'go', tries: 0 };
      this.movers.goTo(u.mover, plan.x, plan.z);
      return { unit: u, plan };
    }
    return fail;
  }
  // Each step for a Bridging Tank with a bridge to lay. Returns true when it has nothing else to do this step
  // (turning, laying or laid: no walking, no targets).
  _bridger(u, dt) {
    const L = u.lay;
    if (u.hitT > 0) u.hitT -= dt;
    if (L.state === 'laid') { u.amp = 0; return true; }
    const m = u.mover;
    if (L.state === 'go') {
      if (u.order !== 'lay') { u.lay = null; return false; }           // (given another order on the way)
      const d = Math.hypot(L.x - m.x, L.z - m.z);
      if (d < 1 || (d < 2.5 && m.state === 'idle')) { this.movers.stop(m); L.state = 'turn'; }
      else {
        if (m.state === 'idle') {
          if (++L.tries > 3 || m.gaveUp) { u.lay = null; this.stop([u]); this.events.push({ type: 'layFailed', unit: u, x: u.x, y: u.y, z: u.z }); }
          else this.movers.goTo(m, L.x, L.z);
        }
        return false;
      }
    }
    // Onto the spot (it may have stopped a little short), round to face across, then lay the plates.
    m.planted = true; m.speedMult = 0;
    const k = Math.min(1, dt * 2);
    m.x += (L.x - m.x) * k; m.z += (L.z - m.z) * k;
    u.x = m.x; u.z = m.z; u.y = m.y;
    u.torsoYaw = 0; u.target = u.near = null;
    u.amp += ((L.state === 'turn' ? 0.3 : 0) - u.amp) * Math.min(1, dt * 6);
    if (L.state === 'turn') {
      u.yaw = turnToward(u.yaw, L.yaw, u.t.turn * dt);
      if (Math.abs(wrap(L.yaw - u.yaw)) < 1e-3 && Math.hypot(L.x - m.x, L.z - m.z) < 0.2) { L.state = 'laying'; this.events.push({ type: 'laying', unit: u, x: u.x, y: u.y, z: u.z }); }
    } else {
      u.deploy = Math.min(1, u.deploy + dt / (u.t.layTime || 3));
      if (u.deploy >= 1) this._laid(u);
    }
    return true;
  }
  // The bridge is down: the tank stays where it is for good (no mover), and its deck is a way across (nav grid).
  _laid(u, fromSave = false) {
    const L = u.lay;
    L.state = 'laid';
    if (u.mover) { this.movers.remove(u.mover); u.mover = null; }
    u.x = L.x; u.z = L.z; u.yaw = L.yaw; u.torsoYaw = 0; u.deploy = 1; u.amp = 0;
    u.y = this.world.hf.heightAt(u.x, u.z);
    u.order = 'idle'; u.goal = null; u.hold = true; u.guard = { x: u.x, z: u.z };
    u.span = spanAt(this.world.hf, u.x, u.z, u.yaw);
    this.world.buildings?.spans.push(u.span);
    const r = spanReach(u.span);
    this.world.nav?.markDirty(r.x, r.z, r.r);
    if (!fromSave) this.events.push({ type: 'bridgeLaid', unit: u, x: u.x, y: u.y, z: u.z });
  }
  // A laid tank in a loaded game: straight to its bridge.
  restoreBridge(u, lay) {
    if (u.mover) { this.movers.remove(u.mover); u.mover = null; }
    u.lay = { ...lay };
    this._laid(u, true);
  }
  // It was destroyed: its bridge goes with it (units on it drop off: movers.js steps them out of the water).
  _unspan(u) {
    const B = this.world.buildings;
    if (B) B.spans = B.spans.filter(s => s !== u.span);
    const r = spanReach(u.span);
    this.world.nav?.markDirty(r.x, r.z, r.r);
    this.events.push({ type: 'bridgeLost', unit: u, x: u.x, y: u.y, z: u.z });
    u.span = null;
  }

  // ---------- infantry: buildings and resupply ----------
  // Can squads go into this building (an entry of world.buildings.list)? Houses, factories and bunkers that still
  // stand (not walls, bridges or rubble).
  capacity(b) { return b && b.state !== 'rubble' ? INFANTRY.capacity[b.def.type] || 0 : 0; }
  occupants(bi) { return this.list.filter(u => u.alive && (u.garrison === bi)); }
  // Room for one more squad of this team? (A building held by the enemy can't be entered.)
  canEnter(u, bi) {
    const b = this.world.buildings?.list[bi], cap = this.capacity(b);
    if (!u.t.infantry || !cap || u.garrison === bi) return u.garrison === bi && cap > 0;
    const occ = this.occupants(bi);
    return occ.length < cap && occ.every(o => o.team === u.team);
  }
  // Order infantry into building bi: they walk to its wall nearest them, then go in.
  enter(units, bi) {
    const b = this.world.buildings?.list[bi];
    const inf = units.filter(u => u.alive && u.t.infantry && !u.jump);     // (not in the air)
    if (!b || !this.capacity(b) || !inf.length) return false;
    for (const u of inf) {
      if (u.garrison === bi) continue;
      if (u.garrison != null) this._exit(u, b.def.x, b.def.z);
      u.order = 'enter'; u.enterB = bi; u.attackTarget = null; u.hold = false; u.defend = false; u.goal = null;
      const p = this.port(b, u.x, u.z, 1.6);
      this.movers.order([u.mover], p.x, p.z);
    }
    return true;
  }
  // A point on building b's outline in the direction of (tx, tz) from its middle, `pad` outside it, at window height.
  // floor: which storey of a multi-storey house (its windows are that much higher).
  port(b, tx, tz, pad = 0.6, floor = 0) {
    const c = Math.cos(b.def.rot || 0), s = Math.sin(b.def.rot || 0), dx = tx - b.def.x, dz = tz - b.def.z;
    let lx = dx * c - dz * s, lz = dx * s + dz * c;
    const l = Math.hypot(lx, lz) || 1;
    lx /= l; lz /= l;
    const k = Math.min(Math.abs(lx) > 1e-6 ? b.footprint.hw / Math.abs(lx) : Infinity, Math.abs(lz) > 1e-6 ? b.footprint.hd / Math.abs(lz) : Infinity) + pad;
    lx *= k; lz *= k;
    return { x: b.def.x + lx * c + lz * s, z: b.def.z - lx * s + lz * c, y: this.windowY(b, floor) };
  }
  _inside(u) { return u.garrison != null ? this.world.buildings?.list[u.garrison] : null; }
  // Window height on storey `floor` of building b (one storey: the ground floor's).
  windowY(b, floor = 0) { const s = b.storeys?.[Math.min(floor, b.storeys.length - 1)]; return b.y + (s ? s.y0 - 0.3 : 0) + INFANTRY.windowHeight; }
  // How far a unit sees: its sight, +INFANTRY.storeySight for each storey up a house it is in.
  // Sight: Infantry see further from the upper storeys of a house, and with rank from a foxhole (+8% a rank, v73); a
  // Sensor Unit x SENSORS.sight (v74). Looking at a unit with ECM (e): SENSORS.ecmSight of it, without the sensor.
  sightOf(u, e = null) {
    const fox = u.t.infantry && u.garrison == null && u.rank && inFoxhole(this.world, u.x, u.z) ? 1 + COMBAT.foxholeSight * u.rank : 1;
    const ecm = !!e && hasEquip(e, 'ecm');
    const sensor = !ecm && hasEquip(u, 'sensor') ? SENSORS.sight : 1;
    return (u.t.sight || COMBAT.sightRange) * (u.garrison != null ? 1 + INFANTRY.storeySight * (u.floor || 0) : 1) * fox * sensor * (ecm ? SENSORS.ecmSight : 1);
  }
  // A unit's stock sight: its type's, without rank or any other bonus (a sensor's blips reach this far).
  stockSight(u) { return ((u.rank ? Object.getPrototypeOf(u.t) : u.t).sight) || COMBAT.sightRange; }
  // Is this enemy unit a sensor blip for `team` right now (known to be there, not seen, not a target)?
  blip(team, e) { return !!e.blipBy && e.blipBy[team] > this.time; }
  // How many storeys of a house still stand (up to the first with no walls left; works on a loaded game too).
  storeysOf(b) {
    if (!b?.storeys) return 1;
    const P = this.world.buildings.pieces;
    for (let k = 0; k < b.storeys.length; k++) {
      let any = false;
      for (let i = b.first; i < b.first + b.count && !any; i++) if (P[i].storey === k && P[i].structural && P[i].alive) any = true;
      if (!any) return k;
    }
    return b.storeys.length;
  }
  // Squads in a multi-storey house go up (+1) or down (-1) a storey (not above one that has collapsed).
  climb(units, d) {
    let moved = 0;
    for (const u of units) {
      const b = this._inside(u);
      if (!u.alive || !b?.storeys) continue;
      const f = Math.max(0, Math.min(this.storeysOf(b) - 1, (u.floor || 0) + d));
      if (f !== (u.floor || 0)) { u.floor = f; moved++; }
    }
    return moved;
  }
  _garrison(u, bi) {
    const b = this.world.buildings.list[bi];
    this.movers.remove(u.mover);
    u.mover = null; u.garrison = bi; u.enterB = null; u.floor = 0;
    u.order = 'idle'; u.goal = null; u.hold = true; u.defend = false; u.amp = 0;
    u.x = b.def.x; u.z = b.def.z; u.y = b.y + 0.3;
    u.guard = { x: u.x, z: u.z };
    this.events.push({ type: 'entered', unit: u, building: bi });
  }
  // Out of the building, on the side facing (tx, tz).
  _exit(u, tx = u.x, tz = u.z + 1) {
    const b = this._inside(u);
    u.garrison = null; u.floor = 0;
    const p0 = b ? this.port(b, tx, tz, 1.8) : { x: u.x, z: u.z };
    const p = this.world.nav.nearestPassable(u.t.cls, p0.x, p0.z, 20) || p0;
    const m = u.mover = this.movers.add(p.x, p.z, u.t.cls);
    m.unit = u; m.speedMult = u.t.speed || 1;
    u.x = p.x; u.z = p.z; u.y = m.y;
    u.guard = { x: p.x, z: p.z };
  }
  // Resupply: send infantry to their HQ or a finished FOB (v75; the nearest), where they get lost soldiers back.
  supplyPoints(team) { return [...this.structures.filter(h => h.alive && h.team === team && (h.isHQ || (h.t.supply && h.built >= 1))), ...this.hideouts.filter(h => h.alive && h.team === team)]; }
  // In its own side's PFL HQ building (v115): resupplied there too.
  inHomeHQ(u) { return u.garrison != null && this.hideouts.some(h => h.alive && h.team === u.team && h.bi === u.garrison); }
  nearestSupply(u) { let best = null, bd = Infinity; for (const h of this.supplyPoints(u.team)) { const d = Math.hypot(h.x - u.x, h.z - u.z); if (d < bd) { bd = d; best = h; } } return best; }
  nearSupply(u) { return this.supplyPoints(u.team).some(h => Math.hypot(h.x - u.x, h.z - u.z) - h.radius - u.radius <= INFANTRY.resupplyRange); }
  resupply(units) {
    let sent = 0;
    for (const u of units) {
      if (!u.alive || !u.t.infantry) continue;
      const hqs = this.supplyPoints(u.team).sort((a, b) => Math.hypot(a.x - u.x, a.z - u.z) - Math.hypot(b.x - u.x, b.z - u.z));
      if (!hqs.length) continue;
      const h = hqs[0], d = Math.hypot(u.x - h.x, u.z - h.z) || 1, r = h.radius + u.radius + 3;
      this.order([u], 'move', h.x + (u.x - h.x) / d * r, h.z + (u.z - h.z) / d * r);
      sent++;
    }
    return sent;
  }
  // Per step for infantry: soldiers lost or got back, and resupply next to the HQ.
  // Settling into a foxhole (v131): a squad that has stopped with a free foxhole next to it (SNAP.settle) slides
  // into its middle; there (u.inFox) its soldiers bunch up and crouch in the hole (infantry.js), and an event
  // ('foxholeIn') marks it. Moving off clears it.
  _foxhole(u, m, dt) {
    if (m.state !== 'idle' || u.boarding || u.order === 'enter') { u.inFox = u.foxTo = null; return; }
    if (!u.foxTo) {
      if ((u.foxLook = (u.foxLook || 0) - dt) > 0) return;
      u.foxLook = 0.5;
      const c = foxholeNear(this.world, u.x, u.z, SNAP.settle);
      if (!c || this.list.some(o => o !== u && o.alive && o.garrison == null && Math.hypot(o.x - c.x, o.z - c.z) < SNAP.taken)) return;
      u.foxTo = c;
    }
    const c = u.foxTo, d = Math.hypot(c.x - m.x, c.z - m.z);
    if (d > 0.05) {
      const k = Math.min(1, SNAP.speed * dt / d);
      m.x += (c.x - m.x) * k; m.z += (c.z - m.z) * k; m.y = this.world.hf.heightAt(m.x, m.z);
      u.x = m.x; u.z = m.z; u.y = m.y;
    }
    if (d <= 0.3 && !u.inFox) { u.inFox = c; this.events.push({ type: 'foxholeIn', unit: u, team: u.team, x: c.x, z: c.z, y: this.world.hf.heightAt(c.x, c.z) }); }
  }

  _squad(u, dt) {
    const home = this.inHomeHQ(u);
    if (!u.big && ((u.garrison == null && this.nearSupply(u)) || home)) this.grow(u);
    if (u.hp < u.maxHp && ((u.garrison == null && this.nearSupply(u)) || home)) {
      u.hp = Math.min(u.maxHp, u.hp + u.maxHp / u.t.squad / INFANTRY.resupplyTime * dt);
      u.resupplying = true;
    } else u.resupplying = false;
    const n = soldierCount(u);
    while (n < u.soldiers) {
      u.soldiers--;
      const p = soldierPos(u, u.soldiers, this.time);
      this.events.push({ type: 'soldierDown', unit: u, x: p.x, z: p.z, y: this.world.hf.heightAt(p.x, p.z), yaw: p.yaw, team: u.team });
      if (u.garrison == null) this.wrecks.push({ type: 'soldier', x: p.x, y: this.world.hf.heightAt(p.x, p.z), z: p.z, yaw: p.yaw, torsoYaw: 0, team: u.team, t: 0, tilt: this.rng() < 0.5 ? -1 : 1, phase: 0 });
    }
    if (n > u.soldiers) { u.soldiers = n; this.events.push({ type: 'soldierBack', unit: u }); }
  }
  // A squad inside a building: it stays put, looks out and fires from the windows. Returns false if it came out.
  _garrisonStep(u, dt) {
    const b = this._inside(u);
    // A multi-storey house collapsing at or below its storey: the squad goes down with it.
    if (b && b.collapsedAt !== null && (u.floor || 0) >= b.collapsedAt) { u.garrison = null; this.events.push({ type: 'crushed', unit: u, x: u.x, y: u.y, z: u.z }); this.kill(u); return true; }
    if (!b || b.state === 'rubble') {
      this._exit(u, u.x, u.z + 1);
      this.events.push({ type: 'exposed', unit: u });
      return false;
    }
    u.x = b.def.x; u.z = b.def.z; u.y = b.y + (b.storeys?.[u.floor || 0]?.y0 ?? 0.3);      // (on its storey's floor)
    if (u.attackTarget && !u.attackTarget.alive) { u.attackTarget = null; u.order = 'idle'; }
    if ((u.retargetT -= dt) <= 0) { u.retargetT = COMBAT.retarget; this._findTargets(u); u.coverLevel = 2; u.highLevel = 0; }
    if (u.target && !this.canShootQuick(u, u.target)) u.target = null;
    let target = u.order === 'attack' && u.attackTarget ? (this.canShoot(u, u.attackTarget) ? u.attackTarget : null) : u.target;
    // Ordered to attack something it can't hit from here: come out and go after it.
    if (u.order === 'attack' && u.attackTarget && !target) { this._exit(u, u.attackTarget.x, u.attackTarget.z); return false; }
    if (u.holdFire) target = null;
    const aim = target ? Math.atan2(target.x - u.x, target.z - u.z) : u.yaw + u.torsoYaw;
    u.torsoYaw = turnToward(u.torsoYaw, wrap(aim - u.yaw), u.t.turn * dt);
    this._fireWeapons(u, target, dt);
    u.amp += (0 - u.amp) * Math.min(1, dt * 6);
    if (u.hitT > 0) u.hitT -= dt;
    u.crouch = 0;
    return true;
  }


  // ---------- helpers ----------
  eye(u) { return u.y + u.height * COMBAT.eyeHeight; }
  centre(u) { return u.y + u.height * 0.55; }
  // In range of at least one of its weapons: no further than the furthest reaches, no closer than the closest
  // can fire (a weapon with a minimum range, like the Heavy Mech's missiles, can't fire at anything closer).
  inRange(u, e, range = reach(u)) { const d = Math.hypot(e.x - u.x, e.z - u.z) - (e.radius || 0); return d <= range && d >= minReach(u); }
  tooClose(u, e) { return Math.hypot(e.x - u.x, e.z - u.z) - (e.radius || 0) < minReach(u); }
  // Can this one weapon fire at e? Its own range and minimum range; direct fire needs a clear line from the unit
  // (when the unit also has arcing weapons its target may be out of its sight: checked here, kept a moment).
  weaponReaches(u, w, e) {
    const d = Math.hypot(e.x - u.x, e.z - u.z) - (e.radius || 0);
    if (d > w.range || d < (w.minRange || 0)) return false;
    if (w.indirect || !anyIndirect(u) || e.isGround) return true;
    if (u.losE !== e || u.losT < this.time) { u.losE = e; u.losT = this.time + COMBAT.retarget; u.losOk = this.canSeeDirect(u, e); }
    return u.losOk;
  }
  // Line of sight between two units. A squad inside a building looks (and is seen) through its windows: from a
  // point just outside its wall on that side.
  canSeeDirect(u, e) {
    const a = u.garrison != null ? this.port(this._inside(u), e.x, e.z, 0.6, u.floor || 0) : { x: u.x, y: this.eye(u), z: u.z };
    const b = e.garrison != null ? this.port(this._inside(e), u.x, u.z, 0.6, e.floor || 0) : { x: e.x, y: this.centre(e), z: e.z };
    return lineOfSight(this.world, a.x, a.y, a.z, b.x, b.y, b.z).clear;
  }
  // Can u shoot e now? Direct fire needs its own line of sight; indirect needs anyone on its side to see e.
  // Can u fire at e now? Its side must have spotted e (detection factor), and direct fire needs a clear line.
  canShoot(u, e) {
    if (!e.alive || !this.inRange(u, e)) return false;
    const spotted = e.seenBy[u.team] > this.time;
    if (anyIndirect(u)) return spotted;
    return spotted && this.canSeeDirect(u, e);
  }

  // Detection factor of a unit or structure, 0..1: its own (UNIT_TYPES[..].detect, a percentage), x0.8 in a trench,
  // never below COMBAT.minDetect (or its own factor, if that is lower).
  // Firing doubles it for COMBAT.fireReveal seconds (the muzzle flash gives the shooter away).
  detectOf(e) {
    let f = (e.t.detect ?? 100) / 100;
    if (e.firedT > this.time) f *= 2;
    const own = f;
    const { hf, surface } = this.world;
    const feat = surface ? surface.features[hf.index(Math.round(hf.gx(e.x)), Math.round(hf.gz(e.z)))] : 0;
    if ((feat & FEATURE.TRENCH) || (e.t?.infantry && (feat & (FEATURE.FOXHOLE | FEATURE.ZIGZAG)))) f *= COMBAT.trenchDetect;
    return Math.max(Math.min(own, COMBAT.minDetect), f);     // (the floor never raises a unit above its own factor: Infantry 30%)
  }

  _findTargets(u) {
    // Nearest shootable enemy in range, and nearest visible enemy within chase distance.
    let best = null, bd = Infinity, near = null, nd = Infinity;
    const range = reach(u), minR = minReach(u), indirect = anyIndirect(u), sight0 = this.sightOf(u);
    // (An Insectoid, closeIn: it goes after anything its side has spotted within its sight.)
    const far = u.t.closeIn ? Math.max(range + COMBAT.chaseRange, sight0) : range + COMBAT.chaseRange;
    const sensor = hasEquip(u, 'sensor'), blipR = sensor ? this.stockSight(u) : 0;
    for (let li = 0; li < 2; li++) for (const e of li ? this.structures : this.list) {
      if (!e.alive || e.team === u.team) continue;
      const d = Math.hypot(e.x - u.x, e.z - u.z) - e.radius;
      if (d > Math.max(far, sight0)) continue;
      const ecm = hasEquip(e, 'ecm'), sight = ecm ? this.sightOf(u, e) : sight0;
      // A sensor finds every enemy unit within its carrier's stock sight, seen or not (ECM hides it): a blip.
      if (sensor && !li && !ecm && d <= blipR) (e.blipBy ||= [0, 0])[u.team] = this.time + SENSORS.blipTime;
      // Spotted only within sight x the target's detection factor (stealthy units must be closer to be seen).
      // (Infantry in Ambush: only within COMBAT.ambushSpot, whatever their detection.)
      const spot = sight * this.detectOf(e), sees = d <= (e.ambush ? Math.min(spot, COMBAT.ambushSpot) : spot) && this.canSeeDirect(u, e);
      if (sees) e.seenBy[u.team] = this.time + 1.0;       // spotted: its whole side knows where it is for a moment
      if (isBridge(e)) continue;                         // (a laid bridge: crossed, not shot, unless ordered to, v117)
      // Fire at it if in range and this side has spotted it (by this unit or another one spotting for it).
      // Shells go over obstacles; direct fire still needs a clear line from this unit.
      const close = d < minR;                            // inside every weapon's minimum range: can't fire at it, and no use chasing it
      if (d <= range && !close && d < bd) {
        const spotted = sees || e.seenBy[u.team] > this.time;
        if (spotted && (sees || indirect || this.canSeeDirect(u, e))) { bd = d; best = e; }
      }
      if (d <= far && !close && d < nd && (sees || e.seenBy[u.team] > this.time)) { nd = d; near = e; }
    }
    u.target = best; u.near = near;
  }

  // Artillery: when to deploy and pack up, and the change itself (it can only fire when fully deployed, and only
  // move when fully packed up).
  //   move order: pack up and go.   attack order: deployed while the target is in range, else pack up and close in.
  //   attack-move: deploy on meeting something to shoot; nothing to shoot for 4 s: pack up and carry on.
  //   idle: deploy when something comes in range (and stay deployed). The Deploy button sets it by hand.
  _artillery(u, target, dt) {
    const t = u.t, m = u.mover;
    if (u.order === 'attack' && u.attackTarget) u.deployWant = !!target;
    else if (u.order === 'amove') {
      if (target) { u.deployWant = true; u.idleT = 0; }
      else if (u.deployWant && (u.idleT += dt) > 4) { u.deployWant = false; u.idleT = 0; if (u.goal) this.movers.order([m], u.goal.x, u.goal.z); }
    } else if (u.order === 'idle' && target) u.deployWant = true;
    if (u.deployWant) {
      // Swing the hull round toward the target first (the anchored hull can't turn once deploying starts).
      const facing = !target || Math.abs(wrap(Math.atan2(target.x - u.x, target.z - u.z) - u.yaw)) < 0.6;
      if (m.state === 'moving' && u.deploy === 0 && m.speedNow > 0.1) this.movers.stop(m);
      if (u.deploy > 0 || (facing && m.speedNow < 0.1)) u.deploy = Math.min(1, u.deploy + dt / t.deploy);
    } else u.deploy = Math.max(0, u.deploy - dt / t.deploy);
    m.speedMult = u.deploy > 0 ? 0 : (t.speed || 1);
  }

  // How well placed a unit is, for the icons over it (0 none, 1 moderate, 2 good):
  //   coverLevel: its cover where it stands (good: a trench or deep forest; moderate: rubble, a wall, light forest)
  //   highLevel:  height above the enemy it is fighting or facing (moderate: 2+ units higher, good: 6+)
  _standing(u) {
    const c = coverAt(this.world, u.x, u.z, !!u.t.infantry);
    u.coverLevel = c >= COMBAT.goodCover ? 2 : c > 0.05 ? 1 : 0;
    const foe = u.target || (u.attackTarget?.isGround ? null : u.attackTarget) || u.near;
    const dh = foe && foe.alive ? u.y - foe.y : 0;
    u.highLevel = dh >= COMBAT.goodHigh ? 2 : dh >= COMBAT.someHigh ? 1 : 0;
  }

  _goTo(u, x, z) {
    const m = u.mover, g = m.goal;
    if (m.state !== 'idle' && g && Math.hypot(g.x - x, g.z - z) < 4) return;
    this.movers.order([m], x, z);
  }
  // Insectoids (v109, t.closeIn) never hang back: with a target they keep walking in, firing as they come, until they
  // are right next to it (closeDist from their middle to its edge: their own radius + 1, or just outside their guns'
  // minimum range). True while walking in (false: close enough, or on a move order, or holding fire).
  // (v110: u.standOff, an Insectoid Assault in a Bombardment: it stops at its shortest gun's range - 1, the Pulse
  // Lasers', and comes no closer.)
  closeDist(u) {
    const gs = guns(u), d = Math.max(u.radius + 1, ...gs.map(wi => (wi.w.minRange || 0) + 1));
    return u.standOff && gs.length ? Math.max(d, Math.min(...gs.map(wi => wi.w.range)) - 1) : d;
  }
  _closeIn(u, e, dt) {
    if (u.order === 'move' || u.holdFire || e.isGround) return false;
    if (Math.hypot(e.x - u.x, e.z - u.z) - (e.radius || 0) <= this.closeDist(u)) { if (u.mover.state !== 'idle' && u.closing) { this.movers.stop(u.mover); u.closing = false; } return false; }
    u.closing = true;
    if ((u.chaseT -= dt) <= 0) { u.chaseT = 0.6; this._goTo(u, e.x, e.z); }
    return true;
  }

  // ---------- simulation ----------
  step(dt) {
    this.time += dt;
    const world = this.world;
    for (const u of this.list) {
      if (!u.alive) continue;
      if (u.smokeCool > 0) u.smokeCool = Math.max(0, u.smokeCool - dt);
      if (u.jumpCool > 0) u.jumpCool = Math.max(0, u.jumpCool - dt);
      if (u.jump && this._jumping(u, dt)) { if (u.t.infantry) this._squad(u, dt); continue; }   // (Mobile Infantry in the air)
      if (u.t.infantry) this._squad(u, dt);
      if (u.garrison != null && this._garrisonStep(u, dt)) continue;
      if (u.lay && this._bridger(u, dt)) continue;          // (a Bridging Tank turning, laying or laid)
      const m = u.mover;
      u.x = m.x; u.z = m.z; u.y = m.y;
      if (u.t.infantry) this._foxhole(u, m, dt);
      for (const wi of u.weapons) if (wi.salvo) this._salvoStep(u, wi, dt);          // a missile salvo still launching
      // Infantry ordered into a building: in once they reach its wall (or as close as they could get).
      if (u.order === 'enter') {
        const b = this.world.buildings?.list[u.enterB];
        if (!b || !this.canEnter(u, u.enterB)) { this.stop([u]); u.hold = false; this.events.push({ type: 'enterFailed', unit: u }); }
        else {
          const p = this.port(b, u.x, u.z, 0), d = Math.hypot(p.x - u.x, p.z - u.z);
          if (d < INFANTRY.enterDist + u.radius || (m.state === 'idle' && d < INFANTRY.enterDist + u.radius + 3)) { this._garrison(u, u.enterB); continue; }
          if (m.state === 'idle') { this.stop([u]); u.hold = false; this.events.push({ type: 'enterFailed', unit: u }); }
        }
      }
      // Targeting.
      if (u.attackTarget && !u.attackTarget.alive) { u.attackTarget = null; if (u.order === 'attack') { this.stop([u]); u.hold = false; } }   // target down: guard here (take on whatever else is close)
      if ((u.retargetT -= dt) <= 0) { u.retargetT = COMBAT.retarget; this._findTargets(u); if (u.t.unarmed) u.target = u.near = null; this._standing(u); }
      if (u.target && !this.canShootQuick(u, u.target)) u.target = null;
      // An attack order fires only at its target; other orders shoot whatever is in reach.
      let target = u.t.unarmed ? null : u.order === 'attack' && u.attackTarget
        ? (this.inRange(u, u.attackTarget) && this.canShoot(u, u.attackTarget) ? u.attackTarget : null)
        : u.target;
      if (u.holdFire) target = null;               // Hold Fire: it still looks (and spots), but doesn't shoot
      const art = !!u.t.deploy;
      if (art) this._artillery(u, target, dt);
      // Movement decisions.
      const close = u.t.closeIn && target && !art ? this._closeIn(u, target, dt) : false;   // (an Insectoid: on until right next to it)
      m.planted = (!!u.standOff || !!u.foxTo) && m.state === 'idle';      // (v110: standing off, it isn't shoved forward by those going in)
      if (close) { /* walking in on its target */ }
      else if (u.order === 'attack' && u.attackTarget) {
        if (target === u.attackTarget) { if (m.state !== 'idle') this.movers.stop(m); }
        else if ((u.chaseT -= dt) <= 0) {
          u.chaseT = 1;
          const e = u.attackTarget;
          if (this.tooClose(u, e)) {
            // Too close to fire at: back off to just beyond the minimum range, then fire.
            const dx = u.x - e.x, dz = u.z - e.z, l = Math.hypot(dx, dz) || 1, r = minReach(u) + e.radius + 2;
            this._goTo(u, e.x + dx / l * r, e.z + dz / l * r);
          } else this._goTo(u, e.x, e.z);
        }
      } else if (u.order === 'amove' || u.order === 'idle') {
        const home = u.order === 'amove' ? u.goal : u.guard;
        if (target) { if (m.state !== 'idle') this.movers.stop(m); }
        else if (u.near && (!u.hold || u.t.closeIn) && !art && !u.holdFire && (u.order === 'amove' || Math.hypot(u.near.x - u.guard.x, u.near.z - u.guard.z) < COMBAT.guardRadius)) {
          if ((u.chaseT -= dt) <= 0) { u.chaseT = 1; this._goTo(u, u.near.x, u.near.z); }
        } else if (home && Math.hypot(home.x - u.x, home.z - u.z) > (u.order === 'amove' ? 2.5 : 3) && !doneWith(m, home)) {
          if (m.state === 'idle' && (u.chaseT -= dt) <= 0) { u.chaseT = 1; this.movers.order([m], home.x, home.z); }
        } else if (u.order === 'amove' && m.state === 'idle') { u.order = 'idle'; u.guard = { x: u.x, z: u.z }; u.goal = null; }
      } else if (u.order === 'move' && m.state === 'idle') {
        // Arrived: hold this ground (shoot what comes in range, but don't go chasing).
        u.order = 'idle'; u.guard = { x: u.x, z: u.z }; u.goal = null; u.hold = true;
      }
      // Facing: legs follow the walk; the torso turns toward the target independently.
      const moving = m.state === 'moving' && m.speedNow > 0.1;
      const aim = target ? Math.atan2(target.x - u.x, target.z - u.z) : u.yaw + u.torsoYaw;
      // (A facing ordered, u.face, v140: once stopped with nothing to shoot at it turns to it and keeps it.)
      const faceTo = !moving && !target && u.face != null && m.state === 'idle' ? u.face : null;
      if (u.t.noTorso) {
        // (An Insectoid, v109: no torso; the whole body turns to face its target, walking sideways if need be.)
        u.yaw = turnToward(u.yaw, target ? aim : moving ? m.heading : faceTo ?? u.yaw, u.t.turn * dt);
        u.torsoYaw = 0;
      } else {
        if (moving) u.yaw = turnToward(u.yaw, m.heading, u.t.turn * dt);
        else if (faceTo != null) u.yaw = turnToward(u.yaw, faceTo, u.t.turn * (art && u.deploy > 0 ? 0.3 : 1) * dt);
        else if (target && !(art && u.deploy > 0) && !u.t.turret) u.yaw = turnToward(u.yaw, aim, u.t.turn * 0.5 * dt);   // a deployed gun's hull is anchored
        // (A vehicle's turret, t.turret, v121: it turns all the way round; a mech's torso only so far.)
        const rel = u.t.turret ? wrap(aim - u.yaw) : Math.max(-2.3, Math.min(2.3, wrap(aim - u.yaw)));
        u.torsoYaw = turnToward(u.torsoYaw, target && (!art || u.deploy >= 1) ? rel : 0, u.t.turn * 1.5 * dt);   // Artillery: turret locked in Travel
      }
      // Firing: each weapon on its own, when the torso is on target (Artillery: fully deployed).
      this._fireWeapons(u, target && (!art || u.deploy >= 1) && Math.abs(wrap(aim - u.yaw - u.torsoYaw)) < 0.2 ? target : null, dt);
      // Titans flatten trees as they walk.
      if (u.t.cls === 2 && moving && world.forest) {
        if (world.forest.crush(u.x, u.z, u.radius * 0.9, m.heading) && world.nav) world.nav.markDirty(u.x, u.z, u.radius + 2);
      }
      // Walk animation state.
      const sp = moving ? m.speedNow : 0;
      u.amp += (Math.min(1, sp / 3) - u.amp) * Math.min(1, dt * 6);
      u.phase += dt * sp / (u.t.stride || 2.4 * u.t.scale) * Math.PI * 2;
      if (u.hitT > 0) u.hitT -= dt;
      u.crouch = (u.crouch || 0) + ((u.defend || u.inFox ? 1 : 0) - (u.crouch || 0)) * Math.min(1, dt * 5);
    }
    for (const h of this.structures) {
      if (h.hitT > 0) h.hitT -= dt;           // (the hit flash fades on every structure, unarmed ones too: Mech Lab, Barracks)
      if (h.alive && h.built >= 1 && !h.t.unarmed) this._stepHQ(h, dt);
    }
    this.projectiles.step(dt);
    for (const w of this.wrecks) w.t += dt;
    this.wrecks = this.wrecks.filter(w => w.t < COMBAT.wreckTime + 3);
  }

  // HQ turret: turn toward the nearest visible enemy in range and fire.
  _stepHQ(h, dt) {
    h.y = this.world.hf.heightAt(h.x, h.z);
    if ((h.retargetT -= dt) <= 0) { h.retargetT = COMBAT.retarget; this._findTargets(h); }
    if (h.target && !this.canShootQuick(h, h.target)) h.target = null;
    const target = h.target;
    if (target) {
      const aim = wrap(Math.atan2(target.x - h.x, target.z - h.z) - h.yaw);
      h.torsoYaw = turnToward(h.torsoYaw, aim, h.t.turn * dt);
      this._fireWeapons(h, Math.abs(wrap(aim - h.torsoYaw)) < 0.15 ? target : null, dt);
    } else for (const wi of h.weapons) wi.cool = Math.max(0, wi.cool - dt);
  }

  // Cheap re-check between target searches: still in range and (for direct fire) still visible every few frames.
  canShootQuick(u, e) {
    if (!e.alive || !this.inRange(u, e)) return false;
    return e.seenBy[u.team] > this.time;            // still spotted by this side (detection factor)
  }

  // slot: which of the unit's weapons fires (its place in u.weapons): on a vehicle with weapon models (units/mounts.js)
  // the shot leaves that weapon's barrel.
  muzzle(u, target = null, slot = null) {
    if (u.t.infantry) {
      if (u.garrison != null) return this.port(this._inside(u), target ? target.x : u.x, target ? target.z : u.z + 1, 0.6, u.floor || 0);
      // From the muzzle of the soldier carrying that weapon (v90); with no weapon given, each soldier in turn.
      const carry = soldierWeapons(u);
      let k = slot != null ? carry.findIndex(c => c && c.slot === slot) : -1;
      if (k < 0) k = u.gun = (u.gun + 1) % Math.max(1, u.soldiers);
      const p = soldierPos(u, k, this.time), mz = weaponMuzzle(carry[k]?.id || 'rifle', u.height);
      const c = Math.cos(p.yaw), sn = Math.sin(p.yaw);
      return { x: p.x + mz[0] * c + mz[2] * sn, y: this.world.hf.heightAt(p.x, p.z) + mz[1], z: p.z - mz[0] * sn + mz[2] * c };
    }
    // (no slot given, on a vehicle with weapon models: each of its weapons in turn)
    if (slot == null && u.weapons?.length && mountCount(u.type)) slot = u.gun = (u.gun + 1) % u.weapons.length;
    const mz = (slot != null && mountMuzzle(u.type, slot, u.weapons?.[slot]?.id, TORSO_Y)) || (u.t.muzzles || MUZZLES[u.type])[u.gun = (u.gun + 1) % (u.t.muzzles || MUZZLES[u.type]).length], s = u.t.scale;
    // (A turret off the middle, v120: the guns turn about it, mountPivot; then the whole about the unit.)
    const P = mountPivot(u.type, slot) || [0, 0], ct = Math.cos(u.torsoYaw), st = Math.sin(u.torsoYaw);
    const bx = P[0] + (mz[0] - P[0]) * ct + (mz[2] - P[1]) * st, bz = P[1] - (mz[0] - P[0]) * st + (mz[2] - P[1]) * ct;
    const c = Math.cos(u.yaw), sn = Math.sin(u.yaw);
    return { x: u.x + (bx * c + bz * sn) * s, y: u.y + (TORSO_Y + mz[1]) * s, z: u.z + (-bx * sn + bz * c) * s };
  }

  // A unit's accuracy: its own (with rank), or for the enemy on a harder Enemy Difficulty (v109, DIFFICULTY[..].accuracy,
  // given by the game: accuracyBase(team)) that at rank 0, plus RANK.accuracy per rank. Turrets and HQs keep their own.
  accuracyBase() { return null; }
  accuracyOf(u) {
    const b = u.isStructure ? null : this.accuracyBase(u.team);
    return b == null ? u.t.accuracy : Math.min(1, Math.max(u.t.accuracy, b + RANK.accuracy * (u.rank || 0)));
  }
  // Chance that a direct shot from u hits e.
  hitChance(u, e) {
    const cover = coverAt(this.world, e.x, e.z, !!e.t?.infantry);
    const high = Math.max(-1, Math.min(2, (u.y - e.y) / 4)) * COMBAT.highGround;
    const p = this.accuracyOf(u) * (1 - cover) + high;
    return Math.max(0.03, Math.min(0.98, e.defend ? p * COMBAT.defendHit : p));
  }

  // Each weapon cools down on its own; those ready that can reach the target fire at it (others can't: out of
  // their range, inside their minimum range, or direct fire without a line). An Artillery smoke order: the next
  // shell is a smoke shell, then it holds there (still deployed).
  _fireWeapons(u, target, dt) {
    for (const wi of u.weapons) wi.cool -= dt;
    if (!target) return;
    for (const wi of usable(u)) {                   // (Infantry: only the weapons that still have soldiers to carry them)
      if (wi.w.equip || wi.cool > 0 || wi.salvo || !this.weaponReaches(u, wi.w, target)) continue;     // (equipment never fires)
      wi.cool = wi.w.rof * (0.9 + this.rng() * 0.2);
      if (u.smokeShot && target === u.attackTarget && wi.w.indirect) {
        this._shootSmoke(u, target, wi.w);
        u.smokeShot = false; u.smokeCool = SMOKE.cooldown;
        this.stop([u]);
        return;
      }
      this._fire(u, wi, target);
    }
  }
  // Fire one weapon at e. A salvo weapon (the MLRS rack) starts a stream of `salvo` missiles, salvoGap seconds
  // apart, from the unit's barrels in turn; together they do its damage.
  _fire(u, wi, e) {
    const w = wi.w;
    if (w.melee) { this._strike(u, wi, e); return; }
    if (w.salvo > 1) { wi.salvo = { left: w.salvo, t: 0, target: e, x: e.x, z: e.z }; this._salvoStep(u, wi, 0); return; }
    this._shoot(u, e, w.dmg, w, u.weapons.indexOf(wi));
  }
  // Melee (v109, an Insectoid's legs): a strike lands at once (the unit's hit chance), no shot in the air. A squad in a
  // building is safe: the strike hits the building. u.strikeT: when it struck (the leg lunge, units/modelview.js).
  _strike(u, wi, e) {
    const w = wi.w, y = e.isGround ? this.world.hf.heightAt(e.x, e.z) : this.centre(e) - (e.height || 0) * 0.3;
    const dx = u.x - e.x, dz = u.z - e.z, l = Math.hypot(dx, dz) || 1, r = Math.min(e.radius || 0, l * 0.8);
    const x = e.x + dx / l * r, z = e.z + dz / l * r;              // (the near side of the target)
    u.strikeT = this.time; u.firedT = this.time + COMBAT.fireReveal;
    this.stats.shots++;
    this.events.push({ type: 'fire', kind: 'melee', x, y, z, unit: u });
    if (e.isGround) { this.damage.explode(e.x, e.z, 'melee', y, null); return; }
    if (e.garrison != null) { this.springAmbush(e); this.damage.explode(x, z, 'melee', y, null); return; }
    if (this.rng() >= this.hitChance(u, e)) return;
    this.stats.hits++;
    this.damage.hitUnit(e, w.dmg, u);
    this.events.push({ type: 'hit', kind: 'melee', x, y, z, unit: e, team: u.team });
  }
  _salvoStep(u, wi, dt) {
    const s = wi.salvo, w = wi.w;
    s.t -= dt;
    while (s.left > 0 && s.t <= 0) {
      s.t += w.salvoGap;
      s.left--;
      // The target may have died or slipped out of sight: the rest of the salvo goes where it was.
      const e = s.target.alive ? s.target : { x: s.x, z: s.z, alive: false };
      if (s.target.alive) { s.x = e.x; s.z = e.z; }
      this._shoot(u, e, w.dmg / w.salvo, w, u.weapons.indexOf(wi));
    }
    if (s.left <= 0) wi.salvo = null;
  }
  _shootSmoke(u, e, w) {
    const from = this.muzzle(u, e), a = this.rng() * 6.283, r = Math.sqrt(this.rng()) * COMBAT.shellSpread;
    const x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r;
    u.firedT = this.time + COMBAT.fireReveal;
    this.stats.shots++;
    const p = this.projectiles.fire({ kind: 'smoke', team: u.team, dmg: 0, splash: 0, from, to: { x, y: this.world.hf.heightAt(x, z), z }, speed: w.projSpeed, target: null, willHit: false, shooter: u });
    this.events.push({ type: 'fire', kind: 'shell', x: from.x, y: from.y, z: from.z, unit: u, p });
  }
  _shoot(u, e, dmg, t, slot = null) {
    if (e.isGround) e.y = this.world.hf.heightAt(e.x, e.z);       // (the spot may have been cratered since)
    const from = this.muzzle(u, e, slot);
    u.firedT = this.time + COMBAT.fireReveal;
    this.stats.shots++;
    let to, willHit = false;
    if (t.indirect) {
      // Shells aim where the target is now (not where it will be) and scatter a little.
      const a = this.rng() * 6.283, r = Math.sqrt(this.rng()) * COMBAT.shellSpread;
      const x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r;
      to = { x, y: this.world.hf.heightAt(x, z), z };
    } else {
      willHit = this.rng() < this.hitChance(u, e);
      if (willHit && e.isGround) { to = { x: e.x, y: e.y, z: e.z }; willHit = false; }      // Target Ground: right on the spot
      else if (willHit) to = { x: e.x, y: this.centre(e), z: e.z };
      else {
        // A miss lands on the ground beside or beyond the target.
        const a = this.rng() * 6.283, r = e.radius + 1 + this.rng() * 3;
        const x = e.x + Math.cos(a) * r, z = e.z + Math.sin(a) * r;
        to = { x, y: this.world.hf.heightAt(x, z), z };
      }
    }
    const p = this.projectiles.fire({ kind: t.proj, team: u.team, dmg, splash: t.splash, from, to, speed: t.projSpeed, hitscan: !!t.hitscan, target: e.alive === false || e.isGround ? null : e, willHit, shooter: u });
    this.events.push({ type: 'fire', kind: t.proj, x: from.x, y: from.y, z: from.z, unit: u, p });
  }

  _impact(p, x, y, z, unit) {
    if (p.kind === 'rail' || p.kind === 'flame' || p.kind === 'flamearc') this.events.push({ type: 'impact', kind: p.kind, x, y, z });
    // (v119) The Bomber's Fire Arc lands like a shell (the same blast, crater and splash), and leaves a fire burning.
    if (p.kind === 'flamearc') p = { ...p, kind: 'shell' };
    // A smoke shell: a cloud where it lands, no damage.
    if (p.kind === 'smoke') {
      this.world.smoke?.add(x, z, SMOKE.lifeMin + this.rng() * (SMOKE.lifeMax - SMOKE.lifeMin));
      this.events.push({ type: 'smoke', x, y, z });
      return;
    }
    // A squad in a building can't be hit: the shot strikes the building.
    if (unit && unit.garrison != null) { this.springAmbush(unit); this.damage.explode(x, z, p.kind, y, null); return; }   // (under fire in there: an ambush is sprung)
    if (unit) {
      this.stats.hits++;
      this.damage.hitUnit(unit, p.dmg, p.shooter);
      this.events.push({ type: 'hit', kind: p.kind, x, y, z, unit, team: p.team });
      // Cannon rounds also burst (splash) on the mech they hit.
      if (p.splash > 0) this.damage.explode(x, z, p.kind, y, { dmg: p.dmg * 0.4, splash: p.splash, team: p.team, exclude: unit, by: p.shooter });
      return;
    }
    // Missed or blocked: it hits the ground (or a wall) there.
    this.damage.explode(x, z, p.kind, y, p.splash > 0 ? { dmg: p.dmg, splash: p.splash, team: p.team, by: p.shooter, target: p.target } : null);
  }

  // A kill for unit u: at RANK.kills it gains a rank (stats from rankedType; the extra strength is added at once).
  addKill(u) {
    if (!u || u.isStructure || !u.t) return;
    this.setKills(u, (u.kills || 0) + 1);
  }
  setKills(u, kills, events = true) {
    u.kills = kills;
    const r = rankFor(kills);
    if (r === (u.rank || 0)) return;
    const before = u.t.hp;
    u.rank = r;
    u.t = this.typeOf(u);
    rerank(u);
    u.maxHp += u.t.hp - before; u.hp = Math.max(1, u.hp + u.t.hp - before);
    if (events) this.events.push({ type: 'rankup', unit: u, rank: r, x: u.x, y: u.y + u.height, z: u.z });
  }
  // A unit's stats: its type (or variant), with its side's research (game/research.js) and its rank.
  typeOf(u) { const k = u.vkey || u.type; return rankedType(researchedType(UNIT_TYPES[k], k, u.team, !!u.big), u.rank || 0); }
  // Stats again (research done): new speed at once; more strength raises its maximum (a squad fills it by resupplying).
  retype(u) {
    if (!u.alive || u.isStructure) return;
    const before = u.t.hp;
    u.t = this.typeOf(u);
    u.maxHp += u.t.hp - before;                     // (the hp itself: a squad gets its new soldier by resupplying)
    if (u.mover && !u.t.deploy) u.mover.speedMult = u.t.speed || 1;
  }
  // A side finished some research: its units' stats now.
  applyResearch(team) { for (const u of this.list) if (u.team === team) this.retype(u); }
  // An Infantry squad of a side with the squad-size upgrade, resupplying: it takes the bigger squad (the new places
  // are empty: it gets the soldiers as it resupplies), and rifles for them.
  grow(u) {
    if (u.big || !u.t.infantry || bonusFor(u.team, u.type).squad <= (u.t.squad || 0)) return false;
    u.big = true;
    this.retype(u);
    arm(u, fillLoadout(u.weapons.map(wi => wi.id), u.t.weaponRating), this.rng);
    this.events.push({ type: 'squadUp', unit: u });
    return true;
  }
  // Who gets the kill for u (just destroyed): the enemy unit that did more than RANK.share of the damage to it.
  // Units at the top rank are left out (their damage still hurts, but it no longer counts for kills), so the others
  // can rank up too.
  creditKill(u) {
    if (u.isStructure || !u.dmgBy || !u.dmgTotal) return null;
    const top = RANK.kills.length;
    let best = null, most = 0, total = u.dmgTotal;
    for (const [by, d] of u.dmgBy) {
      if ((by.rank || 0) >= top) { total -= d; continue; }
      if (d > most) { most = d; best = by; }
    }
    if (!best || most <= RANK.share * total || best.team === u.team) return null;
    this.addKill(best);
    return best;
  }

  // Called by Damage when a unit's hp reaches 0.
  kill(u) {
    if (!u.alive) return;
    if (u.isStructure) {
      u.alive = false; u.hp = 0;
      if (u.isHQ) { this.events.push({ type: 'hqDestroyed', team: u.team, x: u.x, y: u.y + u.height * 0.5, z: u.z, unit: u }); return; }
      // A turret, Mech Lab or Barracks: a wreck in its place, and the ground is free again.
      this.stats.kills++;
      this.structures = this.structures.filter(o => o !== u);
      this._unblock(u);
      this.wrecks.push({ x: u.x, y: u.y, z: u.z, yaw: u.yaw, torsoYaw: u.torsoYaw, type: u.type, team: u.team, t: 0, tilt: this.rng() < 0.5 ? -1 : 1, phase: 0, sink0: (1 - u.built) * u.height });
      this.events.push({ type: 'death', x: u.x, y: u.y + u.height * 0.5, z: u.z, unit: u });
      return;
    }
    u.alive = false; u.hp = 0;
    this.stats.kills++;
    if (u.mover) this.movers.remove(u.mover);
    const bed = u.span ? bedProfile(this.world.hf, u.span) : null;
    if (u.span) this._unspan(u);
    if (u.t.infantry) {
      // The last soldier falls where he stood.
      const p = soldierPos(u, 0, this.time);
      this.wrecks.push({ type: 'soldier', x: p.x, y: this.world.hf.heightAt(p.x, p.z), z: p.z, yaw: p.yaw, torsoYaw: 0, team: u.team, t: 0, tilt: 1, phase: 0 });
      u.soldiers = 0;
    } else this.wrecks.push({ x: u.x, y: u.y, z: u.z, yaw: u.yaw, torsoYaw: u.torsoYaw, type: u.type, team: u.team, t: 0, tilt: this.rng() < 0.5 ? -1 : 1, phase: u.phase, deploy: u.deploy, weapons: (u.weapons || []).map(wi => wi.id), ...(bed ? { bed, tilt: 0 } : {}) });
    this.events.push({ type: 'death', x: u.x, y: u.y + u.height * 0.5, z: u.z, unit: u });
    this.list = this.list.filter(o => o !== u);
  }

  // Taken off the field alive (gone aboard a dropship, v129, game/dropship.js): no wreck, no kill, no 'death'.
  withdraw(u) {
    if (!u.alive || u.isStructure) return;
    u.alive = false; u.withdrawn = true; u.garrison = null;
    if (u.mover) { this.movers.remove(u.mover); u.mover = null; }
    this.list = this.list.filter(o => o !== u);
  }

  counts() {
    const c = [0, 0];
    for (const u of this.list) if (u.alive) c[u.team]++;
    return c;
  }
}
