// Campaign Mode's screens (v127; the rules are in game/campaign.js).
//  - CampaignScreen: on the title screen (Campaign). With no campaign: New Campaign (factions, Start Campaign; the
//    Enemy Difficulty starts on Normal and gets harder every 2 regions taken, v128). With one: the planet (regions joined by routes, yours blue, the enemy's red, the ones you can
//    attack ringed in yellow); tap a region, then Attack; the Veterans roster; Abandon Campaign; Back.
//  - showDebrief: on the end screen of a campaign battle: the whole roster to pick (v132), the survivors and the veterans who sat it out, a tick box each
//    (keep up to CAMPAIGN.keep veterans), then Save and Return to the Planet; lost, the veterans lost, then Return;
//    a retreat (v129), the units that got away on the dropship to keep, and the veterans killed or left behind.
import { UNIT_TYPES, CAMPAIGN, FACTIONS, TILESETS, DIFFICULTY } from '../config.js';
import { factionButtons, storeFactions } from './faction.js';
import { newCampaign, attackable, saveCampaign, clearCampaign, rankOf, RANK_TITLES, vetCost, campaignDifficulty, untilHarder } from '../game/campaign.js';
import { portraitStyle } from '../units/names.js';
import { clearStashPrefix } from '../game/savegame.js';
import { WORLD_PREFIX } from '../game/campaign.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SIZE_NAMES = { small: 'Small', medium: 'Medium', large: 'Large', long: 'Long' };
const chev = kills => '▲'.repeat(rankOf(kills));

// One veteran's row: portrait, name, unit, rank and kills (and price, or a tick box).
function vetRow(v, extra = '') {
  const B = UNIT_TYPES[v.base];
  return `<div class="vrow">${v.portrait != null ? `<div class="vpt" style="${portraitStyle(v.portrait)}"></div>` : '<div class="vpt"></div>'}
    <div class="vtx"><b>${esc(v.name)}</b><span>${esc(B?.name || v.base)}</span><span class="vrk"><i>${chev(v.kills)}</i> ${RANK_TITLES[rankOf(v.kills)]} · ${v.kills || 0} kill${v.kills === 1 ? '' : 's'}</span></div>${extra}</div>`;
}

export class CampaignScreen {
  // el: the box to fill. getCampaign(): the campaign kept on the device (or null). onAttack(campaign, region),
  // onBack().
  constructor({ el, getCampaign, onAttack, onBack }) {
    Object.assign(this, { el, getCampaign, onAttack, onBack });
    this.pick = null;
  }
  show() { this.c = this.getCampaign(); this.c ? this._planet() : this._new(); }

  _new() {
    const el = this.el;
    el.classList.remove('planetView');
    const f = ['human', 'human'];
    el.innerHTML = `<p class="setTitle">New Campaign</p>
      <p class="cNote">Fight across a planet, region by region. Units that come through a battle can be kept as veterans and bought again in later battles, at their rank. A veteran killed is gone for good.</p>
      <div id="cMine"></div><div id="cEnemy"></div>
      <p class="cNote" id="cDiffNote">The enemy starts on Normal difficulty and gets harder every ${CAMPAIGN.harderEvery} regions you take: Advanced, then Expert.</p>
      <div class="setGo"><div class="btn go" id="btnCampNew">Start Campaign</div><div class="btn" id="btnCampBack">Back</div></div>`;
    factionButtons(el.querySelector('#cMine'), 'Your Faction', 'cmine', f[0], k => { f[0] = k; });
    factionButtons(el.querySelector('#cEnemy'), 'Enemy Faction', 'cenemy', f[1], k => { f[1] = k; });
    el.querySelector('#btnCampNew').addEventListener('pointerup', () => {
      this.c = newCampaign(Math.floor(Math.random() * 1e9) + 1, f);
      saveCampaign(this.c);
      this.pick = null;
      this._planet();
    });
    el.querySelector('#btnCampBack').addEventListener('pointerup', () => this.onBack?.());
  }

