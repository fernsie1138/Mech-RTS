// Unit groups: slots down the right side of the screen.
//   Tap an empty slot with units selected: they become that group.
//   Tap a group: select it (tap again, with it selected: the camera goes to it).
//   Hold a slot: put the selected units in it instead (or, with nothing selected, empty it).
// A unit can be in more than one group. Groups are kept in saved games (Groups.ids / restore).
export const GROUP_SLOTS = 5;
const HOLD = 0.5;      // seconds to hold a slot to (re)assign it

export class Groups {
  // el: the slot column   selected: the selection (a Set)   select(list): make list the selection
  // focus(units): centre the camera on them   note(text): a short message (banner)
  constructor(el, { selected, select, focus, note = () => {} }) {
    this.el = el; this.selected = selected; this.select = select; this.focus = focus; this.note = note;
    this.slots = Array.from({ length: GROUP_SLOTS }, () => []);
    this.btns = [];
    for (let g = 0; g < GROUP_SLOTS; g++) {
      const b = document.createElement('div');
      b.className = 'btn grp';
      b.dataset.g = g;
      b.innerHTML = `<b>${g + 1}</b><span class="n"></span>`;
      let downT = null, timer = null;
      b.addEventListener('pointerdown', e => {
        e.stopPropagation();
        downT = performance.now();
        timer = setTimeout(() => { timer = null; downT = null; this.hold(g); }, HOLD * 1000);
      });
      const cancel = () => { if (timer) clearTimeout(timer); timer = null; };
      b.addEventListener('pointerup', e => {
        e.stopPropagation();
        if (downT === null) return;            // (a hold: already done)
        // (Held long enough but the timer hasn't run yet, e.g. a slow frame: still a hold.)
        const held = performance.now() - downT >= HOLD * 1000;
        cancel(); downT = null;
        if (held) this.hold(g); else this.tap(g);
      });
      b.addEventListener('pointerleave', () => { cancel(); downT = null; });
      b.addEventListener('pointercancel', () => { cancel(); downT = null; });
      el.appendChild(b);
      this.btns.push(b);
    }
    this.update();
  }

  live(g) { return this.slots[g] = this.slots[g].filter(u => u.alive); }

  assign(g, units = [...this.selected]) {
    this.slots[g] = units.filter(u => u.alive && u.team === 0 && !u.isStructure);
    this.update();
    return this.slots[g].length;
  }

  tap(g) {
    const units = this.live(g);
    if (!units.length) {
      const n = this.selected.size ? this.assign(g) : 0;
      this.note(n ? `Group ${g + 1}: ${n} unit${n > 1 ? 's' : ''}` : 'Select units, then tap a group slot to make a group');
      return;
    }
    const same = units.length === this.selected.size && units.every(u => this.selected.has(u));
    if (same) this.focus(units);
    else this.select(units);
    this.update();
  }

  hold(g) {
    if (this.selected.size) { const n = this.assign(g); this.note(`Group ${g + 1}: ${n} unit${n > 1 ? 's' : ''}`); }
    else { this.slots[g] = []; this.update(); this.note(`Group ${g + 1} emptied`); }
  }

  // Counts on the slots; the group that is exactly the selection is lit.
  update() {
    for (let g = 0; g < GROUP_SLOTS; g++) {
      const units = this.live(g), b = this.btns[g];
      b.querySelector('.n').textContent = units.length ? units.length : '';
      b.classList.toggle('empty', !units.length);
      b.classList.toggle('on', units.length > 0 && units.length === this.selected.size && units.every(u => this.selected.has(u)));
    }
  }

  // Where the column goes: down the right side, in the gap between what is at the top right (buttons, the
  // Engineer's panel when it shows) and the minimap; beside the Engineer's panel if the gap is too small.
  place() {
    const el = this.el, box = id => { const e = document.getElementById(id); return e && getComputedStyle(e).display !== 'none' ? e.getBoundingClientRect() : null; };
    if (getComputedStyle(el).display === 'none') return;
    const tr = box('topright'), bp = box('buildpanel'), mm = box('minimap'), h = el.offsetHeight;
    const top0 = Math.max(tr ? tr.bottom : 0, bp ? bp.bottom : 0) + 6, bottom = (mm ? mm.top : innerHeight) - 6;
    let top, right = null;
    if (bottom - top0 >= h) top = (top0 + bottom - h) / 2;
    else {
      const t = (tr ? tr.bottom : 0) + 6;
      top = Math.max(t, Math.min((t + bottom - h) / 2, bottom - h));
      if (bp && top < bp.bottom) right = innerWidth - bp.left + 4;          // beside the Engineer's panel
    }
    el.style.transform = 'none';
    el.style.top = `${Math.round(top)}px`;
    el.style.right = right === null ? '' : `${Math.round(right)}px`;
  }

  // For saved games: unit ids per slot, and back.
  ids(idOf) { return this.slots.map((s, g) => this.live(g).map(idOf)); }
  restore(lists, byId) {
    this.slots = Array.from({ length: GROUP_SLOTS }, (_, g) => (lists?.[g] || []).map(id => byId.get(id)).filter(Boolean));
    this.update();
  }
}
