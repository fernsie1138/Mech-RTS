// Match HUD (CLAUDE.md §9): credits and income, capture points held, build buttons with queue counts and
// progress, banners for events, and the start and end screens. The DOM lives in index.html.
import { UNIT_TYPES, UNIT_KEYS, INSECT_KEYS, GALEX_KEYS, PFL_KEYS, ECONOMY } from '../config.js';
import { rankOf } from '../game/campaign.js';

const HOLD_MS = 500;                // press and hold a build button this long to cancel one
const $ = id => document.getElementById(id);
const fmtTime = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export class Hud {
  // getMatch(): the current Match.   onBuild(type) / onUnbuild(type): queue or un-queue a mech.
  constructor({ getMatch, onBuild, onUnbuild, onStart, onMenu }) {
    Object.assign(this, { getMatch, onBuild, onUnbuild });
    this.el = { res: $('res'), credits: $('credits'), income: $('income'), points: $('points'), army: $('army'), clock: $('clock'),
      build: $('build'), banner: $('banner'), start: $('startScreen'), end: $('endScreen'), endTitle: $('endTitle'), endText: $('endText') };
    this.cards = {};
    this.keys = [];                    // the build buttons' unit types, in order (variants after their unit)
    // (Every faction's units, v116: an Insectoid player builds theirs at the Mech Lab; the console shows only the side's own.)
    for (const k of [...UNIT_KEYS, ...GALEX_KEYS, ...PFL_KEYS, ...INSECT_KEYS]) this.addCard(k);
    // New Game: the game may first ask which map (onNewGame); startNow() starts the match on the map loaded.
    this.onStart = onStart;
    $('btnStart').addEventListener('pointerup', () => { if (this.onNewGame) this.onNewGame(); else this.startNow(); });
    // (v103: the end screen's one button goes back to the title screen; there is no Play Again.)
    $('btnEndMenu').addEventListener('pointerup', () => onMenu());
    this.bannerT = 0;
    this.t = 1;
  }

  // A build button for unit type k (a variant: right after the last button of its unit).
  addCard(k) {
    if (this.cards[k]) return;
    {
      const t = UNIT_TYPES[k], c = document.createElement('div');
      c.className = 'card btn' + (t.variant ? ' variant' : '') + (t.vet != null ? ' vet' : '');
      c.dataset.type = k;
      // (A campaign veteran, v127: its rank's chevrons on its picture.)
      const rk = t.vet != null ? `<div class="rk">${'▲'.repeat(rankOf(t.veteran.kills)) || '·'}</div>` : '';
      c.innerHTML = `<div class="nm">${t.short || t.name}</div><div class="cost">⚡${t.cost}</div><div class="tm">⏱ ${t.build} s</div><div class="bv">BV ${t.bv}</div><div class="q"></div><div class="pb"></div>${rk}`;
      const base = k.split(':')[0], after = [...this.keys].reverse().find(q => q.split(':')[0] === base);
      if (after) { this.cards[after].after(c); this.keys.splice(this.keys.indexOf(after) + 1, 0, k); }
      else { this.el.build.appendChild(c); this.keys.push(k); }
      this.cards[k] = c;
      // Tap: build one. Press and hold: take one off the queue (refund).
      // The timer gives feedback while the finger is still down; the release time decides if the timer was late.
      let hold = null, downT = 0;
      c.addEventListener('pointerdown', e => { e.stopPropagation(); downT = e.timeStamp; hold = setTimeout(() => { hold = 'done'; this.onUnbuild(k); }, HOLD_MS); });
      c.addEventListener('pointerup', e => {
        if (hold === null) return;
        if (hold !== 'done') { clearTimeout(hold); if (e.timeStamp - downT >= HOLD_MS) this.onUnbuild(k); else this.onBuild(k); }
        hold = null;
      });
      c.addEventListener('pointercancel', () => { clearTimeout(hold); hold = null; });
      c.addEventListener('contextmenu', e => e.preventDefault());
    }
  }
  // Take away the variant buttons (a loaded game brings its own).
  clearVariantCards() {
    for (const k of this.keys.filter(k => k.includes(':'))) { this.cards[k].remove(); delete this.cards[k]; }
    this.keys = this.keys.filter(k => !k.includes(':'));
  }

  // Prices on the build buttons (after the stats are changed in Dev).
  refreshCosts() {
    for (const k of this.keys) { this.cards[k].querySelector('.cost').textContent = `⚡${UNIT_TYPES[k].cost}`; this.cards[k].querySelector('.bv').textContent = `BV ${UNIT_TYPES[k].bv}`; this.cards[k].querySelector('.tm').textContent = `⏱ ${UNIT_TYPES[k].build} s`; }
  }

  show(on) {
    for (const e of [this.el.res, this.el.build]) e.style.display = on ? '' : 'none';
  }
  // (body.title hides the match HUD behind the title screen.)
  showStart() { this.el.start.style.display = 'flex'; document.body.classList.add('title'); }
  startNow() { this.el.start.style.display = 'none'; document.body.classList.remove('title'); this.onStart(); }

  banner(text, color = '#fff', secs = 3) {
    const b = this.el.banner;
    b.textContent = text; b.style.color = color; b.style.opacity = 1;
    this.bannerT = secs;
  }

  // Why a build was refused, as a banner.
  refused(reason) {
    const m = this.getMatch();
    const msg = { poor: 'Not enough power', full: 'Build queue full', over: 'The match is over',
      nolab: 'Needs a Mech Lab: a Engineer can put one up near your HQ', nobarracks: 'Needs Barracks: a Engineer can put them up near your HQ',
      nohq: 'No HQ', faction: 'Your faction can\'t make that', research: 'Research it first at a Research Lab', noreslab: 'Needs a Research Lab', fielded: 'That veteran is already in this battle', done: 'Already researched', queued: 'Already being researched',
      bv: m ? `Battle Value limit (${m.bvUsed(0)}/${m.bvCap(0)}): take capture points to raise it` : 'Battle Value limit' }[reason];
    if (msg) this.banner(msg, '#ffd25a', reason === 'bv' || reason === 'nolab' || reason === 'nobarracks' ? 2.5 : 1.8);
  }

  end(won, m) {
    const T = m.teams[0], E = m.teams[1];
    this.el.endTitle.textContent = won ? 'VICTORY' : 'DEFEAT';
    this.el.endTitle.style.color = won ? '#7cb8ff' : '#ff6a58';
    this.el.endText.innerHTML = `${won ? 'Enemy HQ destroyed' : 'Your HQ was destroyed'} after ${fmtTime(m.over.time)}.<br>` +
      `Mechs built ${T.built}, lost ${T.lost}. Enemy mechs destroyed: ${E.lost}.`;
    this.el.end.style.display = 'flex';
  }

  // Per frame. Text is refreshed a few times a second; the progress bar every frame.
  update(dt) {
    const m = this.getMatch();
    if (this.bannerT > 0 && (this.bannerT -= dt) <= 0) this.el.banner.style.opacity = 0;
    if (!m) return;
    const T = m.teams[0];
    for (const k of this.keys) {
      const c = this.cards[k];
      const pr = m.progress(0, k);
      c.querySelector('.pb').style.width = pr >= 0 ? `${pr * 100}%` : '0';
    }
    if ((this.t += dt) < 0.25) return;
    this.t = 0;
    // At the limit (ECONOMY.maxCredits) no more power is stored: shown as "max".
    const full = T.credits >= ECONOMY.maxCredits - 0.5;
    this.el.credits.textContent = `⚡ ${Math.floor(T.credits)}${full ? ' max' : ''}`;
    this.el.credits.classList.toggle('full', full);
    this.el.income.textContent = `+${m.income(0)}/s`;
    this.el.points.textContent = `⚑ ${m.held(0)}/${m.points.length}`;
    const used = m.bvUsed(0), cap = m.bvCap(0);
    this.el.army.textContent = `BV ${used}/${cap}`;
    this.el.army.classList.toggle('full', used >= cap);
    this.el.clock.textContent = fmtTime(m.time);
    const queued = T.queue;
    for (const k of this.keys) {
      const c = this.cards[k], n = queued.filter(q => q === k).length;
      // Greyed out until there is a building that makes it (a Mech Lab, Barracks).
      c.classList.toggle('nobuilding', !m.canMake(0, k));
      c.querySelector('.q').textContent = n ? `×${n}` : '';
      c.classList.toggle('poor', T.credits < UNIT_TYPES[k].cost);
      c.classList.toggle('nobv', used + (UNIT_TYPES[k].bv || 0) > cap);
    }
  }
}
