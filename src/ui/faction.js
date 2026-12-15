// Factions (v109; v115: both sides; FACTIONS in config.js): the player's and the enemy's, chosen on the New Game screen
// (ui/setup.js). Remembered on the device (localStorage 'mechrts.myFaction', 'mechrts.faction'; the next New Game
// starts with them) and kept in saved games (match.factions).
import { FACTIONS, FACTION_KEYS } from '../config.js';

const KEYS = ['mechrts.myFaction', 'mechrts.faction'];
const ok = k => (FACTIONS[k] ? k : 'human');

// [player's, enemy's]
export function storedFactions() {
  return KEYS.map(key => { try { return ok(localStorage.getItem(key)); } catch { return 'human'; } });
}
export function storeFactions(f) { KEYS.forEach((key, k) => { try { localStorage.setItem(key, ok(f[k])); } catch { /* private mode: not remembered */ } }); }
// (The enemy's alone, as before v115.)
export const storedFaction = () => storedFactions()[1];

// A row of faction buttons in box, with a note under it. ids: `${id}-${key}`. onPick(key).
export function factionButtons(box, label, id, value, onPick) {
  const btns = {};
  box.classList.add('optBox');
  box.innerHTML = `<div class="diffLabel">${label}</div><div class="diffRow"></div><div class="diffNote"></div>`;
  const row = box.querySelector('.diffRow'), note = box.querySelector('.diffNote');
  const show = k => {
    for (const [key, b] of Object.entries(btns)) b.classList.toggle('on', key === k);
    note.textContent = FACTIONS[k].note || '';
  };
  for (const k of FACTION_KEYS) {
    const b = document.createElement('div');
    b.className = 'btn diffBtn';
    b.id = `${id}-${k}`;
    b.textContent = FACTIONS[k].short;
    b.title = FACTIONS[k].name;
    b.addEventListener('pointerup', () => { show(k); onPick(k); });
    row.appendChild(b);
    btns[k] = b;
  }
  show(ok(value));
  return { show };
}
