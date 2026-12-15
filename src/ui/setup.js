// The New Game screen (v115): everything about the game to start on one screen, instead of a map menu, then an HQ
// menu with the enemy's faction and tactics. Your faction, the enemy's faction, the map (a Random Map of a size,
// a map saved on this device, a built-in one, or a map file), which of the map's two HQs is yours, Enemy
// Difficulty and Enemy Tactics (not for an Insectoid enemy: they have their own strategies). Start plays it.
// The choices are remembered on the device (factions: ui/faction.js; difficulty, tactics: their own modules).
import { FACTIONS } from '../config.js';
import { factionButtons, storedFactions, storeFactions } from './faction.js';
import { initDifficulty } from './difficulty.js';
import { initTactics } from './tactics.js';

export const RANDOM_SIZES = [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large'], ['long', 'Long']];

// Compass name of p seen from o (north is -z).
export const compass = (p, o) => {
  const dx = p.x - o.x, dz = p.z - o.z;
  return Math.abs(dz) >= Math.abs(dx) * 0.6 ? (dz < 0 ? 'North' : 'South') + (Math.abs(dx) > Math.abs(dz) * 0.6 ? (dx < 0 ? '-West' : '-East') : '') : dx < 0 ? 'West' : 'East';
};

export class SetupScreen {
  // el: the box to fill. current: { map, hq } the game this page loaded (its map param, and which HQ is yours).
  // maps(): [{ id, name, saved }]. markersOf(mapKey): the map's { playerHQ, enemyHQ } (or null). onGo(choice),
  // onBack(), onFile(file) (a map file from the device: returns its map key once kept in the saved maps),
  // onDelete(map) (a saved map: true once deleted).
  constructor({ el, current, maps, markersOf, onGo, onBack, onFile, onDelete }) {
    Object.assign(this, { el, current, maps, markersOf, onGo, onBack, onFile, onDelete });
    const [mine, enemy] = storedFactions();
    this.choice = { factions: [mine, enemy], map: current.map, size: null, hq: current.hq || 0 };
    el.innerHTML = `
      <p class="setTitle">New Game</p>
      <div id="setMine"></div>
      <div id="setEnemy"></div>
      <div class="optBox" id="setMap"><div class="diffLabel">Map</div>
        <div class="setRandom"><span class="setLbl">Random Map</span>${RANDOM_SIZES.map(([k, n]) => `<div class="btn diffBtn" id="rnd-${k}" data-rsize="${k}">${n}</div>`).join('')}</div>
        <div class="setMaps scroll" id="setMaps"></div>
        <label class="btn diffBtn" id="btnMapFile" title="A map file you downloaded from the editor">Load Map File<input type="file" id="fileMapStart" accept=".json,application/json"></label>
      </div>
      <div class="optBox" id="setHQ"><div class="diffLabel">Your HQ</div><div class="diffRow" id="hqChoices"></div><div class="diffNote" id="setHQNote"></div></div>
      <div id="setDiff"></div>
      <div id="setTactics"></div>
      <div class="setGo"><div class="btn go" id="btnSetupGo">Start</div><div class="btn" id="btnSetupBack">Back</div></div>
      <p class="msg" id="setupMsg"></p>`;
    const $ = id => el.querySelector('#' + id);
    this.mine = factionButtons($('setMine'), 'Your Faction', 'mine', mine, k => { this.choice.factions[0] = k; });
    this.enemy = factionButtons($('setEnemy'), 'Enemy Faction', 'enemy', enemy, k => { this.choice.factions[1] = k; this._tactics(); });
    initDifficulty($('setDiff'), () => null, 'setdiff').refresh();
    $('setDiff').classList.add('optBox');
    this.tactics = initTactics($('setTactics'), () => null, 'settac');
    this._tactics();
    for (const b of el.querySelectorAll('[data-rsize]')) b.addEventListener('pointerup', () => this.pick('@random', b.dataset.rsize));
    $('btnSetupGo').addEventListener('pointerup', () => this.go());
    $('btnSetupBack').addEventListener('pointerup', () => this.onBack?.());
    $('fileMapStart').addEventListener('change', async e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      try { const key = await this.onFile(f); await this.fill(); this.pick(key); } catch (err) { this.msg(err.message); }
    });
  }
  msg(t) { this.el.querySelector('#setupMsg').textContent = t || ''; }
  _tactics() { this.el.querySelector('#setTactics').style.display = this.choice.factions[1] === 'insectoid' ? 'none' : ''; this.tactics.refresh(); }

  // Fill the map list (the saved maps, then the built-in ones) and show the choices.
  async fill() {
    const box = this.el.querySelector('#setMaps');
    const maps = await this.maps().catch(() => []);
    box.textContent = '';
    for (const m of maps) {
      const key = m.saved ? '@saved:' + m.id : m.id;
      const row = document.createElement('div'); row.className = 'row';
      const b = document.createElement('div');
      b.className = 'btn diffBtn';
      b.dataset.map = key;
      b.innerHTML = `${m.name.replace(/</g, '&lt;')}${m.saved ? '<span class="sub">saved</span>' : ''}`;
      b.addEventListener('pointerup', () => this.pick(key));
      row.appendChild(b);
      if (m.saved && this.onDelete) {
        const d = document.createElement('div'); d.className = 'btn diffBtn del'; d.textContent = '✕'; d.title = 'Delete this saved map';
        d.addEventListener('pointerup', async () => { if (await this.onDelete(m)) { await this.fill(); if (this.choice.map === key) this.pick(maps.find(o => o !== m)?.id || '@random', 'medium'); } });
        row.appendChild(d);
      }
      box.appendChild(row);
    }
    // (The map this page loaded, if it is in the list; else the first one.)
    const keys = maps.map(m => (m.saved ? '@saved:' + m.id : m.id));
    if (this.choice.map !== '@random' && !keys.includes(this.choice.map)) this.choice.map = keys[0] || '@random';
    if (this.choice.map === '@random') this.choice.size ||= 'medium';
    await this.pick(this.choice.map, this.choice.size);
    return maps;
  }

  // Choose a map (a Random Map: with its size); then its two HQs to choose from.
  async pick(map, size = null) {
    this.choice.map = map;
    this.choice.size = map === '@random' ? size || 'medium' : null;
    for (const b of this.el.querySelectorAll('#setMaps [data-map]')) b.classList.toggle('on', b.dataset.map === map);
    for (const b of this.el.querySelectorAll('[data-rsize]')) b.classList.toggle('on', map === '@random' && b.dataset.rsize === this.choice.size);
    const token = this._token = {};
    const mk = map === '@random' ? null : await this.markersOf(map).catch(() => null);
    if (token !== this._token) return;
    this._hqs(mk);
  }
  _hqs(mk) {
    const box = this.el.querySelector('#hqChoices'), note = this.el.querySelector('#setHQNote');
    box.textContent = '';
    const P = mk?.playerHQ, E = mk?.enemyHQ, mid = P && E ? { x: (P.x + E.x) / 2, z: (P.z + E.z) / 2 } : null;
    if (this.choice.map !== this.current.map) this.choice.hq = 0;
    [0, 1].forEach(k => {
      const b = document.createElement('div');
      b.className = 'btn diffBtn';
      b.dataset.hq = k;
      b.textContent = mid ? `${compass(k ? E : P, mid)} HQ` : k ? 'Other HQ' : 'Usual HQ';
      b.addEventListener('pointerup', () => { this.choice.hq = k; this._hqOn(); });
      box.appendChild(b);
    });
    note.textContent = this.choice.map === '@random' ? 'A new map nobody has seen: random land, tile set and layout. The HQs are at either end.' : 'The usual one is the map\'s own start; the enemy takes the other.';
    this._hqOn();
  }
  _hqOn() { for (const b of this.el.querySelectorAll('#hqChoices [data-hq]')) b.classList.toggle('on', +b.dataset.hq === this.choice.hq); }

  go() {
    storeFactions(this.choice.factions);
    this.onGo?.({ ...this.choice, factions: [...this.choice.factions] });
  }
  // (Names for messages.)
  static factionName(k) { return FACTIONS[k]?.name || k; }
}
