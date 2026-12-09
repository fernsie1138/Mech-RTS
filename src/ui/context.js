// The console's context area (v81, Testing Area): what it shows depends on what is selected.
//  - Units: a panel for each, two high, running on to the right (scrolls sideways when full): a portrait (David's,
//    units/names.js), the unit's picture (ui/thumbs.js), its type, rank (kills) and name. Tap one: just that unit.
//  - Your Mech Lab, Barracks or HQ (tap it): that building's build buttons, with the unit pictures, and for a Mech Lab
//    or Barracks a Lab button for the variant designer (ui/workshop.js). The build buttons are the HUD's own (ui/hud.js),
//    moved here from the left of the screen.
import { portraitStyle } from '../units/names.js';
import { UNIT_TYPES, PRODUCER } from '../config.js';

const RANKS = ['Recruit', 'Private First Class', 'Corporal', 'Sergeant'];
const NAMES = { hq: 'HQ', mechlab: 'Mech Lab', barracks: 'Barracks' };

export class ContextArea {
  // el: #ctxArea. hud: its build buttons are moved here. thumbs: unit pictures. openLab(h): the variant designer.
  // select(list): select these units.
  constructor({ el, hud, thumbs, selected, openLab, select }) {
    Object.assign(this, { el, hud, thumbs, selected, openLab, select });
    el.innerHTML = `<div class="units scroll" id="ctxUnits"></div>
      <div class="prod" id="ctxProd"><div class="head"><span class="ttl"></span><span class="qinfo"></span><div class="btn" id="btnLab">Lab</div></div><div class="cards scroll" id="ctxCards"></div></div>`;
    this.unitsEl = el.querySelector('.units');
    this.prodEl = el.querySelector('.prod');
    this.cardsEl = el.querySelector('.cards');
    // The build buttons: here now (new variants' buttons land here too).
    for (const k of hud.keys) this.cardsEl.appendChild(hud.cards[k]);
    hud.el.build = this.cardsEl;
    this.prod = null;                    // the building whose build buttons are shown
    this.panels = new Map();             // unit -> its panel
    this.t = 1;
    el.querySelector('#btnLab').addEventListener('pointerup', () => { if (this.prod) this.openLab(this.prod); });
    this._render();
  }

  // A tap on your Mech Lab / Barracks / HQ: its build buttons.
  showProducer(h) { this.prod = h; this.select([]); this.prod = h; this._render(); }
  // A tap on nothing with nothing selected, or a new selection: back to the units (or empty).
  clearProducer() { if (this.prod) { this.prod = null; this._render(); } }
  onSelect() { if (this.selected.size) this.prod = null; this._render(); }

  _render() {
    const prod = this.prod && this.prod.alive ? this.prod : null;
    this.el.classList.toggle('mode-prod', !!prod);
    this.el.classList.toggle('mode-units', !prod && this.selected.size > 0);
    if (prod) {
      this.prodEl.querySelector('.ttl').textContent = NAMES[prod.type] || prod.t?.name || '';
      this.prodEl.querySelector('#btnLab').style.display = prod.type === 'mechlab' || prod.type === 'barracks' ? '' : 'none';
      this._cards(prod.type);
    }
    // Unit panels: one per selected unit, in a steady order (by type, then as selected).
    const list = prod ? [] : [...this.selected].filter(u => u.alive);
    for (const [u, p] of this.panels) if (!list.includes(u)) { p.remove(); this.panels.delete(u); }
    list.sort((a, b) => (a.t.cls ?? 0) - (b.t.cls ?? 0) || String(a.vkey || a.type).localeCompare(String(b.vkey || b.type)) || a.id - b.id);
    list.forEach(u => { const p = this.panels.get(u) || this._panel(u); this.unitsEl.appendChild(p); });
    this._text();
    this._pics();
  }

  _panel(u) {
    const p = document.createElement('div');
    p.className = 'upanel';
    const k = u.vkey || u.type;
    p.innerHTML = `<div class="portrait"${u.portrait != null ? ` style="${portraitStyle(u.portrait)}"` : ''}></div><div class="pic"><img alt="" data-k="${k}"></div><div class="txt"><div class="ty"></div><div class="rk"></div><div class="nm"></div></div>`;
    // Tap a panel: just that unit (a drag scrolls the row instead).
    let x0 = 0, y0 = 0;
    p.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
    p.addEventListener('pointerup', e => { if (Math.hypot(e.clientX - x0, e.clientY - y0) < 10 && u.alive) this.select([u]); });
    this.panels.set(u, p);
    return p;
  }

  // Type, rank and kills (they change as the unit fights).
  _text() {
    for (const [u, p] of this.panels) {
      const ty = u.t.name, rk = `${RANKS[u.rank || 0]} (${u.kills || 0} kill${u.kills === 1 ? '' : 's'})`;
      const a = p.querySelector('.ty'), b = p.querySelector('.rk');
      if (a.textContent !== ty) a.textContent = ty;
      if (b.textContent !== rk) b.textContent = rk;
      p.querySelector('.nm').textContent = u.name || '';
    }
  }

  // The building's own build buttons only (a variant's too), each with its unit's picture.
  _cards(type) {
    for (const k of this.hud.keys) {
      const c = this.hud.cards[k];
      if (c.parentElement !== this.cardsEl) this.cardsEl.appendChild(c);
      c.style.display = PRODUCER[k] === type ? '' : 'none';
      if (!c.querySelector('.pic')) { const i = document.createElement('img'); i.className = 'pic'; i.alt = ''; i.dataset.k = k; c.prepend(i); }
    }
  }

  // Pictures not drawn yet: ask again.
  _pics() {
    for (const img of this.el.querySelectorAll('img[data-k]:not([src])')) { const url = this.thumbs.get(img.dataset.k); if (url) img.src = url; }
  }

  // Per frame (text a few times a second).
  update(dt) {
    this.thumbs.update();
    if (this.prod && !this.prod.alive) { this.prod = null; this._render(); }
    if ((this.t += dt) < 0.25) return;
    this.t = 0;
    if ([...this.panels.keys()].some(u => !u.alive)) this._render();
    if (this.prod) {
      this._cards(this.prod.type);
      const q = this.prod.queue || [];
      this.prodEl.querySelector('.qinfo').textContent = q.length ? `Building ${UNIT_TYPES[q[0]]?.short || ''}${q.length > 1 ? ` · ${q.length - 1} waiting` : ''}` : '';
    }
    this._text();
    this._pics();
  }
}
