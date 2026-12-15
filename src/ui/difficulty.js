// Enemy Difficulty (v95; DIFFICULTY in config.js): three buttons in the Pause menu, Normal / Advanced / Expert.
// Can be changed at any time in a match. The choice is remembered on the device (a new game starts with it) and
// kept in saved games (a loaded game brings its own back, and that becomes the device's choice too).
import { DIFFICULTY, DIFFICULTY_KEYS } from '../config.js';

const KEY = 'mechrts.difficulty';

export function storedDifficulty() {
  try { const k = localStorage.getItem(KEY); return DIFFICULTY[k] ? k : 'normal'; } catch { return 'normal'; }
}
function store(k) { try { localStorage.setItem(KEY, k); } catch { /* private mode: not remembered */ } }

// box: the element to fill. getMatch: () => the live match (or null in the sandbox).
export function initDifficulty(box, getMatch, id = 'diff') {
  const btns = {};
  box.innerHTML = '<div class="diffLabel">Enemy Difficulty</div><div class="diffRow"></div><div class="diffNote"></div>';
  const row = box.querySelector('.diffRow'), note = box.querySelector('.diffNote');
  const NOTES = {
    normal: 'The enemy gets the same power and Battle Value as you.',
    advanced: 'The enemy gets +1 power a second and +1 Battle Value for its HQ and for each capture point it holds. Its units aim better: accuracy 0.6, +0.1 a rank.',
    expert: 'The enemy gets +2 power a second and +2 Battle Value for its HQ and for each capture point it holds. Its units aim better: accuracy 0.7, +0.1 a rank.',
  };
  const show = k => {
    for (const [key, b] of Object.entries(btns)) b.classList.toggle('on', key === k);
    note.textContent = NOTES[k];
  };
  const set = k => {
    if (!DIFFICULTY[k]) k = 'normal';
    store(k);
    const m = getMatch();
    if (m) m.difficulty = k;
    show(k);
  };
  for (const k of DIFFICULTY_KEYS) {
    const b = document.createElement('div');
    b.className = 'btn diffBtn';
    b.id = `${id}-${k}`;
    b.textContent = DIFFICULTY[k].name;
    b.addEventListener('pointerup', () => set(k));
    row.appendChild(b);
    btns[k] = b;
  }
  // refresh: show the live match's setting (called when the Pause menu opens and after a game is loaded).
  const refresh = () => show(getMatch()?.difficulty || storedDifficulty());
  refresh();
  return { set, refresh, get value() { return getMatch()?.difficulty || storedDifficulty(); } };
}