  _planet() {
    const c = this.c, el = this.el, can = new Set(attackable(c));
    if (this.pick != null && !can.has(this.pick)) this.pick = null;
    if (this.pick == null && can.size) this.pick = [...can][0];
    const owned = c.regions.filter(r => r.owner === 0).length;
    const sel = this.pick != null ? c.regions[this.pick] : null;
    const until = untilHarder(c);
    // (v134, David's sketch: a quarter of the planet fills the screen from the bottom left; its name and the details
    // at the top right, the lines following the planet's edge.)
    const W = Math.max(320, window.innerWidth), H = Math.max(240, window.innerHeight);
    const G = planetGeometry(W, H);
    el.classList.add('planetView');
    el.innerHTML = `<svg id="planet" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${planetSvg(c, G, W, H, can, this.pick)}</svg>
      <div class="pvText scroll"><div class="pvFloat" style="width:${W}px;height:${H}px;shape-outside:circle(${G.r.toFixed(1)}px at ${G.cx.toFixed(1)}px ${G.cy.toFixed(1)}px)"></div>
        <h1 class="pvName">${esc(c.planet)}</h1>
        <p class="pvLine">Campaign · ${esc(FACTIONS[c.factions[0]]?.name)} against ${esc(FACTIONS[c.factions[1]]?.name)}</p>
        <p class="pvLine">${owned} of ${c.regions.length} regions held · ${c.wins} won, ${c.losses} lost</p>
        <p class="pvLine" id="campDiff">Enemy difficulty: <b>${DIFFICULTY[campaignDifficulty(c)].name}</b>${c.won ? '' : until == null ? ' (the hardest)' : ` · harder after ${until} more region${until === 1 ? '' : 's'}`}</p>
        <p class="pvLine cInfo" id="campInfo">${c.won ? '<b>The planet is yours.</b> Every region has been taken.'
          : sel ? `<b>${esc(sel.name)}</b>: ${SIZE_NAMES[sel.size] || sel.size} map, ${esc(TILESETS[sel.tileset]?.name || '')}. Held by the enemy.`
          : 'Tap a region next to yours (ringed in yellow) to attack it.'}</p>
        <p class="pvBtns">${c.won ? '' : `<span class="btn go${sel ? '' : ' dis'}" id="btnCampAttack">Attack</span>`}<span class="btn" id="btnCampRoster">Veterans (${c.roster.length})</span></p>
        <p class="pvBtns"><span class="btn" id="btnCampAbandon">${c.won ? 'New Campaign' : 'Abandon Campaign'}</span><span class="btn" id="btnCampBack">Back</span></p>
      </div>
      <div id="campRoster" class="cRoster scroll pvRoster" style="display:none"></div>`;
    for (const g of el.querySelectorAll('[data-region]')) g.addEventListener('pointerup', () => {
      const id = +g.dataset.region;
      if (can.has(id)) { this.pick = id; this._planet(); }
      else el.querySelector('#campInfo').innerHTML = `<b>${esc(c.regions[id].name)}</b>: ${c.regions[id].owner === 0 ? 'yours.' : 'not next to a region you hold yet.'}`;
    });
    el.querySelector('#btnCampAttack')?.addEventListener('pointerup', () => { if (sel) this.onAttack?.(c, sel); });
    const roster = on => {
      const box = el.querySelector('#campRoster');
      this.rosterOn = on;
      box.style.display = on ? '' : 'none';
      box.innerHTML = c.roster.length ? c.roster.map(v => vetRow(v, `<div class="vcost">⚡${vetCost(v)}</div>`)).join('')
        : '<p class="cNote">No veterans yet. Win a battle to keep the units that came through it.</p>';
    };
    if (this.rosterOn) roster(true);
    el.querySelector('#btnCampRoster').addEventListener('pointerup', () => roster(!this.rosterOn));
    el.querySelector('#btnCampAbandon').addEventListener('pointerup', () => {
      if (!c.won && !confirm('Abandon this campaign? Its regions and veterans are lost.')) return;
      clearCampaign(); this.c = null; this._new();
      clearStashPrefix(WORLD_PREFIX).catch(() => {});      // (its battlefields, v129)
    });
    el.querySelector('#btnCampBack').addEventListener('pointerup', () => this.onBack?.());
    if (!this._sized) {                                      // (drawn again for the new size, on the next frame)
      this._sized = true;
      addEventListener('resize', () => requestAnimationFrame(() => {
        if (this.c && el.classList.contains('planetView') && el.style.display !== 'none') this._planet();
      }));
    }
  }

}

// The planet's circle on a W x H screen (v134): a quarter of it, its centre at the bottom left corner (just below and in
// from it), its edge meeting the left side about a fifth of the way down, or the bottom 90% across if that is nearer.
// Then the biggest circle inside both the planet and the screen, for the regions.
export function planetGeometry(W, H) {
  const cx = W * 0.04, cy = H * 1.04, r = Math.min(Math.hypot(cx, cy - H * 0.2), Math.hypot(W * 0.9 - cx, cy - H));
  const edge = Math.max(26, Math.min(W, H) * 0.06);          // (room for labels inside the planet's edge)
  const inside = (x, y) => Math.hypot(x - cx, y - cy) <= r - edge && x >= Math.max(56, W * 0.05) && x <= W - 20 && y >= 24 && y <= H - 34;
  // An ellipse s times wider than tall (s 1, 1.25 or 1.5), placed and sized to fit; the one that spreads the regions
  // most (d x sqrt(s)) wins.
  const fits = (x, y, d, s) => { for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; if (!inside(x + Math.cos(a) * d * s, y + Math.sin(a) * d)) return false; } return true; };
  let best = { x: W * 0.3, y: H * 0.6, d: 1, s: 1, score: 0 };
  for (const s of [1, 1.25, 1.5]) for (let i = 1; i < 40; i++) for (let j = 1; j < 40; j++) {
    const x = W * i / 40, y = H * j / 40;
    if (!inside(x, y)) continue;
    let lo = 0, hi = Math.min(W, H);
    for (let k = 0; k < 9; k++) { const m = (lo + hi) / 2; fits(x, y, m, s) ? lo = m : hi = m; }
    if (lo * Math.sqrt(s) > best.score) best = { x, y, d: lo, s, score: lo * Math.sqrt(s) };
  }
  return { cx, cy, r, gx: best.x, gy: best.y, gr: best.d, stretch: best.s };

}

