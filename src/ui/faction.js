// The enemy's faction (v109; FACTIONS in config.js): Human or Insectoids, two buttons under the HQ choice at New Game
// (#hqFaction). Chosen before the match only. Remembered on the device (localStorage 'mechrts.faction'; the next New
// Game starts with it) and kept in saved games (match.factions).
import { FACTIONS, FACTION_KEYS } from '../config.js';

const KEY = 'mechrts.faction';

export function storedFaction() {
  try { const k = localStorage.getItem(KEY); return FACTIONS[k] ? k : 'human'; } catch { return 'human'; }
}
export function storeFaction(k) { try { localStorage.setItem(KEY, FACTIONS[k] ? k : 'human'); } catch { /* private mode: not remembered */ } }

export const FACTION_NOTES = {
  human: 'Mechs, Infantry, Artillery and turrets, like yours.',
  insectoid: 'Drones, Bullers and Insectoid Assaults: quad and tripod walkers that never retreat and close in until they are right next to you. No Infantry, no Barracks, no turrets. They change strategy every 5 to 10 minutes: Rush (packs of Drones), Bombardment (Insectoid Assaults standing off) or Divert (an attack at the front while others sneak round to your base).',
};

export function initFaction(box, id = 'fac', onChange = null) {
  const btns = {};
  box.classList.add('optBox');
  box.innerHTML = '<div class="diffLabel">Enemy Faction</div><div class="diffRow"></div><div class="diffNote"></div>';
  const row = box.querySelector('.diffRow'), note = box.querySelector('.diffNote');
  const show = k => {
    for (const [key, b] of Object.entries(btns)) b.classList.toggle('on', key === k);
    note.textContent = FACTION_NOTES[k];
  };
  const set = k => { storeFaction(k); show(storedFaction()); onChange?.(storedFaction()); };
  for (const k of FACTION_KEYS) {
    const b = document.createElement('div');
    b.className = 'btn diffBtn';
    b.id = `${id}-${k}`;
    b.textContent = FACTIONS[k].name;
    b.addEventListener('pointerup', () => set(k));
    row.appendChild(b);
    btns[k] = b;
  }
  const refresh = () => show(storedFaction());
  refresh();
  return { set, refresh, get value() { return storedFaction(); } };
}
