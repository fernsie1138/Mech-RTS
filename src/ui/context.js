// The console's context area (v81, Testing Area): what it shows depends on what is selected.
//  - Units: a panel for each, two high, running on to the right (scrolls sideways when full): a portrait (David's,
//    units/names.js), the unit's picture (ui/thumbs.js), its type, name, then rank (kills) (v125). Tap one: just that unit.
//  - Your Mech Lab, Barracks or HQ (tap it): that building's build buttons, with the unit pictures, and for a Mech Lab
//    or Barracks a Lab button for the variant designer (ui/workshop.js). The build buttons are the HUD's own (ui/hud.js),
//    moved here from the left of the screen.
//  - v84: with Engineers selected, their build items follow the unit panels (in a new column): Mech Lab, Barracks,
//    Turret, Trench, Wall, Foxhole, FOB, then Repair and Demolish, each on a grey plate with a picture, its cost and
//    build time (one Engineer's seconds). Infantry with Entrenching Tools: Trench and Foxhole only. They are the
//    buttons of the old Engineer panel (#buildpanel, index.html), moved here, so main.js's handlers keep working.
//  - v86: your Research Lab (tap it): its research (RESEARCH in config.js) as cards like the build buttons: the unit
//    it improves, name, cost and time, what it does. Tap: research it; press and hold: take it back off the queue.
//    Done ones show a tick and can't be picked again.
import { portraitStyle } from '../units/names.js';
import { weaponMarks } from '../units/variants.js';
import { UNIT_TYPES, WEAPONS, PRODUCER, BUILD, RESEARCH, RESEARCH_KEYS, buildName } from '../config.js';
import { researched } from '../game/research.js';

const BUILD_ORDER = ['mechlab', 'barracks', 'reslab', 'turret', 'trench', 'ztrench', 'wall', 'foxhole', 'fpos', 'bunker', 'fob'];
const HOLD_MS = 500;
const DIG = ['trench', 'ztrench', 'foxhole', 'fpos'];

// Little drawn icons for Repair (a wrench) and Demolish (a blast), as picture URLs.
function icon(kind) {
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const g = c.getContext('2d');
  g.translate(48, 48);
  if (kind === 'repair') {
    g.rotate(-Math.PI / 4);
    g.fillStyle = '#c9ccc8'; g.strokeStyle = '#2a2c28'; g.lineWidth = 3;
    g.beginPath(); g.roundRect(-7, -6, 14, 46, 5); g.fill(); g.stroke();                          // handle
    g.beginPath(); g.arc(0, -22, 17, 0, Math.PI * 2); g.fill(); g.stroke();                          // head
    g.fillStyle = '#20221e'; g.beginPath(); g.rect(-7, -44, 14, 22); g.fill();                       // jaw
    g.fillStyle = '#9da09b'; g.fillRect(-3, 4, 6, 30);
  } else {
    const star = (r0, r1, n, col) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, r = i % 2 ? r1 : r0 * (0.85 + 0.15 * Math.sin(i * 7)); g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.closePath(); g.fill(); };
    star(44, 22, 11, '#c2410c'); star(34, 16, 9, '#f59e0b'); star(20, 9, 7, '#fde68a');
  }
  return c.toDataURL('image/png');
}

const RANKS = ['Recruit', 'Private First Class', 'Corporal', 'Sergeant'];
const NAMES = { hq: 'HQ', mechlab: 'Mech Lab', barracks: 'Barracks', reslab: 'Research Lab' };

