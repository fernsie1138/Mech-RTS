// Selecting and ordering mechs (CLAUDE.md §9 orders and touch controls).
//   Tap one of your mechs: select it. Double-tap: select all of that type on screen.
//   One-finger drag (left-drag with a mouse): box-select.
//   Long press (v140) on your unit, then drag: an arrow; let go and it (or the selection it is in) turns in place to
//   face that way. Long press on open ground with units selected, then drag: they go there and then face the arrow.
//   Tap an enemy: the selected mechs attack it. Tap the ground: they go there, by attack-move (default) or move.
//   Two fingers pan / pinch / rotate the camera (right or middle drag with a mouse).
// In a fire test mode (MG / Cannon / Shell) a tap fires at the ground or building instead.
// Engineer orders (placing = 'wall' | 'turret' | 'trench' | 'foxhole' | ...): a foxhole is placed with a tap. A building or
// turret (v88) is planned first like a wall: tap (or drag) to put it, tap again to move it, then Build. A wall or trench is
// planned first (`pending`, shown as a green / red preview): tap for one (across the screen) or drag a line for a
// row; tap again to move it; turn it with rotatePending(); then confirmPending() orders it (cancelPending drops it).
// Tapping an unfinished site with Engineers selected puts them back to work on it.
import { CAMERA, BUILD, POINT_KINDS, SITE_KINDS } from '../config.js';


export class Commander {
  constructor({ units, mechView, view, rts, effects, damage, selected, state, boxEl, construction = null }) {
    Object.assign(this, { units, mechView, view, rts, effects, damage, selected, state, boxEl, construction });
    this.canSee = () => true;    // fog of war: can enemies be seen (and so tapped)?
    this.tapSlop = 14;           // screen pixels: a tap this close to a mech counts as tapping it (more in Mobile Mode)
    this.placing = null;
    this.line = null;
    this.onPlaced = null;        // fn(result, kind) after a Engineer order (result from construction.order)
    this.spawnTap = null;        // fn(ground point): the Testing Area's spawn menu has something armed (v88)
    this.pending = null;         // a planned wall / trench: { kind, cx, cz, len, rot }
    this.onPending = null;       // fn(pending or null) when it changes (the page shows Turn / Build / Cancel)
    this.team = 0;
    this.moveKind = 'move';      // a tap on the ground: plain move (the A-Move button switches to attack-move)
    this.lastTap = { t: 0, unit: null };
    this.box = null;
    this.onSelect = null;        // fn() after the selection changes
    rts.oneFingerPan = false;
    rts.onTap = (cx, cy) => this.tap(cx, cy);
    rts.onStrokeStart = (cx, cy) => this.boxStart(cx, cy);
    rts.onStrokeMove = (cx, cy) => this.boxMove(cx, cy);
    rts.onStrokeEnd = (cx, cy) => this.boxEnd(cx, cy);
    rts.onHold = (cx, cy) => this.hold(cx, cy);
    rts.onHoldMove = (cx, cy) => this.holdMove(cx, cy);
    rts.onHoldEnd = (cx, cy) => this.holdEnd(cx, cy);
    rts.onHoldCancel = () => this._arrow(null);
    this.facing = null;          // a long press being dragged: { units, kind 'turn' | 'move', at (ground), sx, sy (screen) }
  }

