// Dev tools: change the stats of every unit and weapon while playing (for testing and balancing), and try out
// weapon loadouts. Changes apply at once, to units already on the map too, and are remembered on this device
// until "Reset to defaults". "Copy" puts the changed values on the clipboard as text (to paste into a message).
// "Download spreadsheet" (v116) saves every table as it stands (changes included, the worked-out DPS and ranges, the
// loadouts) to a .csv file, which Numbers and Excel open.
import { UNIT_TYPES, UNIT_KEYS, INSECT_KEYS, GALEX_KEYS, PFL_KEYS, HQ_TYPE, TURRET_TYPE, BUILD, ECONOMY, RANK, WEAPONS } from '../config.js';
import { MOVE } from '../units/movers.js';
import { arm, checkLoadout, setLoadout, loadoutSize, loadoutStats, weaponDps, offered, fits } from '../units/weapons.js';

const JOBS = ['wall', 'trench', 'ztrench', 'foxhole', 'fpos', 'bunker'];     // (Engineer jobs; ztrench, bunker v141)
const KEY = 'mechrts.stats', LOADOUT_KEY = 'mechrts.loadouts';
const WCOLS = Object.keys(WEAPONS).filter(id => !WEAPONS[id].equip);                    // (the HQ's own gun too, so it can be tuned)
const LOADOUT_UNITS = [...UNIT_KEYS, ...GALEX_KEYS, ...PFL_KEYS].filter(k => !UNIT_TYPES[k].unarmed && !UNIT_TYPES[k].fixedLoadout);     // (the turret's and the Mobile Mortar's loadouts are fixed)
const TYPES = { ...Object.fromEntries([...UNIT_KEYS, ...GALEX_KEYS, ...PFL_KEYS, ...INSECT_KEYS].map(k => [k, UNIT_TYPES[k]])), turret: TURRET_TYPE, hq: HQ_TYPE };
const COLS = [...UNIT_KEYS, ...GALEX_KEYS, ...PFL_KEYS, 'turret', 'hq', ...INSECT_KEYS];     // (the Insectoids last, v109; their loadouts aren't edited here)

// Rows of the unit table: [label, key, hint]. 'speed' is units per second; 'cost' / 'build' of a turret are the
// Engineer's turret job (BUILD.turret.cost / work).
const ROWS = [
  ['Cost (⚡)', 'cost', 'credits to build one'],
  ['Battle Value', 'bv', 'counts against the side\'s Battle Value limit (bigger units more)'],
  ['Build time (s)', 'build', 'seconds to build (a turret: Engineer-seconds)'],
  ['Speed', 'speed', 'world units per second on open ground'],
  ['Strength (hp)', 'hp', 'hit points'],
  ['Weapon rating', 'weaponRating', 'how much weapon it can carry: the sizes of its weapons add up to no more than this (Infantry: the squad\'s soldiers)'],
  ['Sight', 'sight', 'how far it sees (with a clear line of sight)'],
  ['Detection (%)', 'detect', 'how easily enemies spot it: 100 = normally; 50 = only within half their sight range'],
  ['Accuracy', 'accuracy', 'chance to hit in the open, 0 to 1'],
  ['Turn speed', 'turn', 'radians per second'],
  ['Deploy time (s)', 'deploy', 'Artillery: seconds to deploy, or to pack up for travel'],
  ['Repair (hp/s)', 'repair', 'how fast a Engineer mends a damaged unit'],
];
const MOVING = new Set([...UNIT_KEYS, ...GALEX_KEYS, ...PFL_KEYS, ...INSECT_KEYS]);
const ARMED = k => !TYPES[k].unarmed;
// Rows of the weapons table.
const WROWS = [
  ['Size', 'size', 'how much of a unit\'s weapon rating it takes'],
  ['Damage', 'dmg', 'damage per hit (MLRS: per salvo of missiles)'],
  ['Fire every (s)', 'rof', 'seconds between shots'],
  ['Range', 'range', 'how far it shoots'],
  ['Min range', 'minRange', "can't fire at anything closer than this"],
  ['Splash radius', 'splash', 'damage to units round the impact'],
  ['Shot speed', 'projSpeed', 'projectile speed'],
  ['Arcing (1 = yes)', 'indirect', 'fires over cover at anything its side has spotted (1), or needs its own line (0)'],
  ['Missiles a salvo', 'salvo', 'MLRS: missiles fired one after another for each shot'],
];