export class ContextArea {
  // el: #ctxArea. hud: its build buttons are moved here. thumbs: unit pictures. openLab(h): the variant designer.
  // select(list): select these units.
  // builds: the Engineer's build buttons ([data-build], #btnRepair, #btnDemolish), restyled and shown here.
  // getMatch(): the match (research progress). onResearch(id) / onUnresearch(id): a research card tapped / held.
  // cardFor(k, type): whether unit k's card shows on producer type (v115: the side's faction decides); hasLab(prod): show the Lab button.
  constructor({ el, hud, thumbs, selected, openLab, select, builds = [], getMatch = () => null, onResearch = () => {}, onUnresearch = () => {}, cardFor = null, hasLab = null }) {
    Object.assign(this, { el, hud, thumbs, selected, openLab, select, getMatch, onResearch, onUnresearch, cardFor, hasLab });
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
    // The build items: kept in a hidden holder while not shown (so they always exist).
    this.hold = document.createElement('div'); this.hold.id = 'ctxBuildHold'; this.hold.style.display = 'none'; el.appendChild(this.hold);
    this.gap = document.createElement('div'); this.gap.className = 'gap';
    this.items = this._buildItems(builds);
    this.buildMode = null;               // null | 'eng' (Engineers) | 'dig' (Infantry with Entrenching Tools only)
    this.rcards = Object.fromEntries(RESEARCH_KEYS.map(id => [id, this._researchCard(id)]));
    this._render();
  }

  // A tap on your Mech Lab / Barracks / HQ: its build buttons.
  showProducer(h) { this.prod = h; this.select([]); this.prod = h; this._render(); }
  // A tap on nothing with nothing selected, or a new selection: back to the units (or empty).
  clearProducer() { if (this.prod) { this.prod = null; this._render(); } }
  onSelect() { if (this.selected.size) this.prod = null; this._render(); }
  // Which build items the selection can use (main.js, every frame): null, 'eng' or 'dig'.
  setBuild(mode) { if (mode !== this.buildMode) { this.buildMode = mode; this._render(); } }

  // (v119) The Mech Lab build item as the player's faction has it: the Insectoids' Science Academy, its own picture.
  _labItem() {
    const f = this.getMatch()?.factions?.[0], e = this.hold?.querySelector('[data-build="mechlab"]') || this.el.querySelector('[data-build="mechlab"]');
    if (!e || e.dataset.faction === (f || '')) return;
    e.dataset.faction = f || '';
    const nm = e.querySelector('.nm'), pic = e.querySelector('img.pic');
    if (nm) nm.textContent = buildName('mechlab', f);
    if (pic) { pic.dataset.k = f === 'insectoid' ? 'b:iacademy' : 'b:mechlab'; pic.removeAttribute('src'); }
  }

  // The old Engineer panel's buttons, made into build item panels: picture, name, cost, build time.
  _buildItems(els) {
    const by = k => els.find(e => e.dataset.build === k || e.id === k);
    const items = [by('btnRepair'), by('btnDemolish'), ...BUILD_ORDER.map(by)].filter(Boolean);      // (Repair and Demolish first: v89)
    for (const e of items) {
      const k = e.dataset.build;
      e.classList.add('bitem');
      if (k) e.innerHTML = `<img class="pic" alt="" data-k="b:${k}"><div class="nm">${BUILD[k].name}</div><div class="cost c">⚡${BUILD[k].cost}</div><div class="tm">⏱ ${BUILD[k].work} s</div>`;
      else {
        const rep = e.id === 'btnRepair';
        e.innerHTML = `<img class="pic" alt="" src="${icon(rep ? 'repair' : 'demolish')}"><div class="nm">${rep ? 'Repair' : 'Demolish'}</div><div class="tm">${rep ? 'Mechs, turrets, HQ, bridges' : 'Your turrets, walls, bunkers: half back'}</div>`;
      }
      this.hold.appendChild(e);
    }
    return items;
  }