  // ---------- facing by a long press and a drag (v140) ----------
  // The units a facing applies to: yours, alive, not structures, not inside a building.
  _facers(list) { return list.filter(u => u.alive && u.team === this.team && !u.isStructure && u.garrison == null && u.mover); }
  // A long press at (cx, cy): returns true if it is taken (on your unit, or on ground the selection can reach).
  hold(cx, cy) {
    if (this.state.weapon !== 'move' || this.placing || this.spawnTap) return false;
    const own = this.mechView.pick(this.rts.screenRay(cx, cy), this.units, this.team) || this.nearestOnScreen(cx, cy, this.team);
    if (own && this._facers([own]).length) {
      if (!this.selected.has(own)) this.setSelection([own]);
      const list = this._facers([...this.selected]), p = this.screen(own) || { x: cx, y: cy };
      this.facing = { units: list, kind: 'turn', at: { x: own.x, y: own.y, z: own.z }, sx: p.x, sy: p.y };
    } else {
      const list = this._facers([...this.selected]), g = list.length ? this.view.pickGround(cx, cy) : null;
      if (!g) return false;
      const nav = this.units.world.nav, cls = Math.max(...list.map(u => u.t.cls ?? 0));
      if (nav && !nav.passable(cls, g.x, g.z)) return false;          // (only ground they can get to)
      this.facing = { units: list, kind: 'move', at: g, sx: cx, sy: cy };
    }
    this._arrow(this.facing.sx, this.facing.sy, this.facing.sx, this.facing.sy);
    return true;
  }
  holdMove(cx, cy) { if (this.facing) this._arrow(this.facing.sx, this.facing.sy, cx, cy); }
  // Let go: the way from where it was pressed to the finger (on the ground) is the facing.
  holdEnd(cx, cy) {
    const f = this.facing;
    this.facing = null;
    this._arrow(null);
    if (!f) return;
    const short = Math.hypot(cx - f.sx, cy - f.sy) < CAMERA.facingMin;
    // (The arrow's end on the ground; failing that, the same screen direction from the camera's view of the ground.)
    // (Measured on the ground from under the arrow's start, so the facing is the way the arrow points on screen.)
    const g = short ? null : this.view.pickGround(cx, cy), o = g && (this.view.pickGround(f.sx, f.sy) || f.at);
    const yaw = g ? Math.atan2(g.x - o.x, g.z - o.z) : short ? null : this._screenYaw(f.sx, f.sy, cx, cy);
    if (f.kind === 'turn') {
      if (yaw == null) return;
      this.units.face(f.units, yaw);
      this.effects.orderMarker(f.at.x, f.at.y, f.at.z, 'move');
    } else {
      this.units.order(f.units, this.moveKind, f.at.x, f.at.z, { snap: true, face: yaw ?? undefined });
      this.effects.orderMarker(f.at.x, f.at.y, f.at.z, this.moveKind === 'amove' ? 'amove' : 'move');
    }
    this.onFace?.(f.kind, yaw, f.units);
  }
  // A screen direction as a facing on the ground (the arrow's end off the ground: in the sky): the ground's own
  // directions for screen up and right, at the middle of the screen.
  _screenYaw(x0, y0, x1, y1) {
    const W = innerWidth / 2, H = innerHeight * 0.6, a = this.view.pickGround(W, H), u = this.view.pickGround(W, H - 60), r = this.view.pickGround(W + 60, H);
    if (!a || !u || !r) return null;
    const dx = (u.x - a.x) * (y0 - y1) + (r.x - a.x) * (x1 - x0), dz = (u.z - a.z) * (y0 - y1) + (r.z - a.z) * (x1 - x0);
    return Math.atan2(dx, dz);
  }
  // The arrow on the screen (an SVG over the game), from (x0, y0) to (x1, y1); null hides it.
  _arrow(x0, y0, x1, y1) {
    if (typeof document === 'undefined') return;
    let el = this._arrowEl;
    if (!el) {
      el = this._arrowEl = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      el.id = 'faceArrow';
      el.innerHTML = '<circle r="14"/><line/><polygon/>';
      document.body.appendChild(el);
    }
    if (x0 == null) { el.style.display = 'none'; return; }
    el.style.display = 'block';
    const [c, l, h] = el.children, d = Math.hypot(x1 - x0, y1 - y0), ux = d ? (x1 - x0) / d : 0, uy = d ? (y1 - y0) / d : -1;
    c.setAttribute('cx', x0); c.setAttribute('cy', y0);
    const L = Math.max(d, 24), tx = x0 + ux * L, ty = y0 + uy * L, bx = tx - ux * 22, by = ty - uy * 22;
    l.setAttribute('x1', x0); l.setAttribute('y1', y0); l.setAttribute('x2', bx); l.setAttribute('y2', by);
    h.setAttribute('points', `${tx},${ty} ${bx - uy * 13},${by + ux * 13} ${bx + uy * 13},${by - ux * 13}`);
    el.classList.toggle('short', d < CAMERA.facingMin);
  }

  setSelection(list) { this.selected.clear(); for (const u of list) if (u.alive) this.selected.add(u); this.onSelect?.(); }
  mine() { return this.units.list.filter(u => u.team === this.team && u.alive); }