// Every editable value as [id, label, get, set].
function fields() {
  const f = [];
  for (const [label, key] of ROWS) for (const k of COLS) {
    const t = TYPES[k];
    let get, set;
    if (key === 'speed') {
      if (!MOVING.has(k)) continue;
      get = () => MOVE.speeds[t.cls] * (t.speed || 1);
      set = v => { t.speed = v / MOVE.speeds[t.cls]; };
    } else if ((key === 'cost' || key === 'build') && k === 'turret') {
      const bk = key === 'cost' ? 'cost' : 'work';
      get = () => BUILD.turret[bk]; set = v => { BUILD.turret[bk] = v; };
    } else if ((key === 'cost' || key === 'build' || key === 'bv') && k === 'hq') continue;
    else if (!ARMED(k) && ['accuracy', 'weaponRating'].includes(key)) continue;
    else if (key === 'weaponRating' && k === 'hq') continue;
    else if (t[key] === undefined) continue;
    else { get = () => t[key]; set = v => { t[key] = v; }; }
    f.push({ id: `${k}.${key}`, k, key, label, get, set });
  }
  for (const [label, key] of WROWS) for (const k of WCOLS) {
    const w = WEAPONS[k];
    if (w[key] === undefined || (key === 'size' && w.internal)) continue;
    const get = key === 'indirect' ? () => (w.indirect ? 1 : 0) : () => w[key];
    const set = key === 'indirect' ? v => { w.indirect = !!v; } : v => { w[key] = v; };
    f.push({ id: `weapon.${k}.${key}`, k: 'weapon:' + k, key, label, get, set });
  }
  for (const j of JOBS) {
    f.push({ id: `build.${j}.cost`, k: j, key: 'cost', label: 'Cost (⚡)', get: () => BUILD[j].cost, set: v => { BUILD[j].cost = v; } });
    f.push({ id: `build.${j}.work`, k: j, key: 'work', label: 'Build time (s)', get: () => BUILD[j].work, set: v => { BUILD[j].work = v; } });
  }
  for (const [key, label] of [['startCredits', 'Starting credits'], ['baseIncome', 'Income per second'], ['pointIncome', '+ per capture point'], ['bvStart', 'Battle Value at the start'], ['bvPerPoint', '+ BV per capture point'], ['maxCredits', 'Most power that can be stored'], ['queueMax', 'Build queue length']]) {
    f.push({ id: `economy.${key}`, k: 'economy', key, label, get: () => ECONOMY[key], set: v => { ECONOMY[key] = v; } });
  }
  // Rank: kills needed for each rank, and what each rank adds.
  RANK_ROWS.forEach(([key, label, i]) => f.push({ id: i === undefined ? `rank.${key}` : `rank.${key}${i}`, k: 'rank', key, label,
    get: () => (i === undefined ? RANK[key] : RANK[key][i]), set: v => { if (i === undefined) RANK[key] = v; else RANK[key][i] = v; } }));
  return f;
}
const RANK_ROWS = [
  ['kills', 'Kills for rank 1 (one chevron)', 0], ['kills', 'Kills for rank 2', 1], ['kills', 'Kills for rank 3', 2],
  ['share', 'Share of the damage for a kill (0 to 1)'],
  ['dmg', 'Per rank: extra damage (0.1 = +10%, rounded up)'], ['range', 'Per rank: extra range (0.05 = +5%, rounded up)'],
  ['minRange', 'Per rank: less minimum range'], ['sight', 'Per rank: extra sight'], ['hp', 'Per rank: extra strength'],
  ['accuracy', 'Per rank: extra accuracy'], ['deploy', 'Per rank: faster deploy (s)'],
];