  // A research card (shown on a Research Lab's panel). Tap: research it. Press and hold: take it off the queue.
  _researchCard(id) {
    const R = RESEARCH[id], c = document.createElement('div');
    c.className = 'card btn rcard';
    c.dataset.research = id;
    c.title = R.name;
    c.innerHTML = `<img class="pic" alt="" data-k="${R.unit}"><div class="nm">${R.short}</div><div class="cost">⚡${R.cost} <span class="tm">⏱ ${R.time} s</span></div><div class="what">${R.what}</div><div class="q"></div><div class="pb"></div>`;
    let hold = null, downT = 0;
    c.addEventListener('pointerdown', e => { e.stopPropagation(); downT = e.timeStamp; hold = setTimeout(() => { hold = 'done'; this.onUnresearch(id); }, HOLD_MS); });
    c.addEventListener('pointerup', e => {
      if (hold === null) return;
      if (hold !== 'done') { clearTimeout(hold); if (e.timeStamp - downT >= HOLD_MS) this.onUnresearch(id); else this.onResearch(id); }
      hold = null;
    });
    c.addEventListener('pointercancel', () => { clearTimeout(hold); hold = null; });
    c.addEventListener('contextmenu', e => e.preventDefault());
    c.style.display = 'none';
    this.cardsEl.appendChild(c);
    return c;
  }
  // The research cards' state: done, queued (and how far along), too dear.
  _research() {
    const m = this.getMatch(), q = m ? m.queued(0, true) : [];
    for (const [id, c] of Object.entries(this.rcards)) {
      const done = researched(0, id), n = q.includes(id), pr = m && n ? m.progress(0, id) : -1;
      c.classList.toggle('done', done);
      c.classList.toggle('poor', !done && !n && !!m && m.teams[0].credits < RESEARCH[id].cost);
      c.querySelector('.q').textContent = done ? '✓' : n ? (pr > 0 ? `${Math.round(pr * 100)}%` : '…') : '';
      c.querySelector('.pb').style.width = pr > 0 ? `${pr * 100}%` : '0';
    }
  }

  _render() {
    this._labItem();
    const prod = this.prod && this.prod.alive ? this.prod : null;
    this.el.classList.toggle('mode-prod', !!prod);
    this.el.classList.toggle('mode-units', !prod && this.selected.size > 0);
    if (prod) {
      this.prodEl.querySelector('.ttl').textContent = (prod.t?.academy && prod.t.name) || NAMES[prod.type] || prod.t?.name || '';   // (v119: the Insectoids' Science Academy)
      this.prodEl.querySelector('#btnLab').style.display = (prod.type === 'mechlab' || prod.type === 'barracks' || prod.hidden) && (this.hasLab?.(prod) ?? true) ? '' : 'none';
      this._cards(prod.type);
    }
    // Unit panels: one per selected unit, in a steady order (by type, then as selected).
    const list = prod ? [] : [...this.selected].filter(u => u.alive);
    for (const [u, p] of this.panels) if (!list.includes(u)) { p.remove(); this.panels.delete(u); }
    list.sort((a, b) => (a.t.cls ?? 0) - (b.t.cls ?? 0) || String(a.vkey || a.type).localeCompare(String(b.vkey || b.type)) || a.id - b.id);
    list.forEach(u => { const p = this.panels.get(u) || this._panel(u); this.unitsEl.appendChild(p); });
    // The Engineers' build items, starting a new column.
    const mode = list.length ? this.buildMode : null;
    if (mode && list.length % 2) this.unitsEl.appendChild(this.gap); else this.gap.remove();
    for (const e of this.items) {
      const k = e.dataset.build, on = mode === 'eng' || mode === 'dig' && DIG.includes(k);
      if (on) this.unitsEl.appendChild(e); else if (e.parentElement !== this.hold) this.hold.appendChild(e);
    }
    this._text();
    this._pics();
  }

  _panel(u) {
    const p = document.createElement('div');
    p.className = 'upanel';
    const k = u.vkey || u.type;
    p.innerHTML = `<div class="portrait"${u.portrait != null ? ` style="${portraitStyle(u.portrait)}"` : ''}></div><div class="pic"><img alt="" data-k="${k}"></div><div class="txt"><div class="ty"></div><div class="nm"></div><div class="rk"></div><div class="st"><span class="chev"></span><div class="hp"><i></i></div><span class="ics"></span></div></div>`;
    // Tap a panel: just that unit (a drag scrolls the row instead).
    let x0 = 0, y0 = 0;
    p.addEventListener('pointerdown', e => { x0 = e.clientX; y0 = e.clientY; });
    p.addEventListener('pointerup', e => { if (Math.hypot(e.clientX - x0, e.clientY - y0) < 10 && u.alive) this.select([u]); });
    this.panels.set(u, p);
    return p;
  }