// A seeded random number generator (the planet's look and stars stay the same for a campaign).
function seeded(n) { let s = (n >>> 0) || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }

// The planet screen's picture: stars, the planet (surface noise, light from the top right, the atmosphere at its edge),
// the routes and the regions placed in the circle planetGeometry found.
function planetSvg(c, G, W, H, can, pick) {
  const R = seeded(c.seed), u = Math.min(W, H);
  let stars = '';
  for (let i = 0; i < 160; i++) {
    const x = R() * W, y = R() * H;
    if (Math.hypot(x - G.cx, y - G.cy) < G.r + 6) continue;
    stars += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.4 + R() * 1.1).toFixed(2)}" fill="#fff" opacity="${(0.25 + R() * 0.6).toFixed(2)}"/>`;
  }
  // The regions: their spread fitted into the circle.
  const xs = c.regions.map(r => r.x), ys = c.regions.map(r => r.y);
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2;
  const far = Math.max(0.2, ...c.regions.map(r => Math.hypot(r.x - mx, r.y - my)));
  const k = G.gr / far, P = r => ({ x: G.gx + (r.x - mx) * k * G.stretch, y: G.gy + (r.y - my) * k });
  const nr = Math.max(7, Math.min(16, u * 0.022)), fs = Math.max(u < 450 ? 9 : 11, Math.min(16, u * 0.022));
  const lines = [];
  for (const r of c.regions) for (const j of r.links) if (j > r.id) {
    const a = P(r), b = P(c.regions[j]);
    lines.push(`<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" class="route"/>`);
  }
  const nodes = c.regions.map(r => {
    const p = P(r), cls = `reg ${r.owner === 0 ? 'mine' : 'foe'}${can.has(r.id) ? ' can' : ''}${pick === r.id ? ' pick' : ''}`;
    return `<g class="${cls}" data-region="${r.id}"><circle cx="${p.x}" cy="${p.y}" r="${nr * 2.1}" class="hit"/><circle cx="${p.x}" cy="${p.y}" r="${pick === r.id ? nr * 1.2 : nr}" class="dot"/>
      ${r.id === c.home ? `<text x="${p.x}" y="${p.y + nr * 0.38}" class="home" style="font-size:${nr * 1.1}px">★</text>` : ''}<text x="${p.x}" y="${p.y + nr + fs * 1.15}" class="lbl" style="font-size:${fs}px">${esc(r.name)}</text></g>`;
  }).join('');
  const { cx, cy, r } = G, f = (3.5 / r).toFixed(5), sx = (cx + r * 0.55).toFixed(1), sy = (cy - r * 0.85).toFixed(1);
  return `<defs>
      <radialGradient id="pgLit" gradientUnits="userSpaceOnUse" cx="${sx}" cy="${sy}" r="${(r * 1.5).toFixed(1)}">
        <stop offset="0" stop-color="#7d8f6c"/><stop offset=".45" stop-color="#4a5a3e"/><stop offset=".8" stop-color="#1d2619"/><stop offset="1" stop-color="#070a06"/></radialGradient>
      <radialGradient id="pgShade" gradientUnits="userSpaceOnUse" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${r.toFixed(1)}">
        <stop offset=".8" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>
      <filter id="pgNoise" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${f}" numOctaves="5" seed="${c.seed % 1000}"/>
        <feColorMatrix type="matrix" values="0 0 0 0 0.16  0 0 0 0 0.13  0 0 0 0 0.08  3.2 0 0 0 -1.45"/></filter>
      <filter id="pgGlow" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="${(u * 0.012).toFixed(1)}"/></filter>
      <clipPath id="pgClip"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>
    </defs>
    <rect width="${W}" height="${H}" fill="#000"/>${stars}
    <circle cx="${cx}" cy="${cy}" r="${r + u * 0.012}" fill="none" stroke="#7fc4ff" stroke-width="${(u * 0.02).toFixed(1)}" opacity=".45" filter="url(#pgGlow)"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#pgLit)"/>
    <g clip-path="url(#pgClip)" opacity=".55"><rect width="${W}" height="${H}" filter="url(#pgNoise)"/></g>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#pgShade)"/>
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#a9dcff" stroke-opacity=".55" stroke-width="1.5"/>
    ${lines.join('')}${nodes}`;
}