// Damage per second of a unit type's loadout (all its weapons; Infantry: every soldier), or of one weapon.
const fmt = v => (v >= 10 ? Math.round(v).toString() : v.toFixed(1));
export function dps(t) {
  if (!t || t.unarmed || !t.loadout?.length) return '–';
  return fmt(loadoutStats(t).dps);
}

export class StatsEditor {
  // units: Units (to update mechs already on the map)   onChange(): after a change (the HUD refreshes costs)
  constructor({ units, onChange = () => {} }) {
    this.units = units;
    this.onChange = onChange;
    this.fields = fields();
    this.defaults = Object.fromEntries(this.fields.map(f => [f.id, f.get()]));
    this.stock = Object.fromEntries(LOADOUT_UNITS.map(k => [k, [...TYPES[k].loadout]]));
    this.el = null;
    this.load();
  }

  // ---------- loadouts ----------
  // Give unit type k this loadout (if it fits its weapon rating and is the right class of weapon), and re-arm its
  // units already on the map (keeping their rank). Returns checkLoadout's answer.
  setLoadout(k, ids, save = true) {
    const t = TYPES[k], r = setLoadout(t, ids);
    if (!r.ok) return r;
    for (const u of [...this.units.list, ...this.units.structures]) if (u.alive && u.type === k) arm(u, t.loadout, this.units.rng);
    if (save) this.saveLoadouts();
    if (this.el) this._fillLoadouts();
    this.onChange();
    return r;
  }
  loadoutsChanged() {
    const out = {};
    for (const k of LOADOUT_UNITS) if (TYPES[k].loadout.join() !== this.stock[k].join()) out[k] = [...TYPES[k].loadout];
    return out;
  }
  saveLoadouts() { try { localStorage.setItem(LOADOUT_KEY, JSON.stringify(this.loadoutsChanged())); } catch { /* not remembered */ } }

  byId(id) { return this.fields.find(f => f.id === id); }

  // Set one value (by id, e.g. 'scout.cost'), and bring units on the map up to date.
  set(id, v, save = true) {
    const f = this.byId(id);
    if (!f || !Number.isFinite(v)) return false;
    // Strength: units already out there keep the same fraction of theirs (ranked units keep their extra strength).
    const hpChange = (f.key === 'hp' && TYPES[f.k]) || f.id === 'rank.hp';
    const fracs = hpChange ? [...this.units.list, ...this.units.structures].filter(u => u.alive).map(u => [u, u.hp / u.maxHp, u.t.hp]) : [];
    f.set(v);
    for (const [u, frac, before] of fracs) {
      if (u.t.hp === before) continue;
      u.maxHp = u.t.hp; u.hp = Math.max(1, frac * u.maxHp);
    }
    if (f.key === 'speed') for (const u of this.units.list) if (u.type === f.k && u.mover) u.mover.speedMult = TYPES[f.k].speed || 1;
    if (save) this.save();
    this.onChange();
    return true;
  }

