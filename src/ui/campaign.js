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
    const P = r => ({ x: 150 + r.x * 120, y: 150 + r.y * 120 });
    const owned = c.regions.filter(r => r.owner === 0).length;
    const lines = [];
    for (const r of c.regions) for (const j of r.links) if (j > r.id) {
      const a = P(r), b = P(c.regions[j]);
      lines.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="route"/>`);
    }
    const nodes = c.regions.map(r => {
      const p = P(r), cls = `reg ${r.owner === 0 ? 'mine' : 'foe'}${can.has(r.id) ? ' can' : ''}${this.pick === r.id ? ' pick' : ''}`;
      return `<g class="${cls}" data-region="${r.id}"><circle cx="${p.x}" cy="${p.y}" r="22" class="hit"/><circle cx="${p.x}" cy="${p.y}" r="11" class="dot"/>
        ${r.id === c.home ? `<text x="${p.x}" y="${p.y + 4}" class="home">★</text>` : ''}<text x="${p.x}" y="${p.y + 27}" class="lbl">${esc(r.name)}</text></g>`;
    }).join('');
    const sel = this.pick != null ? c.regions[this.pick] : null;
    el.innerHTML = `<p class="setTitle">Campaign: ${esc(c.planet)}</p>
      <p class="cNote">${esc(FACTIONS[c.factions[0]]?.name)} against ${esc(FACTIONS[c.factions[1]]?.name)} · ${owned} of ${c.regions.length} regions held · ${c.wins} won, ${c.losses} lost</p>
      <p class="cNote" id="campDiff">Enemy difficulty: <b>${DIFFICULTY[campaignDifficulty(c)].name}</b>${c.won ? '' : untilHarder(c) == null ? ' (the hardest)' : ` · harder after ${untilHarder(c)} more region${untilHarder(c) === 1 ? '' : 's'}`}</p>
      <div class="planetWrap"><svg id="planet" viewBox="0 0 300 300">
        <defs><radialGradient id="pg" cx="38%" cy="32%" r="75%"><stop offset="0" stop-color="#5d6e5a"/><stop offset=".55" stop-color="#34402f"/><stop offset="1" stop-color="#0d120d"/></radialGradient></defs>
        <circle cx="150" cy="150" r="140" fill="url(#pg)" stroke="#8aa08a" stroke-opacity=".35"/>
        ${lines.join('')}${nodes}</svg></div>
      <p class="cInfo" id="campInfo">${c.won ? '<b>The planet is yours.</b> Every region has been taken.'
        : sel ? `<b>${esc(sel.name)}</b>: ${SIZE_NAMES[sel.size] || sel.size} map, ${esc(TILESETS[sel.tileset]?.name || '')}. Held by the enemy.`
        : 'Tap a region next to yours (ringed in yellow) to attack it.'}</p>
      <div class="setGo">${c.won ? '' : `<div class="btn go${sel ? '' : ' dis'}" id="btnCampAttack">Attack</div>`}<div class="btn" id="btnCampRoster">Veterans (${c.roster.length})</div></div>
      <div id="campRoster" class="cRoster scroll" style="display:none"></div>
      <div class="setGo"><div class="btn" id="btnCampAbandon">${c.won ? 'New Campaign' : 'Abandon Campaign'}</div><div class="btn" id="btnCampBack">Back</div></div>`;
    for (const g of el.querySelectorAll('[data-region]')) g.addEventListener('pointerup', () => {
      const id = +g.dataset.region;
      if (can.has(id)) { this.pick = id; this._planet(); }
      else el.querySelector('#campInfo').innerHTML = `<b>${esc(c.regions[id].name)}</b>: ${c.regions[id].owner === 0 ? 'yours.' : 'not next to a region you hold yet.'}`;
    });
    el.querySelector('#btnCampAttack')?.addEventListener('pointerup', () => { if (sel) this.onAttack?.(c, sel); });
    el.querySelector('#btnCampRoster').addEventListener('pointerup', () => {
      const box = el.querySelector('#campRoster'), on = box.style.display === 'none';
      box.style.display = on ? '' : 'none';
      box.innerHTML = c.roster.length ? c.roster.map(v => vetRow(v, `<div class="vcost">⚡${vetCost(v)}</div>`)).join('')
        : '<p class="cNote">No veterans yet. Win a battle to keep the units that came through it.</p>';
    });
    el.querySelector('#btnCampAbandon').addEventListener('pointerup', () => {
      if (!c.won && !confirm('Abandon this campaign? Its regions and veterans are lost.')) return;
      clearCampaign(); this.c = null; this._new();
      clearStashPrefix(WORLD_PREFIX).catch(() => {});      // (its battlefields, v129)
    });
    el.querySelector('#btnCampBack').addEventListener('pointerup', () => this.onBack?.());
  }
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
