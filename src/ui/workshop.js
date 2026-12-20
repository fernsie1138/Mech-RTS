// The Mech Lab and Barracks menus: design variants of the mechs (Mech Lab) or of the Infantry squad (Barracks).
// Tap one of your finished Mech Labs or Barracks to open it. Pick a unit, change its loadout (and for a mech, trade
// up to one unit of armour for weapon rating or back: VARIANT in config.js), then "Add Variant": a new build button
// "<unit> A", "B"... For the squad, each soldier carries part of the loadout: a weapon of size n needs n soldiers,
// the rest go unarmed.
import { UNIT_TYPES, WEAPONS, VARIANT } from '../config.js';
import { loadoutSize, loadoutStats, loadoutNames, offered, fits } from '../units/weapons.js';
import { researchedType } from '../game/research.js';
import { variantType, checkVariant, addVariant, variantsOf } from '../units/variants.js';

const fmt = v => (v >= 10 ? Math.round(v).toString() : v.toFixed(1));

export class Workshop {
  // onAdd(key): a variant was added (the HUD gets its build button; it is remembered).
  // allows(base): whether the side's faction has that unit (v115: a PFL Lab offers only the Infantry squad).
  constructor({ team = 0, onAdd = () => {}, allows = () => true } = {}) {
    this.team = team; this.onAdd = onAdd; this.allows = allows;
    this.el = null; this.kind = 'mechlab'; this.base = null; this.draft = null;
  }

  open(kind) {
    this.kind = kind === 'barracks' ? 'barracks' : 'mechlab';
    if (!this.el) this._build();
    const bases = this._bases();
    if (!bases.includes(this.base)) this._pick(bases[0]); else this._render();
    this.el.style.display = 'flex';
  }
  close() { if (this.el) this.el.style.display = 'none'; }
  get isOpen() { return !!this.el && this.el.style.display === 'flex'; }

  _bases() { return this.basesFor(this.kind); }
  // The units a Mech Lab ('mechlab') or Barracks ('barracks') designs variants of, for this side's faction.
  basesFor(kind) { return (kind === 'barracks' ? [...VARIANT.infantry, ...VARIANT.vehicles] : VARIANT.mechs).filter(k => this.allows(k)); }   // (the Technical: v140, the PFL's)
  _pick(base) {
    this.base = base;
    this.draft = { loadout: [...UNIT_TYPES[base].loadout], armour: 0 };
    this.msg = '';
    this._render();
  }