  // Type, name, rank and kills (rank and kills change as the unit fights).
  _text() {
    for (const [u, p] of this.panels) {
      const ty = u.t.name, rk = `${RANKS[u.rank || 0]} (${u.kills || 0} kill${u.kills === 1 ? '' : 's'})`;
      const a = p.querySelector('.ty'), b = p.querySelector('.rk');
      if (a.textContent !== ty) a.textContent = ty;
      if (b.textContent !== rk) b.textContent = rk;
      p.querySelector('.nm').textContent = u.name || '';
      this._status(u, p);
    }
  }

  // The status bar, as drawn over the unit on screen (mech.js): rank chevrons left of the health bar (green over 60%,
  // yellow over 30%, red below), D / C / H above it on screen (here after it: green good, yellow moderate), then the
  // squad's special weapons or a mech variant's marks (calibres) and equipment, and a green boxed A in Ambush.
  _status(u, p) {
    const frac = Math.max(0, Math.min(1, u.hp / u.maxHp));
    const bar = p.querySelector('.hp i');
    const w = (frac * 100).toFixed(1) + '%', col = frac > 0.6 ? '#3dff5a' : frac > 0.3 ? '#ffe62e' : '#ff2e2e';
    if (bar.style.width !== w) bar.style.width = w;
    if (bar.dataset.c !== col) { bar.dataset.c = col; bar.style.background = col; }
    const rank = Math.min(3, u.rank || 0);
    const chev = p.querySelector('.chev');
    if (chev.dataset.n !== String(rank)) {
      chev.dataset.n = rank;
      chev.innerHTML = rank ? `<svg viewBox="0 0 64 64">${[...Array(rank)].map((_, c) => { const y = 32 - (rank - 1) * 6.5 + c * 13; return `<path d="M14 ${y + 8}L32 ${y - 6}L50 ${y + 8}"/>`; }).join('')}</svg>` : '';
    }
    const ic = [];
    if (u.defend) ic.push(['D', 'g']);
    if (u.coverLevel) ic.push(['C', u.coverLevel >= 2 ? 'g' : 'y']);
    if (u.highLevel) ic.push(['H', u.highLevel >= 2 ? 'g' : 'y']);
    for (const c of weaponMarks(u.weapons || [], W => u.t.infantry || u.variant || W.equip)) ic.push([c, 'w']);   // (v97: "HH" for two)
    if (u.ambush) ic.push(['A', 'a']);
    const key = ic.map(([L, c]) => L + c).join(',');
    const box = p.querySelector('.ics');
    if (box.dataset.k !== key) { box.dataset.k = key; box.innerHTML = ic.map(([L, c]) => `<b class="${c}">${L}</b>`).join(''); }
  }

  // The building's own build buttons only (a variant's too), each with its unit's picture.
  _cards(type) {
    const m = this.getMatch();
    for (const [id, c] of Object.entries(this.rcards)) c.style.display = type === 'reslab' && (!m || m.allows(0, RESEARCH[id].unit)) ? '' : 'none';   // (the side's own units' research, v120)
    if (type === 'reslab') this._research();
    for (const k of this.hud.keys) {
      const c = this.hud.cards[k];
      if (c.parentElement !== this.cardsEl) this.cardsEl.appendChild(c);
      c.style.display = (this.cardFor ? this.cardFor(k, type) : PRODUCER[k] === type) ? '' : 'none';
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
      const q = this.prod.queue || [], R = RESEARCH[q[0]];
      this.prodEl.querySelector('.qinfo').textContent = q.length ? `${R ? 'Researching' : 'Building'} ${R ? R.short : UNIT_TYPES[q[0]]?.short || ''}${q.length > 1 ? ` · ${q.length - 1} waiting` : ''}`
        : this.prod.type === 'reslab' ? 'Tap an upgrade to research it' : '';
    }
    this._text();
    this._pics();
  }
}