  // Screen position of a unit (or null if behind the camera).
  screen(u) {
    const v = new this.view.camera.position.constructor(u.x, u.y + u.height * 0.5, u.z).project(this.view.camera);
    if (v.z > 1) return null;
    return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight };
  }

  nearestOnScreen(cx, cy, team, px = this.tapSlop) {
    let best = null, bd = px;
    for (const u of this.units.list) {
      if (!u.alive || u.team !== team || !this.canSee(u)) continue;
      const p = this.screen(u);
      if (!p) continue;
      const d = Math.hypot(p.x - cx, p.y - cy);
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }

  // Selected units that can build: Engineers, and Infantry with Entrenching Tools (trenches and foxholes only, v74).
  builders() { return [...this.selected].filter(u => u.alive && (u.t.repair || this.construction?.canDig(u))); }
  engineers() { return [...this.selected].filter(u => u.alive && u.t.repair); }

  setPlacing(kind) { this.placing = kind; this.line = null; this.pending = null; this.mechView.preview = null; this.onPending?.(null); }

  // ---------- a planned wall / trench, before it is ordered ----------
  _setPending(p) {
    this.pending = p;
    this.mechView.preview = p ? this._pendingPlan() : null;
    this.onPending?.(p);
  }
  _pendingPlan() {
    const p = this.pending;
    if (p.point) return this.construction.plan(p.kind, p.cx, p.cz, null, null, 0, this.team);      // a building or turret (v88)
    const dx = Math.cos(p.rot), dz = -Math.sin(p.rot);
    return this.construction.plan(p.kind, p.cx - dx * p.len / 2, p.cz - dz * p.len / 2, p.cx + dx * p.len / 2, p.cz + dz * p.len / 2);
  }
  rotatePending(d) { if (this.pending && !this.pending.point) this._setPending({ ...this.pending, rot: this.pending.rot + d }); }
  confirmPending() { if (this.pending) this._place(this._pendingPlan()); }
  cancelPending() { this.setPlacing(null); }

  // Wall / trench direction for a single tap: across the screen at (cx, cy).
  _acrossRot(cx, cy) {
    const a = this.view.pickGround(cx - 60, cy), b = this.view.pickGround(cx + 60, cy);
    return a && b ? Math.atan2(-(b.z - a.z), b.x - a.x) : 0;
  }
  _plan(a, b, cx, cy) {
    // A turret, Mech Lab or Barracks goes where the finger is (a drag moves it about before it is let go).
    if (POINT_KINDS.includes(this.placing)) { const p = b || a; return this.construction.plan(this.placing, p.x, p.z, null, null, 0, this.team); }
    return this.construction.plan(this.placing, a.x, a.z, b ? b.x : null, b ? b.z : null, this._acrossRot(cx, cy));
  }
  _place(plan) {
    const kind = this.placing;
    const r = this.construction.order(this.builders(), plan);
    // A planned one that can't go there (the ground, too far from the HQ...) stays planned, to be moved (v88).
    r.keep = !!this.pending && !r.jobs.length && !!r.refused && !['poor', 'bv', 'needs'].includes(r.refused);
    if (!r.keep) this.setPlacing(null);
    this.onPlaced?.(r, kind);
  }
  // A building or turret planned at a spot (moved there if one is planned already).
  _pointPending(g) { this._setPending({ kind: this.placing, cx: g.x, cz: g.z, point: true }); }

  tap(cx, cy) {
    if (this.state.weapon !== 'move') return this.fireTap(cx, cy);
    // The Testing Area's spawn menu (v88): a unit or building put down where tapped.
    if (this.spawnTap) { const g = this.view.pickGround(cx, cy); if (g) this.spawnTap(g); return; }
    if (this.placing === 'repair' && this.construction) {
      // Repair: tap one of your mechs, turrets or the HQ; the selected Engineers go and mend it.
      const t = this.mechView.pick(this.rts.screenRay(cx, cy), this.units, this.team, true) || this.nearestOnScreen(cx, cy, this.team);
      const kind = this.placing;
      this.setPlacing(null);
      const ok = !!t && this.construction.repair(this.engineers(), t);
      if (ok) { const m = this.repairMark(t); this.effects.orderMarker(m.x, m.y, m.z, 'repair'); }
      this.onPlaced?.({ jobs: [], refused: ok ? null : t ? 'infantry' : 'none', repair: ok ? t : null }, kind);
      return;
    }
    if (this.placing === 'landing') {
      // Where your home dropship lands, before the match (v130): main.js checks the spot.
      const g = this.view.pickGround(cx, cy);
      if (g) this.onLandTap?.(g);
      return;
    }
    if (this.placing === 'dropship' && this.dropship) {
      // Retreat (v129): the dropship comes down on open, level ground near the spot tapped.
      const g = this.view.pickGround(cx, cy);
      this.setPlacing(null);
      const r = g ? this.dropship.call(g.x, g.z) : { error: 'nosite' };
      this.onPlaced?.({ jobs: [], ...r }, 'dropship');
      return;
    }
    if (this.placing === 'jump') {
      // Jump (v113): the selected Mobile Infantry fly to the spot tapped (a marker where each lands).
      const g = this.view.pickGround(cx, cy);
      this.setPlacing(null);
      const r = g ? this.units.jump([...this.selected], g.x, g.z) : { sent: [], wait: 0 };
      for (const u of r.sent) this.effects.orderMarker(u.jump.x1, u.jump.y1, u.jump.z1, 'move');
      this.onPlaced?.({ jobs: [], ...r }, 'jump');
      return;
    }
    if (this.placing === 'bridge') {
      // Lay Bridge (v111): the selected Bridging Tank nearest the spot goes to lay a bridge across the water there.
      const g = this.view.pickGround(cx, cy);
      this.setPlacing(null);
      const r = g ? this.units.layBridge([...this.selected], g.x, g.z) : { error: 'nowater' };
      if (r.plan) this.effects.orderMarker(r.plan.x, this.units.world.hf.heightAt(r.plan.x, r.plan.z), r.plan.z, 'move');
      this.onPlaced?.({ jobs: [], ...r }, 'bridge');
      return;
    }
    if (this.placing === 'ground' || this.placing === 'smoke') {
      // Target Ground / Smoke: the selected units fire at the spot tapped (Artillery: a smoke shell).
      const g = this.view.pickGround(cx, cy), kind = this.placing;
      this.setPlacing(null);
      const sel = [...this.selected].filter(u => u.alive);
      const r = !g ? { sent: [], wait: 0 } : kind === 'ground' ? { sent: this.units.attackGround(sel, g.x, g.z), wait: 0 } : this.units.fireSmoke(sel, g.x, g.z);
      if (r.sent.length) this.effects.orderMarker(g.x, g.y, g.z, 'attack');
      this.onPlaced?.({ jobs: [], refused: g ? null : 'none', ...r }, kind);
      return;
    }
    if (this.placing === 'demolish' && this.construction) {
      // Demolish: tap one of your turrets or walls; the selected Engineers take it down.
      const t = this.demolishTargetAt(cx, cy), kind = this.placing;
      this.setPlacing(null);
      const ok = !!t && this.construction.demolish(this.engineers(), t);
      this.onPlaced?.({ jobs: [], refused: ok ? null : 'none', demolish: ok ? t : null }, kind);
      return;
    }
    if (this.placing && this.construction) {
      const g = this.view.pickGround(cx, cy);
      if (!g) return;
      if (SITE_KINDS.includes(this.placing)) { this._pointPending(g); return; }
      if (POINT_KINDS.includes(this.placing)) { this._place(this._plan(g, null, cx, cy)); return; }
      // Wall / trench: plan one here (or move the one already planned, keeping its angle and length).
      const p = this.pending;
      this._setPending(p ? { ...p, cx: g.x, cz: g.z } : { kind: this.placing, cx: g.x, cz: g.z, len: BUILD[this.placing].len, rot: this._acrossRot(cx, cy) });
      return;
    }
    const ray = this.rts.screenRay(cx, cy);
    // A ray through the body, or failing that the nearest mech within a finger's width on screen (small mechs
    // are tiny when zoomed out, especially on a phone).
    const own = this.mechView.pick(ray, this.units, this.team) || this.nearestOnScreen(cx, cy, this.team);
    // Enemies only by a tap on their body: a tap near one in a crowded fight is a move order, not an attack.
    let enemy = own ? null : this.mechView.pick(ray, this.units, 1 - this.team, true, 0.2);
    if (enemy && !this.canSee(enemy)) enemy = null;
    const now = performance.now();
    // A building: selected Infantry go in. With no Infantry selected, a tap on a building your squads hold
    // selects them.
    const sel0 = [...this.selected].filter(u => u.alive), inf = sel0.filter(u => u.t.infantry);
    const hb = !own && !enemy && this.view.pickBuilding ? this.view.pickBuilding(cx, cy) : null;
    const bi = hb ? this.view.buildings.pieces[hb.piece].b : -1;
    if (bi >= 0 && this.units.capacity(this.view.buildings.list[bi])) {
      if (inf.length && !inf.every(u => u.garrison === bi)) {
        const r = this.units.enter(inf, bi);
        const rest = sel0.filter(u => !u.t.infantry), g = this.view.pickGround(cx, cy);
        if (rest.length && g) this.units.order(rest, this.moveKind, g.x, g.z);
        const b = this.view.buildings.list[bi];
        this.effects.orderMarker(b.def.x, b.y + 0.3, b.def.z, 'move');
        this.onEnter?.(r, bi, inf);
        this.lastTap = { t: now, unit: null };
        return;
      }
      const held = this.units.occupants(bi).filter(u => u.team === this.team);
      // Your hidden HQ (PFL, v115): the first tap shows its build buttons, the next selects the squads inside.
      const hid = !inf.length && this.onWorkshop ? this.hideoutAt?.(bi) : null;
      if (hid && !(held.length && this.lastTap.hq === bi)) { this.onWorkshop(hid); this.lastTap = { t: now, unit: null, hq: bi }; return; }
      if (held.length && !inf.length) { this.setSelection(held); this.lastTap = { t: now, unit: null }; return; }
    }
    // A tap on the landed dropship (v129) with units selected: they go aboard (before anything else under the finger:
    // a unit walking up its ramp, or the HQ behind it).
    {
      const sel = [...this.selected].filter(u => u.alive);
      const gs = sel.length && !enemy && this.dropship?.state === 'landed' ? this.view.pickGround(cx, cy) : null;
      if (gs && this.dropship.near(gs.x, gs.z) && this.dropship.board(sel)) { const r = this.dropship.ramp; this.effects.orderMarker(r.x, this.units.world.hf.heightAt(r.x, r.z), r.z, 'move'); this.lastTap = { t: now, unit: null }; return; }
    }
    // Your finished Mech Lab or Barracks: its menu (design variants: ui/workshop.js).
    const lab = !own && !enemy && this.onWorkshop ? this.mechView.pick(ray, { list: [], structures: this.units.structures.filter(h => (this.prodTypes || ['mechlab', 'barracks']).includes(h.type) && h.alive && h.built >= 1) }, this.team, true) : null;
    if (lab) {
      this.onWorkshop(lab);
      this.lastTap = { t: now, unit: null };
      return;
    }
    if (own) {
      if (this.lastTap.unit && this.lastTap.unit.type === own.type && now - this.lastTap.t < CAMERA.doubleTapMs) {
        // Double tap: every mech of this type on screen.
        this.setSelection(this.mine().filter(u => u.type === own.type && this.onScreen(u)));
      } else this.setSelection([own]);
      this.lastTap = { t: now, unit: own };
      return;
    }
    this.lastTap = { t: now, unit: null };
    const sel = [...this.selected].filter(u => u.alive);
    if (!sel.length) { this.onEmpty?.(); return; }     // (a tap on nothing: the console's context area clears)
    if (enemy) { this.units.attack(sel.filter(u => !u.t.unarmed), enemy); this.effects.orderMarker(enemy.x, enemy.y + enemy.height, enemy.z, 'attack'); return; }
    const g = this.view.pickGround(cx, cy);
    if (!g) return;
    // An unfinished site: selected Engineers go back to work on it; the rest of the selection moves there.
    const site = this.construction?.siteAt(g.x, g.z, this.team);
    const builders = site ? this.builders() : [];
    if (builders.length) this.construction.assign(builders, [site]);
    const rest = sel.filter(u => !builders.includes(u));
    if (rest.length) this.units.order(rest, this.moveKind, g.x, g.z, { snap: true });   // (into a foxhole or trench there)
    this.effects.orderMarker(g.x, g.y, g.z, this.moveKind === 'amove' ? 'amove' : 'move');
  }

  // Your turret or Engineer-made wall under the screen point, as a demolish target, or null.
  // Where the repair marker goes: over the unit.
  repairMark(t) { return { x: t.x, y: t.y + (t.height || 2) * 0.5, z: t.z }; }

  demolishTargetAt(cx, cy) {
    const ray = this.rts.screenRay(cx, cy), C = this.construction;
    const s = this.mechView.pick(ray, { list: [], structures: this.units.structures }, this.team, true);
    if (s && C.canDemolish(s, this.team)) return s;
    const h = this.view.pickBuilding(cx, cy), B = this.view.buildings;
    if (h) { const t = { building: B.list[B.pieces[h.piece].b] }; if (C.canDemolish(t, this.team)) return t; }
    // A finger's width off a turret still counts.
    let best = null, bd = this.tapSlop * 2.5;
    for (const o of this.units.structures) {
      if (!C.canDemolish(o, this.team)) continue;
      const p = this.screen(o), d = p ? Math.hypot(p.x - cx, p.y - cy) : Infinity;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  onScreen(u) { const p = this.screen(u); return p && p.x >= 0 && p.y >= 0 && p.x <= innerWidth && p.y <= innerHeight; }

  fireTap(cx, cy) {
    const g = this.view.pickGround(cx, cy), b = this.view.pickBuilding(cx, cy), cam = this.view.camera.position;
    if (b && (!g || b.point.distanceTo(cam) < Math.hypot(g.x - cam.x, g.y - cam.y, g.z - cam.z))) this.damage.explode(b.point.x, b.point.z, this.state.weapon, b.point.y);
    else if (g) this.damage.explode(g.x, g.z, this.state.weapon);
  }

  boxStart(cx, cy) {
    if (this.state.weapon !== 'move') return;
    // Repair mode: a press that lasts a moment or drifts a little (easy with a finger) is still a tap on the mech.
    if (['repair', 'demolish', 'ground', 'smoke', 'bridge', 'jump', 'dropship', 'landing'].includes(this.placing)) { this.repairPress = { cx, cy }; return; }
    if (this.placing && this.construction && BUILD[this.placing]) {
      const a = this.view.pickGround(cx, cy);
      if (a) { this.line = { a }; this.mechView.preview = this._plan(a, null, cx, cy); }
      return;
    }
    this.box = { x0: cx, y0: cy, x1: cx, y1: cy };
    this._drawBox();
  }
  boxMove(cx, cy) {
    if (this.line) {
      const b = this.view.pickGround(cx, cy);
      if (b) { this.line.b = b; this.mechView.preview = this._plan(this.line.a, b, cx, cy); }
      return;
    }
    if (!this.box) return;
    this.box.x1 = cx; this.box.y1 = cy; this._drawBox();
  }
  boxEnd(cx, cy) {
    if (this.repairPress) { const p = this.repairPress; this.repairPress = null; this.tap(p.cx, p.cy); return; }
    if (this.line) {
      const { a, b } = this.line;
      this.line = null;
      if (SITE_KINDS.includes(this.placing)) { this._pointPending(b || a); return; }
      if (POINT_KINDS.includes(this.placing)) { this._place(this._plan(a, b || null, cx, cy)); return; }
      // A line drawn with a finger: planned along it, ready to turn or build.
      const L = b ? Math.hypot(b.x - a.x, b.z - a.z) : 0, len = BUILD[this.placing].len;
      if (L < len * 0.5) this._setPending({ kind: this.placing, cx: a.x, cz: a.z, len, rot: this._acrossRot(cx, cy) });
      else this._setPending({ kind: this.placing, cx: (a.x + b.x) / 2, cz: (a.z + b.z) / 2, len: L, rot: Math.atan2(-(b.z - a.z), b.x - a.x) });
      return;
    }
    const b = this.box;
    this.box = null;
    this.boxEl.style.display = 'none';
    if (!b) return;
    const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1);
    if (x1 - x0 < 8 && y1 - y0 < 8) return;
    this.setSelection(this.mine().filter(u => { const p = this.screen(u); return p && p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1; }));
  }
  _drawBox() {
    const b = this.box, s = this.boxEl.style;
    s.display = 'block';
    s.left = Math.min(b.x0, b.x1) + 'px'; s.top = Math.min(b.y0, b.y1) + 'px';
    s.width = Math.abs(b.x1 - b.x0) + 'px'; s.height = Math.abs(b.y1 - b.y0) + 'px';
  }
}