  _build() {
    const el = this.el = document.createElement('div');
    el.id = 'workshop';
    el.className = 'screen';
    el.innerHTML = '<div class="box panel"><h2></h2><div class="scroll"></div><div class="actions"><div class="btn go" data-act="add">Add Variant</div><div class="btn" data-act="close">Done</div></div></div>';
    document.body.appendChild(el);
    for (const t of ['pointerdown', 'pointerup', 'touchstart', 'wheel']) el.addEventListener(t, e => e.stopPropagation());
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const a = b.dataset.act, d = this.draft;
      if (a === 'close') this.close();
      else if (a === 'base') this._pick(b.dataset.base);
      else if (a === 'rm') { d.loadout.splice(+b.dataset.i, 1); this.msg = ''; this._render(); }
      else if (a === 'armour') { const v = d.armour + +b.dataset.d; if (Math.abs(v) <= VARIANT.maxArmour) { d.armour = v; this.msg = ''; this._render(); } }
      else if (a === 'stock') { d.loadout = [...UNIT_TYPES[this.base].loadout]; d.armour = 0; this.msg = ''; this._render(); }
      else if (a === 'add') {
        if (!d.loadout.length) { this.msg = 'Give it at least one weapon first.'; this._render(); return; }
        const r = addVariant(this.team, this.base, d);
        if (r.error) this.msg = r.dup ? `Not saved: it looks the same as ${r.dup} (the same weapons).` : `Can't add it: ${r.error}`;
        else { this.msg = `${UNIT_TYPES[r].name} added: build it from its button in the console.`; this.onAdd(r); }
        this._render();
      }
    });
    el.addEventListener('change', e => {
      if (e.target.dataset.act !== 'addw' || !e.target.value) return;
      this.draft.loadout.push(e.target.value);
      this.msg = '';
      this._render();
    });
  }

  _render() {
    const el = this.el, B = UNIT_TYPES[this.base], d = this.draft, inf = !!B.infantry;
    const T = researchedType(variantType(this.base, '·', this.team, d), this.base, this.team, true), used = loadoutSize(d.loadout), rating = T.weaponRating, st = loadoutStats(T, d.loadout);
    const ok = checkVariant(this.base, d).ok && d.loadout.length > 0;
    el.querySelector('h2').textContent = this.kind === 'barracks' ? (this._bases().some(k => VARIANT.vehicles.includes(k)) ? 'Variants: Infantry and vehicles' : 'Barracks: Infantry variants') : 'Mech Lab: mech variants';
    // Units to choose from, each with its variants so far.
    const tabs = this._bases().map(k => {
      const vs = variantsOf(this.team, k).map(v => `<div class="vrow"><b>${UNIT_TYPES[v].marks}</b> ${loadoutNames(UNIT_TYPES[v].loadout) || 'unarmed'}${UNIT_TYPES[v].armour ? ` · armour ${UNIT_TYPES[v].armour > 0 ? '+' : ''}${UNIT_TYPES[v].armour} (${UNIT_TYPES[v].hp} hp)` : ''}</div>`).join('');
      return `<div class="wbase${k === this.base ? ' on' : ''}"><div class="btn${k === this.base ? ' go' : ''}" data-act="base" data-base="${k}">${UNIT_TYPES[k].name}</div>${vs}</div>`;
    }).join('');
    // The loadout being designed.
    const fit = Object.keys(WEAPONS).filter(id => offered(WEAPONS[id], T) && fits(T, d.loadout, WEAPONS[id]));
    const add = fit.length ? `<select data-act="addw"><option value="">+ Add weapon…</option>${fit.map(id => `<option value="${id}">${WEAPONS[id].name} (size ${WEAPONS[id].size})</option>`).join('')}</select>` : '<span class="none">full</span>';
    const chips = d.loadout.map((id, i) => `<span class="chip">${WEAPONS[id].name} <small>${WEAPONS[id].size}</small><b data-act="rm" data-i="${i}" title="Take it off">✕</b></span>`).join('') || '<span class="none">no weapons</span>';
    let extra = '';
    if (inf) {
      // The squad: each soldier and what he carries (a weapon of size n takes n soldiers; the rest are unarmed).
      const slots = [];
      [...d.loadout].sort((a, b) => WEAPONS[b].size - WEAPONS[a].size).forEach(id => { for (let k = 0; k < WEAPONS[id].size; k++) slots.push({ id, first: k === 0, span: WEAPONS[id].size }); });
      while (slots.length < T.squad) slots.push(null);
      extra = `<div class="squad">${slots.map(s => (s ? (s.first ? `<div class="sol w" style="flex:${s.span}">${WEAPONS[s.id].name}</div>` : '') : '<div class="sol u">unarmed</div>')).join('')}</div>
        <p class="sub">Soldiers fall smallest weapons first (the unarmed before them). A weapon with fewer soldiers left than its size can't fire.</p>`;
    } else if (VARIANT.vehicles.includes(this.base)) {
      extra = `<p class="sub">strength ${T.hp} · weapon rating ${rating} · ${d.loadout.length} of ${T.mounts} weapon mounts used · infantry and vehicle weapons both fit</p>`;
    } else {
      extra = `<div class="armour">Armour <span class="btn small" data-act="armour" data-d="-1">−</span> <b>${d.armour > 0 ? '+' : ''}${d.armour}</b> <span class="btn small" data-act="armour" data-d="1">+</span>
        <span class="sub">strength ${T.hp} · weapon rating ${rating} (one unit of armour = ${VARIANT.armourHp} strength for 1 weapon rating)${T.mounts != null ? ` · ${d.loadout.length} of ${T.mounts} weapon mounts used` : ''}</span></div>`;
    }
    el.querySelector('.scroll').innerHTML = `<div class="wgrid"><div class="wbases">${tabs}</div><div class="wedit">
      <h3>New ${B.name} variant</h3>
      ${extra}
      <div class="used${used > rating ? ' over' : ''}">${inf ? 'Soldiers carrying weapons' : 'Weapon rating used'}: ${used} / ${rating}</div>
      <div class="chips">${chips} ${add}</div>
      <div class="sum">DPS ${fmt(st.dps)} · range ${st.range}${st.minRange ? ` (min ${st.minRange})` : ''}${st.indirect ? ' · arcing' : ''}</div>
      <div><span class="btn small" data-act="stock">Back to stock</span></div>
      <p class="msg">${this.msg || ''}</p>
    </div></div>`;
    el.querySelector('[data-act="add"]').classList.toggle('dis', !ok);
  }
}
