// The Testing Area's spawn menu (v88): put any unit (stock or a side's variant) or building down at once, for either
// side. Tap a Spawn item, then tap the ground (again and again; tap the item again, or Close, to stop). Also: the
// enemy AI on / off (off to start with), the fog of war on / off (off to start with), and power to the full.
//   new Spawner(el, { units, commander, nav, team: () => side, onAI(on), onFog(on), fogOn(), aiOn(), addPower() })
import { UNIT_TYPES, BUILD, INSECT_KEYS, GALEX_KEYS, PFL_KEYS } from '../config.js';
import { STRUCTURE_TYPES } from '../units/units.js';
import { variantsOf } from '../units/variants.js';

const UNITS = ['scout', 'medium', 'assault', 'titan', 'artillery', 'bridger', 'infantry', 'minf', 'builder', ...GALEX_KEYS, ...PFL_KEYS, ...INSECT_KEYS];   // (and the Insectoids', v109)
const BUILDINGS = Object.keys(STRUCTURE_TYPES).filter(k => k !== 'hq');

export class Spawner {
  constructor(btn, panel, opts) {
    Object.assign(this, opts);
    this.btn = btn; this.el = panel;
    this.side = 0;               // whose: 0 yours, 1 the enemy's
    this.armed = null;           // { kind: 'unit' | 'building', key }
    this.count = 0;              // how many put down (tests)
    btn.addEventListener('pointerup', () => this.toggle());
    panel.addEventListener('pointerup', e => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act;
      if (a === 'close') this.toggle(false);
      else if (a === 'side') { this.side = +b.dataset.side; this.arm(null); this.render(); }
      else if (a === 'ai') { this.onAI(!this.aiOn()); this.render(); }
      else if (a === 'fog') { this.onFog(!this.fogOn()); this.render(); }
      else if (a === 'power') { this.addPower(); }
      else if (a === 'unit' || a === 'building') {
        const same = this.armed && this.armed.key === b.dataset.key && this.armed.kind === a;
        this.arm(same ? null : { kind: a, key: b.dataset.key });
      }
    });
    this.render();
  }

  get open() { return this.el.style.display === 'flex'; }
  toggle(on = !this.open) {
    this.el.style.display = on ? 'flex' : 'none';
    this.btn.classList.toggle('on', on);
    if (!on) this.arm(null); else this.render();
  }

  arm(a) {
    this.armed = a;
    this.commander.spawnTap = a ? g => this.put(g.x, g.z) : null;
    for (const b of this.el.querySelectorAll('[data-key]')) b.classList.toggle('on', !!a && b.dataset.key === a.key && b.dataset.act === a.kind);
    this.onArm?.(a);
  }

  // Put the armed unit or building down at (x, z): at once, finished.
  put(x, z) {
    const a = this.armed;
    if (!a) return null;
    let r;
    if (a.kind === 'unit') { r = this.units.spawn(a.key, this.side, x, z); this.units.stop?.([r]); }
    else r = this.units.addStructure(a.key, this.side, x, z, 1);
    this.count++;
    return r;
  }

  render() {
    const T = this.side, aiOn = this.aiOn(), fogOn = this.fogOn();
    const unitKeys = [...UNITS, ...variantsOf(T)];
    const b = (act, key, label) => `<div class="btn" data-act="${act}" data-key="${key}">${label}</div>`;
    this.el.innerHTML = `
      <div class="row"><b>Spawn</b><div class="btn x" data-act="close">Close</div></div>
      <div class="row seg"><div class="btn${T === 0 ? ' on' : ''}" data-act="side" data-side="0">Yours</div><div class="btn${T === 1 ? ' on' : ''}" data-act="side" data-side="1">Enemy</div></div>
      <div class="hd">Units</div>
      <div class="grid">${unitKeys.map(k => b('unit', k, UNIT_TYPES[k].name)).join('')}</div>
      <div class="hd">Buildings</div>
      <div class="grid">${BUILDINGS.map(k => b('building', k, BUILD[k]?.name || STRUCTURE_TYPES[k].name || k)).join('')}</div>
      <div class="hd">Tap one, then tap the ground</div>
      <div class="row"><div class="btn${aiOn ? ' on' : ''}" data-act="ai">Enemy AI: ${aiOn ? 'On' : 'Off'}</div><div class="btn${fogOn ? ' on' : ''}" data-act="fog">Fog: ${fogOn ? 'On' : 'Off'}</div><div class="btn" data-act="power">⚡ Full</div></div>`;
    if (this.armed) this.arm(this.armed);
  }
}