// Start a campaign battle on this page's next load: both factions and the difficulty become the device's, so the
// match is made with them. Returns the URL query.
export function battleQuery(c, r) {
  storeFactions(c.factions);
  try { localStorage.setItem('mechrts.difficulty', campaignDifficulty(c)); } catch { /* not remembered */ }   // (v128: from the regions taken)
  return `map=@random&size=${r.size}&seed=${r.seed}&ts=${r.tileset}&hq=0&start=1&campaign=${r.id}`;
}

// The end of a campaign battle, on the end screen (box). won; retreat (v129: pulled out on the dropship); region (its
// name); units: your units that came through ({ key, entry: roster entry, vet: was a veteran }); bench (v132): the
// veterans on the roster who sat the battle out (roster entries); lost: the veterans killed (or left behind).
// The player picks the whole roster (v132): every veteran still alive (fought or not) and, after a win or a retreat,
// the new units that came through; at most CAMPAIGN.keep. onDone(picked entries).
export function showDebrief(box, { won, retreat = false, region, units, bench = [], lost, onDone }) {
  const fresh = won || retreat;
  const came = [...units].filter(u => fresh || u.vet).sort((a, b) => (b.vet - a.vet) || (b.entry.kills - a.entry.kills));
  const sat = [...bench].sort((a, b) => (b.kills || 0) - (a.kills || 0)).map(v => ({ key: `b${v.id}`, entry: v, vet: true }));
  const all = [...came, ...sat], room = CAMPAIGN.keep;
  // (Ticked to start: every veteran, then the new units with the most kills, up to the room on the roster.)
  const ticked = new Set(all.filter(u => u.vet).slice(0, room).map(u => u.key));
  for (const u of came) if (!u.vet && ticked.size < room) ticked.add(u.key);
  const row = u => `<label class="ktick" data-key="${u.key}">${vetRow(u.entry, `${u.vet ? '<em class="vtag">Veteran</em>' : '<em class="vtag new">New</em>'}<input type="checkbox" ${ticked.has(u.key) ? 'checked' : ''}>`)}</label>`;
  const lostList = `<p class="cNote">${lost.length ? (retreat ? 'Veterans killed or left behind:' : 'Veterans lost:') : 'No veterans were lost.'}</p><div class="cRoster scroll" id="campLost">${lost.map(v => vetRow(v)).join('')}</div>`;
  const none = fresh ? (retreat ? 'None of your fighting units got away.' : 'None of your fighting units came through.') : 'None of your veterans came through.';
  box.innerHTML = `<h1 id="endTitle" style="color:${won ? '#7cb8ff' : retreat ? '#ffd25a' : '#ff6a58'}">${won ? 'VICTORY' : retreat ? 'RETREAT' : 'DEFEAT'}</h1>
    <p>${won ? `${esc(region.name)} is yours.` : retreat ? `You pulled out of ${esc(region.name)}. It is still the enemy's: you can attack it again.` : `${esc(region.name)} is still the enemy's. You can attack it again.`}</p>
    <p class="cNote">Choose your roster: ticked units are kept as veterans and can be bought in later battles at their rank; unticked veterans are dismissed (up to ${room}).${retreat ? ' Those that got away on the dropship are listed first.' : ''}</p>
    <p class="cNote" id="campRoom"></p>
    <div class="cRoster scroll" id="campKeep">
      <p class="cHead">${retreat ? 'Got away' : 'Came through this battle'}</p>${came.length ? came.map(row).join('') : `<p class="cNote">${none}</p>`}
      ${sat.length ? `<p class="cHead">Did not fight</p>${sat.map(row).join('')}` : ''}
    </div>
    ${retreat || !won ? lostList : ''}
    <div class="btn go" id="btnCampDone">Save and Return to the Planet</div>`;
  const room$ = () => { const r = box.querySelector('#campRoom'); if (r) r.textContent = `${ticked.size} of ${room} picked.`; };
  for (const l of box.querySelectorAll('.ktick')) {
    const cb = l.querySelector('input');
    cb.addEventListener('change', () => {
      if (cb.checked && ticked.size >= room) { cb.checked = false; return; }
      cb.checked ? ticked.add(l.dataset.key) : ticked.delete(l.dataset.key);
      room$();
    });
  }
  room$();
  box.querySelector('#btnCampDone').addEventListener('pointerup', () => onDone(all.filter(u => ticked.has(u.key)).map(u => u.entry)));
}
