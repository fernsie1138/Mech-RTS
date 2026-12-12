// Enemy Tactics (v99; TACTICS in config.js, ai/enemy.js): five buttons, Aggressive / Cautious / Defensive / Rush /
// Mixed, shown when New Game asks for the HQ and in the Pause menu. Can be changed at any time in a match. The choice
// is remembered on the device (a new game starts with it) and kept in saved games (a loaded game brings its own back).
import { TACTICS, TACTICS_KEYS } from '../config.js';

const KEY = 'mechrts.tactics';

export function storedTactics() {
  try { const k = localStorage.getItem(KEY); return TACTICS[k] ? k : 'cautious'; } catch { return 'cautious'; }
}
function store(k) { try { localStorage.setItem(KEY, k); } catch { /* private mode: not remembered */ } }

export const TACTIC_NOTES = {
  aggressive: 'The enemy never retreats. It attacks in groups of at least 5, sometimes a massive push of 10 or more.',
  cautious: 'Like Aggressive, but its units pull back when their health is in the red, its Engineers mend them, and it keeps its veterans alive to rank up.',
  defensive: 'The enemy takes as many capture points as it can and fortifies them: turrets, a trench, foxholes with Infantry, and Artillery behind.',
  rush: 'The enemy sends every unit at you as soon as it is made, in ones and twos, and never retreats.',
  mixed: 'The enemy changes tactics every 10 to 15 minutes.',
};

// box: the element to fill. getMatch: () => the live match (or null). id: prefix for the buttons' ids.
export function initTactics(box, getMatch, id = 'tac') {
  const btns = {};
  box.classList.add('optBox');
  box.innerHTML = '<div class="diffLabel">Enemy Tactics</div><div class="diffRow"></div><div class="diffNote"></div>';
  const row = box.querySelector('.diffRow'), note = box.querySelector('.diffNote');
  const show = k => {
    for (const [key, b] of Object.entries(btns)) b.classList.toggle('on', key === k);
    note.textContent = TACTIC_NOTES[k];
  };
  const set = k => {
    if (!TACTICS[k]) k = 'cautious';
    store(k);
    const m = getMatch();
    if (m) m.tactics = k;
    show(k);
  };
  for (const k of TACTICS_KEYS) {
    const b = document.createElement('div');
    b.className = 'btn diffBtn';
    b.id = `${id}-${k}`;
    b.textContent = TACTICS[k].name;
    b.addEventListener('pointerup', () => set(k));
    row.appendChild(b);
    btns[k] = b;
  }
  // refresh: show the live match's setting (when the menu opens and after a game is loaded).
  const refresh = () => show(getMatch()?.tactics || storedTactics());
  refresh();
  return { set, refresh, get value() { return getMatch()?.tactics || storedTactics(); } };
}