  changed() {
    const out = {};
    for (const f of this.fields) { const v = f.get(); if (v !== this.defaults[f.id]) out[f.id] = v; }
    return out;
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.changed())); } catch { /* not remembered */ } }
  load() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { saved = null; }
    if (saved) for (const [id, v] of Object.entries(saved)) this.set(id, v, false);
    let lo = null;
    try { lo = JSON.parse(localStorage.getItem(LOADOUT_KEY) || 'null'); } catch { lo = null; }
    if (lo) for (const [k, ids] of Object.entries(lo)) if (TYPES[k] && Array.isArray(ids)) this.setLoadout(k, ids, false);
  }
  reset() {
    for (const f of this.fields) this.set(f.id, this.defaults[f.id], false);
    for (const k of LOADOUT_UNITS) this.setLoadout(k, this.stock[k], false);
    this.save(); this.saveLoadouts();
    if (this.el) this._fill();
  }

  // ---------- the dialog ----------
  open() {
    if (!this.el) this._build();
    this._fill();
    this.el.style.display = 'flex';
  }
  close() { if (this.el) this.el.style.display = 'none'; }

  _build() {
    const el = this.el = document.createElement('div');
    el.id = 'statsDialog';
    el.className = 'screen';
    const name = k => (TYPES[k] ? TYPES[k].short || TYPES[k].name : k[0].toUpperCase() + k.slice(1));
    const cell = (k, key) => {
      const f = this.fields.find(f => f.k === k && f.key === key);
      return f ? `<td><input type="number" inputmode="decimal" step="any" data-id="${f.id}"></td>` : '<td class="na">–</td>';
    };
    const unitRows = ROWS.map(([label, key, hint]) => `<tr><th title="${hint}">${label}</th>${COLS.map(k => cell(k, key)).join('')}</tr>` +
      // Damage per second and reach of its loadout, worked out (not edited here).
      (key === 'hp' ? `<tr class="dps"><th title="damage per second of all its weapons (Infantry: all 5 soldiers)">DPS</th>${COLS.map(k => (ARMED(k) ? `<td class="calc" data-dps="${k}"></td>` : '<td class="na">–</td>')).join('')}</tr>` +
        `<tr class="dps"><th title="the furthest any of its weapons reaches">Range</th>${COLS.map(k => (ARMED(k) ? `<td class="calc" data-reach="${k}"></td>` : '<td class="na">–</td>')).join('')}</tr>` : '')).join('');
    const wcell = (k, key) => {
      const f = this.byId(`weapon.${k}.${key}`);
      return f ? `<td><input type="number" inputmode="decimal" step="any" data-id="${f.id}"></td>` : '<td class="na">–</td>';
    };
    const weaponRows = WROWS.map(([label, key, hint]) => `<tr><th title="${hint}">${label}</th>${WCOLS.map(k => wcell(k, key)).join('')}</tr>` +
      (key === 'rof' ? `<tr class="dps"><th title="damage / fire every">DPS</th>${WCOLS.map(k => `<td class="calc" data-wdps="${k}"></td>`).join('')}</tr>` : '')).join('');
    const wname = k => `${WEAPONS[k].name}<span class="cls">${WEAPONS[k].melee ? 'melee' : WEAPONS[k].internal ? 'HQ only' : WEAPONS[k].class}</span>`;
    const jobRows = [['Cost (⚡)', 'cost'], ['Build time (s)', 'work']].map(([label, key]) =>
      `<tr><th>${label}</th>${JOBS.map(k => cell(k, key)).join('')}</tr>`).join('');
    const rankRows = this.fields.filter(f => f.k === 'rank').map(f => `<tr><th>${f.label}</th><td><input type="number" inputmode="decimal" step="any" data-id="${f.id}"></td></tr>`).join('');
    const ecoRows = this.fields.filter(f => f.k === 'economy').map(f => `<tr><th>${f.label}</th><td><input type="number" inputmode="decimal" step="any" data-id="${f.id}"></td></tr>`).join('');
    el.innerHTML = `<div class="box panel stats">
      <h2>Unit stats</h2>
      <p class="sub">Changes apply straight away, also to units already on the map, and are remembered on this device.</p>
      <div class="scroll"><table class="grid"><tr><th></th>${COLS.map(k => `<th>${name(k)}</th>`).join('')}</tr>${unitRows}</table>
      <h3>Weapons</h3><table class="grid weapons"><tr><th></th>${WCOLS.map(k => `<th>${wname(k)}</th>`).join('')}</tr>${weaponRows}</table>
      <h3>Loadouts</h3><p class="sub">The weapons each unit is built with. Their sizes add up to no more than its weapon rating (Infantry: the squad; a weapon of size n needs n soldiers); vehicle and infantry weapons don't mix. The turret's are fixed. Units already on the map are re-armed.</p>
      <table class="grid loadouts" id="statsLoadouts"></table>
      <h3>Engineer jobs</h3><table class="grid"><tr><th></th><th>Wall (10 units)</th><th>Trench (10 units)</th><th>Zig-zag Trench (10 units)</th><th>Foxhole</th><th>Fighting Position</th><th>Bunker</th></tr>${jobRows}</table>
      <h3>Rank</h3><table class="grid">${rankRows}</table>
      <h3>Economy</h3><table class="grid">${ecoRows}</table></div>
      <div class="actions"><div class="btn" id="statsReset">Reset to defaults</div><div class="btn" id="statsCopy">Copy</div><div class="btn" id="statsSheet">Download spreadsheet</div><div class="btn go" id="statsDone">Done</div></div>
    </div>`;
    document.body.appendChild(el);
    el.addEventListener('change', e => {
      const id = e.target.dataset?.id;
      if (!id) return;
      const v = parseFloat(e.target.value);
      if (!this.set(id, v)) e.target.value = this.byId(id).get();
      e.target.classList.toggle('mod', this.byId(id).get() !== this.defaults[id]);
      if (id.endsWith('.weaponRating') || id.endsWith('.size')) this._fillLoadouts();
      this._dps();
    });
    // Keep game gestures (and the canvas) from reacting to touches in the dialog.
    for (const t of ['pointerdown', 'pointerup', 'touchstart', 'wheel']) el.addEventListener(t, e => e.stopPropagation());
    // Loadouts: remove a weapon, add one, or back to the stock loadout.
    el.querySelector('#statsLoadouts').addEventListener('click', e => {
      const rm = e.target.closest('[data-rm]'), st = e.target.closest('[data-stock]');
      if (rm) { const [k, i] = rm.dataset.rm.split(':'); const ids = [...TYPES[k].loadout]; ids.splice(+i, 1); this.setLoadout(k, ids); }
      if (st) this.setLoadout(st.dataset.stock, this.stock[st.dataset.stock]);
      this._dps();
    });
    el.querySelector('#statsLoadouts').addEventListener('change', e => {
      const k = e.target.dataset?.add;
      if (!k || !e.target.value) return;
      const r = this.setLoadout(k, [...TYPES[k].loadout, e.target.value]);
      if (!r.ok) { e.target.value = ''; this._fillLoadouts(r.why, k); }
      this._dps();
    });
    el.querySelector('#statsDone').addEventListener('click', () => this.close());
    el.querySelector('#statsReset').addEventListener('click', () => this.reset());
    el.querySelector('#statsSheet').addEventListener('click', () => {
      const d = new Date(), p2 = n => String(n).padStart(2, '0');
      download(this.toCSV(), `mech-rts-stats-${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}.csv`, 'text/csv');
    });
    el.querySelector('#statsCopy').addEventListener('click', () => {
      const lo = this.loadoutsChanged();
      const txt = JSON.stringify(Object.keys(lo).length ? { ...this.changed(), loadouts: lo } : this.changed(), null, 1);
      navigator.clipboard?.writeText(txt).catch(() => {});
      el.querySelector('#statsCopy').textContent = 'Copied';
      setTimeout(() => { el.querySelector('#statsCopy').textContent = 'Copy'; }, 1500);
    });
  }

  // Worked-out rows: each unit's DPS and reach (from its loadout), each weapon's DPS.
  _dps() {
    for (const td of this.el.querySelectorAll('[data-dps]')) td.textContent = dps(TYPES[td.dataset.dps]);
    for (const td of this.el.querySelectorAll('[data-reach]')) { const t = TYPES[td.dataset.reach]; td.textContent = t.loadout?.length ? loadoutStats(t).range : '–'; }
    for (const td of this.el.querySelectorAll('[data-wdps]')) td.textContent = fmt(weaponDps(WEAPONS[td.dataset.wdps]));
  }

  // The loadouts table: per unit, its weapons (✕ to take one off), how much of its rating they use, a list of the
  // weapons that fit to add, and Stock.
  _fillLoadouts(msg = '', msgFor = null) {
    const tb = this.el.querySelector('#statsLoadouts'), name = k => TYPES[k].short || TYPES[k].name;
    tb.innerHTML = LOADOUT_UNITS.map(k => {
      const t = TYPES[k], ids = t.loadout, used = loadoutSize(ids), ok = checkLoadout(t, ids).ok;
      const chips = ids.map((id, i) => `<span class="chip">${WEAPONS[id].name}<b data-rm="${k}:${i}" title="Take it off">✕</b></span>`).join('') || '<span class="none">no weapons</span>';
      const fit = Object.keys(WEAPONS).filter(id => offered(WEAPONS[id], t) && fits(t, ids, WEAPONS[id]));
      const add = `<select data-add="${k}"><option value="">+ Add…</option>${fit.map(id => `<option value="${id}">${WEAPONS[id].name} (${WEAPONS[id].size})</option>`).join('')}</select>`;
      const stock = ids.join() === this.stock[k].join() ? '' : `<span class="btn small" data-stock="${k}">Stock</span>`;
      return `<tr><th>${name(k)}</th><td class="used${ok ? '' : ' over'}" title="weapon sizes used / weapon rating">${used} / ${t.weaponRating}${t.infantry ? ' soldiers' : ''}${t.mounts != null ? ` · ${ids.length} / ${t.mounts} mounts` : ''}</td><td class="chips">${chips}</td><td>${add}</td><td>${stock}${msgFor === k && msg ? `<span class="why">${msg}</span>` : ''}</td></tr>`;
    }).join('');
  }

  // Every table of the dialog as it stands, as CSV: each section's title, then its rows (an edited value is its input's
  // value, a worked-out one its text, a loadout its weapons joined with " + "; '–' where a value doesn't apply).
  toCSV() {
    if (!this.el) this._build();
    this._fill();
    const q = v => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const text = c => {
      const inp = c.querySelector('input[data-id]');
      if (inp) return inp.value;
      const chips = c.querySelectorAll('.chip');
      if (chips.length) return [...chips].map(ch => ch.firstChild.textContent).join(' + ');
      if (c.querySelector('select')) return '';
      const x = c.cloneNode(true);
      for (const s of x.querySelectorAll('.cls')) s.textContent = ` (${s.textContent})`;      // (a weapon's class)
      for (const s of x.querySelectorAll('.btn, .why')) s.remove();
      return x.textContent;
    };
    const lines = [];
    for (const node of this.el.querySelector('.scroll').children) {
      if (node.tagName === 'H3') { lines.push('', q(node.textContent)); continue; }
      if (node.tagName !== 'TABLE') continue;
      if (!lines.length) lines.push('Units');
      for (const tr of node.querySelectorAll('tr')) {
        const cells = [...tr.children].map(text);
        if (node.id === 'statsLoadouts') cells.splice(3, 2);        // (the Add list and Stock button)
        lines.push(cells.map(q).join(','));
      }
    }
    return '\ufeff' + lines.join('\r\n') + '\r\n';           // (a BOM so Excel reads the ⚡ and – right)
  }

  _fill() {
    this._fillLoadouts();
    this._dps();
    for (const inp of this.el.querySelectorAll('input[data-id]')) {
      const id = inp.dataset.id, v = this.byId(id).get();
      inp.value = Math.round(v * 1000) / 1000;
      inp.classList.toggle('mod', v !== this.defaults[id]);
    }
  }
}

// Save text as a file (on iPad Safari: the download prompt, then Files; Numbers opens a .csv).
function download(text, filename, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
